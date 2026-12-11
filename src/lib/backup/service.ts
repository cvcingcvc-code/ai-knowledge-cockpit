import fs from "node:fs";
import path from "node:path";
import { BACKUP_DIR, DATA_DIR, ensureDirs } from "@/lib/paths";
import { all, getDb, run, rebuildFts } from "@/db";

/** Tables in foreign-key-safe order for export/import. */
export const TABLES = [
  "feed_sources",
  "feed_items",
  "knowledge_nodes",
  "knowledge_relations",
  "inspirations",
  "topics",
  "topic_knowledge",
  "topic_inspirations",
  "contents",
  "assets",
  "metrics",
  "reviews",
  "providers",
  "agents",
  "settings",
] as const;

export interface Dump {
  app: "ai-creator-lab";
  formatVersion: 1;
  exportedAt: string;
  tables: Record<string, Record<string, unknown>[]>;
}

export function exportAll(): Dump {
  const tables: Record<string, Record<string, unknown>[]> = {};
  for (const t of TABLES) {
    tables[t] = all(`SELECT * FROM ${t}`);
  }
  return {
    app: "ai-creator-lab",
    formatVersion: 1,
    exportedAt: new Date().toISOString(),
    tables,
  };
}

export function importAll(dump: Record<string, unknown>): { imported: Record<string, number>; skipped: string[] } {
  const db = getDb();
  const tables = (dump.tables ?? {}) as Record<string, Record<string, unknown>[]>;
  const imported: Record<string, number> = {};
  const skipped: string[] = [];

  const insertMany = db.transaction(() => {
    for (const t of TABLES) {
      const rows = tables[t];
      if (!Array.isArray(rows) || rows.length === 0) continue;
      const cols = Object.keys(rows[0]);
      const stmt = db.prepare(
        `INSERT OR REPLACE INTO ${t} (${cols.join(",")}) VALUES (${cols.map(() => "?").join(",")})`
      );
      let count = 0;
      for (const row of rows) {
        try {
          stmt.run(...cols.map((c) => (row[c] === undefined ? null : row[c]) as never));
          count++;
        } catch {
          skipped.push(`${t}#${String(row.id ?? "?")}`);
        }
      }
      imported[t] = count;
    }
  });
  insertMany();

  // FTS shadow tables need explicit rebuild after bulk import
  rebuildFts();

  return { imported, skipped };
}

export function listBackups() {
  ensureDirs();
  if (!fs.existsSync(BACKUP_DIR)) return [];
  return fs
    .readdirSync(BACKUP_DIR)
    .filter((n) => n.startsWith("backup-"))
    .map((name) => {
      const full = path.join(BACKUP_DIR, name);
      const stat = fs.statSync(full);
      let bytes = 0;
      if (stat.isDirectory()) {
        bytes = walkSize(full);
      } else {
        bytes = stat.size;
      }
      return { name, path: full, sizeBytes: bytes, sizeMB: +(bytes / 1024 / 1024).toFixed(2), createdAt: stat.mtime.toISOString() };
    })
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

function walkSize(dir: string): number {
  let total = 0;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) total += walkSize(full);
    else if (entry.isFile()) total += fs.statSync(full).size;
  }
  return total;
}

/** Copy data dir into backups/<timestamp>/. Used by the API route and scripts. */
export function createBackup(): { dir: string; sizeMB: number; files: number } {
  ensureDirs();
  // Checkpoint FIRST so the copied .db file is complete and self-consistent,
  // then copy: otherwise WAL pages holding the latest writes would be missing.
  try {
    getDb().pragma("wal_checkpoint(TRUNCATE)");
  } catch {
    /* ignore */
  }

  const stamp = new Date().toISOString().replace(/[:.]/g, "-");
  const target = path.join(BACKUP_DIR, `backup-${stamp}`);
  fs.mkdirSync(target, { recursive: true });

  let files = 0;
  const copy = (src: string, dest: string) => {
    for (const entry of fs.readdirSync(src, { withFileTypes: true })) {
      const from = path.join(src, entry.name);
      const to = path.join(dest, entry.name);
      if (entry.isDirectory()) {
        if (entry.name === "backups") continue; // never nest backups
        fs.mkdirSync(to, { recursive: true });
        copy(from, to);
      } else if (entry.isFile()) {
        try {
          fs.copyFileSync(from, to);
          files++;
        } catch {
          /* skip locked files rather than aborting the whole backup */
        }
      }
    }
  };
  copy(DATA_DIR, target);

  const sizeMB = +(walkSize(target) / 1024 / 1024).toFixed(2);
  run(
    "INSERT INTO settings (key,value) VALUES (?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value",
    ["last_backup_at", new Date().toISOString()]
  );
  return { dir: target, sizeMB, files };
}
