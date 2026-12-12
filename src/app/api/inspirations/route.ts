import { NextRequest } from "next/server";
import { asObject, bad, num, ok, serverError, str } from "@/lib/api";
import {
  createInspiration,
  deleteInspiration,
  getInspiration,
  listInspirations,
  setAiAnalysis,
  submitInspirationWithPipeline,
  updateInspiration,
} from "@/lib/inspiration/service";
import { invokeAgent, checkReadiness } from "@/lib/ai/provider";
import { topicFromInspiration } from "@/lib/topic/service";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  const sp = req.nextUrl.searchParams;
  const id = sp.get("id");
  if (id) {
    const item = getInspiration(Number(id));
    return item ? ok({ item }) : bad("灵感不存在", 404);
  }
  return ok({
    items: listInspirations({
      status: sp.get("status") ?? undefined,
      q: sp.get("q") ?? undefined,
      kind: sp.get("kind") ?? undefined,
    }),
  });
}

export async function POST(req: NextRequest) {
  try {
    const body = asObject(await req.json());
    const action = str(body.action, "create");

    if (action === "analyze") {
      const id = num(body.id);
      if (!id) return bad("缺少灵感 id");
      const item = getInspiration(id);
      if (!item) return bad("灵感不存在", 404);

      // Always go through invokeAgent so the attempt is audited even when no
      // model is configured (it is logged as 'blocked', never as 'ok').
      const prompt = buildAnalysisPrompt(item.raw_text, item.kind);
      const result = await invokeAgent("inspiration", prompt, { maxTokens: 1200 });
      if (!result.ok) {
        const readiness = checkReadiness("inspiration");
        return ok({
          ok: false,
          real: false,
          reason: result.error ?? readiness.reason,
          hint: "未配置模型时，灵感仍可正常记录、搜索与转选题；AI 分析需要真实 API Key。",
        });
      }
      const analysis = parseAnalysis(result.text);
      setAiAnalysis(id, { ...analysis, raw: result.text, model: result.model });
      return ok({
        ok: true,
        real: true,
        model: result.model,
        provider: result.provider,
        cached: result.cached ?? false,
        analysis,
      });
    }

    if (action === "to-topic") {
      const id = num(body.id);
      if (!id) return bad("缺少灵感 id");
      const topicId = topicFromInspiration(id, str(body.title));
      return ok({ topicId }, { status: 201 });
    }

    const text = str(body.raw_text).trim();
    if (!text) return bad("灵感内容不能为空");
    const outcome = submitInspirationWithPipeline({
      raw_text: text,
      kind: str(body.kind, "thought"),
      link_url: str(body.link_url) || undefined,
      tags: str(body.tags),
    });
    if (outcome.blocked) {
      return bad(outcome.message, 422);
    }
    return ok(
      {
        item: outcome.item,
        runId: outcome.runId,
        duplicate: outcome.duplicate ?? false,
        links: outcome.links,
        score: outcome.score,
        message: outcome.message,
      },
      { status: 201 }
    );
  } catch (err) {
    return serverError(err);
  }
}

export async function PATCH(req: NextRequest) {
  try {
    const body = asObject(await req.json());
    const id = num(body.id);
    if (!id) return bad("缺少灵感 id");
    const patch: Record<string, unknown> = {};
    if (typeof body.status === "string") patch.status = body.status;
    if (typeof body.tags === "string") patch.tags = body.tags;
    if (typeof body.kind === "string") patch.kind = body.kind;
    if (typeof body.link_url === "string") patch.link_url = body.link_url;
    const changes = updateInspiration(id, patch);
    return ok({ ok: changes > 0, item: getInspiration(id) });
  } catch (err) {
    return serverError(err);
  }
}

export async function DELETE(req: NextRequest) {
  try {
    const id = num(req.nextUrl.searchParams.get("id"));
    if (!id) return bad("缺少灵感 id");
    deleteInspiration(id);
    return ok({ ok: true });
  } catch (err) {
    return serverError(err);
  }
}

function buildAnalysisPrompt(raw: string, kind: string) {
  return `下面是我记录的一条灵感（类型：${kind}）。请以「帮你思考」而不是「替你下结论」的方式分析，用简体中文输出。
必须严格按以下 JSON 结构返回，不要输出多余文字：
{
  "core_intent": "我真正想表达什么（1-2 句）",
  "accuracy_questions": ["这个观点可能不准确的地方或需要核实的点"],
  "counter_examples": ["潜在反例或反方观点"],
  "related_knowledge": ["能关联的专业知识点"],
  "public_interest": "普通人为什么会关心",
  "content_potential": "能不能做成科普内容，为什么",
  "practical_value": "有没有实际应用价值",
  "worth_verifying": "是否值得深入学习和验证，给出理由"
}

我的灵感原文：
"""
${raw}
"""`;
}

function parseAnalysis(text: string) {
  const cleaned = text.replace(/```json/gi, "").replace(/```/g, "").trim();
  const start = cleaned.indexOf("{");
  const end = cleaned.lastIndexOf("}");
  if (start >= 0 && end > start) {
    try {
      return JSON.parse(cleaned.slice(start, end + 1));
    } catch {
      /* fall through */
    }
  }
  return { raw_analysis: text };
}
