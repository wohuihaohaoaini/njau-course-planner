from __future__ import annotations

import argparse
from dataclasses import dataclass
from decimal import Decimal
from hashlib import sha256
import json
from pathlib import Path
import re
import sys
from typing import Any
import unicodedata


ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "apps/api"))

from app.domain.catalog import CatalogCourse  # noqa: E402
from app.domain.enums import (  # noqa: E402
    AnalysisGoal,
    CountingMode,
    RequirementKind,
    SelectionMode,
)
from app.domain.matcher import normalize_course_name  # noqa: E402
from app.domain.rules import RequirementRule, RuleSet  # noqa: E402
from app.parsing.contracts import (  # noqa: E402
    DocumentFormat,
    ParsedCourseCandidate,
)
from app.parsing.docx_curriculum import parse_curriculum_docx  # noqa: E402
from app.parsing.file_validation import ValidatedDocument  # noqa: E402

from docx import Document  # noqa: E402


MARKERS = "*#△★"
SOURCE_MARKERS = "*#△Δ★"
EMPTY_PARENTHESES = re.compile(r"[（(]\s*[）)]")
SECTION_CREDIT_SUFFIX = re.compile(
    r"\d+(?:\.\d+)?(?:\+\([\d.]+\))?学分.*$"
)


@dataclass(frozen=True, slots=True)
class ProgramSpec:
    source_prefix: str
    program_version_id: str
    output_name: str
    requirement_prefix: str
    revision: str
    expected_sha256: str
    expected_candidates: int
    total_credits: Decimal
    public_required: Decimal
    professional_required: Decimal
    professional_elective: Decimal
    practice: Decimal
    research_track: Decimal
    other_major_recommended: Decimal


PROGRAMS = (
    ProgramSpec(
        source_prefix="01_",
        program_version_id="agricultural-resources-environment-2024",
        output_name="agricultural-resources-environment-2024.json",
        requirement_prefix="agricultural-resources-environment",
        revision="2025.3",
        expected_sha256=(
            "df9510693212e0f50a946d9a2eccd2de05b716e79834f0822c09a9177d6b7125"
        ),
        expected_candidates=119,
        total_credits=Decimal("155.5"),
        public_required=Decimal("57"),
        professional_required=Decimal("38.5"),
        professional_elective=Decimal("16"),
        practice=Decimal("20"),
        research_track=Decimal("8"),
        other_major_recommended=Decimal("10"),
    ),
    ProgramSpec(
        source_prefix="02_",
        program_version_id="ecology-2024",
        output_name="ecology-2024-summary.json",
        requirement_prefix="ecology",
        revision="2025.3",
        expected_sha256=(
            "a5a17165a1f5f6718224a8bb968a3751a71299c3fc9105adecb436c5cc499fa5"
        ),
        expected_candidates=110,
        total_credits=Decimal("159.5"),
        public_required=Decimal("60"),
        professional_required=Decimal("37.5"),
        professional_elective=Decimal("20"),
        practice=Decimal("20"),
        research_track=Decimal("8"),
        other_major_recommended=Decimal("8"),
    ),
    ProgramSpec(
        source_prefix="03_",
        program_version_id="environmental-science-2024",
        output_name="environmental-science-2024-summary.json",
        requirement_prefix="environment",
        revision="2025.3",
        expected_sha256=(
            "b3948515ff211978e85c82f3a5f78aadb1e6615897cf29a33c2bffd1b4b3183b"
        ),
        expected_candidates=109,
        total_credits=Decimal("160"),
        public_required=Decimal("63"),
        professional_required=Decimal("35"),
        professional_elective=Decimal("20"),
        practice=Decimal("20"),
        research_track=Decimal("8"),
        other_major_recommended=Decimal("8"),
    ),
    ProgramSpec(
        source_prefix="04_",
        program_version_id="environmental-engineering-2024",
        output_name="environmental-engineering-2024.json",
        requirement_prefix="environmental-engineering",
        revision="2025.3",
        expected_sha256=(
            "720cd7633cc6df3618072fb0bcec75142bbeea6b39a43f94fc28842e8612bb1c"
        ),
        expected_candidates=106,
        total_credits=Decimal("165"),
        public_required=Decimal("63.5"),
        professional_required=Decimal("39.5"),
        professional_elective=Decimal("20"),
        practice=Decimal("20"),
        research_track=Decimal("7.5"),
        other_major_recommended=Decimal("8"),
    ),
    ProgramSpec(
        source_prefix="05_",
        program_version_id="honors-environmental-biology-2024",
        output_name="honors-environmental-biology-2024.json",
        requirement_prefix="honors-environmental-biology",
        revision="2025.5",
        expected_sha256=(
            "357f77962aaa2cdda094cd7a58717a4efcb5aab4bd80782c227c142fae823e8d"
        ),
        expected_candidates=118,
        total_credits=Decimal("157.5"),
        public_required=Decimal("57"),
        professional_required=Decimal("40.5"),
        professional_elective=Decimal("20"),
        practice=Decimal("20"),
        research_track=Decimal("6"),
        other_major_recommended=Decimal("6"),
    ),
)

