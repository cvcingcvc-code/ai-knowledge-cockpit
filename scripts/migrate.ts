/**
 * Applies schema. Idempotent: safe to run repeatedly.
 * Run with: npm run db:migrate
 */
import { getDb, all } from "../src/db/index";
import { SCHEMA_VERSION } from "../src/db/schema";
import { storageReport } from "../src/lib/paths";

const db = getDb();
const version = db.pragma("user_version", { simple: true }) as number;

const tables = all<{ name: string }>(
  "SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%' ORDER BY name"
);
const fts = all<{ name: string }>(
  "SELECT name FROM sqlite_master WHERE type='table' AND name LIKE 'fts_%' ORDER BY name"
);

console.log(
  JSON.stringify(
    {
      ok: true,
      schemaVersion: version,
      expectedVersion: SCHEMA_VERSION,
      storage: storageReport(),
      tables: tables.map((t) => t.name),
      ftsTables: fts.map((t) => t.name),
      tableCount: tables.length,
    },
    null,
    2
  )
);
db.close();
