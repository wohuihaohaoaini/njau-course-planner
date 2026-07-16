# Task 5 分析结果仪表板报告

## RED

- 先创建 `AnalysisDashboard.test.tsx`，使用完整类型化的 `AnalysisResponse` fixture，覆盖课程要求、通识教育要求、五种建议动作、证据、待确认课程、异常小数字符串与重复条目。
- 运行 `corepack pnpm --dir apps/web exec vitest run src/features/student-flow/AnalysisDashboard.test.tsx`。
- 结果：预期失败，原因是 `./AnalysisDashboard` 尚不存在。

## GREEN

- 新建 `AnalysisDashboard.tsx`，以全宽分区和列表行展示课程修读进度、建议及待确认课程。
- 每项要求分别呈现已完成、稳定已选预计、待中签预计与仍需完成；待中签仅作预计显示，不计入已完成。
- 建议保持服务端顺序，并映射为只需核对、需要操作、准备备选、以后关注。
- 要求与建议的来源依据均使用原生 `details`，显示来源文件、版本和说明。
- 百分比只在进度条显示时转换为数值，并防御零、负数、非有限值与超额；原始服务端学分字符串仍显示在页面中。

## 验证

- `corepack pnpm --dir apps/web exec vitest run src/features/student-flow/AnalysisDashboard.test.tsx`：通过，6/6。
- `$env:CI='true'; corepack pnpm --dir apps/web test`：通过，16 个测试文件、81 个测试。
- `corepack pnpm --dir apps/web exec tsc --noEmit --pretty false`：通过。
- `corepack pnpm --dir apps/web lint`：通过。
- `powershell -ExecutionPolicy Bypass -File scripts/verify-privacy-boundary.ps1`：通过，4 个生产扫描面。

## UTF-8

- 使用 `apply_patch` 写入真实 UTF-8 中文。
- 已使用 `Get-Content -Encoding utf8` 与 `rg` 复核三个任务文件中的中文内容，无乱码。

## Concerns

- 无 Task 5 范围内阻塞项。仪表板接入完整内存流程由后续 Task 6 负责；本任务未添加任何持久化。

## 独立复审修复（2026-07-16）

### RED

- 前端先扩充为 8 个测试，定向运行得到 4 个预期失败：建议仍显示内部要求 ID、证据摘要无所属名称、空证据仍显示 disclosure、空进度无提示。
- 后端在现有虚拟环境中运行 `tests/domain/test_planner.py`，得到 1 个预期失败、7 个通过；失败证明总学分硬上限分支仍返回英文 reason。

### GREEN

- 进度 fixture 的已完成、稳定已选预计、待中签预计、仍需完成学分与门数均互不相同，并在各自状态容器内断言；两个 remaining 情景使用完整文案精确断言。
- 建议通过 `result.progress` 映射为可读要求名称，缺失映射时回退到服务端 ID，保持服务端原始顺序。
- 空进度显示非结论性重试提示；空证据不渲染 `details`；非空证据摘要包含所属要求或建议的可访问名称。
- 百分比表驱动测试覆盖零要求、负已完成、`NaN`、`Infinity`、异常要求、超额与合法科学计数，断言百分比限制在 0 到 100 且保留原始字符串。
- 后端总学分达到上限时直接返回准确中文 reason，并由真实分支测试断言。

### 验证

- Task 5 定向 Vitest：8/8 通过。
- Web 全量 Vitest：16 个测试文件、83 个测试通过。
- TypeScript、ESLint、隐私边界扫描通过。
- Planner 定向 Pytest：8/8 通过；修改文件的 Ruff 检查通过。
- 完整 API 套件可收集 196 个测试，但在当前环境运行约 4 分钟仍无进度输出，已停止，未取得完整套件结果。
- 环境切换后重新验证时，隐私脚本进入受限的 `.pytest_cache` 目录而失败；脚本现已跳过常见工具缓存，生产扫描表面保持不变，修复后再次通过。

### Concerns

- 完整 API 测试在当前环境中停滞；本次修改覆盖的 planner 目标测试和静态检查均已完成。
