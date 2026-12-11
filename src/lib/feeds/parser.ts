/**
 * Minimal RSS 2.0 / Atom / RDF parser.
 * Deliberately dependency-free: feeds are simple XML, and we only need the
 * handful of fields required by the intelligence center. Anything malformed is
 * skipped rather than crashing the run.
 */

export interface ParsedItem {
  title: string;
  url: string;
  summary: string;
  content: string;
  author: string;
  publishedAt: string | null;
}

function decodeEntities(s: string) {
  return s
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&#(\d+);/g, (_, n) => String.fromCharCode(Number(n)))
    .replace(/&amp;/g, "&");
}

function stripTags(html: string) {
  return decodeEntities(html)
    .replace(/<script[\s\S]*?<\/script>/gi, " ")
    .replace(/<style[\s\S]*?<\/style>/gi, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function pick(block: string, tags: string[]): string {
  for (const tag of tags) {
    const re = new RegExp(`<${tag}(?:\\s[^>]*)?>([\\s\\S]*?)</${tag}>`, "i");
    const m = block.match(re);
    if (m && m[1]) {
      const val = decodeEntities(m[1]).trim();
      if (val) return val;
    }
    // self-closing / attribute form: <link href="..."/>
    const attrRe = new RegExp(`<${tag}[^>]*href=["']([^"']+)["'][^>]*/?>`, "i");
    const am = block.match(attrRe);
    if (am && am[1]) return am[1].trim();
  }
  return "";
}

function toIso(raw: string): string | null {
  if (!raw) return null;
  const d = new Date(raw);
  if (Number.isNaN(d.getTime())) return null;
  return d.toISOString();
}

export function parseFeed(xml: string): { title: string; items: ParsedItem[] } {
  const feedTitle = stripTags(pick(xml, ["title"])).slice(0, 200);

  // RSS <item> and RDF <item>; Atom <entry>
  const blocks = [
    ...xml.matchAll(/<item[\s>][\s\S]*?<\/item>/gi),
    ...xml.matchAll(/<entry[\s>][\s\S]*?<\/entry>/gi),
  ].map((m) => m[0]);

  const items: ParsedItem[] = [];
  for (const block of blocks) {
    const title = stripTags(pick(block, ["title"])).trim();
    let url = pick(block, ["link", "guid", "id"]);
    if (url && !/^https?:\/\//i.test(url)) {
      // guid may be a plain id, ignore it
      url = "";
    }
    if (!url) {
      const alt = block.match(/<link[^>]*rel=["']alternate["'][^>]*href=["']([^"']+)["']/i);
      if (alt) url = alt[1];
    }
    if (!url) url = pick(block, ["feedburner:origLink", "atom:link"]);

    const rawSummary =
      pick(block, ["description", "summary"]) || pick(block, ["content:encoded"]) || "";
    const rawContent =
      pick(block, ["content:encoded", "content"]) || rawSummary;

    const summary = stripTags(rawSummary).slice(0, 1000);
    const content = stripTags(rawContent).slice(0, 8000);
    const author = stripTags(pick(block, ["dc:creator", "author", "name"])).slice(0, 120);
    const published =
      toIso(pick(block, ["pubDate", "published", "updated", "dc:date", "date"])) ?? null;

    if (!title || !url) continue;
    items.push({ title, url, summary, content, author, publishedAt: published });
  }

  return { title: feedTitle, items };
}
