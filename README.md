# AI Knowledge Cockpit

**真实数据流驱动的科幻知识驾驶舱：AI 教程同步、文件清洗、灵感入库、3D 知识图谱实时可视化与 60fps 竖屏视频导出。**

> 本项目由 [`ai-creator-lab`](https://github.com/cvcingcvc-code/ai-creator-lab)（v1.0.0 封版，47/47 端到端测试通过）携带完整提交历史演进而来。全部数据持久化在本机 SQLite 中，不依赖外部数据库服务、无需 API Key 即可跑通核心清洗与可视化全链路。

---

## 一、核心定位与三条铁律（拒绝套壳）

市面上很多"炫酷数据大屏"本质是写死随机数的假动画，而很多"AI 知识库"本质是把文档丢给大模型做一次性摘要。**AI Knowledge Cockpit** 用三条铁律彻底杜绝套壳：

| 铁律 | 工程约束 | 禁止行为 |
| :--- | :--- | :--- |
| **1. 真数据** | 驾驶舱上每一个跳动的数字、每一颗飞行的数据包，都严格对应 SQLite `pipeline_events` 表中的一条真实事件记录 | 禁止 `Math.random()` 伪造粒子、禁止 `setInterval` 自增假计数器、禁止空库播放假演示动画 |
| **2. 真处理** | 指纹去重（SHA256/SHA1）、噪音清洗、PII 隐私闸门、结构化抽取、FTS 关联建议、6 维可解释评分全部为确定性代码，断网/无 API Key 仍可完整运行 | 禁止把"调一次 LLM 总结"冒充为数据清洗管道 |
| **3. 真闭环** | 「输入 → 清洗 → 人工复核 → 知识图谱 → 选题创作 → 发布复盘」每一步保留不可覆盖的原始记录，写入正式知识库必须经过人工确认（Human-in-the-loop） | 禁止未经复核自动污染正式知识库、禁止直接改写外部教程源仓库 |

---

## 二、全景业务流程

完整业务流程、状态机、事件→视觉映射契约与科幻视觉规范详见 **[`docs/FLOW.md`](docs/FLOW.md)**。

```text
[① 四路真实输入]
  ├─ AI-Learning-Lab- 教程仓库只读同步（56 知识点 / 实验指标 / 教材 Markdown）
  ├─ 文件上传台 (/ingest 拖拽或直接拖入驾驶舱：.md / .txt / .html / .json)
  ├─ 全局灵感速记 (Ctrl+Shift+K：一句话 + 链接，10 秒入库)
  └─ RSS 情报采集 (14 个公开 AI 源自动抓取)
          │
          ▼
[② 九段式确定性清洗管道 (src/lib/pipeline/runner.ts)]
  INGEST → DEDUP → EXTRACT → CLEAN → PII_GATE → STRUCTURE → LINK → SCORE → STAGE
          │  每走一步实时写入 pipeline_events 并通过 SSE 推送
          ├───────────────────────────────────────────┐
          ▼                                           ▼
[③ 人工复核台 (/review)]                     [④ 科幻驾驶舱 (/telemetry)]
  原文 vs 清洗稿双栏对比 · PII 高亮             浅色实验室飞船驾驶舱风格 (1080×1350 4:5)
  勾选知识点关联 · 批准入库 / 导出教程补丁        ├─ 3D 球面簇知识拓扑 + 九道同心闸门环 + 飞行数据包
          │                                   ├─ 2×4 Bento 实时遥测卡片（去重/压缩率/PII/56格矩阵）
          ▼                                   ├─ zsh 风格实时滚动终端日志 + 相机 HUD
[⑤ 知识资产与内容产出]                         └─ Live 实时模式 / Replay 确定性回放 / 60fps MP4 导出
  knowledge_nodes / knowledge_relations
  → /topics 选题池 → /studio 创作 → 复盘回填
```

---

## 三、关键文档导航

| 文档 | 说明 |
| :--- | :--- |
| **[`GEMINI.md`](GEMINI.md)** | Agent 执行协议（启动必读顺序、阶段验收门、红线、零 C 盘环境变量） |
| **[`docs/FLOW.md`](docs/FLOW.md)** | **完整业务流程（F1–F8）+ 事件→视觉映射表 + 科幻驾驶舱视觉规范** |
| **[`docs/plan/LIVE_PIPELINE_PLAN.md`](docs/plan/LIVE_PIPELINE_PLAN.md)** | 分阶段工程实施计划（阶段 0–5 必做 + 阶段 6 可选扩展） |
| **[`docs/plan/PROGRESS.md`](docs/plan/PROGRESS.md)** | 阶段执行进度与真实测试/构建记录表 |
| [`ARCHITECTURE.md`](ARCHITECTURE.md) / [`DATA_SCHEMA.md`](DATA_SCHEMA.md) | 继承自底座仓库的架构与 v2 数据表说明 |
| [`PROJECT_STATUS.md`](PROJECT_STATUS.md) | 当前已验证能力与待完成项诚实台账 |
| [`docs/LEGACY_README_ai-creator-lab.md`](docs/LEGACY_README_ai-creator-lab.md) | 迁移前 `ai-creator-lab` v1.0.0 原始说明归档 |

---

## 四、快速开始（Windows · 零 C 盘缓存）

```powershell
# 1. 将缓存重定向到非 C 盘（推荐 E 盘）
$env:npm_config_cache         = "E:\Projects\.cache\npm"
$env:PLAYWRIGHT_BROWSERS_PATH = "E:\Projects\.cache\ms-playwright"
$env:TEMP                     = "E:\Projects\.cache\tmp"
$env:TMP                      = "E:\Projects\.cache\tmp"
$env:AI_LEARNING_LAB_DIR      = "E:\Projects\AI-Learning-Lab-"

# 2. 安装依赖并初始化数据库
npm ci
npm run db:migrate
npm run db:seed

# 3. 运行测试与本地开发服务
npm test
npm run dev
```

启动后访问 `http://localhost:3000`（驾驶舱完成后主入口为 `http://localhost:3000/telemetry`）。

---

## 五、如何让 Gemini 自动按计划开发

在 Antigravity 或 Gemini CLI 中将工作区设为 `E:\Projects\ai-knowledge-cockpit`，发送：

> 请按顺序阅读 `GEMINI.md`、`docs/FLOW.md`、`docs/plan/LIVE_PIPELINE_PLAN.md` 和 `docs/plan/PROGRESS.md`，从阶段 0 开始逐阶段实现并验收。
