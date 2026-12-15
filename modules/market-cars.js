
/* ابزار نمایش زنده فهرست خودرو از منبع دارای قیمت کارخانه و بازار */
(function(){
'use strict';
function initCarMarket(){
 const frame=document.getElementById('marketCarFrame');
 const refresh=document.getElementById('marketCarRefresh');
 const status=document.getElementById('marketCarStatus');
 if(!frame||!refresh||frame.dataset.bound)return;
 frame.dataset.bound='1';
 frame.addEventListener('load',()=>{if(status)status.textContent='صفحه منبع خودرو بارگذاری شد؛ زمان و وضعیت هر قیمت در خود فهرست درج شده است.'});
 refresh.addEventListener('click',()=>{
  if(status)status.textContent='در حال تازه‌سازی فهرست منبع…';
  frame.src='https://bazar.runama.com/car/?_='+Date.now();
 });
}
if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',initCarMarket);
else initCarMarket();
})();
