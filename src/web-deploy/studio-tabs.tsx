import React, { useRef, useState } from "react";
import { Radio, GitBranch, FolderUp, Wand2, Copy, Check, ShieldAlert, Sparkles, Plus } from "lucide-react";
import { analyzePostStyle, composeRemixedDraft, type StyleDna } from "@/lib/collectors/style-analyzer";
import { analyzeExternalKbDocs, parseGithubRepoUrl, type KbAbsorptionReport } from "@/lib/absorber/kb-diff";
import type { FullNode } from "./browser-pipeline";

export interface BrowserXPost {
  id: number;
  authorHandle: string;
  url: string;
  text: string;
  styleDna: StyleDna;
  relevanceScore: number;
  createdAt: string;
}

export interface BrowserAbsorbedKb {
  id: number;
  name: string;
  sourceUri: string;
  report: KbAbsorptionReport;
  createdAt: string;
}

export function XStyleRadarTab({
  posts,
  nodes,
  onAddPost,
}: {
  posts: BrowserXPost[];
  nodes: FullNode[];
  onAddPost: (author: string, url: string, text: string) => void;
}) {
  const [urlInput, setUrlInput] = useState("");
  const [authorInput, setAuthorInput] = useState("");
  const [textInput, setTextInput] = useState("");
  const [fetching, setFetching] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);

  // Remix panel
  const [selectedPost, setSelectedPost] = useState<BrowserXPost | null>(posts[0] ?? null);
  const [topicTitle, setTopicTitle] = useState("把个人 AI 知识库改造成真实数据驾驶舱");
  const [platform, setPlatform] = useState<"x_thread" | "x_post" | "xhs">("x_thread");
  const [pickedNodeIds, setPickedNodeIds] = useState<number[]>(nodes.slice(0, 4).map((n) => n.id));
  const [generated, setGenerated] = useState<{ title: string; hook: string; body: string } | null>(null);
  const [copied, setCopied] = useState(false);

  const fetchFromPublicUrl = async () => {
    const m = urlInput.trim().match(/(?:x\.com|twitter\.com)\/([A-Za-z0-9_]{1,20})\/status\/(\d{6,25})/i);
    if (!m) {
      setMsg("请输入完整 X 帖子链接（如 https://x.com/user/status/123456...）");
      return;
    }
    setFetching(true);
    setMsg(null);
    try {
      const res = await fetch(`https://api.fxtwitter.com/${m[1]}/status/${m[2]}`);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = await res.json();
      const text = data?.tweet?.text;
      if (!text) throw new Error("公开接口未返回正文");
      onAddPost(m[1], `https://x.com/${m[1]}/status/${m[2]}`, text);
      setUrlInput("");
      setMsg(`已实时采集 @${m[1]} 帖子并完成 Style DNA 风格拆解！`);
    } catch {
      setMsg("浏览器跨域或该帖受限，请直接将帖子正文粘贴到下方输入框，一样秒拆 Style DNA！");
    } finally {
      setFetching(false);
    }
  };

  const handleManualAnalyze = () => {
    if (!textInput.trim()) return;
    onAddPost(authorInput.trim() || "x_creator", urlInput.trim(), textInput.trim());
    setTextInput("");
    setMsg("已完成 Style DNA 拆解并写入本地风格指纹库！");
  };

  const handleRemix = (post: BrowserXPost) => {
    setSelectedPost(post);
    const chosen = nodes.filter((n) => pickedNodeIds.includes(n.id));
    const draft = composeRemixedDraft({
      styleSourceAuthor: post.authorHandle,
      styleDna: post.styleDna,
      topicTitle: topicTitle.trim() || "AI 实战拆解",
      knowledgePoints: chosen.map((n) => ({
        title: n.title,
        oneLiner: n.one_liner,
        sourceRef: n.source_ref,
      })),
      platform,
    });
    setGenerated(draft);
  };

  const copyDraft = async () => {
    if (!generated) return;
    await navigator.clipboard.writeText(generated.body);
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  };

  return (
    <div className="space-y-4">
      {msg && (
        <div className="rounded-xl border border-[#6E6FE0]/30 bg-[#6E6FE0]/10 px-3.5 py-2 text-xs text-[#16161D]">
          {msg}
        </div>
      )}

      {/* Collector Box */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <div className="rounded-2xl border border-[#E4E2DC] bg-white p-4">
          <div className="mb-2 flex items-center gap-1.5 text-sm font-bold">
            <Radio size={15} className="text-[#9B6BD6]" />
            采集 X 爆款帖子 · 自动拆解 Style DNA 风格指纹
          </div>
          <div className="flex gap-2">
            <input
              value={urlInput}
              onChange={(e) => setUrlInput(e.target.value)}
              placeholder="粘贴 X 链接：https://x.com/0xzouzou/status/..."
              className="flex-1 rounded-lg border border-[#E4E2DC] px-3 py-1.5 text-xs outline-none focus:border-[#16161D]"
            />
            <button
              onClick={fetchFromPublicUrl}
              disabled={fetching || !urlInput.trim()}
              className="rounded-lg bg-[#6E6FE0] px-3.5 py-1.5 text-xs font-medium text-white disabled:opacity-50"
            >
              {fetching ? "采集中..." : "链接采集"}
            </button>
          </div>

          <div className="mt-3 border-t border-[#F3F2EE] pt-3">
            <div className="mb-1.5 flex items-center gap-2">
              <input
                value={authorInput}
                onChange={(e) => setAuthorInput(e.target.value)}
                placeholder="@博主名（如 0xzouzou）"
                className="w-44 rounded-lg border border-[#E4E2DC] px-2.5 py-1 text-xs"
              />
              <span className="text-[11px] text-[#6B6B76]">或直接粘贴任意 X 帖子原文秒拆风格骨架</span>
            </div>
            <textarea
              rows={3}
              value={textInput}
              onChange={(e) => setTextInput(e.target.value)}
              placeholder="粘贴你想参考的爆款帖子全文..."
              className="w-full rounded-lg border border-[#E4E2DC] p-2.5 text-xs outline-none focus:border-[#16161D]"
            />
            <button
              onClick={handleManualAnalyze}
              disabled={!textInput.trim()}
              className="mt-2 inline-flex items-center gap-1.5 rounded-lg bg-[#16161D] px-3.5 py-1.5 text-xs font-medium text-white disabled:opacity-40"
            >
              <Plus size={13} /> 提取 Style DNA 并加入参考库
            </button>
          </div>
        </div>

        {/* Remix Workbench */}
        <div className="rounded-2xl border border-[#E4E2DC] bg-white p-4">
          <div className="mb-2 flex items-center gap-1.5 text-sm font-bold">
            <Wand2 size={15} className="text-[#1F9D6B]" />
            风格融合二创工坊（参考节奏骨架 + 注入你自己的真实知识）
          </div>
          <div className="space-y-2.5 text-xs">
            <div className="flex flex-wrap gap-2">
              <input
                value={topicTitle}
                onChange={(e) => setTopicTitle(e.target.value)}
                placeholder="输入你要创作的原创主题..."
                className="flex-1 rounded-lg border border-[#E4E2DC] px-3 py-1.5"
              />
              <select
                value={platform}
                onChange={(e) => setPlatform(e.target.value as typeof platform)}
                className="rounded-lg border border-[#E4E2DC] bg-[#F3F2EE] px-2.5 py-1.5"
              >
                <option value="x_thread">X 长推 Thread</option>
                <option value="x_post">X 单帖</option>
                <option value="xhs">小红书科普</option>
              </select>
            </div>
            <div>
              <div className="mb-1 text-[11px] text-[#6B6B76]">勾选注入的真实知识点（{pickedNodeIds.length}/6）</div>
              <div className="flex max-h-24 flex-wrap gap-1.5 overflow-auto rounded-lg border border-[#E4E2DC] p-2">
                {nodes.slice(0, 24).map((n) => {
                  const active = pickedNodeIds.includes(n.id);
                  return (
                    <button
                      key={n.id}
                      onClick={() =>
                        setPickedNodeIds((prev) =>
                          active ? prev.filter((id) => id !== n.id) : [...prev, n.id].slice(0, 6)
                        )
                      }
                      className={`rounded-full px-2 py-0.5 text-[10.5px] transition-colors ${
                        active ? "bg-[#16161D] text-white" : "bg-[#F3F2EE] text-[#6B6B76] hover:text-[#16161D]"
                      }`}
                    >
                      {n.title.slice(0, 22)}
                    </button>
                  );
                })}
              </div>
            </div>
            {selectedPost && (
              <button
                onClick={() => handleRemix(selectedPost)}
                className="inline-flex items-center gap-1.5 rounded-lg bg-[#1F9D6B] px-3.5 py-1.5 font-medium text-white hover:opacity-90"
              >
                <Sparkles size={13} /> 套用 @{selectedPost.authorHandle} 的「{selectedPost.styleDna.archetypeLabel}」生成二创草稿
              </button>
            )}
          </div>
        </div>
      </div>

      {generated && (
        <div className="rounded-2xl border border-[#1F9D6B]/40 bg-white p-4">
          <div className="mb-2 flex items-center justify-between">
            <div className="text-xs font-bold text-[#1F9D6B]">已生成原创融合草稿：{generated.title}</div>
            <button
              onClick={copyDraft}
              className="inline-flex items-center gap-1 rounded-lg border border-[#E4E2DC] px-2.5 py-1 text-xs hover:bg-[#F3F2EE]"
            >
              {copied ? <Check size={12} className="text-[#1F9D6B]" /> : <Copy size={12} />}
              {copied ? "已复制" : "一键复制全文"}
            </button>
          </div>
          <pre className="max-h-72 overflow-auto whitespace-pre-wrap rounded-xl bg-[#F3F2EE] p-3 text-xs leading-5 text-[#16161D]">
            {generated.body}
          </pre>
        </div>
      )}

      {/* Style DNA Library */}
      <div className="grid grid-cols-1 gap-3 lg:grid-cols-2">
        {posts.map((p) => (
          <div
            key={p.id}
            className={`rounded-2xl border bg-white p-4 transition-colors ${
              selectedPost?.id === p.id ? "border-[#6E6FE0] ring-1 ring-[#6E6FE0]/30" : "border-[#E4E2DC]"
            }`}
          >
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <span className="font-mono text-xs font-bold">@{p.authorHandle}</span>
                <span className="rounded-full bg-[#6E6FE0]/15 px-2 py-0.5 text-[10px] font-semibold text-[#6E6FE0]">
                  {p.styleDna.archetypeLabel}
                </span>
              </div>
              <span className="rounded-full bg-[#1F9D6B]/15 px-2 py-0.5 font-mono text-[10px] font-semibold text-[#1F9D6B]">
                结构分 {p.styleDna.viralScore}/100
              </span>
            </div>
            <p className="mt-2 line-clamp-4 whitespace-pre-wrap text-xs leading-5 text-[#16161D]/85">{p.text}</p>
            <div className="mt-2.5 rounded-xl bg-[#F3F2EE] p-2.5 text-[11px]">
              <div className="flex flex-wrap gap-1.5">
                {p.styleDna.toneTags.map((t) => (
                  <span key={t} className="rounded bg-white px-1.5 py-0.5 text-[10px] text-[#6B6B76]">
                    {t}
                  </span>
                ))}
                <span className="ml-auto font-mono text-[10px] text-[#6B6B76]">
                  短句率 {p.styleDna.rhythm.shortLineRatio}% · 清单 {p.styleDna.rhythm.listItemCount} 项
                </span>
              </div>
              <div className="mt-1.5 space-y-0.5 text-[10.5px] text-[#6B6B76]">
                {p.styleDna.reusableBlueprint.slice(0, 3).map((b, i) => (
                  <div key={i}>{b}</div>
                ))}
              </div>
            </div>
            <div className="mt-2.5 flex justify-end">
              <button
                onClick={() => handleRemix(p)}
                className="inline-flex items-center gap-1 rounded-lg bg-[#16161D] px-3 py-1.5 text-xs font-medium text-white hover:opacity-90"
              >
                <Wand2 size={12} /> 选用此风格融合创作
              </button>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

export function ExternalKbAbsorberTab({
  kbs,
  nodes,
  onAbsorbed,
  onCommitInsight,
}: {
  kbs: BrowserAbsorbedKb[];
  nodes: FullNode[];
  onAbsorbed: (kb: BrowserAbsorbedKb) => void;
  onCommitInsight: (title: string, summary: string, domain: string, sourceUri: string) => void;
}) {
  const [repoUrl, setRepoUrl] = useState("https://github.com/google-gemini/demolab");
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const folderRef = useRef<HTMLInputElement | null>(null);

  const runAnalysis = (name: string, sourceUri: string, docs: Array<{ path: string; content: string }>) => {
    const report = analyzeExternalKbDocs(
      name,
      docs,
      nodes.map((n) => ({ id: n.id, slug: n.slug, title: n.title, domain: n.domain, one_liner: n.one_liner }))
    );
    const entry: BrowserAbsorbedKb = {
      id: Date.now(),
      name,
      sourceUri,
      report,
      createdAt: new Date().toISOString(),
    };
    onAbsorbed(entry);
    setNotice(
      `外部知识库「${name}」吸收完成：分析 ${report.totalDocs} 篇，发现 +${report.newInsightsCount} 条全新增量，${report.overlapCount} 条已有重合，${report.blockedCount} 条隐私拦截！`
    );
  };

  const absorbGithubInBrowser = async () => {
    const parsed = parseGithubRepoUrl(repoUrl);
    if (!parsed) {
      setNotice("请输入合法的公开 GitHub 仓库链接，例如 https://github.com/google-gemini/demolab");
      return;
    }
    setBusy(true);
    setNotice(null);
    try {
      const docs: Array<{ path: string; content: string }> = [];
      let candidatePaths: string[] = ["README.md"];
      let branch = "main";
      try {
        const repoRes = await fetch(`https://api.github.com/repos/${parsed.owner}/${parsed.repo}`);
        if (repoRes.ok) {
          const rj = await repoRes.json();
          if (rj.default_branch) branch = rj.default_branch;
          const treeRes = await fetch(
            `https://api.github.com/repos/${parsed.owner}/${parsed.repo}/git/trees/${encodeURIComponent(branch)}?recursive=1`
          );
          if (treeRes.ok) {
            const tj = await treeRes.json();
            candidatePaths = (tj.tree ?? [])
              .filter(
                (x: { type: string; path: string; size?: number }) =>
                  x.type === "blob" && /\.md$/i.test(x.path) && (x.size ?? 0) <= 200_000
              )
              .slice(0, 8)
              .map((x: { path: string }) => x.path);
          }
        }
      } catch {
        /* fallback to README.md */
      }

      for (const p of candidatePaths) {
        try {
          const r = await fetch(`https://raw.githubusercontent.com/${parsed.owner}/${parsed.repo}/${branch}/${p}`);
          if (r.ok) {
            const txt = await r.text();
            if (txt.trim()) docs.push({ path: p, content: txt });
          }
        } catch {
          /* skip */
        }
      }
      if (docs.length === 0) throw new Error("未能读取到公开 Markdown 文件（可能是私有库或 API 限流）");
      runAnalysis(`${parsed.owner}/${parsed.repo}`, parsed.canonicalUrl, docs);
    } catch (err) {
      setNotice(`吸收提示：${err instanceof Error ? err.message : String(err)}`);
    } finally {
      setBusy(false);
    }
  };

  const absorbFolderInBrowser = async (files: File[]) => {
    const mdFiles = files.filter((f) => /\.(md|markdown|txt)$/i.test(f.name)).slice(0, 30);
    if (mdFiles.length === 0) {
      setNotice("所选文件夹中未找到 .md / .txt 文件");
      return;
    }
    setBusy(true);
    try {
      const docs: Array<{ path: string; content: string }> = [];
      for (const f of mdFiles) {
        const rel = (f as File & { webkitRelativePath?: string }).webkitRelativePath || f.name;
        docs.push({ path: rel, content: await f.text() });
      }
      const kbName = docs[0].path.split("/")[0] || "外部笔记文件夹";
      runAnalysis(kbName, `folder://${kbName}`, docs);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-4">
      {notice && (
        <div className="rounded-xl border border-[#1F9D6B]/30 bg-[#1F9D6B]/10 px-3.5 py-2 text-xs text-[#16161D]">
          {notice}
        </div>
      )}

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <div className="rounded-2xl border border-[#E4E2DC] bg-white p-4">
          <div className="mb-2 flex items-center gap-1.5 text-sm font-bold">
            <GitBranch size={15} className="text-[#3E8EE6]" />
            在线吸收任意公开 GitHub 知识库 / Skill 仓库
          </div>
          <div className="flex gap-2">
            <input
              value={repoUrl}
              onChange={(e) => setRepoUrl(e.target.value)}
              placeholder="https://github.com/owner/repo"
              className="flex-1 rounded-lg border border-[#E4E2DC] px-3 py-1.5 text-xs outline-none focus:border-[#16161D]"
            />
            <button
              onClick={absorbGithubInBrowser}
              disabled={busy || !repoUrl.trim()}
              className="rounded-lg bg-[#16161D] px-3.5 py-1.5 text-xs font-medium text-white disabled:opacity-50"
            >
              {busy ? "吸收比对中..." : "一键吸收"}
            </button>
          </div>
          <p className="mt-2 text-[11px] text-[#6B6B76]">
            实时拉取目标仓库的 Markdown 文档，自动与你现有的 {nodes.length} 个知识点做差异比对（NEW_INSIGHT vs OVERLAP）。
          </p>
        </div>

        <div className="rounded-2xl border border-[#E4E2DC] bg-white p-4">
          <div className="mb-2 flex items-center gap-1.5 text-sm font-bold">
            <FolderUp size={15} className="text-[#1F9D6B]" />
            整包接收别人的知识库文件夹（Obsidian / Markdown 合集）
          </div>
          <input
            ref={folderRef}
            type="file"
            multiple
            // @ts-expect-error webkitdirectory supported in modern browsers
            webkitdirectory=""
            className="hidden"
            onChange={(e) => {
              if (e.target.files) absorbFolderInBrowser(Array.from(e.target.files));
              e.target.value = "";
            }}
          />
          <button
            onClick={() => folderRef.current?.click()}
            disabled={busy}
            className="mt-1 inline-flex items-center gap-2 rounded-lg border border-dashed border-[#E4E2DC] px-4 py-2 text-xs font-medium hover:bg-[#F3F2EE]"
          >
            <FolderUp size={14} /> 选择整个文件夹直接清洗吸收
          </button>
        </div>
      </div>

      {/* Absorbed Reports */}
      {kbs.length === 0 ? (
        <div className="rounded-2xl border border-[#E4E2DC] bg-white py-10 text-center text-xs text-[#6B6B76]">
          点击上方「一键吸收」即可拉取公开 GitHub 仓库或导入本地笔记文件夹，自动生成知识差异吸收矩阵。
        </div>
      ) : (
        <div className="space-y-3">
          {kbs.map((kb) => (
            <div key={kb.id} className="rounded-2xl border border-[#E4E2DC] bg-white p-4">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#F3F2EE] pb-2.5">
                <div>
                  <div className="text-sm font-bold">{kb.name}</div>
                  <div className="font-mono text-[10.5px] text-[#6B6B76]">{kb.sourceUri}</div>
                </div>
                <div className="flex gap-2 font-mono text-[11px]">
                  <span className="rounded-full bg-[#1F9D6B]/15 px-2.5 py-0.5 font-semibold text-[#1F9D6B]">
                    +{kb.report.newInsightsCount} NEW_INSIGHT
                  </span>
                  <span className="rounded-full bg-[#F3F2EE] px-2.5 py-0.5 text-[#6B6B76]">
                    {kb.report.overlapCount} OVERLAP
                  </span>
                  {kb.report.blockedCount > 0 && (
                    <span className="rounded-full bg-[#D2463C]/15 px-2.5 py-0.5 text-[#D2463C]">
                      {kb.report.blockedCount} BLOCKED
                    </span>
                  )}
                </div>
              </div>

              <div className="mt-2 divide-y divide-[#F3F2EE] text-xs">
                {kb.report.docs.map((d, i) => (
                  <div key={i} className="flex flex-wrap items-center justify-between gap-2 py-2">
                    <div>
                      <div className="font-semibold">{d.title}</div>
                      <div className="font-mono text-[10.5px] text-[#6B6B76]">
                        {d.path} · 清洗 -{d.savedPct}%
                        {d.overlapWith ? ` · 与「${d.overlapWith.title}」重合 (${d.overlapWith.similarity})` : ""}
                      </div>
                    </div>
                    <div className="flex items-center gap-2">
                      <span
                        className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 font-mono text-[10px] font-semibold ${
                          d.classification === "NEW_INSIGHT"
                            ? "bg-[#1F9D6B]/15 text-[#1F9D6B]"
                            : d.classification === "BLOCKED"
                            ? "bg-[#D2463C]/15 text-[#D2463C]"
                            : "bg-[#F3F2EE] text-[#6B6B76]"
                        }`}
                      >
                        {d.classification === "BLOCKED" && <ShieldAlert size={11} />}
                        {d.classification}
                        {d.score ? ` · ${d.score.total}` : ""}
                      </span>
                      {d.classification === "NEW_INSIGHT" && (
                        <button
                          onClick={() =>
                            onCommitInsight(
                              d.title,
                              d.meta?.summary || d.title,
                              d.meta?.tags?.[0] || "agent",
                              kb.sourceUri
                            )
                          }
                          className="rounded-lg bg-[#16161D] px-2.5 py-1 text-[11px] font-medium text-white hover:opacity-90"
                        >
                          吸收进 3D 图谱
                        </button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
