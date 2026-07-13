from __future__ import annotations

from starlette.datastructures import UploadFile

from app.parsing.contracts import DocumentFormat, DocumentKind, DocumentParseResult
from app.parsing.docx_curriculum import parse_curriculum_docx
from app.parsing.file_validation import DocumentValidationError, read_validated_upload
from app.parsing.pdf_handbook import parse_freshman_handbook
from app.parsing.spreadsheet_offerings import parse_public_offerings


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
            (DocumentKind.CURRICULUM, DocumentFormat.DOCX): parse_curriculum_docx,
            (
                DocumentKind.PUBLIC_OFFERINGS,
                DocumentFormat.XLSX,
            ): parse_public_offerings,
            (DocumentKind.PUBLIC_OFFERINGS, DocumentFormat.XLS): parse_public_offerings,
            (
                DocumentKind.FRESHMAN_HANDBOOK,
                DocumentFormat.PDF,
            ): parse_freshman_handbook,
        }
        parser = dispatch.get((kind, document.format))
        if parser is None:
            raise DocumentValidationError("UNSUPPORTED_KIND_FORMAT")
        return parser(document)
    finally:
        await upload.close()

