from __future__ import annotations

from dataclasses import dataclass
from decimal import Decimal
from hashlib import sha256
import re
import unicodedata

from app.domain.enums import AnalysisGoal, RequirementKind, SelectionMode
from app.parsing.contracts import ParsedCourseCandidate


@dataclass(frozen=True, slots=True)
class PrimarySectionDefinition:
    suffix: str
    name: str
    headings: tuple[str, ...]
    selection_mode: SelectionMode
    included_in_scope: bool
    kind: RequirementKind
    priority: int


@dataclass(frozen=True, slots=True)
class SourceTagDefinition:
    suffix: str
    name: str
    headings: tuple[str, ...]
    included_in_scope: bool = False
    priority: int = 50
    active_goals: tuple[AnalysisGoal, ...] = ()


PUBLIC_REQUIRED = PrimarySectionDefinition(
    suffix="public-required",
    name="公共必修课",
    headings=("公共必修课", "公共必修课程"),
    selection_mode=SelectionMode.AUTO_PRELOADED,
    included_in_scope=True,
    kind=RequirementKind.ORDINARY,
    priority=20,
)
PROFESSIONAL_REQUIRED = PrimarySectionDefinition(
    suffix="professional-required",
    name="专业必修课",
    headings=(
        "专业必修课",
        "专业必修课程",
        "学科基础课",
        "专业基础课",
        "专业核心课",
        "专业核心",
        "学科技术课",
    ),
    selection_mode=SelectionMode.AUTO_PRELOADED,
    included_in_scope=True,
    kind=RequirementKind.ORDINARY,
    priority=10,
)
PROFESSIONAL_ELECTIVE = PrimarySectionDefinition(
    suffix="professional-elective",
    name="专业选修课",
    headings=("专业选修课", "专业选修课程"),
    selection_mode=SelectionMode.SELF_SELECT,
    included_in_scope=True,
    kind=RequirementKind.ORDINARY,
    priority=30,
)
PRACTICE = PrimarySectionDefinition(
    suffix="practice",
    name="集中实践环节（不纳入学生选课建议）",
    headings=("集中实践环节",),
    selection_mode=SelectionMode.ASSIGNED,
    included_in_scope=False,
    kind=RequirementKind.PRACTICE_EXCLUDED,
    priority=90,
)
PRIMARY_DEFINITIONS = (
    PUBLIC_REQUIRED,
    PROFESSIONAL_REQUIRED,
    PROFESSIONAL_ELECTIVE,
    PRACTICE,
)

SOURCE_TAG_DEFINITIONS = (
    SourceTagDefinition(
        suffix="research-track",
        name="学术研究类课程组",
        headings=("学术研究类课程组", "学术研究类选修"),
        included_in_scope=True,
        priority=20,
        active_goals=(AnalysisGoal.RECOMMENDATION_TRACK,),
    ),
    SourceTagDefinition(
        suffix="discipline-foundation",
        name="学科基础课",
        headings=("学科基础课", "学科基础"),
    ),
    SourceTagDefinition(
        suffix="professional-foundation",
        name="专业基础课",
        headings=("专业基础课", "专业基础"),
    ),
    SourceTagDefinition(
        suffix="professional-core",
        name="专业核心课",
        headings=("专业核心课", "专业核心"),
    ),
    SourceTagDefinition(
        suffix="discipline-technology",
        name="学科技术课",
        headings=("学科技术课", "学科技术"),
    ),
    SourceTagDefinition(
        suffix="ideological-political",
        name="思想政治理论类",
        headings=("思想政治理论类",),
    ),
    SourceTagDefinition(
        suffix="military-sports",
        name="军事体育类",
        headings=("军事体育类",),
    ),
    SourceTagDefinition(
        suffix="math-physics-chemistry",
        name="数学、物理、化学",
        headings=("数学、物理、化学",),
    ),
    SourceTagDefinition(
        suffix="english",
        name="英语类",
        headings=("英语类",),
    ),
    SourceTagDefinition(
        suffix="computer",
        name="计算机类",
        headings=("计算机类",),
    ),
    SourceTagDefinition(
        suffix="innovation-foundation",
        name="创新创业基础",
        headings=("创新创业基础",),
    ),
    SourceTagDefinition(
        suffix="quality-development-required",
        name="素质拓展必修课",
        headings=("素质拓展必修课",),
    ),
)

