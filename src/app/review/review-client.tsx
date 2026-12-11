"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { Plus, Loader2, TrendingUp, AlertTriangle, Lightbulb, Save } from "lucide-react";

interface Metric {
  id: number; asset_id: number | null; asset_title: string | null; platform: string; posted_at: string;
  impressions: number; likes: number; comments: number; saves: number; shares: number;
  followers_delta: number; conversions: number; note: string;
}
interface Published { id: number; title: string; kind: string; published_at: string | null }
interface ByAsset { asset_id: number; title: string; kind: string; impressions: number; engagement: number; saves: number }
interface ByPlatform { platform: string; impressions: number; engagement: number; count: number }
interface Review { id: number; period: string; period_key: string; summary: string; learnings: string; next_actions: string; created_at: string }

export function ReviewClient({
  metrics,
  byAsset,
  byPlatform,
  published,
  insights,
  reviews,
}: {
  metrics: Metric[];
  byAsset: ByAsset[];
  byPlatform: ByPlatform[];
  published: Published[];
  insights: { top: ByAsset[]; weak: ByAsset[]; bestPlatform?: ByPlatform; dupRisk: { title: string; score_duplication: number }[] };
  reviews: Review[];
}) {
  const router = useRouter();
  const [adding, setAdding] = useState(false);
  const [form, setForm] = useState({
    asset_id: "",
    platform: "x",
    posted_at: new Date().toISOString().slice(0, 10),
    impressions: "",
    likes: "",
    comments: "",
    saves: "",
    shares: "",
    followers_delta: "",
    conversions: "",
    note: "",
  });
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [reviewForm, setReviewForm] = useState({ period: "weekly", period_key: currentWeek(), summary: "", learnings: "", next_actions: "" });
  const [savingReview, setSavingReview] = useState(false);

  async function addMetric() {
    setError("");
    if (!form.posted_at) {
      setError("请填写发布日期");
      return;
    }
    setSaving(true);
    try {
      const res = await fetch("/api/metrics", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...form,
          asset_id: form.asset_id ? Number(form.asset_id) : null,
          impressions: Number(form.impressions || 0),
          likes: Number(form.likes || 0),
          comments: Number(form.comments || 0),
          saves: Number(form.saves || 0),
          shares: Number(form.shares || 0),
          followers_delta: Number(form.followers_delta || 0),
          conversions: Number(form.conversions || 0),
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        setError(json.error ?? "保存失败");
        return;
      }
      setAdding(false);
      router.refresh();
    } finally {
      setSaving(false);
    }
  }

  async function saveReview() {
    setSavingReview(true);
    try {
      await fetch("/api/metrics", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "review", ...reviewForm }),
      });
      router.refresh();
    } finally {
      setSavingReview(false);
    }
  }

  return (
    <div className="space-y-4">
      <div className="card-pad">
        <div className="flex flex-wrap items-center gap-2">
          <button className="btn-primary" onClick={() => setAdding((v) => !v)}>
            <Plus size={14} /> 录入发布数据
          </button>
          <p className="text-[11px] text-ink-400">
            只有「已发布」的资产可以录入数据，避免把统计面板填成假的。
          </p>
          {published.length === 0 && (
            <Link href="/assets" className="ml-auto text-[11px] text-accent-600 hover:underline">
              先去资产库标记发布 →
            </Link>
          )}
        </div>

        {adding && (
          <div className="mt-3 rounded-lg border border-ink-200 p-3 dark:border-ink-700">
            <div className="grid gap-2 sm:grid-cols-3">
              <div>
                <label className="label">关联已发布资产</label>
                <select className="input h-8 py-1 text-xs" value={form.asset_id} onChange={(e) => setForm({ ...form, asset_id: e.target.value })}>
                  <option value="">不关联</option>
                  {published.map((p) => (
                    <option key={p.id} value={p.id}>{p.title}</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="label">平台</label>
                <select className="input h-8 py-1 text-xs" value={form.platform} onChange={(e) => setForm({ ...form, platform: e.target.value })}>
                  <option value="x">X</option>
                  <option value="xhs">小红书</option>
                  <option value="video">视频号</option>
                  <option value="other">其他</option>
                </select>
              </div>
              <div>
                <label className="label">发布日期</label>
                <input type="date" className="input h-8 py-1 text-xs" value={form.posted_at} onChange={(e) => setForm({ ...form, posted_at: e.target.value })} />
              </div>
            </div>
            <div className="mt-2 grid grid-cols-2 gap-2 sm:grid-cols-4 lg:grid-cols-7">
              {[
                { k: "impressions", l: "曝光" }, { k: "likes", l: "点赞" }, { k: "comments", l: "评论" },
                { k: "saves", l: "收藏" }, { k: "shares", l: "转发" }, { k: "followers_delta", l: "涨粉" },
                { k: "conversions", l: "转化" },
              ].map((f) => (
                <div key={f.k}>
                  <label className="label">{f.l}</label>
                  <input
                    type="number"
                    className="input h-8 py-1 text-xs"
                    value={(form as unknown as Record<string, string>)[f.k]}
                    onChange={(e) => setForm({ ...form, [f.k]: e.target.value })}
                    placeholder="0"
                  />
                </div>
              ))}
            </div>
            <input className="input mt-2 h-8 py-1 text-xs" placeholder="备注（这条内容帮助了谁？）" value={form.note} onChange={(e) => setForm({ ...form, note: e.target.value })} />
            {error && <p className="mt-1.5 text-[11px] text-red-600">{error}</p>}
            <button className="btn-primary mt-2 h-8 py-1 text-xs" onClick={addMetric} disabled={saving}>
              {saving && <Loader2 size={12} className="animate-spin" />} 保存
            </button>
          </div>
        )}
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <section className="card-pad">
          <h2 className="section-title">表现最好的内容</h2>
          <p className="mt-0.5 text-[11px] text-ink-400">按互动总量排序，说明哪些知识真的帮到了人</p>
          <ul className="mt-2 space-y-2">
            {insights.top.map((a) => (
              <li key={a.asset_id} className="flex items-start gap-2">
                <TrendingUp size={13} className="mt-0.5 shrink-0 text-accent-600" />
                <div className="min-w-0 flex-1">
                  <Link href={`/assets/${a.asset_id}`} className="block truncate text-[12.5px] text-ink-800 hover:text-accent-700 dark:text-ink-200">{a.title}</Link>
                  <p className="mt-0.5 text-[10.5px] text-ink-400">曝光 {a.impressions} · 互动 {a.engagement} · 收藏 {a.saves}</p>
                </div>
              </li>
            ))}
            {insights.top.length === 0 && <li className="py-2 text-[11px] text-ink-400">还没有数据</li>}
          </ul>
        </section>

        <section className="card-pad">
          <h2 className="section-title">需要警惕或反思</h2>
          <p className="mt-0.5 text-[11px] text-ink-400">表现偏弱的内容，以及重复风险偏高的选题</p>
          <ul className="mt-2 space-y-2">
            {insights.weak.map((a) => (
              <li key={a.asset_id} className="flex items-start gap-2">
                <AlertTriangle size={13} className="mt-0.5 shrink-0 text-amber-600" />
                <div className="min-w-0 flex-1">
                  <Link href={`/assets/${a.asset_id}`} className="block truncate text-[12.5px] text-ink-800 hover:text-accent-700 dark:text-ink-200">{a.title}</Link>
                  <p className="mt-0.5 text-[10.5px] text-ink-400">曝光 {a.impressions} · 互动 {a.engagement}</p>
                </div>
              </li>
            ))}
            {insights.dupRisk.map((d, i) => (
              <li key={`dup-${i}`} className="flex items-start gap-2">
                <AlertTriangle size={13} className="mt-0.5 shrink-0 text-amber-500" />
                <p className="text-[11.5px] text-ink-600 dark:text-ink-300">
                  选题「{d.title}」重复风险 {d.score_duplication}/5，建议换角度或补原创观察
                </p>
              </li>
            ))}
            {insights.weak.length === 0 && insights.dupRisk.length === 0 && (
              <li className="py-2 text-[11px] text-ink-400">暂无可分析的负面信号</li>
            )}
          </ul>
        </section>

        <section className="card-pad">
          <h2 className="section-title">平台对比</h2>
          <p className="mt-0.5 text-[11px] text-ink-400">不同平台的曝光与互动总量</p>
          <div className="mt-2 space-y-1.5">
            {byPlatform.map((p) => {
              const max = Math.max(...byPlatform.map((x) => x.impressions), 1);
              return (
                <div key={p.platform}>
                  <div className="flex items-center justify-between text-[11px]">
                    <span className="text-ink-600 dark:text-ink-300">{p.platform === "x" ? "X" : p.platform === "xhs" ? "小红书" : p.platform}</span>
                    <span className="tabular-nums text-ink-400">{p.impressions} 曝光 · {p.count} 条</span>
                  </div>
                  <div className="mt-0.5 h-1.5 overflow-hidden rounded-full bg-ink-100 dark:bg-ink-800">
                    <div className="h-full rounded-full bg-accent-500" style={{ width: `${(p.impressions / max) * 100}%` }} />
                  </div>
                </div>
              );
            })}
            {byPlatform.length === 0 && <p className="py-2 text-[11px] text-ink-400">还没有记录</p>}
          </div>
        </section>

        <section className="card-pad">
          <h2 className="section-title">写复盘</h2>
          <p className="mt-0.5 text-[11px] text-ink-400">每日 / 每周 / 每月结论，沉淀下来才有复利</p>
          <div className="mt-2 grid grid-cols-2 gap-2">
            <select className="input h-8 py-1 text-xs" value={reviewForm.period} onChange={(e) => setReviewForm({ ...reviewForm, period: e.target.value })}>
              <option value="daily">每日</option>
              <option value="weekly">每周</option>
              <option value="monthly">每月</option>
            </select>
            <input className="input h-8 py-1 text-xs" value={reviewForm.period_key} onChange={(e) => setReviewForm({ ...reviewForm, period_key: e.target.value })} placeholder="2026-W50" />
          </div>
          <textarea className="textarea mt-2 text-xs" rows={2} placeholder="本期结论" value={reviewForm.summary} onChange={(e) => setReviewForm({ ...reviewForm, summary: e.target.value })} />
          <textarea className="textarea mt-1.5 text-xs" rows={2} placeholder="学到了什么" value={reviewForm.learnings} onChange={(e) => setReviewForm({ ...reviewForm, learnings: e.target.value })} />
          <textarea className="textarea mt-1.5 text-xs" rows={2} placeholder="下一步动作" value={reviewForm.next_actions} onChange={(e) => setReviewForm({ ...reviewForm, next_actions: e.target.value })} />
          <button className="btn-primary mt-2 h-8 py-1 text-xs" onClick={saveReview} disabled={savingReview || !reviewForm.period_key}>
            {savingReview ? <Loader2 size={12} className="animate-spin" /> : <Save size={12} />} 保存复盘
          </button>
        </section>
      </div>

      <section className="card-pad">
        <h2 className="section-title">历史复盘记录</h2>
        <ul className="mt-2 divide-y divide-ink-100 dark:divide-ink-800">
          {reviews.map((r) => (
            <li key={r.id} className="py-2 first:pt-0">
              <div className="flex items-center gap-2">
                <span className="chip">{r.period === "daily" ? "每日" : r.period === "weekly" ? "每周" : "每月"}</span>
                <span className="text-[11.5px] font-medium text-ink-700 dark:text-ink-200">{r.period_key}</span>
                <span className="ml-auto text-[10px] text-ink-400">{r.created_at.slice(0, 10)}</span>
              </div>
              {r.summary && <p className="mt-1 text-[11.5px] leading-5 text-ink-600 dark:text-ink-300">{r.summary}</p>}
              {r.next_actions && (
                <p className="mt-0.5 flex items-start gap-1 text-[11px] text-ink-400">
                  <Lightbulb size={10} className="mt-1 shrink-0" /> {r.next_actions}
                </p>
              )}
            </li>
          ))}
          {reviews.length === 0 && <li className="py-3 text-[11px] text-ink-400">还没有复盘记录</li>}
        </ul>
      </section>

      <section className="card-pad">
        <h2 className="section-title">发布数据明细</h2>
        <div className="mt-2 overflow-x-auto">
          <table className="w-full min-w-[820px] text-left text-[11px]">
            <thead className="text-ink-400">
              <tr className="border-b border-ink-100 dark:border-ink-800">
                <th className="py-1.5 pr-2 font-medium">资产</th>
                <th className="py-1.5 pr-2 font-medium">平台</th>
                <th className="py-1.5 pr-2 font-medium">日期</th>
                <th className="py-1.5 pr-2 text-right font-medium">曝光</th>
                <th className="py-1.5 pr-2 text-right font-medium">赞</th>
                <th className="py-1.5 pr-2 text-right font-medium">评</th>
                <th className="py-1.5 pr-2 text-right font-medium">藏</th>
                <th className="py-1.5 pr-2 text-right font-medium">转</th>
                <th className="py-1.5 pr-2 text-right font-medium">涨粉</th>
                <th className="py-1.5 pr-2 text-right font-medium">转化</th>
              </tr>
            </thead>
            <tbody>
              {metrics.map((m) => (
                <tr key={m.id} className="border-b border-ink-50 last:border-0 dark:border-ink-800/60">
                  <td className="max-w-[180px] truncate py-1.5 pr-2 text-ink-700 dark:text-ink-300">{m.asset_title ?? "未关联"}</td>
                  <td className="py-1.5 pr-2 text-ink-500">{m.platform}</td>
                  <td className="py-1.5 pr-2 text-ink-500">{m.posted_at.slice(0, 10)}</td>
                  <td className="py-1.5 pr-2 text-right tabular-nums">{m.impressions}</td>
                  <td className="py-1.5 pr-2 text-right tabular-nums">{m.likes}</td>
                  <td className="py-1.5 pr-2 text-right tabular-nums">{m.comments}</td>
                  <td className="py-1.5 pr-2 text-right tabular-nums">{m.saves}</td>
                  <td className="py-1.5 pr-2 text-right tabular-nums">{m.shares}</td>
                  <td className="py-1.5 pr-2 text-right tabular-nums">{m.followers_delta}</td>
                  <td className="py-1.5 pr-2 text-right tabular-nums">{m.conversions}</td>
                </tr>
              ))}
              {metrics.length === 0 && (
                <tr><td colSpan={10} className="py-6 text-center text-ink-400">还没有录入任何发布数据</td></tr>
              )}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}

function currentWeek() {
  const d = new Date();
  const start = new Date(d.getFullYear(), 0, 1);
  const days = Math.floor((d.getTime() - start.getTime()) / 86400000);
  const week = Math.ceil((days + start.getDay() + 1) / 7);
  return `${d.getFullYear()}-W${String(week).padStart(2, "0")}`;
}
