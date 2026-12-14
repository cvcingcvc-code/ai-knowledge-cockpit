"use client";

import { useState } from "react";
import Link from "next/link";
import { Radio, Sparkles, Plus, RefreshCw, Star, ExternalLink, Wand2 } from "lucide-react";
import { safeJsonParse } from "@/lib/safe-json";
import type { StyleDna } from "@/lib/collectors/style-analyzer";
import type { XPostRow, XWatchSource } from "@/lib/collectors/x-collector";

interface LiteNode {
  id: number;
  slug: string;
  title: string;
}

export function XRadarClient({
  initialPosts,
  initialSources,
  nodes,
}: {
  initialPosts: XPostRow[];
  initialSources: XWatchSource[];
  nodes: LiteNode[];
}) {
  const [posts, setPosts] = useState<XPostRow[]>(initialPosts);
  const [sources, setSources] = useState<XWatchSource[]>(initialSources);
  const [postUrl, setPostUrl] = useState("");
  const [manualAuthor, setManualAuthor] = useState("");
  const [manualText, setManualText] = useState("");
  const [watchHandle, setWatchHandle] = useState("");
  const [watchFeed, setWatchFeed] = useState("");
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);

  // Remix studio modal
  const [remixPost, setRemixPost] = useState<XPostRow | null>(null);
  const [remixTitle, setRemixTitle] = useState("");
  const [remixPlatform, setRemixPlatform] = useState<"x_thread" | "x_post" | "xhs">("x_thread");
  const [selectedNodeIds, setSelectedNodeIds] = useState<number[]>(nodes.slice(0, 3).map((n) => n.id));

  const refresh = async () => {
    const res = await fetch("/api/collectors/x", { cache: "no-store" });
    if (res.ok) {
      const data = await res.json();
      setPosts(data.posts ?? []);
      setSources(data.watchSources ?? []);
    }
  };

  const collectByUrl = async () => {
    if (!postUrl.trim()) return;
    setBusy(true);
    setNotice(null);
    try {
      const res = await fetch("/api/collectors/x", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "collect_url", url: postUrl.trim() }),
      });
      const data = await res.json();
      if (!res.ok) setNotice(`采集提示：${data.error}`);
      else {
        setPostUrl("");
        setNotice(data.duplicate ? "该 X 帖子已采集过（自动去重）" : `采集成功并完成 Style DNA 风格拆解！`);
        await refresh();
      }
    } finally {
      setBusy(false);
    }
  };

  const collectByText = async () => {
    if (!manualText.trim()) return;
    setBusy(true);
    setNotice(null);
    try {
      const res = await fetch("/api/collectors/x", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "collect_text",
          author_handle: manualAuthor.trim() || "x_creator",
          text: manualText.trim(),
        }),
      });
      const data = await res.json();
      if (!res.ok) setNotice(`拆解失败：${data.error}`);
      else {
        setManualText("");
        setNotice(`已入库并提取 Style DNA：${data.styleDna?.archetypeLabel ?? ""}`);
        await refresh();
      }
    } finally {
      setBusy(false);
    }
  };

  const addWatch = async () => {
    if (!watchHandle.trim()) return;
    setBusy(true);
    try {
      const res = await fetch("/api/collectors/x", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "add_watch", handle: watchHandle, feed_url: watchFeed }),
      });
      const data = await res.json();
      if (!res.ok) setNotice(data.error);
      else {
        setWatchHandle("");
        setWatchFeed("");
        setNotice(`已添加监控博主 @${data.source.handle}`);
        await refresh();
      }
    } finally {
      setBusy(false);
    }
  };

  const syncWatch = async () => {
    setBusy(true);
    setNotice(null);
    try {
      const res = await fetch("/api/collectors/x", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "sync_watch" }),
      });
      const data = await res.json();
      setNotice(`同步完成：检查 ${data.sourcesChecked} 个公开源，新增 ${data.inserted} 条，去重 ${data.dropped} 条`);
      await refresh();
    } finally {
      setBusy(false);
    }
  };

  const submitRemix = async () => {
    if (!remixPost) return;
    setBusy(true);
    try {
      const res = await fetch("/api/collectors/x", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "remix",
          xPostId: remixPost.id,
          topicTitle: remixTitle.trim() || "AI 实战深度拆解",
          knowledgeNodeIds: selectedNodeIds,
          platform: remixPlatform,
        }),
      });
      const data = await res.json();
      if (res.ok) {
        setNotice(`已融合生成原创草稿（Content #${data.contentId}），请前往创作工作室精修！`);
        setRemixPost(null);
      } else {
        setNotice(`生成失败：${data.error}`);
      }
    } finally {
      setBusy(false);
    }
  };

  const toggleStar = async (p: XPostRow) => {
    const next = p.status === "starred" ? "collected" : "starred";
    await fetch("/api/collectors/x", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id: p.id, status: next }),
    });
    await refresh();
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h1 className="text-xl font-bold">X 帖子自动采集 & Style DNA 风格实验室</h1>
          <p className="mt-1 text-xs text-ink-500">
            通过公开接口与 RSS 桥接源自动采集 X 有价值帖子，确定性拆解爆款钩子、节奏与可复用蓝图，一键融合你自己的知识库二创。
          </p>
        </div>
        <div className="flex gap-2">
          <button
            onClick={syncWatch}
            disabled={busy}
            className="inline-flex items-center gap-1.5 rounded-lg bg-[#16161D] px-3 py-1.5 text-xs font-medium text-white hover:opacity-90 disabled:opacity-50"
          >
            <RefreshCw size={13} className={busy ? "animate-spin" : ""} />
            一键轮询关注源
          </button>
          <Link
            href="/studio"
            className="inline-flex items-center gap-1.5 rounded-lg border border-ink-200 px-3 py-1.5 text-xs font-medium hover:bg-ink-50 dark:border-ink-700"
          >
            前往创作工作室
          </Link>
        </div>
      </div>

      {notice && (
        <div className="rounded-xl border border-[#1F9D6B]/30 bg-[#1F9D6B]/10 px-3.5 py-2 text-xs">
          {notice}
        </div>
      )}

      {/* 2-column collectors */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <div className="rounded-2xl border border-ink-200 bg-white p-4 dark:border-ink-800 dark:bg-ink-900">
          <div className="mb-2 flex items-center gap-1.5 text-sm font-semibold">
            <Radio size={15} className="text-[#9B6BD6]" />
            方式 1：粘贴 X 帖子链接自动采集（或直接贴原文拆解）
          </div>
          <div className="flex gap-2">
            <input
              value={postUrl}
              onChange={(e) => setPostUrl(e.target.value)}
              placeholder="https://x.com/0xzouzou/status/..."
              className="flex-1 rounded-lg border border-ink-200 px-3 py-1.5 text-xs outline-none dark:border-ink-700 dark:bg-ink-800"
            />
            <button
              onClick={collectByUrl}
              disabled={busy || !postUrl.trim()}
              className="rounded-lg bg-[#6E6FE0] px-3.5 py-1.5 text-xs font-medium text-white disabled:opacity-50"
            >
              抓取拆解
            </button>
          </div>
          <div className="mt-3 border-t border-ink-100 pt-3 dark:border-ink-800">
            <div className="mb-1.5 flex items-center gap-2">
              <input
                value={manualAuthor}
                onChange={(e) => setManualAuthor(e.target.value)}
                placeholder="博主 @handle（选填）"
                className="w-40 rounded-lg border border-ink-200 px-2.5 py-1 text-xs dark:border-ink-700 dark:bg-ink-800"
              />
              <span className="text-[11px] text-ink-400">受限帖子可直接粘贴正文导入</span>
            </div>
            <textarea
              rows={3}
              value={manualText}
              onChange={(e) => setManualText(e.target.value)}
              placeholder="粘贴看中的爆款 X 帖子全文，立即提取 Style DNA 风格指纹..."
              className="w-full rounded-lg border border-ink-200 p-2 text-xs outline-none dark:border-ink-700 dark:bg-ink-800"
            />
            <button
              onClick={collectByText}
              disabled={busy || !manualText.trim()}
              className="mt-2 rounded-lg bg-[#16161D] px-3.5 py-1.5 text-xs font-medium text-white disabled:opacity-50"
            >
              拆解 Style DNA 并入库
            </button>
          </div>
        </div>

        <div className="rounded-2xl border border-ink-200 bg-white p-4 dark:border-ink-800 dark:bg-ink-900">
          <div className="mb-2 flex items-center gap-1.5 text-sm font-semibold">
            <Plus size={15} className="text-[#1F9D6B]" />
            方式 2：关注博主自动监控源（公开 RSSHub / Nitter / RSS 源）
          </div>
          <div className="space-y-2">
            <div className="flex gap-2">
              <input
                value={watchHandle}
                onChange={(e) => setWatchHandle(e.target.value)}
                placeholder="@karpathy / @0xzouzou"
                className="w-44 rounded-lg border border-ink-200 px-2.5 py-1.5 text-xs dark:border-ink-700 dark:bg-ink-800"
              />
              <input
                value={watchFeed}
                onChange={(e) => setWatchFeed(e.target.value)}
                placeholder="公开 RSS 地址（选填，例如 https://rsshub.app/twitter/user/...）"
                className="flex-1 rounded-lg border border-ink-200 px-2.5 py-1.5 text-xs dark:border-ink-700 dark:bg-ink-800"
              />
            </div>
            <button
              onClick={addWatch}
              disabled={busy || !watchHandle.trim()}
              className="rounded-lg border border-ink-200 px-3 py-1.5 text-xs font-medium hover:bg-ink-50 dark:border-ink-700"
            >
              添加到关注列表
            </button>
          </div>

          <div className="mt-3 max-h-36 space-y-1.5 overflow-auto border-t border-ink-100 pt-2.5 text-xs dark:border-ink-800">
            {sources.length === 0 ? (
              <div className="text-ink-400">暂无关注监控源</div>
            ) : (
              sources.map((s) => (
                <div key={s.id} className="flex items-center justify-between rounded-lg bg-ink-50 px-2.5 py-1.5 dark:bg-ink-800">
                  <span className="font-medium">@{s.handle}</span>
                  <span className="truncate px-2 text-[11px] text-ink-400">{s.feed_url || "手动单帖采集"}</span>
                  <span className="text-[10px] text-ink-500">{s.last_status || "待同步"}</span>
                </div>
              ))
            )}
          </div>
        </div>
      </div>

      {/* Collected X Posts + Style DNA Cards */}
      <div className="space-y-3">
        <div className="text-sm font-semibold">已采集的爆款参考与 Style DNA 风格指纹库（{posts.length}）</div>
        {posts.length === 0 ? (
          <div className="rounded-2xl border border-ink-200 bg-white py-10 text-center text-xs text-ink-400 dark:border-ink-800 dark:bg-ink-900">
            还没有采集 X 帖子。在上方粘贴一条爆款帖子链接或正文即可拆解出它的 Style DNA 模板。
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-3 lg:grid-cols-2">
            {posts.map((p) => {
              const dna = safeJsonParse<StyleDna | null>(p.style_dna_json, null);
              const urls = safeJsonParse<string[]>(p.extracted_urls_json, []);
              return (
                <div key={p.id} className="flex flex-col justify-between rounded-2xl border border-ink-200 bg-white p-4 dark:border-ink-800 dark:bg-ink-900">
                  <div>
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <span className="font-mono text-xs font-bold">@{p.author_handle}</span>
                        {dna && (
                          <span className="rounded-full bg-[#6E6FE0]/15 px-2 py-0.5 text-[10px] font-semibold text-[#6E6FE0]">
                            {dna.archetypeLabel}
                          </span>
                        )}
                      </div>
                      <div className="flex items-center gap-1.5">
                        <span className="rounded-full bg-[#1F9D6B]/15 px-2 py-0.5 font-mono text-[10px] font-semibold text-[#1F9D6B]">
                          价值 {p.relevance_score}
                        </span>
                        <button onClick={() => toggleStar(p)} className="p-1 text-ink-400 hover:text-amber-500">
                          <Star size={14} fill={p.status === "starred" ? "currentColor" : "none"} />
                        </button>
                      </div>
                    </div>

                    <p className="mt-2 line-clamp-4 whitespace-pre-wrap text-xs leading-5 text-ink-700 dark:text-ink-200">
                      {p.text}
                    </p>

                    {dna && (
                      <div className="mt-3 rounded-xl bg-ink-50 p-2.5 text-[11px] dark:bg-ink-800/70">
                        <div className="flex flex-wrap gap-1.5">
                          {dna.toneTags.map((t) => (
                            <span key={t} className="rounded bg-white px-1.5 py-0.5 text-[10px] text-ink-600 dark:bg-ink-900 dark:text-ink-300">
                              {t}
                            </span>
                          ))}
                          <span className="ml-auto font-mono text-[10px] text-ink-500">
                            短句率 {dna.rhythm.shortLineRatio}% · 均行 {dna.rhythm.avgLineChars} 字
                          </span>
                        </div>
                        <div className="mt-2 space-y-0.5 text-[10.5px] text-ink-600 dark:text-ink-300">
                          {dna.reusableBlueprint.slice(0, 3).map((b, i) => (
                            <div key={i}>{b}</div>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>

                  <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-ink-100 pt-2.5 text-xs dark:border-ink-800">
                    <div className="flex items-center gap-2 text-[11px] text-ink-400">
                      {urls.length > 0 && <span>含 {urls.length} 个外链/仓库</span>}
                      {p.url && (
                        <a href={p.url} target="_blank" rel="noreferrer" className="inline-flex items-center gap-0.5 hover:text-ink-700">
                          原帖 <ExternalLink size={11} />
                        </a>
                      )}
                    </div>
                    <button
                      onClick={() => {
                        setRemixPost(p);
                        setRemixTitle("");
                      }}
                      className="inline-flex items-center gap-1 rounded-lg bg-[#16161D] px-3 py-1.5 text-xs font-medium text-white hover:opacity-90"
                    >
                      <Wand2 size={12} />
                      套用风格融合创作
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Remix modal */}
      {remixPost && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-ink-950/50 p-4">
          <div className="w-full max-w-lg rounded-2xl border border-ink-200 bg-white p-5 shadow-xl dark:border-ink-700 dark:bg-ink-900">
            <div className="flex items-center gap-2 text-sm font-bold">
              <Sparkles size={15} className="text-[#6E6FE0]" />
              融合创作：借用 @{remixPost.author_handle} 风格骨架 + 注入你的真实知识库
            </div>
            <div className="mt-3 space-y-3 text-xs">
              <div>
                <label className="mb-1 block font-medium">你的原创主题</label>
                <input
                  value={remixTitle}
                  onChange={(e) => setRemixTitle(e.target.value)}
                  placeholder="例如：从零搭建我的真实数据 AI 知识驾驶舱"
                  className="w-full rounded-lg border border-ink-200 px-3 py-1.5 dark:border-ink-700 dark:bg-ink-800"
                />
              </div>
              <div>
                <label className="mb-1 block font-medium">目标平台</label>
                <div className="flex gap-2">
                  {[
                    { id: "x_thread", label: "X 长推 Thread" },
                    { id: "x_post", label: "X 单帖" },
                    { id: "xhs", label: "小红书科普" },
                  ].map((pl) => (
                    <button
                      key={pl.id}
                      onClick={() => setRemixPlatform(pl.id as typeof remixPlatform)}
                      className={`rounded-lg px-3 py-1 ${
                        remixPlatform === pl.id ? "bg-[#16161D] text-white" : "border border-ink-200 dark:border-ink-700"
                      }`}
                    >
                      {pl.label}
                    </button>
                  ))}
                </div>
              </div>
              <div>
                <label className="mb-1 block font-medium">勾选注入的真实知识点（最多 6 条）</label>
                <div className="max-h-40 space-y-1 overflow-auto rounded-lg border border-ink-200 p-2 dark:border-ink-700">
                  {nodes.slice(0, 30).map((n) => (
                    <label key={n.id} className="flex items-center gap-2">
                      <input
                        type="checkbox"
                        checked={selectedNodeIds.includes(n.id)}
                        onChange={(e) =>
                          setSelectedNodeIds((prev) =>
                            e.target.checked ? [...prev, n.id].slice(0, 6) : prev.filter((id) => id !== n.id)
                          )
                        }
                      />
                      <span className="truncate">{n.title}</span>
                    </label>
                  ))}
                </div>
              </div>
            </div>
            <div className="mt-4 flex justify-end gap-2">
              <button onClick={() => setRemixPost(null)} className="rounded-lg border border-ink-200 px-3 py-1.5 text-xs">
                取消
              </button>
              <button
                onClick={submitRemix}
                disabled={busy}
                className="rounded-lg bg-[#6E6FE0] px-4 py-1.5 text-xs font-medium text-white"
              >
                生成草稿到创作工作室
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
