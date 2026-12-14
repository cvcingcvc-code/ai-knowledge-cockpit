import { NextRequest } from "next/server";
import { asObject, bad, num, ok, serverError, str } from "@/lib/api";
import {
  addXWatchSource,
  collectPublicXPostByUrl,
  createRemixContentFromStyle,
  ingestXPostRecord,
  listXPosts,
  listXWatchSources,
  syncAllXWatchSources,
  updateXPostStatus,
} from "@/lib/collectors/x-collector";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  try {
    const sp = req.nextUrl.searchParams;
    return ok({
      posts: listXPosts({
        status: sp.get("status") ?? undefined,
        q: sp.get("q") ?? undefined,
        limit: Number(sp.get("limit")) || 60,
      }),
      watchSources: listXWatchSources(),
    });
  } catch (err) {
    return serverError(err);
  }
}

export async function POST(req: NextRequest) {
  try {
    const body = asObject(await req.json());
    const action = str(body.action, "collect_text");

    if (action === "collect_url") {
      const url = str(body.url).trim();
      if (!url) return bad("请提供 X 帖子链接");
      const res = await collectPublicXPostByUrl(url);
      return ok(res, { status: 201 });
    }

    if (action === "collect_text") {
      const text = str(body.text).trim();
      if (!text) return bad("帖子正文不能为空");
      const res = ingestXPostRecord({
        authorHandle: str(body.author_handle, "manual"),
        authorName: str(body.author_name) || undefined,
        url: str(body.url) || undefined,
        text,
      });
      if (!res.ok) return bad(res.message || "采集被拦截", 422);
      return ok(res, { status: 201 });
    }

    if (action === "add_watch") {
      const handle = str(body.handle);
      if (!handle) return bad("请提供 X 用户名");
      const source = addXWatchSource({
        handle,
        label: str(body.label),
        feed_url: str(body.feed_url),
        category: str(body.category, "ai"),
      });
      return ok({ ok: true, source }, { status: 201 });
    }

    if (action === "sync_watch") {
      const res = await syncAllXWatchSources();
      return ok(res);
    }

    if (action === "remix") {
      const xPostId = num(body.xPostId);
      if (!xPostId) return bad("缺少参考帖子 xPostId");
      const nodeIds = Array.isArray(body.knowledgeNodeIds)
        ? body.knowledgeNodeIds.map(Number).filter((x) => Number.isInteger(x) && x > 0)
        : [];
      const platform =
        body.platform === "xhs" || body.platform === "x_post" ? body.platform : "x_thread";
      const res = createRemixContentFromStyle({
        xPostId,
        topicTitle: str(body.topicTitle, "AI 知识实操拆解"),
        knowledgeNodeIds: nodeIds,
        platform,
      });
      return ok({ ok: true, ...res }, { status: 201 });
    }

    return bad("不支持的 action");
  } catch (err) {
    return bad(err instanceof Error ? err.message : String(err), 400);
  }
}

export async function PATCH(req: NextRequest) {
  try {
    const body = asObject(await req.json());
    const id = num(body.id);
    const status = str(body.status);
    if (!id || !["collected", "starred", "archived"].includes(status)) {
      return bad("参数无效");
    }
    const changes = updateXPostStatus(id, status as "collected" | "starred" | "archived");
    return ok({ ok: changes > 0 });
  } catch (err) {
    return serverError(err);
  }
}
