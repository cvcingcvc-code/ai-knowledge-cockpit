import type { SuggestedLink } from "./link";
import type { StructuredMeta } from "./structure";

export interface ScoreDimension {
  key:
    | "density"
    | "connectivity"
    | "novelty"
    | "verifiability"
    | "completeness"
    | "teaching_value";
  label: string;
  score: number;
  max: number;
  reason: string;
}

export interface ScoreResult {
  total: number;
  dimensions: ScoreDimension[];
}

export function scoreContent(params: {
  cleanedText: string;
  meta: StructuredMeta;
  links: SuggestedLink[];
  hasPiiWarn: boolean;
}): ScoreResult {
  const len = params.cleanedText.trim().length;
  const codeBlocks = (params.cleanedText.match(/```/g) ?? []).length / 2;
  const hasNumbers = /\d+(?:\.\d+)?%|\d+\.\d{2,}/.test(params.cleanedText);

  // 1. 信息密度 (0-20)
  const density =
    len >= 800 ? 18 : len >= 300 ? 14 : len >= 80 ? 10 : 5;
  const densityScore = Math.min(20, density + (codeBlocks >= 1 ? 2 : 0));

  // 2. 可关联度 (0-18)
  const topLinkScore = params.links[0]?.score ?? 0;
  const connectivityScore =
    params.links.length >= 3
      ? 16
      : params.links.length >= 1
      ? Math.round(10 + topLinkScore * 6)
      : 6;

  // 3. 新颖度 (0-16): 与现有节点重合度越低越新颖
  const noveltyScore =
    topLinkScore >= 0.85 ? 8 : topLinkScore >= 0.5 ? 12 : 15;

  // 4. 可验证性 (0-18)
  const verifiabilityScore = Math.min(
    18,
    4 +
      (params.meta.urls.length > 0 ? 7 : 0) +
      (hasNumbers ? 4 : 0) +
      (codeBlocks >= 1 ? 3 : 0)
  );

  // 5. 完整度 (0-14)
  const completenessScore = Math.min(
    14,
    4 +
      (params.meta.concepts.length >= 2 ? 6 : params.meta.concepts.length === 1 ? 3 : 0) +
      (params.meta.summary.length >= 20 ? 4 : 0) -
      (params.hasPiiWarn ? 2 : 0)
  );

  // 6. 教学价值 (0-14)
  const teachingSignal = /原理|步骤|实验|对比|类比|误区|示例|为什么|怎么做|example|step/i.test(
    params.cleanedText
  );
  const teachingScore = Math.min(
    14,
    6 + (teachingSignal ? 5 : 0) + (params.meta.tags[0] !== "general" ? 3 : 0)
  );

  const dimensions: ScoreDimension[] = [
    {
      key: "density",
      label: "信息密度",
      score: densityScore,
      max: 20,
      reason: `正文 ${len} 字符，代码块 ${Math.floor(codeBlocks)} 处`,
    },
    {
      key: "connectivity",
      label: "可关联度",
      score: connectivityScore,
      max: 18,
      reason: `匹配 ${params.links.length} 个现有知识点`,
    },
    {
      key: "novelty",
      label: "新颖度",
      score: noveltyScore,
      max: 16,
      reason: topLinkScore > 0 ? `最高节点相似度 ${topLinkScore}` : "知识库暂无高重合条目",
    },
    {
      key: "verifiability",
      label: "可验证性",
      score: verifiabilityScore,
      max: 18,
      reason: `含 ${params.meta.urls.length} 个来源链接${hasNumbers ? "、含实测数字" : ""}`,
    },
    {
      key: "completeness",
      label: "完整度",
      score: Math.max(0, completenessScore),
      max: 14,
      reason: `抽取 ${params.meta.concepts.length} 个标题结构${params.hasPiiWarn ? "（含敏感提醒）" : ""}`,
    },
    {
      key: "teaching_value",
      label: "教学价值",
      score: teachingScore,
      max: 14,
      reason: teachingSignal ? "包含原理/步骤/类比等教学信号" : "基础笔记，需补充教学案例",
    },
  ];

  const total = dimensions.reduce((sum, d) => sum + d.score, 0);
  return { total, dimensions };
}
