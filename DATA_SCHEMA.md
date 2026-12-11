# 数据结构说明 (DATA_SCHEMA)

本文档描述 AI Creator Lab 的 SQLite 数据库结构。所有字段定义**直接从实际数据库中读取**（`PRAGMA table_info`），不是设计稿。

- 数据库引擎：SQLite 3（`better-sqlite3` 同步驱动）
- 数据库文件：`data/ai-creator-lab.db`
- 日志模式：WAL（Write-Ahead Logging）
- 当前 schema 版本：`PRAGMA user_version = 2`
- 表总数：**42**（17 张业务表 + 5 张 FTS5 虚表 + 20 张 FTS 内部表）

---

## 一、版本化迁移机制

本项目不使用 ORM，schema 由原始 SQL 管理，通过 `PRAGMA user_version` 追踪版本。

```
user_version = 0  → 全新库，执行完整 SCHEMA_SQL，置为 2
user_version < 2  → 执行 MIGRATION_V2_SQL（重建 FTS 表），再执行 SCHEMA_SQL，置为 2，最后 rebuildFts()
user_version = 2  → 已是最新，跳过
```

**为什么需要 v2 迁移**：v1 的 FTS5 使用默认 `unicode61` 分词器，它把整句中文当作**单个 token**，导致中文子串检索完全失效（实测查询「量化」命中 0）。v2 将全部 FTS 表改为 `tokenize='trigram'`，这是 SQLite 内置分词器中唯一支持中文子串匹配的方案。

迁移实现见 `src/db/schema.ts` 的 `MIGRATION_V2_SQL` 与 `src/db/index.ts` 的版本判断逻辑。

---

## 二、业务表（17 张）

### 1. `feed_sources` — 资讯订阅源

| 字段 | 类型 | 约束 | 说明 |
|---|---|---|---|
| `id` | INTEGER | PK AUTOINCREMENT | |
| `name` | TEXT | NOT NULL | 源名称。**seed 按 name 匹配做 upsert**（见下方说明） |
| `url` | TEXT | NOT NULL **UNIQUE** | Feed 地址 |
| `kind` | TEXT | NOT NULL, 默认 `'rss'` | `rss` / `api` / `docs` / `manual` |
| `category` | TEXT | NOT NULL, 默认 `'general'` | 分类标签 |
| `enabled` | INTEGER | NOT NULL, 默认 `1` | 是否参与抓取 |
| `last_fetched_at` | TEXT | | 最近抓取时间 |
| `last_status` | TEXT | | 最近抓取状态 |
| `last_error` | TEXT | | 最近一次错误（真实错误信息，不吞异常） |
| `created_at` | TEXT | NOT NULL, 默认 `datetime('now')` | |

> **关于唯一索引与 seed 的重要说明**：唯一索引建在 `url` 上，但 seed 脚本按 `name` 匹配更新。原因是上游 feed 地址会变（真实案例：PyTorch 从 `/feed.xml` 迁移到 `/blog/feed/`，旧地址返回 404）。若按 `url` 做 `INSERT OR IGNORE`，重跑 seed 会保留失效地址并插入一条重复源，导致同一来源出现两行。按 `name` 匹配则能修复地址而不影响用户自建的源。

### 2. `feed_items` — 采集到的原始情报条目

| 字段 | 类型 | 说明 |
|---|---|---|
| `id` | INTEGER PK | |
| `source_id` | INTEGER | 关联 `feed_sources.id` |
| `title` | TEXT | 原始标题 |
| `url` | TEXT | **原始链接，必须保留** |
| `summary` | TEXT | 原始摘要 |
| `content` | TEXT | 原始正文（若 feed 提供） |
| `author` | TEXT | |
| `category` | TEXT | |
| `published_at` | TEXT | 原文发布时间 |
| `fetched_at` | TEXT | 我方采集时间（与发布时间严格区分） |
| `hash` | TEXT | 去重指纹（基于规范化 URL + 标题） |
| `is_starred` | INTEGER | 收藏标记 |
| `is_read` | INTEGER | 已读标记 |
| `converted_node_id` | INTEGER | 已转为知识卡片时指向 `knowledge_nodes.id` |
| `created_at` | TEXT | |

