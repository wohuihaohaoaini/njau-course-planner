import json
import subprocess
import sys
from decimal import Decimal
from pathlib import Path
from uuid import uuid4

import pytest
from sqlalchemy import func, select

from app.db.base import Base
from app.db.models import CourseMappingRow, CourseRow, RequirementRow
from app.db.session import SessionFactory
from app.repositories.public_rules import PublicRuleRepository
from app.services.seed_rules import PROGRAM_METADATA, load_seed_file, seed_public_rules


ROOT = Path(__file__).parents[4]
PROGRAM_DIR = ROOT / "data/rules/programs"
PROGRAM_PATHS = {
    "agricultural-resources-environment-2024": (
        PROGRAM_DIR / "agricultural-resources-environment-2024.json"
    ),
    "ecology-2024": PROGRAM_DIR / "ecology-2024-summary.json",
    "environmental-science-2024": (
        PROGRAM_DIR / "environmental-science-2024-summary.json"
    ),
    "environmental-engineering-2024": (
        PROGRAM_DIR / "environmental-engineering-2024.json"
    ),
    "honors-environmental-biology-2024": (
        PROGRAM_DIR / "honors-environmental-biology-2024.json"
    ),
}


EXPECTED_SOURCE_HASHES = {
    "agricultural-resources-environment-2024": (
        "df9510693212e0f50a946d9a2eccd2de05b716e79834f0822c09a9177d6b7125"
    ),
    "ecology-2024": (
        "a5a17165a1f5f6718224a8bb968a3751a71299c3fc9105adecb436c5cc499fa5"
    ),
    "environmental-science-2024": (
        "b3948515ff211978e85c82f3a5f78aadb1e6615897cf29a33c2bffd1b4b3183b"
    ),
    "environmental-engineering-2024": (
        "720cd7633cc6df3618072fb0bcec75142bbeea6b39a43f94fc28842e8612bb1c"
    ),
    "honors-environmental-biology-2024": (
        "357f77962aaa2cdda094cd7a58717a4efcb5aab4bd80782c227c142fae823e8d"
    ),
}


EXPECTED_CANDIDATE_COUNTS = {
    "agricultural-resources-environment-2024": 119,
    "ecology-2024": 110,
    "environmental-science-2024": 109,
    "environmental-engineering-2024": 106,
    "honors-environmental-biology-2024": 118,
}


EXPECTED_OTHER_MAJOR_CREDITS = {
    "agricultural-resources-environment-2024": Decimal("10"),
    "ecology-2024": Decimal("8"),
    "environmental-science-2024": Decimal("8"),
    "environmental-engineering-2024": Decimal("8"),
    "honors-environmental-biology-2024": Decimal("6"),
}


EXPECTED_PROGRAM_TOTALS = {
    "agricultural-resources-environment-2024": "155.5",
    "ecology-2024": "159.5",
    "environmental-science-2024": "160",
    "environmental-engineering-2024": "165",
    "honors-environmental-biology-2024": "157.5",
}


EXPECTED_RULE_TOTALS = {
    "agricultural-resources-environment-2024": {
        "public-required": "57",
        "professional-required": "38.5",
        "professional-elective": "16",
        "practice": "20",
        "research-track": "8",
        "innovation": "0",
        "cultural-quality": "2",
        "professor-open-research": "2",
        "other-major-recommended": "10",
    },
    "ecology-2024": {
        "public-required": "60",
        "professional-required": "37.5",
        "professional-elective": "20",
        "practice": "20",
        "research-track": "8",
        "innovation": "0",
        "cultural-quality": "2",
        "professor-open-research": "2",
        "other-major-recommended": "8",
    },
    "environmental-science-2024": {
        "public-required": "63",
        "professional-required": "35",
        "professional-elective": "20",
        "practice": "20",
        "research-track": "8",
        "innovation": "0",
        "cultural-quality": "2",
        "professor-open-research": "2",
        "other-major-recommended": "8",
    },
    "environmental-engineering-2024": {
        "public-required": "63.5",
        "professional-required": "39.5",
        "professional-elective": "20",
        "practice": "20",
        "research-track": "7.5",
        "innovation": "0",
        "cultural-quality": "2",
        "professor-open-research": "2",
        "other-major-recommended": "8",
        "limited-electives": "6.5",
    },
    "honors-environmental-biology-2024": {
        "public-required": "57",
        "professional-required": "40.5",
        "professional-elective": "20",
        "practice": "20",
        "research-track": "6",
        "innovation": "0",
        "cultural-quality": "2",
        "professor-open-research": "2",
        "other-major-recommended": "6",
        "honors-lectures": "2",
        "summer-interterm": "2",
        "honors-courses": "8",
    },
}


