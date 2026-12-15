/* بازار خودرو؛ کارت‌های داخلی با داده عمومی نمودا */
(function(){
'use strict';
const API='https://api.nemuda.com/api/market/vehicles';
const SITE='https://nemuda.com';
const $=id=>document.getElementById(id);
const fmt=new Intl.NumberFormat('fa-IR',{maximumFractionDigits:0});
const money=n=>Number.isFinite(Number(n))&&Number(n)>0?fmt.format(Number(n))+' تومان':'قیمت منتشر نشده';
let busy=false,brandSlug='',modelSlug='',yearSlug='';
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
function rootData(x){return x&&x.data!==undefined?x.data:x}
function slugOf(x){return String(x?.slug||x?.brandSlug||x?.modelSlug||x?.yearSlug||x?.id||'').trim()}
function nameOf(x){return String(x?.name||x?.title||x?.label||x?.displayName||x?.display_name||slugOf(x)).trim()}
function arraysAt(obj,keys){
 const data=rootData(obj);
 for(const key of keys){
  const v=data&&data[key];
  if(Array.isArray(v))return v;
  if(v&&typeof v==='object'){
   const nested=Object.values(v).find(Array.isArray);
   if(nested)return nested;
  }
 }
 if(Array.isArray(data))return data;
 if(data&&typeof data==='object'){
  for(const v of Object.values(data))if(Array.isArray(v)&&v.some(z=>z&&typeof z==='object'))return v;
 }
 return [];
}
function options(payload,keys){
 return arraysAt(payload,keys).map(x=>{
  if(typeof x==='string')return {slug:x,name:x};
  return {slug:slugOf(x),name:nameOf(x),raw:x};
 }).filter(x=>x.slug&&x.name);
}
async function get(path){
 const r=await fetch(API+path,{cache:'no-store',headers:{Accept:'application/json'}});
 if(!r.ok)throw new Error('HTTP '+r.status);
 return r.json();
}
function setSelect(el,items,placeholder){
 el.innerHTML='<option value="">'+esc(placeholder)+'</option>'+items.map(x=>'<option value="'+esc(x.slug)+'">'+esc(x.name)+'</option>').join('');
 el.disabled=!items.length;
}
function state(message){$('marketCarResults').innerHTML='<div class="market-loading">'+esc(message)+'</div>'}
function renderVehicle(data){
 const d=rootData(data)||{};
 const price=Number(d.price);
 const range=d.priceRange&&Number.isFinite(Number(d.priceRange.low))&&Number.isFinite(Number(d.priceRange.high))
  ?'بازه نیمه میانی: '+money(d.priceRange.low)+' تا '+money(d.priceRange.high):'';
 const points=Number.isFinite(Number(d.dataPoints))?'تعداد داده‌های مبنا: '+fmt.format(d.dataPoints):'تعداد داده‌های مبنا اعلام نشده';
 const days=Number.isFinite(Number(d.windowDays))?' · بازه محاسبه: '+fmt.format(d.windowDays)+' روز':'';
 const computed=d.computedAt?new Date(d.computedAt).toLocaleString('fa-IR'):'نامشخص';
 const title=[nameOf(d),d.modelYear||d.displayYear||yearSlug].filter(Boolean).join(' · ');
 const href=SITE+'/car/'+[brandSlug,modelSlug,yearSlug].filter(Boolean).join('/');
 $('marketCarResults').innerHTML='<article class="market-car-card"><h4>'+esc(title||'قیمت بازار خودرو')+'</h4><div class="market-car-price">'+esc(money(price))+'</div><div class="market-car-meta">'+esc(points+days)+'<br>تاریخ محاسبه: '+esc(computed)+'</div>'+(range?'<div class="market-car-range">'+esc(range)+'</div>':'')+'<a class="market-car-link" href="'+esc(href)+'" target="_blank" rel="noopener noreferrer">مشاهده صفحه همین خودرو در نمودا ↗</a></article>';
 $('marketCarStatus').textContent='داده دریافت شد · منبع: نمودا';
}
async function loadBrands(){
 if(busy)return;busy=true;state('در حال دریافت برندهای خودرو…');
 try{
  const payload=await get('/car');
  const list=options(payload,['brands','items','vehicles','children','results']);
  if(!list.length)throw new Error('فهرست برندها در پاسخ API قابل تشخیص نیست');
  setSelect($('marketCarBrand'),list,'انتخاب برند خودرو');
  $('marketCarStatus').textContent='فهرست برندها دریافت شد · منبع: نمودا';
 }catch(e){state('دریافت فهرست خودروها ناموفق بود. لطفاً بعداً دوباره تلاش کنید.');$('marketCarStatus').textContent='خطا در دریافت داده؛ '+e.message;console.warn('Nemuda vehicle brands:',e)}
 finally{busy=false}
}
async function loadModels(){
 const brand=$('marketCarBrand').value;brandSlug=brand;modelSlug='';yearSlug='';
 setSelect($('marketCarModel'),[],'در حال دریافت مدل‌ها…');setSelect($('marketCarYear'),[],'ابتدا مدل را انتخاب کنید');
 if(!brand)return;
 state('در حال دریافت مدل‌های این برند…');
 try{
  const p=await get('/car/'+encodeURIComponent(brand));
  const list=options(p,['models','items','vehicles','children','results']);
  if(!list.length)throw new Error('فهرست مدل‌ها در پاسخ API قابل تشخیص نیست');
  setSelect($('marketCarModel'),list,'انتخاب مدل خودرو');state('مدل را انتخاب کنید.');
 }catch(e){setSelect($('marketCarModel'),[],'دریافت مدل ناموفق بود');state('دریافت مدل‌های خودرو ناموفق بود.');console.warn('Nemuda vehicle models:',e)}
}
async function loadYears(){
 const model=$('marketCarModel').value;modelSlug=model;yearSlug='';
 setSelect($('marketCarYear'),[],'در حال دریافت سال‌ها…');
 if(!model)return;
 state('در حال دریافت سال‌های ساخت…');
 try{
  const p=await get('/car/'+encodeURIComponent(brandSlug)+'/'+encodeURIComponent(model));
  const list=options(p,['years','modelYears','model_years','items','vehicles','children','results']);
  if(!list.length)throw new Error('فهرست سال‌ها در پاسخ API قابل تشخیص نیست');
  list.sort((a,b)=>Number(b.slug)-Number(a.slug));
  setSelect($('marketCarYear'),list,'انتخاب سال ساخت');
  if(list.length===1){$('marketCarYear').value=list[0].slug;await loadYear()}
  else state('سال ساخت را انتخاب کنید.');
 }catch(e){setSelect($('marketCarYear'),[],'دریافت سال ناموفق بود');state('دریافت سال‌های ساخت ناموفق بود.');console.warn('Nemuda vehicle years:',e)}
}
async function loadYear(){
 const year=$('marketCarYear').value;yearSlug=year;
 if(!year)return;
 state('در حال دریافت قیمت بازار…');
 try{
  const p=await get('/car/'+encodeURIComponent(brandSlug)+'/'+encodeURIComponent(modelSlug)+'/'+encodeURIComponent(year));
  renderVehicle(p);
 }catch(e){state('قیمت این تیپ و سال در حال حاضر منتشر نشده یا دریافت آن ناموفق بود.');$('marketCarStatus').textContent='قیمت کارخانه و صفرکیلومتر در این بخش نمایش داده نمی‌شود.';console.warn('Nemuda vehicle price:',e)}
}
function init(){
 const b=$('marketCarBrand'),m=$('marketCarModel'),y=$('marketCarYear'),r=$('marketCarRefresh');
 if(!b||b.dataset.bound)return;b.dataset.bound='1';
 b.addEventListener('change',loadModels);m.addEventListener('change',loadYears);y.addEventListener('change',loadYear);
 r.addEventListener('click',()=>{if(b.value){if(y.value)loadYear();else if(m.value)loadYears();else loadModels()}else loadBrands()});
 loadBrands();
}
if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',init);else init();
})();
