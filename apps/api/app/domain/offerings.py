from decimal import Decimal
from enum import StrEnum
from typing import Literal

from pydantic import Field

from app.domain.contracts import StrictModel
from app.parsing.contracts import OfferingProfile


class CampusCode(StrEnum):
    WEIGANG = "WEIGANG"
    PUKOU = "PUKOU"
    BINJIANG = "BINJIANG"
    CAMPUS_UNSPECIFIED = "CAMPUS_UNSPECIFIED"


class OfferingAvailability(StrEnum):
    AVAILABLE = "AVAILABLE"
    UNAVAILABLE = "UNAVAILABLE"


class PublicOfferingSeed(StrictModel):
    offering_id: str
    academic_year: str = Field(pattern=r"^\d{4}-\d{4}$")
    term: Literal[1, 2]
    profile: OfferingProfile
    course_code: str | None = None
    course_name: str
    section_number: str | None = None
    credits: Decimal | None = Field(default=None, ge=0, le=30)
    teacher: str | None = None
    campus: CampusCode
    category: str | None = None
    source_document: str
    source_version: str
    source_sha256: str = Field(pattern=r"^[0-9a-f]{64}$")
    source_row_number: int = Field(ge=1)
    publication_status: Literal["PUBLISHED"]


class PublicOfferingSummary(PublicOfferingSeed):
    pass
