/* بازی حدس تصویر جاذبه‌های ایران؛ تصاویر از API رسمی ویکی‌پدیای فارسی */
(function(){
'use strict';
const $=id=>document.getElementById(id);
const CACHE_KEY='iraneman_image_quiz_images_v1';
let places=[],round=[],index=0,score=0,answered=false,active=false,requestToken=0;
const cache=(()=>{try{return JSON.parse(localStorage.getItem(CACHE_KEY)||'{}')}catch(_){return {}}})();
const esc=s=>String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
function shuffle(a){const x=a.slice();for(let i=x.length-1;i>0;i--){const j=Math.floor(Math.random()*(i+1));[x[i],x[j]]=[x[j],x[i]]}return x}
function save(){try{localStorage.setItem(CACHE_KEY,JSON.stringify(cache))}catch(_){}}
async function loadPlaces(){
 if(places.length)return places;
 const r=await fetch('data/provinces.json');if(!r.ok)throw Error('فهرست استان‌ها بارگیری نشد.');
 const data=await r.json();const seen=new Set();
 data.forEach(p=>(p.attractions||[]).forEach(name=>{const key=(name||'').trim();if(key.length>2&&!seen.has(key)){seen.add(key);places.push({name:key,province:p.name})}}));
 return places;
}
async function imageFor(place){
 if(cache[place.name])return cache[place.name];
 const params=new URLSearchParams({action:'query',titles:place.name,redirects:'1',prop:'pageimages|info',piprop:'thumbnail',pithumbsize:'1000',inprop:'url',format:'json',formatversion:'2',origin:'*'});
 const response=await fetch('https://fa.wikipedia.org/w/api.php?'+params.toString());
 if(!response.ok)throw Error('ارتباط با ویکی‌پدیا برقرار نشد.');
 const data=await response.json(),page=(data.query&&data.query.pages||[]).find(x=>!x.missing&&x.thumbnail&&x.thumbnail.source);
 if(!page) return null;
 const item={url:page.thumbnail.source,article:page.fullurl||('https://fa.wikipedia.org/wiki/'+encodeURIComponent(page.title.replace(/ /g,'_'))),title:page.title};
 cache[place.name]=item;save();return item;
}
function updateStats(){$('imageQuizCount').textContent=(index+1)+' / '+round.length;$('imageQuizScore').textContent=String(score);$('imageQuizProvince').textContent=round[index]?round[index].province:'—'}
function setLoading(message){$('imageQuizLoading').hidden=false;$('imageQuizLoading').textContent=message;$('imageQuizPhoto').hidden=true;$('imageQuizOptions').innerHTML='';$('imageQuizFeedback').textContent='';$('imageQuizSource').hidden=true;$('imageQuizNext').disabled=true}
function finish(){active=false;$('imageQuizCount').textContent=round.length+' / '+round.length;$('imageQuizProvince').textContent='پایان';$('imageQuizLoading').hidden=false;$('imageQuizLoading').textContent='🏆 پایان مسابقه! از '+round.length+' پرسش، '+score+' پاسخ درست دادی.';$('imageQuizPhoto').hidden=true;$('imageQuizOptions').innerHTML='';$('imageQuizFeedback').textContent=score>=8?'عالی بود! شناختت از جاذبه‌های ایران چشمگیر است.':score>=5?'خوب بود؛ با ادامه بازی مکان‌های بیشتری را بشناس.':'یک دور دیگر بازی کن و جاذبه‌های بیشتری کشف کن.';$('imageQuizNext').disabled=true;$('imageQuizNext').textContent='مسابقه تمام شد';}
async function showQuestion(){
 if(index>=round.length){finish();return}
 answered=false;const token=++requestToken,place=round[index];updateStats();setLoading('در حال دریافت تصویر «'+place.name+'» از ویکی‌پدیای فارسی…');
 const choices=shuffle([place,...shuffle(places.filter(x=>x.name!==place.name)).slice(0,3)]);
 $('imageQuizOptions').innerHTML=choices.map((x,i)=>'<button type="button" class="image-quiz-option" data-answer="'+(x.name===place.name?'1':'0')+'" data-name="'+esc(x.name)+'">'+['الف','ب','ج','د'][i]+' ـ '+esc(x.name)+'</button>').join('');
 $('imageQuizOptions').onclick=e=>{const b=e.target.closest('[data-answer]');if(!b||answered)return;answered=true;const correct=b.dataset.answer==='1';if(correct)score++;$('imageQuizScore').textContent=String(score);$('imageQuizOptions').querySelectorAll('button').forEach(x=>{x.disabled=true;if(x.dataset.answer==='1')x.classList.add('correct');else if(x===b)x.classList.add('wrong')});$('imageQuizFeedback').textContent=correct?'آفرین! پاسخ درست است: '+place.name+'، استان '+place.province: 'پاسخ درست: '+place.name+' — استان '+place.province;$('imageQuizNext').disabled=false};
 try{
  const image=await imageFor(place);if(token!==requestToken||!active)return;
  if(!image){$('imageQuizLoading').textContent='برای این جاذبه تصویر مناسبی در ویکی‌پدیای فارسی پیدا نشد.';$('imageQuizOptions').innerHTML='<button class="image-quiz-option" type="button" id="imageQuizSkip">رفتن به پرسش بعدی</button>';$('imageQuizSkip').onclick=()=>{index++;showQuestion()};return}
  $('imageQuizPhoto').src=image.url;$('imageQuizPhoto').hidden=false;$('imageQuizLoading').hidden=true;$('imageQuizSource').href=image.article;$('imageQuizSource').hidden=false;
 }catch(error){if(token!==requestToken||!active)return;$('imageQuizLoading').textContent='بارگیری تصویر انجام نشد. اتصال اینترنت را بررسی کن و دوباره تلاش کن.';$('imageQuizOptions').innerHTML='<button class="image-quiz-option" type="button" id="imageQuizRetry">تلاش دوباره</button><button class="image-quiz-option" type="button" id="imageQuizSkip">رد کردن پرسش</button>';$('imageQuizRetry').onclick=()=>showQuestion();$('imageQuizSkip').onclick=()=>{index++;showQuestion()}}
 $('imageQuizNext').textContent=index===round.length-1?'نمایش نتیجه':'پرسش بعدی ←';
}
async function start(){
 if(!$('imageQuizCard'))return;active=true;index=0;score=0;answered=false;requestToken++;
 setLoading('در حال آماده‌سازی مسابقه…');
 try{const all=await loadPlaces();if(!all.length)throw Error('هنوز جاذبه‌ای برای مسابقه ثبت نشده است.');round=shuffle(all).slice(0,10);await showQuestion()}
 catch(error){active=false;setLoading(error.message||'آماده‌سازی مسابقه ناموفق بود.');}
}
function init(){if(!$('imageQuizCard'))return;$('imageQuizNext').addEventListener('click',()=>{if(!answered)return;index++;showQuestion()});$('imageQuizRestart').addEventListener('click',start)}
if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',init);else init();
window.ImageQuiz={start};
})();