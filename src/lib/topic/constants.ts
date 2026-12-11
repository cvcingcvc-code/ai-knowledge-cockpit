/** Client-safe constants for topic research. */

export const TOPIC_STATUS: Record<string, string> = {
  researching: "研究中",
  ready: "可开写",
  writing: "创作中",
  done: "已完成",
  dropped: "已放弃",
};

export interface ScoreDimension {
  key: string;
  label: string;
  hint: string;
  reverse?: boolean;
}

export const SCORE_DIMENSIONS: ScoreDimension[] = [
  { key: "score_timeliness", label: "时效性", hint: "越依赖近期事件越高" },
  { key: "score_usefulness", label: "实用价值", hint: "读者能否马上用上" },
  { key: "score_depth", label: "专业深度", hint: "能否体现专业积累" },
  { key: "score_accessibility", label: "普通人理解难度", hint: "越高越容易理解" },
  { key: "score_discussion", label: "讨论潜力", hint: "是否容易引发讨论" },
  { key: "score_originality", label: "原创程度", hint: "是否有自己的视角" },
  { key: "score_duplication", label: "内容重复风险", hint: "越高越危险", reverse: true },
  { key: "score_verification", label: "事实核验难度", hint: "越高越难核验", reverse: true },
];

/** Composite score — a creative reference only, never a reach promise. */
export function computeTopicScore(t: Record<string, unknown>) {
  const n = (k: string) => {
    const v = t[k];
    return typeof v === "number" ? v : 0;
  };
  const positive =
    n("score_timeliness") + n("score_usefulness") + n("score_depth") +
    n("score_accessibility") + n("score_discussion") + n("score_originality");
  const negative = n("score_duplication") + n("score_verification");
  const max = SCORE_DIMENSIONS.length * 5;
  return Math.round(((positive + (10 - negative)) / max) * 100);
}
