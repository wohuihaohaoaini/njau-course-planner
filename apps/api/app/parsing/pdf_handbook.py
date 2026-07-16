from __future__ import annotations

from decimal import Decimal
from hashlib import sha256
from io import BytesIO
import re

from pypdf import PdfReader

from app.parsing.contracts import (
    CandidateConfidence,
    CreditValue,
    DocumentFormat,
    DocumentKind,
    DocumentParseResult,
    ParseWarning,
    ParsedRequirementCandidate,
    SourceEvidence,
)
from app.parsing.file_validation import ValidatedDocument
from app.parsing.text import compact_text


_RULES: tuple[tuple[str, int, Decimal], ...] = (
    ("\u6587\u5b66\u827a\u672f", 2, Decimal("2")),
    ("\u5386\u53f2\u7814\u7a76", 1, Decimal("2")),
    ("\u5916\u56fd\u6587\u5316", 1, Decimal("1")),
    ("\u54f2\u5b66\u65b9\u6cd5", 2, Decimal("2")),
    ("\u793e\u4f1a\u5206\u6790", 1, Decimal("1")),
    ("\u79d1\u5b66\u63a2\u7d22", 1, Decimal("2")),
)
_TOTAL_CREDITS = Decimal("10")
_TOTAL_COURSES = 8
_OPTIONAL_SPACE = r" ?"
_COURSE_UNIT = r"\u95e8\u8bfe(?:\u7a0b)?"


def _category_pattern(name: str) -> str:
    return rf"{re.escape(name[:2])}{_OPTIONAL_SPACE}{re.escape(name[2:])}"


def _rule_pattern(name: str, course_count: int, credit: Decimal) -> str:
    return (
        rf"{_category_pattern(name)}{_OPTIONAL_SPACE}{course_count}{_OPTIONAL_SPACE}"
        rf"{_COURSE_UNIT}{_OPTIONAL_SPACE}[\uff08(]{_OPTIONAL_SPACE}{credit}"
        rf"{_OPTIONAL_SPACE}\u5b66\u5206{_OPTIONAL_SPACE}[\uff09)]"
    )


_CATEGORY_LIST = rf"{_OPTIONAL_SPACE}\u3001{_OPTIONAL_SPACE}".join(
    _category_pattern(name) for name, _, _ in _RULES
)
_CATEGORY_RULES = rf"{_OPTIONAL_SPACE}\u3001{_OPTIONAL_SPACE}".join(
    _rule_pattern(name, course_count, credit) for name, course_count, credit in _RULES
)
_RULES_FRAGMENT = re.compile(
    rf"\u901a\u8bc6\u6559\u80b2\u6838\u5fc3\u8bfe\u7a0b\u5206\u4e3a\u516d\u7c7b\uff1a{_CATEGORY_LIST}\u3002{_OPTIONAL_SPACE}"
    rf"\u672c\u79d1\u5b66\u751f\u5728\u6821\u5b66\u4e60\u671f\u95f4\u5fc5\u987b\u4fee\u6ee1{_OPTIONAL_SPACE}10{_OPTIONAL_SPACE}\u5b66\u5206"
    rf"\u901a\u8bc6\u6559\u80b2\u6838\u5fc3\u8bfe\u7a0b\uff0c\u4e14\u5728\u6bcf\u4e2a\u7c7b\u522b\u4e2d\u5206\u522b\u9009\u4fee{_OPTIONAL_SPACE}1-2{_OPTIONAL_SPACE}"
    rf"{_COURSE_UNIT}\u3002\u5404\u7c7b\u522b\u4fee\u8bfb\u8981\u6c42\u5206\u522b\u4e3a\uff1a{_CATEGORY_RULES}\u3002{_OPTIONAL_SPACE}"
    rf"\u5b66\u751f\u4e0d\u5f97\u4fee\u8bfb\u4e0e\u4e3b\u4fee\u4e13\u4e1a\u5185\u5bb9\u3001\u6027\u8d28\u76f8\u540c\u6216\u76f8\u8fd1\u7684\u8bfe\u7a0b\u3002{_OPTIONAL_SPACE}"
    rf"\u4e2d\u6587{_OPTIONAL_SPACE}\u5199\u4f5c{_OPTIONAL_SPACE}[\uff08(]{_OPTIONAL_SPACE}\u6587\u5b66{_OPTIONAL_SPACE}\u827a\u672f\u7c7b"
    rf"{_OPTIONAL_SPACE}[\uff09)]{_OPTIONAL_SPACE}\u4e3a\u5168\u6821\u5b66\u751f\u5fc5\u9009\u8bfe\u7a0b[\uff0c\u3002]"
)


def parse_freshman_handbook(document: ValidatedDocument) -> DocumentParseResult:
    if document.format is not DocumentFormat.PDF:
        raise ValueError("parse_freshman_handbook requires a PDF document")

    result = DocumentParseResult(
        detected_kind=DocumentKind.FRESHMAN_HANDBOOK,
        detected_format=DocumentFormat.PDF,
        source_sha256=document.sha256,
    )
    reader = PdfReader(BytesIO(document.content))
    for page_number, page in enumerate(reader.pages, start=1):
        page_text = page.extract_text() or ""
        confirmed_rules = _confirmed_page_rules(page_text)
        if confirmed_rules is None:
            continue
        rules, evidence_fragment = confirmed_rules
        evidence = SourceEvidence(
            file_name=document.safe_name,
            page_number=page_number,
            original_text_sha256=sha256(evidence_fragment.encode("utf-8")).hexdigest(),
        )
        result.requirement_candidates.extend(
            ParsedRequirementCandidate(
                requirement_name=name,
                required_credit=CreditValue(
                    value=credit,
                    counted=True,
                    original=str(credit),
                ),
                required_course_count=course_count,
                mandatory_course_names=["\u4e2d\u6587\u5199\u4f5c"] if name == "\u6587\u5b66\u827a\u672f" else [],
                confidence=CandidateConfidence.HIGH,
                evidence=evidence,
            )
            for name, course_count, credit in rules
        )
        return result

    result.warnings.append(
        ParseWarning(
            code="HANDBOOK_RULES_NOT_CONFIRMED",
            message="Freshman handbook rules do not contain the complete required signature",
        )
    )
    return result


def _confirmed_page_rules(
    page_text: str,
) -> tuple[tuple[tuple[str, int, Decimal], ...], str] | None:
    normalized = compact_text(page_text)
    evidence_match = _RULES_FRAGMENT.search(normalized)
    if evidence_match is None:
        return None

    if sum(course_count for _, course_count, _ in _RULES) != _TOTAL_COURSES:
        return None
    if sum(credit for _, _, credit in _RULES) != _TOTAL_CREDITS:
        return None
    return _RULES, evidence_match.group()
