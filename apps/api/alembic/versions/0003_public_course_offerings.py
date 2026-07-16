"""Create versioned public course offerings.

Revision ID: 0003
Revises: 0002
Create Date: 2026-07-17

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision: str = "0003"
down_revision: Union[str, Sequence[str], None] = "0002"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    """Create the public, source-versioned offering catalog."""
    op.create_table(
        "course_offerings",
        sa.Column("offering_id", sa.String(length=255), nullable=False),
        sa.Column("academic_year", sa.String(length=9), nullable=False),
        sa.Column("term", sa.Integer(), nullable=False),
        sa.Column("profile", sa.String(length=60), nullable=False),
        sa.Column("course_code", sa.String(length=80), nullable=True),
        sa.Column("course_name", sa.String(length=255), nullable=False),
        sa.Column("section_number", sa.String(length=80), nullable=True),
        sa.Column("credits", sa.Numeric(precision=4, scale=1), nullable=True),
        sa.Column("teacher", sa.String(length=255), nullable=True),
        sa.Column("campus", sa.String(length=30), nullable=False),
        sa.Column("category", sa.String(length=255), nullable=True),
        sa.Column("source_document", sa.String(length=255), nullable=False),
        sa.Column("source_version", sa.String(length=80), nullable=False),
        sa.Column("source_sha256", sa.String(length=64), nullable=False),
        sa.Column("source_row_number", sa.Integer(), nullable=False),
        sa.Column("publication_status", sa.String(length=30), nullable=False),
        sa.PrimaryKeyConstraint("offering_id"),
        sa.UniqueConstraint(
            "source_sha256",
            "source_row_number",
            name="uq_course_offering_source_row",
        ),
    )
    op.create_index(
        op.f("ix_course_offerings_academic_year"),
        "course_offerings",
        ["academic_year"],
        unique=False,
    )
    op.create_index(
        op.f("ix_course_offerings_term"), "course_offerings", ["term"], unique=False
    )
    op.create_index(
        op.f("ix_course_offerings_profile"),
        "course_offerings",
        ["profile"],
        unique=False,
    )
    op.create_index(
        op.f("ix_course_offerings_campus"),
        "course_offerings",
        ["campus"],
        unique=False,
    )


def downgrade() -> None:
    """Drop the public offering catalog."""
    op.drop_index(op.f("ix_course_offerings_campus"), table_name="course_offerings")
    op.drop_index(op.f("ix_course_offerings_profile"), table_name="course_offerings")
    op.drop_index(op.f("ix_course_offerings_term"), table_name="course_offerings")
    op.drop_index(
        op.f("ix_course_offerings_academic_year"), table_name="course_offerings"
    )
    op.drop_table("course_offerings")
