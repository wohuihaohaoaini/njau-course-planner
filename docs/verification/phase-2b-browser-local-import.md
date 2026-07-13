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

## External reference results

### Three academic-record screenshots

| Measure | Result |
| --- | ---: |
| Screenshot sources | 3 |
| Projected row candidates | 58 |
| Duplicate groups merged | 4 |
| Low-confidence candidates | 43 |
| Candidates with credits | 49 |
| Candidates with academic term | 53 |
| Candidates with course attribute | 56 |
| Candidates with course system | 56 |
| Projection warnings | 115 |

The screenshots visibly contain about 60 source rows before accounting for
overlapping page captures. OCR is therefore treated as an editable draft, not
an authoritative transcription. Every projected candidate was verified to
retain `needsConfirmation: true`.

### Public course spreadsheets

| Source | Candidates | Warnings | Candidates with credits |
| --- | ---: | ---: | ---: |
| General-education core list | 64 | 0 | 64 |
| Professor open-research list | 141 | 0 | 141 |
| Cultural-quality elective list | 89 | 3 | 86 |
| Other-major recommended list | 824 | 1 | 0 |

The last source does not expose a recognized safe credit column, so the parser
does not infer credits. None of these sheets supplied the safe academic-term,
course-attribute, or course-system fields used by this importer.

## Verification commands

```powershell
uv run --directory apps/api pytest -q
corepack pnpm --dir apps/web test
corepack pnpm --dir apps/web lint
corepack pnpm --dir apps/web build
powershell -ExecutionPolicy Bypass -File scripts/verify-privacy-boundary.ps1
git diff --check
```

Browser QA covers the local-import route at desktop and mobile viewports,
including layout overflow and console errors. Final command results are recorded
in the Phase 2B completion commit.
