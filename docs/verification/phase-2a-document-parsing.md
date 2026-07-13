# Phase 2A Public Document Parsing Acceptance

Verified implementation: `ea85c1b` plus generated client contract in this
acceptance commit. External files were read in place from `NJAU_REFERENCE_DIR`;
none were copied into the repository.

## Reference results

| Source | Candidates | Warnings / exclusions |
| --- | ---: | --- |
| Ecology 2024 curriculum | 110 courses | 8 warnings; 13 excluded from progress |
| Environmental Science 2024 curriculum | 109 courses | 7 warnings; 14 excluded from progress |
| General-education core list | 64 offerings | 1 unrecognized title-only sheet |
| Cultural-quality elective list | 89 offerings | none |
| Professor open-research list | 141 offerings | 6 missing-name rows retained as warnings |
| Other-major recommended list | 824 offerings | none |
| 2024 freshman handbook | 6 requirements | 8 courses, 10 credits, page 3, no warnings |

Every offering has sheet and row evidence. Curriculum candidates retain section
paths and practice exclusions. Handbook requirements share a bounded source
fragment hash. No result contains source rows or academic-performance fields.

## Verification

```powershell
uv run --directory apps/api pytest -q
uv run --directory apps/api pytest --cov=app.parsing --cov-report=term-missing --cov-fail-under=90
uv run --directory apps/api ruff check .
corepack pnpm --dir apps/web test
corepack pnpm --dir apps/web lint
corepack pnpm --dir apps/web build
powershell -ExecutionPolicy Bypass -File scripts/verify-privacy-boundary.ps1
git diff --check
```

Results: 196 backend tests passed; parsing coverage was 93.26%; 6 frontend
tests, lint, production build, Ruff, privacy scan, and diff check passed.

The multipart path is streamed without Starlette file spooling, enforces a
15 MiB file limit, and leaves all public database table counts unchanged.
Phase 2B personal-history parsing remains browser-local and is outside this
acceptance scope.
