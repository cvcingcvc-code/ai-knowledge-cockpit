import { NextRequest } from "next/server";
import { asObject, bad, num, ok, serverError, str } from "@/lib/api";
import {
  createAsset,
  deleteAsset,
  getAsset,
  listAssets,
  newVersion,
  publishAsset,
  updateAsset,
  versionChain,
} from "@/lib/asset/service";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  const sp = req.nextUrl.searchParams;
  const id = sp.get("id");
  if (id) {
    const asset = getAsset(Number(id));
    if (!asset) return bad("资产不存在", 404);
    return ok({ asset, versions: versionChain(Number(id)) });
  }
  return ok({
    assets: listAssets({
      kind: sp.get("kind") ?? undefined,
      q: sp.get("q") ?? undefined,
      tag: sp.get("tag") ?? undefined,
    }),
  });
}

export async function POST(req: NextRequest) {
  try {
    const body = asObject(await req.json());
    const action = str(body.action, "create");

    if (action === "publish") {
      const id = num(body.id);
      if (!id) return bad("缺少资产 id");
      publishAsset(id);
      return ok({ ok: true, asset: getAsset(id) });
    }
    if (action === "new-version") {
      const id = num(body.id);
      if (!id) return bad("缺少资产 id");
      const newId = newVersion(id, {
        title: str(body.title) || undefined,
        body: str(body.body) || undefined,
        tags: str(body.tags) || undefined,
      });
      return ok({ assetId: newId, asset: getAsset(newId) }, { status: 201 });
    }

    const title = str(body.title).trim();
    if (!title) return bad("资产标题不能为空");
    const id = createAsset({
      title,
      kind: str(body.kind, "post"),
      content_id: num(body.content_id) || null,
      body: str(body.body),
      tags: str(body.tags),
    });
    return ok({ asset: getAsset(id) }, { status: 201 });
  } catch (err) {
    return serverError(err);
  }
}

export async function PATCH(req: NextRequest) {
  try {
    const body = asObject(await req.json());
    const id = num(body.id);
    if (!id) return bad("缺少资产 id");
    const patch: Record<string, unknown> = {};
    for (const k of ["title", "kind", "body", "tags", "file_path"] as const) {
      if (typeof body[k] === "string") patch[k] = body[k];
    }
    const res = updateAsset(id, patch);
    if (!res.ok) return bad(res.error ?? "更新失败", 409, res.needsVersion ? "needs-version" : undefined);
    return ok({ ok: true, asset: getAsset(id) });
  } catch (err) {
    return serverError(err);
  }
}

export async function DELETE(req: NextRequest) {
  try {
    const id = num(req.nextUrl.searchParams.get("id"));
    if (!id) return bad("缺少资产 id");
    const res = deleteAsset(id);
    if (!res.ok) return bad(res.error ?? "删除失败", 409);
    return ok({ ok: true });
  } catch (err) {
    return serverError(err);
  }
}
