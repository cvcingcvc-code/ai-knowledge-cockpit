import { all, one, run } from "@/db";
import { slugify } from "@/lib/utils";
import { DOMAINS, STATUS_LABELS, CONFIDENCE_LABELS, domainLabel } from "./constants";

export { DOMAINS, STATUS_LABELS, CONFIDENCE_LABELS, domainLabel };

export interface KnowledgeNode {
  id: number;
  slug: string;
  title: string;
  domain: string;
  level: number;
  one_liner: string;
  analogy: string;
  principle: string;
  use_cases: string;
  experiment: string;
  pitfalls: string;
  references_json: string;
  status: string;
  confidence: string;
  verified_note: string;
  source_url: string | null;
  created_at: string;
  updated_at: string;
}

export const NODE_UPDATABLE = [
  "title", "domain", "level", "one_liner", "analogy", "principle", "use_cases",
  "experiment", "pitfalls", "status", "confidence", "verified_note", "source_url",
] as const;

export function listNodes(params: { domain?: string; status?: string; q?: string; limit?: number } = {}) {
  const where: string[] = [];
  const args: unknown[] = [];
  if (params.domain && params.domain !== "all") {
    where.push("domain = ?");
    args.push(params.domain);
  }
  if (params.status && params.status !== "all") {
    where.push("status = ?");
    args.push(params.status);
  }
  if (params.q && params.q.trim()) {
    where.push("(title LIKE ? OR one_liner LIKE ? OR principle LIKE ?)");
    const like = `%${params.q.trim()}%`;
    args.push(like, like, like);
  }
  args.push(params.limit ?? 500);
  return all<KnowledgeNode>(
    `SELECT * FROM knowledge_nodes
     ${where.length ? "WHERE " + where.join(" AND ") : ""}
     ORDER BY domain, level, title LIMIT ?`,
    args
  );
}

export function getNodeBySlug(slug: string) {
  return one<KnowledgeNode>("SELECT * FROM knowledge_nodes WHERE slug = ?", [slug]);
}

export function getNode(id: number) {
  return one<KnowledgeNode>("SELECT * FROM knowledge_nodes WHERE id = ?", [id]);
}

export function createNode(input: {
  title: string;
  domain?: string;
  level?: number;
  one_liner?: string;
  analogy?: string;
  principle?: string;
  use_cases?: string;
  experiment?: string;
  pitfalls?: string;
  status?: string;
  source_url?: string;
  references?: { title: string; url: string }[];
}) {
  let slug = slugify(input.title);
  const exists = one<{ c: number }>("SELECT COUNT(*) AS c FROM knowledge_nodes WHERE slug = ?", [slug]);
  if (exists && exists.c > 0) slug = `${slug}-${Date.now().toString(36).slice(-4)}`;

  const info = run(
    `INSERT INTO knowledge_nodes
      (slug,title,domain,level,one_liner,analogy,principle,use_cases,experiment,pitfalls,references_json,status,source_url)
     VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)`,
    [
      slug,
      input.title.trim(),
      input.domain ?? "general",
      input.level ?? 1,
      input.one_liner ?? "",
      input.analogy ?? "",
      input.principle ?? "",
      input.use_cases ?? "",
      input.experiment ?? "",
      input.pitfalls ?? "",
      JSON.stringify(input.references ?? []),
      input.status ?? "todo",
      input.source_url ?? null,
    ]
  );
  return Number(info.lastInsertRowid);
}

const UPDATABLE = [
  "title", "domain", "level", "one_liner", "analogy", "principle", "use_cases",
  "experiment", "pitfalls", "status", "confidence", "verified_note", "source_url",
] as const;

export function updateNode(id: number, patch: Record<string, unknown>) {
  const fields: string[] = [];
  const args: unknown[] = [];
  for (const key of UPDATABLE) {
    if (key in patch) {
      fields.push(`${key} = ?`);
      args.push(patch[key] as never);
    }
  }
  if ("references" in patch && Array.isArray(patch.references)) {
    fields.push("references_json = ?");
    args.push(JSON.stringify(patch.references));
  }
  if (fields.length === 0) return 0;
  fields.push("updated_at = datetime('now')");
  args.push(id);
  const info = run(`UPDATE knowledge_nodes SET ${fields.join(", ")} WHERE id = ?`, args);
  return info.changes;
}

export function deleteNode(id: number) {
  return run("DELETE FROM knowledge_nodes WHERE id = ?", [id]).changes;
}

export function listRelations() {
  return all<{ id: number; from_id: number; to_id: number; kind: string; note: string }>(
    "SELECT * FROM knowledge_relations ORDER BY id"
  );
}

export function relationsFor(nodeId: number) {
  return all(
    `SELECT r.*, a.title AS from_title, a.slug AS from_slug, b.title AS to_title, b.slug AS to_slug
     FROM knowledge_relations r
     JOIN knowledge_nodes a ON a.id = r.from_id
     JOIN knowledge_nodes b ON b.id = r.to_id
     WHERE r.from_id = ? OR r.to_id = ?
     ORDER BY r.id`,
    [nodeId, nodeId]
  );
}

export function addRelation(fromId: number, toId: number, kind = "related", note = "") {
  if (fromId === toId) return { ok: false, error: "不能关联自身" };
  const info = run(
    "INSERT OR IGNORE INTO knowledge_relations (from_id,to_id,kind,note) VALUES (?,?,?,?)",
    [fromId, toId, kind, note]
  );
  return { ok: true, changes: info.changes };
}

export function deleteRelation(id: number) {
  return run("DELETE FROM knowledge_relations WHERE id = ?", [id]).changes;
}

export function knowledgeStats() {
  const total = one<{ c: number }>("SELECT COUNT(*) AS c FROM knowledge_nodes");
  const learned = one<{ c: number }>("SELECT COUNT(*) AS c FROM knowledge_nodes WHERE status IN ('learned')");
  const learning = one<{ c: number }>("SELECT COUNT(*) AS c FROM knowledge_nodes WHERE status = 'learning'");
  const byDomain = all<{ domain: string; c: number }>(
    "SELECT domain, COUNT(*) AS c FROM knowledge_nodes GROUP BY domain ORDER BY c DESC"
  );
  const rel = one<{ c: number }>("SELECT COUNT(*) AS c FROM knowledge_relations");
  return {
    total: total?.c ?? 0,
    learned: learned?.c ?? 0,
    learning: learning?.c ?? 0,
    relations: rel?.c ?? 0,
    byDomain,
  };
}
