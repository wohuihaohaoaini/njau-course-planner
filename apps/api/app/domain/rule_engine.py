from decimal import Decimal

from app.domain.catalog import CatalogCourse
from app.domain.contracts import (
    AnalysisRequest,
    AnalysisResponse,
    Evidence,
    RequirementProgress,
    StudentCourseRecord,
    UnresolvedCourse,
)
from app.domain.enums import (
    AnalysisGoal,
    Confidence,
    CountingMode,
    CourseStatus,
    RequirementKind,
)
from app.domain.matcher import match_course
from app.domain.planner import build_recommendations
from app.domain.rules import RequirementRule, RuleSet


COMPLETED = {CourseStatus.COMPLETED}
STABLE_PROJECTED = {
    CourseStatus.IN_PROGRESS,
    CourseStatus.SELECTED_STABLE,
    CourseStatus.AUTO_PRELOADED,
}
LOTTERY_PROJECTED = {CourseStatus.LOTTERY_PENDING}
STATUS_PRIORITY = {
    CourseStatus.UNRESOLVED: 0,
    CourseStatus.NOT_SELECTED: 0,
    CourseStatus.INCOMPLETE_MANUAL: 0,
    CourseStatus.LOTTERY_PENDING: 1,
    CourseStatus.IN_PROGRESS: 2,
    CourseStatus.SELECTED_STABLE: 2,
    CourseStatus.AUTO_PRELOADED: 2,
    CourseStatus.COMPLETED: 3,
}


def active_for_goal(rule: RequirementRule, goal: AnalysisGoal) -> bool:
    return not rule.active_goals or goal in rule.active_goals


def non_negative(value: Decimal) -> Decimal:
    return max(value, Decimal("0"))


def course_counts_toward_rule(
    course: CatalogCourse,
    rule: RequirementRule,
) -> bool:
    if (
        not course.counts_toward_progress
        or rule.kind is RequirementKind.MANUAL_CHECKLIST
    ):
        return False
    # Respect the rule's declared relation even if model_copy bypassed validation.
    if rule.counting_mode is CountingMode.PRIMARY:
        return course.primary_requirement_id == rule.requirement_id
    return rule.requirement_id in course.tag_requirement_ids


def analyze_progress(
    request: AnalysisRequest,
    rules: RuleSet,
) -> AnalysisResponse:
    if request.program_version_id != rules.program_version_id:
        raise ValueError(
            "request program_version_id does not match rules.program_version_id: "
            f"{request.program_version_id!r} != {rules.program_version_id!r}"
        )

    catalog_by_id = {course.course_id: course for course in rules.catalog}
    resolved: list[tuple[StudentCourseRecord, CatalogCourse]] = []
    unresolved: list[UnresolvedCourse] = []

    for record in request.courses:
        match = match_course(record, rules.catalog)
        if match.course_id is None:
            unresolved.append(
                UnresolvedCourse(
                    record_id=record.record_id,
                    course_name=record.course_name,
                    reason=match.reason,
                )
            )
            continue
        resolved.append((record, catalog_by_id[match.course_id]))

    best_by_course: dict[str, tuple[StudentCourseRecord, CatalogCourse]] = {}
    for record, course in resolved:
        current = best_by_course.get(course.course_id)
        if (
            current is None
            or STATUS_PRIORITY[record.status]
            > STATUS_PRIORITY[current[0].status]
        ):
            best_by_course[course.course_id] = (record, course)
    resolved = list(best_by_course.values())

    progress: list[RequirementProgress] = []
    for rule in rules.requirements:
        if not rule.included_in_scope or not active_for_goal(rule, request.goal):
            continue

        matching = [
            (record, course)
            for record, course in resolved
            if course_counts_toward_rule(course, rule)
        ]

        completed_courses = [
            course for record, course in matching if record.status in COMPLETED
        ]
        stable_courses = [
            course
            for record, course in matching
            if record.status in STABLE_PROJECTED
        ]
        lottery_courses = [
            course
            for record, course in matching
            if record.status in LOTTERY_PROJECTED
        ]

        # A resolved catalog course is authoritative for credit totals.
        completed_credits = sum(
            (course.credits for course in completed_courses), Decimal("0")
        )
        stable_credits = sum(
            (course.credits for course in stable_courses), Decimal("0")
        )
        lottery_credits = sum(
            (course.credits for course in lottery_courses), Decimal("0")
        )

        progress.append(
            RequirementProgress(
                requirement_id=rule.requirement_id,
                name=rule.name,
                kind=rule.kind,
                required_credits=rule.minimum_credits,
                required_courses=rule.minimum_courses,
                completed_credits=completed_credits,
                completed_courses=len(completed_courses),
                stable_projected_credits=stable_credits,
                stable_projected_courses=len(stable_courses),
                lottery_projected_credits=lottery_credits,
                lottery_projected_courses=len(lottery_courses),
                missing_credits=non_negative(
                    rule.minimum_credits - completed_credits
                ),
                missing_courses=max(
                    rule.minimum_courses - len(completed_courses), 0
                ),
                remaining_after_stable_credits=non_negative(
                    rule.minimum_credits - completed_credits - stable_credits
                ),
                remaining_after_stable_courses=max(
                    rule.minimum_courses
                    - len(completed_courses)
                    - len(stable_courses),
                    0,
                ),
                remaining_if_lottery_wins_credits=non_negative(
                    rule.minimum_credits
                    - completed_credits
                    - stable_credits
                    - lottery_credits
                ),
                remaining_if_lottery_wins_courses=max(
                    rule.minimum_courses
                    - len(completed_courses)
                    - len(stable_courses)
                    - len(lottery_courses),
                    0,
                ),
                confidence=Confidence.HIGH,
                evidence=[
                    Evidence(
                        source_document=rule.source_document,
                        source_version=rule.source_version,
                        rule_id=rule.requirement_id,
                        explanation=(
                            f"要求 {rule.minimum_courses} 门、"
                            f"{rule.minimum_credits} 学分"
                        ),
                    )
                ],
            )
        )

    recommendations = build_recommendations(request, rules, progress)
    return AnalysisResponse(
        program_version_id=request.program_version_id,
        rule_version=rules.rule_version,
        progress=progress,
        recommendations=recommendations,
        unresolved_courses=unresolved,
    )
