# README 首页说明重构设计

## 目标

重写仓库根目录 `README.md`，让第一次访问 GitHub 仓库的学生、开发者和部署维护者能够依次理解：

1. 网站解决什么问题以及适合哪些学生。
2. 当前支持和明确不支持的能力。
3. 学生个人数据如何处理。
4. 前端、后端、数据库和反向代理如何协作。
5. 如何在本地启动项目。
6. 如何将项目部署到 Ubuntu 服务器。
7. 如何更新、检查和回滚线上版本。

README 以中文为主。代码、命令、文件路径、接口名称和技术产品名称保留英文。

## 信息结构

README 按以下阅读顺序组织：

1. 项目名称与一句话简介
2. 项目定位
3. 主要功能
4. 当前支持范围
5. 隐私与免责声明
6. 技术架构
7. 目录结构
8. 本地开发
9. Docker 服务器部署
10. 线上检查、更新和回滚
11. 测试与质量检查
12. 项目状态与后续方向
13. 相关文档

## 项目表述

- 正式名称使用“南农选课辅助指南”。
- 第一版面向南京农业大学已经完成大类分流的学生。
- 网站综合培养方案、已修课程和当前选课状态，重点分析学生需要主动选择的课程与培养方案学期建议。
- 网站不分析成绩、绩点和排名。
- 网站不连接教务系统，不要求学生提供教务系统账号或密码。
- 网站结果仅供规划参考，不替代学校培养方案、选课系统、学院或教务部门的正式审核。

## 功能范围

README 介绍当前真实存在的功能：

- 选择已发布的 2024 级培养方案。
- 在浏览器本地导入成绩或课程记录截图、XLS、XLSX。
- OCR 课程名称纠错、固定课程元数据和人工确认。
- 按课程名称、学分和已确认别名匹配培养方案课程。
- 统计培养方案模块进度并给出自选课程方向建议。
- 查询已导入的公开开课目录。
- 支持卫岗、浦口和滨江校区。

不把尚未完成的管理员后台、教务系统登录、正式毕业审核或全校全部专业支持描述为已实现功能。

## 隐私边界

README 明确区分浏览器数据与服务器公共数据：

- 学生成绩截图、表格和解析结果默认在浏览器本地处理。
- API 和 PostgreSQL 保存公开培养方案、公共规则和公开课程目录。
- 服务器不保存学生截图、成绩、绩点、排名、教务系统账号或密码。
- 公共文档解析接口只接受培养方案或公开课程资料，并在请求内存中处理。

不得在 README 中写入真实服务器 IP、数据库密码、SSH 密钥、root 密码或 `.env.production` 内容。

## 技术架构

使用简洁的 Mermaid 图展示请求链路：

```text
Browser -> Caddy -> Next.js
                 -> FastAPI -> PostgreSQL
```

说明：

- `apps/web`：Next.js、React、TypeScript、Tailwind CSS、Tesseract.js。
- `apps/api`：FastAPI、SQLAlchemy、Alembic、Pydantic。
- `PostgreSQL`：仅保存公开规则与公开课程目录。
- `Caddy`：生产环境唯一公开入口，同源转发 `/api/*`。
- `Docker Compose`：编排数据库迁移、API、Web 和 Caddy。

## 本地开发

保留并整理现有可执行步骤：

1. 安装锁定的 Python 和 Node.js 依赖。
2. 启动 PostgreSQL。
3. 执行 Alembic 数据库迁移。
4. 同步公开规则数据。
5. 分别启动 FastAPI 和 Next.js。
6. 给出默认端口与 Windows 端口冲突备用命令。

本地开发继续使用 `NEXT_PUBLIC_API_BASE_URL=http://localhost:8000`。

## 服务器部署

README 提供面向 Ubuntu 24.04 的摘要部署流程：

1. 安装 Docker Engine、Buildx 和 Docker Compose 插件。
2. 克隆 GitHub 仓库并切换到已审核分支或 `main`。
3. 设置 `DEPLOY_HOST`。
4. 运行 `scripts/deploy-production.sh`。
5. 检查 Compose 服务、首页和 API。

生产环境使用：

- `NEXT_PUBLIC_API_BASE_URL=/`
- Caddy 同源反向代理 `/api/*`
- 随机生成的 PostgreSQL 密码
- 权限为 `600` 的 `.env.production`
- 只公开 TCP 80；数据库、API 和 Web 端口保持 Docker 内部可见

README 提醒 IP 测试阶段仅使用 HTTP，正式公开使用前应配置域名与 HTTPS。详细操作继续链接到 `docs/deployment/ip-test-deployment.md`，避免 README 复制过长的运行手册。

## 更新与回滚

- 更新前必须先将提交推送到 GitHub。
- 服务器重新运行部署脚本，只接受干净工作区和 fast-forward 更新。
- 部署脚本记录当前和上一个部署提交。
- 回滚不删除 PostgreSQL 数据卷或 `.env.production`。
- README 只给出安全的摘要命令，详细步骤链接到运行手册。

## 验证

README 改写完成后执行：

- 检查 Markdown 标题层级和代码围栏闭合。
- 扫描并清除乱码、未完成标记和失效占位内容。
- 对照 `package.json`、`compose.production.yaml`、`.env.production.example`、`scripts/deploy-production.sh` 和部署运行手册核对命令。
- 确认未出现真实服务器 IP、密码或密钥。
- 运行 `git diff --check`。

## 非目标

- 不修改网站功能、API、数据库结构或部署行为。
- 不新增徽章、营销式宣传、赞助链接或未经验证的兼容性承诺。
- 不把测试服务器地址作为正式产品网址。