def requirement_suffix(requirement_id: str) -> str:
    return requirement_id.rsplit(".", maxsplit=1)[-1]


def test_exactly_five_public_program_rule_sets_are_checked_in() -> None:
    assert set(PROGRAM_PATHS) == {
        "agricultural-resources-environment-2024",
        "ecology-2024",
        "environmental-science-2024",
        "environmental-engineering-2024",
        "honors-environmental-biology-2024",
    }
    assert all(path.is_file() for path in PROGRAM_PATHS.values())


def test_program_metadata_preserves_source_totals_and_public_identity() -> None:
    public_metadata = {
        program_id: metadata
        for program_id, metadata in PROGRAM_METADATA.items()
        if program_id != "njau-common-2024"
    }

    assert set(public_metadata) == set(PROGRAM_PATHS)
    assert {
        program_id: metadata.total_credits
        for program_id, metadata in public_metadata.items()
    } == {
        "agricultural-resources-environment-2024": Decimal("155.5"),
        "ecology-2024": Decimal("159.5"),
        "environmental-science-2024": Decimal("160"),
        "environmental-engineering-2024": Decimal("165"),
        "honors-environmental-biology-2024": Decimal("157.5"),
    }
    assert all(metadata.school == "南京农业大学" for metadata in public_metadata.values())
    assert all(metadata.entry_year == 2024 for metadata in public_metadata.values())


def test_program_requirement_totals_use_explicit_source_values() -> None:
    for program_id, path in PROGRAM_PATHS.items():
        rule_set = load_seed_file(path)
        requirements = {
            requirement_suffix(rule.requirement_id): rule
            for rule in rule_set.requirements
        }

        assert set(requirements) == set(EXPECTED_RULE_TOTALS[program_id])
        assert {suffix: rule.minimum_credits for suffix, rule in requirements.items()} == {
            suffix: Decimal(credits)
            for suffix, credits in EXPECTED_RULE_TOTALS[program_id].items()
        }


def test_curriculum_manifest_seals_source_candidates_and_terms() -> None:
    manifest = json.loads(
        (PROGRAM_DIR / "2024-curriculum-manifest.json").read_text(encoding="utf-8")
    )
    programs = {item["program_version_id"]: item for item in manifest["programs"]}

    assert set(programs) == set(PROGRAM_PATHS)
    assert {
        program_id: item["source_sha256"] for program_id, item in programs.items()
    } == EXPECTED_SOURCE_HASHES
    assert {
        program_id: item["candidate_count"] for program_id, item in programs.items()
    } == EXPECTED_CANDIDATE_COUNTS
    assert {
        program_id: item["catalog_count"] for program_id, item in programs.items()
    } == EXPECTED_CANDIDATE_COUNTS
    assert {
        program_id: item["source_total_credits"]
        for program_id, item in programs.items()
    } == EXPECTED_PROGRAM_TOTALS

    for program_id, item in programs.items():
        candidates = item["candidates"]
        manifest_totals = {
            requirement_suffix(rule_id): credits
            for rule_id, credits in item["rule_totals"].items()
        }
        assert manifest_totals == EXPECTED_RULE_TOTALS[program_id]
        assert set(item["marker_definitions"]) == {"*", "#", "△", "★"}
        assert len(candidates) == EXPECTED_CANDIDATE_COUNTS[program_id]
        assert [candidate["candidate_index"] for candidate in candidates] == list(
            range(EXPECTED_CANDIDATE_COUNTS[program_id])
        )
        assert all(candidate["course_id"] for candidate in candidates)
        assert all(candidate["section_path"] for candidate in candidates)
        assert all(candidate["source_term_text"] for candidate in candidates)
        assert any(candidate["markers"] for candidate in candidates)
        assert all(
            set(candidate["markers"]) <= {"*", "#", "△", "★"}
            for candidate in candidates
        )
        assert all(
            candidate["recommended_term"] is None
            for candidate in candidates
            if candidate["nonstandard_term"]
        )
        assert all(
            requirement_suffix(candidate["primary_requirement_id"]) == "practice"
            for candidate in candidates
            if any(
                section.replace(" ", "").startswith("集中实践环节")
                for section in candidate["section_path"]
            )
        )
        assert all(
            candidate["counts_toward_progress"] == candidate["counted_credit"]
            for candidate in candidates
        )


