import { knowledgeStats, listNodes } from "@/lib/knowledge/service";
import { PageHeader, StatCard } from "@/components/ui/primitives";
import { KnowledgeClient } from "./knowledge-client";

export const dynamic = "force-dynamic";

export default function KnowledgePage() {
  const stats = knowledgeStats();
  const nodes = listNodes({});

  return (
    <div>
      <PageHeader
        title="AI 知识百科"
        description="结构化知识卡片：一句话解释、零基础类比、技术原理、应用场景、可执行实验、常见误区"
      />

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <StatCard label="知识卡片" value={stats.total} />
        <StatCard label="已掌握" value={stats.learned} tone="accent" />
        <StatCard label="学习中" value={stats.learning} />
        <StatCard label="知识关联" value={stats.relations} />
      </div>

      <div className="mt-4">
        <KnowledgeClient nodes={nodes as never} byDomain={stats.byDomain} />
      </div>
    </div>
  );
}