CONFIRMED_COURSE_ALIASES = {
    (
        "ecology-2024",
        normalize_course_name("Python程序设计Ⅱ"),
    ): ("Python程序设计",),
}


def decimal_text(value: Decimal) -> str:
    text = format(value, "f")
    return text.rstrip("0").rstrip(".") if "." in text else text


def requirement_id(spec: ProgramSpec, suffix: str) -> str:
    return f"{spec.requirement_prefix}.{suffix}"


def requirement(
    spec: ProgramSpec,
    source_document: str,
    suffix: str,
    name: str,
    minimum_credits: Decimal,
    priority: int,
    *,
    kind: RequirementKind = RequirementKind.ORDINARY,
    counting_mode: CountingMode = CountingMode.PRIMARY,
    included_in_scope: bool = True,
    active_goals: list[AnalysisGoal] | None = None,
    minimum_courses: int = 0,
) -> RequirementRule:
    return RequirementRule(
        requirement_id=requirement_id(spec, suffix),
        name=name,
        minimum_credits=minimum_credits,
        minimum_courses=minimum_courses,
        recommendation_priority=priority,
        kind=kind,
        counting_mode=counting_mode,
        included_in_scope=included_in_scope,
        active_goals=active_goals or [],
        source_document=source_document,
        source_version=spec.revision,
    )


def build_requirements(
    spec: ProgramSpec,
    source_document: str,
) -> list[RequirementRule]:
    rules = [
        requirement(
            spec,
            source_document,
            "public-required",
            "公共必修课",
            spec.public_required,
            10,
        ),
        requirement(
            spec,
            source_document,
            "professional-required",
            "专业必修课",
            spec.professional_required,
            5,
        ),
        requirement(
            spec,
            source_document,
            "professional-elective",
            "专业选修课",
            spec.professional_elective,
            60,
        ),
        requirement(
            spec,
            source_document,
            "practice",
            "集中实践环节",
            spec.practice,
            100,
            kind=RequirementKind.PRACTICE_EXCLUDED,
            included_in_scope=False,
        ),
        requirement(
            spec,
            source_document,
            "research-track",
            "学术研究类课程组（推免要求）",
            spec.research_track,
            20,
            kind=RequirementKind.ADDITIONAL_TAG,
            counting_mode=CountingMode.TAG,
            active_goals=[AnalysisGoal.RECOMMENDATION_TRACK],
        ),
        requirement(
            spec,
            source_document,
            "innovation",
            "创新创业课程（*标注）",
            Decimal("0"),
            25,
            kind=RequirementKind.ADDITIONAL_TAG,
            counting_mode=CountingMode.TAG,
            included_in_scope=False,
        ),
        requirement(
            spec,
            source_document,
            "cultural-quality",
            "文化素质选修课",
            Decimal("2"),
            70,
        ),
        requirement(
            spec,
            source_document,
            "professor-open-research",
            "教授开放研究课程",
            Decimal("2"),
            75,
        ),
        requirement(
            spec,
            source_document,
            "other-major-recommended",
            (
                "其他专业推荐选修课（不计入总学分和学习档案）"
                if spec.program_version_id == "environmental-engineering-2024"
                else "其他专业推荐选修课"
            ),
            spec.other_major_recommended,
            80,
        ),
    ]
    if spec.program_version_id == "environmental-engineering-2024":
        rules.append(
            requirement(
                spec,
                source_document,
                "limited-electives",
                "限选课程（★标注，须修满全部学分）",
                Decimal("6.5"),
                15,
                kind=RequirementKind.ADDITIONAL_TAG,
                counting_mode=CountingMode.TAG,
            )
        )
    if spec.program_version_id == "honors-environmental-biology-2024":
        rules.extend(
            [
                requirement(
                    spec,
                    source_document,
                    "honors-lectures",
                    "优质学术讲座（人工核验：累计20次）",
                    Decimal("2"),
                    15,
                    kind=RequirementKind.MANUAL_CHECKLIST,
                    minimum_courses=20,
                ),
                requirement(
                    spec,
                    source_document,
                    "summer-interterm",
                    "夏季小学期（人工核验：完成3次）",
                    Decimal("2"),
                    16,
                    kind=RequirementKind.MANUAL_CHECKLIST,
                    minimum_courses=3,
                ),
                requirement(
                    spec,
                    source_document,
                    "honors-courses",
                    "荣誉课程（课程编码后缀H）",
                    Decimal("8"),
                    17,
                    kind=RequirementKind.ADDITIONAL_TAG,
                    counting_mode=CountingMode.TAG,
                ),
            ]
        )
    return rules


