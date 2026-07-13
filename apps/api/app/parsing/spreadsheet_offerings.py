from __future__ import annotations

from collections.abc import Iterable, Iterator
from decimal import Decimal, InvalidOperation
from hashlib import sha256
from io import BytesIO
from itertools import chain
import json
from numbers import Number
import re
from typing import TypeAlias

from openpyxl import load_workbook
from xlrd import open_workbook

from app.parsing.contracts import (
    CandidateConfidence,
    CreditValue,
    DocumentFormat,
    DocumentKind,
    DocumentParseResult,
    OfferingProfile,
    ParseWarning,
    ParsedOfferingCandidate,
    SourceEvidence,
)
from app.parsing.file_validation import ValidatedDocument
from app.parsing.text import compact_text


SpreadsheetRow: TypeAlias = tuple[object, ...]
SourceRow: TypeAlias = tuple[int, SpreadsheetRow]

_NUMERIC_CREDIT = re.compile(r"^\d+(?:\.\d+)?$")
_HEADER_ALIASES = {
    "course_code": {"\u8bfe\u7a0b\u7f16\u53f7", "\u8bfe\u7a0b\u4ee3\u7801", "\u8bfe\u7a0b\u7f16\u7801", "coursecode"},
    "course_name": {"\u8bfe\u7a0b\u540d\u79f0", "coursename"},
    "section_number": {"\u6559\u5b66\u73ed\u53f7", "\u8bfe\u5e8f\u53f7", "\u8bfe\u53f7", "\u5e8f\u53f7", "sectionnumber"},
    "credit": {"\u5b66\u5206", "credit"},
    "teacher": {"\u6559\u5e08", "\u5f00\u8bfe\u6559\u5e08", "\u6388\u8bfe\u6559\u5e08", "\u4efb\u8bfe\u6559\u5e08", "teacher"},
    "campus": {"\u5f00\u8bfe\u6821\u533a", "\u6821\u533a", "campus"},
    "category": {"\u8bfe\u7a0b\u7c7b\u522b", "\u901a\u8bc6\u6838\u5fc3\u8bfe\u7c7b\u522b", "\u7d20\u8d28\u6392\u8bfe\u7c7b\u522b", "category"},
    "research_audience": {"\u9762\u5411\u4e13\u4e1a\u5e74\u7ea7", "eligiblemajorsandyears"},
    "capacity": {"\u8bfe\u7a0b\u5bb9\u91cf", "\u8bfe\u5bb9\u91cf", "coursecapacity"},
    "planned_hours": {"\u8ba1\u5212\u5b66\u65f6", "plannedhours"},
}


class SpreadsheetLoadError(Exception):
    pass


def parse_public_offerings(document: ValidatedDocument) -> DocumentParseResult:
    if document.format not in {DocumentFormat.XLSX, DocumentFormat.XLS}:
        raise ValueError("parse_public_offerings requires an XLSX or XLS document")

    result = DocumentParseResult(
        detected_kind=DocumentKind.PUBLIC_OFFERINGS,
        detected_format=document.format,
        source_sha256=document.sha256,
    )
    for sheet_name, rows in _workbook_sheets(document):
        _parse_sheet(document, result, sheet_name, rows)
    return result


def _workbook_sheets(document: ValidatedDocument) -> Iterator[tuple[str, Iterable[SpreadsheetRow]]]:
    if document.format is DocumentFormat.XLSX:
        workbook = _load_xlsx_workbook(document.content)
        try:
            for sheet in workbook.worksheets:
                yield sheet.title, (tuple(row) for row in sheet.iter_rows(values_only=True))
        finally:
            workbook.close()
        return

    workbook = open_workbook(file_contents=document.content)
    try:
        for sheet in workbook.sheets():
            yield sheet.name, (tuple(sheet.row_values(index)) for index in range(sheet.nrows))
    finally:
        workbook.release_resources()


def _load_xlsx_workbook(content: bytes):
    try:
        return load_workbook(BytesIO(content), read_only=True, data_only=True)
    except (KeyError, ValueError) as error:
        raise SpreadsheetLoadError from error


def _parse_sheet(
    document: ValidatedDocument,
    result: DocumentParseResult,
    sheet_name: str,
    rows: Iterable[SpreadsheetRow],
) -> None:
    row_iterator = enumerate(rows, start=1)
    inspected_rows: list[tuple[int, SpreadsheetRow]] = []
    header: tuple[int, dict[str, int], OfferingProfile] | None = None

    for _ in range(10):
        try:
            row_number, row = next(row_iterator)
        except StopIteration:
            break
        inspected_rows.append((row_number, row))
        positions = _column_positions(row)
        profiles = _matching_profiles(positions)
        if len(profiles) == 1:
            header = (row_number, positions, profiles[0])
            break
        if len(profiles) > 1:
            _warn_sheet(
                document,
                result,
                sheet_name,
                row_number,
                row,
                "AMBIGUOUS_SHEET_PROFILE",
                "Sheet layout matches multiple public offering profiles",
            )
            return

    if header is None:
        _warn_unrecognized_sheet(document, result, sheet_name, chain(inspected_rows, row_iterator))
        return

    header_row, positions, profile = header
    remaining_rows = (row for row_number, row in inspected_rows if row_number > header_row)
    data_rows = _with_numbers(remaining_rows, header_row + 1, row_iterator)
    if profile is OfferingProfile.PROFESSOR_OPEN_RESEARCH:
        _parse_professor_rows(document, result, sheet_name, data_rows, positions, profile)
        return
    for row_number, row in data_rows:
        if not any(_cell_text(value) for value in row):
            continue
        _parse_offering_row(
            document, result, sheet_name, row_number, row, positions, profile, ((row_number, row),)
        )


