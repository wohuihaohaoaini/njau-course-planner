import importlib.util
from hashlib import sha256
import json
from pathlib import Path
import shutil

import pytest
from sqlalchemy import func, select

from app.db.models import CourseOfferingRow
from app.db.session import SessionFactory
from app.services.public_offering_catalog import normalize_campus
from app.services.seed_offerings import load_offering_manifest, seed_public_offerings


ROOT = Path(__file__).parents[4]
CATALOG = ROOT / "data/offerings/2025-2026-1"
SOURCE_DIR = Path("C:/Users/wohuihaohaoaini/Desktop/网站使用资料")


def _importer_module():
    path = ROOT / "scripts/import_public_catalog.py"
    spec = importlib.util.spec_from_file_location("import_public_catalog", path)
    assert spec is not None and spec.loader is not None
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


def _catalog_copy(tmp_path: Path) -> Path:
    target = tmp_path / "data/offerings/2025-2026-1"
    shutil.copytree(CATALOG, target)
    return target


def _write_json(path: Path, payload: object) -> None:
    path.write_text(json.dumps(payload, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")


def _refresh_record_digest(catalog: Path, slug: str) -> None:
    manifest_path = catalog / "manifest.json"
    manifest = json.loads(manifest_path.read_text(encoding="utf-8"))
    record_file = manifest["sources"][slug]["record_file"]
    manifest["sources"][slug]["record_sha256"] = sha256(
        (catalog / record_file).read_bytes()
    ).hexdigest()
    _write_json(manifest_path, manifest)


@pytest.mark.parametrize(
    "mutate",
    [
        lambda manifest: manifest["profiles"].__setitem__("PROFESSOR_OPEN_RESEARCH", 140),
        lambda manifest: manifest.__setitem__("academic_year", "2026-2027"),
        lambda manifest: manifest.__setitem__("term", 2),
        lambda manifest: manifest["sources"]["professor-open-research"].__setitem__("source_sha256", "0" * 64),
        lambda manifest: manifest["sources"]["cultural-quality"].__setitem__(
            "campus_distribution", {"WEIGANG": 89}
        ),
        lambda manifest: manifest["sources"]["professor-open-research"].__setitem__(
            "warnings", []
        ),
    ],
)
def test_load_manifest_rejects_publication_invariant_mutations(tmp_path: Path, mutate) -> None:
    catalog = _catalog_copy(tmp_path)
    manifest_path = catalog / "manifest.json"
    manifest = json.loads(manifest_path.read_text(encoding="utf-8"))
    mutate(manifest)
    _write_json(manifest_path, manifest)

    with pytest.raises(ValueError):
        load_offering_manifest(catalog)


@pytest.mark.parametrize(
    "field,value",
    [
        ("academic_year", "2026-2027"),
        ("term", 2),
        ("source_sha256", "0" * 64),
        ("campus", "BINJIANG"),
    ],
)
def test_seed_rejects_mixed_records_before_database_writes(
    tmp_path: Path, field: str, value: object
) -> None:
    root = tmp_path
    catalog = _catalog_copy(root)
    records_path = catalog / "cultural-quality.json"
    records = json.loads(records_path.read_text(encoding="utf-8"))
    records[0][field] = value
    _write_json(records_path, records)

    with SessionFactory() as session:
        before = session.scalar(select(func.count()).select_from(CourseOfferingRow))
        with pytest.raises(ValueError):
            seed_public_offerings(session, root)
        after = session.scalar(select(func.count()).select_from(CourseOfferingRow))

    assert after == before


@pytest.mark.parametrize(("field", "value"), [("credits", "9.9"), ("category", "edited")])
def test_seed_rejects_record_content_digest_mismatch_before_json_publication(
    tmp_path: Path, field: str, value: object
) -> None:
    root = tmp_path
    catalog = _catalog_copy(root)
    records_path = catalog / "cultural-quality.json"
    records = json.loads(records_path.read_text(encoding="utf-8"))
    records[0][field] = value
    _write_json(records_path, records)

    with SessionFactory() as session:
        before = session.scalar(select(func.count()).select_from(CourseOfferingRow))
        with pytest.raises(ValueError, match="Record SHA-256"):
            seed_public_offerings(session, root)
        after = session.scalar(select(func.count()).select_from(CourseOfferingRow))

    assert after == before


@pytest.mark.parametrize("record_file", ["../cultural-quality.json", "alternate.json", "C:/outside.json"])
def test_load_manifest_rejects_unsafe_or_unexpected_record_file(
    tmp_path: Path, record_file: str
) -> None:
    catalog = _catalog_copy(tmp_path)
    manifest_path = catalog / "manifest.json"
    manifest = json.loads(manifest_path.read_text(encoding="utf-8"))
    manifest["sources"]["cultural-quality"]["record_file"] = record_file
    _write_json(manifest_path, manifest)

    with pytest.raises(ValueError, match="record file"):
        load_offering_manifest(catalog)


def test_seed_rejects_duplicate_and_cross_source_colliding_offering_ids(tmp_path: Path) -> None:
    root = tmp_path
    catalog = _catalog_copy(root)
    professor_path = catalog / "professor-open-research.json"
    professor = json.loads(professor_path.read_text(encoding="utf-8"))
    professor[1]["offering_id"] = professor[0]["offering_id"]
    _write_json(professor_path, professor)
    _refresh_record_digest(catalog, "professor-open-research")

    with SessionFactory() as session:
        before = session.scalar(select(func.count()).select_from(CourseOfferingRow))
        with pytest.raises(ValueError, match="offering_id"):
            seed_public_offerings(session, root)
        after = session.scalar(select(func.count()).select_from(CourseOfferingRow))

    assert after == before


def test_importer_rejects_fixed_source_specs_for_other_term(tmp_path: Path) -> None:
    importer = _importer_module()

    with pytest.raises(ValueError, match="2025-2026 term 1"):
        importer.import_catalog(SOURCE_DIR, "2025-2026", 2, tmp_path / "offerings")


def test_importer_does_not_publish_partial_output_when_a_source_fails(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    importer = _importer_module()
    output = tmp_path / "offerings"
    output.mkdir()
    originals = {
        "professor-open-research.json": b"old professor\n",
        "cultural-quality.json": b"old cultural\n",
        "other-major-recommended.json": b"old other\n",
        "manifest.json": b"old manifest\n",
    }
    for name, content in originals.items():
        (output / name).write_bytes(content)

    original = importer._records_for_source
    calls = 0

    def fail_on_second_source(*args, **kwargs):
        nonlocal calls
        calls += 1
        if calls == 2:
            raise ValueError("second source failed")
        return original(*args, **kwargs)

    monkeypatch.setattr(importer, "_records_for_source", fail_on_second_source)

    with pytest.raises(ValueError, match="second source failed"):
        importer.import_catalog(SOURCE_DIR, "2025-2026", 1, output)

    assert {path.name: path.read_bytes() for path in output.iterdir()} == originals
    assert not list(output.glob("*.tmp"))


@pytest.mark.parametrize("failure_at", [1, 2])
def test_importer_restores_original_catalog_when_directory_publish_fails(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch, failure_at: int
) -> None:
    importer = _importer_module()
    output = tmp_path / "offerings"
    shutil.copytree(CATALOG, output)
    for path in output.iterdir():
        path.write_bytes(f"original {path.name}\n".encode("utf-8"))
    originals = {path.name: path.read_bytes() for path in output.iterdir()}
    original_replace = importer.os.replace
    calls = 0

    def fail_on_publish_transition(source, destination):
        nonlocal calls
        calls += 1
        if calls == failure_at:
            raise OSError("injected publication failure")
        return original_replace(source, destination)

    monkeypatch.setattr(importer.os, "replace", fail_on_publish_transition)

    with pytest.raises(OSError, match="injected publication failure"):
        importer.import_catalog(SOURCE_DIR, "2025-2026", 1, output)

    assert output.is_dir()
    assert {path.name: path.read_bytes() for path in output.iterdir()} == originals
    assert not list(tmp_path.glob(".offerings.*"))


def test_seed_deletes_only_obsolete_active_scope_rows() -> None:
    desired_id: str
    with SessionFactory() as session:
        seed_public_offerings(session, ROOT)
        desired = session.scalar(
            select(CourseOfferingRow).where(
                CourseOfferingRow.profile == "CULTURAL_QUALITY_ELECTIVE"
            )
        )
        assert desired is not None
        desired_id = desired.offering_id
        session.add(
            CourseOfferingRow(
                offering_id="obsolete-cultural-offering",
                academic_year=desired.academic_year,
                term=desired.term,
                profile=desired.profile,
                course_code=None,
                course_name="Obsolete cultural offering",
                section_number=None,
                credits=None,
                teacher=None,
                campus=desired.campus,
                category=None,
                source_document=desired.source_document,
                source_version=desired.source_version,
                source_sha256="a" * 64,
                source_row_number=9999,
                publication_status="PUBLISHED",
            )
        )
        session.commit()

    with SessionFactory() as session:
        seed_public_offerings(session, ROOT)
        assert session.get(CourseOfferingRow, desired_id) is not None
        assert session.get(CourseOfferingRow, "obsolete-cultural-offering") is None


def test_normalize_campus_uses_the_shared_catalog_function() -> None:
    assert normalize_campus("滨江校区").value == "BINJIANG"
