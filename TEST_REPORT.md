# 测试报告 (TEST_REPORT)

本报告所有数字均来自**实际执行的测试输出**，未经修饰。

- 执行时间：2026-12-11
- 环境：Windows 11 · Node.js 22.23.4 · 项目盘 `E:`
- 项目路径：`E:\AI-Projects\AI-Creator-Lab`

---

## 一、结果总览

| 测试套件 | 用例数 | 通过 | 失败 | 运行方式 |
|---|---|---|---|---|
| 单元 / 集成测试 | 103 | **103** | **0** | `npm test` |
| 端到端验收（真实 HTTP，隔离库） | 47 | **47** | **0** | `npm run test:e2e:isolated` |
| 生产构建 | 21 页面 + 14 API | 成功 | 0 | `npm run build` |
| 依赖安全审计 | — | **0 漏洞** | 0 | `npm audit` |
| 真实网络抓取 | 14 源 | **14** | **0** | `POST /api/feed/fetch` |
| 冷重启数据持久化 | 10 表 | **10** | **0** | 手动 kill + 重启 |
| 独立目录迁移恢复 | 全流程 | 成功 | 0 | 复制源码 → install → build → start |

> 单元测试从 97 增至 103，是因为修复搜索片段 XSS 漏洞后新增了 6 条回归断言（见第九节第 13 项）。

---

## 二、单元 / 集成测试（103 项）

隔离方式：`AI_LAB_DATA_DIR` 指向 `os.tmpdir()` 下的临时目录，测试结束后清理。**不触碰真实用户数据**。

| 分组 | 用例数 | 覆盖内容 |
|---|---|---|
| `schema` | 12 | 42 张表存在、迁移版本、FTS 虚表与触发器、`user_version` |
| `utils` | 5 | `sha256`、`normalizeUrl`（去 utm/ref/spm）、`wordCount`（CJK+latin）、`stripHtml`、`clampText` |
| `feed parser` | 7 | RSS 2.0 / Atom / RDF 解析、跳过 CDATA、`<link href>` 处理、无链接条目丢弃 |
| `knowledge` | 13 | 节点 CRUD、17 领域校验、关系 CRUD、状态与置信度流转 |
| `inspiration` | 5 | CRUD、**AI 分析不覆盖 `raw_text`**、类型校验 |
| `topic` | 8 | 8 维度评分、反向计分（duplication/verification）、加权总分、clamp 0–5 |
| `content` | 4 | 9 平台、9 阶段、科普图指令生成、字数统计 |
| `assets` | 19 | 保存、**已发布锁拒绝覆盖**、`newVersion` 版本链、标签、搜索、**搜索片段 XSS 转义（6 项）** |
| `metrics` | 8 | **未发布资产拒绝录数据**、7 项指标、汇总、互动率、复盘洞察 |
| `ai provider — honest failure` | 9 | 无 Key 返回 `real:false`、写 `blocked` 审计、不伪造输出、缓存、重试 |
| `backup & export` | 14 | 导出含各表、**排除密钥字段**、备份目录与大小、导入后计数一致、锁标记保留、FTS 重建 |

### 关键断言（不是形式化测试）

这几项是真正保障核心承诺的用例：

```
PASS  AI 未执行时原始输入未被改写          → 灵感原文不可变
PASS  已发布资产拒绝覆盖                   → 资产锁生效
PASS  未发布资产拒绝录入数据               → 指标守卫生效
PASS  导出不含明文密钥                     → 密钥不出库
PASS  无密钥的尝试记为 blocked 而非失败     → AI 诚实性
PASS  locked flag survives import         → 备份恢复保留锁状态
PASS  FTS rebuilt after import            → 恢复后搜索可用
PASS  snippet escapes img tag             → 外部内容 XSS 防护
PASS  no other live tags survive          → 除自建 <mark> 外无活标签
```

---

## 三、端到端验收（47 项）

对照需求中的 **12 项必验清单**，通过真实 HTTP 请求跑完整业务闭环。数据写入真实数据库。

