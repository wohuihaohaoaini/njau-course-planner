# NJAU Course Planner Foundation and Rule Engine Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox ('- [ ]') syntax for tracking.

**Goal:** 建立可测试的项目骨架、公共规则数据模型和课程分析 API，正确计算南京农业大学 2024 级公共通识要求及生态学、环境科学方案摘要，并从所有数据合同中排除成绩因素。

**Architecture:** 项目采用单仓库结构：Next.js 负责学生端，FastAPI 提供无状态分析接口，PostgreSQL 只保存公共培养方案和规则。规则引擎保持纯函数，个人课程输入只在请求内存中参与计算，不写数据库；前端个人持久化留到第三阶段使用 IndexedDB 完成。

**Tech Stack:** Node.js 20.9 以上、Next.js App Router、TypeScript 5.1 以上、React、Python 3.12、FastAPI、Pydantic 2、SQLAlchemy 2.0、Alembic、PostgreSQL 17、pytest、Vitest、Testing Library、Playwright、OpenAPI TypeScript。

## Global Constraints

- 第一版面向南京农业大学已经完成大类分流、未转专业的本科生。
- 第一版先支持生态学（2024 级）和环境科学（2024 级）。
- 不登录教务系统，不收集教务账号、密码、验证码或 Cookie。
- 不读取、保存或分析分数、平均分、绩点、排名和推免概率。
- API 模型必须拒绝 grade、score、gpa 和 rank 等额外字段。
- PostgreSQL 只保存公共课程、培养方案、规则、来源和管理数据。
- 第一阶段不建立任何 student、transcript、grade、profile 或 analysis_history 表。
- 集中实践、实习和毕业环节不进入课程进度。
- 同一课程只能计入一个普通学分模块，但可以同时更新创新创业等附加标签。
- 没有当期开课列表时，推荐结果只写课程要求或类别，不写具体课堂。
- 所有数值学分使用 Decimal，禁止使用二进制浮点数累计。
- 所有测试命令必须在 Windows PowerShell 和 CI 环境中可运行。
- Node 与 Python 依赖在首次安装后提交锁文件，不使用未锁定的生产依赖。

---

## 文件结构

本阶段结束时应形成以下结构：

~~~text
.
├── .editorconfig
├── .gitignore
├── README.md
├── compose.yaml
├── package.json
├── pnpm-lock.yaml
├── pnpm-workspace.yaml
├── apps
│   ├── api
│   │   ├── alembic
│   │   │   ├── env.py
│   │   │   └── versions
│   │   │       └── 0001_public_rules.py
│   │   ├── alembic.ini
│   │   ├── app
│   │   │   ├── api
│   │   │   │   └── routes
│   │   │   │       ├── analysis.py
│   │   │   │       ├── health.py
│   │   │   │       └── programs.py
│   │   │   ├── core
│   │   │   │   └── config.py
│   │   │   ├── db
│   │   │   │   ├── base.py
│   │   │   │   ├── models
│   │   │   │   │   ├── catalog.py
│   │   │   │   │   ├── program.py
│   │   │   │   │   └── rules.py
│   │   │   │   └── session.py
│   │   │   ├── domain
│   │   │   │   ├── catalog.py
│   │   │   │   ├── contracts.py
│   │   │   │   ├── enums.py
│   │   │   │   ├── matcher.py
│   │   │   │   ├── planner.py
│   │   │   │   ├── rule_engine.py
│   │   │   │   └── rules.py
│   │   │   ├── repositories
│   │   │   │   └── public_rules.py
│   │   │   ├── services
│   │   │   │   ├── analyze_course_plan.py
│   │   │   │   └── seed_rules.py
│   │   │   └── main.py
│   │   ├── pyproject.toml
│   │   ├── tests
│   │   │   ├── __init__.py
│   │   │   ├── api
│   │   │   │   ├── test_analysis.py
│   │   │   │   └── test_health.py
│   │   │   ├── db
│   │   │   │   └── test_public_schema.py
│   │   │   ├── domain
│   │   │   │   ├── __init__.py
│   │   │   │   ├── test_contracts.py
│   │   │   │   ├── test_matcher.py
│   │   │   │   ├── test_planner.py
│   │   │   │   └── test_rule_engine.py
│   │   │   ├── seeds
│   │   │   │   └── test_seed_rules.py
│   │   │   └── conftest.py
│   │   └── uv.lock
│   └── web
│       ├── src
│       │   ├── app
│       │   │   ├── internal
│       │   │   │   └── rule-check
│       │   │   │       └── page.tsx
│       │   │   ├── layout.tsx
│       │   │   └── page.tsx
│       │   ├── features
│       │   │   └── rule-check
│       │   │       ├── RuleCheckPanel.test.tsx
│       │   │       └── RuleCheckPanel.tsx
│       │   └── lib
│       │       └── api
│       │           ├── client.ts
│       │           └── generated.ts
│       ├── package.json
│       └── vitest.config.ts
├── data
│   └── rules
│       ├── common
│       │   └── njau-2024.json
│       └── programs
│           ├── ecology-2024-summary.json
│           └── environmental-science-2024-summary.json
└── docs
    └── architecture
        └── data-boundaries.md
~~~

---

### Task 1: 建立仓库、运行环境和健康检查

**Files:**
- Create: '.editorconfig'
- Create: '.gitignore'
- Create: 'README.md'
- Create: 'compose.yaml'
- Create: 'package.json'
- Create: 'pnpm-workspace.yaml'
- Create: 'apps/api/app/main.py'
- Create: 'apps/api/app/api/routes/health.py'
- Create: 'apps/api/tests/__init__.py'
- Create: 'apps/api/tests/domain/__init__.py'
- Create: 'apps/api/tests/api/test_health.py'
- Create: 'apps/web/src/app/page.tsx'

**Interfaces:**
- Produces: FastAPI app object 'app.main:app'
- Produces: GET '/api/v1/health' returning '{"status":"ok"}'
- Produces: Next.js development server at port 3000
- Produces: PostgreSQL development service at port 5432

- [ ] **Step 1: 初始化 Git 和项目工具链**

Run:

~~~powershell
git init
corepack enable
uv init --bare --python 3.12 apps/api
uv add --project apps/api fastapi pydantic pydantic-settings sqlalchemy alembic "psycopg[binary]" uvicorn
uv add --project apps/api --dev pytest pytest-cov httpx ruff
~~~

Expected:

~~~text
Initialized empty Git repository
apps/api/pyproject.toml exists
apps/api/uv.lock exists
~~~

- [ ] **Step 2: 写后端健康检查失败测试**

Create empty 'apps/api/tests/__init__.py' and 'apps/api/tests/domain/__init__.py' so shared test fixtures can be imported deterministically.

Create 'apps/api/tests/api/test_health.py':

~~~python
from fastapi.testclient import TestClient

from app.main import app


def test_health_returns_ok() -> None:
    response = TestClient(app).get("/api/v1/health")

    assert response.status_code == 200
    assert response.json() == {"status": "ok"}
~~~

- [ ] **Step 3: 运行测试并确认失败**

Run:

~~~powershell
uv run --directory apps/api pytest tests/api/test_health.py -q
~~~

Expected: FAIL because 'app.main' or the route does not exist.

- [ ] **Step 4: 实现最小 FastAPI 应用**

Create 'apps/api/app/api/routes/health.py':

~~~python
from typing import Literal

from fastapi import APIRouter
from pydantic import BaseModel


router = APIRouter(prefix="/health", tags=["health"])


class HealthResponse(BaseModel):
    status: Literal["ok"]


@router.get("", response_model=HealthResponse)
def health() -> HealthResponse:
    return HealthResponse(status="ok")
~~~

Create 'apps/api/app/main.py':

~~~python
from fastapi import FastAPI

from app.api.routes.health import router as health_router


def create_app() -> FastAPI:
    application = FastAPI(title="NJAU Course Planner API", version="0.1.0")
    application.include_router(health_router, prefix="/api/v1")
    return application


app = create_app()
~~~

- [ ] **Step 5: 建立本地 PostgreSQL 服务**

Create '.gitignore':

~~~gitignore
node_modules/
.next/
.venv/
__pycache__/
.pytest_cache/
.ruff_cache/
.coverage
htmlcov/
.env
*.pyc
~~~

Create '.editorconfig':

~~~ini
root = true

[*]
charset = utf-8
end_of_line = lf
insert_final_newline = true
indent_style = space
indent_size = 2

[*.py]
indent_size = 4
~~~

Create 'compose.yaml':

~~~yaml
services:
  postgres:
    image: postgres:17-alpine
    environment:
      POSTGRES_DB: njau_course_planner
      POSTGRES_USER: planner
      POSTGRES_PASSWORD: planner_local_only
    ports:
      - "5432:5432"
    healthcheck:
      test: ["CMD-SHELL", "pg_isready -U planner -d njau_course_planner"]
      interval: 5s
      timeout: 5s
      retries: 10
    volumes:
      - njau_planner_pgdata:/var/lib/postgresql/data

volumes:
  njau_planner_pgdata:
~~~

Create root 'package.json':

~~~json
{
  "name": "njau-course-planner",
  "private": true,
  "packageManager": "pnpm@10",
  "scripts": {
    "dev:web": "pnpm --dir apps/web dev",
    "test:web": "pnpm --dir apps/web test",
    "lint:web": "pnpm --dir apps/web lint",
    "build:web": "pnpm --dir apps/web build"
  }
}
~~~

Create 'pnpm-workspace.yaml':

~~~yaml
packages:
  - "apps/web"
~~~

Create initial 'README.md':

~~~markdown
# NJAU Course Planner

南京农业大学个人课程规划助手。当前阶段只建立公共规则与无状态分析内核。

学生课程输入不会写入 PostgreSQL，分数、绩点和排名不属于数据合同。
~~~

Scaffold and lock the web workspace:

~~~powershell
pnpm create next-app@latest apps/web --ts --eslint --tailwind --app --src-dir --import-alias "@/*" --use-pnpm
pnpm --dir apps/web add -D vitest jsdom @testing-library/react @testing-library/jest-dom @testing-library/user-event openapi-typescript
pnpm install
~~~

Expected: 'apps/web/package.json' and the root 'pnpm-lock.yaml' exist.

- [ ] **Step 6: 运行健康检查与基础质量检查**

Run:

~~~powershell
docker compose up -d postgres
uv run --directory apps/api pytest tests/api/test_health.py -q
uv run --directory apps/api ruff check app tests
pnpm lint:web
pnpm build:web
~~~

Expected: health test PASS, Ruff reports no errors, Next.js lint and build succeed.

- [ ] **Step 7: 提交项目骨架**

Run:

~~~powershell
git add .editorconfig .gitignore README.md compose.yaml package.json pnpm-workspace.yaml pnpm-lock.yaml apps/api apps/web
git commit -m "chore: scaffold course planner workspace"
~~~

---

### Task 2: 定义不含成绩因素的严格分析合同

**Files:**
- Create: 'apps/api/app/domain/enums.py'
- Create: 'apps/api/app/domain/contracts.py'
- Create: 'apps/api/tests/domain/test_contracts.py'

**Interfaces:**
- Produces: 'StudentCourseRecord'
- Produces: 'AnalysisRequest'
- Produces: 'RequirementProgress'
- Produces: 'Recommendation'
- Produces: 'AnalysisResponse'
- Produces: enums 'CourseStatus', 'SelectionMode', 'AnalysisGoal', 'Confidence', 'RequirementKind', 'CountingMode'

- [ ] **Step 1: 写额外成绩字段必须被拒绝的测试**

Create 'apps/api/tests/domain/test_contracts.py':

~~~python
from decimal import Decimal

import pytest
from pydantic import ValidationError

from app.domain.contracts import AnalysisRequest, StudentCourseRecord
from app.domain.enums import AnalysisGoal, CourseStatus


def valid_course() -> dict[str, object]:
    return {
        "record_id": "r-1",
        "course_name": "中文写作",
        "credits": "1.0",
        "academic_year": "2024-2025",
        "term": 1,
        "source_attribute": "选修",
        "source_system": "文学艺术",
        "status": "COMPLETED",
    }


@pytest.mark.parametrize("field", ["grade", "score", "gpa", "rank"])
def test_student_course_rejects_grade_related_fields(field: str) -> None:
    payload = valid_course()
    payload[field] = 90

    with pytest.raises(ValidationError):
        StudentCourseRecord.model_validate(payload)


