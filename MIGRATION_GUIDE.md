# 迁移指南 (MIGRATION_GUIDE)

本项目从设计上就要求「可整目录搬到另一台电脑继续用」。本文档描述实际操作流程，以及在真实迁移测试中发现并修掉的问题。

---

## 一、迁移设计的核心原则

只有一条：**没有任何东西依赖绝对路径。**

| 依赖项 | 实现方式 |
|---|---|
| 数据目录 | `process.cwd()` 派生，自动跟随项目位置 |
| 数据库文件 | `DATA_DIR/ai-creator-lab.db` |
| 附件路径 | DB 内只存**相对路径**，读写时转换 |
| npm 缓存 | `.npmrc` 用相对路径 `./.caches/npm` |
| 构建产物 | `.next/` 在项目内 |

因此**把整个项目目录拷走就等于完成迁移**，无需改任何配置文件。

---

## 二、迁移到另一台电脑

### 情况 A：想连历史数据一起搬走（推荐）

```bash
# ── 旧机器 ──
# 1. 停掉服务（Ctrl+C）
# 2. 创建备份（会先做 WAL checkpoint，保证数据完整）
npm run backup

# 3. 确认备份内容
ls data/backups/backup-*/
# 应看到：ai-creator-lab.db / .db-shm / .db-wal(0字节) / files/

# 4. 打包（可直接打包整个项目，也可只打包必要部分）
```

打包时**不需要**包含这些（可用时自动重建）：

```
node_modules/     # 407 MB，新机器 npm install 重建
.next/            # 118 MB，构建产物
.caches/          # 444 MB，npm 缓存
```

**建议打包**：

```
你的项目目录/
├── src/              # 源码
├── scripts/          # 脚本
├── tests/            # 测试
├── data/             # ★ 数据（必须带）
├── package.json
├── package-lock.json
├── .npmrc
├── next.config.ts
├── tsconfig.json
├── tsconfig.scripts.json
├── tailwind.config.ts
├── postcss.config.js
├── start.bat
└── *.md              # 文档
```

```bash
# ── 新机器 ──
# 1. 装 Node.js 18.18+（推荐 20 LTS 或 22）
node -v

# 2. 放到目标路径（任意盘、任意目录名都行）
#    例如 D:\Projects\AI-Creator-Lab

# 3. 安装依赖
cd D:\Projects\AI-Creator-Lab
npm install

# 4. 启动（Windows 可双击 start.bat）
npm run dev
```

打开 <http://localhost:3000>，历史数据应全部在。

### 情况 B：全新开始，不带历史数据

跳过打包 `data/` 的步骤，在新机器上：

```bash
npm install
npm run db:migrate   # 建空库
npm run db:seed      # 写入 14 个订阅源 + 6 Agent + 知识骨架
npm run dev
```

---

## 三、换盘（同一台电脑）

比如从 `E:\` 搬到 `D:\`：

```bash
# 1. 停服务
# 2. 整个目录剪切到新位置
# 3. 进新目录
cd D:\AI-Projects\AI-Creator-Lab

# 4. 验证所有路径都指向新位置
npm run verify:storage

# 5. 启动
npm run dev
```

`verify:storage` 应输出：

```json
{
  "ok": true,
  "storage": { "projectRoot": "D:\\AI-Projects\\AI-Creator-Lab", ... },
  "projectDrive": "D:",
  "systemDriveViolations": []
}
```

**无需重装依赖**，`node_modules` 随目录一起移动即可（`better-sqlite3` 是预编译二进制，不绑路径）。若移动后报原生模块错误，删掉 `node_modules` 重装即可。

---

## 四、从备份恢复

### 方式 1：整目录恢复（最简单）

```bash
# 停服务
rm -rf data/backups/backup-<时间戳>/   # 不，别删这个
```

正确做法：

```bash
# 1. 停服务
# 2. 备份当前的库（防止误操作丢掉现在的东西）
cp data/ai-creator-lab.db data/ai-creator-lab.db.before-restore

# 3. 用备份覆盖
cp data/backups/backup-2026-12-11T15-56-52-920Z/ai-creator-lab.db data/ai-creator-lab.db

# 4. 删掉可能残留的 WAL/SHM（旧库的日志不能配新库）
rm -f data/ai-creator-lab.db-wal data/ai-creator-lab.db-shm

# 5. 启动
npm run dev
```

### 方式 2：JSON 导入（可跨版本、可选择性）

在「设置」页使用导入功能，或调接口：

```bash
curl -X POST http://localhost:3000/api/data \
  -H "Content-Type: application/json" \
  -d @export.json
