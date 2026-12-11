import { listInspirations } from "@/lib/inspiration/service";
import { PageHeader } from "@/components/ui/primitives";
import { InspirationClient } from "./inspiration-client";

export const dynamic = "force-dynamic";

export default async function InspirationPage({
  searchParams,
}: {
  searchParams: Promise<{ status?: string; q?: string; kind?: string }>;
}) {
  const sp = await searchParams;
  const items = listInspirations({ status: sp.status ?? "all", q: sp.q, kind: sp.kind ?? "all" });

  return (
    <div>
      <PageHeader
        title="灵感收集箱"
        description="零散想法、网页链接、评论区问题、语音转写——先记下来，再想清楚。原始输入永不被 AI 改写。"
      />
      <InspirationClient items={items as never} initialStatus={sp.status ?? "all"} initialQ={sp.q ?? ""} />
    </div>
  );
}
