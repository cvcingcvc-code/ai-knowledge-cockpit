import { all, one, run } from "@/db";
import { ingestUploadedFile } from "@/lib/pipeline/runner";
import { safeJsonParse } from "@/lib/safe-json";
import { emitEvent, finishRun, startRun } from "@/lib/telemetry/emit";
import {
  analyzeExternalKbDocs,
  parseGithubRepoUrl,
  type ExistingKnowledgeRef,
  type ExternalDocInput,
  type KbAbsorptionReport,
} from "./kb-diff";

export interface AbsorbedKbRow {
  id: number;
  run_id: number | null;
  source_type: string;
  source_uri: string;
  name: string;
  total_docs: number;
  new_insights_count: number;
  overlap_count: number;
  blocked_count: number;
  diff_summary_json: string;
  status: string;
  created_at: string;
}

export function listAbsorbedKbs(limit = 30): AbsorbedKbRow[] {
  return all<AbsorbedKbRow>(`SELECT * FROM absorbed_kbs ORDER BY id DESC LIMIT ?`, [limit]);
}

export function getAbsorbedKbDetail(id: number) {
  const row = one<AbsorbedKbRow>(`SELECT * FROM absorbed_kbs WHERE id = ?`, [id]);
  if (!row) return null;
  return {
    kb: row,
    report: safeJsonParse<KbAbsorptionReport | null>(row.diff_summary_json, null),
  };
}

function loadExistingKnowledgeRefs(): ExistingKnowledgeRef[] {
  return all<ExistingKnowledgeRef>(
    `SELECT id, slug, title, domain, one_liner FROM knowledge_nodes ORDER BY id ASC LIMIT 800`
  );
}

/**
 * Absorbs an external batch of Markdown/text docs (from folder upload or GitHub repo),
 * runs deterministic diffing against existing knowledge_nodes, stages NEW_INSIGHT docs
 * for human-in-the-loop review, and streams real telemetry events.
 */
export function absorbExternalDocs(params: {
  sourceType: "github_repo" | "folder_upload" | "local_archive";
  sourceUri: string;
  name: string;
  docs: ExternalDocInput[];
  stageNewInsights?: boolean;
}) {
  if (params.docs.length === 0) {
    throw new Error("未找到可吸收的 Markdown / 文本知识文档");
  }

  const runId = startRun("kb_absorb", "manual");
  const sourceTag = `kb:${params.name}`;

  try {
    emitEvent(runId, {
      stage: "INGEST",
      status: "start",
      itemRef: sourceTag,
      source: sourceTag,
      message: `absorb external KB "${params.name}" (${params.docs.length} docs)`,
    });

    const existing = loadExistingKnowledgeRefs();
    const report = analyzeExternalKbDocs(params.name, params.docs, existing);

    let stagedCount = 0;
    for (const d of report.docs) {
      if (d.classification === "BLOCKED") {
        emitEvent(runId, {
          stage: "PII_GATE",
          status: "blocked",
          itemRef: d.path,
          source: sourceTag,
          message: `BLOCKED external doc ${d.path} (high-risk PII)`,
        });
        continue;
      }

      emitEvent(runId, {
        stage: "CLEAN",
        status: "ok",
        itemRef: d.path,
        source: sourceTag,
        bytesIn: d.bytesIn,
        bytesOut: d.bytesOut,
        message: `absorb ${d.path} (${d.classification}, -${d.savedPct}%)`,
      });

      if (d.classification === "OVERLAP") {
        emitEvent(runId, {
          stage: "DEDUP",
          status: "dropped",
          itemRef: d.path,
          source: sourceTag,
          message: `OVERLAP ${d.title} ≈ ${d.overlapWith?.title ?? "existing"} (${d.overlapWith?.similarity ?? 0})`,
        });
      } else {
        emitEvent(runId, {
          stage: "DEDUP",
          status: "kept",
          itemRef: d.path,
          source: sourceTag,
          message: `NEW_INSIGHT ${d.title} (score ${d.score?.total ?? 0})`,
        });

        if (params.stageNewInsights !== false) {
          const origDoc = params.docs.find((x) => x.path === d.path);
          if (origDoc) {
            const safeName = d.path.replace(/[\\/]+/g, "__");
            const res = ingestUploadedFile({
              filename: safeName.endsWith(".md") ? safeName : `${safeName}.md`,
              buffer: Buffer.from(origDoc.content, "utf8"),
              origin: "url",
              source: sourceTag,
              existingRunId: runId,
            });
            if (res.state === "staged") stagedCount++;
          }
        }
      }
    }

    // Store compact diff summary (omit huge raw markdown strings in DB summary)
    const compactReport = {
      ...report,
      docs: report.docs.map((d) => ({
        path: d.path,
        title: d.title,
        classification: d.classification,
        bytesIn: d.bytesIn,
        bytesOut: d.bytesOut,
        savedPct: d.savedPct,
        overlapWith: d.overlapWith,
        relatedNodes: d.relatedNodes,
        score: d.score ? { total: d.score.total } : undefined,
      })),
    };

    const ins = run(
      `INSERT INTO absorbed_kbs
        (run_id, source_type, source_uri, name, total_docs, new_insights_count, overlap_count, blocked_count, diff_summary_json, status)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'analyzed')`,
      [
        runId,
        params.sourceType,
        params.sourceUri,
        params.name,
        report.totalDocs,
        report.newInsightsCount,
        report.overlapCount,
        report.blockedCount,
        JSON.stringify(compactReport),
      ]
    );
    const kbId = Number(ins.lastInsertRowid);

    emitEvent(runId, {
      stage: "COMMIT",
      status: "ok",
      itemRef: `absorbed_kb:${kbId}`,
      source: sourceTag,
      message: `KB ABSORBED #${kbId} (${params.name}): +${report.newInsightsCount} new, ${report.overlapCount} overlap, ${stagedCount} staged`,
    });

    finishRun(runId, report.blockedCount > 0 ? "partial" : "succeeded");
    return {
      ok: true,
      runId,
      kbId,
      stagedCount,
      report: compactReport,
    };
  } catch (err) {
    emitEvent(runId, {
      stage: "ERROR",
      status: "error",
      source: sourceTag,
      message: `ERROR ${err instanceof Error ? err.message : String(err)}`,
    });
    finishRun(runId, "failed");
    throw err;
  }
}

