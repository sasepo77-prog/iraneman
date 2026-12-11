/* نقشه تعاملی: فایل SVG معتبر را از assets/iran-provinces.svg بارگذاری می‌کند (ساخت مرز در برنامه انجام نمی‌شود). */
(function(){
const ISO={'01':'east-azarbaijan','02':'west-azarbaijan','03':'ardabil','04':'isfahan','05':'ilam','06':'bushehr','07':'tehran','08':'chaharmahal','10':'khuzestan','11':'zanjan','12':'semnan','13':'sistan-baluchestan','14':'fars','15':'kerman','16':'kurdistan','17':'kermanshah','18':'kohgiluyeh','19':'gilan','20':'lorestan','21':'mazandaran','22':'markazi','23':'hormozgan','24':'hamadan','25':'yazd','26':'qom','27':'golestan','28':'qazvin','29':'south-khorasan','30':'razavi-khorasan','31':'north-khorasan','32':'alborz'};
const EN={eastazerbaijan:'east-azarbaijan',westazerbaijan:'west-azarbaijan',ardebil:'ardabil',esfahan:'isfahan',boushehr:'bushehr',chaharmahalandbakhtiari:'chaharmahal',chaharmahalbakhtiari:'chaharmahal',sistanandbaluchestan:'sistan-baluchestan',sistanbaluchestan:'sistan-baluchestan',sistanbaluchistan:'sistan-baluchestan',khorasanrazavi:'razavi-khorasan',khorasanshomali:'north-khorasan',khorasanjonoubi:'south-khorasan',kohgiluyehandboyerahmad:'kohgiluyeh',kohgiluyehboyerahmad:'kohgiluyeh',kohkiluyehandbuyerahmad:'kohgiluyeh',kordestan:'kurdistan'};
const norm=t=>String(t||'').toLowerCase().replace(/[يى]/g,'ی').replace(/ك/g,'ک').replace(/[\u200c\s_\-–.,()]/g,'').replace(/^(province|ostan|استان)/,'');
let ready=false,provs=[],music={},byId={},audio=null,cur=null;
// مسیر ریشه پروژه را از محل همین اسکریپت می‌سازیم تا GitHub Pages و زیرمسیرها درست resolve شوند.
const SCRIPT_URL=document.currentScript&&document.currentScript.src?document.currentScript.src:document.baseURI;
const ASSET_ROOT=new URL('../',SCRIPT_URL);
const key={};
function buildKeys(){provs.forEach(p=>{key[norm(p.name)]=p.id;key[norm(p.id)]=p.id});Object.entries(EN).forEach(([k,v])=>key[k]=v);Object.entries(ISO).forEach(([c,v])=>{key['ir'+c]=v;key[c]=v;key['ir'+Number(c)]=v})}
function idOf(el){const c=[el.id,el.getAttribute('data-id'),el.getAttribute('data-name'),el.getAttribute('name'),el.getAttribute('title'),el.getAttribute('aria-label')];const t=el.querySelector(':scope > title');if(t)c.push(t.textContent);
 for(const x of c){if(!x)continue;const k=norm(x);if(key[k])return key[k]}return null}
function clean(svg){svg.querySelectorAll('script,foreignObject').forEach(n=>n.remove());svg.querySelectorAll('*').forEach(n=>[...n.attributes].forEach(a=>{if(/^on/i.test(a.name))n.removeAttribute(a.name)}));}
async function load(){if(ready)return;const box=$('mapBox');
 try{const [pv,mu,sv]=await Promise.all([fetch('data/provinces.json').then(r=>r.json()),fetch('data/music.json').then(r=>r.json()).catch(()=>({})),fetch('assets/iran-provinces.svg').then(r=>{if(!r.ok)throw new Error('nosvg');return r.text()})]);
  provs=pv;music=mu;buildKeys();
  const doc=new DOMParser().parseFromString(sv,'image/svg+xml');const svg=doc.documentElement;if(svg.nodeName!=='svg'||doc.querySelector('parsererror'))throw new Error('badsvg');
  clean(svg);if(!svg.getAttribute('viewBox')){const w=svg.getAttribute('width'),h=svg.getAttribute('height');if(w&&h)svg.setAttribute('viewBox',`0 0 ${parseFloat(w)} ${parseFloat(h)}`)}
  svg.removeAttribute('width');svg.removeAttribute('height');svg.setAttribute('class','iran-svg');
  box.innerHTML='';box.appendChild(document.importNode(svg,true));
  const root=box.querySelector('svg');byId={};
  root.querySelectorAll('*').forEach(el=>{const id=idOf(el);if(id&&!byId[id]&&!el.closest('.prov-hit')){byId[id]=el;el.classList.add('prov-hit');el.dataset.pid=id}});
  const n=Object.keys(byId).length;
  Object.entries(byId).forEach(([id,el])=>{
   el.addEventListener('pointerenter',()=>label(id));
   el.addEventListener('click',()=>pick(id));});
  ready=true;$('mapNote').textContent=n===31||n===32?'یک استان را لمس کن.':`فقط ${fa(n)} استان از روی فایل SVG شناسایی شد؛ شناسه یا نام مسیرها در فایل را بررسی کن.`;
 }catch(e){box.innerHTML=`<div class="detail-section"><h3>فایل نقشه هنوز اضافه نشده</h3><p class="media-note">فایل SVG معتبر ۳۱ استان را با نام <b>iran-provinces.svg</b> در پوشه <b>web/assets</b> بگذار. هر مسیر (path) باید id یا نام استان (فارسی یا انگلیسی) یا کد ISO مانند IR-14 داشته باشد. منبع‌های آزاد مناسب: amCharts (CC BY 4.0، با ذکر نام) یا مخزن‌های MIT در GitHub. مرز استان‌ها را خودم نمی‌کشم تا نقشهٔ نادقیق نشان داده نشود.</p></div>`}}
function label(id){const p=provs.find(x=>x.id===id);if(p)$('mapNote').textContent=`${p.name} · مرکز: ${p.capital}`;
 document.querySelectorAll('.prov-hit.hot').forEach(e=>e.classList.remove('hot'));byId[id]&&byId[id].classList.add('hot')}
function pick(id){label(id);document.querySelectorAll('.prov-hit.sel').forEach(e=>e.classList.remove('sel'));byId[id]&&byId[id].classList.add('sel');ask(id)}
function ask(id){const p=provs.find(x=>x.id===id);if(!p)return;$('cfTitle').textContent=`استان ${p.name}`;$('cfText').textContent='آیا مطمئن هستید می‌خواهید وارد شوید؟';
 $('cfYes').onclick=()=>{$('confirmOverlay').classList.add('hidden');play(id);App.openProvince(id)};$('cfNo').onclick=()=>$('confirmOverlay').classList.add('hidden');$('confirmOverlay').classList.remove('hidden')}
function play(id){
 const list=music[id]||[],t=list.find(x=>x&&x.url),f=list[0],p=provs.find(x=>x.id===id);
 if(audio)audio.pause();
 const box=$('miniPlayer'),title=$('mpText'),close=$('mpClose');
 const oldFrame=$('mpVideo');if(oldFrame)oldFrame.remove();
 cur=id;
 if(t&&t.url){
  if(!audio){
   audio=new Audio();
   audio.controls=true;
   audio.preload='metadata';
   audio.playsInline=true;
   audio.style.cssText='display:block;width:100%;max-width:100%;height:38px;flex:1 1 100%;min-width:0';
   audio.onended=()=>stop();
   audio.onerror=()=>{const code=audio.error?audio.error.code:0;App.toast(code===4?'مرورگر فرمت این فایل را نمی‌شناسد.':'فایل موسیقی بارگذاری نشد؛ اتصال یا مسیر فایل را بررسی کن.');};
   box.insertBefore(audio,close);
  }
  audio.pause();
  const relativePath=String(t.url).split('/').filter(Boolean).join('/');
  const sourceUrl=new URL(relativePath,ASSET_ROOT).href;
  audio.removeAttribute('src');
  audio.src=sourceUrl;
  audio.load();
  title.textContent='🎵 '+(t.title||('موسیقی محلی '+(p?p.name:'')))+(t.artist?' · '+t.artist:'')+(p?' · '+p.name:'');
  title.style.flex='1 1 100%';box.style.flexWrap='wrap';close.style.alignSelf='flex-start';
  box.classList.remove('hidden');
  const playRequest=audio.play();
  if(playRequest&&typeof playRequest.catch==='function'){
   playRequest.catch(error=>{
    const reason=error&&error.name==='NotAllowedError'
     ? 'برای شروع پخش، دکمهٔ ▶ روی پخش‌کننده را لمس کن.'
     : 'پخش فایل انجام نشد؛ مسیر فایل یا فرمت MP3 را بررسی می‌کنیم.';
    App.toast(reason);
   });
  }
  return;
 }
 if(audio){audio.pause();audio.removeAttribute('src');audio.load()}
 title.textContent=f&&f.title
  ? '🎵 '+f.title+' — نسخهٔ آفلاین این استان هنوز در پروژه موجود نیست.'
  : '🎵 برای '+(p?p.name:'این استان')+' هنوز فایل موسیقی آفلاین ثبت نشده است.';
 title.style.flex='1 1 auto';box.style.flexWrap='nowrap';close.style.alignSelf='center';
 box.classList.remove('hidden');
}
function stop(){
 if(audio)audio.pause();
 const frame=$('mpVideo');if(frame)frame.remove();
 $('miniPlayer').classList.add('hidden');cur=null;
}
$('mpClose').onclick=stop;
function refresh(){const seen=Store.get().seenP;Object.entries(byId).forEach(([id,el])=>el.classList.toggle('seen',seen.includes(id)));if(ready)$('mapNote').textContent='یک استان را لمس کن؛ استان‌های دیده‌شده روشن‌ترند.'}
window.MapUI={load,play,stop,refresh};
})();
