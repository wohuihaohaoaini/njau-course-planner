from decimal import Decimal

from pydantic import Field

from app.domain.contracts import StrictModel
from app.domain.enums import Confidence, SelectionMode


class CatalogCourse(StrictModel):
    course_id: str
    course_code: str | None = None
    name: str
    credits: Decimal = Field(gt=0, le=30, max_digits=4, decimal_places=1)
    aliases: list[str]
    primary_requirement_id: str
    tag_requirement_ids: list[str]
    counts_toward_progress: bool = True
    recommended_term: int | None = Field(default=None, ge=1, le=8)
    selection_mode: SelectionMode = SelectionMode.UNKNOWN


class CourseMatch(StrictModel):
    record_id: str
    course_id: str | None
    method: str
    confidence: Confidence
    reason: str
