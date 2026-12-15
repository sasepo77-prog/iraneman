/*
 * احراز هویت آنلاین ایران‌من
 * نشست ایتا فقط یک‌بار ساخته می‌شود؛ نشست پایدار در دفعات بعد بازیابی و تمدید می‌شود.
 * تأیید توکن یک‌بارمصرف روی دستگاه کاربر انجام می‌شود تا درخواست‌های ورود از یک IP سروری مشترک عبور نکنند.
 */
import { createClient } from "https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.120.0/+esm";

const SUPABASE_URL = "https://zadjawdzjuzhkfhmcpyb.supabase.co";
const SUPABASE_PUBLISHABLE_KEY = "sb_publishable_wFh6BwpXZFoh7-4Wuc4A-Q_I11kDhPG";

const supabase = createClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, {
  auth: {
    autoRefreshToken: true,
    persistSession: true,
    detectSessionInUrl: false,
    storageKey: "iraneman_supabase_auth"
  }
});

let bootstrapPromise = null;
let welcomePromise = null;
let lastBootstrapError = "";
let retryNotBefore = 0;

function requestEitaaWriteAccess(webApp) {
  if (!webApp || typeof webApp.requestWriteAccess !== "function") {
    return Promise.resolve(false);
  }

  return new Promise(resolve => {
    let settled = false;
    const finish = value => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      resolve(value === true);
    };
    const timer = setTimeout(() => finish(false), 30000);
    try {
      webApp.requestWriteAccess(finish);
    } catch (error) {
      console.warn("[Iraneman Eitaa write access]", error);
      finish(false);
    }
  });
}

async function deliverFirstEitaaWelcome(webApp) {
  if (!webApp?.initData) return;

  const statusResult = await supabase.functions.invoke("eitaa-welcome", {
    body: { action: "status", initData: webApp.initData }
  });
  if (statusResult.error || !statusResult.data?.ok) {
    throw new Error(statusResult.data?.error || "welcome_status_unavailable");
  }
  if (statusResult.data.sent || statusResult.data.pending) return;

  const sendResult = await supabase.functions.invoke("eitaa-welcome", {
    body: {
      action: "send",
      initData: webApp.initData,
      writeAccessGranted: true
    }
  });
  if (sendResult.error || !sendResult.data?.ok) {
    throw new Error(sendResult.data?.error || "welcome_message_delivery_failed");
  }

  if (sendResult.data.sent && window.App?.toast) {
    window.App.toast("پیام خوش‌آمدگویی ایران‌من در گفتگوی ایتای شما ارسال شد.");
  }
}

async function handleEitaaWelcomeClick() {
  const webApp = getEitaaWebApp();
  if (!webApp) {
    await ensureCompetitionIdentity();
    return;
  }

  const grantedPromise = requestEitaaWriteAccess(webApp);
  const granted = await grantedPromise;
  if (!granted) {
    if (window.App?.toast) {
      window.App.toast("مجوز ارسال پیام داده نشد؛ ایران‌من بدون این مجوز هم قابل استفاده است.");
    }
    await ensureCompetitionIdentity();
    return;
  }

  await ensureCompetitionIdentity();
  await deliverFirstEitaaWelcome(webApp);
}

function renderConnectionStatus(status, detail = "") {
  const card = document.getElementById("competitionConnectionCard");
  const icon = document.getElementById("competitionConnectionIcon");
  const title = document.getElementById("competitionConnectionTitle");
  const text = document.getElementById("competitionConnectionText");
  if (!card || !icon || !title || !text) return;

  card.classList.remove("is-pending", "is-connecting", "is-ready", "is-error");
  card.classList.add(status);

  const states = {
    pending: ["◷", "وضعیت اتصال بررسی نشده", "برای فعال‌سازی هویت آنلاین، ابتدا از صفحه خوش‌آمدگویی وارد ایران‌من شوید."],
    connecting: ["◌", "در حال برقراری اتصال امن…", "در حال بررسی هویت ایتا و بازیابی نشست پایدار رقابت هستیم."],
    ready: ["✓", "اتصال امن برقرار است", "هویت آنلاین شما با حساب ایتا پیوند خورد. اکنون می‌توانید وارد رقابت آنلاین شوید."],
    error: ["!", "اتصال برقرار نشد", "احراز هویت کامل نشد. اتصال اینترنت و تنظیمات ورود امن را بررسی کنید؛ بخش‌های آفلاین همچنان فعال‌اند."]
  };
  const state = states[status] || states.pending;
  icon.textContent = state[0];
  title.textContent = state[1];
  text.textContent = detail || state[2];
}