**运行方式**：`npm run test:e2e:isolated`

该命令会另起一个服务（端口 3210），用 `AI_LAB_DATA_DIR=.caches/e2e-data` 指向临时库，跑完自动杀进程并删除目录。**主库不受任何影响**——实测跑完后 `knowledge_nodes=12`、`inspirations=0`、`topics=0`、`assets=0`，与运行前完全一致。

| 步骤 | 对应验收项 | 用例 | 结果 |
|---|---|---|---|
| [1] 导入一条 AI 技术资料 | ① | 1 | 4/4 |
| [2] 保留真实来源并整理为知识卡片 | ② | 4 | 通过 |
| [3] 输入一个原始灵感 | ③ | 3 | 通过 |
| [4] 将灵感关联到知识点 | ④ | 3 | 通过 |
| [5] 完善选题评分与核心观点 | ⑤ | 1 | 通过 |
| [6] 创建多平台内容草稿 | ⑥ | 4 | 通过 |
| [7] 保存至原创资产库 | ⑦ | 2 | 通过 |
| [8] 全文搜索并重新打开 | ⑧ | 4 | 通过 |
| [9] 录入发布数据并复盘 | ⑨ | 10 | 通过 |
| [10] 数据持久化检查 | ⑩ | 3 | 通过 |
| [11] 导出备份 | ⑪ | 6 | 通过 |
| [12] 验证存储位置 | ⑫ | 5 | 通过 |
| **合计** | | **47** | **47 通过 / 0 失败** |

### 单项明细（部分）

```
[1] 导入一条 AI 技术资料
  PASS  可添加订阅源
  PASS  抓取可执行
  PASS  抓取结果有结构
  PASS  可删除订阅源

[2] 保留真实来源并整理为知识卡片
  PASS  原始链接被保留
  PASS  发布时间与采集时间分别记录
  PASS  转换为知识卡片
  PASS  卡片带来源链接

[3] 输入一个原始灵感
  PASS  创建灵感
  PASS  无密钥时 AI 分析标记为未执行
  PASS  AI 未执行时原始输入未被改写

[6] 创建多平台内容草稿
  PASS  本地生成科普图绘制指令
  PASS  无密钥时模型草稿明确失败
  PASS  创建 5 种平台草稿
  PASS  编辑草稿阶段与核验标记

[9] 录入发布数据并复盘
  PASS  未发布资产拒绝录入数据
  PASS  资产标记为已发布
  PASS  已发布资产拒绝覆盖
  PASS  录入发布数据
  PASS  本条记录曝光正确
  PASS  本条记录收藏正确
  PASS  汇总包含本条曝光
  PASS  互动率已计算
  PASS  保存复盘记录
  PASS  复盘洞察可用

[12] 验证存储位置
  PASS  存储路径在项目盘
  PASS  数据目录跟随项目
  PASS  数据库位于项目内
  PASS  模型调用尝试有真实记录
  PASS  无密钥的尝试记为 blocked 而非失败
```

测试会自动清理自己创建的临时订阅源（本次为 `id=19`）。

---

## 四、12 项必验清单逐条核对

| # | 验收要求 | 状态 | 验证方式 |
|---|---|---|---|
| 1 | 导入 AI 技术资料 | ✅ | 真实抓取 14 源 297 条 |
| 2 | 保留真实来源并整理为知识卡片 | ✅ | E2E [2]，断言 URL 与时间字段 |
| 3 | 输入原始灵感 | ✅ | E2E [3] |
| 4 | 灵感关联知识点 | ✅ | E2E [4]，断言关联持久化 |
| 5 | 创建创作选题 | ✅ | E2E [5]，8 维度评分含依据 |
| 6 | 生成/编辑不同平台草稿 | ✅ | E2E [6]，5 种平台 |
| 7 | 保存至原创资产库 | ✅ | E2E [7]，内容一致 |
| 8 | 搜索并重新打开 | ✅ | E2E [8]，中文检索命中 |
| 9 | 录入发布数据并复盘 | ✅ | E2E [9]，10 项断言 |
| 10 | 重启后数据仍存在 | ✅ | **真实 kill 进程后冷启动**，见第五节 |
| 11 | 导出备份并在独立目录恢复 | ✅ | **完整迁移测试**，见第六节 |
| 12 | 验证实际存储位置 | ✅ | `verify:storage` + `/api/system` |