def test_analysis_request_uses_decimal_credits() -> None:
    request = AnalysisRequest(
        program_version_id="ecology-2024",
        goal=AnalysisGoal.NORMAL,
        current_academic_year="2025-2026",
        current_term=2,
        courses=[StudentCourseRecord.model_validate(valid_course())],
    )

    assert request.courses[0].credits == Decimal("1.0")
    assert request.courses[0].status is CourseStatus.COMPLETED
~~~

- [ ] **Step 2: 运行合同测试并确认失败**

Run:

~~~powershell
uv run --directory apps/api pytest tests/domain/test_contracts.py -q
~~~

Expected: FAIL because domain contracts do not exist.

- [ ] **Step 3: 实现枚举**

Create 'apps/api/app/domain/enums.py':

~~~python
from enum import StrEnum


class CourseStatus(StrEnum):
    COMPLETED = "COMPLETED"
    IN_PROGRESS = "IN_PROGRESS"
    SELECTED_STABLE = "SELECTED_STABLE"
    LOTTERY_PENDING = "LOTTERY_PENDING"
    AUTO_PRELOADED = "AUTO_PRELOADED"
    NOT_SELECTED = "NOT_SELECTED"
    INCOMPLETE_MANUAL = "INCOMPLETE_MANUAL"
    UNRESOLVED = "UNRESOLVED"


class SelectionMode(StrEnum):
    AUTO_PRELOADED = "AUTO_PRELOADED"
    SELF_SELECT = "SELF_SELECT"
    LOTTERY = "LOTTERY"
    ASSIGNED = "ASSIGNED"
    UNKNOWN = "UNKNOWN"


class AnalysisGoal(StrEnum):
    NORMAL = "NORMAL"
    RECOMMENDATION_TRACK = "RECOMMENDATION_TRACK"
    UNDECIDED = "UNDECIDED"


class Confidence(StrEnum):
    HIGH = "HIGH"
    MEDIUM = "MEDIUM"
    NEEDS_CONFIRMATION = "NEEDS_CONFIRMATION"


class RequirementKind(StrEnum):
    ORDINARY = "ORDINARY"
    GENERAL_EDUCATION = "GENERAL_EDUCATION"
    ADDITIONAL_TAG = "ADDITIONAL_TAG"
    PRACTICE_EXCLUDED = "PRACTICE_EXCLUDED"


class CountingMode(StrEnum):
    PRIMARY = "PRIMARY"
    TAG = "TAG"
~~~

- [ ] **Step 4: 实现严格 Pydantic 合同**

Create 'apps/api/app/domain/contracts.py':

~~~python
from decimal import Decimal
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field

from app.domain.enums import (
    AnalysisGoal,
    Confidence,
    CourseStatus,
    SelectionMode,
)


class StrictModel(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)


class StudentCourseRecord(StrictModel):
    record_id: str = Field(min_length=1, max_length=80)
    course_code: str | None = Field(default=None, max_length=80)
    course_name: str = Field(min_length=1, max_length=200)
    credits: Decimal = Field(gt=0, le=30, max_digits=4, decimal_places=1)
    academic_year: str = Field(pattern=r"^\d{4}-\d{4}$")
    term: Literal[1, 2]
    source_attribute: str | None = Field(default=None, max_length=100)
    source_system: str | None = Field(default=None, max_length=100)
    status: CourseStatus
    selection_mode: SelectionMode = SelectionMode.UNKNOWN
    confirmed_course_id: str | None = Field(default=None, max_length=120)


class SelectionLimits(StrictModel):
    maximum_total_credits: Decimal | None = Field(default=None, gt=0, le=60)
    maximum_general_education_credits: Decimal | None = Field(
        default=None, gt=0, le=20
    )
    current_selected_credits: Decimal = Field(default=Decimal("0"), ge=0, le=60)
    current_general_education_credits: Decimal = Field(
        default=Decimal("0"), ge=0, le=20
    )


class AnalysisRequest(StrictModel):
    program_version_id: str = Field(min_length=1, max_length=120)
    goal: AnalysisGoal
    current_academic_year: str = Field(pattern=r"^\d{4}-\d{4}$")
    current_term: Literal[1, 2]
    courses: list[StudentCourseRecord] = Field(max_length=500)
    limits: SelectionLimits | None = None


class Evidence(StrictModel):
    source_document: str
    source_version: str
    rule_id: str
    explanation: str


class RequirementProgress(StrictModel):
    requirement_id: str
    name: str
    required_credits: Decimal
    required_courses: int
    completed_credits: Decimal
    completed_courses: int
    stable_projected_credits: Decimal
    stable_projected_courses: int
    lottery_projected_credits: Decimal
    lottery_projected_courses: int
    missing_credits: Decimal
    missing_courses: int
    remaining_after_stable_credits: Decimal
    remaining_after_stable_courses: int
    remaining_if_lottery_wins_credits: Decimal
    remaining_if_lottery_wins_courses: int
    confidence: Confidence
    evidence: list[Evidence]


class Recommendation(StrictModel):
    priority: int = Field(ge=1, le=100)
    action: Literal[
        "CHECK_AUTO_PRELOADED",
        "SELECT_REQUIRED_COURSE",
        "WATCH_REQUIREMENT",
        "PREPARE_LOTTERY_BACKUP",
        "DEFER_TO_LATER_TERM",
    ]
    target_requirement_id: str
    target_course_id: str | None = None
    reason: str
    evidence: list[Evidence]


class UnresolvedCourse(StrictModel):
    record_id: str
    course_name: str
    reason: str


class AnalysisResponse(StrictModel):
    program_version_id: str
    rule_version: str
    progress: list[RequirementProgress]
    recommendations: list[Recommendation]
    unresolved_courses: list[UnresolvedCourse]
~~~

- [ ] **Step 5: 运行合同测试**

Run:

~~~powershell
uv run --directory apps/api pytest tests/domain/test_contracts.py -q
uv run --directory apps/api ruff check app/domain tests/domain
~~~

Expected: all contract tests PASS and Ruff reports no errors.

- [ ] **Step 6: 提交合同**

Run:

~~~powershell
git add apps/api/app/domain apps/api/tests/domain/test_contracts.py
git commit -m "feat: define score-free analysis contracts"
~~~

---

### Task 3: 实现课程名称归一化和确定性匹配

**Files:**
- Create: 'apps/api/app/domain/catalog.py'
- Create: 'apps/api/app/domain/matcher.py'
- Create: 'apps/api/tests/domain/test_matcher.py'

**Interfaces:**
- Consumes: 'StudentCourseRecord'
- Produces: 'CatalogCourse'
- Produces: 'CourseMatch'
- Produces: 'normalize_course_name(value: str) -> str'
- Produces: 'match_course(record, catalog) -> CourseMatch'

- [ ] **Step 1: 写匹配顺序测试**

Create 'apps/api/tests/domain/test_matcher.py':

~~~python
from decimal import Decimal

from app.domain.catalog import CatalogCourse
from app.domain.contracts import StudentCourseRecord
from app.domain.enums import Confidence, CourseStatus
from app.domain.matcher import match_course, normalize_course_name


CATALOG = [
    CatalogCourse(
        course_id="njau.chinese-writing",
        course_code="GE1001",
        name="中文写作",
        credits=Decimal("1.0"),
        aliases=[],
        primary_requirement_id="general.literature",
        tag_requirement_ids=[],
    ),
    CatalogCourse(
        course_id="njau.general-ecology-1",
        course_code="ECO2001",
        name="普通生态学 I（个体、种群）",
        credits=Decimal("2.0"),
        aliases=["普通生态学I(个体、种群)"],
        primary_requirement_id="ecology.professional-core",
        tag_requirement_ids=[],
    ),
]


def record(name: str, credits: str, code: str | None = None) -> StudentCourseRecord:
    return StudentCourseRecord(
        record_id=name,
        course_code=code,
        course_name=name,
        credits=Decimal(credits),
        academic_year="2025-2026",
        term=2,
        status=CourseStatus.COMPLETED,
    )


def test_normalization_handles_width_spaces_and_brackets() -> None:
    assert normalize_course_name("普通生态学 I（个体、种群）") == (
        normalize_course_name("普通生态学I(个体、种群)")
    )


def test_code_match_has_high_confidence() -> None:
    result = match_course(record("名称发生变化", "1.0", "GE1001"), CATALOG)

    assert result.course_id == "njau.chinese-writing"
    assert result.confidence is Confidence.HIGH
    assert result.method == "COURSE_CODE"


def test_name_and_credit_match_without_course_code() -> None:
    result = match_course(record("普通生态学I(个体、种群)", "2.0"), CATALOG)

    assert result.course_id == "njau.general-ecology-1"
    assert result.method in {"NORMALIZED_NAME_AND_CREDIT", "ALIAS_AND_CREDIT"}


def test_same_name_with_different_credit_is_unresolved() -> None:
    result = match_course(record("中文写作", "2.0"), CATALOG)

    assert result.course_id is None
    assert result.confidence is Confidence.NEEDS_CONFIRMATION
~~~

- [ ] **Step 2: 运行测试并确认失败**

Run:

~~~powershell
uv run --directory apps/api pytest tests/domain/test_matcher.py -q
~~~

Expected: FAIL because catalog and matcher modules do not exist.

- [ ] **Step 3: 实现课程目录模型**

Create 'apps/api/app/domain/catalog.py':

~~~python
from decimal import Decimal

from pydantic import Field

from app.domain.contracts import StrictModel
from app.domain.enums import Confidence, SelectionMode


class CatalogCourse(StrictModel):
    course_id: str
    course_code: str | None = None
    name: str
    credits: Decimal = Field(gt=0, le=30, max_digits=4, decimal_places=1)
    aliases: list[str]
    primary_requirement_id: str
    tag_requirement_ids: list[str]
    recommended_term: int | None = Field(default=None, ge=1, le=8)
    selection_mode: SelectionMode = SelectionMode.UNKNOWN


class CourseMatch(StrictModel):
    record_id: str
    course_id: str | None
    method: str
    confidence: Confidence
    reason: str
~~~

- [ ] **Step 4: 实现确定性匹配**

Create 'apps/api/app/domain/matcher.py':

~~~python
import re
import unicodedata
from decimal import Decimal

from app.domain.catalog import CatalogCourse, CourseMatch
from app.domain.contracts import StudentCourseRecord
from app.domain.enums import Confidence


def normalize_course_name(value: str) -> str:
    normalized = unicodedata.normalize("NFKC", value).casefold()
    normalized = normalized.replace("（", "(").replace("）", ")")
    return re.sub(r"\s+", "", normalized)


def same_credit(left: Decimal, right: Decimal) -> bool:
    return left.quantize(Decimal("0.1")) == right.quantize(Decimal("0.1"))


def match_course(
    record: StudentCourseRecord,
    catalog: list[CatalogCourse],
) -> CourseMatch:
    if record.confirmed_course_id is not None:
        confirmed = next(
            (course for course in catalog if course.course_id == record.confirmed_course_id),
            None,
        )
        if confirmed is not None:
            return CourseMatch(
                record_id=record.record_id,
                course_id=confirmed.course_id,
                method="STUDENT_CONFIRMED",
                confidence=Confidence.HIGH,
                reason="学生已在校对页确认课程对应关系",
            )

    if record.course_code:
        code = record.course_code.casefold()
        coded = next(
            (
                course
                for course in catalog
                if course.course_code is not None
                and course.course_code.casefold() == code
            ),
            None,
        )
        if coded is not None:
            return CourseMatch(
                record_id=record.record_id,
                course_id=coded.course_id,
                method="COURSE_CODE",
                confidence=Confidence.HIGH,
                reason="课程代码精确匹配",
            )

    target = normalize_course_name(record.course_name)
    for course in catalog:
        if (
            normalize_course_name(course.name) == target
            and same_credit(record.credits, course.credits)
        ):
            return CourseMatch(
                record_id=record.record_id,
                course_id=course.course_id,
                method="NORMALIZED_NAME_AND_CREDIT",
                confidence=Confidence.HIGH,
                reason="归一化课程名称与学分精确匹配",
            )

    for course in catalog:
        if not same_credit(record.credits, course.credits):
            continue
        if target in {normalize_course_name(alias) for alias in course.aliases}:
            return CourseMatch(
                record_id=record.record_id,
                course_id=course.course_id,
                method="ALIAS_AND_CREDIT",
                confidence=Confidence.MEDIUM,
                reason="已审核课程别名与学分匹配",
            )

    return CourseMatch(
        record_id=record.record_id,
        course_id=None,
        method="UNRESOLVED",
        confidence=Confidence.NEEDS_CONFIRMATION,
        reason="没有课程代码，且名称与学分不能确定对应课程",
    )
