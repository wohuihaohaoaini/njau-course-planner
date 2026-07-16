# Phase 3 Student Flow Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build the first complete student-facing path from supported-program setup through browser-local course import, status confirmation, stateless rule analysis, and actionable course-planning results.

**Architecture:** Keep all student state in the active React tree for Phase 3. Reuse the Phase 2B browser-local import pipeline, convert only student-confirmed candidates into the generated analysis API contract, and render the existing stateless analysis response without extending backend contracts. The public program list and analysis endpoint remain the only network calls.

**Tech Stack:** Next.js 16 App Router, React 19, TypeScript 5, Tailwind CSS 4, lucide-react, Vitest 4, React Testing Library, generated OpenAPI types.

## Global Constraints

- Target users are 南京农业大学本科生 who have completed major placement and have not transferred majors.
- Do not request or accept an academic-system account, password, Cookie, or verification code.
- Do not read, store, transmit, render, or analyze grades, GPA, rank, average score, or recommendation probability.
- Transcript imports use only course name, credits, academic term, source course attribute, and source course system; transcript course code is absent and must not be requested in the UI.
- Student files and OCR work stay in the browser-local Phase 2B pipeline; only confirmed structured course fields may enter the stateless analysis request.
- Phase 3 state lives only in React memory. Do not add localStorage, sessionStorage, IndexedDB, cookies, or server persistence; IndexedDB belongs to Phase 4.
- Practice, internships, thesis, and graduation-design requirements must not appear in the course-progress denominator.
- Use “课程修读进度” and “课程规划检查”; never claim formal graduation completion.
- Without reliable semester offerings, recommend only a requirement or course category; do not invent class sections, teachers, times, capacities, or conflicts.
- Normal and recommendation-track goals compare course requirements only; never predict recommendation eligibility.
- This phase uses the two reviewed public programs returned by `GET /api/v1/programs`. Ad-hoc personal-program analysis and concrete offering imports require later rule-contract work and must not be represented as working controls.
- Keep the existing warm-white, near-black, fine-border visual direction; cards have radius at most 8px, controls are compact, all text fits at 375px, 768px, and 1440px, and reduced-motion users see content immediately.

---

### Task 1: Public Program API Client

**Files:**
- Modify: `apps/web/src/lib/api/client.ts`
- Modify: `apps/web/src/lib/api/client.test.ts`

**Interfaces:**
- Produces: `ProgramSummary = components["schemas"]["ProgramSummary"]`
- Produces: `listPrograms(): Promise<ProgramSummary[]>`
- Preserves: `analyzeCoursePlan(input: AnalysisRequest): Promise<AnalysisResponse>`

- [ ] **Step 1: Write the failing client tests**

Add tests that mock `fetch`, call `listPrograms()`, and assert an exact `GET http://localhost:8000/api/v1/programs` request with no request body. Add a non-2xx test that rejects with `培养方案列表加载失败`.

```ts
const programs: ProgramSummary[] = [
  {
    id: "ecology-2024",
    college: "资源与环境科学学院",
    major: "生态学",
    entry_year: 2024,
    revision: "2025.3",
  },
];
```

- [ ] **Step 2: Run the client test and verify RED**

Run: `corepack pnpm --dir apps/web exec vitest run src/lib/api/client.test.ts`

Expected: FAIL because `listPrograms` and `ProgramSummary` are not exported.

- [ ] **Step 3: Implement the minimal typed client**

Export `ProgramSummary` from generated types and implement:

```ts
export async function listPrograms(): Promise<ProgramSummary[]> {
  const response = await fetch(`${apiBaseUrl}/api/v1/programs`);
  if (!response.ok) throw new Error("培养方案列表加载失败");
  return response.json() as Promise<ProgramSummary[]>;
}
```

- [ ] **Step 4: Verify GREEN and commit**

Run: `corepack pnpm --dir apps/web exec vitest run src/lib/api/client.test.ts`

Expected: PASS.

Commit: `feat(web): load published programs`

---

### Task 2: Confirmed Course to Analysis Mapping

**Files:**
- Create: `apps/web/src/features/student-flow/contracts.ts`
- Create: `apps/web/src/features/student-flow/to-analysis-request.ts`
- Create: `apps/web/src/features/student-flow/to-analysis-request.test.ts`

