# NJAU Course Planner

## Local development

Start PostgreSQL with `docker compose up -d postgres`. Run the API health
check with `uv run --directory apps/api pytest tests/api/test_health.py -q`.

Install web dependencies with `corepack pnpm install`, then run the web app
with `corepack pnpm dev:web` at http://localhost:3000. Use
`corepack pnpm lint:web` and `corepack pnpm build:web` for web quality checks.

The runtime and API intentionally contain no grades, scores, GPA, or ranking
fields or logic.

南京农业大学个人课程规划助手，面向已经完成大类分流的学生。

项目根据培养方案、已完成课程和本轮选课情况，帮助学生了解课程模块进度与下一学期需要关注的课程类别。它不连接教务系统账号，不代替学校正式选课或毕业审核，也不分析分数、绩点和排名。

## 当前状态

- 已完成生态学（2024 级）与环境科学（2024 级）需求分析。
- 已确认南京农业大学通识教育六类、8 门、10 学分规则。
- 已完成 V1 产品需求与阶段一实施计划。
- 正在建设项目基础和课程规则引擎。

## 文档

- `docs/superpowers/specs/2026-07-11-njau-course-planner-design.md`
- `docs/superpowers/plans/2026-07-11-njau-course-planner-v1-roadmap.md`
- `docs/superpowers/plans/2026-07-11-njau-course-planner-foundation-rule-engine.md`
