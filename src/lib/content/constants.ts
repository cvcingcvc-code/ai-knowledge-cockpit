/** Client-safe constants for content creation. No node:* imports. */

export const PLATFORMS: { key: string; label: string; hint: string }[] = [
  { key: "x_post", label: "X 短帖", hint: "280 字以内，一个观点 + 一个例子" },
  { key: "x_long", label: "X 长文", hint: "800-1500 字，完整论证" },
  { key: "x_thread", label: "X Thread", hint: "6-10 条，每条独立可读" },
  { key: "xhs", label: "小红书图文", hint: "标题党 + 分点 + 结尾互动" },
  { key: "video_script", label: "视频口播稿", hint: "60-90 秒，口语化" },
  { key: "image_prompt", label: "科普图绘制指令", hint: "版式 + 文案 + 配色" },
  { key: "tutorial", label: "教程文章", hint: "步骤 + 可复现 + 排错" },
  { key: "comment_reply", label: "评论区互动文案", hint: "简短、真诚、给下一步" },
  { key: "resource", label: "可下载实操资料", hint: "清单 / 模板 / 代码" },
];

export const STAGES: { key: string; label: string }[] = [
  { key: "idea", label: "原始想法" },
  { key: "research", label: "研究资料" },
  { key: "thesis", label: "核心观点" },
  { key: "hook", label: "钩子设计" },
  { key: "draft", label: "初稿" },
  { key: "fact_check", label: "事实核验" },
  { key: "review", label: "人工修改" },
  { key: "ready", label: "待发布" },
  { key: "published", label: "已发布" },
];

export function platformLabel(k: string) {
  return PLATFORMS.find((p) => p.key === k)?.label ?? k;
}

export function stageLabel(k: string) {
  return STAGES.find((s) => s.key === k)?.label ?? k;
}
