# Persistent Transcript Import Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Support separate transcript screenshot selections in one browser-local OCR session and move ordinary course correction to the existing final review step.

**Architecture:** `CourseOcrSession` owns one trusted header layout for its lifetime. A new local import session owns the OCR worker plus monotonic file/image indexes, while `LocalCourseImportPanel` accumulates safe results and sends candidates to `CourseStatusReview` for the only normal editing pass.

**Tech Stack:** TypeScript, React 19, Next.js 16, Tesseract.js 7, Vitest, Testing Library

## Global Constraints

- Every imported row uses source `COMPLETED`.
- Grade values and course codes are never parsed, displayed, or analyzed.
- Transcript files and OCR output remain in browser memory and are never uploaded.
- Existing uncommitted OCR work must be preserved and extended, not replaced.
- A first usable screenshot without a table header produces `OCR_HEADER_REQUIRED`.
- Ordinary OCR confidence warnings do not block the final confirmation command.

---

### Task 1: Persist Trusted OCR Layout For The Session Lifetime

**Files:**
- Modify: `apps/web/src/features/local-import/ocr-worker.ts`
- Test: `apps/web/src/features/local-import/ocr-worker.test.ts`

**Interfaces:**
- Produces: `CourseOcrSession.hasTrustedLayout(): boolean`
- Produces: `recognizeBatch(...)` that reuses layout across calls and clears it only during `terminate()`

- [ ] **Step 1: Replace the cross-call reset test with persistent-layout tests**

Add a test that calls `recognizeBatch` first with header words and then with continuation words. Assert that the second call contains the continuation candidate and `session.hasTrustedLayout()` is `true`. Add a termination assertion:

```ts
expect(session.hasTrustedLayout()).toBe(true);
await session.terminate();
expect(session.hasTrustedLayout()).toBe(false);
```

- [ ] **Step 2: Run the focused test and verify the old implementation fails**

Run: `corepack pnpm --dir apps/web test -- ocr-worker.test.ts`

Expected: FAIL because separate calls discard `layout` and `hasTrustedLayout` does not exist.

- [ ] **Step 3: Move layout state outside `recognizeBatch`**

Use this session shape:

```ts
export interface CourseOcrSession {
  recognize(/* existing arguments */): Promise<Readonly<LocalImportResult>>;
  recognizeBatch(/* existing arguments */): Promise<Readonly<LocalImportResult>>;
  hasTrustedLayout(): boolean;
  terminate(): Promise<void>;
}

let trustedLayout: TrustedOcrLayout | undefined;

async function recognizeBatch(images, source) {
  const results: LocalImportResult[] = [];
  for (const item of images) {
    const projection = projectOcrWordBatch(
      words,
      source,
      item.fileIndex,
      item.imageIndex,
      trustedLayout,
    );
    trustedLayout = projection.nextLayout;
    results.push(projection.result);
  }
  return mergeLocalImportResults(results);
}
```

Set `trustedLayout = undefined` inside `terminate()` before awaiting engine termination. Do not clear it in `recognizeBatch`.

- [ ] **Step 4: Run the focused test**

Run: `corepack pnpm --dir apps/web test -- ocr-worker.test.ts`

Expected: PASS.

- [ ] **Step 5: Commit the session behavior**

```bash
git add apps/web/src/features/local-import/ocr-worker.ts apps/web/src/features/local-import/ocr-worker.test.ts
git commit -m "feat: persist transcript OCR layout"
```

### Task 2: Add A Browser-Local Import Session Coordinator

**Files:**
- Modify: `apps/web/src/features/local-import/import-local-file.ts`
- Test: `apps/web/src/features/local-import/import-local-file.test.ts`

**Interfaces:**
- Produces: `LocalCourseImportSession.append(files, options)`
- Produces: `LocalCourseImportSession.hasTrustedHeader()`
- Produces: `LocalCourseImportSession.terminate()`
- Produces: `createLocalCourseImportSession(overrides?)`

- [ ] **Step 1: Write coordinator tests**

Create a fake `CourseOcrSession` and assert that two separate `append` calls use the same object, advance `fileIndex`, and terminate once. Add this interface to the test fixture:

```ts
const ocr = {
  recognize: vi.fn(),
  recognizeBatch: vi.fn()
    .mockResolvedValueOnce(firstResult)
    .mockResolvedValueOnce(secondResult),
  hasTrustedLayout: vi.fn(() => true),
  terminate: vi.fn().mockResolvedValue(undefined),
};
```

Also test that an image-only append with no candidates, no trusted layout, and warning code `OCR_COURSE_HEADERS_NOT_FOUND` rejects with `{ code: "OCR_HEADER_REQUIRED" }` while leaving the session reusable.

- [ ] **Step 2: Run the focused test and verify failure**

Run: `corepack pnpm --dir apps/web test -- import-local-file.test.ts`

Expected: FAIL because the coordinator and error code do not exist.

- [ ] **Step 3: Implement the coordinator**

Extend `LocalFileImportErrorCode` with `OCR_HEADER_REQUIRED` and add:

```ts
export interface LocalCourseImportSession {
  append(
    files: readonly File[],
    options?: { signal?: AbortSignal },
  ): Promise<Readonly<LocalImportResult>>;
  hasTrustedHeader(): boolean;
  terminate(): Promise<void>;
}

export function createLocalCourseImportSession(
  overrides: Partial<LocalFileImportDependencies> = {},
): LocalCourseImportSession;
```

