import {
  listMetrics, metricSummary, metricsByAsset, metricsByPlatform,
  publishedAssets, reviewInsights, listReviews,
} from "@/lib/metrics/service";
import { listIngestItems } from "@/lib/pipeline/runner";
import { StagedInbox } from "@/components/review/staged-inbox";
import { PageHeader, StatCard } from "@/components/ui/primitives";
import { ReviewClient } from "./review-client";

export const dynamic = "force-dynamic";

export default function ReviewPage() {
  const summary = metricSummary();
  const byAsset = metricsByAsset();
  const byPlatform = metricsByPlatform();
  const published = publishedAssets();
  const metrics = listMetrics();
  const insights = reviewInsights();
  const reviews = listReviews();
  const stagedItems = listIngestItems("all", 100).filter(
    (x) => x.state === "staged" || x.state === "blocked"
  );

  return (
    <div>
      <PageHeader
        title="复核与创作复盘中心"
        description="左侧/上方完成上传文件的清洗人工复核；下方录入真实发布数据并复盘。"
      />

      <StagedInbox initialItems={stagedItems} />

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <StatCard label="总曝光" value={fmt(summary.impressions)} sub={`${summary.count ?? 0} 条记录`} />
        <StatCard label="互动率" value={`${summary.engagement ?? 0}%`} sub="赞+评+藏+转 / 曝光" tone="accent" />
        <StatCard label="收藏率" value={`${summary.saveRate ?? 0}%`} sub="收藏更能反映实用价值" />
        <StatCard label="涨粉 / 转化" value={`${fmt(summary.followers)} / ${fmt(summary.conversions)}`} />
      </div>

      <div className="mt-4">
        <ReviewClient
          metrics={metrics as never}
          byAsset={byAsset as never}
          byPlatform={byPlatform as never}
          published={published as never}
          insights={insights as never}
          reviews={reviews as never}
        />
      </div>
    </div>
  );
}

function fmt(n: number | undefined) {
  const v = n ?? 0;
  return v >= 10000 ? `${(v / 10000).toFixed(1)}万` : String(v);
}