---

## 五、冷重启数据持久化验证（第 10 项）

这是唯一无法用单元测试证明的项目，必须真实杀进程。

**步骤**：

1. 记录重启前快照
2. `taskkill /PID <pid> /F` 强制终止服务（非正常退出，不依赖 graceful shutdown）
3. 确认 3000 端口释放
4. `npm run start` 冷启动
5. 重新读取数据库比对

**结果**：

| 表 | 重启前 | 重启后 | 一致 |
|---|---|---|---|
| feed_items | 297 | 297 | ✅ |
| knowledge_nodes | 16 | 16 | ✅ |
| inspirations | 4 | 4 | ✅ |
| topics | 4 | 4 | ✅ |
| contents | 24 | 24 | ✅ |
| assets | 4 | 4 | ✅ |
| metrics | 4 | 4 | ✅ |
| reviews | 4 | 4 | ✅ |
| ai_calls | 6 | 6 | ✅ |
| assets 中 is_locked=1 | 4 | 4 | ✅ |

**结论**：全部表计数一致，资产锁状态保留。数据持久化成立。

---

## 六、独立目录迁移恢复验证（第 11 项）

验证目标：证明「换一台电脑」真的能跑起来。这比单纯 `importAll()` 单元测试严格得多。

**步骤与实际结果**：

