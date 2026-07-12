from decimal import Decimal
from pathlib import Path
from uuid import uuid4

from sqlalchemy import func, select

from app.db.base import Base
from app.db.models import CourseMappingRow, CourseRow, RequirementRow
from app.db.session import SessionFactory
from app.services.seed_rules import load_seed_file, seed_public_rules


ROOT = Path(__file__).parents[4]


def test_common_general_education_is_eight_courses_ten_credits() -> None:
    rules = load_seed_file(ROOT / "data/rules/common/njau-2024.json")
    general = [
        rule
        for rule in rules.requirements
        if rule.requirement_id.startswith("general.")
    ]

    assert sum(rule.minimum_courses for rule in general) == 8
    assert sum(rule.minimum_credits for rule in general) == Decimal("10.0")
    assert {rule.name for rule in general} == {
        "文学艺术",
        "历史研究",
        "外国文化",
        "哲学方法",
        "社会分析",
        "科学探索",
    }


def test_program_summary_totals_match_source_documents() -> None:
    ecology = load_seed_file(
        ROOT / "data/rules/programs/ecology-2024-summary.json"
    )
    environment = load_seed_file(
        ROOT / "data/rules/programs/environmental-science-2024-summary.json"
    )

    ecology_by_id = {rule.requirement_id: rule for rule in ecology.requirements}
    environment_by_id = {
        rule.requirement_id: rule for rule in environment.requirements
    }

    assert ecology_by_id["ecology.professional-required"].minimum_credits == Decimal(
        "37.5"
    )
    assert ecology_by_id["ecology.professional-elective"].minimum_credits == Decimal(
        "20.0"
    )
    assert environment_by_id[
        "environment.professional-required"
    ].minimum_credits == Decimal("35.0")
    assert environment_by_id[
        "environment.professional-elective"
    ].minimum_credits == Decimal("20.0")


def table_counts() -> dict[str, int]:
    with SessionFactory() as session:
        return {
            table.name: session.scalar(select(func.count()).select_from(table))
            for table in Base.metadata.sorted_tables
        }


def test_seed_is_idempotent() -> None:
    with SessionFactory() as session:
        seed_public_rules(session, ROOT)
    before = table_counts()

    with SessionFactory() as session:
        seed_public_rules(session, ROOT)
    after = table_counts()

    assert after == before


def test_seed_reconciles_obsolete_public_rule_rows() -> None:
    program_version_id = "ecology-2024"
    obsolete_requirement_id = f"{program_version_id}:obsolete-requirement"
    obsolete_course_id = "obsolete.ecology-course"

    with SessionFactory() as session:
        seed_public_rules(session, ROOT)
        current_requirement = session.get(
            RequirementRow,
            f"{program_version_id}:ecology.professional-required",
        )
        assert current_requirement is not None

        session.add_all(
            [
                RequirementRow(
                    id=obsolete_requirement_id,
                    program_version_id=program_version_id,
                    rule_key="obsolete-requirement",
                    name="Obsolete requirement",
                    kind="ORDINARY",
                    counting_mode="PRIMARY",
                    minimum_credits=Decimal("1.0"),
                    minimum_courses=1,
                    recommendation_priority=50,
                    included_in_scope=True,
                    active_goals=[],
                    source_document_id=current_requirement.source_document_id,
                ),
                CourseRow(
                    id=obsolete_course_id,
                    course_code="OBSOLETE-101",
                    name="Obsolete ecology course",
                    normalized_name="obsolete ecology course",
                    credits=Decimal("1.0"),
                    aliases=[],
                ),
            ]
        )
        session.flush()
        session.add(
            CourseMappingRow(
                id=uuid4(),
                program_version_id=program_version_id,
                course_id=obsolete_course_id,
                primary_requirement_id=obsolete_requirement_id,
                tag_requirement_ids=[],
                recommended_term=None,
                selection_mode="UNKNOWN",
            )
        )
        session.commit()

    with SessionFactory() as session:
        seed_public_rules(session, ROOT)
        assert session.get(RequirementRow, obsolete_requirement_id) is None
        assert session.scalar(
            select(CourseMappingRow).where(
                CourseMappingRow.program_version_id == program_version_id,
                CourseMappingRow.course_id == obsolete_course_id,
            )
        ) is None
        assert session.get(CourseRow, obsolete_course_id) is None
        assert session.get(
            RequirementRow,
            f"{program_version_id}:ecology.professional-required",
        ) is not None

    before = table_counts()
    with SessionFactory() as session:
        seed_public_rules(session, ROOT)
    after = table_counts()

    assert after == before
