import "./competition-auth.js";

(() => {
  "use strict";

  const $ = id => document.getElementById(id);
  const state = { matchId: null, timer: null, busy: false, matchmaking: false, matchmakingTimer: null, matchmakingBusy: false };

  const ERROR_MESSAGES = {
    invalid_user_session: "نشست آنلاین معتبر نیست؛ دوباره وارد ایران‌من شوید.",
    not_enough_questions: "برای این مسابقه پرسش فعال کافی در بانک وجود ندارد.",
    match_not_found: "اتاقی با این کد پیدا نشد یا شما عضو آن نیستید.",
    match_full: "ظرفیت این اتاق تکمیل شده است.",
    match_not_joinable: "این اتاق دیگر امکان پذیرش بازیکن ندارد.",
    invalid_join_code: "کد اتاق باید دقیقاً ۸ نویسه از حروف A تا F و اعداد باشد.",
    player_profile_required: "پروفایل آنلاین شما آماده نیست؛ اتصال امن را دوباره برقرار کنید.",
    invalid_player_limit: "ظرفیت انتخاب‌شده معتبر نیست.",
    invalid_question_count: "تعداد پرسش‌های انتخاب‌شده معتبر نیست."
  };

  function status(message, kind = "info") {
    const el = $("competitionMatchStatus");
    if (!el) return;
    el.textContent = message;
    el.className = "competition-match-status is-" + kind;
  }

  function errorMessage(error) {
    if (error?.code && ERROR_MESSAGES[error.code]) return ERROR_MESSAGES[error.code];
    return error?.message || "عملیات انجام نشد؛ کمی بعد دوباره تلاش کنید.";
  }

  async function ensureUser() {
    const auth = window.IranemanCompetitionAuth;
    if (!auth || typeof auth.ensure !== "function") {
      throw new Error("سامانه هویت آنلاین بارگذاری نشده است.");
    }
    await auth.ensure();
    if (auth.status !== "ready" || !auth.client) {
      throw new Error("ابتدا اتصال امن را برقرار کنید.");
    }
    return auth;
  }

  async function invoke(name, body) {
    const auth = window.IranemanCompetitionAuth;
    const { data, error } = await auth.client.functions.invoke(name, { body });
    if (error) {
      let payload = null;
      try {
        const response = error.context;
        if (response && typeof response.clone === "function") {
          payload = await response.clone().json();
        }
      } catch (_) {}
      const e = new Error(ERROR_MESSAGES[payload?.error] || error.message || "درخواست ناموفق بود.");
      e.code = payload?.error || "";
      throw e;
    }
    if (!data || data.ok !== true) {
      const e = new Error(ERROR_MESSAGES[data?.error] || data?.message || "پاسخ سرور معتبر نیست.");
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

    const isActive = match.status === "active";
    const isFinished = match.status === "completed" || match.status === "cancelled";
    $("competitionRoomState").textContent = isActive
      ? "ظرفیت اتاق تکمیل شد؛ بازیکنان آماده‌اند."
      : match.status === "completed"
        ? "این مسابقه به پایان رسیده است."
        : match.status === "cancelled"
          ? "این مسابقه لغو شده است."
          : "در انتظار پیوستن بازیکنان دیگر…";

    const players = Array.isArray(match.players) ? match.players : [];
    $("competitionRoomPlayers").textContent = players.length
      ? players.map(p => "صندلی " + p.seat + ": " + p.display_name).join("  |  ")
      : (String(match.players_count ?? match.player_count ?? 1) + " از " +
         String(match.max_players ?? 2) + " بازیکن");

    $("competitionRoomMeta").textContent =
      String(match.players_count ?? match.player_count ?? players.length ?? 1) +
      " از " + String(match.max_players ?? 2) + " بازیکن · " +
      String(match.question_count ?? 10) + " پرسش · " +
      (isActive ? "وضعیت: فعال" : isFinished ? "وضعیت: پایان‌یافته" : "وضعیت: انتظار");

    if (isActive) {
      status("اتاق تکمیل شد؛ مسابقه زنده آماده اجراست.", "success");
      stopPolling();
      window.dispatchEvent(new CustomEvent("iraneman:match-active", { detail: { matchId: state.matchId } }));
      // فراخوانی مستقیم مکمل رویداد؛ اگر رویداد در ترتیب بارگذاری ماژول‌ها از دست رفت، بازی همچنان شروع می‌شود.
      window.IranemanCompetitionGame?.start?.(state.matchId);
    } else if (isFinished) {
      status("وضعیت نهایی اتاق دریافت شد.", "info");
      stopPolling();
    }
  }

  async function refreshRoom() {
    if (!state.matchId) return null;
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


  async function matchmakingRequest(action = "find") {
    return await invoke("matchmaking", { action });
  }

  function stopMatchmakingLoop() {
    state.matchmaking = false;
    state.matchmakingBusy = false;
    if (state.matchmakingTimer) clearTimeout(state.matchmakingTimer);
    state.matchmakingTimer = null;
    const findBtn = $("competitionFindOpponentBtn");
    const cancelBtn = $("competitionCancelSearchBtn");
    if (findBtn) findBtn.hidden = false;
    if (cancelBtn) cancelBtn.hidden = true;
  }

  async function pollMatchmaking() {
    if (!state.matchmaking || state.matchmakingBusy) return;
    state.matchmakingBusy = true;
    try {
      const data = await matchmakingRequest("find");
      const result = data.result || {};
      if (result.status === "matched" && result.match_id) {
        stopMatchmakingLoop();
        state.matchId = result.match_id;
        localStorage.setItem("iraneman_active_match_id", state.matchId);
        $("competitionRestoreBtn")?.classList.remove("hidden");
        status("حریف پیدا شد! در حال ورود به اتاق مسابقه…", "success");
        const match = await refreshRoom();
        if (match?.status === "waiting") startPolling();
        return;
      }
      status("در صف جست‌وجو هستید؛ به‌محض پیدا شدن حریف، مسابقه خودکار آغاز می‌شود…", "loading");
    } catch (error) {
      console.error("[Iraneman matchmaking]", error);
      stopMatchmakingLoop();
      status(errorMessage(error), "error");
      return;
    } finally {
      state.matchmakingBusy = false;
    }
    if (state.matchmaking) state.matchmakingTimer = setTimeout(pollMatchmaking, 2500);
  }

  async function startMatchmaking() {
    if (state.busy || state.matchmaking) return;
    try {
      await ensureUser();
      stopPolling();
      state.matchId = null;
      state.matchmaking = true;
      $("competitionFindOpponentBtn").hidden = true;
      $("competitionCancelSearchBtn").hidden = false;
      status("در حال جست‌وجوی حریف آنلاین…", "loading");
      await pollMatchmaking();
    } catch (error) {
      stopMatchmakingLoop();
      status(errorMessage(error), "error");
    }
  }

  async function cancelMatchmaking() {
    if (!state.matchmaking) return;
    try {
      const data = await matchmakingRequest("cancel");
      if (data.result?.status === "matched" && data.result.match_id) {
        stopMatchmakingLoop();
        state.matchId = data.result.match_id;
        localStorage.setItem("iraneman_active_match_id", state.matchId);
        await refreshRoom();
        return;
      }
      stopMatchmakingLoop();
      status("جست‌وجوی حریف لغو شد.", "info");
    } catch (error) {
      status(errorMessage(error), "error");
    }
  }

  async function createRoom() {
    if (state.busy) return;
    setBusy(true);
    stopPolling();
    try {
      await ensureUser();
      status("در حال ساخت اتاق امن و انتخاب محرمانه پرسش‌ها در سرور…", "loading");
      const data = await invoke("create-match", {
        question_count: 10,
        max_players: 2
      });
      state.matchId = data.match?.match_id;
      if (!state.matchId) throw new Error("شناسه اتاق از سرور دریافت نشد.");
      localStorage.setItem("iraneman_active_match_id", state.matchId);
      $("competitionRestoreBtn")?.classList.remove("hidden");
      await refreshRoom();
      startPolling();
      status("اتاق ساخته شد. کد را برای بازیکن دیگر بفرستید تا به مسابقه بپیوندد.", "success");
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
      status("کد اتاق باید دقیقاً ۸ نویسه از حروف A تا F و اعداد باشد.", "error");
      return;
    }

    setBusy(true);
    stopPolling();
    try {
      await ensureUser();
      status("در حال بررسی کد و پیوستن امن به اتاق…", "loading");
      const data = await invoke("join-match", { join_code: code });
      state.matchId = data.match?.match_id;
      if (!state.matchId) throw new Error("شناسه اتاق از سرور دریافت نشد.");
      localStorage.setItem("iraneman_active_match_id", state.matchId);
      $("competitionRestoreBtn")?.classList.remove("hidden");
      const match = await refreshRoom();
      if (match?.status === "waiting") {
        startPolling();
        status("با موفقیت به اتاق پیوستید. منتظر ورود بازیکنان دیگر هستید.", "success");
      }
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
      const match = await refreshRoom();
      if (match?.status === "waiting") startPolling();
      else stopPolling();
    } catch (error) {
      console.warn("[Iraneman restore match]", error);
      state.matchId = null;
      localStorage.removeItem("iraneman_active_match_id");
      status(errorMessage(error), "error");
    } finally {
      setBusy(false);
    }
  }

  async function copyRoomCode() {
    const code = $("competitionRoomCode")?.textContent?.trim();
    if (!code || code === "—") return;
    try {
      await navigator.clipboard.writeText(code);
      status("کد اتاق کپی شد؛ آن را برای بازیکن دیگر بفرستید.", "success");
    } catch (_) {
      const helper = document.createElement("textarea");
      helper.value = code;
      helper.style.position = "fixed";
      helper.style.opacity = "0";
      document.body.appendChild(helper);
      helper.select();
      const copied = document.execCommand("copy");
      helper.remove();
      status(copied ? "کد اتاق کپی شد." : "کد اتاق را یادداشت کنید: " + code, copied ? "success" : "info");
    }
  }

  window.IranemanCompetitionMatch = {
    getMatchId: () => state.matchId,
    refreshRoom
  };

  function init() {
    $("competitionCreateBtn")?.addEventListener("click", createRoom);
    $("competitionFindOpponentBtn")?.addEventListener("click", startMatchmaking);
    $("competitionCancelSearchBtn")?.addEventListener("click", cancelMatchmaking);
    $("competitionJoinBtn")?.addEventListener("click", joinRoom);
    $("competitionRestoreBtn")?.addEventListener("click", restoreRoom);
    $("competitionRefreshBtn")?.addEventListener("click", () => {
      refreshRoom().then(match => {
        if (match?.status === "waiting") startPolling();
      }).catch(error => status(errorMessage(error), "error"));
    });
    $("competitionCopyCodeBtn")?.addEventListener("click", copyRoomCode);

    const codeInput = $("competitionJoinCode");
    codeInput?.addEventListener("input", () => {
      codeInput.value = codeInput.value.toUpperCase().replace(/[^A-F0-9]/g, "").slice(0, 8);
    });

    if (localStorage.getItem("iraneman_active_match_id")) {
      $("competitionRestoreBtn")?.classList.remove("hidden");
    }
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init, { once: true });
  } else {
    init();
  }
})();
