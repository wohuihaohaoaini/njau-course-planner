from __future__ import annotations

import argparse
from hashlib import sha256
import json
import os
from pathlib import Path
import sys
from uuid import uuid4


ROOT = Path(__file__).resolve().parents[1]
API_ROOT = ROOT / "apps/api"
if str(API_ROOT) not in sys.path:
    sys.path.insert(0, str(API_ROOT))

from app.domain.offerings import PublicOfferingSeed  # noqa: E402
from app.parsing.contracts import DocumentFormat  # noqa: E402
from app.parsing.file_validation import ValidatedDocument  # noqa: E402
from app.parsing.spreadsheet_offerings import parse_public_offerings  # noqa: E402
from app.services.public_offering_catalog import (  # noqa: E402
    CATALOG_SOURCE_VERSION,
    SOURCE_SPECS,
    SourceSpec,
    expected_warnings,
    normalize_campus,
    offering_id_from_provenance,
    validate_catalog_target,
)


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
            offering_id="pending",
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
        )
        for candidate in candidates
    ]
    records = [
        record.model_copy(update={"offering_id": offering_id_from_provenance(record)}).model_dump(mode="json")
        for record in records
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
    validate_catalog_target(academic_year, term)
    source_version = CATALOG_SOURCE_VERSION
    output_dir.mkdir(parents=True, exist_ok=True)
    profiles: dict[str, int] = {}
    sources: dict[str, object] = {}
    payloads: dict[str, str] = {}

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
        if records[0]["source_sha256"] != spec.source_sha256:
            raise ValueError(f"{spec.filename} source SHA-256 does not match")
        distribution = {
            campus.value: sum(record["campus"] == campus.value for record in records)
            for campus in spec.campus_distribution
        }
        if distribution != {campus.value: count for campus, count in spec.campus_distribution.items()}:
            raise ValueError(f"{spec.filename} campus distribution does not match")
        expected_source_warnings = list(expected_warnings(spec))
        if warnings != expected_source_warnings:
            raise ValueError(f"{spec.filename} warnings do not match")
        payloads[f"{spec.slug}.json"] = json.dumps(records, ensure_ascii=False, indent=2) + "\n"
        profiles[spec.profile.value] = len(records)
        sources[spec.slug] = {
            "source_document": spec.filename,
            "source_sha256": records[0]["source_sha256"] if records else None,
            "source_version": source_version,
            "profile": spec.profile.value,
            "record_file": f"{spec.slug}.json",
            "valid_count": len(records),
            "warnings": warnings,
            "campus_distribution": distribution,
        }

    manifest = {
        "academic_year": academic_year,
        "term": term,
        "source_version": source_version,
        "profiles": profiles,
        "sources": sources,
    }
    payloads["manifest.json"] = json.dumps(manifest, ensure_ascii=False, indent=2) + "\n"
    temporary_paths: dict[str, Path] = {}
    try:
        for name, content in payloads.items():
            temporary_path = output_dir / f".{name}.{uuid4().hex}.tmp"
            temporary_path.write_text(content, encoding="utf-8")
            temporary_paths[name] = temporary_path
        for name in [*(f"{spec.slug}.json" for spec in SOURCE_SPECS), "manifest.json"]:
            os.replace(temporary_paths[name], output_dir / name)
    finally:
        for temporary_path in temporary_paths.values():
            temporary_path.unlink(missing_ok=True)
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
