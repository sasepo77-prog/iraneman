/* ذخیره‌سازی محلی بازیکن + ابزارهای مشترک. برای انتقال به پایگاه داده آنلاین فقط این ماژول باید تغییر کند. */
(function(){
const K='iraneman_state',B='iraneman_backup';
const def=()=>({v:2,points:0,answered:0,correct:0,streak:0,lastDay:'',nick:'کاوشگر',avatar:'🧭',history:[],seenP:[],seenW:[],fav:[],badges:[],dailyDone:[],lastRead:null,bestChain:0,perfects:0,levelStats:{}});
function parse(k){try{const r=localStorage.getItem(k);return r?JSON.parse(r):null}catch(e){return null}}
let s=Object.assign(def(),parse(K)||parse(B)||{});
['history','seenP','seenW','fav','badges','dailyDone'].forEach(k=>{if(!Array.isArray(s[k]))s[k]=[]});
if(typeof s.levelStats!=='object'||!s.levelStats)s.levelStats={};
const day=d=>d.toLocaleDateString('en-CA');
const today=()=>day(new Date());
function save(){const j=JSON.stringify(s);try{localStorage.setItem(K,j);localStorage.setItem(B,j)}catch(e){window.__saveFail=true}}
function touch(){const t=today();if(s.lastDay===t)return;s.streak=s.lastDay===day(new Date(Date.now()-864e5))?s.streak+1:1;s.lastDay=t}
function liveStreak(){return(s.lastDay===today()||s.lastDay===day(new Date(Date.now()-864e5)))?s.streak:0}
function importJSON(t){const o=JSON.parse(t);if(!o||typeof o!=='object'||typeof o.points!=='number')throw new Error('bad');s=Object.assign(def(),o);save()}
function reset(){s=def();save()}
window.Store={get:()=>s,save,touch,today,liveStreak,exportJSON:()=>JSON.stringify(s),importJSON,reset};
window.$=id=>document.getElementById(id);
window.fa=n=>new Intl.NumberFormat('fa-IR').format(n);
window.esc=t=>String(t).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
})();
