# GEMINI.md — 本仓库的 Gemini 执行协议

> Gemini（Gemini CLI / Antigravity 中的 Gemini 模型）在本仓库工作时，**每次会话开始必须按顺序读完**：
> 1. 本文件 `GEMINI.md`（规则）
> 2. `docs/FLOW.md`（业务流程、事件→视觉映射、科幻驾驶舱视觉规范）
> 3. `docs/plan/LIVE_PIPELINE_PLAN.md`（工程拆解与验收门）
> 4. `docs/plan/PROGRESS.md`（当前进度）

## 1. 当前任务

仓库：`cvcingcvc-code/ai-knowledge-cockpit`（本地 `E:\Projects\ai-knowledge-cockpit`），由 `ai-creator-lab` v1.0.0 带完整历史迁移而来。

执行 `docs/plan/LIVE_PIPELINE_PLAN.md`：把本仓库升级为「真实数据流驱动的科幻知识驾驶舱」（上传清洗管道 + 灵感提交 + 教程仓库同步 + `/telemetry` 驾驶舱 + 60fps 视频导出）。

## 2. 执行规则

1. **按阶段顺序执行**（0 → 1 → 2 → 3 → 4 → 5）。阶段 6 是可选项，用户没有明确要求就不做。
2. 开始前先看 `docs/plan/PROGRESS.md`，从第一个未完成的任务继续，**不要重做已完成的阶段**。
3. 每个阶段结束必须跑验收门：
   ```powershell
   npx tsc --noEmit
   npm test
   npm run build
   ```
   外加该阶段计划里列出的专项验收。全部通过才能提交并进入下一阶段。
4. 每个阶段一次提交，Conventional Commits，中文描述，例如：`feat(telemetry): 新增 pipeline 事件总线与 SSE 推送`。
5. 每个阶段结束更新 `docs/plan/PROGRESS.md`：勾选任务、写入真实命令输出摘要（通过数、耗时、真实数字）、遇到的问题。
6. **遇到以下情况立即停止并向用户报告，不要自行绕过**：
   - 基线测试本身失败；
   - 某个验收门修了 3 次仍不通过；
   - 需要写入 C 盘且无法重定向；
   - 需要新增计划外的生产依赖（`dependencies`）；
   - 需要修改 `AI-Learning-Lab-` 或其它仓库的文件；
   - 需要 `git push`、删除分支、改写历史。
7. 不得通过删除/跳过测试、`@ts-ignore`、`eslint-disable`、放宽断言来"变绿"。

## 3. 红线（违反即视为任务失败）

- **不造假数据**：页面和视频里的数字只能来自数据库真实记录；没有数据显示空状态。禁止 `Math.random()` 驱动展示数值、禁止写死演示数字。
- **不套壳**：没有 AI API Key 时，除"AI 摘要/分析"外的整条管道必须完整可用。
- **只读其它仓库**：`E:\Projects\AI-Learning-Lab-` 只读，回写只生成 patch 文件到 `data/exports/patches/`。
- **不泄露敏感信息**：日志、事件 `message`、视频画面不得出现密钥、手机号、身份证号原文。
- **不推送**：所有开发提交留在本地分支 `feat/live-pipeline`，`main` 只由用户决定何时合并与推送。
- **视觉服从数据**：驾驶舱里每个动效都必须对应 `docs/FLOW.md` 第 4 节表中的一种事件。

## 4. 环境（Windows + PowerShell 5.1，零 C 盘）

每个新 PowerShell 会话先执行：

```powershell
$env:npm_config_cache        = "E:\Projects\.cache\npm"
$env:PLAYWRIGHT_BROWSERS_PATH = "E:\Projects\.cache\ms-playwright"
$env:TEMP                    = "E:\Projects\.cache\tmp"
$env:TMP                     = "E:\Projects\.cache\tmp"
$env:AI_LAB_DATA_DIR         = "E:\Projects\ai-knowledge-cockpit\data-dev"   # 开发库，与正式 data/ 隔离
$env:AI_LEARNING_LAB_DIR     = "E:\Projects\AI-Learning-Lab-"
New-Item -ItemType Directory -Force -Path $env:npm_config_cache,$env:PLAYWRIGHT_BROWSERS_PATH,$env:TEMP | Out-Null
```

- PowerShell 5.1 不支持 `&&` / `||`，用 `;` 并检查 `$LASTEXITCODE`。
- FFmpeg 已安装（在 PATH 中），视频导出时可通过 `$env:FFMPEG_PATH` 覆盖。
- Node 位于 `D:\node.exe`；如 `npm ci` 中 `better-sqlite3` 编译失败，先停下报告，不要切换数据库实现。
- `data-dev/`、`data/exports/` 需加入 `.gitignore`（如尚未忽略）。

## 5. 仓库速览

- 技术栈：Next.js 15（App Router）+ React 19 + TypeScript 5.7 + better-sqlite3 + @xyflow/react + Tailwind 3 + tsx。
- 数据库：`src/db/schema.ts`（当前 `SCHEMA_VERSION = 2`）、`src/db/index.ts`（`PRAGMA user_version` 迁移）。
- 路径：`src/lib/paths.ts`（数据库只存相对路径）。
- API 约定：`src/lib/api.ts` 中的 `ok / bad / serverError / asObject / str / num`，新接口沿用。
- 已有文档：`ARCHITECTURE.md`、`DATA_SCHEMA.md`、`PROJECT_STATUS.md`（原则：完成的说完成，没做的说没做，没验证的说没验证）。

## 6. 汇报格式

每个阶段结束向用户输出：

```text
阶段 N 完成：<一句话>
- 验收：tsc ✓ / test 52/52 ✓ / build ✓ / 专项：...
- 真实数据：...
- 提交：<commit hash> <message>
- 下一步：阶段 N+1 — <标题>
```
