/**
 * CLI backup entry.
 *
 * Deliberately thin: it delegates to createBackup() in the service layer so
 * there is exactly ONE backup implementation in the codebase.
 *
 * That matters because createBackup() does a WAL checkpoint(TRUNCATE) BEFORE
 * copying files. An earlier standalone script copied the .db without
 * checkpointing, which silently dropped any writes still sitting in the WAL --
 * the restored database would be missing the most recent records. Duplicating
 * this logic in a script is how that bug survived; sharing it prevents a
 * regression.
 *
 * Usage: npm run backup
 */
import { createBackup } from "../src/lib/backup/service";
import { closeDb } from "../src/db";
import { DATA_DIR } from "../src/lib/paths";
import path from "node:path";

try {
  const result = createBackup();
  const relative = path.relative(DATA_DIR, result.dir).split(path.sep).join("/");
  console.log(`备份完成: ${result.dir}`);
  console.log(`  ${result.files} 个文件，${result.sizeMB} MB`);
  console.log(`  相对路径: ${relative}`);
} catch (err) {
  console.error("备份失败:", err instanceof Error ? err.message : err);
  process.exitCode = 1;
} finally {
  closeDb();
}
