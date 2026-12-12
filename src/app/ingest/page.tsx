import { listIngestItems } from "@/lib/pipeline/runner";
import { IngestClient } from "./ingest-client";

export const dynamic = "force-dynamic";

export const metadata = {
  title: "文件接入台",
};

export default function IngestPage() {
  const items = listIngestItems("all", 100);
  return <IngestClient initialItems={items} />;
}