def source_document_name(path: Path) -> str:
    return path.stem.partition("_")[2]


def clean_name(value: str) -> str:
    without_markers = value.replace("Δ", "").replace("△", "")
    return " ".join(EMPTY_PARENTHESES.sub("", without_markers).split())


def clean_code(value: str | None) -> tuple[str | None, list[str]]:
    if value is None:
        return None, []
    markers = [
        "△" if character == "Δ" else character
        for character in value
        if character in SOURCE_MARKERS
    ]
    code = "".join(
        character for character in value if character not in SOURCE_MARKERS
    ).strip()
    return code or None, markers


def ordered_markers(*groups: list[str]) -> list[str]:
    found = {
        "△" if marker == "Δ" else marker
        for group in groups
        for marker in group
    }
    return [marker for marker in MARKERS if marker in found]


def normalized_section_heading(value: str) -> str:
    normalized = unicodedata.normalize("NFKC", value)
    compact = re.sub(r"\s+", "", normalized)
    return SECTION_CREDIT_SUFFIX.sub("", compact).rstrip("：:")


def has_section_heading(sections: list[str], heading: str) -> bool:
    return heading in {normalized_section_heading(section) for section in sections}


def mapping_for_candidate(
    spec: ProgramSpec,
    candidate: ParsedCourseCandidate,
    catalog_name: str,
    course_code: str | None,
    markers: list[str],
) -> tuple[str, list[str], SelectionMode]:
    sections = candidate.evidence.section_path
    if spec.program_version_id == "honors-environmental-biology-2024":
        if catalog_name == "优质学术讲座":
            return requirement_id(spec, "honors-lectures"), [], SelectionMode.ASSIGNED
        if catalog_name == "夏季小学期":
            return requirement_id(spec, "summer-interterm"), [], SelectionMode.ASSIGNED

    tags: list[str] = []
    if has_section_heading(sections, "集中实践环节"):
        primary = requirement_id(spec, "practice")
        mode = SelectionMode.ASSIGNED
    elif has_section_heading(sections, "专业必修课"):
        primary = requirement_id(spec, "professional-required")
        mode = SelectionMode.AUTO_PRELOADED
    elif has_section_heading(sections, "专业选修课"):
        primary = requirement_id(spec, "professional-elective")
        mode = SelectionMode.SELF_SELECT
        if has_section_heading(sections, "学术研究类课程组"):
            tags.append(requirement_id(spec, "research-track"))
    else:
        primary = requirement_id(spec, "public-required")
        mode = SelectionMode.AUTO_PRELOADED

    if "*" in markers:
        tags.append(requirement_id(spec, "innovation"))
    if (
        spec.program_version_id == "environmental-engineering-2024"
        and "★" in markers
        and has_section_heading(sections, "专业选修课")
    ):
        tags.append(requirement_id(spec, "limited-electives"))
    if (
        spec.program_version_id == "honors-environmental-biology-2024"
        and course_code is not None
        and course_code.endswith("H")
    ):
        tags.append(requirement_id(spec, "honors-courses"))
    return primary, list(dict.fromkeys(tags)), mode


def course_identity(name: str, credits: Decimal) -> tuple[str, Decimal]:
    return normalize_course_name(name), credits


def course_id_for(
    program_version_id: str,
    course_code: str | None,
    name: str,
    credits: Decimal,
) -> str:
    identity = (
        f"{program_version_id}:{normalize_course_name(name)}:"
        f"{decimal_text(credits)}"
    )
    digest = sha256(identity.encode("utf-8")).hexdigest()[:12]
    code_part = course_code.casefold() if course_code else "uncoded"
    code_part = re.sub(r"[^a-z0-9._-]+", "-", code_part).strip("-")
    return f"njau.{program_version_id}.{code_part or 'uncoded'}.{digest}"


