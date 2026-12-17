import React, { useRef } from "react";
import { Upload, ShieldAlert, Check, X, Search } from "lucide-react";
import { redactText } from "@/lib/pipeline/pii";
import type { ClientStagedItem, FullNode } from "./browser-pipeline";

export interface WorkspaceInspiration {
  id: number;
  text: string;
  linkUrl?: string;
  score: number;
  topLink?: string;
  createdAt: string;
}

const mono = {
  fontFamily: '"JetBrains Mono", "Cascadia Mono", ui-monospace, monospace',
  fontVariantNumeric: "tabular-nums" as const,
};

export function IngestWorkspaceTab({
  stagedItems,
  onFilesSelected,
  onRunSample,
  onGoReview,
  isDark,
}: {
  stagedItems: ClientStagedItem[];
  onFilesSelected: (files: File[]) => void;
  onRunSample: () => void;
  onGoReview: (item: ClientStagedItem) => void;
  isDark: boolean;
}) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const cardCls = isDark
    ? "rounded-2xl border border-[#1E293B] bg-[#0F172A]/90 text-[#F8FAFC]"
    : "rounded-2xl border border-[#E4E2DC] bg-white text-[#16161D]";
  const subCls = isDark ? "text-[#94A3B8]" : "text-[#6B6B76]";

  return (
    <div className="space-y-4">
      <div
        className={`rounded-2xl border-2 border-dashed p-10 text-center ${
          isDark ? "border-[#334155] bg-[#0F172A]/80 text-[#F8FAFC]" : "border-[#E4E2DC] bg-white text-[#16161D]"
        }`}
      >
        <Upload size={28} className={`mx-auto ${subCls}`} />
        <div className="mt-2 text-sm font-semibold">拖拽或选择真实文件，在线运行 9 段确定性清洗管道</div>
        <p className={`mt-1 text-xs ${subCls}`}>
          支持 .md / .txt / .html / .json（单文件上限 2MB）· 与本地 SQLite 引擎共享同一套 clean / pii / structure / score 源码
        </p>
        <input
          ref={fileInputRef}
          type="file"
          multiple
          className="hidden"
          onChange={(e) => {
            if (e.target.files) onFilesSelected(Array.from(e.target.files));
            e.target.value = "";
          }}
        />
        <div className="mt-4 flex flex-wrap items-center justify-center gap-2">
          <button
            onClick={() => fileInputRef.current?.click()}
            className={`rounded-lg px-4 py-2 text-xs font-medium hover:opacity-90 ${
              isDark ? "bg-[#38BDF8] text-[#050814]" : "bg-[#16161D] text-white"
            }`}
          >
            选择本地文件上传
          </button>
          <button
            onClick={onRunSample}
            className={`rounded-lg border px-4 py-2 text-xs font-medium ${
              isDark ? "border-[#334155] hover:bg-[#1E293B]" : "border-[#E4E2DC] hover:bg-[#F3F2EE]"
            }`}
          >
            用示例笔记测试清洗
          </button>
        </div>
      </div>

      <div className={`${cardCls} p-4`}>
        <div className="mb-2 text-sm font-semibold">本会话接入记录（{stagedItems.length}）</div>
        {stagedItems.length === 0 ? (
          <div className={`py-6 text-center text-xs ${subCls}`}>暂无上传记录，上传后会立刻展示清洗压缩率与评分</div>
        ) : (
          <div className={`divide-y text-xs ${isDark ? "divide-[#1E293B]" : "divide-[#F3F2EE]"}`}>
            {stagedItems.map((it) => (
              <div key={it.id} className="flex items-center justify-between py-2.5">
                <div>
                  <div className="font-semibold">
                    #{it.id} · {it.filename}
                  </div>
                  <div className={`text-[11px] ${subCls}`} style={mono}>
                    sha256:{it.sha256.slice(0, 10)} · {it.bytesIn}B → {it.bytesOut}B
                    {it.score ? ` · score ${it.score.total}/100` : ""}
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <span
                    className={`rounded-full px-2 py-0.5 text-[10px] font-semibold uppercase ${
                      it.state === "committed"
                        ? "bg-[#1F9D6B]/15 text-[#1F9D6B]"
                        : it.state === "blocked"
                        ? "bg-[#D2463C]/15 text-[#D2463C]"
                        : "bg-[#3E8EE6]/15 text-[#3E8EE6]"
                    }`}
                  >
                    {it.state}
                  </span>
                  {it.state === "staged" && (
                    <button
                      onClick={() => onGoReview(it)}
                      className={`rounded border px-2 py-0.5 ${
                        isDark ? "border-[#334155] hover:bg-[#1E293B]" : "border-[#E4E2DC] hover:bg-[#F3F2EE]"
                      }`}
                    >
                      去复核
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

export function ReviewWorkspaceTab({
  pendingReview,
  activeReview,
  checkedLinks,
  onSelectReview,
  onToggleLink,
  onApprove,
  onReject,
  isDark,
}: {
  pendingReview: ClientStagedItem[];
  activeReview: ClientStagedItem | null;
  checkedLinks: number[];
  onSelectReview: (item: ClientStagedItem) => void;
  onToggleLink: (nodeId: number, checked: boolean) => void;
  onApprove: (item: ClientStagedItem) => void;
  onReject: (id: number) => void;
  isDark: boolean;
}) {
  const cardCls = isDark
    ? "rounded-2xl border border-[#1E293B] bg-[#0F172A]/90 text-[#F8FAFC]"
    : "rounded-2xl border border-[#E4E2DC] bg-white text-[#16161D]";
  const subCls = isDark ? "text-[#94A3B8]" : "text-[#6B6B76]";
  const preCls = isDark
    ? "h-44 overflow-auto rounded-lg border border-[#334155] bg-[#0B1120] p-2.5 text-[11px] whitespace-pre-wrap"
    : "h-44 overflow-auto rounded-lg border border-[#E4E2DC] bg-[#F3F2EE] p-2.5 text-[11px] whitespace-pre-wrap";

  return (
    <div className={`${cardCls} p-4`}>
      <div className="mb-3 flex items-center justify-between">
        <div>
          <h2 className="text-base font-bold">待入库复核台（人在环中）</h2>
          <p className={`text-xs ${subCls}`}>
            左右对比原文与清洗稿，勾选关联知识点并批准后，新节点与关系将实时长入 3D 拓扑图；高危 PII 拦截项禁止批准。
          </p>
        </div>
        <span className="rounded-full bg-[#3E8EE6]/15 px-2.5 py-1 text-xs font-semibold text-[#3E8EE6]">
          待处理 {pendingReview.length}
        </span>
      </div>

      {pendingReview.length === 0 ? (
        <div className={`py-10 text-center text-xs ${subCls}`}>
          暂无待复核条目，请先在「实时驾驶舱」或「文件清洗台」上传文件。
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
          <div className="space-y-1.5 lg:col-span-4">
            {pendingReview.map((it) => (
              <button
                key={it.id}
                onClick={() => onSelectReview(it)}
                className={`w-full rounded-xl border p-2.5 text-left text-xs ${
                  activeReview?.id === it.id
                    ? isDark
                      ? "border-[#38BDF8] bg-[#1E293B]"
                      : "border-[#16161D] bg-[#F3F2EE]"
                    : isDark
                    ? "border-[#1E293B]"
                    : "border-[#E4E2DC]"
                }`}
              >
                <div className="flex items-center justify-between">
                  <span className="font-semibold">
                    #{it.id} {it.filename}
                  </span>
                  <span
                    className={`rounded px-1.5 py-0.5 text-[10px] font-semibold uppercase ${
                      it.state === "blocked" ? "bg-[#D2463C]/15 text-[#D2463C]" : "bg-[#3E8EE6]/15 text-[#3E8EE6]"
                    }`}
                  >
                    {it.state}
                  </span>
                </div>
                <div className={`mt-1 text-[11px] ${subCls}`} style={mono}>
                  {it.bytesIn}B → {it.bytesOut}B
                </div>
              </button>
            ))}
          </div>

          <div className="space-y-3 lg:col-span-8">
            {activeReview && (
              <>
                {activeReview.piiFindings.length > 0 && (
                  <div className="rounded-xl border border-[#D2463C]/40 bg-[#D2463C]/10 p-3 text-xs text-[#D2463C]">
                    <div className="flex items-center gap-1.5 font-semibold">
                      <ShieldAlert size={14} /> 隐私闸门提示（仅显示类型与行号，不展示原文）
                    </div>
                    <div className="mt-1 flex flex-wrap gap-1.5">
                      {activeReview.piiFindings.map((f, i) => (
                        <span key={i} className="rounded bg-white/90 px-2 py-0.5 text-[11px] text-[#D2463C]">
                          {f.type} ({f.severity}) @ L{f.line}
                        </span>
                      ))}
                    </div>
                  </div>
                )}

                <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                  <div>
                    <div className={`mb-1 text-[11px] font-semibold ${subCls}`}>原文（脱敏预览）</div>
                    <pre className={preCls}>{redactText(activeReview.rawText)}</pre>
                  </div>
                  <div>
                    <div className={`mb-1 text-[11px] font-semibold ${subCls}`}>清洗与结构化稿（cleaned）</div>
                    <pre className={preCls}>{activeReview.cleanedText || "(已被隐私闸门或格式校验拦截)"}</pre>
                  </div>
                </div>

                <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                  <div className={`rounded-lg border p-2.5 text-xs ${isDark ? "border-[#334155]" : "border-[#E4E2DC]"}`}>
                    <div className="mb-1.5 font-semibold">建议关联知识点</div>
                    {activeReview.links.length === 0 ? (
                      <div className={subCls}>暂无高匹配知识点</div>
                    ) : (
                      <div className="space-y-1">
                        {activeReview.links.map((l) => (
                          <label key={l.nodeId} className="flex items-center gap-2">
                            <input
                              type="checkbox"
                              checked={checkedLinks.includes(l.nodeId)}
                              onChange={(e) => onToggleLink(l.nodeId, e.target.checked)}
                            />
                            <span className="truncate">{l.title}</span>
                            <span className={`ml-auto text-[10px] ${subCls}`} style={mono}>
                              {l.score}
                            </span>
                          </label>
                        ))}
                      </div>
                    )}
                  </div>
                  <div className={`rounded-lg border p-2.5 text-xs ${isDark ? "border-[#334155]" : "border-[#E4E2DC]"}`}>
                    <div className="mb-1.5 font-semibold">6 维确定性评分：{activeReview.score?.total ?? 0} / 100</div>
                    <div className="space-y-1 text-[11px]">
                      {(activeReview.score?.dimensions ?? []).map((d) => (
                        <div key={d.label} className="flex justify-between">
                          <span className={subCls}>{d.label}</span>
                          <span style={mono}>
                            {d.score}/{d.max}
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>
                </div>

                <div className="flex items-center gap-2">
                  <button
                    disabled={activeReview.state === "blocked"}
                    onClick={() => onApprove(activeReview)}
                    className="inline-flex items-center gap-1 rounded-lg bg-[#1F9D6B] px-3.5 py-1.5 text-xs font-medium text-white hover:opacity-90 disabled:opacity-40"
                  >
                    <Check size={13} /> 批准入知识库并更新 3D 拓扑
                  </button>
                  <button
                    onClick={() => onReject(activeReview.id)}
                    className="ml-auto inline-flex items-center gap-1 rounded-lg border border-[#D2463C]/40 px-3.5 py-1.5 text-xs font-medium text-[#D2463C] hover:bg-[#D2463C]/10"
                  >
                    <X size={13} /> 拒绝
                  </button>
                </div>
              </>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

export function KnowledgeWorkspaceTab({
  totalCount,
  filteredNodes,
  inspirations,
  searchQ,
  onSearchChange,
  onInspectNode,
  isDark,
}: {
  totalCount: number;
  filteredNodes: FullNode[];
  inspirations: WorkspaceInspiration[];
  searchQ: string;
  onSearchChange: (q: string) => void;
  onInspectNode: (node: FullNode) => void;
  isDark: boolean;
}) {
  const cardCls = isDark
    ? "rounded-xl border border-[#1E293B] bg-[#0F172A]/90 text-[#F8FAFC]"
    : "rounded-xl border border-[#E4E2DC] bg-white text-[#16161D]";
  const subCls = isDark ? "text-[#94A3B8]" : "text-[#6B6B76]";

  return (
    <div className="space-y-3">
      <div className={`${cardCls} flex items-center gap-2 px-3 py-2`}>
        <Search size={14} className={subCls} />
        <input
          value={searchQ}
          onChange={(e) => onSearchChange(e.target.value)}
          placeholder={`搜索真实同步与吸收的 ${totalCount} 个知识点 / 领域 / 实验结论...`}
          className="w-full bg-transparent text-xs outline-none"
        />
      </div>

      {inspirations.length > 0 && (
        <div className={`${cardCls} p-3.5`}>
          <div className="mb-2 text-xs font-semibold">本会话速记灵感（{inspirations.length}）</div>
          <div className="space-y-1.5 text-xs">
            {inspirations.map((sp) => (
              <div
                key={sp.id}
                className={`flex items-center justify-between rounded-lg px-3 py-2 ${
                  isDark ? "bg-[#0B1120]" : "bg-[#F3F2EE]"
                }`}
              >
                <span>{sp.text}</span>
                <span className={`text-[10px] ${subCls}`} style={mono}>
                  score {sp.score} {sp.topLink ? `· → ${sp.topLink}` : ""}
                </span>
              </div>
            ))}
          </div>
        </div>
      )}

      <div className="grid grid-cols-1 gap-2.5 md:grid-cols-2 lg:grid-cols-3">
        {filteredNodes.map((n) => (
          <button
            key={n.id}
            onClick={() => onInspectNode(n)}
            className={`${cardCls} p-3.5 text-left transition-colors ${
              isDark ? "hover:border-[#38BDF8]/60" : "hover:border-[#656BE0]/50"
            }`}
          >
            <div className="flex items-center justify-between gap-2">
              <span
                className={`rounded px-1.5 py-0.5 text-[10px] font-semibold uppercase ${
                  isDark ? "bg-[#1E293B] text-[#94A3B8]" : "bg-[#F3F2EE] text-[#6B6B76]"
                }`}
                style={mono}
              >
                {n.domain}
              </span>
              <span
                className={`rounded-full px-2 py-0.5 text-[9.5px] font-semibold uppercase ${
                  n.confidence === "verified" ? "bg-[#1F9D6B]/15 text-[#1F9D6B]" : "bg-[#9A9AA3]/15 text-[#6B6B76]"
                }`}
                style={mono}
              >
                {n.confidence}
              </span>
            </div>
            <div className="mt-1.5 text-xs font-bold">{n.title}</div>
            <p className={`mt-1 line-clamp-2 text-[11px] ${subCls}`}>{n.one_liner}</p>
            {n.experiment && (
              <div className="mt-2 rounded bg-[#1F9D6B]/10 p-1.5 text-[10px] text-[#1F9D6B]" style={mono}>
                {n.experiment.slice(0, 110)}
              </div>
            )}
          </button>
        ))}
      </div>
    </div>
  );
}
