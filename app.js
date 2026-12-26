/* هسته برنامه: ناوبری، استان‌ها، دانشنامه، پروفایل. داده‌ها از data/*.json بارگذاری می‌شوند. */
(function(){
let provinces=[],wiki=[],badges=[],wikiLoaded=false,wikiPromise=null,region='همه',wikiCat='همه',wikiShown=40,curProv=null,curWiki=null,view='home',lvl=0,cat='';
const S=()=>Store.get();
let provinceAlbumItems=[],provinceAlbumIndex=0,provinceAlbumToken=0,provinceAlbumTouchX=null;
let provinceAlbumSearchTerms=[],provinceAlbumQueryIndex=0,provinceAlbumContinue=null,provinceAlbumLoading=false,provinceAlbumHasMore=true,provinceAlbumSeen=new Set();
const NAV={home:'home',market:'market',education:'education',detail:'map',map:'map',wiki:'wiki',wikiDetail:'wiki',battle:'battle',profile:'profile',nearbyPlaces:'home',iranGard:'home',toolbox:'home',imageQuiz:'home'};
const AV=['🧭','🦅','🦁','🌹','🏔️','📜','🕌','🐎'];
const getJ=async f=>{const r=await fetch('data/'+f);if(!r.ok)throw new Error(f);return r.json()};
const WIKI_IMAGE_CACHE_KEY='iraneman_wiki_images_v4';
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
function wikiImageQuery(e){return String(e.imageQuery||e.wikipediaTitle||e.title||'').trim();}
function wikiArticleUrl(e){
 const title=String(e.wikipediaFaTitle||e.title||e.name||e.wikipediaTitle||'').trim();
 return 'https://fa.wikipedia.org/wiki/'+encodeURIComponent(title.replace(/ /g,'_'));
}
function provinceNameForWiki(loc){
 const p=provinces.find(x=>x.id===loc);
 return p?(p.name||''):'';
}
function normalizeWikiTitle(value){
 return cleanWikiText(String(value||'')
  .replace(/^شهر\s+/,'')
  .replace(/[,،]\s*(استان|تهران|ایران).*$/,'')
  .replace(/ي/g,'ی').replace(/ك/g,'ک'))
  .replace(/_/g,' ').toLocaleLowerCase('fa');
}
async function resolveWikipediaArticle(e){
 const raw=cleanWikiText(String(e.wikipediaFaTitle||e.title||e.name||e.wikipediaTitle||''));
 if(!raw)return null;
 const makeUrl=title=>'https://fa.wikipedia.org/wiki/'+encodeURIComponent(String(title||raw).replace(/ /g,'_'));
 const candidates=[];
 let explicitEnglish=false;
 // اگر منبع انگلیسی باشد، فقط پیوند زبانی همان مقاله به ویکی‌پدیای فارسی پذیرفته می‌شود.
 const explicit=String(e.sourceUrl||'').trim();
 if(explicit){
  try{
   const u=new URL(explicit);
   const match=u.hostname.match(/^(fa|en)\.wikipedia\.org$/);
   const slug=u.pathname.match(/^\/wiki\/([^/]+)$/);
   if(match&&slug&&!u.search){
    const sourceTitle=decodeURIComponent(slug[1]).replace(/_/g,' ');
    if(match[1]==='fa'){
     candidates.push({api:'https://fa.wikipedia.org/w/api.php',title:sourceTitle,preferred:true});
    }else{
     explicitEnglish=true;
     const params=new URLSearchParams({
      action:'query',titles:sourceTitle,prop:'langlinks|pageprops',
      lllang:'fa',lllimit:'1',ppprop:'disambiguation',format:'json',origin:'*'
     });
     const response=await fetch('https://en.wikipedia.org/w/api.php?'+params.toString());
     if(response.ok){
      const data=await response.json();
      const page=Object.values((data.query&&data.query.pages)||{}).find(x=>!x.missing&&Number(x.ns)===0);
      if(page&&!(page.pageprops&&Object.prototype.hasOwnProperty.call(page.pageprops,'disambiguation'))){
       const link=(page.langlinks||[]).find(x=>x.lang==='fa');
       const faTitle=link&&(link.title||link['*']);
       if(faTitle)candidates.push({api:'https://fa.wikipedia.org/w/api.php',title:faTitle,preferred:true});
      }
     }
    }
   }
  }catch(_){}
 }
 // برای منبع انگلیسی، نبود پیوند زبانی یعنی نبود معادل فارسی؛ از حدس عنوان مشابه خودداری می‌کنیم.
 if(explicitEnglish&&candidates.length===0)return null;
 // فقط کارت‌های فاقد منبع انگلیسی صریح اجازه fallback بر اساس عنوان فارسی را دارند.
 if(!explicitEnglish)candidates.push({api:'https://fa.wikipedia.org/w/api.php',title:cleanWikiText(raw
  .replace(/^شهر\s+/,'')
  .replace(/[,،]\s*(استان|تهران|ایران).*$/,'')),preferred:false});
 for(const candidate of candidates){
  if(!candidate.title)continue;
  try{
   const params=new URLSearchParams({
    action:'query',titles:candidate.title,redirects:'1',prop:'info|pageprops',
    inprop:'url',ppprop:'disambiguation',format:'json',origin:'*'
   });
   const response=await fetch(candidate.api+'?'+params.toString());
   if(!response.ok)continue;
   const data=await response.json();
   const pages=Object.values((data.query&&data.query.pages)||{});
   const page=pages.find(x=>!x.missing&&Number(x.ns)===0);
   if(!page)continue;
   if(page.pageprops&&Object.prototype.hasOwnProperty.call(page.pageprops,'disambiguation'))continue;
   const redirects=(data.query&&data.query.redirects)||[];
   if(candidate.preferred||normalizeWikiTitle(page.title||'')===normalizeWikiTitle(candidate.title)||
      redirects.some(x=>normalizeWikiTitle(x.from)===normalizeWikiTitle(candidate.title))){
    return page.fullurl||makeUrl(page.title||candidate.title);
   }
  }catch(_){}
 }
 return null;
}
const wikiValidationCache=new Map();
async function validateWikipediaCards(items){
 const groups=new Map();
 const valid=new Set();
 const keyFor=x=>cleanWikiText(x).toLocaleLowerCase('fa');
 for(const item of items){
  let api='https://fa.wikipedia.org/w/api.php';
  let title=cleanWikiText(item.wikipediaTitle||item.title||'').replace(/^شهر\s+/,'').replace(/[,،]\s*(استان|تهران|ایران).*$/,'');
  const source=String(item.sourceUrl||'').trim();
  if(source){
   try{
    const u=new URL(source),m=u.hostname.match(/^(fa|en)\.wikipedia\.org$/),slug=u.pathname.match(/^\/wiki\/([^/]+)$/);
    if(m&&slug&&!u.search){api='https://'+m[1]+'.wikipedia.org/w/api.php';title=decodeURIComponent(slug[1]).replace(/_/g,' ');}
   }catch(_){}
  }
  if(!title)continue;
  const key=keyFor(title),cacheKey=api+'|'+key;
  if(wikiValidationCache.has(cacheKey)){
   if(wikiValidationCache.get(cacheKey))valid.add(item);
   continue;
  }
  if(!groups.has(api))groups.set(api,[]);
  groups.get(api).push({item,title,key,cacheKey});
 }
 try{
  for(const [api,entries] of groups){
   for(let i=0;i<entries.length;i+=50){
    const batch=entries.slice(i,i+50);
    const params=new URLSearchParams({action:'query',titles:batch.map(x=>x.title).join('|'),redirects:'1',prop:'pageprops',ppprop:'disambiguation',format:'json',origin:'*'});
    const response=await fetch(api+'?'+params.toString());
    if(!response.ok)throw new Error('Wikipedia validation failed');
    const data=await response.json();
    const pages=Object.values((data.query&&data.query.pages)||{}).filter(x=>!x.missing&&Number(x.ns)===0&&!(x.pageprops&&Object.prototype.hasOwnProperty.call(x.pageprops,'disambiguation')));
    const byTitle=new Map(pages.map(x=>[keyFor(x.title),x]));
    const redirects=data.query&&data.query.redirects||[];
    for(const entry of batch){
     const direct=byTitle.get(entry.key);
     const redirected=redirects.find(x=>keyFor(x.from)===entry.key);
     const target=redirected?byTitle.get(keyFor(redirected.to)):null;
     const ok=!!(direct||target);
     wikiValidationCache.set(entry.cacheKey,ok);
     if(ok)valid.add(entry.item);
    }
   }
  }
  return {items:items.filter(x=>valid.has(x)),checked:true};
 }catch(_){return {items,checked:false};}
}
function wikiArticleLinkAttrs(e){
 return 'data-wiki-open="1" data-wiki-article-title="'+escAttr(e.wikipediaFaTitle||e.title||e.name||e.wikipediaTitle||'')+'" data-wiki-article-loc="'+escAttr(e.loc||'')+'" data-wiki-article-cat="'+escAttr(e.cat||'')+'" data-wiki-article-source="'+escAttr(e.sourceUrl||'')+'"';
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
async function findWikipediaImage(query){
 const endpoints=['https://fa.wikipedia.org/w/api.php','https://en.wikipedia.org/w/api.php'];
 for(const endpoint of endpoints){
  try{
   const params=new URLSearchParams({action:'query',titles:query,redirects:'1',prop:'pageimages|info|pageprops',piprop:'thumbnail',pithumbsize:'900',inprop:'url',ppprop:'disambiguation',format:'json',origin:'*'});
   const response=await fetch(endpoint+'?'+params.toString());
   if(!response.ok)continue;
   const data=await response.json();
   const page=Object.values((data.query&&data.query.pages)||{}).find(x=>!x.missing&&Number(x.ns)===0);
   if(!page||!page.pageimage||!page.thumbnail||!page.thumbnail.source)continue;
   if(page.pageprops&&Object.prototype.hasOwnProperty.call(page.pageprops,'disambiguation'))continue;
   const fileTitle=page.pageimage.startsWith('File:')?page.pageimage:'File:'+page.pageimage;
   const metaParams=new URLSearchParams({action:'query',titles:fileTitle,prop:'imageinfo',iiprop:'url|extmetadata',iiurlwidth:'900',format:'json',origin:'*'});
   const metaResponse=await fetch('https://commons.wikimedia.org/w/api.php?'+metaParams.toString());
   if(!metaResponse.ok)continue;
   const metaData=await metaResponse.json();
   const file=Object.values((metaData.query&&metaData.query.pages)||{})[0];
   const info=file&&(file.imageinfo||[])[0];
   if(!info||!info.thumburl)continue;
   const ext=info.extmetadata||{};
   const plain=v=>cleanWikiText(String((v&&v.value)||'').replace(/<[^>]*>/g,' ').replace(/&amp;/g,'&').replace(/&#39;/g,"'"));
   const title=file.title||fileTitle;
   return {url:info.thumburl,page:'https://commons.wikimedia.org/wiki/'+encodeURIComponent(title.replace(/ /g,'_')),title,article:page.fullurl||'',author:plain(ext.Artist)||plain(ext.Credit)||'نام صاحب اثر در صفحه فایل',license:plain(ext.LicenseShortName)||'مجوز در صفحه فایل',licenseUrl:plain(ext.LicenseUrl)||'',description:plain(ext.ImageDescription)||''};
  }catch(_){}
 }
 return null;
}
async function findCommonsImage(query){
 const terms=cleanWikiText(query).toLocaleLowerCase('fa').replace(/[يى]/g,'ی').replace(/ك/g,'ک').split(/[\s‌،,؛;()]+/).filter(x=>x.length>1);
 if(!terms.length)return null;
 const attempts=[query,query+' Iran'];
 for(const term of attempts){
  try{
   const params=new URLSearchParams({action:'query',generator:'search',gsrsearch:term,gsrnamespace:'6',gsrlimit:'8',prop:'imageinfo',iiprop:'url|extmetadata',iiurlwidth:'640',format:'json',origin:'*'});
   const response=await fetch('https://commons.wikimedia.org/w/api.php?'+params.toString());
   if(!response.ok)continue;
   const data=await response.json();
   const candidates=Object.values((data.query&&data.query.pages)||[]).map(p=>{
    const info=(p.imageinfo||[])[0];if(!info||!info.thumburl)return null;
    const ext=(p.title||'').split('.').pop().toLowerCase();
    if(!['jpg','jpeg','png','webp'].includes(ext))return null;
    const meta=info.extmetadata||{};
    const plain=v=>cleanWikiText(String((v&&v.value)||'').replace(/<[^>]*>/g,' ').replace(/&amp;/g,'&').replace(/&#39;/g,"'"));
    const title=p.title||'';
    const description=plain(meta.ImageDescription);
    const hay=cleanWikiText(title+' '+description).toLocaleLowerCase('fa').replace(/[يى]/g,'ی').replace(/ك/g,'ک');
    const matches=terms.filter(t=>hay.includes(t)).length;
    const exact=hay.includes(cleanWikiText(query).toLocaleLowerCase('fa'));
    const score=matches*3+(exact?5:0);
    return {score,matches,result:{url:info.thumburl,page:'https://commons.wikimedia.org/wiki/'+encodeURIComponent(title.replace(/ /g,'_')),title,author:plain(meta.Artist)||plain(meta.Credit)||'نام صاحب اثر در صفحه فایل',license:plain(meta.LicenseShortName)||'مجوز در صفحه فایل',licenseUrl:plain(meta.LicenseUrl)||'',description}};
   }).filter(Boolean).sort((a,b)=>b.score-a.score);
   const best=candidates[0];
   const minimum=terms.length===1?5:Math.max(6,Math.ceil(terms.length*2.5));
   if(best&&best.matches>=1&&best.score>=minimum)return best.result;
  }catch(_){}
 }
 return null;
}
async function resolveWikiImage(query){
 const key=cleanWikiText(query).toLocaleLowerCase('fa');
 if(Object.prototype.hasOwnProperty.call(imageCache,key))return imageCache[key]||null;
 let found=null;
 // جست‌وجوی مستقیم در Wikimedia Commons اولویت دارد تا درخواست‌های متوالی ویکی‌پدیا حذف شوند.
 try{found=await findCommonsImage(query)}catch(_){}
 if(!found)try{found=await findWikipediaImage(query)}catch(_){}
 if(found){imageCache[key]=found;saveImageCache();}
 else {imageCache[key]=null;saveImageCache();}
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
     if(credit)credit.textContent='تصویر: '+(result.author||'نام صاحب اثر در صفحه فایل')+(result.license?' · '+result.license:'');
     if(node.classList.contains('wiki-image-large')&&!node.querySelector('.wiki-image-source')){
       const source=document.createElement('a');
       source.className='wiki-image-source';source.href=result.page||'https://commons.wikimedia.org/';
       source.target='_blank';source.rel='noopener';
       source.textContent='منبع تصویر: '+(result.author||'نام صاحب اثر در صفحه فایل')+(result.license?' · '+result.license:'')+(result.licenseUrl?' · پیوند مجوز':'');
       node.appendChild(source);
     }
   }catch(_){node.classList.add('image-missing')}
 };
 if('IntersectionObserver' in window){
   const observer=new IntersectionObserver(entries=>entries.forEach(entry=>{
     if(entry.isIntersecting){observer.unobserve(entry.target);load(entry.target)}
   }),{rootMargin:'250px'});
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

function mergeProvinceCardsIntoWiki(entries){
 const merged=Array.isArray(entries)?entries.slice():[];
 const byTitle=new Map();
 const keyFor=value=>normalizeWikiTitle(value);
 merged.forEach(item=>{
  const key=keyFor(item.title||item.name||'');
  if(key&&!byTitle.has(key))byTitle.set(key,item);
 });
 let sourceCards=0,addedCards=0,linkedExisting=0;
 const addCard=(province,title,kind,item,index)=>{
  if(!title)return;
  sourceCards++;
  const isPerson=kind==='person';
  const wpTitle=String(isPerson?(item.wikipediaTitle||item.name||title):((province.wikipediaTitles||{})[title]||title)).trim();
  let sourceUrl=String(isPerson?(item.sourceUrl||''):((province.wikipediaSourceUrls||{})[title]||'')).trim();
  // عنوان لاتین بدون URL صریح را به منبع انگلیسی متناظر تبدیل می‌کنیم؛
  // اعتبار و وجود معادل فارسی همچنان با کنترل سخت‌گیرانه ویکی‌پدیا سنجیده می‌شود.
  if(!sourceUrl&&/[A-Za-z]/.test(wpTitle)){
   sourceUrl='https://en.wikipedia.org/wiki/'+encodeURIComponent(wpTitle.replace(/ /g,'_'));
  }
  const key=keyFor(title);
  const existing=byTitle.get(key);
  if(existing){
   if(!existing.loc)existing.loc=province.id;
   const related=Array.isArray(existing.related)?existing.related:(existing.related=[]);
   const ref='p:'+province.id;
   if(!related.includes(ref))related.push(ref);
   if(!existing.sourceUrl&&sourceUrl)existing.sourceUrl=sourceUrl;
   if(!existing.wikipediaTitle)existing.wikipediaTitle=wpTitle;
   existing.provinceCard=true;
   linkedExisting++;
   return;
  }
  const category=isPerson?'چهره‌های شاخص':kind==='nature'?'طبیعت و گردشگری':'دیدنی‌های تاریخی و فرهنگی';
  const basis=isPerson?String(item.basis||'').trim():'';
  const entry={
   id:'province-card-'+province.id+'-'+kind+'-'+index,
   cat:category,
   title:String(title).trim(),
   loc:province.id,
   intro:isPerson?(basis||((item.field||'چهره شاخص')+'؛ از چهره‌های معرفی‌شده برای استان '+province.name+'.')):(category+'؛ از جاذبه‌های شاخص استان '+province.name+'.'),
   body:[],
   facts:[],
   related:['p:'+province.id],
   imageQuery:String(title).trim(),
   wikipediaTitle:wpTitle
  };
  if(sourceUrl)entry.sourceUrl=sourceUrl;
  else entry.wikipediaFaTitle=wpTitle;
  if(isPerson&&item.field)entry.field=item.field;
  merged.push(entry);
  byTitle.set(key,entry);
  addedCards++;
 };
 provinces.forEach(province=>{
  (province.attractions||[]).forEach((title,index)=>addCard(province,title,'attraction',null,index));
  (province.nature||[]).forEach((title,index)=>addCard(province,title,'nature',null,index));
  (province.notablePeople||[]).forEach((person,index)=>addCard(province,person.name,'person',person,index));
 });
 window.__iranemanProvinceWikiStats={sourceCards,addedCards,linkedExisting,total:merged.length};
 return merged;
}
async function ensureWiki(){
 if(wikiLoaded)return wiki;
 if(!wikiPromise){wikiPromise=getJ('encyclopedia.json').then(data=>{wiki=mergeProvinceCardsIntoWiki(data);wikiLoaded=true;return wiki}).catch(error=>{wikiPromise=null;throw error})}
 return wikiPromise;
}
async function init(){
 // ابتدا رویدادها را متصل کن؛ دریافت فایل‌های داده ممکن است در WebView ایتا زمان‌بر باشد.
 // رابط کاربری و دکمه‌های بازار نباید تا پایان دریافت استان‌ها و نشان‌ها غیرفعال بمانند.
 bind();
 try{[provinces,badges]=await Promise.all(['provinces.json','achievements.json'].map(getJ))}
 catch(e){document.querySelector('.app-shell').insertAdjacentHTML('afterbegin','<p class="muted err">بارگذاری داده‌های اصلی ناموفق بود. اتصال را بررسی و صفحه را تازه کن.</p>');provinces=provinces||[];badges=badges||[];}
 render();
 if(window.__saveFail)toast('ذخیره‌سازی مرورگر در دسترس نیست؛ پیشرفت ماندگار نخواهد بود.');
}
let marketSection='home';
function showMarketSection(section){
 const pages={home:'marketHub',gold:'marketGoldPage',crypto:'marketCryptoPage',cars:'marketCarsPage',realestate:'marketRealEstatePage'};
 const target=Object.prototype.hasOwnProperty.call(pages,section)?section:'home';
 marketSection=target;
 Object.keys(pages).forEach(key=>{
  const el=$(pages[key]);
  if(!el)return;
  const active=key===target;
  el.classList.toggle('hidden',!active);
  el.setAttribute('aria-hidden',active?'false':'true');
 });
 const marketView=$('marketView');
 if(marketView)marketView.scrollIntoView({block:'start',behavior:'smooth'});
 if(target==='gold'||target==='crypto'){
  if(window.MarketPulse)window.MarketPulse.load();
 }
 if(target==='cars'&&window.MarketCars&&typeof window.MarketCars.load==='function')window.MarketCars.load();
 if(target==='realestate'&&window.MarketRealEstate&&typeof window.MarketRealEstate.load==='function')window.MarketRealEstate.load();
 window.scrollTo({top:0,behavior:'smooth'});
}
function show(v){if(view==='imageQuiz'&&v!=='imageQuiz'&&window.ImageQuiz)window.ImageQuiz.stop();if(v==='map'&&window.MapUI)MapUI.stop();view=v;document.querySelectorAll('[data-v]').forEach(x=>x.classList.toggle('hidden',x.dataset.v!==v));
 document.querySelectorAll('.bottom-nav button').forEach(b=>b.classList.toggle('active',b.dataset.view===NAV[v]));
 if(v==='market')showMarketSection('home');
 if(v==='wiki'){ $('wikiList').innerHTML='<p class="muted">در حال بارگذاری دانشنامه…</p>';ensureWiki().then(()=>{if(view==='wiki'){buildWikiCats();renderWiki()}}).catch(()=>{$('wikiList').innerHTML='<p class="muted err">بارگذاری دانشنامه ناموفق بود؛ دوباره وارد این بخش شو.</p>'})}
 if(v==='map'&&window.MapUI)MapUI.load().then(MapUI.refresh);if(v==='imageQuiz'&&window.ImageQuiz)window.ImageQuiz.start();if(v==='nearbyPlaces'&&window.NearbyPlaces)window.NearbyPlaces.load();if(v==='iranGard'&&window.IranGard)window.IranGard.load();if(v==='profile')renderProfile();if(v==='battle')renderBattle();window.scrollTo(0,0)}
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
function chips(a){return `<div class="chips">${a.map(x=>`<a class="chip wlink" href="${escAttr(wikiArticleUrl({title:x}))}" ${wikiArticleLinkAttrs({title:x})} target="_blank" rel="noopener noreferrer">${esc(x)} ↗</a>`).join('')}</div>`}
function relatedWikiBtn(e){
 const label=String(e.wikipediaTitle||e.title||'').trim();
 if(!label)return '';
 return '<a class="ref-btn" style="display:inline-block;text-decoration:none" href="'+escAttr(wikiArticleUrl(e))+'" '+wikiArticleLinkAttrs(e)+' target="_blank" rel="noopener noreferrer" aria-label="مطالعه '+escAttr(label)+' در ویکی‌پدیای فارسی">📖 '+esc(label)+' ↗</a>';
}
function linkBtn(r){const t=title(r);return t?`<button class="ref-btn" data-ref="${esc(r)}">${r[0]==='p'?'📍':'📖'} ${esc(t)}</button>`:''}
function toggleFav(k,btn){const s=S(),i=s.fav.indexOf(k);i>=0?s.fav.splice(i,1):s.fav.push(k);Store.save();favUI(btn,k);checkBadges()}
function favUI(btn,k){const on=S().fav.includes(k);btn.textContent=on?'♥':'♡';btn.classList.toggle('on',on)}
function openRef(r){const[k,v]=r.split(':');Quiz.close();k==='p'?openProvince(v):openWiki(v)}
/* آلبوم تمام‌صفحه تصاویر استان */
function provinceAlbumEl(id){return document.getElementById(id)}
function openProvinceAlbum(node){
 const province=provinces.find(p=>p.id===curProv);
 if(!province){toast('استان انتخاب‌شده پیدا نشد.');return}
 provinceAlbumToken++;
 provinceAlbumItems=[];
 provinceAlbumIndex=0;
 provinceAlbumSearchTerms=[province.name+' Iran',province.name];
 provinceAlbumQueryIndex=0;
 provinceAlbumContinue=null;
 provinceAlbumLoading=false;
 provinceAlbumHasMore=true;
 provinceAlbumSeen=new Set();

 const modal=provinceAlbumEl('provinceAlbum');
 if(!modal)return;
 modal.classList.remove('hidden');
 modal.setAttribute('aria-hidden','false');
 document.body.classList.add('album-open');
 provinceAlbumEl('provinceAlbumProvince').textContent=province.name;
 renderProvinceAlbum();
 provinceAlbumEl('provinceAlbumClose').focus();
 fetchProvinceAlbumPage();
}
async function fetchProvinceAlbumPage(){
 if(provinceAlbumLoading||!provinceAlbumHasMore)return;
 provinceAlbumLoading=true;
 const token=provinceAlbumToken;
 const empty=provinceAlbumEl('provinceAlbumEmpty');
 if(!provinceAlbumItems.length){empty.hidden=false;empty.textContent='در حال آماده‌سازی نخستین تصویر…'}
 try{
  let data=null;
  while(provinceAlbumQueryIndex<provinceAlbumSearchTerms.length){
   const params=new URLSearchParams({
    action:'query',generator:'search',
    gsrsearch:provinceAlbumSearchTerms[provinceAlbumQueryIndex],
    gsrnamespace:'6',gsrlimit:'8',
    prop:'imageinfo',iiprop:'url|mime',iiurlwidth:'720',
    format:'json',origin:'*'
   });
   if(provinceAlbumContinue)Object.entries(provinceAlbumContinue).forEach(([k,v])=>params.set(k,v));
   const controller=new AbortController();
   const timeout=setTimeout(()=>controller.abort(),12000);
   let response;
   try{response=await fetch('https://commons.wikimedia.org/w/api.php?'+params.toString(),{signal:controller.signal,cache:'force-cache'})}
   finally{clearTimeout(timeout)}
   if(!response.ok)throw new Error('Commons API '+response.status);
   data=await response.json();
   const pages=Object.values((data.query&&data.query.pages)||{}).sort((a,b)=>(a.index||0)-(b.index||0));
   const added=[];
   for(const page of pages){
    const info=(page.imageinfo||[])[0];
    if(!info||!(info.thumburl||info.url)||(info.mime&&!String(info.mime).startsWith('image/')))continue;
    const title=page.title||'';
    const result={
     url:info.thumburl||info.url,page:'https://commons.wikimedia.org/wiki/'+encodeURIComponent(title.replace(/ /g,'_')),
     title,author:'',license:'',licenseUrl:''
    };
    if(provinceAlbumSeen.has(result.url))continue;
    provinceAlbumSeen.add(result.url);
    added.push({result,title:title.replace(/^File:/,''),category:'تصاویر ویکی‌مدیا'});
   }
   provinceAlbumItems.push(...added);
   provinceAlbumContinue=data.continue||null;
   if(provinceAlbumContinue)break;
   provinceAlbumQueryIndex++;
   provinceAlbumContinue=null;
   if(added.length)break;
  }
  if(provinceAlbumQueryIndex>=provinceAlbumSearchTerms.length&&!provinceAlbumContinue)provinceAlbumHasMore=false;
  if(data&&provinceAlbumContinue)provinceAlbumHasMore=true;
  if(token!==provinceAlbumToken)return;
  if(!provinceAlbumItems.length&&!provinceAlbumHasMore){
   empty.hidden=false;empty.textContent='تصویری برای این استان در جست‌وجوی ویکی‌مدیا پیدا نشد.';
  }else if(provinceAlbumItems.length){
   if(provinceAlbumIndex>=provinceAlbumItems.length)provinceAlbumIndex=provinceAlbumItems.length-1;
   renderProvinceAlbum();
  }
 }catch(error){
  if(token===provinceAlbumToken){
   provinceAlbumHasMore=false;
   empty.hidden=false;empty.textContent='دریافت تصاویر ویکی‌مدیا ناموفق بود. اتصال اینترنت را بررسی کنید.';
   console.warn('Province Wikimedia album failed:',error);
  }
 }finally{
  if(token===provinceAlbumToken){
   provinceAlbumLoading=false;
   if(provinceAlbumIndex>=provinceAlbumItems.length){
    renderProvinceAlbum();
    if(provinceAlbumHasMore)fetchProvinceAlbumPage();
   }else{
    const counter=provinceAlbumEl('provinceAlbumCounter');
    if(counter)counter.textContent=provinceAlbumItems.length?fa(provinceAlbumIndex+1)+' / '+fa(provinceAlbumItems.length)+(provinceAlbumHasMore?' +':''):'…';
   }
  }
 }
}
function preloadProvinceAlbumImages(){
 for(let offset=1;offset<=2;offset++){
  const item=provinceAlbumItems[provinceAlbumIndex+offset];
  if(item&&item.result&&item.result.url){const preload=new Image();preload.decoding='async';preload.src=item.result.url}
 }
}
function renderProvinceAlbum(){
 const item=provinceAlbumItems[provinceAlbumIndex];
 const img=provinceAlbumEl('provinceAlbumImage');
 const empty=provinceAlbumEl('provinceAlbumEmpty');
 const source=provinceAlbumEl('provinceAlbumSource');
 const title=provinceAlbumEl('provinceAlbumTitle');
 const category=provinceAlbumEl('provinceAlbumCategory');
 const credit=provinceAlbumEl('provinceAlbumCredit');
 provinceAlbumEl('provinceAlbumProvince').textContent=provinces.find(p=>p.id===curProv)?.name||'ایران‌من';
 if(!item){
  img.hidden=true;img.removeAttribute('src');empty.hidden=false;
  empty.textContent=provinceAlbumLoading?'در حال آماده‌سازی نخستین تصویر…':'تصویری برای نمایش موجود نیست.';
  title.textContent='آلبوم تصاویر استان';category.textContent='Wikimedia Commons';
  credit.textContent='نتایج جست‌وجوی تصاویر استان';
  provinceAlbumEl('provinceAlbumCounter').textContent='…';
  source.hidden=true;return;
 }
 provinceAlbumEl('provinceAlbumCounter').textContent=fa(provinceAlbumIndex+1)+' / '+fa(provinceAlbumItems.length)+(provinceAlbumHasMore?' +':'');
 title.textContent=item.title;
 category.textContent=item.category||'تصاویر ویکی‌مدیا';
 credit.textContent='مشخصات عکاس و مجوز در صفحه منبع تصویر';
 img.hidden=true;img.removeAttribute('src');empty.hidden=false;empty.textContent='در حال بارگذاری تصویر…';
 const result=item.result;
 if(!result||!result.url){
  empty.textContent='نشانی تصویر در دسترس نیست.';return;
 }
 img.onload=()=>{img.hidden=false;empty.hidden=true};
 img.onerror=()=>{img.hidden=true;empty.hidden=false;empty.textContent='بارگذاری این تصویر ناموفق بود.'};
 img.loading='eager';img.decoding='async';img.fetchPriority='high';
 img.src=result.url;img.alt=item.title;
 source.href=result.page||'#';source.hidden=!result.page;
 credit.textContent=(result.author||'نام صاحب اثر در صفحه فایل')+
  (result.license?' · '+result.license:'');
 if(img.complete&&img.naturalWidth>0){img.hidden=false;empty.hidden=true}
 preloadProvinceAlbumImages();
}
function moveProvinceAlbum(step){
 if(!provinceAlbumItems.length){
  if(step>0)fetchProvinceAlbumPage();
  return;
 }
 const next=provinceAlbumIndex+step;
 if(next>=provinceAlbumItems.length){
  if(provinceAlbumHasMore){
   provinceAlbumIndex=provinceAlbumItems.length;
   renderProvinceAlbum();
   fetchProvinceAlbumPage();
   return;
  }
  provinceAlbumIndex=0;
 }else if(next<0){
  provinceAlbumIndex=provinceAlbumItems.length-1;
 }else provinceAlbumIndex=next;
 renderProvinceAlbum();
 if(step>0&&provinceAlbumIndex>=provinceAlbumItems.length-3&&provinceAlbumHasMore)fetchProvinceAlbumPage();
}
function closeProvinceAlbum(){
 const modal=provinceAlbumEl('provinceAlbum');
 if(!modal||modal.classList.contains('hidden'))return;
 provinceAlbumToken++;
 provinceAlbumLoading=false;
 modal.classList.add('hidden');
 modal.setAttribute('aria-hidden','true');
 document.body.classList.remove('album-open');
 const item=provinceAlbumItems[provinceAlbumIndex];
 if(item&&item.el){const card=item.el.closest('.wiki-card');if(card)card.focus({preventScroll:true})}
}
function handleProvinceAlbumKeydown(e){
 const modal=provinceAlbumEl('provinceAlbum');
 if(!modal||modal.classList.contains('hidden'))return;
 if(e.key==='Escape'){e.preventDefault();closeProvinceAlbum()}
 else if(e.key==='ArrowLeft'){e.preventDefault();moveProvinceAlbum(1)}
 else if(e.key==='ArrowRight'){e.preventDefault();moveProvinceAlbum(-1)}
}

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
 const related=wiki.filter(w=>w.loc===id&&w.cat!=='نمایه اداری شهرها');
 const natureWiki=related.filter(w=>/طبیعت/.test(w.cat||''));
 const peopleWiki=related.filter(w=>/چهره‌های شاخص/.test(w.cat||''));
 const historicWiki=related.filter(w=>!/طبیعت|چهره‌های شاخص/.test(w.cat||''));
 const fallback=(name,cat)=>({title:name,wikipediaTitle:(p.wikipediaTitles&&p.wikipediaTitles[name])||name,sourceUrl:(p.wikipediaSourceUrls&&p.wikipediaSourceUrls[name])||'',cat,loc:id,intro:'',imageQuery:(p.wikipediaTitles&&p.wikipediaTitles[name])||name});
 const splitPlaceNames={
  'حافظیه و سعدیه':['حافظیه','سعدیه'],
  'دربند و درکه':['دربند','درکه'],
  'طرقبه و شاندیز':['طرقبه','شاندیز']
 };
 const attractions=uniqueProvinceItems([...historicWiki,...(p.attractions||[]).flatMap(name=>(splitPlaceNames[name]||[name]).map(part=>related.find(w=>w.title===part)||fallback(part,'تاریخ و میراث فرهنگی')))]);
 const nature=uniqueProvinceItems([...natureWiki,...(p.nature||[]).flatMap(name=>(splitPlaceNames[name]||[name]).map(part=>related.find(w=>w.title===part)||fallback(part,'طبیعت و گردشگری')))]);
 const people=uniqueProvinceItems([...peopleWiki,...(p.notablePeople||[]).map(person=>({
   title:person.name,wikipediaTitle:person.wikipediaTitle||person.name,field:person.field,basis:person.basis,intro:person.basis,loc:id,
   imageQuery:person.wikipediaTitle||person.name,cat:'چهره‌های شاخص',sourceUrl:person.sourceUrl||''
 }))]);
 const checked=await validateWikipediaCardsCached([...attractions,...nature,...people]);
 if(checked.checked){
  const valid=new Set(checked.items);
  for(let i=attractions.length-1;i>=0;i--)if(!valid.has(attractions[i]))attractions.splice(i,1);
  for(let i=nature.length-1;i>=0;i--)if(!valid.has(nature[i]))nature.splice(i,1);
  for(let i=people.length-1;i>=0;i--)if(!valid.has(people[i]))people.splice(i,1);
 }else{
  attractions.length=0;nature.length=0;people.length=0;
  toast('برای جلوگیری از نمایش مقصد نامعتبر، بررسی ویکی‌پدیا ناموفق بود.');
 }
 const n=encodeURIComponent(p.name);
 $('provinceDetail').innerHTML=`<div class="detail-hero"><span class="eyebrow">${esc(p.region)} | مرکز: ${esc(p.capital)}</span><h3>${esc(p.name)}</h3><p>${esc(p.intro)}</p></div>
 <div class="detail-section province-gallery-section"><h3>🏛️ دیدنی‌های تاریخی و فرهنگی <small>${fa(attractions.length)} مورد</small></h3><div class="province-gallery-grid">${attractions.map(e=>provinceGalleryCard(e,'historic')).join('')}</div></div>
 <div class="detail-section province-gallery-section"><h3>🏞️ طبیعت و جاذبه‌ها <small>${fa(nature.length)} مورد</small></h3><div class="province-gallery-grid">${nature.map(e=>provinceGalleryCard(e,'nature')).join('')}</div></div>
 <div class="detail-section province-gallery-section"><h3>🌟 چهره‌های شاخص استان <small>${fa(people.length)} نفر</small></h3><div class="province-gallery-grid">${people.length?people.map(e=>provinceGalleryCard(e,'person')).join(''):'<p class="muted">اطلاعات مستند این بخش هنوز تکمیل نشده است.</p>'}</div></div>
 <div class="detail-section"><h3>💡 دانستنی</h3><p class="fact">${esc(p.fact)}</p></div>
  ${p.traditions&&p.traditions.length?`<div class="detail-section province-traditions"><h3>🎭 میراث فرهنگی ناملموس و آیین‌های محلی <small>${fa(p.traditions.length)} مورد</small></h3><div class="province-tradition-list">${p.traditions.map(t=>`<article class="province-tradition-item"><strong>${esc(t.name)}</strong><small>${esc(t.area||"")}</small><p>${esc(t.description||"")}</p><span>${esc(t.status||"")}</span>${t.sourceUrl?`<a href="${escAttr(t.sourceUrl)}" target="_blank" rel="noopener noreferrer">منبع گزارش ↗</a>`:""}</article>`).join("")}</div></div>`:""}
  ${p.countyCoverage&&p.countyCoverage.length?`<div class="detail-section province-county-coverage"><h3>📍 پوشش شهرستان‌های استان</h3><div class="province-tradition-list">${p.countyCoverage.map(c=>`<article class="province-tradition-item"><strong>${esc(c.county)}</strong><p>${esc((c.highlights||[]).join("، "))}</p></article>`).join("")}</div></div>`:""}
 <div id="provinceRelated"></div>
 <div class="detail-section"><h3>🎵 موسیقی محلی</h3><button class="ref-btn" onclick="MapUI.play('${esc(id)}')">پخش موسیقی این استان</button></div>
 <div class="detail-section"><h3>🖼️ آلبوم تصاویر استان</h3><button type="button" class="ref-btn wide" data-province-album-open>نمایش آلبوم تصاویر ←</button><p class="media-note">تصاویر دیدنی‌های تاریخی، طبیعت و چهره‌های شاخص را به‌صورت تمام‌صفحه ورق بزنید.</p></div><div class="detail-section province-gallery-section"><h3>🎬 فیلم‌های معرفی و گردشگری استان</h3><div class="province-gallery-grid">
 <a class="wiki-card" target="_blank" rel="noopener noreferrer" href="https://www.aparat.com/search/${n}%20${encodeURIComponent('معرفی گردشگری ایران')}"><span class="wiki-image"><span class="wiki-image-placeholder">🧭</span></span><span class="wiki-card-content"><strong>معرفی و گردشگری</strong><small>جست‌وجوی فیلم‌های ${esc(p.name)} در آپارات</small><span class="wiki-card-more"><span>تماشای فیلم‌ها</span><b>▶</b></span></span></a>
 </div></div>`;
  wireWikiImages($('provinceDetail'));
 const box=$('provinceRelated');
 if(box&&related.length)box.innerHTML=`<div class="detail-section"><h3>📚 مدخل‌های مرتبط دانشنامه</h3><p class="media-note">کارت‌های مرتبط در سه بخش بالا نمایش داده شده‌اند.</p></div>`;
}/* دانشنامه */
let wikiRenderToken=0;
const wikiArticleValidationCache=new Map();
function wikiValidationKey(item){
 const source=String(item.sourceUrl||'').trim();
 if(source){
  try{
   const u=new URL(source);
   if(/^(fa|en)\.wikipedia\.org$/.test(u.hostname)&&/^\/wiki\/[^/]+$/.test(u.pathname)&&!u.search)
    return u.hostname+':'+decodeURIComponent(u.pathname.slice(6)).replace(/_/g,' ');
  }catch(_){}
 }
 return 'fa:'+cleanWikiText(item.wikipediaTitle||item.title||'').replace(/^شهر\s+/,'').replace(/[,،]\s*(استان|تهران|ایران).*$/,'');
}
async function validateWikipediaCardsCached(items){
 const missing=items.filter(item=>!wikiArticleValidationCache.has(wikiValidationKey(item)));
 if(missing.length){
  const checked=await validateWikipediaCards(missing);
  if(!checked.checked)return {items,checked:false};
  const valid=new Set(checked.items);
  for(const item of missing)wikiArticleValidationCache.set(wikiValidationKey(item),valid.has(item));
 }
 return {items:items.filter(item=>wikiArticleValidationCache.get(wikiValidationKey(item))===true),checked:true};
}
function buildWikiCats(){if(!wikiLoaded)return;const cats=['همه',...new Set(wiki.map(w=>w.cat).filter(c=>c!=='نمایه اداری شهرها'))];if(wiki.some(w=>w.cat==='نمایه اداری شهرها'))cats.push('نمایه اداری شهرها');$('wikiCats').innerHTML=cats.map(c=>{const label=c==='نمایه اداری شهرها'?'نمایه گزیده شهرها (مبنای ۱۴۰۳)':c;return `<button class="filter${c===wikiCat?' active':''}" data-wcat="${esc(c)}">${esc(label)}${c==='نمایه اداری شهرها'?' ('+fa(wiki.filter(w=>w.cat===c).length)+')':''}</button>`}).join('')}
async function renderWiki(){if(!wikiLoaded)return;const token=++wikiRenderToken;const q=$('wikiSearch').value.trim();
 const w=wiki.filter(e=>(wikiCat==='همه'?e.cat!=='نمایه اداری شهرها':e.cat===wikiCat)&&(!q||((e.title||'')+' '+(e.intro||'')+' '+(Array.isArray(e.body)?e.body.join(' '):'')).includes(q)));
 const p=q?provinces.filter(x=>[x.name,x.capital,x.intro,...(x.attractions||[]),...(x.nature||[]),...(x.traditions||[])].join(' ').includes(q)):[];
 const rawShown=w.slice(0,wikiShown);
 const checked=await validateWikipediaCardsCached(rawShown);
 if(token!==wikiRenderToken)return;
 const shown=checked.checked?checked.items:[];
 const validationNotice=checked.checked?'':'<p class="muted">برای جلوگیری از نمایش مقصد نامعتبر، بررسی اتصال ویکی‌پدیا انجام نشد؛ کارت‌ها موقتاً پنهان شدند.</p>';
 const cityNotice=wikiCat==='نمایه اداری شهرها'?'<div class="muted" style="padding:12px;border:1px solid var(--line);border-radius:12px;margin:0 0 12px;line-height:1.9"><strong>درباره این نمایه:</strong> این بخش شامل ۵۶۰ مدخل گزیده از فهرست ۱٬۴۵۶ شهریِ منبع پژوهشی است؛ فهرست کامل شهرهای ایران نیست. منبع، داده‌ها را بازسازی پژوهشی پایان سال ۱۴۰۳ معرفی می‌کند، نه آمار رسمی و جاری. بخشی از کدها و تغییرات اداری نیز باید با تازه‌ترین داده‌های رسمی وزارت کشور تطبیق داده شوند. پیوند مقاله ویکی‌پدیا فقط برای مطالعه است و تأییدکننده وضعیت اداری شهر نیست.</div>':'';
 $('wikiList').innerHTML=cityNotice+shown.map(e=>{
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
 }).join('')+p.map(x=>`<button class="province-card" data-ref="p:${esc(x.id)}"><strong>📍 استان ${esc(x.name)}</strong><small>مرکز: ${esc(x.capital)}</small><span>مشاهده پرونده ←</span></button>`).join('')+(w.length>wikiShown?`<button class="filter wide" id="wikiLoadMore" type="button">نمایش ۴۰ مدخل دیگر (${fa(w.length-wikiShown)} باقی‌مانده)</button>`:'')+validationNotice||'<p class="muted">موردی پیدا نشد.</p>';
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
 $('saveNick').onclick=()=>{s.nick=$('nickIn').value.trim().slice(0,20)||'کاوشگر';s.avatar=av;Store.save();window.dispatchEvent(new CustomEvent('iraneman:profile-updated'));render();renderProfile();toast('ذخیره شد')};
 $('bkOut').onclick=()=>{$('bk').value=Store.exportJSON();$('bk').select()};
 $('bkIn').onclick=()=>{try{Store.importJSON($('bk').value);render();renderProfile();toast('بازیابی شد')}catch(e){toast('متن پشتیبان معتبر نیست')}};
 $('bkReset').onclick=()=>{if(confirm('همه پیشرفت پاک شود؟')){Store.reset();render();renderProfile();renderWiki()}}}
function bind(){
 document.addEventListener('click',e=>{
  const albumTrigger=e.target.closest('[data-province-album-open]');
  if(albumTrigger){e.preventDefault();openProvinceAlbum();return}
  const galleryImage=e.target.closest('#provinceDetail .province-gallery-grid [data-wiki-image]');
  if(galleryImage){e.preventDefault();e.stopPropagation();openProvinceAlbum(galleryImage);return}
  if(e.target.id==='provinceAlbum'){closeProvinceAlbum();return}
  const article=e.target.closest('[data-wiki-open="1"]');
  if(article){
   e.preventDefault();
   const entry={
    title:article.dataset.wikiArticleTitle||'',
    loc:article.dataset.wikiArticleLoc||'',
    cat:article.dataset.wikiArticleCat||'',
    sourceUrl:article.dataset.wikiArticleSource||''
   };
   // openLink طبق مستندات ایتا باید مستقیماً در پاسخ به کلیک کاربر فراخوانی شود.
   const eitaaWebApp=window.Eitaa&&window.Eitaa.WebApp;
   const isEitaa=!!(eitaaWebApp&&typeof eitaaWebApp.openLink==='function');
   if(isEitaa){
    // در محیط ایتا فقط مقصد فارسی مجاز است؛ URL انگلیسیِ sourceUrl هرگز مستقیماً باز نمی‌شود.
    let directUrl='';
    try{
     const source=new URL(entry.sourceUrl);
     if(source.protocol==='https:'&&source.hostname==='fa.wikipedia.org'&&source.pathname.startsWith('/wiki/')&&!source.search){
      directUrl=source.href;
     }
    }catch(_){}
    if(!directUrl&&entry.title){
     directUrl='https://fa.wikipedia.org/wiki/'+encodeURIComponent(entry.title.trim().replace(/ /g,'_'));
    }
    if(!directUrl){
     toast('پیوند معتبر ویکی‌پدیا برای این کارت ثبت نشده است.');
     return;
    }
    try{
     eitaaWebApp.openLink(directUrl,{try_browser:true});
    }catch(err){
     console.warn('Eitaa openLink failed:',err);
     window.location.assign(directUrl);
    }
    return;
   }
   // در مرورگر عادی، اعتبارسنجی سخت‌گیرانه قبلی و بازکردن پنجره جدید حفظ می‌شود.
   const tab=window.open('about:blank','_blank');
   article.setAttribute('aria-busy','true');
   resolveWikipediaArticle(entry).then(url=>{
    if(url){
     if(tab)tab.location.replace(url);
     else window.location.assign(url);
    }else{
     if(tab)tab.close();
     toast('برای این عنوان، مقاله مستقل و دقیقی در ویکی‌پدیای فارسی پیدا نشد.');
    }
   }).catch(()=>{
    if(tab)tab.close();
    toast('بررسی مقصد ویکی‌پدیا ناموفق بود؛ لطفاً اتصال اینترنت را بررسی کن.');
   }).finally(()=>article.removeAttribute('aria-busy'));
   return;
  }
  const t=e.target.closest('[data-ref],[data-go]');if(!t)return;if(t.dataset.ref)openRef(t.dataset.ref);else show(t.dataset.go)
 });
 document.querySelectorAll('.bottom-nav button').forEach(b=>b.onclick=()=>show(b.dataset.view));
 // رویداد ناوبری بازار در فاز capture ثبت می‌شود تا پیش از هر handler دیگری اجرا شود؛
 // این کار در WebView ایتا و هنگام بارگذاری کند داده‌های اولیه نیز کلیک را از دست نمی‌دهد.
 document.addEventListener('click',e=>{
  const marketButton=e.target.closest&&e.target.closest('[data-market-section]');
  if(!marketButton)return;
  e.preventDefault();
  e.stopPropagation();
  showMarketSection(marketButton.getAttribute('data-market-section'));
 },true);
 const cryptoRefresh=$('marketCryptoRefresh');if(cryptoRefresh)cryptoRefresh.addEventListener('click',()=>{if(window.MarketPulse)window.MarketPulse.refresh();});
 $('wikiSearch').oninput=()=>{wikiShown=40;renderWiki()};
  $('wikiList').onclick=e=>{if(e.target.closest('#wikiLoadMore')){wikiShown+=40;renderWiki()}};
 $('wikiCats').onclick=e=>{const b=e.target.closest('button');if(!b)return;wikiCat=b.dataset.wcat;wikiShown=40;buildWikiCats();renderWiki()};
 $('lvlRow').onclick=e=>{const b=e.target.closest('button');if(!b)return;lvl=+b.dataset.lvl;$('lvlRow').querySelectorAll('button').forEach(x=>x.classList.toggle('active',x===b))};
 $('catRow').onclick=e=>{const b=e.target.closest('button');if(!b)return;cat=b.dataset.cat;$('catRow').querySelectorAll('button').forEach(x=>x.classList.toggle('active',x===b))};
 $('battleStart').onclick=()=>Quiz.start({level:lvl,cat,timed:$('timedChk').checked});
 $('startBtn').onclick=()=>Quiz.start({});$('dailyBtn').onclick=$('battleDailyBtn').onclick=()=>Quiz.start({daily:true});
 $('continueBtn').onclick=()=>openRef(S().lastRead);$('goEdu').onclick=()=>show('map');$('avatarBtn').onclick=()=>show('profile');
 $('favProv').onclick=()=>toggleFav('p:'+curProv,$('favProv'));$('favWiki').onclick=()=>toggleFav('w:'+curWiki,$('favWiki'));
 document.querySelectorAll('.route-card[data-category]').forEach(b=>b.onclick=()=>Quiz.start({cat:b.dataset.category}));
 $('closeQuiz').onclick=()=>Quiz.close();$('nextQuestion').onclick=()=>Quiz.next();
 $('provinceAlbumClose').onclick=closeProvinceAlbum;
 $('provinceAlbumPrev').onclick=()=>moveProvinceAlbum(-1);
 $('provinceAlbumNext').onclick=()=>moveProvinceAlbum(1);
 const albumStage=$('provinceAlbumStage');
 albumStage.addEventListener('touchstart',e=>{provinceAlbumTouchX=e.changedTouches[0].clientX},{passive:true});
 albumStage.addEventListener('touchend',e=>{if(provinceAlbumTouchX===null)return;const dx=e.changedTouches[0].clientX-provinceAlbumTouchX;provinceAlbumTouchX=null;if(Math.abs(dx)>48)moveProvinceAlbum(dx<0?1:-1)},{passive:true});
 document.addEventListener('keydown',handleProvinceAlbumKeydown);
}
window.App={render,checkBadges,toast,openProvince,show,showMarketSection,backMarket:function(){if(marketSection!=='home'){showMarketSection('home');return;}show('home');},closeProvinceAlbum};
init();
})();
