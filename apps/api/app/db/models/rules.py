from decimal import Decimal
from uuid import UUID

from sqlalchemy import (
    Boolean,
    ForeignKey,
    Integer,
    Numeric,
    String,
    UniqueConstraint,
)
from sqlalchemy.dialects.postgresql import JSONB, UUID as PGUUID
from sqlalchemy.orm import Mapped, mapped_column

from app.db.base import Base


class RequirementRow(Base):
    __tablename__ = "requirements"
    __table_args__ = (
        UniqueConstraint(
            "program_version_id",
            "rule_key",
            name="uq_requirement_version_key",
        ),
    )

    id: Mapped[str] = mapped_column(String(280), primary_key=True)
    program_version_id: Mapped[str] = mapped_column(
        String(120),
        ForeignKey("program_versions.id"),
        nullable=False,
        index=True,
    )
    rule_key: Mapped[str] = mapped_column(String(160), nullable=False)
    name: Mapped[str] = mapped_column(String(160), nullable=False)
    kind: Mapped[str] = mapped_column(String(40), nullable=False)
    counting_mode: Mapped[str] = mapped_column(String(20), nullable=False)
    minimum_credits: Mapped[Decimal] = mapped_column(Numeric(5, 1), nullable=False)
    minimum_courses: Mapped[int] = mapped_column(Integer, nullable=False)
    recommendation_priority: Mapped[int] = mapped_column(Integer, nullable=False)
    included_in_scope: Mapped[bool] = mapped_column(Boolean, nullable=False)
    active_goals: Mapped[list[str]] = mapped_column(
        JSONB, nullable=False, default=list
    )
    source_document_id: Mapped[UUID] = mapped_column(
        PGUUID(as_uuid=True),
        ForeignKey("source_documents.id"),
        nullable=False,
    )


class CourseMappingRow(Base):
    __tablename__ = "course_mappings"
    __table_args__ = (
        UniqueConstraint(
            "program_version_id",
            "course_id",
            name="uq_course_mapping_version_course",
        ),
    )

    id: Mapped[UUID] = mapped_column(PGUUID(as_uuid=True), primary_key=True)
    program_version_id: Mapped[str] = mapped_column(
        String(120),
        ForeignKey("program_versions.id"),
        nullable=False,
        index=True,
    )
    course_id: Mapped[str] = mapped_column(
        String(120), ForeignKey("courses.id"), nullable=False
    )
    primary_requirement_id: Mapped[str] = mapped_column(
        String(280),
        ForeignKey("requirements.id"),
        nullable=False,
        index=True,
    )
    tag_requirement_ids: Mapped[list[str]] = mapped_column(
        JSONB, nullable=False, default=list
    )
    counts_toward_progress: Mapped[bool] = mapped_column(
        Boolean, nullable=False, default=True
    )
    recommended_term: Mapped[int | None] = mapped_column(Integer, nullable=True)
    selection_mode: Mapped[str] = mapped_column(String(30), nullable=False)
