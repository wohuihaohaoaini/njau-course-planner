# Phase 2A Public Document Parsing Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Parse NJAU curriculum DOCX files, public course-list XLS/XLSX files, and the freshman handbook PDF into strict, source-backed candidates without persisting uploaded files or exposing academic-performance fields.

**Architecture:** FastAPI receives one bounded multipart upload and reads it into memory only. Format-specific parsers produce strict candidate contracts with table/page/row evidence; they never write student or upload records to PostgreSQL. Curriculum tables are associated with the section headings immediately preceding each table, public offering sheets are detected from header aliases, and the handbook parser extracts only the confirmed six-category general-education requirements.

**Tech Stack:** Python 3.12, FastAPI, Pydantic 2, `python-docx`, `openpyxl`, `xlrd`, `pypdf`, `python-multipart`, pytest, PostgreSQL 17, OpenAPI TypeScript.

## Global Constraints

- Phase 2A handles public curriculum, handbook, and public course-list documents only; personal history screenshots remain browser-local Phase 2B work.
- Do not accept academic-system credentials, cookies, CAPTCHA data, or login sessions.
- Never return, persist, log, or model grade, score, GPA, rank, average, exam-result, or recommendation-probability fields.
- Uploaded bytes remain request-local and are released after parsing; PostgreSQL row counts must remain unchanged.
- Maximum upload size is 15 MiB and only DOCX, XLS, XLSX, and PDF are accepted.
- File extension, declared content type, and magic signature must agree.
- Credits use `Decimal`; parenthesized credits such as `（2）` are represented as non-counted credits rather than discarded.
- Curriculum practice/internship/graduation sections are parsed as evidence but marked `included_in_progress=false`.
- A parser uncertainty becomes a warning or candidate requiring confirmation; it must never be silently guessed.
- Reference files under `C:\Users\wohuihaohaoaini\Desktop\网站使用资料` are read-only acceptance sources and are not committed to Git.
- All commands must run in Windows PowerShell and CI.

## File Structure

- `apps/api/app/parsing/contracts.py`: strict parse-result and evidence contracts.
- `apps/api/app/parsing/file_validation.py`: bounded upload reading, signature checks, and safe filename handling.
- `apps/api/app/parsing/text.py`: shared normalization, credit, term, and marker parsing.
- `apps/api/app/parsing/docx_curriculum.py`: ordered DOCX block traversal and curriculum table extraction.
- `apps/api/app/parsing/spreadsheet_offerings.py`: XLS/XLSX sheet loading and public offering profile detection.
- `apps/api/app/parsing/pdf_handbook.py`: handbook text extraction and six-category rule candidates.
- `apps/api/app/parsing/service.py`: format dispatch and request-local orchestration.
- `apps/api/app/api/routes/parsing.py`: stateless multipart endpoint.
- `apps/api/tests/parsing/`: focused parser and validation tests using generated synthetic documents.
- `apps/api/tests/api/test_parsing.py`: API, privacy, and database-immutability tests.

---

### Task 1: Add strict parsing contracts and locked dependencies

**Files:**
- Modify: `apps/api/pyproject.toml`
- Modify: `apps/api/uv.lock`
- Create: `apps/api/app/parsing/__init__.py`
- Create: `apps/api/app/parsing/contracts.py`
- Create: `apps/api/tests/parsing/__init__.py`
- Create: `apps/api/tests/parsing/test_contracts.py`

**Interfaces:**
- Produces: `DocumentKind`, `DocumentFormat`, `CandidateConfidence`, `CreditValue`, `SourceEvidence`, `ParsedCourseCandidate`, `ParsedOfferingCandidate`, `ParsedRequirementCandidate`, `ParseWarning`, `DocumentParseResult`.

- [ ] **Step 1: Add dependencies**

Run:

```powershell
uv add --project apps/api python-docx openpyxl xlrd pypdf python-multipart
uv add --project apps/api --dev xlwt
```

Expected: `pyproject.toml` and `uv.lock` contain locked parser dependencies.

- [ ] **Step 2: Write failing strict-contract tests**

Create tests that prove:

```python
def test_parse_contract_rejects_academic_performance_fields() -> None:
    with pytest.raises(ValidationError):
        ParsedCourseCandidate.model_validate({
            **valid_course_payload(),
            "score": 90,
        })


def test_parenthesized_credit_is_decimal_but_not_counted() -> None:
    credit = CreditValue(value=Decimal("2.0"), counted=False, original="（2）")
    assert credit.value == Decimal("2.0")
    assert credit.counted is False
```