~~~

- [ ] **Step 5: 运行匹配测试**

Run:

~~~powershell
uv run --directory apps/api pytest tests/domain/test_matcher.py -q
~~~

Expected: all matcher tests PASS.

- [ ] **Step 6: 提交匹配器**

Run:

~~~powershell
git add apps/api/app/domain/catalog.py apps/api/app/domain/matcher.py apps/api/tests/domain/test_matcher.py
git commit -m "feat: add deterministic course matching"
~~~

---

### Task 4: 实现纯函数规则引擎

**Files:**
- Create: 'apps/api/app/domain/rules.py'
- Create: 'apps/api/app/domain/rule_engine.py'
- Create: 'apps/api/tests/domain/test_rule_engine.py'

**Interfaces:**
- Consumes: 'AnalysisRequest', 'CatalogCourse'
- Produces: 'RequirementRule', 'RuleSet'
- Produces: 'analyze_progress(request: AnalysisRequest, rules: RuleSet) -> AnalysisResponse'

- [ ] **Step 1: 写通识缺项、预计进度和实践排除测试**

Create 'apps/api/tests/domain/test_rule_engine.py' with fixtures containing:

~~~python
from decimal import Decimal

from app.domain.catalog import CatalogCourse
from app.domain.contracts import AnalysisRequest, StudentCourseRecord
from app.domain.enums import (
    AnalysisGoal,
    CourseStatus,
    CountingMode,
    RequirementKind,
)
from app.domain.rule_engine import analyze_progress
from app.domain.rules import RequirementRule, RuleSet


def requirement(
    requirement_id: str,
    name: str,
    credits: str,
    courses: int,
    kind: RequirementKind = RequirementKind.GENERAL_EDUCATION,
    included: bool = True,
) -> RequirementRule:
    priorities = {
        "general.history": 10,
        "general.philosophy": 20,
        "general.literature": 30,
        "general.social": 40,
        "general.science": 50,
        "general.foreign": 60,
    }
    return RequirementRule(
        requirement_id=requirement_id,
        name=name,
        minimum_credits=Decimal(credits),
        minimum_courses=courses,
        recommendation_priority=priorities[requirement_id],
        kind=kind,
        counting_mode=CountingMode.PRIMARY,
        included_in_scope=included,
        active_goals=[],
        source_document="2024-2025-1 本科生选课说明",
        source_version="2024-2025-1",
    )


RULES = RuleSet(
    program_version_id="ecology-2024",
    rule_version="2024.1",
    requirements=[
        requirement("general.literature", "文学艺术", "2.0", 2),
        requirement("general.history", "历史研究", "2.0", 1),
        requirement("general.social", "社会分析", "1.0", 1),
        requirement("general.philosophy", "哲学方法", "2.0", 2),
        requirement("general.science", "科学探索", "2.0", 1),
        requirement("general.foreign", "外国文化", "1.0", 1),
        requirement(
            "ecology.practice",
            "集中实践",
            "20.0",
            1,
            RequirementKind.PRACTICE_EXCLUDED,
            False,
        ),
    ],
    catalog=[
        CatalogCourse(
            course_id="c-writing",
            name="中文写作",
            credits=Decimal("1.0"),
            aliases=[],
            primary_requirement_id="general.literature",
            tag_requirement_ids=[],
        ),
        CatalogCourse(
            course_id="c-opera",
            name="京剧鉴赏",
            credits=Decimal("1.0"),
            aliases=[],
            primary_requirement_id="general.literature",
            tag_requirement_ids=[],
        ),
        CatalogCourse(
            course_id="c-social",
            name="人与社会",
            credits=Decimal("1.0"),
            aliases=[],
            primary_requirement_id="general.social",
            tag_requirement_ids=[],
        ),
        CatalogCourse(
            course_id="c-philosophy",
            name="系统科学概论",
            credits=Decimal("1.0"),
            aliases=[],
            primary_requirement_id="general.philosophy",
            tag_requirement_ids=[],
        ),
        CatalogCourse(
            course_id="c-science",
            name="畜牧概论",
            credits=Decimal("2.0"),
            aliases=[],
            primary_requirement_id="general.science",
            tag_requirement_ids=[],
        ),
        CatalogCourse(
            course_id="c-foreign",
            name="英美文化",
            credits=Decimal("1.0"),
            aliases=[],
            primary_requirement_id="general.foreign",
            tag_requirement_ids=[],
        ),
        CatalogCourse(
            course_id="c-practice",
            name="生态学认知实习 I（人文和环境）",
            credits=Decimal("1.0"),
            aliases=[],
            primary_requirement_id="ecology.practice",
            tag_requirement_ids=[],
        ),
    ],
)


def completed(record_id: str, name: str, credits: str) -> StudentCourseRecord:
    return StudentCourseRecord(
        record_id=record_id,
        course_name=name,
        credits=Decimal(credits),
        academic_year="2025-2026",
        term=2,
        status=CourseStatus.COMPLETED,
    )


def request(courses: list[StudentCourseRecord]) -> AnalysisRequest:
    return AnalysisRequest(
        program_version_id="ecology-2024",
        goal=AnalysisGoal.NORMAL,
        current_academic_year="2025-2026",
        current_term=2,
        courses=courses,
    )


def test_general_education_result_matches_confirmed_example() -> None:
    result = analyze_progress(
        request(
            [
                completed("1", "中文写作", "1.0"),
                completed("2", "京剧鉴赏", "1.0"),
                completed("3", "人与社会", "1.0"),
                completed("4", "系统科学概论", "1.0"),
                completed("5", "畜牧概论", "2.0"),
                completed("6", "英美文化", "1.0"),
            ]
        ),
        RULES,
    )

    progress = {item.requirement_id: item for item in result.progress}
    assert progress["general.literature"].missing_credits == Decimal("0.0")
    assert progress["general.history"].missing_credits == Decimal("2.0")
    assert progress["general.history"].missing_courses == 1
    assert progress["general.philosophy"].missing_credits == Decimal("1.0")
    assert progress["general.philosophy"].missing_courses == 1


def test_practice_requirement_is_not_returned() -> None:
    result = analyze_progress(
        request([completed("7", "生态学认知实习 I（人文和环境）", "1.0")]),
        RULES,
    )

    assert "ecology.practice" not in {
        item.requirement_id for item in result.progress
    }


def test_lottery_pending_is_separate_from_stable_projection() -> None:
    lottery_course = StudentCourseRecord(
        record_id="8",
        course_name="京剧鉴赏",
        credits=Decimal("1.0"),
        academic_year="2025-2026",
        term=2,
        status=CourseStatus.LOTTERY_PENDING,
    )

    result = analyze_progress(request([lottery_course]), RULES)
    literature = next(
        item for item in result.progress if item.requirement_id == "general.literature"
    )

    assert literature.completed_credits == Decimal("0")
    assert literature.stable_projected_credits == Decimal("0")
    assert literature.lottery_projected_credits == Decimal("1.0")


def test_same_canonical_course_is_counted_once() -> None:
    result = analyze_progress(
        request(
            [
                completed("writing-first", "中文写作", "1.0"),
                completed("writing-repeat", "中文写作", "1.0"),
            ]
        ),
        RULES,
    )
    literature = next(
        item
        for item in result.progress
        if item.requirement_id == "general.literature"
    )

    assert literature.completed_credits == Decimal("1.0")
    assert literature.completed_courses == 1
~~~

- [ ] **Step 2: 运行测试并确认失败**

Run:

~~~powershell
uv run --directory apps/api pytest tests/domain/test_rule_engine.py -q
~~~

Expected: FAIL because rule engine types and function do not exist.

- [ ] **Step 3: 实现规则模型与计算函数**

Create 'apps/api/app/domain/rules.py':

~~~python
from decimal import Decimal

from pydantic import Field

from app.domain.catalog import CatalogCourse
from app.domain.contracts import StrictModel
from app.domain.enums import (
    AnalysisGoal,
    CountingMode,
    RequirementKind,
)


class RequirementRule(StrictModel):
    requirement_id: str
    name: str
    minimum_credits: Decimal = Field(default=Decimal("0"), ge=0)
    minimum_courses: int = Field(default=0, ge=0)
    recommendation_priority: int = Field(default=50, ge=1, le=100)
    kind: RequirementKind
    counting_mode: CountingMode
    included_in_scope: bool = True
    active_goals: list[AnalysisGoal]
    source_document: str
    source_version: str


class RuleSet(StrictModel):
    program_version_id: str
    rule_version: str
    requirements: list[RequirementRule]
    catalog: list[CatalogCourse]
~~~

Create 'apps/api/app/domain/rule_engine.py':

~~~python
from decimal import Decimal

from app.domain.catalog import CatalogCourse
from app.domain.contracts import (
    AnalysisRequest,
    AnalysisResponse,
    Evidence,
    RequirementProgress,
    StudentCourseRecord,
    UnresolvedCourse,
)
from app.domain.enums import (
    AnalysisGoal,
    Confidence,
    CourseStatus,
)
from app.domain.matcher import match_course
from app.domain.rules import RequirementRule, RuleSet


COMPLETED = {CourseStatus.COMPLETED}
STABLE_PROJECTED = {
    CourseStatus.IN_PROGRESS,
    CourseStatus.SELECTED_STABLE,
    CourseStatus.AUTO_PRELOADED,
}
LOTTERY_PROJECTED = {CourseStatus.LOTTERY_PENDING}
STATUS_PRIORITY = {
    CourseStatus.UNRESOLVED: 0,
    CourseStatus.NOT_SELECTED: 0,
    CourseStatus.INCOMPLETE_MANUAL: 0,
    CourseStatus.LOTTERY_PENDING: 1,
    CourseStatus.IN_PROGRESS: 2,
    CourseStatus.SELECTED_STABLE: 2,
    CourseStatus.AUTO_PRELOADED: 2,
    CourseStatus.COMPLETED: 3,
}


def active_for_goal(rule: RequirementRule, goal: AnalysisGoal) -> bool:
    return not rule.active_goals or goal in rule.active_goals


def non_negative(value: Decimal) -> Decimal:
    return max(value, Decimal("0"))


def analyze_progress(
    request: AnalysisRequest,
    rules: RuleSet,
) -> AnalysisResponse:
    catalog_by_id = {course.course_id: course for course in rules.catalog}
    resolved: list[tuple[StudentCourseRecord, CatalogCourse]] = []
    unresolved: list[UnresolvedCourse] = []

    for record in request.courses:
        match = match_course(record, rules.catalog)
        if match.course_id is None:
            unresolved.append(
                UnresolvedCourse(
                    record_id=record.record_id,
                    course_name=record.course_name,
                    reason=match.reason,
                )
            )
            continue
        resolved.append((record, catalog_by_id[match.course_id]))

    best_by_course: dict[str, tuple[StudentCourseRecord, CatalogCourse]] = {}
    for record, course in resolved:
        current = best_by_course.get(course.course_id)
        if (
            current is None
            or STATUS_PRIORITY[record.status]
            > STATUS_PRIORITY[current[0].status]
        ):
            best_by_course[course.course_id] = (record, course)
    resolved = list(best_by_course.values())

    progress: list[RequirementProgress] = []
    for rule in rules.requirements:
        if not rule.included_in_scope or not active_for_goal(rule, request.goal):
            continue

        matching = [
            (record, course)
            for record, course in resolved
            if rule.requirement_id
            in {
                course.primary_requirement_id,
                *course.tag_requirement_ids,
            }
        ]

        completed_records = [
            record for record, _course in matching if record.status in COMPLETED
        ]
        stable_records = [
            record
            for record, _course in matching
            if record.status in STABLE_PROJECTED
        ]
        lottery_records = [
            record
            for record, _course in matching
            if record.status in LOTTERY_PROJECTED
        ]

        completed_credits = sum(
            (record.credits for record in completed_records), Decimal("0")
        )
        stable_credits = sum(
            (record.credits for record in stable_records), Decimal("0")
        )
        lottery_credits = sum(
            (record.credits for record in lottery_records), Decimal("0")
        )

        progress.append(
            RequirementProgress(
                requirement_id=rule.requirement_id,
                name=rule.name,
                required_credits=rule.minimum_credits,
                required_courses=rule.minimum_courses,
                completed_credits=completed_credits,
                completed_courses=len(completed_records),
                stable_projected_credits=stable_credits,
                stable_projected_courses=len(stable_records),
                lottery_projected_credits=lottery_credits,
                lottery_projected_courses=len(lottery_records),
                missing_credits=non_negative(
                    rule.minimum_credits - completed_credits
                ),
                missing_courses=max(
                    rule.minimum_courses - len(completed_records), 0
                ),
                remaining_after_stable_credits=non_negative(
                    rule.minimum_credits
                    - completed_credits
                    - stable_credits
                ),
                remaining_after_stable_courses=max(
                    rule.minimum_courses
                    - len(completed_records)
                    - len(stable_records),
                    0,
                ),
                remaining_if_lottery_wins_credits=non_negative(
                    rule.minimum_credits
                    - completed_credits
                    - stable_credits
                    - lottery_credits
                ),
                remaining_if_lottery_wins_courses=max(
                    rule.minimum_courses
                    - len(completed_records)
                    - len(stable_records)
                    - len(lottery_records),
                    0,
                ),
                confidence=Confidence.HIGH,
                evidence=[
                    Evidence(
                        source_document=rule.source_document,
                        source_version=rule.source_version,
                        rule_id=rule.requirement_id,
                        explanation=(
                            f"要求 {rule.minimum_courses} 门、"
                            f"{rule.minimum_credits} 学分"
                        ),
                    )
                ],
            )
        )

    return AnalysisResponse(
        program_version_id=request.program_version_id,
        rule_version=rules.rule_version,
        progress=progress,
        recommendations=[],
        unresolved_courses=unresolved,
    )
