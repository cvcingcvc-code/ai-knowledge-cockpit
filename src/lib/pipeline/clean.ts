export interface CleanResult {
  cleaned: string;
  bytesIn: number;
  bytesOut: number;
  bytesSaved: number;
  savedPct: number;
  removedLines: number;
  strippedTrackingUrls: number;
}

const TRACKING_PARAMS = new Set([
  "utm_source",
  "utm_medium",
  "utm_campaign",
  "utm_term",
  "utm_content",
  "spm",
  "fbclid",
  "gclid",
  "igshid",
  "ref",
  "si",
]);

function stripTrackingFromUrls(text: string): { text: string; count: number } {
  let count = 0;
  const out = text.replace(/https?:\/\/[^\s)>"']+/g, (rawUrl) => {
    try {
      const u = new URL(rawUrl);
      let changed = false;
      for (const key of Array.from(u.searchParams.keys())) {
        if (TRACKING_PARAMS.has(key.toLowerCase()) || key.toLowerCase().startsWith("utm_")) {
          u.searchParams.delete(key);
          changed = true;
        }
      }
      if (changed) {
        count++;
        return u.toString();
      }
    } catch {
      /* keep raw */
    }
    return rawUrl;
  });
  return { text: out, count };
}

function utf8ByteLength(str: string): number {
  return new TextEncoder().encode(str).length;
}

export function cleanText(input: string): CleanResult {
  const bytesIn = utf8ByteLength(input);

  // 1. Strip BOM & zero-width chars, normalize line endings
  let text = input
    .replace(/^\uFEFF/, "")
    .replace(/[\u200B-\u200D\uFEFF]/g, "")
    .replace(/\r\n?/g, "\n");

  // 2. Strip tracking params from URLs
  const urlRes = stripTrackingFromUrls(text);
  text = urlRes.text;

  // 3. Detect repeated short header/footer lines (appearing >= 4 times, <= 60 chars)
  const lines = text.split("\n").map((l) => l.replace(/[ \t]+$/g, ""));
  const freq = new Map<string, number>();
  for (const l of lines) {
    const trimmed = l.trim();
    if (trimmed.length >= 4 && trimmed.length <= 60 && !trimmed.startsWith("#") && !trimmed.startsWith("-") && !trimmed.startsWith("|")) {
      freq.set(trimmed, (freq.get(trimmed) ?? 0) + 1);
    }
  }
  const noiseLines = new Set<string>();
  for (const [line, c] of freq.entries()) {
    if (c >= 4) noiseLines.add(line);
  }

  let removedLines = 0;
  const filtered: string[] = [];
  let prevBlank = false;
  for (const l of lines) {
    const trimmed = l.trim();
    if (noiseLines.has(trimmed)) {
      removedLines++;
      continue;
    }
    const isBlank = trimmed === "";
    if (isBlank && prevBlank) {
      removedLines++;
      continue;
    }
    filtered.push(l);
    prevBlank = isBlank;
  }

  const cleaned = filtered.join("\n").trim() + "\n";
  const bytesOut = utf8ByteLength(cleaned);
  const bytesSaved = Math.max(0, bytesIn - bytesOut);
  const savedPct = bytesIn > 0 ? Number(((bytesSaved / bytesIn) * 100).toFixed(1)) : 0;

  return {
    cleaned,
    bytesIn,
    bytesOut,
    bytesSaved,
    savedPct,
    removedLines,
    strippedTrackingUrls: urlRes.count,
  };
}