def test_ecology_research_track_uses_eight_credit_source_evidence() -> None:
    manifest = json.loads(
        (PROGRAM_DIR / "2024-curriculum-manifest.json").read_text(encoding="utf-8")
    )
    ecology = next(
        program
        for program in manifest["programs"]
        if program["program_version_id"] == "ecology-2024"
    )

    assert ecology["rule_totals"]["ecology.research-track"] == "8"
    assert any(
        "须在本课程组内修满8学分" in paragraph["text"]
        for paragraph in ecology["source_paragraphs"]
    )


def test_ecology_plant_ecology_retains_research_track_classification() -> None:
    rules = load_seed_file(PROGRAM_PATHS["ecology-2024"])
    research_rule = next(
        rule
        for rule in rules.requirements
        if requirement_suffix(rule.requirement_id) == "research-track"
    )
    plant_ecology = next(course for course in rules.catalog if course.name == "植物生态学")

    assert research_rule.name == "学术研究类课程组（推免要求）"
    assert research_rule.requirement_id in plant_ecology.tag_requirement_ids
    assert requirement_suffix(plant_ecology.primary_requirement_id) == "professional-elective"


def test_practice_mapping_uses_only_normalized_section_headings() -> None:
    manifest = json.loads(
        (PROGRAM_DIR / "2024-curriculum-manifest.json").read_text(encoding="utf-8")
    )
    candidates = [
        candidate
        for program in manifest["programs"]
        for candidate in program["candidates"]
    ]

    named_practice = [
        candidate
        for candidate in candidates
        if candidate["course_name"] in {"实用笔译实践", "作物施肥理论与实践"}
    ]
    assert named_practice
    assert all(
        requirement_suffix(candidate["primary_requirement_id"]) != "practice"
        for candidate in named_practice
    )

    section_practice = [
        candidate
        for candidate in candidates
        if any(
            section.replace(" ", "").startswith("集中实践环节")
            for section in candidate["section_path"]
        )
    ]
    assert section_practice
    assert all(
        requirement_suffix(candidate["primary_requirement_id"]) == "practice"
        for candidate in section_practice
    )


def test_each_program_catalog_has_unique_name_credit_matches() -> None:
    for program_id, path in PROGRAM_PATHS.items():
        rule_set = load_seed_file(path)
        identities = [(course.name.casefold(), course.credits) for course in rule_set.catalog]
        assert len(identities) == len(set(identities))
        assert len(rule_set.catalog) == len({course.course_id for course in rule_set.catalog})
        assert len(rule_set.catalog) == EXPECTED_CANDIDATE_COUNTS[program_id]


def test_curriculum_modes_and_practice_scope_match_source_sections() -> None:
    for path in PROGRAM_PATHS.values():
        rule_set = load_seed_file(path)
        requirements = {
            requirement_suffix(rule.requirement_id): rule
            for rule in rule_set.requirements
        }
        catalog_by_requirement: dict[str, list] = {}
        for course in rule_set.catalog:
            catalog_by_requirement.setdefault(
                requirement_suffix(course.primary_requirement_id), []
            ).append(course)

        assert requirements["practice"].included_in_scope is False
        assert all(
            course.selection_mode.value == "ASSIGNED"
            for course in catalog_by_requirement["practice"]
        )
        assert all(
            course.selection_mode.value == "AUTO_PRELOADED"
            for course in catalog_by_requirement["professional-required"]
        )
        assert all(
            course.selection_mode.value == "SELF_SELECT"
            for course in catalog_by_requirement["professional-elective"]
        )


