import { NextRequest } from "next/server";
import { asObject, bad, num, ok, serverError, str } from "@/lib/api";
import {
  absorbExternalDocs,
  absorbGithubKnowledgeRepo,
  getAbsorbedKbDetail,
  listAbsorbedKbs,
} from "@/lib/absorber/kb-absorber";
import type { ExternalDocInput } from "@/lib/absorber/kb-diff";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  try {
    const idParam = req.nextUrl.searchParams.get("id");
    if (idParam) {
      const id = Number(idParam);
      if (!Number.isInteger(id) || id <= 0) return bad("无效的 kb id");
      const detail = getAbsorbedKbDetail(id);
      return detail ? ok(detail) : bad("吸收记录不存在", 404);
    }
    return ok({ items: listAbsorbedKbs(30) });
  } catch (err) {
    return serverError(err);
  }
}

export async function POST(req: NextRequest) {
  try {
    const ct = req.headers.get("content-type") ?? "";
    if (ct.includes("multipart/form-data")) {
      const fd = await req.formData();
      const kbName = str(fd.get("name"), "外部知识库文件夹").trim() || "外部知识库文件夹";
      const docs: ExternalDocInput[] = [];
      for (const [, val] of fd.entries()) {
        if (val instanceof File && /\.(md|markdown|txt)$/i.test(val.name) && val.size <= 2 * 1024 * 1024) {
          docs.push({ path: val.name, content: await val.text() });
        }
      }
      if (docs.length === 0) return bad("请至少选择 1 个 .md 或 .txt 文件");
      const res = absorbExternalDocs({
        sourceType: "folder_upload",
        sourceUri: `folder://${kbName}`,
        name: kbName,
        docs: docs.slice(0, 40),
        stageNewInsights: true,
      });
      return ok(res, { status: 201 });
    }

    const body = asObject(await req.json());
    const action = str(body.action, "absorb_github");
    if (action === "absorb_github") {
      const url = str(body.url).trim();
      if (!url) return bad("请提供公开 GitHub 仓库链接");
      const maxFiles = Math.min(20, Math.max(1, num(body.maxFiles, 10)));
      const res = await absorbGithubKnowledgeRepo(url, maxFiles);
      return ok(res, { status: 201 });
    }

    return bad("不支持的 action");
  } catch (err) {
    return bad(err instanceof Error ? err.message : String(err), 400);
  }
}
