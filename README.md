# 南农选课辅助指南

面向南京农业大学学生的个人选课规划工具。它把培养方案、已修课程和当前选课状态放在一起，帮助学生重点了解需要主动选择的课程、培养方案模块进度和后续学期安排。

第一版主要面向已经完成大类分流的学生，目前优先支持资源与环境科学学院及相关实验班的 2024 级培养方案。

> 本工具仅供个人选课规划参考，最终以南京农业大学培养方案、选课系统和学院审核结果为准。

## 项目定位

学校选课系统能够展示课程和成绩，但不一定能直观回答这些问题：

- 培养方案中的必修课、专业选修课和通识课程分别完成了多少。
- 哪些课程由学校统一安排，哪些课程需要学生主动选择。
- 当前培养方案学期应重点关注哪些自选课程。
- 已选课程中是否存在名称识别错误、合法别名或需要人工确认的对应关系。
- 通识教育、文化素质、教授开放研究和其他专业推荐课程还需要关注哪些方向。

本项目不连接教务系统，不要求学生提交教务系统账号或密码，也不分析成绩、绩点、排名或推免分数。

## 主要功能

- **培养方案选择**：选择已经发布并审核过的专业、年级和培养方案版本。
- **课程记录导入**：在浏览器中导入课程截图、XLS 或 XLSX 文件。
- **浏览器本地 OCR**：识别课程名称、学分、学期、课程属性和课程体系。
- **课程纠错与确认**：修正常见 OCR 错字，应用已确认课程元数据，并在分析前统一人工确认。
- **培养方案匹配**：按照课程名称、学分和合法别名匹配培养方案课程，不依赖成绩单中不存在的课程代码。
- **课程进度分析**：统计培养方案模块完成情况，区分学校安排课程与学生自选课程。
- **选课方向建议**：结合培养方案学期、通识类别和公开开课目录，提示下一阶段应关注的自选方向。
- **公开课程目录**：查询已导入的文化素质、教授开放研究和其他专业推荐课程。
- **多校区支持**：支持卫岗、浦口和滨江校区。

## 当前支持范围

目前已经发布以下 2024 级培养方案：

1. 农业资源与环境
2. 生态学
3. 环境科学
4. 环境工程
5. 金善宝书院生命科学实验班（环境生物学方向）

当前版本还没有覆盖：

- 南京农业大学全部专业和全部年级。
- 未完成大类分流的新生完整选课流程。
- 管理员审核与公共规则发布后台。
- 教务系统账号登录、验证码处理或自动选课。
- 学校正式毕业资格审核。

## 隐私与使用说明

学生个人数据和学校公开数据采用不同处理方式：

- 学生成绩截图、课程表格、OCR 结果和人工修改内容默认在浏览器本地处理。
- 学生个人课程记录不会写入服务器 PostgreSQL。
- 服务器数据库只保存公开培养方案、公共课程规则和公开开课目录。
- 公共培养方案或公开课程文件的服务器解析过程只在请求内存中完成，不写入磁盘。
- 网站不会收集教务系统账号、密码、成绩、绩点或排名。

请勿在公开 Issue、Pull Request 或日志中上传包含姓名、学号、联系方式或其他个人信息的原始截图。

## 技术架构

```mermaid
flowchart LR
    Browser["学生浏览器"] --> Caddy["Caddy :80"]
    Caddy --> Web["Next.js Web"]
    Caddy -->|"/api/*"| API["FastAPI"]
    API --> DB["PostgreSQL"]
```

- **Web**：Next.js、React、TypeScript、Tailwind CSS、Tesseract.js 和 SheetJS。
- **API**：FastAPI、Pydantic、SQLAlchemy 和 Alembic。
- **PostgreSQL**：保存公开培养方案、规则版本和公开开课目录。
- **Caddy**：生产环境唯一公开入口，将 `/api/*` 同源转发到 FastAPI，其余请求转发到 Next.js。
- **Docker Compose**：编排 PostgreSQL、数据库迁移、API、Web 和 Caddy。

生产环境只公开 Caddy 的 TCP 80 端口。PostgreSQL 5432、FastAPI 8000 和 Next.js 3000 仅在 Docker 网络中可见。

## 项目结构

