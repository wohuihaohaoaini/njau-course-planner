from __future__ import annotations

import argparse
from dataclasses import dataclass
from hashlib import sha256
import json
from pathlib import Path
import sys
from uuid import NAMESPACE_URL, uuid5


ROOT = Path(__file__).resolve().parents[1]
API_ROOT = ROOT / "apps/api"
if str(API_ROOT) not in sys.path:
    sys.path.insert(0, str(API_ROOT))

from app.domain.offerings import CampusCode, PublicOfferingSeed  # noqa: E402
from app.parsing.contracts import DocumentFormat, OfferingProfile  # noqa: E402
from app.parsing.file_validation import ValidatedDocument  # noqa: E402
from app.parsing.spreadsheet_offerings import parse_public_offerings  # noqa: E402
from app.parsing.text import compact_text  # noqa: E402


@dataclass(frozen=True)
class SourceSpec:
    slug: str
    filename: str
    profile: OfferingProfile
    expected_count: int


SOURCE_SPECS = (
    SourceSpec(
        slug="professor-open-research",
        filename="2025-2026学年第一学期“教授开放研究课程”清单（定）.xlsx",
        profile=OfferingProfile.PROFESSOR_OPEN_RESEARCH,
        expected_count=141,
    ),
    SourceSpec(
        slug="cultural-quality",
        filename="2025-2026学年第一学期“文化素质选修课”课程清单（定）.xlsx",
        profile=OfferingProfile.CULTURAL_QUALITY_ELECTIVE,
        expected_count=89,
    ),
    SourceSpec(
        slug="other-major-recommended",
        filename="2025-2026学年第一学期其他专业推荐选修课课程清单.xls",
        profile=OfferingProfile.OTHER_MAJOR_RECOMMENDED_ELECTIVE,
        expected_count=824,
    ),
)


def normalize_campus(source: str | None) -> CampusCode:
    if source is None or not compact_text(source):
        return CampusCode.CAMPUS_UNSPECIFIED

    normalized = compact_text(source).replace(" ", "")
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


def _document(path: Path) -> ValidatedDocument:
    content = path.read_bytes()
    document_format = DocumentFormat.XLSX if path.suffix.lower() == ".xlsx" else DocumentFormat.XLS
    return ValidatedDocument(
        safe_name=path.name,
        format=document_format,
        content_type="",
        sha256=sha256(content).hexdigest(),
        content=content,
    )


def _offering_id(
    academic_year: str,
    term: int,
    candidate: object,
    source_sha256: str,
) -> str:
    evidence = candidate.evidence
    identity = ":".join(
        (
            academic_year,
            str(term),
            candidate.profile.value,
            source_sha256,
            str(evidence.row_number),
            candidate.course_code or "",
            candidate.section_number or "",
            candidate.course_name,
            candidate.teacher or "",
            candidate.campus or "",
        )
    )
    return str(uuid5(NAMESPACE_URL, f"njau-public-offering:{identity}"))


def _records_for_source(
    source_path: Path,
    spec: SourceSpec,
    academic_year: str,
    term: int,
    source_version: str,
) -> tuple[list[dict[str, object]], list[dict[str, object]]]:
    document = _document(source_path)
    result = parse_public_offerings(document)
    candidates = [candidate for candidate in result.offering_candidates if candidate.profile is spec.profile]
    records = [
        PublicOfferingSeed(
            offering_id=_offering_id(academic_year, term, candidate, document.sha256),
            academic_year=academic_year,
            term=term,
            profile=candidate.profile,
            course_code=candidate.course_code,
            course_name=candidate.course_name,
            section_number=candidate.section_number,
            credits=candidate.credit.value if candidate.credit is not None else None,
            teacher=candidate.teacher,
            campus=normalize_campus(candidate.campus),
            category=candidate.category,
            source_document=document.safe_name,
            source_version=source_version,
            source_sha256=document.sha256,
            source_row_number=candidate.evidence.row_number,
            publication_status="PUBLISHED",
        ).model_dump(mode="json")
        for candidate in candidates
    ]
    records.sort(key=lambda record: (record["profile"], record["source_row_number"], record["offering_id"]))
    warnings = [
        {
            "code": warning.code,
            "message": warning.message,
            "source_row_number": warning.evidence.row_number if warning.evidence else None,
        }
        for warning in result.warnings
    ]
    return records, warnings


def import_catalog(
    source_dir: Path,
    academic_year: str,
    term: int,
    output_dir: Path,
) -> dict[str, object]:
    source_version = f"{academic_year}-{term}"
    output_dir.mkdir(parents=True, exist_ok=True)
    profiles: dict[str, int] = {}
    sources: dict[str, object] = {}

    for spec in SOURCE_SPECS:
        source_path = source_dir / spec.filename
        if not source_path.is_file():
            raise FileNotFoundError(f"Required public offering source is missing: {source_path}")
        records, warnings = _records_for_source(
            source_path, spec, academic_year, term, source_version
        )
        if len(records) != spec.expected_count:
            raise ValueError(
                f"{spec.filename} produced {len(records)} valid records; expected {spec.expected_count}"
            )
        (output_dir / f"{spec.slug}.json").write_text(
            json.dumps(records, ensure_ascii=False, indent=2) + "\n", encoding="utf-8"
        )
        profiles[spec.profile.value] = len(records)
        sources[spec.slug] = {
            "source_document": spec.filename,
            "source_sha256": records[0]["source_sha256"] if records else None,
            "source_version": source_version,
            "profile": spec.profile.value,
            "record_file": f"{spec.slug}.json",
            "valid_count": len(records),
            "warnings": warnings,
        }

    manifest = {
        "academic_year": academic_year,
        "term": term,
        "source_version": source_version,
        "profiles": profiles,
        "sources": sources,
    }
    (output_dir / "manifest.json").write_text(
        json.dumps(manifest, ensure_ascii=False, indent=2) + "\n", encoding="utf-8"
    )
    return manifest


def parse_args() -> argparse.Namespace:
    parser = argparse.ArgumentParser()
    parser.add_argument("--source-dir", type=Path, required=True)
    parser.add_argument("--academic-year", required=True)
    parser.add_argument("--term", type=int, choices=(1, 2), required=True)
    parser.add_argument("--output-dir", type=Path, required=True)
    return parser.parse_args()


def main() -> None:
    args = parse_args()
    manifest = import_catalog(args.source_dir, args.academic_year, args.term, args.output_dir)
    print(f"Imported {sum(manifest['profiles'].values())} public offerings")


if __name__ == "__main__":
    main()
