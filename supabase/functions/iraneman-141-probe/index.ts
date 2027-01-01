import "jsr:@supabase/functions-js/edge-runtime.d.ts";

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "GET, OPTIONS",
};

const BASE = "https://api.141.ir";
const URLS = {
  provinces: BASE + "/provinces",
  restrictions: BASE + "/api/news/traffic-restriction/show?page=1&per_page=50",
};

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body, null, 2), {
    status,
    headers: {
      ...CORS,
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "no-store",
    },
  });

async function readSource(url: string) {
  const started = Date.now();
  try {
    const response = await fetch(url, {
      method: "GET",
      redirect: "follow",
      signal: AbortSignal.timeout(15000),
      headers: {
        "Accept": "application/json, text/plain, */*",
        "Origin": "https://141.ir",
        "Referer": "https://141.ir/",
        "User-Agent": "Iraneman-141-Connectivity-Probe/1.0",
      },
    });
    const contentType = response.headers.get("content-type") || "";
    const text = await response.text();
    let payload: unknown = null;
    try { payload = JSON.parse(text); } catch { /* reported below */ }
    return {
      ok: response.ok,
      httpStatus: response.status,
      contentType,
      elapsedMs: Date.now() - started,
      payload,
      invalidJson: payload === null,
      responsePreview: payload === null ? text.slice(0, 500) : undefined,
    };
  } catch (error) {
    return {
      ok: false,
      httpStatus: 0,
      elapsedMs: Date.now() - started,
      error: error instanceof Error ? error.message : String(error),
    };
  }
}

function arrayAt(value: any, keys: string[]): any[] {
  let current = value;
  for (const key of keys) current = current?.[key];
  return Array.isArray(current) ? current : [];
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });
  if (req.method !== "GET") return json({ error: "method_not_allowed" }, 405);

  const [provincesResult, restrictionsResult] = await Promise.all([
    readSource(URLS.provinces),
    readSource(URLS.restrictions),
  ]);

  const provinces = arrayAt(provincesResult.payload, ["data", "provinces"]);
  const restrictions = arrayAt(restrictionsResult.payload, ["data"]);
  const restrictionRoot: any = restrictionsResult.payload ?? {};

  return json({
    probe: "iraneman-141-readonly",
    checkedAt: new Date().toISOString(),
    sources: {
      provinces: {
        url: URLS.provinces,
        ok: provincesResult.ok,
        httpStatus: provincesResult.httpStatus,
        elapsedMs: provincesResult.elapsedMs,
        contentType: provincesResult.contentType ?? null,
        count: provinces.length,
        sample: provinces.slice(0, 3).map((p: any) => ({
          id: p?.id ?? null,
          name_fa: p?.name_fa ?? null,
        })),
        error: provincesResult.error ?? null,
        responsePreview: provincesResult.responsePreview,
      },
      restrictions: {
        url: URLS.restrictions,
        ok: restrictionsResult.ok,
        httpStatus: restrictionsResult.httpStatus,
        elapsedMs: restrictionsResult.elapsedMs,
        contentType: restrictionsResult.contentType ?? null,
        count: restrictions.length,
        total: restrictionRoot?.total ?? restrictionRoot?.meta?.total ?? null,
        last_page: restrictionRoot?.last_page ?? restrictionRoot?.meta?.last_page ?? null,
        sample: restrictions.slice(0, 5).map((r: any) => ({
          id: r?.id ?? null,
          axis_name: r?.axis_name ?? null,
          province_fa: r?.province_fa ?? null,
          direction_fa: r?.direction_fa ?? null,
          blockade_cause_fa: r?.blockade_cause_fa ?? null,
          start_date_time: r?.start_date_time ?? null,
          end_date_time: r?.end_date_time ?? null,
          text: typeof r?.text === "string" ? r.text.slice(0, 350) : null,
        })),
        error: restrictionsResult.error ?? null,
        responsePreview: restrictionsResult.responsePreview,
      },
    },
    interpretation: {
      warning: "این آزمایش فقط دسترسی و شکل پاسخ API را بررسی می‌کند؛ وجود رکورد به‌تنهایی به معنی انسداد فعال نیست.",
      mapColorsEnabled: false,
    },
  });
});