~~~

- [ ] **Step 4: 增加普通模块不重复与附加标签测试**

Append to 'apps/api/tests/domain/test_rule_engine.py':

~~~python
def test_course_uses_one_primary_module_and_can_update_one_tag() -> None:
    tagged_rule = RequirementRule(
        requirement_id="tag.innovation",
        name="创新创业标签",
        minimum_credits=Decimal("1.0"),
        minimum_courses=1,
        kind=RequirementKind.ADDITIONAL_TAG,
        counting_mode=CountingMode.TAG,
        included_in_scope=True,
        active_goals=[],
        source_document="生态学 2024 级培养方案",
        source_version="2025.3",
    )
    tagged_course = CatalogCourse(
        course_id="c-tagged",
        name="生态学专业创新创业课程",
        credits=Decimal("1.0"),
        aliases=[],
        primary_requirement_id="ecology.foundation",
        tag_requirement_ids=["tag.innovation"],
    )
    local_rules = RULES.model_copy(
        update={
            "requirements": [
                RequirementRule(
                    requirement_id="ecology.foundation",
                    name="学科基础课",
                    minimum_credits=Decimal("1.0"),
                    minimum_courses=1,
                    kind=RequirementKind.ORDINARY,
                    counting_mode=CountingMode.PRIMARY,
                    included_in_scope=True,
                    active_goals=[],
                    source_document="生态学 2024 级培养方案",
                    source_version="2025.3",
                ),
                tagged_rule,
            ],
            "catalog": [tagged_course],
        }
    )

    result = analyze_progress(
        request([completed("tag-1", "生态学专业创新创业课程", "1.0")]),
        local_rules,
    )
    progress = {item.requirement_id: item for item in result.progress}

    assert progress["ecology.foundation"].completed_credits == Decimal("1.0")
    assert progress["tag.innovation"].completed_credits == Decimal("1.0")
    assert sum(
        item.completed_credits
        for item in result.progress
        if item.requirement_id == "ecology.foundation"
    ) == Decimal("1.0")
~~~

- [ ] **Step 5: 运行规则引擎测试**

Run:

~~~powershell
uv run --directory apps/api pytest tests/domain/test_rule_engine.py -q
~~~

Expected: all rule-engine tests PASS.

- [ ] **Step 6: 提交规则引擎**

Run:

~~~powershell
git add apps/api/app/domain/rule_engine.py apps/api/tests/domain/test_rule_engine.py
git commit -m "feat: calculate versioned course requirement progress"
~~~

---

### Task 5: 实现动态缺项推荐

**Files:**
- Create: 'apps/api/app/domain/planner.py'
- Create: 'apps/api/tests/domain/test_planner.py'
- Modify: 'apps/api/app/domain/rule_engine.py'

**Interfaces:**
- Consumes: 'AnalysisRequest', 'RuleSet', list of 'RequirementProgress'
- Produces: 'build_recommendations(request, rules, progress) -> list[Recommendation]'

- [ ] **Step 1: 写“科学探索中签后转向历史研究”测试**

Create 'apps/api/tests/domain/test_planner.py':

~~~python
from decimal import Decimal

from app.domain.contracts import AnalysisRequest, SelectionLimits
from app.domain.enums import AnalysisGoal, CourseStatus
from app.domain.planner import build_recommendations
from app.domain.rule_engine import analyze_progress

from tests.domain.test_rule_engine import RULES, completed


def analysis_request(courses, general_credits: str) -> AnalysisRequest:
    return AnalysisRequest(
        program_version_id="ecology-2024",
        goal=AnalysisGoal.NORMAL,
        current_academic_year="2025-2026",
        current_term=2,
        courses=courses,
        limits=SelectionLimits(
            maximum_general_education_credits=Decimal("6.0"),
            current_general_education_credits=Decimal(general_credits),
        ),
    )


def test_science_completion_moves_recommendation_to_history() -> None:
    courses = [
        completed("science", "畜牧概论", "2.0"),
        completed("writing", "中文写作", "1.0"),
        completed("opera", "京剧鉴赏", "1.0"),
    ]
    request = analysis_request(courses, "2.0")
    result = analyze_progress(request, RULES)
    recommendations = build_recommendations(request, RULES, result.progress)

    assert recommendations[0].target_requirement_id == "general.history"
    assert recommendations[0].action == "WATCH_REQUIREMENT"


def test_general_limit_defers_another_general_course() -> None:
    request = analysis_request([], "6.0")
    result = analyze_progress(request, RULES)
    recommendations = build_recommendations(request, RULES, result.progress)

    assert recommendations[0].action == "DEFER_TO_LATER_TERM"


def test_lottery_pending_does_not_erase_backup_need() -> None:
    pending = completed("pending", "畜牧概论", "2.0").model_copy(
        update={"status": CourseStatus.LOTTERY_PENDING}
    )
    request = analysis_request([pending], "2.0")
    result = analyze_progress(request, RULES)
    recommendations = build_recommendations(request, RULES, result.progress)

    assert any(
        item.action == "PREPARE_LOTTERY_BACKUP"
        and item.target_requirement_id == "general.science"
        for item in recommendations
    )


def test_stable_selected_course_removes_that_requirement_from_recommendations() -> None:
    stable = completed("stable", "畜牧概论", "2.0").model_copy(
        update={"status": CourseStatus.SELECTED_STABLE}
    )
    request = analysis_request([stable], "2.0")
    result = analyze_progress(request, RULES)
    recommendations = build_recommendations(request, RULES, result.progress)

    assert not any(
        item.target_requirement_id == "general.science"
        for item in recommendations
    )
~~~

- [ ] **Step 2: 运行推荐测试并确认失败**

Run:

~~~powershell
uv run --directory apps/api pytest tests/domain/test_planner.py -q
~~~

Expected: FAIL because planner does not exist.

- [ ] **Step 3: 实现推荐排序**

Create 'apps/api/app/domain/planner.py':

~~~python
from decimal import Decimal

from app.domain.contracts import (
    AnalysisRequest,
    Evidence,
    Recommendation,
    RequirementProgress,
)
from app.domain.enums import RequirementKind
from app.domain.rules import RuleSet


def missing(progress: RequirementProgress) -> bool:
    return (
        progress.remaining_after_stable_credits > 0
        or progress.remaining_after_stable_courses > 0
    )


def evidence_for(progress: RequirementProgress) -> list[Evidence]:
    return progress.evidence


def build_recommendations(
    request: AnalysisRequest,
    rules: RuleSet,
    progress: list[RequirementProgress],
) -> list[Recommendation]:
    rule_by_id = {rule.requirement_id: rule for rule in rules.requirements}
    limit_reached = (
        request.limits is not None
        and request.limits.maximum_general_education_credits is not None
        and request.limits.current_general_education_credits
        >= request.limits.maximum_general_education_credits
    )
    recommendations: list[Recommendation] = []

    for item in progress:
        if not missing(item):
            continue
        rule = rule_by_id[item.requirement_id]
        if rule.kind is RequirementKind.PRACTICE_EXCLUDED:
            continue

        if (
            rule.kind is RequirementKind.GENERAL_EDUCATION
            and item.lottery_projected_credits > Decimal("0")
        ):
            action = "PREPARE_LOTTERY_BACKUP"
            reason = "该类别仍在抽签，准备同类别备选但不计入稳定进度"
        elif rule.kind is RequirementKind.GENERAL_EDUCATION and limit_reached:
            action = "DEFER_TO_LATER_TERM"
            reason = "本学期通识学分已达到正式上限，移入以后学期"
        else:
            action = "WATCH_REQUIREMENT"
            reason = (
                f"计入稳定选课后还缺 {item.remaining_after_stable_courses} 门、"
                f"{item.remaining_after_stable_credits} 学分；"
                "当前没有具体开课表"
            )

        recommendations.append(
            Recommendation(
                priority=rule.recommendation_priority,
                action=action,
                target_requirement_id=item.requirement_id,
                target_course_id=None,
                reason=reason,
                evidence=evidence_for(item),
            )
        )

    return sorted(recommendations, key=lambda item: item.priority)
~~~

- [ ] **Step 4: 把推荐接入分析结果**

Modify 'apps/api/app/domain/rule_engine.py' so the final response uses:

~~~python
from app.domain.planner import build_recommendations


recommendations = build_recommendations(request, rules, progress)
return AnalysisResponse(
    program_version_id=request.program_version_id,
    rule_version=rules.rule_version,
    progress=progress,
    recommendations=recommendations,
    unresolved_courses=unresolved,
)
~~~

- [ ] **Step 5: 运行推荐和规则测试**

Run:

~~~powershell
uv run --directory apps/api pytest tests/domain/test_planner.py tests/domain/test_rule_engine.py -q
~~~

Expected: both test files PASS.

- [ ] **Step 6: 提交推荐器**

Run:

~~~powershell
git add apps/api/app/domain/rules.py apps/api/app/domain/rule_engine.py apps/api/app/domain/planner.py apps/api/tests/domain
git commit -m "feat: recommend next unmet course requirement"
~~~

---

### Task 6: 建立只含公共规则的 PostgreSQL 模型

**Files:**
- Create: 'apps/api/app/core/config.py'
- Create: 'apps/api/app/db/base.py'
- Create: 'apps/api/app/db/session.py'
- Create: 'apps/api/app/db/models/__init__.py'
- Create: 'apps/api/app/db/models/catalog.py'
- Create: 'apps/api/app/db/models/program.py'
- Create: 'apps/api/app/db/models/rules.py'
- Create: 'apps/api/tests/db/test_public_schema.py'
- Create: 'apps/api/alembic.ini'
- Create: 'apps/api/alembic/env.py'
- Create: 'apps/api/alembic/versions/0001_public_rules.py'

**Interfaces:**
- Produces public tables: 'source_documents', 'program_versions', 'courses', 'requirements', 'course_mappings'
- Produces: 'get_session()'
- Must not produce any student or score table

- [ ] **Step 1: 写元数据边界测试**

Create 'apps/api/tests/db/test_public_schema.py':

~~~python
from app.db.base import Base
from app.db.models import catalog, program, rules


def test_only_public_rule_tables_exist() -> None:
    assert set(Base.metadata.tables) == {
        "source_documents",
        "program_versions",
        "courses",
        "requirements",
        "course_mappings",
    }


def test_schema_has_no_student_or_grade_columns() -> None:
    forbidden = {"student", "grade", "score", "gpa", "rank", "transcript"}
    for table in Base.metadata.sorted_tables:
        assert not any(word in table.name.casefold() for word in forbidden)
        for column in table.columns:
            assert not any(word in column.name.casefold() for word in forbidden)
~~~

- [ ] **Step 2: 运行元数据测试并确认失败**

