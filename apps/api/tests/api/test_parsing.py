from __future__ import annotations

from io import BytesIO
import logging
import tempfile
from zipfile import ZIP_DEFLATED, ZipFile

from docx import Document
from docx.opc.exceptions import PackageNotFoundError
from fastapi.testclient import TestClient
import openpyxl
from openpyxl.utils.exceptions import InvalidFileException
from pypdf import PdfWriter
from pypdf.errors import PdfReadError
from pydantic.errors import PydanticUserError
import pytest
from sqlalchemy import func, select
import starlette.formparsers
import xlwt
from xlrd import XLRDError

from app.api.routes import parsing as parsing_route
from app.parsing import docx_curriculum, spreadsheet_offerings
from app.parsing import service as parsing_service
from app.db.base import Base
from app.db.session import SessionFactory
from app.main import app


client = TestClient(app)

DOCX_CONTENT_TYPE = (
    "application/vnd.openxmlformats-officedocument.wordprocessingml.document"
)
XLSX_CONTENT_TYPE = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
XLS_CONTENT_TYPE = "application/vnd.ms-excel"
PDF_CONTENT_TYPE = "application/pdf"


def make_docx(text: str = "curriculum source") -> bytes:
    document = Document()
    document.add_paragraph(text)
    stream = BytesIO()
    document.save(stream)
    return stream.getvalue()


def make_xlsx() -> bytes:
    workbook = openpyxl.Workbook()
    workbook.active.append(["course code", "course name"])
    stream = BytesIO()
    workbook.save(stream)
    return stream.getvalue()


def make_xls() -> bytes:
    workbook = xlwt.Workbook()
    sheet = workbook.add_sheet("Courses")
    sheet.write(0, 0, "course code")
    sheet.write(0, 1, "course name")
    stream = BytesIO()
    workbook.save(stream)
    return stream.getvalue()


def make_pdf() -> bytes:
    writer = PdfWriter()
    writer.add_blank_page(width=100, height=100)
    stream = BytesIO()
    writer.write(stream)
    return stream.getvalue()


def make_malformed_docx(marker: bytes) -> bytes:
    source = BytesIO(make_docx())
    target = BytesIO()
    with ZipFile(source) as source_archive, ZipFile(
        target, "w", compression=ZIP_DEFLATED
    ) as target_archive:
        for member in source_archive.infolist():
            content = source_archive.read(member.filename)
            if member.filename == "word/document.xml":
                content = b"<not-valid-document>" + marker
            target_archive.writestr(member, content)
    return target.getvalue()


def replace_zip_member(content: bytes, member_name: str, replacement: bytes) -> bytes:
    source = BytesIO(content)
    target = BytesIO()
    with ZipFile(source) as source_archive, ZipFile(
        target, "w", compression=ZIP_DEFLATED
    ) as target_archive:
        for member in source_archive.infolist():
            member_content = source_archive.read(member.filename)
            if member.filename == member_name:
                member_content = replacement
            target_archive.writestr(member, member_content)
    return target.getvalue()


def make_incomplete_ooxml(main_member: str) -> bytes:
    stream = BytesIO()
    with ZipFile(stream, "w", compression=ZIP_DEFLATED) as archive:
        archive.writestr(main_member, "<root />")
    return stream.getvalue()


