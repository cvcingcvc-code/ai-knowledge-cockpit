import Link from "next/link";
import { todayBoard, uncoveredDomains } from "@/lib/dashboard/service";
import { DOMAINS, domainLabel } from "@/lib/knowledge/constants";
import { kindLabel } from "@/lib/inspiration/constants";
import { platformLabel, stageLabel } from "@/lib/content/constants";
import { assetKindLabel } from "@/lib/asset/constants";
import { PageHeader, SectionCard, StatCard, EmptyState } from "@/components/ui/primitives";
import { ArrowRight, Radar, BookOpen, Lightbulb, PenLine, Archive, Target } from "lucide-react";

export const dynamic = "force-dynamic";

export default function TodayPage() {
  const board = todayBoard();
  const gaps = uncoveredDomains(DOMAINS).slice(0, 4);
  const { stats } = board;

  const isEmpty =
    stats.feed.total === 0 &&
    stats.knowledge.total === 0 &&
    stats.inspiration.total === 0;

  return (
    <div>
      <PageHeader
        title="今日工作台"
        description={new Date().toLocaleDateString("zh-CN", {
          year: "numeric",
          month: "long",
          day: "numeric",
          weekday: "long",
        })}
      />

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <StatCard label="今日新增情报" value={board.dailyLog.feed} sub={`累计 ${stats.feed.total} 条`} />
        <StatCard label="知识卡片" value={stats.knowledge.total} sub={`已掌握 ${stats.knowledge.learned}`} tone="accent" />
        <StatCard label="待处理灵感" value={board.inboxCount} sub={`累计 ${stats.inspiration.total} 条`} tone={board.inboxCount > 0 ? "warn" : "default"} />
        <StatCard label="已发布资产" value={board.publishedCount} sub="锁定不可覆盖" />
      </div>

      {isEmpty && (
        <div className="mt-4">
          <EmptyState
            title="工作台还没有数据"
            hint="建议的起步顺序：先在「AI 情报」里添加订阅源并抓取一次，把一条真实资料转入「知识百科」，再随手记一条灵感。所有数据都会保存在本地。"
            action={
              <div className="flex flex-wrap justify-center gap-2">
                <Link href="/feed" className="btn-primary">
                  <Radar size={14} /> 去添加情报源
                </Link>
                <Link href="/inspiration" className="btn">
                  <Lightbulb size={14} /> 记一条灵感
                </Link>
              </div>
            }
          />
        </div>
      )}

      <div className="mt-4 grid gap-4 lg:grid-cols-2">
        <SectionCard
          title="今日 AI 重要资讯"
          hint="按发布时间排序，点击进入情报中心"
          action={
            <Link href="/feed" className="btn-ghost text-xs">
              全部 <ArrowRight size={13} />
            </Link>
          }
        >
          {board.topFeed.length === 0 ? (
            <p className="py-6 text-center text-xs text-ink-400">
              暂无未读情报。前往「AI 情报」抓取一次公开 RSS。
            </p>
          ) : (
            <ul className="divide-y divide-ink-100 dark:divide-ink-800">
              {board.topFeed.map((f) => (
                <li key={f.id} className="py-2.5 first:pt-0 last:pb-0">
                  <a
                    href={f.url}
                    target="_blank"
                    rel="noreferrer"
                    className="group block"
                  >
                    <p className="line-clamp-2 text-[13px] font-medium leading-5 text-ink-800 group-hover:text-accent-700 dark:text-ink-200 dark:group-hover:text-accent-300">
                      {f.title}
                    </p>
                    <p className="mt-1 flex flex-wrap items-center gap-1.5 text-[11px] text-ink-400">
                      <span className="chip">{f.source_name ?? "未知来源"}</span>
                      <span>{f.published_at ? f.published_at.slice(0, 10) : "日期未知"}</span>
                    </p>
                  </a>
                </li>
              ))}
            </ul>
          )}
        </SectionCard>

        <SectionCard
          title="今日推荐学习"
          hint="优先安排未掌握与覆盖最少的领域"
          action={
            <Link href="/knowledge" className="btn-ghost text-xs">
              知识百科 <ArrowRight size={13} />
            </Link>
          }
        >
          {board.studyQueue.length === 0 ? (
            <p className="py-6 text-center text-xs text-ink-400">
              知识库里还没有待学卡片。可从情报中心一键转入，或手动新建。
            </p>
          ) : (
            <ul className="space-y-2">
              {board.studyQueue.map((n) => (
                <li key={n.id}>
                  <Link
                    href={`/knowledge/${n.id}`}
                    className="flex items-start gap-2 rounded-lg px-1.5 py-1.5 hover:bg-ink-50 dark:hover:bg-ink-800/60"
                  >
                    <BookOpen size={14} className="mt-0.5 shrink-0 text-accent-600" />
                    <div className="min-w-0">
                      <p className="truncate text-[13px] font-medium text-ink-800 dark:text-ink-200">{n.title}</p>
                      <p className="mt-0.5 line-clamp-1 text-[11px] text-ink-400">
                        {domainLabel(n.domain)} · {n.one_liner || "尚未填写一句话解释"}
                      </p>
                    </div>
                  </Link>
                </li>
              ))}
            </ul>
          )}
          {gaps.length > 0 && (
            <div className="mt-3 border-t border-ink-100 pt-2.5 dark:border-ink-800">
              <p className="text-[11px] text-ink-400">覆盖最少的领域</p>
              <div className="mt-1.5 flex flex-wrap gap-1.5">
                {gaps.map((g) => (
                  <span key={g.key} className="chip">
                    {g.label} · {g.count}
                  </span>
                ))}
              </div>
            </div>
          )}
        </SectionCard>

        <SectionCard
          title="今日推荐创作选题"
          hint="按「可开写」优先，分数仅为创作参考"
          action={
            <Link href="/topics" className="btn-ghost text-xs">
              选题研究 <ArrowRight size={13} />
            </Link>
          }
        >
          {board.topicQueue.length === 0 ? (
            <p className="py-6 text-center text-xs text-ink-400">
              还没有选题。可以从灵感收集箱一键生成一个选题。
            </p>
          ) : (
            <ul className="space-y-2">
              {board.topicQueue.map((t) => (
                <li key={t.id}>
                  <Link
                    href={`/topics/${t.id}`}
                    className="flex items-start gap-2 rounded-lg px-1.5 py-1.5 hover:bg-ink-50 dark:hover:bg-ink-800/60"
                  >
                    <Target size={14} className="mt-0.5 shrink-0 text-accent-600" />
                    <div className="min-w-0">
                      <p className="truncate text-[13px] font-medium text-ink-800 dark:text-ink-200">{t.title}</p>
                      <p className="mt-0.5 line-clamp-1 text-[11px] text-ink-400">
                        {t.thesis || "尚未确定核心观点"}
                      </p>
                    </div>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </SectionCard>

        <SectionCard
          title="待处理灵感"
          hint="原始输入永不被 AI 改写"
          action={
            <Link href="/inspiration" className="btn-ghost text-xs">
              灵感收集 <ArrowRight size={13} />
            </Link>
          }
        >
          {board.inbox.length === 0 ? (
            <p className="py-6 text-center text-xs text-ink-400">
              收件箱是空的。随手记一条，比等灵感来了再写更有效。
            </p>
          ) : (
            <ul className="space-y-2">
              {board.inbox.map((i) => (
                <li key={i.id} className="rounded-lg border border-ink-100 px-2.5 py-2 dark:border-ink-800">
                  <p className="line-clamp-2 text-[13px] leading-5 text-ink-700 dark:text-ink-300">{i.raw_text}</p>
                  <p className="mt-1 flex items-center gap-1.5 text-[11px] text-ink-400">
                    <Lightbulb size={11} /> {kindLabel(i.kind)} · {i.created_at.slice(0, 10)}
                  </p>
                </li>
              ))}
            </ul>
          )}
        </SectionCard>

        <SectionCard
          title="待完成内容"
          hint="按最后修改时间排序"
          action={
            <Link href="/studio" className="btn-ghost text-xs">
              创作工作室 <ArrowRight size={13} />
            </Link>
          }
        >
          {board.pendingContents.length === 0 ? (
            <p className="py-6 text-center text-xs text-ink-400">
              没有进行中的草稿。选题确定后可以一键生成初稿。
            </p>
          ) : (
            <ul className="space-y-2">
              {board.pendingContents.map((c) => (
                <li key={c.id}>
                  <Link
                    href={`/studio/${c.id}`}
                    className="flex items-center gap-2 rounded-lg px-1.5 py-1.5 hover:bg-ink-50 dark:hover:bg-ink-800/60"
                  >
                    <PenLine size={14} className="shrink-0 text-ink-400" />
                    <span className="truncate text-[13px] text-ink-800 dark:text-ink-200">
                      {c.title || "未命名草稿"}
                    </span>
                    <span className="ml-auto shrink-0">
                      <span className="chip">{platformLabel(c.platform)}</span>
                      <span className="ml-1 chip">{stageLabel(c.stage)}</span>
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </SectionCard>

        <SectionCard
          title="历史内容回顾"
          hint="最近更新的内容资产"
          action={
            <Link href="/assets" className="btn-ghost text-xs">
              资产库 <ArrowRight size={13} />
            </Link>
          }
        >
          {board.recentAssets.length === 0 ? (
            <p className="py-6 text-center text-xs text-ink-400">
              资产库是空的。草稿定稿后可保存为原创资产。
            </p>
          ) : (
            <ul className="divide-y divide-ink-100 dark:divide-ink-800">
              {board.recentAssets.map((a) => (
                <li key={a.id} className="py-2 first:pt-0 last:pb-0">
                  <Link href={`/assets/${a.id}`} className="flex items-center gap-2">
                    <Archive size={13} className="shrink-0 text-ink-400" />
                    <span className="truncate text-[13px] text-ink-800 dark:text-ink-200">{a.title}</span>
                    <span className="ml-auto shrink-0 chip">{assetKindLabel(a.kind)}</span>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </SectionCard>
      </div>

      <section className="mt-4 card-pad">
        <h2 className="section-title">每日学习与创作记录</h2>
        <p className="mt-0.5 text-[11px] text-ink-400">基于真实数据统计，日期以本地时间计算</p>
        <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-5">
          {[
            { label: "采集情报", v: board.dailyLog.feed },
            { label: "更新知识", v: board.dailyLog.knowledge },
            { label: "记录灵感", v: board.dailyLog.inspiration },
            { label: "编辑草稿", v: board.dailyLog.content },
            { label: "录入数据", v: board.dailyLog.metric },
          ].map((x) => (
            <div key={x.label} className="rounded-lg bg-ink-50 px-3 py-2 dark:bg-ink-800/60">
              <p className="text-[11px] text-ink-400">{x.label}</p>
              <p className="mt-0.5 text-base font-semibold tabular-nums text-ink-800 dark:text-ink-100">{x.v}</p>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}
