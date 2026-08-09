from __future__ import annotations

from decimal import Decimal
from enum import StrEnum
from hashlib import sha256
import re

from pydantic import Field

from app.domain.catalog import CatalogCourse
from app.domain.contracts import StrictModel
from app.domain.curriculum_sections import (
    PRIMARY_DEFINITIONS,
    PROFESSIONAL_ELECTIVE,
    SourceTagDefinition,
    clean_section_name,
    declared_credit,
    known_tag,
    normalize_section,
    primary_for_candidate,
    tag_for_candidate,
)
from app.domain.enums import (
    AnalysisGoal,
    CountingMode,
    RequirementKind,
    SelectionMode,
)
from app.domain.matcher import normalize_course_name
from app.domain.rules import RequirementRule, RuleSet
from app.parsing.contracts import DocumentParseResult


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


def _requirement_id(program_version_id: str, suffix: str) -> str:
    return f"{program_version_id}.{suffix}"


def _course_id(
    program_version_id: str,
    name: str,
    credits: Decimal,
    course_code: str | None,
) -> str:
    identity = (
        f"{program_version_id}:{normalize_course_name(name)}:{credits.normalize()}"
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

    totals = {definition.suffix: Decimal("0") for definition in PRIMARY_DEFINITIONS}
    declared_primary: dict[str, set[Decimal]] = {
        definition.suffix: set() for definition in PRIMARY_DEFINITIONS
    }
    used_primary_suffixes: set[str] = set()
    tag_definitions: dict[str, SourceTagDefinition] = {}
    declared_tags: dict[str, set[Decimal]] = {}
    courses: list[AdminCourseDraft] = []
    for candidate in parsed.course_candidates:
        primary = primary_for_candidate(candidate)
        used_primary_suffixes.add(primary.suffix)
        primary_requirement_id = _requirement_id(
            metadata.program_version_id,
            primary.suffix,
        )
        if candidate.credit.counted:
            totals[primary.suffix] += candidate.credit.value
        declared = declared_credit(
            candidate.evidence.section_path,
            primary.headings,
        )
        if declared is not None:
            declared_primary[primary.suffix].add(declared)

        tag = tag_for_candidate(candidate)
        tag_ids: list[str] = []
        if tag is not None:
            tag_definitions.setdefault(tag.suffix, tag)
            tag_ids.append(_requirement_id(metadata.program_version_id, tag.suffix))
            tag_credit = declared_credit(
                candidate.evidence.section_path,
                tag.headings,
            )
            if tag_credit is not None:
                declared_tags.setdefault(tag.suffix, set()).add(tag_credit)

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
                primary_requirement_id=primary_requirement_id,
                tag_requirement_ids=tag_ids,
                counts_toward_progress=(
                    candidate.credit.counted
                    and candidate.included_in_progress
                    and primary.included_in_scope
                ),
                recommended_term=(
                    candidate.terms[0] if len(candidate.terms) == 1 else None
                ),
                selection_mode=primary.selection_mode,
                source_section=candidate.evidence.section_path,
                source_row_number=candidate.evidence.row_number,
            )
        )

    for parsed_requirement in parsed.requirement_candidates:
        tag = known_tag(
            [
                *parsed_requirement.evidence.section_path,
                parsed_requirement.requirement_name,
            ]
        )
        if tag is None:
            cleaned_name = clean_section_name(parsed_requirement.requirement_name)
            tag = next(
                (
                    definition
                    for definition in tag_definitions.values()
                    if normalize_section(definition.name)
                    == normalize_section(cleaned_name)
                ),
                None,
            )
        if tag is None:
            continue
        tag_definitions.setdefault(tag.suffix, tag)
        declared_tags.setdefault(tag.suffix, set()).add(
            parsed_requirement.required_credit.value
        )

    model_warnings: list[str] = []

    def resolved_minimum(
        values: set[Decimal],
        fallback: Decimal,
        requirement_name: str,
    ) -> Decimal:
        if not values:
            return fallback
        if len(values) > 1:
            model_warnings.append(
                f"课程模块“{requirement_name}”出现多个最低学分，"
                "已采用较大的数值，请人工核对。"
            )
        return max(values)

    requirements: list[AdminRequirementDraft] = []
    for definition in PRIMARY_DEFINITIONS:
        if definition.suffix not in used_primary_suffixes:
            continue
        fallback = (
            Decimal("0")
            if definition is PROFESSIONAL_ELECTIVE
            else totals[definition.suffix]
        )
        requirements.append(
            AdminRequirementDraft(
                requirement_id=_requirement_id(
                    metadata.program_version_id,
                    definition.suffix,
                ),
                name=definition.name,
                minimum_credits=resolved_minimum(
                    declared_primary[definition.suffix],
                    fallback,
                    definition.name,
                ),
                recommendation_priority=definition.priority,
                kind=definition.kind,
                included_in_scope=definition.included_in_scope,
            )
        )

    for tag in tag_definitions.values():
        requirements.append(
            AdminRequirementDraft(
                requirement_id=_requirement_id(
                    metadata.program_version_id,
                    tag.suffix,
                ),
                name=tag.name,
                minimum_credits=resolved_minimum(
                    declared_tags.get(tag.suffix, set()),
                    Decimal("0"),
                    tag.name,
                ),
                recommendation_priority=tag.priority,
                kind=RequirementKind.ADDITIONAL_TAG,
                counting_mode=CountingMode.TAG,
                included_in_scope=tag.included_in_scope,
                active_goals=list(tag.active_goals),
            )
        )

    return AdminCurriculumDraft(
        metadata=metadata,
        requirements=requirements,
        courses=courses,
        parser_warnings=[
            *(warning.message for warning in parsed.warnings),
            *model_warnings,
        ],
    )


def validate_admin_draft(
    draft: AdminCurriculumDraft,
) -> AdminValidationReport:
    issues: list[AdminValidationIssue] = []
    requirements = {
        requirement.requirement_id: requirement for requirement in draft.requirements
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
    primary_references: set[str] = set()
    tag_references: set[str] = set()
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
        primary_references.add(course.primary_requirement_id)
        tag_references.update(course.tag_requirement_ids)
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
        if len(course.tag_requirement_ids) != len(set(course.tag_requirement_ids)):
            issues.append(
                AdminValidationIssue(
                    severity=ValidationSeverity.BLOCKING,
                    code="DUPLICATE_TAG_REQUIREMENT",
                    message=f"课程“{course.name}”重复引用了同一附加模块。",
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
        if (
            requirement.requirement_id in primary_references
            and requirement.counting_mode is not CountingMode.PRIMARY
        ):
            issues.append(
                AdminValidationIssue(
                    severity=ValidationSeverity.BLOCKING,
                    code="PRIMARY_REQUIREMENT_COUNTING_MODE",
                    message=(f"主课程模块“{requirement.name}”必须使用主模块计数方式。"),
                    target=requirement.requirement_id,
                )
            )
        if (
            requirement.requirement_id in tag_references
            and requirement.counting_mode is not CountingMode.TAG
        ):
            issues.append(
                AdminValidationIssue(
                    severity=ValidationSeverity.BLOCKING,
                    code="TAG_REQUIREMENT_COUNTING_MODE",
                    message=(f"附加模块“{requirement.name}”必须使用标签计数方式。"),
                    target=requirement.requirement_id,
                )
            )

        has_courses = requirement.requirement_id in primary_references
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
            and requirement.kind
            not in {
                RequirementKind.MANUAL_CHECKLIST,
                RequirementKind.PRACTICE_EXCLUDED,
            }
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
