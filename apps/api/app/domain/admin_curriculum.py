from __future__ import annotations

from decimal import Decimal
from enum import StrEnum
from hashlib import sha256
import re

from pydantic import Field

from app.domain.catalog import CatalogCourse
from app.domain.contracts import StrictModel
from app.domain.enums import (
    AnalysisGoal,
    CountingMode,
    RequirementKind,
    SelectionMode,
)
from app.domain.matcher import normalize_course_name
from app.domain.rules import RequirementRule, RuleSet
from app.parsing.contracts import DocumentParseResult, ParsedCourseCandidate


class AdminProgramMetadata(StrictModel):
    program_version_id: str = Field(pattern=r"^[a-z0-9][a-z0-9._-]{2,119}$")
    school: str = Field(min_length=1, max_length=120)
    college: str = Field(min_length=1, max_length=120)
    major: str = Field(min_length=1, max_length=120)
    entry_year: int = Field(ge=2000, le=2100)
    revision: str = Field(min_length=1, max_length=80)
    total_credits: Decimal = Field(gt=0, le=300)
    source_document_name: str = Field(min_length=1, max_length=255)
    source_sha256: str = Field(pattern=r"^[0-9a-f]{64}$")


class AdminRequirementDraft(StrictModel):
    requirement_id: str = Field(min_length=1, max_length=160)
    name: str = Field(min_length=1, max_length=160)
    minimum_credits: Decimal = Field(default=Decimal("0"), ge=0, le=300)
    minimum_courses: int = Field(default=0, ge=0, le=100)
    recommendation_priority: int = Field(default=50, ge=1, le=100)
    kind: RequirementKind = RequirementKind.ORDINARY
    counting_mode: CountingMode = CountingMode.PRIMARY
    included_in_scope: bool = True
    active_goals: list[AnalysisGoal] = Field(default_factory=list)


class AdminCourseDraft(StrictModel):
    course_id: str = Field(min_length=1, max_length=120)
    course_code: str | None = Field(default=None, max_length=80)
    name: str = Field(min_length=1, max_length=255)
    credits: Decimal = Field(gt=0, le=30)
    aliases: list[str] = Field(default_factory=list)
    primary_requirement_id: str = Field(min_length=1, max_length=160)
    tag_requirement_ids: list[str] = Field(default_factory=list)
    counts_toward_progress: bool = True
    recommended_term: int | None = Field(default=None, ge=1, le=8)
    selection_mode: SelectionMode = SelectionMode.UNKNOWN
    source_section: list[str] = Field(default_factory=list)
    source_row_number: int | None = Field(default=None, ge=0)


class AdminCurriculumDraft(StrictModel):
    metadata: AdminProgramMetadata
    requirements: list[AdminRequirementDraft]
    courses: list[AdminCourseDraft]
    parser_warnings: list[str] = Field(default_factory=list)


class ValidationSeverity(StrEnum):
    BLOCKING = "BLOCKING"
    WARNING = "WARNING"


class AdminValidationIssue(StrictModel):
    severity: ValidationSeverity
    code: str
    message: str
    target: str | None = None


class AdminValidationReport(StrictModel):
    publishable: bool
    issues: list[AdminValidationIssue]


def _has_section(candidate: ParsedCourseCandidate, heading: str) -> bool:
    normalized = re.sub(r"\s+", "", heading)
    return any(
        re.sub(r"\s+", "", section).startswith(normalized)
        for section in candidate.evidence.section_path
    )


def _requirement_id(program_version_id: str, suffix: str) -> str:
    return f"{program_version_id}.{suffix}"


def _mapping(
    program_version_id: str,
    candidate: ParsedCourseCandidate,
) -> tuple[str, SelectionMode, bool]:
    if _has_section(candidate, "集中实践环节"):
        return (
            _requirement_id(program_version_id, "practice"),
            SelectionMode.ASSIGNED,
            False,
        )
    if _has_section(candidate, "专业必修课"):
        return (
            _requirement_id(program_version_id, "professional-required"),
            SelectionMode.AUTO_PRELOADED,
            True,
        )
    if _has_section(candidate, "专业选修课"):
        return (
            _requirement_id(program_version_id, "professional-elective"),
            SelectionMode.SELF_SELECT,
            True,
        )
    return (
        _requirement_id(program_version_id, "public-required"),
        SelectionMode.AUTO_PRELOADED,
        True,
    )


