import "./competition-auth.js";

(() => {
  "use strict";

  const $ = id => document.getElementById(id);
  const state = { matchId:null, timer:null, matchmaking:false, matchmakingTimer:null, matchmakingBusy:false };

  const ERROR_MESSAGES = {
    invalid_user_session:"نشست آنلاین معتبر نیست؛ دوباره وارد ایران‌من شوید.",
    not_enough_questions:"برای این مسابقه پرسش فعال کافی در بانک وجود ندارد.",
    match_not_found:"مسابقه فعالی پیدا نشد؛ جست‌وجوی حریف را دوباره آغاز کنید.",
    match_full:"ظرفیت مسابقه تکمیل شده است.",
    match_not_joinable:"این مسابقه دیگر امکان پذیرش بازیکن ندارد.",
    player_profile_required:"پروفایل آنلاین شما آماده نیست؛ اتصال امن را دوباره برقرار کنید."
  };

  function status(message,kind="info"){
    const el=$("competitionMatchStatus");
    if(!el)return;
    el.textContent=message;
    el.className="competition-match-status is-"+kind;
  }

  function errorMessage(error){
    if(error?.code && ERROR_MESSAGES[error.code])return ERROR_MESSAGES[error.code];
    return error?.message || "عملیات انجام نشد؛ کمی بعد دوباره تلاش کنید.";
  }

  async function ensureUser(){
    const auth=window.IranemanCompetitionAuth;
    if(!auth || typeof auth.ensure!=="function")throw new Error("سامانه هویت آنلاین بارگذاری نشده است.");
    await auth.ensure();
    if(auth.status!=="ready" || !auth.client)throw new Error("ابتدا اتصال امن را برقرار کنید.");
    return auth;
  }

  async function invoke(name,body){
    const auth=window.IranemanCompetitionAuth;
    const {data,error}=await auth.client.functions.invoke(name,{body});
    if(error){
      let payload=null;
      try{if(error.context?.clone)payload=await error.context.clone().json();}catch(_){}
      const e=new Error(ERROR_MESSAGES[payload?.error] || error.message || "درخواست ناموفق بود.");
      e.code=payload?.error || "";
      throw e;
    }
    if(!data || data.ok!==true){
      const e=new Error(ERROR_MESSAGES[data?.error] || data?.message || "پاسخ سرور معتبر نیست.");
      e.code=data?.error || "";
      throw e;
    }
    return data;
  }

  function stopPolling(){
    if(state.timer)clearInterval(state.timer);
    state.timer=null;
  }

  function showMatch(match){
    if(!match)return;
    const stage=$("competitionRoomCard");
    if(stage)stage.hidden=false;
    if(match.status==="active"){
      status("حریف پیدا شد؛ نبرد زنده آغاز شد. موفق باشی!","success");
      stopPolling();
      window.dispatchEvent(new CustomEvent("iraneman:match-active",{detail:{matchId:state.matchId}}));
      window.IranemanCompetitionGame?.start?.(state.matchId);
    }else if(match.status==="completed" || match.status==="cancelled"){
      status("این مسابقه به پایان رسیده است. برای رقابت تازه، حریف جدیدی پیدا کن.","info");
      stopPolling();
      localStorage.removeItem("iraneman_active_match_id");
    }else{
      status("حریف پیدا شد؛ در حال آماده‌سازی میدان مسابقه…","loading");
    }
  }

  async function refreshMatch(){
    if(!state.matchId)return null;
    const data=await invoke("get-match",{match_id:state.matchId});
    showMatch(data.match);
    return data.match;
  }

  function startPolling(){
    stopPolling();
    state.timer=setInterval(()=>{
      refreshMatch().catch(error=>{
        console.warn("[Iraneman match refresh]",error);
        stopPolling();
        status(errorMessage(error),"error");
      });
    },3000);
  }

  async function matchmakingRequest(action="find"){
    return await invoke("matchmaking",{action});
  }

  function stopMatchmakingLoop(){
    state.matchmaking=false;
    state.matchmakingBusy=false;
    if(state.matchmakingTimer)clearTimeout(state.matchmakingTimer);
    state.matchmakingTimer=null;
    const findBtn=$("competitionFindOpponentBtn");
    const cancelBtn=$("competitionCancelSearchBtn");
    if(findBtn)findBtn.hidden=false;
    if(cancelBtn)cancelBtn.hidden=true;
  }

  async function pollMatchmaking(){
    if(!state.matchmaking || state.matchmakingBusy)return;
    state.matchmakingBusy=true;
    try{
      const data=await matchmakingRequest("find");
      const result=data.result || {};
      if(result.status==="matched" && result.match_id){
        stopMatchmakingLoop();
        state.matchId=result.match_id;
        localStorage.setItem("iraneman_active_match_id",state.matchId);
        status("حریف پیدا شد؛ در حال ورود به میدان…","success");
        const match=await refreshMatch();
        if(match?.status==="waiting")startPolling();
        return;
      }
      status("در صف جست‌وجو هستی؛ به‌محض پیدا شدن حریف، مسابقه خودکار آغاز می‌شود…","loading");
    }catch(error){
      console.error("[Iraneman matchmaking]",error);
      stopMatchmakingLoop();
      status(errorMessage(error),"error");
      return;
    }finally{
      state.matchmakingBusy=false;
    }
    if(state.matchmaking)state.matchmakingTimer=setTimeout(pollMatchmaking,2500);
  }

  async function startMatchmaking(){
    if(state.matchmaking)return;
    try{
      await ensureUser();
      stopPolling();
      state.matchId=null;
      const stage=$("competitionRoomCard");
      if(stage)stage.hidden=true;
      state.matchmaking=true;
      $("competitionFindOpponentBtn").hidden=true;
      $("competitionCancelSearchBtn").hidden=false;
      status("در حال جست‌وجوی حریف آنلاین…","loading");
      await pollMatchmaking();
    }catch(error){
      stopMatchmakingLoop();
      status(errorMessage(error),"error");
    }
  }

  async function cancelMatchmaking(){
    if(!state.matchmaking)return;
    try{
      const data=await matchmakingRequest("cancel");
      if(data.result?.status==="matched" && data.result.match_id){
        stopMatchmakingLoop();
        state.matchId=data.result.match_id;
        localStorage.setItem("iraneman_active_match_id",state.matchId);
        const match=await refreshMatch();
        if(match?.status==="waiting")startPolling();
        return;
      }
      stopMatchmakingLoop();
      status("جست‌وجوی حریف لغو شد.","info");
    }catch(error){
      status(errorMessage(error),"error");
    }
  }

  window.IranemanCompetitionMatch={
    getMatchId:()=>state.matchId,
    refreshRoom:refreshMatch
  };

  function init(){
    $("competitionFindOpponentBtn")?.addEventListener("click",startMatchmaking);
    $("competitionCancelSearchBtn")?.addEventListener("click",cancelMatchmaking);
  }

  if(document.readyState==="loading")document.addEventListener("DOMContentLoaded",init,{once:true});
  else init();
})();
