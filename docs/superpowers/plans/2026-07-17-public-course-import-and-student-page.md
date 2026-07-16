# Public Course Import And Student Page Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Import the five 2024 curriculum plans and the three 2025-2026 term-one public offering lists, then show campus-aware current-term course suggestions beside the student's unmet requirements.

**Architecture:** Curriculum documents become versioned `RuleSet` JSON and continue to drive score-free progress analysis. Public offering spreadsheets become immutable, versioned seed JSON stored in a separate `course_offerings` table and exposed through a read-only filtered API. The student page fetches offerings only after analysis succeeds, maps unmet requirement keys to offering profiles, and clearly distinguishes available, unavailable, auto-preloaded, lottery, and manual-confirmation states.

**Tech Stack:** FastAPI, Pydantic v2, SQLAlchemy 2, Alembic, PostgreSQL, pytest, Next.js 16, React 19, TypeScript, Vitest, Testing Library.

## Global Constraints

- Do not collect, persist, calculate, or display grades, GPA, rank, recommendation scores, or student identity data.
- Student-import requests must not require or send course codes because NJAU transcript pages do not contain them.
- Practice, internship, military training, graduation design, and thesis requirements are visible only as excluded/manual notices and never become selection recommendations.
- Current offerings are scoped by exact `academic_year`, `term`, and normalized campus; a missing version returns `UNAVAILABLE` and never falls back to old data.
- Supported campuses are `WEIGANG`, `PUKOU`, and `BINJIANG`; source rows without a campus are explicitly `CAMPUS_UNSPECIFIED` and remain visible for all campuses.
- General education core rules remain six categories and ten credits; the current three source spreadsheets add cultural-quality, professor-open-research, and other-major-recommended offerings only.
- The three confirmed offering counts are 141 professor-open-research, 89 cultural-quality, and 824 other-major-recommended rows.
- The public API remains read-only for catalog data and does not store any student analysis payload.

---

### Task 1: Add Binjiang Campus To The Student Profile

**Files:**
- Modify: `apps/web/src/features/student-flow/contracts.ts`
- Modify: `apps/web/src/features/student-flow/StudentSetupPanel.tsx`
- Modify: `apps/web/src/features/student-flow/AnalysisDashboard.tsx`
- Test: `apps/web/src/features/student-flow/StudentSetupPanel.test.tsx`
- Test: `apps/web/src/features/student-flow/AnalysisDashboard.test.tsx`

**Interfaces:**
- Produces: `StudentProfile["campus"] = "WEIGANG" | "PUKOU" | "BINJIANG"`.
- Produces: setup option and result label `滨江校区`.

- [ ] **Step 1: Write failing setup and result tests**

```tsx
expect(screen.getByRole("option", { name: "滨江校区" })).toHaveValue("BINJIANG");
await user.selectOptions(screen.getByLabelText("校区"), "BINJIANG");
expect(onContinue).toHaveBeenCalledWith(expect.objectContaining({ campus: "BINJIANG" }));
```

- [ ] **Step 2: Run tests and verify RED**

Run: `corepack pnpm --dir apps/web test -- StudentSetupPanel.test.tsx AnalysisDashboard.test.tsx`

Expected: FAIL because `BINJIANG` is not a valid option or label.

- [ ] **Step 3: Extend the profile union and campus labels**

```ts
campus: "WEIGANG" | "PUKOU" | "BINJIANG";

const campusLabels = {
  WEIGANG: "卫岗校区",
  PUKOU: "浦口校区",
  BINJIANG: "滨江校区",
} satisfies Record<StudentProfile["campus"], string>;
```

- [ ] **Step 4: Run tests and verify GREEN**

