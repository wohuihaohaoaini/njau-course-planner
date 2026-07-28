import hashlib
import json
from dataclasses import dataclass
from decimal import Decimal
from pathlib import Path
from typing import Any
from uuid import NAMESPACE_URL, uuid5

from sqlalchemy import delete, select
from sqlalchemy.dialects.postgresql import insert as pg_insert
from sqlalchemy.orm import Session

from app.db.models import (
    CourseMappingRow,
    CourseRow,
    ProgramVersionRow,
    RequirementRow,
    SourceDocumentRow,
)
from app.db.session import SessionFactory
from app.domain.matcher import normalize_course_name
from app.domain.rules import RuleSet
from app.services.seed_offerings import seed_public_offerings


@dataclass(frozen=True)
class ProgramSeedMetadata:
    school: str
    college: str
    major: str
    entry_year: int
    total_credits: Decimal | None


PROGRAM_METADATA = {
    "njau-common-2024": ProgramSeedMetadata(
        school="南京农业大学",
        college="全校公共规则",
        major="全校公共规则",
        entry_year=2024,
        total_credits=None,
    ),
    "agricultural-resources-environment-2024": ProgramSeedMetadata(
        school="南京农业大学",
        college="资源与环境科学学院",
        major="农业资源与环境",
        entry_year=2024,
        total_credits=Decimal("155.5"),
    ),
    "ecology-2024": ProgramSeedMetadata(
        school="南京农业大学",
        college="资源与环境科学学院",
        major="生态学",
        entry_year=2024,
        total_credits=Decimal("159.5"),
    ),
    "environmental-science-2024": ProgramSeedMetadata(
        school="南京农业大学",
        college="资源与环境科学学院",
        major="环境科学",
        entry_year=2024,
        total_credits=Decimal("160.0"),
    ),
    "environmental-engineering-2024": ProgramSeedMetadata(
        school="南京农业大学",
        college="资源与环境科学学院",
        major="环境工程",
        entry_year=2024,
        total_credits=Decimal("165.0"),
    ),
    "honors-environmental-biology-2024": ProgramSeedMetadata(
        school="南京农业大学",
        college="金善宝书院",
        major="生命科学实验班（环境生物学方向）",
        entry_year=2024,
        total_credits=Decimal("157.5"),
    ),
}


def load_seed_file(path: Path) -> RuleSet:
    return RuleSet.model_validate(json.loads(path.read_text(encoding="utf-8")))


def upsert(
    session: Session,
    model: type[Any],
    values: dict[str, object],
) -> None:
    statement = pg_insert(model).values(**values)
    update_values = {
        key: statement.excluded[key]
        for key in values
        if key != "id"
    }
    session.execute(
        statement.on_conflict_do_update(
            index_elements=[model.id],
            set_=update_values,
        )
    )


