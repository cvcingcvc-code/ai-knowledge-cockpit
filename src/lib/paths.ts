import path from "node:path";
import fs from "node:fs";

/**
 * Portable path resolution.
 *
 * Rules:
 *  - Every path derives from the project root (process.cwd()) or from env vars.
 *  - No drive letters, no absolute user paths are baked into source code.
 *  - Data lives in <root>/data by default and can be relocated with
 *    AI_LAB_DATA_DIR (useful for migration / testing on another machine).
 */

export const PROJECT_ROOT = process.cwd();

function resolveFromRoot(p: string) {
  return path.isAbsolute(p) ? p : path.join(PROJECT_ROOT, p);
}

export const DATA_DIR = resolveFromRoot(process.env.AI_LAB_DATA_DIR || "data");
export const FILES_DIR = path.join(DATA_DIR, "files");
export const BACKUP_DIR = path.join(DATA_DIR, "backups");
export const DB_PATH = process.env.AI_LAB_DB_PATH
  ? resolveFromRoot(process.env.AI_LAB_DB_PATH)
  : path.join(DATA_DIR, "ai-creator-lab.db");

export function ensureDirs() {
  for (const dir of [DATA_DIR, FILES_DIR, BACKUP_DIR]) {
    if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
  }
}

/** Relative path stored in DB so the DB stays portable across machines. */
export function toStoredPath(absPath: string): string {
  const rel = path.relative(DATA_DIR, absPath);
  return rel.split(path.sep).join("/");
}

export function toAbsolutePath(storedPath: string): string {
  return path.join(DATA_DIR, ...storedPath.split("/"));
}

export function storageReport() {
  return {
    projectRoot: PROJECT_ROOT,
    dataDir: DATA_DIR,
    filesDir: FILES_DIR,
    backupDir: BACKUP_DIR,
    dbPath: DB_PATH,
  };
}
