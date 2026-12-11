import { NextRequest } from "next/server";
import { asObject, bad, num, ok, serverError, str } from "@/lib/api";
import {
  createTopic,
  deleteTopic,
  getTopic,
  linkInspiration,
  linkKnowledge,
  topicInspirations,
  topicKnowledge,
  updateTopic,
} from "@/lib/topic/service";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  const id = req.nextUrl.searchParams.get("id");
  if (id) {
    const topic = getTopic(Number(id));
    if (!topic) return bad("选题不存在", 404);
    return ok({
      topic,
      knowledge: topicKnowledge(Number(id)),
      inspirations: topicInspirations(Number(id)),
    });
  }
  const { listTopics } = await import("@/lib/topic/service");
  return ok({
    topics: listTopics({
      status: req.nextUrl.searchParams.get("status") ?? undefined,
      q: req.nextUrl.searchParams.get("q") ?? undefined,
    }),
  });
}

export async function POST(req: NextRequest) {
  try {
    const body = asObject(await req.json());

    if (str(body.action) === "link-knowledge") {
      const topicId = num(body.topicId);
      const nodeId = num(body.nodeId);
      if (!topicId || !nodeId) return bad("缺少选题或知识点 id");
      linkKnowledge(topicId, nodeId);
      return ok({ ok: true });
    }
    if (str(body.action) === "link-inspiration") {
      const topicId = num(body.topicId);
      const inspirationId = num(body.inspirationId);
      if (!topicId || !inspirationId) return bad("缺少选题或灵感 id");
      linkInspiration(topicId, inspirationId);
      return ok({ ok: true });
    }

    const title = str(body.title).trim();
    if (!title) return bad("选题标题不能为空");
    const id = createTopic({
      title,
      angle: str(body.angle),
      thesis: str(body.thesis),
      audience: str(body.audience),
      score_note: str(body.score_note),
      status: str(body.status, "researching"),
    });
    return ok({ topic: getTopic(id) }, { status: 201 });
  } catch (err) {
    return serverError(err);
  }
}

export async function PATCH(req: NextRequest) {
  try {
    const body = asObject(await req.json());
    const id = num(body.id);
    if (!id) return bad("缺少选题 id");
    const { id: _drop, ...patch } = body;
    const changes = updateTopic(id, patch);
    return ok({ ok: changes > 0, topic: getTopic(id) });
  } catch (err) {
    return serverError(err);
  }
}

export async function DELETE(req: NextRequest) {
  try {
    const id = num(req.nextUrl.searchParams.get("id"));
    if (!id) return bad("缺少选题 id");
    deleteTopic(id);
    return ok({ ok: true });
  } catch (err) {
    return serverError(err);
  }
}
