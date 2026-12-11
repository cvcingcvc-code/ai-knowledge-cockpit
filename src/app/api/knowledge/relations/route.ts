import { NextRequest } from "next/server";
import { asObject, bad, num, ok, serverError, str } from "@/lib/api";
import { addRelation, deleteRelation, listRelations, relationsFor } from "@/lib/knowledge/service";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  const nodeId = req.nextUrl.searchParams.get("nodeId");
  if (nodeId) return ok({ relations: relationsFor(Number(nodeId)) });
  return ok({ relations: listRelations() });
}

export async function POST(req: NextRequest) {
  try {
    const body = asObject(await req.json());
    const fromId = num(body.fromId);
    const toId = num(body.toId);
    if (!fromId || !toId) return bad("需要起始与目标知识点");
    const res = addRelation(fromId, toId, str(body.kind, "related"), str(body.note));
    if (!res.ok) return bad(res.error ?? "无法创建关联");
    return ok({ ok: true, changes: res.changes }, { status: 201 });
  } catch (err) {
    return serverError(err);
  }
}

export async function DELETE(req: NextRequest) {
  try {
    const id = num(req.nextUrl.searchParams.get("id"));
    if (!id) return bad("缺少关联 id");
    deleteRelation(id);
    return ok({ ok: true });
  } catch (err) {
    return serverError(err);
  }
}
