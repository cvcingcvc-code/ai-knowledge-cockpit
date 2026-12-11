"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { Plus, Loader2, Trash2 } from "lucide-react";
import clsx from "clsx";
import { PLATFORMS, STAGES, platformLabel, stageLabel } from "@/lib/content/constants";

interface ContentRow {
  id: number;
  title: string;
  platform: string;
  stage: string;
  updated_at: string;
  word_count: number;
  fact_checked: number;
  topic_title: string | null;
  topic_id: number | null;
}

interface TopicLite { id: number; title: string; status: string }

export function StudioClient({
  contents,
  topics,
  presetTopicId,
}: {
  contents: ContentRow[];
  topics: TopicLite[];
  presetTopicId?: number;
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [creating, setCreating] = useState(false);
  const [form, setForm] = useState({
    title: "",
    platform: "x_post",
    topic_id: presetTopicId ? String(presetTopicId) : "",
  });
  const [saving, setSaving] = useState(false);
  const [stage, setStage] = useState("all");

  const filtered = stage === "all" ? contents : contents.filter((c) => c.stage === stage);

  async function create() {
    if (!form.title.trim()) return;
    setSaving(true);
    try {
      const res = await fetch("/api/contents", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title: form.title,
          platform: form.platform,
          topic_id: form.topic_id ? Number(form.topic_id) : null,
          stage: "draft",
        }),
      });
      const json = await res.json();
      if (res.ok) router.push(`/studio/${json.content.id}`);
    } finally {
      setSaving(false);
    }
  }

  async function remove(id: number) {
    if (!confirm("删除这份草稿？")) return;
    await fetch(`/api/contents?id=${id}`, { method: "DELETE" });
    startTransition(() => router.refresh());
  }

  return (
    <div>
      <div className="card-pad">
        <div className="flex flex-wrap items-center gap-1.5">
          <button className="btn-primary" onClick={() => setCreating((v) => !v)}>
            <Plus size={14} /> 新建草稿
          </button>
          <div className="ml-auto flex flex-wrap gap-1">
            <button
              className={clsx("rounded-md px-2 py-1 text-[11px]", stage === "all" ? "bg-accent-600 text-white" : "bg-ink-100 text-ink-600 dark:bg-ink-800 dark:text-ink-300")}
              onClick={() => setStage("all")}
            >
              全部
            </button>
            {STAGES.map((s) => (
              <button
                key={s.key}
                className={clsx("rounded-md px-2 py-1 text-[11px]", stage === s.key ? "bg-accent-600 text-white" : "bg-ink-100 text-ink-600 dark:bg-ink-800 dark:text-ink-300")}
                onClick={() => setStage(s.key)}
              >
                {s.label}
              </button>
            ))}
          </div>
        </div>

        {creating && (
          <div className="mt-3 rounded-lg border border-ink-200 p-3 dark:border-ink-700">
            <div className="grid gap-2 sm:grid-cols-3">
              <div>
                <label className="label">标题</label>
                <input className="input h-8 py-1 text-xs" value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} placeholder="草稿标题" />
              </div>
              <div>
                <label className="label">平台形态</label>
                <select className="input h-8 py-1 text-xs" value={form.platform} onChange={(e) => setForm({ ...form, platform: e.target.value })}>
                  {PLATFORMS.map((p) => (
                    <option key={p.key} value={p.key}>{p.label}</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="label">关联选题</label>
                <select className="input h-8 py-1 text-xs" value={form.topic_id} onChange={(e) => setForm({ ...form, topic_id: e.target.value })}>
                  <option value="">不关联</option>
                  {topics.map((t) => (
                    <option key={t.id} value={t.id}>{t.title}</option>
                  ))}
                </select>
              </div>
            </div>
            <button className="btn-primary mt-2 h-8 py-1 text-xs" onClick={create} disabled={saving || !form.title.trim()}>
              {saving && <Loader2 size={12} className="animate-spin" />} 创建并编辑
            </button>
          </div>
        )}
      </div>

      <div className="mt-3 grid gap-2.5 sm:grid-cols-2">
        {filtered.map((c) => (
          <div key={c.id} className="card group p-3.5">
            <div className="flex items-start justify-between gap-2">
              <Link href={`/studio/${c.id}`} className="min-w-0 flex-1">
                <p className="line-clamp-2 text-[13.5px] font-medium leading-5 text-ink-800 group-hover:text-accent-700 dark:text-ink-200">
                  {c.title || "未命名草稿"}
                </p>
                <p className="mt-1 text-[11px] text-ink-400">
                  {c.topic_title ? `选题：${c.topic_title}` : "未关联选题"}
                </p>
              </Link>
              <button className="btn-ghost shrink-0 p-1 text-ink-300 hover:text-red-600" onClick={() => remove(c.id)}>
                <Trash2 size={12} />
              </button>
            </div>
            <div className="mt-2 flex flex-wrap items-center gap-1.5">
              <span className="chip">{platformLabel(c.platform)}</span>
              <span className="chip">{stageLabel(c.stage)}</span>
              {c.fact_checked === 1 && <span className="chip-accent">已核验</span>}
              <span className="ml-auto text-[10px] text-ink-400">{c.word_count} 字 · {c.updated_at.slice(5, 10)}</span>
            </div>
          </div>
        ))}
        {filtered.length === 0 && (
          <div className="col-span-full rounded-xl border border-dashed border-ink-200 py-12 text-center dark:border-ink-700">
            <p className="text-sm text-ink-600 dark:text-ink-300">没有草稿</p>
            <p className="mt-1.5 text-xs text-ink-400">先从选题页生成初稿，或在这里手动新建。</p>
            <Link href="/topics" className="btn mt-3 text-xs">去选题研究</Link>
          </div>
        )}
      </div>
      {pending && <p className="mt-2 text-[11px] text-ink-400">刷新中…</p>}
    </div>
  );
}
