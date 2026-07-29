# Production IP Deployment Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Package and deploy the NJAU course planner as a reproducible Docker Compose application on the operator-selected Ubuntu server, initially exposed over HTTP through its public IP.

**Architecture:** Caddy is the only public container and routes `/api/*` to FastAPI and all other traffic to a Next.js standalone server. FastAPI and PostgreSQL communicate on a private Compose network; a one-shot migration container upgrades the schema and seeds checked-in public curriculum data before the API starts.

**Tech Stack:** Docker Engine, Docker Compose, Caddy 2, Node.js 24, Next.js 16, Python 3.12, uv, FastAPI, Uvicorn, PostgreSQL 17, Alembic, Vitest, pytest.

## Global Constraints

- The real server IP is supplied locally as `DEPLOY_HOST` and is never committed.
- The first public endpoint is `http://DEPLOY_HOST`; domain and HTTPS work are excluded.
- PostgreSQL, FastAPI, and Next.js must not publish host ports.
- Student screenshots and spreadsheets remain browser-local and are not mounted or uploaded.
- No production password, SSH key, or populated `.env.production` file enters Git.
- The server environment file is root-owned with mode `600`.
- Existing server environment files and dirty server checkouts are never overwritten.
- Containers use bounded log rotation and `restart: unless-stopped`.
- Deployment is performed from the isolated `codex/production-ip-deployment` branch.

---

## File Structure

### Files to create

- `apps/api/tests/deployment/test_production_assets.py`: repository-level deployment security and completeness contract.
- `apps/web/src/config/next-config.test.ts`: standalone-output configuration regression test.
- `deploy/api.Dockerfile`: locked, non-root FastAPI runtime image.
- `deploy/web.Dockerfile`: locked, non-root Next.js standalone image.
- `deploy/Caddyfile`: IP-stage HTTP reverse proxy.
- `compose.production.yaml`: production service graph, private networks, health checks, and log limits.
- `.env.production.example`: non-secret configuration template.
- `scripts/deploy-production.sh`: guarded update, environment creation, migration, startup, and health verification.
- `docs/deployment/ip-test-deployment.md`: operator runbook and rollback instructions.

### Files to modify

- `.gitignore`: explicitly exclude `.env.production` and deployment runtime artifacts.
- `apps/web/next.config.ts`: enable standalone output and monorepo tracing root.

### Interfaces

- `compose.production.yaml` consumes `.env.production`, `deploy/Caddyfile`, and both Dockerfiles.
- `deploy/web.Dockerfile` consumes build argument `NEXT_PUBLIC_API_BASE_URL`.
- `api` and `migrate` consume `NJAU_DATABASE_URL` and `NJAU_CORS_ORIGINS`.
- `scripts/deploy-production.sh` consumes positional branch name and environment variable `DEPLOY_HOST`.
- Caddy exposes host TCP 80 and preserves the `/api` path prefix.

---

### Task 1: Lock the Production Asset Contract

**Files:**
- Create: `apps/api/tests/deployment/test_production_assets.py`
- Create: `apps/web/src/config/next-config.test.ts`
- Modify: `.gitignore`
- Modify: `apps/web/next.config.ts`

**Interfaces:**
- Consumes: repository root resolved from the test file.
- Produces: executable assertions for all later deployment assets and Next.js standalone mode.

- [ ] **Step 1: Write the failing repository deployment tests**

Create `apps/api/tests/deployment/test_production_assets.py` using only the
Python standard library:

```python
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
    assert "max-size: \"10m\"" in compose


def test_repository_contains_no_production_secret() -> None:
    example = text(".env.production.example")
    assert "planner_local_only" not in example
    assert "POSTGRES_PASSWORD=" in example
    assert "DEPLOY_HOST" in example
```

- [ ] **Step 2: Run the test and verify the missing assets fail**

Run:

```powershell
apps/api/.venv/Scripts/python.exe -m pytest apps/api/tests/deployment/test_production_assets.py -q
```

