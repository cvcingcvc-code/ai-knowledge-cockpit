# Live Pipeline 计划：真实数据流驱动的可视化工作台

> 版本：v1.1（2026-12-12）｜仓库：`ai-knowledge-cockpit`（由 `ai-creator-lab` v1.0.0 带历史迁移而来）｜执行者：Gemini（按 `GEMINI.md` 协议执行）
> **业务流程与视觉规范以 [`docs/FLOW.md`](../FLOW.md) 为准**，本文件负责工程拆解。
> 一句话目标：把「上传文件 → 清洗 → 入库 → 长出知识图谱 → 产出选题」这条**真实**管道做成可实时观看、可回放、可一键导出 60fps 竖屏视频的驾驶舱。**每一个跳动的数字都必须能追溯到一条真实事件。**

---

## 0. 背景与现状（执行前必须理解）

### 0.1 涉及仓库

| 仓库 | 本地路径 | 角色 | 本计划中的权限 |
| --- | --- | --- | --- |
| `ai-knowledge-cockpit` | `E:\Projects\ai-knowledge-cockpit` | 本仓库：Next.js 15 + React 19 + better-sqlite3 + @xyflow/react + Tailwind 3 | **读写**（所有代码改动都在这里） |
| `ai-creator-lab` | `E:\Projects\ai-creator-lab` | 迁移来源（v1.0.0 封版） | **不再改动** |
| `AI-Learning-Lab-` | `E:\Projects\AI-Learning-Lab-` | 教程真相源：`knowledge-graph/KNOWLEDGE_MAP.json`（24 模块 / 56 知识点）、`EXPERIMENT_REGISTRY.json`、`LEARNING_STATE.json`、`experiments/*/results/*.json`、`textbooks/*.md` | **只读**。回写只能生成 patch 文件，由用户自己审核提交 |
| `AI-Creator-Intelligence` | （暂未克隆，网络失败） | Python 情报管道：采集 / 验真 / SHA1 去重 / 6 维评分 / 审核 | 阶段 6 可选接入，只读 |
| `AI-Illustrated-Book` | （私有，暂未克隆） | 出版级教材 + `verify.py` | 阶段 6 可选接入，只读 |

### 0.2 继承自 `ai-creator-lab` 的已有能力（不要重复造）

- 数据库：`src/db/schema.ts`，`SCHEMA_VERSION = 2`，已有表 `feed_sources / feed_items / knowledge_nodes / knowledge_relations / inspirations / topics / topic_knowledge / topic_inspirations / contents / assets / metrics / reviews / providers / agents / ai_calls / jobs / settings`，以及 trigram FTS5。
- 迁移机制：`src/db/index.ts` 用 `PRAGMA user_version` 逐步迁移。
- 路径：`src/lib/paths.ts`，数据目录 `data/`，可用 `AI_LAB_DATA_DIR` 重定向；数据库内只存相对路径。
- API：`/api/inspirations`（含 AI 分析，无 Key 时如实返回 blocked）、`/api/feed/*`、`/api/knowledge/*`、`/api/assets`、`/api/search` 等。
- 页面：`/graph`（xyflow 2D 图谱）、`/inspiration`、`/knowledge`、`/feed`、`/review`、`/studio`、`/topics`、`/assets`。
- 测试：`npm test`（`tests/run-tests.ts`，47/47 通过）、`npm run test:e2e:isolated`。
- `PROJECT_STATUS.md` 已承认的缺口：**附件上传无界面、后台任务队列未接线**——本计划正好补上。

### 0.3 不可违反的原则

1. **不造假**：页面上任何数字只能来自 `pipeline_events` 或业务表的真实聚合。没有数据就显示空状态（"尚无运行记录"），不得用随机数、`setInterval` 自增或写死的演示值。回放模式必须在角落标明 `REPLAY · run #<id> · <日期>`。
2. **不套壳**：核心价值在确定性的清洗、去重、校验、结构化、关联逻辑，LLM 只是可选增强。没有 API Key 时，整条管道（除了"AI 摘要"一步）必须完整可用。
3. **原始记录不覆盖**：上传原件按 SHA256 原样封存；清洗结果另存；人工确认前不写入正式知识库。
4. **人在环中**：凡写入正式知识库、回写 `AI-Learning-Lab-` 的动作，都必须经过 `/review` 页面人工确认。
5. **零 C 盘**：所有依赖缓存、Playwright 浏览器、临时文件、导出视频都放在 E 盘（见 `GEMINI.md` 的环境变量）。

