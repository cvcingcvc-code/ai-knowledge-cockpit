import { all, one, run } from "@/db";
import { ASSET_KINDS, assetKindLabel } from "./constants";

export { ASSET_KINDS, assetKindLabel };

export interface Asset {
  id: number;
  title: string;
  kind: string;
  content_id: number | null;
  body: string;
  file_path: string | null;
  tags: string;
  version: number;
  parent_id: number | null;
  published_at: string | null;
  is_locked: number;
  created_at: string;
  updated_at: string;
}

export function listAssets(params: { kind?: string; q?: string; tag?: string } = {}) {
  const where: string[] = [];
  const args: unknown[] = [];
  if (params.kind && params.kind !== "all") {
    where.push("kind = ?");
    args.push(params.kind);
  }
  if (params.tag) {
    where.push("tags LIKE ?");
    args.push(`%${params.tag}%`);
  }
  if (params.q?.trim()) {
    where.push("(title LIKE ? OR body LIKE ? OR tags LIKE ?)");
    const like = `%${params.q.trim()}%`;
    args.push(like, like, like);
  }
  return all<Asset>(
    `SELECT * FROM assets ${where.length ? "WHERE " + where.join(" AND ") : ""}
     ORDER BY updated_at DESC, id DESC`,
    args
  );
}

export function getAsset(id: number) {
  return one<Asset>("SELECT * FROM assets WHERE id = ?", [id]);
}

export function createAsset(input: {
  title: string;
  kind?: string;
  content_id?: number | null;
  body?: string;
  tags?: string;
  file_path?: string | null;
}) {
  const info = run(
    "INSERT INTO assets (title,kind,content_id,body,tags,file_path) VALUES (?,?,?,?,?,?)",
    [
      input.title.trim(),
      input.kind ?? "post",
      input.content_id ?? null,
      input.body ?? "",
      input.tags ?? "",
      input.file_path ?? null,
    ]
  );
  return Number(info.lastInsertRowid);
}

/**
 * Publishing locks an asset: later edits must create a new version instead of
 * silently overwriting what was already published.
 */
export function publishAsset(id: number, publishedAt = new Date().toISOString()) {
  return run("UPDATE assets SET is_locked = 1, published_at = ?, updated_at = datetime('now') WHERE id = ?", [
    publishedAt,
    id,
  ]).changes;
}

export function updateAsset(id: number, patch: Partial<Pick<Asset, "title" | "kind" | "body" | "tags" | "file_path">>) {
  const asset = getAsset(id);
  if (!asset) return { ok: false, error: "资产不存在" };
  if (asset.is_locked) {
    return {
      ok: false,
      error: "该资产已标记为已发布，不能直接覆盖。请使用「创建新版本」。",
      needsVersion: true,
    };
  }
  // Iterate the ALLOWLIST, never Object.entries(patch). Column names are
  // interpolated into the SQL string, so any key taken from caller input would
  // be an injection vector. Routes filter today, but a future refactor that
  // forwards `...body` would reopen it -- so the guard belongs here too.
  const fields: string[] = [];
  const args: unknown[] = [];
  for (const key of ["title", "kind", "body", "tags", "file_path"] as const) {
    if (key in patch) {
      fields.push(`${key} = ?`);
      args.push(patch[key] as never);
    }
  }
  if (!fields.length) return { ok: true, changes: 0 };
  fields.push("updated_at = datetime('now')");
  args.push(id);
  return { ok: true, changes: run(`UPDATE assets SET ${fields.join(", ")} WHERE id = ?`, args).changes };
}

export function newVersion(id: number, changes: Partial<Pick<Asset, "title" | "body" | "tags">> = {}) {
  const asset = getAsset(id);
  if (!asset) throw new Error("资产不存在");
  const info = run(
    "INSERT INTO assets (title,kind,content_id,body,file_path,tags,version,parent_id) VALUES (?,?,?,?,?,?,?,?)",
    [
      changes.title ?? asset.title,
      asset.kind,
      asset.content_id,
      changes.body ?? asset.body,
      asset.file_path,
      changes.tags ?? asset.tags,
      asset.version + 1,
      asset.id,
    ]
  );
  return Number(info.lastInsertRowid);
}

export function versionChain(id: number) {
  const asset = getAsset(id);
  if (!asset) return [];
  const rootId = asset.parent_id ?? asset.id;
  return all<Asset>(
    "SELECT * FROM assets WHERE id = ? OR parent_id = ? ORDER BY version ASC",
    [rootId, rootId]
  );
}

export function deleteAsset(id: number) {
  const a = getAsset(id);
  if (a?.is_locked) return { ok: false, error: "已发布资产不允许删除（避免丢失历史）。" };
  return { ok: true, changes: run("DELETE FROM assets WHERE id = ?", [id]).changes };
}

export interface FullTextHit {
  kind: "knowledge" | "feed" | "inspiration" | "content" | "asset";
  id: number;
  title: string;
  snippet: string;
  extra?: string;
}

const HTML_ESCAPES: Record<string, string> = {
  "&": "&amp;",
  "<": "&lt;",
  ">": "&gt;",
  '"': "&quot;",
  "'": "&#39;",
};

