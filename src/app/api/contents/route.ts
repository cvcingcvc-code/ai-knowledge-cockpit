import { NextRequest } from "next/server";
import { asObject, bad, num, ok, serverError, str } from "@/lib/api";
import {
  createContent,
  deleteContent,
  getContent,
  listContents,
  updateContent,
  IMAGE_STYLE,
  platformLabel,
} from "@/lib/content/service";
import { invokeAgent } from "@/lib/ai/provider";
import { getTopic } from "@/lib/topic/service";
import { createAsset } from "@/lib/asset/service";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  const id = req.nextUrl.searchParams.get("id");
  if (id) {
    const content = getContent(Number(id));
    return content ? ok({ content }) : bad("草稿不存在", 404);
  }
  const sp = req.nextUrl.searchParams;
  return ok({
    contents: listContents({
      stage: sp.get("stage") ?? undefined,
      platform: sp.get("platform") ?? undefined,
      topicId: sp.get("topicId") ? Number(sp.get("topicId")) : undefined,
    }),
  });
}

export async function POST(req: NextRequest) {
  try {
    const body = asObject(await req.json());
    const action = str(body.action, "create");

    if (action === "draft") {
      const topicId = num(body.topicId);
      const platform = str(body.platform, "x_post");
      const topic = topicId ? getTopic(topicId) : undefined;
      if (!topic) return bad("请先选择一个选题", 404);

      // No pre-check: invokeAgent audits every attempt (including 'blocked').
      const prompt = buildDraftPrompt(topic, platform, str(body.extra));
      const result = await invokeAgent("writer", prompt, { maxTokens: 1500 });
      if (!result.ok) return ok({ ok: false, real: false, reason: result.error });

      const contentId = createContent({
        topic_id: topicId,
        title: topic.title,
        platform,
        stage: "draft",
        hook: "",
        body: result.text,
      });
      return ok({
        ok: true,
        real: true,
        model: result.model,
        provider: result.provider,
        cached: result.cached ?? false,
        content: getContent(contentId),
      }, { status: 201 });
    }

    if (action === "image-prompt") {
      const topicId = num(body.topicId);
      const topic = topicId ? getTopic(topicId) : undefined;
      if (!topic) return bad("请先选择一个选题", 404);
      // Deterministic builder — no model needed, so it always works offline.
      const prompt = buildImagePrompt(topic.title, topic.thesis || topic.angle, str(body.points));
      const contentId = createContent({
        topic_id: topicId,
        title: `${topic.title}｜科普图`,
        platform: "image_prompt",
        stage: "draft",
        body: prompt,
      });
      return ok({ ok: true, real: false, generated: "local-template", content: getContent(contentId) }, { status: 201 });
    }

    if (action === "to-asset") {
      const id = num(body.id);
      const content = getContent(id);
      if (!content) return bad("草稿不存在", 404);
      const assetId = createAsset({
        title: content.title || `${platformLabel(content.platform)} 草稿`,
        kind: content.platform === "image_prompt" ? "prompt" : content.platform === "video_script" ? "script" : "post",
        content_id: content.id,
        body: content.body,
        tags: str(body.tags),
      });
      updateContent(id, { stage: "ready" });
      return ok({ assetId }, { status: 201 });
    }

    const title = str(body.title).trim();
    if (!title) return bad("草稿标题不能为空");
    const id = createContent({
      topic_id: num(body.topic_id) || null,
      title,
      platform: str(body.platform, "x_post"),
      stage: str(body.stage, "draft"),
      hook: str(body.hook),
      body: str(body.body),
    });
    return ok({ content: getContent(id) }, { status: 201 });
  } catch (err) {
    return serverError(err);
  }
}

export async function PATCH(req: NextRequest) {
  try {
    const body = asObject(await req.json());
    const id = num(body.id);
    if (!id) return bad("缺少草稿 id");
    const { id: _drop, ...patch } = body;
    const changes = updateContent(id, patch);
    return ok({ ok: changes > 0, content: getContent(id) });
  } catch (err) {
    return serverError(err);
  }
}

export async function DELETE(req: NextRequest) {
  try {
    const id = num(req.nextUrl.searchParams.get("id"));
    if (!id) return bad("缺少草稿 id");
    deleteContent(id);
    return ok({ ok: true });
  } catch (err) {
    return serverError(err);
  }
}

function buildDraftPrompt(
  topic: { title: string; thesis: string; angle: string; counter_arguments: string; research_notes: string; audience: string },
  platform: string,
  extra: string
) {
  const style = `风格要求：
- 真诚自然，以教代学，不堆砌术语
- 从真实问题出发，优先解释「能解决什么问题」
- 用具体案例帮助理解，避免夸大和制造焦虑
- 保留作者自己的判断和观点，不做流水线式重复内容
- 全部使用简体中文`;
  const platformGuide: Record<string, string> = {
    x_post: "输出 1 条 X 短帖，280 字以内，一个核心观点 + 一个具体例子。",
    x_long: "输出一篇 X 长文，800-1500 字，有清晰的小标题结构。",
    x_thread: "输出 6-10 条 Thread，用 1/ 2/ 3/ 编号，每条独立可读。",
    xhs: "输出小红书图文文案：吸睛标题 + 3-5 个分点 + 结尾引导互动，控制总长。",
    video_script: "输出 60-90 秒口播稿，口语化，带 [停顿] [强调] 等提示。",
    tutorial: "输出可复现的教程文章：目标 → 前置条件 → 步骤 → 常见报错 → 结论。",
    comment_reply: "输出 2-3 条评论区回复文案，简短真诚，给出下一步。",
    resource: "输出一份可下载的实操清单/模板，条目化。",
  };
  return `${style}

${platformGuide[platform] ?? platformGuide.x_post}

选题：${topic.title}
核心观点：${topic.thesis || "（尚未确定，请基于选题给出一个明确观点）"}
切入角度：${topic.angle || "（自由选择）"}
目标读者：${topic.audience || "对 AI 感兴趣但非技术背景的普通人"}
已收集的反方观点：${topic.counter_arguments || "（无）"}
研究资料摘要：${topic.research_notes || "（无）"}
${extra ? `补充要求：${extra}` : ""}

直接输出成稿正文，不要输出解释过程。`;
}

function buildImagePrompt(title: string, thesis: string, points: string) {
  const list = points
    .split(/\n|,|，|;/)
    .map((s) => s.trim())
    .filter(Boolean)
    .slice(0, 5);
  const bullets = list.length ? list : ["核心概念是什么", "为什么和普通人有关", "一个具体例子"];
  return `【科普图绘制指令】

主题：${title}
核心信息：${thesis || "（待补充：一句话讲清这张图要传达什么）"}

版式：竖版 3:4，顶部标题区 + 中部要点区 + 底部署名区
标题文案：${title}
要点文案（每行不超过 18 字）：
${bullets.map((b, i) => `${i + 1}. ${b}`).join("\n")}

配色与风格规范：
- 背景：${IMAGE_STYLE.background}
- 文字：${IMAGE_STYLE.text}
- 强调色：${IMAGE_STYLE.accent}
- 字体：${IMAGE_STYLE.font}
- 图标：${IMAGE_STYLE.icons}
- 留白：${IMAGE_STYLE.spacing}
- 禁止：${IMAGE_STYLE.avoid}

输出要求：只输出可直接用于绘图工具的提示词，不要解释。`;
}
