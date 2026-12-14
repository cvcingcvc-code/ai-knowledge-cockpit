import { all, one, run } from "@/db";
import { emitEvent, finishRun, startRun } from "@/lib/telemetry/emit";
import { TOPIC_STATUS, SCORE_DIMENSIONS, computeTopicScore } from "./constants";

export { TOPIC_STATUS, SCORE_DIMENSIONS, computeTopicScore };

export interface Topic {
  id: number;
  title: string;
  angle: string;
  thesis: string;
  audience: string;
  score_timeliness: number;
  score_usefulness: number;
  score_depth: number;
  score_accessibility: number;
  score_discussion: number;
  score_originality: number;
  score_duplication: number;
  score_verification: number;
  score_note: string;
  counter_arguments: string;
  research_notes: string;
  fact_check: string;
  status: string;
  created_at: string;
  updated_at: string;
}

/**
 * Composite score. Only a creative reference — never a promise of reach.
 * Duplication / verification difficulty are inverted (higher = worse).
 */
export function topicScore(t: Topic) {
  const value = computeTopicScore(t as unknown as Record<string, unknown>);
  return {
    value,
    positive:
      t.score_timeliness + t.score_usefulness + t.score_depth + t.score_accessibility +
      t.score_discussion + t.score_originality,
    negative: t.score_duplication + t.score_verification,
    hasNote: t.score_note.trim().length > 0,
  };
}

export function listTopics(params: { status?: string; q?: string } = {}) {
  const where: string[] = [];
  const args: unknown[] = [];
  if (params.status && params.status !== "all") {
    where.push("status = ?");
    args.push(params.status);
  }
  if (params.q?.trim()) {
    where.push("(title LIKE ? OR thesis LIKE ? OR angle LIKE ?)");
    const like = `%${params.q.trim()}%`;
    args.push(like, like, like);
  }
  return all<Topic>(
    `SELECT * FROM topics ${where.length ? "WHERE " + where.join(" AND ") : ""} ORDER BY id DESC`,
    args
  );
}

export function getTopic(id: number) {
  return one<Topic>("SELECT * FROM topics WHERE id = ?", [id]);
}

export function createTopic(input: Partial<Topic> & { title: string }) {
  const info = run(
    `INSERT INTO topics (title,angle,thesis,audience,score_note,counter_arguments,research_notes,fact_check,status)
     VALUES (?,?,?,?,?,?,?,?,?)`,
    [
      input.title.trim(),
      input.angle ?? "",
      input.thesis ?? "",
      input.audience ?? "",
      input.score_note ?? "",
      input.counter_arguments ?? "",
      input.research_notes ?? "",
      input.fact_check ?? "",
      input.status ?? "researching",
    ]
  );
  const id = Number(info.lastInsertRowid);
  try {
    const runId = startRun("topic", "api");
    emitEvent(runId, {
      stage: "TOPIC",
      status: "ok",
      itemRef: `topic:${id}`,
      source: "topics",
      message: `topic #${id} created (${input.title.trim().slice(0, 40)})`,
    });
    finishRun(runId, "succeeded");
  } catch {
    /* telemetry best-effort */
  }
  return id;
}

const TOPIC_FIELDS = [
  "title", "angle", "thesis", "audience",
  "score_timeliness", "score_usefulness", "score_depth", "score_accessibility",
  "score_discussion", "score_originality", "score_duplication", "score_verification",
  "score_note", "counter_arguments", "research_notes", "fact_check", "status",
] as const;

export function updateTopic(id: number, patch: Record<string, unknown>) {
  const fields: string[] = [];
  const args: unknown[] = [];
  for (const key of TOPIC_FIELDS) {
    if (key in patch) {
      fields.push(`${key} = ?`);
      const v = patch[key];
      args.push(typeof v === "number" ? Math.max(0, Math.min(5, v)) : (v as never));
    }
  }
  if (!fields.length) return 0;
  fields.push("updated_at = datetime('now')");
  args.push(id);
  return run(`UPDATE topics SET ${fields.join(", ")} WHERE id = ?`, args).changes;
}

export function deleteTopic(id: number) {
  return run("DELETE FROM topics WHERE id = ?", [id]).changes;
}

export function linkKnowledge(topicId: number, nodeId: number) {
  return run("INSERT OR IGNORE INTO topic_knowledge (topic_id,node_id) VALUES (?,?)", [topicId, nodeId]).changes;
}

export function unlinkKnowledge(topicId: number, nodeId: number) {
  return run("DELETE FROM topic_knowledge WHERE topic_id=? AND node_id=?", [topicId, nodeId]).changes;
}

export function topicKnowledge(topicId: number) {
  return all<{ id: number; title: string; slug: string; one_liner: string; status: string }>(
    `SELECT k.id,k.title,k.slug,k.one_liner,k.status
     FROM topic_knowledge tk JOIN knowledge_nodes k ON k.id = tk.node_id
     WHERE tk.topic_id = ? ORDER BY k.title`,
    [topicId]
  );
}

export function linkInspiration(topicId: number, inspirationId: number) {
  return run("INSERT OR IGNORE INTO topic_inspirations (topic_id,inspiration_id) VALUES (?,?)", [topicId, inspirationId]).changes;
}

export function topicInspirations(topicId: number) {
  return all<{ id: number; raw_text: string; kind: string; created_at: string }>(
    `SELECT i.id,i.raw_text,i.kind,i.created_at
     FROM topic_inspirations ti JOIN inspirations i ON i.id = ti.inspiration_id
     WHERE ti.topic_id = ? ORDER BY i.id DESC`,
    [topicId]
  );
}

/** Create a topic directly from an inspiration, preserving the original text. */
export function topicFromInspiration(inspirationId: number, title: string) {
  const insp = one<{ raw_text: string }>("SELECT raw_text FROM inspirations WHERE id = ?", [inspirationId]);
  if (!insp) throw new Error("灵感不存在");
  const id = createTopic({
    title: title || insp.raw_text.slice(0, 40),
    angle: insp.raw_text.slice(0, 500),
    status: "researching",
  });
  linkInspiration(id, inspirationId);
  run("UPDATE inspirations SET status='converted', updated_at=datetime('now') WHERE id=?", [inspirationId]);
  return id;
}
