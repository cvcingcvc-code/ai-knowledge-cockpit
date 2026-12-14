"use client";

import type { ComputedFrameState } from "@/lib/telemetry/deterministic";
import type { PipelineRun, TelemetryGlobalStats } from "@/lib/telemetry/types";

const MODULE_DOTS = ["#E05A5A", "#DF6FA0", "#9364D6", "#656BE0", "#3686E6", "#2B59B8", "#249E72"];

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

  const activeDots = Math.min(7, Math.max(4, Math.ceil(frameState.progress * 7)));

  return (
    <div className="grid grid-cols-12 gap-2">
      {/* Left: zsh real-time log terminal with tabs */}
      <div className={`col-span-8 flex flex-col rounded-[13px] border p-3 shadow-[0_1px_0_rgba(0,0,0,0.025)] ${panelCls}`}>
        <div className={`mb-1.5 flex items-center justify-between border-b pb-1.5 text-[9.5px] ${divCls}`} style={mono}>
          <div className="flex items-center gap-2">
            <span className={`font-bold ${strongCls}`}>zsh · ~/ai-knowledge-cockpit</span>
            <span className={`rounded px-1.5 py-0.5 text-[8.5px] ${chipCls}`}>pipeline.log</span>
            <span className={`text-[8.5px] ${subCls}`}>replay</span>
            <span className={`text-[8.5px] ${subCls}`}>KNOWLEDGE_MAP.json</span>
          </div>
          <span className={`text-[8.5px] ${subCls}`}>
            {frameState.visibleEvents.length} events
          </span>
        </div>

        <div className="flex-1 space-y-[3.5px] overflow-hidden text-[9.5px] leading-[15px]" style={mono}>
          {frameState.recentLogs.length === 0 ? (
            <div className="py-6 text-center text-[#A5A5AE]">
              等待真实管道事件（上传文件 / 同步教程仓库 / X 采集 / 知识库吸收）...
            </div>
          ) : (
            frameState.recentLogs.map((ev) => {
              const color =
                ev.status === "blocked" || ev.status === "error" || ev.stage === "ERROR"
                  ? "text-[#E05A5A]"
                  : ev.status === "warn"
                  ? "text-[#C98A12]"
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
                  ? "+ KEPT ↑"
                  : ev.stage === "COMMIT"
                  ? "✓ COMMIT"
                  : ev.stage;
              return (
                <div key={`${ev.run_id}-${ev.seq}`} className="flex items-center gap-2 truncate">
                  <span className="w-8 shrink-0 text-[#94A3B8]">#{String(ev.seq).padStart(3, "0")}</span>
                  <span className={`truncate ${strongCls}`}>{ev.message}</span>
                  <span className={`ml-auto shrink-0 font-bold ${color}`}>{badge}</span>
                </div>
              );
            })
          )}
        </div>
      </div>

      {/* Right: 7-dot telemetry summary panel & watermark */}
      <div className={`col-span-4 flex flex-col justify-between rounded-[13px] border p-3 shadow-[0_1px_0_rgba(0,0,0,0.025)] ${panelCls}`}>
        <div>
          <div className={`mb-1.5 flex items-center justify-between border-b pb-1.5 text-[9.5px] ${divCls}`} style={mono}>
            <span className={`font-bold ${strongCls}`}>cockpit · Antigravity · SQLite</span>
            <span className="font-semibold text-[#249E72]">{isReplay ? "REPLAY" : "LIVE"}</span>
          </div>
          <div className="space-y-1 text-[9.5px]" style={mono}>
            <div className="flex items-center justify-between">
              <span className={subCls}>modules</span>
              <span className="flex items-center gap-1">
                {MODULE_DOTS.map((c, idx) => (
                  <span
                    key={idx}
                    className="h-2 w-2 rounded-full"
                    style={{ backgroundColor: idx < activeDots ? c : isDark ? "#1E293B" : "#E4E2DC" }}
                  />
                ))}
                <span className={`ml-1 font-bold ${strongCls}`}>{activeDots}/7</span>
              </span>
            </div>
            <div className="flex justify-between">
              <span className={subCls}>loop</span>
              <span className={`font-bold ${strongCls}`}>
                {activeRun ? `RUN #${activeRun.id} (${activeRun.kind})` : "—"}
              </span>
            </div>
            <div className="flex justify-between">
              <span className={subCls}>kept · dropped</span>
              <span className="font-bold">
                <span className="text-[#249E72]">{frameState.kept + frameState.committed}</span>
                <span className={subCls}> · {frameState.dropped}</span>
              </span>
            </div>
            <div className="flex justify-between">
              <span className={subCls}>bytes saved</span>
              <span className={`font-bold ${strongCls}`}>
                {(frameState.bytesSaved || globalStats.bytes_saved_total).toLocaleString()} B
              </span>
            </div>
            <div className="flex justify-between">
              <span className={subCls}>graph n · e</span>
              <span className={`font-bold ${strongCls}`}>
                {globalStats.knowledge_nodes} · {globalStats.knowledge_relations}
              </span>
            </div>
            <div className="flex justify-between">
              <span className={subCls}>events / s</span>
              <span className={`font-bold ${strongCls}`}>{frameState.eventsPerSec}</span>
            </div>
          </div>
        </div>

        <div className="mt-2 flex items-center justify-between pt-1">
          <span className={`text-[8.5px] ${subCls}`} style={mono}>
            {isReplay && activeRun
              ? `REPLAY · #${activeRun.id} · ${activeRun.started_at.slice(0, 10)}`
              : "100% REAL EVENTS"}
          </span>
          <span
            className={`rounded-full border px-2.5 py-0.5 text-[9.5px] font-bold ${
              isDark
                ? "border-[#38BDF8]/35 bg-[#1E293B] text-[#F8FAFC]"
                : "border-[#E4E2DC] bg-[#F7F6F1] text-[#16161D]"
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
