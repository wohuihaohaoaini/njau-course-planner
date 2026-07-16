from decimal import Decimal

from app.domain.contracts import AnalysisRequest, SelectionLimits
from app.domain.enums import (
    AnalysisGoal,
    CountingMode,
    CourseStatus,
    RequirementKind,
)
from app.domain.planner import build_recommendations
from app.domain.rule_engine import analyze_progress
from app.domain.rules import RequirementRule

from tests.domain.test_rule_engine import RULES, completed


def analysis_request(
    courses,
    general_credits: str,
    total_credits: str | None = None,
) -> AnalysisRequest:
    return AnalysisRequest(
        program_version_id="ecology-2024",
        goal=AnalysisGoal.NORMAL,
        current_academic_year="2025-2026",
        current_term=2,
        courses=courses,
        limits=SelectionLimits(
            maximum_total_credits=(
                Decimal("6.0") if total_credits is not None else None
            ),
            maximum_general_education_credits=Decimal("6.0"),
            current_selected_credits=Decimal(total_credits or "0"),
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


def test_total_limit_below_cap_preserves_lottery_backup() -> None:
    pending = completed("pending", "畜牧概论", "2.0").model_copy(
        update={"status": CourseStatus.LOTTERY_PENDING}
    )
    request = analysis_request([pending], "2.0", "5.0")
    result = analyze_progress(request, RULES)
    recommendations = build_recommendations(request, RULES, result.progress)

    assert any(
        item.action == "PREPARE_LOTTERY_BACKUP"
        and item.target_requirement_id == "general.science"
        for item in recommendations
    )


def test_total_limit_at_cap_defers_all_unmet_recommendations() -> None:
    pending = completed("pending", "畜牧概论", "2.0").model_copy(
        update={"status": CourseStatus.LOTTERY_PENDING}
    )
    request = analysis_request([pending], "2.0", "6.0")
    result = analyze_progress(request, RULES)
    recommendations = build_recommendations(request, RULES, result.progress)

    assert recommendations
    assert all(item.action == "DEFER_TO_LATER_TERM" for item in recommendations)
    assert {
        item.reason for item in recommendations
    } == {"本学期已选总学分已达到上限，请将该课程要求安排到以后学期"}


def test_total_limit_at_cap_defers_ordinary_requirement() -> None:
    ordinary = next(
        rule for rule in RULES.requirements if rule.requirement_id == "general.history"
    ).model_copy(update={"kind": RequirementKind.ORDINARY})
    local_rules = RULES.model_copy(update={"requirements": [ordinary]})
    request = analysis_request([], "2.0", "6.0")
    result = analyze_progress(request, local_rules)
    recommendations = build_recommendations(request, local_rules, result.progress)

    assert [item.action for item in recommendations] == ["DEFER_TO_LATER_TERM"]


def test_total_limit_above_cap_defers_all_unmet_recommendations() -> None:
    request = analysis_request([], "2.0", "6.1")
    result = analyze_progress(request, RULES)
    recommendations = build_recommendations(request, RULES, result.progress)

    assert recommendations
    assert all(item.action == "DEFER_TO_LATER_TERM" for item in recommendations)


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


def test_manual_checklist_kind_is_explicit() -> None:
    assert "MANUAL_CHECKLIST" in RequirementKind.__members__


def test_manual_checklist_does_not_generate_course_recommendation() -> None:
    manual = RequirementRule(
        requirement_id="honors.summer-checklist",
        name="夏季小学期（人工核验）",
        minimum_credits=Decimal("2"),
        minimum_courses=3,
        kind=RequirementKind.MANUAL_CHECKLIST,
        counting_mode=CountingMode.PRIMARY,
        included_in_scope=True,
        active_goals=[],
        source_document="金善宝书院生命科学实验班培养方案",
        source_version="2025.5",
    )
    local_rules = RULES.model_copy(
        update={"requirements": [manual], "catalog": []}
    )
    request = analysis_request([], "0")
    result = analyze_progress(request, local_rules)

    assert build_recommendations(request, local_rules, result.progress) == []
