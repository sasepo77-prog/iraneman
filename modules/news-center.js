(function(){'use strict';
const endpoint="https://zadjawdzjuzhkfhmcpyb.supabase.co/functions/v1/iraneman-news";
const $=id=>document.getElementById(id);
let items=[],sources=[],activeCategory='همه',lastFetch=0,loading=false;
const categories=['همه','سیاست','اقتصاد','جامعه','ورزش','فناوری','فرهنگ','استان‌ها','عمومی'];
const esc=s=>String(s||'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
function date(v){if(!v)return 'زمان انتشار در خوراک ثبت نشده';const d=new Date(v);if(!Number.isFinite(d.getTime()))return 'زمان انتشار نامشخص';return new Intl.DateTimeFormat('fa-IR',{dateStyle:'medium',timeStyle:'short'}).format(d)}
function filteredItems(){
 const query=($('newsSearch')?.value||'').trim().toLocaleLowerCase('fa');
 const source=$('newsSourceFilter')?.value||'all',days=Number($('newsDateFilter')?.value||7);
 const cutoff=days?Date.now()-days*86400000:0;
 return items.filter(x=>{
  if(activeCategory!=='همه'&&x.category!==activeCategory)return false;
  if(source!=='all'&&x.sourceId!==source)return false;
  if(cutoff&&x.publishedAt&&Date.parse(x.publishedAt)<cutoff)return false;
  if(cutoff&&!x.publishedAt)return false;
  if(query&&!((x.title||'')+' '+(x.summary||'')+' '+(x.source||'')).toLocaleLowerCase('fa').includes(query))return false;
  return true;
 });
}
function renderSources(){
 const select=$('newsSourceFilter');
 if(select){const old=select.value||'all';select.innerHTML='<option value="all">همه رسانه‌ها</option>'+sources.map(s=>'<option value="'+esc(s.sourceId)+'">'+esc(s.name)+'</option>').join('');select.value=[...select.options].some(o=>o.value===old)?old:'all'}
 const list=$('newsSourceHealthList');if(!list)return;
 const ok=sources.filter(s=>s.ok).length;
 $('newsSourceHealthCount').textContent=ok+' از '+sources.length+' فعال';
 list.innerHTML=sources.map(s=>'<div class="news-source-health-row"><strong>'+esc(s.name)+'</strong><small class="'+(s.ok?'ok':'fail')+'">'+(s.ok?'فعال · '+Number(s.count||0).toLocaleString('fa-IR')+' خبر':'ناموفق · '+esc(s.error||'خطای دریافت'))+(s.durationMs?' · '+Number(s.durationMs).toLocaleString('fa-IR')+'ms':'')+'</small></div>').join('');
}
function render(){
 const cats=$('newsCategories'),list=$('newsList');if(!cats||!list)return;
 cats.innerHTML=categories.map(c=>'<button type="button" class="news-filter'+(activeCategory===c?' active':'')+'" data-news-cat="'+esc(c)+'">'+esc(c)+'</button>').join('');
 const filtered=filteredItems();
 $('newsCount').textContent=new Intl.NumberFormat('fa-IR').format(filtered.length)+' خبر';
 $('newsUpdated').textContent=lastFetch?'آخرین دریافت: '+date(lastFetch):'در انتظار دریافت خبرها';
 if(!filtered.length){list.innerHTML='<div class="news-empty"><span>📰</span><strong>خبری با این فیلتر پیدا نشد</strong><small>بازه زمانی، رسانه یا عبارت جست‌وجو را تغییر بده.</small></div>';return}
 list.innerHTML=filtered.map(x=>'<article class="news-item">'+(x.imageUrl?'<div class="news-item-image"><img src="'+esc(x.imageUrl)+'" alt="تصویر خبر: '+esc(x.title)+'" loading="lazy" decoding="async" referrerpolicy="no-referrer" onerror="this.hidden=true;this.nextElementSibling.hidden=false"><div class="news-item-image-fallback" hidden>📰 تصویر خبر در دسترس نیست</div></div>':'<div class="news-item-image-fallback">📰 تصویر خبر در خوراک رسانه موجود نیست</div>')+'<div class="news-item-content"><div class="news-item-top"><span class="news-category">'+esc(x.category||'عمومی')+'</span><span class="news-time">'+esc(date(x.publishedAt))+'</span></div><h3>'+esc(x.title)+'</h3>'+(x.summary?'<p>'+esc(x.summary)+'</p>':'')+'<div class="news-item-footer"><span class="news-source"><i></i>'+esc(x.source)+'</span><a href="'+esc(x.url)+'" class="news-open-source" target="_blank" rel="noopener noreferrer">متن کامل خبر <b>↗</b></a></div></div></article>').join('');
}
async function load(force){
 if(loading)return;
 if(!force&&items.length&&Date.now()-lastFetch<120000){render();return}
 loading=true;const status=$('newsStatus');if(status)status.textContent='در حال دریافت خبرها و همگام‌سازی آرشیو رسانه‌ها…';
 try{
  const response=await fetch(endpoint+'?t='+Date.now(),{headers:{Accept:'application/json'},cache:'no-store'});
  if(!response.ok)throw new Error('HTTP '+response.status);
  const data=await response.json();items=Array.isArray(data.items)?data.items:[];sources=Array.isArray(data.sources)?data.sources:[];
  lastFetch=Date.parse(data.fetchedAt)||Date.now();renderSources();
  const fresh=sources.filter(s=>s.ok&&s.count>0).length,archive=data.archive||{};
  if(status)status.textContent=items.length+' خبر در آرشیو؛ '+fresh+' رسانه از '+sources.length+' رسانه در این نوبت خبر معتبر فرستادند'+(archive.enabled?'؛ آرشیو پایدار فعال است.':'؛ آرشیو پایدار موقتاً در دسترس نیست.');
  render();
 }catch(e){
  if(status)status.textContent=items.length?'اتصال به‌روزرسانی برقرار نشد؛ خبرهای قبلی حفظ شده‌اند.':'دریافت خبرها ناموفق بود. اتصال اینترنت را بررسی و دوباره تلاش کن.';
  if(!items.length)$('newsList').innerHTML='<div class="news-empty"><span>📡</span><strong>اتصال به منابع خبری برقرار نشد</strong><small>ممکن است خوراک رسانه‌ها موقتاً در دسترس نباشد.</small><button class="primary-btn" id="newsRetry">تلاش دوباره</button></div>';
 }finally{loading=false}
}
function init(){
 const root=$('newsView');if(!root)return;
 root.addEventListener('click',e=>{const b=e.target.closest('[data-news-cat]');if(b){activeCategory=b.dataset.newsCat;render();return}if(e.target.closest('#newsRetry'))load(true)});
 $('newsRefresh')?.addEventListener('click',()=>load(true));
 $('newsSearch')?.addEventListener('input',render);
 $('newsSourceFilter')?.addEventListener('change',render);
 $('newsDateFilter')?.addEventListener('change',render);
 window.NewsCenter={load,refresh:()=>load(true)};
}
if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',init,{once:true});else init();
})();