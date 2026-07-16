from decimal import Decimal

import pytest
from pydantic import ValidationError

from app.domain.contracts import AnalysisRequest, StudentCourseRecord
from app.domain.enums import AnalysisGoal, CourseStatus


def valid_course() -> dict[str, object]:
    return {
        "record_id": "r-1",
        "course_name": "中文写作",
        "credits": "1.0",
        "academic_year": "2024-2025",
        "term": 1,
        "source_attribute": "选修",
        "source_system": "文学艺术",
        "status": "COMPLETED",
    }


@pytest.mark.parametrize("field", ["grade", "score", "gpa", "rank"])
def test_student_course_rejects_grade_related_fields(field: str) -> None:
    payload = valid_course()
    payload[field] = 90

    with pytest.raises(ValidationError):
        StudentCourseRecord.model_validate(payload)


def test_analysis_request_uses_decimal_credits() -> None:
    request = AnalysisRequest(
        program_version_id="ecology-2024",
        goal=AnalysisGoal.NORMAL,
        current_academic_year="2025-2026",
        current_term=2,
        courses=[StudentCourseRecord.model_validate(valid_course())],
    )

    assert request.courses[0].credits == Decimal("1.0")
    assert request.courses[0].status is CourseStatus.COMPLETED
