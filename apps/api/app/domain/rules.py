from decimal import Decimal

from pydantic import Field

from app.domain.catalog import CatalogCourse
from app.domain.contracts import StrictModel
from app.domain.enums import (
    AnalysisGoal,
    CountingMode,
    RequirementKind,
)


class RequirementRule(StrictModel):
    requirement_id: str
    name: str
    minimum_credits: Decimal = Field(default=Decimal("0"), ge=0)
    minimum_courses: int = Field(default=0, ge=0)
    recommendation_priority: int = Field(default=50, ge=1, le=100)
    kind: RequirementKind
    counting_mode: CountingMode
    included_in_scope: bool = True
    active_goals: list[AnalysisGoal]
    source_document: str
    source_version: str


class RuleSet(StrictModel):
    program_version_id: str
    rule_version: str
    requirements: list[RequirementRule]
    catalog: list[CatalogCourse]
