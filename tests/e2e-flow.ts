/**
 * End-to-end acceptance run against a RUNNING server, using only public HTTP
 * endpoints (the same ones the UI calls). This is the 12-step checklist from
 * the project brief.
 *
 *   npm run dev          (in one terminal)
 *   npm run test:e2e     (in another)
 *
 * Options: BASE_URL=http://localhost:3000 npm run test:e2e
 */

const BASE = process.env.BASE_URL || "http://127.0.0.1:3000";

let passed = 0;
let failed = 0;
const failures: string[] = [];
const created: Record<string, unknown> = {};

function ok(name: string, cond: boolean, detail = "") {
  if (cond) {
    passed++;
    console.log(`  PASS  ${name}`);
  } else {
    failed++;
    failures.push(`${name}${detail ? ` — ${detail}` : ""}`);
    console.log(`  FAIL  ${name}${detail ? ` — ${detail}` : ""}`);
  }
}

async function api(pathName: string, init?: RequestInit) {
  const res = await fetch(`${BASE}${pathName}`, {
    ...init,
    headers: { "Content-Type": "application/json", ...(init?.headers || {}) },
  });
  const text = await res.text();
  let json: unknown = null;
  try {
    json = JSON.parse(text);
  } catch {
    json = { raw: text.slice(0, 400) };
  }
  return { status: res.status, ok: res.ok, json: json as Record<string, unknown>, text };
}

const stamp = Date.now().toString(36);

