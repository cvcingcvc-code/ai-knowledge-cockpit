import { NextRequest } from "next/server";
import { asObject, bad, num, ok, serverError, str } from "@/lib/api";
import { all, run } from "@/db";
import { DEFAULT_SOURCES } from "@/lib/feeds/sources";

export const dynamic = "force-dynamic";

export async function GET() {
  return ok({ sources: all("SELECT * FROM feed_sources ORDER BY category, name") });
}

export async function POST(req: NextRequest) {
  try {
    const body = asObject(await req.json());
    const url = str(body.url).trim();
    if (!/^https?:\/\//i.test(url)) return bad("请输入以 http(s) 开头的订阅地址");
    const name = str(body.name).trim() || url;
    const info = run(
      "INSERT OR IGNORE INTO feed_sources (name,url,kind,category) VALUES (?,?,?,?)",
      [name, url, str(body.kind, "rss"), str(body.category, "general")]
    );
    if (info.changes === 0) return bad("该订阅地址已存在", 409);
    return ok({ id: Number(info.lastInsertRowid) }, { status: 201 });
  } catch (err) {
    return serverError(err);
  }
}

/** Seed the default public source list (idempotent). */
export async function PUT() {
  try {
    let added = 0;
    for (const s of DEFAULT_SOURCES) {
      const info = run(
        "INSERT OR IGNORE INTO feed_sources (name,url,kind,category) VALUES (?,?,?,?)",
        [s.name, s.url, s.kind, s.category]
      );
      added += info.changes;
    }
    return ok({ added, total: all("SELECT COUNT(*) AS c FROM feed_sources")[0] });
  } catch (err) {
    return serverError(err);
  }
}

export async function PATCH(req: NextRequest) {
  try {
    const body = asObject(await req.json());
    const id = num(body.id);
    if (!id) return bad("缺少订阅源 id");
    if (typeof body.enabled === "boolean") {
      run("UPDATE feed_sources SET enabled = ? WHERE id = ?", [body.enabled ? 1 : 0, id]);
    }
    if (typeof body.name === "string" && body.name.trim()) {
      run("UPDATE feed_sources SET name = ? WHERE id = ?", [body.name.trim(), id]);
    }
    return ok({ ok: true });
  } catch (err) {
    return serverError(err);
  }
}

export async function DELETE(req: NextRequest) {
  try {
    const id = num(req.nextUrl.searchParams.get("id"));
    if (!id) return bad("缺少订阅源 id");
    run("DELETE FROM feed_sources WHERE id = ?", [id]);
    return ok({ ok: true });
  } catch (err) {
    return serverError(err);
  }
}
