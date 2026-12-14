# src/db/CONSTRAINTS.md — 数据库局部硬约束

1. **关系表列名**：`knowledge_relations` 的关系类型列名为 `kind`（不是 `relation_type` 或 `relation`）；查询输出给前端时必须显式写 `kind AS relation_type`。
2. **禁止裸 `JSON.parse`**：读取所有 `*_json` 列必须使用 `src/lib/safe-json.ts` 的 `safeJsonParse`，防止坏数据拖垮服务端渲染。
3. **外键与事务**：始终保持 `PRAGMA foreign_keys = ON`；批量写入与迁移必须在事务内原子执行。
4. **隔离测试库**：任何自动化测试必须通过 `AI_LAB_DATA_DIR` 指向 `E:\Projects\.cache\tmp\` 下的临时目录，严禁污染 `data-dev/`。
5. **只读兼容**：新增列必须通过幂等迁移函数检测 `PRAGMA table_info` 后再 `ALTER TABLE`，不得破坏历史库启动。
