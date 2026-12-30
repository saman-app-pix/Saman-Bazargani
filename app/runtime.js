
(function(){
  function ensureInner(el){
    var inner=el.firstElementChild;
    if(inner&&inner.classList&&inner.classList.contains('v258-mq'))return inner;
    inner=document.createElement('span');
    inner.className='v258-mq';
    while(el.firstChild)inner.appendChild(el.firstChild);
    el.appendChild(inner);
    return inner;
  }
  function apply(){
    var root=document.getElementById('ledger');
    if(!root)return;
    var titles=root.querySelectorAll('.ledgerSummaryTitle');
    for(var i=0;i<titles.length;i++){
      var el=titles[i];
      var inner=ensureInner(el);
      var overflow=inner.scrollWidth-el.clientWidth;
      if(overflow>4){
        el.classList.add('v258-marquee');
        el.style.setProperty('--v258-shift',overflow+'px');
        /* v260: سرعت رفتن همان سرعت خوانای قبل بماند (۷۲٪ چرخه)، بقیهٔ چرخه توقف کوتاه و بازگشت سریع است. */
        el.style.setProperty('--v258-dur',Math.max(8,Math.round(overflow/16))+'s');
      }else{
        el.classList.remove('v258-marquee');
        el.style.removeProperty('--v258-shift');
        el.style.removeProperty('--v258-dur');
      }
    }
  }
  var t=null;
  function schedule(){ if(t)clearTimeout(t); t=setTimeout(apply,60); }
  function boot(){
    var root=document.getElementById('ledger');
    if(!root)return;
    schedule();
    window.addEventListener('resize',schedule);
    if(typeof MutationObserver!=='undefined'){
      var mo=new MutationObserver(schedule);
      mo.observe(root,{childList:true,subtree:true});
    }
  }
  if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',boot);else boot();
})();
