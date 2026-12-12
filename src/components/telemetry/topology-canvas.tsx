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

const CLUSTER_COLORS = [
  "#E0605A",
  "#E27FA8",
  "#9B6BD6",
  "#6E6FE0",
  "#3E8EE6",
  "#2F5FB8",
  "#2FA57A",
  "#C9A23A",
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
  onFileDrop,
}: {
  nodes: TopologyNode[];
  edges: TopologyEdge[];
  frameState: ComputedFrameState;
  width: number;
  height: number;
  isEmpty: boolean;
  onFileDrop?: (files: File[]) => void;
}) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const screenHitsRef = useRef<ScreenHitNode[]>([]);
  const [hovered, setHovered] = useState<{ node: PositionedNode; x: number; y: number } | null>(
    null
  );

  // Memoize 3D spherical cluster layout so 60fps render loop does zero hashing/layout work
  const layout = useMemo(() => {
    const domains = Array.from(new Set(nodes.map((n) => n.domain || "general"))).sort();
    const clusterCenters: Array<{ domain: string; center: Vec3; color: string; count: number }> =
      domains.slice(0, 8).map((domain, idx) => {
        const angle = (idx / Math.max(1, Math.min(8, domains.length))) * Math.PI * 2;
        const elev = idx % 2 === 0 ? 0.24 : -0.22;
        return {
          domain,
          center: {
            x: Math.cos(angle) * 1.15,
            y: elev,
            z: Math.sin(angle) * 1.15,
          },
          color: CLUSTER_COLORS[idx % CLUSTER_COLORS.length],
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
        color: CLUSTER_COLORS[0],
        count: 0,
      };
      cluster.count++;
      const rng = mulberry32(hashString(`${n.slug}:${n.id}`));
      const theta = rng() * Math.PI * 2;
      const phi = Math.acos(2 * rng() - 1);
      const radius = 0.16 + ((n.level || 1) - 1) * 0.08 + rng() * 0.22;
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
  }, [nodes]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const dpr = Math.min(2, window.devicePixelRatio || 1);
    if (canvas.width !== Math.round(width * dpr) || canvas.height !== Math.round(height * dpr)) {
      canvas.width = Math.round(width * dpr);
      canvas.height = Math.round(height * dpr);
    }
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    // 1. Background (warm light-mode laboratory paper)
    ctx.fillStyle = "#F3F2EE";
    ctx.fillRect(0, 0, width, height);

    const cx = width * 0.5;
    const cy = height * 0.51;
    const baseScale = Math.min(width, height) * 0.34;
    const azRad = (frameState.camAzDeg * Math.PI) / 180;
    const elRad = (frameState.camElDeg * Math.PI) / 180;

    // 2. Fine polar & Cartesian laboratory grid
    ctx.save();
    ctx.strokeStyle = "rgba(20, 20, 30, 0.05)";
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

    // 9 concentric pipeline gate rings (INGEST -> STAGE)
    const maxR = Math.min(width, height) * 0.44;
    for (let rIdx = 0; rIdx < 9; rIdx++) {
      const r = maxR * (1 - rIdx * 0.085);
      const isPiiRing = rIdx === 4;
      const isPulsing = frameState.gatePulseRing === rIdx;
      ctx.beginPath();
      ctx.setLineDash(isPiiRing ? [5, 3] : [2, 5]);
      if (isPiiRing && frameState.piiFlash > 0.05) {
        ctx.strokeStyle = `rgba(210, 70, 60, ${0.35 + frameState.piiFlash * 0.55})`;
        ctx.lineWidth = 2;
      } else if (isPulsing) {
        ctx.strokeStyle = "rgba(31, 157, 107, 0.45)";
        ctx.lineWidth = 1.6;
      } else {
        ctx.strokeStyle = "rgba(22, 22, 29, 0.08)";
        ctx.lineWidth = 1;
      }
      ctx.arc(cx, cy, r, 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.setLineDash([]);

    // Polar angle ticks
    ctx.fillStyle = "rgba(107, 107, 118, 0.55)";
    ctx.font = '10px "JetBrains Mono", ui-monospace, monospace';
    for (let deg = 0; deg < 360; deg += 45) {
      const a = (deg * Math.PI) / 180;
      const tx = cx + Math.cos(a) * (maxR + 12);
      const ty = cy + Math.sin(a) * (maxR + 12);
      ctx.fillText(`${deg}°`, tx - 10, ty + 3);
    }
    ctx.restore();

    const { clusterCenters, positioned, byId } = layout;

    // 3. Soft radial diffuse cluster glows
    for (const c of clusterCenters) {
      const p = project3D(c.center, azRad, elRad, cx, cy, baseScale);
      const glowR = 72 * p.persp;
      const grad = ctx.createRadialGradient(p.sx, p.sy, 4, p.sx, p.sy, glowR);
      grad.addColorStop(0, `${c.color}38`);
      grad.addColorStop(0.55, `${c.color}14`);
      grad.addColorStop(1, `${c.color}00`);
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(p.sx, p.sy, glowR, 0, Math.PI * 2);
      ctx.fill();
    }

    const coreGrad = ctx.createRadialGradient(cx, cy, 4, cx, cy, 78);
    coreGrad.addColorStop(0, "rgba(110, 111, 224, 0.28)");
    coreGrad.addColorStop(1, "rgba(110, 111, 224, 0)");
    ctx.fillStyle = coreGrad;
    ctx.beginPath();
    ctx.arc(cx, cy, 78, 0, Math.PI * 2);
    ctx.fill();

    // 4. Knowledge relation edges (highlight connected edges on hover)
    const hoveredId = hovered?.node.id ?? null;
    ctx.save();
    for (const e of edges) {
      const a = byId.get(e.from_id);
      const b = byId.get(e.to_id);
      if (!a || !b) continue;
      const pa = project3D(a.pos, azRad, elRad, cx, cy, baseScale);
      const pb = project3D(b.pos, azRad, elRad, cx, cy, baseScale);
      const isHighlighted = hoveredId !== null && (e.from_id === hoveredId || e.to_id === hoveredId);
      ctx.strokeStyle = isHighlighted ? "#6E6FE0" : "rgba(22, 22, 29, 0.14)";
      ctx.lineWidth = isHighlighted ? 1.8 : 0.9;
      ctx.beginPath();
      ctx.moveTo(pa.sx, pa.sy);
      ctx.lineTo(pb.sx, pb.sy);
      ctx.stroke();
    }
    for (const c of clusterCenters) {
      const p = project3D(c.center, azRad, elRad, cx, cy, baseScale);
      ctx.strokeStyle = `${c.color}55`;
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.moveTo(cx, cy);
      ctx.lineTo(p.sx, p.sy);
      ctx.stroke();
    }
    ctx.restore();

    // 5. Depth-sorted knowledge nodes + update screen hit targets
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
      const r = (isHovered ? 6.5 : isVerified ? 4.2 : 2.6) * p.persp;
      hits.push({ node: n, sx: p.sx, sy: p.sy, r: Math.max(8, r + 4) });
      ctx.beginPath();
      ctx.arc(p.sx, p.sy, r, 0, Math.PI * 2);
      ctx.fillStyle = isHovered ? "#16161D" : isVerified ? n.color : `${n.color}88`;
      ctx.fill();
      if (isVerified || isHovered) {
        ctx.strokeStyle = "#FFFFFF";
        ctx.lineWidth = isHovered ? 2 : 1;
        ctx.stroke();
      }
    }
    screenHitsRef.current = hits;

    // Cluster hub badges (01..08)
    for (let i = 0; i < clusterCenters.length; i++) {
      const c = clusterCenters[i];
      const p = project3D(c.center, azRad, elRad, cx, cy, baseScale);
      const hr = 13 * p.persp;
      ctx.beginPath();
      ctx.arc(p.sx, p.sy, hr, 0, Math.PI * 2);
      ctx.fillStyle = `${c.color}CC`;
      ctx.fill();
      ctx.strokeStyle = "#FFFFFF";
      ctx.lineWidth = 1.5;
      ctx.stroke();

      ctx.fillStyle = "#FFFFFF";
      ctx.font = `600 ${Math.round(9 * p.persp)}px "JetBrains Mono", ui-monospace, monospace`;
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(`0${i + 1}`, p.sx, p.sy);

      ctx.textAlign = "left";
      ctx.fillStyle = "rgba(255,255,255,0.88)";
      const label = `${c.domain.toUpperCase()} · ${c.count}`;
      const tw = ctx.measureText(label).width + 10;
      const bx = p.sx + hr + 6;
      const by = p.sy - 9;
      ctx.fillRect(bx, by, tw, 16);
      ctx.strokeStyle = "#E4E2DC";
      ctx.lineWidth = 1;
      ctx.strokeRect(bx, by, tw, 16);
      ctx.fillStyle = "#16161D";
      ctx.font = '9px "JetBrains Mono", ui-monospace, monospace';
      ctx.fillText(label, bx + 5, by + 9);
    }

    // 6. Center KNOWLEDGE CORE star
    ctx.save();
    ctx.translate(cx, cy);
    ctx.fillStyle = "#16161D";
    ctx.beginPath();
    for (let i = 0; i < 8; i++) {
      const a = (i * Math.PI) / 4;
      const rad = i % 2 === 0 ? 15 : 6;
      if (i === 0) ctx.moveTo(Math.cos(a) * rad, Math.sin(a) * rad);
      else ctx.lineTo(Math.cos(a) * rad, Math.sin(a) * rad);
    }
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = "#FFFFFF";
    ctx.lineWidth = 1.5;
    ctx.stroke();
    ctx.restore();

    ctx.fillStyle = "rgba(255,255,255,0.92)";
    ctx.fillRect(cx - 64, cy + 20, 128, 24);
    ctx.strokeStyle = "#E4E2DC";
    ctx.strokeRect(cx - 64, cy + 20, 128, 24);
    ctx.fillStyle = "#16161D";
    ctx.font = '600 10px "JetBrains Mono", ui-monospace, monospace';
    ctx.textAlign = "center";
    ctx.fillText("KNOWLEDGE CORE", cx, cy + 31);
    ctx.fillStyle = "#6B6B76";
    ctx.font = '8px "JetBrains Mono", ui-monospace, monospace';
    ctx.fillText(`${nodes.length} NODES · ${edges.length} EDGES`, cx, cy + 40);

    // 7. 4 outer source ports
    const ports = [
      { label: "AI-LEARNING-LAB", angle: -Math.PI * 0.78, color: "#2FA57A" },
      { label: "UPLOAD INGEST", angle: Math.PI * 0.78, color: "#3E8EE6" },
      { label: "RSS FEEDS", angle: -Math.PI * 0.22, color: "#9B6BD6" },
      { label: "SPARK INSPIRATION", angle: Math.PI * 0.22, color: "#E0605A" },
    ];
    for (const pt of ports) {
      const px = cx + Math.cos(pt.angle) * (maxR + 4);
      const py = cy + Math.sin(pt.angle) * (maxR + 4);
      ctx.beginPath();
      ctx.arc(px, py, 4.5, 0, Math.PI * 2);
      ctx.fillStyle = pt.color;
      ctx.fill();
      ctx.fillStyle = "#6B6B76";
      ctx.font = '9px "JetBrains Mono", ui-monospace, monospace';
      ctx.textAlign = Math.cos(pt.angle) < 0 ? "left" : "right";
      ctx.fillText(pt.label, px + (Math.cos(pt.angle) < 0 ? 8 : -8), py + 3);
    }

    // 8. Active event-driven packets (NEVER drawn if empty)
    if (!isEmpty) {
      for (const pkt of frameState.activePackets) {
        const portAngle = pkt.source.startsWith("upload")
          ? Math.PI * 0.78
          : pkt.source.startsWith("inspiration")
          ? Math.PI * 0.22
          : pkt.source.startsWith("feed")
          ? -Math.PI * 0.22
          : -Math.PI * 0.78;

        const targetR = maxR * (1 - pkt.ringIndex * 0.085);
        const startR = maxR;
        const r = startR + (targetR - startR) * Math.min(1, pkt.progress * 1.4);
        const spiralAngle = portAngle + pkt.progress * 1.2 + (pkt.id % 7) * 0.08;
        const px = cx + Math.cos(spiralAngle) * r;
        const py = cy + Math.sin(spiralAngle) * r;
        const alpha = pkt.status === "dropped" ? Math.max(0, 1 - pkt.progress * 1.3) : 0.95;

        ctx.save();
        ctx.globalAlpha = alpha;
        ctx.fillStyle = pkt.color;
        if (pkt.shape === "square") {
          ctx.fillRect(px - 4, py - 4, 8, 8);
        } else if (pkt.shape === "diamond") {
          ctx.translate(px, py);
          ctx.rotate(Math.PI / 4);
          ctx.fillRect(-3.5, -3.5, 7, 7);
        } else if (pkt.shape === "dot") {
          ctx.beginPath();
          ctx.arc(px, py, 2.8, 0, Math.PI * 2);
          ctx.fill();
        } else {
          ctx.beginPath();
          ctx.arc(px, py, 4, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.restore();
      }
    }

    // 9. HUD & XYZ Gizmo
    ctx.textAlign = "left";
    ctx.fillStyle = "#16161D";
    ctx.font = '600 10px "JetBrains Mono", ui-monospace, monospace';
    ctx.fillText("topology://ai-knowledge-cockpit/pipeline", 14, 20);
    ctx.fillStyle = "#6B6B76";
    ctx.font = '9.5px "JetBrains Mono", ui-monospace, monospace';
    ctx.fillText(
      `${nodes.length} nodes · ${edges.length} edges · ${frameState.activePackets.length} packets · ${clusterCenters.length} hubs`,
      14,
      34
    );

    ctx.textAlign = "right";
    ctx.fillStyle = "#16161D";
    ctx.font = '600 10px "JetBrains Mono", ui-monospace, monospace';
    ctx.fillText(
      `CAM az ${frameState.camAzDeg.toFixed(1)}°  el ${frameState.camElDeg.toFixed(1)}°  fov ${frameState.camFovDeg}°`,
      width - 14,
      20
    );
    ctx.fillStyle = "#6B6B76";
    ctx.font = '9.5px "JetBrains Mono", ui-monospace, monospace';
    ctx.fillText(
      `frame ${frameState.frame}/${frameState.totalFrames} · ${frameState.eventsPerSec} ev/s`,
      width - 14,
      34
    );

    const gx = width - 38;
    const gy = height - 34;
    const axes: Array<{ v: Vec3; color: string; label: string }> = [
      { v: { x: 1, y: 0, z: 0 }, color: "#E0605A", label: "X" },
      { v: { x: 0, y: 1, z: 0 }, color: "#1F9D6B", label: "Y" },
      { v: { x: 0, y: 0, z: 1 }, color: "#3E8EE6", label: "Z" },
    ];
    for (const ax of axes) {
      const p = project3D(ax.v, azRad, elRad, gx, gy, 18);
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
  }, [layout, nodes.length, edges, frameState, width, height, isEmpty, hovered]);

  const handleMouseMove = (e: React.MouseEvent<HTMLCanvasElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    const mx = ((e.clientX - rect.left) / rect.width) * width;
    const my = ((e.clientY - rect.top) / rect.height) * height;
    let best: ScreenHitNode | null = null;
    let bestDist = Infinity;
    for (const h of screenHitsRef.current) {
      const dx = mx - h.sx;
      const dy = my - h.sy;
      const d = Math.hypot(dx, dy);
      if (d <= h.r && d < bestDist) {
        best = h;
        bestDist = d;
      }
    }
    if (best) {
      setHovered({ node: best.node, x: best.sx, y: best.sy });
    } else if (hovered) {
      setHovered(null);
    }
  };

  return (
    <div
      className="relative overflow-hidden rounded-[14px] border border-[#E4E2DC] bg-[#F3F2EE]"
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
        style={{ width, height, display: "block", cursor: hovered ? "pointer" : "default" }}
        onMouseMove={handleMouseMove}
        onMouseLeave={() => setHovered(null)}
      />
      {hovered && (
        <div
          className="pointer-events-none absolute z-10 max-w-[260px] rounded-xl border border-[#E4E2DC] bg-white/95 px-3 py-2 text-[11px] text-[#16161D] shadow-md backdrop-blur"
          style={{
            left: Math.min(width - 270, Math.max(12, hovered.x + 14)),
            top: Math.min(height - 80, Math.max(12, hovered.y - 12)),
            fontFamily: '"JetBrains Mono", ui-monospace, monospace',
          }}
        >
          <div className="flex items-center justify-between gap-2 text-[9.5px] text-[#6B6B76]">
            <span className="uppercase">{hovered.node.domain}</span>
            <span
              className={
                hovered.node.confidence === "verified" ? "font-semibold text-[#1F9D6B]" : "text-[#9A9AA3]"
              }
            >
              {hovered.node.confidence.toUpperCase()}
            </span>
          </div>
          <div className="mt-0.5 font-sans text-xs font-semibold">{hovered.node.title}</div>
          <div className="mt-0.5 text-[9.5px] text-[#6B6B76]">slug: {hovered.node.slug}</div>
        </div>
      )}
    </div>
  );
}