Run: `corepack pnpm --dir apps/web test -- StudentSetupPanel.test.tsx AnalysisDashboard.test.tsx`

Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add apps/web/src/features/student-flow
git commit -m "feat(web): add Binjiang campus option"
```

### Task 2: Model Versioned Public Course Offerings

**Files:**
- Create: `apps/api/app/domain/offerings.py`
- Create: `apps/api/app/db/models/offerings.py`
- Modify: `apps/api/app/db/models/__init__.py`
- Create: `apps/api/alembic/versions/0003_public_course_offerings.py`
- Modify: `apps/api/tests/db/test_public_schema.py`
- Create: `apps/api/tests/domain/test_offerings.py`

**Interfaces:**
- Produces: `CampusCode`, `OfferingAvailability`, `PublicOfferingSeed`, and `PublicOfferingSummary`.
- Produces: SQLAlchemy `CourseOfferingRow` with one row per source teaching section.

- [ ] **Step 1: Write failing domain and schema tests**

```python
def test_public_offering_requires_exact_term_and_public_profile() -> None:
    offering = PublicOfferingSeed.model_validate({
        "offering_id": "2025-2026-1:professor:001",
        "academic_year": "2025-2026",
        "term": 1,
        "profile": "PROFESSOR_OPEN_RESEARCH",
        "course_name": "土壤健康研究",
        "campus": "BINJIANG",
        "source_document": "教授开放研究课程清单",
        "source_sha256": "0" * 64,
        "source_row_number": 2,
    })
    assert offering.campus is CampusCode.BINJIANG
```

```python
assert "course_offerings" in Base.metadata.tables
assert "grade" not in {column.name for column in Base.metadata.tables["course_offerings"].columns}
```

- [ ] **Step 2: Run tests and verify RED**

Run: `apps/api/.venv/Scripts/python.exe -m pytest apps/api/tests/domain/test_offerings.py apps/api/tests/db/test_public_schema.py -q`

Expected: FAIL because offering contracts and table do not exist.

- [ ] **Step 3: Add strict domain contracts**

```python
class CampusCode(StrEnum):
    WEIGANG = "WEIGANG"
    PUKOU = "PUKOU"
    BINJIANG = "BINJIANG"
    CAMPUS_UNSPECIFIED = "CAMPUS_UNSPECIFIED"

class OfferingAvailability(StrEnum):
    AVAILABLE = "AVAILABLE"
    UNAVAILABLE = "UNAVAILABLE"

class PublicOfferingSeed(StrictModel):
    offering_id: str
    academic_year: str = Field(pattern=r"^\d{4}-\d{4}$")
    term: Literal[1, 2]
    profile: OfferingProfile
    course_code: str | None = None
    course_name: str
    section_number: str | None = None
    credits: Decimal | None = Field(default=None, ge=0, le=30)
    teacher: str | None = None
    campus: CampusCode
    category: str | None = None
    source_document: str
    source_sha256: str = Field(pattern=r"^[0-9a-f]{64}$")
    source_row_number: int = Field(ge=1)
```

- [ ] **Step 4: Add table and migration**

Create `course_offerings` with indexed `academic_year`, `term`, `campus`, and `profile`; use `offering_id` as the primary key and a unique constraint across source digest and row identity.

- [ ] **Step 5: Run tests and verify GREEN**

Run: `apps/api/.venv/Scripts/python.exe -m pytest apps/api/tests/domain/test_offerings.py apps/api/tests/db/test_public_schema.py -q`

Expected: PASS.

- [ ] **Step 6: Commit**

```bash
git add apps/api/app/domain/offerings.py apps/api/app/db apps/api/alembic apps/api/tests
git commit -m "feat(api): model versioned public offerings"
```

### Task 3: Import And Seed The Three Public Offering Lists

**Files:**
- Create: `scripts/import_public_catalog.py`
- Create: `data/offerings/2025-2026-1/professor-open-research.json`
- Create: `data/offerings/2025-2026-1/cultural-quality.json`
- Create: `data/offerings/2025-2026-1/other-major-recommended.json`
- Create: `data/offerings/2025-2026-1/manifest.json`
- Create: `apps/api/app/services/seed_offerings.py`
- Modify: `apps/api/app/services/seed_rules.py`
- Create: `apps/api/tests/seeds/test_seed_offerings.py`

**Interfaces:**
- Consumes: existing `parse_public_offerings(ValidatedDocument)`.
- Produces: deterministic JSON arrays accepted by `PublicOfferingSeed`.
- Produces: `seed_public_offerings(session, root) -> None`.

- [ ] **Step 1: Write failing normalization and count tests**

```python
@pytest.mark.parametrize((source, expected), [
    ("滨江校区", CampusCode.BINJIANG),
    ("卫岗", CampusCode.WEIGANG),
    (None, CampusCode.CAMPUS_UNSPECIFIED),
])
def test_normalize_campus(source, expected):
    assert normalize_campus(source) is expected
