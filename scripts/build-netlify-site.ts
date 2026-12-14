/**
 * Builds a self-contained static Netlify deployment bundle in `netlify-dist/`
 * from real SQLite data (`data-dev/ai-creator-lab.db`) + `AI-Learning-Lab-`
 * metadata, reusing the exact React telemetry components & deterministic pipeline.
 */
import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";
import { spawnSync } from "node:child_process";
import { all } from "@/db";
import { getAiLearningLabMeta } from "@/lib/sources/ai-learning-lab";
import { listXPosts } from "@/lib/collectors/x-collector";
import { listAbsorbedKbs } from "@/lib/absorber/kb-absorber";
import { getGlobalStats, getRunWithEvents, listRuns } from "@/lib/telemetry/emit";

async function main() {
  const root = process.cwd();
  const outDir = path.join(root, "netlify-dist");
  fs.rmSync(outDir, { recursive: true, force: true });
  fs.mkdirSync(outDir, { recursive: true });

  // 1. Export real SQLite snapshot (zero fake numbers)
  const stats = getGlobalStats();
  const runRows = listRuns(20, 0);
  const runs = runRows
    .map((r) => getRunWithEvents(r.id))
    .filter((x): x is NonNullable<typeof x> => x !== null);
  const nodes = all(
    `SELECT id, slug, title, domain, level, one_liner, principle, experiment, status, confidence, source_ref
     FROM knowledge_nodes ORDER BY id ASC LIMIT 800`
  );
  const edges = all(
    `SELECT from_id, to_id, kind AS relation_type FROM knowledge_relations LIMIT 2000`
  );
  const labMeta = getAiLearningLabMeta();
  const xPosts = listXPosts({ limit: 30 });
  const absorbedKbs = listAbsorbedKbs(20);

  // Copy real 60fps video if present
  const videoSrc = path.join(
    process.env.AI_LAB_DATA_DIR || path.join(root, "data-dev"),
    "exports",
    "run-1.mp4"
  );
  let hasVideo = false;
  if (fs.existsSync(videoSrc)) {
    fs.copyFileSync(videoSrc, path.join(outDir, "run-1.mp4"));
    hasVideo = true;
  }

  const snapshot = {
    exportedAt: new Date().toISOString(),
    stats,
    runs,
    nodes,
    edges,
    labMeta,
    xPosts,
    absorbedKbs,
    hasVideo,
  };
  fs.writeFileSync(path.join(outDir, "snapshot.json"), JSON.stringify(snapshot), "utf8");
  console.log(
    `[build-netlify] snapshot.json exported: ${nodes.length} nodes, ${edges.length} edges, ${runs.length} runs, video=${hasVideo}`
  );

  // 2. Compile Tailwind CSS for web-deploy + telemetry components
  const twInput = path.join(outDir, "_tw_in.css");
  fs.writeFileSync(twInput, `@tailwind base;\n@tailwind components;\n@tailwind utilities;\n`, "utf8");
  const twBin = path.join(root, "node_modules", "tailwindcss", "lib", "cli.js");
  const twRes = spawnSync(
    process.execPath,
    [
      twBin,
      "-i",
      twInput,
      "-o",
      path.join(outDir, "styles.css"),
      "--content",
      "src/web-deploy/**/*.tsx,src/components/telemetry/**/*.tsx",
      "--minify",
    ],
    { cwd: root, stdio: "inherit" }
  );
  fs.rmSync(twInput, { force: true });
  if (twRes.status !== 0) {
    throw new Error(`Tailwind CLI failed with code ${twRes.status}`);
  }

  // 3. Bundle React 19 SPA with esbuild (reuse tsx's bundled esbuild, zero extra deps)
  const req = createRequire(import.meta.url);
  const esbuildPath = req.resolve("esbuild", {
    paths: [root, path.join(root, "node_modules", "tsx")],
  });
  const esbuild = req(esbuildPath) as {
    build: (opts: Record<string, unknown>) => Promise<unknown>;
  };
  await esbuild.build({
    entryPoints: [path.join(root, "src", "web-deploy", "main.tsx")],
    bundle: true,
    minify: true,
    sourcemap: false,
    format: "esm",
    target: ["es2020"],
    jsx: "automatic",
    outfile: path.join(outDir, "app.js"),
    define: {
      "process.env.NODE_ENV": '"production"',
    },
    alias: {
      "@": path.join(root, "src"),
    },
  });

  // 4. Emit index.html
  const html = `<!doctype html>
<html lang="zh-CN">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>AI Knowledge Cockpit · 真实数据知识驾驶舱</title>
  <link rel="stylesheet" href="/styles.css" />
</head>
<body class="bg-[#F3F2EE] text-[#16161D] antialiased">
  <div id="root"></div>
  <script type="module" src="/app.js"></script>
</body>
</html>`;
  fs.writeFileSync(path.join(outDir, "index.html"), html, "utf8");
  fs.writeFileSync(
    path.join(outDir, "netlify.toml"),
    `[build]\n  publish = "."\n\n[[headers]]\n  for = "/*"\n  [headers.values]\n    X-Frame-Options = "DENY"\n    X-Content-Type-Options = "nosniff"\n    Referrer-Policy = "strict-origin-when-cross-origin"\n    Permissions-Policy = "camera=(), microphone=(), geolocation=()"\n`,
    "utf8"
  );
  console.log(`[build-netlify] Static site built successfully at ${outDir}`);
}

main().catch((err) => {
  console.error("[build-netlify] FAILED:", err);
  process.exit(1);
});
