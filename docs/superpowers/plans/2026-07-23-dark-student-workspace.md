# Dark Student Workspace Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Turn the planner into a dark-only Claude-inspired student workspace with accessible dropdown navigation, restrained motion, and static academic line illustrations.

**Architecture:** Global CSS variables define one dark visual system. A focused shell layer owns navigation and decorative assets, while existing student-flow components consume semantic CSS classes so operational behavior remains unchanged.

**Tech Stack:** React 19, Next.js 16, Tailwind CSS 4, lucide-react, CSS animations, Vitest, Testing Library

## Global Constraints

- The application is dark-only; do not add theme switching or light-theme tokens.
- Use `lucide-react` for command and status icons.
- Keep radii between 6px and 8px.
- Do not nest cards or place illustrations behind course data.
- Letter spacing is `0`.
- Disable decorative motion under `prefers-reduced-motion: reduce`.
- Mobile navigation must work by click and keyboard; hover is desktop enhancement only.

---

### Task 1: Establish Dark Tokens And Typography

**Files:**
- Modify: `apps/web/src/app/globals.css`
- Modify: `apps/web/src/app/layout.tsx`
- Test: `apps/web/src/app/layout.test.ts`

**Interfaces:**
- Produces: CSS variables `--surface-page`, `--surface-raised`, `--surface-menu`, `--text-primary`, `--text-secondary`, `--text-muted`, `--divider`, `--action-bg`, and `--action-text`

- [ ] **Step 1: Add layout contract assertions**

Assert that the HTML remains `lang="zh-CN"`, body uses the dark application class, and no theme toggle script or light-mode class is present.

- [ ] **Step 2: Run the layout test and verify failure**

Run: `corepack pnpm --dir apps/web test -- layout.test.ts`

Expected: FAIL because the dark application class is missing.

- [ ] **Step 3: Add the dark token system**

Define the exact approved colors:

```css
:root {
  --surface-page: #171715;
  --surface-raised: #1c1c1a;
  --surface-menu: #222220;
  --text-primary: #f1f0eb;
  --text-secondary: #a09e97;
  --text-muted: #79776f;
  --divider: #393833;
  --action-bg: #e8e4dc;
  --action-text: #1b1b19;
  color-scheme: dark;
}
```

Set body background/text from these variables. Keep the existing Chinese serif stack for `.editorial-heading`, set `letter-spacing: 0`, and add shared focus-visible styling.

- [ ] **Step 4: Run layout test and lint CSS through the app lint command**

Run: `corepack pnpm --dir apps/web test -- layout.test.ts`

Expected: PASS.

- [ ] **Step 5: Commit tokens**

```bash
git add apps/web/src/app/globals.css apps/web/src/app/layout.tsx apps/web/src/app/layout.test.ts
git commit -m "style: establish dark workspace tokens"
```

### Task 2: Build Accessible Hover And Click Navigation

**Files:**
- Create: `apps/web/src/features/student-flow/PlannerNavigation.tsx`
- Create: `apps/web/src/features/student-flow/PlannerNavigation.test.tsx`
- Modify: `apps/web/src/features/student-flow/StudentCoursePlanner.tsx`

**Interfaces:**
- Consumes: `step: StudentFlowStep`
- Produces: `PlannerNavigation({ step })`

- [ ] **Step 1: Write keyboard and mobile interaction tests**

Assert the `培养方案` button has `aria-expanded="false"`, opens on click, closes on Escape, and reveals `方案导入`, `课程体系`, and `毕业要求`. Assert the current workflow step keeps `aria-current="step"`.

- [ ] **Step 2: Run the navigation test and verify failure**

Run: `corepack pnpm --dir apps/web test -- PlannerNavigation.test.tsx`

Expected: FAIL because the extracted navigation does not exist.

- [ ] **Step 3: Implement the navigation**

Create a client component with this public contract:

```tsx
export function PlannerNavigation({ step }: { step: StudentFlowStep }) {
  const [openMenu, setOpenMenu] = useState<"PLAN" | "ANALYSIS" | null>(null);
  // Buttons use aria-expanded/aria-controls. Escape and focus-out close the menu.
}
```

