from __future__ import annotations

from datetime import datetime
from decimal import Decimal
from hmac import compare_digest
from typing import Annotated
from uuid import UUID

from fastapi import APIRouter, Depends, Header, HTTPException, Query, Request
from pydantic import BaseModel, ConfigDict
from sqlalchemy.orm import Session

from app.core.config import Settings
from app.db.session import get_session
from app.domain.admin_curriculum import (
    AdminCurriculumDraft,
    AdminProgramMetadata,
    AdminValidationReport,
)
from app.parsing.file_validation import DocumentValidationError
from app.parsing.multipart import MultipartRequestError, parse_multipart_request
from app.parsing.service import DocumentParseError, parse_uploaded_document
from app.services.admin_curricula import (
    DraftConflictError,
    DraftNotFoundError,
    create_curriculum_draft,
    draft_detail,
    draft_summary,
    get_curriculum_draft,
    list_curriculum_drafts,
    publish_curriculum_draft,
    replace_curriculum_draft,
    validate_curriculum_draft,
)


router = APIRouter(prefix="/admin", tags=["admin"])
SessionDependency = Annotated[Session, Depends(get_session)]


class AdminSessionResponse(BaseModel):
    authenticated: bool


class DraftSummaryResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: UUID
    status: str
    program_version_id: str
    major: str
    entry_year: int
    revision: str
    course_count: int
    updated_at: datetime


class DraftDetailResponse(DraftSummaryResponse):
    draft: AdminCurriculumDraft
    validation: AdminValidationReport | None
    published_program_version_id: str | None


def require_admin(
    request: Request,
    authorization: Annotated[str | None, Header()] = None,
) -> str:
    settings: Settings = request.app.state.settings
    configured = settings.admin_api_key
    if configured is None:
        raise HTTPException(
            status_code=503,
            detail="管理员后台尚未配置",
        )
    if authorization is None or not authorization.startswith("Bearer "):
        raise HTTPException(status_code=401, detail="需要管理员凭据")
    supplied = authorization.removeprefix("Bearer ").strip()
    if not compare_digest(supplied, configured.get_secret_value()):
        raise HTTPException(status_code=403, detail="管理员凭据无效")
    return "single-admin"


AdminDependency = Annotated[str, Depends(require_admin)]


def _not_found() -> HTTPException:
    return HTTPException(status_code=404, detail="培养方案草稿不存在")


@router.post("/session/verify", response_model=AdminSessionResponse)
def verify_admin_session(_: AdminDependency) -> AdminSessionResponse:
    return AdminSessionResponse(authenticated=True)


@router.get("/curricula", response_model=list[DraftSummaryResponse])
def list_admin_curricula(
    _: AdminDependency,
    session: SessionDependency,
) -> list[dict[str, object]]:
    return [draft_summary(row) for row in list_curriculum_drafts(session)]


@router.post("/curricula/import", response_model=DraftDetailResponse)
async def import_admin_curriculum(
    request: Request,
    _: AdminDependency,
    session: SessionDependency,
    program_version_id: Annotated[str, Query(min_length=3, max_length=120)],
    school: Annotated[str, Query(min_length=1, max_length=120)],
    college: Annotated[str, Query(min_length=1, max_length=120)],
    major: Annotated[str, Query(min_length=1, max_length=120)],
    entry_year: Annotated[int, Query(ge=2000, le=2100)],
    revision: Annotated[str, Query(min_length=1, max_length=80)],
    total_credits: Annotated[Decimal, Query(gt=0, le=300)],
    source_document_name: Annotated[str, Query(min_length=1, max_length=255)],
) -> dict[str, object]:
    try:
        multipart = await parse_multipart_request(request)
        parsed = await parse_uploaded_document("CURRICULUM", multipart.upload)
    except MultipartRequestError as error:
        raise HTTPException(
            status_code=error.status_code,
            detail={"code": error.code},
        ) from None
    except DocumentValidationError as error:
        raise HTTPException(status_code=400, detail={"code": error.code}) from None
    except DocumentParseError:
        raise HTTPException(
            status_code=422,
            detail={"code": "DOCUMENT_PARSE_FAILED"},
        ) from None

    metadata = AdminProgramMetadata(
        program_version_id=program_version_id,
        school=school,
        college=college,
        major=major,
        entry_year=entry_year,
        revision=revision,
        total_credits=total_credits,
        source_document_name=source_document_name,
        source_sha256=parsed.source_sha256,
    )
    row = create_curriculum_draft(session, metadata, parsed)
    return draft_detail(row)


@router.get("/curricula/{draft_id}", response_model=DraftDetailResponse)
def get_admin_curriculum(
    draft_id: UUID,
    _: AdminDependency,
    session: SessionDependency,
) -> dict[str, object]:
    try:
        return draft_detail(get_curriculum_draft(session, draft_id))
    except DraftNotFoundError:
        raise _not_found() from None


@router.put("/curricula/{draft_id}", response_model=DraftDetailResponse)
def update_admin_curriculum(
    draft_id: UUID,
    draft: AdminCurriculumDraft,
    _: AdminDependency,
    session: SessionDependency,
) -> dict[str, object]:
    try:
        row = replace_curriculum_draft(session, draft_id, draft)
        return draft_detail(row)
    except DraftNotFoundError:
        raise _not_found() from None
    except DraftConflictError as error:
        raise HTTPException(status_code=409, detail=str(error)) from None


@router.post(
    "/curricula/{draft_id}/validate",
    response_model=AdminValidationReport,
)
def validate_admin_curriculum(
    draft_id: UUID,
    _: AdminDependency,
    session: SessionDependency,
) -> AdminValidationReport:
    try:
        return validate_curriculum_draft(session, draft_id)
    except DraftNotFoundError:
        raise _not_found() from None


@router.post("/curricula/{draft_id}/publish", response_model=DraftDetailResponse)
def publish_admin_curriculum(
    draft_id: UUID,
    actor: AdminDependency,
    session: SessionDependency,
) -> dict[str, object]:
    try:
        return draft_detail(publish_curriculum_draft(session, draft_id, actor))
    except DraftNotFoundError:
        raise _not_found() from None
    except (DraftConflictError, ValueError) as error:
        raise HTTPException(status_code=409, detail=str(error)) from None
