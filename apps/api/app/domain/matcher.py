import re
import unicodedata
from decimal import Decimal

from app.domain.catalog import CatalogCourse, CourseMatch
from app.domain.contracts import StudentCourseRecord
from app.domain.enums import Confidence


def normalize_course_name(value: str) -> str:
    normalized = unicodedata.normalize("NFKC", value).casefold()
    normalized = normalized.replace("（", "(").replace("）", ")")
    return re.sub(r"\s+", "", normalized)


def same_credit(left: Decimal, right: Decimal) -> bool:
    return left.quantize(Decimal("0.1")) == right.quantize(Decimal("0.1"))


def unresolved_match(record: StudentCourseRecord, reason: str) -> CourseMatch:
    return CourseMatch(
        record_id=record.record_id,
        course_id=None,
        method="UNRESOLVED",
        confidence=Confidence.NEEDS_CONFIRMATION,
        reason=reason,
    )


def match_course(
    record: StudentCourseRecord,
    catalog: list[CatalogCourse],
) -> CourseMatch:
    if record.confirmed_course_id is not None:
        confirmed = next(
            (course for course in catalog if course.course_id == record.confirmed_course_id),
            None,
        )
        if confirmed is not None:
            if not same_credit(record.credits, confirmed.credits):
                return unresolved_match(
                    record,
                    "Submitted credits do not match the confirmed catalog course.",
                )
            return CourseMatch(
                record_id=record.record_id,
                course_id=confirmed.course_id,
                method="STUDENT_CONFIRMED",
                confidence=Confidence.HIGH,
                reason="学生已在校对页确认课程对应关系",
            )

    if record.course_code:
        code = record.course_code.casefold()
        coded = [
            course
            for course in catalog
            if course.course_code is not None
            and course.course_code.casefold() == code
        ]
        # A deterministic key must identify exactly one catalog course.
        if len(coded) > 1:
            return unresolved_match(
                record,
                "Multiple catalog courses match the submitted course code; confirmation is required.",
            )
        if coded:
            course = coded[0]
            if not same_credit(record.credits, course.credits):
                return unresolved_match(
                    record,
                    "Submitted credits do not match the course-code catalog course.",
                )
            return CourseMatch(
                record_id=record.record_id,
                course_id=course.course_id,
                method="COURSE_CODE",
                confidence=Confidence.HIGH,
                reason="课程代码精确匹配",
            )

    target = normalize_course_name(record.course_name)
    named = [
        course
        for course in catalog
        if normalize_course_name(course.name) == target
        and same_credit(record.credits, course.credits)
    ]
    if len(named) > 1:
        return unresolved_match(
            record,
            "Multiple catalog courses match the normalized name and credits; confirmation is required.",
        )
    if named:
        course = named[0]
        return CourseMatch(
            record_id=record.record_id,
            course_id=course.course_id,
            method="NORMALIZED_NAME_AND_CREDIT",
            confidence=Confidence.HIGH,
            reason="归一化课程名称与学分精确匹配",
        )

    aliased = [
        course
        for course in catalog
        if same_credit(record.credits, course.credits)
        and target in {normalize_course_name(alias) for alias in course.aliases}
    ]
    if len(aliased) > 1:
        return unresolved_match(
            record,
            "Multiple catalog courses match the alias and credits; confirmation is required.",
        )
    if aliased:
        course = aliased[0]
        return CourseMatch(
            record_id=record.record_id,
            course_id=course.course_id,
            method="ALIAS_AND_CREDIT",
            confidence=Confidence.MEDIUM,
            reason="已审核课程别名与学分匹配",
        )

    return unresolved_match(
        record,
        "No catalog course matches the submitted course name and credits.",
    )
