import { listTopics, topicScore } from "@/lib/topic/service";
import { PageHeader, StatCard, EmptyState } from "@/components/ui/primitives";
import { TopicsClient } from "./topics-client";

export const dynamic = "force-dynamic";

export default async function TopicsPage({
  searchParams,
}: {
  searchParams: Promise<{ status?: string; q?: string; from?: string }>;
}) {
  const sp = await searchParams;
  const topics = listTopics({ status: sp.status ?? "all", q: sp.q });
  const withScore = topics.map((t) => ({ ...t, __score: topicScore(t).value, __hasNote: topicScore(t).hasNote }));

  return (
    <div>
      <PageHeader
        title="选题研究中心"
        description="8 个维度评分帮你判断值不值得写。分数只是创作参考，不承诺任何曝光量。"
      />

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <StatCard label="选题总数" value={topics.length} />
        <StatCard label="可开写" value={topics.filter((t) => t.status === "ready").length} tone="accent" />
        <StatCard label="研究中" value={topics.filter((t) => t.status === "researching").length} />
        <StatCard label="已完成" value={topics.filter((t) => t.status === "done").length} />
      </div>

      <div className="mt-4">
        <TopicsClient topics={withScore as never} knowledgeNodeId={sp.from ? Number(sp.from) : undefined} />
      </div>
    </div>
  );
}
