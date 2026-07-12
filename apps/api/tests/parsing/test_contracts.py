from decimal import Decimal

import pytest
from pydantic import ValidationError

from app.parsing.contracts import (
    CandidateConfidence,
    CreditValue,
    DocumentFormat,
    DocumentKind,
    DocumentParseResult,
    OfferingProfile,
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


def test_course_candidate_exposes_curriculum_metadata() -> None:
    candidate = ParsedCourseCandidate.model_validate(
        {
            **valid_course_payload(),
            "english_name": "Calculus",
            "terms": [1, 2],
            "term_note": "First and second semesters",
            "category": "Mathematics",
            "markers": ["*", "#", "△", "★"],
        }
    )

    assert candidate.english_name == "Calculus"
    assert candidate.terms == [1, 2]
    assert candidate.term_note == "First and second semesters"
    assert candidate.category == "Mathematics"
    assert candidate.markers == ["*", "#", "△", "★"]


@pytest.mark.parametrize("terms", [[0], [9], ["1"]])
def test_course_candidate_rejects_invalid_curriculum_terms(terms: list[object]) -> None:
    with pytest.raises(ValidationError):
        ParsedCourseCandidate.model_validate({**valid_course_payload(), "terms": terms})


def test_course_candidate_rejects_duplicate_curriculum_terms() -> None:
    with pytest.raises(ValidationError):
        ParsedCourseCandidate.model_validate(
            {**valid_course_payload(), "terms": [3, 3]}
        )


def test_course_candidate_rejects_unknown_curriculum_marker() -> None:
    with pytest.raises(ValidationError):
        ParsedCourseCandidate.model_validate(
            {**valid_course_payload(), "markers": ["!"]}
        )


def test_course_candidate_rejects_a_term_note_that_only_duplicates_terms() -> None:
    with pytest.raises(ValidationError):
        ParsedCourseCandidate.model_validate(
            {**valid_course_payload(), "terms": [3], "term_note": "3"}
        )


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


@pytest.mark.parametrize("original", ["(2)", "（2）"])
def test_parenthesized_credit_cannot_be_counted(original: str) -> None:
    with pytest.raises(ValidationError):
        CreditValue(value=Decimal("2.0"), counted=True, original=original)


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


@pytest.mark.parametrize("invalid_sha256", ["source row", "a" * 63, "g" * 64])
def test_source_evidence_rejects_non_sha256_original_text(
    invalid_sha256: str,
) -> None:
    with pytest.raises(ValidationError):
        SourceEvidence.model_validate(
            {
                **valid_source_evidence().model_dump(),
                "original_text_sha256": invalid_sha256,
            }
        )


@pytest.mark.parametrize(
    "related_row_numbers",
    [
        [0],
        [2, 2],
        [2],
    ],
)
def test_source_evidence_rejects_invalid_related_rows(
    related_row_numbers: list[int],
) -> None:
    with pytest.raises(ValidationError):
        SourceEvidence.model_validate(
            {
                **valid_source_evidence().model_dump(),
                "related_row_numbers": related_row_numbers,
            }
        )


def test_source_evidence_preserves_related_continuation_rows() -> None:
    evidence = SourceEvidence.model_validate(
        {
            **valid_source_evidence().model_dump(),
            "related_row_numbers": [3, 4],
        }
    )

    assert evidence.related_row_numbers == [3, 4]


@pytest.mark.parametrize("invalid_sha256", ["source document", "b" * 65, "z" * 64])
def test_parse_result_rejects_non_sha256_source(invalid_sha256: str) -> None:
    with pytest.raises(ValidationError):
        DocumentParseResult(
            detected_kind=DocumentKind.CURRICULUM,
            detected_format=DocumentFormat.DOCX,
            source_sha256=invalid_sha256,
        )


def test_sha256_contract_fields_reject_whitespace_padded_digests() -> None:
    with pytest.raises(ValidationError):
        SourceEvidence.model_validate(
            {
                **valid_source_evidence().model_dump(),
                "original_text_sha256": f" {'a' * 64}",
            }
        )

    with pytest.raises(ValidationError):
        DocumentParseResult(
            detected_kind=DocumentKind.CURRICULUM,
            detected_format=DocumentFormat.DOCX,
            source_sha256=f"{'b' * 64} ",
        )


def test_course_candidate_includes_progress_by_default() -> None:
    candidate = ParsedCourseCandidate.model_validate(valid_course_payload())

    assert candidate.included_in_progress is True


def test_course_candidate_allows_explicit_progress_exclusion() -> None:
    candidate = ParsedCourseCandidate.model_validate(
        {
            **valid_course_payload(),
            "included_in_progress": False,
        }
    )

    assert candidate.included_in_progress is False


def test_course_candidate_rejects_non_boolean_progress_inclusion() -> None:
    with pytest.raises(ValidationError):
        ParsedCourseCandidate.model_validate(
            {
                **valid_course_payload(),
                "included_in_progress": 0,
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
                profile=OfferingProfile.GENERAL_EDUCATION_CORE,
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
                required_course_count=1,
                confidence=CandidateConfidence.HIGH,
                evidence=evidence,
            )
        ],
        warnings=[ParseWarning(code="MISSING_CODE", message="Course code missing", evidence=evidence)],
    )

    assert result.detected_kind is DocumentKind.CURRICULUM
    assert result.detected_format is DocumentFormat.DOCX
    assert result.course_candidates[0].credit.value == Decimal("2.0")


def test_offering_candidate_preserves_public_listing_metadata() -> None:
    evidence = valid_source_evidence().model_copy(
        update={"sheet_name": "Offerings", "row_number": 12}
    )

    candidate = ParsedOfferingCandidate(
        profile=OfferingProfile.GENERAL_EDUCATION_CORE,
        course_code="BIOL1001C",
        course_name="Life Sciences Overview",
        section_number="2",
        credit=CreditValue(value=Decimal("2"), counted=True, original="2"),
        teacher="Teacher A",
        campus="West Campus",
        category="Scientific Exploration",
        confidence=CandidateConfidence.HIGH,
        evidence=evidence,
    )

    assert candidate.profile is OfferingProfile.GENERAL_EDUCATION_CORE
    assert candidate.section_number == "2"
    assert candidate.teacher == "Teacher A"
    assert candidate.campus == "West Campus"
    assert candidate.category == "Scientific Exploration"


def test_offering_candidate_rejects_unknown_profile() -> None:
    with pytest.raises(ValidationError):
        ParsedOfferingCandidate(
            profile="UNLISTED",
            course_code="BIOL1001C",
            course_name="Life Sciences Overview",
            section_number=None,
            credit=None,
            teacher=None,
            campus=None,
            category=None,
            confidence=CandidateConfidence.HIGH,
            evidence=valid_source_evidence(),
        )
