import crypto from "node:crypto";
import { all, one, run } from "@/db";
import { cleanText } from "@/lib/pipeline/clean";
import { scanPii } from "@/lib/pipeline/pii";
import { safeJsonParse } from "@/lib/safe-json";
import { parseFeed } from "@/lib/feeds/parser";
import { emitEvent, finishRun, startRun } from "@/lib/telemetry/emit";
import { analyzePostStyle, composeRemixedDraft, type StyleDna } from "./style-analyzer";
import { createContent } from "@/lib/content/service";

export interface XWatchSource {
  id: number;
  handle: string;
  label: string;
  feed_url: string;
  category: string;
  enabled: number;
  last_synced_at: string | null;
  last_status: string | null;
  created_at: string;
}

export interface XPostRow {
  id: number;
  tweet_id: string;
  author_handle: string;
  author_name: string;
  url: string;
  text: string;
  metrics_json: string;
  extracted_urls_json: string;
  style_dna_json: string;
  tags: string;
  relevance_score: number;
  status: string;
  collected_at: string;
  created_at: string;
}

export interface ParsedXUrl {
  handle: string;
  tweetId: string;
  canonicalUrl: string;
}

const AI_SIGNAL_RE = /\b(ai|llm|agent|mcp|rag|gemini|claude|openai|gpt|github|skill|prompt|python|cursor|antigravity|deepseek|kimi|karpathy)\b|大模型|智能体|开源|知识库|工作流|提示词|自动化/gi;

export function parseXPostUrl(inputUrl: string): ParsedXUrl | null {
  const m = inputUrl.trim().match(/(?:x\.com|twitter\.com)\/([A-Za-z0-9_]{1,20})\/status\/(\d{6,25})/i);
  if (!m) return null;
  return {
    handle: m[1],
    tweetId: m[2],
    canonicalUrl: `https://x.com/${m[1]}/status/${m[2]}`,
  };
}

