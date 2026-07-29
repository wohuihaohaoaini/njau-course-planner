from pathlib import Path


ROOT = Path(__file__).resolve().parents[4]


def text(path: str) -> str:
    return (ROOT / path).read_text(encoding="utf-8")


def test_production_assets_exist() -> None:
    for path in (
        "deploy/api.Dockerfile",
        "deploy/web.Dockerfile",
        "deploy/Caddyfile",
        "compose.production.yaml",
        ".env.production.example",
        "scripts/deploy-production.sh",
        "docs/deployment/ip-test-deployment.md",
    ):
        assert (ROOT / path).is_file(), path


def test_compose_exposes_only_caddy() -> None:
    compose = text("compose.production.yaml")
    assert "80:80" in compose
    assert "5432:5432" not in compose
    assert "8000:8000" not in compose
    assert "3000:3000" not in compose
    assert "service_completed_successfully" in compose
    assert "restart: unless-stopped" in compose
    assert 'max-size: "10m"' in compose


def test_repository_contains_no_production_secret() -> None:
    example = text(".env.production.example")
    assert "planner_local_only" not in example
    assert "POSTGRES_PASSWORD=" in example
    assert "DEPLOY_HOST" in example
