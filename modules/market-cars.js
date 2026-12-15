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
async function loadModelOptions(){modelSlug=$('marketCarModel').value;if(!modelSlug){state('ابتدا مدل خودرو را انتخاب کنید.');return;}state('در حال دریافت تمام گزینه‌های این مدل…');try{const p=await get('/car/'+encodeURIComponent(brandSlug)+'/'+encodeURIComponent(modelSlug)),list=options(p,['years','modelYears','model_years','variants','versions','trims','items','vehicles','children','results']);if(!list.length)throw Error('فهرست گزینه‌های مدل در پاسخ منبع پیدا نشد');$('marketCarStatus').textContent='در حال دریافت قیمت '+fmt.format(list.length)+' گزینه…';const results=new Array(list.length);let cursor=0;async function worker(){while(cursor<list.length){const i=cursor++;try{results[i]=await get('/car/'+encodeURIComponent(brandSlug)+'/'+encodeURIComponent(modelSlug)+'/'+encodeURIComponent(list[i].slug));}catch(e){results[i]=null;console.warn('Nemuda option unavailable',list[i].slug,e);}}}await Promise.all(Array.from({length:Math.min(4,list.length)},worker));$('marketCarResults').innerHTML=list.map((v,i)=>results[i]?card(results[i],v):'<article class="market-car-card"><h4>'+esc(v.name)+'</h4><div class="market-car-price">قیمت منتشر نشده</div><div class="market-car-meta">قیمت این گزینه از منبع دریافت نشد.</div><a class="market-car-link" href="'+esc(SITE+'/car/'+[brandSlug,modelSlug,v.slug].join('/'))+'" target="_blank" rel="noopener noreferrer">بررسی در نمودا ↗</a></article>').join('');$('marketCarStatus').textContent='نمایش '+fmt.format(list.length)+' گزینه مدل · قیمت دریافت‌شده: '+fmt.format(results.filter(Boolean).length)+' · منبع: نمودا';}catch(e){state('نمایش گزینه‌های این مدل ناموفق بود.');$('marketCarStatus').textContent='خطا در دریافت گزینه‌ها؛ '+e.message;console.warn(e);}}
async function loadSabaPrices(){
 const box=$('marketSabaPrices'),status=$('marketSabaStatus');
 if(!box||box.dataset.loading==='1')return;
 box.dataset.loading='1';
 status.textContent='در حال دریافت قیمت سال‌های ساخت از API رسمی داده‌های نمودا…';
 const years=Array.from({length:40},(_,i)=>1366+i);
 const results=new Array(years.length);
 let cursor=0,failed=0,responded=0;
 const digitMap={'۰':'0','۱':'1','۲':'2','۳':'3','۴':'4','۵':'5','۶':'6','۷':'7','۸':'8','۹':'9','٠':'0','١':'1','٢':'2','٣':'3','٤':'4','٥':'5','٦':'6','٧':'7','٨':'8','٩':'9'};
 const normalize=s=>String(s??'').replace(/[۰-۹٠-٩]/g,c=>digitMap[c]||c).replace(/[٬،,]/g,'').trim();
 const num=x=>{
  if(x&&typeof x==='object')x=x.value??x.amount??x.price??x.count??x.median;
  if(x===null||x===undefined||x==='')return NaN;
  if(typeof x==='string'){
   const raw=normalize(x),million=/میلیون|million/i.test(raw),billion=/میلیارد|billion/i.test(raw);
   const cleaned=raw.replace(/[^0-9.\-]/g,'');
   if(!cleaned)return NaN;
   const n=Number(cleaned);
   return Number.isFinite(n)?n*(billion?1e9:million?1e6:1):NaN;
  }
  const n=Number(x);return Number.isFinite(n)?n:NaN;
 };
 const nodesOf=obj=>{
  const out=[],stack=[obj],seen=new Set();
  while(stack.length){
   const cur=stack.pop();
   if(!cur||typeof cur!=='object'||seen.has(cur))continue;
   seen.add(cur);out.push(cur);
   if(out.length>500)break;
   if(Array.isArray(cur)){for(const v of cur)stack.push(v);}
   else for(const v of Object.values(cur))if(v&&typeof v==='object')stack.push(v);
  }
  return out;
 };
 const pick=(obj,keys)=>{
  const nodes=nodesOf(obj);
  for(const node of nodes){
   if(Array.isArray(node))continue;
   for(const key of keys)if(Object.prototype.hasOwnProperty.call(node,key)&&node[key]!==null&&node[key]!==undefined&&node[key]!=='')return node[key];
  }
  return undefined;
 };
 const readRecord=payload=>{
  const price=num(pick(payload,['price','medianPrice','median_price','priceToman','price_toman','valueToman']));
  const points=num(pick(payload,['dataPoints','data_points','totalCount','total_count','count']));
  const days=num(pick(payload,['windowDays','window_days']));
  const low=num(pick(payload,['low']));
  const high=num(pick(payload,['high']));
  const computed=pick(payload,['computedAt','computed_at','updatedAt','updated_at','lastUpdated','last_updated','timestamp']);
  const date=computed?new Date(computed):null;
  return {price,points,days,low,high,computed:date&&Number.isFinite(date.getTime())?date.toLocaleString('fa-IR'):''};
 };
 async function worker(){
  while(cursor<years.length){
   const i=cursor++,year=years[i];
   try{
    const payload=await get('/car/pride/saba-glxi/'+year);
    responded++;
    results[i]={year,...readRecord(payload)};
   }catch(e){failed++;results[i]={year,error:e};}
  }
 }
 try{
  await Promise.all(Array.from({length:4},worker));
  const valid=results.filter(x=>x&&!x.error&&Number.isFinite(x.price)&&x.price>0&&(!Number.isFinite(x.points)||x.points>=10));
  valid.sort((a,b)=>a.year-b.year);
  if(valid.length){
   box.innerHTML=valid.map(x=>{
    const countText=Number.isFinite(x.points)?'بر پایه '+fmt.format(x.points)+' داده':'تعداد داده مبنا اعلام نشده';
    const daysText=Number.isFinite(x.days)?' · بازه '+fmt.format(x.days)+' روز':'';
    const range=Number.isFinite(x.low)&&Number.isFinite(x.high)&&x.low>0&&x.high>=x.low
      ?'<div class="market-saba-meta">نیمه میانی قیمت‌ها: '+fmt.format(x.low)+' تا '+fmt.format(x.high)+' تومان</div>':'';
    const date=x.computed||'زمان محاسبه از API اعلام نشده';
    const href=SITE+'/car/pride/saba-glxi/'+x.year;
    return '<article class="market-saba-card"><strong>مدل ساخت '+fmt.format(x.year)+'</strong><div class="market-saba-price">'+fmt.format(x.price)+' تومان</div><div class="market-saba-meta">'+esc(countText+daysText)+'<br>'+esc(date)+'</div>'+range+'<a class="market-car-link" href="'+esc(href)+'" target="_blank" rel="noopener noreferrer">جزئیات و روش محاسبه ↗</a></article>';
   }).join('');
   status.textContent='قیمت معتبر برای '+fmt.format(valid.length)+' سال ساخت دریافت شد؛ '+fmt.format(failed)+' درخواست ناموفق. قیمت‌ها بر پایه داده‌های فروشندگان و بدنه سالم هستند. آخرین دریافت: '+new Date().toLocaleTimeString('fa-IR');
  }else{
   box.innerHTML='<div class="market-empty">در این نوبت قیمت قابل انتشار با حداقل داده معتبر دریافت نشد.</div>';
   status.textContent=responded===0
    ?'ارتباط با API نمودا برقرار نشد؛ این وضعیت به معنی نبودن قیمت نیست. صفحه منبع را بررسی کنید.'
    :'API پاسخ داد، اما فیلد قیمت معتبر در پاسخ سال‌های بررسی‌شده پیدا نشد. لطفاً صفحه مستقیم منبع را بررسی کنید.';
  }
 }catch(e){
  box.innerHTML='<div class="market-empty">دریافت قیمت پراید صبا ناموفق بود.</div>';
  status.textContent='خطای دریافت داده: '+e.message;
 }finally{delete box.dataset.loading;}
}
function init(){const b=$('marketCarBrand'),m=$('marketCarModel'),r=$('marketCarRefresh');if(!b||b.dataset.bound)return;b.dataset.bound='1';b.addEventListener('change',loadModels);m.addEventListener('change',loadModelOptions);r.addEventListener('click',()=>{loadSabaPrices();m.value?loadModelOptions():b.value?loadModels():loadBrands();});loadBrands();loadSabaPrices();}
if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',init);else init();
})();