from app.domain.system_classifier import (
    classify_course_system,
    normalize_course_system,
)


def test_normalizes_course_system_spacing_and_punctuation() -> None:
    assert normalize_course_system("教授 开放、研究课程") == "教授开放研究课程"


def test_maps_general_education_system_to_shared_requirement() -> None:
    assert classify_course_system(
        "社会分析",
        {"general.social", "ecology.professor-open-research"},
    ) == "general.social"


def test_maps_open_category_to_the_program_requirement() -> None:
    assert classify_course_system(
        "教授开放研究课",
        {"ecology.professor-open-research"},
    ) == "ecology.professor-open-research"


def test_rejects_unknown_or_ambiguous_requirement_mapping() -> None:
    assert classify_course_system("未知类别", {"ecology.professor-open-research"}) is None
    assert (
        classify_course_system(
            "教授开放研究课程",
            {
                "ecology.professor-open-research",
                "other.professor-open-research",
            },
        )
        is None
    )
