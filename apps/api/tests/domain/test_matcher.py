from decimal import Decimal

from app.domain.catalog import CatalogCourse
from app.domain.contracts import StudentCourseRecord
from app.domain.enums import Confidence, CourseStatus
from app.domain.matcher import match_course, normalize_course_name
from app.repositories import public_rules as public_rules_repository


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


def test_normalization_canonicalizes_and_strips_triangle_marker() -> None:
    assert normalize_course_name("交叉复合课程Δ") == normalize_course_name(
        "交叉复合课程△"
    )
    assert normalize_course_name("交叉复合课程Δ") == "交叉复合课程"


def test_code_match_has_high_confidence() -> None:
    result = match_course(record("名称发生变化", "1.0", "GE1001"), CATALOG)

    assert result.course_id == "njau.chinese-writing"
    assert result.confidence is Confidence.HIGH
    assert result.method == "COURSE_CODE"


def test_confirmed_id_with_inflated_credits_is_unresolved() -> None:
    result = match_course(
        record("submitted name", "2.0").model_copy(
            update={"confirmed_course_id": "njau.chinese-writing"}
        ),
        CATALOG,
    )

    assert result.course_id is None
    assert result.confidence is Confidence.NEEDS_CONFIRMATION
    assert result.reason == "提交的学分与已确认的培养方案课程不一致，请重新确认。"


def test_code_with_inflated_credits_is_unresolved() -> None:
    result = match_course(record("submitted name", "2.0", "GE1001"), CATALOG)

    assert result.course_id is None
    assert result.confidence is Confidence.NEEDS_CONFIRMATION
    assert result.reason == "提交的学分与课程代码对应的培养方案课程不一致，请重新确认。"


def test_duplicate_course_codes_are_unresolved() -> None:
    catalog = [
        CatalogCourse(
            course_id="duplicate-code-first",
            course_code="DUP100",
            name="First course",
            credits=Decimal("1.0"),
            aliases=[],
            primary_requirement_id="general.literature",
            tag_requirement_ids=[],
        ),
        CatalogCourse(
            course_id="duplicate-code-second",
            course_code="DUP100",
            name="Second course",
            credits=Decimal("1.0"),
            aliases=[],
            primary_requirement_id="general.literature",
            tag_requirement_ids=[],
        ),
    ]

    result = match_course(record("submitted name", "1.0", "DUP100"), catalog)

    assert result.course_id is None
    assert result.method == "UNRESOLVED"
    assert result.reason == "该课程代码对应多门培养方案课程，请确认具体课程。"


def test_duplicate_normalized_names_are_unresolved() -> None:
    catalog = [
        CatalogCourse(
            course_id="duplicate-name-first",
            name="Duplicate course",
            credits=Decimal("1.0"),
            aliases=[],
            primary_requirement_id="general.literature",
            tag_requirement_ids=[],
        ),
        CatalogCourse(
            course_id="duplicate-name-second",
            name="Duplicate course",
            credits=Decimal("1.0"),
            aliases=[],
            primary_requirement_id="general.literature",
            tag_requirement_ids=[],
        ),
    ]

    result = match_course(record("Duplicate course", "1.0"), catalog)

    assert result.course_id is None
    assert result.method == "UNRESOLVED"
    assert result.reason == "课程名称和学分匹配到多门培养方案课程，请确认具体课程。"


def test_duplicate_aliases_are_unresolved() -> None:
    catalog = [
        CatalogCourse(
            course_id="duplicate-alias-first",
            name="First course",
            credits=Decimal("1.0"),
            aliases=["Shared alias"],
            primary_requirement_id="general.literature",
            tag_requirement_ids=[],
        ),
        CatalogCourse(
            course_id="duplicate-alias-second",
            name="Second course",
            credits=Decimal("1.0"),
            aliases=["Shared alias"],
            primary_requirement_id="general.literature",
            tag_requirement_ids=[],
        ),
    ]

    result = match_course(record("Shared alias", "1.0"), catalog)

    assert result.course_id is None
    assert result.method == "UNRESOLVED"
    assert result.reason == "课程别名和学分匹配到多门培养方案课程，请确认具体课程。"


def test_name_and_credit_match_without_course_code() -> None:
    result = match_course(record("普通生态学I(个体、种群)", "2.0"), CATALOG)

    assert result.course_id == "njau.general-ecology-1"
    assert result.method in {"NORMALIZED_NAME_AND_CREDIT", "ALIAS_AND_CREDIT"}


def test_same_name_with_different_credit_is_unresolved() -> None:
    result = match_course(record("中文写作", "2.0"), CATALOG)

    assert result.course_id is None
    assert result.confidence is Confidence.NEEDS_CONFIRMATION
    assert result.reason == "未找到课程名称和学分均匹配的培养方案课程，请确认课程信息。"


def test_merged_catalog_prefers_program_mapping_for_duplicate_identity() -> None:
    common = CATALOG[0]
    program = common.model_copy(
        update={
            "course_id": "program.chinese-writing",
            "primary_requirement_id": "program.public-required",
        }
    )
    merge_catalogs = getattr(public_rules_repository, "merge_catalogs", None)

    assert callable(merge_catalogs)
    merged = merge_catalogs([common], [program])

    assert merged == [program]
