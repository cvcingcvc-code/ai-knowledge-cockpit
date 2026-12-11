# 架构说明 (ARCHITECTURE)

## 一、技术选型与理由

| 层 | 选择 | 版本 | 理由 |
|---|---|---|---|
| 框架 | Next.js App Router | 15.5.29 | 单进程同时提供页面与 API，无需额外起 FastAPI；服务端能力（server component / route handler）足以支撑，避免双服务部署复杂度 |
| UI | React | 19.0.0 | 与 Next 15 配套 |
| 语言 | TypeScript | 5.7.3 | 严格模式，`strict: true` |
| 样式 | Tailwind CSS | 3.4.17 | 自定义 `ink`/`accent` 色板，`darkMode: "class"` |
| 数据库 | SQLite + better-sqlite3 | 11.10.0 | 单文件、零运维、可直接复制即迁移。同步驱动在此场景优于异步（无连接池开销，事务语义简单） |
| 全文检索 | SQLite FTS5（trigram） | 内置 | 无外部依赖。详见 `DATA_SCHEMA.md` 第四节 |
| 图谱 | @xyflow/react | 12.3.6 | React Flow，分层布局 + 可交互节点 |
| Markdown | react-markdown + remark-gfm | 9/4 | 渲染草稿与资产正文 |
| 图标 | lucide-react | 0.469 | 通过 npm 引入，不依赖 CDN |

**刻意不引入的东西**：

- **不加 FastAPI**：Next.js 的服务端能力已覆盖全部需求，引入双服务会让「一键启动」和「迁移」复杂一倍。
- **不用 ORM（Prisma/Drizzle）**：SQLite 场景下 ORM 的迁移能力收益低，而本项目需要精确控制 FTS5 虚表与触发器（ORM 普遍不支持），手写 SQL 更直接。
- **不用向量数据库**：当前阶段关键词检索足够。表结构已为后续扩展留位置，但不提前引入依赖。
- **不用 `output: "standalone"`**：见下方「关键架构决策」。

---

## 二、目录结构

```
AI-Creator-Lab/
├── src/
│   ├── app/                      # Next.js App Router
│   │   ├── layout.tsx            # 全局布局（中文 lang、深浅色）
│   │   ├── page.tsx              # ① 今日工作台
│   │   ├── feed/                 # ② AI 情报中心
│   │   ├── knowledge/            # ③ AI 知识百科（列表 + [id] 详情/编辑）
│   │   ├── graph/                # ④ 知识关系图谱
│   │   ├── inspiration/          # ⑤ 灵感收集箱
│   │   ├── topics/               # ⑥ 选题研究中心（+ [id]）
│   │   ├── studio/               # ⑦ 内容创作工作室（+ [id]）
│   │   ├── assets/               # ⑧ 原创内容资产库（+ [id]）
│   │   ├── review/               # ⑨ 创作复盘中心
│   │   ├── settings/             # ⑩ 模型与 Agent 管理中心
│   │   └── api/                  # 14 个 route handler（见第三节）
│   ├── components/
│   │   ├── layout/app-shell.tsx  # 左侧 10 项导航 + 移动端适配
│   │   ├── layout/global-search.tsx
│   │   └── ui/                   # primitives、ai-status
│   ├── db/
│   │   ├── schema.ts             # 全部 DDL + 迁移 SQL + FTS 触发器
│   │   └── index.ts              # 连接、迁移执行、查询助手
│   └── lib/
│       ├── paths.ts              # 唯一路径真相来源
│       ├── utils.ts              # sha256 / normalizeUrl / wordCount / stripHtml
│       ├── api.ts                # 客户端 fetch 封装
│       ├── ai/provider.ts        # 统一 Provider 适配层
│       ├── feeds/                # parser（零依赖 RSS/Atom）+ service + sources
│       ├── knowledge/            # constants（可被客户端引用）+ service
│       ├── inspiration/          # 同上
│       ├── topic/                # 同上
│       ├── content/              # 同上
│       ├── asset/                # 同上
│       ├── metrics/service.ts
│       ├── dashboard/service.ts
│       └── backup/service.ts
├── scripts/                      # migrate / seed / verify-storage / backup
├── tests/                        # run-tests（103 项）+ e2e-flow（47 项）+ fts-probe
├── data/                         # 数据库、附件、备份（不进 Git）
└── start.bat                     # Windows 一键启动
```

---

## 三、请求链路

```
浏览器 (client component)
    │  fetch + JSON
    ▼
Next.js Route Handler (src/app/api/**/route.ts)
    │  只做参数解析、错误包装、HTTP 状态映射
    ▼
Service 层 (src/lib/*/service.ts)
    │  全部业务规则：锁校验、评分计算、去重、AI 调用编排
    ▼
数据库层 (src/db/index.ts 的 all/one/run/transaction)
    │  prepared statement
    ▼
SQLite (data/ai-creator-lab.db，WAL)
```

**分层的硬边界**：

