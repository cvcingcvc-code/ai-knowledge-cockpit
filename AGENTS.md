# AGENTS.md — AI Knowledge Cockpit 入口路由规范

> 本文件遵循 Harness Engineering 渐进式披露原则（控制在 90 行内）：顶部放核心硬约束与一键验收命令，中部指向模块文档，底部放会话清洁退出检查单。

## 1. 系统定位与技术栈
- **定位**：100% 真实 SQLite 驱动的个人 AI 知识驾驶舱（9 段确定性清洗 + PII 闸门 + 3D 水彩星云遥测 + X 风格雷达 + 外部知识库吸收 + 60fps 视频导出）。
- **技术栈**：Next.js 15 (`App Router`) · React 19 · TypeScript · Tailwind CSS · `better-sqlite3@13.2.0` (Node 24) · FTS5 · Playwright。

## 2. 不可违反的全局硬约束（TOP PRIORITY）
1. **严禁 C 盘写入**：所有代码、数据库、npm 缓存、临时目录与导出视频必须在 E 盘（`E:\Projects\.cache\` 与 `E:\Projects\ai-knowledge-cockpit\`）。
2. **源教程库绝对只读**：绝不修改 `E:\Projects\AI-Learning-Lab-` 内任何文件。
3. **零假数据与确定性红线**：严禁在遥测渲染路径使用 `Math.random()` 或伪造虚假指标；所有节点、边、字节数与日志必须源自 SQLite 与源仓库真实数据。
4. **隐私与安全闸门**：高危 PII（API Key / 身份证 / 密钥）在任何入口与复核编辑阶段均强制拦截；严禁客户端传参覆盖本地目录路径。
5. **WIP=1 切片纪律**：一次只推进一个可验证功能切片，核心功能端到端验证通过前禁止顺手重构无关模块。

## 3. 一键验收命令（PowerShell 5.1，禁止 `&&`）
```powershell
$env:npm_config_cache="E:\Projects\.cache\npm"; $env:TEMP="E:\Projects\.cache\tmp"; $env:TMP="E:\Projects\.cache\tmp"
$env:AI_LAB_DATA_DIR="E:\Projects\ai-knowledge-cockpit\data-dev"; $env:AI_LEARNING_LAB_DIR="E:\Projects\AI-Learning-Lab-"

npx tsc --noEmit           # 1. 静态类型零报错
npm run test:coverage      # 2. 隔离库全量单测 + V8 覆盖率 (>= 90% 函数覆盖)
npm run build              # 3. Next.js 生产构建
npm run build:netlify      # 4. 同步构建 Netlify 静态驾驶舱包
```

## 4. 专题文档路由（按需加载）
- 触碰数据库 Schema、SQL 查询、FTS5 迁移 → 必读 `src/db/CONSTRAINTS.md`
- 触碰清洗/去重/PII/外部吸收管道 → 必读 `src/lib/pipeline/CONSTRAINTS.md`
- 了解当前会话进度与下一步 → 必读 `PROGRESS.md`
- 查看各模块质量健康度与覆盖率基线 → 必读 `QUALITY.md`

## 5. 会话退出清洁检查单（BOTTOM PRIORITY — 缺一不算完成）
- [ ] `npx tsc --noEmit` 零报错
- [ ] `npm run test:coverage` 全部 PASS，无跳过或删除既有断言
- [ ] `npm run build`（若改前端同步 `npm run build:netlify`）通过
- [ ] 无临时调试残留文件、无 `console.log` 垃圾与 C 盘产物
- [ ] 更新 `PROGRESS.md` 并提交原子 Git commit