---

## 1. 目标架构

```text
               ┌──────────── 入口 ────────────┐
   文件拖拽上传 │  灵感速记(Ctrl+K)  │ 教程仓库同步 │ RSS 采集(已有)
               └───────┬──────────┴──────┬───────┘
                       ▼                 ▼
              src/lib/pipeline/runner.ts（统一阶段执行器）
   INGEST → HASH/DEDUP → EXTRACT → CLEAN → PII_GATE → STRUCTURE → LINK → SCORE → STAGE
                       │  每一步 emit() 一条事件
                       ▼
        SQLite: pipeline_runs / pipeline_events / ingest_items
                       │
          ┌────────────┼──────────────────┐
          ▼            ▼                  ▼
  /api/telemetry/stream (SSE)   /api/telemetry/runs   /review 人工确认 → 写入 knowledge_nodes / inspirations
          │                                              └→ 可选：生成 AI-Learning-Lab patch
          ▼
  /telemetry 驾驶舱（Live 实时 / Replay 回放）
          │  ?replay=<runId>&frame=<n>&export=1（确定性渲染）
          ▼
  scripts/export-video.ts（Playwright 逐帧截图 + FFmpeg）→ data/exports/*.mp4 (1080×1350@60fps)
```

### 1.1 数据库 v3 迁移（新增 3 张表，不改旧表结构）

```sql
CREATE TABLE IF NOT EXISTS pipeline_runs (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  kind TEXT NOT NULL,              -- upload | inspiration | source_sync | feed_fetch | external_import
  trigger TEXT NOT NULL DEFAULT 'manual', -- manual | schedule | api
  status TEXT NOT NULL DEFAULT 'running', -- running | succeeded | failed | partial
  started_at TEXT NOT NULL DEFAULT (datetime('now')),
  finished_at TEXT,
  summary_json TEXT NOT NULL DEFAULT '{}'  -- 结束时写入聚合：条目数/字节/拦截数等
);

CREATE TABLE IF NOT EXISTS pipeline_events (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  run_id INTEGER NOT NULL REFERENCES pipeline_runs(id) ON DELETE CASCADE,
  seq INTEGER NOT NULL,            -- run 内单调递增
  ts TEXT NOT NULL,                -- ISO 8601，毫秒精度
  stage TEXT NOT NULL,             -- INGEST|DEDUP|EXTRACT|CLEAN|PII_GATE|STRUCTURE|LINK|SCORE|STAGE|COMMIT|ERROR
  status TEXT NOT NULL,            -- start | ok | kept | dropped | blocked | warn | error
  item_ref TEXT,                   -- 例如 ingest:12 / inspiration:5 / lesson:K01-03
  source TEXT,                     -- upload | AI-Learning-Lab- | feed:<id> | ...
  bytes_in INTEGER,
  bytes_out INTEGER,
  duration_ms INTEGER,
  message TEXT NOT NULL DEFAULT '',-- 终端日志行，不得包含 PII 原文
  data_json TEXT NOT NULL DEFAULT '{}',
  UNIQUE(run_id, seq)
);
CREATE INDEX IF NOT EXISTS idx_events_run ON pipeline_events(run_id, seq);
CREATE INDEX IF NOT EXISTS idx_events_stage ON pipeline_events(stage);

CREATE TABLE IF NOT EXISTS ingest_items (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  run_id INTEGER REFERENCES pipeline_runs(id) ON DELETE SET NULL,
  origin TEXT NOT NULL,            -- upload | source_sync | inspiration | url
  original_name TEXT,
  mime TEXT,
  sha256 TEXT NOT NULL UNIQUE,     -- 去重键（内容哈希）
  raw_path TEXT NOT NULL,          -- data/files/raw/<sha256前2位>/<sha256>.<ext>（相对路径）
  cleaned_path TEXT,               -- data/files/cleaned/<sha256>.md
  raw_bytes INTEGER NOT NULL,
  cleaned_bytes INTEGER,
  pii_findings_json TEXT NOT NULL DEFAULT '[]', -- 只存类型和位置，不存原文
  structured_json TEXT NOT NULL DEFAULT '{}',   -- frontmatter + 抽取出的概念/标签
  suggested_links_json TEXT NOT NULL DEFAULT '[]',
  score_json TEXT NOT NULL DEFAULT '{}',
  state TEXT NOT NULL DEFAULT 'staged', -- staged | approved | rejected | committed | blocked
  committed_ref TEXT,              -- knowledge:<id> / inspiration:<id>
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);
```

