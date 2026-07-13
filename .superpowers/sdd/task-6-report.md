# Task 6 Report: Stateless Parsing Service and Multipart API

## Status

Complete. `POST /api/v1/parsing/documents` now consumes multipart bodies directly
from `Request.stream()` and dispatches only the approved document-kind/format
pairs. The route does not persist data, create temporary files, call
`Request.form()`, or use FastAPI file dependencies or Starlette's multipart
parser.

## RED / GREEN

- Initial RED: `uv run --directory apps/api pytest tests/api/test_parsing.py tests/parsing/test_multipart.py -q`
  produced 12 expected failures, all returning 404 because the route did not
  exist.
- Request-total RED: with the separate request byte gate temporarily absent,
  `test_rejects_total_request_overhead_beyond_its_separate_limit` failed with
  422 instead of the required 400.
- Focused GREEN: the final focused run passed 13 tests in 1.91 seconds.
- Full GREEN: the final backend run passed 134 tests in 2.59 seconds.

## Streaming and No-Spool Evidence

- A real `TestClient` multipart upload larger than 1 MiB patches both
  `tempfile.SpooledTemporaryFile` and Starlette's `SpooledTemporaryFile` and
  `MultiPartParser` to raise immediately. The request returns 200.
- An ASGI request with no `Content-Length`, delivered in 64 KiB chunks, is
  rejected at file byte 15 MiB + 1 with stable code `FILE_TOO_LARGE`.
- A valid PDF file exactly 15 MiB is accepted.
- File bytes are checked before extending the in-memory `bytearray`, so an
  over-limit parser chunk is not retained.
- Request bytes, the non-file field, multipart part headers, field names, and
  part multiplicity all have independent limits or strict validation.
- Static inspection found no `Request.form()`, FastAPI `File` dependency,
  Starlette `MultiPartParser`, spool, tempfile, or filesystem-open call in the
  production parsing route/service/multipart files. The sole `UploadFile`
  construction wraps an in-memory `BytesIO`.

## Persistence and Privacy Evidence

Two successful parses were executed around real SQLAlchemy counts through the
configured `SessionFactory`. Counts were unchanged:

| Table | Before | After |
| --- | ---: | ---: |
| `courses` | 6 | 6 |
| `source_documents` | 3 | 3 |
| `program_versions` | 3 | 3 |
| `requirements` | 12 | 12 |
| `course_mappings` | 6 | 6 |

The logging test sends a valid DOCX containing distinct private source-text and
raw-byte markers, requires HTTP 200, and confirms neither marker enters captured
logs. Malformed document errors return only `DOCUMENT_PARSE_FAILED` and do not
echo the marker or uploaded filename.

## Verification