- [ ] **Step 3: Run RED**

Run: `uv run --directory apps/api pytest tests/parsing/test_contracts.py -q`

Expected: FAIL because `app.parsing.contracts` does not exist.

- [ ] **Step 4: Implement strict contracts**

Use `StrictModel` for every contract. `SourceEvidence` contains `file_name`, optional `table_index`, `row_number`, `page_number`, `sheet_name`, `section_path: list[str]`, and `original_text_sha256`; it does not contain the full source row. `DocumentParseResult` contains only candidates, warnings, detected format/kind, and a source SHA-256.

- [ ] **Step 5: Run GREEN and privacy scan**

Run:

```powershell
uv run --directory apps/api pytest tests/parsing/test_contracts.py -q
powershell -ExecutionPolicy Bypass -File scripts/verify-privacy-boundary.ps1
```

Expected: tests PASS and privacy scan PASS.

- [ ] **Step 6: Commit**

```powershell
git add apps/api/pyproject.toml apps/api/uv.lock apps/api/app/parsing apps/api/tests/parsing
git commit -m "feat(api): define public document parse contracts"
```

---

### Task 2: Validate bounded in-memory uploads

**Files:**
- Create: `apps/api/app/parsing/file_validation.py`
- Create: `apps/api/tests/parsing/test_file_validation.py`

**Interfaces:**
- Produces: `read_validated_upload(upload: UploadFile, maximum_bytes: int = 15 * 1024 * 1024) -> ValidatedDocument`.
- `ValidatedDocument` contains `safe_name`, `format`, `content_type`, `sha256`, and `content: bytes`.

- [ ] **Step 1: Write failing validation tests**

Cover valid ZIP-based DOCX/XLSX signatures, OLE XLS signature `D0 CF 11 E0 A1 B1 1A E1`, PDF `%PDF`, a 15 MiB boundary, an oversized stream, double extensions, path components, empty files, and extension/content-type/signature disagreement.

- [ ] **Step 2: Run RED**

Run: `uv run --directory apps/api pytest tests/parsing/test_file_validation.py -q`

Expected: FAIL because the validator is missing.

- [ ] **Step 3: Implement bounded reading**

Read at most `maximum_bytes + 1`, close `UploadFile` in `finally`, reduce the filename to `Path(name).name`, reject control characters, and inspect ZIP members to distinguish DOCX (`word/document.xml`) from XLSX (`xl/workbook.xml`). Raise a typed `DocumentValidationError` with stable codes: `EMPTY_FILE`, `FILE_TOO_LARGE`, `UNSUPPORTED_FORMAT`, `FORMAT_MISMATCH`, and `UNSAFE_FILENAME`.

- [ ] **Step 4: Run GREEN**

Run: `uv run --directory apps/api pytest tests/parsing/test_file_validation.py -q`

Expected: all validation tests PASS.

- [ ] **Step 5: Commit**

```powershell
git add apps/api/app/parsing/file_validation.py apps/api/tests/parsing/test_file_validation.py
git commit -m "feat(api): validate transient document uploads"
```

---

### Task 3: Parse curriculum DOCX course tables with section evidence

**Files:**
- Create: `apps/api/app/parsing/text.py`
- Create: `apps/api/app/parsing/docx_curriculum.py`
- Create: `apps/api/tests/parsing/test_docx_curriculum.py`

**Interfaces:**
- Produces: `parse_curriculum_docx(document: ValidatedDocument) -> DocumentParseResult`.

- [ ] **Step 1: Generate a synthetic curriculum fixture in the test**

Use `python-docx` to create paragraphs and tables for: public required courses, professional required courses, academic-research electives, a module minimum, concentrated practice, parenthesized quality credits, and marker characters `*`, `#`, `△`, `★`. Include both four-column `课程编码/课程名称/学分/学期` and five-column `课程类别/课程编码/课程名称/学分/学期` tables.

- [ ] **Step 2: Write failing assertions**

Assert that course code/name/English name/Decimal credit/term/category/markers are extracted, `section_path` contains the preceding hierarchy, practice rows are marked out of scope, parenthesized credits are non-counted, and tables such as the graduation-requirement matrix are ignored.

- [ ] **Step 3: Run RED**

Run: `uv run --directory apps/api pytest tests/parsing/test_docx_curriculum.py -q`

Expected: FAIL because the DOCX parser is missing.

