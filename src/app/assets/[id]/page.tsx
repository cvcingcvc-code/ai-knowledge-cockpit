import { notFound } from "next/navigation";
import { getAsset, versionChain } from "@/lib/asset/service";
import { AssetEditor } from "./asset-editor";

export const dynamic = "force-dynamic";

export default async function AssetDetail({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const asset = getAsset(Number(id));
  if (!asset) notFound();
  const versions = versionChain(asset.id);
  return <AssetEditor asset={asset as never} versions={versions as never} />;
}