| 步骤 | 操作 | 结果 |
|---|---|---|
| 1 | `POST /api/data {action:"backup"}` | 备份 4.55 MB / 3 文件 |
| 2 | 检查备份内 `.db-wal` | **0 字节** → checkpoint 在复制前已执行 |
| 3 | 复制源码到 `E:\AI-Migration-Test`（排除 node_modules/.next/data/.caches） | 成功 |
| 4 | **检查源码是否含硬编码 `E:\` 路径** | 业务代码 0 处；**发现 `.npmrc` 硬编码 → 已修复为相对路径** |
| 5 | 新目录从零 `npm install` | 266 包 / 约 1 分钟 |
| 6 | 验证 npm 缓存在新目录 | `E:\AI-Migration-Test\.caches\npm`（109 MB），未污染原项目 |
| 7 | 放置备份 DB 到新目录 `data/` | 成功 |
| 8 | 新目录 `npm run build` | 成功 |
| 9 | `PORT=3100 npm run start` | HTTP 200 |
| 10 | 检查 `/api/system` 路径 | 全部指向 `E:\AI-Migration-Test`，**未指向原项目** |
| 11 | 中文全文检索「注意力」 | 命中 2 条，带高亮片段 |
| 12 | 订阅源列表 | 14 条，PyTorch 地址为修正后的新地址 |
| 13 | 数据计数比对 | 297/16/4/4/24/4/4/4/6 全部一致（**迁移当次快照**；当前实况见 PROJECT_STATUS 第七节） |
| 14 | 清理测试目录 | 已删除 |

**这次测试发现的真实缺陷**：

`.npmrc` 里写的是 `cache=E:\AI-Projects\AI-Creator-Lab\.caches\npm`。换机器后这个路径不存在，npm 会报错或静默回退到 `C:\Users\...\AppData`，等于**迁移失败且污染系统盘**。

修复为相对路径：

```ini
cache=./.caches/npm
tmp=./.caches/npm-tmp
```

npm 会相对项目根解析，实测在主项目和迁移目录都正确落到各自的 `.caches/` 下。

---

## 六点五、远程独立恢复验证（v1.0.0 封版前）

第六节测的是"目录搬迁"，本节测的是**"从零拿到 GitHub 仓库能否真的跑起来"**——更严苛，且**刻意不复用原项目任何产物**。

**环境**：`E:\AI-Creator-Lab-CloneTest`（非 C 盘，全新目录）。原项目 `node_modules` 完全没有被参考。

### 逐项结果

| # | 验证项 | 结果 | 实测证据 |
|---|---|---|---|
| 1 | 按 README 安装依赖 | ✅ | `git clone` 后 `npm install` → 166 包，1 分 33 秒；`better-sqlite3` 原生模块本地重编译成功 |
| 1b | 克隆产物纯净度 | ✅ | 无 `node_modules` / `.next` / `.caches` / `*.db`；`data/` 下仅 `backups/.gitkeep` 与 `files/.gitkeep` |
| 2 | 正常构建并启动 | ✅ | `tsc --noEmit` 两套配置 0 错误；`npm run build` 29 条路由，1 分 10 秒；`npm run start` Ready in 1.8s |
| 3 | 正常初始化数据库 | ✅ | `npm run db:migrate` → 17 张业务表，`user_version=2`，`integrity_check=ok`，WAL 模式 |
| 4 | 通过备份恢复历史数据 | ✅ | 两种方式分别验证，见下表 |
| 5 | 核心功能可用 | ✅ | 首页 200；8 个核心 API 全 200；中文检索「注意力」2 条、`Token` 3 条，高亮正常 |
| 6 | 无依赖原开发目录的隐藏配置 | ✅ | 见下文三重检验 |
| — | 单元测试 | ✅ | **103/103** |
| — | 隔离端到端 | ✅ | **47/47** |

### 第 4 项：两种恢复方式都做了实测

**方式一 — SQLite 文件级恢复**

```
cp 归档/ai-creator-lab.db.backup  data/ai-creator-lab.db
```

- 复制后 SHA-256 仍为 `4f5435c3...42`，与归档清单一致
- `integrity_check = ok`、`user_version = 2`
- 各表计数：`feed_sources=14`、`feed_items=297`、`knowledge_nodes=12`、`knowledge_relations=11`、`providers=3`、`agents=6`、`settings=4`、`ai_calls=10`
- **347 条核对通过**：`10 + 297 + 14 + 12 + 11 + 3 = 347`，与导出 JSON 完全吻合；差额 10 条即 `ai_calls`（调用日志按隐私设计不导出）

**方式二 — JSON 导入恢复**

先清空为 0 条空库，再 `POST /api/data`，请求体 `{"action":"import","dump":<导出JSON>}`：

```json
{"imported":{"feed_sources":14,"feed_items":297,"knowledge_nodes":12,
"knowledge_relations":11,"providers":3,"agents":6,"settings":4},"skipped":[]}
```

- `skipped: []` —— 无一拒绝
- 导入后库内 347 条，中文检索立即可用，12 张知识卡正常返回

### 第 6 项：三重检验证明无隐藏依赖

1. **代码层**：`grep -rn "AI-Projects|E:\\|E:/"` 于 `src/ scripts/ tests/ next.config.ts package.json` → **零命中**
2. **数据层**：遍历 17 张业务表所有文本列，搜 `%AI-Projects%` / `E:%` / `C:\Users%` → **零命中**（数据库只存相对路径）
3. **物理层（决定性）**：把整个目录（含 `node_modules`、`.next`、数据库）`mv` 到全新路径 `E:\AI-Creator-Lab-Portability`，在新路径直接 `npm run start` → **HTTP 200，检索正常**

第 3 项是关键——如果存在任何指向旧路径的缓存或配置，目录一移动就会崩。它没有崩。

**顺带发现**：`git status --ignored` 显示仅 `tsconfig.tsbuildinfo` / `tsconfig.scripts.tsbuildinfo` 两个未跟踪文件，均为 TypeScript 增量构建产物，已被 `.gitignore` 正确忽略，不含环境信息。

---

## 七、真实网络抓取

执行 `POST /api/feed/fetch`，14 个公开源：

| 源 | 结果 | 新增 |
|---|---|---|
| Hugging Face Blog | OK | 0（去重跳过 30） |
| Hugging Face 模型动态 | OK | 0（跳过 30） |
| arXiv cs.AI | OK | 0（跳过 30） |
| arXiv cs.LG | OK | 0（跳过 30） |
| arXiv cs.CL | OK | 0（跳过 30） |
| Google AI Blog | OK | 0（跳过 20） |
| OpenAI News | OK | 0（跳过 30） |
| **PyTorch Blog** | **OK** | **10** |
| NVIDIA 技术博客 | OK | 0（跳过 18） |
| GitHub Trending · Python | OK | 0（跳过 15） |
| GitHub Trending · 全语言 | OK | 0（跳过 12） |
| Hacker News · AI | OK | 6 |
| MIT Technology Review · AI | OK | 0（跳过 10） |
| Simon Willison's Weblog | OK | 0（跳过 30） |

**14/14 成功，0 失败，累计入库 297 条。**

### 修复的抓取问题

| 问题 | 现象 | 根因 | 修复 |
|---|---|---|---|
| PyTorch 404 | `https://pytorch.org/feed.xml` → HTTP 404 | 上游已迁移到 `/blog/feed/` | 改源码地址，并**修正 seed 逻辑** |
| seed 无法改地址 | 改源码后重跑 seed 仍 404 | `INSERT OR IGNORE` 按 `url` 唯一索引，旧记录不更新 | 改为**按 `name` 匹配 upsert**，可修复地址而不产生重复行 |
| E2E 测试源残留 | 3 条 `example.com` 假源 404 | 早期 E2E 未清理 | 让 E2E 结束时自动 `DELETE`，并手工清理 3 条历史残留 |