- `uv run --directory apps/api pytest -q`: 134 passed.
- `uv run --directory apps/api pytest --cov=app.parsing --cov-report=term-missing --cov-fail-under=90`: 134 passed; total parsing coverage 93.91%; `multipart.py` 91%; `service.py` 95%.
- `uv run --directory apps/api ruff check .`: passed.
- `powershell -ExecutionPolicy Bypass -File scripts/verify-privacy-boundary.ps1`: passed; 4 production surfaces checked.
- `git diff --check`: passed (Git emitted only the repository's Windows line-ending notice).

## Commit

- Implementation: `d1fa6e1 feat(api): expose stateless document parsing`

## Self-Review

- Confirmed only `CURRICULUM+DOCX`, `PUBLIC_OFFERINGS+XLS/XLSX`, and
  `FRESHMAN_HANDBOOK+PDF` dispatch.
- Confirmed `DocumentValidationError` maps to HTTP 400 with its stable code,
  malformed parser structures map to stable multipart codes, and parser-library
  failures map to HTTP 422 `DOCUMENT_PARSE_FAILED`.
- Confirmed buffers are cleared on multipart success and all handled multipart
  failures; the in-memory `UploadFile` is closed by both service and route
  cleanup paths.
- Confirmed existing health, CORS, programs, and analysis tests remain green.
- No unresolved correctness or privacy concern found. Memory use is bounded but
  intentionally includes a transient in-memory copy when the completed
  `bytearray` is transferred into `BytesIO`; no copy is written to disk.

## Security Review Follow-up

### Status

All Important findings and the logging Minor are fixed in implementation commit
`70d787c fix(api): narrow document parsing failures`.

### RED / GREEN

- RED: `test_unknown_service_error_propagates` expected the monkeypatched
  service `RuntimeError` to escape, but the route returned 422 and pytest
  reported `DID NOT RAISE RuntimeError`.
- GREEN: after removing the route's broad catch, the `RuntimeError` propagated.
- RED: with the broad catch removed, the existing malformed DOCX test exposed
  the real `lxml.etree.XMLSyntaxError` instead of returning 422.
- GREEN: a typed `DocumentParseError` now wraps only explicit parser-library
  failures, and malformed DOCX again returns 422 `DOCUMENT_PARSE_FAILED`.
- RED: stream `RuntimeError` and `asyncio.CancelledError` during finalize both
  propagated but observed `receiver.clear_calls == 0`.
- GREEN: cleanup moved to a `finally` covering parser construction,
  `request.stream()`, `parser.finalize()`, and result transfer; RuntimeError,
  `ClientDisconnect`, and cancellation tests observe exactly one clear.
- RED: successful cleanup retained multipart state (`seen_names` remained
  `{"kind", "file"}`).
- GREEN: `clear()` now resets buffers, headers, names, filename, content type,
  active part, and completion state while the returned in-memory upload retains
  the transferred bytes.

### Exception Boundary

- The route catches only `DocumentValidationError`, `DocumentParseError`, and
  `MultipartRequestError`; it has no `except Exception` or `except BaseException`.
- DOCX wraps `BadZipFile`, `PackageNotFoundError`, and `XMLSyntaxError`.
- XLSX wraps `BadZipFile`, `InvalidFileException`, and `XMLSyntaxError`.
- XLS wraps `CompDocError` and `XLRDError`.
- PDF wraps `PdfReadError`.
- `RuntimeError`, `TypeError`, `AssertionError`, and `PydanticUserError` tests
  prove programming errors propagate rather than becoming document errors.

### Privacy and Regression Evidence

- The malformed DOCX carries distinct source-text and raw-byte markers. Its 422
  body excludes both markers and the filename; DEBUG logs exclude both markers.
- Existing no-spool, greater-than-1-MiB multipart, no-Content-Length 15 MiB + 1,
  exact 15 MiB, request-total, multipart field/header, and database row-count
  tests remain green.
- The stream-error test first buffers real DOCX bytes, then raises RuntimeError
  or `ClientDisconnect`, proving sensitive bytes existed before the finally
  cleared them.

### Final Verification

- Focused parsing API/multipart: 25 passed in 2.24 seconds.
- Full backend: 146 passed in 3.00 seconds.
- Parsing coverage: 94.15% total; `multipart.py` 91%; `service.py` 98%.
- Ruff: passed.
- Privacy boundary scan: passed; 4 production surfaces checked.
- `git diff --check`: passed with only the repository's Windows line-ending
  notices.

### Follow-up Self-Review

- Static scan found no broad route/service catches and no `Request.form()`,
  Starlette `MultiPartParser`, spool, or temporary-file API in the production
  parsing path.
- The finally does not suppress unknown exceptions or cancellation.
- Ownership transfer uses `BytesIO(bytes(file_data))` before receiver cleanup,
  so cleanup cannot clear the returned upload.
- No unresolved security-review concern found.

## Second Security Review Follow-up

### Status

Both Important findings are fixed in implementation commit
`6a5c93b fix(api): validate OOXML package structure`.

### RED / GREEN

- RED: real ZIP uploads containing only `word/document.xml` or
  `xl/workbook.xml` passed signature detection, then raised an uncaught
  `KeyError` while the document libraries looked for `[Content_Types].xml`.
- GREEN: both incomplete packages now return HTTP 422 with only
  `DOCUMENT_PARSE_FAILED`.
- RED: a receiver callback `ValueError("callback failure")` was converted into
  `MultipartRequestError("MALFORMED_MULTIPART")` instead of propagating.
- GREEN: the callback `ValueError` now propagates unchanged while the receiver
  finally still clears exactly once; real malformed multipart remains a stable
  422 `MALFORMED_MULTIPART`.

### OOXML Boundary

- DOCX is checked before `python-docx` loading for `[Content_Types].xml`,
  `_rels/.rels`, and `word/document.xml`.
- XLSX is checked before `openpyxl` loading for `[Content_Types].xml`,
  `_rels/.rels`, `xl/workbook.xml`, and `xl/_rels/workbook.xml.rels`.
- Missing members raise typed `DocumentParseError`; no `KeyError` is caught and
  no exception-message string is inspected.
- A parser monkeypatch raising a programmatic `KeyError` still propagates to the
  test client.

### Multipart Boundary

- The outer parser boundary now catches only python-multipart's explicit
  `FormParserError` and `MultipartParseError` classes.
- Header name, filename, and kind UTF-8 failures remain converted locally at
  their individual decode operations.
- The outer boundary no longer catches `ValueError` or `UnicodeError`.

### Final Verification

- Focused parsing API/multipart: 29 passed in 2.15 seconds.
- Full backend: 150 passed in 2.94 seconds.
- Parsing coverage: 94.22% total; `multipart.py` 91%; `service.py` 98%.
- Ruff: passed.
- Privacy boundary scan: passed; 4 production surfaces checked.
- Existing cleanup, no-spool, upload/request limits, logging privacy, malformed
  document, and database row-count regressions remain green.

### Follow-up Self-Review

- OOXML validation is an exact member-set precondition and performs no document
  extraction or persistence.
- Programmatic `KeyError`, `ValueError`, `TypeError`, `AssertionError`, and
  Pydantic errors remain outside typed document/multipart error mappings.
- No broad route, service, or multipart exception catch was introduced.
- No unresolved second-review concern found.

## Final OOXML Security Review Follow-up

### Status

The remaining OOXML Important is fixed in implementation commit
`2ead762 fix(api): validate OOXML package graphs`.

### RED / GREEN

- RED: a DOCX with all fixed core members but a
  `word/_rels/document.xml.rels` target for missing `word/styles.xml` raised an
  uncaught parser `KeyError`.
- RED: an XLSX with all fixed core members but an
  `xl/_rels/workbook.xml.rels` target for a missing worksheet returned 200.
- RED: an encoded `../..` traversal target raised an uncaught parser `KeyError`.
- RED: a missing Content Types Override target returned 200.
- GREEN: all four cases now return typed HTTP 422 `DOCUMENT_PARSE_FAILED`.
- External relationship fixture correction: the initial fixture used a short
  root relationship type and failed in `python-docx`; after changing it to the
  OPC officeDocument URI, it passed on the old code and remains 200 under the
  validator.
- RED: malformed Content Types and relationship XML exposed
  `ElementTree.ParseError` when the new local XML conversion was removed.
- GREEN: the exact XML parse boundary converts only `ElementTree.ParseError` to
  the typed package error.
- RED: malformed internal URI `http://[` exposed `urlsplit` `ValueError`.
- GREEN: only that URI parse call converts its input `ValueError`; drive and UNC
  relationship targets are also rejected.

### Package Graph Validation

- Every ZIP member ending in `.rels` is parsed as relationship XML.
- `_rels/.rels` resolves targets from the package root. A relationship part such
  as `foo/_rels/bar.xml.rels` is tied to existing source part `foo/bar.xml` and
  resolves relative targets from `foo/`.
- `TargetMode="External"` targets are not resolved, fetched, or required to
  exist in the package.
- Internal targets are percent-decoded as strict UTF-8, parsed as URIs, and
  normalized with dot-segment handling. Schemes, authorities, UNC paths,
  Windows drives, backslashes, control characters, invalid escapes, malformed
  URIs, and `..` escapes beyond the package root are rejected.
- A single leading slash is treated as an OPC package-root URI. This is required
  for valid openpyxl output such as `/xl/worksheets/sheet1.xml` and never maps to
  the host filesystem.
- Every resolved local target must match an existing ZIP member.
- `[Content_Types].xml` is parsed and every Override PartName must match an
  existing member. Default declarations do not require member enumeration.
- Malformed graph XML raises the typed package error.
- Validation reads only the in-memory ZIP directory and selected XML members;
  it never extracts files or performs network access.

### Regression Evidence

- Programmatic parser `KeyError` still propagates to `TestClient`.
- A valid External relationship without a local target reaches document parsing
  and returns 200.
- Generated python-docx relationships containing `../customXml/...` and
  generated openpyxl package-root relationships remain accepted.
- Existing cleanup, no-spool, upload/request limits, logging privacy, malformed
  documents, and database row-count tests remain green.

### Final Verification

- Focused parsing API/multipart: 39 passed in 2.27 seconds.
- Full backend: 160 passed in 2.95 seconds.
- Parsing coverage: 92.40% total; `ooxml.py` 81%; `multipart.py` 91%;
  `service.py` 98%.
- Ruff: passed.
- Privacy boundary scan: passed; 4 production surfaces checked.
- Static scan found no extraction, network, temporary-file, spool, or
  `KeyError` catch in the OOXML/service/route path.

### Follow-up Self-Review

- The validator performs package-graph validation before document-library
  loading and does not infer invalid input from exception-message strings.
- External targets are skipped before URI parsing, so they cannot cause network
  activity or local-member requirements.
- Only explicit package/XML/URI input exceptions become typed parse failures;
  parser programming errors remain visible.
- No unresolved final-review concern found.

## OOXML Canonical Graph and Loader Boundary Follow-up

### Status and Commit

All three remaining Important findings are fixed in implementation commit
`42fe4f7 fix(api): harden OOXML package validation`.

### RED / GREEN

- RED: the first focused graph run had 22 failures covering encoded reserved
  delimiters, noncanonical members/sources, incomplete Content Types metadata,
  invalid relationship attributes, and duplicate root officeDocument links.
- GREEN: the graph cases pass after raw URI splitting, path-only strict percent
  decoding, canonical OPC part validation, declaration/relationship validation,
  and exact root officeDocument enforcement.
- RED: a backslash ZIP member was accepted on Windows because `zipfile`
  normalizes `ZipInfo.filename`; validation now checks `ZipInfo.orig_filename`
  before using the `ZipInfo` object for reads.
- RED: four monkeypatched `python-docx`/`openpyxl` loader `KeyError`/`ValueError`
  cases propagated. Format-specific loader helpers now convert only exceptions
  raised by the library load call to typed errors and all four return 422.
- GREEN: monkeypatched business parser `KeyError`/`ValueError` cases continue to
  propagate through `TestClient`.
- RED: empty literal query/fragment delimiters in Content Types PartName were
  accepted because `urlsplit` represents them as empty components. Raw `?` and
  `#` are now rejected before parsing; `%3F` and `%23` remain path data.

### Security and Privacy Evidence

- Every ZIP member is validated from its original archive name as a canonical,
  relative OPC part name before package graph traversal.
- Internal relationship targets are split before percent decoding, cannot carry
  a query/fragment, and must resolve to an existing package member. External
  targets are neither resolved nor fetched.
- Content Types declarations require nonempty fields and reject conflicting
  duplicate Default/Override declarations. Relationship declarations require
  nonempty unique identifiers and required attributes.
- Root relationships contain exactly one transitional or strict
  officeDocument relationship and it must target the expected DOCX/XLSX main
  part.
- Validation and loading remain in memory; no extraction, temporary file,
  network, persistence, or content logging path was introduced.
- Existing no-spool, 15 MiB boundaries, cleanup, malformed/log marker, and real
  database before/after row-count tests pass in the full suite.

### Final Verification

- Focused parsing API: 64 passed in 1.52 seconds.
- Full backend with coverage: 196 passed in 11.24 seconds.
- Parsing coverage: 93.26% total; `multipart.py` 91%; `service.py` 98%.
- Ruff: passed for the full backend tree.
- Privacy boundary scan: passed; 4 production surfaces checked.

### Follow-up Self-Review

- `KeyError`/`ValueError` conversion exists only immediately around the two
  third-party OOXML loader calls; service and business traversal do not catch
  those programming errors.
- The graph validator catches only `BadZipFile`, XML `ParseError`, strict decode
  `UnicodeDecodeError`, and `urlsplit` `ValueError` at their exact input
  boundaries. It does not broadly catch `KeyError`.
- No unresolved correctness, persistence, logging, spool, or network concern
  remains from this review.
