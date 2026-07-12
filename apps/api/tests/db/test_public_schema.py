from app.db.base import Base
from app.db.models import catalog, program, rules  # noqa: F401
from sqlalchemy import UniqueConstraint


def test_only_public_rule_tables_exist() -> None:
    assert set(Base.metadata.tables) == {
        "source_documents",
        "program_versions",
        "courses",
        "requirements",
        "course_mappings",
    }


def test_schema_has_no_student_or_grade_columns() -> None:
    forbidden = {"student", "grade", "score", "gpa", "rank", "transcript"}
    for table in Base.metadata.sorted_tables:
        assert not any(word in table.name.casefold() for word in forbidden)
        for column in table.columns:
            assert not any(word in column.name.casefold() for word in forbidden)


def test_course_mappings_prevents_duplicate_courses_per_program_version() -> None:
    constraints = {
        constraint.name: tuple(column.name for column in constraint.columns)
        for constraint in Base.metadata.tables["course_mappings"].constraints
        if isinstance(constraint, UniqueConstraint)
    }

    assert constraints["uq_course_mapping_version_course"] == (
        "program_version_id",
        "course_id",
    )
