from __future__ import annotations

import asyncio
from hashlib import sha256
from io import BytesIO
from zipfile import ZipFile

import pytest
import xlwt
from starlette.datastructures import Headers, UploadFile

from app.parsing.contracts import DocumentFormat
from app.parsing.file_validation import DocumentValidationError, read_validated_upload


MAXIMUM_BYTES = 15 * 1024 * 1024


def make_zip(*members: str) -> bytes:
    stream = BytesIO()
    with ZipFile(stream, "w") as archive:
        for member in members:
            archive.writestr(member, "content")
    return stream.getvalue()


def make_xls() -> bytes:
    stream = BytesIO()
    workbook = xlwt.Workbook()
    worksheet = workbook.add_sheet("Courses")
    worksheet.write(0, 0, "CS101")
    workbook.save(stream)
    return stream.getvalue()


def make_upload(name: str, content: bytes, content_type: str) -> UploadFile:
    return UploadFile(
        file=BytesIO(content),
        filename=name,
        headers=Headers({"content-type": content_type}),
    )


def validate(upload: UploadFile, maximum_bytes: int = MAXIMUM_BYTES):
    return asyncio.run(read_validated_upload(upload, maximum_bytes))


class ReadTrackingBytesIO(BytesIO):
    def __init__(self, content: bytes) -> None:
        super().__init__(content)
        self.read_sizes: list[int] = []

    def read(self, size: int = -1) -> bytes:
        self.read_sizes.append(size)
        return super().read(size)


@pytest.mark.parametrize(
    ("name", "content_type", "content", "document_format"),
    [
        (
            "curriculum.docx",
            "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
            make_zip("word/document.xml"),
            DocumentFormat.DOCX,
        ),
        (
            "offerings.xlsx",
            "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
            make_zip("xl/workbook.xml"),
            DocumentFormat.XLSX,
        ),
        (
            "legacy.xls",
            "application/vnd.ms-excel",
            make_xls(),
            DocumentFormat.XLS,
        ),
        ("handbook.pdf", "application/pdf", b"%PDF-1.7\ncontent", DocumentFormat.PDF),
    ],
)
def test_accepts_supported_content_with_matching_metadata(
    name: str,
    content_type: str,
    content: bytes,
    document_format: DocumentFormat,
) -> None:
    upload = make_upload(name, content, content_type)

    document = validate(upload)

    assert document.safe_name == name
    assert document.format is document_format
    assert document.content_type == content_type
    assert document.content == content
    assert document.sha256 == sha256(content).hexdigest()
    assert upload.file.closed


def test_accepts_a_file_exactly_at_the_size_limit() -> None:
    content = b"%PDF" + (b"0" * (MAXIMUM_BYTES - 4))
    upload = make_upload("handbook.pdf", content, "application/pdf")

    document = validate(upload)

    assert document.content == content
    assert upload.file.closed


def test_rejects_a_file_larger_than_the_size_limit_and_closes_it() -> None:
    upload = make_upload(
        "oversized.pdf",
        b"%PDF" + (b"0" * (MAXIMUM_BYTES - 3)),
        "application/pdf",
    )

    with pytest.raises(DocumentValidationError) as error:
        validate(upload)

    assert error.value.code == "FILE_TOO_LARGE"
    assert upload.file.closed


def test_hard_limit_rejects_larger_upload_when_caller_relaxes_limit() -> None:
    stream = ReadTrackingBytesIO(b"%PDF" + (b"0" * (MAXIMUM_BYTES - 3)))
    upload = UploadFile(
        file=stream,
        filename="oversized.pdf",
        headers=Headers({"content-type": "application/pdf"}),
    )

    with pytest.raises(DocumentValidationError) as error:
        validate(upload, MAXIMUM_BYTES + 1)

    assert error.value.code == "FILE_TOO_LARGE"
    assert stream.read_sizes == [MAXIMUM_BYTES + 1]
    assert upload.file.closed


def test_reads_no_more_than_one_byte_past_the_size_limit() -> None:
    stream = ReadTrackingBytesIO(b"%PDF" + (b"0" * MAXIMUM_BYTES))
    upload = UploadFile(
        file=stream,
        filename="oversized.pdf",
        headers=Headers({"content-type": "application/pdf"}),
    )

    with pytest.raises(DocumentValidationError):
        validate(upload)

    assert stream.read_sizes == [MAXIMUM_BYTES + 1]


@pytest.mark.parametrize("name", ["curriculum.docx.pdf", "curriculum.pdf.exe"])
def test_rejects_double_extensions(name: str) -> None:
    upload = make_upload(name, b"%PDF-1.7", "application/pdf")

    with pytest.raises(DocumentValidationError) as error:
        validate(upload)

    assert error.value.code == "UNSAFE_FILENAME"
    assert upload.file.closed


def test_accepts_a_curriculum_filename_with_a_dotted_revision() -> None:
    name = "生态学（2024级）--2025.3.docx"
    content_type = (
        "application/vnd.openxmlformats-officedocument.wordprocessingml.document"
    )
    upload = make_upload(name, make_zip("word/document.xml"), content_type)

    document = validate(upload)

    assert document.safe_name == name
    assert document.format is DocumentFormat.DOCX


@pytest.mark.parametrize("name", ["../handbook.pdf", "C:\\uploads\\handbook.pdf"])
def test_rejects_path_components_after_sanitizing_the_name(name: str) -> None:
    upload = make_upload(name, b"%PDF-1.7", "application/pdf")

    with pytest.raises(DocumentValidationError) as error:
        validate(upload)

    assert error.value.code == "UNSAFE_FILENAME"
    assert upload.file.closed


def test_rejects_empty_files() -> None:
    upload = make_upload("handbook.pdf", b"", "application/pdf")

    with pytest.raises(DocumentValidationError) as error:
        validate(upload)

    assert error.value.code == "EMPTY_FILE"
    assert upload.file.closed


def test_rejects_ole_signature_without_a_valid_xls_workbook() -> None:
    upload = make_upload(
        "legacy.xls",
        b"\xd0\xcf\x11\xe0\xa1\xb1\x1a\xe1not a workbook",
        "application/vnd.ms-excel",
    )

    with pytest.raises(DocumentValidationError) as error:
        validate(upload)

    assert error.value.code == "UNSUPPORTED_FORMAT"
    assert upload.file.closed


@pytest.mark.parametrize(
    ("name", "content_type", "content"),
    [
        ("handbook.docx", "application/pdf", b"%PDF-1.7"),
        (
            "handbook.pdf",
            "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
            b"%PDF-1.7",
        ),
        (
            "handbook.pdf",
            "application/pdf",
            make_zip("word/document.xml"),
        ),
    ],
)
def test_rejects_mismatched_extension_content_type_and_signature(
    name: str, content_type: str, content: bytes
) -> None:
    upload = make_upload(name, content, content_type)

    with pytest.raises(DocumentValidationError) as error:
        validate(upload)

    assert error.value.code == "FORMAT_MISMATCH"
    assert upload.file.closed


def test_rejects_control_characters_in_file_names() -> None:
    upload = make_upload("handbook\x00.pdf", b"%PDF-1.7", "application/pdf")

    with pytest.raises(DocumentValidationError) as error:
        validate(upload)

    assert error.value.code == "UNSAFE_FILENAME"
    assert upload.file.closed
