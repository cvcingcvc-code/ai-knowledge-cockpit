import { cleanText } from "@/lib/pipeline/clean";
import { scanPii, type PiiFinding } from "@/lib/pipeline/pii";
import { structureContent, type StructuredMeta } from "@/lib/pipeline/structure";
import { scoreContent, type ScoreResult } from "@/lib/pipeline/score";

export interface ExistingKnowledgeRef {
  id: number;
  slug: string;
  title: string;
  domain: string;
  one_liner: string;
}

export interface ExternalDocInput {
  path: string;
  content: string;
}

export interface AbsorbedDocAnalysis {
  path: string;
  title: string;
  classification: "NEW_INSIGHT" | "OVERLAP" | "BLOCKED";
  bytesIn: number;
  bytesOut: number;
  savedPct: number;
  piiFindings: PiiFinding[];
  meta?: StructuredMeta;
  cleanedMarkdown: string;
  overlapWith?: { nodeId: number; slug: string; title: string; similarity: number };
  relatedNodes: Array<{ nodeId: number; slug: string; title: string; similarity: number }>;
  score?: ScoreResult;
}

export interface KbAbsorptionReport {
  totalDocs: number;
  newInsightsCount: number;
  overlapCount: number;
  blockedCount: number;
  totalBytesIn: number;
  totalBytesOut: number;
  topConcepts: string[];
  docs: AbsorbedDocAnalysis[];
}

export function parseGithubRepoUrl(input: string): { owner: string; repo: string; canonicalUrl: string } | null {
  const m = input
    .trim()
    .match(/^(?:https?:\/\/)?(?:www\.)?github\.com\/([A-Za-z0-9_.-]{1,60})\/([A-Za-z0-9_.-]{1,100})(?:\/.*)?$/i);
  if (!m) return null;
  const owner = m[1];
  const repo = m[2].replace(/\.git$/i, "");
  if (!owner || !repo || owner.includes("..") || repo.includes("..")) return null;
  return { owner, repo, canonicalUrl: `https://github.com/${owner}/${repo}` };
}

function tokenize(text: string): Set<string> {
  const set = new Set<string>();
  for (const w of text.toLowerCase().match(/[a-z][a-z0-9_-]{2,}/g) ?? []) {
    set.add(w);
  }
  for (const w of text.match(/[\u4e00-\u9fff]{2,4}/g) ?? []) {
    set.add(w);
  }
  return set;
}

function computeSimilarity(docTokens: Set<string>, node: ExistingKnowledgeRef): number {
  const nodeTokens = tokenize(`${node.title} ${node.one_liner} ${node.domain}`);
  if (nodeTokens.size === 0 || docTokens.size === 0) return 0;
  let overlap = 0;
  for (const t of nodeTokens) {
    if (docTokens.has(t)) overlap++;
  }
  return Number(Math.min(0.99, overlap / Math.max(2, Math.min(nodeTokens.size, 8))).toFixed(2));
}

/**
 * Pure deterministic external KB absorber & diff engine (runs identically in Node and browser).
 */
export function analyzeExternalKbDocs(
  sourceLabel: string,
  docs: ExternalDocInput[],
  existingNodes: ExistingKnowledgeRef[]
): KbAbsorptionReport {
  const analyzed: AbsorbedDocAnalysis[] = [];
  const conceptFreq = new Map<string, number>();
  let newInsightsCount = 0;
  let overlapCount = 0;
  let blockedCount = 0;
  let totalBytesIn = 0;
  let totalBytesOut = 0;

  for (const doc of docs) {
    const cleaned = cleanText(doc.content);
    totalBytesIn += cleaned.bytesIn;
    totalBytesOut += cleaned.bytesOut;

    const pii = scanPii(cleaned.cleaned);
    if (pii.blocked) {
      blockedCount++;
      analyzed.push({
        path: doc.path,
        title: doc.path,
        classification: "BLOCKED",
        bytesIn: cleaned.bytesIn,
        bytesOut: cleaned.bytesOut,
        savedPct: cleaned.savedPct,
        piiFindings: pii.findings,
        cleanedMarkdown: "",
        relatedNodes: [],
      });
      continue;
    }

    const structured = structureContent({
      cleanedText: cleaned.cleaned,
      originalName: doc.path,
      origin: "external_kb",
      source: sourceLabel,
      sha256: `kb-${doc.path.length}-${cleaned.bytesOut}`,
      confidence: "unverified",
    });

    for (const c of structured.meta.concepts.slice(0, 4)) {
      conceptFreq.set(c, (conceptFreq.get(c) ?? 0) + 1);
    }

    const docTokens = tokenize(`${structured.meta.title} ${structured.meta.concepts.join(" ")} ${cleaned.cleaned.slice(0, 1200)}`);
    const ranked = existingNodes
      .map((n) => ({
        nodeId: n.id,
        slug: n.slug,
        title: n.title,
        similarity: computeSimilarity(docTokens, n),
      }))
      .filter((x) => x.similarity >= 0.15)
      .sort((a, b) => b.similarity - a.similarity)
      .slice(0, 4);

    const isOverlap = ranked.length > 0 && ranked[0].similarity >= 0.65;
    if (isOverlap) overlapCount++;
    else newInsightsCount++;

    const score = scoreContent({
      cleanedText: cleaned.cleaned,
      meta: structured.meta,
      links: ranked.map((r) => ({
        nodeId: r.nodeId,
        slug: r.slug,
        title: r.title,
        domain: "general",
        score: r.similarity,
        reason: `相似度 ${r.similarity}`,
      })),
      hasPiiWarn: pii.hasWarn,
    });

    analyzed.push({
      path: doc.path,
      title: structured.meta.title,
      classification: isOverlap ? "OVERLAP" : "NEW_INSIGHT",
      bytesIn: cleaned.bytesIn,
      bytesOut: cleaned.bytesOut,
      savedPct: cleaned.savedPct,
      piiFindings: pii.findings,
      meta: structured.meta,
      cleanedMarkdown: structured.markdownWithFrontmatter,
      overlapWith: isOverlap ? ranked[0] : undefined,
      relatedNodes: ranked,
      score,
    });
  }

  const topConcepts = Array.from(conceptFreq.entries())
    .sort((a, b) => b[1] - a[1])
    .slice(0, 12)
    .map(([k]) => k);

  return {
    totalDocs: docs.length,
    newInsightsCount,
    overlapCount,
    blockedCount,
    totalBytesIn,
    totalBytesOut,
    topConcepts,
    docs: analyzed,
  };
}
