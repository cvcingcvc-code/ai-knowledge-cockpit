import { cleanText } from "@/lib/pipeline/clean";
import { scanPii, redactText, type PiiFinding } from "@/lib/pipeline/pii";
import { structureContent, type StructuredMeta } from "@/lib/pipeline/structure";
import { scoreContent, type ScoreResult } from "@/lib/pipeline/score";
import type { PipelineEvent, PipelineRun } from "@/lib/telemetry/types";
import type { TopologyNode } from "@/components/telemetry/topology-canvas";

export interface FullNode extends TopologyNode {
  one_liner: string;
  principle: string;
  experiment: string;
  source_ref: string | null;
}

export interface BrowserSuggestedLink {
  nodeId: number;
  slug: string;
  title: string;
  domain: string;
  score: number;
  reason: string;
}

export interface ClientStagedItem {
  id: number;
  filename: string;
  sha256: string;
  rawText: string;
  cleanedText: string;
  bytesIn: number;
  bytesOut: number;
  piiFindings: PiiFinding[];
  meta?: StructuredMeta;
  links: BrowserSuggestedLink[];
  score?: ScoreResult;
  state: "staged" | "blocked" | "committed" | "rejected";
  createdAt: string;
}

export const SUPPORTED_BROWSER_EXTS = new Set([".md", ".markdown", ".txt", ".html", ".htm", ".json"]);

