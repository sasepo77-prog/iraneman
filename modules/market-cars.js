/* بازار خودرو؛ نمایش همه گزینه‌های مدل انتخاب‌شده بدون فیلتر سال ساخت */
(function(){
'use strict';
const API='https://api.nemuda.com/api/market/vehicles',SITE='https://nemuda.com',$=id=>document.getElementById(id);
const fmt=new Intl.NumberFormat('fa-IR',{maximumFractionDigits:0}),money=n=>Number.isFinite(Number(n))&&Number(n)>0?fmt.format(Number(n))+' تومان':'قیمت منتشر نشده';
let busy=false,brandSlug='',modelSlug='';
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
function rootData(x){return x&&x.data!==undefined?x.data:x}
function textValue(v){if(v===null||v===undefined)return '';if(typeof v==='string'||typeof v==='number')return String(v);if(typeof v==='object'){for(const k of ['name','title','label','displayName','display_name','value','year','jalali','fa','en','slug'])if(typeof v[k]==='string'||typeof v[k]==='number')return String(v[k]);}return '';}
function slugOf(x){return textValue(x?.slug)||textValue(x?.yearSlug)||textValue(x?.modelYear)||textValue(x?.year)||textValue(x?.id)}
function nameOf(x){return textValue(x?.name)||textValue(x?.title)||textValue(x?.label)||textValue(x?.displayName)||textValue(x?.display_name)||textValue(x?.modelYear)||textValue(x?.year)||slugOf(x)}
function arraysAt(obj,keys){const d=rootData(obj);for(const k of keys){const v=d&&d[k];if(Array.isArray(v))return v;if(v&&typeof v==='object'){const a=Object.values(v).find(Array.isArray);if(a)return a;}}if(Array.isArray(d))return d;if(d&&typeof d==='object')for(const v of Object.values(d))if(Array.isArray(v)&&v.some(z=>z&&typeof z==='object'))return v;return [];}
function options(p,keys){return arraysAt(p,keys).map(x=>typeof x==='string'?{slug:x,name:x,raw:x}:{slug:slugOf(x),name:nameOf(x),raw:x}).filter(x=>x.slug&&x.name);}
async function get(path){const r=await fetch(API+path,{cache:'no-store',headers:{Accept:'application/json'}});if(!r.ok)throw new Error('HTTP '+r.status);return r.json();}
function setSelect(el,items,placeholder){el.innerHTML='<option value="">'+esc(placeholder)+'</option>'+items.map(x=>'<option value="'+esc(x.slug)+'">'+esc(x.name)+'</option>').join('');el.disabled=!items.length;}
function state(msg){$('marketCarResults').innerHTML='<div class="market-loading">'+esc(msg)+'</div>';}
function card(data,v){
 const d=rootData(data)||{},raw=v.raw||{};
 const num=x=>{if(x&&typeof x==='object')x=x.value??x.amount??x.price??x.count;if(x===null||x===undefined||x==='')return NaN;const n=Number(x);return Number.isFinite(n)?n:NaN;};
 const price=num(d.price),points=num(d.dataPoints??d.totalCount??d.count),days=num(d.windowDays);
 const low=num(d.priceRange?.low),high=num(d.priceRange?.high);
 const year=[d.modelYear,d.displayYear,raw.modelYear,raw.displayYear,raw.year,v.slug,v.name].map(textValue).find(Boolean)||'نامشخص';
 const title='مدل '+year;
 const computed=d.computedAt?new Date(d.computedAt).toLocaleString('fa-IR'):'نامشخص';
 const countText=Number.isFinite(points)?'تعداد داده‌های مبنا: '+fmt.format(points):'تعداد داده‌های مبنا اعلام نشده';
 const daysText=Number.isFinite(days)?' · بازه: '+fmt.format(days)+' روز':'';
 const priceText=Number.isFinite(price)&&price>0?fmt.format(price)+' تومان':(Number.isFinite(points)&&points<10?'داده کافی برای انتشار قیمت نیست':'قیمت منتشر نشده');
 const range=Number.isFinite(low)&&Number.isFinite(high)&&low>0&&high>=low?'بازه قیمت: '+fmt.format(low)+' تا '+fmt.format(high)+' تومان':'';
 const href=SITE+'/car/'+[brandSlug,modelSlug,v.slug].join('/');
 return '<article class="market-car-card"><h4>'+esc(title)+'</h4><div class="market-car-price">'+esc(priceText)+'</div><div class="market-car-meta">'+esc(countText+daysText)+'<br>تاریخ محاسبه: '+esc(computed)+'</div>'+(range?'<div class="market-car-range">'+esc(range)+'</div>':'')+(Number.isFinite(points)&&points<10?'<div class="market-car-meta">طبق مستندات نمودا، قیمت گزینه‌هایی با کمتر از ۱۰ داده منتشر نمی‌شود.</div>':'')+'<a class="market-car-link" href="'+esc(href)+'" target="_blank" rel="noopener noreferrer">جزئیات این گزینه در نمودا ↗</a></article>';
}
async function loadBrands(){if(busy)return;busy=true;state('در حال دریافت برندهای خودرو…');try{const p=await get('/car'),list=options(p,['brands','items','vehicles','children','results']);if(!list.length)throw Error('فهرست برندها قابل تشخیص نیست');setSelect($('marketCarBrand'),list,'انتخاب برند خودرو');$('marketCarStatus').textContent='فهرست برندها دریافت شد · منبع: نمودا';}catch(e){state('دریافت فهرست خودروها ناموفق بود.');$('marketCarStatus').textContent='خطا در دریافت داده؛ '+e.message;console.warn(e);}finally{busy=false;}}
async function loadModels(){brandSlug=$('marketCarBrand').value;modelSlug='';setSelect($('marketCarModel'),[],'در حال دریافت مدل‌ها…');if(!brandSlug){state('ابتدا برند خودرو را انتخاب کنید.');return;}state('در حال دریافت مدل‌های این برند…');try{const p=await get('/car/'+encodeURIComponent(brandSlug)),list=options(p,['models','items','vehicles','children','results']);if(!list.length)throw Error('فهرست مدل‌ها قابل تشخیص نیست');setSelect($('marketCarModel'),list,'انتخاب مدل خودرو');state('مدل موردنظر را انتخاب کنید.');}catch(e){setSelect($('marketCarModel'),[],'دریافت مدل ناموفق بود');state('دریافت مدل‌های خودرو ناموفق بود.');console.warn(e);}}
async function loadModelOptions(){
 modelSlug=$('marketCarModel').value;
 if(!modelSlug){state('ابتدا مدل خودرو را انتخاب کنید.');return;}
 state('در حال دریافت همه سال‌های ساخت این مدل…');
 try{
  const p=await get('/car/'+encodeURIComponent(brandSlug)+'/'+encodeURIComponent(modelSlug));
  const list=options(p,['years','modelYears','model_years','variants','versions','trims','items','vehicles','children','results']);
  if(!list.length)throw Error('فهرست سال‌های ساخت این مدل در پاسخ منبع پیدا نشد');
  const base=SITE+'/embed/car/'+brandSlug+'/'+modelSlug+'/';
  const page=SITE+'/car/'+brandSlug+'/'+modelSlug+'/';
  $('marketCarResults').innerHTML=list.map(v=>{
   const year=String(v.name||v.slug);
   const image=base+encodeURIComponent(v.slug)+'.svg';
   const href=page+encodeURIComponent(v.slug);
   return '<article class="market-car-card market-car-live-card"><h4>'+esc('مدل ساخت '+year)+'</h4><a class="market-car-live-image-link" href="'+esc(href)+'" target="_blank" rel="noopener noreferrer" aria-label="'+esc('جزئیات قیمت '+year+' در نمودا')+'"><img class="market-car-live-image" src="'+esc(image)+'" alt="'+esc('قیمت به‌روز '+year+'، همراه با تعداد داده‌ها و تاریخ به‌روزرسانی از نمودا')+'" loading="lazy" referrerpolicy="no-referrer"><span class="market-car-image-fallback" hidden>تصویر قیمت این سال از منبع بارگیری نشد.</span></a><a class="market-car-link" href="'+esc(href)+'" target="_blank" rel="noopener noreferrer">صفحه زنده قیمت و جزئیات این سال در نمودا ↗</a></article>';
  }).join('');
  $('marketCarResults').querySelectorAll('.market-car-live-image').forEach(img=>img.addEventListener('error',()=>{
   img.hidden=true;
   const fallback=img.parentElement.querySelector('.market-car-image-fallback');
   if(fallback)fallback.hidden=false;
  },{once:true}));
  $('marketCarStatus').textContent='نمایش '+fmt.format(list.length)+' سال/گزینه ساخت برای این مدل · قیمت، تعداد داده و تاریخ از کارت‌های زنده نمودا بارگیری می‌شود.';
 }catch(e){
  state('نمایش سال‌های ساخت این مدل ناموفق بود.');
  $('marketCarStatus').textContent='خطا در دریافت گزینه‌ها؛ '+e.message;
  console.warn(e);
 }
}
function init(){const b=$('marketCarBrand'),m=$('marketCarModel'),r=$('marketCarRefresh');if(!b||b.dataset.bound)return;b.dataset.bound='1';b.addEventListener('change',loadModels);m.addEventListener('change',loadModelOptions);r.addEventListener('click',()=>{m.value?loadModelOptions():b.value?loadModels():loadBrands();});loadBrands();}
if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',init);else init();
})();