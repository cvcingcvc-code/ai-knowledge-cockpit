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
  Radio,
  GitBranch,
  Sun,
  Moon,
} from "lucide-react";
import { computeFrameState } from "@/lib/telemetry/deterministic";
import type { PipelineEvent, PipelineRun, TelemetryGlobalStats } from "@/lib/telemetry/types";
import type { AiLearningLabMeta } from "@/lib/sources/ai-learning-lab";
import { cleanText } from "@/lib/pipeline/clean";
import { scanPii, redactText } from "@/lib/pipeline/pii";
import { structureContent } from "@/lib/pipeline/structure";
import { scoreContent } from "@/lib/pipeline/score";
import { safeJsonParse } from "@/lib/safe-json";
import { analyzePostStyle, type StyleDna } from "@/lib/collectors/style-analyzer";
import { TopologyCanvas, type CockpitTheme, type TopologyEdge, type TopologyNode } from "@/components/telemetry/topology-canvas";
import { BentoCards } from "@/components/telemetry/bento-cards";
import { TerminalPanel } from "@/components/telemetry/terminal-panel";
import {
  executeBrowserUploadPipeline,
  matchLinksInBrowser,
  sha256Hex,
  type ClientStagedItem,
  type FullNode,
} from "./browser-pipeline";
import {
  ExternalKbAbsorberTab,
  XStyleRadarTab,
  type BrowserAbsorbedKb,
  type BrowserXPost,
} from "./studio-tabs";
import { EvolutionStudioTab, type PublishedContentAsset } from "./evolution-studio-tab";

