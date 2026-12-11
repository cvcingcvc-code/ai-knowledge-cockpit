import { all, one } from "@/db";
import { feedStats } from "@/lib/feeds/service";
import { knowledgeStats } from "@/lib/knowledge/service";
import { inspirationStats } from "@/lib/inspiration/service";

/**
 * Today board data. Everything here is derived from real rows — if the database
 * is empty, the board honestly shows zero and points at the next action.
 */
export function todayBoard() {
  const topFeed = all<{ id: number; title: string; url: string; source_name: string | null; published_at: string | null; category: string }>(
    `SELECT i.id, i.title, i.url, i.published_at, i.category, s.name AS source_name
     FROM feed_items i LEFT JOIN feed_sources s ON s.id = i.source_id
     WHERE i.is_read = 0
     ORDER BY COALESCE(i.published_at, i.fetched_at) DESC LIMIT 5`
  );

  // Recommended study: least-covered domains first, then todo items.
  const studyQueue = all<{ id: number; title: string; slug: string; domain: string; status: string; one_liner: string }>(
    `SELECT id,title,slug,domain,status,one_liner FROM knowledge_nodes
     WHERE status IN ('todo','learning','review')
     ORDER BY CASE status WHEN 'learning' THEN 0 WHEN 'review' THEN 1 ELSE 2 END, id ASC
     LIMIT 5`
  );

  const topicQueue = all<{ id: number; title: string; thesis: string; status: string }>(
    `SELECT id,title,thesis,status FROM topics
     WHERE status IN ('researching','ready')
     ORDER BY CASE status WHEN 'ready' THEN 0 ELSE 1 END, id DESC LIMIT 5`
  );

  const inbox = all<{ id: number; raw_text: string; kind: string; created_at: string }>(
    "SELECT id,raw_text,kind,created_at FROM inspirations WHERE status='inbox' ORDER BY id DESC LIMIT 5"
  );
  const inboxCount = one<{ c: number }>("SELECT COUNT(*) AS c FROM inspirations WHERE status='inbox'")?.c ?? 0;
  const inboxAnalyzed = all<{ id: number; raw_text: string; ai_analysis_at: string }>(
    "SELECT id,raw_text,ai_analysis_at FROM inspirations WHERE ai_analysis_json IS NOT NULL AND status='inbox' ORDER BY ai_analysis_at DESC LIMIT 5"
  );

  const pendingContents = all<{ id: number; title: string; platform: string; stage: string; updated_at: string }>(
    `SELECT id,title,platform,stage,updated_at FROM contents
     WHERE stage NOT IN ('published') ORDER BY updated_at DESC LIMIT 5`
  );
  const publishedCount = one<{ c: number }>("SELECT COUNT(*) AS c FROM assets WHERE is_locked = 1")?.c ?? 0;

  const recentAssets = all<{ id: number; title: string; kind: string; published_at: string | null; updated_at: string }>(
    "SELECT id,title,kind,published_at,updated_at FROM assets ORDER BY updated_at DESC LIMIT 5"
  );

  const dailyLog = one<{
    feed: number; knowledge: number; inspiration: number; content: number; metric: number;
  }>(
    `SELECT
      (SELECT COUNT(*) FROM feed_items WHERE date(created_at) = date('now')) AS feed,
      (SELECT COUNT(*) FROM knowledge_nodes WHERE date(updated_at) = date('now')) AS knowledge,
      (SELECT COUNT(*) FROM inspirations WHERE date(created_at) = date('now')) AS inspiration,
      (SELECT COUNT(*) FROM contents WHERE date(updated_at) = date('now')) AS content,
      (SELECT COUNT(*) FROM metrics WHERE date(created_at) = date('now')) AS metric`
  );

  return {
    topFeed,
    studyQueue,
    topicQueue,
    inbox,
    inboxAnalyzed,
    inboxCount,
    pendingContents,
    publishedCount,
    recentAssets,
    dailyLog: dailyLog ?? { feed: 0, knowledge: 0, inspiration: 0, content: 0, metric: 0 },
    stats: { feed: feedStats(), knowledge: knowledgeStats(), inspiration: inspirationStats() },
  };
}

/** Which knowledge domains have zero coverage — used by the study recommender. */
export function uncoveredDomains(domains: { key: string; label: string }[]) {
  const counts = all<{ domain: string; c: number }>(
    "SELECT domain, COUNT(*) AS c FROM knowledge_nodes GROUP BY domain"
  );
  const map = new Map(counts.map((c) => [c.domain, c.c]));
  return domains
    .map((d) => ({ ...d, count: map.get(d.key) ?? 0 }))
    .sort((a, b) => a.count - b.count);
}
