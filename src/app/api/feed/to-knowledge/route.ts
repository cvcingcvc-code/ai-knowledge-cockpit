import { NextRequest } from "next/server";
import { asObject, bad, num, ok, serverError, str } from "@/lib/api";
import { run, one } from "@/db";
import { createNode, getNode } from "@/lib/knowledge/service";
import { stripHtml } from "@/lib/utils";

export const dynamic = "force-dynamic";

/**
 * Push a feed item into the knowledge base as an unverified draft card.
 * The original link + publication date + fetch time are preserved.
 * AI-written content is never marked as verified here.
 */
export async function POST(req: NextRequest) {
  try {
    const body = asObject(await req.json());
    const itemId = num(body.itemId);
    if (!itemId) return bad("缺少情报条目 id");

    const item = one<{
      id: number; title: string; url: string; summary: string | null; content: string | null;
      author: string | null; published_at: string | null; fetched_at: string; category: string;
      source_name: string | null; converted_node_id: number | null;
    }>(
      `SELECT i.*, s.name AS source_name FROM feed_items i
       LEFT JOIN feed_sources s ON s.id = i.source_id WHERE i.id = ?`,
      [itemId]
    );
    if (!item) return bad("情报条目不存在", 404);
    if (item.converted_node_id) {
      const existing = getNode(item.converted_node_id);
      if (existing) return ok({ nodeId: existing.id, slug: existing.slug, duplicated: true });
    }

    const summary = stripHtml(item.summary || item.content || "").slice(0, 600);
    const nodeId = createNode({
      title: item.title,
      domain: mapCategory(item.category),
      one_liner: summary ? summary.slice(0, 160) : "",
      principle: summary,
      status: "todo",
      source_url: item.url,
      references: [
        {
          title: item.source_name ? `${item.source_name} · 原文` : "原文",
          url: item.url,
        },
      ],
    });

    run(
      "UPDATE knowledge_nodes SET confidence='unverified', verified_note=? WHERE id=?",
      [
        `来源：${item.source_name ?? "未知"}；发布日期：${item.published_at ?? "未知"}；采集时间：${item.fetched_at}。内容为采集原文摘要，未经人工核验。`,
        nodeId,
      ]
    );
    run("UPDATE feed_items SET converted_node_id = ?, is_read = 1 WHERE id = ?", [nodeId, itemId]);

    const node = getNode(nodeId)!;
    return ok({ nodeId, slug: node.slug }, { status: 201 });
  } catch (err) {
    return serverError(err);
  }
}

function mapCategory(category: string) {
  const map: Record<string, string> = {
    models: "transformer",
    paper: "dl",
    opensource: "engineering",
    hardware: "hardware",
    agent: "agent",
    engineering: "engineering",
    automation: "agent",
    business: "business",
    industry: "business",
    community: "engineering",
    general: "engineering",
  };
  return map[category] ?? "engineering";
}

export async function PATCH(req: NextRequest) {
  try {
    const body = asObject(await req.json());
    const id = num(body.id);
    if (!id) return bad("缺少条目 id");
    if (typeof body.is_starred === "boolean") {
      run("UPDATE feed_items SET is_starred = ? WHERE id = ?", [body.is_starred ? 1 : 0, id]);
    }
    if (typeof body.is_read === "boolean") {
      run("UPDATE feed_items SET is_read = ? WHERE id = ?", [body.is_read ? 1 : 0, id]);
    }
    if (typeof body.category === "string" && body.category.trim()) {
      run("UPDATE feed_items SET category = ? WHERE id = ?", [str(body.category), id]);
    }
    return ok({ ok: true });
  } catch (err) {
    return serverError(err);
  }
}

export async function DELETE(req: NextRequest) {
  try {
    const id = num(req.nextUrl.searchParams.get("id"));
    if (!id) return bad("缺少条目 id");
    run("DELETE FROM feed_items WHERE id = ?", [id]);
    return ok({ ok: true });
  } catch (err) {
    return serverError(err);
  }
}