```

```python
assert manifest["profiles"] == {
    "PROFESSOR_OPEN_RESEARCH": 141,
    "CULTURAL_QUALITY_ELECTIVE": 89,
    "OTHER_MAJOR_RECOMMENDED_ELECTIVE": 824,
}
```

- [ ] **Step 2: Run tests and verify RED**

Run: `apps/api/.venv/Scripts/python.exe -m pytest apps/api/tests/seeds/test_seed_offerings.py -q`

Expected: FAIL because import and seed services do not exist.

- [ ] **Step 3: Implement deterministic conversion**

The CLI accepts `--source-dir`, `--academic-year`, `--term`, and `--output-dir`, chooses source files by exact filename, preserves source SHA-256 and row numbers, emits warnings in the manifest, and sorts records by profile, source row, and offering ID. It must reject a count mismatch instead of silently publishing partial data.

- [ ] **Step 4: Generate the checked-in catalog**

Run:

```powershell
apps/api/.venv/Scripts/python.exe scripts/import_public_catalog.py `
  --source-dir "C:/Users/wohuihaohaoaini/Desktop/网站使用资料" `
  --academic-year 2025-2026 --term 1 `
  --output-dir data/offerings/2025-2026-1
```

Expected: `1054` valid rows total and six `MISSING_COURSE_NAME` warnings in the professor source manifest.

- [ ] **Step 5: Seed idempotently and reconcile removed rows inside the same term/profile source**

Use PostgreSQL upsert keyed by `offering_id`; delete only obsolete rows belonging to source versions in the current manifest. Never delete a different academic year or term.

- [ ] **Step 6: Run tests and verify GREEN**

Run: `apps/api/.venv/Scripts/python.exe -m pytest apps/api/tests/seeds/test_seed_offerings.py -q`

Expected: PASS with exact profile and campus counts.

- [ ] **Step 7: Commit**

```bash
git add scripts/import_public_catalog.py data/offerings apps/api/app/services apps/api/tests/seeds
git commit -m "feat(data): import 2025 term one public offerings"
```

### Task 4: Publish Five 2024 Program Catalogs

**Files:**
- Create: `scripts/import_curriculum_catalog.py`
- Modify: `data/rules/programs/ecology-2024-summary.json`
- Modify: `data/rules/programs/environmental-science-2024-summary.json`
- Create: `data/rules/programs/agricultural-resources-environment-2024.json`
- Create: `data/rules/programs/environmental-engineering-2024.json`
- Create: `data/rules/programs/honors-environmental-biology-2024.json`
- Create: `data/rules/programs/2024-curriculum-manifest.json`
- Modify: `apps/api/app/services/seed_rules.py`
- Modify: `apps/api/tests/seeds/test_seed_rules.py`

**Interfaces:**
- Consumes: existing `parse_curriculum_docx(ValidatedDocument)`.
- Produces: complete `RuleSet.catalog` entries with course name, source credit, primary requirement, term, and selection mode.
- Produces: five public program summaries from `GET /api/v1/programs`.

