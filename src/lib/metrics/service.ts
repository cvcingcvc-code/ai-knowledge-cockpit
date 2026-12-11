import { all, one, run } from "@/db";

export interface Metric {
  id: number;
  asset_id: number | null;
  platform: string;
  posted_at: string;
  impressions: number;
  likes: number;
  comments: number;
  saves: number;
  shares: number;
  followers_delta: number;
  conversions: number;
  note: string;
  source: string;
  created_at: string;
}

export function listMetrics(limit = 200) {
  return all<Metric & { asset_title: string | null }>(
    `SELECT m.*, a.title AS asset_title FROM metrics m
     LEFT JOIN assets a ON a.id = m.asset_id
     ORDER BY m.posted_at DESC, m.id DESC LIMIT ?`,
    [limit]
  );
}

/** Only assets that were actually published should be recorded here. */
export function publishedAssets() {
  return all<{ id: number; title: string; kind: string; published_at: string | null }>(
    "SELECT id, title, kind, published_at FROM assets WHERE is_locked = 1 ORDER BY published_at DESC"
  );
}

export function addMetric(input: {
  asset_id?: number | null;
  platform: string;
  posted_at: string;
  impressions?: number;
  likes?: number;
  comments?: number;
  saves?: number;
  shares?: number;
  followers_delta?: number;
  conversions?: number;
  note?: string;
}) {
  if (input.asset_id) {
    const a = one<{ is_locked: number }>("SELECT is_locked FROM assets WHERE id = ?", [input.asset_id]);
    if (!a) throw new Error("资产不存在");
    if (!a.is_locked) throw new Error("只有已发布（已锁定）的资产可以录入发布数据，请先在资产库中标记发布。");
  }
  const info = run(
    `INSERT INTO metrics (asset_id,platform,posted_at,impressions,likes,comments,saves,shares,followers_delta,conversions,note,source)
     VALUES (?,?,?,?,?,?,?,?,?,?,?,'manual')
     ON CONFLICT(asset_id,platform,posted_at) DO UPDATE SET
       impressions=excluded.impressions, likes=excluded.likes, comments=excluded.comments,
       saves=excluded.saves, shares=excluded.shares, followers_delta=excluded.followers_delta,
       conversions=excluded.conversions, note=excluded.note`,
    [
      input.asset_id ?? null,
      input.platform,
      input.posted_at,
      input.impressions ?? 0,
      input.likes ?? 0,
      input.comments ?? 0,
      input.saves ?? 0,
      input.shares ?? 0,
      input.followers_delta ?? 0,
      input.conversions ?? 0,
      input.note ?? "",
    ]
  );
  return info.lastInsertRowid;
}

export function metricSummary() {
  const t = one<{
    impressions: number; likes: number; comments: number; saves: number;
    shares: number; followers: number; conversions: number; count: number;
  }>(
    `SELECT COALESCE(SUM(impressions),0) AS impressions, COALESCE(SUM(likes),0) AS likes,
            COALESCE(SUM(comments),0) AS comments, COALESCE(SUM(saves),0) AS saves,
            COALESCE(SUM(shares),0) AS shares, COALESCE(SUM(followers_delta),0) AS followers,
            COALESCE(SUM(conversions),0) AS conversions, COUNT(*) AS count
     FROM metrics`
  );
  const rate =
    t && t.impressions > 0
      ? {
          engagement: +(((t.likes + t.comments + t.saves + t.shares) / t.impressions) * 100).toFixed(2),
          saveRate: +((t.saves / t.impressions) * 100).toFixed(2),
        }
      : { engagement: 0, saveRate: 0 };
  return { ...(t ?? {}), ...rate };
}

export function metricsByPlatform() {
  return all<{ platform: string; impressions: number; engagement: number; count: number }>(
    `SELECT platform,
            COALESCE(SUM(impressions),0) AS impressions,
            COALESCE(SUM(likes+comments+saves+shares),0) AS engagement,
            COUNT(*) AS count
     FROM metrics GROUP BY platform ORDER BY impressions DESC`
  );
}

export function metricsByAsset() {
  return all<{
    asset_id: number; title: string; kind: string;
    impressions: number; engagement: number; saves: number;
  }>(
    `SELECT m.asset_id, a.title, a.kind,
            COALESCE(SUM(m.impressions),0) AS impressions,
            COALESCE(SUM(m.likes+m.comments+m.saves+m.shares),0) AS engagement,
            COALESCE(SUM(m.saves),0) AS saves
     FROM metrics m JOIN assets a ON a.id = m.asset_id
     GROUP BY m.asset_id ORDER BY engagement DESC`
  );
}

export function saveReview(input: { period: string; period_key: string; summary: string; learnings: string; next_actions: string }) {
  const info = run(
    `INSERT INTO reviews (period,period_key,summary,learnings,next_actions) VALUES (?,?,?,?,?)
     ON CONFLICT(period,period_key) DO UPDATE SET
       summary=excluded.summary, learnings=excluded.learnings, next_actions=excluded.next_actions`,
    [input.period, input.period_key, input.summary, input.learnings, input.next_actions]
  );
  return info.lastInsertRowid;
}

export function listReviews(limit = 20) {
  return all("SELECT * FROM reviews ORDER BY id DESC LIMIT ?", [limit]);
}

/** Deterministic, data-derived review hints. No model call, no invented numbers. */
export function reviewInsights() {
  const byAsset = metricsByAsset();
  const top = byAsset.slice(0, 3);
  const weak = byAsset.filter((a) => a.impressions > 0).slice(-3).reverse();
  const platforms = metricsByPlatform();
  const bestPlatform = platforms[0];
  const dupRisk = all<{ title: string; score_duplication: number }>(
    "SELECT title, score_duplication FROM topics WHERE score_duplication >= 3 ORDER BY score_duplication DESC LIMIT 5"
  );
  return { top, weak, bestPlatform, dupRisk };
}