Expected: failures naming the missing deployment files.

- [ ] **Step 3: Write the failing standalone-output test**

Create `apps/web/src/config/next-config.test.ts`:

```typescript
import { describe, expect, test } from "vitest";

import nextConfig from "../../next.config";

describe("production Next.js configuration", () => {
  test("builds a standalone monorepo image", () => {
    expect(nextConfig.output).toBe("standalone");
    expect(nextConfig.outputFileTracingRoot).toBeTruthy();
  });
});
```

- [ ] **Step 4: Run the standalone-output test and verify it fails**

Run:

```powershell
corepack pnpm --dir apps/web test -- src/config/next-config.test.ts
```

Expected: failure because `output` is not configured.

- [ ] **Step 5: Enable standalone output**

Replace `apps/web/next.config.ts` with:

```typescript
import path from "node:path";

import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  output: "standalone",
  outputFileTracingRoot: path.join(process.cwd(), "../.."),
};

export default nextConfig;
```

Add these lines to `.gitignore`:

```gitignore
.env.production
deploy/runtime/
```

- [ ] **Step 6: Verify the focused Next.js test passes**

Run:

```powershell
corepack pnpm --dir apps/web test -- src/config/next-config.test.ts
```

Expected: pass.

- [ ] **Step 7: Commit the configuration contract**

```powershell
git add .gitignore apps/web/next.config.ts apps/web/src/config/next-config.test.ts apps/api/tests/deployment/test_production_assets.py
git commit -m "test(deploy): define production asset contract"
```

---

### Task 2: Build the Locked API Image

**Files:**
- Create: `deploy/api.Dockerfile`
- Test: `apps/api/tests/deployment/test_production_assets.py`

**Interfaces:**
- Consumes: `apps/api/pyproject.toml`, `apps/api/uv.lock`, `apps/api`, and `data`.
- Produces: image command serving FastAPI on container port 8000 and supporting Alembic/seeding commands.

- [ ] **Step 1: Extend the failing deployment test**

Add:

```python
def test_api_image_is_locked_and_non_root() -> None:
    dockerfile = text("deploy/api.Dockerfile")
    assert "python:3.12-slim" in dockerfile
    assert "uv sync --frozen --no-dev" in dockerfile
    assert "COPY data /app/data" in dockerfile
    assert "USER app" in dockerfile
    assert "uvicorn app.main:app" in dockerfile
```

- [ ] **Step 2: Run the focused test and verify it fails**

Run:

```powershell
apps/api/.venv/Scripts/python.exe -m pytest apps/api/tests/deployment/test_production_assets.py::test_api_image_is_locked_and_non_root -q
```

Expected: failure because the API Dockerfile is absent.

- [ ] **Step 3: Create `deploy/api.Dockerfile`**

Use this structure:

```dockerfile
FROM ghcr.io/astral-sh/uv:0.8.14 AS uv
FROM python:3.12-slim

ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    PATH="/app/apps/api/.venv/bin:${PATH}"

RUN groupadd --system app && useradd --system --gid app --home /app app
WORKDIR /app

COPY --from=uv /uv /uvx /bin/
COPY apps/api/pyproject.toml apps/api/uv.lock /app/apps/api/
RUN cd /app/apps/api && uv sync --frozen --no-dev

COPY apps/api /app/apps/api
COPY data /app/data
RUN chown -R app:app /app

USER app
WORKDIR /app/apps/api
EXPOSE 8000

CMD ["uvicorn", "app.main:app", "--host", "0.0.0.0", "--port", "8000"]
```

- [ ] **Step 4: Verify the API asset test passes**

Run:

```powershell
apps/api/.venv/Scripts/python.exe -m pytest apps/api/tests/deployment/test_production_assets.py::test_api_image_is_locked_and_non_root -q
```

Expected: pass.

