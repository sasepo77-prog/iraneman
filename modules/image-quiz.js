/* مسابقه حدس تصویر جاذبه‌های ایران؛ دریافت تصویر دقیق و مقاوم از ویکی‌پدیای فارسی */
(function(){
'use strict';
const $=id=>document.getElementById(id);
const CACHE_KEY='iraneman_image_quiz_images_v2';
const API='https://fa.wikipedia.org/w/api.php';
let places=[],round=[],index=0,score=0,answeredCount=0,answered=false,active=false,requestToken=0,questionBusy=false;
const cache=(()=>{try{return JSON.parse(localStorage.getItem(CACHE_KEY)||'{}')}catch(_){return {}}})();
const esc=s=>String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
function shuffle(a){const x=a.slice();for(let i=x.length-1;i>0;i--){const j=Math.floor(Math.random()*(i+1));[x[i],x[j]]=[x[j],x[i]]}return x}
function save(){try{localStorage.setItem(CACHE_KEY,JSON.stringify(cache))}catch(_){}}
function normalize(s){return String(s||'').replace(/ي/g,'ی').replace(/ك/g,'ک').replace(/[،,:؛()]/g,' ').replace(/\s+/g,' ').trim().toLocaleLowerCase('fa')}
function titleMatch(expected,actual){
 const a=normalize(expected),b=normalize(actual);
 return a===b || (a.length>5 && (b.includes(a)||a.includes(b)));
}
async function fetchJSON(url,timeout=10000){
 const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),timeout);
 try{const r=await fetch(url,{signal:controller.signal,mode:'cors'});if(!r.ok)throw Error('HTTP '+r.status);return await r.json()}
 finally{clearTimeout(timer)}
}
function apiUrl(params){const p=new URLSearchParams({...params,format:'json',formatversion:'2',origin:'*'});return API+'?'+p.toString()}
async function imageCandidates(place){
 const found=[],seen=new Set();
 const add=page=>{
  if(!page||page.missing||!page.thumbnail||!page.thumbnail.source)return;
  if(!titleMatch(place.name,page.title))return;
  const url=page.thumbnail.source;if(seen.has(url))return;seen.add(url);
  found.push({url,article:page.fullurl||('https://fa.wikipedia.org/wiki/'+encodeURIComponent(page.title.replace(/ /g,'_'))),title:page.title});
 };
 const exact=await fetchJSON(apiUrl({action:'query',titles:place.name,redirects:'1',prop:'pageimages|info',piprop:'thumbnail',pithumbsize:'1200',inprop:'url'}));
 (exact.query&&exact.query.pages||[]).forEach(add);
 if(found.length)return found;
 const search=await fetchJSON(apiUrl({action:'query',generator:'search',gsrsearch:'"'+place.name+'"',gsrnamespace:'0',gsrlimit:'8',prop:'pageimages|info',piprop:'thumbnail',pithumbsize:'1200',inprop:'url'}));
 (search.query&&search.query.pages||[]).forEach(add);
 return found;
}
function imageLoads(url,timeout=9000){
 return new Promise(resolve=>{
  const img=new Image();let done=false;
  const finish=ok=>{if(done)return;done=true;clearTimeout(timer);img.onload=img.onerror=null;resolve(ok)};
  const timer=setTimeout(()=>finish(false),timeout);
  img.onload=()=>finish(img.naturalWidth>80&&img.naturalHeight>60);
  img.onerror=()=>finish(false);img.referrerPolicy='no-referrer';img.src=url;
 });
}
async function imageFor(place){
 const cached=cache[place.name];
 if(cached&&cached.url&&await imageLoads(cached.url))return cached;
 if(cached){delete cache[place.name];save()}
 const candidates=await imageCandidates(place);
 for(const item of candidates){
  if(await imageLoads(item.url)){cache[place.name]=item;save();return item}
 }
 return null;
}
async function loadPlaces(){
 if(places.length)return places;
 const r=await fetch('data/provinces.json');if(!r.ok)throw Error('فهرست استان‌ها بارگیری نشد.');
 const data=await r.json(),seen=new Set();
 data.forEach(p=>(p.attractions||[]).forEach(name=>{
  const key=(name||'').trim();if(key.length>2&&!seen.has(normalize(key))){seen.add(normalize(key));places.push({name:key,province:p.name})}
 }));
 return places;
}
function updateStats(){
 $('imageQuizCount').textContent=answeredCount+' / '+round.length;
 $('imageQuizScore').textContent=String(score);
 $('imageQuizProvince').textContent=round[index]?round[index].province:'—';
}
function setLoading(message){
 $('imageQuizLoading').hidden=false;$('imageQuizLoading').textContent=message;
 $('imageQuizPhoto').hidden=true;$('imageQuizPhoto').removeAttribute('src');
 $('imageQuizOptions').innerHTML='';$('imageQuizFeedback').textContent='';
 $('imageQuizSource').hidden=true;$('imageQuizNext').disabled=true;
}
function finish(message){
 active=false;questionBusy=false;
 const hasAnswered=answeredCount>0;
 $('imageQuizCount').textContent=answeredCount+' / '+round.length;
 $('imageQuizProvince').textContent='پایان';
 $('imageQuizLoading').hidden=false;
 $('imageQuizLoading').textContent=message||(hasAnswered?('🏆 پایان مسابقه! به '+answeredCount+' پرسش پاسخ دادی و '+score+' پاسخ درست داشتی.'):'برای این دور تصویر قابل‌نمایشی پیدا نشد. اتصال اینترنت را بررسی کن و مسابقه را دوباره آغاز کن.');
 $('imageQuizPhoto').hidden=true;$('imageQuizOptions').innerHTML='';
 $('imageQuizFeedback').textContent=score>=8?'عالی بود! شناختت از جاذبه‌های ایران چشمگیر است.':score>=5?'خوب بود؛ با ادامه بازی مکان‌های بیشتری را بشناس.':'یک دور دیگر بازی کن و جاذبه‌های بیشتری کشف کن.';
 $('imageQuizNext').disabled=true;$('imageQuizNext').textContent='مسابقه تمام شد';
}
function bindChoices(place,token){
 const choices=shuffle([place,...shuffle(places.filter(x=>normalize(x.name)!==normalize(place.name))).slice(0,3)]);
 $('imageQuizOptions').innerHTML=choices.map((x,i)=>'<button type="button" class="image-quiz-option" data-answer="'+(normalize(x.name)===normalize(place.name)?'1':'0')+'">'+['الف','ب','ج','د'][i]+' ـ '+esc(x.name)+'</button>').join('');
 $('imageQuizOptions').onclick=e=>{
  const b=e.target.closest('[data-answer]');if(!b||answered||token!==requestToken)return;
  answered=true;answeredCount++;const correct=b.dataset.answer==='1';if(correct)score++;
  $('imageQuizCount').textContent=answeredCount+' / '+round.length;
  $('imageQuizScore').textContent=String(score);
  $('imageQuizOptions').querySelectorAll('button').forEach(x=>{x.disabled=true;if(x.dataset.answer==='1')x.classList.add('correct');else if(x===b)x.classList.add('wrong')});
  $('imageQuizFeedback').textContent=correct?'آفرین! پاسخ درست است: '+place.name+'، استان '+place.province:'پاسخ درست: '+place.name+' — استان '+place.province;
  $('imageQuizNext').disabled=false;
 };
}
async function showQuestion(){
 if(!active)return;
 if(index>=round.length){finish();return}
 const token=++requestToken,place=round[index];answered=false;questionBusy=true;
 updateStats();setLoading('در حال آماده‌سازی تصویر پرسش…');
 try{
  const image=await imageFor(place);
  if(token!==requestToken||!active)return;
  if(!image){
   index++;questionBusy=false;
   if(index<round.length){showQuestion();return}
   finish();
   return;
  }
  const photo=$('imageQuizPhoto');
  photo.onload=()=>{if(token!==requestToken||!active)return;photo.hidden=false;$('imageQuizLoading').hidden=true;bindChoices(place,token);questionBusy=false};
  photo.onerror=()=>{if(token!==requestToken||!active)return;delete cache[place.name];save();index++;questionBusy=false;showQuestion()};
  photo.src=image.url;
  $('imageQuizSource').href=image.article;$('imageQuizSource').hidden=false;
 }catch(error){
  if(token!==requestToken||!active)return;
  // خطای موقت شبکه، به‌جای گیرکردن یا اجبار کاربر به رد سؤال، یک بار تلاش مجدد و سپس عبور خودکار.
  try{
   await new Promise(resolve=>setTimeout(resolve,450));
   const retry=await imageFor(place);
   if(token!==requestToken||!active)return;
   if(retry){
    const photo=$('imageQuizPhoto');
    photo.onload=()=>{if(token!==requestToken||!active)return;photo.hidden=false;$('imageQuizLoading').hidden=true;bindChoices(place,token);questionBusy=false};
    photo.onerror=()=>{delete cache[place.name];save();index++;questionBusy=false;showQuestion()};
    photo.src=retry.url;$('imageQuizSource').href=retry.article;$('imageQuizSource').hidden=false;return;
   }
  }catch(_){}
  if(token!==requestToken||!active)return;
  index++;questionBusy=false;
  if(index<round.length)showQuestion();
  else finish();
 }
 $('imageQuizNext').textContent=index===round.length-1?'نمایش نتیجه':'پرسش بعدی ←';
}
async function start(){
 if(!$('imageQuizCard'))return;
 active=true;index=0;score=0;answeredCount=0;answered=false;questionBusy=false;requestToken++;
 $('imageQuizNext').textContent='پرسش بعدی ←';
 setLoading('در حال آماده‌سازی مسابقه…');
 try{
  const all=await loadPlaces();if(!all.length)throw Error('هنوز جاذبه‌ای برای مسابقه ثبت نشده است.');
  round=shuffle(all).slice(0,10);await showQuestion();
 }catch(error){active=false;setLoading(error.message||'آماده‌سازی مسابقه ناموفق بود.')}
}
function stop(){active=false;requestToken++;questionBusy=false}
function init(){
 if(!$('imageQuizCard'))return;
 $('imageQuizNext').addEventListener('click',()=>{if(!answered||questionBusy)return;index++;showQuestion()});
 $('imageQuizRestart').addEventListener('click',start);
}
if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',init);else init();
window.ImageQuiz={start,stop};
})();