### 3. `knowledge_nodes` — 知识百科卡片

每个知识点严格对应需求中的 10 项内容：

| 字段 | 类型 | 说明 | 对应需求项 |
|---|---|---|---|
| `id` | INTEGER PK | | |
| `slug` | TEXT NOT NULL | URL 友好唯一标识 | |
| `title` | TEXT NOT NULL | 标题 | |
| `domain` | TEXT NOT NULL, 默认 `'general'` | 17 个领域之一 | |
| `level` | INTEGER NOT NULL, 默认 `1` | 难度层级 1–5 | |
| `one_liner` | TEXT, 默认 `''` | 一句话解释 | ① |
| `analogy` | TEXT, 默认 `''` | 零基础类比 | ② |
| `principle` | TEXT, 默认 `''` | 技术原理 | ③ |
| `use_cases` | TEXT, 默认 `''` | 应用场景 | ④ |
| `experiment` | TEXT, 默认 `''` | 可执行实验 | ⑤ |
| `pitfalls` | TEXT, 默认 `''` | 常见误区 | ⑥ |
| `references_json` | TEXT NOT NULL, 默认 `'[]'` | 参考资料数组（JSON） | ⑧ |
| `status` | TEXT NOT NULL, 默认 `'todo'` | 学习状态：`todo` / `learning` / `done` / `review` | ⑨ |
| `confidence` | TEXT NOT NULL, 默认 `'unverified'` | 置信度：`unverified` / `partial` / `verified` | |
| `verified_note` | TEXT, 默认 `''` | 核验说明。**未核验内容必须标 `unverified`** | |
| `source_url` | TEXT | 原始来源链接 | |
| `created_at` / `updated_at` | TEXT | | |

> 需求中的「前置关联」与「可衍生选题」不存成文本列，而是通过 `knowledge_relations` 表（前置关联）与 `topics` 关联（可衍生选题）实现为可查询的关系，避免把关系退化成一坨文本。

### 4. `knowledge_relations` — 知识关系图谱边

| 字段 | 类型 | 说明 |
|---|---|---|
| `id` | INTEGER PK | |
| `from_id` | INTEGER | 起点 `knowledge_nodes.id` |
| `to_id` | INTEGER | 终点 `knowledge_nodes.id` |
| `kind` | TEXT | `related` / `prerequisite` / `next`（学习顺序） |
| `note` | TEXT | 关系说明 |
| `created_at` | TEXT | |

### 5. `inspirations` — 灵感收集箱

| 字段 | 类型 | 说明 |
|---|---|---|
| `id` | INTEGER PK | |
| `raw_text` | TEXT NOT NULL | **原始输入，任何 AI 流程都不得改写覆盖** |
| `kind` | TEXT NOT NULL, 默认 `'thought'` | `thought` / `link` / `screenshot` / `question` / `quote` / `voice` / `idea` |
| `link_url` | TEXT | 关联链接 |
| `attachment_path` | TEXT | 附件相对路径（DB 内只存相对路径） |
| `tags` | TEXT, 默认 `''` | |
| `ai_analysis_json` | TEXT | AI 分析结果（JSON）。**独立列，与 `raw_text` 物理隔离** |
| `ai_analysis_at` | TEXT | AI 分析时间 |
| `status` | TEXT NOT NULL, 默认 `'inbox'` | `inbox` / `analyzed` / `used` / `archived` |
| `created_at` / `updated_at` | TEXT | |

> **为什么 `ai_analysis_json` 要单独一列**：这是「保留原始输入不得被 AI 改写」这条硬约束在数据层面的实现。AI 只能写 `ai_analysis_json`，写不到 `raw_text`，从结构上杜绝覆盖。

### 6. `topics` — 选题研究中心

