"use client";

import { useState } from "react";
import { Sparkles, X } from "lucide-react";

export function QuickSparkModal({
  open,
  onClose,
}: {
  open: boolean;
  onClose: () => void;
}) {
  const [text, setText] = useState("");
  const [linkUrl, setLinkUrl] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [feedback, setFeedback] = useState<{ ok: boolean; msg: string } | null>(null);

  if (!open) return null;

  const submit = async () => {
    if (!text.trim()) return;
    setSubmitting(true);
    setFeedback(null);
    try {
      const res = await fetch("/api/inspirations", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          raw_text: text.trim(),
          link_url: linkUrl.trim() || undefined,
          kind: "thought",
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setFeedback({ ok: false, msg: data.error || "提交失败" });
      } else {
        setFeedback({ ok: true, msg: data.message || "灵感已入库" });
        setText("");
        setLinkUrl("");
      }
    } catch (err) {
      setFeedback({ ok: false, msg: err instanceof Error ? err.message : "网络错误" });
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center bg-ink-950/40 px-4 pt-24 backdrop-blur-[1px]">
      <div className="w-full max-w-lg rounded-2xl border border-ink-200 bg-white p-4 shadow-xl dark:border-ink-700 dark:bg-ink-900">
        <div className="mb-3 flex items-center justify-between">
          <div className="flex items-center gap-2 text-sm font-semibold">
            <Sparkles size={15} className="text-[#E0605A]" />
            10 秒灵感速记（实时触发去重、隐私闸门与知识点关联）
          </div>
          <button onClick={onClose} className="rounded p-1 text-ink-400 hover:bg-ink-100 dark:hover:bg-ink-800">
            <X size={16} />
          </button>
        </div>

        <textarea
          rows={3}
          autoFocus
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder="写下一句话想法、选题钩子或技术洞察..."
          className="w-full rounded-lg border border-ink-200 bg-white p-2.5 text-sm outline-none focus:border-[#16161D] dark:border-ink-700 dark:bg-ink-800"
          onKeyDown={(e) => {
            if ((e.metaKey || e.ctrlKey) && e.key === "Enter") submit();
          }}
        />

        <input
          type="url"
          value={linkUrl}
          onChange={(e) => setLinkUrl(e.target.value)}
          placeholder="可选：来源链接 (https://...)"
          className="mt-2 w-full rounded-lg border border-ink-200 bg-white px-2.5 py-1.5 text-xs outline-none focus:border-[#16161D] dark:border-ink-700 dark:bg-ink-800"
        />

        {feedback && (
          <div
            className={`mt-2.5 rounded-lg px-3 py-2 text-xs ${
              feedback.ok
                ? "bg-[#1F9D6B]/12 text-[#16161D] dark:text-ink-100"
                : "bg-[#D2463C]/12 text-[#D2463C]"
            }`}
          >
            {feedback.msg}
          </div>
        )}

        <div className="mt-3 flex items-center justify-between">
          <span className="text-[11px] text-ink-400">快捷键：Ctrl+Shift+K 打开 · Ctrl+Enter 提交</span>
          <div className="flex gap-2">
            <button
              onClick={onClose}
              className="rounded-lg border border-ink-200 px-3 py-1.5 text-xs dark:border-ink-700"
            >
              关闭
            </button>
            <button
              onClick={submit}
              disabled={submitting || !text.trim()}
              className="rounded-lg bg-[#16161D] px-3.5 py-1.5 text-xs font-medium text-white hover:opacity-90 disabled:opacity-50"
            >
              {submitting ? "清洗中..." : "提交灵感"}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