Run:

~~~powershell
uv run --directory apps/api pytest tests/db/test_public_schema.py -q
~~~

Expected: FAIL because database models do not exist.

- [ ] **Step 3: 实现数据库基础和五张公共表**

Create 'apps/api/app/db/base.py':

~~~python
from sqlalchemy.orm import DeclarativeBase


class Base(DeclarativeBase):
    pass
~~~

Create 'apps/api/app/db/models/program.py':

~~~python
from datetime import date
from decimal import Decimal
from uuid import UUID

from sqlalchemy import Date, ForeignKey, Integer, Numeric, String, UniqueConstraint
from sqlalchemy.dialects.postgresql import JSONB, UUID as PGUUID
from sqlalchemy.orm import Mapped, mapped_column

from app.db.base import Base


class SourceDocumentRow(Base):
    __tablename__ = "source_documents"

    id: Mapped[UUID] = mapped_column(PGUUID(as_uuid=True), primary_key=True)
    name: Mapped[str] = mapped_column(String(255), nullable=False)
    publisher: Mapped[str] = mapped_column(String(255), nullable=False)
    published_on: Mapped[date | None] = mapped_column(Date, nullable=True)
    revision: Mapped[str] = mapped_column(String(80), nullable=False)
    scope: Mapped[dict[str, object]] = mapped_column(JSONB, nullable=False)
    sha256: Mapped[str] = mapped_column(String(64), unique=True, nullable=False)
    review_status: Mapped[str] = mapped_column(String(30), nullable=False)


class ProgramVersionRow(Base):
    __tablename__ = "program_versions"
    __table_args__ = (
        UniqueConstraint(
            "school",
            "college",
            "major",
            "entry_year",
            "revision",
            name="uq_program_version_identity",
        ),
    )

    id: Mapped[str] = mapped_column(String(120), primary_key=True)
    school: Mapped[str] = mapped_column(String(120), nullable=False)
    college: Mapped[str] = mapped_column(String(120), nullable=False)
    major: Mapped[str] = mapped_column(String(120), nullable=False)
    entry_year: Mapped[int] = mapped_column(Integer, nullable=False)
    revision: Mapped[str] = mapped_column(String(80), nullable=False)
    status: Mapped[str] = mapped_column(String(30), nullable=False, index=True)
    total_credits: Mapped[Decimal | None] = mapped_column(
        Numeric(5, 1), nullable=True
    )
    source_document_id: Mapped[UUID] = mapped_column(
        PGUUID(as_uuid=True),
        ForeignKey("source_documents.id"),
        nullable=False,
    )
~~~

Create 'apps/api/app/db/models/catalog.py':

~~~python
from decimal import Decimal

from sqlalchemy import Numeric, String
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.orm import Mapped, mapped_column

from app.db.base import Base


class CourseRow(Base):
    __tablename__ = "courses"

    id: Mapped[str] = mapped_column(String(120), primary_key=True)
    course_code: Mapped[str | None] = mapped_column(
        String(80), nullable=True, index=True
    )
    name: Mapped[str] = mapped_column(String(255), nullable=False)
    normalized_name: Mapped[str] = mapped_column(
        String(255), nullable=False, index=True
    )
    credits: Mapped[Decimal] = mapped_column(Numeric(4, 1), nullable=False)
    aliases: Mapped[list[str]] = mapped_column(
        JSONB, nullable=False, default=list
    )
~~~

Create 'apps/api/app/db/models/rules.py':

~~~python
from decimal import Decimal
from uuid import UUID

from sqlalchemy import (
    Boolean,
    ForeignKey,
    Integer,
    Numeric,
    String,
    UniqueConstraint,
)
from sqlalchemy.dialects.postgresql import JSONB, UUID as PGUUID
from sqlalchemy.orm import Mapped, mapped_column

from app.db.base import Base


class RequirementRow(Base):
    __tablename__ = "requirements"
    __table_args__ = (
        UniqueConstraint(
            "program_version_id",
            "rule_key",
            name="uq_requirement_version_key",
        ),
    )

    id: Mapped[str] = mapped_column(String(280), primary_key=True)
    program_version_id: Mapped[str] = mapped_column(
        String(120),
        ForeignKey("program_versions.id"),
        nullable=False,
        index=True,
    )
    rule_key: Mapped[str] = mapped_column(String(160), nullable=False)
    name: Mapped[str] = mapped_column(String(160), nullable=False)
    kind: Mapped[str] = mapped_column(String(40), nullable=False)
    counting_mode: Mapped[str] = mapped_column(String(20), nullable=False)
    minimum_credits: Mapped[Decimal] = mapped_column(
        Numeric(5, 1), nullable=False
    )
    minimum_courses: Mapped[int] = mapped_column(Integer, nullable=False)
    recommendation_priority: Mapped[int] = mapped_column(
        Integer, nullable=False
    )
    included_in_scope: Mapped[bool] = mapped_column(Boolean, nullable=False)
    active_goals: Mapped[list[str]] = mapped_column(
        JSONB, nullable=False, default=list
    )
    source_document_id: Mapped[UUID] = mapped_column(
        PGUUID(as_uuid=True),
        ForeignKey("source_documents.id"),
        nullable=False,
    )


class CourseMappingRow(Base):
    __tablename__ = "course_mappings"

    id: Mapped[UUID] = mapped_column(PGUUID(as_uuid=True), primary_key=True)
    program_version_id: Mapped[str] = mapped_column(
        String(120),
        ForeignKey("program_versions.id"),
        nullable=False,
        index=True,
    )
    course_id: Mapped[str] = mapped_column(
        String(120), ForeignKey("courses.id"), nullable=False
    )
    primary_requirement_id: Mapped[str] = mapped_column(
        String(280),
        ForeignKey("requirements.id"),
        nullable=False,
        index=True,
    )
    tag_requirement_ids: Mapped[list[str]] = mapped_column(
        JSONB, nullable=False, default=list
    )
    recommended_term: Mapped[int | None] = mapped_column(Integer, nullable=True)
    selection_mode: Mapped[str] = mapped_column(String(30), nullable=False)
~~~

Create 'apps/api/app/db/models/__init__.py':

~~~python
from app.db.models.catalog import CourseRow
from app.db.models.program import ProgramVersionRow, SourceDocumentRow
from app.db.models.rules import CourseMappingRow, RequirementRow

__all__ = [
    "CourseMappingRow",
    "CourseRow",
    "ProgramVersionRow",
    "RequirementRow",
    "SourceDocumentRow",
]
~~~

- [ ] **Step 4: 配置数据库连接与迁移**

Create 'apps/api/app/core/config.py':

~~~python
from functools import lru_cache

from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_prefix="NJAU_", extra="ignore")
    database_url: str = (
        "postgresql+psycopg://planner:planner_local_only@localhost:5432/"
        "njau_course_planner"
    )


@lru_cache
def get_settings() -> Settings:
    return Settings()
~~~

Create 'apps/api/app/db/session.py':

~~~python
from collections.abc import Iterator

from sqlalchemy import create_engine
from sqlalchemy.orm import Session, sessionmaker

from app.core.config import get_settings


engine = create_engine(get_settings().database_url, pool_pre_ping=True)
SessionFactory = sessionmaker(bind=engine, expire_on_commit=False)


def get_session() -> Iterator[Session]:
    with SessionFactory() as session:
        yield session
~~~

Initialize Alembic:

~~~powershell
uv run --directory apps/api alembic init alembic
~~~

Replace 'apps/api/alembic/env.py' with:

~~~python
from logging.config import fileConfig

from alembic import context
from sqlalchemy import engine_from_config, pool

from app.core.config import get_settings
from app.db.base import Base
from app.db.models import (
    CourseMappingRow,
    CourseRow,
    ProgramVersionRow,
    RequirementRow,
    SourceDocumentRow,
)  # noqa: F401


config = context.config
config.set_main_option("sqlalchemy.url", get_settings().database_url)
if config.config_file_name is not None:
    fileConfig(config.config_file_name)

target_metadata = Base.metadata


def run_migrations_offline() -> None:
    context.configure(
        url=config.get_main_option("sqlalchemy.url"),
        target_metadata=target_metadata,
        literal_binds=True,
        dialect_opts={"paramstyle": "named"},
    )
    with context.begin_transaction():
        context.run_migrations()


def run_migrations_online() -> None:
    connectable = engine_from_config(
        config.get_section(config.config_ini_section, {}),
        prefix="sqlalchemy.",
        poolclass=pool.NullPool,
    )
    with connectable.connect() as connection:
        context.configure(connection=connection, target_metadata=target_metadata)
        with context.begin_transaction():
            context.run_migrations()


if context.is_offline_mode():
    run_migrations_offline()
else:
    run_migrations_online()
~~~

Generate and inspect one Alembic migration:

~~~powershell
uv run --directory apps/api alembic -c alembic.ini revision --autogenerate -m "public rules"
~~~

Rename the generated revision file to '0001_public_rules.py'. Its 'upgrade' must create exactly the five tested tables and its 'downgrade' must drop them in reverse foreign-key order.

- [ ] **Step 5: 运行元数据和迁移测试**

Run:

~~~powershell
docker compose up -d postgres
uv run --directory apps/api alembic -c alembic.ini upgrade head
uv run --directory apps/api pytest tests/db/test_public_schema.py -q
~~~

Expected: migration succeeds and both schema tests PASS.

- [ ] **Step 6: 提交公共数据库**

Run:

~~~powershell
git add apps/api/app/core apps/api/app/db apps/api/alembic.ini apps/api/alembic apps/api/tests/db
git commit -m "feat: add public rule database schema"
~~~

---

### Task 7: 写入南京农业大学公共规则与两份方案摘要

**Files:**
- Create: 'data/rules/common/njau-2024.json'
- Create: 'data/rules/programs/ecology-2024-summary.json'
- Create: 'data/rules/programs/environmental-science-2024-summary.json'
- Create: 'apps/api/app/services/seed_rules.py'
- Create: 'apps/api/tests/seeds/test_seed_rules.py'

**Interfaces:**
- Produces: 'load_seed_file(path: Path) -> RuleSet'
- Produces: 'seed_public_rules(session: Session, root: Path) -> None'
- Seeds exact general education requirements and known program totals

- [ ] **Step 1: 写规则种子验证测试**

Create 'apps/api/tests/seeds/test_seed_rules.py':

~~~python
from decimal import Decimal
from pathlib import Path

from sqlalchemy import func, select

from app.db.base import Base
from app.db.session import SessionFactory
from app.services.seed_rules import load_seed_file, seed_public_rules


ROOT = Path(__file__).parents[4]


def test_common_general_education_is_eight_courses_ten_credits() -> None:
    rules = load_seed_file(ROOT / "data/rules/common/njau-2024.json")
    general = [
        rule
        for rule in rules.requirements
        if rule.requirement_id.startswith("general.")
    ]

    assert sum(rule.minimum_courses for rule in general) == 8
    assert sum(rule.minimum_credits for rule in general) == Decimal("10.0")
    assert {rule.name for rule in general} == {
        "文学艺术",
        "历史研究",
        "外国文化",
        "哲学方法",
        "社会分析",
        "科学探索",
    }


def test_program_summary_totals_match_source_documents() -> None:
    ecology = load_seed_file(
        ROOT / "data/rules/programs/ecology-2024-summary.json"
    )
    environment = load_seed_file(
        ROOT / "data/rules/programs/environmental-science-2024-summary.json"
    )

    ecology_by_id = {rule.requirement_id: rule for rule in ecology.requirements}
    environment_by_id = {
        rule.requirement_id: rule for rule in environment.requirements
    }

    assert ecology_by_id["ecology.professional-required"].minimum_credits == Decimal(
        "37.5"
    )
    assert ecology_by_id["ecology.professional-elective"].minimum_credits == Decimal(
        "20.0"
    )
    assert environment_by_id[
        "environment.professional-required"
    ].minimum_credits == Decimal("35.0")
    assert environment_by_id[
        "environment.professional-elective"
    ].minimum_credits == Decimal("20.0")


def table_counts() -> dict[str, int]:
    with SessionFactory() as session:
        return {
            table.name: session.scalar(
                select(func.count()).select_from(table)
            )
            for table in Base.metadata.sorted_tables
        }


def test_seed_is_idempotent() -> None:
    with SessionFactory() as session:
        seed_public_rules(session, ROOT)
    before = table_counts()

    with SessionFactory() as session:
        seed_public_rules(session, ROOT)
    after = table_counts()

    assert after == before
