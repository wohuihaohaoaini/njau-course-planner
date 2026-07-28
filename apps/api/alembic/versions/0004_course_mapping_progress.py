"""Add progress eligibility to course mappings.

Revision ID: 0004
Revises: 0003
Create Date: 2026-07-18

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


revision: str = "0004"
down_revision: Union[str, Sequence[str], None] = "0003"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    """Add a true default so existing mappings retain their behavior."""
    op.add_column(
        "course_mappings",
        sa.Column(
            "counts_toward_progress",
            sa.Boolean(),
            server_default=sa.true(),
            nullable=False,
        ),
    )


def downgrade() -> None:
    """Remove mapping-level progress eligibility."""
    op.drop_column("course_mappings", "counts_toward_progress")