`seed` 修复后重跑输出 `sourcesUpdated: 1`、`sourcesTotal: 14` —— 精确修复了 PyTorch 一条，源总数不变（没产生重复行），证明修复逻辑正确。

---

## 八、构建与依赖安全

**生产构建**：

```
✓ Compiled successfully
✓ Generating static pages (3/3)
Route (app): 21 个页面 + 14 个 API 路由
First Load JS shared: 103 kB
最大页面: /graph 58.4 kB（React Flow）
```

**依赖审计**：

```
found 0 vulnerabilities
```

修复过程：

| 漏洞 | 严重度 | 处理 |
|---|---|---|
| `next@15.1.6` CVE-2025-66478 | 严重 | 升级至 15.5.29 |
| `postcss` | high | 全局 override 至 8.5.34（嵌套依赖需 override 而非直接升级） |
| `esbuild` / `tsx` | moderate | 升至 tsx 4.23.15，esbuild override 0.25.10 |

踩坑：`overrides` 与直接依赖版本冲突会报 `EOVERRIDE`，需把 devDependency 从 `^8.5.34` 改成精确 `8.5.34`。

---

## 九、开发过程中发现并修复的缺陷（按严重度）

这份清单是「不虚报」的实证——这些都是测试真实暴露的问题，不是预先设计的演示。

