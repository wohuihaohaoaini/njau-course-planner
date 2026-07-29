# Repository README Redesign Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Replace the corrupted repository README with a Chinese-first project, development, and production deployment guide that matches the current codebase.

**Architecture:** Keep the repository root README as the concise entry point for students, developers, and operators. Link to the detailed deployment runbook instead of duplicating every operational detail, and derive every command and configuration claim from checked-in project files.

**Tech Stack:** Markdown, Mermaid, PowerShell, Bash, Docker Compose, Next.js, FastAPI, PostgreSQL, Caddy

## Global Constraints

- Use Chinese for explanatory text and preserve English for commands, paths, APIs, and product names.
- Use the product name “南农选课辅助指南”.
- Do not modify application behavior, APIs, database structure, or deployment behavior.
- Do not include a real server IP, password, private key, database secret, or `.env.production` contents.
- State that student screenshots, spreadsheets, and parsed personal records remain browser-local.
- State that the tool is advisory and does not replace official university review.
- Production examples must use `NEXT_PUBLIC_API_BASE_URL=/`.

---

### Task 1: Rewrite the repository landing README

**Files:**
- Modify: `README.md`
- Reference: `package.json`
- Reference: `apps/web/package.json`
- Reference: `apps/api/pyproject.toml`
- Reference: `compose.yaml`
- Reference: `compose.production.yaml`
- Reference: `.env.production.example`
- Reference: `scripts/deploy-production.sh`
- Reference: `docs/deployment/ip-test-deployment.md`

**Interfaces:**
- Consumes: the checked-in local and production commands from the referenced files
- Produces: one valid Markdown repository entry point with project, architecture, development, deployment, update, rollback, and verification sections

- [ ] **Step 1: Establish the exact README heading structure**

Use these top-level sections in this order:

```markdown
# 南农选课辅助指南
## 项目定位
## 主要功能
## 当前支持范围
## 隐私与使用说明
## 技术架构
## 项目结构
## 本地开发
## 服务器部署
## 线上检查
## 更新与回滚
## 测试与质量检查
## 项目状态
## 相关文档
```

- [ ] **Step 2: Replace the corrupted project introduction**

Write a concise introduction that explicitly states:

```text
第一版面向南京农业大学已经完成大类分流的学生。
工具综合培养方案、已修课程和当前选课状态，重点分析学生需要主动选择的课程与培养方案学期建议。
工具不分析成绩、绩点和排名，不连接教务系统，也不替代学校正式审核。
```

- [ ] **Step 3: Document only current, verified features**

List these capabilities:

```text
选择五份已发布的 2024 级培养方案
浏览器本地导入截图、XLS 和 XLSX
OCR 课程名称纠错与人工确认
按课程名称、学分和合法别名匹配培养方案
展示培养方案模块进度与学生自选课程方向
查询公开开课目录
支持卫岗、浦口和滨江校区
```

Explicitly mark administrator governance, academic-system integration, formal graduation review, and all-university program coverage as outside the current release.

- [ ] **Step 4: Add the privacy and advisory boundary**

Use a visible note that says:

```markdown
> 本工具仅供个人选课规划参考，最终以南京农业大学培养方案、选课系统和学院审核结果为准。
```

Explain that the browser handles student screenshots and records locally, while PostgreSQL stores only public curricula, public rules, and public offering catalogs.

- [ ] **Step 5: Add the architecture diagram and component descriptions**

Use this Mermaid diagram:

```mermaid
flowchart LR
    Browser["学生浏览器"] --> Caddy["Caddy :80"]
    Caddy --> Web["Next.js Web"]
    Caddy -->|"/api/*"| API["FastAPI"]
    API --> DB["PostgreSQL"]
```

Describe `apps/web`, `apps/api`, PostgreSQL, Caddy, and Docker Compose using the dependency versions and responsibilities in the checked-in files.

- [ ] **Step 6: Preserve and correct the local development workflow**

Include these commands in order:

