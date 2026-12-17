"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { hashString, mulberry32, type ComputedFrameState } from "@/lib/telemetry/deterministic";
import { buildRichTopologyGraph } from "@/lib/telemetry/rich-graph";
import type { AiLearningLabMeta } from "@/lib/sources/ai-learning-lab";
import type { PipelineEvent } from "@/lib/telemetry/types";

export interface TopologyNode {
  id: number;
  slug: string;
  title: string;
  domain: string;
  level: number;
  status: string;
  confidence: string;
}

export interface TopologyEdge {
  from_id: number;
  to_id: number;
  relation_type: string;
}

export type CockpitTheme = "light" | "dark";

interface Vec3 {
  x: number;
  y: number;
  z: number;
}

interface PositionedRichNode {
  idx: number;
  id: string;
  hubIndex: number;
  kind: "concept" | "lesson" | "experiment" | "pipeline" | "style";
  title: string;
  slug: string;
  domain: string;
  verified: boolean;
  radiusWeight: number;
  sourceNodeId?: number;
  pos: Vec3;
  color: string;
}

interface ScreenHitNode {
  node: PositionedRichNode;
  sx: number;
  sy: number;
  r: number;
}

function project3D(
  p: Vec3,
  azRad: number,
  elRad: number,
  cx: number,
  cy: number,
  scale: number
) {
  const cosAz = Math.cos(azRad);
  const sinAz = Math.sin(azRad);
  const x1 = p.x * cosAz - p.z * sinAz;
  const z1 = p.x * sinAz + p.z * cosAz;

  const cosEl = Math.cos(elRad);
  const sinEl = Math.sin(elRad);
  const y2 = p.y * cosEl - z1 * sinEl;
  const z2 = p.y * sinEl + z1 * cosEl;

  const camDist = 4.4;
  const persp = camDist / Math.max(0.85, camDist - z2);
  return {
    sx: cx + x1 * scale * persp,
    sy: cy - y2 * scale * persp,
    depth: z2,
    persp,
  };
}

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + w - r, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + r);
  ctx.lineTo(x + w, y + h - r);
  ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  ctx.lineTo(x + r, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - r);
  ctx.lineTo(x, y + r);
  ctx.quadraticCurveTo(x, y, x + r, y);
  ctx.closePath();
}

