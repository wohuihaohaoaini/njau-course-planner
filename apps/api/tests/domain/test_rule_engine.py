from decimal import Decimal

import pytest
from pydantic import ValidationError

from app.domain.catalog import CatalogCourse
from app.domain.contracts import AnalysisRequest, StudentCourseRecord
from app.domain.enums import (
    AnalysisGoal,
    Confidence,
    CourseStatus,
    CountingMode,
    RequirementKind,
)
from app.domain.rule_engine import analyze_progress
from app.domain.rules import RequirementRule, RuleSet


def requirement(
    requirement_id: str,
    name: str,
    credits: str,
    courses: int,
    kind: RequirementKind = RequirementKind.GENERAL_EDUCATION,
    included: bool = True,
) -> RequirementRule:
    priorities = {
        "general.history": 10,
        "general.philosophy": 20,
        "general.literature": 30,
        "general.social": 40,
        "general.science": 50,
        "general.foreign": 60,
        "ecology.practice": 70,
    }
    return RequirementRule(
        requirement_id=requirement_id,
        name=name,
        minimum_credits=Decimal(credits),
        minimum_courses=courses,
        recommendation_priority=priorities[requirement_id],
        kind=kind,
        counting_mode=CountingMode.PRIMARY,
        included_in_scope=included,
        active_goals=[],
        source_document="2024-2025-1 本科生选课说明",
        source_version="2024-2025-1",
    )


RULES = RuleSet(
    program_version_id="ecology-2024",
    rule_version="2024.1",
    requirements=[
        requirement("general.literature", "文学艺术", "2.0", 2),
        requirement("general.history", "历史研究", "2.0", 1),
        requirement("general.social", "社会分析", "1.0", 1),
        requirement("general.philosophy", "哲学方法", "2.0", 2),
        requirement("general.science", "科学探索", "2.0", 1),
        requirement("general.foreign", "外国文化", "1.0", 1),
        requirement(
            "ecology.practice",
            "集中实践",
            "20.0",
            1,
            RequirementKind.PRACTICE_EXCLUDED,
            False,
        ),
    ],
    catalog=[
        CatalogCourse(
            course_id="c-writing",
            name="中文写作",
            credits=Decimal("1.0"),
            aliases=[],
            primary_requirement_id="general.literature",
            tag_requirement_ids=[],
        ),
        CatalogCourse(
            course_id="c-opera",
            name="京剧鉴赏",
            credits=Decimal("1.0"),
            aliases=[],
            primary_requirement_id="general.literature",
            tag_requirement_ids=[],
        ),
        CatalogCourse(
            course_id="c-social",
            name="人与社会",
            credits=Decimal("1.0"),
            aliases=[],
            primary_requirement_id="general.social",
            tag_requirement_ids=[],
        ),
        CatalogCourse(
            course_id="c-philosophy",
            name="系统科学概论",
            credits=Decimal("1.0"),
            aliases=[],
            primary_requirement_id="general.philosophy",
            tag_requirement_ids=[],
        ),
        CatalogCourse(
            course_id="c-science",
            name="畜牧概论",
            credits=Decimal("2.0"),
            aliases=[],
            primary_requirement_id="general.science",
            tag_requirement_ids=[],
        ),
        CatalogCourse(
            course_id="c-foreign",
            name="英美文化",
            credits=Decimal("1.0"),
            aliases=[],
            primary_requirement_id="general.foreign",
            tag_requirement_ids=[],
        ),
        CatalogCourse(
            course_id="c-practice",
            name="生态学认知实习 I（人文和环境）",
            credits=Decimal("1.0"),
            aliases=[],
            primary_requirement_id="ecology.practice",
            tag_requirement_ids=[],
        ),
    ],
)


def completed(record_id: str, name: str, credits: str) -> StudentCourseRecord:
    return StudentCourseRecord(
        record_id=record_id,
        course_name=name,
        credits=Decimal(credits),
        academic_year="2025-2026",
        term=2,
        status=CourseStatus.COMPLETED,
    )


def request(courses: list[StudentCourseRecord]) -> AnalysisRequest:
    return AnalysisRequest(
        program_version_id="ecology-2024",
        goal=AnalysisGoal.NORMAL,
        current_academic_year="2025-2026",
        current_term=2,
        courses=courses,
    )


