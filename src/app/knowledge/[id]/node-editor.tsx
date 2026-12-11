"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { ArrowLeft, Save, Trash2, Plus, Link2, ExternalLink, GitBranch, Loader2 } from "lucide-react";
import clsx from "clsx";
import { DOMAINS, STATUS_LABELS, CONFIDENCE_LABELS } from "@/lib/knowledge/constants";

interface Node {
  id: number; slug: string; title: string; domain: string; level: number;
  one_liner: string; analogy: string; principle: string; use_cases: string;
  experiment: string; pitfalls: string; references_json: string;
  status: string; confidence: string; verified_note: string;
  source_url: string | null; updated_at: string;
}

interface Relation {
  id: number; from_id: number; to_id: number; kind: string; note: string;
  from_title: string; from_slug: string; to_title: string; to_slug: string;
}

interface LiteNode { id: number; title: string; domain: string }

const FIELDS: { key: keyof Node; label: string; hint: string; rows: number }[] = [
  { key: "one_liner", label: "① 一句话解释", hint: "让人 5 秒内知道它是什么", rows: 2 },
  { key: "analogy", label: "② 零基础通俗类比", hint: "用生活场景打比方，不要用术语解释术语", rows: 2 },
  { key: "principle", label: "③ 技术原理", hint: "准确的机制说明，注明你不确定的部分", rows: 5 },
  { key: "use_cases", label: "④ 实际应用场景", hint: "在什么情况下会真的用到", rows: 3 },
  { key: "experiment", label: "⑤ 可执行实验", hint: "能亲手做的最小验证步骤", rows: 3 },
  { key: "pitfalls", label: "⑥ 常见误区", hint: "最容易学错的地方", rows: 3 },
];

