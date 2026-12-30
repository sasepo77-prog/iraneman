(function(){
'use strict';
let overlay=null,lastFocus=null;
function el(tag,cls,text){const n=document.createElement(tag);if(cls)n.className=cls;if(text!==undefined)n.textContent=text;return n;}
function note(message){const n=overlay&&overlay.querySelector('.eitaa-internal-note');if(n)n.textContent=message;}
function close(){
 if(!overlay)return;if(mapRef){try{mapRef.remove();}catch(_){}mapRef=null;}overlay.remove();overlay=null;
 if(lastFocus&&typeof lastFocus.focus==='function')lastFocus.focus();
 const wa=window.Eitaa&&window.Eitaa.WebApp;
 if(wa&&wa.BackButton){const active=document.querySelector('[data-v]:not(.hidden)');if(active&&active.getAttribute('data-v')!=='home'&&typeof wa.BackButton.show==='function')wa.BackButton.show();else if(typeof wa.BackButton.hide==='function')wa.BackButton.hide();}
}
function isOpen(){return !!overlay;}
function fallbackCopy(value){
 const input=el('textarea');input.value=value;input.style.position='fixed';input.style.opacity='0';document.body.appendChild(input);input.select();
 try{document.execCommand('copy');note('متن برای کپی آماده شد.');}catch(_){note('کپی خودکار در این دستگاه پشتیبانی نمی‌شود.');}input.remove();
}
function copyText(value){
 const text=String(value||'');
 if(navigator.clipboard&&navigator.clipboard.writeText)navigator.clipboard.writeText(text).then(()=>note('مختصات کپی شد.')).catch(()=>fallbackCopy(text));
 else fallbackCopy(text);
}
function action(label,fn){const b=el('button','',label);b.type='button';b.addEventListener('click',fn);return b;}
function openPanel(title,kicker){
 close();lastFocus=document.activeElement;overlay=el('div','eitaa-internal-overlay');
 const panel=el('section','eitaa-internal-panel');panel.setAttribute('role','dialog');panel.setAttribute('aria-modal','true');panel.setAttribute('aria-label',title);
 const head=el('div','eitaa-internal-head'),copy=el('div');
 copy.append(el('span','eitaa-internal-kicker',kicker||'نمایش داخل ایران‌من'),el('h2','eitaa-internal-title',title));
 const x=el('button','eitaa-internal-close','×');x.type='button';x.setAttribute('aria-label','بستن');x.addEventListener('click',close);head.append(copy,x);
 const body=el('div','eitaa-internal-content'),actions=el('div','eitaa-internal-actions'),status=el('div','eitaa-internal-note','برای ادامه، همین‌جا در ایران‌من بمانید.');
 panel.append(head,body,actions,status);overlay.appendChild(panel);overlay.addEventListener('click',e=>{if(e.target===overlay)close();});overlay.addEventListener('keydown',e=>{if(e.key==='Escape')close();});
 document.body.appendChild(overlay);
 const wa=window.Eitaa&&window.Eitaa.WebApp;if(wa&&wa.BackButton&&typeof wa.BackButton.show==='function')wa.BackButton.show();x.focus();
 return {body,actions,status};
}
function safeWikiTitle(url){
 try{const u=new URL(url,location.href);if(u.hostname!=='fa.wikipedia.org'||!u.pathname.startsWith('/wiki/'))return '';return decodeURIComponent(u.pathname.slice(6)).replace(/_/g,' ').trim();}catch(_){return '';}
}
async function showNewsArticle(url,title,source,summary){
 let u;try{u=new URL(String(url||''),location.href);}catch(_){return;}
 if(u.protocol!=='https:'){return;}
 const ui=openPanel(String(title||'متن کامل خبر').trim(),'خبرگزاری '+String(source||'')+' · مطالعه داخل ایران‌من');
 const current=overlay;ui.body.append(el('p','','در حال دریافت متن خبر از رسانه…'));
 ui.actions.appendChild(action('کپی پیوند خبر',()=>copyText(u.href)));
 try{
  const endpoint='https://zadjawdzjuzhkfhmcpyb.supabase.co/functions/v1/iraneman-news-article?url='+encodeURIComponent(u.href);
  const response=await fetch(endpoint,{headers:{Accept:'application/json'},cache:'no-store',signal:AbortSignal.timeout(18000)});
  const data=await response.json();if(overlay!==current)return;
  if(!response.ok)throw Error(data.message||data.error||'متن کامل خبر در دسترس نیست.');
  ui.body.replaceChildren();
  if(data.title)ui.body.appendChild(el('h3','eitaa-news-title',data.title));
  if(data.author)ui.body.appendChild(el('p','eitaa-news-meta','نویسنده: '+data.author));
  const article=el('div','eitaa-news-article');
  (Array.isArray(data.paragraphs)?data.paragraphs:[]).forEach(p=>{const value=String(p||'').trim();if(value.length>0)article.appendChild(el('p','',value));});
  if(!article.textContent.trim())throw Error('متن قابل‌نمایشی از صفحهٔ خبر استخراج نشد.');
  ui.body.appendChild(article);
  ui.status.textContent='متن استخراج‌شده از صفحهٔ رسانه · '+Number(data.characterCount||0).toLocaleString('fa-IR')+' نویسه';
 }catch(error){
  if(overlay!==current)return;
  ui.body.replaceChildren();
  ui.body.appendChild(el('p','eitaa-news-unavailable','متن کامل این خبر از صفحهٔ رسانه قابل دریافت نیست.'));
  if(summary)ui.body.appendChild(el('p','eitaa-news-summary','خلاصهٔ ثبت‌شده در خوراک خبر: '+String(summary)));
  ui.status.textContent='برای جلوگیری از خروج از برنامک، مرورگر خارجی باز نشد. پیوند خبر را می‌توانید کپی کنید.';
 }
}
async function showWiki(title){
 title=String(title||'').trim().replace(/_/g,' ');
 const ui=openPanel(title,'دانشنامه فارسی · متن کامل مقاله');ui.body.append(el('p','','در حال دریافت متن کامل مقاله…'));
 try{
  const q=new URLSearchParams({action:'query',format:'json',origin:'*',redirects:'1',titles:title,prop:'extracts|pageimages|info',explaintext:'1',exsectionformat:'wiki',piprop:'thumbnail',pithumbsize:'1000',inprop:'url'});
  const r=await fetch('https://fa.wikipedia.org/w/api.php?'+q);if(!r.ok)throw Error('پاسخ ویکی‌پدیا دریافت نشد.');
  const d=await r.json();if(!overlay)return;const p=Object.values(d.query?.pages||{})[0];if(!p||p.missing!==undefined)throw Error('این عنوان در ویکی‌پدیای فارسی پیدا نشد.');
  ui.body.replaceChildren();if(p.thumbnail?.source){const img=el('img');img.src=p.thumbnail.source;img.alt=p.title;img.loading='lazy';ui.body.appendChild(img);}
  const article=el('div','eitaa-wiki-article'),lines=String(p.extract||'').split(String.fromCharCode(10));lines.forEach(line=>{line=line.trim();if(!line)return;const heading=line.startsWith('==')&&line.endsWith('==');article.appendChild(el(heading?'h3':'p','',heading?line.replaceAll('=','').trim():line));});
  if(!article.textContent.trim())throw Error('متن مقاله خالی است یا دریافت نشد.');
  ui.body.appendChild(article);ui.status.textContent='متن مقاله: '+p.title+' · منبع: ویکی‌پدیای فارسی';if(p.fullurl)ui.actions.appendChild(action('کپی پیوند مقاله',()=>copyText(p.fullurl)));
 }catch(e){if(!overlay)return;ui.body.replaceChildren(el('p','','دریافت مقاله ممکن نشد: '+(e.message||'خطای ناشناخته')));ui.status.textContent='عنوان مقاله یا اتصال اینترنت را بررسی کن.';}
}
let leafletPromise=null,mapRef=null;
function leaflet(){if(window.L)return Promise.resolve(window.L);if(leafletPromise)return leafletPromise;leafletPromise=new Promise((ok,no)=>{if(!document.querySelector('[data-leaflet-css]')){const l=document.createElement('link');l.rel='stylesheet';l.href='https://unpkg.com/leaflet@1.9.4/dist/leaflet.css';l.dataset.leafletCss='1';document.head.appendChild(l);}const sc=document.createElement('script');sc.src='https://unpkg.com/leaflet@1.9.4/dist/leaflet.js';sc.onload=()=>window.L?ok(window.L):no(Error('نقشه بارگذاری نشد'));sc.onerror=()=>no(Error('کتابخانه نقشه بارگذاری نشد'));document.head.appendChild(sc);});return leafletPromise;}
async function showMap(origin,destination,title){
 const ui=openPanel(title||'نقشه و مسیریابی','نقشه تعاملی · داخل ایران‌من'),box=el('div','eitaa-route-map'),msg=el('p','','در حال بارگذاری نقشه…');ui.body.append(box,msg);
 try{const L=await leaflet();if(!overlay)return;const parse=v=>{const x=String(v||'').split(',').map(Number);return x.length===2&&x.every(Number.isFinite)?x:null;},o=parse(origin),d=parse(destination),center=d||o;if(!center)throw Error('مختصات معتبر نیست.');
 mapRef=L.map(box).setView(center,7);L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png',{maxZoom:19,attribution:'© OpenStreetMap'}).addTo(mapRef);if(o)L.marker(o).addTo(mapRef).bindPopup('مبدأ');if(d)L.marker(d).addTo(mapRef).bindPopup('مقصد');
 if(o&&d){const u='https://router.project-osrm.org/route/v1/driving/'+o[1]+','+o[0]+';'+d[1]+','+d[0]+'?overview=full&geometries=geojson',r=await fetch(u);if(!r.ok)throw Error('موتور مسیریابی پاسخ نداد');const j=await r.json(),route=j.routes?.[0];if(!route)throw Error('مسیر جاده‌ای پیدا نشد');const line=L.geoJSON(route.geometry,{style:{color:'#e5b85e',weight:5}}).addTo(mapRef);mapRef.fitBounds(line.getBounds(),{padding:[20,20]});msg.textContent='مسیر جاده‌ای: '+(route.distance/1000).toLocaleString('fa-IR',{maximumFractionDigits:1})+' کیلومتر · زمان تقریبی '+Math.round(route.duration/60).toLocaleString('fa-IR')+' دقیقه؛ بدون ترافیک زنده.';}else{mapRef.setView(center,13);msg.textContent='موقعیت روی نقشه نمایش داده شد.';}setTimeout(()=>mapRef&&mapRef.invalidateSize(),200);
 }catch(e){msg.textContent=e.message||'نمایش نقشه ممکن نشد.';}
}
function showCoordinates(coords,mode,title,originOverride){if(mode==='route'&&originOverride){showMap(originOverride,coords,title);return;}if(mode==='route'&&navigator.geolocation){const ui=openPanel(title||'مسیریابی','نقشه تعاملی · داخل ایران‌من'),p=el('p','','در حال دریافت موقعیت فعلی…');ui.body.appendChild(p);navigator.geolocation.getCurrentPosition(x=>overlay&&showMap(x.coords.latitude+','+x.coords.longitude,coords,title),()=>{if(overlay)p.textContent='مجوز GPS داده نشد؛ نقشه مقصد را می‌توان جداگانه دید.';},{enableHighAccuracy:true,timeout:12000,maximumAge:60000});return;}showMap('',coords,title);}
function showSource(url){
 let host='منبع بیرونی';try{host=new URL(url,location.href).hostname;}catch(_){}
 const ui=openPanel('اطلاعات منبع','پیوند بیرونی مدیریت شد');
 ui.body.append(el('p','','این پیوند برای جلوگیری از خروج ناخواسته از برنامک مستقیماً باز نمی‌شود.'),el('p','','دامنه منبع: '+host));
 ui.actions.appendChild(action('کپی نشانی منبع',()=>copyText(url)));
}
function openExternal(url,label){
 const title=safeWikiTitle(url);if(title){showWiki(title);return;}
 try{
  const u=new URL(url,location.href);
  if(/(^|\.)google\.com$/.test(u.hostname)&&u.pathname.startsWith('/maps/')){
   const dest=u.searchParams.get('destination')||u.searchParams.get('query')||'',origin=u.searchParams.get('origin')||'';
   showCoordinates(dest||origin,dest?'route':'point',label||'مسیریابی',origin||'');return;
  }
 }catch(_){}
 showSource(url);
}
document.addEventListener('click',function(e){
 const map=e.target.closest&&e.target.closest('[data-internal-map]');
 if(map){
  if(window.Eitaa&&window.Eitaa.WebApp){e.preventDefault();e.stopImmediatePropagation();showCoordinates(map.dataset.internalMap,map.dataset.mapMode,map.dataset.mapMode==='route'?'مسیریابی از موقعیت من':'مکان نزدیک شما');}
  return;
 }
 const officialLink=e.target.closest&&e.target.closest('a.ir-official-source[href]');
 if(officialLink){
  const href=officialLink.getAttribute('href')||'';
  if(/^https:\/\//i.test(href)){
   e.preventDefault();e.stopImmediatePropagation();
   const wa=window.Eitaa&&window.Eitaa.WebApp;
   if(wa&&typeof wa.openLink==='function'){
    try{wa.openLink(href);}catch(_){window.open(href,'_blank','noopener,noreferrer');}
   }else{window.open(href,'_blank','noopener,noreferrer');}
  }
  return;
 }
 const newsLink=e.target.closest&&e.target.closest('a.news-open-source[href]');
 if(newsLink){
  const href=newsLink.getAttribute('href')||'';
  if(/^https:\/\//i.test(href)){
   e.preventDefault();e.stopImmediatePropagation();
   const article=newsLink.closest('.news-item');
   const title=article&&article.querySelector('h3')?article.querySelector('h3').textContent:'متن کامل خبر';
   const source=article&&article.querySelector('.news-source')?article.querySelector('.news-source').textContent:'';
   const summary=article&&article.querySelector('.news-item-content p')?article.querySelector('.news-item-content p').textContent:'';
   showNewsArticle(href,title,source,summary);
  }
  return;
 }
 const link=e.target.closest&&e.target.closest('a[href]');if(!link)return;
 const href=link.getAttribute('href')||'';
 if(link.matches('[data-wiki-open],#imageQuizSource,[target="_blank"],[target="_new"]')||/^https?:\/\//i.test(href)){
  const title=link.dataset.wikiArticleTitle||'';if(link.matches('[data-wiki-open]')&&title){e.preventDefault();e.stopImmediatePropagation();showWiki(title);return;}
  if(/^https?:\/\//i.test(href)){e.preventDefault();e.stopImmediatePropagation();openExternal(href,link.textContent.trim()||'منبع');}
 }
},true);
window.IranemanInternal={openExternal,showWiki,showNewsArticle,showCoordinates,showMap,close,isOpen};
})();