import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { all, one, run } from "@/db";
import { DATA_DIR, FILES_DIR, ensureDirs, toAbsolutePath, toStoredPath } from "@/lib/paths";
import { safeJsonParse } from "@/lib/safe-json";
import { createNode, addRelation } from "@/lib/knowledge/service";
import { createInspiration } from "@/lib/inspiration/service";
import { emitEvent, finishRun, startRun } from "@/lib/telemetry/emit";
import { cleanText } from "./clean";
import { extractContent } from "./extract";
import { suggestLinks, type SuggestedLink } from "./link";
import { scanPii, type PiiFinding } from "./pii";
import { scoreContent, type ScoreResult } from "./score";
import { structureContent, type StructuredMeta } from "./structure";

export interface IngestItemRow {
  id: number;
  run_id: number | null;
  origin: string;
  original_name: string | null;
  mime: string | null;
  sha256: string;
  raw_path: string;
  cleaned_path: string | null;
  raw_bytes: number;
  cleaned_bytes: number | null;
  pii_findings_json: string;
  structured_json: string;
  suggested_links_json: string;
  score_json: string;
  state: string;
  committed_ref: string | null;
  created_at: string;
  updated_at: string;
}

export interface IngestOutcome {
  runId: number;
  itemId: number | null;
  state: "staged" | "dropped" | "blocked" | "error";
  duplicateOf?: number;
  sha256: string;
  bytesIn: number;
  bytesOut: number;
  piiFindings: PiiFinding[];
  meta?: StructuredMeta;
  links: SuggestedLink[];
  score?: ScoreResult;
  message: string;
}

export function sha256Buffer(buf: Buffer): string {
  return crypto.createHash("sha256").update(buf).digest("hex");
}

function sanitizeExtension(originalName: string): string {
  const ext = path.extname(originalName).toLowerCase();
  return /^\.[a-z0-9]{1,10}$/.test(ext) ? ext : ".bin";
}

function assertInsideDataDir(absPath: string) {
  const resolvedBase = path.resolve(DATA_DIR);
  const resolvedTarget = path.resolve(absPath);
  if (!resolvedTarget.startsWith(resolvedBase + path.sep) && resolvedTarget !== resolvedBase) {
    throw new Error("非法存储路径（越出数据目录边界）");
  }
}

function saveRawFile(sha256: string, originalName: string, buf: Buffer): string {
  ensureDirs();
  const ext = sanitizeExtension(originalName);
  const dir = path.join(FILES_DIR, "raw", sha256.slice(0, 2));
  const abs = path.join(dir, `${sha256}${ext}`);
  assertInsideDataDir(abs);
  fs.mkdirSync(dir, { recursive: true });
  if (!fs.existsSync(abs)) {
    fs.writeFileSync(abs, buf);
  }
  return toStoredPath(abs);
}

function saveCleanedFile(sha256: string, markdown: string): string {
  ensureDirs();
  const dir = path.join(FILES_DIR, "cleaned");
  fs.mkdirSync(dir, { recursive: true });
  const abs = path.join(dir, `${sha256}.md`);
  fs.writeFileSync(abs, markdown, "utf8");
  return toStoredPath(abs);
}

