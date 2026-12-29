import "jsr:@supabase/functions-js/edge-runtime.d.ts";

const SOURCES = [
  { id: "irna", name: "ایرنا", url: "https://www.irna.ir/rss", site: "https://www.irna.ir" },
  { id: "isna", name: "ایسنا", url: "https://www.isna.ir/rss", site: "https://www.isna.ir" },
  { id: "mehr", name: "خبرگزاری مهر", url: "https://www.mehrnews.com/rss", site: "https://www.mehrnews.com" },
  { id: "tasnim", name: "خبرگزاری تسنیم", url: "https://www.tasnimnews.ir/fa/rss/feed/0/8/0/%D9%85%D9%87%D9%85%D8%AA%D8%B1%DB%8C%D9%86-%D8%A7%D8%AE%D8%A8%D8%A7%D8%B1-%D8%AA%D8%B3%D9%86%DB%8C%D9%85", site: "https://www.tasnimnews.ir" },
  { id: "yjc", name: "باشگاه خبرنگاران جوان", url: "https://www.yjc.ir/fa/rss/allnews", site: "https://www.yjc.ir" },
  { id: "tabnak", name: "تابناک", url: "https://www.tabnak.ir/fa/rss/allnews", site: "https://www.tabnak.ir" },
  { id: "khabaronline", name: "خبرآنلاین", url: "https://www.khabaronline.ir/rss", site: "https://www.khabaronline.ir" },
  { id: "asriran", name: "عصر ایران", url: "https://www.asriran.com/fa/rss/allnews", site: "https://www.asriran.com" },
  { id: "hamshahri", name: "همشهری آنلاین", url: "https://www.hamshahrionline.ir/rss", site: "https://www.hamshahrionline.ir" },
  { id: "irib", name: "خبرگزاری صداوسیما", url: "https://www.irib-news.ir/fa/rss/allnews", site: "https://www.irib-news.ir" },
  { id: "shana", name: "شانا", url: "https://www.shana.ir/rss", site: "https://www.shana.ir" },
  { id: "ilna", name: "خبرگزاری ایلنا", url: "https://www.ilna.ir/feeds/", site: "https://www.ilna.ir" },
  { id: "aftabnews", name: "آفتاب‌نیوز", url: "https://aftabnews.ir/fa/rss/allnews", site: "https://aftabnews.ir" },
  { id: "mashregh", name: "مشرق‌نیوز", url: "https://www.mashreghnews.ir/rss", site: "https://www.mashreghnews.ir" },
  { id: "mizan", name: "میزان آنلاین", url: "https://www.mizanonline.ir/fa/rss/allnews", site: "https://www.mizanonline.ir" }
] as const;

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "GET, OPTIONS"
};
const PROJECT_URL = Deno.env.get("SUPABASE_URL") || "https://zadjawdzjuzhkfhmcpyb.supabase.co";

function adminKey(): { key: string; legacyJwt: boolean } | null {
  const secretJson = Deno.env.get("SUPABASE_SECRET_KEYS");
  if (secretJson) {
    try {
      const keys = JSON.parse(secretJson);
      if (keys.default) return { key: keys.default, legacyJwt: false };
    } catch { /* fall through to legacy key */ }
  }
  const legacy = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  return legacy ? { key: legacy, legacyJwt: true } : null;
}

function adminHeaders(prefer?: string): Record<string, string> | null {
  const auth = adminKey();
  if (!auth) return null;
  const headers: Record<string, string> = { apikey: auth.key, "Content-Type": "application/json" };
  if (auth.legacyJwt) headers.Authorization = "Bearer " + auth.key;
  if (prefer) headers.Prefer = prefer;
  return headers;
}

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
    const escaped = name.replace(/[.*+?^$()|[\]\\]/g, "\\$&");
    const re = new RegExp("<(?:[\\w.-]+:)?" + escaped + "\\b[^>]*>([\\s\\S]*?)<\\/(?:[\\w.-]+:)?" + escaped + "\\s*>", "i");
    const match = block.match(re);
    if (match?.[1]) return match[1].trim();
  }
  return "";
}

