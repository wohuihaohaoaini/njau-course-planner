# Course Planner Landing Page Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add an accessible, responsive introduction page before the existing NJAU course-planning flow, with exact approved copy, a start action, and browser-local feedback email copying.

**Architecture:** A new `PlannerLandingPage` client component owns only landing-page presentation, theme-toggle reuse, clipboard interaction, and Toast state. `StudentCoursePlanner` keeps its existing five-step state machine and adds one independent `hasStarted` gate, so the landing page cannot alter course setup, import, review, analysis, or result behavior. Landing colors and motion are scoped under `.planner-landing`; existing global light and dark tokens remain unchanged.

**Tech Stack:** Next.js 16, React 19, TypeScript 5, Tailwind CSS 4 global stylesheet, lucide-react, Vitest 4, Testing Library, jsdom

## Global Constraints

- Implement only the landing page and its feedback entry.
- Do not modify course matching, course progress, recommendations, workflow step definitions, API contracts, backend code, database code, or public rule data.
- The landing-page title must be exactly `南农选课辅助指南`.
- The upper-left mark must be exactly `NJAU 辅助指南`.
- The description must be exactly `帮你把培养方案、已修课程和当前选课状态放在一起，重点看自己需要选择的课程与学期建议。`.
- The disclaimer must be exactly `本工具仅供规划参考，最终以学校培养方案和选课系统为准。`.
- The primary action must be exactly `开始规划`.
- The feedback action must be exactly `反馈 / 报 Bug`.
- Copy exactly `duibuqiqinaide@gmail.com`.
- The success Toast must be exactly `邮箱已复制，可用于提交反馈或 Bug。`.
- The failure Toast must be exactly `复制失败，请手动使用 duibuqiqinaide@gmail.com。`.
- Use one centered column with no right-side image, gradient, decorative orb, or nested card.
- Apply the approved warm, low-saturation palette only inside the light landing page.
- Do not change existing dark tokens or any functional-page theme styles.
- Reuse the existing `ThemeToggle`; do not duplicate theme persistence logic.
- Use `Bug` from `lucide-react` in the feedback button; do not add hand-authored SVG.
- Keep `StudentFlowStep` exactly `SETUP | IMPORT | REVIEW | ANALYZING | RESULT`.
- Respect `prefers-reduced-motion: reduce`.
- Keep all button text readable at `320px` viewport width with no horizontal overflow.
- The approved design is `docs/superpowers/specs/2026-07-29-course-planner-guidance-redesign-design.md`.

## File Map

- Create `apps/web/src/features/student-flow/PlannerLandingPage.tsx`: landing markup, start callback, feedback clipboard action, Toast lifecycle, and `ThemeToggle` composition.
- Create `apps/web/src/features/student-flow/PlannerLandingPage.test.tsx`: exact-copy, semantics, start, clipboard success/failure, repeated activation, timer, and unmount tests.
- Modify `apps/web/src/features/student-flow/StudentCoursePlanner.tsx`: add the independent landing gate and leave the existing course-flow state machine unchanged.
- Modify `apps/web/src/features/student-flow/StudentCoursePlanner.test.tsx`: cover the landing gate and adapt existing helpers to enter the unchanged flow.
- Modify `apps/web/src/features/student-flow/PlannerNavigation.test.tsx`: isolate navigation assertions from `StudentCoursePlanner` now that the planner initially renders the landing page.
- Modify `apps/web/src/app/globals.css`: add only `.planner-landing*` scoped styles, light landing tokens, entry motion, responsive rules, and reduced-motion rules.

---

### Task 1: Build The Static Landing Page And Scoped Visual System

**Files:**
- Create: `apps/web/src/features/student-flow/PlannerLandingPage.tsx`
- Create: `apps/web/src/features/student-flow/PlannerLandingPage.test.tsx`
- Modify: `apps/web/src/app/globals.css`

**Interfaces:**
- Consumes: `ThemeToggle()` from `./ThemeToggle`
- Produces: `export type PlannerLandingPageProps = { onStart: () => void }`
- Produces: `export function PlannerLandingPage({ onStart }: PlannerLandingPageProps): React.JSX.Element`
- Does not consume or produce any course-flow state.

- [ ] **Step 1: Write the failing landing-page structure test**

Create `PlannerLandingPage.test.tsx` with the exact content and semantics contract:

```tsx
import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, test, vi } from "vitest";

import { PlannerLandingPage } from "./PlannerLandingPage";

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe("PlannerLandingPage", () => {
  test("presents the approved introduction without a side image", async () => {
    const user = userEvent.setup();
    const onStart = vi.fn();
    render(<PlannerLandingPage onStart={onStart} />);

    expect(screen.getByText("NJAU 辅助指南")).toBeVisible();
    expect(
      screen.getByRole("heading", {
        level: 1,
        name: "南农选课辅助指南",
      }),
    ).toBeVisible();
    expect(
      screen.getByText(
        "帮你把培养方案、已修课程和当前选课状态放在一起，重点看自己需要选择的课程与学期建议。",
      ),
    ).toBeVisible();
    expect(
      screen.getByText(
        "本工具仅供规划参考，最终以学校培养方案和选课系统为准。",
      ),
    ).toBeVisible();
    expect(
      screen.getByRole("button", { name: "切换浅色或深色模式" }),
    ).toBeVisible();
    expect(
      screen.getByRole("button", { name: "反馈 / 报 Bug" }),
    ).toBeVisible();
    expect(screen.queryByRole("img")).not.toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "开始规划" }));
    expect(onStart).toHaveBeenCalledTimes(1);
  });
});
```

- [ ] **Step 2: Run the focused test and verify the red state**

Run:

```powershell
corepack pnpm --dir apps/web test -- PlannerLandingPage.test.tsx
```

Expected: FAIL because `./PlannerLandingPage` does not exist.

- [ ] **Step 3: Implement the minimal semantic component shell**

Create `PlannerLandingPage.tsx` as a client component. The feedback button is present but its behavior is added in Task 2.

```tsx
"use client";

import { Bug } from "lucide-react";

import { ThemeToggle } from "./ThemeToggle";

export type PlannerLandingPageProps = {
  onStart: () => void;
};

export function PlannerLandingPage({
  onStart,
}: PlannerLandingPageProps): React.JSX.Element {
  return (
    <div className="planner-landing">
      <header className="planner-landing-header">
        <p className="planner-landing-mark">NJAU 辅助指南</p>
        <div className="planner-landing-actions">
          <ThemeToggle />
          <button
            className="planner-landing-feedback"
            type="button"
          >
            <Bug aria-hidden="true" />
            反馈 / 报 Bug
          </button>
        </div>
      </header>

      <main className="planner-landing-main">
        <div className="planner-landing-content">
          <h1 className="planner-landing-title">南农选课辅助指南</h1>
          <p className="planner-landing-description">
            帮你把培养方案、已修课程和当前选课状态放在一起，重点看自己需要选择的课程与学期建议。
          </p>
          <button
            className="planner-landing-start"
            type="button"
            onClick={onStart}
          >
            开始规划
          </button>
          <p className="planner-landing-disclaimer">
            本工具仅供规划参考，最终以学校培养方案和选课系统为准。
          </p>
        </div>
      </main>
    </div>
  );
}
```

Do not add an `img`, illustration component, background image, route, or course-flow import.

- [ ] **Step 4: Add the scoped landing styles**

Append a landing-only section to `globals.css`. Do not edit existing `:root`, `:root[data-theme="light"]`, `.workspace-*`, `.planner-navigation*`, or dark token declarations.