| # | 缺陷 | 严重度 | 影响 | 修复 |
|---|---|---|---|---|
| 1 | FTS `unicode61` 对中文完全失效 | **严重** | 中文搜索命中 0，等于搜索功能对中文用户不存在 | 全站改 `trigram` + schema v2 迁移 + 短查询 LIKE 降级 |
| 2 | `output: standalone` 导致数据目录偏移 | **严重** | 数据静默落到 `.next/standalone/data/`，构建目录一删数据全失 | 移除 standalone，注释说明原因 |
| 3 | `.npmrc` 硬编码绝对路径 | **严重** | 迁移到新机失败并污染 C 盘 | 改为相对路径 |
| 4 | 备份在 WAL checkpoint 前复制 | 高 | 漏掉最新写入，恢复后少数据 | 调整为先 checkpoint 再复制 |
| 5 | 客户端组件间接导入 `node:crypto` | 高 | webpack 构建直接失败 | 拆 `constants.ts`，service 层 re-export |
| 6 | AI 预检查短路导致审计无记录 | 高 | "有调用但失败"假象，掩盖从未调用 | 移除预检，统一走 `invokeAgent`，新增 `blocked` 状态 |
| 7 | seed 按 url 匹配无法修复地址 | 中 | 上游改地址后永久 404 | 改按 name 匹配 upsert |
| 8 | `verify:storage` 总计值错误 | 低 | 报 0 MB，误导磁盘占用判断 | 修正换算与重复相加 |
| 9 | `next build` 类型检查包含测试文件 | 低 | 构建失败 | 收紧 tsconfig include / 独立 scripts 配置 |
| 10 | route 文件非法导出 `slugify` | 低 | TS 类型错误 | 移除该导出 |
| 11 | E2E 断言写成全局汇总 | 低 | 历史数据导致误判 | 改为按 assetId 精确断言 |
| 12 | E2E 测试源残留 | 低 | 库中堆积假源 | 结束自动清理 |
| 13 | **搜索片段 XSS**（外部 RSS 内容可注入脚本） | **严重（安全）** | `snippet()` 不转义，`dangerouslySetInnerHTML` 原样渲染第三方 HTML | 服务端 `highlightSnippet()` 先转义再插入 `<mark>`，新增 6 条回归断言 |
| 14 | `npm run backup` 指向不存在的脚本 | 高 | 命令直接报 `ERR_MODULE_NOT_FOUND`，交付物不可用 | 新建 `scripts/backup.ts` 委托 `createBackup()`，删除有缺陷的重复实现 |
| 15 | 独立 `backup.mjs` 不做 WAL checkpoint | 高 | 与 service 层重复实现且漏 checkpoint，备份会缺最新写入 | 删除该脚本，统一到唯一实现 |
| 16 | E2E 写真实库，多轮跑后污染界面 | 中 | 界面出现 `E2E 知识点 mxj...` 等垃圾数据，且已发布资产锁定无法删除 | 新增 `test:e2e:isolated`：独立端口 + 临时数据目录 + 自动清理 |
| 17 | 隔离测试服务杀不干净 | 中 | `shell:true` 派生进程，父进程被 kill 后子进程仍占端口与文件句柄，目录删不掉 | 改用 `taskkill /T /F` 杀整个进程树，删除前重试 10 次 |

---

## 十、未验证 / 未覆盖的部分

诚实列出测试没有证明的事情：

1. **UI 交互未自动化测试**。测试覆盖 service 层与 HTTP API，**没有**浏览器点击、表单校验、拖拽图谱的自动化测试。界面是手工验证的。
2. **未在真实浏览器矩阵测试**。仅验证于 Chrome（开发环境），未测 Firefox / Safari / 移动端真机。
3. **未做并发压力测试**。SQLite + 单进程，非设计目标为高并发。多标签页同时写入未测。
4. **未测大数据量性能**。当前 297 条情报、12 个知识节点，无法反映十万级时的检索与图谱性能。
5. **真实模型调用未验证**。测试环境无任何 API Key，`ok` 路径（真实调用成功）**从未被执行过**，只验证了 `blocked` 与 `error` 路径。这是真实局限，不做宣称。
6. **后台任务恢复未验证**。`jobs` 表已建但未接线，无测试可测。
7. **macOS / Linux 未实测**。代码路径全用 `path.join` 与 `process.cwd()`，理论上跨平台，但只在 Windows 上跑过。

---

## 十一、如何复现

```bash
cd E:\AI-Projects\AI-Creator-Lab

npm install
npm run db:migrate
npm run db:seed

# 单元 / 集成（隔离临时库，不影响真实数据）
npm test

# 端到端（独立临时库 + 独立端口，跑完自动清理，不污染真实数据）
npm run build
npm run test:e2e:isolated

# 存储报告
npm run verify:storage
```
