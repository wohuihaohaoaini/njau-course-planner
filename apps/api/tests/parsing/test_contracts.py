from decimal import Decimal

import pytest
from pydantic import ValidationError

from app.parsing.contracts import (
    CandidateConfidence,
    CreditValue,
    DocumentFormat,
    DocumentKind,
    DocumentParseResult,
    ParseWarning,
    ParsedCourseCandidate,
    ParsedOfferingCandidate,
    ParsedRequirementCandidate,
    SourceEvidence,
)


def valid_source_evidence() -> SourceEvidence:
    return SourceEvidence(
        file_name="curriculum.docx",
        table_index=0,
        row_number=2,
        page_number=None,
        sheet_name=None,
        section_path=["Curriculum", "Required"],
        original_text_sha256="a" * 64,
    )


def valid_course_payload() -> dict[str, object]:
    return {
        "course_code": "MATH101",
        "course_name": "Calculus",
        "credit": CreditValue(value=Decimal("2.0"), counted=True, original="2"),
        "confidence": CandidateConfidence.HIGH,
        "evidence": valid_source_evidence(),
    }


def test_parse_contract_rejects_academic_performance_fields() -> None:
    with pytest.raises(ValidationError):
        ParsedCourseCandidate.model_validate(
            {
                **valid_course_payload(),
                "score": 90,
            }
        )


@pytest.mark.parametrize("field", ["grade", "gpa", "rank", "average_score"])
def test_parse_contract_rejects_all_academic_performance_fields(field: str) -> None:
    with pytest.raises(ValidationError):
        ParsedCourseCandidate.model_validate(
            {
                **valid_course_payload(),
                field: 90,
            }
        )


def test_parenthesized_credit_is_decimal_but_not_counted() -> None:
    credit = CreditValue(value=Decimal("2.0"), counted=False, original="(2)")

    assert credit.value == Decimal("2.0")
    assert credit.counted is False


def test_parse_contracts_reject_coercion_and_unexpected_fields() -> None:
    with pytest.raises(ValidationError):
        CreditValue.model_validate(
            {"value": "2.0", "counted": True, "original": "2"}
        )

    with pytest.raises(ValidationError):
        SourceEvidence.model_validate(
            {
                **valid_source_evidence().model_dump(),
                "source_row": "MATH101 Calculus 2",
            }
        )


def test_document_parse_result_contains_only_public_parse_outputs() -> None:
    evidence = valid_source_evidence()
    result = DocumentParseResult(
        detected_kind=DocumentKind.CURRICULUM,
        detected_format=DocumentFormat.DOCX,
        source_sha256="b" * 64,
        course_candidates=[ParsedCourseCandidate.model_validate(valid_course_payload())],
        offering_candidates=[
            ParsedOfferingCandidate(
                course_code="MATH101",
                course_name="Calculus",
                credit=CreditValue(value=Decimal("2.0"), counted=True, original="2"),
                confidence=CandidateConfidence.MEDIUM,
                evidence=evidence,
            )
        ],
        requirement_candidates=[
            ParsedRequirementCandidate(
                requirement_name="Mathematics",
                required_credit=CreditValue(
                    value=Decimal("2.0"), counted=True, original="2"
                ),
                confidence=CandidateConfidence.HIGH,
                evidence=evidence,
            )
        ],
        warnings=[ParseWarning(code="MISSING_CODE", message="Course code missing", evidence=evidence)],
    )

    assert result.detected_kind is DocumentKind.CURRICULUM
    assert result.detected_format is DocumentFormat.DOCX
    assert result.course_candidates[0].credit.value == Decimal("2.0")