def test_research_courses_remain_professional_electives_with_track_tags() -> None:
    for path in PROGRAM_PATHS.values():
        rule_set = load_seed_file(path)
        research_rule = next(
            rule
            for rule in rule_set.requirements
            if requirement_suffix(rule.requirement_id) == "research-track"
        )
        tagged = [
            course
            for course in rule_set.catalog
            if research_rule.requirement_id in course.tag_requirement_ids
        ]

        assert research_rule.active_goals == ["RECOMMENDATION_TRACK"]
        assert tagged
        assert all(
            requirement_suffix(course.primary_requirement_id)
            == "professional-elective"
            for course in tagged
        )


def test_environmental_engineering_limited_electives_are_exact_hard_tag() -> None:
    rules = load_seed_file(PROGRAM_PATHS["environmental-engineering-2024"])
    limited = next(
        rule
        for rule in rules.requirements
        if requirement_suffix(rule.requirement_id) == "limited-electives"
    )
    courses = {
        course.name: course.credits
        for course in rules.catalog
        if limited.requirement_id in course.tag_requirement_ids
    }

    assert limited.minimum_credits == Decimal("6.5")
    assert limited.active_goals == []
    assert courses == {
        "工程制图实验": Decimal("0.5"),
        "电工学": Decimal("2"),
        "物理性污染控制": Decimal("2"),
        "给水排水管网": Decimal("2"),
    }


def test_honors_courses_are_an_eight_credit_additional_tag() -> None:
    rules = load_seed_file(PROGRAM_PATHS["honors-environmental-biology-2024"])
    honors = next(
        rule
        for rule in rules.requirements
        if requirement_suffix(rule.requirement_id) == "honors-courses"
    )
    tagged = [
        course
        for course in rules.catalog
        if honors.requirement_id in course.tag_requirement_ids
    ]

    assert honors.minimum_credits == Decimal("8")
    assert honors.active_goals == []
    assert tagged
    assert all(course.course_code and course.course_code.endswith("H") for course in tagged)


def test_innovation_marker_is_hidden_zero_minimum_tag() -> None:
    for path in PROGRAM_PATHS.values():
        rules = load_seed_file(path)
        innovation = next(
            rule
            for rule in rules.requirements
            if requirement_suffix(rule.requirement_id) == "innovation"
        )
        tagged = [
            course
            for course in rules.catalog
            if innovation.requirement_id in course.tag_requirement_ids
        ]

        assert innovation.minimum_credits == 0
        assert innovation.included_in_scope is False
        assert tagged


def test_public_special_requirements_have_stable_suffixes_without_guessed_courses() -> None:
    expected = {
        "cultural-quality": Decimal("2"),
        "professor-open-research": Decimal("2"),
    }
    for program_id, path in PROGRAM_PATHS.items():
        rules = load_seed_file(path)
        requirements = {
            requirement_suffix(rule.requirement_id): rule
            for rule in rules.requirements
        }

        assert {
            suffix: requirements[suffix].minimum_credits for suffix in expected
        } == expected
        assert requirements["other-major-recommended"].minimum_credits == (
            EXPECTED_OTHER_MAJOR_CREDITS[program_id]
        )
        assert not any(
            requirement_suffix(course.primary_requirement_id)
            in {*expected, "other-major-recommended"}
            for course in rules.catalog
        )


def test_environmental_engineering_preserves_nonrecord_credit_notice() -> None:
    rules = load_seed_file(PROGRAM_PATHS["environmental-engineering-2024"])
    other_major = next(
        rule
        for rule in rules.requirements
        if requirement_suffix(rule.requirement_id) == "other-major-recommended"
    )

    assert "不计入总学分和学习档案" in other_major.name


