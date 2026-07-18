from decimal import Decimal

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.db.models import (
    CourseMappingRow,
    CourseRow,
    ProgramVersionRow,
    RequirementRow,
    SourceDocumentRow,
)
from app.domain.catalog import CatalogCourse
from app.domain.matcher import normalize_course_name
from app.domain.rules import RequirementRule, RuleSet


COMMON_PROGRAM_VERSION_ID = "njau-common-2024"


def merge_catalogs(
    common: list[CatalogCourse],
    program: list[CatalogCourse],
) -> list[CatalogCourse]:
    by_identity: dict[tuple[str, Decimal], CatalogCourse] = {}
    for source, courses in (("common", common), ("program", program)):
        source_identities: set[tuple[str, Decimal]] = set()
        for course in courses:
            identity = (normalize_course_name(course.name), course.credits)
            if identity in source_identities:
                raise ValueError(
                    f"{source} catalog contains an unmerged normalized-name "
                    f"and credit collision for {course.name!r}"
                )
            source_identities.add(identity)
            existing = by_identity.get(identity)
            if existing is not None:
                course = course.model_copy(
                    update={
                        "aliases": list(
                            dict.fromkeys([*existing.aliases, *course.aliases])
                        )
                    }
                )
            by_identity[identity] = course
    return list(by_identity.values())


class PublicRuleRepository:
    def __init__(self, session: Session) -> None:
        self.session = session

    def get_rule_set(self, program_version_id: str) -> RuleSet:
        if program_version_id == COMMON_PROGRAM_VERSION_ID:
            raise KeyError(program_version_id)

        common = self._load_rule_set(COMMON_PROGRAM_VERSION_ID)
        program = self._load_rule_set(program_version_id)
        return RuleSet(
            program_version_id=program.program_version_id,
            rule_version=f"{program.rule_version}+{common.rule_version}",
            requirements=[*common.requirements, *program.requirements],
            catalog=merge_catalogs(common.catalog, program.catalog),
        )

    def _load_rule_set(self, program_version_id: str) -> RuleSet:
        program = self.session.get(ProgramVersionRow, program_version_id)
        if program is None or program.status != "PUBLISHED":
            raise KeyError(program_version_id)

        requirement_rows = list(
            self.session.scalars(
                select(RequirementRow)
                .where(RequirementRow.program_version_id == program_version_id)
                .order_by(RequirementRow.id)
            )
        )
        mapping_rows = list(
            self.session.scalars(
                select(CourseMappingRow)
                .where(CourseMappingRow.program_version_id == program_version_id)
                .order_by(CourseMappingRow.course_id)
            )
        )
        course_ids = {mapping.course_id for mapping in mapping_rows}
        course_rows = (
            list(
                self.session.scalars(
                    select(CourseRow).where(CourseRow.id.in_(course_ids))
                )
            )
            if course_ids
            else []
        )
        courses_by_id = {course.id: course for course in course_rows}

        source_ids = {
            requirement.source_document_id for requirement in requirement_rows
        }
        source_rows = (
            list(
                self.session.scalars(
                    select(SourceDocumentRow).where(
                        SourceDocumentRow.id.in_(source_ids)
                    )
                )
            )
            if source_ids
            else []
        )
        sources_by_id = {source.id: source for source in source_rows}

        requirements = [
            RequirementRule(
                requirement_id=row.rule_key,
                name=row.name,
                minimum_credits=row.minimum_credits,
                minimum_courses=row.minimum_courses,
                recommendation_priority=row.recommendation_priority,
                kind=row.kind,
                counting_mode=row.counting_mode,
                included_in_scope=row.included_in_scope,
                active_goals=row.active_goals,
                source_document=sources_by_id[row.source_document_id].name,
                source_version=sources_by_id[row.source_document_id].revision,
            )
            for row in requirement_rows
        ]
        requirements_by_db_id = {row.id: row for row in requirement_rows}
        catalog = [
            CatalogCourse(
                course_id=course.id,
                course_code=course.course_code,
                name=course.name,
                credits=course.credits,
                aliases=course.aliases,
                primary_requirement_id=requirements_by_db_id[
                    mapping.primary_requirement_id
                ].rule_key,
                tag_requirement_ids=mapping.tag_requirement_ids,
                counts_toward_progress=mapping.counts_toward_progress,
                recommended_term=mapping.recommended_term,
                selection_mode=mapping.selection_mode,
            )
            for mapping in mapping_rows
            for course in [courses_by_id[mapping.course_id]]
        ]

        return RuleSet(
            program_version_id=program.id,
            rule_version=program.revision,
            requirements=requirements,
            catalog=catalog,
        )
