"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { hashString, mulberry32, type ComputedFrameState } from "@/lib/telemetry/deterministic";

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

const CLUSTER_COLORS_LIGHT = [
  "#E0605A",
  "#E27FA8",
  "#9B6BD6",
  "#6E6FE0",
  "#3E8EE6",
  "#2F5FB8",
  "#2FA57A",
  "#C9A23A",
];

const CLUSTER_COLORS_DARK = [
  "#FF6B6B",
  "#F472B6",
  "#C084FC",
  "#818CF8",
  "#38BDF8",
  "#60A5FA",
  "#34D399",
  "#FBBF24",
];

interface Vec3 {
  x: number;
  y: number;
  z: number;
}

interface PositionedNode extends TopologyNode {
  pos: Vec3;
  clusterIdx: number;
  color: string;
}

interface ScreenHitNode {
  node: PositionedNode;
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

  const camDist = 4.6;
  const persp = camDist / Math.max(0.8, camDist - z2);
  return {
    sx: cx + x1 * scale * persp,
    sy: cy - y2 * scale * persp,
    depth: z2,
    persp,
  };
}

export function TopologyCanvas({
  nodes,
  edges,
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
  const [hovered, setHovered] = useState<{ node: PositionedNode; x: number; y: number } | null>(
    null
  );
  // User interactive orbit offset (disabled when interactive=false e.g. video export)
  const [azOffset, setAzOffset] = useState(0);
  const [elOffset, setElOffset] = useState(0);
  const [zoom, setZoom] = useState(1);
  const dragRef = useRef<{ active: boolean; x: number; y: number; moved: boolean }>({
    active: false,
    x: 0,
    y: 0,
    moved: false,
  });

  const palette = theme === "dark" ? CLUSTER_COLORS_DARK : CLUSTER_COLORS_LIGHT;

  // Precompute deterministic 3D spherical cluster layout (zero per-frame hashing)
  const layout = useMemo(() => {
    const domains = Array.from(new Set(nodes.map((n) => n.domain || "general"))).sort();
    const clusterCenters: Array<{ domain: string; center: Vec3; color: string; count: number }> =
      domains.slice(0, 8).map((domain, idx) => {
        const angle = (idx / Math.max(1, Math.min(8, domains.length))) * Math.PI * 2;
        const elev = idx % 2 === 0 ? 0.25 : -0.22;
        return {
          domain,
          center: {
            x: Math.cos(angle) * 1.16,
            y: elev,
            z: Math.sin(angle) * 1.16,
          },
          color: palette[idx % palette.length],
          count: 0,
        };
      });

    const positioned: PositionedNode[] = [];
    const byId = new Map<number, PositionedNode>();

    for (const n of nodes) {
      const cIdx = Math.max(
        0,
        clusterCenters.findIndex((c) => c.domain === (n.domain || "general"))
      );
      const cluster = clusterCenters[cIdx] ?? {
        domain: "general",
        center: { x: 0, y: 0, z: 0 },
        color: palette[0],
        count: 0,
      };
      cluster.count++;
      const rng = mulberry32(hashString(`${n.slug}:${n.id}`));
      const theta = rng() * Math.PI * 2;
      const phi = Math.acos(2 * rng() - 1);
      const radius = 0.16 + ((n.level || 1) - 1) * 0.08 + rng() * 0.23;
      const pos: Vec3 = {
        x: cluster.center.x + radius * Math.sin(phi) * Math.cos(theta),
        y: cluster.center.y + radius * Math.cos(phi) * 0.75,
        z: cluster.center.z + radius * Math.sin(phi) * Math.sin(theta),
      };
      const pn: PositionedNode = {
        ...n,
        pos,
        clusterIdx: cIdx,
        color: cluster.color,
      };
      positioned.push(pn);
      byId.set(n.id, pn);
    }

    return { clusterCenters, positioned, byId };
  }, [nodes, palette]);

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

    // 1. Background canvas fill
    if (isDark) {
      const bgGrad = ctx.createRadialGradient(
        width * 0.5,
        height * 0.5,
        40,
        width * 0.5,
        height * 0.5,
        Math.max(width, height) * 0.72
      );
      bgGrad.addColorStop(0, "#10172A");
      bgGrad.addColorStop(0.6, "#090D18");
      bgGrad.addColorStop(1, "#05070E");
      ctx.fillStyle = bgGrad;
    } else {
      ctx.fillStyle = "#F3F2EE";
    }
    ctx.fillRect(0, 0, width, height);

    const cx = width * 0.5;
    const cy = height * 0.51;
    const effZoom = interactive ? zoom : 1;
    const baseScale = Math.min(width, height) * 0.34 * effZoom;
    const effAz = (frameState.camAzDeg + (interactive ? azOffset : 0) + 3600) % 360;
    const effEl = Math.max(-45, Math.min(60, frameState.camElDeg + (interactive ? elOffset : 0)));
    const azRad = (effAz * Math.PI) / 180;
    const elRad = (effEl * Math.PI) / 180;

    // 2. Laboratory Cartesian + Polar Radar Grid
    ctx.save();
    ctx.strokeStyle = isDark ? "rgba(56, 189, 248, 0.065)" : "rgba(20, 20, 30, 0.05)";
    ctx.lineWidth = 1;
    const gridStep = 44;
    for (let x = cx % gridStep; x < width; x += gridStep) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, height);
      ctx.stroke();
    }
    for (let y = cy % gridStep; y < height; y += gridStep) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(width, y);
      ctx.stroke();
    }

    const maxR = Math.min(width, height) * 0.44 * effZoom;

    // Rotating subtle radar sweep arc (deterministic from frame)
    if (!isEmpty) {
      const sweepAngle = (frameState.progress * Math.PI * 6) % (Math.PI * 2);
      ctx.save();
      ctx.translate(cx, cy);
      ctx.rotate(sweepAngle);
      const sweepGrad = ctx.createRadialGradient(0, 0, 14, 0, 0, maxR);
      sweepGrad.addColorStop(0, isDark ? "rgba(56, 189, 248, 0.16)" : "rgba(110, 111, 224, 0.11)");
      sweepGrad.addColorStop(1, isDark ? "rgba(56, 189, 248, 0)" : "rgba(110, 111, 224, 0)");
      ctx.fillStyle = sweepGrad;
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.arc(0, 0, maxR, -0.45, 0);
      ctx.closePath();
      ctx.fill();

      ctx.strokeStyle = isDark ? "rgba(56, 189, 248, 0.35)" : "rgba(110, 111, 224, 0.28)";
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.moveTo(16, 0);
      ctx.lineTo(maxR, 0);
      ctx.stroke();
      ctx.restore();
    }

    // 9 concentric pipeline gate rings with micro labels
    const gateLabels = ["G1 INGEST", "G2 DEDUP", "", "", "G5 PII GATE", "", "", "", "G9 STAGE"];
    for (let rIdx = 0; rIdx < 9; rIdx++) {
      const r = maxR * (1 - rIdx * 0.085);
      const isPiiRing = rIdx === 4;
      const isPulsing = frameState.gatePulseRing === rIdx;
      ctx.beginPath();
      ctx.setLineDash(isPiiRing ? [6, 3] : [2, 5]);
      if (isPiiRing && frameState.piiFlash > 0.05) {
        ctx.strokeStyle = `rgba(239, 68, 68, ${0.42 + frameState.piiFlash * 0.55})`;
        ctx.lineWidth = 2.4;
      } else if (isPulsing) {
        ctx.strokeStyle = isDark ? "rgba(52, 211, 153, 0.72)" : "rgba(31, 157, 107, 0.55)";
        ctx.lineWidth = 1.8;
      } else {
        ctx.strokeStyle = isDark ? "rgba(148, 163, 184, 0.14)" : "rgba(22, 22, 29, 0.085)";
        ctx.lineWidth = 1;
      }
      ctx.arc(cx, cy, r, 0, Math.PI * 2);
      ctx.stroke();

      if (gateLabels[rIdx]) {
        ctx.setLineDash([]);
        ctx.fillStyle =
          isPiiRing && frameState.piiFlash > 0.05
            ? "#EF4444"
            : isDark
            ? "rgba(148, 163, 184, 0.55)"
            : "rgba(107, 107, 118, 0.55)";
        ctx.font = '8px "JetBrains Mono", ui-monospace, monospace';
        ctx.textAlign = "center";
        ctx.fillText(gateLabels[rIdx], cx, cy - r - 3);
      }
    }
    ctx.setLineDash([]);

    // Polar angle ticks
    ctx.fillStyle = isDark ? "rgba(148, 163, 184, 0.55)" : "rgba(107, 107, 118, 0.55)";
    ctx.font = '9.5px "JetBrains Mono", ui-monospace, monospace';
    ctx.textAlign = "center";
    for (let deg = 0; deg < 360; deg += 45) {
      const a = (deg * Math.PI) / 180;
      const tx = cx + Math.cos(a) * (maxR + 14);
      const ty = cy + Math.sin(a) * (maxR + 14);
      ctx.fillText(`${deg}°`, tx, ty + 3);
    }
    ctx.restore();

    const { clusterCenters, positioned, byId } = layout;

    // 3. Soft radial diffuse cluster glows
    for (const c of clusterCenters) {
      const p = project3D(c.center, azRad, elRad, cx, cy, baseScale);
      const glowR = (isDark ? 88 : 74) * p.persp;
      const grad = ctx.createRadialGradient(p.sx, p.sy, 4, p.sx, p.sy, glowR);
      grad.addColorStop(0, isDark ? `${c.color}48` : `${c.color}38`);
      grad.addColorStop(0.55, isDark ? `${c.color}18` : `${c.color}14`);
      grad.addColorStop(1, `${c.color}00`);
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(p.sx, p.sy, glowR, 0, Math.PI * 2);
      ctx.fill();
    }

    // Center core pulse aura
    const breathe = 1 + Math.sin(frameState.progress * Math.PI * 8) * 0.08;
    const coreGrad = ctx.createRadialGradient(cx, cy, 4, cx, cy, 84 * breathe);
    coreGrad.addColorStop(0, isDark ? "rgba(129, 140, 248, 0.42)" : "rgba(110, 111, 224, 0.28)");
    coreGrad.addColorStop(1, "rgba(110, 111, 224, 0)");
    ctx.fillStyle = coreGrad;
    ctx.beginPath();
    ctx.arc(cx, cy, 84 * breathe, 0, Math.PI * 2);
    ctx.fill();

    // 4. Knowledge relation edges + deterministic synaptic flow pulses along edges
    const hoveredId = hovered?.node.id ?? null;
    ctx.save();
    for (let eIdx = 0; eIdx < edges.length; eIdx++) {
      const e = edges[eIdx];
      const a = byId.get(e.from_id);
      const b = byId.get(e.to_id);
      if (!a || !b) continue;
      const pa = project3D(a.pos, azRad, elRad, cx, cy, baseScale);
      const pb = project3D(b.pos, azRad, elRad, cx, cy, baseScale);
      const isHighlighted = hoveredId !== null && (e.from_id === hoveredId || e.to_id === hoveredId);
      ctx.strokeStyle = isHighlighted
        ? isDark
          ? "#38BDF8"
          : "#6E6FE0"
        : isDark
        ? "rgba(148, 163, 184, 0.20)"
        : "rgba(22, 22, 29, 0.14)";
      ctx.lineWidth = isHighlighted ? 2.1 : 0.9;
      ctx.beginPath();
      ctx.moveTo(pa.sx, pa.sy);
      ctx.lineTo(pb.sx, pb.sy);
      ctx.stroke();

      // Synaptic data pulse travelling along real knowledge edges (1 of every 3 edges + highlighted edges)
      if (!isEmpty && (isHighlighted || eIdx % 3 === 0)) {
        const phase = (frameState.progress * 5 + (eIdx * 0.173)) % 1;
        const px = pa.sx + (pb.sx - pa.sx) * phase;
        const py = pa.sy + (pb.sy - pa.sy) * phase;
        ctx.fillStyle = isHighlighted ? "#38BDF8" : a.color;
        ctx.beginPath();
        ctx.arc(px, py, isHighlighted ? 2.6 : 1.7, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    // Spokes from cluster hubs to center core + flowing energy dots
    for (let cIdx = 0; cIdx < clusterCenters.length; cIdx++) {
      const c = clusterCenters[cIdx];
      const p = project3D(c.center, azRad, elRad, cx, cy, baseScale);
      ctx.strokeStyle = isDark ? `${c.color}66` : `${c.color}55`;
      ctx.lineWidth = 1.25;
      ctx.beginPath();
      ctx.moveTo(cx, cy);
      ctx.lineTo(p.sx, p.sy);
      ctx.stroke();

      if (!isEmpty) {
        const spPhase = (frameState.progress * 4 + cIdx * 0.125) % 1;
        const px = p.sx + (cx - p.sx) * spPhase;
        const py = p.sy + (cy - p.sy) * spPhase;
        ctx.fillStyle = c.color;
        ctx.beginPath();
        ctx.arc(px, py, 2.3, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    ctx.restore();

    // 5. Depth-sorted knowledge nodes + screen hit targets
    const projectedNodes = positioned
      .map((n) => ({
        n,
        p: project3D(n.pos, azRad, elRad, cx, cy, baseScale),
      }))
      .sort((a, b) => a.p.depth - b.p.depth);

    const hits: ScreenHitNode[] = [];
    for (const { n, p } of projectedNodes) {
      const isVerified = n.confidence === "verified";
      const isHovered = hoveredId === n.id;
      const r = (isHovered ? 7 : isVerified ? 4.4 : 2.7) * p.persp;
      hits.push({ node: n, sx: p.sx, sy: p.sy, r: Math.max(9, r + 4) });

      if (isHovered) {
        ctx.beginPath();
        ctx.arc(p.sx, p.sy, r + 6, 0, Math.PI * 2);
        ctx.strokeStyle = isDark ? "rgba(56,189,248,0.65)" : "rgba(110,111,224,0.55)";
        ctx.lineWidth = 1.5;
        ctx.stroke();
      }

      ctx.beginPath();
      ctx.arc(p.sx, p.sy, r, 0, Math.PI * 2);
      ctx.fillStyle = isHovered
        ? isDark
          ? "#FFFFFF"
          : "#16161D"
        : isVerified
        ? n.color
        : `${n.color}88`;
      ctx.fill();
      if (isVerified || isHovered) {
        ctx.strokeStyle = isDark ? "#0B1120" : "#FFFFFF";
        ctx.lineWidth = isHovered ? 2 : 1.1;
        ctx.stroke();
      }
    }
    screenHitsRef.current = hits;

    // Cluster hub badges (01..08)
    for (let i = 0; i < clusterCenters.length; i++) {
      const c = clusterCenters[i];
      const p = project3D(c.center, azRad, elRad, cx, cy, baseScale);
      const hr = 13.5 * p.persp;
      ctx.beginPath();
      ctx.arc(p.sx, p.sy, hr, 0, Math.PI * 2);
      ctx.fillStyle = `${c.color}DD`;
      ctx.fill();
      ctx.strokeStyle = isDark ? "#0F172A" : "#FFFFFF";
      ctx.lineWidth = 1.6;
      ctx.stroke();

      ctx.fillStyle = "#FFFFFF";
      ctx.font = `700 ${Math.round(9 * p.persp)}px "JetBrains Mono", ui-monospace, monospace`;
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(`0${i + 1}`, p.sx, p.sy);

      ctx.textAlign = "left";
      const label = `${c.domain.toUpperCase()} · ${c.count}`;
      ctx.font = '9px "JetBrains Mono", ui-monospace, monospace';
      const tw = ctx.measureText(label).width + 12;
      const bx = p.sx + hr + 6;
      const by = p.sy - 8.5;
      ctx.fillStyle = isDark ? "rgba(15, 23, 42, 0.86)" : "rgba(255, 255, 255, 0.90)";
      ctx.fillRect(bx, by, tw, 17);
      ctx.strokeStyle = isDark ? "rgba(148, 163, 184, 0.25)" : "#E4E2DC";
      ctx.lineWidth = 1;
      ctx.strokeRect(bx, by, tw, 17);
      ctx.fillStyle = isDark ? "#E2E8F0" : "#16161D";
      ctx.fillText(label, bx + 6, by + 9.5);
    }

    // 6. Center KNOWLEDGE CORE star + double halo ring
    ctx.save();
    ctx.translate(cx, cy);
    ctx.strokeStyle = isDark ? "rgba(129,140,248,0.5)" : "rgba(22,22,29,0.22)";
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.arc(0, 0, 21 * breathe, 0, Math.PI * 2);
    ctx.stroke();

    ctx.fillStyle = isDark ? "#F8FAFC" : "#16161D";
    ctx.beginPath();
    for (let i = 0; i < 8; i++) {
      const a = (i * Math.PI) / 4;
      const rad = i % 2 === 0 ? 15.5 : 6.2;
      if (i === 0) ctx.moveTo(Math.cos(a) * rad, Math.sin(a) * rad);
      else ctx.lineTo(Math.cos(a) * rad, Math.sin(a) * rad);
    }
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = isDark ? "#38BDF8" : "#FFFFFF";
    ctx.lineWidth = 1.5;
    ctx.stroke();
    ctx.restore();

    ctx.fillStyle = isDark ? "rgba(15, 23, 42, 0.92)" : "rgba(255, 255, 255, 0.94)";
    ctx.fillRect(cx - 68, cy + 22, 136, 26);
    ctx.strokeStyle = isDark ? "rgba(56, 189, 248, 0.35)" : "#E4E2DC";
    ctx.strokeRect(cx - 68, cy + 22, 136, 26);
    ctx.fillStyle = isDark ? "#F8FAFC" : "#16161D";
    ctx.font = '700 10px "JetBrains Mono", ui-monospace, monospace';
    ctx.textAlign = "center";
    ctx.fillText("KNOWLEDGE CORE", cx, cy + 33);
    ctx.fillStyle = isDark ? "#94A3B8" : "#6B6B76";
    ctx.font = '8px "JetBrains Mono", ui-monospace, monospace';
    ctx.fillText(`${nodes.length} NODES · ${edges.length} EDGES`, cx, cy + 43);

    // 7. 5 Outer Source Ports (AI-Learning-Lab, Upload, X Radar, External KB, Spark)
    const ports = [
      { label: "AI-LEARNING-LAB", angle: -Math.PI * 0.80, color: "#2FA57A" },
      { label: "UPLOAD INGEST", angle: Math.PI * 0.80, color: "#3E8EE6" },
      { label: "X STYLE RADAR", angle: -Math.PI * 0.20, color: "#9B6BD6" },
      { label: "EXTERNAL KB ABSORB", angle: -Math.PI * 0.50, color: "#C9A23A" },
      { label: "SPARK INSPIRATION", angle: Math.PI * 0.20, color: "#E0605A" },
    ];
    for (const pt of ports) {
      const px = cx + Math.cos(pt.angle) * (maxR + 4);
      const py = cy + Math.sin(pt.angle) * (maxR + 4);
      ctx.beginPath();
      ctx.arc(px, py, 4.5, 0, Math.PI * 2);
      ctx.fillStyle = pt.color;
      ctx.fill();
      ctx.fillStyle = isDark ? "#94A3B8" : "#6B6B76";
      ctx.font = '8.5px "JetBrains Mono", ui-monospace, monospace';
      ctx.textAlign =
        Math.abs(Math.cos(pt.angle)) < 0.2 ? "center" : Math.cos(pt.angle) < 0 ? "left" : "right";
      const dx = Math.abs(Math.cos(pt.angle)) < 0.2 ? 0 : Math.cos(pt.angle) < 0 ? 9 : -9;
      const dy = Math.abs(Math.cos(pt.angle)) < 0.2 ? -9 : 3;
      ctx.fillText(pt.label, px + dx, py + dy);
    }

    // 8. Active event-driven packets with comet trails
    if (!isEmpty) {
      for (const pkt of frameState.activePackets) {
        const portAngle = pkt.source.startsWith("upload")
          ? Math.PI * 0.80
          : pkt.source.startsWith("inspiration")
          ? Math.PI * 0.20
          : pkt.source.startsWith("x:") || pkt.source.startsWith("feed")
          ? -Math.PI * 0.20
          : pkt.source.startsWith("kb:")
          ? -Math.PI * 0.50
          : -Math.PI * 0.80;

        const targetR = maxR * (1 - pkt.ringIndex * 0.085);
        const startR = maxR;
        const baseAlpha = pkt.status === "dropped" ? Math.max(0, 1 - pkt.progress * 1.35) : 0.96;

        // 4-step fading comet trail
        for (let t = 4; t >= 1; t--) {
          const tp = Math.max(0, pkt.progress - t * 0.035);
          const tr = startR + (targetR - startR) * Math.min(1, tp * 1.4);
          const ta = portAngle + tp * 1.25 + (pkt.id % 7) * 0.08;
          const tx = cx + Math.cos(ta) * tr;
          const ty = cy + Math.sin(ta) * tr;
          ctx.save();
          ctx.globalAlpha = baseAlpha * (0.28 - t * 0.055);
          ctx.fillStyle = pkt.color;
          ctx.beginPath();
          ctx.arc(tx, ty, Math.max(1.2, 3.6 - t * 0.6), 0, Math.PI * 2);
          ctx.fill();
          ctx.restore();
        }

        const r = startR + (targetR - startR) * Math.min(1, pkt.progress * 1.4);
        const spiralAngle = portAngle + pkt.progress * 1.25 + (pkt.id % 7) * 0.08;
        const px = cx + Math.cos(spiralAngle) * r;
        const py = cy + Math.sin(spiralAngle) * r;

        ctx.save();
        ctx.globalAlpha = baseAlpha;
        ctx.fillStyle = pkt.color;
        if (pkt.shape === "square") {
          ctx.fillRect(px - 4.2, py - 4.2, 8.4, 8.4);
        } else if (pkt.shape === "diamond") {
          ctx.translate(px, py);
          ctx.rotate(Math.PI / 4);
          ctx.fillRect(-3.8, -3.8, 7.6, 7.6);
        } else if (pkt.shape === "dot") {
          ctx.beginPath();
          ctx.arc(px, py, 3.1, 0, Math.PI * 2);
          ctx.fill();
        } else {
          ctx.beginPath();
          ctx.arc(px, py, 4.3, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.restore();
      }
    }

    // 9. HUD & XYZ Gizmo
    ctx.textAlign = "left";
    ctx.fillStyle = isDark ? "#F8FAFC" : "#16161D";
    ctx.font = '700 10px "JetBrains Mono", ui-monospace, monospace';
    ctx.fillText(
      `topology://ai-knowledge-cockpit/${isDark ? "deep-orbit" : "lab-light"}`,
      14,
      20
    );
    ctx.fillStyle = isDark ? "#94A3B8" : "#6B6B76";
    ctx.font = '9.5px "JetBrains Mono", ui-monospace, monospace';
    ctx.fillText(
      `${nodes.length} nodes · ${edges.length} edges · ${frameState.activePackets.length} packets · ${clusterCenters.length} hubs`,
      14,
      34
    );

    ctx.textAlign = "right";
    ctx.fillStyle = isDark ? "#F8FAFC" : "#16161D";
    ctx.font = '700 10px "JetBrains Mono", ui-monospace, monospace';
    ctx.fillText(
      `CAM az ${effAz.toFixed(1)}°  el ${effEl.toFixed(1)}°  fov ${frameState.camFovDeg}°  zoom ${effZoom.toFixed(2)}x`,
      width - 14,
      20
    );
    ctx.fillStyle = isDark ? "#94A3B8" : "#6B6B76";
    ctx.font = '9.5px "JetBrains Mono", ui-monospace, monospace';
    ctx.fillText(
      `frame ${frameState.frame}/${frameState.totalFrames} · ${frameState.eventsPerSec} ev/s`,
      width - 14,
      34
    );

    const gx = width - 38;
    const gy = height - 34;
    const axes: Array<{ v: Vec3; color: string; label: string }> = [
      { v: { x: 1, y: 0, z: 0 }, color: "#F87171", label: "X" },
      { v: { x: 0, y: 1, z: 0 }, color: "#34D399", label: "Y" },
      { v: { x: 0, y: 0, z: 1 }, color: "#38BDF8", label: "Z" },
    ];
    for (const ax of axes) {
      const p = project3D(ax.v, azRad, elRad, gx, gy, 18);
      ctx.strokeStyle = ax.color;
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(gx, gy);
      ctx.lineTo(p.sx, p.sy);
      ctx.stroke();
      ctx.fillStyle = ax.color;
      ctx.font = '8px "JetBrains Mono", ui-monospace, monospace';
      ctx.textAlign = "center";
      ctx.fillText(ax.label, p.sx + (p.sx - gx) * 0.25, p.sy + (p.sy - gy) * 0.25);
    }
  }, [layout, nodes.length, edges, frameState, width, height, isEmpty, hovered, theme, azOffset, elOffset, zoom, interactive]);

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
        isDark ? "border-[#1E293B] bg-[#090D18]" : "border-[#E4E2DC] bg-[#F3F2EE]"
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
          if (wasClick && hovered && onNodeClick) {
            onNodeClick(hovered.node);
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
            top: Math.min(height - 86, Math.max(12, hovered.y - 12)),
            fontFamily: '"JetBrains Mono", ui-monospace, monospace',
          }}
        >
          <div className="flex items-center justify-between gap-2 text-[9.5px] opacity-75">
            <span className="uppercase">{hovered.node.domain}</span>
            <span
              className={
                hovered.node.confidence === "verified" ? "font-semibold text-[#34D399]" : "opacity-60"
              }
            >
              {hovered.node.confidence.toUpperCase()}
            </span>
          </div>
          <div className="mt-0.5 font-sans text-xs font-semibold">{hovered.node.title}</div>
          <div className="mt-0.5 text-[9.5px] opacity-70">
            slug: {hovered.node.slug} {onNodeClick ? "· 点击查看详情" : ""}
          </div>
        </div>
      )}
    </div>
  );
}
