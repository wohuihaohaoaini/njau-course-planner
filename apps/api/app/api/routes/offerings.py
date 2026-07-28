from decimal import Decimal
from typing import Annotated, Literal

from fastapi import APIRouter, Depends, Query
from pydantic import BaseModel, BeforeValidator, ConfigDict
from sqlalchemy import exists, or_, select
from sqlalchemy.orm import Session

from app.db.models import CourseOfferingRow
from app.db.session import get_session
from app.domain.offerings import OfferingAvailability
from app.parsing.contracts import OfferingProfile


router = APIRouter(prefix="/offerings", tags=["offerings"])
SessionDependency = Annotated[Session, Depends(get_session)]
CampusFilter = Literal["WEIGANG", "PUKOU", "BINJIANG"]


def validate_term_text(value: object) -> int:
    if value not in {"1", "2"}:
        raise ValueError("term must be exactly '1' or '2'")
    return int(value)


TermFilter = Annotated[Literal[1, 2], BeforeValidator(validate_term_text)]


class OfferingSummary(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    academic_year: str
    term: int
    profile: OfferingProfile
    course_code: str | None
    course_name: str
    section_number: str | None
    credits: Decimal | None
    teacher: str | None
    campus: str
    category: str | None
    source_document: str
    source_version: str


class OfferingCatalogResponse(BaseModel):
    academic_year: str
    term: int
    campus: CampusFilter
    status: OfferingAvailability
    source_versions: list[str]
    offerings: list[OfferingSummary]


@router.get("", response_model=OfferingCatalogResponse)
def list_offerings(
    session: SessionDependency,
    academic_year: Annotated[str, Query(pattern=r"^\d{4}-\d{4}$")],
    term: Annotated[TermFilter, Query()],
    campus: CampusFilter,
    profile: OfferingProfile | None = None,
) -> OfferingCatalogResponse:
    published_term_exists = session.scalar(
        select(
            exists().where(
                CourseOfferingRow.academic_year == academic_year,
                CourseOfferingRow.term == term,
                CourseOfferingRow.publication_status == "PUBLISHED",
            )
        )
    )
    if not published_term_exists:
        return OfferingCatalogResponse(
            academic_year=academic_year,
            term=term,
            campus=campus,
            status=OfferingAvailability.UNAVAILABLE,
            source_versions=[],
            offerings=[],
        )

    filters = [
        CourseOfferingRow.academic_year == academic_year,
        CourseOfferingRow.term == term,
        CourseOfferingRow.publication_status == "PUBLISHED",
        or_(
            CourseOfferingRow.campus == campus,
            CourseOfferingRow.campus == "CAMPUS_UNSPECIFIED",
        ),
    ]
    if profile is not None:
        filters.append(CourseOfferingRow.profile == profile.value)

    rows = session.scalars(
        select(CourseOfferingRow)
        .where(*filters)
        .order_by(
            CourseOfferingRow.profile,
            CourseOfferingRow.category.nullsfirst(),
            CourseOfferingRow.course_name,
            CourseOfferingRow.section_number.nullsfirst(),
            CourseOfferingRow.offering_id,
        )
    ).all()
    offerings = [OfferingSummary.model_validate(row) for row in rows]

    return OfferingCatalogResponse(
        academic_year=academic_year,
        term=term,
        campus=campus,
        status=OfferingAvailability.AVAILABLE,
        source_versions=sorted({row.source_version for row in rows}),
        offerings=offerings,
    )
