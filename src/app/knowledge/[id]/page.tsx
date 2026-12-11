import { notFound } from "next/navigation";
import { getNode, relationsFor, domainLabel } from "@/lib/knowledge/service";
import { NodeEditor } from "./node-editor";

export const dynamic = "force-dynamic";

export default async function KnowledgeDetail({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const node = getNode(Number(id));
  if (!node) notFound();
  const relations = relationsFor(node.id);
  const allNodes = (await import("@/lib/knowledge/service")).listNodes({});

  return (
    <NodeEditor
      node={node as never}
      relations={relations as never}
      allNodes={allNodes as never}
      domainLabelOf={domainLabel(node.domain)}
    />
  );
}