- [ ] **Step 1: Write failing five-program and curriculum-total tests**

```python
assert set(rule_sets) == {
    "agricultural-resources-environment-2024",
    "ecology-2024",
    "environmental-science-2024",
    "environmental-engineering-2024",
    "honors-environmental-biology-2024",
}
assert requirements["environmental-engineering-2024"]["professional-required"] == Decimal("39.5")
assert requirements["honors-environmental-biology-2024"]["professional-required"] == Decimal("40.5")
```

Also assert every included curriculum candidate maps exactly once, nonstandard terms map to `recommended_term=None`, and every practice candidate maps to an excluded requirement.

- [ ] **Step 2: Run tests and verify RED**

Run: `apps/api/.venv/Scripts/python.exe -m pytest apps/api/tests/seeds/test_seed_rules.py -q`

Expected: FAIL because three programs and all catalogs are missing.

- [ ] **Step 3: Implement section-to-requirement conversion**

Use exact normalized section headings, not course-name guesses:

```python
if "集中实践环节" in section:
    return "practice", SelectionMode.ASSIGNED
if "专业必修课" in section:
    return "professional-required", SelectionMode.AUTO_PRELOADED
if "学术研究类课程组" in section:
    return "research-track", SelectionMode.SELF_SELECT
if "专业选修课" in section:
    return "professional-elective", SelectionMode.SELF_SELECT
return "public-required", SelectionMode.AUTO_PRELOADED
```

Apply recommendation-track-only activation to research groups, preserve `*`, `#`, `△`, and `★` markers as aliases/tags in manifest evidence, and keep practice requirements `included_in_scope=false`.

- [ ] **Step 4: Generate and validate five checked-in rule sets**

Run:

```powershell
apps/api/.venv/Scripts/python.exe scripts/import_curriculum_catalog.py `
  --source-dir "C:/Users/wohuihaohaoaini/Desktop/网站使用资料" `
  --output-dir data/rules/programs
```

Expected parsed course counts: agriculture 119, ecology 110, environmental science 109, environmental engineering 106, honors environmental biology 118.

- [ ] **Step 5: Extend program metadata and seed paths**

Add Chinese school, college, major, entry year, revision, and confirmed source totals. Keep `njau-common-2024` internal and list only the five student programs.

- [ ] **Step 6: Run tests and verify GREEN**

Run: `apps/api/.venv/Scripts/python.exe -m pytest apps/api/tests/seeds/test_seed_rules.py apps/api/tests/api/test_analysis.py -q`

Expected: PASS and five public program IDs.

- [ ] **Step 7: Commit**

```bash
git add scripts/import_curriculum_catalog.py data/rules/programs apps/api/app/services/seed_rules.py apps/api/tests
git commit -m "feat(data): publish five 2024 curriculum catalogs"
```

### Task 5: Add The Read-Only Offering Catalog API

**Files:**
- Create: `apps/api/app/api/routes/offerings.py`
- Modify: `apps/api/app/main.py`
- Create: `apps/api/tests/api/test_offerings.py`

**Interfaces:**
- Produces: `GET /api/v1/offerings?academic_year=YYYY-YYYY&term=1|2&campus=WEIGANG|PUKOU|BINJIANG`.
- Returns: `{ academic_year, term, campus, status, source_versions, offerings }`.

- [ ] **Step 1: Write failing API tests**

```python
response = client.get("/api/v1/offerings", params={
    "academic_year": "2025-2026", "term": 1, "campus": "BINJIANG"
})
assert response.status_code == 200
assert response.json()["status"] == "AVAILABLE"
assert all(item["campus"] in {"BINJIANG", "CAMPUS_UNSPECIFIED"} for item in response.json()["offerings"])
```

Also test missing term data returns `200` with `status=UNAVAILABLE` and an empty list; malformed years, terms, and unsupported campuses return `422`; database row counts do not change.

- [ ] **Step 2: Run tests and verify RED**

