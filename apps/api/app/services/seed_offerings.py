from __future__ import annotations

from collections import Counter
from dataclasses import dataclass
from hashlib import sha256
import json
from pathlib import Path

from sqlalchemy import delete
from sqlalchemy.dialects.postgresql import insert as pg_insert
from sqlalchemy.orm import Session

from app.db.models import CourseOfferingRow
from app.domain.offerings import PublicOfferingSeed
from app.services.public_offering_catalog import (
    CATALOG_SOURCE_VERSION,
    SOURCE_SPEC_BY_SLUG,
    SourceSpec,
    expected_warnings,
    offering_id_from_provenance,
    validate_catalog_target,
)


@dataclass(frozen=True)
class OfferingSource:
    slug: str
    source_document: str
    source_sha256: str
    record_sha256: str
    source_version: str
    profile: str
    valid_count: int
    warnings: tuple[dict[str, object], ...]
    campus_distribution: dict[str, int]
    seed_path: Path


@dataclass(frozen=True)
class OfferingManifest:
    academic_year: str
    term: int
    source_version: str
    profiles: dict[str, int]
    sources: tuple[OfferingSource, ...]

    @property
    def seed_paths(self) -> tuple[Path, ...]:
        return tuple(source.seed_path for source in self.sources)


def _expect(condition: bool, message: str) -> None:
    if not condition:
        raise ValueError(message)


def _expected_distribution(spec: SourceSpec) -> dict[str, int]:
    return {campus.value: count for campus, count in spec.campus_distribution.items()}


def load_offering_manifest(path: Path) -> OfferingManifest:
    payload = json.loads((path / "manifest.json").read_text(encoding="utf-8"))
    academic_year = payload["academic_year"]
    term = payload["term"]
    validate_catalog_target(academic_year, term)
    source_version = payload["source_version"]
    _expect(source_version == CATALOG_SOURCE_VERSION, "Unexpected public offering source version")
    expected_profiles = {
        spec.profile.value: spec.expected_count for spec in SOURCE_SPEC_BY_SLUG.values()
    }
    _expect(payload["profiles"] == expected_profiles, "Public offering profile counts do not match")
    _expect(set(payload["sources"]) == set(SOURCE_SPEC_BY_SLUG), "Public offering sources do not match")

    sources = []
    for slug, source in sorted(payload["sources"].items()):
        spec = SOURCE_SPEC_BY_SLUG[slug]
        record_file = source["record_file"]
        expected_record_file = f"{spec.slug}.json"
        record_path = path / record_file
        _expect(record_file == expected_record_file, f"Unexpected record file for {slug}")
        _expect(not Path(record_file).is_absolute(), f"Unsafe record file for {slug}")
        _expect(record_path.resolve().parent == path.resolve(), f"Unsafe record file for {slug}")
        _expect(source["source_document"] == spec.filename, f"Source document mismatch for {slug}")
        _expect(source["source_sha256"] == spec.source_sha256, f"Source SHA-256 mismatch for {slug}")
        _expect(source["source_version"] == source_version, f"Source version mismatch for {slug}")
        _expect(
            isinstance(source["record_sha256"], str) and len(source["record_sha256"]) == 64,
            f"Record SHA-256 is invalid for {slug}",
        )
        _expect(source["profile"] == spec.profile.value, f"Profile mismatch for {slug}")
        _expect(source["valid_count"] == spec.expected_count, f"Valid count mismatch for {slug}")
        _expect(
            source["campus_distribution"] == _expected_distribution(spec),
            f"Campus distribution mismatch for {slug}",
        )
        _expect(
            tuple(source["warnings"]) == expected_warnings(spec),
            f"Warnings mismatch for {slug}",
        )
        sources.append(
            OfferingSource(
                slug=slug,
                source_document=source["source_document"],
                source_sha256=source["source_sha256"],
                record_sha256=source["record_sha256"],
                source_version=source["source_version"],
                profile=source["profile"],
                valid_count=source["valid_count"],
                warnings=tuple(source["warnings"]),
                campus_distribution=source["campus_distribution"],
                seed_path=path / source["record_file"],
            )
        )
    return OfferingManifest(
        academic_year=academic_year,
        term=term,
        source_version=source_version,
        profiles=payload["profiles"],
        sources=tuple(sources),
    )


