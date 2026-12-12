"use client";

import type { ComputedFrameState } from "@/lib/telemetry/deterministic";
import type { PipelineRun, TelemetryGlobalStats } from "@/lib/telemetry/types";

export function TerminalPanel({
  frameState,
  globalStats,
  activeRun,
  isReplay,
  watermark,
}: {
  frameState: ComputedFrameState;
  globalStats: TelemetryGlobalStats;
  activeRun: PipelineRun | null;
  isReplay: boolean;
  watermark: string;
}) {
  const mono = {
    fontFamily: '"JetBrains Mono", "Cascadia Mono", ui-monospace, monospace',
    fontVariantNumeric: "tabular-nums" as const,
  };

  return (
    <div className="grid grid-cols-12 gap-2.5">
      {/* Left: zsh real-time log terminal */}
      <div className="col-span-8 flex flex-col rounded-[14px] border border-[#E4E2DC] bg-white p-3 shadow-[0_1px_0_rgba(0,0,0,0.03)]">
        <div className="mb-1.5 flex items-center justify-between border-b border-[#E4E2DC] pb-1.5 text-[10px]" style={mono}>
          <div className="flex items-center gap-2">
            <span className="font-semibold text-[#16161D]">zsh · ~/ai-knowledge-cockpit</span>
            <span className="rounded bg-[#F3F2EE] px-1.5 py-0.5 text-[9px] text-[#6B6B76]">
              pipeline_events
            </span>
          </div>
          <span className="text-[9px] text-[#6B6B76]">
            {frameState.visibleEvents.length} events shown
          </span>
        </div>

        <div className="flex-1 space-y-1 overflow-hidden text-[10px] leading-4" style={mono}>
          {frameState.recentLogs.length === 0 ? (
            <div className="py-6 text-center text-[#A5A5AE]">
              等待真实管道事件（上传文件 / 同步教程仓库 / 速记灵感）...
            </div>
          ) : (
            frameState.recentLogs.map((ev) => {
              const color =
                ev.status === "blocked" || ev.status === "error" || ev.stage === "ERROR"
                  ? "text-[#D2463C]"
                  : ev.status === "warn"
                  ? "text-[#C98A12]"
                  : ev.status === "dropped"
                  ? "text-[#9A9AA3]"
                  : ev.status === "kept" || ev.stage === "COMMIT"
                  ? "text-[#1F9D6B]"
                  : "text-[#16161D]";
              const badge =
                ev.status === "blocked"
                  ? "✗ BLOCKED"
                  : ev.status === "dropped"
                  ? "· DROPPED"
                  : ev.status === "kept"
                  ? "+ KEPT"
                  : ev.stage === "COMMIT"
                  ? "✓ COMMIT"
                  : ev.stage;
              return (
                <div key={`${ev.run_id}-${ev.seq}`} className="flex items-center gap-2 truncate">
                  <span className="shrink-0 text-[#A5A5AE]">#{String(ev.seq).padStart(3, "0")}</span>
                  <span className={`w-20 shrink-0 font-semibold ${color}`}>{badge}</span>
                  <span className="truncate text-[#16161D]">{ev.message}</span>
                  {typeof ev.duration_ms === "number" && (
                    <span className="ml-auto shrink-0 text-[#A5A5AE]">{ev.duration_ms}ms</span>
                  )}
                </div>
              );
            })
          )}
        </div>
      </div>

      {/* Right: telemetry summary & watermark */}
      <div className="col-span-4 flex flex-col justify-between rounded-[14px] border border-[#E4E2DC] bg-white p-3 shadow-[0_1px_0_rgba(0,0,0,0.03)]">
        <div>
          <div className="mb-1.5 flex items-center justify-between border-b border-[#E4E2DC] pb-1.5 text-[10px]" style={mono}>
            <span className="font-semibold text-[#16161D]">COCKPIT TELEMETRY</span>
            <span className="text-[9px] text-[#6B6B76]">{isReplay ? "REPLAY" : "LIVE"}</span>
          </div>
          <div className="space-y-1 text-[10px]" style={mono}>
            <div className="flex justify-between">
              <span className="text-[#6B6B76]">run</span>
              <span className="font-semibold text-[#16161D]">
                {activeRun ? `#${activeRun.id} (${activeRun.kind})` : "—"}
              </span>
            </div>
            <div className="flex justify-between">
              <span className="text-[#6B6B76]">events / s</span>
              <span className="font-semibold text-[#16161D]">{frameState.eventsPerSec}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-[#6B6B76]">verified</span>
              <span className="font-semibold text-[#1F9D6B]">
                {globalStats.knowledge_verified} / {globalStats.knowledge_nodes}
              </span>
            </div>
            <div className="flex justify-between">
              <span className="text-[#6B6B76]">staged</span>
              <span className="font-semibold text-[#3E8EE6]">{globalStats.staged_pending}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-[#6B6B76]">total events</span>
              <span className="font-semibold text-[#16161D]">{globalStats.events_total}</span>
            </div>
          </div>
        </div>

        <div className="mt-2 flex items-center justify-between pt-1">
          <span className="text-[9px] text-[#A5A5AE]" style={mono}>
            {isReplay && activeRun
              ? `REPLAY · #${activeRun.id} · ${activeRun.started_at.slice(0, 10)}`
              : "REAL SQLITE EVENTS"}
          </span>
          <span
            className="rounded-full border border-[#E4E2DC] bg-[#F3F2EE] px-2.5 py-0.5 text-[10px] font-semibold text-[#16161D]"
            style={mono}
          >
            {watermark}
          </span>
        </div>
      </div>
    </div>
  );
}
