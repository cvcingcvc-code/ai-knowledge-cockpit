"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import {
  RefreshCw,
  Star,
  ExternalLink,
  BookPlus,
  Search,
  Plus,
  Loader2,
  Trash2,
  CheckCircle2,
  AlertTriangle,
} from "lucide-react";
import clsx from "clsx";
import { ActionButton } from "@/components/ui/ai-status";

interface Item {
  id: number;
  title: string;
  url: string;
  summary: string | null;
  author: string | null;
  category: string;
  published_at: string | null;
  fetched_at: string;
  is_starred: number;
  is_read: number;
  converted_node_id: number | null;
  source_name: string | null;
}

interface Source {
  id: number;
  name: string;
  category: string;
  enabled: number;
}

export function FeedClient({
  items,
  sources,
  category,
  q,
  starred,
  categoryLabels,
}: {
  items: Item[];
  sources: Source[];
  category: string;
  q: string;
  starred: boolean;
  categoryLabels: Record<string, string>;
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [fetchReport, setFetchReport] = useState<
    | { inserted: number; failed: number; results: { sourceName: string; ok: boolean; inserted: number; error?: string }[] }
    | null
  >(null);
  const [busyId, setBusyId] = useState<number | null>(null);
  const [showAdd, setShowAdd] = useState(false);
  const [newName, setNewName] = useState("");
  const [newUrl, setNewUrl] = useState("");
  const [addError, setAddError] = useState("");
  const [searchTerm, setSearchTerm] = useState(q);

  const refresh = () => startTransition(() => router.refresh());

  async function fetchAll() {
    const res = await fetch("/api/feed/fetch", { method: "POST", headers: { "Content-Type": "application/json" }, body: "{}" });
    const json = await res.json();
    if (!res.ok) {
      setFetchReport({ inserted: 0, failed: 1, results: [{ sourceName: "请求失败", ok: false, inserted: 0, error: json.error }] });
      return;
    }
    setFetchReport(json);
    refresh();
  }

  async function seedSources() {
    await fetch("/api/feed/sources", { method: "PUT" });
    refresh();
  }

  async function toKnowledge(id: number) {
    setBusyId(id);
    try {
      const res = await fetch("/api/feed/to-knowledge", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ itemId: id }),
      });
      if (res.ok) refresh();
    } finally {
      setBusyId(null);
    }
  }

  async function toggleStar(item: Item) {
    await fetch("/api/feed/to-knowledge", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id: item.id, is_starred: !item.is_starred }),
    });
    refresh();
  }

  async function markRead(item: Item) {
    await fetch("/api/feed/to-knowledge", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id: item.id, is_read: true }),
    });
  }

  async function addSource() {
    setAddError("");
    if (!/^https?:\/\//i.test(newUrl.trim())) {
      setAddError("请输入以 http(s) 开头的 RSS 地址");
      return;
    }
    const res = await fetch("/api/feed/sources", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name: newName.trim() || newUrl.trim(), url: newUrl.trim() }),
    });
    const json = await res.json();
    if (!res.ok) {
      setAddError(json.error ?? "添加失败");
      return;
    }
    setNewName("");
    setNewUrl("");
    setShowAdd(false);
    refresh();
  }

  async function deleteSource(id: number) {
    await fetch(`/api/feed/sources?id=${id}`, { method: "DELETE" });
    refresh();
  }

  const categories = ["all", ...Object.keys(categoryLabels)];

  return (
    <div className="card-pad">
      {/* toolbar */}
      <div className="flex flex-wrap items-center gap-2">
        <ActionButton onRun={fetchAll} pendingLabel="抓取中…">
          <RefreshCw size={14} /> 抓取全部订阅源
        </ActionButton>
        <button className="btn" onClick={seedSources}>
          <Plus size={14} /> 载入默认公开源
        </button>
        <button className="btn" onClick={() => setShowAdd((v) => !v)}>
          <Plus size={14} /> 添加自定义源
        </button>

        <form
          className="ml-auto flex items-center gap-1.5"
          onSubmit={(e) => {
            e.preventDefault();
            router.push(`/feed?${new URLSearchParams({ ...(category !== "all" ? { category } : {}), ...(searchTerm ? { q: searchTerm } : {}) }).toString()}`);
          }}
        >
          <div className="relative">
            <Search size={13} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-ink-400" />
            <input
              className="input h-8 w-40 py-1 pl-7 text-xs"
              placeholder="搜索标题/摘要"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
            />
          </div>
          <button type="submit" className="btn h-8 py-1 text-xs">
            搜索
          </button>
        </form>
      </div>

      {showAdd && (
        <div className="mt-3 rounded-lg border border-ink-200 p-3 dark:border-ink-700">
          <p className="text-xs font-medium text-ink-700 dark:text-ink-200">添加 RSS / Atom 订阅源</p>
          <div className="mt-2 grid gap-2 sm:grid-cols-[1fr_2fr_auto]">
            <input className="input h-8 py-1 text-xs" placeholder="名称（可留空）" value={newName} onChange={(e) => setNewName(e.target.value)} />
            <input className="input h-8 py-1 text-xs" placeholder="https://example.com/feed.xml" value={newUrl} onChange={(e) => setNewUrl(e.target.value)} />
            <button className="btn-primary h-8 py-1 text-xs" onClick={addSource}>
              添加
            </button>
          </div>
          {addError && <p className="mt-1.5 text-[11px] text-red-600">{addError}</p>}
        </div>
      )}

      {fetchReport && (
        <div className="mt-3 rounded-lg border border-ink-200 bg-ink-50/60 p-2.5 text-[11px] dark:border-ink-700 dark:bg-ink-800/40">
          <div className="flex items-center gap-2 font-medium text-ink-700 dark:text-ink-200">
            {fetchReport.failed === 0 ? (
              <CheckCircle2 size={13} className="text-accent-600" />
            ) : (
              <AlertTriangle size={13} className="text-amber-600" />
            )}
            抓取完成：新增 {fetchReport.inserted} 条，失败 {fetchReport.failed} 个源
          </div>
          {fetchReport.results.filter((r) => !r.ok).length > 0 && (
            <ul className="mt-1.5 space-y-0.5 text-ink-500 dark:text-ink-400">
              {fetchReport.results
                .filter((r) => !r.ok)
                .slice(0, 6)
                .map((r, i) => (
                  <li key={i}>
                    · {r.sourceName}：{r.error}
                  </li>
                ))}
            </ul>
          )}
        </div>
      )}

      {/* category filter */}
      <div className="mt-3 flex flex-wrap gap-1.5">
        {categories.map((c) => (
          <Link
            key={c}
            href={`/feed?${new URLSearchParams({ ...(c !== "all" ? { category: c } : {}), ...(q ? { q } : {}), ...(starred ? { starred: "1" } : {}) }).toString()}`}
            className={clsx(
              "rounded-md px-2 py-1 text-[11px] transition-colors",
              category === c
                ? "bg-accent-600 text-white"
                : "bg-ink-100 text-ink-600 hover:bg-ink-200 dark:bg-ink-800 dark:text-ink-300"
            )}
          >
            {c === "all" ? "全部" : (categoryLabels[c] ?? c)}
          </Link>
        ))}
        <Link
          href={`/feed?${new URLSearchParams({ ...(category !== "all" ? { category } : {}), ...(starred ? {} : { starred: "1" }) }).toString()}`}
          className={clsx(
            "ml-1 inline-flex items-center gap-1 rounded-md px-2 py-1 text-[11px]",
            starred ? "bg-amber-500 text-white" : "bg-ink-100 text-ink-600 dark:bg-ink-800 dark:text-ink-300"
          )}
        >
          <Star size={11} /> 收藏
        </Link>
      </div>

      {/* item list */}
      <div className="mt-3">
        {items.length === 0 ? (
          <div className="py-10 text-center">
            <p className="text-sm text-ink-600 dark:text-ink-300">
              {q || starred || category !== "all" ? "当前筛选条件下没有条目" : "还没有情报条目"}
            </p>
            <p className="mx-auto mt-1.5 max-w-md text-xs leading-5 text-ink-400">
              点「载入默认公开源」后，再点「抓取全部订阅源」。抓取是真实网络请求，需要能访问对应站点（必要时开启代理）。
            </p>
          </div>
        ) : (
          <ul className="divide-y divide-ink-100 dark:divide-ink-800">
            {items.map((item) => (
              <li key={item.id} className={clsx("py-3 first:pt-0", item.is_read && "opacity-60")}>
                <div className="flex items-start gap-2.5">
                  <div className="min-w-0 flex-1">
                    <a
                      href={item.url}
                      target="_blank"
                      rel="noreferrer"
                      onClick={() => markRead(item)}
                      className="group flex items-start gap-1.5"
                    >
                      <span className="line-clamp-2 text-[13.5px] font-medium leading-5 text-ink-800 group-hover:text-accent-700 dark:text-ink-200 dark:group-hover:text-accent-300">
                        {item.title}
                      </span>
                      <ExternalLink size={12} className="mt-1 shrink-0 text-ink-300" />
                    </a>
                    {item.summary && (
                      <p className="mt-1 line-clamp-2 text-xs leading-5 text-ink-500 dark:text-ink-400">
                        {item.summary}
                      </p>
                    )}
                    <div className="mt-1.5 flex flex-wrap items-center gap-1.5 text-[11px] text-ink-400">
                      <span className="chip">{item.source_name ?? "未知来源"}</span>
                      <span className="chip">{categoryLabels[item.category] ?? item.category}</span>
                      <span>发布 {item.published_at ? item.published_at.slice(0, 10) : "未知"}</span>
                      <span>采集 {item.fetched_at.slice(0, 10)}</span>
                      {item.converted_node_id && (
                        <Link href={`/knowledge/${item.converted_node_id}`} className="chip-accent">
                          已入知识库
                        </Link>
                      )}
                    </div>
                  </div>
                  <div className="flex shrink-0 items-center gap-0.5">
                    <button
                      className={clsx("btn-ghost p-1.5", item.is_starred && "text-amber-500")}
                      onClick={() => toggleStar(item)}
                      title="收藏"
                    >
                      <Star size={14} fill={item.is_starred ? "currentColor" : "none"} />
                    </button>
                    <button
                      className="btn-ghost p-1.5"
                      onClick={() => toKnowledge(item.id)}
                      disabled={busyId === item.id || !!item.converted_node_id}
                      title="一键转入知识库（保留原始链接，标记为未核验）"
                    >
                      {busyId === item.id ? <Loader2 size={14} className="animate-spin" /> : <BookPlus size={14} />}
                    </button>
                  </div>
                </div>
              </li>
            ))}
          </ul>
        )}
      </div>

      {pending && <p className="mt-2 text-[11px] text-ink-400">正在刷新…</p>}

      {/* source management */}
      {sources.length > 0 && (
        <details className="mt-4 border-t border-ink-100 pt-3 dark:border-ink-800">
          <summary className="cursor-pointer text-xs font-medium text-ink-600 dark:text-ink-300">
            管理订阅源（{sources.length}）
          </summary>
          <ul className="mt-2 space-y-1">
            {sources.map((s) => (
              <li key={s.id} className="flex items-center gap-2 rounded px-1 py-1 text-[11px] hover:bg-ink-50 dark:hover:bg-ink-800/60">
                <span className={clsx("h-1.5 w-1.5 rounded-full", s.enabled ? "bg-accent-500" : "bg-ink-300")} />
                <span className="min-w-0 flex-1 truncate text-ink-600 dark:text-ink-300">{s.name}</span>
                <span className="chip">{categoryLabels[s.category] ?? s.category}</span>
                <button className="btn-ghost p-1 text-ink-400 hover:text-red-600" onClick={() => deleteSource(s.id)} title="删除">
                  <Trash2 size={12} />
                </button>
              </li>
            ))}
          </ul>
        </details>
      )}
    </div>
  );
}
