"use client";

import { useCallback, useMemo, useState } from "react";
import Link from "next/link";
import {
  ReactFlow,
  Background,
  Controls,
  MiniMap,
  useNodesState,
  useEdgesState,
  type Node,
  type Edge,
  MarkerType,
  Position,
} from "@xyflow/react";
import "@xyflow/react/dist/style.css";
import { Search, X, ExternalLink, ArrowRight } from "lucide-react";
import clsx from "clsx";
import { DOMAINS, domainLabel } from "@/lib/knowledge/constants";

interface LiteNode {
  id: number;
  title: string;
  domain: string;
  level: number;
  status: string;
  slug: string;
  one_liner: string;
}

interface Relation {
  id: number;
  from_id: number;
  to_id: number;
  kind: string;
}

const STATUS_COLOR: Record<string, string> = {
  todo: "#b3bac7",
  learning: "#43bfa4",
  learned: "#198471",
  review: "#f59e0b",
};

const DOMAIN_HUES: Record<string, string> = {
  programming: "#6366f1", data: "#0ea5e9", math: "#8b5cf6", ml: "#ec4899",
  dl: "#f43f5e", pytorch: "#f97316", hardware: "#eab308", transformer: "#14b8a6",
  token: "#06b6d4", attention: "#22c55e", rag: "#10b981", training: "#84cc16",
  inference: "#a3e635", agent: "#3b82f6", protocol: "#8b5cf6", engineering: "#64748b",
  business: "#f59e0b",
};

