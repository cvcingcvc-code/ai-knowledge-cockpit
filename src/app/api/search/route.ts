import { NextRequest } from "next/server";
import { searchAll } from "@/lib/asset/service";
import { ok, serverError } from "@/lib/api";

export const dynamic = "force-dynamic";

const DEFAULT_LIMIT = 8;
const MAX_LIMIT = 50;

export async function GET(req: NextRequest) {
  try {
    const q = req.nextUrl.searchParams.get("q") ?? "";
    const raw = Number(req.nextUrl.searchParams.get("limit") ?? DEFAULT_LIMIT);

    // Clamp rather than trust the query string: a negative value would reach
    // SQLite's LIMIT as "no limit" and a huge one would let a caller pull the
    // whole table. searchAll() also guards per-entity, this is the outer bound.
    const limit = Number.isFinite(raw)
      ? Math.min(Math.max(Math.trunc(raw), 1), MAX_LIMIT)
      : DEFAULT_LIMIT;

    const hits = searchAll(q, limit);
    return ok({ q, hits, count: hits.length });
  } catch (err) {
    return serverError(err);
  }
}
