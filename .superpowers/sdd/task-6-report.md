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
