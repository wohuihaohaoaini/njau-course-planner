from decimal import Decimal

from app.domain.contracts import (
    AnalysisRequest,
    Evidence,
    Recommendation,
    RequirementProgress,
)
from app.domain.enums import RequirementKind
from app.domain.rules import RuleSet


def missing(progress: RequirementProgress) -> bool:
    return (
        progress.remaining_after_stable_credits > 0
        or progress.remaining_after_stable_courses > 0
    )


def evidence_for(progress: RequirementProgress) -> list[Evidence]:
    return progress.evidence


def build_recommendations(
    request: AnalysisRequest,
    rules: RuleSet,
    progress: list[RequirementProgress],
) -> list[Recommendation]:
    rule_by_id = {rule.requirement_id: rule for rule in rules.requirements}
    total_limit_reached = (
        request.limits is not None
        and request.limits.maximum_total_credits is not None
        and request.limits.current_selected_credits
        >= request.limits.maximum_total_credits
    )
    limit_reached = (
        request.limits is not None
        and request.limits.maximum_general_education_credits is not None
        and request.limits.current_general_education_credits
        >= request.limits.maximum_general_education_credits
    )
    recommendations: list[Recommendation] = []

    for item in progress:
        if not missing(item):
            continue
        rule = rule_by_id[item.requirement_id]
        if rule.kind is RequirementKind.PRACTICE_EXCLUDED:
            continue

        if total_limit_reached:
            action = "DEFER_TO_LATER_TERM"
            reason = (
                "Current selected credits have reached the total hard limit; "
                "defer this requirement to a later term."
            )
        elif (
            rule.kind is RequirementKind.GENERAL_EDUCATION
            and item.lottery_projected_credits > Decimal("0")
        ):
            action = "PREPARE_LOTTERY_BACKUP"
            reason = "该类别仍在抽签，准备同类别备选但不计入稳定进度"
        elif rule.kind is RequirementKind.GENERAL_EDUCATION and limit_reached:
            action = "DEFER_TO_LATER_TERM"
            reason = "本学期通识学分已达到正式上限，移入以后学期"
        else:
            action = "WATCH_REQUIREMENT"
            reason = (
                f"计入稳定选课后还缺 {item.remaining_after_stable_courses} 门、"
                f"{item.remaining_after_stable_credits} 学分；"
                "当前没有具体开课表"
            )

        recommendations.append(
            Recommendation(
                priority=rule.recommendation_priority,
                action=action,
                target_requirement_id=item.requirement_id,
                target_course_id=None,
                reason=reason,
                evidence=evidence_for(item),
            )
        )

    return sorted(recommendations, key=lambda item: item.priority)
