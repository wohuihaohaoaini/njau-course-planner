from __future__ import annotations

from uuid import NAMESPACE_URL, UUID, uuid4, uuid5

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.db.models import (
    AdminPublicationEventRow,
    CourseMappingRow,
    CourseRow,
    CurriculumDraftRow,
    ProgramVersionRow,
    RequirementRow,
    SourceDocumentRow,
)
from app.domain.admin_curriculum import (
    AdminCurriculumDraft,
    AdminProgramMetadata,
    AdminValidationReport,
    build_admin_draft,
    draft_to_rule_set,
    validate_admin_draft,
)
from app.domain.matcher import normalize_course_name
from app.parsing.contracts import DocumentParseResult


class DraftNotFoundError(KeyError):
    pass


class DraftConflictError(ValueError):
    pass


def ensure_source_identity_unchanged(
    existing: AdminCurriculumDraft,
    replacement: AdminCurriculumDraft,
) -> None:
    immutable_fields = (
        "program_version_id",
        "source_document_name",
        "source_sha256",
    )
    changed = [
        field
        for field in immutable_fields
        if getattr(existing.metadata, field) != getattr(replacement.metadata, field)
    ]
    if changed:
        raise DraftConflictError(
            "curriculum source identity cannot be changed after import"
        )


def create_curriculum_draft(
    session: Session,
    metadata: AdminProgramMetadata,
    parsed: DocumentParseResult,
) -> CurriculumDraftRow:
    draft = build_admin_draft(metadata, parsed)
    report = validate_admin_draft(draft)
    row = CurriculumDraftRow(
        id=uuid4(),
        status="DRAFT",
        source_name=metadata.source_document_name,
        source_sha256=metadata.source_sha256,
        payload=draft.model_dump(mode="json"),
        validation=report.model_dump(mode="json"),
        published_program_version_id=None,
    )
    session.add(row)
    session.commit()
    session.refresh(row)
    return row


def list_curriculum_drafts(session: Session) -> list[CurriculumDraftRow]:
    return list(
        session.scalars(
            select(CurriculumDraftRow).order_by(
                CurriculumDraftRow.updated_at.desc(),
            )
        )
    )


def get_curriculum_draft(
    session: Session,
    draft_id: UUID,
) -> CurriculumDraftRow:
    row = session.get(CurriculumDraftRow, draft_id)
    if row is None:
        raise DraftNotFoundError(draft_id)
    return row


def replace_curriculum_draft(
    session: Session,
    draft_id: UUID,
    draft: AdminCurriculumDraft,
) -> CurriculumDraftRow:
    row = get_curriculum_draft(session, draft_id)
    if row.status == "PUBLISHED":
        raise DraftConflictError("published drafts are immutable")
    existing = AdminCurriculumDraft.model_validate(row.payload)
    ensure_source_identity_unchanged(existing, draft)
    report = validate_admin_draft(draft)
    row.payload = draft.model_dump(mode="json")
    row.validation = report.model_dump(mode="json")
    row.status = "VALIDATED" if report.publishable else "DRAFT"
    session.commit()
    session.refresh(row)
    return row


def validate_curriculum_draft(
    session: Session,
    draft_id: UUID,
) -> AdminValidationReport:
    row = get_curriculum_draft(session, draft_id)
    draft = AdminCurriculumDraft.model_validate(row.payload)
    report = validate_admin_draft(draft)
    row.validation = report.model_dump(mode="json")
    if row.status != "PUBLISHED":
        row.status = "VALIDATED" if report.publishable else "DRAFT"
    session.commit()
    return report


