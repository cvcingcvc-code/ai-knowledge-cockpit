import Database from "better-sqlite3";
import fs from "node:fs";
import path from "node:path";
import { DB_PATH, ensureDirs } from "@/lib/paths";
import { SCHEMA_SQL, SCHEMA_VERSION, MIGRATION_V2_SQL } from "./schema";

let instance: Database.Database | null = null;

export function getDb(): Database.Database {
  if (instance) return instance;
  ensureDirs();
  fs.mkdirSync(path.dirname(DB_PATH), { recursive: true });
  const db = new Database(DB_PATH);
  db.pragma("journal_mode = WAL");
  db.pragma("foreign_keys = ON");
  const current = db.pragma("user_version", { simple: true }) as number;

  if (current === 0) {
    // fresh database
    db.exec(SCHEMA_SQL);
    db.pragma(`user_version = ${SCHEMA_VERSION}`);
  } else if (current < SCHEMA_VERSION) {
    // step-by-step migrations, then (re)apply idempotent schema for new tables
    if (current < 2) db.exec(MIGRATION_V2_SQL);
    if (current < 3) {
      const cols = db.prepare("PRAGMA table_info(knowledge_nodes)").all() as Array<{ name: string }>;
      if (!cols.some((c) => c.name === "source_ref")) {
        db.exec("ALTER TABLE knowledge_nodes ADD COLUMN source_ref TEXT");
      }
    }
    db.exec(SCHEMA_SQL);
    db.pragma(`user_version = ${SCHEMA_VERSION}`);
    rebuildFts(db);
  }

  instance = db;
  return db;
}

/** Rebuild every FTS index from its content table. */
export function rebuildFts(db: Database.Database = getDb()) {
  for (const fts of FTS_TABLES) {
    try {
      db.exec(`INSERT INTO ${fts}(${fts}) VALUES('rebuild')`);
    } catch {
      /* table may not exist yet — ignore */
    }
  }
}

export const FTS_TABLES = [
  "fts_knowledge",
  "fts_feed",
  "fts_inspiration",
  "fts_contents",
  "fts_assets",
] as const;

/** Used by scripts/tests to point at a throwaway database. */
export function closeDb() {
  if (instance) {
    instance.close();
    instance = null;
  }
}

export type Row = Record<string, unknown>;

export function all<T = Row>(sql: string, params: unknown[] = []): T[] {
  return getDb().prepare(sql).all(...(params as never[])) as T[];
}

export function one<T = Row>(sql: string, params: unknown[] = []): T | undefined {
  return getDb().prepare(sql).get(...(params as never[])) as T | undefined;
}

export function run(sql: string, params: unknown[] = []) {
  return getDb().prepare(sql).run(...(params as never[]));
}

export function transaction<T>(fn: () => T): T {
  const db = getDb();
  const wrapped = db.transaction(fn);
  return wrapped();
}

export function nowIso() {
  return new Date().toISOString();
}
