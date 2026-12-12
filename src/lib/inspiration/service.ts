import crypto from "node:crypto";
import { all, one, run } from "@/db";
import { cleanText } from "@/lib/pipeline/clean";
import { suggestLinks, type SuggestedLink } from "@/lib/pipeline/link";
import { scanPii, type PiiFinding } from "@/lib/pipeline/pii";
import { scoreContent, type ScoreResult } from "@/lib/pipeline/score";
import { structureContent } from "@/lib/pipeline/structure";
import { emitEvent, finishRun, startRun } from "@/lib/telemetry/emit";
import { KINDS, INSPIRATION_STATUS, kindLabel } from "./constants";

export { KINDS, INSPIRATION_STATUS, kindLabel };

export interface Inspiration {
  id: number;
  raw_text: string;
  kind: string;
  link_url: string | null;
  attachment_path: string | null;
  tags: string;
  ai_analysis_json: string | null;
  ai_analysis_at: string | null;
  status: string;
  created_at: string;
  updated_at: string;
}

export function listInspirations(params: { status?: string; q?: string; kind?: string } = {}) {
  const where: string[] = [];
  const args: unknown[] = [];
  if (params.status && params.status !== "all") {
    where.push("status = ?");
    args.push(params.status);
  }
  if (params.kind && params.kind !== "all") {
    where.push("kind = ?");
    args.push(params.kind);
  }
  if (params.q && params.q.trim()) {
    where.push("(raw_text LIKE ? OR tags LIKE ?)");
    const like = `%${params.q.trim()}%`;
    args.push(like, like);
  }
  return all<Inspiration>(
    `SELECT * FROM inspirations ${where.length ? "WHERE " + where.join(" AND ") : ""}
     ORDER BY CASE status WHEN 'inbox' THEN 0 WHEN 'analyzing' THEN 1 ELSE 2 END, id DESC`,
    args
  );
}

export function getInspiration(id: number) {
  return one<Inspiration>("SELECT * FROM inspirations WHERE id = ?", [id]);
}

export function createInspiration(input: {
  raw_text: string;
  kind?: string;
  link_url?: string;
  attachment_path?: string;
  tags?: string;
}) {
  const text = input.raw_text?.trim() ?? "";
  if (!text) throw new Error("灵感内容不能为空");
  const info = run(
    "INSERT INTO inspirations (raw_text,kind,link_url,attachment_path,tags) VALUES (?,?,?,?,?)",
    [text, input.kind ?? "thought", input.link_url ?? null, input.attachment_path ?? null, input.tags ?? ""]
  );
  return Number(info.lastInsertRowid);
}

/** AI analysis is stored beside the raw text, never replacing it. */
export function setAiAnalysis(id: number, analysis: unknown, status = "inbox") {
  const info = run(
    "UPDATE inspirations SET ai_analysis_json = ?, ai_analysis_at = datetime('now'), status = ?, updated_at = datetime('now') WHERE id = ?",
    [JSON.stringify(analysis), status, id]
  );
  return info.changes;
}

export function updateInspiration(id: number, patch: Partial<Pick<Inspiration, "status" | "tags" | "kind" | "link_url">>) {
  const fields: string[] = [];
  const args: unknown[] = [];
  // Allowlist, not Object.entries(patch): the column name is interpolated into
  // SQL, so a key coming from caller input would be an injection vector.
  for (const k of ["status", "tags", "kind", "link_url"] as const) {
    if (k in patch) {
      fields.push(`${k} = ?`);
      args.push(patch[k] as never);
    }
  }
  if (!fields.length) return 0;
  fields.push("updated_at = datetime('now')");
  args.push(id);
  return run(`UPDATE inspirations SET ${fields.join(", ")} WHERE id = ?`, args).changes;
}

export function deleteInspiration(id: number) {
  return run("DELETE FROM inspirations WHERE id = ?", [id]).changes;
}

export function inspirationStats() {
  const inbox = one<{ c: number }>("SELECT COUNT(*) AS c FROM inspirations WHERE status='inbox'");
  const total = one<{ c: number }>("SELECT COUNT(*) AS c FROM inspirations");
  return { inbox: inbox?.c ?? 0, total: total?.c ?? 0 };
}

export interface InspirationPipelineResult {
  ok: boolean;
  runId: number;
  id: number | null;
  item: Inspiration | null;
  duplicate?: boolean;
  blocked?: boolean;
  piiFindings: PiiFinding[];
  links: SuggestedLink[];
  score?: ScoreResult;
  message: string;
}

