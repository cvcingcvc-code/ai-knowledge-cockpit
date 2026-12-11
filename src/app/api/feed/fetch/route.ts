import { NextRequest } from "next/server";
import { fetchAllSources } from "@/lib/feeds/service";
import { ok, serverError } from "@/lib/api";
import { run } from "@/db";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

/** Fetch all enabled sources. Real network requests only — no fake items. */
export async function POST(req: NextRequest) {
  try {
    let onlyId: number | undefined;
    try {
      const body = await req.json();
      if (body && typeof body.sourceId === "number") onlyId = body.sourceId;
    } catch {
      /* empty body is fine */
    }

    if (onlyId) {
      const { all } = await import("@/db");
      const rows = all<{ id: number; name: string; url: string; kind: string; category: string; enabled: number; last_fetched_at: string | null; last_status: string | null; last_error: string | null }>(
        "SELECT * FROM feed_sources WHERE id = ?",
        [onlyId]
      );
      const { fetchSource } = await import("@/lib/feeds/service");
      if (rows.length === 0) return ok({ results: [], inserted: 0, failed: 0 });
      const r = await fetchSource(rows[0]);
      return ok({ results: [r], inserted: r.inserted, failed: r.ok ? 0 : 1 });
    }

    const result = await fetchAllSources();
    run("INSERT INTO settings (key,value) VALUES ('last_fetch_at', datetime('now')) ON CONFLICT(key) DO UPDATE SET value=datetime('now')");
    return ok(result);
  } catch (err) {
    return serverError(err);
  }
}