Use `ChevronDown` and `LockKeyhole` from `lucide-react`. Desktop CSS opens the focused/hovered menu with opacity and `translateY(-8px)` transitions; React state provides click/mobile behavior. Keep all destinations as buttons unless a real route exists.

- [ ] **Step 4: Run navigation and planner tests**

Run: `corepack pnpm --dir apps/web test -- PlannerNavigation.test.tsx StudentCoursePlanner.test.tsx`

Expected: PASS.

- [ ] **Step 5: Commit navigation**

```bash
git add apps/web/src/features/student-flow/PlannerNavigation.tsx apps/web/src/features/student-flow/PlannerNavigation.test.tsx apps/web/src/features/student-flow/StudentCoursePlanner.tsx
git commit -m "feat: add accessible planner navigation"
```

### Task 3: Apply The Dark Operational Layout

**Files:**
- Modify: `apps/web/src/features/student-flow/StudentCoursePlanner.tsx`
- Modify: `apps/web/src/features/student-flow/StudentSetupPanel.tsx`
- Modify: `apps/web/src/features/local-import/LocalCourseImportPanel.tsx`
- Modify: `apps/web/src/features/student-flow/CourseStatusReview.tsx`
- Modify: `apps/web/src/features/student-flow/AnalysisDashboard.tsx`
- Modify: `apps/web/src/features/student-flow/OfferingSuggestions.tsx`
- Test: existing component tests beside each file

**Interfaces:**
- Consumes: approved global tokens
- Produces: stable dark layouts for SETUP, IMPORT, REVIEW, ANALYZING, and RESULT

- [ ] **Step 1: Add high-signal visual contract assertions**

In each component test, assert the main region has the semantic dark surface class, inputs use the shared `workspace-input` class, and the primary action uses `workspace-primary-action`. Do not assert raw Tailwind color strings.

- [ ] **Step 2: Run student-flow tests and verify failure**

Run: `corepack pnpm --dir apps/web test -- StudentSetupPanel.test.tsx LocalCourseImportPanel.test.tsx CourseStatusReview.test.tsx AnalysisDashboard.test.tsx OfferingSuggestions.test.tsx`

Expected: FAIL because semantic dark classes do not exist.

- [ ] **Step 3: Replace hard-coded light colors with semantic classes**

Add reusable classes in `globals.css`:

```css
.workspace-surface { background: var(--surface-page); color: var(--text-primary); }
.workspace-divider { border-color: var(--divider); }
.workspace-input { border: 1px solid #4a4943; background: var(--surface-raised); color: var(--text-primary); }
.workspace-primary-action { border-radius: 6px; background: var(--action-bg); color: var(--action-text); }
.workspace-secondary-text { color: var(--text-secondary); }
```

Refactor the listed components to use these classes. Keep data sections full-width with border separators. Error states use muted brick text/borders without returning to white panels.

- [ ] **Step 4: Run all component tests**

Run: `corepack pnpm test:web`

Expected: PASS.

- [ ] **Step 5: Commit the dark layouts**

```bash
git add apps/web/src/app/globals.css apps/web/src/features/student-flow apps/web/src/features/local-import/LocalCourseImportPanel.tsx apps/web/src/features/local-import/LocalCourseImportPanel.test.tsx
git commit -m "style: convert planner flow to dark workspace"
```

### Task 4: Add Purposeful Micro-Motion

**Files:**
- Create: `apps/web/src/components/MotionStatusIcon.tsx`
- Create: `apps/web/src/components/MotionStatusIcon.test.tsx`
- Modify: `apps/web/src/app/globals.css`
- Modify: `apps/web/src/features/local-import/LocalCourseImportPanel.tsx`
- Modify: `apps/web/src/features/student-flow/AnalysisDashboard.tsx`

**Interfaces:**
- Produces: `MotionStatusIcon({ kind: "NOTICE" | "UPLOAD" | "COMPLETE", active, label })`

- [ ] **Step 1: Write semantic icon tests**

Assert that a provided label produces `role="img"` with that accessible name, while an omitted label produces `aria-hidden="true"`. Assert each kind uses the matching Lucide icon and stable motion class.

