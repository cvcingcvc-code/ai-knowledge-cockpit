import { notFound } from "next/navigation";
import { getTopic, topicKnowledge, topicInspirations, topicScore } from "@/lib/topic/service";
import { listContents } from "@/lib/content/service";
import { listNodes } from "@/lib/knowledge/service";
import { listInspirations } from "@/lib/inspiration/service";
import { TopicEditor } from "./topic-editor";

export const dynamic = "force-dynamic";

export default async function TopicDetail({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const topic = getTopic(Number(id));
  if (!topic) notFound();

  const knowledge = topicKnowledge(topic.id);
  const inspirations = topicInspirations(topic.id);
  const contents = listContents({ topicId: topic.id });
  const allNodes = listNodes({});
  const inboxItems = listInspirations({ status: "all" });

  return (
    <TopicEditor
      topic={topic as never}
      knowledge={knowledge as never}
      inspirations={inspirations as never}
      contents={contents as never}
      allNodes={allNodes as never}
      allInspirations={inboxItems as never}
      initialScore={topicScore(topic).value}
    />
  );
}