| 字段 | 类型 | 说明 |
|---|---|---|
| `id` | INTEGER PK | |
| `title` | TEXT NOT NULL | |
| `angle` | TEXT, 默认 `''` | 切入角度 |
| `thesis` | TEXT, 默认 `''` | 核心观点 |
| `audience` | TEXT, 默认 `''` | 目标读者 |
| `score_timeliness` | INTEGER, 默认 0 | ① 时效性（0–5） |
| `score_usefulness` | INTEGER, 默认 0 | ② 实用价值（0–5） |
| `score_depth` | INTEGER, 默认 0 | ③ 专业深度（0–5） |
| `score_accessibility` | INTEGER, 默认 0 | ④ 普通人理解难度（0–5，越高越好懂） |
| `score_discussion` | INTEGER, 默认 0 | ⑤ 讨论潜力（0–5） |
| `score_originality` | INTEGER, 默认 0 | ⑥ 原创程度（0–5） |
| `score_duplication` | INTEGER, 默认 0 | ⑦ 内容重复风险（0–5，**反向计入**） |
| `score_verification` | INTEGER, 默认 0 | ⑧ 事实核验难度（0–5，**反向计入**） |
| `score_note` | TEXT, 默认 `''` | **评分依据。需求要求评分必须注明依据** |
| `counter_arguments` | TEXT, 默认 `''` | 反方观点 |
| `research_notes` | TEXT, 默认 `''` | 资料收集 |
| `fact_check` | TEXT, 默认 `''` | 事实核验记录 |
| `status` | TEXT NOT NULL, 默认 `'researching'` | |
| `created_at` / `updated_at` | TEXT | |

### 7. `topic_knowledge` / `topic_inspirations` — 多对多关联

| 表 | 字段 |
|---|---|
| `topic_knowledge` | `topic_id`, `node_id` |
| `topic_inspirations` | `topic_id`, `inspiration_id` |

支撑「灵感 → 选题 → 知识点」的双向溯源。

### 8. `contents` — 内容创作工作室草稿

| 字段 | 类型 | 说明 |
|---|---|---|
| `id` | INTEGER PK | |
| `topic_id` | INTEGER | 关联选题 |
| `title` | TEXT NOT NULL | |
| `platform` | TEXT NOT NULL, 默认 `'x_post'` | 9 种形态之一 |
| `stage` | TEXT NOT NULL, 默认 `'idea'` | 9 个阶段之一 |
| `hook` | TEXT, 默认 `''` | 钩子 |
| `body` | TEXT, 默认 `''` | 正文 |
| `meta_json` | TEXT, 默认 `'{}'` | 平台专属元数据 |
| `word_count` | INTEGER, 默认 0 | |
| `fact_checked` | INTEGER, 默认 0 | 事实核验标记 |
| `created_at` / `updated_at` | TEXT | |

### 9. `assets` — 原创内容资产库

| 字段 | 类型 | 说明 |
|---|---|---|
| `id` | INTEGER PK | |
| `title` | TEXT NOT NULL | |
| `kind` | TEXT NOT NULL, 默认 `'post'` | 资产类型 |
| `content_id` | INTEGER | 来源草稿 |
| `body` | TEXT, 默认 `''` | 正文 |
| `file_path` | TEXT | 附件相对路径 |
| `tags` | TEXT, 默认 `''` | |
| `version` | INTEGER NOT NULL, 默认 `1` | 版本号 |
| `parent_id` | INTEGER | **版本链**：指向上一版本 |
| `published_at` | TEXT | 发布时间 |
| `is_locked` | INTEGER NOT NULL, 默认 `0` | **已发布锁** |
| `created_at` / `updated_at` | TEXT | |

> **资产锁机制（数据层强制）**：`is_locked = 1` 表示内容已发布。服务层 `updateAsset()` 遇到锁定资产时拒绝写入并返回 `needsVersion: true`；要修改只能调用 `newVersion()`，它会创建新行（`version + 1`、`parent_id` 指向旧行、`is_locked = 0`），旧版本永久保留。这是「已发布内容不得被误覆盖」的实现方式——不靠 UI 提示，靠数据约束。

### 10. `metrics` — 发布数据

