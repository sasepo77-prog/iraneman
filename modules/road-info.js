/* اتصال نقشه SVG استان‌ها به موتور داده‌های رسمی سامانه ۱۴۱ */
(function(){
'use strict';
const ENDPOINT='https://zadjawdzjuzhkfhmcpyb.supabase.co/functions/v1/iraneman-141-probe';
const ISO={'01':'east-azarbaijan','02':'west-azarbaijan','03':'ardabil','04':'isfahan','05':'ilam','06':'bushehr','07':'tehran','08':'chaharmahal','10':'khuzestan','11':'zanjan','12':'semnan','13':'sistan-baluchestan','14':'fars','15':'kerman','16':'kurdistan','17':'kermanshah','18':'kohgiluyeh','19':'gilan','20':'lorestan','21':'mazandaran','22':'markazi','23':'hormozgan','24':'hamadan','25':'yazd','26':'qom','27':'golestan','28':'qazvin','29':'south-khorasan','30':'razavi-khorasan','31':'north-khorasan','32':'alborz'};
const $=id=>document.getElementById(id);
const norm=s=>String(s||'').replace(/[يى]/g,'ی').replace(/ك/g,'ک').replace(/[\u064B-\u065F\u0670]/g,'').replace(/[\u200c\u200f\u200e]/g,' ').replace(/[ـ]/g,'').replace(/[۰-۹]/g,d=>String('۰۱۲۳۴۵۶۷۸۹'.indexOf(d))).replace(/[٠-٩]/g,d=>String('٠١٢٣٤٥٦٧٨٩'.indexOf(d))).replace(/[()\[\]،,؛;ــ]/g,' ').replace(/\s+/g,' ').trim().toLocaleLowerCase('fa');
const esc=s=>String(s==null||s===''?'اعلام نشده':s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const fa=n=>Number(n||0).toLocaleString('fa-IR');
let loaded=false,busy=false,svgRoot=null,provinceRows=[],statusRows=[],selectedKey=null,lastPayload=null;
function fmtDate(v){if(!v)return 'اعلام نشده';const d=new Date(String(v).replace(' ','T')+( /(?:Z|[+\-]\d\d:\d\d)$/.test(String(v))?'':'+03:30'));return Number.isNaN(d.getTime())?String(v):new Intl.DateTimeFormat('fa-IR',{dateStyle:'medium',timeStyle:'short',timeZone:'Asia/Tehran'}).format(d)}
function statusLabel(s){return s==='confirmed_active'?'انسداد تأییدشده':s==='possibly_active'?'احتمال انسداد · نیازمند تأیید':s==='unknown'?'نیازمند تأیید':s==='expired'?'پایان‌یافته':s==='scheduled'?'زمان‌بندی‌شده':'محدودیت غیرانسدادی'}
function buildMap(text){
 const doc=new DOMParser().parseFromString(text,'image/svg+xml');if(doc.querySelector('parsererror')||doc.documentElement.nodeName!=='svg')throw Error('نقشه SVG معتبر نیست.');
 const svg=doc.documentElement;svg.querySelectorAll('script,foreignObject').forEach(n=>n.remove());svg.querySelectorAll('*').forEach(el=>[...el.attributes].forEach(a=>{if(/^on/i.test(a.name))el.removeAttribute(a.name)}));
 if(!svg.getAttribute('viewBox')){const w=svg.getAttribute('width'),h=svg.getAttribute('height');if(w&&h)svg.setAttribute('viewBox','0 0 '+parseFloat(w)+' '+parseFloat(h))}
 svg.removeAttribute('width');svg.removeAttribute('height');svg.setAttribute('class','iran-svg road-iran-svg');
 const box=$('roadInfoMap');box.innerHTML='';box.appendChild(document.importNode(svg,true));svgRoot=box.querySelector('svg');
 svgRoot.querySelectorAll('[id]').forEach(el=>{const m=el.id.match(/^IR-(\d{2})$/);if(!m||!ISO[m[1]])return;el.dataset.provinceSlug=ISO[m[1]];el.classList.add('prov-hit');el.setAttribute('role','button');el.setAttribute('tabindex','0');el.addEventListener('click',()=>selectBySlug(ISO[m[1]]));el.addEventListener('keydown',e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();selectBySlug(ISO[m[1]])}})});
}
function selectBySlug(slug){const p=provinceRows.find(x=>x.id===slug);if(!p)return;const row=statusRows.find(x=>norm(x.province)===norm(p.name));if(!row)return;selectedKey=row.normalizedProvince;renderSelected(row);paintMap()}
function paintMap(){
 if(!svgRoot)return;
 svgRoot.querySelectorAll('[data-province-slug]').forEach(el=>{
  const p=provinceRows.find(x=>x.id===el.dataset.provinceSlug),row=p&&statusRows.find(x=>norm(x.province)===norm(p.name));
  el.classList.remove('road-red','road-gray','road-green','road-selected');
  el.classList.add('road-'+(row&&['red','gray','green'].includes(row.svgColor)?row.svgColor:'gray'));
  if(row&&row.normalizedProvince===selectedKey)el.classList.add('road-selected');
  if(p&&row)el.setAttribute('aria-label',p.name+'؛ '+(row.svgColor==='red'?'انسداد تأییدشده':row.svgColor==='gray'?'نیازمند بررسی':'بدون انسداد ثبت‌شده در داده دریافتی'));
 });
}
function renderStats(summary){$('roadInfoStats').innerHTML=[['قرمز',summary?.red,'انسداد تأییدشده'],['خاکستری',summary?.gray,'نیازمند بررسی'],['سبز',summary?.green,'بدون انسداد ثبت‌شده']].map(x=>'<div class="road-stat"><strong>'+fa(x[1])+'</strong><small>'+x[0]+' · '+x[2]+'</small></div>').join('')}
function recordCard(r){
 const confirmed=r.status==='confirmed_active',badge=confirmed?'confirmed':'uncertain';
 const alt=r.alternativeRoute||r.alternative_route||r.detourRoute||'اعلام نشده در داده دریافتی ۱۴۱';
 const mismatch=r.road&&r.text&&!norm(r.text).includes(norm(r.road))?'نام مسیر در فیلد ساختاریافته با متن خبر ممکن است متفاوت باشد؛ متن خام خبر را نیز بررسی کنید.':'';
 return '<article class="road-record-card"><div class="road-record-title"><strong>'+esc(r.road||'مسیر نامشخص')+'</strong><span class="road-record-badge '+badge+'">'+statusLabel(r.status)+'</span></div><div class="road-record-grid">'+
 field('جهت حرکت',r.direction)+field('علت اعلام‌شده',r.cause)+field('تاریخ شروع',fmtDate(r.startDateTime))+field('تاریخ پایان',fmtDate(r.endDateTime))+
 field('مسیر جایگزین',alt)+'</div><div class="road-record-reason"><span class="road-record-label">توضیح وضعیت</span>'+esc(r.reason)+'</div>'+
 (mismatch?'<div class="road-record-reason road-record-warning">'+esc(mismatch)+'</div>':'')+
 '<div class="road-record-text"><span class="road-record-label">متن خام خبر ۱۴۱</span>'+esc(r.text)+'</div></article>';
}
function field(label,value){return '<div class="road-record-field"><small>'+label+'</small><span>'+esc(value)+'</span></div>'}
function renderSelected(row){
 const p=provinceRows.find(x=>norm(x.name)===norm(row.province));
 $('roadProvinceTitle').textContent='استان '+(p?.name||row.province);
 $('roadProvinceCount').textContent=fa(row.counts?.totalRecords||0)+' رکورد';
 const list=Array.isArray(row.closures)?row.closures:[];
 $('roadRecordList').innerHTML=list.length?list.map(recordCard).join(''):'<div class="road-record-empty">برای این استان رکورد انسداد یا مورد نیازمند تأیید در پاسخ فعلی ۱۴۱ ثبت نشده است.</div>';
}
function render(payload){
 lastPayload=payload;statusRows=Array.isArray(payload.provinceStatus)?payload.provinceStatus:[];
 renderStats(payload.summary||{});
 $('roadCheckedAt').textContent=fmtDate(payload.checkedAt);
 $('roadInfoStatus').textContent=payload.mapReady?'دریافت کامل داده‌ها از ۱۴۱ · '+fa(payload.sources?.provinces?.count)+' استان · '+fa(payload.sources?.restrictions?.count)+' رکورد · زمان بررسی '+fmtDate(payload.checkedAt):'داده ناقص یا نامطمئن است؛ استان‌ها با احتیاط خاکستری نمایش داده می‌شوند. '+(payload.sources?.restrictions?.error||payload.sources?.provinces?.error||'');
 paintMap();
 if(selectedKey){const row=statusRows.find(x=>x.normalizedProvince===selectedKey);if(row)renderSelected(row)}
}
async function fetchData(){
 if(busy)return;busy=true;$('roadInfoRefresh').disabled=true;$('roadInfoStatus').textContent='در حال دریافت آخرین داده‌های سامانه ۱۴۱…';
 try{const res=await fetch(ENDPOINT,{method:'GET',headers:{Accept:'application/json'},cache:'no-store'});if(!res.ok)throw Error('HTTP '+res.status);const payload=await res.json();if(!payload||!Array.isArray(payload.provinceStatus))throw Error('ساختار پاسخ موتور ۱۴۱ معتبر نیست.');render(payload)}
 catch(e){$('roadInfoStatus').textContent='دریافت اطلاعات راه‌ها ناموفق بود: '+(e?.message||String(e))+' · برای تلاش دوباره، دکمه به‌روزرسانی را بزنید.';if(!lastPayload){renderStats({red:0,gray:31,green:0});if(svgRoot){svgRoot.querySelectorAll('[data-province-slug]').forEach(el=>el.classList.add('road-gray'))}}}
 finally{busy=false;$('roadInfoRefresh').disabled=false}
}
async function load(){
 if(!loaded){$('roadInfoStatus').textContent='در حال بارگذاری نقشه استان‌ها…';try{const [pv,sv]=await Promise.all([fetch('data/provinces.json').then(r=>{if(!r.ok)throw Error('فهرست استان‌ها دریافت نشد');return r.json()}),fetch('assets/iran-provinces.svg').then(r=>{if(!r.ok)throw Error('نقشه SVG دریافت نشد');return r.text()})]);provinceRows=pv;buildMap(sv);loaded=true}catch(e){$('roadInfoStatus').textContent='بارگذاری نقشه ناموفق بود: '+e.message;return}}
 await fetchData();
}
function init(){const b=$('roadInfoRefresh');if(b)b.addEventListener('click',fetchData)}
if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',init);else init();
window.RoadInfo={load,refresh:fetchData};
})();
