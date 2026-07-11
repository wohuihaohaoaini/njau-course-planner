from decimal import Decimal

from app.domain.catalog import CatalogCourse
from app.domain.contracts import StudentCourseRecord
from app.domain.enums import Confidence, CourseStatus
from app.domain.matcher import match_course, normalize_course_name


CATALOG = [
    CatalogCourse(
        course_id="njau.chinese-writing",
        course_code="GE1001",
        name="中文写作",
        credits=Decimal("1.0"),
        aliases=[],
        primary_requirement_id="general.literature",
        tag_requirement_ids=[],
    ),
    CatalogCourse(
        course_id="njau.general-ecology-1",
        course_code="ECO2001",
        name="普通生态学 I（个体、种群）",
        credits=Decimal("2.0"),
        aliases=["普通生态学I(个体、种群)"],
        primary_requirement_id="ecology.professional-core",
        tag_requirement_ids=[],
    ),
]


def record(name: str, credits: str, code: str | None = None) -> StudentCourseRecord:
    return StudentCourseRecord(
        record_id=name,
        course_code=code,
        course_name=name,
        credits=Decimal(credits),
        academic_year="2025-2026",
        term=2,
        status=CourseStatus.COMPLETED,
    )


def test_normalization_handles_width_spaces_and_brackets() -> None:
    assert normalize_course_name("普通生态学 I（个体、种群）") == (
        normalize_course_name("普通生态学I(个体、种群)")
    )


def test_code_match_has_high_confidence() -> None:
    result = match_course(record("名称发生变化", "1.0", "GE1001"), CATALOG)

    assert result.course_id == "njau.chinese-writing"
    assert result.confidence is Confidence.HIGH
    assert result.method == "COURSE_CODE"


def test_name_and_credit_match_without_course_code() -> None:
    result = match_course(record("普通生态学I(个体、种群)", "2.0"), CATALOG)

    assert result.course_id == "njau.general-ecology-1"
    assert result.method in {"NORMALIZED_NAME_AND_CREDIT", "ALIAS_AND_CREDIT"}


def test_same_name_with_different_credit_is_unresolved() -> None:
    result = match_course(record("中文写作", "2.0"), CATALOG)

    assert result.course_id is None
    assert result.confidence is Confidence.NEEDS_CONFIRMATION