export function extractExternalUrls(text: string): string[] {
  const raw = text.match(/https?:\/\/[^\s)>"']+|github\.com\/[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+/gi) ?? [];
  return Array.from(
    new Set(
      raw.map((u) => (u.startsWith("http") ? u : `https://${u}`)).filter((u) => !/t\.co\//i.test(u))
    )
  ).slice(0, 15);
}

export function computeAiRelevanceScore(text: string, dna: StyleDna): number {
  const matches = text.match(AI_SIGNAL_RE) ?? [];
  const uniqueHits = new Set(matches.map((x) => x.toLowerCase())).size;
  const repoBonus = dna.evidence.githubRepoCount * 8;
  return Math.min(100, Math.round(dna.viralScore * 0.55 + Math.min(35, uniqueHits * 7) + Math.min(15, repoBonus)));
}

export function listXWatchSources(): XWatchSource[] {
  return all<XWatchSource>(`SELECT * FROM x_watch_sources ORDER BY id DESC`);
}

export function addXWatchSource(input: {
  handle: string;
  label?: string;
  feed_url?: string;
  category?: string;
}): XWatchSource {
  const cleanHandle = input.handle.trim().replace(/^@/, "");
  if (!/^[A-Za-z0-9_]{1,25}$/.test(cleanHandle)) {
    throw new Error("无效的 X 用户名（仅允许字母、数字与下划线）");
  }
  const feedUrl = (input.feed_url ?? "").trim();
  if (feedUrl && !/^https?:\/\//i.test(feedUrl)) {
    throw new Error("公开 RSS 源地址必须以 http:// 或 https:// 开头");
  }
  run(
    `INSERT INTO x_watch_sources (handle, label, feed_url, category)
     VALUES (?, ?, ?, ?)
     ON CONFLICT(handle) DO UPDATE SET
       label = CASE WHEN excluded.label != '' THEN excluded.label ELSE x_watch_sources.label END,
       feed_url = CASE WHEN excluded.feed_url != '' THEN excluded.feed_url ELSE x_watch_sources.feed_url END,
       category = excluded.category`,
    [cleanHandle, (input.label ?? "").trim() || `@${cleanHandle}`, feedUrl, input.category || "ai"]
  );
  return one<XWatchSource>(`SELECT * FROM x_watch_sources WHERE handle = ?`, [cleanHandle])!;
}

export function listXPosts(params: { status?: string; q?: string; limit?: number } = {}): XPostRow[] {
  const where: string[] = [];
  const args: unknown[] = [];
  if (params.status && params.status !== "all") {
    where.push("status = ?");
    args.push(params.status);
  }
  if (params.q?.trim()) {
    where.push("(text LIKE ? OR author_handle LIKE ? OR tags LIKE ?)");
    const like = `%${params.q.trim()}%`;
    args.push(like, like, like);
  }
  args.push(Math.min(200, Math.max(1, params.limit ?? 60)));
  return all<XPostRow>(
    `SELECT * FROM x_posts ${where.length ? "WHERE " + where.join(" AND ") : ""}
     ORDER BY relevance_score DESC, id DESC LIMIT ?`,
    args
  );
}

export function updateXPostStatus(id: number, status: "collected" | "starred" | "archived") {
  return run(`UPDATE x_posts SET status = ? WHERE id = ?`, [status, id]).changes;
}

export function ingestXPostRecord(params: {
  tweetId?: string;
  authorHandle: string;
  authorName?: string;
  url?: string;
  text: string;
  metrics?: Record<string, number>;
  existingRunId?: number;
}) {
  const ownsRun = !params.existingRunId;
  const runId = params.existingRunId ?? startRun("x_collect", "manual");
  const rawText = params.text.trim();
  if (!rawText) throw new Error("帖子正文不能为空");

  const tweetId =
    params.tweetId?.trim() ||
    `manual-${crypto.createHash("sha1").update(rawText).digest("hex").slice(0, 14)}`;
  const handle = params.authorHandle.trim().replace(/^@/, "") || "unknown";
  const bytesIn = new TextEncoder().encode(rawText).length;
  const itemRef = `x:${tweetId}`;

  try {
    emitEvent(runId, {
      stage: "INGEST",
      status: "start",
      itemRef,
      source: `x:@${handle}`,
      bytesIn,
      message: `ingest X @${handle} (${bytesIn} B)`,
    });

    const existing = one<XPostRow>(`SELECT * FROM x_posts WHERE tweet_id = ?`, [tweetId]);
    if (existing) {
      emitEvent(runId, {
        stage: "DEDUP",
        status: "dropped",
        itemRef,
        source: `x:@${handle}`,
        bytesIn,
        bytesOut: 0,
        message: `DROPPED duplicate X post ${tweetId}`,
      });
      if (ownsRun) finishRun(runId, "succeeded");
      return { ok: true, duplicate: true, runId, post: existing, styleDna: safeJsonParse<StyleDna>(existing.style_dna_json, analyzePostStyle(existing.text)) };
    }

    emitEvent(runId, {
      stage: "DEDUP",
      status: "kept",
      itemRef,
      source: `x:@${handle}`,
      bytesIn,
      message: `KEPT new X post ${tweetId}`,
    });

    const cleaned = cleanText(rawText);
    emitEvent(runId, {
      stage: "CLEAN",
      status: "ok",
      itemRef,
      source: `x:@${handle}`,
      bytesIn: cleaned.bytesIn,
      bytesOut: cleaned.bytesOut,
      message: `clean X post ${cleaned.bytesIn}B -> ${cleaned.bytesOut}B (-${cleaned.savedPct}%)`,
    });

    const pii = scanPii(cleaned.cleaned);
    if (pii.blocked) {
      emitEvent(runId, {
        stage: "PII_GATE",
        status: "blocked",
        itemRef,
        source: `x:@${handle}`,
        message: `BLOCKED high-risk PII in X post ${tweetId}`,
      });
      if (ownsRun) finishRun(runId, "partial");
      return { ok: false, blocked: true, runId, post: null, message: "检测到高危敏感信息，已拦截" };
    }
    emitEvent(runId, {
      stage: "PII_GATE",
      status: pii.hasWarn ? "warn" : "ok",
      itemRef,
      source: `x:@${handle}`,
      message: pii.hasWarn ? `PII warn count=${pii.findings.length}` : `PII gate clear`,
    });

    const styleDna = analyzePostStyle(cleaned.cleaned);
    const extractedUrls = extractExternalUrls(cleaned.cleaned);
    const relevance = computeAiRelevanceScore(cleaned.cleaned, styleDna);
    const tags = Array.from(new Set([styleDna.archetype, ...styleDna.toneTags.slice(0, 3)])).join(",");

    emitEvent(runId, {
      stage: "STRUCTURE",
      status: "ok",
      itemRef,
      source: `x:@${handle}`,
      message: `Style DNA: ${styleDna.archetypeLabel} · hooks/list=${styleDna.rhythm.listItemCount} · repos=${styleDna.evidence.githubRepoCount}`,
    });
    emitEvent(runId, {
      stage: "SCORE",
      status: "ok",
      itemRef,
      source: `x:@${handle}`,
      message: `X value score ${relevance}/100 (style ${styleDna.viralScore})`,
    });

    const ins = run(
      `INSERT INTO x_posts
        (tweet_id, author_handle, author_name, url, text, metrics_json, extracted_urls_json, style_dna_json, tags, relevance_score, status)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'collected')`,
      [
        tweetId,
        handle,
        params.authorName?.trim() || `@${handle}`,
        params.url?.trim() || `https://x.com/${handle}/status/${tweetId}`,
        cleaned.cleaned.trim(),
        JSON.stringify(params.metrics ?? {}),
        JSON.stringify(extractedUrls),
        JSON.stringify(styleDna),
        tags,
        relevance,
      ]
    );
    const post = one<XPostRow>(`SELECT * FROM x_posts WHERE id = ?`, [Number(ins.lastInsertRowid)])!;

    emitEvent(runId, {
      stage: "COMMIT",
      status: "ok",
      itemRef: `x_post:${post.id}`,
      source: `x:@${handle}`,
      message: `COMMIT x_post:${post.id} (@${handle} · ${styleDna.archetypeLabel} · ${relevance}pts)`,
    });

    if (ownsRun) finishRun(runId, "succeeded");
    return { ok: true, duplicate: false, runId, post, styleDna };
  } catch (err) {
    emitEvent(runId, {
      stage: "ERROR",
      status: "error",
      itemRef,
      source: `x:@${handle}`,
      message: `ERROR ${err instanceof Error ? err.message : String(err)}`,
    });
    if (ownsRun) finishRun(runId, "failed");
    throw err;
  }
}

/**
 * Fetches a public X post via public JSON/oEmbed endpoints (never bypasses login/anti-bot walls).
 */
export async function collectPublicXPostByUrl(inputUrl: string) {
  const parsed = parseXPostUrl(inputUrl);
  if (!parsed) {
    throw new Error("请提供合法的 X 帖子链接（例如 https://x.com/user/status/123456...）");
  }

  let text = "";
  let authorName = `@${parsed.handle}`;
  let metrics: Record<string, number> = {};

  // Channel 1: public FxTwitter JSON metadata API
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 10_000);
    const res = await fetch(
      `https://api.fxtwitter.com/${parsed.handle}/status/${parsed.tweetId}`,
      {
        headers: { "User-Agent": "AI-Knowledge-Cockpit/0.3 (public-metadata-reader)" },
        signal: controller.signal,
      }
    );
    clearTimeout(timer);
    if (res.ok) {
      const data = (await res.json()) as {
        tweet?: {
          text?: string;
          author?: { name?: string };
          likes?: number;
          retweets?: number;
          replies?: number;
          views?: number;
        };
      };
      if (data.tweet?.text) {
        text = data.tweet.text;
        authorName = data.tweet.author?.name || authorName;
        metrics = {
          likes: Number(data.tweet.likes ?? 0),
          reposts: Number(data.tweet.retweets ?? 0),
          replies: Number(data.tweet.replies ?? 0),
          views: Number(data.tweet.views ?? 0),
        };
      }
    }
  } catch {
    /* fallback to official oEmbed */
  }

  // Channel 2: official X publish oEmbed endpoint fallback
  if (!text) {
    try {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 10_000);
      const res = await fetch(
        `https://publish.twitter.com/oembed?url=${encodeURIComponent(parsed.canonicalUrl)}&omit_script=true`,
        { signal: controller.signal }
      );
      clearTimeout(timer);
      if (res.ok) {
        const data = (await res.json()) as { html?: string; author_name?: string };
        if (data.html) {
          text = data.html
            .replace(/<br\s*\/?>/gi, "\n")
            .replace(/<[^>]+>/g, "")
            .replace(/&amp;/g, "&")
            .replace(/&lt;/g, "<")
            .replace(/&gt;/g, ">")
            .replace(/&quot;/g, '"')
            .trim();
          authorName = data.author_name || authorName;
        }
      }
    } catch {
      /* handled below */
    }
  }

  if (!text) {
    throw new Error(
      "无法通过公开接口获取该帖子（可能是私密账号、受限帖子或当前网络不可达）。请改用“粘贴帖子原文”导入。"
    );
  }

  return ingestXPostRecord({
    tweetId: parsed.tweetId,
    authorHandle: parsed.handle,
    authorName,
    url: parsed.canonicalUrl,
    text,
    metrics,
  });
}

