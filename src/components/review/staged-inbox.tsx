"use client";

import { useEffect, useState } from "react";
import { Check, X, ShieldAlert, FileCode2 } from "lucide-react";
import type { IngestItemRow } from "@/lib/pipeline/runner";

interface DetailPayload {
  item: IngestItemRow;
  rawText: string;
  cleanedText: string;
  piiFindings: Array<{ type: string; severity: string; line: number; column: number }>;
  structured: { title?: string; tags?: string[]; summary?: string };
  suggestedLinks: Array<{ nodeId: number; slug: string; title: string; score: number; reason: string }>;
  score: { total?: number; dimensions?: Array<{ label: string; score: number; max: number; reason: string }> };
}

export function StagedInbox({ initialItems }: { initialItems: IngestItemRow[] }) {
  const [items, setItems] = useState<IngestItemRow[]>(initialItems);
  const [selectedId, setSelectedId] = useState<number | null>(initialItems[0]?.id ?? null);
  const [detail, setDetail] = useState<DetailPayload | null>(null);
  const [checkedLinks, setCheckedLinks] = useState<number[]>([]);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);

  const loadList = async () => {
    const res = await fetch("/api/ingest?limit=100", { cache: "no-store" });
    if (res.ok) {
      const data = await res.json();
      const next = (data.items ?? []).filter(
        (x: IngestItemRow) => x.state === "staged" || x.state === "blocked"
      );
      setItems(next);
      if (next.length > 0 && !next.some((x: IngestItemRow) => x.id === selectedId)) {
        setSelectedId(next[0].id);
      } else if (next.length === 0) {
        setSelectedId(null);
        setDetail(null);
      }
    }
  };

  useEffect(() => {
    if (!selectedId) {
      setDetail(null);
      return;
    }
    fetch(`/api/ingest?id=${selectedId}`, { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((d: DetailPayload | null) => {
        setDetail(d);
        setCheckedLinks(d?.suggestedLinks.slice(0, 2).map((l) => l.nodeId) ?? []);
      })
      .catch(() => {});
  }, [selectedId]);

  const act = async (action: "approve" | "reject" | "export_patch", target?: "knowledge" | "inspiration") => {
    if (!detail) return;
    setBusy(true);
    setNotice(null);
    try {
      const res = await fetch("/api/ingest", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action,
          id: detail.item.id,
          target,
          linkNodeIds: checkedLinks,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setNotice(`操作失败：${data.error}`);
      } else if (action === "approve") {
        setNotice(`已批准入库：${data.committedRef}（新建关系 ${data.edgesAdded} 条）`);
        await loadList();
      } else if (action === "reject") {
        setNotice(`已拒绝条目 #${detail.item.id}`);
        await loadList();
      } else if (action === "export_patch") {
        setNotice(`已导出教程补丁至 ${data.mdPath}（未修改 AI-Learning-Lab- 原目录）`);
      }
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="mb-8 rounded-2xl border border-ink-200 bg-white p-4 dark:border-ink-800 dark:bg-ink-900">
      <div className="mb-3 flex items-center justify-between">
        <div>
          <h2 className="text-base font-bold">待入库复核（人在环中）</h2>
          <p className="text-xs text-ink-500">
            凡写入正式知识库的文件均需在此对比「原文 vs 清洗稿」并人工确认；高危 PII 拦截项禁止批准。
          </p>
        </div>
        <span className="rounded-full bg-[#3E8EE6]/15 px-2.5 py-1 text-xs font-semibold text-[#3E8EE6]">
          待处理 {items.length}
        </span>
      </div>

      {notice && (
        <div className="mb-3 rounded-lg border border-[#1F9D6B]/30 bg-[#1F9D6B]/10 px-3 py-2 text-xs">
          {notice}
        </div>
      )}

      {items.length === 0 ? (
        <div className="py-6 text-center text-xs text-ink-400">
          当前没有待复核的上传条目。去「文件接入台」上传文档后会出现在这里。
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
          {/* Left list */}
          <div className="space-y-1.5 lg:col-span-4">
            {items.map((it) => (
              <button
                key={it.id}
                onClick={() => setSelectedId(it.id)}
                className={`w-full rounded-xl border p-2.5 text-left text-xs transition-colors ${
                  selectedId === it.id
                    ? "border-[#16161D] bg-[#F3F2EE] dark:border-ink-400 dark:bg-ink-800"
                    : "border-ink-200 hover:bg-ink-50 dark:border-ink-800"
                }`}
              >
                <div className="flex items-center justify-between">
                  <span className="font-semibold">#{it.id} {it.original_name}</span>
                  <span
                    className={`rounded px-1.5 py-0.5 text-[10px] font-semibold uppercase ${
                      it.state === "blocked"
                        ? "bg-[#D2463C]/15 text-[#D2463C]"
                        : "bg-[#3E8EE6]/15 text-[#3E8EE6]"
                    }`}
                  >
                    {it.state}
                  </span>
                </div>
                <div className="mt-1 text-[11px] text-ink-400">
                  {it.raw_bytes}B → {it.cleaned_bytes ?? 0}B · sha256:{it.sha256.slice(0, 8)}
                </div>
              </button>
            ))}
          </div>

          {/* Right detail diff & actions */}
          <div className="space-y-3 lg:col-span-8">
            {detail && (
              <>
                {detail.piiFindings.length > 0 && (
                  <div className="rounded-xl border border-[#D2463C]/40 bg-[#D2463C]/10 p-3 text-xs text-[#D2463C]">
                    <div className="flex items-center gap-1.5 font-semibold">
                      <ShieldAlert size={14} />
                      隐私闸门提示（仅显示类型与行号，不展示原文）
                    </div>
                    <div className="mt-1 flex flex-wrap gap-2">
                      {detail.piiFindings.map((f, idx) => (
                        <span key={idx} className="rounded bg-white/80 px-2 py-0.5 text-[11px]">
                          {f.type} ({f.severity}) @ L{f.line}
                        </span>
                      ))}
                    </div>
                  </div>
                )}

                <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                  <div>
                    <div className="mb-1 text-[11px] font-semibold text-ink-500">原文（raw）</div>
                    <pre className="h-44 overflow-auto rounded-lg border border-ink-200 bg-ink-50 p-2.5 text-[11px] whitespace-pre-wrap dark:border-ink-700 dark:bg-ink-950">
                      {detail.rawText || "(无可读文本)"}
                    </pre>
                  </div>
                  <div>
                    <div className="mb-1 text-[11px] font-semibold text-ink-500">清洗与结构化稿（cleaned）</div>
                    <pre className="h-44 overflow-auto rounded-lg border border-ink-200 bg-ink-50 p-2.5 text-[11px] whitespace-pre-wrap dark:border-ink-700 dark:bg-ink-950">
                      {detail.cleanedText || "(已拦截，未生成清洗稿)"}
                    </pre>
                  </div>
                </div>

                {/* Suggested links & score */}
                <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                  <div className="rounded-lg border border-ink-200 p-2.5 text-xs dark:border-ink-800">
                    <div className="mb-1.5 font-semibold">建议关联知识点（勾选后随入库建边）</div>
                    {detail.suggestedLinks.length === 0 ? (
                      <div className="text-ink-400">暂无高匹配知识点</div>
                    ) : (
                      <div className="space-y-1">
                        {detail.suggestedLinks.map((l) => (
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
                            <span className="truncate font-medium">{l.title}</span>
                            <span className="ml-auto text-[10px] text-ink-400">{l.score}</span>
                          </label>
                        ))}
                      </div>
                    )}
                  </div>

                  <div className="rounded-lg border border-ink-200 p-2.5 text-xs dark:border-ink-800">
                    <div className="mb-1.5 font-semibold">
                      6 维确定性评分：{detail.score.total ?? 0} / 100
                    </div>
                    <div className="space-y-1 text-[11px]">
                      {(detail.score.dimensions ?? []).map((d) => (
                        <div key={d.label} className="flex justify-between gap-2">
                          <span className="text-ink-600 dark:text-ink-300">{d.label}</span>
                          <span className="font-mono font-semibold">
                            {d.score}/{d.max}
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>
                </div>

                {/* Actions */}
                <div className="flex flex-wrap items-center gap-2 pt-1">
                  <button
                    disabled={busy || detail.item.state === "blocked"}
                    onClick={() => act("approve", "knowledge")}
                    className="inline-flex items-center gap-1 rounded-lg bg-[#1F9D6B] px-3 py-1.5 text-xs font-medium text-white hover:opacity-90 disabled:opacity-40"
                  >
                    <Check size={13} />
                    批准入知识库
                  </button>
                  <button
                    disabled={busy || detail.item.state === "blocked"}
                    onClick={() => act("approve", "inspiration")}
                    className="inline-flex items-center gap-1 rounded-lg border border-ink-200 px-3 py-1.5 text-xs font-medium hover:bg-ink-50 disabled:opacity-40 dark:border-ink-700"
                  >
                    批准入灵感库
                  </button>
                  <button
                    disabled={busy || detail.item.state === "blocked"}
                    onClick={() => act("export_patch")}
                    className="inline-flex items-center gap-1 rounded-lg border border-ink-200 px-3 py-1.5 text-xs font-medium hover:bg-ink-50 disabled:opacity-40 dark:border-ink-700"
                  >
                    <FileCode2 size={13} />
                    导出教程补丁
                  </button>
                  <button
                    disabled={busy}
                    onClick={() => act("reject")}
                    className="ml-auto inline-flex items-center gap-1 rounded-lg border border-[#D2463C]/40 px-3 py-1.5 text-xs font-medium text-[#D2463C] hover:bg-[#D2463C]/10 disabled:opacity-40"
                  >
                    <X size={13} />
                    拒绝
                  </button>
                </div>
              </>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