def upsert_rule_set(
    session: Session,
    rule_set: RuleSet,
    seed_path: Path,
) -> None:
    metadata = PROGRAM_METADATA[rule_set.program_version_id]
    source_name = rule_set.requirements[0].source_document
    source_id = uuid5(
        NAMESPACE_URL,
        f"njau-source:{rule_set.program_version_id}:{rule_set.rule_version}",
    )
    source_hash = hashlib.sha256(seed_path.read_bytes()).hexdigest()

    upsert(
        session,
        SourceDocumentRow,
        {
            "id": source_id,
            "name": source_name,
            "publisher": "南京农业大学",
            "published_on": None,
            "revision": rule_set.rule_version,
            "scope": {"program_version_id": rule_set.program_version_id},
            "sha256": source_hash,
            "review_status": "PUBLISHED",
        },
    )
    upsert(
        session,
        ProgramVersionRow,
        {
            "id": rule_set.program_version_id,
            "school": metadata.school,
            "college": metadata.college,
            "major": metadata.major,
            "entry_year": metadata.entry_year,
            "revision": rule_set.rule_version,
            "status": "PUBLISHED",
            "total_credits": metadata.total_credits,
            "source_document_id": source_id,
        },
    )

    desired_requirement_ids = set[str]()
    for requirement in rule_set.requirements:
        requirement_row_id = (
            f"{rule_set.program_version_id}:{requirement.requirement_id}"
        )
        desired_requirement_ids.add(requirement_row_id)
        upsert(
            session,
            RequirementRow,
            {
                "id": requirement_row_id,
                "program_version_id": rule_set.program_version_id,
                "rule_key": requirement.requirement_id,
                "name": requirement.name,
                "kind": requirement.kind.value,
                "counting_mode": requirement.counting_mode.value,
                "minimum_credits": requirement.minimum_credits,
                "minimum_courses": requirement.minimum_courses,
                "recommendation_priority": requirement.recommendation_priority,
                "included_in_scope": requirement.included_in_scope,
                "active_goals": [goal.value for goal in requirement.active_goals],
                "source_document_id": source_id,
            },
        )

    desired_mapping_ids = set()
    for course in rule_set.catalog:
        upsert(
            session,
            CourseRow,
            {
                "id": course.course_id,
                "course_code": course.course_code,
                "name": course.name,
                "normalized_name": normalize_course_name(course.name),
                "credits": course.credits,
                "aliases": course.aliases,
            },
        )
        mapping_id = uuid5(
            NAMESPACE_URL,
            f"njau-mapping:{rule_set.program_version_id}:{course.course_id}",
        )
        desired_mapping_ids.add(mapping_id)
        upsert(
            session,
            CourseMappingRow,
            {
                "id": mapping_id,
                "program_version_id": rule_set.program_version_id,
                "course_id": course.course_id,
                "primary_requirement_id": (
                    f"{rule_set.program_version_id}:"
                    f"{course.primary_requirement_id}"
                ),
                "tag_requirement_ids": course.tag_requirement_ids,
                "counts_toward_progress": course.counts_toward_progress,
                "recommended_term": course.recommended_term,
                "selection_mode": course.selection_mode.value,
            },
        )

    obsolete_course_ids = set(
        session.scalars(
            select(CourseMappingRow.course_id).where(
                CourseMappingRow.program_version_id == rule_set.program_version_id,
                CourseMappingRow.id.not_in(desired_mapping_ids),
            )
        )
    )
    session.execute(
        delete(CourseMappingRow).where(
            CourseMappingRow.program_version_id == rule_set.program_version_id,
            CourseMappingRow.id.not_in(desired_mapping_ids),
        )
    )
    session.execute(
        delete(RequirementRow).where(
            RequirementRow.program_version_id == rule_set.program_version_id,
            RequirementRow.id.not_in(desired_requirement_ids),
        )
    )
    if obsolete_course_ids:
        session.execute(
            delete(CourseRow).where(
                CourseRow.id.in_(obsolete_course_ids),
                ~select(CourseMappingRow.id)
                .where(CourseMappingRow.course_id == CourseRow.id)
                .exists(),
            )
        )


def seed_public_rules(session: Session, root: Path) -> None:
    seed_paths = [
        root / "data/rules/common/njau-2024.json",
        root
        / "data/rules/programs/agricultural-resources-environment-2024.json",
        root / "data/rules/programs/ecology-2024-summary.json",
        root / "data/rules/programs/environmental-science-2024-summary.json",
        root / "data/rules/programs/environmental-engineering-2024.json",
        root / "data/rules/programs/honors-environmental-biology-2024.json",
    ]
    for path in seed_paths:
        rule_set = load_seed_file(path)
        with session.begin_nested():
            upsert_rule_set(session, rule_set, path)
    seed_public_offerings(session, root)
    session.commit()


def main() -> None:
    root = Path(__file__).resolve().parents[4]
    with SessionFactory() as session:
        seed_public_rules(session, root)


if __name__ == "__main__":
    main()
