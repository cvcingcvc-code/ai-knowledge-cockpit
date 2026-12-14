# Live Pipeline 执行进度

> 由执行者（Gemini）在每个阶段结束时更新。只记录真实运行结果，不写预估或计划中的数字。

## 基线（阶段 0 填写）

| 命令 | 结果 | 耗时 | 备注 |
| --- | --- | --- | --- |
| `npx tsc --noEmit` | ✓ 通过 | 10.3s | `better-sqlite3` 经用户批准升级至 13.2.0 适配 Node 24 |
| `npm test` | ✓ 通过 | 1.4s | 103 passed, 0 failed（隔离临时库） |
| `npm run build` | ✓ 通过 | 44.2s | Next.js 15 生产构建成功 |

## 阶段状态

| 阶段 | 标题 | 状态 | 提交 | 完成日期 |
| --- | --- | --- | --- | --- |
| 0 | 基线与分支 | 已完成 | `4ac7ff6` | 2026-12-12 |
| 1 | 事件总线 | 已完成 | `a729ac3` | 2026-12-12 |
| 2 | 三条真实管道接入事件流 | 已完成 | `02e29b2` | 2026-12-12 |
| 3 | `/telemetry` 驾驶舱 | 已完成 | `8d51910` | 2026-12-12 |
| 4 | 上传台、灵感速记与复核 | 已完成 | `7eca89d` | 2026-12-12 |
| 5 | 60fps 视频导出 | 已完成 | 待写入 | 2026-12-12 |
| 6 | 可选扩展 | 等待用户指示 | | |

## 阶段记录

### 阶段 0：基线与分支（2026-12-12）
- 切出 `feat/live-pipeline` 分支，完成品牌显示名更新（`AI Knowledge Cockpit`）。
- 经用户批准将 `better-sqlite3` 从 `11.10.0` 升级至 `13.2.0` 以匹配本机 Node `v24.15.0` 预编译二进制包。
- 基线验收全绿：`tsc` (10.3s) / `test` 103/103 (1.4s) / `build` (44.2s)。
- 隔离开发库 `data-dev` 迁移与种子初始化成功：14 sources、12 nodes、11 relations。

### 阶段 1：事件总线（2026-12-12）
- 完成 SQLite `v2 → v3` 幂等迁移（`pipeline_runs`、`pipeline_events`、`ingest_items` 及 `knowledge_nodes.source_ref`）。
- 完成 `src/lib/pipeline/pii.ts`、`src/lib/telemetry/{types,bus,emit}.ts`，实现 `globalThis` 单例事件总线与日志自动 PII 脱敏。
- 完成 `/api/telemetry/stream`（SSE + `?since=` 断线续传 + 15s 心跳）与 `/api/telemetry/runs`（分页列表 / 回放详情 / `?stats=1` SQL 实时聚合）。
- 验收全绿：`tsc` ✓ / `test` 117/117 ✓ / `build` ✓ / `data-dev` v2→v3 迁移 ✓。

### 阶段 2：三条真实管道接入事件流（2026-12-12）
- 完成确定性管道 `src/lib/pipeline/{extract,clean,structure,link,score,runner}.ts` 与 `/api/ingest`（原件 SHA256 封存、查重、噪音清洗、PII 高危拦截、结构化、FTS 关联建议、6 维可解释评分、复核批准/拒绝/补丁导出）。
- 完成 `src/lib/sources/ai-learning-lab.ts` 与 `/api/sources/sync` 只读同步器；完成灵感管道、RSS/选题/创作事件埋点。
- 真实同步 `E:\Projects\AI-Learning-Lab-`（`85a489e`）实测：
  - 第 1 次同步：新增 56 知识点、59 关系、清洗 4 篇教材，0 errors，耗时 513ms；
  - 第 2 次同步：56/56 全部增量指纹拦截（`nodesDropped=56`），0 errors，耗时 197ms；
  - `AI-Learning-Lab-` `git status` 为空，零改动。
- 验收全绿：`tsc` ✓ / `test` 130/130 ✓ / `build` ✓。

### 阶段 3：`/telemetry` 驾驶舱（2026-12-12）
- 完成确定性帧渲染引擎 `src/lib/telemetry/deterministic.ts`（seeded PRNG，无 `Math.random()` / `Date.now()`）。
- 完成 `/api/telemetry/snapshot` 与 `/telemetry` 科幻驾驶舱：浅暖灰白实验室风格、Canvas 2D 3D 球面簇知识拓扑 + 九道同心闸门环 + 旋转 XYZ Gizmo、2×4 Bento 遥测卡片（含 56 格知识矩阵与真实实验指标）、`zsh` 实时终端。
- 支持 Live SSE 订阅、历史 run 回放、以及 `?replay=<id>&export=1&frame=<n>` 确定性导出模式与空状态诚实提示。
- 验收全绿：`tsc` ✓ / `test` 132/132 ✓ / `build` ✓（`/telemetry` 仅 11 kB）。

### 阶段 4：上传台、灵感速记与复核（2026-12-12）
- 完成 `/ingest` 文件接入与清洗台（拖拽/选择上传、批次结果反馈、按状态筛选列表）。
- 完成全局 `Ctrl+Shift+K` 10 秒灵感速记弹窗 `QuickSparkModal` 并接入 `AppShell`。
- 完成 `/review` 页面的「待入库复核（人在环中）」工作区：原文 vs 清洗稿双栏对比、PII 类型与行号高亮、6 维评分展示、勾选知识点建边批准入库、`blocked` 项禁用批准、导出教程补丁至 `data/exports/patches/`。
- 验收全绿：`tsc` ✓ / `test` 132/132 ✓ / `build` ✓。

### 阶段 5：60fps 视频导出（2026-12-12）
- 完成确定性逐帧视频导出脚本 `scripts/export-video.ts` 与 `npm run export:video`（支持自动复用本机 Chrome/Edge，零 C 盘写入，含同帧 SHA256 像素确定性校验与 `ffprobe` 自动核验）。
- 修复 `knowledge_relations` 列名（`kind AS relation_type`）、`export=1` 下 `AppShell` 树结构稳定性及 `renderTick` 同帧重绘机制。
- 对真实 `AI-Learning-Lab-` 同步产生的 `run #1`（173 条真实事件、56 知识点、59 关系）成功导出 15 秒竖屏视频：
  - 输出路径：`E:\Projects\ai-knowledge-cockpit\data-dev\exports\run-1.mp4`
  - 像素确定性校验：`frame 120 sha256=7480e4393c96`（两次截图 100% 一致）
  - `ffprobe` 实测：`1080×1350` · `60/1 fps` · `duration=15.00s` · `4.50 MB`（H.264 High / yuv420p / crf 18）
  - 抽帧验证图：`docs/screenshots/live-pipeline/telemetry-run-1-mid.png`
- 验收全绿：`tsc` ✓ / `test` 132/132 ✓ / `build` ✓ / `export:video` ✓。