function getEitaaWebApp() {
  return window.Eitaa && window.Eitaa.WebApp ? window.Eitaa.WebApp : null;
}

function readEitaaIdentityHint(initData) {
  try {
    const params = new URLSearchParams(initData);
    const rawUser = params.get("user");
    if (!rawUser) return null;
    const user = JSON.parse(rawUser);
    if (!user || !/^\d{1,16}$/.test(String(user.id ?? ""))) return null;
    return {
      id: String(user.id),
      first_name: typeof user.first_name === "string" ? user.first_name.slice(0, 40) : "کاوشگر",
      last_name: typeof user.last_name === "string" ? user.last_name.slice(0, 40) : ""
    };
  } catch {
    return null;
  }
}

async function establishEitaaSession(webApp) {
  const initData = typeof webApp.initData === "string" ? webApp.initData : "";
  if (!initData) {
    throw new Error("Eitaa initData is unavailable; refusing insecure anonymous fallback inside Eitaa.");
  }

  const identityHint = readEitaaIdentityHint(initData);
  if (!identityHint) throw new Error("invalid_eitaa_user");

  const expectedEmail = "eitaa-" + identityHint.id + "@users.iraneman.app";
  const { data: current, error: currentError } = await supabase.auth.getSession();
  if (currentError) console.warn("[Iraneman session recovery]", currentError.message);

  // اگر نشست ذخیره‌شده متعلق به همین شناسه ایتا باشد، هیچ درخواست ورود تازه‌ای ساخته نمی‌شود.
  if (current.session?.user?.email === expectedEmail) {
    const { data: verified, error: verifyError } = await supabase.auth.getUser();
    if (!verifyError && verified?.user?.email === expectedEmail) {
      return identityHint;
    }
  }

  const headers = {};
  if (current.session?.access_token) {
    headers.Authorization = "Bearer " + current.session.access_token;
  }

  const { data, error } = await supabase.functions.invoke("eitaa-auth-v2", {
    body: { initData },
    headers
  });

  if (error) {
    let serverCode = "";
    let status = 0;
    try {
      status = error.context?.status || 0;
      const payload = await error.context.clone().json();
      serverCode = typeof payload?.error === "string" ? payload.error : "";
    } catch { /* gateway errors may not contain JSON */ }
    if (status === 429 || serverCode === "eitaa_auth_rate_limited") {
      throw new Error("eitaa_auth_rate_limited");
    }
    throw new Error(serverCode || error.message || "eitaa_auth_http_error");
  }

  if (!data || data.ok !== true || typeof data.token_hash !== "string" || !data.token_hash) {
    throw new Error(data?.error || "Eitaa authentication returned an invalid token.");
  }

  // Verify the one-time token directly from this player's device, not from the shared Edge Function IP.
  const { data: verified, error: sessionError } = await supabase.auth.verifyOtp({
    token_hash: data.token_hash,
    type: "magiclink"
  });

  if (sessionError || !verified?.session) {
    if (sessionError?.status === 429) throw new Error("eitaa_auth_rate_limited");
    throw new Error("eitaa_session_creation_failed");
  }

  if (verified.user?.email !== expectedEmail) {
    await supabase.auth.signOut();
    throw new Error("eitaa_identity_mismatch");
  }

  return data.user || identityHint;
}

