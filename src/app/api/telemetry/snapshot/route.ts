import { all } from "@/db";
import { ok, serverError } from "@/lib/api";
import { getAiLearningLabMeta } from "@/lib/sources/ai-learning-lab";
import { getGlobalStats, listEventsSince, listRuns } from "@/lib/telemetry/emit";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export interface LiteGraphNode {
  id: number;
  slug: string;
  title: string;
  domain: string;
  level: number;
  status: string;
  confidence: string;
}

export interface LiteGraphEdge {
  from_id: number;
  to_id: number;
  relation_type: string;
}

export async function GET() {
  try {
    const stats = getGlobalStats();
    const runs = listRuns(30, 0);
    const nodes = all<LiteGraphNode>(
      `SELECT id, slug, title, domain, level, status, confidence FROM knowledge_nodes ORDER BY id ASC LIMIT 800`
    );
    const edges = all<LiteGraphEdge>(
      `SELECT from_id, to_id, kind AS relation_type FROM knowledge_relations LIMIT 2000`
    );
    const recentEvents = listEventsSince(0, 200).slice(-120);
    const labMeta = getAiLearningLabMeta();

    return ok({
      stats,
      runs,
      nodes,
      edges,
      recentEvents,
      labMeta,
    });
  } catch (err) {
    return serverError(err);
  }
}
