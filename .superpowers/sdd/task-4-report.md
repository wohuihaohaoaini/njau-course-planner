# Task 4 Report: Embedded Import and Course Status Review

## Scope

- Added `variant?: "standalone" | "embedded"` and `onBack?: () => void` to `LocalCourseImportPanel`.
- Kept standalone rendering as the existing full-page `<main>` experience. The embedded variant renders a non-full-screen `<section>`, retains the browser-local/no-save privacy statement, and exposes a return command when `onBack` is supplied.
- Removed the transcript-confirmation `courseCode` input only. The shared course contract and privacy projection remain unchanged.
- Added `CourseStatusReview`, which separates completed and current-term courses, keeps source course attribute and source course system visible as separate fields, and preserves import order when continuing.
- Current-term options map exactly to `SELECTED_STABLE` + `SELF_SELECT`, `LOTTERY_PENDING` + `LOTTERY`, `AUTO_PRELOADED` + `AUTO_PRELOADED`, and `IN_PROGRESS` + `SELF_SELECT`.

## RED Evidence

1. `corepack pnpm --dir apps/web exec vitest run src/features/local-import/LocalCourseImportPanel.test.tsx`
   - Failed as expected: `variant="embedded"` still rendered `<main class="min-h-screen bg-[#f5f6f7] ...>`, proving the new embedded-wrapper assertion exercised missing behavior.
2. `corepack pnpm --dir apps/web exec vitest run src/features/student-flow/CourseStatusReview.test.tsx`
   - Failed as expected: Vite could not resolve `./CourseStatusReview`, proving the status-review component did not yet exist.

## GREEN and Verification

- Targeted tests:
  `corepack pnpm --dir apps/web exec vitest run src/features/local-import/LocalCourseImportPanel.test.tsx src/features/student-flow/CourseStatusReview.test.tsx`
  - Passed: 2 files, 7 tests.
- Full web tests:
  `$env:CI='true'; corepack pnpm --dir apps/web test`
  - Passed: 15 files, 74 tests.
- TypeScript:
  `corepack pnpm --dir apps/web exec tsc --noEmit --pretty false`
  - Passed with no diagnostics.
- ESLint:
  `corepack pnpm --dir apps/web lint`
  - Passed with no diagnostics.
- `git diff --check` found no whitespace errors.
- UTF-8 checks used `Get-Content -Encoding utf8` for key Chinese text and an `rg` scan for replacement-character and common mojibake markers over all four source/test files; no garbled-text matches were found. `rg` confirms `课程代码` occurs only in the regression assertion that verifies the input is absent.

## Changed Files

- `apps/web/src/features/local-import/LocalCourseImportPanel.tsx`
- `apps/web/src/features/local-import/LocalCourseImportPanel.test.tsx`
- `apps/web/src/features/student-flow/CourseStatusReview.tsx`
- `apps/web/src/features/student-flow/CourseStatusReview.test.tsx`
- `.superpowers/sdd/task-4-report.md`

## Concerns

None. The retained generic `courseCode` contract and privacy projection are intentional; this task removes only the transcript confirmation UI field.
