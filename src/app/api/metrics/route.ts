import { NextRequest } from "next/server";
import { asObject, bad, num, ok, serverError, str } from "@/lib/api";
import { addMetric, listMetrics, metricSummary, metricsByAsset, metricsByPlatform, publishedAssets, reviewInsights, saveReview, listReviews } from "@/lib/metrics/service";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  const sp = req.nextUrl.searchParams;
  if (sp.get("view") === "insights") {
    return ok({ insights: reviewInsights(), summary: metricSummary(), byPlatform: metricsByPlatform() });
  }
  return ok({
    metrics: listMetrics(),
    summary: metricSummary(),
    byPlatform: metricsByPlatform(),
    byAsset: metricsByAsset(),
    published: publishedAssets(),
    reviews: listReviews(),
  });
}

export async function POST(req: NextRequest) {
  try {
    const body = asObject(await req.json());
    const action = str(body.action, "add");

    if (action === "review") {
      const id = saveReview({
        period: str(body.period, "weekly"),
        period_key: str(body.period_key),
        summary: str(body.summary),
        learnings: str(body.learnings),
        next_actions: str(body.next_actions),
      });
      return ok({ id }, { status: 201 });
    }

    const platform = str(body.platform).trim();
    const postedAt = str(body.posted_at).trim();
    if (!platform) return bad("请选择发布平台");
    if (!postedAt) return bad("请填写发布日期");

    const id = addMetric({
      asset_id: num(body.asset_id) || null,
      platform,
      posted_at: postedAt,
      impressions: num(body.impressions),
      likes: num(body.likes),
      comments: num(body.comments),
      saves: num(body.saves),
      shares: num(body.shares),
      followers_delta: num(body.followers_delta),
      conversions: num(body.conversions),
      note: str(body.note),
    });
    return ok({ id, summary: metricSummary() }, { status: 201 });
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    if (msg.includes("已发布")) return bad(msg, 409);
    return serverError(err);
  }
}
