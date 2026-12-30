
(()=>{
 const banner=document.getElementById('samanInstallBanner');if(!banner)return;
 const action=document.getElementById('samanInstallAction'),hint=document.getElementById('samanInstallHint'),close=document.getElementById('samanInstallClose');
 let deferred=null;const standalone=()=>window.matchMedia('(display-mode: standalone)').matches||window.navigator.standalone===true;
 const launchedFromShortcut=()=>{try{return new URLSearchParams(location.search).get('source')==='pwa'}catch(_){return false}};
 const dismissed=()=>{try{return localStorage.getItem('saman_install_banner_dismissed_v1')==='1'}catch(_){return false}};
 const dismiss=()=>{banner.style.display='none';try{localStorage.setItem('saman_install_banner_dismissed_v1','1')}catch(_){}};
 if(standalone()||launchedFromShortcut()||dismissed()){banner.style.display='none';try{if(standalone()||launchedFromShortcut())localStorage.setItem('saman_install_banner_dismissed_v1','1')}catch(_){}return}
 const isAndroid=/Android/i.test(navigator.userAgent),isChrome=/Chrome\//i.test(navigator.userAgent)&&!/Edg\//i.test(navigator.userAgent);
 const show=()=>{if(!standalone()&&!dismissed())banner.style.display='flex'};
 window.addEventListener('beforeinstallprompt',e=>{e.preventDefault();deferred=e;action.textContent='نصب اپ';hint.textContent='سامان را به‌صورت اپ روی گوشی نصب کن.';show()});
 window.addEventListener('appinstalled',()=>{deferred=null;dismiss()});
 const hideIfStandalone=()=>{if(standalone())dismiss()};window.matchMedia('(display-mode: standalone)').addEventListener?.('change',hideIfStandalone);
 setTimeout(()=>{if(!deferred&&!standalone()&&!dismissed()){hint.textContent=isAndroid&&isChrome?'اگر گزینه «نصب اپ» نمایش داده نشد، منوی سه‌نقطه مرورگر را باز کن و «نصب برنامه» یا «افزودن به صفحه اصلی» را انتخاب کن.':'برای نصب کامل، لینک را در مرورگر باز کن؛ بعضی مرورگرهای داخل برنامه فقط میانبر می‌سازند.';action.textContent='راهنمای نصب';show()}},1800);
 action.addEventListener('click',async()=>{if(deferred){try{await deferred.prompt();const choice=await deferred.userChoice;if(choice?.outcome==='accepted')dismiss();else{deferred=null;hint.textContent='هر زمان آماده بودی، از منوی مرورگر گزینه نصب را انتخاب کن.';action.textContent='متوجه شدم'}}catch(e){hint.textContent='از منوی سه‌نقطه مرورگر گزینه نصب را انتخاب کن.';action.textContent='متوجه شدم'}deferred=null;return}dismiss()});
 close?.addEventListener('click',dismiss);
})();
