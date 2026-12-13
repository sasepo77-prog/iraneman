/* اتاق‌های رقابت آنلاین ایران‌من */
(() => {
  const $ = (id) => document.getElementById(id);

  function setStatus(message, kind = "info") {
    const node = $("onlineLobbyStatus");
    if (!node) return;
    node.textContent = message;
    node.className = "online-lobby-status is-" + kind;
  }

  function renderRoom(match, heading) {
    const card = $("onlineRoomCard");
    if (!card || !match) return;
    card.hidden = false;
    $("onlineRoomHeading").textContent = heading;
    $("onlineRoomCode").textContent = match.join_code || "--------";
    $("onlineRoomPlayers").textContent =
      String(match.player_count ?? 1) + " / " + String(match.max_players ?? 2);
    $("onlineRoomQuestions").textContent = String(match.question_count ?? 10);
    $("onlineRoomState").textContent =
      match.status === "active" ? "آماده شروع" : "در انتظار بازیکنان";
  }

  async function getClient() {
    const auth = window.IranemanCompetitionAuth;
    if (!auth || typeof auth.ensure !== "function") {
      throw new Error("سامانه هویت آنلاین هنوز بارگذاری نشده است.");
    }
    await auth.ensure();
    if (auth.status !== "ready" || !auth.client) {
      throw new Error("ابتدا اتصال امن را برقرار کنید.");
    }
    return auth.client;
  }

  async function copyRoomCode() {
    const code = $("onlineRoomCode")?.textContent?.trim();
    if (!code || code === "--------") return;
    try {
      await navigator.clipboard.writeText(code);
      setStatus("کد اتاق کپی شد؛ آن را برای دوستانتان بفرستید.", "success");
    } catch (_) {
      const helper = document.createElement("textarea");
      helper.value = code;
      helper.style.position = "fixed";
      helper.style.opacity = "0";
      document.body.appendChild(helper);
      helper.select();
      const copied = document.execCommand("copy");
      helper.remove();
      setStatus(copied ? "کد اتاق کپی شد." : "کد اتاق را یادداشت کنید: " + code, copied ? "success" : "info");
    }
  }

  async function createRoom() {
    const button = $("createMatchBtn");
    button.disabled = true;
    setStatus("در حال ساخت اتاق و انتخاب محرمانه پرسش‌ها در سرور…", "loading");
    try {
      const client = await getClient();
      const maxPlayers = Number($("onlineMaxPlayers").value);
      const questionCount = Number($("onlineQuestionCount").value);
      const { data, error } = await client.functions.invoke("create-match", {
        body: { max_players: maxPlayers, question_count: questionCount }
      });
      if (error) throw error;
      if (!data?.ok || !data.match?.match_id || !data.match?.join_code) {
        throw new Error(data?.reason || data?.error || "پاسخ سرور برای ساخت اتاق معتبر نیست.");
      }
      renderRoom(data.match, "اتاق شما ساخته شد");
      setStatus("اتاق با موفقیت ساخته شد. کد را برای بازیکنان دیگر بفرستید تا به شما ملحق شوند.", "success");
    } catch (error) {
      console.error("[Iraneman online create match]", error);
      setStatus("ساخت اتاق ناموفق بود: " + (error.message || "خطای ارتباط با سرور"), "error");
    } finally {
      button.disabled = false;
    }
  }

  async function joinRoom() {
    const button = $("joinMatchBtn");
    const code = $("joinMatchCode").value.trim().toUpperCase();
    if (!/^[A-F0-9]{8}$/.test(code)) {
      setStatus("کد اتاق باید دقیقاً ۸ نویسه از حروف A تا F و اعداد ۰ تا ۹ باشد.", "error");
      return;
    }

    button.disabled = true;
    setStatus("در حال بررسی کد و پیوستن امن به اتاق…", "loading");
    try {
      const client = await getClient();
      const { data, error } = await client.functions.invoke("join-match", {
        body: { join_code: code }
      });
      if (error) {
        const detail = data?.reason || error.message || "";
        if (/match_not_found/i.test(detail)) throw new Error("اتاقی با این کد پیدا نشد.");
        if (/match_full|match_not_waiting/i.test(detail)) throw new Error("این اتاق دیگر ظرفیت پذیرش بازیکن ندارد.");
        throw error;
      }
      if (!data?.ok || !data.match?.match_id) {
        throw new Error(data?.reason || data?.error || "پاسخ سرور برای پیوستن معتبر نیست.");
      }

      renderRoom(data.match, "وضعیت اتاق مسابقه");
      if (data.match.status === "active") {
        setStatus("ظرفیت اتاق تکمیل شد؛ مسابقه به وضعیت فعال رسید. آماده‌سازی مرحله بازی در گام بعد انجام می‌شود.", "success");
      } else if (data.match.already_joined) {
        setStatus("شما از قبل عضو این اتاق هستید. کد اتاق را برای هم‌تیمی خود ارسال کنید.", "success");
      } else {
        setStatus("با موفقیت به اتاق پیوستید. منتظر ورود سایر بازیکنان هستید.", "success");
      }
    } catch (error) {
      console.error("[Iraneman online join match]", error);
      setStatus("پیوستن به اتاق انجام نشد: " + (error.message || "خطای ارتباط با سرور"), "error");
    } finally {
      button.disabled = false;
    }
  }

  function init() {
    $("createMatchBtn")?.addEventListener("click", createRoom);
    $("joinMatchBtn")?.addEventListener("click", joinRoom);
    $("copyOnlineRoomCode")?.addEventListener("click", copyRoomCode);
    $("joinMatchCode")?.addEventListener("input", (event) => {
      event.target.value = event.target.value.toUpperCase().replace(/[^A-F0-9]/g, "").slice(0, 8);
    });
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init, { once: true });
  } else {
    init();
  }
})();