- [ ] **Step 5: Build and smoke-test the API image locally**

Run:

```powershell
docker build -f deploy/api.Dockerfile -t njau-course-planner-api:test .
docker run --rm njau-course-planner-api:test python -c "from app.main import app; print(app.title)"
```

Expected: image builds and prints `NJAU Course Planner API`.

- [ ] **Step 6: Commit the API image**

```powershell
git add deploy/api.Dockerfile apps/api/tests/deployment/test_production_assets.py
git commit -m "feat(deploy): add API container"
```

---

### Task 3: Build the Next.js Standalone Image

**Files:**
- Create: `deploy/web.Dockerfile`
- Test: `apps/api/tests/deployment/test_production_assets.py`

**Interfaces:**
- Consumes: root pnpm workspace files, `apps/web`, and build argument `NEXT_PUBLIC_API_BASE_URL`.
- Produces: non-root standalone server on container port 3000.

- [ ] **Step 1: Extend the failing deployment test**

Add:

```python
def test_web_image_is_locked_and_non_root() -> None:
    dockerfile = text("deploy/web.Dockerfile")
    assert "node:24-alpine" in dockerfile
    assert "pnpm install --frozen-lockfile" in dockerfile
    assert "ARG NEXT_PUBLIC_API_BASE_URL" in dockerfile
    assert "USER nextjs" in dockerfile
    assert "apps/web/server.js" in dockerfile
```

- [ ] **Step 2: Run the focused test and verify it fails**

Run:

```powershell
apps/api/.venv/Scripts/python.exe -m pytest apps/api/tests/deployment/test_production_assets.py::test_web_image_is_locked_and_non_root -q
```

Expected: failure because the web Dockerfile is absent.

- [ ] **Step 3: Create `deploy/web.Dockerfile`**

Use three stages:

```dockerfile
FROM node:24-alpine AS dependencies
RUN corepack enable
WORKDIR /app
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
COPY apps/web/package.json apps/web/package.json
RUN pnpm install --frozen-lockfile

FROM node:24-alpine AS builder
RUN corepack enable
WORKDIR /app
COPY --from=dependencies /app/node_modules ./node_modules
COPY --from=dependencies /app/apps/web/node_modules ./apps/web/node_modules
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
COPY apps/web ./apps/web
ARG NEXT_PUBLIC_API_BASE_URL
ENV NEXT_PUBLIC_API_BASE_URL=${NEXT_PUBLIC_API_BASE_URL}
RUN pnpm --dir apps/web build

FROM node:24-alpine AS runner
ENV NODE_ENV=production HOSTNAME=0.0.0.0 PORT=3000
WORKDIR /app
RUN addgroup --system --gid 1001 nodejs \
    && adduser --system --uid 1001 nextjs
COPY --from=builder --chown=nextjs:nodejs /app/apps/web/.next/standalone ./
COPY --from=builder --chown=nextjs:nodejs /app/apps/web/.next/static ./apps/web/.next/static
COPY --from=builder --chown=nextjs:nodejs /app/apps/web/public ./apps/web/public
USER nextjs
EXPOSE 3000
CMD ["node", "apps/web/server.js"]
```

- [ ] **Step 4: Verify the web asset test passes**

Run:

```powershell
apps/api/.venv/Scripts/python.exe -m pytest apps/api/tests/deployment/test_production_assets.py::test_web_image_is_locked_and_non_root -q
```

Expected: pass.

- [ ] **Step 5: Build and smoke-test the web image**

Run:

```powershell
docker build --build-arg NEXT_PUBLIC_API_BASE_URL=http://127.0.0.1 -f deploy/web.Dockerfile -t njau-course-planner-web:test .
docker run --rm -d --name njau-web-smoke -p 3211:3000 njau-course-planner-web:test
curl.exe --fail http://127.0.0.1:3211/
docker stop njau-web-smoke
```

Expected: the landing-page HTML is returned and the temporary container exits.

