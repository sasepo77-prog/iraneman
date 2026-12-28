/* مسابقه حدس تصویر: فقط عکس‌های دارای شواهد ارتباط مستقیم از Wikimedia Commons */
(function(){
'use strict';
const $=id=>document.getElementById(id);
const API='https://commons.wikimedia.org/w/api.php';
const CACHE_KEY='iraneman_image_quiz_commons_v3';
const TARGET=10;
const SPECIAL_ALIASES={'شهر سوخته':['Shahr-e Sukhteh','Shahr-i Sokhta','Shahr-i-sokhta','Shahr i sokta','Burnt City']};
let places=[],pool=[],current=null,score=0,answeredCount=0,shownCount=0,answered=false,active=false,requestToken=0,questionBusy=false;
const cache=(()=>{try{return JSON.parse(localStorage.getItem(CACHE_KEY)||'{}')}catch(_){return {}}})();
const esc=s=>String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
function shuffle(a){const x=a.slice();for(let i=x.length-1;i>0;i--){const j=Math.floor(Math.random()*(i+1));[x[i],x[j]]=[x[j],x[i]]}return x}
function save(){try{localStorage.setItem(CACHE_KEY,JSON.stringify(cache))}catch(_){}}
function norm(s){return String(s||'').normalize('NFKC').toLocaleLowerCase('fa').replace(/ي/g,'ی').replace(/ك/g,'ک').replace(/[_،,:؛()\-]/g,' ').replace(/[^\p{L}\p{N}\s]/gu,' ').replace(/\s+/g,' ').trim()}
function tokens(s){return norm(s).split(' ').filter(x=>x.length>2&&!['the','and','of','در','و','از','های','شهر','تاریخی'].includes(x))}
function apiUrl(params){const p=new URLSearchParams({...params,format:'json',formatversion:'2',origin:'*'});return API+'?'+p.toString()}
async function fetchJSON(url,timeout=6500){
 const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),timeout);
 try{const r=await fetch(url,{signal:controller.signal,mode:'cors'});if(!r.ok)throw Error('HTTP '+r.status);return await r.json()}
 finally{clearTimeout(timer)}
}
function imageLoads(url,timeout=7500){
 return new Promise(resolve=>{
  const img=new Image();let done=false;
  const finish=ok=>{if(done)return;done=true;clearTimeout(timer);img.onload=img.onerror=null;resolve(ok)};
  const timer=setTimeout(()=>finish(false),timeout);
  img.onload=()=>finish(img.naturalWidth>=240&&img.naturalHeight>=160);
  img.onerror=()=>finish(false);img.referrerPolicy='no-referrer';img.src=url;
 });
}
function aliasesFor(place){return [...new Set([place.name,place.wikiTitle,...(SPECIAL_ALIASES[place.name]||[])].filter(Boolean).map(x=>String(x).trim()))]}
function relevance(place,page,alias){
 const file=norm((page.title||'').replace(/^File:/i,''));
 if(/\b(map|maps|location|locator|plan|satellite|topographic)\b|نقشه|موقعیت یابی/.test(file))return false;
 const cats=norm((page.categories||[]).map(x=>x.title).join(' '));
 const meta=page.imageinfo?.[0]?.extmetadata||{};
 const desc=norm(meta.ImageDescription?.value||''),caption=norm(meta.ObjectName?.value||'');
 const target=tokens(alias);if(!target.length)return false;
 const fileHits=target.filter(t=>file.includes(t)).length,catHits=target.filter(t=>cats.includes(t)).length,descHits=target.filter(t=>desc.includes(t)||caption.includes(t)).length;
 const exactCategory=cats.includes(norm(alias));
 const allInFile=target.length>=2&&fileHits===target.length;
 const allInEvidence=target.length>=2&&target.every(t=>(file+' '+cats+' '+desc+' '+caption).includes(t));
 return exactCategory||allInFile||(allInEvidence&&catHits>=1)||(target.length===1&&(fileHits===1||catHits===1)&&descHits===1);
}
async function commonsSearch(place,alias){
 const url=apiUrl({action:'query',generator:'search',gsrsearch:'"'+alias.replace(/"/g,' ')+'" filetype:bitmap',gsrnamespace:'6',gsrlimit:'18',prop:'imageinfo|categories',iiprop:'url|size|extmetadata',iiurlwidth:'1200',cllimit:'30'});
 const data=await fetchJSON(url);
 return (data.query&&data.query.pages||[]).filter(p=>{
  const info=p.imageinfo&&p.imageinfo[0];
  return info&&info.thumburl&&info.width>=240&&info.height>=160&&relevance(place,p,alias);
 }).map(p=>({url:p.imageinfo[0].thumburl,article:'https://commons.wikimedia.org/wiki/'+encodeURIComponent(p.title.replace(/ /g,'_')),title:p.title,width:p.imageinfo[0].width,height:p.imageinfo[0].height,license:p.imageinfo[0].extmetadata?.LicenseShortName?.value||''}));
}
async function imageFor(place){
 const old=cache[place.name];if(old&&old.url&&await imageLoads(old.url))return old;
 if(old){delete cache[place.name];save()}
 const aliases=aliasesFor(place),batches=await Promise.all(aliases.map(alias=>commonsSearch(place,alias).catch(()=>[])));
 const candidates=[],seen=new Set();
 batches.flat().forEach(x=>{if(!seen.has(x.url)){seen.add(x.url);candidates.push(x)}});
 for(const item of candidates){if(await imageLoads(item.url)){cache[place.name]=item;save();return item}}
 return null;
}
async function loadPlaces(){
 if(places.length)return places;
 const r=await fetch('data/provinces.json');if(!r.ok)throw Error('فهرست استان‌ها بارگیری نشد.');
 const data=await r.json(),seen=new Set();
 data.forEach(p=>(p.attractions||[]).forEach(name=>{
  const key=(name||'').trim(),id=norm(key);
  if(key.length>2&&!seen.has(id)){seen.add(id);places.push({name:key,province:p.name,wikiTitle:p.wikipediaTitles?.[key]||key,sourceUrl:p.wikipediaSourceUrls?.[key]||''})}
 }));
 return places;
}
function setLoading(message){
 $('imageQuizLoading').hidden=false;$('imageQuizLoading').textContent=message;
 $('imageQuizPhoto').hidden=true;$('imageQuizPhoto').removeAttribute('src');
 $('imageQuizOptions').innerHTML='';$('imageQuizFeedback').textContent='';
 $('imageQuizSource').hidden=true;$('imageQuizNext').disabled=true;
}
function stats(){
 $('imageQuizCount').textContent=shownCount+' / '+TARGET;$('imageQuizScore').textContent=String(score);
 $('imageQuizProvince').textContent=current?current.province:'—';
}
function finish(exhausted=false){
 active=false;questionBusy=false;
 $('imageQuizCount').textContent=answeredCount+' / '+TARGET;$('imageQuizProvince').textContent='پایان';
 $('imageQuizPhoto').hidden=true;$('imageQuizOptions').innerHTML='';
 $('imageQuizCard').hidden=true;
 $('imageQuizResultScore').textContent=score+' از '+answeredCount+' پاسخ درست';
 $('imageQuizResultMessage').textContent=exhausted&&shownCount<TARGET?'همه مکان‌های دارای تصویر معتبر بررسی شدند. این دور با '+shownCount+' پرسش تصویری به پایان رسید.':(score>=8?'عالی بود! شناختت از جاذبه‌های ایران چشمگیر است.':score>=5?'خوب بود؛ با ادامه بازی مکان‌های بیشتری را بشناس.':'یک دور دیگر بازی کن و جاذبه‌های بیشتری کشف کن.');
 $('imageQuizResultArea').hidden=false;
 $('imageQuizView').classList.remove('is-playing');$('imageQuizView').classList.add('is-result');
 document.body.classList.add('image-quiz-live-lock');
}
function bindChoices(place,token){
 const choices=shuffle([place,...shuffle(places.filter(x=>norm(x.name)!==norm(place.name))).slice(0,3)]);
 $('imageQuizOptions').innerHTML=choices.map((x,i)=>'<button type="button" class="image-quiz-option" data-answer="'+(norm(x.name)===norm(place.name)?'1':'0')+'">'+['الف','ب','ج','د'][i]+' ـ '+esc(x.name)+'</button>').join('');
 $('imageQuizOptions').onclick=e=>{
  const b=e.target.closest('[data-answer]');if(!b||answered||token!==requestToken)return;
  answered=true;answeredCount++;const correct=b.dataset.answer==='1';if(correct)score++;
  $('imageQuizCount').textContent=answeredCount+' / '+TARGET;$('imageQuizScore').textContent=String(score);
  $('imageQuizOptions').querySelectorAll('button').forEach(x=>{x.disabled=true;if(x.dataset.answer==='1')x.classList.add('correct');else if(x===b)x.classList.add('wrong')});
  $('imageQuizFeedback').textContent=correct?'آفرین! پاسخ درست است: '+place.name+'، استان '+place.province:'پاسخ درست: '+place.name+' — استان '+place.province;
  $('imageQuizNext').disabled=false;
 };
}
async function nextAvailable(){
 if(!active)return;
 if(shownCount>=TARGET){finish(false);return}
 questionBusy=true;answered=false;
 while(active&&pool.length){
  const token=++requestToken,place=pool.shift();
  setLoading('در حال یافتن تصویر معتبر برای پرسش '+(shownCount+1)+'…');
  let image=null;try{image=await imageFor(place)}catch(_){image=null}
  if(!active||token!==requestToken)return;
  if(!image)continue;
  const loaded=await imageLoads(image.url,7500);
  if(!active||token!==requestToken)return;
  if(!loaded){delete cache[place.name];save();continue}
  current=place;shownCount++;stats();
  const photo=$('imageQuizPhoto');photo.onload=null;photo.onerror=null;photo.src=image.url;photo.hidden=false;
  $('imageQuizLoading').hidden=true;$('imageQuizSource').href=image.article;$('imageQuizSource').hidden=false;
  bindChoices(place,token);questionBusy=false;
  $('imageQuizNext').textContent=shownCount===TARGET?'نمایش نتیجه':'پرسش بعدی ←';return;
 }
 if(active)finish(true);
}
async function start(){
 if(!$('imageQuizCard'))return;
 active=true;requestToken++;score=0;answeredCount=0;shownCount=0;answered=false;questionBusy=true;current=null;
 $('imageQuizView').classList.remove('is-result');$('imageQuizView').classList.add('is-playing');document.body.classList.add('image-quiz-live-lock');
 $('imageQuizCard').hidden=false;$('imageQuizResultArea').hidden=true;
 $('imageQuizNext').textContent='پرسش بعدی ←';setLoading('در حال آماده‌سازی مسابقه…');
 try{const all=await loadPlaces();if(!all.length)throw Error('هنوز جاذبه‌ای برای مسابقه ثبت نشده است.');pool=shuffle(all);await nextAvailable()}
 catch(error){active=false;questionBusy=false;setLoading(error.message||'آماده‌سازی مسابقه ناموفق بود.')}
}
function stop(){active=false;requestToken++;questionBusy=false;pool=[];$('imageQuizView')?.classList.remove('is-playing','is-result');document.body.classList.remove('image-quiz-live-lock');}
function init(){
 if(!$('imageQuizCard'))return;
 $('imageQuizNext').addEventListener('click',()=>{if(!answered||questionBusy)return;if(shownCount>=TARGET)finish(false);else nextAvailable()});
 $('imageQuizRestart').addEventListener('click',start);
 $('imageQuizResultRestart')?.addEventListener('click',start);
 $('imageQuizResultHome')?.addEventListener('click',()=>{stop();window.App?.show?.('home');});
}
if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',init);else init();
window.ImageQuiz={start,stop};
})();