```powershell
uv sync --directory apps/api --locked --all-groups
corepack pnpm install --frozen-lockfile
docker compose up -d postgres
uv run --directory apps/api alembic -c alembic.ini upgrade head
uv run --directory apps/api python -m app.services.seed_rules
uv run --directory apps/api uvicorn app.main:app --reload --port 8000
corepack pnpm --dir apps/web dev
```

Document `NEXT_PUBLIC_API_BASE_URL=http://localhost:8000` for local development and the Windows fallback:

```powershell
corepack pnpm --dir apps/web dev --hostname 127.0.0.1 --port 3200
```

- [ ] **Step 7: Add the safe production deployment summary**

Document Ubuntu 24.04, Docker Engine, Buildx, the Docker Compose plugin, Git clone, `DEPLOY_HOST`, and:

```bash
./scripts/deploy-production.sh codex/production-ip-deployment
```

State that production uses `NEXT_PUBLIC_API_BASE_URL=/`, generates a random PostgreSQL password, gives `.env.production` mode `600`, exposes only TCP 80, and keeps 3000, 8000, and 5432 on Docker networks. Link detailed setup to `docs/deployment/ip-test-deployment.md`.

- [ ] **Step 8: Add checks, updates, rollback, and project status**

Include:

```bash
docker compose --env-file .env.production -f compose.production.yaml ps
curl --fail http://127.0.0.1/
curl --fail http://127.0.0.1/api/v1/health
curl --fail http://127.0.0.1/api/v1/programs
```

Explain that updates require a pushed Git commit and rerunning the deployment script, while rollback preserves the PostgreSQL volume and `.env.production`. State that the current IP test uses HTTP and requires a domain plus HTTPS before wider use.

- [ ] **Step 9: Review the README as a GitHub landing page**

Confirm the first screen answers what the project is, who it serves, what it does, and its advisory boundary before showing developer commands.

- [ ] **Step 10: Commit the README**

```bash
git add README.md
git commit -m "docs: rewrite repository README"
```

### Task 2: Validate and publish the README

**Files:**
- Verify: `README.md`
- Verify: `docs/superpowers/specs/2026-07-29-readme-redesign-design.md`
- Verify: `docs/superpowers/plans/2026-07-29-readme-redesign.md`

**Interfaces:**
- Consumes: the completed root README and repository deployment contracts
- Produces: a clean pushed branch and an updated PR #6

- [ ] **Step 1: Verify Markdown structure**

Run:

```powershell
$text = Get-Content -Raw -Encoding utf8 README.md
if (($text.ToCharArray() | Where-Object { $_ -eq [char]96 }).Count % 6 -ne 0) { throw "Unbalanced fenced code blocks" }
Select-String -Path README.md -Pattern '^# ' -Encoding utf8
Select-String -Path README.md -Pattern '^## ' -Encoding utf8
```

Expected: one H1, the planned H2 sections, and balanced triple-backtick fences.

- [ ] **Step 2: Scan for corruption and sensitive values**

Run:

```powershell
rg -n "锛|鈻|BEGIN .* PRIVATE KEY" README.md
rg -n -P "\b(?!127\.0\.0\.1\b)(?:[0-9]{1,3}\.){3}[0-9]{1,3}\b" README.md
```

Expected: no matches.

- [ ] **Step 3: Verify deployment contracts referenced by README**

Run:

```powershell
rg -n "NEXT_PUBLIC_API_BASE_URL=/|80:80|service_completed_successfully" .env.production.example compose.production.yaml
rg -n "deploy-production.sh|api/v1/health|api/v1/programs" README.md
```

Expected: README statements agree with the checked-in production configuration.

- [ ] **Step 4: Run repository whitespace validation**

Run:

```bash
git diff --check
git status --short
```

Expected: no whitespace errors and only the intended README/plan work before the final plan commit is accounted for.

- [ ] **Step 5: Commit this implementation plan**

```bash
git add docs/superpowers/plans/2026-07-29-readme-redesign.md
git commit -m "docs: plan repository README rewrite"
```

- [ ] **Step 6: Push and verify PR #6**

Run:

```bash
git push origin codex/production-ip-deployment
gh pr view 6 --json url,headRefOid,mergeable,isDraft
```

Expected: the PR head equals the local branch head and remains mergeable.