function imageValue(block: string, site: string): string {
  const candidates: string[] = [];
  const add = (value: string | undefined) => {
    if (!value) return;
    const cleaned = decodeXml(value).trim();
    if (cleaned) candidates.push(cleaned);
  };
  const attr = (tag: string, name: string) =>
    tag.match(new RegExp("\\b" + name + "\\s*=\\s*[\"']([^\"']+)[\"']", "i"))?.[1];

  for (const match of block.matchAll(/<(?:[\w.-]+:)?(?:content|thumbnail)\b[^>]*>/gi)) {
    const tag = match[0];
    const type = attr(tag, "type") || "";
    const url = attr(tag, "url") || attr(tag, "href");
    if (!type || /image/i.test(type) || /(?:jpg|jpeg|png|webp|gif)(?:[?#]|$)/i.test(url || "")) add(url);
  }
  for (const match of block.matchAll(/<enclosure\b[^>]*>/gi)) {
    const tag = match[0], type = attr(tag, "type") || "";
    if (/image/i.test(type)) add(attr(tag, "url"));
  }
  for (const match of block.matchAll(/<img\b[^>]*>/gi)) {
    const tag = match[0];
    add(attr(tag, "src") || attr(tag, "data-src") || attr(tag, "data-original"));
  }

  for (const candidate of candidates) {
    try {
      const url = new URL(candidate, site);
      if (url.protocol === "https:" || url.protocol === "http:") return url.toString();
    } catch { /* ignore malformed or unsafe image URLs */ }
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
    .map(match => match[0]).slice(0, 60);
  if (!blocks.length) throw new Error("no_rss_items_in_response");
  return blocks.map(block => {
    const title = decodeXml(tagValue(block, ["title"]));
    const url = linkValue(block, source.site);
    const summary = decodeXml(tagValue(block, ["description", "summary", "content:encoded", "content"])).slice(0, 700);
    const imageUrl = imageValue(block, source.site);
    const rawDate = decodeXml(tagValue(block, ["pubDate", "published", "updated", "date", "dc:date"]));
    const parsedDate = rawDate ? Date.parse(rawDate) : NaN;
    if (!title || !/^https?:\/\//i.test(url)) return null;
    return {
      id: source.id + ":" + url, sourceId: source.id, source: source.name,
      sourceSite: source.site, title, summary, url, imageUrl,
      category: category(title, summary),
      publishedAt: Number.isFinite(parsedDate) ? new Date(parsedDate).toISOString() : null
    };
  }).filter(Boolean);
}

async function rest(path: string, init: RequestInit = {}) {
  const baseHeaders = adminHeaders();
  if (!baseHeaders) throw new Error("archive_admin_key_missing");
  const headers = { ...baseHeaders, ...((init.headers || {}) as Record<string, string>) };
  const response = await fetch(PROJECT_URL + "/rest/v1/" + path, { ...init, headers });
  if (!response.ok) throw new Error("archive_http_" + response.status + ":" + (await response.text()).slice(0, 160));
  return response;
}

async function persist(items: any[], results: any[]) {
  if (!adminHeaders()) return { enabled: false, saved: 0 };
  let saved = 0;
  if (items.length) {
    const rows = items.map(item => ({
      id: item.id, source_id: item.sourceId, source_name: item.source,
      title: item.title, summary: item.summary, url: item.url, image_url: item.imageUrl || null,
      category: item.category, published_at: item.publishedAt, fetched_at: new Date().toISOString()
    }));
    await rest("iraneman_news_articles?on_conflict=id", {
      method: "POST",
      headers: { Prefer: "resolution=merge-duplicates,return=minimal" },
      body: JSON.stringify(rows)
    });
    saved = rows.length;
  }
  const now = new Date().toISOString();
  const successfulHealthRows = results.filter(result => result.ok).map(result => ({
    source_id: result.source, source_name: result.name, feed_url: result.feedUrl,
    enabled: true, last_checked_at: now, last_success_at: now,
    last_item_count: result.count, response_time_ms: result.durationMs,
    last_error: null
  }));
  const failedHealthRows = results.filter(result => !result.ok).map(result => ({
    source_id: result.source, source_name: result.name, feed_url: result.feedUrl,
    enabled: true, last_checked_at: now,
    last_item_count: result.count, response_time_ms: result.durationMs,
    last_error: result.error || "unknown_source_error"
  }));
  const healthUpsert = (rows: any[]) => rest("iraneman_news_source_health?on_conflict=source_id", {
    method: "POST",
    headers: { Prefer: "resolution=merge-duplicates,return=minimal" },
    body: JSON.stringify(rows)
  });
  // PostgREST requires identical object keys in each bulk JSON payload.
  // Keep successful and failed rows separate so a failed feed never erases its last_success_at.
  if (successfulHealthRows.length) await healthUpsert(successfulHealthRows);
  if (failedHealthRows.length) await healthUpsert(failedHealthRows);
  const cutoff = new Date(Date.now() - 30 * 86400000).toISOString();
  await rest("iraneman_news_articles?published_at=lt." + encodeURIComponent(cutoff), {
    method: "DELETE", headers: { Prefer: "return=minimal" }
  });
  await rest("iraneman_news_articles?published_at=is.null&fetched_at=lt." + encodeURIComponent(cutoff), {
    method: "DELETE", headers: { Prefer: "return=minimal" }
  });
  return { enabled: true, saved };
}

async function readArchive() {
  const response = await rest("iraneman_news_articles?select=id,source_id,source_name,title,summary,url,image_url,category,published_at&order=published_at.desc.nullslast&limit=500");
  const rows = await response.json();
  return rows.map((row: any) => ({
    id: row.id, sourceId: row.source_id, source: row.source_name,
    title: row.title, summary: row.summary, url: row.url, imageUrl: row.image_url || null,
    category: row.category, publishedAt: row.published_at
  }));
}

async function readHealth() {
  const response = await rest("iraneman_news_source_health?select=source_id,source_name,last_checked_at,last_success_at,last_item_count,response_time_ms,last_error&order=source_name.asc");
  return await response.json();
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });
  if (req.method !== "GET") return new Response(JSON.stringify({ error: "method_not_allowed" }), {
    status: 405, headers: { ...CORS, "Content-Type": "application/json" }
  });

  let allowRefresh = true;
  try {
    if (adminHeaders()) {
      const claim = await rest("rpc/claim_iraneman_news_refresh", { method: "POST", body: "{}" });
      allowRefresh = await claim.json();
    }
  } catch (error) {
    console.error("[iraneman-news] refresh throttle unavailable", String(error));
  }

  if (!allowRefresh) {
    try {
      const [archived, health] = await Promise.all([readArchive(), readHealth()]);
      return new Response(JSON.stringify({
        items: archived.slice(0, 500),
        sources: health.map((row: any) => ({
          sourceId: row.source_id, name: row.source_name, ok: !row.last_error,
          count: row.last_item_count, durationMs: row.response_time_ms,
          lastCheckedAt: row.last_checked_at, lastSuccessAt: row.last_success_at,
          error: row.last_error
        })),
        archive: { enabled: true, saved: 0, count: archived.length },
        fetchedAt: new Date().toISOString(),
        refreshThrottled: true
      }), {
        headers: { ...CORS, "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store, no-cache, must-revalidate, max-age=0" }
      });
    } catch (error) {
      console.error("[iraneman-news] throttled archive read failed", String(error));
    }
  }

  const results = await Promise.all(SOURCES.map(async source => {
    const started = Date.now();
    try {
      const response = await fetch(source.url, {
        headers: {
          "User-Agent": "Mozilla/5.0 (compatible; IranemanNews/2.0; +https://sasepo77-prog.github.io/iraneman/)",
          "Accept": "application/rss+xml, application/atom+xml, application/xml, text/xml, */*"
        },
        signal: AbortSignal.timeout(12000), redirect: "follow"
      });
      if (!response.ok) throw new Error("http_" + response.status);
      const xml = await response.text();
      const items = parseFeed(xml, source);
      return { source: source.id, name: source.name, feedUrl: source.url, ok: true, count: items.length, items, durationMs: Date.now() - started };
    } catch (error) {
      const message = String(error).slice(0, 180);
      console.error("[iraneman-news] source failed", source.id, message);
      return { source: source.id, name: source.name, feedUrl: source.url, ok: false, count: 0, items: [], error: message, durationMs: Date.now() - started };
    }
  }));

  const freshItems = results.flatMap(result => result.items);
  let items = freshItems;
  let archive = { enabled: false, saved: 0, count: 0 };
  let sourceHealth: any[] = results.map(result => ({
    sourceId: result.source, name: result.name, ok: result.ok,
    count: result.count, durationMs: result.durationMs, error: result.error || null
  }));
  try {
    const persisted = await persist(freshItems, results);
    const [archived, health] = await Promise.all([readArchive(), readHealth()]);
    items = archived;
    archive = { enabled: persisted.enabled, saved: persisted.saved, count: archived.length };
    sourceHealth = health.map((row: any) => {
      const current = results.find(result => result.source === row.source_id);
      return {
        sourceId: row.source_id, name: row.source_name,
        ok: current ? current.ok : !row.last_error,
        count: current ? current.count : row.last_item_count,
        durationMs: current ? current.durationMs : row.response_time_ms,
        lastCheckedAt: row.last_checked_at, lastSuccessAt: row.last_success_at,
        error: current ? current.error || null : row.last_error
      };
    });
  } catch (error) {
    console.error("[iraneman-news] archive unavailable", String(error));
  }

  items.sort((a: any, b: any) => (Date.parse(b.publishedAt || "") || 0) - (Date.parse(a.publishedAt || "") || 0));
  return new Response(JSON.stringify({
    items: items.slice(0, 500), sources: sourceHealth,
    archive, fetchedAt: new Date().toISOString()
  }), {
    headers: {
      ...CORS, "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "no-store, no-cache, must-revalidate, max-age=0"
    }
  });
});
