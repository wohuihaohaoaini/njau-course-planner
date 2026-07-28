from decimal import Decimal
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field

from app.domain.enums import (
    AnalysisGoal,
    Confidence,
    CourseStatus,
    RequirementKind,
    SelectionMode,
)


class StrictModel(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)


class StudentCourseRecord(StrictModel):
    record_id: str = Field(min_length=1, max_length=80)
    course_code: str | None = Field(default=None, max_length=80)
    course_name: str = Field(min_length=1, max_length=200)
    credits: Decimal = Field(gt=0, le=30, max_digits=4, decimal_places=1)
    academic_year: str = Field(pattern=r"^\d{4}-\d{4}$")
    term: Literal[1, 2]
    source_attribute: str | None = Field(default=None, max_length=100)
    source_system: str | None = Field(default=None, max_length=100)
    status: CourseStatus
    selection_mode: SelectionMode = SelectionMode.UNKNOWN
    confirmed_course_id: str | None = Field(default=None, max_length=120)


class SelectionLimits(StrictModel):
    maximum_total_credits: Decimal | None = Field(default=None, gt=0, le=60)
    maximum_general_education_credits: Decimal | None = Field(
        default=None, gt=0, le=20
    )
    current_selected_credits: Decimal = Field(default=Decimal("0"), ge=0, le=60)
    current_general_education_credits: Decimal = Field(
        default=Decimal("0"), ge=0, le=20
    )


class AnalysisRequest(StrictModel):
    program_version_id: str = Field(min_length=1, max_length=120)
    goal: AnalysisGoal
    current_academic_year: str = Field(pattern=r"^\d{4}-\d{4}$")
    current_term: Literal[1, 2]
    courses: list[StudentCourseRecord] = Field(max_length=500)
    limits: SelectionLimits | None = None


class Evidence(StrictModel):
    source_document: str
    source_version: str
    rule_id: str
    explanation: str


class RequirementProgress(StrictModel):
    requirement_id: str
    name: str
    kind: RequirementKind
    required_credits: Decimal
    required_courses: int
    completed_credits: Decimal
    completed_courses: int
    stable_projected_credits: Decimal
    stable_projected_courses: int
    lottery_projected_credits: Decimal
    lottery_projected_courses: int
    missing_credits: Decimal
    missing_courses: int
    remaining_after_stable_credits: Decimal
    remaining_after_stable_courses: int
    remaining_if_lottery_wins_credits: Decimal
    remaining_if_lottery_wins_courses: int
    confidence: Confidence
    evidence: list[Evidence]


class Recommendation(StrictModel):
    priority: int = Field(ge=1, le=100)
    action: Literal[
        "CHECK_AUTO_PRELOADED",
        "SELECT_REQUIRED_COURSE",
        "WATCH_REQUIREMENT",
        "PREPARE_LOTTERY_BACKUP",
        "DEFER_TO_LATER_TERM",
    ]
    target_requirement_id: str
    target_course_id: str | None = None
    reason: str
    evidence: list[Evidence]


class UnresolvedCourse(StrictModel):
    record_id: str
    course_name: str
    reason: str


class AnalysisResponse(StrictModel):
    program_version_id: str
    rule_version: str
    progress: list[RequirementProgress]
    recommendations: list[Recommendation]
    unresolved_courses: list[UnresolvedCourse]