/**
 * Polls enabled X watch sources that have a public RSS bridge URL configured.
 */
export async function syncAllXWatchSources() {
  const sources = all<XWatchSource>(
    `SELECT * FROM x_watch_sources WHERE enabled = 1 AND feed_url != '' ORDER BY id ASC`
  );
  const runId = startRun("x_collect", "schedule");
  let inserted = 0;
  let dropped = 0;
  let errors = 0;

  for (const src of sources) {
    try {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 15_000);
      const res = await fetch(src.feed_url, {
        headers: { "User-Agent": "AI-Knowledge-Cockpit/0.3" },
        signal: controller.signal,
      });
      clearTimeout(timer);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const xml = await res.text();
      const parsed = parseFeed(xml);
      for (const item of parsed.items.slice(0, 15)) {
        const urlInfo = parseXPostUrl(item.url);
        const body = [item.title, item.summary].filter(Boolean).join("\n\n").trim();
        if (!body) continue;
        const out = ingestXPostRecord({
          tweetId: urlInfo?.tweetId,
          authorHandle: urlInfo?.handle ?? src.handle,
          authorName: src.label || `@${src.handle}`,
          url: item.url,
          text: body,
          existingRunId: runId,
        });
        if (out.duplicate) dropped++;
        else if (out.ok) inserted++;
      }
      run(`UPDATE x_watch_sources SET last_synced_at = datetime('now'), last_status = 'ok' WHERE id = ?`, [src.id]);
    } catch (err) {
      errors++;
      const msg = err instanceof Error ? err.message : String(err);
      run(`UPDATE x_watch_sources SET last_synced_at = datetime('now'), last_status = ? WHERE id = ?`, [`err: ${msg.slice(0, 80)}`, src.id]);
      emitEvent(runId, {
        stage: "ERROR",
        status: "error",
        source: `x:@${src.handle}`,
        message: `sync @${src.handle} failed: ${msg}`,
      });
    }
  }

  finishRun(runId, errors > 0 ? (inserted > 0 ? "partial" : "failed") : "succeeded");
  return { ok: true, runId, sourcesChecked: sources.length, inserted, dropped, errors };
}

