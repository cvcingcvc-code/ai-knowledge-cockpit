/**
 * Approve staged ingest items through the real approveIngestItem() pipeline
 * (preserving secondary PII scan, FTS5 indexing, and knowledge_relations linking).
 *
 * Usage:
 *   npx tsx scripts/approve-staged.ts [--name-match HE-|AS-|SP-]
 */
import { closeDb } from "../src/db/index";
import { approveIngestItem, listIngestItems } from "../src/lib/pipeline/runner";
import { safeJsonParse } from "../src/lib/safe-json";

function arg(name: string): string | undefined {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 ? process.argv[i + 1] : undefined;
}

function main() {
  const patternStr = arg("name-match");
  const pattern = patternStr ? new RegExp(patternStr, "i") : null;
  const rows = listIngestItems("staged", 200)
    .reverse()
    .filter((r) => !pattern || pattern.test(r.original_name ?? ""));

  console.log(`[approve-staged] found ${rows.length} staged items${patternStr ? ` matching /${patternStr}/i` : ""}`);
  let committed = 0;
  let totalEdges = 0;

  for (const row of rows) {
    const links = safeJsonParse<Array<{ nodeId?: number; score?: number }>>(row.suggested_links_json, []);
    const linkIds = links
      .filter((l) => typeof l.nodeId === "number")
      .slice(0, 3)
      .map((l) => l.nodeId as number);

    const res = approveIngestItem({
      id: row.id,
      target: "knowledge",
      linkNodeIds: linkIds,
    });
    committed++;
    totalEdges += res.edgesAdded;
    console.log(`  COMMIT #${row.id} ${row.original_name} -> ${res.committedRef} (+${res.edgesAdded} edges)`);
  }

  console.log(`[approve-staged] done: committed=${committed}, edges_added=${totalEdges}`);
  closeDb();
}

main();
