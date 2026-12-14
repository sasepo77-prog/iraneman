import { createClient } from "npm:@supabase/supabase-js@2.120.0";

const APP_ORIGIN = "https://sasepo77-prog.github.io";
const SUPABASE_URL = Deno.env.get("SUPABASE_URL") || "https://zadjawdzjuzhkfhmcpyb.supabase.co";
const encoder = new TextEncoder();
const WELCOME_TEXT = "سلام! به ایران‌من خوش آمدید 🇮🇷\n\nاینجا می‌توانید تاریخ، فرهنگ، طبیعت و دانستنی‌های ایران را کشف کنید و در رقابت‌های دانایی شرکت کنید.\n\nاز همراهی شما سپاسگزاریم.";

function reply(body: Record<string, unknown>, status = 200, origin = APP_ORIGIN) {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Access-Control-Allow-Origin": origin,
      "Access-Control-Allow-Headers": "authorization, apikey, content-type, x-client-info",
      "Access-Control-Allow-Methods": "POST, OPTIONS",
      "Vary": "Origin",
      "Cache-Control": "no-store"
    }
  });
}

function getServiceKey(): string {
  const json = Deno.env.get("SUPABASE_SECRET_KEYS");
  if (json) {
    try {
      const keys = JSON.parse(json);
      if (keys.default) return keys.default;
      const first = Object.values(keys).find(value => typeof value === "string");
      if (typeof first === "string") return first;
    } catch { /* use legacy fallback */ }
  }
  return Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") || "";
}

function toHex(bytes: Uint8Array): string {
  return Array.from(bytes, value => value.toString(16).padStart(2, "0")).join("");
}