/**
 * Safely fetches public Markdown knowledge documents from a GitHub repository
 * using strictly allowlisted GitHub API + raw.githubusercontent.com hosts.
 */
export async function absorbGithubKnowledgeRepo(repoUrl: string, maxFiles = 10) {
  const parsed = parseGithubRepoUrl(repoUrl);
  if (!parsed) {
    throw new Error("请输入合法的公开 GitHub 仓库链接（如 https://github.com/owner/repo）");
  }

  const headers: Record<string, string> = {
    "User-Agent": "AI-Knowledge-Cockpit/0.3",
    Accept: "application/vnd.github+json",
  };
  if (process.env.GITHUB_TOKEN) {
    headers.Authorization = `Bearer ${process.env.GITHUB_TOKEN}`;
  }

  // Try fetching file tree via GitHub API, fallback to README.md on main/master
  let candidatePaths: string[] = [];
  let defaultBranch = "main";

  try {
    const repoRes = await fetch(`https://api.github.com/repos/${parsed.owner}/${parsed.repo}`, {
      headers,
      signal: AbortSignal.timeout(10_000),
    });
    if (repoRes.ok) {
      const repoJson = (await repoRes.json()) as { default_branch?: string };
      if (repoJson.default_branch) defaultBranch = repoJson.default_branch;

      const treeRes = await fetch(
        `https://api.github.com/repos/${parsed.owner}/${parsed.repo}/git/trees/${encodeURIComponent(defaultBranch)}?recursive=1`,
        { headers, signal: AbortSignal.timeout(12_000) }
      );
      if (treeRes.ok) {
        const treeJson = (await treeRes.json()) as {
          tree?: Array<{ path: string; type: string; size?: number }>;
        };
        candidatePaths = (treeJson.tree ?? [])
          .filter(
            (n) =>
              n.type === "blob" &&
              /\.md$/i.test(n.path) &&
              !/node_modules|changelog|license|contributing/i.test(n.path) &&
              (n.size ?? 0) <= 250_000
          )
          .sort((a, b) => {
            const rank = (p: string) =>
              /^readme\.md$/i.test(p)
                ? 0
                : /skill\.md$/i.test(p)
                ? 1
                : /^(docs|textbooks|notes|knowledge|guides)\//i.test(p)
                ? 2
                : 3;
            return rank(a.path) - rank(b.path) || a.path.length - b.path.length;
          })
          .slice(0, Math.min(20, Math.max(1, maxFiles)))
          .map((n) => n.path);
      }
    }
  } catch {
    /* fallback below */
  }

  if (candidatePaths.length === 0) {
    candidatePaths = ["README.md"];
  }

  const docs: ExternalDocInput[] = [];
  for (const filePath of candidatePaths) {
    for (const branch of Array.from(new Set([defaultBranch, "main", "master"]))) {
      try {
        const rawUrl = `https://raw.githubusercontent.com/${parsed.owner}/${parsed.repo}/${branch}/${filePath}`;
        const r = await fetch(rawUrl, {
          headers: { "User-Agent": "AI-Knowledge-Cockpit/0.3" },
          signal: AbortSignal.timeout(10_000),
        });
        if (r.ok) {
          const text = await r.text();
          if (text.trim().length > 0) {
            docs.push({ path: filePath, content: text });
            break;
          }
        }
      } catch {
        /* try next branch */
      }
    }
  }

  if (docs.length === 0) {
    throw new Error("未能从该 GitHub 仓库读取到公开 Markdown 文档（可能是私有库或网络超时）");
  }

  return absorbExternalDocs({
    sourceType: "github_repo",
    sourceUri: parsed.canonicalUrl,
    name: `${parsed.owner}/${parsed.repo}`,
    docs,
    stageNewInsights: true,
  });
}