export function createRemixContentFromStyle(params: {
  xPostId: number;
  topicTitle: string;
  knowledgeNodeIds: number[];
  platform?: "x_thread" | "x_post" | "xhs";
}) {
  const post = one<XPostRow>(`SELECT * FROM x_posts WHERE id = ?`, [params.xPostId]);
  if (!post) throw new Error("参考 X 帖子不存在");
  const styleDna = safeJsonParse<StyleDna>(post.style_dna_json, analyzePostStyle(post.text));

  const nodes = params.knowledgeNodeIds.length
    ? all<{ title: string; one_liner: string; source_ref: string | null }>(
        `SELECT title, one_liner, source_ref FROM knowledge_nodes WHERE id IN (${params.knowledgeNodeIds
          .map(() => "?")
          .join(",")})`,
        params.knowledgeNodeIds
      )
    : [];

  const platform = params.platform ?? "x_thread";
  const draft = composeRemixedDraft({
    styleSourceAuthor: post.author_handle,
    styleDna,
    topicTitle: params.topicTitle.trim() || "AI 实战拆解",
    knowledgePoints: nodes.map((n) => ({
      title: n.title,
      oneLiner: n.one_liner,
      sourceRef: n.source_ref,
    })),
    platform,
  });

  const contentId = createContent({
    title: draft.title,
    platform,
    stage: "draft",
    hook: draft.hook,
    body: draft.body,
  });
  return { contentId, draft };
}
