from decimal import Decimal
from typing import Self

from pydantic import Field, model_validator

from app.domain.catalog import CatalogCourse
from app.domain.contracts import StrictModel
from app.domain.enums import (
    AnalysisGoal,
    CountingMode,
    RequirementKind,
)
from app.domain.matcher import normalize_course_name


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

    @model_validator(mode="after")
    def validate_course_requirement_references(self) -> Self:
        requirements_by_id = {
            requirement.requirement_id: requirement
            for requirement in self.requirements
        }

        catalog_identities: dict[tuple[str, Decimal], str] = {}
        for course in self.catalog:
            identity = (normalize_course_name(course.name), course.credits)
            existing_id = catalog_identities.get(identity)
            if existing_id is not None:
                raise ValueError(
                    f"courses {existing_id} and {course.course_id} have the same "
                    "normalized name and credit and must be fully merged"
                )
            catalog_identities[identity] = course.course_id

            primary_rule = requirements_by_id.get(course.primary_requirement_id)
            if primary_rule is None:
                raise ValueError(
                    f"course {course.course_id} references unknown primary requirement "
                    f"{course.primary_requirement_id}"
                )
            if primary_rule.counting_mode is not CountingMode.PRIMARY:
                raise ValueError(
                    f"course {course.course_id} primary requirement "
                    f"{course.primary_requirement_id} must use PRIMARY counting mode"
                )

            for tag_requirement_id in course.tag_requirement_ids:
                tag_rule = requirements_by_id.get(tag_requirement_id)
                if tag_rule is None:
                    raise ValueError(
                        f"course {course.course_id} references unknown tag requirement "
                        f"{tag_requirement_id}"
                    )
                if tag_rule.counting_mode is not CountingMode.TAG:
                    raise ValueError(
                        f"course {course.course_id} tag requirement "
                        f"{tag_requirement_id} must use TAG counting mode"
                    )

        return self
