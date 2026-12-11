"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { Search, Lock, Unlock, Plus, Loader2, Trash2 } from "lucide-react";
import clsx from "clsx";
import { ASSET_KINDS, assetKindLabel } from "@/lib/asset/constants";

interface Asset {
  id: number;
  title: string;
  kind: string;
  version: number;
  tags: string;
  is_locked: number;
  published_at: string | null;
  updated_at: string;
  body: string;
}

export function AssetsClient({
  assets,
  initialQ,
  initialKind,
}: {
  assets: Asset[];
  initialQ: string;
  initialKind: string;
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [q, setQ] = useState(initialQ);
  const [kind, setKind] = useState(initialKind);
  const [creating, setCreating] = useState(false);
  const [form, setForm] = useState({ title: "", kind: "post", tags: "", body: "" });
  const [saving, setSaving] = useState(false);

  const filtered = assets.filter((a) => {
    if (kind !== "all" && a.kind !== kind) return false;
    const term = q.trim().toLowerCase();
    if (!term) return true;
    return a.title.toLowerCase().includes(term) || a.body.toLowerCase().includes(term) || a.tags.toLowerCase().includes(term);
  });

  async function create() {
    if (!form.title.trim()) return;
    setSaving(true);
    try {
      const res = await fetch("/api/assets", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(form),
      });
      const json = await res.json();
      if (res.ok) router.push(`/assets/${json.asset.id}`);
    } finally {
      setSaving(false);
    }
  }

  async function publish(id: number) {
    await fetch("/api/assets", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "publish", id }),
    });
    startTransition(() => router.refresh());
  }

  async function remove(id: number) {
    if (!confirm("删除这个资产？已发布资产无法删除。")) return;
    const res = await fetch(`/api/assets?id=${id}`, { method: "DELETE" });
    if (!res.ok) {
      const json = await res.json();
      alert(json.error ?? "删除失败");
    }
    startTransition(() => router.refresh());
  }

  return (
    <div>
      <div className="card-pad">
        <div className="flex flex-wrap items-center gap-2">
          <button className="btn-primary" onClick={() => setCreating((v) => !v)}>
            <Plus size={14} /> 新建资产
          </button>
          <div className="relative ml-auto">
            <Search size={13} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-ink-400" />
            <input className="input h-8 w-48 py-1 pl-7 text-xs" placeholder="全文搜索标题/正文/标签" value={q} onChange={(e) => setQ(e.target.value)} />
          </div>
          <select className="input h-8 w-auto py-1 text-xs" value={kind} onChange={(e) => setKind(e.target.value)}>
            <option value="all">全部类型</option>
            {ASSET_KINDS.map((k) => (
              <option key={k.key} value={k.key}>{k.label}</option>
            ))}
          </select>
        </div>

        {creating && (
          <div className="mt-3 rounded-lg border border-ink-200 p-3 dark:border-ink-700">
            <div className="grid gap-2 sm:grid-cols-3">
              <div>
                <label className="label">标题</label>
                <input className="input h-8 py-1 text-xs" value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} />
              </div>
              <div>
                <label className="label">类型</label>
                <select className="input h-8 py-1 text-xs" value={form.kind} onChange={(e) => setForm({ ...form, kind: e.target.value })}>
                  {ASSET_KINDS.map((k) => (
                    <option key={k.key} value={k.key}>{k.label}</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="label">标签</label>
                <input className="input h-8 py-1 text-xs" value={form.tags} onChange={(e) => setForm({ ...form, tags: e.target.value })} placeholder="RAG, 入门" />
              </div>
            </div>
            <textarea className="textarea mt-2 text-xs" rows={4} value={form.body} onChange={(e) => setForm({ ...form, body: e.target.value })} placeholder="资产内容" />
            <button className="btn-primary mt-2 h-8 py-1 text-xs" onClick={create} disabled={saving || !form.title.trim()}>
              {saving && <Loader2 size={12} className="animate-spin" />} 创建
            </button>
          </div>
        )}
      </div>

      <div className="mt-3 grid gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
        {filtered.map((a) => (
          <div key={a.id} className="card group p-3.5">
            <div className="flex items-start justify-between gap-2">
              <Link href={`/assets/${a.id}`} className="min-w-0 flex-1">
                <p className="line-clamp-2 text-[13px] font-medium leading-5 text-ink-800 group-hover:text-accent-700 dark:text-ink-200">
                  {a.title}
                </p>
              </Link>
              {a.is_locked === 1 ? (
                <span title="已发布，锁定保护"><Lock size={13} className="shrink-0 text-accent-600" /></span>
              ) : (
                <span title="未发布，可编辑"><Unlock size={13} className="shrink-0 text-ink-300" /></span>
              )}
            </div>
            <p className="mt-1.5 line-clamp-2 text-[11px] leading-4 text-ink-400">{a.body.slice(0, 90)}</p>
            <div className="mt-2 flex flex-wrap items-center gap-1.5">
              <span className="chip">{assetKindLabel(a.kind)}</span>
              {a.version > 1 && <span className="chip">v{a.version}</span>}
              {a.tags.split(/[,，]/).filter(Boolean).slice(0, 2).map((t, i) => (
                <span key={i} className="chip">#{t.trim()}</span>
              ))}
            </div>
            <div className="mt-2 flex items-center gap-1 border-t border-ink-100 pt-2 dark:border-ink-800">
              {a.is_locked === 0 ? (
                <button className="btn-ghost h-6 py-0 text-[10.5px]" onClick={() => publish(a.id)}>
                  <Lock size={10} /> 标记已发布
                </button>
              ) : (
                <span className="text-[10px] text-ink-400">发布于 {a.published_at?.slice(0, 10)}</span>
              )}
              <button className="btn-ghost ml-auto h-6 py-0 text-[10.5px] text-ink-300 hover:text-red-600" onClick={() => remove(a.id)}>
                <Trash2 size={10} />
              </button>
            </div>
          </div>
        ))}
        {filtered.length === 0 && (
          <div className="col-span-full rounded-xl border border-dashed border-ink-200 py-12 text-center dark:border-ink-700">
            <p className="text-sm text-ink-600 dark:text-ink-300">资产库是空的</p>
            <p className="mt-1.5 text-xs text-ink-400">在创作工作室里点「保存到原创资产库」，或在这里手动新建。</p>
          </div>
        )}
      </div>
      {pending && <p className="mt-2 text-[11px] text-ink-400">刷新中…</p>}
    </div>
  );
}