**Interfaces:**
- Consumes: `ImportedCourseCandidate`, generated `AnalysisGoal`, `CourseStatus`, `SelectionMode`
- Produces: `StudentProfile`, `ReviewedCourse`, `defaultReviewedCourses(candidates)`, `buildAnalysisRequest(profile, courses)`

Define the Phase 3 state contracts exactly as:

```ts
export type StudentProfile = {
  programVersionId: string;
  entryYear: number;
  currentAcademicYear: string;
  currentTerm: 1 | 2;
  campus: "WEIGANG" | "PUKOU";
  goal: AnalysisGoal;
};

export type ReviewedCourse = {
  candidate: Readonly<ImportedCourseCandidate>;
  status: CourseStatus;
  selectionMode: SelectionMode;
};
```

- [ ] **Step 1: Write mapping tests**

Cover all of these exact behaviors:

1. `COMPLETED` candidate defaults to `COMPLETED` + `UNKNOWN`.
2. `CURRENT_SELECTION` defaults to `LOTTERY_PENDING` + `LOTTERY` when `courseAttribute` is `通识教育核心课`, `courseSystem` is one of the six general-education categories, or `courseSystem` contains `其他专业推荐`.
3. Other `CURRENT_SELECTION` candidates default to `SELECTED_STABLE` + `SELF_SELECT`.
4. A candidate with `academicTerm: "2025-2026-2"` maps to `academic_year: "2025-2026"` and `term: 2`.
5. Missing/non-positive credits or a term outside `YYYY-YYYY-[12]` throws `AnalysisInputError` with a student-facing message naming the course.
6. Output contains none of `grade`, `score`, `gpa`, `rank`, `performance`, or `examNature`.
7. Record ids are deterministic `local-course-1`, `local-course-2`, in input order.

- [ ] **Step 2: Run the mapping test and verify RED**

Run: `corepack pnpm --dir apps/web exec vitest run src/features/student-flow/to-analysis-request.test.ts`

Expected: FAIL because the mapping modules do not exist.

- [ ] **Step 3: Implement minimal pure mapping**

Use an exact term regex and a fixed general-education category set:

```ts
const GENERAL_EDUCATION_SYSTEMS = new Set([
  "文学艺术",
  "历史研究",
  "社会分析",
  "哲学方法",
  "科学探索",
  "外国文化",
]);

const TERM_PATTERN = /^(\d{4}-\d{4})-([12])$/;
```

`buildAnalysisRequest` must return the generated `AnalysisRequest`, preserve only allowed candidate fields, and set `limits` to `null` until verified selection-control values exist.

- [ ] **Step 4: Verify GREEN and commit**

Run: `corepack pnpm --dir apps/web exec vitest run src/features/student-flow/to-analysis-request.test.ts`

Expected: PASS.

Commit: `feat(web): map confirmed courses for analysis`

---

### Task 3: Student Setup Panel

**Files:**
- Create: `apps/web/src/features/student-flow/StudentSetupPanel.tsx`
- Create: `apps/web/src/features/student-flow/StudentSetupPanel.test.tsx`

**Interfaces:**
- Consumes: `programs: readonly ProgramSummary[]`, `loading`, `loadError`, optional `initialProfile`
- Produces: `onContinue(profile: StudentProfile)` and `onRetryPrograms()`

- [ ] **Step 1: Write setup interaction tests**

Test that the panel:

1. Shows the precise privacy boundary: no account/password, no grade analysis, course records stay in the current tab during Phase 3.
2. Renders programs as a select using `major · entry_year级 · revision`.
3. Requires a program, `YYYY-YYYY` current academic year, current term, campus, goal, and an explicit “未发生转专业” confirmation.
4. Blocks continuation and explains that transferred-major analysis is outside V1 when the checkbox is not selected.
5. Emits this exact profile after a valid submit:

```ts
{
  programVersionId: "ecology-2024",
  entryYear: 2024,
  currentAcademicYear: "2026-2027",
  currentTerm: 1,
  campus: "WEIGANG",
  goal: "NORMAL",
}
```

6. Shows a retry button only when program loading fails.

- [ ] **Step 2: Run the setup test and verify RED**

Run: `corepack pnpm --dir apps/web exec vitest run src/features/student-flow/StudentSetupPanel.test.tsx`

Expected: FAIL because the panel does not exist.

- [ ] **Step 3: Implement the accessible form**

Use a real `<form>`, labels for every control, a select for program/campus, segmented radio controls for term and goal, and a checkbox for supported scope. Default the academic year to `2026-2027`, term to `1`, campus to `WEIGANG`, and goal to `NORMAL`; do not preselect a program.