def source_term_text(candidate: ParsedCourseCandidate) -> str:
    if candidate.term_note is not None:
        return candidate.term_note
    if candidate.terms:
        return ",".join(str(term) for term in candidate.terms)
    return "未标注"


def source_paragraph_evidence(path: Path) -> list[dict[str, str | int]]:
    keywords = (
        "标注的为创新创业类课程",
        "凡申请参加研究生免试推荐的学生",
        "用“★”标注的课程为限选课程",
        "文化素质选修课",
        "教授开放研究课程",
        "其他专业推荐选修课",
        "学分不记入总学分和学习档案",
        "优质学术讲座（Expert Lecture Series）",
        "夏季小学期（Summer Interterm）",
        "荣誉课程8学分",
    )
    evidence: list[dict[str, str | int]] = []
    for index, paragraph in enumerate(Document(path).paragraphs):
        text = " ".join(paragraph.text.split())
        if text and any(keyword in text for keyword in keywords):
            evidence.append(
                {
                    "paragraph_index": index,
                    "text": text,
                    "text_sha256": sha256(text.encode("utf-8")).hexdigest(),
                }
            )
    return evidence


def marker_definitions(spec: ProgramSpec) -> dict[str, str]:
    star = "马工程重点教材对应课程"
    if spec.program_version_id == "environmental-engineering-2024":
        star += "；专业选修课中同时表示须修满全部学分的限选课程"
    return {
        "*": "创新创业类课程",
        "#": "劳动教育依托课程",
        "△": "交叉复合课程",
        "★": star,
    }


