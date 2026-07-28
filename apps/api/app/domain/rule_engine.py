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
from app.domain.matcher import match_course, normalize_course_name
from app.domain.planner import build_recommendations
from app.domain.rules import RequirementRule, RuleSet
from app.domain.system_classifier import classify_course_system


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


def can_use_course_system(
    record: StudentCourseRecord,
    catalog: list[CatalogCourse],
) -> bool:
    if record.confirmed_course_id is not None or record.course_code:
        return False
    target = normalize_course_name(record.course_name)
    return not any(
        target == normalize_course_name(course.name)
        or target in {normalize_course_name(alias) for alias in course.aliases}
        for course in catalog
    )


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
    classified: list[tuple[StudentCourseRecord, str]] = []
    unresolved: list[UnresolvedCourse] = []
    eligible_system_requirement_ids = {
        rule.requirement_id
        for rule in rules.requirements
        if (
            rule.included_in_scope
            and active_for_goal(rule, request.goal)
            and rule.counting_mode is CountingMode.PRIMARY
            and rule.kind
            not in {
                RequirementKind.MANUAL_CHECKLIST,
                RequirementKind.PRACTICE_EXCLUDED,
            }
        )
    }

    for record in request.courses:
        match = match_course(record, rules.catalog)
        if match.course_id is None:
            classified_requirement_id = (
                classify_course_system(
                    record.source_system,
                    eligible_system_requirement_ids,
                )
                if can_use_course_system(record, rules.catalog)
                else None
            )
            if classified_requirement_id is not None:
                classified.append((record, classified_requirement_id))
                continue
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

    best_by_system_course: dict[
        tuple[str, str], tuple[StudentCourseRecord, str]
    ] = {}
    for record, requirement_id in classified:
        identity = (requirement_id, normalize_course_name(record.course_name))
        current = best_by_system_course.get(identity)
        if (
            current is None
            or STATUS_PRIORITY[record.status]
            > STATUS_PRIORITY[current[0].status]
        ):
            best_by_system_course[identity] = (record, requirement_id)
    classified = list(best_by_system_course.values())

    progress: list[RequirementProgress] = []
    for rule in rules.requirements:
        if not rule.included_in_scope or not active_for_goal(rule, request.goal):
            continue

        matching = [
            (record, course)
            for record, course in resolved
            if course_counts_toward_rule(course, rule)
        ]
        system_matching = [
            record
            for record, requirement_id in classified
            if requirement_id == rule.requirement_id
        ]

        completed_courses = [
            course for record, course in matching if record.status in COMPLETED
        ]
        completed_system_records = [
            record for record in system_matching if record.status in COMPLETED
        ]
        stable_courses = [
            course
            for record, course in matching
            if record.status in STABLE_PROJECTED
        ]
        stable_system_records = [
            record for record in system_matching if record.status in STABLE_PROJECTED
        ]
        lottery_courses = [
            course
            for record, course in matching
            if record.status in LOTTERY_PROJECTED
        ]
        lottery_system_records = [
            record for record in system_matching if record.status in LOTTERY_PROJECTED
        ]

        # Catalog matches use canonical credits; open categories use confirmed imports.
        completed_credits = sum(
            (course.credits for course in completed_courses), Decimal("0")
        ) + sum(
            (record.credits for record in completed_system_records), Decimal("0")
        )
        stable_credits = sum(
            (course.credits for course in stable_courses), Decimal("0")
        ) + sum(
            (record.credits for record in stable_system_records), Decimal("0")
        )
        lottery_credits = sum(
            (course.credits for course in lottery_courses), Decimal("0")
        ) + sum(
            (record.credits for record in lottery_system_records), Decimal("0")
        )
        completed_course_count = len(completed_courses) + len(
            completed_system_records
        )
        stable_course_count = len(stable_courses) + len(stable_system_records)
        lottery_course_count = len(lottery_courses) + len(lottery_system_records)

        progress.append(
            RequirementProgress(
                requirement_id=rule.requirement_id,
                name=rule.name,
                kind=rule.kind,
                required_credits=rule.minimum_credits,
                required_courses=rule.minimum_courses,
                completed_credits=completed_credits,
                completed_courses=completed_course_count,
                stable_projected_credits=stable_credits,
                stable_projected_courses=stable_course_count,
                lottery_projected_credits=lottery_credits,
                lottery_projected_courses=lottery_course_count,
                missing_credits=non_negative(
                    rule.minimum_credits - completed_credits
                ),
                missing_courses=max(
                    rule.minimum_courses - completed_course_count, 0
                ),
                remaining_after_stable_credits=non_negative(
                    rule.minimum_credits - completed_credits - stable_credits
                ),
                remaining_after_stable_courses=max(
                    rule.minimum_courses
                    - completed_course_count
                    - stable_course_count,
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
                    - completed_course_count
                    - stable_course_count
                    - lottery_course_count,
                    0,
                ),
                confidence=(
                    Confidence.MEDIUM if system_matching else Confidence.HIGH
                ),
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