export function NodeEditor({
  node,
  relations,
  allNodes,
  domainLabelOf,
}: {
  node: Node;
  relations: Relation[];
  allNodes: LiteNode[];
  domainLabelOf: string;
}) {
  const router = useRouter();
  const [form, setForm] = useState(node);
  const [dirty, setDirty] = useState(false);
  const [saving, setSaving] = useState(false);
  const [msg, setMsg] = useState("");
  const [refs, setRefs] = useState<{ title: string; url: string }[]>(() => {
    try {
      return JSON.parse(node.references_json) as { title: string; url: string }[];
    } catch {
      return [];
    }
  });
  const [linkTarget, setLinkTarget] = useState("");
  const [linkKind, setLinkKind] = useState("prerequisite");
  const [linking, setLinking] = useState(false);

  function set<K extends keyof Node>(key: K, value: Node[K]) {
    setForm((f) => ({ ...f, [key]: value }));
    setDirty(true);
  }

  async function save() {
    setSaving(true);
    setMsg("");
    try {
      const res = await fetch("/api/knowledge", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...form, id: node.id, references: refs }),
      });
      const json = await res.json();
      if (!res.ok) {
        setMsg(json.error ?? "保存失败");
        return;
      }
      setDirty(false);
      setMsg("已保存");
      router.refresh();
    } finally {
      setSaving(false);
    }
  }

  async function remove() {
    if (!confirm("确认删除这张知识卡片？关联关系也会一并删除。")) return;
    await fetch(`/api/knowledge?id=${node.id}`, { method: "DELETE" });
    router.push("/knowledge");
  }

  async function addLink() {
    const targetId = Number(linkTarget);
    if (!targetId) return;
    setLinking(true);
    try {
      await fetch("/api/knowledge/relations", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ fromId: node.id, toId: targetId, kind: linkKind }),
      });
      setLinkTarget("");
      router.refresh();
    } finally {
      setLinking(false);
    }
  }

  async function removeLink(id: number) {
    await fetch(`/api/knowledge/relations?id=${id}`, { method: "DELETE" });
    router.refresh();
  }

  return (
    <div>
      <div className="mb-4 flex flex-wrap items-center gap-2">
        <Link href="/knowledge" className="btn-ghost text-xs">
          <ArrowLeft size={14} /> 返回知识百科
        </Link>
        <span className="chip">{domainLabelOf}</span>
        <span className="chip">L{node.level}</span>
        {dirty && <span className="text-[11px] text-amber-600">有未保存修改</span>}
        <div className="ml-auto flex items-center gap-2">
          {msg && <span className="text-[11px] text-accent-600">{msg}</span>}
          <button className="btn-primary" onClick={save} disabled={saving}>
            {saving ? <Loader2 size={14} className="animate-spin" /> : <Save size={14} />}
            保存
          </button>
          <button className="btn-ghost p-1.5 text-ink-400 hover:text-red-600" onClick={remove} title="删除">
            <Trash2 size={14} />
          </button>
        </div>
      </div>

      <div className="grid gap-4 lg:grid-cols-[1fr_280px]">
        <div className="space-y-3">
          <div className="card-pad">
            <input
              className="w-full border-0 bg-transparent p-0 text-lg font-semibold text-ink-900 focus:outline-none dark:text-ink-50"
              value={form.title}
              onChange={(e) => set("title", e.target.value)}
            />
            <div className="mt-2 grid gap-2 sm:grid-cols-3">
              <div>
                <label className="label">所属领域</label>
                <select className="input h-8 py-1 text-xs" value={form.domain} onChange={(e) => set("domain", e.target.value)}>
                  {DOMAINS.map((d) => (
                    <option key={d.key} value={d.key}>{d.label}</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="label">学习状态</label>
                <select className="input h-8 py-1 text-xs" value={form.status} onChange={(e) => set("status", e.target.value)}>
                  {Object.entries(STATUS_LABELS).map(([k, v]) => (
                    <option key={k} value={k}>{v}</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="label">难度</label>
                <select className="input h-8 py-1 text-xs" value={form.level} onChange={(e) => set("level", Number(e.target.value))}>
                  <option value={1}>1 入门</option>
                  <option value={2}>2 进阶</option>
                  <option value={3}>3 深入</option>
                </select>
              </div>
            </div>
          </div>

          {FIELDS.map((f) => (
            <div key={f.key} className="card-pad">
              <label className="mb-1 block text-[13px] font-medium text-ink-800 dark:text-ink-200">{f.label}</label>
              <p className="mb-2 text-[11px] text-ink-400">{f.hint}</p>
              <textarea
                className="textarea text-[13px]"
                rows={f.rows}
                value={String(form[f.key] ?? "")}
                onChange={(e) => set(f.key, e.target.value as never)}
                placeholder="…"
              />
            </div>
          ))}

          <div className="card-pad">
            <div className="flex items-center justify-between">
              <div>
                <label className="text-[13px] font-medium text-ink-800 dark:text-ink-200">⑦ 前置与关联知识</label>
                <p className="mt-0.5 text-[11px] text-ink-400">在右侧侧栏添加关联；也可在知识图谱中可视化编辑</p>
              </div>
              <Link href="/graph" className="btn text-xs">
                <GitBranch size={13} /> 图谱
              </Link>
            </div>
            <ul className="mt-2 space-y-1">
              {relations.map((r) => {
                const other = r.from_id === node.id ? { title: r.to_title, slug: r.to_slug, dir: "→" } : { title: r.from_title, slug: r.from_slug, dir: "←" };
                return (
                  <li key={r.id} className="flex items-center gap-2 rounded px-1.5 py-1 text-xs hover:bg-ink-50 dark:hover:bg-ink-800/60">
                    <span className="chip shrink-0">{r.kind === "prerequisite" ? "前置" : r.kind === "extends" ? "延伸" : "相关"}</span>
                    <Link href={`/knowledge/${other.slug}`} className="min-w-0 flex-1 truncate text-ink-700 hover:text-accent-700 dark:text-ink-300">
                      {r.from_id === node.id ? "→ " : "← "}
                      {other.title}
                    </Link>
                    <button className="btn-ghost p-1 text-ink-400 hover:text-red-600" onClick={() => removeLink(r.id)}>
                      <Trash2 size={11} />
                    </button>
                  </li>
                );
              })}
              {relations.length === 0 && <li className="py-2 text-[11px] text-ink-400">还没有建立关联</li>}
            </ul>
            <div className="mt-2 flex flex-wrap gap-1.5">
              <select className="input h-8 w-auto py-1 text-xs" value={linkTarget} onChange={(e) => setLinkTarget(e.target.value)}>
                <option value="">选择知识点…</option>
                {allNodes.filter((n) => n.id !== node.id).map((n) => (
                  <option key={n.id} value={n.id}>{n.title}</option>
                ))}
              </select>
              <select className="input h-8 w-auto py-1 text-xs" value={linkKind} onChange={(e) => setLinkKind(e.target.value)}>
                <option value="prerequisite">前置</option>
                <option value="related">相关</option>
                <option value="extends">延伸</option>
              </select>
              <button className="btn h-8 py-1 text-xs" onClick={addLink} disabled={!linkTarget || linking}>
                {linking ? <Loader2 size={12} className="animate-spin" /> : <Plus size={12} />} 建立关联
              </button>
            </div>
          </div>

          <div className="card-pad">
            <label className="text-[13px] font-medium text-ink-800 dark:text-ink-200">⑧ 参考资料</label>
            <p className="mt-0.5 text-[11px] text-ink-400">必须是可以核对来源的链接，不要填模型生成的引用</p>
            <ul className="mt-2 space-y-1.5">
              {refs.map((r, i) => (
                <li key={i} className="flex items-center gap-1.5">
                  <input className="input h-8 flex-1 py-1 text-xs" value={r.title} placeholder="标题"
                         onChange={(e) => { const next = [...refs]; next[i] = { ...next[i], title: e.target.value }; setRefs(next); setDirty(true); }} />
                  <input className="input h-8 flex-[1.4] py-1 text-xs" value={r.url} placeholder="https://…"
                         onChange={(e) => { const next = [...refs]; next[i] = { ...next[i], url: e.target.value }; setRefs(next); setDirty(true); }} />
                  <button className="btn-ghost p-1 text-ink-400 hover:text-red-600" onClick={() => { setRefs(refs.filter((_, j) => j !== i)); setDirty(true); }}>
                    <Trash2 size={11} />
                  </button>
                </li>
              ))}
            </ul>
            <button className="btn mt-2 h-7 py-0.5 text-[11px]" onClick={() => { setRefs([...refs, { title: "", url: "" }]); setDirty(true); }}>
              <Plus size={11} /> 添加参考资料
            </button>
            {node.source_url && (
              <p className="mt-2 text-[11px] text-ink-400">
                采集来源：{" "}
                <a href={node.source_url} target="_blank" rel="noreferrer" className="text-accent-600 hover:underline">
                  原始链接 <ExternalLink size={10} className="inline" />
                </a>
              </p>
            )}
          </div>

          <div className="card-pad">
            <label className="text-[13px] font-medium text-ink-800 dark:text-ink-200">⑨ 事实核验状态</label>
            <p className="mt-0.5 text-[11px] text-ink-400">
              未经验证的内容不会被标记为已核验。请自行对照官方文档或原始论文后再修改状态。
            </p>
            <div className="mt-2 flex flex-wrap items-center gap-1.5">
              {Object.entries(CONFIDENCE_LABELS).map(([k, v]) => (
                <button
                  key={k}
                  className={clsx(
                    "rounded-md px-2.5 py-1 text-[11px]",
                    form.confidence === k
                      ? k === "verified" ? "bg-accent-600 text-white" : k === "disputed" ? "bg-amber-500 text-white" : "bg-ink-500 text-white"
                      : "bg-ink-100 text-ink-600 dark:bg-ink-800 dark:text-ink-300"
                  )}
                  onClick={() => set("confidence", k)}
                >
                  {v}
                </button>
              ))}
            </div>
            <textarea
              className="textarea mt-2 text-xs"
              rows={2}
              placeholder="核验备注：依据什么资料核验的？哪些部分仍有不确定？"
              value={form.verified_note}
              onChange={(e) => set("verified_note", e.target.value)}
            />
          </div>
        </div>

        {/* sidebar */}
        <aside className="space-y-3">
          <div className="card-pad">
            <h3 className="section-title">⑩ 可衍生的创作选题</h3>
            <p className="mt-0.5 text-[11px] text-ink-400">从这张卡片出发，可以写什么</p>
            <ul className="mt-2 space-y-1.5 text-[11.5px] leading-5 text-ink-600 dark:text-ink-300">
              <li>· 「{form.title}」用 3 个生活类比讲清楚</li>
              <li>· 大多数人学「{form.title}」时踩的 2 个坑</li>
              <li>· 用一个 10 行实验验证「{form.title}」</li>
              <li>· 「{form.title}」和它最容易被混淆的概念</li>
            </ul>
            <Link
              href={`/topics?from=${node.id}`}
              className="btn mt-2.5 w-full text-xs"
            >
              <Link2 size={13} /> 用它建一个选题
            </Link>
          </div>

          <div className="card-pad">
            <h3 className="section-title">卡片信息</h3>
            <dl className="mt-2 space-y-1.5 text-[11px]">
              <div className="flex justify-between gap-2">
                <dt className="text-ink-400">slug</dt>
                <dd className="truncate text-ink-600 dark:text-ink-300">{node.slug}</dd>
              </div>
              <div className="flex justify-between gap-2">
                <dt className="text-ink-400">最后更新</dt>
                <dd className="text-ink-600 dark:text-ink-300">{node.updated_at.slice(0, 16).replace("T", " ")}</dd>
              </div>
              <div className="flex justify-between gap-2">
                <dt className="text-ink-400">关联数量</dt>
                <dd className="text-ink-600 dark:text-ink-300">{relations.length}</dd>
              </div>
            </dl>
          </div>
        </aside>
      </div>
    </div>
  );
}
