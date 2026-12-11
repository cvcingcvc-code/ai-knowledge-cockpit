import { all, one, run } from "@/db";
import { KINDS, INSPIRATION_STATUS, kindLabel } from "./constants";

export { KINDS, INSPIRATION_STATUS, kindLabel };

export interface Inspiration {
  id: number;
  raw_text: string;
  kind: string;
  link_url: string | null;
  attachment_path: string | null;
  tags: string;
  ai_analysis_json: string | null;
  ai_analysis_at: string | null;
  status: string;
  created_at: string;
  updated_at: string;
}

export function listInspirations(params: { status?: string; q?: string; kind?: string } = {}) {
  const where: string[] = [];
  const args: unknown[] = [];
  if (params.status && params.status !== "all") {
    where.push("status = ?");
    args.push(params.status);
  }
  if (params.kind && params.kind !== "all") {
    where.push("kind = ?");
    args.push(params.kind);
  }
  if (params.q && params.q.trim()) {
    where.push("(raw_text LIKE ? OR tags LIKE ?)");
    const like = `%${params.q.trim()}%`;
    args.push(like, like);
  }
  return all<Inspiration>(
    `SELECT * FROM inspirations ${where.length ? "WHERE " + where.join(" AND ") : ""}
     ORDER BY CASE status WHEN 'inbox' THEN 0 WHEN 'analyzing' THEN 1 ELSE 2 END, id DESC`,
    args
  );
}

export function getInspiration(id: number) {
  return one<Inspiration>("SELECT * FROM inspirations WHERE id = ?", [id]);
}

export function createInspiration(input: {
  raw_text: string;
  kind?: string;
  link_url?: string;
  attachment_path?: string;
  tags?: string;
}) {
  const text = input.raw_text?.trim() ?? "";
  if (!text) throw new Error("灵感内容不能为空");
  const info = run(
    "INSERT INTO inspirations (raw_text,kind,link_url,attachment_path,tags) VALUES (?,?,?,?,?)",
    [text, input.kind ?? "thought", input.link_url ?? null, input.attachment_path ?? null, input.tags ?? ""]
  );
  return Number(info.lastInsertRowid);
}

/** AI analysis is stored beside the raw text, never replacing it. */
export function setAiAnalysis(id: number, analysis: unknown, status = "inbox") {
  const info = run(
    "UPDATE inspirations SET ai_analysis_json = ?, ai_analysis_at = datetime('now'), status = ?, updated_at = datetime('now') WHERE id = ?",
    [JSON.stringify(analysis), status, id]
  );
  return info.changes;
}

export function updateInspiration(id: number, patch: Partial<Pick<Inspiration, "status" | "tags" | "kind" | "link_url">>) {
  const fields: string[] = [];
  const args: unknown[] = [];
  // Allowlist, not Object.entries(patch): the column name is interpolated into
  // SQL, so a key coming from caller input would be an injection vector.
  for (const k of ["status", "tags", "kind", "link_url"] as const) {
    if (k in patch) {
      fields.push(`${k} = ?`);
      args.push(patch[k] as never);
    }
  }
  if (!fields.length) return 0;
  fields.push("updated_at = datetime('now')");
  args.push(id);
  return run(`UPDATE inspirations SET ${fields.join(", ")} WHERE id = ?`, args).changes;
}

export function deleteInspiration(id: number) {
  return run("DELETE FROM inspirations WHERE id = ?", [id]).changes;
}

export function inspirationStats() {
  const inbox = one<{ c: number }>("SELECT COUNT(*) AS c FROM inspirations WHERE status='inbox'");
  const total = one<{ c: number }>("SELECT COUNT(*) AS c FROM inspirations");
  return { inbox: inbox?.c ?? 0, total: total?.c ?? 0 };
}
