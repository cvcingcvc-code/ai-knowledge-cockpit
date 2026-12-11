/**
 * Client-safe constants for the knowledge base.
 * No node:* imports here — this file is imported by client components.
 */

export const DOMAINS: { key: string; label: string }[] = [
  { key: "programming", label: "Python 与编程基础" },
  { key: "data", label: "NumPy / Pandas 数据处理" },
  { key: "math", label: "线性代数与概率统计" },
  { key: "ml", label: "机器学习" },
  { key: "dl", label: "深度学习" },
  { key: "pytorch", label: "PyTorch" },
  { key: "hardware", label: "GPU 与 CUDA" },
  { key: "transformer", label: "Transformer" },
  { key: "token", label: "Token 与 Embedding" },
  { key: "attention", label: "Attention" },
  { key: "rag", label: "RAG 与向量数据库" },
  { key: "training", label: "模型训练与微调" },
  { key: "inference", label: "模型量化与推理" },
  { key: "agent", label: "Agent 与工作流" },
  { key: "protocol", label: "MCP 与相关协议" },
  { key: "engineering", label: "AI 工程化" },
  { key: "business", label: "AI 商业应用" },
];

export const STATUS_LABELS: Record<string, string> = {
  todo: "待学习",
  learning: "学习中",
  learned: "已掌握",
  review: "需复习",
};

export const CONFIDENCE_LABELS: Record<string, string> = {
  unverified: "未核验",
  verified: "已核验",
  disputed: "存在争议",
};

export const RELATION_KINDS: { key: string; label: string }[] = [
  { key: "prerequisite", label: "前置" },
  { key: "related", label: "相关" },
  { key: "extends", label: "延伸" },
];

export function domainLabel(key: string) {
  return DOMAINS.find((d) => d.key === key)?.label ?? key;
}

export function statusLabel(key: string) {
  return STATUS_LABELS[key] ?? key;
}

export function confidenceLabel(key: string) {
  return CONFIDENCE_LABELS[key] ?? key;
}