- [ ] **Step 6: Commit the web image**

```powershell
git add deploy/web.Dockerfile apps/api/tests/deployment/test_production_assets.py
git commit -m "feat(deploy): add web container"
```

---

### Task 4: Compose the Private Service Network

**Files:**
- Create: `deploy/Caddyfile`
- Create: `compose.production.yaml`
- Create: `.env.production.example`
- Test: `apps/api/tests/deployment/test_production_assets.py`

**Interfaces:**
- Consumes: both Dockerfiles and `.env.production`.
- Produces: `postgres`, `migrate`, `api`, `web`, and `caddy` services.

- [ ] **Step 1: Add failing Caddy and Compose assertions**

Add:

```python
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
```

- [ ] **Step 2: Run the deployment test and verify it fails**

Run:

```powershell
apps/api/.venv/Scripts/python.exe -m pytest apps/api/tests/deployment/test_production_assets.py -q
```

Expected: failures for missing Caddy, Compose, and environment files.

- [ ] **Step 3: Create the IP-stage Caddy configuration**

Create `deploy/Caddyfile`:

```caddyfile
:80 {
	encode zstd gzip

	handle /api/* {
		reverse_proxy api:8000
	}

	handle {
		reverse_proxy web:3000
	}
}
```

- [ ] **Step 4: Create `.env.production.example`**

```dotenv
POSTGRES_DB=njau_course_planner
POSTGRES_USER=planner
POSTGRES_PASSWORD=generated-by-deploy-script
NJAU_DATABASE_URL=generated-by-deploy-script
NJAU_CORS_ORIGINS=["http://DEPLOY_HOST"]
NEXT_PUBLIC_API_BASE_URL=http://DEPLOY_HOST
```

- [ ] **Step 5: Create `compose.production.yaml`**

Implement:

- `postgres` on an internal `backend` network, named volume, health check,
  restart policy, and bounded JSON logs;
- `migrate` using the API image with command:
  `alembic -c alembic.ini upgrade head && python -m app.services.seed_rules`;
- `api` depending on successful migration and joining `backend` plus
  `frontend`;
- `web` on `frontend`, built with `NEXT_PUBLIC_API_BASE_URL`;
- `caddy` on `frontend`, publishing only `80:80`, mounting the Caddyfile
  read-only, and depending on healthy API and web services;
- no source-code bind mounts;
- health checks implemented with tools present inside each image.

Use this logging block on every long-running service:

```yaml
logging:
  driver: json-file
  options:
    max-size: "10m"
    max-file: "3"
```

- [ ] **Step 6: Validate the Compose model**

Create a disposable local `.env.production` from the example, replace both
generated values with a test-only hexadecimal password and connection URL,
then run:

```powershell
docker compose --env-file .env.production -f compose.production.yaml config
Remove-Item -LiteralPath .env.production
```

Expected: valid expanded YAML; only Caddy has a host port.

- [ ] **Step 7: Run the deployment tests**

Run:

```powershell
apps/api/.venv/Scripts/python.exe -m pytest apps/api/tests/deployment/test_production_assets.py -q
```

Expected: all deployment asset tests pass.

- [ ] **Step 8: Commit the production service graph**

```powershell
git add deploy/Caddyfile compose.production.yaml .env.production.example apps/api/tests/deployment/test_production_assets.py
git commit -m "feat(deploy): compose production services"
```

---

### Task 5: Add a Guarded Deployment Script and Runbook

**Files:**
- Create: `scripts/deploy-production.sh`
- Create: `docs/deployment/ip-test-deployment.md`
- Test: `apps/api/tests/deployment/test_production_assets.py`

**Interfaces:**
- Consumes: positional branch name, `DEPLOY_HOST`, Git checkout, Docker Compose, and `.env.production`.
- Produces: a recorded deployed commit and healthy running service graph.

- [ ] **Step 1: Add failing script safety assertions**

Add:

```python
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
```

- [ ] **Step 2: Run the focused test and verify it fails**

Run:

```powershell
apps/api/.venv/Scripts/python.exe -m pytest apps/api/tests/deployment/test_production_assets.py::test_deploy_script_has_required_safety_gates -q
```

Expected: failure because the script is absent.

- [ ] **Step 3: Implement `scripts/deploy-production.sh`**

The script must:

1. Require root, `DEPLOY_HOST`, and an explicit branch argument.
2. Refuse a dirty worktree using both `git diff --quiet` and
   `git diff --cached --quiet`.
3. Fetch the requested remote branch and update only by fast-forward.
4. Record the old commit in `deploy/runtime/previous-commit`.
5. Create `.env.production` only when absent.
6. Generate the 48-character hexadecimal database password with
   `openssl rand -hex 24`.
7. Write exact CORS and API URL values derived from `DEPLOY_HOST`.
8. Apply mode `600`.
9. Run `docker compose config --quiet`.
10. Build API and web images.
11. Start PostgreSQL, run migration/seeding, and start API/web/Caddy.
12. Poll `/api/v1/health`, `/api/v1/programs`, and `/` through Caddy with
    bounded retries.
13. Write the successful Git SHA to `deploy/runtime/deployed-commit`.
14. Exit nonzero without deleting volumes or environment files on failure.

- [ ] **Step 4: Create the runbook**

`docs/deployment/ip-test-deployment.md` must include:

- prerequisites and local SSH command using an operator-selected key path;
- Docker installation commands for Ubuntu 24.04 from Docker's apt repository;
- Git clone into `/opt/njau-course-planner`;
- `DEPLOY_HOST` export and deployment command;
- health, logs, service status, and public port checks;
- rollback using `deploy/runtime/previous-commit`;
- confirmation that port 5432 must not appear on `0.0.0.0`;
- domain/HTTPS deferred-stage instructions;
- explicit statement that personal course files remain browser-local.

- [ ] **Step 5: Verify the script syntax and tests**

Run:

```powershell
docker run --rm -v "${PWD}:/workspace:ro" -w /workspace bash:5.2 bash -n scripts/deploy-production.sh
apps/api/.venv/Scripts/python.exe -m pytest apps/api/tests/deployment/test_production_assets.py -q
```

Expected: shell syntax and all deployment tests pass.

- [ ] **Step 6: Commit the deployment operation**

```powershell
git add scripts/deploy-production.sh docs/deployment/ip-test-deployment.md apps/api/tests/deployment/test_production_assets.py
git commit -m "feat(deploy): automate production rollout"
```

---

### Task 6: Complete Local Verification

**Files:**
- Verify only; modify production code only for failures proven by these checks.

**Interfaces:**
- Consumes: complete deployment branch.
- Produces: locally verified commit ready for server execution.

- [ ] **Step 1: Run the full web test suite**

```powershell
corepack pnpm --dir apps/web test
```

Expected: all tests pass.

- [ ] **Step 2: Run web lint and production build**

```powershell
corepack pnpm --dir apps/web lint
$env:NEXT_PUBLIC_API_BASE_URL='http://127.0.0.1'
corepack pnpm --dir apps/web build
Remove-Item Env:NEXT_PUBLIC_API_BASE_URL
```

Expected: lint and standalone production build pass.

- [ ] **Step 3: Run API tests and Ruff**

```powershell
apps/api/.venv/Scripts/python.exe -m pytest apps/api/tests -q
apps/api/.venv/Scripts/ruff.exe check apps/api/app apps/api/tests
```

Expected: all API tests pass and Ruff reports no errors.

- [ ] **Step 4: Run the privacy-boundary scan**

```powershell
powershell -ExecutionPolicy Bypass -File scripts/verify-privacy-boundary.ps1
```

Expected: privacy scan passes.

- [ ] **Step 5: Build both production images**