def _load_source_records(
    manifest: OfferingManifest, source: OfferingSource
) -> list[PublicOfferingSeed]:
    content = source.seed_path.read_bytes()
    _expect(
        sha256(content).hexdigest() == source.record_sha256,
        f"Record SHA-256 mismatch in {source.seed_path}",
    )
    records = json.loads(content)
    offerings = [PublicOfferingSeed.model_validate(record) for record in records]
    _expect(len(offerings) == source.valid_count, f"Record count mismatch in {source.seed_path}")
    _expect(
        {(offering.academic_year, offering.term) for offering in offerings}
        == {(manifest.academic_year, manifest.term)},
        f"Academic year or term mismatch in {source.seed_path}",
    )
    _expect(
        {offering.profile.value for offering in offerings} == {source.profile},
        f"Profile mismatch in {source.seed_path}",
    )
    _expect(
        {offering.source_document for offering in offerings} == {source.source_document},
        f"Source document mismatch in {source.seed_path}",
    )
    _expect(
        {offering.source_sha256 for offering in offerings} == {source.source_sha256},
        f"Source SHA-256 mismatch in {source.seed_path}",
    )
    _expect(
        {offering.source_version for offering in offerings} == {source.source_version},
        f"Source version mismatch in {source.seed_path}",
    )
    _expect(
        dict(Counter(offering.campus.value for offering in offerings))
        == source.campus_distribution,
        f"Campus distribution mismatch in {source.seed_path}",
    )
    offering_ids = [offering.offering_id for offering in offerings]
    _expect(len(offering_ids) == len(set(offering_ids)), f"Duplicate offering_id in {source.seed_path}")
    _expect(
        all(offering.offering_id == offering_id_from_provenance(offering) for offering in offerings),
        f"Invalid offering_id provenance in {source.seed_path}",
    )
    return offerings


def _load_manifest_records(manifest: OfferingManifest) -> list[tuple[OfferingSource, list[PublicOfferingSeed]]]:
    loaded = [(source, _load_source_records(manifest, source)) for source in manifest.sources]
    offering_ids = [offering.offering_id for _, offerings in loaded for offering in offerings]
    _expect(len(offering_ids) == len(set(offering_ids)), "Duplicate offering_id across public offering manifest")
    return loaded


def _upsert(session: Session, offering: PublicOfferingSeed) -> None:
    values = offering.model_dump(mode="python")
    statement = pg_insert(CourseOfferingRow).values(**values)
    session.execute(
        statement.on_conflict_do_update(
            index_elements=[CourseOfferingRow.offering_id],
            set_={key: statement.excluded[key] for key in values if key != "offering_id"},
        )
    )


def _seed_source(
    session: Session, source: OfferingSource, offerings: list[PublicOfferingSeed]
) -> None:
    desired_ids = {offering.offering_id for offering in offerings}
    _expect(bool(desired_ids), f"No desired offering IDs in {source.seed_path}")
    for offering in offerings:
        _upsert(session, offering)
    session.execute(
        delete(CourseOfferingRow).where(
            CourseOfferingRow.academic_year == offerings[0].academic_year,
            CourseOfferingRow.term == offerings[0].term,
            CourseOfferingRow.profile == source.profile,
            CourseOfferingRow.source_version == source.source_version,
            CourseOfferingRow.offering_id.not_in(desired_ids),
        )
    )


def seed_public_offerings(session: Session, root: Path) -> None:
    manifests = [load_offering_manifest(path.parent) for path in sorted((root / "data/offerings").glob("*/manifest.json"))]
    loaded = [(manifest, _load_manifest_records(manifest)) for manifest in manifests]
    with session.begin_nested():
        for _, sources in loaded:
            for source, offerings in sources:
                _seed_source(session, source, offerings)
    session.commit()