async function ensureCompetitionIdentity() {
  if (window.IranemanCompetitionAuth?.status === "ready" && window.IranemanCompetitionAuth.user) {
    return window.IranemanCompetitionAuth.user;
  }
  if (bootstrapPromise) return bootstrapPromise;
  if (Date.now() < retryNotBefore) {
    throw new Error(lastBootstrapError || "authentication_retry_cooldown");
  }

  renderConnectionStatus("connecting");
  bootstrapPromise = (async () => {
    const webApp = getEitaaWebApp();
    let eitaaUser = null;

    if (webApp) {
      eitaaUser = await establishEitaaSession(webApp);
    } else {
      let { data: sessionData, error: sessionError } = await supabase.auth.getSession();
      if (sessionError) throw sessionError;

      if (!sessionData.session) {
        const { data, error } = await supabase.auth.signInAnonymously();
        if (error) throw error;
        sessionData = { session: data.session };
      }
      if (!sessionData.session?.access_token) {
        throw new Error("Supabase browser session was not created");
      }
    }

    const localName = window.Store && window.Store.get ? window.Store.get().nick : "";
    const displayName = eitaaUser?.first_name
      ? [eitaaUser.first_name, eitaaUser.last_name].filter(Boolean).join(" ").slice(0, 40)
      : (localName || "کاوشگر");

    const { data: profileData, error: profileError } =
      await supabase.functions.invoke("bootstrap-player", {
        body: { display_name: displayName || "کاوشگر" }
      });

    if (profileError) throw profileError;
    if (!profileData || profileData.ok !== true || !profileData.profile) {
      throw new Error("Player profile bootstrap returned an invalid response");
    }

    const { data: finalSession, error: finalSessionError } = await supabase.auth.getSession();
    if (finalSessionError || !finalSession.session) {
      throw new Error("competition_session_unavailable");
    }

    window.IranemanCompetitionAuth.status = "ready";
    window.IranemanCompetitionAuth.user = {
      id: finalSession.session.user.id,
      isAnonymous: finalSession.session.user.is_anonymous === true,
      eitaa: eitaaUser,
      profile: profileData.profile
    };

    lastBootstrapError = "";
    retryNotBefore = 0;
    renderConnectionStatus("ready");
    return window.IranemanCompetitionAuth.user;
  })().catch(error => {
    window.IranemanCompetitionAuth.status = "error";
    console.error("[Iraneman competition auth]", error);
    const diagnostic = error instanceof Error ? error.message : "unknown_error";
    lastBootstrapError = diagnostic;
    retryNotBefore = Date.now() + (diagnostic === "eitaa_auth_rate_limited" ? 30000 : 5000);

    const safeDiagnostic = /^(invalid_init_data|duplicate_init_data_parameter|missing_or_invalid_hash|invalid_init_data_signature|init_data_expired|invalid_eitaa_user|eitaa_user_id_missing|server_auth_not_configured|eitaa_session_creation_failed|eitaa_auth_rate_limited|eitaa_identity_mismatch|FunctionsHttpError|FunctionsFetchError|Failed to fetch)$/i.test(diagnostic)
      ? "کد خطا: " + diagnostic
      : "خطای فنی در احراز هویت؛ کد: " + diagnostic.slice(0, 100);
    renderConnectionStatus("error", safeDiagnostic);
    throw error;
  }).finally(() => {
    bootstrapPromise = null;
  });

  return bootstrapPromise;
}

window.IranemanCompetitionAuth = {
  status: "idle",
  user: null,
  client: supabase,
  ensure: ensureCompetitionIdentity
};

document.addEventListener("DOMContentLoaded", () => {
  renderConnectionStatus("pending");
  const enterButton = document.getElementById("enterIraneman");
  if (!enterButton) return;
  enterButton.addEventListener("click", () => {
    handleEitaaWelcomeClick().catch(error => {
      console.warn("[Iraneman Eitaa welcome]", error);
      if (window.App?.toast) {
        window.App.toast("ارسال پیام خوش‌آمدگویی انجام نشد؛ استفاده از ایران‌من ادامه دارد.");
      }
    });
  });
});
