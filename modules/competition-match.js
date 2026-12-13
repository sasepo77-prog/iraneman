import "./competition-auth.js";

(() => {
  "use strict";

  const $ = id => document.getElementById(id);
  const state = { matchId: null, timer: null, busy: false };

  function status(message, kind = "info") {
    const el = $("competitionMatchStatus");
    if (!el) return;
    el.textContent = message;
    el.className = "competition-match-status is-" + kind;
  }

  function errorMessage(error) {
    const code = error && error.code ? error.code : "";
    const messages = {
      invalid_user_session: "نشست آنلاین معتبر نیست؛ دوباره وارد ایران‌من شوید.",
      not_enough_questions: "برای این تنظیمات، پرسش کافی در بانک مسابقه وجود ندارد.",
      match_not_found: "اتاقی با این کد پیدا نشد.",
      match_full: "ظرفیت این اتاق تکمیل شده است.",
      match_not_joinable: "این اتاق دیگر امکان پذیرش بازیکن ندارد.",
      invalid_join_code: "کد اتاق باید دقیقاً ۸ نویسه لاتین/عدد باشد.",
      player_profile_required: "پروفایل آنلاین شما آماده نیست؛ یک‌بار اتصال امن را دوباره برقرار کنید."
    };
    return messages[code] || (error && error.message) || "عملیات انجام نشد؛ کمی بعد دوباره تلاش کنید.";
  }

  async function ensureUser() {
    const auth = window.IranemanCompetitionAuth;
    if (!auth || typeof auth.ensure !== "function") throw new Error("سامانه هویت آنلاین بارگذاری نشده است.");
    return await auth.ensure();
  }

  async function invoke(name, body) {
    const auth = window.IranemanCompetitionAuth;
    const { data, error } = await auth.client.functions.invoke(name, { body });
    if (error) {
      let payload = null;
      try {
        const response = error.context;
        if (response && typeof response.clone === "function") payload = await response.clone().json();
      } catch (_) {}
      const e = new Error(payload?.message || error.message || "درخواست ناموفق بود.");
      e.code = payload?.error || "";
      throw e;
    }
    if (!data || data.ok !== true) {
      const e = new Error(data?.message || "پاسخ سرور معتبر نیست.");
      e.code = data?.error || "";
      throw e;
    }
    return data;
  }

  function setBusy(value) {
    state.busy = value;
    ["competitionCreateBtn", "competitionJoinBtn", "competitionRestoreBtn"].forEach(id => {
      const el = $(id);
      if (el) el.disabled = value;
    });
  }

  function stopPolling() {
    if (state.timer) clearInterval(state.timer);
    state.timer = null;
  }

  function showRoom(match) {
    const card = $("competitionRoomCard");
    if (!card || !match) return;
    card.hidden = false;
    $("competitionRoomCode").textContent = match.join_code || "—";
    $("competitionRoomState").textContent =
      match.status === "active" ? "اتاق تکمیل شد؛ بازیکنان آماده‌اند."
      : match.status === "completed" ? "این مسابقه به پایان رسیده است."
      : match.status === "cancelled" ? "این مسابقه لغو شده است."
      : "در انتظار پیوستن بازیکن دیگر…";
    $("competitionRoomPlayers").textContent =
      (match.players || []).map(p => "صندلی " + p.seat + ": " + p.display_name).join("  |  ") ||
      (match.players_count + " از " + match.max_players + " بازیکن");
    $("competitionRoomMeta").textContent =
      match.players_count + " از " + match.max_players + " بازیکن · " +
      match.question_count + " پرسش · " +
      (match.status === "active" ? "وضعیت: فعال" : "وضعیت: انتظار");
    if (match.status === "active") {
      status("اتاق تکمیل شد. هر دو بازیکن با موفقیت به مسابقه پیوسته‌اند؛ مرحله اجرای پرسش‌های زنده در گام بعدی تکمیل می‌شود.", "success");
      stopPolling();
    } else if (match.status === "waiting") {
      status("اتاق ساخته شد. کد را برای بازیکن دیگر بفرستید تا به مسابقه بپیوندد.", "success");
    } else {
      status("وضعیت اتاق به‌روزرسانی شد.", "info");
      stopPolling();
    }
  }

  async function refreshRoom() {
    if (!state.matchId) return;
    const data = await invoke("get-match", { match_id: state.matchId });
    showRoom(data.match);
    return data.match;
  }

  function startPolling() {
    stopPolling();
    state.timer = setInterval(() => {
      refreshRoom().catch(error => {
        console.warn("[Iraneman match refresh]", error);
        stopPolling();
        status(errorMessage(error), "error");
      });
    }, 4000);
  }

  async function createRoom() {
    if (state.busy) return;
    setBusy(true);
    try {
      await ensureUser();
      status("در حال ساخت اتاق امن و انتخاب پرسش‌ها…", "loading");
      const data = await invoke("create-match", {
        question_count: 10,
        max_players: 2,
        category: null
      });
      state.matchId = data.match_id;
      localStorage.setItem("iraneman_active_match_id", state.matchId);
      await refreshRoom();
      startPolling();
    } catch (error) {
      console.error("[Iraneman create match]", error);
      status(errorMessage(error), "error");
    } finally {
      setBusy(false);
    }
  }

  async function joinRoom() {
    if (state.busy) return;
    const code = ($("competitionJoinCode")?.value || "").trim().toUpperCase();
    if (!/^[A-F0-9]{8}$/.test(code)) {
      status("کد اتاق باید ۸ نویسه لاتین/عدد باشد.", "error");
      return;
    }
    setBusy(true);
    try {
      await ensureUser();
      status("در حال بررسی کد و پیوستن امن به اتاق…", "loading");
      const data = await invoke("join-match", { join_code: code });
      state.matchId = data.match_id;
      localStorage.setItem("iraneman_active_match_id", state.matchId);
      await refreshRoom();
      if (data.status === "waiting") startPolling();
      else stopPolling();
    } catch (error) {
      console.error("[Iraneman join match]", error);
      status(errorMessage(error), "error");
    } finally {
      setBusy(false);
    }
  }

  async function restoreRoom() {
    if (state.busy) return;
    const saved = localStorage.getItem("iraneman_active_match_id");
    if (!saved) {
      status("اتاق ذخیره‌شده‌ای در این دستگاه وجود ندارد.", "info");
      return;
    }
    setBusy(true);
    try {
      await ensureUser();
      state.matchId = saved;
      await refreshRoom();
      if ($("competitionRoomState").textContent.includes("در انتظار")) startPolling();
    } catch (error) {
      console.warn("[Iraneman restore match]", error);
      localStorage.removeItem("iraneman_active_match_id");
      state.matchId = null;
      status("اتاق قبلی در دسترس نیست یا این حساب عضو آن نیست.", "error");
    } finally {
      setBusy(false);
    }
  }

  document.addEventListener("DOMContentLoaded", () => {
    $("competitionCreateBtn")?.addEventListener("click", createRoom);
    $("competitionJoinBtn")?.addEventListener("click", joinRoom);
    $("competitionRestoreBtn")?.addEventListener("click", restoreRoom);
    $("competitionRefreshBtn")?.addEventListener("click", () => {
      refreshRoom().then(match => {
        if (match?.status === "waiting") startPolling();
      }).catch(error => status(errorMessage(error), "error"));
    });
    const codeInput = $("competitionJoinCode");
    codeInput?.addEventListener("input", () => {
      codeInput.value = codeInput.value.toUpperCase().replace(/[^A-F0-9]/g, "").slice(0, 8);
    });
    if (localStorage.getItem("iraneman_active_match_id")) {
      $("competitionRestoreBtn")?.classList.remove("hidden");
    }
  });
})();