另外给 `knowledge_nodes` 补一个可追溯字段：通过新表或 `ALTER TABLE knowledge_nodes ADD COLUMN source_ref TEXT`（例如 `AI-Learning-Lab-:K01-03@<git sha>`）。迁移必须幂等，且在 `src/db/index.ts` 中把 `SCHEMA_VERSION` 升为 3。

---

## 2. 分阶段执行计划

> 每个阶段 = 一个可独立验收的切片。**上一阶段的验收门全部通过后才能进入下一阶段**。每阶段结束提交一次 commit（Conventional Commits，中文描述），并更新 `docs/plan/PROGRESS.md`。

### 阶段 0：基线与分支（约 0.5 小时）

- [ ] 0.1 从 `main` 新建分支 `feat/live-pipeline`。
- [ ] 0.1b 品牌更名：`src/app/layout.tsx` 标题改为 `AI Knowledge Cockpit`，`app-shell.tsx` 中的显示名同步修改；不改动任何业务逻辑。
- [ ] 0.2 按 `GEMINI.md` 设置 E 盘缓存环境变量后执行 `npm ci`。
- [ ] 0.3 跑基线：`npx tsc --noEmit`、`npm test`、`npm run build`，把结果（通过数、耗时）写进 `PROGRESS.md` 的"基线"一节。
- [ ] 0.4 用 `AI_LAB_DATA_DIR=E:\Projects\ai-knowledge-cockpit\data-dev` 跑 `npm run db:migrate && npm run db:seed`，确认开发库与正式库隔离。

**验收门**：基线三项命令结果已记录；如基线本身失败，**停止并报告**，不得在失败基线上继续开发。

### 阶段 1：事件总线（约 3 小时）

- [ ] 1.1 `src/db/schema.ts`：新增 `MIGRATION_V3_SQL`（第 1.1 节三张表 + `source_ref` 列），`SCHEMA_VERSION = 3`；`src/db/index.ts` 增加 `if (current < 3)` 分支。
- [ ] 1.2 `src/lib/telemetry/types.ts`：定义 `Stage`、`EventStatus`、`PipelineEvent`、`RunSummary` 类型（与表字段一一对应）。
- [ ] 1.3 `src/lib/telemetry/emit.ts`：
  - `startRun(kind, trigger) → runId`
  - `emit(runId, { stage, status, itemRef?, source?, bytesIn?, bytesOut?, durationMs?, message, data? })`：同步写库 + 推送到进程内 `EventEmitter`（单例，挂在 `globalThis` 防止 Next dev 热更新重复实例化）。
  - `finishRun(runId, status)`：从事件聚合出 `summary_json`。
  - `message` 写入前过一遍 `redact()`（复用阶段 2 的 PII 规则），保证日志里不出现原文敏感信息。
- [ ] 1.4 `src/app/api/telemetry/stream/route.ts`：SSE，`runtime = "nodejs"`、`dynamic = "force-dynamic"`；支持 `?since=<eventId>` 断线续传；每 15 秒发心跳注释行；客户端断开时移除监听。
- [ ] 1.5 `src/app/api/telemetry/runs/route.ts`：`GET` 列表（分页）、`GET ?id=` 返回 run + 全部事件（回放用）、`GET ?stats=1` 返回全局聚合（总节点/边/字节节省/拦截数/验证率等，全部 SQL 实时计算）。
- [ ] 1.6 测试：在 `tests/` 中新增用例——迁移从 v2 升 v3 不丢数据；`emit` 的 `seq` 单调；`finishRun` 聚合正确；SSE 能收到新事件。

**验收门**：`npx tsc --noEmit` / `npm test`（原 47 条 + 新增全部通过）/ `npm run build` 全绿；用 `curl -N http://localhost:3000/api/telemetry/stream` 能看到手动触发的事件。