| 字段 | 类型 | 说明 |
|---|---|---|
| `id` | INTEGER PK | |
| `asset_id` | INTEGER | 关联资产 |
| `platform` | TEXT | |
| `posted_at` | TEXT | |
| `impressions` | INTEGER | 曝光 |
| `likes` | INTEGER | 点赞 |
| `comments` | INTEGER | 评论 |
| `saves` | INTEGER | 收藏 |
| `shares` | INTEGER | 转发 |
| `followers_delta` | INTEGER | 涨粉 |
| `conversions` | INTEGER | 咨询转化 |
| `note` | TEXT | |
| `source` | TEXT | 数据来源：`manual` / `api` |
| `created_at` | TEXT | |

> **录入守卫**：服务层 `addMetric()` 校验目标资产 `is_locked = 1`，未发布资产不允许录入发布数据（否则统计会被未发布内容污染）。

### 11. `reviews` — 创作复盘

| 字段 | 类型 | 说明 |
|---|---|---|
| `id` | INTEGER PK | |
| `period` | TEXT NOT NULL, 默认 `'week'` | `day` / `week` / `month` |
| `period_key` | TEXT NOT NULL | 周期标识 |
| `summary` | TEXT, 默认 `''` | |
| `learnings` | TEXT, 默认 `''` | |
| `next_actions` | TEXT, 默认 `''` | |
| `created_at` | TEXT | |

### 12. `providers` — 模型供应商

| 字段 | 类型 | 说明 |
|---|---|---|
| `id` | INTEGER PK | |
| `name` | TEXT NOT NULL | |
| `kind` | TEXT NOT NULL | `openai` / `deepseek` / `gemini` / `claude` / `ollama` / `custom` |
| `base_url` | TEXT NOT NULL | 可自定义 |
| `api_key_env` | TEXT | **只存环境变量名，绝不存密钥本体** |
| `default_model` | TEXT | |
| `enabled` | INTEGER, 默认 `1` | |
| `created_at` | TEXT | |

### 13. `agents` — 逻辑 Agent

| 字段 | 类型 | 说明 |
|---|---|---|
| `id` | INTEGER PK | |
| `key` | TEXT NOT NULL UNIQUE | `feed` / `knowledge` / `verify` / `inspiration` / `create` / `review` |
| `name` | TEXT NOT NULL | |
| `description` | TEXT | |
| `provider_id` | INTEGER | 关联供应商 |
| `model` | TEXT | 为空则用供应商默认模型 |
| `system_prompt` | TEXT NOT NULL | 独立提示词 |
| `token_budget` | INTEGER | Token 预算 |
| `permissions` | TEXT | 执行权限 |
| `enabled` | INTEGER, 默认 `1` | |
| `created_at` | TEXT | |

### 14. `ai_calls` — 模型调用审计日志

| 字段 | 类型 | 说明 |
|---|---|---|
| `id` | INTEGER PK | |
| `agent_key` | TEXT NOT NULL | |
| `provider` / `model` | TEXT | |
| `status` | TEXT NOT NULL, 默认 `'ok'` | **`ok` / `error` / `blocked`** |
| `prompt_tokens` / `completion_tokens` | INTEGER | 真实 Token 消耗 |
| `latency_ms` | INTEGER | 真实延迟 |
| `request_preview` / `response_preview` | TEXT | 截断预览 |
| `error` | TEXT | 失败原因 |
| `cache_key` | TEXT | 缓存命中标识 |
| `created_at` | TEXT | |

> **`blocked` 状态的必要性**：这是「禁止把模拟结果展示为真实模型调用结果」这条约束的落地点。`blocked` 表示**从未发起调用**（无密钥/未配置），与 `error`（发了请求但失败）是本质不同的两件事。若把两者合并，统计里就会出现「有调用但失败了」的假象，掩盖「其实一次都没调用」的真相。未就绪时 `invokeAgent()` 写入 `blocked` 记录再返回 `real: false`。

### 15. `jobs` — 后台任务

