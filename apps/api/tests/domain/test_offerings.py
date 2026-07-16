from decimal import Decimal

import pytest
from pydantic import ValidationError

from app.domain.offerings import (
    CampusCode,
    OfferingAvailability,
    PublicOfferingSeed,
    PublicOfferingSummary,
)
from app.parsing.contracts import OfferingProfile


def valid_offering_payload() -> dict[str, object]:
    return {
        "offering_id": "2025-2026-1:professor:001",
        "academic_year": "2025-2026",
        "term": 1,
        "profile": "PROFESSOR_OPEN_RESEARCH",
        "course_code": "SOIL1001",
        "course_name": "Soil Health Research",
        "section_number": "001",
        "credits": "2.0",
        "teacher": "Public Teacher",
        "campus": "BINJIANG",
        "category": "Research",
        "source_document": "Professor Open Research Offerings",
        "source_sha256": "0" * 64,
        "source_row_number": 2,
    }


def test_public_offering_requires_exact_term_and_public_profile() -> None:
    offering = PublicOfferingSeed.model_validate(valid_offering_payload())

    assert offering.campus is CampusCode.BINJIANG
    assert offering.profile is OfferingProfile.PROFESSOR_OPEN_RESEARCH
    assert offering.credits == Decimal("2.0")


@pytest.mark.parametrize(
    ("field", "value"),
    [
        ("academic_year", "2025/2026"),
        ("term", 3),
        ("source_sha256", "g" * 64),
        ("source_row_number", 0),
    ],
)
def test_public_offering_rejects_invalid_source_version_fields(
    field: str, value: object
) -> None:
    payload = valid_offering_payload()
    payload[field] = value

    with pytest.raises(ValidationError):
        PublicOfferingSeed.model_validate(payload)


def test_public_offering_rejects_student_and_grade_fields() -> None:
    payload = valid_offering_payload()
    payload["grade"] = 90

    with pytest.raises(ValidationError):
        PublicOfferingSeed.model_validate(payload)


def test_public_offering_summary_retains_public_source_provenance() -> None:
    summary = PublicOfferingSummary.model_validate(valid_offering_payload())

    assert summary.source_sha256 == "0" * 64
    assert summary.source_row_number == 2
    assert OfferingAvailability.AVAILABLE.value == "AVAILABLE"