### 阶段 2：三条真实管道接入事件流（约 1 天）

公共部分：`src/lib/pipeline/`

- [ ] 2.1 `runner.ts`：按 `INGEST → DEDUP → EXTRACT → CLEAN → PII_GATE → STRUCTURE → LINK → SCORE → STAGE` 顺序执行，每个阶段是一个纯函数 `(ctx) => ctx`，执行前后自动 `emit(start/ok/...)` 并记录 `duration_ms`、`bytes_in/out`；任一阶段抛错则 `emit(ERROR)`，该条目标记失败，**不影响同批其他条目**。
- [ ] 2.2 `extract.ts`：支持 `.md / .txt / .html / .json`（第一版），HTML 去标签保留结构；`.pdf / .docx` 先**明确返回 `unsupported` 事件**（阶段 6 再加），不得假装解析成功。
- [ ] 2.3 `clean.ts`：统一换行、去 BOM、去零宽字符、去重复空行、剥离 URL 追踪参数（`utm_*`、`spm`、`fbclid` 等）、去页眉页脚式重复行。输出 `bytes_out`。
- [ ] 2.4 `pii.ts`：规则扫描——API Key 形态（`sk-`、`ghp_`、`AKIA` 等）、私钥头、中国大陆手机号、身份证号、邮箱、本机绝对路径（`C:\Users\...`）。命中时：日志只记"类型 + 行号"；`severity=high`（密钥/私钥/身份证）直接 `blocked`，其余 `warn` 并在复核页高亮。
- [ ] 2.5 `structure.ts`：生成标准 frontmatter（`title / source / origin / tags / confidence: unverified / sha256 / ingested_at`），抽取一级/二级标题作为候选概念。
- [ ] 2.6 `link.ts`：用已有 trigram FTS 在 `knowledge_nodes` 中检索候选关联（Top 5，带匹配分），写入 `suggested_links_json`。只"建议"，不自动建关系。
- [ ] 2.7 `score.ts`：确定性打分（与 `AI-Creator-Intelligence` 的 6 维思路对齐，但这里用可解释规则）：信息密度、可关联度、新颖度（与已有内容 FTS 重合度反比）、可验证性（有无来源 URL/实验数据）、完整度、教学价值（是否命中零基础知识点）。每维给出分数和理由。

三条管道：

- [ ] 2.8 **文件上传**：`POST /api/ingest`（`multipart/form-data`，单文件上限 20MB，扩展名白名单）→ 原件写入 `data/files/raw/`（按 SHA256 命名，重复则 `DEDUP:dropped` 并返回已有条目）→ 跑 runner → `ingest_items.state = staged`。
- [ ] 2.9 **灵感提交**：在现有 `/api/inspirations` 的 `create` 路径中包一层 run：`INGEST → DEDUP（规范化文本 SHA1）→ CLEAN → PII_GATE → LINK → SCORE`，保留原有字段与行为，原有测试必须仍然通过。
- [ ] 2.10 **教程仓库同步**：`src/lib/sources/ai-learning-lab.ts` + `POST /api/sources/sync`：
  - 源路径来自环境变量 `AI_LEARNING_LAB_DIR`（默认不设置时该功能显示"未配置"）。
  - 读取 `KNOWLEDGE_MAP.json`（模块→课程→知识点、`prereq`、`status`）、`EXPERIMENT_REGISTRY.json`（实验与 `VERIFIED/UNTESTED`、`key_findings`）、`textbooks/*.md`。
  - 以文件内容 SHA256 做增量：未变化的文件 `DEDUP:dropped`（这是真实"清洗拦截"画面的来源）。
  - 映射规则：知识点 → `knowledge_nodes`（`slug = K01-03`，`source_ref` 记录来源与 git commit），`prereq` → `knowledge_relations`；`status` 映射到 `confidence`（`VERIFIED/PUBLISHED → verified`，其余 `unverified`）。
  - 教程仓库数据视为"已审核源"，可直接 `COMMIT`，但同样全程 emit 事件。
  - **绝不写入 `AI-Learning-Lab-` 目录**。