- [ ] **Step 4: Implement ordered block traversal and section tracking**

Iterate `CT_P` and `CT_Tbl` body elements in document order. Track headings at levels: `（一）` as level 1, `1．`/`1.` as level 2, `（1）` as level 3, and circled alternatives as level 4. Only parse tables whose normalized headers include course code/name/credit and term. Split bilingual names by line, parse terms `1` through `8`, preserve nonstandard term notes, and hash the original row text for evidence.

- [ ] **Step 5: Run GREEN and reference smoke checks**

Run the focused test, then parse the external Ecology and Environmental Science DOCX files. Expected smoke invariants: both produce courses; both expose academic-research elective sections; Ecology contains a practice section excluded from progress; no full narrative paragraph or performance field appears in JSON output.

- [ ] **Step 6: Commit**

```powershell
git add apps/api/app/parsing/text.py apps/api/app/parsing/docx_curriculum.py apps/api/tests/parsing/test_docx_curriculum.py
git commit -m "feat(api): parse curriculum DOCX tables"
```

---

### Task 4: Parse public XLS/XLSX course-list profiles

**Files:**
- Create: `apps/api/app/parsing/spreadsheet_offerings.py`
- Create: `apps/api/tests/parsing/test_spreadsheet_offerings.py`

**Interfaces:**
- Produces: `parse_public_offerings(document: ValidatedDocument) -> DocumentParseResult`.

- [ ] **Step 1: Write generated XLS and XLSX fixtures**

Generate representative sheets for general-education core, cultural-quality electives, professor open research courses, and other-major recommended electives. Header detection must support `课程编号`, `课程代码`, `课程编码`, `课程名称`, `教学班号/课序号/课号`, `学分`, `教师/任课教师`, `校区`, and `课程类别/通识核心课类别`.

- [ ] **Step 2: Write failing profile tests**

Assert header rows are found within the first 10 rows, blank sheets are skipped, duplicate course codes with different section numbers remain separate offerings, optional fields remain `None`, numeric cells keep numeric meaning, and no workbook formula is evaluated by the parser.

- [ ] **Step 3: Run RED**

Run: `uv run --directory apps/api pytest tests/parsing/test_spreadsheet_offerings.py -q`

Expected: FAIL because spreadsheet parsing is missing.

- [ ] **Step 4: Implement readers and profile detection**

Use `openpyxl.load_workbook(read_only=True, data_only=True)` for XLSX and `xlrd.open_workbook(file_contents=...)` for XLS. Normalize header aliases, retain sheet/row evidence, and return `UNRECOGNIZED_SHEET` warnings instead of guessing a profile.

- [ ] **Step 5: Run GREEN and external smoke checks**

Expected external invariants: the core list detects 64 data rows or documented empty rows; professor-open list reads approximately 169 data rows; other-major list reads approximately 826 data rows; all detected records have source sheet and row numbers.

- [ ] **Step 6: Commit**

```powershell
git add apps/api/app/parsing/spreadsheet_offerings.py apps/api/tests/parsing/test_spreadsheet_offerings.py
git commit -m "feat(api): parse public course spreadsheets"
```

---

### Task 5: Extract confirmed general-education rules from the PDF handbook

**Files:**
- Create: `apps/api/app/parsing/pdf_handbook.py`
- Create: `apps/api/tests/parsing/test_pdf_handbook.py`

**Interfaces:**
- Produces: `parse_freshman_handbook(document: ValidatedDocument) -> DocumentParseResult`.

- [ ] **Step 1: Write a generated PDF-text fixture test**

Monkeypatch a `PdfReader` page sequence with the confirmed handbook paragraph. Assert six requirements, eight courses, 10 Decimal credits, mandatory Chinese Writing evidence, and page numbers.

- [ ] **Step 2: Run RED**

Run: `uv run --directory apps/api pytest tests/parsing/test_pdf_handbook.py -q`

Expected: FAIL because PDF parsing is missing.

- [ ] **Step 3: Implement conservative extraction**

Extract text page by page, normalize whitespace, require all six category names and the total-credit sentence, then parse only exact category/course/credit patterns. If signatures are incomplete, return no requirements plus `HANDBOOK_RULES_NOT_CONFIRMED`; never infer values from partial text.

- [ ] **Step 4: Run GREEN and external smoke check**

Parse `2024级新生选课手册.pdf`. Expected: six categories, eight required courses, 10 credits, and source evidence pointing to the page containing the rule paragraph.

