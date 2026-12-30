import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { load } from "npm:cheerio@1.0.0";

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "GET, OPTIONS"
};
const ALLOWED_HOSTS = new Set([
  "irna.ir","isna.ir","mehrnews.com","tasnimnews.ir","yjc.ir","tabnak.ir",
  "khabaronline.ir","asriran.com","hamshahrionline.ir","irib-news.ir",
  "shana.ir","ilna.ir","aftabnews.ir","mashreghnews.ir","mizanonline.ir"
]);
const cache = new Map<string, { at: number; value: unknown }>();
const json = (data: unknown, status = 200) => new Response(JSON.stringify(data), {
  status, headers: { ...CORS, "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" }
});
function allowed(url: URL) {
  return url.protocol === "https:" && [...ALLOWED_HOSTS].some(host => url.hostname === host || url.hostname.endsWith("." + host));
}
function cleanText(value: string) {
  return value.replace(/\u00a0/g, " ").replace(/[ \t]+/g, " ").replace(/\s*\n\s*/g, "\n").trim();
}
async function fetchPage(initial: URL) {
  let current = initial;
  for (let i = 0; i < 5; i++) {
    if (!allowed(current)) throw new Error("redirect_host_not_allowed");
    const response = await fetch(current, {
      redirect: "manual", signal: AbortSignal.timeout(14000),
      headers: {
        "User-Agent": "Mozilla/5.0 (compatible; IranemanReader/1.0; +https://sasepo77-prog.github.io/iraneman/)",
        "Accept": "text/html,application/xhtml+xml"
      }
    });
    if ([301,302,303,307,308].includes(response.status)) {
      const location = response.headers.get("location");
      if (!location) throw new Error("redirect_location_missing");
      current = new URL(location, current);
      continue;
    }
    if (!response.ok) throw new Error("source_http_" + response.status);
    const type = response.headers.get("content-type") || "";
    if (!/text\/html|application\/xhtml\+xml/i.test(type)) throw new Error("source_not_html");
    if (Number(response.headers.get("content-length") || 0) > 2_000_000) throw new Error("source_page_too_large");
    const html = await response.text();
    if (html.length > 2_000_000) throw new Error("source_page_too_large");
    return { html, finalUrl: current.href };
  }
  throw new Error("too_many_redirects");
}
function extract(html: string, url: string) {
  const $ = load(html);
  const title = cleanText($('meta[property="og:title"]').attr("content") || $("h1").first().text() || $("title").text());
  const description = cleanText($('meta[name="description"]').attr("content") || $('meta[property="og:description"]').attr("content") || "");
  const publishedAt = cleanText($('meta[property="article:published_time"]').attr("content") || $('meta[name="pubdate"]').attr("content") || "");
  const author = cleanText($('meta[name="author"]').attr("content") || $('[rel="author"]').first().text() || "");
  const selectors = [
    '[itemprop="articleBody"]', "article", ".article-body", ".news-text",
    ".news-content", ".content-body", ".story-body", ".story", "#newsText", ".body", "main"
  ];
  let best: string[] = [];
  let bestScore = 0;
  for (const selector of selectors) {
    $(selector).each((_, node) => {
      const root = $(node).clone();
      root.find("script,style,noscript,nav,header,footer,aside,form,button,iframe,svg,.related,.related-news,.tags,.share,.advertisement,.ads,.comment,.comments,.breadcrumb,.social").remove();
      const paragraphs = root.find("p").toArray().map(p => cleanText($(p).text())).filter(p => p.length >= 28);
      const score = paragraphs.reduce((sum, p) => sum + p.length, 0) + paragraphs.length * 45;
      if (score > bestScore) { bestScore = score; best = paragraphs; }
    });
  }
  if (bestScore < 300) {
    const root = $("body").clone();
    root.find("script,style,noscript,nav,header,footer,aside,form,button,iframe,svg,.related,.related-news,.tags,.share,.advertisement,.ads,.comment,.comments,.breadcrumb,.social").remove();
    best = root.find("p").toArray().map(p => cleanText($(p).text())).filter(p => p.length >= 40);
  }
  const paragraphs: string[] = [];
  const seen = new Set<string>();
  for (const paragraph of best) {
    const key = paragraph.replace(/\s+/g, " ");
    if (!seen.has(key)) { seen.add(key); paragraphs.push(key); }
  }
  const characterCount = paragraphs.join("\n\n").length;
  if (characterCount < 300) throw new Error("article_text_unavailable");
  return { title, description, author, publishedAt, paragraphs, characterCount, url };
}
Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });
  if (req.method !== "GET") return json({ error: "method_not_allowed" }, 405);
  const raw = new URL(req.url).searchParams.get("url") || "";
  if (!raw || raw.length > 2048) return json({ error: "invalid_url" }, 400);
  let url: URL;
  try { url = new URL(raw); } catch { return json({ error: "invalid_url" }, 400); }
  if (!allowed(url)) return json({ error: "source_not_allowed" }, 403);
  const cached = cache.get(url.href);
  if (cached && Date.now() - cached.at < 15 * 60_000) return json(cached.value);
  try {
    const page = await fetchPage(url);
    const result = extract(page.html, page.finalUrl);
    cache.set(url.href, { at: Date.now(), value: result });
    return json(result);
  } catch (error) {
    const message = String(error instanceof Error ? error.message : error);
    return json({ error: message, message: "متن کامل این خبر از صفحهٔ رسانه قابل استخراج نیست." }, message === "article_text_unavailable" ? 422 : 502);
  }
});