export function ingestUploadedFile(params: {
  filename: string;
  mime?: string;
  buffer: Buffer;
  origin?: "upload" | "url" | "feed";
  source?: string;
  existingRunId?: number;
}): IngestOutcome {
  const ownsRun = !params.existingRunId;
  const runId = params.existingRunId ?? startRun("upload", "manual");
  const source = params.source ?? "upload";
  const origin = params.origin ?? "upload";
  const rawBytes = params.buffer.length;
  const sha256 = sha256Buffer(params.buffer);
  const tempRef = `upload:${sha256.slice(0, 8)}`;

  try {
    // 1. INGEST
    const tIngest = Date.now();
    const rawRelPath = saveRawFile(sha256, params.filename, params.buffer);
    emitEvent(runId, {
      stage: "INGEST",
      status: "start",
      itemRef: tempRef,
      source,
      bytesIn: rawBytes,
      durationMs: Date.now() - tIngest,
      message: `ingest ${params.filename} (${rawBytes} B)`,
      data: { filename: params.filename, sha256: sha256.slice(0, 12) },
    });

    // 2. DEDUP
    const tDedup = Date.now();
    const existing = one<IngestItemRow>(
      `SELECT * FROM ingest_items WHERE sha256 = ?`,
      [sha256]
    );
    if (existing) {
      emitEvent(runId, {
        stage: "DEDUP",
        status: "dropped",
        itemRef: `ingest:${existing.id}`,
        source,
        bytesIn: rawBytes,
        bytesOut: 0,
        durationMs: Date.now() - tDedup,
        message: `DROPPED duplicate ${params.filename} (matches ingest:${existing.id})`,
      });
      if (ownsRun) finishRun(runId, "succeeded");
      return {
        runId,
        itemId: existing.id,
        state: "dropped",
        duplicateOf: existing.id,
        sha256,
        bytesIn: rawBytes,
        bytesOut: 0,
        piiFindings: safeJsonParse<PiiFinding[]>(existing.pii_findings_json, []),
        links: safeJsonParse<SuggestedLink[]>(existing.suggested_links_json, []),
        message: `文件已存在（与条目 #${existing.id} 重复）`,
      };
    }

    emitEvent(runId, {
      stage: "DEDUP",
      status: "kept",
      itemRef: tempRef,
      source,
      bytesIn: rawBytes,
      durationMs: Date.now() - tDedup,
      message: `KEPT new sha256:${sha256.slice(0, 10)}`,
    });

    // 3. EXTRACT
    const tExtract = Date.now();
    const extracted = extractContent(params.filename, params.buffer);
    if (!extracted.supported) {
      const ins = run(
        `INSERT INTO ingest_items
          (run_id, origin, original_name, mime, sha256, raw_path, raw_bytes, state, structured_json)
         VALUES (?, ?, ?, ?, ?, ?, ?, 'blocked', ?)`,
        [
          runId,
          origin,
          params.filename,
          params.mime ?? "application/octet-stream",
          sha256,
          rawRelPath,
          rawBytes,
          JSON.stringify({ unsupported_reason: extracted.reason }),
        ]
      );
      const itemId = Number(ins.lastInsertRowid);
      emitEvent(runId, {
        stage: "EXTRACT",
        status: "blocked",
        itemRef: `ingest:${itemId}`,
        source,
        bytesIn: rawBytes,
        durationMs: Date.now() - tExtract,
        message: `UNSUPPORTED ${extracted.ext} (${params.filename})`,
      });
      if (ownsRun) finishRun(runId, "partial");
      return {
        runId,
        itemId,
        state: "blocked",
        sha256,
        bytesIn: rawBytes,
        bytesOut: 0,
        piiFindings: [],
        links: [],
        message: extracted.reason ?? "暂不支持该文件格式",
      };
    }
    emitEvent(runId, {
      stage: "EXTRACT",
      status: "ok",
      itemRef: tempRef,
      source,
      bytesIn: rawBytes,
      bytesOut: Buffer.byteLength(extracted.text, "utf8"),
      durationMs: Date.now() - tExtract,
      message: `parse ${extracted.ext} (${Date.now() - tExtract}ms)`,
    });

    // 4. CLEAN
    const tClean = Date.now();
    const cleaned = cleanText(extracted.text);
    emitEvent(runId, {
      stage: "CLEAN",
      status: "ok",
      itemRef: tempRef,
      source,
      bytesIn: cleaned.bytesIn,
      bytesOut: cleaned.bytesOut,
      durationMs: Date.now() - tClean,
      message: `clean ${cleaned.bytesIn}B -> ${cleaned.bytesOut}B (-${cleaned.savedPct}%)`,
      data: { removedLines: cleaned.removedLines, strippedTrackingUrls: cleaned.strippedTrackingUrls },
    });

    // 5. PII_GATE
    const tPii = Date.now();
    const pii = scanPii(cleaned.cleaned);
    if (pii.blocked) {
      const ins = run(
        `INSERT INTO ingest_items
          (run_id, origin, original_name, mime, sha256, raw_path, raw_bytes, cleaned_bytes, pii_findings_json, state)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'blocked')`,
        [
          runId,
          origin,
          params.filename,
          params.mime ?? "text/plain",
          sha256,
          rawRelPath,
          rawBytes,
          cleaned.bytesOut,
          JSON.stringify(pii.findings),
        ]
      );
      const itemId = Number(ins.lastInsertRowid);
      const types = Array.from(new Set(pii.findings.filter((f) => f.severity === "high").map((f) => f.type)));
      emitEvent(runId, {
        stage: "PII_GATE",
        status: "blocked",
        itemRef: `ingest:${itemId}`,
        source,
        durationMs: Date.now() - tPii,
        message: `BLOCKED high-risk PII (${types.join(", ")}) count=${pii.findings.length}`,
        data: { types, count: pii.findings.length },
      });
      if (ownsRun) finishRun(runId, "partial");
      return {
        runId,
        itemId,
        state: "blocked",
        sha256,
        bytesIn: cleaned.bytesIn,
        bytesOut: cleaned.bytesOut,
        piiFindings: pii.findings,
        links: [],
        message: `检测到高危敏感信息（${types.join(", ")}），已被隐私闸门拦截`,
      };
    } else if (pii.hasWarn) {
      const types = Array.from(new Set(pii.findings.map((f) => f.type)));
      emitEvent(runId, {
        stage: "PII_GATE",
        status: "warn",
        itemRef: tempRef,
        source,
        durationMs: Date.now() - tPii,
        message: `PII warn (${types.join(", ")}) count=${pii.findings.length}`,
        data: { types, count: pii.findings.length },
      });
    } else {
      emitEvent(runId, {
        stage: "PII_GATE",
        status: "ok",
        itemRef: tempRef,
        source,
        durationMs: Date.now() - tPii,
        message: `PII gate clear`,
      });
    }

    // 6. STRUCTURE
    const tStruct = Date.now();
    const structured = structureContent({
      cleanedText: cleaned.cleaned,
      originalName: params.filename,
      origin,
      source,
      sha256,
      confidence: "unverified",
    });
    const cleanedRelPath = saveCleanedFile(sha256, structured.markdownWithFrontmatter);
    emitEvent(runId, {
      stage: "STRUCTURE",
      status: "ok",
      itemRef: tempRef,
      source,
      bytesOut: Buffer.byteLength(structured.markdownWithFrontmatter, "utf8"),
      durationMs: Date.now() - tStruct,
      message: `frontmatter ok concepts:${structured.meta.concepts.length} tags:${structured.meta.tags.join(",")}`,
    });

    // 7. LINK
    const tLink = Date.now();
    const links = suggestLinks(cleaned.cleaned, structured.meta.concepts, 5);
    emitEvent(runId, {
      stage: "LINK",
      status: "ok",
      itemRef: tempRef,
      source,
      durationMs: Date.now() - tLink,
      message:
        links.length > 0
          ? `link -> ${links[0].slug} (${links[0].score}) +${Math.max(0, links.length - 1)}`
          : `link -> no close match`,
      data: { links: links.map((l) => ({ slug: l.slug, score: l.score })) },
    });

    // 8. SCORE
    const tScore = Date.now();
    const score = scoreContent({
      cleanedText: cleaned.cleaned,
      meta: structured.meta,
      links,
      hasPiiWarn: pii.hasWarn,
    });
    emitEvent(runId, {
      stage: "SCORE",
      status: "ok",
      itemRef: tempRef,
      source,
      durationMs: Date.now() - tScore,
      message: `score ${score.total} / 100`,
      data: { total: score.total },
    });

    // 9. STAGE
    const ins = run(
      `INSERT INTO ingest_items
        (run_id, origin, original_name, mime, sha256, raw_path, cleaned_path, raw_bytes, cleaned_bytes, pii_findings_json, structured_json, suggested_links_json, score_json, state)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'staged')`,
      [
        runId,
        origin,
        params.filename,
        params.mime ?? "text/markdown",
        sha256,
        rawRelPath,
        cleanedRelPath,
        rawBytes,
        cleaned.bytesOut,
        JSON.stringify(pii.findings),
        JSON.stringify(structured.meta),
        JSON.stringify(links),
        JSON.stringify(score),
      ]
    );
    const itemId = Number(ins.lastInsertRowid);

    emitEvent(runId, {
      stage: "STAGE",
      status: "ok",
      itemRef: `ingest:${itemId}`,
      source,
      bytesIn: rawBytes,
      bytesOut: cleaned.bytesOut,
      message: `staged ingest:${itemId} (${structured.meta.title})`,
    });

    if (ownsRun) finishRun(runId, "succeeded");
    return {
      runId,
      itemId,
      state: "staged",
      sha256,
      bytesIn: cleaned.bytesIn,
      bytesOut: cleaned.bytesOut,
      piiFindings: pii.findings,
      meta: structured.meta,
      links,
      score,
      message: `已进入复核台 · 评分 ${score.total}/100`,
    };
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    emitEvent(runId, {
      stage: "ERROR",
      status: "error",
      itemRef: tempRef,
      source,
      message: `ERROR ${msg}`,
    });
    if (ownsRun) finishRun(runId, "failed");
    return {
      runId,
      itemId: null,
      state: "error",
      sha256,
      bytesIn: rawBytes,
      bytesOut: 0,
      piiFindings: [],
      links: [],
      message: msg,
    };
  }
}

