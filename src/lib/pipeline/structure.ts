function baseNameWithoutExt(name: string): string {
  const leaf = name.split(/[\\/]/).pop() ?? name;
  const dot = leaf.lastIndexOf(".");
  return dot > 0 ? leaf.slice(0, dot) : leaf;
}

export interface StructuredMeta {
  title: string;
  source: string;
  origin: string;
  tags: string[];
  confidence: "unverified" | "verified";
  sha256: string;
  ingested_at: string;
  concepts: string[];
  summary: string;
  urls: string[];
}

export interface StructureResult {
  meta: StructuredMeta;
  markdownWithFrontmatter: string;
}

const DOMAIN_KEYWORDS: Array<{ tag: string; re: RegExp }> = [
  { tag: "agent", re: /\b(?:agent|mcp|tool[- ]?use|workflow|subagent)\b|智能体|工作流/i },
  { tag: "llm", re: /\b(?:llm|gpt|gemini|claude|transformer|attention|token)\b|大模型/i },
  { tag: "training", re: /\b(?:gradient|loss|backprop|lora|fine[- ]?tune|overfitting)\b|梯度|损失|过拟合|训练/i },
  { tag: "rag", re: /\b(?:rag|embedding|vector|fts5|retrieval)\b|检索|知识图谱/i },
  { tag: "coding", re: /\b(?:python|typescript|next\.js|sqlite|github|cli)\b|代码|编程/i },
  { tag: "safety", re: /\b(?:pii|security|sandbox|privacy|eval)\b|隐私|安全|评测/i },
];

export function structureContent(params: {
  cleanedText: string;
  originalName: string;
  origin: string;
  source: string;
  sha256: string;
  confidence?: "unverified" | "verified";
}): StructureResult {
  const lines = params.cleanedText.split("\n");
  const headings: string[] = [];
  for (const line of lines) {
    const m = line.match(/^#{1,2}\s+(.+)$/);
    if (m) {
      const h = m[1].trim();
      if (h && !headings.includes(h)) headings.push(h);
    }
  }

  const fallbackTitle = baseNameWithoutExt(params.originalName) || "未命名文档";
  const title = headings[0] || lines.find((l) => l.trim().length >= 4)?.trim().slice(0, 60) || fallbackTitle;
  const concepts = headings.slice(0, 8);

  const tags: string[] = [];
  for (const rule of DOMAIN_KEYWORDS) {
    if (rule.re.test(params.cleanedText)) tags.push(rule.tag);
  }
  if (tags.length === 0) tags.push("general");

  const urls = Array.from(new Set(params.cleanedText.match(/https?:\/\/[^\s)>"']+/g) ?? [])).slice(0, 10);

  const summaryLine =
    lines.find((l) => {
      const t = l.trim();
      return t.length >= 16 && !t.startsWith("#") && !t.startsWith("---") && !t.startsWith("```");
    }) ?? "";
  const summary = summaryLine.trim().slice(0, 180);

  const ingested_at = new Date().toISOString();
  const confidence = params.confidence ?? "unverified";

  const meta: StructuredMeta = {
    title,
    source: params.source,
    origin: params.origin,
    tags,
    confidence,
    sha256: params.sha256,
    ingested_at,
    concepts,
    summary,
    urls,
  };

  // Avoid double frontmatter if cleanedText already starts with ---
  const body = params.cleanedText.startsWith("---\n")
    ? params.cleanedText
    : [
        "---",
        `title: "${title.replace(/"/g, '\\"')}"`,
        `source: "${params.source.replace(/"/g, '\\"')}"`,
        `origin: "${params.origin}"`,
        `tags: [${tags.map((t) => `"${t}"`).join(", ")}]`,
        `confidence: "${confidence}"`,
        `sha256: "${params.sha256}"`,
        `ingested_at: "${ingested_at}"`,
        "---",
        "",
        params.cleanedText,
      ].join("\n");

  return { meta, markdownWithFrontmatter: body };
}