~~~

- [ ] **Step 2: 运行种子测试并确认失败**

Run:

~~~powershell
uv run --directory apps/api pytest tests/seeds/test_seed_rules.py -q
~~~

Expected: FAIL because seed files and loader do not exist.

- [ ] **Step 3: 创建公共通识规则文件**

Create 'data/rules/common/njau-2024.json' with:

~~~json
{
  "program_version_id": "njau-common-2024",
  "rule_version": "2024-2025-1",
  "requirements": [
    {
      "requirement_id": "general.literature",
      "name": "文学艺术",
      "minimum_credits": "2.0",
      "minimum_courses": 2,
      "recommendation_priority": 30,
      "kind": "GENERAL_EDUCATION",
      "counting_mode": "PRIMARY",
      "included_in_scope": true,
      "active_goals": [],
      "source_document": "2024-2025 学年第一学期本科生选课说明",
      "source_version": "2024-2025-1"
    },
    {
      "requirement_id": "general.history",
      "name": "历史研究",
      "minimum_credits": "2.0",
      "minimum_courses": 1,
      "recommendation_priority": 10,
      "kind": "GENERAL_EDUCATION",
      "counting_mode": "PRIMARY",
      "included_in_scope": true,
      "active_goals": [],
      "source_document": "2024-2025 学年第一学期本科生选课说明",
      "source_version": "2024-2025-1"
    },
    {
      "requirement_id": "general.foreign",
      "name": "外国文化",
      "minimum_credits": "1.0",
      "minimum_courses": 1,
      "recommendation_priority": 60,
      "kind": "GENERAL_EDUCATION",
      "counting_mode": "PRIMARY",
      "included_in_scope": true,
      "active_goals": [],
      "source_document": "2024-2025 学年第一学期本科生选课说明",
      "source_version": "2024-2025-1"
    },
    {
      "requirement_id": "general.philosophy",
      "name": "哲学方法",
      "minimum_credits": "2.0",
      "minimum_courses": 2,
      "recommendation_priority": 20,
      "kind": "GENERAL_EDUCATION",
      "counting_mode": "PRIMARY",
      "included_in_scope": true,
      "active_goals": [],
      "source_document": "2024-2025 学年第一学期本科生选课说明",
      "source_version": "2024-2025-1"
    },
    {
      "requirement_id": "general.social",
      "name": "社会分析",
      "minimum_credits": "1.0",
      "minimum_courses": 1,
      "recommendation_priority": 40,
      "kind": "GENERAL_EDUCATION",
      "counting_mode": "PRIMARY",
      "included_in_scope": true,
      "active_goals": [],
      "source_document": "2024-2025 学年第一学期本科生选课说明",
      "source_version": "2024-2025-1"
    },
    {
      "requirement_id": "general.science",
      "name": "科学探索",
      "minimum_credits": "2.0",
      "minimum_courses": 1,
      "recommendation_priority": 50,
      "kind": "GENERAL_EDUCATION",
      "counting_mode": "PRIMARY",
      "included_in_scope": true,
      "active_goals": [],
      "source_document": "2024-2025 学年第一学期本科生选课说明",
      "source_version": "2024-2025-1"
    }
  ],
  "catalog": [
    {
      "course_id": "njau.chinese-writing",
      "course_code": null,
      "name": "中文写作",
      "credits": "1.0",
      "aliases": [],
      "primary_requirement_id": "general.literature",
      "tag_requirement_ids": [],
      "recommended_term": 1,
      "selection_mode": "AUTO_PRELOADED"
    },
    {
      "course_id": "njau.jingju-appreciation",
      "course_code": null,
      "name": "京剧鉴赏",
      "credits": "1.0",
      "aliases": [],
      "primary_requirement_id": "general.literature",
      "tag_requirement_ids": [],
      "recommended_term": null,
      "selection_mode": "LOTTERY"
    },
    {
      "course_id": "njau.people-and-society",
      "course_code": null,
      "name": "人与社会",
      "credits": "1.0",
      "aliases": [],
      "primary_requirement_id": "general.social",
      "tag_requirement_ids": [],
      "recommended_term": null,
      "selection_mode": "LOTTERY"
    },
    {
      "course_id": "njau.system-science",
      "course_code": null,
      "name": "系统科学概论",
      "credits": "1.0",
      "aliases": [],
      "primary_requirement_id": "general.philosophy",
      "tag_requirement_ids": [],
      "recommended_term": null,
      "selection_mode": "LOTTERY"
    },
    {
      "course_id": "njau.animal-husbandry-intro",
      "course_code": null,
      "name": "畜牧概论",
      "credits": "2.0",
      "aliases": [],
      "primary_requirement_id": "general.science",
      "tag_requirement_ids": [],
      "recommended_term": null,
      "selection_mode": "LOTTERY"
    },
    {
      "course_id": "njau.british-american-culture",
      "course_code": null,
      "name": "英美文化",
      "credits": "1.0",
      "aliases": [],
      "primary_requirement_id": "general.foreign",
      "tag_requirement_ids": [],
      "recommended_term": null,
      "selection_mode": "LOTTERY"
    }
  ]
}
~~~

- [ ] **Step 4: 创建两份方案摘要规则**

Create 'data/rules/programs/ecology-2024-summary.json' with requirements:

~~~json
{
  "program_version_id": "ecology-2024",
  "rule_version": "2025.3",
  "requirements": [
    {
      "requirement_id": "ecology.professional-required",
      "name": "专业必修",
      "minimum_credits": "37.5",
      "minimum_courses": 0,
      "recommendation_priority": 5,
      "kind": "ORDINARY",
      "counting_mode": "PRIMARY",
      "included_in_scope": true,
      "active_goals": [],
      "source_document": "生态学（2024级）--2025.3",
      "source_version": "2025.3"
    },
    {
      "requirement_id": "ecology.professional-elective",
      "name": "专业选修",
      "minimum_credits": "20.0",
      "minimum_courses": 0,
      "recommendation_priority": 70,
      "kind": "ORDINARY",
      "counting_mode": "PRIMARY",
      "included_in_scope": true,
      "active_goals": [],
      "source_document": "生态学（2024级）--2025.3",
      "source_version": "2025.3"
    },
    {
      "requirement_id": "ecology.practice",
      "name": "集中实践",
      "minimum_credits": "20.0",
      "minimum_courses": 0,
      "recommendation_priority": 100,
      "kind": "PRACTICE_EXCLUDED",
      "counting_mode": "PRIMARY",
      "included_in_scope": false,
      "active_goals": [],
      "source_document": "生态学（2024级）--2025.3",
      "source_version": "2025.3"
    }
  ],
  "catalog": []
}
~~~

Create 'data/rules/programs/environmental-science-2024-summary.json':

~~~json
{
  "program_version_id": "environmental-science-2024",
  "rule_version": "2025.3",
  "requirements": [
    {
      "requirement_id": "environment.professional-required",
      "name": "专业必修",
      "minimum_credits": "35.0",
      "minimum_courses": 0,
      "recommendation_priority": 5,
      "kind": "ORDINARY",
      "counting_mode": "PRIMARY",
      "included_in_scope": true,
      "active_goals": [],
      "source_document": "环境科学（2024级）--2025.3",
      "source_version": "2025.3"
    },
    {
      "requirement_id": "environment.professional-elective",
      "name": "专业选修",
      "minimum_credits": "20.0",
      "minimum_courses": 0,
      "recommendation_priority": 70,
      "kind": "ORDINARY",
      "counting_mode": "PRIMARY",
      "included_in_scope": true,
      "active_goals": [],
      "source_document": "环境科学（2024级）--2025.3",
      "source_version": "2025.3"
    },
    {
      "requirement_id": "environment.practice",
      "name": "集中实践",
      "minimum_credits": "20.0",
      "minimum_courses": 0,
      "recommendation_priority": 100,
      "kind": "PRACTICE_EXCLUDED",
      "counting_mode": "PRIMARY",
      "included_in_scope": false,
      "active_goals": [],
      "source_document": "环境科学（2024级）--2025.3",
      "source_version": "2025.3"
    }
  ],
  "catalog": []
}
~~~

- [ ] **Step 5: 实现 JSON 读取和数据库幂等写入**

Create 'apps/api/app/services/seed_rules.py':

~~~python
import hashlib
import json
from dataclasses import dataclass
from decimal import Decimal
from pathlib import Path
from typing import Any
from uuid import NAMESPACE_URL, uuid5

from sqlalchemy.dialects.postgresql import insert as pg_insert
from sqlalchemy.orm import Session

from app.db.models import (
    CourseMappingRow,
    CourseRow,
    ProgramVersionRow,
    RequirementRow,
    SourceDocumentRow,
)
from app.db.session import SessionFactory
from app.domain.matcher import normalize_course_name
from app.domain.rules import RuleSet


@dataclass(frozen=True)
class ProgramSeedMetadata:
    school: str
    college: str
    major: str
    entry_year: int
    total_credits: Decimal | None


PROGRAM_METADATA = {
    "njau-common-2024": ProgramSeedMetadata(
        school="南京农业大学",
        college="全校公共规则",
        major="全校公共规则",
        entry_year=2024,
        total_credits=None,
    ),
    "ecology-2024": ProgramSeedMetadata(
        school="南京农业大学",
        college="资源与环境科学学院",
        major="生态学",
        entry_year=2024,
        total_credits=Decimal("159.5"),
    ),
    "environmental-science-2024": ProgramSeedMetadata(
        school="南京农业大学",
        college="资源与环境科学学院",
        major="环境科学",
        entry_year=2024,
        total_credits=Decimal("160.0"),
    ),
}


def load_seed_file(path: Path) -> RuleSet:
    return RuleSet.model_validate(json.loads(path.read_text(encoding="utf-8")))


def upsert(
    session: Session,
    model: type[Any],
    values: dict[str, object],
) -> None:
    statement = pg_insert(model).values(**values)
    update_values = {
        key: statement.excluded[key]
        for key in values
        if key != "id"
    }
    session.execute(
        statement.on_conflict_do_update(
            index_elements=[model.id],
            set_=update_values,
        )
    )


def upsert_rule_set(
    session: Session,
    rule_set: RuleSet,
    seed_path: Path,
) -> None:
    metadata = PROGRAM_METADATA[rule_set.program_version_id]
    source_name = rule_set.requirements[0].source_document
    source_id = uuid5(
        NAMESPACE_URL,
        f"njau-source:{rule_set.program_version_id}:{rule_set.rule_version}",
    )
    source_hash = hashlib.sha256(seed_path.read_bytes()).hexdigest()

    upsert(
        session,
        SourceDocumentRow,
        {
            "id": source_id,
            "name": source_name,
            "publisher": "南京农业大学",
            "published_on": None,
            "revision": rule_set.rule_version,
            "scope": {"program_version_id": rule_set.program_version_id},
            "sha256": source_hash,
            "review_status": "PUBLISHED",
        },
    )
    upsert(
        session,
        ProgramVersionRow,
        {
            "id": rule_set.program_version_id,
            "school": metadata.school,
            "college": metadata.college,
            "major": metadata.major,
            "entry_year": metadata.entry_year,
            "revision": rule_set.rule_version,
            "status": "PUBLISHED",
            "total_credits": metadata.total_credits,
            "source_document_id": source_id,
        },
    )

    for requirement in rule_set.requirements:
        requirement_row_id = (
            f"{rule_set.program_version_id}:{requirement.requirement_id}"
        )
        upsert(
            session,
            RequirementRow,
            {
                "id": requirement_row_id,
                "program_version_id": rule_set.program_version_id,
                "rule_key": requirement.requirement_id,
                "name": requirement.name,
                "kind": requirement.kind.value,
                "counting_mode": requirement.counting_mode.value,
                "minimum_credits": requirement.minimum_credits,
                "minimum_courses": requirement.minimum_courses,
                "recommendation_priority": requirement.recommendation_priority,
                "included_in_scope": requirement.included_in_scope,
                "active_goals": [
                    goal.value for goal in requirement.active_goals
                ],
                "source_document_id": source_id,
            },
        )

    for course in rule_set.catalog:
        upsert(
            session,
            CourseRow,
            {
                "id": course.course_id,
                "course_code": course.course_code,
                "name": course.name,
                "normalized_name": normalize_course_name(course.name),
                "credits": course.credits,
                "aliases": course.aliases,
            },
        )
        mapping_id = uuid5(
            NAMESPACE_URL,
            f"njau-mapping:{rule_set.program_version_id}:{course.course_id}",
        )
        upsert(
            session,
            CourseMappingRow,
            {
                "id": mapping_id,
                "program_version_id": rule_set.program_version_id,
                "course_id": course.course_id,
                "primary_requirement_id": (
                    f"{rule_set.program_version_id}:"
                    f"{course.primary_requirement_id}"
                ),
                "tag_requirement_ids": course.tag_requirement_ids,
                "recommended_term": course.recommended_term,
                "selection_mode": course.selection_mode.value,
            },
        )


