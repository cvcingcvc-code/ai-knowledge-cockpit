import { all, one, run } from "@/db";
import { emitEvent, finishRun, startRun } from "@/lib/telemetry/emit";
import { dedupeHash } from "@/lib/utils";
import { parseFeed } from "./parser";

export interface FeedSource {
  id: number;
  name: string;
  url: string;
  kind: string;
  category: string;
  enabled: number;
  last_fetched_at: string | null;
  last_status: string | null;
  last_error: string | null;
}

export interface FetchOutcome {
  sourceId: number;
  sourceName: string;
  ok: boolean;
  inserted: number;
  skipped: number;
  error?: string;
  httpStatus?: number;
}

const UA =
  "Mozilla/5.0 (compatible; AI-Creator-Lab/0.1; personal research reader)";

export async function fetchSource(source: FeedSource, limitPerSource = 30, runId?: number): Promise<FetchOutcome> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 25_000);
  const srcLabel = `feed:${source.id}`;
  if (runId) {
    emitEvent(runId, {
      stage: "INGEST",
      status: "start",
      itemRef: srcLabel,
      source: srcLabel,
      message: `fetch RSS ${source.name}`,
    });
  }
  try {
    const res = await fetch(source.url, {
      headers: { "User-Agent": UA, Accept: "application/rss+xml, application/atom+xml, application/xml, text/xml, */*" },
      signal: controller.signal,
      redirect: "follow",
    });
    if (!res.ok) {
      const msg = `HTTP ${res.status}`;
      run("UPDATE feed_sources SET last_fetched_at=datetime('now'), last_status='error', last_error=? WHERE id=?", [msg, source.id]);
      return { sourceId: source.id, sourceName: source.name, ok: false, inserted: 0, skipped: 0, error: msg, httpStatus: res.status };
    }
    const xml = await res.text();
    const parsed = parseFeed(xml);
    if (parsed.items.length === 0) {
      const msg = "未解析到条目（可能不是有效 RSS/Atom）";
      run("UPDATE feed_sources SET last_fetched_at=datetime('now'), last_status='empty', last_error=? WHERE id=?", [msg, source.id]);
      return { sourceId: source.id, sourceName: source.name, ok: false, inserted: 0, skipped: 0, error: msg };
    }

    let inserted = 0;
    let skipped = 0;
    const insert = "INSERT OR IGNORE INTO feed_items (source_id,title,url,summary,content,author,category,published_at,hash) VALUES (?,?,?,?,?,?,?,?,?)";

    for (const item of parsed.items.slice(0, limitPerSource)) {
      const hash = dedupeHash(item.url, item.title);
      const info = run(insert, [
        source.id,
        item.title,
        item.url,
        item.summary || null,
        item.content || null,
        item.author || null,
        source.category,
        item.publishedAt,
        hash,
      ]);
      if (info.changes > 0) {
        inserted++;
        if (runId) {
          emitEvent(runId, {
            stage: "COMMIT",
            status: "ok",
            itemRef: `feed_item:${info.lastInsertRowid}`,
            source: srcLabel,
            message: `COMMIT ${item.title.slice(0, 60)}`,
          });
        }
      } else {
        skipped++;
        if (runId) {
          emitEvent(runId, {
            stage: "DEDUP",
            status: "dropped",
            itemRef: srcLabel,
            source: srcLabel,
            message: `DROPPED duplicate ${item.title.slice(0, 50)}`,
          });
        }
      }
    }

    run("UPDATE feed_sources SET last_fetched_at=datetime('now'), last_status='ok', last_error=NULL WHERE id=?", [source.id]);
    return { sourceId: source.id, sourceName: source.name, ok: true, inserted, skipped };
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    run("UPDATE feed_sources SET last_fetched_at=datetime('now'), last_status='error', last_error=? WHERE id=?", [msg, source.id]);
    return { sourceId: source.id, sourceName: source.name, ok: false, inserted: 0, skipped: 0, error: msg };
  } finally {
    clearTimeout(timer);
  }
}

export async function fetchAllSources(opts: { onlyEnabled?: boolean; limitPerSource?: number } = {}) {
  const sources = all<FeedSource>(
    `SELECT * FROM feed_sources ${opts.onlyEnabled === false ? "" : "WHERE enabled = 1"} ORDER BY id`
  );
  const runId = startRun("feed_fetch", "manual");
  const results: FetchOutcome[] = [];
  for (const s of sources) {
    results.push(await fetchSource(s, opts.limitPerSource ?? 30, runId));
  }
  const failed = results.filter((r) => !r.ok).length;
  finishRun(runId, failed > 0 ? (failed === results.length ? "failed" : "partial") : "succeeded");
  return {
    runId,
    results,
    inserted: results.reduce((a, r) => a + r.inserted, 0),
    failed,
  };
}

export function listFeedItems(params: {
  category?: string;
  starred?: boolean;
  q?: string;
  limit?: number;
  offset?: number;
  sourceId?: number;
}) {
  const where: string[] = [];
  const args: unknown[] = [];
  if (params.category && params.category !== "all") {
    where.push("i.category = ?");
    args.push(params.category);
  }
  if (params.starred) where.push("i.is_starred = 1");
  if (params.sourceId) {
    where.push("i.source_id = ?");
    args.push(params.sourceId);
  }
  if (params.q && params.q.trim()) {
    where.push("(i.title LIKE ? OR i.summary LIKE ?)");
    const like = `%${params.q.trim()}%`;
    args.push(like, like);
  }
  const sql = `SELECT i.*, s.name AS source_name
    FROM feed_items i LEFT JOIN feed_sources s ON s.id = i.source_id
    ${where.length ? "WHERE " + where.join(" AND ") : ""}
    ORDER BY COALESCE(i.published_at, i.fetched_at) DESC, i.id DESC
    LIMIT ? OFFSET ?`;
  args.push(params.limit ?? 30, params.offset ?? 0);
  return all(sql, args);
}

export function feedStats() {
  const total = one<{ c: number }>("SELECT COUNT(*) AS c FROM feed_items");
  const today = one<{ c: number }>("SELECT COUNT(*) AS c FROM feed_items WHERE date(fetched_at) = date('now')");
  const sources = one<{ c: number; broken: number }>(
    "SELECT COUNT(*) AS c, SUM(CASE WHEN last_status='error' THEN 1 ELSE 0 END) AS broken FROM feed_sources"
  );
  return { total: total?.c ?? 0, today: today?.c ?? 0, sources: sources?.c ?? 0, broken: sources?.broken ?? 0 };
}
