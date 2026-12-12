/* موتور مسابقه: سطح دشواری، زمان‌دار، زنجیره پاسخ صحیح، چالش روزانه. پرسش‌ها از data/questions.json */
(function(){
const TL=20,BASE={1:10,2:20,3:30};
let session=[],idx=0,score=0,right=0,chain=0,locked=false,done=false,timer=null,opts={},order=[],starting=false,questionsPromise=null;
function seeded(seed){let h=7;for(const c of seed)h=(h*31+c.charCodeAt(0))>>>0;return()=>{h=(h*1664525+1013904223)>>>0;return h/4294967296}}
function shuffle(a,r){a=[...a];for(let i=a.length-1;i>0;i--){const j=Math.floor(r()*(i+1));[a[i],a[j]]=[a[j],a[i]]}return a}
async function start(o){
 if(starting)return;starting=true;opts=o||{};locked=true;
 $('quizOverlay').classList.remove('hidden');$('questionText').textContent='در حال بارگذاری بانک پرسش‌ها…';$('answers').innerHTML='';$('feedback').textContent='لطفاً کمی صبر کن.';
 try{
  if(!Array.isArray(window.QUESTIONS)){
   if(!questionsPromise)questionsPromise=fetch('data/questions.json').then(r=>{if(!r.ok)throw new Error('questions');return r.json()}).catch(e=>{questionsPromise=null;throw e});
   window.QUESTIONS=await questionsPromise;
  }
  let pool=window.QUESTIONS.slice();
  if(opts.level)pool=pool.filter(q=>q.level===opts.level);if(opts.cat)pool=pool.filter(q=>q.cat===opts.cat);
  if(!pool.length){$('quizOverlay').classList.add('hidden');App.toast('پرسشی برای این انتخاب نیست');return}
  // پرسش‌هایی که متن یکسان دارند فقط یک‌بار در هر دور ظاهر شوند؛
  // نسخه‌های دارای گزینه‌های متفاوت برای تنوع پاسخ‌ها حفظ می‌شوند.
  const random=opts.daily?seeded('iraneman'+Store.today()):Math.random;
  const promptGroups=new Map();
  pool.forEach(q=>{
   const key=String(q.q||'').normalize('NFC').replace(/[يى]/g,'ی').replace(/ك/g,'ک').replace(/[\u200c\s]+/g,' ').trim();
   if(!promptGroups.has(key))promptGroups.set(key,[]);
   promptGroups.get(key).push(q);
  });
  const uniquePool=[...promptGroups.values()].map(group=>group[Math.floor(random()*group.length)]);
  session=shuffle(uniquePool,random).slice(0,5);
  idx=0;score=0;right=0;chain=0;done=false;show();
 }catch(e){$('quizOverlay').classList.add('hidden');App.toast('بارگذاری بانک پرسش‌ها ناموفق بود؛ اتصال را بررسی و دوباره تلاش کن.');}
 finally{starting=false;}
}
function stopTimer(){clearInterval(timer);timer=null}
function show(){const q=session[idx];locked=false;stopTimer();
 order=shuffle(q.a.map((_,i)=>i),Math.random);
 $('quizCounter').textContent=`پرسش ${fa(idx+1)} از ${fa(session.length)}`;$('quizScore').textContent=fa(score)+' امتیاز';
 $('quizProgress').style.width=(idx/session.length*100)+'%';$('quizCategory').textContent=q.name+' · '+['','مبتدی','متوسط','حرفه‌ای'][q.level];
 $('questionText').textContent=q.q;$('feedback').textContent='یک گزینه را انتخاب کن.';$('refBox').innerHTML='';
 $('nextQuestion').disabled=true;$('nextQuestion').textContent=idx===session.length-1?'پایان بازی':'پرسش بعدی ←';
 $('answers').innerHTML='';order.forEach(i=>{const b=document.createElement('button');b.className='answer';b.textContent=q.a[i];b.onclick=()=>choose(i);$('answers').appendChild(b)});
 $('timerWrap').classList.toggle('hidden',!opts.timed);
 if(opts.timed){let left=TL;$('timerBar').style.width='100%';timer=setInterval(()=>{left--;$('timerBar').style.width=(left/TL*100)+'%';if(left<=0)choose(-1)},1000)}}
function choose(n){if(locked)return;locked=true;stopTimer();const q=session[idx],S=Store.get(),ok=n===q.correct;
 [...$('answers').children].forEach((b,k)=>{b.disabled=true;const i=order[k];if(i===q.correct)b.classList.add('correct');else if(i===n)b.classList.add('wrong')});
 S.answered++;const ls=S.levelStats[q.level]||(S.levelStats[q.level]={a:0,c:0});ls.a++;Store.touch();
 let msg;if(ok){chain++;right++;S.correct++;ls.c++;S.bestChain=Math.max(S.bestChain,chain);const gain=BASE[q.level]+Math.min(chain-1,3)*5;score+=gain;S.points+=gain;msg=`آفرین! +${fa(gain)} امتیاز`+(chain>1?` (زنجیره ${fa(chain)})`:'')+'. '+q.why}
 else{chain=0;msg=(n===-1?'زمان تمام شد. ':'')+'پاسخ درست: '+q.a[q.correct]+'. '+q.why}
 $('feedback').textContent=msg;
 if(q.ref)$('refBox').innerHTML=`<button class="ref-btn" data-ref="${esc(q.ref)}">📖 مطالعه بیشتر دربارهٔ این موضوع</button>`;
 Store.save();$('quizScore').textContent=fa(score)+' امتیاز';$('nextQuestion').disabled=false;App.render();App.checkBadges()}
function next(){if(done){close();return}if(!locked)return;idx++;if(idx>=session.length)return finish();show()}
function finish(){done=true;stopTimer();const S=Store.get();let extra='';
 if(opts.daily&&!S.dailyDone.includes(Store.today())){S.dailyDone.push(Store.today());S.points+=30;score+=30;extra=' + ۳۰ امتیاز پاداش چالش روزانه'}
 if(right===session.length)S.perfects++;
 S.history.unshift({d:Store.today(),pts:score,ok:right,n:session.length,m:opts.daily?'روزانه':'نبرد'});S.history=S.history.slice(0,30);
 Store.save();$('quizProgress').style.width='100%';$('timerWrap').classList.add('hidden');$('quizCategory').textContent='نتیجه تو';
 $('questionText').textContent='ماجراجویی تمام شد!';$('answers').innerHTML='';$('refBox').innerHTML='';
 $('feedback').textContent=`${fa(right)} پاسخ درست از ${fa(session.length)}؛ ${fa(score)} امتیاز${extra}.`;
 $('nextQuestion').textContent='بازگشت';$('nextQuestion').disabled=false;App.render();App.checkBadges()}
function close(){stopTimer();locked=true;$('quizOverlay').classList.add('hidden');App.render()}
window.Quiz={start,next,close};
})();
