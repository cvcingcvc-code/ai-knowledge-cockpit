import Link from "next/link";
import { listFeedItems, feedStats } from "@/lib/feeds/service";
import { all } from "@/db";
import { CATEGORY_LABELS } from "@/lib/feeds/sources";
import { PageHeader, StatCard, EmptyState } from "@/components/ui/primitives";
import { FeedClient } from "./feed-client";

export const dynamic = "force-dynamic";

export default function FeedPage({
  searchParams,
}: {
  searchParams: Promise<{ category?: string; q?: string; starred?: string }>;
}) {
  return <FeedPageInner searchParams={searchParams} />;
}

async function FeedPageInner({
  searchParams,
}: {
  searchParams: Promise<{ category?: string; q?: string; starred?: string }>;
}) {
  const sp = await searchParams;
  const category = sp.category ?? "all";
  const q = sp.q ?? "";
  const starred = sp.starred === "1";

  const items = listFeedItems({ category, q, starred, limit: 60 });
  const stats = feedStats();
  const sources = all<{
    id: number; name: string; url: string; category: string; enabled: number;
    last_status: string | null; last_error: string | null; last_fetched_at: string | null;
  }>("SELECT * FROM feed_sources ORDER BY category, name");

  return (
    <div>
      <PageHeader
        title="AI 情报中心"
        description="通过公开 RSS 与官方接口采集，每条保留原始链接、发布日期与采集时间"
      />

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <StatCard label="情报总数" value={stats.total} />
        <StatCard label="今日新增" value={stats.today} tone="accent" />
        <StatCard label="订阅源" value={stats.sources} />
        <StatCard label="异常订阅源" value={stats.broken} tone={stats.broken > 0 ? "warn" : "default"} />
      </div>

      {sources.length === 0 && (
        <div className="mt-4">
          <EmptyState
            title="还没有配置情报源"
            hint="点击下方「载入默认公开订阅源」，会加入 Hugging Face、arXiv、PyTorch、NVIDIA 等公开 RSS。只使用合规公开渠道，不绕过登录或付费墙。"
          />
        </div>
      )}

      <div className="mt-4">
        <FeedClient
          items={items as never}
          sources={sources as never}
          category={category}
          q={q}
          starred={starred}
          categoryLabels={CATEGORY_LABELS}
        />
      </div>

      <div className="mt-4 card-pad">
        <h2 className="section-title">订阅源状态</h2>
        <p className="mt-0.5 text-[11px] text-ink-400">
          仅使用公开 RSS / Atom / 官方公开接口。抓取失败会显示真实 HTTP 状态或错误原因，不会伪造条目。
        </p>
        <div className="mt-3 overflow-x-auto">
          <table className="w-full min-w-[560px] text-left text-xs">
            <thead className="text-ink-400">
              <tr className="border-b border-ink-100 dark:border-ink-800">
                <th className="py-1.5 pr-2 font-medium">名称</th>
                <th className="py-1.5 pr-2 font-medium">分类</th>
                <th className="py-1.5 pr-2 font-medium">状态</th>
                <th className="py-1.5 pr-2 font-medium">最近抓取</th>
              </tr>
            </thead>
            <tbody>
              {sources.map((s) => (
                <tr key={s.id} className="border-b border-ink-50 last:border-0 dark:border-ink-800/60">
                  <td className="max-w-[220px] truncate py-1.5 pr-2 text-ink-700 dark:text-ink-300">{s.name}</td>
                  <td className="py-1.5 pr-2">
                    <span className="chip">{CATEGORY_LABELS[s.category] ?? s.category}</span>
                  </td>
                  <td className="py-1.5 pr-2">
                    {s.last_status === "ok" ? (
                      <span className="text-accent-600">正常</span>
                    ) : s.last_status === "error" ? (
                      <span className="text-amber-600" title={s.last_error ?? ""}>
                        失败：{s.last_error?.slice(0, 28)}
                      </span>
                    ) : s.last_status === "empty" ? (
                      <span className="text-amber-600">无条目</span>
                    ) : (
                      <span className="text-ink-400">未抓取</span>
                    )}
                  </td>
                  <td className="py-1.5 pr-2 text-ink-400">
                    {s.last_fetched_at ? s.last_fetched_at.slice(0, 16).replace("T", " ") : "—"}
                  </td>
                </tr>
              ))}
              {sources.length === 0 && (
                <tr>
                  <td colSpan={4} className="py-4 text-center text-ink-400">
                    暂无订阅源
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
        <p className="mt-3 text-[11px] text-ink-400">
          需要更多来源？访问{" "}
          <Link href="/settings" className="text-accent-600 hover:underline">
            系统设置
          </Link>{" "}
          查看数据与缓存位置。
        </p>
      </div>
    </div>
  );
}
