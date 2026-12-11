/**
 * Default public, allowed feed sources. All are openly published feeds
 * (RSS / official public endpoints). No login, paywall or scrape bypass.
 */
export interface SeedSource {
  name: string;
  url: string;
  kind: "rss" | "api" | "docs" | "manual";
  category: string;
}

export const DEFAULT_SOURCES: SeedSource[] = [
  { name: "Hugging Face Blog", url: "https://huggingface.co/blog/feed.xml", kind: "rss", category: "models" },
  { name: "Hugging Face 模型动态", url: "https://huggingface.co/blog/feed.xml?category=models", kind: "rss", category: "models" },
  { name: "arXiv cs.AI 最新论文", url: "http://export.arxiv.org/rss/cs.AI", kind: "rss", category: "paper" },
  { name: "arXiv cs.LG 机器学习", url: "http://export.arxiv.org/rss/cs.LG", kind: "rss", category: "paper" },
  { name: "arXiv cs.CL 计算语言学", url: "http://export.arxiv.org/rss/cs.CL", kind: "rss", category: "paper" },
  { name: "Google AI Blog", url: "https://blog.google/technology/ai/rss/", kind: "rss", category: "industry" },
  { name: "OpenAI News", url: "https://openai.com/news/rss.xml", kind: "rss", category: "industry" },
  { name: "PyTorch Blog", url: "https://pytorch.org/blog/feed/", kind: "rss", category: "engineering" },
  { name: "NVIDIA 技术博客", url: "https://blogs.nvidia.com/feed/", kind: "rss", category: "hardware" },
  { name: "GitHub Trending · Python", url: "https://mshibanami.github.io/GitHubTrendingRSS/daily/python.xml", kind: "rss", category: "opensource" },
  { name: "GitHub Trending · 全语言", url: "https://mshibanami.github.io/GitHubTrendingRSS/daily/all.xml", kind: "rss", category: "opensource" },
  { name: "Hacker News · AI", url: "https://hnrss.org/newest?q=AI+OR+LLM+OR+agent&count=40", kind: "rss", category: "community" },
  { name: "MIT Technology Review · AI", url: "https://www.technologyreview.com/topic/artificial-intelligence/feed", kind: "rss", category: "industry" },
  { name: "Simon Willison's Weblog", url: "https://simonwillison.net/atom/everything/", kind: "rss", category: "engineering" },
];

export const CATEGORY_LABELS: Record<string, string> = {
  models: "AI 模型与行业动态",
  opensource: "GitHub 开源项目",
  dataset: "Hugging Face 模型与数据集",
  paper: "arXiv 学术论文",
  agent: "AI 编程与 Agent",
  hardware: "GPU / CUDA / 算力",
  automation: "AI 自动化与商业应用",
  business: "AI 创业与变现案例",
  engineering: "AI 工程化",
  industry: "行业观察",
  community: "社区讨论",
  general: "综合",
};