1. **Route Handler 不含业务逻辑**。它只解析请求、调 service、把异常翻译成 HTTP 状态。业务规则集中在 service，便于测试直接调 service 而不必起 HTTP 服务。
2. **Service 层不碰 `NextRequest`/`NextResponse`**。service 是纯函数式模块，输入普通对象，输出普通对象，因此可以被 `tests/run-tests.ts` 直接调用。
3. **Service 层不导入任何浏览器 API**，页面组件不导入任何 `node:*`（见第四节）。

### 14 个 API 路由

| 路由 | 方法 | 职责 |
|---|---|---|
| `/api/system` | GET | 系统状态、providers、agents、存储路径、用量汇总 |
| `/api/search` | GET | 跨表全文检索（FTS + LIKE 降级） |
| `/api/feed/sources` | GET / POST / PATCH / DELETE | 订阅源 CRUD |
| `/api/feed/fetch` | POST | 抓取（单个或全部） |
| `/api/feed/to-knowledge` | POST | 情报条目转知识卡片 |
| `/api/knowledge` | GET / POST / PATCH / DELETE | 知识节点 CRUD |
| `/api/knowledge/relations` | GET / POST / DELETE | 图谱边 CRUD |
| `/api/inspirations` | GET / POST / PATCH | 灵感 CRUD + AI 分析 |
| `/api/topics` | GET / POST / PATCH | 选题 CRUD + 评分 |
| `/api/contents` | GET / POST / PATCH | 草稿 CRUD + 本地生成 |
| `/api/assets` | GET / POST / PATCH | 资产 CRUD + 发布/新版本 |
| `/api/metrics` | GET / POST | 发布数据录入与汇总 |
| `/api/data` | POST | 导出 / 导入 / 备份 |

---

## 四、关键架构决策

### 4.1 服务端/客户端模块隔离：constants 拆分

**问题**：客户端组件（如 `knowledge-client.tsx`）需要 17 个领域列表等常量，若从 `@/lib/knowledge/service` 导入，会间接把 `node:crypto`、`node:fs` 拖进浏览器包，webpack 直接构建失败：

```
UnhandledSchemeError: Reading from "node:crypto" is not handled by plugins
```

**解决**：每个领域拆成两个文件。

```
src/lib/knowledge/
├── constants.ts   # 纯数据 + 纯函数，零 node 依赖 → 客户端和服务端都可导入
└── service.ts     # import from "./constants"，再 export * 保持对外接口不变
```

客户端只从 `constants.ts` 导入。这条规则在 5 个领域（knowledge / inspiration / topic / content / asset）全部执行。

这是 Next.js App Router 下把 `better-sqlite3` 服务层与 client component 共存的**必要约束**，不是代码风格偏好。

### 4.2 不使用 `output: "standalone"`

**踩过的坑**：standalone 模式会把服务器进程的 cwd 变成 `.next/standalone`，导致 `process.cwd()` 推导出的数据目录**静默偏移到构建产物内部**。表现是备份功能报错：

```
Command failed: ...\.next\standalone\scripts\backup.mjs --json
```

更严重的是：这直接违反「数据目录跟随项目根」这条核心约束——用户以为数据在 `data/`，实际在 `.next/standalone/data/`，构建产物一删数据就没了。

**决策**：移除 `output: "standalone"`。这是个本地单用户工作台，需要稳定 cwd，不需要容器化产物。`next.config.ts` 中已注释说明原因，防止后来者"优化"回去。

### 4.3 统一 Provider 适配层

`src/lib/ai/provider.ts` 是唯一的模型出口。所有 Agent 调用都必须经过它。

```
invokeAgent(agentKey, prompt, opts)
  ├── checkReadiness()       → 无密钥/未启用：写 blocked 审计，返回 { real: false }
  ├── 缓存检查                → 30 分钟内同 prompt 命中则直接返回缓存结果
  ├── 按 provider.kind 分派   → openai | deepseek | gemini | claude | ollama | custom
  │     ├── OpenAI 兼容  POST /chat/completions  (Bearer)
  │     ├── Anthropic    POST /messages          (x-api-key + anthropic-version)
  │     └── Ollama       POST /chat/completions  (无密钥)
  ├── AbortController 超时
  ├── 失败重试               → MAX_RETRIES = 2
  └── 写 ai_calls              → status: ok | error，记录真实 tokens/latency
```

关键约束：

- **API Key 只从环境变量读**，`providers.api_key_env` 存的是变量名，不是密钥。密钥永不入库、永不进 Git。
- **返回值诚实**：`CallResult = { ok, real, text, error }`。`real: false` 明确表示「没有发生过真实模型调用」，UI 的 `AiStatus` 组件据此显示「未执行模型调用」及原因，绝不把占位文本伪装成模型输出。
- **无密钥时基础功能仍可用**：所有页面的增删改查、搜索、抓取、本地生成（科普图指令）都不依赖模型。AI 只做增强。

### 4.4 中文全文检索

详见 `DATA_SCHEMA.md` 第三节。要点：

