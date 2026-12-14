import { Suspense } from "react";
import { all } from "@/db";
import { getAiLearningLabMeta } from "@/lib/sources/ai-learning-lab";
import { getGlobalStats, listEventsSince, listRuns } from "@/lib/telemetry/emit";
import type { TopologyEdge, TopologyNode } from "@/components/telemetry/topology-canvas";
import { TelemetryClient } from "./telemetry-client";

export const dynamic = "force-dynamic";

export const metadata = {
  title: "实时驾驶舱",
};

export default function TelemetryPage() {
  const stats = getGlobalStats();
  const runs = listRuns(30, 0);
  const nodes = all<TopologyNode>(
    `SELECT id, slug, title, domain, level, status, confidence FROM knowledge_nodes ORDER BY id ASC LIMIT 800`
  );
  const edges = all<TopologyEdge>(
    `SELECT from_id, to_id, kind AS relation_type FROM knowledge_relations LIMIT 2000`
  );
  const recentEvents = listEventsSince(0, 200).slice(-120);
  const labMeta = getAiLearningLabMeta();

  return (
    <Suspense fallback={<div className="p-6 text-sm text-ink-500">加载驾驶舱中...</div>}>
      <TelemetryClient
        initial={{ stats, runs, nodes, edges, recentEvents, labMeta }}
      />
    </Suspense>
  );
}