```css
.planner-landing {
  --landing-page: var(--surface-page);
  --landing-surface: var(--surface-raised);
  --landing-text: var(--text-primary);
  --landing-secondary: var(--text-secondary);
  --landing-divider: var(--divider);
  --landing-accent: var(--action-bg);
  --landing-accent-hover: var(--action-bg);
  --landing-on-accent: var(--action-text);
  min-height: 100svh;
  overflow-x: hidden;
  background: var(--landing-page);
  color: var(--landing-text);
}

:root[data-theme="light"] .planner-landing {
  --landing-page: #f6f2ea;
  --landing-surface: #fcfaf6;
  --landing-text: #282620;
  --landing-secondary: #676259;
  --landing-divider: #d9d1c4;
  --landing-accent: #9b5a3c;
  --landing-accent-hover: #82472f;
  --landing-on-accent: #fffdf8;
}

.planner-landing-header {
  display: flex;
  width: min(1180px, 100%);
  min-height: 72px;
  margin: 0 auto;
  padding: 16px 32px;
  align-items: center;
  justify-content: space-between;
  gap: 24px;
  animation: planner-landing-enter 420ms cubic-bezier(0.22, 1, 0.36, 1) both;
}

.planner-landing-mark {
  min-width: 0;
  color: var(--landing-text);
  font-size: 15px;
  font-weight: 650;
  line-height: 1.4;
}

.planner-landing-actions {
  display: flex;
  flex: 0 0 auto;
  align-items: center;
  gap: 8px;
}

.planner-landing-feedback,
.planner-landing-start {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  border-radius: 6px;
  font-weight: 600;
  white-space: nowrap;
}

.planner-landing-feedback {
  min-height: 38px;
  padding: 0 12px;
  gap: 7px;
  border: 1px solid var(--landing-divider);
  background: var(--landing-surface);
  color: var(--landing-text);
  font-size: 13px;
}

.planner-landing-feedback svg {
  width: 16px;
  height: 16px;
}

.planner-landing-main {
  display: grid;
  min-height: calc(100svh - 72px);
  padding: 32px 24px 88px;
  place-items: center;
}

.planner-landing-content {
  display: grid;
  width: min(760px, 100%);
  justify-items: center;
  text-align: center;
  animation: planner-landing-enter 460ms 60ms cubic-bezier(0.22, 1, 0.36, 1) both;
}

.planner-landing-title {
  color: var(--landing-text);
  font-family: Georgia, "Songti SC", STSong, serif;
  font-size: 64px;
  font-weight: 400;
  line-height: 1.1;
  letter-spacing: 0;
}

.planner-landing-description {
  max-width: 680px;
  margin-top: 28px;
  color: var(--landing-secondary);
  font-size: 18px;
  line-height: 1.8;
}

.planner-landing-start {
  min-width: 152px;
  min-height: 48px;
  margin-top: 36px;
  padding: 0 24px;
  border: 1px solid var(--landing-accent);
  background: var(--landing-accent);
  color: var(--landing-on-accent);
  font-size: 15px;
  transition: background-color 160ms ease, border-color 160ms ease, transform 160ms ease;
}

.planner-landing-start:hover {
  border-color: var(--landing-accent-hover);
  background: var(--landing-accent-hover);
  transform: translateY(-1px);
}

.planner-landing-disclaimer {
  max-width: 620px;
  margin-top: 24px;
  color: var(--landing-secondary);
  font-size: 13px;
  line-height: 1.7;
}

.planner-landing-feedback:focus-visible,
.planner-landing-start:focus-visible {
  outline: 2px solid var(--landing-accent);
  outline-offset: 3px;
}

@keyframes planner-landing-enter {
  from {
    opacity: 0;
    transform: translateY(8px);
  }

  to {
    opacity: 1;
    transform: translateY(0);
  }
}

@media (max-width: 640px) {
  .planner-landing-header {
    min-height: 64px;
    padding: 12px 20px;
    gap: 12px;
  }

  .planner-landing-mark {
    font-size: 13px;
  }

  .planner-landing-feedback {
    padding: 0 10px;
    font-size: 12px;
  }

  .planner-landing-main {
    min-height: calc(100svh - 64px);
    padding: 28px 20px 64px;
  }

  .planner-landing-title {
    font-size: 42px;
  }

  .planner-landing-description {
    margin-top: 22px;
    font-size: 16px;
  }

  .planner-landing-start {
    width: min(100%, 280px);
  }
}

@media (max-width: 360px) {
  .planner-landing-header {
    align-items: flex-start;
  }

  .planner-landing-actions {
    gap: 4px;
  }

  .planner-landing-feedback {
    max-width: 104px;
    min-height: 40px;
    white-space: normal;
  }

  .planner-landing-title {
    font-size: 36px;
  }
}

@media (prefers-reduced-motion: reduce) {
  .planner-landing-header,
  .planner-landing-content {
    animation: none;
  }

  .planner-landing-feedback,
  .planner-landing-start {
    transition: none;
  }

  .planner-landing-start:hover {
    transform: none;
  }
}
```

- [ ] **Step 5: Run the focused test and verify the green state**

Run:

```powershell
corepack pnpm --dir apps/web test -- PlannerLandingPage.test.tsx
```

Expected: PASS with the exact copy, one level-one heading, theme toggle, feedback button, start callback, and no image role.

- [ ] **Step 6: Commit the standalone landing page**