The returned object lazily creates one OCR session, tracks `nextFileIndex` and `nextImageIndex`, revokes every object URL after each append, and does not terminate OCR between appends. `terminate()` is idempotent. `importLocalCourseFiles` remains as a compatibility wrapper that creates a coordinator, appends once, and terminates in `finally`.

- [ ] **Step 4: Run local-import tests**

Run: `corepack pnpm --dir apps/web test -- import-local-file.test.ts ocr-worker.test.ts`

Expected: PASS.

- [ ] **Step 5: Commit the coordinator**

```bash
git add apps/web/src/features/local-import/import-local-file.ts apps/web/src/features/local-import/import-local-file.test.ts
git commit -m "feat: add persistent local import session"
```

### Task 3: Simplify The Import Panel And Accumulate Selections

**Files:**
- Modify: `apps/web/src/features/local-import/LocalCourseImportPanel.tsx`
- Modify: `apps/web/src/features/local-import/LocalCourseImportPanel.test.tsx`
- Reuse: `apps/web/src/features/local-import/merge-results.ts`

**Interfaces:**
- Consumes: `createLocalCourseImportSession()` and `LocalCourseImportSession`
- Produces: `onConfirm(aggregate.candidates)` after one final import confirmation

- [ ] **Step 1: Write interaction tests**

Cover these visible behaviors:

```ts
expect(screen.queryByText("本学期已选")).not.toBeInTheDocument();
expect(screen.queryByLabelText("记录类型 1")).not.toBeInTheDocument();
expect(screen.getByRole("button", { name: "完成导入，统一检查" })).toBeDisabled();
```

Simulate two file input changes with a mocked session. Assert that `append` is called twice, the course count includes both results, the label changes to `继续添加成绩截图`, and clicking `完成导入，统一检查` calls `onConfirm` once with merged candidates. Assert that reset terminates the current session and a later upload obtains a new session.

- [ ] **Step 2: Run the component test and verify failure**

Run: `corepack pnpm --dir apps/web test -- LocalCourseImportPanel.test.tsx`

Expected: FAIL because the old source selector, inline editors, and warning workflow are present.

- [ ] **Step 3: Implement the streamlined panel**

Replace inline confirmation state with:

```ts
const [aggregate, setAggregate] = useState<LocalImportResult>(
  initialResult ?? { candidates: [], warnings: [], sourceCount: 0 },
);
const sessionRef = useRef<LocalCourseImportSession | null>(null);

const session = sessionRef.current ?? createSession();
sessionRef.current = session;
const next = await session.append(files, { signal: controller.signal });
setAggregate((current) => mergeLocalImportResults([current, next]));
```

Remove `SourceSelector`, the source segmented control, per-row editing, warning-resolution controls, and `useLocalImportConfirmation`. Render only the privacy strip, upload command, recognized screenshot/course counts, blocking error, reset command, and final command. Use source `COMPLETED` through the coordinator.

Map `OCR_HEADER_REQUIRED` to `请先上传包含完整表头的成绩截图`. On unmount, reset, back, and successful confirmation, abort active work and terminate the session.

- [ ] **Step 4: Run import and student-flow component tests**

Run: `corepack pnpm --dir apps/web test -- LocalCourseImportPanel.test.tsx StudentCoursePlanner.test.tsx`

Expected: PASS.

- [ ] **Step 5: Commit the panel flow**

```bash
git add apps/web/src/features/local-import/LocalCourseImportPanel.tsx apps/web/src/features/local-import/LocalCourseImportPanel.test.tsx
git commit -m "feat: streamline completed course import"
```

### Task 4: Verify The Final Review Contract

**Files:**
- Modify: `apps/web/src/features/student-flow/CourseStatusReview.test.tsx`
- Modify only if required by the failing test: `apps/web/src/features/student-flow/CourseStatusReview.tsx`
- Modify: `apps/web/src/features/student-flow/StudentCoursePlanner.test.tsx`

**Interfaces:**
- Consumes: candidates with name, credits, term, attribute, and system
- Produces: reviewed completed courses without grade or course-code controls

- [ ] **Step 1: Add final-review assertions**

Assert that the review screen exposes editable labels for `课程名称`, `学分`, `学期`, `课程属性`, and `课程体系`, but not `成绩` or `课程代码`. Assert low-confidence rows sort before high-confidence rows without changing their source references.

- [ ] **Step 2: Run review tests**

Run: `corepack pnpm --dir apps/web test -- CourseStatusReview.test.tsx StudentCoursePlanner.test.tsx`

Expected: PASS if the existing review already satisfies the contract; otherwise FAIL only on the missing contract.

- [ ] **Step 3: Make the minimal review adjustment if required**

Keep the public props unchanged:

```ts
type Props = {
  courses: readonly ReviewedCourse[];
  onBack: () => void;
  onContinue: (courses: readonly ReviewedCourse[]) => void;
};
```

Sort a display copy with `needsConfirmation`/confidence attention first, keep stable original order for equal priority, and retain one `onContinue` call after validation.

- [ ] **Step 4: Run the complete web test suite**

Run: `corepack pnpm test:web`

Expected: all tests pass.

- [ ] **Step 5: Commit the review contract**

```bash
git add apps/web/src/features/student-flow/CourseStatusReview.tsx apps/web/src/features/student-flow/CourseStatusReview.test.tsx apps/web/src/features/student-flow/StudentCoursePlanner.test.tsx
git commit -m "test: enforce unified course review"
```