def build_program(
    spec: ProgramSpec,
    source_path: Path,
) -> tuple[RuleSet, dict[str, Any]]:
    content = source_path.read_bytes()
    source_hash = sha256(content).hexdigest()
    if source_hash != spec.expected_sha256:
        raise ValueError(
            f"{source_path.name} SHA-256 drift: {source_hash} != {spec.expected_sha256}"
        )
    parsed = parse_curriculum_docx(
        ValidatedDocument(
            safe_name=source_path.name,
            format=DocumentFormat.DOCX,
            content_type=(
                "application/vnd.openxmlformats-officedocument."
                "wordprocessingml.document"
            ),
            sha256=source_hash,
            content=content,
        )
    )
    if len(parsed.course_candidates) != spec.expected_candidates:
        raise ValueError(
            f"{source_path.name} candidate drift: "
            f"{len(parsed.course_candidates)} != {spec.expected_candidates}"
        )

    source_document = source_document_name(source_path)
    requirements = build_requirements(spec, source_document)
    catalog: list[CatalogCourse] = []
    catalog_by_identity: dict[tuple[str, Decimal], CatalogCourse] = {}
    candidate_evidence: list[dict[str, Any]] = []

    for index, candidate in enumerate(parsed.course_candidates):
        catalog_name = clean_name(candidate.course_name)
        course_code, code_markers = clean_code(candidate.course_code)
        markers = ordered_markers(list(candidate.markers), code_markers)
        primary, tags, selection_mode = mapping_for_candidate(
            spec,
            candidate,
            catalog_name,
            course_code,
            markers,
        )
        identity = course_identity(catalog_name, candidate.credit.value)
        existing = catalog_by_identity.get(identity)
        aliases = [
            alias
            for alias in (candidate.english_name, candidate.course_name)
            if alias and normalize_course_name(alias) != normalize_course_name(catalog_name)
        ]
        aliases.extend(
            CONFIRMED_COURSE_ALIASES.get(
                (
                    spec.program_version_id,
                    normalize_course_name(catalog_name),
                ),
                (),
            )
        )
        if existing is None:
            course = CatalogCourse(
                course_id=course_id_for(
                    spec.program_version_id,
                    course_code,
                    catalog_name,
                    candidate.credit.value,
                ),
                course_code=course_code,
                name=catalog_name,
                credits=candidate.credit.value,
                aliases=list(dict.fromkeys(aliases)),
                primary_requirement_id=primary,
                tag_requirement_ids=tags,
                counts_toward_progress=candidate.credit.counted,
                recommended_term=(
                    candidate.terms[0]
                    if candidate.term_note is None and len(candidate.terms) == 1
                    else None
                ),
                selection_mode=selection_mode,
            )
            catalog.append(course)
            catalog_by_identity[identity] = course
        else:
            if (
                existing.primary_requirement_id != primary
                or existing.tag_requirement_ids != tags
                or existing.selection_mode != selection_mode
                or existing.course_code != course_code
                or existing.counts_toward_progress != candidate.credit.counted
            ):
                raise ValueError(
                    f"ambiguous duplicate candidate {candidate.course_name!r} in "
                    f"{source_path.name}"
                )
            existing.aliases = list(dict.fromkeys([*existing.aliases, *aliases]))
            course = existing

        nonstandard = candidate.term_note is not None or len(candidate.terms) != 1
        candidate_evidence.append(
            {
                "candidate_index": index,
                "course_id": course.course_id,
                "source_course_code": candidate.course_code,
                "course_code": course_code,
                "course_name": candidate.course_name,
                "catalog_name": catalog_name,
                "credits": decimal_text(candidate.credit.value),
                "counted_credit": candidate.credit.counted,
                "counts_toward_progress": course.counts_toward_progress,
                "source_terms": candidate.terms,
                "source_term_text": source_term_text(candidate),
                "nonstandard_term": nonstandard,
                "recommended_term": course.recommended_term,
                "category": candidate.category,
                "markers": markers,
                "included_in_progress": candidate.included_in_progress,
                "selection_mode": selection_mode.value,
                "primary_requirement_id": primary,
                "tag_requirement_ids": tags,
                "section_path": candidate.evidence.section_path,
                "table_index": candidate.evidence.table_index,
                "row_number": candidate.evidence.row_number,
                "original_text_sha256": candidate.evidence.original_text_sha256,
            }
        )

    if len(catalog) != spec.expected_candidates:
        raise ValueError(
            f"{source_path.name} contains normalized-name and credit collisions "
            "that were not emitted as distinct catalog rows"
        )

    rule_set = RuleSet(
        program_version_id=spec.program_version_id,
        rule_version=spec.revision,
        requirements=requirements,
        catalog=catalog,
    )
    manifest = {
        "program_version_id": spec.program_version_id,
        "source_file": source_path.name,
        "source_sha256": source_hash,
        "source_version": spec.revision,
        "source_total_credits": decimal_text(spec.total_credits),
        "candidate_count": len(parsed.course_candidates),
        "catalog_count": len(catalog),
        "rule_totals": {
            rule.requirement_id: decimal_text(rule.minimum_credits)
            for rule in requirements
        },
        "marker_definitions": marker_definitions(spec),
        "source_paragraphs": source_paragraph_evidence(source_path),
        "candidates": candidate_evidence,
    }
    return rule_set, manifest


def discover_source(source_dir: Path, spec: ProgramSpec) -> Path:
    matches = sorted(source_dir.glob(f"{spec.source_prefix}*.docx"))
    if len(matches) != 1:
        raise ValueError(
            f"expected one {spec.source_prefix}*.docx in {source_dir}, found {len(matches)}"
        )
    return matches[0]


def write_json(path: Path, value: Any) -> None:
    path.write_text(
        json.dumps(value, ensure_ascii=False, indent=2) + "\n",
        encoding="utf-8",
        newline="\n",
    )


def generate(source_dir: Path, output_dir: Path) -> None:
    output_dir.mkdir(parents=True, exist_ok=True)
    manifest_programs: list[dict[str, Any]] = []
    for spec in PROGRAMS:
        source_path = discover_source(source_dir, spec)
        rule_set, manifest = build_program(spec, source_path)
        write_json(
            output_dir / spec.output_name,
            rule_set.model_dump(mode="json"),
        )
        manifest_programs.append(manifest)
    write_json(
        output_dir / "2024-curriculum-manifest.json",
        {
            "schema_version": "1.0",
            "generated_by": "scripts/import_curriculum_catalog.py",
            "programs": manifest_programs,
        },
    )


def parse_args() -> argparse.Namespace:
    parser = argparse.ArgumentParser(
        description="Publish the five source-sealed 2024 curriculum catalogs."
    )
    parser.add_argument("--source-dir", type=Path, required=True)
    parser.add_argument("--output-dir", type=Path, required=True)
    return parser.parse_args()


def main() -> None:
    args = parse_args()
    generate(args.source_dir, args.output_dir)


if __name__ == "__main__":
    main()