def make_minimal_docx_package(
    relationship_target: str,
    *,
    target_mode: str | None = None,
    extra_override: str | None = None,
    extra_members: dict[str, bytes | str] | None = None,
) -> bytes:
    overrides = [
        '<Override PartName="/word/document.xml" '
        'ContentType="application/vnd.openxmlformats-officedocument.'
        'wordprocessingml.document.main+xml" />'
    ]
    if extra_override is not None:
        overrides.append(
            f'<Override PartName="{extra_override}" ContentType="application/xml" />'
        )
    content_types = (
        '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">'
        '<Default Extension="rels" ContentType="application/vnd.openxmlformats-'
        'package.relationships+xml" />'
        '<Default Extension="xml" ContentType="application/xml" />'
        f"{''.join(overrides)}</Types>"
    )
    root_relationships = (
        '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/'
        'relationships"><Relationship Id="rId1" '
        'Type="http://schemas.openxmlformats.org/officeDocument/2006/'
        'relationships/officeDocument" '
        'Target="word/document.xml" /></Relationships>'
    )
    mode = f' TargetMode="{target_mode}"' if target_mode is not None else ""
    document_relationships = (
        '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/'
        'relationships"><Relationship Id="rId1" Type="relatedPart" '
        f'Target="{relationship_target}"{mode} /></Relationships>'
    )
    document_xml = (
        '<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/'
        '2006/main"><w:body /></w:document>'
    )
    stream = BytesIO()
    with ZipFile(stream, "w", compression=ZIP_DEFLATED) as archive:
        archive.writestr("[Content_Types].xml", content_types)
        archive.writestr("_rels/.rels", root_relationships)
        archive.writestr("word/document.xml", document_xml)
        archive.writestr("word/_rels/document.xml.rels", document_relationships)
        for name, member_content in (extra_members or {}).items():
            archive.writestr(name, member_content)
    content = stream.getvalue()
    for name in extra_members or {}:
        if "\\" in name:
            content = content.replace(name.replace("\\", "/").encode(), name.encode())
    return content


def make_minimal_xlsx_with_relationship(relationship_target: str) -> bytes:
    content_types = (
        '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">'
        '<Default Extension="rels" ContentType="application/vnd.openxmlformats-'
        'package.relationships+xml" />'
        '<Default Extension="xml" ContentType="application/xml" />'
        '<Override PartName="/xl/workbook.xml" '
        'ContentType="application/vnd.openxmlformats-officedocument.'
        'spreadsheetml.sheet.main+xml" /></Types>'
    )
    root_relationships = (
        '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/'
        'relationships"><Relationship Id="rId1" '
        'Type="http://schemas.openxmlformats.org/officeDocument/2006/'
        'relationships/officeDocument" '
        'Target="xl/workbook.xml" /></Relationships>'
    )
    workbook_relationships = (
        '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/'
        'relationships"><Relationship Id="rId1" Type="worksheet" '
        f'Target="{relationship_target}" /></Relationships>'
    )
    workbook_xml = (
        '<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">'
        "<sheets /></workbook>"
    )
    stream = BytesIO()
    with ZipFile(stream, "w", compression=ZIP_DEFLATED) as archive:
        archive.writestr("[Content_Types].xml", content_types)
        archive.writestr("_rels/.rels", root_relationships)
        archive.writestr("xl/workbook.xml", workbook_xml)
        archive.writestr("xl/_rels/workbook.xml.rels", workbook_relationships)
    return stream.getvalue()


def make_large_docx() -> bytes:
    source = BytesIO(make_docx())
    target = BytesIO()
    with ZipFile(source) as source_archive, ZipFile(target, "w") as target_archive:
        for member in source_archive.infolist():
            target_archive.writestr(member, source_archive.read(member.filename))
        target_archive.writestr(
            "word/media/privacy-boundary.bin",
            b"request-body-padding" * 60_000,
        )
    return target.getvalue()


def make_private_docx(source_text: str, raw_marker: bytes) -> bytes:
    source = BytesIO(make_docx(source_text))
    target = BytesIO()
    with ZipFile(source) as source_archive, ZipFile(target, "w") as target_archive:
        for member in source_archive.infolist():
            target_archive.writestr(member, source_archive.read(member.filename))
        target_archive.writestr("word/media/private.bin", raw_marker)
    return target.getvalue()


def public_row_counts() -> dict[str, int]:
    with SessionFactory() as session:
        return {
            table.name: session.scalar(select(func.count()).select_from(table))
            for table in Base.metadata.sorted_tables
        }


def post_document(kind: str, name: str, content: bytes, content_type: str):
    return client.post(
        "/api/v1/parsing/documents",
        files={
            "kind": (None, kind),
            "file": (name, content, content_type),
        },
    )


