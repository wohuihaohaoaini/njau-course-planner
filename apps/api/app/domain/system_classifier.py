import re
import unicodedata
from collections.abc import Collection


GENERAL_EDUCATION_REQUIREMENTS = {
    "文学艺术": "general.literature",
    "历史研究": "general.history",
    "外国文化": "general.foreign",
    "哲学方法": "general.philosophy",
    "社会分析": "general.social",
    "科学探索": "general.science",
}
PROGRAM_REQUIREMENT_SUFFIXES = {
    "文化素质选修课": "cultural-quality",
    "教授开放研究课": "professor-open-research",
    "教授开放研究课程": "professor-open-research",
    "其他专业推荐选修课": "other-major-recommended",
}


def normalize_course_system(value: str) -> str:
    normalized = unicodedata.normalize("NFKC", value)
    return re.sub(r"[\s,，、。:：;；'\"“”‘’·•]+", "", normalized)


def classify_course_system(
    source_system: str | None,
    eligible_requirement_ids: Collection[str],
) -> str | None:
    if not source_system:
        return None

    normalized = normalize_course_system(source_system)
    general_requirement = GENERAL_EDUCATION_REQUIREMENTS.get(normalized)
    if general_requirement in eligible_requirement_ids:
        return general_requirement

    suffix = PROGRAM_REQUIREMENT_SUFFIXES.get(normalized)
    if suffix is None:
        return None
    matches = [
        requirement_id
        for requirement_id in eligible_requirement_ids
        if requirement_id.rsplit(".", 1)[-1] == suffix
    ]
    return matches[0] if len(matches) == 1 else None