async function hmac(keyBytes: Uint8Array, message: string): Promise<Uint8Array> {
  const key = await crypto.subtle.importKey("raw", keyBytes, { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  return new Uint8Array(await crypto.subtle.sign("HMAC", key, encoder.encode(message)));
}

function safeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

async function validateInitData(raw: string, token: string) {
  if (!raw || raw.length > 16000) throw new Error("invalid_init_data");
  const params = new URLSearchParams(raw);
  const values = new Map<string, string>();
  for (const [key, value] of params.entries()) {
    if (values.has(key)) throw new Error("duplicate_init_data_parameter");
    values.set(key, value);
  }

  const receivedHash = values.get("hash") || "";
  if (!/^[a-f0-9]{64}$/i.test(receivedHash)) throw new Error("missing_or_invalid_hash");
  values.delete("hash");

  const checkString = Array.from(values.entries())
    .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
    .map(([key, value]) => key + "=" + value)
    .join("\n");

  const secretKey = await hmac(encoder.encode("WebAppData"), token);
  const calculatedHash = toHex(await hmac(secretKey, checkString));
  if (!safeEqual(calculatedHash.toLowerCase(), receivedHash.toLowerCase())) {
    throw new Error("invalid_init_data_signature");
  }

  const authDate = Number(values.get("auth_date"));
  const now = Math.floor(Date.now() / 1000);
  if (!Number.isSafeInteger(authDate) || authDate <= 0 || authDate > now + 60 || now - authDate > 3600) {
    throw new Error("init_data_expired");
  }

  let user: Record<string, unknown>;
  try {
    user = JSON.parse(values.get("user") || "null");
  } catch {
    throw new Error("invalid_eitaa_user");
  }

  const rawId = String(user?.id ?? "");
  if (!/^\d{1,16}$/.test(rawId)) throw new Error("eitaa_user_id_missing");
  const bigId = BigInt(rawId);
  if (bigId <= 0n || bigId > BigInt(Number.MAX_SAFE_INTEGER)) throw new Error("eitaa_user_id_invalid");

  return { id: rawId, chatId: Number(bigId) };
}

async function readJson(req: Request) {
  try {
    return await req.json();
  } catch {
    throw new Error("invalid_request_body");
  }
}

Deno.serve(async (req: Request) => {
  const origin = req.headers.get("Origin") || APP_ORIGIN;
  if (req.method === "OPTIONS") {
    if (origin !== APP_ORIGIN) return new Response("forbidden", { status: 403 });
    return reply({ ok: true }, 200, origin);
  }
  if (req.method !== "POST") return reply({ ok: false, error: "method_not_allowed" }, 405, APP_ORIGIN);
  if (origin !== APP_ORIGIN) return reply({ ok: false, error: "origin_not_allowed" }, 403, APP_ORIGIN);

  try {
    const body = await readJson(req);
    const token = Deno.env.get("EITAA_BOT_TOKEN") || "";
    const serviceKey = getServiceKey();
    if (!token || !serviceKey) {
      console.error("eitaa_welcome_secrets_missing");
      return reply({ ok: false, error: "server_not_configured" }, 503);
    }

    const identity = await validateInitData(typeof body.initData === "string" ? body.initData : "", token);
    const admin = createClient(SUPABASE_URL, serviceKey, {
      auth: { autoRefreshToken: false, persistSession: false, detectSessionInUrl: false }
    });

    const action = body.action === "status" ? "status" : body.action === "send" ? "send" : "";
    if (!action) return reply({ ok: false, error: "invalid_action" }, 400);

    const { data: current, error: lookupError } = await admin
      .from("eitaa_welcome_messages")
      .select("status")
      .eq("eitaa_user_id", identity.id)
      .maybeSingle();
    if (lookupError) throw new Error("welcome_status_lookup_failed");

    if (action === "status") {
      return reply({ ok: true, sent: current?.status === "sent", pending: current?.status === "sending" });
    }

    // این مقدار فقط پس از موافقت callback رسمی requestWriteAccess ارسال می‌شود.
    // خود API ایتایار نیز مجوز نوشتن کاربر را در سمت سرویس کنترل می‌کند.
    if (body.writeAccessGranted !== true) {
      return reply({ ok: false, error: "write_access_not_granted" }, 403);
    }
    if (current?.status === "sent") return reply({ ok: true, sent: true, alreadySent: true });
    if (current?.status === "sending") return reply({ ok: true, sent: false, pending: true });

    if (current?.status === "failed") {
      const { data: claimed, error: claimError } = await admin
        .from("eitaa_welcome_messages")
        .update({ status: "sending", updated_at: new Date().toISOString() })
        .eq("eitaa_user_id", identity.id)
        .eq("status", "failed")
        .select("eitaa_user_id")
        .maybeSingle();
      if (claimError || !claimed) return reply({ ok: true, sent: false, pending: true });
    } else {
      const { error: insertError } = await admin
        .from("eitaa_welcome_messages")
        .insert({ eitaa_user_id: identity.id, status: "sending" });
      if (insertError) {
        const { data: raced } = await admin
          .from("eitaa_welcome_messages")
          .select("status")
          .eq("eitaa_user_id", identity.id)
          .maybeSingle();
        if (raced?.status === "sent") return reply({ ok: true, sent: true, alreadySent: true });
        return reply({ ok: true, sent: false, pending: true });
      }
    }

    let apiResponse: Response;
    let apiResult: Record<string, unknown> | null = null;
    try {
      apiResponse = await fetch("https://eitaayar.ir/api/app/sendMessage", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          token,
          chat_id: identity.chatId,
          text: WELCOME_TEXT
        })
      });
      apiResult = await apiResponse.json().catch(() => null);
    } catch {
      await admin.from("eitaa_welcome_messages")
        .update({ status: "failed", updated_at: new Date().toISOString() })
        .eq("eitaa_user_id", identity.id);
      return reply({ ok: false, error: "eitaa_message_service_unreachable" }, 502);
    }

    if (!apiResponse.ok || apiResult?.ok !== true) {
      await admin.from("eitaa_welcome_messages")
        .update({ status: "failed", updated_at: new Date().toISOString() })
        .eq("eitaa_user_id", identity.id);
      console.warn("eitaa_welcome_send_rejected", apiResponse.status);
      return reply({ ok: false, error: "eitaa_message_delivery_failed" }, 502);
    }

    const sentAt = new Date().toISOString();
    const { error: markError } = await admin.from("eitaa_welcome_messages")
      .update({ status: "sent", sent_at: sentAt, updated_at: sentAt })
      .eq("eitaa_user_id", identity.id);
    if (markError) {
      console.error("eitaa_welcome_delivery_mark_failed");
      return reply({ ok: true, sent: true, trackingPending: true });
    }

    return reply({ ok: true, sent: true });
  } catch (error) {
    const message = error instanceof Error ? error.message : "internal_error";
    const safe = new Set([
      "invalid_init_data", "duplicate_init_data_parameter", "missing_or_invalid_hash",
      "invalid_init_data_signature", "init_data_expired", "invalid_eitaa_user",
      "eitaa_user_id_missing", "eitaa_user_id_invalid", "invalid_request_body"
    ]);
    const known = safe.has(message);
    console.warn("eitaa_welcome_request_rejected", known ? message : "internal_error");
    return reply({ ok: false, error: known ? message : "welcome_service_failed" }, known ? 401 : 500);
  }
});