```powershell
docker build -f deploy/api.Dockerfile -t njau-course-planner-api:test .
docker build --build-arg NEXT_PUBLIC_API_BASE_URL=http://127.0.0.1 -f deploy/web.Dockerfile -t njau-course-planner-web:test .
```

Expected: both images build.

- [ ] **Step 6: Start the complete local production graph**

Create a disposable `.env.production`, then:

```powershell
docker compose --env-file .env.production -f compose.production.yaml up -d --build
curl.exe --fail http://127.0.0.1/api/v1/health
curl.exe --fail http://127.0.0.1/api/v1/programs
curl.exe --fail http://127.0.0.1/
docker compose --env-file .env.production -f compose.production.yaml down
Remove-Item -LiteralPath .env.production
```

Expected: all three HTTP checks pass; the named PostgreSQL volume remains.

- [ ] **Step 7: Verify the final diff**

```powershell
git diff --check origin/main...HEAD
git status --short
```

Expected: no whitespace errors and a clean worktree.

- [ ] **Step 8: Push the locally verified deployment candidate**

```powershell
git push -u origin codex/production-ip-deployment
```

Expected: the exact locally verified commit is available for the server's
single-branch clone.

---

### Task 7: Bootstrap the Ubuntu Server

**Files:**
- Remote system packages and `/opt/njau-course-planner`.
- Do not copy local personal sample files or SSH private keys to the server.

**Interfaces:**
- Consumes: local `DEPLOY_HOST`, existing SSH key authorization, GitHub repository.
- Produces: Docker-ready server checkout.

- [ ] **Step 1: Capture a pre-change server snapshot**

Run over SSH:

```bash
uname -a
cat /etc/os-release
free -h
df -h /
ss -lntup
```

Save only a concise local work log; do not commit the real host IP.

- [ ] **Step 2: Install Docker Engine and Compose**

Use Docker's Ubuntu apt repository:

```bash
apt-get update
apt-get install -y ca-certificates curl git
install -m 0755 -d /etc/apt/keyrings
curl -fsSL https://download.docker.com/linux/ubuntu/gpg -o /etc/apt/keyrings/docker.asc
chmod a+r /etc/apt/keyrings/docker.asc
echo "deb [arch=$(dpkg --print-architecture) signed-by=/etc/apt/keyrings/docker.asc] https://download.docker.com/linux/ubuntu $(. /etc/os-release && echo "$VERSION_CODENAME") stable" > /etc/apt/sources.list.d/docker.list
apt-get update
apt-get install -y docker-ce docker-ce-cli containerd.io docker-buildx-plugin docker-compose-plugin
systemctl enable --now docker
docker version
docker compose version
```

Expected: Docker daemon and Compose plugin report versions successfully.

- [ ] **Step 3: Prepare the application checkout**

```bash
install -d -m 0755 /opt/njau-course-planner
git clone --branch codex/production-ip-deployment --single-branch \
  https://github.com/wohuihaohaoaini/njau-course-planner.git \
  /opt/njau-course-planner
cd /opt/njau-course-planner
git status --short
```

If the repository is private, stop and configure a read-only GitHub deploy key;
do not place a personal access token in shell history.

Expected: clean checkout on the deployment branch.

- [ ] **Step 4: Check public port availability**

```bash
ss -lnt '( sport = :80 or sport = :443 or sport = :5432 )'
```

Expected: no existing listeners on 80, 443, or 5432.

---

### Task 8: Deploy the IP Test Environment

**Files:**
- Remote: `/opt/njau-course-planner/.env.production`
- Remote runtime records under `/opt/njau-course-planner/deploy/runtime`

**Interfaces:**
- Consumes: deployment branch and `DEPLOY_HOST`.
- Produces: public HTTP service and seeded public-rule database.

- [ ] **Step 1: Run the deployment script**

On the server, derive the machine's source IPv4 without calling an external
address-discovery service:

