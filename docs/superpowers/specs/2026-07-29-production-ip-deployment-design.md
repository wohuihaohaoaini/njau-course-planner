# Production IP Deployment Design

## Objective

Deploy the current NJAU course planner to the operator-selected Ubuntu server
identified locally as `DEPLOY_HOST`. The deployment must be repeatable from
the repository, keep PostgreSQL private, preserve the browser-local
student-data boundary, and provide a straightforward path to a domain and
HTTPS later. The real public IP is not committed to the repository.

The first public test URL is:

```text
http://DEPLOY_HOST
```

This is explicitly a test deployment. HTTPS is added only after a domain is
pointed at the server.

## Current Server

- Ubuntu 24.04 LTS
- x86_64
- 2 vCPUs
- 4 GB RAM
- 120 GB disk with approximately 114 GB available
- SSH on TCP port 22
- No Docker Engine or Docker Compose installed
- TCP ports 80 and 443 unused

The capacity is sufficient for the initial audience because OCR and
spreadsheet parsing of personal course records remain in the student's
browser. The server handles the public course catalog, rule analysis, and
static/application delivery.

## Deployment Architecture

```text
Internet
   |
   | TCP 80
   v
Caddy
   |-- /api/* --> FastAPI:8000
   `-- /*      --> Next.js:3000

FastAPI
   |
   `--> PostgreSQL:5432 (private Docker network only)
```

Docker Compose manages four long-running services:

1. `caddy`: the only service publishing a host port.
2. `web`: a production Next.js standalone server.
3. `api`: a production Uvicorn/FastAPI process.
4. `postgres`: PostgreSQL 17 with a named persistent volume.

A one-shot `migrate` service runs Alembic migrations and idempotent public-rule
seeding before `api` starts. It uses the same API image and database
credentials as the API service.

## Repository Files

The deployment is represented by committed, reviewable files:

```text
deploy/api.Dockerfile
deploy/web.Dockerfile
deploy/Caddyfile
compose.production.yaml
.env.production.example
apps/web/next.config.ts
scripts/deploy-production.sh
docs/deployment/ip-test-deployment.md
```

`apps/web/next.config.ts` enables Next.js standalone output. The two
Dockerfiles use locked project dependencies and multi-stage builds. The
production Compose file contains no real password, private key, or server-only
secret.

## Environment Configuration

The server stores real deployment values in:

```text
/opt/njau-course-planner/.env.production
```

The file is owned by root and has mode `600`. It is excluded from Git.

Required values:

```dotenv
POSTGRES_DB=njau_course_planner
POSTGRES_USER=planner
NJAU_CORS_ORIGINS=["http://DEPLOY_HOST"]
NEXT_PUBLIC_API_BASE_URL=http://DEPLOY_HOST
```

The deployment script appends `POSTGRES_PASSWORD` as 48 lowercase hexadecimal
characters from `openssl rand -hex 24`. It appends `NJAU_DATABASE_URL` with
that same URL-safe password in the PostgreSQL connection string. The script
does not print either value. `NEXT_PUBLIC_API_BASE_URL` is public build-time
configuration, not a secret.

When a domain is introduced, both browser-facing URL values are changed to the
HTTPS domain and the web image is rebuilt.

## Container Design

### API

The API image:

- uses Python 3.12;
- installs dependencies from `apps/api/uv.lock` with frozen resolution;
- includes the checked-in public rule and offering JSON files required by
  seeding;
- runs as a non-root application user;
- starts Uvicorn on `0.0.0.0:8000`;
- exposes a health check through `/api/v1/health`.

The API container does not mount the repository, student files, or host
directories.

### Web

The web image:

- uses the Node version supported by the checked-in Next.js version;
- installs dependencies from `pnpm-lock.yaml` with frozen resolution;
- receives `NEXT_PUBLIC_API_BASE_URL` as a build argument;
- builds Next.js standalone output;
- runs as a non-root application user on `0.0.0.0:3000`.

Tesseract.js and spreadsheet parsing continue to execute inside the browser.
Uploaded student screenshots and spreadsheets are not sent to the API.

### PostgreSQL

PostgreSQL:

- uses the existing PostgreSQL 17 major version;
- stores data in a named Docker volume;
- has no `ports` mapping;
- is reachable only from the private Compose network;
- has a readiness health check before migration begins.

Only public curricula, requirements, course mappings, and public offering
records are stored. Student analysis requests remain stateless.

### Caddy

Caddy:

- publishes `80:80`;
- forwards `/api/*` without removing the `/api` prefix;
- forwards all remaining requests to `web:3000`;
- adds standard proxy headers;
- uses no automatic TLS during the IP-only stage.

The Caddy configuration is prepared so that replacing the IP listener with a
domain enables the later HTTPS stage without changing application routing.

## Server Preparation

A one-time, operator-reviewed bootstrap installs Docker Engine and the Compose
plugin from Docker's Ubuntu repository, creates
`/opt/njau-course-planner`, and clones the deployment branch. After that
bootstrap, the committed deployment script performs these guarded actions:

1. Verifies Ubuntu, root privileges, Docker, and Compose.
2. Verifies the requested deployment branch and refuses a dirty checkout.
3. Creates `.env.production` only when it does not already exist.
4. Validates the Compose configuration before building.
5. Builds images and runs the migration service.
6. Starts the long-running services.
7. Verifies local health endpoints before reporting success.

The script does not overwrite an existing production environment file and
does not force-reset a dirty server checkout.

## Network and Security

- SSH remains available on TCP 22 throughout deployment.
- Caddy is the only container with a publicly mapped port.
- PostgreSQL, FastAPI, and Next.js have no public host-port mappings.
- The repository contains no SSH key or production password.
- Docker logs use bounded rotation.
- Containers use `restart: unless-stopped`.
- Student screenshots and imported course records remain browser-local.
- The site continues to state that it is advisory and does not replace
  university review.

The initial test stage does not disable password SSH or change the root login
policy. SSH hardening is a separate operation performed only after key access
and a non-root deployment user are verified.

## Deployment and Rollback

The initial deployment uses:

```bash
cd /opt/njau-course-planner
./scripts/deploy-production.sh codex/production-ip-deployment
```

Normal updates fetch the requested branch, validate a clean fast-forward
update, rebuild affected images, run migrations, and replace containers.

Rollback records the previously deployed Git commit before updating. To roll
back, the operator checks out that commit and runs:

```bash
docker compose --env-file .env.production -f compose.production.yaml up -d --build
```

Database migrations are forward-compatible for the current schema. A future
destructive migration requires its own backup and rollback design before
deployment.

## Verification

Local pre-deployment checks:

```text
Web tests
Web lint
Next.js production build
API tests
Ruff
Privacy-boundary scan
docker compose config validation
Docker image builds
```

Remote acceptance checks:

```text
GET http://127.0.0.1/api/v1/health returns 200 through Caddy
GET http://127.0.0.1/api/v1/programs returns the published programs
GET http://127.0.0.1/ returns the planner landing page
GET http://DEPLOY_HOST/ succeeds from outside the server
PostgreSQL port 5432 is not listening publicly
Containers return after a controlled Docker restart
```

Browser acceptance verifies the landing page, setup page, local import page,
and an ecology/non-postgraduate-recommendation analysis flow. Personal sample
images are selected only in the browser and are not copied to the server.

## Scope Boundaries

Included:

- reproducible container deployment;
- public HTTP IP access;
- persistent public-rule database;
- migrations and seeding;
- health checks, restart policy, log limits, verification, and rollback
  instructions.

Excluded from this stage:

- domain registration or DNS changes;
- public HTTPS;
- monitoring services and alert delivery;
- multi-server scaling;
- database replicas;
- an administrator application;
- persistence of student records.
