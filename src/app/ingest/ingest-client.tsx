"use client";

import { useRef, useState } from "react";
import Link from "next/link";
import { Upload, FileText, ShieldAlert, CheckCircle2, Ban, ArrowRight } from "lucide-react";
import { safeJsonParse } from "@/lib/safe-json";
import type { IngestItemRow } from "@/lib/pipeline/runner";

interface UploadOutcomeItem {
  filename: string;
  state: string;
  itemId?: number | null;
  bytesIn?: number;
  bytesOut?: number;
  message: string;
  score?: { total: number };
  links?: Array<{ slug: string; title: string; score: number }>;
}

export function IngestClient({ initialItems }: { initialItems: IngestItemRow[] }) {
  const inputRef = useRef<HTMLInputElement | null>(null);
  const [items, setItems] = useState<IngestItemRow[]>(initialItems);
  const [uploading, setUploading] = useState(false);
  const [recentResults, setRecentResults] = useState<UploadOutcomeItem[]>([]);
  const [dragOver, setDragOver] = useState(false);
  const [filter, setFilter] = useState<string>("all");

  const refreshList = async () => {
    const res = await fetch("/api/ingest?limit=100", { cache: "no-store" });
    if (res.ok) {
      const data = await res.json();
      setItems(data.items ?? []);
    }
  };

  const handleFiles = async (files: File[]) => {
    if (files.length === 0) return;
    setUploading(true);
    try {
      const fd = new FormData();
      for (const f of files) fd.append("files", f);
      const res = await fetch("/api/ingest", { method: "POST", body: fd });
      const data = await res.json();
      setRecentResults(data.outcomes ?? []);
      await refreshList();
    } finally {
      setUploading(false);
    }
  };

  const filtered = filter === "all" ? items : items.filter((i) => i.state === filter);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h1 className="text-xl font-bold text-ink-900 dark:text-ink-50">文件接入与清洗台</h1>
          <p className="mt-1 text-xs text-ink-500">
            原件按 SHA256 封存（永不覆盖）→ 自动去重 → 噪音清洗 → PII 隐私闸门 → FTS 关联建议 → 6 维评分 → 进入复核台
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Link
            href="/review"
            className="inline-flex items-center gap-1.5 rounded-lg border border-ink-200 px-3 py-1.5 text-xs font-medium hover:bg-ink-50 dark:border-ink-700"
          >
            前往复核台
            <ArrowRight size={13} />
          </Link>
          <Link
            href="/telemetry"
            className="inline-flex items-center gap-1.5 rounded-lg bg-[#16161D] px-3 py-1.5 text-xs font-medium text-white hover:opacity-90"
          >
            打开实时驾驶舱
          </Link>
        </div>
      </div>

      {/* Dropzone */}
      <div
        className={`flex flex-col items-center justify-center rounded-2xl border-2 border-dashed p-10 text-center transition-colors ${
          dragOver
            ? "border-[#1F9D6B] bg-[#1F9D6B]/5"
            : "border-ink-200 bg-white dark:border-ink-700 dark:bg-ink-900"
        }`}
        onDragOver={(e) => {
          e.preventDefault();
          setDragOver(true);
        }}
        onDragLeave={() => setDragOver(false)}
        onDrop={(e) => {
          e.preventDefault();
          setDragOver(false);
          handleFiles(Array.from(e.dataTransfer.files));
        }}
      >
        <Upload size={28} className="text-ink-400" />
        <div className="mt-3 text-sm font-medium text-ink-800 dark:text-ink-100">
          {uploading ? "正在运行确定性清洗管道..." : "拖拽文件到此处，或点击选择文件"}
        </div>
        <div className="mt-1 text-xs text-ink-400">
          第一版支持 .md / .txt / .html / .json（单文件上限 20MB）；不支持格式将保留原件并如实标记 blocked
        </div>
        <input
          ref={inputRef}
          type="file"
          multiple
          className="hidden"
          onChange={(e) => {
            if (e.target.files) handleFiles(Array.from(e.target.files));
            e.target.value = "";
          }}
        />
        <button
          onClick={() => inputRef.current?.click()}
          disabled={uploading}
          className="mt-4 rounded-lg bg-[#16161D] px-4 py-2 text-xs font-medium text-white hover:opacity-90 disabled:opacity-50"
        >
          选择文件上传
        </button>
      </div>

      {/* Recent upload batch outcomes */}
      {recentResults.length > 0 && (
        <div className="rounded-xl border border-ink-200 bg-white p-4 dark:border-ink-800 dark:bg-ink-900">
          <div className="mb-2 text-xs font-semibold text-ink-700 dark:text-ink-200">本次上传结果</div>
          <div className="space-y-2">
            {recentResults.map((r, i) => (
              <div
                key={i}
                className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-ink-100 px-3 py-2 text-xs dark:border-ink-800"
              >
                <div className="flex items-center gap-2">
                  {r.state === "staged" && <CheckCircle2 size={14} className="text-[#1F9D6B]" />}
                  {r.state === "blocked" && <ShieldAlert size={14} className="text-[#D2463C]" />}
                  {r.state === "dropped" && <Ban size={14} className="text-[#9A9AA3]" />}
                  <span className="font-medium">{r.filename}</span>
                  <span className="rounded bg-ink-100 px-1.5 py-0.5 text-[10px] uppercase dark:bg-ink-800">
                    {r.state}
                  </span>
                </div>
                <div className="text-ink-500">{r.message}</div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* History list */}
      <div className="rounded-xl border border-ink-200 bg-white p-4 dark:border-ink-800 dark:bg-ink-900">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <div className="text-sm font-semibold">接入记录（{filtered.length}）</div>
          <div className="flex gap-1.5 text-xs">
            {["all", "staged", "committed", "blocked", "rejected"].map((st) => (
              <button
                key={st}
                onClick={() => setFilter(st)}
                className={`rounded-md px-2.5 py-1 ${
                  filter === st
                    ? "bg-[#16161D] text-white"
                    : "bg-ink-100 text-ink-600 dark:bg-ink-800 dark:text-ink-300"
                }`}
              >
                {st}
              </button>
            ))}
          </div>
        </div>

        {filtered.length === 0 ? (
          <div className="py-8 text-center text-xs text-ink-400">暂无接入记录</div>
        ) : (
          <div className="divide-y divide-ink-100 dark:divide-ink-800">
            {filtered.map((item) => {
              const score = safeJsonParse<{ total?: number }>(item.score_json, {});
              return (
                <div key={item.id} className="flex flex-wrap items-center justify-between gap-2 py-2.5 text-xs">
                  <div className="flex items-center gap-2.5">
                    <FileText size={14} className="text-ink-400" />
                    <div>
                      <div className="font-medium text-ink-900 dark:text-ink-100">
                        #{item.id} · {item.original_name || "未命名"}
                      </div>
                      <div className="text-[11px] text-ink-400">
                        sha256:{item.sha256.slice(0, 10)} · {item.raw_bytes}B → {item.cleaned_bytes ?? 0}B
                        {typeof score.total === "number" ? ` · 评分 ${score.total}/100` : ""}
                      </div>
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    <span
                      className={`rounded-full px-2 py-0.5 text-[10px] font-semibold uppercase ${
                        item.state === "committed"
                          ? "bg-[#1F9D6B]/15 text-[#1F9D6B]"
                          : item.state === "blocked"
                          ? "bg-[#D2463C]/15 text-[#D2463C]"
                          : item.state === "staged"
                          ? "bg-[#3E8EE6]/15 text-[#3E8EE6]"
                          : "bg-ink-100 text-ink-500"
                      }`}
                    >
                      {item.state}
                    </span>
                    {item.state === "staged" && (
                      <Link
                        href="/review"
                        className="rounded border border-ink-200 px-2 py-0.5 text-[11px] hover:bg-ink-50 dark:border-ink-700"
                      >
                        去复核
                      </Link>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
