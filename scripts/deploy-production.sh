#!/usr/bin/env bash
set -Eeuo pipefail

readonly BRANCH="${1:-}"
readonly COMPOSE_FILE="compose.production.yaml"
readonly ENV_FILE=".env.production"

fail() {
  printf 'Deployment failed: %s\n' "$*" >&2
  exit 1
}

require_command() {
  command -v "$1" >/dev/null 2>&1 || fail "required command is missing: $1"
}

wait_for_url() {
  local label="$1"
  local url="$2"
  local attempts=30

  for ((attempt = 1; attempt <= attempts; attempt += 1)); do
    if curl --fail --silent --show-error --max-time 5 "$url" >/dev/null; then
      printf '%s is ready: %s\n' "$label" "$url"
      return 0
    fi
    sleep 2
  done

  printf '%s did not become ready: %s\n' "$label" "$url" >&2
  return 1
}

[[ "${EUID}" -eq 0 ]] || fail "run this script as root"
[[ -n "${BRANCH}" ]] || fail "usage: $0 <deployment-branch>"
[[ -n "${DEPLOY_HOST:-}" ]] || fail "DEPLOY_HOST is required"

require_command curl
require_command docker
require_command git
require_command openssl
docker compose version >/dev/null 2>&1 || fail "Docker Compose plugin is missing"

readonly REPOSITORY_ROOT="$(git rev-parse --show-toplevel 2>/dev/null)" \
  || fail "run this script from a Git checkout"
cd "${REPOSITORY_ROOT}"

[[ "$(git branch --show-current)" == "${BRANCH}" ]] \
  || fail "current branch must be ${BRANCH}"
git diff --quiet || fail "working tree has unstaged changes"
git diff --cached --quiet || fail "working tree has staged changes"

mkdir -p deploy/runtime
readonly PREVIOUS_COMMIT="$(git rev-parse HEAD)"
git fetch origin "${BRANCH}"
git merge --ff-only "origin/${BRANCH}"
readonly DEPLOY_COMMIT="$(git rev-parse HEAD)"

if [[ "${PREVIOUS_COMMIT}" != "${DEPLOY_COMMIT}" ]]; then
  printf '%s\n' "${PREVIOUS_COMMIT}" > deploy/runtime/previous-commit
fi

if [[ ! -f "${ENV_FILE}" ]]; then
  readonly POSTGRES_PASSWORD="$(openssl rand -hex 24)"
  umask 077
  cat > "${ENV_FILE}" <<EOF
POSTGRES_DB=njau_course_planner
POSTGRES_USER=planner
POSTGRES_PASSWORD=${POSTGRES_PASSWORD}
NJAU_DATABASE_URL=postgresql+psycopg://planner:${POSTGRES_PASSWORD}@postgres:5432/njau_course_planner
NJAU_CORS_ORIGINS=["http://${DEPLOY_HOST}"]
NJAU_ADMIN_API_KEY=$(openssl rand -hex 32)
NEXT_PUBLIC_API_BASE_URL=/
DEPLOY_TAG=production
EOF
fi
chmod 600 .env.production

if ! grep -q "^NJAU_ADMIN_API_KEY=" "${ENV_FILE}"; then
  printf 'NJAU_ADMIN_API_KEY=%s\n' "$(openssl rand -hex 32)" >> "${ENV_FILE}"
fi

grep -Fqx "NJAU_CORS_ORIGINS=[\"http://${DEPLOY_HOST}\"]" "${ENV_FILE}" \
  || fail "${ENV_FILE} is configured for a different deployment host"

# Existing IP deployments used an absolute browser API URL. Move them to the
# Caddy same-origin route so raw IPs, temporary DNS, and future domains work.
if grep -Fqx "NEXT_PUBLIC_API_BASE_URL=http://${DEPLOY_HOST}" "${ENV_FILE}"; then
  sed -i "s|^NEXT_PUBLIC_API_BASE_URL=http://${DEPLOY_HOST}$|NEXT_PUBLIC_API_BASE_URL=/|" \
    "${ENV_FILE}"
fi
grep -Fqx "NEXT_PUBLIC_API_BASE_URL=/" "${ENV_FILE}" \
  || fail "${ENV_FILE} is configured for a different public API URL"

compose=(
  docker compose
  --env-file "${ENV_FILE}"
  -f "${COMPOSE_FILE}"
)

report_failure() {
  local exit_code=$?
  printf 'Deployment command failed with exit code %s.\n' "${exit_code}" >&2
  "${compose[@]}" ps >&2 || true
  "${compose[@]}" logs --tail=100 postgres migrate api web caddy >&2 || true
  exit "${exit_code}"
}
trap report_failure ERR

"${compose[@]}" config --quiet
"${compose[@]}" build api migrate web
"${compose[@]}" up -d postgres
"${compose[@]}" up --abort-on-container-exit --exit-code-from migrate migrate
"${compose[@]}" up -d api web caddy

wait_for_url "API health" "http://127.0.0.1/api/v1/health"
wait_for_url "Program catalog" "http://127.0.0.1/api/v1/programs"
wait_for_url "Web landing page" "http://127.0.0.1/"

printf '%s\n' "${DEPLOY_COMMIT}" > deploy/runtime/deployed-commit
printf 'Deployment completed at commit %s\n' "${DEPLOY_COMMIT}"