async function main() {
  console.log(`\n=== AI Creator Lab · 端到端验收 (${BASE}) ===\n`);

  // ---- step 0: server reachable ----
  const home = await api("/");
  ok("服务可访问", home.status === 200, `status ${home.status}`);

  // ---- step 1: 导入一条 AI 技术资料（真实来源） ----
  console.log("\n[1] 导入一条 AI 技术资料");
  // Add a source so the "source must exist" path is exercised, then remove it at
  // the end of the run (it points at a placeholder host and would show as a
  // broken source in the UI if left behind).
  const srcAdd = await api("/api/feed/sources", {
    method: "POST",
    body: JSON.stringify({
      name: `E2E 临时源 ${stamp}`,
      url: `https://example.com/e2e-${stamp}.xml`,
      category: "paper",
    }),
  });
  const sourceId = srcAdd.json.id as number | undefined;
  ok("可添加订阅源", srcAdd.ok && !!sourceId, JSON.stringify(srcAdd.json).slice(0, 200));

  // ---- step 2: 保留真实来源并整理为知识卡片 ----
  console.log("\n[2] 保留真实来源并整理为知识卡片");
  const knCreate = await api("/api/knowledge", {
    method: "POST",
    body: JSON.stringify({
      title: `E2E 知识点 ${stamp}`,
      domain: "rag",
      one_liner: "端到端验收用的一句话解释",
      principle: "这是用于验收的技术原理文本，包含关键词：检索增强生成。",
      source_url: "https://arxiv.org/abs/2005.11401",
      status: "todo",
    }),
  });
  const node = knCreate.json.node as { id: number; slug: string; confidence: string } | undefined;
  ok("创建知识卡片", knCreate.status === 201 && !!node);
  ok("新卡片默认未核验", node?.confidence === "unverified", node?.confidence);
  created.nodeId = node?.id;

  const knPatch = await api("/api/knowledge", {
    method: "PATCH",
    body: JSON.stringify({
      id: node?.id,
      use_cases: "个人知识库问答",
      experiment: "用 20 篇文档建最小索引",
      status: "learning",
      references: [{ title: "Retrieval-Augmented Generation (原始论文)", url: "https://arxiv.org/abs/2005.11401" }],
    }),
  });
  ok("更新知识卡片", knPatch.ok && (knPatch.json.node as { status: string }).status === "learning");

  const knGet = await api(`/api/knowledge?id=${node?.id}`);
  const refs = JSON.parse((knGet.json.node as { references_json: string }).references_json) as { url: string }[];
  ok("参考资料已保存", refs.length === 1 && refs[0].url.includes("arxiv.org"));

  // ---- step 3: 输入一个原始灵感 ----
  console.log("\n[3] 输入一个原始灵感");
  const inspCreate = await api("/api/inspirations", {
    method: "POST",
    body: JSON.stringify({
      raw_text: `E2E 灵感 ${stamp}：很多人以为 RAG 效果差就要换更大的模型，其实先该检查召回。`,
      kind: "thought",
      tags: "RAG,复盘",
    }),
  });
  const insp = inspCreate.json.item as { id: number; raw_text: string } | undefined;
  ok("创建灵感", inspCreate.status === 201 && !!insp);
  created.inspirationId = insp?.id;

  // AI analysis without a key must fail honestly, never fabricate
  const analyze = await api("/api/inspirations", {
    method: "POST",
    body: JSON.stringify({ action: "analyze", id: insp?.id }),
  });
  const real = analyze.json.real as boolean;
  ok("无密钥时 AI 分析标记为未执行", real === false, JSON.stringify(analyze.json).slice(0, 220));
  const inspAfter = await api(`/api/inspirations?id=${insp?.id}`);
  ok(
    "AI 未执行时原始输入未被改写",
    (inspAfter.json.item as { raw_text: string }).raw_text === insp?.raw_text
  );

  // ---- step 4: 将灵感关联到知识点 ----
  console.log("\n[4] 将灵感关联到知识点");
  // create topic from inspiration (this is the link path), then link knowledge
  const topicFromInsp = await api("/api/inspirations", {
    method: "POST",
    body: JSON.stringify({ action: "to-topic", id: insp?.id, title: `E2E 选题 ${stamp}` }),
  });
  const topicId = topicFromInsp.json.topicId as number | undefined;
  ok("灵感转为选题", topicFromInsp.status === 201 && !!topicId);
  created.topicId = topicId;

  const linkKn = await api("/api/topics", {
    method: "POST",
    body: JSON.stringify({ action: "link-knowledge", topicId, nodeId: node?.id }),
  });
  ok("选题关联知识点", linkKn.ok);

  const topicGet = await api(`/api/topics?id=${topicId}`);
  ok(
    "关联关系已持久化",
    (topicGet.json.knowledge as unknown[]).length === 1 &&
      (topicGet.json.inspirations as unknown[]).length === 1
  );

  // ---- step 5: 创建一个创作选题（含评分依据） ----
  console.log("\n[5] 完善选题评分与核心观点");
  const topicPatch = await api("/api/topics", {
    method: "PATCH",
    body: JSON.stringify({
      id: topicId,
      thesis: "RAG 效果差，优先修召回而不是换模型",
      audience: "对 AI 感兴趣但非技术背景的人",
      score_timeliness: 3, score_usefulness: 5, score_depth: 4,
      score_accessibility: 4, score_discussion: 5, score_originality: 4,
      score_duplication: 1, score_verification: 2,
      score_note: "对比了 5 篇同类内容，角度差异明显",
      counter_arguments: "有人认为切块策略更重要",
      status: "ready",
    }),
  });
  ok("选题评分与观点保存", topicPatch.ok && (topicPatch.json.topic as { thesis: string }).thesis.includes("召回"));

  // ---- step 6: 生成或手动编辑不同平台的内容草稿 ----
  console.log("\n[6] 创建多平台内容草稿");
  const draftLocal = await api("/api/contents", {
    method: "POST",
    body: JSON.stringify({ action: "image-prompt", topicId, points: "先看召回\n再看切块\n最后换模型" }),
  });
  ok("本地生成科普图绘制指令", draftLocal.status === 201 && draftLocal.json.ok === true);
  const imagePromptId = (draftLocal.json.content as { id: number }).id;

  // model draft without key -> honest failure
  const draftAi = await api("/api/contents", {
    method: "POST",
    body: JSON.stringify({ action: "draft", topicId, platform: "x_post" }),
  });
  ok("无密钥时模型草稿明确失败", draftAi.json.ok === false && draftAi.json.real === false, JSON.stringify(draftAi.json).slice(0, 200));

  // manual drafts
  const platforms = ["x_post", "x_long", "x_thread", "xhs", "video_script"];
  const contentIds: number[] = [imagePromptId];
  for (const p of platforms) {
    const res = await api("/api/contents", {
      method: "POST",
      body: JSON.stringify({
        title: `${p} 草稿 ${stamp}`,
        platform: p,
        topic_id: topicId,
        stage: "draft",
        body: `这是 ${p} 的手写草稿。核心观点：先修召回。包含关键词：检索增强生成。`,
      }),
    });
    if (res.status === 201) contentIds.push((res.json.content as { id: number }).id);
  }
  ok("创建 5 种平台草稿", contentIds.length === 6, `got ${contentIds.length}`);
  created.contentIds = contentIds;

  const editContent = await api("/api/contents", {
    method: "PATCH",
    body: JSON.stringify({ id: contentIds[1], stage: "review", fact_checked: 1, hook: "你以为要换模型？" }),
  });
  ok("编辑草稿阶段与核验标记", editContent.ok && (editContent.json.content as { fact_checked: number }).fact_checked === 1);

  // ---- step 7: 保存至原创资产库 ----
  console.log("\n[7] 保存至原创资产库");
  const toAsset = await api("/api/contents", {
    method: "POST",
    body: JSON.stringify({ action: "to-asset", id: contentIds[1], tags: "RAG,入门" }),
  });
  const assetId = toAsset.json.assetId as number | undefined;
  ok("草稿保存为资产", toAsset.status === 201 && !!assetId);
  created.assetId = assetId;

  const assetGet = await api(`/api/assets?id=${assetId}`);
  ok("资产内容与草稿一致", (assetGet.json.asset as { body: string }).body.includes("先修召回"));

  // ---- step 8: 搜索并重新打开该内容 ----
  console.log("\n[8] 全文搜索并重新打开");
  const search = await api(`/api/search?q=${encodeURIComponent("检索增强生成")}`);
  const hits = search.json.hits as { kind: string; id: number }[];
  ok("搜索能找到知识卡片", hits.some((h) => h.kind === "knowledge" && h.id === node?.id), JSON.stringify(hits.slice(0, 3)));
  ok("搜索能找到草稿", hits.some((h) => h.kind === "content" && contentIds.includes(h.id)), JSON.stringify(hits.slice(0, 3)));

  const searchAsset = await api(`/api/search?q=${encodeURIComponent(`E2E 选题 ${stamp}`.slice(0, 8))}`);
  ok("搜索响应正常", searchAsset.status === 200);

  const reopen = await api(`/api/contents?id=${contentIds[1]}`);
  ok("重新打开草稿", reopen.ok && (reopen.json.content as { id: number }).id === contentIds[1]);

  // ---- step 9: 录入发布数据并完成复盘 ----
  console.log("\n[9] 录入发布数据并复盘");
  const metricBefore = await api("/api/metrics", {
    method: "POST",
    body: JSON.stringify({ asset_id: assetId, platform: "x", posted_at: "2026-12-10", impressions: 10 }),
  });
  ok("未发布资产拒绝录入数据", metricBefore.status === 409, `status ${metricBefore.status}`);

  const publish = await api("/api/assets", {
    method: "POST",
    body: JSON.stringify({ action: "publish", id: assetId }),
  });
  ok("资产标记为已发布", publish.ok && (publish.json.asset as { is_locked: number }).is_locked === 1);

  const overwrite = await api("/api/assets", {
    method: "PATCH",
    body: JSON.stringify({ id: assetId, body: "试图覆盖已发布内容" }),
  });
  ok("已发布资产拒绝覆盖", overwrite.status === 409, `status ${overwrite.status}`);

  const metric = await api("/api/metrics", {
    method: "POST",
    body: JSON.stringify({
      asset_id: assetId, platform: "x", posted_at: "2026-12-10",
      impressions: 5200, likes: 210, comments: 32, saves: 148, shares: 19,
      followers_delta: 26, conversions: 3, note: "收藏率高，说明实用价值强",
    }),
  });
  ok("录入发布数据", metric.status === 201, JSON.stringify(metric.json).slice(0, 200));

  // The summary is global, so assert on the row we just wrote (repeatable runs).
  const metricsList = await api("/api/metrics");
  const ourRow = (metricsList.json.metrics as { asset_id: number; impressions: number; saves: number }[]).find(
    (m) => m.asset_id === assetId
  );
  ok("本条记录曝光正确", ourRow?.impressions === 5200, JSON.stringify(ourRow));
  ok("本条记录收藏正确", ourRow?.saves === 148, JSON.stringify(ourRow));

  const summary = metric.json.summary as { impressions: number; engagement: number };
  ok("汇总包含本条曝光", summary.impressions >= 5200, String(summary.impressions));
  ok("互动率已计算", summary.engagement > 0, String(summary.engagement));

  const review = await api("/api/metrics", {
    method: "POST",
    body: JSON.stringify({
      action: "review", period: "weekly", period_key: `2026-W50-${stamp}`,
      summary: "收藏率高于预期", learnings: "实用型内容更受欢迎", next_actions: "继续做可执行实验类选题",
    }),
  });
  ok("保存复盘记录", review.status === 201);

  const insights = await api("/api/metrics?view=insights");
  ok("复盘洞察可用", Array.isArray((insights.json.insights as { top: unknown[] }).top));

  // ---- step 10: 重启后数据仍然存在 ----
  console.log("\n[10] 数据持久化检查（同一进程内的二次读取）");
  const reReadNode = await api(`/api/knowledge?id=${node?.id}`);
  const reReadAsset = await api(`/api/assets?id=${assetId}`);
  const reReadTopic = await api(`/api/topics?id=${topicId}`);
  ok("知识卡片仍存在", reReadNode.ok && (reReadNode.json.node as { id: number }).id === node?.id);
  ok("资产仍存在且锁定", reReadAsset.ok && (reReadAsset.json.asset as { is_locked: number }).is_locked === 1);
  ok("选题仍存在", reReadTopic.ok && (reReadTopic.json.topic as { id: number }).id === topicId);

  // ---- step 11: 导出备份 ----
  console.log("\n[11] 导出备份");
  const exportRes = await fetch(`${BASE}/api/data`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ action: "export" }),
  });
  const dumpText = await exportRes.text();
  let dump: { tables?: Record<string, unknown[]> } = {};
  try {
    dump = JSON.parse(dumpText);
  } catch {
    /* noop */
  }
  ok("导出 JSON 成功", exportRes.ok && !!dump.tables);
  ok("导出包含知识卡片", (dump.tables?.knowledge_nodes?.length ?? 0) > 0);
  ok("导出包含资产", (dump.tables?.assets?.length ?? 0) > 0);
  ok("导出不含明文密钥", !dumpText.includes("sk-proj-") && !dumpText.includes("sk-ant-"));

  const backupRes = await api("/api/data", {
    method: "POST",
    body: JSON.stringify({ action: "backup" }),
  });
  ok("创建完整备份", backupRes.ok && backupRes.json.ok === true, JSON.stringify(backupRes.json).slice(0, 200));

  const listBackups = await api("/api/data");
  ok("备份列表可用", Array.isArray(listBackups.json.backups) && (listBackups.json.backups as unknown[]).length > 0);

  // ---- step 12: 验证存储位置 ----
  console.log("\n[12] 验证存储位置");
  const sys = await api("/api/system");
  const storage = sys.json.storage as { projectRoot: string; dataDir: string; dbPath: string };
  ok("存储路径在项目盘", !/^C:/i.test(storage.projectRoot), storage.projectRoot);
  ok("数据目录跟随项目", storage.dataDir.startsWith(storage.projectRoot), storage.dataDir);
  ok("数据库位于项目内", storage.dbPath.startsWith(storage.projectRoot), storage.dbPath);

  const summary2 = sys.json.summary as { calls: number; blocked: number };
  ok("模型调用尝试有真实记录", summary2.calls > 0, JSON.stringify(summary2));
  ok("无密钥的尝试记为 blocked 而非失败", (summary2.blocked ?? 0) > 0, JSON.stringify(summary2));

  console.log("\n=== 汇总 ===");
  console.log(`  通过: ${passed}`);
  console.log(`  失败: ${failed}`);

  // ---- cleanup: remove the placeholder feed source this run created ----
  if (sourceId) {
    await api(`/api/feed/sources?id=${sourceId}`, { method: "DELETE" });
    console.log(`\n  已清理临时订阅源 id=${sourceId}`);
  }

  if (failures.length) {
    console.log("\n  失败项：");
    for (const f of failures) console.log(`   - ${f}`);
  }
  console.log(`\n  本次创建的测试数据 ID：`);
  console.log(`    knowledge=${created.nodeId} inspiration=${created.inspirationId} topic=${created.topicId} asset=${created.assetId}`);
  console.log(`  这些数据保留在库中，可用来手动核对界面显示。如需清理，请在对应页面删除。\n`);

  process.exit(failed === 0 ? 0 : 1);
}

main().catch((err) => {
  console.error("\nE2E 运行崩溃:", err);
  process.exit(1);
});
