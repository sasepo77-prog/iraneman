/* هسته برنامه: ناوبری، استان‌ها، دانشنامه، پروفایل. داده‌ها از data/*.json بارگذاری می‌شوند. */
(function(){
let provinces=[],wiki=[],badges=[],wikiLoaded=false,wikiPromise=null,region='همه',wikiCat='همه',wikiShown=40,curProv=null,curWiki=null,view='home',lvl=0,cat='';
const S=()=>Store.get();
const NAV={home:'home',education:'education',detail:'map',map:'map',wiki:'wiki',wikiDetail:'wiki',battle:'battle',profile:'profile'};
const AV=['🧭','🦅','🦁','🌹','🏔️','📜','🕌','🐎'];
const getJ=async f=>{const r=await fetch('data/'+f);if(!r.ok)throw new Error(f);return r.json()};
const WIKI_IMAGE_CACHE_KEY='iraneman_wiki_images_v2';
const imageCache=(()=>{try{return JSON.parse(localStorage.getItem(WIKI_IMAGE_CACHE_KEY)||'{}')}catch(_){return {}}})();
const escAttr=s=>esc(String(s||''));
function isTemplateText(s){
 const t=String(s||'').toLowerCase();
 return /curated editorial seed|سطح اطمینان تدوین.?کنندگان|این مدخل بر پایه فهرست پژوهشی|رابطه مکانی ثبت.?شده|پیش از معرفی عنصر|این مدخل خلاصه پژوهشی است|نوع ثبت.?شده:/.test(t);
}
function visibleWikiText(e){
 const intro=isTemplateText(e.intro)?'':(e.intro||'');
 const body=(Array.isArray(e.body)?e.body:[]).filter(x=>!isTemplateText(x));
 const facts=(Array.isArray(e.facts)?e.facts:[]).filter(x=>!isTemplateText(x));
 return {intro,body,facts,needsEditorial:!intro&&!body.length&&!facts.length};
}
function wikiImageQuery(e){return String(e.imageQuery||e.title||'').trim();}
function wikiArticleUrl(e){
 const title=String(e.wikipediaTitle||e.title||'').trim();
 return 'https://fa.wikipedia.org/wiki/'+encodeURIComponent(title.replace(/ /g,'_'));
}
function provinceNameForWiki(loc){
 const p=provinces.find(x=>x.id===loc);
 return p?(p.name||''):'';
}
function normalizeWikiTitle(value){
 return cleanWikiText(String(value||'').replace(/^شهر\\s+/,'').replace(/[,،]\\s*(استان|تهران|ایران).*$/,'')).replace(/_/g,' ').toLocaleLowerCase('fa');
}
async function resolveWikipediaArticle(e){
 const raw=cleanWikiText(String(e.wikipediaTitle||e.title||''));
 if(!raw)return 'https://fa.wikipedia.org/';
 const province=provinceNameForWiki(e.loc||'');
 const cityLike=/^شهر\\s/.test(raw)||/شهرها و جغرافیای انسانی/.test(e.cat||'');
 const base=cleanWikiText(raw.replace(/^شهر\\s+/,'').replace(/[,،]\\s*(استان|تهران|ایران).*$/,''));
 const makeUrl=title=>'https://fa.wikipedia.org/wiki/'+encodeURIComponent(String(title||base).replace(/ /g,'_'));
 const norm=normalizeWikiTitle(base);
 // اول عنوان دقیق را در خود API ویکی‌پدیا بررسی می‌کنیم؛ متن خلاصه مقاله
 // نباید باعث انتخاب اشتباه صفحه عمومی استان شود.
 try{
  const exactUrl='https://fa.wikipedia.org/w/api.php?action=query&titles='+encodeURIComponent(base)+'&redirects=1&prop=info&inprop=url&format=json&origin=*';
  const exactResponse=await fetch(exactUrl);
  if(exactResponse.ok){
   const exactData=await exactResponse.json();
   const pages=Object.values((exactData.query&&exactData.query.pages)||{});
   const page=pages.find(x=>!x.missing);
   if(page){
    const target=normalizeWikiTitle(page.title||'');
    const redirects=(exactData.query&&exactData.query.redirects)||[];
    const redirected=redirects.some(x=>normalizeWikiTitle(x.from)===norm);
    // تنها مقاله هم‌نام یا تغییرمسیر واقعاً هم‌نام پذیرفته می‌شود.
    if(target===norm||(!redirected&&target===normalizeWikiTitle(raw))){
     return page.fullurl||makeUrl(page.title||base);
    }
    if(redirected&&target.includes(norm))return page.fullurl||makeUrl(page.title||base);
   }
  }
 }catch(_){}
 // اگر عنوان دقیق موجود نبود، جست‌وجو را با خود عنوان انجام می‌دهیم.
 // امتیاز متن خلاصه بسیار کم است؛ شباهت عنوان معیار اصلی انتخاب است.
 const queries=[base];
 if(cityLike&&province)queries.push(base+' '+province);
 let best=null,bestScore=-1;
 for(const query of [...new Set(queries)]){
  try{
   const url='https://fa.wikipedia.org/w/api.php?action=query&list=search&srsearch='+encodeURIComponent(query)+'&srnamespace=0&srlimit=10&format=json&origin=*';
   const response=await fetch(url);if(!response.ok)continue;
   const data=await response.json();
   const hits=(data.query&&data.query.search)||[];
   for(const hit of hits){
    const title=cleanWikiText(hit.title||'');
    const titleNorm=normalizeWikiTitle(title);
    let score=0;
    if(titleNorm===norm)score=1000;
    else if(titleNorm.startsWith(norm))score=420;
    else if(titleNorm.includes(norm))score=300;
    else if(norm.includes(titleNorm)&&titleNorm.length>=norm.length*0.72)score=220;
    if(cityLike&&province&&titleNorm.includes(normalizeWikiTitle(province)))score+=35;
    if(/ابهام‌زدایی|ابهام زدایی|disambiguation/i.test(title))score-=250;
    if(/^(?:فهرست|رده:)/.test(title))score-=200;
    if(score>bestScore){bestScore=score;best=title}
   }
   if(bestScore>=1000)break;
  }catch(_){}
 }
 // نتیجه کم‌اطمینان را جایگزین عنوان اصلی نکن؛ از رفتن ناخواسته به صفحه استان جلوگیری می‌شود.
 return best&&bestScore>=300?makeUrl(best):makeUrl(base);
}
function wikiArticleLinkAttrs(e){
 return 'data-wiki-open="1" data-wiki-article-title="'+escAttr(e.wikipediaTitle||e.title||'')+'" data-wiki-article-loc="'+escAttr(e.loc||'')+'"';
}
function imagePlaceholder(e){
 const c=(e.cat||'');
 if(/طبیعت|محیط/.test(c))return '🏞️';
 if(/مذهبی|دین/.test(c))return '🕌';
 if(/ادبیات|هنر|فرهنگ/.test(c))return '🎨';
 if(/دانشمند|دانش/.test(c))return '📚';
 if(/تاریخ|میراث|باستان/.test(c))return '🏛️';
 return '🇮🇷';
}
function saveImageCache(){
 try{localStorage.setItem(WIKI_IMAGE_CACHE_KEY,JSON.stringify(imageCache))}catch(_){}
}
function cleanWikiText(s){
 return String(s||'').normalize('NFC').replace(/[\u200c\u200f\u202a-\u202e]/g,' ').replace(/\s+/g,' ').trim();
}
async function findCommonsImage(query){
 const attempts=[query,query+' Iran'];
 for(const term of attempts){
   const url='https://commons.wikimedia.org/w/api.php?action=query&generator=search&gsrsearch='+encodeURIComponent(term)+'&gsrnamespace=6&gsrlimit=12&prop=imageinfo&iiprop=url|extmetadata&iiurlwidth=900&format=json&origin=*';
   const response=await fetch(url);
   if(!response.ok)continue;
   const json=await response.json();
   const pages=Object.values((json.query&&json.query.pages)||{});
   const valid=pages.map(p=>{
     const info=(p.imageinfo||[])[0];if(!info||!info.thumburl)return null;
     const ext=(p.title||'').split('.').pop().toLowerCase();
     if(!['jpg','jpeg','png','webp'].includes(ext))return null;
     const meta=info.extmetadata||{};
     const plain=v=>cleanWikiText(String((v&&v.value)||'').replace(/<[^>]*>/g,' ').replace(/&amp;/g,'&'));
     return {url:info.thumburl,page:'https://commons.wikimedia.org/wiki/'+encodeURIComponent((p.title||'').replace(/ /g,'_')),title:p.title||'',author:plain(meta.Artist)||plain(meta.Credit)||'',license:plain(meta.LicenseShortName)||'مجوز در صفحه منبع',description:plain(meta.ImageDescription)||''};
   }).filter(Boolean);
   if(!valid.length)continue;
   const wanted=cleanWikiText(query).toLowerCase().split(' ').filter(x=>x.length>2);
   valid.sort((a,b)=>{
     const score=x=>{
       const hay=cleanWikiText(x.title+' '+x.description).toLowerCase();
       return wanted.reduce((n,t)=>n+(hay.includes(t)?3:0),0)+(hay.includes('iran')?1:0);
     };
     return score(b)-score(a);
   });
   return valid[0];
 }
 return null;
}
async function findWikipediaImage(query){
 const endpoints=['https://fa.wikipedia.org/w/api.php','https://en.wikipedia.org/w/api.php'];
 for(const endpoint of endpoints){
   try{
     const url=endpoint+'?action=query&generator=search&gsrsearch='+encodeURIComponent(query)+'&gsrlimit=1&prop=pageimages|info&piprop=thumbnail&pithumbsize=900&inprop=url&format=json&origin=*';
     const response=await fetch(url);if(!response.ok)continue;
     const json=await response.json(),page=Object.values((json.query&&json.query.pages)||{})[0];
     if(page&&page.thumbnail&&page.thumbnail.source)return {url:page.thumbnail.source,page:page.fullurl||('https://'+(endpoint.includes('fa.wikipedia')?'fa':'en')+'.wikipedia.org/wiki/'+encodeURIComponent(page.title||query).replace(/%20/g,'_')),title:page.title||query,author:'ویکی‌پدیا',license:'مجوز و شرایط استفاده در صفحه تصویر'};
   }catch(_){}
 }
 return null;
}
async function resolveWikiImage(query){
 const key=cleanWikiText(query).toLowerCase();
 if(imageCache[key]!==undefined&&imageCache[key])return imageCache[key];
 let found=null;
 try{found=await findCommonsImage(query)}catch(_){}
 if(!found)try{found=await findWikipediaImage(query)}catch(_){}
 if(found){imageCache[key]=found;saveImageCache();}
 else {delete imageCache[key];}
 return found;
}
function wireWikiImages(root){
 const nodes=[...(root||document).querySelectorAll('[data-wiki-image]')];
 const load=async node=>{
   if(node.dataset.loaded==='1')return;node.dataset.loaded='1';
   const query=node.dataset.wikiQuery||'';
   try{
     const result=await resolveWikiImage(query);
     if(!result){node.classList.add('image-missing');return}
     const img=node.querySelector('img');
     if(img){
       img.onload=()=>node.classList.add('image-ready');
       img.onerror=()=>{node.classList.remove('image-ready');node.classList.add('image-missing');};
       img.src=result.url;img.alt=node.dataset.wikiTitle||query;img.loading='lazy';
       if(img.complete&&img.naturalWidth>0)node.classList.add('image-ready');
     }
     node.dataset.imageSource=result.page||'';
     node.dataset.imageAuthor=result.author||'';
     node.dataset.imageLicense=result.license||'';
     const credit=node.querySelector('.wiki-image-credit');
     if(credit)credit.textContent=result.author?('تصویر: '+result.author):'Wikimedia';
     if(node.classList.contains('wiki-image-large')&&!node.querySelector('.wiki-image-source')){
       const source=document.createElement('a');
       source.className='wiki-image-source';source.href=result.page||'https://commons.wikimedia.org/';
       source.target='_blank';source.rel='noopener';
       source.textContent='منبع تصویر: '+(result.author||'Wikimedia')+(result.license?' · '+result.license:'');
       node.appendChild(source);
     }
   }catch(_){node.classList.add('image-missing')}
 };
 if('IntersectionObserver' in window){
   const observer=new IntersectionObserver(entries=>entries.forEach(entry=>{
     if(entry.isIntersecting){observer.unobserve(entry.target);load(entry.target)}
   }),{rootMargin:'700px'});
   nodes.forEach(n=>observer.observe(n));
 }else nodes.forEach(load);
}
function imageMarkup(e,large=false){
 const q=wikiImageQuery(e);
 return `<div class="wiki-image${large?' wiki-image-large':''}" data-wiki-image data-wiki-query="${escAttr(q)}" data-wiki-title="${escAttr(e.title)}">
   <img alt="${escAttr(e.title)}" loading="lazy" />
   <span class="wiki-image-placeholder">${imagePlaceholder(e)}</span>
   <span class="wiki-image-credit">در حال دریافت تصویر…</span>
 </div>`;
}

async function ensureWiki(){
 if(wikiLoaded)return wiki;
 if(!wikiPromise){wikiPromise=getJ('encyclopedia.json').then(data=>{wiki=data;wikiLoaded=true;return wiki}).catch(error=>{wikiPromise=null;throw error})}
 return wikiPromise;
}
async function init(){
 try{[provinces,badges]=await Promise.all(['provinces.json','achievements.json'].map(getJ))}
 catch(e){document.querySelector('.app-shell').insertAdjacentHTML('afterbegin','<p class="muted err">بارگذاری داده‌های اصلی ناموفق بود. اتصال را بررسی و صفحه را تازه کن.</p>');provinces=provinces||[];badges=badges||[];}
 bind();render();
 if(window.__saveFail)toast('ذخیره‌سازی مرورگر در دسترس نیست؛ پیشرفت ماندگار نخواهد بود.');
}
function show(v){if(v==='map'&&window.MapUI)MapUI.stop();view=v;document.querySelectorAll('[data-v]').forEach(x=>x.classList.toggle('hidden',x.dataset.v!==v));
 document.querySelectorAll('.bottom-nav button').forEach(b=>b.classList.toggle('active',b.dataset.view===NAV[v]));
 if(v==='wiki'){ $('wikiList').innerHTML='<p class="muted">در حال بارگذاری دانشنامه…</p>';ensureWiki().then(()=>{if(view==='wiki'){buildWikiCats();renderWiki()}}).catch(()=>{$('wikiList').innerHTML='<p class="muted err">بارگذاری دانشنامه ناموفق بود؛ دوباره وارد این بخش شو.</p>'})}
 if(v==='map'&&window.MapUI)MapUI.load().then(MapUI.refresh);if(v==='profile')renderProfile();if(v==='battle')renderBattle();window.scrollTo(0,0)}
function render(){const s=S(),l=Math.floor(s.points/100)+1,p=s.points%100;
 $('points').textContent=fa(s.points);$('level').textContent=fa(l);$('streak').textContent=fa(Store.liveStreak());
 $('progressText').textContent=fa(p)+' / ۱۰۰';$('progressBar').style.width=p+'%';
 $('rankText').textContent=l===1?'تازه‌وارد سرزمین دانایی':l<4?'کاوشگر ایران':l<8?'پژوهشگر سرزمین دانایی':'استاد دانایی ایران';
 $('avatarBtn').textContent=s.avatar;
 const dd=s.dailyDone.includes(Store.today());$('dailyNote').textContent=dd?'چالش امروز را کامل کرده‌ای؛ فردا دوباره بیا.':'با تکمیل آن امروز ۳۰ امتیاز پاداش بگیر.';
 const lr=s.lastRead,t=lr&&title(lr);$('continueCard').classList.toggle('hidden',!t);if(t)$('continueTitle').textContent=t;
 const pool=[...(wikiLoaded?wiki.flatMap(w=>(w.facts||[]).map(f=>w.title+': '+f)):[]),...provinces.map(p=>p.name+': '+p.fact)];
 if(pool.length){let h=0;for(const c of Store.today())h=(h*31+c.charCodeAt(0))>>>0;$('tipText').textContent=pool[h%pool.length]}}
function title(r){const[k,v]=(r||'').split(':');const o=k==='p'?provinces.find(x=>x.id===v):wiki.find(x=>x.id===v);return o?(o.name||o.title):(k==='w'?'ادامه مطالعه دانشنامه':'')}
function checkBadges(){const s=S(),val={correct:s.correct,points:s.points,bestChain:s.bestChain,perfects:s.perfects,streak:Store.liveStreak(),daily:s.dailyDone.length,seenP:s.seenP.length,seenW:s.seenW.length,fav:s.fav.length};
 badges.forEach(b=>{if(!s.badges.includes(b.id)&&val[b.t]>=b.n){s.badges.push(b.id);toast(`🏅 نشان جدید: ${b.title}`)}});Store.save()}
function toast(m){const t=$('toast');t.textContent=m;t.classList.add('show');clearTimeout(toast.h);toast.h=setTimeout(()=>t.classList.remove('show'),2200)}
function chips(a){return `<div class="chips">${a.map(x=>`<a class="chip wlink" target="_blank" rel="noopener" href="https://fa.wikipedia.org/w/index.php?title=Special:Search&go=Go&search=${encodeURIComponent(x)}">${esc(x)} ↗</a>`).join('')}</div>`}
function relatedWikiBtn(e){
 const label=String(e.wikipediaTitle||e.title||'').trim();
 if(!label)return '';
 const url='https://fa.wikipedia.org/w/index.php?search='+encodeURIComponent(label);
 return '<a class="ref-btn" style="display:inline-block;text-decoration:none" href="'+escAttr(url)+'" target="_blank" rel="noopener noreferrer" aria-label="مطالعه '+escAttr(label)+' در ویکی‌پدیای فارسی">📖 '+esc(label)+' ↗</a>';
}
function linkBtn(r){const t=title(r);return t?`<button class="ref-btn" data-ref="${esc(r)}">${r[0]==='p'?'📍':'📖'} ${esc(t)}</button>`:''}
function toggleFav(k,btn){const s=S(),i=s.fav.indexOf(k);i>=0?s.fav.splice(i,1):s.fav.push(k);Store.save();favUI(btn,k);checkBadges()}
function favUI(btn,k){const on=S().fav.includes(k);btn.textContent=on?'♥':'♡';btn.classList.toggle('on',on)}
function openRef(r){const[k,v]=r.split(':');Quiz.close();k==='p'?openProvince(v):openWiki(v)}
/* استان‌ها */
function provinceGalleryCard(e,kind){
 const title=String(e.title||e.name||'').trim();
 const summary=e.intro||e.basis||e.summary||'برای آشنایی بیشتر، صفحهٔ معرفی این مورد را ببینید.';
 const href=e.sourceUrl||wikiArticleUrl(e);
 return `<a class="wiki-card" href="${escAttr(wikiArticleUrl(e))}" ${wikiArticleLinkAttrs(e)} target="_blank" rel="noopener noreferrer" aria-label="مطالعه ${escAttr(title)}">
   ${imageMarkup({...e,title,cat:e.cat||(kind==='nature'?'طبیعت و گردشگری':kind==='person'?'چهره‌های شاخص':'تاریخ و میراث فرهنگی'),imageQuery:e.imageQuery||title})}
   <span class="wiki-card-content">
     <strong>${esc(title)}</strong>
     <small>${esc(e.field||e.cat||(kind==='nature'?'طبیعت و گردشگری':kind==='person'?'چهره شاخص':'دیدنی تاریخی و فرهنگی'))}</small>
     <span class="wiki-card-summary">${esc(summary)}</span>
     <span class="wiki-card-more">مطالعه و اطلاعات بیشتر <b>↗</b></span>
   </span>
 </a>`;
}
function uniqueProvinceItems(items){
 const seen=new Set();
 return items.filter(e=>{const key=cleanWikiText(e.title||e.name||'').toLowerCase();if(!key||seen.has(key))return false;seen.add(key);return true});
}
async function openProvince(id){
 const p=provinces.find(x=>x.id===id);if(!p)return;curProv=id;const s=S();
 if(!s.seenP.includes(id))s.seenP.push(id);s.lastRead='p:'+id;Store.save();checkBadges();render();
 $('detailTitle').textContent=p.name;favUI($('favProv'),'p:'+id);
 show('detail');
 $('provinceDetail').innerHTML='<div class="detail-hero"><span class="eyebrow">'+esc(p.region)+' | مرکز: '+esc(p.capital)+'</span><h3>'+esc(p.name)+'</h3><p>'+esc(p.intro)+'</p></div><div class="detail-section"><p class="media-note">در حال آماده‌سازی کارت‌های تصویری دیدنی‌ها، جاذبه‌های طبیعی و چهره‌های شاخص استان…</p></div>';
 try{await ensureWiki()}catch(_){toast('بارگذاری اطلاعات تکمیلی استان ناموفق بود؛ دوباره تلاش کن.');return}
 if(curProv!==id)return;
 const related=wiki.filter(w=>w.loc===id&&!/شهرها و جغرافیای انسانی/.test(w.cat||''));
 const natureWiki=related.filter(w=>/طبیعت/.test(w.cat||''));
 const peopleWiki=related.filter(w=>/چهره‌های شاخص/.test(w.cat||''));
 const historicWiki=related.filter(w=>!/طبیعت|چهره‌های شاخص/.test(w.cat||''));
 const fallback=(name,cat)=>({title:name,cat,loc:id,intro:'',imageQuery:name});
 const attractions=uniqueProvinceItems([...historicWiki,...(p.attractions||[]).map(name=>related.find(w=>w.title===name)||fallback(name,'تاریخ و میراث فرهنگی'))]);
 const nature=uniqueProvinceItems([...natureWiki,...(p.nature||[]).flatMap(name=>name.split(/ و /).map(part=>related.find(w=>w.title===part.trim())||fallback(part.trim(),'طبیعت و گردشگری')))]);
 const people=uniqueProvinceItems([...peopleWiki,...(p.notablePeople||[]).map(person=>({
   title:person.name,field:person.field,basis:person.basis,intro:person.basis,loc:id,
   imageQuery:person.name,cat:'چهره‌های شاخص',sourceUrl:person.sourceUrl||''
 }))]);
 const n=encodeURIComponent(p.name);
 $('provinceDetail').innerHTML=`<div class="detail-hero"><span class="eyebrow">${esc(p.region)} | مرکز: ${esc(p.capital)}</span><h3>${esc(p.name)}</h3><p>${esc(p.intro)}</p></div>
 <div class="detail-section province-gallery-section"><h3>🏛️ دیدنی‌های تاریخی و فرهنگی <small>${fa(attractions.length)} مورد</small></h3><div class="province-gallery-grid">${attractions.map(e=>provinceGalleryCard(e,'historic')).join('')}</div></div>
 <div class="detail-section province-gallery-section"><h3>🏞️ طبیعت و جاذبه‌ها <small>${fa(nature.length)} مورد</small></h3><div class="province-gallery-grid">${nature.map(e=>provinceGalleryCard(e,'nature')).join('')}</div></div>
 <div class="detail-section province-gallery-section"><h3>🌟 چهره‌های شاخص استان <small>${fa(people.length)} نفر</small></h3><div class="province-gallery-grid">${people.length?people.map(e=>provinceGalleryCard(e,'person')).join(''):'<p class="muted">اطلاعات مستند این بخش هنوز تکمیل نشده است.</p>'}</div></div>
 <div class="detail-section"><h3>💡 دانستنی</h3><p class="fact">${esc(p.fact)}</p></div>
 <div id="provinceRelated"></div>
 <div class="detail-section"><h3>🎵 موسیقی محلی</h3><button class="ref-btn" onclick="MapUI.play('${esc(id)}')">پخش موسیقی این استان</button></div>
 <div class="detail-section"><h3>🎬 تصاویر و فیلم</h3><div class="media-grid"><a class="media-link" target="_blank" rel="noopener" href="https://commons.wikimedia.org/w/index.php?search=${n}%20Iran&title=Special:MediaSearch&type=image"><b>🖼️</b>جست‌وجوی تصاویر در ویکی‌مدیا</a><a class="media-link" target="_blank" rel="noopener" href="https://www.youtube.com/results?search_query=${n}%20ایران%20گردشگری"><b>▶️</b>فیلم‌های معرفی استان</a></div><p class="media-note">تصاویر کارت‌ها از منابع تصویری ویکی‌مدیا و ویکی‌پدیا دریافت می‌شوند؛ بارگذاری تصاویر به اینترنت نیاز دارد.</p></div>`;
 wireWikiImages($('provinceDetail'));
 const box=$('provinceRelated');
 if(box&&related.length)box.innerHTML=`<div class="detail-section"><h3>📚 مدخل‌های مرتبط دانشنامه</h3><p class="media-note">کارت‌های مرتبط در سه بخش بالا نمایش داده شده‌اند.</p></div>`;
}/* دانشنامه */
function buildWikiCats(){if(!wikiLoaded)return;const cats=['همه',...new Set(wiki.map(w=>w.cat))];$('wikiCats').innerHTML=cats.map(c=>`<button class="filter${c===wikiCat?' active':''}" data-wcat="${esc(c)}">${esc(c)}</button>`).join('')}
function renderWiki(){if(!wikiLoaded)return;const q=$('wikiSearch').value.trim();
 const w=wiki.filter(e=>(wikiCat==='همه'||e.cat===wikiCat)&&(!q||((e.title||'')+' '+(e.intro||'')+' '+(Array.isArray(e.body)?e.body.join(' '):'')).includes(q)));
 const p=q?provinces.filter(x=>[x.name,x.capital,x.intro,...(x.attractions||[]),...(x.nature||[]),...(x.traditions||[])].join(' ').includes(q)):[];
 const shown=w.slice(0,wikiShown);
 $('wikiList').innerHTML=shown.map(e=>{
   const text=visibleWikiText(e);
   const summary=text.intro||text.body[0]||(text.needsEditorial?'شرح اختصاصی این مدخل هنوز تکمیل نشده است.':'');
   return `<a class="wiki-card" href="${escAttr(wikiArticleUrl(e))}" ${wikiArticleLinkAttrs(e)} target="_blank" rel="noopener noreferrer" aria-label="مطالعه ${escAttr(e.title)} در ویکی‌پدیای فارسی">
     ${imageMarkup(e)}
     <span class="wiki-card-content">
       <strong>📖 ${esc(e.title)}</strong>
       <small>${esc(e.cat||'دانشنامه ایران')}</small>
       <span class="wiki-card-summary">${esc(summary)}</span>
       <span class="wiki-card-more">مطالعه در ویکی‌پدیا <b>↗</b></span>
     </span>
   </a>`;
 }).join('')+p.map(x=>`<button class="province-card" data-ref="p:${esc(x.id)}"><strong>📍 استان ${esc(x.name)}</strong><small>مرکز: ${esc(x.capital)}</small><span>مشاهده پرونده ←</span></button>`).join('')+(w.length>wikiShown?`<button class="filter wide" id="wikiLoadMore" type="button">نمایش ۴۰ مدخل دیگر (${fa(w.length-wikiShown)} باقی‌مانده)</button>`:'')||'<p class="muted">موردی پیدا نشد.</p>';
 wireWikiImages($('wikiList'));
}
async function openWiki(id){try{await ensureWiki()}catch(_){toast('بارگذاری دانشنامه ناموفق بود؛ دوباره تلاش کن.');return}const e=wiki.find(x=>x.id===id);if(!e)return;curWiki=id;const s=S();
 if(!s.seenW.includes(id))s.seenW.push(id);s.lastRead='w:'+id;Store.save();checkBadges();render();
 const content=visibleWikiText(e);
 $('wikiCat').textContent=e.cat;$('wikiTitle').textContent=e.title;favUI($('favWiki'),'w:'+id);
 const sourceLinks=(Array.isArray(e.sources)?e.sources:[]).filter(x=>x&&x.url).map(x=>`<a class="wiki-source-link" href="${escAttr(x.url)}" target="_blank" rel="noopener">${esc(x.name||'مشاهده منبع')} ↗</a>`).join('');
 $('wikiBody').innerHTML=`${imageMarkup(e,true)}
 <div class="detail-hero"><p>${esc(content.intro|| (content.needsEditorial?'شرح اختصاصی و مستند این مدخل هنوز در دانشنامه ثبت نشده است.':e.title))}</p></div>
 ${content.body.length?`<div class="detail-section">${content.body.map(b=>`<p class="para">${esc(b)}</p>`).join('')}</div>`:''}
 ${content.facts.length?`<div class="detail-section"><h3>💡 دانستنی‌ها</h3>${content.facts.map(f=>`<p class="fact">${esc(f)}</p>`).join('')}</div>`:''}
 ${content.needsEditorial?`<div class="detail-section editorial-note"><h3>📝 وضعیت محتوا</h3><p>این مدخل در بانک اطلاعاتی ثبت شده، اما شرح تاریخی و توصیفی اختصاصی آن هنوز تکمیل و با منبع مستقل راستی‌آزمایی نشده است. برای جلوگیری از انتشار اطلاعات تأییدنشده، متن‌های فنی و قالبی داده اولیه نمایش داده نمی‌شوند.</p></div>`:''}
 ${e.loc?`<div class="detail-section"><h3>📍 موقعیت</h3>${linkBtn('p:'+e.loc)}</div>`:''}
 ${(Array.isArray(e.related)&&e.related.length)?`<div class="detail-section"><h3>مطالب مرتبط</h3><div class="chips">${e.related.map(linkBtn).join('')}</div></div>`:''}
 ${sourceLinks?`<div class="detail-section"><h3>📚 منابع</h3><div class="wiki-sources">${sourceLinks}</div></div>`:''}`;
 wireWikiImages($('wikiBody'));
 show('wikiDetail')}
/* نبرد */
function renderBattle(){$('battleDaily').textContent=S().dailyDone.includes(Store.today())?'چالش امروز تکمیل شده است.':'پنج پرسش مشترک برای همه در یک روز؛ پاداش ۳۰ امتیاز.'}
/* پروفایل */
function renderProfile(){const s=S(),acc=s.answered?Math.round(s.correct/s.answered*100):0,l=Math.floor(s.points/100)+1;
 $('profileBody').innerHTML=`<div class="detail-hero"><div class="big-av">${esc(s.avatar)}</div><h3>${esc(s.nick)}</h3><p>سطح ${fa(l)} · ${fa(s.points)} امتیاز</p></div>
<div class="detail-section"><h3>ویرایش پروفایل</h3><input id="nickIn" class="txt" maxlength="20" value="${esc(s.nick)}" placeholder="نام مستعار"><div class="filter-row">${AV.map(a=>`<button class="filter${a===s.avatar?' active':''}" data-av="${a}">${a}</button>`).join('')}</div><button class="primary-btn" id="saveNick">ذخیره</button></div>
<div class="stats-grid"><div class="stat card"><strong>${fa(s.correct)}</strong><small>پاسخ درست</small></div><div class="stat card"><strong>${fa(acc)}٪</strong><small>درصد موفقیت</small></div><div class="stat card"><strong>${fa(s.bestChain)}</strong><small>رکورد زنجیره</small></div></div>
<div class="detail-section"><h3>🗺️ کشف‌شده: ${fa(s.seenP.length)} از ${fa(provinces.length)} استان · ${fa(s.seenW.length)} مدخل</h3></div>
<div class="detail-section"><h3>🏅 نشان‌ها (${fa(s.badges.length)} از ${fa(badges.length)})</h3><div class="badge-grid">${badges.map(b=>{const on=s.badges.includes(b.id);return `<div class="badge${on?' on':''}"><span>${on?b.icon:'🔒'}</span><b>${esc(b.title)}</b><small>${esc(b.desc)}</small></div>`}).join('')}</div></div>
<div class="detail-section"><h3>♥ علاقه‌مندی‌ها</h3><div class="chips">${s.fav.map(linkBtn).join('')||'<span class="muted">هنوز موردی افزوده نشده.</span>'}</div></div>
<div class="detail-section"><h3>🕒 تاریخچه بازی</h3>${s.history.slice(0,10).map(h=>`<p class="hist">${esc(h.d)} · ${esc(h.m)} · ${fa(h.ok)} از ${fa(h.n)} · ${fa(h.pts)} امتیاز</p>`).join('')||'<span class="muted">هنوز بازی‌ای ثبت نشده.</span>'}</div>
<div class="detail-section"><h3>💾 پشتیبان‌گیری</h3><p class="media-note">اطلاعات فقط در همین مرورگر ذخیره می‌شود. برای انتقال به دستگاه دیگر، متن زیر را کپی و در دستگاه دیگر وارد کن.</p><textarea id="bk" class="txt" rows="3"></textarea><div class="filter-row"><button class="filter" id="bkOut">نمایش پشتیبان</button><button class="filter" id="bkIn">بازیابی از متن</button><button class="filter" id="bkReset">پاک‌کردن همه</button></div></div>`;
 let av=s.avatar;$('profileBody').querySelectorAll('[data-av]').forEach(b=>b.onclick=()=>{av=b.dataset.av;$('profileBody').querySelectorAll('[data-av]').forEach(x=>x.classList.toggle('active',x===b))});
 $('saveNick').onclick=()=>{s.nick=$('nickIn').value.trim().slice(0,20)||'کاوشگر';s.avatar=av;Store.save();render();renderProfile();toast('ذخیره شد')};
 $('bkOut').onclick=()=>{$('bk').value=Store.exportJSON();$('bk').select()};
 $('bkIn').onclick=()=>{try{Store.importJSON($('bk').value);render();renderProfile();toast('بازیابی شد')}catch(e){toast('متن پشتیبان معتبر نیست')}};
 $('bkReset').onclick=()=>{if(confirm('همه پیشرفت پاک شود؟')){Store.reset();render();renderProfile();renderWiki()}}}
function bind(){
 document.addEventListener('click',e=>{
  const article=e.target.closest('[data-wiki-open="1"]');
  if(article){
   e.preventDefault();
   const entry={title:article.dataset.wikiArticleTitle||'',loc:article.dataset.wikiArticleLoc||''};
   const fallback=article.href;
   const tab=window.open(fallback,'_blank');
   article.setAttribute('aria-busy','true');
   resolveWikipediaArticle(entry).then(url=>{
    if(tab)tab.location.href=url;else window.location.assign(url);
   }).catch(()=>{
    if(tab)tab.location.href=fallback;else window.location.assign(fallback);
   }).finally(()=>article.removeAttribute('aria-busy'));
   return;
  }
  const t=e.target.closest('[data-ref],[data-go]');if(!t)return;if(t.dataset.ref)openRef(t.dataset.ref);else show(t.dataset.go)
 });
 document.querySelectorAll('.bottom-nav button').forEach(b=>b.onclick=()=>show(b.dataset.view));
 $('wikiSearch').oninput=()=>{wikiShown=40;renderWiki()};
  $('wikiList').onclick=e=>{if(e.target.closest('#wikiLoadMore')){wikiShown+=40;renderWiki()}};
 $('wikiCats').onclick=e=>{const b=e.target.closest('button');if(!b)return;wikiCat=b.dataset.wcat;wikiShown=40;buildWikiCats();renderWiki()};
 $('lvlRow').onclick=e=>{const b=e.target.closest('button');if(!b)return;lvl=+b.dataset.lvl;$('lvlRow').querySelectorAll('button').forEach(x=>x.classList.toggle('active',x===b))};
 $('catRow').onclick=e=>{const b=e.target.closest('button');if(!b)return;cat=b.dataset.cat;$('catRow').querySelectorAll('button').forEach(x=>x.classList.toggle('active',x===b))};
 $('battleStart').onclick=()=>Quiz.start({level:lvl,cat,timed:$('timedChk').checked});
 $('startBtn').onclick=()=>Quiz.start({});$('dailyBtn').onclick=$('battleDailyBtn').onclick=()=>Quiz.start({daily:true});
 $('continueBtn').onclick=()=>openRef(S().lastRead);$('goEdu').onclick=()=>show('map');$('avatarBtn').onclick=()=>show('profile');
 $('favProv').onclick=()=>toggleFav('p:'+curProv,$('favProv'));$('favWiki').onclick=()=>toggleFav('w:'+curWiki,$('favWiki'));
 document.querySelectorAll('.route-card').forEach(b=>b.onclick=()=>Quiz.start({cat:b.dataset.category}));
 $('closeQuiz').onclick=()=>Quiz.close();$('nextQuestion').onclick=()=>Quiz.next();}
window.App={render,checkBadges,toast,openProvince,show};
init();
})();
