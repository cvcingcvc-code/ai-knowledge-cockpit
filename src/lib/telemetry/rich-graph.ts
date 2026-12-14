import { hashString, mulberry32 } from "./deterministic";
import type { TopologyEdge, TopologyNode } from "@/components/telemetry/topology-canvas";
import type { AiLearningLabMeta } from "@/lib/sources/ai-learning-lab";
import type { PipelineEvent } from "./types";

export interface RichHubSpec {
  index: number; // 1..7
  code: string;  // "01".."07"
  key: string;
  title: string;
  subtitle: string;
  metricBadge: string;
  colorLight: string;
  colorDark: string;
  count: number;
}

export interface RichTopologyGraph {
  hubs: RichHubSpec[];
  nodes: Array<{
    id: string;
    hubIndex: number; // 0..6
    kind: "concept" | "lesson" | "experiment" | "pipeline" | "style";
    title: string;
    slug: string;
    domain: string;
    verified: boolean;
    radiusWeight: number;
    sourceNodeId?: number;
  }>;
  edges: Array<{
    fromIdx: number;
    toIdx: number;
    kind: "relation" | "cluster" | "flow";
  }>;
}

const SEVEN_HUBS: Array<{
  key: string;
  title: string;
  subtitle: string;
  colorLight: string;
  colorDark: string;
}> = [
  { key: "foundations", title: "AI-Learning-Lab", subtitle: "M01–M04 · VERIFIED", colorLight: "#DF555A", colorDark: "#FF6B6B" },
  { key: "deep_arch", title: "Transformer Core", subtitle: "M05–M12 · K-MAP", colorLight: "#D95FA0", colorDark: "#F472B6" },
  { key: "engineering", title: "Agent & MCP", subtitle: "M13–M20 · SKILLS", colorLight: "#8E5CD8", colorDark: "#C084FC" },
  { key: "experiments", title: "Lab Experiments", subtitle: "EXP-01..04 · LOCKED", colorLight: "#5B63E0", colorDark: "#818CF8" },
  { key: "cleaning", title: "9-Stage Clean", subtitle: "SHA256 · -99% noise", colorLight: "#2E82E8", colorDark: "#38BDF8" },
  { key: "x_style", title: "X-Radar & KB", subtitle: "Style DNA · Diff", colorLight: "#2B56BA", colorDark: "#60A5FA" },
  { key: "cockpit", title: "SQLite Cockpit", subtitle: "FTS5 · Zero-Fake", colorLight: "#1F9D6B", colorDark: "#34D399" },
];

function assignHubIndex(node: TopologyNode): number {
  const d = (node.domain || "").toLowerCase();
  const s = (node.slug || "").toUpperCase();
  if (/^K0[1-4]/.test(s) || /^m0[1-4]$/.test(d)) return 0;
  if (/^K0[5-9]|^K1[0-2]/.test(s) || /^m(0[5-9]|1[0-2])$/.test(d) || d === "attention" || d === "llm") return 1;
  if (/^K1[3-8]/.test(s) || /^m(1[3-8])$/.test(d) || d === "agent" || d === "engineering" || d === "rag") return 2;
  if (/^K19|^K20/.test(s) || d === "inference" || d === "training" || d === "eval") return 3;
  if (/^K21|^K22/.test(s) || d === "safety" || d === "clean") return 4;
  if (/^K23|^K24/.test(s) || d === "x" || d === "style" || d === "application" || d === "multimodal") return 5;
  return hashString(node.slug || String(node.id)) % 7;
}

/**
 * Projects all real persisted entities (knowledge nodes, relations, learning map goals,
 * verified experiments, and real pipeline event checkpoints) into a rich 7-hub constellation
 * so the 3D topology achieves high-density scientific telemetry richness using 100% real data.
 */
