import "jsr:@supabase/functions-js/edge-runtime.d.ts";

const SOURCES = [
  { id: "irna", name: "ایرنا", url: "https://www.irna.ir/rss", site: "https://www.irna.ir" },
  { id: "isna", name: "ایسنا", url: "https://www.isna.ir/rss", site: "https://www.isna.ir" },
  { id: "mehr", name: "خبرگزاری مهر", url: "https://www.mehrnews.com/rss", site: "https://www.mehrnews.com" },
  { id: "tasnim", name: "خبرگزاری تسنیم", url: "https://www.tasnimnews.com/fa/rss", site: "https://www.tasnimnews.com" },
  { id: "yjc", name: "باشگاه خبرنگاران جوان", url: "https://www.yjc.ir/fa/rss/allnews", site: "https://www.yjc.ir" }
] as const;

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "GET, OPTIONS"
};

function decodeXml(value: string): string {
  return value
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1")
    .replace(/<[^>]*>/g, " ")
    .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n)))
    .replace(/&#x([\da-f]+);/gi, (_, n) => String.fromCodePoint(parseInt(n, 16)))
    .replace(/&nbsp;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&quot;/gi, '"')
    .replace(/&apos;|&#39;/gi, "'")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/\s+/g, " ")
    .trim();
}

function tagValue(block: string, names: string[]): string {
  for (const name of names) {
    const escaped = name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    const re = new RegExp("<(?:[\\w.-]+:)?"+escaped+"\\b[^>]*>([\\s\\S]*?)<\\/(?:[\\w.-]+:)?"+escaped+"\\s*>", "i");
    const match = block.match(re);
    if (match?.[1]) return match[1].trim();
  }
  return "";
}

function linkValue(block: string, site: string): string {
  const atom = block.match(/<(?:[\w.-]+:)?link\b([^>]*)\/?\s*>/i);
  const href = atom?.[1]?.match(/\bhref\s*=\s*["']([^"']+)["']/i)?.[1];
  const raw = href || tagValue(block, ["link"]) || tagValue(block, ["guid", "id"]);
  if (!raw) return "";
  try { return new URL(decodeXml(raw), site).toString(); } catch { return ""; }
}

function category(title: string, description: string): string {
  const s = (title + " " + description).toLowerCase();
  if (/ورزش|فوتبال|والیبال|بسکتبال|تیم ملی|لیگ برتر|کشتی|المپیک/.test(s)) return "ورزش";
  if (/اقتصاد|بورس|بانک|دلار|ارز|طلا|سکه|تورم|بازار|نفت|خودرو|مسکن/.test(s)) return "اقتصاد";
  if (/فناوری|هوش مصنوعی|اینترنت|مخابرات|دانشگاه|پژوهش|علمی|فضا|ربات/.test(s)) return "فناوری";
  if (/فرهنگ|هنر|سینما|کتاب|موسیقی|تئاتر|میراث|گردشگری/.test(s)) return "فرهنگ";
  if (/حادثه|تصادف|آتش.?سوزی|زلزله|سیل|هواشناسی|سلامت|درمان|اجتماعی/.test(s)) return "جامعه";
  if (/استان|شهرداری|شهرستان|روستا|استاندار/.test(s)) return "استان‌ها";
  if (/سیاست|مجلس|دولت|وزیر|رئیس.?جمهور|انتخابات|دیپلماسی|وزارت|سخنگو/.test(s)) return "سیاست";
  return "عمومی";
}

function parseFeed(xml: string, source: typeof SOURCES[number]) {
  const blocks = [...xml.matchAll(/<(?:[\w.-]+:)?(?:item|entry)\b[^>]*>[\s\S]*?<\/(?:[\w.-]+:)?(?:item|entry)\s*>/gi)]
    .map(match => match[0]).slice(0, 40);
  if (!blocks.length) throw new Error("no_rss_items_in_response");
  return blocks.map(block => {
    const title = decodeXml(tagValue(block, ["title"]));
    const url = linkValue(block, source.site);
    const summary = decodeXml(tagValue(block, ["description", "summary", "content:encoded", "content"])).slice(0, 520);
    const rawDate = decodeXml(tagValue(block, ["pubDate", "published", "updated", "date", "dc:date"]));
    const parsedDate = rawDate ? Date.parse(rawDate) : NaN;
    if (!title || !/^https?:\/\//i.test(url)) return null;
    return {
      id: source.id + ":" + url,
      title,
      summary,
      url,
      source: source.name,
      sourceId: source.id,
      sourceSite: source.site,
      publishedAt: Number.isFinite(parsedDate) ? new Date(parsedDate).toISOString() : null,
      category: category(title, summary)
    };
  }).filter(Boolean);
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });
  if (req.method !== "GET") return new Response(JSON.stringify({ error: "method_not_allowed" }), {
    status: 405, headers: { ...CORS, "Content-Type": "application/json" }
  });

  const results = await Promise.all(SOURCES.map(async source => {
    try {
      const response = await fetch(source.url, {
        headers: {
          "User-Agent": "Mozilla/5.0 (compatible; IranemanNews/1.1; +https://sasepo77-prog.github.io/iraneman/)",
          "Accept": "application/rss+xml, application/atom+xml, application/xml, text/xml, */*"
        },
        signal: AbortSignal.timeout(12000),
        redirect: "follow"
      });
      if (!response.ok) throw new Error("http_" + response.status);
      const xml = await response.text();
      const items = parseFeed(xml, source);
      return { source: source.id, ok: true, count: items.length, items };
    } catch (error) {
      const message = String(error).slice(0, 180);
      console.error("[iraneman-news] source failed", source.id, message);
      return { source: source.id, ok: false, count: 0, items: [], error: message };
    }
  }));

  const items = results.flatMap(result => result.items)
    .sort((a, b) => (Date.parse(b.publishedAt || "") || 0) - (Date.parse(a.publishedAt || "") || 0))
    .slice(0, 120);

  return new Response(JSON.stringify({
    items,
    sources: results.map(({ source, ok, count, error }) => ({ source, ok, count, error: error || null })),
    fetchedAt: new Date().toISOString()
  }), {
    headers: {
      ...CORS,
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "no-store, no-cache, must-revalidate, max-age=0"
    }
  });
});
