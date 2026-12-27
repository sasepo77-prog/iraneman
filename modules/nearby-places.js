/* مکان‌های اطراف ایران‌من؛ مکان‌یابی GPS و جست‌وجوی شعاعی OpenStreetMap */
(function(){
'use strict';
const OVERPASS=['https://overpass-api.de/api/interpreter','https://overpass.kumi.systems/api/interpreter'];
const $=id=>document.getElementById(id),fmt=new Intl.NumberFormat('fa-IR',{maximumFractionDigits:1});
const RADIUS=15000,CACHE_KEY='iraneman_nearby_poi_gps_v3',CACHE_TTL=3600000;
const state={position:null,accuracy:0,category:'',busy:false,bound:false};
const categories={
 restaurant:{title:'رستوران و کافه',icon:'🍽️',tag:'["amenity"~"^(restaurant|fast_food|cafe|food_court)$"]'},
 cinema:{title:'سینما',icon:'🎬',tag:'["amenity"="cinema"]'},
 museum:{title:'موزه',icon:'🏛️',tag:'["tourism"="museum"]'},
 park:{title:'پارک و فضای سبز',icon:'🌳',tag:'["leisure"~"^(park|garden|nature_reserve)$"]'},
 hospital:{title:'بیمارستان و درمانگاه',icon:'🏥',tag:'["amenity"~"^(hospital|clinic)$"]'},
 pharmacy:{title:'داروخانه',icon:'💊',tag:'[~"^(amenity|shop|healthcare)$"~"^(pharmacy|chemist)$"]'},
 bank:{title:'بانک و خودپرداز',icon:'🏦',tag:'["amenity"~"^(bank|atm)$"]'},
 parking:{title:'پارکینگ عمومی',icon:'🅿️',tag:'["amenity"="parking"]["access"!="private"]'}
};
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
function status(s){$('nearbyStatus').textContent=s;}
function locationStatus(s){$('nearbyLocationStatus').textContent=s;}
function results(s){$('nearbyResults').innerHTML=s;}
function renderCats(){$('nearbyCategories').innerHTML=Object.entries(categories).map(([k,c])=>'<button class="nearby-category '+(state.category===k?'active':'')+'" type="button" data-nearby-category="'+k+'" aria-pressed="'+(state.category===k?'true':'false')+'"><span>'+c.icon+'</span><strong>'+c.title+'</strong></button>').join('');}
function requestLocation(){
 if(state.busy)return;
 if(!navigator.geolocation){locationStatus('این مرورگر از دریافت موقعیت مکانی پشتیبانی نمی‌کند.');return;}
 state.busy=true;$('nearbyLocate').disabled=true;$('nearbyRefresh').disabled=true;
 locationStatus('در حال دریافت موقعیت GPS؛ لطفاً درخواست دسترسی را تأیید کنید…');
 navigator.geolocation.getCurrentPosition(pos=>{
  state.position={lat:pos.coords.latitude,lon:pos.coords.longitude};state.accuracy=Number(pos.coords.accuracy)||0;state.category='';
  $('nearbyCategoryArea').classList.remove('hidden');$('nearbyRefresh').disabled=false;renderCats();
  locationStatus('موقعیت شما با موفقیت دریافت شد.'+(state.accuracy?' · دقت تقریبی '+fmt.format(state.accuracy)+' متر':'')+' · مختصات فقط برای جست‌وجو استفاده می‌شود.');
  $('nearbyCrumb').textContent='موقعیت فعلی شما ← شعاع ۱۵ کیلومتر';results('<div class="nearby-empty">موقعیت دریافت شد. اکنون یکی از دسته‌های مکان را انتخاب کنید.</div>');
  status('آماده جست‌وجو در شعاع ۱۵ کیلومتر');state.busy=false;$('nearbyLocate').disabled=false;
 },err=>{
  state.busy=false;$('nearbyLocate').disabled=false;
  const messages={1:'اجازه دسترسی به موقعیت مکانی داده نشد. مجوز Location را برای مرورگر ایتا یا مرورگر گوشی فعال کنید.',2:'موقعیت فعلی قابل تشخیص نیست. GPS و خدمات مکان‌یابی گوشی را روشن کنید و دوباره تلاش کنید.',3:'دریافت موقعیت بیش از حد طول کشید. دوباره تلاش کنید.'};
  locationStatus(messages[err.code]||'دریافت موقعیت ناموفق بود. تنظیمات GPS و مجوز مکان‌یابی را بررسی کنید.');status('موقعیت مکانی دریافت نشد');
 },{enableHighAccuracy:true,timeout:25000,maximumAge:60000});
}
function distance(a,b){const rad=x=>x*Math.PI/180,R=6371000,dl=rad(b.lat-a.lat),dn=rad(b.lon-a.lon),x=Math.sin(dl/2)**2+Math.cos(rad(a.lat))*Math.cos(rad(b.lat))*Math.sin(dn/2)**2;return 2*R*Math.atan2(Math.sqrt(x),Math.sqrt(1-x));}
function distText(m){return m<1000?fmt.format(Math.round(m))+' متر':fmt.format(m/1000)+' کیلومتر';}
function posOf(e){const lat=Number(e.lat??e.center?.lat),lon=Number(e.lon??e.center?.lon);return Number.isFinite(lat)&&Number.isFinite(lon)?{lat,lon}:null;}
function poi(e){const t=e.tags||{},p=posOf(e);if(!p)return null;const name=t['name:fa']||t.name||t['name:en']||t.official_name||t.short_name||t.alt_name||t.loc_name||Object.keys(t).filter(k=>k.startsWith('name:')).sort().map(k=>t[k]).find(Boolean)||t.brand||t.operator||categories[state.category]?.title;if(!name)return null;if(state.category==='parking'&&String(t.access||'').toLowerCase()==='private')return null;const street=t['addr:street']||t['addr:place']||'',no=t['addr:housenumber']||'',sub=t['addr:suburb']||t['addr:neighbourhood']||'';return{id:e.type+':'+e.id,name,address:[street,no,sub].filter(Boolean).join('، ')||'نشانی دقیق در نقشه ثبت نشده است',lat:p.lat,lon:p.lon,distance:distance(state.position,p),phone:t['contact:phone']||t.phone||'',hours:t.opening_hours||''};}
function maps(p,route){const point=p.lat+','+p.lon;return route?'https://www.google.com/maps/dir/?api=1&destination='+encodeURIComponent(point):'https://www.google.com/maps/search/?api=1&query='+encodeURIComponent(point);}
function card(p,n){return '<article class="nearby-result-card"><div class="nearby-result-number">'+n+'</div><div class="nearby-result-main"><h4>'+esc(p.name)+'</h4><p>'+esc(p.address)+'</p><div class="nearby-distance">فاصله مستقیم از شما: '+distText(p.distance)+'</div>'+(p.phone?'<div class="nearby-meta">☎ '+esc(p.phone)+'</div>':'')+(p.hours?'<div class="nearby-meta">◷ '+esc(p.hours)+'</div>':'')+'<div class="nearby-coords" dir="ltr">'+p.lat.toFixed(6)+', '+p.lon.toFixed(6)+'</div><div class="nearby-actions"><a class="nearby-map-link" href="'+maps(p,false)+'" target="_blank" rel="noopener noreferrer" data-internal-map="'+p.lat.toFixed(6)+','+p.lon.toFixed(6)+'" data-map-mode="point">مشاهده روی نقشه ↗</a><a class="nearby-route-link" href="'+maps(p,true)+'" target="_blank" rel="noopener noreferrer" data-internal-map="'+p.lat.toFixed(6)+','+p.lon.toFixed(6)+'" data-map-mode="route">مسیریابی از موقعیت من ←</a></div></div></article>';}
function cacheKey(){return [state.position.lat.toFixed(3),state.position.lon.toFixed(3),state.category].join(':');}
function readCache(k){try{const x=JSON.parse(localStorage.getItem(CACHE_KEY)||'{}')[k];return x&&Date.now()-x.time<CACHE_TTL?x.elements:null;}catch(_){return null;}}
function writeCache(k,e){try{const all=JSON.parse(localStorage.getItem(CACHE_KEY)||'{}');all[k]={time:Date.now(),elements:e};const keep=Object.entries(all).sort((a,b)=>b[1].time-a[1].time).slice(0,20);localStorage.setItem(CACHE_KEY,JSON.stringify(Object.fromEntries(keep)));}catch(_){}}
function query(cat,p){return '[out:json][timeout:40];(nwr(around:'+RADIUS+','+p.lat+','+p.lon+')'+categories[cat].tag+';);out center tags;';}
async function fetchOverpass(q){let last;for(const endpoint of OVERPASS){const ctl=new AbortController(),timer=setTimeout(()=>ctl.abort(),45000);try{const url=endpoint+'?'+new URLSearchParams({data:q});const response=await fetch(url,{method:'GET',headers:{Accept:'application/json'},cache:'no-store',signal:ctl.signal});if(!response.ok)throw Error('HTTP '+response.status);const data=await response.json();return Array.isArray(data.elements)?data.elements:[];}catch(e){last=e;}finally{clearTimeout(timer);}}throw Error('سرویس نقشه در حال حاضر پاسخ‌گو نیست. چند لحظه بعد دوباره تلاش کنید.'+(last?.name==='AbortError'?' زمان پاسخ‌گویی تمام شد.':''));}
function showItems(elements){const seen=new Set(),items=[];elements.forEach(e=>{const p=poi(e);if(p&&p.distance<=RADIUS&&!seen.has(p.id)){seen.add(p.id);items.push(p);}});items.sort((a,b)=>a.distance-b.distance);$('nearbyCrumb').textContent=categories[state.category].title+' ← شعاع ۱۵ کیلومتر از موقعیت شما';if(!items.length)results('<div class="nearby-empty">در داده‌های نقشه آزاد، مکان نام‌دار و قابل‌نمایشی در شعاع ۱۵ کیلومتری پیدا نشد. ممکن است اطلاعات این محدوده کامل ثبت نشده باشد.</div>');else results('<div class="nearby-results-head"><strong>'+esc(categories[state.category].title)+' در اطراف شما</strong><span>'+fmt.format(items.length)+' مکان</span></div>'+items.map((p,i)=>card(p,fmt.format(i+1))).join(''));status(fmt.format(items.length)+' نتیجه در شعاع ۱۵ کیلومتر · مرتب‌شده بر اساس فاصله · OpenStreetMap');}
async function search(){if(!state.position){locationStatus('ابتدا موقعیت مکانی خود را دریافت کنید.');return;}if(!state.category||state.busy)return;const key=cacheKey(),cached=readCache(key);if(cached){showItems(cached);status($('nearbyStatus').textContent+' · نتیجه ذخیره‌شده');return;}state.busy=true;$('nearbyRefresh').disabled=true;results('<div class="nearby-loading"><span>⌛</span> در حال جست‌وجوی مکان‌ها در شعاع ۱۵ کیلومتری…</div>');status('در حال جست‌وجو در نقشه آزاد…');try{const elements=await fetchOverpass(query(state.category,state.position));writeCache(key,elements);showItems(elements);}catch(e){results('<div class="nearby-empty nearby-error">'+esc(e.message||'دریافت مکان‌ها ناموفق بود.')+'<br>اتصال اینترنت را بررسی کنید و دوباره تلاش کنید.</div>');status('جست‌وجوی مکان‌ها ناموفق بود');}finally{state.busy=false;$('nearbyRefresh').disabled=false;}}
function refresh(){if(!state.position){requestLocation();return;}if(state.category){try{const all=JSON.parse(localStorage.getItem(CACHE_KEY)||'{}');delete all[cacheKey()];localStorage.setItem(CACHE_KEY,JSON.stringify(all));}catch(_){}search();}else requestLocation();}
function init(){if(state.bound||!$('nearbyLocate'))return;state.bound=true;$('nearbyLocate').addEventListener('click',requestLocation);$('nearbyRefresh').addEventListener('click',refresh);$('nearbyCategories').addEventListener('click',e=>{const b=e.target.closest('[data-nearby-category]');if(!b||!state.position)return;state.category=b.dataset.nearbyCategory;renderCats();search();});}
function load(){init();}
window.NearbyPlaces={load,search,refresh};
if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',init);else init();
})();