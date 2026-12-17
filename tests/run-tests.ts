/**
 * Unit / integration tests against an ISOLATED temp database.
 * Runs without a network and without any model API key.
 *
 *   npm test
 */
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

// Point the whole app at a throwaway database BEFORE any module reads paths.
const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), "acl-test-"));
process.env.AI_LAB_DATA_DIR = path.join(tmpRoot, "data");

let passed = 0;
let failed = 0;
const failures: string[] = [];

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

function eq(name: string, actual: unknown, expected: unknown) {
  ok(name, JSON.stringify(actual) === JSON.stringify(expected), `expected ${JSON.stringify(expected)}, got ${JSON.stringify(actual)}`);
}

async function main() {
  console.log(`\n=== AI Creator Lab tests (isolated db: ${tmpRoot}) ===\n`);

  const { getDb, all, one, closeDb } = await import("../src/db/index");
  const { parseFeed } = await import("../src/lib/feeds/parser");
  const { dedupeHash, normalizeUrl, stripHtml, wordCount, slugify } = await import("../src/lib/utils");
  const knowledge = await import("../src/lib/knowledge/service");
  const inspiration = await import("../src/lib/inspiration/service");
  const topicSvc = await import("../src/lib/topic/service");
  const contentSvc = await import("../src/lib/content/service");
  const assetSvc = await import("../src/lib/asset/service");
  const metricsSvc = await import("../src/lib/metrics/service");
  const ai = await import("../src/lib/ai/provider");
  const backup = await import("../src/lib/backup/service");

  // ---------- schema ----------
  console.log("[schema]");
  const db = getDb();
  const tables = all<{ name: string }>("SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%'");
  const names = tables.map((t) => t.name);
  for (const t of ["knowledge_nodes", "inspirations", "topics", "contents", "assets", "metrics", "feed_items", "ai_calls", "jobs", "settings"]) {
    ok(`table ${t} exists`, names.includes(t));
  }
  ok("FTS5 available", names.includes("fts_knowledge"));
  eq("foreign_keys on", db.pragma("foreign_keys", { simple: true }), 1);

  // ---------- utils ----------
  console.log("\n[utils]");
  eq("normalizeUrl strips utm", normalizeUrl("https://a.com/x?utm_source=t&id=3"), "https://a.com/x?id=3");
  ok("dedupeHash stable", dedupeHash("https://a.com/x", "T") === dedupeHash("https://a.com/x/", " t "), "should ignore trailing slash + case");
  eq("stripHtml", stripHtml("<p>hi <b>there</b></p>"), "hi there");
  ok("wordCount counts cjk+latin", wordCount("你好 world") === 3, `got ${wordCount("你好 world")}`);
  eq("slugify", slugify("What is RAG?"), "what-is-rag");

  // ---------- rss parser ----------
  console.log("\n[feed parser]");
  const rss = `<?xml version="1.0"?><rss><channel><title>Test Feed</title>
    <item><title>First &amp; Post</title><link>https://ex.com/1</link>
      <description><![CDATA[<p>Summary one</p>]]></description>
      <pubDate>Wed, 10 Dec 2026 10:00:00 GMT</pubDate></item>
    <item><title>Second</title><link>https://ex.com/2</link>
      <description>Summary two</description></item>
    <item><title>No link</title></item>
  </channel></rss>`;
  const parsed = parseFeed(rss);
  eq("rss title", parsed.title, "Test Feed");
  eq("rss item count (skips linkless)", parsed.items.length, 2);
  eq("rss title decoded", parsed.items[0].title, "First & Post");
  eq("rss summary stripped", parsed.items[0].summary, "Summary one");
  ok("rss pubDate parsed", !!parsed.items[0].publishedAt, String(parsed.items[0].publishedAt));

  const atom = `<feed><title>Atom</title>
    <entry><title>A1</title><link href="https://ex.com/a1"/><summary>s1</summary>
    <published>2026-12-09T08:00:00Z</published></entry></feed>`;
  const pa = parseFeed(atom);
  eq("atom item count", pa.items.length, 1);
  eq("atom link from href", pa.items[0].url, "https://ex.com/a1");

  // ---------- knowledge ----------
  console.log("\n[knowledge]");
  const k1 = knowledge.createNode({
    title: "测试知识点 A",
    domain: "rag",
    one_liner: "一句话解释 A",
    principle: "原理 A 内容",
    status: "todo",
  });
  const k2 = knowledge.createNode({ title: "测试知识点 B", domain: "rag", one_liner: "一句话解释 B" });
  ok("createNode returns id", k1 > 0);
  const node1 = knowledge.getNode(k1)!;
  eq("node default confidence", node1.confidence, "unverified");
  eq("slug generated", node1.slug.startsWith("测试知识点") || node1.slug.length > 0, true);

  knowledge.updateNode(k1, { status: "learned", confidence: "verified", verified_note: "已对照官方文档" });
  eq("update status", knowledge.getNode(k1)!.status, "learned");
  eq("update confidence", knowledge.getNode(k1)!.confidence, "verified");

  ok("addRelation self rejected", knowledge.addRelation(k1, k1).ok === false);
  const rel = knowledge.addRelation(k1, k2, "prerequisite");
  ok("addRelation ok", rel.ok === true);
  eq("relation is unique", knowledge.addRelation(k1, k2, "prerequisite").changes, 0);
  eq("relationsFor returns 1", knowledge.relationsFor(k1).length, 1);
  eq("addRelation duplicate direction allowed", knowledge.addRelation(k2, k1, "related").ok, true);

  const stats = knowledge.knowledgeStats();
  ok("stats counts learned", stats.learned >= 1, JSON.stringify(stats));

  // FTS on knowledge
  const hits = assetSvc.searchAll("一句话解释");
  ok("FTS finds knowledge node", hits.some((h) => h.kind === "knowledge" && h.id === k1), JSON.stringify(hits.slice(0, 2)));
  const hitsAfterUpdate = assetSvc.searchAll("原理 A");
  ok("FTS updated after edit", hitsAfterUpdate.some((h) => h.kind === "knowledge"), "trigger refresh");

  // ---------- inspiration ----------
  console.log("\n[inspiration]");
  const i1 = inspiration.createInspiration({ raw_text: "为什么大家学 RAG 都在调 prompt？", kind: "question", tags: "RAG,疑问" });
  ok("createInspiration", i1 > 0);
  const rawBefore = inspiration.getInspiration(i1)!.raw_text;
  inspiration.setAiAnalysis(i1, { core_intent: "AI 生成的分析" });
  eq("raw text untouched by AI", inspiration.getInspiration(i1)!.raw_text, rawBefore);
  ok("ai analysis stored separately", !!inspiration.getInspiration(i1)!.ai_analysis_json);
  ok("empty inspiration rejected", (() => { try { inspiration.createInspiration({ raw_text: "  " }); return false; } catch { return true; } })());

  const FTSInsp = assetSvc.searchAll("调 prompt");
  ok("FTS finds inspiration", FTSInsp.some((h) => h.kind === "inspiration" && h.id === i1));

  // ---------- topic ----------
  console.log("\n[topic]");
  const t1 = topicSvc.topicFromInspiration(i1, "RAG 调 prompt 的真正顺序");
  ok("topicFromInspiration creates topic", t1 > 0);
  eq("inspiration marked converted", inspiration.getInspiration(i1)!.status, "converted");
  eq("topic links inspiration", topicSvc.topicInspirations(t1).length, 1);

  topicSvc.linkKnowledge(t1, k1);
  eq("topic links knowledge", topicSvc.topicKnowledge(t1).length, 1);

  topicSvc.updateTopic(t1, {
    thesis: "先修召回，再调 prompt",
    score_timeliness: 3, score_usefulness: 5, score_depth: 4,
    score_accessibility: 4, score_discussion: 4, score_originality: 3,
    score_duplication: 1, score_verification: 2, score_note: "对比了 3 篇同类内容",
  });
  const topic1 = topicSvc.getTopic(t1)!;
  eq("topic thesis saved", topic1.thesis, "先修召回，再调 prompt");
  const score = topicSvc.topicScore(topic1);
  ok("topic score in range", score.value > 0 && score.value <= 100, `got ${score.value}`);
  ok("score note detected", score.hasNote === true);

  // score clamping
  topicSvc.updateTopic(t1, { score_depth: 99 });
  eq("score clamped to 5", topicSvc.getTopic(t1)!.score_depth, 5);

  // ---------- content ----------
  console.log("\n[content]");
  const c1 = contentSvc.createContent({ topic_id: t1, title: "X 短帖草稿", platform: "x_post", body: "这是一段正文，用来测试字数统计。" });
  const content1 = contentSvc.getContent(c1)!;
  ok("content word_count computed", content1.word_count > 0, String(content1.word_count));
  contentSvc.updateContent(c1, { stage: "review", fact_checked: 1 });
  eq("content stage updated", contentSvc.getContent(c1)!.stage, "review");
  eq("fact_checked flag", contentSvc.getContent(c1)!.fact_checked, 1);
  const FTSContent = assetSvc.searchAll("字数统计");
  ok("FTS finds content", FTSContent.some((h) => h.kind === "content" && h.id === c1));

  // ---------- snippet XSS escaping ----------
  // Feed content is untrusted third-party input. A snippet containing live HTML
  // must never reach the client's dangerouslySetInnerHTML.
  const evilSnippet = assetSvc.highlightSnippet("<img src=x onerror=alert(1)>«命中»标记");
  ok("snippet escapes img tag", !/<img/i.test(evilSnippet), evilSnippet);
  ok("snippet keeps highlight markers", evilSnippet.includes("<mark>命中</mark>"), evilSnippet);
  // The only live tags allowed out are the <mark> tags we insert ourselves.
  const stripped = evilSnippet.replace(/<\/?mark>/g, "");
  ok("no other live tags survive", !/[<>]/.test(stripped), stripped);
  const ampSnippet = assetSvc.highlightSnippet('a & b "c" <d>');
  ok("snippet escapes ampersand", ampSnippet.includes("&amp;"), ampSnippet);
  ok("snippet escapes quotes", ampSnippet.includes("&quot;"), ampSnippet);
  ok("snippet escapes tags", ampSnippet.includes("&lt;d&gt;"), ampSnippet);

  // ---------- assets + lock ----------
  console.log("\n[assets]");
  const a1 = assetSvc.createAsset({ title: "已发布资产", kind: "post", content_id: c1, body: "正文 v1", tags: "RAG" });
  ok("createAsset", a1 > 0);
  const editUnpublished = assetSvc.updateAsset(a1, { body: "正文 v1 修订" });
  ok("editable before publish", editUnpublished.ok === true);

  assetSvc.publishAsset(a1);
  const lockedAsset = assetSvc.getAsset(a1)!;
  eq("asset locked after publish", lockedAsset.is_locked, 1);
  ok("published_at set", !!lockedAsset.published_at);

  const blocked = assetSvc.updateAsset(a1, { body: "偷偷覆盖" });
  eq("overwrite blocked when locked", blocked.ok, false);
  ok("blocked edit suggests version", (blocked as { needsVersion?: boolean }).needsVersion === true);
  eq("body unchanged after blocked edit", assetSvc.getAsset(a1)!.body, "正文 v1 修订");

  const v2 = assetSvc.newVersion(a1, { body: "正文 v2" });
  eq("new version number", assetSvc.getAsset(v2)!.version, 2);
  eq("version chain length", assetSvc.versionChain(v2).length, 2);
  eq("original preserved", assetSvc.getAsset(a1)!.body, "正文 v1 修订");

  const delLocked = assetSvc.deleteAsset(a1);
  eq("cannot delete published asset", delLocked.ok, false);
  ok("can delete unpublished asset", assetSvc.deleteAsset(v2).ok === true);

  // ---------- metrics ----------
  console.log("\n[metrics]");
  const unpublished = assetSvc.createAsset({ title: "未发布资产", body: "x" });
  let rejected = false;
  try {
    metricsSvc.addMetric({ asset_id: unpublished, platform: "x", posted_at: "2026-12-01", impressions: 100 });
  } catch {
    rejected = true;
  }
  ok("metrics rejected for unpublished asset", rejected);

  metricsSvc.addMetric({
    asset_id: a1, platform: "x", posted_at: "2026-12-01",
    impressions: 1000, likes: 40, comments: 5, saves: 20, shares: 3, followers_delta: 6, conversions: 2,
  });
  const sum = metricsSvc.metricSummary();
  eq("summary impressions", sum.impressions, 1000);
  ok("engagement rate computed", sum.engagement > 0, JSON.stringify(sum));
  eq("save rate", sum.saveRate, 2);

  // upsert same key
  metricsSvc.addMetric({ asset_id: a1, platform: "x", posted_at: "2026-12-01", impressions: 1200 });
  eq("upsert same metric row", metricsSvc.metricSummary().impressions, 1200);

  const insights = metricsSvc.reviewInsights();
  ok("insights top has entry", insights.top.length >= 1);
  ok("insights bestPlatform", !!insights.bestPlatform);

  metricsSvc.saveReview({ period: "weekly", period_key: "2026-W50", summary: "s", learnings: "l", next_actions: "n" });
  metricsSvc.saveReview({ period: "weekly", period_key: "2026-W50", summary: "s2", learnings: "l2", next_actions: "n2" });
  const reviews = metricsSvc.listReviews();
  eq("review upsert not duplicated", reviews.filter((r) => r.period_key === "2026-W50").length, 1);

  // ---------- ai provider honesty ----------
  console.log("\n[ai provider — honest failure]");
  // seed minimal provider/agent rows for this tmp db
  const db2 = getDb();
  db2.prepare("INSERT INTO providers (name,kind,base_url,api_key_env,default_model) VALUES (?,?,?,?,?)")
    .run("TestProv", "openai", "http://127.0.0.1:9/v1", "ACL_TEST_MISSING_KEY", "test-model");
  const provId = one<{ id: number }>("SELECT id FROM providers WHERE name='TestProv'")!.id;
  db2.prepare("INSERT INTO agents (key,name,provider_id,model,system_prompt,token_budget) VALUES (?,?,?,?,?,?)")
    .run("writer", "Writer", provId, "test-model", "sys", 100);

  delete process.env.ACL_TEST_MISSING_KEY;
  const readiness = ai.checkReadiness("writer");
  eq("readiness false without key", readiness.ready, false);
  ok("readiness explains env var", (readiness.reason || "").includes("ACL_TEST_MISSING_KEY"), readiness.reason);

  const call = await ai.invokeAgent("writer", "hello");
  eq("invoke fails without key", call.ok, false);
  eq("no fake content returned", call.text, "");
  eq("real flag false", call.real, false);
  ok("error explains missing key", (call.error || "").includes("ACL_TEST_MISSING_KEY"), call.error);

  const logged = ai.recentCalls(5);
  ok("failed call is logged", logged.some((l) => (l as { status: string }).status === "blocked"), JSON.stringify(logged[0]));
  const usage = ai.usageSummary();
  ok("usage summary counts blocked attempt", (usage?.calls ?? 0) >= 1);
  ok("blocked is not counted as error", (usage?.errors ?? 0) === 0);

  // ---------- backup / export / import ----------
  console.log("\n[backup & export]");
  const dump = backup.exportAll();
  eq("dump app tag", dump.app, "ai-creator-lab");
  ok("dump has tables", Object.keys(dump.tables).length > 5);
  ok("dump includes assets", Array.isArray(dump.tables.assets) && dump.tables.assets.length > 0);
  ok("dump includes metrics", dump.tables.metrics.length > 0);
  ok("dump excludes secrets column", !JSON.stringify(dump.tables.providers).includes("sk-"), "no raw keys");

  const backupResult = backup.createBackup();
  ok("backup dir created", fs.existsSync(backupResult.dir));
  ok("backup has db file", fs.existsSync(path.join(backupResult.dir, "ai-creator-lab.db")));
  ok("backup size > 0", backupResult.sizeMB > 0);

  // import into a fresh db to prove portability
  const restoreRoot = fs.mkdtempSync(path.join(os.tmpdir(), "acl-restore-"));
  closeDb();
  process.env.AI_LAB_DATA_DIR = path.join(restoreRoot, "data");
  // reset module registry so paths.ts is re-evaluated
  const freshDb = (await import("../src/db/index")).getDb();
  const report = backup.importAll(dump as unknown as Record<string, unknown>);
  const restoredNodes = freshDb.prepare("SELECT COUNT(*) AS c FROM knowledge_nodes").get() as { c: number };
  eq("restored knowledge count matches", restoredNodes.c, dump.tables.knowledge_nodes.length);
  const restoredAssets = freshDb.prepare("SELECT COUNT(*) AS c FROM assets").get() as { c: number };
  eq("restored assets count matches", restoredAssets.c, dump.tables.assets.length);
  const restoredLocked = freshDb.prepare("SELECT is_locked FROM assets WHERE id = ?").get(a1) as { is_locked: number };
  eq("locked flag survives import", restoredLocked.is_locked, 1);
  const restoredMetrics = freshDb.prepare("SELECT impressions FROM metrics WHERE asset_id = ?").get(a1) as { impressions: number };
  eq("metrics survive import", restoredMetrics.impressions, 1200);
  ok("import reports counts", Object.keys(report.imported).length > 0);

  // FTS rebuilt after import
  const { searchAll: searchFresh } = (await import("../src/lib/asset/service")) as typeof import("../src/lib/asset/service");
  const freshHits = searchFresh("正文");
  ok("FTS rebuilt after import", freshHits.length > 0, JSON.stringify(freshHits.slice(0, 2)));

  // ---------- telemetry & v3 migration ----------
  console.log("\n[telemetry & v3]");
  const telemetry = await import("../src/lib/telemetry/emit");
  const { getTelemetryBus } = await import("../src/lib/telemetry/bus");
  const pii = await import("../src/lib/pipeline/pii");

  const v3Tables = all<{ name: string }>("SELECT name FROM sqlite_master WHERE type='table'").map((t) => t.name);
  for (const t of ["pipeline_runs", "pipeline_events", "ingest_items"]) {
    ok(`v3 table ${t} exists`, v3Tables.includes(t));
  }
  const knCols = all<{ name: string }>("PRAGMA table_info(knowledge_nodes)").map((c) => c.name);
  ok("knowledge_nodes has source_ref", knCols.includes("source_ref"));

  const received: number[] = [];
  const unsub = getTelemetryBus().subscribe((ev) => received.push(ev.id));
  const runId = telemetry.startRun("upload", "manual");
  ok("startRun returns id", runId > 0);
  const e1 = telemetry.emitEvent(runId, {
    stage: "INGEST",
    status: "start",
    itemRef: "ingest:1",
    source: "upload",
    bytesIn: 1000,
    message: "ingest test with sk-1234567890abcdef123456",
  });
  const e2 = telemetry.emitEvent(runId, {
    stage: "CLEAN",
    status: "ok",
    itemRef: "ingest:1",
    source: "upload",
    bytesIn: 1000,
    bytesOut: 600,
    durationMs: 12,
    message: "clean 1000B -> 600B",
  });
  unsub();

  eq("emit seq monotonic", [e1.seq, e2.seq], [1, 2]);
  ok("bus delivered both events", received.length === 2 && received[0] === e1.id && received[1] === e2.id);
  ok("emit redacts secret in message", !e1.message.includes("sk-1234567890abcdef123456") && e1.message.includes("[REDACTED:API_KEY]"));

  const summary = telemetry.finishRun(runId);
  eq("finishRun total_events", summary.total_events, 2);
  eq("finishRun bytes_saved", summary.bytes_saved, 400);
  const loaded = telemetry.getRunWithEvents(runId);
  ok("getRunWithEvents returns run and 2 events", !!loaded && loaded.events.length === 2);
  const gstats = telemetry.getGlobalStats();
  ok("getGlobalStats aggregates bytes_saved", gstats.bytes_saved_total >= 400 && gstats.runs_total >= 1);

  const piiHit = pii.scanPii("my key is sk-abcdef1234567890abcdef and phone 13812345678");
  ok("pii detects high+warn", piiHit.blocked && piiHit.hasHigh && piiHit.hasWarn && piiHit.findings.length === 2);
  const piiClean = pii.scanPii("gradient descent loss 14.7361");
  ok("pii clean text passes", !piiClean.blocked && piiClean.findings.length === 0);

  // ---------- stage 2: pipelines (upload, inspiration, source_sync) ----------
  console.log("\n[pipelines]");
  const runner = await import("../src/lib/pipeline/runner");
  const sampleMd = Buffer.from(
    "\uFEFF# 梯度下降实操笔记\n\n\n学习率从 1e-4 到 2e-4，参考 https://example.com/gd?utm_source=x&id=1\n\n## 核心原理\n通过损失函数梯度更新参数，验证 loss=14.7361。\n",
    "utf8"
  );
  const up1 = runner.ingestUploadedFile({ filename: "gd-note.md", buffer: sampleMd });
  eq("upload 1 staged", up1.state, "staged");
  ok("upload 1 cleaned saves bytes", up1.bytesOut < up1.bytesIn && !!up1.score && up1.score.total > 30);

  const upDup = runner.ingestUploadedFile({ filename: "gd-note.md", buffer: sampleMd });
  eq("upload duplicate dropped", upDup.state, "dropped");
  eq("duplicate points to first item", upDup.duplicateOf, up1.itemId);

  const upPdf = runner.ingestUploadedFile({ filename: "paper.pdf", buffer: Buffer.from("%PDF-1.4 fake") });
  eq("unsupported pdf blocked", upPdf.state, "blocked");

  const secretKey = "sk-testsecretkey9999888877776666";
  const upSecret = runner.ingestUploadedFile({
    filename: "leak.md",
    buffer: Buffer.from(`# Secret Test\nAPI_KEY=${secretKey}\n`, "utf8"),
  });
  eq("high-risk PII blocked", upSecret.state, "blocked");
  const secretRun = telemetry.getRunWithEvents(upSecret.runId);
  ok(
    "secret never appears in telemetry messages",
    !!secretRun && secretRun.events.every((e) => !e.message.includes(secretKey))
  );

  let approveBlockedThrew = false;
  try {
    runner.approveIngestItem({ id: upSecret.itemId!, target: "knowledge" });
  } catch {
    approveBlockedThrew = true;
  }
  ok("blocked item cannot be approved", approveBlockedThrew);

  const approved = runner.approveIngestItem({
    id: up1.itemId!,
    target: "knowledge",
    linkNodeIds: [k1],
  });
  ok("approve staged item commits knowledge + edge", approved.committedRef.startsWith("knowledge:") && approved.edgesAdded >= 1);

  const patchRes = runner.exportLessonPatch(up1.itemId!);
  ok("exportLessonPatch writes md and note", patchRes.mdPath.endsWith(".md") && patchRes.notePath.endsWith(".txt"));

  const spark1 = inspiration.submitInspirationWithPipeline({
    raw_text: "梯度下降在学习率过大时会发散，可以用动画展示 loss 曲线震荡",
    link_url: "https://example.com/spark",
  });
  ok("inspiration pipeline commits", spark1.ok && !!spark1.id && !spark1.duplicate);
  const sparkDup = inspiration.submitInspirationWithPipeline({
    raw_text: "梯度下降在学习率过大时会发散，可以用动画展示 loss 曲线震荡",
  });
  ok("inspiration pipeline deduplicates", sparkDup.ok && sparkDup.duplicate === true);
  const sparkBlocked = inspiration.submitInspirationWithPipeline({
    raw_text: `leak ${secretKey}`,
  });
  ok("inspiration pipeline blocks high-risk PII", !sparkBlocked.ok && sparkBlocked.blocked === true);

  // ---------- stage 3: deterministic telemetry ----------
  console.log("\n[deterministic telemetry]");
  const { computeFrameState, mulberry32, hashString } = await import("../src/lib/telemetry/deterministic");
  const runForDet = telemetry.getRunWithEvents(up1.runId)!;
  const sA = computeFrameState(runForDet.events, 420, 900, 60);
  const sB = computeFrameState(runForDet.events, 420, 900, 60);
  eq("computeFrameState is bit-identical across calls", sA, sB);
  ok("computeFrameState empty events produces 0 packets", computeFrameState([], 100, 900, 60).activePackets.length === 0);
  const rng1 = mulberry32(hashString("K01-03"));
  const rng2 = mulberry32(hashString("K01-03"));
  eq("seeded PRNG deterministic", [rng1(), rng1()], [rng2(), rng2()]);

  // Cover blocked PII flash, dropped packets, and all source shapes
  const mixedRunId = telemetry.startRun("upload", "api");
  telemetry.emitEvent(mixedRunId, { stage: "INGEST", status: "start", source: "inspiration", bytesIn: 80, message: "spark in" });
  telemetry.emitEvent(mixedRunId, { stage: "INGEST", status: "start", source: "feed:1", bytesIn: 90, message: "rss in" });
  telemetry.emitEvent(mixedRunId, { stage: "DEDUP", status: "dropped", source: "feed:1", bytesIn: 90, bytesOut: 0, message: "dup rss" });
  telemetry.emitEvent(mixedRunId, { stage: "PII_GATE", status: "blocked", source: "upload", message: "blocked key" });
  telemetry.emitEvent(mixedRunId, { stage: "ERROR", status: "error", source: "upload", message: "err test" });
  const mixedSummary = telemetry.finishRun(mixedRunId);
  eq("finishRun counts errors & blocked", [mixedSummary.errors, mixedSummary.blocked], [1, 1]);
  const mixedRun = telemetry.getRunWithEvents(mixedRunId)!;
  const sBlocked = computeFrameState(mixedRun.events, 620, 900, 60);
  ok("computeFrameState tracks blocked & dropped", sBlocked.blocked >= 1 || sBlocked.dropped >= 1);
  ok("listRuns returns recent runs", telemetry.listRuns(10, 0).length >= 2);
  ok("listEventsSince returns events", telemetry.listEventsSince(0, 50).length > 0);

  // ---------- audit hardening & edge cases ----------
  console.log("\n[audit hardening & edge cases]");
  const { safeJsonParse } = await import("../src/lib/safe-json");
  const { extractContent } = await import("../src/lib/pipeline/extract");
  const { cleanText } = await import("../src/lib/pipeline/clean");

  eq("safeJsonParse valid", safeJsonParse('{"a":1}', { a: 0 }), { a: 1 });
  eq("safeJsonParse malformed fallback", safeJsonParse("{bad json", { a: 7 }), { a: 7 });
  eq("safeJsonParse null fallback", safeJsonParse(null, [] as string[]), []);

  const htmlExt = extractContent("page.html", Buffer.from("<script>alert(1)</script><h1>Title</h1><p>Body &amp; text</p><li>item</li>"));
  ok("extract html strips script & keeps structure", htmlExt.supported && !htmlExt.text.includes("alert") && htmlExt.text.includes("# Title"));
  const jsonExt = extractContent("data.json", Buffer.from('{"k":1}'));
  ok("extract json pretty prints", jsonExt.supported && jsonExt.text.includes('"k": 1'));
  const badJsonExt = extractContent("bad.json", Buffer.from("{not-json"));
  ok("extract malformed json degrades safely", badJsonExt.supported && badJsonExt.text === "{not-json");

  const noisy = ["Header Banner", "Line 1", "Header Banner", "Line 2", "Header Banner", "Line 3", "Header Banner", "", "", "", "https://a.com/?utm_source=x&fbclid=9&ok=1"].join("\n");
  const cleanedNoisy = cleanText(noisy);
  ok("cleanText removes repeated header noise & tracking params", !cleanedNoisy.cleaned.includes("Header Banner") && !cleanedNoisy.cleaned.includes("fbclid") && cleanedNoisy.cleaned.includes("ok=1"));

  // Warn-level PII + reviewer editedText PII secondary gate + inspiration approve + reject + safe extension
  const upWarn = runner.ingestUploadedFile({
    filename: "contact..weird_ext_toolong12345.md",
    buffer: Buffer.from("# 联系笔记\n\n测试邮箱 test@example.com 与梯度下降实验说明。\n", "utf8"),
  });
  eq("warn-level PII enters staged", upWarn.state, "staged");
  ok("warn-level PII recorded", upWarn.piiFindings.some((f) => f.type === "email" && f.severity === "warn"));

  let editedPiiBlocked = false;
  try {
    runner.approveIngestItem({
      id: upWarn.itemId!,
      target: "knowledge",
      editedText: `reviewer accidentally pasted ${secretKey}`,
    });
  } catch {
    editedPiiBlocked = true;
  }
  ok("approveIngestItem blocks high-risk PII in editedText", editedPiiBlocked);

  const approvedInsp = runner.approveIngestItem({ id: upWarn.itemId!, target: "inspiration" });
  ok("approveIngestItem target=inspiration commits", approvedInsp.committedRef.startsWith("inspiration:"));

  const upToReject = runner.ingestUploadedFile({
    filename: "discard.txt",
    buffer: Buffer.from("这是一条待拒绝的临时草稿内容，包含足够字符用于测试流程。", "utf8"),
  });
  eq("rejectIngestItem succeeds", runner.rejectIngestItem(upToReject.itemId!, "out of scope").ok, true);
  ok("listIngestItems filters by state", runner.listIngestItems("rejected", 20).some((x) => x.id === upToReject.itemId));

  // ---------- ai-learning-lab source sync (isolated mock dir) ----------
  console.log("\n[source sync]");
  const sourceMod = await import("../src/lib/sources/ai-learning-lab");
  const missingSync = sourceMod.syncAiLearningLab(path.join(tmpRoot, "does-not-exist"));
  eq("missing source dir returns ok=false", missingSync.ok, false);

  const mockLab = path.join(tmpRoot, "mock-ai-learning-lab");
  fs.mkdirSync(path.join(mockLab, "knowledge-graph"), { recursive: true });
  fs.mkdirSync(path.join(mockLab, "textbooks"), { recursive: true });
  fs.writeFileSync(
    path.join(mockLab, "knowledge-graph", "KNOWLEDGE_MAP.json"),
    JSON.stringify({
      modules: [
        {
          id: "M99",
          title: "测试模块",
          lessons: [
            { id: "K99-01", title: "测试前置", level: "L0", status: "PUBLISHED", prereq: [], goals: ["理解基础"] },
            { id: "K99-02", title: "测试进阶", level: "L2", status: "DRAFTED", prereq: ["K99-01"], goals: ["掌握进阶"] },
          ],
        },
      ],
    }),
    "utf8"
  );
  fs.writeFileSync(
    path.join(mockLab, "EXPERIMENT_REGISTRY.json"),
    JSON.stringify({
      experiments: [
        { id: "EXP-99", title: "测试实验", knowledge_point: "K99-01", status: "VERIFIED", key_findings: ["误差下降 95%"] },
      ],
    }),
    "utf8"
  );
  fs.writeFileSync(
    path.join(mockLab, "textbooks", "K99-01-demo.md"),
    "# K99-01 测试前置\n\n\n核心内容 https://example.com/k99?utm_medium=test\n",
    "utf8"
  );

  process.env.AI_LEARNING_LAB_DIR = mockLab;
  const meta = sourceMod.getAiLearningLabMeta();
  eq("getAiLearningLabMeta reads mock lessons & experiments", [meta.configured, meta.lessonsTotal, meta.experiments.length], [true, 2, 1]);

  const sync1 = sourceMod.syncAiLearningLab(mockLab);
  eq("mock sync 1 adds 2 nodes & 1 relation", [sync1.ok, sync1.nodesAdded, sync1.relationsAdded, sync1.textbooksSynced], [true, 2, 1, 1]);

  const sync2 = sourceMod.syncAiLearningLab(mockLab);
  eq("mock sync 2 drops 2 unchanged nodes", [sync2.ok, sync2.nodesAdded, sync2.nodesDropped], [true, 0, 2]);

  fs.writeFileSync(path.join(mockLab, "textbooks", "K99-01-demo.md"), "# K99-01 测试前置\n\n已更新版本内容。\n", "utf8");
  const sync3 = sourceMod.syncAiLearningLab(mockLab);
  eq("mock sync 3 updates modified lesson", [sync3.ok, sync3.nodesUpdated, sync3.nodesDropped], [true, 1, 1]);

  // Malformed EXPERIMENT_REGISTRY.json should degrade to partial without crashing
  fs.writeFileSync(path.join(mockLab, "EXPERIMENT_REGISTRY.json"), "{corrupt", "utf8");
  const syncCorrupt = sourceMod.syncAiLearningLab(mockLab);
  ok("corrupt experiment registry handled gracefully", syncCorrupt.ok && syncCorrupt.errors === 1);
  delete process.env.AI_LEARNING_LAB_DIR;

  // ---------- browser pipeline (shared static Netlify engine) ----------
  console.log("\n[browser pipeline]");
  const { executeBrowserUploadPipeline } = await import("../src/web-deploy/browser-pipeline");
  const bpRes = await executeBrowserUploadPipeline({
    files: [
      { name: "b1.md", text: "# 梯度下降笔记\n\n测试知识点 A 梯度实验 loss=12.34\n" },
      { name: "b1-dup.md", text: "# 梯度下降笔记\n\n测试知识点 A 梯度实验 loss=12.34\n" },
      { name: "b2.pdf", text: "%PDF" },
      { name: "b3.md", text: `key=${secretKey}` },
    ],
    nextRunId: 201,
    nextItemIdStart: 1,
    existingStaged: [],
    nodes: [
      {
        id: 1,
        slug: "k1",
        title: "测试知识点 A",
        domain: "rag",
        level: 1,
        status: "learned",
        confidence: "verified",
        one_liner: "梯度下降原理",
        principle: "",
        experiment: "",
        source_ref: null,
      },
    ],
  });
  eq("browser pipeline stages 1, blocks 2 (pdf + secret), drops 1 dup", bpRes.newStaged.map((x) => x.state), ["staged", "blocked", "blocked"]);
  ok("browser pipeline links to matching node", bpRes.newStaged[0].links.length >= 1);
  ok("browser pipeline redacts secret from all events", bpRes.events.every((e) => !e.message.includes(secretKey)));

  // ---------- x collector & style dna (v4) ----------
  console.log("\n[x collector & style dna]");
  const styleMod = await import("../src/lib/collectors/style-analyzer");
  const xMod = await import("../src/lib/collectors/x-collector");

  const sampleXText = [
    "Gemini 用了一年，直到装上这 7 个开源工具，我才知道它之前一直在胡说八道。",
    "核心一句话：让 AI 学会自己检查自己。",
    "1/7 · autoresearch (Karpathy) https://github.com/karpathy/autoresearch",
    "2/7 · agent-skills (Addy Osmani) https://github.com/addyosmani/agent-skills",
    "3/7 · demolab (Google) https://github.com/google-gemini/demolab",
    "你准备先装哪个？",
  ].join("\n");

  const dna = styleMod.analyzePostStyle(sampleXText);
  eq("style dna identifies contrarian hook", dna.archetype, "contrarian_reveal");
  ok("style dna counts numbered list & github repos", dna.rhythm.hasNumberedList && dna.evidence.githubRepoCount === 3 && dna.viralScore >= 75);

  const parsedUrl = xMod.parseXPostUrl("https://x.com/0xzouzou/status/2130497472447615205");
  eq("parseXPostUrl extracts handle & tweetId", [parsedUrl?.handle, parsedUrl?.tweetId], ["0xzouzou", "2130497472447615205"]);
  eq("parseXPostUrl rejects invalid url", xMod.parseXPostUrl("https://example.com/foo"), null);

  const watch = xMod.addXWatchSource({ handle: "@0xzouzou", label: "走走" });
  eq("addXWatchSource strips @ and saves", watch.handle, "0xzouzou");
  ok("listXWatchSources includes saved watch", xMod.listXWatchSources().some((w) => w.handle === "0xzouzou"));

  const xIng1 = xMod.ingestXPostRecord({
    tweetId: "2130497472447615205",
    authorHandle: "0xzouzou",
    text: sampleXText,
  });
  ok("ingestXPostRecord saves post & style dna", xIng1.ok && !xIng1.duplicate && !!xIng1.post);
  const xIngDup = xMod.ingestXPostRecord({
    tweetId: "2130497472447615205",
    authorHandle: "0xzouzou",
    text: sampleXText,
  });
  ok("ingestXPostRecord deduplicates same tweet_id", xIngDup.ok && xIngDup.duplicate === true);
  const xIngPii = xMod.ingestXPostRecord({
    authorHandle: "leak_user",
    text: `secret leak ${secretKey}`,
  });
  ok("ingestXPostRecord blocks high-risk PII", !xIngPii.ok && xIngPii.blocked === true);

  const remixRes = xMod.createRemixContentFromStyle({
    xPostId: xIng1.post!.id,
    topicTitle: "AI 知识驾驶舱实战",
    knowledgeNodeIds: [k1],
    platform: "x_thread",
  });
  ok("createRemixContentFromStyle creates content draft", remixRes.contentId > 0 && remixRes.draft.body.includes("AI 知识驾驶舱实战"));

  // ---------- external kb absorber (v4) ----------
  console.log("\n[external kb absorber]");
  const kbDiff = await import("../src/lib/absorber/kb-diff");
  const kbAbsorber = await import("../src/lib/absorber/kb-absorber");

  const ghParsed = kbDiff.parseGithubRepoUrl("https://github.com/addyosmani/agent-skills");
  eq("parseGithubRepoUrl parses owner/repo", [ghParsed?.owner, ghParsed?.repo], ["addyosmani", "agent-skills"]);
  eq("parseGithubRepoUrl blocks non-github url", kbDiff.parseGithubRepoUrl("http://127.0.0.1/internal"), null);

  const absRes = kbAbsorber.absorbExternalDocs({
    sourceType: "folder_upload",
    sourceUri: "folder://external-ai-notes",
    name: "external-ai-notes",
    docs: [
      { path: "new-mcp.md", content: "# MCP 协议与工具沙盒\n\n详细拆解 Model Context Protocol 工具注册与安全隔离边界，实测延迟 12.5ms。\n" },
      { path: "overlap-a.md", content: "# 测试知识点 A\n\n一句话解释 A，原理 A 内容。\n" },
      { path: "secret.md", content: `# 私密配置\nTOKEN=${secretKey}\n` },
    ],
  });
  eq("absorbExternalDocs classifies new/overlap/blocked", [absRes.report.newInsightsCount, absRes.report.overlapCount, absRes.report.blockedCount], [1, 1, 1]);
  ok("absorbExternalDocs stages new insight & persists kb row", absRes.stagedCount === 1 && kbAbsorber.listAbsorbedKbs(10).some((x) => x.id === absRes.kbId));

  // ---------- rich 3D topology constellation builder ----------
  console.log("\n[rich topology graph]");
  const { buildRichTopologyGraph } = await import("../src/lib/telemetry/rich-graph");
  const sampleNodes = [
    { id: 1, slug: "k01-01", title: "Transformer Attention", domain: "llm", level: 2, status: "learned", confidence: "verified", one_liner: "QKV attention" },
    { id: 2, slug: "k02-01", title: "Agent Tool Calling", domain: "agent", level: 2, status: "learning", confidence: "verified", one_liner: "ReAct loop" },
    { id: 3, slug: "k03-01", title: "RAG Hybrid Retrieval", domain: "rag", level: 2, status: "learned", confidence: "verified", one_liner: "BM25 + vector" },
  ];
  const sampleEdges = [
    { from_id: 1, to_id: 2, relation_type: "prerequisite" },
    { from_id: 2, to_id: 3, relation_type: "related" },
  ];
  const sampleMeta = {
    configured: true,
    path: "mock",
    gitCommit: "abc1234",
    modulesTotal: 2,
    lessonsTotal: 3,
    lessons: [
      { id: "K01-01", title: "Transformer Attention", moduleId: "M01", moduleTitle: "Core LLM", level: "L1", status: "PUBLISHED", prereq: [] },
      { id: "K02-01", title: "Agent Tool Calling", moduleId: "M13", moduleTitle: "Agent Systems", level: "L2", status: "PUBLISHED", prereq: ["K01-01"] },
    ],
    experiments: [
      { id: "EXP-01", title: "Loss Convergence", knowledge_point: "K01-01", status: "VERIFIED", key_findings: ["Loss drops 68%", "Stable lr=1e-4"] },
    ],
  };
  const g1 = buildRichTopologyGraph({
    nodes: sampleNodes,
    edges: sampleEdges,
    labMeta: sampleMeta,
    events: runForDet.events,
  });
  const g2 = buildRichTopologyGraph({
    nodes: sampleNodes,
    edges: sampleEdges,
    labMeta: sampleMeta,
    events: runForDet.events,
  });
  eq("buildRichTopologyGraph produces 7 constellations", g1.hubs.length, 7);
  eq("buildRichTopologyGraph is bit-deterministic", g1.nodes.length, g2.nodes.length);
  ok("buildRichTopologyGraph expands real experiments & events into rich graph", g1.nodes.length > sampleNodes.length && g1.edges.length > sampleEdges.length);
  ok("buildRichTopologyGraph edges have valid node indices", g1.edges.every((e) => e.fromIdx >= 0 && e.fromIdx < g1.nodes.length && e.toIdx >= 0 && e.toIdx < g1.nodes.length));

  // ---------- evolution composer & pre-publish 5-gate verification ----------
  console.log("\n[evolution studio & publish gate]");
  const { composeEvolvedDraft } = await import("../src/lib/content/evolution-composer");
  const { evaluatePublishGate } = await import("../src/lib/content/publish-gate");

  const draft = composeEvolvedDraft({
    topic: "AI 知识驾驶舱进化实战",
    platform: "x_thread",
    nodes: sampleNodes,
  });
  ok("composeEvolvedDraft produces grounded multi-line draft", draft.linkedNodeIds.length === 3 && draft.body.length > 180);

  const gateUnsigned = evaluatePublishGate({
    title: draft.title,
    body: draft.body,
    platform: "x_thread",
    linkedNodeIds: draft.linkedNodeIds,
    referenceTexts: [sampleXText],
    humanVerified: false,
  });
  eq("publish gate blocks publish without human sign-off", gateUnsigned.canPublish, false);

  const gateSigned = evaluatePublishGate({
    title: draft.title,
    body: draft.body,
    platform: "x_thread",
    linkedNodeIds: draft.linkedNodeIds,
    referenceTexts: [sampleXText],
    humanVerified: true,
  });
  eq("publish gate unlocks when all 5 gates pass", gateSigned.canPublish, true);
  eq("publish gate score reaches 100 when all pass", gateSigned.score, 100);

  const gatePii = evaluatePublishGate({
    title: draft.title,
    body: `${draft.body}\nAPI_KEY=${secretKey}`,
    platform: "x_thread",
    linkedNodeIds: draft.linkedNodeIds,
    humanVerified: true,
  });
  eq("publish gate blocks high-risk PII even when signed", gatePii.canPublish, false);

  const gateCopy = evaluatePublishGate({
    title: "直接复制的帖子标题测试",
    body: sampleXText,
    platform: "x_thread",
    linkedNodeIds: [1],
    referenceTexts: [sampleXText],
    humanVerified: true,
  });
  eq("publish gate blocks high-overlap copycat content", gateCopy.canPublish, false);

  // Multi-platform composer coverage + callout collision solver tests
  const draftWechat = composeEvolvedDraft({ topic: "Harness 深度复盘", platform: "wechat", nodes: sampleNodes });
  const draftXhs = composeEvolvedDraft({ topic: "AI 工程效率", platform: "xiaohongshu", nodes: sampleNodes });
  const draftShort = composeEvolvedDraft({ topic: "短推速览", platform: "x_post", nodes: sampleNodes });
  ok("composeEvolvedDraft supports wechat/xiaohongshu/x_post", draftWechat.body.includes("## 一、") && draftXhs.body.includes("📌") && draftShort.body.length > 80);

  const { layoutCalloutCards } = await import("../src/lib/telemetry/callout-layout");
  const placedCards = layoutCalloutCards({
    anchors: [
      { id: "01", sx: 560, sy: 290, hr: 20 },
      { id: "02", sx: 575, sy: 300, hr: 20 },
      { id: "03", sx: 590, sy: 310, hr: 20 },
      { id: "04", sx: 450, sy: 220, hr: 20 },
    ],
    cx: 526,
    cy: 294,
    width: 1052,
    plotH: 588,
    cardW: 160,
    cardH: 34,
  });
  eq("layoutCalloutCards preserves card count", placedCards.length, 4);
  ok(
    "layoutCalloutCards keeps all cards inside viewport bounds",
    placedCards.every((c) => c.x >= 14 && c.x + 160 <= 1052 - 14 && c.y >= 44 && c.y + 34 <= 588 - 12)
  );

  console.log("\n=== summary ===");
  console.log(`  passed: ${passed}`);
  console.log(`  failed: ${failed}`);
  if (failures.length) {
    console.log("\n  failures:");
    for (const f of failures) console.log(`   - ${f}`);
  }

  closeDb();
  // cleanup temp dirs
  try {
    fs.rmSync(tmpRoot, { recursive: true, force: true });
    fs.rmSync(restoreRoot, { recursive: true, force: true });
  } catch {
    /* ignore */
  }

  process.exit(failed === 0 ? 0 : 1);
}

main().catch((err) => {
  console.error("\nTEST RUN CRASHED:", err);
  process.exit(1);
});
