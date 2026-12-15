/* نبض اقتصاد ایران؛ دریافت مستقیم داده عمومی و محاسبه خودکار حباب */
(function(){
'use strict';
const DATA_URL='https://raw.githubusercontent.com/iran-market/iran-market.github.io/main/data/latest-toman.json';
const $=id=>document.getElementById(id);
const fmt=new Intl.NumberFormat('fa-IR',{maximumFractionDigits:2});
const money=n=>Number.isFinite(n)?fmt.format(Math.round(n))+' تومان':'—';
const pct=n=>Number.isFinite(n)?(n>0?'+':'')+fmt.format(n)+'٪':'ناموجود';
let busy=false,lastLoaded=0,timer=null;
const assetDefs=[
 ['GOLD_18K_IRR','طلای ۱۸ عیار','تومان / گرم'],
 ['GOLD_24K_IRR','طلای ۲۴ عیار','تومان / گرم'],
 ['SILVER_999_IRR','نقره ۹۹۹','تومان / گرم'],
 ['SILVER_925_IRR','نقره ۹۲۵','تومان / گرم'],
 ['XAU_USD','انس جهانی طلا','دلار / اونس'],
 ['SILVER','انس جهانی نقره','دلار / اونس'],
 ['USD_IRR_FREE','دلار بازار آزاد','تومان']
];
const coins=[
 {id:'COIN_EMAMI_IRR',name:'سکه امامی',weight:8.133},
 {id:'COIN_BAHAR_IRR',name:'سکه بهار آزادی',weight:8.133},
 {id:'COIN_HALF_IRR',name:'نیم‌سکه',weight:4.066},
 {id:'COIN_QUARTER_IRR',name:'ربع‌سکه',weight:2.033},
 {id:'COIN_GRAMI_IRR',name:'سکه یک‌گرمی',weight:1.01}
];
function flatten(payload){
 const cats=payload&&payload.data&&payload.data.categories;
 if(!cats||typeof cats!=='object')throw new Error('ساختار داده بازار تغییر کرده است');
 return Object.values(cats).flat().filter(x=>x&&x.symbol);
}
function changeMarkup(x){
 if(!Number.isFinite(Number(x.change_pct)))return '<span class="market-change na">تغییر: ناموجود</span>';
 const n=Number(x.change_pct),cl=n>0?'up':n<0?'down':'flat',arrow=n>0?'▲':n<0?'▼':'●';
 return '<span class="market-change '+cl+'">'+arrow+' '+pct(n)+'</span>';
}
function staleText(x){
 const t=Date.parse(x.timestamp||'');
 const stale=x.stale===true||(Number.isFinite(t)&&Date.now()-t>6*60*60*1000);
 return stale?'داده قدیمی؛ با احتیاط':'زمان: '+(x.timestamp_jalali||x.timestamp_tehran||'نامشخص');
}
function card(name,x,unit){
 if(!x||!Number.isFinite(Number(x.price)))return '<article class="market-card"><div class="market-card-name">'+name+'</div><div class="market-card-price">داده موجود نیست</div></article>';
 const price=String(x.currency||'').toUpperCase()==='USD'?fmt.format(Number(x.price))+' دلار':money(Number(x.price));
 return '<article class="market-card"><div class="market-card-name">'+name+'</div><div class="market-card-price">'+price+'</div><div class="market-card-unit">'+unit+'</div>'+changeMarkup(x)+'<div class="market-card-foot">'+staleText(x)+'</div></article>';
}
function find(map,id){return map.get(id)||null}
function bubbleBlock(amount,base,label){
 if(!Number.isFinite(amount)||!Number.isFinite(base)||base<=0)return '<div>برای محاسبه حباب، داده معتبر کافی نیست.</div>';
 const p=amount/base*100,cl=amount>0?'positive':amount<0?'negative':'neutral';
 const state=amount>0?'حباب مثبت':amount<0?'حباب منفی':'بدون حباب';
 return '<div class="market-bubble-main '+cl+'">'+state+': '+money(amount)+' ('+pct(p)+')</div><div class="market-bubble-detail">'+label+'</div>';
}
function render(items,published){
 const map=new Map(items.map(x=>[x.symbol,x]));
 $('marketMetalGrid').innerHTML=assetDefs.map(d=>card(d[1],find(map,d[0]),d[2])).join('');
 const gold18=find(map,'GOLD_18K_IRR'),gold24=find(map,'GOLD_24K_IRR'),ounce=find(map,'XAU_USD'),usd=find(map,'USD_IRR_FREE');
 let goldBubble='';
 if(gold18&&gold24&&ounce&&usd&&[gold18.price,gold24.price,ounce.price,usd.price].every(v=>Number(v)>0)){
  const theoretical=Number(ounce.price)*Number(usd.price)/31.1034768*0.75;
  const amount=Number(gold18.price)-theoretical;
  goldBubble=bubbleBlock(amount,theoretical,'قیمت بازار هر گرم طلای ۱۸ عیار: '+money(Number(gold18.price))+' · ارزش نظری: '+money(theoretical));
 }else goldBubble='داده کافی برای محاسبه حباب طلای ۱۸ عیار دریافت نشد.';
 $('marketGoldBubble').innerHTML=goldBubble;
 $('marketCoinGrid').innerHTML=coins.map(c=>{
  const q=find(map,c.id);
  if(!q||!Number.isFinite(Number(q.price)))return '<article class="market-card"><div class="market-card-name">'+c.name+'</div><div class="market-card-price">قیمت موجود نیست</div></article>';
  const market=Number(q.price),pureGold=gold24&&Number(gold24.price)>0?Number(gold24.price):NaN;
  const intrinsic=pureGold*c.weight*0.9;
  const b=market-intrinsic;
  const bubble=Number.isFinite(intrinsic)&&intrinsic>0?bubbleBlock(b,intrinsic,'ارزش ذاتی بر اساس وزن استاندارد '+fmt.format(c.weight)+' گرم و عیار ۹۰۰'): 'محاسبه حباب: داده طلای ۲۴ عیار موجود نیست';
  return '<article class="market-card"><div class="market-card-name">'+c.name+'</div><div class="market-card-price">'+money(market)+'</div><div class="market-card-unit">قیمت بازار · تومان</div>'+changeMarkup(q)+'<div class="market-card-foot">'+staleText(q)+'</div><div class="market-coin-bubble">'+bubble+'</div></article>';
 }).join('');
 const cryptoIds=[['BTC_IRR','بیت‌کوین'],['ETH_IRR','اتریوم'],['USDT_IRR','تتر']];
 $('marketCryptoGrid').innerHTML=cryptoIds.map(d=>card(d[1],find(map,d[0]),'قیمت بازار داخلی')).join('');
 $('marketStatus').textContent='آخرین انتشار منبع: '+(published||'نامشخص')+' · دریافت موفق';
 const cryptoStatus=$('marketCryptoStatus');if(cryptoStatus)cryptoStatus.textContent='آخرین انتشار منبع: '+(published||'نامشخص')+' · دریافت موفق';
}
async function load(force){
 if(busy)return;
 if(!force&&lastLoaded&&Date.now()-lastLoaded<5*60*1000)return;
 busy=true;
 $('marketStatus').textContent='در حال دریافت آخرین داده‌های بازار…';
 const cryptoStatus=$('marketCryptoStatus');if(cryptoStatus)cryptoStatus.textContent='در حال دریافت آخرین داده‌های بازار…';
 try{
  const res=await fetch(DATA_URL+(DATA_URL.includes('?')?'&':'?')+'t='+Date.now(),{cache:'no-store'});
  if(!res.ok)throw new Error('پاسخ سرور '+res.status);
  const payload=await res.json(),items=flatten(payload);
  const meta=payload.data.generated_at_jalali||payload.data.generated_at||'';
  render(items,meta);lastLoaded=Date.now();
 }catch(e){
  $('marketStatus').textContent='دریافت اطلاعات ناموفق بود؛ اتصال اینترنت را بررسی و دوباره تلاش کن.';
  const cryptoStatus=$('marketCryptoStatus');if(cryptoStatus)cryptoStatus.textContent='دریافت اطلاعات ناموفق بود؛ اتصال اینترنت را بررسی و دوباره تلاش کن.';
  console.warn('Iraneman market data:',e);
 }finally{busy=false}
}
function init(){
 const btn=$('marketRefresh');
 if(btn)btn.addEventListener('click',()=>load(true));
 if(!timer)timer=setInterval(()=>{if(!document.hidden&&document.getElementById('marketView')&&!document.getElementById('marketView').classList.contains('hidden'))load(true)},10*60*1000);
}
document.addEventListener('DOMContentLoaded',init);
window.MarketPulse={load:()=>load(false),refresh:()=>load(true)};
})();
