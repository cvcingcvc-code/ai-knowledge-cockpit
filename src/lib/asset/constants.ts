/** Client-safe constants for the asset library. */

export const ASSET_KINDS: { key: string; label: string }[] = [
  { key: "post", label: "历史帖子" },
  { key: "image", label: "科普图片" },
  { key: "script", label: "视频脚本" },
  { key: "prompt", label: "绘图提示词" },
  { key: "experiment", label: "技术实验" },
  { key: "code", label: "代码示例" },
  { key: "material", label: "教材" },
  { key: "doc", label: "研究资料" },
];

export function assetKindLabel(k: string) {
  return ASSET_KINDS.find((a) => a.key === k)?.label ?? k;
}
