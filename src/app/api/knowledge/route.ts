import { NextRequest } from "next/server";
import { asObject, bad, num, ok, serverError, str } from "@/lib/api";
import { createNode, deleteNode, updateNode, getNode } from "@/lib/knowledge/service";
import { all } from "@/db";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  const id = req.nextUrl.searchParams.get("id");
  if (id) {
    const node = getNode(Number(id));
    return node ? ok({ node }) : bad("知识点不存在", 404);
  }
  return ok({ nodes: all("SELECT * FROM knowledge_nodes ORDER BY domain, level, title") });
}

export async function POST(req: NextRequest) {
  try {
    const body = asObject(await req.json());
    const title = str(body.title).trim();
    if (!title) return bad("标题不能为空");
    const id = createNode({
      title,
      domain: str(body.domain, "engineering"),
      level: num(body.level, 1),
      one_liner: str(body.one_liner),
      analogy: str(body.analogy),
      principle: str(body.principle),
      use_cases: str(body.use_cases),
      experiment: str(body.experiment),
      pitfalls: str(body.pitfalls),
      status: str(body.status, "todo"),
      source_url: str(body.source_url) || undefined,
    });
    const node = getNode(id)!;
    return ok({ node }, { status: 201 });
  } catch (err) {
    return serverError(err);
  }
}

export async function PATCH(req: NextRequest) {
  try {
    const body = asObject(await req.json());
    const id = num(body.id);
    if (!id) return bad("缺少知识点 id");
    const { id: _drop, ...patch } = body;
    const changes = updateNode(id, patch);
    if (changes === 0) return bad("没有可更新的字段", 400);
    return ok({ node: getNode(id) });
  } catch (err) {
    return serverError(err);
  }
}

export async function DELETE(req: NextRequest) {
  try {
    const id = num(req.nextUrl.searchParams.get("id"));
    if (!id) return bad("缺少知识点 id");
    deleteNode(id);
    return ok({ ok: true });
  } catch (err) {
    return serverError(err);
  }
}
