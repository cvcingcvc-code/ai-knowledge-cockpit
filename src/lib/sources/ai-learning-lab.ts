import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { one, run } from "@/db";
import { addRelation, getNodeBySlug } from "@/lib/knowledge/service";
import { safeJsonParse } from "@/lib/safe-json";
import { emitEvent, finishRun, startRun } from "@/lib/telemetry/emit";
import { cleanText } from "@/lib/pipeline/clean";

export interface KnowledgeMapLesson {
  id: string;
  title: string;
  title_en?: string;
  level?: string;
  prereq?: string[];
  status?: string;
  goals?: string[];
  verify?: string;
}

export interface KnowledgeMapModule {
  id: string;
  title: string;
  title_en?: string;
  order?: number;
  prereq?: string[];
  lessons?: KnowledgeMapLesson[];
}

export interface KnowledgeMapFile {
  version?: string;
  updated?: string;
  modules: KnowledgeMapModule[];
}

export interface ExperimentRecord {
  id: string;
  title: string;
  title_en?: string;
  knowledge_point?: string;
  status: string;
  device?: string;
  runtime_seconds?: number;
  key_findings?: string[];
}

export interface ExperimentRegistryFile {
  version?: string;
  updated?: string;
  experiments: ExperimentRecord[];
}

export interface AiLearningLabMeta {
  configured: boolean;
  path: string | null;
  gitCommit: string | null;
  modulesTotal: number;
  lessonsTotal: number;
  lessons: Array<{
    id: string;
    title: string;
    moduleId: string;
    moduleTitle: string;
    level: string;
    status: string;
    prereq: string[];
  }>;
  experiments: ExperimentRecord[];
}

export function getAiLearningLabDir(): string | null {
  const fromEnv = process.env.AI_LEARNING_LAB_DIR?.trim();
  if (fromEnv && fs.existsSync(fromEnv)) return fromEnv;
  const fromSetting = one<{ value: string }>(
    `SELECT value FROM settings WHERE key = 'ai_learning_lab_dir'`
  )?.value?.trim();
  if (fromSetting && fs.existsSync(fromSetting)) return fromSetting;
  return null;
}

function readGitShortSha(dir: string): string | null {
  try {
    return execFileSync("git", ["rev-parse", "--short", "HEAD"], {
      cwd: dir,
      stdio: ["ignore", "pipe", "ignore"],
      timeout: 3000,
    })
      .toString("utf8")
      .trim();
  } catch {
    return null;
  }
}

function sha256Str(text: string): string {
  return crypto.createHash("sha256").update(text, "utf8").digest("hex");
}

function parseLevel(lvl?: string): number {
  if (!lvl) return 1;
  const m = lvl.match(/(\d+)/);
  if (!m) return 1;
  const n = Number(m[1]);
  if (n <= 1) return 1;
  if (n === 2) return 2;
  return 3;
}

function mapStatus(st?: string): string {
  switch (st) {
    case "PUBLISHED":
    case "VERIFIED":
      return "learned";
    case "DRAFTED":
    case "RESEARCHING":
    case "UNTESTED":
      return "learning";
    default:
      return "todo";
  }
}

function mapConfidence(st?: string): "verified" | "unverified" {
  return st === "PUBLISHED" || st === "VERIFIED" ? "verified" : "unverified";
}

export function getAiLearningLabMeta(): AiLearningLabMeta {
  const dir = getAiLearningLabDir();
  if (!dir) {
    return {
      configured: false,
      path: null,
      gitCommit: null,
      modulesTotal: 0,
      lessonsTotal: 0,
      lessons: [],
      experiments: [],
    };
  }

  const mapPath = path.join(dir, "knowledge-graph", "KNOWLEDGE_MAP.json");
  const expPath = path.join(dir, "EXPERIMENT_REGISTRY.json");
  const lessons: AiLearningLabMeta["lessons"] = [];
  let modulesTotal = 0;

  if (fs.existsSync(mapPath)) {
    try {
      const km = JSON.parse(fs.readFileSync(mapPath, "utf8")) as KnowledgeMapFile;
      modulesTotal = km.modules?.length ?? 0;
      for (const mod of km.modules ?? []) {
        for (const l of mod.lessons ?? []) {
          lessons.push({
            id: l.id,
            title: l.title,
            moduleId: mod.id,
            moduleTitle: mod.title,
            level: l.level ?? "L0",
            status: l.status ?? "NOT_STARTED",
            prereq: l.prereq ?? [],
          });
        }
      }
    } catch {
      /* ignore */
    }
  }

  let experiments: ExperimentRecord[] = [];
  if (fs.existsSync(expPath)) {
    try {
      const er = JSON.parse(fs.readFileSync(expPath, "utf8")) as ExperimentRegistryFile;
      experiments = er.experiments ?? [];
    } catch {
      /* ignore */
    }
  }

  return {
    configured: true,
    path: dir,
    gitCommit: readGitShortSha(dir),
    modulesTotal,
    lessonsTotal: lessons.length,
    lessons,
    experiments,
  };
}