def seed_public_rules(session: Session, root: Path) -> None:
    seed_paths = [
        root / "data/rules/common/njau-2024.json",
        root / "data/rules/programs/ecology-2024-summary.json",
        root / "data/rules/programs/environmental-science-2024-summary.json",
    ]
    for path in seed_paths:
        rule_set = load_seed_file(path)
        upsert_rule_set(session, rule_set, path)
    session.commit()


def main() -> None:
    root = Path(__file__).resolve().parents[4]
    with SessionFactory() as session:
        seed_public_rules(session, root)


if __name__ == "__main__":
    main()
~~~

- [ ] **Step 6: 运行种子测试和幂等测试**

Run:

~~~powershell
uv run --directory apps/api pytest tests/seeds/test_seed_rules.py -q
uv run --directory apps/api python -m app.services.seed_rules
uv run --directory apps/api python -m app.services.seed_rules
~~~

Expected: tests PASS; the automated row-count assertion proves that the second seed run inserts no duplicates.

- [ ] **Step 7: 提交规则种子**

Run:

~~~powershell
git add data/rules apps/api/app/services/seed_rules.py apps/api/tests/seeds
git commit -m "feat: seed confirmed NJAU 2024 course rules"
~~~

---

### Task 8: 暴露无持久化分析 API

**Files:**
- Create: 'apps/api/app/repositories/public_rules.py'
- Create: 'apps/api/app/services/analyze_course_plan.py'
- Create: 'apps/api/app/api/routes/analysis.py'
- Create: 'apps/api/app/api/routes/programs.py'
- Modify: 'apps/api/app/main.py'
- Create: 'apps/api/tests/api/test_analysis.py'

**Interfaces:**
- Produces: GET '/api/v1/programs'
- Produces: POST '/api/v1/analysis/course-plan'
- Analysis request is never written to PostgreSQL

- [ ] **Step 1: 写 API 隐私和结果测试**

Create 'apps/api/tests/api/test_analysis.py':

~~~python
from fastapi.testclient import TestClient
from sqlalchemy import func, select

from app.db.base import Base
from app.db.session import SessionFactory
from app.main import app


client = TestClient(app)


def public_row_counts() -> dict[str, int]:
    with SessionFactory() as session:
        return {
            table.name: session.scalar(
                select(func.count()).select_from(table)
            )
            for table in Base.metadata.sorted_tables
        }


def payload() -> dict[str, object]:
    return {
        "program_version_id": "ecology-2024",
        "goal": "NORMAL",
        "current_academic_year": "2025-2026",
        "current_term": 2,
        "courses": [
            {
                "record_id": "1",
                "course_name": "中文写作",
                "credits": "1.0",
                "academic_year": "2024-2025",
                "term": 1,
                "source_attribute": "选修",
                "source_system": "文学艺术",
                "status": "COMPLETED",
            }
        ],
    }


def test_analysis_returns_versioned_evidence_without_database_writes() -> None:
    before = public_row_counts()
    response = client.post("/api/v1/analysis/course-plan", json=payload())
    after = public_row_counts()

    assert response.status_code == 200
    assert response.json()["program_version_id"] == "ecology-2024"
    assert all(item["evidence"] for item in response.json()["progress"])
    assert before == after


def test_analysis_rejects_grade_field() -> None:
    invalid = payload()
    invalid["courses"][0]["grade"] = 90

    response = client.post("/api/v1/analysis/course-plan", json=invalid)

    assert response.status_code == 422
    assert "grade" in response.text


def test_unknown_program_returns_404() -> None:
    invalid = payload()
    invalid["program_version_id"] = "missing-program"

    response = client.post("/api/v1/analysis/course-plan", json=invalid)

    assert response.status_code == 404
~~~

- [ ] **Step 2: 运行 API 测试并确认失败**

Run:

~~~powershell
uv run --directory apps/api pytest tests/api/test_analysis.py -q
~~~

Expected: FAIL because analysis route does not exist.

- [ ] **Step 3: 实现公共规则仓库和分析服务**

Create 'apps/api/app/repositories/public_rules.py' with:

~~~python
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.db.models import (
    CourseMappingRow,
    CourseRow,
    ProgramVersionRow,
    RequirementRow,
    SourceDocumentRow,
)
from app.domain.catalog import CatalogCourse
from app.domain.rules import RequirementRule, RuleSet


class PublicRuleRepository:
    def __init__(self, session: Session) -> None:
        self.session = session

    def get_rule_set(self, program_version_id: str) -> RuleSet:
        common = self._load_rule_set("njau-common-2024")
        program = self._load_rule_set(program_version_id)
        return RuleSet(
            program_version_id=program.program_version_id,
            rule_version=f"{program.rule_version}+{common.rule_version}",
            requirements=[*common.requirements, *program.requirements],
            catalog=[*common.catalog, *program.catalog],
        )

    def _load_rule_set(self, program_version_id: str) -> RuleSet:
        program = self.session.get(ProgramVersionRow, program_version_id)
        if program is None or program.status != "PUBLISHED":
            raise KeyError(program_version_id)

        requirement_rows = list(
            self.session.scalars(
                select(RequirementRow)
                .where(
                    RequirementRow.program_version_id == program_version_id
                )
                .order_by(RequirementRow.id)
            )
        )
        mapping_rows = list(
            self.session.scalars(
                select(CourseMappingRow)
                .where(
                    CourseMappingRow.program_version_id == program_version_id
                )
                .order_by(CourseMappingRow.course_id)
            )
        )
        course_ids = {mapping.course_id for mapping in mapping_rows}
        course_rows = (
            list(
                self.session.scalars(
                    select(CourseRow).where(CourseRow.id.in_(course_ids))
                )
            )
            if course_ids
            else []
        )
        courses_by_id = {course.id: course for course in course_rows}

        source_ids = {
            requirement.source_document_id
            for requirement in requirement_rows
        }
        source_rows = (
            list(
                self.session.scalars(
                    select(SourceDocumentRow).where(
                        SourceDocumentRow.id.in_(source_ids)
                    )
                )
            )
            if source_ids
            else []
        )
        sources_by_id = {source.id: source for source in source_rows}

        requirements = [
            RequirementRule(
                requirement_id=row.rule_key,
                name=row.name,
                minimum_credits=row.minimum_credits,
                minimum_courses=row.minimum_courses,
                recommendation_priority=row.recommendation_priority,
                kind=row.kind,
                counting_mode=row.counting_mode,
                included_in_scope=row.included_in_scope,
                active_goals=row.active_goals,
                source_document=sources_by_id[row.source_document_id].name,
                source_version=sources_by_id[row.source_document_id].revision,
            )
            for row in requirement_rows
        ]
        requirements_by_db_id = {row.id: row for row in requirement_rows}
        catalog = [
            CatalogCourse(
                course_id=course.id,
                course_code=course.course_code,
                name=course.name,
                credits=course.credits,
                aliases=course.aliases,
                primary_requirement_id=requirements_by_db_id[
                    mapping.primary_requirement_id
                ].rule_key,
                tag_requirement_ids=mapping.tag_requirement_ids,
                recommended_term=mapping.recommended_term,
                selection_mode=mapping.selection_mode,
            )
            for mapping in mapping_rows
            for course in [courses_by_id[mapping.course_id]]
        ]

        return RuleSet(
            program_version_id=program.id,
            rule_version=program.revision,
            requirements=requirements,
            catalog=catalog,
        )
~~~

Create 'apps/api/app/services/analyze_course_plan.py':

~~~python
from sqlalchemy.orm import Session

from app.domain.contracts import AnalysisRequest, AnalysisResponse
from app.domain.rule_engine import analyze_progress
from app.repositories.public_rules import PublicRuleRepository


def analyze_course_plan(
    request: AnalysisRequest,
    session: Session,
) -> AnalysisResponse:
    rules = PublicRuleRepository(session).get_rule_set(request.program_version_id)
    return analyze_progress(request, rules)
~~~

- [ ] **Step 4: 实现 API 路由**

Create 'apps/api/app/api/routes/analysis.py':

~~~python
from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session

from app.db.session import get_session
from app.domain.contracts import AnalysisRequest, AnalysisResponse
from app.services.analyze_course_plan import analyze_course_plan


router = APIRouter(prefix="/analysis", tags=["analysis"])
SessionDependency = Annotated[Session, Depends(get_session)]


@router.post("/course-plan", response_model=AnalysisResponse)
def course_plan(
    request: AnalysisRequest,
    session: SessionDependency,
) -> AnalysisResponse:
    try:
        return analyze_course_plan(request, session)
    except KeyError as error:
        raise HTTPException(
            status_code=404,
            detail="培养方案版本不存在或尚未发布",
        ) from error
~~~

Create 'apps/api/app/api/routes/programs.py':

~~~python
from typing import Annotated

from fastapi import APIRouter, Depends
from pydantic import BaseModel, ConfigDict
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.db.models import ProgramVersionRow
from app.db.session import get_session


router = APIRouter(prefix="/programs", tags=["programs"])
SessionDependency = Annotated[Session, Depends(get_session)]


