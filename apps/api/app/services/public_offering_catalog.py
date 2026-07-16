from __future__ import annotations

from dataclasses import dataclass
from uuid import NAMESPACE_URL, uuid5

from app.domain.offerings import CampusCode, PublicOfferingSeed
from app.parsing.contracts import OfferingProfile


CATALOG_ACADEMIC_YEAR = "2025-2026"
CATALOG_TERM = 1
CATALOG_SOURCE_VERSION = "2025-2026-1"


@dataclass(frozen=True)
class SourceSpec:
    slug: str
    filename: str
    source_sha256: str
    profile: OfferingProfile
    expected_count: int
    campus_distribution: dict[CampusCode, int]
    warning_rows: tuple[int, ...] = ()


SOURCE_SPECS = (
    SourceSpec(
        slug="professor-open-research",
        filename="2025-2026学年第一学期“教授开放研究课程”清单（定）.xlsx",
        source_sha256="5a0bb5b366d10531262a4c2d001de112ea3b9487970a9f0b86ec16332daec6b0",
        profile=OfferingProfile.PROFESSOR_OPEN_RESEARCH,
        expected_count=141,
        campus_distribution={
            CampusCode.WEIGANG: 72,
            CampusCode.BINJIANG: 66,
            CampusCode.PUKOU: 3,
        },
        warning_rows=(62, 78, 85, 87, 103, 109),
    ),
    SourceSpec(
        slug="cultural-quality",
        filename="2025-2026学年第一学期“文化素质选修课”课程清单（定）.xlsx",
        source_sha256="c7714fa7e96c5e7d0992058ca6ee05be5e8b87fc270647b155f6e483d4788e15",
        profile=OfferingProfile.CULTURAL_QUALITY_ELECTIVE,
        expected_count=89,
        campus_distribution={CampusCode.CAMPUS_UNSPECIFIED: 89},
    ),
    SourceSpec(
        slug="other-major-recommended",
        filename="2025-2026学年第一学期其他专业推荐选修课课程清单.xls",
        source_sha256="93fcd6c86ccc11d0c13872a0cfc5ab90f06aeba03a4710dd24dfd055d7964235",
        profile=OfferingProfile.OTHER_MAJOR_RECOMMENDED_ELECTIVE,
        expected_count=824,
        campus_distribution={
            CampusCode.WEIGANG: 424,
            CampusCode.BINJIANG: 370,
            CampusCode.PUKOU: 30,
        },
    ),
)
SOURCE_SPEC_BY_SLUG = {spec.slug: spec for spec in SOURCE_SPECS}


def normalize_campus(source: str | None) -> CampusCode:
    if source is None or not source.strip():
        return CampusCode.CAMPUS_UNSPECIFIED
    normalized = "".join(source.split())
    campuses = {
        "卫岗": CampusCode.WEIGANG,
        "卫岗校区": CampusCode.WEIGANG,
        "浦口": CampusCode.PUKOU,
        "浦口校区": CampusCode.PUKOU,
        "滨江": CampusCode.BINJIANG,
        "滨江校区": CampusCode.BINJIANG,
    }
    try:
        return campuses[normalized]
    except KeyError:
        raise ValueError(f"Unsupported campus value: {source!r}") from None


def offering_id_from_provenance(offering: PublicOfferingSeed) -> str:
    identity = ":".join(
        (
            offering.academic_year,
            str(offering.term),
            offering.profile.value,
            offering.source_sha256,
            str(offering.source_row_number),
            offering.course_code or "",
            offering.section_number or "",
            offering.course_name,
            offering.teacher or "",
            offering.campus.value,
        )
    )
    return str(uuid5(NAMESPACE_URL, f"njau-public-offering:{identity}"))


def validate_catalog_target(academic_year: str, term: int) -> None:
    if academic_year != CATALOG_ACADEMIC_YEAR or term != CATALOG_TERM:
        raise ValueError("Public offering source specs only support 2025-2026 term 1")


def expected_warnings(spec: SourceSpec) -> tuple[dict[str, object], ...]:
    return tuple(
        {
            "code": "MISSING_COURSE_NAME",
            "message": "Course row has no course name",
            "source_row_number": row,
        }
        for row in spec.warning_rows
    )