def test_valid_generated_docx_is_parsed_without_starlette_spooling(monkeypatch) -> None:
    def fail_spool(*args, **kwargs):
        raise AssertionError("SpooledTemporaryFile must not be used")

    class ForbiddenMultiPartParser:
        def __init__(self, *args, **kwargs):
            raise AssertionError("Starlette MultiPartParser must not be used")

    monkeypatch.setattr(tempfile, "SpooledTemporaryFile", fail_spool)
    monkeypatch.setattr(starlette.formparsers, "SpooledTemporaryFile", fail_spool)
    monkeypatch.setattr(starlette.formparsers, "MultiPartParser", ForbiddenMultiPartParser)
    content = make_large_docx()

    assert len(content) > 1024 * 1024

    response = post_document("CURRICULUM", "curriculum.docx", content, DOCX_CONTENT_TYPE)

    assert response.status_code == 200
    assert response.json()["detected_kind"] == "CURRICULUM"
    assert response.json()["detected_format"] == "DOCX"


def test_dispatches_all_supported_document_parsers() -> None:
    cases = [
        ("CURRICULUM", "curriculum.docx", make_docx(), DOCX_CONTENT_TYPE, "DOCX"),
        ("PUBLIC_OFFERINGS", "offerings.xlsx", make_xlsx(), XLSX_CONTENT_TYPE, "XLSX"),
        ("PUBLIC_OFFERINGS", "legacy.xls", make_xls(), XLS_CONTENT_TYPE, "XLS"),
        ("FRESHMAN_HANDBOOK", "handbook.pdf", make_pdf(), PDF_CONTENT_TYPE, "PDF"),
    ]

    for kind, name, content, content_type, expected_format in cases:
        response = post_document(kind, name, content, content_type)
        assert response.status_code == 200, response.text
        assert response.json()["detected_kind"] == kind
        assert response.json()["detected_format"] == expected_format


def test_unknown_service_error_propagates(monkeypatch) -> None:
    async def fail_parse(kind, upload):
        raise RuntimeError("programming failure")

    monkeypatch.setattr(parsing_route, "parse_uploaded_document", fail_parse)

    with pytest.raises(RuntimeError, match="programming failure"):
        post_document("CURRICULUM", "curriculum.docx", make_docx(), DOCX_CONTENT_TYPE)


@pytest.mark.parametrize(
    "error",
    [
        TypeError("type failure"),
        AssertionError("assertion failure"),
        KeyError("programming failure"),
        PydanticUserError("pydantic failure", code="programming-error"),
    ],
    ids=["type-error", "assertion-error", "key-error", "pydantic-user-error"],
)
def test_parser_programming_errors_propagate(monkeypatch, error) -> None:
    def fail_parse(document):
        raise error

    monkeypatch.setattr(parsing_service, "parse_curriculum_docx", fail_parse)

    with pytest.raises(type(error)):
        post_document("CURRICULUM", "curriculum.docx", make_docx(), DOCX_CONTENT_TYPE)


@pytest.mark.parametrize(
    "error", [KeyError("business key"), ValueError("business value")]
)
def test_spreadsheet_business_errors_propagate(monkeypatch, error) -> None:
    def fail_parse(document):
        raise error

    monkeypatch.setattr(parsing_service, "parse_public_offerings", fail_parse)

    with pytest.raises(type(error)):
        post_document(
            "PUBLIC_OFFERINGS", "offerings.xlsx", make_xlsx(), XLSX_CONTENT_TYPE
        )


@pytest.mark.parametrize(
    ("module", "loader_name", "kind", "name", "content", "content_type", "error"),
    [
        (
            docx_curriculum,
            "Document",
            "CURRICULUM",
            "curriculum.docx",
            make_docx(),
            DOCX_CONTENT_TYPE,
            KeyError("missing DOCX package item"),
        ),
        (
            docx_curriculum,
            "Document",
            "CURRICULUM",
            "curriculum.docx",
            make_docx(),
            DOCX_CONTENT_TYPE,
            ValueError("invalid DOCX package value"),
        ),
        (
            spreadsheet_offerings,
            "load_workbook",
            "PUBLIC_OFFERINGS",
            "offerings.xlsx",
            make_xlsx(),
            XLSX_CONTENT_TYPE,
            KeyError("missing XLSX package item"),
        ),
        (
            spreadsheet_offerings,
            "load_workbook",
            "PUBLIC_OFFERINGS",
            "offerings.xlsx",
            make_xlsx(),
            XLSX_CONTENT_TYPE,
            ValueError("invalid XLSX package value"),
        ),
    ],
    ids=["docx-key", "docx-value", "xlsx-key", "xlsx-value"],
)
def test_ooxml_library_loader_errors_return_document_parse_failed(
    monkeypatch, module, loader_name, kind, name, content, content_type, error
) -> None:
    def fail_load(*args, **kwargs):
        raise error

    monkeypatch.setattr(module, loader_name, fail_load)

    response = post_document(kind, name, content, content_type)

    assert response.status_code == 422
    assert response.json() == {"detail": {"code": "DOCUMENT_PARSE_FAILED"}}


