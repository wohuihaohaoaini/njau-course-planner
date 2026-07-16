from pathlib import Path

from fastapi.testclient import TestClient

from app.core.config import Settings
from app.main import create_app


API_ROOT = Path(__file__).parents[2]


def test_default_cors_origins_are_local_only(monkeypatch) -> None:
    monkeypatch.delenv("NJAU_CORS_ORIGINS", raising=False)

    assert Settings(_env_file=None).cors_origins == [
        "http://localhost:3000",
        "http://127.0.0.1:3200",
    ]


def test_settings_load_the_documented_api_env_file(monkeypatch, tmp_path) -> None:
    monkeypatch.chdir(tmp_path)

    assert Path(Settings.model_config["env_file"]).resolve() == (
        API_ROOT / ".env"
    ).resolve()


def test_configured_production_origin_is_allowed() -> None:
    client = TestClient(
        create_app(Settings(cors_origins=["https://planner.example.edu"]))
    )

    response = client.options(
        "/api/v1/analysis/course-plan",
        headers={
            "origin": "https://planner.example.edu",
            "access-control-request-method": "POST",
        },
    )

    assert response.status_code == 200
    assert response.headers["access-control-allow-origin"] == (
        "https://planner.example.edu"
    )


def test_unconfigured_origin_is_denied() -> None:
    client = TestClient(
        create_app(Settings(cors_origins=["https://planner.example.edu"]))
    )

    response = client.options(
        "/api/v1/analysis/course-plan",
        headers={
            "origin": "https://untrusted.example.edu",
            "access-control-request-method": "POST",
        },
    )

    assert response.status_code == 400
    assert "access-control-allow-origin" not in response.headers


def test_cors_origins_load_from_json_environment(monkeypatch) -> None:
    monkeypatch.setenv(
        "NJAU_CORS_ORIGINS", '["https://planner.example.edu"]'
    )

    assert Settings().cors_origins == ["https://planner.example.edu"]
