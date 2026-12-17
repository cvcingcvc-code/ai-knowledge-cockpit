export interface CalloutAnchor {
  id: string;
  sx: number;
  sy: number;
  hr: number;
}

export interface PlacedCallout {
  id: string;
  x: number;
  y: number;
  sx: number;
  sy: number;
  hr: number;
}

/**
 * Deterministic 24-iteration 2D AABB repulsion solver that pushes hub callout
 * cards away from each other, from the center core exclusion zone, and from all
 * hub spheres while staying strictly inside viewport margins.
 */
export function layoutCalloutCards(params: {
  anchors: CalloutAnchor[];
  cx: number;
  cy: number;
  width: number;
  plotH: number;
  cardW: number;
  cardH: number;
  iterations?: number;
}): PlacedCallout[] {
  const { anchors, cx, cy, width, plotH, cardW, cardH, iterations = 24 } = params;
  const clampX = (x: number) => Math.max(14, Math.min(width - cardW - 14, x));
  const clampY = (y: number) => Math.max(44, Math.min(plotH - cardH - 12, y));

  const callouts: PlacedCallout[] = anchors.map((a) => {
    const dx = a.sx - cx;
    const dy = a.sy - cy;
    const len = Math.max(1, Math.hypot(dx, dy));
    const dirX = dx / len;
    const dirY = dy / len;
    return {
      id: a.id,
      sx: a.sx,
      sy: a.sy,
      hr: a.hr,
      x: clampX(a.sx + dirX * (a.hr + 46) - cardW * 0.5),
      y: clampY(a.sy + dirY * (a.hr + 42) - cardH * 0.5),
    };
  });

  const coreRect = { x: cx - 90, y: cy - 36, w: 180, h: 106 };

  for (let iter = 0; iter < iterations; iter++) {
    // 1. Card-to-card separation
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

    // 2. Exclude center core & all hub spheres
    for (const c of callouts) {
      const oxC = Math.min(c.x + cardW, coreRect.x + coreRect.w) - Math.max(c.x, coreRect.x);
      const oyC = Math.min(c.y + cardH, coreRect.y + coreRect.h) - Math.max(c.y, coreRect.y);
      if (oxC > 0 && oyC > 0) {
        const dcx = c.x + cardW * 0.5 - cx;
        const dcy = c.y + cardH * 0.5 - cy;
        if (Math.abs(dcx) > Math.abs(dcy)) c.x += dcx >= 0 ? oxC * 0.65 : -oxC * 0.65;
        else c.y += dcy >= 0 ? oyC * 0.65 : -oyC * 0.65;
      }

      for (const h of anchors) {
        const safeR = h.hr + 6;
        const nearX = Math.max(c.x, Math.min(h.sx, c.x + cardW));
        const nearY = Math.max(c.y, Math.min(h.sy, c.y + cardH));
        const dist = Math.hypot(nearX - h.sx, nearY - h.sy);
        if (dist < safeR) {
          const pdx = c.x + cardW * 0.5 - h.sx;
          const pdy = c.y + cardH * 0.5 - h.sy;
          const plen = Math.max(1, Math.hypot(pdx, pdy));
          const push = safeR + 2 - dist;
          c.x += (pdx / plen) * push * 0.7;
          c.y += (pdy / plen) * push * 0.7;
        }
      }

      c.x = clampX(c.x);
      c.y = clampY(c.y);
    }
  }

  return callouts;
}