Run: `apps/api/.venv/Scripts/python.exe -m pytest apps/api/tests/api/test_offerings.py -q`

Expected: FAIL with 404 route not found.

- [ ] **Step 3: Implement filtered query and response envelope**

Query exact year/term plus `(campus == requested OR campus == CAMPUS_UNSPECIFIED)`, order by profile, category, course name, and section number. Return only public fields and source version labels, never source file paths.

- [ ] **Step 4: Run tests and verify GREEN**

Run: `apps/api/.venv/Scripts/python.exe -m pytest apps/api/tests/api/test_offerings.py -q`

Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add apps/api/app/api/routes/offerings.py apps/api/app/main.py apps/api/tests/api/test_offerings.py
git commit -m "feat(api): expose filtered public offerings"
```

### Task 6: Add The Offering API Client And Suggestions View

**Files:**
- Modify: `apps/web/src/lib/api/generated.ts`
- Modify: `apps/web/src/lib/api/client.ts`
- Modify: `apps/web/src/lib/api/client.test.ts`
- Create: `apps/web/src/features/student-flow/OfferingSuggestions.tsx`
- Create: `apps/web/src/features/student-flow/OfferingSuggestions.test.tsx`

**Interfaces:**
- Produces: `listOfferings(query: OfferingQuery): Promise<OfferingCatalogResponse>`.
- Produces: `<OfferingSuggestions response result />`, where `result.progress` determines which profile groups are still needed.

- [ ] **Step 1: Write failing client URL and component tests**

```ts
await listOfferings({ academicYear: "2025-2026", term: 1, campus: "BINJIANG" });
expect(fetch).toHaveBeenCalledWith(
  "http://localhost:8000/api/v1/offerings?academic_year=2025-2026&term=1&campus=BINJIANG",
);
```

Component tests cover: available profile groups, no stale fallback when unavailable, campus-unspecified cultural courses, and hiding professor/research offerings for `NORMAL` when the requirement is inactive.

- [ ] **Step 2: Run tests and verify RED**

Run: `corepack pnpm --dir apps/web test -- client.test.ts OfferingSuggestions.test.tsx`

Expected: FAIL because client and component do not exist.

- [ ] **Step 3: Regenerate OpenAPI types and implement the client**

Run the API locally, then:

```powershell
corepack pnpm --dir apps/web exec openapi-typescript http://127.0.0.1:8000/openapi.json -o src/lib/api/generated.ts
```

Use `URLSearchParams` and reject non-OK responses with a specific catalog error.

- [ ] **Step 4: Implement the quiet, scannable suggestions band**

Use a full-width bordered section, compact profile tabs or headings, course rows with name/credit/teacher/campus, and visible states:

- `本学期有开课记录`
- `当前学期暂无已导入课程表`
- `校区未注明，请在选课系统确认`
- `本专业课程通常由学校置入或稳定中签`
- `通识与跨专业课程仍需以中签结果为准`

Do not use cards inside cards and do not display source course codes as the primary label.

- [ ] **Step 5: Run tests and verify GREEN**

Run: `corepack pnpm --dir apps/web test -- client.test.ts OfferingSuggestions.test.tsx`

Expected: PASS.

- [ ] **Step 6: Commit**

```bash
git add apps/web/src/lib/api apps/web/src/features/student-flow/OfferingSuggestions*
git commit -m "feat(web): show current public course offerings"
```

### Task 7: Integrate Offering Loading Into The Student Flow

**Files:**
- Modify: `apps/web/src/features/student-flow/StudentCoursePlanner.tsx`
- Modify: `apps/web/src/features/student-flow/AnalysisDashboard.tsx`
- Modify: `apps/web/src/features/student-flow/StudentCoursePlanner.test.tsx`
- Modify: `apps/web/src/features/student-flow/AnalysisDashboard.test.tsx`

**Interfaces:**
- Consumes: `listOfferings()` and `OfferingSuggestions` from Task 6.
- Produces: result page states `loading`, `ready`, `unavailable`, and `error`, with an explicit retry action.

- [ ] **Step 1: Write failing flow tests**

Test that offerings load only after successful analysis, use the submitted year/term/campus, cancel stale responses after restart, preserve the analysis result when offering fetch fails, and retry only the offering request.

- [ ] **Step 2: Run tests and verify RED**

Run: `corepack pnpm --dir apps/web test -- StudentCoursePlanner.test.tsx AnalysisDashboard.test.tsx`

Expected: FAIL because the planner does not request offerings.

- [ ] **Step 3: Add request state and stale-response protection**

```ts
type OfferingState =
  | { kind: "IDLE" | "LOADING" }
  | { kind: "READY"; response: OfferingCatalogResponse }
  | { kind: "ERROR" };
