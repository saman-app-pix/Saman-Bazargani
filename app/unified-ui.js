
(function(){
 'use strict';
 var modal=document.getElementById('samanUiModal');
 if(!modal){
  window.uiAlert=function(message,options){var o=(options&&typeof options==='object')?options:{};var text=(o.title?o.title+'\n':'')+message;try{alert(text)}catch(e){}return Promise.resolve()};
  window.uiConfirm=function(message){return Promise.resolve(window.confirm?window.confirm(message):false)};
  window.uiPrompt=function(message,value,options){if(value&&typeof value==='object'&&options===undefined){options=value;value=options.value}return Promise.resolve(window.prompt?window.prompt(message,value==null?'':String(value)):null)};
  return;
 }
 var titleEl=document.getElementById('samanUiTitle');
 var textEl=document.getElementById('samanUiText');
 var inputEl=document.getElementById('samanUiInput');
 var iconEl=document.getElementById('samanUiIcon');
 var okBtn=modal.querySelector('[data-ui-ok]');
 var cancelBtn=modal.querySelector('[data-ui-cancel-btn]');
 var shade=modal.querySelector('[data-ui-cancel]');
 var resolver=null,currentKind='alert',lastFocus=null,lockScroll=false;
 var ICONS={
  info:'<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="9"/><path d="M12 10.6v5.9"/><path d="M12 7.6h.01"/></svg>',
  success:'<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="9"/><path d="m8 12.3 2.6 2.6L16.2 9.5"/></svg>',
  error:'<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="9"/><path d="M12 7.4v6"/><path d="M12 16.6h.01"/></svg>',
  question:'<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="9"/><path d="M9.6 9.3a2.5 2.5 0 1 1 3.4 2.3c-.7.3-1 .8-1 1.5v.3"/><path d="M12 16.6h.01"/></svg>',
  pencil:'<svg viewBox="0 0 24 24"><path d="m4 20 4.2-1L19 8.2a2.1 2.1 0 0 0-3-3L5.2 16 4 20Z"/><path d="m14.8 6.5 3 3"/></svg>'
 };
 function finish(value){
  if(!resolver){modal.classList.add('hidden');modal.setAttribute('aria-hidden','true');return}
  var r=resolver;resolver=null;
  modal.classList.add('hidden');modal.setAttribute('aria-hidden','true');
  if(lockScroll){document.body.style.overflow='';lockScroll=false}
  if(lastFocus&&typeof lastFocus.focus==='function'){try{lastFocus.focus()}catch(e){}}
  r(value);
 }
 function show(opts){
  return new Promise(function(resolve){
   if(resolver){var prev=resolver;resolver=null;prev(currentKind==='confirm'?false:null)}
   resolver=resolve;currentKind=opts.kind;
   lastFocus=document.activeElement;
   titleEl.textContent=opts.title||'';
   textEl.textContent=opts.text==null?'':String(opts.text);
   textEl.classList.toggle('samanUiTextEmpty',!textEl.textContent);
   iconEl.innerHTML=ICONS[opts.icon||'info']||ICONS.info;
   iconEl.className='samanUiIcon '+(opts.tone||'');
   var isPrompt=opts.kind==='prompt';
   inputEl.classList.toggle('hidden',!isPrompt);
   if(isPrompt){inputEl.value=opts.value==null?'':String(opts.value);inputEl.placeholder=opts.placeholder||''}
   cancelBtn.classList.toggle('hidden',opts.kind==='alert');
   okBtn.textContent=opts.okText||(opts.kind==='alert'?'باشه':opts.kind==='prompt'?'ثبت':'تأیید');
   okBtn.classList.toggle('danger',!!opts.danger);
   if(!lockScroll){document.body.style.overflow='hidden';lockScroll=true}
   modal.classList.remove('hidden');modal.setAttribute('aria-hidden','false');
   setTimeout(function(){try{(isPrompt?inputEl:okBtn).focus()}catch(e){}},40);
  });
 }
 function normaliseOptions(options){
  if(typeof options==='string') return {title:options};
  return options&&typeof options==='object'?options:{};
 }
 okBtn.addEventListener('click',function(){
  var value=currentKind==='prompt'?String(inputEl.value||''):undefined;
  finish(currentKind==='confirm'?true:currentKind==='prompt'?value:undefined);
 });
 cancelBtn.addEventListener('click',function(){finish(currentKind==='confirm'?false:null)});
 shade.addEventListener('click',function(){finish(currentKind==='confirm'?false:null)});
 inputEl.addEventListener('keydown',function(e){
  if(e.key==='Enter'){e.preventDefault();okBtn.click()}
 });
 document.addEventListener('keydown',function(e){
  if(modal.classList.contains('hidden'))return;
  if(e.key==='Escape'){e.preventDefault();finish(currentKind==='confirm'?false:null)}
 });
 window.uiAlert=function(message,options){
  var o=normaliseOptions(options);
  return show({kind:'alert',title:o.title||'پیام',text:message,icon:o.icon||'info',tone:o.tone||'',okText:o.okText||'باشه',danger:!!o.danger});
 };
 window.uiConfirm=function(message,options){
  var o=normaliseOptions(options);
  return show({kind:'confirm',title:o.title||'تأیید عملیات',text:message,icon:o.icon||'question',okText:o.okText||'تأیید',danger:!!o.danger});
 };
 window.uiPrompt=function(message,value,options){
  if(value&&typeof value==='object'&&options===undefined){options=value;value=options.value}
  var o=normaliseOptions(options);
  return show({kind:'prompt',title:o.title||'ورود اطلاعات',text:message,icon:o.icon||'pencil',value:value,placeholder:o.placeholder||'',okText:o.okText||'ثبت',danger:!!o.danger});
 };
 // Route every legacy alert() through the unified in-app dialog.
 try{window.alert=function(message){window.uiAlert(message)};}catch(e){}

 /* ---------- password UX (items 12 and 13) ---------- */
 var eyeOpen='<svg viewBox="0 0 24 24"><path d="M2.5 12S6 5.8 12 5.8 21.5 12 21.5 12 18 18.2 12 18.2 2.5 12 2.5 12Z"/><circle cx="12" cy="12" r="3"/></svg>';
 var eyeShut='<svg viewBox="0 0 24 24"><path d="M3 3l18 18"/><path d="M10.6 6.1A9.4 9.4 0 0 1 12 6c6 0 9.5 6 9.5 6a16.5 16.5 0 0 1-3.1 3.7"/><path d="M6.2 7.4A16.8 16.8 0 0 0 2.5 12S6 18 12 18a9.6 9.6 0 0 0 3.4-.6"/><path d="M9.9 9.9a3 3 0 0 0 4.2 4.2"/></svg>';
 function enhancePasswordFields(){
  var list=document.querySelectorAll('input[type="password"]');
  for(var i=0;i<list.length;i++){
   var input=list[i];
   if(input.dataset.samanPwEnhanced==='1')continue;
   if(input.closest('.samanPwWrap')){input.dataset.samanPwEnhanced='1';continue}
   input.dataset.samanPwEnhanced='1';
   var wrap=document.createElement('span');wrap.className='samanPwWrap';
   input.parentNode.insertBefore(wrap,input);wrap.appendChild(input);
   var eye=document.createElement('button');eye.type='button';eye.className='samanPwEye';eye.innerHTML=eyeOpen;
   eye.setAttribute('aria-label','نمایش رمز عبور');eye.setAttribute('title','نمایش رمز عبور');
   (function(inp,btn){
    btn.addEventListener('click',function(e){
     e.preventDefault();
     var reveal=inp.type==='password';
     inp.type=reveal?'text':'password';
     btn.innerHTML=reveal?eyeShut:eyeOpen;
     btn.setAttribute('aria-label',reveal?'پنهان کردن رمز عبور':'نمایش رمز عبور');
     btn.setAttribute('title',reveal?'پنهان کردن رمز عبور':'نمایش رمز عبور');
    });
   })(input,eye);
   wrap.appendChild(eye);
   if(input.id==='settingsConfirmPassword'){
    wrap.classList.add('hasMatch');
    var mark=document.createElement('span');mark.className='samanPwMatch';mark.setAttribute('data-for','settingsConfirmPassword');mark.setAttribute('aria-live','polite');
    wrap.appendChild(mark);
   }
  }
 }
 function passwordScore(v){
  if(!v)return 0;
  var s=0;
  if(v.length>=8)s++;
  if(v.length>=12)s++;
  if(/[a-z]/.test(v)&&/[A-Z]/.test(v))s++;
  if(/[0-9]/.test(v))s++;
  if(/[^A-Za-z0-9]/.test(v))s++;
  if(/[آ-ی]/.test(v))s++;
  return Math.max(1,Math.min(4,s));
 }
 function ensureStrengthMeter(){
  var inp=document.getElementById('settingsNewPassword');
  if(!inp)return null;
  var meter=document.getElementById('samanStrengthMeter');
  if(!meter){
   var host=inp.closest('.samanPwWrap')||inp;
   meter=document.createElement('div');meter.id='samanStrengthMeter';meter.className='samanStrength';meter.setAttribute('data-score','0');
   meter.innerHTML='<div class="samanStrengthBars"><i></i><i></i><i></i><i></i></div><span class="samanStrengthLabel">قدرت رمز: خیلی ضعیف</span>';
   host.parentNode.insertBefore(meter,host.nextSibling);
  }
  return meter;
 }
 function updateStrength(){
  var inp=document.getElementById('settingsNewPassword');var meter=ensureStrengthMeter();
  if(!inp||!meter)return;
  var v=inp.value;var score=v?passwordScore(v):0;
  meter.setAttribute('data-score',String(score));
  var bars=meter.querySelectorAll('.samanStrengthBars i');
  for(var i=0;i<bars.length;i++)bars[i].classList.toggle('on',!!v&&i<score);
  var labels=['قدرت رمز: خیلی ضعیف','قدرت رمز: خیلی ضعیف','قدرت رمز: ضعیف','قدرت رمز: متوسط','قدرت رمز: قوی'];
  var label=meter.querySelector('.samanStrengthLabel');
  if(label)label.textContent=labels[score]||labels[0];
 }
 function updateMatch(){
  var a=document.getElementById('settingsNewPassword'),b=document.getElementById('settingsConfirmPassword');
  var mark=document.querySelector('.samanPwMatch[data-for="settingsConfirmPassword"]');
  if(!a||!b||!mark)return;
  var ok=b.value.length>0&&b.value===a.value;
  var bad=b.value.length>0&&b.value!==a.value;
  mark.classList.toggle('show',ok||bad);
  mark.classList.toggle('bad',bad);
  mark.innerHTML=ok?'<svg viewBox="0 0 24 24"><path d="m6 12.5 3.6 3.6L18 7.8"/></svg>':'';
  mark.setAttribute('title',ok?'تکرار رمز مطابقت دارد':'تکرار رمز مطابقت ندارد');
 }
 function initPasswordUi(){enhancePasswordFields();ensureStrengthMeter();updateStrength();updateMatch()}
 var pending=false;
 function schedulePasswordUi(){if(pending)return;pending=true;setTimeout(function(){pending=false;initPasswordUi()},60)}
 document.addEventListener('input',function(e){
  var id=e.target&&e.target.id;
  if(id==='settingsNewPassword'||id==='settingsConfirmPassword'){updateStrength();updateMatch()}
 },true);
 document.addEventListener('click',function(){schedulePasswordUi()},true);
 document.addEventListener('click',function(e){
  if(!e.target.closest('#changeOwnPassword'))return;
  var inp=document.getElementById('settingsNewPassword');
  if(!inp||!inp.value)return;
  if(passwordScore(inp.value)<=1){
   e.preventDefault();e.stopImmediatePropagation();
   window.uiAlert('رمز عبور بسیار ضعیف است. رمزی انتخاب کن که دست‌کم هشت نویسه داشته باشد و ترکیبی از حرف، عدد و نشانه باشد.','رمز عبور ضعیف');
  }
 },true);
 if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',initPasswordUi,{once:true});else initPasswordUi();

 /* ---------- keep permission-driven UI fresh when the cloud state changes ---------- */
 document.addEventListener('saman:cloud-state-applied',function(){schedulePasswordUi();try{if(typeof window.__refreshPermissionAccordions==='function')window.__refreshPermissionAccordions()}catch(e){}try{if(typeof window.__syncBioSetting==='function')window.__syncBioSetting()}catch(e){}try{if(typeof window.__runFundDayAutomation==='function')window.__runFundDayAutomation()}catch(e){}});

 /* ---------- PWA helpers (items 10 and 11) ---------- */
 try{
  if('serviceWorker' in navigator&&window.isSecureContext&&location.protocol!=='file:'){
   navigator.serviceWorker.register('./service-worker.js',{scope:'./'}).catch(function(){});
  }
 }catch(e){}
})();
