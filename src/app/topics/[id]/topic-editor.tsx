"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import {
  ArrowLeft, Save, Loader2, Plus, Trash2, ShieldAlert, Sparkles, PenLine, Link2, AlertTriangle,
} from "lucide-react";
import clsx from "clsx";
import { TOPIC_STATUS, SCORE_DIMENSIONS, computeTopicScore } from "@/lib/topic/constants";
import { platformLabel, stageLabel, PLATFORMS } from "@/lib/content/constants";
import { AiStatus, type AiNotice } from "@/components/ui/ai-status";

interface Topic {
  id: number; title: string; angle: string; thesis: string; audience: string;
  score_timeliness: number; score_usefulness: number; score_depth: number;
  score_accessibility: number; score_discussion: number; score_originality: number;
  score_duplication: number; score_verification: number;
  score_note: string; counter_arguments: string; research_notes: string;
  fact_check: string; status: string; updated_at: string;
}

interface KNode { id: number; title: string; one_liner: string; slug: string; status: string }
interface Insp { id: number; raw_text: string; kind: string }
interface ContentRow { id: number; title: string; platform: string; stage: string; updated_at: string }

export function TopicEditor({
  topic,
  knowledge,
  inspirations,
  contents,
  allNodes,
  allInspirations,
  initialScore,
}: {
  topic: Topic;
  knowledge: KNode[];
  inspirations: Insp[];
  contents: ContentRow[];
  allNodes: KNode[];
  allInspirations: (Insp & { status: string })[];
  initialScore: number;
}) {
  const router = useRouter();
  const [form, setForm] = useState(topic);
  const [saving, setSaving] = useState(false);
  const [msg, setMsg] = useState("");
  const [nodePick, setNodePick] = useState("");
  const [inspPick, setInspPick] = useState("");
  const [creatingDraft, setCreatingDraft] = useState<string | null>(null);
  const [notice, setNotice] = useState<AiNotice | null>(null);

  const score = useMemo(() => computeTopicScore(form as unknown as Record<string, unknown>), [form]);

  function set<K extends keyof Topic>(k: K, v: Topic[K]) {
    setForm((f) => ({ ...f, [k]: v }));
  }

  async function save() {
    setSaving(true);
    setMsg("");
    try {
      const res = await fetch("/api/topics", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...form, id: topic.id }),
      });
      const json = await res.json();
      setMsg(res.ok ? "已保存" : (json.error ?? "保存失败"));
      if (res.ok) router.refresh();
    } finally {
      setSaving(false);
    }
  }

  async function linkNode() {
    if (!nodePick) return;
    await fetch("/api/topics", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "link-knowledge", topicId: topic.id, nodeId: Number(nodePick) }),
    });
    setNodePick("");
    router.refresh();
  }

  async function linkInsp() {
    if (!inspPick) return;
    await fetch("/api/topics", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "link-inspiration", topicId: topic.id, inspirationId: Number(inspPick) }),
    });
    setInspPick("");
    router.refresh();
  }

  async function generateDraft(platform: string) {
    setCreatingDraft(platform);
    setNotice(null);
    try {
      const res = await fetch("/api/contents", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "draft", topicId: topic.id, platform }),
      });
      const json = await res.json();
      if (json.ok && json.content) {
        router.push(`/studio/${json.content.id}`);
        return;
      }
      setNotice(json as AiNotice);
    } finally {
      setCreatingDraft(null);
    }
  }

  async function remove() {
    if (!confirm("删除这个选题？关联的草稿不会删除，但会失去选题归属。")) return;
    await fetch(`/api/topics?id=${topic.id}`, { method: "DELETE" });
    router.push("/topics");
  }

  return (
    <div>
      <div className="mb-4 flex flex-wrap items-center gap-2">
        <Link href="/topics" className="btn-ghost text-xs"><ArrowLeft size={14} /> 返回选题列表</Link>
        <span className="chip">{TOPIC_STATUS[form.status]}</span>
        {msg && <span className="text-[11px] text-accent-600">{msg}</span>}
        <div className="ml-auto flex items-center gap-2">
          <button className="btn-primary" onClick={save} disabled={saving}>
            {saving ? <Loader2 size={14} className="animate-spin" /> : <Save size={14} />} 保存
          </button>
          <button className="btn-ghost p-1.5 text-ink-400 hover:text-red-600" onClick={remove}><Trash2 size={14} /></button>
        </div>
      </div>

      <div className="grid gap-4 lg:grid-cols-[1fr_320px]">
        <div className="space-y-3">
          <div className="card-pad">
            <input
              className="w-full border-0 bg-transparent p-0 text-lg font-semibold text-ink-900 focus:outline-none dark:text-ink-50"
              value={form.title}
              onChange={(e) => set("title", e.target.value)}
            />
            <div className="mt-2.5 grid gap-2 sm:grid-cols-2">
              <div>
                <label className="label">状态</label>
                <select className="input h-8 py-1 text-xs" value={form.status} onChange={(e) => set("status", e.target.value)}>
                  {Object.entries(TOPIC_STATUS).map(([k, v]) => (
                    <option key={k} value={k}>{v}</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="label">目标读者</label>
                <input className="input h-8 py-1 text-xs" value={form.audience} onChange={(e) => set("audience", e.target.value)} placeholder="对 AI 感兴趣但非技术背景的人" />
              </div>
            </div>
            <div className="mt-2">
              <label className="label">切入角度</label>
              <textarea className="textarea text-xs" rows={2} value={form.angle} onChange={(e) => set("angle", e.target.value)} placeholder="从哪个具体场景 / 疑问切入" />
            </div>
            <div className="mt-2">
              <label className="label">核心观点（你希望读者记住的一句话）</label>
              <textarea className="textarea text-xs" rows={2} value={form.thesis} onChange={(e) => set("thesis", e.target.value)} />
            </div>
          </div>

          {/* scoring */}
          <div className="card-pad">
            <div className="flex items-center justify-between">
              <div>
                <h2 className="section-title">选题评分</h2>
                <p className="mt-0.5 text-[11px] text-ink-400">每一维 0-5 分。综合分只是创作参考，不是曝光预测。</p>
              </div>
              <div className="text-right">
                <p className="text-xl font-semibold tabular-nums text-accent-600">{score}</p>
                <p className="text-[10px] text-ink-400">参考分 / 100</p>
              </div>
            </div>
            <div className="mt-3 grid gap-2.5 sm:grid-cols-2">
              {SCORE_DIMENSIONS.map((d) => {
                const val = (form as unknown as Record<string, number>)[d.key] ?? 0;
                return (
                  <div key={d.key} className="rounded-lg border border-ink-100 p-2 dark:border-ink-800">
                    <div className="flex items-center justify-between">
                      <span className="text-[11.5px] font-medium text-ink-700 dark:text-ink-200">
                        {d.label}
                        {d.reverse && <span className="ml-1 text-[10px] text-amber-600">(越高越差)</span>}
                      </span>
                      <span className="tabular-nums text-[11px] text-ink-500">{val}</span>
                    </div>
                    <div className="mt-1.5 flex gap-1">
                      {[0, 1, 2, 3, 4, 5].map((n) => (
                        <button
                          key={n}
                          onClick={() => set(d.key as keyof Topic, n as never)}
                          className={clsx(
                            "h-5 flex-1 rounded text-[10px] transition-colors",
                            val === n
                              ? d.reverse ? "bg-amber-500 text-white" : "bg-accent-600 text-white"
                              : "bg-ink-100 text-ink-400 hover:bg-ink-200 dark:bg-ink-800"
                          )}
                        >
                          {n}
                        </button>
                      ))}
                    </div>
                    <p className="mt-1 text-[10px] text-ink-400">{d.hint}</p>
                  </div>
                );
              })}
            </div>
            <div className="mt-2.5">
              <label className="label">评分依据（必填才建议开写）</label>
              <textarea className="textarea text-xs" rows={2} value={form.score_note} onChange={(e) => set("score_note", e.target.value)}
                        placeholder="为什么打这些分？参考了哪些同类内容？" />
            </div>
          </div>

          <div className="card-pad">
            <h2 className="section-title">反方观点与资料</h2>
            <div className="mt-2 space-y-2">
              <div>
                <label className="label">反方观点 / 潜在反驳</label>
                <textarea className="textarea text-xs" rows={3} value={form.counter_arguments} onChange={(e) => set("counter_arguments", e.target.value)}
                          placeholder="先说清别人会怎么反驳你，再去写正文" />
              </div>
              <div>
                <label className="label">研究资料笔记</label>
                <textarea className="textarea text-xs" rows={3} value={form.research_notes} onChange={(e) => set("research_notes", e.target.value)}
                          placeholder="关键数据、案例、访谈、实验记录…" />
              </div>
              <div>
                <label className="label">事实核验清单</label>
                <textarea className="textarea text-xs" rows={2} value={form.fact_check} onChange={(e) => set("fact_check", e.target.value)}
                          placeholder="哪些陈述必须核实？依据是什么？" />
              </div>
            </div>
          </div>

          <div className="card-pad">
            <h2 className="section-title">从选题生成草稿</h2>
            <p className="mt-0.5 text-[11px] text-ink-400">
              需要已配置模型 API Key。没有 Key 时会明确提示未执行调用，不会伪造内容。
            </p>
            <div className="mt-2 flex flex-wrap gap-1.5">
              {PLATFORMS.filter((p) => p.key !== "image_prompt").map((p) => (
                <button key={p.key} className="btn h-7 py-0.5 text-[11px]" onClick={() => generateDraft(p.key)} disabled={creatingDraft !== null}>
                  {creatingDraft === p.key ? <Loader2 size={11} className="animate-spin" /> : <Sparkles size={11} />}
                  {p.label}
                </button>
              ))}
              <button className="btn h-7 py-0.5 text-[11px]" onClick={() => generateDraft("image_prompt")} disabled={creatingDraft !== null}>
                {creatingDraft === "image_prompt" ? <Loader2 size={11} className="animate-spin" /> : <PenLine size={11} />} 科普图指令（本地生成）
              </button>
            </div>
            <AiStatus notice={notice} />
            <Link href={`/studio?topicId=${topic.id}`} className="mt-2 inline-flex items-center gap-1 text-[11px] text-accent-600 hover:underline">
              或手动新建草稿 →
            </Link>
          </div>
        </div>

        {/* sidebar */}
        <aside className="space-y-3">
          <div className="card-pad">
            <h3 className="section-title">关联知识点（{knowledge.length}）</h3>
            <ul className="mt-2 space-y-1">
              {knowledge.map((k) => (
                <li key={k.id}>
                  <Link href={`/knowledge/${k.id}`} className="flex items-start gap-1.5 rounded px-1 py-1 text-[11.5px] hover:bg-ink-50 dark:hover:bg-ink-800/60">
                    <Link2 size={11} className="mt-1 shrink-0 text-accent-600" />
                    <span className="min-w-0">
                      <span className="block truncate font-medium text-ink-700 dark:text-ink-200">{k.title}</span>
                      <span className="line-clamp-1 text-[10.5px] text-ink-400">{k.one_liner}</span>
                    </span>
                  </Link>
                </li>
              ))}
              {knowledge.length === 0 && <li className="py-1 text-[11px] text-ink-400">尚未关联知识点</li>}
            </ul>
            <div className="mt-2 flex gap-1.5">
              <select className="input h-8 flex-1 py-1 text-[11px]" value={nodePick} onChange={(e) => setNodePick(e.target.value)}>
                <option value="">选择知识点…</option>
                {allNodes.filter((n) => !knowledge.some((k) => k.id === n.id)).map((n) => (
                  <option key={n.id} value={n.id}>{n.title}</option>
                ))}
              </select>
              <button className="btn h-8 py-1 text-[11px]" onClick={linkNode} disabled={!nodePick}><Plus size={11} /></button>
            </div>
          </div>

          <div className="card-pad">
            <h3 className="section-title">关联灵感（{inspirations.length}）</h3>
            <ul className="mt-2 space-y-1.5">
              {inspirations.map((i) => (
                <li key={i.id} className="rounded border border-ink-100 px-2 py-1.5 dark:border-ink-800">
                  <p className="line-clamp-2 text-[11px] leading-4 text-ink-600 dark:text-ink-300">{i.raw_text}</p>
                </li>
              ))}
              {inspirations.length === 0 && <li className="text-[11px] text-ink-400">尚未关联灵感</li>}
            </ul>
            <div className="mt-2 flex gap-1.5">
              <select className="input h-8 flex-1 py-1 text-[11px]" value={inspPick} onChange={(e) => setInspPick(e.target.value)}>
                <option value="">选择灵感…</option>
                {allInspirations.filter((i) => !inspirations.some((x) => x.id === i.id)).slice(0, 40).map((i) => (
                  <option key={i.id} value={i.id}>{i.raw_text.slice(0, 24)}</option>
                ))}
              </select>
              <button className="btn h-8 py-1 text-[11px]" onClick={linkInsp} disabled={!inspPick}><Plus size={11} /></button>
            </div>
          </div>

          <div className="card-pad">
            <h3 className="section-title">该选题的草稿（{contents.length}）</h3>
            <ul className="mt-2 space-y-1">
              {contents.map((c) => (
                <li key={c.id}>
                  <Link href={`/studio/${c.id}`} className="flex items-center gap-1.5 rounded px-1 py-1 text-[11.5px] hover:bg-ink-50 dark:hover:bg-ink-800/60">
                    <span className="truncate text-ink-700 dark:text-ink-200">{platformLabel(c.platform)}</span>
                    <span className="ml-auto shrink-0 chip">{stageLabel(c.stage)}</span>
                  </Link>
                </li>
              ))}
              {contents.length === 0 && <li className="text-[11px] text-ink-400">还没有草稿</li>}
            </ul>
          </div>

          <div className="rounded-xl border border-amber-200 bg-amber-50 p-3 dark:border-amber-900/60 dark:bg-amber-950/30">
            <div className="flex gap-2">
              <ShieldAlert size={14} className="mt-0.5 shrink-0 text-amber-600" />
              <p className="text-[11px] leading-4 text-amber-800 dark:text-amber-200">
                所有 AI 产出都视为草稿。发布前必须自己核对事实，尤其是数字、引用、人名和版本号。
              </p>
            </div>
          </div>
        </aside>
      </div>
    </div>
  );
}