def _with_numbers(
    inspected_rows: Iterable[SpreadsheetRow],
    first_row_number: int,
    row_iterator: Iterator[tuple[int, SpreadsheetRow]],
) -> Iterator[tuple[int, SpreadsheetRow]]:
    for offset, row in enumerate(inspected_rows):
        yield first_row_number + offset, row
    yield from row_iterator


def _parse_professor_rows(
    document: ValidatedDocument,
    result: DocumentParseResult,
    sheet_name: str,
    data_rows: Iterable[tuple[int, SpreadsheetRow]],
    positions: dict[str, int],
    profile: OfferingProfile,
) -> None:
    current: tuple[int, list[object], list[SourceRow]] | None = None
    for row_number, row in data_rows:
        if not any(_cell_text(value) for value in row) or _is_sheet_note(row):
            continue
        if _value_at(row, positions["course_name"]) is not None:
            if current is not None:
                _parse_professor_current(
                    document, result, sheet_name, current, positions, profile
                )
            current = (row_number, list(row), [(row_number, row)])
            continue
        if _is_teacher_continuation(row, positions):
            if current is None:
                _warn_sheet(
                    document,
                    result,
                    sheet_name,
                    row_number,
                    row,
                    "ORPHAN_CONTINUATION",
                    "Teacher continuation has no preceding course row",
                )
                continue
            _merge_teacher_continuation(current[1], row, positions["teacher"])
            current[2].append((row_number, row))
            continue
        if current is not None:
            _parse_professor_current(
                document, result, sheet_name, current, positions, profile
            )
            current = None
        _parse_offering_row(
            document, result, sheet_name, row_number, row, positions, profile, ((row_number, row),)
        )
    if current is not None:
        _parse_professor_current(document, result, sheet_name, current, positions, profile)


def _parse_professor_current(
    document: ValidatedDocument,
    result: DocumentParseResult,
    sheet_name: str,
    current: tuple[int, list[object], list[SourceRow]],
    positions: dict[str, int],
    profile: OfferingProfile,
) -> None:
    _parse_offering_row(
        document,
        result,
        sheet_name,
        current[0],
        tuple(current[1]),
        positions,
        profile,
        tuple(current[2]),
    )


def _is_teacher_continuation(
    row: SpreadsheetRow,
    positions: dict[str, int],
) -> bool:
    teacher_position = positions["teacher"]
    return _value_at(row, teacher_position) is not None and all(
        index == teacher_position or not _cell_text(value)
        for index, value in enumerate(row)
    )


def _merge_teacher_continuation(
    current: list[object],
    continuation: SpreadsheetRow,
    teacher_position: int,
) -> None:
    addition = _value_at(continuation, teacher_position)
    if addition is None:
        return
    existing = _cell_text(current[teacher_position])
    current[teacher_position] = _join_cell_text(existing, addition)


def _join_cell_text(existing: str, addition: str) -> str:
    if not existing or existing.endswith(("\u3001", ",", ";", "/", "(", "\uff08", "-")):
        return f"{existing}{addition}"
    if addition.startswith((",", ";", ")", "\uff09")):
        return f"{existing}{addition}"
    return f"{existing} {addition}"


def _column_positions(row: SpreadsheetRow) -> dict[str, int]:
    header = [_normalize_header(value) for value in row]
    positions: dict[str, int] = {}
    for key, aliases in _HEADER_ALIASES.items():
        indexes = [index for index, value in enumerate(header) if value in aliases]
        if not indexes:
            continue
        if key == "section_number" and "course_code" in positions:
            positions[key] = next(
                (index for index in indexes if index > positions["course_code"]), indexes[0]
            )
        else:
            positions[key] = indexes[0]
    return positions