export async function sha256Hex(text: string): Promise<string> {
  const bytes = new TextEncoder().encode(text);
  const digest = await crypto.subtle.digest("SHA-256", bytes);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

export function matchLinksInBrowser(
  text: string,
  concepts: string[],
  nodes: FullNode[],
  limit = 5
): BrowserSuggestedLink[] {
  const bag = new Set<string>();
  for (const c of concepts) {
    for (const part of c.replace(/[^\p{L}\p{N}\s-]/gu, " ").trim().split(/\s+/)) {
      if (part.length >= 2) bag.add(part.toLowerCase());
    }
  }
  for (const w of (text.match(/[A-Za-z][A-Za-z0-9_-]{2,}/g) ?? []).slice(0, 30)) {
    bag.add(w.toLowerCase());
  }
  for (const w of (text.match(/[\u4e00-\u9fff]{2,6}/g) ?? []).slice(0, 30)) {
    bag.add(w);
  }
  const kws = Array.from(bag).slice(0, 14);
  return nodes
    .map((n) => {
      const hayTitle = n.title.toLowerCase();
      const hayBody = `${n.one_liner} ${n.principle}`.toLowerCase();
      let score = 0;
      const hits: string[] = [];
      for (const kw of kws) {
        if (hayTitle.includes(kw)) {
          score += 0.25;
          hits.push(kw);
        } else if (hayBody.includes(kw)) {
          score += 0.12;
          hits.push(kw);
        }
      }
      return {
        nodeId: n.id,
        slug: n.slug,
        title: n.title,
        domain: n.domain,
        score: Number(Math.min(0.99, score).toFixed(2)),
        reason: `命中: ${hits.slice(0, 3).join(", ")}`,
      };
    })
    .filter((x) => x.score > 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, limit);
}

/** Deterministic browser-side upload pipeline mirroring server runner.ts (zero Math.random). */
export async function executeBrowserUploadPipeline(params: {
  files: Array<{ name: string; text: string }>;
  nextRunId: number;
  nextItemIdStart: number;
  existingStaged: ClientStagedItem[];
  nodes: FullNode[];
}): Promise<{
  run: PipelineRun;
  events: PipelineEvent[];
  newStaged: ClientStagedItem[];
  summaryMsg: string;
}> {
  const { files, nextRunId: runId, existingStaged, nodes } = params;
  let nextItemId = params.nextItemIdStart;
  const startedAt = new Date().toISOString();
  const events: PipelineEvent[] = [];
  let seq = 0;

  const pushEv = (
    stage: PipelineEvent["stage"],
    status: PipelineEvent["status"],
    message: string,
    extra?: Partial<PipelineEvent>
  ) => {
    seq++;
    events.push({
      id: runId * 1000 + seq,
      run_id: runId,
      seq,
      ts: new Date().toISOString(),
      stage,
      status,
      item_ref: extra?.item_ref ?? `upload:${runId}`,
      source: "upload",
      bytes_in: extra?.bytes_in ?? null,
      bytes_out: extra?.bytes_out ?? null,
      duration_ms: extra?.duration_ms ?? 2,
      message: redactText(message),
      data_json: "{}",
    });
  };

  const newStaged: ClientStagedItem[] = [];
  let summaryMsg = "";

  for (const f of files) {
    const ext = f.name.includes(".") ? f.name.slice(f.name.lastIndexOf(".")).toLowerCase() : "";
    const rawBytes = new TextEncoder().encode(f.text).length;
    const sha = await sha256Hex(f.text);
    const itemRef = `upload:${sha.slice(0, 8)}`;

    pushEv("INGEST", "start", `ingest ${f.name} (${rawBytes} B)`, {
      item_ref: itemRef,
      bytes_in: rawBytes,
    });

    const dup = [...existingStaged, ...newStaged].find((s) => s.sha256 === sha);
    if (dup) {
      pushEv("DEDUP", "dropped", `DROPPED duplicate ${f.name} (matches #${dup.id})`, {
        item_ref: itemRef,
        bytes_in: rawBytes,
        bytes_out: 0,
      });
      summaryMsg = `重复文件已拦截：${f.name}（与条目 #${dup.id} 相同）`;
      continue;
    }

    pushEv("DEDUP", "kept", `KEPT new sha256:${sha.slice(0, 10)}`, {
      item_ref: itemRef,
      bytes_in: rawBytes,
    });

    if (!SUPPORTED_BROWSER_EXTS.has(ext)) {
      const id = nextItemId++;
      pushEv("EXTRACT", "blocked", `UNSUPPORTED ${ext || "(none)"} (${f.name})`, {
        item_ref: `ingest:${id}`,
      });
      newStaged.push({
        id,
        filename: f.name,
        sha256: sha,
        rawText: f.text.slice(0, 4000),
        cleanedText: "",
        bytesIn: rawBytes,
        bytesOut: 0,
        piiFindings: [],
        links: [],
        state: "blocked",
        createdAt: startedAt,
      });
      summaryMsg = `暂不支持 ${ext || "未知"} 格式，已原样拦截`;
      continue;
    }

    const cleaned = cleanText(f.text);
    pushEv(
      "CLEAN",
      "ok",
      `clean ${cleaned.bytesIn}B -> ${cleaned.bytesOut}B (-${cleaned.savedPct}%)`,
      {
        item_ref: itemRef,
        bytes_in: cleaned.bytesIn,
        bytes_out: cleaned.bytesOut,
      }
    );

    const pii = scanPii(cleaned.cleaned);
    const id = nextItemId++;
    if (pii.blocked) {
      const types = Array.from(
        new Set(pii.findings.filter((x) => x.severity === "high").map((x) => x.type))
      );
      pushEv(
        "PII_GATE",
        "blocked",
        `BLOCKED high-risk PII (${types.join(", ")}) count=${pii.findings.length}`,
        { item_ref: `ingest:${id}` }
      );
      newStaged.push({
        id,
        filename: f.name,
        sha256: sha,
        rawText: f.text,
        cleanedText: "",
        bytesIn: cleaned.bytesIn,
        bytesOut: cleaned.bytesOut,
        piiFindings: pii.findings,
        links: [],
        state: "blocked",
        createdAt: startedAt,
      });
      summaryMsg = `隐私闸门已拦截高危信息（${types.join(", ")}）！日志不含原文`;
      continue;
    }

    if (pii.hasWarn) {
      pushEv("PII_GATE", "warn", `PII warn count=${pii.findings.length}`, { item_ref: itemRef });
    } else {
      pushEv("PII_GATE", "ok", `PII gate clear`, { item_ref: itemRef });
    }

    const structured = structureContent({
      cleanedText: cleaned.cleaned,
      originalName: f.name,
      origin: "upload",
      source: "upload",
      sha256: sha,
    });
    pushEv("STRUCTURE", "ok", `frontmatter ok concepts:${structured.meta.concepts.length}`, {
      item_ref: itemRef,
    });

    const links = matchLinksInBrowser(cleaned.cleaned, structured.meta.concepts, nodes, 5);
    pushEv(
      "LINK",
      "ok",
      links.length > 0 ? `link -> ${links[0].slug} (${links[0].score})` : `link -> no close match`,
      { item_ref: itemRef }
    );

    const score = scoreContent({
      cleanedText: cleaned.cleaned,
      meta: structured.meta,
      links,
      hasPiiWarn: pii.hasWarn,
    });
    pushEv("SCORE", "ok", `score ${score.total} / 100`, { item_ref: itemRef });
    pushEv("STAGE", "ok", `staged ingest:${id} (${structured.meta.title})`, {
      item_ref: `ingest:${id}`,
      bytes_in: cleaned.bytesIn,
      bytes_out: cleaned.bytesOut,
    });

    newStaged.push({
      id,
      filename: f.name,
      sha256: sha,
      rawText: f.text,
      cleanedText: structured.markdownWithFrontmatter,
      bytesIn: cleaned.bytesIn,
      bytesOut: cleaned.bytesOut,
      piiFindings: pii.findings,
      meta: structured.meta,
      links,
      score,
      state: "staged",
      createdAt: startedAt,
    });
    summaryMsg = `${f.name} 清洗完成（-${cleaned.savedPct}%），评分 ${score.total}/100，已进入待复核台`;
  }

  const run: PipelineRun = {
    id: runId,
    kind: "upload",
    trigger: "manual",
    status: newStaged.some((x) => x.state === "blocked") ? "partial" : "succeeded",
    started_at: startedAt,
    finished_at: new Date().toISOString(),
    summary_json: "{}",
  };

  return { run, events, newStaged, summaryMsg: summaryMsg || `已运行清洗管道 Run #${runId}` };
}
