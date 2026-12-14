"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { RefreshCw, Upload, Play, Pause, Sparkles } from "lucide-react";
import { computeFrameState } from "@/lib/telemetry/deterministic";
import type { PipelineEvent, PipelineRun, TelemetryGlobalStats } from "@/lib/telemetry/types";
import type { AiLearningLabMeta } from "@/lib/sources/ai-learning-lab";
import { TopologyCanvas, type TopologyEdge, type TopologyNode } from "@/components/telemetry/topology-canvas";
import { BentoCards } from "@/components/telemetry/bento-cards";
import { TerminalPanel } from "@/components/telemetry/terminal-panel";

interface SnapshotPayload {
  stats: TelemetryGlobalStats;
  runs: PipelineRun[];
  nodes: TopologyNode[];
  edges: TopologyEdge[];
  recentEvents: PipelineEvent[];
  labMeta: AiLearningLabMeta;
}

declare global {
  interface Window {
    __FRAME_READY__?: boolean;
    __SET_FRAME__?: (n: number) => void;
    __COCKPIT_READY__?: boolean;
  }
}

export function TelemetryClient({ initial }: { initial: SnapshotPayload }) {
  const searchParams = useSearchParams();
  const replayIdParam = searchParams.get("replay");
  const isExport = searchParams.get("export") === "1";
  const initialFrameParam = Number(searchParams.get("frame") ?? "0") || 0;
  const fps = Math.max(15, Math.min(60, Number(searchParams.get("fps") ?? "60") || 60));
  const seconds = Math.max(5, Math.min(60, Number(searchParams.get("seconds") ?? "15") || 15));
  const watermark = searchParams.get("watermark") || "@kiYuanly";
  const totalFrames = Math.round(fps * seconds);

  const [snapshot, setSnapshot] = useState<SnapshotPayload>(initial);
  const [liveEvents, setLiveEvents] = useState<PipelineEvent[]>(initial.recentEvents);
  const [replayRunId, setReplayRunId] = useState<number | null>(
    replayIdParam ? Number(replayIdParam) || null : null
  );
  const [replayRun, setReplayRun] = useState<PipelineRun | null>(null);
  const [replayEvents, setReplayEvents] = useState<PipelineEvent[]>([]);
  const [frame, setFrame] = useState<number>(isExport ? initialFrameParam : 0);
  const [renderTick, setRenderTick] = useState<number>(0);
  const [playing, setPlaying] = useState<boolean>(!isExport);
  const [cockpitTheme, setCockpitTheme] = useState<"light" | "dark">("light");
  const [syncing, setSyncing] = useState<boolean>(false);
  const [toast, setToast] = useState<string | null>(null);
  const lastEventIdRef = useRef<number>(
    initial.recentEvents.length > 0
      ? initial.recentEvents[initial.recentEvents.length - 1].id
      : 0
  );

  const isReplay = replayRunId !== null;
  const isEmpty = !isReplay && snapshot.stats.runs_total === 0 && liveEvents.length === 0;

  const refreshSnapshot = useCallback(async () => {
    try {
      const res = await fetch("/api/telemetry/snapshot", { cache: "no-store" });
      if (!res.ok) return;
      const data = (await res.json()) as SnapshotPayload;
      setSnapshot(data);
    } catch {
      /* ignore transient */
    }
  }, []);

  // Load replay run when replayRunId changes
  useEffect(() => {
    if (!replayRunId) {
      setReplayRun(null);
      setReplayEvents([]);
      return;
    }
    let cancelled = false;
    window.__FRAME_READY__ = false;
    fetch(`/api/telemetry/runs?id=${replayRunId}`, { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (cancelled || !data) return;
        setReplayRun(data.run);
        setReplayEvents(data.events ?? []);
        if (!isExport) setFrame(0);
        window.__COCKPIT_READY__ = true;
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [replayRunId, isExport]);

  // Live SSE subscription (disabled during export or replay)
  useEffect(() => {
    if (isExport || isReplay) return;
    let es: EventSource | null = null;
    let closed = false;
    let retryTimer: ReturnType<typeof setTimeout> | null = null;

    const connect = () => {
      if (closed) return;
      const url = `/api/telemetry/stream?since=${lastEventIdRef.current}`;
      es = new EventSource(url);
      es.addEventListener("pipeline", (msg) => {
        try {
          const ev = JSON.parse((msg as MessageEvent).data) as PipelineEvent;
          lastEventIdRef.current = Math.max(lastEventIdRef.current, ev.id);
          setLiveEvents((prev) => {
            if (prev.some((x) => x.id === ev.id)) return prev;
            return [...prev.slice(-199), ev];
          });
          if (ev.stage === "COMMIT" || ev.stage === "STAGE" || ev.stage === "CLEAN") {
            refreshSnapshot();
          }
        } catch {
          /* ignore */
        }
      });
      es.onerror = () => {
        es?.close();
        if (!closed) {
          retryTimer = setTimeout(connect, 2500);
        }
      };
    };

    connect();
    return () => {
      closed = true;
      if (retryTimer) clearTimeout(retryTimer);
      es?.close();
    };
  }, [isExport, isReplay, refreshSnapshot]);

  // Export mode deterministic frame control hook for Playwright
  useEffect(() => {
    if (!isExport) return;
    window.__SET_FRAME__ = (n: number) => {
      window.__FRAME_READY__ = false;
      setFrame(n);
      setRenderTick((t) => t + 1);
    };
    return () => {
      delete window.__SET_FRAME__;
    };
  }, [isExport]);

  // Animation loop for interactive Live / Replay modes (stopped in export mode & empty state)
  useEffect(() => {
    if (isExport || !playing) return;
    let raf = 0;
    let lastTs = performance.now();
    const tick = (now: number) => {
      const dt = now - lastTs;
      if (dt >= 1000 / fps) {
        lastTs = now;
        if (!isEmpty) {
          setFrame((f) => (f + 1) % totalFrames);
        }
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [isExport, playing, isEmpty, fps, totalFrames]);

  const activeEvents = isReplay ? replayEvents : liveEvents;
  const activeRun = isReplay ? replayRun : snapshot.runs[0] ?? null;

  const frameState = useMemo(() => {
    if (isReplay) {
      return computeFrameState(activeEvents, frame, totalFrames, fps);
    }
    // In Live mode, show all live events up to now while camera orbits smoothly
    const liveProgressFrame = frame;
    const base = computeFrameState(activeEvents, totalFrames, totalFrames, fps);
    const orbit = computeFrameState([], liveProgressFrame, totalFrames, fps);
    return {
      ...base,
      frame: liveProgressFrame,
      camAzDeg: orbit.camAzDeg,
      camElDeg: orbit.camElDeg,
    };
  }, [activeEvents, frame, totalFrames, fps, isReplay]);

  // Signal frame ready after paint in export mode
  useEffect(() => {
    if (!isExport) return;
    if (replayRunId && !replayRun) return;
    const id = requestAnimationFrame(() => {
      window.__COCKPIT_READY__ = true;
      window.__FRAME_READY__ = true;
    });
    return () => cancelAnimationFrame(id);
  }, [isExport, frame, renderTick, replayRunId, replayRun, frameState]);

  const handleSyncLab = async () => {
    setSyncing(true);
    setToast(null);
    try {
      const res = await fetch("/api/sources/sync", { method: "POST" });
      const data = await res.json();
      setToast(data.message || (data.ok ? "同步完成" : "同步失败"));
      await refreshSnapshot();
    } catch (err) {
      setToast(`同步异常：${err instanceof Error ? err.message : String(err)}`);
    } finally {
      setSyncing(false);
    }
  };

  const handleFileDrop = async (files: File[]) => {
    const fd = new FormData();
    for (const f of files) fd.append("files", f);
    setToast(`正在上传并清洗 ${files.length} 个文件...`);
    try {
      const res = await fetch("/api/ingest", { method: "POST", body: fd });
      const data = await res.json();
      setToast(
        data.outcomes?.[0]?.message ?? `上传完成（run #${data.runId}）`
      );
      await refreshSnapshot();
    } catch (err) {
      setToast(`上传失败：${err instanceof Error ? err.message : String(err)}`);
    }
  };

  const mono = {
    fontFamily: '"JetBrains Mono", "Cascadia Mono", ui-monospace, monospace',
    fontVariantNumeric: "tabular-nums" as const,
  };

  const isDark = cockpitTheme === "dark";

  // Fixed 1080x1350 cockpit board (scaled cleanly in normal view, exact 1080x1350 in export mode)
  const board = (
    <div
      className={`flex flex-col justify-between p-3.5 ${
        isDark ? "bg-[#060913] text-[#F8FAFC]" : "bg-[#F3F2EE] text-[#16161D]"
      }`}
      style={{
        width: 1080,
        height: 1350,
        boxSizing: "border-box",
      }}
    >
      {/* Top telemetry header */}
      <div
        className={`flex h-[58px] items-center justify-between rounded-[14px] border px-4 shadow-[0_1px_0_rgba(0,0,0,0.03)] ${
          isDark ? "border-[#1E293B] bg-[#0F172A]/95" : "border-[#E4E2DC] bg-white"
        }`}
      >
        <div className="flex items-center gap-3">
          <span className="grid h-7 w-7 place-items-center rounded-lg bg-[#16161D] text-xs font-bold text-white">
            ✦
          </span>
          <div>
            <div className="text-[13px] font-bold tracking-tight" style={mono}>
              AI KNOWLEDGE COCKPIT · LIVE PIPELINE
            </div>
            <div className="text-[9.5px] text-[#6B6B76]" style={mono}>
              {isReplay && activeRun
                ? `REPLAY · run #${activeRun.id} · ${activeRun.started_at.slice(0, 10)} · ${activeRun.kind}`
                : "REAL SQLITE TELEMETRY · ZERO FAKE METRICS"}
            </div>
          </div>
        </div>

        <div className="flex items-center gap-3 text-[10px]" style={mono}>
          <span
            className={`rounded-full border px-2.5 py-1 ${
              isDark ? "border-[#1E293B] bg-[#1E293B]/60" : "border-[#E4E2DC] bg-[#F3F2EE]"
            }`}
          >
            {snapshot.stats.knowledge_nodes} NODES
          </span>
          <span
            className={`rounded-full border px-2.5 py-1 ${
              isDark ? "border-[#1E293B] bg-[#1E293B]/60" : "border-[#E4E2DC] bg-[#F3F2EE]"
            }`}
          >
            {snapshot.stats.knowledge_relations} EDGES
          </span>
          <span
            className={`rounded-full border px-2.5 py-1 ${
              isDark ? "border-[#1E293B] bg-[#1E293B]/60" : "border-[#E4E2DC] bg-[#F3F2EE]"
            }`}
          >
            {snapshot.stats.runs_total} RUNS
          </span>
          <span
            className={`flex items-center gap-1.5 rounded-full px-3 py-1 font-semibold ${
              isEmpty
                ? "bg-[#9A9AA3]/15 text-[#6B6B76]"
                : isReplay
                ? "bg-[#6E6FE0]/15 text-[#6E6FE0]"
                : "bg-[#1F9D6B]/15 text-[#1F9D6B]"
            }`}
          >
            <span
              className="h-2 w-2 rounded-full"
              style={{
                backgroundColor: isEmpty ? "#9A9AA3" : isReplay ? "#6E6FE0" : "#1F9D6B",
              }}
            />
            {isEmpty ? "IDLE" : isReplay ? "REPLAY" : "LIVE"}
          </span>
        </div>
      </div>

      {/* Main 3D Topology Canvas */}
      <div className="relative my-2.5">
        <TopologyCanvas
          nodes={snapshot.nodes}
          edges={snapshot.edges}
          frameState={frameState}
          labMeta={snapshot.labMeta}
          events={activeEvents}
          width={1052}
          height={632}
          isEmpty={isEmpty}
          theme={cockpitTheme}
          interactive={!isExport}
          onFileDrop={isExport ? undefined : handleFileDrop}
        />

        {isEmpty && !isExport && (
          <div className="absolute inset-0 flex flex-col items-center justify-center bg-[#F3F2EE]/70 backdrop-blur-[1px]">
            <div className="rounded-2xl border border-[#E4E2DC] bg-white px-7 py-5 text-center shadow-sm">
              <div className="text-sm font-semibold text-[#16161D]">
                驾驶舱已就绪，尚无真实运行记录
              </div>
              <p className="mt-1 text-xs text-[#6B6B76]">
                遵循零假数据原则：点击下方任意真实动作后，数据包与图谱将实时启动。
              </p>
              <div className="mt-4 flex items-center justify-center gap-2.5">
                <button
                  onClick={handleSyncLab}
                  disabled={syncing}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-[#16161D] px-3.5 py-2 text-xs font-medium text-white hover:opacity-90 disabled:opacity-50"
                >
                  <RefreshCw size={13} className={syncing ? "animate-spin" : ""} />
                  同步教程仓库
                </button>
                <Link
                  href="/ingest"
                  className="inline-flex items-center gap-1.5 rounded-lg border border-[#E4E2DC] bg-white px-3.5 py-2 text-xs font-medium text-[#16161D] hover:bg-[#F3F2EE]"
                >
                  <Upload size={13} />
                  上传第一个文件
                </Link>
                <Link
                  href="/inspiration"
                  className="inline-flex items-center gap-1.5 rounded-lg border border-[#E4E2DC] bg-white px-3.5 py-2 text-xs font-medium text-[#16161D] hover:bg-[#F3F2EE]"
                >
                  <Sparkles size={13} />
                  记一条灵感
                </Link>
              </div>
            </div>
          </div>
        )}
      </div>

      {/* 2x4 Bento Telemetry Cards */}
      <BentoCards
        frameState={frameState}
        globalStats={snapshot.stats}
        labMeta={snapshot.labMeta}
        isReplay={isReplay}
        theme={cockpitTheme}
      />

      {/* Bottom Terminal + Telemetry Summary */}
      <div className="mt-2.5">
        <TerminalPanel
          frameState={frameState}
          globalStats={snapshot.stats}
          activeRun={activeRun}
          isReplay={isReplay}
          watermark={watermark}
          theme={cockpitTheme}
        />
      </div>
    </div>
  );

  if (isExport) {
    return <div className="m-0 overflow-hidden p-0">{board}</div>;
  }

  return (
    <div className="space-y-4">
      {/* Interactive Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-ink-200 bg-white px-4 py-2.5 dark:border-ink-800 dark:bg-ink-900">
        <div className="flex flex-wrap items-center gap-2">
          <button
            onClick={handleSyncLab}
            disabled={syncing}
            className="inline-flex items-center gap-1.5 rounded-lg bg-[#16161D] px-3 py-1.5 text-xs font-medium text-white hover:opacity-90 disabled:opacity-50"
          >
            <RefreshCw size={13} className={syncing ? "animate-spin" : ""} />
            {syncing ? "同步中..." : "同步教程仓库"}
          </button>
          <Link
            href="/ingest"
            className="inline-flex items-center gap-1.5 rounded-lg border border-ink-200 px-3 py-1.5 text-xs font-medium hover:bg-ink-50 dark:border-ink-700"
          >
            <Upload size={13} />
            上传文件
          </Link>
          <select
            className="rounded-lg border border-ink-200 bg-white px-2.5 py-1.5 text-xs dark:border-ink-700 dark:bg-ink-800"
            value={replayRunId ?? ""}
            onChange={(e) => {
              const v = e.target.value;
              setReplayRunId(v ? Number(v) : null);
              setFrame(0);
              setPlaying(true);
            }}
          >
            <option value="">模式：实时流 (LIVE)</option>
            {snapshot.runs.map((r) => (
              <option key={r.id} value={r.id}>
                回放 Run #{r.id} · {r.kind} · {r.status}
              </option>
            ))}
          </select>
          <button
            onClick={() => setPlaying((p) => !p)}
            className="inline-flex items-center gap-1 rounded-lg border border-ink-200 px-2.5 py-1.5 text-xs hover:bg-ink-50 dark:border-ink-700"
          >
            {playing ? <Pause size={13} /> : <Play size={13} />}
            {playing ? "暂停" : "播放"}
          </button>
          <button
            onClick={() => setCockpitTheme((t) => (t === "light" ? "dark" : "light"))}
            className="inline-flex items-center gap-1 rounded-lg border border-ink-200 px-2.5 py-1.5 text-xs font-medium hover:bg-ink-50 dark:border-ink-700"
          >
            {isDark ? "☀️ LAB LIGHT" : "🌌 DEEP ORBIT"}
          </button>
        </div>

        <div className="text-xs text-ink-500">
          支持直接拖拽 `.md / .txt / .html / .json` 文件到下方拓扑图触发清洗
        </div>
      </div>

      {toast && (
        <div className="rounded-lg border border-[#1F9D6B]/30 bg-[#1F9D6B]/10 px-3.5 py-2 text-xs text-[#16161D]">
          {toast}
        </div>
      )}

      {/* Centered scalable 1080x1350 board */}
      <div className="overflow-x-auto pb-4">
        <div className="mx-auto w-[1080px] overflow-hidden rounded-2xl border border-[#E4E2DC] shadow-sm">
          {board}
        </div>
      </div>
    </div>
  );
}
