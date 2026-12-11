import { notFound } from "next/navigation";
import { getContent } from "@/lib/content/service";
import { getTopic } from "@/lib/topic/service";
import { ContentEditor } from "./content-editor";

export const dynamic = "force-dynamic";

export default async function StudioDetail({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const content = getContent(Number(id));
  if (!content) notFound();
  const topic = content.topic_id ? getTopic(content.topic_id) : undefined;

  return <ContentEditor content={content as never} topic={topic ? (topic as never) : null} />;
}
