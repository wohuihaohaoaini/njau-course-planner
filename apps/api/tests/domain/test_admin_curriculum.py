from decimal import Decimal

import pytest

from app.domain.admin_curriculum import (
    AdminProgramMetadata,
    build_admin_draft,
    validate_admin_draft,
)
from app.parsing.contracts import (
    CandidateConfidence,
    CreditValue,
    DocumentFormat,
    DocumentKind,
    DocumentParseResult,
    ParsedCourseCandidate,
    SourceEvidence,
)
from app.services.admin_curricula import (
    DraftConflictError,
    ensure_source_identity_unchanged,
)


def candidate(
    name: str,
    credits: str,
    section: str,
    term: int,
) -> ParsedCourseCandidate:
    return ParsedCourseCandidate(
        course_code=None,
        course_name=name,
        english_name=None,
        terms=[term],
        category=None,
        markers=[],
        credit=CreditValue(value=Decimal(credits), counted=True, original=credits),
        confidence=CandidateConfidence.HIGH,
        evidence=SourceEvidence(
            file_name="生态学培养方案.docx",
            table_index=0,
            row_number=2,
            section_path=[section],
            original_text_sha256="a" * 64,
        ),
    )


def metadata() -> AdminProgramMetadata:
    return AdminProgramMetadata(
        program_version_id="ecology-2025",
        school="南京农业大学",
        college="资源与环境科学学院",
        major="生态学",
        entry_year=2025,
        revision="2026.3",
        total_credits=Decimal("160"),
        source_document_name="生态学培养方案",
        source_sha256="b" * 64,
    )


def test_builds_editable_rules_and_course_mappings_from_curriculum_sections() -> None:
    parsed = DocumentParseResult(
        detected_kind=DocumentKind.CURRICULUM,
        detected_format=DocumentFormat.DOCX,
        source_sha256="b" * 64,
        course_candidates=[
            candidate("普通生态学Ⅰ", "2", "专业必修课", 3),
            candidate("植物生态学", "2", "专业选修课", 5),
            candidate("生态学认知实习", "1", "集中实践环节", 3),
            candidate("高等数学", "5", "公共必修课", 1),
        ],
    )

    draft = build_admin_draft(metadata(), parsed)
    by_name = {course.name: course for course in draft.courses}

    assert by_name["普通生态学Ⅰ"].primary_requirement_id.endswith(
        ".professional-required"
    )
    assert by_name["普通生态学Ⅰ"].selection_mode == "AUTO_PRELOADED"
    assert by_name["植物生态学"].primary_requirement_id.endswith(
        ".professional-elective"
    )
    assert by_name["植物生态学"].selection_mode == "SELF_SELECT"
    assert by_name["生态学认知实习"].primary_requirement_id.endswith(".practice")
    assert by_name["生态学认知实习"].selection_mode == "ASSIGNED"
    assert by_name["高等数学"].primary_requirement_id.endswith(".public-required")
    assert {course.recommended_term for course in draft.courses} == {1, 3, 5}


def test_blocks_publication_until_elective_minimum_is_confirmed() -> None:
    parsed = DocumentParseResult(
        detected_kind=DocumentKind.CURRICULUM,
        detected_format=DocumentFormat.DOCX,
        source_sha256="b" * 64,
        course_candidates=[
            candidate("植物生态学", "2", "专业选修课", 5),
        ],
    )

    draft = build_admin_draft(metadata(), parsed)
    report = validate_admin_draft(draft)

    assert report.publishable is False
    assert any(
        issue.code == "REQUIREMENT_MINIMUM_UNCONFIRMED"
        for issue in report.issues
    )


def test_accepts_reviewed_draft_and_warns_for_courses_without_term() -> None:
    parsed = DocumentParseResult(
        detected_kind=DocumentKind.CURRICULUM,
        detected_format=DocumentFormat.DOCX,
        source_sha256="b" * 64,
        course_candidates=[
            candidate("植物生态学", "2", "专业选修课", 5),
        ],
    )
    draft = build_admin_draft(metadata(), parsed)
    elective = next(
        requirement
        for requirement in draft.requirements
        if requirement.requirement_id.endswith(".professional-elective")
    )
    elective.minimum_credits = Decimal("20")
    draft.courses[0].recommended_term = None

    report = validate_admin_draft(draft)

    assert report.publishable is True
    assert any(issue.code == "COURSE_TERM_MISSING" for issue in report.issues)


def test_rejects_changing_import_source_identity_during_review() -> None:
    parsed = DocumentParseResult(
        detected_kind=DocumentKind.CURRICULUM,
        detected_format=DocumentFormat.DOCX,
        source_sha256="b" * 64,
        course_candidates=[
            candidate("Plant Ecology", "2", "professional elective", 5),
        ],
    )
    existing = build_admin_draft(metadata(), parsed)
    replacement = existing.model_copy(deep=True)
    replacement.metadata.source_sha256 = "c" * 64

    with pytest.raises(DraftConflictError, match="source identity"):
        ensure_source_identity_unchanged(existing, replacement)
