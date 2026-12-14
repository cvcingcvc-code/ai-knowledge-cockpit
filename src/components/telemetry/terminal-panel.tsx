"use client";

import type { ComputedFrameState } from "@/lib/telemetry/deterministic";
import type { PipelineRun, TelemetryGlobalStats } from "@/lib/telemetry/types";

export function TerminalPanel({
  frameState,
  globalStats,
  activeRun,
  isReplay,
  watermark,
  theme = "light",
}: {
  frameState: ComputedFrameState;
  globalStats: TelemetryGlobalStats;
  activeRun: PipelineRun | null;
  isReplay: boolean;
  watermark: string;
  theme?: "light" | "dark";
}) {
  const isDark = theme === "dark";
  const panelCls = isDark
    ? "border-[#1E293B] bg-[#0F172A]/95 text-[#F8FAFC]"
    : "border-[#E4E2DC] bg-white text-[#16161D]";
  const divCls = isDark ? "border-[#1E293B]" : "border-[#E4E2DC]";
  const subCls = isDark ? "text-[#94A3B8]" : "text-[#6B6B76]";
  const strongCls = isDark ? "text-[#F8FAFC]" : "text-[#16161D]";
  const chipCls = isDark ? "bg-[#1E293B] text-[#94A3B8]" : "bg-[#F3F2EE] text-[#6B6B76]";
  const mono = {
    fontFamily: '"JetBrains Mono", "Cascadia Mono", ui-monospace, monospace',
    fontVariantNumeric: "tabular-nums" as const,
  };

  return (
    <div className="grid grid-cols-12 gap-2.5">
      {/* Left: zsh real-time log terminal */}
      <div className={`col-span-8 flex flex-col rounded-[14px] border p-3 shadow-[0_1px_0_rgba(0,0,0,0.03)] ${panelCls}`}>
        <div className={`mb-1.5 flex items-center justify-between border-b pb-1.5 text-[10px] ${divCls}`} style={mono}>
          <div className="flex items-center gap-2">
            <span className={`font-semibold ${strongCls}`}>zsh · ~/ai-knowledge-cockpit</span>
            <span className={`rounded px-1.5 py-0.5 text-[9px] ${chipCls}`}>
              pipeline_events
            </span>
          </div>
          <span className={`text-[9px] ${subCls}`}>
            {frameState.visibleEvents.length} events shown
          </span>
        </div>

        <div className="flex-1 space-y-1 overflow-hidden text-[10px] leading-4" style={mono}>
          {frameState.recentLogs.length === 0 ? (
            <div className="py-6 text-center text-[#A5A5AE]">
              等待真实管道事件（上传文件 / 同步教程仓库 / X 采集 / 知识库吸收）...
            </div>
          ) : (
            frameState.recentLogs.map((ev) => {
              const color =
                ev.status === "blocked" || ev.status === "error" || ev.stage === "ERROR"
                  ? "text-[#F87171]"
                  : ev.status === "warn"
                  ? "text-[#F59E0B]"
                  : ev.status === "dropped"
                  ? "text-[#9A9AA3]"
                  : ev.status === "kept" || ev.stage === "COMMIT"
                  ? isDark
                    ? "text-[#34D399]"
                    : "text-[#1F9D6B]"
                  : strongCls;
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
                  <span className="shrink-0 text-[#64748B]">#{String(ev.seq).padStart(3, "0")}</span>
                  <span className={`w-20 shrink-0 font-semibold ${color}`}>{badge}</span>
                  <span className={`truncate ${strongCls}`}>{ev.message}</span>
                  {typeof ev.duration_ms === "number" && (
                    <span className="ml-auto shrink-0 text-[#64748B]">{ev.duration_ms}ms</span>
                  )}
                </div>
              );
            })
          )}
        </div>
      </div>

      {/* Right: telemetry summary & watermark */}
      <div className={`col-span-4 flex flex-col justify-between rounded-[14px] border p-3 shadow-[0_1px_0_rgba(0,0,0,0.03)] ${panelCls}`}>
        <div>
          <div className={`mb-1.5 flex items-center justify-between border-b pb-1.5 text-[10px] ${divCls}`} style={mono}>
            <span className={`font-semibold ${strongCls}`}>COCKPIT TELEMETRY</span>
            <span className={`text-[9px] ${subCls}`}>{isReplay ? "REPLAY" : "LIVE"}</span>
          </div>
          <div className="space-y-1 text-[10px]" style={mono}>
            <div className="flex justify-between">
              <span className={subCls}>run</span>
              <span className={`font-semibold ${strongCls}`}>
                {activeRun ? `#${activeRun.id} (${activeRun.kind})` : "—"}
              </span>
            </div>
            <div className="flex justify-between">
              <span className={subCls}>events / s</span>
              <span className={`font-semibold ${strongCls}`}>{frameState.eventsPerSec}</span>
            </div>
            <div className="flex justify-between">
              <span className={subCls}>verified</span>
              <span className="font-semibold text-[#34D399]">
                {globalStats.knowledge_verified} / {globalStats.knowledge_nodes}
              </span>
            </div>
            <div className="flex justify-between">
              <span className={subCls}>staged</span>
              <span className="font-semibold text-[#38BDF8]">{globalStats.staged_pending}</span>
            </div>
            <div className="flex justify-between">
              <span className={subCls}>total events</span>
              <span className={`font-semibold ${strongCls}`}>{globalStats.events_total}</span>
            </div>
          </div>
        </div>

        <div className="mt-2 flex items-center justify-between pt-1">
          <span className={`text-[9px] ${subCls}`} style={mono}>
            {isReplay && activeRun
              ? `REPLAY · #${activeRun.id} · ${activeRun.started_at.slice(0, 10)}`
              : "REAL SQLITE EVENTS"}
          </span>
          <span
            className={`rounded-full border px-2.5 py-0.5 text-[10px] font-semibold ${
              isDark ? "border-[#38BDF8]/30 bg-[#1E293B] text-[#F8FAFC]" : "border-[#E4E2DC] bg-[#F3F2EE] text-[#16161D]"
            }`}
            style={mono}
          >
            {watermark}
          </span>
        </div>
      </div>
    </div>
  );
}
