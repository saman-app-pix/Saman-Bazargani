
(function(){
 const icons={
 users:'<svg viewBox="0 0 24 24"><circle cx="9" cy="8" r="3"/><path d="M3.5 19v-1.5A4.5 4.5 0 0 1 8 13h2a4.5 4.5 0 0 1 4.5 4.5V19M16 5.5a3 3 0 0 1 0 5.8M17 13.5a4 4 0 0 1 3.5 4V19"/></svg>',
 roles:'<svg viewBox="0 0 24 24"><path d="M12 3 20 7v5c0 4.5-3.2 7.5-8 9-4.8-1.5-8-4.5-8-9V7l8-4Z"/><path d="m9 12 2 2 4-4"/></svg>',
 publish:'<svg viewBox="0 0 24 24"><path d="M12 16V4m-4 4 4-4 4 4"/><path d="M5 14v5h14v-5"/></svg>',
 tools:'<svg viewBox="0 0 24 24"><path d="M14 6a5 5 0 0 0-6.5 6.5L3 17l4 4 4.5-4.5A5 5 0 0 0 18 10l-3 3-4-4 3-3Z"/></svg>', settings:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 8.8a3.2 3.2 0 1 0 0 6.4 3.2 3.2 0 0 0 0-6.4Z"/><path d="m19.4 13.5 1.1.9-1.4 2.5-1.4-.5a7.4 7.4 0 0 1-1.6.9l-.2 1.5h-2.9l-.2-1.5a7.4 7.4 0 0 1-1.6-.9l-1.4.5-1.4-2.5 1.1-.9a6.8 6.8 0 0 1 0-1.8l-1.1-.9 1.4-2.5 1.4.5a7.4 7.4 0 0 1 1.6-.9l.2-1.5h2.9l.2 1.5a7.4 7.4 0 0 1 1.6.9l1.4-.5 1.4 2.5-1.1.9a6.8 6.8 0 0 1 0 1.8Z"/></svg>'};
 function makeAccordion(el,id,title,icon,open){
  if(!el||el.dataset.accordionWrapped)return;
  el.dataset.accordionWrapped='1';
  const wrap=document.createElement('section');wrap.className='adminAccordion';wrap.id=id;
  const head=document.createElement('button');head.type='button';head.className='adminAccordionHead';head.setAttribute('aria-expanded',open?'true':'false');
  const hints={ 'مدیریت کاربران':'ساخت حساب، تعیین سمت و تنظیم رمز جدید','مدیریت دسترسی‌ها':'مدیریت سمت‌ها و مجوزهای هر بخش','انتشار اطلاعات':'ساخت فایل بروزرسانی برای کاربران','ابزارها':'ورود و خروجی گرفتن از اطلاعات','تنظیمات':'تغییر رمز عبور حساب کاربری' };
  head.innerHTML='<span class="adminAccordionIcon">'+icon+'</span><span class="adminAccordionTitle">'+title+'<small class="adminAccordionHint">'+(hints[title]||'تنظیمات این بخش')+'</small></span><svg class="adminAccordionChevron" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="m6 9 6 6 6-6"/></svg>';
  const body=document.createElement('div');body.className='adminAccordionBody'+(open?' open':'');const inner=document.createElement('div');inner.className='adminAccordionInner';
  el.parentNode.insertBefore(wrap,el);wrap.append(head,body);body.append(inner);inner.append(el);
  head.addEventListener('click',()=>{const now=head.getAttribute('aria-expanded')!=='true';head.setAttribute('aria-expanded',String(now));body.classList.toggle('open',now)});
 }
 function init(){
  const manage=document.getElementById('pageManage');if(!manage||manage.dataset.v138Ready)return;manage.dataset.v138Ready='1';
  makeAccordion(document.getElementById('adminPanel'),'usersAccordion','مدیریت کاربران',icons.users,false);
  makeAccordion(document.getElementById('rolePanel'),'rolesAccordion','مدیریت دسترسی‌ها',icons.roles,false);
  makeAccordion(document.getElementById('accountSettingsPanel'),'accountSettingsAccordion','تنظیمات',icons.settings,false);
  const cards=[...manage.children].filter(x=>x.classList&&x.classList.contains('card'));
  const pub=cards.find(x=>x.querySelector('#publishBtn'));
  const tool=cards.find(x=>x.querySelector('#exportBtn'));
  makeAccordion(pub,'publishAccordion','انتشار اطلاعات',icons.publish,false);
  makeAccordion(tool,'toolsAccordion','ابزارها',icons.tools,false);
  if(typeof window.__refreshPermissionAccordions==='function')window.__refreshPermissionAccordions();
  const permissionTargets=['adminPanel','rolePanel','publishBtn','exportBtn','importBtn','deleteAll'].map(id=>document.getElementById(id)).filter(Boolean);const pubCard=document.getElementById('publishBtn')?.closest('.card'),toolCard=document.getElementById('exportBtn')?.closest('.card');if(pubCard)permissionTargets.push(pubCard);if(toolCard)permissionTargets.push(toolCard);
  if(permissionTargets.length&&!window.__permissionAccordionObserver){window.__permissionAccordionObserver=new MutationObserver(()=>{if(typeof window.__refreshPermissionAccordions==='function')window.__refreshPermissionAccordions()});permissionTargets.forEach(el=>window.__permissionAccordionObserver.observe(el,{attributes:true,attributeFilter:['class']}));}
 }
 if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',init,{once:true});else init();
})();
