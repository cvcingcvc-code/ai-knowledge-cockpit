"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Search, Loader2, X } from "lucide-react";

interface Hit {
  kind: "knowledge" | "feed" | "inspiration" | "content" | "asset";
  id: number;
  title: string;
  snippet: string;
}

const KIND_LABEL: Record<Hit["kind"], string> = {
  knowledge: "知识",
  feed: "情报",
  inspiration: "灵感",
  content: "草稿",
  asset: "资产",
};

const KIND_HREF: Record<Hit["kind"], (id: number) => string> = {
  knowledge: (id) => `/knowledge/${id}`,
  feed: () => `/feed`,
  inspiration: () => `/inspiration`,
  content: (id) => `/studio/${id}`,
  asset: (id) => `/assets/${id}`,
};

export function GlobalSearch({ open, onClose }: { open: boolean; onClose: () => void }) {
  const [q, setQ] = useState("");
  const [hits, setHits] = useState<Hit[]>([]);
  const [loading, setLoading] = useState(false);
  const [searched, setSearched] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const router = useRouter();

  useEffect(() => {
    if (open) {
      const t = setTimeout(() => inputRef.current?.focus(), 30);
      return () => clearTimeout(t);
    }
    setQ("");
    setHits([]);
    setSearched(false);
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  useEffect(() => {
    if (!open) return;
    const term = q.trim();
    if (term.length < 1) {
      setHits([]);
      setSearched(false);
      return;
    }
    let cancelled = false;
    setLoading(true);
    const timer = setTimeout(async () => {
      try {
        const res = await fetch(`/api/search?q=${encodeURIComponent(term)}`);
        const json = await res.json();
        if (!cancelled) {
          setHits(json.hits ?? []);
          setSearched(true);
        }
      } catch {
        if (!cancelled) setHits([]);
      } finally {
        if (!cancelled) setLoading(false);
      }
    }, 220);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [q, open]);

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center p-4 pt-[12vh]">
      <div className="absolute inset-0 bg-ink-950/40 backdrop-blur-sm" onClick={onClose} />
      <div className="relative w-full max-w-xl overflow-hidden rounded-xl border border-ink-200 bg-white shadow-2xl dark:border-ink-700 dark:bg-ink-900">
        <div className="flex items-center gap-2 border-b border-ink-100 px-3 py-2.5 dark:border-ink-800">
          <Search size={16} className="text-ink-400" />
          <input
            ref={inputRef}
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="搜索知识、情报、灵感、草稿、资产…"
            className="flex-1 bg-transparent text-sm text-ink-900 placeholder:text-ink-400 focus:outline-none dark:text-ink-100"
          />
          {loading && <Loader2 size={15} className="animate-spin text-ink-400" />}
          <button className="btn-ghost p-1" onClick={onClose} aria-label="关闭">
            <X size={16} />
          </button>
        </div>
        <div className="max-h-[52vh] overflow-y-auto p-1.5">
          {hits.length === 0 && searched && !loading && (
            <p className="px-3 py-6 text-center text-sm text-ink-400">没有匹配的结果</p>
          )}
          {hits.length === 0 && !searched && (
            <p className="px-3 py-6 text-center text-xs text-ink-400">
              全文检索基于 SQLite FTS5，支持中英文关键词
            </p>
          )}
          {hits.map((h) => (
            <button
              key={`${h.kind}-${h.id}`}
              onClick={() => {
                router.push(KIND_HREF[h.kind](h.id));
                onClose();
              }}
              className="block w-full rounded-lg px-2.5 py-2 text-left hover:bg-ink-50 dark:hover:bg-ink-800"
            >
              <div className="flex items-center gap-2">
                <span className="chip-accent shrink-0">{KIND_LABEL[h.kind]}</span>
                <span className="truncate text-sm font-medium text-ink-900 dark:text-ink-100">{h.title}</span>
              </div>
              {h.snippet && (
                <p className="mt-0.5 line-clamp-2 text-xs leading-5 text-ink-500 dark:text-ink-400"
                   dangerouslySetInnerHTML={{ __html: h.snippet }} />
              )}
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}
