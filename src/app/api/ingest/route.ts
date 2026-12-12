import { NextRequest } from "next/server";
import { asObject, bad, num, ok, serverError, str } from "@/lib/api";
import {
  approveIngestItem,
  exportLessonPatch,
  getIngestItemDetail,
  ingestUploadedFile,
  listIngestItems,
  rejectIngestItem,
} from "@/lib/pipeline/runner";
import { finishRun, startRun } from "@/lib/telemetry/emit";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const MAX_FILE_BYTES = 20 * 1024 * 1024; // 20MB

export async function GET(req: NextRequest) {
  try {
    const sp = req.nextUrl.searchParams;
    const idParam = sp.get("id");
    if (idParam) {
      const id = Number(idParam);
      if (!Number.isInteger(id) || id <= 0) return bad("无效的条目 id");
      const detail = getIngestItemDetail(id);
      return detail ? ok(detail) : bad("条目不存在", 404);
    }
    const state = sp.get("state") ?? undefined;
    const limit = Math.min(200, Math.max(1, Number(sp.get("limit")) || 100));
    return ok({ items: listIngestItems(state, limit) });
  } catch (err) {
    return serverError(err);
  }
}

export async function POST(req: NextRequest) {
  try {
    const contentType = req.headers.get("content-type") ?? "";
    if (!contentType.includes("multipart/form-data")) {
      return bad("请使用 multipart/form-data 上传文件");
    }

    const formData = await req.formData();
    const files: File[] = [];
    for (const [, val] of formData.entries()) {
      if (val instanceof File) files.push(val);
    }
    if (files.length === 0) {
      return bad("未收到任何文件");
    }

    const runId = startRun("upload", "manual");
    const outcomes = [];
    let hasError = false;

    for (const f of files) {
      if (f.size > MAX_FILE_BYTES) {
        hasError = true;
        outcomes.push({
          filename: f.name,
          state: "error",
          message: `文件超过 20MB 上限（${(f.size / 1024 / 1024).toFixed(1)} MB）`,
        });
        continue;
      }
      const buf = Buffer.from(await f.arrayBuffer());
      const res = ingestUploadedFile({
        filename: f.name,
        mime: f.type || "application/octet-stream",
        buffer: buf,
        origin: "upload",
        source: "upload",
        existingRunId: runId,
      });
      if (res.state === "error" || res.state === "blocked") hasError = true;
      outcomes.push({ filename: f.name, ...res });
    }

    const summary = finishRun(runId, hasError ? "partial" : "succeeded");
    return ok({ runId, summary, outcomes }, { status: 201 });
  } catch (err) {
    return serverError(err);
  }
}

export async function PATCH(req: NextRequest) {
  try {
    const body = asObject(await req.json());
    const action = str(body.action);
    const id = num(body.id);
    if (!id) return bad("缺少条目 id");

    if (action === "approve") {
      const target = str(body.target, "knowledge") === "inspiration" ? "inspiration" : "knowledge";
      const linkNodeIds = Array.isArray(body.linkNodeIds)
        ? body.linkNodeIds.map((x) => Number(x)).filter((x) => Number.isInteger(x) && x > 0)
        : [];
      const res = approveIngestItem({
        id,
        target,
        title: str(body.title) || undefined,
        domain: str(body.domain) || undefined,
        editedText: typeof body.editedText === "string" ? body.editedText : undefined,
        linkNodeIds,
      });
      return ok({ ok: true, ...res });
    }

    if (action === "reject") {
      const res = rejectIngestItem(id, str(body.reason));
      return ok(res);
    }

    if (action === "export_patch") {
      const res = exportLessonPatch(id);
      return ok({ ok: true, ...res });
    }

    return bad("不支持的 action（approve | reject | export_patch）");
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    return bad(msg, 400);
  }
}