```text
.
├── apps/
│   ├── api/                    # FastAPI、规则引擎、数据库和测试
│   └── web/                    # Next.js 前端、本地 OCR 和学生流程
├── data/
│   └── rules/                  # 已确认的公共规则、培养方案和课程目录
├── deploy/
│   ├── api.Dockerfile
│   ├── web.Dockerfile
│   └── Caddyfile
├── docs/                       # 设计、实施计划、验证与部署文档
├── scripts/
│   ├── deploy-production.sh    # 生产部署脚本
│   └── import_curriculum_catalog.py
├── compose.yaml                # 本地 PostgreSQL
└── compose.production.yaml     # 生产环境服务编排
```

## 本地开发

### 1. 环境要求

- Python 3.12+
- `uv`
- Node.js 24+
- Corepack 与 pnpm 10.27.0
- Docker Engine 与 Docker Compose

### 2. 安装依赖

在仓库根目录执行：

```powershell
uv sync --directory apps/api --locked --all-groups
corepack pnpm install --frozen-lockfile
```

### 3. 启动数据库并同步公共规则

```powershell
docker compose up -d postgres
docker compose ps postgres
uv run --directory apps/api alembic -c alembic.ini upgrade head
uv run --directory apps/api python -m app.services.seed_rules
```

`docker compose ps postgres` 应显示数据库为 healthy。规则同步命令可以重复执行，会按照仓库中的公开规则文件更新数据库。

### 4. 配置前端 API 地址

将示例环境文件复制为本地环境文件：

```powershell
Copy-Item apps/web/.env.example apps/web/.env.local
```

确认 `apps/web/.env.local` 包含：

```dotenv
NEXT_PUBLIC_API_BASE_URL=http://localhost:8000
```

### 5. 启动 API 和 Web

在第一个终端启动 FastAPI：

```powershell
uv run --directory apps/api uvicorn app.main:app --reload --port 8000
```

在第二个终端启动 Next.js：

```powershell
corepack pnpm --dir apps/web dev
```

默认访问地址为 `http://localhost:3000`。

如果 Windows 上的 3000 端口被占用，可以使用：

```powershell
corepack pnpm --dir apps/web dev --hostname 127.0.0.1 --port 3200
```

然后访问 `http://127.0.0.1:3200`。

### 管理员后台

在 `apps/api/.env` 中配置仅由管理员掌握的随机密钥：

```dotenv
NJAU_ADMIN_API_KEY=replace-with-a-long-random-secret
```

启动前后端后访问 `http://127.0.0.1:3200/admin`。管理员可以上传培养方案
DOCX、校对课程与模块规则、运行发布检查，并将通过检查的版本发布到学生端。
管理密钥只保存在当前浏览器会话中，不要将其提交到 GitHub 或发送给学生。

## 服务器部署

以下流程适用于 Ubuntu 24.04 测试服务器。IP 测试阶段使用 HTTP；正式公开使用前应配置域名和 HTTPS。

### 1. 安装基础工具和 Docker

```bash
apt-get update
apt-get install -y ca-certificates curl git
install -m 0755 -d /etc/apt/keyrings
curl -fsSL https://download.docker.com/linux/ubuntu/gpg \
  -o /etc/apt/keyrings/docker.asc
chmod a+r /etc/apt/keyrings/docker.asc
. /etc/os-release
printf 'deb [arch=%s signed-by=/etc/apt/keyrings/docker.asc] https://download.docker.com/linux/ubuntu %s stable\n' \
  "$(dpkg --print-architecture)" "$VERSION_CODENAME" \
  > /etc/apt/sources.list.d/docker.list
apt-get update
apt-get install -y docker-ce docker-ce-cli containerd.io \
  docker-buildx-plugin docker-compose-plugin
systemctl enable --now docker
```

确认安装成功：

```bash
docker version
docker compose version
```

### 2. 克隆代码

正式分支合并后建议部署 `main`：

```bash
git clone --branch main --single-branch \
  https://github.com/wohuihaohaoaini/njau-course-planner.git \
  /opt/njau-course-planner
cd /opt/njau-course-planner
```

如果需要部署尚未合并的审核分支，请将 `main` 替换为实际分支名称，并在下一步向脚本传入同一分支名称。

### 3. 执行部署

```bash
cd /opt/njau-course-planner
export DEPLOY_HOST="YOUR_SERVER_IP"
./scripts/deploy-production.sh main
```