@pytest.mark.parametrize(
    ("kind", "name", "content", "content_type"),
    [
        (
            "CURRICULUM",
            "incomplete.docx",
            make_incomplete_ooxml("word/document.xml"),
            DOCX_CONTENT_TYPE,
        ),
        (
            "PUBLIC_OFFERINGS",
            "incomplete.xlsx",
            make_incomplete_ooxml("xl/workbook.xml"),
            XLSX_CONTENT_TYPE,
        ),
    ],
    ids=["docx", "xlsx"],
)
def test_incomplete_ooxml_packages_return_document_parse_failed(
    kind, name, content, content_type
) -> None:
    response = post_document(kind, name, content, content_type)

    assert response.status_code == 422
    assert response.json() == {"detail": {"code": "DOCUMENT_PARSE_FAILED"}}


@pytest.mark.parametrize(
    ("kind", "name", "content", "content_type"),
    [
        (
            "CURRICULUM",
            "missing-style.docx",
            make_minimal_docx_package("styles.xml"),
            DOCX_CONTENT_TYPE,
        ),
        (
            "PUBLIC_OFFERINGS",
            "missing-sheet.xlsx",
            make_minimal_xlsx_with_relationship("worksheets/sheet1.xml"),
            XLSX_CONTENT_TYPE,
        ),
    ],
    ids=["docx", "xlsx"],
)
def test_missing_ooxml_relationship_targets_return_document_parse_failed(
    kind, name, content, content_type
) -> None:
    response = post_document(kind, name, content, content_type)

    assert response.status_code == 422
    assert response.json() == {"detail": {"code": "DOCUMENT_PARSE_FAILED"}}


def test_external_ooxml_relationship_does_not_require_a_package_member() -> None:
    content = make_minimal_docx_package(
        "https://example.invalid/private-style.xml",
        target_mode="External",
    )

    response = post_document("CURRICULUM", "external.docx", content, DOCX_CONTENT_TYPE)

    assert response.status_code == 200, response.text


@pytest.mark.parametrize("delimiter", ["%23", "%3F"], ids=["hash", "question"])
def test_encoded_reserved_delimiter_remains_part_of_relationship_path(
    delimiter,
) -> None:
    member_name = f"word/linked{delimiter}part.xml"
    content = make_minimal_docx_package(
        f"linked{delimiter}part.xml",
        extra_members={member_name: "<part />"},
    )

    response = post_document("CURRICULUM", "encoded.docx", content, DOCX_CONTENT_TYPE)

    assert response.status_code == 200, response.text


def test_encoded_reserved_delimiter_in_override_part_name_is_validated_as_path() -> (
    None
):
    content = make_minimal_docx_package(
        "https://example.invalid/external.xml",
        target_mode="External",
        extra_override="/word/linked%23part.xml",
        extra_members={"word/linked%23part.xml": "<part />"},
    )

    response = post_document(
        "CURRICULUM", "override-encoded.docx", content, DOCX_CONTENT_TYPE
    )

    assert response.status_code == 200, response.text


@pytest.mark.parametrize(
    "suffix",
    ["?", "#", "?version=1", "#section"],
    ids=["empty-query", "empty-fragment", "query", "fragment"],
)
def test_internal_relationship_uri_query_or_fragment_is_rejected(suffix) -> None:
    content = make_minimal_docx_package(
        f"styles.xml{suffix}",
        extra_members={"word/styles.xml": "<styles />"},
    )

    response = post_document("CURRICULUM", "uri.docx", content, DOCX_CONTENT_TYPE)

    assert response.status_code == 422
    assert response.json() == {"detail": {"code": "DOCUMENT_PARSE_FAILED"}}