- [ ] **Step 5: Commit**

```powershell
git add apps/api/app/parsing/pdf_handbook.py apps/api/tests/parsing/test_pdf_handbook.py
git commit -m "feat(api): parse freshman handbook rules"
```

---

### Task 6: Add stateless parser service and multipart API

**Files:**
- Create: `apps/api/app/parsing/service.py`
- Create: `apps/api/app/api/routes/parsing.py`
- Modify: `apps/api/app/main.py`
- Create: `apps/api/tests/api/test_parsing.py`

**Interfaces:**
- Produces: `POST /api/v1/parsing/documents` with multipart fields `kind` and `file`.
- Returns: `DocumentParseResult`.

- [ ] **Step 1: Write failing API tests**

Test a valid generated DOCX, unsupported kind/format combinations, oversized upload, malformed document, forbidden multipart fields, and unchanged PostgreSQL row counts before/after two parses. Patch parser logging and prove raw bytes/source text are not logged.

- [ ] **Step 2: Run RED**

Run: `uv run --directory apps/api pytest tests/api/test_parsing.py -q`

Expected: 404 before the router exists.

- [ ] **Step 3: Implement service and route**

Dispatch only these pairs: `CURRICULUM+DOCX`, `PUBLIC_OFFERINGS+XLS/XLSX`, `FRESHMAN_HANDBOOK+PDF`. Convert `DocumentValidationError` to HTTP 400 with its stable code, malformed parser input to HTTP 422 with `DOCUMENT_PARSE_FAILED`, and never echo uploaded content in errors.

- [ ] **Step 4: Run GREEN, full backend tests, and privacy scan**

Run:

```powershell
uv run --directory apps/api pytest -q
uv run --directory apps/api pytest --cov=app.parsing --cov-report=term-missing --cov-fail-under=90
uv run --directory apps/api ruff check .
powershell -ExecutionPolicy Bypass -File scripts/verify-privacy-boundary.ps1
```

Expected: all checks PASS and parsing coverage is at least 90%.

- [ ] **Step 5: Commit**

```powershell
git add apps/api/app/parsing/service.py apps/api/app/api/routes/parsing.py apps/api/app/main.py apps/api/tests/api/test_parsing.py
git commit -m "feat(api): expose stateless document parsing"
```

---

### Task 7: Generate frontend contracts and complete Phase 2A acceptance

**Files:**
- Modify: `apps/web/src/lib/api/generated.ts`
- Modify: `README.md`
- Create: `docs/verification/phase-2a-document-parsing.md`

**Interfaces:**
- Produces generated TypeScript types for the multipart parse result.
- Documents the Phase 2A/2B privacy split and repeatable verification commands.

- [ ] **Step 1: Regenerate OpenAPI types**

Start the API and run the repository OpenAPI generation command. Confirm generated contracts contain evidence/candidate/warning fields and contain no academic-performance fields.

- [ ] **Step 2: Run all automated checks**

Run backend tests with parsing/domain/API coverage gates, Ruff, frontend tests/lint/build, privacy scan, and `git diff --check`.

- [ ] **Step 3: Run external reference acceptance**

With `NJAU_REFERENCE_DIR=C:\Users\wohuihaohaoaini\Desktop\网站使用资料`, parse the Ecology and Environmental Science DOCX files, all four public course-list spreadsheets, and the freshman handbook PDF. Record counts, warnings, section names, and source evidence; do not copy original documents into the repository.

- [ ] **Step 4: Verify privacy and persistence boundaries**

Confirm no uploaded bytes remain on disk, PostgreSQL public-table counts are unchanged, API logs contain no source rows, and generated frontend types contain none of the forbidden terms checked by `scripts/verify-privacy-boundary.ps1`.

- [ ] **Step 5: Update documentation and commit**

```powershell
git add README.md docs/verification/phase-2a-document-parsing.md apps/web/src/lib/api/generated.ts
git commit -m "docs: record phase 2a parsing acceptance"
```

---

## Phase 2A Completion Standard

- Seven reviewed tasks have independent commits.
- Valid public DOCX, XLS, XLSX, and PDF references produce strict source-backed candidates.
- Invalid, oversized, or mismatched files fail with stable non-echoing errors.
- Practice/internship/graduation sections are never included in progress candidates.
- No parser contract, generated type, log, or database table contains academic-performance fields.
- Uploaded bytes are request-local and PostgreSQL row counts are unchanged.
- Phase 2B may begin only after these gates pass.