interface SnapshotData {
  exportedAt: string;
  stats: TelemetryGlobalStats;
  runs: Array<{ run: PipelineRun; events: PipelineEvent[] }>;
  nodes: FullNode[];
  edges: TopologyEdge[];
  labMeta: AiLearningLabMeta;
  xPosts?: Array<{
    id: number;
    author_handle: string;
    url: string;
    text: string;
    style_dna_json: string;
    relevance_score: number;
    created_at: string;
  }>;
  hasVideo: boolean;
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

/** Scales the exact 1080x1350 cockpit board seamlessly to fit any viewport width. */
function ResponsiveCockpitFrame({ children }: { children: React.ReactNode }) {
  const wrapRef = useRef<HTMLDivElement | null>(null);
  const [scale, setScale] = useState<number>(1);

  useEffect(() => {
    const el = wrapRef.current;
    if (!el) return;
    const update = () => {
      const avail = el.clientWidth;
      if (avail > 0) setScale(Math.min(1, avail / 1080));
    };
    update();
    const ro = new ResizeObserver(update);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  return (
    <div ref={wrapRef} className="w-full overflow-hidden pb-4">
      <div
        className="mx-auto"
        style={{
          width: Math.round(1080 * scale),
          height: Math.round(1350 * scale),
        }}
      >
        <div
          style={{
            width: 1080,
            height: 1350,
            transform: `scale(${scale})`,
            transformOrigin: "top left",
          }}
        >
          {children}
        </div>
      </div>
    </div>
  );
}

function App() {
  const [snap, setSnap] = useState<SnapshotData | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [tab, setTab] = useState<"cockpit" | "evolve" | "xradar" | "absorber" | "ingest" | "review" | "knowledge">("cockpit");
  const [cockpitTheme, setCockpitTheme] = useState<CockpitTheme>("light");
  const [inspectedNode, setInspectedNode] = useState<FullNode | null>(null);

  const [extraNodes, setExtraNodes] = useState<FullNode[]>([]);
  const [extraEdges, setExtraEdges] = useState<TopologyEdge[]>([]);
  const [extraRuns, setExtraRuns] = useState<Array<{ run: PipelineRun; events: PipelineEvent[] }>>([]);
  const [stagedItems, setStagedItems] = useState<ClientStagedItem[]>([]);
  const [inspirations, setInspirations] = useState<ClientInspiration[]>([]);
  const [extraXPosts, setExtraXPosts] = useState<BrowserXPost[]>([]);
  const [absorbedKbs, setAbsorbedKbs] = useState<BrowserAbsorbedKb[]>([]);
  const [publishedAssets, setPublishedAssets] = useState<PublishedContentAsset[]>([]);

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
  const totalFrames = 900;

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

    const saved = safeJsonParse<Record<string, unknown>>(localStorage.getItem(STORAGE_KEY), {});
    if (Array.isArray(saved.extraNodes)) setExtraNodes(saved.extraNodes as FullNode[]);
    if (Array.isArray(saved.extraEdges)) setExtraEdges(saved.extraEdges as TopologyEdge[]);
    if (Array.isArray(saved.extraRuns))
      setExtraRuns(saved.extraRuns as Array<{ run: PipelineRun; events: PipelineEvent[] }>);
    if (Array.isArray(saved.stagedItems)) setStagedItems(saved.stagedItems as ClientStagedItem[]);
    if (Array.isArray(saved.inspirations)) setInspirations(saved.inspirations as ClientInspiration[]);
    if (Array.isArray(saved.extraXPosts)) setExtraXPosts(saved.extraXPosts as BrowserXPost[]);
    if (Array.isArray(saved.absorbedKbs)) setAbsorbedKbs(saved.absorbedKbs as BrowserAbsorbedKb[]);
    if (Array.isArray(saved.publishedAssets)) setPublishedAssets(saved.publishedAssets as PublishedContentAsset[]);
  }, []);

  useEffect(() => {
    try {
      localStorage.setItem(
        STORAGE_KEY,
        JSON.stringify({ extraNodes, extraEdges, extraRuns, stagedItems, inspirations, extraXPosts, absorbedKbs, publishedAssets })
      );
    } catch {
      /* ignore quota errors */
    }
  }, [extraNodes, extraEdges, extraRuns, stagedItems, inspirations, extraXPosts, absorbedKbs, publishedAssets]);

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
  const allXPosts = useMemo<BrowserXPost[]>(() => {
    const base = (snap?.xPosts ?? []).map((p) => ({
      id: p.id,
      authorHandle: p.author_handle,
      url: p.url,
      text: p.text,
      styleDna: safeJsonParse<StyleDna>(p.style_dna_json, analyzePostStyle(p.text)),
      relevanceScore: p.relevance_score,
      createdAt: p.created_at,
    }));
    return [...extraXPosts, ...base];
  }, [snap, extraXPosts]);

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
    const nextRunId = Math.max(100, ...allRuns.map((r) => r.run.id)) + 1;
    const nextItemIdStart = Math.max(0, ...stagedItems.map((s) => s.id)) + 1;
    const result = await executeBrowserUploadPipeline({
      files,
      nextRunId,
      nextItemIdStart,
      existingStaged: stagedItems,
      nodes: allNodes,
    });

    if (result.newStaged.length > 0) {
      setStagedItems((prev) => [...result.newStaged, ...prev]);
      setSelectedReviewId(result.newStaged[0].id);
      setCheckedLinks(result.newStaged[0].links.slice(0, 2).map((l) => l.nodeId));
    }
    setExtraRuns((prev) => [{ run: result.run, events: result.events }, ...prev]);
    setSelectedRunId(result.run.id);
    setFrame(0);
    setPlaying(true);
    setToast(result.summaryMsg);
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
    const id = Math.max(0, ...inspirations.map((x) => x.id)) + 1;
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
    const newNode: FullNode = {
      id: newNodeId,
      slug: `user-${newNodeId}`,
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
    setStagedItems((prev) => prev.map((x) => (x.id === item.id ? { ...x, state: "committed" } : x)));
    setToast(`已批准入知识库：「${title}」已长入 3D 拓扑图（+${newEdges.length} 条关联边）`);
    setTab("cockpit");
  };

  const rejectStaged = (id: number) => {
    setStagedItems((prev) => prev.map((x) => (x.id === id ? { ...x, state: "rejected" } : x)));
    setToast(`已拒绝条目 #${id}`);
  };

  const handleAddXPost = (author: string, url: string, text: string) => {
    const dna = analyzePostStyle(text);
    const runId = Math.max(100, ...allRuns.map((r) => r.run.id)) + 1;
    const now = new Date().toISOString();
    const id = Math.max(0, ...allXPosts.map((x) => x.id)) + 1;
    const newPost: BrowserXPost = {
      id,
      authorHandle: author.replace(/^@/, "") || "x_creator",
      url,
      text,
      styleDna: dna,
      relevanceScore: dna.viralScore,
      createdAt: now,
    };
    setExtraXPosts((prev) => [newPost, ...prev]);
    setExtraRuns((prev) => [
      {
        run: { id: runId, kind: "x_collect", trigger: "manual", status: "succeeded", started_at: now, finished_at: now, summary_json: "{}" },
        events: [
          { id: runId * 1000 + 1, run_id: runId, seq: 1, ts: now, stage: "INGEST", status: "start", item_ref: `x:${id}`, source: `x:@${newPost.authorHandle}`, bytes_in: text.length, bytes_out: null, duration_ms: 1, message: `ingest X @${newPost.authorHandle}`, data_json: "{}" },
          { id: runId * 1000 + 2, run_id: runId, seq: 2, ts: now, stage: "STRUCTURE", status: "ok", item_ref: `x:${id}`, source: `x:@${newPost.authorHandle}`, bytes_in: null, bytes_out: null, duration_ms: 2, message: `Style DNA: ${dna.archetypeLabel} (${dna.viralScore}pts)`, data_json: "{}" },
          { id: runId * 1000 + 3, run_id: runId, seq: 3, ts: now, stage: "COMMIT", status: "ok", item_ref: `x:${id}`, source: `x:@${newPost.authorHandle}`, bytes_in: null, bytes_out: null, duration_ms: 1, message: `COMMIT x_post:${id} (@${newPost.authorHandle})`, data_json: "{}" },
        ],
      },
      ...prev,
    ]);
    setSelectedRunId(runId);
    setFrame(0);
    setToast(`已采集 @${newPost.authorHandle} 帖子 · Style DNA: ${dna.archetypeLabel} (${dna.viralScore}/100)`);
  };

  const handleAbsorbedKb = (kb: BrowserAbsorbedKb) => {
    setAbsorbedKbs((prev) => [kb, ...prev]);
    const runId = Math.max(100, ...allRuns.map((r) => r.run.id)) + 1;
    const now = new Date().toISOString();
    const evs: PipelineEvent[] = kb.report.docs.map((d, idx) => ({
      id: runId * 1000 + idx + 1,
      run_id: runId,
      seq: idx + 1,
      ts: now,
      stage: d.classification === "BLOCKED" ? "PII_GATE" : d.classification === "OVERLAP" ? "DEDUP" : "COMMIT",
      status: d.classification === "BLOCKED" ? "blocked" : d.classification === "OVERLAP" ? "dropped" : "kept",
      item_ref: d.path,
      source: `kb:${kb.name}`,
      bytes_in: d.bytesIn,
      bytes_out: d.bytesOut,
      duration_ms: 2,
      message: `${d.classification} ${d.title}`,
      data_json: "{}",
    }));
    setExtraRuns((prev) => [
      {
        run: { id: runId, kind: "kb_absorb", trigger: "manual", status: "succeeded", started_at: now, finished_at: now, summary_json: "{}" },
        events: evs,
      },
      ...prev,
    ]);
    setSelectedRunId(runId);
    setFrame(0);
  };

  const handleCommitAbsorbedInsight = (title: string, summary: string, domain: string, sourceUri: string) => {
    const newNodeId = Math.max(1000, ...allNodes.map((n) => n.id)) + 1;
    const newNode: FullNode = {
      id: newNodeId,
      slug: `kb-${newNodeId}`,
      title,
      domain,
      level: 2,
      status: "learning",
      confidence: "verified",
      one_liner: summary,
      principle: summary,
      experiment: "",
      source_ref: sourceUri,
    };
    setExtraNodes((prev) => [...prev, newNode]);
    setToast(`已将外部增量「${title}」吸收进 3D 知识图谱！`);
    setTab("cockpit");
  };

  const handlePublishAsset = (asset: Omit<PublishedContentAsset, "id" | "publishedAt" | "locked">) => {
    const id = Math.max(0, ...publishedAssets.map((x) => x.id)) + 1;
    const now = new Date().toISOString();
    const full: PublishedContentAsset = { ...asset, id, publishedAt: now, locked: true };
    setPublishedAssets((prev) => [full, ...prev]);

    const runId = Math.max(100, ...allRuns.map((r) => r.run.id)) + 1;
    setExtraRuns((prev) => [
      {
        run: { id: runId, kind: "publish", trigger: "manual", status: "succeeded", started_at: now, finished_at: now, summary_json: "{}" },
        events: [
          { id: runId * 1000 + 1, run_id: runId, seq: 1, ts: now, stage: "PII_GATE", status: "ok", item_ref: `publish:${id}`, source: "evolution_studio", bytes_in: asset.body.length, bytes_out: asset.body.length, duration_ms: 1, message: `5-Gate verified (${asset.gateScore}/100) for "${asset.title.slice(0, 32)}"`, data_json: "{}" },
          { id: runId * 1000 + 2, run_id: runId, seq: 2, ts: now, stage: "COMMIT", status: "ok", item_ref: `publish:${id}`, source: "evolution_studio", bytes_in: null, bytes_out: null, duration_ms: 1, message: `PUBLISH LOCKED asset:#${id} (${asset.platform}, ${asset.linkedNodeIds.length} nodes)`, data_json: "{}" },
        ],
      },
      ...prev,
    ]);
    setSelectedRunId(runId);
    setFrame(0);
    setToast(`已通过五维验证并锁定发布：「${asset.title}」（已同步写入 3D 驾驶舱遥测流）`);
  };

  const resetLocalOverlay = () => {
    setExtraNodes([]);
    setExtraEdges([]);
    setExtraRuns([]);
    setStagedItems([]);
    setInspirations([]);
    setExtraXPosts([]);
    setAbsorbedKbs([]);
    setPublishedAssets([]);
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

  const isDarkPage = cockpitTheme === "dark";

  return (
    <div
      className={`min-h-screen transition-colors duration-300 ${
        isDarkPage ? "bg-[#050814] text-[#F8FAFC]" : "bg-[#F3F2EE] text-[#16161D]"
      }`}
    >
      <header
        className={`sticky top-0 z-30 border-b backdrop-blur-md transition-colors ${
          isDarkPage
            ? "border-[#1E293B] bg-[#090F20]/90 shadow-[0_1px_24px_rgba(56,189,248,0.08)]"
            : "border-[#E4E2DC] bg-white/90"
        }`}
      >
        <div className="mx-auto flex max-w-[1140px] flex-wrap items-center justify-between gap-2 px-4 py-2.5">
          <div className="flex items-center gap-2.5">
            <span
              className={`grid h-7 w-7 place-items-center rounded-lg text-xs font-bold ${
                isDarkPage
                  ? "bg-gradient-to-br from-[#38BDF8] to-[#818CF8] text-[#050814] shadow-[0_0_12px_rgba(56,189,248,0.45)]"
                  : "bg-[#16161D] text-white"
              }`}
            >
              ✦
            </span>
            <div>
              <div className="text-xs font-bold tracking-tight" style={mono}>
                AI KNOWLEDGE COCKPIT
              </div>
              <div className={`text-[10px] ${isDarkPage ? "text-[#94A3B8]" : "text-[#6B6B76]"}`}>
                真实数据知识驾驶舱 · {allNodes.length} 节点 · {allEdges.length} 关系 · 零假数据
              </div>
            </div>
          </div>

          <nav className="flex flex-wrap items-center gap-1 text-xs">
            {[
              { id: "cockpit", label: "科幻驾驶舱", icon: Activity },
              { id: "evolve", label: `进化创作台${publishedAssets.length ? ` (${publishedAssets.length})` : ""}`, icon: Sparkles },
              { id: "xradar", label: `X 风格雷达 (${allXPosts.length})`, icon: Radio },
              { id: "absorber", label: "知识库吸收", icon: GitBranch },
              { id: "ingest", label: "文件清洗台", icon: Upload },
              {
                id: "review",
                label: `复核台${pendingReview.length ? ` (${pendingReview.length})` : ""}`,
                icon: CheckCircle2,
              },
              { id: "knowledge", label: `百科 (${allNodes.length})`, icon: BookOpen },
            ].map((item) => {
              const Icon = item.icon;
              const active = tab === item.id;
              return (
                <button
                  key={item.id}
                  onClick={() => setTab(item.id as typeof tab)}
                  className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 font-medium transition-all ${
                    active
                      ? isDarkPage
                        ? "bg-[#38BDF8] text-[#050814] shadow-[0_0_12px_rgba(56,189,248,0.35)]"
                        : "bg-[#16161D] text-white"
                      : isDarkPage
                      ? "text-[#94A3B8] hover:bg-[#1E293B] hover:text-white"
                      : "text-[#6B6B76] hover:bg-[#F3F2EE] hover:text-[#16161D]"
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
              className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1.5 text-xs font-medium ${
                isDarkPage
                  ? "border-[#334155] bg-[#0F172A] text-[#F8FAFC] hover:bg-[#1E293B]"
                  : "border-[#E4E2DC] bg-white hover:bg-[#F3F2EE]"
              }`}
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
          <div
            className={`mb-3 flex items-center justify-between rounded-xl border border-[#1F9D6B]/30 bg-[#1F9D6B]/10 px-3.5 py-2 text-xs ${
              isDarkPage ? "text-[#E2E8F0]" : "text-[#16161D]"
            }`}
          >
            <span>{toast}</span>
            <button onClick={() => setToast(null)} className="opacity-70 hover:opacity-100">
              <X size={14} />
            </button>
          </div>
        )}

        {tab === "cockpit" && (
          <div className="space-y-3">
            <div
              className={`flex flex-wrap items-center justify-between gap-2 rounded-xl border px-3.5 py-2 text-xs transition-colors ${
                isDarkPage
                  ? "border-[#1E293B] bg-[#0F172A]/90 text-[#F8FAFC]"
                  : "border-[#E4E2DC] bg-white text-[#16161D]"
              }`}
            >
              <div className="flex flex-wrap items-center gap-2">
                <select
                  value={selectedRunId}
                  onChange={(e) => {
                    setSelectedRunId(Number(e.target.value));
                    setFrame(0);
                    setPlaying(true);
                  }}
                  className={`rounded-lg border px-2.5 py-1 text-xs font-medium ${
                    isDarkPage
                      ? "border-[#334155] bg-[#0B1120] text-[#F8FAFC]"
                      : "border-[#E4E2DC] bg-[#F3F2EE] text-[#16161D]"
                  }`}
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
                  className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1 ${
                    isDarkPage
                      ? "border-[#334155] hover:bg-[#1E293B]"
                      : "border-[#E4E2DC] hover:bg-[#F3F2EE]"
                  }`}
                >
                  {playing ? <Pause size={12} /> : <Play size={12} />}
                  {playing ? "暂停" : "播放"}
                </button>
                <button
                  onClick={() => setCockpitTheme((t) => (t === "dark" ? "light" : "dark"))}
                  className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1 font-medium transition-colors ${
                    cockpitTheme === "dark"
                      ? "bg-[#0F172A] text-[#38BDF8]"
                      : "border border-[#E4E2DC] bg-white text-[#16161D]"
                  }`}
                >
                  {cockpitTheme === "dark" ? <Sun size={12} /> : <Moon size={12} />}
                  {cockpitTheme === "dark" ? "切至 LAB 浅色" : "切至深空全息"}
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
                <span>拖拽旋转 3D 星图 · 滚轮缩放 · 点击节点看详情</span>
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

            <ResponsiveCockpitFrame>
              <div
                className={`flex flex-col justify-between rounded-2xl border p-3.5 shadow-lg ${
                  cockpitTheme === "dark"
                    ? "border-[#1E293B] bg-[#060913] text-[#F8FAFC]"
                    : "border-[#E4E2DC] bg-[#F3F2EE] text-[#16161D]"
                }`}
                style={{ width: 1080, height: 1350, boxSizing: "border-box" }}
              >
                <div
                  className={`flex h-[58px] items-center justify-between rounded-[14px] border px-4 ${
                    cockpitTheme === "dark"
                      ? "border-[#1E293B] bg-[#0F172A]/95 text-[#F8FAFC]"
                      : "border-[#E4E2DC] bg-white text-[#16161D]"
                  }`}
                >
                  <div className="flex items-center gap-3">
                    <span
                      className={`grid h-7 w-7 place-items-center rounded-lg text-xs font-bold ${
                        cockpitTheme === "dark" ? "bg-[#38BDF8] text-[#060913]" : "bg-[#16161D] text-white"
                      }`}
                    >
                      ✦
                    </span>
                    <div>
                      <div className="text-[13px] font-bold tracking-tight" style={mono}>
                        AI KNOWLEDGE COCKPIT · LIVE PIPELINE
                      </div>
                      <div
                        className={`text-[9.5px] ${cockpitTheme === "dark" ? "text-[#94A3B8]" : "text-[#6B6B76]"}`}
                        style={mono}
                      >
                        {activeRunEntry
                          ? `REPLAY · run #${activeRunEntry.run.id} · ${activeRunEntry.run.started_at.slice(0, 10)} · ${activeRunEntry.run.kind}`
                          : "REAL SNAPSHOT TELEMETRY"}
                      </div>
                    </div>
                  </div>
                  <div className="flex items-center gap-2.5 text-[10px]" style={mono}>
                    <span
                      className={`rounded-full border px-2.5 py-1 ${
                        cockpitTheme === "dark" ? "border-[#1E293B] bg-[#1E293B]/60" : "border-[#E4E2DC] bg-[#F3F2EE]"
                      }`}
                    >
                      {mergedStats.knowledge_nodes} NODES
                    </span>
                    <span
                      className={`rounded-full border px-2.5 py-1 ${
                        cockpitTheme === "dark" ? "border-[#1E293B] bg-[#1E293B]/60" : "border-[#E4E2DC] bg-[#F3F2EE]"
                      }`}
                    >
                      {mergedStats.knowledge_relations} EDGES
                    </span>
                    <span
                      className={`rounded-full border px-2.5 py-1 ${
                        cockpitTheme === "dark" ? "border-[#1E293B] bg-[#1E293B]/60" : "border-[#E4E2DC] bg-[#F3F2EE]"
                      }`}
                    >
                      {mergedStats.runs_total} RUNS
                    </span>
                    <span
                      className={`flex items-center gap-1.5 rounded-full bg-[#1F9D6B]/15 px-3 py-1 font-semibold ${
                        cockpitTheme === "dark" ? "text-[#34D399]" : "text-[#1F9D6B]"
                      }`}
                    >
                      <span
                        className={`h-2 w-2 rounded-full ${
                          cockpitTheme === "dark" ? "bg-[#34D399]" : "bg-[#1F9D6B]"
                        }`}
                      />
                      LIVE
                    </span>
                  </div>
                </div>

                <div className="my-2.5">
                  <TopologyCanvas
                    nodes={allNodes}
                    edges={allEdges}
                    frameState={frameState}
                    labMeta={snap.labMeta}
                    events={activeRunEntry?.events ?? []}
                    width={1052}
                    height={632}
                    isEmpty={false}
                    theme={cockpitTheme}
                    interactive={true}
                    onFileDrop={handleBrowserFiles}
                    onNodeClick={(n: TopologyNode) => {
                      const full = allNodes.find((x) => x.id === n.id) ?? null;
                      setInspectedNode(full);
                    }}
                  />
                </div>

                <BentoCards
                  frameState={frameState}
                  globalStats={mergedStats}
                  labMeta={snap.labMeta}
                  isReplay={true}
                  theme={cockpitTheme}
                />

                <div className="mt-2.5">
                  <TerminalPanel
                    frameState={frameState}
                    globalStats={mergedStats}
                    activeRun={activeRunEntry?.run ?? null}
                    isReplay={true}
                    watermark="@kiYuanly"
                    theme={cockpitTheme}
                  />
                </div>
              </div>
            </ResponsiveCockpitFrame>
          </div>
        )}

        {tab === "evolve" && (
          <EvolutionStudioTab
            nodes={allNodes}
            xPosts={allXPosts}
            publishedAssets={publishedAssets}
            onPublishAsset={handlePublishAsset}
            isDark={isDarkPage}
          />
        )}

        {tab === "xradar" && (
          <XStyleRadarTab posts={allXPosts} nodes={allNodes} onAddPost={handleAddXPost} />
        )}

        {tab === "absorber" && (
          <ExternalKbAbsorberTab
            kbs={absorbedKbs}
            nodes={allNodes}
            onAbsorbed={handleAbsorbedKb}
            onCommitInsight={handleCommitAbsorbedInsight}
          />
        )}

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
                          <div className="mb-1 text-[11px] font-semibold text-[#6B6B76]">原文（脱敏预览）</div>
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
                          className="ml-auto inline-flex items-center gap-1 rounded-lg border border-[#D2463C]/40 px-3.5 py-1.5 text-xs font-medium text-[#D2463C] hover:bg-[#D2463C]/10"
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

      {inspectedNode && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#060913]/65 p-4 backdrop-blur-sm">
          <div className="w-full max-w-xl rounded-2xl border border-[#E4E2DC] bg-white p-5 shadow-2xl">
            <div className="flex items-center justify-between gap-2 border-b border-[#F3F2EE] pb-2.5">
              <div>
                <div className="font-mono text-[10px] uppercase text-[#6B6B76]">
                  {inspectedNode.domain} · {inspectedNode.slug} · {inspectedNode.confidence}
                </div>
                <div className="text-base font-bold text-[#16161D]">{inspectedNode.title}</div>
              </div>
              <button onClick={() => setInspectedNode(null)} className="rounded p-1 hover:bg-[#F3F2EE]">
                <X size={16} />
              </button>
            </div>
            <p className="mt-3 text-xs leading-5 text-[#16161D]">{inspectedNode.one_liner}</p>
            {inspectedNode.experiment && (
              <div className="mt-3 rounded-xl bg-[#1F9D6B]/10 p-3 font-mono text-[11px] text-[#1F9D6B]">
                {inspectedNode.experiment}
              </div>
            )}
            {inspectedNode.principle && (
              <pre className="mt-3 max-h-56 overflow-auto whitespace-pre-wrap rounded-xl bg-[#F3F2EE] p-3 text-[11px] leading-5 text-[#16161D]">
                {inspectedNode.principle.slice(0, 2000)}
              </pre>
            )}
            {inspectedNode.source_ref && (
              <div className="mt-2 font-mono text-[10px] text-[#6B6B76]">溯源：{inspectedNode.source_ref}</div>
            )}
          </div>
        </div>
      )}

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