def _course_id(
    program_version_id: str,
    name: str,
    credits: Decimal,
    course_code: str | None,
) -> str:
    identity = (
        f"{program_version_id}:{normalize_course_name(name)}:"
        f"{credits.normalize()}"
    )
    digest = sha256(identity.encode("utf-8")).hexdigest()[:12]
    code = re.sub(r"[^a-z0-9._-]+", "-", (course_code or "uncoded").casefold())
    return f"admin.{program_version_id}.{code.strip('-') or 'uncoded'}.{digest}"


def build_admin_draft(
    metadata: AdminProgramMetadata,
    parsed: DocumentParseResult,
) -> AdminCurriculumDraft:
    if parsed.source_sha256 != metadata.source_sha256:
        raise ValueError("source SHA-256 does not match parsed document")

    totals = {
        "public-required": Decimal("0"),
        "professional-required": Decimal("0"),
        "professional-elective": Decimal("0"),
        "practice": Decimal("0"),
    }
    courses: list[AdminCourseDraft] = []
    for candidate in parsed.course_candidates:
        primary, selection_mode, in_scope = _mapping(
            metadata.program_version_id,
            candidate,
        )
        suffix = primary.rsplit(".", 1)[-1]
        if candidate.credit.counted:
            totals[suffix] += candidate.credit.value
        courses.append(
            AdminCourseDraft(
                course_id=_course_id(
                    metadata.program_version_id,
                    candidate.course_name,
                    candidate.credit.value,
                    candidate.course_code,
                ),
                course_code=candidate.course_code,
                name=candidate.course_name,
                credits=candidate.credit.value,
                aliases=(
                    [candidate.english_name]
                    if candidate.english_name is not None
                    else []
                ),
                primary_requirement_id=primary,
                counts_toward_progress=(
                    candidate.included_in_progress and in_scope
                ),
                recommended_term=(
                    candidate.terms[0] if len(candidate.terms) == 1 else None
                ),
                selection_mode=selection_mode,
                source_section=candidate.evidence.section_path,
                source_row_number=candidate.evidence.row_number,
            )
        )

    definitions = [
        ("public-required", "公共必修课", True, RequirementKind.ORDINARY, 20),
        (
            "professional-required",
            "专业必修课",
            True,
            RequirementKind.ORDINARY,
            10,
        ),
        (
            "professional-elective",
            "专业选修课",
            True,
            RequirementKind.ORDINARY,
            30,
        ),
        (
            "practice",
            "集中实践环节（不纳入学生选课建议）",
            False,
            RequirementKind.PRACTICE_EXCLUDED,
            90,
        ),
    ]
    requirements = [
        AdminRequirementDraft(
            requirement_id=_requirement_id(metadata.program_version_id, suffix),
            name=name,
            minimum_credits=(
                Decimal("0")
                if suffix == "professional-elective"
                else totals[suffix]
            ),
            recommendation_priority=priority,
            kind=kind,
            included_in_scope=included,
        )
        for suffix, name, included, kind, priority in definitions
        if totals[suffix] > 0
    ]
    return AdminCurriculumDraft(
        metadata=metadata,
        requirements=requirements,
        courses=courses,
        parser_warnings=[warning.message for warning in parsed.warnings],
    )