export function listIngestItems(state?: string, limit = 100): IngestItemRow[] {
  if (state && state !== "all") {
    return all<IngestItemRow>(
      `SELECT * FROM ingest_items WHERE state = ? ORDER BY id DESC LIMIT ?`,
      [state, limit]
    );
  }
  return all<IngestItemRow>(
    `SELECT * FROM ingest_items ORDER BY id DESC LIMIT ?`,
    [limit]
  );
}

export function getIngestItemDetail(id: number) {
  const item = one<IngestItemRow>(`SELECT * FROM ingest_items WHERE id = ?`, [id]);
  if (!item) return null;
  let rawText = "";
  let cleanedText = "";
  try {
    const rawAbs = toAbsolutePath(item.raw_path);
    if (fs.existsSync(rawAbs)) {
      rawText = fs.readFileSync(rawAbs, "utf8").slice(0, 60_000);
    }
  } catch {
    /* binary or missing */
  }
  try {
    if (item.cleaned_path) {
      const cleanAbs = toAbsolutePath(item.cleaned_path);
      if (fs.existsSync(cleanAbs)) {
        cleanedText = fs.readFileSync(cleanAbs, "utf8").slice(0, 60_000);
      }
    }
  } catch {
    /* missing */
  }
  return {
    item,
    rawText,
    cleanedText,
    piiFindings: safeJsonParse<PiiFinding[]>(item.pii_findings_json, []),
    structured: safeJsonParse<Partial<StructuredMeta>>(item.structured_json, {}),
    suggestedLinks: safeJsonParse<SuggestedLink[]>(item.suggested_links_json, []),
    score: safeJsonParse<Partial<ScoreResult>>(item.score_json, {}),
  };
}

