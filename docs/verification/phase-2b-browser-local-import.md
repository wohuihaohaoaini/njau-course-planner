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
  with conservative exact-field deduplication. The first screenshot must contain
  a complete, trusted NJAU table header; later screenshots may be headerless
  continuation captures from the same table.
- Continuation captures reuse only numeric column geometry inside that batch.
  Each page must expose at least two consistent sequence-and-term anchors, and
  every projected row must also contain a valid term and credit. Pages that
  cannot be aligned are rejected; individual unreadable rows are skipped with
  an explicit sequence-number warning.
- OCR-only course-name normalization converts standard Roman numerals to
  `Ⅰ`-`Ⅳ`. On known numbered course series, the common glyph errors `工`, `开`,
  and `亚` are treated as uncertain `Ⅰ`, `Ⅱ`, and `Ⅲ`; these corrections remain
  editable and produce a manual-check warning.
- A generated browser-local lexicon contains the 264 public course names from
  the five 2024 program catalogs and the NJAU common rules. Distinctive OCR
  errors and sufficiently long unique fragments may be mapped back to a public
  course name; ambiguous or very short fragments are never guessed.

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
| Projected editable drafts after conservative merging | 58 |
| Screenshot sources processed | 3 |
| Headerless screenshots aligned | 2 |
| Headerless screenshots rejected | 0 |
| Remaining malformed course-name fragments requiring manual review | 5 |

The screenshots overlap and contain 60 distinct actual records. Browser-local
Tesseract now processes all three images in one ordered batch instead of
rejecting the two continuation pages. The public lexicon corrected the reported
`思想章德与的法治` and military-training errors, recovered several long names,
and normalized numbered courses such as `植物学Ⅱ`. Five OCR fragments remain
too short or ambiguous to correct safely and stay visible for manual review.
Conservative exact-field merging can retain overlapping rows when OCR differs
in another safe field, so the 58 drafts are not claimed to be 58 distinct
source records. Every projected candidate retains `needsConfirmation: true`,
and no grade or exam-nature value entered the safe result.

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

Current OCR-change verification: 170 frontend tests passed. TypeScript, ESLint,
the Next.js production build, the privacy-boundary scan, and `git diff --check`
passed. The real three-image batch was executed through the same Tesseract
session and safe projection used by the page. Browser QA for the existing
local-import route continues to cover the multi-file input at desktop and mobile
sizes; the new upload hint states that the first image needs the complete header.
