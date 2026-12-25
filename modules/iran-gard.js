/* ایران‌گرد — مسیر جاده‌ای، جاذبه‌های نزدیک مسیر، هزینه سوخت و ذخیره سفر */
(function(){
'use strict';
const $=id=>document.getElementById(id),KEY='iraneman_irangard_trips_v1';
const fmt=new Intl.NumberFormat('fa-IR',{maximumFractionDigits:1});
let lastRoute=null,bound=false,attractionToken=0;
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
function status(t){$('igStatus').textContent=t;}
async function geocode(q){
 const u='https://nominatim.openstreetmap.org/search?'+new URLSearchParams({q,format:'jsonv2',addressdetails:'1',polygon_geojson:'1',limit:'1',countrycodes:'ir'});
 const r=await fetch(u,{headers:{Accept:'application/json'},cache:'no-store'});if(!r.ok)throw Error('سرویس یافتن نشانی پاسخ‌گو نیست.');
 const a=await r.json();if(!a.length)throw Error('مکان «'+q+'» پیدا نشد؛ نام شهر یا نشانی دقیق‌تری وارد کن.');
 return {lat:Number(a[0].lat),lon:Number(a[0].lon),label:a[0].display_name,address:a[0].address||{},boundary:a[0].geojson||null,osmType:a[0].osm_type||'',osmId:a[0].osm_id||null};
}
async function route(a,b){
 const coords=a.lon+','+a.lat+';'+b.lon+','+b.lat;
 const u='https://router.project-osrm.org/route/v1/driving/'+coords+'?overview=full&geometries=geojson&steps=false';
 const r=await fetch(u,{headers:{Accept:'application/json'},cache:'no-store'});if(!r.ok)throw Error('موتور مسیریابی فعلاً پاسخ‌گو نیست.');
 const d=await r.json();if(d.code!=='Ok'||!d.routes?.length)throw Error('برای این مبدأ و مقصد مسیر جاده‌ای پیدا نشد.');
 return d.routes[0];
}
function cost(distanceKm){
 const consumption=Number($('igConsumption').value),price=Number($('igFuelPrice').value);
 if(!Number.isFinite(consumption)||consumption<=0||!Number.isFinite(price)||price<0)throw Error('مصرف خودرو و قیمت سوخت را به‌درستی وارد کن.');
 const liters=distanceKm*consumption/100;return {liters,cost:liters*price};
}
function openExternal(url){
 try{const wa=window.Eitaa&&window.Eitaa.WebApp;if(wa&&typeof wa.openLink==='function'){wa.openLink(url);return;}}catch(e){}
 try{const w=window.open(url,'_blank','noopener');if(w)return;}catch(e){}
 window.location.href=url;
}
function mapsLink(a,b){return 'https://www.google.com/maps/dir/?api=1&origin='+encodeURIComponent(a.lat+','+a.lon)+'&destination='+encodeURIComponent(b.lat+','+b.lon)+'&travelmode=driving';}
function distance(a,b){const R=6371000,rad=x=>x*Math.PI/180,dLat=rad(b[1]-a[1]),dLon=rad(b[0]-a[0]),x=Math.sin(dLat/2)**2+Math.cos(rad(a[1]))*Math.cos(rad(b[1]))*Math.sin(dLon/2)**2;return 2*R*Math.asin(Math.sqrt(x));}
// فاصله دقیق نقطه تا قطعات خط مسیر؛ نه فقط نزدیک‌ترین رأس هندسه.
function pointSegmentDistance(point,a,b){
 const lat0=point[1]*Math.PI/180,scaleX=Math.cos(lat0)*111320,scaleY=110540;
 const px=(point[0]-a[0])*scaleX,py=(point[1]-a[1])*scaleY;
 const bx=(b[0]-a[0])*scaleX,by=(b[1]-a[1])*scaleY;
 const den=bx*bx+by*by,t=den?Math.max(0,Math.min(1,(px*bx+py*by)/den)):0;
 return Math.hypot(px-t*bx,py-t*by);
}
function nearestRouteDistance(point,coords){
 let best=Infinity;
 for(let i=1;i<coords.length;i++)best=Math.min(best,pointSegmentDistance(point,coords[i-1],coords[i]));
 return best;
}
// موقعیت طولی جاذبه روی مسیر (chainage)، بر حسب متر از مبدأ مسیر.
function routeProgress(point,coords){
 let best=Infinity,progress=0,walked=0;
 for(let i=1;i<coords.length;i++){
  const a=coords[i-1],b=coords[i],lat0=point[1]*Math.PI/180;
  const sx=Math.cos(lat0)*111320,sy=110540;
  const px=(point[0]-a[0])*sx,py=(point[1]-a[1])*sy;
  const bx=(b[0]-a[0])*sx,by=(b[1]-a[1])*sy;
  const len=Math.hypot(bx,by),den=bx*bx+by*by;
  const t=den?Math.max(0,Math.min(1,(px*bx+py*by)/den)):0;
  const d=Math.hypot(px-t*bx,py-t*by);
  if(d<best){best=d;progress=walked+t*len;}
  walked+=len;
 }
 return {distance:best,progress};
}
// نمونه‌برداری بر مبنای طول واقعی مسیر، نه تعداد نامنظم رأس‌های GeoJSON.
function sampleRoute(coords,spacing=4500){
 if(!Array.isArray(coords)||coords.length<2)return [];
 const out=[coords[0]];let carried=0,prev=coords[0];
 for(let i=1;i<coords.length;i++){
  const cur=coords[i],seg=distance(prev,cur);
  if(!Number.isFinite(seg)||seg<=0){prev=cur;continue;}
  let offset=spacing-carried;
  while(offset<=seg){
   const t=offset/seg;
   out.push([prev[0]+(cur[0]-prev[0])*t,prev[1]+(cur[1]-prev[1])*t]);
   offset+=spacing;
  }
  carried=(carried+seg)%spacing;prev=cur;
 }
 const last=coords[coords.length-1],tail=out[out.length-1];
 if(distance(tail,last)>500)out.push(last);
 return out;
}
function pointInRing(point,ring){
 let inside=false;
 for(let i=0,j=ring.length-1;i<ring.length;j=i++){
  const xi=ring[i][0],yi=ring[i][1],xj=ring[j][0],yj=ring[j][1];
  const hit=((yi>point[1])!==(yj>point[1]))&&(point[0]<(xj-xi)*(point[1]-yi)/(yj-yi+1e-15)+xi);
  if(hit)inside=!inside;
 }
 return inside;
}
function insideBoundary(point,geometry){
 if(!geometry)return false;
 const testPoly=poly=>Array.isArray(poly)&&poly.length>0&&pointInRing(point,poly[0])&&!poly.slice(1).some(r=>pointInRing(point,r));
 if(geometry.type==='Polygon')return testPoly(geometry.coordinates);
 if(geometry.type==='MultiPolygon')return geometry.coordinates.some(testPoly);
 return false;
}
function originCityLabel(origin){
 const a=origin?.address||{};
 return a.city||a.town||a.municipality||a.village||a.county||'شهر مبدأ';
}
const OVERPASS=['https://overpass-api.de/api/interpreter','https://overpass.kumi.systems/api/interpreter'];
async function fetchAttractions(coords,token,origin,destination){
 // جست‌وجو در کریدور ۵۰ کیلومتری؛ نمونه‌ها بر مبنای طول واقعی مسیر هر ۲۰ کیلومتر.
 // برای جلوگیری از نمایش عوارض عادی OSM، فقط مکان‌های دارای پیوند دانشنامه‌ای معتبر پذیرفته می‌شوند.
 const SEARCH_RADIUS=50000,points=sampleRoute(coords,20000);
 const clauses=points.map(p=>{
  const around='nwr(around:'+SEARCH_RADIUS+','+p[1]+','+p[0]+')';
  return around+'[historic];'+
   around+'[tourism~"^(attraction|museum|viewpoint|artwork|theme_park|zoo)$"];'+
   around+'[natural~"^(waterfall|cave_entrance|peak|volcano|hot_spring|spring|beach|canyon|cliff|rock|glacier|geyser)$"];'+
   around+'[leisure~"^(nature_reserve|park)$"];'+
   around+'[boundary=protected_area];';
 }).join('');
 const q='[out:json][timeout:90];('+clauses+');out center tags;';
 let data=null,lastError=null;
 for(const endpoint of OVERPASS){try{const r=await fetch(endpoint,{method:'POST',headers:{'Content-Type':'application/x-www-form-urlencoded;charset=UTF-8'},body:'data='+encodeURIComponent(q)});if(!r.ok)throw Error('HTTP '+r.status);data=await r.json();break;}catch(e){lastError=e;}}
 if(!data)throw lastError||Error('سرویس مکان‌یابی پاسخ‌گو نیست.');
 if(token!==attractionToken)return [];
 const seen=new Set(),items=[],boundary=origin?.boundary,destinationBoundary=destination?.boundary;
 const fallbackOriginRadius=boundary?0:5000;
 const allowedHistoric=new Set(['castle','archaeological_site','monument','memorial','fort','ruins','manor','city_gate','battlefield','palace','aqueduct','bridge','wayside_shrine']);
 const allowedNatural=new Set(['waterfall','cave_entrance','peak','volcano','hot_spring','spring','beach','canyon','cliff','rock','glacier','geyser']);
 for(const el of data.elements||[]){
  const t=el.tags||{},name=t['name:fa']||t.name||t['name:en']||t.official_name;
  if(!name)continue;
  // پیوند به ویکی‌پدیا یا شناسه ویکی‌داده شرط شهرت/شناخت‌پذیری است.
  // قبرستان، گورستان و عوارض عمومی حتی با تگ تاریخی حذف می‌شوند.
  const wiki=t.wikidata||t.wikipedia||t['wikipedia:fa'];
  if(!wiki)continue;
  const historicType=t.historic||'';
  const tourismType=t.tourism||'';
  const naturalType=t.natural||'';
  const leisureType=t.leisure||'';
  const isHistoric=allowedHistoric.has(historicType);
  const isTourism=['attraction','museum','viewpoint','artwork','theme_park','zoo'].includes(tourismType);
  const isNatural=allowedNatural.has(naturalType);
  const isProtected=t.boundary==='protected_area'||leisureType==='nature_reserve';
  if(!isHistoric&&!isTourism&&!isNatural&&!isProtected)continue;
  if(/cemetery|grave_yard|burial_ground|قبرستان|گورستان/i.test([historicType,t.landuse,t.amenity,tourismType,name].join(' ')))continue;
  const lat=Number(el.lat??el.center?.lat),lon=Number(el.lon??el.center?.lon);
  if(!Number.isFinite(lat)||!Number.isFinite(lon))continue;
  const point=[lon,lat],routePos=routeProgress(point,coords),d=routePos.distance;
  if(d>SEARCH_RADIUS)continue;
  if(boundary&&insideBoundary(point,boundary))continue;
  if(!boundary&&origin&&distance(point,[origin.lon,origin.lat])<fallbackOriginRadius)continue;
  const key=(t.wikidata||wiki||name.trim().toLowerCase())+'|'+lat.toFixed(4)+'|'+lon.toFixed(4);
  if(seen.has(key))continue;seen.add(key);
  let kind=isNatural?'جاذبه طبیعی مشهور':isHistoric?'اثر تاریخی شناخته‌شده':tourismType==='museum'?'موزه شناخته‌شده':tourismType==='viewpoint'?'چشم‌انداز گردشگری':tourismType==='zoo'?'باغ‌وحش':'جاذبه گردشگری شناخته‌شده';
  const inDestinationCity=destinationBoundary?insideBoundary(point,destinationBoundary):(destination&&distance(point,[destination.lon,destination.lat])<=5000);
  items.push({name,lat,lon,distance:d,routeProgress:routePos.progress,inDestinationCity,kind,description:t['description:fa']||t.description||'',wikidata:t.wikidata||'',wikipedia:t.wikipedia||t['wikipedia:fa']||'',osm:'https://www.openstreetmap.org/'+el.type+'/'+el.id});
 }
 // نزدیک‌ترین جاذبه‌های معتبر به خط مسیر؛ از عوارض فاقد پشتوانه دانشنامه‌ای صرف‌نظر می‌شود.
 return items.sort((a,b)=>Number(a.inDestinationCity)-Number(b.inDestinationCity)||a.routeProgress-b.routeProgress).slice(0,18);
}
async function commonsImage(name){
 try{
  const u='https://commons.wikimedia.org/w/api.php?'+new URLSearchParams({action:'query',generator:'search',gsrsearch:name+' Iran',gsrnamespace:'6',gsrlimit:'4',prop:'imageinfo',iiprop:'url',iiurlwidth:'640',format:'json',origin:'*'});
  const r=await fetch(u);if(!r.ok)return '';const d=await r.json(),pages=Object.values(d.query?.pages||{});
  const p=pages.find(x=>x.imageinfo?.[0]?.thumburl)||pages[0];return p?.imageinfo?.[0]?.thumburl||p?.imageinfo?.[0]?.url||'';
 }catch(_){return '';}
}
async function enrichImages(items,token){
 let index=0;const workers=Array.from({length:3},async()=>{while(index<items.length){const i=index++;items[i].image=await commonsImage(items[i].name);if(token!==attractionToken)return;}});
 await Promise.all(workers);
}
function attractionCards(items,token){
 window.__igAttractionItems=items;
 const box=$('igAttractions');if(!items.length){box.innerHTML='<div class="irangard-empty">در محدوده نزدیک این مسیر، جاذبه ثبت‌شده‌ای پیدا نشد. می‌توانی مسیر دیگری را امتحان کنی.</div>';return;}
 box.innerHTML=items.map((x,i)=>'<article class="ig-attraction-card"><div class="ig-attraction-image">'+(x.image?'<img loading="lazy" src="'+esc(x.image)+'" alt="'+esc(x.name)+'">':'<span>🏛️</span>')+'</div><div class="ig-attraction-body"><span class="ig-attraction-kind">'+esc(x.kind)+'</span><h4>'+esc(x.name)+'</h4><p>'+fmt.format(x.distance/1000)+' کیلومتر فاصله مستقیم از مسیر'+(x.inDestinationCity?' · شهر مقصد':'')+'</p><div class="ig-attraction-actions"><button type="button" data-ig-route="'+i+'">مسیریابی تا اینجا ↗</button><a href="'+esc(x.osm)+'" target="_blank" rel="noopener noreferrer">اطلاعات مکان</a></div></div></article>').join('');
 box.dataset.token=String(token);
}
async function loadAttractions(data){
 const token=++attractionToken,box=$('igAttractions'),coords=data.geometry?.coordinates||[];
 box.innerHTML='<div class="irangard-empty">در حال جست‌وجوی آثار تاریخی و جاذبه‌های گردشگری نزدیک مسیر…</div>';
 if(coords.length<2){box.innerHTML='<div class="irangard-empty">هندسه مسیر برای جست‌وجوی جاذبه‌ها در دسترس نیست.</div>';return;}
 try{
  const items=await fetchAttractions(coords,token,data.origin,data.destination);if(token!==attractionToken)return;
  if(!items.length){attractionCards([],token);return;}
  attractionCards(items,token);
  box.insertAdjacentHTML('afterbegin','<p class="ig-attraction-count">'+fmt.format(items.length)+' مکان نزدیک مسیر پیدا شد؛ فاصله از قطعات واقعی مسیر حداکثر ۵۰ کیلومتر است و جاذبه‌های شهر مبدأ نمایش داده نمی‌شوند.</p>');
  await enrichImages(items,token);if(token!==attractionToken)return;attractionCards(items,token);
 }catch(e){if(token===attractionToken)box.innerHTML='<div class="irangard-empty">دریافت جاذبه‌های مسیر موقتاً ناموفق بود. مسیر اصلی محاسبه شده است؛ کمی بعد دوباره تلاش کن.</div>';}
}
function routeToAttraction(item){
 const destination=item.lat+','+item.lon,url='https://www.google.com/maps/dir/?api=1&destination='+encodeURIComponent(destination)+'&travelmode=driving';
 const btn=$('igAttractions').querySelector('[data-ig-route="'+Array.from($('igAttractions').querySelectorAll('[data-ig-route]')).findIndex(b=>b.dataset.igRoute===String(item.index))+'"]');
 if(!navigator.geolocation){openExternal(url);return;}
 status('برای مسیریابی تا جاذبه، موقعیت فعلی دریافت می‌شود…');
 navigator.geolocation.getCurrentPosition(p=>openExternal('https://www.google.com/maps/dir/?api=1&origin='+encodeURIComponent(p.coords.latitude+','+p.coords.longitude)+'&destination='+encodeURIComponent(destination)+'&travelmode=driving'),()=>openExternal(url),{enableHighAccuracy:true,timeout:12000,maximumAge:60000});
}
function renderRoute(data){
 const c=cost(data.distance/1000),km=data.distance/1000,min=data.duration/60;
 $('igRouteResult').innerHTML='<div class="irangard-route-head"><span>مسیر پیشنهادی جاده‌ای</span><b>✓ محاسبه شد</b></div><div class="irangard-metrics"><div><strong>'+fmt.format(km)+'</strong><small>کیلومتر</small></div><div><strong>'+fmt.format(min<60?min:min/60)+'</strong><small>'+(min<60?'دقیقه':'ساعت تقریبی')+'</small></div><div><strong>'+fmt.format(c.liters)+'</strong><small>لیتر سوخت یک‌طرفه</small></div></div><div class="irangard-cost"><span>هزینه تخمینی سوخت یک‌طرفه</span><strong>'+fmt.format(Math.round(c.cost))+' تومان</strong><small>رفت‌وبرگشت: حدود '+fmt.format(Math.round(c.cost*2))+' تومان</small></div><div class="irangard-actions"><button type="button" id="igOpenRoute">بازکردن مسیر در نقشه ↗</button><button type="button" id="igSaveTrip">ذخیره این سفر</button></div><small class="irangard-route-disclaimer">زمان، تخمینی و بدون داده زنده ترافیک است. هزینه سوخت با مقادیر تنظیم‌شده محاسبه شده است.</small><section class="ig-attractions"><div class="ig-attractions-heading"><div><span>کشف در امتداد مسیر</span><h3>جاذبه‌های نزدیک راه</h3><p>فقط مکان‌های تاریخی و گردشگری در حریم ۵۰ کیلومتری هندسه واقعی مسیر نمایش داده می‌شوند؛ جاذبه‌های داخل شهر مبدأ حذف شده‌اند.</p></div><span class="ig-attraction-icon">🏛️</span></div><div id="igAttractions" class="ig-attractions-grid"><div class="irangard-empty">در حال آماده‌سازی جست‌وجوی جاذبه‌ها…</div></div></section>';
 $('igRouteResult').classList.remove('hidden');
 $('igSaveTrip').addEventListener('click',saveTrip);
 $('igOpenRoute').addEventListener('click',()=>openExternal(mapsLink(data.origin,data.destination)));
 loadAttractions(data);
}
async function calculate(){
 const origin=$('igOrigin').value.trim(),destination=$('igDestination').value.trim();
 if(!origin||!destination){status('لطفاً مبدأ و مقصد را وارد کن.');return;}
 const btn=$('igCalculate');btn.disabled=true;$('igRouteResult').classList.add('hidden');
 try{
  status('در حال یافتن مختصات مبدأ و مقصد…');
  const [a,b]=await Promise.all([geocode(origin),geocode(destination)]);
  status('مختصات پیدا شد؛ در حال محاسبه مسیر جاده‌ای…');
  const r=await route(a,b);lastRoute={origin:{...a,name:origin},destination:{...b,name:destination},distance:r.distance,duration:r.duration,geometry:r.geometry,createdAt:Date.now()};
  renderRoute(lastRoute);status('مسیر محاسبه شد؛ اکنون جاذبه‌های نزدیک مسیر در حال استخراج‌اند.');
 }catch(e){status(e.message||'محاسبه مسیر ناموفق بود.');}finally{btn.disabled=false;}
}
function readTrips(){try{const x=JSON.parse(localStorage.getItem(KEY)||'[]');return Array.isArray(x)?x:[];}catch(_){return [];}}
function saveTrip(){if(!lastRoute)return;const trips=readTrips().filter(x=>!(x.origin.name===lastRoute.origin.name&&x.destination.name===lastRoute.destination.name));trips.unshift({...lastRoute,geometry:undefined});localStorage.setItem(KEY,JSON.stringify(trips.slice(0,20)));renderSaved();status('سفر روی همین دستگاه ذخیره شد.');}
function removeTrip(index){const trips=readTrips();trips.splice(index,1);localStorage.setItem(KEY,JSON.stringify(trips));renderSaved();}
function renderSaved(){const trips=readTrips(),box=$('igSavedTrips');if(!trips.length){box.innerHTML='<div class="irangard-empty">هنوز سفری ذخیره نکرده‌ای.</div>';return;}box.innerHTML=trips.map((t,i)=>'<article class="irangard-saved"><div><strong>'+esc(t.origin.name)+' ← '+esc(t.destination.name)+'</strong><small>'+fmt.format(t.distance/1000)+' کیلومتر · '+new Date(t.createdAt).toLocaleDateString('fa-IR')+'</small></div><button type="button" data-ig-remove="'+i+'">حذف</button></article>').join('');}
function locateOrigin(){if(!navigator.geolocation){status('مرورگر از GPS پشتیبانی نمی‌کند.');return;}status('در حال دریافت موقعیت فعلی…');navigator.geolocation.getCurrentPosition(async p=>{try{const u='https://nominatim.openstreetmap.org/reverse?'+new URLSearchParams({lat:p.coords.latitude,lon:p.coords.longitude,format:'jsonv2'});const r=await fetch(u,{headers:{Accept:'application/json'}});if(!r.ok)throw Error();const d=await r.json();$('igOrigin').value=d.name||d.address?.city||d.address?.town||d.display_name||p.coords.latitude.toFixed(5)+','+p.coords.longitude.toFixed(5);status('موقعیت فعلی به‌عنوان مبدأ ثبت شد.');}catch(_){$('igOrigin').value=p.coords.latitude.toFixed(5)+','+p.coords.longitude.toFixed(5);status('مختصات GPS به‌عنوان مبدأ ثبت شد.');}},e=>status(e.code===1?'مجوز مکان‌یابی داده نشد.':e.code===3?'دریافت موقعیت زمان‌بر شد.':'موقعیت فعلی قابل تشخیص نیست.'),{enableHighAccuracy:true,timeout:20000,maximumAge:60000});}
function handleAttractionClick(e){
 const b=e.target.closest('[data-ig-route]');if(!b)return;
 const itemIndex=Number(b.dataset.igRoute),cards=Array.from($('igAttractions').querySelectorAll('[data-ig-route]'));
 const card=cards[itemIndex];if(!card)return;
 const article=card.closest('.ig-attraction-card'),latlon=article?.dataset?.coords;
 const item=window.__igAttractionItems?.[itemIndex];if(item)routeToAttraction(item);
}
function load(){if(!bound){bound=true;$('igCalculate').addEventListener('click',calculate);$('igLocateOrigin').addEventListener('click',locateOrigin);$('igSavedTrips').addEventListener('click',e=>{const b=e.target.closest('[data-ig-remove]');if(b)removeTrip(Number(b.dataset.igRemove));});$('igRouteResult').addEventListener('click',e=>{const b=e.target.closest('[data-ig-route]');if(b){const item=window.__igAttractionItems?.[Number(b.dataset.igRoute)];if(item)routeToAttraction(item);}});}renderSaved();}
window.IranGard={load,calculate};
})();
