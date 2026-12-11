/**
 * Reports the real on-disk location and size of every project artifact.
 * Used to verify that nothing lands on the system drive.
 */
import fs from "node:fs";
import path from "node:path";
import { PROJECT_ROOT, storageReport } from "../src/lib/paths";

function dirSize(dir: string): { bytes: number; files: number } {
  if (!fs.existsSync(dir)) return { bytes: 0, files: 0 };
  let bytes = 0;
  let files = 0;
  const walk = (d: string) => {
    for (const entry of fs.readdirSync(d, { withFileTypes: true })) {
      const full = path.join(d, entry.name);
      try {
        if (entry.isDirectory()) walk(full);
        else if (entry.isFile()) {
          bytes += fs.statSync(full).size;
          files++;
        }
      } catch {
        /* skip unreadable */
      }
    }
  };
  walk(dir);
  return { bytes, files };
}

const mb = (b: number) => +(b / 1024 / 1024).toFixed(2);

const targets = [
  { label: "项目根目录（含下列全部）", dir: PROJECT_ROOT, isTotal: true },
  { label: "node_modules", dir: path.join(PROJECT_ROOT, "node_modules") },
  { label: ".next 构建产物", dir: path.join(PROJECT_ROOT, ".next") },
  { label: "data 数据目录", dir: path.join(PROJECT_ROOT, "data") },
  { label: ".caches 缓存目录", dir: path.join(PROJECT_ROOT, ".caches") },
];

const report = targets.map((t) => {
  const s = dirSize(t.dir);
  return { ...t, sizeMB: mb(s.bytes), files: s.files, exists: fs.existsSync(t.dir) };
});

const storage = storageReport();
const onSystemDrive = targets
  .filter((t) => fs.existsSync(t.dir))
  .filter((t) => /^[A-Za-z]:/i.test(t.dir))
  .filter((t) => {
    const drive = t.dir.slice(0, 2).toUpperCase();
    const sys = (process.env.SystemDrive || "C:").toUpperCase();
    return drive === sys;
  });

console.log(
  JSON.stringify(
    {
      ok: onSystemDrive.length === 0,
      storage,
      projectDrive: PROJECT_ROOT.slice(0, 2),
      systemDrive: process.env.SystemDrive || "C:",
      systemDriveViolations: onSystemDrive.map((t) => t.label),
      artifacts: report,
      // The root entry already contains every subdirectory, so the true project
      // footprint is the root total -- not the sum of all rows (which double
      // counts node_modules/.next/data/.caches).
      totalProjectMB: report.find((r) => r.isTotal)?.sizeMB ?? 0,
    },
    null,
    2
  )
);
