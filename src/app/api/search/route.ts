import { NextRequest } from "next/server";
import { searchAll } from "@/lib/asset/service";
import { ok } from "@/lib/api";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  const q = req.nextUrl.searchParams.get("q") ?? "";
  const limit = Number(req.nextUrl.searchParams.get("limit") ?? 8);
  const hits = searchAll(q, Number.isFinite(limit) ? limit : 8);
  return ok({ q, hits, count: hits.length });
}
