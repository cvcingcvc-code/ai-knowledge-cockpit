"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Plus, Sparkles, Trash2, ArrowRight, Link2, Loader2, Search, Archive, ChevronDown, ChevronUp } from "lucide-react";
import clsx from "clsx";
import { KINDS, INSPIRATION_STATUS, kindLabel } from "@/lib/inspiration/constants";
import { AiStatus, type AiNotice } from "@/components/ui/ai-status";

interface Item {
  id: number;
  raw_text: string;
  kind: string;
  link_url: string | null;
  tags: string;
  ai_analysis_json: string | null;
  ai_analysis_at: string | null;
  status: string;
  created_at: string;
}

interface Analysis {
  core_intent?: string;
  accuracy_questions?: string[];
  counter_examples?: string[];
  related_knowledge?: string[];
  public_interest?: string;
  content_potential?: string;
  practical_value?: string;
  worth_verifying?: string;
  raw_analysis?: string;
}

export function InspirationClient({
  items,
  initialStatus,
  initialQ,
}: {
  items: Item[];
  initialStatus: string;
  initialQ: string;
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [text, setText] = useState("");
  const [kind, setKind] = useState("thought");
  const [link, setLink] = useState("");
  const [tags, setTags] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [q, setQ] = useState(initialQ);
  const [status, setStatus] = useState(initialStatus);
  const [expanded, setExpanded] = useState<number | null>(null);
  const [notices, setNotices] = useState<Record<number, AiNotice>>({});
  const [analyzingId, setAnalyzingId] = useState<number | null>(null);

  const refresh = () => startTransition(() => router.refresh());

  async function add() {
    setError("");
    if (!text.trim()) {
      setError("先写点什么吧，哪怕只有一句话");
      return;
    }
    setSaving(true);
    try {
      const res = await fetch("/api/inspirations", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ raw_text: text, kind, link_url: link, tags }),
      });
      const json = await res.json();
      if (!res.ok) {
        setError(json.error ?? "保存失败");
        return;
      }
      setText("");
      setLink("");
      setTags("");
      refresh();
    } finally {
      setSaving(false);
    }
  }

  async function analyze(id: number) {
    setAnalyzingId(id);
    try {
      const res = await fetch("/api/inspirations", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "analyze", id }),
      });
      const json = await res.json();
      setNotices((n) => ({ ...n, [id]: json as AiNotice }));
      setExpanded(id);
      if (json.ok) refresh();
    } finally {
      setAnalyzingId(null);
    }
  }

  async function toTopic(id: number, title: string) {
    const res = await fetch("/api/inspirations", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "to-topic", id, title }),
    });
    const json = await res.json();
    if (res.ok) router.push(`/topics/${json.topicId}`);
  }

  async function archive(id: number) {
    await fetch("/api/inspirations", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id, status: "archived" }),
    });
    refresh();
  }

  async function remove(id: number) {
    if (!confirm("删除这条灵感？该操作不可撤销。")) return;
    await fetch(`/api/inspirations?id=${id}`, { method: "DELETE" });
    refresh();
  }

  function filter(nextStatus: string) {
    setStatus(nextStatus);
    const params = new URLSearchParams();
    if (nextStatus !== "all") params.set("status", nextStatus);
    if (q) params.set("q", q);
    router.push(`/inspiration?${params.toString()}`);
  }

  return (
    <div className="grid gap-4 lg:grid-cols-[1fr_340px]">
      {/* left: list */}
      <div>
        <div className="card-pad">
          <div className="flex flex-wrap items-center gap-1.5">
            {["all", "inbox", "converted", "archived"].map((s) => (
              <button
                key={s}
                className={clsx(
                  "rounded-md px-2 py-1 text-[11px]",
                  status === s ? "bg-accent-600 text-white" : "bg-ink-100 text-ink-600 dark:bg-ink-800 dark:text-ink-300"
                )}
                onClick={() => filter(s)}
              >
                {s === "all" ? "全部" : INSPIRATION_STATUS[s]}
              </button>
            ))}
            <form
              className="relative ml-auto"
              onSubmit={(e) => {
                e.preventDefault();
                const params = new URLSearchParams();
                if (status !== "all") params.set("status", status);
                if (q) params.set("q", q);
                router.push(`/inspiration?${params.toString()}`);
              }}
            >
              <Search size={13} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-ink-400" />
              <input
                className="input h-8 w-44 py-1 pl-7 text-xs"
                placeholder="搜索灵感内容 / 标签"
                value={q}
                onChange={(e) => setQ(e.target.value)}
              />
            </form>
          </div>
        </div>

        <div className="mt-3 space-y-2.5">
          {items.length === 0 && (
            <div className="rounded-xl border border-dashed border-ink-200 py-12 text-center dark:border-ink-700">
              <p className="text-sm text-ink-600 dark:text-ink-300">灵感箱是空的</p>
              <p className="mx-auto mt-1.5 max-w-sm text-xs leading-5 text-ink-400">
                在右侧输入框随手记一条。灵感的价值在于「先记下来」——之后可以 AI 辅助追问，也可以直接转成选题。
              </p>
            </div>
          )}

          {items.map((item) => {
            const analysis = parseAnalysis(item.ai_analysis_json);
            const isOpen = expanded === item.id;
            return (
              <article key={item.id} className="card-pad">
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-center gap-1.5">
                    <span className="chip">{kindLabel(item.kind)}</span>
                    <span className={clsx("chip", item.status === "inbox" && "bg-amber-50 text-amber-700 dark:bg-amber-950/40 dark:text-amber-300")}>
                      {INSPIRATION_STATUS[item.status]}
                    </span>
                    <span className="text-[11px] text-ink-400">{item.created_at.slice(0, 16).replace("T", " ")}</span>
                  </div>
                  <div className="flex shrink-0 items-center gap-0.5">
                    <button className="btn-ghost p-1.5 text-ink-400 hover:text-red-600" onClick={() => remove(item.id)} title="删除">
                      <Trash2 size={13} />
                    </button>
                  </div>
                </div>

                <p className="mt-2 whitespace-pre-wrap text-[13.5px] leading-6 text-ink-800 dark:text-ink-200">
                  {item.raw_text}
                </p>
                <p className="mt-1 text-[10px] text-ink-300">原始输入（只读，AI 不会覆盖）</p>

                {item.link_url && (
                  <a href={item.link_url} target="_blank" rel="noreferrer" className="mt-1.5 inline-flex items-center gap-1 text-[11px] text-accent-600 hover:underline">
                    <Link2 size={11} /> {item.link_url.slice(0, 60)}
                  </a>
                )}
                {item.tags && (
                  <div className="mt-1.5 flex flex-wrap gap-1">
                    {item.tags.split(/[,，\s]+/).filter(Boolean).map((t, i) => (
                      <span key={i} className="chip">#{t}</span>
                    ))}
                  </div>
                )}

                <div className="mt-2.5 flex flex-wrap items-center gap-1.5 border-t border-ink-100 pt-2.5 dark:border-ink-800">
                  <button className="btn h-7 py-0.5 text-[11px]" onClick={() => analyze(item.id)} disabled={analyzingId === item.id}>
                    {analyzingId === item.id ? <Loader2 size={11} className="animate-spin" /> : <Sparkles size={11} />}
                    AI 追问分析
                  </button>
                  <button className="btn h-7 py-0.5 text-[11px]" onClick={() => toTopic(item.id, item.raw_text.slice(0, 40))}>
                    <ArrowRight size={11} /> 转为选题
                  </button>
                  {item.status !== "archived" && (
                    <button className="btn-ghost h-7 py-0.5 text-[11px]" onClick={() => archive(item.id)}>
                      <Archive size={11} /> 归档
                    </button>
                  )}
                  {(analysis || notices[item.id]) && (
                    <button className="btn-ghost ml-auto h-7 py-0.5 text-[11px]" onClick={() => setExpanded(isOpen ? null : item.id)}>
                      {isOpen ? <ChevronUp size={12} /> : <ChevronDown size={12} />} AI 分析
                    </button>
                  )}
                </div>

                <AiStatus notice={notices[item.id] ?? null} />

                {isOpen && analysis && (
                  <div className="mt-2.5 space-y-2 rounded-lg bg-ink-50/70 p-3 dark:bg-ink-800/40">
                    <p className="text-[10px] font-medium text-ink-400">AI 辅助分析（附加记录，未修改原文）</p>
                    {analysis.core_intent && <Field label="我真正想表达什么" value={analysis.core_intent} />}
                    {analysis.public_interest && <Field label="普通人为什么会关心" value={analysis.public_interest} />}
                    {analysis.content_potential && <Field label="能否做成科普内容" value={analysis.content_potential} />}
                    {analysis.practical_value && <Field label="实际应用价值" value={analysis.practical_value} />}
                    {analysis.worth_verifying && <Field label="是否值得深入验证" value={analysis.worth_verifying} />}
                    {analysis.accuracy_questions?.length ? (
                      <ListField label="可能不准确 / 需核实的点" items={analysis.accuracy_questions} />
                    ) : null}
                    {analysis.counter_examples?.length ? (
                      <ListField label="潜在反例与反方观点" items={analysis.counter_examples} />
                    ) : null}
                    {analysis.related_knowledge?.length ? (
                      <ListField label="可关联的专业知识" items={analysis.related_knowledge} />
                    ) : null}
                    {analysis.raw_analysis && (
                      <p className="whitespace-pre-wrap text-[11.5px] leading-5 text-ink-600 dark:text-ink-300">{analysis.raw_analysis}</p>
                    )}
                  </div>
                )}
              </article>
            );
          })}
        </div>
        {pending && <p className="mt-2 text-[11px] text-ink-400">刷新中…</p>}
      </div>

      {/* right: composer */}
      <aside className="lg:sticky lg:top-4 lg:self-start">
        <div className="card-pad">
          <h2 className="section-title">记一条灵感</h2>
          <p className="mt-0.5 text-[11px] text-ink-400">不需要整理，先写下来</p>

          <textarea
            className="textarea mt-2.5 min-h-[130px] text-[13px]"
            placeholder="想到什么就写什么：一个疑问、一句别人的话、一个想验证的点…"
            value={text}
            onChange={(e) => setText(e.target.value)}
          />

          <div className="mt-2 grid gap-2">
            <div>
              <label className="label">类型</label>
              <select className="input h-8 py-1 text-xs" value={kind} onChange={(e) => setKind(e.target.value)}>
                {KINDS.map((k) => (
                  <option key={k.key} value={k.key}>{k.label}</option>
                ))}
              </select>
            </div>
            {kind === "link" && (
              <div>
                <label className="label">链接</label>
                <input className="input h-8 py-1 text-xs" value={link} onChange={(e) => setLink(e.target.value)} placeholder="https://…" />
              </div>
            )}
            <div>
              <label className="label">标签（可选，逗号分隔）</label>
              <input className="input h-8 py-1 text-xs" value={tags} onChange={(e) => setTags(e.target.value)} placeholder="RAG, 选题, 疑问" />
            </div>
          </div>

          {error && <p className="mt-2 text-[11px] text-red-600">{error}</p>}

          <button className="btn-primary mt-2.5 w-full" onClick={add} disabled={saving}>
            {saving ? <Loader2 size={14} className="animate-spin" /> : <Plus size={14} />}
            保存到收件箱
          </button>

          <p className="mt-3 border-t border-ink-100 pt-2.5 text-[10.5px] leading-4 text-ink-400 dark:border-ink-800">
            隐私说明：灵感默认只保存在本机数据库。只有你主动点击「AI 追问分析」时，原文才会被发送到所配置的模型服务商。
          </p>
        </div>

        <div className="card-pad mt-3">
          <h3 className="text-xs font-semibold text-ink-700 dark:text-ink-200">拆解与合并</h3>
          <ul className="mt-1.5 space-y-1 text-[11px] leading-5 text-ink-500 dark:text-ink-400">
            <li>· 一条灵感可以转成多个选题：分别点「转为选题」即可。</li>
            <li>· 多条灵感合成一个选题：在选题详情页关联多条灵感。</li>
          </ul>
        </div>
      </aside>
    </div>
  );
}

function Field({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <p className="text-[10.5px] font-medium text-ink-500 dark:text-ink-400">{label}</p>
      <p className="mt-0.5 text-[11.5px] leading-5 text-ink-700 dark:text-ink-300">{value}</p>
    </div>
  );
}

function ListField({ label, items }: { label: string; items: string[] }) {
  return (
    <div>
      <p className="text-[10.5px] font-medium text-ink-500 dark:text-ink-400">{label}</p>
      <ul className="mt-0.5 space-y-0.5">
        {items.map((x, i) => (
          <li key={i} className="text-[11.5px] leading-5 text-ink-700 dark:text-ink-300">· {x}</li>
        ))}
      </ul>
    </div>
  );
}

function parseAnalysis(json: string | null): Analysis | null {
  if (!json) return null;
  try {
    return JSON.parse(json) as Analysis;
  } catch {
    return null;
  }
}
