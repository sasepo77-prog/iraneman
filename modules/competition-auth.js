/*
 * احراز هویت آنلاین ایران‌من
 * در ایتا: اعتبارسنجی initData در Edge Function و دریافت نشست پایدار Supabase.
 * در مرورگر عادی: حفظ ورود ناشناس قبلی برای سازگاری نسخه وب.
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
    connecting: ["◌", "در حال برقراری اتصال امن…", "در حال بررسی هویت ایتا و ساخت نشست پایدار رقابت هستیم."],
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

async function establishEitaaSession(webApp) {
  const initData = typeof webApp.initData === "string" ? webApp.initData : "";
  if (!initData) {
    throw new Error("Eitaa initData is unavailable; refusing insecure anonymous fallback inside Eitaa.");
  }

  const { data: current } = await supabase.auth.getSession();
  const headers = {};
  if (current.session?.access_token) {
    headers.Authorization = "Bearer " + current.session.access_token;
  }

  const { data, error } = await supabase.functions.invoke("eitaa-auth", {
    body: { initData },
    headers
  });
  if (error) throw error;
  if (!data || data.ok !== true || !data.session?.access_token || !data.session?.refresh_token) {
    throw new Error(data?.error || "Eitaa authentication returned an invalid session.");
  }

  const { error: sessionError } = await supabase.auth.setSession({
    access_token: data.session.access_token,
    refresh_token: data.session.refresh_token
  });
  if (sessionError) throw sessionError;

  return data.user || null;
}

async function ensureCompetitionIdentity() {
  if (bootstrapPromise) return bootstrapPromise;

  renderConnectionStatus("connecting");
  bootstrapPromise = (async () => {
    const webApp = getEitaaWebApp();
    let eitaaUser = null;

    if (webApp) {
      // ایتا فقط با initData امضاشده و اعتبارسنجی‌شده در سرور پذیرفته می‌شود.
      eitaaUser = await establishEitaaSession(webApp);
    } else {
      // حالت وب خارج از ایتا بدون تغییر، با ورود ناشناس Supabase کار می‌کند.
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

    const { data: finalSession } = await supabase.auth.getSession();
    window.IranemanCompetitionAuth.status = "ready";
    window.IranemanCompetitionAuth.user = {
      id: finalSession.session.user.id,
      isAnonymous: finalSession.session.user.is_anonymous === true,
      eitaa: eitaaUser,
      profile: profileData.profile
    };

    renderConnectionStatus("ready");
    return window.IranemanCompetitionAuth.user;
  })().catch(error => {
    window.IranemanCompetitionAuth.status = "error";
    console.error("[Iraneman competition auth]", error);
    renderConnectionStatus("error");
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
    ensureCompetitionIdentity().catch(() => {
      // خطا در کارت وضعیت اتصال نمایش داده می‌شود؛ مسیر آفلاین مسدود نمی‌شود.
    });
  });
});
