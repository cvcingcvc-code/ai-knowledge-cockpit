"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { ArrowLeft, Save, Loader2, Lock, Copy, GitBranch, Trash2, ExternalLink } from "lucide-react";
import clsx from "clsx";
import { ASSET_KINDS, assetKindLabel } from "@/lib/asset/constants";

interface Asset {
  id: number; title: string; kind: string; content_id: number | null; body: string;
  file_path: string | null; tags: string; version: number; parent_id: number | null;
  published_at: string | null; is_locked: number; created_at: string; updated_at: string;
}

export function AssetEditor({ asset, versions }: { asset: Asset; versions: Asset[] }) {
  const router = useRouter();
  const [form, setForm] = useState(asset);
  const [saving, setSaving] = useState(false);
  const [msg, setMsg] = useState("");
  const [error, setError] = useState("");
  const [newVersionBody, setNewVersionBody] = useState(asset.body);
  const [makingVersion, setMakingVersion] = useState(false);

  async function save() {
    setSaving(true);
    setMsg("");
    setError("");
    try {
      const res = await fetch("/api/assets", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: asset.id, title: form.title, body: form.body, tags: form.tags, kind: form.kind }),
      });
      const json = await res.json();
      if (!res.ok) {
        setError(json.error ?? "保存失败");
        return;
      }
      setMsg("已保存");
      router.refresh();
    } finally {
      setSaving(false);
    }
  }

  async function makeVersion() {
    setMakingVersion(true);
    try {
      const res = await fetch("/api/assets", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "new-version", id: asset.id, body: newVersionBody }),
      });
      const json = await res.json();
      if (res.ok) router.push(`/assets/${json.assetId}`);
    } finally {
      setMakingVersion(false);
    }
  }

  async function publish() {
    await fetch("/api/assets", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "publish", id: asset.id }),
    });
    router.refresh();
  }

  async function remove() {
    if (!confirm("删除该资产？")) return;
    const res = await fetch(`/api/assets?id=${asset.id}`, { method: "DELETE" });
    if (!res.ok) {
      const json = await res.json();
      alert(json.error ?? "删除失败");
      return;
    }
    router.push("/assets");
  }

  const locked = asset.is_locked === 1;

  return (
    <div>
      <div className="mb-4 flex flex-wrap items-center gap-2">
        <Link href="/assets" className="btn-ghost text-xs"><ArrowLeft size={14} /> 返回资产库</Link>
        <span className="chip">{assetKindLabel(asset.kind)}</span>
        {asset.version > 1 && <span className="chip">v{asset.version}</span>}
        {locked ? (
          <span className="chip-accent"><Lock size={10} /> 已发布 · 锁定</span>
        ) : (
          <span className="chip">未发布</span>
        )}
        {msg && <span className="text-[11px] text-accent-600">{msg}</span>}
        <div className="ml-auto flex items-center gap-2">
          {!locked && (
            <button className="btn-primary" onClick={save} disabled={saving}>
              {saving ? <Loader2 size={14} className="animate-spin" /> : <Save size={14} />} 保存
            </button>
          )}
          {!locked && (
            <button className="btn text-xs" onClick={publish}>
              <Lock size={13} /> 标记已发布
            </button>
          )}
          <button className="btn-ghost p-1.5 text-ink-400 hover:text-red-600" onClick={remove} title="删除">
            <Trash2 size={14} />
          </button>
        </div>
      </div>

      {error && (
        <div className="mb-3 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-800 dark:border-amber-900/60 dark:bg-amber-950/40 dark:text-amber-200">
          {error}
        </div>
      )}

      {locked && (
        <div className="mb-3 rounded-lg border border-accent-200 bg-accent-50 px-3 py-2 text-[11px] text-accent-800 dark:border-accent-800/60 dark:bg-accent-950/40 dark:text-accent-200">
          该资产已标记为已发布，正文不可被直接覆盖。如需修改，请在下方创建新版本——旧版本会完整保留。
        </div>
      )}

      <div className="grid gap-4 lg:grid-cols-[1fr_280px]">
        <div className="space-y-3">
          <div className="card-pad">
            <input
              className="w-full border-0 bg-transparent p-0 text-base font-semibold text-ink-900 focus:outline-none disabled:opacity-70 dark:text-ink-50"
              value={form.title}
              disabled={locked}
              onChange={(e) => setForm({ ...form, title: e.target.value })}
            />
            <div className="mt-2 flex flex-wrap items-center gap-2">
              <select
                className="input h-8 w-auto py-1 text-xs"
                value={form.kind}
                disabled={locked}
                onChange={(e) => setForm({ ...form, kind: e.target.value })}
              >
                {ASSET_KINDS.map((k) => (
                  <option key={k.key} value={k.key}>{k.label}</option>
                ))}
              </select>
              <input
                className="input h-8 flex-1 py-1 text-xs"
                placeholder="标签，逗号分隔"
                value={form.tags}
                disabled={locked}
                onChange={(e) => setForm({ ...form, tags: e.target.value })}
              />
            </div>
            {asset.published_at && (
              <p className="mt-1.5 text-[11px] text-ink-400">发布日期：{asset.published_at.slice(0, 16).replace("T", " ")}</p>
            )}
          </div>

          <div className="card-pad">
            <textarea
              className="textarea min-h-[380px] font-mono text-[12.5px] leading-6"
              value={form.body}
              disabled={locked}
              onChange={(e) => setForm({ ...form, body: e.target.value })}
            />
          </div>

          {locked && (
            <div className="card-pad">
              <h3 className="section-title">创建新版本</h3>
              <p className="mt-0.5 text-[11px] text-ink-400">基于当前内容修改，生成 v{asset.version + 1}，原版本保持不变。</p>
              <textarea
                className="textarea mt-2 min-h-[160px] font-mono text-[12px]"
                value={newVersionBody}
                onChange={(e) => setNewVersionBody(e.target.value)}
              />
              <button className="btn mt-2 text-xs" onClick={makeVersion} disabled={makingVersion}>
                {makingVersion ? <Loader2 size={12} className="animate-spin" /> : <GitBranch size={12} />} 创建 v{asset.version + 1}
              </button>
            </div>
          )}
        </div>

        <aside className="space-y-3">
          <div className="card-pad">
            <h3 className="section-title">版本历史（{versions.length}）</h3>
            <ul className="mt-2 space-y-1">
              {versions.map((v) => (
                <li key={v.id}>
                  <Link
                    href={`/assets/${v.id}`}
                    className={clsx(
                      "flex items-center gap-1.5 rounded px-1.5 py-1 text-[11.5px]",
                      v.id === asset.id ? "bg-accent-50 text-accent-800 dark:bg-accent-900/30 dark:text-accent-200" : "text-ink-600 hover:bg-ink-50 dark:text-ink-300 dark:hover:bg-ink-800/60"
                    )}
                  >
                    <span className="chip shrink-0">v{v.version}</span>
                    <span className="truncate">{v.title}</span>
                    {v.is_locked === 1 && <Lock size={9} className="ml-auto shrink-0 text-accent-600" />}
                  </Link>
                </li>
              ))}
            </ul>
          </div>

          {asset.content_id && (
            <div className="card-pad">
              <h3 className="section-title">来源草稿</h3>
              <Link href={`/studio/${asset.content_id}`} className="mt-1.5 inline-flex items-center gap-1 text-[11px] text-accent-600 hover:underline">
                打开草稿 <ExternalLink size={10} />
              </Link>
            </div>
          )}

          <div className="card-pad">
            <h3 className="section-title">资产信息</h3>
            <dl className="mt-2 space-y-1.5 text-[11px]">
              <div className="flex justify-between gap-2">
                <dt className="text-ink-400">创建</dt>
                <dd className="text-ink-600 dark:text-ink-300">{asset.created_at.slice(0, 10)}</dd>
              </div>
              <div className="flex justify-between gap-2">
                <dt className="text-ink-400">更新</dt>
                <dd className="text-ink-600 dark:text-ink-300">{asset.updated_at.slice(0, 10)}</dd>
              </div>
              <div className="flex justify-between gap-2">
                <dt className="text-ink-400">字符数</dt>
                <dd className="text-ink-600 dark:text-ink-300">{asset.body.length}</dd>
              </div>
            </dl>
          </div>

          <div className="card-pad">
            <h3 className="section-title">跨平台改编</h3>
            <p className="mt-1 text-[10.5px] leading-4 text-ink-400">
              复制正文到创作工作室，选择其他平台形态重新组织。同一核心观点可以做成短帖、长文和图文。
            </p>
            <Link href="/studio" className="btn mt-2 w-full text-[11px]">
              <Copy size={11} /> 去创作工作室
            </Link>
          </div>
        </aside>
      </div>
    </div>
  );
}
