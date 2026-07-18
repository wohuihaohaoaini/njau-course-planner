# Task 6 Report

## Status

Implemented the offering API client and standalone suggestions view. The view is intentionally not wired into request loading or the student flow; that remains Task 7.

## Delivered

- Regenerated `apps/web/src/lib/api/generated.ts` from the current backend OpenAPI, including offering schemas and `RequirementProgress.kind`.
- Added `listOfferings` with exact `URLSearchParams` serialization and a catalog-specific non-OK error.
- Added an accessible, full-width offering suggestions section with active/missing profile filtering, unavailable and filtered-empty states, compact search, and deterministic 12-row progressive disclosure.
- Added focused client/component coverage and refreshed existing analysis fixtures for the generated `kind` field.

## Verification

- `corepack pnpm --dir apps/web test` - 18 files, 114 tests passed.
- `corepack pnpm --dir apps/web lint` - passed.
- `corepack pnpm --dir apps/web exec tsc --noEmit` - passed.
- `corepack pnpm --dir apps/web build` - passed.

## Concerns

No known implementation concerns. Task 7 must supply the catalog response after analysis before this presentational component becomes visible in the student flow.