class ProgramSummary(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: str
    college: str
    major: str
    entry_year: int
    revision: str


@router.get("", response_model=list[ProgramSummary])
def list_programs(session: SessionDependency) -> list[ProgramSummary]:
    rows = session.scalars(
        select(ProgramVersionRow)
        .where(
            ProgramVersionRow.status == "PUBLISHED",
            ProgramVersionRow.id != "njau-common-2024",
        )
        .order_by(
            ProgramVersionRow.entry_year.desc(),
            ProgramVersionRow.major,
        )
    )
    return [ProgramSummary.model_validate(row) for row in rows]
~~~

Replace 'apps/api/app/main.py' with:

~~~python
from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from app.api.routes.analysis import router as analysis_router
from app.api.routes.health import router as health_router
from app.api.routes.programs import router as programs_router


def create_app() -> FastAPI:
    application = FastAPI(title="NJAU Course Planner API", version="0.1.0")
    application.add_middleware(
        CORSMiddleware,
        allow_origins=["http://localhost:3000"],
        allow_credentials=False,
        allow_methods=["GET", "POST"],
        allow_headers=["content-type"],
    )
    application.include_router(health_router, prefix="/api/v1")
    application.include_router(programs_router, prefix="/api/v1")
    application.include_router(analysis_router, prefix="/api/v1")
    return application


app = create_app()
~~~

- [ ] **Step 5: 运行 API 和完整后端测试**

Run:

~~~powershell
uv run --directory apps/api pytest tests -q
uv run --directory apps/api ruff check app tests
~~~

Expected: all backend tests PASS and Ruff reports no errors.

- [ ] **Step 6: 提交 API**

Run:

~~~powershell
git add apps/api/app/api apps/api/app/repositories apps/api/app/services/analyze_course_plan.py apps/api/app/main.py apps/api/tests/api
git commit -m "feat: expose stateless course analysis API"
~~~

---

### Task 9: 生成前端合同并建立内部规则验证页

**Files:**
- Modify: 'apps/web/package.json'
- Create: 'apps/web/src/lib/api/generated.ts'
- Create: 'apps/web/src/lib/api/client.ts'
- Create: 'apps/web/src/features/rule-check/RuleCheckPanel.tsx'
- Create: 'apps/web/src/features/rule-check/RuleCheckPanel.test.tsx'
- Create: 'apps/web/src/app/internal/rule-check/page.tsx'
- Create: 'apps/web/src/test/setup.ts'

**Interfaces:**
- Consumes: POST '/api/v1/analysis/course-plan'
- Produces: 'analyzeCoursePlan(input) -> Promise<AnalysisResponse>'
- Produces: internal page '/internal/rule-check'

- [ ] **Step 1: 写组件行为测试**

Create 'apps/web/src/features/rule-check/RuleCheckPanel.test.tsx':

~~~tsx
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { expect, test, vi } from "vitest";

import { RuleCheckPanel } from "./RuleCheckPanel";


test("shows missing history and philosophy without rendering scores", async () => {
  const analyze = vi.fn().mockResolvedValue({
    program_version_id: "ecology-2024",
    rule_version: "2025.3+2024-2025-1",
    progress: [
      {
        requirement_id: "general.history",
        name: "历史研究",
        required_credits: "2.0",
        required_courses: 1,
        completed_credits: "0",
        completed_courses: 0,
        stable_projected_credits: "0",
        stable_projected_courses: 0,
        lottery_projected_credits: "0",
        lottery_projected_courses: 0,
        missing_credits: "2.0",
        missing_courses: 1,
        remaining_after_stable_credits: "2.0",
        remaining_after_stable_courses: 1,
        remaining_if_lottery_wins_credits: "2.0",
        remaining_if_lottery_wins_courses: 1,
        confidence: "HIGH",
        evidence: [],
      },
      {
        requirement_id: "general.philosophy",
        name: "哲学方法",
        required_credits: "2.0",
        required_courses: 2,
        completed_credits: "1.0",
        completed_courses: 1,
        stable_projected_credits: "0",
        stable_projected_courses: 0,
        lottery_projected_credits: "0",
        lottery_projected_courses: 0,
        missing_credits: "1.0",
        missing_courses: 1,
        remaining_after_stable_credits: "1.0",
        remaining_after_stable_courses: 1,
        remaining_if_lottery_wins_credits: "1.0",
        remaining_if_lottery_wins_courses: 1,
        confidence: "HIGH",
        evidence: [],
      },
    ],
    recommendations: [],
    unresolved_courses: [],
  });

  render(<RuleCheckPanel analyze={analyze} />);
  await userEvent.click(screen.getByRole("button", { name: "运行规则示例" }));

  expect(await screen.findByText("历史研究")).toBeInTheDocument();
  expect(screen.getByText("还缺 1 门 / 2.0 学分")).toBeInTheDocument();
  expect(screen.queryByText(/成绩|绩点|排名/)).not.toBeInTheDocument();
});
~~~

- [ ] **Step 2: 配置 Vitest 并运行失败测试**

Add scripts to 'apps/web/package.json':

~~~json
{
  "scripts": {
    "test": "vitest run",
    "test:watch": "vitest"
  }
}
~~~

Create 'apps/web/vitest.config.ts':

~~~ts
import { fileURLToPath } from "node:url";

import { defineConfig } from "vitest/config";


export default defineConfig({
  resolve: {
    alias: {
      "@": fileURLToPath(new URL("./src", import.meta.url)),
    },
  },
  test: {
    environment: "jsdom",
    setupFiles: ["./src/test/setup.ts"],
  },
});
~~~

Create 'apps/web/src/test/setup.ts':

~~~ts
import "@testing-library/jest-dom/vitest";
~~~

Run:

~~~powershell
pnpm --dir apps/web test
~~~

Expected: FAIL because RuleCheckPanel does not exist.

- [ ] **Step 3: 生成 OpenAPI TypeScript 合同**

Run API:

~~~powershell
uv run --directory apps/api uvicorn app.main:app --port 8000
~~~

In another PowerShell:

~~~powershell
pnpm --dir apps/web exec openapi-typescript http://localhost:8000/openapi.json -o src/lib/api/generated.ts
~~~

Expected: generated.ts contains AnalysisRequest and AnalysisResponse and does not contain grade, score, gpa or rank properties.

- [ ] **Step 4: 实现 API 客户端与内部验证组件**

Create 'apps/web/src/lib/api/client.ts':

~~~ts
import type { components } from "./generated";

export type AnalysisRequest = components["schemas"]["AnalysisRequest"];
export type AnalysisResponse = components["schemas"]["AnalysisResponse"];

export async function analyzeCoursePlan(
  input: AnalysisRequest,
): Promise<AnalysisResponse> {
  const response = await fetch(
    "http://localhost:8000/api/v1/analysis/course-plan",
    {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(input),
    },
  );

  if (!response.ok) {
    throw new Error("课程规则分析失败");
  }

  return response.json() as Promise<AnalysisResponse>;
}
~~~

Create 'apps/web/src/features/rule-check/RuleCheckPanel.tsx':

~~~tsx
"use client";

import { useState } from "react";

import {
  analyzeCoursePlan,
  type AnalysisRequest,
  type AnalysisResponse,
} from "@/lib/api/client";


const SAMPLE_REQUEST: AnalysisRequest = {
  program_version_id: "ecology-2024",
  goal: "NORMAL",
  current_academic_year: "2025-2026",
  current_term: 2,
  courses: [
    {
      record_id: "writing",
      course_name: "中文写作",
      credits: 1,
      academic_year: "2024-2025",
      term: 1,
      source_attribute: "选修",
      source_system: "文学艺术",
      status: "COMPLETED",
      selection_mode: "AUTO_PRELOADED",
    },
    {
      record_id: "opera",
      course_name: "京剧鉴赏",
      credits: 1,
      academic_year: "2024-2025",
      term: 2,
      source_system: "文学艺术",
      status: "COMPLETED",
      selection_mode: "LOTTERY",
    },
    {
      record_id: "social",
      course_name: "人与社会",
      credits: 1,
      academic_year: "2025-2026",
      term: 1,
      source_system: "社会分析",
      status: "COMPLETED",
      selection_mode: "LOTTERY",
    },
    {
      record_id: "philosophy",
      course_name: "系统科学概论",
      credits: 1,
      academic_year: "2025-2026",
      term: 2,
      source_system: "哲学方法",
      status: "COMPLETED",
      selection_mode: "LOTTERY",
    },
    {
      record_id: "science",
      course_name: "畜牧概论",
      credits: 2,
      academic_year: "2024-2025",
      term: 2,
      source_system: "科学探索",
      status: "COMPLETED",
      selection_mode: "LOTTERY",
    },
    {
      record_id: "foreign",
      course_name: "英美文化",
      credits: 1,
      academic_year: "2025-2026",
      term: 2,
      source_system: "外国文化",
      status: "COMPLETED",
      selection_mode: "LOTTERY",
    },
  ],
};


type Props = {
  analyze?: (input: AnalysisRequest) => Promise<AnalysisResponse>;
};


export function RuleCheckPanel({
  analyze = analyzeCoursePlan,
}: Props) {
  const [result, setResult] = useState<AnalysisResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  async function runExample() {
    setLoading(true);
    setError(null);
    try {
      setResult(await analyze(SAMPLE_REQUEST));
    } catch {
      setError("规则示例运行失败");
    } finally {
      setLoading(false);
    }
  }

  return (
    <section>
      <button type="button" onClick={runExample} disabled={loading}>
        {loading ? "正在分析" : "运行规则示例"}
      </button>

      {error ? <p role="alert">{error}</p> : null}

      {result ? (
        <ul>
          {result.progress
            .filter(
              (item) =>
                item.missing_courses > 0 ||
                Number(item.missing_credits) > 0,
            )
            .map((item) => (
              <li key={item.requirement_id}>
                <strong>{item.name}</strong>
                <span>
                  还缺 {item.missing_courses} 门 /{" "}
                  {String(item.missing_credits)} 学分
                </span>
              </li>
            ))}
        </ul>
      ) : null}
    </section>
  );
}
~~~

Create 'apps/web/src/app/internal/rule-check/page.tsx':

~~~tsx
import { RuleCheckPanel } from "@/features/rule-check/RuleCheckPanel";


export default function RuleCheckPage() {
  return <RuleCheckPanel />;
}
~~~

This route is an internal validation surface and is excluded from the production navigation until the student workflow is implemented.

- [ ] **Step 5: 运行前端测试、类型检查和构建**

Run:

~~~powershell
pnpm --dir apps/web test
pnpm --dir apps/web lint
pnpm --dir apps/web build
~~~

Expected: component test PASS, lint succeeds, production build succeeds.

- [ ] **Step 6: 提交前端合同验证页**

Run:

~~~powershell
git add apps/web
git commit -m "feat: add typed rule engine smoke page"
~~~

---

### Task 10: 完成阶段一总体验收

**Files:**
- Create: 'docs/architecture/data-boundaries.md'
- Modify: 'README.md'

**Interfaces:**
- Documents the public database boundary, transient request boundary, and future IndexedDB boundary
- Produces a repeatable verification command list

- [ ] **Step 1: 写数据边界文档**

Create 'docs/architecture/data-boundaries.md' with these exact statements:

~~~markdown
# 数据边界

## PostgreSQL

只保存公共培养方案、课程目录、课程别名、规则版本和来源文件元数据。

## FastAPI 请求内存

临时接收学生已经确认的课程名称、学分、学期、课程属性、课程体系和完成状态。请求结束后不建立学生记录。

## 浏览器 IndexedDB

第三阶段用于保存学生个人课程记录、分析结果和来源版本。不得包含分数、绩点或排名。

## 禁止字段

grade、score、gpa、rank、average_score 不能出现在 API 合同、数据库模型、IndexedDB 模型、导出文件或日志中。
~~~

- [ ] **Step 2: 运行全部自动化检查**

Run:

~~~powershell
docker compose up -d postgres
uv run --directory apps/api alembic -c alembic.ini upgrade head
uv run --directory apps/api pytest tests --cov=app --cov-report=term-missing
uv run --directory apps/api ruff check app tests
pnpm --dir apps/web test
pnpm --dir apps/web lint
pnpm --dir apps/web build
~~~

Expected:

~~~text
Backend tests: PASS
Backend coverage: at least 90% for domain and API modules
Ruff: no errors
Frontend tests: PASS
Next.js lint: PASS
Next.js production build: PASS
~~~

- [ ] **Step 3: 执行禁止字段扫描**

Run:

~~~powershell
rg -n -i "grade|score|gpa|rank|average_score" apps/api/app apps/web/src data/rules
~~~

Expected: no matches outside explicit validation tests and 'docs/architecture/data-boundaries.md'. Generated OpenAPI types must have no matches.

- [ ] **Step 4: 手动验证 API 和内部页面**

Run:

~~~powershell
uv run --directory apps/api uvicorn app.main:app --port 8000
pnpm --dir apps/web dev
~~~

Verify:

1. 'http://localhost:8000/api/v1/health' returns '{"status":"ok"}'.
2. 'http://localhost:3000/internal/rule-check' loads.
3. Running the example shows history missing 1 course and 2 credits.
4. Running the example shows philosophy missing 1 course and 1 credit.
5. No score, GPA, ranking or performance language appears.
6. PostgreSQL row counts remain unchanged after repeated analysis.

- [ ] **Step 5: 更新 README**

README must include:

~~~markdown
## Local development

1. docker compose up -d postgres
2. uv run --directory apps/api alembic -c alembic.ini upgrade head
3. uv run --directory apps/api python -m app.services.seed_rules
4. uv run --directory apps/api uvicorn app.main:app --reload --port 8000
5. pnpm --dir apps/web dev

The API stores only public rules. Student course inputs are analyzed in memory and are not persisted.
~~~

- [ ] **Step 6: 提交阶段一验收结果**

Run:

~~~powershell
git add README.md docs/architecture/data-boundaries.md
git commit -m "docs: record phase one privacy and verification gates"
git status --short
~~~

Expected: final 'git status --short' is empty.

---

## 阶段一完成标准

- 所有十个任务完成并有独立提交。
- 完整测试、静态检查和生产构建通过。
- 规则示例得到历史研究缺 1 门 2 学分、哲学方法缺 1 门 1 学分。
- 集中实践不出现在课程进度。
- 待抽签课程不进入稳定预计进度。
- API 与数据库中不存在学生持久化表。
- 所有生产数据合同和存储模型中不存在分数、绩点和排名字段。
- 阶段二只能在上述条件全部满足后开始。

## 参考文档

- Next.js App Router installation: https://nextjs.org/docs/app/getting-started/installation
- FastAPI testing: https://fastapi.tiangolo.com/tutorial/testing/
- SQLAlchemy 2.0 documentation: https://docs.sqlalchemy.org/en/20/
- Alembic autogenerate: https://alembic.sqlalchemy.org/en/latest/autogenerate.html
- uv run and directory handling: https://docs.astral.sh/uv/reference/cli/
- 已确认需求：'docs/superpowers/specs/2026-07-11-njau-course-planner-design.md'