export function TopologyCanvas({
  nodes,
  edges,
  labMeta,
  events = [],
  frameState,
  width,
  height,
  isEmpty,
  theme = "light",
  interactive = true,
  onFileDrop,
  onNodeClick,
}: {
  nodes: TopologyNode[];
  edges: TopologyEdge[];
  labMeta?: AiLearningLabMeta;
  events?: PipelineEvent[];
  frameState: ComputedFrameState;
  width: number;
  height: number;
  isEmpty: boolean;
  theme?: CockpitTheme;
  interactive?: boolean;
  onFileDrop?: (files: File[]) => void;
  onNodeClick?: (node: TopologyNode) => void;
}) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const screenHitsRef = useRef<ScreenHitNode[]>([]);
  const [hovered, setHovered] = useState<{ node: PositionedRichNode; x: number; y: number } | null>(
    null
  );
  const [azOffset, setAzOffset] = useState(0);
  const [elOffset, setElOffset] = useState(0);
  const [zoom, setZoom] = useState(1);
  const dragRef = useRef<{ active: boolean; x: number; y: number; moved: boolean }>({
    active: false,
    x: 0,
    y: 0,
    moved: false,
  });

  const emptyMeta: AiLearningLabMeta = useMemo(
    () =>
      labMeta ?? {
        configured: false,
        path: null,
        gitCommit: null,
        modulesTotal: 0,
        lessonsTotal: 0,
        lessons: [],
        experiments: [],
      },
    [labMeta]
  );

  // Build dense, 100% real 7-hub constellation & precompute 3D spherical positions
  const layout = useMemo(() => {
    const rich = buildRichTopologyGraph({
      nodes,
      edges,
      labMeta: emptyMeta,
      events,
    });

    const isDark = theme === "dark";
    const hubCenters = rich.hubs.map((hub, idx) => {
      // Arrange 7 hubs organically in 3D space with generous spread & parallax depth
      const angle = (idx / 7) * Math.PI * 2 - Math.PI * 0.62;
      const dist = idx % 2 === 0 ? 1.44 : 1.18;
      const elev = idx % 3 === 0 ? 0.44 : idx % 3 === 1 ? -0.38 : 0.12;
      return {
        ...hub,
        color: isDark ? hub.colorDark : hub.colorLight,
        center: {
          x: Math.cos(angle) * dist,
          y: elev,
          z: Math.sin(angle) * dist,
        } as Vec3,
      };
    });

    const positioned: PositionedRichNode[] = rich.nodes.map((rn, idx) => {
      const hub = hubCenters[rn.hubIndex] ?? hubCenters[0];
      const rng = mulberry32(hashString(`${rn.id}:${idx}`));
      const theta = rng() * Math.PI * 2;
      const phi = Math.acos(2 * rng() - 1);
      // Organic Gaussian-like radial cloud around each hub
      const u = (rng() + rng()) * 0.5;
      const radius = 0.16 + u * 0.58;
      const pos: Vec3 = {
        x: hub.center.x + radius * Math.sin(phi) * Math.cos(theta),
        y: hub.center.y + radius * Math.cos(phi) * 0.78,
        z: hub.center.z + radius * Math.sin(phi) * Math.sin(theta),
      };
      return {
        idx,
        ...rn,
        pos,
        color: hub.color,
      };
    });

    return { hubCenters, positioned, richEdges: rich.edges };
  }, [nodes, edges, emptyMeta, events, theme]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const isDark = theme === "dark";
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    if (canvas.width !== Math.round(width * dpr) || canvas.height !== Math.round(height * dpr)) {
      canvas.width = Math.round(width * dpr);
      canvas.height = Math.round(height * dpr);
    }
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    const footerH = 44; // space for legend + 7-color proportion bar
    const plotH = height - footerH;

    // 1. Background
    if (isDark) {
      const bg = ctx.createRadialGradient(width * 0.5, plotH * 0.5, 40, width * 0.5, plotH * 0.5, width * 0.7);
      bg.addColorStop(0, "#10182C");
      bg.addColorStop(0.65, "#090D18");
      bg.addColorStop(1, "#05070E");
      ctx.fillStyle = bg;
    } else {
      ctx.fillStyle = "#F7F6F1";
    }
    ctx.fillRect(0, 0, width, height);

    const cx = width * 0.5;
    const cy = plotH * 0.50;
    const effZoom = interactive ? zoom : 1;
    const baseScale = Math.min(width, plotH) * 0.415 * effZoom;
    const effAz = (frameState.camAzDeg + (interactive ? azOffset : 0) + 3600) % 360;
    const effEl = Math.max(-45, Math.min(60, frameState.camElDeg + (interactive ? elOffset : 0)));
    const azRad = (effAz * Math.PI) / 180;
    const elRad = (effEl * Math.PI) / 180;

    // 2. Ultra-fine engineering polar + grid backdrop
    ctx.save();
    ctx.strokeStyle = isDark ? "rgba(56, 189, 248, 0.055)" : "rgba(22, 22, 29, 0.042)";
    ctx.lineWidth = 1;
    const step = 42;
    for (let x = cx % step; x < width; x += step) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, plotH);
      ctx.stroke();
    }
    for (let y = cy % step; y < plotH; y += step) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(width, y);
      ctx.stroke();
    }

    const maxR = Math.min(width, plotH) * 0.45 * effZoom;

    // Subtle polar sweep arc
    if (!isEmpty) {
      const sweepAngle = (frameState.progress * Math.PI * 4) % (Math.PI * 2);
      ctx.save();
      ctx.translate(cx, cy);
      ctx.rotate(sweepAngle);
      const sg = ctx.createRadialGradient(0, 0, 12, 0, 0, maxR);
      sg.addColorStop(0, isDark ? "rgba(56,189,248,0.14)" : "rgba(110,111,224,0.08)");
      sg.addColorStop(1, "rgba(110,111,224,0)");
      ctx.fillStyle = sg;
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.arc(0, 0, maxR, -0.38, 0);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    }

    // Concentric scientific polar rings (9 gates)
    for (let rIdx = 0; rIdx < 9; rIdx++) {
      const r = maxR * (1 - rIdx * 0.085);
      const isPii = rIdx === 4;
      const isPulse = frameState.gatePulseRing === rIdx;
      ctx.beginPath();
      ctx.setLineDash(isPii ? [5, 3] : [2, 5]);
      if (isPii && frameState.piiFlash > 0.05) {
        ctx.strokeStyle = `rgba(220, 56, 56, ${0.4 + frameState.piiFlash * 0.55})`;
        ctx.lineWidth = 2.2;
      } else if (isPulse) {
        ctx.strokeStyle = isDark ? "rgba(52, 211, 153, 0.55)" : "rgba(31, 157, 107, 0.42)";
        ctx.lineWidth = 1.5;
      } else {
        ctx.strokeStyle = isDark ? "rgba(148,163,184,0.11)" : "rgba(22, 22, 29, 0.065)";
        ctx.lineWidth = 0.9;
      }
      ctx.arc(cx, cy, r, 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.setLineDash([]);

    // Degree tick labels around outer polar circle
    ctx.fillStyle = isDark ? "rgba(148,163,184,0.45)" : "rgba(107,107,118,0.5)";
    ctx.font = '8.5px "JetBrains Mono", ui-monospace, monospace';
    ctx.textAlign = "center";
    for (let deg = 0; deg < 360; deg += 30) {
      const a = (deg * Math.PI) / 180;
      const rx = cx + Math.cos(a) * (maxR + 11);
      const ry = cy + Math.sin(a) * (maxR + 11);
      if (ry > 36 && ry < plotH - 8) {
        ctx.fillText(`${deg}°`, rx, ry + 3);
      }
    }
    ctx.restore();

    const { hubCenters, positioned, richEdges } = layout;

    // 3. Rich multi-layered watercolor diffuse nebula clouds (signature Synapse366 aesthetic!)
    const projectedHubs = hubCenters.map((h) => ({
      hub: h,
      p: project3D(h.center, azRad, elRad, cx, cy, baseScale),
    }));

    for (const { hub, p } of projectedHubs) {
      const r1 = 152 * p.persp;
      const g1 = ctx.createRadialGradient(p.sx, p.sy, 8, p.sx, p.sy, r1);
      g1.addColorStop(0, isDark ? `${hub.color}66` : `${hub.color}5E`);
      g1.addColorStop(0.42, isDark ? `${hub.color}2E` : `${hub.color}2D`);
      g1.addColorStop(0.75, isDark ? `${hub.color}12` : `${hub.color}10`);
      g1.addColorStop(1, `${hub.color}00`);
      ctx.fillStyle = g1;
      ctx.beginPath();
      ctx.arc(p.sx, p.sy, r1, 0, Math.PI * 2);
      ctx.fill();

      // Secondary offset soft watercolor wash
      const r2 = 96 * p.persp;
      const ox = p.sx + (hub.index % 2 === 0 ? 24 : -24) * p.persp;
      const oy = p.sy + (hub.index % 3 === 0 ? -18 : 18) * p.persp;
      const g2 = ctx.createRadialGradient(ox, oy, 2, ox, oy, r2);
      g2.addColorStop(0, isDark ? `${hub.color}42` : `${hub.color}38`);
      g2.addColorStop(1, `${hub.color}00`);
      ctx.fillStyle = g2;
      ctx.beginPath();
      ctx.arc(ox, oy, r2, 0, Math.PI * 2);
      ctx.fill();
    }

    // 3b. Sci-Fi Dual-Axis 3D Orbital Gyroscope Rings + Event-Driven Energy Shockwaves
    ctx.save();
    const orbitPhase = (frameState.progress * Math.PI * 2) % (Math.PI * 2);
    const drawOrbitalRing = (tiltX: number, tiltZ: number, radius: number, color: string, satSpeed: number) => {
      ctx.beginPath();
      const segs = 72;
      let started = false;
      for (let s = 0; s <= segs; s++) {
        const th = (s / segs) * Math.PI * 2;
        const rx = Math.cos(th) * radius;
        const ry = Math.sin(th) * radius * Math.sin(tiltX);
        const rz = Math.sin(th) * radius * Math.cos(tiltX);
        const x2 = rx * Math.cos(tiltZ) - ry * Math.sin(tiltZ);
        const y2 = rx * Math.sin(tiltZ) + ry * Math.cos(tiltZ);
        const p = project3D({ x: x2, y: y2, z: rz }, azRad, elRad, cx, cy, baseScale);
        if (!started) {
          ctx.moveTo(p.sx, p.sy);
          started = true;
        } else {
          ctx.lineTo(p.sx, p.sy);
        }
      }
      ctx.strokeStyle = color;
      ctx.lineWidth = isDark ? 1.1 : 0.85;
      ctx.setLineDash([4, 6]);
      ctx.stroke();
      ctx.setLineDash([]);

      // Orbiting telemetry beacon along the gyroscope ring
      if (!isEmpty) {
        const satTh = orbitPhase * satSpeed;
        const rx = Math.cos(satTh) * radius;
        const ry = Math.sin(satTh) * radius * Math.sin(tiltX);
        const rz = Math.sin(satTh) * radius * Math.cos(tiltX);
        const x2 = rx * Math.cos(tiltZ) - ry * Math.sin(tiltZ);
        const y2 = rx * Math.sin(tiltZ) + ry * Math.cos(tiltZ);
        const sp = project3D({ x: x2, y: y2, z: rz }, azRad, elRad, cx, cy, baseScale);
        const glow = ctx.createRadialGradient(sp.sx, sp.sy, 0.5, sp.sx, sp.sy, isDark ? 10 : 7);
        glow.addColorStop(0, isDark ? "rgba(56,189,248,0.95)" : "rgba(110,111,224,0.85)");
        glow.addColorStop(1, "rgba(56,189,248,0)");
        ctx.fillStyle = glow;
        ctx.beginPath();
        ctx.arc(sp.sx, sp.sy, isDark ? 10 : 7, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = isDark ? "#E0F2FE" : "#656BE0";
        ctx.beginPath();
        ctx.arc(sp.sx, sp.sy, 2.2, 0, Math.PI * 2);
        ctx.fill();
      }
    };

    drawOrbitalRing(0.42, 0.24, 1.72, isDark ? "rgba(56, 189, 248, 0.26)" : "rgba(101, 107, 224, 0.16)", 2);
    drawOrbitalRing(-0.34, -0.32, 1.54, isDark ? "rgba(192, 132, 252, 0.22)" : "rgba(31, 157, 107, 0.14)", -3);

    // Event-driven shockwave ring radiating from KNOWLEDGE CORE
    if (!isEmpty && frameState.activePackets.length > 0) {
      const waveT = (frameState.progress * 7.5) % 1;
      const waveR = 32 + waveT * (maxR * 0.92);
      const waveAlpha = (1 - waveT) * (isDark ? 0.36 : 0.22);
      ctx.beginPath();
      ctx.arc(cx, cy, waveR, 0, Math.PI * 2);
      ctx.strokeStyle =
        frameState.piiFlash > 0.1
          ? `rgba(224, 90, 90, ${waveAlpha * 1.4})`
          : isDark
          ? `rgba(56, 189, 248, ${waveAlpha})`
          : `rgba(101, 107, 224, ${waveAlpha})`;
      ctx.lineWidth = 1.6 * (1 - waveT * 0.6);
      ctx.stroke();
    }
    ctx.restore();

    // Center core iridescent violet-indigo watercolor bloom
    const coreBloom = ctx.createRadialGradient(cx, cy, 6, cx, cy, 128);
    coreBloom.addColorStop(0, isDark ? "rgba(129,140,248,0.54)" : "rgba(130,104,228,0.44)");
    coreBloom.addColorStop(0.48, isDark ? "rgba(56,189,248,0.20)" : "rgba(155,110,224,0.18)");
    coreBloom.addColorStop(1, "rgba(110,111,224,0)");
    ctx.fillStyle = coreBloom;
    ctx.beginPath();
    ctx.arc(cx, cy, 128, 0, Math.PI * 2);
    ctx.fill();

    // 4. Project all 300-420 nodes once per frame
    const projected = positioned.map((n) => ({
      n,
      p: project3D(n.pos, azRad, elRad, cx, cy, baseScale),
    }));

    // 5. Draw dense hairline network edges + flowing luminous pulses along edges
    const hoveredIdx = hovered?.node.idx ?? -1;
    ctx.save();
    for (let i = 0; i < richEdges.length; i++) {
      const e = richEdges[i];
      const a = projected[e.fromIdx];
      const b = projected[e.toIdx];
      if (!a || !b) continue;
      const isHi = hoveredIdx !== -1 && (e.fromIdx === hoveredIdx || e.toIdx === hoveredIdx);
      const avgDepth = (a.p.depth + b.p.depth) * 0.5;
      const depthAlpha = Math.max(0.06, Math.min(0.28, (avgDepth + 1.8) * 0.085));

      ctx.strokeStyle = isHi
        ? isDark
          ? "#38BDF8"
          : "#16161D"
        : e.kind === "relation"
        ? isDark
          ? `rgba(226, 232, 240, ${depthAlpha * 1.4})`
          : `rgba(22, 22, 29, ${depthAlpha * 1.35})`
        : isDark
        ? `rgba(148, 163, 184, ${depthAlpha * 0.85})`
        : `rgba(22, 22, 29, ${depthAlpha * 0.75})`;
      ctx.lineWidth = isHi ? 1.8 : e.kind === "relation" ? 0.95 : 0.65;
      ctx.beginPath();
      ctx.moveTo(a.p.sx, a.p.sy);
      ctx.lineTo(b.p.sx, b.p.sy);
      ctx.stroke();

      // Travelling bright data pulse along edges (dense living neural telemetry feel)
      if (!isEmpty && (isHi || i % 4 === 0)) {
        const phase = (frameState.progress * 6 + i * 0.137) % 1;
        const px = a.p.sx + (b.p.sx - a.p.sx) * phase;
        const py = a.p.sy + (b.p.sy - a.p.sy) * phase;
        ctx.fillStyle = isHi ? "#38BDF8" : a.n.color;
        ctx.beginPath();
        ctx.arc(px, py, isHi ? 2.4 : 1.45, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    // Thick primary telemetry spokes from 7 hubs to center core + pulsing data stream
    for (let i = 0; i < projectedHubs.length; i++) {
      const { hub, p } = projectedHubs[i];
      ctx.strokeStyle = isDark ? `${hub.color}70` : `${hub.color}66`;
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.moveTo(cx, cy);
      ctx.lineTo(p.sx, p.sy);
      ctx.stroke();

      if (!isEmpty) {
        for (let k = 0; k < 2; k++) {
          const sp = (frameState.progress * 5 + i * 0.14 + k * 0.5) % 1;
          const sx = p.sx + (cx - p.sx) * sp;
          const sy = p.sy + (cy - p.sy) * sp;
          ctx.fillStyle = isDark ? "#FFFFFF" : "#16161D";
          ctx.beginPath();
          ctx.arc(sx, sy, 2.2, 0, Math.PI * 2);
          ctx.fill();
        }
      }
    }
    ctx.restore();

    // 6. Depth-sorted fine constellation nodes (mix of solid dots + crisp hollow telemetry rings + subtle micro-tags)
    const sortedNodes = [...projected].sort((a, b) => a.p.depth - b.p.depth);
    const hits: ScreenHitNode[] = [];
    let microLabelsDrawn = 0;
    for (let si = 0; si < sortedNodes.length; si++) {
      const { n, p } = sortedNodes[si];
      const isHovered = hoveredIdx === n.idx;
      const r = (isHovered ? 6.4 : 2.25 * n.radiusWeight) * p.persp;
      if (n.sourceNodeId !== undefined || n.kind === "experiment" || n.kind === "lesson") {
        hits.push({ node: n, sx: p.sx, sy: p.sy, r: Math.max(7, r + 3) });
      }

      const isHollowRing = !isHovered && n.kind === "experiment";
      ctx.beginPath();
      ctx.arc(p.sx, p.sy, isHollowRing ? r + 1.4 : r, 0, Math.PI * 2);
      if (isHollowRing) {
        ctx.fillStyle = isDark ? "#090D18" : "#F7F6F1";
        ctx.fill();
        ctx.strokeStyle = n.color;
        ctx.lineWidth = 1.6;
        ctx.stroke();
      } else {
        ctx.fillStyle = isHovered
          ? isDark
            ? "#FFFFFF"
            : "#16161D"
          : n.verified
          ? n.color
          : isDark
          ? `${n.color}AA`
          : `${n.color}99`;
        ctx.fill();
        if (n.verified && r >= 2.6) {
          ctx.strokeStyle = isDark ? "#090D18" : "#FFFFFF";
          ctx.lineWidth = 0.85;
          ctx.stroke();
        }
      }

      // Subtle engineering micro-tags on select foreground nodes (like prepare.py / louvain.py in reference)
      if (
        microLabelsDrawn < 8 &&
        si > sortedNodes.length - 48 &&
        (n.kind === "experiment" || (n.kind === "lesson" && n.verified)) &&
        Math.hypot(p.sx - cx, p.sy - cy) > 85 &&
        p.sx > 80 &&
        p.sx < width - 80 &&
        p.sy > 60 &&
        p.sy < plotH - 40 &&
        si % 5 === 0
      ) {
        microLabelsDrawn++;
        ctx.fillStyle = isDark ? "rgba(226,232,240,0.58)" : "rgba(22,22,29,0.55)";
        ctx.font = '8px "JetBrains Mono", ui-monospace, monospace';
        ctx.textAlign = "left";
        ctx.fillText(n.slug.toLowerCase(), p.sx + r + 4, p.sy + 2.5);
      }
    }
    screenHitsRef.current = hits;

    // 6b. Sci-Fi HUD Target Reticle Lock-on for hovered node
    if (hovered) {
      const targetProj = projected[hovered.node.idx];
      if (targetProj) {
        const { sx, sy } = targetProj.p;
        ctx.save();
        // Energy beam from core to locked node
        const beam = ctx.createLinearGradient(cx, cy, sx, sy);
        beam.addColorStop(0, isDark ? "rgba(56,189,248,0.12)" : "rgba(101,107,224,0.12)");
        beam.addColorStop(1, isDark ? "rgba(56,189,248,0.85)" : "rgba(101,107,224,0.75)");
        ctx.strokeStyle = beam;
        ctx.lineWidth = 1.3;
        ctx.setLineDash([4, 3]);
        ctx.beginPath();
        ctx.moveTo(cx, cy);
        ctx.lineTo(sx, sy);
        ctx.stroke();
        ctx.setLineDash([]);

        // Corner brackets reticle
        const br = 13;
        const arm = 4.5;
        ctx.strokeStyle = isDark ? "#38BDF8" : "#16161D";
        ctx.lineWidth = 1.5;
        const corners = [
          [-1, -1],
          [1, -1],
          [1, 1],
          [-1, 1],
        ];
        for (const [dx, dy] of corners) {
          ctx.beginPath();
          ctx.moveTo(sx + dx * br, sy + dy * (br - arm));
          ctx.lineTo(sx + dx * br, sy + dy * br);
          ctx.lineTo(sx + dx * (br - arm), sy + dy * br);
          ctx.stroke();
        }
        ctx.restore();
      }
    }

    // 7. Active event-driven telemetry packets with crisp trails
    if (!isEmpty) {
      for (const pkt of frameState.activePackets) {
        const hubIdx = pkt.source.startsWith("upload")
          ? 4
          : pkt.source.startsWith("inspiration")
          ? 6
          : pkt.source.startsWith("x:") || pkt.source.startsWith("kb:")
          ? 5
          : pkt.id % 4;
        const hubProj = projectedHubs[hubIdx]?.p ?? { sx: cx, sy: cy };
        const t = Math.min(1, pkt.progress * 1.35);
        const px = hubProj.sx + (cx - hubProj.sx) * t;
        const py = hubProj.sy + (cy - hubProj.sy) * t;
        const alpha = pkt.status === "dropped" ? Math.max(0, 1 - pkt.progress * 1.4) : 0.95;

        ctx.save();
        ctx.globalAlpha = alpha;
        ctx.fillStyle = pkt.color;
        ctx.beginPath();
        ctx.arc(px, py, 3.4, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = isDark ? "#090D18" : "#FFFFFF";
        ctx.lineWidth = 1;
        ctx.stroke();
        ctx.restore();
      }
    }

    // 8. Seven numbered Hub Spheres (spheres drawn first, then Core, then collision-free Callout Cards on top!)
    const sortedHubs = [...projectedHubs].sort((a, b) => a.p.depth - b.p.depth);
    for (const { hub, p } of sortedHubs) {
      const hr = 19.5 * p.persp;
      // Outer glass ring
      ctx.beginPath();
      ctx.arc(p.sx, p.sy, hr + 4.5, 0, Math.PI * 2);
      ctx.strokeStyle = isDark ? `${hub.color}70` : `${hub.color}5E`;
      ctx.lineWidth = 1.25;
      ctx.stroke();

      // Main sphere with soft translucent luminous fill
      const sg = ctx.createRadialGradient(p.sx - hr * 0.3, p.sy - hr * 0.3, 2, p.sx, p.sy, hr);
      sg.addColorStop(0, `${hub.color}F2`);
      sg.addColorStop(1, `${hub.color}BA`);
      ctx.fillStyle = sg;
      ctx.beginPath();
      ctx.arc(p.sx, p.sy, hr, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = isDark ? "#0B1120" : "#FFFFFF";
      ctx.lineWidth = 1.8;
      ctx.stroke();

      ctx.fillStyle = "#FFFFFF";
      ctx.font = `700 ${Math.round(13.5 * p.persp)}px "JetBrains Mono", ui-monospace, monospace`;
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(hub.code, p.sx, p.sy + 0.5);
    }

    // 9. Center KNOWLEDGE CORE 4-Point Gemini Star Emblem
    ctx.save();
    ctx.translate(cx, cy);
    ctx.beginPath();
    ctx.arc(0, 0, 29, 0, Math.PI * 2);
    ctx.fillStyle = isDark ? "rgba(15,23,42,0.88)" : "rgba(255,255,255,0.86)";
    ctx.fill();
    ctx.strokeStyle = isDark ? "rgba(129,140,248,0.68)" : "rgba(110,111,224,0.48)";
    ctx.lineWidth = 1.6;
    ctx.stroke();

    // 4-point sharp star
    ctx.fillStyle = isDark ? "#F8FAFC" : "#1D1B2E";
    ctx.beginPath();
    for (let i = 0; i < 8; i++) {
      const a = (i * Math.PI) / 4;
      const rad = i % 2 === 0 ? 19 : 6.2;
      if (i === 0) ctx.moveTo(Math.cos(a) * rad, Math.sin(a) * rad);
      else ctx.lineTo(Math.cos(a) * rad, Math.sin(a) * rad);
    }
    ctx.closePath();
    ctx.fill();
    ctx.restore();

    drawRoundedRect(ctx, cx - 76, cy + 33, 152, 28, 8);
    ctx.fillStyle = isDark ? "rgba(15, 23, 42, 0.94)" : "rgba(255, 255, 255, 0.95)";
    ctx.fill();
    ctx.strokeStyle = isDark ? "rgba(56, 189, 248, 0.4)" : "rgba(22, 22, 29, 0.16)";
    ctx.lineWidth = 1;
    ctx.stroke();
    ctx.textAlign = "center";
    ctx.textBaseline = "alphabetic";
    ctx.fillStyle = isDark ? "#F8FAFC" : "#16161D";
    ctx.font = '700 10px "JetBrains Mono", ui-monospace, monospace';
    ctx.fillText("KNOWLEDGE CORE", cx, cy + 45);
    ctx.fillStyle = isDark ? "#94A3B8" : "#6B6B76";
    ctx.font = '8px "JetBrains Mono", ui-monospace, monospace';
    ctx.fillText("SELF-EVOLVING PIPELINE", cx, cy + 55);

    // 9b. Deterministic Collision-Free Callout Annotation Cards (relaxed against each other, Core & Hub Spheres!)
    const cardW = 160;
    const cardH = 34;
    const callouts = projectedHubs.map(({ hub, p }) => {
      const hr = 19.5 * p.persp;
      const dx = p.sx - cx;
      const dy = p.sy - cy;
      const len = Math.max(1, Math.hypot(dx, dy));
      const dirX = dx / len;
      const dirY = dy / len;
      const rawX = p.sx + dirX * (hr + 46) - cardW * 0.5;
      const rawY = p.sy + dirY * (hr + 42) - cardH * 0.5;
      return {
        hub,
        p,
        hr,
        x: Math.max(14, Math.min(width - cardW - 14, rawX)),
        y: Math.max(44, Math.min(plotH - cardH - 12, rawY)),
      };
    });

    const coreRect = { x: cx - 90, y: cy - 36, w: 180, h: 106 };
    for (let iter = 0; iter < 24; iter++) {
      // Card-to-card separation
      for (let i = 0; i < callouts.length; i++) {
        for (let j = i + 1; j < callouts.length; j++) {
          const a = callouts[i];
          const b = callouts[j];
          const ox = Math.min(a.x + cardW + 8, b.x + cardW + 8) - Math.max(a.x, b.x);
          const oy = Math.min(a.y + cardH + 8, b.y + cardH + 8) - Math.max(a.y, b.y);
          if (ox > 0 && oy > 0) {
            if (oy < ox) {
              const push = oy * 0.55;
              if (a.y <= b.y) {
                a.y -= push;
                b.y += push;
              } else {
                a.y += push;
                b.y -= push;
              }
            } else {
              const push = ox * 0.55;
              if (a.x <= b.x) {
                a.x -= push;
                b.x += push;
              } else {
                a.x += push;
                b.x -= push;
              }
            }
          }
        }
      }

      // Push cards away from Center Core & all 7 Hub Spheres
      for (const c of callouts) {
        // Core exclusion
        const oxC = Math.min(c.x + cardW, coreRect.x + coreRect.w) - Math.max(c.x, coreRect.x);
        const oyC = Math.min(c.y + cardH, coreRect.y + coreRect.h) - Math.max(c.y, coreRect.y);
        if (oxC > 0 && oyC > 0) {
          const dcx = c.x + cardW * 0.5 - cx;
          const dcy = c.y + cardH * 0.5 - cy;
          if (Math.abs(dcx) > Math.abs(dcy)) c.x += dcx >= 0 ? oxC * 0.65 : -oxC * 0.65;
          else c.y += dcy >= 0 ? oyC * 0.65 : -oyC * 0.65;
        }

        // Hub sphere exclusion
        for (const h of projectedHubs) {
          const hr = 22 * h.p.persp;
          const nearX = Math.max(c.x, Math.min(h.p.sx, c.x + cardW));
          const nearY = Math.max(c.y, Math.min(h.p.sy, c.y + cardH));
          const dist = Math.hypot(nearX - h.p.sx, nearY - h.p.sy);
          if (dist < hr + 6) {
            const pdx = c.x + cardW * 0.5 - h.p.sx;
            const pdy = c.y + cardH * 0.5 - h.p.sy;
            const plen = Math.max(1, Math.hypot(pdx, pdy));
            const push = hr + 8 - dist;
            c.x += (pdx / plen) * push * 0.7;
            c.y += (pdy / plen) * push * 0.7;
          }
        }

        // Clamp inside viewport margins
        c.x = Math.max(14, Math.min(width - cardW - 14, c.x));
        c.y = Math.max(44, Math.min(plotH - cardH - 12, c.y));
      }
    }

    // Draw crisp leader lines first, then glass cards on very top
    for (const c of callouts) {
      const cardCenterX = c.x + cardW * 0.5;
      const cardCenterY = c.y + cardH * 0.5;
      const ldx = cardCenterX - c.p.sx;
      const ldy = cardCenterY - c.p.sy;
      const llen = Math.max(1, Math.hypot(ldx, ldy));
      const anchorX = c.p.sx + (ldx / llen) * (c.hr + 5);
      const anchorY = c.p.sy + (ldy / llen) * (c.hr + 5);
      const attachX = cardCenterX < c.p.sx ? c.x + cardW : c.x;
      const attachY = cardCenterY;
      const elbowX = anchorX + (attachX - anchorX) * 0.45;
      const elbowY = attachY;

      ctx.strokeStyle = isDark ? `${c.hub.color}88` : "rgba(22,22,29,0.28)";
      ctx.lineWidth = 0.95;
      ctx.beginPath();
      ctx.moveTo(anchorX, anchorY);
      ctx.lineTo(elbowX, elbowY);
      ctx.lineTo(attachX, attachY);
      ctx.stroke();

      ctx.fillStyle = c.hub.color;
      ctx.beginPath();
      ctx.arc(anchorX, anchorY, 2.2, 0, Math.PI * 2);
      ctx.fill();
    }

    for (const c of callouts) {
      drawRoundedRect(ctx, c.x, c.y, cardW, cardH, 7);
      ctx.fillStyle = isDark ? "rgba(15, 23, 42, 0.93)" : "rgba(255, 255, 255, 0.94)";
      ctx.fill();
      ctx.strokeStyle = isDark ? `${c.hub.color}66` : "rgba(22, 22, 29, 0.14)";
      ctx.lineWidth = 1;
      ctx.stroke();

      // Left color accent bar
      drawRoundedRect(ctx, c.x + 3.5, c.y + 5.5, 3, cardH - 11, 1.5);
      ctx.fillStyle = c.hub.color;
      ctx.fill();

      ctx.textAlign = "left";
      ctx.textBaseline = "alphabetic";
      ctx.fillStyle = isDark ? "#F8FAFC" : "#16161D";
      ctx.font = '700 9.5px "JetBrains Mono", ui-monospace, monospace';
      ctx.fillText(`${c.hub.code} ${c.hub.title}`, c.x + 11, c.y + 14.5);
      ctx.fillStyle = isDark ? "#94A3B8" : "#6B6B76";
      ctx.font = '8.5px "JetBrains Mono", ui-monospace, monospace';
      ctx.fillText(`★ ${c.hub.count}n · ${c.hub.subtitle}`, c.x + 11, c.y + 27);
    }

    // 10. Top-left & Top-right Camera HUD
    ctx.textAlign = "left";
    ctx.fillStyle = isDark ? "#F8FAFC" : "#16161D";
    ctx.font = '700 10px "JetBrains Mono", ui-monospace, monospace';
    ctx.fillText("topology://ai-knowledge-cockpit/self-evolving-loop", 14, 19);
    ctx.fillStyle = isDark ? "#94A3B8" : "#6B6B76";
    ctx.font = '9px "JetBrains Mono", ui-monospace, monospace';
    ctx.fillText(
      `${positioned.length} nodes · ${richEdges.length} edges · ${frameState.activePackets.length} packets · 7 hubs`,
      14,
      32
    );

    ctx.textAlign = "right";
    ctx.fillStyle = isDark ? "#F8FAFC" : "#16161D";
    ctx.font = '700 10px "JetBrains Mono", ui-monospace, monospace';
    ctx.fillText(
      `CAM az ${effAz.toFixed(1)}°  el ${effEl.toFixed(1)}°  fov ${frameState.camFovDeg}°`,
      width - 14,
      19
    );
    ctx.fillStyle = isDark ? "#94A3B8" : "#6B6B76";
    ctx.font = '9px "JetBrains Mono", ui-monospace, monospace';
    ctx.fillText(
      `sweep ${((frameState.progress * 360) % 360).toFixed(0)}° · ${frameState.eventsPerSec} ev/s`,
      width - 14,
      32
    );

    // XYZ Gizmo
    const gx = width - 34;
    const gy = plotH - 26;
    const axes: Array<{ v: Vec3; color: string; label: string }> = [
      { v: { x: 1, y: 0, z: 0 }, color: "#E05A5A", label: "X" },
      { v: { x: 0, y: 1, z: 0 }, color: "#249E72", label: "Y" },
      { v: { x: 0, y: 0, z: 1 }, color: "#3686E6", label: "Z" },
    ];
    for (const ax of axes) {
      const p = project3D(ax.v, azRad, elRad, gx, gy, 17);
      ctx.strokeStyle = ax.color;
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.moveTo(gx, gy);
      ctx.lineTo(p.sx, p.sy);
      ctx.stroke();
      ctx.fillStyle = ax.color;
      ctx.font = '8px "JetBrains Mono", ui-monospace, monospace';
      ctx.textAlign = "center";
      ctx.fillText(ax.label, p.sx + (p.sx - gx) * 0.25, p.sy + (p.sy - gy) * 0.25);
    }

    // 11. Bottom Legend Row + 7-Segment Proportion Color Bar (exact Synapse366 bottom ribbon!)
    ctx.fillStyle = isDark ? "#0D1324" : "#FFFFFF";
    ctx.fillRect(0, plotH, width, footerH);
    ctx.strokeStyle = isDark ? "#1E293B" : "#E4E2DC";
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(0, plotH);
    ctx.lineTo(width, plotH);
    ctx.stroke();

    const legendItems = [
      { label: "lesson", color: "#E05A5A" },
      { label: "concept", color: "#9364D6" },
      { label: "experiment", color: "#656BE0" },
      { label: "pipeline", color: "#3686E6" },
      { label: "x-style", color: "#249E72" },
    ];
    let lx = 14;
    const ly = plotH + 14;
    ctx.textAlign = "left";
    ctx.font = '9px "JetBrains Mono", ui-monospace, monospace';
    for (const item of legendItems) {
      ctx.fillStyle = item.color;
      ctx.beginPath();
      ctx.arc(lx + 4, ly - 3, 3.2, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = isDark ? "#CBD5E1" : "#52525B";
      ctx.fillText(item.label, lx + 11, ly);
      lx += ctx.measureText(item.label).width + 24;
    }

    ctx.textAlign = "right";
    ctx.fillStyle = isDark ? "#34D399" : "#1F9D6B";
    ctx.font = '700 9.5px "JetBrains Mono", ui-monospace, monospace';
    ctx.fillText(
      `LOOP #${String(Math.max(1, frameState.visibleEvents.length)).padStart(3, "0")} · + KEPT ${frameState.kept + frameState.committed} ↑ · 7/7 active`,
      width - 14,
      ly
    );

    // 7-segment colored proportion bar
    const barY = plotH + 24;
    const barH = 12;
    const barX = 14;
    const barW = width - 28;
    const totalCount = Math.max(1, hubCenters.reduce((s, h) => s + Math.max(4, h.count), 0));
    let curX = barX;
    for (let i = 0; i < hubCenters.length; i++) {
      const h = hubCenters[i];
      const segW = (Math.max(4, h.count) / totalCount) * barW;
      ctx.fillStyle = h.color;
      ctx.fillRect(curX, barY, Math.max(2, segW - 1.5), barH);
      if (segW > 76) {
        ctx.fillStyle = "#FFFFFF";
        ctx.textAlign = "left";
        ctx.font = '700 8px "JetBrains Mono", ui-monospace, monospace';
        ctx.fillText(`${h.code} ${h.key} ${h.count}`, curX + 4, barY + 9);
      }
      curX += segW;
    }
  }, [layout, frameState, width, height, isEmpty, hovered, theme, azOffset, elOffset, zoom, interactive]);

  const handleMouseMove = (e: React.MouseEvent<HTMLCanvasElement>) => {
    if (interactive && dragRef.current.active) {
      const dx = e.clientX - dragRef.current.x;
      const dy = e.clientY - dragRef.current.y;
      if (Math.abs(dx) > 2 || Math.abs(dy) > 2) dragRef.current.moved = true;
      dragRef.current.x = e.clientX;
      dragRef.current.y = e.clientY;
      setAzOffset((a) => a + dx * 0.45);
      setElOffset((el) => Math.max(-40, Math.min(40, el + dy * 0.35)));
      return;
    }

    const rect = e.currentTarget.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    const mx = ((e.clientX - rect.left) / rect.width) * width;
    const my = ((e.clientY - rect.top) / rect.height) * height;
    let best: ScreenHitNode | null = null;
    let bestDist = Infinity;
    for (const h of screenHitsRef.current) {
      const d = Math.hypot(mx - h.sx, my - h.sy);
      if (d <= h.r && d < bestDist) {
        best = h;
        bestDist = d;
      }
    }
    if (best) setHovered({ node: best.node, x: best.sx, y: best.sy });
    else if (hovered) setHovered(null);
  };

  const isDark = theme === "dark";

  return (
    <div
      className={`relative overflow-hidden rounded-[14px] border ${
        isDark ? "border-[#1E293B] bg-[#090D18]" : "border-[#E4E2DC] bg-[#F7F6F1]"
      }`}
      style={{ width, height }}
      onDragOver={(e) => {
        if (onFileDrop) e.preventDefault();
      }}
      onDrop={(e) => {
        if (!onFileDrop) return;
        e.preventDefault();
        const dropped = Array.from(e.dataTransfer.files);
        if (dropped.length > 0) onFileDrop(dropped);
      }}
    >
      <canvas
        ref={canvasRef}
        style={{
          width,
          height,
          display: "block",
          cursor: dragRef.current.active ? "grabbing" : hovered ? "pointer" : interactive ? "grab" : "default",
        }}
        onMouseDown={(e) => {
          if (!interactive) return;
          dragRef.current = { active: true, x: e.clientX, y: e.clientY, moved: false };
        }}
        onMouseUp={() => {
          const wasClick = dragRef.current.active && !dragRef.current.moved;
          dragRef.current.active = false;
          if (wasClick && hovered && hovered.node.sourceNodeId && onNodeClick) {
            const orig = nodes.find((x) => x.id === hovered.node.sourceNodeId);
            if (orig) onNodeClick(orig);
          }
        }}
        onMouseMove={handleMouseMove}
        onMouseLeave={() => {
          dragRef.current.active = false;
          setHovered(null);
        }}
        onWheel={(e) => {
          if (!interactive) return;
          e.preventDefault();
          setZoom((z) => Math.max(0.75, Math.min(1.65, Number((z - e.deltaY * 0.0008).toFixed(2)))));
        }}
      />
      {hovered && (
        <div
          className={`pointer-events-none absolute z-10 max-w-[270px] rounded-xl border px-3 py-2 text-[11px] shadow-lg backdrop-blur ${
            isDark
              ? "border-[#38BDF8]/40 bg-[#0F172A]/95 text-[#F8FAFC]"
              : "border-[#E4E2DC] bg-white/95 text-[#16161D]"
          }`}
          style={{
            left: Math.min(width - 280, Math.max(12, hovered.x + 14)),
            top: Math.min(height - 100, Math.max(12, hovered.y - 12)),
            fontFamily: '"JetBrains Mono", ui-monospace, monospace',
          }}
        >
          <div className="flex items-center justify-between gap-2 text-[9.5px] opacity-75">
            <span className="uppercase">{hovered.node.kind} · {hovered.node.domain}</span>
            <span className={hovered.node.verified ? "font-semibold text-[#1F9D6B]" : "opacity-60"}>
              {hovered.node.verified ? "VERIFIED" : "STAGED"}
            </span>
          </div>
          <div className="mt-0.5 font-sans text-xs font-semibold">{hovered.node.title}</div>
          <div className="mt-0.5 text-[9.5px] opacity-70">
            {hovered.node.slug} {hovered.node.sourceNodeId && onNodeClick ? "· 点击展开详情" : ""}
          </div>
        </div>
      )}
    </div>
  );
}
