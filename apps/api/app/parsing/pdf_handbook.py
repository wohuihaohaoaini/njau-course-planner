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
_TOTAL_CREDIT_SIGNATURE = re.compile(
    r"\u5fc5\u987b\u4fee\u6ee1\s*10\s*\u5b66\u5206\u901a\u8bc6\u6559\u80b2\u6838\u5fc3\u8bfe\u7a0b"
)
_MANDATORY_CHINESE_WRITING = re.compile(
    r"\u4e2d\u6587\u5199\u4f5c\s*[\uff08(]\s*\u6587\u5b66\u827a\u672f\u7c7b\s*[\uff09)]\s*\u4e3a\u5168\u6821\u5b66\u751f\u5fc5\u9009\u8bfe\u7a0b"
)
_EVIDENCE_FRAGMENT = re.compile(
    r"\u901a\u8bc6\u6559\u80b2\u6838\u5fc3\u8bfe\u7a0b\u5206\u4e3a\u516d\u7c7b\uff1a.*?"
    r"\u4e2d\u6587\u5199\u4f5c\s*[\uff08(]\s*\u6587\u5b66\u827a\u672f\u7c7b\s*[\uff09)]\s*\u4e3a\u5168\u6821\u5b66\u751f\u5fc5\u9009\u8bfe\u7a0b"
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
    if _TOTAL_CREDIT_SIGNATURE.search(normalized) is None:
        return None
    if _MANDATORY_CHINESE_WRITING.search(normalized) is None:
        return None
    evidence_match = _EVIDENCE_FRAGMENT.search(normalized)
    if evidence_match is None:
        return None

    parsed_rules: list[tuple[str, int, Decimal]] = []
    for name, expected_count, expected_credit in _RULES:
        name_pattern = r"\s*".join(re.escape(character) for character in name)
        match = re.search(
            rf"{name_pattern}\s*(\d+)\s*\u95e8\u8bfe?(?:\u7a0b)?\s*[\uff08(]\s*(\d+(?:\.\d+)?)\s*\u5b66\u5206\s*[\uff09)]",
            normalized,
        )
        if match is None:
            return None
        course_count = int(match.group(1))
        credit = Decimal(match.group(2))
        if course_count != expected_count or credit != expected_credit:
            return None
        parsed_rules.append((name, course_count, credit))

    if sum(course_count for _, course_count, _ in parsed_rules) != _TOTAL_COURSES:
        return None
    if sum(credit for _, _, credit in parsed_rules) != _TOTAL_CREDITS:
        return None
    return tuple(parsed_rules), evidence_match.group()
