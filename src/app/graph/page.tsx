import { listNodes, listRelations } from "@/lib/knowledge/service";
import { PageHeader } from "@/components/ui/primitives";
import { GraphClient } from "./graph-client";

export const dynamic = "force-dynamic";

export default function GraphPage() {
  const nodes = listNodes({});
  const relations = listRelations();

  return (
    <div>
      <PageHeader
        title="知识关系图谱"
        description="点击节点查看知识卡片；拖动可重新布局；连线表示前置 / 相关 / 延伸关系"
      />
      <GraphClient
        nodes={nodes.map((n) => ({
          id: n.id,
          title: n.title,
          domain: n.domain,
          level: n.level,
          status: n.status,
          slug: n.slug,
          one_liner: n.one_liner,
        }))}
        relations={relations}
      />
    </div>
  );
}
