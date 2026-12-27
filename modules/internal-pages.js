(function(){
'use strict';
let overlay=null,lastFocus=null;
function el(tag,cls,text){const n=document.createElement(tag);if(cls)n.className=cls;if(text!==undefined)n.textContent=text;return n;}
function note(message){const n=overlay&&overlay.querySelector('.eitaa-internal-note');if(n)n.textContent=message;}
function close(){
 if(!overlay)return;overlay.remove();overlay=null;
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
async function showWiki(title){
 const ui=openPanel(title,'دانشنامه فارسی · نمایش داخلی');ui.body.append(el('p','','در حال دریافت خلاصه مقاله…'));
 try{
  const params=new URLSearchParams({action:'query',prop:'extracts|pageimages',exintro:'1',explaintext:'1',exchars:'2200',piprop:'thumbnail',pithumbsize:'720',format:'json',origin:'*',titles:title});
  const response=await fetch('https://fa.wikipedia.org/w/api.php?'+params.toString(),{headers:{'Accept':'application/json'}});
  if(!response.ok)throw new Error('article unavailable');const payload=await response.json();if(!overlay)return;
  const pages=payload.query&&payload.query.pages||{},data=Object.values(pages)[0];
  if(!data||data.missing!==undefined)throw new Error('article not found');
  ui.body.replaceChildren();
  if(data.thumbnail&&data.thumbnail.source){const img=el('img');img.src=data.thumbnail.source;img.alt=title;img.loading='lazy';ui.body.appendChild(img);}
  ui.body.append(el('p','',data.extract||'خلاصه‌ای برای این مقاله در دسترس نیست.'));
  ui.status.textContent='عنوان مقاله: '+(data.title||title)+' · منبع: ویکی‌پدیای فارسی';
 }catch(_){if(!overlay)return;ui.body.replaceChildren(el('p','','دریافت مقاله ممکن نشد. اتصال اینترنت را بررسی کنید و دوباره تلاش کنید.'));ui.status.textContent='مرورگر خارجی باز نخواهد شد.';}
}
function showCoordinates(coords,mode,title,originOverride){
 const ui=openPanel(title||'مکان و مسیر','نقشه و مسیریابی · داخل ایران‌من'),parts=String(coords||'').split(',').map(Number);
 if(parts.length!==2||!parts.every(Number.isFinite)){ui.body.append(el('p','','مختصات این مکان معتبر نیست.'));return;}
 const point=parts[0].toFixed(6)+', '+parts[1].toFixed(6);
 ui.body.append(el('p','',mode==='route'?'در حال محاسبه مسیر جاده‌ای داخل ایران‌من…':'مختصات ثبت‌شده این مکان:'),el('strong','',point));
 async function calculate(originLat,originLon){
  if(!overlay)return;
  const origin=originLat.toFixed(6)+', '+originLon.toFixed(6);
  ui.actions.appendChild(action('کپی مبدأ و مقصد',()=>copyText(origin+' → '+point)));
  try{
   const routeUrl='https://router.project-osrm.org/route/v1/driving/'+originLon+','+originLat+';'+parts[1]+','+parts[0]+'?overview=false';
   const response=await fetch(routeUrl);if(!response.ok)throw new Error('route unavailable');
   const data=await response.json(),route=data.routes&&data.routes[0];if(!route)throw new Error('route missing');
   if(!overlay)return;
   const km=(route.distance/1000).toLocaleString('fa-IR',{maximumFractionDigits:1});
   const mins=Math.round(route.duration/60),time=mins<60?mins.toLocaleString('fa-IR')+' دقیقه':(mins/60).toLocaleString('fa-IR',{maximumFractionDigits:1})+' ساعت';
   ui.body.append(el('p','', 'فاصله جاده‌ای تقریبی: '+km+' کیلومتر'),el('p','', 'زمان رانندگی تخمینی: '+time));
   ui.status.textContent='مسیر درون برنامک محاسبه شد؛ ترافیک زنده در این برآورد لحاظ نشده است.';
  }catch(_){if(overlay)ui.status.textContent='محاسبه مسیر موقتاً ناموفق بود؛ مختصات مبدأ و مقصد برای استفاده بعدی آماده است.';}
 }
 if(mode==='route'){
  if(originOverride){
   const o=String(originOverride).split(',').map(Number);
   if(o.length===2&&o.every(Number.isFinite))calculate(o[0],o[1]);
   else ui.status.textContent='مبدأ معتبر دریافت نشد؛ موقعیت فعلی را بررسی کنید.';
  }else if(navigator.geolocation){
   const hint=el('p','','در حال دریافت موقعیت فعلی…');ui.body.appendChild(hint);
   navigator.geolocation.getCurrentPosition(p=>{if(!overlay)return;hint.remove();calculate(p.coords.latitude,p.coords.longitude);},()=>{if(overlay)hint.textContent='دسترسی به موقعیت فعلی داده نشد. مختصات مقصد همچنان قابل کپی است.';},{enableHighAccuracy:true,timeout:10000,maximumAge:60000});
  }else ui.status.textContent='موقعیت‌یابی در این دستگاه در دسترس نیست.';
 }
 ui.actions.appendChild(action('کپی مختصات مقصد',()=>copyText(point)));
}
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
 if(!(window.Eitaa&&window.Eitaa.WebApp))return;
 const map=e.target.closest&&e.target.closest('[data-internal-map]');
 if(map){e.preventDefault();e.stopImmediatePropagation();showCoordinates(map.dataset.internalMap,map.dataset.mapMode,map.dataset.mapMode==='route'?'مسیریابی از موقعیت من':'مکان نزدیک شما');return;}
 const link=e.target.closest&&e.target.closest('a[href]');if(!link)return;
 const href=link.getAttribute('href')||'';
 if(link.matches('[data-wiki-open],#imageQuizSource,[target="_blank"],[target="_new"]')||/^https?:\/\//i.test(href)){
  const title=link.dataset.wikiArticleTitle||'';if(link.matches('[data-wiki-open]')&&title){e.preventDefault();e.stopImmediatePropagation();showWiki(title);return;}
  if(/^https?:\/\//i.test(href)){e.preventDefault();e.stopImmediatePropagation();openExternal(href,link.textContent.trim()||'منبع');}
 }
},true);
window.IranemanInternal={openExternal,showWiki,showCoordinates,close,isOpen};
})();