import "./competition-auth.js";

(() => {
  "use strict";

  const $ = id => document.getElementById(id);
  const number = value => new Intl.NumberFormat("fa-IR").format(Number(value) || 0);
  let loading = false;
  let lastLoadedAt = 0;

  function status(message, kind = "") {
    const node = $("onlineRankingStatus");
    if (!node) return;
    node.textContent = message;
    node.classList.toggle("is-error", kind === "error");
  }

  function renderTop(players) {
    const list = $("onlineLeaderboardList");
    if (!list) return;
    list.replaceChildren();

    if (!players.length) {
      const empty = document.createElement("li");
      empty.className = "online-ranking-placeholder";
      empty.textContent = "هنوز امتیازی در رقابت آنلاین ثبت نشده است.";
      list.appendChild(empty);
      return;
    }

    let previousPoints = null;
    let currentRank = 0;
    players.forEach((player, index) => {
      const points = Number(player.total_points) || 0;
      if (index === 0 || points !== previousPoints) currentRank = index + 1;
      previousPoints = points;

      const row = document.createElement("li");
      if (player.is_me) row.classList.add("is-me");
      const identity = document.createElement("span");
      identity.className = "online-leaderboard-player";
      const rank = document.createElement("b");
      rank.className = "online-leaderboard-rank";
      rank.textContent = number(currentRank) + ".";
      const name = document.createElement("span");
      name.className = "online-leaderboard-name";
      name.textContent = player.display_name || "بازیکن";
      identity.append(rank, name);

      const score = document.createElement("strong");
      score.className = "online-leaderboard-points";
      score.textContent = number(points) + " امتیاز";
      row.append(identity, score);
      list.appendChild(row);
    });
  }

  async function refreshRanking(force = false) {
    if (loading) return;
    if (!force && Date.now() - lastLoadedAt < 20000) return;
    const auth = window.IranemanCompetitionAuth;
    if (!auth || !auth.client) {
      status("سامانه رتبه‌بندی هنوز بارگذاری نشده است.");
      return;
    }

    loading = true;
    status("در حال دریافت امتیاز و جایگاه شما…");
    try {
      await auth.ensure();
      const userId = auth.user && auth.user.id;
      if (!userId) throw new Error("شناسه بازیکن دریافت نشد.");

      const client = auth.client;
      const [mineResponse, topResponse, countResponse] = await Promise.all([
        client.from("profiles")
          .select("id,display_name,total_points")
          .eq("id", userId)
          .single(),
        client.from("profiles")
          .select("id,display_name,total_points,created_at")
          .order("total_points", { ascending: false })
          .order("created_at", { ascending: true })
          .limit(5),
        client.from("profiles")
          .select("id", { count: "exact", head: true })
      ]);

      if (mineResponse.error) throw mineResponse.error;
      if (topResponse.error) throw topResponse.error;
      if (countResponse.error) throw countResponse.error;

      const mine = mineResponse.data;
      const points = Number(mine.total_points) || 0;
      const [rankResponse] = await Promise.all([
        client.from("profiles")
          .select("id", { count: "exact", head: true })
          .gt("total_points", points)
      ]);
      if (rankResponse.error) throw rankResponse.error;

      $("onlineRankingPoints").textContent = number(points);
      $("onlineRankingRank").textContent =
        "رتبه " + number((rankResponse.count || 0) + 1);
      $("onlineRankingPopulation").textContent =
        number(countResponse.count || 0) + " بازیکن";

      const top = (topResponse.data || []).map(player => ({
        ...player,
        is_me: player.id === userId
      }));
      renderTop(top);
      status("رتبه‌بندی بر پایه مجموع امتیاز مسابقات آنلاین است؛ امتیاز فقط پس از پایان قطعی مسابقه ثبت می‌شود.");
      lastLoadedAt = Date.now();
    } catch (error) {
      console.warn("[Iraneman ranking]", error);
      status("دریافت رتبه‌بندی ناموفق بود؛ اتصال اینترنت را بررسی و دوباره تلاش کنید.", "error");
    } finally {
      loading = false;
    }
  }

  const enterButton = $("enterIraneman");
  if (enterButton) {
    enterButton.addEventListener("click", () => {
      window.setTimeout(() => refreshRanking(true), 0);
    });
  }

  window.addEventListener("iraneman:competition-score-updated", () => refreshRanking(true));
  window.addEventListener("iraneman:profile-updated", async () => {
    try {
      await window.IranemanCompetitionAuth?.ensure?.();
      await refreshRanking(true);
    } catch (_) {}
  });
  document.addEventListener("visibilitychange", () => {
    if (!document.hidden && window.IranemanCompetitionAuth?.status === "ready") {
      refreshRanking(true);
    }
  });

  const home = $("homeView");
  if (home && typeof MutationObserver !== "undefined") {
    new MutationObserver(() => {
      if (!home.classList.contains("hidden") &&
          window.IranemanCompetitionAuth?.status === "ready") {
        refreshRanking();
      }
    }).observe(home, { attributes: true, attributeFilter: ["class"] });
  }

  window.setInterval(() => {
    if (!document.hidden && window.IranemanCompetitionAuth?.status === "ready") {
      refreshRanking();
    }
  }, 60000);
})();