部署脚本会：

1. 拒绝脏工作区和非 fast-forward Git 更新。
2. 首次运行时生成随机 PostgreSQL 密码。
3. 创建权限为 `600` 的 `.env.production`。
4. 构建非 root API 和 Web 镜像。
5. 执行 Alembic 迁移并同步公开规则。
6. 启动 PostgreSQL、FastAPI、Next.js 和 Caddy。
7. 检查首页、API 健康状态和培养方案目录。
8. 记录当前部署提交和上一个部署提交。

首次部署会在服务器私有的 `.env.production` 中生成管理员密钥。需要登录后台时，
通过 SSH 在服务器读取 `NJAU_ADMIN_API_KEY`；不要把该值写入公开文档、Issue 或日志。

生产前端使用：

```dotenv
NEXT_PUBLIC_API_BASE_URL=/
```

浏览器会从当前网站的 `/api/*` 请求后端，因此数字 IP、临时测试域名和未来正式域名不需要分别构建 API 地址。

更完整的部署、域名和 HTTPS 说明见 [IP 测试部署手册](docs/deployment/ip-test-deployment.md)。

## 线上检查

查看容器状态：

```bash
docker compose --env-file .env.production \
  -f compose.production.yaml ps
```

检查首页和 API：

```bash
curl --fail http://127.0.0.1/
curl --fail http://127.0.0.1/api/v1/health
curl --fail http://127.0.0.1/api/v1/programs
```

预期结果：

- `postgres`、`api` 和 `web` 为 healthy。
- Caddy 正常监听 80。
- `/api/v1/health` 返回 `ok`。
- `/api/v1/programs` 返回已经发布的培养方案。
- 主机不对外监听 3000、8000 或 5432。

## 更新与回滚

### 更新

先将新提交推送到 GitHub，再在服务器运行：

```bash
cd /opt/njau-course-planner
export DEPLOY_HOST="YOUR_SERVER_IP"
./scripts/deploy-production.sh main
```

脚本会从远程分支获取最新提交，只接受 fast-forward 更新，并重新执行构建、迁移、规则同步和健康检查。

### 回滚

查看上一个部署提交：

```bash
cat deploy/runtime/previous-commit
```

确认提交后切换到该版本，并在不删除数据库卷和 `.env.production` 的情况下重建：

```bash
git checkout PREVIOUS_COMMIT
docker compose --env-file .env.production \
  -f compose.production.yaml up -d --build
```

完成应急检查后，应回到正常部署分支再执行下一次更新。

## 测试与质量检查

前端测试、Lint 和生产构建：

```powershell
corepack pnpm --dir apps/web test
corepack pnpm --dir apps/web lint
$env:NEXT_PUBLIC_API_BASE_URL="/"
corepack pnpm --dir apps/web build
```

后端测试与静态检查：

```powershell
apps/api/.venv/Scripts/python.exe -m pytest apps/api/tests -q
apps/api/.venv/Scripts/python.exe -m ruff check apps/api scripts
```

生产 Compose 配置检查：

```powershell
docker compose --env-file .env.production.example \
  -f compose.production.yaml config
```

## 项目状态

当前版本属于可部署的校内测试版本，已经完成：

- 五份 2024 级培养方案数据发布。
- 通识教育六类、8 门、10 学分公共规则。
- 学生截图和表格的浏览器本地导入。
- OCR 课程纠错、固定元数据、合法别名和人工确认。
- 培养方案进度分析与学生自选课程建议。
- 公开课程目录和三校区筛选。
- Docker Compose 生产部署与服务器健康检查。

后续重点包括扩大专业覆盖、完善公共规则治理、增强 OCR 长课程名称识别、建立管理员审核流程，以及配置正式域名与 HTTPS。

## 相关文档

- [产品与规则引擎设计](docs/superpowers/specs/2026-07-11-njau-course-planner-design.md)
- [第一版路线图](docs/superpowers/plans/2026-07-11-njau-course-planner-v1-roadmap.md)
- [生产 IP 部署设计](docs/superpowers/specs/2026-07-29-production-ip-deployment-design.md)
- [IP 测试部署手册](docs/deployment/ip-test-deployment.md)
- [公开课程目录验证](docs/verification/phase-4-public-catalog.md)
