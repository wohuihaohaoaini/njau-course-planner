import json
from collections import Counter
from pathlib import Path

import pytest
from sqlalchemy import delete, select

from app.db.models import CourseOfferingRow
from app.db.session import SessionFactory
from app.domain.offerings import CampusCode
from app.services.public_offering_catalog import normalize_campus
from app.services.seed_offerings import load_offering_manifest, seed_public_offerings
from app.services.seed_rules import seed_public_rules


ROOT = Path(__file__).parents[4]
OFFERINGS_ROOT = ROOT / "data/offerings/2025-2026-1"


@pytest.mark.parametrize(
    ("source", "expected"),
    [
        ("滨江校区", CampusCode.BINJIANG),
        ("卫岗", CampusCode.WEIGANG),
        (None, CampusCode.CAMPUS_UNSPECIFIED),
    ],
)
def test_normalize_campus(source: str | None, expected: CampusCode) -> None:
    assert normalize_campus(source) is expected


def test_checked_in_catalog_has_confirmed_counts_and_professor_warnings() -> None:
    manifest = json.loads((OFFERINGS_ROOT / "manifest.json").read_text(encoding="utf-8"))

    assert manifest["profiles"] == {
        "PROFESSOR_OPEN_RESEARCH": 141,
        "CULTURAL_QUALITY_ELECTIVE": 89,
        "OTHER_MAJOR_RECOMMENDED_ELECTIVE": 824,
    }
    assert [warning["code"] for warning in manifest["sources"]["professor-open-research"]["warnings"]] == [
        "MISSING_COURSE_NAME"
    ] * 6


def test_checked_in_catalog_records_are_valid_and_deterministic() -> None:
    manifest = load_offering_manifest(OFFERINGS_ROOT)
    records = [
        record
        for path in manifest.seed_paths
        for record in json.loads(path.read_text(encoding="utf-8"))
    ]

    assert len(records) == 1054
    assert records == sorted(
        records,
        key=lambda record: (
            record["profile"],
            record["source_row_number"],
            record["offering_id"],
        ),
    )
    assert Counter(record["campus"] for record in records) == {
        "WEIGANG": 496,
        "BINJIANG": 436,
        "PUKOU": 33,
        "CAMPUS_UNSPECIFIED": 89,
    }
    assert {record["publication_status"] for record in records} == {"PUBLISHED"}
    assert {record["source_version"] for record in records} == {"2025-2026-1"}


def test_seed_is_idempotent_and_reconciles_only_current_term_profile() -> None:
    with SessionFactory() as session:
        seed_public_offerings(session, ROOT)
        session.execute(
            delete(CourseOfferingRow).where(
                CourseOfferingRow.offering_id.in_(
                    {
                        "obsolete-current-term",
                        "preserve-other-term",
                        "preserve-other-version",
                    }
                )
            )
        )
        session.commit()
        reference = session.scalar(
            select(CourseOfferingRow).where(
                CourseOfferingRow.academic_year == "2025-2026",
                CourseOfferingRow.term == 1,
                CourseOfferingRow.profile == "PROFESSOR_OPEN_RESEARCH",
            )
        )
        assert reference is not None
        session.add_all(
            [
                CourseOfferingRow(
                    offering_id="obsolete-current-term",
                    academic_year="2025-2026",
                    term=1,
                    profile="PROFESSOR_OPEN_RESEARCH",
                    course_code=None,
                    course_name="Obsolete current offering",
                    section_number=None,
                    credits=None,
                    teacher=None,
                    campus="WEIGANG",
                    category=None,
                    source_document=reference.source_document,
                    source_version=reference.source_version,
                    source_sha256="f" * 64,
                    source_row_number=9999,
                    publication_status="PUBLISHED",
                ),
                CourseOfferingRow(
                    offering_id="preserve-other-term",
                    academic_year="2025-2026",
                    term=2,
                    profile="PROFESSOR_OPEN_RESEARCH",
                    course_code=None,
                    course_name="Other term offering",
                    section_number=None,
                    credits=None,
                    teacher=None,
                    campus="WEIGANG",
                    category=None,
                    source_document=reference.source_document,
                    source_version="obsolete",
                    source_sha256="e" * 64,
                    source_row_number=9998,
                    publication_status="PUBLISHED",
                ),
                CourseOfferingRow(
                    offering_id="preserve-other-version",
                    academic_year="2025-2026",
                    term=1,
                    profile="PROFESSOR_OPEN_RESEARCH",
                    course_code=None,
                    course_name="Other version offering",
                    section_number=None,
                    credits=None,
                    teacher=None,
                    campus="WEIGANG",
                    category=None,
                    source_document=reference.source_document,
                    source_version="older-publication",
                    source_sha256="d" * 64,
                    source_row_number=9997,
                    publication_status="PUBLISHED",
                ),
            ]
        )
        session.commit()

    with SessionFactory() as session:
        seed_public_offerings(session, ROOT)
        assert session.get(CourseOfferingRow, "obsolete-current-term") is None
        assert session.get(CourseOfferingRow, "preserve-other-term") is not None
        assert session.get(CourseOfferingRow, "preserve-other-version") is not None
        before = session.scalars(select(CourseOfferingRow)).all()

    with SessionFactory() as session:
        seed_public_rules(session, ROOT)
        after = session.scalars(select(CourseOfferingRow)).all()

    assert {(row.offering_id, row.source_version) for row in after} == {
        (row.offering_id, row.source_version) for row in before
    }
