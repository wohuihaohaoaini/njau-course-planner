from __future__ import annotations

from zipfile import BadZipFile

from docx.opc.exceptions import PackageNotFoundError
from lxml.etree import XMLSyntaxError
from openpyxl.utils.exceptions import InvalidFileException
from pypdf.errors import PdfReadError
from starlette.datastructures import UploadFile
from xlrd import XLRDError
from xlrd.compdoc import CompDocError

from app.parsing.contracts import DocumentFormat, DocumentKind, DocumentParseResult
from app.parsing.docx_curriculum import CurriculumLoadError, parse_curriculum_docx
from app.parsing.file_validation import (
    DocumentValidationError,
    ValidatedDocument,
    read_validated_upload,
)
from app.parsing.pdf_handbook import parse_freshman_handbook
from app.parsing.ooxml import OOXMLPackageError, validate_ooxml_package
from app.parsing.spreadsheet_offerings import (
    SpreadsheetLoadError,
    parse_public_offerings,
)


_DOCX_REQUIRED_MEMBERS = frozenset(
    {"[Content_Types].xml", "_rels/.rels", "word/document.xml"}
)
_XLSX_REQUIRED_MEMBERS = frozenset(
    {
        "[Content_Types].xml",
        "_rels/.rels",
        "xl/workbook.xml",
        "xl/_rels/workbook.xml.rels",
    }
)


class DocumentParseError(Exception):
    pass


def _parse_curriculum(document: ValidatedDocument) -> DocumentParseResult:
    try:
        validate_ooxml_package(
            document.content,
            _DOCX_REQUIRED_MEMBERS,
            "word/document.xml",
        )
        return parse_curriculum_docx(document)
    except (
        BadZipFile,
        CurriculumLoadError,
        OOXMLPackageError,
        PackageNotFoundError,
        XMLSyntaxError,
    ) as error:
        raise DocumentParseError from error


def _parse_offerings_xlsx(document: ValidatedDocument) -> DocumentParseResult:
    try:
        validate_ooxml_package(
            document.content,
            _XLSX_REQUIRED_MEMBERS,
            "xl/workbook.xml",
        )
        return parse_public_offerings(document)
    except (
        BadZipFile,
        InvalidFileException,
        OOXMLPackageError,
        SpreadsheetLoadError,
        XMLSyntaxError,
    ) as error:
        raise DocumentParseError from error


def _parse_offerings_xls(document: ValidatedDocument) -> DocumentParseResult:
    try:
        return parse_public_offerings(document)
    except (CompDocError, XLRDError) as error:
        raise DocumentParseError from error


def _parse_handbook(document: ValidatedDocument) -> DocumentParseResult:
    try:
        return parse_freshman_handbook(document)
    except PdfReadError as error:
        raise DocumentParseError from error


async def parse_uploaded_document(
    kind_value: str, upload: UploadFile
) -> DocumentParseResult:
    try:
        try:
            kind = DocumentKind(kind_value)
        except ValueError:
            raise DocumentValidationError("UNSUPPORTED_DOCUMENT_KIND") from None
        if kind is DocumentKind.UNKNOWN:
            raise DocumentValidationError("UNSUPPORTED_DOCUMENT_KIND")

        document = await read_validated_upload(upload)
        dispatch = {
            (DocumentKind.CURRICULUM, DocumentFormat.DOCX): _parse_curriculum,
            (
                DocumentKind.PUBLIC_OFFERINGS,
                DocumentFormat.XLSX,
            ): _parse_offerings_xlsx,
            (DocumentKind.PUBLIC_OFFERINGS, DocumentFormat.XLS): _parse_offerings_xls,
            (
                DocumentKind.FRESHMAN_HANDBOOK,
                DocumentFormat.PDF,
            ): _parse_handbook,
        }
        parser = dispatch.get((kind, document.format))
        if parser is None:
            raise DocumentValidationError("UNSUPPORTED_KIND_FORMAT")
        return parser(document)
    finally:
        await upload.close()