```bash
cd /opt/njau-course-planner
export DEPLOY_HOST="$(ip -4 route get 1.1.1.1 | awk '{print $7; exit}')"
./scripts/deploy-production.sh codex/production-ip-deployment
```

Expected: script reports healthy web, API, and program catalog endpoints.

- [ ] **Step 2: Inspect service state**

```bash
docker compose --env-file .env.production -f compose.production.yaml ps
docker compose --env-file .env.production -f compose.production.yaml logs --tail=100 migrate api web caddy
```

Expected: PostgreSQL, API, web, and Caddy healthy; migration exited zero; no
credential values appear in logs.

- [ ] **Step 3: Confirm database isolation**

```bash
ss -lntup
docker compose --env-file .env.production -f compose.production.yaml ps -q postgres \
  | xargs docker inspect --format '{{json .NetworkSettings.Ports}}'
```

Expected: host listens on 22 and 80; no public 5432, 8000, or 3000 listener.

- [ ] **Step 4: Confirm database content**

Run a count-only query inside PostgreSQL for program versions, requirements,
courses, mappings, and offerings. Do not print environment variables.

Expected: five 2024 program versions plus common rules and populated public
course records.

---

### Task 9: Complete Remote and Browser Acceptance

**Files:**
- Verification only.

**Interfaces:**
- Consumes: running public test deployment.
- Produces: acceptance evidence and rollback readiness.

- [ ] **Step 1: Verify from the local machine**

```powershell
curl.exe --fail "http://$env:DEPLOY_HOST/"
curl.exe --fail "http://$env:DEPLOY_HOST/api/v1/health"
curl.exe --fail "http://$env:DEPLOY_HOST/api/v1/programs"
```

Expected: all endpoints return successful responses.

- [ ] **Step 2: Verify the Chrome user flow**

Open `http://DEPLOY_HOST` in Chrome and confirm:

1. landing page renders;
2. “开始规划” reaches setup;
3. ecology can be selected;
4. non-postgraduate-recommendation goal can be selected;
5. local import page loads;
6. a user-provided sample image is processed locally;
7. result page renders without sending the source image to the API.

- [ ] **Step 3: Verify restart recovery**

On the server:

```bash
systemctl restart docker
```

Poll the three HTTP endpoints for up to two minutes.

Expected: all long-running containers return automatically and data remains
available.

- [ ] **Step 4: Record the deployed commit**

Compare:

```bash
cat deploy/runtime/deployed-commit
git rev-parse HEAD
```

Expected: identical commit hashes.

- [ ] **Step 5: Report test-stage limitations**

Report:

- public URL;
- HTTP-only status;
- deployed commit;
- service health;
- database isolation;
- validation results;
- exact next step for adding a domain and HTTPS.

---

### Task 10: Publish the Deployment Review

**Files:**
- Git metadata and PR only.

**Interfaces:**
- Consumes: clean, verified branch.
- Produces: final pushed deployment commit and reviewable PR.

- [ ] **Step 1: Confirm scope**

```powershell
git status -sb
git diff --stat origin/main...HEAD
git log --oneline origin/main..HEAD
```

Expected: only the Python course metadata commit, deployment design/plan, and
deployment implementation commits.

- [ ] **Step 2: Push any remote-acceptance documentation**

```powershell
git push -u origin codex/production-ip-deployment
```

Expected: the remote branch contains the exact commit verified on the server.

- [ ] **Step 3: Create a draft PR**

Create a draft PR targeting `main`. Explain:

- IP-stage architecture;
- public-data-only database;
- browser-local personal imports;
- production secret handling;
- local checks;
- remote acceptance;
- HTTP-only limitation;
- relationship to the existing Python metadata PR.

- [ ] **Step 4: Final verification**

```powershell
gh pr view --json url,isDraft,state,baseRefName,headRefName
git status -sb
```

Expected: open draft PR against `main`, pushed tracking branch, clean worktree.
