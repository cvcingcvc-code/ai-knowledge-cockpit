import path from "node:path";

export const SUPPORTED_EXTENSIONS = new Set([".md", ".markdown", ".txt", ".html", ".htm", ".json"]);

export interface ExtractResult {
  supported: boolean;
  ext: string;
  text: string;
  reason?: string;
}

function htmlToMarkdownLike(html: string): string {
  return html
    .replace(/<script[\s\S]*?<\/script>/gi, "")
    .replace(/<style[\s\S]*?<\/style>/gi, "")
    .replace(/<h1[^>]*>([\s\S]*?)<\/h1>/gi, "\n# $1\n")
    .replace(/<h2[^>]*>([\s\S]*?)<\/h2>/gi, "\n## $1\n")
    .replace(/<h3[^>]*>([\s\S]*?)<\/h3>/gi, "\n### $1\n")
    .replace(/<li[^>]*>([\s\S]*?)<\/li>/gi, "\n- $1")
    .replace(/<(?:p|div|br|tr)[^>]*>/gi, "\n")
    .replace(/<[^>]+>/g, "")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"');
}

export function extractContent(filename: string, rawBuffer: Buffer): ExtractResult {
  const ext = path.extname(filename).toLowerCase();
  if (!SUPPORTED_EXTENSIONS.has(ext)) {
    return {
      supported: false,
      ext: ext || "(none)",
      text: "",
      reason: `第一版暂不支持 ${ext || "未知"} 格式，已保留原件`,
    };
  }

  const rawText = rawBuffer.toString("utf8");
  if (ext === ".html" || ext === ".htm") {
    return { supported: true, ext, text: htmlToMarkdownLike(rawText) };
  }
  if (ext === ".json") {
    try {
      const parsed = JSON.parse(rawText);
      return { supported: true, ext, text: JSON.stringify(parsed, null, 2) };
    } catch {
      return { supported: true, ext, text: rawText };
    }
  }
  return { supported: true, ext, text: rawText };
}