The first screen is the actual setup experience, not a marketing landing page. The right side may show a compact course relationship diagram using real labels such as `培养方案`, `已修课程`, `本轮选课`, and `课程建议`; it must not be a nested card or contain unsupported claims.

- [ ] **Step 4: Verify GREEN and commit**

Run: `corepack pnpm --dir apps/web exec vitest run src/features/student-flow/StudentSetupPanel.test.tsx`

Expected: PASS.

Commit: `feat(web): add student setup step`

---

### Task 4: Embedded Import and Planning Status Review

**Files:**
- Modify: `apps/web/src/features/local-import/LocalCourseImportPanel.tsx`
- Modify: `apps/web/src/features/local-import/LocalCourseImportPanel.test.tsx`
- Create: `apps/web/src/features/student-flow/CourseStatusReview.tsx`
- Create: `apps/web/src/features/student-flow/CourseStatusReview.test.tsx`

**Interfaces:**
- Adds to local import: `variant?: "standalone" | "embedded"` and `onBack?: () => void`
- Consumes in review: `courses: readonly ReviewedCourse[]`
- Produces in review: `onContinue(courses)`, `onBack()`

- [ ] **Step 1: Write failing embedded-import tests**

Test that `variant="embedded"`:

1. Does not render another `<main>` or a full-screen outer background.
2. Keeps the upload-area privacy sentence visible.
3. Invokes `onBack` from a visible back command.
4. Never renders a transcript `课程代码` input.
5. Preserves the existing standalone behavior and confirmation callback.

- [ ] **Step 2: Run import-panel tests and verify RED**

Run: `corepack pnpm --dir apps/web exec vitest run src/features/local-import/LocalCourseImportPanel.test.tsx`

Expected: FAIL because the embedded variant and back command do not exist and the course-code input is still visible.

- [ ] **Step 3: Implement the minimal embedded variant**

Keep parsing and reducer behavior unchanged. Only vary the semantic wrapper/classes, add the back command, and remove `courseCode` from the transcript confirmation field array. Do not remove `courseCode?` from generic contracts or privacy projection.

- [ ] **Step 4: Write failing planning-status tests**

Test that `CourseStatusReview`:

1. Shows completed imports as `已确认完成` without deriving from scores.
2. Lets current selections choose among `本轮稳定选中`, `待抽签`, `学校自动置入`, and `正在修读`.
3. Updates status and selection mode as pairs:
   - `SELECTED_STABLE` + `SELF_SELECT`
   - `LOTTERY_PENDING` + `LOTTERY`
   - `AUTO_PRELOADED` + `AUTO_PRELOADED`
   - `IN_PROGRESS` + `SELF_SELECT`
4. Displays original course attribute/system separately from the planning status.
5. Emits the reviewed list in the same order.

- [ ] **Step 5: Implement the review panel and verify GREEN**

Run:

```powershell
corepack pnpm --dir apps/web exec vitest run `
  src/features/local-import/LocalCourseImportPanel.test.tsx `
  src/features/student-flow/CourseStatusReview.test.tsx
```

Expected: PASS.

Commit: `feat(web): review imported course statuses`

---

### Task 5: Analysis Results Dashboard

**Files:**
- Create: `apps/web/src/features/student-flow/AnalysisDashboard.tsx`
- Create: `apps/web/src/features/student-flow/AnalysisDashboard.test.tsx`

**Interfaces:**
- Consumes: `profile: StudentProfile`, `program: ProgramSummary`, `courses: readonly ReviewedCourse[]`, `result: AnalysisResponse`
- Produces: `onRestart()`

- [ ] **Step 1: Write dashboard tests**

Create one typed response fixture containing ordinary progress, a general-education requirement, one recommendation for each action family, evidence, and one unresolved course. Assert that the panel:

1. Uses “课程修读进度”, never “毕业完成度”.
2. Shows completed, stable projected, lottery projected, and remaining values as separate states.
3. Maps actions to the four student-facing groups:
   - `CHECK_AUTO_PRELOADED` → `只需核对`
   - `SELECT_REQUIRED_COURSE` and `WATCH_REQUIREMENT` → `需要操作`
   - `PREPARE_LOTTERY_BACKUP` → `准备备选`
   - `DEFER_TO_LATER_TERM` → `以后关注`
