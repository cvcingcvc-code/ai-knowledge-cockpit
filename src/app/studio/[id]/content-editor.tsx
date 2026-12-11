"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import {
  ArrowLeft, Save, Loader2, ShieldAlert, ShieldCheck, Archive, Sparkles, Copy, Check, Palette,
} from "lucide-react";
import clsx from "clsx";
import { PLATFORMS, STAGES, platformLabel, stageLabel } from "@/lib/content/constants";
import { AiStatus, type AiNotice } from "@/components/ui/ai-status";

interface Content {
  id: number; topic_id: number | null; title: string; platform: string; stage: string;
  hook: string; body: string; meta_json: string; word_count: number;
  fact_checked: number; updated_at: string;
}

interface Topic { id: number; title: string; thesis: string; angle: string; status: string }

export function ContentEditor({ content, topic }: { content: Content; topic: Topic | null }) {
  const router = useRouter();
  const [form, setForm] = useState({ ...content, platform: content.platform, stage: content.stage });
  const [saving, setSaving] = useState(false);
  const [msg, setMsg] = useState("");
  const [notice, setNotice] = useState<AiNotice | null>(null);
  const [archiving, setArchiving] = useState(false);
  const [copied, setCopied] = useState(false);

  const platformHint = PLATFORMS.find((p) => p.key === form.platform)?.hint ?? "";

  async function save(extra: Record<string, unknown> = {}) {
    setSaving(true);
    setMsg("");
    try {
      const res = await fetch("/api/contents", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...form, id: content.id, ...extra }),
      });
      const json = await res.json();
      setMsg(res.ok ? "已保存" : (json.error ?? "保存失败"));
      if (res.ok) router.refresh();
    } finally {
      setSaving(false);
    }
  }

  async function toggleFactChecked() {
    const next = form.fact_checked === 1 ? 0 : 1;
    setForm((f) => ({ ...f, fact_checked: next }));
    await save({ fact_checked: next, stage: next ? "review" : "draft" });
  }

  async function archiveToAssets() {
    setArchiving(true);
    setNotice(null);
    try {
      const res = await fetch("/api/contents", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "to-asset", id: content.id }),
      });
      const json = await res.json();
      if (res.ok) {
        router.push(`/assets/${json.assetId}`);
        return;
      }
      setNotice({ ok: false, real: false, reason: json.error });
    } finally {
      setArchiving(false);
    }
  }

  async function copyAll() {
    await navigator.clipboard.writeText(`${form.hook ? form.hook + "\n\n" : ""}${form.body}`);
    setCopied(true);
    setTimeout(() => setCopied(false), 1600);
  }

  return (
    <div>
      <div className="mb-4 flex flex-wrap items-center gap-2">
        <Link href="/studio" className="btn-ghost text-xs"><ArrowLeft size={14} /> 返回工作室</Link>
        {topic && (
          <Link href={`/topics/${topic.id}`} className="chip-accent">选题：{topic.title}</Link>
        )}
        <span className="chip">{platformLabel(form.platform)}</span>
        <span className="chip">{stageLabel(form.stage)}</span>
        {form.fact_checked === 1 && <span className="chip-accent"><ShieldCheck size={10} /> 已核验</span>}
        {msg && <span className="text-[11px] text-accent-600">{msg}</span>}
        <div className="ml-auto flex items-center gap-2">
          <button className="btn text-xs" onClick={copyAll}>
            {copied ? <Check size={13} /> : <Copy size={13} />} {copied ? "已复制" : "复制全文"}
          </button>
          <button className="btn-primary" onClick={() => save()} disabled={saving}>
            {saving ? <Loader2 size={14} className="animate-spin" /> : <Save size={14} />} 保存
          </button>
        </div>
      </div>

      <div className="grid gap-4 lg:grid-cols-[1fr_300px]">
        <div className="space-y-3">
          <div className="card-pad">
            <input
              className="w-full border-0 bg-transparent p-0 text-base font-semibold text-ink-900 focus:outline-none dark:text-ink-50"
              value={form.title}
              onChange={(e) => setForm({ ...form, title: e.target.value })}
              placeholder="草稿标题"
            />
            <div className="mt-1 flex items-center gap-2 text-[11px] text-ink-400">
              <span>{form.word_count} 字</span>
              <span>·</span>
              <span>{platformHint}</span>
            </div>
          </div>

          <div className="card-pad">
            <label className="label">钩子（前 2 行决定读者是否继续）</label>
            <textarea
              className="textarea text-[13px]"
              rows={2}
              value={form.hook}
              onChange={(e) => setForm({ ...form, hook: e.target.value })}
              placeholder="用一个具体的问题、数字或场景开头，不要用「大家好」"
            />
          </div>

          <div className="card-pad">
            <div className="mb-1.5 flex items-center justify-between">
              <label className="label mb-0">正文</label>
              <span className="text-[10px] text-ink-400">支持 Markdown</span>
            </div>
            <textarea
              className="textarea min-h-[420px] font-mono text-[12.5px] leading-6"
              value={form.body}
              onChange={(e) => setForm({ ...form, body: e.target.value })}
              placeholder="在这里写正文，或从选题页生成初稿后手动修改"
            />
          </div>

          {form.body && (
            <div className="card-pad">
              <p className="mb-2 text-[11px] font-medium text-ink-500 dark:text-ink-400">预览</p>
              <div className="prose-reader whitespace-pre-wrap text-[13px]">{form.body}</div>
            </div>
          )}
        </div>

        <aside className="space-y-3">
          <div className="card-pad">
            <h3 className="section-title">创作流程</h3>
            <p className="mt-0.5 text-[10.5px] text-ink-400">点击推进阶段</p>
            <div className="mt-2 space-y-0.5">
              {STAGES.map((s, i) => {
                const activeIdx = STAGES.findIndex((x) => x.key === form.stage);
                const done = i < activeIdx;
                const active = i === activeIdx;
                return (
                  <button
                    key={s.key}
                    onClick={() => setForm({ ...form, stage: s.key })}
                    className={clsx(
                      "flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left text-[11.5px] transition-colors",
                      active ? "bg-accent-50 font-medium text-accent-800 dark:bg-accent-900/30 dark:text-accent-200"
                             : done ? "text-ink-400" : "text-ink-600 hover:bg-ink-50 dark:text-ink-300 dark:hover:bg-ink-800/60"
                    )}
                  >
                    <span className={clsx("grid h-4 w-4 shrink-0 place-items-center rounded-full text-[9px]",
                      active ? "bg-accent-600 text-white" : done ? "bg-ink-200 text-ink-500 dark:bg-ink-700" : "bg-ink-100 text-ink-400 dark:bg-ink-800")}>
                      {done ? "✓" : i + 1}
                    </span>
                    {s.label}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="card-pad">
            <h3 className="section-title">形态与平台</h3>
            <select
              className="input mt-2 h-8 py-1 text-xs"
              value={form.platform}
              onChange={(e) => setForm({ ...form, platform: e.target.value })}
            >
              {PLATFORMS.map((p) => (
                <option key={p.key} value={p.key}>{p.label}</option>
              ))}
            </select>
            <p className="mt-1.5 text-[10.5px] leading-4 text-ink-400">{platformHint}</p>
          </div>

          <div className="card-pad">
            <h3 className="section-title">发布前检查</h3>
            <button
              className={clsx("mt-2 flex w-full items-center gap-2 rounded-lg border px-2.5 py-2 text-[11.5px] transition-colors",
                form.fact_checked === 1
                  ? "border-accent-300 bg-accent-50 text-accent-800 dark:border-accent-800 dark:bg-accent-950/40 dark:text-accent-200"
                  : "border-ink-200 text-ink-600 hover:bg-ink-50 dark:border-ink-700 dark:text-ink-300")}
              onClick={toggleFactChecked}
            >
              {form.fact_checked === 1 ? <ShieldCheck size={14} /> : <ShieldAlert size={14} />}
              {form.fact_checked === 1 ? "已完成事实核验（点击撤销）" : "标记为已完成事实核验"}
            </button>
            <p className="mt-1.5 text-[10px] leading-4 text-ink-400">
              这只是你的自检记录，系统不会替你判断真假。
            </p>

            <button className="btn mt-2 w-full text-[11.5px]" onClick={archiveToAssets} disabled={archiving}>
              {archiving ? <Loader2 size={12} className="animate-spin" /> : <Archive size={12} />}
              保存到原创资产库
            </button>
            <AiStatus notice={notice} />
          </div>

          <div className="card-pad">
            <div className="flex items-center gap-1.5">
              <Palette size={13} className="text-accent-600" />
              <h3 className="section-title">科普图风格规范</h3>
            </div>
            <ul className="mt-1.5 space-y-0.5 text-[10.5px] leading-4 text-ink-500 dark:text-ink-400">
              <li>· 浅色背景，深灰/深蓝文字</li>
              <li>· 低饱和蓝绿强调色</li>
              <li>· 清晰中文无衬线字体</li>
              <li>· 简洁扁平图标，充足留白</li>
              <li>· 禁止霓虹渐变与 AI 味光晕</li>
            </ul>
            <Link href="/topics" className="mt-2 inline-flex items-center gap-1 text-[10.5px] text-accent-600 hover:underline">
              <Sparkles size={10} /> 在选题页生成绘图指令
            </Link>
          </div>
        </aside>
      </div>
    </div>
  );
}