```

Use a request counter mirroring the existing analysis request handling. Restart invalidates both counters. Analysis failure never starts an offering request.

- [ ] **Step 4: Mount the suggestions below unmet requirement recommendations**

Pass the exact analyzed profile and response to `AnalysisDashboard`; keep the formal analysis usable when current offerings are unavailable.

- [ ] **Step 5: Run tests and verify GREEN**

Run: `corepack pnpm --dir apps/web test -- StudentCoursePlanner.test.tsx AnalysisDashboard.test.tsx`

Expected: PASS.

- [ ] **Step 6: Commit**

```bash
git add apps/web/src/features/student-flow
git commit -m "feat(web): connect analysis to offering suggestions"
```

### Task 8: End-To-End Verification, Documentation, Review, And Push

**Files:**
- Modify: `README.md`
- Create: `docs/verification/phase-4-public-catalog.md`

**Interfaces:**
- Produces: reproducible import commands, exact seeded counts, API examples, limitations, and browser QA evidence.

- [ ] **Step 1: Rebuild a clean database**

Run:

```powershell
docker compose down -v
docker compose up -d db
apps/api/.venv/Scripts/alembic.exe -c apps/api/alembic.ini upgrade head
apps/api/.venv/Scripts/python.exe -m app.services.seed_rules
```

Expected: all migrations and both rule/offering seed passes succeed.

- [ ] **Step 2: Run complete API verification**

Run:

```powershell
apps/api/.venv/Scripts/python.exe -m pytest apps/api/tests -q
apps/api/.venv/Scripts/ruff.exe check apps/api
```

Expected: all tests pass and Ruff reports no errors.

- [ ] **Step 3: Run complete web verification**

Run:

```powershell
corepack pnpm --dir apps/web test
corepack pnpm --dir apps/web lint
corepack pnpm --dir apps/web build
```

Expected: all tests pass, lint is clean, and Next production build succeeds.

- [ ] **Step 4: Run browser QA at desktop and mobile sizes**

Start API and web dev servers, then verify:

1. All five programs appear.
2. Binjiang campus can be selected and remains visible on the result page.
3. A 2025-2026 term-one analysis shows matching imported offerings.
4. A term without imported data shows `当前学期暂无已导入课程表` and no old offerings.
5. No personal data retention, grade, GPA, rank, or course-code requirement appears.
6. Long Chinese course names do not overlap at 1440x900, 768x1024, or 390x844.

- [ ] **Step 5: Review the diff for behavioral regressions**

Run: `git diff origin/main...HEAD --check` and inspect changes for stale data fallback, unbounded queries, accidental student persistence, duplicate course mappings, and generated-file drift.

- [ ] **Step 6: Document verified evidence and commit**

```bash
git add README.md docs/verification/phase-4-public-catalog.md
git commit -m "docs: record phase 4 public catalog verification"
```

- [ ] **Step 7: Push the feature branch**

Run: `git push origin codex/phase-4-public-catalog`

Expected: remote branch advances to the final verified commit.

