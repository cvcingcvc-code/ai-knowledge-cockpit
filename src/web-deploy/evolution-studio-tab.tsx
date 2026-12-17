import React, { useMemo, useState } from "react";
import {
  Sparkles,
  ShieldCheck,
  ShieldAlert,
  CheckCircle2,
  Lock,
  Unlock,
  Copy,
  Check,
  Download,
  Wand2,
  FileText,
  Send,
} from "lucide-react";
import { composeEvolvedDraft } from "@/lib/content/evolution-composer";
import { evaluatePublishGate, type PublishPlatform } from "@/lib/content/publish-gate";
import type { FullNode } from "./browser-pipeline";
import type { BrowserXPost } from "./studio-tabs";

export interface PublishedContentAsset {
  id: number;
  title: string;
  body: string;
  platform: PublishPlatform;
  linkedNodeIds: number[];
  styleRefAuthor: string;
  gateScore: number;
  overlapRatio: number;
  publishedAt: string;
  locked: true;
}

export function EvolutionStudioTab({
  nodes,
  xPosts,
  publishedAssets,
  onPublishAsset,
  isDark,
}: {
  nodes: FullNode[];
  xPosts: BrowserXPost[];
  publishedAssets: PublishedContentAsset[];
  onPublishAsset: (asset: Omit<PublishedContentAsset, "id" | "publishedAt" | "locked">) => void;
  isDark: boolean;
}) {
  // Default select recently absorbed high-value nodes (Harness / Skill / X creator insights)
  const defaultNodeIds = useMemo(() => {
    const recent = nodes.filter((n) => n.id >= 69).slice(0, 5);
    return (recent.length > 0 ? recent : nodes.slice(0, 4)).map((n) => n.id);
  }, [nodes]);

  const [pickedNodeIds, setPickedNodeIds] = useState<number[]>(defaultNodeIds);
  const [nodeFilter, setNodeFilter] = useState("");
  const [selectedStyleId, setSelectedStyleId] = useState<number>(xPosts[0]?.id ?? 0);
  const [platform, setPlatform] = useState<PublishPlatform>("x_thread");
  const [topic, setTopic] = useState("把外部知识库与博主思维吸收成自我进化 AI 驾驶舱");
  const [personalAngle, setPersonalAngle] = useState(
    "我把 Harness Engineering、Agent Skill 与高价值 X 博主洞察直接接进了自己的本地 SQLite 驾驶舱（86+ 真实节点、177 项单测、五维发布验证），彻底告别收集癖和 AI 空话。"
  );

  const initialComposed = useMemo(() => {
    const chosenNodes = nodes.filter((n) => defaultNodeIds.includes(n.id));
    const st = xPosts[0];
    return composeEvolvedDraft({
      topic: "把外部知识库与博主思维吸收成自我进化 AI 驾驶舱",
      platform: "x_thread",
      nodes: chosenNodes,
      styleSource: st
        ? {
            authorHandle: st.authorHandle,
            archetypeLabel: st.styleDna.archetypeLabel,
            dna: st.styleDna,
            sampleHook: st.text.slice(0, 80),
          }
        : null,
      personalAngle:
        "我把 Harness Engineering、Agent Skill 与高价值 X 博主洞察直接接进了自己的本地 SQLite 驾驶舱（86+ 真实节点、177 项单测、五维发布验证），彻底告别收集癖和 AI 空话。",
    });
  }, [nodes, defaultNodeIds, xPosts]);

  const [draftTitle, setDraftTitle] = useState(initialComposed.title);
  const [draftBody, setDraftBody] = useState(initialComposed.body);
  const [evolutionNote, setEvolutionNote] = useState(initialComposed.evolutionSummary);
  const [humanVerified, setHumanVerified] = useState(false);
  const [copiedId, setCopiedId] = useState<number | "draft" | null>(null);

  const selectedStyle = xPosts.find((p) => p.id === selectedStyleId) ?? xPosts[0] ?? null;

  const gateResult = useMemo(() => {
    return evaluatePublishGate({
      title: draftTitle,
      body: draftBody,
      platform,
      linkedNodeIds: pickedNodeIds,
      referenceTexts: xPosts.map((p) => p.text),
      humanVerified,
    });
  }, [draftTitle, draftBody, platform, pickedNodeIds, xPosts, humanVerified]);

  const filteredNodes = useMemo(() => {
    const q = nodeFilter.trim().toLowerCase();
    const sorted = [...nodes].sort((a, b) => b.id - a.id);
    if (!q) return sorted.slice(0, 28);
    return sorted
      .filter(
        (n) =>
          n.title.toLowerCase().includes(q) ||
          n.domain.toLowerCase().includes(q) ||
          n.one_liner.toLowerCase().includes(q)
      )
      .slice(0, 28);
  }, [nodes, nodeFilter]);

  const handleSynthesize = () => {
    const chosen = nodes.filter((n) => pickedNodeIds.includes(n.id));
    if (chosen.length === 0) return;
    const composed = composeEvolvedDraft({
      topic,
      platform,
      nodes: chosen,
      styleSource: selectedStyle
        ? {
            authorHandle: selectedStyle.authorHandle,
            archetypeLabel: selectedStyle.styleDna.archetypeLabel,
            dna: selectedStyle.styleDna,
            sampleHook: selectedStyle.text.slice(0, 80),
          }
        : null,
      personalAngle,
    });
    setDraftTitle(composed.title);
    setDraftBody(composed.body);
    setEvolutionNote(composed.evolutionSummary);
    setHumanVerified(false); // Any regeneration resets human sign-off lock
  };

  const handlePublish = () => {
    if (!gateResult.canPublish) return;
    onPublishAsset({
      title: draftTitle.trim(),
      body: draftBody.trim(),
      platform,
      linkedNodeIds: pickedNodeIds,
      styleRefAuthor: selectedStyle?.authorHandle ?? "self_cockpit",
      gateScore: gateResult.score,
      overlapRatio: gateResult.overlapRatio,
    });
    setHumanVerified(false);
  };

  const copyText = async (text: string, id: number | "draft") => {
    await navigator.clipboard.writeText(text);
    setCopiedId(id);
    setTimeout(() => setCopiedId(null), 1600);
  };

  const downloadMd = (title: string, body: string) => {
    const blob = new Blob([`# ${title}\n\n${body}\n`], { type: "text/markdown;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${title.slice(0, 24).replace(/[^\u4e00-\u9fa5a-zA-Z0-9_-]/g, "_")}.md`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const cardCls = isDark
    ? "rounded-2xl border border-[#1E293B] bg-[#0F172A]/90 text-[#F8FAFC]"
    : "rounded-2xl border border-[#E4E2DC] bg-white text-[#16161D]";
  const inputCls = isDark
    ? "w-full rounded-xl border border-[#334155] bg-[#0B1120] px-3 py-2 text-xs text-[#F8FAFC] outline-none focus:border-[#38BDF8]"
    : "w-full rounded-xl border border-[#E4E2DC] bg-[#F7F6F1] px-3 py-2 text-xs text-[#16161D] outline-none focus:border-[#656BE0]";
  const subCls = isDark ? "text-[#94A3B8]" : "text-[#6B6B76]";

  return (
    <div className="space-y-4">
      {/* Top Evolution Status Banner */}
      <div className={`${cardCls} flex flex-wrap items-center justify-between gap-3 p-4`}>
        <div>
          <div className="flex items-center gap-2 text-sm font-bold">
            <Sparkles size={16} className="text-[#656BE0]" />
            知识进化创作台 · 吸收 → 进化合成 → 五维发布验证闸门
          </div>
          <p className={`mt-0.5 text-xs ${subCls}`}>
            {evolutionNote} · 遵循 Harness 通过状态门控：5 项验证全绿并经人工终审签字后才解锁发布。
          </p>
        </div>
        <div className="flex items-center gap-2 text-[11px]">
          <span className="rounded-full bg-[#656BE0]/15 px-3 py-1 font-semibold text-[#656BE0]">
            已吸收知识 {nodes.length} 节点
          </span>
          <span className="rounded-full bg-[#1F9D6B]/15 px-3 py-1 font-semibold text-[#1F9D6B]">
            已验证发布 {publishedAssets.length} 篇
          </span>
        </div>
      </div>

      {/* 3-Column Sci-Fi Creation & Verification Cockpit */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
        {/* Column 1: Absorbed Knowledge + Style DNA Input (4 cols) */}
        <div className={`${cardCls} space-y-3 p-4 lg:col-span-4`}>
          <div className="text-xs font-bold uppercase tracking-wider text-[#656BE0]">
            STEP 1 · 勾选已吸收的知识与风格基因
          </div>

          <div>
            <label className={`mb-1 block text-[11px] font-medium ${subCls}`}>创作主题</label>
            <input value={topic} onChange={(e) => setTopic(e.target.value)} className={inputCls} />
          </div>

          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className={`mb-1 block text-[11px] font-medium ${subCls}`}>发布平台</label>
              <select
                value={platform}
                onChange={(e) => {
                  setPlatform(e.target.value as PublishPlatform);
                  setHumanVerified(false);
                }}
                className={inputCls}
              >
                <option value="x_thread">X 长推 Thread</option>
                <option value="x_post">X 短推精华</option>
                <option value="wechat">公众号深度长文</option>
                <option value="xiaohongshu">小红书干货笔记</option>
              </select>
            </div>
            <div>
              <label className={`mb-1 block text-[11px] font-medium ${subCls}`}>借鉴博主 Style DNA</label>
              <select
                value={selectedStyle?.id ?? 0}
                onChange={(e) => setSelectedStyleId(Number(e.target.value))}
                className={inputCls}
              >
                {xPosts.map((p) => (
                  <option key={p.id} value={p.id}>
                    @{p.authorHandle} · {p.styleDna.archetypeLabel}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div>
            <label className={`mb-1 block text-[11px] font-medium ${subCls}`}>你的个人实测视角（去 AI 味核心）</label>
            <textarea
              rows={2}
              value={personalAngle}
              onChange={(e) => setPersonalAngle(e.target.value)}
              className={inputCls}
            />
          </div>

          <div>
            <div className="mb-1 flex items-center justify-between">
              <span className={`text-[11px] font-medium ${subCls}`}>
                锚定知识节点（已选 {pickedNodeIds.length}）
              </span>
              <input
                value={nodeFilter}
                onChange={(e) => setNodeFilter(e.target.value)}
                placeholder="筛选 Harness / Skill / 博主..."
                className={`w-40 rounded-lg border px-2 py-0.5 text-[10px] outline-none ${
                  isDark
                    ? "border-[#334155] bg-[#0B1120] text-[#F8FAFC]"
                    : "border-[#E4E2DC] bg-[#F7F6F1] text-[#16161D]"
                }`}
              />
            </div>
            <div className="max-h-48 space-y-1 overflow-y-auto pr-1">
              {filteredNodes.map((n) => {
                const checked = pickedNodeIds.includes(n.id);
                return (
                  <label
                    key={n.id}
                    className={`flex cursor-pointer items-start gap-2 rounded-lg border px-2.5 py-1.5 text-[11px] transition-colors ${
                      checked
                        ? isDark
                          ? "border-[#38BDF8]/60 bg-[#38BDF8]/10"
                          : "border-[#656BE0]/50 bg-[#656BE0]/5"
                        : isDark
                        ? "border-[#1E293B] hover:border-[#334155]"
                        : "border-[#ECEAE4] hover:bg-[#F7F6F1]"
                    }`}
                  >
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={() => {
                        setPickedNodeIds((prev) =>
                          prev.includes(n.id) ? prev.filter((x) => x !== n.id) : [...prev, n.id]
                        );
                        setHumanVerified(false);
                      }}
                      className="mt-0.5"
                    />
                    <div className="min-w-0 flex-1">
                      <div className="truncate font-semibold">{n.title}</div>
                      <div className={`truncate text-[10px] ${subCls}`}>
                        #{n.id} · {n.domain}
                      </div>
                    </div>
                  </label>
                );
              })}
            </div>
          </div>

          <button
            onClick={handleSynthesize}
            disabled={pickedNodeIds.length === 0}
            className="inline-flex w-full items-center justify-center gap-1.5 rounded-xl bg-gradient-to-r from-[#656BE0] to-[#3686E6] px-4 py-2.5 text-xs font-bold text-white shadow-sm hover:opacity-95 disabled:opacity-40"
          >
            <Wand2 size={14} />
            进化合成原创草稿
          </button>
        </div>

        {/* Column 2: Draft Editor (4 cols) */}
        <div className={`${cardCls} flex flex-col space-y-2.5 p-4 lg:col-span-4`}>
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold uppercase tracking-wider text-[#3686E6]">
              STEP 2 · 润色与事实核对草稿
            </span>
            <span className={`text-[10px] ${subCls}`}>{gateResult.wordCount} 字</span>
          </div>

          <input
            value={draftTitle}
            onChange={(e) => {
              setDraftTitle(e.target.value);
              setHumanVerified(false);
            }}
            placeholder="输入发布标题..."
            className={`${inputCls} font-bold`}
          />

          <textarea
            value={draftBody}
            onChange={(e) => {
              setDraftBody(e.target.value);
              setHumanVerified(false);
            }}
            rows={17}
            className={`${inputCls} flex-1 font-mono leading-relaxed`}
          />

          <div className="flex items-center justify-between gap-2">
            <button
              onClick={() => copyText(`${draftTitle}\n\n${draftBody}`, "draft")}
              className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1.5 text-[11px] font-medium ${
                isDark ? "border-[#334155] hover:bg-[#1E293B]" : "border-[#E4E2DC] hover:bg-[#F3F2EE]"
              }`}
            >
              {copiedId === "draft" ? <Check size={12} className="text-[#1F9D6B]" /> : <Copy size={12} />}
              {copiedId === "draft" ? "已复制草稿" : "复制草稿"}
            </button>
            <button
              onClick={() => downloadMd(draftTitle, draftBody)}
              className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1.5 text-[11px] font-medium ${
                isDark ? "border-[#334155] hover:bg-[#1E293B]" : "border-[#E4E2DC] hover:bg-[#F3F2EE]"
              }`}
            >
              <Download size={12} />
              导出 Markdown
            </button>
          </div>
        </div>

        {/* Column 3: Pre-Publish 5-Gate Verification Lock (4 cols) */}
        <div className={`${cardCls} flex flex-col justify-between space-y-3 p-4 lg:col-span-4`}>
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold uppercase tracking-wider text-[#1F9D6B]">
                STEP 3 · 发布前五维验证闸门
              </span>
              <span
                className={`rounded-full px-2.5 py-0.5 text-[11px] font-bold ${
                  gateResult.canPublish
                    ? "bg-[#1F9D6B]/15 text-[#1F9D6B]"
                    : "bg-[#E05A5A]/15 text-[#E05A5A]"
                }`}
              >
                {gateResult.score} / 100
              </span>
            </div>

            <div className="space-y-2">
              {gateResult.checks.map((ck) => (
                <div
                  key={ck.id}
                  className={`rounded-xl border p-2.5 text-[11px] ${
                    ck.passed
                      ? isDark
                        ? "border-[#1F9D6B]/40 bg-[#1F9D6B]/10"
                        : "border-[#1F9D6B]/30 bg-[#1F9D6B]/5"
                      : isDark
                      ? "border-[#E05A5A]/40 bg-[#E05A5A]/10"
                      : "border-[#E05A5A]/30 bg-[#E05A5A]/5"
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="flex items-center gap-1.5 font-semibold">
                      {ck.passed ? (
                        <CheckCircle2 size={13} className="text-[#1F9D6B]" />
                      ) : (
                        <ShieldAlert size={13} className="text-[#E05A5A]" />
                      )}
                      {ck.label}
                    </span>
                    {ck.metric && (
                      <span className="font-mono text-[10px] font-bold opacity-80">{ck.metric}</span>
                    )}
                  </div>
                  <p className={`mt-1 text-[10.5px] leading-snug ${subCls}`}>{ck.detail}</p>
                </div>
              ))}
            </div>
          </div>

          <div className="space-y-2.5 border-t border-current/10 pt-3">
            <label className="flex cursor-pointer items-start gap-2 rounded-xl border border-[#656BE0]/30 bg-[#656BE0]/5 p-2.5 text-[11px]">
              <input
                type="checkbox"
                checked={humanVerified}
                onChange={(e) => setHumanVerified(e.target.checked)}
                className="mt-0.5"
              />
              <span>
                <strong>人工终审签字：</strong>我已通读正文、核实引用知识与数据准确无误，并确认不包含未脱敏隐私。
              </span>
            </label>

            <button
              onClick={handlePublish}
              disabled={!gateResult.canPublish}
              className={`inline-flex w-full items-center justify-center gap-2 rounded-xl px-4 py-2.5 text-xs font-bold transition-all ${
                gateResult.canPublish
                  ? "bg-[#1F9D6B] text-white shadow-md hover:opacity-95"
                  : isDark
                  ? "cursor-not-allowed bg-[#1E293B] text-[#64748B]"
                  : "cursor-not-allowed bg-[#E4E2DC] text-[#6B6B76]"
              }`}
            >
              {gateResult.canPublish ? <Unlock size={14} /> : <Lock size={14} />}
              {gateResult.canPublish ? "验证全部通过 · 确认发布并锁定资产" : "需 5 项验证全绿方可解锁发布"}
            </button>
          </div>
        </div>
      </div>

      {/* Published & Locked Assets Vault */}
      <div className={`${cardCls} p-4`}>
        <div className="mb-3 flex items-center justify-between">
          <div className="flex items-center gap-1.5 text-xs font-bold">
            <ShieldCheck size={15} className="text-[#1F9D6B]" />
            已通过五维验证的发布资产库（{publishedAssets.length}）
          </div>
          <span className={`text-[10.5px] ${subCls}`}>发布后自动锁定不可篡改，并写入 3D 驾驶舱遥测事件流</span>
        </div>

        {publishedAssets.length === 0 ? (
          <div className={`rounded-xl border border-dashed py-6 text-center text-xs ${subCls}`}>
            尚无已发布资产——在上方核对草稿并勾选「人工终审签字」，通过 5 项校验即可一键锁定发布！
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
            {publishedAssets.map((a) => (
              <div
                key={a.id}
                className={`rounded-xl border p-3 text-xs ${
                  isDark ? "border-[#1E293B] bg-[#0B1120]" : "border-[#E4E2DC] bg-[#F7F6F1]"
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="font-bold">{a.title}</div>
                  <span className="shrink-0 rounded-full bg-[#1F9D6B]/15 px-2 py-0.5 text-[10px] font-bold text-[#1F9D6B]">
                    <Send size={9} className="mr-1 inline" />
                    LOCKED · {a.gateScore}分
                  </span>
                </div>
                <div className={`mt-1 flex flex-wrap gap-2 text-[10px] ${subCls}`}>
                  <span>平台: {a.platform}</span>
                  <span>锚定 {a.linkedNodeIds.length} 知识节点</span>
                  <span>原创度 {((1 - a.overlapRatio) * 100).toFixed(0)}%</span>
                  <span>{a.publishedAt.slice(0, 16).replace("T", " ")}</span>
                </div>
                <pre className="mt-2 max-h-28 overflow-y-auto whitespace-pre-wrap rounded-lg bg-black/5 p-2 font-mono text-[10.5px] leading-relaxed">
                  {a.body}
                </pre>
                <div className="mt-2 flex items-center gap-2">
                  <button
                    onClick={() => copyText(`${a.title}\n\n${a.body}`, a.id)}
                    className="inline-flex items-center gap-1 rounded-lg border border-current/15 px-2.5 py-1 text-[10.5px] font-medium hover:opacity-80"
                  >
                    {copiedId === a.id ? <Check size={11} className="text-[#1F9D6B]" /> : <Copy size={11} />}
                    {copiedId === a.id ? "已复制" : "一键复制发布"}
                  </button>
                  <button
                    onClick={() => downloadMd(a.title, a.body)}
                    className="inline-flex items-center gap-1 rounded-lg border border-current/15 px-2.5 py-1 text-[10.5px] font-medium hover:opacity-80"
                  >
                    <FileText size={11} />
                    导出 .md
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
