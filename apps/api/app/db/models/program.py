from datetime import date
from decimal import Decimal
from uuid import UUID

from sqlalchemy import Date, ForeignKey, Integer, Numeric, String, UniqueConstraint
from sqlalchemy.dialects.postgresql import JSONB, UUID as PGUUID
from sqlalchemy.orm import Mapped, mapped_column

from app.db.base import Base


class SourceDocumentRow(Base):
    __tablename__ = "source_documents"

    id: Mapped[UUID] = mapped_column(PGUUID(as_uuid=True), primary_key=True)
    name: Mapped[str] = mapped_column(String(255), nullable=False)
    publisher: Mapped[str] = mapped_column(String(255), nullable=False)
    published_on: Mapped[date | None] = mapped_column(Date, nullable=True)
    revision: Mapped[str] = mapped_column(String(80), nullable=False)
    scope: Mapped[dict[str, object]] = mapped_column(JSONB, nullable=False)
    sha256: Mapped[str] = mapped_column(String(64), unique=True, nullable=False)
    review_status: Mapped[str] = mapped_column(String(30), nullable=False)


class ProgramVersionRow(Base):
    __tablename__ = "program_versions"
    __table_args__ = (
        UniqueConstraint(
            "school",
            "college",
            "major",
            "entry_year",
            "revision",
            name="uq_program_version_identity",
        ),
    )

    id: Mapped[str] = mapped_column(String(120), primary_key=True)
    school: Mapped[str] = mapped_column(String(120), nullable=False)
    college: Mapped[str] = mapped_column(String(120), nullable=False)
    major: Mapped[str] = mapped_column(String(120), nullable=False)
    entry_year: Mapped[int] = mapped_column(Integer, nullable=False)
    revision: Mapped[str] = mapped_column(String(80), nullable=False)
    status: Mapped[str] = mapped_column(String(30), nullable=False, index=True)
    total_credits: Mapped[Decimal | None] = mapped_column(Numeric(5, 1), nullable=True)
    source_document_id: Mapped[UUID] = mapped_column(
        PGUUID(as_uuid=True),
        ForeignKey("source_documents.id"),
        nullable=False,
    )
