/**
 * Runs the unit test suite with Node.js native V8 coverage enabled
 * and prints per-file function & block coverage for src/ modules.
 *
 * Usage: npm run test:coverage
 */
import fs from "node:fs";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

interface FileStat {
  fnTotal: number;
  fnHit: number;
  rangesTotal: number;
  rangesHit: number;
}

function main() {
  const root = process.cwd();
  const covDir = path.join(process.env.TEMP || path.join(root, ".caches"), "akc-v8-cov");
  fs.rmSync(covDir, { recursive: true, force: true });
  fs.mkdirSync(covDir, { recursive: true });

  const tsxBin = path.join(root, "node_modules", "tsx", "dist", "cli.mjs");
  const testRes = spawnSync(process.execPath, [tsxBin, "tests/run-tests.ts"], {
    cwd: root,
    env: { ...process.env, NODE_V8_COVERAGE: covDir },
    encoding: "utf8",
  });

  const lines = (testRes.stdout || "").split(/\r?\n/);
  const summaryIdx = lines.findIndex((l) => l.includes("=== summary ==="));
  if (summaryIdx !== -1) {
    console.log(lines.slice(summaryIdx).join("\n").trim());
  } else {
    console.log(testRes.stdout);
  }
  if (testRes.stderr) console.error(testRes.stderr);

  const byFile = new Map<string, FileStat>();
  const covFiles = fs.existsSync(covDir)
    ? fs.readdirSync(covDir).filter((f) => f.endsWith(".json"))
    : [];

  const srcPrefix = path.join(root, "src").toLowerCase();

  for (const f of covFiles) {
    const raw = JSON.parse(fs.readFileSync(path.join(covDir, f), "utf8"));
    for (const entry of raw.result ?? []) {
      if (!entry.url || !entry.url.startsWith("file:")) continue;
      let abs = "";
      try {
        abs = fileURLToPath(entry.url);
      } catch {
        continue;
      }
      if (!abs.toLowerCase().startsWith(srcPrefix)) continue;
      const rel = path.relative(root, abs).replace(/\\/g, "/");
      const cur = byFile.get(rel) ?? { fnTotal: 0, fnHit: 0, rangesTotal: 0, rangesHit: 0 };

      for (const fn of entry.functions ?? []) {
        // Skip empty/synthetic top-level wrapper with no ranges
        if (!fn.ranges || fn.ranges.length === 0) continue;
        cur.fnTotal++;
        if (fn.ranges.some((r: { count: number }) => r.count > 0)) {
          cur.fnHit++;
        }
        for (const r of fn.ranges as Array<{ count: number }>) {
          cur.rangesTotal++;
          if (r.count > 0) cur.rangesHit++;
        }
      }
      byFile.set(rel, cur);
    }
  }

  console.log("\n=== V8 Coverage Report (src/) ===");
  console.log(
    `${"File".padEnd(42)} ${"Functions".padStart(14)} ${"Blocks/Branches".padStart(18)}`
  );
  console.log("-".repeat(78));

  const sorted = Array.from(byFile.entries()).sort((a, b) => a[0].localeCompare(b[0]));
  let totFn = 0,
    hitFn = 0,
    totRg = 0,
    hitRg = 0;

  for (const [file, s] of sorted) {
    totFn += s.fnTotal;
    hitFn += s.fnHit;
    totRg += s.rangesTotal;
    hitRg += s.rangesHit;
    const fnPct = s.fnTotal ? ((s.fnHit / s.fnTotal) * 100).toFixed(1) : "100.0";
    const rgPct = s.rangesTotal ? ((s.rangesHit / s.rangesTotal) * 100).toFixed(1) : "100.0";
    console.log(
      `${file.padEnd(42)} ${`${s.fnHit}/${s.fnTotal} (${fnPct}%)`.padStart(14)} ${`${s.rangesHit}/${s.rangesTotal} (${rgPct}%)`.padStart(18)}`
    );
  }
  console.log("-".repeat(78));
  const totFnPct = totFn ? ((hitFn / totFn) * 100).toFixed(1) : "0.0";
  const totRgPct = totRg ? ((hitRg / totRg) * 100).toFixed(1) : "0.0";
  console.log(
    `${"TOTAL (executed src modules)".padEnd(42)} ${`${hitFn}/${totFn} (${totFnPct}%)`.padStart(14)} ${`${hitRg}/${totRg} (${totRgPct}%)`.padStart(18)}`
  );

  fs.rmSync(covDir, { recursive: true, force: true });
  process.exit(testRes.status ?? 0);
}

main();
