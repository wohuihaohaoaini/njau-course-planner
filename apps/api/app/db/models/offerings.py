from decimal import Decimal

from sqlalchemy import Integer, Numeric, String, UniqueConstraint
from sqlalchemy.orm import Mapped, mapped_column

from app.db.base import Base


class CourseOfferingRow(Base):
    __tablename__ = "course_offerings"
    __table_args__ = (
        UniqueConstraint(
            "source_sha256",
            "source_row_number",
            name="uq_course_offering_source_row",
        ),
    )

    offering_id: Mapped[str] = mapped_column(String(255), primary_key=True)
    academic_year: Mapped[str] = mapped_column(String(9), nullable=False, index=True)
    term: Mapped[int] = mapped_column(Integer, nullable=False, index=True)
    profile: Mapped[str] = mapped_column(String(60), nullable=False, index=True)
    course_code: Mapped[str | None] = mapped_column(String(80), nullable=True)
    course_name: Mapped[str] = mapped_column(String(255), nullable=False)
    section_number: Mapped[str | None] = mapped_column(String(80), nullable=True)
    credits: Mapped[Decimal | None] = mapped_column(Numeric(4, 1), nullable=True)
    teacher: Mapped[str | None] = mapped_column(String(255), nullable=True)
    campus: Mapped[str] = mapped_column(String(30), nullable=False, index=True)
    category: Mapped[str | None] = mapped_column(String(255), nullable=True)
    source_document: Mapped[str] = mapped_column(String(255), nullable=False)
    source_version: Mapped[str] = mapped_column(String(80), nullable=False)
    source_sha256: Mapped[str] = mapped_column(String(64), nullable=False)
    source_row_number: Mapped[int] = mapped_column(Integer, nullable=False)
    publication_status: Mapped[str] = mapped_column(String(30), nullable=False)