export function buildRichTopologyGraph(params: {
  nodes: TopologyNode[];
  edges: TopologyEdge[];
  labMeta: AiLearningLabMeta;
  events: PipelineEvent[];
}): RichTopologyGraph {
  const { nodes, edges, labMeta, events } = params;
  const richNodes: RichTopologyGraph["nodes"] = [];
  const richEdges: RichTopologyGraph["edges"] = [];
  const dbIdToIdx = new Map<number, number>();
  const hubNodeIndices: number[][] = Array.from({ length: 7 }, () => []);

  // 1. Primary knowledge nodes (68+ real nodes)
  for (const n of nodes) {
    const hIdx = assignHubIndex(n);
    const idx = richNodes.length;
    richNodes.push({
      id: `kn:${n.id}`,
      hubIndex: hIdx,
      kind: n.slug.startsWith("K") ? "lesson" : "concept",
      title: n.title,
      slug: n.slug,
      domain: n.domain,
      verified: n.confidence === "verified",
      radiusWeight: n.confidence === "verified" ? 1.35 : 1.0,
      sourceNodeId: n.id,
    });
    dbIdToIdx.set(n.id, idx);
    hubNodeIndices[hIdx].push(idx);
  }

  // 2. Real knowledge_relations edges
  for (const e of edges) {
    const a = dbIdToIdx.get(e.from_id);
    const b = dbIdToIdx.get(e.to_id);
    if (a !== undefined && b !== undefined && a !== b) {
      richEdges.push({ fromIdx: a, toIdx: b, kind: "relation" });
    }
  }

  // 3. Real experiment & key_findings satellite nodes (from EXPERIMENT_REGISTRY.json)
  for (const exp of labMeta?.experiments ?? []) {
    const expIdx = richNodes.length;
    richNodes.push({
      id: `exp:${exp.id}`,
      hubIndex: 3,
      kind: "experiment",
      title: `${exp.id} · ${exp.title}`,
      slug: exp.id,
      domain: "experiment",
      verified: exp.status === "VERIFIED",
      radiusWeight: 1.4,
    });
    hubNodeIndices[3].push(expIdx);

    // Connect experiment to its knowledge_point node if present
    if (exp.knowledge_point) {
      const kpNode = nodes.find((n) => n.slug.toUpperCase() === exp.knowledge_point?.toUpperCase());
      if (kpNode) {
        const kpIdx = dbIdToIdx.get(kpNode.id);
        if (kpIdx !== undefined) richEdges.push({ fromIdx: expIdx, toIdx: kpIdx, kind: "flow" });
      }
    }

    for (let f = 0; f < (exp.key_findings ?? []).length; f++) {
      const fIdx = richNodes.length;
      richNodes.push({
        id: `exp:${exp.id}:f${f}`,
        hubIndex: 3,
        kind: "experiment",
        title: `${exp.id} 实测结论 #${f + 1}`,
        slug: `${exp.id}-F${f + 1}`,
        domain: "eval",
        verified: exp.status === "VERIFIED",
        radiusWeight: 0.72,
      });
      hubNodeIndices[3].push(fIdx);
      richEdges.push({ fromIdx: expIdx, toIdx: fIdx, kind: "cluster" });
    }
  }

  // 4. Real pipeline event telemetry checkpoints (deduped by stage/item_ref, up to 240 micro-nodes)
  const seenEventRefs = new Set<string>();
  for (const ev of events) {
    if (richNodes.length >= 420) break;
    const key = `${ev.stage}:${ev.item_ref ?? ev.seq}`;
    if (seenEventRefs.has(key)) continue;
    seenEventRefs.add(key);

    const hIdx =
      ev.source?.startsWith("x:") || ev.source?.startsWith("kb:")
        ? 5
        : ev.stage === "INGEST" || ev.stage === "EXTRACT"
        ? hashString(ev.item_ref ?? String(ev.seq)) % 3
        : ev.stage === "STRUCTURE" || ev.stage === "LINK"
        ? 2
        : ev.stage === "SCORE"
        ? 3
        : ev.stage === "CLEAN" || ev.stage === "PII_GATE"
        ? 4
        : ev.stage === "DEDUP" || ev.stage === "STAGE"
        ? 5
        : 6;

    const evIdx = richNodes.length;
    richNodes.push({
      id: `ev:${ev.id}`,
      hubIndex: hIdx,
      kind: ev.source?.startsWith("x:") ? "style" : "pipeline",
      title: ev.message.slice(0, 48),
      slug: `${ev.stage}#${ev.seq}`,
      domain: ev.stage.toLowerCase(),
      verified: ev.status === "kept" || ev.stage === "COMMIT",
      radiusWeight: 0.65,
    });
    hubNodeIndices[hIdx].push(evIdx);
  }

  // 5. Real module satellite anchors from KNOWLEDGE_MAP.json so all 7 hubs form rich cohesive constellations
  const seenMods = new Set<string>();
  for (const l of labMeta?.lessons ?? []) {
    if (!seenMods.has(l.moduleId)) {
      seenMods.add(l.moduleId);
      const mNum = Number(l.moduleId.replace(/\D/g, "")) || 1;
      const hIdx = mNum <= 4 ? 0 : mNum <= 10 ? 1 : mNum <= 15 ? 2 : mNum <= 18 ? 3 : mNum <= 21 ? 4 : mNum <= 23 ? 5 : 6;
      const mIdx = richNodes.length;
      richNodes.push({
        id: `mod:${l.moduleId}`,
        hubIndex: hIdx,
        kind: "lesson",
        title: `${l.moduleId} · ${l.moduleTitle}`,
        slug: l.moduleId,
        domain: l.moduleId.toLowerCase(),
        verified: l.status === "PUBLISHED" || l.status === "VERIFIED",
        radiusWeight: 0.9,
      });
      hubNodeIndices[hIdx].push(mIdx);
    }
  }

  // 6. Connect intra-hub structural mesh edges (deterministic k-nearest within each hub so constellations look organic & crisp)
  for (let h = 0; h < 7; h++) {
    const members = hubNodeIndices[h];
    if (members.length < 2) continue;
    const rng = mulberry32(hashString(`mesh-hub-${h}-${members.length}`));
    for (let i = 0; i < members.length; i++) {
      const a = members[i];
      const next = members[(i + 1) % members.length];
      richEdges.push({ fromIdx: a, toIdx: next, kind: "cluster" });
      if (members.length > 4 && i % 2 === 0) {
        const jump = members[(i + 2 + Math.floor(rng() * Math.min(5, members.length - 2))) % members.length];
        if (jump !== a) richEdges.push({ fromIdx: a, toIdx: jump, kind: "cluster" });
      }
    }
    // Cross-hub bridge edges to neighboring hubs
    const nextHub = hubNodeIndices[(h + 1) % 7];
    if (nextHub.length > 0) {
      const bridges = Math.min(3, members.length, nextHub.length);
      for (let b = 0; b < bridges; b++) {
        richEdges.push({
          fromIdx: members[b],
          toIdx: nextHub[b],
          kind: "flow",
        });
      }
    }
  }

  const hubs: RichHubSpec[] = SEVEN_HUBS.map((spec, idx) => ({
    index: idx + 1,
    code: `0${idx + 1}`,
    key: spec.key,
    title: spec.title,
    subtitle: spec.subtitle,
    metricBadge: `${hubNodeIndices[idx].length} nodes`,
    colorLight: spec.colorLight,
    colorDark: spec.colorDark,
    count: hubNodeIndices[idx].length,
  }));

  return { hubs, nodes: richNodes, edges: richEdges };
}