- [ ] **Step 2: Run the icon test and verify failure**

Run: `corepack pnpm --dir apps/web test -- MotionStatusIcon.test.tsx`

Expected: FAIL because the component does not exist.

- [ ] **Step 3: Implement icons and CSS motion**

Map `NOTICE` to `Megaphone`, `UPLOAD` to `CloudUpload`, and `COMPLETE` to `BookOpenCheck`. Apply one-shot classes only when `active` changes. Define 500-850ms keyframes for tilt, rise, and check-in, plus:

```css
@media (prefers-reduced-motion: reduce) {
  .motion-status-icon,
  .planner-step-enter,
  .planner-dropdown {
    animation: none !important;
    transition-duration: 0.01ms !important;
  }
}
```

- [ ] **Step 4: Run motion and consuming component tests**

Run: `corepack pnpm --dir apps/web test -- MotionStatusIcon.test.tsx LocalCourseImportPanel.test.tsx AnalysisDashboard.test.tsx`

Expected: PASS.

- [ ] **Step 5: Commit motion**

```bash
git add apps/web/src/components/MotionStatusIcon.tsx apps/web/src/components/MotionStatusIcon.test.tsx apps/web/src/app/globals.css apps/web/src/features/local-import/LocalCourseImportPanel.tsx apps/web/src/features/student-flow/AnalysisDashboard.tsx
git commit -m "feat: add restrained planner motion"
```

### Task 5: Add Static Line Illustrations And Verify Responsive Layout

**Files:**
- Create: `apps/web/src/components/PlannerIllustration.tsx`
- Create: `apps/web/src/components/PlannerIllustration.test.tsx`
- Modify: `apps/web/src/features/student-flow/StudentSetupPanel.tsx`
- Modify: `apps/web/src/features/local-import/LocalCourseImportPanel.tsx`
- Modify: `apps/web/src/features/student-flow/AnalysisDashboard.tsx`
- Create: `docs/verification/phase-4-dark-workspace-browser.md`

**Interfaces:**
- Produces: `PlannerIllustration({ kind: "ECOLOGY" | "TRANSCRIPT" | "PATH" | "GENERAL_EDUCATION" })`

- [ ] **Step 1: Write illustration contract tests**

Assert every illustration wrapper has `aria-hidden="true"`, cannot receive focus, uses `pointer-events-none`, and is hidden under the approved mobile breakpoint.

- [ ] **Step 2: Run the illustration test and verify failure**

Run: `corepack pnpm --dir apps/web test -- PlannerIllustration.test.tsx`

Expected: FAIL because the component does not exist.

- [ ] **Step 3: Implement low-contrast line art**

Compose each illustration from non-interactive Lucide line icons and simple CSS divider paths. Use `stroke-current`, `opacity-20`, stable dimensions, and `hidden md:block`. Place illustrations only in empty introduction/empty-state/result-aside space.

- [ ] **Step 4: Run automated verification**

Run: `corepack pnpm test:web`

Expected: PASS.

Run: `corepack pnpm lint:web`

Expected: exit 0.

Run: `corepack pnpm build:web`

Expected: production build succeeds.

- [ ] **Step 5: Run browser verification and record evidence**

Start or reuse the web server, then inspect `1280x800`, `390x844`, and `360x800`. Verify no horizontal overflow, dropdown keyboard/click behavior, separate screenshot imports, final review, reduced-motion compatibility, and non-overlapping illustrations. Record the checked URLs, viewport sizes, and outcomes in `docs/verification/phase-4-dark-workspace-browser.md`.

- [ ] **Step 6: Commit the illustrations and verification**

```bash
git add apps/web/src/components/PlannerIllustration.tsx apps/web/src/components/PlannerIllustration.test.tsx apps/web/src/features/student-flow/StudentSetupPanel.tsx apps/web/src/features/local-import/LocalCourseImportPanel.tsx apps/web/src/features/student-flow/AnalysisDashboard.tsx docs/verification/phase-4-dark-workspace-browser.md
git commit -m "feat: add planner line illustrations"
```

