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
 const wa=window.Eitaa&&window.Eitaa.WebApp;
 if(wa){
  if(window.IranemanInternal&&typeof window.IranemanInternal.openExternal==='function')window.IranemanInternal.openExternal(url,'مسیریابی و اطلاعات مکان');
  else status('بخش مسیریابی داخلی بارگذاری نشد؛ صفحه را تازه کنید.');
  return;
 }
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
async function fetchAttractions(coords,token,origin){
 const radius=35000,points=sampleRoute(coords,15000),clauses=points.map(p=>{const a='nwr(around:'+radius+','+p[1]+','+p[0]+')';return a+'[historic~"^(castle|archaeological_site|monument|memorial|fort|ruins|manor|city_gate|battlefield|palace|aqueduct|bridge|wayside_shrine)$"];'+a+'[tourism~"^(attraction|museum|viewpoint|theme_park)$"];'+a+'[natural~"^(waterfall|cave_entrance|peak|volcano|hot_spring|spring|beach|canyon|cliff|rock|glacier|geyser)$"];'+a+'[leisure~"^(nature_reserve)$"];'+a+'[boundary=protected_area];';}).join('');
 const q='[out:json][timeout:90];('+clauses+');out center tags;';let data=null,last=null;for(const endpoint of OVERPASS){try{const r=await fetch(endpoint,{method:'POST',headers:{'Content-Type':'application/x-www-form-urlencoded;charset=UTF-8'},body:'data='+encodeURIComponent(q)});if(!r.ok)throw Error('HTTP '+r.status);data=await r.json();break;}catch(x){last=x;}}
 if(!data)throw last||Error('سرویس مکان‌یابی پاسخ‌گو نیست');if(token!==attractionToken)return [];
 const seen=new Set(),items=[],boundary=origin?.boundary,ah=new Set(['castle','archaeological_site','monument','memorial','fort','ruins','manor','city_gate','battlefield','palace','aqueduct','bridge','wayside_shrine']),an=new Set(['waterfall','cave_entrance','peak','volcano','hot_spring','spring','beach','canyon','cliff','rock','glacier','geyser']);
 for(const f of data.elements||[]){const t=f.tags||{},h=t.historic||'',tour=t.tourism||'',nat=t.natural||'',leis=t.leisure||'',historic=ah.has(h),tourism=['attraction','museum','viewpoint','theme_park'].includes(tour),natural=an.has(nat),isProtected=t.boundary==='protected_area'||leis==='nature_reserve';if(!historic&&!tourism&&!natural&&!isProtected)continue;if(['cemetery','grave_yard','burial_ground'].some(v=>[h,t.landuse,t.amenity,tour].includes(v)))continue;
 const name=t['name:fa']||t.name||t['name:en']||t.official_name;if(!name)continue;
 // Only accept objects explicitly linked to a Persian Wikipedia page or a Wikidata entity.
 const wd=t.wikidata||'',wp=t.wikipedia||t['wikipedia:fa']||'';if(!wd&&!wp)continue;
 const lat=Number(f.lat??f.center?.lat),lon=Number(f.lon??f.center?.lon);if(!Number.isFinite(lat)||!Number.isFinite(lon))continue;
 const d=nearestRouteDistance([lon,lat],coords);if(d>radius||(boundary&&insideBoundary([lon,lat],boundary))||(!boundary&&origin&&distance([lon,lat],[origin.lon,origin.lat])<5000))continue;
 const key=(wd||wp)+'|'+lat.toFixed(4);if(seen.has(key))continue;seen.add(key);
 items.push({name,lat,lon,distance:d,wikidata:wd,wikipedia:wp,kind:natural?'جاذبه طبیعی':historic?'اثر تاریخی':tour==='museum'?'موزه':'جاذبه گردشگری',articleTitle:'',description:'',image:''});
 }
 return items.sort((x,y)=>x.distance-y.distance).slice(0,18);
}
async function enrichWikipedia(items,token){
 let i=0;const workers=Array.from({length:3},async()=>{while(i<items.length){const x=items[i++];try{
  let title='',entity=null;
  if(x.wikidata&&x.wikidata[0]==='Q'){
   const u='https://www.wikidata.org/w/api.php?'+new URLSearchParams({action:'wbgetentities',ids:x.wikidata,props:'sitelinks|claims',sitefilter:'fawiki',format:'json',origin:'*'}),r=await fetch(u);
   if(r.ok){const d=await r.json();entity=d.entities?.[x.wikidata]||null;title=entity?.sitelinks?.fawiki?.title||'';}
   if(entity){const types=(entity.claims?.P31||[]).map(c=>c.mainsnak?.datavalue?.value?.id).filter(Boolean);if(types.includes('Q5')||types.includes('Q13406463'))continue;}
  }
  if(!title&&x.wikipedia){let raw=x.wikipedia;if(raw.includes('/wiki/'))raw=raw.split('/wiki/').pop();if(raw.startsWith('fa:'))raw=raw.slice(3);try{title=decodeURIComponent(raw).replace(/_/g,' ');}catch(_){title=raw;}}
  // No title search fallback: it matched people and list pages to unrelated OSM objects.
  if(!title||/^فهرست(?:\\s|$)/.test(title)||/^List of\\s/i.test(title))continue;
  const u='https://fa.wikipedia.org/w/api.php?'+new URLSearchParams({action:'query',format:'json',origin:'*',redirects:'1',titles:title,prop:'extracts|pageimages|pageprops|categories',explaintext:'1',exintro:'1',exchars:'1200',piprop:'thumbnail',pithumbsize:'640',cllimit:'30'}),r=await fetch(u);
  if(r.ok){const d=await r.json(),p=Object.values(d.query?.pages||{})[0];if(p&&p.missing===undefined){
   const cats=(p.categories||[]).map(c=>c.title||'').join(' ');
   const extract=p.extract||'',isPerson=/رده:(افراد|زادگان|درگذشتگان|بازیگران|خوانندگان|سیاستمداران|پادشاهان|نویسندگان|ورزشکاران)/.test(cats),isList=/رده:فهرست|^فهرست(?:\\s|$)/.test((p.title||'')+' '+cats),isDisambig=!!p.pageprops?.disambiguation;
   if(isPerson||isList||isDisambig||!extract.trim())continue;
   x.articleTitle=p.title||title;x.description=extract;x.image=p.thumbnail?.source||'';
  }}
 }catch(_){}if(token!==attractionToken)return;}});await Promise.all(workers);return items.filter(x=>x.articleTitle);
}
function attractionCards(items,token){
 window.__igAttractionItems=items;const box=$('igAttractions');if(!items.length){box.innerHTML='<div class="irangard-empty">برای جاذبه‌های نزدیک مسیر مقاله معتبر فارسی در ویکی‌پدیا پیدا نشد؛ موارد بدون مقاله حذف شدند.</div>';return;}
 box.innerHTML=items.map((x,i)=>'<article class="ig-attraction-card">'+(x.image?'<div class="ig-attraction-image"><img loading="lazy" src="'+esc(x.image)+'" alt="'+esc(x.articleTitle)+'"></div>':'<div class="ig-attraction-image">🏛️</div>')+'<div class="ig-attraction-body"><span class="ig-attraction-kind">'+esc(x.kind)+' · ویکی‌پدیای فارسی</span><h4>'+esc(x.articleTitle)+'</h4><p>'+esc(x.description.slice(0,260))+(x.description.length>260?'…':'')+'</p><small>'+fmt.format(x.distance/1000)+' کیلومتر فاصله مستقیم از مسیر</small><div class="ig-attraction-actions"><button type="button" data-ig-route="'+i+'">نمایش روی نقشه</button><button type="button" data-ig-wiki="'+i+'">مطالعه مقاله کامل</button></div></div></article>').join('');box.dataset.token=String(token);
}
async function loadAttractions(data){
 const token=++attractionToken,box=$('igAttractions'),coords=data.geometry?.coordinates||[];
 box.innerHTML='<div class="irangard-empty">در حال جست‌وجوی آثار تاریخی و جاذبه‌های گردشگری نزدیک مسیر…</div>';
 if(coords.length<2){box.innerHTML='<div class="irangard-empty">هندسه مسیر برای جست‌وجوی جاذبه‌ها در دسترس نیست.</div>';return;}
 try{
  const candidates=await fetchAttractions(coords,token,data.origin);if(token!==attractionToken)return;const items=await enrichWikipedia(candidates,token);if(token!==attractionToken)return;
  if(!items.length){attractionCards([],token);return;}
  attractionCards(items,token);
  box.insertAdjacentHTML('afterbegin','<p class="ig-attraction-count">'+fmt.format(items.length)+' مکان نزدیک مسیر پیدا شد؛ فاصله از قطعات واقعی مسیر حداکثر ۵۰ کیلومتر است و جاذبه‌های شهر مبدأ نمایش داده نمی‌شوند.</p>');

 }catch(e){if(token===attractionToken)box.innerHTML='<div class="irangard-empty">دریافت جاذبه‌های مسیر موقتاً ناموفق بود. مسیر اصلی محاسبه شده است؛ کمی بعد دوباره تلاش کن.</div>';}
}
function routeToAttraction(item){if(navigator.geolocation){status('در حال دریافت موقعیت برای نمایش مسیر…');navigator.geolocation.getCurrentPosition(p=>window.IranemanInternal?.showMap(p.coords.latitude+','+p.coords.longitude,item.lat+','+item.lon,'مسیریابی تا '+item.name),()=>window.IranemanInternal?.showMap('',item.lat+','+item.lon,'موقعیت جاذبه'),{enableHighAccuracy:true,timeout:12000,maximumAge:60000});}else window.IranemanInternal?.showMap('',item.lat+','+item.lon,'موقعیت جاذبه');}
function renderRoute(data){
 const c=cost(data.distance/1000),km=data.distance/1000,min=data.duration/60;
 $('igRouteResult').innerHTML='<div class="irangard-route-head"><span>مسیر پیشنهادی جاده‌ای</span><b>✓ محاسبه شد</b></div><div class="irangard-metrics"><div><strong>'+fmt.format(km)+'</strong><small>کیلومتر</small></div><div><strong>'+fmt.format(min<60?min:min/60)+'</strong><small>'+(min<60?'دقیقه':'ساعت تقریبی')+'</small></div><div><strong>'+fmt.format(c.liters)+'</strong><small>لیتر سوخت یک‌طرفه</small></div></div><div class="irangard-cost"><span>هزینه تخمینی سوخت یک‌طرفه</span><strong>'+fmt.format(Math.round(c.cost))+' تومان</strong><small>رفت‌وبرگشت: حدود '+fmt.format(Math.round(c.cost*2))+' تومان</small></div><div class="irangard-actions"><button type="button" id="igOpenRoute">بازکردن مسیر در نقشه ↗</button><button type="button" id="igSaveTrip">ذخیره این سفر</button></div><small class="irangard-route-disclaimer">زمان، تخمینی و بدون داده زنده ترافیک است. هزینه سوخت با مقادیر تنظیم‌شده محاسبه شده است.</small><section class="ig-attractions"><div class="ig-attractions-heading"><div><span>کشف در امتداد مسیر</span><h3>جاذبه‌های نزدیک راه</h3><p>فقط مکان‌های تاریخی و گردشگری در حریم ۵۰ کیلومتری هندسه واقعی مسیر نمایش داده می‌شوند؛ جاذبه‌های داخل شهر مبدأ حذف شده‌اند.</p></div><span class="ig-attraction-icon">🏛️</span></div><div id="igAttractions" class="ig-attractions-grid"><div class="irangard-empty">در حال آماده‌سازی جست‌وجوی جاذبه‌ها…</div></div></section>';
 $('igRouteResult').classList.remove('hidden');
 $('igSaveTrip').addEventListener('click',saveTrip);
 $('igOpenRoute').addEventListener('click',()=>window.IranemanInternal?.showMap(data.origin.lat+','+data.origin.lon,data.destination.lat+','+data.destination.lon,'نقشه مسیر سفر'));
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
function load(){if(!bound){bound=true;$('igCalculate').addEventListener('click',calculate);$('igLocateOrigin').addEventListener('click',locateOrigin);$('igSavedTrips').addEventListener('click',e=>{const b=e.target.closest('[data-ig-remove]');if(b)removeTrip(Number(b.dataset.igRemove));});$('igRouteResult').addEventListener('click',e=>{const b=e.target.closest('[data-ig-route]');if(b){const item=window.__igAttractionItems?.[Number(b.dataset.igRoute)];if(item)routeToAttraction(item);}const w=e.target.closest('[data-ig-wiki]');if(w){const item=window.__igAttractionItems?.[Number(w.dataset.igWiki)];if(item?.articleTitle)window.IranemanInternal?.showWiki(item.articleTitle);}});}renderSaved();}
window.IranGard={load,calculate};
})();
