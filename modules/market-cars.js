/* بازار خودرو؛ کارت‌های تصویری زنده قیمت برای تمام مدل‌ها */
(function(){
'use strict';
const API='https://api.nemuda.com/api/market/vehicles';
const SITE='https://nemuda.com';
const $=id=>document.getElementById(id);
const fmt=new Intl.NumberFormat('fa-IR',{maximumFractionDigits:0});
let busy=false,brandSlug='',modelSlug='';
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
function rootData(x){return x&&x.data!==undefined?x.data:x;}
function textValue(v){
 if(v===null||v===undefined)return '';
 if(typeof v==='string'||typeof v==='number')return String(v);
 if(typeof v==='object')for(const k of ['name','title','label','displayName','display_name','value','year','jalali','fa','en','slug'])if(typeof v[k]==='string'||typeof v[k]==='number')return String(v[k]);
 return '';
}
function slugOf(x){return textValue(x?.slug)||textValue(x?.yearSlug)||textValue(x?.modelYear)||textValue(x?.displayYear)||textValue(x?.year)||textValue(x?.id);}
function nameOf(x){return textValue(x?.name)||textValue(x?.title)||textValue(x?.label)||textValue(x?.displayName)||textValue(x?.display_name)||textValue(x?.displayYear)||textValue(x?.modelYear)||textValue(x?.year)||slugOf(x);}
function arraysAt(obj,keys){
 const d=rootData(obj);
 for(const k of keys){const v=d&&d[k];if(Array.isArray(v))return v;if(v&&typeof v==='object'){const a=Object.values(v).find(Array.isArray);if(a)return a;}}
 if(Array.isArray(d))return d;
 if(d&&typeof d==='object')for(const v of Object.values(d))if(Array.isArray(v)&&v.some(z=>z&&typeof z==='object'))return v;
 return [];
}
function options(p,keys){return arraysAt(p,keys).map(x=>typeof x==='string'?{slug:x,name:x,raw:x}:{slug:slugOf(x),name:nameOf(x),raw:x}).filter(x=>x.slug&&x.name);}
async function get(path){
 const r=await fetch(API+path,{cache:'no-store',headers:{Accept:'application/json'}});
 if(!r.ok)throw new Error('HTTP '+r.status);
 return r.json();
}
function setSelect(el,items,placeholder){
 el.innerHTML='<option value="">'+esc(placeholder)+'</option>'+items.map(x=>'<option value="'+esc(x.slug)+'">'+esc(x.name)+'</option>').join('');
 el.disabled=!items.length;
}
function state(msg){$('marketCarResults').innerHTML='<div class="market-loading">'+esc(msg)+'</div>';}
function imageUrl(yearSlug,refreshToken){
 return SITE+'/embed/car/'+encodeURIComponent(brandSlug)+'/'+encodeURIComponent(modelSlug)+'/'+encodeURIComponent(yearSlug)+'.svg?refresh='+refreshToken;
}
function renderCards(list){
 const token=Date.now();
 $('marketCarResults').innerHTML=list.map(v=>{
  const label=v.name||v.slug;
  const alt='کارت تصویری قیمت خودرو، مدل ساخت '+label+'، شامل قیمت، تعداد داده و تاریخ محاسبه';
  return '<article class="market-car-card market-car-live-card"><h4>'+esc('مدل ساخت '+label)+'</h4>'+
   '<div class="market-car-image-frame"><img class="market-car-live-image" src="'+esc(imageUrl(v.slug,token))+'" alt="'+esc(alt)+'" loading="lazy" referrerpolicy="no-referrer">'+
   '<span class="market-car-image-fallback" hidden>تصویر قیمت این سال از منبع بارگیری نشد.</span></div></article>';
 }).join('');
 $('marketCarResults').querySelectorAll('.market-car-live-image').forEach(img=>img.addEventListener('error',()=>{
  img.hidden=true;
  const fallback=img.parentElement.querySelector('.market-car-image-fallback');
  if(fallback)fallback.hidden=false;
 },{once:true}));
}
async function loadBrands(){
 if(busy)return;busy=true;state('در حال دریافت فهرست برندهای خودرو…');
 try{
  const p=await get('/car'),list=options(p,['brands','items','vehicles','children','results']);
  if(!list.length)throw new Error('فهرست برندها در پاسخ API پیدا نشد');
  setSelect($('marketCarBrand'),list,'انتخاب برند خودرو');
  $('marketCarStatus').textContent='برندها دریافت شدند؛ کارت‌های تصویری قیمت پس از انتخاب مدل نمایش داده می‌شوند.';
 }catch(e){
  state('دریافت فهرست خودروها ناموفق بود.');
  $('marketCarStatus').textContent='خطا در دریافت فهرست خودروها؛ اتصال یا پاسخ منبع را بررسی کنید.';
  console.warn('Iraneman car brands:',e);
 }finally{busy=false;}
}
async function loadModels(){
 brandSlug=$('marketCarBrand').value;modelSlug='';
 setSelect($('marketCarModel'),[],'در حال دریافت مدل‌ها…');
 if(!brandSlug){state('ابتدا برند خودرو را انتخاب کنید.');return;}
 state('در حال دریافت مدل‌های این برند…');
 try{
  const p=await get('/car/'+encodeURIComponent(brandSlug));
  const list=options(p,['models','items','vehicles','children','results']);
  if(!list.length)throw new Error('فهرست مدل‌ها در پاسخ API پیدا نشد');
  setSelect($('marketCarModel'),list,'انتخاب مدل خودرو');
  state('مدل خودرو را انتخاب کنید تا کارت‌های تصویری قیمت نمایش داده شوند.');
  $('marketCarStatus').textContent=fmt.format(list.length)+' مدل برای این برند موجود است.';
 }catch(e){
  setSelect($('marketCarModel'),[],'دریافت مدل ناموفق بود');
  state('دریافت مدل‌های خودرو ناموفق بود.');
  $('marketCarStatus').textContent='دریافت مدل‌ها ناموفق بود؛ لطفاً دوباره تلاش کنید.';
  console.warn('Iraneman car models:',e);
 }
}
async function loadModelOptions(){
 modelSlug=$('marketCarModel').value;
 if(!modelSlug){state('ابتدا مدل خودرو را انتخاب کنید.');return;}
 state('در حال دریافت سال‌های ساخت این مدل…');
 try{
  const p=await get('/car/'+encodeURIComponent(brandSlug)+'/'+encodeURIComponent(modelSlug));
  const list=options(p,['years','modelYears','model_years','variants','versions','trims','items','vehicles','children','results']);
  if(!list.length)throw new Error('فهرست سال‌های ساخت این مدل در پاسخ API پیدا نشد');
  renderCards(list);
  $('marketCarStatus').textContent='کارت تصویری زنده قیمت برای '+fmt.format(list.length)+' سال/گزینه ساخت بارگذاری شد. قیمت، تعداد داده و تاریخ داخل هر تصویر درج می‌شود.';
 }catch(e){
  state('دریافت سال‌های ساخت این مدل ناموفق بود.');
  $('marketCarStatus').textContent='فهرست سال‌های ساخت دریافت نشد؛ لطفاً دوباره تلاش کنید.';
  console.warn('Iraneman car model years:',e);
 }
}
function init(){
 const b=$('marketCarBrand'),m=$('marketCarModel'),r=$('marketCarRefresh');
 if(!b||b.dataset.bound)return;b.dataset.bound='1';
 b.addEventListener('change',loadModels);
 m.addEventListener('change',loadModelOptions);
 r.addEventListener('click',()=>m.value?loadModelOptions():b.value?loadModels():loadBrands());
 loadBrands();
}
if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',init);else init();
})();