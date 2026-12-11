# 安全说明 (SECURITY)

> 定位：**本地单用户工作台**。默认假设本机可信、使用者是自己人。
> 这不是一个多租户 SaaS，未做用户鉴权。若部署到公网，必须自行加认证层——这一点在文末「部署风险」中详述。
> 本文档只描述实际存在的机制，不含"计划中"的承诺。

---

## 一、密钥管理

### 密钥从不入库

`providers` 表的 `api_key_env` 字段存的是**环境变量名**（如 `OPENAI_API_KEY`），不是密钥本体。

```ts
// src/lib/ai/provider.ts
function readKey(envName: string): string | undefined {
  if (!envName) return undefined;
  const v = process.env[envName];
  return v && v.trim().length > 0 ? v.trim() : undefined;
}
```

密钥只存在于进程内存和操作系统环境变量中。数据库文件里没有、备份文件里没有。

### 密钥不进 Git

`.gitignore` 覆盖：

```
.env
.env.local
.env*.local
data/*.db
data/*.db-wal
data/*.db-shm
data/files/*
data/backups/*
```

数据库整个目录不进版本控制，即使将来误把密钥写进库里也不会提交出去。

### 导出时排除密钥

JSON 导出不含任何密钥字段。有专门测试守护这一条：

```
PASS  dump excludes secrets column
PASS  导出不含明文密钥            ← 端到端也验了一遍
```

### 前端只拿到布尔值

`/api/system` 返回的 provider 对象只带 `has_key: boolean`，从不返回密钥内容、也不返回环境变量值。

```ts
has_key: p.kind === "ollama" ? true : Boolean(process.env[p.api_key_env]?.trim())
```

---

## 二、外部内容作为不可信数据处理

这是本项目安全上最需要警惕的面，因为「AI 情报中心」会把**任意第三方 RSS 内容**拉进数据库。

### 2.1 已修复的真实漏洞：搜索片段 XSS

**这是实测发现的，不是理论推演。**

**发现过程**：审查 `global-search.tsx` 时注意到搜索高亮片段用了 `dangerouslySetInnerHTML`，而片段数据来自 `feed_items`（外部 RSS 内容）。

**验证漏洞存在**：往 `feed_items` 插入一条含 `<img src=x onerror=alert(1)>` 的记录，查询 FTS：

```
snippet 原始返回: {"snip":"…=alert(1)>«安全测试»标记"}
```

确认 FTS5 的 `snippet()` **只做匹配标记，完全不转义**。这段 HTML 会被原样注入搜索结果下拉框。

**修复**：服务端转义后再返回，只放行自己插入的 `<mark>` 标签。

```ts
// src/lib/asset/service.ts
export function highlightSnippet(raw: string): string {
  const escaped = raw.replace(/[&<>"']/g, (c) => HTML_ESCAPES[c] ?? c);
  return escaped.replace(/«/g, "<mark>").replace(/»/g, "</mark>");
}
```

**顺序关键**：先转义，再插入自己的标签。反过来会把攻击者的尖括号留成活的。

**修复后验证**：

| 输入 | 输出 |
|---|---|
| `<img src=x onerror=alert(1)>安全测试` | `&lt;img src=x onerror=alert(1)&gt;安全测试` |
| `<script>alert("xss")</script>` | `&lt;script&gt;alert(&quot;xss&quot;)&lt;/script&gt;` |
| `正常文本 «高亮» 结束` | `正常文本 <mark>高亮</mark> 结束` |
| `a & b "c" <d>` | `a &amp; b &quot;c&quot; &lt;d&gt;` |

**回归测试**（6 项，已加入 `npm test`）：

```
PASS  snippet escapes img tag
PASS  snippet keeps highlight markers
PASS  no other live tags survive      ← 除自建 <mark> 外无任何活标签
PASS  snippet escapes ampersand
PASS  snippet escapes quotes
PASS  snippet escapes tags
```

### 2.2 提示词注入的现状与局限

**已做的**：

- 采集到的外部内容**不会**被拼接进 system prompt。system prompt 是数据库里预先写死的固定文本，外部内容只作为 `user` 角色输入。
- 6 个 Agent 的 system prompt 都明确要求「不编造数据、论文、人名或链接；不确定就明确说不确定」。
- Agent 输出不直接落库为「事实」。知识卡有独立的 `confidence` 字段，新增默认 `unverified`，需人工核验后手动改。

**未做的（诚实说明）**：

- **没有显式的注入检测层**。没有对抓取内容做「忽略之前所有指令」这类模式的扫描或剥离。
- **没有输入长度硬截断之外的内容净化**。依赖的是"外部内容只进 user 角色 + 输出需人工确认"这两道结构性防线，而非内容过滤。
- 如果未来让 Agent 自动把外部内容整理成知识卡并自动标记为 `verified`，风险会显著上升。**当前设计明确禁止这样做**。

### 2.3 RSS 解析不执行代码

`src/lib/feeds/parser.ts` 是零依赖手写解析器，只做字符串切分与标签提取。