@pytest.mark.parametrize(
    "suffix",
    ["?", "#", "?version=1", "#section"],
    ids=["empty-query", "empty-fragment", "query", "fragment"],
)
def test_content_type_part_name_query_or_fragment_is_rejected(suffix) -> None:
    content = make_minimal_docx_package(
        "https://example.invalid/external.xml",
        target_mode="External",
        extra_override=f"/word/styles.xml{suffix}",
        extra_members={"word/styles.xml": "<styles />"},
    )

    response = post_document("CURRICULUM", "part-name.docx", content, DOCX_CONTENT_TYPE)

    assert response.status_code == 422
    assert response.json() == {"detail": {"code": "DOCUMENT_PARSE_FAILED"}}


def test_encoded_ooxml_relationship_path_traversal_is_rejected() -> None:
    content = make_minimal_docx_package("%2e%2e/%2e%2e/outside.xml")

    response = post_document("CURRICULUM", "traversal.docx", content, DOCX_CONTENT_TYPE)

    assert response.status_code == 422
    assert response.json() == {"detail": {"code": "DOCUMENT_PARSE_FAILED"}}


@pytest.mark.parametrize(
    "member_name",
    [
        "word//ghost.xml",
        "word/./ghost.xml",
        "word/../ghost.xml",
        "word\\ghost.xml",
        "C:/ghost.xml",
        "//server/ghost.xml",
        "word/%ZZ.xml",
        "word/%41.xml",
        "word/control\x01.xml",
    ],
    ids=[
        "empty-segment",
        "dot",
        "dot-dot",
        "backslash",
        "drive",
        "unc",
        "invalid-percent",
        "encoded-unreserved",
        "control",
    ],
)
def test_noncanonical_ooxml_zip_member_names_are_rejected(member_name) -> None:
    content = make_minimal_docx_package(
        "https://example.invalid/external.xml",
        target_mode="External",
        extra_members={member_name: "<part />"},
    )

    response = post_document(
        "CURRICULUM", "member-name.docx", content, DOCX_CONTENT_TYPE
    )

    assert response.status_code == 422
    assert response.json() == {"detail": {"code": "DOCUMENT_PARSE_FAILED"}}


def test_noncanonical_relationship_source_part_name_is_rejected() -> None:
    relationships = (
        '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/'
        'relationships"><Relationship Id="rId1" Type="external" '
        'Target="https://example.invalid/x" TargetMode="External" /></Relationships>'
    )
    content = make_minimal_docx_package(
        "https://example.invalid/external.xml",
        target_mode="External",
        extra_members={
            "word//source.xml": "<part />",
            "word//_rels/source.xml.rels": relationships,
        },
    )

    response = post_document(
        "CURRICULUM", "source-name.docx", content, DOCX_CONTENT_TYPE
    )

    assert response.status_code == 422
    assert response.json() == {"detail": {"code": "DOCUMENT_PARSE_FAILED"}}


@pytest.mark.parametrize(
    "target",
    ["http://[", "C:/outside.xml", "//server/share.xml"],
    ids=["malformed-uri", "drive", "unc"],
)
def test_unsafe_internal_ooxml_relationship_targets_are_rejected(target) -> None:
    content = make_minimal_docx_package(target)

    response = post_document("CURRICULUM", "unsafe-target.docx", content, DOCX_CONTENT_TYPE)

    assert response.status_code == 422
    assert response.json() == {"detail": {"code": "DOCUMENT_PARSE_FAILED"}}


def test_missing_content_type_override_target_is_rejected() -> None:
    content = make_minimal_docx_package(
        "https://example.invalid/external.xml",
        target_mode="External",
        extra_override="/word/missing.xml",
    )

    response = post_document("CURRICULUM", "override.docx", content, DOCX_CONTENT_TYPE)

    assert response.status_code == 422
    assert response.json() == {"detail": {"code": "DOCUMENT_PARSE_FAILED"}}


