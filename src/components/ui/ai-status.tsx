"use client";

import { useState } from "react";
import { Loader2, Sparkles, AlertCircle } from "lucide-react";

export interface AiNotice {
  ok: boolean;
  real: boolean;
  reason?: string;
  text?: string;
  model?: string;
  provider?: string;
  cached?: boolean;
}

/**
 * Renders the outcome of an AI action honestly.
 * - real=false  → explicitly says no model call happened, and why
 * - real=true   → shows which provider/model actually answered
 */
export function AiStatus({ notice }: { notice: AiNotice | null }) {
  if (!notice) return null;
  if (!notice.ok) {
    return (
      <div className="mt-3 flex gap-2 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs leading-5 text-amber-800 dark:border-amber-900/60 dark:bg-amber-950/40 dark:text-amber-200">
        <AlertCircle size={14} className="mt-0.5 shrink-0" />
        <div>
          <p className="font-medium">未执行模型调用</p>
          <p className="mt-0.5 opacity-90">{notice.reason ?? "原因未知"}</p>
          <p className="mt-1 opacity-70">
            这不是模拟结果。相关数据仍可正常记录与编辑，配置 API Key 后再试即可。
          </p>
        </div>
      </div>
    );
  }
  return (
    <div className="mt-3 flex flex-wrap items-center gap-2 rounded-lg border border-accent-200 bg-accent-50 px-3 py-2 text-xs text-accent-800 dark:border-accent-800/60 dark:bg-accent-950/40 dark:text-accent-200">
      <Sparkles size={14} />
      <span className="font-medium">真实模型调用成功</span>
      <span className="opacity-70">
        {notice.provider} / {notice.model}
      </span>
      {notice.cached && <span className="chip">来自缓存</span>}
    </div>
  );
}

export function ActionButton({
  onRun,
  children,
  className = "btn-primary",
  pendingLabel = "处理中…",
}: {
  onRun: () => Promise<void>;
  children: React.ReactNode;
  className?: string;
  pendingLabel?: string;
}) {
  const [busy, setBusy] = useState(false);
  return (
    <button
      className={className}
      disabled={busy}
      onClick={async () => {
        setBusy(true);
        try {
          await onRun();
        } finally {
          setBusy(false);
        }
      }}
    >
      {busy ? (
        <>
          <Loader2 size={14} className="animate-spin" />
          {pendingLabel}
        </>
      ) : (
        children
      )}
    </button>
  );
}
