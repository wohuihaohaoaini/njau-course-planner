# Task 1 Report: Add Binjiang Campus To The Student Profile

## Status

Implemented and verified on the current branch.

## Changes

- Extended `StudentProfile["campus"]` with `"BINJIANG"`.
- Added the `滨江校区` option to `StudentSetupPanel` with value `BINJIANG`.
- Added the `滨江校区` result label to `AnalysisDashboard` using an exhaustive `satisfies Record<...>` check.
- Added setup coverage for selecting Binjiang and submitting it in the profile.
- Added dashboard coverage for rendering the Binjiang campus label.

## TDD Evidence

1. Added the setup and dashboard tests before production changes.
2. Ran the prescribed test command and observed the expected RED state: both new tests failed because Binjiang was absent; the existing targeted tests remained passing.
3. Added the minimal production changes.
4. Re-ran the prescribed test command and observed GREEN.

## Verification

Command:

`corepack pnpm --dir apps/web test -- StudentSetupPanel.test.tsx AnalysisDashboard.test.tsx`

Result: 17 test files passed, 106 tests passed.

## Scope

Only the five files named in the task brief were modified. Existing WEIGANG and PUKOU behavior and Chinese UI copy were preserved.

## Concerns

- No known functional concerns for this slice.
- Broader repository checks were not run because the brief specified the focused student-flow test command.

