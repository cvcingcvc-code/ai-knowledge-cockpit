import { all, one, run } from "@/db";
import { emitEvent, finishRun, startRun } from "@/lib/telemetry/emit";
import { wordCount } from "@/lib/utils";
import { PLATFORMS, STAGES, platformLabel, stageLabel } from "./constants";

export { PLATFORMS, STAGES, platformLabel, stageLabel };

export interface Content {
  id: number;
  topic_id: number | null;
  title: string;
  platform: string;
  stage: string;
  hook: string;
  body: string;
  meta_json: string;
  word_count: number;
  fact_checked: number;
  created_at: string;
  updated_at: string;
}

export function listContents(params: { stage?: string; platform?: string; topicId?: number } = {}) {
  const where: string[] = [];
  const args: unknown[] = [];
  if (params.stage && params.stage !== "all") {
    where.push("c.stage = ?");
    args.push(params.stage);
  }
  if (params.platform && params.platform !== "all") {
    where.push("c.platform = ?");
    args.push(params.platform);
  }
  if (params.topicId) {
    where.push("c.topic_id = ?");
    args.push(params.topicId);
  }
  return all<Content & { topic_title: string | null }>(
    `SELECT c.*, t.title AS topic_title FROM contents c
     LEFT JOIN topics t ON t.id = c.topic_id
     ${where.length ? "WHERE " + where.join(" AND ") : ""}
     ORDER BY c.updated_at DESC, c.id DESC`,
    args
  );
}

export function getContent(id: number) {
  return one<Content>("SELECT * FROM contents WHERE id = ?", [id]);
}

export function createContent(input: {
  topic_id?: number | null;
  title?: string;
  platform?: string;
  stage?: string;
  hook?: string;
  body?: string;
}) {
  const body = input.body ?? "";
  const info = run(
    `INSERT INTO contents (topic_id,title,platform,stage,hook,body,word_count)
     VALUES (?,?,?,?,?,?,?)`,
    [
      input.topic_id ?? null,
      input.title ?? "",
      input.platform ?? "x_post",
      input.stage ?? "draft",
      input.hook ?? "",
      body,
      wordCount(body),
    ]
  );
  const id = Number(info.lastInsertRowid);
  try {
    const runId = startRun("content", "api");
    emitEvent(runId, {
      stage: "CONTENT",
      status: "ok",
      itemRef: `content:${id}`,
      source: "studio",
      message: `content #${id} created (${input.stage ?? "draft"})`,
    });
    finishRun(runId, "succeeded");
  } catch {
    /* telemetry best-effort */
  }
  return id;
}

const CONTENT_FIELDS = ["topic_id", "title", "platform", "stage", "hook", "body", "meta_json", "fact_checked"] as const;

export function updateContent(id: number, patch: Record<string, unknown>) {
  const fields: string[] = [];
  const args: unknown[] = [];
  for (const key of CONTENT_FIELDS) {
    if (key in patch) {
      fields.push(`${key} = ?`);
      args.push(patch[key] as never);
    }
  }
  if (!fields.length) return 0;
  if ("body" in patch && typeof patch.body === "string") {
    fields.push("word_count = ?");
    args.push(wordCount(patch.body));
  }
  fields.push("updated_at = datetime('now')");
  args.push(id);
  return run(`UPDATE contents SET ${fields.join(", ")} WHERE id = ?`, args).changes;
}

export function deleteContent(id: number) {
  return run("DELETE FROM contents WHERE id = ?", [id]).changes;
}

export function contentMetadata(id: number) {
  const c = getContent(id);
  if (!c) return {};
  try {
    return JSON.parse(c.meta_json) as Record<string, unknown>;
  } catch {
    return {};
  }
}

export function setContentMetadata(id: number, meta: Record<string, unknown>) {
  return run("UPDATE contents SET meta_json = ?, updated_at = datetime('now') WHERE id = ?", [
    JSON.stringify(meta),
    id,
  ]).changes;
}

/** The built-in illustration style spec used by the image prompt generator. */
export const IMAGE_STYLE = {
  background: "浅色背景（#F7F8FA 或纯白）",
  text: "深灰 #2B3038 或深蓝 #1F2A44",
  accent: "低饱和蓝绿色 #43BFA4 / #7FD8C6",
  font: "清晰中文无衬线字体（思源黑体 / 苹方 / 微软雅黑）",
  icons: "简洁扁平线性图标，2px 描边，不填充复杂渐变",
  spacing: "充足留白，四周安全边距 ≥ 8%，信息密度不超过 5 个要点",
  avoid: "禁止霓虹渐变、3D 立体、AI 味浓重的光晕与抽象粒子",
};
