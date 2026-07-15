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