def test_honors_manual_checklists_preserve_source_cardinality() -> None:
    rules = load_seed_file(PROGRAM_PATHS["honors-environmental-biology-2024"])
    requirements = {
        requirement_suffix(rule.requirement_id): rule
        for rule in rules.requirements
    }

    assert requirements["honors-lectures"].kind.value == "MANUAL_CHECKLIST"
    assert requirements["honors-lectures"].minimum_credits == Decimal("2")
    assert requirements["honors-lectures"].minimum_courses == 20
    assert requirements["summer-interterm"].kind.value == "MANUAL_CHECKLIST"
    assert requirements["summer-interterm"].minimum_credits == Decimal("2")
    assert requirements["summer-interterm"].minimum_courses == 3

    manual_suffixes = {"honors-lectures", "summer-interterm"}
    manual_courses = [
        course
        for course in rules.catalog
        if requirement_suffix(course.primary_requirement_id) in manual_suffixes
    ]
    assert {course.name for course in manual_courses} == {
        "优质学术讲座",
        "夏季小学期",
    }
    assert all(course.selection_mode.value == "ASSIGNED" for course in manual_courses)


def test_curriculum_generation_is_deterministic(tmp_path: Path) -> None:
    source_dir = Path.home() / "Desktop" / "网站使用资料"
    missing_sources = [
        prefix
        for prefix in ("01_", "02_", "03_", "04_", "05_")
        if len(list(source_dir.glob(f"{prefix}*.docx"))) != 1
    ]
    if missing_sources:
        pytest.skip(
            "external curriculum DOCX files are unavailable: "
            + ", ".join(missing_sources)
        )
    output_dir = tmp_path / "first"
    second_output_dir = tmp_path / "second"
    command = [
        sys.executable,
        str(ROOT / "scripts/import_curriculum_catalog.py"),
        "--source-dir",
        str(source_dir),
        "--output-dir",
    ]

    first = subprocess.run(
        [*command, str(output_dir)],
        cwd=ROOT,
        check=False,
        capture_output=True,
        text=True,
        encoding="utf-8",
    )
    second = subprocess.run(
        [*command, str(second_output_dir)],
        cwd=ROOT,
        check=False,
        capture_output=True,
        text=True,
        encoding="utf-8",
    )

    assert first.returncode == 0, first.stderr
    assert second.returncode == 0, second.stderr
    generated_names = {
        path.name for path in PROGRAM_PATHS.values()
    } | {"2024-curriculum-manifest.json"}
    assert {
        name: (output_dir / name).read_bytes() for name in generated_names
    } == {
        name: (second_output_dir / name).read_bytes() for name in generated_names
    }
    assert {
        name: (output_dir / name).read_bytes() for name in generated_names
    } == {
        name: (PROGRAM_DIR / name).read_bytes() for name in generated_names
    }


def test_common_general_education_is_eight_courses_ten_credits() -> None:
    rules = load_seed_file(ROOT / "data/rules/common/njau-2024.json")
    general = [
        rule
        for rule in rules.requirements
        if rule.requirement_id.startswith("general.")
    ]

    assert sum(rule.minimum_courses for rule in general) == 8
    assert sum(rule.minimum_credits for rule in general) == Decimal("10.0")
    assert {rule.name for rule in general} == {
        "文学艺术",
        "历史研究",
        "外国文化",
        "哲学方法",
        "社会分析",
        "科学探索",
    }


def test_program_summary_totals_match_source_documents() -> None:
    ecology = load_seed_file(
        ROOT / "data/rules/programs/ecology-2024-summary.json"
    )
    environment = load_seed_file(
        ROOT / "data/rules/programs/environmental-science-2024-summary.json"
    )

    ecology_by_id = {rule.requirement_id: rule for rule in ecology.requirements}
    environment_by_id = {
        rule.requirement_id: rule for rule in environment.requirements
    }

    assert ecology_by_id["ecology.professional-required"].minimum_credits == Decimal(
        "37.5"
    )
    assert ecology_by_id["ecology.professional-elective"].minimum_credits == Decimal(
        "20.0"
    )
    assert environment_by_id[
        "environment.professional-required"
    ].minimum_credits == Decimal("35.0")
    assert environment_by_id[
        "environment.professional-elective"
    ].minimum_credits == Decimal("20.0")


