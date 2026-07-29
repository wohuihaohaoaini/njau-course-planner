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


def test_api_image_is_locked_and_non_root() -> None:
    dockerfile = text("deploy/api.Dockerfile")
    assert "python:3.12-slim" in dockerfile
    assert "uv sync --frozen --no-dev" in dockerfile
    assert "COPY data /app/data" in dockerfile
    assert "USER app" in dockerfile
    assert '"uvicorn"' in dockerfile
    assert '"app.main:app"' in dockerfile


def test_docker_context_excludes_local_dependencies_and_secrets() -> None:
    dockerignore = text(".dockerignore")
    assert "**/node_modules" in dockerignore
    assert "**/.venv" in dockerignore
    assert "**/.next" in dockerignore
    assert ".git" in dockerignore
    assert ".env.production" in dockerignore


def test_web_image_is_locked_and_non_root() -> None:
    dockerfile = text("deploy/web.Dockerfile")
    assert "node:24-alpine" in dockerfile
    assert "pnpm install --frozen-lockfile" in dockerfile
    assert "ARG NEXT_PUBLIC_API_BASE_URL" in dockerfile
    assert "USER nextjs" in dockerfile
    assert "apps/web/server.js" in dockerfile


def test_caddy_preserves_api_prefix() -> None:
    caddy = text("deploy/Caddyfile")
    assert ":80" in caddy
    assert "handle /api/*" in caddy
    assert "reverse_proxy api:8000" in caddy
    assert "reverse_proxy web:3000" in caddy
    assert "handle_path /api/*" not in caddy


def test_postgres_is_private_and_persistent() -> None:
    compose = text("compose.production.yaml")
    assert "postgres:17-alpine" in compose
    assert "postgres_data:/var/lib/postgresql/data" in compose
    assert "internal: true" in compose


def test_deploy_script_has_required_safety_gates() -> None:
    script = text("scripts/deploy-production.sh")
    assert "set -Eeuo pipefail" in script
    assert "DEPLOY_HOST" in script
    assert "git diff --quiet" in script
    assert "openssl rand -hex 24" in script
    assert "chmod 600 .env.production" in script
    assert "docker compose" in script
    assert "api/v1/programs" in script
    assert "deployed-commit" in script
    assert "reset --hard" not in script


def test_production_web_uses_same_origin_api_routes() -> None:
    example = text(".env.production.example")
    script = text("scripts/deploy-production.sh")

    assert "NEXT_PUBLIC_API_BASE_URL=/" in example
    assert "NEXT_PUBLIC_API_BASE_URL=/" in script
    assert 'grep -Fqx "NEXT_PUBLIC_API_BASE_URL=/"' in script
