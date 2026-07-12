# Phase 1 Acceptance

Date: 2026-07-13

All evidence below was obtained from commit `2475293` in this checkout:

`C:\Users\wohuihaohaoaini\Documents\Codex\2026-07-11\referenced-chatgpt-conversation-this-is-untrusted\.worktrees\phase-1-recovered`

The subsequent acceptance-record commit changes only this evidence document.

## Environment and data

| Command | Result |
| --- | --- |
| `uv sync --directory apps/api --locked --all-groups` | Locked Python environment resolved and 35 packages checked. |
| `corepack pnpm install --frozen-lockfile` | Lockfile current; workspace dependencies already current. |
| `docker compose up -d postgres` | PostgreSQL container started. |
| `docker compose ps postgres` | `phase-1-postgres-1` reported `Up ... (healthy)`. |
| `uv run --directory apps/api alembic -c alembic.ini upgrade head` | Migration completed. |
| `uv run --directory apps/api alembic -c alembic.ini current --check` | Database revision is `0002 (head)`. |
| `uv run --directory apps/api python -m app.services.seed_rules` twice, with `docker compose exec -T postgres psql -U planner -d njau_course_planner -Atc "SELECT json_object_agg(table_name, row_count ORDER BY table_name) FROM (SELECT 'course_mappings' AS table_name, count(*) AS row_count FROM course_mappings UNION ALL SELECT 'courses', count(*) FROM courses UNION ALL SELECT 'program_versions', count(*) FROM program_versions UNION ALL SELECT 'requirements', count(*) FROM requirements UNION ALL SELECT 'source_documents', count(*) FROM source_documents) counts"` before and after the second run | Idempotent: both counts were `course_mappings=6`, `courses=6`, `program_versions=3`, `requirements=12`, and `source_documents=3`. |

## Automated checks

| Command | Result |
| --- | --- |
| `uv run --directory apps/api pytest` | 55 passed. |
| `uv run --directory apps/api pytest --cov=app.domain --cov-report=term-missing --cov-fail-under=90` | 55 passed; domain coverage 97.59%. This command enforces the 90% minimum for domain modules. |
| `uv run --directory apps/api pytest --cov=app.api --cov-report=term-missing --cov-fail-under=90` | 55 passed; API coverage 100.00%. This command enforces the 90% minimum for API modules. |
| `uv run --directory apps/api ruff check .` | All checks passed. |
| `corepack pnpm --dir apps/web test` | 2 test files and 6 tests passed. |
| `corepack pnpm --dir apps/web lint` | Passed. |
| `corepack pnpm --dir apps/web build` | Production build completed successfully. |
| `powershell -ExecutionPolicy Bypass -File scripts/verify-privacy-boundary.ps1` | Passed; no forbidden academic-performance terms found in production surfaces. |

## HTTP acceptance checks

The API was started with `uv run --directory apps/api uvicorn app.main:app --host 127.0.0.1 --port 8000`. The following requests were executed with `curl.exe`:

```powershell
curl.exe --fail --silent --show-error http://127.0.0.1:8000/api/v1/health
curl.exe --fail --silent --show-error http://127.0.0.1:8000/api/v1/programs
$payload = @{ program_version_id = 'ecology-2024'; goal = 'NORMAL'; current_academic_year = '2025-2026'; current_term = 2; courses = @(@{ record_id = 'system-science'; course_name = 'System Science'; credits = '1.0'; academic_year = '2024-2025'; term = 1; status = 'COMPLETED'; confirmed_course_id = 'njau.system-science' }) } | ConvertTo-Json -Depth 4 -Compress
docker compose exec -T postgres psql -U planner -d njau_course_planner -Atc "SELECT json_object_agg(table_name, row_count ORDER BY table_name) FROM (SELECT 'course_mappings' AS table_name, count(*) AS row_count FROM course_mappings UNION ALL SELECT 'courses', count(*) FROM courses UNION ALL SELECT 'program_versions', count(*) FROM program_versions UNION ALL SELECT 'requirements', count(*) FROM requirements UNION ALL SELECT 'source_documents', count(*) FROM source_documents) counts"
$payload | curl.exe --fail --silent --show-error --header 'content-type: application/json' --data-binary '@-' http://127.0.0.1:8000/api/v1/analysis/course-plan
$payload | curl.exe --fail --silent --show-error --header 'content-type: application/json' --data-binary '@-' http://127.0.0.1:8000/api/v1/analysis/course-plan
docker compose exec -T postgres psql -U planner -d njau_course_planner -Atc "SELECT json_object_agg(table_name, row_count ORDER BY table_name) FROM (SELECT 'course_mappings' AS table_name, count(*) AS row_count FROM course_mappings UNION ALL SELECT 'courses', count(*) FROM courses UNION ALL SELECT 'program_versions', count(*) FROM program_versions UNION ALL SELECT 'requirements', count(*) FROM requirements UNION ALL SELECT 'source_documents', count(*) FROM source_documents) counts"
```

| Command | Result |
| --- | --- |
| `curl.exe --fail --silent http://127.0.0.1:8000/api/v1/health` | `{"status":"ok"}`. |
| `curl.exe --fail --silent http://127.0.0.1:8000/api/v1/programs` | Exactly `ecology-2024` and `environmental-science-2024` were exposed. |
| The first analysis request above | The History requirement reported 1 missing course and 2.0 missing credits. |
| The first analysis request above | The Philosophy requirement reported 1 missing course and 1.0 missing credit. |
| Repeating both analysis requests, with the public-table count query above before and after | Counts were unchanged: `course_mappings=6`, `courses=6`, `program_versions=3`, `requirements=12`, and `source_documents=3`. |

## Remaining limitations

- The acceptance evidence covers API requests and automated web checks; no browser interaction was performed or claimed.
- The app analyzes supplied course records in request memory only. It does not integrate with academic systems or provide official enrollment or graduation decisions.