```

导入行为：`INSERT OR REPLACE` 逐表写入，完成后自动 `rebuildFts()` 重建全文索引。**不删除**导出文件中没有的记录（是合并，不是覆盖）。

### 方式 3：命令行备份脚本

```bash
npm run backup
```

在 `data/backups/` 下生成带时间戳的快照。

---

## 五、真实迁移测试记录（2026-12-11）

不是理论推演，是实际跑过的完整流程。

| 步骤 | 操作 | 结果 |
|---|---|---|
| 1 | `POST /api/data {action:"backup"}` | 4.55 MB / 3 文件 |
| 2 | 检查备份内 `.db-wal` | **0 字节** → checkpoint 在复制前执行 ✅ |
| 3 | 复制源码到 `E:\AI-Migration-Test`（排除 node_modules/.next/data/.caches） | 成功 |
| 4 | 扫描源码硬编码路径 | 业务代码 0 处；**发现 `.npmrc` 硬编码 → 已修复** |
| 5 | 新目录 `npm install` | 266 包 / 约 1 分钟 |
| 6 | 验证 npm 缓存位置 | `E:\AI-Migration-Test\.caches\npm`（109 MB），未污染原项目 ✅ |
| 7 | 放备份 DB 到新目录 `data/` | 成功 |
| 8 | `npm run build` | 成功 |
| 9 | `PORT=3100 npm run start` | HTTP 200 |
| 10 | `/api/system` 路径检查 | 全部指向新根目录 ✅ |
| 11 | 中文检索「注意力」 | 命中 2 条，带高亮 ✅ |
| 12 | 订阅源列表 | 14 条，PyTorch 地址为修正后新地址 ✅ |
| 13 | 数据计数比对 | 297/16/4/4/24/4/4/4/6 全部一致 ✅ |
| 14 | 清理测试目录 | 已删除 |

### 测试发现并修复的问题

**`.npmrc` 硬编码绝对路径**

原内容：

```ini
cache=E:\AI-Projects\AI-Creator-Lab\.caches\npm
tmp=E:\AI-Projects\AI-Creator-Lab\.caches\npm-tmp
```

换机器后这个路径不存在，npm 会报错或静默回退到 `C:\Users\...\AppData\Local\npm-cache`，造成两个后果：迁移失败 + 把缓存写到系统盘（违反项目硬约束）。

修复为相对路径：

```ini
cache=./.caches/npm
tmp=./.caches/npm-tmp
```

npm 会相对项目根解析。实测在主项目和新目录都正确落到各自的 `.caches/` 下。

**这个 bug 只有真正做一次迁移才会暴露**——在本机跑一万次都不会有问题。

---

## 六、环境变量覆盖（特殊场景）

如果必须把数据放在项目目录之外（例如数据盘与代码盘分离）：

```bash
set AI_LAB_DATA_DIR=D:\AILabData
set AI_LAB_DB_PATH=D:\AILabData\ai-creator-lab.db
```

优先级：环境变量 > 项目内默认路径。

⚠️ 注意：使用绝对路径环境变量后，DB 内仍只存相对路径，因此数据目录本身可以单独移动，但要在新位置重设环境变量。

---

## 七、常见问题

### `better-sqlite3` 报错 "invalid ELF header" 或 "was compiled against a different Node.js version"

Node 版本变了，原生模块需要重装：

```bash
rm -rf node_modules
npm install
```

### 启动后数据是空的

检查 `data/` 目录是否跟过来了：

```bash
ls data/ai-creator-lab.db
npm run verify:storage    # 看 dbPath 指向哪
```

如果 `dbPath` 指向意料之外的位置，检查是否设了 `AI_LAB_DATA_DIR` 环境变量。

### 中文搜索搜不到

- 查询至少 **3 个字符**才能走 FTS（trigram 分词器限制）
- 2 个字符会自动降级为 `LIKE '%x%'`，也能搜到，但慢一些
- 若完全搜不到，检查索引是否重建：重启服务会自动处理，或导入数据时最后一步会 `rebuildFts()`

### 备份文件里 `.db-wal` 不是 0 字节

说明备份时 checkpoint 没成功（通常因为有其他进程占着数据库）。停掉所有服务后重新 `npm run backup`。

### 端口 3000 被占用

```bash
set PORT=3100
npm run start
```

### 迁移后 npm 缓存还是写到了 C 盘

检查 `.npmrc` 是否存在且内容是相对路径：

```bash
cat .npmrc
npm config get cache    # 应输出 <项目路径>\.caches\npm
```

若 `npm config get cache` 输出 `C:\Users\...\AppData\...`，说明 `.npmrc` 没被读到（可能在错误的目录执行）或被子目录配置覆盖。

---

## 八、迁移检查清单

搬完后依次确认：

- [ ] `npm install` 无报错
- [ ] `npm run verify:storage` 输出 `ok: true`、`systemDriveViolations: []`
- [ ] `npm config get cache` 指向项目内 `.caches/npm`
- [ ] `npm run build` 成功
- [ ] `npm run start` 后 `/api/system` 返回 200
- [ ] 打开首页能看到历史数据
- [ ] 中文搜索能命中
- [ ] 「情报中心」订阅源数量正确、地址可访问
- [ ] `npm test` 全部通过（隔离临时库，不动真实数据）
- [ ] 「设置」页能看到 agent 配置（若用环境变量方式管密钥，需在新机器重新设）
