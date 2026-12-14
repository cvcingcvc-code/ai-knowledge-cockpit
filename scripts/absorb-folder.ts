/**
 * Absorb a local folder of Markdown notes into the cockpit knowledge pipeline.
 *
 *   npx tsx scripts/absorb-folder.ts --dir <folder> --name <kb-name> [--uri <source-uri>] [--no-stage]
 *
 * Every doc goes through the same deterministic diff (NEW_INSIGHT / OVERLAP / BLOCKED),
 * the PII gate and the human-in-the-loop review queue as uploads do. Nothing is
 * committed to knowledge_nodes until it is approved in /review.
 */
import fs from "node:fs";
import path from "node:path";
import { absorbExternalDocs } from "../src/lib/absorber/kb-absorber";
import { closeDb } from "../src/db/index";

function arg(name: string): string | undefined {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 ? process.argv[i + 1] : undefined;
}

function walk(dir: string, root: string, out: Array<{ path: string; content: string }>) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      walk(full, root, out);
    } else if (/\.(md|markdown|txt)$/i.test(entry.name)) {
      const stat = fs.statSync(full);
      if (stat.size > 400_000) continue; // skip oversized dumps
      const rel = path.relative(root, full).replace(/\\/g, "/");
      out.push({ path: rel, content: fs.readFileSync(full, "utf8") });
    }
  }
}

function main() {
  const dir = arg("dir");
  const name = arg("name");
  if (!dir || !name) {
    console.error("usage: tsx scripts/absorb-folder.ts --dir <folder> --name <kb-name> [--uri <uri>] [--no-stage]");
    process.exit(2);
  }
  const abs = path.resolve(dir);
  if (!fs.existsSync(abs) || !fs.statSync(abs).isDirectory()) {
    console.error(`directory not found: ${abs}`);
    process.exit(2);
  }

  const docs: Array<{ path: string; content: string }> = [];
  walk(abs, abs, docs);
  docs.sort((a, b) => a.path.localeCompare(b.path));
  console.log(`[absorb-folder] ${docs.length} docs from ${abs}`);

  const res = absorbExternalDocs({
    sourceType: "local_archive",
    sourceUri: arg("uri") ?? `file://${abs.replace(/\\/g, "/")}`,
    name,
    docs,
    stageNewInsights: !process.argv.includes("--no-stage"),
  });

  console.log(
    `[absorb-folder] run #${res.runId} · kb #${res.kbId} · new ${res.report.newInsightsCount} · overlap ${res.report.overlapCount} · blocked ${res.report.blockedCount} · staged ${res.stagedCount}`
  );
  for (const d of res.report.docs) {
    console.log(`  ${d.classification.padEnd(11)} ${d.path}${d.overlapWith ? `  ≈ ${d.overlapWith.title}` : ""}`);
  }
  closeDb();
}

main();
