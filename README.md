# NJAU Course Planner

## Local development

From a clean checkout, install the locked Python and Node dependencies from
the repository root:

```powershell
uv sync --directory apps/api --locked --all-groups
corepack pnpm install --frozen-lockfile
```

Start PostgreSQL, migrate the public schema, and seed the public rule data:

```powershell
docker compose up -d postgres
docker compose ps postgres
uv run --directory apps/api alembic -c alembic.ini upgrade head
uv run --directory apps/api python -m app.services.seed_rules
```

`docker compose ps postgres` should show a healthy service before starting the
API. The seed command is idempotent and may be run again after rule-data
changes.

The web client defaults to `http://localhost:8000` when
`NEXT_PUBLIC_API_BASE_URL` is unset. To configure it explicitly, copy
`apps/web/.env.example` to `apps/web/.env.local` and set, for local
development:

```powershell
Copy-Item apps/web/.env.example apps/web/.env.local
```

Set `NEXT_PUBLIC_API_BASE_URL=http://localhost:8000` in
`apps/web/.env.local` for local development.

Run the API and web development servers in separate terminals:

In the first terminal, start the API:

```powershell
uv run --directory apps/api uvicorn app.main:app --reload --port 8000
```

In a second terminal, start the web client:

```powershell
corepack pnpm --dir apps/web dev
```

On Windows hosts where port 3000 is unavailable, start the web terminal with:

```powershell
corepack pnpm --dir apps/web dev --hostname 127.0.0.1 --port 3200
```

The API permits the `http://127.0.0.1:3200` development origin for this
fallback.

For a deployed web client, configure the API's permitted origins in
`apps/api/.env` (or the deployment environment) as a JSON array. The value
must use this exact JSON syntax:

```dotenv
NJAU_CORS_ORIGINS=["https://planner.example.edu","https://planner-preview.example.edu"]
```

Without `NJAU_CORS_ORIGINS`, the API permits only the two local development
origins: `http://localhost:3000` and `http://127.0.0.1:3200`.

## Service checks

`GET /api/v1/health` is a liveness check only; it does not establish a
database connection. Database-dependent readiness is demonstrated by the
accepted `GET /api/v1/programs` and `POST /api/v1/analysis/course-plan`
requests used in the acceptance checks.

The API stores only public rules. Student course inputs are analyzed in memory
and are not persisted.

## Public document parsing

`POST /api/v1/parsing/documents` accepts one public curriculum DOCX, public
course-list XLS/XLSX, or freshman-handbook PDF. Uploads are parsed in bounded
memory, are never written to disk or PostgreSQL, and are released when the
request ends. The endpoint does not accept academic-system credentials.

Phase 2A covers public documents only. Phase 2B parses a student's own
course-selection history locally in the browser; personal records and images
are not sent to or retained by the API. Parsed results are advisory and do not
replace the university's official selection or graduation review.

See `docs/verification/phase-2a-document-parsing.md` for accepted reference
counts, privacy checks, and repeatable verification commands.

Phase 1 maintains one current published public-rule snapshot for each
cohort-based `program_version_id`; reseeding reconciles that snapshot with the
checked-in JSON. Immutable publication history, draft/review workflows, and
rollback are deliberately deferred to Phase 5 governance work.

南京农业大学个人课程规划助手，面向已经完成大类分流的学生。后续更新未分流学生。

项目根据培养方案、已完成课程和本轮选课情况，帮助学生了解课程模块进度与下一学期需要关注的课程类别。它不连接教务系统账号，不代替学校正式选课或毕业审核，也不分析分数、绩点和排名。

## 当前状态

- 已发布农业资源与环境、生态学、环境工程、环境科学、生命科学实验班（环境生物学方向）五份 2024 级培养方案目录。
- 已完成浏览器本地 XLS/XLSX 与图片课程记录导入、人工确认、课程状态复核和无状态培养方案分析流程。
- 已导入 2025-2026 学年第一学期三类公开开课记录，共 1054 条；结果页只对仍有缺口的课程方向显示当前校区建议。
- 已确认南京农业大学通识教育六类、8 门、10 学分规则，且分析合同拒绝成绩、绩点和排名字段。
- 公共规则发布治理、浏览器 IndexedDB 持久化、端到端试用和正式部署仍未完成；当前版本属于内部验证版本。

## 文档

- `docs/superpowers/specs/2026-07-11-njau-course-planner-design.md`
- `docs/superpowers/plans/2026-07-11-njau-course-planner-v1-roadmap.md`
- `docs/superpowers/plans/2026-07-11-njau-course-planner-foundation-rule-engine.md`
- `docs/verification/phase-4-public-catalog.md`