@pytest.mark.parametrize(
    "content",
    [
        replace_zip_member(
            make_minimal_docx_package(
                "https://example.invalid/external.xml",
                target_mode="External",
            ),
            "[Content_Types].xml",
            b"<Types",
        ),
        replace_zip_member(
            make_minimal_docx_package(
                "https://example.invalid/external.xml",
                target_mode="External",
            ),
            "word/_rels/document.xml.rels",
            b"<Relationships",
        ),
    ],
    ids=["content-types", "relationships"],
)
def test_malformed_ooxml_graph_xml_returns_document_parse_failed(content) -> None:
    response = post_document("CURRICULUM", "malformed.docx", content, DOCX_CONTENT_TYPE)

    assert response.status_code == 422
    assert response.json() == {"detail": {"code": "DOCUMENT_PARSE_FAILED"}}


@pytest.mark.parametrize(
    "content_types",
    [
        (
            '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">'
            '<Default ContentType="application/xml" /></Types>'
        ),
        (
            '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">'
            '<Default Extension="xml" /></Types>'
        ),
        (
            '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">'
            '<Override PartName="/word/document.xml" /></Types>'
        ),
        (
            '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">'
            '<Default Extension="xml" ContentType="application/xml" />'
            '<Default Extension="xml" ContentType="text/xml" />'
            '<Override PartName="/word/document.xml" ContentType="application/xml" />'
            "</Types>"
        ),
        (
            '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">'
            '<Default Extension="xml" ContentType="application/xml" />'
            '<Override PartName="/word/document.xml" ContentType="application/xml" />'
            '<Override PartName="/word/document.xml" ContentType="text/xml" />'
            "</Types>"
        ),
    ],
    ids=[
        "default-extension",
        "default-content-type",
        "override-content-type",
        "default-conflict",
        "override-conflict",
    ],
)
def test_invalid_content_type_declarations_are_rejected(content_types) -> None:
    content = replace_zip_member(
        make_minimal_docx_package(
            "https://example.invalid/external.xml",
            target_mode="External",
        ),
        "[Content_Types].xml",
        content_types.encode(),
    )

    response = post_document(
        "CURRICULUM", "content-types.docx", content, DOCX_CONTENT_TYPE
    )

    assert response.status_code == 422
    assert response.json() == {"detail": {"code": "DOCUMENT_PARSE_FAILED"}}


@pytest.mark.parametrize(
    "relationships",
    [
        (
            '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/'
            'relationships"><Relationship Type="related" Target="document.xml" />'
            "</Relationships>"
        ),
        (
            '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/'
            'relationships"><Relationship Id="rId1" Target="document.xml" />'
            "</Relationships>"
        ),
        (
            '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/'
            'relationships"><Relationship Id="rId1" Type="related" '
            'Target="document.xml" /><Relationship Id="rId1" Type="related" '
            'Target="document.xml" /></Relationships>'
        ),
    ],
    ids=["missing-id", "missing-type", "duplicate-id"],
)
def test_invalid_relationship_attributes_are_rejected(relationships) -> None:
    content = replace_zip_member(
        make_minimal_docx_package(
            "https://example.invalid/external.xml",
            target_mode="External",
        ),
        "word/_rels/document.xml.rels",
        relationships.encode(),
    )

    response = post_document(
        "CURRICULUM", "relationships.docx", content, DOCX_CONTENT_TYPE
    )

    assert response.status_code == 422
    assert response.json() == {"detail": {"code": "DOCUMENT_PARSE_FAILED"}}


def test_duplicate_root_office_document_relationship_is_rejected() -> None:
    root_relationships = (
        '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/'
        'relationships"><Relationship Id="rId1" '
        'Type="http://schemas.openxmlformats.org/officeDocument/2006/'
        'relationships/officeDocument" Target="word/document.xml" />'
        '<Relationship Id="rId2" '
        'Type="http://schemas.openxmlformats.org/officeDocument/2006/'
        'relationships/officeDocument" Target="word/document.xml" /></Relationships>'
    )
    content = replace_zip_member(
        make_minimal_docx_package(
            "https://example.invalid/external.xml",
            target_mode="External",
        ),
        "_rels/.rels",
        root_relationships.encode(),
    )

    response = post_document(
        "CURRICULUM", "duplicate-root.docx", content, DOCX_CONTENT_TYPE
    )

    assert response.status_code == 422
    assert response.json() == {"detail": {"code": "DOCUMENT_PARSE_FAILED"}}


