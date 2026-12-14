/**
 * Deterministic Style DNA analyzer for X / social posts.
 * Extracts repeatable structural hooks, rhythm, evidence density, and
 * generates a reusable creation blueprint without requiring an LLM API key.
 */

export type HookArchetype =
  | "contrarian_reveal"    // 反常识冲击 / 颠覆认知
  | "pain_to_remedy"       // 痛点直击 → 解法
  | "numbered_playbook"    // 数字清单 / 工具矩阵
  | "authority_signal"     // 大佬/官方背书
  | "story_arc";           // 个人经历反转

export interface StyleDna {
  archetype: HookArchetype;
  archetypeLabel: string;
  openingHook: string;
  closingCta: string;
  rhythm: {
    lineCount: number;
    avgLineChars: number;
    shortLineRatio: number; // % of lines <= 26 chars (punchy X readability)
    hasNumberedList: boolean;
    listItemCount: number;
  };
  evidence: {
    githubRepoCount: number;
    urlCount: number;
    numericClaimCount: number;
    authorityMentions: string[];
  };
  toneTags: string[];
  viralScore: number; // 0-100 structural strength score (never a reach guarantee)
  reusableBlueprint: string[];
}

const AUTHORITY_RE = /\b(Google|OpenAI|Anthropic|DeepMind|Karpathy|Addy Osmani|Meta|NVIDIA|GitHub|Hugging Face|Claude|Gemini|DeepSeek|Kimi)\b/gi;

