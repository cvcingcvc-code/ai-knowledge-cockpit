/** Client-safe constants for the inspiration inbox. */

export const KINDS: { key: string; label: string }[] = [
  { key: "thought", label: "零散想法" },
  { key: "link", label: "网页链接" },
  { key: "screenshot", label: "截图" },
  { key: "question", label: "评论区问题" },
  { key: "quote", label: "他人观点" },
  { key: "transcript", label: "语音转写" },
  { key: "business", label: "商业创意" },
];

export const INSPIRATION_STATUS: Record<string, string> = {
  inbox: "待处理",
  analyzing: "分析中",
  converted: "已转选题",
  archived: "已归档",
};

export function kindLabel(k: string) {
  return KINDS.find((x) => x.key === k)?.label ?? k;
}