def validate_admin_draft(
    draft: AdminCurriculumDraft,
) -> AdminValidationReport:
    issues: list[AdminValidationIssue] = []
    requirements = {
        requirement.requirement_id: requirement
        for requirement in draft.requirements
    }
    if len(requirements) != len(draft.requirements):
        issues.append(
            AdminValidationIssue(
                severity=ValidationSeverity.BLOCKING,
                code="DUPLICATE_REQUIREMENT_ID",
                message="存在重复的课程模块编号。",
            )
        )

    identities: set[tuple[str, Decimal]] = set()
    for course in draft.courses:
        identity = (normalize_course_name(course.name), course.credits)
        if identity in identities:
            issues.append(
                AdminValidationIssue(
                    severity=ValidationSeverity.BLOCKING,
                    code="DUPLICATE_COURSE",
                    message=f"课程“{course.name}”与同学分课程重复。",
                    target=course.course_id,
                )
            )
        identities.add(identity)
        if course.primary_requirement_id not in requirements:
            issues.append(
                AdminValidationIssue(
                    severity=ValidationSeverity.BLOCKING,
                    code="UNKNOWN_PRIMARY_REQUIREMENT",
                    message=f"课程“{course.name}”没有有效的主课程模块。",
                    target=course.course_id,
                )
            )
        unknown_tags = set(course.tag_requirement_ids) - requirements.keys()
        if unknown_tags:
            issues.append(
                AdminValidationIssue(
                    severity=ValidationSeverity.BLOCKING,
                    code="UNKNOWN_TAG_REQUIREMENT",
                    message=f"课程“{course.name}”引用了不存在的附加模块。",
                    target=course.course_id,
                )
            )
        if course.recommended_term is None:
            issues.append(
                AdminValidationIssue(
                    severity=ValidationSeverity.WARNING,
                    code="COURSE_TERM_MISSING",
                    message=f"课程“{course.name}”尚未确认推荐学期。",
                    target=course.course_id,
                )
            )

    for requirement in draft.requirements:
        has_courses = any(
            course.primary_requirement_id == requirement.requirement_id
            for course in draft.courses
        )
        if not has_courses and requirement.counting_mode is CountingMode.PRIMARY:
            issues.append(
                AdminValidationIssue(
                    severity=ValidationSeverity.BLOCKING,
                    code="EMPTY_PRIMARY_REQUIREMENT",
                    message=f"课程模块“{requirement.name}”没有课程。",
                    target=requirement.requirement_id,
                )
            )
        if (
            requirement.included_in_scope
            and requirement.counting_mode is CountingMode.PRIMARY
            and requirement.minimum_credits == 0
            and requirement.minimum_courses == 0
        ):
            issues.append(
                AdminValidationIssue(
                    severity=ValidationSeverity.BLOCKING,
                    code="REQUIREMENT_MINIMUM_UNCONFIRMED",
                    message=f"请确认课程模块“{requirement.name}”的最低学分或门数。",
                    target=requirement.requirement_id,
                )
            )

    if not draft.courses:
        issues.append(
            AdminValidationIssue(
                severity=ValidationSeverity.BLOCKING,
                code="NO_COURSES",
                message="培养方案中没有可发布课程。",
            )
        )
    return AdminValidationReport(
        publishable=not any(
            issue.severity is ValidationSeverity.BLOCKING for issue in issues
        ),
        issues=issues,
    )


def draft_to_rule_set(draft: AdminCurriculumDraft) -> RuleSet:
    report = validate_admin_draft(draft)
    if not report.publishable:
        raise ValueError("draft has blocking validation issues")
    source = draft.metadata.source_document_name
    version = draft.metadata.revision
    return RuleSet(
        program_version_id=draft.metadata.program_version_id,
        rule_version=version,
        requirements=[
            RequirementRule(
                requirement_id=requirement.requirement_id,
                name=requirement.name,
                minimum_credits=requirement.minimum_credits,
                minimum_courses=requirement.minimum_courses,
                recommendation_priority=requirement.recommendation_priority,
                kind=requirement.kind,
                counting_mode=requirement.counting_mode,
                included_in_scope=requirement.included_in_scope,
                active_goals=requirement.active_goals,
                source_document=source,
                source_version=version,
            )
            for requirement in draft.requirements
        ],
        catalog=[
            CatalogCourse(
                course_id=course.course_id,
                course_code=course.course_code,
                name=course.name,
                credits=course.credits,
                aliases=course.aliases,
                primary_requirement_id=course.primary_requirement_id,
                tag_requirement_ids=course.tag_requirement_ids,
                counts_toward_progress=course.counts_toward_progress,
                recommended_term=course.recommended_term,
                selection_mode=course.selection_mode,
            )
            for course in draft.courses
        ],
    )
