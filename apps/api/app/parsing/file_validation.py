from __future__ import annotations

from dataclasses import dataclass
from hashlib import sha256
from io import BytesIO
from pathlib import Path
from zipfile import BadZipFile, ZipFile

from fastapi import UploadFile
from xlrd import XLRDError, open_workbook
from xlrd.compdoc import CompDocError

from app.parsing.contracts import DocumentFormat


_CONTENT_TYPES = {
    DocumentFormat.DOCX: (
        "application/vnd.openxmlformats-officedocument.wordprocessingml.document"
    ),
    DocumentFormat.XLSX: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    DocumentFormat.XLS: "application/vnd.ms-excel",
    DocumentFormat.PDF: "application/pdf",
}

_EXTENSIONS = {
    ".docx": DocumentFormat.DOCX,
    ".xlsx": DocumentFormat.XLSX,
    ".xls": DocumentFormat.XLS,
    ".pdf": DocumentFormat.PDF,
}

MAXIMUM_UPLOAD_BYTES = 15 * 1024 * 1024


class DocumentValidationError(Exception):
    def __init__(self, code: str) -> None:
        self.code = code
        super().__init__(code)


@dataclass(frozen=True, slots=True)
class ValidatedDocument:
    safe_name: str
    format: DocumentFormat
    content_type: str
    sha256: str
    content: bytes


async def read_validated_upload(
    upload: UploadFile, maximum_bytes: int = MAXIMUM_UPLOAD_BYTES
) -> ValidatedDocument:
    try:
        effective_maximum_bytes = max(0, min(maximum_bytes, MAXIMUM_UPLOAD_BYTES))
        content = await upload.read(effective_maximum_bytes + 1)
        if not content:
            raise DocumentValidationError("EMPTY_FILE")
        if len(content) > effective_maximum_bytes:
            raise DocumentValidationError("FILE_TOO_LARGE")

        safe_name = _validated_name(upload.filename)
        document_format = _detect_format(content)
        content_type = upload.content_type or ""
        _validate_metadata(safe_name, content_type, document_format)

        return ValidatedDocument(
            safe_name=safe_name,
            format=document_format,
            content_type=content_type,
            sha256=sha256(content).hexdigest(),
            content=content,
        )
    finally:
        await upload.close()


def _validated_name(name: str | None) -> str:
    original_name = name or ""
    safe_name = Path(original_name).name
    suffixes = Path(safe_name).suffixes
    has_embedded_document_extension = any(
        suffix.lower() in _EXTENSIONS for suffix in suffixes[:-1]
    )
    if (
        not safe_name
        or safe_name != original_name
        or "/" in original_name
        or "\\" in original_name
        or any(
            ord(character) < 32 or ord(character) == 127 for character in original_name
        )
        or not suffixes
        or has_embedded_document_extension
    ):
        raise DocumentValidationError("UNSAFE_FILENAME")
    return safe_name


def _detect_format(content: bytes) -> DocumentFormat:
    if content.startswith(b"%PDF"):
        return DocumentFormat.PDF
    if content.startswith(b"\xd0\xcf\x11\xe0\xa1\xb1\x1a\xe1"):
        return _detect_xls_format(content)

    try:
        with ZipFile(BytesIO(content)) as archive:
            members = set(archive.namelist())
    except BadZipFile:
        raise DocumentValidationError("UNSUPPORTED_FORMAT") from None

    has_word_document = "word/document.xml" in members
    has_xl_workbook = "xl/workbook.xml" in members
    if has_word_document and not has_xl_workbook:
        return DocumentFormat.DOCX
    if has_xl_workbook and not has_word_document:
        return DocumentFormat.XLSX
    raise DocumentValidationError("UNSUPPORTED_FORMAT")


def _detect_xls_format(content: bytes) -> DocumentFormat:
    try:
        workbook = open_workbook(file_contents=content)
    except (CompDocError, XLRDError):
        raise DocumentValidationError("UNSUPPORTED_FORMAT") from None
    workbook.release_resources()
    return DocumentFormat.XLS


def _validate_metadata(
    safe_name: str, content_type: str, document_format: DocumentFormat
) -> None:
    extension_format = _EXTENSIONS.get(Path(safe_name).suffix.lower())
    expected_content_type = _CONTENT_TYPES[document_format]
    actual_content_type = content_type.partition(";")[0].strip().lower()
    if (
        extension_format is not document_format
        or actual_content_type != expected_content_type
    ):
        raise DocumentValidationError("FORMAT_MISMATCH")