- [ ] 2.11 **RSS 采集（已有）**：在 `src/lib/feeds/service.ts` 抓取流程中埋点（每个源 `INGEST`，hash 重复 `DEDUP:dropped`，入库 `COMMIT`）。只加埋点，不改逻辑。
- [ ] 2.11b **选题与创作（已有）**：在 `topic/service.ts`、`content/service.ts` 的创建与状态变更处写事件（`stage=TOPIC / CONTENT`），对应 `FLOW.md` F6。只加埋点，不改逻辑。
- [ ] 2.12 测试：每条管道至少 1 个端到端用例（隔离数据目录）；PII 规则单测（正例 + 反例）；重复上传同一文件第二次必须 `dropped`。

**验收门**：三项命令全绿；实际同步一次 `E:\Projects\AI-Learning-Lab-`，在 `PROGRESS.md` 记录真实数字（节点数、关系数、拦截数、耗时）；上传一个含假密钥的测试文件确认被 `blocked` 且日志里没有密钥原文。

### 阶段 3：`/telemetry` 驾驶舱（约 1.5 天）

视觉规范：**严格按 `docs/FLOW.md` 第 4 节（事件→视觉映射）和第 5 节（设计令牌、画布网格、3D 空间结构、动效时长）实现**。表外不允许出现任何"自己动"的元素。概要如下：

- 浅暖灰白底（例：`#F4F3EF`）、白色圆角卡片、极细描边、等宽字体（`JetBrains Mono` 或系统 `ui-monospace`）、低饱和弥散光晕区分模块（红/粉/紫/靛/蓝/深蓝/绿）。
- 固定设计画布 **1080×1350（4:5）**，按容器等比缩放；同时适配普通桌面宽屏布局。

布局（自上而下）：

- [ ] 3.1 **顶栏**：`AI CREATOR LAB · LIVE PIPELINE`｜全局统计（节点数 / 关系数 / 已清洗字节 / 拦截数 / 验证率）｜状态徽章 `● LIVE` 或 `● REPLAY run #id`。
- [ ] 3.2 **3D 知识拓扑（主视觉）**：`src/components/telemetry/topology-canvas.tsx`，**Canvas 2D 手写透视投影**（不引入 three.js，控制体积）：
  - 节点来自 `knowledge_nodes`（按 `domain` / 模块聚成 6–8 个球面簇，簇中心为模块，`confidence=verified` 节点更亮）；边来自 `knowledge_relations`。
  - 相机绕 Y 轴缓慢公转 + 轻微俯仰；右上角 HUD 显示真实相机参数 `CAM az/el/fov` 与 `nodes · edges · packets`；右下角 XYZ 轴指示器。
  - 每条事件 = 一个"数据包"：从外圈入口沿边飞向目标簇；`kept` 绿色、`dropped` 灰色淡出、`blocked` 红色闪烁停在 PII 闸门处。新 `COMMIT` 的节点有"长出"动画。
  - 下方图例 + 按来源占比的彩色进度条。
- [ ] 3.3 **2×4 Bento 卡片**（每张只绑定一类真实聚合）：
  1. `01 INGEST` 今日接入条数 / 来源分布
  2. `02 DEDUP` 指纹拦截数与拦截率
  3. `03 CLEAN` `raw → cleaned` 字节与压缩率（滚动计数器）
  4. `04 PII GATE` 拦截/警告次数（按类型，不显示原文）
  5. `05 KNOWLEDGE MAP` 56 个知识点状态矩阵（`NOT_STARTED/DRAFTED/PUBLISHED…` 着色方格，对应原视频的紫色方阵）
  6. `06 EXPERIMENTS` 实验 `VERIFIED/UNTESTED` 数 + 最近一次实验关键指标（如 EXP-01 损失 6355.05 → 14.7361）
  7. `07 GRAPH` 迷你子图 + nodes/edges 实时计数
  8. `08 LOOP` 按时间的 kept / dropped 累计折线
