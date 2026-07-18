from fastapi.testclient import TestClient
import pytest
from sqlalchemy import func, select

from app.db.base import Base
from app.db.session import SessionFactory
from app.main import app


client = TestClient(app)


def public_row_counts() -> dict[str, int]:
    with SessionFactory() as session:
        return {
            table.name: session.scalar(select(func.count()).select_from(table))
            for table in Base.metadata.sorted_tables
        }


def offerings_request(**overrides: str | int) -> dict[str, str | int]:
    return {
        "academic_year": "2025-2026",
        "term": 1,
        "campus": "BINJIANG",
        **overrides,
    }


def test_offerings_returns_only_sorted_public_records_for_requested_campus() -> None:
    before = public_row_counts()

    response = client.get("/api/v1/offerings", params=offerings_request())

    assert response.status_code == 200, response.text
    body = response.json()
    assert body["academic_year"] == "2025-2026"
    assert body["term"] == 1
    assert body["campus"] == "BINJIANG"
    assert body["status"] == "AVAILABLE"
    assert body["source_versions"] == sorted(set(body["source_versions"]))
    assert body["offerings"]
    assert all(
        item["campus"] in {"BINJIANG", "CAMPUS_UNSPECIFIED"}
        for item in body["offerings"]
    )
    assert all(
        set(item)
        == {
            "academic_year",
            "term",
            "profile",
            "course_code",
            "course_name",
            "section_number",
            "credits",
            "teacher",
            "campus",
            "category",
            "source_document",
            "source_version",
        }
        for item in body["offerings"]
    )
    assert all(
        {"offering_id", "source_sha256", "source_row_number"}.isdisjoint(item)
        for item in body["offerings"]
    )
    assert [
        (
            item["profile"],
            item["category"] or "",
            item["course_name"],
            item["section_number"] or "",
        )
        for item in body["offerings"]
    ] == sorted(
        (
            item["profile"],
            item["category"] or "",
            item["course_name"],
            item["section_number"] or "",
        )
        for item in body["offerings"]
    )
    assert public_row_counts() == before


def test_offerings_filters_by_optional_profile() -> None:
    response = client.get(
        "/api/v1/offerings",
        params=offerings_request(profile="PROFESSOR_OPEN_RESEARCH"),
    )

    assert response.status_code == 200, response.text
    assert response.json()["status"] == "AVAILABLE"
    assert {
        item["profile"] for item in response.json()["offerings"]
    } == {"PROFESSOR_OPEN_RESEARCH"}


def test_offerings_returns_available_empty_list_when_filters_match_no_rows() -> None:
    response = client.get(
        "/api/v1/offerings",
        params=offerings_request(profile="GENERAL_EDUCATION_CORE"),
    )

    assert response.status_code == 200, response.text
    assert response.json()["status"] == "AVAILABLE"
    assert response.json()["source_versions"] == []
    assert response.json()["offerings"] == []


def test_offerings_returns_unavailable_when_no_published_term_exists() -> None:
    response = client.get(
        "/api/v1/offerings",
        params=offerings_request(academic_year="2099-2100"),
    )

    assert response.status_code == 200, response.text
    assert response.json()["status"] == "UNAVAILABLE"
    assert response.json()["source_versions"] == []
    assert response.json()["offerings"] == []


@pytest.mark.parametrize(
    "params",
    [
        offerings_request(academic_year="2025/2026"),
        offerings_request(term=3),
        offerings_request(campus="UNKNOWN"),
        offerings_request(profile="UNKNOWN"),
    ],
    ids=["academic-year", "term", "campus", "profile"],
)
def test_offerings_rejects_malformed_filters_without_database_writes(
    params: dict[str, str | int],
) -> None:
    before = public_row_counts()

    response = client.get("/api/v1/offerings", params=params)

    assert response.status_code == 422
    assert public_row_counts() == before
