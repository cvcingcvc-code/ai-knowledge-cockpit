import { listAssets } from "@/lib/asset/service";
import { PageHeader, StatCard } from "@/components/ui/primitives";
import { AssetsClient } from "./assets-client";

export const dynamic = "force-dynamic";

export default async function AssetsPage({
  searchParams,
}: {
  searchParams: Promise<{ kind?: string; q?: string }>;
}) {
  const sp = await searchParams;
  const assets = listAssets({ kind: sp.kind ?? "all", q: sp.q });

  return (
    <div>
      <PageHeader
        title="原创内容资产库"
        description="统一管理历史帖子、科普图、脚本、提示词、实验与代码。已发布资产会被锁定，不会被误覆盖。"
      />

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <StatCard label="资产总数" value={assets.length} />
        <StatCard label="已发布" value={assets.filter((a) => a.is_locked === 1).length} tone="accent" />
        <StatCard label="多版本" value={assets.filter((a) => a.version > 1).length} />
        <StatCard label="未发布" value={assets.filter((a) => a.is_locked === 0).length} />
      </div>

      <div className="mt-4">
        <AssetsClient assets={assets as never} initialQ={sp.q ?? ""} initialKind={sp.kind ?? "all"} />
      </div>
    </div>
  );
}