export function approveIngestItem(params: {
  id: number;
  target: "knowledge" | "inspiration";
  title?: string;
  domain?: string;
  editedText?: string;
  linkNodeIds?: number[];
}) {
  const detail = getIngestItemDetail(params.id);
  if (!detail) throw new Error("待入库条目不存在");
  if (detail.item.state === "blocked") {
    throw new Error("该条目已被隐私闸门或格式校验拦截，禁止批准入库");
  }
  if (detail.item.state === "committed") {
    throw new Error("该条目已入库");
  }

  const runId = detail.item.run_id ?? startRun("upload", "manual");
  const title = (params.title || detail.structured.title || detail.item.original_name || "未命名").trim();
  const body = (params.editedText ?? detail.cleanedText ?? "").trim();

  // Security: re-run PII gate if reviewer edited the content before approval.
  if (typeof params.editedText === "string" && params.editedText.length > 0) {
    const editedPii = scanPii(body);
    if (editedPii.blocked) {
      throw new Error("编辑后的正文包含高危敏感信息，已被隐私闸门二次拦截");
    }
  }

  let committedRef = "";
  let edgesAdded = 0;

  if (params.target === "knowledge") {
    const nodeId = createNode({
      title,
      domain: params.domain || detail.structured.tags?.[0] || "general",
      one_liner: detail.structured.summary || title,
      principle: body.slice(0, 8000),
      status: "learning",
      source_url: detail.structured.urls?.[0],
    });
    run(`UPDATE knowledge_nodes SET source_ref = ? WHERE id = ?`, [
      `ingest:${detail.item.id}@${detail.item.sha256.slice(0, 10)}`,
      nodeId,
    ]);
    committedRef = `knowledge:${nodeId}`;

    for (const targetId of params.linkNodeIds ?? []) {
      if (targetId && targetId !== nodeId) {
        const r = addRelation(nodeId, targetId, "related");
        if (r.ok && (r.changes ?? 0) > 0) edgesAdded++;
      }
    }
  } else {
    const inspId = createInspiration({
      raw_text: body.slice(0, 4000) || title,
      kind: "note",
      link_url: detail.structured.urls?.[0],
      tags: (detail.structured.tags ?? []).join(","),
    });
    committedRef = `inspiration:${inspId}`;
  }

  run(
    `UPDATE ingest_items SET state = 'committed', committed_ref = ?, updated_at = datetime('now') WHERE id = ?`,
    [committedRef, detail.item.id]
  );

  emitEvent(runId, {
    stage: "COMMIT",
    status: "ok",
    itemRef: `ingest:${detail.item.id}`,
    source: detail.item.origin,
    message: `COMMIT ${committedRef}${edgesAdded > 0 ? ` +${edgesAdded} edges` : ""}`,
    data: { committedRef, edgesAdded, title },
  });

  return { committedRef, edgesAdded };
}