def rules_with_professor_open_research() -> RuleSet:
    open_research = RequirementRule(
        requirement_id="ecology.professor-open-research",
        name="教授开放研究课程",
        minimum_credits=Decimal("2.0"),
        minimum_courses=0,
        recommendation_priority=65,
        kind=RequirementKind.ORDINARY,
        counting_mode=CountingMode.PRIMARY,
        included_in_scope=True,
        active_goals=[],
        source_document="生态学 2024 级培养方案",
        source_version="2025.3",
    )
    return RULES.model_copy(
        update={"requirements": [*RULES.requirements, open_research]}
    )


def test_general_education_result_matches_confirmed_example() -> None:
    result = analyze_progress(
        request(
            [
                completed("1", "中文写作", "1.0"),
                completed("2", "京剧鉴赏", "1.0"),
                completed("3", "人与社会", "1.0"),
                completed("4", "系统科学概论", "1.0"),
                completed("5", "畜牧概论", "2.0"),
                completed("6", "英美文化", "1.0"),
            ]
        ),
        RULES,
    )

    progress = {item.requirement_id: item for item in result.progress}
    assert progress["general.literature"].missing_credits == Decimal("0.0")
    assert progress["general.history"].missing_credits == Decimal("2.0")
    assert progress["general.history"].missing_courses == 1
    assert progress["general.philosophy"].missing_credits == Decimal("1.0")
    assert progress["general.philosophy"].missing_courses == 1


def test_confirmed_professor_open_system_counts_without_catalog_course() -> None:
    open_course = completed("open-1", "杀菌剂作用机理与抗药性", "1.0").model_copy(
        update={"source_system": "教授开放研究课"}
    )

    result = analyze_progress(
        request([open_course]),
        rules_with_professor_open_research(),
    )
    progress = next(
        item
        for item in result.progress
        if item.requirement_id == "ecology.professor-open-research"
    )

    assert progress.completed_credits == Decimal("1.0")
    assert progress.completed_courses == 1
    assert progress.confidence is Confidence.MEDIUM
    assert result.unresolved_courses == []


def test_system_classification_deduplicates_the_same_open_course() -> None:
    first = completed("open-1", "杀菌剂作用机理与抗药性", "1.0").model_copy(
        update={"source_system": "教授开放研究课程"}
    )
    duplicate = first.model_copy(update={"record_id": "open-duplicate"})

    result = analyze_progress(
        request([first, duplicate]),
        rules_with_professor_open_research(),
    )
    progress = next(
        item
        for item in result.progress
        if item.requirement_id == "ecology.professor-open-research"
    )

    assert progress.completed_credits == Decimal("1.0")
    assert progress.completed_courses == 1


def test_system_classification_cannot_bypass_catalog_credit_mismatch() -> None:
    inflated = completed("writing", "中文写作", "2.0").model_copy(
        update={"source_system": "文学艺术"}
    )

    result = analyze_progress(request([inflated]), RULES)
    literature = next(
        item
        for item in result.progress
        if item.requirement_id == "general.literature"
    )

    assert literature.completed_credits == Decimal("0")
    assert result.unresolved_courses[0].record_id == "writing"


def test_practice_requirement_is_not_returned() -> None:
    result = analyze_progress(
        request([completed("7", "生态学认知实习 I（人文和环境）", "1.0")]),
        RULES,
    )

    assert "ecology.practice" not in {
        item.requirement_id for item in result.progress
    }


def test_lottery_pending_is_separate_from_stable_projection() -> None:
    lottery_course = StudentCourseRecord(
        record_id="8",
        course_name="京剧鉴赏",
        credits=Decimal("1.0"),
        academic_year="2025-2026",
        term=2,
        status=CourseStatus.LOTTERY_PENDING,
    )

    result = analyze_progress(request([lottery_course]), RULES)
    literature = next(
        item for item in result.progress if item.requirement_id == "general.literature"
    )

    assert literature.completed_credits == Decimal("0")
    assert literature.stable_projected_credits == Decimal("0")
    assert literature.lottery_projected_credits == Decimal("1.0")


