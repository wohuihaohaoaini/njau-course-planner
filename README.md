# NJAU Course Planner

## Local development

1. `docker compose up -d postgres`
2. `uv run --directory apps/api alembic -c alembic.ini upgrade head`
3. `uv run --directory apps/api python -m app.services.seed_rules`
4. `uv run --directory apps/api uvicorn app.main:app --reload --port 8000`
5. `pnpm --dir apps/web dev`

Use `corepack pnpm --dir apps/web dev` when pnpm is managed by Corepack. On
Windows hosts that reserve port 3000, run
`corepack pnpm --dir apps/web dev --hostname 127.0.0.1 --port 3200`.

The API stores only public rules. Student course inputs are analyzed in memory
and are not persisted.

南京农业大学个人课程规划助手，面向已经完成大类分流的学生。

项目根据培养方案、已完成课程和本轮选课情况，帮助学生了解课程模块进度与下一学期需要关注的课程类别。它不连接教务系统账号，不代替学校正式选课或毕业审核，也不分析分数、绩点和排名。

## 当前状态

- 已完成生态学（2024 级）与环境科学（2024 级）需求分析。
- 已确认南京农业大学通识教育六类、8 门、10 学分规则。
- 已完成 V1 产品需求与阶段一实施计划。
- 阶段一项目基础和课程规则引擎已完成。

## 文档

- `docs/superpowers/specs/2026-07-11-njau-course-planner-design.md`
- `docs/superpowers/plans/2026-07-11-njau-course-planner-v1-roadmap.md`
- `docs/superpowers/plans/2026-07-11-njau-course-planner-foundation-rule-engine.md`
