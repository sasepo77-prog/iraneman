/* بازار املاک ایران؛ داده‌های ساختاریافته و کارت‌های تصویری نمودا */
(function(){
'use strict';
const API='https://api.nemuda.com/api/market';
const SITE='https://nemuda.com';
const $=id=>document.getElementById(id);
const fmt=new Intl.NumberFormat('fa-IR',{maximumFractionDigits:0});
const state={meta:null,provinces:[],cities:[],districts:[],province:null,city:null,district:null,filters:{},busy:false};
const labels={
 area:{lt60:'کمتر از ۶۰ متر', '60-80':'۶۰ تا ۸۰ متر','80-100':'۸۰ تا ۱۰۰ متر','100-150':'۱۰۰ تا ۱۵۰ متر',gte150:'۱۵۰ متر و بیشتر',lt100:'کمتر از ۱۰۰ متر','150-250':'۱۵۰ تا ۲۵۰ متر',gte250:'۲۵۰ متر و بیشتر',lt250:'کمتر از ۲۵۰ متر','250-500':'۲۵۰ تا ۵۰۰ متر','500-1000':'۵۰۰ تا ۱۰۰۰ متر','1000-10000':'۱۰۰۰ تا ۱۰٬۰۰۰ متر',gte10000:'۱۰٬۰۰۰ متر و بیشتر',lt20:'کمتر از ۲۰ متر','20-40':'۲۰ تا ۴۰ متر','40-80':'۴۰ تا ۸۰ متر',gte80:'۸۰ متر و بیشتر'},
 rooms:{'1':'یک‌خوابه','2':'دوخوابه', '3plus':'سه‌خوابه و بیشتر'},
 age:{new:'نوساز',mid:'میان‌سال',old:'قدیمی'},
 parking:{yes:'دارای پارکینگ',no:'بدون پارکینگ'},
 elevator:{yes:'دارای آسانسور',no:'بدون آسانسور'},
 land:{lt150:'کمتر از ۱۵۰ متر','150-300':'۱۵۰ تا ۳۰۰ متر','300-500':'۳۰۰ تا ۵۰۰ متر',gte500:'۵۰۰ متر و بیشتر'},
 ownership:{full:'مالکیت کامل',goodwill:'سرقفلی'},
 location:{street:'خیابان',mall:'مرکز خرید',bazaar:'بازار',alley:'کوچه'},
 use:{residential:'مسکونی',garden:'باغ',farm:'کشاورزی',commercial:'تجاری'},
 pool:{yes:'دارای استخر',no:'بدون استخر'}
};
const facetConfig={
 sell:{
  apartment:['area','rooms','age','parking','elevator'],
  house:['area','land','age'],
  land:['area','use'],
  shop:['area','ownership','location'],
  office:['area','age','parking']
 },
 rent:{
  apartment:['area','rooms','age','parking','elevator'],
  house:['area','land','age'],
  shop:['area','location'],
  office:['area','age','parking']
 },
 stay:{apartment:['rooms'],house:['rooms','pool']}
};
const kindNames={apartment:'آپارتمان',house:'خانه و ویلا',land:'زمین',shop:'مغازه',office:'دفتر کار'};
const dealNames={sell:'خرید و فروش',rent:'رهن و اجاره',stay:'اجاره روزانه'};
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const idOf=p=>Number(p?.placeId??p?.id??p?.place_id)||0;
const slugOf=p=>String(p?.slug??p?.pathSlug??p?.urlSlug??'').replace(/^\/+|\/+$/g,'');
const nameOf=p=>String(p?.nameFa??p?.name_fa??p?.name??p?.title??'ناحیه بدون نام');
const hasPrice=p=>p&&(Number.isFinite(Number(p.pricePerM2))&&p.pricePerM2!==null || Number.isFinite(Number(p.pricePerNight))&&p.pricePerNight!==null);
function unwrap(x){return x?.data!==undefined?x.data:x;}
function findObject(x,keys){
 const d=unwrap(x);
 for(const k of keys){if(d&&d[k]&&typeof d[k]==='object'&&!Array.isArray(d[k]))return d[k];}
 return d&&typeof d==='object'?d:{};
}
function findArray(x,keys){
 const d=unwrap(x);
 for(const k of keys){if(Array.isArray(d?.[k]))return d[k];}
 if(Array.isArray(d))return d;
 if(d&&typeof d==='object'){
  for(const v of Object.values(d))if(Array.isArray(v)&&v.some(z=>z&&typeof z==='object'&&(idOf(z)||z.nameFa||z.name)))return v;
 }
 return [];
}
async function get(path,params={}){
 const q=new URLSearchParams();
 Object.entries(params).forEach(([k,v])=>{if(v!==undefined&&v!==null&&v!=='')q.set(k,String(v));});
 const url=API+path+(q.toString()?'?'+q.toString():'');
 const res=await fetch(url,{cache:'no-store',headers:{Accept:'application/json'}});
 if(!res.ok)throw new Error('HTTP '+res.status);
 return res.json();
}
function queryParams(){
 const p={dealType:$('marketREDeal').value,propertyKind:$('marketREKind').value};
 Object.entries(state.filters).forEach(([k,v])=>{if(v)p[k]=v;});
 return p;
}
function formatMoney(v){return v===null||v===undefined||!Number.isFinite(Number(v))?'—':fmt.format(Math.round(Number(v)))+' تومان';}
function coverageText(p){
 const n=Number(p?.dataPoints)||0;
 const c=p?.coverage;
 if(c==='none'||(!hasPrice(p)&&!n))return 'برای این محدوده داده کافی منتشر نشده است';
 return (n?fmt.format(n)+' داده':'تعداد داده اعلام نشده')+(p?.windowDays?' · بازه '+fmt.format(p.windowDays)+' روزه':'');
}
function pagePath(chain){
 const parts=chain.map(slugOf).filter(Boolean);
 return parts.join('/');
}
function cardHtml(p,chain,options={}){
 const title=nameOf(p),kind=options.kind||'location',params=queryParams();
 const path=pagePath(chain),hasImage=params.dealType==='sell'&&params.propertyKind==='apartment'&&!Object.keys(state.filters).some(k=>state.filters[k]);
 const imagePath=path?'/embed/'+path+'.svg':'/embed/index.svg';
 const pageUrl=path?SITE+'/'+path:SITE+'/';
 const canImage=hasImage&&hasPrice(p)&&p.coverage!=='none';
 let metrics='';
 if(params.dealType==='stay'){
  metrics='<div class="market-re-main-price">'+formatMoney(p.pricePerNight)+' <small>برای هر شب</small></div>'+
   '<div class="market-re-metrics"><span>آخر هفته: '+formatMoney(p.weekendPricePerNight)+'</span><span>تعطیلات: '+formatMoney(p.holidayPricePerNight)+'</span><span>ظرفیت معمول: '+(p.guests?fmt.format(p.guests)+' نفر':'—')+'</span></div>';
 }else if(params.dealType==='rent'){
  metrics='<div class="market-re-main-price">'+formatMoney(p.pricePerM2)+' <small>معادل اجاره ماهانه هر مترمربع</small></div>'+
   '<div class="market-re-metrics"><span>ودیعه میانه: '+formatMoney(p.deposit)+'</span><span>اجاره ماهانه میانه: '+formatMoney(p.monthlyRent)+'</span></div>';
 }else{
  const range=p.pricePerM2Range||{};
  metrics='<div class="market-re-main-price">'+formatMoney(p.pricePerM2)+' <small>برای هر مترمربع</small></div>'+
   '<div class="market-re-metrics"><span>بازه میانی: '+formatMoney(range.low)+' تا '+formatMoney(range.high)+'</span><span>قیمت کل نمونه: '+formatMoney(p.priceTotal)+'</span><span>متراژ نمونه: '+(p.areaM2?fmt.format(p.areaM2)+' مترمربع':'—')+'</span></div>';
  if(p.heat?.level){
   const heat={buyers:'قدرت بیشتر خریداران','leaning-buyers':'تمایل به خریداران',balanced:'متعادل','leaning-sellers':'تمایل به فروشندگان',sellers:'قدرت بیشتر فروشندگان'};
   metrics+='<div class="market-re-heat">حال بازار: '+esc(heat[p.heat.level]||p.heat.level)+(p.heat.evidence==='thin'?' · برآورد با شواهد محدود':'')+'</div>';
  }
 }
 const img=canImage?'<div class="market-re-image-frame"><img class="market-re-image" loading="lazy" referrerpolicy="no-referrer" src="'+esc(SITE+imagePath)+'" alt="'+esc('کارت تصویری قیمت املاک '+title)+'"><div class="market-re-image-fallback" hidden>کارت تصویری این محدوده در دسترس نیست؛ اطلاعات عددی زیر معتبر است.</div></div>':'';
 const meta='<div class="market-re-meta">'+esc(coverageText(p))+' · تاریخ داده: '+esc(p.asOf||p.asOfDate||'نامشخص')+'</div>';
 const source='<a class="market-re-source" href="'+esc(pageUrl)+'" target="_blank" rel="noopener noreferrer">منبع عدد و روش محاسبه: نمودا ↗</a>';
 const action=options.selectable&&idOf(p)?'<button class="market-re-select" type="button" data-re-id="'+idOf(p)+'" data-re-kind="'+esc(kind)+'" aria-label="نمایش '+esc(title)+'">مشاهده '+(kind==='province'?'شهرها':kind==='city'?'محله‌ها':'این محدوده')+' ←</button>':'';
 return '<article class="market-re-card">'+
  (img||'')+
  '<div class="market-re-card-body"><h4>'+esc(title)+'</h4>'+metrics+meta+source+action+'</div></article>';
}
function showStatus(msg){$('marketREStatus').textContent=msg;}
function canSearch(){return !!$('marketREDeal').value&&!!$('marketREKind').value&&!!$('marketREProvince').value;}
function showSelectionPrompt(){
 $('marketREResults').innerHTML='<div class="market-empty">برای مشاهده قیمت‌ها، ابتدا نوع معامله، نوع ملک و استان را انتخاب کنید. سپس در صورت نیاز شهر و محله و فیلترهای موردنظر را مشخص کنید.</div>';
 $('marketRECrumb').textContent='پس از انتخاب استان، مسیر جغرافیایی نمایش داده می‌شود';
 showStatus('منتظر انتخاب نوع معامله، نوع ملک و استان');
}
function showLoading(msg){$('marketREResults').innerHTML='<div class="market-loading">'+esc(msg)+'</div>';}
function setSelect(el,items,placeholder,selected){
 el.innerHTML='<option value="">'+esc(placeholder)+'</option>'+items.map(x=>'<option value="'+idOf(x)+'" '+(idOf(x)===Number(selected)?'selected':'')+'>'+esc(nameOf(x))+'</option>').join('');
 el.disabled=!items.length;
}
function buildFacets(){
 const deal=$('marketREDeal').value,kind=$('marketREKind').value;
 const allowed=facetConfig[deal]?.[kind]||[];
 const metaKind=state.meta?.propertyKinds?.find(x=>x.kind===kind);
 const metaAllowed=(metaKind?.facets||[]).map(x=>x.facet);
 const fields=allowed.filter(f=>(!metaAllowed.length||metaAllowed.includes(f)||deal!=='sell'));
 const values={...state.filters};
 $('marketREFacets').innerHTML=fields.map(field=>{
  const vals=field==='area'?(kind==='apartment'?['lt60','60-80','80-100','100-150','gte150']:kind==='house'?['lt100','100-150','150-250','gte250']:kind==='land'?['lt250','250-500','500-1000','1000-10000','gte10000']:kind==='shop'?['lt20','20-40','40-80','gte80']:['lt60','60-100','100-200','gte200']):field==='land'?['lt150','150-300','300-500','gte500']:Object.keys(labels[field]||{});
  return '<label>'+esc(({area:'متراژ',rooms:'تعداد اتاق',age:'سن بنا',parking:'پارکینگ',elevator:'آسانسور',land:'مساحت زمین',ownership:'نوع مالکیت',location:'موقعیت',use:'کاربری',pool:'استخر'})[field]||field)+
   '<select data-re-facet="'+field+'"><option value="">فرقی نمی‌کند</option>'+vals.map(v=>'<option value="'+esc(v)+'" '+(values[field]===v?'selected':'')+'>'+esc(labels[field]?.[v]||v)+'</option>').join('')+'</select></label>';
 }).join('');
}
function updateBreadcrumb(){
 const parts=['کل ایران'];
 if(state.province)parts.push(nameOf(state.province));
 if(state.city)parts.push(nameOf(state.city));
 if(state.district)parts.push(nameOf(state.district));
 $('marketRECrumb').textContent=parts.join(' ← ');
}
function buildChain(place,kind){
 if(kind==='province')return [place];
 if(kind==='city')return [state.province,place].filter(Boolean);
 if(kind==='district')return [state.province,state.city,place].filter(Boolean);
 return [];
}
function renderList(items,kind,chainFor){
 if(!items.length){$('marketREResults').innerHTML='<div class="market-empty">برای این محدوده زیرمجموعه‌ای ثبت نشده است.</div>';return;}
 $('marketREResults').innerHTML=items.map(p=>cardHtml(p,chainFor(p),{kind,selectable:true})).join('');
 bindImageFallbacks();
}
function bindImageFallbacks(){
 $('marketREResults').querySelectorAll('.market-re-image').forEach(img=>img.addEventListener('error',()=>{
  img.hidden=true;const f=img.parentElement.querySelector('.market-re-image-fallback');if(f)f.hidden=false;
 },{once:true}));
}
function bindCards(){
 $('marketREResults').addEventListener('click',e=>{
  const b=e.target.closest('[data-re-id]');if(!b)return;
  const id=Number(b.dataset.reId),kind=b.dataset.reKind;
  if(kind==='province'){
   state.province=state.provinces.find(x=>idOf(x)===id)||{placeId:id,nameFa:b.closest('.market-re-card').querySelector('h4')?.textContent};
   state.city=state.district=null;state.cities=[];state.districts=[];
   setSelect($('marketREProvince'),state.provinces,'انتخاب استان',id);
   setSelect($('marketRECity'),[],'ابتدا استان را انتخاب کنید');
   setSelect($('marketREDistrict'),[],'ابتدا شهر را انتخاب کنید');
   loadLevel();
  }else if(kind==='city'){
   state.city=state.cities.find(x=>idOf(x)===id)||{placeId:id,nameFa:b.closest('.market-re-card').querySelector('h4')?.textContent};
   state.district=null;state.districts=[];
   setSelect($('marketRECity'),state.cities,'انتخاب شهر',id);
   setSelect($('marketREDistrict'),[],'در حال دریافت محله‌ها…');
   loadLevel();
  }else if(kind==='district'){
   state.district=state.districts.find(x=>idOf(x)===id)||{placeId:id,nameFa:b.closest('.market-re-card').querySelector('h4')?.textContent};
   setSelect($('marketREDistrict'),state.districts,'انتخاب محله',id);
   loadLevel();
  }
 });
}
async function loadMeta(){
 const m=await get('/meta');
 state.meta=unwrap(m);
 const kindSel=$('marketREKind');
 const supported=(state.meta.propertyKinds||[]).map(x=>x.kind);
 if(supported.length){
  const current=kindSel.value||'apartment';
  kindSel.innerHTML=supported.map(k=>'<option value="'+esc(k)+'">'+esc(kindNames[k]||k)+'</option>').join('');
  kindSel.value=supported.includes(current)?current:'apartment';
 }
 buildFacets();
}
async function loadSummary(){
 const data=unwrap(await get('/real-estate/summary'));
 state.provinces=Array.isArray(data.provinces)?data.provinces:[];
 setSelect($('marketREProvince'),state.provinces,'انتخاب استان');
 setSelect($('marketRECity'),[],'ابتدا استان را انتخاب کنید');
 setSelect($('marketREDistrict'),[],'ابتدا شهر را انتخاب کنید');
}
async function loadChildren(place,kind){
 const p=queryParams();
 const data=unwrap(await get('/real-estate/places/'+idOf(place)+'/children',p));
 return findArray(data,['children','places','items','results','districts','cities']);
}
async function loadPlace(place){
 const data=unwrap(await get('/real-estate/places/'+idOf(place),queryParams()));
 return findObject(data,['place','location','result']);
}
async function loadLevel(){
 if(!canSearch()){showSelectionPrompt();return;}
 if(state.busy)return;
 state.busy=true;showLoading('در حال دریافت داده‌های بازار املاک…');
 try{
  if(!state.province){await loadSummary();return;}
  if(!state.city){
   const provinceData=await loadPlace(state.province);
   state.province=provinceData;
   const children=await loadChildren(state.province,'province');
   state.cities=children;
   setSelect($('marketRECity'),children,'انتخاب شهر');
   setSelect($('marketREDistrict'),[],'ابتدا شهر را انتخاب کنید');
   const head=cardHtml(provinceData,[provinceData],{kind:'province'});
   $('marketREResults').innerHTML=head+'<div class="market-re-subheading">شهرهای استان · '+fmt.format(children.length)+' مورد</div>'+children.map(x=>cardHtml(x,[state.province,x],{kind:'city',selectable:true})).join('');
   bindImageFallbacks();updateBreadcrumb();
   showStatus('استان '+nameOf(state.province)+' · '+fmt.format(children.length)+' شهر/محدوده');
   return;
  }
  if(!state.district){
   const cityData=await loadPlace(state.city);
   state.city=cityData;
   const children=await loadChildren(state.city,'city');
   state.districts=children;
   setSelect($('marketREDistrict'),children,'انتخاب محله');
   const chain=[state.province,state.city];
   const head=cardHtml(cityData,chain,{kind:'city'});
   $('marketREResults').innerHTML=head+'<div class="market-re-subheading">محله‌های شهر · '+fmt.format(children.length)+' مورد</div>'+children.map(x=>cardHtml(x,[...chain,x],{kind:'district',selectable:true})).join('');
   bindImageFallbacks();updateBreadcrumb();
   showStatus('شهر '+nameOf(state.city)+' · '+fmt.format(children.length)+' محله/محدوده');
   return;
  }
  const districtData=await loadPlace(state.district);
  state.district=districtData;
  $('marketREResults').innerHTML=cardHtml(districtData,[state.province,state.city,state.district],{kind:'district'});
  bindImageFallbacks();updateBreadcrumb();
  showStatus('نمایش داده‌های '+nameOf(state.district));
 }catch(e){
  showLoading('دریافت اطلاعات این محدوده ممکن نشد. اتصال اینترنت یا پاسخ منبع را بررسی و دوباره تلاش کنید.');
  showStatus('خطا در دریافت داده‌های بازار املاک: '+e.message);
  console.warn('Iraneman real estate:',e);
 }finally{state.busy=false;}
}
function resetUnsupported(){
 const deal=$('marketREDeal').value,kind=$('marketREKind').value;
 if(!facetConfig[deal]?.[kind])$('marketREKind').value='apartment';
 state.filters={};
 buildFacets();
}
function refreshCurrent(){
 state.filters={};
 buildFacets();
 if(!canSearch()){showSelectionPrompt();return;}
 loadLevel();
}
function init(){
 if(!$('marketREResults')||$('marketREResults').dataset.bound)return;
 $('marketREResults').dataset.bound='1';
 bindCards();
 $('marketREProvince').addEventListener('change',()=>{
  const id=Number($('marketREProvince').value);
  state.province=state.provinces.find(x=>idOf(x)===id)||null;state.city=state.district=null;state.cities=[];state.districts=[];
  setSelect($('marketRECity'),[],'ابتدا استان را انتخاب کنید');setSelect($('marketREDistrict'),[],'ابتدا شهر را انتخاب کنید');if(canSearch())loadLevel();else showSelectionPrompt();
 });
 $('marketRECity').addEventListener('change',()=>{
  const id=Number($('marketRECity').value);
  state.city=state.cities.find(x=>idOf(x)===id)||null;state.district=null;state.districts=[];
  setSelect($('marketREDistrict'),[],'در حال دریافت محله‌ها…');loadLevel();
 });
 $('marketREDistrict').addEventListener('change',()=>{
  const id=Number($('marketREDistrict').value);
  state.district=state.districts.find(x=>idOf(x)===id)||null;loadLevel();
 });
 $('marketREDeal').addEventListener('change',()=>{resetUnsupported();buildFacets();if(canSearch())loadLevel();else showSelectionPrompt();});
 $('marketREKind').addEventListener('change',()=>{resetUnsupported();buildFacets();if(canSearch())loadLevel();else showSelectionPrompt();});
 $('marketREFacets').addEventListener('change',e=>{
  const s=e.target.closest('[data-re-facet]');if(!s)return;
  if(s.value)state.filters[s.dataset.reFacet]=s.value;else delete state.filters[s.dataset.reFacet];
  loadLevel();
 });
 $('marketRERefresh').addEventListener('click',refreshCurrent);
 (async()=>{try{await loadMeta();await loadSummary();buildFacets();showSelectionPrompt();}catch(e){showLoading('آغاز بازار املاک ناموفق بود.');showStatus('خطا در دریافت تنظیمات بازار املاک.');console.warn(e);}})();
}
if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',init);else init();
})();