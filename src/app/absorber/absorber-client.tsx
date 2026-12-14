"use client";

import { useRef, useState } from "react";
import Link from "next/link";
import { GitBranch, FolderUp, Sparkles, ArrowRight, ShieldAlert } from "lucide-react";
import { safeJsonParse } from "@/lib/safe-json";
import type { AbsorbedKbRow } from "@/lib/absorber/kb-absorber";

interface CompactReport {
  topConcepts?: string[];
  docs?: Array<{
    path: string;
    title: string;
    classification: "NEW_INSIGHT" | "OVERLAP" | "BLOCKED";
    savedPct: number;
    overlapWith?: { title: string; similarity: number };
    score?: { total: number };
  }>;
}

export function AbsorberClient({ initialItems }: { initialItems: AbsorbedKbRow[] }) {
  const [items, setItems] = useState<AbsorbedKbRow[]>(initialItems);
  const [repoUrl, setRepoUrl] = useState("");
  const [maxFiles, setMaxFiles] = useState(10);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [selectedId, setSelectedId] = useState<number | null>(initialItems[0]?.id ?? null);
  const folderRef = useRef<HTMLInputElement | null>(null);

  const refresh = async () => {
    const res = await fetch("/api/absorber", { cache: "no-store" });
    if (res.ok) {
      const data = await res.json();
      setItems(data.items ?? []);
      if (data.items?.[0]) setSelectedId(data.items[0].id);
    }
  };

  const absorbGithub = async () => {
    if (!repoUrl.trim()) return;
    setBusy(true);
    setNotice(null);
    try {
      const res = await fetch("/api/absorber", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "absorb_github", url: repoUrl.trim(), maxFiles }),
      });
      const data = await res.json();
      if (!res.ok) setNotice(`吸收失败：${data.error}`);
      else {
        setRepoUrl("");
        setNotice(
          `吸收完成：分析 ${data.report?.totalDocs} 篇文档，发现 ${data.report?.newInsightsCount} 条全新增量（已自动送入复核台 ${data.stagedCount} 篇）、识别 ${data.report?.overlapCount} 条已有重合`
        );
        await refresh();
      }
    } finally {
      setBusy(false);
    }
  };

  const absorbFolder = async (files: File[]) => {
    const mdFiles = files.filter((f) => /\.(md|markdown|txt)$/i.test(f.name));
    if (mdFiles.length === 0) {
      setNotice("所选文件夹中没有 .md 或 .txt 文档");
      return;
    }
    setBusy(true);
    setNotice(null);
    try {
      const fd = new FormData();
      const firstPath = (mdFiles[0] as File & { webkitRelativePath?: string }).webkitRelativePath || "";
      const folderName = firstPath.split("/")[0] || "外部知识库";
      fd.append("name", folderName);
      for (const f of mdFiles.slice(0, 40)) fd.append("files", f);
      const res = await fetch("/api/absorber", { method: "POST", body: fd });
      const data = await res.json();
      if (!res.ok) setNotice(`文件夹吸收失败：${data.error}`);
      else {
        setNotice(
          `文件夹「${folderName}」吸收完成：+${data.report?.newInsightsCount} 条新增量（${data.stagedCount} 篇已进复核台），${data.report?.overlapCount} 条重合`
        );
        await refresh();
      }
    } finally {
      setBusy(false);
    }
  };

  const active = items.find((i) => i.id === selectedId) ?? items[0] ?? null;
  const activeReport = active ? safeJsonParse<CompactReport>(active.diff_summary_json, {}) : null;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h1 className="text-xl font-bold">外部知识库一键吸收中心</h1>
          <p className="mt-1 text-xs text-ink-500">
            接收别人的开源教程、GitHub Skill 仓库或 Obsidian 笔记文件夹 → 自动清洗脱敏 → 与你的现有知识库做差异比对（NEW_INSIGHT vs OVERLAP）→ 增量送入复核台吸收。
          </p>
        </div>
        <div className="flex gap-2">
          <Link href="/review" className="inline-flex items-center gap-1 rounded-lg border border-ink-200 px-3 py-1.5 text-xs font-medium dark:border-ink-700">
            去复核台批准吸收 <ArrowRight size={13} />
          </Link>
          <Link href="/telemetry" className="inline-flex items-center gap-1 rounded-lg bg-[#16161D] px-3 py-1.5 text-xs font-medium text-white">
            在驾驶舱看流动
          </Link>
        </div>
      </div>

      {notice && (
        <div className="rounded-xl border border-[#1F9D6B]/30 bg-[#1F9D6B]/10 px-3.5 py-2 text-xs">
          {notice}
        </div>
      )}

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <div className="rounded-2xl border border-ink-200 bg-white p-4 dark:border-ink-800 dark:bg-ink-900">
          <div className="mb-2 flex items-center gap-1.5 text-sm font-semibold">
            <GitBranch size={15} className="text-[#3E8EE6]" />
            方式 1：粘贴公开 GitHub 知识库/教程仓库链接
          </div>
          <div className="flex gap-2">
            <input
              value={repoUrl}
              onChange={(e) => setRepoUrl(e.target.value)}
              placeholder="https://github.com/addyosmani/agent-skills"
              className="flex-1 rounded-lg border border-ink-200 px-3 py-1.5 text-xs dark:border-ink-700 dark:bg-ink-800"
            />
            <select
              value={maxFiles}
              onChange={(e) => setMaxFiles(Number(e.target.value))}
              className="rounded-lg border border-ink-200 px-2 py-1.5 text-xs dark:border-ink-700 dark:bg-ink-800"
            >
              <option value={5}>前 5 篇</option>
              <option value={10}>前 10 篇</option>
              <option value={20}>前 20 篇</option>
            </select>
            <button
              onClick={absorbGithub}
              disabled={busy || !repoUrl.trim()}
              className="rounded-lg bg-[#16161D] px-3.5 py-1.5 text-xs font-medium text-white disabled:opacity-50"
            >
              {busy ? "吸收中..." : "一键吸收"}
            </button>
          </div>
          <p className="mt-2 text-[11px] text-ink-400">
            自动优先扫描 README.md、SKILL.md、docs/、textbooks/ 下的 Markdown，并过滤无关配置与敏感密钥。
          </p>
        </div>

        <div className="rounded-2xl border border-ink-200 bg-white p-4 dark:border-ink-800 dark:bg-ink-900">
          <div className="mb-2 flex items-center gap-1.5 text-sm font-semibold">
            <FolderUp size={15} className="text-[#1F9D6B]" />
            方式 2：整包导入别人的知识库文件夹（Obsidian / Markdown 合集）
          </div>
          <input
            ref={folderRef}
            type="file"
            multiple
            // @ts-expect-error webkitdirectory is supported by Chromium/Edge/Firefox
            webkitdirectory=""
            className="hidden"
            onChange={(e) => {
              if (e.target.files) absorbFolder(Array.from(e.target.files));
              e.target.value = "";
            }}
          />
          <button
            onClick={() => folderRef.current?.click()}
            disabled={busy}
            className="mt-1 inline-flex items-center gap-2 rounded-lg border border-dashed border-ink-300 px-4 py-2.5 text-xs font-medium hover:bg-ink-50 dark:border-ink-700"
          >
            <FolderUp size={14} /> 选择整个知识库文件夹（最多 40 篇 .md/.txt）
          </button>
        </div>
      </div>

      {/* Absorption History + Diff Matrix */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
        <div className="space-y-2 lg:col-span-4">
          <div className="text-xs font-semibold text-ink-500">历史吸收台账（{items.length}）</div>
          {items.length === 0 ? (
            <div className="rounded-xl border border-ink-200 bg-white p-6 text-center text-xs text-ink-400 dark:border-ink-800 dark:bg-ink-900">
              尚未吸收外部知识库
            </div>
          ) : (
            items.map((kb) => (
              <button
                key={kb.id}
                onClick={() => setSelectedId(kb.id)}
                className={`w-full rounded-xl border p-3 text-left text-xs ${
                  active?.id === kb.id
                    ? "border-[#16161D] bg-[#F3F2EE] dark:border-ink-400 dark:bg-ink-800"
                    : "border-ink-200 bg-white dark:border-ink-800 dark:bg-ink-900"
                }`}
              >
                <div className="font-bold">{kb.name}</div>
                <div className="mt-1 flex gap-2 font-mono text-[10.5px]">
                  <span className="text-[#1F9D6B]">+{kb.new_insights_count} NEW</span>
                  <span className="text-ink-400">{kb.overlap_count} OVERLAP</span>
                  {kb.blocked_count > 0 && <span className="text-[#D2463C]">{kb.blocked_count} BLOCKED</span>}
                </div>
              </button>
            ))
          )}
        </div>

        <div className="rounded-2xl border border-ink-200 bg-white p-4 lg:col-span-8 dark:border-ink-800 dark:bg-ink-900">
          {active && activeReport ? (
            <div className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-ink-100 pb-2.5 dark:border-ink-800">
                <div>
                  <div className="text-sm font-bold">{active.name} · 知识差异吸收矩阵</div>
                  <div className="text-[11px] text-ink-400">{active.source_uri}</div>
                </div>
                <span className="inline-flex items-center gap-1 rounded-full bg-[#1F9D6B]/15 px-2.5 py-1 text-xs font-semibold text-[#1F9D6B]">
                  <Sparkles size={12} /> +{active.new_insights_count} 全新增量
                </span>
              </div>

              {(activeReport.topConcepts ?? []).length > 0 && (
                <div className="flex flex-wrap gap-1.5">
                  {activeReport.topConcepts!.map((c) => (
                    <span key={c} className="rounded-full bg-ink-100 px-2 py-0.5 text-[10.5px] dark:bg-ink-800">
                      {c}
                    </span>
                  ))}
                </div>
              )}

              <div className="divide-y divide-ink-100 text-xs dark:divide-ink-800">
                {(activeReport.docs ?? []).map((d, i) => (
                  <div key={i} className="flex flex-wrap items-center justify-between gap-2 py-2">
                    <div>
                      <div className="font-semibold">{d.title}</div>
                      <div className="font-mono text-[10.5px] text-ink-400">
                        {d.path} · 清洗 -{d.savedPct}%
                        {d.overlapWith ? ` · 与「${d.overlapWith.title}」重合 (${d.overlapWith.similarity})` : ""}
                      </div>
                    </div>
                    <span
                      className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 font-mono text-[10px] font-semibold ${
                        d.classification === "NEW_INSIGHT"
                          ? "bg-[#1F9D6B]/15 text-[#1F9D6B]"
                          : d.classification === "BLOCKED"
                          ? "bg-[#D2463C]/15 text-[#D2463C]"
                          : "bg-ink-100 text-ink-500"
                      }`}
                    >
                      {d.classification === "BLOCKED" && <ShieldAlert size={11} />}
                      {d.classification}
                      {d.score ? ` · ${d.score.total}` : ""}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          ) : (
            <div className="py-12 text-center text-xs text-ink-400">选择左侧吸收记录查看知识差异详情</div>
          )}
        </div>
      </div>
    </div>
  );
}
