# Phase 2B Browser-Local Course Import Plan

**Goal:** Import a student's completed-course or current-selection spreadsheet/screenshot entirely in the browser, discard performance data at the parser boundary, and return confirmation-ready course candidates.

**Architecture:** ArrayBuffer/ImageBitmap inputs stay inside the web process. Spreadsheet parsing uses SheetJS and screenshot OCR uses a Tesseract web worker. Both adapters immediately project source rows into a strict safe course contract; raw cells, OCR text, images, and rejected columns are never stored, logged, or sent to the API. Results live only in React memory and must be confirmed before later analysis.

**Tech Stack:** Next.js 16, TypeScript, Vitest, SheetJS `xlsx`, Tesseract.js, browser Web Workers.

## Global Constraints

- Handle personal files only in the browser; no API upload, server action, telemetry payload, object storage, or database write.
- Never expose, log, retain, model, or use academic-performance values or columns.
- Do not use `localStorage`, `sessionStorage`, IndexedDB, Cache Storage, or service-worker persistence for imported personal data.
- Accept XLS/XLSX and PNG/JPEG in Phase 2B. Reject other formats with stable local errors.
- Retain only course name, optional code, credits, academic term, course attribute, course system, source kind, confidence, and confirmation state.
- Completed history and current selections are distinct source kinds; neither implies success based on a performance value.
- OCR uncertainty must require user confirmation. Never invent missing names, credits, terms, attributes, or systems.
- Duplicate screenshot rows are merged only by normalized non-performance fields and remain traceable to source image/page indexes.
- Source images, workbook bytes, full rows, and OCR text are released after candidate projection.
- Real acceptance sources remain outside Git and read-only.

### Task 1: Define strict browser-local import contracts and privacy guard

Create `apps/web/src/features/local-import/contracts.ts`, `privacy.ts`, and focused tests. Define `CourseImportSource`, `ImportedCourseCandidate`, `LocalImportWarning`, and `LocalImportResult`. Add recursive runtime projection that permits only the approved keys and rejects forbidden or unknown keys. Add a production-source privacy scan for persistence and performance vocabulary.

### Task 2: Parse XLS/XLSX course records locally

Add `xlsx` and create `spreadsheet.ts` with tests using generated workbooks. Detect headers within the first ten rows, support the NJAU columns for course name, credits, term, attribute, and system, and deliberately ignore sequence, performance, and exam columns without reading their values into candidates. Preserve numeric meaning, report missing headers/cells, and keep completed/current-selection source kinds separate.

### Task 3: Build OCR row projection without retaining sensitive columns

Add `tesseract.js` and create `ocr.ts`, `ocr-worker.ts`, and tests around synthetic OCR word boxes. Detect header x-ranges, group words into rows, project only approved columns, discard all other boxes before assembling candidate text, and mark every OCR candidate as requiring confirmation. Reject OCR output without a trustworthy course-name header.

### Task 4: Add local file orchestration and memory cleanup

Create `import-local-file.ts` and tests. Validate MIME/signature/extension, choose the spreadsheet or OCR adapter, revoke object URLs, terminate workers in `finally`, zero releasable buffers where practical, and return only safe contracts. Test all success, parser error, abort, and cancellation paths.

### Task 5: Add an in-memory confirmation workflow

Create a reducer/hook and a compact internal confirmation view. Users can edit safe fields, remove candidates, resolve warnings, choose completed versus currently selected, and confirm the final list. Refresh clears all imported data. Tests must prove no browser persistence API and no parsing API endpoint are called.

### Task 6: Verify real NJAU screenshots and spreadsheet fixtures

Use the three external grade-table screenshots read-only. Confirm the OCR pipeline recognizes the table structure, strips the entire performance/exam columns, deduplicates overlapping screenshot rows using safe fields, and emits confirmation warnings for uncertain cells. Record extraction counts and manual-confirmation limits without committing screenshots or OCR text.

### Task 7: Complete Phase 2B acceptance

Run frontend tests, lint, build, production privacy scans, bundle inspection, and `git diff --check`. Verify no personal input reaches API routes or persistence APIs. Document the local-processing boundary, supported formats, deletion semantics, and the fact that the site does not analyze performance values.

## Completion Standard

- Personal files and OCR never leave the browser and are never persisted.
- No production type, state object, log, generated payload, or UI output contains academic-performance data.
- Completed and current-selection imports produce strict confirmation-ready candidates.
- Real screenshot acceptance is documented with uncertainty rather than inflated accuracy claims.
- All seven tasks are reviewed and the branch is pushed before Phase 3 begins.
