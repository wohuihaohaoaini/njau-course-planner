from __future__ import annotations

import argparse
from hashlib import sha256
import json
import os
from pathlib import Path
import shutil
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


def _canonical_json_bytes(payload: object) -> bytes:
    return (json.dumps(payload, ensure_ascii=False, indent=2) + "\n").encode("utf-8")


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
    profiles: dict[str, int] = {}
    sources: dict[str, object] = {}
    payloads: dict[str, bytes] = {}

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
        record_file = f"{spec.slug}.json"
        record_bytes = _canonical_json_bytes(records)
        payloads[record_file] = record_bytes
        profiles[spec.profile.value] = len(records)
        sources[spec.slug] = {
            "source_document": spec.filename,
            "source_sha256": records[0]["source_sha256"] if records else None,
            "source_version": source_version,
            "profile": spec.profile.value,
            "record_file": record_file,
            "record_sha256": sha256(record_bytes).hexdigest(),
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
    payloads["manifest.json"] = _canonical_json_bytes(manifest)
    output_dir.parent.mkdir(parents=True, exist_ok=True)
    staging_dir = output_dir.parent / f".{output_dir.name}.staging-{uuid4().hex}"
    backup_dir = output_dir.parent / f".{output_dir.name}.backup-{uuid4().hex}"
    output_exists = output_dir.exists()
    if output_exists and not output_dir.is_dir():
        raise ValueError(f"Public offering output path is not a directory: {output_dir}")
    try:
        for name, content in payloads.items():
            staging_dir.mkdir(exist_ok=True)
            (staging_dir / name).write_bytes(content)
        if output_exists:
            os.replace(output_dir, backup_dir)
        os.replace(staging_dir, output_dir)
        if backup_dir.exists():
            shutil.rmtree(backup_dir)
    except BaseException:
        if backup_dir.exists():
            if output_dir.exists():
                os.replace(output_dir, staging_dir)
            os.replace(backup_dir, output_dir)
        raise
    finally:
        if staging_dir.exists():
            shutil.rmtree(staging_dir)
        if backup_dir.exists():
            shutil.rmtree(backup_dir)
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
