# Phase 2B Browser-Local Course Import Acceptance

Phase 2B accepts personal course-history and current-selection files without
sending them to the API. External test sources were read in place from the
user-provided test directory and were not copied into the repository.

## Supported input and output

- Inputs: XLS, XLSX, PNG, JPG, and JPEG.
- Safe projected fields: course code, course name, credits, academic term,
  course attribute, course system, import source, confidence, and source
  references.
- Grades and other academic-performance values are neither modeled nor
  analyzed.
- OCR candidates always require manual confirmation before downstream use.
- Multiple screenshots selected together share one OCR session and are merged
  with conservative exact-field deduplication.
- Every screenshot must contain its own complete, trusted NJAU table header.
  Headerless continuation captures are rejected instead of reusing uncertain
  column geometry.

## Privacy and lifecycle boundary

- Personal files are parsed only in the active browser tab. The production
  local-import surface contains no API request or browser-storage call.
- Tesseract runs with Simplified Chinese recognition, persistent cache disabled,
  and structured block output only.
- Spreadsheet byte buffers are zeroed after parsing. Temporary image object URLs
  are revoked, raw OCR word collections are cleared after projection, and the
  OCR worker is terminated after each import session.
- Only normalized safe fields cross the parser boundary. Source images, source
  rows, OCR text dumps, scores, and personal identifiers are not retained.
- The built local-import route chunk contains no browser-storage API or parsing
  API path. Its one vendor `fetch` branch is Tesseract's loader for the temporary
  `blob:` image URL; it does not address an HTTP endpoint, and the worker is
  configured with `cacheMethod: "none"`.
- The locked Tesseract dependency patch revokes its bootstrap object URL,
  rejects and clears active jobs after a runtime worker crash, and terminates
  the worker when initialization fails. SheetJS is installed from the official
  patched 0.20.3 release tarball.

## External reference results

### Three academic-record screenshots

| Measure | Result |
| --- | ---: |
| Screenshot sources | 3 |
| Projected row candidates | 24 |
| Headerless screenshots rejected | 2 |
| Low-confidence candidates | 20 |
| Candidates with credits | 22 |
| Candidates with academic term | 24 |
| Candidates with course attribute | 24 |
| Candidates with course system | 24 |
| Projection warnings | 48 |

Only the first screenshot contains the complete table header and is projected.
The two continuation screenshots are deliberately rejected; accepting fewer
rows is preferable to allowing an excluded performance column to enter a safe
course field. OCR remains an editable draft, and every projected candidate was
verified to retain `needsConfirmation: true`.

### Public course spreadsheets

| Source | Candidates | Warnings | Needs confirmation | With credits |
| --- | ---: | ---: | ---: | ---: |
| General-education core list | 64 | 3 | 64 | 64 |
| Professor open-research list | 141 | 3 | 141 | 141 |
| Cultural-quality elective list | 89 | 6 | 89 | 86 |
| Other-major recommended list | 824 | 5 | 824 | 0 |

The last source does not expose a recognized safe credit column, so the parser
does not infer credits. None of these sheets supplied the safe academic-term,
course-attribute, or course-system fields used by this importer.

## Verification commands

```powershell
uv run --directory apps/api pytest -q
uv run --directory apps/api ruff check .
corepack pnpm --dir apps/web test
corepack pnpm --dir apps/web exec tsc --noEmit --pretty false
corepack pnpm --dir apps/web lint
corepack pnpm --dir apps/web build
corepack pnpm --dir apps/web audit --prod --audit-level high
powershell -ExecutionPolicy Bypass -File scripts/verify-privacy-boundary.ps1
git diff --check
```

Results: 196 backend tests and 50 frontend tests passed. TypeScript, Ruff,
ESLint, the Next.js production build, the privacy-boundary scan, and the diff
check passed. An earlier high-severity dependency audit passed and reported one
moderate PostCSS advisory inherited through Next.js. On the final rerun, the
npm audit endpoint returned HTTP 410 because that endpoint had been retired, so
the final audit could not be refreshed.
Browser QA covered the local-import route at 1440 x 1000 and 390 x 844,
confirmed the multi-file input, found no horizontal overflow, and found no
application errors or warnings in the page log.