_SECTION_CREDIT_SUFFIX = re.compile(
    r"(?:\d+(?:\.\d+)?|\.\d+)?"
    r"(?:\+\(?\d+(?:\.\d+)?\)?)?学分.*$"
)


def normalize_section(value: str) -> str:
    normalized = unicodedata.normalize("NFKC", value)
    return re.sub(r"\s+", "", normalized)


def _candidate_labels(candidate: ParsedCourseCandidate) -> list[str]:
    labels = list(candidate.evidence.section_path)
    if candidate.category:
        labels.append(candidate.category)
    return labels


def _matches_heading(value: str, headings: tuple[str, ...]) -> bool:
    normalized = normalize_section(value)
    return any(
        normalized.startswith(normalize_section(heading)) for heading in headings
    )


def _has_heading(
    candidate: ParsedCourseCandidate,
    headings: tuple[str, ...],
) -> bool:
    return any(
        _matches_heading(label, headings) for label in _candidate_labels(candidate)
    )


def declared_credit(
    section_path: list[str],
    headings: tuple[str, ...],
) -> Decimal | None:
    for section in section_path:
        normalized = normalize_section(section)
        for heading in headings:
            normalized_heading = normalize_section(heading)
            if not normalized.startswith(normalized_heading):
                continue
            match = re.search(
                r"(?<![\d.])\d+(?:\.\d+)?(?![\d.])",
                normalized[len(normalized_heading) :],
            )
            if match is not None:
                return Decimal(match.group())
    return None


def clean_section_name(section: str) -> str:
    normalized = normalize_section(section)
    normalized = re.sub(r"[（(]注[:：].*?[）)]$", "", normalized)
    normalized = _SECTION_CREDIT_SUFFIX.sub("", normalized)
    return normalized.strip("：:")


def known_tag(values: list[str]) -> SourceTagDefinition | None:
    for definition in SOURCE_TAG_DEFINITIONS:
        if any(_matches_heading(value, definition.headings) for value in values):
            return definition
    return None


def _generic_elective_tag(
    candidate: ParsedCourseCandidate,
) -> SourceTagDefinition | None:
    parent_index = next(
        (
            index
            for index, section in enumerate(candidate.evidence.section_path)
            if _matches_heading(section, PROFESSIONAL_ELECTIVE.headings)
        ),
        None,
    )
    if parent_index is None:
        return None
    child_sections = candidate.evidence.section_path[parent_index + 1 :]
    if not child_sections:
        return None
    name = clean_section_name(child_sections[-1])
    if not name:
        return None
    digest = sha256(normalize_section(name).encode("utf-8")).hexdigest()[:10]
    return SourceTagDefinition(
        suffix=f"source-{digest}",
        name=name,
        headings=(name,),
    )


def tag_for_candidate(
    candidate: ParsedCourseCandidate,
) -> SourceTagDefinition | None:
    return known_tag(_candidate_labels(candidate)) or _generic_elective_tag(candidate)


def primary_for_candidate(
    candidate: ParsedCourseCandidate,
) -> PrimarySectionDefinition:
    if _has_heading(candidate, PRACTICE.headings):
        return PRACTICE
    if _has_heading(candidate, PROFESSIONAL_ELECTIVE.headings):
        return PROFESSIONAL_ELECTIVE
    if _has_heading(candidate, PROFESSIONAL_REQUIRED.headings):
        return PROFESSIONAL_REQUIRED
    return PUBLIC_REQUIRED
