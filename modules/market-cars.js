/* بازار خودرو؛ دریافت مستقیم JSON و نمایش قیمت‌های واقعی منتشرشده */
(function(){
'use strict';
const API='https://api.nemuda.com/api/market/vehicles';
const SITE='https://nemuda.com';
const $=id=>document.getElementById(id);
const fmt=new Intl.NumberFormat('fa-IR',{maximumFractionDigits:0});
const money=n=>Number.isFinite(n)&&n>0?fmt.format(Math.round(n))+' تومان':'قیمت منتشر نشده';
let busy=false,brandSlug='',modelSlug='',metaDate='';
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
function root(x){return x&&x.data!==undefined?x.data:x;}
function val(v){
 if(v===null||v===undefined)return '';
 if(typeof v==='string'||typeof v==='number')return String(v);
 if(typeof v==='object')for(const k of ['name','title','label','displayName','display_name','value','year','jalali','fa','slug'])if(typeof v[k]==='string'||typeof v[k]==='number')return String(v[k]);
 return '';
}
function slugOf(x){return val(x?.slug)||val(x?.yearSlug)||val(x?.modelYear)||val(x?.displayYear)||val(x?.year)||val(x?.id);}
function nameOf(x){return val(x?.name)||val(x?.title)||val(x?.label)||val(x?.displayName)||val(x?.display_name)||val(x?.displayYear)||val(x?.modelYear)||val(x?.year)||slugOf(x);}
function arraysAt(payload,keys){
 const d=root(payload);
 for(const k of keys){
  const v=d&&d[k];
  if(Array.isArray(v))return v;
  if(v&&typeof v==='object'){const a=Object.values(v).find(Array.isArray);if(a)return a;}
 }
 if(Array.isArray(d))return d;
 if(d&&typeof d==='object')for(const v of Object.values(d))if(Array.isArray(v)&&v.some(z=>z&&typeof z==='object'))return v;
 return [];
}
function options(payload,keys){
 return arraysAt(payload,keys).map(x=>typeof x==='string'?{slug:x,name:x,raw:x}:{slug:slugOf(x),name:nameOf(x),raw:x}).filter(x=>x.slug&&x.name);
}
function deepObject(payload){
 const d=root(payload);
 if(!d||typeof d!=='object')return {};
 if(d.price!==undefined||d.modelYear!==undefined||d.computedAt!==undefined)return d;
 for(const k of ['vehicle','item','result','figure','summary'])if(d[k]&&typeof d[k]==='object')return d[k];
 return d;
}
function num(v){
 if(v&&typeof v==='object')v=v.value??v.amount??v.price??v.count;
 if(v===null||v===undefined||v==='')return NaN;
 const n=Number(v);return Number.isFinite(n)?n:NaN;
}
async function get(path){
 const r=await fetch(API+path,{cache:'no-store',headers:{Accept:'application/json'}});
 if(!r.ok)throw new Error('HTTP '+r.status);
 return r.json();
}
function setSelect(el,list,placeholder){
 el.innerHTML='<option value="">'+esc(placeholder)+'</option>'+list.map(x=>'<option value="'+esc(x.slug)+'">'+esc(x.name)+'</option>').join('');
 el.disabled=!list.length;
}
function state(msg){$('marketCarResults').innerHTML='<div class="market-loading">'+esc(msg)+'</div>';}
function pageUrl(yearSlug){return SITE+'/car/'+[brandSlug,modelSlug,yearSlug].map(encodeURIComponent).join('/');}
function dateText(d){
 const raw=d.computedAt||d.computed_at||metaDate;
 if(!raw)return 'تاریخ محاسبه در پاسخ این گزینه اعلام نشده';
 const dt=new Date(raw);
 return Number.isNaN(dt.getTime())?String(raw):dt.toLocaleString('fa-IR');
}
function renderYear(payload,option){
 const d=deepObject(payload),raw=option.raw||{};
 const price=num(d.price),points=num(d.dataPoints),total=num(d.totalCount),days=num(d.windowDays);
 const low=num(d.priceRange?.low),high=num(d.priceRange?.high);
 const year=val(d.displayYear)||val(d.modelYear)||val(raw.displayYear)||val(raw.modelYear)||val(raw.year)||option.name||option.slug;
 const yearCalendar=d.yearCalendar||raw.yearCalendar;
 const yearLabel=yearCalendar==='gregorian'?'میلادی':yearCalendar==='jalali'?'شمسی':'تقویم اعلام‌نشده';
 const enough=Number.isFinite(points)&&points>=10;
 const priceLabel=Number.isFinite(price)&&price>0?money(price):(Number.isFinite(points)&&points<10?'داده کافی برای انتشار قیمت وجود ندارد':'قیمت منتشر نشده');
 const range=Number.isFinite(low)&&Number.isFinite(high)&&low>0&&high>=low?'بازه میانی قیمت: '+money(low)+' تا '+money(high):'';
 const mileage=num(d.mileageKm);
 const zero=d.zeroKm&&typeof d.zeroKm==='object'?d.zeroKm:null;
 const zeroPrice=zero?num(zero.price):NaN;
 const zeroPoints=zero?num(zero.dataPoints):NaN;
 const exit=d.exit&&typeof d.exit==='object'?d.exit:null;
 const exitLabel=exit&&exit.typical?({ 'under-a-week':'کمتر از یک هفته','one-to-two-weeks':'یک تا دو هفته','over-two-weeks':'بیش از دو هفته','over-a-week':'بیش از یک هفته' }[exit.typical]||''): '';
 const url=pageUrl(option.slug);
 const coverage=d.coverage==='solid'?'پوشش داده: مناسب':d.coverage==='limited'?'پوشش داده: محدود':d.coverage==='none'?'پوشش داده: بدون عدد': '';
 const stats=[
  Number.isFinite(points)?'داده‌های مبنای قیمت: '+fmt.format(points):'تعداد داده‌های مبنا اعلام نشده',
  Number.isFinite(total)?'کل داده‌های بررسی‌شده: '+fmt.format(total):'',
  Number.isFinite(days)?'بازه بررسی: '+fmt.format(days)+' روز':'',
  coverage
 ].filter(Boolean).join(' · ');
 const details=[
  range,
  Number.isFinite(mileage)&&mileage>0?'کارکرد معمول: حدود '+fmt.format(mileage)+' کیلومتر':'',
  exitLabel?'زمان معمول خروج از بازار: '+exitLabel:'',
  Number.isFinite(zeroPrice)&&zeroPrice>0?'قیمت صفر کیلومتر: '+money(zeroPrice)+(Number.isFinite(zeroPoints)?' · '+fmt.format(zeroPoints)+' داده':''):''
 ].filter(Boolean);
 const creditDate=dateText(d);
 return '<article class="market-car-card market-car-data-card"><h4>'+esc('مدل ساخت '+year+' ('+yearLabel+')')+'</h4>'+
  '<div class="market-car-price">'+esc(priceLabel)+'</div>'+
  '<div class="market-car-meta">'+esc(stats)+'<br>تاریخ محاسبه: '+esc(creditDate)+'</div>'+
  (details.length?'<div class="market-car-range">'+details.map(esc).join('<br>')+'</div>':'')+
  '<div class="market-car-credit">منبع داده: <a href="'+esc(url)+'" target="_blank" rel="noopener noreferrer">نمودا</a> · تاریخ: '+esc(creditDate)+'</div>'+
  (Number.isFinite(points)&&points<10?'<div class="market-car-meta">این گزینه کمتر از ۱۰ داده دارد؛ بنابراین قیمت عددی آن منتشر نشده است.</div>':'')+
  '</article>';
}
async function loadBrands(){
 if(busy)return;busy=true;state('در حال دریافت فهرست برندهای خودرو…');
 try{
  const responses=await Promise.all([get('/car'),get('/meta').catch(()=>null)]);
  const p=responses[0],meta=responses[1];
  if(meta){const md=root(meta);metaDate=md.computedAt||md.computed_at||md.lastComputedAt||md.last_computed_at||'';}
  const list=options(p,['brands','items','vehicles','children','results']);
  if(!list.length)throw new Error('ساختار فهرست برندها قابل تشخیص نیست');
  setSelect($('marketCarBrand'),list,'انتخاب برند خودرو');
  $('marketCarStatus').textContent='فهرست برندها دریافت شد؛ قیمت‌ها از داده ساختاریافته خوانده می‌شوند.';
 }catch(e){state('دریافت فهرست خودروها ناموفق بود.');$('marketCarStatus').textContent='خطا در دریافت داده خودرو؛ اتصال یا ساختار پاسخ API را بررسی کنید.';console.warn('Iraneman vehicles:',e);}
 finally{busy=false;}
}
async function loadModels(){
 brandSlug=$('marketCarBrand').value;modelSlug='';
 setSelect($('marketCarModel'),[],'در حال دریافت مدل‌ها…');
 if(!brandSlug){state('ابتدا برند خودرو را انتخاب کنید.');return;}
 state('در حال دریافت مدل‌های این برند…');
 try{
  const p=await get('/car/'+encodeURIComponent(brandSlug));
  const list=options(p,['models','items','vehicles','children','results']);
  if(!list.length)throw new Error('فهرست مدل‌ها در پاسخ پیدا نشد');
  setSelect($('marketCarModel'),list,'انتخاب مدل خودرو');
  state('مدل خودرو را انتخاب کنید تا قیمت سال‌های ساخت نمایش داده شود.');
 }catch(e){setSelect($('marketCarModel'),[],'دریافت مدل ناموفق بود');state('دریافت مدل‌های خودرو ناموفق بود.');console.warn('Iraneman vehicle models:',e);}
}
async function loadModelYears(){
 modelSlug=$('marketCarModel').value;
 if(!modelSlug){state('ابتدا مدل خودرو را انتخاب کنید.');return;}
 state('در حال دریافت سال‌های ساخت و قیمت‌های هر سال…');
 try{
  const p=await get('/car/'+encodeURIComponent(brandSlug)+'/'+encodeURIComponent(modelSlug));
  const list=options(p,['years','modelYears','model_years','variants','versions','trims','items','vehicles','children','results']);
  if(!list.length)throw new Error('فهرست سال‌های ساخت در پاسخ منبع پیدا نشد');
  $('marketCarStatus').textContent='در حال دریافت قیمت ساختاریافته '+fmt.format(list.length)+' گزینه…';
  const cards=[];
  const concurrency=4;
  for(let i=0;i<list.length;i+=concurrency){
   const batch=list.slice(i,i+concurrency);
   const results=await Promise.all(batch.map(async v=>{
    try{return {html:renderYear(await get('/car/'+encodeURIComponent(brandSlug)+'/'+encodeURIComponent(modelSlug)+'/'+encodeURIComponent(v.slug)),v)};}
    catch(e){return {html:'<article class="market-car-card"><h4>'+esc('مدل ساخت '+v.name)+'</h4><div class="market-car-meta">دریافت جزئیات این سال ناموفق بود.</div></article>',error:e};}
   }));
   cards.push(...results);
   $('marketCarResults').innerHTML=cards.map(x=>x.html).join('');
  }
  const failures=cards.filter(x=>x.error).length;
  $('marketCarStatus').textContent='قیمت مستقیم JSON برای '+fmt.format(list.length-failures)+' از '+fmt.format(list.length)+' گزینه دریافت شد.'+(failures?' · '+fmt.format(failures)+' گزینه ناموفق بود.':'');
 }catch(e){state('دریافت قیمت‌های مدل ناموفق بود.');$('marketCarStatus').textContent='خطا در دریافت قیمت‌ها؛ لطفاً دوباره تلاش کنید.';console.warn('Iraneman vehicle prices:',e);}
}
function init(){
 const b=$('marketCarBrand'),m=$('marketCarModel'),r=$('marketCarRefresh');
 if(!b||b.dataset.bound)return;b.dataset.bound='1';
 b.addEventListener('change',loadModels);
 m.addEventListener('change',loadModelYears);
 r.addEventListener('click',()=>m.value?loadModelYears():b.value?loadModels():loadBrands());
 loadBrands();
}
if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',init);else init();
})();