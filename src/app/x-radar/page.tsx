import { all } from "@/db";
import { listXPosts, listXWatchSources } from "@/lib/collectors/x-collector";
import { XRadarClient } from "./x-radar-client";

export const dynamic = "force-dynamic";

export const metadata = {
  title: "X 风格雷达",
};

export default function XRadarPage() {
  const posts = listXPosts({ limit: 60 });
  const sources = listXWatchSources();
  const nodes = all<{ id: number; slug: string; title: string }>(
    `SELECT id, slug, title FROM knowledge_nodes ORDER BY id DESC LIMIT 100`
  );
  return <XRadarClient initialPosts={posts} initialSources={sources} nodes={nodes} />;
}
