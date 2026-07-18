from __future__ import annotations

from dataclasses import dataclass
import re


MARKER_CHARACTERS = "*#△Δ★"
CANONICAL_MARKERS = {"Δ": "△"}
_TERM_PATTERN = re.compile(r"(?<!\d)([1-8])(?!\d)")


@dataclass(frozen=True, slots=True)
class CourseTitle:
    course_name: str
    english_name: str | None
    markers: tuple[str, ...]


@dataclass(frozen=True, slots=True)
class CourseTerms:
    terms: tuple[int, ...]
    note: str | None


def compact_text(value: str) -> str:
    return " ".join(value.replace("\u3000", " ").split())


def parse_course_title(value: str) -> CourseTitle:
    lines = [compact_text(line) for line in value.splitlines()]
    nonempty_lines = [line for line in lines if line]
    primary_line = nonempty_lines[0] if nonempty_lines else ""
    markers = tuple(
        CANONICAL_MARKERS.get(marker, marker)
        for marker in primary_line
        if marker in MARKER_CHARACTERS
    )
    course_name = compact_text(primary_line.translate(str.maketrans("", "", MARKER_CHARACTERS)))
    english_name = next(
        (line for line in nonempty_lines[1:] if re.search(r"[A-Za-z]", line)), None
    )
    return CourseTitle(
        course_name=course_name,
        english_name=english_name,
        markers=markers,
    )


def parse_course_terms(value: str) -> CourseTerms:
    normalized = compact_text(value)
    if normalized in {str(term) for term in range(1, 9)}:
        return CourseTerms(terms=(int(normalized),), note=None)
    terms = tuple(dict.fromkeys(int(match.group(1)) for match in _TERM_PATTERN.finditer(normalized)))
    return CourseTerms(terms=terms, note=normalized or None)
