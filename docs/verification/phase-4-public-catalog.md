# Phase 4 Public Catalog Verification

Verified on 2026-07-20 against branch `codex/phase-4-public-catalog` through
commit `dff0592`. Student records remained browser-local; the API received only
the confirmed structured course fields used for stateless analysis.

## Published data

- Five 2024 program catalogs are published: agricultural resources and
  environment, ecology, environmental engineering, environmental science, and
  honors environmental biology.
- The checked-in program catalogs contain 119, 110, 106, 109, and 118 source
  candidates respectively. Source hashes, evidence rows, mappings, totals, and
  deterministic regeneration are sealed by automated tests.
- The 2025-2026 term-one public catalog contains 1054 records: 89 cultural
  quality electives, 141 professor open-research offerings, and 824
  other-major recommended electives.
- `GET /api/v1/offerings` filters exact academic year, term, campus, and
  optional profile values. It never falls back to an older term and returns
  only `PUBLISHED` records.

## Reproducible setup

From the repository root:

```powershell
docker compose up -d postgres
Push-Location apps/api
.\.venv\Scripts\alembic.exe -c alembic.ini upgrade head
.\.venv\Scripts\python.exe -m app.services.seed_rules
Pop-Location
```

The clean verification database migrated from revision `0001` through `0004`.
Both public rule and public offering seed passes completed successfully.

## Automated verification

```powershell
Push-Location apps/api
.\.venv\Scripts\python.exe -m pytest tests -q
.\.venv\Scripts\ruff.exe check .
Pop-Location
corepack pnpm --dir apps/web test
corepack pnpm --dir apps/web exec tsc --noEmit --pretty false
corepack pnpm --dir apps/web lint
corepack pnpm --dir apps/web build
powershell -ExecutionPolicy Bypass -File scripts/verify-privacy-boundary.ps1
git diff --check
```

Results:

- 283 API tests passed; Ruff reported no errors.
- 18 frontend test files and 127 tests passed.
- TypeScript, ESLint, the Next.js production build, the privacy-boundary scan,
  and the Git whitespace check passed.

## Live API checks

An ecology `NORMAL` analysis for 2025-2026 term one returned 12 progress rows,
12 recommendations, and no unresolved course. The matching Binjiang query
returned `AVAILABLE` with 525 records: 89 cultural quality, 66 professor
open-research, and 370 other-major recommendations. Records with an unspecified
campus remain visible with an explicit warning.

The empty states were checked independently:

- A published term with a profile that has no matching rows returned
  `AVAILABLE` and an empty offering list.
- An academic term with no published catalog returned `UNAVAILABLE` and an
  empty offering list.
- Noncanonical term values such as `01` and `1.0` are rejected with HTTP 422.

## Browser QA

The live setup and local-import flow loaded all five programs and allowed
Binjiang campus selection. At 1440 x 900, 768 x 1024, and 390 x 844 there was
no horizontal overflow or incoherent overlap. Step changes placed keyboard
focus on a visible heading, and the browser console contained no warnings or
errors.

The in-app browser could not dispatch its file-chooser event, so the live run
did not repeat the already accepted browser-local parser operation. The 127
frontend tests cover file import, long course names, current and unavailable
catalog states, progressive disclosure, search, stale response suppression,
retry behavior, and visible focus restoration.

## Scope remaining

This is still an internal validation build. IndexedDB persistence and local
data export/import, administrator authentication, draft/review/publish and
rollback governance, deployment hardening, performance testing, and the 5-10
student pilot remain later-phase work. The planner does not replace official
course selection or graduation review.