@pytest.mark.parametrize(
    ("kind", "name", "content", "content_type", "target", "error"),
    [
        (
            "CURRICULUM",
            "curriculum.docx",
            make_docx(),
            DOCX_CONTENT_TYPE,
            "parse_curriculum_docx",
            PackageNotFoundError("invalid package"),
        ),
        (
            "PUBLIC_OFFERINGS",
            "offerings.xlsx",
            make_xlsx(),
            XLSX_CONTENT_TYPE,
            "parse_public_offerings",
            InvalidFileException("invalid workbook"),
        ),
        (
            "PUBLIC_OFFERINGS",
            "legacy.xls",
            make_xls(),
            XLS_CONTENT_TYPE,
            "parse_public_offerings",
            XLRDError("invalid workbook"),
        ),
        (
            "FRESHMAN_HANDBOOK",
            "handbook.pdf",
            make_pdf(),
            PDF_CONTENT_TYPE,
            "parse_freshman_handbook",
            PdfReadError("invalid pdf"),
        ),
    ],
    ids=["docx", "xlsx", "xls", "pdf"],
)
def test_known_parser_library_errors_map_to_422(
    monkeypatch, kind, name, content, content_type, target, error
) -> None:
    def fail_parse(document):
        raise error

    monkeypatch.setattr(parsing_service, target, fail_parse)

    response = post_document(kind, name, content, content_type)

    assert response.status_code == 422
    assert response.json() == {"detail": {"code": "DOCUMENT_PARSE_FAILED"}}


def test_rejects_unsupported_kind_and_format_pair_with_stable_code() -> None:
    response = post_document(
        "CURRICULUM", "handbook.pdf", make_pdf(), PDF_CONTENT_TYPE
    )

    assert response.status_code == 400
    assert response.json() == {"detail": {"code": "UNSUPPORTED_KIND_FORMAT"}}


def test_rejects_unknown_kind_with_stable_code() -> None:
    response = post_document("TRANSCRIPT", "curriculum.docx", make_docx(), DOCX_CONTENT_TYPE)

    assert response.status_code == 400
    assert response.json() == {"detail": {"code": "UNSUPPORTED_DOCUMENT_KIND"}}


def test_malformed_document_returns_422_without_leaking_content(
    caplog,
) -> None:
    source_marker = "private-source-text-marker"
    raw_marker = b"private-raw-byte-marker"
    malformed = make_malformed_docx(source_marker.encode() + raw_marker)

    with caplog.at_level(logging.DEBUG):
        response = post_document(
            "CURRICULUM", "unsafe-display-name.docx", malformed, DOCX_CONTENT_TYPE
        )

    assert response.status_code == 422
    assert response.json() == {"detail": {"code": "DOCUMENT_PARSE_FAILED"}}
    assert source_marker not in response.text
    assert raw_marker.decode() not in response.text
    assert "unsafe-display-name" not in response.text
    assert source_marker not in caplog.text
    assert raw_marker.decode() not in caplog.text


def test_parse_requests_do_not_write_public_database_tables() -> None:
    before = public_row_counts()

    first = post_document("CURRICULUM", "curriculum.docx", make_docx(), DOCX_CONTENT_TYPE)
    second = post_document("FRESHMAN_HANDBOOK", "handbook.pdf", make_pdf(), PDF_CONTENT_TYPE)
    after = public_row_counts()

    assert first.status_code == 200
    assert second.status_code == 200
    assert before == after


def test_raw_bytes_and_source_text_are_not_logged(caplog) -> None:
    source_text = "private-source-text-marker"
    raw_marker = b"private-raw-byte-marker"
    content = make_private_docx(source_text, raw_marker)

    with caplog.at_level(logging.DEBUG):
        response = post_document(
            "CURRICULUM", "private.docx", content, DOCX_CONTENT_TYPE
        )

    assert response.status_code == 200
    assert source_text not in caplog.text
    assert raw_marker.decode() not in caplog.text
