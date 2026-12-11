import Link from "next/link";
import { listContents } from "@/lib/content/service";
import { listTopics } from "@/lib/topic/service";
import { PageHeader, StatCard } from "@/components/ui/primitives";
import { StudioClient } from "./studio-client";

export const dynamic = "force-dynamic";

export default async function StudioPage({
  searchParams,
}: {
  searchParams: Promise<{ topicId?: string; stage?: string }>;
}) {
  const sp = await searchParams;
  const contents = listContents({ stage: sp.stage ?? "all" });
  const topics = listTopics({});

  return (
    <div>
      <PageHeader
        title="内容创作工作室"
        description="一个选题 → 多种平台形态。流程：原始想法 → 研究资料 → 核心观点 → 钩子 → 初稿 → 核验 → 人工修改 → 待发布"
      />

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <StatCard label="草稿总数" value={contents.length} />
        <StatCard label="待发布" value={contents.filter((c) => c.stage === "ready").length} tone="accent" />
        <StatCard label="已核验" value={contents.filter((c) => c.fact_checked === 1).length} />
        <StatCard label="已发布" value={contents.filter((c) => c.stage === "published").length} />
      </div>

      <div className="mt-4">
        <StudioClient
          contents={contents as never}
          topics={topics.map((t) => ({ id: t.id, title: t.title, status: t.status })) as never}
          presetTopicId={sp.topicId ? Number(sp.topicId) : undefined}
        />
      </div>
    </div>
  );
}
