/*
 * هویت آنلاین رقابت ایران‌من
 * ورود ناشناس با Supabase؛ پیشرفت فعلی بازی همچنان به‌صورت محلی و بدون تغییر باقی می‌ماند.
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
    connecting: ["◌", "در حال برقراری اتصال امن…", "در حال بررسی نشست کاربر و ساخت پروفایل آنلاین در سرور هستیم."],
    ready: ["✓", "اتصال امن برقرار است", "هویت آنلاین شما با موفقیت فعال شد. اکنون می‌توانید برای ورود به رقابت آنلاین آماده شوید."],
    error: ["!", "اتصال برقرار نشد", "ورود آنلاین کامل نشد. اتصال اینترنت را بررسی و برنامه را دوباره باز کنید؛ بخش‌های آفلاین همچنان فعال‌اند."]
  };
  const state = states[status] || states.pending;
  icon.textContent = state[0];
  title.textContent = state[1];
  text.textContent = detail || state[2];
}

async function ensureCompetitionIdentity() {
  if (bootstrapPromise) return bootstrapPromise;

  renderConnectionStatus("connecting");
  bootstrapPromise = (async () => {
    let { data: sessionData, error: sessionError } = await supabase.auth.getSession();
    if (sessionError) throw sessionError;

    if (!sessionData.session) {
      const { data, error } = await supabase.auth.signInAnonymously();
      if (error) throw error;
      sessionData = { session: data.session };
    }

    if (!sessionData.session || !sessionData.session.access_token) {
      throw new Error("Supabase session was not created");
    }

    const localName = window.Store && window.Store.get
      ? window.Store.get().nick
      : "کاوشگر";

    const { data: profileData, error: profileError } =
      await supabase.functions.invoke("bootstrap-player", {
        body: { display_name: localName || "کاوشگر" }
      });

    if (profileError) throw profileError;
    if (!profileData || profileData.ok !== true || !profileData.profile) {
      throw new Error("Player profile bootstrap returned an invalid response");
    }

    window.IranemanCompetitionAuth.status = "ready";
    window.IranemanCompetitionAuth.user = {
      id: sessionData.session.user.id,
      isAnonymous: sessionData.session.user.is_anonymous === true,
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

// فقط پس از اقدام آگاهانه کاربر برای ورود به برنامه، حساب ناشناس ساخته/بازیابی می‌شود.
document.addEventListener("DOMContentLoaded", () => {
  renderConnectionStatus("pending");
  const enterButton = document.getElementById("enterIraneman");
  if (!enterButton) return;
  enterButton.addEventListener("click", () => {
    ensureCompetitionIdentity().catch(() => {
      // خطا به کاربر اطلاع داده می‌شود؛ تجربه آفلاین نباید متوقف شود.
    });
  });
});
