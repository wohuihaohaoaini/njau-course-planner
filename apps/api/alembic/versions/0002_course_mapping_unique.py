"""Enforce unique course mappings per program version.

Revision ID: 0002
Revises: 0001
Create Date: 2026-07-12

"""
from typing import Sequence, Union

from alembic import op


# revision identifiers, used by Alembic.
revision: str = "0002"
down_revision: Union[str, Sequence[str], None] = "0001"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    """Add the course mapping identity constraint."""
    op.create_unique_constraint(
        "uq_course_mapping_version_course",
        "course_mappings",
        ["program_version_id", "course_id"],
    )


def downgrade() -> None:
    """Remove the course mapping identity constraint."""
    op.drop_constraint(
        "uq_course_mapping_version_course",
        "course_mappings",
        type_="unique",
    )