export function GraphClient({ nodes, relations }: { nodes: LiteNode[]; relations: Relation[] }) {
  const [filter, setFilter] = useState("all");
  const [q, setQ] = useState("");
  const [selected, setSelected] = useState<LiteNode | null>(null);

  const visible = useMemo(() => {
    const term = q.trim().toLowerCase();
    return nodes.filter((n) => {
      if (filter !== "all" && n.domain !== filter) return false;
      if (!term) return true;
      return n.title.toLowerCase().includes(term) || n.one_liner.toLowerCase().includes(term);
    });
  }, [nodes, filter, q]);

  const initialNodes = useMemo<Node[]>(() => layoutNodes(visible, relations), [visible, relations]);
  const initialEdges = useMemo<Edge[]>(() => {
    const ids = new Set(visible.map((n) => n.id));
    return relations
      .filter((r) => ids.has(r.from_id) && ids.has(r.to_id) && r.from_id !== r.to_id)
      .map((r) => ({
        id: `e${r.id}`,
        source: String(r.from_id),
        target: String(r.to_id),
        type: "smoothstep",
        animated: false,
        style: {
          stroke: r.kind === "prerequisite" ? "#43bfa4" : r.kind === "extends" ? "#8b5cf6" : "#b3bac7",
          strokeWidth: 1.4,
          strokeDasharray: r.kind === "related" ? "4 3" : undefined,
        },
        markerEnd: { type: MarkerType.ArrowClosed, width: 14, height: 14, color: "#b3bac7" },
        label: r.kind === "prerequisite" ? "前置" : r.kind === "extends" ? "延伸" : "",
        labelStyle: { fontSize: 9, fill: "#8894a6" },
      }));
  }, [visible, relations]);

  const [rfNodes, setRfNodes, onNodesChange] = useNodesState(initialNodes);
  const [rfEdges, , onEdgesChange] = useEdgesState(initialEdges);

  // Re-sync when the filter changes (useNodesState only reads the initial value)
  const syncKey = `${filter}|${q}`;
  const [lastKey, setLastKey] = useState(syncKey);
  if (syncKey !== lastKey) {
    setLastKey(syncKey);
    setRfNodes(initialNodes);
  }

  const onNodeClick = useCallback(
    (_: React.MouseEvent, node: Node) => {
      const found = nodes.find((n) => String(n.id) === node.id);
      if (found) setSelected(found);
    },
    [nodes]
  );

  const neighbours = useMemo(() => {
    if (!selected) return [];
    return relations
      .filter((r) => r.from_id === selected.id || r.to_id === selected.id)
      .map((r) => {
        const otherId = r.from_id === selected.id ? r.to_id : r.from_id;
        const other = nodes.find((n) => n.id === otherId);
        return other ? { ...other, kind: r.kind, outgoing: r.from_id === selected.id } : null;
      })
      .filter(Boolean) as (LiteNode & { kind: string; outgoing: boolean })[];
  }, [selected, relations, nodes]);

  return (
    <div>
      <div className="card-pad">
        <div className="flex flex-wrap items-center gap-2">
          <div className="relative">
            <Search size={13} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-ink-400" />
            <input
              className="input h-8 w-48 py-1 pl-7 text-xs"
              placeholder="搜索节点"
              value={q}
              onChange={(e) => setQ(e.target.value)}
            />
          </div>
          <select className="input h-8 w-auto py-1 text-xs" value={filter} onChange={(e) => setFilter(e.target.value)}>
            <option value="all">全部领域</option>
            {DOMAINS.map((d) => (
              <option key={d.key} value={d.key}>{d.label}</option>
            ))}
          </select>
          <span className="text-[11px] text-ink-400">
            {visible.length} 个节点 · {rfEdges.length} 条关系
          </span>
          <div className="ml-auto flex flex-wrap items-center gap-2 text-[10px] text-ink-400">
            <Legend color="#43bfa4" label="前置" />
            <Legend color="#b3bac7" label="相关" dashed />
            <Legend color="#8b5cf6" label="延伸" />
          </div>
        </div>
      </div>

      <div className="mt-3 grid gap-3 lg:grid-cols-[1fr_280px]">
        <div className="h-[520px] overflow-hidden rounded-xl border border-ink-200 bg-white dark:border-ink-800 dark:bg-ink-900">
          {visible.length === 0 ? (
            <div className="grid h-full place-items-center px-6 text-center">
              <div>
                <p className="text-sm text-ink-600 dark:text-ink-300">没有可显示的节点</p>
                <p className="mt-1.5 text-xs text-ink-400">去知识百科新建知识点，或在情报中心把条目转入知识库。</p>
              </div>
            </div>
          ) : (
            <ReactFlow
              nodes={rfNodes}
              edges={rfEdges}
              onNodesChange={onNodesChange}
              onEdgesChange={onEdgesChange}
              onNodeClick={onNodeClick}
              fitView
              minZoom={0.2}
              maxZoom={1.8}
              proOptions={{ hideAttribution: true }}
            >
              <Background gap={18} size={1} color="#e5e7eb" />
              <Controls showInteractive={false} />
              <MiniMap pannable zoomable nodeStrokeWidth={2} className="!bg-white dark:!bg-ink-900" />
            </ReactFlow>
          )}
        </div>

        <aside className="space-y-3">
          {selected ? (
            <div className="card-pad">
              <div className="flex items-start justify-between gap-2">
                <h3 className="text-[13px] font-semibold leading-5 text-ink-900 dark:text-ink-50">{selected.title}</h3>
                <button className="btn-ghost p-1" onClick={() => setSelected(null)}><X size={13} /></button>
              </div>
              <div className="mt-1.5 flex flex-wrap gap-1.5">
                <span className="chip">{domainLabel(selected.domain)}</span>
                <span className="chip">L{selected.level}</span>
              </div>
              <p className="mt-2 text-[11.5px] leading-5 text-ink-600 dark:text-ink-300">
                {selected.one_liner || "尚未填写一句话解释"}
              </p>
              <Link href={`/knowledge/${selected.id}`} className="btn mt-2.5 w-full text-xs">
                打开知识卡片 <ExternalLink size={12} />
              </Link>

              <div className="mt-3 border-t border-ink-100 pt-2.5 dark:border-ink-800">
                <p className="text-[11px] font-medium text-ink-500 dark:text-ink-400">关联节点（{neighbours.length}）</p>
                <ul className="mt-1.5 space-y-1">
                  {neighbours.map((n) => (
                    <li key={n.id}>
                      <button className="flex w-full items-center gap-1.5 rounded px-1 py-0.5 text-left text-[11px] hover:bg-ink-50 dark:hover:bg-ink-800/60"
                              onClick={() => setSelected(n)}>
                        <ArrowRight size={9} className="shrink-0 text-ink-400" />
                        <span className="truncate text-ink-600 dark:text-ink-300">{n.title}</span>
                        <span className="ml-auto shrink-0 text-[9px] text-ink-400">
                          {n.outgoing ? "→" : "←"}{n.kind === "prerequisite" ? "前置" : n.kind === "extends" ? "延伸" : "相关"}
                        </span>
                      </button>
                    </li>
                  ))}
                  {neighbours.length === 0 && <li className="text-[10.5px] text-ink-400">孤立节点</li>}
                </ul>
              </div>
            </div>
          ) : (
            <div className="card-pad">
              <h3 className="section-title">使用说明</h3>
              <ul className="mt-2 space-y-1.5 text-[11px] leading-5 text-ink-500 dark:text-ink-400">
                <li>· 点击节点查看摘要与关联</li>
                <li>· 拖动节点可调整布局</li>
                <li>· 滚轮缩放，右下角小地图定位</li>
                <li>· 在知识卡片里可增删关联关系</li>
              </ul>
            </div>
          )}

          <div className="card-pad">
            <h3 className="section-title">学习状态分布</h3>
            <div className="mt-2 space-y-1.5">
              {Object.entries({ todo: "待学习", learning: "学习中", learned: "已掌握", review: "需复习" }).map(([k, label]) => {
                const count = nodes.filter((n) => n.status === k).length;
                const pct = nodes.length ? (count / nodes.length) * 100 : 0;
                return (
                  <div key={k}>
                    <div className="flex items-center justify-between text-[10.5px]">
                      <span className="text-ink-500 dark:text-ink-400">{label}</span>
                      <span className="tabular-nums text-ink-400">{count}</span>
                    </div>
                    <div className="mt-0.5 h-1.5 overflow-hidden rounded-full bg-ink-100 dark:bg-ink-800">
                      <div className="h-full rounded-full" style={{ width: `${pct}%`, background: STATUS_COLOR[k] }} />
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </aside>
      </div>
    </div>
  );
}

function Legend({ color, label, dashed }: { color: string; label: string; dashed?: boolean }) {
  return (
    <span className="inline-flex items-center gap-1">
      <span
        className="inline-block h-0.5 w-5"
        style={{ background: dashed ? `repeating-linear-gradient(90deg,${color} 0 4px,transparent 4px 7px)` : color }}
      />
      {label}
    </span>
  );
}

/** Simple layered layout: group by domain, spread horizontally. */
function layoutNodes(nodes: LiteNode[], relations: Relation[]): Node[] {
  const groupX = new Map<string, number>();
  const domains = Array.from(new Set(nodes.map((n) => n.domain)));
  domains.forEach((d, i) => groupX.set(d, i * 300));

  const counters = new Map<string, number>();

  return nodes.map((n) => {
    const idx = counters.get(n.domain) ?? 0;
    counters.set(n.domain, idx + 1);
    const degree = relations.filter((r) => r.from_id === n.id || r.to_id === n.id).length;
    const accent = DOMAIN_HUES[n.domain] ?? "#64748b";
    return {
      id: String(n.id),
      position: { x: (groupX.get(n.domain) ?? 0) + (idx % 2) * 155, y: Math.floor(idx / 2) * 110 },
      data: {
        label: (
          <div style={{ textAlign: "left", maxWidth: 130 }}>
            <div style={{ fontSize: 10, color: accent, fontWeight: 600, marginBottom: 2 }}>
              {domainLabel(n.domain).slice(0, 10)}
            </div>
            <div style={{ fontSize: 11, lineHeight: "1.35", color: "#1f2530" }}>{n.title}</div>
          </div>
        ),
      },
      sourcePosition: Position.Right,
      targetPosition: Position.Left,
      style: {
        width: 148,
        borderRadius: 8,
        border: `1px solid ${degree > 3 ? accent : "#d6dae2"}`,
        borderLeft: `3px solid ${accent}`,
        background: "#fff",
        padding: 6,
        boxShadow: "0 1px 2px rgba(16,24,40,.05)",
      },
    };
  });
}
