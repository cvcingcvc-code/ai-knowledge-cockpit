/**
 * Backup script — plain Node (no TS runtime needed) so it can also be called
 * from the API route via child_process.
 *
 * Usage: node scripts/backup.mjs [--json]
 */
import fs from "node:fs";
import path from "node:path";

const ROOT = process.cwd();
const DATA_DIR = process.env.AI_LAB_DATA_DIR
  ? path.resolve(ROOT, process.env.AI_LAB_DATA_DIR)
  : path.join(ROOT, "data");
const BACKUP_DIR = path.join(DATA_DIR, "backups");

function walkSize(dir) {
  let total = 0;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) total += walkSize(full);
    else if (entry.isFile()) total += fs.statSync(full).size;
  }
  return total;
}

function copyTree(src, dest) {
  let files = 0;
  for (const entry of fs.readdirSync(src, { withFileTypes: true })) {
    const from = path.join(src, entry.name);
    const to = path.join(dest, entry.name);
    if (entry.isDirectory()) {
      if (entry.name === "backups") continue;
      fs.mkdirSync(to, { recursive: true });
      files += copyTree(from, to);
    } else if (entry.isFile()) {
      fs.copyFileSync(from, to);
      files++;
    }
  }
  return files;
}

function main() {
  const asJson = process.argv.includes("--json");
  if (!fs.existsSync(DATA_DIR)) {
    const out = { ok: false, error: `数据目录不存在: ${DATA_DIR}` };
    console.log(asJson ? JSON.stringify(out) : out.error);
    process.exit(1);
  }
  const stamp = new Date().toISOString().replace(/[:.]/g, "-");
  const target = path.join(BACKUP_DIR, `backup-${stamp}`);
  fs.mkdirSync(target, { recursive: true });
  const files = copyTree(DATA_DIR, target);
  const bytes = walkSize(target);
  const out = {
    ok: true,
    dir: target,
    relativeDir: path.relative(DATA_DIR, target).split(path.sep).join("/"),
    files,
    sizeMB: +(bytes / 1024 / 1024).toFixed(2),
    createdAt: new Date().toISOString(),
  };
  console.log(asJson ? JSON.stringify(out) : `备份完成: ${target} (${out.sizeMB} MB, ${files} 个文件)`);
}

main();
