import { createClient } from "npm:@supabase/supabase-js@2.120.0";

const APP_ORIGIN = "https://sasepo77-prog.github.io";
const SUPABASE_URL = Deno.env.get("SUPABASE_URL") || "https://zadjawdzjuzhkfhmcpyb.supabase.co";
const encoder = new TextEncoder();

function response(body: Record<string, unknown>, status = 200, origin = APP_ORIGIN) {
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

function hex(bytes: Uint8Array): string {
  return Array.from(bytes, b => b.toString(16).padStart(2, "0")).join("");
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

async function validateEitaaInitData(raw: string, botToken: string) {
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

  // الگوریتم دقیقاً مطابق نمونه رسمی ایتا: HMAC(WebAppData, botToken)، سپس HMAC(secret, data_check_string).
  const secretKey = await hmac(encoder.encode("WebAppData"), botToken);
  const calculatedHash = hex(await hmac(secretKey, checkString));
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
  if (!user || !/^\d{1,16}$/.test(String(user.id ?? ""))) throw new Error("eitaa_user_id_missing");

  return {
    id: String(user.id),
    first_name: typeof user.first_name === "string" ? user.first_name.slice(0, 40) : "کاوشگر",
    last_name: typeof user.last_name === "string" ? user.last_name.slice(0, 40) : ""
  };
}

function getSecretKey(): string {
  const json = Deno.env.get("SUPABASE_SECRET_KEYS");
  if (json) {
    try {
      const keys = JSON.parse(json);
      if (keys.default) return keys.default;
      const first = Object.values(keys).find(value => typeof value === "string");
      if (typeof first === "string") return first;
    } catch { /* use legacy fallback below */ }
  }
  return Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") || "";
}

function getPublishableKey(): string {
  const json = Deno.env.get("SUPABASE_PUBLISHABLE_KEYS");
  if (json) {
    try {
      const keys = JSON.parse(json);
      if (keys.default) return keys.default;
      const first = Object.values(keys).find(value => typeof value === "string");
      if (typeof first === "string") return first;
    } catch { /* use legacy fallback below */ }
  }
  return Deno.env.get("SUPABASE_ANON_KEY") || "";
}

Deno.serve(async (req: Request) => {
  const origin = req.headers.get("Origin") || APP_ORIGIN;
  if (req.method === "OPTIONS") {
    if (origin !== APP_ORIGIN) return new Response("forbidden", { status: 403 });
    return response({ ok: true }, 200, origin);
  }
  if (req.method !== "POST") return response({ ok: false, error: "method_not_allowed" }, 405, origin);
  if (origin !== APP_ORIGIN) return response({ ok: false, error: "origin_not_allowed" }, 403, APP_ORIGIN);

  try {
    const botToken = Deno.env.get("EITAA_BOT_TOKEN") || "";
    const secretKey = getSecretKey();
    const publishableKey = getPublishableKey();
    if (!botToken || !secretKey || !publishableKey) {
      console.error("eitaa_auth_secrets_missing");
      return response({ ok: false, error: "server_auth_not_configured" }, 503);
    }

    const body = await req.json().catch(() => ({}));
    const identity = await validateEitaaInitData(
      typeof body.initData === "string" ? body.initData : "",
      botToken
    );

    const admin = createClient(SUPABASE_URL, secretKey, {
      auth: { autoRefreshToken: false, persistSession: false, detectSessionInUrl: false }
    });
    const publicClient = createClient(SUPABASE_URL, publishableKey, {
      auth: { autoRefreshToken: false, persistSession: false, detectSessionInUrl: false }
    });

    const email = "eitaa-" + identity.id + "@users.iraneman.app";
    const password = "IrnEitaa_" + hex(await hmac(encoder.encode(botToken), "iraneman-supabase-password-v1:" + identity.id)).slice(0, 60);

    // در نخستین ورود، نشست ناشناس معتبر قبلی همین دستگاه را به هویت ایتا ارتقا می‌دهیم
    // تا شناسه پروفایل و سوابق رقابت قبلی کاربر از بین نرود.
    const bearer = (req.headers.get("Authorization") || "").match(/^Bearer\s+(.+)$/i)?.[1];
    if (bearer) {
      const { data: oldUserData } = await publicClient.auth.getUser(bearer);
      const oldUser = oldUserData?.user;
      if (oldUser?.is_anonymous === true) {
        const { error: upgradeError } = await admin.auth.admin.updateUserById(oldUser.id, {
          email,
          password,
          email_confirm: true
        });
        if (upgradeError) console.warn("anonymous_identity_upgrade_skipped", upgradeError.message);
      }
    }

    // اگر حساب قبلاً ساخته شده باشد، createUser خطای تکراری می‌دهد و ورود با رمز مشتق‌شده ادامه می‌یابد.
    const { error: createError } = await admin.auth.admin.createUser({
      email,
      password,
      email_confirm: true,
      user_metadata: { auth_provider: "eitaa", eitaa_user_id: identity.id }
    });
    if (createError && !/already|exists|registered/i.test(createError.message || "")) {
      console.error("eitaa_auth_user_create_failed", createError.message);
    }

    const { data: loginData, error: loginError } = await publicClient.auth.signInWithPassword({ email, password });
    if (loginError || !loginData.session) {
      console.error("eitaa_auth_session_failed", loginError?.message || "session_missing");
      return response({ ok: false, error: "eitaa_session_creation_failed" }, 401);
    }

    return response({
      ok: true,
      user: identity,
      session: {
        access_token: loginData.session.access_token,
        refresh_token: loginData.session.refresh_token
      }
    }, 200);
  } catch (error) {
    const message = error instanceof Error ? error.message : "authentication_failed";
    const safeErrors = new Set([
      "invalid_init_data", "duplicate_init_data_parameter", "missing_or_invalid_hash",
      "invalid_init_data_signature", "init_data_expired", "invalid_eitaa_user", "eitaa_user_id_missing"
    ]);
    const known = safeErrors.has(message);
    console.warn("eitaa_auth_rejected", known ? message : "internal_error");
    return response({ ok: false, error: known ? message : "authentication_failed" }, known ? 401 : 500);
  }
});