4. Shows evidence inside native `<details>` elements with source document, source version, and explanation.
5. Shows unresolved courses as `待确认`, not as failed courses.
6. States that the response is planning assistance and not formal graduation review.
7. Contains no grade/GPA/rank wording.

- [ ] **Step 2: Run the dashboard test and verify RED**

Run: `corepack pnpm --dir apps/web exec vitest run src/features/student-flow/AnalysisDashboard.test.tsx`

Expected: FAIL because the dashboard does not exist.

- [ ] **Step 3: Implement the work-focused dashboard**

Use full-width bands and restrained repeated progress rows, not nested cards. Progress bars must have stable dimensions and an accessible text value. Treat decimal strings as numeric only for display percentages; keep the server values visible. Filter no server requirement except entries already excluded by the backend rules.

- [ ] **Step 4: Verify GREEN and commit**

Run: `corepack pnpm --dir apps/web exec vitest run src/features/student-flow/AnalysisDashboard.test.tsx`

Expected: PASS.

Commit: `feat(web): render course analysis dashboard`

---

### Task 6: End-to-End In-Memory Student Flow and Home Route

**Files:**
- Create: `apps/web/src/features/student-flow/StudentCoursePlanner.tsx`
- Create: `apps/web/src/features/student-flow/StudentCoursePlanner.test.tsx`
- Modify: `apps/web/src/app/page.tsx`
- Modify: `apps/web/src/app/layout.tsx`
- Modify: `apps/web/src/app/globals.css`

**Interfaces:**
- Consumes: `loadPrograms?: typeof listPrograms`, `analyze?: typeof analyzeCoursePlan`, optional injectable import component for integration tests
- Produces: complete setup → import → status review → analysis → results flow in React memory

- [ ] **Step 1: Write the integration test**

Inject a fake import component that confirms one completed and one current-selection candidate. Test this sequence:

1. Programs load on mount.
2. Valid setup advances to import.
3. Confirmed candidates advance to status review.
4. Status confirmation builds the strict request and calls `analyze` exactly once.
5. A successful response renders the dashboard.
6. Mapping errors return to the review step with an actionable message.
7. API errors keep confirmed in-memory data and expose a retry command.
8. Restart clears profile, candidates, and result.

- [ ] **Step 2: Run the integration test and verify RED**

Run: `corepack pnpm --dir apps/web exec vitest run src/features/student-flow/StudentCoursePlanner.test.tsx`

Expected: FAIL because the orchestrator does not exist.

- [ ] **Step 3: Implement the orchestrator and home route**

Use this exact in-memory step union:

```ts
type StudentFlowStep = "SETUP" | "IMPORT" | "REVIEW" | "ANALYZING" | "RESULT";
```

The orchestrator owns program loading, profile, confirmed candidates, reviewed courses, response, and error. It must never retain `File`, `ImageBitmap`, workbook rows, OCR words, or rejected fields.

Replace the default Next.js home page with `<StudentCoursePlanner />`. Remove the `next/image` scaffold. Use compact step navigation, visible focus states, no dark-mode branch, no marketing hero, no nested cards, and no gradients/orbs. Use CSS entry motion only on the setup relationship diagram and respect `prefers-reduced-motion`.

- [ ] **Step 4: Run frontend verification**

Run:

```powershell
$env:CI='true'; corepack pnpm --dir apps/web test
corepack pnpm --dir apps/web exec tsc --noEmit --pretty false
corepack pnpm --dir apps/web lint
corepack pnpm --dir apps/web build
powershell -ExecutionPolicy Bypass -File scripts/verify-privacy-boundary.ps1
```

Expected: all commands exit 0 and the privacy scan reports no forbidden student-analysis fields.

- [ ] **Step 5: Browser acceptance**

Start the dev server on an unused localhost port. In the in-app browser, verify setup, import, review, error/retry, and results at 1440×900, 768×900, and 375×812. Confirm no overlap, no clipped labels, keyboard-visible focus, and immediate content under reduced motion. Capture screenshots for the three widths and inspect them before completion.

- [ ] **Step 6: Commit**

Commit: `feat(web): complete student planning flow`

---

## Final Review and Delivery

- [ ] Generate a whole-branch review package from merge base to HEAD.
- [ ] Dispatch an independent reviewer for specification, privacy, accessibility, responsive layout, and maintainability.
- [ ] Fix every Critical or Important finding and re-review.
- [ ] Re-run the complete frontend verification and browser acceptance.
- [ ] Push `codex/phase-3-student-flow` to GitHub.

