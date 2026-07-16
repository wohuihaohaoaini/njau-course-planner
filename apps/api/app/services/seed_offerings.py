from __future__ import annotations

from dataclasses import dataclass
import json
from pathlib import Path

from sqlalchemy import delete
from sqlalchemy.dialects.postgresql import insert as pg_insert
from sqlalchemy.orm import Session

from app.db.models import CourseOfferingRow
from app.domain.offerings import CampusCode, PublicOfferingSeed


@dataclass(frozen=True)
class OfferingSource:
    profile: str
    source_version: str
    seed_path: Path


@dataclass(frozen=True)
class OfferingManifest:
    sources: tuple[OfferingSource, ...]

    @property
    def seed_paths(self) -> tuple[Path, ...]:
        return tuple(source.seed_path for source in self.sources)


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


def load_offering_manifest(path: Path) -> OfferingManifest:
    manifest = json.loads((path / "manifest.json").read_text(encoding="utf-8"))
    sources = tuple(
        OfferingSource(
            profile=source["profile"],
            source_version=source["source_version"],
            seed_path=path / source["record_file"],
        )
        for _, source in sorted(manifest["sources"].items())
    )
    return OfferingManifest(sources=sources)


def _upsert(session: Session, offering: PublicOfferingSeed) -> None:
    values = offering.model_dump(mode="python")
    statement = pg_insert(CourseOfferingRow).values(**values)
    session.execute(
        statement.on_conflict_do_update(
            index_elements=[CourseOfferingRow.offering_id],
            set_={key: statement.excluded[key] for key in values if key != "offering_id"},
        )
    )


def _seed_source(session: Session, source: OfferingSource) -> None:
    offerings = [
        PublicOfferingSeed.model_validate(record)
        for record in json.loads(source.seed_path.read_text(encoding="utf-8"))
    ]
    if not offerings:
        raise ValueError(f"Public offering seed is empty: {source.seed_path}")
    profiles = {offering.profile.value for offering in offerings}
    if profiles != {source.profile}:
        raise ValueError(f"Public offering profile mismatch in {source.seed_path}")
    versions = {offering.source_version for offering in offerings}
    if versions != {source.source_version}:
        raise ValueError(f"Public offering source version mismatch in {source.seed_path}")

    for offering in offerings:
        _upsert(session, offering)

    first = offerings[0]
    desired_ids = {offering.offering_id for offering in offerings}
    session.execute(
        delete(CourseOfferingRow).where(
            CourseOfferingRow.academic_year == first.academic_year,
            CourseOfferingRow.term == first.term,
            CourseOfferingRow.profile == source.profile,
            CourseOfferingRow.source_version == source.source_version,
            CourseOfferingRow.offering_id.not_in(desired_ids),
        )
    )


def seed_public_offerings(session: Session, root: Path) -> None:
    manifests = sorted((root / "data/offerings").glob("*/manifest.json"))
    for manifest_path in manifests:
        manifest = load_offering_manifest(manifest_path.parent)
        for source in manifest.sources:
            with session.begin_nested():
                _seed_source(session, source)
    session.commit()