- 不使用 `eval` / `Function` / 任何动态执行
- 不使用 XML 外部实体解析（无 XXE 风险）
- 无链接的条目直接丢弃
- 抓取有 25 秒超时

---

## 三、数据完整性保护

这些不是安全边界，但是防止「自己的数据被自己搞坏」的关键约束。

| 机制 | 实现 | 违反时的行为 |
|---|---|---|
| 已发布资产不可覆盖 | `assets.is_locked` | `updateAsset` 返回 `needsVersion: true`，不写入 |
| 已发布资产不可删除 | 同上 | 拒绝删除 |
| 改已发布内容须新版本 | `newVersion()` | 新建行，`parent_id` 链到旧版，旧版永久保留 |
| 未发布资产不可录指标 | `addMetric` 校验 | 抛错 |
| 灵感原文不可被 AI 改写 | `ai_analysis_json` 独立列 | AI 无写 `raw_text` 的代码路径 |
| 备份不漏最新写入 | 先 WAL checkpoint 再复制 | 顺序固定，实测备份中 `.db-wal` 为 0 字节 |

---

## 四、网络行为

| 行为 | 说明 |
|---|---|
| 主动外连 | 仅在用户点击「抓取」时连 14 个公开 RSS 源；仅在用户点击 AI 按钮时连配置的模型 API |
| 无后台静默上报 | 无任何遥测、无分析 SDK、无崩溃上报 |
| 无自动轮询 | 不配置定时任务，不后台自动抓取 |
| 无自动发布 | **完全没有社交媒体发布功能**，只记录"已发布"状态字段 |
| 不绕过登录 | 只抓公开 feed，不模拟登录、不绕付费墙 |

---

## 五、部署风险（重要）

### 当前没有任何鉴权

所有 API 路由公开可访问。在本机 `localhost` 使用是合理的，因为：

- 只有本机进程能连
- 数据只在本机
- 单用户

**但如果出现以下情况，必须先加认证层**：

| 场景 | 风险 |
|---|---|
| 部署到公网服务器 | 任何人可读写你的全部数据 |
| 局域网内共享（`0.0.0.0` 绑定） | 同网段任何人可访问 |
| 用 ngrok / frp 等隧道暴露 | 等于公网暴露 |
| 多人共用一台机器 | 无用户隔离 |

最小可行加固：在 `middleware.ts` 加一个共享口令校验（HTTP Basic 或 cookie token），并对所有 `/api/*` 生效。

### 不要用 `next start -H 0.0.0.0`

默认绑定 localhost 是安全默认值。改成 `0.0.0.0` 前请先加鉴权。

---

## 六、已知安全局限（不做虚假承诺）

1. **无鉴权、无用户隔离**。见第五节。
2. **无 CSRF token**。API 使用 JSON body + 同源 `fetch`，现代浏览器下跨站表单难以伪造 JSON 请求，但这不等于设计了 CSRF 防护。加鉴权时应一并考虑。
3. **无速率限制**。本机使用无必要；公网部署必须加。
4. **无请求体大小限制的自定义实现**。依赖 Next.js 默认限制。
5. **SQL 全部使用参数化查询**，无字符串拼接。已审查 `src/db/index.ts` 的 `all/one/run` 均为 prepared statement。FTS 查询串做了双引号转义（`q.replace(/"/g, '""')`）。
6. **无依赖自动更新监控**。当前 `npm audit` 为 0 漏洞，但没有 Dependabot 之类的持续监控，需人工定期 `npm audit`。
7. **本地磁盘未加密**。数据库是明文 SQLite 文件。若设备丢失，数据可被直接读取。敏感场景需配合 BitLocker / FileVault。
8. **备份不含加密**。备份目录是明文副本，注意存放位置。

---

## 七、安全自检清单

定期或在修改安全相关代码后执行：

```bash
# 1. 依赖漏洞
npm audit

# 2. 确认密钥未入库
node -e "
const D=require('better-sqlite3');
const db=new D('./data/ai-creator-lab.db',{readonly:true});
const hits=db.prepare(\"SELECT key,value FROM settings WHERE value LIKE '%sk-%'\").all();
console.log('疑似密钥:', hits);
const p=db.prepare('SELECT name,api_key_env FROM providers').all();
console.log('供应商配置(应只有变量名):', p);
db.close();"

# 3. 确认无绝对路径硬编码
grep -rn "E:\\\\\|C:\\\\\|/Users/" src/ scripts/ *.ts *.json .npmrc 2>/dev/null || echo "无硬编码路径"

# 4. 确认 escapes
npm test | grep -i "snippet"

# 5. 确认存active路径全在项目盘
npm run verify:storage
```

---

## 八、报告安全问题

这是个人项目，无正式安全响应流程。若发现问题，直接改代码并跑 `npm test` + `npm run test:e2e`，确认无回归后提交。

发现真实漏洞时，请像本文档第二节那样**记录发现过程、验证方式、修复方案和回归测试**，而不是仅修复代码。理由：三个月后你（或另一个 AI agent）可能会问"这行为什么这么写"，注释和文档是唯一答案。