export interface SyncOutcome {
  ok: boolean;
  runId: number | null;
  sourcePath: string | null;
  gitCommit: string | null;
  nodesAdded: number;
  nodesUpdated: number;
  nodesDropped: number;
  relationsAdded: number;
  textbooksSynced: number;
  errors: number;
  durationMs: number;
  message: string;
}

/**
 * Strictly READ-ONLY sync from AI-Learning-Lab- into ai-knowledge-cockpit SQLite.
 * Emits real telemetry events for every lesson/textbook processed.
 */
export function syncAiLearningLab(overrideDir?: string): SyncOutcome {
  const t0 = Date.now();
  const dir = overrideDir?.trim() || getAiLearningLabDir();
  if (!dir || !fs.existsSync(dir)) {
    return {
      ok: false,
      runId: null,
      sourcePath: dir ?? null,
      gitCommit: null,
      nodesAdded: 0,
      nodesUpdated: 0,
      nodesDropped: 0,
      relationsAdded: 0,
      textbooksSynced: 0,
      errors: 1,
      durationMs: Date.now() - t0,
      message: "未配置教程仓库路径（AI_LEARNING_LAB_DIR）或目录不存在",
    };
  }

  const runId = startRun("source_sync", "manual");
  const sourceName = "AI-Learning-Lab-";
  const gitCommit = readGitShortSha(dir) ?? "local";

  let nodesAdded = 0;
  let nodesUpdated = 0;
  let nodesDropped = 0;
  let relationsAdded = 0;
  let textbooksSynced = 0;
  let errors = 0;

  try {
    // Load previous sync hash map from settings
    const prevHashesRow = one<{ value: string }>(
      `SELECT value FROM settings WHERE key = 'ai_learning_lab_sync_hashes'`
    );
    const prevHashes: Record<string, string> = safeJsonParse<Record<string, string>>(
      prevHashesRow?.value,
      {}
    );
    const nextHashes: Record<string, string> = { ...prevHashes };

    // 1. Load EXPERIMENT_REGISTRY.json
    const expByKp = new Map<string, ExperimentRecord[]>();
    const expPath = path.join(dir, "EXPERIMENT_REGISTRY.json");
    if (fs.existsSync(expPath)) {
      try {
        const raw = fs.readFileSync(expPath, "utf8");
        const reg = JSON.parse(raw) as ExperimentRegistryFile;
        for (const e of reg.experiments ?? []) {
          if (e.knowledge_point) {
            const arr = expByKp.get(e.knowledge_point) ?? [];
            arr.push(e);
            expByKp.set(e.knowledge_point, arr);
          }
        }
        emitEvent(runId, {
          stage: "INGEST",
          status: "start",
          itemRef: "registry:experiments",
          source: sourceName,
          bytesIn: Buffer.byteLength(raw, "utf8"),
          message: `ingest EXPERIMENT_REGISTRY.json (${reg.experiments?.length ?? 0} experiments)`,
        });
      } catch (err) {
        errors++;
        emitEvent(runId, {
          stage: "ERROR",
          status: "error",
          itemRef: "registry:experiments",
          source: sourceName,
          message: `ERROR parsing EXPERIMENT_REGISTRY.json: ${err instanceof Error ? err.message : String(err)}`,
        });
      }
    }

    // 2. Index textbooks/*.md by lesson id prefix (e.g. K01-03-gradient-descent.md)
    const textbookByLesson = new Map<string, { file: string; raw: string }>();
    const tbDir = path.join(dir, "textbooks");
    if (fs.existsSync(tbDir)) {
      for (const name of fs.readdirSync(tbDir)) {
        if (!name.endsWith(".md")) continue;
        const m = name.match(/^(K\d+-\d+)/i);
        if (m) {
          const full = path.join(tbDir, name);
          textbookByLesson.set(m[1].toUpperCase(), {
            file: name,
            raw: fs.readFileSync(full, "utf8"),
          });
        }
      }
    }

    // 3. Load KNOWLEDGE_MAP.json
    const mapPath = path.join(dir, "knowledge-graph", "KNOWLEDGE_MAP.json");
    if (!fs.existsSync(mapPath)) {
      throw new Error(`找不到 ${mapPath}`);
    }
    const kmRaw = fs.readFileSync(mapPath, "utf8");
    const km = JSON.parse(kmRaw) as KnowledgeMapFile;

    const lessonIdToNodeId = new Map<string, number>();
    const pendingPrereqs: Array<{ lessonId: string; prereqId: string }> = [];

    for (const mod of km.modules ?? []) {
      const domainKey = mod.id.toLowerCase();
      for (const lesson of mod.lessons ?? []) {
        const itemRef = `lesson:${lesson.id}`;
        const tb = textbookByLesson.get(lesson.id.toUpperCase());
        const exps = expByKp.get(lesson.id) ?? [];

        const fingerprintPayload = JSON.stringify({
          lesson,
          exps,
          tbHash: tb ? sha256Str(tb.raw) : null,
        });
        const contentHash = sha256Str(fingerprintPayload);
        const bytesIn = Buffer.byteLength(tb ? tb.raw : JSON.stringify(lesson), "utf8");

        emitEvent(runId, {
          stage: "INGEST",
          status: "start",
          itemRef,
          source: sourceName,
          bytesIn,
          message: `ingest ${lesson.id} ${lesson.title}`,
        });

        const existingNode = getNodeBySlug(lesson.id);
        if (existingNode && prevHashes[lesson.id] === contentHash) {
          nodesDropped++;
          lessonIdToNodeId.set(lesson.id, existingNode.id);
          emitEvent(runId, {
            stage: "DEDUP",
            status: "dropped",
            itemRef,
            source: sourceName,
            bytesIn,
            bytesOut: 0,
            message: `DROPPED unchanged ${lesson.id}`,
          });
          for (const pre of lesson.prereq ?? []) {
            pendingPrereqs.push({ lessonId: lesson.id, prereqId: pre });
          }
          continue;
        }

        emitEvent(runId, {
          stage: "DEDUP",
          status: "kept",
          itemRef,
          source: sourceName,
          bytesIn,
          message: `KEPT ${lesson.id} (${existingNode ? "updated" : "new"})`,
        });

        // Clean textbook content if present
        let principleText = (lesson.goals ?? []).map((g) => `- ${g}`).join("\n");
        if (tb) {
          const cleaned = cleanText(tb.raw);
          principleText = cleaned.cleaned.slice(0, 12000);
          textbooksSynced++;
          emitEvent(runId, {
            stage: "CLEAN",
            status: "ok",
            itemRef,
            source: sourceName,
            bytesIn: cleaned.bytesIn,
            bytesOut: cleaned.bytesOut,
            message: `clean ${tb.file} ${cleaned.bytesIn}B -> ${cleaned.bytesOut}B (-${cleaned.savedPct}%)`,
          });
        }

        const expText = exps
          .map(
            (e) =>
              `[${e.id} · ${e.status}] ${e.title}: ${(e.key_findings ?? []).join("；")}`
          )
          .join("\n");

        const confidence = mapConfidence(lesson.status);
        const status = mapStatus(lesson.status);
        const level = parseLevel(lesson.level);
        const sourceRef = `${sourceName}:${lesson.id}@${gitCommit}`;
        const oneLiner = lesson.verify || lesson.goals?.[0] || `${mod.title} · ${lesson.title}`;
        const verifiedNote =
          confidence === "verified"
            ? `来源 ${sourceRef}（status=${lesson.status}${exps.length ? `，含 ${exps.length} 个实验` : ""}）`
            : `来源 ${sourceRef}（status=${lesson.status ?? "NOT_STARTED"}，待实测验收）`;

        let nodeId: number;
        if (existingNode) {
          run(
            `UPDATE knowledge_nodes
             SET title=?, domain=?, level=?, one_liner=?, principle=?, experiment=?, status=?, confidence=?, verified_note=?, source_ref=?, updated_at=datetime('now')
             WHERE id=?`,
            [
              `${lesson.id} ${lesson.title}`,
              domainKey,
              level,
              oneLiner,
              principleText,
              expText,
              status,
              confidence,
              verifiedNote,
              sourceRef,
              existingNode.id,
            ]
          );
          nodeId = existingNode.id;
          nodesUpdated++;
        } else {
          const ins = run(
            `INSERT INTO knowledge_nodes
              (slug, title, domain, level, one_liner, analogy, principle, use_cases, experiment, pitfalls, references_json, status, confidence, verified_note, source_ref)
             VALUES (?, ?, ?, ?, ?, '', ?, '', ?, '', '[]', ?, ?, ?, ?)`,
            [
              lesson.id,
              `${lesson.id} ${lesson.title}`,
              domainKey,
              level,
              oneLiner,
              principleText,
              expText,
              status,
              confidence,
              verifiedNote,
              sourceRef,
            ]
          );
          nodeId = Number(ins.lastInsertRowid);
          nodesAdded++;
        }

        lessonIdToNodeId.set(lesson.id, nodeId);
        nextHashes[lesson.id] = contentHash;

        emitEvent(runId, {
          stage: "COMMIT",
          status: "ok",
          itemRef,
          source: sourceName,
          message: `COMMIT ${lesson.id} ${lesson.title} · ${lesson.status ?? "NOT_STARTED"}${exps.length ? ` · ${exps[0].id}` : ""}`,
          data: {
            nodeId,
            slug: lesson.id,
            module: mod.id,
            status: lesson.status ?? "NOT_STARTED",
            confidence,
          },
        });

        for (const pre of lesson.prereq ?? []) {
          pendingPrereqs.push({ lessonId: lesson.id, prereqId: pre });
        }
      }
    }

    // 4. Upsert prerequisite relations
    for (const pair of pendingPrereqs) {
      const fromId = lessonIdToNodeId.get(pair.prereqId) ?? getNodeBySlug(pair.prereqId)?.id;
      const toId = lessonIdToNodeId.get(pair.lessonId) ?? getNodeBySlug(pair.lessonId)?.id;
      if (fromId && toId && fromId !== toId) {
        const res = addRelation(fromId, toId, "prerequisite");
        if (res.ok && (res.changes ?? 0) > 0) {
          relationsAdded++;
        }
      }
    }

    // Persist hash snapshot
    run(
      `INSERT INTO settings (key, value) VALUES ('ai_learning_lab_sync_hashes', ?)
       ON CONFLICT(key) DO UPDATE SET value = excluded.value`,
      [JSON.stringify(nextHashes)]
    );

    const finalStatus = errors > 0 ? "partial" : "succeeded";
    finishRun(runId, finalStatus);

    return {
      ok: true,
      runId,
      sourcePath: dir,
      gitCommit,
      nodesAdded,
      nodesUpdated,
      nodesDropped,
      relationsAdded,
      textbooksSynced,
      errors,
      durationMs: Date.now() - t0,
      message: `同步完成：新增 ${nodesAdded}、更新 ${nodesUpdated}、未变化拦截 ${nodesDropped}、新增关系 ${relationsAdded}`,
    };
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    emitEvent(runId, {
      stage: "ERROR",
      status: "error",
      source: sourceName,
      message: `ERROR ${msg}`,
    });
    finishRun(runId, "failed");
    return {
      ok: false,
      runId,
      sourcePath: dir,
      gitCommit,
      nodesAdded,
      nodesUpdated,
      nodesDropped,
      relationsAdded,
      textbooksSynced,
      errors: errors + 1,
      durationMs: Date.now() - t0,
      message: msg,
    };
  }
}
