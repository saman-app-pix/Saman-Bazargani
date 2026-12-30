(function(){
  if(!('serviceWorker' in navigator) || !window.isSecureContext || location.protocol==='file:') return;
  navigator.serviceWorker.register('./service-worker.js').catch(e=>console.warn('Service worker registration skipped',e));

  const currentBuild=document.querySelector('meta[name="saman-build"]')?.content || '';
  const SIG='saman_update_sig_v1', PK='saman_pending_update_v1', NB='saman_update_notified_build_v1';
  let checking=false, lastCheck=0;

  function lsGet(k){try{return localStorage.getItem(k)}catch(_){return null}}
  function lsSet(k,v){try{localStorage.setItem(k,v)}catch(_){}}

  function notifyAllowed(){
    if(typeof Notification==='undefined' || Notification.permission!=='granted') return false;
    if(lsGet('saman_update_notify_enabled')==='0') return false;
    return true;
  }

  async function notifyAvailable(build){
    try{
      if(!notifyAllowed() || !('serviceWorker' in navigator)) return;
      if(lsGet(NB)===build) return;
      lsSet(NB,build);
      const reg=await navigator.serviceWorker.ready;
      await reg.showNotification('نسخهٔ جدید سامان آماده است',{
        body:'برای نصب نسخهٔ جدید، برنامه را ببندید و دوباره باز کنید.',
        icon:'./icons/icon-192.png',
        badge:'./icons/icon-192.png',
        tag:'saman-app-update',
        renotify:false,
        dir:'rtl',
        lang:'fa',
        data:{url:'./'}
      });
    }catch(_){}
  }

  async function check(){
    if(checking || document.hidden) return;
    if(Date.now()-lastCheck < 120000) return;
    lastCheck=Date.now();
    checking=true;
    try{
      const u=new URL(location.href);
      u.searchParams.set('__saman_update_check',String(Date.now()));
      let sig='';
      try{
        const h=await fetch(u.href,{method:'HEAD',cache:'no-store',credentials:'same-origin'});
        if(h.ok) sig=h.headers.get('etag')||h.headers.get('last-modified')||'';
      }catch(_){}
      const seen=lsGet(SIG);
      if(sig && seen && sig===seen) return;
      const r=await fetch(u.href,{cache:'no-store',credentials:'same-origin',headers:{'Cache-Control':'no-cache'}});
      if(!r.ok) return;
      const html=await r.text();
      const m=html.match(/<meta\s+name=["']saman-build["']\s+content=["']([^"']+)["']/i);
      if(!m) return;
      const next=m[1];
      lsSet(SIG, sig || ('build:'+next));
      if(next && currentBuild && next!==currentBuild){
        lsSet(PK,next);
        notifyAvailable(next);
      }
    }catch(e){/* offline or local preview: retry later */}
    finally{checking=false;}
  }

  setTimeout(check,15000);
  setInterval(check,180000);
  document.addEventListener('visibilitychange',()=>{ if(!document.hidden) check(); });
})();