- [ ] 3.4 **底部终端**：`zsh · ~/ai-knowledge-cockpit` 风格，逐行滚动 `pipeline_events.message`（绿色 kept、红色 blocked、灰色 dropped）；右侧全局面板（运行编号、阶段进度、事件/秒）。
- [ ] 3.5 **Live 模式**：订阅 SSE；断线自动重连并用 `since` 补齐。
- [ ] 3.6 **Replay 模式**：`/telemetry?replay=<runId>&speed=<n>`，从 `/api/telemetry/runs?id=` 拉取事件，按原始时间戳压缩到目标时长（默认 15 秒）播放。
- [ ] 3.7 **确定性渲染（为视频导出准备，关键）**：所有动画写成 `renderFrame(state(frame))` 的纯函数，`state(frame)` 只依赖"事件列表 + 帧号 + 固定随机种子（seeded PRNG）"。URL 带 `&frame=<n>&export=1` 时停止自走时钟，只渲染第 n 帧，并在 `window.__FRAME_READY__ = true` 时通知导出脚本。
- [ ] 3.8 空状态：数据库没有任何 run 时，显示"尚无运行记录，去上传一个文件或同步教程仓库"，**不得显示假动画**。
- [ ] 3.9 侧边栏 `app-shell.tsx` 增加入口；遵守现有 Tailwind 配置。

**验收门**：三项命令全绿；Live 模式下上传一个文件能在 3 秒内看到数据包飞入 + 卡片数字变化 + 终端日志；同一个 `replay + frame` URL 连续两次截图像素一致（写个小脚本比对哈希）；60fps 下 Chrome Performance 面板无持续长任务（> 50ms）。

### 阶段 4：上传台、灵感速记与复核（约 1 天）

- [ ] 4.1 `/ingest` 页面：拖拽/点击上传、多文件队列、每个文件实时显示自己所处阶段（订阅 SSE 过滤 `item_ref`）。
- [ ] 4.2 全局灵感速记：`Ctrl+K`（与现有 `global-search.tsx` 协调，可用 `Ctrl+Shift+K` 或在搜索面板里加"记一条灵感"）——一句话 + 可选链接，提交走 2.9 的管道，提交后 toast 显示"去重/建议关联到 K01-03 / 评分 72"。
- [ ] 4.3 `/review` 扩展：新增"待入库"标签页，展示 `ingest_items.state = staged`：左右对比"原文 vs 清洗后"、PII 高亮、建议关联（可勾选）、评分与理由；操作：批准入库 / 拒绝 / 编辑后入库。批准时 `emit(COMMIT)` 并写入 `knowledge_nodes` 或 `inspirations`，勾选的关联写入 `knowledge_relations`。
- [ ] 4.4 回写教程仓库（可选按钮）：把已批准条目导出为 `data/exports/patches/<date>-<slug>.md` + 一份说明文件，**由用户自己**复制进 `AI-Learning-Lab-` 并提交。不调用 git，不写对方目录。
- [ ] 4.5 测试：复核批准/拒绝的端到端用例；被 `blocked` 的条目不能批准（接口层拦截）。

**验收门**：三项命令全绿；完整走一遍"上传 → 复核批准 → 知识图谱出现新节点 → /telemetry 回放能看到这次运行"，截图存入 `docs/screenshots/live-pipeline/`。

### 阶段 5：60fps 视频导出（约 0.5–1 天）

- [ ] 5.1 `devDependencies` 增加 `playwright`（只装 Chromium：`npx playwright install chromium`，且 `PLAYWRIGHT_BROWSERS_PATH` 必须指向 E 盘）。
- [ ] 5.2 `scripts/export-video.ts`：`npm run export:video -- --run <id> --seconds 15 --fps 60 --out data/exports/run-<id>.mp4`
  - 启动/复用本地 `next start`；Playwright 打开 `/telemetry?replay=<id>&export=1&frame=0`，视口 1080×1350，`deviceScaleFactor=1`。
  - 逐帧：设置 frame → 等待 `__FRAME_READY__` → 截 PNG 到 `data/exports/frames/<id>/`。
  - 调用 FFmpeg（路径来自环境变量 `FFMPEG_PATH`，未设置则从 PATH 查找）：`-framerate 60 -i %05d.png -c:v libx264 -pix_fmt yuv420p -crf 18 -movflags +faststart`。
  - 完成后清理帧目录（`--keep-frames` 可保留）；输出文件大小与时长（用 ffprobe 读取）写入日志。
- [ ] 5.3 视频右下角水印可配置（默认 `@kiYuanly`），左上角固定显示 `REPLAY · run #<id> · <日期>`（真实性声明）。
- [ ] 5.4 `package.json` 增加 `"export:video"` 脚本。

