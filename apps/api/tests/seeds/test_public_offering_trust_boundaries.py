import importlib.util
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


def test_seed_rejects_duplicate_and_cross_source_colliding_offering_ids(tmp_path: Path) -> None:
    root = tmp_path
    catalog = _catalog_copy(root)
    professor_path = catalog / "professor-open-research.json"
    cultural_path = catalog / "cultural-quality.json"
    professor = json.loads(professor_path.read_text(encoding="utf-8"))
    cultural = json.loads(cultural_path.read_text(encoding="utf-8"))
    professor[1]["offering_id"] = professor[0]["offering_id"]
    cultural[0]["offering_id"] = professor[0]["offering_id"]
    _write_json(professor_path, professor)
    _write_json(cultural_path, cultural)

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


def test_normalize_campus_uses_the_shared_catalog_function() -> None:
    assert normalize_campus("滨江校区").value == "BINJIANG"
