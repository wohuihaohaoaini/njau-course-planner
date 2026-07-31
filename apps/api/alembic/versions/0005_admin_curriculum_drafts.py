"""Add administrator curriculum draft and publication records.

Revision ID: 0005
Revises: 0004
Create Date: 2026-07-31

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects import postgresql


revision: str = "0005"
down_revision: Union[str, Sequence[str], None] = "0004"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.create_table(
        "curriculum_drafts",
        sa.Column("id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("status", sa.String(length=30), nullable=False),
        sa.Column("source_name", sa.String(length=255), nullable=False),
        sa.Column("source_sha256", sa.String(length=64), nullable=False),
        sa.Column("payload", postgresql.JSONB(astext_type=sa.Text()), nullable=False),
        sa.Column(
            "validation",
            postgresql.JSONB(astext_type=sa.Text()),
            nullable=True,
        ),
        sa.Column(
            "published_program_version_id",
            sa.String(length=120),
            nullable=True,
        ),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.Column(
            "updated_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.ForeignKeyConstraint(
            ["published_program_version_id"],
            ["program_versions.id"],
        ),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index(
        op.f("ix_curriculum_drafts_source_sha256"),
        "curriculum_drafts",
        ["source_sha256"],
        unique=False,
    )
    op.create_index(
        op.f("ix_curriculum_drafts_status"),
        "curriculum_drafts",
        ["status"],
        unique=False,
    )
    op.create_table(
        "admin_publication_events",
        sa.Column("id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("draft_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("program_version_id", sa.String(length=120), nullable=False),
        sa.Column("action", sa.String(length=30), nullable=False),
        sa.Column("actor", sa.String(length=120), nullable=False),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.ForeignKeyConstraint(["draft_id"], ["curriculum_drafts.id"]),
        sa.ForeignKeyConstraint(
            ["program_version_id"],
            ["program_versions.id"],
        ),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index(
        op.f("ix_admin_publication_events_draft_id"),
        "admin_publication_events",
        ["draft_id"],
        unique=False,
    )
    op.create_index(
        op.f("ix_admin_publication_events_program_version_id"),
        "admin_publication_events",
        ["program_version_id"],
        unique=False,
    )


def downgrade() -> None:
    op.drop_index(
        op.f("ix_admin_publication_events_program_version_id"),
        table_name="admin_publication_events",
    )
    op.drop_index(
        op.f("ix_admin_publication_events_draft_id"),
        table_name="admin_publication_events",
    )
    op.drop_table("admin_publication_events")
    op.drop_index(
        op.f("ix_curriculum_drafts_status"),
        table_name="curriculum_drafts",
    )
    op.drop_index(
        op.f("ix_curriculum_drafts_source_sha256"),
        table_name="curriculum_drafts",
    )
    op.drop_table("curriculum_drafts")
