import { NextRequest } from "next/server";
import { bad, ok, serverError } from "@/lib/api";
import {
  getGlobalStats,
  getRunWithEvents,
  listRuns,
} from "@/lib/telemetry/emit";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  try {
    const sp = req.nextUrl.searchParams;
    if (sp.get("stats") === "1") {
      return ok({ stats: getGlobalStats() });
    }

    const idParam = sp.get("id");
    if (idParam) {
      const id = Number(idParam);
      if (!Number.isInteger(id) || id <= 0) {
        return bad("无效的 run id");
      }
      const data = getRunWithEvents(id);
      if (!data) return bad("运行记录不存在", 404);
      return ok(data);
    }

    const limit = Math.min(100, Math.max(1, Number(sp.get("limit")) || 30));
    const offset = Math.max(0, Number(sp.get("offset")) || 0);
    return ok({ runs: listRuns(limit, offset) });
  } catch (err) {
    return serverError(err);
  }
}
