"use client";

import { useEffect, useRef } from "react";
import type { ComputedFrameState } from "@/lib/telemetry/deterministic";
import type { AiLearningLabMeta } from "@/lib/sources/ai-learning-lab";
import type { TelemetryGlobalStats } from "@/lib/telemetry/types";

function formatBytes(n: number): string {
  if (n >= 1_048_576) return `${(n / 1_048_576).toFixed(2)} MB`;
  if (n >= 1024) return `${(n / 1024).toFixed(1)} KB`;
  return `${n} B`;
}

/** Embedded live rotating mini 3D constellation inside Bento Card 06 (exact Synapse366 signature). */
function MiniOrbitGraph({ angleDeg, isDark }: { angleDeg: number; isDark: boolean }) {
  const ref = useRef<HTMLCanvasElement | null>(null);
  useEffect(() => {
    const c = ref.current;
    if (!c) return;
    const ctx = c.getContext("2d");
    if (!ctx) return;
    const w = 74;
    const h = 64;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    if (c.width !== w * dpr || c.height !== h * dpr) {
      c.width = w * dpr;
      c.height = h * dpr;
    }
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);

    const cx = w * 0.5;
    const cy = h * 0.5;
    const a = (angleDeg * Math.PI) / 180;
    const pts = Array.from({ length: 14 }, (_, i) => {
      const th = (i / 14) * Math.PI * 2 + a;
      const rad = i % 2 === 0 ? 22 : 12;
      const x = cx + Math.cos(th) * rad;
      const y = cy + Math.sin(th) * rad * 0.68 + ((i % 3) - 1) * 5;
      return { x, y, c: i % 3 === 0 ? "#3686E6" : i % 3 === 1 ? "#9364D6" : "#249E72" };
    });

    ctx.strokeStyle = isDark ? "rgba(148,163,184,0.28)" : "rgba(22,22,29,0.18)";
    ctx.lineWidth = 0.8;
    for (let i = 0; i < pts.length; i++) {
      const p1 = pts[i];
      const p2 = pts[(i + 1) % pts.length];
      const p3 = pts[(i + 4) % pts.length];
      ctx.beginPath();
      ctx.moveTo(p1.x, p1.y);
      ctx.lineTo(p2.x, p2.y);
      ctx.moveTo(p1.x, p1.y);
      ctx.lineTo(p3.x, p3.y);
      ctx.stroke();
    }
    for (const p of pts) {
      ctx.fillStyle = p.c;
      ctx.beginPath();
      ctx.arc(p.x, p.y, 2.3, 0, Math.PI * 2);
      ctx.fill();
    }
  }, [angleDeg, isDark]);

  return <canvas ref={ref} style={{ width: 74, height: 64, display: "block" }} />;
}