def test_same_canonical_course_is_counted_once() -> None:
    result = analyze_progress(
        request(
            [
                completed("writing-first", "中文写作", "1.0"),
                completed("writing-repeat", "中文写作", "1.0"),
            ]
        ),
        RULES,
    )
    literature = next(
        item
        for item in result.progress
        if item.requirement_id == "general.literature"
    )

    assert literature.completed_credits == Decimal("1.0")
    assert literature.completed_courses == 1


def test_inflated_confirmed_credits_do_not_contribute_to_progress() -> None:
    inflated = completed("writing-confirmed", "submitted name", "2.0").model_copy(
        update={"confirmed_course_id": "c-writing"}
    )

    result = analyze_progress(request([inflated]), RULES)
    literature = next(
        item
        for item in result.progress
        if item.requirement_id == "general.literature"
    )

    assert literature.completed_credits == Decimal("0")
    assert result.unresolved_courses[0].record_id == "writing-confirmed"


def test_course_uses_one_primary_module_and_can_update_one_tag() -> None:
    tagged_rule = RequirementRule(
        requirement_id="tag.innovation",
        name="创新创业标签",
        minimum_credits=Decimal("1.0"),
        minimum_courses=1,
        kind=RequirementKind.ADDITIONAL_TAG,
        counting_mode=CountingMode.TAG,
        included_in_scope=True,
        active_goals=[],
        source_document="生态学 2024 级培养方案",
        source_version="2025.3",
    )
    tagged_course = CatalogCourse(
        course_id="c-tagged",
        name="生态学专业创新创业课程",
        credits=Decimal("1.0"),
        aliases=[],
        primary_requirement_id="ecology.foundation",
        tag_requirement_ids=["tag.innovation"],
    )
    local_rules = RULES.model_copy(
        update={
            "requirements": [
                RequirementRule(
                    requirement_id="ecology.foundation",
                    name="学科基础课",
                    minimum_credits=Decimal("1.0"),
                    minimum_courses=1,
                    kind=RequirementKind.ORDINARY,
                    counting_mode=CountingMode.PRIMARY,
                    included_in_scope=True,
                    active_goals=[],
                    source_document="生态学 2024 级培养方案",
                    source_version="2025.3",
                ),
                tagged_rule,
            ],
            "catalog": [tagged_course],
        }
    )

    result = analyze_progress(
        request([completed("tag-1", "生态学专业创新创业课程", "1.0")]),
        local_rules,
    )
    progress = {item.requirement_id: item for item in result.progress}

    assert progress["ecology.foundation"].completed_credits == Decimal("1.0")
    assert progress["tag.innovation"].completed_credits == Decimal("1.0")
    assert sum(
        item.completed_credits
        for item in result.progress
        if item.requirement_id == "ecology.foundation"
    ) == Decimal("1.0")


def test_ruleset_rejects_primary_rule_referenced_as_tag() -> None:
    ordinary_rule = RequirementRule(
        requirement_id="ordinary.requirement",
        name="Ordinary requirement",
        minimum_credits=Decimal("1.0"),
        minimum_courses=1,
        kind=RequirementKind.ORDINARY,
        counting_mode=CountingMode.PRIMARY,
        included_in_scope=True,
        active_goals=[],
        source_document="source",
        source_version="1",
    )
    tagged_course = CatalogCourse(
        course_id="tagged-course",
        name="Tagged course",
        credits=Decimal("1.0"),
        aliases=[],
        primary_requirement_id="ordinary.requirement",
        tag_requirement_ids=["ordinary.requirement"],
    )

    with pytest.raises(ValidationError, match="tag requirement .* TAG counting mode"):
        RuleSet(
            program_version_id="program",
            rule_version="1",
            requirements=[ordinary_rule],
            catalog=[tagged_course],
        )


def test_primary_rule_is_not_credited_via_tag_in_unvalidated_ruleset() -> None:
    ordinary_rule = RequirementRule(
        requirement_id="ordinary.requirement",
        name="Ordinary requirement",
        minimum_credits=Decimal("1.0"),
        minimum_courses=1,
        kind=RequirementKind.ORDINARY,
        counting_mode=CountingMode.PRIMARY,
        included_in_scope=True,
        active_goals=[],
        source_document="source",
        source_version="1",
    )
    tagged_course = CatalogCourse(
        course_id="tagged-course",
        name="Tagged course",
        credits=Decimal("1.0"),
        aliases=[],
        primary_requirement_id="missing.requirement",
        tag_requirement_ids=["ordinary.requirement"],
    )
    unvalidated_rules = RULES.model_copy(
        update={"requirements": [ordinary_rule], "catalog": [tagged_course]}
    )

    result = analyze_progress(
        request([completed("tagged", "Tagged course", "1.0")]), unvalidated_rules
    )

    assert result.progress[0].completed_credits == Decimal("0")
    assert result.progress[0].completed_courses == 0


