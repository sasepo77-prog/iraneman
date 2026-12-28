import "./competition-auth.js";

(() => {
  "use strict";
  const $ = id => document.getElementById(id);
  const state = { matchId:null, poll:null, clock:null, question:null, position:0, localAnswered:false, busy:false, lastResult:false, resultLoading:false };
  const messages = {
    invalid_user_session:"نشست آنلاین معتبر نیست؛ دوباره وارد ایران‌من شوید.",
    match_not_found:"این مسابقه برای حساب فعلی پیدا نشد.",
    match_not_active:"مسابقه هنوز فعال نشده است.",
    answer_already_submitted:"پاسخ شما قبلاً ثبت شده است.",
    answer_window_closed:"مهلت پاسخ‌گویی این پرسش تمام شده است.",
    question_not_open:"این پرسش دیگر فعال نیست.",
    match_not_completed:"نتیجه مسابقه هنوز آماده نیست."
  };
  function showStatus(text){ const el=$("competitionQuestionStatus"); if(el) el.textContent=text; }
  async function ensureAuth(){
    const auth=window.IranemanCompetitionAuth;
    if(!auth || typeof auth.ensure!=="function") throw new Error("سامانه هویت آنلاین در دسترس نیست.");
    await auth.ensure();
    if(auth.status!=="ready" || !auth.client) throw new Error("ابتدا اتصال امن را برقرار کنید.");
    return auth;
  }
  async function invoke(name,body){
    const auth=await ensureAuth();
    const {data,error}=await auth.client.functions.invoke(name,{body});
    if(error){
      let payload=null;
      try{if(error.context?.clone) payload=await error.context.clone().json();}catch(_){}
      const e=new Error(messages[payload?.error] || error.message || "ارتباط با سرور ناموفق بود.");
      e.code=payload?.error || "";
      throw e;
    }
    if(!data || data.ok!==true){
      const e=new Error(messages[data?.error] || "پاسخ سرور معتبر نیست.");
      e.code=data?.error || "";
      throw e;
    }
    return data;
  }
  function stop(){
    if(state.poll) clearInterval(state.poll);
    if(state.clock) clearInterval(state.clock);
    state.poll=null; state.clock=null;
  }
  function setPlayingMode(active){
    const panel=$("competitionGamePanel");
    if(panel) panel.classList.toggle("is-playing",!!active);
    document.body.classList.toggle("competition-live-lock",!!active);
  }
  function showPanel(){
    setPlayingMode(false);
    $("competitionGamePanel").classList.remove("is-result");
    $("competitionGamePanel").hidden=false;
    $("competitionGameIntro").hidden=false;
    $("competitionQuestionArea").hidden=true;
    $("competitionResultArea").hidden=true;
  }
  function renderQuestion(q){
    const changed=q.position!==state.position;
    state.question=q;
    state.localAnswered=!!q.answered_by_me;
    setPlayingMode(true);
    $("competitionGameIntro").hidden=true;
    $("competitionQuestionArea").hidden=false;
    $("competitionResultArea").hidden=true;
    $("competitionQuestionCounter").textContent="پرسش "+q.position+" از "+q.total;
    $("competitionQuestionCategory").textContent=({history:"تاریخ و تمدن",nature:"جغرافیا و طبیعت",culture:"فرهنگ و مشاهیر"})[q.category] || "دانایی ایران";
    $("competitionQuestionPrompt").textContent=q.prompt;
    $("competitionGameProgressBar").style.width=(Math.max(0,Math.min(100,(q.position/q.total)*100)))+"%";
    if(changed){
      state.position=q.position;
      const options=$("competitionQuestionOptions");
      options.replaceChildren();
      (Array.isArray(q.options)?q.options:[]).forEach((label,index)=>{
        const button=document.createElement("button");
        button.type="button";
        button.className="competition-question-option";
        button.textContent=String(label);
        button.disabled=state.localAnswered;
        button.addEventListener("click",()=>submit(index,button));
        options.appendChild(button);
      });
    }else if(state.localAnswered){
      $("competitionQuestionOptions").querySelectorAll("button").forEach(button=>button.disabled=true);
    }
    showStatus(state.localAnswered
      ? "پاسخ شما ثبت شد؛ با پایان شمارش معکوس، پرسش بعدی برای هر دو بازیکن نمایش داده می‌شود."
      : "۱۰ ثانیه فرصت دارید پاسخ دهید؛ با پایان زمان، مسابقه خودکار به پرسش بعدی می‌رود.");
    updateClock();
  }
  function updateClock(){
    if(!state.question) return;
    const deadline=Date.parse(state.question.deadline_at);
    const remaining=Math.max(0,Math.ceil((deadline-Date.now())/1000));
    $("competitionQuestionTimer").textContent=String(remaining);
    $("competitionGameProgressBar").style.width=(Math.max(0,Math.min(100,remaining/10*100)))+"%";
    if(remaining===0) showStatus("زمان پاسخ‌گویی تمام شد؛ در حال نمایش پرسش بعدی برای هر دو بازیکن…");
  }
  async function submit(index,button){
    if(state.busy || state.localAnswered || !state.question) return;
    state.busy=true;
    $("competitionQuestionOptions").querySelectorAll("button").forEach(b=>b.disabled=true);
    button.classList.add("is-selected");
    showStatus("در حال ثبت امن پاسخ…");
    try{
      await invoke("submit-competition-answer",{
        match_id:state.matchId,
        position:state.question.position,
        selected_option:index
      });
      state.localAnswered=true;
      showStatus("پاسخ شما ثبت شد؛ شمارش معکوس ادامه دارد و پرسش بعدی سرِ زمان مشخص‌شده نمایش داده می‌شود.");
    }catch(error){
      console.warn("[Iraneman answer]",error);
      if(error.code==="answer_already_submitted"){
        state.localAnswered=true;
        showStatus(messages[error.code]);
      }else if(error.code==="answer_window_closed" || error.code==="question_not_open"){
        state.localAnswered=true;
        $("competitionQuestionOptions").querySelectorAll("button").forEach(b=>b.disabled=true);
        showStatus("مهلت این پرسش پایان یافت؛ در حال دریافت پرسش بعدی…");
      }else{
        const deadline=state.question ? Date.parse(state.question.deadline_at) : 0;
        if(Date.now()<deadline) $("competitionQuestionOptions").querySelectorAll("button").forEach(b=>b.disabled=false);
        showStatus(error.message);
      }
    }finally{state.busy=false;}
  }
  async function showResult(){
    if(state.lastResult || state.resultLoading) return;
    state.resultLoading=true;
    try {
    const data=await invoke("get-competition-result",{match_id:state.matchId});
    const result=data.result;
    state.lastResult=true;
    stop();
    setPlayingMode(false);
    // نتیجه باید حالت تمام‌صفحه مستقل از حالت پرسش داشته باشد.
    $("competitionGamePanel").classList.remove("is-playing");
    $("competitionGamePanel").classList.add("is-result");
    document.body.classList.add("competition-live-lock");
    $("competitionQuestionArea").hidden=true;
    $("competitionGameIntro").hidden=true;
    $("competitionResultArea").hidden=false;
    const players=Array.isArray(result.players)?result.players:[];
    const top=Math.max(0,...players.map(p=>Number(p.score)||0));
    const winners=players.filter(p=>Number(p.score)===top);
    let currentUserId=null;
    try{const auth=window.IranemanCompetitionAuth;const userResult=await auth?.client?.auth?.getUser?.();currentUserId=userResult?.data?.user?.id||null;}catch(_){}
    const me=players.find(p=>p.is_me===true||p.is_current_user===true||p.user_id===currentUserId||p.auth_user_id===currentUserId||p.player_id===currentUserId||p.userId===currentUserId);
    const tied=winners.length>1;
    const localWon=!!me&&!!(me.is_winner||winners.includes(me));
    const localHeadline=tied?"بازی مساوی شد":(me?(localWon?"شما برنده بازی هستید 🏆":"شما بازنده بازی هستید"):"نتیجه نهایی مسابقه");
    $("competitionResultHeadline").textContent=localHeadline;
    $("competitionResultArea").classList.toggle("is-local-winner",!tied&&localWon);
    $("competitionResultArea").classList.toggle("is-local-loser",!tied&&!!me&&!localWon);
    $("competitionResultArea").classList.toggle("is-draw",tied);
    const board=$("competitionScoreboard");
    board.replaceChildren();
    players.forEach((p,index)=>{
      const row=document.createElement("div");
      row.className="competition-score-row"+(p.is_winner?" is-winner":"");
      const copy=document.createElement("div");
      const name=document.createElement("strong");
      name.textContent=(index+1)+". "+p.display_name;
      const detail=document.createElement("small");
      detail.textContent=String(p.correct_count)+" پاسخ صحیح از ۱۰ پرسش";
      copy.append(name,detail);
      const score=document.createElement("span");
      score.className="competition-score-value";
      score.textContent=String(p.score)+" امتیاز";
      row.append(copy,score);
      board.appendChild(row);
    });
    window.dispatchEvent(new CustomEvent("iraneman:competition-score-updated"));
    showStatus("مسابقه پایان یافت؛ امتیازها در جدول فصل ثبت شدند.");
    $("competitionGamePanel").hidden=false;
    } finally {
      state.resultLoading=false;
    }
  }
  async function loadQuestion(){
    if(!state.matchId || state.lastResult || state.resultLoading || state.busy) return;
    const data=await invoke("get-competition-question",{match_id:state.matchId});
    if(data.status==="completed"){await showResult();return;}
    if(data.status!=="active" || !data.question) return;
    renderQuestion(data.question);
  }
  function start(matchId){
    if(!matchId || state.matchId===matchId && (state.poll || state.lastResult)) return;
    stop();
    state.matchId=matchId;
    state.position=0;
    state.question=null;
    state.localAnswered=false;
    state.lastResult=false;
    state.resultLoading=false;
    showPanel();
    showStatus("در حال آماده‌سازی نخستین پرسش…");
    loadQuestion().catch(error=>showStatus(error.message));
    state.poll=setInterval(()=>loadQuestion().catch(error=>{
      console.warn("[Iraneman question poll]",error);
      showStatus(error.message || "دریافت وضعیت مسابقه ناموفق بود.");
    }),500);
    state.clock=setInterval(updateClock,100);
  }
  window.addEventListener("iraneman:match-active",event=>start(event.detail?.matchId));
  window.addEventListener("iraneman:match-restored",event=>start(event.detail?.matchId));
  // پل مستقیم برای جلوگیری از گم‌شدن رویداد فعال‌شدن اتاق بین دو ماژول.
  function exit(){
    const panel=$("competitionGamePanel");
    if(!state.lastResult && !panel?.classList.contains("is-result")) return false;
    stop();
    if(panel){
      panel.classList.remove("is-playing","is-result");
      panel.hidden=true;
    }
    document.body.classList.remove("competition-live-lock");
    state.matchId=null;
    state.question=null;
    state.position=0;
    state.localAnswered=false;
    state.busy=false;
    state.lastResult=false;
    state.resultLoading=false;
    try{localStorage.removeItem("iraneman_active_match_id");}catch(_){}
    return true;
  }
  window.IranemanCompetitionGame = { start, exit };
  const recoverActiveRoom = () => {
    const existing = window.IranemanCompetitionMatch?.getMatchId?.();
    if (existing) start(existing);
  };
  recoverActiveRoom();
  document.addEventListener("DOMContentLoaded", recoverActiveRoom, { once:true });
  setTimeout(recoverActiveRoom, 500);
  setTimeout(recoverActiveRoom, 1500);
})();