export function submitInspirationWithPipeline(input: {
  raw_text: string;
  kind?: string;
  link_url?: string;
  attachment_path?: string;
  tags?: string;
}): InspirationPipelineResult {
  const raw = input.raw_text?.trim() ?? "";
  if (!raw) throw new Error("灵感内容不能为空");

  const runId = startRun("inspiration", "manual");
  const norm = raw.toLowerCase().replace(/\s+/g, " ");
  const sha1 = crypto.createHash("sha1").update(norm, "utf8").digest("hex");
  const bytesIn = Buffer.byteLength(raw, "utf8");
  const tempRef = `spark:${sha1.slice(0, 8)}`;

  try {
    emitEvent(runId, {
      stage: "INGEST",
      status: "start",
      itemRef: tempRef,
      source: "inspiration",
      bytesIn,
      message: `ingest spark (${bytesIn} B)`,
    });

    // Dedup against recent 30 days inspirations
    const recent = all<Inspiration>(
      `SELECT * FROM inspirations WHERE created_at >= datetime('now', '-30 days') ORDER BY id DESC LIMIT 300`
    );
    const dup = recent.find(
      (r) =>
        crypto
          .createHash("sha1")
          .update(r.raw_text.trim().toLowerCase().replace(/\s+/g, " "), "utf8")
          .digest("hex") === sha1
    );
    if (dup) {
      emitEvent(runId, {
        stage: "DEDUP",
        status: "dropped",
        itemRef: `inspiration:${dup.id}`,
        source: "inspiration",
        bytesIn,
        bytesOut: 0,
        message: `DROPPED duplicate spark (matches inspiration:${dup.id})`,
      });
      finishRun(runId, "succeeded");
      return {
        ok: true,
        runId,
        id: dup.id,
        item: dup,
        duplicate: true,
        piiFindings: [],
        links: [],
        message: `近 30 天内已有相同灵感（#${dup.id}）`,
      };
    }

    emitEvent(runId, {
      stage: "DEDUP",
      status: "kept",
      itemRef: tempRef,
      source: "inspiration",
      bytesIn,
      message: `KEPT new spark sha1:${sha1.slice(0, 8)}`,
    });

    const cleaned = cleanText(raw);
    emitEvent(runId, {
      stage: "CLEAN",
      status: "ok",
      itemRef: tempRef,
      source: "inspiration",
      bytesIn: cleaned.bytesIn,
      bytesOut: cleaned.bytesOut,
      message: `clean spark ${cleaned.bytesIn}B -> ${cleaned.bytesOut}B`,
    });

    const pii = scanPii(cleaned.cleaned);
    if (pii.blocked) {
      const types = Array.from(new Set(pii.findings.filter((f) => f.severity === "high").map((f) => f.type)));
      emitEvent(runId, {
        stage: "PII_GATE",
        status: "blocked",
        itemRef: tempRef,
        source: "inspiration",
        message: `BLOCKED high-risk PII in spark (${types.join(", ")})`,
        data: { types, count: pii.findings.length },
      });
      finishRun(runId, "partial");
      return {
        ok: false,
        runId,
        id: null,
        item: null,
        blocked: true,
        piiFindings: pii.findings,
        links: [],
        message: `检测到高危敏感信息（${types.join(", ")}），已拦截未入库`,
      };
    } else if (pii.hasWarn) {
      emitEvent(runId, {
        stage: "PII_GATE",
        status: "warn",
        itemRef: tempRef,
        source: "inspiration",
        message: `PII warn in spark count=${pii.findings.length}`,
      });
    } else {
      emitEvent(runId, {
        stage: "PII_GATE",
        status: "ok",
        itemRef: tempRef,
        source: "inspiration",
        message: `PII gate clear`,
      });
    }

    const structured = structureContent({
      cleanedText: cleaned.cleaned,
      originalName: "spark.md",
      origin: "inspiration",
      source: "inspiration",
      sha256: sha1,
    });
    const links = suggestLinks(cleaned.cleaned, structured.meta.concepts, 5);
    emitEvent(runId, {
      stage: "LINK",
      status: "ok",
      itemRef: tempRef,
      source: "inspiration",
      message: links.length > 0 ? `spark -> ${links[0].slug} (${links[0].score})` : `spark -> no close node`,
      data: { links: links.map((l) => ({ slug: l.slug, score: l.score })) },
    });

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
      source: "inspiration",
      message: `score ${score.total} / 100`,
      data: { total: score.total },
    });

    const mergedTags = input.tags?.trim()
      ? input.tags.trim()
      : structured.meta.tags.join(",");
    const id = createInspiration({
      raw_text: raw,
      kind: input.kind ?? "thought",
      link_url: input.link_url,
      attachment_path: input.attachment_path,
      tags: mergedTags,
    });

    emitEvent(runId, {
      stage: "COMMIT",
      status: "ok",
      itemRef: `inspiration:${id}`,
      source: "inspiration",
      message: `COMMIT inspiration:${id} (score ${score.total})`,
      data: { id, score: score.total, topLink: links[0]?.slug ?? null },
    });

    finishRun(runId, "succeeded");
    return {
      ok: true,
      runId,
      id,
      item: getInspiration(id) ?? null,
      piiFindings: pii.findings,
      links,
      score,
      message: links.length > 0
        ? `已记下 · 建议关联 ${links[0].title} · 评分 ${score.total}`
        : `已记下 · 评分 ${score.total}`,
    };
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    emitEvent(runId, {
      stage: "ERROR",
      status: "error",
      itemRef: tempRef,
      source: "inspiration",
      message: `ERROR ${msg}`,
    });
    finishRun(runId, "failed");
    throw err;
  }
}
