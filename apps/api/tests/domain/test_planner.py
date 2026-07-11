from decimal import Decimal

from app.domain.contracts import AnalysisRequest, SelectionLimits
from app.domain.enums import AnalysisGoal, CourseStatus
from app.domain.planner import build_recommendations
from app.domain.rule_engine import analyze_progress

from tests.domain.test_rule_engine import RULES, completed


def analysis_request(courses, general_credits: str) -> AnalysisRequest:
    return AnalysisRequest(
        program_version_id="ecology-2024",
        goal=AnalysisGoal.NORMAL,
        current_academic_year="2025-2026",
        current_term=2,
        courses=courses,
        limits=SelectionLimits(
            maximum_general_education_credits=Decimal("6.0"),
            current_general_education_credits=Decimal(general_credits),
        ),
    )


def test_science_completion_moves_recommendation_to_history() -> None:
    courses = [
        completed("science", "畜牧概论", "2.0"),
        completed("writing", "中文写作", "1.0"),
        completed("opera", "京剧鉴赏", "1.0"),
    ]
    request = analysis_request(courses, "2.0")
    result = analyze_progress(request, RULES)
    recommendations = build_recommendations(request, RULES, result.progress)

    assert recommendations[0].target_requirement_id == "general.history"
    assert recommendations[0].action == "WATCH_REQUIREMENT"


def test_general_limit_defers_another_general_course() -> None:
    request = analysis_request([], "6.0")
    result = analyze_progress(request, RULES)
    recommendations = build_recommendations(request, RULES, result.progress)

    assert recommendations[0].action == "DEFER_TO_LATER_TERM"


def test_lottery_pending_does_not_erase_backup_need() -> None:
    pending = completed("pending", "畜牧概论", "2.0").model_copy(
        update={"status": CourseStatus.LOTTERY_PENDING}
    )
    request = analysis_request([pending], "2.0")
    result = analyze_progress(request, RULES)
    recommendations = build_recommendations(request, RULES, result.progress)

    assert any(
        item.action == "PREPARE_LOTTERY_BACKUP"
        and item.target_requirement_id == "general.science"
        for item in recommendations
    )


def test_stable_selected_course_removes_that_requirement_from_recommendations() -> None:
    stable = completed("stable", "畜牧概论", "2.0").model_copy(
        update={"status": CourseStatus.SELECTED_STABLE}
    )
    request = analysis_request([stable], "2.0")
    result = analyze_progress(request, RULES)
    recommendations = build_recommendations(request, RULES, result.progress)

    assert not any(
        item.target_requirement_id == "general.science"
        for item in recommendations
    )
