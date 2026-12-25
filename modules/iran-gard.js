/* ایران‌گرد — فاز نخست: مسیریابی جاده‌ای، برآورد سوخت و ذخیره محلی */
(function(){
'use strict';
const $=id=>document.getElementById(id),KEY='iraneman_irangard_trips_v1';
const fmt=new Intl.NumberFormat('fa-IR',{maximumFractionDigits:1});
let lastRoute=null,bound=false;
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
function status(t){$('igStatus').textContent=t;}
async function geocode(q){
 const u='https://nominatim.openstreetmap.org/search?'+new URLSearchParams({q,format:'jsonv2',limit:'1',countrycodes:'ir'});
 const r=await fetch(u,{headers:{Accept:'application/json'},cache:'no-store'});if(!r.ok)throw Error('سرویس یافتن نشانی پاسخ‌گو نیست.');
 const a=await r.json();if(!a.length)throw Error('مکان «'+q+'» پیدا نشد؛ نام شهر یا نشانی دقیق‌تری وارد کن.');
 return {lat:Number(a[0].lat),lon:Number(a[0].lon),label:a[0].display_name};
}
async function route(a,b){
 const coords=a.lon+','+a.lat+';'+b.lon+','+b.lat;
 const u='https://router.project-osrm.org/route/v1/driving/'+coords+'?overview=false&steps=false';
 const r=await fetch(u,{headers:{Accept:'application/json'},cache:'no-store'});if(!r.ok)throw Error('موتور مسیریابی فعلاً پاسخ‌گو نیست.');
 const d=await r.json();if(d.code!=='Ok'||!d.routes?.length)throw Error('برای این مبدأ و مقصد مسیر جاده‌ای پیدا نشد.');
 return d.routes[0];
}
function cost(distanceKm){
 const consumption=Number($('igConsumption').value),price=Number($('igFuelPrice').value);
 if(!Number.isFinite(consumption)||consumption<=0||!Number.isFinite(price)||price<0)throw Error('مصرف خودرو و قیمت سوخت را به‌درستی وارد کن.');
 const liters=distanceKm*consumption/100;return {liters,cost:liters*price};
}
function mapsLink(a,b){return 'https://www.google.com/maps/dir/?api=1&origin='+encodeURIComponent(a.lat+','+a.lon)+'&destination='+encodeURIComponent(b.lat+','+b.lon)+'&travelmode=driving';}
function renderRoute(data){
 const c=cost(data.distance/1000),km=data.distance/1000,min=data.duration/60;
 $('igRouteResult').innerHTML='<div class="irangard-route-head"><span>مسیر پیشنهادی جاده‌ای</span><b>✓ محاسبه شد</b></div><div class="irangard-metrics"><div><strong>'+fmt.format(km)+'</strong><small>کیلومتر</small></div><div><strong>'+fmt.format(min<60?min:min/60)+'</strong><small>'+(min<60?'دقیقه':'ساعت تقریبی')+'</small></div><div><strong>'+fmt.format(c.liters)+'</strong><small>لیتر سوخت یک‌طرفه</small></div></div><div class="irangard-cost"><span>هزینه تخمینی سوخت یک‌طرفه</span><strong>'+fmt.format(Math.round(c.cost))+' تومان</strong><small>رفت‌وبرگشت: حدود '+fmt.format(Math.round(c.cost*2))+' تومان</small></div><div class="irangard-actions"><a href="'+mapsLink(data.origin,data.destination)+'" target="_blank" rel="noopener noreferrer">بازکردن مسیر در نقشه ↗</a><button type="button" id="igSaveTrip">ذخیره این سفر</button></div><small class="irangard-route-disclaimer">زمان، تخمینی و بدون داده زنده ترافیک است. هزینه سوخت با مقادیر تنظیم‌شده محاسبه شده است.</small>';
 $('igRouteResult').classList.remove('hidden');
 $('igSaveTrip').addEventListener('click',saveTrip);
}
async function calculate(){
 const origin=$('igOrigin').value.trim(),destination=$('igDestination').value.trim();
 if(!origin||!destination){status('لطفاً مبدأ و مقصد را وارد کن.');return;}
 const btn=$('igCalculate');btn.disabled=true;$('igRouteResult').classList.add('hidden');
 try{
  status('در حال یافتن مختصات مبدأ و مقصد…');
  const [a,b]=await Promise.all([geocode(origin),geocode(destination)]);
  status('مختصات پیدا شد؛ در حال محاسبه مسیر جاده‌ای…');
  const r=await route(a,b);lastRoute={origin:{...a,name:origin},destination:{...b,name:destination},distance:r.distance,duration:r.duration,createdAt:Date.now()};
  renderRoute(lastRoute);status('مسیر با موفقیت محاسبه شد.');
 }catch(e){status(e.message||'محاسبه مسیر ناموفق بود.');}finally{btn.disabled=false;}
}
function readTrips(){try{const x=JSON.parse(localStorage.getItem(KEY)||'[]');return Array.isArray(x)?x:[];}catch(_){return [];}}
function saveTrip(){
 if(!lastRoute)return;
 const trips=readTrips().filter(x=>!(x.origin.name===lastRoute.origin.name&&x.destination.name===lastRoute.destination.name));
 trips.unshift(lastRoute);localStorage.setItem(KEY,JSON.stringify(trips.slice(0,20)));renderSaved();status('سفر روی همین دستگاه ذخیره شد.');
}
function removeTrip(index){const trips=readTrips();trips.splice(index,1);localStorage.setItem(KEY,JSON.stringify(trips));renderSaved();}
function renderSaved(){
 const trips=readTrips(),box=$('igSavedTrips');if(!trips.length){box.innerHTML='<div class="irangard-empty">هنوز سفری ذخیره نکرده‌ای.</div>';return;}
 box.innerHTML=trips.map((t,i)=>'<article class="irangard-saved"><div><strong>'+esc(t.origin.name)+' ← '+esc(t.destination.name)+'</strong><small>'+fmt.format(t.distance/1000)+' کیلومتر · '+new Date(t.createdAt).toLocaleDateString('fa-IR')+'</small></div><button type="button" data-ig-remove="'+i+'">حذف</button></article>').join('');
}
function locateOrigin(){
 if(!navigator.geolocation){status('مرورگر از GPS پشتیبانی نمی‌کند.');return;}
 status('در حال دریافت موقعیت فعلی…');
 navigator.geolocation.getCurrentPosition(async p=>{
  try{const u='https://nominatim.openstreetmap.org/reverse?'+new URLSearchParams({lat:p.coords.latitude,lon:p.coords.longitude,format:'jsonv2'});const r=await fetch(u,{headers:{Accept:'application/json'}});if(!r.ok)throw Error();const d=await r.json();$('igOrigin').value=d.name||d.address?.city||d.address?.town||d.display_name||p.coords.latitude.toFixed(5)+','+p.coords.longitude.toFixed(5);status('موقعیت فعلی به‌عنوان مبدأ ثبت شد.');}catch(_){$('igOrigin').value=p.coords.latitude.toFixed(5)+','+p.coords.longitude.toFixed(5);status('مختصات GPS به‌عنوان مبدأ ثبت شد.');}
 },e=>status(e.code===1?'مجوز مکان‌یابی داده نشد.':e.code===3?'دریافت موقعیت زمان‌بر شد.':'موقعیت فعلی قابل تشخیص نیست.'),{enableHighAccuracy:true,timeout:20000,maximumAge:60000});
}
function load(){
 if(!bound){bound=true;$('igCalculate').addEventListener('click',calculate);$('igLocateOrigin').addEventListener('click',locateOrigin);$('igSavedTrips').addEventListener('click',e=>{const b=e.target.closest('[data-ig-remove]');if(b)removeTrip(Number(b.dataset.igRemove));});}
 renderSaved();
}
window.IranGard={load,calculate};
})();
