import React, { useEffect, useMemo, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import {
  Activity,
  Upload,
  CheckCircle2,
  Lightbulb,
  BookOpen,
  Play,
  Pause,
  Film,
  ShieldAlert,
  Check,
  X,
  Search,
  Sparkles,
  RotateCcw,
} from "lucide-react";
import { computeFrameState } from "@/lib/telemetry/deterministic";
import type { PipelineEvent, PipelineRun, TelemetryGlobalStats } from "@/lib/telemetry/types";
import type { AiLearningLabMeta } from "@/lib/sources/ai-learning-lab";
import { cleanText } from "@/lib/pipeline/clean";
import { scanPii, redactText, type PiiFinding } from "@/lib/pipeline/pii";
import { structureContent, type StructuredMeta } from "@/lib/pipeline/structure";
import { scoreContent, type ScoreResult } from "@/lib/pipeline/score";
import { TopologyCanvas, type TopologyEdge, type TopologyNode } from "@/components/telemetry/topology-canvas";
import { BentoCards } from "@/components/telemetry/bento-cards";
import { TerminalPanel } from "@/components/telemetry/terminal-panel";

interface FullNode extends TopologyNode {
  one_liner: string;
  principle: string;
  experiment: string;
  source_ref: string | null;
}

interface SnapshotData {
  exportedAt: string;
  stats: TelemetryGlobalStats;
  runs: Array<{ run: PipelineRun; events: PipelineEvent[] }>;
  nodes: FullNode[];
  edges: TopologyEdge[];
  labMeta: AiLearningLabMeta;
  hasVideo: boolean;
}

interface ClientStagedItem {
  id: number;
  filename: string;
  sha256: string;
  rawText: string;
  cleanedText: string;
  bytesIn: number;
  bytesOut: number;
  piiFindings: PiiFinding[];
  meta?: StructuredMeta;
  links: Array<{ nodeId: number; slug: string; title: string; domain: string; score: number; reason: string }>;
  score?: ScoreResult;
  state: "staged" | "blocked" | "committed" | "rejected";
  createdAt: string;
}

interface ClientInspiration {
  id: number;
  text: string;
  linkUrl?: string;
  score: number;
  topLink?: string;
  createdAt: string;
}

const STORAGE_KEY = "akc_netlify_overlay_v1";

async function sha256Hex(text: string): Promise<string> {
  const bytes = new TextEncoder().encode(text);
  const digest = await crypto.subtle.digest("SHA-256", bytes);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

function matchLinksInBrowser(text: string, concepts: string[], nodes: FullNode[], limit = 5) {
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
  const scored = nodes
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
    .sort((a, b) => b.score - a.score);
  return scored.slice(0, limit);
}

function App() {
  const [snap, setSnap] = useState<SnapshotData | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [tab, setTab] = useState<"cockpit" | "ingest" | "review" | "knowledge">("cockpit");

  // Local interactive overlay persisted in localStorage
  const [extraNodes, setExtraNodes] = useState<FullNode[]>([]);
  const [extraEdges, setExtraEdges] = useState<TopologyEdge[]>([]);
  const [extraRuns, setExtraRuns] = useState<Array<{ run: PipelineRun; events: PipelineEvent[] }>>([]);
  const [stagedItems, setStagedItems] = useState<ClientStagedItem[]>([]);
  const [inspirations, setInspirations] = useState<ClientInspiration[]>([]);

  // Cockpit playback state
  const [selectedRunId, setSelectedRunId] = useState<number>(1);
  const [frame, setFrame] = useState<number>(0);
  const [playing, setPlaying] = useState<boolean>(true);
  const [videoOpen, setVideoOpen] = useState<boolean>(false);
  const [sparkOpen, setSparkOpen] = useState<boolean>(false);
  const [sparkText, setSparkText] = useState<string>("");
  const [sparkUrl, setSparkUrl] = useState<string>("");
  const [toast, setToast] = useState<string | null>(null);
  const [searchQ, setSearchQ] = useState<string>("");
  const [selectedReviewId, setSelectedReviewId] = useState<number | null>(null);
  const [checkedLinks, setCheckedLinks] = useState<number[]>([]);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const fps = 60;
  const totalFrames = 900; // 15s @ 60fps

  useEffect(() => {
    fetch("/snapshot.json")
      .then((r) => {
        if (!r.ok) throw new Error(`HTTP ${r.status}`);
        return r.json();
      })
      .then((data: SnapshotData) => {
        setSnap(data);
        if (data.runs.length > 0) {
          setSelectedRunId(data.runs[0].run.id);
        }
      })
      .catch((e) => setError(e instanceof Error ? e.message : String(e)));

    try {
      const saved = localStorage.getItem(STORAGE_KEY);
      if (saved) {
        const p = JSON.parse(saved);
        setExtraNodes(p.extraNodes ?? []);
        setExtraEdges(p.extraEdges ?? []);
        setExtraRuns(p.extraRuns ?? []);
        setStagedItems(p.stagedItems ?? []);
        setInspirations(p.inspirations ?? []);
      }
    } catch {
      /* ignore */
    }
  }, []);

  useEffect(() => {
    try {
      localStorage.setItem(
        STORAGE_KEY,
        JSON.stringify({ extraNodes, extraEdges, extraRuns, stagedItems, inspirations })
      );
    } catch {
      /* ignore */
    }
  }, [extraNodes, extraEdges, extraRuns, stagedItems, inspirations]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.shiftKey && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setSparkOpen(true);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  useEffect(() => {
    if (!playing || tab !== "cockpit") return;
    let raf = 0;
    let last = performance.now();
    const tick = (now: number) => {
      if (now - last >= 1000 / fps) {
        last = now;
        setFrame((f) => (f + 1) % totalFrames);
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [playing, tab]);

  const allNodes = useMemo(() => [...(snap?.nodes ?? []), ...extraNodes], [snap, extraNodes]);
  const allEdges = useMemo(() => [...(snap?.edges ?? []), ...extraEdges], [snap, extraEdges]);
  const allRuns = useMemo(() => [...extraRuns, ...(snap?.runs ?? [])], [snap, extraRuns]);

  const activeRunEntry = useMemo(
    () => allRuns.find((r) => r.run.id === selectedRunId) ?? allRuns[0] ?? null,
    [allRuns, selectedRunId]
  );

  const mergedStats = useMemo<TelemetryGlobalStats>(() => {
    const base = snap?.stats ?? {
      runs_total: 0,
      events_total: 0,
      knowledge_nodes: 0,
      knowledge_verified: 0,
      knowledge_relations: 0,
      inspirations_total: 0,
      staged_pending: 0,
      topics_total: 0,
      contents_total: 0,
      bytes_in_total: 0,
      bytes_out_total: 0,
      bytes_saved_total: 0,
      dedup_kept: 0,
      dedup_dropped: 0,
      pii_warn: 0,
      pii_blocked: 0,
      sources_breakdown: [],
    };
    let extraEvCount = 0;
    let extraIn = 0;
    let extraOut = 0;
    let extraKept = 0;
    let extraDrop = 0;
    let extraWarn = 0;
    let extraBlock = 0;
    const srcMap = new Map<string, number>();
    for (const s of base.sources_breakdown) srcMap.set(s.source, s.count);
    for (const r of extraRuns) {
      extraEvCount += r.events.length;
      for (const ev of r.events) {
        if (ev.stage === "INGEST" && ev.status === "start") {
          const k = ev.source || "upload";
          srcMap.set(k, (srcMap.get(k) ?? 0) + 1);
        }
        if (ev.stage === "CLEAN" && ev.status === "ok") {
          extraIn += ev.bytes_in ?? 0;
          extraOut += ev.bytes_out ?? 0;
        }
        if (ev.status === "kept") extraKept++;
        if (ev.status === "dropped") extraDrop++;
        if (ev.status === "warn") extraWarn++;
        if (ev.status === "blocked") extraBlock++;
      }
    }
    return {
      ...base,
      runs_total: base.runs_total + extraRuns.length,
      events_total: base.events_total + extraEvCount,
      knowledge_nodes: allNodes.length,
      knowledge_relations: allEdges.length,
      inspirations_total: base.inspirations_total + inspirations.length,
      staged_pending: stagedItems.filter((i) => i.state === "staged").length,
      bytes_in_total: base.bytes_in_total + extraIn,
      bytes_out_total: base.bytes_out_total + extraOut,
      bytes_saved_total: Math.max(0, base.bytes_in_total + extraIn - (base.bytes_out_total + extraOut)),
      dedup_kept: base.dedup_kept + extraKept,
      dedup_dropped: base.dedup_dropped + extraDrop,
      pii_warn: base.pii_warn + extraWarn,
      pii_blocked: base.pii_blocked + extraBlock,
      sources_breakdown: Array.from(srcMap.entries())
        .map(([source, count]) => ({ source, count }))
        .sort((a, b) => b.count - a.count),
    };
  }, [snap, extraRuns, allNodes.length, allEdges.length, inspirations.length, stagedItems]);

  const frameState = useMemo(() => {
    return computeFrameState(activeRunEntry?.events ?? [], frame, totalFrames, fps);
  }, [activeRunEntry, frame]);

  const runBrowserUploadPipeline = async (files: Array<{ name: string; text: string }>) => {
    if (files.length === 0) return;
    const runId = Math.max(100, ...allRuns.map((r) => r.run.id)) + 1;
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

      pushEv("INGEST", "start", `ingest ${f.name} (${rawBytes} B)`, { item_ref: itemRef, bytes_in: rawBytes });

      const dup = stagedItems.find((s) => s.sha256 === sha);
      if (dup) {
        pushEv("DEDUP", "dropped", `DROPPED duplicate ${f.name} (matches #${dup.id})`, {
          item_ref: itemRef,
          bytes_in: rawBytes,
          bytes_out: 0,
        });
        summaryMsg = `重复文件已拦截：${f.name}（与条目 #${dup.id} 相同）`;
        continue;
      }

      pushEv("DEDUP", "kept", `KEPT new sha256:${sha.slice(0, 10)}`, { item_ref: itemRef, bytes_in: rawBytes });

      if (![".md", ".markdown", ".txt", ".html", ".htm", ".json"].includes(ext)) {
        const id = Date.now() + Math.floor(Math.random() * 100);
        pushEv("EXTRACT", "blocked", `UNSUPPORTED ${ext || "(none)"} (${f.name})`, { item_ref: `ingest:${id}` });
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
        summaryMsg = `暂不支持 ${ext} 格式，已原样拦截`;
        continue;
      }

      const cleaned = cleanText(f.text);
      pushEv("CLEAN", "ok", `clean ${cleaned.bytesIn}B -> ${cleaned.bytesOut}B (-${cleaned.savedPct}%)`, {
        item_ref: itemRef,
        bytes_in: cleaned.bytesIn,
        bytes_out: cleaned.bytesOut,
      });

      const pii = scanPii(cleaned.cleaned);
      const id = Math.max(1, ...stagedItems.map((s) => s.id), ...newStaged.map((s) => s.id)) + 1;
      if (pii.blocked) {
        const types = Array.from(new Set(pii.findings.filter((x) => x.severity === "high").map((x) => x.type)));
        pushEv("PII_GATE", "blocked", `BLOCKED high-risk PII (${types.join(", ")}) count=${pii.findings.length}`, {
          item_ref: `ingest:${id}`,
        });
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
      pushEv("STRUCTURE", "ok", `frontmatter ok concepts:${structured.meta.concepts.length}`, { item_ref: itemRef });

      const links = matchLinksInBrowser(cleaned.cleaned, structured.meta.concepts, allNodes, 5);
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

    const newRun: PipelineRun = {
      id: runId,
      kind: "upload",
      trigger: "manual",
      status: newStaged.some((x) => x.state === "blocked") ? "partial" : "succeeded",
      started_at: startedAt,
      finished_at: new Date().toISOString(),
      summary_json: "{}",
    };

    if (newStaged.length > 0) {
      setStagedItems((prev) => [...newStaged, ...prev]);
      setSelectedReviewId(newStaged[0].id);
      setCheckedLinks(newStaged[0].links.slice(0, 2).map((l) => l.nodeId));
    }
    setExtraRuns((prev) => [{ run: newRun, events }, ...prev]);
    setSelectedRunId(runId);
    setFrame(0);
    setPlaying(true);
    setToast(summaryMsg || `已运行清洗管道 Run #${runId}`);
  };

  const handleBrowserFiles = async (fileList: File[]) => {
    const loaded: Array<{ name: string; text: string }> = [];
    for (const f of fileList) {
      loaded.push({ name: f.name, text: await f.text() });
    }
    await runBrowserUploadPipeline(loaded);
  };

  const handleSparkSubmit = async () => {
    const raw = sparkText.trim();
    if (!raw) return;
    const runId = Math.max(100, ...allRuns.map((r) => r.run.id)) + 1;
    const startedAt = new Date().toISOString();
    const cleaned = cleanText(raw);
    const pii = scanPii(cleaned.cleaned);
    const events: PipelineEvent[] = [];
    let seq = 0;
    const pushEv = (stage: PipelineEvent["stage"], status: PipelineEvent["status"], message: string) => {
      seq++;
      events.push({
        id: runId * 1000 + seq,
        run_id: runId,
        seq,
        ts: new Date().toISOString(),
        stage,
        status,
        item_ref: `spark:${runId}`,
        source: "inspiration",
        bytes_in: cleaned.bytesIn,
        bytes_out: cleaned.bytesOut,
        duration_ms: 1,
        message: redactText(message),
        data_json: "{}",
      });
    };

    pushEv("INGEST", "start", `ingest spark (${cleaned.bytesIn} B)`);
    pushEv("CLEAN", "ok", `clean spark ${cleaned.bytesIn}B -> ${cleaned.bytesOut}B`);
    if (pii.blocked) {
      pushEv("PII_GATE", "blocked", `BLOCKED high-risk PII in spark`);
      setExtraRuns((prev) => [
        {
          run: {
            id: runId,
            kind: "inspiration",
            trigger: "manual",
            status: "partial",
            started_at: startedAt,
            finished_at: new Date().toISOString(),
            summary_json: "{}",
          },
          events,
        },
        ...prev,
      ]);
      setSelectedRunId(runId);
      setFrame(0);
      setToast("灵感含高危敏感信息，已被隐私闸门拦截！");
      return;
    }

    pushEv("PII_GATE", "ok", "PII gate clear");
    const structured = structureContent({
      cleanedText: cleaned.cleaned,
      originalName: "spark.md",
      origin: "inspiration",
      source: "inspiration",
      sha256: await sha256Hex(raw),
    });
    const links = matchLinksInBrowser(cleaned.cleaned, structured.meta.concepts, allNodes, 3);
    pushEv("LINK", "ok", links.length > 0 ? `spark -> ${links[0].slug} (${links[0].score})` : `spark -> no close node`);
    const score = scoreContent({ cleanedText: cleaned.cleaned, meta: structured.meta, links, hasPiiWarn: pii.hasWarn });
    pushEv("SCORE", "ok", `score ${score.total} / 100`);
    const id = Date.now();
    pushEv("COMMIT", "ok", `COMMIT inspiration:${id} (score ${score.total})`);

    setInspirations((prev) => [
      {
        id,
        text: raw,
        linkUrl: sparkUrl.trim() || undefined,
        score: score.total,
        topLink: links[0]?.title,
        createdAt: startedAt,
      },
      ...prev,
    ]);
    setExtraRuns((prev) => [
      {
        run: {
          id: runId,
          kind: "inspiration",
          trigger: "manual",
          status: "succeeded",
          started_at: startedAt,
          finished_at: new Date().toISOString(),
          summary_json: "{}",
        },
        events,
      },
      ...prev,
    ]);
    setSelectedRunId(runId);
    setFrame(0);
    setPlaying(true);
    setSparkText("");
    setSparkUrl("");
    setSparkOpen(false);
    setToast(
      links.length > 0
        ? `灵感已入库 · 建议关联 ${links[0].title} · 评分 ${score.total}/100`
        : `灵感已入库 · 评分 ${score.total}/100`
    );
  };

  const approveStaged = (item: ClientStagedItem) => {
    if (item.state === "blocked") return;
    const newNodeId = Math.max(1000, ...allNodes.map((n) => n.id)) + 1;
    const title = item.meta?.title || item.filename;
    const slug = `user-${newNodeId}`;
    const newNode: FullNode = {
      id: newNodeId,
      slug,
      title,
      domain: item.meta?.tags?.[0] || "agent",
      level: 2,
      status: "learning",
      confidence: "verified",
      one_liner: item.meta?.summary || title,
      principle: item.cleanedText,
      experiment: "",
      source_ref: `upload:${item.sha256.slice(0, 10)}`,
    };
    const newEdges: TopologyEdge[] = checkedLinks.map((targetId) => ({
      from_id: newNodeId,
      to_id: targetId,
      relation_type: "related",
    }));

    setExtraNodes((prev) => [...prev, newNode]);
    setExtraEdges((prev) => [...prev, ...newEdges]);
    setStagedItems((prev) =>
      prev.map((x) => (x.id === item.id ? { ...x, state: "committed" } : x))
    );
    setToast(`已批准入知识库：「${title}」已长入 3D 拓扑图（+${newEdges.length} 条关联边）`);
    setTab("cockpit");
  };

  const rejectStaged = (id: number) => {
    setStagedItems((prev) => prev.map((x) => (x.id === id ? { ...x, state: "rejected" } : x)));
    setToast(`已拒绝条目 #${id}`);
  };

  const resetLocalOverlay = () => {
    setExtraNodes([]);
    setExtraEdges([]);
    setExtraRuns([]);
    setStagedItems([]);
    setInspirations([]);
    localStorage.removeItem(STORAGE_KEY);
    if (snap?.runs[0]) setSelectedRunId(snap.runs[0].run.id);
    setToast("已重置浏览器端临时体验记录，恢复至真实数据库基线快照");
  };

  const mono = {
    fontFamily: '"JetBrains Mono", "Cascadia Mono", ui-monospace, monospace',
    fontVariantNumeric: "tabular-nums" as const,
  };

  if (error) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#F3F2EE] p-8 text-sm text-[#D2463C]">
        加载真实数据快照失败：{error}
      </div>
    );
  }

  if (!snap) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#F3F2EE] text-xs text-[#6B6B76]" style={mono}>
        LOADING AI KNOWLEDGE COCKPIT REAL SNAPSHOT...
      </div>
    );
  }

  const pendingReview = stagedItems.filter((x) => x.state === "staged" || x.state === "blocked");
  const activeReview = pendingReview.find((x) => x.id === selectedReviewId) ?? pendingReview[0] ?? null;
  const filteredNodes = searchQ.trim()
    ? allNodes.filter(
        (n) =>
          n.title.toLowerCase().includes(searchQ.toLowerCase()) ||
          n.domain.toLowerCase().includes(searchQ.toLowerCase()) ||
          n.one_liner.toLowerCase().includes(searchQ.toLowerCase())
      )
    : allNodes;

  return (
    <div className="min-h-screen bg-[#F3F2EE] text-[#16161D]">
      {/* Global top nav */}
      <header className="sticky top-0 z-30 border-b border-[#E4E2DC] bg-white/90 backdrop-blur">
        <div className="mx-auto flex max-w-[1140px] flex-wrap items-center justify-between gap-2 px-4 py-2.5">
          <div className="flex items-center gap-2.5">
            <span className="grid h-7 w-7 place-items-center rounded-lg bg-[#16161D] text-xs font-bold text-white">
              ✦
            </span>
            <div>
              <div className="text-xs font-bold tracking-tight" style={mono}>
                AI KNOWLEDGE COCKPIT
              </div>
              <div className="text-[10px] text-[#6B6B76]">
                真实数据知识驾驶舱 · {allNodes.length} 节点 · {allEdges.length} 关系 · 零假数据
              </div>
            </div>
          </div>

          <nav className="flex flex-wrap items-center gap-1 text-xs">
            {[
              { id: "cockpit", label: "实时驾驶舱", icon: Activity },
              { id: "ingest", label: "文件清洗台", icon: Upload },
              {
                id: "review",
                label: `复核台${pendingReview.length ? ` (${pendingReview.length})` : ""}`,
                icon: CheckCircle2,
              },
              { id: "knowledge", label: `知识百科 (${allNodes.length})`, icon: BookOpen },
            ].map((item) => {
              const Icon = item.icon;
              const active = tab === item.id;
              return (
                <button
                  key={item.id}
                  onClick={() => setTab(item.id as typeof tab)}
                  className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 font-medium transition-colors ${
                    active ? "bg-[#16161D] text-white" : "text-[#6B6B76] hover:bg-[#F3F2EE] hover:text-[#16161D]"
                  }`}
                >
                  <Icon size={13} />
                  {item.label}
                </button>
              );
            })}
          </nav>

          <div className="flex items-center gap-1.5">
            <button
              onClick={() => setSparkOpen(true)}
              className="inline-flex items-center gap-1 rounded-lg border border-[#E4E2DC] bg-white px-2.5 py-1.5 text-xs font-medium hover:bg-[#F3F2EE]"
            >
              <Lightbulb size={13} className="text-[#E0605A]" />
              速记灵感
            </button>
            {snap.hasVideo && (
              <button
                onClick={() => setVideoOpen(true)}
                className="inline-flex items-center gap-1 rounded-lg bg-[#6E6FE0] px-2.5 py-1.5 text-xs font-medium text-white hover:opacity-90"
              >
                <Film size={13} />
                60fps 成片
              </button>
            )}
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-[1140px] px-4 py-4">
        {toast && (
          <div className="mb-3 flex items-center justify-between rounded-xl border border-[#1F9D6B]/30 bg-[#1F9D6B]/10 px-3.5 py-2 text-xs text-[#16161D]">
            <span>{toast}</span>
            <button onClick={() => setToast(null)} className="text-[#6B6B76] hover:text-[#16161D]">
              <X size={14} />
            </button>
          </div>
        )}

        {/* TAB 1: COCKPIT */}
        {tab === "cockpit" && (
          <div className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#E4E2DC] bg-white px-3.5 py-2 text-xs">
              <div className="flex flex-wrap items-center gap-2">
                <select
                  value={selectedRunId}
                  onChange={(e) => {
                    setSelectedRunId(Number(e.target.value));
                    setFrame(0);
                    setPlaying(true);
                  }}
                  className="rounded-lg border border-[#E4E2DC] bg-[#F3F2EE] px-2.5 py-1 text-xs font-medium"
                  style={mono}
                >
                  {allRuns.map((r) => (
                    <option key={r.run.id} value={r.run.id}>
                      Run #{r.run.id} · {r.run.kind} ({r.events.length} events · {r.run.status})
                    </option>
                  ))}
                </select>
                <button
                  onClick={() => setPlaying((p) => !p)}
                  className="inline-flex items-center gap-1 rounded-lg border border-[#E4E2DC] px-2.5 py-1 hover:bg-[#F3F2EE]"
                >
                  {playing ? <Pause size={12} /> : <Play size={12} />}
                  {playing ? "暂停" : "播放"}
                </button>
                <button
                  onClick={() =>
                    runBrowserUploadPipeline([
                      {
                        name: "demo-clean-note.md",
                        text: "\uFEFF# Transformer 注意力机制笔记\n\n\n参考链接 https://arxiv.org/abs/1706.03762?utm_source=x&fbclid=123\n\n## 核心原理\nSelf-Attention 通过 Q/K/V 缩放点积计算上下文权重，实验收敛 loss=0.412。\n",
                      },
                    ])
                  }
                  className="inline-flex items-center gap-1 rounded-lg bg-[#1F9D6B] px-2.5 py-1 font-medium text-white hover:opacity-90"
                >
                  <Sparkles size={12} />
                  实测清洗一段笔记
                </button>
                <button
                  onClick={() =>
                    runBrowserUploadPipeline([
                      {
                        name: "secret-leak-test.md",
                        text: "# 含密钥测试文件\nOPENAI_API_KEY=sk-demoSecretKey998877665544332211\n",
                      },
                    ])
                  }
                  className="inline-flex items-center gap-1 rounded-lg border border-[#D2463C]/40 px-2.5 py-1 font-medium text-[#D2463C] hover:bg-[#D2463C]/10"
                >
                  <ShieldAlert size={12} />
                  测试 PII 隐私拦截
                </button>
              </div>
              <div className="flex items-center gap-2 text-[11px] text-[#6B6B76]">
                <span>拖拽 .md/.txt 文件到拓扑图即可实时清洗</span>
                {extraRuns.length > 0 && (
                  <button
                    onClick={resetLocalOverlay}
                    className="inline-flex items-center gap-1 rounded border border-[#E4E2DC] px-2 py-0.5 text-[10px] hover:bg-[#F3F2EE]"
                  >
                    <RotateCcw size={10} />
                    重置体验
                  </button>
                )}
              </div>
            </div>

            {/* 1080x1350 Cockpit Board */}
            <div className="overflow-x-auto pb-4">
              <div
                className="mx-auto flex flex-col justify-between rounded-2xl border border-[#E4E2DC] bg-[#F3F2EE] p-3.5 shadow-sm"
                style={{ width: 1080, height: 1350, boxSizing: "border-box" }}
              >
                <div className="flex h-[58px] items-center justify-between rounded-[14px] border border-[#E4E2DC] bg-white px-4">
                  <div className="flex items-center gap-3">
                    <span className="grid h-7 w-7 place-items-center rounded-lg bg-[#16161D] text-xs font-bold text-white">
                      ✦
                    </span>
                    <div>
                      <div className="text-[13px] font-bold tracking-tight" style={mono}>
                        AI KNOWLEDGE COCKPIT · LIVE PIPELINE
                      </div>
                      <div className="text-[9.5px] text-[#6B6B76]" style={mono}>
                        {activeRunEntry
                          ? `REPLAY · run #${activeRunEntry.run.id} · ${activeRunEntry.run.started_at.slice(0, 10)} · ${activeRunEntry.run.kind}`
                          : "REAL SNAPSHOT TELEMETRY"}
                      </div>
                    </div>
                  </div>
                  <div className="flex items-center gap-2.5 text-[10px]" style={mono}>
                    <span className="rounded-full border border-[#E4E2DC] bg-[#F3F2EE] px-2.5 py-1">
                      {mergedStats.knowledge_nodes} NODES
                    </span>
                    <span className="rounded-full border border-[#E4E2DC] bg-[#F3F2EE] px-2.5 py-1">
                      {mergedStats.knowledge_relations} EDGES
                    </span>
                    <span className="rounded-full border border-[#E4E2DC] bg-[#F3F2EE] px-2.5 py-1">
                      {mergedStats.runs_total} RUNS
                    </span>
                    <span className="flex items-center gap-1.5 rounded-full bg-[#1F9D6B]/15 px-3 py-1 font-semibold text-[#1F9D6B]">
                      <span className="h-2 w-2 rounded-full bg-[#1F9D6B]" />
                      LIVE
                    </span>
                  </div>
                </div>

                <div className="my-2.5">
                  <TopologyCanvas
                    nodes={allNodes}
                    edges={allEdges}
                    frameState={frameState}
                    width={1052}
                    height={595}
                    isEmpty={false}
                    onFileDrop={handleBrowserFiles}
                  />
                </div>

                <BentoCards
                  frameState={frameState}
                  globalStats={mergedStats}
                  labMeta={snap.labMeta}
                  isReplay={true}
                />

                <div className="mt-2.5">
                  <TerminalPanel
                    frameState={frameState}
                    globalStats={mergedStats}
                    activeRun={activeRunEntry?.run ?? null}
                    isReplay={true}
                    watermark="@kiYuanly"
                  />
                </div>
              </div>
            </div>
          </div>
        )}

        {/* TAB 2: INGEST */}
        {tab === "ingest" && (
          <div className="space-y-4">
            <div className="rounded-2xl border-2 border-dashed border-[#E4E2DC] bg-white p-10 text-center">
              <Upload size={28} className="mx-auto text-[#6B6B76]" />
              <div className="mt-2 text-sm font-semibold">拖拽或选择真实文件，在线运行 9 段确定性清洗管道</div>
              <p className="mt-1 text-xs text-[#6B6B76]">
                支持 .md / .txt / .html / .json · 与本地 SQLite 引擎共享同一套 clean / pii / structure / score 源码
              </p>
              <input
                ref={fileInputRef}
                type="file"
                multiple
                className="hidden"
                onChange={(e) => {
                  if (e.target.files) handleBrowserFiles(Array.from(e.target.files));
                  e.target.value = "";
                }}
              />
              <div className="mt-4 flex flex-wrap items-center justify-center gap-2">
                <button
                  onClick={() => fileInputRef.current?.click()}
                  className="rounded-lg bg-[#16161D] px-4 py-2 text-xs font-medium text-white hover:opacity-90"
                >
                  选择本地文件上传
                </button>
                <button
                  onClick={() =>
                    runBrowserUploadPipeline([
                      {
                        name: "rag-retrieval-notes.md",
                        text: "\uFEFF# RAG 检索失败排查手册\n\n\n参考 https://example.com/rag?utm_campaign=test&v=2\n\n## 常见误区\n分块过大导致召回率下降，建议结合 FTS5 关键词 + 向量重排，实测命中率提升 34.5%。\n",
                      },
                    ])
                  }
                  className="rounded-lg border border-[#E4E2DC] px-4 py-2 text-xs font-medium hover:bg-[#F3F2EE]"
                >
                  用示例笔记测试清洗
                </button>
              </div>
            </div>

            <div className="rounded-2xl border border-[#E4E2DC] bg-white p-4">
              <div className="mb-2 text-sm font-semibold">本会话接入记录（{stagedItems.length}）</div>
              {stagedItems.length === 0 ? (
                <div className="py-6 text-center text-xs text-[#6B6B76]">暂无上传记录，上传后会立刻展示清洗压缩率与评分</div>
              ) : (
                <div className="divide-y divide-[#F3F2EE] text-xs">
                  {stagedItems.map((it) => (
                    <div key={it.id} className="flex items-center justify-between py-2.5">
                      <div>
                        <div className="font-semibold">#{it.id} · {it.filename}</div>
                        <div className="text-[11px] text-[#6B6B76]" style={mono}>
                          sha256:{it.sha256.slice(0, 10)} · {it.bytesIn}B → {it.bytesOut}B
                          {it.score ? ` · score ${it.score.total}/100` : ""}
                        </div>
                      </div>
                      <div className="flex items-center gap-2">
                        <span
                          className={`rounded-full px-2 py-0.5 text-[10px] font-semibold uppercase ${
                            it.state === "committed"
                              ? "bg-[#1F9D6B]/15 text-[#1F9D6B]"
                              : it.state === "blocked"
                              ? "bg-[#D2463C]/15 text-[#D2463C]"
                              : "bg-[#3E8EE6]/15 text-[#3E8EE6]"
                          }`}
                        >
                          {it.state}
                        </span>
                        {it.state === "staged" && (
                          <button
                            onClick={() => {
                              setSelectedReviewId(it.id);
                              setCheckedLinks(it.links.slice(0, 2).map((l) => l.nodeId));
                              setTab("review");
                            }}
                            className="rounded border border-[#E4E2DC] px-2 py-0.5 hover:bg-[#F3F2EE]"
                          >
                            去复核
                          </button>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}

        {/* TAB 3: REVIEW */}
        {tab === "review" && (
          <div className="rounded-2xl border border-[#E4E2DC] bg-white p-4">
            <div className="mb-3 flex items-center justify-between">
              <div>
                <h2 className="text-base font-bold">待入库复核台（人在环中）</h2>
                <p className="text-xs text-[#6B6B76]">
                  左右对比原文与清洗稿，勾选关联知识点并批准后，新节点与关系将实时长入 3D 拓扑图；高危 PII 拦截项禁止批准。
                </p>
              </div>
              <span className="rounded-full bg-[#3E8EE6]/15 px-2.5 py-1 text-xs font-semibold text-[#3E8EE6]">
                待处理 {pendingReview.length}
              </span>
            </div>

            {pendingReview.length === 0 ? (
              <div className="py-10 text-center text-xs text-[#6B6B76]">
                暂无待复核条目，请先在「实时驾驶舱」或「文件清洗台」上传文件。
              </div>
            ) : (
              <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
                <div className="space-y-1.5 lg:col-span-4">
                  {pendingReview.map((it) => (
                    <button
                      key={it.id}
                      onClick={() => {
                        setSelectedReviewId(it.id);
                        setCheckedLinks(it.links.slice(0, 2).map((l) => l.nodeId));
                      }}
                      className={`w-full rounded-xl border p-2.5 text-left text-xs ${
                        activeReview?.id === it.id ? "border-[#16161D] bg-[#F3F2EE]" : "border-[#E4E2DC]"
                      }`}
                    >
                      <div className="flex items-center justify-between">
                        <span className="font-semibold">#{it.id} {it.filename}</span>
                        <span
                          className={`rounded px-1.5 py-0.5 text-[10px] font-semibold uppercase ${
                            it.state === "blocked" ? "bg-[#D2463C]/15 text-[#D2463C]" : "bg-[#3E8EE6]/15 text-[#3E8EE6]"
                          }`}
                        >
                          {it.state}
                        </span>
                      </div>
                      <div className="mt-1 text-[11px] text-[#6B6B76]" style={mono}>
                        {it.bytesIn}B → {it.bytesOut}B
                      </div>
                    </button>
                  ))}
                </div>

                <div className="space-y-3 lg:col-span-8">
                  {activeReview && (
                    <>
                      {activeReview.piiFindings.length > 0 && (
                        <div className="rounded-xl border border-[#D2463C]/40 bg-[#D2463C]/10 p-3 text-xs text-[#D2463C]">
                          <div className="flex items-center gap-1.5 font-semibold">
                            <ShieldAlert size={14} /> 隐私闸门提示（仅显示类型与行号，不展示原文）
                          </div>
                          <div className="mt-1 flex flex-wrap gap-1.5">
                            {activeReview.piiFindings.map((f, i) => (
                              <span key={i} className="rounded bg-white px-2 py-0.5 text-[11px]">
                                {f.type} ({f.severity}) @ L{f.line}
                              </span>
                            ))}
                          </div>
                        </div>
                      )}

                      <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                        <div>
                          <div className="mb-1 text-[11px] font-semibold text-[#6B6B76]">原文（raw）</div>
                          <pre className="h-44 overflow-auto rounded-lg border border-[#E4E2DC] bg-[#F3F2EE] p-2.5 text-[11px] whitespace-pre-wrap">
                            {redactText(activeReview.rawText)}
                          </pre>
                        </div>
                        <div>
                          <div className="mb-1 text-[11px] font-semibold text-[#6B6B76]">清洗与结构化稿（cleaned）</div>
                          <pre className="h-44 overflow-auto rounded-lg border border-[#E4E2DC] bg-[#F3F2EE] p-2.5 text-[11px] whitespace-pre-wrap">
                            {activeReview.cleanedText || "(已被隐私闸门或格式校验拦截)"}
                          </pre>
                        </div>
                      </div>

                      <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                        <div className="rounded-lg border border-[#E4E2DC] p-2.5 text-xs">
                          <div className="mb-1.5 font-semibold">建议关联知识点</div>
                          {activeReview.links.length === 0 ? (
                            <div className="text-[#6B6B76]">暂无高匹配知识点</div>
                          ) : (
                            <div className="space-y-1">
                              {activeReview.links.map((l) => (
                                <label key={l.nodeId} className="flex items-center gap-2">
                                  <input
                                    type="checkbox"
                                    checked={checkedLinks.includes(l.nodeId)}
                                    onChange={(e) =>
                                      setCheckedLinks((prev) =>
                                        e.target.checked
                                          ? [...prev, l.nodeId]
                                          : prev.filter((id) => id !== l.nodeId)
                                      )
                                    }
                                  />
                                  <span className="truncate">{l.title}</span>
                                  <span className="ml-auto text-[10px] text-[#6B6B76]" style={mono}>{l.score}</span>
                                </label>
                              ))}
                            </div>
                          )}
                        </div>
                        <div className="rounded-lg border border-[#E4E2DC] p-2.5 text-xs">
                          <div className="mb-1.5 font-semibold">
                            6 维确定性评分：{activeReview.score?.total ?? 0} / 100
                          </div>
                          <div className="space-y-1 text-[11px]">
                            {(activeReview.score?.dimensions ?? []).map((d) => (
                              <div key={d.label} className="flex justify-between">
                                <span className="text-[#6B6B76]">{d.label}</span>
                                <span style={mono}>{d.score}/{d.max}</span>
                              </div>
                            ))}
                          </div>
                        </div>
                      </div>

                      <div className="flex items-center gap-2">
                        <button
                          disabled={activeReview.state === "blocked"}
                          onClick={() => approveStaged(activeReview)}
                          className="inline-flex items-center gap-1 rounded-lg bg-[#1F9D6B] px-3.5 py-1.5 text-xs font-medium text-white hover:opacity-90 disabled:opacity-40"
                        >
                          <Check size={13} /> 批准入知识库并更新 3D 拓扑
                        </button>
                        <button
                          onClick={() => rejectStaged(activeReview.id)}
                          className="ml-auto inline-flex items-center gap-1 rounded-lg border border-[#D2463C]/40 px-3 py-1.5 text-xs font-medium text-[#D2463C] hover:bg-[#D2463C]/10"
                        >
                          <X size={13} /> 拒绝
                        </button>
                      </div>
                    </>
                  )}
                </div>
              </div>
            )}
          </div>
        )}

        {/* TAB 4: KNOWLEDGE */}
        {tab === "knowledge" && (
          <div className="space-y-3">
            <div className="flex items-center gap-2 rounded-xl border border-[#E4E2DC] bg-white px-3 py-2">
              <Search size={14} className="text-[#6B6B76]" />
              <input
                value={searchQ}
                onChange={(e) => setSearchQ(e.target.value)}
                placeholder="搜索真实同步的 68 个知识点 / 领域 / 实验结论..."
                className="w-full bg-transparent text-xs outline-none"
              />
            </div>

            {inspirations.length > 0 && (
              <div className="rounded-xl border border-[#E4E2DC] bg-white p-3.5">
                <div className="mb-2 text-xs font-semibold">本会话速记灵感（{inspirations.length}）</div>
                <div className="space-y-1.5 text-xs">
                  {inspirations.map((sp) => (
                    <div key={sp.id} className="flex items-center justify-between rounded-lg bg-[#F3F2EE] px-3 py-2">
                      <span>{sp.text}</span>
                      <span className="text-[10px] text-[#6B6B76]" style={mono}>
                        score {sp.score} {sp.topLink ? `· → ${sp.topLink}` : ""}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            )}

            <div className="grid grid-cols-1 gap-2.5 md:grid-cols-2 lg:grid-cols-3">
              {filteredNodes.map((n) => (
                <div key={n.id} className="rounded-xl border border-[#E4E2DC] bg-white p-3.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="rounded bg-[#F3F2EE] px-1.5 py-0.5 text-[10px] font-semibold uppercase text-[#6B6B76]" style={mono}>
                      {n.domain}
                    </span>
                    <span
                      className={`rounded-full px-2 py-0.5 text-[9.5px] font-semibold uppercase ${
                        n.confidence === "verified"
                          ? "bg-[#1F9D6B]/15 text-[#1F9D6B]"
                          : "bg-[#9A9AA3]/15 text-[#6B6B76]"
                      }`}
                      style={mono}
                    >
                      {n.confidence}
                    </span>
                  </div>
                  <div className="mt-1.5 text-xs font-bold text-[#16161D]">{n.title}</div>
                  <p className="mt-1 line-clamp-2 text-[11px] text-[#6B6B76]">{n.one_liner}</p>
                  {n.experiment && (
                    <div className="mt-2 rounded bg-[#1F9D6B]/8 p-1.5 text-[10px] text-[#1F9D6B]" style={mono}>
                      {n.experiment.slice(0, 110)}
                    </div>
                  )}
                </div>
              ))}
            </div>
          </div>
        )}
      </main>

      {/* Quick Spark Modal */}
      {sparkOpen && (
        <div className="fixed inset-0 z-50 flex items-start justify-center bg-[#16161D]/40 px-4 pt-24 backdrop-blur-[1px]">
          <div className="w-full max-w-lg rounded-2xl border border-[#E4E2DC] bg-white p-4 shadow-xl">
            <div className="mb-2 flex items-center justify-between">
              <span className="flex items-center gap-1.5 text-sm font-semibold">
                <Sparkles size={15} className="text-[#E0605A]" /> 10 秒灵感速记
              </span>
              <button onClick={() => setSparkOpen(false)}>
                <X size={16} />
              </button>
            </div>
            <textarea
              rows={3}
              autoFocus
              value={sparkText}
              onChange={(e) => setSparkText(e.target.value)}
              placeholder="写下一句话灵感，将自动跑清洗、隐私闸门、知识点匹配与评分..."
              className="w-full rounded-lg border border-[#E4E2DC] p-2.5 text-xs outline-none focus:border-[#16161D]"
            />
            <input
              value={sparkUrl}
              onChange={(e) => setSparkUrl(e.target.value)}
              placeholder="可选来源链接 https://..."
              className="mt-2 w-full rounded-lg border border-[#E4E2DC] px-2.5 py-1.5 text-xs outline-none"
            />
            <div className="mt-3 flex items-center justify-between">
              <span className="text-[11px] text-[#6B6B76]">快捷键 Ctrl+Shift+K</span>
              <button
                onClick={handleSparkSubmit}
                disabled={!sparkText.trim()}
                className="rounded-lg bg-[#16161D] px-3.5 py-1.5 text-xs font-medium text-white disabled:opacity-40"
              >
                提交并发射火花
              </button>
            </div>
          </div>
        </div>
      )}

      {/* 60fps Video Preview Modal */}
      {videoOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#16161D]/70 p-4 backdrop-blur-sm">
          <div className="relative max-h-[92vh] w-full max-w-[460px] overflow-hidden rounded-2xl border border-[#E4E2DC] bg-white p-3 shadow-2xl">
            <div className="mb-2 flex items-center justify-between text-xs">
              <span className="font-semibold" style={mono}>
                run-1.mp4 · 1080×1350 @ 60fps · 15.0s
              </span>
              <button onClick={() => setVideoOpen(false)}>
                <X size={16} />
              </button>
            </div>
            <video
              src="/run-1.mp4"
              controls
              autoPlay
              loop
              playsInline
              className="max-h-[78vh] w-full rounded-xl border border-[#E4E2DC]"
            />
          </div>
        </div>
      )}
    </div>
  );
}

createRoot(document.getElementById("root")!).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>
);
