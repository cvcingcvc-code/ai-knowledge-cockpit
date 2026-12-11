"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { Plus, Search, Loader2, ArrowRight, Info } from "lucide-react";
import clsx from "clsx";
import { TOPIC_STATUS } from "@/lib/topic/constants";

interface Topic {
  id: number;
  title: string;
  thesis: string;
  angle: string;
  status: string;
  score_duplication: number;
  updated_at: string;
  __score: number;
  __hasNote: boolean;
}

export function TopicsClient({
  topics,
  knowledgeNodeId,
}: {
  topics: Topic[];
  knowledgeNodeId?: number;
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [q, setQ] = useState("");
  const [status, setStatus] = useState("all");
  const [creating, setCreating] = useState(!!knowledgeNodeId);
  const [title, setTitle] = useState("");
  const [thesis, setThesis] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  const filtered = topics.filter((t) => {
    if (status !== "all" && t.status !== status) return false;
    const term = q.trim().toLowerCase();
    if (!term) return true;
    return t.title.toLowerCase().includes(term) || t.thesis.toLowerCase().includes(term);
  });

  async function create() {
    if (!title.trim()) {
      setError("请填写选题标题");
      return;
    }
    setSaving(true);
    setError("");
    try {
      const res = await fetch("/api/topics", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ title, thesis }),
      });
      const json = await res.json();
      if (!res.ok) {
        setError(json.error ?? "创建失败");
        return;
      }
      if (knowledgeNodeId) {
        await fetch("/api/topics", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ action: "link-knowledge", topicId: json.topic.id, nodeId: knowledgeNodeId }),
        });
      }
      router.push(`/topics/${json.topic.id}`);
    } finally {
      setSaving(false);
    }
  }

  return (
    <div>
      <div className="card-pad">
        <div className="flex flex-wrap items-center gap-2">
          <button className="btn-primary" onClick={() => setCreating((v) => !v)}>
            <Plus size={14} /> 新建选题
          </button>
          <div className="relative ml-auto">
            <Search size={13} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-ink-400" />
            <input className="input h-8 w-44 py-1 pl-7 text-xs" placeholder="搜索选题" value={q} onChange={(e) => setQ(e.target.value)} />
          </div>
          <select className="input h-8 w-auto py-1 text-xs" value={status} onChange={(e) => setStatus(e.target.value)}>
            <option value="all">全部状态</option>
            {Object.entries(TOPIC_STATUS).map(([k, v]) => (
              <option key={k} value={k}>{v}</option>
            ))}
          </select>
        </div>

        {creating && (
          <div className="mt-3 rounded-lg border border-ink-200 p-3 dark:border-ink-700">
            {knowledgeNodeId && (
              <p className="mb-2 text-[11px] text-accent-700 dark:text-accent-300">
                将从知识点 #{knowledgeNodeId} 创建一个选题，创建后自动建立关联。
              </p>
            )}
            <div className="grid gap-2 sm:grid-cols-2">
              <div>
                <label className="label">选题标题</label>
                <input className="input h-8 py-1 text-xs" value={title} onChange={(e) => setTitle(e.target.value)} placeholder="例如：为什么你的 RAG 检索不准" />
              </div>
              <div>
                <label className="label">核心观点（可稍后填写）</label>
                <input className="input h-8 py-1 text-xs" value={thesis} onChange={(e) => setThesis(e.target.value)} placeholder="一句话说清你想让读者记住什么" />
              </div>
            </div>
            {error && <p className="mt-1.5 text-[11px] text-red-600">{error}</p>}
            <div className="mt-2 flex gap-2">
              <button className="btn-primary h-8 py-1 text-xs" onClick={create} disabled={saving}>
                {saving ? <Loader2 size={12} className="animate-spin" /> : null} 创建
              </button>
              <button className="btn h-8 py-1 text-xs" onClick={() => setCreating(false)}>取消</button>
            </div>
          </div>
        )}
      </div>

      <div className="mt-3 overflow-x-auto">
        <table className="w-full min-w-[720px] text-left text-xs">
          <thead className="text-ink-400">
            <tr className="border-b border-ink-100 dark:border-ink-800">
              <th className="py-2 pr-3 font-medium">选题</th>
              <th className="w-[86px] py-2 pr-3 font-medium">状态</th>
              <th className="w-[92px] py-2 pr-3 font-medium">参考分</th>
              <th className="w-[80px] py-2 pr-3 font-medium">重复风险</th>
              <th className="w-[110px] py-2 pr-3 font-medium">最后更新</th>
            </tr>
          </thead>
          <tbody>
            {filtered.map((t) => (
              <tr key={t.id} className="border-b border-ink-50 align-top last:border-0 hover:bg-ink-50/60 dark:border-ink-800/60 dark:hover:bg-ink-800/30">
                <td className="py-2.5 pr-3">
                  <Link href={`/topics/${t.id}`} className="group block">
                    <p className="text-[13px] font-medium text-ink-800 group-hover:text-accent-700 dark:text-ink-200">{t.title}</p>
                    <p className="mt-0.5 line-clamp-1 text-[11px] text-ink-400">{t.thesis || t.angle || "尚未填写核心观点"}</p>
                  </Link>
                </td>
                <td className="py-2.5 pr-3">
                  <span className="chip">{TOPIC_STATUS[t.status]}</span>
                </td>
                <td className="py-2.5 pr-3">
                  <div className="flex items-center gap-1.5">
                    <div className="h-1.5 w-10 overflow-hidden rounded-full bg-ink-100 dark:bg-ink-800">
                      <div className="h-full rounded-full bg-accent-500" style={{ width: `${t.__score}%` }} />
                    </div>
                    <span className="tabular-nums text-ink-600 dark:text-ink-300">{t.__score}</span>
                    {!t.__hasNote && (
                      <span title="尚未填写评分依据">
                        <Info size={11} className="text-amber-500" />
                      </span>
                    )}
                  </div>
                </td>
                <td className="py-2.5 pr-3">
                  <span className={clsx("tabular-nums", t.score_duplication >= 3 ? "text-amber-600" : "text-ink-500")}>
                    {t.score_duplication}/5
                  </span>
                </td>
                <td className="py-2.5 pr-3 text-ink-400">{t.updated_at.slice(0, 10)}</td>
              </tr>
            ))}
            {filtered.length === 0 && (
              <tr>
                <td colSpan={5} className="py-10 text-center">
                  <p className="text-sm text-ink-600 dark:text-ink-300">还没有选题</p>
                  <p className="mx-auto mt-1.5 max-w-md text-xs leading-5 text-ink-400">
                    最常见的做法：从「灵感收集箱」里挑一条，点「转为选题」。一条灵感也可以拆成多个选题。
                  </p>
                  <Link href="/inspiration" className="btn mt-3 text-xs">
                    去灵感箱 <ArrowRight size={12} />
                  </Link>
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
      {pending && <p className="mt-2 text-[11px] text-ink-400">刷新中…</p>}
    </div>
  );
}