export function analyzePostStyle(text: string): StyleDna {
  const normalized = text.replace(/\r\n?/g, "\n").trim();
  const lines = normalized
    .split("\n")
    .map((l) => l.trim())
    .filter((l) => l.length > 0);

  const openingHook = lines.slice(0, 2).join(" / ").slice(0, 110);
  const closingCta = lines.length > 1 ? lines[lines.length - 1].slice(0, 90) : "";

  const totalChars = lines.reduce((sum, l) => sum + l.length, 0);
  const avgLineChars = lines.length > 0 ? Math.round(totalChars / lines.length) : 0;
  const shortLines = lines.filter((l) => l.length <= 28).length;
  const shortLineRatio = lines.length > 0 ? Math.round((shortLines / lines.length) * 100) : 0;

  const listMatches = lines.filter((l) => /^(?:\d+\s*[\/.)、]|[①-⑩]|[-•*]\s)/.test(l));
  const hasNumberedList = listMatches.length >= 2;
  const listItemCount = listMatches.length;

  const urls = Array.from(new Set(normalized.match(/https?:\/\/[^\s)>"']+|github\.com\/[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+/gi) ?? []));
  const githubRepos = urls.filter((u) => /github\.com/i.test(u));
  const numericClaims = normalized.match(/\b\d+(?:\.\d+)?%|\b\d+(?:,\d{3})+|\d+\s*[个款项步年天小时倍kKmM★]/g) ?? [];

  const authSet = new Set<string>();
  let m: RegExpExecArray | null;
  AUTHORITY_RE.lastIndex = 0;
  while ((m = AUTHORITY_RE.exec(normalized)) !== null) {
    authSet.add(m[1]);
  }
  const authorityMentions = Array.from(authSet);

  // Determine primary hook archetype
  const firstThree = lines.slice(0, 3).join(" ");
  let archetype: HookArchetype = "story_arc";
  let archetypeLabel = "经验故事反转";

  if (/直到|才发现|其实|胡说八道|真相|错|颠覆|反常识|别再|stop|wrong|truth/i.test(firstThree)) {
    archetype = "contrarian_reveal";
    archetypeLabel = "反常识冲击钩子";
  } else if (hasNumberedList && /\d+\s*[个款步条项]/.test(firstThree)) {
    archetype = "numbered_playbook";
    archetypeLabel = "高密度数字清单";
  } else if (/怎么办|卡在|痛点|救命|解决|治这个病|焦虑|慢|贵/i.test(firstThree)) {
    archetype = "pain_to_remedy";
    archetypeLabel = "痛点直击 → 解法";
  } else if (authorityMentions.length > 0) {
    archetype = "authority_signal";
    archetypeLabel = "权威背书切入";
  }

  const toneTags: string[] = [];
  if (shortLineRatio >= 55) toneTags.push("短句呼吸感");
  if (hasNumberedList) toneTags.push(`结构化清单(${listItemCount}项)`);
  if (githubRepos.length > 0) toneTags.push(`硬核源码背书(${githubRepos.length}库)`);
  if (numericClaims.length >= 2) toneTags.push("量化数字锚点");
  if (/[？?]$/.test(closingCta)) toneTags.push("提问式收尾互动");
  if (authorityMentions.length > 0) toneTags.push(`热点借势:${authorityMentions.slice(0, 2).join("/")}`);
  if (toneTags.length === 0) toneTags.push("平实叙述体");

  // Structural clarity & hook strength score (0-100)
  const viralScore = Math.min(
    100,
    30 +
      (archetype === "contrarian_reveal" || archetype === "numbered_playbook" ? 18 : 12) +
      (shortLineRatio >= 50 ? 12 : 6) +
      (hasNumberedList ? 14 : 4) +
      Math.min(12, githubRepos.length * 4 + urls.length * 2) +
      Math.min(8, numericClaims.length * 3) +
      (/[？?]$/.test(closingCta) ? 6 : 0)
  );

  const reusableBlueprint = [
    `[Hook · 黄金前 2 行] 采用「${archetypeLabel}」：用 1-2 句短句抛反差结论（参考节奏：平均行长 ${avgLineChars} 字）`,
    `[Core · 一句话原则] 用 1 句大白话点透底层本质（避免术语堆砌）`,
    hasNumberedList
      ? `[Body · ${Math.max(3, Math.min(7, listItemCount))} 步/项清单] 每项固定“名称 + 一句话人话价值 + 可验证链接/数字”`
      : `[Body · 证据拆解] 补充 2-3 个可验证数据点、源码链接或亲测对比截图`,
    `[Visual · 视觉配图] 搭配 1 张 4:5 浅色工程信息图或 15s 60fps 真实数据驾驶舱视频`,
    `[CTA · 互动收尾] ${/[？?]$/.test(closingCta) ? "用低门槛选择式提问收尾，引导评论区站队/讨论" : "加 1 句开放式提问或行动指引拉高收藏与回复"}`,
  ];

  return {
    archetype,
    archetypeLabel,
    openingHook,
    closingCta,
    rhythm: {
      lineCount: lines.length,
      avgLineChars,
      shortLineRatio,
      hasNumberedList,
      listItemCount,
    },
    evidence: {
      githubRepoCount: githubRepos.length,
      urlCount: urls.length,
      numericClaimCount: numericClaims.length,
      authorityMentions,
    },
    toneTags,
    viralScore,
    reusableBlueprint,
  };
}

export interface RemixDraftInput {
  styleSourceAuthor: string;
  styleDna: StyleDna;
  topicTitle: string;
  knowledgePoints: Array<{ title: string; oneLiner: string; sourceRef?: string | null }>;
  platform: "x_thread" | "x_post" | "xhs";
}

/**
 * Deterministically combines a reference Style DNA + absorbed knowledge points
 * into a ready-to-polish original draft scaffold (never copies reference text).
 */
export function composeRemixedDraft(input: RemixDraftInput): {
  title: string;
  hook: string;
  body: string;
} {
  const { styleDna, topicTitle, knowledgePoints, styleSourceAuthor, platform } = input;
  const pts = knowledgePoints.slice(0, 6);
  const count = pts.length || 3;

  const hook =
    styleDna.archetype === "contrarian_reveal"
      ? `很多人学「${topicTitle}」越学越乱，直到我把这 ${count} 个核心节点串成真实数据流，才发现之前全是碎片拼凑。`
      : styleDna.archetype === "pain_to_remedy"
      ? `做「${topicTitle}」最容易卡在“看了很多却串不起来”——这 ${count} 个已验证模块，直接打通从输入到产出的闭环。`
      : `花了一周把「${topicTitle}」拆成 ${count} 个可验证的知识点，每条都有清晰原理与实操边界：`;

  const itemsText =
    pts.length > 0
      ? pts
          .map(
            (p, idx) =>
              `${idx + 1}/${pts.length} · ${p.title}\n${p.oneLiner || "待补充你自己的实测理解与生活类比。"}${
                p.sourceRef ? `\n来源溯源：${p.sourceRef}` : ""
              }`
          )
          .join("\n\n")
      : `1/3 · 核心原理\n用生活类比讲清楚为什么需要它。\n\n2/3 · 实操验证\n贴上你真实跑出来的数字或截图。\n\n3/3 · 边界与避坑\n说明什么时候不该用它。`;

  const cta =
    platform === "xhs"
      ? `你在实践「${topicTitle}」时最卡壳的是哪一步？评论区告诉我，下期专门拆解！`
      : `以上 ${count} 个模块你最想先深挖哪一个？欢迎在评论区聊聊你的真实踩坑。`;

  const body = [
    `> 参考风格骨架：@${styleSourceAuthor || "style-ref"}（${styleDna.archetypeLabel} · 结构分 ${styleDna.viralScore}/100 · 仅复用节奏结构，内容 100% 原创自你吸收的知识库）`,
    "",
    hook,
    "",
    "核心一句话：不搬运二手概念，用真实可验证的链路沉淀长期资产。",
    "",
    itemsText,
    "",
    cta,
  ].join("\n");

  return {
    title: `${topicTitle}（参考 @${styleSourceAuthor || "爆款"} ${styleDna.archetypeLabel} 结构）`,
    hook,
    body,
  };
}
