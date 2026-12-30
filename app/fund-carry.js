
(function(){
  function directChild(parent,sel){
    if(!parent)return null;
    var ch=parent.children;
    for(var i=0;i<ch.length;i++){var c=ch[i];if(c&&c.matches&&c.matches(sel))return c}
    return null;
  }
  function decorate(){
    var api=window.__sbFundsApi;if(!api)return;
    var box=document.getElementById('driverFundsList');if(!box)return;
    var byId={};api.list().forEach(function(f){byId[String(f.id)]=f});
    var cards=box.querySelectorAll('.fundCard[data-fund-id]');
    for(var i=0;i<cards.length;i++){
      var card=cards[i];
      var f=byId[String(card.getAttribute('data-fund-id'))];if(!f)continue;
      var pending=api.pending(f),arrived=api.arrived(f);
      /* وضعیت واریزی منتقل‌شده: نشان وضعیت در جای خودش و نشان «منتقل شده» دقیقاً زیر آن */
      var top=card.querySelector('.fundTop');
      if(top){
        var col=directChild(top,'.v258PillCol');
        if(!col){
          var base=directChild(top,'.statusPill');
          if(base){col=document.createElement('div');col.className='v258PillCol';top.appendChild(col);col.appendChild(base);}
        }
        if(col){
          var pill=directChild(col,'.statusPill');
          var badge=directChild(col,'.v258CarryBadge');
          if(pending){
            var carryLabel='فردا';
            try{var _lbl=api.targetLabel&&api.targetLabel(f);if(_lbl)carryLabel=_lbl}catch(_){}
            if(pill){
              if(pill.textContent!=='منتقل شده به '+carryLabel)pill.textContent='منتقل شده به '+carryLabel;
              if(pill.className!=='statusPill v258CarriedPill')pill.className='statusPill v258CarriedPill';
            }
            if(badge)badge.remove();
          }else if(arrived){
            if(!badge&&pill){
              badge=document.createElement('span');badge.className='statusPill v258CarryBadge';col.appendChild(badge);
            }
            if(badge&&badge.textContent!=='منتقل شده')badge.textContent='منتقل شده';
          }else if(badge){badge.remove();}
        }
      }
      /* واریزی منتقل‌شده دقیقاً مثل «برگشت به صندوق»: بدون ویرایش و بدون حذف */
      if(pending||arrived){
        var rm=card.querySelectorAll('.fundEditAction,.fundDeleteAction,[data-fund-edit],[data-fund-delete]');
        for(var r=0;r<rm.length;r++){try{rm[r].remove()}catch(_){}}
      }
      /* دکمهٔ انتقال به فردا / لغو انتقال */
      var actions=card.querySelector('.fundCardActions');
      if(actions){
        var ex=actions.querySelector('.fundCarryAction');
        var want=api.canCarry()&&!api.marked(f)&&api.untouched(f)&&!api.closed(f)&&!arrived;
        if(!want){
          if(ex)ex.remove();
        }else{
          var target=pending?'undo':'carry';
          if(!ex||ex.getAttribute('data-mode')!==target){
            if(ex)ex.remove();
            var b=document.createElement('button');
            b.type='button';b.className='fundIconAction fundCarryAction';b.setAttribute('data-mode',target);
            if(target==='undo'){
              b.setAttribute('data-fund-carry-undo',String(f.id));
              b.title='لغو انتقال به فردا';b.setAttribute('aria-label','لغو انتقال به فردا');
              b.innerHTML='<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 14 4 9l5-5"/><path d="M4 9h11a5 5 0 0 1 0 10h-3"/></svg>';
            }else{
              b.setAttribute('data-fund-carry',String(f.id));
              b.title='انتقال به فردا';b.setAttribute('aria-label','انتقال به فردا');
              b.innerHTML='<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 12h13"/><path d="m12 6 6 6-6 6"/></svg>';
            }
            actions.appendChild(b);
          }
        }
      }
    }
  }
  var timer=null;
  function schedule(){if(timer)clearTimeout(timer);timer=setTimeout(decorate,40);}
  function boot(){
    var box=document.getElementById('driverFundsList');
    if(box){
      box.addEventListener('click',function(e){
        var api=window.__sbFundsApi;if(!api)return;
        var undo=e.target.closest('[data-fund-carry-undo]');
        if(undo){api.toggle(undo.getAttribute('data-fund-carry-undo'));return;}
        var carry=e.target.closest('[data-fund-carry]');
        if(carry){api.toggle(carry.getAttribute('data-fund-carry'));}
      });
      if(typeof MutationObserver!=='undefined'){
        var mo=new MutationObserver(schedule);
        mo.observe(box,{childList:true,subtree:true});
      }
    }
    schedule();
  }
  if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',boot);else boot();
})();
