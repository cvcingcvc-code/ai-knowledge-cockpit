"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { Plus, Search, X } from "lucide-react";
import clsx from "clsx";
import { DOMAINS, STATUS_LABELS, CONFIDENCE_LABELS } from "@/lib/knowledge/constants";

interface Node {
  id: number;
  slug: string;
  title: string;
  domain: string;
  level: number;
  one_liner: string;
  status: string;
  confidence: string;
}

export function KnowledgeClient({
  nodes,
  byDomain,
}: {
  nodes: Node[];
  byDomain: { domain: string; c: number }[];
}) {
  const router = useRouter();
  const [q, setQ] = useState("");
  const [domain, setDomain] = useState("all");
  const [status, setStatus] = useState("all");
  const [creating, setCreating] = useState(false);
  const [form, setForm] = useState({ title: "", domain: "engineering", level: 1, one_liner: "" });
  const [error, setError] = useState("");

  const domainCount = useMemo(() => new Map(byDomain.map((d) => [d.domain, d.c])), [byDomain]);

  const filtered = useMemo(() => {
    const term = q.trim().toLowerCase();
    return nodes.filter((n) => {
      if (domain !== "all" && n.domain !== domain) return false;
      if (status !== "all" && n.status !== status) return false;
      if (!term) return true;
      return (
        n.title.toLowerCase().includes(term) ||
        n.one_liner.toLowerCase().includes(term) ||
        n.slug.includes(term)
      );
    });
  }, [nodes, q, domain, status]);

  async function create() {
    setError("");
    if (!form.title.trim()) {
      setError("请填写知识点标题");
      return;
    }
    const res = await fetch("/api/knowledge", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(form),
    });
    const json = await res.json();
    if (!res.ok) {
      setError(json.error ?? "创建失败");
      return;
    }
    router.push(`/knowledge/${json.node.id}`);
  }

  return (
    <div>
      <div className="card-pad">
        <div className="flex flex-wrap items-center gap-2">
          <button className="btn-primary" onClick={() => setCreating((v) => !v)}>
            <Plus size={14} /> 新建知识点
          </button>
          <div className="relative ml-auto">
            <Search size={13} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-ink-400" />
            <input
              className="input h-8 w-48 py-1 pl-7 text-xs"
              placeholder="搜索标题 / 一句话解释"
              value={q}
              onChange={(e) => setQ(e.target.value)}
            />
          </div>
          <select className="input h-8 w-auto py-1 text-xs" value={status} onChange={(e) => setStatus(e.target.value)}>
            <option value="all">全部状态</option>
            {Object.entries(STATUS_LABELS).map(([k, v]) => (
              <option key={k} value={k}>
                {v}
              </option>
            ))}
          </select>
        </div>

        {creating && (
          <div className="mt-3 rounded-lg border border-ink-200 p-3 dark:border-ink-700">
            <div className="grid gap-2 sm:grid-cols-2">
              <div>
                <label className="label">标题</label>
                <input className="input h-8 py-1 text-xs" value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} placeholder="例如：什么是 KV Cache" />
              </div>
              <div>
                <label className="label">所属领域</label>
                <select className="input h-8 py-1 text-xs" value={form.domain} onChange={(e) => setForm({ ...form, domain: e.target.value })}>
                  {DOMAINS.map((d) => (
                    <option key={d.key} value={d.key}>
                      {d.label}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="label">难度（1 入门 / 2 进阶 / 3 深入）</label>
                <select className="input h-8 py-1 text-xs" value={form.level} onChange={(e) => setForm({ ...form, level: Number(e.target.value) })}>
                  <option value={1}>1 入门</option>
                  <option value={2}>2 进阶</option>
                  <option value={3}>3 深入</option>
                </select>
              </div>
              <div>
                <label className="label">一句话解释</label>
                <input className="input h-8 py-1 text-xs" value={form.one_liner} onChange={(e) => setForm({ ...form, one_liner: e.target.value })} placeholder="用一句话讲清它是什么" />
              </div>
            </div>
            {error && <p className="mt-1.5 text-[11px] text-red-600">{error}</p>}
            <div className="mt-2 flex gap-2">
              <button className="btn-primary h-8 py-1 text-xs" onClick={create}>
                创建并编辑
              </button>
              <button className="btn h-8 py-1 text-xs" onClick={() => setCreating(false)}>
                取消
              </button>
            </div>
          </div>
        )}
      </div>

      {/* domain filter */}
      <div className="mt-3 flex flex-wrap gap-1.5">
        <button
          className={clsx("rounded-md px-2 py-1 text-[11px]", domain === "all" ? "bg-accent-600 text-white" : "bg-ink-100 text-ink-600 dark:bg-ink-800 dark:text-ink-300")}
          onClick={() => setDomain("all")}
        >
          全部领域
        </button>
        {DOMAINS.map((d) => {
          const c = domainCount.get(d.key) ?? 0;
          return (
            <button
              key={d.key}
              className={clsx(
                "rounded-md px-2 py-1 text-[11px]",
                domain === d.key ? "bg-accent-600 text-white" : "bg-ink-100 text-ink-600 hover:bg-ink-200 dark:bg-ink-800 dark:text-ink-300",
                c === 0 && domain !== d.key && "opacity-55"
              )}
              onClick={() => setDomain(d.key)}
            >
              {d.label}
              <span className="ml-1 opacity-60">{c}</span>
            </button>
          );
        })}
      </div>

      <div className="mt-3 grid gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
        {filtered.map((n) => (
          <Link
            key={n.id}
            href={`/knowledge/${n.id}`}
            className="card group flex flex-col p-3.5 transition-colors hover:border-accent-300"
          >
            <div className="flex items-start justify-between gap-2">
              <h3 className="line-clamp-2 text-[13.5px] font-medium leading-5 text-ink-800 group-hover:text-accent-700 dark:text-ink-200">
                {n.title}
              </h3>
              <span className="chip shrink-0">L{n.level}</span>
            </div>
            <p className="mt-1.5 line-clamp-3 flex-1 text-[11.5px] leading-5 text-ink-500 dark:text-ink-400">
              {n.one_liner || "尚未填写一句话解释"}
            </p>
            <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
              <span className="chip">{DOMAINS.find((d) => d.key === n.domain)?.label ?? n.domain}</span>
              <span className="chip">{STATUS_LABELS[n.status]}</span>
              {n.confidence !== "verified" && (
                <span className="inline-flex items-center rounded-md bg-amber-50 px-2 py-0.5 text-[11px] font-medium text-amber-700 dark:bg-amber-950/40 dark:text-amber-300">
                  {CONFIDENCE_LABELS[n.confidence]}
                </span>
              )}
            </div>
          </Link>
        ))}
      </div>

      {filtered.length === 0 && (
        <div className="mt-3 rounded-xl border border-dashed border-ink-200 py-10 text-center dark:border-ink-700">
          <p className="text-sm text-ink-600 dark:text-ink-300">没有匹配的知识点</p>
          <button className="btn mt-3" onClick={() => { setQ(""); setDomain("all"); setStatus("all"); }}>
            <X size={13} /> 清空筛选
          </button>
        </div>
      )}
    </div>
  );
}