| 字段 | 类型 | 说明 |
|---|---|---|
| `id` | TEXT PK | UUID |
| `kind` | TEXT NOT NULL | 任务类型 |
| `payload_json` | TEXT, 默认 `'{}'` | |
| `status` | TEXT NOT NULL, 默认 `'queued'` | `queued` / `running` / `done` / `error` / `cancelled` |
| `progress` | INTEGER NOT NULL, 默认 `0` | 0–100 |
| `result_json` | TEXT | |
| `error` | TEXT | |
| `created_at` / `updated_at` | TEXT | |

> 表结构已就绪（支撑持久化与中断恢复），但当前版本的抓取任务是**进程内同步执行**，尚未由 worker 驱动这张表。这一点在 `PROJECT_STATUS.md` 中标记为「已建表、未接线」，不做虚假宣称。

### 16. `settings` — 键值配置

| 字段 | 类型 |
|---|---|
| `key` | TEXT PK |
| `value` | TEXT |

---

## 三、FTS5 全文检索（5 张虚表）

| 虚表 | 索引来源表 | 索引字段 |
|---|---|---|
| `fts_knowledge` | `knowledge_nodes` | title, one_liner, principle, use_cases, pitfalls |
| `fts_feed` | `feed_items` | title, summary |
| `fts_inspiration` | `inspirations` | raw_text, tags |
| `fts_contents` | `contents` | title, hook, body |
| `fts_assets` | `assets` | title, body, tags |

- 分词器：全部 `tokenize='trigram'`
- 同步方式：5 组 `AFTER INSERT / AFTER DELETE / AFTER UPDATE` 触发器，写到哪同步到哪，不依赖应用层记得更新索引
- 索引重建：`INSERT INTO fts_x(fts_x) VALUES('rebuild')`

### trigram 的已知约束（必须知道）

`trigram` 要求查询串**至少 3 个字符**。2 个汉字的查询（如「量化」「向量」）会命中 0 条。

这不是 bug，是分词器的设计边界。应用层 `searchAll()` 的处理方式是：`q.length >= 3` 走 FTS（带高亮 snippet），否则降级为 `LIKE '%q%'`。两条路径都有测试覆盖。

**为什么不用别的方案**：`unicode61` 实测对中文完全无法子串匹配（整句被当作一个 token）；`porter` 只管英文词干；`trigram` 是 SQLite 内置分词器里唯一能处理中文子串的。要更好的中文分词需引入 `simple` 分词器扩展（需要编译 `.so`/`.dll`），这会破坏「开箱可迁移」的目标，因此本阶段不引入。

---

## 四、数据可迁移性设计

1. **DB 内不存绝对路径**。`data/files/` 与 `data/backups/` 下的文件在数据库中只存相对路径，通过 `toStoredPath()` / `toAbsolutePath()`（`src/lib/paths.ts`）在读写时转换。
2. **所有路径由 `process.cwd()` 推导**，无任何盘符硬编码。已验证：同一份源码复制到新目录启动，所有路径自动指向新根目录。
3. **可用环境变量覆盖**：`AI_LAB_DATA_DIR`、`AI_LAB_DB_PATH`，供测试隔离与特殊部署使用。
4. **SQLite 保留迁移至 PostgreSQL 的空间**：全部使用标准 SQL 子集，FTS5 是唯一 SQLite 专有依赖（迁移时对应换 `pg_trgm` 或专用全文引擎）。

---

## 五、备份格式

`createBackup()` 产出的目录结构：

```
data/backups/backup-<ISO时间戳>/
├── ai-creator-lab.db     # 主库（已 WAL checkpoint，数据完整）
├── ai-creator-lab.db-shm
├── ai-creator-lab.db-wal # checkpoint 后应为 0 字节
└── files/                # 附件目录副本
```

**顺序很重要**：必须先 `wal_checkpoint(TRUNCATE)` 再复制文件。反过来会漏掉仅存在于 WAL 中的最新写入，恢复后就少数据。当前实现已按正确顺序执行，实测备份中 `.db-wal` 为 0 字节。