export function rejectIngestItem(id: number, reason = "") {
  const item = one<IngestItemRow>(`SELECT * FROM ingest_items WHERE id = ?`, [id]);
  if (!item) throw new Error("待入库条目不存在");
  run(
    `UPDATE ingest_items SET state = 'rejected', updated_at = datetime('now') WHERE id = ?`,
    [id]
  );
  if (item.run_id) {
    emitEvent(item.run_id, {
      stage: "STAGE",
      status: "dropped",
      itemRef: `ingest:${id}`,
      source: item.origin,
      message: `REJECTED ingest:${id}${reason ? ` (${reason})` : ""}`,
    });
  }
  return { ok: true };
}

/**
 * Generate a reviewable patch bundle in data/exports/patches/ without touching
 * AI-Learning-Lab- directory or invoking git.
 */
export function exportLessonPatch(id: number) {
  const detail = getIngestItemDetail(id);
  if (!detail) throw new Error("条目不存在");
  if (detail.item.state === "blocked") {
    throw new Error("已拦截条目不可导出补丁");
  }
  const patchDir = path.join(DATA_DIR, "exports", "patches");
  fs.mkdirSync(patchDir, { recursive: true });
  const dateStr = new Date().toISOString().slice(0, 10);
  const safeSlug = (detail.structured.title || `item-${id}`)
    .toLowerCase()
    .replace(/[^a-z0-9\u4e00-\u9fff]+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 40) || `item-${id}`;

  const mdName = `${dateStr}-${safeSlug}.md`;
  const noteName = `${dateStr}-${safeSlug}.PATCH_README.txt`;
  const mdAbs = path.join(patchDir, mdName);
  const noteAbs = path.join(patchDir, noteName);

  fs.writeFileSync(mdAbs, detail.cleanedText || detail.rawText, "utf8");
  const linksText = detail.suggestedLinks
    .map((l) => `- ${l.slug} ${l.title} (score=${l.score})`)
    .join("\n");
  fs.writeFileSync(
    noteAbs,
    [
      `Patch Source: ingest:${detail.item.id}`,
      `Original File: ${detail.item.original_name ?? ""}`,
      `SHA256: ${detail.item.sha256}`,
      `Suggested Target Lessons:`,
      linksText || "(none)",
      ``,
      `Instructions: Review ${mdName} manually and copy into AI-Learning-Lab- if approved.`,
    ].join("\n"),
    "utf8"
  );

  return {
    mdPath: toStoredPath(mdAbs),
    notePath: toStoredPath(noteAbs),
  };
}
