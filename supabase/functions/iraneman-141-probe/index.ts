import "jsr:@supabase/functions-js/edge-runtime.d.ts";

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "GET, OPTIONS",
};
const BASE = "https://api.141.ir";
const PROVINCES_URL = BASE + "/provinces";
const RESTRICTIONS_URL = BASE + "/api/news/traffic-restriction/show";
const PAGE_SIZE = 50;
const MAX_PAGES = 20;
const POSSIBLE_ACTIVE_MAX_AGE_HOURS = 72;
const FALLBACK_PROVINCES = ["آذربایجان شرقی","آذربایجان غربی","اردبیل","اصفهان","البرز","ایلام","بوشهر","تهران","چهارمحال و بختیاری","خراسان جنوبی","خراسان رضوی","خراسان شمالی","خوزستان","زنجان","سمنان","سیستان و بلوچستان","فارس","قزوین","قم","کردستان","کرمان","کرمانشاه","کهگیلویه و بویراحمد","گلستان","گیلان","لرستان","مازندران","مرکزی","هرمزگان","همدان","یزد"].map((name_fa, index) => ({ id: index + 1, name_fa }));

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body, null, 2), {
    status,
    headers: { ...CORS, "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" },
  });

function normalizeFa(value: unknown): string {
  return String(value ?? "")
    .replace(/[يى]/g, "ی").replace(/ك/g, "ک")
    .replace(/[\u064B-\u065F\u0670]/g, "")
    .replace(/[\u200c\u200f\u200e]/g, " ")
    .replace(/[ـ]/g, "")
    .replace(/[۰-۹]/g, (d) => String("۰۱۲۳۴۵۶۷۸۹".indexOf(d)))
    .replace(/[٠-٩]/g, (d) => String("٠١٢٣٤٥٦٧٨٩".indexOf(d)))
    .replace(/[()\[\]،,؛;ــ]/g, " ")
    .replace(/\s+/g, " ").trim().toLocaleLowerCase("fa");
}
function parseIranDate(value: unknown): number | null {
  if (typeof value !== "string" || !value.trim()) return null;
  const raw = value.trim().replace(/[۰-۹]/g, (d) => String("۰۱۲۳۴۵۶۷۸۹".indexOf(d)));
  // The 141 API timestamps are local Iran wall-clock values without an offset.
  const iso = raw.includes("T") ? raw : raw.replace(" ", "T");
  const withZone = /(?:Z|[+\-]\d\d:\d\d)$/.test(iso) ? iso : iso + "+03:30";
  const ms = Date.parse(withZone);
  return Number.isFinite(ms) ? ms : null;
}
function arrayAt(value: any, keys: string[]): any[] {
  let current = value;
  for (const key of keys) current = current?.[key];
  return Array.isArray(current) ? current : [];
}
function extractProvinceRows(payload: any): any[] {
  return arrayAt(payload, ["data", "provinces"]).length
    ? arrayAt(payload, ["data", "provinces"])
    : Array.isArray(payload?.provinces) ? payload.provinces : [];
}
function extractRestrictionRows(payload: any): any[] {
  if (Array.isArray(payload?.data)) return payload.data;
  if (Array.isArray(payload?.data?.data)) return payload.data.data;
  if (Array.isArray(payload?.restrictions)) return payload.restrictions;
  return [];
}
function isExplicitClosure(record: any): boolean {
  const text = normalizeFa([record?.axis_name, record?.text, record?.blockade_cause_fa].join(" "));
  const strong = [
    "انسداد", "مسدود می باشد", "مسدود است", "تردد امکان پذیر نمی باشد",
    "امکان تردد وجود ندارد", "راه بسته است", "بسته می باشد",
  ];
  return strong.some((phrase) => text.includes(normalizeFa(phrase)));
}
function isNonFullClosure(record: any): boolean {
  const text = normalizeFa([record?.axis_name, record?.text, record?.blockade_cause_fa].join(" "));
  const signals = [
    "محدودیت تردد", "محدودیت های ترافیکی", "یک طرفه", "ترافیک سنگین",
    "کارگاه", "عملیات راهسازی", "施工", "تردد با کندی",
  ];
  return signals.some((phrase) => text.includes(normalizeFa(phrase)));
}
function classify(record: any, now: number) {
  const startMs = parseIranDate(record?.start_date_time);
  const endMs = parseIranDate(record?.end_date_time);
  const explicitClosure = isExplicitClosure(record);
  const excludedAsNonFullClosure = isNonFullClosure(record);
  let status: "confirmed_active" | "possibly_active" | "expired" | "scheduled" | "unknown" | "not_full_closure" = "unknown";
  let reason = "برای تأیید وضعیت انسداد، داده کافی وجود ندارد.";

  if (excludedAsNonFullClosure) {
    status = "not_full_closure";
    reason = "این رکورد محدودیت ترافیکی یا عملیات کارگاهی است، نه انسداد کامل.";
  } else if (endMs !== null && endMs <= now) {
    status = "expired";
    reason = "زمان پایان ثبت‌شده سپری شده است.";
  } else if (startMs !== null && startMs > now) {
    status = "scheduled";
    reason = "زمان شروع انسداد هنوز فرا نرسیده است.";
  } else if (explicitClosure && startMs !== null && endMs !== null && startMs <= now && endMs > now) {
    status = "confirmed_active";
    reason = "متن صریح انسداد دارد و بازه زمانی شروع تا پایان، اکنون را پوشش می‌دهد.";
  } else if (explicitClosure && startMs !== null && startMs <= now && endMs === null) {
    const ageHours = (now - startMs) / 3600000;
    if (ageHours <= POSSIBLE_ACTIVE_MAX_AGE_HOURS) {
      status = "possibly_active";
      reason = "شروع انسداد تازه است اما زمان پایان ثبت نشده؛ برای جلوگیری از اعلام قطعی، خاکستری نمایش داده شود.";
    } else {
      status = "unknown";
      reason = "رکورد انسداد قدیمی است و زمان پایان ندارد؛ فعال بودن آن قابل تأیید نیست.";
    }
  } else if (!explicitClosure) {
    status = "unknown";
    reason = "عبارت صریح و قابل اتکای انسداد کامل در متن رکورد پیدا نشد.";
  }

  return {
    status, reason, explicitClosure, excludedAsNonFullClosure,
    startMs, endMs,
    ageHours: startMs === null ? null : Math.round(((now - startMs) / 3600000) * 10) / 10,
  };
}
async function readJson(url: string) {
  const started = Date.now();
  try {
    const response = await fetch(url, {
      method: "GET", redirect: "follow", signal: AbortSignal.timeout(15000),
      headers: {
        "Accept": "application/json, text/plain, */*",
        "Origin": "https://141.ir", "Referer": "https://141.ir/",
        "User-Agent": "Iraneman-141-RoadStatus/2.0",
      },
    });
    const bodyText = await response.text();
    let payload: any = null;
    try { payload = JSON.parse(bodyText); } catch { /* invalid JSON handled below */ }
    return {
      ok: response.ok && payload !== null,
      httpStatus: response.status,
      elapsedMs: Date.now() - started,
      contentType: response.headers.get("content-type") || "",
      payload,
      error: payload === null ? "پاسخ منبع JSON معتبر نیست." : null,
    };
  } catch (error) {
    return {
      ok: false, httpStatus: 0, elapsedMs: Date.now() - started, contentType: "",
      payload: null, error: error instanceof Error ? error.message : String(error),
    };
  }
}
async function readAllRestrictions() {
  const all: any[] = [];
  let total: number | null = null;
  let lastPage: number | null = null;
  const pagesFetched: number[] = [];
  for (let page = 1; page <= MAX_PAGES; page++) {
    const result = await readJson(`${RESTRICTIONS_URL}?page=${page}&per_page=${PAGE_SIZE}`);
    if (!result.ok) return { ok: false, rows: all, total, lastPage, pagesFetched, error: result.error || `HTTP ${result.httpStatus}`, elapsedMs: result.elapsedMs };
    const rows = extractRestrictionRows(result.payload);
    if (page === 1) {
      const root = result.payload ?? {};
      total = Number.isFinite(Number(root.total ?? root.meta?.total)) ? Number(root.total ?? root.meta?.total) : null;
      lastPage = Number.isFinite(Number(root.last_page ?? root.meta?.last_page)) ? Number(root.last_page ?? root.meta?.last_page) : null;
    }
    all.push(...rows);
    pagesFetched.push(page);
    const expectedLast = lastPage ?? (total !== null ? Math.max(1, Math.ceil(total / PAGE_SIZE)) : null);
    if (rows.length === 0 || (expectedLast !== null && page >= expectedLast) || rows.length < PAGE_SIZE) {
      return { ok: true, rows: all, total, lastPage: expectedLast, pagesFetched, error: null, elapsedMs: result.elapsedMs };
    }
  }
  return { ok: false, rows: all, total, lastPage, pagesFetched, error: "حداکثر تعداد صفحات دریافت شد؛ کامل بودن داده قابل تأیید نیست.", elapsedMs: 0 };
}
function firstString(record: any, keys: string[]): string | null {
  for (const key of keys) {
    const value = record?.[key];
    if (typeof value === "string" && value.trim()) return value.trim();
  }
  return null;
}
function alternativeRoute(record: any): string | null {
  return firstString(record, [
    "alternative_route_fa", "alternative_route", "alternate_route_fa", "alternate_route",
    "detour_route_fa", "detour_route", "alternative_axis_name", "suggested_route_fa",
    "replacement_route_fa", "route_alternative_fa", "alternative_path_fa",
  ]);
}
function makeProvinceStatus(provinces: any[], records: any[], sourceOk: boolean, provincesOk: boolean, now: number) {
  const groups = new Map<string, any[]>();
  for (const row of records) {
    const key = normalizeFa(row?.province_fa);
    if (!key) continue;
    const list = groups.get(key) ?? [];
    list.push(row);
    groups.set(key, list);
  }
  return provinces.map((province: any) => {
    const name = String(province?.name_fa ?? "").trim();
    const key = normalizeFa(name);
    const provinceRecords = groups.get(key) ?? [];
    const classified = provinceRecords.map((record) => ({ record, result: classify(record, now) }));
    const confirmed = classified.filter((item) => item.result.status === "confirmed_active");
    const possible = classified.filter((item) => item.result.status === "possibly_active");
    const unknown = classified.filter((item) => item.result.status === "unknown");
    let status: "open_no_confirmed_closure" | "confirmed_closure" | "uncertain" = "open_no_confirmed_closure";
    let color = "green";
    if (!sourceOk) { status = "uncertain"; color = "gray"; }
    else if (confirmed.length) { status = "confirmed_closure"; color = "red"; }
    else if (possible.length || unknown.length) { status = "uncertain"; color = "gray"; }
    return {
      provinceId: province?.id ?? null,
      province: name,
      provinceNameSource: provincesOk ? "141_api" : "static_fallback",
      normalizedProvince: key,
      svgColor: color,
      status,
      counts: {
        totalRecords: provinceRecords.length,
        confirmedActive: confirmed.length,
        possiblyActive: possible.length,
        expired: classified.filter((x) => x.result.status === "expired").length,
        scheduled: classified.filter((x) => x.result.status === "scheduled").length,
        unknown: unknown.length,
        nonFullClosure: classified.filter((x) => x.result.status === "not_full_closure").length,
      },
      closures: classified.filter((x) => ["confirmed_active", "possibly_active", "unknown"].includes(x.result.status)).map(({ record, result }) => ({
        id: record?.id ?? null,
        road: record?.axis_name ?? null,
        direction: record?.direction_fa ?? null,
        cause: record?.blockade_cause_fa ?? null,
        alternativeRoute: alternativeRoute(record),
        startDateTime: record?.start_date_time ?? null,
        endDateTime: record?.end_date_time ?? null,
        status: result.status,
        reason: result.reason,
        text: typeof record?.text === "string" ? record.text : null,
      })),
    };
  });
}
Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });
  if (req.method !== "GET") return json({ error: "method_not_allowed" }, 405);

  const checkedAt = new Date();
  const now = checkedAt.getTime();
  const [provinceResult, restrictionResult] = await Promise.all([
    readJson(PROVINCES_URL),
    readAllRestrictions(),
  ]);
  const provinces = extractProvinceRows(provinceResult.payload);
  const provincesOk = provinceResult.ok && provinces.length === 31;
  const restrictionsOk = restrictionResult.ok;
  const dataReady = provincesOk && restrictionsOk;
  const provinceRowsForMap = provincesOk ? provinces : FALLBACK_PROVINCES;
  const provinceStatus = makeProvinceStatus(provinceRowsForMap, restrictionResult.rows, dataReady, provincesOk, now);

  const recordDetails = restrictionResult.rows.map((record: any) => {
    const result = classify(record, now);
    return {
      id: record?.id ?? null,
      province: record?.province_fa ?? null,
      normalizedProvince: normalizeFa(record?.province_fa),
      road: record?.axis_name ?? null,
      direction: record?.direction_fa ?? null,
      cause: record?.blockade_cause_fa ?? null,
      alternativeRoute: alternativeRoute(record),
      startDateTime: record?.start_date_time ?? null,
      endDateTime: record?.end_date_time ?? null,
      status: result.status,
      reason: result.reason,
      ageHours: result.ageHours,
      text: typeof record?.text === "string" ? record.text : null,
    };
  });

  const summary = {
    provinces: provinceStatus.length,
    red: provinceStatus.filter((p) => p.svgColor === "red").length,
    green: provinceStatus.filter((p) => p.svgColor === "green").length,
    gray: provinceStatus.filter((p) => p.svgColor === "gray").length,
    confirmedActiveRecords: recordDetails.filter((r) => r.status === "confirmed_active").length,
    possiblyActiveRecords: recordDetails.filter((r) => r.status === "possibly_active").length,
    expiredRecords: recordDetails.filter((r) => r.status === "expired").length,
    unknownRecords: recordDetails.filter((r) => r.status === "unknown").length,
    excludedNonFullClosureRecords: recordDetails.filter((r) => r.status === "not_full_closure").length,
  };

  return json({
    schemaVersion: "2.0.0",
    engine: "iraneman-141-road-status",
    checkedAt: checkedAt.toISOString(),
    timezone: "Asia/Tehran",
    mapReady: dataReady && provinceStatus.length === 31,
    mapContract: {
      svgColorField: "svgColor",
      provinceKeyField: "normalizedProvince",
      colors: {
        red: "حداقل یک انسداد با تاریخ شروع و پایان معتبر که اکنون داخل بازه آن است.",
        green: "دریافت کامل و معتبر انجام شده و هیچ انسداد فعال یا مشکوکی برای استان ثبت نشده است.",
        gray: "منبع ناموفق/ناقص است یا دست‌کم یک رکورد قدیمی/نامطمئن وجود دارد.",
      },
      rule: "رکورد بدون end_date_time هرگز به‌تنهایی confirmed_active نمی‌شود.",
    },
    sources: {
      provinces: { url: PROVINCES_URL, ok: provincesOk, httpStatus: provinceResult.httpStatus, elapsedMs: provinceResult.elapsedMs, count: provinces.length, expectedCount: 31, error: provinceResult.error },
      restrictions: { url: RESTRICTIONS_URL, ok: restrictionsOk, httpStatus: restrictionResult.ok ? 200 : 0, elapsedMs: restrictionResult.elapsedMs, count: restrictionResult.rows.length, total: restrictionResult.total, lastPage: restrictionResult.lastPage, pagesFetched: restrictionResult.pagesFetched, complete: restrictionsOk, error: restrictionResult.error },
    },
    summary,
    provinceStatus,
    records: recordDetails,
    diagnostics: {
      staleOpenEndedRecordsAreNotConfirmed: true,
      trafficRestrictionsAndRoadWorksAreExcludedFromFullClosures: true,
      note: "این خروجی وضعیت داده‌های ثبت‌شده در ۱۴۱ را تحلیل می‌کند؛ تضمین لحظه‌ای باز یا بسته بودن مسیر بدون تأیید مستقل اپراتور/دوربین/تماس ۱۴۱ ممکن نیست.",
    },
  });
});