export function BentoCards({
  frameState,
  globalStats,
  labMeta,
  isReplay,
  theme = "light",
}: {
  frameState: ComputedFrameState;
  globalStats: TelemetryGlobalStats;
  labMeta: AiLearningLabMeta;
  isReplay: boolean;
  theme?: "light" | "dark";
}) {
  const isDark = theme === "dark";
  const ingested = isReplay
    ? frameState.ingested
    : globalStats.sources_breakdown.reduce((a, b) => a + b.count, 0);
  const kept = isReplay ? frameState.kept : globalStats.dedup_kept;
  const dropped = isReplay ? frameState.dropped : globalStats.dedup_dropped;
  const dedupTotal = Math.max(1, kept + dropped);

  const bytesIn = isReplay ? Math.max(frameState.bytesIn, globalStats.bytes_in_total * frameState.progress) : globalStats.bytes_in_total;
  const bytesOut = isReplay ? Math.max(frameState.bytesOut, globalStats.bytes_out_total * frameState.progress) : globalStats.bytes_out_total;
  const bytesSaved = Math.max(0, Math.round(bytesIn - bytesOut));
  const savedPct = bytesIn > 0 ? ((bytesSaved / bytesIn) * 100).toFixed(1) : "0.0";

  const piiWarn = isReplay ? frameState.warned : globalStats.pii_warn;
  const piiBlocked = isReplay ? frameState.blocked : globalStats.pii_blocked;

  const verifiedExps = labMeta.experiments.filter((e) => e.status === "VERIFIED");
  const latestExp = verifiedExps[0] ?? labMeta.experiments[0];

  const cardCls = isDark
    ? "flex flex-col justify-between rounded-[13px] border border-[#1E293B] bg-[#0F172A]/95 p-2.5 text-[#F8FAFC] shadow-[0_1px_0_rgba(56,189,248,0.08)]"
    : "flex flex-col justify-between rounded-[13px] border border-[#E4E2DC] bg-white p-2.5 text-[#16161D] shadow-[0_1px_0_rgba(0,0,0,0.025)]";
  const sub = isDark ? "text-[#94A3B8]" : "text-[#6B6B76]";
  const strong = isDark ? "text-[#F8FAFC]" : "text-[#16161D]";
  const trackBg = isDark ? "bg-[#1E293B]" : "bg-[#EFECE6]";
  const mono = {
    fontFamily: '"JetBrains Mono", "Cascadia Mono", ui-monospace, monospace',
    fontVariantNumeric: "tabular-nums" as const,
  };

  // Progressive sync lighting for 56-cell K-MAP matrix
  const litCells = Math.max(4, Math.round(56 * Math.min(1, 0.18 + frameState.progress * 0.85)));

  return (
    <div className="grid grid-cols-4 gap-2">
      {/* 01 AI-Learning-Lab (Autoresearch-style file status + mini curve) */}
      <div className={cardCls}>
        <div className="flex items-center justify-between text-[9.5px]" style={mono}>
          <span className="flex items-center gap-1 font-bold">
            <span className="rounded bg-[#E05A5A]/15 px-1 text-[#E05A5A]">01</span>
            AI-Learning-Lab
          </span>
          <span className="rounded-full bg-[#249E72]/15 px-1.5 py-0.5 text-[8.5px] font-bold text-[#249E72]">
            ● ACTIVE
          </span>
        </div>
        <div className="my-1.5 space-y-1 text-[9px]" style={mono}>
          <div className="flex items-center justify-between">
            <span className="font-semibold">KNOWLEDGE_MAP</span>
            <span className={sub}>{labMeta.lessonsTotal || 56} pts</span>
          </div>
          <div className="flex items-center justify-between">
            <span className="font-semibold">EXP-01 loss</span>
            <span className="rounded bg-[#249E72]/15 px-1 font-semibold text-[#249E72]">-99.77%</span>
          </div>
          <div className="flex items-center justify-between">
            <span className="font-semibold">source repo</span>
            <span className="rounded bg-[#E05A5A]/12 px-1 text-[#E05A5A]">READ-ONLY</span>
          </div>
        </div>
        <div className={`flex items-center justify-between border-t pt-1 text-[8.5px] ${isDark ? "border-[#1E293B]" : "border-[#F1EFEA]"} ${sub}`} style={mono}>
          <span>$ sync lab</span>
          <span className="font-semibold text-[#249E72]">4/4 VERIFIED</span>
        </div>
      </div>

      {/* 02 Multi-stage Pipeline Bars */}
      <div className={cardCls}>
        <div className="flex items-center justify-between text-[9.5px]" style={mono}>
          <span className="flex items-center gap-1 font-bold">
            <span className="rounded bg-[#DF6FA0]/15 px-1 text-[#DF6FA0]">02</span>
            9-Stage Pipeline
          </span>
          <span className="rounded-full bg-[#249E72]/15 px-1.5 py-0.5 text-[8.5px] font-bold text-[#249E72]">
            ● ACTIVE
          </span>
        </div>
        <div className="my-1.5 space-y-1.5 text-[8.5px]" style={mono}>
          {[
            { label: "ingest", pct: Math.min(100, Math.round(35 + frameState.progress * 65)), c: "#DF6FA0" },
            { label: "clean", pct: Math.min(100, Math.round(25 + frameState.progress * 75)), c: "#9364D6" },
            { label: "verify", pct: Math.min(100, Math.round(20 + frameState.progress * 80)), c: "#3686E6" },
            { label: "commit", pct: Math.min(100, Math.round(15 + frameState.progress * 85)), c: "#249E72" },
          ].map((row) => (
            <div key={row.label} className="flex items-center gap-1.5">
              <span className={`w-10 shrink-0 ${sub}`}>{row.label}</span>
              <div className={`h-1.5 flex-1 overflow-hidden rounded-full ${trackBg}`}>
                <div className="h-full rounded-full" style={{ width: `${row.pct}%`, backgroundColor: row.c }} />
              </div>
              <span className="w-7 text-right font-semibold">{row.pct}%</span>
            </div>
          ))}
        </div>
        <div className={`flex justify-between text-[8.5px] ${sub}`} style={mono}>
          <span>ingested {ingested}</span>
          <span className="font-semibold text-[#249E72]">{frameState.eventsPerSec} ev/s</span>
        </div>
      </div>

      {/* 03 Clean & Rules Compression */}
      <div className={cardCls}>
        <div className="flex items-center justify-between text-[9.5px]" style={mono}>
          <span className="flex items-center gap-1 font-bold">
            <span className="rounded bg-[#9364D6]/15 px-1 text-[#9364D6]">03</span>
            Clean &amp; Rules
          </span>
          <span className="text-[8.5px] font-bold text-[#9364D6]">-{savedPct}%</span>
        </div>
        <div className="my-1.5 space-y-1 text-[8.5px]" style={mono}>
          <div className="flex items-center gap-1.5">
            <span className={`w-12 ${sub}`}>raw</span>
            <div className={`h-1.5 flex-1 overflow-hidden rounded-full ${trackBg}`}>
              <div className="h-full w-full rounded-full bg-[#9364D6]" />
            </div>
            <span className="w-12 text-right">{formatBytes(Math.round(bytesIn))}</span>
          </div>
          <div className="flex items-center gap-1.5">
            <span className={`w-12 ${sub}`}>cleaned</span>
            <div className={`h-1.5 flex-1 overflow-hidden rounded-full ${trackBg}`}>
              <div className="h-full rounded-full bg-[#3686E6]" style={{ width: `${bytesIn > 0 ? Math.max(10, (bytesOut / bytesIn) * 100) : 0}%` }} />
            </div>
            <span className="w-12 text-right">{formatBytes(Math.round(bytesOut))}</span>
          </div>
          <div className="flex flex-wrap gap-1 pt-0.5 text-[8px]">
            <span className="text-[#249E72]">✓ utm-strip</span>
            <span className="text-[#249E72]">✓ bom-clean</span>
            <span className="text-[#249E72]">✓ fts-link</span>
          </div>
        </div>
        <div className={`flex justify-between text-[8.5px] ${sub}`} style={mono}>
          <span>saved</span>
          <span className={`font-bold ${strong}`}>{formatBytes(bytesSaved)}</span>
        </div>
      </div>

      {/* 04 56-Cell Dynamic Knowledge Matrix (exact purple matrix lighting effect!) */}
      <div className={cardCls}>
        <div className="flex items-center justify-between text-[9.5px]" style={mono}>
          <span className="flex items-center gap-1 font-bold">
            <span className="rounded bg-[#656BE0]/15 px-1 text-[#656BE0]">04</span>
            K-MAP Matrix
          </span>
          <span className="text-[8.5px] font-semibold text-[#656BE0]">{litCells} / 56</span>
        </div>
        <div
          className="my-1.5 grid gap-[2.5px]"
          style={{ gridTemplateColumns: "repeat(14, minmax(0, 1fr))" }}
        >
          {Array.from({ length: 56 }, (_, i) => {
            const lesson = labMeta.lessons[i];
            const isLit = i < litCells;
            const st = lesson?.status ?? "NOT_STARTED";
            const bg = !isLit
              ? isDark
                ? "#1E293B"
                : "#ECE9E2"
              : st === "PUBLISHED" || st === "VERIFIED"
              ? "#249E72"
              : st === "DRAFTED"
              ? "#9364D6"
              : "#656BE0";
            return (
              <div
                key={i}
                title={lesson ? `${lesson.id} ${lesson.title} (${lesson.status})` : `Slot ${i + 1}`}
                className="h-[8px] w-full rounded-[2px]"
                style={{ backgroundColor: bg, opacity: isLit ? 0.92 : 0.45 }}
              />
            );
          })}
        </div>
        <div className={`flex justify-between text-[8.5px] ${sub}`} style={mono}>
          <span>✓ doubt-check</span>
          <span className="font-semibold text-[#249E72]">verified {globalStats.knowledge_verified}</span>
        </div>
      </div>

      {/* 05 PII Gate & Dedup Telemetry */}
      <div className={cardCls}>
        <div className="flex items-center justify-between text-[9.5px]" style={mono}>
          <span className="flex items-center gap-1 font-bold">
            <span className="rounded bg-[#3686E6]/15 px-1 text-[#3686E6]">05</span>
            PII &amp; Dedup Gate
          </span>
          <span
            className={`rounded-full px-1.5 py-0.5 text-[8.5px] font-bold ${
              piiBlocked > 0 ? "bg-[#E05A5A]/15 text-[#E05A5A]" : "bg-[#249E72]/15 text-[#249E72]"
            }`}
          >
            {piiBlocked > 0 ? "GUARD" : "CLEAR"}
          </span>
        </div>
        <div className="my-1.5 space-y-1 text-[9px]" style={mono}>
          <div className="flex justify-between">
            <span className={sub}>sha256 kept / drop</span>
            <span className="font-bold">
              <span className="text-[#249E72]">{kept}</span> / <span className={sub}>{dropped}</span>
            </span>
          </div>
          <div className={`h-1.5 w-full overflow-hidden rounded-full ${trackBg}`}>
            <div className="h-full bg-[#3686E6]" style={{ width: `${(kept / dedupTotal) * 100}%` }} />
          </div>
          <div className="flex justify-between pt-0.5">
            <span className={sub}>pii blocked / warn</span>
            <span className="font-bold">
              <span className="text-[#E05A5A]">{piiBlocked}</span> / <span className="text-[#C98A12]">{piiWarn}</span>
            </span>
          </div>
        </div>
        <div className={`text-[8.5px] ${sub}`} style={mono}>
          sk-* · ghp_* · CN-ID zero-leak
        </div>
      </div>

      {/* 06 Embedded Live Rotating Mini Graph (exact Graphify card signature!) */}
      <div className={cardCls}>
        <div className="flex items-center justify-between text-[9.5px]" style={mono}>
          <span className="flex items-center gap-1 font-bold">
            <span className="rounded bg-[#2B59B8]/15 px-1 text-[#2B59B8]">06</span>
            Graphify Core
          </span>
          <span className="text-[8.5px] font-semibold text-[#2B59B8]">LIVE 3D</span>
        </div>
        <div className="my-1 flex items-center gap-2">
          <div className={`shrink-0 rounded-lg p-0.5 ${isDark ? "bg-[#090D18]" : "bg-[#F7F6F1]"}`}>
            <MiniOrbitGraph angleDeg={frameState.camAzDeg * 1.4} isDark={isDark} />
          </div>
          <div className="flex-1 space-y-1 text-[8.5px]" style={mono}>
            <div className="flex justify-between">
              <span className={sub}>nodes</span>
              <span className={`font-bold ${strong}`}>{globalStats.knowledge_nodes}</span>
            </div>
            <div className="flex justify-between">
              <span className={sub}>edges</span>
              <span className="font-bold text-[#656BE0]">{globalStats.knowledge_relations}</span>
            </div>
            <div className="flex justify-between">
              <span className={sub}>staged</span>
              <span className="font-bold text-[#3686E6]">{globalStats.staged_pending}</span>
            </div>
            <div className="flex justify-between">
              <span className={sub}>sparks</span>
              <span className="font-bold text-[#E05A5A]">{globalStats.inspirations_total}</span>
            </div>
          </div>
        </div>
      </div>

      {/* 07 X Radar & External KB Absorber CLI Feed */}
      <div className={cardCls}>
        <div className="flex items-center justify-between text-[9.5px]" style={mono}>
          <span className="flex items-center gap-1 font-bold">
            <span className="rounded bg-[#249E72]/15 px-1 text-[#249E72]">07</span>
            X Radar &amp; KB
          </span>
          <span className="rounded-full bg-[#249E72]/15 px-1.5 py-0.5 text-[8.5px] font-bold text-[#249E72]">
            ● READY
          </span>
        </div>
        <div className="my-1 space-y-0.5 text-[8.5px] leading-3.5" style={mono}>
          <div className="text-[#249E72]">✓ x-radar @0xzouzou (100pts)</div>
          <div className="text-[#249E72]">✓ style-dna contrarian_reveal</div>
          <div className="text-[#3686E6]">• kb-absorber github/folder</div>
          <div className={sub}>• {latestExp ? `${latestExp.id} ${latestExp.title.slice(0, 12)}` : "remix studio"}</div>
        </div>
        <div className={`border-t pt-1 text-[8.5px] ${isDark ? "border-[#1E293B]" : "border-[#F1EFEA]"} ${sub}`} style={mono}>
          $ npm run export:video
        </div>
      </div>

      {/* 08 Self-Evolving Loop Chart */}
      <div className={cardCls}>
        <div className="flex items-center justify-between text-[9.5px]" style={mono}>
          <span className="flex items-center gap-1 font-bold">
            <span className="text-[#9364D6]">✦</span> self-evolving loop
          </span>
          <span className={`text-[8.5px] ${sub}`}>runs {globalStats.runs_total}</span>
        </div>
        <div className="my-0.5 flex items-center justify-between text-[8.5px]" style={mono}>
          <span className="font-bold text-[#249E72]">kept {kept + frameState.committed}</span>
          <span className={sub}>drop {dropped}</span>
          <span className="text-[#E05A5A]">blk {piiBlocked}</span>
        </div>
        <svg viewBox="0 0 130 42" className="my-0.5 h-10 w-full">
          <line x1="2" y1="38" x2="128" y2="38" stroke={isDark ? "#1E293B" : "#E4E2DC"} strokeWidth="1" />
          {frameState.loopSeries.length > 1 && (
            <>
              <polyline
                fill="none"
                stroke="#249E72"
                strokeWidth="1.8"
                points={frameState.loopSeries
                  .map((pt, idx) => {
                    const maxVal = Math.max(1, ...frameState.loopSeries.map((x) => x.kept + x.dropped));
                    const x = (idx / (frameState.loopSeries.length - 1)) * 122 + 4;
                    const y = 35 - (pt.kept / maxVal) * 28;
                    return `${x.toFixed(1)},${y.toFixed(1)}`;
                  })
                  .join(" ")}
              />
              {frameState.loopSeries.filter((_, idx) => idx % 4 === 0 || idx === frameState.loopSeries.length - 1).map((pt, k, arr) => {
                const maxVal = Math.max(1, ...frameState.loopSeries.map((x) => x.kept + x.dropped));
                const x = (k / Math.max(1, arr.length - 1)) * 122 + 4;
                const y = 35 - (pt.kept / maxVal) * 28;
                return <circle key={k} cx={x} cy={y} r="2.1" fill="#249E72" />;
              })}
            </>
          )}
        </svg>
        <div className={`text-[8px] ${sub}`} style={mono}>
          keep every insight · guard every secret
        </div>
      </div>
    </div>
  );
}