def table_counts() -> dict[str, int]:
    with SessionFactory() as session:
        return {
            table.name: session.scalar(select(func.count()).select_from(table))
            for table in Base.metadata.sorted_tables
        }


def test_seed_is_idempotent() -> None:
    with SessionFactory() as session:
        seed_public_rules(session, ROOT)
    before = table_counts()

    with SessionFactory() as session:
        seed_public_rules(session, ROOT)
    after = table_counts()

    assert after == before


def test_repository_preserves_program_specific_arge4140_aliases() -> None:
    expected_aliases = {
        "agricultural-resources-environment-2024": {
            "Global Changes and Carbon Neutrality",
            "全球变化与碳中和（）",
        },
        "environmental-science-2024": {
            "Global Change and Carbon Neutrality",
        },
        "honors-environmental-biology-2024": {
            "Global Changes and Carbon Neutrality",
        },
    }
    with SessionFactory() as session:
        seed_public_rules(session, ROOT)
        repository = PublicRuleRepository(session)
        courses = {
            program_id: next(
                course
                for course in repository.get_rule_set(program_id).catalog
                if course.course_code == "ARGE4140"
            )
            for program_id in expected_aliases
        }

    assert len({course.course_id for course in courses.values()}) == len(courses)
    assert {
        program_id: set(course.aliases) for program_id, course in courses.items()
    } == expected_aliases


def test_seed_persists_mapping_progress_flag() -> None:
    with SessionFactory() as session:
        seed_public_rules(session, ROOT)
        noncounting = list(
            session.scalars(
                select(CourseMappingRow).where(
                    CourseMappingRow.counts_toward_progress.is_(False)
                )
            )
        )

    assert noncounting


def test_seed_reconciles_obsolete_public_rule_rows() -> None:
    program_version_id = "ecology-2024"
    obsolete_requirement_id = f"{program_version_id}:obsolete-requirement"
    obsolete_course_id = "obsolete.ecology-course"

    with SessionFactory() as session:
        seed_public_rules(session, ROOT)
        current_requirement = session.get(
            RequirementRow,
            f"{program_version_id}:ecology.professional-required",
        )
        assert current_requirement is not None

        session.add_all(
            [
                RequirementRow(
                    id=obsolete_requirement_id,
                    program_version_id=program_version_id,
                    rule_key="obsolete-requirement",
                    name="Obsolete requirement",
                    kind="ORDINARY",
                    counting_mode="PRIMARY",
                    minimum_credits=Decimal("1.0"),
                    minimum_courses=1,
                    recommendation_priority=50,
                    included_in_scope=True,
                    active_goals=[],
                    source_document_id=current_requirement.source_document_id,
                ),
                CourseRow(
                    id=obsolete_course_id,
                    course_code="OBSOLETE-101",
                    name="Obsolete ecology course",
                    normalized_name="obsolete ecology course",
                    credits=Decimal("1.0"),
                    aliases=[],
                ),
            ]
        )
        session.flush()
        session.add(
            CourseMappingRow(
                id=uuid4(),
                program_version_id=program_version_id,
                course_id=obsolete_course_id,
                primary_requirement_id=obsolete_requirement_id,
                tag_requirement_ids=[],
                recommended_term=None,
                selection_mode="UNKNOWN",
            )
        )
        session.commit()

    with SessionFactory() as session:
        seed_public_rules(session, ROOT)
        assert session.get(RequirementRow, obsolete_requirement_id) is None
        assert session.scalar(
            select(CourseMappingRow).where(
                CourseMappingRow.program_version_id == program_version_id,
                CourseMappingRow.course_id == obsolete_course_id,
            )
        ) is None
        assert session.get(CourseRow, obsolete_course_id) is None
        assert session.get(
            RequirementRow,
            f"{program_version_id}:ecology.professional-required",
        ) is not None

    before = table_counts()
    with SessionFactory() as session:
        seed_public_rules(session, ROOT)
    after = table_counts()

    assert after == before