def _matching_profiles(positions: dict[str, int]) -> list[OfferingProfile]:
    # Profiles are recognized only from distinctive column combinations, not sheet titles.
    required = {"course_code", "course_name"}
    if not required.issubset(positions):
        return []
    profiles: list[OfferingProfile] = []
    if {"section_number", "campus", "category"}.issubset(positions):
        profiles.append(OfferingProfile.GENERAL_EDUCATION_CORE)
    if {"section_number", "category"}.issubset(positions) and "campus" not in positions:
        profiles.append(OfferingProfile.CULTURAL_QUALITY_ELECTIVE)
    if {"research_audience", "capacity", "teacher", "campus"}.issubset(positions):
        profiles.append(OfferingProfile.PROFESSOR_OPEN_RESEARCH)
    if {"section_number", "teacher", "campus", "planned_hours"}.issubset(positions):
        profiles.append(OfferingProfile.OTHER_MAJOR_RECOMMENDED_ELECTIVE)
    return profiles


def _parse_offering_row(
    document: ValidatedDocument,
    result: DocumentParseResult,
    sheet_name: str,
    row_number: int,
    row: SpreadsheetRow,
    positions: dict[str, int],
    profile: OfferingProfile,
    source_rows: tuple[SourceRow, ...],
) -> None:
    if _is_sheet_note(row):
        return
    evidence = _evidence(document, sheet_name, row_number, source_rows)
    course_name = _value_at(row, positions["course_name"])
    if course_name is None:
        result.warnings.append(
            ParseWarning(code="MISSING_COURSE_NAME", message="Course row has no course name", evidence=evidence)
        )
        return

    course_code = _value_at(row, positions["course_code"])
    if course_code is None:
        result.warnings.append(
            ParseWarning(code="MISSING_COURSE_CODE", message="Course row has no course code", evidence=evidence)
        )
    result.offering_candidates.append(
        ParsedOfferingCandidate(
            profile=profile,
            course_code=course_code,
            course_name=course_name,
            section_number=_optional_value(row, positions, "section_number"),
            credit=_credit(_optional_value(row, positions, "credit")),
            teacher=_optional_value(row, positions, "teacher"),
            campus=_optional_value(row, positions, "campus"),
            category=_optional_value(row, positions, "category"),
            confidence=(
                CandidateConfidence.HIGH if course_code is not None else CandidateConfidence.MEDIUM
            ),
            evidence=evidence,
        )
    )


def _warn_unrecognized_sheet(
    document: ValidatedDocument,
    result: DocumentParseResult,
    sheet_name: str,
    rows: Iterable[SourceRow],
) -> None:
    nonempty_row = next((entry for entry in rows if any(_cell_text(value) for value in entry[1])), None)
    if nonempty_row is None:
        return
    row_number, row = nonempty_row
    _warn_sheet(
        document,
        result,
        sheet_name,
        row_number,
        row,
        "UNRECOGNIZED_SHEET",
        "Sheet layout does not match a public offering profile",
    )


def _warn_sheet(
    document: ValidatedDocument,
    result: DocumentParseResult,
    sheet_name: str,
    row_number: int,
    row: SpreadsheetRow,
    code: str,
    message: str,
) -> None:
    result.warnings.append(
        ParseWarning(
            code=code,
            message=message,
            evidence=_evidence(document, sheet_name, row_number, ((row_number, row),)),
        )
    )


def _is_sheet_note(row: SpreadsheetRow) -> bool:
    first_value = _cell_text(row[0]) if row else ""
    normalized = first_value.lower()
    return normalized.startswith(("\u63d0\u9192", "reminder", "note:"))


def _credit(value: str | None) -> CreditValue | None:
    if value is None or _NUMERIC_CREDIT.fullmatch(value) is None:
        return None
    try:
        decimal = Decimal(value)
    except InvalidOperation:
        return None
    return CreditValue(value=decimal, counted=True, original=value)


def _evidence(
    document: ValidatedDocument,
    sheet_name: str,
    row_number: int,
    source_rows: tuple[SourceRow, ...],
) -> SourceEvidence:
    raw_row = json.dumps(
        tuple(row for _, row in source_rows),
        ensure_ascii=False,
        default=str,
        separators=(",", ":"),
    )
    return SourceEvidence(
        file_name=document.safe_name,
        row_number=row_number,
        sheet_name=sheet_name,
        related_row_numbers=[number for number, _ in source_rows if number != row_number],
        original_text_sha256=sha256(raw_row.encode("utf-8")).hexdigest(),
    )


def _normalize_header(value: object) -> str:
    return "".join(compact_text(_cell_text(value)).lower().split())


def _optional_value(row: SpreadsheetRow, positions: dict[str, int], key: str) -> str | None:
    position = positions.get(key)
    return _value_at(row, position) if position is not None else None


def _value_at(row: SpreadsheetRow, position: int) -> str | None:
    value = _cell_text(row[position]) if position < len(row) else ""
    return value or None


def _cell_text(value: object) -> str:
    if value is None:
        return ""
    if isinstance(value, bool):
        return str(value)
    if isinstance(value, Number):
        try:
            decimal = Decimal(str(value))
        except InvalidOperation:
            return compact_text(str(value))
        if decimal.is_finite():
            normalized = format(decimal, "f").rstrip("0").rstrip(".")
            return normalized or "0"
    return compact_text(str(value))