**验收门**：对阶段 2 的真实同步 run 导出一条视频，`ffprobe` 显示 `1080x1350`、`60 fps`、时长 15±0.2 秒；把路径与 ffprobe 结果写入 `PROGRESS.md`。

### 阶段 6：可选扩展（每项独立，按用户指示再做）

- [ ] 6.1 PDF/DOCX 解析（如 `unpdf`、`mammoth`），图片 OCR 走已有 `src/lib/ai/provider.ts`（无 Key 时如实 blocked）。
- [ ] 6.2 `AI-Creator-Intelligence` 接入：在其 Python 脚本里追加写 `telemetry.jsonl`，本仓库提供 `POST /api/telemetry/import` 导入为 `external_import` run。
- [ ] 6.3 `AI-Illustrated-Book` 的 `verify.py` 结果导入（SVG 数量、SHA256 校验通过率作为卡片）。
- [ ] 6.4 Notion 灵感双向同步（拉取"待清洗"灵感，写回归属章节与评分）。
- [ ] 6.5 GitHub Issue Form 移动端灵感入口（`inspiration` 标签 → 拉取 → 关闭 Issue）。

---

## 3. 目录与文件清单（新增/修改）

```text
src/db/schema.ts                         修改：MIGRATION_V3_SQL，SCHEMA_VERSION=3
src/db/index.ts                          修改：v3 迁移分支
src/lib/telemetry/{types,emit,bus}.ts    新增
src/lib/pipeline/{runner,extract,clean,pii,structure,link,score}.ts  新增
src/lib/sources/ai-learning-lab.ts       新增
src/lib/feeds/service.ts                 修改：仅加埋点
src/lib/inspiration/service.ts           修改：create 包 run（保持兼容）
src/app/api/telemetry/stream/route.ts    新增（SSE）
src/app/api/telemetry/runs/route.ts      新增
src/app/api/ingest/route.ts              新增
src/app/api/sources/sync/route.ts        新增
src/app/telemetry/{page,telemetry-client}.tsx  新增
src/components/telemetry/*.tsx           新增（topology-canvas, bento-cards, terminal, hud）
src/app/ingest/{page,ingest-client}.tsx  新增
src/app/review/review-client.tsx         修改：待入库标签页
src/components/layout/app-shell.tsx      修改：导航入口
scripts/export-video.ts                  新增
tests/*                                  新增用例
docs/plan/PROGRESS.md                    每阶段更新
PROJECT_STATUS.md                        阶段 4、5 结束后如实更新
```

## 4. 风险与对策

| 风险 | 对策 |
| --- | --- |
| Next dev 热更新导致 EventEmitter 多实例、SSE 收不到事件 | 单例挂 `globalThis.__aiLabBus`；SSE 路由强制 `runtime="nodejs"` |
| better-sqlite3 同步写库阻塞 | 事件写入用预编译语句 + 单事务批量；单条事件 < 1ms |
| Canvas 节点多时掉帧 | 节点 > 800 时降级为点精灵 + 关闭非关键光晕；离屏缓存静态层 |
| 视频帧不确定（时间/随机数） | 禁用 `Date.now()` 与 `Math.random()` 进入渲染路径，统一用帧号 + seeded PRNG |
| 误把敏感内容写进日志/视频 | `message` 统一过 `redact()`；PII 高危直接 blocked；视频只渲染 message |
| 依赖/浏览器缓存写到 C 盘 | 严格按 `GEMINI.md` 设置 `npm_config_cache`、`PLAYWRIGHT_BROWSERS_PATH`、`TEMP/TMP` |

## 5. 完成定义（Definition of Done）

1. 阶段 0–5 全部验收门通过，`PROGRESS.md` 中每个阶段都有真实命令输出摘要；`docs/FLOW.md` 第 8 节反套壳清单逐条打勾。
2. 用真实的 `AI-Learning-Lab-` 同步 + 至少 3 个真实上传文件 + 至少 5 条灵感跑出数据，`/telemetry` 实时与回放都正常。
3. 导出的 MP4 每个数字都能在数据库对应 run 中查到。
4. 原有 47 条测试 + 新增测试全部通过，`npm run build` 通过。
5. 分支 `feat/live-pipeline` 上按阶段提交，**未推送**，等待用户审核后决定是否合并/推送。