def test_analysis_rejects_request_for_different_program_version() -> None:
    incompatible_request = AnalysisRequest(
        program_version_id="different-program",
        goal=AnalysisGoal.NORMAL,
        current_academic_year="2025-2026",
        current_term=2,
        courses=[],
    )

    with pytest.raises(ValueError, match="program_version_id does not match rules"):
        analyze_progress(incompatible_request, RULES)


def test_manual_checklist_does_not_infer_completion_from_uploaded_course() -> None:
    manual_rule = RequirementRule(
        requirement_id="honors.lecture-checklist",
        name="优质学术讲座（人工核验）",
        minimum_credits=Decimal("2"),
        minimum_courses=20,
        kind=RequirementKind.MANUAL_CHECKLIST,
        counting_mode=CountingMode.PRIMARY,
        included_in_scope=True,
        active_goals=[],
        source_document="金善宝书院生命科学实验班培养方案",
        source_version="2025.5",
    )
    lecture = CatalogCourse(
        course_id="honors-lecture",
        name="优质学术讲座",
        credits=Decimal("2"),
        aliases=["Expert Lecture Series"],
        primary_requirement_id=manual_rule.requirement_id,
        tag_requirement_ids=[],
    )
    local_rules = RULES.model_copy(
        update={"requirements": [manual_rule], "catalog": [lecture]}
    )

    result = analyze_progress(
        request([completed("lecture-upload", "优质学术讲座", "2")]),
        local_rules,
    )

    assert result.progress[0].completed_credits == Decimal("0")
    assert result.progress[0].completed_courses == 0
    assert result.progress[0].missing_courses == 20
    assert result.progress[0].kind is RequirementKind.MANUAL_CHECKLIST


def test_noncounting_catalog_mapping_matches_but_adds_no_progress() -> None:
    primary = RequirementRule(
        requirement_id="ecology.elective",
        name="专业选修课",
        minimum_credits=Decimal("2"),
        minimum_courses=1,
        recommendation_priority=10,
        kind=RequirementKind.ORDINARY,
        counting_mode=CountingMode.PRIMARY,
        included_in_scope=True,
        active_goals=[],
        source_document="生态学培养方案",
        source_version="2025.3",
    )
    tag = primary.model_copy(
        update={
            "requirement_id": "ecology.research-track",
            "name": "学术研究类课程组",
            "kind": RequirementKind.ADDITIONAL_TAG,
            "counting_mode": CountingMode.TAG,
        }
    )
    noncounting = CatalogCourse(
        course_id="ecology.parenthesized-credit",
        name="科研训练",
        credits=Decimal("2"),
        aliases=[],
        primary_requirement_id=primary.requirement_id,
        tag_requirement_ids=[tag.requirement_id],
        counts_toward_progress=False,
    )
    local_rules = RuleSet(
        program_version_id="ecology-2024",
        rule_version="2025.3",
        requirements=[primary, tag],
        catalog=[noncounting],
    )

    result = analyze_progress(
        request([completed("parenthesized", "科研训练", "2")]),
        local_rules,
    )

    assert result.unresolved_courses == []
    assert {item.kind for item in result.progress} == {
        RequirementKind.ORDINARY,
        RequirementKind.ADDITIONAL_TAG,
    }
    assert all(item.completed_credits == 0 for item in result.progress)
    assert all(item.completed_courses == 0 for item in result.progress)


def test_ruleset_rejects_unmerged_normalized_name_credit_collision() -> None:
    first = RULES.catalog[0]
    duplicate = first.model_copy(update={"course_id": "duplicate-writing"})

    with pytest.raises(ValidationError, match="normalized name and credit"):
        RuleSet(
            program_version_id=RULES.program_version_id,
            rule_version=RULES.rule_version,
            requirements=RULES.requirements,
            catalog=[first, duplicate],
        )
