"use client";

import type { ComputedFrameState } from "@/lib/telemetry/deterministic";
import type { AiLearningLabMeta } from "@/lib/sources/ai-learning-lab";
import type { TelemetryGlobalStats } from "@/lib/telemetry/types";

function formatBytes(n: number): string {
  if (n >= 1_048_576) return `${(n / 1_048_576).toFixed(2)} MB`;
  if (n >= 1024) return `${(n / 1024).toFixed(1)} KB`;
  return `${n} B`;
}

function statusCellColor(status: string): string {
  switch (status) {
    case "PUBLISHED":
      return "#1F9D6B";
    case "VERIFIED":
      return "#3E8EE6";
    case "DRAFTED":
      return "#9B6BD6";
    case "RESEARCHING":
    case "UNTESTED":
      return "#C98A12";
    default:
      return "#E4E2DC";
  }
}

export function BentoCards({
  frameState,
  globalStats,
  labMeta,
  isReplay,
}: {
  frameState: ComputedFrameState;
  globalStats: TelemetryGlobalStats;
  labMeta: AiLearningLabMeta;
  isReplay: boolean;
}) {
  const ingested = isReplay ? frameState.ingested : globalStats.runs_total > 0 ? Math.max(frameState.ingested, globalStats.sources_breakdown.reduce((a, b) => a + b.count, 0)) : 0;
  const kept = isReplay ? frameState.kept : globalStats.dedup_kept;
  const dropped = isReplay ? frameState.dropped : globalStats.dedup_dropped;
  const dedupTotal = kept + dropped;
  const dropRate = dedupTotal > 0 ? ((dropped / dedupTotal) * 100).toFixed(1) : "0.0";

  const bytesIn = isReplay ? frameState.bytesIn : globalStats.bytes_in_total;
  const bytesOut = isReplay ? frameState.bytesOut : globalStats.bytes_out_total;
  const bytesSaved = Math.max(0, bytesIn - bytesOut);
  const savedPct = bytesIn > 0 ? ((bytesSaved / bytesIn) * 100).toFixed(1) : "0.0";

  const piiWarn = isReplay ? frameState.warned : globalStats.pii_warn;
  const piiBlocked = isReplay ? frameState.blocked : globalStats.pii_blocked;

  const verifiedExps = labMeta.experiments.filter((e) => e.status === "VERIFIED");
  const latestExp = verifiedExps[0] ?? labMeta.experiments[0];

  const cardCls =
    "flex flex-col justify-between rounded-[14px] border border-[#E4E2DC] bg-white p-3 text-[#16161D] shadow-[0_1px_0_rgba(0,0,0,0.03)]";
  const mono = { fontFamily: '"JetBrains Mono", "Cascadia Mono", ui-monospace, monospace', fontVariantNumeric: "tabular-nums" as const };

  return (
    <div className="grid grid-cols-4 gap-2.5">
      {/* 01 INGEST */}
      <div className={cardCls}>
        <div className="flex items-center justify-between text-[10px]" style={mono}>
          <span className="font-semibold text-[#16161D]">01 INGEST · 接入</span>
          <span className="rounded-full bg-[#1F9D6B]/12 px-1.5 py-0.5 text-[9px] font-semibold text-[#1F9D6B]">
            {ingested > 0 ? "ACTIVE" : "IDLE"}
          </span>
        </div>
        <div className="my-1.5 text-xl font-bold" style={mono}>
          {ingested}
          <span className="ml-1 text-[10px] font-normal text-[#6B6B76]">items</span>
        </div>
        <div className="space-y-1 text-[9.5px] text-[#6B6B76]" style={mono}>
          {globalStats.sources_breakdown.slice(0, 3).map((s) => (
            <div key={s.source} className="flex items-center justify-between">
              <span className="truncate">{s.source}</span>
              <span className="font-semibold text-[#16161D]">{s.count}</span>
            </div>
          ))}
          {globalStats.sources_breakdown.length === 0 && <div>尚无接入记录</div>}
        </div>
      </div>

      {/* 02 DEDUP */}
      <div className={cardCls}>
        <div className="flex items-center justify-between text-[10px]" style={mono}>
          <span className="font-semibold">02 DEDUP · 去重</span>
          <span className="text-[9px] text-[#6B6B76]">SHA256</span>
        </div>
        <div className="my-1.5 flex items-baseline gap-2" style={mono}>
          <span className="text-xl font-bold text-[#1F9D6B]">{kept}</span>
          <span className="text-[10px] text-[#6B6B76]">kept</span>
          <span className="ml-auto text-sm font-semibold text-[#9A9AA3]">{dropped} drop</span>
        </div>
        <div className="h-1.5 w-full overflow-hidden rounded-full bg-[#F3F2EE]">
          <div
            className="h-full bg-[#1F9D6B]"
            style={{ width: `${dedupTotal > 0 ? (kept / dedupTotal) * 100 : 0}%` }}
          />
        </div>
        <div className="mt-1 flex justify-between text-[9px] text-[#6B6B76]" style={mono}>
          <span>拦截率</span>
          <span>{dropRate}%</span>
        </div>
      </div>

      {/* 03 CLEAN */}
      <div className={cardCls}>
        <div className="flex items-center justify-between text-[10px]" style={mono}>
          <span className="font-semibold">03 CLEAN · 清洗</span>
          <span className="text-[9px] font-semibold text-[#3E8EE6]">-{savedPct}%</span>
        </div>
        <div className="my-1.5 text-lg font-bold" style={mono}>
          {formatBytes(bytesSaved)}
          <span className="ml-1 text-[9.5px] font-normal text-[#6B6B76]">saved</span>
        </div>
        <div className="space-y-0.5 text-[9.5px] text-[#6B6B76]" style={mono}>
          <div className="flex justify-between">
            <span>raw</span>
            <span>{formatBytes(bytesIn)}</span>
          </div>
          <div className="flex justify-between">
            <span>cleaned</span>
            <span className="text-[#16161D]">{formatBytes(bytesOut)}</span>
          </div>
        </div>
      </div>

      {/* 04 PII GATE */}
      <div className={cardCls}>
        <div className="flex items-center justify-between text-[10px]" style={mono}>
          <span className="font-semibold">04 PII GATE · 隐私</span>
          <span
            className={`rounded-full px-1.5 py-0.5 text-[9px] font-semibold ${
              piiBlocked > 0
                ? "bg-[#D2463C]/12 text-[#D2463C]"
                : "bg-[#1F9D6B]/12 text-[#1F9D6B]"
            }`}
          >
            {piiBlocked > 0 ? "GUARD" : "CLEAR"}
          </span>
        </div>
        <div className="my-1.5 flex items-baseline gap-3" style={mono}>
          <div>
            <span className="text-xl font-bold text-[#D2463C]">{piiBlocked}</span>
            <span className="ml-1 text-[9.5px] text-[#6B6B76]">blocked</span>
          </div>
          <div>
            <span className="text-base font-bold text-[#C98A12]">{piiWarn}</span>
            <span className="ml-1 text-[9.5px] text-[#6B6B76]">warn</span>
          </div>
        </div>
        <div className="text-[9px] text-[#6B6B76]" style={mono}>
          规则：密钥 / 私钥 / 身份证 / 手机
        </div>
      </div>

      {/* 05 KNOWLEDGE MAP (56 cells matrix) */}
      <div className={cardCls}>
        <div className="flex items-center justify-between text-[10px]" style={mono}>
          <span className="font-semibold">05 K-MAP · 知识图谱</span>
          <span className="text-[9px] text-[#6B6B76]">{labMeta.lessonsTotal || globalStats.knowledge_nodes} pts</span>
        </div>
        <div className="my-1.5 grid gap-[3px]" style={{ gridTemplateColumns: "repeat(14, minmax(0, 1fr))" }}>
          {(labMeta.lessons.length > 0
            ? labMeta.lessons.slice(0, 56)
            : Array.from<AiLearningLabMeta["lessons"][number] | null>({ length: 28 }).fill(null)
          ).map((lesson, i) => {
            const st = lesson ? lesson.status : "NOT_STARTED";
            return (
              <div
                key={i}
                title={lesson ? `${lesson.id} ${lesson.title} (${lesson.status})` : "空位"}
                className="h-2 w-full rounded-[2px]"
                style={{ backgroundColor: statusCellColor(st) }}
              />
            );
          })}
        </div>
        <div className="flex justify-between text-[9px] text-[#6B6B76]" style={mono}>
          <span>verified {globalStats.knowledge_verified}</span>
          <span>total {globalStats.knowledge_nodes}</span>
        </div>
      </div>

      {/* 06 EXPERIMENTS */}
      <div className={cardCls}>
        <div className="flex items-center justify-between text-[10px]" style={mono}>
          <span className="font-semibold">06 EXPER. · 实验</span>
          <span className="text-[9px] text-[#1F9D6B]">
            {verifiedExps.length}/{labMeta.experiments.length} VERIFIED
          </span>
        </div>
        <div className="my-1 text-[10px] font-semibold text-[#16161D]" style={mono}>
          {latestExp ? `${latestExp.id} · ${latestExp.title}` : "未配置教程实验库"}
        </div>
        <div className="line-clamp-2 text-[9px] leading-3.5 text-[#6B6B76]" style={mono}>
          {latestExp?.key_findings?.[0] ?? "同步 AI-Learning-Lab- 后自动载入真实实验指标"}
        </div>
      </div>

      {/* 07 GRAPH */}
      <div className={cardCls}>
        <div className="flex items-center justify-between text-[10px]" style={mono}>
          <span className="font-semibold">07 GRAPH · 拓扑</span>
          <span className="text-[9px] text-[#6E6FE0]">SQLite</span>
        </div>
        <div className="my-1.5 grid grid-cols-2 gap-1 text-center" style={mono}>
          <div className="rounded-lg bg-[#F3F2EE] py-1">
            <div className="text-base font-bold text-[#16161D]">{globalStats.knowledge_nodes}</div>
            <div className="text-[8.5px] text-[#6B6B76]">NODES</div>
          </div>
          <div className="rounded-lg bg-[#F3F2EE] py-1">
            <div className="text-base font-bold text-[#6E6FE0]">{globalStats.knowledge_relations}</div>
            <div className="text-[8.5px] text-[#6B6B76]">EDGES</div>
          </div>
        </div>
        <div className="flex justify-between text-[9px] text-[#6B6B76]" style={mono}>
          <span>staged {globalStats.staged_pending}</span>
          <span>sparks {globalStats.inspirations_total}</span>
        </div>
      </div>

      {/* 08 LOOP */}
      <div className={cardCls}>
        <div className="flex items-center justify-between text-[10px]" style={mono}>
          <span className="font-semibold">08 LOOP · 演进</span>
          <span className="text-[9px] text-[#6B6B76]">runs {globalStats.runs_total}</span>
        </div>
        <svg viewBox="0 0 120 40" className="my-1 h-10 w-full">
          <line x1="0" y1="36" x2="120" y2="36" stroke="#E4E2DC" strokeWidth="1" />
          {frameState.loopSeries.length > 1 && (
            <polyline
              fill="none"
              stroke="#1F9D6B"
              strokeWidth="1.8"
              points={frameState.loopSeries
                .map((pt, idx) => {
                  const maxVal = Math.max(1, ...frameState.loopSeries.map((x) => x.kept + x.dropped));
                  const x = (idx / (frameState.loopSeries.length - 1)) * 116 + 2;
                  const y = 35 - (pt.kept / maxVal) * 30;
                  return `${x.toFixed(1)},${y.toFixed(1)}`;
                })
                .join(" ")}
            />
          )}
        </svg>
        <div className="flex justify-between text-[9px] text-[#6B6B76]" style={mono}>
          <span>topics {globalStats.topics_total}</span>
          <span>contents {globalStats.contents_total}</span>
        </div>
      </div>
    </div>
  );
}