```powershell
git add apps/web/src/features/student-flow/PlannerLandingPage.tsx apps/web/src/features/student-flow/PlannerLandingPage.test.tsx apps/web/src/app/globals.css
git commit -m "feat(web): add course planner landing page"
```

### Task 2: Add Clipboard Feedback And Accessible Toast Lifecycle

**Files:**
- Modify: `apps/web/src/features/student-flow/PlannerLandingPage.tsx`
- Modify: `apps/web/src/features/student-flow/PlannerLandingPage.test.tsx`
- Modify: `apps/web/src/app/globals.css`

**Interfaces:**
- Keeps: `PlannerLandingPage({ onStart })`
- Uses: `navigator.clipboard.writeText("duibuqiqinaide@gmail.com"): Promise<void>`
- Produces success status: `邮箱已复制，可用于提交反馈或 Bug。`
- Produces failure status: `复制失败，请手动使用 duibuqiqinaide@gmail.com。`
- Uses one `window.setTimeout` handle with a `2500ms` lifetime.

- [ ] **Step 1: Add failing success, replacement, expiry, failure, and cleanup tests**

Extend `PlannerLandingPage.test.tsx`:

```tsx
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, test, vi } from "vitest";

const feedbackEmail = "duibuqiqinaide@gmail.com";
const successMessage = "邮箱已复制，可用于提交反馈或 Bug。";
const failureMessage = `复制失败，请手动使用 ${feedbackEmail}。`;

function installClipboard(writeText: ReturnType<typeof vi.fn>) {
  Object.defineProperty(navigator, "clipboard", {
    configurable: true,
    value: { writeText },
  });
}

afterEach(() => {
  cleanup();
  vi.clearAllTimers();
  vi.useRealTimers();
  vi.restoreAllMocks();
});

test("copies the feedback email and replaces one polite Toast timer", async () => {
  vi.useFakeTimers();
  const writeText = vi.fn().mockResolvedValue(undefined);
  installClipboard(writeText);
  render(<PlannerLandingPage onStart={vi.fn()} />);

  const feedback = screen.getByRole("button", { name: "反馈 / 报 Bug" });
  fireEvent.click(feedback);
  await act(async () => Promise.resolve());

  expect(writeText).toHaveBeenCalledWith(feedbackEmail);
  expect(screen.getByRole("status")).toHaveTextContent(successMessage);
  expect(screen.getAllByRole("status")).toHaveLength(1);

  act(() => vi.advanceTimersByTime(2000));
  fireEvent.click(feedback);
  await act(async () => Promise.resolve());
  expect(screen.getAllByRole("status")).toHaveLength(1);

  act(() => vi.advanceTimersByTime(2499));
  expect(screen.getByRole("status")).toHaveTextContent(successMessage);
  act(() => vi.advanceTimersByTime(1));
  expect(screen.queryByRole("status")).not.toBeInTheDocument();
});

test("keeps the exact email visible when clipboard permission fails", async () => {
  const writeText = vi.fn().mockRejectedValue(new Error("denied"));
  installClipboard(writeText);
  render(<PlannerLandingPage onStart={vi.fn()} />);

  fireEvent.click(screen.getByRole("button", { name: "反馈 / 报 Bug" }));

  expect(await screen.findByRole("status")).toHaveTextContent(failureMessage);
});

test("clears the pending Toast timer on unmount", async () => {
  vi.useFakeTimers();
  const clearTimeoutSpy = vi.spyOn(window, "clearTimeout");
  installClipboard(vi.fn().mockResolvedValue(undefined));
  const view = render(<PlannerLandingPage onStart={vi.fn()} />);

  fireEvent.click(screen.getByRole("button", { name: "反馈 / 报 Bug" }));
  await act(async () => Promise.resolve());
  view.unmount();

  expect(clearTimeoutSpy).toHaveBeenCalled();
});
```

Keep the imports deduplicated when merging these tests with Task 1.

- [ ] **Step 2: Run the focused test and verify the red state**

Run:

```powershell
corepack pnpm --dir apps/web test -- PlannerLandingPage.test.tsx
```

Expected: FAIL because the feedback button does not call the Clipboard API and no `role="status"` Toast exists.

- [ ] **Step 3: Implement one feedback timer and guarded clipboard result**

Add `useEffect`, `useRef`, and `useState` to `PlannerLandingPage.tsx`:

```tsx
const feedbackEmail = "duibuqiqinaide@gmail.com";
const feedbackSuccess = "邮箱已复制，可用于提交反馈或 Bug。";
const feedbackFailure = `复制失败，请手动使用 ${feedbackEmail}。`;
const toastDurationMs = 2500;

const [toast, setToast] = useState<string | null>(null);
const toastTimerRef = useRef<number | null>(null);

function replaceToast(message: string) {
  if (toastTimerRef.current !== null) {
    window.clearTimeout(toastTimerRef.current);
  }
  setToast(message);
  toastTimerRef.current = window.setTimeout(() => {
    toastTimerRef.current = null;
    setToast(null);
  }, toastDurationMs);
}

async function copyFeedbackEmail() {
  try {
    await navigator.clipboard.writeText(feedbackEmail);
    replaceToast(feedbackSuccess);
  } catch {
    replaceToast(feedbackFailure);
  }
}

useEffect(() => {
  return () => {
    if (toastTimerRef.current !== null) {
      window.clearTimeout(toastTimerRef.current);
    }
  };
}, []);
```

Bind `onClick={() => void copyFeedbackEmail()}` to the feedback button. Render exactly one live region as the last child of `.planner-landing`:

```tsx
{toast ? (
  <div
    aria-live="polite"
    className="planner-landing-toast"
    role="status"
  >
    {toast}
  </div>
) : null}
```

Do not focus the Toast and do not add a server request or `mailto:` navigation.

- [ ] **Step 4: Add scoped Toast CSS**

Add:

```css
.planner-landing-toast {
  position: fixed;
  z-index: 50;
  top: 84px;
  right: max(20px, calc((100vw - 1180px) / 2 + 32px));
  max-width: min(360px, calc(100vw - 40px));
  padding: 11px 14px;
  border: 1px solid var(--landing-divider);
  border-radius: 6px;
  background: var(--landing-surface);
  box-shadow: 0 12px 32px rgb(40 38 32 / 12%);
  color: var(--landing-text);
  font-size: 13px;
  line-height: 1.5;
  animation: planner-landing-toast-enter 180ms ease-out both;
}

@keyframes planner-landing-toast-enter {
  from {
    opacity: 0;
    transform: translateY(-6px);
  }

  to {
    opacity: 1;
    transform: translateY(0);
  }
}

@media (max-width: 640px) {
  .planner-landing-toast {
    top: 72px;
    right: 20px;
  }
}

@media (prefers-reduced-motion: reduce) {
  .planner-landing-toast {
    animation: none;
  }
}
```

- [ ] **Step 5: Run the feedback tests and verify the green state**

Run:

```powershell
corepack pnpm --dir apps/web test -- PlannerLandingPage.test.tsx
```

Expected: PASS. The exact email is copied, one Toast is reused, the timer restarts, success expires after `2500ms`, failure exposes the email, and unmount clears the timer.

- [ ] **Step 6: Commit feedback behavior**

```powershell
git add apps/web/src/features/student-flow/PlannerLandingPage.tsx apps/web/src/features/student-flow/PlannerLandingPage.test.tsx apps/web/src/app/globals.css
git commit -m "feat(web): add landing feedback copy"
```

### Task 3: Gate The Existing Planner Behind The Landing Page

**Files:**
- Modify: `apps/web/src/features/student-flow/StudentCoursePlanner.tsx`
- Modify: `apps/web/src/features/student-flow/StudentCoursePlanner.test.tsx`
- Modify: `apps/web/src/features/student-flow/PlannerNavigation.test.tsx`

**Interfaces:**
- Consumes: `PlannerLandingPage({ onStart: () => void })`
- Adds local state: `const [hasStarted, setHasStarted] = useState(false)`
- Keeps `StudentFlowStep` and every existing course-flow callback unchanged.
- Keeps program loading on mount unchanged.

- [ ] **Step 1: Add the failing landing-gate integration test**

At the start of the `student course planner` describe block, replace the initial-navigation assumption with:

