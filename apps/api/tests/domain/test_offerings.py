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
        "source_version": "2025-2026-1",
        "source_sha256": "0" * 64,
        "source_row_number": 2,
        "publication_status": "PUBLISHED",
    }


def test_public_offering_requires_exact_term_and_public_profile() -> None:
    offering = PublicOfferingSeed.model_validate(valid_offering_payload())

    assert offering.campus is CampusCode.BINJIANG
    assert offering.profile is OfferingProfile.PROFESSOR_OPEN_RESEARCH
    assert offering.credits == Decimal("2.0")


def test_public_offering_accepts_unspecified_campus() -> None:
    payload = valid_offering_payload()
    payload["campus"] = "CAMPUS_UNSPECIFIED"

    offering = PublicOfferingSeed.model_validate(payload)

    assert offering.campus is CampusCode.CAMPUS_UNSPECIFIED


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


@pytest.mark.parametrize("field", ["student_id", "grade"])
def test_public_offering_rejects_student_and_grade_fields(field: str) -> None:
    payload = valid_offering_payload()
    payload[field] = "private"

    with pytest.raises(ValidationError) as exc_info:
        PublicOfferingSeed.model_validate(payload)

    assert any(
        error["loc"] == (field,) and error["type"] == "extra_forbidden"
        for error in exc_info.value.errors()
    )


@pytest.mark.parametrize("field", ["source_version", "publication_status"])
def test_public_offering_requires_publication_provenance(field: str) -> None:
    payload = valid_offering_payload()
    payload.pop(field)

    with pytest.raises(ValidationError) as exc_info:
        PublicOfferingSeed.model_validate(payload)

    assert any(
        error["loc"] == (field,) and error["type"] == "missing"
        for error in exc_info.value.errors()
    )


def test_public_offering_only_accepts_published_status() -> None:
    payload = valid_offering_payload()
    payload["publication_status"] = "DRAFT"

    with pytest.raises(ValidationError) as exc_info:
        PublicOfferingSeed.model_validate(payload)

    assert any(
        error["loc"] == ("publication_status",)
        and error["type"] == "literal_error"
        for error in exc_info.value.errors()
    )


def test_public_offering_summary_retains_public_source_provenance() -> None:
    summary = PublicOfferingSummary.model_validate(valid_offering_payload())

    assert summary.source_sha256 == "0" * 64
    assert summary.source_row_number == 2
    assert summary.source_version == "2025-2026-1"
    assert summary.publication_status == "PUBLISHED"
    assert OfferingAvailability.AVAILABLE.value == "AVAILABLE"