/**
 * Escapes a snippet for safe insertion via dangerouslySetInnerHTML, then turns
 * the FTS highlight markers («…») into <mark> tags.
 *
 * Why this is mandatory: snippets are built from `feed_items`, which holds
 * content fetched from arbitrary third-party RSS feeds. FTS5's snippet() marks
 * matches but does NOT escape anything, so an external feed containing
 * `<img src=x onerror=...>` would be injected into the search dropdown. Feed
 * content is untrusted input by definition, so escaping happens server-side,
 * before the HTML ever reaches the client.
 *
 * Order matters: escape first, then insert our own <mark> tags. Doing it the
 * other way round would leave attacker-controlled angle brackets live.
 */
export function highlightSnippet(raw: string): string {
  const escaped = raw.replace(/[&<>"']/g, (c) => HTML_ESCAPES[c] ?? c);
  return escaped.replace(/«/g, "<mark>").replace(/»/g, "</mark>");
}

/**
 * Cross-entity full-text search.
 *
 * The FTS tables use the `trigram` tokenizer, which is the only built-in
 * SQLite tokenizer that can match substrings inside Chinese text (unicode61
 * treats a whole CJK sentence as one token and effectively never matches).
 * trigram requires queries of >= 3 characters, so shorter queries fall back to
 * LIKE, and LIKE is also used as a safety net for punctuation-only input.
 */
export function searchAll(query: string, limitPerKind = 8): FullTextHit[] {
  const q = query.trim();
  if (!q) return [];
  const useFts = q.length >= 3;
  const hits: FullTextHit[] = [];

  const ftsGroups: { kind: FullTextHit["kind"]; sql: string }[] = [
    {
      kind: "knowledge",
      sql: `SELECT rowid AS id, title, snippet(fts_knowledge, -1, '«', '»', '…', 14) AS snip
            FROM fts_knowledge WHERE fts_knowledge MATCH ? ORDER BY rank LIMIT ?`,
    },
    {
      kind: "feed",
      sql: `SELECT rowid AS id, title, snippet(fts_feed, -1, '«', '»', '…', 14) AS snip
            FROM fts_feed WHERE fts_feed MATCH ? ORDER BY rank LIMIT ?`,
    },
    {
      kind: "inspiration",
      sql: `SELECT rowid AS id, substr(raw_text,1,60) AS title, snippet(fts_inspiration, -1, '«', '»', '…', 16) AS snip
            FROM fts_inspiration WHERE fts_inspiration MATCH ? ORDER BY rank LIMIT ?`,
    },
    {
      kind: "content",
      sql: `SELECT rowid AS id, title, snippet(fts_contents, -1, '«', '»', '…', 14) AS snip
            FROM fts_contents WHERE fts_contents MATCH ? ORDER BY rank LIMIT ?`,
    },
    {
      kind: "asset",
      sql: `SELECT rowid AS id, title, snippet(fts_assets, -1, '«', '»', '…', 14) AS snip
            FROM fts_assets WHERE fts_assets MATCH ? ORDER BY rank LIMIT ?`,
    },
  ];

  const likeGroups: { kind: FullTextHit["kind"]; sql: string }[] = [
    {
      kind: "knowledge",
      sql: `SELECT id, title, substr(coalesce(one_liner,''),1,90) AS snip FROM knowledge_nodes
            WHERE title LIKE ? OR one_liner LIKE ? OR principle LIKE ? LIMIT ?`,
    },
    {
      kind: "feed",
      sql: `SELECT id, title, substr(coalesce(summary,''),1,90) AS snip FROM feed_items
            WHERE title LIKE ? OR summary LIKE ? OR content LIKE ? LIMIT ?`,
    },
    {
      kind: "inspiration",
      sql: `SELECT id, substr(raw_text,1,60) AS title, substr(raw_text,1,90) AS snip FROM inspirations
            WHERE raw_text LIKE ? OR tags LIKE ? OR raw_text LIKE ? LIMIT ?`,
    },
    {
      kind: "content",
      sql: `SELECT id, title, substr(body,1,90) AS snip FROM contents
            WHERE title LIKE ? OR body LIKE ? OR body LIKE ? LIMIT ?`,
    },
    {
      kind: "asset",
      sql: `SELECT id, title, substr(body,1,90) AS snip FROM assets
            WHERE title LIKE ? OR body LIKE ? OR tags LIKE ? LIMIT ?`,
    },
  ];

  const groups = useFts ? ftsGroups : likeGroups;
  const ftsQuery = `"${q.replace(/"/g, '""')}"`;

  for (const g of groups) {
    try {
      const params = useFts
        ? [ftsQuery, limitPerKind]
        : [`%${q}%`, `%${q}%`, `%${q}%`, limitPerKind];
      const rows = all<{ id: number; title: string; snip: string }>(g.sql, params);
      for (const r of rows) {
        hits.push({
          kind: g.kind,
          id: r.id,
          title: r.title || "(无标题)",
          // Escape before returning: feed/inspiration text is untrusted.
          snippet: highlightSnippet(r.snip || ""),
        });
      }
    } catch {
      // never fail the whole search because one entity type is malformed
    }
  }
  return hits;
}