```tsx
test("starts on the introduction and enters the unchanged setup flow", async () => {
  const user = userEvent.setup();
  const { loadPrograms } = renderPlanner();

  expect(
    screen.getByRole("heading", {
      level: 1,
      name: "南农选课辅助指南",
    }),
  ).toBeVisible();
  expect(
    screen.queryByRole("navigation", { name: "课程规划步骤" }),
  ).not.toBeInTheDocument();
  expect(loadPrograms).toHaveBeenCalledTimes(1);

  await user.click(screen.getByRole("button", { name: "开始规划" }));
  await screen.findByRole("option", {
    name: "生态学 · 2024级 · 2024版",
  });

  expect(
    screen.getByRole("navigation", { name: "课程规划步骤" }),
  ).toBeInTheDocument();
  expect(screen.getByText("设置")).toHaveAttribute("aria-current", "step");
  expect(
    screen.queryByRole("heading", {
      level: 1,
      name: "南农选课辅助指南",
    }),
  ).not.toBeInTheDocument();
  expect(screen.queryAllByRole("main")).toHaveLength(1);
});
```

Update the shared setup helper so all existing workflow tests explicitly enter through the new page:

```tsx
async function startPlanner(user: ReturnType<typeof userEvent.setup>) {
  const start = screen.queryByRole("button", { name: "开始规划" });
  if (start) await user.click(start);
}

async function continueSetup(user: ReturnType<typeof userEvent.setup>) {
  await startPlanner(user);
  await screen.findByRole("option", {
    name: "生态学 · 2024级 · 2024版",
  });
  await user.selectOptions(
    screen.getByLabelText("培养方案"),
    "ecology-2024",
  );
  await user.click(screen.getByLabelText("未发生转专业"));
  await user.click(screen.getByRole("button", { name: "继续" }));
  await screen.findByRole("button", { name: "确认测试课程" });
}
```

In one existing restart test, after clicking `重新开始`, add:

```tsx
expect(screen.getByText("设置")).toHaveAttribute("aria-current", "step");
expect(
  screen.queryByRole("heading", {
    level: 1,
    name: "南农选课辅助指南",
  }),
).not.toBeInTheDocument();
```

This locks the approved rule that restart returns to `SETUP`, not the introduction.

- [ ] **Step 2: Isolate the navigation unit test**

In `PlannerNavigation.test.tsx`, change the first test to render the component it is testing:

```tsx
render(<PlannerNavigation step="SETUP" />);

expect(screen.getByRole("navigation")).toHaveAccessibleName();
expect(screen.getByText("南农课程指南")).toBeVisible();
expect(screen.getByText("NJAU COURSE PLANNER")).toBeVisible();
expect(screen.getByText("设置")).toHaveAttribute("aria-current", "step");
```

Remove the now-unneeded `StudentCoursePlanner` import only if no other test in that file consumes it.

- [ ] **Step 3: Run the focused integration tests and verify the red state**

Run:

```powershell
corepack pnpm --dir apps/web test -- StudentCoursePlanner.test.tsx PlannerNavigation.test.tsx PlannerLandingPage.test.tsx
```

Expected: FAIL because `StudentCoursePlanner` immediately renders `PlannerNavigation` and `StudentSetupPanel`.

- [ ] **Step 4: Add the minimal independent start gate**

Import the landing component:

```tsx
import { PlannerLandingPage } from "./PlannerLandingPage";
```

Add state beside the existing flow state:

```tsx
const [hasStarted, setHasStarted] = useState(false);
const [step, setStep] = useState<StudentFlowStep>("SETUP");
```

Before the existing planner return, add:

```tsx
if (!hasStarted) {
  return (
    <div
      ref={rootRef}
      id="student-course-planner"
      className="workspace-app min-h-screen"
    >
      <PlannerLandingPage onStart={() => setHasStarted(true)} />
    </div>
  );
}
```

Do not:

- add `WELCOME` to `StudentFlowStep`;
- move or rewrite program-loading effects;
- change `restart()`;
- change setup/import/review/analysis/result props;
- persist `hasStarted` in local storage;
- add routing.

- [ ] **Step 5: Run focused tests and verify the green state**

Run:

```powershell
corepack pnpm --dir apps/web test -- StudentCoursePlanner.test.tsx PlannerNavigation.test.tsx PlannerLandingPage.test.tsx
```

Expected: PASS. The landing page is initial, program loading remains one call, start enters setup, existing helpers reach every later step, and restart stays in setup.

- [ ] **Step 6: Commit the planner integration**

```powershell
git add apps/web/src/features/student-flow/StudentCoursePlanner.tsx apps/web/src/features/student-flow/StudentCoursePlanner.test.tsx apps/web/src/features/student-flow/PlannerNavigation.test.tsx
git commit -m "feat(web): open planner from introduction"
```

