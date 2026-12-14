# src/lib/pipeline/CONSTRAINTS.md — 清洗与隐私闸门硬约束

1. **高危 PII 零泄露**：
   - `scanPii()` 命中 `blocked`（API Key / 令牌 / 私钥 / 身份证）的条目，状态强制落为 `blocked`，严禁被 `approveIngestItem()` 批准入库。
   - 人工复核提交 `editedText` 时必须执行**二次 PII 扫描**。
   - 所有写入 `pipeline_events.message` 的文本必须经过 `redactText()` 脱敏。
2. **文件安全边界**：
   - 仅允许白名单文本/文档扩展名（`.md / .txt / .html / .json / .markdown`），二进制与未支持格式（如 `.pdf`）必须落为 `blocked`。
   - 原件落盘文件名必须清洗特殊字符并断言路径位于 data 目录边界内，防路径穿越。
3. **去重确定性**：内容去重统一基于规范化文本的 SHA-256 哈希，禁止依赖时间戳或随机数。