- FTS5 全部用 `tokenize='trigram'`
- 5 组触发器双向同步索引
- `searchAll()` 按查询长度分流：`>= 3` 字符走 FTS，否则 `LIKE` 降级
- schema `user_version = 2` 记录这次分词器变更

### 4.5 数据完整性约束（服务层强制）

| 约束 | 实现位置 | 违反时行为 |
|---|---|---|
| 已发布资产不可覆盖 | `assets.is_locked` | `updateAsset` 返回 `needsVersion: true`，不写入 |
| 已发布资产不可删除 | 同上 | 拒绝删除 |
| 修改已发布内容须走新版本 | `newVersion()` | 新建行，`parent_id` 指向旧版，版本链保留 |
| 未发布资产不可录指标 | `addMetric` 校验 `is_locked` | 抛错 |
| 灵感原文不可被 AI 改写 | 独立列 `ai_analysis_json` | AI 无写入 `raw_text` 的路径 |
| 备份必须先 checkpoint | `createBackup` | 顺序固定，避免漏 WAL 数据 |
| 外部内容不可注入 HTML | `highlightSnippet()` | 先转义再插入 `<mark>`，只放行自建标签 |

### 4.6 外部内容 XSS 防护

搜索结果的 `<mark>` 高亮走 `dangerouslySetInnerHTML`，而片段数据来自 `feed_items`（任意外部 RSS）。FTS5 的 `snippet()` 只标记匹配位置，**完全不转义**，因此第三方 feed 里的 `<img onerror=...>` 会被原样注入页面。

这是实测发现并修复的真实漏洞（详见 `SECURITY.md` 第二节）。修复方式是服务端 `highlightSnippet()`：先 HTML 转义，再把 `«»` 换成 `<mark>`。顺序不可颠倒。

同理，纯 Node 的独立备份脚本（`backup.mjs`）已被删除——它与 service 层的 `createBackup()` 重复实现，且漏掉了 WAL checkpoint。**备份逻辑只保留一份实现**，CLI 与 API 共用，避免这类行为漂移。

---

## 五、可迁移性设计

这是本项目唯一不能妥协的非功能需求（用户明确要求"支持未来迁移至其他电脑"）。

1. **唯一路径真相来源**：`src/lib/paths.ts`。全部路径从 `process.cwd()` 派生，无一盘符硬编码。

```ts
PROJECT_ROOT = process.cwd()
DATA_DIR     = env.AI_LAB_DATA_DIR  ?? join(PROJECT_ROOT, "data")
DB_PATH      = env.AI_LAB_DB_PATH   ?? join(DATA_DIR, "ai-creator-lab.db")
FILES_DIR / BACKUP_DIR = 派生
```

2. **`.npmrc` 用相对路径**：`cache=./.caches/npm`。npm 会相对项目根解析。此前写成 `E:\...` 绝对路径，换机器就失效——这是实测发现的迁移缺陷，已修复。

3. **DB 内只存相对路径**：附件、备份路径经 `toStoredPath()` 转换后入库，读取时 `toAbsolutePath()` 还原。

4. **已验证**：完整源码复制到 `E:\AI-Migration-Test`，从零 `npm install` + `build` + `start`，服务正常启动，`/api/system` 报告的所有路径自动指向新根目录，恢复后的数据完整可读、中文检索可用、订阅源地址正确。测试完成后目录已清理。

---

## 六、构建与运行

```bash
npm install          # 依赖装到项目盘，缓存也在项目盘 .caches/
npm run db:migrate   # 建库 / 升级 schema
npm run db:seed      # 初始数据（幂等，可重复执行）
npm run dev          # 开发（热重载）
npm run build        # 生产构建
npm run start        # 生产运行
npm test             # 103 项单元/集成测试（隔离临时库）
npm run test:e2e:isolated  # 47 项端到端验收（独立端口 + 临时库 + 自动清理）
npm run test:e2e     # 同上，但打向已运行的服务（会写入该库）
npm run verify:storage  # 存储位置与占用报告
npm run backup       # 命令行备份
```

在 Windows 上双击 `start.bat` 可完成「检查 Node → 安装依赖 → 迁移 → 启动」全流程。

---

## 七、已知局限

诚实记录当前架构的边界，避免过度宣称：

1. **`jobs` 表未接线**。后台任务表结构完整（含状态机、进度、结果），但抓取仍是进程内同步执行。长任务刷新页面会中断，不具备真正的后台恢复能力。这是 P2 未完成项。
2. **无鉴权**。定位是本地单用户工作台，默认假设本机可信。若部署到公网必须自行加认证层。
3. **FTS 短查询降级为 LIKE**。2 个汉字的查询走 `LIKE '%x%'`，数据量大时逐行扫描会变慢。当前数据规模（数百条）无感知，十万级需要引入中文分词扩展或向量检索。
4. **附件上传未实现完整流程**。`files` 字段与目录已就绪，但未做上传界面。
5. **无自动化 UI 测试**。当前测试覆盖 service 层与 HTTP API，未覆盖浏览器交互。