### Task 4: Run Full Verification And Visual Acceptance

**Files:**
- Verify: `apps/web/src/features/student-flow/PlannerLandingPage.tsx`
- Verify: `apps/web/src/features/student-flow/PlannerLandingPage.test.tsx`
- Verify: `apps/web/src/features/student-flow/StudentCoursePlanner.tsx`
- Verify: `apps/web/src/features/student-flow/StudentCoursePlanner.test.tsx`
- Verify: `apps/web/src/features/student-flow/PlannerNavigation.test.tsx`
- Verify: `apps/web/src/app/globals.css`

**Interfaces:**
- No new interface is produced.
- This task confirms the implementation satisfies the design without changing course behavior or backend code.

- [ ] **Step 1: Run the complete frontend test suite**

Run:

```powershell
corepack pnpm --dir apps/web test
```

Expected: every Vitest file passes with no unhandled rejection, fake-timer leak, or React state-update warning.

- [ ] **Step 2: Run lint**

Run:

```powershell
corepack pnpm --dir apps/web lint
```

Expected: exit code `0` with no ESLint errors.

- [ ] **Step 3: Run the production build**

Run:

```powershell
corepack pnpm --dir apps/web build
```

Expected: exit code `0`; Next.js successfully builds `/`, `/_not-found`, `/internal/local-import`, and `/internal/rule-check`.

- [ ] **Step 4: Verify the change boundary**

Run:

```powershell
git diff --check
git status --short
git diff --name-only HEAD~3..HEAD
```

Expected:

- no whitespace errors;
- only the six files in this plan are modified across the three feature commits;
- no file under `apps/api`, `data`, database migrations, or generated API contracts changed.

- [ ] **Step 5: Start the local services for browser inspection**

On this Windows environment, TCP `3200` is reserved, so use the verified fallback `3230`.

Terminal 1:

```powershell
docker compose up -d postgres
uv run --directory apps/api alembic -c alembic.ini upgrade head
uv run --directory apps/api python -m app.services.seed_rules
$env:NJAU_CORS_ORIGINS='["http://127.0.0.1:3230","http://127.0.0.1:3200","http://localhost:3000"]'
uv run --directory apps/api uvicorn app.main:app --host 127.0.0.1 --port 8000
```

Terminal 2:

```powershell
corepack pnpm --dir apps/web dev --hostname 127.0.0.1 --port 3230
```

Expected:

- `http://127.0.0.1:8000/api/v1/health` returns `{"status":"ok"}`;
- `http://127.0.0.1:3230/` returns HTTP `200`.

- [ ] **Step 6: Inspect desktop light and dark modes**

Open `http://127.0.0.1:3230/` at `1440x900`.

Verify in light mode:

- upper-left mark is visible;
- theme and feedback buttons remain in the upper-right;
- the title, description, start button, and disclaimer form one centered column;
- no right-side image, gradient, orb, nested card, or horizontal overflow exists;
- the warm palette is limited to the landing page;
- focus outlines are visible when tabbing;
- feedback copies the exact email and shows one success Toast;
- the Toast does not move focus and disappears after about `2.5s`.

Switch to dark mode and verify:

- existing dark page/background/text/action tokens are used;
- no new light token leaks into dark mode;
- clicking `开始规划` preserves dark mode and opens the unchanged setup page.

- [ ] **Step 7: Inspect mobile and reduced-motion layouts**

Inspect at `375x812` and `320x800`.

Verify:

- the mark and both upper-right controls fit without overlap;
- “反馈 / 报 Bug” remains readable;
- the title wraps cleanly;
- the description, button, and disclaimer stay inside the viewport;
- `document.documentElement.scrollWidth === document.documentElement.clientWidth`;
- the Toast fits within `20px` side insets;
- the start button remains at most `280px` wide;
- there is exactly one `main` element.

Emulate `prefers-reduced-motion: reduce` and reload. Verify the header, content, and Toast appear without translation or transition while all interactions remain functional.

- [ ] **Step 8: Check browser runtime health**

Verify:

- no console errors;
- no failed frontend requests after clicking `开始规划`;
- `GET /api/v1/programs` succeeds;
- clipboard failure simulation shows the fallback email instead of throwing;
- returning through existing workflow controls never renders the landing page unless the browser is refreshed.

- [ ] **Step 9: Record final evidence without creating another commit**

Report:

- focused test command and result;
- full test command and total passing tests;
- lint result;
- build result;
- desktop/mobile/reduced-motion inspection result;
- final three commit SHAs;
- confirmation that no backend or course-function files changed.

Do not create a fourth empty or verification-only commit. Do not push until the user explicitly requests publication.

### Task 5: Simplify Setup And Add Previous/Next Navigation

**Files:**
- Modify: `apps/web/src/features/student-flow/StudentSetupPanel.tsx`
- Modify: `apps/web/src/features/student-flow/StudentSetupPanel.test.tsx`
- Modify: `apps/web/src/features/student-flow/StudentCoursePlanner.tsx`
- Modify: `apps/web/src/features/student-flow/StudentCoursePlanner.test.tsx`

**Contract:**
- Add `onBack: () => void` to `StudentSetupPanel`.
- Remove the complete `课程关系` aside and its `Network`, `GraduationCap`, and `PlannerLineArt` dependencies.
- Keep the top privacy notice and every left-side form field.
- Rename the submit action from `继续` to `下一步`; add a non-submit `上一步`.
- `StudentCoursePlanner` maps setup `onBack` to `setHasStarted(false)`. `restart()` remains unchanged.

- [ ] Add failing component tests asserting that `课程关系` and its details are absent, `上一步` calls `onBack`, and valid `下一步` emits the same `StudentProfile`.
- [ ] Add a failing integration test asserting 首页 → 设置页 → 上一步 → 首页, while the existing restart test remains on 设置页.
- [ ] Implement the minimal prop, layout, imports, and button changes.
- [ ] Run `corepack pnpm --dir apps/web test -- StudentSetupPanel.test.tsx StudentCoursePlanner.test.tsx`.
- [ ] Commit as `feat(web): simplify planner setup navigation`.

### Task 6: Preserve Complete Course-System Labels And Ecology Course Group

**Files to confirm during implementation:**
- Modify: `apps/web/src/features/local-import/course-system-normalizer.ts`
- Modify: `apps/web/src/features/local-import/course-system-normalizer.test.ts`
- Modify only the authoritative published program/lexicon files demonstrated by failing tests.
- Modify related seed/parser tests when published data changes.

**Contract:**
- Canonical outputs are `专业核心课`, `专业基础课`, and `学科技术课`.
- Truncated OCR inputs `专业核心`, `专业基础`, and `学科技术` normalize to those complete labels.
- `植物生态学` in the 2024 ecology program retains `学术研究类课程组` from the curriculum source.
- No score-based behavior and no course-code requirement is introduced.

- [ ] Inspect the normalizer, OCR vocabulary generation, published ecology program data, parser/import scripts, and existing tests.
- [ ] Add failing normalization tests for exact and truncated forms of all three labels.
- [ ] Add a failing data/seed regression test that locates `植物生态学` and asserts the `学术研究类课程组` association.
- [ ] Implement the smallest deterministic normalization and data correction supported by the curriculum source.
- [ ] Run focused frontend normalization/OCR tests and related API seed/parser tests.
- [ ] Commit as `fix(import): preserve complete course-system labels`.

### Task 7: Representative Sample And Publication Acceptance

- [ ] Use the user-provided sample images that contain real course rows to exercise the existing import flow; verify long course names, credits, academic-term handling, and course-system labels without exposing personal data.
- [ ] Run complete frontend tests, relevant API tests, ESLint, Next.js build, and `git diff --check`.
- [ ] Start the local site and inspect desktop `1440x900`, mobile `375x812` and `320x800`, light/dark modes, reduced motion, feedback Toast, 首页 → 设置 → 上一步/下一步, and one representative screenshot import.
- [ ] Confirm only the approved A/B/C scope is present in the worktree.
- [ ] Commit any final test-only corrections, push the current `codex/` branch, and create or update a ready-for-review PR with a clear summary, validation evidence, and no sensitive sample content.

## Execution Handoff

Plan complete and saved to `docs/superpowers/plans/2026-07-29-course-planner-landing-page.md`.

Execution options:

1. **Subagent-Driven (recommended):** use `superpowers:subagent-driven-development`, dispatch a fresh implementation worker for each task, and review specification compliance and code quality between tasks.
2. **Inline Execution:** use `superpowers:executing-plans`, execute the tasks in this project with review checkpoints after each feature commit.

The smallest recommended next action is option 1, beginning with Task 1 only.
