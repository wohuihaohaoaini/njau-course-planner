from fastapi import APIRouter, HTTPException, Request

from app.parsing.contracts import DocumentParseResult
from app.parsing.file_validation import DocumentValidationError
from app.parsing.multipart import MultipartRequestError, parse_multipart_request
from app.parsing.service import DocumentParseError, parse_uploaded_document


router = APIRouter()


@router.post("/parsing/documents", response_model=DocumentParseResult)
async def parse_document(request: Request) -> DocumentParseResult:
    try:
        multipart = await parse_multipart_request(request)
    except MultipartRequestError as error:
        raise HTTPException(
            status_code=error.status_code,
            detail={"code": error.code},
        ) from None

    try:
        return await parse_uploaded_document(multipart.kind, multipart.upload)
    except DocumentValidationError as error:
        raise HTTPException(status_code=400, detail={"code": error.code}) from None
    except DocumentParseError:
        raise HTTPException(
            status_code=422,
            detail={"code": "DOCUMENT_PARSE_FAILED"},
        ) from None
    finally:
        await multipart.upload.close()
