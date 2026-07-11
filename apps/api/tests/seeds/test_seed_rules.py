from decimal import Decimal
from pathlib import Path

from sqlalchemy import func, select

from app.db.base import Base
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
