import { listAbsorbedKbs } from "@/lib/absorber/kb-absorber";
import { AbsorberClient } from "./absorber-client";

export const dynamic = "force-dynamic";

export const metadata = {
  title: "外部知识库吸收",
};

export default function AbsorberPage() {
  const items = listAbsorbedKbs(30);
  return <AbsorberClient initialItems={items} />;
}
