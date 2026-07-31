from app.db.base import Base
from app.db.models import admin, catalog, offerings, program, rules  # noqa: F401
from sqlalchemy import UniqueConstraint


def test_only_public_rule_and_admin_governance_tables_exist() -> None:
    assert set(Base.metadata.tables) == {
        "admin_publication_events",
        "curriculum_drafts",
        "source_documents",
        "program_versions",
        "courses",
        "course_offerings",
        "requirements",
        "course_mappings",
    }


def test_schema_has_no_student_or_grade_columns() -> None:
    forbidden = {"student", "grade", "score", "gpa", "rank", "transcript"}
    for table in Base.metadata.sorted_tables:
        assert not any(word in table.name.casefold() for word in forbidden)
        for column in table.columns:
            assert not any(word in column.name.casefold() for word in forbidden)


def test_public_offerings_use_public_source_identity_and_query_indexes() -> None:
    table = Base.metadata.tables["course_offerings"]
    indexes = {index.name: tuple(column.name for column in index.columns) for index in table.indexes}
    constraints = {
        constraint.name: tuple(column.name for column in constraint.columns)
        for constraint in table.constraints
        if isinstance(constraint, UniqueConstraint)
    }

    assert table.primary_key.columns.keys() == ["offering_id"]
    assert table.c.source_version.nullable is False
    assert table.c.publication_status.nullable is False
    assert {"academic_year", "term", "campus", "profile"} <= {
        columns[0] for columns in indexes.values()
    }
    assert constraints["uq_course_offering_source_row"] == (
        "source_sha256",
        "source_row_number",
    )


def test_course_mappings_prevents_duplicate_courses_per_program_version() -> None:
    table = Base.metadata.tables["course_mappings"]
    constraints = {
        constraint.name: tuple(column.name for column in constraint.columns)
        for constraint in table.constraints
        if isinstance(constraint, UniqueConstraint)
    }

    assert constraints["uq_course_mapping_version_course"] == (
        "program_version_id",
        "course_id",
    )
    assert table.c.counts_toward_progress.nullable is False
