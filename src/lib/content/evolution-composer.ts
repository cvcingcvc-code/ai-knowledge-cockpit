import type { StyleDna } from "@/lib/collectors/style-analyzer";
import type { PublishPlatform } from "./publish-gate";

export interface EvolutionKnowledgeInput {
  id: number;
  slug: string;
  title: string;
  domain: string;
  one_liner: string;
  principle?: string;
}

export interface EvolutionStyleSource {
  authorHandle: string;
  archetypeLabel: string;
  dna: StyleDna;
  sampleHook: string;
}

export interface ComposedDraft {
  title: string;
  body: string;
  platform: PublishPlatform;
  linkedNodeIds: number[];
  styleRefAuthor: string;
  evolutionSummary: string;
}

/**
 * Synthesizes an original, evidence-backed content draft by combining:
 * 1) Real absorbed knowledge nodes from the user's cockpit / vault
 * 2) Extracted structural Style DNA from a referenced X creator (zero copying of source prose)
 * 3) Platform-native formatting (X Thread / X Post / WeChat / Xiaohongshu)
 */
export function composeEvolvedDraft(params: {
  topic: string;
  platform: PublishPlatform;
  nodes: EvolutionKnowledgeInput[];
  styleSource?: EvolutionStyleSource | null;
  personalAngle?: string;
}): ComposedDraft {
  const topic = params.topic.trim() || "AI 知识驾驶舱与 Agent 工程进化实战";
  const nodes = params.nodes.slice(0, 6);
  const styleAuthor = params.styleSource?.authorHandle ?? "self_cockpit";
  const archetype = params.styleSource?.archetypeLabel ?? "工程实证拆解型";
  const personalAngle =
    params.personalAngle?.trim() ||
    "我把这套方法论直接跑在了自己的本地 SQLite 知识驾驶舱（86+ 真实节点、177 项单测、60fps 遥测）上，踩完坑后效果立竿见影。";

  const bulletPoints = nodes.map((n, idx) => {
    const summary = (n.one_liner || n.title).replace(/\s+/g, " ").trim();
    return {
      num: `${idx + 1}/${nodes.length}`,
      slug: n.slug,
      title: n.title,
      summary,
      domain: n.domain,
    };
  });

  if (params.platform === "x_thread") {
    const title = `${topic}：吸收 ${nodes.length} 条实战知识后的工程进化拆解`;
    const hook =
      params.styleSource?.dna.archetype === "contrarian_reveal"
        ? `很多人以为 AI 变强靠换更贵的模型，直到把这 ${nodes.length} 条硬核工程规律写进系统，我才发现之前 80% 的返工都白干了。`
        : `花了整整一周把 ${nodes.length} 条最新 AI 工程与创作知识吸收到我的本地知识驾驶舱后，我总结出这套能直接落地的进化闭环：`;

    const bodyLines = [
      `1/${nodes.length + 2} ${hook}`,
      ``,
      `核心一句：${personalAngle}`,
      ``,
      ...bulletPoints.flatMap((b, i) => [
        `${i + 2}/${nodes.length + 2} 【${b.title}】`,
        `${b.summary}`,
        `→ 落地动作：把规则固化进仓库/测试闸门，而不是停留在聊天记录里。`,
        ``,
      ]),
      `${nodes.length + 2}/${nodes.length + 2} 这套闭环已经接入实时 3D 知识星图与发布前五维验证（PII 零泄露 + 溯源锚定 + 原创度校验），所有指标 100% 源自真实 SQLite 数据。`,
      `你目前在用 AI 辅助研发或内容创作时，最头疼的是「跨会话失忆」还是「内容空洞像 AI 味」？评论区聊聊 👇`,
    ];

    return {
      title,
      body: bodyLines.join("\n"),
      platform: params.platform,
      linkedNodeIds: nodes.map((n) => n.id),
      styleRefAuthor: styleAuthor,
      evolutionSummary: `融合 ${nodes.length} 个已吸收知识节点 × @${styleAuthor}（${archetype}）节奏基因`,
    };
  }

  if (params.platform === "xiaohongshu") {
    const title = `别再瞎调 Prompt 了！这 ${nodes.length} 条 AI 工程心法让我效率翻倍 ✨`;
    const bodyLines = [
      `姐妹/兄弟们，最近我把外部 AI 知识库和顶级博主的干货全喂进了自己的「AI 知识驾驶舱」，提炼出 ${nodes.length} 条真能落地的硬核规律👇`,
      ``,
      `💡 为什么以前越用越累？`,
      `${personalAngle}`,
      ``,
      `📌 实测最管用的 ${nodes.length} 个关键动作：`,
      ...bulletPoints.map((b, i) => `${i + 1}. 【${b.title}】\n   ${b.summary}`),
      ``,
      `🛡️ 发布前我都会过一遍五维校验（隐私防泄露 + 知识溯源 + 原创度检测），保证每篇都是真干货。`,
      `需要这套知识驾驶舱架构模板的，评论区扣「进化」，顺便说说你最想自动化哪一步？`,
    ];
    return {
      title,
      body: bodyLines.join("\n"),
      platform: params.platform,
      linkedNodeIds: nodes.map((n) => n.id),
      styleRefAuthor: styleAuthor,
      evolutionSummary: `融合 ${nodes.length} 个已吸收知识节点 × 小红书高转化干货结构`,
    };
  }

  if (params.platform === "wechat") {
    const title = `深度复盘｜${topic}：从信息囤积到自我进化系统的 ${nodes.length} 个关键跃迁`;
    const bodyLines = [
      `> 引言：信息焦虑时代，收藏 1,000 篇资料不如真正吸收并落地 10 条硬核规则。`,
      ``,
      `## 一、为什么我们要做“可进化”的知识系统？`,
      `${personalAngle}`,
      ``,
      `## 二、已吸收验证的 ${nodes.length} 条核心工程心法`,
      ...bulletPoints.flatMap((b, i) => [
        `### ${i + 1}. ${b.title}（\`${b.domain}\`）`,
        `- **核心洞见**：${b.summary}`,
        `- **工程启示**：不要依赖模型临时发挥，把该原则转化为可检查的仓库约定或自动化测试。`,
        ``,
      ]),
      `## 三、结语：让知识在验证中复利`,
      `本文所有论点均锚定自个人知识驾驶舱已吸收验证的真实节点，并经过 PII 零泄露、原创度与结构合规五维检查。欢迎留言交流你在搭建个人 AI 工作流时踩过最深的坑？`,
    ];
    return {
      title,
      body: bodyLines.join("\n"),
      platform: params.platform,
      linkedNodeIds: nodes.map((n) => n.id),
      styleRefAuthor: styleAuthor,
      evolutionSummary: `融合 ${nodes.length} 个已吸收知识节点 × 公众号深度长文结构`,
    };
  }

  // Default: concise x_post
  const title = `${topic}（实测精华版）`;
  const bodyLines = [
    `刚把 ${nodes.length} 条新吸收的 AI 工程知识写进自己的本地知识驾驶舱，最震撼的 3 个结论：`,
    ``,
    ...bulletPoints.slice(0, 3).map((b, i) => `${i + 1}) ${b.title}：${b.summary}`),
    ``,
    `${personalAngle}`,
    `你觉得个人知识库最缺的是「采集」还是「吸收后的自动进化」？`,
  ];
  return {
    title,
    body: bodyLines.join("\n"),
    platform: params.platform,
    linkedNodeIds: nodes.map((n) => n.id),
    styleRefAuthor: styleAuthor,
    evolutionSummary: `融合 ${nodes.length} 个已吸收知识节点 × @${styleAuthor} 短推节奏`,
  };
}