def publish_curriculum_draft(
    session: Session,
    draft_id: UUID,
    actor: str,
) -> CurriculumDraftRow:
    row = get_curriculum_draft(session, draft_id)
    if row.status == "PUBLISHED":
        raise DraftConflictError("draft is already published")

    draft = AdminCurriculumDraft.model_validate(row.payload)
    rules = draft_to_rule_set(draft)
    metadata = draft.metadata
    if session.get(ProgramVersionRow, metadata.program_version_id) is not None:
        raise DraftConflictError("program version id already exists")

    source = session.scalar(
        select(SourceDocumentRow).where(
            SourceDocumentRow.sha256 == metadata.source_sha256,
        )
    )
    if source is None:
        source = SourceDocumentRow(
            id=uuid4(),
            name=metadata.source_document_name,
            publisher=metadata.school,
            published_on=None,
            revision=metadata.revision,
            scope={"program_version_id": metadata.program_version_id},
            sha256=metadata.source_sha256,
            review_status="PUBLISHED",
        )
        session.add(source)
        session.flush()

    program = ProgramVersionRow(
        id=metadata.program_version_id,
        school=metadata.school,
        college=metadata.college,
        major=metadata.major,
        entry_year=metadata.entry_year,
        revision=metadata.revision,
        status="PUBLISHED",
        total_credits=metadata.total_credits,
        source_document_id=source.id,
    )
    session.add(program)
    session.flush()

    requirement_db_ids: dict[str, str] = {}
    for requirement in rules.requirements:
        db_id = f"{metadata.program_version_id}:{requirement.requirement_id}"
        requirement_db_ids[requirement.requirement_id] = db_id
        session.add(
            RequirementRow(
                id=db_id,
                program_version_id=metadata.program_version_id,
                rule_key=requirement.requirement_id,
                name=requirement.name,
                kind=requirement.kind.value,
                counting_mode=requirement.counting_mode.value,
                minimum_credits=requirement.minimum_credits,
                minimum_courses=requirement.minimum_courses,
                recommendation_priority=requirement.recommendation_priority,
                included_in_scope=requirement.included_in_scope,
                active_goals=[goal.value for goal in requirement.active_goals],
                source_document_id=source.id,
            )
        )
    session.flush()

    for course in rules.catalog:
        if session.get(CourseRow, course.course_id) is not None:
            raise DraftConflictError(f"course id already exists: {course.course_id}")
        session.add(
            CourseRow(
                id=course.course_id,
                course_code=course.course_code,
                name=course.name,
                normalized_name=normalize_course_name(course.name),
                credits=course.credits,
                aliases=course.aliases,
            )
        )
        session.add(
            CourseMappingRow(
                id=uuid5(
                    NAMESPACE_URL,
                    (
                        f"njau-mapping:{metadata.program_version_id}:"
                        f"{course.course_id}"
                    ),
                ),
                program_version_id=metadata.program_version_id,
                course_id=course.course_id,
                primary_requirement_id=requirement_db_ids[
                    course.primary_requirement_id
                ],
                tag_requirement_ids=course.tag_requirement_ids,
                counts_toward_progress=course.counts_toward_progress,
                recommended_term=course.recommended_term,
                selection_mode=course.selection_mode.value,
            )
        )

    row.status = "PUBLISHED"
    row.published_program_version_id = metadata.program_version_id
    row.validation = validate_admin_draft(draft).model_dump(mode="json")
    session.add(
        AdminPublicationEventRow(
            id=uuid4(),
            draft_id=row.id,
            program_version_id=metadata.program_version_id,
            action="PUBLISH",
            actor=actor,
        )
    )
    session.commit()
    session.refresh(row)
    return row


def draft_summary(row: CurriculumDraftRow) -> dict[str, object]:
    payload = AdminCurriculumDraft.model_validate(row.payload)
    return {
        "id": row.id,
        "status": row.status,
        "program_version_id": payload.metadata.program_version_id,
        "major": payload.metadata.major,
        "entry_year": payload.metadata.entry_year,
        "revision": payload.metadata.revision,
        "course_count": len(payload.courses),
        "updated_at": row.updated_at,
    }


def draft_detail(row: CurriculumDraftRow) -> dict[str, object]:
    return {
        **draft_summary(row),
        "draft": row.payload,
        "validation": row.validation,
        "published_program_version_id": row.published_program_version_id,
    }
