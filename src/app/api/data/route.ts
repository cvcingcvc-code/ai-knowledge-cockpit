import { NextRequest, NextResponse } from "next/server";
import { ensureDirs } from "@/lib/paths";
import { asObject, bad, ok, serverError, str } from "@/lib/api";

export const dynamic = "force-dynamic";

/**
 * Backup = copy the whole data directory (db + files) into data/backups/<timestamp>.
 * Export = JSON dump of every business table for portable import.
 * Everything runs in-process: no child process, no cwd surprises.
 */

export async function POST(req: NextRequest) {
  try {
    const body = asObject(await req.json());
    const action = str(body.action, "backup");

    if (action === "backup") {
      const { createBackup } = await import("@/lib/backup/service");
      const result = createBackup();
      const { DATA_DIR } = await import("@/lib/paths");
      const path = await import("node:path");
      return ok({
        ok: true,
        dir: result.dir,
        relativeDir: path.relative(DATA_DIR, result.dir).split(path.sep).join("/"),
        files: result.files,
        sizeMB: result.sizeMB,
        createdAt: new Date().toISOString(),
      });
    }

    if (action === "export") {
      const { exportAll } = await import("@/lib/backup/service");
      const dump = exportAll();
      return new NextResponse(JSON.stringify(dump, null, 2), {
        headers: {
          "Content-Type": "application/json; charset=utf-8",
          "Content-Disposition": `attachment; filename="ai-creator-lab-export-${new Date().toISOString().slice(0, 10)}.json"`,
        },
      });
    }

    if (action === "import") {
      const dump = body.dump;
      if (!dump || typeof dump !== "object") return bad("导入内容不是合法 JSON");
      const { importAll } = await import("@/lib/backup/service");
      const report = importAll(dump as Record<string, unknown>);
      return ok(report);
    }

    return bad("未知操作");
  } catch (err) {
    return serverError(err);
  }
}

export async function GET() {
  ensureDirs();
  const { listBackups } = await import("@/lib/backup/service");
  return ok({ backups: listBackups() });
}
