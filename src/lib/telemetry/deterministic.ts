import type { PipelineEvent } from "./types";

/** Seeded deterministic PRNG (Mulberry32). Never use Math.random() in render paths. */
export function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function hashString(str: string): number {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

export interface PacketVisual {
  id: number;
  stage: string;
  status: string;
  source: string;
  shape: "square" | "diamond" | "circle" | "dot";
  progress: number; // 0..1 within its visual life
  ringIndex: number; // 0..8
  color: string;
  label: string;
}

export interface ComputedFrameState {
  frame: number;
  totalFrames: number;
  progress: number; // 0..1
  camAzDeg: number;
  camElDeg: number;
  camFovDeg: number;
  visibleEvents: PipelineEvent[];
  activePackets: PacketVisual[];
  recentLogs: PipelineEvent[];
  ingested: number;
  kept: number;
  dropped: number;
  blocked: number;
  warned: number;
  committed: number;
  bytesIn: number;
  bytesOut: number;
  bytesSaved: number;
  eventsPerSec: number;
  loopSeries: Array<{ idx: number; kept: number; dropped: number }>;
  sourceCounts: Record<string, number>;
  piiFlash: number; // 0..1
  gatePulseRing: number; // -1 or 0..8
}

const STAGE_RING: Record<string, number> = {
  INGEST: 0,
  DEDUP: 1,
  EXTRACT: 2,
  CLEAN: 3,
  PII_GATE: 4,
  STRUCTURE: 5,
  LINK: 6,
  SCORE: 7,
  STAGE: 8,
  COMMIT: 8,
  TOPIC: 8,
  CONTENT: 8,
  ERROR: 4,
};

function shapeForSource(source: string | null): PacketVisual["shape"] {
  if (!source) return "circle";
  if (source.startsWith("upload")) return "square";
  if (source.startsWith("inspiration")) return "diamond";
  if (source.startsWith("feed")) return "dot";
  return "circle";
}

function colorForStatus(status: string, stage: string): string {
  if (status === "blocked" || status === "error" || stage === "ERROR") return "#D2463C";
  if (status === "warn") return "#C98A12";
  if (status === "dropped") return "#9A9AA3";
  if (status === "kept" || stage === "COMMIT") return "#1F9D6B";
  return "#3E8EE6";
}

/**
 * Pure deterministic projection from (events, frame, totalFrames, fps) -> full visual state.
 * Identical inputs ALWAYS yield bit-identical state for pixel-reproducible exports.
 */
export function computeFrameState(
  events: PipelineEvent[],
  frame: number,
  totalFrames: number,
  fps = 60
): ComputedFrameState {
  const safeTotal = Math.max(1, totalFrames);
  const clampedFrame = Math.max(0, Math.min(frame, safeTotal));
  const progress = clampedFrame / safeTotal;

  // Deterministic camera orbit: full 360 deg over 40s (or 1 cycle in replay)
  const camAzDeg = (34 + progress * 320) % 360;
  const camElDeg = 22 + Math.sin(progress * Math.PI * 2) * 4;
  const camFovDeg = 32;

  if (events.length === 0) {
    return {
      frame: clampedFrame,
      totalFrames: safeTotal,
      progress,
      camAzDeg,
      camElDeg,
      camFovDeg,
      visibleEvents: [],
      activePackets: [],
      recentLogs: [],
      ingested: 0,
      kept: 0,
      dropped: 0,
      blocked: 0,
      warned: 0,
      committed: 0,
      bytesIn: 0,
      bytesOut: 0,
      bytesSaved: 0,
      eventsPerSec: 0,
      loopSeries: [],
      sourceCounts: {},
      piiFlash: 0,
      gatePulseRing: -1,
    };
  }

  // Distribute events deterministically across 8%..92% of the timeline so intro & outro breathe
  const startFrac = 0.06;
  const spanFrac = 0.86;
  const eventFrames = events.map((_, idx) => {
    const frac =
      events.length === 1
        ? startFrac + spanFrac * 0.5
        : startFrac + (idx / (events.length - 1)) * spanFrac;
    return Math.round(frac * safeTotal);
  });

  const visibleEvents: PipelineEvent[] = [];
  const activePackets: PacketVisual[] = [];
  let ingested = 0;
  let kept = 0;
  let dropped = 0;
  let blocked = 0;
  let warned = 0;
  let committed = 0;
  let bytesIn = 0;
  let bytesOut = 0;
  const sourceCounts: Record<string, number> = {};
  const loopSeries: Array<{ idx: number; kept: number; dropped: number }> = [];
  let piiFlash = 0;
  let gatePulseRing = -1;

  const packetLifeFrames = Math.max(24, Math.round(fps * 0.9));

  for (let i = 0; i < events.length; i++) {
    const ef = eventFrames[i];
    if (ef > clampedFrame) break;
    const ev = events[i];
    visibleEvents.push(ev);

    if (ev.stage === "INGEST" && ev.status === "start") {
      ingested++;
      const src = ev.source || "unknown";
      sourceCounts[src] = (sourceCounts[src] ?? 0) + 1;
    }
    if (ev.status === "kept") kept++;
    if (ev.status === "dropped") dropped++;
    if (ev.status === "blocked") blocked++;
    if (ev.status === "warn") warned++;
    if (ev.stage === "COMMIT" && ev.status === "ok") committed++;
    if (ev.stage === "CLEAN" && ev.status === "ok") {
      if (typeof ev.bytes_in === "number") bytesIn += ev.bytes_in;
      if (typeof ev.bytes_out === "number") bytesOut += ev.bytes_out;
    }
    if (ev.status === "kept" || ev.status === "dropped" || ev.stage === "COMMIT") {
      loopSeries.push({ idx: loopSeries.length + 1, kept: kept + committed, dropped });
    }

    const age = clampedFrame - ef;
    if (age >= 0 && age <= packetLifeFrames && activePackets.length < 120) {
      const ring = STAGE_RING[ev.stage] ?? 0;
      activePackets.push({
        id: ev.id,
        stage: ev.stage,
        status: ev.status,
        source: ev.source || "unknown",
        shape: shapeForSource(ev.source),
        progress: age / packetLifeFrames,
        ringIndex: ring,
        color: colorForStatus(ev.status, ev.stage),
        label: ev.item_ref || ev.stage,
      });
      if (age <= 10) gatePulseRing = ring;
      if (ev.stage === "PII_GATE" && ev.status === "blocked" && age <= 36) {
        piiFlash = Math.max(piiFlash, Math.abs(Math.sin((age / 9) * Math.PI)));
      }
    }
  }

  const elapsedSec = Math.max(0.25, clampedFrame / fps);
  const eventsPerSec = Number((visibleEvents.length / elapsedSec).toFixed(1));

  return {
    frame: clampedFrame,
    totalFrames: safeTotal,
    progress,
    camAzDeg,
    camElDeg,
    camFovDeg,
    visibleEvents,
    activePackets,
    recentLogs: visibleEvents.slice(-11),
    ingested,
    kept,
    dropped,
    blocked,
    warned,
    committed,
    bytesIn,
    bytesOut,
    bytesSaved: Math.max(0, bytesIn - bytesOut),
    eventsPerSec,
    loopSeries: loopSeries.slice(-40),
    sourceCounts,
    piiFlash,
    gatePulseRing,
  };
}
