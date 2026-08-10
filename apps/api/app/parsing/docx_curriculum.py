from __future__ import annotations

from decimal import Decimal, InvalidOperation
from hashlib import sha256
from io import BytesIO
import re
from typing import Iterator

from docx import Document
from docx.oxml.table import CT_Tbl
from docx.oxml.text.paragraph import CT_P
from docx.table import Table
from docx.text.paragraph import Paragraph

from app.parsing.contracts import (
    CandidateConfidence,
    CreditValue,
    DocumentFormat,
    DocumentKind,
    DocumentParseResult,
    ParseWarning,
    ParsedCourseCandidate,
    ParsedRequirementCandidate,
    SourceEvidence,
)
from app.parsing.file_validation import ValidatedDocument
from app.parsing.text import compact_text, parse_course_terms, parse_course_title


_LEVEL_ONE = re.compile(r"^（[一二三四五六七八九十]+）\s*(.+)$")
_LEVEL_TWO = re.compile(r"^\d+\s*[．.]\s*(.+)$")
_LEVEL_THREE = re.compile(r"^（\d+）\s*(.+)$")
_LEVEL_FOUR = re.compile(r"^[①②③④⑤⑥⑦⑧⑨⑩]\s*(.+)$")
_PARENTHESIZED_CREDIT = re.compile(r"^[（(]\s*(\d+(?:\.\d+)?)\s*[）)]$")
_PLAIN_CREDIT = re.compile(r"^\d+(?:\.\d+)?$")
_PRACTICE_KEYWORDS = ("实践", "实习", "毕业")
_REQUIRED_CREDIT_PATTERNS = (
    re.compile(r"(?:须|需).*?修满\s*(\d+(?:\.\d+)?)\s*学分"),
    re.compile(
        r"(?:最低(?:选修|修读)?|至少(?:选修|修读)?)[^\d]{0,12}"
        r"(\d+(?:\.\d+)?)\s*学分"
    ),
)


class CurriculumLoadError(Exception):
    pass


def parse_curriculum_docx(document: ValidatedDocument) -> DocumentParseResult:
    if document.format is not DocumentFormat.DOCX:
        raise ValueError("parse_curriculum_docx requires a DOCX document")

    result = DocumentParseResult(
        detected_kind=DocumentKind.CURRICULUM,
        detected_format=DocumentFormat.DOCX,
        source_sha256=document.sha256,
    )
    sections: dict[int, str] = {}
    table_index = 0
    word_document = _load_document(document.content)

    # Body children retain paragraph/table order, unlike the separate python-docx lists.
    for block in _iter_blocks(word_document):
        if isinstance(block, Paragraph):
            _update_sections(sections, block.text)
            _parse_requirement_paragraph(document, result, block.text, sections)
            continue
        _parse_table(document, result, block, table_index, sections)
        table_index += 1
    return result


def _parse_requirement_paragraph(
    document: ValidatedDocument,
    result: DocumentParseResult,
    paragraph_text: str,
    sections: dict[int, str],
) -> None:
    normalized = compact_text(paragraph_text)
    if not normalized or not sections:
        return
    match = None
    for pattern in _REQUIRED_CREDIT_PATTERNS:
        match = pattern.search(normalized)
        if match is not None:
            break
    if match is None:
        return

    credit_text = match.group(1)
    section_path = list(sections.values())
    result.requirement_candidates.append(
        ParsedRequirementCandidate(
            requirement_name=section_path[-1],
            required_credit=CreditValue(
                value=Decimal(credit_text),
                counted=True,
                original=credit_text,
            ),
            required_course_count=0,
            confidence=CandidateConfidence.HIGH,
            evidence=SourceEvidence(
                file_name=document.safe_name,
                section_path=section_path,
                original_text_sha256=sha256(paragraph_text.encode("utf-8")).hexdigest(),
            ),
        )
    )


def _load_document(content: bytes):
    try:
        return Document(BytesIO(content))
    except (KeyError, ValueError) as error:
        raise CurriculumLoadError from error


def _iter_blocks(document: Document) -> Iterator[Paragraph | Table]:
    for child in document.element.body.iterchildren():
        if isinstance(child, CT_P):
            yield Paragraph(child, document)
        elif isinstance(child, CT_Tbl):
            yield Table(child, document)


def _update_sections(sections: dict[int, str], paragraph_text: str) -> None:
    normalized = compact_text(paragraph_text)
    for level, pattern in (
        (1, _LEVEL_ONE),
        (2, _LEVEL_TWO),
        (3, _LEVEL_THREE),
        (4, _LEVEL_FOUR),
    ):
        match = pattern.match(normalized)
        if match is None:
            continue
        # Replacing a heading clears deeper ancestors before the next table arrives.
        sections[level] = compact_text(match.group(match.lastindex or 1))
        for deeper_level in tuple(sections):
            if deeper_level > level:
                del sections[deeper_level]
        return


