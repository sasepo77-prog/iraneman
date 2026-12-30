/* دیده‌بان هوای ایران؛ داده‌های پیش‌بینی از Open-Meteo دریافت می‌شوند. */
(function(){
'use strict';
const API='https://api.open-meteo.com/v1/forecast';
const CACHE_KEY='iraneman_weather_watch_v1';
const FRESH_MS=20*60*1000, MAX_STALE_MS=12*60*60*1000;
const ISO={'east-azarbaijan':'01','west-azarbaijan':'02','ardabil':'03','isfahan':'04','ilam':'05','bushehr':'06','tehran':'07','chaharmahal':'08','khuzestan':'10','zanjan':'11','semnan':'12','sistan-baluchestan':'13','fars':'14','kerman':'15','kurdistan':'16','kermanshah':'17','kohgiluyeh':'18','gilan':'19','lorestan':'20','mazandaran':'21','markazi':'22','hormozgan':'23','hamadan':'24','yazd':'25','qom':'26','golestan':'27','qazvin':'28','south-khorasan':'29','razavi-khorasan':'30','north-khorasan':'31','alborz':'32'};
const $=id=>document.getElementById(id);
let ready=false,loading=false,provinces=[],cities=[],byProvince={},mapById={},cache=readCache(),selected=null;
function readCache(){try{return JSON.parse(localStorage.getItem(CACHE_KEY)||'{}')}catch(_){return {}}}
function saveCache(){try{localStorage.setItem(CACHE_KEY,JSON.stringify(cache))}catch(_){}}
function weatherKind(code){
 if(code===0||code===1)return 'clear';
 if(code===2||code===3)return 'cloudy';
 if(code===45||code===48)return 'fog';
 if([51,53,55,56,57,61,63,65,66,67,80,81,82].includes(code))return 'rain';
 if([71,73,75,77,85,86].includes(code))return 'snow';
 if([95,96,99].includes(code))return 'storm';
 return 'unknown';
}
function weatherText(code){
 const map={0:'صاف',1:'عمدتاً صاف',2:'کمی ابری',3:'ابری',45:'مه‌آلود',48:'مه یخ‌زده',51:'نم‌نم باران',53:'نم‌نم باران',55:'نم‌نم باران شدید',56:'نم‌نم باران یخ‌زده',57:'باران یخ‌زده',61:'باران خفیف',63:'باران',65:'باران شدید',66:'باران یخ‌زده',67:'باران یخ‌زده شدید',71:'برف خفیف',73:'برف',75:'برف شدید',77:'دانه‌های برف',80:'رگبار خفیف',81:'رگبار',82:'رگبار شدید',85:'رگبار برف',86:'رگبار برف شدید',95:'رعدوبرق',96:'رعدوبرق و تگرگ',99:'رعدوبرق و تگرگ شدید'};
 return map[code]||'وضعیت نامشخص';
}
function weatherIcon(code){
 const k=weatherKind(code);
 return ({clear:'☀️',cloudy:'⛅',fog:'🌫️',rain:'🌧️',snow:'❄️',storm:'⛈️',unknown:'🌡️'})[k];
}
function fa(n){return Number(n).toLocaleString('fa-IR',{maximumFractionDigits:0})}
function temp(n){return Number.isFinite(Number(n))?fa(Math.round(Number(n)))+'°':'—'}
function wind(n){return Number.isFinite(Number(n))?fa(Math.round(Number(n)))+' کیلومتر/ساعت':'—'}
function timeText(value){if(!value)return 'زمان نامشخص';const m=String(value).match(/T(\d{2}:\d{2})/);return m?m[1]:String(value)}
function cityData(c){const x=cache[c.id];return x&&x.data&&Date.now()-x.savedAt<=MAX_STALE_MS?x.data:null}
function fresh(c){const x=cache[c.id];return !!(x&&x.data&&Date.now()-x.savedAt<FRESH_MS)}
async function fetchBatch(list){
 if(!list.length)return;
 const url=API+'?latitude='+list.map(c=>c.latitude).join(',')+'&longitude='+list.map(c=>c.longitude).join(',')+'&current=temperature_2m,relative_humidity_2m,apparent_temperature,precipitation,weather_code,wind_speed_10m,wind_direction_10m&daily=temperature_2m_max,temperature_2m_min,precipitation_probability_max&timezone=Asia%2FTehran&forecast_days=1';
 const response=await fetch(url,{headers:{Accept:'application/json'}});
 if(!response.ok)throw new Error('weather-http-'+response.status);
 const result=await response.json(),rows=Array.isArray(result)?result:[result];
 rows.forEach((row,index)=>{
  const city=list[index];if(!city||!row||!row.current)return;
  cache[city.id]={savedAt:Date.now(),data:{current:row.current,daily:row.daily||{},timezone:row.timezone||'Asia/Tehran'}};
 });
}
async function ensureWeather(list,force){
 const missing=list.filter(c=>force||!fresh(c));
 for(let i=0;i<missing.length;i+=20)await fetchBatch(missing.slice(i,i+20));
 if(missing.length)saveCache();
}
function mapStatus(){
 Object.entries(byProvince).forEach(([id,list])=>{
  const capital=list.find(c=>c.capital)||list[0],data=capital&&cityData(capital),el=mapById[id];
  if(!el)return;
  el.classList.remove('weather-clear','weather-cloudy','weather-fog','weather-rain','weather-snow','weather-storm','weather-unknown');
  if(data)el.classList.add('weather-'+weatherKind(Number(data.current.weather_code)));
  else el.classList.add('weather-unknown');
  el.setAttribute('aria-label','استان '+(provinces.find(p=>p.id===id)?.name||'')+(data?'؛ '+weatherText(Number(data.current.weather_code)):'؛ داده در دسترس نیست'));
 });
}
function cityCard(c){
 const d=cityData(c),p=d&&d.current,day=d&&d.daily;
 if(!p)return '<article class="weather-city-card is-unavailable"><div class="weather-city-main"><strong>'+c.name+'</strong><span>داده هواشناسی فعلاً در دسترس نیست</span></div><b class="weather-city-temp">—</b></article>';
 const code=Number(p.weather_code),kind=weatherKind(code),max=day&&day.temperature_2m_max&&day.temperature_2m_max[0],min=day&&day.temperature_2m_min&&day.temperature_2m_min[0],rain=day&&day.precipitation_probability_max&&day.precipitation_probability_max[0];
 const old=Date.now()-cache[c.id].savedAt>=FRESH_MS;
 return '<article class="weather-city-card weather-'+kind+'"><div class="weather-city-main"><strong>'+c.name+(c.capital?' <small>مرکز استان</small>':'')+'</strong><span>'+weatherIcon(code)+' '+weatherText(code)+'</span><small>داده '+(old?'ذخیره‌شده':'تازه')+' · '+timeText(p.time)+'</small></div><div class="weather-city-reading"><b class="weather-city-temp">'+temp(p.temperature_2m)+'</b><small>احساسی '+temp(p.apparent_temperature)+'</small></div><div class="weather-city-meta"><span>بیشینه <b>'+temp(max)+'</b></span><span>کمینه <b>'+temp(min)+'</b></span><span>احتمال بارش <b>'+(rain==null?'—':fa(rain)+'٪')+'</b></span><span>باد <b>'+wind(p.wind_speed_10m)+'</b></span></div></article>';
}
function renderCities(){
 const p=provinces.find(x=>x.id===selected),list=byProvince[selected]||[];
 $('weatherProvinceTitle').textContent=p?'شهرهای مهم استان '+p.name:'برای مشاهده شهرها، یک استان را انتخاب کنید';
 $('weatherCityCount').textContent=p?fa(list.length)+' شهر منتخب':'';
 $('weatherCityList').innerHTML=p?list.map(cityCard).join(''):'<div class="weather-empty">استان موردنظر را روی نقشه لمس کنید.</div>';
}
function selectProvince(id){
 if(!byProvince[id])return;
 selected=id;
 Object.entries(mapById).forEach(([pid,el])=>el.classList.toggle('weather-selected',pid===id));
 const p=provinces.find(x=>x.id===id),list=byProvince[id]||[];
 $('weatherProvinceTitle').textContent='شهرهای مهم استان '+p.name;
 $('weatherCityCount').textContent=fa(list.length)+' شهر منتخب · دریافت داده‌ها…';
 $('weatherCityList').innerHTML='<div class="weather-empty">در حال دریافت آخرین داده‌های هواشناسی شهرها…</div>';
 ensureWeather(list,false).then(()=>{if(selected===id){renderCities();mapStatus()}}).catch(()=>{
  if(selected===id){renderCities();$('weatherDataStatus').textContent='دریافت زنده ناموفق بود؛ در صورت وجود، آخرین داده ذخیره‌شده نمایش داده شده است.';mapStatus()}
 });
}
function buildMap(svgText){
 const doc=new DOMParser().parseFromString(svgText,'image/svg+xml'),svg=doc.documentElement;
 if(svg.nodeName!=='svg'||doc.querySelector('parsererror'))throw new Error('invalid-weather-svg');
 svg.querySelectorAll('script,foreignObject').forEach(n=>n.remove());
 svg.querySelectorAll('*').forEach(el=>[...el.attributes].forEach(a=>{if(/^on/i.test(a.name))el.removeAttribute(a.name)}));
 if(!svg.getAttribute('viewBox')){const w=svg.getAttribute('width'),h=svg.getAttribute('height');if(w&&h)svg.setAttribute('viewBox','0 0 '+parseFloat(w)+' '+parseFloat(h))}
 svg.removeAttribute('width');svg.removeAttribute('height');svg.setAttribute('class','iran-svg weather-iran-svg');
 const box=$('weatherMapBox');box.innerHTML='';box.appendChild(document.importNode(svg,true));mapById={};
 const root=box.querySelector('svg');
 root.querySelectorAll('[id]').forEach(el=>{
  const id=Object.keys(ISO).find(pid=>el.id==='IR-'+ISO[pid]);
  if(id&&!mapById[id]){mapById[id]=el;el.classList.add('prov-hit');el.dataset.pid=id;el.setAttribute('role','button');el.setAttribute('tabindex','0');el.addEventListener('click',()=>selectProvince(id));el.addEventListener('keydown',e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();selectProvince(id)}})}
 });
}
async function load(){
 if(loading)return;if(ready){if(!Object.keys(cache).length)refresh();return}
 loading=true;
 $('weatherDataStatus').textContent='در حال آماده‌سازی نقشه و دریافت وضعیت مراکز استان‌ها…';
 try{
  const [pv,ct,sv]=await Promise.all([
   fetch('data/provinces.json').then(r=>{if(!r.ok)throw new Error('provinces');return r.json()}),
   fetch('data/weather-cities.json').then(r=>{if(!r.ok)throw new Error('cities');return r.json()}),
   fetch('assets/iran-provinces.svg').then(r=>{if(!r.ok)throw new Error('svg');return r.text()})
  ]);
  provinces=pv;cities=ct;byProvince={};
  cities.forEach(c=>(byProvince[c.provinceId]||(byProvince[c.provinceId]=[])).push(c));
  Object.values(byProvince).forEach(list=>list.sort((a,b)=>Number(b.capital)-Number(a.capital)||a.name.localeCompare(b.name,'fa')));
  buildMap(sv);ready=true;
  $('weatherDataStatus').textContent='در حال دریافت تازه‌ترین برآورد مدل برای مراکز استان‌ها…';
  const capitals=cities.filter(c=>c.capital);
  try{await ensureWeather(capitals,false);$('weatherDataStatus').textContent='رنگ استان‌ها بر اساس وضعیت مرکز استان است؛ برای دیدن شهرها، استان را لمس کنید.'}
  catch(_){$('weatherDataStatus').textContent='اتصال به سرویس هواشناسی برقرار نشد؛ آخرین داده ذخیره‌شده در صورت وجود نمایش داده می‌شود.'}
  mapStatus();renderCities();
 }catch(e){$('weatherDataStatus').textContent='بارگذاری دیده‌بان هوا ناموفق بود. اتصال اینترنت را بررسی و دوباره تلاش کنید.';$('weatherMapBox').innerHTML='<div class="weather-empty">نقشه یا فهرست شهرها بارگذاری نشد.</div>'}
 finally{loading=false}
}
async function refresh(){
 if(!ready){return load()}
 const targets=cities.filter(c=>c.capital||(selected&&c.provinceId===selected));
 targets.forEach(c=>delete cache[c.id]);saveCache();
 $('weatherDataStatus').textContent='در حال به‌روزرسانی داده‌های هواشناسی…';
 try{await ensureWeather(targets,false);mapStatus();renderCities();$('weatherDataStatus').textContent='به‌روزرسانی انجام شد؛ زمان داده هر شهر در کارت آن مشخص است.'}
 catch(_){$('weatherDataStatus').textContent='به‌روزرسانی انجام نشد؛ آخرین داده ذخیره‌شده در صورت وجود نمایش داده می‌شود.';mapStatus();renderCities()}
}
function init(){const b=$('weatherRefresh');if(b)b.addEventListener('click',refresh)}
if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',init);else init();
window.WeatherWatch={load,refresh,selectProvince};
})();