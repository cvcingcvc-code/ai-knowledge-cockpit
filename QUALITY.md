# QUALITY.md — 模块质量健康度评分卡

> 定期维护各核心模块健康度，新会话优先修复 B/C 级模块；随模型迭代定期审计并精简过时约束。

| 模块路径 | 等级 | 函数覆盖率 | 架构合规 | 关键保障 |
| --- | :---: | :---: | :---: | --- |
| `src/lib/pipeline/*` (clean/extract/pii/score/structure/runner) | **A** | 96%–100% | 合规 | 9 段确定性管道 + 高危 PII 双重拦截 + 扩展名白名单 |
| `src/lib/telemetry/*` (bus/emit/deterministic/rich-graph) | **A** | 100% | 合规 | 比特级同帧确定性、零 `Math.random()`、自动密钥脱敏 |
| `src/lib/absorber/*` (kb-diff/kb-absorber) | **A** | 89%–100% | 合规 | 仅允许公开 GitHub 或本地归档、增量 Diff + 人工复核队列 |
| `src/lib/collectors/*` (style-analyzer/x-collector) | **A** | 89%–100% | 合规 | Style DNA 确定性拆解、PII 拦截、同 tweet_id 去重 |
| `src/components/telemetry/*` | **A-** | 视觉 QA | 合规 | 24 轮防重叠标注卡、60fps 导出抽帧验收、双皮肤切换 |
| `src/lib/ai/provider.ts` | **B+** | 75.9% | 合规 | 无 Key 诚实失败并记录 blocked，后续可补更多流式错误分支测试 |
| `src/db/*` (index/schema) | **A** | 88.5% | 合规 | WAL 模式、外键开启、FTS5 触发器同步、安全版本迁移 |
