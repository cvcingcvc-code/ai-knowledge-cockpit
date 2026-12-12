import { all } from "@/db";

export interface SuggestedLink {
  nodeId: number;
  slug: string;
  title: string;
  domain: string;
  score: number;
  reason: string;
}

function extractKeywords(text: string, concepts: string[]): string[] {
  const bag = new Set<string>();
  for (const c of concepts) {
    const clean = c.replace(/[^\p{L}\p{N}\s-]/gu, " ").trim();
    for (const part of clean.split(/\s+/)) {
      if (part.length >= 2) bag.add(part);
    }
  }
  const latin = text.match(/[A-Za-z][A-Za-z0-9_-]{2,}/g) ?? [];
  for (const w of latin.slice(0, 40)) {
    if (w.length >= 3) bag.add(w);
  }
  const cjk = text.match(/[\u4e00-\u9fff]{2,6}/g) ?? [];
  for (const w of cjk.slice(0, 40)) {
    bag.add(w);
  }
  return Array.from(bag).slice(0, 12);
}

/**
 * Deterministic candidate link suggestion against existing knowledge_nodes.
 * Uses trigram FTS5 when terms have >= 3 chars, with LIKE fallback.
 * Never mutates knowledge_relations directly.
 */
export function suggestLinks(
  text: string,
  concepts: string[],
  limit = 5
): SuggestedLink[] {
  const keywords = extractKeywords(text, concepts);
  if (keywords.length === 0) return [];

  const scoreMap = new Map<
    number,
    { slug: string; title: string; domain: string; hits: Set<string>; score: number }
  >();

  for (const kw of keywords) {
    const safeKw = kw.replace(/["'*]/g, "").trim();
    if (!safeKw) continue;

    let rows: Array<{ id: number; slug: string; title: string; domain: string }> = [];
    if (safeKw.length >= 3) {
      try {
        rows = all<{ id: number; slug: string; title: string; domain: string }>(
          `SELECT kn.id, kn.slug, kn.title, kn.domain
           FROM fts_knowledge f
           JOIN knowledge_nodes kn ON kn.id = f.rowid
           WHERE fts_knowledge MATCH ?
           LIMIT 8`,
          [`"${safeKw}"`]
        );
      } catch {
        rows = [];
      }
    }

    if (rows.length === 0) {
      const like = `%${safeKw}%`;
      rows = all<{ id: number; slug: string; title: string; domain: string }>(
        `SELECT id, slug, title, domain
         FROM knowledge_nodes
         WHERE title LIKE ? OR one_liner LIKE ? OR principle LIKE ?
         LIMIT 8`,
        [like, like, like]
      );
    }

    for (const r of rows) {
      const entry = scoreMap.get(r.id) ?? {
        slug: r.slug,
        title: r.title,
        domain: r.domain,
        hits: new Set<string>(),
        score: 0,
      };
      if (!entry.hits.has(safeKw)) {
        entry.hits.add(safeKw);
        const titleBonus = r.title.toLowerCase().includes(safeKw.toLowerCase()) ? 0.25 : 0.12;
        entry.score = Math.min(0.99, entry.score + titleBonus);
      }
      scoreMap.set(r.id, entry);
    }
  }

  return Array.from(scoreMap.entries())
    .map(([nodeId, v]) => ({
      nodeId,
      slug: v.slug,
      title: v.title,
      domain: v.domain,
      score: Number(v.score.toFixed(2)),
      reason: `命中关键词: ${Array.from(v.hits).slice(0, 3).join(", ")}`,
    }))
    .sort((a, b) => b.score - a.score)
    .slice(0, limit);
}