def _parse_table(
    document: ValidatedDocument,
    result: DocumentParseResult,
    table: Table,
    table_index: int,
    sections: dict[int, str],
) -> None:
    if not table.rows or len(table.rows[0].cells) not in {4, 5}:
        return
    header = [_normalize_header(cell.text) for cell in table.rows[0].cells]
    positions = _course_positions(header)
    if positions is None:
        return

    for row_number, row in enumerate(table.rows[1:], start=1):
        values = [cell.text for cell in row.cells]
        if not any(compact_text(value) for value in values):
            continue
        evidence = _evidence(document, table_index, row_number, sections, values)
        _parse_course_row(result, evidence, positions, values, sections)


def _course_positions(header: list[str]) -> dict[str, int] | None:
    aliases = {
        "code": {"课程编码", "课程代码", "课程编号"},
        "name": {"课程名称"},
        "credit": {"学分"},
        "term": {"学期"},
        "category": {"课程类别"},
    }
    positions: dict[str, int] = {}
    for key, names in aliases.items():
        match = next(
            (index for index, value in enumerate(header) if value in names), None
        )
        if match is not None:
            positions[key] = match
    if not {"code", "name", "credit", "term"}.issubset(positions):
        return None
    return positions


def _parse_course_row(
    result: DocumentParseResult,
    evidence: SourceEvidence,
    positions: dict[str, int],
    values: list[str],
    sections: dict[int, str],
) -> None:
    title = parse_course_title(_value_at(values, positions["name"]))
    if not title.course_name:
        _warn(result, "MISSING_COURSE_NAME", "Course row has no course name", evidence)
        return

    credit = _parse_credit(_value_at(values, positions["credit"]))
    if credit is None:
        _warn(
            result, "INVALID_CREDIT", "Course row has an unrecognized credit", evidence
        )
        return

    terms = parse_course_terms(_value_at(values, positions["term"]))
    if not terms.terms:
        _warn(result, "MISSING_TERM", "Course row has no recognizable term", evidence)
    elif terms.note is not None:
        _warn(result, "NONSTANDARD_TERM", "Course term requires confirmation", evidence)

    category_position = positions.get("category")
    category: str | None = None
    if category_position is not None:
        category = compact_text(_value_at(values, category_position))
        if not category:
            _warn(result, "MISSING_CATEGORY", "Course row has no category", evidence)
            category = None

    course_code = compact_text(_value_at(values, positions["code"])) or None
    if course_code is None:
        _warn(result, "MISSING_COURSE_CODE", "Course row has no course code", evidence)

    progress_text = " ".join(
        [*evidence.section_path, category or "", title.course_name]
    )
    result.course_candidates.append(
        ParsedCourseCandidate(
            course_code=course_code,
            course_name=title.course_name,
            english_name=title.english_name,
            terms=list(terms.terms),
            term_note=terms.note,
            category=category,
            markers=list(title.markers),
            credit=credit,
            confidence=(
                CandidateConfidence.HIGH
                if course_code is not None and terms.terms
                else CandidateConfidence.MEDIUM
            ),
            evidence=evidence,
            included_in_progress=not any(
                keyword in progress_text for keyword in _PRACTICE_KEYWORDS
            ),
        )
    )


def _parse_credit(value: str) -> CreditValue | None:
    normalized = compact_text(value)
    parenthesized = _PARENTHESIZED_CREDIT.fullmatch(normalized)
    number = parenthesized.group(1) if parenthesized else normalized
    if parenthesized is None and _PLAIN_CREDIT.fullmatch(number) is None:
        return None
    try:
        decimal = Decimal(number)
    except InvalidOperation:
        return None
    return CreditValue(
        value=decimal,
        counted=parenthesized is None,
        original=normalized,
    )


def _evidence(
    document: ValidatedDocument,
    table_index: int,
    row_number: int,
    sections: dict[int, str],
    values: list[str],
) -> SourceEvidence:
    original_text = "\n".join(values)
    return SourceEvidence(
        file_name=document.safe_name,
        table_index=table_index,
        row_number=row_number,
        section_path=list(sections.values()),
        original_text_sha256=sha256(original_text.encode("utf-8")).hexdigest(),
    )


def _normalize_header(value: str) -> str:
    return "".join(compact_text(value).split())


def _value_at(values: list[str], position: int) -> str:
    return values[position] if position < len(values) else ""


def _warn(
    result: DocumentParseResult,
    code: str,
    message: str,
    evidence: SourceEvidence,
) -> None:
    result.warnings.append(ParseWarning(code=code, message=message, evidence=evidence))
