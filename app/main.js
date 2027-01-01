
(function(){
'use strict';
const $=id=>document.getElementById(id);
const APP='bazargani_saman_v1', TXK=APP+'_tx', UK=APP+'_users', UPK=APP+'_lastUpdate', FUND_K=APP+'_driver_funds', FUND_DAY_CLOSE_K=APP+'_driver_fund_day_closures', CLEAR_K=APP+'_clear_v1', DEL_K=APP+'_deleted_v1', RECON_K=APP+'_recons', PEOPLE_K=APP+'_people', PTYPE_K=APP+'_person_types';
// Supabase cloud connection (publishable key; safe to include in browser code).
const SUPABASE_URL='https://eiobajtihwxdlfxufmbg.supabase.co';
const SUPABASE_PUBLISHABLE_KEY='sb_publishable_Jw-XUnzexgGbJO011YDdIw_MJsMitbi';
const supabase=window.supabase?.createClient(SUPABASE_URL,SUPABASE_PUBLISHABLE_KEY,{auth:{persistSession:true,autoRefreshToken:true,detectSessionInUrl:false,experimental:{passkey:true}}});
const DISCOUNT_POOL_K=APP+'_discount_pool';
const CLOUD_KEYS=[TXK,UK,UPK,FUND_K,FUND_DAY_CLOSE_K,APP+'_roles',APP+'_procurement',APP+'_quotes',DISCOUNT_POOL_K,APP+'_recons','bazargani_last_publish_v1',CLEAR_K,DEL_K,PEOPLE_K,PTYPE_K];
// v232: فهرست‌های اصلی که هرگز نباید با نسخهٔ ناقص/کهنه بازنویسی شوند و همیشه «اجتماعی» ادغام می‌شوند.
const CORE_ARRAY_KEYS=[TXK,FUND_K,APP+'_procurement',APP+'_quotes',DISCOUNT_POOL_K,RECON_K,PEOPLE_K];
let cloudUser=null,cloudSyncTimer=null,cloudSyncBusy=false,cloudSyncAgain=false,cloudRealtimeChannel=null,cloudPollTimer=null,lastCloudUpdatedAt='';
let cloudClearKeys=new Set();
// v223: کلیدهای تغییرکردهٔ محلی که هنوز به سرور نرفته‌اند (پایدار در localStorage).
const DIRTY_K='bazargani_dirty_keys_v1';
let cloudDirtyKeys=(()=>{try{const a=JSON.parse(localStorage.getItem(DIRTY_K)||'[]');return new Set(Array.isArray(a)?a:[])}catch(_){return new Set()}})();
function persistDirtyKeys(){try{if(cloudDirtyKeys.size)localStorage.setItem(DIRTY_K,JSON.stringify([...cloudDirtyKeys]));else localStorage.removeItem(DIRTY_K)}catch(_){}}
// v217: cloudReady جلوی push قبل از تکمیل ورود را می‌گیرد؛ cloudDamaged نشان می‌دهد
// ردیف ابری ناقص است (متن باگ قبلی) و نباید دادهٔ محلی را پاک کند.
let cloudReady=false,cloudRecoveryDone=false,cloudDamaged=false;
// v268: در صورت پرشدن حافظهٔ محلی (QuotaExceeded)، مقدار در همین حافظهٔ موقت نگه داشته می‌شود
// تا هیچ داده‌ای گم نشود و برنامه هنگام باز شدن دوباره با صفحهٔ ورود مواجه نشود.
const __lsFail=Object.create(null);
let driverFunds=load(FUND_K,[]), driverFundDayClosures=load(FUND_DAY_CLOSE_K,{});
let txs=load(TXK,[]),users=load(UK,[]),current=null,mode='deposit',editingId=null;
let discountPool=load(DISCOUNT_POOL_K,[]);
// v255: اشخاص (تأمین‌کننده/مشتری/همکار/سایر) + نوع‌های شخص + طرح پس‌زمینهٔ کارت‌ها
let persons=load(PEOPLE_K,[]);
let personTypes=load(PTYPE_K,['تأمین‌کننده','مشتری','همکار','سایر']);
let peoplePattern=(()=>{try{return localStorage.getItem('bazargani_people_pattern_v1')||'rings'}catch(_){return 'rings'}})();
let purchaseInvoicePhoto='',purchaseInvoiceChanged=false;
function loadNumberStyle(){try{localStorage.setItem('bazargani_number_style_v1','en')}catch(e){}return 'en'}
function loadCurrency(){try{return localStorage.getItem('bazargani_currency_v1')||'rial'}catch(e){return 'rial'}}
let numberStyle=loadNumberStyle(),currencyChoice=loadCurrency();
const fa=n=>new Intl.NumberFormat('en-US',{useGrouping:true,maximumFractionDigits:0}).format(Math.round(Number(n)||0));
const currencyUnit=()=>currencyChoice==='toman'?'تومان':'ریال';
const money=n=>fa(currencyChoice==='toman'?(Number(n)||0)/10:(Number(n)||0));
const moneyInputValue=n=>Math.round((Number(n)||0)/(currencyChoice==='toman'?10:1));
const toRial=n=>num(n)*(currencyChoice==='toman'?10:1);
function applyNumberStyle(){document.body.classList.remove('persian-numbers')}
function applyCurrencyStyle(){document.querySelectorAll('[data-currency]').forEach(b=>b.classList.toggle('active',b.dataset.currency===currencyChoice));}

const num=s=>Number(String(s||'').replace(/[\s,٬،]/g,'').replace(/[۰-۹]/g,d=>'۰۱۲۳۴۵۶۷۸۹'.indexOf(d)))||0;
const persianDate=d=>{const parts=new Intl.DateTimeFormat('en-US-u-ca-persian',{year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(d);const get=t=>parts.find(x=>x.type===t)?.value||'';return `${get('year')}/${get('month')}/${get('day')}`};
const today=()=>persianDate(new Date());
const nowParts=()=>{const d=new Date();return {date:persianDate(d),time:new Intl.DateTimeFormat('en-US',{hour:'2-digit',minute:'2-digit',hour12:false}).format(d),iso:d.toISOString()}};
const esc=s=>String(s??'').replace(/[&<>"']/g,m=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#039;'}[m]));
const sourceText=s=>s==='cashbox'?'تنخواه':s==='driver'?'کارت رانندگان':s==='person'?'حساب شخص':s==='official'?'واریز مستقیم از حساب شرکت':s==='credit'?'اعتبار خرید بعدی':s==='return'?'مرجوعی':s==='debt'?'بدهی اشخاص':'ترکیبی';
function load(k,f){if(Object.prototype.hasOwnProperty.call(__lsFail,k))return __lsFail[k];try{return JSON.parse(localStorage.getItem(k)||JSON.stringify(f))}catch(e){return f}}
// v232: به هر رکوردِ «تغییرکرده» یک مهر زمان (_m) می‌زند تا ادغام چنددستگاهی بتواند
// تازه‌ترین نسخه را تشخیص دهد و هیچ رکوردی با نسخهٔ کهنه‌تر بازنویسی/پاک نشود.
function stampChangedRecords(k,v){
 if(!Array.isArray(v))return v;
 let prev=[];try{prev=JSON.parse(localStorage.getItem(k)||'[]')}catch(_){prev=[]}
 const strip=o=>{if(!o||typeof o!=='object')return '';const c={...o};delete c._m;return JSON.stringify(c)};
 const prevMap=new Map((Array.isArray(prev)?prev:[]).filter(r=>r&&r.id!=null).map(r=>[String(r.id),r]));
 const now=Date.now();
 v.forEach(r=>{if(!r||r.id==null)return;const p=prevMap.get(String(r.id));if(!p||strip(p)!==strip(r))r._m=now});
 return v;
}
function save(k,v,opts){
 if(CORE_ARRAY_KEYS.includes(k)){try{stampChangedRecords(k,v)}catch(_){}}
 try{localStorage.setItem(k,JSON.stringify(v));delete __lsFail[k]}catch(e){__lsFail[k]=v;console.warn('Local save failed',k,e)}
 try{deviceSet(k,v)}catch(e){console.warn('Device mirror unavailable; local save succeeded for',k,e)}
 if(CLOUD_KEYS.includes(k)){
  // v231: مقدار خالی به‌طور پیش‌فرض «کثیف» نمی‌شود تا نصب تازه یا اجرای آغازین
  // با آرایهٔ خالی، دادهٔ ابری را پاک نکند. برای پاک‌سازی آگاهانه از {force:true} استفاده می‌شود.
  if(opts&&opts.force){cloudClearKeys.add(k);cloudDirtyKeys.add(k);persistDirtyKeys();scheduleCloudSync(k)}
  else if(!isEmptyCloudValue(v)){cloudDirtyKeys.add(k);persistDirtyKeys();scheduleCloudSync(k)}
  else if(cloudDirtyKeys.delete(k))persistDirtyKeys()
 }
}
// v231: پاک‌سازی کلیدهای کثیفِ تهیِ باقی‌مانده از نسخه‌های قبلی (چیزی برای فرستادن ندارند).
function pruneEmptyDirtyKeys(){let changed=false;for(const k of [...cloudDirtyKeys]){if(!localHasValue(k)){cloudDirtyKeys.delete(k);changed=true}}if(changed)persistDirtyKeys()}
// v231: ماندهٔ تعهد «روزهای بعد» در تراکنش خرید (برای خارج‌کردن از ماندهٔ حساب).
function basketRemainingOf(x){if(!x||x.deposit)return 0;return Math.max(0,Number(x.purchaseBasket&&x.purchaseBasket.remaining)||0)}
// v231: زمان آخرین «حذف آگاهانهٔ کل اطلاعات» (برای تفکیک پاک‌سازی عمدی از بازنویسی ناخواسته با مقدار خالی).
function clearMarkerAt(v){try{if(v==null)return 0;const o=typeof v==='string'?JSON.parse(v):v;return Number(o&&o.at)||0}catch(_){return 0}}
// v231: بازسازی درخواست‌های خریدِ ازدست‌رفته از روی اتصال‌های تأمین در تراکنش‌ها.
function rebuildProcurementFromTxs(){
 try{
  if(!Array.isArray(txs)||!txs.some(t=>t&&t.supplyLink&&t.supplyLink.requestId!=null))return false;
  const existing=new Set((Array.isArray(procurement)?procurement:[]).map(r=>String(r.id)));
  const groups=new Map();
  txs.forEach(t=>{
   const link=t&&t.supplyLink;
   if(!link||link.requestId==null)return;
   const rid=String(link.requestId);
   if(existing.has(rid))return;
   let g=groups.get(rid);
   if(!g){g={id:link.requestId,label:'',items:new Map(),dates:[]};groups.set(rid,g)}
   if(!g.label&&link.requestLabel)g.label=String(link.requestLabel);
   if(t.date)g.dates.push(String(t.date));
   (Array.isArray(link.items)?link.items:[]).forEach(li=>{
    const idx=Number(li.index);
    if(!Number.isFinite(idx))return;
    const prev=g.items.get(idx)||{};
    g.items.set(idx,{...prev,
     name:li.name||prev.name||'کالا',
     unit:li.unit||prev.unit||'',
     pack:Number(li.pack||prev.pack||0),
     qty:Number((li.requestedQty!=null?li.requestedQty:prev.qty)||prev.qty||li.qty||0),
     date:String(li.date||prev.date||t.date||today()),
     deliveryDate:String(li.deliveryDate||prev.deliveryDate||t.purchaseDeliveryDate||''),
     deliveryDelayDays:Number(li.deliveryDelayDays||prev.deliveryDelayDays||0),
     purchaseBonusSameQty:Number(li.purchaseBonusSameQty||prev.purchaseBonusSameQty||0),
     purchaseBonusItems:Array.isArray(li.purchaseBonusItems)?li.purchaseBonusItems:(prev.purchaseBonusItems||[])});
   });
  });
  if(!groups.size)return false;
  const created=[];
  groups.forEach(g=>{
   const idxs=[...g.items.keys()];
   const maxIdx=idxs.length?Math.max(...idxs):0;
   const items=[];
   for(let i=0;i<=maxIdx;i++){
    const base=g.items.get(i);
    if(base){
     items.push({...base,status:'bought',boughtQty:Number(base.qty)||0,requestedQtyAtPurchase:Number(base.qty)||0,warehouseReceived:false,recovered:true,buyerName:''});
    }else{
     items.push({name:'—',qty:0,pack:0,unit:'',date:(g.dates.slice().sort()[0]||today()),status:'bought',warehouseReceived:false,recovered:true,placeholder:true});
    }
   }
   created.push({id:g.id,title:g.label||('درخواست خرید #'+g.id),requesterId:'',requesterName:'',approvalStatus:'approved',approvedBy:'بازیابی خودکار',createdDate:(g.dates.slice().sort()[0]||today()),items,recoveredFromTxs:true,recovered:true});
  });
  if(!created.length)return false;
  procurement=created.concat(Array.isArray(procurement)?procurement:[]);
  save(PROC_K,procurement);
  console.info('v231: rebuilt procurement from transaction supply links',created.length);
  return true;
 }catch(e){console.warn('rebuildProcurementFromTxs failed',e);return false}
}
// v217: کمک‌تابع‌های مقایسه/ادغام ابری
function isEmptyCloudValue(v){if(v===null||v===undefined)return true;if(Array.isArray(v))return v.length===0;if(typeof v==='object')return Object.keys(v).length===0;if(typeof v==='string')return v.trim()===''||v==='[]'||v==='{}';return false}
function localHasValue(k){try{const raw=localStorage.getItem(k);if(raw===null)return false;return !isEmptyCloudValue(JSON.parse(raw))}catch(_){return false}}
function cloudHasKey(state,k){return !!state&&typeof state==='object'&&Object.prototype.hasOwnProperty.call(state,k)}
function sameCloudTime(a,b){if(!a||!b)return false;const ta=Date.parse(a),tb=Date.parse(b);if(Number.isFinite(ta)&&Number.isFinite(tb))return ta===tb;return String(a)===String(b)}
function localArrayLen(k){try{const v=JSON.parse(localStorage.getItem(k)||'null');return Array.isArray(v)?v.length:0}catch(_){return 0}}
function isCloudDamaged(cloudState){if(!cloudState||typeof cloudState!=='object')return false;return CLOUD_CORE_KEYS.some(k=>localHasValue(k)&&!cloudHasKey(cloudState,k))}
function reloadFromLocal(){txs=load(TXK,[]);users=load(UK,[]);driverFunds=load(FUND_K,[]);driverFundDayClosures=load(FUND_DAY_CLOSE_K,{});roles=load(RK,null);if(roles)roles=roles.map(r=>({...r,permissions:normalizePerms(r.permissions)}));procurement=load(PROC_K,[]);quotes=load(QUOTE_K,[]);discountPool=load(DISCOUNT_POOL_K,[])||[];recons=load(RECON_K,[])||[];try{if(pruneOrphanFundAllocations())save(FUND_K,driverFunds)}catch(_e){}try{if(reconcileBasketSettlements())save(TXK,txs)}catch(_e){}}
// v232: کمکی‌های ادغام بی‌زیان بین نسخهٔ محلی و ابری.
function readLocalArray(k){try{const v=JSON.parse(localStorage.getItem(k)||'[]');return Array.isArray(v)?v:[]}catch(_){return []}}
function loadDeletions(){try{const d=JSON.parse(localStorage.getItem(DEL_K)||'{}');return (d&&typeof d==='object')?d:{}}catch(_){return {}}}
function tombFor(deletions,key){const t=deletions&&deletions[key];return (t&&typeof t==='object')?t:{}}
function addDeletion(key,id){try{const d=loadDeletions();d[key]=d[key]||{};d[key][String(id)]=Date.now();save(DEL_K,d)}catch(_){}}
function mergeDeletionMaps(a,b){
 const out=Object.assign({},a||{});
 Object.keys(b||{}).forEach(k=>{
  const src=b[k]||{},dst=Object.assign({},out[k]||{});
  Object.keys(src).forEach(id=>{const ts=Number(src[id])||0;if(!dst[id]||Number(dst[id])<ts)dst[id]=ts});
  out[k]=dst;
 });
 return out;
}
// v232: انتخاب بین دو رکورد با شناسهٔ یکسان. رکورد «بازیابی‌شده» هرگز بر رکورد واقعی
// غلبه نمی‌کند؛ در غیر این صورت رکورد با مهر زمان (_m) تازه‌تر برنده است و در تساوی،
// طرفِ مرجّح (prefer: 'cloud' هنگام خواندن، 'local' هنگام نوشتن) انتخاب می‌شود.
function pickNewerRecord(a,b,prefer){
 if(!a)return b;if(!b)return a;
 const ar=a.recovered===true,br=b.recovered===true;
 if(ar!==br)return ar?b:a;
 const am=Number(a._m)||0,bm=Number(b._m)||0;
 if(am!==bm)return am>bm?a:b;
 return prefer==='cloud'?b:a;
}
// v269: ادغام امنِ رکورد تراکنش. اگر رکورد برنده (تازه‌تر) ریزفهرست‌های سبد/مصرف کارت
// رانندگان را از دست داده باشد (آرایهٔ خالی) و رکورد دیگر آن‌ها را داشته باشد، آن‌ها را
// قرض می‌گیریم و ماندهٔ سبد را بازمحاسبه می‌کنیم تا دادهٔ تسویهٔ سبد با یک ویرایش
// هم‌زمان روی دستگاه دیگر پاک نشود. اگر برنده خودش ردیفی داشته باشد دست‌نخورده می‌ماند.
function mergeTxRecord(a,b,prefer){
 const base=pickNewerRecord(a,b,prefer);
 if(!base||!a||!b||a===b||typeof base!=='object')return base;
 const other=(base===a)?b:a;if(!other||typeof other!=='object')return base;
 const out=Object.assign({},base);
 const clone=s=>(s&&typeof s==='object')?Object.assign({},s):s;
 const wb=base.purchaseBasket,ob=other.purchaseBasket;
 if(wb&&ob){
  const ws=Array.isArray(wb.settlements)?wb.settlements:[];
  const os=Array.isArray(ob.settlements)?ob.settlements:[];
  if(!ws.length&&os.length){
   const nb=Object.assign({},wb,{settlements:os.map(clone)});
   const amt=Math.max(0,Number(nb.amount)||0);
   const settled=nb.settlements.reduce((s,x)=>s+Math.max(0,Number(x&&x.amount)||0),0);
   nb.remaining=Math.max(0,amt-settled);
   if(nb.remaining<=0.000001){nb.settledDate=nb.settledDate||wb.settledDate||ob.settledDate||'';nb.settledBy=nb.settledBy||wb.settledBy||ob.settledBy||''}
   out.purchaseBasket=nb;
  }
 }
 const wu=Array.isArray(base.driverFundUses)?base.driverFundUses:[];
 const ou=Array.isArray(other.driverFundUses)?other.driverFundUses:[];
 const wBasket=wu.filter(u=>u&&u.basket),oBasket=ou.filter(u=>u&&u.basket);
 if(!wBasket.length&&oBasket.length)out.driverFundUses=wu.filter(u=>!(u&&u.basket)).concat(oBasket.map(clone));
 const uses=Array.isArray(out.driverFundUses)?out.driverFundUses:[];
 if(uses.length){
  const sum=uses.reduce((s,u)=>s+Math.max(0,Number(u&&u.amount)||0),0);
  out.purchaseDriver=Math.max(Number(base.purchaseDriver)||0,Number(other.purchaseDriver)||0,sum);
 }
 return out;
}
// v232: اجتماع رکوردهای دو آرایه بر اساس id بدون حذف هیچ رکوردی؛ حذف‌های عمدی (tombstone)
// اعمال می‌شوند. localOnly یعنی محلی رکوردهایی دارد که ابر ندارد و باید به ابر برگردند.
function mergeCoreArray(localArr,cloudArr,tomb,prefer,key){
 const l=Array.isArray(localArr)?localArr:[],c=Array.isArray(cloudArr)?cloudArr:[];
 const lm=new Map(),cm=new Map();
 // v232: عناصر بدون id (اگر وجود داشته باشند) هرگز حذف نمی‌شوند؛ جداگانه نگه داشته می‌شوند.
 const orphans=[],orphanSeen=new Set();
 const addOrphan=r=>{let s;try{s=JSON.stringify(r)}catch(_){s=String(r)}if(!orphanSeen.has(s)){orphanSeen.add(s);orphans.push(r)}};
 l.forEach(r=>{if(r&&r.id!=null)lm.set(String(r.id),r);else if(r!=null)addOrphan(r)});
 c.forEach(r=>{if(r&&r.id!=null)cm.set(String(r.id),r);else if(r!=null)addOrphan(r)});
 const ids=[...new Set([...lm.keys(),...cm.keys()])];
 const out=[];let localOnly=false;
 ids.forEach(id=>{
  if(tomb&&tomb[id]!=null)return;
  const a=lm.get(id),b=cm.get(id);
  if(a&&!b)localOnly=true;
  const pick=(key===TXK)?mergeTxRecord(a,b,prefer):pickNewerRecord(a,b,prefer);
  if(pick)out.push(pick);
 });
 return {arr:out.concat(orphans),localOnly};
}
// v217/v232: هرگز کلید محلی‌ای که در ابر نیست حذف نمی‌شود؛ و اگر ردیف ابری ناقص
// (آسیب‌دیده) باشد، مقدار ابری روی دادهٔ محلیِ موجود بازنویسی نمی‌شود. فهرست‌های اصلی
// (تراکنش‌ها، درخواست‌های خرید، استعلام‌ها، واریزی‌ها) همیشه «اجتماعی» ادغام می‌شوند تا
// هیچ دستگاهی با نسخهٔ ناقص/کهنه، رکوردهای موجود در سرور را پاک نکند.
function applyCloudStateToLocal(cloudState){
 if(!cloudState||typeof cloudState!=='object')return;
 const damaged=isCloudDamaged(cloudState);cloudDamaged=damaged;
 const cloudClear=clearMarkerAt(cloudState[CLEAR_K]);
 let localClear=0;try{localClear=clearMarkerAt(localStorage.getItem(CLEAR_K))}catch(_){}
 const cloudWantsClear=cloudClear>localClear;
 // ابتدا حذف‌های عمدی را با هم یکی کن (اجتماعی، با تازه‌ترین زمان).
 try{
  const merged=mergeDeletionMaps(loadDeletions(),(cloudState[DEL_K]&&typeof cloudState[DEL_K]==='object')?cloudState[DEL_K]:{});
  localStorage.setItem(DEL_K,JSON.stringify(merged));deviceSet(DEL_K,merged);
 }catch(_){}
 const deletions=loadDeletions();
 for(const k of CLOUD_KEYS){
  if(k===DEL_K)continue;
  if(cloudDirtyKeys.has(k))continue;
  const hasCloud=cloudHasKey(cloudState,k);
  const v=hasCloud?cloudState[k]:undefined;
  if(CORE_ARRAY_KEYS.includes(k)){
   const localArr=readLocalArray(k);
   const hasLocal=localArr.length>0;
   if(!hasCloud){
    if(hasLocal){cloudDamaged=true;cloudDirtyKeys.add(k);persistDirtyKeys();try{scheduleCloudSync(k)}catch(_){}}
    continue;
   }
   if(cloudWantsClear){
    try{localStorage.setItem(k,'[]');deviceSet(k,[])}catch(_){}
    continue;
   }
   if(isEmptyCloudValue(v)&&hasLocal){cloudDamaged=true;cloudDirtyKeys.add(k);persistDirtyKeys();try{scheduleCloudSync(k)}catch(_){};continue}
   const merged=mergeCoreArray(localArr,Array.isArray(v)?v:[],tombFor(deletions,k),'cloud',k);
   try{localStorage.setItem(k,JSON.stringify(merged.arr));deviceSet(k,merged.arr)}catch(e){console.warn('Apply cloud key failed',k,e)}
   if(merged.localOnly){cloudDamaged=true;cloudDirtyKeys.add(k);persistDirtyKeys();try{scheduleCloudSync(k)}catch(_){}}
   continue;
  }
  if(!hasCloud)continue;
  if(v===null)continue;
  if(damaged&&localHasValue(k))continue;
  if(isEmptyCloudValue(v)&&localHasValue(k)&&!cloudWantsClear){cloudDamaged=true;continue}
  if((k===UK||k===RK)&&Array.isArray(v)&&localArrayLen(k)>v.length)continue;
  try{localStorage.setItem(k,JSON.stringify(v));deviceSet(k,v)}catch(e){console.warn('Apply cloud key failed',k,e)}
 }
}
// v217: بازیابی یک‌بارهٔ کلیدهایی که محلی مقدار دارند ولی در ابر خالی/غایب‌اند.
async function recoverCloudState(cloudState){
 if(!supabase||!cloudUser||!cloudReady)return false;
 const src=(cloudState&&typeof cloudState==='object')?cloudState:{};
 const keys=[];
 for(const k of CLOUD_CORE_KEYS){
  if(k===UK||k===RK)continue;
  if(!localHasValue(k))continue;
  if(!cloudHasKey(src,k)||isEmptyCloudValue(src[k]))keys.push(k);
 }
 const admin=(typeof isAdmin==='function')&&isAdmin();
 if(admin){
  for(const k of [UK,RK]){
   if(!localHasValue(k))continue;
   const cloudLen=Array.isArray(src[k])?src[k].length:0;
   if(localArrayLen(k)>cloudLen)keys.push(k);
  }
 }
 const uniq=[...new Set(keys)];
 if(!uniq.length)return false;
 console.info('v217 cloud recovery: restoring keys from this device',uniq);
 await pushCloudState('recover',uniq);
 return true;
}
// v217: بازیابی دستی از این دستگاه (فقط مدیر) — کل دادهٔ محلی را با ادغام می‌فرستد.
async function restoreFromThisDevice(){
 if(!(typeof isAdmin==='function'&&isAdmin())){alert('این کار فقط برای مدیر اصلی است.');return}
 if(!(supabase&&cloudUser&&cloudReady)){alert('برای بازیابی، اتصال آنلاین لازم است.');return}
 const count=(CLOUD_CORE_KEYS.filter(localHasValue)).length;
 if(!count){alert('روی این دستگاه اطلاعاتی برای بازیابی پیدا نشد.');return}
 if(!(await window.uiConfirm('همهٔ اطلاعات موجود روی این دستگاه با اطلاعات ابری ادغام و به سرور فرستاده می‌شود. ادامه بدهم؟')))return;
 try{cloudRecoveryDone=true;await pushCloudState('full');showCloudNotice('بازیابی انجام شد؛ اطلاعات این دستگاه به سرور منتقل شد.')}
 catch(e){console.error('Manual restore failed',e);showCloudNotice('بازیابی ناموفق بود؛ اتصال اینترنت را بررسی کن.')}
}

function cloudSnapshot(keys=CLOUD_KEYS){const state={};for(const k of keys){try{const raw=localStorage.getItem(k);if(raw!==null)state[k]=JSON.parse(raw)}catch(_){}}return state}
function scheduleCloudSync(k){if(!supabase||!cloudUser||!cloudReady)return;if(k&&CLOUD_KEYS.includes(k)){cloudDirtyKeys.add(k);persistDirtyKeys()}clearTimeout(cloudSyncTimer);cloudSyncTimer=setTimeout(()=>{cloudSyncTimer=null;pushCloudState()},300)}
// v217: نوشتن با ادغام سطح‌بالای سمت سرور (RPC) تا هیچ کلیدی پاک نشود؛ در نبود RPC
// یک خواندن-تغییر-نوشتن امن انجام می‌شود. حالت 'recover' فقط کلیدهای مشخص را می‌فرستد.
async function pushCloudState(mode='auto',onlyKeys=null){
 if(!supabase||!cloudUser||!cloudReady)return;
 if(cloudSyncBusy){cloudSyncAgain=true;return}
 cloudSyncBusy=true;
 const sentKeys=[];
 try{
  let pushKeys=null;
  if(Array.isArray(onlyKeys)&&onlyKeys.length)pushKeys=onlyKeys;
  else if(mode==='auto'&&cloudDirtyKeys.size)pushKeys=[...cloudDirtyKeys];
  const state=cloudSnapshot(Array.isArray(pushKeys)&&pushKeys.length?pushKeys:CLOUD_KEYS);
  // v231: مقادیر خالی هرگز به ابر فرستاده نمی‌شوند مگر با درخواست صریح پاک‌سازی (cloudClearKeys).
  for(const k of Object.keys(state)){if(isEmptyCloudValue(state[k])&&!cloudClearKeys.has(k)){delete state[k];if(cloudDirtyKeys.delete(k))persistDirtyKeys()}}
  // v232: پیش از نوشتن، فهرست‌های اصلی را با نسخهٔ تازهٔ ابری «اجتماعی» کن تا یک دستگاه
  // کهنه/ناقص هرگز نتواند رکوردهای موجود در سرور را پاک کند. حذف‌های عمدی هم‌زمان منتقل می‌شوند.
  try{
   const coreInState=Object.keys(state).filter(k=>CORE_ARRAY_KEYS.includes(k)&&!cloudClearKeys.has(k));
   if(coreInState.length){
    const {data:cur}=await supabase.from('saman_app_state').select('state').eq('id','main').maybeSingle();
    const cloudNow=(cur&&cur.state&&typeof cur.state==='object')?cur.state:{};
    const cloudClearAt=clearMarkerAt(cloudNow[CLEAR_K]);
    let localClearAt=0;try{localClearAt=clearMarkerAt(localStorage.getItem(CLEAR_K))}catch(_){}
    if(cloudClearAt>localClearAt){
     // سرور عمداً پاک شده و این دستگاه هنوز خبر ندارد: رکوردهای قدیمی را دوباره نساز.
     coreInState.forEach(k=>{delete state[k]});
    }else{
     const mergedDel=mergeDeletionMaps(loadDeletions(),(cloudNow[DEL_K]&&typeof cloudNow[DEL_K]==='object')?cloudNow[DEL_K]:{});
     try{localStorage.setItem(DEL_K,JSON.stringify(mergedDel));deviceSet(DEL_K,mergedDel)}catch(_){}
     coreInState.forEach(k=>{
      const merged=mergeCoreArray(state[k],Array.isArray(cloudNow[k])?cloudNow[k]:[],tombFor(mergedDel,k),'local',k);
      state[k]=merged.arr;
     });
     state[DEL_K]=mergedDel;
    }
   }
  }catch(e){console.warn('v232 pre-push cloud union failed; sending local copy',e)}
  if(!Object.keys(state).length)return;
  for(const k of Object.keys(state))sentKeys.push(k);
  const updatedAt=new Date().toISOString();
  let saved=null;
  try{
   const {data,error}=await supabase.rpc('merge_app_state',{patch:state});
   if(error)throw error;
   const row=Array.isArray(data)?data[0]:data;
   if(!row||typeof row!=='object')throw new Error('merge_app_state returned no row');
   saved={state:row.state,updated_at:row.updated_at};
  }catch(rpcError){
   console.warn('merge_app_state RPC unavailable; using read-modify-write upsert',rpcError);
   const {data:current,error:readError}=await supabase.from('saman_app_state').select('state').eq('id','main').maybeSingle();
   if(readError)throw readError;
   const base=(current&&current.state&&typeof current.state==='object')?current.state:{};
   const merged=Object.assign({},base,state);
   const {error:writeError}=await supabase.from('saman_app_state').upsert({id:'main',state:merged,updated_by:cloudUser.id,updated_at:updatedAt},{onConflict:'id'});
   if(writeError)throw writeError;
   saved={state:merged,updated_at:updatedAt};
  }
  lastCloudUpdatedAt=saved.updated_at||updatedAt;
  if(sentKeys.length){for(const k of sentKeys){cloudDirtyKeys.delete(k);cloudClearKeys.delete(k)}persistDirtyKeys()}
 }catch(e){console.error('Cloud save failed',e);showCloudNotice('ذخیره آنلاین انجام نشد؛ اتصال اینترنت را بررسی کن.');try{if(typeof showConnLock==='function')showConnLock()}catch(_){}}
 finally{cloudSyncBusy=false;if(cloudSyncAgain){cloudSyncAgain=false;scheduleCloudSync()}}
}
async function pullCloudState(seedIfEmpty=true){
 const {data,error}=await supabase.from('saman_app_state').select('state,updated_at,updated_by').eq('id','main').maybeSingle();
 if(error)throw error;
 lastCloudUpdatedAt=data?.updated_at||lastCloudUpdatedAt;
 const cloudState=(data&&data.state&&typeof data.state==='object')?data.state:{};
 if(!Object.keys(cloudState).length){
  if(seedIfEmpty&&cloudReady)await pushCloudState('full');
  reloadFromLocal();
  try{migrateInvoicePhotosLocal()}catch(_mp){}
  if(!((Array.isArray(procurement)?procurement:[]).length)&&rebuildProcurementFromTxs()){try{showCloudNotice('درخواست‌های خرید از روی تراکنش‌ها بازیابی شد.')}catch(_){}}
  return data;
 }
 applyCloudStateToLocal(cloudState);
 reloadFromLocal();
 try{migrateInvoicePhotosLocal()}catch(_mp){}try{syncInvoicePhotosCloud()}catch(_sp){}
 if(cloudDamaged&&!cloudRecoveryDone){cloudRecoveryDone=true;recoverCloudState(cloudState).catch(e=>console.warn('Cloud recovery failed',e))}
 // v231: اگر ابر و دستگاه هر دو فهرست خرید را از دست داده‌اند، آن را از اتصال‌های تأمین تراکنش‌ها بازسازی کن.
 if(!((Array.isArray(procurement)?procurement:[]).length)&&rebuildProcurementFromTxs()){
  try{showCloudNotice('درخواست‌های خرید از روی تراکنش‌ها بازیابی شد.')}catch(_){}
  try{if(typeof renderProcurement==='function')renderProcurement()}catch(_){}
  try{if(typeof renderWarehouse==='function')renderWarehouse()}catch(_){}
  try{if(typeof renderPricing==='function')renderPricing()}catch(_){}
 }
 if(cloudDirtyKeys.size&&cloudReady)pushCloudState().catch(e=>console.warn('Pending local changes push failed',e));
 return data;
}
function showCloudNotice(message){let n=document.getElementById('cloudStatusNotice');if(!n){n=document.createElement('div');n.id='cloudStatusNotice';n.style.cssText='position:fixed;z-index:20000;bottom:12px;left:12px;right:12px;padding:10px 14px;background:#7b3428;color:#fff;border-radius:10px;font-size:13px;text-align:center';document.body.appendChild(n)}n.textContent=message;n.style.display='block';setTimeout(()=>{if(n)n.style.display='none'},5000)}
function usernameEmail(username){return String(username||'').trim().toLowerCase()+'@saman.app'}
function applyIncomingCloudState(state, updatedAt=''){if(!state||typeof state!=='object')return;applyCloudStateToLocal(state);lastCloudUpdatedAt=updatedAt||lastCloudUpdatedAt;reloadFromLocal();try{migrateInvoicePhotosLocal()}catch(_mp){}try{syncInvoicePhotosCloud()}catch(_sp){}if(cloudDamaged&&!cloudRecoveryDone){cloudRecoveryDone=true;recoverCloudState(state).catch(()=>{})}if(!((Array.isArray(procurement)?procurement:[]).length)&&rebuildProcurementFromTxs()){try{showCloudNotice('درخواست‌های خرید از روی تراکنش‌ها بازیابی شد.')}catch(_){}}current=users.find(x=>String(x.username).toLowerCase()===String(cloudUser?.email||'').split('@')[0])||current;if(current){try{renderAll();applyPermissions();try{if(typeof window.__refreshPermissionAccordions==='function')window.__refreshPermissionAccordions()}catch(_e){}try{document.dispatchEvent(new CustomEvent('saman:cloud-state-applied'))}catch(_e){}if(typeof renderDriverFunds==='function')renderDriverFunds();if(typeof renderProcurement==='function')renderProcurement();if(typeof renderWarehouse==='function')renderWarehouse();if(typeof renderPricing==='function')renderPricing();if(typeof renderUsers==='function'&&(isAdmin()||can('manageUsers')))renderUsers();if(typeof renderRoles==='function'&&(isAdmin()||can('manageRoles')))renderRoles()}catch(e){console.warn('Cloud refresh display failed',e)}}}
async function refreshCloudIfChanged(){if(!supabase||!cloudUser||cloudSyncBusy||document.hidden||!cloudReady)return;try{const {data,error}=await supabase.from('saman_app_state').select('updated_at,updated_by').eq('id','main').maybeSingle();if(error)throw error;if(!data?.updated_at)return;if(sameCloudTime(data.updated_at,lastCloudUpdatedAt))return;if(String(data.updated_by||'')===String(cloudUser.id)){lastCloudUpdatedAt=data.updated_at;return}const {data:full,error:fullError}=await supabase.from('saman_app_state').select('state,updated_at').eq('id','main').maybeSingle();if(fullError)throw fullError;if(!full?.state)return;applyIncomingCloudState(full.state,full.updated_at)}catch(e){console.warn('Cloud polling failed',e);try{if(typeof showConnLock==='function')showConnLock()}catch(_){}}}
async function connectCloudRealtime(){if(!supabase||!cloudUser)return;if(cloudRealtimeChannel){try{await supabase.removeChannel(cloudRealtimeChannel)}catch(_){}}cloudRealtimeChannel=supabase.channel('saman-app-state-live-'+cloudUser.id).on('postgres_changes',{event:'*',schema:'public',table:'saman_app_state',filter:'id=eq.main'},payload=>{if(!cloudUser||!payload.new?.state||!payload.new?.updated_at)return;const isOwn=String(payload.new.updated_by||'')===String(cloudUser.id);if(isOwn){lastCloudUpdatedAt=payload.new.updated_at;return}if(!sameCloudTime(payload.new.updated_at,lastCloudUpdatedAt))applyIncomingCloudState(payload.new.state,payload.new.updated_at)}).subscribe((status)=>{if(status==='SUBSCRIBED')refreshCloudIfChanged()});if(cloudPollTimer)clearInterval(cloudPollTimer);cloudPollTimer=setInterval(refreshCloudIfChanged,3000);setTimeout(refreshCloudIfChanged,300)}
function flushPendingSync(){if(!supabase||!cloudUser||!cloudReady||!cloudDirtyKeys.size)return;if(cloudSyncTimer){clearTimeout(cloudSyncTimer);cloudSyncTimer=null}pushCloudState()}
document.addEventListener('visibilitychange',()=>{if(!document.hidden)refreshCloudIfChanged();else flushPendingSync()});window.addEventListener('focus',()=>refreshCloudIfChanged());window.addEventListener('pagehide',flushPendingSync);window.addEventListener('beforeunload',flushPendingSync);
const DEVICE_DB='bazargani_saman_device_v1';
let deviceDb=null;
function openDeviceDB(){return new Promise((resolve,reject)=>{if(!window.indexedDB)return reject(new Error('IndexedDB unavailable'));const req=indexedDB.open(DEVICE_DB,1);req.onupgradeneeded=()=>{if(!req.result.objectStoreNames.contains('kv'))req.result.createObjectStore('kv')};req.onsuccess=()=>{deviceDb=req.result;resolve(deviceDb)};req.onerror=()=>reject(req.error)})}
function deviceGet(k){return new Promise((resolve,reject)=>{if(!deviceDb)return resolve(null);const req=deviceDb.transaction('kv','readonly').objectStore('kv').get(k);req.onsuccess=()=>resolve(req.result===undefined?null:req.result);req.onerror=()=>reject(req.error)})}
function deviceSet(k,v){if(!deviceDb)return;try{const tx=deviceDb.transaction('kv','readwrite');tx.objectStore('kv').put(v,k)}catch(e){}}
async function hydrateDevice(){try{await openDeviceDB()}catch(e){return false}
 const keys=[TXK,UK,UPK,RK,PROC_K,QUOTE_K,FUND_K,DEL_K,RECON_K,'bazargani_last_publish_v1','bazargani_session_v1'];
 const values=await Promise.all(keys.map(k=>deviceGet(k)));
 keys.forEach((k,i)=>{const v=values[i];if(v!==null){const s=typeof v==='string'?v:JSON.stringify(v);try{localStorage.setItem(k,s);delete __lsFail[k]}catch(e){let pv=v;if(typeof v==='string'){try{pv=JSON.parse(v)}catch(_){pv=v}}__lsFail[k]=pv}}else{const raw=localStorage.getItem(k);if(raw!==null){try{deviceSet(k,JSON.parse(raw))}catch(e){deviceSet(k,raw)}}}});
 txs=load(TXK,[]);users=load(UK,[]);return true}
const isStrongPassword=p=>typeof p==='string'&&p.length>=10&&/[a-z]/.test(p)&&/[A-Z]/.test(p)&&/\d/.test(p);
const RK=APP+'_roles';
const defaultPermissions={homeView:true,cardFinance:false,cardProcurement:false,cardFundManager:false,financeReconcile:false,financeReconcileLedger:false,txView:false,depositCreate:false,depositEdit:false,depositDelete:false,purchaseCreate:false,purchaseEdit:false,purchaseDelete:false,withdrawCreate:false,withdrawEdit:false,withdrawDelete:false,fundUse:false,ledgerView:true,ledgerEdit:false,pricingView:false,pricingEdit:false,pricingFinalize:false,pricingReturn:false,procurementView:false,procurementListView:true,procurementCreate:false,procurementApprove:false,procurementReturn:false,supplyUpdate:false,quoteCreate:false,quoteView:true,quoteRespond:false,quoteEdit:false,warehouseView:false,warehouseReceive:false,warehouseEdit:false,warehouseReturn:false,fundView:false,fundManage:false,fundAllocate:false,fundReturn:false,fundCloseDay:false,fundSplit:false,fundCarry:false,cashboxCharge:false,manage:false,manageUsers:false,manageRoles:false,settingsView:true,peopleView:true,peopleCreate:false,peopleEdit:false,peopleExport:false,import:false,export:false,publish:false,deleteAll:false};
// v200: نقشهٔ گروه‌بندی‌شدهٔ دسترسی‌ها برای صفحهٔ مدیریت سمت‌ها. هر آیتم: [کلید, عنوان, توضیح]
const PERM_GROUPS=[
 {id:'home',title:'خانه و داشبورد',icon:'home',items:[
   ['homeView','مشاهدهٔ صفحهٔ خانه','نمایش داشبورد و اعداد کلی'],
   ['cardFinance','کارت مانده حساب','نمایش کارت ماندهٔ کل حساب'],
   ['cardProcurement','کارت وضعیت درخواست‌های خرید','نمایش خلاصهٔ درخواست‌های باز'],
   ['cardFundManager','کارت واریزی امروز کارت رانندگان','نمایش کارت ویژهٔ صندوق'],['financeReconcile','ثبت انجام مغایرت‌گیری (کارت مانده حساب)','ثبت عدم مغایرت در کارت مانده حساب، بدون نمایش ردیف در گردش حساب'],['financeReconcileLedger','نمایش ثبت مغایرت‌گیری در گردش حساب','با این مجوز، هنگام ثبت مغایرت‌گیری یک ردیف هم در گردش حساب نمایش داده می‌شود']]},
 {id:'tx',title:'ثبت تراکنش',icon:'plus',items:[
   ['txView','مشاهدهٔ تراکنش‌های ثبت‌شده (فقط نمایش)','دیدن فهرست تراکنش‌ها بدون امکان ثبت'],
   ['depositCreate','ثبت واریزی','افزودن واریزی جدید'],
   ['depositEdit','ویرایش واریزی','تغییر واریزی‌های ثبت‌شده'],
   ['depositDelete','حذف واریزی','پاک‌کردن واریزی'],
   ['purchaseCreate','ثبت خرید','افزودن خرید جدید'],
   ['purchaseEdit','ویرایش خرید','تغییر خریدهای ثبت‌شده'],
   ['purchaseDelete','حذف خرید','پاک‌کردن خرید'],
   ['withdrawCreate','ثبت برداشت','افزودن برداشت جدید (نقدی/کارت رانندگان/سبد تخفیفات)'],
   ['withdrawEdit','ویرایش برداشت','تغییر برداشت‌های ثبت‌شده'],
   ['withdrawDelete','حذف برداشت','پاک‌کردن برداشت'],
   ['fundUse','استفاده از واریزی‌های صندوق','تخصیص واریزی رانندگان به خرید']]},
 {id:'ledger',title:'گردش حساب',icon:'list',items:[
   ['ledgerView','مشاهدهٔ گردش حساب','دیدن فهرست تراکنش‌ها'],
   ['ledgerEdit','ویرایش و حذف ردیف‌ها','اصلاح یا حذف از داخل گردش']]},
 {id:'people',title:'اشخاص',icon:'list',items:[
    ['peopleView','مشاهدهٔ صفحهٔ اشخاص','دیدن فهرست اشخاص و گردش حساب هر شخص'],
     ['peopleCreate','افزودن شخص','تعریف شخص یا شرکت جدید'],
     ['peopleEdit','ویرایش مشخصات شخص','اصلاح نام، نوع، تماس و ماندهٔ اولیهٔ شخص'],
     ['peopleExport','خروجی اکسل گردش شخص','گرفتن فایل خروجی گردش حساب یک شخص']]},
  {id:'pricing',title:'قیمت‌گذاری',icon:'tag',items:[
   ['pricingView','مشاهدهٔ قیمت‌گذاری','دیدن تب قیمت‌گذاری'],
   ['pricingEdit','ثبت و ویرایش قیمت','واردکردن قیمت پایهٔ کالاها'],
   ['pricingFinalize','نهایی‌سازی سند قیمت','بستن سند قیمت یک نوبت تحویل'],
   ['pricingReturn','بازگشت پارت به انبار','برگرداندن یک نوبت تحویل از قیمت‌گذاری به فهرست «در راه» انبار']]},
 {id:'proc',title:'بازرگانی (خرید و استعلام)',icon:'cart',items:[
   ['procurementView','مشاهدهٔ تب بازرگانی','دیدن درخواست‌ها و وضعیت تأمین'],
   ['procurementListView','مشاهدهٔ فهرست تأمین','دیدن درخواست‌های باز و خریداری‌شده‌ها بدون امکان اقدام'],
   ['procurementCreate','ثبت درخواست خرید','ساخت درخواست جدید'],
   ['procurementApprove','تأیید درخواست خرید','تأیید یا رد درخواست'],
   ['supplyUpdate','ثبت نتیجهٔ تأمین','ثبت خریداری‌شده یا ناموجود'],
   ['quoteCreate','ثبت درخواست استعلام','ساخت استعلام قیمت'],
   ['quoteView','مشاهدهٔ نتایج استعلام','دیدن منابع و قیمت‌ها'],
   ['quoteRespond','افزودن منبع و قیمت','ثبت قیمت از یک منبع'],
   ['quoteEdit','ویرایش و حذف منبع و قیمت','اصلاح پاسخ‌های استعلام'],
   ['procurementReturn','تعیین تکلیف برگشتی بازرگانی','تأیید نهایی برگشتی و ارسال مجدد درخواست به انبار']]},
 {id:'wh',title:'انبار',icon:'box',items:[
   ['warehouseView','مشاهدهٔ انبار','دیدن اقلام و موجودی'],
   ['warehouseReceive','ثبت دریافت انبار','ثبت ورود کالا به انبار'],
   ['warehouseEdit','ویرایش کرایه و اشانتیون دریافت','اصلاح اطلاعات تحویل'],
   ['warehouseReturn','برگشت کالا به بازرگانی برای ویرایش','ارسال درخواست برگشت از انبار به بازرگانی']]},
 {id:'fund',title:'صندوق و کارت رانندگان',icon:'wallet',items:[
   ['fundView','مشاهدهٔ کارت رانندگان','دیدن گردش کارت رانندگان'],
   ['fundManage','ثبت واریزی کارت رانندگان','ثبت واریزی و ورود گروهی از فایل اکسل'],
   ['fundAllocate','تخصیص مصرف از واریزی','مصرف‌کردن واریزی در خرید یا تنخواه'],
   ['fundReturn','برگشت مانده به صندوق','برگرداندن واریزی دست‌نخورده'],
   ['fundCloseDay','بستن پروندهٔ روز','بستن حساب واریزی‌های یک روز'],
   ['fundSplit','تفکیک واریزی کارت رانندگان','جدا کردن بخشی از یک واریزی به نام واریزی تازه با همان نام راننده'],
   ['fundCarry','انتقال واریزی به روز بعد','انتقال یک واریزی دست‌نخورده به فهرست فردا'],
   ['cashboxCharge','ثبت شارژ تنخواه','افزودن وجه به تنخواه مسئول خرید']]},
 {id:'admin',title:'پنل کاربری',icon:'gear',items:[
   ['manage','ورود به پنل کاربری','دسترسی به تب مدیریت'],
   ['manageUsers','مدیریت کاربران','ساخت، ویرایش و حذف کاربر'],
   ['manageRoles','مدیریت سمت و دسترسی','ساخت سمت و تنظیم مجوزها'],
   ['settingsView','تنظیمات حساب و رمز عبور','تغییر رمز و کلید عبور'],
   ]},
 {id:'tools',title:'ابزارها و انتشار',icon:'tool',items:[
   ['import','ورود از فایل اکسل','بارگذاری اطلاعات از فایل'],
   ['export','خروجی اکسل','گرفتن فایل خروجی'],
   ['publish','ساخت فایل بروزرسانی','انتشار اطلاعات برای کاربران'],
   ['deleteAll','حذف همهٔ تراکنش‌ها','پاک‌کردن کل داده‌های مالی']]}
];
// v200: یکسان‌سازی مجوزهای ذخیره‌شده (تبدیل کلیدهای قدیمی به کلیدهای دقیق)
function normalizePerms(p){p=p&&typeof p==='object'?p:{};const out={...defaultPermissions};const legacy={add:['depositCreate','purchaseCreate','txView'],home:['homeView'],ledger:['ledgerView'],pricing:['pricingView'],procurement:['procurementView'],supplyView:['procurementView'],supplyCreate:['procurementCreate'],supplyApprove:['procurementApprove'],fundManage:['fundManage','fundView'],warehouseView:['warehouseView'],fundReturn:['fundReturn'],tools:['import','export','publish','deleteAll']};for(const lk of Object.keys(legacy)){if(lk in p){const v=p[lk]===true;legacy[lk].forEach(g=>{if(!(g in p))out[g]=v})}}for(const k of Object.keys(defaultPermissions)){if(k in p)out[k]=p[k]===true}return out}
let openUsers=new Set(),openRoles=new Set();
const PROC_K=APP+'_procurement', QUOTE_K=APP+'_quotes';
let procurement=load(PROC_K,[]),quotes=load(QUOTE_K,[]),recons=load(RECON_K,[])||[],procDraft=[],listModes={supply:'open',quote:'open'},supplyArchiveView=false;
let forcedSupplyLink=null;
let calView=null;
let roles=load(RK,null);
// v217: کلیدهای اصلی داده که همیشه باید در ردیف ابری حاضر باشند. نبودِ هرکدام
// (در حالی که محلی مقدار دارد) یعنی ردیف ابری ناقص/آسیب‌دیده است و نباید
// اجازه داد دادهٔ محلی را پاک کند.
const CLOUD_CORE_KEYS=[TXK,UK,FUND_K,FUND_DAY_CLOSE_K,RK,PROC_K,QUOTE_K,DISCOUNT_POOL_K,RECON_K];
if(!roles){roles=[{id:'manager',name:'مدیر',desc:'دسترسی کامل مدیریتی',permissions:{home:true,add:true,ledger:true,manage:true,export:true,import:true,deleteAll:true,publish:true,viewerUpdate:true,procurement:false}},{id:'viewer',name:'تماشاگر',desc:'مشاهده اطلاعات و دریافت بروزرسانی',permissions:{...defaultPermissions}}];save(RK,roles)}
if(!users.length)users=[{id:'admin',name:'عادل مجیری',username:'admin',role:'admin',roleId:'manager'}];
if(!users.some(u=>u.role==='admin'))users.unshift({id:'admin',name:'عادل مجیری',username:'admin',role:'admin',roleId:'manager'});
users=users.map(({passwordHash,...u})=>{if(!u.roleId)u.roleId=u.role==='admin'?'manager':'viewer';if(!Array.isArray(u.roleIds))u.roleIds=[u.roleId];return u;});
save(UK,users);
function isAdmin(){return current?.role==='admin'}
function userRoleIds(u){return Array.isArray(u?.roleIds)&&u.roleIds.length?u.roleIds:[u?.roleId||'viewer']}
function getRole(u=current){const ids=[...new Set([...(Array.isArray(u?.roleIds)?u.roleIds:[]),u?.roleId].filter(Boolean).map(String))];const assigned=ids.map(id=>roles.find(r=>String(r.id)===id)).filter(Boolean);const permissions={...defaultPermissions};const seen={};for(const r of assigned){for(const [key,value] of Object.entries(r.permissions||{})){if(!(key in seen)){permissions[key]=false;seen[key]=true}permissions[key]=permissions[key]||value===true}}return {id:assigned.map(r=>r.id).join('+')||'viewer',name:assigned.map(r=>r.name).join('، ')||'تماشاگر',permissions}}
// v200: تنها منبع حقیقت، تیک‌های دقیق هستند. کلیدهای قدیمی برای سازگاری به کلیدهای دقیق نگاشت می‌شوند.
function can(p){if(isAdmin())return true;const r=getRole(current)?.permissions||{};if(p==='add')return !!(r.depositCreate||r.purchaseCreate);if(p==='home')return !!r.homeView;if(p==='ledger')return !!r.ledgerView;if(p==='pricing')return !!r.pricingView;if(p==='procurement')return !!r.procurementView;if(p==='supplyView')return !!r.procurementView;if(p==='supplyCreate')return !!r.procurementCreate;if(p==='supplyApprove')return !!r.procurementApprove;if(p==='tools')return !!(r.import||r.export||r.publish||r.deleteAll);return !!r[p]}
function canViewTx(){return isAdmin()||can('txView')||can('depositCreate')||can('purchaseCreate')||canManageFunds()||canUseFunds()}
function canSeeManage(){return isAdmin()||can('manage')||can('manageUsers')||can('manageRoles')||can('settingsView')}
// v235: برداشت تا ۳ روز پس از ثبت قابل ویرایش است.
function withinLedgerEditWindow(x,days){const dk=dateKey(x&&x.date);if(!/^\d{8}$/.test(dk))return true;const cutoff=dateKey(addJalaliDays(today(),-(Number(days)||3)));if(!/^\d{8}$/.test(cutoff))return true;return dk>=cutoff}
function canEditLedgerRow(x){if(!x)return false;if(isWithdrawTx(x))return (isAdmin()||can('ledgerEdit')||can('depositEdit')||can('purchaseEdit')||can('withdrawEdit'))&&withinLedgerEditWindow(x);return x.deposit?(can('ledgerEdit')||can('depositEdit')):(can('ledgerEdit')||can('purchaseEdit'))}
function canDeleteLedgerRow(x){if(!x)return false;if(isWithdrawTx(x))return isAdmin()||can('ledgerEdit')||can('depositDelete')||can('purchaseDelete')||can('withdrawDelete');return x.deposit?(can('ledgerEdit')||can('depositDelete')):(can('ledgerEdit')||can('purchaseDelete'))}
// v229: امکان بارگذاری عکس فاکتور خرید از داخل گردش حساب
function canUploadInvoice(x){if(!x||x.deposit)return false;return isAdmin()||can('ledgerEdit')||can('purchaseEdit')||can('purchaseCreate')}
// v233: برداشت از تنخواه / کارت رانندگان / تعهد فردا
function canWithdraw(){return isAdmin()||can('withdrawCreate')}
function isWithdrawTx(x){return !!(x&&!x.deposit&&Number(x.withdraw)>0)}
function withdrawPartsOf(x){
 const total=Math.max(0,Number(x&&x.withdraw)||0);const src=(x&&x.withdrawSource)||'cashbox';const p=(x&&x.withdrawParts)||{};
 if(p&&Object.keys(p).length){return {cashbox:Math.max(0,Number(p.cashbox)||0),driver:Math.max(0,Number(p.driver)||0),basket:Math.max(0,Number(p.basket)||0)}}
 return {cashbox:src==='cashbox'?total:0,driver:src==='driver'?total:0,basket:src==='basket'?total:0}
}
function withdrawSourceLabel(x){
 const p=withdrawPartsOf(x);const labels=[];
 if(p.cashbox>0)labels.push('تنخواه');if(p.driver>0)labels.push('کارت رانندگان');if(p.basket>0)labels.push('تعهد فردا');
 return labels.length?labels.join(' + '):'تنخواه';
}
// v244: مبلغ مؤثر خرید = مبلغ تخفیف‌خورده (اگر تخفیف ثبت شده باشد) به‌جای مبلغ اولیه تراکنش.
// اگر روی تراکنشی تخفیف ثبت شده باشد، ماندهٔ «پس از این تراکنش» باید با مبلغ جدید محاسبه شود.
function effectivePurchaseOf(x){if(!x)return 0;const p=Number(x.purchase)||0;const d=x.discount;if(d){const old=Number(d.oldPurchase);// v254: تخفیفِ «سبد تخفیفات» (ذخیره‌شده برای خرید دیگر) نباید اصل خرید را کم کند؛ چون آن تخفیف جداگانه در سبد نگه داشته می‌شود و مصرفش جداگانه اثر می‌گذارد. فقط تخفیفِ منتقل‌شده به خرید دیگر اصل خرید را کم می‌کند.
  if(d.pooled===true&&Number.isFinite(old))return Math.max(0,old);const np=Number(d.newPurchase);if(Number.isFinite(np)&&(!Number.isFinite(old)||Math.abs(p-old)<0.5))return Math.max(0,np)}return p}
// v272: برای خریدِ دارای شخص، ماندهٔ تأمین‌نشده به‌صورت خودکار به حساب شخص می‌رود و نباید از تنخواه کسر شود.
// (سیمتریک با سبد «تعهد روزهای بعد» که قبلاً همین کار را برای خریدهای بدون شخص انجام می‌داد.)
function personPurchaseUnpaidOf(x){
 if(!x||x.deposit||isWithdrawTx(x)||!x.personId||x.officialInvoice)return 0;
 const gross=Math.max(0,Number(x.purchase)||0);
 const disc=Math.max(0,Number(x.poolUsed)||0);
 const d=Math.max(0,gross-disc);
 const paid=Math.min(d,Math.max(0,Number(x.purchaseCash)||0)+Math.max(0,Number(x.purchaseDriver)||0)+txDebtTotal(x));
 return Math.max(0,d-paid);
}
function balanceDeltaOf(x){
 if(!x)return 0;
 // v243: واریزی تجمیعی کارت رانندگان در برداشت هم مانند خرید باید داخل مانده حساب بیاید.
 const driverCredit=(Array.isArray(x.driverFundUses)?x.driverFundUses:[]).reduce((sum,u)=>sum+Math.max(0,Number(u.amount)||0),0);
 // v257: بخش «تعهد فردا»ی برداشت تا زمان تسویه از ماندهٔ تنخواه کسر نمی‌شود (سیمتریک با خرید).
 if(isWithdrawTx(x))return -Math.max(0,Number(x.withdraw)||0)+driverCredit+basketRemainingOf(x);
 // v272: اگر خرید سبد «تعهد روزهای بعد» دارد، همان مبنا است؛ وگرنه برای خرید دارای شخص، ماندهٔ تأمین‌نشده به حساب شخص می‌رود.
 const hasBasket=!!(x.purchaseBasket&&!x.deposit);
 const creditBack=hasBasket?basketRemainingOf(x):personPurchaseUnpaidOf(x);
 return (Number(x.deposit)||0)+driverCredit-(x.officialInvoice?0:effectivePurchaseOf(x))+(x.officialInvoice?0:creditBack)+(x.officialInvoice?0:txDebtTotal(x))-(x.officialInvoice?0:(Number(x.freight)||0));
}
function driverFundUsesForAmount(amount){
 let remaining=Math.max(0,Number(amount)||0);const uses=[];
 if(remaining>0){
  driverFunds.filter(fundEligibleForPurchase).forEach(f=>{
   if(remaining<=0)return;
   const take=Math.min(fundAvailable(f),remaining);
   if(take>0.000001){uses.push({fundId:String(f.id),amount:Math.round(take),desc:f.desc||'واریزی کارت رانندگان'});remaining-=take}
  });
 }
 return {uses,remaining:Math.max(0,Math.round(remaining))};
}
function txDocumentFinalized(t){if(!t||t.deposit)return false;if(t.documentApproved===true)return true;if(t.warehouseFreightOnly)return false;const batches=t.pricingBatches;if(!batches||typeof batches!=='object')return false;const normKey=k=>String(k).replace(/[۰-۹]/g,d=>String('۰۱۲۳۴۵۶۷۸۹'.indexOf(d))).replace(/[٠-٩]/g,d=>String('٠١٢٣٤٥٦٧٨٩'.indexOf(d))).replace(/\D/g,'');const recByKey=new Map();Object.keys(batches).forEach(k=>{if(k==='__pending__')return;const rec=batches[k];if(!rec||typeof rec!=='object')return;const nk=normKey(k);if(!recByKey.has(nk))recByKey.set(nk,[]);recByKey.get(nk).push(rec)});if(!recByKey.size)return false;const isDone=k=>{const arr=recByKey.get(normKey(k));return !!arr&&arr.some(rec=>rec.documentApproved===true)};const linked=(t.supplyLink&&Array.isArray(t.supplyLink.items))?t.supplyLink.items:[];const req=linked.length?procurement.find(r=>String(r.id)===String(t.supplyLink.requestId)):null;if(linked.length&&req&&Array.isArray(req.items)){const keys=new Set();let allReceived=true;linked.forEach(li=>{const it=req.items[Number(li.index)];if(!it||!it.warehouseReceived){allReceived=false;return}keys.add(String(it.warehouseBatchId||('wb_'+dateKey(it.warehouseReceivedDate||'')+'_'+dateKey(it.warehouseReceivedTime||''))))});if(!allReceived)return false;if(!keys.size)return false;return [...keys].every(isDone)}return [...recByKey.values()].every(g=>g.some(rec=>rec.documentApproved===true))}
function canDiscountPurchase(x){return !!x&&!x.deposit&&!isWithdrawTx(x)&&!x.virtualUse&&!x.officialInvoice&&!txDocumentFinalized(x)&&!x.discount&&Number(x.purchase)>0&&(isAdmin()||can('ledgerEdit')||can('purchaseEdit')||can('pricingEdit'))}
function purchaseDisplayLabel(x){return String(x&&(x.desc||'')||'خرید').slice(0,80)}
// v216: قفل بخش کارت رانندگان پس از بسته‌شدن پروندهٔ روز واریزی‌ها
let driverEditLock=false,driverEditLockDriverAmount=0,driverEditLockFreightAmount=0;let withdrawDriverLock=false,withdrawDriverLockAmount=0,withdrawDriverLockUses=[];
// v227: هنگام ویرایش خرید، تاریخ ثبت خرید ثابت می‌شود و قابل تغییر نیست
let dateEditLock=false;
let _driverAllocIndex=null,_driverAllocIndexStamp='';
function driverAllocIndex(){
 const stamp=driverFunds.map(f=>String(f.id)).join(',')+':'+driverFunds.reduce((a,f)=>a+((f.allocations||[]).length),0);
 if(_driverAllocIndex&&_driverAllocIndexStamp===stamp)return _driverAllocIndex;
 const byAlloc=new Map(),byTx=new Map();
 driverFunds.forEach(f=>{(f.allocations||[]).forEach(a=>{if(!a)return;if(a.id!=null)byAlloc.set(String(a.id),String(f.id));if(a.txId!=null)byTx.set(String(a.txId),String(f.id))})});
 _driverAllocIndex={byAlloc,byTx};_driverAllocIndexStamp=stamp;return _driverAllocIndex;
}
function txDriverFundIds(x){
 if(!x)return [];
 const ids=new Set();
 (Array.isArray(x.driverFundUses)?x.driverFundUses:[]).forEach(u=>{if(u&&u.fundId!=null)ids.add(String(u.fundId))});
 if(x.driverFundId!=null)ids.add(String(x.driverFundId));
 const idx=driverAllocIndex();
 if(x.driverFundAllocationId!=null){const f=idx.byAlloc.get(String(x.driverFundAllocationId));if(f)ids.add(f)}
 (Array.isArray(x.driverFundAllocationIds)?x.driverFundAllocationIds:[]).forEach(a=>{if(a==null)return;const f=idx.byAlloc.get(String(a));if(f)ids.add(f)});
 const byTx=idx.byTx.get(String(x.id));if(byTx)ids.add(byTx);
 return [...ids];
}
function txHasDriverUsage(x){if(!x)return false;if(txDriverFundIds(x).length)return true;return (Number(x.purchaseDriver)||0)>0.000001||(Number(x.freightDriver)||0)>0.000001}
function txDriverDayClosed(x){
 if(!x)return false;
 const ids=txDriverFundIds(x);
 if(ids.length)return ids.some(id=>{const f=driverFunds.find(g=>String(g.id)===id);return !!f&&!!fundDayClosureOf(String(f.date||''))});
 return !!fundDayClosureOf(String(x.date||''));
}
function txDriverLocked(x){return txHasDriverUsage(x)&&txDriverDayClosed(x)}
function txDriverFullyLocked(x){
 if(!txDriverLocked(x))return false;
 if((Number(x.deposit)||0)>0.000001)return !!txDriverFundIds(x).length||x.driverFundKind==='cashbox'||(Array.isArray(x.driverFundAllocationIds)&&x.driverFundAllocationIds.length>0);
 const total=(Number(x.purchase)||0)+(Number(x.freight)||0);
 const drv=(Number(x.purchaseDriver)||0)+(Number(x.freightDriver)||0);
 return total>0.000001&&drv>=total-0.000001;
}
function setDriverFieldLocked(id,locked){
 const el=$(id);if(!el)return;
 el.disabled=!!locked;
 el.classList.toggle('driverLockedField',!!locked);
 if(locked)el.setAttribute('aria-disabled','true');else el.removeAttribute('aria-disabled');
}
let driverLockSyncBound=false;
function bindDriverLockSync(){
 if(driverLockSyncBound)return;driverLockSyncBound=true;
 const t=$('txPurchase'),c=$('purchaseCash');
 if(t)t.addEventListener('input',syncLockedFromTotal);
 if(c)c.addEventListener('input',syncLockedFromCash);
}
function syncLockedFromTotal(){
 if(!driverEditLock)return;
 const p=Math.max(0,toRial($('txPurchase')?.value)-((typeof v253ActivePurchasePoolAmount==='function')?v253ActivePurchasePoolAmount():0)),drv=Number(driverEditLockDriverAmount)||0;
 let basket=0;
 if(purchaseBasketToggleOn()){
  const max=Math.max(0,p-drv),inp=$('purchaseBasketAmount');
  if(inp&&!inp.dataset.userEdited)inp.value=max?money(max):'';
  basket=Math.max(0,Math.min(toRial(inp?.value||''),max));
 }
 const cash=Math.max(0,p-drv-basket),c=$('purchaseCash');
 if(c)c.value=cash?money(cash):'';
 syncLockedBasketReadonly();
}
// v228: در ویرایش قفل‌شده با «سبد» روشن، ویرایش مبلغ تنخواه کل را ثابت نگه می‌دارد و سبد را بازمحاسبه می‌کند
function syncLockedFromCash(){
 if(!driverEditLock)return;
 const drv=Number(driverEditLockDriverAmount)||0,cash=toRial($('purchaseCash')?.value);
 if(purchaseBasketToggleOn()){
  const p=Math.max(0,toRial($('txPurchase')?.value||'')-((typeof v253ActivePurchasePoolAmount==='function')?v253ActivePurchasePoolAmount():0)),max=Math.max(0,p-drv),b=Math.max(0,Math.min(max-cash,max)),inp=$('purchaseBasketAmount');
  if(inp){inp.dataset.userEdited='1';inp.value=b?money(b):'';}
 }else{
  const total=cash+drv+((typeof v253ActivePurchasePoolAmount==='function')?v253ActivePurchasePoolAmount():0),t=$('txPurchase');
  if(t)t.value=total?money(total):'';
 }
}
// v228: در ویرایش قفل‌شده، اگر تمام مبلغ غیرتنخواه به سبد تبدیل شود همان کادر «سبد» با مبلغ سبد و بدون ویرایش نمایش داده می‌شود؛ در حالت جزئی تنخواه ویرایش‌پذیر می‌ماند
function syncLockedBasketReadonly(){
 const c=$('purchaseCash');if(!c)return;
 if(!driverEditLock){c.readOnly=false;c.classList.remove('driverLockedField');return;}
 const on=purchaseBasketToggleOn();
 const p=toRial($('txPurchase')?.value||''),locked=Number(driverEditLockDriverAmount)||0,max=Math.max(0,p-locked);
 let basket=0;
 if(on){const inp=$('purchaseBasketAmount');basket=Math.max(0,Math.min(toRial(inp?.value||''),max));}
 const full=on&&basket>0.000001&&(max-basket)<=0.000001;
 const sel=$('purchasePart1Source');
 if(sel)sel.value=full?'basket':'cashbox';
 if(full){c.value=basket?money(basket):'';c.readOnly=true;c.classList.add('driverLockedField');}
 else{c.readOnly=false;c.classList.remove('driverLockedField');}
}
function applyDriverEditLock(){
 const lock=!!driverEditLock;
 bindDriverLockSync();
 ['purchaseSource','purchasePart1Source','purchasePart2Source','purchaseDriver','freightSource','freightPart1Source','freightPart2Source','freightDriver','depositType'].forEach(id=>setDriverFieldLocked(id,lock));
 const box=$('purchaseFundOptions');
 if(box)box.querySelectorAll('input,select').forEach(el=>{const fid=el.dataset?el.dataset.purchaseFundAmount:null;let _elig=false;if(fid!=null){const _f=driverFunds.find(g=>String(g.id)===String(fid));_elig=!!_f&&fundEligibleForPurchase(_f)}const lockField=lock&&!_elig;el.disabled=lockField;el.classList.toggle('driverLockedField',lockField)});
 const note=$('driverEditLockNote');
 if(note)note.classList.toggle('hidden',!lock);
 syncLockedBasketReadonly();
}
// v227: در ویرایش خرید، تاریخ ثبت خرید ثابت است و از دکمهٔ تقویم قابل تغییر نیست
function applyDateEditLock(){
 const td=$('txDate');if(!td)return;
 const lock=!!dateEditLock;
 const btn=document.querySelector('[data-open-date="txDate"]');
 if(btn){btn.disabled=lock;btn.classList.toggle('driverLockedField',lock);}
 td.classList.toggle('driverLockedField',lock);
 if(lock){td.setAttribute('aria-disabled','true');td.title='تاریخ ثبت خرید پس از ثبت قابل تغییر نیست.'}
 else{td.removeAttribute('aria-disabled');td.removeAttribute('title')}
}
function roleLabel(u=current){return u?.role==='admin'?'مدیر':userRoleIds(u).map(id=>roles.find(r=>String(r.id)===String(id))?.name).filter(Boolean).join('، ')||'تماشاگر'}
// v218: بازیابی نشست ذخیره‌شدهٔ Supabase — مستقل از sessionStorage و مقاوم در برابر
// قطعی اینترنت یا مسدودبودن دامنهٔ سرور (فیلترینگ). بدون این، پس از بستن اپ کاربر
// مجبور بود دوباره رمز بزند و اگر شبکه مسدود بود کاملاً قفل می‌شد.
function authStorageKey(){try{return 'sb-'+new URL(SUPABASE_URL).hostname.split('.')[0]+'-auth-token'}catch(_){return 'sb-eiobajtihwxdlfxufmbg-auth-token'}}
function readStoredSessionUser(){
 try{
  const key=authStorageKey();
  let raw=localStorage.getItem(key);
  if(!raw){const parts=[];for(let i=0;i<12;i++){const p=localStorage.getItem(key+'.'+i);if(p==null)break;parts.push(p)}if(parts.length)raw=parts.join('')}
  if(!raw){for(let i=0;i<localStorage.length;i++){const k=localStorage.key(i)||'';if(/^sb-.*-auth-token(\.\d+)?$/.test(k)){const v=localStorage.getItem(k);if(v&&v.indexOf('user')>-1){raw=v;break}}}}
  if(!raw)return null;
  let parsed=null;try{parsed=JSON.parse(raw)}catch(_){}
  if(!parsed){try{parsed=JSON.parse(atob(raw))}catch(_){}}
  if(!parsed)return null;
  const user=parsed.user||parsed.currentSession?.user||parsed.session?.user||null;
  return (user&&user.id)?user:null;
 }catch(_){return null}
}
async function getSessionSafe(timeoutMs=5000){
 try{
  const res=await Promise.race([supabase.auth.getSession(),new Promise(resolve=>setTimeout(()=>resolve({__timeout:true}),timeoutMs))]);
  const s=(res&&!res.__timeout)?res.data?.session:null;
  if(s&&s.user)return {session:s,offline:false};
 }catch(e){console.warn('getSession failed',e)}
 const u=readStoredSessionUser();
 if(u)return {session:{user:u},offline:true};
 return null;
}
async function connSelfTest(){
 const out=$('connTestResult');if(!out)return;
 const btn=$('connTestBtn');if(btn)btn.disabled=true;
 out.style.color='#4a5963';out.textContent='در حال بررسی…';
 const t0=Date.now();let lastError=null,status=0;
 for(let attempt=0;attempt<3;attempt++){
  try{
   const ctl=new AbortController();const timer=setTimeout(()=>ctl.abort(),8000);
   const res=await fetch(SUPABASE_URL+'/auth/v1/health',{method:'GET',cache:'no-store',signal:ctl.signal,headers:{apikey:SUPABASE_PUBLISHABLE_KEY}});
   clearTimeout(timer);
   if(res.ok){out.style.color='#1d7a3f';out.textContent='اتصال به سرور سالم است ✅ ('+(Date.now()-t0)+' میلی‌ثانیه)';if(btn)btn.disabled=false;return}
   status=res.status;lastError=null;
  }catch(e){lastError=e;status=0}
  if(attempt<2)await new Promise(r=>setTimeout(r,1200));
 }
 if(!lastError&&status){out.style.color='#9a5b12';out.textContent='سرور پاسخ داد ولی با خطا؛ کد '+status+'. دوباره تلاش کن.'}
 else{out.style.color='#b3261e';out.textContent='دسترسی به سرور از این شبکه برقرار نشد ❌ اگر اینترنت داری، احتمالاً دامنهٔ سرور در شبکهٔ تو مسدود است. Wi‑Fi دیگر یا VPN را امتحان کن.'}
 if(btn)btn.disabled=false;
}
// v217: پیام خطای فارسی و خوانا برای ورود + یک بار تلاش دوباره در خطای شبکه‌ای.
function loginErrorFa(e){
 const msg=String(e?.message||e||'');const name=String(e?.name||'');const all=msg+' '+name;
 if(/Invalid login credentials/i.test(msg))return 'نام کاربری یا رمز عبور اشتباه است.';
 if(/Email not confirmed/i.test(msg))return 'این حساب تأیید نشده است؛ با مدیر تماس بگیر.';
 if(/rate limit|too many/i.test(msg))return 'تلاش‌های ورود زیاد بوده؛ چند دقیقه بعد دوباره امتحان کن.';
 if(/این نام کاربری در فهرست برنامه ثبت نشده است/.test(msg))return msg;
 if(/Failed to fetch|NetworkError|Load failed|fetch failed|network|timeout|ERR_|521|502|503|504/i.test(all))return 'اتصال به سرور برقرار نشد. اینترنت را بررسی کن و دوباره تلاش کن.';
 return msg||'ورود آنلاین ناموفق بود.';
}
function isTransientLoginError(e){const all=String(e?.message||e||'')+' '+String(e?.name||'');return /Failed to fetch|NetworkError|Load failed|fetch failed|network|timeout|521|502|503|504|not accepting connections|shutting down/i.test(all)}
async function authSignIn(u,p){
 let lastError=null;
 for(let attempt=0;attempt<2;attempt++){
  try{
   const {data,error}=await supabase.auth.signInWithPassword({email:usernameEmail(u),password:p});
   if(error)throw error;
   return {data};
  }catch(e){
   lastError=e;
   if(attempt===0&&isTransientLoginError(e)){await new Promise(r=>setTimeout(r,1200));continue}
   throw e;
  }
 }
 throw lastError||new Error('ورود آنلاین ناموفق بود.');
}
async function login(){const u=$('loginUser').value.trim(),p=$('loginPass').value;const err=$('loginError');if(!u||!p){err.textContent='نام کاربری و رمز عبور را وارد کن.';return}if(!supabase){err.textContent='اتصال آنلاین بارگذاری نشد؛ اینترنت و نشانی امن سایت را بررسی کن.';return}const btn=$('loginBtn');if(btn){btn.disabled=true;btn.textContent='در حال ورود…'}const localFound=users.find(x=>String(x.username).toLowerCase()===u.toLowerCase());try{const {data}=await authSignIn(u,p);cloudUser=data.user;cloudReady=true;if(localFound){current=localFound;showApp();err.textContent='';connectCloudRealtime().catch(console.warn);pullCloudState(false).then(()=>{const fresh=users.find(x=>String(x.username).toLowerCase()===u.toLowerCase());if(!fresh)throw new Error('این نام کاربری در فهرست برنامه ثبت نشده است.');current=fresh;showApp()}).catch(e=>{console.warn('Background cloud sync failed',e);showCloudNotice('ورود انجام شد، اما دریافت آخرین اطلاعات آنلاین ناموفق بود.')})}else{await pullCloudState(true);const found=users.find(x=>String(x.username).toLowerCase()===u.toLowerCase());if(!found)throw new Error('این نام کاربری در فهرست برنامه ثبت نشده است.');current=found;showApp();err.textContent='';connectCloudRealtime().catch(console.warn)}}catch(e){console.error('Cloud login failed',e);if(isTransientLoginError(e)){const stored=readStoredSessionUser();if(stored&&String(stored.email||'').toLowerCase()===usernameEmail(u)){cloudUser=stored;cloudReady=true;const offlineUser=users.find(x=>String(x.username).toLowerCase()===u.toLowerCase());if(offlineUser){current=offlineUser;showApp();err.textContent='';showCloudNotice('اتصال به سرور برقرار نشد؛ با نشست ذخیره‌شدهٔ همین دستگاه وارد شدی. اطلاعات روی این دستگاه در دسترس است.');return}}}err.textContent=loginErrorFa(e)}finally{if(btn){btn.disabled=false;btn.textContent='ورود به برنامه'}}}
// ورود با Passkey/WebAuthn تأییدشده توسط Supabase Auth؛ کلید خصوصی هرگز در سایت ذخیره نمی‌شود.
const BIO_PREFIX='bazargani_webauthn_credential_v2_';
function bioKey(username){return BIO_PREFIX+String(username||'').trim().toLowerCase()}
function bioSupported(){return !!(window.isSecureContext&&window.PublicKeyCredential&&navigator.credentials&&typeof navigator.credentials.get==='function'&&typeof navigator.credentials.create==='function'&&supabase?.auth?.registerPasskey&&supabase?.auth?.signInWithPasskey)}
let lastBiometricError='';
// v202: خطای واقعی و «علت اصلی» (cause) هم استخراج و نشان داده می‌شود تا علت دقیق مشخص شود.
function bioRawError(e){return String(e?.message||'').replace(/\s+/g,' ').trim()}
// زنجیرهٔ cause/originalError را باز می‌کند؛ در WebAuthn خطای واقعی مرورگر داخل cause پنهان است.
function bioChain(e){
 const out=[];let cur=e,seen=0;
 while(cur&&seen++<10){
  const name=String(cur.name||'').trim();
  const message=String(cur.message||'').replace(/\s+/g,' ').trim();
  const code=cur.code==null?'':String(cur.code);
  const status=cur.status==null?'':String(cur.status);
  if(name||message||code)out.push({name:name,message:message,code:code,status:status});
  const next=cur.cause||cur.originalError||cur.error||null;
  if(!next||next===cur)break;
  cur=next;
 }
 return out;
}
function bioDiagnostic(e,stage){
 const chain=bioChain(e);
 let pick=null;
 for(let i=chain.length-1;i>=0;i--){const m=chain[i].message;if(m&&!/^a\s+Non-Webauthn related error has occurred$/i.test(m)){pick=chain[i];break}}
 if(!pick)for(let i=chain.length-1;i>=0;i--){if(chain[i].message){pick=chain[i];break}}
 if(!pick)pick={name:'',message:'',code:'',status:''};
 const outer=chain[0]||{name:'',message:'',code:'',status:''};
 const lines=['مرحله: '+(stage==='register'?'ثبت کلید عبور':'ورود با کلید عبور')];
 if(pick.name||pick.message)lines.push('خطای اصلی: '+[pick.name,pick.message].filter(Boolean).join(' — '));
 if(outer.name||outer.code)lines.push('خطای بیرونی: '+[outer.name,outer.code].filter(Boolean).join(' / '));
 if(outer.status)lines.push('کد وضعیت: '+outer.status);
 if(outer.message&&outer.message!==pick.message)lines.push('پیام سرور: '+outer.message);
 lines.push('دامنه: '+String(location.hostname||''));
 return {chain:chain,pick:pick,outer:outer,text:lines.join('\n')};
}
function bioUnderlying(e){const d=bioDiagnostic(e,'register');return {name:d.pick.name||d.outer.name,message:d.pick.message||d.outer.message}}
function bioIsSessionError(e){const u=bioUnderlying(e);const s=String(e?.code||e?.name||'')+' '+bioRawError(e)+' '+u.name+' '+u.message;return /session|jwt|refresh|expired|unauthor|not_authenticated|invalid_token|401|403/i.test(s)}
// مرورگرهای داخلی پیام‌رسان‌ها و WebView‌ها WebAuthn/کلید عبور را اجرا نمی‌کنند.
function bioEmbeddedBrowser(){
 try{
  const ua=String(navigator.userAgent||'');
  if(/; wv\)/i.test(ua))return true;
  if(/(FBAN|FBAV|FB_IAB|Instagram|Line\/|MicroMessenger|Twitter|TikTok|Bale|Eitaa|Rubika|Telegram|WhatsApp|Snapchat|Pinterest)/i.test(ua))return true;
  if(window.ReactNativeWebView||window.__TAURI__||window.AndroidInterface)return true;
  return false;
 }catch(_){return false}
}
function bioEmbeddedHint(){return 'این صفحه داخل مرورگر داخلی یک برنامه یا WebView باز شده است و امکان «کلید عبور / اثر انگشت» را ندارد. لطفاً همین نشانی را در مرورگر اصلی گوشی (Chrome یا Safari) باز کن؛ برای استفادهٔ روزمره، برنامه را از منوی مرورگر روی صفحهٔ اصلی نصب کن.'}
// بررسی پشتیبانی اثر انگشت روی همین دستگاه (اگر مرورگر API را نداشته باشد null برمی‌گردد = نامشخص).
let bioPlatformSupport=null,bioPlatformProbed=false;
async function probeBioPlatform(){if(bioPlatformProbed)return bioPlatformSupport;bioPlatformProbed=true;try{if(typeof PublicKeyCredential?.isUserVerifyingPlatformAuthenticatorAvailable!=='function'){bioPlatformSupport=null;return null}bioPlatformSupport=!!(await PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable());return bioPlatformSupport}catch(_){bioPlatformSupport=null;return null}}
function bioMismatchError(){return Object.assign(new Error('bio_account_mismatch'),{code:'bio_account_mismatch'})}
async function bioListPasskeys(){
 try{
  const {data,error}=await supabase.auth.passkey.list();
  if(error)return null;
  const arr=Array.isArray(data)?data:(data&&(data.passkeys||data.data)||null);
  return Array.isArray(arr)?arr:null;
 }catch(_){return null}
}
function bioPasskeyId(p){return (p&&(p.passkeyId||p.passkey_id||p.id))||''}
async function bioDeleteAllPasskeys(){
 const list=await bioListPasskeys();
 if(!list||!list.length)return 0;
 let n=0;
 for(const p of list){const id=bioPasskeyId(p);if(!id)continue;try{const r=await supabase.auth.passkey.delete({passkeyId:id});if(!r.error)n++}catch(_){}}
 return n;
}
function bioErrorFa(e,stage){
 const code=String(e?.code||e?.name||'');
 const raw=bioRawError(e);
 const diag=bioDiagnostic(e,stage);
 const deep=diag.pick,deepName=String(deep.name||'').toLowerCase(),deepMsg=String(deep.message||'').toLowerCase();
 const outerMsg=String(diag.outer.message||'').toLowerCase();
 const hay=[code,raw,deepName,deepMsg,outerMsg].join(' ').toLowerCase();
 const hayCore=[code,deepName,deepMsg].join(' ').toLowerCase();
 const action=stage==='register'?'ثبت اثر انگشت':'ورود با اثر انگشت';
 const detail='\n\n— تشخیص فنی —\n'+diag.text;
 const W=function(m){return m+detail};
 if(code==='bio_account_mismatch'||hay.indexOf('bio_account_mismatch')>=0)return W('حساب آنلاینی که وارد شده‌ای با این کاربر یکی نیست؛ یک‌بار از برنامه خارج شو و با همین کاربر وارد شو و بعد دوباره فعال کن.');
 if(hay.indexOf('passkey_disabled')>=0)return W('ورود با «کلید عبور» هنوز در تنظیمات احراز هویت آنلاین (Supabase) روشن نشده است.');
 if(deepName==='invalidstateerror'||/previous|already|excluded|exclude credential|credential_exist/.test(hay))return W('برای همین حساب از قبل یک «کلید عبور» ثبت شده و همان باعث خطا می‌شود؛ کلید قبلی باید حذف و از نو ثبت شود.');
 if(deepName==='securityerror'||/invalid_rp|invalid domain|rp id|relying party/.test(hay))return W('دامنهٔ سایت با تنظیمات «کلید عبور» سرور هم‌خوان نیست؛ دامنهٔ برنامه باید در تنظیمات Passkeys سرویس آنلاین (Relying Party ID و Origins) ثبت شده باشد.');
 if(deepName==='notsupportederror'||/no available authenticator|discoverable|pubkeycredparams|not supported/.test(hay))return W('این گوشی یا مرورگر در این حالت از «کلید عبور» پشتیبانی نمی‌کند؛ فعال بودن اثر انگشت/قفل صفحه و باز بودن برنامه در مرورگر اصلی را بررسی کن.');
 if(deepName==='typeerror')return W('گزینه‌هایی که سرور برای «کلید عبور» فرستاده با این مرورگر هم‌خوان نیست (خطای TypeError). این حالت معمولاً یعنی تنظیمات Passkeys در سرویس آنلاین (دامنه/Relying Party) کامل نیست، یا نسخهٔ مرورگر قدیمی است.');
 if(deepName==='constrainterror')return W('گوشی نتوانست «کلید عبور» را با تنظیمات درخواستی بسازد (معمولاً ذخیره‌سازی کلید عبور روی این دستگاه ممکن نیست).');
 if(deepName==='notallowederror'||deepName==='aborterror'||/ceremony_aborted|user_verification|timeout|not allowed/.test(hay))return W('گوشی/مرورگر درخواست اثر انگشت را نپذیرفت یا لغو کرد. مهم‌ترین علت ممکن: روی این گوشی امکان ذخیرهٔ «کلید عبور» (سرویس گوگل/Google Play یا قفل صفحه) فراهم نیست. دسترسی به سرویس گوگل و فعال بودن قفل صفحه را بررسی کن و پنجرهٔ اثر انگشت را کامل تأیید کن.');
 if(/empty credential|unexpected credential/.test(hay))return W('مرورگر پاسخ «کلید عبور» را خالی برگرداند؛ ذخیرهٔ کلید عبور روی این گوشی انجام نشد. دسترسی به سرویس گوگل/Google Play و فعال بودن قفل صفحه را بررسی کن.');
 if(hay.indexOf('empty_passkey_registration')>=0)return W('سرور «کلید عبور» را ناقص برگرداند؛ یک‌بار دیگر تلاش کن.');
 if(bioIsSessionError(e))return W('نشست آنلاین این حساب معتبر نیست؛ یک‌بار از برنامه خارج شو و دوباره وارد شو و سپس اثر انگشت را فعال کن.');
 if(/webauthn|passkey|challenge|attestation|registration/.test(hayCore))return W('سرور درخواست «کلید عبور» را تأیید نکرد؛ تنظیمات Passkeys سرور را بررسی کن.');
 return W(action+' انجام نشد. علت دقیقی که گوشی/مرورگر برگرداند در بخش «تشخیص فنی» بالا آمده است.');
}
async function enrollBiometricFor(user){
 lastBiometricError='';
 if(!window.isSecureContext){lastBiometricError='سایت باید با نشانی امن و در تب اصلی مرورگر باز شود.';return false}
 if(bioEmbeddedBrowser()){lastBiometricError=bioEmbeddedHint();return false}
 if(!bioSupported()){lastBiometricError='نسخهٔ سرویس آنلاین یا مرورگر از کلید عبور پشتیبانی نمی‌کند.';return false}
 const platformOk=await probeBioPlatform();
 if(platformOk===false){lastBiometricError='روی این گوشی «اثر انگشت» یا «قفل صفحه» فعال نیست، یا مرورگر به آن دسترسی ندارد. ابتدا از تنظیمات گوشی اثر انگشت/قفل صفحه را فعال کن و دوباره امتحان کن.';return false}
 const wantEmail=usernameEmail(user?.username).toLowerCase();
 const currentEmail=async()=>{
  try{const {data}=await supabase.auth.getUser();const e=String(data?.user?.email||'').toLowerCase();if(e)return e}catch(_){}
  try{const {data}=await supabase.auth.refreshSession();return String(data?.user?.email||data?.session?.user?.email||'').toLowerCase()}catch(_){return ''}
 };
 try{
  let email=await currentEmail();
  if(email!==wantEmail){try{const {data}=await supabase.auth.refreshSession();email=String(data?.user?.email||data?.session?.user?.email||'').toLowerCase()}catch(_){}}
  if(email!==wantEmail)throw bioMismatchError();
  // Supabase obtains a server challenge, invokes the device authenticator and verifies registration server-side.
  let {data,error}=await supabase.auth.registerPasskey();
  // v201: اگر نشست منقضی/نامعتبر باشد، یک‌بار نشست را تازه می‌کنیم و دوباره تلاش می‌کنیم.
  if(error&&bioIsSessionError(error)){
   try{await supabase.auth.refreshSession()}catch(_){}
   ({data,error}=await supabase.auth.registerPasskey());
  }
  if(error)throw error;
  if(!data)throw new Error('empty_passkey_registration');
  localStorage.setItem(bioKey(user.username),JSON.stringify({registered:true,username:user.username,host:location.hostname,createdAt:new Date().toISOString()}));
  return true;
 }catch(e){
  console.warn('Supabase passkey registration failed',e);
  try{
   const d=bioDiagnostic(e,'register');
   const hay=(String(e?.code||'')+' '+bioRawError(e)+' '+d.pick.name+' '+d.pick.message).toLowerCase();
   // v207: خطای «قبلاً ثبت شده» → کلید قدیمی همین حساب حذف و یک‌بار دیگر ثبت می‌شود.
   if(/previous|already|invalidstateerror|excluded|exclude credential|credential_exist/.test(hay)){
    const existing=await bioListPasskeys();
    if(existing&&existing.length){
     const ok=(typeof confirm!=='function')||confirm('برای این حساب از قبل یک «کلید عبور» ثبت شده و همین باعث خطا می‌شود.\nکلید قبلی حذف شود و از نو ثبت شود؟');
     if(ok){
      await bioDeleteAllPasskeys();
      try{
       const retry=await supabase.auth.registerPasskey();
       if(!retry.error&&retry.data){localStorage.setItem(bioKey(user.username),JSON.stringify({registered:true,username:user.username,host:location.hostname,createdAt:new Date().toISOString()}));return true}
       if(retry.error)e=retry.error;
      }catch(e2){e=e2}
     }
    }
   }else if(/empty credential|unexpected credential/.test(hay)){
    // v207: پاسخ خالی مرورگر معمولاً گذرا است؛ یک‌بار دیگر تلاش می‌کنیم.
    try{
     const retry=await supabase.auth.registerPasskey();
     if(!retry.error&&retry.data){localStorage.setItem(bioKey(user.username),JSON.stringify({registered:true,username:user.username,host:location.hostname,createdAt:new Date().toISOString()}));return true}
     if(retry.error)e=retry.error;
    }catch(e2){e=e2}
   }
  }catch(_){}
  lastBiometricError=bioErrorFa(e,'register');return false
 }
}
async function biometricLogin(){
 const requestedUsername=$('loginUser')?.value.trim()||'';
 if(!window.isSecureContext){$('loginError').textContent='برای ورود با اثر انگشت باید سایت با نشانی امن و در تب اصلی مرورگر باز باشد.';return}
 if(bioEmbeddedBrowser()){$('loginError').textContent=bioEmbeddedHint();return}
 if(!bioSupported()){$('loginError').textContent='قابلیت کلید عبور در این مرورگر یا نسخهٔ سرویس آنلاین در دسترس نیست؛ ابتدا تنظیمات سرور و نسخهٔ سرویس بررسی شود.';return}
 if(await probeBioPlatform()===false){$('loginError').textContent='روی این گوشی «اثر انگشت» یا «قفل صفحه» فعال نیست، یا مرورگر به آن دسترسی ندارد.';return}
 const btn=$('fingerprintLoginBtn');if(btn){btn.disabled=true;btn.classList.add('isLoading');const loading=$('fingerprintLoading');if(loading)loading.classList.remove('hidden')}
 try{
  // Supabase verifies the signed WebAuthn assertion and issues a real Auth session.
  const {data,error}=await supabase.auth.signInWithPasskey();
  if(error)throw error;
  const session=data?.session;
  const authUser=data?.user||session?.user;
  if(!authUser?.email)throw new Error('نشست کلید عبور ناقص است.');
  const username=String(authUser.email).toLowerCase().endsWith('@saman.app')?String(authUser.email).slice(0,-'@saman.app'.length):'';
  if(!username)throw new Error('این کلید عبور به حساب کاربری سامان متصل نیست.');
  if(requestedUsername&&requestedUsername.toLowerCase()!==username.toLowerCase())throw new Error('اثر انگشت برای حساب دیگری تأیید شد؛ نام کاربری را بررسی کن.');
  cloudUser=authUser;
  await pullCloudState(false);
  const found=users.find(x=>String(x.username).toLowerCase()===username.toLowerCase());
  if(!found)throw new Error('حساب آنلاین تأیید شد اما نام کاربری آن در فهرست سامان پیدا نشد.');
  current=found;await connectCloudRealtime();showApp();
 }catch(e){console.warn('Supabase passkey sign-in failed',e);$('loginError').textContent=bioErrorFa(e,'login')}
 finally{if(btn){btn.disabled=!bioSupported();btn.classList.remove('isLoading')}const loading=$('fingerprintLoading');if(loading)loading.classList.add('hidden')}
}
$('fingerprintLoginBtn')?.addEventListener('click',biometricLogin);
window.__syncBioSetting=syncBioSetting;
function syncBioSetting(){
 const toggle=$('bioSettingToggle'),hint=$('bioSettingHint');if(!toggle||!current)return;
 let saved=null;try{saved=JSON.parse(localStorage.getItem(bioKey(current.username))||'null')}catch(_){}
 const supported=bioSupported();
 const embedded=bioEmbeddedBrowser();
 const platformBlocked=supported&&!embedded&&bioPlatformSupport===false;
 const usable=supported&&!embedded&&!platformBlocked;
 toggle.checked=!!saved?.registered;
 toggle.disabled=!usable&&!saved?.registered;
 if(hint)hint.textContent=!window.isSecureContext?'برای ثبت کلید عبور، سایت باید با نشانی امن در تب اصلی مرورگر باز شود.':embedded?'این صفحه در مرورگر داخلی یک برنامه/WebView باز شده و از اثر انگشت پشتیبانی نمی‌کند؛ برای فعال‌سازی، برنامه را در مرورگر اصلی گوشی باز کن.':!supported?'پشتیبانی کلید عبور در سرویس/سرور یا مرورگر آماده نیست؛ تنظیمات کلید عبور در سرویس آنلاین باید فعال باشد.':platformBlocked?'روی این گوشی «اثر انگشت» یا «قفل صفحه» فعال نیست؟ ابتدا از تنظیمات گوشی فعال کن و دوباره امتحان کن.':(toggle.checked?'کلید عبور برای این حساب ثبت شده است؛ ورود با اثر انگشت از طریق تأیید امن سرویس آنلاین انجام می‌شود.':'با روشن‌کردن این گزینه، کلید عبور ثبت و در سرور تأیید می‌شود.');
 const loginBtn=$('fingerprintLoginBtn');if(loginBtn){loginBtn.disabled=!usable;loginBtn.title=loginBtn.disabled?'ورود با اثر انگشت در این مرورگر/دستگاه در دسترس نیست.':'ورود امن با اثر انگشت'}
 if(supported&&!embedded&&!bioPlatformProbed)probeBioPlatform().then(()=>{try{syncBioSetting()}catch(_){}});
}
$('bioSettingToggle')?.addEventListener('change',async e=>{const toggle=e.currentTarget;if(!current||!bioSupported()||bioEmbeddedBrowser()||bioPlatformSupport===false){toggle.checked=false;syncBioSetting();return}if(toggle.checked){toggle.disabled=true;const ok=await enrollBiometricFor(current);toggle.disabled=false;if(!ok){toggle.checked=false;alert('فعال‌سازی انجام نشد.\n'+(lastBiometricError||'تنظیمات کلید عبور سرور و دامنه را بررسی کن.'))}syncBioSetting()}else{try{localStorage.removeItem(bioKey(current.username))}catch(_){}syncBioSetting()}});
function restoreSession(){current=null;sessionStorage.removeItem('bazargani_session_v1');localStorage.removeItem('bazargani_session_v1');}
function showApp(){document.documentElement.classList.remove('loginOpen');if(current){const fresh=users.find(u=>String(u.id)===String(current.id)||u.username===current.username);if(fresh)current=fresh;}syncBioSetting(); $('loginError').textContent='';$('loginScreen').classList.add('hidden');$('app').classList.remove('hidden');$('headerName').textContent=current.name;$('roleText').textContent=roleLabel(current);$('addNav').classList.toggle('hidden',!(can('add')||can('txView')||can('fundView')||canWithdraw()||canManageFunds()||canUseFunds()));$('adminPanel').classList.toggle('hidden',!isAdmin());$('rolePanel').classList.toggle('hidden',!isAdmin());document.body.classList.toggle('viewerOnly',!isAdmin());applyPermissions();if(typeof window.__refreshPermissionAccordions==='function')window.__refreshPermissionAccordions();setMode('deposit');renderDriverFunds();sessionStorage.setItem('bazargani_session_v1',current.username);try{localStorage.setItem('bazargani_last_user_v1',current.username)}catch(_){}renderAll();go('home');reconcilePeek();}
async function logout(){current=null;cloudUser=null;sessionStorage.removeItem('bazargani_session_v1');localStorage.removeItem('bazargani_session_v1');try{if(supabase)await supabase.auth.signOut()}catch(e){console.warn('Sign out failed',e)}location.reload()}
function applyPermissions(){const map={home:'home',add:'add',ledger:'ledger',pricing:'pricing'};document.querySelectorAll('.nav button').forEach(b=>{const p=map[b.dataset.go];let hide=false;if(b.dataset.go==='procurement')hide=!(isAdmin()||can('procurement'));else if(b.dataset.go==='warehouse')hide=!(isAdmin()||can('warehouseView'));else if(b.dataset.go==='pricing')hide=!(isAdmin()||can('pricing')||userHasNamedRole(current,'اپراتور قیمت گذاری')||userHasNamedRole(current,'اپراتور قیمت‌گذاری'));else if(b.dataset.go==='manage')hide=!canSeeManage();else if(b.dataset.go==='add')hide=!(can('add')||can('txView')||can('fundView')||canWithdraw()||canManageFunds()||canUseFunds());else hide=!can(p);b.classList.toggle('hidden',hide)});if($('publishBtn'))$('publishBtn').classList.toggle('hidden',!(isAdmin()||can('publish')));if($('publishAllBtn'))$('publishAllBtn').classList.toggle('hidden',!(isAdmin()||can('publish')));if($('deleteAll'))$('deleteAll').classList.toggle('hidden',!(isAdmin()||can('deleteAll')));if($('restoreFromDevice'))$('restoreFromDevice').classList.toggle('hidden',!isAdmin());if($('exportBtn'))$('exportBtn').classList.toggle('hidden',!can('export'));if($('importBtn'))$('importBtn').classList.toggle('hidden',!can('import'));const publishCard=$('publishBtn')?.closest('.card');if(publishCard)publishCard.classList.toggle('hidden',!isAdmin()&&!can('publish'));const toolsCard=$('exportBtn')?.closest('.card');if(toolsCard)toolsCard.classList.toggle('hidden',!isAdmin()&&!can('tools')&&!can('export')&&!can('import')&&!can('deleteAll'));if($('adminPanel'))$('adminPanel').classList.toggle('hidden',!isAdmin()&&!can('manageUsers'));if($('rolePanel'))$('rolePanel').classList.toggle('hidden',!isAdmin()&&!can('manageRoles'));const quoteTab=document.querySelector('[data-proc-tab="quote"]');if(quoteTab){const allowQuote=isAdmin()||can('quoteView')||can('quoteCreate')||can('quoteRespond')||can('quoteEdit')||can('supplyCreate');quoteTab.classList.toggle('hidden',!allowQuote);if(!allowQuote){quoteTab.classList.remove('active');const supplyTab=document.querySelector('[data-proc-tab="supply"]');if(supplyTab)supplyTab.classList.add('active');document.querySelectorAll('[data-proc-panel]').forEach(x=>x.classList.toggle('hidden',x.dataset.procPanel!=='supply'))}}if($('reconcileKey'))$('reconcileKey').classList.toggle('hidden',!canReconcile());syncPermissionAccordionVisibility();}
function go(page){if(page==='add'&&!(can('add')||can('txView')||can('fundView')||canWithdraw()||canManageFunds()||canUseFunds()))page='home';else if(page==='manage'&&!canSeeManage())page='home';else if(page==='procurement'&&!(isAdmin()||can('procurement')))page='home';else if(page==='warehouse'&&!(isAdmin()||can('warehouseView')))page='home';else if(page==='pricing'&&!(isAdmin()||can('pricing')||userHasNamedRole(current,'اپراتور قیمت گذاری')||userHasNamedRole(current,'اپراتور قیمت‌گذاری')))page='home';else if(page==='ledger'&&!can('ledger'))page='home';else if(page==='home'&&!can('home'))page='add';['home','add','ledger','pricing','procurement','warehouse','manage'].forEach(p=>{const el=$('page'+p[0].toUpperCase()+p.slice(1));if(el)el.classList.toggle('active',p===page)});document.querySelectorAll('.nav button').forEach(b=>b.classList.toggle('active',b.dataset.go===page));if(page==='ledger')renderLedger();if(page==='pricing')renderPricing();if(page==='add'){renderDriverFunds();applyDepositTypePermissions();if(!$('txDate').value)$('txDate').value=today();const withdrawAllowed=canWithdraw();const noneCreate=!can('depositCreate')&&!can('purchaseCreate')&&!withdrawAllowed;const formTitle=$('formTitle'),tabs=document.querySelector('#pageAdd .tabs');if(formTitle)formTitle.classList.toggle('hidden',noneCreate);if(tabs)tabs.classList.toggle('hidden',noneCreate);/* txEntryForm visibility is controlled by setMode; don't override it here. */$('depositTab').classList.toggle('hidden',!can('depositCreate'));$('purchaseTab').classList.toggle('hidden',!can('purchaseCreate'));$('withdrawTab')?.classList.toggle('hidden',!withdrawAllowed);if(noneCreate)setMode('deposit');else if(!can('depositCreate')&&!can('purchaseCreate')&&withdrawAllowed)setMode('withdraw');else if(!can('depositCreate'))setMode('purchase');else if(!can('purchaseCreate'))setMode('deposit');}if(page==='manage'){try{syncBioSetting()}catch(_e){}}if(page==='manage'&&(isAdmin()||can('manageUsers')||can('manageRoles'))){if(isAdmin()||can('manageUsers'))renderUsers();if(isAdmin()||can('manageRoles'))renderRoles();}if(page==='procurement'&&(isAdmin()||can('procurement'))){renderProcurement();}if(page==='warehouse'&&(isAdmin()||can('warehouseView'))){renderWarehouse();}}
function setMode(m){const depositAllowed=can('depositCreate'),purchaseAllowed=can('purchaseCreate'),withdrawAllowed=canWithdraw();if(m==='deposit'&&!depositAllowed)m=purchaseAllowed?'purchase':(withdrawAllowed?'withdraw':'deposit');if(m==='purchase'&&!purchaseAllowed)m=depositAllowed?'deposit':(withdrawAllowed?'withdraw':'deposit');if(m==='withdraw'&&!withdrawAllowed)m=depositAllowed?'deposit':'purchase';mode=m;const datePanel=$('transactionDateTriplet');if(datePanel)datePanel.classList.toggle('purchaseDateMode',m==='purchase');const dateLabel=$('txDateLabel');if(dateLabel)dateLabel.textContent=m==='purchase'?'تاریخ خرید':m==='withdraw'?'تاریخ برداشت':'تاریخ شمسی';$('purchaseDeliveryFields')?.classList.toggle('hidden',m!=='purchase');$('txDesc').readOnly=false;$('txDesc').placeholder=m==='purchase'?'شرح خرید به‌صورت خودکار تکمیل می‌شود':m==='withdraw'?'شرح برداشت':'شرح تراکنش';$('depositTab').classList.toggle('active',m==='deposit');$('purchaseTab').classList.toggle('active',m==='purchase');$('withdrawTab')?.classList.toggle('active',m==='withdraw');$('depositTab').classList.toggle('hidden',!depositAllowed);$('purchaseTab').classList.toggle('hidden',!purchaseAllowed);$('withdrawTab')?.classList.toggle('hidden',!withdrawAllowed);const entryForm=$('txEntryForm');if(entryForm)entryForm.classList.toggle('hidden',m==='deposit'&&!editingId);$('depositBox').classList.toggle('hidden',m!=='deposit'||!editingId);$('purchaseBox').classList.toggle('hidden',m!=='purchase');$('withdrawBox')?.classList.toggle('hidden',m!=='withdraw');const common=$('commonTxFields');if(common)common.classList.remove('hidden');const dateTriplet=$('transactionDateTriplet');if(dateTriplet)dateTriplet.classList.toggle('purchaseDateMode',m==='purchase');$('saveBtn').classList.toggle('hidden',m==='deposit'&&!editingId);$('cancelEdit').classList.toggle('hidden',!editingId);$('saveBtn').textContent=editingId?'حفظ تغییرات':m==='withdraw'?'ثبت برداشت':m==='purchase'?'ثبت خرید':'ثبت واریزی';const cashboxPanel=$('cashboxRechargePanel'),fundPanel=$('driverFundsPanel');if(cashboxPanel)cashboxPanel.classList.toggle('hidden',m!=='deposit'||!(canChargeCashbox()));if(fundPanel)fundPanel.classList.toggle('hidden',m!=='deposit'||!(canManageFunds()||canUseFunds()||can('fundView')));['supplyLinkBox','purchaseFundSourceBox','purchaseInvoiceMini'].forEach(id=>$(id)?.classList.toggle('hidden',m==='withdraw'));if(m==='purchase'){renderPurchaseFundOptions();renderSupplyLinkOptions();updateAutoPurchaseDescription()}if(m==='withdraw')syncWithdrawUI();applyDriverEditLock();applyDateEditLock();applyOfficialInvoiceUI()}
// v242: انتخاب صریح از کارت‌های رانندگان هنگام ثبت برداشت (همانند ثبت خرید)
function selectedWithdrawFundUses(){const box=$('withdrawFundOptions');if(!box)return [];return [...box.querySelectorAll('[data-withdraw-fund-amount]')].filter(inp=>!inp.disabled).map(inp=>({fundId:String(inp.dataset.withdrawFundAmount),amount:toRial(inp.value),desc:driverFunds.find(f=>String(f.id)===String(inp.dataset.withdrawFundAmount))?.desc||'واریزی کارت رانندگان'})).filter(x=>x.amount>0)}
function currentWithdrawFundPicks(){return selectedWithdrawFundUses()}
function renderWithdrawFundOptions(initialUses){
 const box=$('withdrawFundOptions');if(!box)return;
 const provided=Array.isArray(initialUses);
 const seed={};
 if(provided){initialUses.forEach(u=>{const k=String(u&&u.fundId);if(k&&k!=='undefined')seed[k]=Number(u.amount)||0})}
 else{currentWithdrawFundPicks().forEach(u=>{seed[String(u.fundId)]=u.amount})}
 const arr=driverFunds.filter(fundEligibleForPurchase);
 if(!arr.length){box.innerHTML='<div class="fundMeta">واریزی دارای ماندهٔ قابل استفاده وجود ندارد؛ واریزی‌های تسویه‌شده/برگشت‌خورده یا مربوط به روزهای بسته نمایش داده نمی‌شوند.</div>';box.dataset.rendered='1';updateWithdrawFundTotal();return}
 box.innerHTML=arr.slice().reverse().map(f=>{const seedAmt=seed[String(f.id)]||0;const max=fundAvailable(f)+seedAmt;const val=seedAmt?fa(moneyInputValue(seedAmt)):'';return `<div class="purchaseFundRow"><div class="purchaseFundInfo" title="${esc(f.desc||'واریزی کارت رانندگان')}"><span class="purchaseFundDriver">${esc(f.desc||'واریزی کارت رانندگان')}</span><span class="purchaseFundBalance">مانده: ${money(fundAvailable(f))} ${currencyUnit()}</span></div><input class="finput moneyInput" inputmode="numeric" data-withdraw-fund-amount="${esc(f.id)}" data-fund-max="${moneyInputValue(max)}" value="${val}" placeholder="مبلغ برداشت" aria-label="مبلغ برداشت از ${esc(f.desc||'واریزی')}"></div>`}).join('');
 box.querySelectorAll('.moneyInput').forEach(el=>{el.addEventListener('input',()=>{const max=Number(el.dataset.fundMax)||0;if(num(el.value)>max){el.value=String(max);alert('مبلغ برداشت نمی‌تواند از ماندهٔ قابل استفادهٔ این واریزی بیشتر باشد.')}updateWithdrawFundTotal()})});
 box.dataset.rendered='1';updateWithdrawFundTotal();
}
function updateWithdrawFundTotal(){
 const total=currentWithdrawFundPicks().reduce((a,x)=>a+x.amount,0);
 const el=$('withdrawFundTotal');if(el)el.textContent='جمع انتخاب از واریزی‌ها: '+money(total)+' '+currencyUnit();
 const src=$('withdrawSource')?.value||'cashbox';
 const drv=$('withdrawDriver');
 const hasCandidates=!!$('withdrawFundOptions')?.querySelector('[data-withdraw-fund-amount]');
 if(drv&&(src==='driver'||src==='mixed')&&(hasCandidates||withdrawDriverLock)){const _dv=(withdrawDriverLock?(Number(withdrawDriverLockAmount)||0):0)+total;drv.value=_dv?money(_dv):'';}renderWithdrawLockedRows();
}
function renderWithdrawLockedRows(){const box=$('withdrawFundOptions');if(!box)return;const old=box.querySelector('.v258LockedWrap');if(old)old.remove();if(!withdrawDriverLock||!withdrawDriverLockUses.length)return;const wrap=document.createElement('div');wrap.className='v258LockedWrap';const rows=withdrawDriverLockUses.map(u=>{const f=driverFunds.find(g=>String(g.id)===String(u.fundId));const nm=(f&&f.desc)||u.desc||'واریزی کارت رانندگان';return '<div class="purchaseFundRow v258LockedRow"><div class="purchaseFundInfo"><span class="purchaseFundDriver">'+esc(nm)+'</span><span class="purchaseFundBalance">قفل‌شده: '+money(Number(u.amount)||0)+' '+currencyUnit()+'</span></div></div>'}).join('');wrap.innerHTML='<div class="fundMeta">بخش قفل‌شدهٔ کارت رانندگان (از روز بستهٔ تأمین‌شده) — قابل ویرایش نیست:</div>'+rows;box.insertBefore(wrap,box.firstChild)}
function syncWithdrawUI(){
 const src=$('withdrawSource')?.value||'cashbox';
 const mixed=$('withdrawMixed');if(mixed)mixed.classList.toggle('hidden',src!=='mixed');
 const hint=$('withdrawDriverHint');if(hint)hint.textContent='ماندهٔ قابل استفادهٔ کارت رانندگان: '+money(availableDriverFundBalance())+' '+currencyUnit();
 const showFunds=(src==='driver'||src==='mixed');
 const box=$('withdrawFundSourceBox');if(box)box.classList.toggle('hidden',!showFunds);
 const opts=$('withdrawFundOptions');
 if(showFunds&&opts){const hasRows=!!opts.querySelector('[data-withdraw-fund-amount]');const eligible=driverFunds.some(fundEligibleForPurchase);if(!opts.dataset.rendered||(!hasRows&&eligible))renderWithdrawFundOptions();}
 const drv=$('withdrawDriver');if(drv)drv.readOnly=showFunds;
 updateWithdrawFundTotal();
}
function availableDriverFundBalance(){return driverFunds.reduce((sum,f)=>sum+fundAvailable(f),0)}
function syncDriverSourceAvailability(){if(driverEditLock)return true;const hasBalance=availableDriverFundBalance()>0.000001;['purchaseSource','freightSource','purchasePart1Source','purchasePart2Source','freightPart1Source','freightPart2Source'].forEach(id=>{const el=$(id);if(!el)return;const opt=[...el.options].find(o=>o.value==='driver');if(opt)opt.disabled=!hasBalance;if(!hasBalance&&el.value==='driver')el.value='cashbox'});return hasBalance}
function setMixed(which){$(which+'Mixed').classList.toggle('hidden',$(which+'Source').value!=='mixed');syncDriverSourceAvailability()}
function resetForm(){editingId=null;withdrawDriverLock=false;withdrawDriverLockAmount=0;withdrawDriverLockUses=[];driverEditLock=false;driverEditLockDriverAmount=0;driverEditLockFreightAmount=0;dateEditLock=false;forcedSupplyLink=null;purchaseInvoicePhoto='';purchaseInvoiceChanged=false;setPurchaseInvoicePreview('');$('supplyLinkBox')?.classList.remove('hidden');$('supplyLinkBox')?.classList.remove('autoLinked');$('supplyLinkAutoStatus')?.classList.add('hidden');applyDepositTypePermissions();$('formTitle').textContent='ثبت تراکنش';$('cancelEdit').classList.add('hidden');$('txDate').value=today();if($('purchaseDeliveryDate'))$('purchaseDeliveryDate').value=today();if($('purchaseDeliveryDelay'))$('purchaseDeliveryDelay').value='0';$('txDesc').value='';['txDeposit','txPurchase','txFreight','purchaseCash','purchaseDriver','freightCash','freightDriver','purchaseBasketAmount','txWithdraw','withdrawCash','withdrawDriver','withdrawBasket'].forEach(id=>{const el=$(id);if(el)el.value=''});if($('withdrawSource'))$('withdrawSource').value='cashbox';if($('withdrawMixed'))$('withdrawMixed').classList.add('hidden');if($('withdrawFundOptions'))delete $('withdrawFundOptions').dataset.rendered;syncWithdrawUI();renderWithdrawFundOptions([]);if($('purchaseBasketToggle'))$('purchaseBasketToggle').checked=false;if($('purchaseBasketAmount'))delete $('purchaseBasketAmount').dataset.userEdited;if($('purchaseBasketAmountRow'))$('purchaseBasketAmountRow').classList.add('hidden');$('depositType').value='cashbox';$('purchaseSource').value='cashbox';$('freightSource').value='cashbox';if($('purchasePart1Source'))$('purchasePart1Source').value='cashbox';setMixed('purchase');setMixed('freight');if($('supplyLinkRequest')){$('supplyLinkRequest').disabled=false;$('supplyLinkRequest').value='';}if($('txNoFreight'))$('txNoFreight').checked=false;if($('txOfficialInvoice'))$('txOfficialInvoice').checked=false;renderSupplyLinkOptions();setMode('deposit')}
function validateMixed(source,total,cashId,driverId,label){if(source!=='mixed'){if(source==='cashbox')return {cash:total,driver:0,debt:0};if(source==='debt')return {cash:0,driver:0,debt:total};return {cash:0,driver:total,debt:0}}let a=toRial($(cashId).value),b=toRial($(driverId).value);if(a+b!==total){alert('مجموع دو بخش منبع تأمین برای '+label+' باید دقیقاً برابر مبلغ '+label+' باشد.');return null}const prefix=cashId.startsWith('purchase')?'purchase':'freight';const s1=$(prefix+'Part1Source')?.value||'cashbox',s2=$(prefix+'Part2Source')?.value||'driver';return {cash:(s1==='cashbox'?a:0)+(s2==='cashbox'?b:0),driver:(s1==='driver'?a:0)+(s2==='driver'?b:0),debt:(s1==='debt'?a:0)+(s2==='debt'?b:0)}}
function selectedPurchaseFundUses(){const box=$('purchaseFundOptions');if(!box)return [];return [...box.querySelectorAll('[data-purchase-fund-amount]')].filter(inp=>!inp.disabled).map(inp=>({fundId:String(inp.dataset.purchaseFundAmount),amount:toRial(inp.value)})).filter(x=>x.amount>0)}
function renderPurchaseFundOptions(){syncDriverSourceAvailability();const box=$('purchaseFundOptions');if(!box)return;if(!canUseFunds()){box.innerHTML='<div class="fundMeta">دسترسی استفاده از واریزی‌های صندوق برای این نقش فعال نیست.</div>';updatePurchaseFundTotal();return}const ownMap=new Map();if(editingId!==undefined&&editingId!==null){const ownTx=(Array.isArray(txs)?txs:[]).find(t=>String(t.id)===String(editingId));(Array.isArray(ownTx&&ownTx.driverFundUses)?ownTx.driverFundUses:[]).filter(u=>u&&!u.basket).forEach(u=>{const k=String(u.fundId);ownMap.set(k,(ownMap.get(k)||0)+Math.max(0,Number(u.amount)||0))})}const arr=driverFunds.filter(fundSelectableForPurchase);box.innerHTML=arr.length?arr.slice().reverse().map(f=>{const own=ownMap.get(String(f.id))||0;const maxAvail=fundAvailable(f)+own;return `<div class="purchaseFundRow"><div class="purchaseFundInfo" title="${esc(f.desc||'واریزی کارت رانندگان')}" ><span class="purchaseFundDriver">${esc(f.desc||'واریزی کارت رانندگان')}</span><span class="purchaseFundBalance">مانده: ${money(maxAvail)} ریال</span></div><input class="finput moneyInput" inputmode="numeric" data-purchase-fund-amount="${esc(f.id)}" data-fund-max="${moneyInputValue(maxAvail)}" value="${own?fa(moneyInputValue(own)):''}" placeholder="مبلغ مصرف" aria-label="مبلغ مصرف از ${esc(f.desc||'واریزی')}"></div>`}).join(''):'<div class="fundMeta">واریزی دارای ماندهٔ قابل استفاده وجود ندارد؛ واریزی‌های تسویه‌شده یا برگشت‌خورده نمایش داده نمی‌شوند.</div>';box.querySelectorAll('.moneyInput').forEach(el=>{el.addEventListener('input',()=>{const max=Number(el.dataset.fundMax)||0;if(num(el.value)>max){el.value=String(max);alert('مبلغ مصرف نمی‌تواند از ماندهٔ قابل استفاده بیشتر باشد.')}updatePurchaseFundTotal()});});updatePurchaseFundTotal()}
function purchaseBasketToggleOn(){const t=$('purchaseBasketToggle');return !!(t&&t.checked)}
function updatePurchaseBasketPreview(fundTotal){
 const box=$('purchaseBasketFields'),row=$('purchaseBasketAmountRow');
 if(!box||!row)return;
 const on=purchaseBasketToggleOn();
 row.classList.toggle('hidden',!on);
 const inp=$('purchaseBasketAmount');
 if(driverEditLock){
  const pRaw=toRial($('txPurchase')?.value||''),pu=(typeof v253ActivePurchasePoolAmount==='function')?v253ActivePurchasePoolAmount():0,p=Math.max(0,pRaw-pu),locked=Number(driverEditLockDriverAmount)||0,max=Math.max(0,p-locked);
  const maxEl=$('purchaseBasketMax');
  if(maxEl)maxEl.textContent='حداکثر: '+money(max)+' '+currencyUnit();
  let basket=0;
  if(on){
   if(inp&&!inp.dataset.userEdited)inp.value=max?money(max):'';
   basket=Math.max(0,Math.min(toRial(inp?.value||''),max));
  }
  const cash=Math.max(0,p-locked-basket),c=$('purchaseCash');
  if(c)c.value=cash?money(cash):'';
  syncLockedBasketReadonly();
  return;
 }
 if(!on){syncLockedBasketReadonly();return}
 const p=toRial($('txPurchase')?.value||'');
 const src=$('purchaseSource')?.value||'cashbox';const poolUse=(typeof v253ActivePurchasePoolAmount==='function')?v253ActivePurchasePoolAmount():0;let cashPortion=src==='cashbox'?Math.max(0,p-poolUse):(src==='mixed'?toRial($('purchaseCash')?.value||''):0);if(src==='driver')cashPortion=0;if(!(cashPortion>=0))cashPortion=0;const remainder=Math.max(0,p-cashPortion-(Number(fundTotal)||0)-poolUse);if(inp&&!inp.dataset.userEdited)inp.value=remainder?fa(remainder):'';const maxEl=$('purchaseBasketMax');if(maxEl)maxEl.textContent='حداکثر: '+money(remainder)+' '+currencyUnit();syncLockedBasketReadonly();
}
function updatePurchaseFundTotal(){const total=selectedPurchaseFundUses().reduce((a,x)=>a+x.amount,0);const el=$('purchaseFundTotal');if(el)el.textContent='جمع مصرف از واریزی‌ها: '+money(total)+' '+currencyUnit();updatePurchaseBasketPreview(total)}
(function initPurchaseBasket(){
 const box=$('purchaseBox');if(!box)return;
 const amt=$('purchaseBasketAmount'),toggle=$('purchaseBasketToggle');
 const totalFunds=()=>selectedPurchaseFundUses().reduce((a,x)=>a+x.amount,0);
 if(toggle)toggle.addEventListener('change',()=>{if(amt)delete amt.dataset.userEdited;updatePurchaseBasketPreview(totalFunds())});
 if(amt)amt.addEventListener('input',()=>{amt.dataset.userEdited='1';formatMoneyInput(amt);updatePurchaseBasketPreview(totalFunds())});
 box.addEventListener('input',e=>{if(e.target===amt)return;if(e.target&&e.target.id==='txPurchase'&&amt&&!driverEditLock)delete amt.dataset.userEdited;updatePurchaseBasketPreview(totalFunds())});
 box.addEventListener('change',e=>{if(e.target&&['purchaseSource','purchasePart1Source','purchasePart2Source'].includes(e.target.id))updatePurchaseBasketPreview(totalFunds())});
})();
function linkedSupplyItems(excludeTxId){const used=new Map();for(const tx of txs){if(excludeTxId!=null&&String(tx.id)===String(excludeTxId))continue;const link=tx.supplyLink;if(!link||link.requestId==null)continue;let set=used.get(String(link.requestId));if(!set){set=new Set();used.set(String(link.requestId),set)}if(link.mode==='whole'){const req=procurement.find(r=>String(r.id)===String(link.requestId));(req?.items||[]).forEach((it,index)=>set.add(index))}else (link.items||[]).forEach(it=>{if(Number.isInteger(Number(it.index)))set.add(Number(it.index))})}return used}
function remainingBoughtItems(r,excludeTxId){const used=linkedSupplyItems(excludeTxId).get(String(r.id))||new Set();return r.items.map((it,index)=>({...it,index})).filter(it=>it.status==='bought'&&!used.has(it.index))}
function renderSupplyLinkOptions(){const sel=$('supplyLinkRequest');if(!sel)return;const prev=sel.value;const eligible=procurement.filter(r=>r.approvalStatus==='approved'&&Array.isArray(r.items)&&remainingBoughtItems(r,editingId).length>0);sel.innerHTML='<option value="">انتخاب درخواست خرید (الزامی)</option>'+eligible.slice().reverse().map(r=>{const remaining=remainingBoughtItems(r,editingId).length;const requestTitle=String(r.title||r.description||r.items.map(it=>it.name).filter(Boolean).join('، ')||('درخواست خرید #'+r.id));return `<option value="${esc(r.id)}">${esc(requestTitle)} — ${fa(remaining)} قلم باقی‌مانده</option>`}).join('');if(eligible.some(r=>String(r.id)===String(prev)))sel.value=prev;renderSupplyLinkItems()}
function renderSupplyLinkItems(){const sel=$('supplyLinkRequest'),box=$('supplyLinkOptions');if(!sel||!box)return;const r=procurement.find(x=>String(x.id)===String(sel.value));if(!r){box.innerHTML='<div class="supplyLinkHint">برای ثبت تراکنش خرید، اتصال به یک درخواست خرید الزامی است.</div>';return}const bought=remainingBoughtItems(r,editingId);if(!bought.length){box.innerHTML='<div class="supplyLinkHint">تمام اقلام خریداری‌شدهٔ این درخواست قبلاً به تراکنش متصل شده‌اند.</div>';return}const allRequestItemsRemain=bought.length===r.items.length;const first=bought[0];if($('purchaseDeliveryDate'))$('purchaseDeliveryDate').value=first.deliveryDate||today();if($('purchaseDeliveryDelay'))$('purchaseDeliveryDelay').value=String(Number(first.deliveryDelayDays||0));box.innerHTML=`<div class="supplyLinkHint">اقلام این ثبت را انتخاب کن و برای هرکدام مشخص کن تعداد نهایی مطابق درخواست است یا تغییر کرده.</div>${allRequestItemsRemain?`<label class="supplyLinkChoice"><input type="radio" name="supplyLinkMode" value="whole" checked><span><b>کل درخواست</b><br>تمام ${fa(bought.length)} قلم باقی‌مانده</span></label>`:''}<label class="supplyLinkChoice"><input type="radio" name="supplyLinkMode" value="items" ${allRequestItemsRemain?'':'checked'}><span><b>یک یا چند قلم از درخواست</b><br>قلم‌های مربوط به این ثبت را انتخاب کن.</span></label><div class="supplyLinkItems" id="supplyLinkItemChecks" ${allRequestItemsRemain?'hidden':''}>${bought.map(it=>`<label><input type="checkbox" data-supply-link-item="${it.index}"><span>${esc(it.name)} — تعداد درخواست: ${fa(it.qty)} ${esc(it.unit||'')}</span></label>`).join('')}</div><div class="supplyQtyAdjust" id="supplyQtyAdjust"><b style="font-size:11px">تعداد نهایی خرید</b><div class="purchaseQtySub" style="margin:3px 0 0">برای اقلام انتخاب‌شده، در صورت تفاوت تعداد را اصلاح کن.</div>${bought.map(it=>{const priorTx=txs.find(t=>String(t.id)===String(editingId));const prior=(priorTx?.supplyLink?.items||forcedSupplyLink?.items||[]).find(x=>Number(x.index)===Number(it.index))||{};const other=(Array.isArray(prior.purchaseBonusItems)?prior.purchaseBonusItems:[]).map(g=>`${g.name} | ${g.qty} | ${g.unit||'عدد'}`).join('\n');return `<div class="purchaseQtyRow" data-linked-qty-row="${it.index}"><div class="purchaseQtyName">${esc(it.name)}</div><div class="purchaseQtyMeta">تعداد درخواست: ${fa(it.qty)} ${esc(it.unit||'')}</div><div class="purchaseQtyChoices"><label><input type="radio" name="linkedQtyMode${it.index}" value="same" checked> مطابق درخواست</label><label><input type="radio" name="linkedQtyMode${it.index}" value="changed"> تغییر کرده</label></div><div class="purchaseQtyInput" data-linked-qty-input="${it.index}" hidden><input type="number" min="0.001" step="any" inputmode="decimal" data-linked-final-qty="${it.index}" value="${esc(it.qty)}" aria-label="تعداد نهایی ${esc(it.name)}"><span style="font-size:10px;white-space:nowrap">${esc(it.unit||'واحد')}</span></div><div class="purchaseBonusFields"><button type="button" class="bonusOpenBtn" data-open-purchase-bonus="${it.index}">＋ ثبت / ویرایش اشانتیون این قلم</button><label>اشانتیون از همین کالا<input type="number" min="0" step="1" inputmode="numeric" data-linked-bonus-same="${it.index}" value="${Math.max(0,Number(prior.purchaseBonusSameQty||0))}" placeholder="تعداد"></label><label>اشانتیونِ کالای دیگر <small>هر خط: نام کالا | تعداد | واحد</small><textarea data-linked-bonus-other="${it.index}" rows="2" placeholder="مثال: دستمال کاغذی | 2 | بسته">${esc(other)}</textarea></label></div></div>`}).join('')}</div>`;box.querySelectorAll('input[name="supplyLinkMode"]').forEach(radio=>radio.addEventListener('change',()=>{const list=$('supplyLinkItemChecks');if(list)list.hidden=radio.value!=='items'||!radio.checked;syncLinkedQtyRows()}));box.querySelectorAll('input[data-supply-link-item]').forEach(el=>el.addEventListener('change',syncLinkedQtyRows));box.querySelectorAll('input[name^="linkedQtyMode"]').forEach(radio=>radio.addEventListener('change',()=>{const idx=radio.name.replace('linkedQtyMode','');const row=box.querySelector(`[data-linked-qty-input="${idx}"]`);if(row)row.hidden=radio.value!=='changed'}));syncLinkedQtyRows();}
function syncLinkedQtyRows(){const box=$('supplyLinkOptions');if(!box)return;const mode=document.querySelector('input[name="supplyLinkMode"]:checked')?.value||'whole';const selected=mode==='whole'?[...box.querySelectorAll('[data-linked-qty-row]')].map(x=>x.dataset.linkedQtyRow):[...box.querySelectorAll('[data-supply-link-item]:checked')].map(x=>x.dataset.supplyLinkItem);box.querySelectorAll('[data-linked-qty-row]').forEach(row=>{row.hidden=!selected.includes(row.dataset.linkedQtyRow);});}
function updateAutoPurchaseDescription(){const desc=$('txDesc');if(!desc||mode!=='purchase')return;if(editingId)return;let r=null,chosen=[];if(forcedSupplyLink){r=procurement.find(x=>String(x.id)===String(forcedSupplyLink.requestId));chosen=(forcedSupplyLink.items||[]).map(x=>({...x}));}else{const sel=$('supplyLinkRequest');r=procurement.find(x=>String(x.id)===String(sel?.value));if(r){const bought=remainingBoughtItems(r,editingId);const modeEl=document.querySelector('input[name="supplyLinkMode"]:checked');if((modeEl?.value||'whole')==='whole'&&bought.length===r.items.length)chosen=bought;else chosen=[...document.querySelectorAll('[data-supply-link-item]:checked')].map(c=>bought.find(x=>x.index===Number(c.dataset.supplyLinkItem))).filter(Boolean);}}if(!r){desc.value='';return;}const names=chosen.map(x=>x.name).filter(Boolean);const whole=chosen.length===r.items.length&&r.items.length>0&&chosen.every(x=>r.items.some(y=>y.index===x.index||y.name===x.name));desc.value=whole?`خرید کامل درخواست #${r.id}`:`خرید اقلام ${names.join('، ')||'انتخاب‌نشده'} از درخواست #${r.id}`;}
document.addEventListener('change',e=>{if(e.target?.id==='supplyLinkRequest'||e.target?.name==='supplyLinkMode'||e.target?.matches?.('[data-supply-link-item]')){if(e.target?.id==='supplyLinkRequest')renderSupplyLinkItems();updateAutoPurchaseDescription();}});
function selectedSupplyLink(){if(forcedSupplyLink){const items=[];for(const it of forcedSupplyLink.items){const sameBonusRaw=String(document.querySelector(`[data-linked-bonus-same="${it.index}"]`)?.value??it.purchaseBonusSameQty??'0').replace(/[٬,،\s]/g,'');if(!/^\d+$/.test(sameBonusRaw)){alert(`تعداد اشانتیون «${it.name}» باید عدد صحیح صفر یا بیشتر باشد.`);return undefined}const otherRaw=String(document.querySelector(`[data-linked-bonus-other="${it.index}"]`)?.value??'');const purchaseBonusItems=[];for(const line of otherRaw.split(/\r?\n/).map(x=>x.trim()).filter(Boolean)){const parts=line.split('|').map(x=>x.trim());if(parts.length<2||!parts[0]||!/^\d+(?:\.\d+)?$/.test(parts[1])||Number(parts[1])<=0){alert(`اشانتیون کالای دیگر برای «${it.name}» باید به شکل «نام کالا | تعداد | واحد» باشد.`);return undefined}purchaseBonusItems.push({name:parts[0],qty:Number(parts[1]),unit:parts[2]||'عدد'})}items.push({...it,requestedQty:Number(it.qty),qty:Number(it.finalQty??it.qty),purchaseBonusSameQty:Number(sameBonusRaw),purchaseBonusItems})}return {requestId:forcedSupplyLink.requestId,requestLabel:'درخواست خرید #'+forcedSupplyLink.requestId,mode:forcedSupplyLink.mode,items}}const sel=$('supplyLinkRequest');if(!sel||!sel.value){alert('برای ثبت تراکنش خرید، اتصال به درخواست خرید الزامی است.');return undefined;}const r=procurement.find(x=>String(x.id)===String(sel.value));if(!r)return null;const bought=remainingBoughtItems(r,editingId);const modeEl=document.querySelector('input[name="supplyLinkMode"]:checked');const linkMode=modeEl?.value||(bought.length===r.items.length?'whole':'items');let selected;if(linkMode==='whole'){if(bought.length!==r.items.length){alert('بخشی از اقلام این درخواست قبلاً متصل شده‌اند؛ قلم‌های باقی‌مانده را جداگانه انتخاب کن.');return undefined}selected=bought}else{const checks=[...document.querySelectorAll('[data-supply-link-item]:checked')];if(!checks.length){alert('حداقل یک قلم خریداری‌شده از درخواست را انتخاب کن.');return undefined}selected=checks.map(c=>bought.find(it=>it.index===Number(c.dataset.supplyLinkItem))).filter(Boolean)}const items=[];for(const it of selected){const changed=document.querySelector(`input[name="linkedQtyMode${it.index}"]:checked`)?.value==='changed';const raw=document.querySelector(`[data-linked-final-qty="${it.index}"]`)?.value;const finalQty=changed?Number(raw):Number(it.qty);if(!Number.isFinite(finalQty)||finalQty<=0){alert(`تعداد نهایی «${it.name}» باید بیشتر از صفر باشد.`);return undefined}const sameBonusRaw=String(document.querySelector(`[data-linked-bonus-same="${it.index}"]`)?.value??'0').replace(/[٬,،\s]/g,'');if(!/^\d+$/.test(sameBonusRaw)){alert(`تعداد اشانتیون «${it.name}» باید عدد صحیح صفر یا بیشتر باشد.`);return undefined}const otherRaw=String(document.querySelector(`[data-linked-bonus-other="${it.index}"]`)?.value??'');const purchaseBonusItems=[];for(const line of otherRaw.split(/\r?\n/).map(x=>x.trim()).filter(Boolean)){const parts=line.split('|').map(x=>x.trim());if(parts.length<2||!parts[0]||!/^\d+(?:\.\d+)?$/.test(parts[1])||Number(parts[1])<=0){alert(`اشانتیون کالای دیگر برای «${it.name}» باید به شکل «نام کالا | تعداد | واحد» باشد.`);return undefined}purchaseBonusItems.push({name:parts[0],qty:Number(parts[1]),unit:parts[2]||'عدد'})}items.push({index:it.index,name:it.name,qty:finalQty,requestedQty:Number(it.qty),unit:it.unit||'',qtyChanged:finalQty!==Number(it.qty),purchaseBonusSameQty:Number(sameBonusRaw),purchaseBonusItems})}return {requestId:r.id,requestLabel:'درخواست خرید #'+r.id,mode:linkMode,items}}
function supplyLinkSummary(link){if(!link)return '';const names=(link.items||[]).map(it=>it.name).filter(Boolean);return `${esc(link.requestLabel||('درخواست خرید #'+link.requestId))} · ${link.mode==='whole'?'کل درخواست':'اقلام: '+names.join('، ')}`}
/* v276: در «خرید از شخص» فقط مبلغی که کاربر واقعاً تعیین می‌کند (تنخواه + واریزی‌های مصرفی) پرداخت‌شده ثبت می‌شود
   و ماندهٔ تأمین‌نشده به حساب همان شخص می‌رود (نه به‌صورت خودکار از تنخواه). اگر پرداختی هم ثبت نشود، کل مبلغ به حساب شخص می‌رود. */
function personPurchaseFormOn(){try{var s=document.getElementById('pplTxPerson');return mode==='purchase'&&!!(s&&String(s.value||''))&&!($('txOfficialInvoice')&&$('txOfficialInvoice').checked)}catch(_){return false}}
function saveTx(){let _newLockedUses=null;
 if(mode==='withdraw'){
  if(!canWithdraw()){alert('دسترسی ثبت برداشت برای این سمت فعال نیست.');return}
  const desc=$('txDesc').value.trim();if(!desc){alert('شرح / توضیحات برداشت را وارد کنید.');return}
  const total=toRial($('txWithdraw').value);if(!(total>0)){alert('مبلغ برداشت را وارد کنید.');return}
  const src=$('withdrawSource').value||'cashbox';
  const picks=(src==='driver'||src==='mixed')?selectedWithdrawFundUses():[];
  const picksTotal=picks.reduce((a,u)=>a+u.amount,0);
  // v257: بخش «تعهد فردا» مستقل از منبع برداشت و به‌صورت یک چک‌باکس (مانند فرم خرید) تعیین می‌شود.
  const basketOn=!!($('withdrawBasketToggle')&&$('withdrawBasketToggle').checked);
  let basketAmt=basketOn?Math.max(0,toRial($('withdrawBasket')?.value||'')||0):0;
  if(basketAmt>total+0.001){alert('مبلغ تعهد فردا نمی‌تواند از مبلغ برداشت بیشتر باشد.');return}
  const rest=Math.max(0,total-basketAmt);
  const parts={cashbox:0,driver:0,basket:basketAmt,pool:0};if(withdrawDriverLock){parts.driver=Math.max(0,Number(withdrawDriverLockAmount)||0)+picksTotal;if(parts.driver>rest+0.001){alert('مبلغ قفل‌شدهٔ کارت رانندگان از مبلغ کل برداشت بیشتر است.');return}parts.cashbox=Math.max(0,rest-parts.driver);if(parts.cashbox+parts.driver!==rest){alert('جمع بخش‌های منبع برداشت با مبلغ برداشت برابر نیست.');return}}else
  if(src==='mixed'){
   parts.cashbox=Math.max(0,toRial($('withdrawCash').value)||0);
   parts.driver=picksTotal>0?picksTotal:Math.max(0,toRial($('withdrawDriver').value)||0);
   if(parts.cashbox+parts.driver!==rest){alert('مجموع بخش‌های منبع برداشت (بدون تعهد فردا) باید دقیقاً برابر باقی‌ماندهٔ مبلغ برداشت باشد.');return}
  }else if(src==='driver'){
   parts.driver=picksTotal>0?picksTotal:rest;
   if(picksTotal>0&&picksTotal!==rest){alert('جمع انتخاب از واریزی‌های کارت رانندگان باید دقیقاً برابر باقی‌ماندهٔ مبلغ برداشت (بدون تعهد فردا) باشد.');return}
  }else if(src==='pool'){
   parts.pool=Math.max(0,toRial($('withdrawPoolAmount')?.value||'')||0);
   if(parts.pool!==rest){alert('مبلغ استفاده از سبد تخفیفات باید دقیقاً برابر باقی‌ماندهٔ مبلغ برداشت (بدون تعهد فردا) باشد. برای انتقال کل مبلغ به تعهد فردا، مبلغ تعهد را کم کن.');return}
  }else parts.cashbox=rest;
  const oldTx=editingId?txs.find(t=>t.id===editingId):null;
  if(editingId&&(!oldTx||!canEditLedgerRow(oldTx))){alert('ویرایش این برداشت مجاز نیست یا مهلت ۳ روزهٔ ویرایش آن گذشته است.');return}
  const releasedAllocs=[];
  if(editingId&&!withdrawDriverLock)driverFunds.forEach(f=>{if(!Array.isArray(f.allocations))return;const keep=[];f.allocations.forEach(a=>{if(a&&String(a.txId)===String(editingId)&&a.kind==='withdraw')releasedAllocs.push({fund:f,a});else keep.push(a)});f.allocations=keep});
  if(parts.driver>0&&(parts.driver-(withdrawDriverLock?(Number(withdrawDriverLockAmount)||0):0))>availableDriverFundBalance()+0.001){releasedAllocs.forEach(z=>z.fund.allocations.push(z.a));alert('مبلغ بخش کارت رانندگان از ماندهٔ قابل استفادهٔ امروز بیشتر است.');return}
  const id=editingId||Date.now();
  const item={id,recordedDate:(editingId&&(txs.find(x=>x.id===editingId)||{}).recordedDate)||today(),date:$('txDate').value.trim()||today(),desc,deposit:0,depositType:'',withdraw:total,withdrawSource:(withdrawDriverLock?((parts.cashbox>0.000001&&parts.driver>0.000001)?'mixed':(parts.driver>0.000001?'driver':(parts.pool>0.000001?'pool':'cashbox'))):src),withdrawParts:parts,purchase:0,freight:0,purchaseSource:'',freightSource:'',purchaseCash:0,purchaseDriver:0,freightCash:0,freightDriver:0};
  if(withdrawDriverLock){item.driverFundUses=(Array.isArray(withdrawDriverLockUses)?withdrawDriverLockUses:[]).map(u=>({...u,kind:'withdraw'}));if(picksTotal>0){for(const u of picks){const fund=driverFunds.find(x=>String(x.id)===u.fundId);if(!fund||!fundEligibleForPurchase(fund)||u.amount>fundAvailable(fund)+0.000001){releasedAllocs.forEach(z=>z.fund.allocations.push(z.a));alert('مبلغ انتخاب‌شده از واریزی‌های کارت رانندگان بیش از ماندهٔ قابل استفادهٔ آن است یا آن واریزی دیگر قابل استفاده نیست.');renderWithdrawFundOptions();return}}item.driverFundUses=item.driverFundUses.concat(picks.map(u=>({fundId:String(u.fundId),amount:u.amount,desc:u.desc||driverFunds.find(f=>String(f.id)===String(u.fundId))?.desc||'واریزی کارت رانندگان',kind:'withdraw'})))}}else if(parts.driver>0){
   let uses;
   if(picksTotal>0){
    for(const u of picks){const fund=driverFunds.find(x=>String(x.id)===u.fundId);if(!fund||!fundEligibleForPurchase(fund)||u.amount>fundAvailable(fund)+0.000001){releasedAllocs.forEach(z=>z.fund.allocations.push(z.a));alert('مبلغ انتخاب‌شده از واریزی‌های کارت رانندگان بیشتر از ماندهٔ قابل استفادهٔ آن است یا آن واریزی دیگر قابل استفاده نیست.');renderWithdrawFundOptions();return}}
    uses=picks.map(u=>({fundId:String(u.fundId),amount:u.amount,desc:u.desc||driverFunds.find(f=>String(f.id)===String(u.fundId))?.desc||'واریزی کارت رانندگان'}));
   }else{
    const alloc=driverFundUsesForAmount(parts.driver);
    if(alloc.remaining>0){releasedAllocs.forEach(z=>z.fund.allocations.push(z.a));alert('ماندهٔ کافی در واریزی‌های امروز کارت رانندگان وجود ندارد.');return}
    uses=alloc.uses;
   }
   item.driverFundUses=uses.map(u=>({...u,kind:'withdraw'}));
  }
  // v257: ساخت سبد «تعهد فردا» برای برداشت و حفظ تسویه‌های قبلی هنگام ویرایش (سیمتریک با خرید).
  let basketCleared=false;
  if(editingId){
   const _ob=oldTx&&oldTx.purchaseBasket;
   if(parts.basket>0.000001){
    const _settled=_ob?Math.max(0,(Number(_ob.amount)||0)-(Number(_ob.remaining)||0)):0;
    item.purchaseBasket={amount:parts.basket,remaining:Math.max(0,parts.basket-_settled),createdDate:(_ob&&_ob.createdDate)||today(),createdBy:(_ob&&_ob.createdBy)||(current&&current.name)||'',settlements:(_ob&&Array.isArray(_ob.settlements))?_ob.settlements.map(s=>({...s})):[]};
    const oldBasketUses=(Array.isArray(oldTx&&oldTx.driverFundUses)?oldTx.driverFundUses:[]).filter(u=>u&&u.basket);
    if(oldBasketUses.length)item.driverFundUses=(Array.isArray(item.driverFundUses)?item.driverFundUses:[]).concat(oldBasketUses.map(u=>({...u})));
   }else if(_ob){basketCleared=true}
  }else if(parts.basket>0.000001){
   item.purchaseBasket={amount:parts.basket,remaining:parts.basket,createdDate:today(),createdBy:current?.name||'',settlements:[]};
  }
  if(editingId&&basketCleared)driverFunds.forEach(f=>{if(Array.isArray(f.allocations))f.allocations=f.allocations.filter(a=>!(a&&a.basket&&a.txId!==undefined&&a.txId!==null&&String(a.txId)===String(editingId)))});
  if(editingId)txs=txs.map(x=>x.id===editingId?item:x);else txs.push(item);
  const newDriverUses=(withdrawDriverLock?picks:(Array.isArray(item.driverFundUses)?item.driverFundUses:[])).filter(u=>u&&!u.basket&&Number(u.amount)>0);
  if(newDriverUses.length){
   newDriverUses.forEach(u=>{const fund=driverFunds.find(f=>String(f.id)===String(u.fundId));if(!fund)return;fund.allocations=fund.allocations||[];fund.allocations.push({id:'fa_'+item.id+'_'+u.fundId,date:item.date,amount:u.amount,kind:'withdraw',desc:'برداشت: '+item.desc,by:current?.name||'',txId:item.id})});
   save(FUND_K,driverFunds);
  }else if(releasedAllocs.length||basketCleared){save(FUND_K,driverFunds)}
  save(TXK,txs);resetForm();renderAll();go('ledger');return;
 }
 if(mode==='deposit'&&!can('depositCreate')){alert('دسترسی ثبت واریزی برای این سمت فعال نیست.');return}if(mode==='deposit'&&!isAdmin()){if(isPurchasingRole()&&!isFundManagerRole()&&$('depositType').value!=='cashbox'){alert('مسئول خرید فقط مجاز به ثبت واریزی شارژ تنخواه است.');return}if(isFundManagerRole()&&!isPurchasingRole()&&$('depositType').value!=='driver'){alert('مدیر صندوق فقط مجاز به ثبت واریزی کارت رانندگان است.');return}}if(mode==='purchase'&&!can('purchaseCreate')){alert('دسترسی ثبت خرید برای این سمت فعال نیست.');return}const desc=$('txDesc').value.trim();if(!desc){alert('شرح / توضیحات را وارد کنید.');return}const d=mode==='deposit'?toRial($('txDeposit').value):0,p=mode==='purchase'?toRial($('txPurchase').value):0,f=0;const official=mode==='purchase'&&!!$('txOfficialInvoice')?.checked;if(!(d||p||f)){alert('مبلغ را وارد کنید.');return}if(mode==='purchase'&&!official&&!driverEditLock&&!personPurchaseFormOn()&&!purchaseBasketToggleOn()&&availableDriverFundBalance()<=0.000001){const usesDriver=sel=>sel.value==='driver'||(sel.value==='mixed'&&((num($(sel.id.replace('Source','Cash')).value)>0&&$(sel.id.replace('Source','Part1Source')).value==='driver')||(num($(sel.id.replace('Source','Driver')).value)>0&&$(sel.id.replace('Source','Part2Source')).value==='driver')));if(usesDriver($('purchaseSource'))||usesDriver($('freightSource'))){alert('ماندهٔ قابل استفاده‌ای از کارت رانندگان وجود ندارد؛ منبع خرید و کرایه را روی تنخواه بگذارید.');return}}let item;if(mode==='deposit')item={id:editingId||Date.now(),recordedDate:(editingId&&(txs.find(x=>x.id===editingId)||{}).recordedDate)||today(),date:$('txDate').value.trim()||today(),desc,deposit:d,depositType:$('depositType').value,purchase:0,freight:0,purchaseSource:'',freightSource:'',purchaseCash:0,purchaseDriver:0,freightCash:0,freightDriver:0};else{const uses=official?[]:selectedPurchaseFundUses();if(uses.length&&!canUseFunds()){alert('دسترسی استفاده از واریزی‌های صندوق برای این نقش فعال نیست.');return}const poolAmt=(official||driverEditLock)?0:v253ActivePurchasePoolAmount();if(poolAmt>p+0.5){alert('مبلغ سبد تخفیفات نمی‌تواند از اصل مبلغ خرید بیشتر باشد.');return}const pT=Math.max(0,p-poolAmt);let fundTotal=0;for(const u of uses){const fund=driverFunds.find(x=>String(x.id)===u.fundId);if(!fund||!fundSelectableForPurchase(fund)||u.amount>fundAvailableForEdit(fund)+0.000001){alert('این واریزی برگشت‌خورده یا تسویه‌شده است، یا ماندهٔ قابل استفادهٔ کافی ندارد.');renderPurchaseFundOptions();return}fundTotal+=u.amount}if(fundTotal>pT){alert('جمع مصرف از واریزی‌های صندوق و سبد تخفیفات نمی‌تواند از اصل مبلغ خرید بیشتر باشد.');return}const basketOn=!official&&!driverEditLock&&!personPurchaseFormOn()&&purchaseBasketToggleOn();let basketAmount=0;let ps;if(official){ps={cash:0,driver:0}}else if(driverEditLock){const _locked=Number(driverEditLockDriverAmount)||0;if(pT<_locked-0.000001){alert('مبلغ اصل خرید نمی‌تواند از بخش تأمین‌شده با کارت رانندگان و سبد تخفیفات کمتر باشد.');return}const _basketMax=Math.max(0,pT-_locked-fundTotal);let _basket=0;if(purchaseBasketToggleOn()){const _raw=$('purchaseBasketAmount')?String($('purchaseBasketAmount').value||'').trim():'';_basket=_raw!==''?Math.max(0,Math.min(toRial(_raw),_basketMax)):_basketMax}basketAmount=_basket;const _cash=Math.max(0,pT-_locked-fundTotal-_basket);ps={cash:_cash,driver:Math.min(_locked,pT)+fundTotal};_newLockedUses=uses.filter(u=>u&&!u.basket&&Number(u.amount)>0)}else if(personPurchaseFormOn()){const _paidCash=Math.max(0,toRial($('pplPaidCash')?$('pplPaidCash').value:'')||0);if(_paidCash+fundTotal>pT+0.5){alert('مبلغ پرداختی (تنخواه + واریزی‌ها) نمی‌تواند از مبلغ خرید پس از تخفیف بیشتر باشد.');return}ps={cash:_paidCash,driver:fundTotal}}else if(basketOn){const _src=$('purchaseSource').value;let _cash=_src==='cashbox'?pT:(_src==='mixed'?toRial($('purchaseCash').value):0);if(_src==='driver')_cash=0;if(!(_cash>=0))_cash=0;if(_src!=='cashbox'&&_cash+fundTotal+poolAmt>p+0.5){alert('جمع مبلغ تنخواه و واریزی‌های صندوق و سبد تخفیفات نمی‌تواند از اصل مبلغ خرید بیشتر باشد.');return}const _remainder=Math.max(0,pT-_cash-fundTotal);const _raw=$('purchaseBasketAmount')?String($('purchaseBasketAmount').value||'').trim():'';if(_raw!==''&&$('purchaseBasketAmount')&&$('purchaseBasketAmount').dataset.userEdited&&toRial(_raw)>_remainder+0.5){alert('مبلغ تعهد روزهای بعد نمی‌تواند از ماندهٔ تأمین‌نشده ('+money(_remainder)+' '+currencyUnit()+') بیشتر باشد.');return}basketAmount=_raw!==''?Math.max(0,Math.min(toRial(_raw),_remainder)):_remainder;_cash+=(_remainder-basketAmount);ps={cash:_cash,driver:fundTotal};$('purchaseSource').value=_cash<=0?'driver':(fundTotal<=0?'cashbox':'mixed');$('purchaseCash').value=_cash?fa(_cash):'';$('purchaseDriver').value=fundTotal?fa(fundTotal):''}
else if(fundTotal>0){const cash=Math.max(0,pT-fundTotal);ps={cash,driver:fundTotal};$('purchaseSource').value=cash===0?'driver':'mixed';$('purchaseCash').value=cash?fa(cash):'';$('purchaseDriver').value=fundTotal?fa(fundTotal):''}else{ps=validateMixed($('purchaseSource').value,p,'purchaseCash','purchaseDriver','خرید');if(!ps)return;if(poolAmt>0){let _pl=poolAmt;const _pc=Math.min(ps.cash,_pl);ps.cash-=_pc;_pl-=_pc;const _pd=Math.min(ps.driver,_pl);ps.driver-=_pd;_pl-=_pd;if(_pl>0.5){alert('مبلغ سبد تخفیفات از مبلغ قابل تأمین این خرید بیشتر است.');return}}}if(official)ps={cash:0,driver:0};const fs={cash:0,driver:0};const supplyLink=driverEditLock?((txs.find(x=>x.id===editingId)||{}).supplyLink||null):selectedSupplyLink();if(supplyLink===undefined)return;item={id:editingId||Date.now(),recordedDate:(editingId&&(txs.find(x=>x.id===editingId)||{}).recordedDate)||today(),freightRecordedDate:editingId?((txs.find(x=>x.id===editingId)||{}).freightRecordedDate||''):'',date:$('txDate').value.trim()||today(),desc,deposit:0,depositType:'',purchase:p,freight:f,purchaseSource:official?'official':(personPurchaseFormOn()?(ps.driver>0.000001?(ps.cash>0.000001?'mixed':'driver'):(ps.cash>0.000001?'cashbox':'person')):$('purchaseSource').value),freightSource:official?'official':'cashbox',purchaseCash:ps.cash,purchaseDriver:ps.driver,freightCash:fs.cash,freightDriver:fs.driver,driverFundUses:uses.map(u=>({...u})),supplyLink,purchaseDeliveryDate:String($('purchaseDeliveryDate')?.value||today()).trim(),purchaseDeliveryDelayDays:Number($('purchaseDeliveryDelay')?.value||0),noFreight:!!$('txNoFreight')?.checked,officialInvoice:official};if(basketAmount>0.000001){item.purchaseBasket={amount:basketAmount,remaining:basketAmount,createdDate:today(),createdBy:current?.name||'',settlements:[]}}// v254: هنگام ویرایش خرید، کرایه‌ای که از انبار ثبت شده نباید صفر شود (فرم کرایه مخفی است؛ قبلاً مبلغ کرایه پاک می‌شد و در کارت کرایه دیده نمی‌شد).
if(editingId&&!official&&!driverEditLock){const _pf=txs.find(x=>x.id===editingId)||{};item.freight=Number(_pf.freight)||0;item.freightSource=_pf.freightSource||'cashbox';item.freightCash=Number(_pf.freightCash)||0;item.freightDriver=Number(_pf.freightDriver)||0;}if(driverEditLock){const _o=txs.find(x=>x.id===editingId)||{};item.purchaseSource=ps.cash<=0.000001?(ps.driver>0.000001?'driver':'cashbox'):(ps.driver<=0.000001?'cashbox':'mixed');item.freight=Number(_o.freight)||0;item.freightSource=_o.freightSource||'cashbox';item.freightCash=Number(_o.freightCash)||0;item.freightDriver=Number(_o.freightDriver)||0;item.driverFundUses=(Array.isArray(_o.driverFundUses)?_o.driverFundUses.map(u=>({...u})):[]).concat(uses.map(u=>({...u})));item.driverFundKind=_o.driverFundKind;item.driverFundId=_o.driverFundId;item.driverFundAllocationId=_o.driverFundAllocationId;item.driverFundAllocationIds=Array.isArray(_o.driverFundAllocationIds)?[..._o.driverFundAllocationIds]:_o.driverFundAllocationIds;item.supplyLink=_o.supplyLink;item.noFreight=!!_o.noFreight;item.purchaseDeliveryDate=_o.purchaseDeliveryDate;item.purchaseDeliveryDelayDays=_o.purchaseDeliveryDelayDays;if(basketAmount>0.000001){const _settled=_o.purchaseBasket?Math.max(0,(Number(_o.purchaseBasket.amount)||0)-(Number(_o.purchaseBasket.remaining)||0)):0;item.purchaseBasket={amount:basketAmount,remaining:Math.max(0,basketAmount-_settled),createdDate:(_o.purchaseBasket&&_o.purchaseBasket.createdDate)||today(),createdBy:(_o.purchaseBasket&&_o.purchaseBasket.createdBy)||(current&&current.name)||'',settlements:(_o.purchaseBasket&&Array.isArray(_o.purchaseBasket.settlements))?_o.purchaseBasket.settlements.map(s=>({...s})):[]}}else{item.purchaseBasket=_o.purchaseBasket}}}
try{applyInvoicePhotoToItem(item)}catch(_ip){}if(editingId){const old=txs.find(x=>x.id===editingId);if(old&&!driverEditLock&&mode==='purchase'){const oldBasketUses=(Array.isArray(old.driverFundUses)?old.driverFundUses:[]).filter(u=>u&&u.basket);const newUses=(Array.isArray(item.driverFundUses)?item.driverFundUses:[]).filter(u=>u&&!u.basket);if(oldBasketUses.length){item.driverFundUses=newUses.concat(oldBasketUses.map(u=>({...u})));item.purchaseDriver=(Number(item.purchaseDriver)||0)+oldBasketUses.reduce((a,u)=>a+Math.max(0,Number(u.amount)||0),0)}else{item.driverFundUses=newUses}if(old.purchaseBasket){const _ob=old.purchaseBasket;const _settled=Math.max(0,(Number(_ob.amount)||0)-(Number(_ob.remaining)||0));const _newAmount=Number(item.purchaseBasket&&item.purchaseBasket.amount||0);if(_newAmount>0.000001){item.purchaseBasket={amount:_newAmount,remaining:Math.max(0,_newAmount-_settled),createdDate:_ob.createdDate||today(),createdBy:_ob.createdBy||'',settlements:Array.isArray(_ob.settlements)?_ob.settlements.map(s=>({...s})):[]}}else{delete item.purchaseBasket}}if(releaseTxFundAllocations(editingId,{onlyNonBasket:true}).length)save(FUND_K,driverFunds)}txs=txs.map(x=>x.id===editingId?item:x)}else txs.push(item);
if(mode==='purchase'&&!driverEditLock&&item.supplyLink?.requestId){const linkedReq=procurement.find(r=>String(r.id)===String(item.supplyLink.requestId));if(linkedReq){{const deliveryDate=String($('purchaseDeliveryDate')?.value||today()).trim();const dm=deliveryDate.match(/^(\d{4})\/(\d{1,2})\/(\d{1,2})$/);const delayRaw=String($('purchaseDeliveryDelay')?.value??0);const delay=Number(delayRaw);if(!dm||Number(dm[2])<1||Number(dm[2])>12||Number(dm[3])<1||Number(dm[3])>jalaliMonthDays(Number(dm[1]),Number(dm[2]))||`${dm[1]}/${String(Number(dm[2])).padStart(2,'0')}/${String(Number(dm[3])).padStart(2,'0')}`<today()||!/^[0-9]+$/.test(delayRaw)||!Number.isSafeInteger(delay)||delay<0||delay>365){alert('تاریخ تحویل یا تعداد روز تأخیر معتبر نیست.');return}const linkItems=item.supplyLink.items||[];linkItems.forEach(x=>{const it=linkedReq.items[Number(x.index)];if(it){it.status='bought';it.requestedQtyAtPurchase=Number(x.requestedQty??it.qty);it.boughtQty=Number(x.qty??it.qty);it.purchaseQtyChanged=Number(it.boughtQty)!==Number(it.qty);it.deliveryDate=`${dm[1]}/${String(Number(dm[2])).padStart(2,'0')}/${String(Number(dm[3])).padStart(2,'0')}`;it.deliveryDelayDays=delay;it.buyerName=current?.name||'—';linkedReq.buyerName=it.buyerName;}})}linkedReq.noFreight=!!item.noFreight;linkedReq.noFreightTxId=item.noFreight?item.id:null;save(PROC_K,procurement)}}const _pushUses=(driverEditLock&&_newLockedUses)?_newLockedUses:(Array.isArray(item.driverFundUses)?item.driverFundUses:[]).filter(u=>u&&!u.basket);if(mode==='purchase'&&_pushUses.length){_pushUses.forEach(u=>{const fund=driverFunds.find(x=>String(x.id)===u.fundId);if(!fund)return;fund.allocations=fund.allocations||[];fund.allocations.push({id:'fa_'+item.id+'_'+String(u.fundId)+'_'+Math.floor(Math.random()*9999),date:item.date,amount:u.amount,kind:'purchase',desc:item.desc||'',by:current?.name||'',txId:item.id})});save(FUND_K,driverFunds)}try{commitInvoicePhoto(item)}catch(_cp){}save(TXK,txs);resetForm();renderAll();go('ledger')}

function balanceAt(i){let b=0;for(let n=0;n<=i;n++)b+=balanceDeltaOf(txs[n]||{});return b}
function comboHtml(total,cash,driver){if(!total)return '';const cp=Math.max(0,Math.min(100,Math.round(cash/total*100)));return `<div class="combo"><div class="comboLine"><span>تنخواه</span><b>${money(cash)} ریال</b></div><div class="comboLine"><span>کارت رانندگان</span><b>${money(driver)} ریال</b></div><div class="comboBar"><i class="cash" style="width:${cp}%"></i><i class="driver" style="width:${100-cp}%"></i></div></div>`}
function sourceBlock(label,total,source,cash,driver){return `<div><span>${label}</span><b>${money(total)} ریال</b><small>${sourceText(source)}</small>${source==='mixed'?comboHtml(total,cash,driver):''}</div>`}
function txPeriodMatches(raw){const mode=window.dashboardPeriodMode||'all';if(mode==='all')return true;const key=dateKey(raw),now=dateKey(today());if(!key||!now)return true;if(mode==='day')return key===now;if(mode==='month')return key.slice(0,6)===now.slice(0,6);const [jy,jm,jd]=today().split('/').map(Number),[gy,gm,gd]=jalaliToGregorian(jy,jm,jd);const cur=new Date(gy,gm-1,gd);const parts=String(raw||'').split('/').map(Number);if(parts.length!==3)return false;const g=jalaliToGregorian(parts[0],parts[1],parts[2]);const dt=new Date(g[0],g[1]-1,g[2]);const diff=Math.floor((cur-dt)/86400000);return diff>=0&&diff<7}
/* v260: ملاک نمایش «جمع واریزی/جمع اصل خرید/جمع کرایه» تاریخ ثبتِ عمل در اپ است، نه تاریخ خودِ تراکنش.
   یعنی کرایه‌ای که بابت خریدی از چند روز قبل امروز ثبت شود، در جمع کرایهٔ امروز می‌آید. */
function txRecordDate(x){const r=x&&x.recordedDate;return (r&&String(r).trim())?String(r).trim():String((x&&x.date)||'')}
function txFreightRecordDate(x,map){const r=x&&x.freightRecordedDate;if(r&&String(r).trim())return String(r).trim();const m=(map&&x)?map[String(x.id)]:null;if(m)return m;return txRecordDate(x)}
function txInDashboardPeriod(x){return txPeriodMatches((x&&x.date)||'')}
/* v260: اگر کرایه از انبار ثبت شده باشد، تاریخ ثبتش در warehouseFreight.date نگه داشته می‌شود. */
function freightRecordDateMap(){const m={};try{(Array.isArray(procurement)?procurement:[]).forEach(r=>{((r&&r.items)||[]).forEach(it=>{const wf=it&&it.warehouseFreight;if(wf&&wf.txId&&wf.date){const k=String(wf.txId),mm=String(wf.date).match(/\d{4}\/\d{1,2}\/\d{1,2}/),dd=mm?mm[0]:'';if(dd&&(!m[k]||String(m[k])<dd))m[k]=dd}})});}catch(_){}return m}
function computeDashSums(){let d=0,p=0,f=0;const fmap=freightRecordDateMap();txs.forEach(x=>{const rd=txRecordDate(x);if(txPeriodMatches(rd)){if(x.depositType!=='person')d+=Number(x.deposit)||0}if(!x.officialInvoice){if(txPeriodMatches(rd))p+=Number(x.purchase)||0;if(txPeriodMatches(txFreightRecordDate(x,fmap)))f+=Number(x.freight)||0}});return {d,p,f}}
function renderDashboardStats(){const s=computeDashSums();$('sumDeposit').textContent=money(s.d);$('sumPurchase').textContent=money(s.p);$('sumFreight').textContent=money(s.f)}
function renderRoleDashboard(){
  /* Dashboard visibility is calculated independently for each card. */
  const assignedIds=[...new Set([...(Array.isArray(current?.roleIds)?current.roleIds:[]),current?.roleId,...userRoleIds(current)].filter(Boolean).map(String))];
  const storedRoles=load(RK,[]);
  const allRoles=Array.isArray(storedRoles)&&storedRoles.length?storedRoles:(Array.isArray(roles)?roles:[]);
  const assignedRoles=assignedIds.map(id=>allRoles.find(r=>String(r.id)===id)||((roles||[]).find(r=>String(r.id)===id))).filter(Boolean);
  const rolePerms={};
  assignedRoles.forEach(r=>Object.entries(r.permissions||{}).forEach(([k,v])=>{rolePerms[k]=rolePerms[k]===true||v===true;}));
  const hasAssignedPermission=(key)=>isAdmin()||rolePerms[key]===true||getRole(current)?.permissions?.[key]===true;
  const financeRole=hasAssignedPermission('cardFinance');
  const procurementRole=hasAssignedPermission('cardProcurement');
  const fundManagerRole=hasAssignedPermission('cardFundManager')||assignedRoles.some(r=>/صندوق/.test(String(r.name||'')));
  const fundCard=$('fundManagerCard');
  if(fundCard){
    fundCard.classList.toggle('hidden',!fundManagerRole);
    fundCard.style.setProperty('display',fundManagerRole?'block':'none','important');
    fundCard.setAttribute('aria-hidden',fundManagerRole?'false':'true');
  }
  const front=$('financeFace'),back=$('procurementFace'),flip=$('dashboardFlip'),wrap=$('dashboardCards');
  if(front)front.classList.toggle('hidden',!financeRole);
  if(back)back.classList.toggle('hidden',!procurementRole);
  if(wrap){
    const any=financeRole||procurementRole;
    const both=financeRole&&procurementRole;
    /* The fund-manager card lives inside dashboardCards, so keep its parent visible even when the user has neither finance nor procurement card. */
    wrap.classList.toggle('hidden',!(any||fundManagerRole));
    wrap.classList.toggle('bothCards',both);
    const visibleCardCount=(financeRole?1:0)+(procurementRole?1:0)+(fundManagerRole?1:0);
    wrap.classList.toggle('multiCards',visibleCardCount>1);
    const homePage=$('pageHome');if(homePage)homePage.classList.toggle('multiCards',visibleCardCount>1);
    wrap.classList.toggle('noFlipCards',!any);
    const setting=$('cardViewSetting');
    if(setting)setting.classList.toggle('hidden',!both);
    wrap.querySelectorAll('[data-flip-card]').forEach(btn=>btn.classList.toggle('hidden',!both));
    const view=loadCardView();
    wrap.classList.toggle('separate',view==='separate');
    if(flip){flip.classList.toggle('ready',both&&view==='flip');if(!(both&&view==='flip'))flip.classList.remove('flipped');flip.style.display=any?'':'none';}
  }
  if(procurementRole){
    const pending=procurement.filter(r=>r.approvalStatus==='pending').length;
    const approved=procurement.filter(r=>r.approvalStatus==='approved');
    const waitingSupply=approved.filter(r=>(r.items||[]).some(i=>i.status==='pending')).length;
    const rejected=procurement.filter(r=>r.approvalStatus==='rejected').length;
    const notBought=approved.filter(r=>(r.items||[]).some(i=>i.status==='unavailable'&&String(i.unavailableDate||'')===String(today()))).length;
    if($('dashPendingApproval'))$('dashPendingApproval').textContent=fa(pending);
    if($('dashPendingSupply'))$('dashPendingSupply').textContent=fa(waitingSupply);
    if($('dashRejected'))$('dashRejected').textContent=fa(rejected);
    if($('dashNotBought'))$('dashNotBought').textContent=fa(notBought);
  }
}
function loadCardView(){try{return localStorage.getItem('bazargani_card_view_v1')||'flip'}catch(e){return 'flip'}}function setCardView(view){try{localStorage.setItem('bazargani_card_view_v1',view)}catch(e){}document.querySelectorAll('[data-card-view]').forEach(b=>b.classList.toggle('active',b.dataset.cardView===view));const wrap=$('dashboardCards'),flip=$('dashboardFlip');if(wrap)wrap.classList.toggle('separate',view==='separate');if(flip){flip.classList.toggle('ready',wrap?.classList.contains('bothCards')&&view==='flip');if(view==='separate')flip.classList.remove('flipped')}renderRoleDashboard()}

const themeChoices={default:['#0f4c75','#1976b9'],forest:['#24594b','#2e7863'],plum:['#543c68','#75538e'],wine:['#713c49','#984f60'],slate:['#3b4d63','#526a85'],brown:['#65503d','#8b6a4b']};
// v202: رنگ نوار وضعیت/نوبار گوشی (نوار اعلان و کلیدهای پایین) و مانیفست PWA را هم‌رنگ تم می‌کند.
// برای هر تم یک فایل مانیفست واقعی و هم‌مبدأ ساخته شده است؛ مانیفست Blob در نصب PWA پایدار نیست، پس از فایل ثابت استفاده می‌کنیم.
// v203: توجه — نوار «بالای» گوشی (نوار اعلان/وضعیت) با theme-color تغییر می‌کند، ولی نوار «پایین» سیستم اندروید
// (کلیدهای بازگشت/خانه/برنامه‌ها یا نوار ژست) متعلق به خود اندروید است و هیچ وب‌اپ/PWA نمی‌تواند رنگش را تعیین کند
// (chromium issue 40759522). این محدودیت مرورگر است، نه ایراد اپ.
// v204: طبق تصمیم کاربر، حالت نمایش اپ روی «تمام‌صفحه» (display: fullscreen) تنظیم شد تا نوار پایین اندروید
// اصلاً نمایش داده نشود و کاربر در صورت نیاز با کشیدن از لبهٔ بالا/پایین آن را موقتاً ببیند.
const themeManifestFiles={default:'./manifest.webmanifest',forest:'./manifest-forest.webmanifest',plum:'./manifest-plum.webmanifest',wine:'./manifest-wine.webmanifest',slate:'./manifest-slate.webmanifest',brown:'./manifest-brown.webmanifest'};
function syncThemeColor(primary,name){
 try{
  let metas=document.querySelectorAll('meta[name="theme-color"]');
  if(!metas.length){const m=document.createElement('meta');m.setAttribute('name','theme-color');document.head.appendChild(m);metas=document.querySelectorAll('meta[name="theme-color"]')}
  metas.forEach(m=>m.setAttribute('content','#ffffff'));
 }catch(_){}
 try{
  const link=document.querySelector('link[rel="manifest"]');
  if(!link)return;
  if(link.__samanBlobUrl){try{URL.revokeObjectURL(link.__samanBlobUrl)}catch(_){}link.__samanBlobUrl=null}
  const href=themeManifestFiles[name]||themeManifestFiles.default;
  if(link.getAttribute('href')!==href)link.setAttribute('href',href);
 }catch(_){}
}
function applyTheme(primary,accent,name){document.documentElement.style.setProperty('--blue',primary);document.documentElement.style.setProperty('--blue2',accent);document.documentElement.style.setProperty('--accent',primary);document.documentElement.style.setProperty('--theme-color',primary);syncThemeColor(primary,name)}
function chooseTheme(name){const v=themeChoices[name]||themeChoices.default;const key=themeChoices[name]?name:'default';applyTheme(v[0],v[1],key);try{localStorage.setItem('bazargani_theme_v1',key)}catch(e){}document.querySelectorAll('.themeDot').forEach(b=>b.classList.toggle('active',b.dataset.theme===key))}function loadThemeChoice(){let name='default';try{name=localStorage.getItem('bazargani_theme_v1')||'default';if(name.startsWith('{'))name='default'}catch(e){}chooseTheme(themeChoices[name]?name:'default')}
function renderDriverCardSafely(){
 try{
  const totalEl=$('driverAccountTotal'),usedEl=$('driverUsedTotal'),remainingEl=$('driverRemainingTotal'),rowsEl=$('driverLedgerRows');
  if(!totalEl||!usedEl||!remainingEl||!rowsEl||!Array.isArray(txs))return;
  const todayKey=dateKey(today());
  const todayTxs=txs.filter(x=>dateKey(x.date)===todayKey);
  const fundRows=driverFunds.filter(f=>fundHomeDayOf(f,today())===todayKey);
  const ledgerDeposits=todayTxs.reduce((sum,x)=>sum+(Number(x.deposit||0)>0&&x.depositType==='driver'?Number(x.deposit||0):0),0);
  const fundDeposits=fundRows.reduce((sum,f)=>sum+Math.max(0,Number(f.amount)||0),0);
  // Transactions linked to a fund allocation are already represented by fund.allocations.
  const txUsed=todayTxs.reduce((sum,x)=>sum+(!x.driverFundId&&!(Array.isArray(x.driverFundUses)&&x.driverFundUses.length)?Number(x.purchaseDriver||0)+Number(x.freightDriver||0):0),0);
  const fundUsedTotal=fundRows.reduce((sum,f)=>sum+fundUsed(f),0);
  const returnedTotal=fundRows.reduce((sum,f)=>sum+fundReturned(f),0);
  const total=ledgerDeposits+fundDeposits,used=txUsed+fundUsedTotal,remaining=total-used-returnedTotal;
  totalEl.textContent=money(total);if($('driverAccountTotalCompact'))$('driverAccountTotalCompact').textContent=money(total);usedEl.textContent=money(used);remainingEl.textContent=money(remaining);if($('driverReturnedTotal'))$('driverReturnedTotal').textContent=money(returnedTotal)+' ریال';
  const rows=[];
  todayTxs.forEach((x,i)=>{
   if(Number(x.deposit||0)>0&&x.depositType==='driver')rows.push({date:x.date||'',desc:x.desc||'واریزی کارت رانندگان',amount:Number(x.deposit||0),kind:'in',index:i*1000+10});
   if(!x.driverFundId&&!(Array.isArray(x.driverFundUses)&&x.driverFundUses.length)){const spent=Number(x.purchaseDriver||0)+Number(x.freightDriver||0);if(spent>0)rows.push({date:x.date||'',desc:x.desc||'مصرف در خرید',amount:spent,kind:'out',index:i*1000+20});}
  });
  fundRows.forEach((f,i)=>{
   rows.push({date:f.date||'',desc:f.desc||'واریزی کارت رانندگان',amount:Math.max(0,Number(f.amount)||0),kind:'in',index:100000+i*100});
   (f.allocations||[]).forEach((a,j)=>{const amount=Math.max(0,Number(a.amount)||0);if(amount&&a.kind!=='purchase'&&a.kind!=='withdraw')rows.push({date:a.date||f.date||'',desc:(a.kind==='cashbox'?'انتقال به تنخواه: ':'مصرف: ')+(a.desc||f.desc||'واریزی کارت رانندگان'),amount,kind:'out',index:100000+i*100+10+j});});
   const ret=fundReturned(f);if(ret>0)rows.push({date:f.returnedAt||f.date||'',desc:'برگشت به صندوق · '+(f.desc||'واریزی کارت رانندگان'),amount:ret,kind:'out',index:100000+i*100+90});
  });
  todayTxs.forEach((x,i)=>{const uses=Array.isArray(x.driverFundUses)?x.driverFundUses:[];const amount=uses.reduce((a,u)=>a+Math.max(0,Number(u.amount)||0),0);if(amount>0)rows.push({date:x.date||'',desc:(x.withdraw?'تجمیع برداشت از کارت رانندگان · ':'تجمیع مصرف در خرید · ')+(x.desc||(x.withdraw?'برداشت':'خرید'))+' · '+uses.map(u=>String(u.desc||driverFunds.find(f=>String(f.id)===String(u.fundId))?.desc||'کارت رانندگان')).join('، '),amount,kind:'out',index:200000+i*100});});
  rows.sort((a,b)=>b.index-a.index);
  rowsEl.innerHTML=rows.length?rows.map(x=>`<div class="driverLedgerRow ${x.kind}"><span class="driverLedgerDesc">${esc(x.date)} · ${esc(x.desc)}</span><b>${x.kind==='in'?'+':'−'}${money(x.amount)} ریال</b></div>`).join(''):'<div class="driverLedgerEmpty">امروز هنوز گردش حسابی ثبت نشده است.</div>';
 }catch(err){console.error('Driver card update failed:',err);}
}
function renderAll(){let d=0,p=0,f=0,b=0;txs.forEach(x=>{const driverCredit=(Array.isArray(x.driverFundUses)?x.driverFundUses:[]).reduce((sum,u)=>sum+Math.max(0,Number(u.amount)||0),0);d+=Number(x.deposit)||0;p+=effectivePurchaseOf(x);f+=Number(x.freight)||0;b+=balanceDeltaOf(x)});$('balance').textContent=money(b);renderLastReconcile();const todayKey=dateKey(today());const driverToday=txs.filter(x=>dateKey(x.date)===todayKey&&x.deposit&&x.depositType==='driver').reduce((sum,x)=>sum+Number(x.deposit||0),0);if($('driverDepositsToday'))$('driverDepositsToday').textContent=money(driverToday);renderDashboardStats();$('balanceStatus').textContent=b>=0?'مثبت':'منفی';renderRoleDashboard();renderDriverCardSafely();applyPermissions();const recentBase=txs.map((x,i)=>({x,stamp:i*2}));const recentVirtual=[];txs.forEach((x,i)=>{const uses=(Array.isArray(x.driverFundUses)?x.driverFundUses:[]).filter(u=>!u.basket);const total=uses.reduce((a,u)=>a+Math.max(0,Number(u.amount)||0),0);if(total>0)recentVirtual.push({x:{id:'driver-use-'+x.id,date:x.date,desc:(x.withdraw?'تجمیع واریزی کارت رانندگان در برداشت: ':'تجمیع مصرف کارت رانندگان در خرید: ')+(x.desc||''),deposit:total,depositType:'driver',purchase:0,freestandingDriverUse:true,freestandingWithdrawUse:!!x.withdraw,driverFundUses:uses},stamp:i*2+1})});const recent=[...recentBase,...recentVirtual].sort((a,b)=>b.stamp-a.stamp).slice(0,6);$('recent').innerHTML=recent.length?recent.map(({x})=>{const i=txs.indexOf(x),v=x.deposit||x.withdraw||x.purchase+x.freight,bal=i>=0?balanceAt(i):null;return `<div class="tx ${x.freestandingDriverUse?'aggregatedDriverUse':''}"><div class="icon ${x.deposit?'deposit':isWithdrawTx(x)?'withdraw':'purchase'}" aria-hidden="true"><svg viewBox="0 0 24 24">${x.deposit?'<path d="M12 19.5V6"/><path d="m6.2 11.6 5.8-5.8 5.8 5.8"/>':'<path d="M12 4.5V18"/><path d="m6.2 12.4 5.8 5.8 5.8-5.8"/>'}</svg></div><div class="txmain"><b>${esc(x.desc)}</b><small>${esc(x.date)} · ${x.freestandingDriverUse?(x.freestandingWithdrawUse?'واریزی تجمیعی کارت رانندگان (برداشت)':'واریزی تجمیعی مصرف کارت رانندگان'):x.deposit?'واریزی · '+sourceText(x.depositType):isWithdrawTx(x)?'برداشت · '+withdrawSourceLabel(x):(x.officialInvoice?'فاکتور رسمی':'خرید + کرایه')}</small></div><div class="txmoney ${x.deposit?'green':isWithdrawTx(x)?'withdraw':(x.officialInvoice?'official':'red')}">${x.deposit?'+':(x.officialInvoice?'':'-')}${money(v)}<small>${bal===null?'جزئیات در گردش کارت رانندگان':'مانده '+money(bal)}</small></div></div>`}).join(''):'<div class="empty">هنوز تراکنشی ثبت نشده است.</div>';renderLedger();renderPricing();renderPurchaseBaskets();if(current?.role==='admin')renderUsers();showUpdateInfo();if(current?.role==='admin')renderProcurement();try{renderDriverCardSafely()}catch(e){console.error(e)}}
function sourceDetailHtml(x){
 if(isWithdrawTx(x)){
  const p=withdrawPartsOf(x);const uses=(x.driverFundUses||[]).filter(u=>Number(u.amount)>0);
  return `<div class="details"><div><span>مبلغ برداشت</span><b>${money(x.withdraw)} ریال</b></div>${p.cashbox>0?`<div><span>از تنخواه</span><b>${money(p.cashbox)} ریال</b></div>`:''}${p.driver>0?`<div><span>از کارت رانندگان</span><b>${money(p.driver)} ریال</b></div>`:''}${p.basket>0?`<div><span>از تعهد فردا</span><b>${money(p.basket)} ریال</b></div>`:''}${uses.length?`<div><span>واریزی‌های مصرف‌شده</span><b>${uses.map(u=>esc((u.desc||driverFunds.find(f=>String(f.id)===String(u.fundId))?.desc||'کارت رانندگان')+' · '+money(Number(u.amount)||0)+' ریال')).join('<br>')}</b></div>`:''}</div>`;
 }
 if(x.deposit)return `<div class="details"><div><span>نوع واریزی</span><b>${sourceText(x.depositType)}</b></div><div><span>مبلغ</span><b>${money(x.deposit)} ریال</b></div></div>`;
 const discount=x.discount&&Number(x.discount.amount)>0?x.discount:null;const credits=Array.isArray(x.discountCredits)?x.discountCredits.filter(c=>Number(c&&c.amount)>0):[];
 return `<div class="details">${sourceBlock('اصل خرید',effectivePurchaseOf(x),x.purchaseSource,x.purchaseCash,x.purchaseDriver)}${sourceBlock('کرایه',x.freight,x.freightSource,x.freightCash,x.freightDriver)}${x.officialInvoice?`<div><span>وضعیت</span><b>پرداخت از حساب شرکت</b><small>بدون اثر در ماندهٔ حساب</small></div>`:''}<div><span>جمع سند</span><b>${money(effectivePurchaseOf(x)+(Number(x.freight)||0))} ریال</b></div>${discount?`<div><span>تخفیف ثبت‌شده</span><b>${money(discount.amount)} ریال (${fa(discount.percent)}٪)</b><small>مبلغ اولیه: ${money(discount.oldPurchase)} ریال${discount.note?' · '+esc(discount.note):''}</small></div>`:''}${credits.length?`<div><span>اعتبار منتقل‌شده به این خرید</span><b>${credits.map(c=>esc((c.fromDesc||'خرید')+' · '+money(Number(c.amount)||0)+' ریال')).join('<br>')}</b>${x.discountTransferNote?`<small>توضیحات مختصر: ${esc(x.discountTransferNote)}</small>`:''}</div>`:''}${x.purchaseBasket&&Number(x.purchaseBasket.amount||0)>0?`<div><span>تعهد روزهای بعد</span><b>مانده: ${money(Math.max(0,Number(x.purchaseBasket.remaining||0)))} ریال از ${money(Number(x.purchaseBasket.amount||0))} ریال</b></div>`:''}${Number(x.poolUsed)>0?`<div><span>مصرف سبد تخفیفات</span><b>${money(Number(x.poolUsed)||0)} ریال</b><small>این مبلغ از اصل تعهد/خرید کسر شده است${Array.isArray(x.poolCredits)&&x.poolCredits.length?' · '+x.poolCredits.map(c=>esc((c.fromDesc||'اعتبار تخفیف')+' · '+money(Number(c.amount)||0)+' ریال')).join('، '):''}</small></div>`:''}${(()=>{const _du=(Array.isArray(x.driverFundUses)?x.driverFundUses:[]).filter(z=>!z.basket&&Number(z.amount)>0);return _du.length?`<div><span>کارت‌های رانندگان این خرید</span><b>${_du.map(z=>esc((z.desc||driverFunds.find(f=>String(f.id)===String(z.fundId))?.desc||'کارت رانندگان')+' · '+money(Number(z.amount)||0)+' ریال')).join('<br>')}</b></div>`:''})()}</div>`}
function dateKey(s){return String(s||'').replace(/[۰-۹]/g,d=>'۰۱۲۳۴۵۶۷۸۹'.indexOf(d)).replace(/[^0-9]/g,'')}
function amountMatches(x,needle){if(!needle)return true;const n=num(needle);const p=withdrawPartsOf(x);return [x.deposit,x.withdraw,x.purchase,x.freight,x.purchase+x.freight,x.purchaseCash,x.purchaseDriver,x.freightCash,x.freightDriver,p.cashbox,p.driver,p.basket].some(v=>Number(v)===n)}
const openLedgerTxs=new Set();
function renderLedger(){const q=$('searchBox').value.trim();const amount=$('amountFilter').value.trim();const from=dateKey($('dateFrom').value);const to=dateKey($('dateTo').value);const typ=$('typeFilter').value;const baseRows=txs.map((x,i)=>({...x,index:i,stamp:i*2}));const virtualRows=[];txs.forEach((tx,i)=>{const uses=(Array.isArray(tx.driverFundUses)?tx.driverFundUses:[]).filter(u=>!u.basket);const amount=uses.reduce((a,u)=>a+Math.max(0,Number(u.amount)||0),0);if(amount>0)virtualRows.push({id:'driver-use-'+tx.id,date:tx.date,desc:(tx.withdraw?'تجمیع واریزی کارت رانندگان در برداشت: ':'تجمیع مصرف کارت رانندگان در خرید: ')+(tx.desc||''),deposit:amount,depositType:'driver',purchase:0,freight:0,index:i,stamp:i*2+1,virtualUse:true,virtualWithdraw:!!tx.withdraw,driverFundUses:uses});});const reconRows=[];if(Array.isArray(recons)){recons.forEach(r=>{if(!r)return;if(!isAdmin()&&(r.ledger===false||!canReconcileLedger()))return;const rd=dateKey(r.date);if(!rd)return;let pos=-1;for(let i=txs.length-1;i>=0;i--){const dk=dateKey(txs[i]&&txs[i].date);if(dk&&dk<=rd){pos=i;break}}reconRows.push({id:'recon-'+r.id,reconId:r.id,recon:true,reconDate:r.date||'',reconTime:r.time||'',reconBy:r.by||'',desc:'تا این لحظه مغایرت‌گیری انجام شده است',date:r.date||'',reconTs:(Number(r.ts)||Date.parse(r.iso)||0),stamp:(pos>=0?pos*2+1.5:-1)})})}const arr=[...baseRows,...virtualRows,...reconRows].filter(x=>{const dk=dateKey(x.date);if(q&&!ledgerSearchMatch(x,q))return false;if(x.recon&&(amount||typ))return false;if(amount&&!amountMatches(x,amount))return false;if(from&&dk<from)return false;if(to&&dk>to)return false;if(typ==='deposit'&&!x.deposit)return false;if(typ==='purchase'&&(x.deposit||x.withdraw))return false;if(typ==='withdraw'&&!x.withdraw)return false;return true}).sort((a,b)=>b.stamp-a.stamp||((Number(b.reconTs)||0)-(Number(a.reconTs)||0)));$('ledger').innerHTML=arr.length?arr.map(x=>{if(x.recon)return `<div class="ledgerEntry reconItem"><div class="ledgerSummary reconSummary"><span class="ledgerSummaryTop"><span class="ledgerSummaryTitle">${esc(x.desc)}</span></span><span class="ledgerSummaryMeta"><span>${esc(x.reconDate)}</span>${x.reconTime?`<span>ساعت ${esc(x.reconTime)}</span>`:''}${x.reconBy?`<span>توسط ${esc(x.reconBy)}</span>`:''}</span><span class="reconBadgeWrap">${isAdmin()?`<button type="button" class="reconDelBtn" data-recon-del="${esc(x.reconId)}" aria-label="حذف مغایرت‌گیری" title="حذف این ثبت مغایرت‌گیری"><svg viewBox="0 0 24 24"><path d="M3 6h18"/><path d="M8 6V4h8v2"/><path d="M19 6l-1 15H6L5 6"/><path d="M10 11v6M14 11v6"/></svg></button>`:''}<span class="reconCheckBadge" aria-hidden="true"><svg viewBox="0 0 24 24"><path d="m5 12.5 4.2 4.2L19 7"/></svg></span></span></div></div>`;const isDeposit=!!x.deposit,isWithdraw=!isDeposit&&isWithdrawTx(x),official=!isDeposit&&!isWithdraw&&!!x.officialInvoice,total=isWithdraw?Number(x.withdraw)||0:effectivePurchaseOf(x)+(Number(x.freight)||0),b=balanceAt(x.index),cls=isDeposit?'depositItem':isWithdraw?'withdrawItem':(official?'officialItem':'purchaseItem'),opened=openLedgerTxs.has(String(x.id)),drvLock=txDriverLocked(x),drvFull=drvLock&&txDriverFullyLocked(x),finalDoc=txDocumentFinalized(x),canEditRow=canEditLedgerRow(x),canDelRow=canDeleteLedgerRow(x)&&!drvLock,canDiscount=canDiscountPurchase(x);return `<div class="ledgerEntry ${cls}${opened?' open':''}"><button type="button" class="ledgerSummary" data-ledger-toggle="${esc(x.id)}" aria-expanded="${opened?'true':'false'}"><span class="ledgerSummaryTop"><span class="ledgerSummaryTitle">${esc(x.desc||'بدون شرح')}</span><span class="ledgerSummaryAmount ${isDeposit?'green':isWithdraw?'withdraw':(official?'official':'red')}">${isDeposit?'+':(official?'':'−')}${money(isDeposit?x.deposit:total)}</span></span><span class="ledgerSummaryMeta"><span>${esc(x.date||'')}</span><span class="ledgerTypePill ${isDeposit?'deposit':isWithdraw?'withdraw':(official?'official':'purchase')}">${isDeposit?'واریزی · '+esc(sourceText(x.depositType)):isWithdraw?'برداشت · '+esc(withdrawSourceLabel(x)):(official?'فاکتور رسمی':'خرید + کرایه')}</span>${!x.virtualUse&&!isDeposit&&x.purchaseBasket&&Number(x.purchaseBasket.remaining||0)>0.000001?`<span class="ledgerLockPill basketPill" title="ماندهٔ این خرید که از واریزی روزهای بعد تسویه می‌شود">سبد: ${money(Number(x.purchaseBasket.remaining||0))}</span>`:''}${!x.virtualUse&&drvLock?`<span class="ledgerLockPill" title="${drvFull?'این تراکنش کاملاً از واریزی کارت رانندگان تأمین شده و پرونده روز آن بسته شده است':'بخش کارت رانندگان این تراکنش قفل شده است'}">🔒 ${drvFull?'کارت رانندگان قفل':'قفل کارت رانندگان'}</span>`:''}</span><span class="ledgerExpandIcon" aria-hidden="true"><svg viewBox="0 0 24 24"><path d="m6 9 6 6 6-6"/></svg></span></button>${opened?`<div class="ledgerExpanded">${sourceDetailHtml(x)}${!x.virtualUse&&x.purchaseBasket&&(x.purchaseBasket.settlements||[]).length?`<div class="details driverUseBreakdown"><div><span>تسویه‌های «تعهد روزهای بعد»</span><b>${(x.purchaseBasket.settlements||[]).map(s=>esc((s.desc||'کارت رانندگان')+' · '+s.date+' · '+money(Number(s.amount)||0)+' ریال')).join('<br>')}</b></div></div>`:''}${x.virtualUse?`<div class="details driverUseBreakdown"><div><span>${x.virtualWithdraw?'جزئیات کارت‌های استفاده‌شده در همین برداشت':'جزئیات کارت‌های مصرف‌شده در همین خرید'}</span><b>${(x.driverFundUses||[]).map(u=>esc((u.desc||driverFunds.find(f=>String(f.id)===String(u.fundId))?.desc||'کارت رانندگان')+' · '+money(Number(u.amount)||0)+' ریال')).join('<br>')}</b></div></div>`:''}${x.supplyLink?`<button type="button" class="supplyLinkTag" data-supply-card="${esc(x.id)}" title="نمایش کارت درخواست تأمین"><b>قیمت مرتبط با تأمین:</b> ${supplyLinkSummary(x.supplyLink)}</button>`:''}<div class="itemfoot">${x.virtualUse?'':`<span>مانده پس از این تراکنش: ${money(b)} ریال</span>`}${!isDeposit&&finalDoc?'<span class="txFinalizeBadge is-finalized" title="سند نهایی شده و قابل ویرایش نیست"><svg viewBox="0 0 24 24"><path d="m5 12.5 4.2 4.2L19 7"/></svg><span>سند نهایی شد</span></span>':''}${!isDeposit&&txHasInvoice(x)?`<button class="iconBtn invoiceViewBtn" data-invoice-view="${x.id}" aria-label="نمایش عکس فاکتور" title="نمایش عکس فاکتور"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M4 8h3l1.5-2h7L17 8h3v11H4z"/><circle cx="12" cy="13" r="3.5"/></svg></button>`:''}${!isDeposit&&!x.virtualUse&&!txHasInvoice(x)&&canUploadInvoice(x)?`<button class="iconBtn invoiceUploadBtn" data-invoice-upload="${x.id}" aria-label="بارگذاری عکس فاکتور" title="بارگذاری عکس فاکتور"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M4 8h3l1.5-2h7L17 8h3v11H4z"/><circle cx="12" cy="13" r="3.2"/><path d="M18.4 3.4v4M16.4 5.4h4"/></svg></button>`:''}${!x.virtualUse&&drvLock?`<span class="txFinalizeBadge is-driver-locked" title="${drvFull?'این تراکنش کاملاً از واریزی کارت رانندگان تأمین شده و پرونده روز آن بسته شده است':'بخش کارت رانندگان این تراکنش قفل شده است'}">🔒 ${drvFull?'کارت رانندگان قفل':'قفل کارت رانندگان'}</span>`:''}${!x.virtualUse&&!finalDoc&&(canEditRow||canDelRow||canDiscount)?`${canDiscount?`<button class="iconBtn discount" data-discount="${x.id}" aria-label="ثبت تخفیف" title="ثبت تخفیف خرید">٪</button>`:''}${canEditRow?`<button class="iconBtn edit" data-edit="${x.id}" aria-label="ویرایش" title="ویرایش"><svg viewBox="0 0 24 24" fill="none" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L8 18l-4 1 1-4Z"/></svg></button>`:''}${canDelRow?`<button class="iconBtn delete" data-del="${x.id}" aria-label="حذف" title="حذف"><svg viewBox="0 0 24 24" fill="none" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 6h18"/><path d="M8 6V4h8v2"/><path d="M19 6l-1 15H6L5 6"/><path d="M10 11v6M14 11v6"/></svg></button>`:''}`:''}</div></div>`:''}</div>`}).join(''):'<div class="empty">تراکنشی با این فیلترها پیدا نشد.</div>'}

let pricingMode='pending';
function canSeePricing(){return isAdmin()||can('pricing')||userHasNamedRole(current,'اپراتور قیمت گذاری')||userHasNamedRole(current,'اپراتور قیمت‌گذاری')}
function pricingItemsFor(tx){
 const linked=dedupeSupplyItems(Array.isArray(tx.supplyLink?.items)?tx.supplyLink.items:[]);
 const req=procurement.find(r=>String(r.id)===String(tx.supplyLink?.requestId));
 const out=[]; const pendingGifts=[];
 const normName=v=>String(v||'').trim().replace(/\s+/g,' ').toLocaleLowerCase('fa');
 const normUnit=v=>String(v||'').trim().toLocaleLowerCase('fa');
 // First build all purchased rows so gifts can merge into a purchased row even if it appears later.
 linked.forEach((linkItem)=>{
  const idx=Number(linkItem.index),base={...linkItem,index:idx,name:linkItem.name||'کالا',qty:Number(linkItem.qty||0),unit:linkItem.unit||''};
  const warehouseItem=req?.items?.[idx];
  if(req&&Array.isArray(req.items)&&req.items.some(it=>it&&it.status==='bought'&&it.deliveryDate)&&(!warehouseItem||!warehouseItem.warehouseReceived))return;
  const purchaseSame=Math.max(0,Number(linkItem.purchaseBonusSameQty||0));
  const warehouseSame=Math.max(0,Number(warehouseItem?.warehouseBonusSameQty||0));
  const merged=out.find(row=>!row.isBonusItem&&normName(row.name)===normName(base.name)&&normUnit(row.unit)===normUnit(base.unit));if(merged){merged.qty+=base.qty+purchaseSame+warehouseSame;merged.paidQty+=base.qty;merged.bonusQty=Number(merged.bonusQty||0)+purchaseSame+warehouseSame;merged.warehouseBonusSameQty=Number(merged.warehouseBonusSameQty||0)+warehouseSame;merged.purchaseBonusSameQty=Number(merged.purchaseBonusSameQty||0)+purchaseSame;merged.mergedSourceIndexes=[...(merged.mergedSourceIndexes||[merged.index]),idx];}else out.push({...base,qty:base.qty+purchaseSame+warehouseSame,warehouseBonusSameQty:warehouseSame,purchaseBonusSameQty:purchaseSame,paidQty:base.qty,bonusQty:purchaseSame+warehouseSame,isBonusItem:false,mergedSourceIndexes:[idx]});
  (Array.isArray(linkItem.purchaseBonusItems)?linkItem.purchaseBonusItems:[]).forEach(gift=>pendingGifts.push({...gift,bonusSource:'purchase',warehouseBonusSourceIndex:idx}));
  (Array.isArray(warehouseItem?.warehouseBonusItems)?warehouseItem.warehouseBonusItems:[]).forEach(gift=>pendingGifts.push({...gift,bonusSource:'warehouse',warehouseBonusSourceIndex:idx}));
 });
 (Array.isArray(req?.warehouseBonusItems)?req.warehouseBonusItems:[]).forEach((gift,giftIndex)=>pendingGifts.push({...gift,bonusSource:'warehouseRequest',warehouseBonusSourceIndex:null,warehouseRequestGiftIndex:giftIndex}));
 let giftIndex=0;
 pendingGifts.forEach(gift=>{
  const name=String(gift.name||'').trim(),qty=Math.max(0,Number(gift.qty||0)),unit=String(gift.unit||'عدد');
  if(!name||qty<=0)return;
  const match=out.find(it=>normName(it.name)===normName(name)&&normUnit(it.unit)===normUnit(unit));
  if(match){match.qty+=qty;match.bonusQty=Number(match.bonusQty||0)+qty;match.mergedBonusQty=Number(match.mergedBonusQty||0)+qty;match.bonusSources=[...(match.bonusSources||[]),gift.bonusSource];}
  else out.push({index:gift.bonusSource==='warehouseRequest'?800000+Number(gift.warehouseRequestGiftIndex||0):300000+(Number(gift.warehouseBonusSourceIndex||0)*100)+giftIndex++,name,qty,unit,warehouseBonus:gift.bonusSource==='warehouse'||gift.bonusSource==='warehouseRequest',purchaseBonus:gift.bonusSource==='purchase',bonusSource:gift.bonusSource,paidQty:0,isBonusItem:true,warehouseBonusSourceIndex:gift.warehouseBonusSourceIndex,defaultLinkedToIndex:gift.bonusSource==='warehouseRequest'?null:Number(gift.warehouseBonusSourceIndex||0)});
 });
 out.forEach(it=>{if(it.isBonusItem&&it.defaultLinkedToIndex!=null){const main=out.find(row=>!row.isBonusItem&&(row.mergedSourceIndexes||[row.index]).includes(Number(it.defaultLinkedToIndex)));if(main)it.defaultLinkedToIndex=main.index;}});
 return out;
}
function pricingCalc(tx,rawItems){const items=rawItems.map(it=>({...it,qty:Number(it.qty||0),paidQty:Number(it.paidQty??it.qty??0),baseUnitPrice:Number(it.baseUnitPrice||0),isBonusItem:!!it.isBonusItem,isGiftOrigin:!!it.isGiftOrigin,linkedToIndexes:Array.isArray(it.linkedToIndexes)?it.linkedToIndexes.map(Number).filter(Number.isFinite):(it.linkedToIndex==null?[]:[Number(it.linkedToIndex)]),linkedToIndex:it.linkedToIndex==null?null:Number(it.linkedToIndex)}));const isLinkedGift=it=>it.isGiftOrigin&&it.linkedToIndexes.length>0;const weights=items.map(it=>(it.isBonusItem||isLinkedGift(it))?0:Math.max(0,it.qty*it.baseUnitPrice));const weightSum=weights.reduce((a,b)=>a+b,0),eligible=weights.map((w,i)=>w>0?i:-1).filter(i=>i>=0);const alloc=total=>{const out=items.map(()=>0);if(!eligible.length)return out;let used=0;eligible.forEach((idx,pos)=>{const v=pos===eligible.length-1?Number(total||0)-used:Math.round(Number(total||0)*weights[idx]/weightSum);out[idx]=v;used+=v});return out};const purchases=alloc(tx.purchase||0),freights=alloc(tx.freight||0);const result=items.map((it,i)=>({ ...it,allocatedPurchase:purchases[i],allocatedFreight:freights[i],landedUnitCost:it.qty>0?(purchases[i]+freights[i])/it.qty:0,landedTotal:purchases[i]+freights[i]}));const targetGiftQty=new Map();result.forEach(g=>{if(!g.isGiftOrigin||!g.linkedToIndexes.length)return;const targets=g.linkedToIndexes.filter(id=>result.some(x=>Number(x.index)===Number(id)&&x!==g));if(!targets.length)return;const perTarget=Number(g.qty||0)/targets.length;targets.forEach(id=>targetGiftQty.set(Number(id),(targetGiftQty.get(Number(id))||0)+perTarget))});result.forEach(g=>{if(!g.isGiftOrigin||!g.linkedToIndexes.length)return;const targets=g.linkedToIndexes.map(id=>result.find(x=>Number(x.index)===Number(id)&&x!==g)).filter(Boolean);if(!targets.length)return;let weighted=0,qty=0;targets.forEach(t=>{const allocatedQty=Number(g.qty||0)/targets.length;const baseCost=Number(t.allocatedPurchase||0)+Number(t.allocatedFreight||0);const unit=baseCost/(Math.max(0,Number(t.qty||0))+(targetGiftQty.get(Number(t.index))||0)||1);weighted+=unit*allocatedQty;qty+=allocatedQty;t.landedUnitCost=unit;t.landedTotal=unit*Number(t.qty||0)});g.allocatedPurchase=0;g.allocatedFreight=0;g.landedUnitCost=qty?weighted/qty:0;g.landedTotal=g.landedUnitCost*Number(g.qty||0)});return result}

const pricingVirtualMap=new Map();
function pricingContext(id){const v=pricingVirtualMap.get(String(id));if(v)return v;const parent=txs.find(x=>String(x.id)===String(id));return parent?{parent,view:parent,batchId:null,record:null}:null}
function pricingBatchChrono(it){const dk=String(dateKey(it?.warehouseReceivedDate||'')).padStart(8,'0');const tm=String(dateKey(it?.warehouseReceivedTime||'')).padStart(4,'0');const m=String(it?.warehouseBatchId||'').match(/wb_(\d{10,})_/);return {k:dk+tm,ms:m?Number(m[1]):0}}
function pricingBatchesFor(parent){if(!parent||parent.deposit||parent.warehouseFreightOnly||Number(parent.purchase||0)<=0||!parent.supplyLink?.requestId)return [];if(parent.supplyLink&&Array.isArray(parent.supplyLink.items)){const _d=dedupeSupplyItems(parent.supplyLink.items);if(_d.length!==parent.supplyLink.items.length)parent.supplyLink.items=_d;}const req=procurement.find(r=>String(r.id)===String(parent.supplyLink.requestId));if(!req||!Array.isArray(parent.supplyLink.items)||!parent.supplyLink.items.length)return [];const eligible=parent.supplyLink.items.filter(li=>!!req.items?.[Number(li.index)]?.warehouseReceived);if(!eligible.length)return [];const groups=new Map();eligible.forEach(li=>{const it=req.items[Number(li.index)],bid=String(it.warehouseBatchId||('wb_'+dateKey(it.warehouseReceivedDate||'')+'_'+dateKey(it.warehouseReceivedTime||'')));if(!groups.has(bid))groups.set(bid,[]);groups.get(bid).push(li)});const allQty=parent.supplyLink.items.reduce((n,li)=>n+Math.max(0,Number(li.qty||0)),0)||1;const receivedQty=eligible.reduce((n,li)=>n+Math.max(0,Number(li.qty||0)),0);const allReceived=receivedQty>=allQty;let allocatedPurchase=0,allocatedFreight=0;const entries=[...groups.entries()].map(([batchId,items],order)=>({batchId,items,order,first:req.items[Number(items[0].index)]}));entries.sort((a,b)=>{const ka=pricingBatchChrono(a.first),kb=pricingBatchChrono(b.first);if(ka.k!==kb.k)return ka.k<kb.k?-1:1;if(ka.ms!==kb.ms)return ka.ms-kb.ms;return a.order-b.order});const batchFreightInfo=entries.map(entry=>{for(const li of entry.items){const _wf=req.items[Number(li.index)]&&req.items[Number(li.index)].warehouseFreight;if(_wf&&_wf.saved)return Math.max(0,Number(_wf.amount)||0)}return null});const anyExplicitFreight=batchFreightInfo.some(v=>v!=null);const explicitFreightSum=batchFreightInfo.reduce((s,v)=>s+(v==null?0:v),0);const missingFreightQty=entries.reduce((n,e,i)=>n+(batchFreightInfo[i]==null?e.items.reduce((a,li)=>a+Math.max(0,Number(li.qty||0)),0):0),0);const parentFreight=Math.max(0,Number(parent.freight||0));const missingFreightBudget=Math.max(0,parentFreight-explicitFreightSum);const hasPending=!allReceived&&parent.supplyLink.items.some(li=>{const it=req.items?.[Number(li.index)];return !!it&&!it.warehouseReceived&&Number(li.qty||0)>0});const batchCount=entries.length+(hasPending?1:0);return entries.map((entry,i)=>{const batchId=entry.batchId,items=entry.items;const qty=items.reduce((n,li)=>n+Math.max(0,Number(li.qty||0)),0),last=i===entries.length-1;const state=parent.pricingBatches?.[batchId]||{};const totalPurchase=Math.max(0,Number(parent.purchase||0));const autoRemainder=!!(last&&allReceived);const remainingBefore=Math.max(0,totalPurchase-allocatedPurchase);const overrideVal=state.purchaseOverride==null?null:Math.max(0,Number(state.purchaseOverride)||0);let purchase;if(autoRemainder)purchase=remainingBefore;else if(overrideVal!=null)purchase=Math.min(overrideVal,remainingBefore);else purchase=Math.round(totalPurchase*qty/allQty);if(purchase>remainingBefore)purchase=remainingBefore;if(purchase<0)purchase=0;const freight=(anyExplicitFreight&&batchFreightInfo[i]!=null)?batchFreightInfo[i]:(anyExplicitFreight?(missingFreightQty>0?Math.round(missingFreightBudget*qty/missingFreightQty):0):(autoRemainder?Math.max(0,parentFreight-allocatedFreight):Math.round(parentFreight*qty/allQty)));allocatedPurchase+=purchase;allocatedFreight+=freight;const firstItem=req.items[Number(items[0].index)];const batchLabel='تحویل '+String(firstItem?.warehouseReceivedDate||'')+(firstItem?.warehouseReceivedTime?' · '+firstItem.warehouseReceivedTime:'');const view={...parent,id:'prb:'+encodeURIComponent(String(parent.id))+':'+encodeURIComponent(batchId),_pricingParentId:String(parent.id),_pricingBatchId:batchId,_pricingBatchIndex:i,_pricingBatchCount:batchCount,_pricingBatchAuto:autoRemainder,_pricingParentPurchase:totalPurchase,_pricingBatchOverride:overrideVal,batchLabel,purchase,freight,supplyLink:{...parent.supplyLink,items:items.map(x=>({...x}))},pricingItems:Array.isArray(state.pricingItems)?state.pricingItems:(allReceived&&entries.length===1&&Array.isArray(parent.pricingItems)?parent.pricingItems:[]),pricingApproved:state.pricingApproved===undefined?(allReceived&&entries.length===1?!!parent.pricingApproved:false):!!state.pricingApproved,pricingApprovedAt:state.pricingApprovedAt||null,pricingApprovedBy:state.pricingApprovedBy||'',documentApproved:state.documentApproved===undefined?(allReceived&&entries.length===1?!!parent.documentApproved:false):!!state.documentApproved};parent.pricingBatches=parent.pricingBatches||{};parent.pricingBatches[batchId]=parent.pricingBatches[batchId]||{};const ctx={parent,view,batchId,record:parent.pricingBatches[batchId]};pricingVirtualMap.set(String(view.id),ctx);return view})}
function persistPricingContext(ctx){if(!ctx)return;if(ctx.batchId){ctx.parent.pricingBatches=ctx.parent.pricingBatches||{};ctx.parent.pricingBatches[ctx.batchId]=ctx.record||{}}save(TXK,txs)}
/* v221: تعیین سهم اصل خرید هر پارت تحویل توسط اپراتور قیمت‌گذاری */
function applyBatchShare(id,rawValue){if(!canSeePricing()||!can('pricingEdit'))return;const ctx=pricingContext(id);if(!ctx||!ctx.batchId||!ctx.parent)return;const parent=ctx.parent;if(parent.documentApproved)return;if(ctx.record&&ctx.record.pricingApproved)return;const raw=String(rawValue==null?'':rawValue).trim();const total=Math.max(0,Number(parent.purchase||0));const views=pricingBatchesFor(parent);const idx=views.findIndex(v=>String(v._pricingBatchId)===String(ctx.batchId));if(idx<0)return;const prevSum=views.slice(0,idx).reduce((s,v)=>s+Math.max(0,Number(v.purchase||0)),0);const max=Math.max(0,total-prevSum);ctx.record=ctx.record||{};if(!raw){ctx.record.purchaseOverride=null}else{let val=toRial(raw);if(!Number.isFinite(val)||val<0)val=0;if(val>max){try{alert('سهم اصل خرید این پارت نمی‌تواند بیشتر از باقی‌ماندهٔ اصل خرید بار ('+money(max)+' '+currencyUnit()+') باشد.')}catch(_){}val=max}ctx.record.purchaseOverride=val}parent.pricingBatches=parent.pricingBatches||{};parent.pricingBatches[ctx.batchId]=ctx.record;persistPricingContext(ctx);renderPricing()}
function clearBatchShare(id){if(!canSeePricing()||!can('pricingEdit'))return;const ctx=pricingContext(id);if(!ctx||!ctx.batchId||!ctx.parent)return;if(ctx.parent.documentApproved)return;if(ctx.record&&ctx.record.pricingApproved)return;ctx.record=ctx.record||{};ctx.record.purchaseOverride=null;ctx.parent.pricingBatches=ctx.parent.pricingBatches||{};ctx.parent.pricingBatches[ctx.batchId]=ctx.record;persistPricingContext(ctx);renderPricing()}
function renderPricing(){const box=$('pricingList');if(!box)return;document.querySelectorAll('[data-pricing-mode]').forEach(b=>b.classList.toggle('active',b.dataset.pricingMode===pricingMode));if(!canSeePricing()){box.innerHTML='';return}const q=$('priceSearchBox')?.value.trim()||'', amount=$('priceAmountFilter')?.value.trim()||'', from=dateKey($('priceDateFrom')?.value||''), to=dateKey($('priceDateTo')?.value||'');pricingVirtualMap.clear();const all=txs.flatMap(pricingBatchesFor);const arr=all.filter(x=>{if(pricingMode==='final'?!x.documentApproved:pricingMode==='done'?(!x.pricingApproved||x.documentApproved):(!!x.pricingApproved||x.documentApproved))return false;if(q&&!pricingSearchMatch(x,q))return false;if(amount&&!amountMatches(x,amount))return false;const dk=dateKey(x.date);if(from&&dk<from)return false;if(to&&dk>to)return false;return true}).reverse();if(!arr.length){box.innerHTML=`<div class="pricingEmpty">${pricingMode==='final'?'سند نهایی‌شده‌ای وجود ندارد.':pricingMode==='done'?'هنوز قیمت‌گذاری ثبت‌شده‌ای وجود ندارد.':'خریدی برای قیمت‌گذاری وجود ندارد.'}</div>`;return}box.innerHTML=arr.map(tx=>{const items=pricingItemsFor(tx);const old=Array.isArray(tx.pricingItems)?tx.pricingItems:[];const rows=items.map(it=>{const prev=old.find(x=>Number(x.index)===Number(it.index))||{};return {index:Number(it.index),name:it.name||'کالا',qty:Number(it.qty||0),unit:it.unit||'',paidQty:Number(it.paidQty??it.qty??0),warehouseBonusSameQty:Number(it.warehouseBonusSameQty||0),purchaseBonusSameQty:Number(it.purchaseBonusSameQty||0),warehouseBonus:!!it.warehouseBonus,purchaseBonus:!!it.purchaseBonus,isGiftOrigin:!!(it.isBonusItem||it.bonusSource||it.purchaseBonus||it.warehouseBonus||it.defaultLinkedToIndex!=null),bonusSource:it.bonusSource||null,isBonusItem:prev.isBonusItem===undefined?!!(it.isBonusItem||it.bonusSource||it.purchaseBonus||it.warehouseBonus):!!prev.isBonusItem,linkedToIndex:Object.prototype.hasOwnProperty.call(prev,'linkedToIndex')?prev.linkedToIndex:(it.defaultLinkedToIndex??null),linkedToIndexes:Array.isArray(prev.linkedToIndexes)?prev.linkedToIndexes:(Object.prototype.hasOwnProperty.call(prev,'linkedToIndex')&&prev.linkedToIndex!=null?[Number(prev.linkedToIndex)]:(it.defaultLinkedToIndex!=null?[Number(it.defaultLinkedToIndex)]:[])),baseUnitPrice:Number(prev.baseUnitPrice||0)}});const calculated=pricingCalc(tx,rows);const canEdit=!tx.documentApproved;const saved=!!tx.pricingApproved;const canReturn=!!(isAdmin()||can('pricingReturn'))&&!tx.documentApproved&&!saved&&!!tx._pricingBatchId;const batchCount=Number(tx._pricingBatchCount||0),batchIndex=Number(tx._pricingBatchIndex||0),isBatchView=!!tx._pricingBatchId&&batchCount>1,isAutoRemainder=!!tx._pricingBatchAuto,purchaseOverrideSet=tx._pricingBatchOverride!=null;const batchEditorHtml=isBatchView?`<div class="pricingBatchShare${isAutoRemainder?' auto':''}"><div class="pricingBatchShareInfo"><b>سهم اصل خرید پارت ${fa(batchIndex+1)} از ${fa(batchCount)}</b><small>${isAutoRemainder?`باقی‌ماندهٔ خودکار تا کل اصل خرید بار (${money(tx._pricingParentPurchase||0)} ${currencyUnit()})`:purchaseOverrideSet?`مقدار دستیِ ثبت‌شده · کل اصل خرید بار: ${money(tx._pricingParentPurchase||0)} ${currencyUnit()}`:`مقدار پیش‌فرض بر اساس تعداد کالای این پارت · کل بار: ${money(tx._pricingParentPurchase||0)} ${currencyUnit()}`}</small></div><div class="pricingBatchShareInput"><input class="pricingInput moneyInput" inputmode="numeric" data-batch-purchase="${esc(tx.id)}" value="${esc(money(tx.purchase||0))}" placeholder="اصل خرید این پارت" ${(canEdit&&!saved&&!isAutoRemainder)?'':'disabled'} aria-label="سهم اصل خرید این پارت">${(!isAutoRemainder&&canEdit&&!saved&&purchaseOverrideSet)?`<button type="button" class="pricingBatchShareReset" data-batch-purchase-reset="${esc(tx.id)}" title="بازگشت به مقدار پیش‌فرض" aria-label="بازگشت به مقدار پیش‌فرض">↺</button>`:''}</div></div>`:'';const rowHtml=calculated.length?calculated.map((it,i)=>`<div class="pricingLine ${it.isBonusItem?'pricingGiftLine':''}" data-price-row-index="${it.index}"><div class="pricingItemName">${esc(it.name)}<small>${fa(it.qty)} ${esc(it.unit)}${it.purchaseBonus?' · اشانتیون کالای دیگر ثبت‌شده هنگام خرید':it.warehouseBonus?' · اشانتیون کالای دیگر ثبت‌شده در انبار':(it.purchaseBonusSameQty||it.warehouseBonusSameQty)?` · اشانتیون همان کالا: ${fa(Number(it.purchaseBonusSameQty||0)+Number(it.warehouseBonusSameQty||0))} عدد`:''}${it.isBonusItem?' · اشانتیون مستقل؛ بدون هزینه خرید مستقیم':' · قیمت پایه/واحد ('+currencyUnit()+')'}</small></div><input class="pricingInput moneyInput" inputmode="numeric" placeholder="قیمت پایه" value="${it.baseUnitPrice?esc(money(it.baseUnitPrice)):''}" data-price-tx="${esc(tx.id)}" data-price-index="${it.index}" ${it.isBonusItem||!(canEdit&&!saved)?'disabled':''} ${it.isBonusItem?'hidden':''} aria-label="قیمت پایه ${esc(it.name)}"><div class="pricingBonusZero" style="font-size:11px;color:var(--muted);padding:8px 4px" ${it.isBonusItem?'':'hidden'}>قیمت پایه اشانتیون: صفر</div>${it.isGiftOrigin?`<label class="pricingGiftLinkLabel">↳ اشانتیونِ کدام کالای اصلی است؟<select multiple class="pricingGiftLink" data-price-link-tx="${esc(tx.id)}" data-price-link-index="${it.index}" title="برای انتخاب چند کالا، Ctrl را نگه دار" ${canEdit&&!tx.documentApproved?'':'disabled'}>${items.filter(x=>!x.isBonusItem&&Number(x.index)!==Number(it.index)).map(x=>`<option value="${x.index}" ${(Array.isArray(it.linkedToIndexes)?it.linkedToIndexes.map(Number).includes(Number(x.index)):Number(it.linkedToIndex)===Number(x.index))?'selected':''}>${esc(x.name)} · ${esc(x.unit||'واحد')}</option>`).join('')}</select></label>`:''}<label class="pricingBonusToggle" style="display:flex;align-items:center;gap:6px;font-size:10px;color:var(--muted);margin-top:5px"><input type="checkbox" data-price-bonus-tx="${esc(tx.id)}" data-price-bonus-index="${it.index}" ${it.isBonusItem?'checked':''} ${canEdit&&!saved?'':'disabled'}>اشانتیون / قیمت پایه صفر</label><div class="pricingLineResult">تمام‌شده/واحد <b data-price-result="${esc(tx.id)}_${it.index}">${it.isBonusItem?money(Math.round(it.landedUnitCost))+' '+currencyUnit():(it.baseUnitPrice?money(Math.round(it.landedUnitCost))+' '+currencyUnit():'—')}</b><small data-price-total="${esc(tx.id)}_${it.index}">جمع قلم: ${it.isBonusItem?money(it.landedTotal)+' '+currencyUnit():(it.baseUnitPrice?money(it.landedTotal)+' '+currencyUnit():'—')}</small></div></div>`).join(''):'<div class="pricingEmpty">این خرید به درخواست کالاهای مشخص‌شده متصل نیست؛ برای قیمت‌گذاری اقلام، خرید باید به درخواست خرید متصل باشد.</div>';return `<article class="pricingCard" data-pricing-card="${esc(tx.id)}"><div class="pricingHead"><div style="min-width:0"><b>${esc(tx.desc||'خرید بدون شرح')}</b><small>${esc(tx.date||'')} · ${esc(tx.batchLabel||'')} · ${items.length?fa(items.length)+' قلم کالا':'بدون جزئیات کالا'}</small></div><div style="text-align:left"><div class="pricingTotal">${money(Number(tx.purchase||0)+Number(tx.freight||0))} ${currencyUnit()}</div><span class="pricingStatus ${saved?'':'pending'}">${tx.documentApproved?'سند نهایی شد':saved?'قیمت ثبت شده':'در انتظار قیمت‌گذاری'}</span></div></div><div class="pricingBody">${rowHtml}${batchEditorHtml}<div class="pricingTotals"><div><small>جمع اصل خرید</small><b>${money(tx.purchase||0)} ${currencyUnit()}</b></div><div><small>کرایه حمل</small><b>${money(tx.freight||0)} ${currencyUnit()}</b></div><div><small>جمع تمام‌شده</small><b>${money(Number(tx.purchase||0)+Number(tx.freight||0))} ${currencyUnit()}</b></div></div><div class="pricingActions">${!saved&&canEdit&&items.length?`<button class="pricingApprove" type="button" data-pricing-approve="${esc(tx.id)}">✓ تأیید قیمت‌ها</button>`:''}${saved&&!tx.documentApproved&&canEdit?`<button class="pricingEdit" type="button" data-pricing-edit="${esc(tx.id)}">ویرایش قیمت‌ها</button><button class="pricingFinalize" type="button" data-pricing-finalize="${esc(tx.id)}">✓ ثبت سند نهایی</button>`:''}${canReturn?`<button class="pricingReturn" type="button" data-pricing-return="${esc(tx.id)}" title="بازگشت این پارت به فهرست «در راه» انبار (کرایهٔ ثبت‌شده حفظ می‌شود)">↩ بازگشت به انبار</button>`:''}${tx.documentApproved?'<span class="pricingStatus" style="flex:1;justify-content:center">✓ سند نهایی شد</span>':''}</div></div></article>`}).join('');box.querySelectorAll('[data-batch-purchase]').forEach(inp=>{inp.addEventListener('input',()=>formatMoneyInput(inp));inp.addEventListener('change',()=>applyBatchShare(inp.dataset.batchPurchase,inp.value));});box.querySelectorAll('[data-batch-purchase-reset]').forEach(btn=>btn.addEventListener('click',()=>clearBatchShare(btn.dataset.batchPurchaseReset)));box.querySelectorAll('[data-price-tx]').forEach(inp=>inp.addEventListener('input',()=>{formatMoneyInput(inp);updatePricingCard(inp.dataset.priceTx)}));box.querySelectorAll('[data-price-bonus-tx]').forEach(inp=>inp.addEventListener('change',()=>{const line=inp.closest('.pricingLine');if(line){const priceInput=line.querySelector('[data-price-index]'),zero=line.querySelector('.pricingBonusZero');if(priceInput){priceInput.hidden=inp.checked;priceInput.disabled=inp.checked||priceInput.dataset.locked==='true';if(inp.checked)priceInput.value='';}if(zero)zero.hidden=!inp.checked;}updatePricingCard(inp.dataset.priceBonusTx)}));box.querySelectorAll('[data-price-link-tx]').forEach(sel=>sel.addEventListener('change',()=>{const ctx=pricingContext(sel.dataset.priceLinkTx),tx=ctx?.view;if(!ctx||!tx)return;tx.pricingItems=tx.pricingItems||[];let row=tx.pricingItems.find(x=>Number(x.index)===Number(sel.dataset.priceLinkIndex));if(!row){const it=pricingItemsFor(tx).find(x=>Number(x.index)===Number(sel.dataset.priceLinkIndex));row={index:Number(sel.dataset.priceLinkIndex),name:it?.name||'',qty:it?.qty||0,isBonusItem:true,baseUnitPrice:0};tx.pricingItems.push(row)}row.linkedToIndexes=[...sel.selectedOptions].map(o=>Number(o.value)).filter(Number.isFinite);row.linkedToIndex=row.linkedToIndexes[0]??null;row.isBonusItem=true;row.isGiftOrigin=true;row.bonusSource=row.bonusSource||'linked';if(ctx.batchId)ctx.record.pricingItems=tx.pricingItems;else ctx.parent.pricingItems=tx.pricingItems;try{persistPricingContext(ctx)}catch(err){alert('ذخیره ارتباط اشانتیون انجام نشد: '+(err?.message||err));return}updatePricingCard(sel.dataset.priceLinkTx);drawPricingGiftLinks(sel.dataset.priceLinkTx)}));drawPricingGiftLinksForVisible()}function drawPricingGiftLinksForVisible(){document.querySelectorAll('[data-pricing-card]').forEach(card=>drawPricingGiftLinks(card.dataset.pricingCard))}function drawPricingGiftLinks(id){const card=document.querySelector(`[data-pricing-card="${CSS.escape(String(id))}"]`);if(!card)return;card.querySelectorAll('.pricingGiftConnector,.pricingGiftTargetMark').forEach(n=>n.remove());card.querySelectorAll('[data-price-link-index]').forEach(sel=>{[...sel.selectedOptions].forEach(opt=>{const to=opt.value;if(!to)return;const gift=card.querySelector(`[data-price-row-index="${CSS.escape(String(sel.dataset.priceLinkIndex))}"]`),target=card.querySelector(`[data-price-row-index="${CSS.escape(String(to))}"]`);if(!gift||!target)return;const c=document.createElement('div');c.className='pricingGiftConnector';c.innerHTML='<span></span><small>اشانتیونِ '+(gift.querySelector('.pricingItemName')?.textContent?.trim()||'این قلم')+'</small><span></span>';gift.insertBefore(c,gift.firstChild);const mark=document.createElement('small');mark.className='pricingGiftTargetMark';mark.textContent='↳ اشانتیون مرتبط';const name=target.querySelector('.pricingItemName');if(name&&!name.querySelector('.pricingGiftTargetMark'))name.appendChild(mark)})})}function updatePricingCard(id){const ctx=pricingContext(id),tx=ctx?.view;const card=document.querySelector(`[data-pricing-card="${CSS.escape(String(id))}"]`);if(!ctx||!tx||!card)return;const items=pricingItemsFor(tx).map(it=>{const input=card.querySelector(`[data-price-index="${Number(it.index)}"]`),bonusToggle=card.querySelector(`[data-price-bonus-index="${Number(it.index)}"]`),defaultBonus=!!(it.bonusSource||it.purchaseBonus||it.warehouseBonus),isBonusItem=bonusToggle?!!bonusToggle.checked:defaultBonus;return {index:Number(it.index),name:it.name||'کالا',qty:Number(it.qty||0),unit:it.unit||'',paidQty:Number(it.paidQty??it.qty??0),isBonusItem,isGiftOrigin:!!(it.isBonusItem||it.bonusSource||it.purchaseBonus||it.warehouseBonus||it.defaultLinkedToIndex!=null),bonusSource:it.bonusSource||null,linkedToIndexes:(()=>{const sel=card.querySelector(`[data-price-link-index="${Number(it.index)}"]`);if(sel)return [...sel.selectedOptions].map(o=>Number(o.value)).filter(Number.isFinite);const saved=tx.pricingItems?.find(x=>Number(x.index)===Number(it.index));return Array.isArray(saved?.linkedToIndexes)?saved.linkedToIndexes:(saved?.linkedToIndex==null?(it.defaultLinkedToIndex==null?[]:[Number(it.defaultLinkedToIndex)]):[Number(saved.linkedToIndex)])})(),linkedToIndex:(()=>{const sel=card.querySelector(`[data-price-link-index="${Number(it.index)}"]`);if(sel)return [...sel.selectedOptions].map(o=>Number(o.value)).filter(Number.isFinite)[0]??null;const saved=tx.pricingItems?.find(x=>Number(x.index)===Number(it.index));return Object.prototype.hasOwnProperty.call(saved||{},'linkedToIndex')?saved.linkedToIndex:(it.defaultLinkedToIndex??null)})(),baseUnitPrice:isBonusItem?0:(input?toRial(input.value):0)}});const ready=items.length>0&&items.every(it=>it.qty>0&&(it.isBonusItem||it.baseUnitPrice>0));const calc=ready?pricingCalc(tx,items):[];items.forEach(it=>{const target=card.querySelector(`[data-price-result="${CSS.escape(String(id)+'_'+it.index)}"]`);if(target)target.textContent='—';const totalTarget=card.querySelector(`[data-price-total="${CSS.escape(String(id)+'_'+it.index)}"]`);if(totalTarget)totalTarget.textContent='—'});calc.forEach(it=>{const target=card.querySelector(`[data-price-result="${CSS.escape(String(id)+'_'+it.index)}"]`);if(target)target.textContent=money(Math.round(it.landedUnitCost))+' '+currencyUnit();const totalTarget=card.querySelector(`[data-price-total="${CSS.escape(String(id)+'_'+it.index)}"]`);if(totalTarget)totalTarget.textContent='جمع قلم: '+money(it.landedTotal)+' '+currencyUnit()})}
function approvePricing(id){if(!canSeePricing()||!can('pricingEdit'))return;const ctx=pricingContext(id),tx=ctx?.view;if(!ctx||!tx||tx.documentApproved||tx.pricingApproved)return;const items=pricingItemsFor(tx);if(!items.length){alert('این نوبت تحویل جزئیات کالای دریافت‌شده ندارد و قابل قیمت‌گذاری نیست.');return}const card=document.querySelector(`[data-pricing-card="${CSS.escape(String(id))}"]`);const values=items.map(it=>{const bonusToggle=card?.querySelector(`[data-price-bonus-index="${Number(it.index)}"]`),isBonusItem=bonusToggle?!!bonusToggle.checked:!!(it.bonusSource||it.purchaseBonus||it.warehouseBonus);return {index:Number(it.index),name:it.name||'کالا',qty:Number(it.qty||0),unit:it.unit||'',paidQty:Number(it.paidQty??it.qty??0),isBonusItem,isGiftOrigin:!!(it.isBonusItem||it.bonusSource||it.purchaseBonus||it.warehouseBonus||it.defaultLinkedToIndex!=null),linkedToIndexes:(()=>{const sel=card?.querySelector(`[data-price-link-index="${Number(it.index)}"]`);if(sel)return [...sel.selectedOptions].map(o=>Number(o.value)).filter(Number.isFinite);const saved=tx.pricingItems?.find(x=>Number(x.index)===Number(it.index));return Array.isArray(saved?.linkedToIndexes)?saved.linkedToIndexes:(saved?.linkedToIndex==null?(it.defaultLinkedToIndex==null?[]:[Number(it.defaultLinkedToIndex)]):[Number(saved.linkedToIndex)])})(),linkedToIndex:(()=>{const sel=card?.querySelector(`[data-price-link-index="${Number(it.index)}"]`);if(sel)return [...sel.selectedOptions].map(o=>Number(o.value)).filter(Number.isFinite)[0]??null;const saved=tx.pricingItems?.find(x=>Number(x.index)===Number(it.index));return Object.prototype.hasOwnProperty.call(saved||{},'linkedToIndex')?saved.linkedToIndex:(it.defaultLinkedToIndex??null)})(),bonusSource:it.bonusSource,baseUnitPrice:isBonusItem?0:toRial(card?.querySelector(`[data-price-index="${Number(it.index)}"]`)?.value)}});const bad=values.find(x=>x.qty<=0||(!x.isBonusItem&&x.baseUnitPrice<=0));if(bad){alert('برای تمام کالاهای خریداری‌شده قیمت پایهٔ واحد معتبر و بیشتر از صفر وارد کن. اشانتیون‌های ثبت‌شده نیازی به ورود دوباره ندارند.');return}const calculated=pricingCalc(tx,values).map(it=>({...it,baseUnitPrice:Math.round(it.baseUnitPrice),allocatedPurchase:Math.round(it.allocatedPurchase),allocatedFreight:Math.round(it.allocatedFreight),landedUnitCost:Math.round(it.landedUnitCost),landedTotal:Math.round(it.landedTotal)}));const record=ctx.batchId?(ctx.record||(ctx.record={})):ctx.parent;record.pricingItems=calculated;record.pricingApproved=true;record.pricingApprovedAt=new Date().toISOString();record.pricingApprovedBy=current?.name||'';if(ctx.batchId)ctx.parent.pricingBatches[ctx.batchId]=record;save(TXK,txs);renderPricing()}
async function reopenPricing(id){if(!canSeePricing()||!can('pricingEdit'))return;const ctx=pricingContext(id),tx=ctx?.view;if(!ctx||!tx||tx.documentApproved)return;if(!(await window.uiConfirm('قیمت‌گذاری این نوبت تحویل برای ویرایش دوباره باز شود؟')))return;const record=ctx.batchId?(ctx.record||(ctx.record={})):ctx.parent;record.pricingApproved=false;record.pricingApprovedAt=null;if(ctx.batchId)ctx.parent.pricingBatches[ctx.batchId]=record;save(TXK,txs);renderPricing()}
async function finalizePricingDocument(id){if(!canSeePricing()||!can('pricingFinalize'))return;const ctx=pricingContext(id),tx=ctx?.view;if(!ctx||!tx||tx.deposit||tx.documentApproved)return;if(!tx.pricingApproved){alert('ابتدا قیمت‌های پایه این نوبت تحویل را تأیید و ثبت کن.');return}if(!(await window.uiConfirm('قیمت‌گذاری این نوبت تحویل نهایی شود؟')))return;const record=ctx.batchId?(ctx.record||(ctx.record={})):ctx.parent;record.documentApproved=true;record.documentApprovedAt=new Date().toISOString();record.documentApprovedBy=current?.name||'';if(ctx.batchId){ctx.parent.pricingBatches[ctx.batchId]=record;const _pb=ctx.parent.pricingBatches||{};const _req=procurement.find(r=>String(r.id)===String(ctx.parent.supplyLink?.requestId));const _linked=(ctx.parent.supplyLink?.items)||[];const _allReceived=!!_req&&Array.isArray(_req.items)&&_linked.length>0&&_linked.every(li=>!!_req.items[Number(li.index)]?.warehouseReceived);const _keys=Object.keys(_pb);if(_allReceived&&_keys.length&&_keys.every(k=>_pb[k]&&_pb[k].documentApproved===true)){ctx.parent.documentApproved=true;ctx.parent.documentApprovedAt=record.documentApprovedAt;ctx.parent.documentApprovedBy=record.documentApprovedBy;}}save(TXK,txs);renderPricing()}
/* v224: بازگشت یک نوبت تحویل (پارت) از قیمت‌گذاری به فهرست «در راه» انبار. کرایهٔ ثبت‌شده حفظ می‌شود. */
function pricingBatchKey(it){return String(it&&(it.warehouseBatchId||('wb_'+dateKey(it.warehouseReceivedDate||'')+'_'+dateKey(it.warehouseReceivedTime||''))))}
function mergeSupplyLineForSplit(requestId,fromIndex,toIndex){let changed=false;(Array.isArray(txs)?txs:[]).forEach(tx=>{const link=tx&&tx.supplyLink;if(!link||String(link.requestId)!==String(requestId))return;const arr=Array.isArray(link.items)?link.items:[];const idx=arr.findIndex(li=>Number(li.index)===Number(toIndex));if(idx<0)return;const moved=arr[idx];const orig=arr.find(li=>Number(li.index)===Number(fromIndex));if(orig)orig.qty=Number(orig.qty||0)+Number(moved.qty||0);arr.splice(idx,1);changed=true});if(changed)save(TXK,txs)}
async function returnPricingBatchToWarehouse(id){if(!canSeePricing()||!can('pricingReturn'))return;const ctx=pricingContext(id);if(!ctx||!ctx.batchId||!ctx.parent)return;const parent=ctx.parent;if(parent.documentApproved){alert('سند این خرید نهایی شده و پارت آن قابل بازگشت نیست.');return}if(ctx.record&&ctx.record.pricingApproved){alert('ابتدا قیمت‌گذاری این پارت را بازگردان (ویرایش) و بعد پارت را به انبار برگردان.');return}const req=procurement.find(r=>String(r.id)===String(parent.supplyLink&&parent.supplyLink.requestId));if(!req||!Array.isArray(req.items)){alert('درخواست خرید مرتبط پیدا نشد.');return}const batchId=String(ctx.batchId);const targets=[];((parent.supplyLink&&parent.supplyLink.items)||[]).forEach(li=>{const i=Number(li.index);const it=req.items[i];if(it&&it.warehouseReceived&&pricingBatchKey(it)===batchId)targets.push({i,it})});if(!targets.length){alert('قلمی برای بازگشت در این پارت پیدا نشد.');return}if(!(await window.uiConfirm('این پارت به فهرست «در راه» انبار برگردد؟ کرایهٔ ثبت‌شده حفظ می‌شود و نیازی به ثبت دوبارهٔ آن نیست.')))return;const removeIndexes=new Set();targets.forEach(({i,it})=>{const sibIndex=req.items.findIndex((x,j)=>j!==i&&x&&Number(x.splitFromIndex)===Number(i)&&!x.warehouseReceived);if(sibIndex>=0){const sib=req.items[sibIndex];it.qty=Number(it.qty||0)+Number(sib.qty||0);if(it.boughtQty!=null)it.boughtQty=Number(it.boughtQty||0)+Number(sib.boughtQty!=null?sib.boughtQty:(Number(sib.qty)||0));mergeSupplyLineForSplit(req.id,i,sibIndex);removeIndexes.add(sibIndex)}it.warehouseReceived=false;it.warehouseReceivedDate='';it.warehouseReceivedTime='';it.warehouseBatchId='';it.warehouseReceivedQty=null});if(removeIndexes.size)req.items=req.items.filter((x,j)=>!removeIndexes.has(j));if(parent.pricingBatches)delete parent.pricingBatches[batchId];save(PROC_K,procurement);save(TXK,txs);try{renderPricing()}catch(_e){}try{if(typeof renderWarehouse==='function')renderWarehouse()}catch(_e2){}try{if(isAdmin()&&typeof renderProcurement==='function')renderProcurement()}catch(_e3){}}
$('pricingList')?.addEventListener('click',e=>{const a=e.target.closest('[data-pricing-approve]'),ed=e.target.closest('[data-pricing-edit]'),fin=e.target.closest('[data-pricing-finalize]'),ret=e.target.closest('[data-pricing-return]');if(a)approvePricing(a.dataset.pricingApprove);if(ed)reopenPricing(ed.dataset.pricingEdit);if(fin)finalizePricingDocument(fin.dataset.pricingFinalize);if(ret)returnPricingBatchToWarehouse(ret.dataset.pricingReturn)});
document.querySelectorAll('[data-pricing-mode]').forEach(b=>b.addEventListener('click',()=>{pricingMode=b.dataset.pricingMode;renderPricing()}));
$('togglePricingSearch')?.addEventListener('click',()=>{$('pricingFilters').classList.toggle('hidden');if(!$('pricingFilters').classList.contains('hidden'))$('priceSearchBox').focus()});['priceSearchBox','priceAmountFilter','priceDateFrom','priceDateTo'].forEach(id=>{const el=$(id);if(el){el.addEventListener('input',renderPricing);if(id==='priceDateFrom'||id==='priceDateTo')el.addEventListener('click',()=>openJalaliPicker(el));}});$('priceAmountFilter')?.addEventListener('input',()=>formatMoneyInput($('priceAmountFilter')));$('resetPricingFilters')?.addEventListener('click',()=>{['priceSearchBox','priceAmountFilter','priceDateFrom','priceDateTo'].forEach(id=>{if($(id))$(id).value=''});renderPricing()});

async function confirmTransactionDocument(id){if(!(isAdmin()||userHasNamedRole(current,'اپراتور قیمت گذاری')||userHasNamedRole(current,'اپراتور قیمت‌گذاری')))return;const x=txs.find(t=>String(t.id)===String(id));if(!x||x.deposit||txDocumentFinalized(x))return;if(!(await window.uiConfirm('ثبت سند این تراکنش نهایی شود؟ پس از تأیید، هیچ بخشی از تراکنش قابل ویرایش یا حذف نخواهد بود.')))return;x.documentApproved=true;x.documentApprovedAt=new Date().toISOString();x.documentApprovedBy=current?.name||'';save(TXK,txs);renderAll();}
function editTx(id){const x=txs.find(t=>t.id===id);if(!x)return;if(!canEditLedgerRow(x))return;if(txDocumentFinalized(x)){alert('این سند نهایی شده و دیگر قابل ویرایش نیست.');return;}if(false&&txDriverFullyLocked(x)){alert('این تراکنش کاملاً از واریزی کارت رانندگان تأمین شده و پرونده روز آن بسته شده است؛ امکان ویرایش یا حذف ندارد.');return}if(isWithdrawTx(x)){editingId=id;dateEditLock=true;driverEditLock=false;driverEditLockDriverAmount=0;driverEditLockFreightAmount=0;$('formTitle').textContent='ویرایش برداشت';$('cancelEdit').classList.remove('hidden');$('txDate').value=x.date||today();$('txDesc').value=x.desc||'';const _wp=withdrawPartsOf(x);withdrawDriverLock=txDriverLocked(x);withdrawDriverLockAmount=withdrawDriverLock?(Number(_wp.driver)||0):0;withdrawDriverLockUses=withdrawDriverLock?(Array.isArray(x.driverFundUses)?x.driverFundUses.filter(u=>u&&!u.basket).map(u=>({...u})):[]):[];$('txWithdraw').value=x.withdraw?money(x.withdraw):'';$('withdrawSource').value=x.withdrawSource||'cashbox';$('withdrawCash').value=_wp.cashbox?money(_wp.cashbox):'';$('withdrawDriver').value=_wp.driver?money(_wp.driver):'';$('withdrawBasket').value=_wp.basket?money(_wp.basket):'';if($('withdrawFundOptions'))delete $('withdrawFundOptions').dataset.rendered;renderWithdrawFundOptions(Array.isArray(x.driverFundUses)?x.driverFundUses:[]);syncWithdrawUI();setMode('withdraw');go('add');return}driverEditLock=txDriverLocked(x);driverEditLockDriverAmount=driverEditLock?(Number(x.purchaseDriver)||0):0;driverEditLockFreightAmount=driverEditLock?(Number(x.freightDriver)||0):0;if(driverEditLock&&driverEditLockDriverAmount<=0.000001){const _ut=(Array.isArray(x.driverFundUses)?x.driverFundUses:[]).reduce((a,u)=>a+Math.max(0,Number(u.amount)||0),0);driverEditLockDriverAmount=_ut}editingId=id;dateEditLock=!x.deposit;purchaseInvoicePhoto='';purchaseInvoiceChanged=false;setPurchaseInvoicePreview('');if(txHasInvoice(x)){const _pid=String(x.id);getInvoicePhoto(_pid).then(s=>{if(String(editingId)===_pid&&!purchaseInvoiceChanged){purchaseInvoicePhoto=s||'';setPurchaseInvoicePreview(purchaseInvoicePhoto)}})}$('formTitle').textContent='ویرایش تراکنش';$('cancelEdit').classList.remove('hidden');$('txDate').value=x.date;$('txDesc').value=x.desc;$('txDeposit').value=x.deposit?money(x.deposit):'';$('txPurchase').value=x.purchase?money(x.purchase):'';$('txFreight').value=x.freight?money(x.freight):'';$('depositType').value=x.depositType||'cashbox';$('purchaseSource').value=x.officialInvoice?'cashbox':(x.purchaseSource||'cashbox');$('freightSource').value=x.officialInvoice?'cashbox':(x.freightSource||'cashbox');$('purchaseCash').value=x.purchaseCash?money(x.purchaseCash):'';$('purchaseDriver').value=x.purchaseDriver?money(x.purchaseDriver):'';if($('purchasePart1Source'))$('purchasePart1Source').value=(Number(x.purchaseCash)||0)>0?'cashbox':'driver';if($('purchasePart2Source'))$('purchasePart2Source').value=(Number(x.purchaseDriver)||0)>0?'driver':'cashbox';$('freightCash').value=x.freightCash?money(x.freightCash):'';$('freightDriver').value=x.freightDriver?money(x.freightDriver):'';if($('txNoFreight'))$('txNoFreight').checked=!!x.noFreight;if($('txOfficialInvoice'))$('txOfficialInvoice').checked=!!x.officialInvoice;if($('purchaseBasketToggle')){$('purchaseBasketToggle').checked=!!(x.purchaseBasket&&Number(x.purchaseBasket.amount||0)>0);const _ba=$('purchaseBasketAmount');if(_ba){if(x.purchaseBasket&&Number(x.purchaseBasket.remaining||0)>0){_ba.value=money(Number(x.purchaseBasket.remaining)||0);_ba.dataset.userEdited='1'}else{_ba.value='';delete _ba.dataset.userEdited}}}setMixed('purchase');setMixed('freight');setMode(x.deposit?'deposit':'purchase');if(!x.deposit&&x.supplyLink){renderSupplyLinkOptions();$('supplyLinkRequest').value=String(x.supplyLink.requestId);renderSupplyLinkItems();const modeRadio=document.querySelector(`input[name="supplyLinkMode"][value="${x.supplyLink.mode==='whole'?'whole':'items'}"]`);if(modeRadio)modeRadio.checked=true;const itemBox=$('supplyLinkItemChecks');if(itemBox)itemBox.hidden=x.supplyLink.mode==='whole';(x.supplyLink.items||[]).forEach(it=>{const cb=document.querySelector(`[data-supply-link-item="${Number(it.index)}"]`);if(cb)cb.checked=true})}go('add');applyDriverEditLock();applyOfficialInvoiceUI()}
async function deleteTx(id){const old=txs.find(x=>x.id===id);if(!old)return;if(!canDeleteLedgerRow(old))return;if(txDriverLocked(old)){alert('این تراکنش از واریزی کارت رانندگان استفاده کرده و پرونده روز آن بسته شده است؛ امکان حذف ندارد.');return}if(txDocumentFinalized(old)){alert('این سند نهایی شده و دیگر قابل حذف یا ویرایش نیست.');return;}if(!(await window.uiConfirm('این تراکنش حذف شود؟')))return;if(releaseTxFundAllocations(id).length)save(FUND_K,driverFunds);txs=txs.filter(x=>x.id!==id);save(TXK,txs);addDeletion(TXK,id);renderAll()}
function clearAll(){if(!(isAdmin()||can('deleteAll')))return;const hasAny=txs.length||driverFunds.length||Object.keys(driverFundDayClosures||{}).length||(procurement||[]).length||(quotes||[]).length;if(!hasAny){alert('اطلاعاتی برای حذف وجود ندارد.');return}let modal=$('deleteRangeModal');if(!modal){modal=document.createElement('div');modal.id='deleteRangeModal';modal.className='fundEditOverlay';modal.innerHTML='<div class="fundEditCard" role="dialog" aria-modal="true"><div class="fundEditHead"><b>حذف اطلاعات ثبت‌شده</b><button type="button" class="fundEditClose" data-delete-cancel>×</button></div><p class="fundMeta">بازه حذف را انتخاب کن. حذف اطلاعات مالی قابل بازگشت نیست.</p><label>نوع حذف</label><select class="finput" id="deleteRangeMode"><option value="all">تمام اطلاعات از ابتدا تا امروز</option><option value="range">فقط تراکنش‌های بازه تاریخ</option></select><div id="deleteRangeFields" class="hidden"><label>از تاریخ شمسی</label><input class="finput" id="deleteRangeFrom" placeholder="1405/01/01"><label>تا تاریخ شمسی</label><input class="finput" id="deleteRangeTo" placeholder="1405/12/29"></div><div class="fundEditActions"><button type="button" class="fundEditCancel" data-delete-cancel>انصراف</button><button type="button" class="fundEditSave" id="confirmDeleteRange">حذف</button></div></div>';document.body.appendChild(modal);modal.querySelectorAll('[data-delete-cancel]').forEach(b=>b.onclick=()=>modal.remove());modal.querySelector('#deleteRangeMode').onchange=e=>modal.querySelector('#deleteRangeFields').classList.toggle('hidden',e.target.value!=='range');modal.querySelector('#confirmDeleteRange').onclick=async()=>{const mode=modal.querySelector('#deleteRangeMode').value,from=dateKey(modal.querySelector('#deleteRangeFrom').value),to=dateKey(modal.querySelector('#deleteRangeTo').value);if(mode==='range'&&(!from||!to||from>to)){alert('بازه تاریخ معتبر وارد کن.');return}if(!(await window.uiConfirm(mode==='all'?'تمام تراکنش‌ها، واریزی‌ها، درخواست‌های خرید، اطلاعات انبار و سوابق روزانه حذف شوند؟':'تراکنش‌های بازه انتخاب‌شده حذف شوند؟ واریزی‌های مرتبط با مصرف این تراکنش‌ها نیز به‌روزرسانی می‌شوند.')))return;if(mode==='all'){try{(Array.isArray(txs)?txs:[]).forEach(t=>t&&t.id!=null&&addDeletion(TXK,t.id))}catch(_){}txs=[];driverFunds=[];driverFundDayClosures={};procurement=[];quotes=[];try{const __clearMarker={at:Date.now(),by:(current&&current.id)||''};localStorage.setItem(CLEAR_K,JSON.stringify(__clearMarker));save(CLEAR_K,__clearMarker)}catch(_){}}else{const removed=new Set(txs.filter(t=>dateKey(t.date)>=from&&dateKey(t.date)<=to).map(t=>String(t.id)));try{removed.forEach(rid=>addDeletion(TXK,rid))}catch(_){}txs=txs.filter(t=>!removed.has(String(t.id)));driverFunds=driverFunds.filter(f=>dateKey(f.date)<from||dateKey(f.date)>to);driverFunds.forEach(f=>f.allocations=(f.allocations||[]).filter(a=>!removed.has(String(a.txId))));}save(TXK,txs,{force:true});save(FUND_K,driverFunds,{force:true});save(FUND_DAY_CLOSE_K,driverFundDayClosures,{force:true});save(PROC_K,procurement,{force:true});save(QUOTE_K,quotes,{force:true});renderAll();if(typeof renderWarehouse==='function')renderWarehouse();modal.remove();alert('حذف اطلاعات انجام شد.')}}}
async function addViewer(){
if(!isAdmin())return;
const name=$('newName').value.trim(),username=$('newUsername').value.trim(),password=$('newPassword').value,roleIds=[...document.querySelectorAll('input[name="newRoleChoice"]:checked')].map(x=>x.value);
if(!name||!username||!password){alert('نام شخص، نام کاربری و رمز عبور را کامل وارد کنید.');return}
if(!/^[a-zA-Z0-9._-]{2,40}$/.test(username)){alert('نام کاربری باید ۲ تا ۴۰ نویسه و فقط شامل حروف انگلیسی، عدد، نقطه، خط تیره یا زیرخط باشد.');return}
if(!isStrongPassword(password)){alert('رمز عبور باید حداقل ۱۰ نویسه و شامل حرف بزرگ، حرف کوچک و عدد باشد.');return}
if(users.some(u=>String(u.username).toLowerCase()===username.toLowerCase())){alert('این نام کاربری قبلاً استفاده شده است.');return}
if(!roleIds.length){alert('حداقل یک سمت برای کاربر انتخاب کنید.');return}
if(!supabase||!cloudUser){alert('اتصال آنلاین فعال نیست. خارج شو و دوباره با حساب مدیر وارد شو.');return}
const addBtn=$('addViewer');if(addBtn){addBtn.disabled=true;addBtn.dataset.oldText=addBtn.textContent;addBtn.textContent='در حال ساخت حساب…'}
try{
 const {data:created,error}=await supabase.functions.invoke('manage-saman-user',{body:{action:'create',username,password,name}});
 if(error)throw error;
 if(!created?.ok)throw new Error(created?.error||'ساخت حساب آنلاین ناموفق بود.');
 const id='u_'+Date.now();
 users.push({id,name,username,role:'viewer',roleId:roleIds[0],roleIds,authUserId:created.userId||null});
 save(UK,users);
 $('newName').value='';$('newUsername').value='';$('newPassword').value='';
 $('userAddBox').classList.add('hidden');openUsers.add(String(id));renderUsers();
 alert('کاربر و حساب ورود آنلاین با موفقیت ساخته شد.');
}catch(e){console.error('Create online user failed',e);alert('ساخت حساب انجام نشد: '+(e.message||'خطای اتصال به سرور')+'\nاگر سرویس مدیریت کاربران هنوز منتشر نشده، ابتدا مراحل راه‌اندازی فایل همراه را انجام بده.')}
finally{if(addBtn){addBtn.disabled=false;addBtn.textContent=addBtn.dataset.oldText||'افزودن کاربر';delete addBtn.dataset.oldText}}
}
async function removeViewer(id){
if(!isAdmin())return;
const u=users.find(x=>String(x.id)===String(id));
if(!u||u.role==='admin')return;
if(!(await window.uiConfirm('کاربر «'+u.name+'» حذف شود؟ حساب ورود آنلاین او هم حذف می‌شود.')))return;
try{
 if(supabase&&cloudUser){const {data,error}=await supabase.functions.invoke('manage-saman-user',{body:{action:'delete',username:u.username}});if(error)throw error;if(data&&!data.ok)throw new Error(data.error||'حذف حساب آنلاین ناموفق بود.')}
 users=users.filter(x=>String(x.id)!==String(id));save(UK,users);openUsers.delete(String(id));renderUsers();
}catch(e){console.error('Delete online user failed',e);alert('کاربر حذف نشد: '+(e.message||'خطای اتصال به سرور'))}
}
function renderUsers(){
if(!isAdmin())return;
const viewers=users.filter(u=>u.role!=='admin');
$('users').innerHTML=users.map(u=>{
 const rn=roleLabel(u),open=openUsers.has(String(u.id));
 return `<div class="accordionRow">
 <button class="accordionHead" type="button" data-user-toggle="${esc(u.id)}">
  <div class="avatar">${esc((u.name||'؟')[0])}</div>
  <div class="uinfo"><b>${esc(u.name)}</b><small>${esc(u.username)} · ${esc(rn)}</small></div>
  <span class="accordionChevron ${open?'open':''}"><svg viewBox="0 0 24 24"><path d="m6 9 6 6 6-6"/></svg></span>
 </button>
 ${open?`<div class="accordionBody">${u.role==='admin'?`<span class="managerBadge">✓ مدیر اصلی · دسترسی کامل</span>`:`<label class="flabel">سمت‌های کاربر</label><div class="roleChoices">${roles.filter(r=>r.id!=='manager').map(r=>`<label class="roleChoice"><input type="checkbox" data-user-role="${esc(u.id)}" data-role-id="${esc(r.id)}" ${userRoleIds(u).includes(r.id)?'checked':''}/> ${esc(r.name)}</label>`).join('')}</div><div class="accordionActions userRowActions"><button class="iconBtn edit" type="button" data-edit-user="${esc(u.id)}" title="ویرایش کاربر" aria-label="ویرایش کاربر"><svg viewBox="0 0 24 24" fill="none" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L8 18l-4 1 1-4Z"/></svg></button><button class="iconBtn key" type="button" data-reset-password="${esc(u.id)}" title="تنظیم رمز جدید" aria-label="تنظیم رمز جدید"><svg viewBox="0 0 24 24" fill="none" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="8" cy="15" r="4"/><path d="m10.9 12.1 7.1-7.1"/><path d="m15.5 7.5 2 2"/><path d="m13.5 9.5 2 2"/></svg></button><button class="iconBtn delete" type="button" data-remove="${esc(u.id)}" title="حذف کاربر" aria-label="حذف کاربر"><svg viewBox="0 0 24 24" fill="none" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 6h18M8 6V4h8v2M19 6l-1 14H6L5 6M10 10v6M14 10v6"/></svg></button></div>`}</div>`:''}
 </div>`
}).join('')||'<div class="empty">کاربری وجود ندارد.</div>';
const sel=$('publishUser');if(sel)sel.innerHTML=viewers.map(u=>`<option value="${esc(u.id)}">${esc(u.name)} — ${esc(u.username)}</option>`).join('');
if($('publishBtn'))$('publishBtn').disabled=!viewers.length;if($('publishAllBtn'))$('publishAllBtn').disabled=!viewers.length;
$('newRoleChoices').innerHTML=roles.filter(r=>r.id!=='manager').map(r=>`<label class="roleChoice"><input type="checkbox" name="newRoleChoice" value="${esc(r.id)}" ${r.id==='viewer'?'checked':''}/> ${esc(r.name)}</label>`).join('');
}
function permIcon(name){const I={home:'<path d="M4 10.5 12 4l8 6.5V20a1 1 0 0 1-1 1h-4v-6H9v6H5a1 1 0 0 1-1-1Z"/>',plus:'<path d="M12 5v14M5 12h14"/>',list:'<path d="M8 6h12M8 12h12M8 18h12M4 6h.01M4 12h.01M4 18h.01"/>',tag:'<path d="m4 12 8-8h7l1 1v7l-8 8-8-8Z"/><circle cx="15.5" cy="8.5" r="1.4"/>',cart:'<circle cx="9" cy="20" r="1.4"/><circle cx="18" cy="20" r="1.4"/><path d="M3 4h2l2.6 11h11l2-8H6"/>',box:'<path d="M3 8l9-4 9 4-9 4-9-4Z"/><path d="M3 8v8l9 4 9-4V8"/><path d="M12 12v8"/>',wallet:'<path d="M3 7a2 2 0 0 1 2-2h12a2 2 0 0 1 2 2v1H5a2 2 0 0 0-2 2v6a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-3h-5a1.5 1.5 0 0 1 0-3h5"/>',gear:'<circle cx="12" cy="12" r="3"/><path d="M12 3v2M12 19v2M3 12h2M19 12h2M5.6 5.6l1.4 1.4M17 17l1.4 1.4M18.4 5.6 17 7M7 17l-1.4 1.4"/>',tool:'<path d="M14 6a5 5 0 0 0-6.5 6.5L3 17l4 4 4.5-4.5A5 5 0 0 0 18 10l-3 3-4-4 3-3Z"/>'};return '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round">'+(I[name]||I.gear)+'</svg>'}
function permTotalCount(){return PERM_GROUPS.reduce((a,g)=>a+g.items.length,0)}
function permGroupCount(p,g){return g.items.filter(([k])=>p[k]).length}
function permOnCount(p){return PERM_GROUPS.reduce((a,g)=>a+permGroupCount(p,g),0)}
function rolePermsFor(r){if(r.id==='manager')return Object.fromEntries(Object.keys(defaultPermissions).map(k=>[k,true]));return {...defaultPermissions,...normalizePerms(r.permissions)}}
function refreshPermRow(row,roleId){const r=roles.find(x=>String(x.id)===String(roleId));if(!r)return;const p=rolePermsFor(r);PERM_GROUPS.forEach(g=>{const el=row.querySelector('[data-pg-count="'+g.id+'"]');if(el)el.textContent=fa(permGroupCount(p,g))+'/'+fa(g.items.length);g.items.forEach(([k])=>{const cb=row.querySelector('input[data-perm="'+k+'"]');if(cb){cb.checked=!!p[k];const lab=cb.closest('.pgItem');if(lab){lab.classList.toggle('on',!!p[k]);lab.classList.toggle('off',!p[k])}}})});const badge=row.querySelector('[data-perm-badge]');if(badge){const on=permOnCount(p),TOTAL=permTotalCount();badge.textContent=fa(on)+' از '+fa(TOTAL);badge.classList.toggle('full',on===TOTAL)}}
function renderRoles(){
if(!isAdmin())return;
const TOTAL=permTotalCount();
$('roles').innerHTML=roles.map(r=>{
 const p=rolePermsFor(r),open=openRoles.has(String(r.id)),locked=r.id==='manager';
 const groupsHtml=PERM_GROUPS.map(g=>{
  const c=permGroupCount(p,g);
  const itemsHtml=g.items.map(([k,label,hint])=>`<label class="pgItem ${p[k]?'on':'off'}"><input type="checkbox" data-role="${esc(r.id)}" data-perm="${k}" ${p[k]?'checked':''} ${locked?'disabled':''}/><span class="pgText"><b>${esc(label)}</b><small>${esc(hint)}</small></span></label>`).join('');
  return `<details class="pgGroup"><summary class="pgHead"><span class="pgIcon">${permIcon(g.icon)}</span><span class="pgTitle">${esc(g.title)}</span><span class="pgCount" data-pg-count="${g.id}">${fa(c)}/${fa(g.items.length)}</span>${locked?'':`<span class="pgAll"><button type="button" data-perm-all="1" data-role="${esc(r.id)}" data-group="${g.id}">همه</button><button type="button" data-perm-all="0" data-role="${esc(r.id)}" data-group="${g.id}">هیچ</button></span>`}<svg class="pgChev" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="m6 9 6 6 6-6"/></svg></summary><div class="pgItems">${itemsHtml}</div></details>`;
 }).join('');
 const on=permOnCount(p);
 return `<div class="roleRow" data-role-row="${esc(r.id)}">
 <div class="roleHeadWrap">
 <button class="roleHead" type="button" data-role-toggle="${esc(r.id)}">
  <div class="roleHeadMain"><div class="roleName">${esc(r.name)}</div><small>${esc(r.desc||'')}</small></div>
  ${locked?'<span class="lockBadge">مدیر اصلی · دسترسی کامل</span>':`<span class="permBadge ${on===TOTAL?'full':''}" data-perm-badge>${fa(on)} از ${fa(TOTAL)}</span>`}
  <span class="accordionChevron ${open?'open':''}"><svg viewBox="0 0 24 24"><path d="m6 9 6 6 6-6"/></svg></span>
 </button>
 ${locked?'':`<div class="roleHeadActions"><button class="iconBtn edit" type="button" data-role-rename="${esc(r.id)}" title="ویرایش نام سمت" aria-label="ویرایش نام سمت"><svg viewBox="0 0 24 24" fill="none" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L8 18l-4 1 1-4Z"/></svg></button><button class="iconBtn delete" type="button" data-role-delete="${esc(r.id)}" title="حذف سمت" aria-label="حذف سمت"><svg viewBox="0 0 24 24" fill="none" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 6h18M8 6V4h8v2M19 6l-1 14H6L5 6M10 10v6M14 10v6"/></svg></button></div>`}
 </div>
 ${open?`<div class="roleBody">
  <div class="pgToolbar"><div class="pgSearch"><svg viewBox="0 0 24 24"><circle cx="11" cy="11" r="7"/><path d="m20 20-3.2-3.2"/></svg><input type="text" data-perm-search placeholder="جست‌وجوی دسترسی… (مثلاً: حذف، انبار، قیمت)"></div></div>
  <div class="pgNote" data-perm-note></div>
  ${groupsHtml}
 </div>`:''}
 </div>`;
}).join('');
}
function addRole(){if(!isAdmin())return;const name=$('newRoleName').value.trim(),desc=$('newRoleDesc').value.trim();if(!name){alert('نام سمت را وارد کنید.');return}if(roles.some(r=>r.name===name)){alert('این سمت قبلاً ساخته شده است.');return}const rid='role_'+Date.now();roles.push({id:rid,name,desc,permissions:{...defaultPermissions}});save(RK,roles);openRoles.add(rid);$('newRoleName').value='';$('newRoleDesc').value='';$('roleAddBox').classList.add('hidden');renderRoles();renderUsers();alert('سمت جدید ساخته شد. حالا می‌توانی دسترسی‌های آن را تنظیم کنی.')}
async function renameRole(id){
 if(!isAdmin()||String(id)==='manager')return;
 const r=roles.find(x=>String(x.id)===String(id));if(!r)return;
 const name=await window.uiPrompt('نام جدید سمت «'+r.name+'»:',r.name);
 if(name===null)return;
 const trimmed=name.trim();
 if(!trimmed){alert('نام سمت نمی‌تواند خالی باشد.');return}
 if(roles.some(x=>String(x.id)!==String(id)&&x.name===trimmed)){alert('این نام سمت قبلاً استفاده شده است.');return}
 const desc=await window.uiPrompt('توضیح سمت «'+trimmed+'»:',r.desc||'');
 if(desc===null)return;
 r.name=trimmed;r.desc=desc.trim();
 save(RK,roles);renderRoles();renderUsers();
 alert('سمت ویرایش شد.');
}
async function deleteRole(id){
 if(!isAdmin()||String(id)==='manager')return;
 const r=roles.find(x=>String(x.id)===String(id));if(!r)return;
 const affected=users.filter(u=>u.role!=='admin'&&userRoleIds(u).includes(String(id)));
 if(!(await window.uiConfirm('سمت «'+r.name+'» حذف شود؟'+(affected.length?' این سمت از '+fa(affected.length)+' کاربر برداشته می‌شود.':''))))return;
 const fallback=roles.find(x=>String(x.id)!=='manager'&&String(x.id)!==String(id)&&String(x.id)==='viewer')||roles.find(x=>String(x.id)!=='manager'&&String(x.id)!==String(id));
 for(const u of affected){
  let ids=userRoleIds(u).filter(x=>String(x)!==String(id));
  if(!ids.length){
   if(!fallback){alert('این سمت تنها سمت برخی کاربران است و سمت جایگزینی وجود ندارد؛ ابتدا سمت دیگری بساز.');return}
   ids=[String(fallback.id)];
  }
  u.roleIds=ids;u.roleId=ids[0];
 }
 roles=roles.filter(x=>String(x.id)!==String(id));
 openRoles.delete(String(id));
 save(RK,roles);save(UK,users);
 if(current&&affected.some(u=>String(u.id)===String(current.id))){current=users.find(u=>String(u.id)===String(current.id))||current;try{applyPermissions()}catch(_e){}}
 renderRoles();renderUsers();renderAll();
 alert('سمت حذف شد.');
}
function editViewer(id){
 if(!isAdmin())return;
 const u=users.find(x=>String(x.id)===String(id));if(!u||u.role==='admin')return;
 const old=document.getElementById('editUserModal');if(old)old.remove();
 const overlay=document.createElement('div');overlay.id='editUserModal';overlay.className='fundActOverlay';
 overlay.innerHTML=`<form class="fundActCard" role="dialog" aria-modal="true" aria-labelledby="editUserTitle"><div class="fundActHead"><b id="editUserTitle">ویرایش کاربر</b><button type="button" class="fundActClose" aria-label="بستن">×</button></div><div class="fundActMeta"><span>${esc(u.name)}</span><small>${esc(u.username)}</small></div><label for="editUserName">نام شخص</label><input id="editUserName" class="finput" type="text" value="${esc(u.name)}" autocomplete="off"><label for="editUserPass">رمز عبور جدید (اختیاری)</label><input id="editUserPass" class="finput" type="password" autocomplete="new-password" placeholder="در صورت نیاز، رمز جدید"><div class="fundActNote">اگر رمز را خالی بگذاری، رمز فعلی تغییر نمی‌کند. نام شخص فقط روی این برنامه ذخیره می‌شود.</div><div class="fundActError" role="alert"></div><div class="fundActActions"><button type="button" class="fundActCancel">انصراف</button><button type="submit" class="primary">ذخیره تغییرات</button></div></form>`;
 document.body.appendChild(overlay);document.body.style.overflow='hidden';
 const close=()=>{overlay.remove();document.body.style.overflow=''};
 overlay.querySelector('.fundActClose').onclick=close;
 overlay.querySelector('.fundActCancel').onclick=close;
 overlay.addEventListener('click',e=>{if(e.target===overlay)close()});
 const nameInput=overlay.querySelector('#editUserName'),passInput=overlay.querySelector('#editUserPass'),err=overlay.querySelector('.fundActError');
 overlay.querySelector('form').addEventListener('submit',async e=>{
  e.preventDefault();
  const newName=nameInput.value.trim();
  const newPass=passInput.value;
  const nameChanged=!!newName&&newName!==u.name;
  const passChanged=!!newPass;
  if(!nameChanged&&!passChanged){err.textContent='هنوز تغییری وارد نشده است.';return}
  if(passChanged&&!isStrongPassword(newPass)){err.textContent='رمز باید حداقل ۱۰ نویسه و شامل حرف بزرگ، حرف کوچک و عدد باشد.';return}
  const saveBtn=overlay.querySelector('button[type="submit"]');saveBtn.disabled=true;const oldText=saveBtn.textContent;saveBtn.textContent='در حال ذخیره…';
  try{
   if(passChanged){
    if(!supabase||!cloudUser)throw new Error('برای تغییر رمز، ابتدا با حساب مدیر آنلاین وارد شو.');
    const {data,error}=await supabase.functions.invoke('manage-saman-user',{body:{action:'reset',username:u.username,password:newPass}});
    if(error)throw error;if(!data?.ok)throw new Error(data?.error||'تغییر رمز آنلاین ناموفق بود.');
   }
   if(nameChanged)u.name=newName;
   save(UK,users);
   if(passChanged)await pushCloudState();
   renderUsers();close();
   alert(passChanged&&nameChanged?'نام و رمز کاربر تغییر کرد.':(passChanged?'رمز ورود آنلاین کاربر تغییر کرد.':'نام کاربر تغییر کرد.'));
  }catch(ex){console.error('Edit user failed',ex);err.textContent=ex.message||'خطا در ذخیره تغییرات'}
  finally{saveBtn.disabled=false;saveBtn.textContent=oldText}
 });
 setTimeout(()=>nameInput.focus(),30);
}
function updateRolePermission(roleId,perm,checked,silent){if(!isAdmin()||roleId==='manager')return;const r=roles.find(x=>x.id===roleId);if(!r)return;r.permissions=r.permissions||{};r.permissions[perm]=checked;if(silent)return;save(RK,roles);renderUsers();renderRoleDashboard();}
function makePackage(u){const t=nowParts();return {type:'bazargani-update',version:1,appName:'اپلیکیشن بازرگانی سامان',target:{id:u.id,name:u.name,username:u.username},account:{name:u.name,username:u.username,role:'viewer'},generatedAt:t.iso,generatedDate:t.date,generatedTime:t.time,transactions:txs,procurement,quotes,driverFunds,driverFundDayClosures}}
function safeName(s){return String(s).replace(/[^a-zA-Z0-9_-]/g,'-').slice(0,30)}
function downloadPackage(u){const pkg=makePackage(u);const blob=new Blob([JSON.stringify(pkg)],{type:'application/json'});const a=document.createElement('a');const stamp=pkg.generatedDate.replace(/\//g,'-')+'-'+pkg.generatedTime.replace(':','');a.href=URL.createObjectURL(blob);a.download='bazargani-'+stamp+'.bazargani';a.click();setTimeout(()=>URL.revokeObjectURL(a.href),1000);const last={date:pkg.generatedDate,time:pkg.generatedTime,iso:pkg.generatedAt,username:u.username,name:u.name};save('bazargani_last_publish_v1',last);u.lastPublished=last;save(UK,users);showUpdateInfo();alert('فایل بروزرسانی برای '+u.name+' ساخته شد. فایل را برای همان شخص ارسال کن.')}
function publishSelected(){if(!(isAdmin()||can('publish')))return;const id=$('publishUser').value,u=users.find(x=>x.id===id);if(u)downloadPackage(u)}
function publishAll(){if(!(isAdmin()||can('publish')))return;const vs=users.filter(u=>u.role==='viewer');if(!vs.length)return;vs.forEach((u,i)=>setTimeout(()=>downloadPackage(u),i*500));alert('برای هر تماشاگر یک فایل جداگانه ساخته می‌شود.')}
function importPackage(file){const r=new FileReader();r.onload=()=>{try{const p=JSON.parse(r.result);if(p.type!=='bazargani-update'||p.version!==1)throw Error('این فایل مربوط به اپلیکیشن بازرگانی سامان نیست.');const target=p.target?.username;if(current&&current.role==='viewer'&&target!==current.username)throw Error('این فایل برای حساب شما ساخته نشده است.');if(!current){const a=p.account;if(!a||a.role!=='viewer')throw Error('برای این فایل حساب تماشاگر معتبر وجود ندارد.');let local=users.find(u=>u.username===a.username);if(local){if(local.role!=='viewer')throw Error('این نام کاربری متعلق به مدیر است.');}else{users.push({id:a.id||'u_'+Date.now(),name:a.name,username:a.username,role:'viewer'});save(UK,users)}current=users.find(u=>u.username===a.username);}txs=Array.isArray(p.transactions)?p.transactions:[];procurement=Array.isArray(p.procurement)?p.procurement:procurement;quotes=Array.isArray(p.quotes)?p.quotes:quotes;driverFunds=Array.isArray(p.driverFunds)?p.driverFunds:driverFunds;driverFundDayClosures=p.driverFundDayClosures&&typeof p.driverFundDayClosures==='object'?p.driverFundDayClosures:driverFundDayClosures;save(FUND_K,driverFunds);save(FUND_DAY_CLOSE_K,driverFundDayClosures);save(TXK,txs);save(PROC_K,procurement);save(QUOTE_K,quotes);const meta={date:p.generatedDate,time:p.generatedTime,iso:p.generatedAt,username:target,name:p.target?.name||''};save(UPK,meta);if(!current||current.role==='viewer'){showApp()}else{renderAll()}alert('بروزرسانی با موفقیت بارگذاری شد.\nتاریخ: '+p.generatedDate+'\nساعت: '+p.generatedTime)}catch(e){alert(e.message||'فایل نامعتبر است.')}};r.readAsText(file,'utf-8')}
function showUpdateInfo(){const el=$('updateInfo');if(!el)return;const u=load(UPK,null);if(current?.role==='admin'){const last=load('bazargani_last_publish_v1',null);el.textContent=last?('آخرین گزارش ساخته‌شده: '+last.date+' — ساعت '+last.time):'هنوز گزارشی برای تماشاگران ساخته نشده است.'}else{el.textContent=u?('بروزرسانی: '+u.date+' — ساعت '+u.time):'هنوز فایل بروزرسانی دریافت نشده است.'}}
function exportCSV(){if(!can('export'))return;const rows=[['تاریخ','شرح','نوع واریزی','واریزی (ریال)','اصل خرید (ریال)','منبع خرید','سهم تنخواه خرید','سهم کارت رانندگان خرید','کرایه (ریال)','منبع کرایه','سهم تنخواه کرایه','سهم کارت رانندگان کرایه','جمع سند (ریال)','مانده (ریال)']];txs.forEach((x,i)=>rows.push([x.date,x.desc,x.deposit?sourceText(x.depositType):'',x.deposit,x.purchase,x.purchase?sourceText(x.purchaseSource):'',x.purchaseCash||0,x.purchaseDriver||0,x.freight,x.freight?sourceText(x.freightSource):'',x.freightCash||0,x.freightDriver||0,x.purchase+x.freight,balanceAt(i)]));const csv='\uFEFF'+rows.map(r=>r.map(v=>`"${String(v).replace(/"/g,'""')}"`).join(',')).join('\n');const a=document.createElement('a');a.href=URL.createObjectURL(new Blob([csv],{type:'text/csv;charset=utf-8'}));a.download='bazargani-report.csv';a.click();}
function importCSV(file){if(!can('import'))return;const r=new FileReader();r.onload=()=>{try{const lines=r.result.replace(/^\uFEFF/,'').split(/\r?\n/).filter(Boolean).slice(1);let added=0;for(const line of lines){const c=line.split(',').map(x=>x.replace(/^"|"$/g,''));if(c.length>=5){const old=c.length<9;txs.push({id:Date.now()+Math.random(),date:c[0],desc:c[1],deposit:old?num(c[2]):num(c[3]),depositType:old?'cashbox':(c[2]==='کارت رانندگان'?'driver':'cashbox'),purchase:old?num(c[3]):num(c[4]),freight:old?num(c[4]):num(c[8]),purchaseSource:old?'cashbox':(c[5]==='کارت رانندگان'?'driver':c[5]==='ترکیبی'?'mixed':'cashbox'),purchaseCash:old?0:num(c[6]),purchaseDriver:old?0:num(c[7]),freightSource:old?'cashbox':(c[9]==='کارت رانندگان'?'driver':c[9]==='ترکیبی'?'mixed':'cashbox'),freightCash:old?0:num(c[10]),freightDriver:old?0:num(c[11])});added++}}save(TXK,txs);renderAll();alert(added+' تراکنش وارد شد.')}catch(e){alert('فایل قابل خواندن نیست.')}};r.readAsText(file,'utf-8')}
function jalaliToGregorian(jy,jm,jd){
 jy-=979;let days=365*jy+Math.floor(jy/33)*8+Math.floor(((jy%33)+3)/4)+78+jd+(jm<7?(jm-1)*31:((jm-7)*30)+186);
 let gy=1600+400*Math.floor(days/146097);days%=146097;if(days>36524){gy+=100*Math.floor(--days/36524);days%=36524;if(days>=365)days++;}
 gy+=4*Math.floor(days/1461);days%=1461;if(days>365){gy+=Math.floor((days-1)/365);days=(days-1)%365;}
 let gd=days+1;const leap=(gy%4===0&&gy%100!==0)||gy%400===0;const md=[31,leap?29:28,31,30,31,30,31,31,30,31,30,31];let gm=1;while(gd>md[gm-1]){gd-=md[gm-1];gm++;}return [gy,gm,gd];
}
function gregorianToJalali(gy,gm,gd){const gdm=[0,31,((gy%4===0&&gy%100!==0)||gy%400===0)?29:28,31,30,31,30,31,31,30,31,30,31];let gy2=gy-1600,gm2=gm-1,gd2=gd-1;let days=365*gy2+Math.floor((gy2+3)/4)-Math.floor((gy2+99)/100)+Math.floor((gy2+399)/400);for(let i=0;i<gm2;i++)days+=gdm[i+1];days+=gd2;let jdays=days-79;const jnp=Math.floor(jdays/12053);jdays%=12053;let jy=979+33*jnp+4*Math.floor(jdays/1461);jdays%=1461;if(jdays>=366){jy+=Math.floor((jdays-1)/365);jdays=(jdays-1)%365;}let jm,jd;if(jdays<186){jm=1+Math.floor(jdays/31);jd=1+(jdays%31);}else{jm=7+Math.floor((jdays-186)/30);jd=1+((jdays-186)%30);}return [jy,jm,jd];}
function addJalaliDays(str,days){const p=String(str||'').split('/').map(Number);if(p.length!==3||p.some(n=>!Number.isFinite(n)))return '';const g=jalaliToGregorian(p[0],p[1],p[2]);const d=new Date(Date.UTC(g[0],g[1]-1,g[2]+days));const j=gregorianToJalali(d.getUTCFullYear(),d.getUTCMonth()+1,d.getUTCDate());return `${j[0]}/${String(j[1]).padStart(2,'0')}/${String(j[2]).padStart(2,'0')}`;}
const jalaliMonths=['فروردین','اردیبهشت','خرداد','تیر','مرداد','شهریور','مهر','آبان','آذر','دی','بهمن','اسفند'];
const jalaliWeeks=['ش','ی','د','س','چ','پ','ج'];
function jalaliMonthDays(y,m){if(m<=6)return 31;if(m<=11)return 30;const a=jalaliToGregorian(y,12,1),b=jalaliToGregorian(y+1,1,1);return Math.round((Date.UTC(b[0],b[1]-1,b[2])-Date.UTC(a[0],a[1]-1,a[2]))/86400000)}
function openJalaliPicker(input){const old=document.querySelector('.jalaliPopup');if(old){old.remove();if(old._target===input)return}const parts=(input.value||today()).split('/').map(Number);calView={y:parts[0],m:parts[1],d:parts[2]};if(input.id==='purchaseDeliveryDate'&&(`${calView.y}/${String(calView.m).padStart(2,'0')}/${String(calView.d).padStart(2,'0')}`<today())){const t=today().split('/').map(Number);calView={y:t[0],m:t[1],d:t[2]};}const pop=document.createElement('div');pop.className='jalaliPopup';pop._target=input;document.body.appendChild(pop);const r=input.getBoundingClientRect();const w=Math.min(330,window.innerWidth-24);let left=Math.max(12,Math.min(r.left,window.innerWidth-w-12));const estimated=310;let top=r.bottom+6;if(top+estimated>window.innerHeight-12)top=Math.max(12,r.top-estimated-6);pop.style.width=w+'px';pop.style.left=left+'px';pop.style.top=top+'px';renderJalaliPopup(input,pop);}
function jalaliWeekday(str){if(!str)return '';const p=String(str).split('/').map(Number);if(p.length!==3||p.some(Number.isNaN))return '';const g=jalaliToGregorian(p[0],p[1],p[2]);const names=['یکشنبه','دوشنبه','سه‌شنبه','چهارشنبه','پنجشنبه','جمعه','شنبه'];return names[new Date(g[0],g[1]-1,g[2]).getDay()]||'';}
function submitProcRequest(){if(!(isAdmin()||can('supplyCreate')))return;if(!procDraft.length){alert('حداقل یک درخواست جدید اضافه کنید.');return}const items=procDraft.map(x=>({...x,qty:num(x.qty),pack:num(x.pack),status:'pending',reason:''}));const bad=items.findIndex(x=>!x.name.trim()||!x.qty||!x.unit||!x.date);if(bad>=0){alert('لطفاً نام کالا، تعداد درخواست، واحد و روز مورد نیاز را برای همه موارد کامل کنید.');return}const now=new Date();const approvalRequired=!isAdmin()&&userRoleIds(current).some(id=>{const n=(roles.find(r=>r.id===id)?.name||'').replace(/\s/g,'');return n.includes('کارشناسخرید')});const request={id:Date.now(),createdDate:today(),createdTime:now.toLocaleTimeString('fa-IR',{hour:'2-digit',minute:'2-digit'}),requesterId:current?.id||'',requesterName:current?.name||'مدیر',approvalStatus:approvalRequired?'pending':'approved',approvedBy:approvalRequired?'':'مدیر اصلی',items};procurement.push(request);save(PROC_K,procurement);clearProcDraft();renderProcurement();alert('درخواست خرید با موفقیت ثبت شد.');}
function renderJalaliPopup(input,pop){const y=calView.y,m=calView.m,d=calView.d;const [gy,gm,gd]=jalaliToGregorian(y,m,1);const first=new Date(gy,gm-1,gd);const week=(first.getDay()+1)%7;const days=jalaliMonthDays(y,m);const minDate=input.id==='purchaseDeliveryDate'?today():'';const minParts=minDate?minDate.split('/').map(Number):null;const prevDisabled=!!(minParts&&(y<minParts[0]||(y===minParts[0]&&m<=minParts[1])));let html='<div class="calTop"><button class="calNav" type="button" data-cal="next">›</button><div class="calMonth">'+jalaliMonths[m-1]+' '+y+'</div><button class="calNav" type="button" data-cal="prev" '+(prevDisabled?'disabled':'')+'>‹</button></div><div class="calWeek">'+jalaliWeeks.map(x=>'<span>'+x+'</span>').join('')+'</div><div class="calDays">';for(let i=0;i<week;i++)html+='<span></span>';for(let day=1;day<=days;day++){const sel=day===d;const dateStr=`${y}/${String(m).padStart(2,'0')}/${String(day).padStart(2,'0')}`;const disabled=!!(minDate&&dateStr<minDate);html+='<button type="button" class="calDay '+(sel?'selected ':'')+(disabled?'disabled ':'')+'" data-day="'+day+'" '+(disabled?'disabled':'')+'>'+day+'</button>'; }html+='</div>';pop.innerHTML=html;pop.onclick=e=>{const b=e.target.closest('[data-day]');if(b){const chosen=`${calView.y}/${String(calView.m).padStart(2,'0')}/${String(Number(b.dataset.day)).padStart(2,'0')}`;if(input.id==='purchaseDeliveryDate'&&chosen<today())return;input.value=chosen;input.dispatchEvent(new Event('input',{bubbles:true}));pop.remove();return}const n=e.target.closest('[data-cal]');if(n&&!n.disabled){if(n.dataset.cal==='prev'){calView.m--;if(calView.m<1){calView.m=12;calView.y--;}}else{calView.m++;if(calView.m>12){calView.m=1;calView.y++;}}if(input.id==='purchaseDeliveryDate'&&(`${calView.y}/${String(calView.m).padStart(2,'0')}/01`<today().slice(0,8)+'01')){const t=today().split('/').map(Number);calView.y=t[0];calView.m=t[1];}calView.d=Math.min(calView.d,jalaliMonthDays(calView.y,calView.m));renderJalaliPopup(input,pop);}}}
function procItemHtml(item,i){return `<div class="requestItem" data-draft="${i}"><div class="requestItemTop"><span class="requestItemNo">درخواست جدید · قلم ${i+1}</span></div><div class="procGrid"><div class="procField"><label class="flabel">نام کالا</label><input class="finput" data-prop="name" value="${esc(item.name||'')}" placeholder="مثلاً شیر ۲۰۰ سی‌سی"></div><div class="procField"><label class="flabel">تعداد درخواست</label><input class="finput" data-prop="qty" inputmode="numeric" value="${item.qty||''}" placeholder="مثلاً 120"></div><div class="procField"><label class="flabel">تعداد دربسته</label><input class="finput" data-prop="pack" inputmode="numeric" value="${item.pack||''}" placeholder="مثلاً 10"></div><div class="procField"><label class="flabel">واحد</label><select class="finput" data-prop="unit"><option value="" ${!item.unit?'selected':''}>انتخاب واحد</option><option value="عدد" ${item.unit==='عدد'?'selected':''}>عدد</option><option value="کارتن" ${item.unit==='کارتن'?'selected':''}>کارتن</option><option value="بسته" ${item.unit==='بسته'?'selected':''}>بسته</option><option value="کیلوگرم" ${item.unit==='کیلوگرم'?'selected':''}>کیلوگرم</option><option value="باکس" ${item.unit==='باکس'?'selected':''}>باکس</option></select></div></div><div class="procField" style="margin-top:8px"><label class="flabel">روز مورد نیاز</label><div class="jalaliPicker"><input class="finput jalaliInput" data-prop="date" value="${esc(item.date||'')}" placeholder="انتخاب تاریخ شمسی" readonly><button class="calendarBtn" type="button" data-open-cal="1">▣</button></div></div></div>`}
function renderProcDraft(){const box=$('requestDraft');if(!box)return;if(!procDraft.length){box.innerHTML='<div class="emptyProc">هنوز کالایی برای درخواست اضافه نشده است.<br>برای شروع روی ＋ بزن.</div>';return}box.innerHTML=procDraft.map(procItemHtml).join('');}
function addProcItem(){procDraft.push({name:'',qty:'',pack:'',unit:'',date:''});renderProcDraft();}
function clearProcDraft(){procDraft=[];renderProcDraft();}
function normalizeRoleName(value){return String(value||'').normalize('NFKC').replace(/[\s\u200c\u200d\u200e\u200f\ufeffـ]/g,'').replace(/[ي]/g,'ی').replace(/[ك]/g,'ک').trim()}
function userHasNamedRole(u,name){const target=normalizeRoleName(name);return userRoleIds(u).some(id=>normalizeRoleName(roles.find(r=>String(r.id)===String(id))?.name)===target)}
function approveProcRequest(id){if(!(isAdmin()||can('supplyApprove')||userHasNamedRole(current,'مدیر بازرگانی')))return;const r=procurement.find(x=>String(x.id)===String(id));if(!r||r.approvalStatus!=='pending')return;r.approvalStatus='approved';r.approvedBy=current.name;r.approvedDate=today();r.rejectionReason='';save(PROC_K,procurement);renderProcurement();}
async function rejectProcRequest(id){if(!(isAdmin()||can('supplyApprove')||userHasNamedRole(current,'مدیر بازرگانی')))return;const r=procurement.find(x=>String(x.id)===String(id));if(!r||r.approvalStatus!=='pending')return;const reason=(await window.uiPrompt('علت رد درخواست را بنویسید:',''));if(reason===null)return;if(!reason.trim()){alert('برای رد درخواست، نوشتن علت الزامی است.');return}r.approvalStatus='rejected';r.rejectionReason=reason.trim();r.rejectedBy=current.name;r.rejectedDate=today();save(PROC_K,procurement);renderProcurement();}
async function reviseRejectedRequest(id){if(!(isAdmin()||can('supplyCreate')))return;const r=procurement.find(x=>String(x.id)===String(id));if(!r||r.approvalStatus!=='rejected'||String(r.requesterId)!==String(current?.id))return;const revised=[];for(let i=0;i<r.items.length;i++){const it=r.items[i];const name=await window.uiPrompt(`قلم ${i+1} از ${r.items.length} — نام کالا:`,it.name);if(name===null)return;const qtyText=await window.uiPrompt(`تعداد درخواست «${name}»:`,String(it.qty));if(qtyText===null)return;const packText=await window.uiPrompt(`تعداد دربسته «${name}»:`,String(it.pack||''));if(packText===null)return;const unit=await window.uiPrompt(`واحد «${name}» (عدد، کارتن، بسته، کیلوگرم، باکس):`,it.unit||'عدد');if(unit===null)return;const date=await window.uiPrompt(`روز مورد نیاز «${name}» (تاریخ شمسی):`,it.date||today());if(date===null)return;const qty=num(qtyText);if(!name.trim()||!qty||!unit.trim()||!date.trim()){alert('اطلاعات قلم کامل نیست؛ درخواست تغییر نکرد.');return}revised.push({...it,name:name.trim(),qty,pack:num(packText),unit:unit.trim(),date:date.trim(),status:'pending',reason:''});}if(!(await window.uiConfirm('درخواست اصلاح‌شده دوباره برای تأیید مدیر بازرگانی ارسال شود؟')))return;r.items=revised;r.approvalStatus='pending';r.rejectionReason='';r.resubmittedDate=today();r.resubmittedTime=new Date().toLocaleTimeString('fa-IR',{hour:'2-digit',minute:'2-digit'});save(PROC_K,procurement);renderProcurement();alert('درخواست اصلاح‌شده برای تأیید مجدد ارسال شد.');}
async function cancelRejectedRequest(id){if(!(isAdmin()||can('supplyCreate')))return;const r=procurement.find(x=>String(x.id)===String(id));if(!r||r.approvalStatus!=='rejected'||String(r.requesterId)!==String(current?.id))return;if(!(await window.uiConfirm('این درخواست لغو شود؟')))return;r.approvalStatus='cancelled';r.cancelledDate=today();save(PROC_K,procurement);renderProcurement();}
function supplyEditPermission(){return isAdmin()||can('supplyUpdate')||can('procurementReturn')||userHasNamedRole(current,'مسئول خرید')}
function cancelSupplyRequest(id){if(!supplyEditPermission())return;const r=procurement.find(x=>String(x.id)===String(id));if(!r||r.supplyCancelled)return;window.uiConfirm('این درخواست خرید لغو شود؟ پس از لغو در فهرست «خریداری‌شده‌ها» با وضعیت «لغو شده» نمایش داده می‌شود.').then(ok=>{if(!ok)return;r.supplyCancelled=true;r.supplyCancelledDate=today();r.supplyCancelledTime=new Date().toLocaleTimeString('fa-IR',{hour:'2-digit',minute:'2-digit'});r.supplyCancelledBy=current?.name||'';save(PROC_K,procurement);renderProcurement();alert('درخواست لغو شد و به فهرست خریداری‌شده‌ها منتقل شد.')})}
function openSupplyEditModal(id){if(!supplyEditPermission())return;const r=procurement.find(x=>String(x.id)===String(id));if(!r||r.supplyCancelled)return;const editable=(r.items||[]).map((it,i)=>({it,i})).filter(x=>x.it&&x.it.status!=='bought');if(!editable.length){alert('قلمی برای ویرایش وجود ندارد.');return}document.getElementById('supplyEditOverlay')?.remove();const units=['عدد','کارتن','بسته','کیلوگرم','باکس'];const overlay=document.createElement('div');overlay.id='supplyEditOverlay';overlay.className='fundEditOverlay';overlay.innerHTML=`<div class="fundEditCard" role="dialog" aria-modal="true" aria-labelledby="supplyEditTitle"><div class="fundEditHead"><b id="supplyEditTitle">ویرایش درخواست خرید #${esc(r.id)}</b><button type="button" class="fundEditClose" data-supply-edit-close aria-label="بستن">×</button></div><p class="procHeadSub" style="margin:-2px 0 6px">اقلامی که خریداری نشده‌اند را اصلاح کن و دوباره برای خرید ارسال کن.</p>${editable.map(({it,i})=>`<div class="supplyEditRow" data-supply-edit-row="${i}"><label>نام کالا</label><input class="finput" data-edit-name value="${esc(it.name||'')}"><div class="procGrid" style="margin-top:6px"><div><label>تعداد درخواست</label><input class="finput" inputmode="decimal" data-edit-qty value="${esc(it.qty??'')}"></div><div><label>دربسته</label><input class="finput" inputmode="decimal" data-edit-pack value="${esc(it.pack??'')}"></div><div><label>واحد</label><select class="finput" data-edit-unit>${units.map(u=>`<option${String(it.unit||'')===u?' selected':''}>${u}</option>`).join('')}</select></div><div><label>روز مورد نیاز</label><div class="datePickWrap"><input class="finput jalaliInput" id="supplyEditDate_${i}" readonly data-edit-date value="${esc(it.date||today())}"><button class="calendarBtn" type="button" data-open-date="supplyEditDate_${i}" aria-label="انتخاب تاریخ">▦</button></div></div></div>${it.reason?`<div class="reasonBox" style="margin-top:6px"><b>علت عدم خرید:</b> ${esc(it.reason)}</div>`:''}</div>`).join('')}<div class="fundEditActions"><button type="button" class="fundEditCancel" data-supply-edit-close>انصراف</button><button type="button" class="fundEditSave" data-supply-edit-save>ثبت و ارسال برای خرید</button></div></div>`;document.body.appendChild(overlay);overlay.querySelectorAll('[data-supply-edit-close]').forEach(b=>b.addEventListener('click',()=>overlay.remove()));overlay.addEventListener('click',e=>{if(e.target===overlay)overlay.remove()});overlay.querySelectorAll('[data-edit-date]').forEach(inp=>inp.addEventListener('click',()=>openJalaliPicker(inp)));overlay.querySelector('[data-supply-edit-save]').addEventListener('click',()=>{const changes=[];for(const row of overlay.querySelectorAll('[data-supply-edit-row]')){const i=Number(row.dataset.supplyEditRow);const name=String(row.querySelector('[data-edit-name]')?.value||'').trim();const qty=num(String(row.querySelector('[data-edit-qty]')?.value||'').trim());const pack=num(String(row.querySelector('[data-edit-pack]')?.value||'').trim());const unit=String(row.querySelector('[data-edit-unit]')?.value||'').trim();const date=String(row.querySelector('[data-edit-date]')?.value||'').trim();if(!name||!qty||qty<=0||!unit||!date){alert('اطلاعات همهٔ اقلام را کامل کن: نام کالا، تعداد، واحد و روز مورد نیاز.');return}changes.push({i,name,qty,pack,unit,date})}if(!changes.length)return;changes.forEach(c=>{const it=r.items[c.i]||(r.items[c.i]={});it.name=c.name;it.qty=c.qty;it.pack=c.pack;it.unit=c.unit;it.date=c.date;it.status='pending';it.reason='';it.deliveryDate='';it.deliveryDelayDays=0;it.buyerName=''});r.supplyEditedDate=today();r.supplyEditedTime=new Date().toLocaleTimeString('fa-IR',{hour:'2-digit',minute:'2-digit'});r.supplyEditedBy=current?.name||'';save(PROC_K,procurement);overlay.remove();renderProcurement();alert('درخواست ویرایش شد و دوباره در فهرست درخواست‌های باز برای خرید قرار گرفت.')})}
function renderProcurement(){if(!(isAdmin()||can('procurement')))return;renderSupplyLinkOptions();$('addProcItem')?.classList.toggle('hidden',!(isAdmin()||can('supplyCreate')));$('submitProcRequest')?.classList.toggle('hidden',!(isAdmin()||can('supplyCreate')));$('toggleQuoteDraft')?.classList.toggle('hidden',!(isAdmin()||can('quoteCreate')));renderProcDraft();const canApprove=isAdmin()||userHasNamedRole(current,'مدیر بازرگانی')||can('supplyApprove');const canBuy=isAdmin()||userHasNamedRole(current,'مسئول خرید')||can('supplyUpdate');const canSeeAll=isAdmin()||canApprove||canBuy;const approvals=$('approvalList');if(approvals){const pending=procurement.filter(r=>r.approvalStatus==='pending'&&(canApprove||String(r.requesterId)===String(current?.id)));const returned=procurement.filter(r=>r.approvalStatus==='rejected'&&String(r.requesterId)===String(current?.id));let html=pending.slice().reverse().map(r=>`<div class="supplyRequest"><div class="supplyRequestHead"><div><b>درخواست خرید #${r.id}</b><small>${esc(r.createdDate)} · ${esc(r.createdTime)} · درخواست‌دهنده: ${esc(r.requesterName||'')}</small></div><span class="statusPill pending">در انتظار تأیید</span></div>${r.items.map((it,idx)=>`<div class="supplyItem"><div class="supplyItemTitleRow"><b>${esc(it.name)}</b>${idx===0&&canApprove?`<div class="approvalActions"><button class="approveIcon" type="button" data-approve-request="${r.id}" title="تأیید و ارسال به لیست تأمین" aria-label="تأیید"><svg viewBox="0 0 24 24"><path d="m5 12.5 4.2 4.2L19 7"/></svg></button><button class="rejectIcon" type="button" data-reject-request="${r.id}" title="رد درخواست" aria-label="رد درخواست"><svg viewBox="0 0 24 24"><path d="m7 7 10 10M17 7 7 17"/></svg></button></div>`:''}</div><div class="supplyMeta"><span>تعداد: ${fa(it.qty)}</span><span>دربسته: ${fa(it.pack)}</span><span>واحد: ${esc(it.unit)}</span><span>مورد نیاز: ${esc(it.date)}</span></div></div>`).join('')}</div>`).join('');html+=returned.slice().reverse().map(r=>`<div class="supplyRequest returnedRequest"><div class="supplyRequestHead"><div><b>درخواست خرید #${r.id}</b><small>${esc(r.createdDate)} · درخواست‌دهنده: ${esc(r.requesterName||'')}</small></div><span class="statusPill nope">رد شده</span></div><div class="reasonBox"><b>علت رد:</b> ${esc(r.rejectionReason||'علتی ثبت نشده')}</div>${r.items.map(it=>`<div class="supplyItem"><b>${esc(it.name)}</b><div class="supplyMeta"><span>تعداد: ${fa(it.qty)}</span><span>دربسته: ${fa(it.pack)}</span><span>واحد: ${esc(it.unit)}</span><span>مورد نیاز: ${esc(it.date)}</span></div></div>`).join('')}<div class="returnedActions"><button type="button" class="reviseBtn" data-revise-request="${r.id}">اصلاح و ارسال مجدد</button><button type="button" class="cancelRequestBtn" data-cancel-request="${r.id}">لغو درخواست</button></div></div>`).join('');approvals.innerHTML=html||'<div class="emptyProc">درخواستی برای تأیید یا اصلاح وجود ندارد.</div>';}$('approvalSection')?.classList.toggle('hidden',!canApprove&&!procurement.some(r=>(r.approvalStatus==='pending'||r.approvalStatus==='rejected')&&String(r.requesterId)===String(current?.id)));const list=$('supplyList');if(list){const done=r=>!!r.supplyCancelled||(r.items||[]).every(i=>i.status==='bought');const fullyCompleted=r=>{if(r.supplyCancelled)return true;const items=(r.items||[]);if(!items.length||!items.every(i=>i.status==='bought'&&i.warehouseReceived))return false;const freightOk=!!r.noFreight||items.every(i=>i.warehouseFreight?.saved);const relatedTx=txs.filter(t=>!t.deposit&&(String(t.supplyLink?.requestId||'')===String(r.id)||String(t.warehouseRequestId||'')===String(r.id)));const txOk=relatedTx.length>0&&relatedTx.every(t=>t.warehouseFreightOnly?true:txDocumentFinalized(t));return freightOk&&txOk;};const archiveControls=$('supplyArchiveControls');archiveControls?.classList.toggle('hidden',listModes.supply!=='done');const archiveBtn=$('supplyArchiveToggle'),archiveSearch=$('supplyArchiveSearch');if(archiveBtn){archiveBtn.classList.toggle('active',supplyArchiveView);archiveBtn.innerHTML=`<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 8v5l3 2"/><path d="M20.2 8A8.5 8.5 0 1 0 21 12"/><path d="M16 4h5v5"/></svg><span>${supplyArchiveView?'بازگشت به خریداری‌شده‌ها':'سوابق تکمیل‌شده'}</span>`;archiveBtn.setAttribute('aria-label',supplyArchiveView?'بازگشت به خریداری‌شده‌ها':'سوابق تکمیل‌شده');}archiveSearch?.classList.toggle('hidden',!supplyArchiveView);const base=procurement.filter(r=>r.approvalStatus==='approved'&&(canSeeAll||can('procurementListView')||String(r.requesterId)===String(current?.id)));let archiveItems=base.filter(fullyCompleted);if(supplyArchiveView){const from=String($('supplyArchiveFrom')?.value||'').replace(/-/g,'/'),to=String($('supplyArchiveTo')?.value||'').replace(/-/g,'/'),q=String($('supplyArchiveText')?.value||'').trim().toLocaleLowerCase();archiveItems=archiveItems.filter(r=>{const d=String(r.createdDate||'').replace(/-/g,'/');if(from&&d<from)return false;if(to&&d>to)return false;if(q){const hay=[r.id,r.requesterName,r.createdDate,r.createdTime,r.note,r.description,...(r.items||[]).flatMap(i=>[i.name,i.qty,i.pack,i.unit,i.date,i.reason,i.description,i.notes])].join(' ').toLocaleLowerCase();if(!hay.includes(q))return false;}return true;});}const arr=(supplyArchiveView?archiveItems:base.filter(r=>(listModes.supply==='done')===done(r)&&!fullyCompleted(r))).slice().reverse();const icon=(kind)=>kind==='dollar'?'<svg viewBox="0 0 24 24"><path d="M12 3v18M17 7.5c-.7-1.5-2.2-2.2-5-2.2-2.4 0-4 1.1-4 3s1.5 2.6 4 3.2 4 1.2 4 3.3-1.7 3.5-4.5 3.5c-2.4 0-4.1-.9-5-2.5"/></svg>':kind==='forklift'?'<svg viewBox="0 0 24 24"><path d="M3 5v12h3m0-5h7l2 3h3V9h-5l-2-4H6v7M3 19h18M8 19a2 2 0 1 0 0-4 2 2 0 0 0 0 4ZM17 19a2 2 0 1 0 0-4 2 2 0 0 0 0 4Z"/></svg>':kind==='van'?'<svg viewBox="0 0 24 24"><path d="M3 7h11v10H3zM14 10h4l3 3v4h-7zM17 10v3h4M7 20a2 2 0 1 0 0-4 2 2 0 0 0 0 4ZM18 20a2 2 0 1 0 0-4 2 2 0 0 0 0 4Z"/></svg>':'<svg viewBox="0 0 24 24"><path d="m5 12.5 4.2 4.2L19 7"/></svg>';const progress=(r,it)=>{const cancelled=!!r.supplyCancelled,bought=cancelled||it?.status==='bought',received=cancelled||(bought&&!!it.warehouseReceived),freight=cancelled||(received&&(!!r.noFreight||!!it.warehouseFreight?.saved)),relatedTx=txs.filter(t=>!t.deposit&&(String(t.supplyLink?.requestId||'')===String(r.id)||String(t.warehouseRequestId||'')===String(r.id))),invoice=cancelled||(freight&&relatedTx.length>0&&relatedTx.every(t=>t.warehouseFreightOnly?true:txDocumentFinalized(t)));const states=[bought,received,freight,invoice];let current=states.findIndex(x=>!x);if(current<0)current=4;const steps=[['dollar','ثبت خرید'],['forklift','دریافت انبار'],['van','ثبت کرایه'],['check','ثبت سند']];return `<div class="supplyProgress" aria-label="مراحل انجام درخواست">${steps.map(([k,label],i)=>`<span class="supplyStep ${states[i]?'done':i===current?'current':''}" title="${label}" aria-label="${label}">${icon(k)}</span>`).join('')}</div>`};list.innerHTML=arr.length?(supplyArchiveView?'<div class="supplyArchiveHeading">سوابق درخواست‌های تکمیل‌شده</div>':'')+arr.map(r=>{const complete=fullyCompleted(r);return `<div class="supplyRequest ${complete?'fullyCompleted':''}"><div class="supplyRequestHead"><div><b>درخواست خرید #${r.id}</b><small>${esc(r.createdDate)} · ${esc(r.createdTime)} · درخواست‌دهنده: ${esc(r.requesterName||'مدیر')}</small></div><span class="statusPill ${r.supplyCancelled?'nope':complete?'done':r.items.some(i=>i.status==='unavailable')?'nope':'pending'}">${r.supplyCancelled?'لغو شده':complete?'تکمیل شد':r.items.some(i=>i.status==='unavailable')?'نیاز به پیگیری':'در جریان'}</span></div>${r.items.map((it,idx)=>`<div class="supplyItem ${r.supplyCancelled?'done':it.status==='bought'?'done':it.status==='unavailable'?'nope':''}"><div class="supplyItemTitleRow supplyItemProgressRow"><div class="supplyItemName">${esc(it.name)}</div>${progress(r,it)}</div><div class="supplyMeta"><span>درخواست: ${fa(it.qty)}</span><span>دربسته: ${fa(it.pack)}</span><span>واحد: ${esc(it.unit||'—')}</span><span>مورد نیاز: ${esc(it.date)} · ${esc(jalaliWeekday(it.date))}</span></div>${!r.supplyCancelled&&it.status==='unavailable'?'<span class="statusPill nope">× امکان خرید نیست</span>':''}${it.status==='bought'&&it.deliveryDate?`<div class="supplyMeta deliveryRange"><span>${it.warehouseReceived?'تحویل انبار:':'بازه پیش‌بینی تحویل:'} <b>${it.warehouseReceived?esc(it.warehouseReceivedDate||'—'):esc(it.deliveryDate)}</b>${it.warehouseReceived?(it.warehouseReceivedTime?' · ساعت <b>'+esc(it.warehouseReceivedTime)+'</b>':''):(Number(it.deliveryDelayDays||0)>0?` تا <b>${esc(addJalaliDays(it.deliveryDate,Number(it.deliveryDelayDays||0)))}</b> (حداکثر ${fa(it.deliveryDelayDays)} روز تأخیر)`: ' (بدون تأخیر پیش‌بینی‌شده)')}</span></div>`:''}${it.reason?`<div class="reasonBox"><b>علت:</b> ${esc(it.reason)}</div>`:''}${it.status==='pending'&&canBuy&&!r.supplyCancelled?`<div class="supplyActions"><button class="buyBtn" type="button" data-proc-action="bought" data-rid="${r.id}" data-i="${idx}">خریداری شد</button><button class="noBuyBtn" type="button" data-proc-action="unavailable" data-rid="${r.id}" data-i="${idx}">امکان خرید نیست</button></div>`:''}</div>`).join('')}${canBuy&&!r.supplyCancelled&&r.items.length>1&&r.items.some(i=>i.status==='pending')?`<button class="buyWholeRequestBtn" type="button" data-buy-whole="${r.id}">درخواست به‌صورت کامل خریداری شد</button>`:''}${canBuy&&!r.supplyCancelled&&r.approvalStatus==='approved'&&r.items.some(i=>i.status==='unavailable')?`<div class="supplyRequestActions"><button class="supplyEditRequestBtn" type="button" data-edit-supply="${r.id}">ویرایش درخواست</button><button class="supplyCancelRequestBtn" type="button" data-cancel-supply="${r.id}">لغو درخواست</button></div>`:''}</div>`}).join(''):'<div class="emptyProc">'+(supplyArchiveView?'درخواستی با این فیلترها در سوابق پیدا نشد.':'درخواستی در این فهرست نیست.')+'</div>';}renderQuotes();}
function submitQuote(){if(!(isAdmin()||can('quoteCreate')))return;const name=$('quoteName').value.trim(),pack=num($('quotePack').value),unit=$('quoteUnit').value;if(!name||!pack||!unit){alert('نام کالا، تعداد دربسته و واحد را کامل کنید.');return}const t=nowParts();quotes.push({id:Date.now(),name,pack,unit,status:'open',createdDate:t.date,createdTime:t.time,requesterId:current.id,requesterName:current.name,responses:[]});save(QUOTE_K,quotes);$('quoteName').value='';$('quotePack').value='';$('quoteUnit').value='';setQuoteDraftOpen(false);renderQuotes();alert('درخواست استعلام قیمت ثبت شد.');}
function renderQuotes(){const box=$('quoteList');if(!box)return;const canRespond=isAdmin()||can('quoteRespond'),canEdit=isAdmin()||can('quoteEdit');$('toggleQuoteDraft')?.classList.toggle('hidden',!(isAdmin()||can('quoteCreate')));$('quoteEmpty')?.classList.toggle('hidden',!(isAdmin()||can('quoteCreate')));const arr=quotes.filter(q=>(listModes.quote==='done')===(q.status==='done')).slice().reverse();box.innerHTML=arr.length?arr.map(q=>{const explainOpen=!!q.explanationEditing||!!(q.needsExplanation&&!q.explanation);return `<div class="supplyRequest"><div class="supplyRequestHead"><div><b>${esc(q.name)}</b><small>استعلام #${q.id} · ${esc(q.createdDate)} · ${esc(q.requesterName||'')}</small></div><span class="statusPill ${q.status==='done'?'done':'pending'}">${q.status==='done'?'پاسخ ثبت شد':'در انتظار استعلام'}</span></div><div class="supplyItem"><div class="supplyMeta"><span>تعداد دربسته: ${fa(q.pack)}</span><span>واحد: ${esc(q.unit)}</span></div>${(q.responses||[]).map((a,ai)=>`<div class="quoteResponseRow"><div class="qrText"><b>${esc(a.source)}</b> · ${money(a.price)} ریال</div>${q.status!=='done'&&canEdit?`<button class="miniIcon edit" type="button" data-edit-response="${q.id}" data-ri="${ai}" title="ویرایش" aria-label="ویرایش">✎</button><button class="miniIcon del" type="button" data-del-response="${q.id}" data-ri="${ai}" title="حذف" aria-label="حذف"><svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M3 6h18M8 6V4h8v2M19 6l-1 14H6L5 6M10 10v6M14 10v6"/></svg></button>`:''}</div>`).join('')}${q.explanation&&!explainOpen?`<div class="quoteExplanationWrap"><div class="quoteExplanationNote"><div class="quoteExplanationHeader"><span class="quoteExplanationLabel">توضیحات استعلام</span>${q.status!=='done'&&canRespond?`<div class="quoteExplanationActions"><button class="quoteExplanationDelete" type="button" data-delete-quote-explanation="${q.id}" title="حذف توضیحات" aria-label="حذف توضیحات"><svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><path d="m6 6 12 12M18 6 6 18"/></svg></button><button class="quoteExplanationEdit" type="button" data-edit-quote-explanation="${q.id}" title="اصلاح توضیحات" aria-label="اصلاح توضیحات"><svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="m14 5 5 5M4 20l4.2-.8L19 8.4a2.1 2.1 0 0 0-3-3L5.2 16.2 4 20Z"/></svg></button></div>`:''}</div><div>${esc(q.explanation)}</div></div></div>`:''}${q.status!=='done'&&canRespond?`<div class="quoteResponse"><div class="quoteLine"><input class="finput" data-quote-source="${q.id}" placeholder="منبع قیمت"><input class="finput" data-quote-price="${q.id}" inputmode="numeric" placeholder="قیمت (ریال)"></div><button class="primary quoteActionBtn" type="button" data-add-quote="${q.id}">＋ افزودن منبع و قیمت</button>${explainOpen?`<div class="quoteExplainPanel procAnimated animating-open"><textarea class="finput quoteExplainInput" data-quote-explanation="${q.id}" rows="2" placeholder="توضیح کوتاه درباره استعلام‌های گرفته‌شده...">${esc(q.explanation||'')}</textarea><button class="primary quoteActionBtn quoteExplainSave" type="button" data-save-quote-explanation="${q.id}">ثبت توضیحات</button></div>`:!q.explanation?`<button class="quoteExplainTrigger" type="button" data-open-quote-explanation="${q.id}">نیازمند ثبت توضیحات</button>`:''}<button class="primary quoteActionBtn" type="button" data-finish-quote="${q.id}">پایان استعلام</button></div>`:''}</div></div>`}).join(''):'<div class="emptyProc">استعلامی در این فهرست نیست.</div>';}
function addQuoteResponse(id){if(!(isAdmin()||can('quoteRespond')))return;const q=quotes.find(x=>String(x.id)===String(id));if(!q||q.status==='done')return;const source=document.querySelector(`[data-quote-source="${id}"]`)?.value.trim(),price=num(document.querySelector(`[data-quote-price="${id}"]`)?.value);if(!source||!price){alert('منبع قیمت و مبلغ را وارد کنید.');return}q.responses=q.responses||[];q.responses.push({source,price,at:today()});save(QUOTE_K,quotes);renderQuotes();}
async function editQuoteResponse(id,index){if(!(isAdmin()||can('quoteEdit')))return;const q=quotes.find(x=>String(x.id)===String(id));if(!q||q.status==='done')return;const a=q.responses?.[index];if(!a)return;const source=await window.uiPrompt('منبع قیمت:',a.source);if(source===null)return;const priceText=await window.uiPrompt('قیمت (ریال):',String(a.price));if(priceText===null)return;const price=num(priceText);if(!source.trim()||!price){alert('منبع و قیمت معتبر وارد کنید.');return}a.source=source.trim();a.price=price;save(QUOTE_K,quotes);renderQuotes()}async function deleteQuoteResponse(id,index){if(!(isAdmin()||can('quoteEdit')))return;const q=quotes.find(x=>String(x.id)===String(id));if(!q||q.status==='done')return;if(!(await window.uiConfirm('این منبع و قیمت حذف شود؟')))return;q.responses.splice(index,1);save(QUOTE_K,quotes);renderQuotes()}
function openQuoteExplanation(id,edit=false){if(!(isAdmin()||can('quoteRespond')))return;const q=quotes.find(x=>String(x.id)===String(id));if(!q||q.status==='done')return;q.needsExplanation=true;q.explanationEditing=true;save(QUOTE_K,quotes);renderQuotes();const input=document.querySelector(`[data-quote-explanation="${id}"]`);input?.focus()}function saveQuoteExplanation(id){if(!(isAdmin()||can('quoteRespond')))return;const q=quotes.find(x=>String(x.id)===String(id));if(!q||q.status==='done'||!q.needsExplanation)return;const value=String(document.querySelector(`[data-quote-explanation="${id}"]`)?.value||'').trim();if(!value){alert('لطفاً توضیحات را وارد کنید.');return}q.explanation=value;q.needsExplanation=true;q.explanationEditing=false;save(QUOTE_K,quotes);renderQuotes()}async function deleteQuoteExplanation(id){if(!(isAdmin()||can('quoteRespond')))return;const q=quotes.find(x=>String(x.id)===String(id));if(!q||q.status==='done'||!q.explanation)return;if(!(await window.uiConfirm('توضیحات این استعلام حذف شود؟')))return;q.explanation='';q.needsExplanation=false;q.explanationEditing=false;save(QUOTE_K,quotes);renderQuotes()}function finishQuote(id){if(!(isAdmin()||can('quoteRespond')))return;const q=quotes.find(x=>String(x.id)===String(id));if(!q||!(q.responses||[]).length){alert('ابتدا حداقل یک قیمت از یک منبع ثبت کنید.');return}q.status='done';q.completedDate=today();save(QUOTE_K,quotes);renderQuotes();}
let warehouseMode='pending';
let warehouseArchiveView=false;
const warehouseFreightEditing=new Set();
function renderWarehouse(){const box=$('warehouseList');if(!box)return;const archiveControls=$('warehouseArchiveControls'),archiveSearch=$('warehouseArchiveSearch'),archiveBtn=$('warehouseArchiveToggle');if(archiveControls)archiveControls.classList.toggle('hidden',warehouseMode!=='received');if(archiveBtn){archiveBtn.classList.toggle('active',warehouseArchiveView);archiveBtn.innerHTML=warehouseArchiveView?'<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M15 18l-6-6 6-6"/></svg><span>بازگشت به دریافت‌های امروز</span>':'<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 8v5l3 2"/><path d="M20.2 8A8.5 8.5 0 1 0 21 12"/><path d="M16 4h5v5"/></svg><span>سوابق دریافت</span>';}if(archiveSearch)archiveSearch.classList.toggle('hidden',!warehouseArchiveView);const requests=[];const todayKey=String(today()).replace(/-/g,'/');const from=String($('warehouseArchiveFrom')?.value||'').trim().replace(/-/g,'/'),to=String($('warehouseArchiveTo')?.value||'').trim().replace(/-/g,'/'),query=String($('warehouseArchiveText')?.value||'').trim().toLocaleLowerCase();procurement.forEach(r=>{if(r.approvalStatus!=='approved')return;let items=(r.items||[]).map((it,index)=>({it,index,received:!!it.warehouseReceived})).filter(x=>x.it.status==='bought'&&x.it.deliveryDate&&((warehouseMode==='received')===x.received));if(warehouseMode==='received'){items=items.filter(x=>{const d=String(x.it.warehouseReceivedDate||'').replace(/-/g,'/');return warehouseArchiveView?!!d&&d!==todayKey: d===todayKey;});if(warehouseArchiveView){items=items.filter(x=>{const d=String(x.it.warehouseReceivedDate||'').replace(/-/g,'/');if(from&&d<from)return false;if(to&&d>to)return false;if(query){const hay=[r.id,r.requesterName,r.buyerName,r.description,r.title,r.note,r.reason,r.desc,...(r.items||[]).map(it=>[it.name,it.qty,it.unit,it.pack,it.note,it.description,it.deliveryDate,it.warehouseReceivedDate,it.warehouseFreight?.amount].join(' '))].filter(Boolean).join(' ').toLocaleLowerCase();if(!hay.includes(query))return false;}return true;});}}if(items.length)requests.push({r,items})});requests.sort((a,b)=>{const date=x=>x.items.map(y=>String(y.it.deliveryDate||'9999/99/99')).sort()[0];if(warehouseMode==='received'){const ra=a.items.map(x=>String(x.it.warehouseReceivedDate||'')).sort().reverse()[0]||'',rb=b.items.map(x=>String(x.it.warehouseReceivedDate||'')).sort().reverse()[0]||'';return rb.localeCompare(ra)||date(a).localeCompare(date(b))}const delay=x=>Math.min(...x.items.map(y=>Number(y.it.deliveryDelayDays||0)));return date(a).localeCompare(date(b))||delay(a)-delay(b)||Number(a.r.id)-Number(b.r.id)});box.innerHTML=requests.length?requests.map(({r,items})=>{const eligible=(r.items||[]).map((it,index)=>({it,index})).filter(x=>x.it.status==='bought'&&x.it.deliveryDate&&!x.it.warehouseReceived),allReceived=items.every(x=>x.received);const batches={};items.filter(x=>x.received).forEach(x=>{const bid=x.it.warehouseBatchId||('legacy_'+x.it.warehouseReceivedDate+'_'+x.it.warehouseReceivedTime);(batches[bid]||(batches[bid]=[])).push(x)});return `<div class="supplyRequest warehouseItem ${allReceived?'warehouseReceived':''}"><div class="supplyRequestHead"><div><b>درخواست خرید #${esc(r.id)}</b><small>درخواست‌دهنده: ${esc(r.requesterName||'—')} <span class="warehouseMetaSep">·</span> خریدار: ${esc(r.buyerName||(items.find(x=>x.it.buyerName)?.it.buyerName)||'—')}</small></div><span class="statusPill ${allReceived?'done':'pending'}">${allReceived?'دریافت شد':'در راه'}</span></div><div class="warehouseGoods">${items.map(({it,index,received})=>`<div class="warehouseGoodsRow"><div class="warehouseGoodsInfo">${!received?`<label class="warehousePickLabel"><input class="warehousePick" type="checkbox" data-warehouse-pick="${esc(r.id)}" data-warehouse-i="${index}" aria-label="انتخاب ${esc(it.name)}">`:''}<b>${esc(it.name||'کالای بدون نام')}</b>${!received?'</label>':''}<div class="warehouseQty"><span>تعداد درخواست: <b>${fa(it.qty)} ${esc(it.unit||'')}</b>${Number(it.pack||0)>0?` <span class="qtyDivider">·</span> ${fa(it.pack)} عددی دربسته`:''}</span></div>${!received?`<div class="warehouseDate"><span>پیش‌بینی تحویل: <b>${esc(it.deliveryDate)}</b></span><span>${Number(it.deliveryDelayDays||0)>0?`احتمال تأخیر تا ${esc(addJalaliDays(it.deliveryDate,Number(it.deliveryDelayDays||0)))}`:'بدون تأخیر پیش‌بینی‌شده'}</span></div>`:`<small class="warehouseReceivedDate">دریافت: ${esc(it.warehouseReceivedDate||'—')} · ساعت ${esc(it.warehouseReceivedTime||'—')}</small>`}</div></div>`).join('')}</div>${!allReceived&&warehouseMode==='pending'&&eligible.length?`<div class="warehouseBatchTools">${(isAdmin()||can('warehouseView'))?`<button class="warehouseBonusBtn warehouseRequestBonusBtn" type="button" data-warehouse-request-bonus="${esc(r.id)}">${(Array.isArray(r.warehouseBonusItems)&&r.warehouseBonusItems.length)?'✎ ویرایش اشانتیون':'＋ ثبت اشانتیون'}</button>`:''}<small>اقلام موردنظر را انتخاب کن</small><button class="warehouseBatchReceive" type="button" data-warehouse-receive-selected="${esc(r.id)}">✓ دریافت انتخاب‌شده‌ها</button><button class="warehouseReceiveAll" type="button" data-warehouse-receive-request="${esc(r.id)}">دریافت کل اقلام</button></div>`:''}${allReceived&&r.noFreight?`<div class="warehouseFreight noFreightBadge"><div class="warehouseFreightIcon" aria-hidden="true"><svg viewBox="0 0 24 24"><path d="M3 7h11v10H3zM14 10h4l3 3v4h-7z"/><path d="M17 10v3h4M7 20a2 2 0 1 0 0-4 2 2 0 0 0 0 4ZM18 20a2 2 0 1 0 0-4 2 2 0 0 0 0 4Z"/></svg></div><div class="warehouseFreightBody"><b>بدون هزینه حمل</b></div></div>`:''}${allReceived&&!r.noFreight&&(isAdmin()||can('procurement'))?Object.entries(batches).map(([bid,bitems])=>{const batch=bitems[0]?.it?.warehouseFreight||{};const amount=Number(batch.amount||0);const has=!!batch.saved;const owner=String(batch.byId||'')===String(current?.id||'');const editing=warehouseFreightEditing.has(String(r.id)+'_'+String(bid));const linkedTx=(Array.isArray(txs)?txs:[]).find(t=>String(t.id)===String(batch.txId||''));const finalized=txDocumentFinalized(linkedTx);const allowed=(!has||owner||isAdmin())&&!finalized;const wholeRequest=(r.items||[]).filter(it=>it.status==='bought'&&it.deliveryDate).every(it=>it.warehouseReceived&&String(it.warehouseBatchId||('legacy_'+it.warehouseReceivedDate+'_'+it.warehouseReceivedTime))===String(bid));return `<div class="warehouseFreight"><div class="warehouseFreightIcon" aria-hidden="true"><svg viewBox="0 0 24 24"><path d="M3 7h11v10H3zM14 10h4l3 3v4h-7z"/><path d="M17 10v3h4M7 20a2 2 0 1 0 0-4 2 2 0 0 0 0 4ZM18 20a2 2 0 1 0 0-4 2 2 0 0 0 0 4Z"/></svg></div><div class="warehouseFreightBody"><b>${has?(wholeRequest?'کرایه حمل: ':'کرایه این نوبت: ')+fa(amount)+' ریال':(wholeRequest?'ثبت کرایه حمل':'ثبت کرایه این نوبت')}</b><small>${bitems.length} قلم · ${esc(bitems[0]?.it?.warehouseReceivedDate||'')}</small>${has?`<small>${esc(batch.by||'—')}</small>`:''}</div>${finalized?`<small class="warehouseFreightFinalized">✓ سند نهایی شده</small>`:''}${allowed?(has&&!editing?`<button class="warehouseFreightEdit" type="button" data-warehouse-freight-edit="${esc(r.id)}" data-warehouse-batch="${esc(bid)}" title="ویرایش کرایه" aria-label="ویرایش کرایه"><svg viewBox="0 0 24 24"><path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L8 18l-4 1 1-4Z"/></svg></button>`:`<input class="warehouseFreightInput" inputmode="numeric" type="text" placeholder="مبلغ به ریال" value="${has?esc(String(amount)):''}" data-warehouse-freight-input="${esc(r.id)}" data-warehouse-batch="${esc(bid)}"><button class="warehouseFreightSave" type="button" data-warehouse-freight-save="${esc(r.id)}" data-warehouse-batch="${esc(bid)}" title="ثبت کرایه" aria-label="ثبت کرایه"><svg viewBox="0 0 24 24"><path d="m5 12 4 4L19 6"/></svg></button>`):''}</div>`}).join(''):''}</div>`}).join(''):`<div class="emptyProc">${warehouseMode==='pending'?'کالایی با وضعیت خریداری‌شده و تاریخ تحویل ثبت‌شده برای دریافت وجود ندارد.':(warehouseArchiveView?'سابقه‌ای با این فیلترها پیدا نشد.':'امروز هنوز دریافتی ثبت نشده است.')}</div>`;}
function editWarehouseFreight(rid,bid){const r=procurement.find(x=>String(x.id)===String(rid));if(!r)return;const linkedItem=(r.items||[]).find(x=>String(x.warehouseBatchId||('legacy_'+x.warehouseReceivedDate+'_'+x.warehouseReceivedTime))===String(bid));const linkedTx=(Array.isArray(txs)?txs:[]).find(t=>String(t.id)===String(linkedItem?.warehouseFreight?.txId||''));if(txDocumentFinalized(linkedTx)){alert('سند این کرایه نهایی شده و دیگر قابل ویرایش نیست.');return}const it=(r.items||[]).find(x=>String(x.warehouseBatchId||('legacy_'+x.warehouseReceivedDate+'_'+x.warehouseReceivedTime))===String(bid));const batch=it?.warehouseFreight||{};if(!(isAdmin()||can('warehouseEdit')||can('warehouseReceive'))||(batch.saved&&String(batch.byId||'')!==String(current?.id||'')&&!isAdmin())){alert('فقط ثبت‌کنندهٔ این کرایه می‌تواند آن را ویرایش کند.');return}warehouseFreightEditing.add(String(rid)+'_'+String(bid));renderWarehouse();const input=document.querySelector(`[data-warehouse-freight-input="${CSS.escape(String(rid))}"][data-warehouse-batch="${CSS.escape(String(bid))}"]`);if(input)input.focus()}
function saveWarehouseFreight(rid,bid){const lockReq=procurement.find(x=>String(x.id)===String(rid));const lockItem=(lockReq?.items||[]).find(x=>String(x.warehouseBatchId||('legacy_'+x.warehouseReceivedDate+'_'+x.warehouseReceivedTime))===String(bid));const lockTx=(Array.isArray(txs)?txs:[]).find(t=>String(t.id)===String(lockItem?.warehouseFreight?.txId||''));if(txDocumentFinalized(lockTx)){alert('سند این کرایه نهایی شده و دیگر قابل ویرایش نیست.');return}if(!(isAdmin()||can('warehouseEdit')||can('warehouseReceive'))){alert('دسترسی ثبت کرایه ندارید.');return}const r=procurement.find(x=>String(x.id)===String(rid));const input=document.querySelector(`[data-warehouse-freight-input="${CSS.escape(String(rid))}"][data-warehouse-batch="${CSS.escape(String(bid))}"]`);if(!r||!input)return;const normalized=String(input.value||'').replace(/[۰-۹]/g,d=>String('۰۱۲۳۴۵۶۷۸۹'.indexOf(d))).replace(/[٠-٩]/g,d=>String('٠١٢٣٤٥٦٧٨٩'.indexOf(d))).replace(/[٬،,\s]/g,'');const raw=normalized.replace(/[^0-9]/g,'');if(!raw){alert('مبلغ کرایه را به ریال وارد کنید.');input.focus();return}const amount=Number(raw);if(!Number.isSafeInteger(amount)||amount<0){alert('مبلغ کرایه معتبر نیست.');input.focus();return}const batchItems=(r.items||[]).filter(it=>it.warehouseReceived&&String(it.warehouseBatchId||('legacy_'+it.warehouseReceivedDate+'_'+it.warehouseReceivedTime))===String(bid));if(!batchItems.length)return;const old=batchItems[0].warehouseFreight||{};if(old.saved&&String(old.byId||'')!==String(current?.id||'')&&!isAdmin()){alert('فقط ثبت‌کنندهٔ این کرایه می‌تواند آن را ویرایش کند.');return}try{let tx=Array.isArray(txs)?txs:[];const purchaseTx=tx.find(t=>!t.warehouseFreightOnly&&String(t.supplyLink?.requestId||'')===String(r.id));if(purchaseTx){const oldAmount=Number(old.amount||0);purchaseTx.freight=Math.max(0,Number(purchaseTx.freight||0)-oldAmount)+amount;purchaseTx.freightRecordedDate=today();if(purchaseTx.officialInvoice){purchaseTx.freightCash=0;purchaseTx.freightDriver=0;purchaseTx.freightSource='official'}else{purchaseTx.freightCash=Math.max(0,Number(purchaseTx.freightCash||0)-oldAmount)+amount;purchaseTx.freightDriver=Number(purchaseTx.freightDriver||0);purchaseTx.freightSource='cashbox'}if(amount>0)purchaseTx.desc=(purchaseTx.desc||'')+' · کرایه حمل درخواست #'+r.id+' ('+amount+' ریال)';old.txId=purchaseTx.id;}else if(amount>0||old.txId){const txId=old.txId||Date.now()+Math.floor(Math.random()*999999);let freightTx=tx.find(t=>String(t.id)===String(txId));if(!freightTx){freightTx={id:txId,date:today(),desc:'کرایه حمل درخواست خرید #'+r.id,deposit:0,depositType:'',purchase:0,freight:amount,purchaseSource:'',freightSource:'cashbox',purchaseCash:0,purchaseDriver:0,freightCash:amount,freightDriver:0,warehouseRequestId:r.id,warehouseFreightOnly:true,by:current?.name||''};tx.push(freightTx)}else{freightTx.freight=amount;freightTx.freightCash=amount;freightTx.date=today()}old.txId=txId;}const data={amount,saved:true,noFreight:amount===0,by:old.byId?old.by:(current?.name||'—'),byId:old.byId||current?.id||'',date:today()+' · '+new Date().toLocaleTimeString('fa-IR',{hour:'2-digit',minute:'2-digit',hour12:false}),txId:old.txId};batchItems.forEach(it=>it.warehouseFreight={...data});save(TXK,tx);save(PROC_K,procurement);warehouseFreightEditing.delete(String(rid)+'_'+String(bid));renderWarehouse();renderAll();alert(amount>0?'کرایه این نوبت ثبت شد.':'کرایه رایگان (صفر) ثبت شد.')}catch(e){console.error(e);alert('ثبت کرایه انجام نشد؛ ذخیره‌سازی اطلاعات با خطا مواجه شد.')}}
function updateWarehouseReceipt(rid,index,received){if(!(isAdmin()||can('warehouseReceive'))||!received)return;const r=procurement.find(x=>String(x.id)===String(rid)),it=r?.items?.[index];if(!r||!it||it.status!=='bought'||!it.deliveryDate||it.warehouseReceived)return;receiveWarehouseItems(r,[index]);}
function openWarehouseRequestBonus(rid){if(!(isAdmin()||can('warehouseEdit')||can('warehouseReceive'))){alert('دسترسی ثبت اشانتیون ندارید.');return}const r=procurement.find(x=>String(x.id)===String(rid));if(!r){alert('درخواست خرید پیدا نشد.');return}if(typeof window.openBonusModal!=='function'){alert('فرم ثبت اشانتیون بارگذاری نشده است. صفحه را تازه‌سازی کن.');return}const allGifts=[...(Array.isArray(r.warehouseBonusItems)?r.warehouseBonusItems:[])];(r.items||[]).forEach(it=>{if(Number(it.warehouseBonusSameQty||0)>0)allGifts.push({name:it.name||'اشانتیون همان کالا',qty:Number(it.warehouseBonusSameQty),unit:it.unit||'عدد'});(Array.isArray(it.warehouseBonusItems)?it.warehouseBonusItems:[]).forEach(g=>allGifts.push(g))});const unique=[];const seen=new Set();allGifts.forEach(g=>{const k=[String(g.name||'').trim().toLocaleLowerCase('fa'),Number(g.qty||0),String(g.unit||'عدد')].join('|');if(!seen.has(k)){seen.add(k);unique.push(g)}});window.openBonusModal({mode:'warehouseRequest',rid:String(rid),same:0,other:unique.map(g=>`${g.name} | ${g.qty} | ${g.unit||'عدد'}`).join('\n')})}
function editWarehouseBonus(rid,index){if(!(isAdmin()||can('warehouseEdit')||can('warehouseReceive'))){alert('دسترسی ثبت اشانتیون ندارید.');return}const r=procurement.find(x=>String(x.id)===String(rid)),it=r?.items?.[Number(index)];if(!r||!it){alert('قلم درخواست پیدا نشد.');return}if(typeof window.openBonusModal!=='function'){alert('فرم ثبت اشانتیون بارگذاری نشده؛ صفحه را یک‌بار تازه‌سازی کنید.');return}window.openBonusModal({mode:'warehouse',rid:String(rid),index:Number(index),name:it.name||'کالا',same:Number(it.warehouseBonusSameQty||0),other:(Array.isArray(it.warehouseBonusItems)?it.warehouseBonusItems:[]).map(g=>`${g.name} | ${g.qty} | ${g.unit||'عدد'}`).join('\n')});}

async function receiveWarehouseItems(r,indices){if(!r||!indices.length)return;const selected=indices.map(i=>({i,it:r.items[i]})).filter(x=>x.it&&x.it.status==='bought'&&x.it.deliveryDate&&!x.it.warehouseReceived);if(!selected.length)return;if(!(await window.uiConfirm(`دریافت ${selected.length} قلم از درخواست خرید #${r.id} تأیید می‌شود؟`)))return;const dt=new Date(),tm=dt.toLocaleTimeString('fa-IR',{hour:'2-digit',minute:'2-digit',hour12:false}),batchId='wb_'+Date.now()+'_'+Math.floor(Math.random()*10000);selected.forEach(({it})=>{it.warehouseReceived=true;it.warehouseReceivedDate=today();it.warehouseReceivedTime=tm;it.warehouseBatchId=batchId;});if(r.noFreight){selected.forEach(({it})=>it.warehouseFreight={amount:0,saved:true,noFreight:true,by:'سیستم',byId:'system',date:today()+' · '+tm});}save(PROC_K,procurement);renderWarehouse();if(isAdmin())renderProcurement();}
function updateWarehouseRequestReceipt(rid,received){if(!(isAdmin()||can('warehouseReceive'))||!received)return;const r=procurement.find(x=>String(x.id)===String(rid));if(!r)return;const items=(r.items||[]).map((it,index)=>({it,index})).filter(x=>x.it.status==='bought'&&x.it.deliveryDate&&!x.it.warehouseReceived);if(items.length<1)return;receiveWarehouseItems(r,items.map(x=>x.index));}
function updateWarehouseSelectedReceipt(rid){if(!(isAdmin()||can('warehouseReceive')))return;const r=procurement.find(x=>String(x.id)===String(rid));if(!r)return;const selected=[...document.querySelectorAll(`[data-warehouse-pick="${CSS.escape(String(rid))}"]:checked`)].map(x=>Number(x.dataset.warehouseI));if(!selected.length){alert('ابتدا اقلام موردنظر را انتخاب کن.');return}receiveWarehouseItems(r,selected)}
function setWarehouseMode(m){warehouseMode=m;if(m!=='received')warehouseArchiveView=false;document.querySelectorAll('[data-warehouse-mode]').forEach(b=>b.classList.toggle('active',b.dataset.warehouseMode===m));renderWarehouse()}
function toggleWarehouseArchive(){warehouseArchiveView=!warehouseArchiveView;renderWarehouse()}
function resetWarehouseArchiveSearch(){['warehouseArchiveFrom','warehouseArchiveTo','warehouseArchiveText'].forEach(id=>{const el=$(id);if(el)el.value=''});renderWarehouse()}
async function updateWarehouseReceipt(rid,index,received){if(!(isAdmin()||can('warehouseReceive'))||!received)return;const r=procurement.find(x=>String(x.id)===String(rid)),it=r?.items?.[index];if(!r||!it||it.status!=='bought'||!it.deliveryDate||it.warehouseReceived)return;if(!(await window.uiConfirm(`دریافت کالای «${it.name}» تأیید می‌شود؟`)))return;it.warehouseReceived=true;it.warehouseReceivedDate=today();it.warehouseReceivedTime=new Date().toLocaleTimeString('fa-IR',{hour:'2-digit',minute:'2-digit',hour12:false});save(PROC_K,procurement);renderWarehouse();if(isAdmin())renderProcurement()}
async function updateWarehouseRequestReceipt(rid,received){if(!(isAdmin()||can('warehouseReceive'))||!received)return;const r=procurement.find(x=>String(x.id)===String(rid));if(!r)return;const items=(r.items||[]).filter(it=>it.status==='bought'&&it.deliveryDate&&!it.warehouseReceived);if(items.length<1)return;if(!(await window.uiConfirm(items.length===1?`دریافت کالای درخواست #${fa(r.id)} تأیید می‌شود؟`:`دریافت همه ${fa(items.length)} قلمِ خریداری‌شده و دارای تاریخ تحویل در درخواست #${fa(r.id)} تأیید می‌شود؟`)))return;const dt=new Date(),tm=dt.toLocaleTimeString('fa-IR',{hour:'2-digit',minute:'2-digit',hour12:false});items.forEach(it=>{it.warehouseReceived=true;it.warehouseReceivedDate=today();it.warehouseReceivedTime=tm});save(PROC_K,procurement);renderWarehouse();if(isAdmin())renderProcurement()}
function beginPurchaseRegistration(rid,index){if(!(isAdmin()||can('supplyUpdate')||userHasNamedRole(current,'مسئول خرید')))return;const r=procurement.find(x=>String(x.id)===String(rid));if(!r)return;const indices=index===null?(r.items||[]).map((it,i)=>it.status==='pending'?i:-1).filter(i=>i>=0):[Number(index)];const chosen=indices.map(i=>({i,it:r.items[i]})).filter(x=>x.it&&x.it.status==='pending');if(!chosen.length){alert('قلمی برای خرید در این درخواست باقی نمانده است.');return}showPurchaseQtyDialog(r,chosen);}
function showPurchaseQtyDialog(r,chosen){document.getElementById('purchaseQtyModal')?.remove();const overlay=document.createElement('div');overlay.id='purchaseQtyModal';overlay.className='purchaseQtyModal';overlay.innerHTML=`<div class="purchaseQtyCard" role="dialog" aria-modal="true" aria-labelledby="purchaseQtyTitle"><h3 class="purchaseQtyTitle" id="purchaseQtyTitle">تعداد نهایی خرید</h3><p class="purchaseQtySub">برای هر کالا مشخص کن دقیقاً به تعداد درخواست خرید شده یا تعداد نهایی تغییر کرده است.</p>${chosen.map(({i,it})=>`<div class="purchaseQtyRow" data-qty-dialog-row="${i}"><div class="purchaseQtyName">${esc(it.name)}</div><div class="purchaseQtyMeta">تعداد درخواست: ${fa(it.qty)} ${esc(it.unit||'')}</div><div class="purchaseQtyChoices"><label><input type="radio" name="dialogQtyMode${i}" value="same" checked> مطابق درخواست</label><label><input type="radio" name="dialogQtyMode${i}" value="changed"> تغییر تعداد</label></div><div class="purchaseQtyInput" data-dialog-qty-input="${i}" hidden><input type="number" min="0.001" step="any" inputmode="decimal" data-dialog-final-qty="${i}" value="${esc(it.qty)}" aria-label="تعداد نهایی ${esc(it.name)}"><span style="font-size:10px;white-space:nowrap">${esc(it.unit||'واحد')}</span></div></div>`).join('')}<div class="purchaseQtyActions"><button type="button" class="purchaseQtyCancel" data-qty-cancel>انصراف</button><button type="button" class="purchaseQtyConfirm" data-qty-confirm>ادامه به ثبت خرید</button></div></div>`;document.body.appendChild(overlay);overlay.querySelectorAll('input[type="radio"]').forEach(el=>el.addEventListener('change',()=>{const i=el.name.replace('dialogQtyMode','');const input=overlay.querySelector(`[data-dialog-qty-input="${i}"]`);if(input)input.hidden=el.value!=='changed'}));overlay.querySelector('[data-qty-cancel]').onclick=()=>overlay.remove();overlay.onclick=e=>{if(e.target===overlay)overlay.remove()};overlay.querySelector('[data-qty-confirm]').onclick=()=>{const quantities={};for(const {i,it} of chosen){const changed=overlay.querySelector(`input[name="dialogQtyMode${i}"]:checked`)?.value==='changed';const val=changed?Number(overlay.querySelector(`[data-dialog-final-qty="${i}"]`)?.value):Number(it.qty);if(!Number.isFinite(val)||val<=0){alert(`تعداد نهایی «${it.name}» باید بیشتر از صفر باشد.`);return}quantities[i]=val}overlay.remove();startPurchaseRegistration(r.id,chosen.map(x=>x.i),quantities)};}
function startPurchaseRegistration(rid,indices,quantities={}){const r=procurement.find(x=>String(x.id)===String(rid));if(!r)return;const chosen=[];for(const i of indices){const it=r.items[i];if(!it||it.status!=='pending')continue;chosen.push({index:i,name:it.name,qty:it.qty,finalQty:Number(quantities[i]??it.qty),qtyChanged:Number(quantities[i]??it.qty)!==Number(it.qty),unit:it.unit||'',deliveryDate:it.deliveryDate||today(),deliveryDelayDays:Number(it.deliveryDelayDays||0)});}if(!chosen.length)return;forcedSupplyLink={requestId:r.id,mode:chosen.length===(r.items||[]).length?'whole':'items',items:chosen};go('add');setMode('purchase');renderSupplyLinkOptions();const sel=$('supplyLinkRequest');if(sel){sel.value=String(r.id);sel.disabled=true;renderSupplyLinkItems();}const linkBox=$('supplyLinkBox');if(linkBox){linkBox.classList.remove('hidden');linkBox.classList.add('autoLinked');const summary=linkBox.querySelector('.supplyLinkSummaryText small');if(summary)summary.textContent='اتصال خودکار انجام شده است';setSupplyLinkOpen(false);}const chosenSet=new Set(chosen.map(x=>Number(x.index)));if(chosen.length!==(r.items||[]).length){const modeRadio=document.querySelector('input[name="supplyLinkMode"][value="items"]');if(modeRadio)modeRadio.checked=true;document.querySelectorAll('[data-supply-link-item]').forEach(cb=>{cb.checked=chosenSet.has(Number(cb.dataset.supplyLinkItem))});if(typeof syncLinkedQtyRows==='function')syncLinkedQtyRows();}let auto=$('supplyLinkAutoStatus');if(!auto&&linkBox){auto=document.createElement('div');auto.id='supplyLinkAutoStatus';auto.className='supplyLinkHint supplyLinkForced';linkBox.parentNode.insertBefore(auto,linkBox);}if(auto){auto.classList.remove('hidden');auto.innerHTML=`اتصال خودکار به درخواست «${esc(r.title||r.description||chosen.map(x=>x.name).join('، '))}» · ${chosen.map(x=>`${esc(x.name)}: تعداد نهایی ${fa(x.finalQty)} ${esc(x.unit)}`).join('، ')}`;}if($('purchaseDeliveryDate'))$('purchaseDeliveryDate').value=chosen[0].deliveryDate||today();if($('purchaseDeliveryDelay'))$('purchaseDeliveryDelay').value=String(Number(chosen[0].deliveryDelayDays||0));updateAutoPurchaseDescription();renderProcurement();}
async function updateProcStatus(rid,index,status){if(!(isAdmin()||can('supplyUpdate')||userHasNamedRole(current,'مسئول خرید')))return;const r=procurement.find(x=>String(x.id)===String(rid));if(!r||!r.items[index])return;const item=r.items[index];if(status==='unavailable'){const reason=await window.uiPrompt('علت امکان خرید نبودن را بنویسید:','');if(reason===null)return;if(!reason.trim()){alert('لطفاً علت را بنویسید.');return}item.reason=reason.trim();item.deliveryDate='';item.deliveryDelayDays=0;item.unavailableDate=today();}else{const d=await window.uiPrompt('تاریخ اصلی تحویل به انبار را به شمسی وارد کنید (مثلاً 1405/07/20):',item.deliveryDate||today());if(d===null)return;const m=d.trim().match(/^(\d{4})\/(\d{1,2})\/(\d{1,2})$/);if(!m){alert('تاریخ را با قالب سال/ماه/روز وارد کنید؛ مثلاً 1405/07/20.');return}const y=Number(m[1]),mo=Number(m[2]),day=Number(m[3]);if(mo<1||mo>12||day<1||day>jalaliMonthDays(y,mo)){alert('تاریخ واردشده معتبر نیست.');return}const delayRaw=await window.uiPrompt('چند روز احتمال تأخیر در تحویل وجود دارد؟',String(item.deliveryDelayDays||0));if(delayRaw===null)return;const delay=Number(delayRaw.trim());if(!/^\d+$/.test(delayRaw.trim())||!Number.isSafeInteger(delay)||delay<0||delay>365){alert('تعداد روز تأخیر باید عددی بین ۰ تا ۳۶۵ باشد.');return}item.deliveryDate=`${y}/${String(mo).padStart(2,'0')}/${String(day).padStart(2,'0')}`;item.deliveryDelayDays=delay;item.reason='';}item.status=status;if(status==='bought'){item.buyerName=current?.name||'—';r.buyerName=item.buyerName;}save(PROC_K,procurement);renderProcurement();}
function roleNamesForFunds(){return userRoleIds(current).map(id=>roles.find(r=>String(r.id)===String(id))?.name||'')}
function canManageFunds(){return isAdmin()||can('fundManage')||roleNamesForFunds().some(n=>/صندوق/.test(n))}
function canUseFunds(){return isAdmin()||can('fundUse')||can('fundAllocate')||can('purchaseCreate')||roleNamesForFunds().some(n=>/خرید/.test(n))}
function canReturnDriverFunds(){return isAdmin()||can('fundReturn')||canManageFunds()||roleNamesForFunds().some(n=>/خرید|صندوق/.test(n))}
function canCloseFundDay(){return isAdmin()||can('fundCloseDay')||canManageFunds()}
function canCarryFund(){return isAdmin()||can('fundCarry')||canManageFunds()}
function canChargeCashbox(){return isAdmin()||can('cashboxCharge')||isPurchasingRole()}
function isPurchasingRole(){return roleNamesForFunds().some(n=>/خرید/.test(n))}
function isFundManagerRole(){return roleNamesForFunds().some(n=>/صندوق/.test(n))}
function applyDepositTypePermissions(){const sel=$('depositType');if(!sel)return;const purchaseOnly=!isAdmin()&&isPurchasingRole()&&!isFundManagerRole();const fundOnly=!isAdmin()&&isFundManagerRole()&&!isPurchasingRole();[...sel.options].forEach(o=>{o.hidden=(purchaseOnly&&o.value!=='cashbox')||(fundOnly&&o.value!=='driver')});if(purchaseOnly)sel.value='cashbox';else if(fundOnly)sel.value='driver';}
function fundUsed(f){return (Array.isArray(f&&f.allocations)?f.allocations:[]).reduce((a,x)=>a+Math.max(0,Number(x&&x.amount)||0),0)}
function fundReturned(f){return Math.max(0,Number(f&&f.returned)||0)}
function fundReturnMarked(f){if(!f)return false;const status=String(f.status||f.state||'').trim().toLowerCase().replace(/[\s-]+/g,'_');return fundReturned(f)>0||!!(f.returnedAt||f.returnDate||f.returnedToCashbox||f.returnedToCashBox||f.returnedToCash||f.returnedToFund||f.cashboxReturned||f.returnedToCashboxAt||f.returnedToCashboxDate||f.cashboxReturnAt||f.returned===true)||['returned','return','returned_to_cashbox','returned_to_cash','cashbox_returned','refunded','settled_return'].includes(status)}
function fundIdentity(f){if(!f)return '';if(f.id!==undefined&&f.id!==null&&String(f.id)!=='')return 'id:'+String(f.id);return 'legacy:'+String(f.date||'')+'|'+String(f.desc||f.driverName||'').trim().toLowerCase()+'|'+String(f.ref||f.reference||'').trim().toLowerCase()+'|'+String(Number(f.amount)||0)}
function fundBlockedByAnyRecord(f){if(!f)return true;const key=fundIdentity(f);if(!key)return true;return driverFunds.some(g=>g!==f&&fundIdentity(g)===key&&fundReturnMarked(g))}
function fundCarriedTarget(f){const c=f&&f.carriedTo;return c?dateKey(c):''}
function fundIsPendingRelative(f,day){const c=fundCarriedTarget(f);return !!c&&c>dateKey(day)}
function fundIsArrivedRelative(f,day){const c=fundCarriedTarget(f);return !!c&&c<=dateKey(day)}
function fundIsPendingCarry(f){return fundIsPendingRelative(f,today())}
function fundIsArrivedCarry(f){return fundIsArrivedRelative(f,today())}
function fundHomeDayOf(f,day){const c=fundCarriedTarget(f);const d=dateKey(f&&f.date||'');if(!c)return d;const t=dateKey(day);/* v271: واریزی منتقل‌شده فقط به روز مقصد تعلق دارد؛ قبلاً بعد از رسیدن، هر روز به «امروز» نسبت داده می‌شد و پس از تعیین تکلیف هم در فهرست می‌ماند. */return (t&&c<=t)?c:d}
function fundHomeDay(f){return fundHomeDayOf(f,today())}
function fundRemainingRaw(f){if(!f||fundReturnMarked(f)||fundBlockedByAnyRecord(f))return 0;const amount=Math.max(0,Number(f.amount)||0),used=fundUsed(f),returned=fundReturned(f),remaining=amount-used-returned;return Number.isFinite(remaining)&&remaining>0.000001?remaining:0}
function fundAvailable(f){const t=dateKey(today());if(fundHomeDayOf(f,today())!==t)return 0;if(fundIsPendingCarry(f))return 0;return fundRemainingRaw(f)}
/* v261: ماندهٔ قابل «انتقال به تنخواه» و «تفکیک» — واریزیِ منتقل‌شده به فردا هم با همان ماندهٔ دست‌نخورده قابل انتقال و تفکیک است. */
function fundTransferableAmount(f){if(!f)return 0;const t=dateKey(today());if(fundHomeDayOf(f,today())!==t)return 0;return fundRemainingRaw(f)}
/* v261: اگر کل ماندهٔ واریزیِ منتقل‌شده مصرف شود، چیزی برای فردا نمی‌ماند و نشان انتقال برداشته می‌شود. */
function fundClearCarryIfSettled(f){if(!f||!fundCarriedTarget(f))return;if(fundRemainingRaw(f)>0.000001)return;delete f.carriedTo;delete f.carriedFrom;delete f.carriedAt;delete f.carriedBy}
function fundEligibleForPurchase(f){return !!f&&fundAvailable(f)>0.000001&&!fundReturnMarked(f)&&!fundBlockedByAnyRecord(f)}
function cashboxAvailableBalance(){return (Array.isArray(txs)?txs:[]).reduce((s,x)=>s+balanceDeltaOf(x||{}),0)}
function txFundAllocationIds(x){const ids=new Set();if(!x)return ids;const add=v=>{if(v!==undefined&&v!==null&&String(v)!=='')ids.add(String(v))};add(x.driverFundAllocationId);if(Array.isArray(x.driverFundAllocationIds))x.driverFundAllocationIds.forEach(add);if(Array.isArray(x.driverFundUses))x.driverFundUses.forEach(u=>add(u&&u.allocationId));const st=(x.purchaseBasket&&Array.isArray(x.purchaseBasket.settlements))?x.purchaseBasket.settlements:[];st.forEach(s=>add(s&&s.allocationId));return ids}
function releaseTxFundAllocations(id,opts){const onlyNonBasket=!!(opts&&opts.onlyNonBasket);const tx=(id&&typeof id==='object')?id:((Array.isArray(txs)?txs:[]).find(t=>String(t.id)===String(id)));const key=String((tx&&tx.id!==undefined&&tx.id!==null)?tx.id:id);const ids=txFundAllocationIds(tx);const removed=[];(Array.isArray(driverFunds)?driverFunds:[]).forEach(f=>{if(!Array.isArray(f.allocations))return;const keep=[];f.allocations.forEach(a=>{if(!a)return;const byTx=(a.txId!==undefined&&a.txId!==null&&String(a.txId)!==''&&String(a.txId)===key);const byId=(a.id!==undefined&&a.id!==null&&ids.has(String(a.id)));if((byTx||byId)&&!(onlyNonBasket&&a.basket)){removed.push({fund:f,alloc:a});return}keep.push(a)});f.allocations=keep});return removed}
// v269: پاک‌سازی محافظه‌کارانهٔ تخصیص‌های بی‌صاحب. تخصیص‌های سبد هرگز حذف نمی‌شوند و
// تخصیص یک تراکنش تنها وقتی حذف می‌شود که خودِ تراکنش صریحاً حذف (tombstone) شده باشد؛
// پس یک دستگاه ناقص/کهنه نمی‌تواند تخصیص‌های معتبر صندوق را پاک کند.
function pruneOrphanFundAllocations(){
 const all=Array.isArray(txs)?txs:[];const txIds=new Set(all.map(t=>String(t&&t.id)));
 const refIds=new Set();all.forEach(t=>txFundAllocationIds(t).forEach(v=>refIds.add(v)));
 const txTomb=tombFor(loadDeletions(),TXK);
 let changed=false;
 (Array.isArray(driverFunds)?driverFunds:[]).forEach(f=>{
  if(!Array.isArray(f.allocations))return;
  const keep=f.allocations.filter(a=>{
   if(!a)return false;
   if(a.basket)return true;
   if(a.txId!==undefined&&a.txId!==null&&String(a.txId)!==''){
    const id=String(a.txId);
    if(txIds.has(id))return true;
    return !(txTomb&&txTomb[id]!=null);
   }
   if(a.id!==undefined&&a.id!==null&&refIds.has(String(a.id)))return true;
   return true;
  });
  if(keep.length!==f.allocations.length){f.allocations=keep;changed=true}
 });
 return changed;
}
// v269: بازسازی امنِ تسویه‌های سبد از روی تخصیص‌های باقی‌ماندهٔ واریزی کارت رانندگان.
// فقط تسویه‌هایی ساخته می‌شوند که تخصیص متناظرشان هنوز در صندوق موجود است؛ پس حذف عمدی
// (که هم ردیف تسویه و هم تخصیص را با هم پاک می‌کند) هرگز بازسازی نمی‌شود. این تابع
// خودتکرار (idempotent) است و اجرای دوباره‌اش تغییری ایجاد نمی‌کند.
function reconcileBasketSettlements(){
 if(!Array.isArray(txs)||!Array.isArray(driverFunds))return false;
 let changed=false;
 txs.forEach(t=>{
  if(!t||t.deposit)return;const b=t.purchaseBasket;if(!b)return;
  const surviving=[];
  driverFunds.forEach(f=>{
   if(!f||!Array.isArray(f.allocations))return;
   f.allocations.forEach(a=>{
    if(!a||!a.basket)return;
    if(a.txId===undefined||a.txId===null||String(a.txId)==='')return;
    if(String(a.txId)!==String(t.id))return;
    surviving.push({fund:f,alloc:a});
   });
  });
  if(!surviving.length)return;
  const sArr=Array.isArray(b.settlements)?b.settlements:(b.settlements=[]);
  const uArr=Array.isArray(t.driverFundUses)?t.driverFundUses:(t.driverFundUses=[]);
  const haveS=new Set(sArr.map(s=>s&&s.allocationId).filter(v=>v!==undefined&&v!==null&&String(v)!=='').map(String));
  const freeUse=uArr.map((u,i)=>i);
  let added=false;
  surviving.forEach(({fund,alloc})=>{
   const amt=Math.max(0,Number(alloc.amount)||0);
   const aid=alloc.id;
   if(!(aid!==undefined&&aid!==null&&String(aid)!==''&&haveS.has(String(aid)))){
    sArr.push({fundId:fund.id,allocationId:alloc.id,amount:amt,date:alloc.date||today(),desc:alloc.desc||fund.desc||'کارت رانندگان',fundDate:fund.date||'',by:alloc.by||''});
    if(aid!==undefined&&aid!==null)haveS.add(String(aid));
    added=true;
   }
   const mi=freeUse.findIndex(i=>{const u=uArr[i];return u&&u.basket&&String(u.fundId)===String(fund.id)&&Math.abs((Number(u.amount)||0)-amt)<0.000001});
   if(mi>=0)freeUse.splice(mi,1);
   else{uArr.push({fundId:fund.id,amount:amt,desc:alloc.desc||fund.desc||'کارت رانندگان',date:alloc.date||today(),basket:true});added=true}
  });
  if(added){
   const amt=Math.max(0,Number(b.amount)||0);
   const settled=sArr.reduce((s,x)=>s+Math.max(0,Number(x&&x.amount)||0),0);
   b.remaining=Math.max(0,amt-settled);
   if(b.remaining<=0.000001&&!b.settledDate)b.settledDate=today();
   changed=true;
  }
  if(uArr.length){
   const sum=uArr.reduce((s,u)=>s+Math.max(0,Number(u&&u.amount)||0),0);
   if(sum>(Number(t.purchaseDriver)||0)+0.000001){t.purchaseDriver=sum;changed=true}
  }
 });
 return changed;
}
function fundOwnAllocations(f){if(!f||!Array.isArray(f.allocations)||editingId===undefined||editingId===null)return 0;return f.allocations.filter(a=>a&&!a.basket&&String(a.txId)===String(editingId)).reduce((s,a)=>s+Math.max(0,Number(a.amount)||0),0)}
function fundAvailableForEdit(f){return fundAvailable(f)+fundOwnAllocations(f)}
function fundSelectableForPurchase(f){if(!f)return false;if(fundReturnMarked(f)||fundBlockedByAnyRecord(f))return false;return fundEligibleForPurchase(f)||fundOwnAllocations(f)>0.000001}
function saveFunds(){save(FUND_K,driverFunds);renderDriverFunds();if(typeof renderDashboardStats==='function')renderDashboardStats();if(typeof renderPurchaseFundOptions==='function')renderPurchaseFundOptions();if(typeof renderAll==='function')renderAll()}
function fundDayStats(day){const key=dateKey(day)||String(day||'');const closure=driverFundDayClosures[String(day)]||driverFundDayClosures[key]||null;const arr=driverFunds.filter(f=>fundHomeDayOf(f,day)===key);const total=arr.filter(f=>!fundIsArrivedRelative(f,day)).reduce((a,f)=>a+Math.max(0,Number(f.amount)||0),0);const used=arr.reduce((a,f)=>a+fundUsed(f),0);const returned=arr.reduce((a,f)=>a+fundReturned(f),0);const remaining=arr.filter(f=>!fundIsPendingRelative(f,day)).reduce((a,f)=>a+fundRemainingRaw(f),0);const carriedIn=arr.filter(f=>fundIsArrivedRelative(f,day)).length;/* v269: برای روزهای بسته‌شده، جمع‌بندی ذخیره‌شدهٔ همان روز مرجع است تا نمایش «ماندهٔ باز» نادرست نشود. */if(closure){const pick=(v,fb)=>{const n=Number(v);return Number.isFinite(n)?n:fb};return {day,arr,count:pick(closure.count,arr.length),total:pick(closure.total,total),used:pick(closure.used,used),returned:pick(closure.returned,returned),remaining:pick(closure.remaining,0),carriedIn,closed:true,closure}}return {day,arr,count:arr.length,total,used,returned,remaining,carriedIn,closed:false,closure:null}}
function renderFundDaily(){const date=today(),stats=fundDayStats(date),closure=fundDayClosureOf(date),status=$('fundDailyStatus'),hint=$('fundDailyHint'),closeBtn=$('closeFundDay');$('fundDailyDate').textContent='تاریخ: '+date; $('fundDailyStats').innerHTML=`<div><small>تعداد واریزی</small><b>${fa(stats.count)}</b></div><div><small>جمع واریزی</small><b>${money(stats.total)} ریال</b></div><div><small>تعیین‌تکلیف‌شده</small><b>${money(stats.used+stats.returned)} ریال</b></div><div><small>مانده باز</small><b>${money(stats.remaining)} ریال</b></div>`;status.textContent=stats.closed?(closure?.auto?'بسته‌شده (تعطیلی جمعه)':'پرونده بسته شده'):'در انتظار تعیین تکلیف';status.classList.toggle('done',stats.closed);status.classList.toggle('pending',!stats.closed);closeBtn.disabled=stats.closed||stats.count===0||stats.remaining>0||!canCloseFundDay();closeBtn.textContent=stats.closed?'پرونده بسته شد':'بستن پرونده امروز';hint.textContent=stats.closed?(closure?.auto?'در روزهای جمعه پرونده روز بصورت خودکار بسته می شود':'جمع‌بندی این روز ثبت شده است.'):stats.count===0?'برای امروز هنوز واریزی ثبت نشده است.':stats.remaining>0?'برای بستن پرونده، ابتدا ماندهٔ تمام واریزی‌های امروز را با مصرف در خرید، انتقال به تنخواه یا برگشت کامل به صندوق تعیین تکلیف کن.':'همهٔ واریزی‌های امروز تعیین تکلیف شده‌اند؛ می‌توانی پرونده را ببندی.';renderFundHistory();renderFundReport()}
function renderFundHistory(){const box=$('fundDailyHistory');if(!box||box.classList.contains('hidden'))return;const input=$('fundHistoryDate'),out=$('fundHistorySelected');if(!input||!out)return;const available=[...new Set([...driverFunds.map(f=>String(f.date||'')),...Object.keys(driverFundDayClosures)])].filter(Boolean).sort((a,b)=>b.localeCompare(a));if(!input.value)input.value=available.find(d=>d!==today())||today();const d=input.value,x=fundDayStats(d);const depHtml=(x.arr&&x.arr.length)?('<button type="button" class="v274DepToggle" data-v274-dep-toggle="1"><span class="v274DepToggleTxt">لیست واریزی‌های این روز</span><span class="v274DepChev" aria-hidden="true">▾</span></button><div class="v274DepList hidden" data-v274-dep-list="1">'+x.arr.map(f=>{const rem=fundRemainingRaw(f),ret=fundReturnMarked(f);const st=ret?'برگشت به صندوق':rem>0.000001?'قابل استفاده':'تسویه‌شده';return '<div class="v274DepItem"><div class="v274DepItemMain"><b>'+esc(f.desc||'واریزی کارت رانندگان')+'</b><small>'+esc(f.ref||'بدون شماره پیگیری')+(f.createdBy?' · '+esc(f.createdBy):'')+'</small></div><div class="v274DepItemSide"><span class="v274DepAmt">'+money(f.amount)+'</span><span class="v274DepTag">'+st+'</span></div></div>'}).join('')+'</div>'):'';out.innerHTML=`<div class="fundHistoryRow"><div class="fundHistoryTop"><b>${esc(d)}</b><span class="statusPill ${x.closed?'done':'pending'}">${x.closed?'بسته‌شده':x.count===0?'بدون واریزی':x.remaining>0?'باز':'آماده بستن'}</span></div><div class="fundHistoryNums"><span>تعداد واریزی: <b>${fa(x.count)}</b></span><span>جمع واریزی: <b>${money(x.total)} ریال</b></span><span>تعیین‌تکلیف‌شده: <b>${money(x.used+x.returned)} ریال</b></span><span>ماندهٔ باز: <b>${money(x.remaining)} ریال</b></span></div><div class="fundMeta">${x.closed?'پرونده این روز بسته شده است.':x.count===0?'برای این تاریخ واریزی ثبت نشده است.':x.remaining>0?'هنوز همه مبالغ تعیین‌تکلیف نشده‌اند.':'همه مبالغ تعیین‌تکلیف شده‌اند.'}</div>${depHtml}${!x.closed&&x.count>0&&x.remaining===0?`<button type="button" class="outline fundHistoryClose" data-close-fund-day="${esc(d)}">بستن پرونده این روز</button>`:''}</div>`}
async function closeDriverFundDay(day=today()){if(!canCloseFundDay())return;const x=fundDayStats(day);if(x.closed){alert('پرونده امروز قبلاً بسته شده است.');return}if(!x.count){alert('برای امروز واریزی ثبت نشده است.');return}if(x.remaining>0){alert('پرونده قابل بستن نیست؛ هنوز از واریزی‌های امروز '+money(x.remaining)+' '+currencyUnit()+' مانده تعیین‌تکلیف‌نشده وجود دارد.');return}if(!(await window.uiConfirm('پرونده واریزی‌های روز '+day+' با جمع '+money(x.total)+' '+currencyUnit()+' بسته شود؟ پس از بستن، این روز در سابقه روزهای گذشته ثبت می‌شود.')))return;driverFundDayClosures[day]={date:day,closedAt:nowParts().iso,closedBy:current?.name||'',count:x.count,total:x.total,used:x.used,returned:x.returned,remaining:x.remaining};save(FUND_DAY_CLOSE_K,driverFundDayClosures);renderFundDaily();alert('پرونده روزانه بسته شد.')}
// v210: بستن خودکار پروندهٔ روزهای جمعه + یادآوری ساعت ۱۵ برای مدیر صندوق
const FUND_REMINDER_HOUR=15;
function fundDayClosureOf(day){const d=String(day||'');return driverFundDayClosures[d]||driverFundDayClosures[dateKey(d)]||null}
function isFridayJalali(day){return jalaliWeekday(day||today())==='جمعه'}
/* v278: مقصد انتقال واریزی کارت رانندگان به روز بعد — اگر روز بعد جمعه باشد (تعطیل و بسته‌شدن خودکار پرونده) انتقال به شنبه می‌رود. */
function fundCarryTargetDay(){let d=addJalaliDays(today(),1);if(d&&isFridayJalali(d))d=addJalaliDays(today(),2);return d}
/* v278: نام روزِ مقصد برای متن پیام‌ها — اگر مقصد همان «فردا» باشد «فردا» وگرنه نام روز (مثلاً شنبه). */
function fundCarryDayLabel(target){const t=dateKey(target||fundCarryTargetDay());if(!t)return 'فردا';if(t===dateKey(addJalaliDays(today(),1)))return 'فردا';return jalaliWeekday(t.slice(0,4)+'/'+t.slice(4,6)+'/'+t.slice(6,8))||'فردا'}
function isFundDayManager(){return isAdmin()||canCloseFundDay()}
function fundAutoCloseFriday(day){
 const d=day||today();
 if(!isFridayJalali(d))return false;
 const x=fundDayStats(d);
 if(x.closed)return false;
 if(x.remaining>0)return false;
 driverFundDayClosures[String(d)]={date:d,closedAt:nowParts().iso,closedBy:'سیستم (تعطیلی جمعه)',auto:true,count:x.count,total:x.total,used:x.used,returned:x.returned,remaining:x.remaining};
 save(FUND_DAY_CLOSE_K,driverFundDayClosures);
 return true;
}
let fundFridayCheckedDate='';
function autoCloseFridayFiles(){
 let changed=false;
 const t=today();
 if(isFridayJalali(t)&&fundAutoCloseFriday(t))changed=true;
 if(fundFridayCheckedDate!==t){
  fundFridayCheckedDate=t;
  let d=t;
  for(let i=0;i<60;i++){d=addJalaliDays(d,-1);if(!d)break;if(isFridayJalali(d)&&fundAutoCloseFriday(d))changed=true}
 }
 return changed;
}
function fundDayReminderDue(){
 if(!current||!isFundDayManager())return false;
 const t=today();
 if(isFridayJalali(t))return false;
 if(new Date().getHours()<FUND_REMINDER_HOUR)return false;
 const x=fundDayStats(t);
 return !x.closed&&x.count>0;
}
function renderFundDayBanner(){const el=$('fundDayBanner');if(!el)return;const show=!!current&&fundDayReminderDue();el.classList.toggle('hidden',!show)}
function runFundDayAutomation(){
 try{
  if(!current)return;
  if(isFundDayManager()&&autoCloseFridayFiles()){try{renderDriverFunds()}catch(_){}}
  renderFundDayBanner();
 }catch(_){}
}
window.__runFundDayAutomation=runFundDayAutomation;
window.__sbFundsApi={list:()=>driverFunds,homeOf:(f)=>fundHomeDay(f),target:(f)=>fundCarriedTarget(f),targetLabel:(f)=>fundCarryDayLabel(fundCarriedTarget(f)),pending:(f)=>fundIsPendingCarry(f),arrived:(f)=>fundIsArrivedCarry(f),avail:(f)=>fundAvailable(f),closed:(f)=>{const d=f&&f.date||'';return !!(driverFundDayClosures[String(d)]||driverFundDayClosures[dateKey(d)])},untouched:(f)=>!(Array.isArray(f&&f.allocations)&&f.allocations.length)&&fundUsed(f)<=0&&fundReturned(f)<=0,marked:(f)=>fundReturnMarked(f),canManage:()=>canManageFunds(),canCarry:()=>canCarryFund(),tomorrow:()=>addJalaliDays(today(),1),toggle:async(id)=>{const f=driverFunds.find(x=>String(x.id)===String(id));if(!f)return false;if(fundReturnMarked(f))return false;if(fundIsArrivedCarry(f))return false;if(!fundIsPendingCarry(f)){const d=f.date||'';if(driverFundDayClosures[String(d)]||driverFundDayClosures[dateKey(d)])return false}if(!(Array.isArray(f.allocations)&&f.allocations.length)&&fundUsed(f)<=0&&fundReturned(f)<=0){}else return false;const undo=fundIsPendingCarry(f),label=String(f.desc||'واریزی کارت رانندگان');let ok=true;try{ok=await window.uiConfirm(undo?'انتقال به فردا برای «'+label+'» لغو شود و این واریزی دوباره امروز قابل استفاده باشد؟':'واریزی «'+label+'» به '+fundCarryDayLabel()+' منتقل شود؟ امروز قابل استفاده نیست و '+fundCarryDayLabel()+' در فهرست همان روز نمایش داده می‌شود.')}catch(_){ok=false}if(!ok)return false;if(undo){delete f.carriedTo;delete f.carriedFrom;delete f.carriedAt;delete f.carriedBy;f.editedBy=current?.name||'';f.editedAt=new Date().toISOString()}else{f.carriedFrom=f.carriedFrom||dateKey(f.date||'');f.carriedTo=fundCarryTargetDay();f.carriedAt=new Date().toISOString();f.carriedBy=current?.name||''}saveFunds();if(supabase&&cloudUser)pushCloudState().catch(()=>{});try{alert(undo?'انتقال به فردا لغو شد؛ این واریزی دوباره امروز قابل استفاده است.':'این واریزی به '+fundCarryDayLabel()+' منتقل شد و '+fundCarryDayLabel()+' در فهرست همان روز نمایش داده می‌شود.')}catch(_){}return true}};
function renderDriverFunds(){const cashboxPanel=$('cashboxRechargePanel');if(cashboxPanel)cashboxPanel.classList.toggle('hidden',mode!=='deposit'||!(canChargeCashbox()));const panel=$('driverFundsPanel');if(!panel)return;panel.classList.toggle('hidden',mode!=='deposit'||!(canManageFunds()||canUseFunds()||can('fundView')));if($('fundDraftList')&&!$('fundDraftList').children.length)renderFundDraft();panel.classList.toggle('hidden',mode!=='deposit'||!(canManageFunds()||canUseFunds()||can('fundView')));$('cashboxFundTools').classList.toggle('hidden',!canManageFunds());const box=$('driverFundsList');if(!box)return;renderFundDaily();renderPurchaseBaskets();const todayKey=dateKey(today());const arr=driverFunds.filter(f=>fundHomeDayOf(f,today())===todayKey).slice().sort((a,b)=>{const aa=fundAvailable(a)>0?1:0,bb=fundAvailable(b)>0?1:0;return bb-aa||String(b.date||'').localeCompare(String(a.date||''))||Number(b.id||0)-Number(a.id||0)});box.innerHTML=arr.length?arr.map(f=>{const used=fundUsed(f),ret=fundReturned(f),avail=fundAvailable(f),transAvail=fundTransferableAmount(f);return `<div class="fundCard" data-fund-id="${esc(f.id)}"><div class="fundTop"><div><b>${esc(f.desc||'واریزی کارت رانندگان')}</b><div class="fundMeta">${esc(f.date||'')} · ${esc(f.ref||'بدون شماره پیگیری')}<br>ثبت‌کننده: ${esc(f.createdBy||'')}${f.editedBy?`<br><span class="fundEditMeta">ویرایش‌کننده: ${esc(f.editedBy)}</span>`:''}</div></div><span class="statusPill ${fundReturnMarked(f)?'returned':avail?'pending':'done'}">${fundReturnMarked(f)?'برگشت به صندوق':avail?'قابل استفاده':'تسویه‌شده'}</span></div><div class="fundNums"><div><small>مبلغ اولیه</small><b>${money(f.amount)} ریال</b></div><div><small>مصرف‌شده</small><b>${money(used)} ریال</b></div><div><small>مانده</small><b>${money(avail)} ریال</b></div></div>${(f.allocations||[]).length?`<div class="fundMeta">${f.allocations.map(a=>a.kind==='purchase'?`• مصرف در خرید — ${money(a.amount)} ریال${a.desc?' · '+esc(String(a.desc).replace(/^مصرف در خرید[:：]?\s*/,'')):''}`:a.kind==='withdraw'?`• برداشت — ${money(a.amount)} ریال${a.desc?' · '+esc(String(a.desc).replace(/^برداشت[:：]?\s*/,'')):''}`:`• ${esc(a.date||'')} — ${esc('انتقال به تنخواه')}: ${money(a.amount)} ریال${a.desc?' · '+esc(a.desc):''}`).join('<br>')}</div>`:''}${ret?`<div class="fundMeta fundReturnedNote">برگشت به صندوق: ${money(ret)} ریال</div>`:''}<div class="fundActions fundCardActions">${fundReturnMarked(f)?(canReturnDriverFunds()&&!driverFundDayClosures[String(f.date||'')]&&!driverFundDayClosures[dateKey(f.date||'')]?`<button class="fundIconAction fundUndoReturnAction" type="button" data-fund-undo-return="${esc(f.id)}" aria-label="برگرداندن واریزی به حالت قابل استفاده" title="لغو برگشت به صندوق"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 11a9 9 0 1 1 2.6 6.4"/><path d="M3 4v7h7"/></svg></button>`:''):(canManageFunds()&&!fundCarriedTarget(f)&&!(f.allocations||[]).length&&used<=0&&ret<=0?`<button class="fundIconAction fundEditAction" type="button" data-fund-edit="${esc(f.id)}" aria-label="ویرایش واریزی ${esc(f.desc||'')}" title="ویرایش"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L8 18l-4 1 1-4Z"/></svg></button><button class="fundIconAction fundDeleteAction" type="button" data-fund-delete="${esc(f.id)}" aria-label="حذف واریزی ${esc(f.desc||'')}" title="حذف"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 6h18"/><path d="M8 6V4h8v2"/><path d="m19 6-1 14H6L5 6"/><path d="M10 10v6M14 10v6"/></svg></button>`:'')}${canReturnDriverFunds()&&!driverFundDayClosures[String(f.date||'')]&&!driverFundDayClosures[dateKey(f.date||'')]&&avail>0&&!(f.allocations||[]).length&&!ret&&avail===Number(f.amount||0)?`<button class="outline" type="button" data-fund-return="${esc(f.id)}">برگشت مانده به صندوق</button>`:''}${(!fundReturnMarked(f)&&!fundIsPendingCarry(f)&&!driverFundDayClosures[String(f.date||'')]&&!driverFundDayClosures[dateKey(f.date||'')])?`${(transAvail>0&&canUseFunds())?`<button class="fundIconAction fundTransferAction" type="button" data-fund-transfer="${esc(f.id)}" aria-label="انتقال به تنخواه" title="انتقال به تنخواه"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3v9"/><path d="m8 8 4 4 4-4"/><path d="M5 15v4a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1v-4"/></svg></button>`:''}${(transAvail>0&&can('fundSplit'))?`<button class="fundIconAction fundSplitAction" type="button" data-fund-split="${esc(f.id)}" aria-label="تفکیک واریزی" title="تفکیک واریزی"><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="6" cy="6" r="3"/><circle cx="6" cy="18" r="3"/><path d="M20 4 8.12 15.88"/><path d="M14.47 14.48 20 20"/><path d="M8.12 8.12 12 12"/></svg></button>`:''}`:''}</div></div>`}).join(''):'<div class="empty">امروز هنوز واریزی کارت رانندگان ثبت نشده است.</div>'}
function cashboxDraftHtml(item,i){const src=item.source==='driver'?'driver':'cashbox';const uses=Array.isArray(item.fundUses)?item.fundUses:[];const usesTotal=uses.reduce((a,u)=>a+Math.max(0,Number(u.amount)||0),0);const picks=uses.map(u=>{const f=driverFunds.find(x=>String(x.id)===String(u.fundId));return (f?(f.desc||'واریزی کارت رانندگان'):'واریزی حذف‌شده')}).join(' ، ');return `<div class="requestItem" data-cashbox-draft="${i}"><div class="requestItemTop"><span class="requestItemNo">شارژ تنخواه ${i+1}</span></div><div class="twocol"><div><label class="flabel">تاریخ شمسی</label><div class="datePickWrap"><input class="finput jalaliInput" data-cashbox-prop="date" value="${esc(item.date||today())}" readonly><button class="calendarBtn" type="button" data-open-cashbox-date="1">▣</button></div></div><div><label class="flabel">منبع شارژ</label><select class="select" data-cashbox-prop="source" aria-label="منبع شارژ تنخواه"><option value="cashbox"${src==='cashbox'?' selected':''}>نقد</option><option value="driver"${src==='driver'?' selected':''}>از واریزی کارت رانندگان</option></select></div></div>${src==='driver'?`<div class="cashboxDriverPick"><div class="cashboxDriverPickTop">${uses.length?`<span class="cashboxPickNames">انتخاب‌شده: ${esc(picks)}</span>`:'<span class="cashboxPickNames cashboxPickEmpty">هنوز واریزی‌ای انتخاب نشده است</span>'}<button type="button" class="outline cashboxPickBtn" data-cashbox-pick="${i}">انتخاب واریزی‌ها</button></div><div class="cashboxPickTotal">مبلغ شارژ: <b>${money(usesTotal)} ${currencyUnit()}</b></div></div>`:`<label class="flabel">مبلغ (ریال)</label><input class="finput moneyInput" data-cashbox-prop="amount" inputmode="numeric" value="${esc(item.amount||'')}" placeholder="50,000,000">`}<label class="flabel">شرح شارژ تنخواه</label><input class="finput" data-cashbox-prop="desc" value="${esc(item.desc||'')}" placeholder="شارژ تنخواه"></div>`}
let cashboxDraft=[{date:today(),amount:'',desc:'شارژ تنخواه'}];
function renderCashboxDraft(){const box=$('cashboxDraftList');if(!box)return;box.innerHTML=cashboxDraft.map(cashboxDraftHtml).join('');box.querySelectorAll('.moneyInput').forEach(el=>{el.value=el.value?fa(num(el.value)):''})}
function setCashboxDraftOpen(open){const form=$('cashboxDraftForm'),btn=$('toggleCashboxDraft');if(!form||!btn)return;animateProcPanel(form,open);btn.textContent=open?'×':'＋';btn.classList.toggle('is-open',open);btn.setAttribute('aria-label',open?'بستن فرم شارژ تنخواه':'ثبت شارژ تنخواه');btn.setAttribute('aria-expanded',open?'true':'false');if(open){if(!cashboxDraft.length)cashboxDraft=[{date:today(),amount:'',desc:'شارژ تنخواه'}];renderCashboxDraft()}}
function clearCashboxDraft(){cashboxDraft=[{date:today(),amount:'',desc:'شارژ تنخواه'}];renderCashboxDraft()}
function saveCashboxDraft(){if(!canChargeCashbox()){alert('ثبت شارژ تنخواه برای این سمت مجاز نیست.');return}const rows=cashboxDraft.map(x=>({...x,amount:num(x.amount)}));if(!rows.length){alert('حداقل یک ردیف شارژ تنخواه لازم است.');return}for(const x of rows){if(!String(x.date||'').trim()){alert('برای همهٔ ردیف‌ها تاریخ معتبر وارد کنید.');return}if(x.source==='driver'){const uses=(Array.isArray(x.fundUses)?x.fundUses:[]).filter(u=>Number(u.amount)>0);if(!uses.length){alert('برای شارژ از واریزی کارت رانندگان، ابتدا مبلغ هر واریزی را انتخاب کن.');return}let total=0;for(const u of uses){const f=driverFunds.find(g=>String(g.id)===String(u.fundId));if(!f||!fundEligibleForPurchase(f)||Number(u.amount)>fundAvailable(f)+0.000001){alert('مبلغ انتخاب‌شده از واریزی‌های کارت رانندگان بیشتر از ماندهٔ قابل استفادهٔ آن است یا آن واریزی دیگر قابل استفاده نیست.');renderDriverFunds();return}total+=Number(u.amount)}if(total<=0){alert('مبلغ شارژ از واریزی کارت رانندگان معتبر نیست.');return}x.amount=total}else if(!(x.amount>0)){alert('برای همهٔ ردیف‌ها مبلغ معتبر وارد کنید.');return}}
for(const x of rows){const txId=Date.now()+Math.floor(Math.random()*999999);if(x.source==='driver'){const uses=(x.fundUses||[]).filter(u=>Number(u.amount)>0);const allocIds=[];for(const u of uses){const f=driverFunds.find(g=>String(g.id)===String(u.fundId));if(!f)continue;const alloc={id:'fa_'+txId+'_'+Math.floor(Math.random()*9999),date:String(x.date||today()).trim(),amount:Number(u.amount),kind:'cashbox',desc:String(x.desc||'').trim()||'انتقال به تنخواه',by:current?.name||'',txId};f.allocations=f.allocations||[];f.allocations.push(alloc);allocIds.push(alloc.id)}txs.push({id:txId,date:String(x.date||today()).trim(),desc:String(x.desc||'').trim()||'شارژ تنخواه از واریزی کارت رانندگان',deposit:x.amount,depositType:'cashbox',purchase:0,freight:0,purchaseSource:'',freightSource:'',purchaseCash:0,purchaseDriver:0,freightCash:0,freightDriver:0,driverFundKind:'cashbox',driverFundAllocationIds:allocIds})}else{txs.push({id:txId,date:String(x.date||today()).trim(),desc:String(x.desc||'').trim()||'شارژ تنخواه',deposit:x.amount,depositType:'cashbox',purchase:0,freight:0,purchaseSource:'',freightSource:'',purchaseCash:0,purchaseDriver:0,freightCash:0,freightDriver:0})}}
save(FUND_K,driverFunds);save(TXK,txs);clearCashboxDraft();setCashboxDraftOpen(false);try{renderAll()}catch(_e){console.error(_e)}try{renderDriverFunds()}catch(_e2){}alert(`${rows.length} شارژ تنخواه ثبت شد.`)}
function addCashboxDraftEvents(){const box=$('cashboxDraftList');if(!box)return;box.oninput=e=>{const row=e.target.closest('[data-cashbox-draft]'),field=e.target.closest('[data-cashbox-prop]');if(!row||!field)return;const it=cashboxDraft[Number(row.dataset.cashboxDraft)];if(!it)return;it[field.dataset.cashboxProp]=field.value};box.addEventListener('change',e=>{const sel=e.target.closest('[data-cashbox-prop="source"]');if(!sel)return;const row=sel.closest('[data-cashbox-draft]');if(!row)return;const it=cashboxDraft[Number(row.dataset.cashboxDraft)];if(!it)return;it.source=sel.value;if(it.source!=='driver'){it.fundUses=[];it.amount='';}renderCashboxDraft()});box.onclick=e=>{const cal=e.target.closest('[data-open-cashbox-date]');if(cal){const inp=cal.parentElement.querySelector('.jalaliInput');if(inp)openJalaliPicker(inp);return}const pick=e.target.closest('[data-cashbox-pick]');if(pick){const it=cashboxDraft[Number(pick.dataset.cashboxPick)];if(!it)return;openFundPicker(it.fundUses||[],uses=>{it.fundUses=uses;it.amount='';renderCashboxDraft()});return}}}
function fundDraftHtml(item,i){return `<div class="requestItem fundDraftItem" data-fund-draft="${i}"><div class="requestItemTop"><span class="requestItemNo">واریزی جدید ${i+1}</span></div><div class="twocol"><div><label class="flabel">تاریخ شمسی</label><div class="datePickWrap"><input class="finput jalaliInput" data-fund-prop="date" value="${esc(item.date||today())}" readonly placeholder="انتخاب تاریخ"><button class="calendarBtn" type="button" data-open-fund-date="1">▣</button></div></div><div><label class="flabel">مبلغ (ریال)</label><input class="finput moneyInput" data-fund-prop="amount" inputmode="numeric" value="${esc(item.amount||'')}" placeholder="100,000,000"></div></div><label class="flabel">شماره پیگیری / شناسه</label><input class="finput" data-fund-prop="ref" value="${esc(item.ref||'')}" placeholder="اختیاری"><label class="flabel">نام راننده</label><input class="finput" data-fund-prop="desc" value="${esc(item.desc||'')}" placeholder="نام راننده"></div>`}
let fundDraft=[{date:today(),amount:'',ref:'',desc:''}];
function renderFundDraft(){const box=$('fundDraftList');if(!box)return;box.innerHTML=fundDraft.map(fundDraftHtml).join('');box.querySelectorAll('.moneyInput').forEach(el=>{el.value=el.value?fa(num(el.value)):''})}
function addFundDraft(){fundDraft.push({date:today(),amount:'',ref:'',desc:''});renderFundDraft()}
function setFundDraftOpen(open){const form=$('fundDraftForm'),btn=$('addFundDraft');if(!form||!btn)return;animateProcPanel(form,open);btn.textContent=open?'×':'＋';btn.classList.toggle('is-open',open);btn.setAttribute('aria-label',open?'بستن فرم واریزی':'افزودن واریزی');btn.setAttribute('aria-expanded',open?'true':'false');if(open){if(!fundDraft.length)fundDraft=[{date:today(),amount:'',ref:'',desc:''}];renderFundDraft()}}
function clearFundDraft(){fundDraft=[{date:today(),amount:'',ref:'',desc:''}];renderFundDraft()}
function addFundDraftEvents(){const box=$('fundDraftList');if(!box)return;box.oninput=e=>{const row=e.target.closest('[data-fund-draft]'),field=e.target.closest('[data-fund-prop]');if(!row||!field)return;fundDraft[Number(row.dataset.fundDraft)][field.dataset.fundProp]=field.value};box.onclick=e=>{const rem=e.target.closest('[data-remove-fund-draft]');if(rem){fundDraft.splice(Number(rem.dataset.removeFundDraft),1);if(!fundDraft.length)fundDraft.push({date:today(),amount:'',ref:'',desc:''});renderFundDraft();return}const cal=e.target.closest('[data-open-fund-date]');if(cal){const inp=cal.parentElement.querySelector('.jalaliInput');if(inp)openJalaliPicker(inp)}}}
function addDriverFund(){if(!canManageFunds())return;const valid=fundDraft.map((x,i)=>({...x,i,amount:num(x.amount)}));const bad=valid.find(x=>x.amount<=0||!x.date);if(bad){alert('لطفاً تاریخ و مبلغ معتبر را برای همه واریزی‌ها وارد کنید.');return}for(const x of valid){driverFunds.push({id:'df_'+Date.now()+'_'+Math.random().toString(36).slice(2,7),date:String(x.date||today()).trim(),amount:x.amount,ref:String(x.ref||'').trim(),desc:String(x.desc||'').trim()||'واریزی کارت رانندگان',createdBy:current?.name||'',allocations:[],returned:0})}saveFunds();clearFundDraft();alert(`${valid.length} واریزی در فهرست صندوق ثبت شد و هنوز وارد گردش حساب نشده است.`)}
function saveFundAllocation(id){if(!canUseFunds())return;const f=driverFunds.find(x=>String(x.id)===String(id));if(!f)return;if(!fundEligibleForPurchase(f)){alert('این واریزی برگشت داده شده یا پرونده روز گذشته آن بسته شده و دیگر قابل استفاده نیست.');renderAll();return}const amount=num(document.querySelector(`[data-fund-amount="${CSS.escape(String(id))}"]`)?.value);const kind=document.querySelector(`[data-fund-kind="${CSS.escape(String(id))}"]`)?.value||'purchase';const desc=document.querySelector(`[data-fund-desc="${CSS.escape(String(id))}"]`)?.value.trim()|| (kind==='cashbox'?'انتقال کارت رانندگان به تنخواه':'مصرف واریزی کارت رانندگان در خرید');if(amount<=0||amount>fundAvailable(f)){alert('مبلغ باید بیشتر از صفر و حداکثر برابر مانده قابل تخصیص باشد.');return}const dt=today(),txId=Date.now()+Math.floor(Math.random()*999),allocation={id:'fa_'+Date.now(),date:dt,amount,kind,desc,by:current?.name||'',txId};f.allocations=f.allocations||[];f.allocations.push(allocation);if(kind==='purchase'||kind==='cashbox'){txs.push({id:txId,recordedDate:dt,date:dt,desc:(kind==='cashbox'?'انتقال به تنخواه از واریزی کارت رانندگان: ':'مصرف واریزی کارت رانندگان در خرید: ')+desc,deposit:0,depositType:'',purchase:amount,freight:0,purchaseSource:'driver',freightSource:'',purchaseCash:0,purchaseDriver:amount,freightCash:0,freightDriver:0,driverFundId:f.id,driverFundAllocationId:allocation.id,driverFundKind:kind});save(TXK,txs)}saveFunds();renderAll();alert('تخصیص ثبت شد؛ این بخش در گردش حساب آمده است.')}
async function returnDriverFund(id){if(!canReturnDriverFunds())return;const f=driverFunds.find(x=>String(x.id)===String(id));if(!f)return;if(driverFundDayClosures[String(f.date||'')]){alert('پرونده روز این واریزی بسته شده و امکان تغییر آن وجود ندارد.');return}const avail=fundAvailable(f),ret=fundReturned(f);if((f.allocations||[]).length||ret>0||avail<=0||avail!==Number(f.amount||0)){alert('برگشت به صندوق فقط برای واریزی‌ای مجاز است که هیچ بخشی از آن به خرید یا تنخواه تخصیص نیافته و کل مبلغ آن دست‌نخورده باقی مانده باشد.');renderDriverFunds();return}if(!(await window.uiConfirm('کل مبلغ '+money(avail)+' '+currencyUnit()+' به صندوق برگردد؟ این مبلغ وارد گردش حساب نمی‌شود.')))return;const identity=fundIdentity(f);driverFunds.forEach(g=>{if(g===f||fundIdentity(g)===identity){g.returned=Math.max(Number(g.returned)||0,Number(g.amount)||avail);g.returnedAt=today();g.status='returned_to_cashbox';g.returnedToCashbox=true}});saveFunds();alert('کل مبلغ واریزی به صندوق برگشت داده شد و در گردش حساب ثبت نشد.')}
async function undoReturnDriverFund(id){
 if(!canReturnDriverFunds())return;
 const f=driverFunds.find(x=>String(x.id)===String(id));if(!f||!fundReturnMarked(f))return;
 if(driverFundDayClosures[String(f.date||'')]||driverFundDayClosures[dateKey(f.date||'')]){alert('پرونده روز این واریزی بسته شده و امکان برگرداندن آن وجود ندارد.');return}
 if((f.allocations||[]).length){alert('این واریزی تخصیص مصرف دارد و برگشت آن به حالت قابل استفاده امن نیست.');return}
 if(!(await window.uiConfirm('برگشت به صندوق برای «'+String(f.desc||'واریزی کارت رانندگان')+'» لغو شود و مبلغ دوباره قابل استفاده باشد؟')))return;
 const identity=fundIdentity(f);
 driverFunds.forEach(g=>{if(g===f||fundIdentity(g)===identity){g.returned=0;g.returnedAt='';g.status='active';g.state='active';['returnDate','returnedToCashbox','returnedToCashBox','returnedToCash','returnedToFund','cashboxReturned','returnedToCashboxAt','returnedToCashboxDate','cashboxReturnAt'].forEach(k=>{if(k in g)delete g[k]});}});
 saveFunds();renderAll();if(supabase&&cloudUser)pushCloudState().catch(e=>console.warn('Undo fund return cloud sync failed',e));
}
function editDriverFund(id){if(!canManageFunds())return;const f=driverFunds.find(x=>String(x.id)===String(id));if(!f)return;if(fundReturnMarked(f)){showFundEditMessage('این واریزی به صندوق برگشته است؛ ابتدا با کلید فلش دایره‌ای برگشت را لغو کن.');return}if(driverFundDayClosures[String(f.date||'')]||driverFundDayClosures[dateKey(f.date||'')]){showFundEditMessage('پرونده روز این واریزی بسته شده و امکان ویرایش آن وجود ندارد.');return}document.getElementById('fundEditModal')?.remove();const overlay=document.createElement('div');overlay.id='fundEditModal';overlay.className='fundEditOverlay';overlay.innerHTML=`<form class="fundEditCard" role="dialog" aria-modal="true" aria-labelledby="fundEditTitle"><div class="fundEditHead"><b id="fundEditTitle">ویرایش واریزی راننده</b><button type="button" class="fundEditClose" aria-label="بستن">×</button></div><label for="fundEditName">نام راننده / شرح</label><input id="fundEditName" class="finput" maxlength="120" value="${esc(f.desc||'')}" autocomplete="off"><label for="fundEditAmount">مبلغ واریزی (ریال)</label><input id="fundEditAmount" class="finput moneyInput" inputmode="numeric" value="${String(Number(f.amount)||0)}" autocomplete="off"><div id="fundEditError" class="fundEditError" role="alert"></div><div class="fundEditActions"><button type="button" class="fundEditCancel">انصراف</button><button type="submit" class="fundEditSave">ذخیره تغییرات</button></div></form>`;document.body.appendChild(overlay);document.body.style.overflow='hidden';const close=()=>{overlay.remove();document.body.style.overflow=''};overlay.querySelector('.fundEditClose').onclick=close;overlay.querySelector('.fundEditCancel').onclick=close;overlay.addEventListener('click',e=>{if(e.target===overlay)close()});const amountInput=overlay.querySelector('#fundEditAmount');amountInput.addEventListener('input',()=>{const n=num(amountInput.value);amountInput.value=n?fa(n):''});overlay.querySelector('form').onsubmit=e=>{e.preventDefault();const name=overlay.querySelector('#fundEditName').value.trim(),amount=num(amountInput.value),err=overlay.querySelector('#fundEditError'),used=fundUsed(f)+fundReturned(f);if(!name||amount<=0){err.textContent='نام راننده و مبلغ معتبر را وارد کن.';return}if(amount<used){err.textContent='مبلغ جدید نمی‌تواند از مجموع مصرف‌شده و برگشت‌داده‌شده کمتر باشد.';return}f.desc=name;f.amount=amount;f.editedBy=current?.name||'';f.editedAt=new Date().toISOString();saveFunds();renderFundDaily();renderDriverFunds();renderDashboardStats();renderAll();if(supabase&&cloudUser)pushCloudState().catch(e=>console.warn('Edited fund cloud sync failed',e));close()};setTimeout(()=>overlay.querySelector('#fundEditName').focus(),50)}
function showFundEditMessage(message){const old=document.getElementById('fundEditMessage');old?.remove();const el=document.createElement('div');el.id='fundEditMessage';el.className='fundEditOverlay';el.innerHTML=`<div class="fundEditCard" role="dialog" aria-modal="true"><div class="fundEditHead"><b>امکان ویرایش نیست</b><button type="button" class="fundEditClose" aria-label="بستن">×</button></div><p class="fundEditError">${esc(message)}</p><div class="fundEditActions"><button type="button" class="fundEditSave">متوجه شدم</button></div></div>`;document.body.appendChild(el);const close=()=>{el.remove()};el.querySelectorAll('button').forEach(b=>b.onclick=close);el.onclick=e=>{if(e.target===el)close()}}
async function deleteDriverFund(id){if(!canManageFunds())return;const f=driverFunds.find(x=>String(x.id)===String(id));if(!f)return;if(fundReturnMarked(f)){alert('این واریزی به صندوق برگشته است؛ ابتدا برگشت به صندوق را لغو کن.');return}if(driverFundDayClosures[String(f.date||'')]){alert('پرونده روز این واریزی بسته شده و امکان حذف آن وجود ندارد.');return}if((f.allocations||[]).length||fundReturned(f)>0){alert('این واریزی مصرف یا برگشت داده شده و برای حفظ سابقه مالی قابل حذف نیست.');return}if(!(await window.uiConfirm('واریزی «'+String(f.desc||'')+'» حذف شود؟')))return;driverFunds=driverFunds.filter(x=>String(x.id)!==String(id));saveFunds();addDeletion(FUND_K,id);alert('واریزی حذف شد.')}
function handleFundClick(e){const undo=e.target.closest('[data-fund-undo-return]');if(undo){undoReturnDriverFund(undo.dataset.fundUndoReturn);return}const edit=e.target.closest('[data-fund-edit]');if(edit){editDriverFund(edit.dataset.fundEdit);return}const del=e.target.closest('[data-fund-delete]');if(del){deleteDriverFund(del.dataset.fundDelete);return}const ret=e.target.closest('[data-fund-return]');if(ret)returnDriverFund(ret.dataset.fundReturn);const tr=e.target.closest('[data-fund-transfer]');if(tr){openFundTransferModal(tr.dataset.fundTransfer);return}const sp=e.target.closest('[data-fund-split]');if(sp){openFundSplitModal(sp.dataset.fundSplit);return}}
// Minimal offline XLSX reader: reads standard .xlsx ZIP entries via browser DecompressionStream.
async function unzipXlsx(file){const buf=await file.arrayBuffer(),dv=new DataView(buf),u8=new Uint8Array(buf),entries={};let eocd=-1;for(let i=u8.length-22;i>=Math.max(0,u8.length-65557);i--){if(dv.getUint32(i,true)===0x06054b50){eocd=i;break}}if(eocd<0)throw Error('ساختار فایل اکسل معتبر نیست.');const count=dv.getUint16(eocd+10,true),cdSize=dv.getUint32(eocd+12,true),cdOff=dv.getUint32(eocd+16,true);let p=cdOff;for(let n=0;n<count;n++){if(dv.getUint32(p,true)!==0x02014b50)throw Error('فهرست فایل اکسل قابل خواندن نیست.');const method=dv.getUint16(p+10,true),csize=dv.getUint32(p+20,true),nlen=dv.getUint16(p+28,true),elen=dv.getUint16(p+30,true),clen=dv.getUint16(p+32,true),lo=dv.getUint32(p+42,true),name=new TextDecoder().decode(u8.slice(p+46,p+46+nlen));const lp=lo+30+dv.getUint16(lo+26,true)+dv.getUint16(lo+28,true);let raw=u8.slice(lp,lp+csize);if(method===8){if(!('DecompressionStream'in window))throw Error('مرورگر این دستگاه بازکردن فایل اکسل را پشتیبانی نمی‌کند؛ مرورگر را به‌روز کنید.');const ds=new DecompressionStream('deflate-raw');raw=new Uint8Array(await new Response(new Blob([raw]).stream().pipeThrough(ds)).arrayBuffer())}else if(method!==0)throw Error('روش فشرده‌سازی فایل اکسل پشتیبانی نمی‌شود.');entries[name]=new TextDecoder().decode(raw);p+=46+nlen+elen+clen}return entries}
function xmlDoc(txt){return new DOMParser().parseFromString(txt,'application/xml')}
function downloadFundTemplate(){if(!canManageFunds())return;const a=document.createElement('a');a.href='./driver-funds-template.xlsx';a.download='قالب_واریزی_رانندگان.xlsx';document.body.appendChild(a);a.click();a.remove()}
function parseFundCsv(text){text=text.replace(/^\ufeff/,'');const first=(text.split(/\r?\n/,1)[0]||''),counts=[['\t',first.split('\t').length],[';',first.split(';').length],[',',first.split(',').length]].sort((a,b)=>b[1]-a[1]),delimiter=counts[0][1]>1?counts[0][0]:',';const rows=[];let row=[],cell='',quoted=false;for(let i=0;i<text.length;i++){const ch=text[i];if(ch==='"'&&quoted&&text[i+1]==='"'){cell+='"';i++}else if(ch==='"'){quoted=!quoted}else if(ch===delimiter&&!quoted){row.push(cell);cell=''}else if((ch==='\n'||ch==='\r')&&!quoted){if(ch==='\r'&&text[i+1]==='\n')i++;row.push(cell);if(row.some(x=>x.trim()))rows.push(row);row=[];cell=''}else cell+=ch}row.push(cell);if(row.some(x=>x.trim()))rows.push(row);return rows.map(r=>r.map((val,ix)=>({ix,val:String(val||'').trim()})))}
async function importDriverFundsXlsx(){if(!canManageFunds())return;const file=$('fundXlsxFile').files[0];if(!file){alert('فایل اکسل را انتخاب کن.');return}try{let rows;if(/\.csv$/i.test(file.name)){rows=parseFundCsv(await file.text())}else{const z=await unzipXlsx(file),shared=z['xl/sharedStrings.xml']?Array.from(xmlDoc(z['xl/sharedStrings.xml']).getElementsByTagName('si')).map(si=>Array.from(si.getElementsByTagName('t')).map(t=>t.textContent).join('')):[];const sheetName=Object.keys(z).find(n=>/^xl\/worksheets\/sheet\d+\.xml$/.test(n));if(!sheetName)throw Error('برگه‌ای در فایل اکسل پیدا نشد.');const doc=xmlDoc(z[sheetName]);rows=Array.from(doc.getElementsByTagName('row')).map(row=>Array.from(row.getElementsByTagName('c')).map(c=>{const ref=c.getAttribute('r')||'',col=(ref.match(/[A-Z]+/)||['A'])[0];let ix=0;for(const ch of col)ix=ix*26+ch.charCodeAt(0)-64;ix--;const v=c.getElementsByTagName('v')[0]?.textContent||'',t=c.getAttribute('t');return {ix,val:t==='s'?(shared[Number(v)]||''):t==='inlineStr'?Array.from(c.getElementsByTagName('t')).map(x=>x.textContent).join(''):v}}))}if(rows.length<2)throw Error('فایل باید حداقل یک ردیف عنوان و یک ردیف واریزی داشته باشد.');const width=Math.max(...rows[0].map(c=>c.ix))+1,heads=Array.from({length:width},(_,i)=>(rows[0].find(c=>c.ix===i)?.val||'').toLowerCase());const findHead=keys=>heads.findIndex(h=>keys.some(k=>h.includes(k)));const amountCol=findHead(['مبلغ','واریزی','amount','value','ریال']);if(amountCol<0)throw Error('ستون مبلغ پیدا نشد؛ عنوان ستون را «مبلغ» بگذار.');const refCol=findHead(['پیگیری','شناسه','شماره','ref']),descCol=findHead(['نام راننده','راننده','driver','توضیح','شرح','description','desc']);const uploadDate=today();let added=0;for(const row of rows.slice(1)){const val=i=>(row.find(c=>c.ix===i)?.val||'').trim();const amount=num(val(amountCol));if(!amount)continue;driverFunds.push({id:'df_'+Date.now()+'_'+added+'_'+Math.random().toString(36).slice(2,6),date:uploadDate,amount,ref:val(refCol),desc:val(descCol)||'واریزی واردشده از فایل',createdBy:current?.name||'',allocations:[],returned:0});added++}if(!added)throw Error('هیچ ردیف دارای مبلغ معتبری پیدا نشد.');saveFunds();$('fundXlsxFile').value='';alert(added+' واریزی از فایل ثبت شد؛ هنوز وارد گردش حساب نشده‌اند.')}catch(e){alert('ورود فایل انجام نشد: '+(e.message||e))}}
function formatMoneyInput(el){const raw=String(el.value||'').replace(/[\s,٬،]/g,'').replace(/[^\d۰-۹]/g,'');if(!raw){el.value='';return}el.value=fa(num(raw))}
window.dashboardPeriodMode='all';document.querySelectorAll('[data-period]').forEach(b=>b.onclick=()=>{window.dashboardPeriodMode=b.dataset.period;document.querySelectorAll('[data-period]').forEach(x=>x.classList.toggle('active',x===b));renderDashboardStats()});document.querySelectorAll('[data-proc-tab]').forEach(b=>b.onclick=()=>{document.querySelectorAll('[data-proc-tab]').forEach(x=>x.classList.toggle('active',x===b));document.querySelectorAll('[data-proc-panel]').forEach(x=>x.classList.toggle('hidden',x.dataset.procPanel!==b.dataset.procTab))});$('fundAddBtn').onclick=addDriverFund;$('toggleCashboxDraft').onclick=()=>setCashboxDraftOpen($('cashboxDraftForm').classList.contains('hidden'));$('clearCashboxDraft').onclick=clearCashboxDraft;$('saveCashboxDraft').onclick=saveCashboxDraft;renderCashboxDraft();addCashboxDraftEvents();$('closeFundDay').onclick=()=>closeDriverFundDay();$('fundDailyHistory').onclick=e=>{const b=e.target.closest('[data-close-fund-day]');if(b){closeDriverFundDay(b.dataset.closeFundDay);return}const tg=e.target.closest('[data-v274-dep-toggle]');if(tg){const list=tg.parentNode.querySelector('[data-v274-dep-list]');if(list){const open=list.classList.toggle('hidden');tg.classList.toggle('open',!open)}}};$('fundHistoryDate').oninput=renderFundHistory;$('fundHistoryDate').onclick=()=>openJalaliPicker($('fundHistoryDate'));$('fundHistoryCalendar').onclick=()=>openJalaliPicker($('fundHistoryDate'));$('toggleFundHistory').onclick=()=>{const box=$('fundDailyHistory'),btn=$('toggleFundHistory'),open=box.classList.contains('hidden');box.classList.toggle('hidden',!open);btn.textContent=open?'پنهان‌کردن روزهای گذشته':'مشاهده روزهای گذشته';renderFundHistory()};$('addFundDraft').onclick=(e)=>{e.preventDefault();e.stopPropagation();const form=$('fundDraftForm');const isOpen=!!form&&!form.classList.contains('hidden');setFundDraftOpen(!isOpen);};$('clearFundDraft').onclick=clearFundDraft;renderFundDraft();addFundDraftEvents();$('fundImportBtn').onclick=importDriverFundsXlsx;$('fundTemplateBtn').onclick=downloadFundTemplate;$('driverFundsList').onclick=handleFundClick;$('loginBtn').onclick=()=>login();if($('connTestBtn'))$('connTestBtn').onclick=connSelfTest;$('submitQuote').onclick=submitQuote;function animateProcPanel(panel,open){if(!panel)return;panel.classList.remove('animating-open','animating-close');if(panel._animFallback){clearTimeout(panel._animFallback);panel._animFallback=null}if(panel._animEnd){panel.removeEventListener('animationend',panel._animEnd);panel._animEnd=null}if(open){panel.classList.remove('hidden');void panel.offsetWidth;panel.classList.add('animating-open');const finish=e=>{if(e&&e.target!==panel)return;panel.classList.remove('animating-open');panel.removeEventListener('animationend',finish);panel._animEnd=null;if(panel._animFallback){clearTimeout(panel._animFallback);panel._animFallback=null}};panel._animEnd=finish;panel.addEventListener('animationend',finish);panel._animFallback=setTimeout(()=>finish(),360)}else{if(panel.classList.contains('hidden'))return;panel.classList.add('animating-close');const finish=e=>{if(e&&e.target!==panel)return;panel.classList.add('hidden');panel.classList.remove('animating-close');panel.removeEventListener('animationend',finish);panel._animEnd=null;if(panel._animFallback){clearTimeout(panel._animFallback);panel._animFallback=null}};panel._animEnd=finish;panel.addEventListener('animationend',finish);panel._animFallback=setTimeout(()=>finish(),280)}}function setSupplyLinkOpen(open){const details=$('supplyLinkBox'),body=details?.querySelector('.supplyLinkBody');if(!details||!body)return;if(open){details.open=true;animateProcPanel(body,true);const icon=details.querySelector('.supplyLinkChevron');if(icon)icon.style.transform='rotate(180deg)'}else{if(!details.open)return;animateProcPanel(body,false);const icon=details.querySelector('.supplyLinkChevron');if(icon)icon.style.transform='';const finish=()=>{details.open=false;body.classList.add('hidden');body.classList.remove('animating-close');body.removeEventListener('animationend',finish);if(body._closeFallback){clearTimeout(body._closeFallback);body._closeFallback=null}};body.addEventListener('animationend',e=>{if(e.target===body)finish()},{once:true});body._closeFallback=setTimeout(finish,300)}}const supplyDetails=$('supplyLinkBox');if(supplyDetails){supplyDetails.addEventListener('click',e=>{if(e.target.closest('summary')){e.preventDefault();setSupplyLinkOpen(!supplyDetails.open)}});if(!supplyDetails.open)supplyDetails.querySelector('.supplyLinkBody')?.classList.add('hidden')}function setQuoteDraftOpen(open){const f=$('quoteDraftForm'),empty=$('quoteEmpty'),btn=$('toggleQuoteDraft');animateProcPanel(f,open);empty.classList.toggle('hidden',open);btn.textContent=open?'×':'＋';btn.classList.toggle('is-open',open);btn.setAttribute('aria-label',open?'بستن فرم استعلام':'ثبت استعلام جدید');if(open)setTimeout(()=>$('quoteName').focus(),80)}$('toggleQuoteDraft').onclick=()=>setQuoteDraftOpen($('quoteDraftForm').classList.contains('hidden'));document.querySelectorAll('[data-list-mode]').forEach(b=>b.onclick=()=>{listModes[b.dataset.listKind]=b.dataset.listMode;document.querySelectorAll(`[data-list-kind="${b.dataset.listKind}"]`).forEach(x=>x.classList.toggle('active',x===b));if(b.dataset.listKind==='supply')renderProcurement();else renderQuotes()});
$('toggleUserAdd').onclick=()=>{$('userAddBox').classList.toggle('hidden');if(!$('userAddBox').classList.contains('hidden'))$('newName').focus()};
$('toggleLedgerSearch').onclick=()=>{$('ledgerFilters').classList.toggle('hidden');if(!$('ledgerFilters').classList.contains('hidden'))$('searchBox').focus()};$('toggleRoleAdd').onclick=()=>{$('roleAddBox').classList.toggle('hidden');if(!$('roleAddBox').classList.contains('hidden'))$('newRoleName').focus()};$('loginPass').onkeydown=e=>{if(e.key==='Enter')login()};$('loginUser').onkeydown=e=>{if(e.key==='Enter')login()};$('logoutBtn').onclick=logout;$('depositTab').onclick=()=>setMode('deposit');$('purchaseTab').onclick=()=>setMode('purchase');$('saveBtn').onclick=saveTx;$('cancelEdit').onclick=resetForm;
function setPurchaseInvoicePreview(data){purchaseInvoicePhoto=data||'';const img=$('purchaseInvoicePreview'),status=$('purchaseInvoiceStatus'),remove=$('purchaseInvoiceRemove');if(img){img.src=purchaseInvoicePhoto||'';img.classList.toggle('visible',!!purchaseInvoicePhoto)}if(status)status.textContent=purchaseInvoicePhoto?'عکس فاکتور آمادهٔ ثبت است':'برای عکس‌گرفتن یا انتخاب تصویر بزن';if(remove)remove.classList.toggle('visible',!!purchaseInvoicePhoto)}
$('purchaseInvoiceMini')?.addEventListener('click',e=>{if(e.target.closest('#purchaseInvoiceRemove,#purchaseInvoicePreview'))return;if(e.target.closest('#purchaseInvoiceCamera'))return;$('purchaseInvoiceInput')?.click()});
$('purchaseInvoiceCamera')?.addEventListener('click',e=>{e.stopPropagation();$('purchaseInvoiceInput')?.click()});
$('purchaseInvoiceInput')?.addEventListener('change',async e=>{const file=e.target.files?.[0];if(!file)return;if(!file.type.startsWith('image/')){alert('لطفاً یک فایل تصویری انتخاب کن.');e.target.value='';return}const status=$('purchaseInvoiceStatus');if(status)status.textContent='در حال آماده‌سازی عکس…';try{const data=await new Promise((resolve,reject)=>{const reader=new FileReader();reader.onload=()=>{const im=new Image();im.onload=()=>{const max=1200,scale=Math.min(1,max/Math.max(im.width,im.height)),canvas=document.createElement('canvas');canvas.width=Math.max(1,Math.round(im.width*scale));canvas.height=Math.max(1,Math.round(im.height*scale));canvas.getContext('2d').drawImage(im,0,0,canvas.width,canvas.height);resolve(canvas.toDataURL('image/jpeg',.62))};im.onerror=reject;im.src=reader.result};reader.onerror=reject;reader.readAsDataURL(file)});purchaseInvoiceChanged=true;setPurchaseInvoicePreview(data)}catch(err){console.error(err);if(status)status.textContent='بارگذاری ناموفق بود؛ دوباره تلاش کن';alert('خواندن تصویر انجام نشد.')}finally{e.target.value=''}});
$('purchaseInvoiceRemove')?.addEventListener('click',()=>{purchaseInvoiceChanged=true;setPurchaseInvoicePreview('')});
$('purchaseInvoicePreview')?.addEventListener('click',()=>{if(!purchaseInvoicePhoto||!/^data:image\//.test(purchaseInvoicePhoto))return;const w=window.open('','_blank');if(!w)return;try{w.opener=null}catch(_){}const img=w.document.createElement('img');img.style.maxWidth='100%';img.style.height='auto';img.src=purchaseInvoicePhoto;w.document.body.appendChild(img)});document.querySelectorAll('.nav button').forEach(b=>b.onclick=()=>go(b.dataset.go));$('searchBox').oninput=renderLedger;$('amountFilter').oninput=renderLedger;$('dateFrom').oninput=renderLedger;$('dateTo').oninput=renderLedger;$('txDate').onclick=()=>openJalaliPicker($('txDate'));$('dateFrom').onclick=()=>openJalaliPicker($('dateFrom'));$('dateTo').onclick=()=>openJalaliPicker($('dateTo'));$('typeFilter').onchange=renderLedger;$('resetFilters').onclick=()=>{$('searchBox').value='';$('amountFilter').value='';$('dateFrom').value='';$('dateTo').value='';$('typeFilter').value='';renderLedger()};$('amountFilter').addEventListener('input',()=>formatMoneyInput($('amountFilter')));$('addViewer').onclick=addViewer;$('addRoleBtn').onclick=addRole;if($('publishBtn'))$('publishBtn').onclick=publishSelected;if($('publishAllBtn'))$('publishAllBtn').onclick=publishAll;$('exportBtn').onclick=exportCSV;$('importBtn').onclick=()=>$('fileInput').click();$('fileInput').onchange=e=>{if(e.target.files[0])importCSV(e.target.files[0]);e.target.value=''};$('deleteAll').onclick=clearAll;if($('restoreFromDevice'))$('restoreFromDevice').onclick=restoreFromThisDevice;$('ledger').onclick=e=>{const reconDel=e.target.closest('[data-recon-del]');if(reconDel){deleteRecon(String(reconDel.dataset.reconDel));return}const invoiceBtn=e.target.closest('[data-invoice-view]');if(invoiceBtn){const tx=txs.find(t=>String(t.id)===String(invoiceBtn.dataset.invoiceView));if(tx&&txHasInvoice(tx)){getInvoicePhoto(tx.id).then(src=>{if(src)openInvoiceViewer(src);else alert('عکس فاکتور روی این دستگاه پیدا نشد؛ برای دریافت آن اتصال اینترنت را بررسی کن.')})}return}const upBtn=e.target.closest('[data-invoice-upload]');if(upBtn){openLedgerInvoiceUpload(String(upBtn.dataset.invoiceUpload));return}const toggle=e.target.closest('[data-ledger-toggle]');if(toggle){const id=String(toggle.dataset.ledgerToggle);if(openLedgerTxs.has(id)){const entry=toggle.closest('.ledgerEntry'),panel=entry?.querySelector('.ledgerExpanded');if(panel&&!panel.classList.contains('hidden')){openLedgerTxs.delete(id);animateProcPanel(panel,false);setTimeout(()=>{if(!openLedgerTxs.has(id))renderLedger()},300)}else{openLedgerTxs.delete(id);renderLedger()}}else{openLedgerTxs.add(id);renderLedger();const entry=document.querySelector(`.ledgerEntry.open [data-ledger-toggle=\"${CSS.escape(id)}\"]`)?.closest('.ledgerEntry');const panel=entry?.querySelector('.ledgerExpanded');if(panel)animateProcPanel(panel,true)}return}const sc=e.target.closest('[data-supply-card]');if(sc){openSupplyCardModal(String(sc.dataset.supplyCard));return}const dc=e.target.closest('[data-discount]'),ed=e.target.closest('[data-edit]'),dl=e.target.closest('[data-del]');if(dc){openDiscountModal(String(dc.dataset.discount));return}if(ed)editTx(Number(ed.dataset.edit));if(dl)deleteTx(Number(dl.dataset.del))};$('users').onclick=e=>{const toggle=e.target.closest('[data-user-toggle]');if(toggle){const id=String(toggle.dataset.userToggle);openUsers.has(id)?openUsers.delete(id):openUsers.add(id);renderUsers();return}const ed=e.target.closest('[data-edit-user]');if(ed){editViewer(ed.dataset.editUser);return}const pub=e.target.closest('[data-pub]'),rm=e.target.closest('[data-remove]');if(pub){const u=users.find(x=>x.id===pub.dataset.pub);if(u)downloadPackage(u)}if(rm)removeViewer(rm.dataset.remove);const ur=e.target.closest('[data-user-role][data-role-id]');if(ur){const u=users.find(x=>x.id===ur.dataset.userRole);if(u){let ids=userRoleIds(u).filter(id=>id!=='manager');if(ur.checked){if(!ids.includes(ur.dataset.roleId))ids.push(ur.dataset.roleId)}else ids=ids.filter(id=>id!==ur.dataset.roleId);if(!ids.length){ur.checked=true;alert('هر کاربر باید حداقل یک سمت داشته باشد.');return}u.roleIds=ids;u.roleId=ids[0];u.role='viewer';save(UK,users);renderUsers();if(current&&String(current.id)===String(u.id)){current=u;applyPermissions();renderAll();}}}};$('roles').onclick=e=>{const ren=e.target.closest('[data-role-rename]');if(ren){renameRole(ren.dataset.roleRename);return}const del=e.target.closest('[data-role-delete]');if(del){deleteRole(del.dataset.roleDelete);return}const toggle=e.target.closest('[data-role-toggle]');if(toggle){const id=String(toggle.dataset.roleToggle);openRoles.has(id)?openRoles.delete(id):openRoles.add(id);renderRoles();return}const all=e.target.closest('[data-perm-all]');if(all){e.preventDefault();e.stopPropagation();const id=all.dataset.role,gid=all.dataset.group,val=all.dataset.permAll==='1',g=PERM_GROUPS.find(x=>x.id===gid);if(g){g.items.forEach(([k])=>updateRolePermission(id,k,val,true));save(RK,roles);renderUsers();renderRoleDashboard();}const row=all.closest('.roleRow');if(row)refreshPermRow(row,id);return}const cb=e.target.closest('[data-role][data-perm]');if(cb){updateRolePermission(cb.dataset.role,cb.dataset.perm,cb.checked);const row=cb.closest('.roleRow');if(row)refreshPermRow(row,cb.dataset.role)}};$('roles').oninput=e=>{const s=e.target.closest('[data-perm-search]');if(!s)return;const row=s.closest('.roleRow');if(!row)return;const q=s.value.trim();let hits=0;row.querySelectorAll('.pgGroup').forEach(gr=>{let vis=0;gr.querySelectorAll('.pgItem').forEach(it=>{const m=!q||it.textContent.indexOf(q)>-1;it.classList.toggle('hideBySearch',!m);if(m)vis++});gr.classList.toggle('hideBySearch',vis===0);if(q&&vis)gr.open=true;hits+=vis});const note=row.querySelector('[data-perm-note]');if(note){if(q){note.classList.add('show');note.textContent='نتایج جست‌وجو برای «'+q+'»: '+fa(hits)+' مورد'}else note.classList.remove('show')}};$('purchaseSource').onchange=()=>setMixed('purchase');$('freightSource').onchange=()=>setMixed('freight');$('withdrawSource')?.addEventListener('change',syncWithdrawUI);$('withdrawTab')?.addEventListener('click',()=>setMode('withdraw'));$('discountPercent')?.addEventListener('input',()=>syncDiscountPreview('percent'));$('discountAmount')?.addEventListener('input',()=>syncDiscountPreview('amount'));$('saveDiscount')?.addEventListener('click',saveDiscount);$('discountModal')?.addEventListener('click',e=>{if(e.target.closest('[data-discount-close]'))closeDiscountModal()});document.addEventListener('keydown',e=>{if(e.key==='Escape'&&!$('discountModal')?.classList.contains('hidden'))closeDiscountModal()});$('approvalList').onclick=e=>{const a=e.target.closest('[data-approve-request]'),r=e.target.closest('[data-reject-request]'),v=e.target.closest('[data-revise-request]'),c=e.target.closest('[data-cancel-request]');if(a)approveProcRequest(a.dataset.approveRequest);if(r)rejectProcRequest(r.dataset.rejectRequest);if(v)reviseRejectedRequest(v.dataset.reviseRequest);if(c)cancelRejectedRequest(c.dataset.cancelRequest)};const personalToggle=$('personalizeToggle'),personalBody=$('personalizeBody');if(personalToggle&&personalBody){personalToggle.addEventListener('click',()=>{const open=personalToggle.getAttribute('aria-expanded')!=='true';personalToggle.setAttribute('aria-expanded',String(open));personalBody.classList.toggle('open',open)});}

document.querySelectorAll('[data-currency]').forEach(b=>b.addEventListener('click',()=>{const next=b.dataset.currency;if(next===currencyChoice)return;const factor=currencyChoice==='rial'&&next==='toman'?0.1:10;document.querySelectorAll('#txDeposit,#txPurchase,#txFreight,#purchaseCash,#purchaseDriver,#freightCash,#freightDriver,[data-purchase-fund-amount]').forEach(el=>{if(el.value.trim())el.value=fa(Math.round(num(el.value)*factor))});currencyChoice=next;try{localStorage.setItem('bazargani_currency_v1',currencyChoice)}catch(e){}applyCurrencyStyle();renderAll();renderProcurement();renderWarehouse();renderDriverFunds();applyUnitLabels();}));
function applyUnitLabels(){const walker=document.createTreeWalker(document.body,NodeFilter.SHOW_TEXT);const nodes=[];while(walker.nextNode())nodes.push(walker.currentNode);nodes.forEach(n=>{if(n.parentElement&&n.parentElement.closest('[data-currency]'))return;if(n.nodeValue&&/ریال|تومان/.test(n.nodeValue)){const v=n.nodeValue.replace(/ریال|تومان/g,currencyUnit());if(v!==n.nodeValue)n.nodeValue=v}});}
function applyNumberLabels(){const walker=document.createTreeWalker(document.body,NodeFilter.SHOW_TEXT);const nodes=[];while(walker.nextNode())nodes.push(walker.currentNode);const faDigits='۰۱۲۳۴۵۶۷۸۹',enDigits='0123456789';nodes.forEach(n=>{if(!n.nodeValue)return;const v=numberStyle==='fa'?n.nodeValue.replace(/[0-9]/g,d=>faDigits[Number(d)]):n.nodeValue.replace(/[۰-۹]/g,d=>String(faDigits.indexOf(d)));if(v!==n.nodeValue)n.nodeValue=v});}
const unitObserver=new MutationObserver(()=>{applyUnitLabels();applyNumberLabels()});unitObserver.observe(document.body,{subtree:true,childList:true,characterData:true});
applyNumberStyle();applyCurrencyStyle();applyUnitLabels();applyNumberLabels();
let invoiceViewerZoom=1,invoicePanX=0,invoicePanY=0,invoiceBaseW=0,invoiceBaseH=0;
function clampInvoicePan(){const wrap=$('invoiceViewerImageWrap');if(!wrap)return;const maxX=Math.max(0,(invoiceBaseW*invoiceViewerZoom-wrap.clientWidth+20)/2),maxY=Math.max(0,(invoiceBaseH*invoiceViewerZoom-wrap.clientHeight+20)/2);invoicePanX=Math.max(-maxX,Math.min(maxX,invoicePanX));invoicePanY=Math.max(-maxY,Math.min(maxY,invoicePanY));}
function renderInvoiceTransform(){const img=$('invoiceViewerImage'),wrap=$('invoiceViewerImageWrap');if(!img||!wrap)return;clampInvoicePan();img.style.transform=`translate3d(${invoicePanX}px,${invoicePanY}px,0) scale(${invoiceViewerZoom})`;wrap.classList.toggle('zoomed',invoiceViewerZoom>1.02)}
function fitInvoiceImage(){const img=$('invoiceViewerImage'),wrap=$('invoiceViewerImageWrap');if(!img||!wrap||!img.naturalWidth||!img.naturalHeight)return;const availW=Math.max(80,wrap.clientWidth-20),availH=Math.max(80,wrap.clientHeight-20),ratio=Math.min(availW/img.naturalWidth,availH/img.naturalHeight);invoiceBaseW=img.naturalWidth*ratio;invoiceBaseH=img.naturalHeight*ratio;img.style.width=invoiceBaseW+'px';img.style.height=invoiceBaseH+'px';renderInvoiceTransform()}
function setInvoiceViewerZoom(value){const old=invoiceViewerZoom;invoiceViewerZoom=Math.max(1,Math.min(4,Number(value)||1));if(invoiceViewerZoom===1){invoicePanX=0;invoicePanY=0}renderInvoiceTransform()}
function openInvoiceViewer(src){const modal=$('invoiceViewerModal'),img=$('invoiceViewerImage');if(!modal||!img||!src)return;invoiceViewerZoom=1;invoicePanX=invoicePanY=0;img.onload=()=>fitInvoiceImage();img.src=src;modal.classList.remove('hidden');document.body.style.overflow='hidden';if(img.complete&&img.naturalWidth)requestAnimationFrame(fitInvoiceImage)}
function closeInvoiceViewer(){const modal=$('invoiceViewerModal');if(modal)modal.classList.add('hidden');document.body.style.overflow=''}
// v235: نمایش کارت درخواست خرید در پنجرهٔ داخلی اپ از روی برچسب «قیمت مرتبط با تأمین»
function supplyStatusText(s){return s==='approved'?'تأیید‌شده':s==='pending'?'در انتظار تأیید':s==='rejected'?'رد‌شده':s==='cancelled'?'لغو‌شده':'—'}
function requestCardHtml(r,tx){const link=tx&&tx.supplyLink?tx.supplyLink:null;const linked=link&&Array.isArray(link.items)?link.items:[];const items=Array.isArray(r.items)?r.items:[];const rows=items.map((it,idx)=>{const li=linked.find(l=>Number(l.index)===idx);const received=!!it.warehouseReceived;const bought=!!li||it.status==='bought';return `<div class="supplyItem"><div class="supplyItemTitleRow"><b>${esc(it.name||'کالا')}</b>${received?'<span class="statusPill done">دریافت شد</span>':bought?'<span class="statusPill done">خریداری‌شده</span>':''}</div><div class="supplyMeta"><span>تعداد: ${fa(it.qty)}</span><span>واحد: ${esc(it.unit||'—')}</span><span>مورد نیاز: ${esc(it.date||'—')}</span>${it.pack?`<span>دربسته: ${fa(it.pack)}</span>`:''}${it.deliveryDate?`<span>تحویل: ${esc(it.deliveryDate)}</span>`:''}${bought&&li?`<span>خریداری‌شده: ${fa(li.qty)}</span>`:''}</div></div>`}).join('');return `<div class="supplyRequest"><div class="supplyRequestHead"><div><b>درخواست خرید #${esc(r.id)}</b><small>${esc(r.createdDate||'')}${r.requesterName?' · درخواست‌دهنده: '+esc(r.requesterName):''}</small></div><span class="statusPill ${r.approvalStatus==='approved'?'done':'pending'}">${esc(supplyStatusText(r.approvalStatus))}</span></div>${rows||'<div class="emptyProc">قلمی ثبت نشده است.</div>'}</div>`}
function openSupplyCardModal(id){const x=txs.find(t=>String(t.id)===String(id));if(!x||!x.supplyLink)return;const req=procurement.find(r=>String(r.id)===String(x.supplyLink.requestId));const body=$('supplyCardBody');if(!body)return;body.innerHTML=req?requestCardHtml(req,x):'<div class="fundMeta">کارت درخواست مرتبط با این خرید پیدا نشد.</div>';$('supplyCardModal')?.classList.remove('hidden');document.body.style.overflow='hidden'}
function closeSupplyCardModal(){const m=$('supplyCardModal');if(m)m.classList.add('hidden');if($('discountModal')?.classList.contains('hidden')&&$('discountTargetModal')?.classList.contains('hidden')&&$('invoiceViewerModal')?.classList.contains('hidden'))document.body.style.overflow=''}
// v233: ثبت تخفیف روی خریدهای انجام‌شده تا پیش از نهایی‌سازی قیمت‌گذاری
let discountTxId=null,discountSyncing=false;
function discountTransferTargets(exclude){return txs.filter(t=>t&&!t.deposit&&!isWithdrawTx(t)&&!t.officialInvoice&&String(t.id)!==String(exclude&&exclude.id)&&t.purchaseBasket&&Number(t.purchaseBasket.remaining||0)>0.000001)}
function attachDiscountCredit(target,credit){if(!target||!(Number(credit&&credit.amount)>0))return;
 target.discountCredits=Array.isArray(target.discountCredits)?target.discountCredits:[];
 target.discountCredits.push({fromTxId:credit.fromTxId!=null?credit.fromTxId:null,fromDate:credit.fromDate||'',fromDesc:credit.fromDesc||'خرید',amount:Number(credit.amount)||0,date:today(),by:current?.name||'',note:credit.note||''});
 if(credit.note)target.discountTransferNote=credit.note;
 const auto=`منتقل شده از خرید «${credit.fromDesc||'خرید'}»`;
 const oldDesc=String(target.desc||'').trim();
 if(!oldDesc.includes(auto))target.desc=oldDesc?oldDesc+' | '+auto:auto;
 const basket=target.purchaseBasket;
 if(basket&&Number(basket.remaining||0)>0){
  const applied=Math.min(Number(credit.amount)||0,Math.max(0,Number(basket.remaining)||0));
  basket.remaining=Math.max(0,(Number(basket.remaining)||0)-applied);
  basket.settlements=Array.isArray(basket.settlements)?basket.settlements:[];
  basket.settlements.push({date:today(),amount:applied,desc:`انتقال تخفیف از خرید «${credit.fromDesc||'خرید'}»`,by:current?.name||'',transfer:true});
 }
}
function renderDiscountPoolBox(){const box=$('discountPoolBox');if(!box)return;const arr=Array.isArray(discountPool)?discountPool:[];if(!arr.length){box.classList.add('hidden');box.innerHTML='';return}box.innerHTML='<div class="discountPoolHead">اعتبار تخفیف ذخیره‌شده (قابل انتقال به این خرید)</div>'+arr.map(p=>`<div class="discountPoolRow"><span>${esc(p.fromDesc||'خرید')} · ${money(Number(p.amount)||0)} ${currencyUnit()}</span><button type="button" class="outline" data-pool-apply="${esc(p.id)}">انتقال به این خرید</button></div>`).join('');box.classList.remove('hidden')}
function openDiscountTargetPicker(){const x=txs.find(t=>String(t.id)===String(discountTxId));if(!x)return;const list=$('discountTargetList');if(!list)return;const targets=discountTransferTargets(x);list.innerHTML=`<button type="button" class="discountPickRow" data-discount-target-pick=""><span class="discountPickTitle">بدون انتقال (ذخیره برای بعد)</span><small>مبلغ تخفیف برای استفادهٔ بعدی نگه داشته می‌شود.</small></button>`+(targets.length?targets.slice().reverse().map(t=>`<button type="button" class="discountPickRow" data-discount-target-pick="${esc(t.id)}"><span class="discountPickTitle">${esc(purchaseDisplayLabel(t))}</span><small>${esc(t.date||'')} · مانده: ${money(Math.max(0,Number(t.purchaseBasket.remaining||0)))} ${currencyUnit()} · مبلغ خرید: ${money(t.purchase)} ${currencyUnit()}</small></button>`).join(''):'<div class="fundMeta">خرید مانده‌داری برای انتقال وجود ندارد.</div>');$('discountTargetModal')?.classList.remove('hidden')}
function closeDiscountTargetPicker(){const m=$('discountTargetModal');if(m)m.classList.add('hidden')}
function chooseDiscountTarget(id){const inp=$('discountTarget');if(inp)inp.value=String(id||'');const x=id?txs.find(t=>String(t.id)===String(id)):null;if($('discountTargetLabel'))$('discountTargetLabel').textContent=x?`${purchaseDisplayLabel(x)} · مانده ${money(Math.max(0,Number(x.purchaseBasket&&x.purchaseBasket.remaining||0)))} ${currencyUnit()}`:'بدون انتقال (ذخیره برای بعد)';closeDiscountTargetPicker()}
function applyPoolCredit(poolId){const x=txs.find(t=>String(t.id)===String(discountTxId));if(!x)return;const arr=Array.isArray(discountPool)?discountPool:[];const idx=arr.findIndex(p=>String(p.id)===String(poolId));if(idx<0)return;const p=arr[idx];attachDiscountCredit(x,{fromTxId:p.fromTxId,fromDate:p.fromDate,fromDesc:p.fromDesc,amount:p.amount,note:p.note});arr.splice(idx,1);discountPool=arr;try{addDeletion(DISCOUNT_POOL_K,p.id)}catch(_){}save(DISCOUNT_POOL_K,discountPool,{force:true});save(TXK,txs);renderAll();renderDiscountPoolBox();alert('اعتبار تخفیف ذخیره‌شده به این خرید منتقل شد.')}
function openDiscountModal(id){
 const x=txs.find(t=>String(t.id)===String(id));if(!x)return;
 if(!canDiscountPurchase(x)){alert('برای این خرید امکان ثبت تخفیف وجود ندارد یا قبلاً ثبت شده است.');return}
 discountTxId=String(x.id);
 const info=$('discountPurchaseInfo');if(info)info.innerHTML=`<b>${esc(purchaseDisplayLabel(x))}</b><span>${esc(x.date||'')} · مبلغ فعلی خرید: ${money(x.purchase)} ${currencyUnit()}</span>`;
 if($('discountPercent'))$('discountPercent').value='';
 if($('discountAmount'))$('discountAmount').value='';
 if($('discountNote'))$('discountNote').value='';
 if($('discountNewAmount'))$('discountNewAmount').textContent=money(x.purchase)+' '+currencyUnit();
 if($('discountTarget'))$('discountTarget').value='';
 if($('discountTargetLabel'))$('discountTargetLabel').textContent='بدون انتقال (ذخیره برای بعد)';
 const targets=discountTransferTargets(x);
 const hint=$('discountTransferHint');if(hint)hint.textContent=targets.length?'اگر خرید مانده‌داری انتخاب شود، مبلغ تخفیف به حساب آن خرید منتقل می‌شود؛ در غیر این صورت برای استفادهٔ بعدی ذخیره می‌شود.':'خرید مانده‌داری برای انتقال وجود ندارد؛ مبلغ تخفیف برای استفادهٔ بعدی ذخیره می‌شود.';
 renderDiscountPoolBox();
 $('discountModal')?.classList.remove('hidden');document.body.style.overflow='hidden';
}
function closeDiscountModal(){const modal=$('discountModal');if(modal)modal.classList.add('hidden');discountTxId=null;document.body.style.overflow=''}
function syncDiscountPreview(kind){
 const x=txs.find(t=>String(t.id)===String(discountTxId));if(!x)return;
 const old=Math.max(0,Number(x.purchase)||0);
 const pctEl=$('discountPercent'),amtEl=$('discountAmount');
 if(discountSyncing)return;discountSyncing=true;
 let amount=0;
 if(kind==='percent'){
  const pct=Math.max(0,Math.min(100,Number(pctEl?.value)||0));amount=Math.round(old*pct/100);
  if(amtEl)amtEl.value=amount?fa(amount):'';
 }else{
  amount=Math.min(old,Math.max(0,Math.round(toRial(amtEl?.value||''))));
  if(amtEl&&num(amtEl.value)>moneyInputValue(old))amtEl.value=fa(moneyInputValue(old));
  if(pctEl)pctEl.value=old&&amount?String(Math.round(amount/old*10000)/100):'';
 }
 const preview=$('discountNewAmount');if(preview)preview.textContent=money(Math.max(0,old-amount))+' '+currencyUnit();
 discountSyncing=false;
}
function saveDiscount(){
 const x=txs.find(t=>String(t.id)===String(discountTxId));if(!x){closeDiscountModal();return}
 if(!canDiscountPurchase(x)){alert('ثبت تخفیف برای این خرید مجاز نیست.');closeDiscountModal();return}
 const old=Math.max(0,Number(x.purchase)||0);
 let amount=Math.round(toRial($('discountAmount')?.value||''));
 let percent=Number($('discountPercent')?.value)||0;
 if(!(amount>0)&&percent>0)amount=Math.round(old*percent/100);
 if(!(amount>0)){alert('درصد یا مبلغ تخفیف را وارد کنید.');return}
 if(amount>=old){alert('مبلغ تخفیف باید کمتر از مبلغ خرید باشد.');return}
 if(percent<=0)percent=old?amount/old*100:0;
 amount=Math.min(amount,old-1);
 const newPurchase=Math.max(0,old-amount);
 const targetId=String($('discountTarget')?.value||'');
 const target=targetId?txs.find(t=>String(t.id)===targetId):null;
 if(target&&(target.deposit||isWithdrawTx(target))){alert('خرید مقصد معتبر نیست.');return}
 const note=String($('discountNote')?.value||'').trim();
 x.originalPurchase=x.originalPurchase==null?old:Number(x.originalPurchase)||old;
 x.purchase=newPurchase;
 x.discount={amount,percent:Math.round(percent*100)/100,oldPurchase:old,newPurchase,at:new Date().toISOString(),by:current?.name||'',targetId:target?target.id:null,targetDesc:target?purchaseDisplayLabel(target):'',note,pooled:!target};
 if(target){
  attachDiscountCredit(target,{fromTxId:x.id,fromDate:x.date||'',fromDesc:purchaseDisplayLabel(x),amount,note});
 }else{
  discountPool=Array.isArray(discountPool)?discountPool:[];
  discountPool.push({id:'dp_'+Date.now()+'_'+Math.floor(Math.random()*9999),amount,fromTxId:x.id,fromDate:x.date||'',fromDesc:purchaseDisplayLabel(x),createdDate:today(),by:current?.name||'',note});
  save(DISCOUNT_POOL_K,discountPool);
 }
 save(TXK,txs);closeDiscountModal();renderAll();
 alert('تخفیف ثبت شد.'+(target?' مبلغ مابه‌التفاوت به خرید انتخاب‌شده منتقل شد.':' مبلغ به‌عنوان اعتبار برای استفادهٔ بعدی ذخیره شد.'));
}
// v233: wiring for the discount modal (open comes from the ledger row, this binds sync/save/close)
$('saveDiscount')?.addEventListener('click',saveDiscount);
document.querySelectorAll('[data-discount-close]').forEach(el=>el.addEventListener('click',closeDiscountModal));
$('discountPercent')?.addEventListener('input',()=>syncDiscountPreview('percent'));
$('discountAmount')?.addEventListener('input',()=>{formatMoneyInput($('discountAmount'));syncDiscountPreview('amount')});
// v235: انتخاب خرید مقصد به‌صورت پنجرهٔ داخلی اپ + اعتبار ذخیره‌شده
$('discountTargetBtn')?.addEventListener('click',openDiscountTargetPicker);
document.querySelectorAll('[data-target-picker-close]').forEach(el=>el.addEventListener('click',closeDiscountTargetPicker));
$('discountTargetModal')?.addEventListener('click',e=>{const b=e.target.closest('[data-discount-target-pick]');if(b){chooseDiscountTarget(b.dataset.discountTargetPick);return}if(e.target.closest('[data-target-picker-close]'))closeDiscountTargetPicker()});
$('discountPoolBox')?.addEventListener('click',e=>{const b=e.target.closest('[data-pool-apply]');if(b)applyPoolCredit(b.dataset.poolApply)});
document.querySelectorAll('[data-supply-card-close]').forEach(el=>el.addEventListener('click',closeSupplyCardModal));
$('supplyCardModal')?.addEventListener('click',e=>{if(e.target.closest('[data-supply-card-close]'))closeSupplyCardModal()});
document.addEventListener('keydown',e=>{if(e.key!=='Escape')return;if(!$('discountTargetModal')?.classList.contains('hidden')){closeDiscountTargetPicker();e.stopImmediatePropagation();return}if(!$('supplyCardModal')?.classList.contains('hidden')){closeSupplyCardModal();e.stopImmediatePropagation();return}if(!$('discountModal')?.classList.contains('hidden'))closeDiscountModal()});
$('invoiceViewerClose')?.addEventListener('click',closeInvoiceViewer);$('invoiceViewerModal')?.addEventListener('click',e=>{if(e.target.closest('[data-close-invoice]'))closeInvoiceViewer()});$('invoiceZoomIn')?.addEventListener('click',()=>setInvoiceViewerZoom(invoiceViewerZoom+.25));$('invoiceZoomOut')?.addEventListener('click',()=>setInvoiceViewerZoom(invoiceViewerZoom-.25));$('invoiceZoomReset')?.addEventListener('click',()=>setInvoiceViewerZoom(1));document.addEventListener('keydown',e=>{if(e.key==='Escape'&&!$('invoiceViewerModal')?.classList.contains('hidden'))closeInvoiceViewer()});$('invoiceViewerImageWrap')?.addEventListener('dblclick',()=>setInvoiceViewerZoom(invoiceViewerZoom>1?1:2));window.addEventListener('resize',()=>{if(!$('invoiceViewerModal')?.classList.contains('hidden'))fitInvoiceImage()});
// Smooth pinch zoom and one-finger panning while zoomed.
(()=>{const wrap=$('invoiceViewerImageWrap');if(!wrap)return;let startDistance=0,startZoom=1,lastMidX=0,lastMidY=0,lastX=0,lastY=0,gesture='';const dist=t=>Math.hypot(t[0].clientX-t[1].clientX,t[0].clientY-t[1].clientY);const mid=t=>({x:(t[0].clientX+t[1].clientX)/2,y:(t[0].clientY+t[1].clientY)/2});wrap.addEventListener('touchstart',e=>{if(e.touches.length===2){gesture='pinch';startDistance=Math.max(1,dist(e.touches));startZoom=invoiceViewerZoom;const m=mid(e.touches);lastMidX=m.x;lastMidY=m.y;e.preventDefault()}else if(e.touches.length===1&&invoiceViewerZoom>1.01){gesture='pan';lastX=e.touches[0].clientX;lastY=e.touches[0].clientY;e.preventDefault()}else gesture='';},{passive:false});wrap.addEventListener('touchmove',e=>{if(gesture==='pinch'&&e.touches.length===2){e.preventDefault();const d=dist(e.touches),m=mid(e.touches);setInvoiceViewerZoom(startZoom*d/startDistance);invoicePanX+=m.x-lastMidX;invoicePanY+=m.y-lastMidY;lastMidX=m.x;lastMidY=m.y;renderInvoiceTransform()}else if(gesture==='pan'&&e.touches.length===1&&invoiceViewerZoom>1.01){e.preventDefault();const t=e.touches[0];invoicePanX+=t.clientX-lastX;invoicePanY+=t.clientY-lastY;lastX=t.clientX;lastY=t.clientY;renderInvoiceTransform()}},{passive:false});const end=e=>{if(e.touches.length===0){gesture='';startDistance=0}else if(e.touches.length===1&&invoiceViewerZoom>1.01){gesture='pan';lastX=e.touches[0].clientX;lastY=e.touches[0].clientY}};wrap.addEventListener('touchend',end,{passive:false});wrap.addEventListener('touchcancel',()=>{gesture='';startDistance=0},{passive:true})})();
document.querySelectorAll('.themeDot').forEach(b=>b.onclick=()=>chooseTheme(b.dataset.theme));loadThemeChoice();document.querySelectorAll('[data-card-view]').forEach(b=>b.onclick=()=>setCardView(b.dataset.cardView));setCardView(loadCardView());const driverLedgerToggle=$('driverLedgerToggle'),driverLedgerModal=$('driverLedgerModal'),driverLedgerScrim=$('driverLedgerScrim'),driverLedgerClose=$('driverLedgerClose');const closeDriverLedger=()=>{driverLedgerModal?.classList.add('hidden');driverLedgerScrim?.classList.add('hidden')};if(driverLedgerToggle)driverLedgerToggle.addEventListener('click',()=>{renderDriverCardSafely();driverLedgerModal?.classList.remove('hidden');driverLedgerScrim?.classList.remove('hidden')});const driverLedgerIcon=$('driverLedgerIcon');if(driverLedgerIcon)driverLedgerIcon.addEventListener('click',()=>{renderDriverCardSafely();driverLedgerModal?.classList.remove('hidden');driverLedgerScrim?.classList.remove('hidden')});if(driverLedgerClose)driverLedgerClose.addEventListener('click',closeDriverLedger);if(driverLedgerScrim)driverLedgerScrim.addEventListener('click',closeDriverLedger);
// v241: بررسی و مغایرت‌گیری حساب
function canReconcile(){return isAdmin()||can('financeReconcile')||/مالی/.test(String(getRole(current)?.name||''))}
function canReconcileLedger(){return isAdmin()||can('financeReconcileLedger')||/مالی/.test(String(getRole(current)?.name||''))}
function sortRecons(){return (Array.isArray(recons)?recons:[]).slice().sort((a,b)=>(Number(b.ts)||Date.parse(b.iso)||0)-(Number(a.ts)||Date.parse(a.iso)||0))}
function renderLastReconcile(){const el=$('lastReconcile');if(!el)return;const last=sortRecons()[0];el.textContent=last?`آخرین مغایرتگیری انجامشده: ${last.date||''} ${last.time||''} توسط ${last.by||''}`:'آخرین مغایرتگیری انجامشده: —';el.title=el.textContent}
let reconcilePeekTimer=null,reconcileConfirmTimer=null;
function reconcilePeek(){const key=$('reconcileKey');if(!key||key.classList.contains('hidden')||key.classList.contains('confirm'))return;if(!canReconcile())return;key.classList.add('expanded');clearTimeout(reconcilePeekTimer);reconcilePeekTimer=setTimeout(()=>{if(!key.classList.contains('confirm'))key.classList.remove('expanded')},5000)}
function registerReconcile(){if(!canReconcile())return;const p=nowParts();recons=Array.isArray(recons)?recons:[];recons.push({id:'rc_'+Date.now()+'_'+Math.floor(Math.random()*1e4),ts:Date.now(),iso:p.iso,date:p.date,time:p.time,by:current?.name||'',byId:current?.id||'',ledger:canReconcileLedger()});save(RECON_K,recons);renderLastReconcile();try{renderLedger()}catch(_e){}const key=$('reconcileKey');if(key){clearTimeout(reconcilePeekTimer);key.classList.add('expanded');key.classList.remove('confirm');void key.offsetWidth;key.classList.add('confirm');clearTimeout(reconcileConfirmTimer);reconcileConfirmTimer=setTimeout(()=>{key.classList.remove('confirm');key.classList.remove('expanded')},3000)}}
async function deleteRecon(id){if(!isAdmin())return;const arr=Array.isArray(recons)?recons:[];const rec=arr.find(r=>String(r.id)===String(id));if(!rec)return;if(!(await window.uiConfirm('این ثبت مغایرت‌گیری حذف شود؟ ردیف آن از گردش حساب برداشته می‌شود.')))return;recons=arr.filter(r=>String(r.id)!==String(id));save(RECON_K,recons);try{addDeletion(RECON_K,String(id))}catch(_e){}renderLastReconcile();try{renderLedger()}catch(_e){}}
const reconcileKeyEl=$('reconcileKey');if(reconcileKeyEl)reconcileKeyEl.addEventListener('click',registerReconcile);
setInterval(reconcilePeek,60000);
document.querySelectorAll('[data-flip-card]').forEach(b=>b.onclick=()=>{const f=$('dashboardFlip');if(f&&f.classList.contains('ready'))f.classList.toggle('flipped')});$('procDraftForm').classList.add('hidden');$('toggleProcDraft').textContent='＋';$('addProcItem').onclick=addProcItem;$('toggleProcDraft').onclick=()=>{const f=$('procDraftForm'),open=f.classList.contains('hidden');animateProcPanel(f,open);$('toggleProcDraft').textContent=open?'×':'＋';$('toggleProcDraft').classList.toggle('is-open',open);$('toggleProcDraft').setAttribute('aria-label',open?'بستن فرم درخواست خرید':'ثبت درخواست خرید');if(open&&!procDraft.length)addProcItem()};$('clearProcDraft').onclick=clearProcDraft;$('submitProcRequest').onclick=submitProcRequest;$('requestDraft').oninput=e=>{const row=e.target.closest('[data-draft]'),field=e.target.closest('[data-prop]');if(!row||!field)return;const i=Number(row.dataset.draft),p=field.dataset.prop;procDraft[i][p]=field.value};$('requestDraft').onclick=e=>{const cal=e.target.closest('[data-open-cal]');if(cal){const inp=cal.parentElement.querySelector('.jalaliInput');openJalaliPicker(inp)}};document.addEventListener('click',e=>{const b=e.target.closest('[data-open-date]');if(b){e.preventDefault();const inp=$(b.dataset.openDate);if(inp)openJalaliPicker(inp);}});document.addEventListener('change',e=>{if(e.target&&e.target.id==='supplyLinkRequest')renderSupplyLinkItems()});$('supplyList').onclick=e=>{const whole=e.target.closest('[data-buy-whole]');if(whole){beginPurchaseRegistration(Number(whole.dataset.buyWhole),null);return}const b=e.target.closest('[data-proc-action]');if(b){if(b.dataset.procAction==='bought')beginPurchaseRegistration(Number(b.dataset.rid),Number(b.dataset.i));else updateProcStatus(Number(b.dataset.rid),Number(b.dataset.i),b.dataset.procAction);return}const ed=e.target.closest('[data-edit-supply]');if(ed){openSupplyEditModal(Number(ed.dataset.editSupply));return}const cn=e.target.closest('[data-cancel-supply]');if(cn){cancelSupplyRequest(Number(cn.dataset.cancelSupply))}};$('supplyArchiveToggle')?.addEventListener('click',()=>{supplyArchiveView=!supplyArchiveView;renderProcurement()});['supplyArchiveFrom','supplyArchiveTo','supplyArchiveText'].forEach(id=>{const el=$(id);if(el){el.addEventListener('input',renderProcurement);if(id!=='supplyArchiveText')el.addEventListener('click',()=>openJalaliPicker(el));}});$('supplyArchiveReset')?.addEventListener('click',()=>{['supplyArchiveFrom','supplyArchiveTo','supplyArchiveText'].forEach(id=>{if($(id))$(id).value=''});renderProcurement()});document.querySelectorAll('[data-list-kind="supply"]').forEach(b=>b.addEventListener('click',()=>{supplyArchiveView=false;renderProcurement()}));$('warehouseList').onclick=e=>{const yes=e.target.closest('[data-warehouse-receive]'),all=e.target.closest('[data-warehouse-receive-request]'),selected=e.target.closest('[data-warehouse-receive-selected]'),freight=e.target.closest('[data-warehouse-freight-save]'),editFreight=e.target.closest('[data-warehouse-freight-edit]'),requestBonus=e.target.closest('[data-warehouse-request-bonus]'),bonus=e.target.closest('[data-warehouse-bonus]');if(requestBonus)openWarehouseRequestBonus(requestBonus.dataset.warehouseRequestBonus);if(bonus)editWarehouseBonus(bonus.dataset.warehouseBonus,Number(bonus.dataset.warehouseBonusIndex));if(yes)updateWarehouseReceipt(yes.dataset.warehouseReceive,Number(yes.dataset.warehouseI),true);if(all)updateWarehouseRequestReceipt(all.dataset.warehouseReceiveRequest,true);if(selected)updateWarehouseSelectedReceipt(selected.dataset.warehouseReceiveSelected);if(freight)saveWarehouseFreight(freight.dataset.warehouseFreightSave,freight.dataset.warehouseBatch);if(editFreight)editWarehouseFreight(editFreight.dataset.warehouseFreightEdit,editFreight.dataset.warehouseBatch)};document.querySelectorAll('[data-warehouse-mode]').forEach(b=>b.onclick=()=>setWarehouseMode(b.dataset.warehouseMode));$('warehouseArchiveToggle')?.addEventListener('click',toggleWarehouseArchive);['warehouseArchiveFrom','warehouseArchiveTo','warehouseArchiveText'].forEach(id=>{const el=$(id);if(el){el.addEventListener('input',renderWarehouse);if(id!=='warehouseArchiveText')el.addEventListener('click',()=>openJalaliPicker(el));}});$('warehouseArchiveReset')?.addEventListener('click',resetWarehouseArchiveSearch);$('quoteList').onclick=e=>{const a=e.target.closest('[data-add-quote]'),f=e.target.closest('[data-finish-quote]'),ed=e.target.closest('[data-edit-response]'),dl=e.target.closest('[data-del-response]'),sv=e.target.closest('[data-save-quote-explanation]'),op=e.target.closest('[data-open-quote-explanation]'),ex=e.target.closest('[data-edit-quote-explanation]'),dex=e.target.closest('[data-delete-quote-explanation]');if(a)addQuoteResponse(a.dataset.addQuote);if(f)finishQuote(f.dataset.finishQuote);if(ed)editQuoteResponse(ed.dataset.editResponse,Number(ed.dataset.ri));if(dl)deleteQuoteResponse(dl.dataset.delResponse,Number(dl.dataset.ri));if(sv)saveQuoteExplanation(sv.dataset.saveQuoteExplanation);if(op)openQuoteExplanation(op.dataset.openQuoteExplanation);if(ex)openQuoteExplanation(ex.dataset.editQuoteExplanation,true);if(dex)deleteQuoteExplanation(dex.dataset.deleteQuoteExplanation)};document.querySelectorAll('.moneyInput,input[inputmode="numeric"]').forEach(el=>el.addEventListener('input',()=>formatMoneyInput(el)));document.addEventListener('input',e=>{if(e.target.matches('input[inputmode="numeric"],.moneyInput'))formatMoneyInput(e.target)});
function syncPermissionAccordionVisibility(){const hideWrap=(id,hide)=>{const wrap=$(id);if(!wrap)return;const hidden=!!hide;wrap.classList.toggle('hidden',hidden);wrap.classList.toggle('permission-hidden',hidden);if(hidden){wrap.hidden=true;wrap.setAttribute('aria-hidden','true');wrap.style.setProperty('display','none','important')}else{wrap.hidden=false;wrap.removeAttribute('aria-hidden');wrap.style.removeProperty('display')}};
 const usersPanel=$('adminPanel'),rolesPanel=$('rolePanel'),pubCard=$('publishBtn')?.closest('.card'),toolsCard=$('exportBtn')?.closest('.card');
 hideWrap('usersAccordion',!usersPanel||usersPanel.classList.contains('hidden')||(!isAdmin()&&!can('manageUsers')));
 hideWrap('rolesAccordion',!rolesPanel||rolesPanel.classList.contains('hidden')||(!isAdmin()&&!can('manageRoles')));
 hideWrap('publishAccordion',!pubCard||pubCard.classList.contains('hidden')||(!isAdmin()&&!can('publish')));
 hideWrap('toolsAccordion',!toolsCard||toolsCard.classList.contains('hidden')||(!isAdmin()&&!can('tools')&&!can('export')&&!can('import')&&!can('deleteAll')));
 const showSettings=isAdmin()||can('settingsView');const settings=$('accountSettingsAccordion');if(settings){settings.classList.toggle('hidden',!showSettings);settings.classList.toggle('permission-hidden',!showSettings);settings.hidden=!showSettings;if(showSettings){settings.removeAttribute('aria-hidden');settings.style.removeProperty('display')}else{settings.setAttribute('aria-hidden','true');settings.style.setProperty('display','none','important')}}
}
window.__refreshPermissionAccordions=syncPermissionAccordionVisibility;
// v290 — دستیار هوشمند، اعلان بروزرسانی و پیام پروندهٔ روز
function updateNotifyEnabled(){try{return localStorage.getItem('saman_update_notify_enabled')!=='0'}catch(_){return true}}
function renderUpdateNotifySetting(){const t=$('updateNotifyToggle'),h=$('updateNotifyHint');if(!t)return;t.checked=updateNotifyEnabled();if(typeof Notification==='undefined'){t.disabled=true;if(h)h.textContent='این مرورگر از اعلان پشتیبانی نمی‌کند.';return}t.disabled=false;if(Notification.permission==='denied'){if(h)h.textContent='اعلان در تنظیمات مرورگر مسدود شده است؛ برای فعال‌سازی از تنظیمات مرورگر اجازه بدهید.'}else if(Notification.permission==='granted'){if(h)h.textContent='فعال است؛ با انتشار نسخهٔ جدید یک اعلان روی گوشی می‌آید.'}else{if(h)h.textContent='برای دریافت اعلان، یک‌بار اجازه بدهید.'}}
function askUpdateNotifyPermissionOnce(){try{if(typeof Notification==='undefined'||!updateNotifyEnabled()||Notification.permission!=='default')return;const key='saman_update_notify_asked_v1_'+String(current?.id||current?.username||'guest');if(localStorage.getItem(key))return;localStorage.setItem(key,'1');Notification.requestPermission().then(()=>{try{renderUpdateNotifySetting()}catch(_){}}).catch(()=>{})}catch(_){}}
function releaseLegacyPushOnce(){try{if(!('serviceWorker' in navigator)||!('PushManager' in window))return;const key='saman_legacy_push_released_v1';if(localStorage.getItem(key))return;localStorage.setItem(key,'1');navigator.serviceWorker.ready.then(reg=>reg.pushManager.getSubscription()).then(sub=>{if(sub)sub.unsubscribe().catch(()=>{})}).catch(()=>{})}catch(_){}}
$('updateNotifyToggle')?.addEventListener('change',async e=>{const on=!!e.target.checked;try{localStorage.setItem('saman_update_notify_enabled',on?'1':'0')}catch(_){}if(on&&typeof Notification!=='undefined'&&Notification.permission==='default'){try{await Notification.requestPermission()}catch(_){}}renderUpdateNotifySetting()});
let __aiCloseTimer=null;
function openAssistant(){const s=$('aiAssistantSheet');if(!s)return;if(__aiCloseTimer){clearTimeout(__aiCloseTimer);__aiCloseTimer=null}s.classList.remove('hidden');s.setAttribute('aria-hidden','false');document.documentElement.classList.add('aiOpen');requestAnimationFrame(()=>s.classList.add('open'));setTimeout(()=>{try{$('aiAssistantClose')?.focus()}catch(_){}},280)}
function closeAssistant(){const s=$('aiAssistantSheet');if(!s)return;s.classList.remove('open');s.setAttribute('aria-hidden','true');document.documentElement.classList.remove('aiOpen');if(__aiCloseTimer)clearTimeout(__aiCloseTimer);__aiCloseTimer=setTimeout(()=>{s.classList.add('hidden');__aiCloseTimer=null},360)}
$('aiAssistantBtn')?.addEventListener('click',e=>{e.preventDefault();openAssistant()});
$('aiAssistantClose')?.addEventListener('click',closeAssistant);
$('aiAssistantSheet')?.addEventListener('click',e=>{if(e.target.closest('[data-ai-close]')||e.target.id==='aiAssistantSheet')closeAssistant()});
document.addEventListener('keydown',e=>{if(e.key==='Escape'){const s=$('aiAssistantSheet');if(s&&!s.classList.contains('hidden'))closeAssistant()}});
try{const _vb=document.querySelector('meta[name="saman-build"]')?.content;if(_vb&&$('appVersionText'))$('appVersionText').textContent=_vb}catch(_){}
setInterval(()=>{if(!current)return;runFundDayAutomation()},6000);
const _showAppV290=showApp;showApp=function(){const r=_showAppV290.apply(this,arguments);setTimeout(()=>{try{renderFundDayBanner();renderUpdateNotifySetting();askUpdateNotifyPermissionOnce();releaseLegacyPushOnce()}catch(_){}},900);return r};
async function boot(){try{const __build=(document.querySelector('meta[name="saman-build"]')?.content||'');
if(__build){
 const BK='saman_app_build_v1',GK='saman_logout_build_v1',PK='saman_pending_update_v1',CK='saman_update_celebrate_v1';
 let __prev=null,__guard=null,__pend=null;
 try{__prev=localStorage.getItem(BK)}catch(_){}
 try{__guard=localStorage.getItem(GK)}catch(_){}
 try{__pend=localStorage.getItem(PK)}catch(_){}
 const __mismatch=!!(__prev&&__prev!==__build);
 if(__pend||__mismatch){
  if(__guard!==__build){
   try{localStorage.setItem(GK,__build)}catch(_){}
   try{localStorage.setItem(CK,'1')}catch(_){}
   try{localStorage.removeItem(PK)}catch(_){}
   try{sessionStorage.removeItem('bazargani_session_v1')}catch(_){}
   try{localStorage.removeItem('bazargani_session_v1')}catch(_){}
   try{const __u=new URL(location.href);__u.searchParams.set('__saman_refresh',String(Date.now()));location.replace(__u.toString())}catch(_){location.reload()}
   return
  }
  try{localStorage.setItem(BK,__build)}catch(_){}
  try{localStorage.removeItem(PK)}catch(_){}
  try{localStorage.removeItem(CK)}catch(_){}
  try{if(window.__samanHideUpdateCover)window.__samanHideUpdateCover()}catch(_){}
 }else if(!__prev){
  try{localStorage.setItem(BK,__build)}catch(_){}
 }
}}catch(_){}try{await hydrateDevice()}catch(_he){console.warn('hydrateDevice failed',_he)}roles=load(RK,roles||null);if(roles){let changed=false;roles=roles.map(r=>{const np=normalizePerms(r.permissions);if(JSON.stringify(np)!==JSON.stringify(r.permissions||{}))changed=true;return {...r,permissions:np}});if(changed)save(RK,roles)}users=load(UK,users||[]);txs=load(TXK,txs||[]);procurement=load(PROC_K,procurement||[]);quotes=load(QUOTE_K,quotes||[]);driverFunds=load(FUND_K,driverFunds||[]);try{migrateInvoicePhotosLocal()}catch(_mp){}pruneEmptyDirtyKeys();if(!roles){roles=[{id:'manager',name:'مدیر',desc:'دسترسی کامل مدیریتی',permissions:{home:true,add:true,ledger:true,manage:true,export:true,import:true,deleteAll:true,publish:true,viewerUpdate:true,procurement:false}},{id:'viewer',name:'تماشاگر',desc:'مشاهده اطلاعات و دریافت بروزرسانی',permissions:{...defaultPermissions}}];save(RK,roles)}if(!users.length)users=[{id:'admin',name:'عادل مجیری',username:'admin',role:'admin',roleId:'manager'}];if(!users.some(u=>u.role==='admin'))users.unshift({id:'admin',name:'عادل مجیری',username:'admin',role:'admin',roleId:'manager'});users=users.map(({passwordHash,...u})=>{if(!u.roleId)u.roleId=u.role==='admin'?'manager':'viewer';if(!Array.isArray(u.roleIds))u.roleIds=[u.roleId];return u;});save(UK,users);save(PROC_K,procurement);save(QUOTE_K,quotes);
 // Reuse a valid Supabase session to avoid asking for credentials on every app reopen.
 // v218: بازیابی نشست ذخیره‌شدهٔ Supabase، مستقل از sessionStorage و مقاوم در برابر قطعی/مسدودی شبکه.
 try{
  if(supabase){
   const got=await getSessionSafe();
   const session=got?.session;
   if(session&&session.user){
    cloudUser=session.user;cloudReady=true;
    try{syncInvoicePhotosCloud()}catch(_sp){}
    const uname=String(session.user.email||'').split('@')[0].toLowerCase();
    let found=users.find(x=>String(x.username).toLowerCase()===uname);
    if(!found){try{await pullCloudState(false);found=users.find(x=>String(x.username).toLowerCase()===uname)}catch(_){}}
    if(found){
     current=found;showApp();
     connectCloudRealtime().catch(()=>{});
     pullCloudState(false).then(()=>{const fresh=users.find(x=>String(x.username).toLowerCase()===uname);if(fresh){current=fresh;showApp()}}).catch(e=>{console.warn('Background session refresh failed',e);try{if(typeof showConnLock==='function')showConnLock()}catch(_){}showCloudNotice('برنامه با اطلاعات ذخیره‌شدهٔ همین دستگاه باز شد؛ اتصال به سرور برقرار نشد.')});
     return;
    }
   }
  }
 }catch(e){console.warn('Session restore skipped',e)}
 try{const lu=localStorage.getItem('bazargani_last_user_v1');if(lu&&$('loginUser')&&!$('loginUser').value)$('loginUser').value=lu}catch(_){}
 restoreSession();}

// v140: account password settings. Passwords live only in Supabase Auth, never in app state or localStorage.
async function changeOwnPassword(){
 if(!current){alert('ابتدا وارد حساب شو.');return}
 const old=$('settingsCurrentPassword').value,newp=$('settingsNewPassword').value,confirmP=$('settingsConfirmPassword').value;
 if(!old||!newp||!confirmP){alert('هر سه فیلد رمز را کامل کن.');return}
 if(!isStrongPassword(newp)){alert('رمز جدید باید حداقل ۱۰ نویسه و شامل حرف بزرگ، حرف کوچک و عدد باشد.');return}
 if(newp!==confirmP){alert('تکرار رمز جدید با آن مطابقت ندارد.');return}
 const idx=users.findIndex(u=>String(u.id)===String(current.id)||String(u.username).toLowerCase()===String(current.username||'').toLowerCase());
 if(idx<0){alert('حساب کاربری پیدا نشد.');return}
 const localUser=users[idx];
 // Login is online-based: validate the old password against the actual authenticated account.
 if(!(supabase&&cloudUser)){alert('برای تغییر رمز، اتصال آنلاین لازم است؛ دوباره با حساب خود وارد شو.');return}
 try{
  const {data,error}=await supabase.auth.signInWithPassword({email:usernameEmail(localUser.username),password:old});
  if(error||!data?.user)throw error||new Error('تأیید رمز فعلی انجام نشد.');
  cloudUser=data.user;
  const {error:updateError}=await supabase.auth.updateUser({password:newp});
  if(updateError)throw updateError;
 }catch(e){console.error('Password change verification failed',e);alert(e?.message?.includes('Invalid login credentials')?'رمز عبور فعلی با حساب آنلاین مطابقت ندارد.':('تغییر رمز انجام نشد: '+(e?.message||'خطای اتصال')));return}
 users[idx]={...localUser};current=users[idx];save(UK,users);
 ['settingsCurrentPassword','settingsNewPassword','settingsConfirmPassword'].forEach(id=>$(id).value='');
 if(supabase&&cloudUser)pushCloudState().catch(e=>console.warn('Password metadata sync failed',e));
 alert('رمز عبور با موفقیت تغییر کرد.');
}
$('changeOwnPassword')?.addEventListener('click',changeOwnPassword);
window.addEventListener('focus',()=>{runFundDayAutomation()});document.addEventListener('visibilitychange',()=>{if(!document.hidden){runFundDayAutomation()}});
document.addEventListener('click',async e=>{const b=e.target.closest('[data-reset-password]');if(!b||!isAdmin())return;const u=users.find(x=>String(x.id)===String(b.dataset.resetPassword));if(!u||u.role==='admin'){alert('رمز حساب مدیر اصلی از این قسمت قابل تنظیم نیست.');return}const p=await window.uiPrompt('رمز عبور جدید برای «'+u.name+'» را وارد کن (حداقل ۱۰ نویسه، شامل حرف بزرگ و کوچک و عدد):');if(p===null)return;if(!isStrongPassword(p)){alert('رمز باید حداقل ۱۰ نویسه و شامل حرف بزرگ، حرف کوچک و عدد باشد.');return}if(!(await window.uiConfirm('رمز ورود آنلاین حساب «'+u.username+'» هم تغییر کند؟')))return;try{if(!supabase||!cloudUser)throw new Error('ابتدا با حساب مدیر آنلاین وارد شو.');const {data,error}=await supabase.functions.invoke('manage-saman-user',{body:{action:'reset',username:u.username,password:p}});if(error)throw error;if(!data?.ok)throw new Error(data?.error||'تغییر رمز آنلاین ناموفق بود.');save(UK,users);await pushCloudState();alert('رمز ورود آنلاین کاربر تغییر کرد. رمز جدید را به کاربر بده.');}catch(err){console.error('Reset online password failed',err);alert('رمز تغییر نکرد: '+(err.message||'خطای اتصال')+'\nاگر نسخه جدید سرویس هنوز منتشر نشده، ابتدا کد جدید سرویس مدیریت کاربران را منتشر کن.')}});
// Keep cross-device data fresh: refresh as soon as the tab becomes visible or regains focus.
window.refreshCloudIfChanged=refreshCloudIfChanged;
window.addEventListener('focus',()=>{if(typeof refreshCloudIfChanged==='function')refreshCloudIfChanged()});
document.addEventListener('visibilitychange',()=>{if(!document.hidden&&typeof refreshCloudIfChanged==='function')refreshCloudIfChanged()});
window.addEventListener('online',()=>{if(typeof refreshCloudIfChanged==='function')refreshCloudIfChanged()});

/* ================= v213: driver-fund transfers, splitting, and cashbox charge from driver funds ================= */
function eligibleFundsToday(){const key=dateKey(today());return driverFunds.filter(f=>fundHomeDayOf(f,today())===key&&!fundReturnMarked(f)&&fundAvailable(f)>0.000001)}
function driverFundTransferToCashbox(fundId,amount,note){const f=driverFunds.find(x=>String(x.id)===String(fundId));if(!f)return false;const amt=Math.round(Number(amount)||0);if(amt<=0||amt>fundTransferableAmount(f)+0.000001)return false;const dt=today(),txId=Date.now()+Math.floor(Math.random()*999999);const alloc={id:'fa_'+txId,date:dt,amount:amt,kind:'cashbox',desc:note||'انتقال به تنخواه',by:current?.name||'',txId};f.allocations=f.allocations||[];f.allocations.push(alloc);fundClearCarryIfSettled(f);save(FUND_K,driverFunds);txs.push({id:txId,date:dt,desc:'انتقال به تنخواه از واریزی کارت رانندگان: '+(f.desc||''),deposit:amt,depositType:'cashbox',purchase:0,freight:0,purchaseSource:'',freightSource:'',purchaseCash:0,purchaseDriver:0,freightCash:0,freightDriver:0,driverFundId:f.id,driverFundAllocationId:alloc.id,driverFundKind:'cashbox'});save(TXK,txs);return true}
function splitDriverFund(fundId,amount){if(!can('fundSplit'))return false;const f=driverFunds.find(x=>String(x.id)===String(fundId));if(!f)return false;if(fundReturnMarked(f)||fundReturned(f)>0)return false;const orig=Math.max(0,Number(f.amount)||0);const avail=fundTransferableAmount(f);const amt=Math.round(Number(amount)||0);if(avail<=0||amt<=0||amt>=orig||amt>avail)return false;const rest=orig-amt;const nf={id:'df_'+Date.now()+'_'+Math.floor(Math.random()*9999),date:f.date||today(),desc:f.desc||'واریزی کارت رانندگان',ref:(f.ref||'')?'تفکیک‌شده از '+String(f.ref):'واریزی تفکیک‌شده',amount:amt,createdBy:f.createdBy||current?.name||'',allocations:[],returned:0,splitFrom:f.id,splitAt:today(),splitBy:current?.name||'',carriedFrom:f.carriedFrom,carriedTo:f.carriedTo,carriedAt:f.carriedAt,carriedBy:f.carriedBy};f.amount=rest;f.editedBy=current?.name||'';f.splitInto=nf.id;driverFunds.push(nf);save(FUND_K,driverFunds);return true}
function closeFundActModal(id){const el=document.getElementById(id);if(el)el.remove();document.body.style.overflow=''}
function openFundTransferModal(fundId){const f=driverFunds.find(x=>String(x.id)===String(fundId));if(!f)return;if(!canUseFunds()){alert('دسترسی انتقال واریزی به تنخواه برای این نقش فعال نیست.');return}const avail=fundTransferableAmount(f);if(avail<=0){alert('ماندهٔ قابل استفاده‌ای برای انتقال به تنخواه وجود ندارد.');return}closeFundActModal('fundTransferModal');const overlay=document.createElement('div');overlay.id='fundTransferModal';overlay.className='fundActOverlay';overlay.innerHTML=`<form class="fundActCard" role="dialog" aria-modal="true" aria-labelledby="fundTransferTitle"><div class="fundActHead"><b id="fundTransferTitle">انتقال به تنخواه</b><button type="button" class="fundActClose" aria-label="بستن">×</button></div><div class="fundActMeta"><span>${esc(f.desc||'واریزی کارت رانندگان')}</span><small>${fundIsPendingCarry(f)?'مانده قابل انتقال':'مانده قابل استفاده'}: ${money(avail)} ${currencyUnit()}</small></div><label for="fundTransferAmount">مبلغ انتقال (${currencyUnit()})</label><input id="fundTransferAmount" class="finput moneyInput" inputmode="numeric" value="${fa(moneyInputValue(avail))}" autocomplete="off">${fundIsPendingCarry(f)?'<div class="fundActNote">این واریزی به '+fundCarryDayLabel(fundCarriedTarget(f))+' منتقل شده است؛ مبلغی که امروز انتقال می‌دهید از آن کم می‌شود و بقیه به‌عنوان واریزی منتقل‌شده برای '+fundCarryDayLabel(fundCarriedTarget(f))+' می‌ماند.</div>':''}<div class="fundActError" role="alert"></div><div class="fundActActions"><button type="button" class="fundActCancel">انصراف</button><button type="submit" class="primary">ثبت انتقال</button></div></form>`;document.body.appendChild(overlay);document.body.style.overflow='hidden';overlay.querySelector('.fundActClose').onclick=()=>closeFundActModal('fundTransferModal');overlay.querySelector('.fundActCancel').onclick=()=>closeFundActModal('fundTransferModal');overlay.addEventListener('click',e=>{if(e.target===overlay)closeFundActModal('fundTransferModal')});const input=overlay.querySelector('#fundTransferAmount'),err=overlay.querySelector('.fundActError');input.addEventListener('input',()=>{input.value=input.value?fa(num(input.value)):''});overlay.querySelector('form').onsubmit=e=>{e.preventDefault();const val=toRial(input.value);if(val<=0){err.textContent='مبلغ انتقال را وارد کن.';return}if(val>fundTransferableAmount(f)+0.000001){err.textContent='مبلغ بیشتر از ماندهٔ قابل استفادهٔ این واریزی است.';return}if(!driverFundTransferToCashbox(f.id,val,'انتقال به تنخواه')){err.textContent='انتقال انجام نشد؛ دوباره تلاش کن.';return}closeFundActModal('fundTransferModal');try{renderAll()}catch(_e){}try{renderDriverFunds()}catch(_e2){}alert('انتقال به تنخواه ثبت شد و در گردش حساب آمد.')}}
function openFundSplitModal(fundId){const f=driverFunds.find(x=>String(x.id)===String(fundId));if(!f)return;if(!can('fundSplit')){alert('دسترسی تفکیک واریزی برای این سمت فعال نیست.');return}const orig=Math.max(0,Number(f.amount)||0);const avail=fundTransferableAmount(f);if(fundReturnMarked(f)||orig<=0||avail<=0){alert('ماندهٔ قابل استفاده‌ای برای تفکیک این واریزی وجود ندارد.');return}closeFundActModal('fundSplitModal');const overlay=document.createElement('div');overlay.id='fundSplitModal';overlay.className='fundActOverlay';overlay.innerHTML=`<form class="fundActCard" role="dialog" aria-modal="true" aria-labelledby="fundSplitTitle"><div class="fundActHead"><b id="fundSplitTitle">تفکیک واریزی</b><button type="button" class="fundActClose" aria-label="بستن">×</button></div><div class="fundActMeta"><span>${esc(f.desc||'واریزی کارت رانندگان')}</span><small>مبلغ کل: ${money(orig)} ${currencyUnit()} • ${fundIsPendingCarry(f)?'مانده قابل تفکیک':'مانده قابل استفاده'}: ${money(avail)} ${currencyUnit()}</small></div><label for="fundSplitAmount">مبلغی که تفکیک می‌شود (${currencyUnit()})</label><input id="fundSplitAmount" class="finput moneyInput" inputmode="numeric" placeholder="مثلاً ${fa(moneyInputValue(Math.floor(avail/2)))}" autocomplete="off"><div class="fundActNote">این مبلغ به‌عنوان یک واریزی جداگانه با همان نام راننده ثبت می‌شود و از مبلغ اصلی کم می‌گردد.</div>${fundIsPendingCarry(f)?'<div class="fundActNote">این واریزی به '+fundCarryDayLabel(fundCarriedTarget(f))+' منتقل شده است؛ پس از تفکیک، هر دو تیکه به‌عنوان واریزی منتقل‌شده در نظر گرفته می‌شوند و در فهرست '+fundCarryDayLabel(fundCarriedTarget(f))+' می‌آیند.</div>':''}<div class="fundActError" role="alert"></div><div class="fundActActions"><button type="button" class="fundActCancel">انصراف</button><button type="submit" class="primary">ثبت تفکیک</button></div></form>`;document.body.appendChild(overlay);document.body.style.overflow='hidden';overlay.querySelector('.fundActClose').onclick=()=>closeFundActModal('fundSplitModal');overlay.querySelector('.fundActCancel').onclick=()=>closeFundActModal('fundSplitModal');overlay.addEventListener('click',e=>{if(e.target===overlay)closeFundActModal('fundSplitModal')});const input=overlay.querySelector('#fundSplitAmount'),err=overlay.querySelector('.fundActError');input.addEventListener('input',()=>{input.value=input.value?fa(num(input.value)):''});overlay.querySelector('form').onsubmit=e=>{e.preventDefault();const val=toRial(input.value);if(val<=0){err.textContent='مبلغ تفکیک را وارد کن.';return}if(val>=orig){err.textContent='مبلغ تفکیک باید کمتر از مبلغ کل واریزی باشد.';return}if(val>avail){err.textContent='مبلغ تفکیک نمی‌تواند از ماندهٔ قابل استفاده بیشتر باشد.';return}if(!splitDriverFund(f.id,val)){err.textContent='تفکیک انجام نشد؛ دوباره تلاش کن.';return}closeFundActModal('fundSplitModal');try{renderAll()}catch(_e){}try{renderDriverFunds()}catch(_e2){}alert('واریزی تفکیک شد؛ دو واریزی جداگانه با همان نام راننده ساخته شد.')}}
function openFundPicker(initialUses,onConfirm){closeFundActModal('fundPickerModal');const funds=eligibleFundsToday();const init={};[...(Array.isArray(initialUses)?initialUses:[])].forEach(u=>{init[String(u.fundId)]=Number(u.amount)||0});const overlay=document.createElement('div');overlay.id='fundPickerModal';overlay.className='fundPickerOverlay';overlay.innerHTML=`<div class="fundPickerCard" role="dialog" aria-modal="true" aria-labelledby="fundPickerTitle"><div class="fundPickerHead"><b id="fundPickerTitle">انتخاب از واریزی‌های کارت رانندگان</b><button type="button" class="fundPickerClose" aria-label="بستن">×</button></div><p class="fundPickerHint">مبلغی که از هر واریزی برداشت می‌شود را وارد کن. فقط واریزی‌های امروز که ماندهٔ قابل استفاده دارند نمایش داده می‌شوند.</p><div class="fundPickerList">${funds.length?funds.map(f=>`<label class="fundPickRow"><span class="fundPickInfo"><b>${esc(f.desc||'واریزی کارت رانندگان')}</b><small>مانده: ${money(fundAvailable(f))} ${currencyUnit()}</small></span><input class="finput moneyInput" inputmode="numeric" data-pick-fund="${esc(f.id)}" data-pick-max="${fundAvailable(f)}" value="${init[String(f.id)]?fa(moneyInputValue(init[String(f.id)])):''}" placeholder="مبلغ"></label>`).join(''):'<div class="fundPickerEmpty">واریزی قابل استفاده‌ای برای امروز وجود ندارد.</div>'}</div><div class="fundPickerTotal">جمع انتخاب: <b data-pick-total>۰ ${currencyUnit()}</b></div><div class="fundPickerActions"><button type="button" class="outline fundPickCancel">انصراف</button><button type="button" class="primary fundPickConfirm"${funds.length?'':' disabled'}>تأیید انتخاب</button></div></div>`;document.body.appendChild(overlay);document.body.style.overflow='hidden';const close=()=>closeFundActModal('fundPickerModal');overlay.querySelector('.fundPickerClose').onclick=close;overlay.querySelector('.fundPickCancel').onclick=close;overlay.addEventListener('click',e=>{if(e.target===overlay)close()});const totalEl=overlay.querySelector('[data-pick-total]');const recalc=()=>{let t=0;overlay.querySelectorAll('[data-pick-fund]').forEach(inp=>{const mx=Number(inp.dataset.pickMax)||0;let v=toRial(inp.value);if(v>mx){v=mx;inp.value=fa(moneyInputValue(mx))}t+=Math.max(0,v)});totalEl.textContent=money(t)+' '+currencyUnit()};overlay.querySelectorAll('[data-pick-fund]').forEach(inp=>{inp.addEventListener('input',()=>{inp.value=inp.value?fa(num(inp.value)):'';recalc()})});recalc();overlay.querySelector('.fundPickConfirm').onclick=()=>{const uses=[];let bad=false;overlay.querySelectorAll('[data-pick-fund]').forEach(inp=>{const v=Math.round(toRial(inp.value)||0);if(v>0){const mx=Number(inp.dataset.pickMax)||0;if(v>mx+0.000001){bad=true;return}uses.push({fundId:String(inp.dataset.pickFund),amount:v})}});if(bad){alert('مبلغ یکی از واریزی‌ها بیشتر از ماندهٔ قابل استفادهٔ آن است.');return}close();onConfirm(uses)}}
/* ================= v224: سبد «تعهد روزهای بعد» — تسویهٔ تدریجی از واریزی روزهای بعد ================= */
function openPurchaseBaskets(){return (Array.isArray(txs)?txs:[]).filter(t=>t&&!t.deposit&&!(t.personId&&!isWithdrawTx(t))&&t.purchaseBasket&&Number(t.purchaseBasket.remaining||0)>0.000001)}
function basketSettledTotal(t){return (Array.isArray(t&&t.purchaseBasket&&t.purchaseBasket.settlements)?t.purchaseBasket.settlements:[]).reduce((a,s)=>a+Math.max(0,Number(s&&s.amount)||0),0)}
function canSettleBaskets(){return isAdmin()||canUseFunds()||canManageFunds()}
function renderPurchaseBaskets(){const box=$('purchaseBasketList');if(!box)return;const arr=openPurchaseBaskets();if(!arr.length){box.innerHTML='<div class="fundMeta">در حال حاضر تعهد بازی وجود ندارد.</div>';return}const canSettle=canSettleBaskets();box.innerHTML=arr.map(t=>{const b=t.purchaseBasket,remaining=Math.max(0,Number(b.remaining)||0),settled=basketSettledTotal(t);return `<div class="basketCard"><div class="basketTop"><div><b>${esc(t.desc||'خرید')}</b><div class="fundMeta">تاریخ خرید: ${esc(t.date||'')} · مبلغ خرید: ${money(t.purchase||0)} ${currencyUnit()}</div></div><span class="statusPill pending">مانده تعهد: ${money(remaining)} ${currencyUnit()}</span></div><div class="fundNums"><div><small>کل تعهد</small><b>${money(b.amount||0)} ${currencyUnit()}</b></div><div><small>تسویه‌شده</small><b>${money(settled)} ${currencyUnit()}</b></div><div><small>مانده</small><b>${money(remaining)} ${currencyUnit()}</b></div></div>${(b.settlements||[]).length?`<div class="fundMeta">${b.settlements.map(s=>`• ${esc(s.date||'')} — ${esc(s.desc||'کارت رانندگان')}: ${money(s.amount)} ${currencyUnit()}`).join('<br>')}</div>`:''}${canSettle?`<div class="fundActions"><button class="primary" type="button" data-basket-settle="${esc(t.id)}">تسویه تعهد (تنخواه / واریزی‌های امروز)</button></div>`:''}</div>`}).join('')}
function openBasketSettlePicker(txId){const t=txs.find(x=>String(x.id)===String(txId));if(!t||!t.purchaseBasket)return;if(!canSettleBaskets()){alert('دسترسی تسویهٔ تعهد برای این نقش فعال نیست.');return}const remaining=Math.max(0,Number(t.purchaseBasket.remaining)||0);if(remaining<=0.000001){alert('این تعهد قبلاً تسویه شده است.');return}const funds=eligibleFundsToday();const cashAvail=Math.max(0,cashboxAvailableBalance());const cashMax=Math.min(remaining,cashAvail);closeFundActModal('basketSettleModal');const overlay=document.createElement('div');overlay.id='basketSettleModal';overlay.className='fundPickerOverlay';overlay.innerHTML=`<div class="fundPickerCard" role="dialog" aria-modal="true" aria-labelledby="basketSettleTitle"><div class="fundPickerHead"><b id="basketSettleTitle">تسویهٔ تعهد روزهای بعد</b><button type="button" class="fundPickerClose" aria-label="بستن">×</button></div><p class="fundPickerHint">مبلغی که از تنخواه یا هر واریزی امروز برای تسویهٔ این تعهد برداشت می‌شود را وارد کن. ماندهٔ تعهد: ${money(remaining)} ${currencyUnit()}</p><div class="fundPickerList"><label class="fundPickRow"><span class="fundPickInfo"><b>تنخواه</b><small>مانده قابل استفاده: ${money(cashAvail)} ${currencyUnit()}</small></span><input class="finput moneyInput" inputmode="numeric" data-basket-cashbox data-pick-max="${cashMax}" placeholder="مبلغ"${cashMax>0.000001?'':' disabled'}></label>${funds.length?funds.map(f=>`<label class="fundPickRow"><span class="fundPickInfo"><b>${esc(f.desc||'واریزی کارت رانندگان')}</b><small>مانده: ${money(fundAvailable(f))} ${currencyUnit()}</small></span><input class="finput moneyInput" inputmode="numeric" data-basket-pick="${esc(f.id)}" data-pick-max="${fundAvailable(f)}" placeholder="مبلغ"></label>`).join(''):'<div class="fundPickerEmpty">واریزی قابل استفاده‌ای برای امروز وجود ندارد.</div>'}</div><div class="fundPickerTotal">جمع انتخاب: <b data-basket-total>۰ ${currencyUnit()}</b></div><div class="fundPickerActions"><button type="button" class="outline fundPickCancel">انصراف</button><button type="button" class="primary fundPickConfirm"${(funds.length||cashMax>0.000001)?'':' disabled'}>ثبت تسویه</button></div></div>`;document.body.appendChild(overlay);document.body.style.overflow='hidden';const close=()=>closeFundActModal('basketSettleModal');overlay.querySelector('.fundPickerClose').onclick=close;overlay.querySelector('.fundPickCancel').onclick=close;overlay.addEventListener('click',e=>{if(e.target===overlay)close()});const totalEl=overlay.querySelector('[data-basket-total]');const recalc=()=>{let sum=0;overlay.querySelectorAll('[data-pick-max]').forEach(inp=>{const mx=Number(inp.dataset.pickMax)||0;let v=toRial(inp.value);if(v>mx){v=mx;inp.value=fa(moneyInputValue(mx))}sum+=Math.max(0,v)});totalEl.textContent=money(sum)+' '+currencyUnit();totalEl.style.color=sum>remaining+0.000001?'#c0392b':''};overlay.querySelectorAll('[data-pick-max]').forEach(inp=>{inp.addEventListener('input',()=>{inp.value=inp.value?fa(num(inp.value)):'';recalc()})});recalc();overlay.querySelector('.fundPickConfirm').onclick=()=>{const uses=[];let bad=false;let cash=0;overlay.querySelectorAll('[data-basket-pick]').forEach(inp=>{const v=Math.round(toRial(inp.value)||0);if(v>0){const mx=Number(inp.dataset.pickMax)||0;if(v>mx+0.000001){bad=true;return}uses.push({fundId:String(inp.dataset.basketPick),amount:v})}});const cashInp=overlay.querySelector('[data-basket-cashbox]');if(cashInp){cash=Math.round(toRial(cashInp.value)||0);if(cash>0){const mx=Number(cashInp.dataset.pickMax)||0;if(cash>mx+0.000001)bad=true}}if(bad){alert('مبلغ یکی از منابع بیشتر از ماندهٔ قابل استفادهٔ آن است.');return}const sum=uses.reduce((a,x)=>a+x.amount,0)+cash;if(sum<=0){alert('مبلغی برای تسویه انتخاب کن.');return}if(sum>remaining+0.000001){alert('جمع تسویه نمی‌تواند از ماندهٔ تعهد بیشتر باشد.');return}close();settlePurchaseBasket(txId,uses,cash)}}
function settlePurchaseBasket(txId,uses,cashboxAmount){const t=txs.find(x=>String(x.id)===String(txId));if(!t||!t.purchaseBasket)return;const b=t.purchaseBasket;let remaining=Math.max(0,Number(b.remaining)||0);const stamp=Date.now();let total=0;let count=0;let cashTotal=0;(Array.isArray(uses)?uses:[]).forEach((u,i)=>{const fund=driverFunds.find(x=>String(x.id)===String(u.fundId));if(!fund||!fundEligibleForPurchase(fund)||u.amount>fundAvailable(fund)+0.000001)return;const allocId='fa_'+t.id+'_basket_'+stamp+'_'+i;fund.allocations=fund.allocations||[];fund.allocations.push({id:allocId,date:today(),amount:u.amount,kind:'purchase',desc:(t.desc||'خرید')+' · تسویه تعهد روزهای بعد',by:current?.name||'',txId:t.id,basket:true});t.driverFundUses=Array.isArray(t.driverFundUses)?t.driverFundUses:[];t.driverFundUses.push({fundId:fund.id,amount:u.amount,desc:fund.desc||'کارت رانندگان',date:today(),basket:true});b.settlements=Array.isArray(b.settlements)?b.settlements:[];b.settlements.push({fundId:fund.id,allocationId:allocId,amount:u.amount,date:today(),desc:fund.desc||'کارت رانندگان',fundDate:fund.date||'',by:current?.name||''});total+=u.amount;count++});const cash=Math.max(0,Math.round(Number(cashboxAmount)||0));if(cash>0&&cash<=remaining-total+0.000001){b.settlements=Array.isArray(b.settlements)?b.settlements:[];b.settlements.push({source:'cashbox',amount:cash,date:today(),desc:'تنخواه',by:current?.name||''});total+=cash;cashTotal+=cash}if(!count&&!(cashTotal>0)){alert('تسویه انجام نشد؛ دوباره تلاش کن.');return}const driverTotal=total-cashTotal;remaining=Math.max(0,remaining-total);b.remaining=remaining;if(driverTotal>0&&!isWithdrawTx(t))t.purchaseDriver=(Number(t.purchaseDriver)||0)+driverTotal;if(remaining<=0.000001){b.remaining=0;b.settledDate=today();b.settledBy=current?.name||'';if(!/از سبد استفاده شده/.test(String(t.desc||'')))t.desc=(t.desc||'')+' · از سبد استفاده شده'}save(FUND_K,driverFunds);save(TXK,txs);try{renderAll()}catch(_e){}try{renderDriverFunds()}catch(_e2){}alert(remaining<=0.000001?'تعهد کامل تسویه شد و حساب این خرید به صفر رسید.':'بخشی از تعهد تسویه شد. مانده تعهد: '+money(remaining)+' '+currencyUnit())}
$('purchaseBasketList')?.addEventListener('click',e=>{const b=e.target.closest('[data-basket-settle]');if(b)openBasketSettlePicker(b.dataset.basketSettle)});
/* ================= v219: ورود فقط با اتصال واقعی + قفل همهٔ تراکنش‌های کارت رانندگان + دریافت جزئی انبار ================= */

/* ---------- ۱) گیت اتصال: بدون سرور، ورود انجام نمی‌شود ---------- */
let __serverOnline=false,__entryGateActive=false,__connWatchTimer=null,__connWatchTick=null;
function serverReachable(timeoutMs){
 return new Promise(resolve=>{
  let settled=false,timer=null;
  const done=v=>{if(!settled){settled=true;resolve(v)}};
  const finish=v=>{try{if(timer)clearTimeout(timer)}catch(_){}done(v)};
  const isJsonBody=res=>{
   if(!res)return Promise.resolve(false);
   const ct=String((res.headers&&res.headers.get&&res.headers.get('content-type'))||'').toLowerCase();
   if(ct.indexOf('json')>-1)return Promise.resolve(true);
   return res.text().then(b=>{try{const j=JSON.parse(b);return !!(j&&typeof j==='object')}catch(_){return false}}).catch(()=>false);
  };
  try{
   const ctl=new AbortController();
   timer=setTimeout(()=>{try{ctl.abort()}catch(_){}done(false)},Math.max(1500,Number(timeoutMs)||5000));
   const opts={method:'GET',cache:'no-store',headers:{apikey:SUPABASE_PUBLISHABLE_KEY},signal:ctl.signal};
   // (۱) سرویس احراز هویت: پاسخ باید JSON واقعی باشد، نه صفحهٔ اپراتور/پروکسی با کد ۲۰۰.
   const authProbe=fetch(SUPABASE_URL+'/auth/v1/health',opts)
    .then(res=>{
     if(!res||!res.ok)return false;
     const ct=String((res.headers&&res.headers.get&&res.headers.get('content-type'))||'').toLowerCase();
     if(ct.indexOf('json')>-1)return true;
     return res.text().then(b=>{try{const j=JSON.parse(b);return !!(j&&typeof j==='object'&&(j.name||j.version||j.description))}catch(_){return false}}).catch(()=>false);
    }).catch(()=>false);
   // (۲) سرویس داده: باید واقعاً پاسخ دهد؛ هر کد HTTP با بدنهٔ JSON یعنی سرور بالاست.
   const dataProbe=fetch(SUPABASE_URL+'/rest/v1/',opts).then(res=>isJsonBody(res)).catch(()=>false);
   Promise.all([authProbe,dataProbe]).then(r=>finish(!!(r[0]&&r[1]))).catch(()=>finish(false));
  }catch(_){finish(false)}
 });
}
function setConnStatus(state){
 const card=$('connStatusCard');if(!card)return;
 card.classList.remove('is-checking','is-ok','is-fail');
 card.classList.add(state==='ok'?'is-ok':state==='fail'?'is-fail':'is-checking');
 const title=card.querySelector('.connStatusTitle'),hint=card.querySelector('.connStatusHint');
 if(state==='ok'){if(title)title.textContent='اتصال برقرار شد';if(hint)hint.textContent='حالا می‌توانی با نام کاربری و رمز وارد شوی.'}
 else if(state==='fail'){if(title)title.textContent='اتصال ناموفق بود';if(hint)hint.textContent='شبکهٔ اینترنت را عوض کن یا از VPN استفاده کن.'}
 else{if(title)title.textContent='در حال بررسی اتصال';if(hint)hint.textContent='لطفاً چند لحظه صبر کن…'}
}
function showLoginConnectionError(ok){setConnStatus(ok?'ok':'fail')}
function stopOnlineEntryWatch(){
 if(__connWatchTimer){clearInterval(__connWatchTimer);__connWatchTimer=null}
 if(__connWatchTick){try{window.removeEventListener('online',__connWatchTick)}catch(_){}__connWatchTick=null}
}
function startOnlineEntryWatch(){
 if(__connWatchTimer)return;
 __connWatchTick=async()=>{
  if(current)return stopOnlineEntryWatch();
  if(document.hidden)return;
  const online=await serverReachable(5000);
  if(!online)return;
  __serverOnline=true;stopOnlineEntryWatch();
  try{await boot()}catch(e){console.warn('Online entry retry failed',e)}
 };
 __connWatchTimer=setInterval(__connWatchTick,7000);
 try{window.addEventListener('online',__connWatchTick)}catch(_){}
}
// v219: نشست ذخیره‌شده فقط وقتی بازیابی می‌شود که اتصال واقعی به سرور باشد.
const _origGetSessionSafe=getSessionSafe;
getSessionSafe=async function(timeoutMs){
 if(__serverOnline===false)return null;
 let got=null;
 try{got=await _origGetSessionSafe(timeoutMs)}catch(_){got=null}
 if(!got||got.offline)return null;
 return got;
};
const _origShowApp=showApp;
showApp=function(){
 if(__entryGateActive&&!__serverOnline)return;
 return _origShowApp.apply(this,arguments);
};
const _origBoot=boot;
boot=async function(){
 setConnStatus('checking');
 const online=await serverReachable(6000);
 __serverOnline=online;__entryGateActive=!online;
 if(!online){
  showLoginConnectionError(false);
  try{if($('loginScreen'))$('loginScreen').classList.remove('hidden');if($('app'))$('app').classList.add('hidden')}catch(_){}
 }
 try{await _origBoot()}
 finally{
  __entryGateActive=false;
  if(!online){startOnlineEntryWatch()}
  else{stopOnlineEntryWatch();if(!current)showLoginConnectionError(true)}
 }
};
const _origLogin=login;
login=async function(){
 const u=$('loginUser').value.trim(),p=$('loginPass').value;
 const err=$('loginError'),btn=$('loginBtn');
 if(!u||!p){if(err){err.style.color='#b3261e';err.textContent='نام کاربری و رمز عبور را وارد کن.'}return}
 if(!supabase){if(err){err.style.color='#b3261e';err.textContent='اتصال آنلاین بارگذاری نشد؛ اینترنت و نشانی امن سایت را بررسی کن.'}return}
 if(btn){btn.disabled=true;btn.textContent='در حال ورود…'}
 __serverOnline=true;stopOnlineEntryWatch();
 const localFound=users.find(x=>String(x.username).toLowerCase()===u.toLowerCase());
 try{
  const {data}=await authSignIn(u,p);
  cloudUser=data.user;cloudReady=true;
  if(localFound){
   current=localFound;showApp();if(err){err.textContent='';err.style.color=''};
   connectCloudRealtime().catch(console.warn);
   pullCloudState(false).then(()=>{const fresh=users.find(x=>String(x.username).toLowerCase()===u.toLowerCase());if(!fresh)throw new Error('این نام کاربری در فهرست برنامه ثبت نشده است.');current=fresh;showApp()}).catch(e=>{console.warn('Background cloud sync failed',e);showCloudNotice('ورود انجام شد، اما دریافت آخرین اطلاعات آنلاین ناموفق بود.')});
  }else{
   await pullCloudState(true);
   const found=users.find(x=>String(x.username).toLowerCase()===u.toLowerCase());
   if(!found)throw new Error('این نام کاربری در فهرست برنامه ثبت نشده است.');
   current=found;showApp();if(err){err.textContent='';err.style.color=''};
   connectCloudRealtime().catch(console.warn);
  }
 }catch(e){
  console.error('Cloud login failed',e);
  if(isTransientLoginError(e)){showLoginConnectionError();startOnlineEntryWatch()}
  else if(err){err.style.color='#b3261e';err.textContent=loginErrorFa(e)}
 }finally{if(btn){btn.disabled=false;btn.textContent='ورود به برنامه'}}
};

/* ---------- ۲) قفل کارت رانندگان برای همهٔ تراکنش‌ها (شامل روزهای گذشته) ---------- */
const _origTxDriverDayClosed=txDriverDayClosed;
txDriverDayClosed=function(x){
 if(!x)return false;
 try{
  const ids=txDriverFundIds(x);
  if(ids.some(id=>{const f=driverFunds.find(g=>String(g.id)===id);return !!f&&!!fundDayClosureOf(String(f.date||''))}))return true;
  if(fundDayClosureOf(String(x.date||'')))return true;
  // v219: چون پروندهٔ هر روز پس از پایان همان روز بسته می‌شود، تراکنش‌های
  // کارت رانندگانِ روزهای گذشته هم قفل می‌شوند (مستقل از وجود رکورد بسته‌شدن).
  const dk=String(dateKey(x.date)||''),tk=String(dateKey(today())||'');
  if(dk&&tk&&dk<tk)return true;
 }catch(_){return _origTxDriverDayClosed(x)}
 return false;
};
// v219: نگه‌داشتن سابقهٔ «بسته‌شدن پرونده روز» تا نسخهٔ کهنهٔ یک دستگاه آن را پاک نکند.
const _origApplyCloudStateToLocal=applyCloudStateToLocal;
applyCloudStateToLocal=function(cloudState){
 try{
  if(cloudState&&typeof cloudState==='object'&&cloudState[FUND_DAY_CLOSE_K]&&typeof cloudState[FUND_DAY_CLOSE_K]==='object'){
   const local=load(FUND_DAY_CLOSE_K,{})||{};
   const merged=Object.assign({},cloudState[FUND_DAY_CLOSE_K]);
   let added=false;
   Object.keys(local).forEach(k=>{if(!Object.prototype.hasOwnProperty.call(merged,k)){merged[k]=local[k];added=true}});
   cloudState=Object.assign({},cloudState);cloudState[FUND_DAY_CLOSE_K]=merged;
   if(added&&typeof scheduleCloudSync==='function')scheduleCloudSync();
  }
 }catch(_){}
 return _origApplyCloudStateToLocal(cloudState);
};

/* ---------- ۳) دریافت جزئی کالای انبار: تیکه‌کردن ردیف به دریافت‌شده + در راه ---------- */
function warehousePurchasedQty(it){
 if(!it)return 0;
 const b=Number(it.boughtQty);
 if(Number.isFinite(b)&&b>0)return b;
 const q=Number(it.qty);
 return Number.isFinite(q)&&q>0?q:0;
}
function splitWarehouseItemRow(r,i,recvQty,ctx){
 const it=r&&r.items&&r.items[i];
 const total=warehousePurchasedQty(it);
 if(!it||!(total>0))return null;
 let recv=Number(recvQty);
 if(!Number.isFinite(recv)||recv<=0)recv=total;
 if(recv>total)recv=total;
 it.warehouseReceived=true;
 it.warehouseReceivedDate=ctx.date;
 it.warehouseReceivedTime=ctx.time;
 it.warehouseBatchId=ctx.batchId;
 it.warehouseReceivedQty=recv;
 if(recv>=total-0.000001){
  it.warehouseReceivedQty=total;it.qty=total;if(it.boughtQty!=null)it.boughtQty=total;
  return {index:i,recv:total,split:false};
 }
 const remain=total-recv;
 const remaining={};
 Object.keys(it).forEach(k=>{
  if(k==='warehouseReceivedDate'||k==='warehouseReceivedTime'||k==='warehouseBatchId'||k==='warehouseFreight'||k==='warehouseBonusSameQty'||k==='warehouseBonusItems'||k==='warehouseReceivedQty')return;
  remaining[k]=it[k];
 });
 remaining.qty=remain;remaining.boughtQty=remain;
 remaining.warehouseReceived=false;remaining.warehouseReceivedDate='';remaining.warehouseReceivedTime='';remaining.warehouseBatchId='';
 remaining.status='bought';remaining.splitFromIndex=i;
 const j=r.items.length;
 r.items.push(remaining);
 it.qty=recv;if(it.boughtQty!=null)it.boughtQty=recv;
 return {index:i,newIndex:j,recv,remain,split:true};
}
function adjustSupplyLineForSplit(requestId,fromIndex,toIndex,recvQty,remainQty){
 let changed=false;
 (Array.isArray(txs)?txs:[]).forEach(tx=>{
  const link=tx&&tx.supplyLink;
  if(!link||String(link.requestId)!==String(requestId))return;
  let arr=Array.isArray(link.items)?link.items:[];
  const line=arr.find(li=>Number(li.index)===Number(fromIndex));
  if(!line)return;
  const existing=arr.find(li=>Number(li.index)===Number(toIndex));
  if(existing){
   arr=arr.filter(li=>li===existing||Number(li.index)!==Number(toIndex));
   link.items=arr;
   existing.qty=remainQty;
   existing.purchaseBonusSameQty=0;existing.purchaseBonusItems=[];
   line.qty=recvQty;
   changed=true;
   return;
  }
  const newLine={};
  Object.keys(line).forEach(k=>{if(k==='purchaseBonusSameQty'||k==='purchaseBonusItems')return;newLine[k]=line[k]});
  newLine.index=toIndex;newLine.qty=remainQty;newLine.purchaseBonusSameQty=0;newLine.purchaseBonusItems=[];
  line.qty=recvQty;
  arr.push(newLine);
  changed=true;
 });
 if(changed)save(TXK,txs);
}
async function receiveWarehouseItemsPartial(r,entries){
 const dt=new Date(),tm=dt.toLocaleTimeString('fa-IR',{hour:'2-digit',minute:'2-digit',hour12:false});
 const ctx={date:today(),time:tm,batchId:'wb_'+Date.now()+'_'+Math.floor(Math.random()*10000)};
 const results=[];
 entries.forEach(({i,recv})=>{
  const it=r&&r.items&&r.items[i];
  if(!it||it.status!=='bought'||!it.deliveryDate||it.warehouseReceived)return;
  const res=splitWarehouseItemRow(r,i,recv,ctx);
  if(res)results.push(res);
 });
 if(!results.length)return;
 if(r.noFreight){
  results.forEach(res=>{const it=r.items[res.index];if(it)it.warehouseFreight={amount:0,saved:true,noFreight:true,by:'سیستم',byId:'system',date:ctx.date+' · '+ctx.time}});
 }
 results.filter(x=>x.split).forEach(res=>adjustSupplyLineForSplit(r.id,res.index,res.newIndex,res.recv,res.remain));
 save(PROC_K,procurement);
 renderWarehouse();
 if(isAdmin())renderProcurement();
}
function openWarehouseReceiveQtyDialog(r,indices){
 const old=document.getElementById('warehouseReceiveQtyModal');if(old)old.remove();
 const rows=indices.map(i=>{const it=r&&r.items&&r.items[i];return it?{i,it,total:warehousePurchasedQty(it)}:null}).filter(Boolean);
 if(!rows.length)return;
 const overlay=document.createElement('div');
 overlay.id='warehouseReceiveQtyModal';
 overlay.className='purchaseQtyModal';
 overlay.innerHTML=`<div class="purchaseQtyCard" role="dialog" aria-modal="true" aria-labelledby="whRecvQtyTitle"><h3 class="purchaseQtyTitle" id="whRecvQtyTitle">تعداد دریافتی هر کالا</h3><p class="purchaseQtySub">برای هر قلم مشخص کن چند عدد رسیده است؛ مابقی در لیست «در راه» می‌ماند تا بارش برسد.</p>${rows.map(({i,it,total})=>`<div class="purchaseQtyRow" data-whq-row="${i}"><div class="purchaseQtyName">${esc(it.name||'کالا')}</div><div class="purchaseQtyMeta">تعداد خرید: ${fa(total)} ${esc(it.unit||'')}</div><div class="purchaseQtyChoices"><label><input type="radio" name="whQtyMode${i}" value="full" checked> دریافت کامل (${fa(total)})</label><label><input type="radio" name="whQtyMode${i}" value="partial"> دریافت بخشی از تعداد</label></div><div class="purchaseQtyInput" data-whq-input="${i}" hidden><input type="number" min="0.001" max="${total}" step="any" inputmode="decimal" data-whq-final="${i}" value="${total}" aria-label="تعداد دریافتی ${esc(it.name||'')}"><span style="font-size:10px;white-space:nowrap">${esc(it.unit||'واحد')}</span></div></div>`).join('')}<div class="purchaseQtyActions"><button type="button" class="purchaseQtyCancel" data-whq-cancel>انصراف</button><button type="button" class="purchaseQtyConfirm" data-whq-confirm>ثبت دریافت</button></div></div>`;
 document.body.appendChild(overlay);
 overlay.querySelectorAll('input[type="radio"]').forEach(el=>{
  el.addEventListener('change',()=>{
   const i=el.name.replace('whQtyMode','');
   const box=overlay.querySelector(`[data-whq-input="${i}"]`);
   if(box)box.hidden=el.value!=='partial';
  });
 });
 overlay.querySelector('[data-whq-cancel]').onclick=()=>overlay.remove();
 overlay.onclick=e=>{if(e.target===overlay)overlay.remove()};
 overlay.querySelector('[data-whq-confirm]').onclick=async()=>{
  const entries=[];
  for(const {i,it,total} of rows){
   const mode=overlay.querySelector(`input[name="whQtyMode${i}"]:checked`)?.value||'full';
   let recv=total;
   if(mode==='partial')recv=Number(overlay.querySelector(`[data-whq-final="${i}"]`)?.value);
   if(!Number.isFinite(recv)||recv<=0){alert(`تعداد دریافتی «${it.name||'کالا'}» باید بیشتر از صفر باشد.`);return}
   if(recv>total+0.000001){alert(`تعداد دریافتی «${it.name||'کالا'}» نمی‌تواند بیشتر از تعداد خرید (${fa(total)}) باشد.`);return}
   entries.push({i,recv:Math.min(recv,total)});
  }
  overlay.remove();
  await receiveWarehouseItemsPartial(r,entries);
 };
}
const _origUpdateWarehouseSelectedReceipt=updateWarehouseSelectedReceipt;
updateWarehouseSelectedReceipt=function(rid){
 if(!(isAdmin()||can('warehouseReceive')))return;
 const r=procurement.find(x=>String(x.id)===String(rid));
 if(!r)return;
 const selected=[...document.querySelectorAll(`[data-warehouse-pick="${CSS.escape(String(rid))}"]:checked`)].map(x=>Number(x.dataset.warehouseI));
 if(!selected.length){alert('ابتدا اقلام موردنظر را انتخاب کن.');return}
 openWarehouseReceiveQtyDialog(r,selected);
};

/* ================= v229: فاکتور رسمی، نمایش جمع‌وجور گردش حساب، و بارگذاری فاکتور از گردش حساب ================= */
// فاکتور رسمی: فقط مبلغ اصل فاکتور ثبت می‌شود و پرداخت از حساب شرکت است.
function applyOfficialInvoiceUI(){
  const on=!!$('txOfficialInvoice')?.checked;
  const box=$('purchaseBox');
  if(box)box.classList.toggle('officialMode',on);
  const title=$('officialInvoiceTitle');
  if(title)title.textContent=on?'فاکتور رسمی (واریز مستقیم از حساب شرکت)':'فاکتور رسمی';
  const srcSel=$('purchaseSource');
  const mixed=$('purchaseMixed');
  if(mixed)mixed.classList.toggle('hidden',on||!srcSel||srcSel.value!=='mixed');
  const fundBox=$('purchaseFundSourceBox');
  if(fundBox)fundBox.classList.toggle('hidden',on);
  if(on){
    document.querySelectorAll('#purchaseFundOptions [data-purchase-fund-amount]').forEach(i=>{i.value=''});
    if(typeof updatePurchaseFundTotal==='function')updatePurchaseFundTotal();
    if($('purchaseBasketToggle'))$('purchaseBasketToggle').checked=false;
    if($('purchaseBasketAmountRow'))$('purchaseBasketAmountRow').classList.add('hidden');
  }
}
const _origRenderPurchaseFundOptions=renderPurchaseFundOptions;
renderPurchaseFundOptions=function(){_origRenderPurchaseFundOptions();applyOfficialInvoiceUI()};
$('txOfficialInvoice')?.addEventListener('change',()=>{
  if($('txOfficialInvoice').checked){const p=toRial($('txPurchase')?.value);if(!(p>0))setTimeout(()=>$('txPurchase')?.focus(),40)}
  applyOfficialInvoiceUI();
});

// فشرده‌سازی عکس فاکتور برای ذخیره در حافظهٔ محلی/ابری.
function compressInvoiceImage(file){
  return new Promise((resolve,reject)=>{
    const reader=new FileReader();
    reader.onload=()=>{const im=new Image();im.onload=()=>{const max=1200,scale=Math.min(1,max/Math.max(im.width,im.height)),canvas=document.createElement('canvas');canvas.width=Math.max(1,Math.round(im.width*scale));canvas.height=Math.max(1,Math.round(im.height*scale));canvas.getContext('2d').drawImage(im,0,0,canvas.width,canvas.height);resolve(canvas.toDataURL('image/jpeg',.62))};im.onerror=reject;im.src=reader.result};
    reader.onerror=reject;reader.readAsDataURL(file);
  });
}
/* ===== v268: عکس فاکتور خرید دیگر داخل دادهٔ همگام‌شده (localStorage/ابر) نگه داشته نمی‌شود =====
   علت اصلی ازدست‌رفتن اطلاعات: عکس‌ها (هر کدام ~۲۰۰ کیلوبایت و در ۴۴ تراکنش) آرایهٔ تراکنش‌ها را
   به بیش از ظرفیت localStorage (حدود ۵ مگابایت) می‌رساندند؛ نوشتن ذخیره‌سازی محلی شکست می‌خورد،
   برنامه هنگام باز شدن دوباره با خطا متوقف می‌شد و کاربر با صفحهٔ ورود و «اطلاعات ناپدیدشده» می‌ماند.
   اکنون عکس در IndexedDB همان دستگاه و در جدول اختصاصی ابری ذخیره می‌شود و فقط نشانهٔ hasInvoicePhoto
   در تراکنش می‌ماند. */
const PHOTO_PREFIX='photo:';
const PHOTO_CLOUD_PREFIX='photoCloudAt:';
let invoicePhotoCache=new Map();
function photoKey(id){return PHOTO_PREFIX+String(id)}
function txHasInvoice(x){return !!(x&&(x.hasInvoicePhoto||x.invoicePhoto))}
function deviceDel(k){if(!deviceDb)return;try{deviceDb.transaction('kv','readwrite').objectStore('kv').delete(k)}catch(e){}}
async function storeInvoicePhoto(id,data){
 id=String(id);
 if(!data){removeInvoicePhoto(id);return}
 invoicePhotoCache.set(id,data);
 deviceSet(photoKey(id),data);
 if(supabase&&cloudUser&&cloudReady){
  try{
   const {error}=await supabase.from('saman_invoice_photos').upsert({id,photo:data,updated_at:new Date().toISOString(),updated_by:cloudUser.id},{onConflict:'id'});
   if(!error)deviceSet(PHOTO_CLOUD_PREFIX+id,Date.now());
  }catch(e){console.warn('invoice photo upload failed',e)}
 }
}
function removeInvoicePhoto(id){
 id=String(id);invoicePhotoCache.delete(id);deviceDel(photoKey(id));deviceDel(PHOTO_CLOUD_PREFIX+id);
 if(supabase&&cloudUser&&cloudReady){try{supabase.from('saman_invoice_photos').delete().eq('id',id).then(()=>{},()=>{})}catch(e){}}
}
async function getInvoicePhoto(id){
 id=String(id);if(!id)return '';
 if(invoicePhotoCache.has(id))return invoicePhotoCache.get(id);
 let data=await deviceGet(photoKey(id));
 if(!data&&supabase&&cloudUser&&cloudReady){
  try{
   const {data:row}=await supabase.from('saman_invoice_photos').select('photo').eq('id',id).maybeSingle();
   if(row&&row.photo){data=row.photo;deviceSet(photoKey(id),data);deviceSet(PHOTO_CLOUD_PREFIX+id,Date.now())}
  }catch(e){console.warn('invoice photo fetch failed',e)}
 }
 if(data)invoicePhotoCache.set(id,data);
 return data||'';
}
// انتقال یک‌بارهٔ عکس‌های موجود در دادهٔ قدیمی به حافظهٔ دستگاه + حذف آن‌ها از آرایهٔ همگام‌شده.
function migrateInvoicePhotosLocal(){
 let changed=false;
 (Array.isArray(txs)?txs:[]).forEach(t=>{
  if(t&&t.invoicePhoto){
   try{deviceSet(photoKey(t.id),t.invoicePhoto)}catch(_){}
   invoicePhotoCache.set(String(t.id),t.invoicePhoto);
   t.hasInvoicePhoto=true;
   if(!t.invoicePhotoAt)t.invoicePhotoAt=today();
   if(!t.invoicePhotoBy)t.invoicePhotoBy=current?.name||'';
   delete t.invoicePhoto;
   changed=true;
  }
 });
 if(changed){try{save(TXK,txs)}catch(e){console.warn('strip invoice photos save failed',e)}try{if(typeof renderLedger==='function')renderLedger()}catch(_){}}
 return changed;
}
// بارگذاری عکس‌هایی که فقط روی همین دستگاه هستند به جدول ابری (یک‌بار برای هر عکس).
async function syncInvoicePhotosCloud(){
 if(!supabase||!cloudUser||!cloudReady)return;
 const ids=(Array.isArray(txs)?txs:[]).filter(t=>t&&t.hasInvoicePhoto).map(t=>String(t.id));
 for(const id of ids){
  try{
   if(await deviceGet(PHOTO_CLOUD_PREFIX+id))continue;
   const data=await deviceGet(photoKey(id));
   if(!data)continue;
   const {error}=await supabase.from('saman_invoice_photos').upsert({id,photo:data,updated_at:new Date().toISOString(),updated_by:cloudUser.id},{onConflict:'id'});
   if(!error)deviceSet(PHOTO_CLOUD_PREFIX+id,Date.now());
  }catch(e){}
 }
}
// هنگام ساخت/ویرایش تراکنش، نشانهٔ عکس را روی رکورد می‌گذارد (بدون نگه‌داشتن خود عکس).
function applyInvoicePhotoToItem(item){
 if(!item)return;
 const prev=(Array.isArray(txs)?txs:[]).find(x=>String(x.id)===String(item.id))||{};
 if(purchaseInvoiceChanged){
  if(purchaseInvoicePhoto){item.hasInvoicePhoto=true;item.invoicePhotoBy=current?.name||'';item.invoicePhotoAt=today();}
  else{delete item.hasInvoicePhoto;delete item.invoicePhotoBy;delete item.invoicePhotoAt;}
 }else if(prev.hasInvoicePhoto){
  item.hasInvoicePhoto=true;
  if(prev.invoicePhotoBy)item.invoicePhotoBy=prev.invoicePhotoBy;
  if(prev.invoicePhotoAt)item.invoicePhotoAt=prev.invoicePhotoAt;
 }
}
function commitInvoicePhoto(item){
 if(!purchaseInvoiceChanged||!item)return;
 if(purchaseInvoicePhoto){try{storeInvoicePhoto(item.id,purchaseInvoicePhoto).catch(()=>{})}catch(_){}}
 else{removeInvoicePhoto(item.id)}
}
window.__samanGetInvoicePhoto=getInvoicePhoto;
let ledgerInvoiceTargetId=null;
function openLedgerInvoiceUpload(txId){
  const tx=txs.find(t=>String(t.id)===String(txId));
  if(!tx)return;
  if(!canUploadInvoice(tx)){alert('دسترسی بارگذاری عکس فاکتور برای این سمت فعال نیست.');return}
  ledgerInvoiceTargetId=String(txId);
  $('ledgerInvoiceInput')?.click();
}
$('ledgerInvoiceInput')?.addEventListener('change',async e=>{
  const file=e.target.files?.[0];
  const id=ledgerInvoiceTargetId;
  ledgerInvoiceTargetId=null;
  e.target.value='';
  if(!file||!id)return;
  if(!file.type.startsWith('image/')){alert('لطفاً یک فایل تصویری انتخاب کن.');return}
  const tx=txs.find(t=>String(t.id)===String(id));
  if(!tx)return;
  try{
    const data=await compressInvoiceImage(file);
    tx.hasInvoicePhoto=true;
    tx.invoicePhotoBy=current?.name||'';
    tx.invoicePhotoAt=today();
    delete tx.invoicePhoto;
    storeInvoicePhoto(tx.id,data);
    save(TXK,txs);
    renderLedger();
    alert('عکس فاکتور ثبت شد.');
  }catch(err){console.error(err);alert('خواندن تصویر انجام نشد.')}
});

/* ===== v232: قفل تمام‌صفحهٔ «قطع اتصال» — بدون دکمه؛ خودکار می‌آید و خودکار می‌رود ===== */
let __connLockEl=null,__connLockTimer=null,__connLockActive=false,__connLockBusy=false;
function connLockElement(){
 if(__connLockEl&&document.body.contains(__connLockEl))return __connLockEl;
 const el=document.createElement('div');
 el.id='connLockOverlay';
 el.setAttribute('role','alertdialog');
 el.setAttribute('aria-live','assertive');
 el.setAttribute('aria-label','قطع اتصال');
 el.innerHTML='<div class="connLockCard">'
  +'<div class="connLockArt"><span class="connLockRing"></span><span class="connLockWave"></span>'
  +'<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 3l18 18"/><path d="M8.6 16.4a4.9 4.9 0 0 1 6.8 0"/><path d="M5.1 12.9A10 10 0 0 1 7.6 11.2"/><path d="M16.4 11.2a10 10 0 0 1 2.5 1.7"/><path d="M2.2 8.9A15 15 0 0 1 6 6.6"/><path d="M18 6.6a15 15 0 0 1 3.8 2.3"/><circle cx="12" cy="20" r="1.1"/></svg>'
  +'</div>'
  +'<b class="connLockTitle">اتصال قطع شد</b>'
  +'<span class="connLockHint">ارتباط اینترنت یا سرور برقرار نیست. به‌محض وصل‌شدن، برنامه خودکار ادامه می‌دهد و به‌روز می‌شود.</span>'
  +'<span class="connLockDots"><i></i><i></i><i></i></span>'
  +'</div>';
 __connLockEl=el;return el;
}
function showConnLock(){
 if(__connLockActive)return;
 if(typeof current==='undefined'||!current)return;
 __connLockActive=true;
 const el=connLockElement();
 try{document.body.appendChild(el)}catch(_){}
 try{document.body.classList.add('connLocked')}catch(_){}
 requestAnimationFrame(()=>{try{el.classList.add('show')}catch(_){}});
}
function hideConnLock(){
 if(!__connLockActive)return;
 __connLockActive=false;
 try{document.body.classList.remove('connLocked')}catch(_){}
 const el=__connLockEl;
 if(el){el.classList.remove('show');setTimeout(()=>{try{el.remove()}catch(_){}},260)}
}
async function connLockProbe(){
 if(__connLockBusy)return true;
 __connLockBusy=true;
 let ok=false;
 try{ ok = (navigator.onLine===false) ? false : await serverReachable(4500); }catch(_){ok=false}
 __connLockBusy=false;
 if(!(typeof current!=='undefined'&&current)){hideConnLock();return ok}
 if(ok){
  if(__connLockActive){
   hideConnLock();
   try{if(typeof refreshCloudIfChanged==='function')refreshCloudIfChanged()}catch(_){}
   try{if(typeof flushPendingSync==='function')flushPendingSync()}catch(_){}
   try{if(typeof pullCloudState==='function')await pullCloudState(false)}catch(_){}
   try{showCloudNotice('اتصال برقرار شد؛ برنامه به‌روزرسانی شد.')}catch(_){}
  }
 }else{showConnLock()}
 return ok;
}
(function startConnLock(){
 if(__connLockTimer)clearInterval(__connLockTimer);
 __connLockTimer=setInterval(()=>{if(document.hidden)return;connLockProbe()},6000);
 window.addEventListener('offline',()=>{if(typeof current!=='undefined'&&current)showConnLock()});
 window.addEventListener('online',()=>{connLockProbe()});
 document.addEventListener('visibilitychange',()=>{if(!document.hidden)connLockProbe()});
 window.addEventListener('focus',()=>{connLockProbe()});
 document.addEventListener('keydown',e=>{if(__connLockActive){try{e.stopPropagation()}catch(_){}}},true);
 setTimeout(connLockProbe,1200);
})();

/* ================= v248: اصلاح قیمت‌گذاری + جستجوی کامل + مرجوعی + ویرایش تسویهٔ سبد ================= */

/* (1) حذف خطوط تکراری «اتصال تأمین»: رفع دوبرابر شدن تعداد در قیمت‌گذاری */
function dedupeSupplyItems(items){
 if(!Array.isArray(items))return [];
 const seen=new Set(),out=[];
 items.forEach(li=>{
  if(!li||typeof li!=='object')return;
  const idx=Number(li.index);
  if(Number.isFinite(idx)){const k=String(idx);if(seen.has(k))return;seen.add(k)}
  out.push(li);
 });
 return out;
}
function repairSupplyLinkDuplicates(){
 let changed=false;
 (Array.isArray(txs)?txs:[]).forEach(tx=>{
  const link=tx&&tx.supplyLink;
  if(!link||!Array.isArray(link.items)||link.items.length<2)return;
  const ded=dedupeSupplyItems(link.items);
  if(ded.length!==link.items.length){link.items=ded;changed=true}
 });
 if(changed){try{save(TXK,txs)}catch(_){}}
 return changed;
}
repairSupplyLinkDuplicates();
const _v248OrigRenderAll=renderAll;
renderAll=function(){try{repairSupplyLinkDuplicates()}catch(_){}return _v248OrigRenderAll.apply(this,arguments)};

/* (2) جستجوی کامل در گردش حساب و قیمت‌گذاری */
function normalizeSearchText(v){return String(v==null?'':v).toLocaleLowerCase('fa').replace(/[۰-۹]/g,d=>String('۰۱۲۳۴۵۶۷۸۹'.indexOf(d))).replace(/[٠-٩]/g,d=>String('٠١٢٣٤٥٦٧٨٩'.indexOf(d))).replace(/[\s,٬،_\u200c]/g,'')}
function ledgerSearchHay(x){
 const parts=[x&&x.desc,x&&x.date,x&&x.note,x&&x.by,x&&x.createdBy,x&&x.requesterName,x&&x.buyerName,x&&x.supplierName,x&&x.purchaseSource,x&&x.freightSource,x&&x.depositType,x&&x.withdrawSource];
 if(x){
  parts.push(x.deposit,x.withdraw,x.purchase,x.freight,x.purchaseCash,x.purchaseDriver,x.freightCash,x.freightDriver);
  if(x.discount)parts.push(x.discount.amount,x.discount.note,x.discount.targetDesc,x.discount.by);
  if(Array.isArray(x.driverFundUses))x.driverFundUses.forEach(u=>u&&parts.push(u.desc,u.amount));
  if(x.purchaseBasket){parts.push(x.purchaseBasket.amount,x.purchaseBasket.remaining,x.purchaseBasket.settledBy);if(Array.isArray(x.purchaseBasket.settlements))x.purchaseBasket.settlements.forEach(s=>s&&parts.push(s.desc,s.amount,s.by))}
  if(x.supplyLink){parts.push(x.supplyLink.requestId);try{parts.push(supplyLinkSummary(x.supplyLink))}catch(_){}(Array.isArray(x.supplyLink.items)?x.supplyLink.items:[]).forEach(li=>li&&parts.push(li.name,li.qty,li.unit,li.pack))}
  if(Array.isArray(x.returnItems))x.returnItems.forEach(it=>it&&parts.push(it.name,it.qty,it.unit,it.pack));
  parts.push(x.isReturn?'مرجوعی':(x.deposit?'واریزی':(x.withdraw?'برداشت':'خرید')));
  try{parts.push(sourceText(x.depositType))}catch(_){}
  try{if(x.withdraw)parts.push(withdrawSourceLabel(x))}catch(_){}
 }
 return normalizeSearchText(parts.filter(v=>v!=null&&v!=='').join(' '));
}
function ledgerSearchMatch(x,q){
 const raw=String(q==null?'':q).trim();
 if(!raw)return true;
 const nq=normalizeSearchText(raw);
 if(nq){try{if(ledgerSearchHay(x).includes(nq))return true}catch(_){}}
 const dq=raw.replace(/[۰-۹]/g,d=>String('۰۱۲۳۴۵۶۷۸۹'.indexOf(d))).replace(/[٠-٩]/g,d=>String('٠١٢٣٤٥٦٧٨٩'.indexOf(d))).replace(/[^0-9]/g,'');
 if(dq){const nums=[x&&x.deposit,x&&x.withdraw,x&&x.purchase,x&&x.freight,x&&x.purchaseCash,x&&x.purchaseDriver,x&&x.freightCash,x&&x.freightDriver].filter(v=>v!=null&&v!=='').map(v=>String(Math.round(Number(v)||0)));if(nums.some(h=>h.includes(dq)))return true}
 return false;
}
function pricingSearchMatch(x,q){
 const raw=String(q==null?'':q).trim();
 if(!raw)return true;
 const nq=normalizeSearchText(raw);
 if(!nq)return true;
 const parts=[x&&x.desc,x&&x.date,x&&x.batchLabel,x&&x.purchase,x&&x.freight,Number((x&&x.purchase)||0)+Number((x&&x.freight)||0)];
 if(x&&x.supplyLink){
  const req=procurement.find(r=>String(r.id)===String(x.supplyLink.requestId));
  if(req){parts.push(req.id,req.requesterName,req.buyerName,req.description,req.title,req.note)}
  (Array.isArray(x.supplyLink.items)?x.supplyLink.items:[]).forEach(li=>{
   if(!li)return;parts.push(li.name,li.qty,li.unit,li.pack);
   const it=req&&Array.isArray(req.items)?req.items[Number(li.index)]:null;
   if(it)parts.push(it.name,it.qty,it.unit,it.pack,it.buyerName)
  });
 }
 return normalizeSearchText(parts.filter(v=>v!=null&&v!=='').join(' ')).includes(nq);
}

/* (3) سبد «تعهد روزهای بعد»: ویرایش/حذف تسویهٔ واریزی کارت رانندگان در همان روز */
function canEditBasketSettlement(s){return !!s&&!s.transfer&&String(s.date||'')===String(today())&&canSettleBaskets()}
function v248FindFundAlloc(fundId,allocId){const f=(driverFunds||[]).find(g=>String(g.id)===String(fundId));if(!f)return null;const a=(f.allocations||[]).find(z=>String(z.id)===String(allocId));return a?{fund:f,alloc:a}:null}
async function editBasketSettlement(txId,index){
 if(!canSettleBaskets())return;
 const t=(txs||[]).find(x=>String(x.id)===String(txId));if(!t||!t.purchaseBasket)return;
 const arr=Array.isArray(t.purchaseBasket.settlements)?t.purchaseBasket.settlements:[];const s=arr[Number(index)];if(!s)return;
 if(s.transfer){alert('این ردیف انتقال تخفیف است و از این‌جا قابل ویرایش نیست.');return}
 if(String(s.date||'')!==String(today())){alert('فقط تسویه‌های ثبت‌شده در همین روز قابل ویرایش هستند.');return}
 const old=Math.max(0,Number(s.amount)||0);
 const raw=await window.uiPrompt('مبلغ جدید تسویه ('+currencyUnit()+'):',String(moneyInputValue(old)));
 if(raw===null)return;
 const val=Math.round(toRial(raw)||0);
 if(!(val>0)){alert('مبلغ معتبر وارد کن.');return}
 const found=v248FindFundAlloc(s.fundId,s.allocationId);
 const maxRemain=Math.max(0,Number(t.purchaseBasket.remaining)||0);
 if(found){const fundAvail=fundAvailable(found.fund);if(val>fundAvail+old+0.000001){alert('مبلغ بیشتر از ماندهٔ قابل استفادهٔ این واریزی است.');return}}else if(s.source==='cashbox'){if(val>Math.max(0,cashboxAvailableBalance())+old+0.000001){alert('مبلغ بیشتر از ماندهٔ قابل استفادهٔ تنخواه است.');return}}
 const newRemaining=maxRemain+old-val;
 if(newRemaining<-0.000001){alert('مبلغ جدید از ماندهٔ تعهد بیشتر است.');return}
 s.amount=val;
 if(found)found.alloc.amount=val;
 const uses=Array.isArray(t.driverFundUses)?t.driverFundUses:[];
 for(let i=uses.length-1;i>=0;i--){const u=uses[i];if(u&&u.basket&&String(u.fundId)===String(s.fundId)&&Number(u.amount)===old&&String(u.date||'')===String(s.date)){u.amount=val;break}}
 if(s.source!=='cashbox'&&!isWithdrawTx(t))t.purchaseDriver=Math.max(0,(Number(t.purchaseDriver)||0)-old+val);
 t.purchaseBasket.remaining=Math.max(0,newRemaining);
 if(newRemaining>0.000001){t.purchaseBasket.settledDate='';t.purchaseBasket.settledBy=''}
 save(FUND_K,driverFunds);save(TXK,txs);
 try{renderAll()}catch(_e){}try{renderDriverFunds()}catch(_e2){}
}
async function deleteBasketSettlement(txId,index){
 if(!canSettleBaskets())return;
 const t=(txs||[]).find(x=>String(x.id)===String(txId));if(!t||!t.purchaseBasket)return;
 const arr=Array.isArray(t.purchaseBasket.settlements)?t.purchaseBasket.settlements:[];const s=arr[Number(index)];if(!s)return;
 if(s.transfer){alert('این ردیف انتقال تخفیف است و از این‌جا قابل حذف نیست.');return}
 if(String(s.date||'')!==String(today())){alert('فقط تسویه‌های ثبت‌شده در همین روز قابل حذف هستند.');return}
 if(!(await window.uiConfirm('این تسویه ('+money(Math.max(0,Number(s.amount)||0))+' '+currencyUnit()+') حذف شود و مبلغ به ماندهٔ تعهد برگردد؟')))return;
 const amount=Math.max(0,Number(s.amount)||0);
 const found=v248FindFundAlloc(s.fundId,s.allocationId);
 if(found)found.fund.allocations=(found.fund.allocations||[]).filter(z=>String(z.id)!==String(s.allocationId));
 const uses=Array.isArray(t.driverFundUses)?t.driverFundUses:[];
 for(let i=uses.length-1;i>=0;i--){const u=uses[i];if(u&&u.basket&&String(u.fundId)===String(s.fundId)&&Number(u.amount)===amount&&String(u.date||'')===String(s.date)){uses.splice(i,1);break}}
 if(s.source!=='cashbox'&&!isWithdrawTx(t))t.purchaseDriver=Math.max(0,(Number(t.purchaseDriver)||0)-amount);
 t.purchaseBasket.remaining=Math.max(0,(Number(t.purchaseBasket.remaining)||0)+amount);
 t.purchaseBasket.settledDate='';t.purchaseBasket.settledBy='';
 arr.splice(Number(index),1);
 save(FUND_K,driverFunds);save(TXK,txs);
 try{renderAll()}catch(_e){}try{renderDriverFunds()}catch(_e2){}
}
renderPurchaseBaskets=function(){
 const box=$('purchaseBasketList');if(!box)return;
 const arr=openPurchaseBaskets();
 if(!arr.length){box.innerHTML='<div class="fundMeta">در حال حاضر تعهد بازی وجود ندارد.</div>';return}
 const canSettle=canSettleBaskets();
 box.innerHTML=arr.map(t=>{
  const b=t.purchaseBasket,remaining=Math.max(0,Number(b.remaining)||0),settled=basketSettledTotal(t);
  const settlements=Array.isArray(b.settlements)?b.settlements:[];
  const sHtml=settlements.length?`<div class="fundMeta">${settlements.map((s,idx)=>{
   const base='• '+esc(s.date||'')+' — '+esc(s.desc||'کارت رانندگان')+': '+money(s.amount)+' '+currencyUnit();
   if(!canEditBasketSettlement(s))return base;
   return '<span class="basketSettleLine">'+base+'<button type="button" class="miniIcon edit" data-basket-settle-edit="'+esc(t.id)+'" data-basket-settle-index="'+idx+'" title="ویرایش مبلغ" aria-label="ویرایش">✎</button><button type="button" class="miniIcon del" data-basket-settle-del="'+esc(t.id)+'" data-basket-settle-index="'+idx+'" title="حذف" aria-label="حذف">✕</button></span>';
  }).join('<br>')}</div>`:'';
  const _isWd=isWithdrawTx(t);
  const _meta=_isWd?('تاریخ برداشت: '+esc(t.date||'')+' · مبلغ برداشت: '+money(t.withdraw||0)+' '+currencyUnit()):('تاریخ خرید: '+esc(t.date||'')+' · مبلغ خرید: '+money(t.purchase||0)+' '+currencyUnit());
  return `<div class="basketCard"><div class="basketTop"><div><b>${esc(t.desc||(_isWd?'برداشت':'خرید'))}</b><div class="fundMeta">${_meta}</div></div><span class="statusPill pending">مانده تعهد: ${money(remaining)} ${currencyUnit()}</span></div><div class="fundNums"><div><small>کل تعهد</small><b>${money(b.amount||0)} ${currencyUnit()}</b></div><div><small>تسویه‌شده</small><b>${money(settled)} ${currencyUnit()}</b></div><div><small>مانده</small><b>${money(remaining)} ${currencyUnit()}</b></div></div>${sHtml}${canSettle?`<div class="fundActions"><button class="primary" type="button" data-basket-settle="${esc(t.id)}">تسویه تعهد (تنخواه / واریزی‌های امروز)</button></div>`:''}</div>`;
 }).join('');
};

/* (4) «مرجوعی» در انبار */
function v248CanReturn(){return isAdmin()||can('warehouseReceive')||can('warehouseEdit')}
function v248ReturnPickOptions(){
 const opts=[];
 (Array.isArray(procurement)?procurement:[]).forEach(r=>{
  if(!r||r.approvalStatus!=='approved')return;
  (r.items||[]).forEach((it,index)=>{
   if(!it||it.status!=='bought'||!it.deliveryDate||!it.warehouseReceived)return;
   opts.push({id:r.id,index,name:it.name||'کالا',qty:Number(it.qty)||0,pack:Number(it.pack)||0,unit:it.unit||''});
  });
 });
 if(!opts.length)return '<option value="">— کالای تکمیل‌شدهٔ قابل انتخاب وجود ندارد —</option>';
 return '<option value="">— انتخاب از خریدهای تکمیل‌شده (اختیاری) —</option>'+opts.map(o=>`<option value="${esc(o.id)}|${o.index}" data-name="${esc(o.name)}" data-qty="${esc(o.qty)}" data-pack="${esc(o.pack)}" data-unit="${esc(o.unit)}">${esc(o.name)} · ${fa(o.qty)} ${esc(o.unit||'')} · درخواست #${esc(o.id)}</option>`).join('');
}
function renderWarehouseReturns(box){
 const list=(Array.isArray(txs)?txs:[]).filter(x=>x&&x.isReturn).slice().reverse();
 const canReturn=v248CanReturn();
 const units=['عدد','کارتن','بسته','کیلوگرم','باکس'];
 box.innerHTML=`<div class="form returnForm"><div class="returnFormTitle">ثبت مرجوعی از خرید تکمیل‌شده</div>
  <div class="procField" style="margin-bottom:8px"><label class="flabel">انتخاب کالا از خریدهای تکمیل‌شده (اختیاری)</label><select class="finput" id="returnPickItem">${v248ReturnPickOptions()}</select></div>
  <div class="procGrid" style="grid-template-columns:1.6fr .8fr .8fr .9fr">
   <div class="procField"><label class="flabel">نام کالا</label><input class="finput" id="returnName" placeholder="نام کالا"></div>
   <div class="procField"><label class="flabel">تعداد مرجوعی</label><input class="finput" id="returnQty" inputmode="decimal" placeholder="0"></div>
   <div class="procField"><label class="flabel">تعداد دربسته</label><input class="finput" id="returnPack" inputmode="decimal" placeholder="0"></div>
   <div class="procField"><label class="flabel">واحد</label><select class="finput" id="returnUnit">${units.map(u=>`<option value="${u}">${u}</option>`).join('')}</select></div>
  </div>
  <button class="primary" id="returnSubmit" type="button" style="width:100%;margin-top:10px" ${canReturn?'':'disabled'}>ثبت مرجوعی و مبلغ بازگشتی</button>
 </div>
 <div id="returnHistory" class="supplyList returnHistory"></div>`;
 const hist=box.querySelector('#returnHistory');if(!hist)return;
 hist.innerHTML=list.length?list.map(x=>{
  const amt=Math.max(0,Number(x.returnAmount)||0);
  const dest=x.returnDestination==='credit'?'قابل استفاده در خرید دیگر':'بازگشت به تنخواه';
  const items=(Array.isArray(x.returnItems)?x.returnItems:[]).map(it=>`${esc(it.name||'کالا')} × ${fa(it.qty)} ${esc(it.unit||'')}${Number(it.pack)>0?' ('+fa(it.pack)+' عددی دربسته)':''}`).join('، ');
  return `<div class="returnRow"><div class="returnRowTop"><b>${esc(x.desc||'مرجوعی')}</b><span class="returnAmount">+${money(amt)} ${currencyUnit()}</span></div><div class="fundMeta">${esc(x.date||'')} · ${esc(dest)}${x.returnNote?' · یادداشت: '+esc(x.returnNote):''}</div><div class="fundMeta">${items||'—'}</div></div>`;
 }).join(''):'<div class="fundMeta">هنوز مرجوعی‌ای ثبت نشده است.</div>';
}
const _v248OrigRenderWarehouse=renderWarehouse;
renderWarehouse=function(){
 if(warehouseMode!=='return')return _v248OrigRenderWarehouse.apply(this,arguments);
 const box=$('warehouseList');if(!box)return;
 const controls=$('warehouseArchiveControls');if(controls)controls.classList.add('hidden');
 renderWarehouseReturns(box);
};
function submitReturnForm(){
 if(!v248CanReturn()){alert('دسترسی ثبت مرجوعی ندارید.');return}
 const name=String($('returnName')?.value||'').trim();
 const qty=num(String($('returnQty')?.value||'').trim());
 const pack=num(String($('returnPack')?.value||'').trim());
 const unit=String($('returnUnit')?.value||'').trim()||'عدد';
 if(!name){alert('نام کالا را وارد کن.');return}
 if(!(qty>0)){alert('تعداد مرجوعی باید بیشتر از صفر باشد.');return}
 openReturnAmountModal({items:[{name,qty,pack,unit}]});
}
function openReturnAmountModal(info){
 document.getElementById('returnAmountModal')?.remove();
 const overlay=document.createElement('div');overlay.id='returnAmountModal';overlay.className='fundPickerOverlay';
 overlay.innerHTML=`<div class="fundPickerCard" role="dialog" aria-modal="true" aria-labelledby="returnAmountTitle">
  <div class="fundPickerHead"><b id="returnAmountTitle">مبلغ بازگشتی مرجوعی</b><button type="button" class="fundPickerClose" aria-label="بستن">×</button></div>
  <p class="fundPickerHint">مبلغی که بابت این مرجوعی برگشت داده می‌شود را وارد کن و مشخص کن به کجا برمی‌گردد.</p>
  <label class="flabel" for="returnAmountInput">مبلغ بازگشتی (${currencyUnit()})</label>
  <input id="returnAmountInput" class="finput moneyInput" inputmode="numeric" placeholder="0" autocomplete="off">
  <div class="returnDestChoices">
   <label class="returnDest"><input type="radio" name="returnDest" value="cashbox" checked> <span>به تنخواه</span><small>مبلغ به تنخواه برمی‌گردد و در گردش حساب ثبت می‌شود.</small></label>
   <label class="returnDest"><input type="radio" name="returnDest" value="credit"> <span>قابل استفاده در خرید دیگر</span><small>مبلغ به‌عنوان اعتبار برای خرید بعدی ذخیره می‌شود.</small></label>
  </div>
  <label class="flabel" for="returnNoteInput">توضیح کوتاه (اختیاری)</label>
  <input id="returnNoteInput" class="finput" placeholder="مثلاً علت مرجوعی" autocomplete="off">
  <div class="fundPickerActions"><button type="button" class="outline fundPickCancel">انصراف</button><button type="button" class="primary" id="returnAmountConfirm">ثبت مرجوعی</button></div>
 </div>`;
 document.body.appendChild(overlay);document.body.style.overflow='hidden';
 const close=()=>{overlay.remove();document.body.style.overflow=''};
 overlay.querySelector('.fundPickerClose').onclick=close;overlay.querySelector('.fundPickCancel').onclick=close;
 overlay.addEventListener('click',e=>{if(e.target===overlay)close()});
 const inp=overlay.querySelector('#returnAmountInput');inp.addEventListener('input',()=>{inp.value=inp.value?fa(num(inp.value)):''});
 overlay.querySelector('#returnAmountConfirm').onclick=()=>{
  const amount=Math.round(toRial(inp.value)||0);
  if(!(amount>0)){alert('مبلغ بازگشتی را وارد کن.');return}
  const dest=overlay.querySelector('input[name="returnDest"]:checked')?.value||'cashbox';
  const note=String(overlay.querySelector('#returnNoteInput')?.value||'').trim();
  close();
  v248CreateReturnTx({items:info.items,amount,destination:dest,note});
  ['returnName','returnQty','returnPack'].forEach(id=>{const el=$(id);if(el)el.value=''});
 };
}
function v248CreateReturnTx(info){
 const p=nowParts();
 const amount=Math.max(0,Math.round(Number(info.amount)||0));
 const dest=info.destination==='credit'?'credit':'cashbox';
 const items=(Array.isArray(info.items)?info.items:[]).map(it=>({name:it.name||'کالا',qty:Number(it.qty)||0,pack:Number(it.pack)||0,unit:it.unit||''}));
 const itemsText=items.map(it=>{
  let s=it.name+' × '+fa(it.qty)+' '+(it.unit||'');
  if(it.pack>0)s+=' ('+fa(it.pack)+' عددی دربسته)';
  return s;
 }).join('، ');
 const destText=dest==='cashbox'?'بازگشت به تنخواه':'قابل استفاده در خرید دیگر';
 const note=String(info.note||'').trim();
 const desc='مرجوعی کالا: '+(itemsText||'—')+' · '+destText+' · مبلغ '+money(amount)+' '+currencyUnit()+(note?' · یادداشت: '+note:'');
 const tx={id:Date.now()+Math.floor(Math.random()*999999),date:today(),desc,isReturn:true,
  returnItems:items,returnAmount:amount,returnDestination:dest,returnNote:note,
  deposit:amount,depositType:dest,
  purchase:0,freight:0,purchaseSource:'',freightSource:'',purchaseCash:0,purchaseDriver:0,freightCash:0,freightDriver:0,
  returnBy:current?.name||'',createdDate:p.date,createdTime:p.time};
 (Array.isArray(txs)?txs:[]).push(tx);
 if(dest==='credit'){
  discountPool=Array.isArray(discountPool)?discountPool:[];
  discountPool.push({id:'dp_'+tx.id,amount,fromTxId:tx.id,fromDate:tx.date,fromDesc:'مرجوعی کالا: '+(itemsText||'—'),createdDate:today(),by:current?.name||'',note});
  try{save(DISCOUNT_POOL_K,discountPool,{force:true})}catch(_){}
 }
 save(TXK,txs);
 try{renderAll()}catch(_e){}
 try{renderWarehouse()}catch(_e2){}
 try{renderDiscountPoolBox()}catch(_e3){}
 alert('مرجوعی ثبت شد و مبلغ بازگشتی در گردش حساب ثبت گردید.');
 return tx;
}
function v248DecorateReturnRows(){
 const box=$('ledger');if(!box)return;
 box.querySelectorAll('.ledgerEntry').forEach(entry=>{
  const btn=entry.querySelector('[data-ledger-toggle]');if(!btn)return;
  const tx=(Array.isArray(txs)?txs:[]).find(x=>String(x.id)===String(btn.dataset.ledgerToggle));
  if(!tx||!tx.isReturn)return;
  entry.classList.add('returnItem');
  const pill=entry.querySelector('.ledgerTypePill');
  if(pill){pill.classList.remove('deposit','purchase','withdraw');pill.classList.add('return');pill.textContent='مرجوعی · '+(tx.returnDestination==='credit'?'قابل استفاده در خرید دیگر':'بازگشت به تنخواه')}
  const amt=entry.querySelector('.ledgerSummaryAmount');if(amt){amt.classList.add('green');amt.classList.remove('red','official','withdraw')}
 });
}
const _v248OrigRenderLedger=renderLedger;
renderLedger=function(){const r=_v248OrigRenderLedger.apply(this,arguments);try{v248DecorateReturnRows()}catch(_){}return r};
(function initV248Ui(){
 document.querySelectorAll('#pageWarehouse [data-warehouse-mode="return"]').forEach(b=>b.remove());
 const box=$('warehouseList');
 box?.addEventListener('click',e=>{if(e.target.closest('#returnSubmit'))submitReturnForm()});
 box?.addEventListener('change',e=>{
  const sel=e.target.closest('#returnPickItem');if(!sel)return;
  const v=String(sel.value||'');if(!v)return;
  const o=sel.selectedOptions&&sel.selectedOptions[0];if(!o)return;
  if($('returnName'))$('returnName').value=o.dataset.name||'';
  if($('returnQty'))$('returnQty').value=o.dataset.qty||'';
  if($('returnPack'))$('returnPack').value=o.dataset.pack||'';
  if($('returnUnit')&&o.dataset.unit)$('returnUnit').value=o.dataset.unit;
 });
 $('purchaseBasketList')?.addEventListener('click',e=>{
  const ed=e.target.closest('[data-basket-settle-edit]');if(ed){editBasketSettlement(ed.dataset.basketSettleEdit,Number(ed.dataset.basketSettleIndex));return}
  const del=e.target.closest('[data-basket-settle-del]');if(del){deleteBasketSettlement(del.dataset.basketSettleDel,Number(del.dataset.basketSettleIndex))}
 });
})();

/* ================= v249: انبار دو صفحه + برگشت به بازرگانی + سبد تخفیفات ================= */
let v249WhPage='incoming';
const _v249OrigSaveTx=saveTx;
const _v249OrigSaveCashboxDraft=saveCashboxDraft;
const _v249OrigBalanceDeltaOf=balanceDeltaOf;
const _v249OrigRenderAll=renderAll;
const _v249OrigRenderWarehouse=renderWarehouse;
const _v249OrigRenderProcurement=renderProcurement;

/* ---------- سبد تخفیفات: موجودی و مصرف ---------- */
function v249PoolAvailable(){return (Array.isArray(discountPool)?discountPool:[]).reduce((s,p)=>s+Math.max(0,Number(p&&p.amount)||0),0)}
function v249ConsumePool(amount){
 let remaining=Math.max(0,Math.round(Number(amount)||0));const used=[];
 const arr=Array.isArray(discountPool)?discountPool:[];const next=[];
 arr.forEach(p=>{
  const a=Math.max(0,Number(p&&p.amount)||0);
  if(a<=0.000001)return;
  if(remaining<=0.000001){next.push(p);return}
  const take=Math.min(a,remaining);
  try{if(p&&p.id)addDeletion(DISCOUNT_POOL_K,p.id)}catch(_){}
  used.push({poolId:p&&p.id,fromDesc:(p&&p.fromDesc)||'',amount:take});
  remaining-=take;
  const left=a-take;
  if(left>0.000001){next.push(Object.assign({},p,{id:'dp_'+Date.now()+'_'+Math.floor(Math.random()*1e6),amount:left}))}
 });
 discountPool=next;
 try{save(DISCOUNT_POOL_K,discountPool,{force:true})}catch(_){}
 return {used,leftover:Math.max(0,remaining)};
}
function v249ApplyPoolToTx(tx,amount){
 if(!tx)return false;amount=Math.round(Math.max(0,Number(amount)||0));if(!(amount>0))return false;
 if(amount>v249PoolAvailable()+0.5){alert('مبلغ سبد تخفیفات کافی نیست. موجودی: '+money(v249PoolAvailable())+' '+currencyUnit());return false}
 const res=v249ConsumePool(amount);
 tx.poolUsed=(Number(tx.poolUsed)||0)+amount;
 tx.v253PoolApplied=true;
 tx.poolCredits=Array.isArray(tx.poolCredits)?tx.poolCredits:[];
 res.used.forEach(u=>tx.poolCredits.push({poolId:u.poolId,fromDesc:u.fromDesc,amount:u.amount,date:today(),by:(current&&current.name)||''}));
 if(!String(tx.desc||'').includes('سبد تخفیفات'))tx.desc=String(tx.desc||'')+' | مصرف سبد تخفیفات: '+money(amount)+' '+currencyUnit();
 try{save(TXK,txs)}catch(_){}
 try{renderDiscountPoolBox()}catch(_){}
 return true;
}
function v249UpdatePoolStrip(){
 const box=$('v249PoolStrip');if(!box)return;
 const avail=v249PoolAvailable();
 const a=$('v249PoolStripAmount');if(a)a.textContent=money(avail)+' '+currencyUnit();
 const h=$('v249PoolStripHint');if(h)h.textContent=avail>0?'قابل استفاده در خرید، شارژ تنخواه و برداشت':'سبد تخفیفات خالی است';
}
function v249ActivePoolAmount(){
 const which=mode==='purchase'?'purchase':mode==='withdraw'?'withdraw':'';
 if(!which)return 0;
 const t=$(which+'PoolToggle');if(!t||!t.checked)return 0;
 return Math.max(0,Math.round(toRial($(which+'PoolAmount')?.value||'')||0));
}
function v249ResetPoolInputs(which){
 const map={purchase:['purchasePoolToggle','purchasePoolAmount','purchasePoolRow'],withdraw:['withdrawPoolToggle','withdrawPoolAmount','withdrawPoolRow'],cashbox:['cashboxPoolToggle','cashboxPoolAmount','cashboxPoolRow']};
 const ids=map[which];if(!ids)return;
 const t=$(ids[0]);if(t)t.checked=false;
 const a=$(ids[1]);if(a)a.value='';
 const r=$(ids[2]);if(r)r.classList.add('hidden');
}

/* ---------- انبار: دو صفحه ---------- */
function v249ShowWarehousePage(page){
 v249WhPage=page==='returns'?'returns':'incoming';
 const inc=$('warehouseIncomingSection'),ret=$('warehouseReturnsSection');
 if(inc)inc.classList.toggle('hidden',v249WhPage!=='incoming');
 if(ret)ret.classList.toggle('hidden',v249WhPage!=='returns');
 document.querySelectorAll('[data-warehouse-page]').forEach(b=>b.classList.toggle('active',b.getAttribute('data-warehouse-page')===v249WhPage));
}
function v249CanReturnToProc(){return isAdmin()||can('warehouseReceive')||can('warehouseEdit')||can('warehouseReturn')}
function v249CanResolveReturn(){return supplyEditPermission()}
function v249SetReturnFormOpen(open){
 const f=$('v249ReturnForm'),btn=$('v249ReturnToggle');if(!f)return;
 f.classList.toggle('hidden',!open);
 if(btn)btn.textContent=open?'×':'＋';
 if(open){const sel=$('v249ReturnPick');if(sel)sel.innerHTML=v248ReturnPickOptions()}
}
function v249RenderReturnHistory(){
 const box=$('v249ReturnHistory');if(!box)return;
 const list=(Array.isArray(txs)?txs:[]).filter(x=>x&&x.isReturn).slice().reverse();
 if(!list.length){box.innerHTML='<div class="v249Empty">هنوز مرجوعی‌ای ثبت نشده است.</div>';return}
 box.innerHTML=list.map(x=>{
  const amt=Math.max(0,Number(x.returnAmount)||0);
  const dest=x.returnDestination==='credit'?'سبد تخفیفات':'تنخواه';
  const items=(Array.isArray(x.returnItems)?x.returnItems:[]).map(it=>esc(it.name||'کالا')+' × '+fa(it.qty)+' '+esc(it.unit||'')).join('، ');
  return '<div class="v249ReturnItem"><span class="v249ReturnDot"></span><div class="v249ReturnMain"><b>'+(items||esc(x.desc||'مرجوعی'))+'</b><small>'+esc(x.date||'')+' · '+esc(dest)+(x.returnNote?' · '+esc(x.returnNote):'')+'</small></div><span class="v249ReturnAmt">+'+money(amt)+' '+currencyUnit()+'</span></div>';
 }).join('');
}
function v249DecorateWarehouse(){
 const box=$('warehouseList');if(!box)return;
 if(String(warehouseMode||'pending')!=='pending')return;
 const canRet=v249CanReturnToProc();
 box.querySelectorAll('.warehouseGoodsRow').forEach(row=>{
  const pick=row.querySelector('[data-warehouse-pick]');if(!pick)return;
  const rid=pick.getAttribute('data-warehouse-pick'),i=Number(pick.getAttribute('data-warehouse-i'));
  const r=(Array.isArray(procurement)?procurement:[]).find(x=>String(x.id)===String(rid));const it=r&&r.items&&r.items[i];
  if(!it)return;
  const info=row.querySelector('.warehouseGoodsInfo')||row;
  if(it.procReturn&&it.procReturn.status==='pending'){row.classList.add('hidden');return}
  if(canRet&&!info.querySelector('.v249ReturnBtn')){
   const b=document.createElement('button');b.type='button';b.className='v249ReturnBtn';b.textContent='برگشت به بازرگانی برای ویرایش';
   b.setAttribute('data-v249-rid',String(rid));b.setAttribute('data-v249-index',String(i));
   info.appendChild(b);
  }
 });
 box.querySelectorAll('.warehouseItem').forEach(card=>{
  const rows=[...card.querySelectorAll('.warehouseGoodsRow')];
  if(rows.length&&rows.every(r=>r.classList.contains('hidden')))card.classList.add('hidden');
 });
}
async function v249RequestReturnToProc(rid,index){
 if(!v249CanReturnToProc()){alert('دسترسی برگشت به بازرگانی برای این سمت فعال نیست.');return}
 const r=(Array.isArray(procurement)?procurement:[]).find(x=>String(x.id)===String(rid));const it=r&&r.items&&r.items[index];
 if(!r||!it||it.status!=='bought'){alert('این قلم قابل برگشت نیست.');return}
 const reason=await window.uiPrompt('دلیل برگشت به بازرگانی (اختیاری):','');
 if(reason===null)return;
 const p=nowParts()||{};
 it.procReturn={status:'pending',by:(current&&current.name)||'',byId:(current&&current.id)||'',date:today(),time:p.time||'',reason:String(reason||'').trim()};
 save(PROC_K,procurement);
 try{renderWarehouse()}catch(_){}
 alert('درخواست برای اعمال ویرایش به بازرگانی ارسال شد.');
}

/* ---------- بازرگانی: اقلام برگشتی ---------- */
function v249LinkedTxItem(rid,index){
 const list=(Array.isArray(txs)?txs:[]).filter(t=>t&&t.supplyLink&&String(t.supplyLink.requestId)===String(rid));
 for(const t of list){const arr=Array.isArray(t.supplyLink.items)?t.supplyLink.items:[];const li=arr.find(x=>Number(x.index)===Number(index));if(li)return {tx:t,li}}
 return null;
}
function v249UpdateLinkedQty(rid,index,qty){const f=v249LinkedTxItem(rid,index);if(!f)return;f.li.qty=qty;try{save(TXK,txs)}catch(_){}}
function v249ItemShareAmount(r,index){
 const f=v249LinkedTxItem(r&&r.id,index);if(!f)return 0;
 const total=Number(f.tx.purchase)||0;const items=Array.isArray(f.tx.supplyLink.items)?f.tx.supplyLink.items:[];
 const sum=items.reduce((a,x)=>a+Math.max(0,Number(x.qty)||0),0);
 const q=Math.max(0,Number(f.li.qty)||0);
 if(!(total>0)||!(sum>0))return 0;
 return Math.round(total*q/sum);
}
function v249PendingReturns(){
 const out=[];
 (Array.isArray(procurement)?procurement:[]).forEach(r=>{(r.items||[]).forEach((it,index)=>{if(it&&it.procReturn&&it.procReturn.status==='pending')out.push({r,it,index})})});
 return out;
}
function v249RenderProcReturns(){
 const sec=$('procReturnedSection'),box=$('procReturnedList');if(!sec||!box)return;
 const arr=v249CanResolveReturn()?v249PendingReturns():[];
 if(!arr.length){sec.classList.add('hidden');box.innerHTML='';return}
 sec.classList.remove('hidden');
 box.innerHTML=arr.map(o=>{
  const r=o.r,it=o.it,index=o.index;
  const cur=Number((it.boughtQty!=null?it.boughtQty:it.qty)||0);
  const amount=v249ItemShareAmount(r,index);
  const key=esc(String(r.id))+'|'+index;
  return '<div class="supplyRequest v249ProcReturn"><div class="supplyRequestHead"><div><b>'+esc(it.name||'کالا')+'</b><small>درخواست #'+esc(r.id)+' · برگشت از انبار توسط '+esc((it.procReturn&&it.procReturn.by)||'-')+' در '+esc((it.procReturn&&it.procReturn.date)||'')+'</small></div><span class="statusPill pending">بازگشتی</span></div><div class="v249ProcReturnBody">'+
   ((it.procReturn&&it.procReturn.reason)?'<div class="fundMeta">دلیل: '+esc(it.procReturn.reason)+'</div>':'')+
   '<div class="fundMeta">تعداد فعلی: <b>'+fa(cur)+'</b> '+esc(it.unit||'')+(amount>0?' · سهم مبلغ: '+money(amount)+' '+currencyUnit():'')+'</div>'+
   '<div class="v249ProcReturnActions"><input class="finput" inputmode="decimal" value="'+esc(String(cur))+'" data-v249-qty="'+key+'" aria-label="تعداد جدید"><button class="primary" type="button" data-v249-qty-save="'+key+'">اصلاح تعداد و ارسال به انبار</button><button class="outline" type="button" data-v249-notbuy="'+key+'">ثبت عدم خرید</button></div>'+
   '</div></div>';
 }).join('');
}
function v249SaveReturnQty(rid,index){
 if(!v249CanResolveReturn()){alert('دسترسی ندارید.');return}
 const r=(Array.isArray(procurement)?procurement:[]).find(x=>String(x.id)===String(rid));const it=r&&r.items&&r.items[index];
 if(!r||!it)return;
 const inp=document.querySelector('[data-v249-qty="'+String(rid)+'|'+index+'"]');
 const qty=num(String((inp&&inp.value)||'').trim());
 if(!(qty>0)){alert('تعداد جدید را درست وارد کن.');return}
 it.qty=qty;it.boughtQty=qty;
 try{v249UpdateLinkedQty(r.id,index,qty)}catch(_){}
 it.procReturn=Object.assign({},it.procReturn||{},{status:'resolved',resolvedBy:(current&&current.name)||'',resolvedDate:today(),newQty:qty});
 save(PROC_K,procurement);
 try{renderProcurement()}catch(_){}
 try{renderWarehouse()}catch(_){}
 alert('تعداد اصلاح شد و درخواست دوباره به انبار ارسال شد.');
}
function v249OpenNotBought(rid,index){
 if(!v249CanResolveReturn()){alert('دسترسی ندارید.');return}
 const r=(Array.isArray(procurement)?procurement:[]).find(x=>String(x.id)===String(rid));const it=r&&r.items&&r.items[index];
 if(!r||!it)return;
 const amount=v249ItemShareAmount(r,index)||0;
 document.getElementById('v249NotBuyModal')?.remove();
 const overlay=document.createElement('div');overlay.id='v249NotBuyModal';overlay.className='fundPickerOverlay';
 overlay.innerHTML='<div class="fundPickerCard" role="dialog" aria-modal="true">'+
  '<div class="fundPickerHead"><b>تعیین تکلیف مبلغ خرید نشده</b><button type="button" class="fundPickerClose" aria-label="بستن">×</button></div>'+
  '<p class="fundPickerHint">کالای «'+esc(it.name||'کالا')+'» خریداری نشده است. مشخص کن مبلغی که بابت این تراکنش خرید ثبت شده چه شد.</p>'+
  '<label class="flabel" for="v249NotBuyAmount">مبلغ ('+currencyUnit()+')</label>'+
  '<input id="v249NotBuyAmount" class="finput moneyInput" inputmode="numeric" value="'+(amount?esc(fa(moneyInputValue(amount))):'')+'" placeholder="0" autocomplete="off">'+
  '<label class="flabel" for="v249NotBuyDest">مقصد / نحوهٔ برگشت</label>'+
  '<select id="v249NotBuyDest" class="select"><option value="cashbox">برگشت به تنخواه</option><option value="driver">برگشت به کارت رانندگان</option><option value="credit">قابل استفاده در خرید دیگر (سبد تخفیفات)</option><option value="none">هزینه/سایر (فقط ثبت)</option></select>'+
  '<label class="flabel" for="v249NotBuyNote">توضیح</label>'+
  '<input id="v249NotBuyNote" class="finput" placeholder="علت عدم خرید یا توضیح برگشت" autocomplete="off">'+
  '<div class="fundPickerActions"><button type="button" class="outline fundPickCancel">انصراف</button><button type="button" class="primary" id="v249NotBuyConfirm">ثبت عدم خرید</button></div>'+
  '</div>';
 document.body.appendChild(overlay);document.body.style.overflow='hidden';
 const close=()=>{overlay.remove();document.body.style.overflow=''};
 overlay.querySelector('.fundPickerClose').onclick=close;overlay.querySelector('.fundPickCancel').onclick=close;
 overlay.addEventListener('click',e=>{if(e.target===overlay)close()});
 const inp=overlay.querySelector('#v249NotBuyAmount');inp.addEventListener('input',()=>{inp.value=inp.value?fa(num(inp.value)):''});
 overlay.querySelector('#v249NotBuyConfirm').onclick=()=>{
  const amt=Math.round(toRial(inp.value)||0);
  const dest=overlay.querySelector('#v249NotBuyDest').value||'none';
  const note=String(overlay.querySelector('#v249NotBuyNote').value||'').trim();
  close();
  v249ConfirmNotBought(rid,index,{amount:amt,destination:dest,note});
 };
}
function v249ConfirmNotBought(rid,index,info){
 const r=(Array.isArray(procurement)?procurement:[]).find(x=>String(x.id)===String(rid));const it=r&&r.items&&r.items[index];
 if(!r||!it)return;
 const amt=Math.max(0,Math.round(Number(info.amount)||0));
 const note=String(info.note||'').trim();
 it.status='unavailable';
 it.reason=note||'عدم خرید (بازگشتی از انبار)';
 it.deliveryDate='';it.deliveryDelayDays=0;
 it.unavailableDate=today();
 it.notBoughtMoney={amount:amt,destination:info.destination||'none',note,date:today(),by:(current&&current.name)||''};
 it.procReturn=Object.assign({},it.procReturn||{},{status:'resolved',resolvedBy:(current&&current.name)||'',resolvedDate:today(),notBought:true});
 if(amt>0){
  if(info.destination==='cashbox'||info.destination==='driver'){
   const p=nowParts()||{};
   txs.push({id:Date.now()+Math.floor(Math.random()*999999),date:today(),desc:'برگشت مبلغ عدم خرید: '+String(it.name||'کالا')+' · درخواست #'+r.id+(note?' · '+note:''),deposit:amt,depositType:info.destination,purchase:0,freight:0,purchaseSource:'',freightSource:'',purchaseCash:0,purchaseDriver:0,freightCash:0,freightDriver:0,notBoughtRefund:true,notBoughtRef:{requestId:r.id,index,by:(current&&current.name)||''},createdDate:p.date,createdTime:p.time});
  }else if(info.destination==='credit'){
   discountPool=Array.isArray(discountPool)?discountPool:[];
   discountPool.push({id:'dp_'+Date.now()+'_'+Math.floor(Math.random()*1e6),amount:amt,fromTxId:null,fromDate:today(),fromDesc:'عدم خرید: '+String(it.name||'کالا'),createdDate:today(),by:(current&&current.name)||'',note});
   try{save(DISCOUNT_POOL_K,discountPool,{force:true})}catch(_){}
  }
 }
 save(PROC_K,procurement);try{save(TXK,txs)}catch(_){}
 try{renderProcurement()}catch(_){}
 try{renderAll()}catch(_){}
 try{renderWarehouse()}catch(_){}
 alert('عدم خرید ثبت شد'+(amt>0?' و تعیین تکلیف مبلغ ذخیره شد.':'.'));
}

/* ---------- بازنویسی‌ها ---------- */
balanceDeltaOf=function(x){
 const base=_v249OrigBalanceDeltaOf.apply(this,arguments);
 if(!x)return base;
 const pu=Number(x.poolUsed)||0;
 if(!(pu>0))return base;
 const isDeposit=!!x.deposit&&!Number(x.withdraw);
 return isDeposit?base-pu:base+pu;
};
renderAll=function(){const r=_v249OrigRenderAll.apply(this,arguments);try{v249UpdatePoolStrip()}catch(_){}return r};
renderWarehouse=function(){
 if(v249WhPage==='returns'){
  if($('warehouseIncomingSection'))$('warehouseIncomingSection').classList.add('hidden');
  if($('warehouseReturnsSection'))$('warehouseReturnsSection').classList.remove('hidden');
  const controls=$('warehouseArchiveControls');if(controls)controls.classList.add('hidden');
  v249RenderReturnHistory();
  return;
 }
 if($('warehouseIncomingSection'))$('warehouseIncomingSection').classList.remove('hidden');
 if($('warehouseReturnsSection'))$('warehouseReturnsSection').classList.add('hidden');
 const r=_v249OrigRenderWarehouse.apply(this,arguments);
 try{v249DecorateWarehouse()}catch(_){}
 return r;
};
renderProcurement=function(){const r=_v249OrigRenderProcurement.apply(this,arguments);try{v249RenderProcReturns()}catch(_){}return r};
function v249SaveTxHandler(){
 const m=mode,editId=editingId,beforeLen=(Array.isArray(txs)?txs.length:0);
 const oldTxBefore=editId?((Array.isArray(txs)?txs:[]).find(t=>String(t.id)===String(editId))||null):null;
 const alreadyPool=oldTxBefore?Math.max(0,Number(oldTxBefore.poolUsed)||0):0;
 const poolAmt=(m==='purchase'&&typeof v253EditPoolUsed==='number'&&v253EditPoolUsed>0)?v253EditPoolUsed:v249ActivePoolAmount();
 if(poolAmt>0&&alreadyPool<=0&&poolAmt>v249PoolAvailable()+0.5){alert('مبلغ سبد تخفیفات کافی نیست. موجودی: '+money(v249PoolAvailable())+' '+currencyUnit());return}
 _v249OrigSaveTx.apply(this,arguments);
 let target=null;
 if(editId){if(editingId===null)target=(Array.isArray(txs)?txs:[]).find(t=>String(t.id)===String(editId));}
 else if((Array.isArray(txs)?txs.length:0)>beforeLen)target=txs[txs.length-1];
 if(target){
  if(editId&&alreadyPool>0){target.poolUsed=alreadyPool;target.poolCredits=Array.isArray(oldTxBefore.poolCredits)?oldTxBefore.poolCredits.map(c=>({...c})):[];target.v253PoolApplied=true;try{save(TXK,txs)}catch(_){}try{renderAll()}catch(_){}}
  else if(poolAmt>0&&v249ApplyPoolToTx(target,poolAmt)){try{renderAll()}catch(_){}try{renderLedger()}catch(_){}}
  v249ResetPoolInputs(m==='withdraw'?'withdraw':'purchase');
 }
}
function v249SaveCashboxHandler(){
 const t=$('cashboxPoolToggle');
 const poolAmt=(t&&t.checked)?Math.max(0,Math.round(toRial($('cashboxPoolAmount')?.value||'')||0)):0;
 if(poolAmt>0&&poolAmt>v249PoolAvailable()+0.5){alert('مبلغ سبد تخفیفات کافی نیست.');return}
 const beforeLen=(Array.isArray(txs)?txs.length:0);
 _v249OrigSaveCashboxDraft.apply(this,arguments);
 if(poolAmt>0&&(Array.isArray(txs)?txs.length:0)>beforeLen){
  const created=txs.slice(beforeLen);let rem=poolAmt;
  for(const tx of created){if(rem<=0)break;const cap=Math.max(0,Number(tx.deposit)||0);const take=Math.min(cap,rem);if(take>0&&v249ApplyPoolToTx(tx,take))rem-=take;}
  try{renderAll()}catch(_){}
 }
 v249ResetPoolInputs('cashbox');
}

/* ---------- سیم‌کشی ---------- */
(function initV249Ui(){
 document.querySelectorAll('[data-warehouse-page]').forEach(b=>b.addEventListener('click',()=>{v249ShowWarehousePage(b.getAttribute('data-warehouse-page'));try{renderWarehouse()}catch(_){}}));
 $('v249ReturnToggle')?.addEventListener('click',()=>{const f=$('v249ReturnForm');v249SetReturnFormOpen(!!f&&f.classList.contains('hidden'))});
 $('v249ReturnSubmit')?.addEventListener('click',()=>{
  if(!v248CanReturn()){alert('دسترسی ثبت مرجوعی برای این سمت فعال نیست.');return}
  const name=String($('v249ReturnName')?.value||'').trim();
  const qty=num(String($('v249ReturnQty')?.value||'').trim());
  const pack=num(String($('v249ReturnPack')?.value||'').trim());
  const unit=String($('v249ReturnUnit')?.value||'').trim()||'عدد';
  if(!name){alert('نام کالا را وارد کن.');return}
  if(!(qty>0)){alert('تعداد مرجوعی را درست وارد کن.');return}
  openReturnAmountModal({items:[{name,qty,pack,unit}]});
  ['v249ReturnName','v249ReturnQty','v249ReturnPack'].forEach(id=>{const el=$(id);if(el)el.value=''});
  v249SetReturnFormOpen(false);
 });
 $('v249ReturnPick')?.addEventListener('change',e=>{
  const sel=e.target;const v=String(sel.value||'');if(!v)return;
  const o=sel.selectedOptions&&sel.selectedOptions[0];if(!o)return;
  if($('v249ReturnName'))$('v249ReturnName').value=o.getAttribute('data-name')||'';
  if($('v249ReturnQty'))$('v249ReturnQty').value=o.getAttribute('data-qty')||'';
  if($('v249ReturnPack'))$('v249ReturnPack').value=o.getAttribute('data-pack')||'';
  if($('v249ReturnUnit')&&o.getAttribute('data-unit'))$('v249ReturnUnit').value=o.getAttribute('data-unit');
 });
 $('warehouseList')?.addEventListener('click',e=>{
  const btn=e.target.closest('.v249ReturnBtn');if(!btn)return;
  v249RequestReturnToProc(btn.getAttribute('data-v249-rid'),Number(btn.getAttribute('data-v249-index')));
 });
 $('procReturnedList')?.addEventListener('click',e=>{
  const sv=e.target.closest('[data-v249-qty-save]');
  if(sv){
   if(sv.dataset.v274Busy)return;
   const p=String(sv.getAttribute('data-v249-qty-save')).split('|');
   const inp=document.querySelector('[data-v249-qty="'+String(p[0])+'|'+p[1]+'"]');
   const qty=num(String((inp&&inp.value)||'').trim());
   if(!(qty>0)){alert('تعداد جدید را درست وارد کن.');return}
   sv.dataset.v274Busy='1';
   sv.classList.add('v274CheckOk');
   setTimeout(()=>{try{v249SaveReturnQty(Number(p[0]),Number(p[1]))}catch(_){}},520);
   return;
  }
  const nb=e.target.closest('[data-v249-notbuy]');
  if(nb){
   if(nb.dataset.v274Busy)return;
   nb.dataset.v274Busy='1';
   const p=String(nb.getAttribute('data-v249-notbuy')).split('|');
   nb.classList.add('v274NotBuyRed');
   setTimeout(()=>{try{v249OpenNotBought(Number(p[0]),Number(p[1]))}catch(_){}},380);
   return;
  }
 });
 [['purchasePoolToggle','purchasePoolRow','purchasePoolMax'],['withdrawPoolToggle','withdrawPoolRow','withdrawPoolMax'],['cashboxPoolToggle','cashboxPoolRow','cashboxPoolMax']].forEach(cfg=>{
  const t=$(cfg[0]);if(!t)return;
  t.addEventListener('change',()=>{const r=$(cfg[1]);if(r)r.classList.toggle('hidden',!t.checked);const m=$(cfg[2]);if(m)m.textContent='موجودی: '+money(v249PoolAvailable())+' '+currencyUnit()});
 });
 ['purchasePoolAmount','withdrawPoolAmount','cashboxPoolAmount'].forEach(id=>{const el=$(id);if(!el)return;el.addEventListener('input',()=>{el.value=el.value?fa(num(el.value)):''})});
 if($('saveBtn'))$('saveBtn').onclick=v249SaveTxHandler;
 if($('saveCashboxDraft'))$('saveCashboxDraft').onclick=v249SaveCashboxHandler;
 if($('cancelEdit'))$('cancelEdit').onclick=()=>{try{resetForm()}catch(_){}v249ResetPoolInputs('purchase');v249ResetPoolInputs('withdraw')};
 try{v249UpdatePoolStrip()}catch(_){}
})();

/* ================= v250: پالایش رابط کاربری ================= */
(function v250Layer(){
 'use strict';

 /* ---------- کارت سبد تخفیفات: یک‌خطی و پنهان در حالت صفر ---------- */
 v249UpdatePoolStrip=function(){
  const box=$('v249PoolStrip');if(!box)return;
  const avail=v249PoolAvailable();
  box.classList.toggle('hidden',!(avail>0));
  if(!(avail>0))return;
  const a=$('v249PoolStripAmount');if(a)a.textContent=money(avail)+' '+currencyUnit();
  const h=$('v249PoolStripHint');if(h)h.textContent='خرید، برداشت و شارژ تنخواه';
 };

 /* ---------- برگشت کل درخواست به بازرگانی (یک کلید برای کل درخواست) ---------- */
 v249DecorateWarehouse=function(){
  const box=$('warehouseList');if(!box)return;
  if(String(warehouseMode||'pending')!=='pending')return;
  const canRet=v249CanReturnToProc();
  box.querySelectorAll('.warehouseItem').forEach(card=>{
   const pick=card.querySelector('[data-warehouse-pick]');
   const rid=pick?pick.getAttribute('data-warehouse-pick'):null;
   const r=rid?(Array.isArray(procurement)?procurement:[]).find(x=>String(x.id)===String(rid)):null;
   if(r&&r.procReturn&&r.procReturn.status==='pending'){card.classList.add('hidden');return}
   const tools=card.querySelector('.warehouseBatchTools');
   if(tools&&canRet&&rid&&!tools.querySelector('.v250ReturnReqBtn')){
    const b=document.createElement('button');
    b.type='button';b.className='v250ReturnReqBtn';
    b.textContent='برگشت کل درخواست به بازرگانی برای ویرایش';
    b.setAttribute('data-v250-return-rid',String(rid));
    tools.appendChild(b);
   }
  });
 };
 v249RequestReturnToProc=async function(rid){
  if(!v249CanReturnToProc()){alert('دسترسی برگشت به بازرگانی برای این سمت فعال نیست.');return}
  const r=(Array.isArray(procurement)?procurement:[]).find(x=>String(x.id)===String(rid));
  if(!r){alert('درخواست یافت نشد.');return}
  const bought=(r.items||[]).filter(it=>it&&it.status==='bought');
  if(!bought.length){alert('این درخواست قلم خریداری‌شده‌ای برای برگشت ندارد.');return}
  const reason=await window.uiPrompt('دلیل برگشت کل درخواست به بازرگانی (اختیاری):','');
  if(reason===null)return;
  const p=nowParts()||{};
  r.procReturn={status:'pending',by:(current&&current.name)||'',byId:(current&&current.id)||'',date:today(),time:p.time||'',reason:String(reason||'').trim()};
  save(PROC_K,procurement);
  try{renderWarehouse()}catch(_){}
  try{renderProcurement()}catch(_){}
  alert('کل درخواست برای اعمال ویرایش به بازرگانی ارسال شد.');
 };

 /* ---------- بازرگانی: تعیین تکلیف کل درخواست برگشتی ---------- */
 v249PendingReturns=function(){
  const out=[];
  (Array.isArray(procurement)?procurement:[]).forEach(r=>{if(r&&r.procReturn&&r.procReturn.status==='pending')out.push(r)});
  return out;
 };
 v249RenderProcReturns=function(){
  const sec=$('procReturnedSection'),box=$('procReturnedList');if(!sec||!box)return;
  const arr=v249CanResolveReturn()?v249PendingReturns():[];
  const __tab=document.querySelector('[data-proc-tab].active');
  const __act=__tab?__tab.getAttribute('data-proc-tab'):'supply';
  const __show=arr.length>0&&__act==='supply';
  if(!__show){sec.classList.add('hidden');sec.hidden=true;box.innerHTML='';return}
  sec.classList.remove('hidden');sec.hidden=false;
  box.innerHTML=arr.map(r=>{
   const bought=(r.items||[]).map((it,index)=>({it,index})).filter(x=>x.it&&x.it.status==='bought');
   const rows=bought.map(({it,index})=>{
    const cur=Number((it.boughtQty!=null?it.boughtQty:it.qty)||0);
    const amount=v249ItemShareAmount(r,index);
    const key=esc(String(r.id))+'|'+index;
    return '<div class="v249ProcReturnBody" style="border-top:1px dashed #eee3f3;padding-top:7px;margin-top:7px"><div class="fundMeta"><b>'+esc(it.name||'کالا')+'</b> · تعداد فعلی: <b>'+fa(cur)+'</b> '+esc(it.unit||'')+(amount>0?' · سهم مبلغ: '+money(amount)+' '+currencyUnit():'')+'</div><div class="v249ProcReturnActions"><input class="finput" inputmode="decimal" value="'+esc(String(cur))+'" data-v249-qty="'+key+'" aria-label="تعداد جدید"><button class="primary" type="button" data-v249-qty-save="'+key+'">اصلاح تعداد</button><button class="outline" type="button" data-v249-notbuy="'+key+'">ثبت عدم خرید</button></div></div>';
   }).join('');
   return '<div class="supplyRequest v249ProcReturn"><div class="supplyRequestHead"><div><b>درخواست #'+esc(r.id)+'</b><small>برگشت کل درخواست توسط '+esc((r.procReturn&&r.procReturn.by)||'-')+' در '+esc((r.procReturn&&r.procReturn.date)||'')+' · '+fa(bought.length)+' قلم خریداری‌شده</small></div><span class="statusPill pending">بازگشتی</span></div>'+((r.procReturn&&r.procReturn.reason)?'<div class="fundMeta">دلیل: '+esc(r.procReturn.reason)+'</div>':'')+(bought.length?rows:'<div class="fundMeta">قلم خریداری‌شده‌ای باقی نمانده است؛ برای ارسال به انبار تأیید کن.</div>')+'<button class="primary" type="button" data-v250-resolve="'+esc(String(r.id))+'" style="margin-top:9px;height:40px">تأیید نهایی و ارسال کل درخواست به انبار</button></div>';
  }).join('');
 };
 v249SaveReturnQty=function(rid,index){
  if(!v249CanResolveReturn()){alert('دسترسی ندارید.');return}
  const r=(Array.isArray(procurement)?procurement:[]).find(x=>String(x.id)===String(rid));
  const it=r&&r.items&&r.items[index];
  if(!r||!it)return;
  const inp=document.querySelector('[data-v249-qty="'+String(rid)+'|'+index+'"]');
  const qty=num(String((inp&&inp.value)||'').trim());
  if(!(qty>0)){alert('تعداد جدید را درست وارد کن.');return}
  it.qty=qty;it.boughtQty=qty;
  try{v249UpdateLinkedQty(r.id,index,qty)}catch(_){}
  save(PROC_K,procurement);
  try{renderProcurement()}catch(_){}
  try{renderWarehouse()}catch(_){}
 };
 function v250ResolveRequestReturn(rid){
  if(!v249CanResolveReturn()){alert('دسترسی ندارید.');return}
  const r=(Array.isArray(procurement)?procurement:[]).find(x=>String(x.id)===String(rid));
  if(!r||!r.procReturn)return;
  r.procReturn=Object.assign({},r.procReturn,{status:'resolved',resolvedBy:(current&&current.name)||'',resolvedDate:today()});
  save(PROC_K,procurement);
  try{renderProcurement()}catch(_){}
  try{renderWarehouse()}catch(_){}
  alert('درخواست تأیید و دوباره به انبار ارسال شد.');
 }
 v249ConfirmNotBought=function(rid,index,info){
  const r=(Array.isArray(procurement)?procurement:[]).find(x=>String(x.id)===String(rid));
  const it=r&&r.items&&r.items[index];
  if(!r||!it)return;
  const amt=Math.max(0,Math.round(Number(info.amount)||0));
  const note=String(info.note||'').trim();
  it.status='unavailable';
  it.reason=note||'عدم خرید (بازگشتی از انبار)';
  it.deliveryDate='';it.deliveryDelayDays=0;
  it.unavailableDate=today();
  it.notBoughtMoney={amount:amt,destination:info.destination||'none',note,date:today(),by:(current&&current.name)||''};
  if(amt>0){
   if(info.destination==='cashbox'||info.destination==='driver'){
    const p=nowParts()||{};
    txs.push({id:Date.now()+Math.floor(Math.random()*999999),date:today(),desc:'برگشت مبلغ عدم خرید: '+String(it.name||'کالا')+' · درخواست #'+r.id+(note?' · '+note:''),deposit:amt,depositType:info.destination,purchase:0,freight:0,purchaseSource:'',freightSource:'',purchaseCash:0,purchaseDriver:0,freightCash:0,freightDriver:0,notBoughtRefund:true,notBoughtRef:{requestId:r.id,index,by:(current&&current.name)||''},createdDate:p.date,createdTime:p.time});
   }else if(info.destination==='credit'){
    discountPool=Array.isArray(discountPool)?discountPool:[];
    discountPool.push({id:'dp_'+Date.now()+'_'+Math.floor(Math.random()*1e6),amount:amt,fromTxId:null,fromDate:today(),fromDesc:'عدم خرید: '+String(it.name||'کالا'),createdDate:today(),by:(current&&current.name)||'',note});
    try{save(DISCOUNT_POOL_K,discountPool,{force:true})}catch(_){}
   }
  }
  save(PROC_K,procurement);try{save(TXK,txs)}catch(_){}
  try{renderProcurement()}catch(_){}
  try{renderAll()}catch(_){}
  try{renderWarehouse()}catch(_){}
  alert('عدم خرید ثبت شد'+(amt>0?' و تعیین تکلیف مبلغ ذخیره شد.':'.'));
 };

 /* ---------- برداشت: ادغام سبد تخفیفات در منبع برداشت ---------- */
 const _v250OrigWithdrawPartsOf=withdrawPartsOf;
 withdrawPartsOf=function(x){
  const src=(x&&x.withdrawSource)||'cashbox';
  const total=Math.max(0,Number(x&&x.withdraw)||0);
  if(src==='pool')return {cashbox:0,driver:0,basket:0,pool:total};
  const base=_v250OrigWithdrawPartsOf.apply(this,arguments);
  return {cashbox:base.cashbox,driver:base.driver,basket:base.basket,pool:0};
 };
 withdrawSourceLabel=function(x){
  const p=withdrawPartsOf(x);const labels=[];
  if(p.pool>0)labels.push('سبد تخفیفات');
  if(p.cashbox>0)labels.push('تنخواه');
  if(p.driver>0)labels.push('کارت رانندگان');
  if(p.basket>0)labels.push('تعهد فردا');
  return labels.length?labels.join(' + '):'تنخواه';
 };
 v249ActivePoolAmount=function(){
  if(mode==='withdraw'){
   const src=String(($('withdrawSource')&&$('withdrawSource').value)||'cashbox');
   if(src!=='pool')return 0;
   return Math.max(0,Math.round(toRial(($('withdrawPoolAmount')&&$('withdrawPoolAmount').value)||'')||0));
  }
  if(mode==='purchase'){
   const t=$('purchasePoolToggle');if(!t||!t.checked)return 0;
   return Math.max(0,Math.round(toRial(($('purchasePoolAmount')&&$('purchasePoolAmount').value)||'')||0));
  }
  return 0;
 };
 v249ResetPoolInputs=function(which){
  if(which==='withdraw'){const u=$('withdrawPoolUse');if(u)u.classList.add('hidden');const a=$('withdrawPoolAmount');if(a)a.value='';return}
  if(which==='purchase'){const t=$('purchasePoolToggle');if(t)t.checked=false;const a=$('purchasePoolAmount');if(a)a.value='';const r=$('purchasePoolRow');if(r)r.classList.add('hidden');return}
 };
 function v250SyncWithdrawPool(){
  const src=String(($('withdrawSource')&&$('withdrawSource').value)||'cashbox');
  const use=$('withdrawPoolUse');if(use)use.classList.toggle('hidden',src!=='pool');
  const max=$('withdrawPoolMax');if(max)max.textContent='موجودی: '+money(v249PoolAvailable())+' '+currencyUnit();
  if(src==='pool'&&editingId){
   const amt=$('withdrawPoolAmount');
   if(amt&&!amt.value){
    const tx=(Array.isArray(txs)?txs:[]).find(t=>String(t.id)===String(editingId));
    const pu=tx?Math.max(0,Number((tx.withdrawParts&&tx.withdrawParts.pool)||0)):0;
    if(pu>0)amt.value=fa(moneyInputValue(pu));
   }
  }
 }
 const _v250OrigSetMode=setMode;
 setMode=function(m){const r=_v250OrigSetMode.apply(this,arguments);try{v250SyncWithdrawPool()}catch(_){}return r};

 /* ---------- شارژ تنخواه: ادغام سبد تخفیفات در منبع شارژ ---------- */
 cashboxDraftHtml=function(item,i){
  const src=(item.source==='driver'||item.source==='pool')?item.source:'cashbox';
  const uses=Array.isArray(item.fundUses)?item.fundUses:[];
  const usesTotal=uses.reduce((a,u)=>a+Math.max(0,Number(u.amount)||0),0);
  const picks=uses.map(u=>{const f=driverFunds.find(x=>String(x.id)===String(u.fundId));return (f?(f.desc||'واریزی کارت رانندگان'):'واریزی حذف‌شده')}).join(' ، ');
  const amountBlock='<label class="flabel">مبلغ (ریال)</label><input class="finput moneyInput" data-cashbox-prop="amount" inputmode="numeric" value="'+esc(item.amount||'')+'" placeholder="50,000,000">';
  const poolBlock='<div class="v249PoolUse" style="margin-top:0"><div class="v249PoolRow" style="margin-top:0"><input class="finput moneyInput" data-cashbox-prop="amount" inputmode="numeric" value="'+esc(item.amount||'')+'" placeholder="مبلغ استفاده از سبد تخفیفات (ریال)" aria-label="مبلغ استفاده از سبد تخفیفات"><span class="v249PoolMax">موجودی: '+money(v249PoolAvailable())+' '+currencyUnit()+'</span></div></div>';
  const driverBlock='<div class="cashboxDriverPick"><div class="cashboxDriverPickTop">'+(uses.length?('<span class="cashboxPickNames">انتخاب‌شده: '+esc(picks)+'</span>'):'<span class="cashboxPickNames cashboxPickEmpty">هنوز واریزی‌ای انتخاب نشده است</span>')+'<button type="button" class="outline cashboxPickBtn" data-cashbox-pick="'+i+'">انتخاب واریزی‌ها</button></div><div class="cashboxPickTotal">مبلغ شارژ: <b>'+money(usesTotal)+' '+currencyUnit()+'</b></div></div>';
  return '<div class="requestItem" data-cashbox-draft="'+i+'"><div class="requestItemTop"><span class="requestItemNo">شارژ تنخواه '+(i+1)+'</span></div><div class="twocol"><div><label class="flabel">تاریخ شمسی</label><div class="datePickWrap"><input class="finput jalaliInput" data-cashbox-prop="date" value="'+esc(item.date||today())+'" readonly><button class="calendarBtn" type="button" data-open-cashbox-date="1">▣</button></div></div><div><label class="flabel">منبع شارژ</label><select class="select" data-cashbox-prop="source" aria-label="منبع شارژ تنخواه"><option value="cashbox"'+(src==='cashbox'?' selected':'')+'>نقد</option><option value="driver"'+(src==='driver'?' selected':'')+'>از واریزی کارت رانندگان</option><option value="pool"'+(src==='pool'?' selected':'')+'>سبد تخفیفات</option></select></div></div>'+(src==='driver'?driverBlock:(src==='pool'?poolBlock:amountBlock))+'<label class="flabel">شرح شارژ تنخواه</label><input class="finput" data-cashbox-prop="desc" value="'+esc(item.desc||'')+'" placeholder="شارژ تنخواه"></div>';
 };
 function v250SaveCashboxHandler(){
  const rows=cashboxDraft.map(x=>({poolUsed:(x&&x.source==='pool')?Math.max(0,Math.round(toRial(x&&x.amount)||0)):0}));
  const needPool=rows.reduce((a,r)=>a+r.poolUsed,0);
  if(needPool>v249PoolAvailable()+0.5){alert('موجودی سبد تخفیفات کافی نیست. موجودی: '+money(v249PoolAvailable())+' '+currencyUnit());return}
  const beforeLen=(Array.isArray(txs)?txs.length:0);
  _v249OrigSaveCashboxDraft.apply(this,arguments);
  if(needPool>0&&(Array.isArray(txs)?txs.length:0)>beforeLen){
   const created=txs.slice(beforeLen);
   for(let i=0;i<created.length;i++){const pu=rows[i]?rows[i].poolUsed:0;if(pu>0){try{v249ApplyPoolToTx(created[i],pu)}catch(_){}}}
   try{renderAll()}catch(_){}
  }
 }

 /* ---------- فرم مرجوعی: پیکر اپ به‌جای select پیش‌فرض مرورگر ---------- */
 function v250OpenReturnPick(){
  const opts=[];
  (Array.isArray(procurement)?procurement:[]).forEach(r=>{
   if(!r||r.approvalStatus!=='approved')return;
   (r.items||[]).forEach((it,index)=>{
    if(!it||it.status!=='bought'||!it.deliveryDate||!it.warehouseReceived)return;
    opts.push({id:r.id,index,name:it.name||'کالا',qty:Number(it.qty)||0,pack:Number(it.pack)||0,unit:it.unit||''});
   });
  });
  document.getElementById('v250PickOverlay')?.remove();
  const ov=document.createElement('div');ov.id='v250PickOverlay';ov.className='v250PickOverlay';
  const body=opts.length?opts.slice().reverse().map(o=>'<button type="button" class="v250PickItem" data-v250-pick="1" data-name="'+esc(o.name)+'" data-qty="'+esc(o.qty)+'" data-pack="'+esc(o.pack)+'" data-unit="'+esc(o.unit)+'"><span class="v250PickItemMain"><b>'+esc(o.name)+'</b><small>درخواست #'+esc(o.id)+'</small></span><span class="v250PickItemAmt">'+fa(o.qty)+(o.pack?' · '+fa(o.pack)+' عددی':'')+(o.unit?' '+esc(o.unit):'')+'</span></button>').join(''):'<div class="v250PickEmpty">کالای تکمیل‌شدهٔ قابل انتخابی وجود ندارد.</div>';
  ov.innerHTML='<div class="v250PickSheet" role="dialog" aria-modal="true"><div class="v250PickHead"><b>انتخاب از خریدهای تکمیل‌شده</b><button type="button" class="v250PickClose" aria-label="بستن">×</button></div><div class="v250PickList">'+body+'</div></div>';
  document.body.appendChild(ov);document.body.style.overflow='hidden';
  const close=()=>{ov.remove();document.body.style.overflow=''};
  ov.querySelector('.v250PickClose').onclick=close;
  ov.addEventListener('click',e=>{
   if(e.target===ov){close();return}
   const b=e.target.closest('[data-v250-pick]');if(!b)return;
   if($('v249ReturnName'))$('v249ReturnName').value=b.getAttribute('data-name')||'';
   if($('v249ReturnQty'))$('v249ReturnQty').value=b.getAttribute('data-qty')||'';
   if($('v249ReturnPack'))$('v249ReturnPack').value=b.getAttribute('data-pack')||'';
   const u=b.getAttribute('data-unit');if(u&&$('v249ReturnUnit'))$('v249ReturnUnit').value=u;
   close();
  });
 }

 /* ---------- سیم‌کشی ---------- */
 $('warehouseList')?.addEventListener('click',e=>{
  const b=e.target.closest('.v250ReturnReqBtn');if(!b)return;
  v249RequestReturnToProc(b.getAttribute('data-v250-return-rid'));
 });
 $('procReturnedList')?.addEventListener('click',e=>{
  const b=e.target.closest('[data-v250-resolve]');if(!b)return;
  v250ResolveRequestReturn(b.getAttribute('data-v250-resolve'));
 });
 document.querySelectorAll('[data-proc-tab]').forEach(b=>b.addEventListener('click',()=>{try{v249RenderProcReturns()}catch(_){}}));
 $('v249ReturnPickBtn')?.addEventListener('click',()=>{try{v250OpenReturnPick()}catch(_){}});
 $('withdrawSource')?.addEventListener('change',()=>{try{v250SyncWithdrawPool()}catch(_){}});
 if($('saveCashboxDraft'))$('saveCashboxDraft').onclick=v250SaveCashboxHandler;
 try{v250SyncWithdrawPool()}catch(_){}
 try{v249UpdatePoolStrip()}catch(_){}
 try{renderCashboxDraft()}catch(_){}
})();

/* ================= v253: اصلاح محاسبهٔ سبد تخفیفات در خرید و تعهد روزهای بعد ================= */
let v253EditPoolUsed=0;
/* مبلغ سبد تخفیفات فعال برای فرم خرید (در ویرایش، همان مبلغ مصرف‌شدهٔ قبلی) */
function v253ActivePurchasePoolAmount(){
 if(v253EditPoolUsed>0)return Math.max(0,Math.round(v253EditPoolUsed));
 if(mode!=='purchase')return 0;
 const t=$('purchasePoolToggle');if(!t||!t.checked)return 0;
 return Math.max(0,Math.round(toRial($('purchasePoolAmount')?.value||'')||0));
}
/* ترمیم یک‌بارهٔ خریدهایی که سبد تخفیفاتشان مصرف شده ولی از تعهد/تنخواه کسر نشده بود */
function v253HealPoolBaskets(){
 if(!Array.isArray(txs))return false;
 let changed=false;
 txs.forEach(x=>{try{
  if(!x)return;
  const pu=Math.max(0,Math.round(Number(x.poolUsed)||0));
  if(pu<=0)return;
  if(x.v253PoolApplied)return;
  const isDep=!!x.deposit&&!Number(x.withdraw);
  const isWd=isWithdrawTx(x);
  if(!isDep&&!isWd){
   let left=pu;
   if(x.purchaseBasket&&Number(x.purchaseBasket.amount)>0){
    const amt=Math.max(0,Number(x.purchaseBasket.amount)||0);
    const rem=Math.max(0,Number(x.purchaseBasket.remaining)||0);
    const settled=Math.max(0,amt-rem);
    const applied=Math.min(amt,left);
    const newAmt=amt-applied;
    x.purchaseBasket.amount=newAmt;
    x.purchaseBasket.remaining=Math.max(0,newAmt-settled);
    left-=applied;
   }
   if(left>0)x.purchaseCash=Math.max(0,(Number(x.purchaseCash)||0)-left);
  }
  x.v253PoolApplied=true;
  changed=true;
 }catch(_){}});
 if(changed){try{save(TXK,txs)}catch(_){}}
 return changed;
}
const _v253OrigReloadFromLocal=reloadFromLocal;
reloadFromLocal=function(){const r=_v253OrigReloadFromLocal.apply(this,arguments);try{v253HealPoolBaskets()}catch(_){}return r};
const _v253OrigResetForm=resetForm;
resetForm=function(){v253EditPoolUsed=0;try{const t=$('purchasePoolToggle');if(t)t.disabled=false;const a=$('purchasePoolAmount');if(a)a.disabled=false;}catch(_){}return _v253OrigResetForm.apply(this,arguments)};
const _v253OrigResetPoolInputs=v249ResetPoolInputs;
v249ResetPoolInputs=function(which){if(which==='purchase'||which===undefined){v253EditPoolUsed=0;try{const t=$('purchasePoolToggle');if(t)t.disabled=false;const a=$('purchasePoolAmount');if(a)a.disabled=false;}catch(_){}}return _v253OrigResetPoolInputs.apply(this,arguments)};
const _v253OrigEditTx=editTx;
editTx=function(id){v253EditPoolUsed=0;const r=_v253OrigEditTx.apply(this,arguments);try{const x=(Array.isArray(txs)?txs:[]).find(t=>String(t.id)===String(id));if(x&&!x.deposit&&!isWithdrawTx(x)){const pu=Math.max(0,Number(x.poolUsed)||0);if(pu>0){v253EditPoolUsed=pu;const t=$('purchasePoolToggle');if(t){t.checked=true;t.disabled=true;}const a=$('purchasePoolAmount');if(a){a.value=fa(moneyInputValue(pu));a.disabled=true;}const rw=$('purchasePoolRow');if(rw)rw.classList.remove('hidden');const mx=$('purchasePoolMax');if(mx)mx.textContent='موجودی: '+money(v249PoolAvailable())+' '+currencyUnit();}}}catch(_){}return r};
/* وقتی مبلغ/تیک سبد تخفیفات عوض شود، پیش‌نمایش تعهد فوراً به‌روز شود */
['purchasePoolToggle','purchasePoolAmount'].forEach(id=>{const el=$(id);if(!el)return;const h=()=>{try{updatePurchaseBasketPreview(selectedPurchaseFundUses().reduce((a,x)=>a+x.amount,0))}catch(_){}};el.addEventListener('input',h);el.addEventListener('change',h);});

/* ================= v255: صفحهٔ اشخاص (اشخاص / تأمین‌کننده / مشتری) ================= */
(function(){
 'use strict';
 var PATTERNS={
  rings:{pat:'radial-gradient(circle at 88% -12%,transparent 92px,rgba(255,255,255,.16) 93px,transparent 95px),radial-gradient(circle at 88% -12%,transparent 150px,rgba(255,255,255,.09) 151px,transparent 153px)',size:'auto'},
  glow:{pat:'radial-gradient(130% 95% at 100% 0%,rgba(255,255,255,.22),transparent 58%),radial-gradient(95% 75% at 0% 100%,rgba(255,255,255,.08),transparent 60%)',size:'auto'},
  hairline:{pat:'repeating-linear-gradient(115deg,rgba(255,255,255,.07) 0 1px,transparent 1px 24px)',size:'auto'},
  arc:{pat:'radial-gradient(circle at 8% 122%,transparent 120px,rgba(255,255,255,.16) 121px,transparent 123px),radial-gradient(circle at 8% 122%,transparent 168px,rgba(255,255,255,.08) 169px,transparent 171px)',size:'auto'},
  dots:{pat:'radial-gradient(rgba(255,255,255,.15) 1px,transparent 1.3px)',size:'18px 18px'}
 };
 var PAT_ORDER=['rings','glow','hairline','arc','dots'];
 var PAT_LABEL={rings:'حلقه‌ای',glow:'درخشش',hairline:'خط مویی',arc:'کمان',dots:'نقطه‌ای'};
 var TYPE_PALETTE=[['#2f6f9e','#5e9bc6'],['#35795f','#63ab8e'],['#5b4880','#9280bb'],['#9a5a6b','#cb8a9b'],['#556b82','#8aa1b9'],['#8a7050','#c0a479']];
 var ROW_LABEL={purchase:'خرید',deposit:'واریزی',withdraw:'برداشت',return:'مرجوعی',debtOffset:'تسویه بدهی',adjust:'ماندهٔ اولیه'};
 var DEFAULT_TYPES=['تأمین‌کننده','مشتری','همکار','سایر'];

 var pplFilter={}, pplSort='debt', pplSearchText='', pplOpenPop='';
 var pplCurrentId=null, pplReturnPersonId='', pplDepDest='cashbox', pplDir='debt';

 function $(id){return document.getElementById(id)}
 function pplTypeIdx(t){var i=personTypes.indexOf(t);return i<0?0:i}
 function pplPalette(t){return TYPE_PALETTE[pplTypeIdx(t)%TYPE_PALETTE.length]}
 function pplPattern(){return PATTERNS[peoplePattern]||PATTERNS.rings}
 function pplApplyPat(el){var p=pplPattern();try{el.style.setProperty('--pat',p.pat);el.style.setProperty('--patSize',p.size)}catch(_){}}
 function pplApplyColor(el,t){var c=pplPalette(t);try{el.style.setProperty('--c1',c[0]);el.style.setProperty('--c2',c[1])}catch(_){}}
 function pplById(id){return persons.find(function(p){return String(p.id)===String(id)})}
 function pplArr(){return Array.isArray(persons)?persons:[]}
 function pplSavePersons(){try{save(PEOPLE_K,persons)}catch(_){}}
 function pplSaveTypes(){try{save(PTYPE_K,personTypes)}catch(_){}}
 function pplCanSee(){try{if(isAdmin&&isAdmin())return true;var r=current?((getRole(current)||{}).permissions||{}):{};return r.peopleView!==false}catch(_){return true}}
 function pplPerm(key){try{if(isAdmin&&isAdmin())return true;var r=current?((getRole(current)||{}).permissions||{}):{};return r[key]===true}catch(_){return false}}
 function pplCanCreate(){return pplPerm('peopleCreate')}
 function pplCanEdit(){return pplPerm('peopleEdit')}
 function pplCanExport(){return pplPerm('peopleExport')}

 function pplSettlements(x){return (x&&x.purchaseBasket&&Array.isArray(x.purchaseBasket.settlements))?x.purchaseBasket.settlements:[]}
 /* ---------- موتور حساب شخص (برگرفته از نمونهٔ تأییدشده) ----------
    قرارداد علامت: مثبت = ما به شخص بدهکاریم (او بستانکار است) · منفی = شخص به ما بدهکار است (طلب ما) · صفر = تسویه */
 function pplKind(x){
  if(!x)return 'purchase';
   if(x.__debtOffset)return 'debtOffset';
  if(x.isReturn)return 'return';
  if(isWithdrawTx(x))return 'withdraw';
  if(Number(x.deposit)>0)return 'deposit';
  return 'purchase';
 }
 function pplTxAmount(x){
  if(!x)return 0;
  if(x.isReturn)return Math.abs(Number(x.returnAmount)||Number(x.deposit)||0);
  if(isWithdrawTx(x))return Math.max(0,Number(x.withdraw)||0);
  if(Number(x.deposit)>0)return Math.max(0,Number(x.deposit)||0);
  return 0;
 }
 function pplPurchaseParts(x){
  var gross=Math.max(0,Number(x.purchase)||0);
  var disc=Math.max(0,Number(x.poolUsed)||0);
  var d=Math.max(0,gross-disc);
  var cash=Math.max(0,Number(x.purchaseCash)||0);
  var driver=Math.max(0,Number(x.purchaseDriver)||0);
  var paid=Math.min(d,cash+driver+txDebtTotal(x));
  if(x.officialInvoice)paid=d;
  return {gross:gross,discount:disc,d:d,paid:paid};
 }
 function pplCompute(p,overrideTxs){
  var _src=(overrideTxs||txs);
   var all=_src.filter(function(x){return String((x&&x.personId)||'')===String(p.id)});
   var _offs=[];_src.forEach(function(x){if(!x)return;var _oa=Array.isArray(x.debtOffsets)?x.debtOffsets:[];_oa.forEach(function(o,i){if(!o||String(o.personId||'')!==String(p.id))return;var _am=Math.max(0,Number(o.amount)||0);if(_am<=0.000001)return;_offs.push({__debtOffset:true,id:'dO'+String(x.id)+'_'+i,date:String(x.date||''),desc:'تسویه بدهی از طریق خرید: '+String(x.desc||''),sourceTxId:x.id,amount:_am})})});
   all=all.concat(_offs);
  all.sort(function(a,b){var da=String(a.date||''),db=String(b.date||'');if(da!==db)return da<db?-1:1;return (Number(a.id)||0)-(Number(b.id)||0)});
  var opening=Number(p.opening)||0;
  var credits=opening<0?-opening:0;
  var obligations=[];
  if(opening>0)obligations.push({kind:'opening',refId:null,amount:opening,remaining:opening,date:''});
  var rows=[],running=opening,purchaseState={};
  var totals={purchase:0,withdraw:0,deposit:0,return:0,debtOffset:0};
  all.forEach(function(x){
   var kind=pplKind(x);
   var row={t:kind,date:x.date||'',desc:x.desc||ROW_LABEL[kind]||'',delta:0,run:running,row:x,ps:null,allocations:[],over:0,offset:0};
   if(kind==='purchase'){
    var pp=pplPurchaseParts(x);
    var remain=pp.d-pp.paid,offset=0;
    if(remain>0.000001&&credits>0.000001){offset=Math.min(credits,remain);credits-=offset;remain-=offset}
    totals.purchase+=pp.d;
    row.delta=pp.d-pp.paid;row.offset=offset;
    if(remain>0.000001)obligations.push({kind:'purchase',refId:x.id,amount:remain,remaining:remain,date:x.date||''});
    running+=pp.d-pp.paid;
    purchaseState[x.id]={gross:pp.gross,discount:pp.discount,d:pp.d,paid:pp.paid,offset:offset,remaining:remain,settled:pp.paid+offset};
    row.ps=purchaseState[x.id];
   }else if(kind==='withdraw'||kind==='return'){
    var a=pplTxAmount(x);
    if(kind==='withdraw')totals.withdraw+=a;else totals.return+=a;
    row.amount=a;row.delta=-a;running-=a;
    var left=a,allocs=[];
    for(var i=0;i<obligations.length&&left>0.000001;i++){
     var ob=obligations[i];
     if(ob.remaining<=0.000001)continue;
     var take=Math.min(ob.remaining,left);
     ob.remaining-=take;left-=take;
     allocs.push({kind:ob.kind,refId:ob.refId,amount:take});
     if(ob.kind==='purchase'&&purchaseState[ob.refId]){purchaseState[ob.refId].settled+=take;purchaseState[ob.refId].remaining=ob.remaining}
    }
    row.allocations=allocs;
    if(left>0.000001){credits+=left;row.over=left}
   }else if(kind==='debtOffset'){
    var a3=Math.max(0,Number(x.amount)||0);
    totals.debtOffset+=a3;
    row.amount=a3;row.delta=a3;running+=a3;
    var left3=a3;
    if(credits>0.000001){var take3=Math.min(credits,left3);credits-=take3;left3-=take3;row.offset=take3}
    if(left3>0.000001)obligations.push({kind:'debtOffset',refId:x.sourceTxId||x.id,amount:left3,remaining:left3,date:x.date||''});
   }else if(kind==='deposit'){
    var a2=pplTxAmount(x);
    totals.deposit+=a2;
    row.amount=a2;row.delta=a2;running+=a2;
    var off=0;
    if(credits>0.000001){off=Math.min(credits,a2);credits-=off}
    var rest=a2-off;
    if(rest>0.000001)obligations.push({kind:'deposit',refId:x.id,amount:rest,remaining:rest,date:x.date||''});
    row.offset=off;
   }
   row.run=running;
   rows.push(row);
  });
  var totalObligations=obligations.reduce(function(a,o){return a+Math.max(0,o.remaining)},0);
  return {person:p,rows:rows,balance:running,credits:credits,obligations:obligations,totalObligations:totalObligations,purchaseState:purchaseState,totals:totals};
 }
 function pplBalance(p){return pplCompute(p).balance}
 function pplRows(p){
  var c=pplCompute(p),opening=Number(p.opening)||0,out=[];
  if(Math.abs(opening)>0.000001)out.push({t:'adjust',date:'',desc:'ماندهٔ اولیه',delta:opening,run:opening,row:null,ps:null,allocations:[],over:0,offset:0});
  c.rows.forEach(function(r){out.push(r)});
  return out;
 }

 function pplCardHTML(p){
  var bal=pplBalance(p);
  var tag=bal>0.000001?'<span class="balTag credit">بستانکار</span>':(bal<-0.000001?'<span class="balTag debt">بدهکار</span>':'<span class="balTag zero">تسویه</span>');
  return '<div class="pcard" data-ppl-card="'+esc(String(p.id))+'">'
   +'<span class="sheen"></span>'
   +'<div class="pcardTop"><span class="ptype">'+esc(p.type||'—')+'</span></div>'
   +'<div class="pcardName">'+esc(p.name||'بدون نام')+'</div>'
   +'<div class="pcardBottom"><div class="pbal"><small>مانده</small><div class="pbalRow"><b>'+money(Math.abs(bal))+'</b><span class="unit">'+esc(currencyUnit())+'</span>'+tag+'</div></div></div>'
   +'<button type="button" class="chipBtn" title="گردش حساب" aria-label="گردش حساب"><span class="chipShape"></span><svg class="waves" viewBox="0 0 24 24"><path d="M6 9a7 7 0 0 0 0 6"/><path d="M9.5 6.2a11 11 0 0 0 0 11.6"/><path d="M13 3.6a15 15 0 0 0 0 16.8"/></svg></button>'
   +'</div>';
 }
 function pplRenderSummary(){
  var arr=pplArr(),debt=0,credit=0;
  arr.forEach(function(p){var b=pplBalance(p);if(b>0.000001)debt+=b;else if(b<-0.000001)credit+=-b});
  var box=$('pplSumGrid');if(!box)return;
  box.innerHTML=''
   +'<div class="sumCard"><small>تعداد اشخاص</small><b>'+fa(arr.length)+' نفر</b></div>'
   +'<div class="sumCard debt"><small>جمع بدهی ما (بستانکاران)</small><b>'+money(debt)+' ریال</b></div>'
   +'<div class="sumCard credit"><small>جمع طلب ما (بدهکاران)</small><b>'+money(credit)+' ریال</b></div>';
 }
 function pplRenderGrid(){
  var grid=$('pplGrid');if(!grid)return;
  var q=pplSearchText.trim().toLowerCase();
  var list=pplArr().filter(function(p){
   if(Object.keys(pplFilter).length&&!pplFilter[p.type||''])return false;
   if(q){var hay=((p.name||'')+' '+(p.type||'')+' '+(p.phone||'')).toLowerCase();if(hay.indexOf(q)<0)return false}
   return true;
  });
  if(pplSort==='newest'){list.reverse()}
  else list.sort(function(a,b){
   if(pplSort==='name')return String(a.name||'').localeCompare(String(b.name||''),'fa');
   if(pplSort==='debt')return pplBalance(b)-pplBalance(a);
   if(pplSort==='credit')return pplBalance(a)-pplBalance(b);
   var ta=pplTypeIdx(a.type),tb=pplTypeIdx(b.type);if(ta!==tb)return ta-tb;return String(a.name||'').localeCompare(String(b.name||''),'fa');
  });
  if(!list.length){grid.innerHTML='<div class="empty"><svg viewBox="0 0 24 24"><circle cx="9" cy="8" r="3.4"/><path d="M3 20a6 6 0 0 1 12 0"/><path d="M16 5.5a3.4 3.4 0 0 1 0 6.6"/></svg>شخصی با این مشخصات پیدا نشد.</div>';return}
  grid.innerHTML=list.map(pplCardHTML).join('');
  Array.prototype.forEach.call(grid.querySelectorAll('[data-ppl-card]'),function(el){
   var p=pplById(el.getAttribute('data-ppl-card'));if(!p)return;
   pplApplyPat(el);pplApplyColor(el,p.type);
  });
 }
 function pplRenderPops(){
  var sortPop=$('pplSortPop'),filterPop=$('pplFilterPop'),themePop=$('pplThemePop');
  if(!sortPop||!filterPop||!themePop)return;
  sortPop.innerHTML='<div class="popTitle">مرتب‌سازی</div>'+[['debt','بیشترین بدهی ما'],['credit','بیشترین طلب ما'],['name','نام (الفبا)'],['newest','جدیدترین']].map(function(o){return '<button type="button" class="popItem'+(pplSort===o[0]?' sel':'')+'" data-ppl-sort="'+o[0]+'">'+o[1]+'<span class="tick"><svg viewBox="0 0 24 24"><path d="m5 12.5 4.2 4.2L19 7"/></svg></span></button>'}).join('');
  filterPop.innerHTML='<div class="popTitle">فیلتر بر اساس نوع</div>'+personTypes.map(function(t){return '<label class="chk"><input type="checkbox" data-ppl-filter="'+esc(t)+'"'+(pplFilter[t]?' checked':'')+'>'+esc(t)+'</label>'}).join('');
  themePop.innerHTML='<div class="popTitle">طرح پس‌زمینهٔ کارت‌ها</div><div class="themeRow">'+PAT_ORDER.map(function(k){var p=PATTERNS[k];return '<button type="button" class="themeDot'+(peoplePattern===k?' sel':'')+'" data-ppl-pat="'+k+'" title="'+PAT_LABEL[k]+'" aria-label="'+PAT_LABEL[k]+'" style="--pat:'+p.pat+';--patSize:'+p.size+'"><svg class="tick2" viewBox="0 0 24 24"><path d="m5 12.5 4.2 4.2L19 7"/></svg></button>'}).join('')+'</div>';
  sortPop.classList.toggle('hidden',pplOpenPop!=='sort');
  filterPop.classList.toggle('hidden',pplOpenPop!=='filter');
  themePop.classList.toggle('hidden',pplOpenPop!=='theme');
  if($('pplSortBtn'))$('pplSortBtn').classList.toggle('active',pplOpenPop==='sort');
  if($('pplFilterBtn'))$('pplFilterBtn').classList.toggle('active',pplOpenPop==='filter');
  if($('pplThemeBtn'))$('pplThemeBtn').classList.toggle('active',pplOpenPop==='theme');
 }
 function pplRenderAll(){pplRenderSummary();pplRenderGrid();pplRenderPops()}

 function pplIcon(t){
  var s={
   purchase:'<svg viewBox="0 0 24 24"><path d="M6 7h12l-1.2 12H7.2z"/><path d="M9 7a3 3 0 0 1 6 0"/></svg>',
   deposit:'<svg viewBox="0 0 24 24"><path d="M12 5v14"/><path d="m6 13 6 6 6-6"/></svg>',
   withdraw:'<svg viewBox="0 0 24 24"><path d="M12 19V5"/><path d="m6 11 6-6 6 6"/></svg>',
   return:'<svg viewBox="0 0 24 24"><path d="M9 14 4 9l5-5"/><path d="M4 9h11a5 5 0 0 1 0 10h-3"/></svg>',
   adjust:'<svg viewBox="0 0 24 24"><path d="M4 12h16"/><path d="M12 4v16"/></svg>',
   debtOffset:'<svg viewBox="0 0 24 24"><path d="M4 12h13"/><path d="m13 6 6 6-6 6"/></svg>'
  };
  return s[t]||s.purchase;
 }
 function pplRowHTML(r){
  var pos=r.delta>0.000001,neg=r.delta<-0.000001;
  var tag=pos?'pos':(neg?'neg':'');
  var arrow=pos?'+':(neg?'−':'');
  var isBuy=(r.t==='purchase'&&r.row);
  var sub='';
  if(!r.row){sub='ماندهٔ اولیه';}
  else{
   sub=esc(r.date||'—')+' · '+esc(ROW_LABEL[r.t]||'');
   if(r.t==='purchase'){
    var ps0=r.ps||{};
    if((ps0.discount||0)>0.000001)sub+=' · تخفیف '+money(ps0.discount);
    if((ps0.paid||0)>0.000001)sub+=' · پرداخت '+money(ps0.paid);
    if((ps0.offset||0)>0.000001)sub+=' · تهاتر از طلب قبلی '+money(ps0.offset);
    if(r.row.officialInvoice)sub+=' · پرداخت از حساب شرکت';
   }else if(r.t==='return'){
    sub+=' · '+(r.row.returnDestination==='credit'?'قابل استفاده در خرید دیگر':'بازگشت به تنخواه');
   }else if(r.t==='withdraw'){
    sub+=' · منبع: '+esc(sourceText(r.row.withdrawSource||'cashbox'));
   }else if(r.t==='deposit'){
    sub+=' · '+esc(sourceText(r.row.depositType||'cashbox'));
   }
   if(r.t==='withdraw'||r.t==='return'||r.t==='debtOffset'){
    if(r.allocations&&r.allocations.length)sub+=' · تسویه از: '+r.allocations.map(function(a){return (a.kind==='purchase'?'خرید':(a.kind==='opening'?'ماندهٔ اولیه':'واریزی'))+' '+money(a.amount)}).join(' · ');
    if(r.over>0.000001)sub+=' · مازاد (طلب ما): '+money(r.over);
   }else if(r.t==='deposit'){
    if(r.offset>0.000001)sub+=' · تهاتر با طلب قبلی '+money(r.offset);
   }
  }
  var ps=isBuy?r.ps:null;
  var gross=ps?ps.d:0;
  var remain=ps?Math.max(0,ps.remaining):0;
  var settled=ps?Math.max(0,ps.settled):0;
  var h='<div class="lrow '+esc(r.t)+'">'
   +'<span class="lIco">'+pplIcon(r.t)+'</span>'
   +'<div class="lMain"><b>'+esc(r.desc||ROW_LABEL[r.t]||'')+'</b><small>'+sub+'</small>';
  if(isBuy)h+='<button type="button" class="tapRow" data-ppl-expand="1">'+(remain>0.000001?('ماندهٔ این خرید: '+money(remain)+' '+esc(currencyUnit())):'تسویه‌شده')+' <span class="chev">▾</span></button>';
  h+='</div><div class="lAmt '+tag+'">'+arrow+money(Math.abs(r.delta))+'<small>مانده '+money(Math.abs(r.run))+'</small></div>';
  if(isBuy)h+='<div class="remainBox hidden"><div class="rbTop"><span>ماندهٔ تعهد این خرید</span><b>'+money(remain)+' از '+money(gross)+' '+esc(currencyUnit())+'</b></div><div class="bar"><i style="width:'+(gross?Math.round(settled/gross*100):100)+'%"></i></div><div class="rbMeta">'+(settled>0.000001?('تسویه‌شده: '+money(settled)+' '+esc(currencyUnit())):'هنوز تسویه‌ای ثبت نشده است.')+'</div>'+(remain>0.000001?'<div class="rbMeta" style="color:#b8802f">این خرید از پرداخت‌های بعدی همین شخص تسویه می‌شود.</div>':'<div class="rbMeta" style="color:#1d6b43;font-weight:700">✓ کاملاً تسویه شده است</div>')+'</div>';
  h+='</div>';
  return h;
 }
 function pplNormSearchTxt(s){return String(s==null?'':s).replace(/[۰-۹]/g,d=>String('۰۱۲۳۴۵۶۷۸۹'.indexOf(d))).replace(/[٠-٩]/g,d=>String('٠١٢٣٤٥٦٧٨٩'.indexOf(d))).replace(/[,\s\u066C\u060C\u00A0]/g,'').toLowerCase()}
 function pplRowHay(r){
  var parts=[String(r.desc||''),String(r.date||''),String(ROW_LABEL[r.t]||''),String(r.t||'')];
  var amt=Math.abs(Number(r.delta)||0),run=Math.abs(Number(r.run)||0);
  try{parts.push(String(money(amt)),String(fa(amt)),String(amt))}catch(_){parts.push(String(amt))}
  try{parts.push(String(money(run)),String(fa(run)),String(run))}catch(_){parts.push(String(run))}
  parts.push(r.delta>0.000001?'بستانکار':'',r.delta<-0.000001?'بدهکار':'',Math.abs(r.delta)<0.000001?'تسویه':'');
  var ps=r.ps;
  if(ps){
   parts.push('خرید',String(ps.d),String(ps.gross),String(ps.remaining),String(ps.settled));
   try{parts.push(String(money(ps.d)),String(money(ps.remaining)),String(money(ps.settled)),String(money(ps.discount)),String(money(ps.paid)))}catch(_){}
   parts.push(Math.max(0,Number(ps.remaining)||0)>0.000001?'مانده تسویه‌نشده':'تسویه‌شده');
  }
  if(r.t==='purchase')parts.push('خرید خریداری');
  else if(r.t==='deposit')parts.push('واریزی واریز');
  else if(r.t==='withdraw')parts.push('برداشت فروش');
  else if(r.t==='return')parts.push('مرجوعی برگشتی');
  else if(r.t==='adjust')parts.push('مانده اولیه');
  return pplNormSearchTxt(parts.join(' '));
 }
 function pplRenderLedgerRows(){
  var list=$('pplLedgerList');if(!list)return;
  var p=pplById(pplCurrentId);if(!p){list.innerHTML='';return}
  var q=pplNormSearchTxt($('pplLedgerSearchInput')?$('pplLedgerSearchInput').value:'');
  var rows=pplRows(p);
  if(q)rows=rows.filter(function(r){return pplRowHay(r).indexOf(q)>=0});
  if(!rows.length){list.innerHTML='<div class="empty" style="padding:26px">ردیفی ثبت نشده است.</div>';return}
  list.innerHTML=rows.map(pplRowHTML).join('');
 }
 function pplOpenLedger(id){
  var p=pplById(id);if(!p)return;
  pplCurrentId=id;
  var bal=pplBalance(p),credit=bal>0.000001,debt=bal<-0.000001;
  if($('pplBalName'))$('pplBalName').textContent=p.name||'بدون نام';
  if($('pplBalPhone'))$('pplBalPhone').textContent=(p.phone||'بدون شمارهٔ تماس')+' · '+(p.type||'');
  if($('pplBalAmt'))$('pplBalAmt').textContent=money(Math.abs(bal));
  if($('pplBalLbl')){$('pplBalLbl').textContent=credit?'بستانکار':(debt?'بدهکار':'تسویه');$('pplBalLbl').className='balTag '+(credit?'credit':(debt?'debt':'zero'))}
  var buy=0,pay=0;pplRows(p).forEach(function(r){if(r.t==='purchase'&&r.row)buy+=Number(r.row.purchase)||0;else pay+=Math.abs(Number(r.delta)||0)});
  if($('pplBalBuy'))$('pplBalBuy').textContent=money(buy);
  if($('pplBalPay'))$('pplBalPay').textContent=money(pay);
  var box=$('pplBalBox');if(box){pplApplyPat(box);pplApplyColor(box,p.type)}
  var av=$('pplBalAv');if(av)pplApplyColor(av,p.type);
  if($('pplLedgerSearch'))$('pplLedgerSearch').classList.remove('open');
  if($('pplLedgerSearchInput'))$('pplLedgerSearchInput').value='';
  pplRenderLedgerRows();
  if($('pplLedgerSheet'))$('pplLedgerSheet').classList.remove('hidden');
  document.body.style.overflow='hidden';
 }
 function pplCloseSheets(){
  ['pplLedgerSheet','pplPersonSheet'].forEach(function(id){var el=$(id);if(el)el.classList.add('hidden')});
  document.body.style.overflow='';
 }

 function pplTypeOptions(sel){
  return personTypes.map(function(t){return '<option value="'+esc(t)+'"'+(t===sel?' selected':'')+'>'+esc(t)+'</option>'}).join('');
 }
 function pplFillTypeSelect(sel){var t=$('pplType');if(t)t.innerHTML=pplTypeOptions(sel||t.value||personTypes[0]||'')}
 function pplPersonOptions(){
  var arr=pplArr().slice().sort(function(a,b){return String(a.name||'').localeCompare(String(b.name||''),'fa')});
  return '<option value="">— بدون شخص —</option>'+arr.map(function(p){return '<option value="'+esc(String(p.id))+'">'+esc(p.name||'')+(p.type?' ('+esc(p.type)+')':'')+'</option>'}).join('');
 }
 function pplRefreshPersonSelects(){
  var s=$('pplTxPerson');if(s){var cur=s.value;s.innerHTML=pplPersonOptions();s.value=cur}
  var d=$('pplDepPerson');if(d){var cur2=d.value;d.innerHTML=pplPersonOptions();d.value=cur2}
 }
 function pplOpenPersonSheet(id){
  var p=id?pplById(id):null;
  if($('pplFormTitle'))$('pplFormTitle').textContent=p?('ویرایش '+(p.name||'شخص')):'تعریف شخص جدید';
  if($('pplName'))$('pplName').value=p?(p.name||''):'';
  if($('pplPhone'))$('pplPhone').value=p?(p.phone||''):'';
  if($('pplNote'))$('pplNote').value=p?(p.note||''):'';
  if($('pplOpening'))$('pplOpening').value=(p&&p.opening)?money(Math.abs(Number(p.opening)||0)):'';
  pplDir=(p&&Number(p.opening)<0)?'debt':'credit';
  if($('pplDir'))Array.prototype.forEach.call($('pplDir').querySelectorAll('[data-ppl-dir]'),function(b){b.classList.toggle('active',b.getAttribute('data-ppl-dir')===pplDir)});
  if($('pplNewTypeWrap'))$('pplNewTypeWrap').classList.add('hidden');
  if($('pplNewTypeInput'))$('pplNewTypeInput').value='';
  pplFillTypeSelect(p?(p.type||''):(personTypes[0]||''));
  if($('pplPersonSheet'))$('pplPersonSheet').setAttribute('data-edit-id',p?String(p.id):'');
  if($('pplPersonSheet'))$('pplPersonSheet').classList.remove('hidden');
  document.body.style.overflow='hidden';
  setTimeout(function(){if($('pplName'))try{$('pplName').focus()}catch(_){}},60);
 }
 function pplSubmitPerson(){
  var __eid=$('pplPersonSheet')?$('pplPersonSheet').getAttribute('data-edit-id'):'';
  if(__eid){if(!pplCanEdit()){alert('دسترسی ویرایش شخص برای این سمت فعال نیست.');return}}else if(!pplCanCreate()){alert('دسترسی افزودن شخص برای این سمت فعال نیست.');return}
  var name=String($('pplName')?$('pplName').value:'').trim();
  if(!name){alert('نام شخص را وارد کن.');return}
  var type=String($('pplType')?$('pplType').value:(personTypes[0]||'سایر'));
  var nt=String($('pplNewTypeInput')?$('pplNewTypeInput').value:'').trim();
  if(nt&&$('pplNewTypeWrap')&&!$('pplNewTypeWrap').classList.contains('hidden')){if(personTypes.indexOf(nt)<0){personTypes=personTypes.concat([nt]);pplSaveTypes()}type=nt}
  var phone=String($('pplPhone')?$('pplPhone').value:'').trim();
  var note=String($('pplNote')?$('pplNote').value:'').trim();
  var opening=Math.round((Number(String($('pplOpening')?$('pplOpening').value:'').replace(/[^\d]/g,''))||0)*(pplDir==='debt'?-1:1));
  var editId=$('pplPersonSheet')?$('pplPersonSheet').getAttribute('data-edit-id'):'';
  if(editId){
   var p=pplById(editId);
   if(p){p.name=name;p.type=type;p.phone=phone;p.note=note;p.opening=opening;pplSavePersons()}
  }else{
   persons=pplArr().concat([{id:String(Date.now())+String(Math.floor(Math.random()*9999)),name:name,type:type,phone:phone,note:note,opening:opening,createdDate:today(),by:(current&&current.name)||''}]);
   pplSavePersons();
  }
  pplCloseSheets();
  pplRenderAll();
  pplRefreshPersonSelects();
 }
 function pplExportLedger(){
  if(!pplCanExport()){alert('دسترسی خروجی اکسل گردش شخص برای این سمت فعال نیست.');return}
  var p=pplById(pplCurrentId);if(!p)return;
  var rows=[['تاریخ','شرح','نوع','مبلغ ('+currencyUnit()+')','جهت','مانده ('+currencyUnit()+')']];
  pplRows(p).forEach(function(r){rows.push([r.date||'',r.desc||ROW_LABEL[r.t]||'',ROW_LABEL[r.t]||'',money(Math.abs(r.delta)),r.delta>0?'بستانکار':(r.delta<0?'بدهکار':'—'),money(Math.abs(r.run))])});
  var csv='\uFEFF'+rows.map(function(r){return r.map(function(v){return '"'+String(v).replace(/"/g,'""')+'"'}).join(',')}).join('\n');
  var a=document.createElement('a');a.href=URL.createObjectURL(new Blob([csv],{type:'text/csv;charset=utf-8'}));a.download='ledger-'+String(p.name||'person').replace(/\s+/g,'-')+'.csv';document.body.appendChild(a);a.click();a.remove();
 }

 /* ---------- هم‌سیم‌کشی با اپ ---------- */
 var _pplOrigGo=go;
 go=function(page){
  if(page==='people'&&!pplCanSee())page='home';
  var pp=$('pagePeople');
  if(page!=='people'&&pp)pp.classList.remove('active');
  if(page==='people'){
   ['home','add','ledger','pricing','procurement','warehouse','manage'].forEach(function(pg){var el=$('page'+pg.charAt(0).toUpperCase()+pg.slice(1));if(el)el.classList.remove('active')});
   if(pp)pp.classList.add('active');
   Array.prototype.forEach.call(document.querySelectorAll('.nav button'),function(b){b.classList.toggle('active',b.dataset.go==='people')});
   pplRenderAll();
   try{window.scrollTo(0,0)}catch(_){}
   return;
  }
  return _pplOrigGo.call(this,page);
 };
 var _pplOrigApply=applyPermissions;
 applyPermissions=function(){var r=_pplOrigApply.apply(this,arguments);try{var b=document.querySelector('.nav button[data-go="people"]');if(b)b.classList.toggle('hidden',!pplCanSee());var ab=$('pplAddBtn');if(ab)ab.style.display=pplCanCreate()?'':'none';var eb=$('pplLedgerEditBtn');if(eb)eb.style.display=pplCanEdit()?'':'none';var xb=$('pplLedgerExcelBtn');if(xb)xb.style.display=pplCanExport()?'':'none'}catch(_){}return r};
 var _pplOrigRenderAll=renderAll;
 renderAll=function(){var r=_pplOrigRenderAll.apply(this,arguments);try{if($('pagePeople')&&$('pagePeople').classList.contains('active'))pplRenderAll()}catch(_){}return r};
 /* مانده فقط با بخش تنخواه تغییر می‌کند: واریزی به حساب شخص و برداشت‌های غیرتنخواهی روی مانده اثر ندارند. */
 var _pplOrigBalanceDelta=balanceDeltaOf;
 balanceDeltaOf=function(x){
  try{
   if(x&&x.depositType==='person')return 0;
   if(x&&isWithdrawTx(x))return -withdrawPartsOf(x).cashbox;
  }catch(_){}
  return _pplOrigBalanceDelta.apply(this,arguments);
 };
 var _pplOrigDashStats=renderDashboardStats;
 renderDashboardStats=function(){
  try{
   /* v260: جمع‌ها بر اساس تاریخ ثبتِ عمل در اپ محاسبه می‌شوند (computeDashSums). */
   var s=computeDashSums();
   if($('sumDeposit'))$('sumDeposit').textContent=money(s.d);
   if($('sumPurchase'))$('sumPurchase').textContent=money(s.p);
   if($('sumFreight'))$('sumFreight').textContent=money(s.f);
   return;
  }catch(_){}
  return _pplOrigDashStats.apply(this,arguments);
 };
 var _pplOrigEditTx=editTx;
 editTx=function(id){
  var r=_pplOrigEditTx.apply(this,arguments);
  try{
   var x=txs.find(function(t){return String(t.id)===String(id)});
   var isDep=!!(x&&Number(x.deposit)>0);
   if(isDep){
    pplDepDest=x.personId?'person':'cashbox';
    var dp=$('pplDepPerson');if(dp)dp.value=x.personId?String(x.personId):'';
    pplSyncDepDest();
   }
   var s=$('pplTxPerson');
   if(s)s.value=(!isDep&&x&&x.personId)?String(x.personId):'';
   pplSyncBasketBypass();
   var _pc=$('pplPaidCash');if(_pc)_pc.value=(!isDep&&x&&Number(x.purchaseCash))?money(Number(x.purchaseCash)):'';
   pplUpdatePayHint();
  }catch(_){}
  return r;
 };
 var _pplOrigResetForm=resetForm;
 resetForm=function(){
  var r=_pplOrigResetForm.apply(this,arguments);
  try{var _pc=$('pplPaidCash');if(_pc)_pc.value='';pplSyncBasketBypass();pplUpdatePayHint()}catch(_){}
  return r;
 };

 /* ---------- انتخابگر شخص در فرم‌های خرید/برداشت/واریزی ---------- */
 (function(){
  var box=$('commonTxFields');if(!box||$('pplTxPerson'))return;
  var wrap=document.createElement('div');wrap.className='pplTxPersonWrap';
  wrap.innerHTML='<label class="flabel" for="pplTxPerson">شخص / تأمین‌کننده (اختیاری)</label><select id="pplTxPerson" class="pplTxPersonSel"></select>';
  box.appendChild(wrap);
  var sel=$('pplTxPerson');
  if(sel)sel.addEventListener('change',function(){pplSyncBasketBypass()});
 })();
 /* ---------- عبور خودکار ماندهٔ خرید از «تعهد روزهای بعد» وقتی شخص انتخاب شده ---------- */
 function pplBasketBypassActive(){
  try{
   if(typeof mode==='undefined'||mode!=='purchase')return false;
   if($('txOfficialInvoice')&&$('txOfficialInvoice').checked)return false;
   var sel=$('pplTxPerson');return !!(sel&&String(sel.value||''));
  }catch(_){return false}
 }
 function pplPersonPaidCash(){var el=$('pplPaidCash');return el?Math.max(0,toRial(el.value)||0):0}
 function pplUpdatePayHint(){
  try{
   var hint=$('pplPersonPayHint');if(!hint)return;
   if(!pplBasketBypassActive())return;
   var p=toRial($('txPurchase')?$('txPurchase').value:'')||0;
   var pool=(typeof v253ActivePurchasePoolAmount==='function')?v253ActivePurchasePoolAmount():0;
   var pT=Math.max(0,p-pool);
   var funds=0;try{funds=selectedPurchaseFundUses().reduce(function(a,x){return a+Math.max(0,Number(x.amount)||0)},0)}catch(_){}
   var paid=pplPersonPaidCash()+funds;
   var unpaid=Math.max(0,pT-paid);
   hint.innerHTML='<div>پرداختی هنگام خرید: '+money(Math.min(paid,pT))+' '+currencyUnit()+'</div>'
    +'<div>مانده به حساب شخص: '+money(unpaid)+' '+currencyUnit()+'</div>';
  }catch(_){}
 }
 function pplEnsurePayBlock(){
  if($('pplPersonPayBlock'))return;
  var fields=$('purchaseBasketFields');if(!fields)return;
  var blk=document.createElement('div');blk.id='pplPersonPayBlock';blk.className='pplPersonPayBlock hidden';
  blk.innerHTML='<label class="flabel" for="pplPaidCash">پرداختی هنگام ثبت خرید از تنخواه (ریال) — اختیاری</label>'
   +'<input class="finput moneyInput" id="pplPaidCash" inputmode="numeric" placeholder="۰" aria-label="پرداختی هنگام ثبت خرید از تنخواه">'
   +'<div class="fundMeta" id="pplPersonPayHint"></div>';
  fields.appendChild(blk);
  var inp=$('pplPaidCash');
  if(inp){inp.addEventListener('input',function(){try{formatMoneyInput(inp)}catch(_){}pplUpdatePayHint()});inp.addEventListener('change',pplUpdatePayHint)}
  var pb=$('purchaseBox');if(pb)pb.addEventListener('input',function(e){if(e.target&&e.target.id==='pplPaidCash')return;pplUpdatePayHint()});
 }
 function pplSyncBasketBypass(){
  try{
   pplEnsurePayBlock();
   var t=$('purchaseBasketToggle');
   var on=pplBasketBypassActive();
   var block=$('pplPersonPayBlock');if(block)block.classList.toggle('hidden',!on);
   var pb=$('purchaseBox');if(pb)pb.classList.toggle('pplPersonPurchase',on);
   if(!t)return;
   var hint=$('pplBasketBypassHint');
   if(on){
    t.checked=false;
    if(!t.disabled)t.dataset.pplBypassDisabled='1';
    t.disabled=true;
    var row=$('purchaseBasketAmountRow');if(row)row.classList.add('hidden');
    var amt=$('purchaseBasketAmount');if(amt){amt.value='';delete amt.dataset.userEdited}
    if(!hint){
     hint=document.createElement('div');hint.id='pplBasketBypassHint';hint.className='fundMeta';
     hint.style.cssText='color:#1d6b43;font-weight:600;font-size:10px;margin-top:4px;line-height:1.7';
     hint.textContent='چون شخص انتخاب شده، ماندهٔ خرید به‌صورت خودکار به حساب شخص می‌رود و نیازی به تیک «تعهد روزهای بعد» نیست.';
     var fields=$('purchaseBasketFields');if(fields)fields.appendChild(hint);
    }
    hint.classList.remove('hidden');
    pplUpdatePayHint();
   }else{
    if(t.dataset.pplBypassDisabled){t.disabled=false;delete t.dataset.pplBypassDisabled;}
    if(hint)hint.classList.add('hidden');
   }
  }catch(_){}
 }

 /* ---------- مقصد واریزی + پرداخت به شخص در تب واریزی ---------- */
 (function(){
  var box=$('depositBox');if(!box||$('pplDepDest'))return;
  var head=document.createElement('div');head.id='pplDepHead';
  head.innerHTML='<label class="flabel">مقصد واریزی</label>'
   +'<div class="pplDepDest" id="pplDepDest">'
   +'<button type="button" data-ppl-dest="cashbox" class="on">واریزی به تنخواه</button>'
   +'<button type="button" data-ppl-dest="person">واریزی به حساب شخص</button>'
   +'</div>'
   +'<div id="pplDepPersonWrap" class="hidden"><label class="flabel" for="pplDepPerson">شخص</label><select id="pplDepPerson" class="pplDepPersonSel"></select></div>';
  box.insertBefore(head,box.firstChild);
  var pay=document.createElement('button');pay.type='button';pay.id='pplDepPayBtn';pay.className='pplDepPayBtn';
  pay.textContent='پرداخت به شخص (مازاد)';box.appendChild(pay);
 })();
 function pplSyncDepDest(){
  var wrap=$('pplDepPersonWrap');if(wrap)wrap.classList.toggle('hidden',pplDepDest!=='person');
  var dt=$('depositType');var lbl=dt?dt.previousElementSibling:null;
  if(lbl&&lbl.classList&&lbl.classList.contains('flabel'))lbl.classList.toggle('hidden',pplDepDest==='person');
  if(dt)dt.classList.toggle('hidden',pplDepDest==='person');
  var d=$('pplDepDest');if(d)Array.prototype.forEach.call(d.querySelectorAll('[data-ppl-dest]'),function(b){b.classList.toggle('on',b.getAttribute('data-ppl-dest')===pplDepDest)});
 }
 function pplStartPersonPayment(){
  if(typeof canWithdraw==='function'&&!canWithdraw()){alert('دسترسی ثبت برداشت برای این سمت فعال نیست.');return}
  setMode('withdraw');
  var dt=$('depositTab'),wt=$('withdrawTab');
  if(dt)dt.classList.add('active');if(wt)wt.classList.remove('active');
  var sb=$('saveBtn');if(sb)sb.textContent=editingId?'حفظ تغییرات':'ثبت پرداخت به شخص';
  var ps=$('pplTxPerson');if(ps)try{ps.focus()}catch(_){}
  try{window.scrollTo(0,0)}catch(_){}
 }
 var _pplOrigSetMode=setMode;
 setMode=function(m){
  var r=_pplOrigSetMode.apply(this,arguments);
  try{
   if(mode==='deposit'){
    var f=$('txEntryForm');if(f)f.classList.remove('hidden');
    var db=$('depositBox');if(db)db.classList.remove('hidden');
    var sb=$('saveBtn');if(sb)sb.classList.remove('hidden');
    var tw=document.querySelector('.pplTxPersonWrap');if(tw)tw.classList.add('hidden');
    pplSyncDepDest();
   }else{
    var tw2=document.querySelector('.pplTxPersonWrap');if(tw2)tw2.classList.remove('hidden');
    pplSyncBasketBypass();
   }
  }catch(_){}
  return r;
 };
 if($('pplDepDest'))$('pplDepDest').addEventListener('click',function(e){var b=e.target.closest('[data-ppl-dest]');if(!b)return;pplDepDest=b.getAttribute('data-ppl-dest');pplSyncDepDest();if(pplDepDest==='person'){var p=$('pplDepPerson');if(p)try{p.focus()}catch(_){}}});
 if($('pplDepPayBtn'))$('pplDepPayBtn').addEventListener('click',pplStartPersonPayment);
 var _pplPrevSaveBtn=$('saveBtn')?$('saveBtn').onclick:null;
 if($('saveBtn'))$('saveBtn').onclick=function(){
  var sel=$('pplTxPerson'),pid='',wasDeposit=(mode==='deposit');
  if(wasDeposit){if(pplDepDest==='person'){var dp=$('pplDepPerson');pid=dp?String(dp.value||''):''}}
  else{pid=sel?String(sel.value||''):''}
  var beforeLen=txs.length,editId=editingId;
  var beforeRef=(editId!=null)?txs.find(function(t){return String(t.id)===String(editId)}):null;
  var r=_pplPrevSaveBtn?_pplPrevSaveBtn.apply(this,arguments):undefined;
  try{
   var target=null;
   if(editId!=null){var t1=txs.find(function(t){return String(t.id)===String(editId)});if(t1&&t1!==beforeRef)target=t1}
   else if(txs.length>beforeLen)target=txs[txs.length-1];
   if(target){
    if(pid)target.personId=pid;else delete target.personId;
    if(wasDeposit&&pplDepDest==='person'&&pid)target.depositType='person';
    try{save(TXK,txs)}catch(_){}try{renderAll()}catch(_){}
   }
  }catch(_){}
  try{if(sel)sel.value='';var s2=$('pplDepPerson');if(s2)s2.value='';var _pc=$('pplPaidCash');if(_pc)_pc.value='';pplSyncBasketBypass()}catch(_){}
  return r;
 };

 /* ---------- شخص در مرجوعی ---------- */
 var _pplOrigOpenReturn=openReturnAmountModal;
 openReturnAmountModal=function(info){
  _pplOrigOpenReturn.apply(this,arguments);
  try{
   var overlay=$('returnAmountModal');if(!overlay||overlay.querySelector('#pplReturnPerson'))return;
   var actions=overlay.querySelector('.fundPickerActions');if(!actions)return;
   var wrap=document.createElement('div');wrap.style.marginTop='8px';
   wrap.innerHTML='<label class="flabel" for="pplReturnPerson">شخص / تأمین‌کننده (اختیاری)</label><select id="pplReturnPerson" class="finput" style="width:100%">'+pplPersonOptions()+'</select>';
   actions.parentNode.insertBefore(wrap,actions);
   var btn=overlay.querySelector('#returnAmountConfirm');
   if(btn){var orig=btn.onclick;btn.onclick=function(){try{pplReturnPersonId=overlay.querySelector('#pplReturnPerson').value||''}catch(_){pplReturnPersonId=''}return orig.apply(this,arguments)}}
  }catch(_){}
 };
 var _pplOrigCreateReturn=v248CreateReturnTx;
 v248CreateReturnTx=function(info){
  var tx=_pplOrigCreateReturn.apply(this,arguments);
  try{if(tx&&pplReturnPersonId){tx.personId=pplReturnPersonId;save(TXK,txs);try{renderAll()}catch(_){}}}catch(_){}
  pplReturnPersonId='';
  return tx;
 };

 /* ---------- رخدادهای صفحه ---------- */
 if($('pplAddBtn'))$('pplAddBtn').addEventListener('click',function(e){if(e&&e.stopPropagation)e.stopPropagation();if(!pplCanCreate()){alert('دسترسی افزودن شخص برای این سمت فعال نیست.');return}pplOpenPersonSheet()});
 if($('pplSearchBtn'))$('pplSearchBtn').addEventListener('click',function(e){if(e&&e.stopPropagation)e.stopPropagation();var w=$('pplSearchWrap');if(!w)return;w.classList.toggle('open');if(w.classList.contains('open')&&$('pplSearch'))try{$('pplSearch').focus()}catch(_){}});
 if($('pplSearch'))$('pplSearch').addEventListener('input',function(){pplSearchText=this.value||'';pplRenderGrid()});
 if($('pplSortBtn'))$('pplSortBtn').addEventListener('click',function(e){e.stopPropagation();pplOpenPop=pplOpenPop==='sort'?'':'sort';pplRenderPops()});
 if($('pplFilterBtn'))$('pplFilterBtn').addEventListener('click',function(e){e.stopPropagation();pplOpenPop=pplOpenPop==='filter'?'':'filter';pplRenderPops()});
 if($('pplThemeBtn'))$('pplThemeBtn').addEventListener('click',function(e){e.stopPropagation();pplOpenPop=pplOpenPop==='theme'?'':'theme';pplRenderPops()});
 document.addEventListener('click',function(e){if(!pplOpenPop)return;if(e.target.closest&&(e.target.closest('#pplSortPop')||e.target.closest('#pplFilterPop')||e.target.closest('#pplThemePop')||e.target.closest('#pplSortBtn')||e.target.closest('#pplFilterBtn')||e.target.closest('#pplThemeBtn')))return;pplOpenPop='';pplRenderPops()});
 if($('pplSortPop'))$('pplSortPop').addEventListener('click',function(e){var b=e.target.closest('[data-ppl-sort]');if(!b)return;pplSort=b.getAttribute('data-ppl-sort');pplOpenPop='';pplRenderPops();pplRenderGrid()});
 if($('pplFilterPop'))$('pplFilterPop').addEventListener('change',function(e){var c=e.target.closest('[data-ppl-filter]');if(!c)return;var t=c.getAttribute('data-ppl-filter');if(c.checked)pplFilter[t]=true;else delete pplFilter[t];pplRenderGrid()});
 if($('pplThemePop'))$('pplThemePop').addEventListener('click',function(e){var b=e.target.closest('[data-ppl-pat]');if(!b)return;peoplePattern=b.getAttribute('data-ppl-pat');try{localStorage.setItem('bazargani_people_pattern_v1',peoplePattern)}catch(_){}pplRenderPops();pplRenderGrid()});
 if($('pplGrid'))$('pplGrid').addEventListener('click',function(e){var c=e.target.closest('[data-ppl-card]');if(!c)return;pplOpenLedger(c.getAttribute('data-ppl-card'))});
 Array.prototype.forEach.call(document.querySelectorAll('[data-ppl-close]'),function(el){el.addEventListener('click',function(){pplCloseSheets()})});
 if($('pplSubmit'))$('pplSubmit').addEventListener('click',pplSubmitPerson);
 if($('pplNewTypeBtn'))$('pplNewTypeBtn').addEventListener('click',function(){var w=$('pplNewTypeWrap');if(!w)return;w.classList.toggle('hidden');if(!w.classList.contains('hidden')&&$('pplNewTypeInput'))try{$('pplNewTypeInput').focus()}catch(_){}});
 if($('pplNewTypeSave'))$('pplNewTypeSave').addEventListener('click',function(){var v=String($('pplNewTypeInput')?$('pplNewTypeInput').value:'').trim();if(!v)return;if(personTypes.indexOf(v)<0){personTypes=personTypes.concat([v]);pplSaveTypes()}pplFillTypeSelect(v);if($('pplNewTypeInput'))$('pplNewTypeInput').value='';if($('pplNewTypeWrap'))$('pplNewTypeWrap').classList.add('hidden')});
 if($('pplDir'))$('pplDir').addEventListener('click',function(e){var b=e.target.closest('[data-ppl-dir]');if(!b)return;pplDir=b.getAttribute('data-ppl-dir');Array.prototype.forEach.call($('pplDir').querySelectorAll('[data-ppl-dir]'),function(x){x.classList.toggle('active',x===b)})});
 if($('pplOpening'))$('pplOpening').addEventListener('input',function(){var v=String(this.value||'').replace(/[^\d]/g,'');this.value=v?money(v):''});
 if($('pplLedgerSearchBtn'))$('pplLedgerSearchBtn').addEventListener('click',function(){var w=$('pplLedgerSearch');if(!w)return;w.classList.toggle('open');if(w.classList.contains('open')&&$('pplLedgerSearchInput'))try{$('pplLedgerSearchInput').focus()}catch(_){}});
 if($('pplLedgerSearchInput'))$('pplLedgerSearchInput').addEventListener('input',pplRenderLedgerRows);
 if($('pplLedgerExcelBtn'))$('pplLedgerExcelBtn').addEventListener('click',pplExportLedger);
 if($('pplLedgerEditBtn'))$('pplLedgerEditBtn').addEventListener('click',function(e){if(e&&e.stopPropagation)e.stopPropagation();if(!pplCanEdit()){alert('دسترسی ویرایش مشخصات شخص برای این سمت فعال نیست.');return}if(!pplCurrentId)return;pplOpenPersonSheet(pplCurrentId)});
 if($('pplLedgerList'))$('pplLedgerList').addEventListener('click',function(e){var ex=e.target.closest('[data-ppl-expand]');if(!ex)return;var row=ex.closest('.lrow');if(!row)return;row.classList.toggle('open');var d=row.querySelector('.remainBox');if(d)d.classList.toggle('hidden')});
 document.addEventListener('keydown',function(e){if(e.key==='Escape')pplCloseSheets()});

 try{var st=document.createElement('style');st.textContent='.pplTxPersonWrap{margin-top:10px}.pplTxPersonSel{width:100%;height:44px;border:1px solid var(--line);border-radius:12px;padding:0 12px;font-family:inherit;font-size:14px;background:var(--card);color:var(--text)}'
   +'.pplDepDest{display:grid;grid-template-columns:1fr 1fr;gap:6px;margin:4px 0 12px}'
   +'.pplDepDest button{height:40px;border:1px solid var(--line);border-radius:11px;background:var(--card);color:var(--muted);font-family:inherit;font-size:12px;font-weight:600;cursor:pointer;transition:.15s;padding:0 6px}'
   +'.pplDepDest button.on{background:linear-gradient(135deg,#0f4c75,#1976b9);color:#fff;border-color:transparent;box-shadow:0 4px 12px rgba(15,76,117,.18)}'
   +'.pplDepPersonSel{width:100%;height:44px;border:1px solid var(--line);border-radius:12px;padding:0 12px;font-family:inherit;font-size:14px;background:var(--card);color:var(--text);margin-bottom:6px}'
   +'.pplDepPayBtn{width:100%;height:44px;margin-top:12px;border:1px dashed var(--line);border-radius:12px;background:transparent;color:#0f4c75;font-family:inherit;font-size:13px;font-weight:700;cursor:pointer}'
   +'.pplDepPayBtn:active{transform:scale(.99)}'
   +'.pplPersonPayBlock{margin-top:10px;padding-top:10px;border-top:1px dashed var(--line)}'
   +'#pplPersonPayHint{font-size:11px;color:#59636b;font-weight:600;line-height:1.7;margin-top:6px}'
   +'#pplPersonPayHint>div{display:block}'
   +'.pplPersonPayBlock .flabel{font-size:10.5px;margin-bottom:6px;display:block}'
   +'.pplPersonPayBlock .finput{width:100%;height:44px;border:1px solid var(--line);border-radius:12px;padding:0 12px;font-family:inherit;font-size:14px;background:var(--card);color:var(--text)}'
   +'#purchaseBox.pplPersonPurchase #purchaseSource{display:none!important}'
   +'#purchaseBox.pplPersonPurchase #purchaseMixed{display:none!important}'
   ;document.head.appendChild(st)}catch(_){}

 /* ---------- راه‌اندازی ---------- */
 if(!Array.isArray(personTypes)||!personTypes.length)personTypes=DEFAULT_TYPES.slice();
 pplRefreshPersonSelects();
 try{var __np=document.querySelector('.nav button[data-go="people"]'),__nm=document.querySelector('.nav button[data-go="manage"]');if(__np&&__nm)__nm.parentNode.insertBefore(__np,__nm);}catch(_){}
 try{pplRenderAll()}catch(_){}
 window.__samanPplApi={arr:pplArr,byId:pplById,balance:pplBalance,compute:pplCompute,render:pplRenderAll,refresh:function(){try{pplRenderAll();var _sh=$('pplLedgerSheet');if(_sh&&!_sh.classList.contains('hidden'))pplRenderLedgerRows()}catch(_){}}};
})();

/* ================= v257: «تعهد فردا» در ثبت برداشت (مانند خرید) + بازطراحی کارت درخواست برگشتی به بازرگانی ================= */
(function(){
 var W=$('withdrawBox');

 /* ---------- ۱) پیش‌نمایش و خودکارسازی مبلغ تعهد فردا در فرم برداشت ---------- */
 function v257SrcPortion(){
  var src=($('withdrawSource')&&$('withdrawSource').value)||'cashbox';
  if(src==='mixed')return Math.max(0,toRial(($('withdrawCash')&&$('withdrawCash').value)||'')||0)+Math.max(0,toRial(($('withdrawDriver')&&$('withdrawDriver').value)||'')||0);
  if(src==='driver')return Math.max(0,toRial(($('withdrawDriver')&&$('withdrawDriver').value)||'')||0);
  if(src==='pool')return Math.max(0,toRial(($('withdrawPoolAmount')&&$('withdrawPoolAmount').value)||'')||0);
  return 0;
 }
 function v257UpdateWithdrawBasketPreview(){
  var toggle=$('withdrawBasketToggle'),row=$('withdrawBasketAmountRow'),inp=$('withdrawBasket'),maxEl=$('withdrawBasketMax');
  if(!toggle||!row||!inp)return;
  var on=!!toggle.checked;
  row.classList.toggle('hidden',!on);
  if(!on){if(maxEl)maxEl.textContent='';return}
  var total=Math.max(0,toRial(($('txWithdraw')&&$('txWithdraw').value)||'')||0);
  var max=Math.max(0,total-v257SrcPortion());
  if(maxEl)maxEl.textContent='حداکثر: '+money(max)+' '+currencyUnit();
  if(!inp.dataset.userEdited)inp.value=max?money(max):'';
 }

 var _v257OrigSyncWithdrawUI=syncWithdrawUI;
 syncWithdrawUI=function(){var r=_v257OrigSyncWithdrawUI.apply(this,arguments);try{v257UpdateWithdrawBasketPreview()}catch(_){}return r};

 var _v257OrigResetForm=resetForm;
 resetForm=function(){
  try{var t=$('withdrawBasketToggle');if(t)t.checked=false;var a=$('withdrawBasket');if(a)delete a.dataset.userEdited;}catch(_){}
  var r=_v257OrigResetForm.apply(this,arguments);
  try{v257UpdateWithdrawBasketPreview()}catch(_){}
  return r;
 };

 var _v257OrigEditTx=editTx;
 editTx=function(id){
  var r=_v257OrigEditTx.apply(this,arguments);
  try{
   var x=(Array.isArray(txs)?txs:[]).find(function(t){return String(t.id)===String(id)});
   if(x&&isWithdrawTx(x)){
    var p=withdrawPartsOf(x),t=$('withdrawBasketToggle'),a=$('withdrawBasket'),b=Math.max(0,Number(p.basket)||0);
    if(t)t.checked=b>0.000001;
    if(a){if(b>0.000001){a.value=fa(moneyInputValue(b));a.dataset.userEdited='1'}else{a.value='';delete a.dataset.userEdited}}
    v257UpdateWithdrawBasketPreview();
   }
  }catch(_){}
  return r;
 };

 var _v257OrigSetMode=setMode;
 setMode=function(){var r=_v257OrigSetMode.apply(this,arguments);try{v257UpdateWithdrawBasketPreview()}catch(_){}return r};

 if(W){
  W.addEventListener('input',function(e){
   var t=e.target;
   if(t&&t.id==='withdrawBasket'){t.dataset.userEdited='1';try{formatMoneyInput(t)}catch(_){}}
   try{v257UpdateWithdrawBasketPreview()}catch(_){}
  });
  W.addEventListener('change',function(e){
   var t=e.target;
   if(t&&t.id==='withdrawBasketToggle'){var a=$('withdrawBasket');if(a)delete a.dataset.userEdited}
   try{v257UpdateWithdrawBasketPreview()}catch(_){}
  });
 }

 /* ---------- ۲) بازطراحی کارت «درخواست برگشتی به بازرگانی» با زبان طراحی اپ ---------- */
 v249RenderProcReturns=function(){
  var sec=$('procReturnedSection'),box=$('procReturnedList');if(!sec||!box)return;
  var arr=(typeof v249CanResolveReturn==='function'&&v249CanResolveReturn())?(typeof v249PendingReturns==='function'?v249PendingReturns():[]):[];
  var __tab=document.querySelector('[data-proc-tab].active');
  var __act=__tab?__tab.getAttribute('data-proc-tab'):'supply';
  var __show=arr.length>0&&__act==='supply';
  if(!__show){sec.classList.add('hidden');sec.hidden=true;box.innerHTML='';return}
  sec.classList.remove('hidden');sec.hidden=false;
  box.innerHTML=arr.map(function(r){
   var bought=(r.items||[]).map(function(it,index){return {it:it,index:index}}).filter(function(x){return x.it&&x.it.status==='bought'});
   var head='<div class="procReturnHead"><div class="procReturnHeadMain"><span class="procReturnBadge">برگشتی</span><b>درخواست #'+esc(r.id)+'</b><span class="procReturnMeta">'+fa(bought.length)+' قلم</span></div><span class="procReturnMeta procReturnBy">برگشت توسط '+esc((r.procReturn&&r.procReturn.by)||'—')+(r.procReturn&&r.procReturn.date?' · '+esc(r.procReturn.date):'')+'</span></div>'
    +((r.procReturn&&r.procReturn.reason)?'<div class="procReturnReason">دلیل: '+esc(r.procReturn.reason)+'</div>':'');
   var rows=bought.length?bought.map(function(o){
    var it=o.it,index=o.index;
    var cur=Number((it.boughtQty!=null?it.boughtQty:it.qty)||0);
    var amount=v249ItemShareAmount(r,index);
    var key=esc(String(r.id))+'|'+index;
    return '<div class="procReturnRow"><div class="procReturnRowInfo"><b>'+esc(it.name||'کالا')+'</b><span class="procReturnRowMeta">· تعداد فعلی <b>'+fa(cur)+'</b> '+esc(it.unit||'')+(amount>0?' · سهم '+money(amount)+' '+currencyUnit():'')+'</span></div><div class="procReturnRowActions"><input class="finput" inputmode="decimal" value="'+esc(String(cur))+'" data-v249-qty="'+key+'" aria-label="تعداد جدید"><button class="v274CheckBtn" type="button" data-v249-qty-save="'+key+'" title="ثبت تعداد اصلاح‌شده" aria-label="ثبت تعداد اصلاح‌شده"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="m5 13 4 4 10-11"/></svg></button><button class="outline v274NotBuyBtn" type="button" data-v249-notbuy="'+key+'">ثبت عدم خرید</button></div></div>';
   }).join(''):'<div class="procReturnEmpty">قلم خریداری‌شده‌ای باقی نمانده است؛ برای ارسال به انبار تأیید کن.</div>';
   return '<div class="procReturnCard">'+head+rows+'<div class="procReturnFooter"><button class="primary" type="button" data-v250-resolve="'+esc(String(r.id))+'">تأیید نهایی و ارسال کل درخواست به انبار</button></div></div>';
  }).join('');
 };

 /* ---------- ۳) استایل ---------- */
 try{
  var st=document.createElement('style');st.id='v257-withdraw-basket-proc-return';
  st.textContent=[
   '#withdrawMixed{grid-template-columns:repeat(2,minmax(0,1fr))}',
   '#withdrawBasketFields{margin-top:8px}',
   '.procReturnCard{display:flex;flex-direction:column;gap:6px;border:1px solid #ecd9b8;border-radius:13px;padding:9px 10px;background:linear-gradient(180deg,#fffdf7,#fff8ec)}',
   '.procReturnHead{display:flex;align-items:center;justify-content:space-between;gap:2px 8px;flex-wrap:wrap}',
   '.procReturnHeadMain{display:flex;align-items:center;gap:6px;min-width:0}',
   '.procReturnHeadMain b{font-size:11.5px}',
   '.procReturnBadge{display:inline-flex;align-items:center;border-radius:999px;padding:1px 7px;font-size:8.5px;font-weight:900;background:#fff1d6;color:#a97915;border:1px solid #f0dcae}',
   '.procReturnMeta{font-size:8.5px;color:var(--muted);white-space:nowrap}',
   '.procReturnBy{white-space:normal;line-height:1.5;text-align:left}',
   '.procReturnReason{font-size:9px;color:#8a6320;background:#fff7e6;border:1px dashed #ead9b6;border-radius:7px;padding:4px 7px;line-height:1.6}',
   '.procReturnRow{display:flex;align-items:center;justify-content:space-between;gap:6px;flex-wrap:wrap;border-top:1px dashed #eee2cb;padding-top:6px}',
   '.procReturnRow:first-child{border-top:0;padding-top:0}',
   '.procReturnRowInfo{min-width:0;flex:1 1 210px;display:flex;align-items:baseline;flex-wrap:wrap;gap:2px 6px}',
   '.procReturnRowInfo b{font-size:11px}',
   '.procReturnRowMeta{color:var(--muted);font-size:9px;line-height:1.45}',
   '.procReturnRowMeta b{font-size:9px;color:#4b5a66}',
   '.procReturnRowActions{display:flex;align-items:center;gap:5px;flex-wrap:nowrap}',
   '.procReturnRowActions input{width:56px;height:32px;text-align:center;padding:0 5px}',
   '.procReturnRowActions button{height:32px;padding:0 10px;font-size:10px;border-radius:9px;white-space:nowrap}',
   '.procReturnRowActions .v274CheckBtn{width:32px;padding:0;border:1px solid #cfe0d4;background:#fff;color:#237344;display:inline-flex;align-items:center;justify-content:center;cursor:pointer;transition:background .25s,border-color .25s,color .25s,transform .15s,box-shadow .25s}',
   '.procReturnRowActions .v274CheckBtn svg{width:16px;height:16px;fill:none;stroke:currentColor;stroke-width:2.4;stroke-linecap:round;stroke-linejoin:round}',
   '.procReturnRowActions .v274CheckBtn:active{transform:scale(.94)}',
   '.procReturnRowActions .v274CheckBtn.v274CheckOk{background:#1f9d55;border-color:#1f9d55;color:#fff;box-shadow:0 3px 10px rgba(31,157,85,.35);animation:v274CheckPop .42s ease}',
   '.procReturnRowActions .v274NotBuyBtn{transition:background .28s,border-color .28s,color .28s,transform .15s,box-shadow .28s}',
   '.procReturnRowActions .v274NotBuyBtn.v274NotBuyRed{background:#d9534f;border-color:#d9534f;color:#fff;box-shadow:0 3px 10px rgba(217,83,79,.35);animation:v274NotBuyPop .4s ease}',
   '.procReturnEmpty{font-size:10px;color:var(--muted);line-height:1.7}',
   '.procReturnFooter{margin-top:0}',
   '.procReturnFooter button{width:100%;height:48px;border-radius:13px;font-size:13px;font-weight:700}',
   '@keyframes v274CheckPop{0%{transform:scale(1)}45%{transform:scale(1.16)}100%{transform:scale(1)}}',
   '@keyframes v274NotBuyPop{0%{transform:scale(1)}45%{transform:scale(1.06)}100%{transform:scale(1)}}',
   '@media(max-width:520px){.procReturnRowActions{width:100%;flex-wrap:wrap}.procReturnRowActions input{flex:1 1 70px}.procReturnRowActions .v274NotBuyBtn{flex:1 1 120px}}'
  ].join('\n');
  document.head.appendChild(st);
 }catch(_){}

 try{v257UpdateWithdrawBasketPreview()}catch(_){}

 /* ================= v267 — منوی کلیدی تب «ثبت» ================= */
 (function(){
  var pg=document.getElementById('pageAdd');
  var menuBox=document.getElementById('regMenu');
  var menuWrap=document.getElementById('regMenuWrap');
  var bento=document.getElementById('regBento');
  var headBox=document.getElementById('regHead');
  var headIc=document.getElementById('regHIc');
  var headTitle=document.getElementById('regHTitle');
  var headSub=document.getElementById('regHSub');
  var backBtn=document.getElementById('regBack');
  var closeBtn=document.getElementById('regClose');
  var subMenu=document.getElementById('fundSubMenu');
  var closeT=null;
  if(!pg||!menuBox||!bento||!headBox)return;

  var IC={
   funds:'<svg viewBox="0 0 24 24"><rect x="2.6" y="5" width="18.8" height="14" rx="3"/><circle cx="12" cy="10.1" r="2.1"/><path d="M8.6 16.1c.6-1.4 1.8-2.1 3.4-2.1s2.8.7 3.4 2.1"/></svg>',
   purchase:'<svg viewBox="0 0 24 24"><path d="M4.2 7.6h15.6l-1.3 10.8a2 2 0 0 1-2 1.8H7.5a2 2 0 0 1-2-1.8z"/><path d="M8.6 7.6V6a3.4 3.4 0 0 1 6.8 0v1.6"/></svg>',
   withdraw:'<svg viewBox="0 0 24 24"><path d="M12 14.6V3.4"/><path d="m7.6 7.8 4.4-4.4 4.4 4.4"/><path d="M4.2 13.6v4.6a2.2 2.2 0 0 0 2.2 2.2h11.2a2.2 2.2 0 0 0 2.2-2.2v-4.6"/></svg>',
   cashbox:'<svg viewBox="0 0 24 24"><rect x="2.6" y="6.4" width="18.8" height="12.6" rx="3"/><path d="M2.6 10.8h18.8"/><path d="M16.6 15h2.2"/><path d="M6.4 3.4h7"/></svg>',
   basket:'<svg viewBox="0 0 24 24"><rect x="3" y="5" width="18" height="16" rx="2.6"/><path d="M3 10h18M8 3v4M16 3v4"/><path d="M9.4 15.4h5.2M12 12.8v5.2"/></svg>',
   newFund:'<svg viewBox="0 0 24 24"><rect x="2.6" y="6.4" width="18.8" height="12.6" rx="3"/><path d="M2.6 10.8h18.8"/><path d="M12 13.2v4M10 15.2h4"/></svg>',
   excel:'<svg viewBox="0 0 24 24"><rect x="3" y="4.4" width="18" height="15.2" rx="2.4"/><path d="M3 9.4h18M3 14.6h18M9 4.4v15.2M15 4.4v15.2"/></svg>',
   daily:'<svg viewBox="0 0 24 24"><rect x="3" y="5" width="18" height="16" rx="2.6"/><path d="M3 10h18M8 3v4M16 3v4"/><path d="m9 15 2 2 4-4"/></svg>',
   list:'<svg viewBox="0 0 24 24"><path d="M8 6h12M8 12h12M8 18h12"/><path d="M4 6h.01M4 12h.01M4 18h.01"/></svg>',
   back:'<svg viewBox="0 0 24 24"><path d="m9.4 5.2 6.8 6.8-6.8 6.8"/></svg>'
  };

  var SEC={
   funds:{tone:'lilac',panel:'funds',title:'کارت رانندگان',sub:'ثبت واریزی، اکسل، جمع‌بندی روز و مانده‌ها',icon:'funds'},
   purchase:{tone:'sky',panel:'form',title:'خرید',sub:'ثبت خرید و فاکتور',icon:'purchase'},
   withdraw:{tone:'rose',panel:'form',title:'برداشت',sub:'خروج پول از صندوق',icon:'withdraw'},
   cashbox:{tone:'butter',panel:'cashbox',title:'شارژ تنخواه',sub:'افزایش موجودی صندوق',icon:'cashbox'},
   basket:{tone:'peach',panel:'funds',title:'تعهد روزهای بعد',sub:'سبد خرید، برداشت و سبد تخفیفات',icon:'basket'},
   fundNew:{tone:'lilac',panel:'funds',title:'ثبت واریزی جدید',sub:'افزودن دستی یک واریزی به صندوق',icon:'newFund'},
   fundExcel:{tone:'lilac',panel:'funds',title:'ورود گروهی از فایل اکسل',sub:'خواندن فایل و ثبت دسته‌ای واریزی‌ها',icon:'excel'},
   fundDaily:{tone:'lilac',panel:'funds',title:'جمع‌بندی روزانه',sub:'ماندهٔ امروز و بستن پرونده',icon:'daily'},
   fundList:{tone:'lilac',panel:'funds',title:'واریزی‌ها و مانده قابل استفاده',sub:'فهرست واریزی‌ها و کلیدهای هر مورد',icon:'list'},
   formEdit:{tone:'mint',panel:'form',title:'ویرایش تراکنش',sub:'اصلاح اطلاعات ثبت‌شده',icon:'withdraw'}
  };
  var ORDER=['funds','purchase','withdraw','cashbox','basket'];

  function active(){return pg.classList.contains('active')}
  function allowed(id){
   try{
    if(id==='funds'||id==='basket')return !!(isAdmin()||can('fundView')||canManageFunds()||canUseFunds());
    if(id==='purchase')return !!(isAdmin()||can('purchaseCreate'));
    if(id==='withdraw')return !!canWithdraw();
    if(id==='cashbox')return !!canChargeCashbox();
    if(id==='fundNew'||id==='fundExcel')return !!canManageFunds();
    if(id==='fundDaily'||id==='fundList'||id==='formEdit')return true;
   }catch(e){}
   return false;
  }

  function badge(id){
   var txt='';
   try{
    if(id==='funds'){
     var d=today(),n=0;
     try{ (driverFunds||[]).forEach(function(f){ if(fundHomeDayOf(f,d)===dateKey(d))n++ }) }
     catch(e1){ n=(driverFunds||[]).filter(function(f){return String(f.date||'')===String(d)}).length }
     if(n>0)txt=fa(n)+' واریزی امروز';
    }else if(id==='basket'){
     var m=openPurchaseBaskets().length;
     if(m>0)txt=fa(m)+' مورد باز';
    }
   }catch(e){}
   return txt?'<span class="rgBadge">'+esc(txt)+'</span>':'';
  }

  function buildMenu(){
   var ids=ORDER.filter(allowed);
   if(!ids.length){ pg.classList.remove('regOn','regMenuOn'); return false }
   var big=(ids[0]==='funds');
   var slot=['t1','t2','t3','t4'],html='';
   ids.forEach(function(id){
    var s=SEC[id],cls=(id==='funds')?'big':(slot.shift()||'');
    html+='<button type="button" class="regTile '+cls+'" data-reg-go="'+id+'" data-tone="'+s.tone+'">'
      +'<span class="rgIc">'+IC[s.icon]+'</span>'
      +'<span class="rgGo">'+IC.back+'</span>'
      +'<span class="rgTx"><b>'+esc(s.title)+'</b><small>'+esc(s.sub)+'</small></span>'
      +badge(id)+'</button>';
   });
   bento.innerHTML=html;
   bento.className='regBento'+(big?'':' flow')+(ids.length===1?' single':'');
   pg.classList.add('regOn');
   return true;
  }

  function renderSub(){
   if(!subMenu)return;
   var items=[
    {id:'fundNew',icon:'newFund',title:'ثبت واریزی جدید',sub:'افزودن دستی یک واریزی به صندوق',need:'manage'},
    {id:'fundExcel',icon:'excel',title:'ورود گروهی از فایل اکسل',sub:'خواندن فایل و ثبت دسته‌ای واریزی‌ها',need:'manage'},
    {id:'fundDaily',icon:'daily',title:'جمع‌بندی روزانه',sub:'ماندهٔ امروز و بستن پرونده'},
    {id:'fundList',icon:'list',title:'واریزی‌ها و مانده قابل استفاده',sub:'فهرست واریزی‌ها و کلیدهای هر مورد'}
   ].filter(function(x){return x.need!=='manage'||allowed('fundNew')});
   subMenu.innerHTML='<div class="regSubTitle">یکی را انتخاب کن</div>'+items.map(function(x){
    return '<button type="button" class="regMini" data-reg-go="'+x.id+'">'
      +'<span class="mIc">'+IC[x.icon]+'</span>'
      +'<span class="mTx"><b>'+esc(x.title)+'</b><small>'+esc(x.sub)+'</small></span>'
      +'<span class="mAr">'+IC.back+'</span></button>';
   }).join('');
  }

  function setHead(id){
   var s=SEC[id]||{};
   headIc.innerHTML=IC[s.icon]||'';
   headTitle.textContent=s.title||'';
   headSub.textContent=s.sub||'';
  }

  function anim(){
   pg.classList.remove('regAnimIn'); void pg.offsetWidth; pg.classList.add('regAnimIn');
   setTimeout(function(){pg.classList.remove('regAnimIn')},420);
  }
  function animMenu(){
   if(!menuWrap)return;
   menuWrap.classList.remove('anim'); void menuWrap.offsetWidth; menuWrap.classList.add('anim');
   setTimeout(function(){menuWrap.classList.remove('anim')},380);
  }
  /* باز شدن با تغییرشکل از کاشی به تمام‌صفحه */
  function flipOpen(tile){
   pg.classList.remove('regReady');
   pg.classList.add('regOpen');
   var ov=pg.getBoundingClientRect();
   var tr=tile?tile.getBoundingClientRect():null;
   if(tr&&ov.width&&ov.height){
    var ox=tr.left-ov.left, oy=tr.top-ov.top;
    var sx=Math.max(1,tr.width)/ov.width, sy=Math.max(1,tr.height)/ov.height;
    pg.classList.add('regMorph');
    pg.style.transformOrigin='top left';
    pg.style.transform='translate('+ox+'px,'+oy+'px) scale('+sx+','+sy+')';
    pg.style.borderRadius='22px';
    void pg.offsetHeight;
    pg.classList.remove('regMorph');
   }
   pg.style.transform='translate(0,0) scale(1,1)';
   pg.style.borderRadius='0px';
   pg.classList.add('regReady');
  }
  /* بستن با جمع‌شدن به کاشی و آشکارشدن منو */
  function closeOverlay(){
   if(!pg.classList.contains('regOpen')){ showMenu(); return }
   var cur=pg.getAttribute('data-reg');
   pg.classList.remove('regReady');
   var ok=buildMenu();
   pg.classList.toggle('regMenuOn',ok);
   if(menuWrap)menuWrap.classList.toggle('on',ok);
   if(ok)animMenu();
   var tile=cur?document.querySelector('#regBento [data-reg-go="'+cur+'"]'):null;
   var ov=pg.getBoundingClientRect();
   var tr=tile?tile.getBoundingClientRect():null;
   if(tr&&ov.width&&ov.height){
    var ox=tr.left-ov.left, oy=tr.top-ov.top;
    var sx=Math.max(1,tr.width)/ov.width, sy=Math.max(1,tr.height)/ov.height;
    pg.style.transformOrigin='top left';
    pg.style.transform='translate('+ox+'px,'+oy+'px) scale('+sx+','+sy+')';
    pg.style.borderRadius='22px';
   }
   clearTimeout(closeT);
   closeT=setTimeout(function(){
    pg.classList.remove('regOpen');
    pg.removeAttribute('data-reg');
    pg.removeAttribute('data-reg-panel');
    pg.removeAttribute('data-tone');
    pg.style.transform='';pg.style.borderRadius='';pg.style.transformOrigin='';
    document.body.classList.remove('regLocked');
   },520);
  }

  /* نگه‌داشتن یک لایهٔ تاریخ مرورگر برای دکمهٔ برگشت گوشی (بدون هیچ back برنامه‌ای) */
  function hs(){ try{ return history.state||null }catch(e){ return null } }
  function pushSection(id){ try{ var s=hs(); if(s&&s.reg)history.replaceState({reg:id},''); else history.pushState({reg:id},'') }catch(e){} }

  function showMenu(){
   pg.classList.remove('regOpen','regReady','regAnimIn');
   pg.removeAttribute('data-reg');
   pg.removeAttribute('data-reg-panel');
   pg.removeAttribute('data-tone');
   pg.style.transform='';pg.style.borderRadius='';pg.style.transformOrigin='';
   document.body.classList.remove('regLocked');
   clearTimeout(closeT);
   var ok=buildMenu();
   pg.classList.toggle('regMenuOn',ok);
   if(menuWrap)menuWrap.classList.toggle('on',ok);
   if(ok)animMenu();
  }

  function openSec(id,opts){
   if(!SEC[id])return;
   if(id!=='formEdit'&&!allowed(id))return;
   if(pg.getAttribute('data-reg')===id)return;
   var s=SEC[id];
   var fromMenu=!pg.classList.contains('regOpen');
   var tile=document.querySelector('#regBento [data-reg-go="'+id+'"]');
   clearTimeout(closeT);
   pg.setAttribute('data-reg',id);
   pg.setAttribute('data-reg-panel',s.panel);
   pg.setAttribute('data-tone',s.tone);
   pg.classList.remove('regMenuOn');
   pg.classList.add('regOn');
   setHead(id);
   if(id==='formEdit'){
    try{ var ft=document.getElementById('formTitle'); if(ft&&ft.textContent.trim())headTitle.textContent=ft.textContent.trim() }catch(e){}
   }
   try{
    if(id==='purchase')setMode('purchase');
    else if(id==='withdraw')setMode('withdraw');
    else if(id==='funds'||id==='cashbox'||id==='basket')setMode('deposit');
   }catch(e){}
   if(id==='funds')renderSub();
   if(id==='cashbox'){ try{ if(canChargeCashbox())setCashboxDraftOpen(true) }catch(e){} }
   if(id==='fundNew'){ try{ if(canManageFunds())setFundDraftOpen(true) }catch(e){} }
   pushSection(id);
   if(fromMenu){
    document.body.classList.add('regLocked');
    flipOpen(tile);
   }else{
    anim();
   }
  }

  function back(){
   var cur=pg.getAttribute('data-reg');
   if(cur==='fundNew'||cur==='fundExcel'||cur==='fundDaily'||cur==='fundList'){ openSec('funds'); return }
   closeOverlay();
  }

  function navBack(){
   back();
  }

  function cycle(step){
   var cur=pg.getAttribute('data-reg');
   if(cur==='formEdit')return;
   if(cur==='fundNew'||cur==='fundExcel'||cur==='fundDaily'||cur==='fundList')cur='funds';
   var ids=ORDER.filter(allowed);
   if(ids.length<2)return;
   var i=ids.indexOf(cur);
   if(i<0)i=(step>0?-1:0);
   i=(i+step+ids.length)%ids.length;
   openSec(ids[i]);
  }

  function editSec(){
   try{ if(mode==='purchase')return 'purchase'; if(mode==='withdraw')return 'withdraw' }catch(e){}
   return 'formEdit';
  }

  function syncPage(p){
   if(p==='add'){
    if(editingId!==null&&editingId!==undefined){ openSec(editSec(),{keepScroll:true}); return }
    if(forcedSupplyLink){ openSec('purchase',{keepScroll:true}); return }
    showMenu();
   }else{
    pg.classList.remove('regMenuOn','regOn','regOpen','regReady','regAnimIn');
    pg.removeAttribute('data-reg');
    pg.removeAttribute('data-reg-panel');
    pg.removeAttribute('data-tone');
    pg.style.transform='';pg.style.borderRadius='';pg.style.transformOrigin='';
    document.body.classList.remove('regLocked');
    clearTimeout(closeT);
    if(menuWrap)menuWrap.classList.remove('on');
   }
  }

  function afterMode(){
   if(!active())return;
   if(editingId!==null&&editingId!==undefined){
    var s=editSec();
    if(pg.getAttribute('data-reg')!==s)openSec(s,{keepScroll:true});
   }
  }

  /* ---------- رویدادها ---------- */
  document.addEventListener('click',function(e){
   var t=e.target.closest('[data-reg-go]');
   if(t){ openSec(t.getAttribute('data-reg-go')); return }
  });
  if(backBtn)backBtn.addEventListener('click',function(){navBack()});
  if(closeBtn)closeBtn.addEventListener('click',function(){closeOverlay()});
  var headTxt=document.querySelector('#regHead .regHTx');
  if(headTxt)headTxt.addEventListener('click',function(){navBack()});

  window.addEventListener('popstate',function(){
   if(!active())return;
   var s=hs(), id=s&&s.reg;
   if(id){ if(SEC[id]&&pg.getAttribute('data-reg')!==id)openSec(id,{keepScroll:true}); return }
   if(pg.getAttribute('data-reg'))closeOverlay();
  });

  var t0=null;
  headBox.addEventListener('touchstart',function(e){
   if(e.touches.length===1)t0={x:e.touches[0].clientX,y:e.touches[0].clientY};
  },{passive:true});
  headBox.addEventListener('touchend',function(e){
   if(!t0)return;
   var t=e.changedTouches[0],dx=t.clientX-t0.x,dy=t.clientY-t0.y; t0=null;
   if(Math.abs(dx)>70&&Math.abs(dx)>Math.abs(dy)*1.3){ cycle(dx<0?1:-1); return }
   if(dy>55&&Math.abs(dy)>Math.abs(dx)*1.3) navBack();
  },{passive:true});

  var _regGo=go;
  go=function(p){ _regGo.apply(this,arguments); try{ syncPage(p) }catch(e){} };

  var _regSetMode=setMode;
  setMode=function(m){ _regSetMode.apply(this,arguments); try{ afterMode() }catch(e){} };

  var _regReset=resetForm;
  resetForm=function(){ _regReset.apply(this,arguments); try{ if(active())showMenu() }catch(e){} };
 })();

})();


/* ===================== v280 — منوی شناور شیشه‌ای + شخصی‌سازی «نمایش منو» ===================== */
(function(){
if(window.__v280Menu) return; window.__v280Menu=1;
var q1=function(s,r){return (r||document).querySelector(s)};
var qa=function(s,r){return Array.prototype.slice.call((r||document).querySelectorAll(s))};
var MAIN_SLOTS=3;
var K_MENU='bazargani_menu_style_v1',K_ICON='bazargani_nav_icon_v1',K_MAIN='bazargani_menu_main_v1',K_CNT='bazargani_menu_counters_v1';

/* ---------------- آیکون‌ها: سه سبک برای هشت بخش ---------------- */
var ICONS={
 home:{line:'<path d="M4.2 10.7 12 4.3l7.8 6.4"/><path d="M6.3 10.4v9.4h11.4v-9.4"/><path d="M10.1 19.8v-4.5h3.8v4.5"/>',
   duo:'<path fill="currentColor" opacity=".3" d="M12 3.4l8.7 7.1v9.7a1.4 1.4 0 0 1-1.4 1.4h-4.6v-5.5H9.3v5.5H4.7a1.4 1.4 0 0 1-1.4-1.4V10.5z"/><path fill="currentColor" d="M9.3 15.9h5.4v5.7H9.3z"/>',
   solid:'<path fill="currentColor" fill-rule="evenodd" d="M12 3.4l8.7 7.1v9.7a1.4 1.4 0 0 1-1.4 1.4h-4.6v-5.5H9.3v5.5H4.7a1.4 1.4 0 0 1-1.4-1.4V10.5zM9.3 15.9h5.4v5.7H9.3z"/>'},
 add:{line:'<circle cx="12" cy="12" r="7.9"/><path d="M12 8.3v7.4M8.3 12h7.4"/>',
   duo:'<circle cx="12" cy="12" r="8.4" fill="currentColor" opacity=".3"/><path fill="currentColor" d="M11 7.6h2v3.4h3.4v2H13v3.4h-2V13H7.6v-2H11z"/>',
   solid:'<path fill="currentColor" fill-rule="evenodd" d="M7.6 3.6h8.8a4 4 0 0 1 4 4v8.8a4 4 0 0 1-4 4H7.6a4 4 0 0 1-4-4V7.6a4 4 0 0 1 4-4Zm2.5 4.4a1.05 1.05 0 0 0-1.05 1.05v1.9H7.15a1.05 1.05 0 0 0 0 2.1h1.9v1.9a1.05 1.05 0 0 0 2.1 0v-1.9h1.9a1.05 1.05 0 0 0 0-2.1h-1.9v-1.9A1.05 1.05 0 0 0 10.1 8Z"/>'},
 ledger:{line:'<path d="M6.3 4.4h11.4v15.2l-2.9-1.7-2.8 1.7-2.9-1.7-2.8 1.7z"/><path d="M9.4 9h5.2M9.4 12.4h5.2"/>',
   duo:'<path fill="currentColor" opacity=".3" d="M5.6 4.2h12.8v15.9l-3.2-1.9-3.2 1.9-3.2-1.9-3.2 1.9z"/><path fill="currentColor" d="M9 8.3h6v2H9zM9 12h6v2H9z"/>',
   solid:'<path fill="currentColor" fill-rule="evenodd" d="M6.1 3.5h11.8c.6 0 1 .45 1 1v16.6l-3.5-2-3.5 2-3.5-2-3.5 2V4.5c0-.55.45-1 1-1Zm2.9 5.1v2.1h5.9V8.6Zm0 3.7v2.1h5.9v-2.1Z"/>'},
 pricing:{line:'<path d="M11.5 3.7h7.4a1.4 1.4 0 0 1 1.4 1.4v7.4l-7.9 7.9a1.5 1.5 0 0 1-2.1 0l-6.7-6.7a1.5 1.5 0 0 1 0-2.1z"/><circle cx="16.2" cy="7.8" r="1.5"/>',
   duo:'<path fill="currentColor" opacity=".3" d="M11.6 3.4h7.2A1.8 1.8 0 0 1 20.6 5.2v7.2l-7.9 7.9a1.8 1.8 0 0 1-2.5 0l-6.5-6.5a1.8 1.8 0 0 1 0-2.5z"/><circle cx="16.1" cy="7.9" r="2" fill="currentColor"/>',
   solid:'<path fill="currentColor" fill-rule="evenodd" d="M11.6 3.4h7.2A1.8 1.8 0 0 1 20.6 5.2v7.2l-7.9 7.9a1.8 1.8 0 0 1-2.5 0l-6.5-6.5a1.8 1.8 0 0 1 0-2.5zm4.5 2.5a2 2 0 1 0 0 4 2 2 0 0 0 0-4z"/>'},
 procurement:{line:'<path d="M3.3 7.5h10.3v9.1H3.3z"/><path d="M13.6 10.3h3.5l2.9 3v3.3h-6.4z"/><circle cx="7" cy="18.4" r="1.7"/><circle cx="17" cy="18.4" r="1.7"/>',
   duo:'<path fill="currentColor" opacity=".3" d="M3.4 6.9h10.6a.9.9 0 0 1 .9.9v8.2H3.4z"/><path fill="currentColor" d="M15.1 10.1h2.4l3.1 3.2v3.4h-5.5z"/><circle fill="currentColor" cx="7" cy="18.3" r="2.1"/><circle fill="currentColor" cx="17.4" cy="18.3" r="2.1"/>',
   solid:'<path fill="currentColor" d="M3.6 6.6h10.6c.5 0 .9.4.9.9v8.5H3.6z"/><path fill="currentColor" d="M15.3 9.8h2.3l3.1 3.3v3.5h-5.4z"/><circle fill="currentColor" cx="7" cy="18.2" r="2.2"/><circle fill="currentColor" cx="17.4" cy="18.2" r="2.2"/>'},
 warehouse:{line:'<path d="M12 3.6 3.9 7.7v8.6L12 20.4l8.1-4.1V7.7z"/><path d="M3.9 7.7 12 11.8l8.1-4.1M12 11.8v8.6"/>',
   duo:'<path fill="currentColor" opacity=".32" d="M12 3.2 3.4 7.5v9.1L12 20.8l8.6-4.2V7.5z"/><path fill="currentColor" d="M12 3.2 3.4 7.5 12 11.7l8.6-4.2z"/>',
   solid:'<path fill="currentColor" d="M12 3.2 3.4 7.5v9.1L12 20.8l8.6-4.2V7.5z"/>'},
 manage:{line:'<circle cx="12" cy="8.3" r="3.7"/><path d="M5.2 19.9a6.8 6.8 0 0 1 13.6 0"/>',
   duo:'<circle cx="12" cy="8.1" r="4.2" fill="currentColor" opacity=".32"/><path fill="currentColor" d="M12 13.4c3.9 0 7 2.6 7 5.8 0 .6-.5 1.1-1.1 1.1H6.1c-.6 0-1.1-.5-1.1-1.1 0-3.2 3.1-5.8 7-5.8Z"/>',
   solid:'<circle cx="12" cy="8.1" r="4.2" fill="currentColor"/><path fill="currentColor" d="M12 13.4c3.9 0 7 2.6 7 5.8 0 .6-.5 1.1-1.1 1.1H6.1c-.6 0-1.1-.5-1.1-1.1 0-3.2 3.1-5.8 7-5.8Z"/>'},
 people:{line:'<circle cx="9.4" cy="8.6" r="3.3"/><path d="M3.6 19.2a5.9 5.9 0 0 1 11.6 0"/><path d="M15.6 6.3a3.2 3.2 0 0 1 0 4.7"/><path d="M17.4 19.2a5.9 5.9 0 0 0-1.9-4.1"/>',
   duo:'<circle cx="9.3" cy="8.2" r="4" fill="currentColor" opacity=".32"/><path fill="currentColor" d="M9.3 13.2c3.4 0 6.1 2.3 6.1 5.1 0 .6-.5 1.1-1.1 1.1H4.3c-.6 0-1.1-.5-1.1-1.1 0-2.8 2.7-5.1 6.1-5.1Z"/><path fill="currentColor" opacity=".32" d="M16.3 5.1a3.7 3.7 0 0 1 0 6.4V9.6a2.1 2.1 0 0 0 0-2.6z"/><path fill="currentColor" opacity=".32" d="M17.9 19.4a6.7 6.7 0 0 0-1.7-3.4c2 .5 3.4 1.9 3.4 3.4z"/>',
   solid:'<circle cx="9.3" cy="8.2" r="4" fill="currentColor"/><path fill="currentColor" d="M9.3 13.2c3.4 0 6.1 2.3 6.1 5.1 0 .6-.5 1.1-1.1 1.1H4.3c-.6 0-1.1-.5-1.1-1.1 0-2.8 2.7-5.1 6.1-5.1Z"/><circle cx="16.9" cy="8.3" r="3.2" fill="currentColor"/><path fill="currentColor" d="M17.4 13.5c2.7 0 4.9 1.9 4.9 4.1 0 .6-.5 1.1-1.1 1.1h-3.6a7.6 7.6 0 0 0-1.6-4.7 6 6 0 0 1 1.4-.5Z"/>'}
};
function svgFor(id,style){
 if(!ICONS[id]) return '';
 var d=ICONS[id][style]||ICONS[id].solid;
 if(style==='line') return '<svg class="v280ic v280line" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round">'+d+'</svg>';
 return '<svg class="v280ic v280'+style+'" viewBox="0 0 24 24" fill="none">'+d+'</svg>';
}
var MORE_SVG='<svg class="v280ic" viewBox="0 0 24 24" fill="none"><circle cx="6" cy="12" r="1.9" fill="currentColor"/><circle cx="12" cy="12" r="1.9" fill="currentColor"/><circle cx="18" cy="12" r="1.9" fill="currentColor"/></svg>';

/* ---------------- وضعیت ---------------- */
function lsGet(k,d){try{var v=localStorage.getItem(k);return v===null?d:v}catch(_){return d}}
function lsSet(k,v){try{localStorage.setItem(k,v)}catch(_){}}
function parseMain(v){try{var a=JSON.parse(v||'[]');return Array.isArray(a)?a.filter(function(x){return typeof x==='string'}):[]}catch(_){return []}}
var S={
 menu: lsGet(K_MENU,'dock8')==='dock4'?'dock4':'dock8',
 icon: (function(v){return v==='duo'||v==='line'?v:'solid'})(lsGet(K_ICON,'solid')),
 main: parseMain(lsGet(K_MAIN,'[]')),
 counters: lsGet(K_CNT,'show')==='hide'?'hide':'show'
};

/* ---------------- ارجاع‌های DOM ---------------- */
var bottom=q1('nav.bottom'),navEl=bottom?q1('.nav',bottom):null;
if(!bottom||!navEl) return;

var LABELS={};
qa('button',navEl).forEach(function(b){
 var id=b.dataset?b.dataset.go:'';
 if(!id) return;
 var c=b.cloneNode(true),ic=q1('.ico',c);
 if(ic) ic.parentNode.removeChild(ic);
 LABELS[id]=String(c.textContent||'').replace(/\s+/g,' ').trim()||id;
});
function labelOf(id){return LABELS[id]||id}

var wrapEl=document.createElement('div');
wrapEl.className='dockWrap';
bottom.insertBefore(wrapEl,navEl);
wrapEl.appendChild(navEl);
var fadeL=document.createElement('div'),fadeR=document.createElement('div');
fadeL.className='v280fade l'; fadeR.className='v280fade r';
var arrL=document.createElement('button'),arrR=document.createElement('button');
arrL.type='button'; arrL.className='v280arrow l'; arrL.setAttribute('aria-label','بخش‌های بعدی');
arrL.innerHTML='<svg viewBox="0 0 24 24"><path d="m14 6-6 6 6 6"/></svg>';
arrR.type='button'; arrR.className='v280arrow r'; arrR.setAttribute('aria-label','بخش‌های قبلی');
arrR.innerHTML='<svg viewBox="0 0 24 24"><path d="m10 6 6 6-6 6"/></svg>';
var moreBtn=document.createElement('button');
moreBtn.type='button'; moreBtn.className='navMore';
moreBtn.innerHTML='<span class="ico">'+MORE_SVG+'</span><span class="lb">بیشتر</span>';
moreBtn.style.display='none';
wrapEl.insertBefore(fadeL,wrapEl.firstChild);
wrapEl.insertBefore(arrL,wrapEl.firstChild);
wrapEl.insertBefore(arrR,wrapEl.firstChild);
wrapEl.insertBefore(fadeR,wrapEl.firstChild);
wrapEl.appendChild(moreBtn);

/* ---------------- شیت و مودال ---------------- */
var holder=document.createElement('div');
holder.innerHTML=
 '<div class="v280sheetWrap" id="v280SheetWrap"><div class="v280shade" data-v280-close="1"></div><div class="v280sheet">'
+'<div class="v280sheetHead"><div><b>دسترسی سریع</b><small>بقیهٔ بخش‌هایی که به آن‌ها دسترسی داری</small></div>'
+'<button type="button" class="v280sheetClose" data-v280-close="1">✕</button></div><div class="v280sheetGrid" id="v280SheetGrid"></div></div></div>'
+'<div class="v280pickWrap" id="v280PickWrap"><div class="v280shade" data-v280-close="1"></div><div class="v280sheet">'
+'<div class="v280sheetHead"><div><b id="v280PickTitle">منوی اصلی را خودت انتخاب کن</b><small id="v280PickSub"></small></div>'
+'<button type="button" class="v280sheetClose" data-v280-close="1">✕</button></div>'
+'<div class="v280pickList" id="v280PickList"></div>'
+'<div class="v280pickFoot"><span class="cnt" id="v280PickCount"></span>'
+'<button type="button" class="v280pickCancel" id="v280PickCancel" data-v280-close="1">بعداً</button>'
+'<button type="button" class="v280pickSave" id="v280PickSave" disabled>ذخیره</button></div></div></div>';
while(holder.firstChild) document.body.appendChild(holder.firstChild);
var sheetWrap=q1('#v280SheetWrap'),sheetGrid=q1('#v280SheetGrid');
var pickWrap=q1('#v280PickWrap'),pickList=q1('#v280PickList'),pickTitle=q1('#v280PickTitle'),pickSub=q1('#v280PickSub'),pickCount=q1('#v280PickCount'),pickSave=q1('#v280PickSave');

/* ---------------- دسترسی‌ها و انتخاب ---------------- */
function buttons(){return qa('button',navEl)}
function accessibleIds(){
 return buttons().filter(function(b){return !b.classList.contains('hidden')})
   .map(function(b){return b.dataset.go}).filter(function(id){return !!ICONS[id]});
}
function pickValid(){var acc=accessibleIds();return S.main.length===MAIN_SLOTS&&S.main.every(function(id){return acc.indexOf(id)>-1})}
function mainIds(){
 var acc=accessibleIds();
 if(acc.length<=4) return acc.slice();
 if(pickValid()) return S.main.filter(function(id){return acc.indexOf(id)>-1}).slice(0,MAIN_SLOTS);
 return acc.slice(0,MAIN_SLOTS);
}
function dockIds(){return S.menu==='dock8'?accessibleIds():mainIds()}
function moreIds(){if(S.menu!=='dock4')return [];var shown=dockIds();return accessibleIds().filter(function(id){return shown.indexOf(id)<0})}
function activePageId(){var el=document.querySelector('.page.active');if(!el||!el.id)return '';var m=String(el.id).match(/^page(.+)$/);return m?(m[1].charAt(0).toLowerCase()+m[1].slice(1)):''}

/* ---------------- شمارنده‌ها (از دادهٔ خود اپ) ---------------- */
function pos(n){return typeof n==='number'&&isFinite(n)&&n>0?n:0}
function nTodayTx(){
 try{
  var k=dateKey(today());
  return pos(txs.filter(function(t){return t&&dateKey(t.date)===k}).length);
 }catch(_){return 0}
}
function nPendingPricing(){
 try{
  var n=0;
  txs.forEach(function(t){
   var b=[];try{b=pricingBatchesFor(t)||[]}catch(_){b=[]}
   b.forEach(function(x){if(x&&!(x.pricingApproved||x.documentApproved))n++});
  });
  return pos(n);
 }catch(_){return 0}
}
function nOpenProc(){
 try{
  var a=(Array.isArray(procurement)?procurement:[]).filter(function(r){return r&&r.approvalStatus==='pending'}).length;
  var b=(Array.isArray(quotes)?quotes:[]).filter(function(q){return q&&q.status!=='done'}).length;
  return pos(a+b);
 }catch(_){return 0}
}
function nInTransit(){
 try{
  var n=0;
  (Array.isArray(procurement)?procurement:[]).forEach(function(r){
   if(!r||r.approvalStatus!=='approved')return;
   (r.items||[]).forEach(function(it){if(it&&it.status==='bought'&&it.deliveryDate&&!it.warehouseReceived)n++});
  });
  return pos(n);
 }catch(_){return 0}
}
var COUNTERS={add:nTodayTx,pricing:nPendingPricing,procurement:nOpenProc,warehouse:nInTransit};
function badgeText(id){
 var n=0;try{n=COUNTERS[id]?COUNTERS[id]():0}catch(_){n=0}
 if(!n)return '';
 try{return fa(n)}catch(_){}
 return String(n);
}

/* ---------------- رنگ‌آمیزی آیکون‌ها و نشان‌ها ---------------- */
var paintSig='';
function paintIcons(){
 var s=S.icon+'|'+S.counters+'|'+buttons().map(function(b){return b.dataset.go+':'+(S.counters==='show'?badgeText(b.dataset.go):'')}).join(',');
 if(s===paintSig)return; paintSig=s;
 buttons().forEach(function(b){
  var id=b.dataset.go;if(!ICONS[id])return;
  var ico=q1('.ico',b);if(!ico)return;
  var bd=(S.counters==='show')?badgeText(id):'';
  ico.innerHTML=svgFor(id,S.icon)+(bd?'<span class="v280badge">'+bd+'</span>':'');
 });
}

/* ---------------- اسکرول کپسول ---------------- */
var SL_NEG=true,slReady=false;
function initScrollMode(){
 if(slReady)return;
 if(navEl.scrollWidth-navEl.clientWidth<=1)return;   /* هنوز اسکرول‌پذیر نیست (مثلاً پیش از ورود) */
 var keep=navEl.scrollLeft;
 try{navEl.scrollLeft=-1}catch(_){}
 SL_NEG=navEl.scrollLeft<0;
 try{navEl.scrollLeft=keep}catch(_){}
 slReady=true;
}
function slMax(){return Math.max(0,navEl.scrollWidth-navEl.clientWidth)}
function slPos(){initScrollMode();return SL_NEG?Math.abs(navEl.scrollLeft):navEl.scrollLeft}
function slSet(v){initScrollMode();v=Math.max(0,Math.min(slMax(),v));try{navEl.scrollLeft=SL_NEG?-v:v}catch(_){}}
function updateArrows(){
 if(!wrapEl.classList.contains('navScroll'))return;
 var max=slMax(),p=slPos(),s=p<=2,e=p>=max-2;
 arrR.classList.toggle('off',s);arrL.classList.toggle('off',e);
 fadeR.style.opacity=s?0:1;fadeL.style.opacity=e?0:1;
}
function animateScroll(to){
 initScrollMode();
 var from=slPos(),target=Math.max(0,Math.min(slMax(),to)),t0=null,dur=240;
 (function step(ts){if(t0===null)t0=ts;var p=Math.min(1,(ts-t0)/dur);slSet(from+(target-from)*p);updateArrows();if(p<1)requestAnimationFrame(step)})(performance.now());
}
function stepItems(dir){animateScroll(slPos()+dir*68)}
function nudge(delta){initScrollMode();slSet(slPos()+delta);updateArrows()}

/* ---------------- چیدمان منو ---------------- */
function markMore(){
 var cur=activePageId(),on=false;
 if(S.menu==='dock4'&&accessibleIds().length>4){on=dockIds().indexOf(cur)<0&&accessibleIds().indexOf(cur)>-1}
 moreBtn.classList.toggle('active',on);
}
function layout(withPersonalize){
 var acc=accessibleIds();
 var scroll=(S.menu==='dock8')&&acc.length>4;
 navEl.classList.toggle('v280scroll',scroll);
 wrapEl.classList.toggle('navScroll',scroll);
 wrapEl.style.display=acc.length?'':'none';
 var eqMore=(S.menu==='dock4')&&acc.length>4;
 wrapEl.classList.toggle('v280eq',eqMore);
 buttons().forEach(function(b){b.style.order='';b.classList.remove('v280off')});
 if(S.menu==='dock4'){
  var main=mainIds();
  buttons().forEach(function(b){
   var i=main.indexOf(b.dataset.go);
   if(i>-1){b.style.order=String(i)}
   else if(!b.classList.contains('hidden')){b.classList.add('v280off')}
  });
  var hasMore=acc.length>4;
  moreBtn.style.display=hasMore?'':'none';
  if(hasMore)moreBtn.style.order=String(main.length);
 }else{
  moreBtn.style.display='none';
 }
 paintIcons();
 requestAnimationFrame(updateArrows);
 markMore();
 if(withPersonalize!==false) renderPersonalize();
}

/* ---------------- شیت «بیشتر» ---------------- */
function renderSheet(){
 var ids=moreIds(),cur=activePageId();
 sheetGrid.innerHTML=ids.length?ids.map(function(id){
  return '<button type="button" data-v280go="'+id+'" class="'+(id===cur?'on':'')+'">'+svgFor(id,S.icon)+'<span>'+labelOf(id)+'</span></button>';
 }).join(''):'<div class="v280sheetEmpty">بخش دیگری در «بیشتر» نیست.</div>';
}
function openSheet(){renderSheet();sheetWrap.classList.add('on')}
function closeSheet(){sheetWrap.classList.remove('on')}
function closePicker(){pickWrap.classList.remove('on')}

/* ---------------- مودال انتخاب منوی اصلی ---------------- */
function openPicker(auto){
 var acc=accessibleIds();
 pickTitle.textContent=auto?'منوی اصلی را خودت انتخاب کن':'تغییر آیتم‌های منوی اصلی';
 pickSub.textContent='شما '+acc.length+' بخش در دسترس دارید. '+MAIN_SLOTS+' بخش پرکاربرد را برای منوی اصلی انتخاب کنید؛ بقیه در «بیشتر» می‌مانند.';
 renderPickList();
 pickWrap.classList.add('on');
}
function renderPickList(){
 var acc=accessibleIds();
 var sel=pickValid()?S.main.slice():S.main.filter(function(id){return acc.indexOf(id)>-1});
 pickList.innerHTML=acc.map(function(id){
  var at=sel.indexOf(id),on=at>-1,dim=!on&&sel.length>=MAIN_SLOTS;
  return '<button type="button" class="v280pickRow'+(on?' sel':'')+(dim?' dim':'')+'" data-v280pick="'+id+'">'
   +'<span class="pi">'+svgFor(id,S.icon)+'</span>'
   +'<span class="pn">'+labelOf(id)+'<small>'+(on?'در منوی اصلی':'می‌رود داخل «بیشتر»')+'</small></span>'
   +'<span class="ord">'+(on?at+1:'')+'</span></button>';
 }).join('');
 pickCount.textContent=sel.length+' از '+MAIN_SLOTS+' انتخاب شده';
 pickSave.disabled=sel.length!==MAIN_SLOTS;
}

/* ---------------- زیربخش «نمایش منو» در پنل شخصی‌سازی ---------------- */
var displayAcc=null,menuChoices=null,iconChoices=null,countChoices=null,explainEl=null,mainRow=null,mainList=null;
function injectPersonalize(){
 var inner=q1('#personalizeBody .personalizeInner')||q1('#personalizeBody');
 if(!inner||q1('#v280DisplayAcc'))return;
 var box=document.createElement('div');
 box.className='v280subAcc';box.id='v280DisplayAcc';
 box.innerHTML=
  '<button type="button" class="v280subHead" id="v280DisplayToggle" aria-expanded="false"><span>نمایش منو</span>'
 +'<svg viewBox="0 0 24 24"><path d="m6 9 6 6 6-6"/></svg></button>'
 +'<div class="v280subBody" id="v280DisplayBody"><div class="v280subInner">'
 +'<div class="personalizeOption"><div class="personalizeOptionTitle">سبک منو</div>'
 +'<div class="personalizeChoices" role="group" aria-label="سبک منو" id="v280MenuChoices"></div></div>'
 +'<div class="v280explain" id="v280MenuExplain"></div>'
 +'<div class="personalizeOption"><div class="personalizeOptionTitle">سبک آیکون</div>'
 +'<div class="personalizeChoices" role="group" aria-label="سبک آیکون" id="v280IconChoices"></div></div>'
 +'<div class="personalizeOption"><div class="personalizeOptionTitle">شمارنده‌ها</div>'
 +'<div class="personalizeChoices" role="group" aria-label="شمارنده‌ها" id="v280CountChoices"></div></div>'
 +'<div class="v280mainRow hidden" id="v280MainRow"><span>آیتم‌های منوی اصلی: <b id="v280MainList">—</b></span>'
 +'<button type="button" id="v280ChangeMain">تغییر</button></div>'
 +'</div></div>';
 inner.appendChild(box);
 displayAcc=q1('#v280DisplayAcc');menuChoices=q1('#v280MenuChoices');iconChoices=q1('#v280IconChoices');
 countChoices=q1('#v280CountChoices');explainEl=q1('#v280MenuExplain');mainRow=q1('#v280MainRow');mainList=q1('#v280MainList');
 q1('#v280DisplayToggle').addEventListener('click',function(){
  var open=!displayAcc.classList.contains('open');
  displayAcc.classList.toggle('open',open);
  this.setAttribute('aria-expanded',open?'true':'false');
  if(open)layout();
 });
 menuChoices.addEventListener('click',function(e){
  var b=e.target.closest('[data-v280menu]');if(!b)return;
  S.menu=b.getAttribute('data-v280menu');lsSet(K_MENU,S.menu);
  layout();
  if(S.menu==='dock4'&&accessibleIds().length>4&&!pickValid())openPicker(true);
 });
 iconChoices.addEventListener('click',function(e){
  var b=e.target.closest('[data-v280icon]');if(!b)return;
  S.icon=b.getAttribute('data-v280icon');lsSet(K_ICON,S.icon);
  layout();
 });
 countChoices.addEventListener('click',function(e){
  var b=e.target.closest('[data-v280cnt]');if(!b)return;
  S.counters=b.getAttribute('data-v280cnt');lsSet(K_CNT,S.counters);
  layout();
 });
 q1('#v280ChangeMain').addEventListener('click',function(){openPicker(false)});
}
function renderPersonalize(){
 if(!menuChoices)return;
 var n=accessibleIds().length;
 menuChoices.innerHTML=
  '<button type="button" data-v280menu="dock8" class="'+(S.menu==='dock8'?'active':'')+'">اسکرولی</button>'
 +'<button type="button" data-v280menu="dock4" class="'+(S.menu==='dock4'?'active':'')+'">3 + بیشتر</button>';
 iconChoices.innerHTML=[['solid','توپر'],['duo','دو تُن'],['line','خطی']].map(function(p){
  return '<button type="button" data-v280icon="'+p[0]+'" class="'+(S.icon===p[0]?'active':'')+'">'+svgFor('home',p[0])+'<span>'+p[1]+'</span></button>';
 }).join('');
 countChoices.innerHTML=
  '<button type="button" data-v280cnt="show" class="'+(S.counters==='show'?'active':'')+'">نمایش</button>'
 +'<button type="button" data-v280cnt="hide" class="'+(S.counters==='hide'?'active':'')+'">مخفی</button>';
 var ex;
 if(S.menu==='dock8'){
  ex=n>4?('این کاربر به '+n+' بخش دسترسی دارد؛ همهٔ '+n+' بخش داخل کپسول شناور می‌آید و با کشیدن یا فلش‌ها دیده می‌شود.')
        :('این کاربر به '+n+' بخش دسترسی دارد؛ همهٔ آن‌ها بدون اسکرول در کپسول جا می‌شوند.');
 }else{
  ex=n>4?('این کاربر به '+n+' بخش دسترسی دارد؛ انتخاب در دست خودش است: '+MAIN_SLOTS+' بخش در منوی اصلی و '+moreIds().length+' بخش در «بیشتر».')
        :('این کاربر فقط '+n+' بخش دارد (4 یا کمتر)؛ همهٔ آن‌ها بدون دکمهٔ «بیشتر» نمایش داده می‌شوند.');
 }
 explainEl.textContent=ex;
 var showRow=S.menu==='dock4'&&n>4;
 mainRow.classList.toggle('hidden',!showRow);
 if(showRow)mainList.textContent=mainIds().map(labelOf).join('، ');
}

/* ---------------- رویدادها ---------------- */
moreBtn.addEventListener('click',function(){openSheet()});
document.addEventListener('click',function(e){
 var t=e.target;
 if(!t||!t.closest)return;
 if(t.closest('[data-v280-close]')){
  var w=t.closest('.v280sheetWrap,.v280pickWrap');
  if(w)w.classList.remove('on');
  return;
 }
 var g=t.closest('[data-v280go]');
 if(g){closeSheet();try{go(g.getAttribute('data-v280go'))}catch(_){}}
},true);
pickList.addEventListener('click',function(e){
 var row=e.target.closest('[data-v280pick]');if(!row)return;
 var id=row.getAttribute('data-v280pick');
 var acc=accessibleIds();
 var sel=pickValid()?S.main.slice():S.main.filter(function(x){return acc.indexOf(x)>-1});
 var at=sel.indexOf(id);
 if(at>-1)sel.splice(at,1);
 else{if(sel.length>=MAIN_SLOTS)return;sel.push(id)}
 S.main=sel;renderPickList();
});
pickSave.addEventListener('click',function(){
 if(!pickValid())return;
 lsSet(K_MAIN,JSON.stringify(S.main.slice(0,MAIN_SLOTS)));
 closePicker();layout();
});
arrL.addEventListener('click',function(){stepItems(1)});
arrR.addEventListener('click',function(){stepItems(-1)});
navEl.addEventListener('scroll',updateArrows,{passive:true});
(function(){
 var down=false,startX=0,startPos=0,moved=0;
 navEl.addEventListener('pointerdown',function(e){
  if(!navEl.classList.contains('v280scroll'))return;
  if(e.pointerType!=='mouse'||e.button!==0)return;
  initScrollMode();down=true;moved=0;startX=e.clientX;startPos=slPos();
  window.addEventListener('pointermove',onMove);window.addEventListener('pointerup',onUp);
 });
 function onMove(e){
  if(!down)return;
  var dx=e.clientX-startX;moved=Math.max(moved,Math.abs(dx));
  if(moved<4)return;
  navEl.classList.add('v280grabbing');
  if(e.cancelable)e.preventDefault();
  slSet(startPos-dx);updateArrows();
 }
 function onUp(){
  if(!down)return;down=false;navEl.classList.remove('v280grabbing');
  window.removeEventListener('pointermove',onMove);window.removeEventListener('pointerup',onUp);
 }
 navEl.addEventListener('wheel',function(e){
  if(!navEl.classList.contains('v280scroll'))return;
  if(Math.abs(e.deltaY)<=Math.abs(e.deltaX))return;
  e.preventDefault();nudge(e.deltaY);
 },{passive:false});
})();
window.addEventListener('resize',function(){requestAnimationFrame(updateArrows)});

/* ---------------- اتصال به منطق اپ ---------------- */
try{
 var _ap=applyPermissions;
 applyPermissions=function(){var r=_ap.apply(this,arguments);try{layout()}catch(_){}return r};
}catch(_){}
try{
 var _g=go;
 go=function(page){var r=_g.apply(this,arguments);try{closeSheet();layout(false)}catch(_){}return r};
}catch(_){}
try{
 var _ra=renderAll;
 renderAll=function(){var r=_ra.apply(this,arguments);try{layout(false)}catch(_){}return r};
}catch(_){}

/* ---------------- شروع ---------------- */
function v280boot(){
 try{injectPersonalize()}catch(_){}
 try{S.main=S.main.filter(function(id){return accessibleIds().indexOf(id)>-1})}catch(_){}
 try{layout()}catch(_){}
}
v280boot();
if(document.readyState==='loading') document.addEventListener('DOMContentLoaded',v280boot,{once:true});
})();

/* ===================== v283 — پرداخت خرید از بدهی اشخاص بدهکار ===================== */
function txDebtTotal(x){var a=x&&x.debtOffsets;if(!Array.isArray(a))return 0;var s=0;for(var i=0;i<a.length;i++)s+=Math.max(0,Number(a[i]&&a[i].amount)||0);return s}
(function(){
 'use strict';
 var DEBT='debt';
 function el(id){return document.getElementById(id)}
 function pplApi(){return window.__samanPplApi||null}
 function pplReady(){var a=pplApi();return !!(a&&typeof a.balance==='function'&&typeof a.arr==='function')}
 function ensureOption(sel){if(!sel)return;for(var i=0;i<sel.options.length;i++){if(sel.options[i].value===DEBT)return}var o=document.createElement('option');o.value=DEBT;o.textContent='بدهی اشخاص';sel.appendChild(o)}
 function officialOn(){var c=el('txOfficialInvoice');return !!(c&&c.checked)}
 function psv(id){var s=el(id);return s?s.value:''}
 function anyDebt(){return psv('purchaseSource')===DEBT||psv('purchasePart1Source')===DEBT||psv('purchasePart2Source')===DEBT}
 function editingTx(){if(editingId===undefined||editingId===null)return null;return txs.find(function(z){return String(z.id)===String(editingId)})||null}
 function personDebtCap(pid){
  if(!pplReady())return 0;
  var a=pplApi(),p=a.byId?a.byId(pid):null;if(!p)return 0;
  var bal=0;try{bal=Number(a.balance(p))||0}catch(_){return 0}
  var cap=bal<-0.000001?(-bal):0;
  var t=editingTx();
  if(t&&Array.isArray(t.debtOffsets)){t.debtOffsets.forEach(function(o){if(String(o&&o.personId)===String(pid))cap+=Math.max(0,Number(o.amount)||0)})}
  return Math.max(0,Math.round(cap));
 }
 function selectedUses(){
  var wrap=el('purchaseDebtOptions');if(!wrap)return [];
  var out=[];
  Array.prototype.forEach.call(wrap.querySelectorAll('[data-purchase-debt-amount]'),function(inp){
   var pid=String(inp.getAttribute('data-purchase-debt-amount'));
   var amt=toRial(inp.value);
   if(amt>0){var p=(pplReady()&&pplApi().byId)?pplApi().byId(pid):null;out.push({personId:pid,personName:p?String(p.name||''):'',amount:Math.round(amt)})}
  });
  return out;
 }
 function usesTotal(){return selectedUses().reduce(function(a,x){return a+x.amount},0)}
 function updateTotal(){var t=el('purchaseDebtTotal');if(t)t.textContent='جمع پرداخت از بدهی: '+money(usesTotal())+' '+currencyUnit()}
 function renderOptions(){
  var wrap=el('purchaseDebtOptions');if(!wrap)return;
  var existing={};
  if(wrap.getAttribute('data-rendered')==='1'){
   Array.prototype.forEach.call(wrap.querySelectorAll('[data-purchase-debt-amount]'),function(inp){existing[String(inp.getAttribute('data-purchase-debt-amount'))]=toRial(inp.value)});
  }else{
   var t=editingTx();
   if(t&&Array.isArray(t.debtOffsets))t.debtOffsets.forEach(function(o){existing[String(o.personId)]=Math.max(0,Number(o.amount)||0)});
  }
  var list=[];
  if(pplReady()){var a=pplApi();list=a.arr().filter(function(p){return Number(a.balance(p))<-0.000001})}
  Object.keys(existing).forEach(function(pid){if(!list.some(function(p){return String(p.id)===String(pid)})){var p=(pplReady()&&pplApi().byId)?pplApi().byId(pid):null;if(p)list.push(p)}});
  if(!list.length){wrap.innerHTML='<div class="fundMeta">شخص بدهکاری برای انتخاب وجود ندارد.</div>';wrap.setAttribute('data-rendered','1');updateTotal();return}
  wrap.innerHTML=list.map(function(p){
   var pid=String(p.id),cap=personDebtCap(pid),own=existing[pid];
   var val=(own!=null)?Math.max(0,(cap>0?Math.min(own,cap):own)):0;
   return '<div class="purchaseFundRow"><div class="purchaseFundInfo" title="'+esc(p.name||'')+'"><span class="purchaseFundDriver">'+esc(p.name||'بدون نام')+(p.type?(' · '+esc(p.type)):'')+'</span><span class="purchaseFundBalance">بدهی: '+money(cap)+' ریال</span></div><input class="finput moneyInput" inputmode="numeric" data-purchase-debt-amount="'+esc(pid)+'" data-debt-max="'+moneyInputValue(cap)+'" value="'+(val?fa(moneyInputValue(val)):'')+'" placeholder="مبلغ" aria-label="پرداخت از بدهی '+esc(p.name||'')+'"></div>';
  }).join('');
  wrap.setAttribute('data-rendered','1');
  Array.prototype.forEach.call(wrap.querySelectorAll('.moneyInput'),function(inp){
   inp.addEventListener('input',function(){var max=Number(inp.getAttribute('data-debt-max'))||0;if(num(inp.value)>max){inp.value=String(max);alert('مبلغ نمی‌تواند از بدهی این شخص بیشتر باشد.')}try{formatMoneyInput(inp)}catch(_){}updateTotal()});
   inp.addEventListener('change',updateTotal);
  });
  updateTotal();
 }
 function sync(){
  ensureOption(el('purchaseSource'));ensureOption(el('purchasePart1Source'));ensureOption(el('purchasePart2Source'));
  var box=el('purchaseDebtSourceBox');if(!box)return;
  var on=anyDebt()&&!officialOn();
  box.classList.toggle('hidden',!on);
  if(on)renderOptions();
 }
 function clearPanel(){var wrap=el('purchaseDebtOptions');if(wrap){wrap.innerHTML='';wrap.removeAttribute('data-rendered')}updateTotal()}
 function expectedInfo(){
  var src=psv('purchaseSource');
  var p=toRial(el('txPurchase')?el('txPurchase').value:'');
  var poolAmt=(typeof v253ActivePurchasePoolAmount==='function')?v253ActivePurchasePoolAmount():0;
  if(src===DEBT)return {want:true,expected:p,mixed:'',other:'',pool:poolAmt};
  if(src==='mixed'){
   var s1=psv('purchasePart1Source'),s2=psv('purchasePart2Source');
   if(s1===DEBT||s2===DEBT){
    if(s1===DEBT&&s2===DEBT)return {error:'در حالت ترکیبی فقط یک بخش می‌تواند «بدهی اشخاص» باشد.'};
    var part=s1===DEBT?'part1':'part2';
    var other=s1===DEBT?s2:s1;
    var fid=s1===DEBT?'purchaseCash':'purchaseDriver';
    var amt=toRial(el(fid)?el(fid).value:'');
    return {want:true,expected:amt,mixed:part,other:other,pool:poolAmt};
   }
  }
  return {want:false,expected:0,mixed:'',other:'',pool:0};
 }
 function guard(){
  if(typeof mode==='undefined'||mode!=='purchase')return {ok:true,want:false};
  if(officialOn()||driverEditLock)return {ok:true,want:false};
  var info=expectedInfo();
  if(info.error){alert(info.error);return {ok:false}}
  if(!info.want)return {ok:true,want:false};
  if(!(info.expected>0))return {ok:true,want:false};
  if(info.pool>0){alert('امکان ترکیب «سبد تخفیفات» با «پرداخت از بدهی اشخاص» نیست؛ مبلغ سبد را صفر کن.');return {ok:false}}
  if(personPurchaseFormOn()){alert('برای پرداخت از بدهی اشخاص، فیلد «شخص» خرید باید خالی باشد.');return {ok:false}}
  if(purchaseBasketToggleOn()){alert('برای پرداخت از بدهی اشخاص، گزینهٔ «تعهد روزهای بعد» را خاموش کن.');return {ok:false}}
  if(info.mixed&&info.other==='driver'){alert('در حالت ترکیبی، اگر یک بخش «بدهی اشخاص» است، بخش دیگر باید «تنخواه» باشد.');return {ok:false}}
  var fundTotal=0;try{fundTotal=selectedPurchaseFundUses().reduce(function(a,x){return a+Math.max(0,Number(x.amount)||0)},0)}catch(_){}
  if(fundTotal>0.000001){alert('برای پرداخت از بدهی اشخاص، مصرف «واریزی‌های صندوق» را صفر کن.');return {ok:false}}
  var uses=selectedUses(),tot=uses.reduce(function(a,x){return a+x.amount},0);
  if(!uses.length){alert('برای پرداخت از بدهی، حداقل یک شخص بدهکار را انتخاب کن.');return {ok:false}}
  if(Math.abs(tot-info.expected)>0.5){alert('جمع مبالغ «بدهی اشخاص» باید دقیقاً برابر '+money(info.expected)+' '+currencyUnit()+' باشد (اکنون '+money(tot)+').');return {ok:false}}
  for(var i=0;i<uses.length;i++){var cap=personDebtCap(uses[i].personId);if(uses[i].amount>cap+0.5){alert('مبلغ پرداخت از بدهی «'+(uses[i].personName||'')+'» از بدهی فعلی او ('+money(cap)+' '+currencyUnit()+') بیشتر است.');return {ok:false}}}
  return {ok:true,want:true,mixed:info.mixed,uses:uses};
 }
 function attachAfterSave(beforeLen,editId,beforeRef,res){
  var target=null;
  if(editId!==undefined&&editId!==null){var t=txs.find(function(z){return String(z.id)===String(editId)});if(t&&t!==beforeRef)target=t}
  else if(txs.length>beforeLen)target=txs[txs.length-1];
  if(!target||target.deposit||isWithdrawTx(target))return false;
  target.debtOffsets=(res.uses||[]).filter(function(u){return u.amount>0});
  if(res.mixed)target.debtMixedPart=res.mixed;else delete target.debtMixedPart;
  try{save(TXK,txs)}catch(_){}
  try{renderAll()}catch(_){}
  try{if(window.__samanPplApi&&typeof window.__samanPplApi.refresh==='function')window.__samanPplApi.refresh()}catch(_){}
  return true;
 }
 var _origSave=el('saveBtn')?el('saveBtn').onclick:null;
 if(el('saveBtn'))el('saveBtn').onclick=function(){
  var res={ok:true,want:false};
  try{res=guard()}catch(e){console.warn('v283 guard failed',e);res={ok:true,want:false}}
  if(!res.ok)return;
  var beforeLen=txs.length,editId=(editingId===undefined?null:editingId),beforeRef=(editId!==null)?(txs.find(function(z){return String(z.id)===String(editId)})||null):null;
  var r=_origSave?_origSave.apply(this,arguments):undefined;
  var saved=false;
  try{if(res.want)saved=attachAfterSave(beforeLen,editId,beforeRef,res)}catch(e){console.warn('v283 attach failed',e)}
  try{if(saved)clearPanel();sync()}catch(_){}
  return r;
 };
 var _origReset=resetForm;
 resetForm=function(){var r=_origReset.apply(this,arguments);try{clearPanel();sync()}catch(_){}return r};
 var _origEdit=editTx;
 editTx=function(id){
  var r=_origEdit.apply(this,arguments);
  try{
   ensureOption(el('purchaseSource'));ensureOption(el('purchasePart1Source'));ensureOption(el('purchasePart2Source'));
   var x=(Array.isArray(txs)?txs:[]).find(function(z){return String(z.id)===String(id)});
   if(x&&!x.deposit&&!isWithdrawTx(x)&&Array.isArray(x.debtOffsets)&&x.debtOffsets.length&&x.purchaseSource==='mixed'&&x.debtMixedPart){
    var debtSum=txDebtTotal(x),purchase=Math.max(0,Number(x.purchase)||0),rest=Math.max(0,purchase-debtSum);
    if(x.debtMixedPart==='part1'){if(el('purchaseCash'))el('purchaseCash').value=debtSum?money(debtSum):'';if(el('purchasePart1Source'))el('purchasePart1Source').value='debt';if(el('purchaseDriver'))el('purchaseDriver').value=rest?money(rest):'';if(el('purchasePart2Source'))el('purchasePart2Source').value='cashbox'}
    else{if(el('purchaseDriver'))el('purchaseDriver').value=debtSum?money(debtSum):'';if(el('purchasePart2Source'))el('purchasePart2Source').value='debt';if(el('purchaseCash'))el('purchaseCash').value=rest?money(rest):'';if(el('purchasePart1Source'))el('purchasePart1Source').value='cashbox'}
   }
   var wrap=el('purchaseDebtOptions');if(wrap)wrap.removeAttribute('data-rendered');
   sync();
  }catch(e){console.warn('v283 edit prefill failed',e)}
  return r;
 };
 var _origDetail=sourceDetailHtml;
 sourceDetailHtml=function(x){
  var h=_origDetail.apply(this,arguments);
  try{
   if(x&&!x.deposit&&!isWithdrawTx(x)&&!x.officialInvoice){
    var offs=Array.isArray(x.debtOffsets)?x.debtOffsets.filter(function(o){return Number(o&&o.amount)>0}):[];
    if(offs.length){var block='<div><span>پرداخت از بدهی اشخاص</span><b>'+offs.map(function(o){return esc(String(o.personName||'')+' · '+money(Number(o.amount)||0)+' ریال')}).join('<br>')+'</b><small>با این مقدار، بدهی این اشخاص کاهش یافته است.</small></div>';var idx=h.lastIndexOf('</div>');if(idx>=0)h=h.slice(0,idx)+block+h.slice(idx)}
   }
  }catch(_){}
  return h;
 };
 ['purchaseSource','purchasePart1Source','purchasePart2Source','txOfficialInvoice'].forEach(function(id){var e=el(id);if(e){e.addEventListener('change',function(){try{sync()}catch(_){}});e.addEventListener('input',function(){try{sync()}catch(_){}})}});
 try{sync()}catch(_){}
})();

/* ===================== v285 — گزارش‌گیری واریزی‌های کارت رانندگان ===================== */
var FUND_REPORT_KIND_LABEL={purchase:'خرید',withdraw:'برداشت',cashbox:'تنخواه',return:'برگشت به صندوق'};
function fundReportEvents(){var out=[];(Array.isArray(driverFunds)?driverFunds:[]).forEach(function(f){if(!f)return;var name=String(f.desc||'واریزی کارت رانندگان'),ref=String(f.ref||'');(Array.isArray(f.allocations)?f.allocations:[]).forEach(function(a){if(!a)return;var amt=Math.max(0,Number(a.amount)||0);if(amt<=0)return;var kind=String(a.kind||'purchase');if(kind!=='purchase'&&kind!=='withdraw'&&kind!=='cashbox')kind='purchase';out.push({date:String(a.date||f.date||''),kind:kind,name:name,ref:ref,amount:amt})});var ret=fundReturned(f);if(ret>0)out.push({date:String(f.returnedAt||f.date||''),kind:'return',name:name,ref:ref,amount:ret})});return out}
function fundReportChecked(){var o={};['purchase','withdraw','cashbox','return'].forEach(function(k){var c=document.querySelector('[data-fund-report-kind="'+k+'"]');o[k]=!c||!!c.checked});return o}
function fundReportFiltered(){var kinds=fundReportChecked(),fromIn=document.getElementById('fundReportFrom'),toIn=document.getElementById('fundReportTo'),from=dateKey(fromIn?fromIn.value:''),to=dateKey(toIn?toIn.value:'');return fundReportEvents().filter(function(e){if(!kinds[e.kind])return false;var d=dateKey(e.date);if(from&&(!d||d<from))return false;if(to&&(!d||d>to))return false;return true}).sort(function(a,b){var da=dateKey(a.date),db=dateKey(b.date);if(da!==db)return db.localeCompare(da);return String(a.name).localeCompare(String(b.name))})}
function renderFundReport(){var box=document.getElementById('fundReportList');if(!box)return;var fromIn=document.getElementById('fundReportFrom'),toIn=document.getElementById('fundReportTo'),from=dateKey(fromIn?fromIn.value:''),to=dateKey(toIn?toIn.value:'');if(!from&&!to){box.innerHTML='';return}var evs=fundReportFiltered();if(!evs.length){box.innerHTML='<div class="fundReportEmpty">موردی در این بازه یافت نشد.</div>';return}var groups=[],cur=null;evs.forEach(function(e){var d=String(e.date||'—');if(!cur||cur.date!==d){cur={date:d,items:[],sum:0};groups.push(cur)}cur.items.push(e);cur.sum+=e.amount});var total=evs.reduce(function(a,e){return a+e.amount},0);var html=groups.map(function(g){return '<div class="fundReportGroup"><div class="fundReportDateRow"><span>'+esc(g.date)+'</span><b>'+money(g.sum)+' '+currencyUnit()+'</b></div>'+g.items.map(function(e){return '<div class="fundReportRow"><div class="fundReportRowMain"><span class="fundReportName">'+esc(e.name)+'</span><span class="fundReportTag k-'+e.kind+'">'+(FUND_REPORT_KIND_LABEL[e.kind]||'')+'</span></div><span class="fundReportAmt">'+money(e.amount)+'</span></div>'}).join('')+'</div>'}).join('');html+='<div class="fundReportTotal"><span>جمع کل بازه</span><b>'+money(total)+' '+currencyUnit()+'</b></div>';box.innerHTML=html}
var __frCrcTable=null;
function __frCrc32(u8){if(!__frCrcTable){__frCrcTable=new Uint32Array(256);for(var n=0;n<256;n++){var c=n;for(var k=0;k<8;k++)c=(c&1)?(0xEDB88320^(c>>>1)):(c>>>1);__frCrcTable[n]=c>>>0}}var x=0xFFFFFFFF;for(var i=0;i<u8.length;i++)x=(x>>>8)^__frCrcTable[(x^u8[i])&0xFF];return (x^0xFFFFFFFF)>>>0}
function __frZipStore(files){var parts=[],central=[],offset=0,now=new Date();var dosTime=((now.getHours()<<11)|(now.getMinutes()<<5)|(Math.floor(now.getSeconds()/2)))&0xFFFF;var dosDate=((((now.getFullYear()-1980)&0x7f)<<9)|(((now.getMonth()+1)&0x0f)<<5)|(now.getDate()&0x1f))&0xFFFF;files.forEach(function(f){var nb=f.nameBytes,data=f.data,crc=__frCrc32(data);var local=new Uint8Array(30+nb.length),dv=new DataView(local.buffer);dv.setUint32(0,0x04034b50,true);dv.setUint16(4,20,true);dv.setUint16(6,0x0800,true);dv.setUint16(8,0,true);dv.setUint16(10,dosTime,true);dv.setUint16(12,dosDate,true);dv.setUint32(14,crc,true);dv.setUint32(18,data.length,true);dv.setUint32(22,data.length,true);dv.setUint16(26,nb.length,true);dv.setUint16(28,0,true);local.set(nb,30);parts.push(local);parts.push(data);var cd=new Uint8Array(46+nb.length),cv=new DataView(cd.buffer);cv.setUint32(0,0x02014b50,true);cv.setUint16(4,20,true);cv.setUint16(6,20,true);cv.setUint16(8,0x0800,true);cv.setUint16(10,0,true);cv.setUint16(12,dosTime,true);cv.setUint16(14,dosDate,true);cv.setUint32(16,crc,true);cv.setUint32(20,data.length,true);cv.setUint32(24,data.length,true);cv.setUint16(28,nb.length,true);cv.setUint16(30,0,true);cv.setUint16(32,0,true);cv.setUint16(34,0,true);cv.setUint16(36,0,true);cv.setUint32(38,0,true);cv.setUint32(42,offset,true);cd.set(nb,46);central.push(cd);offset+=local.length+data.length});var cdSize=0;central.forEach(function(c){cdSize+=c.length});var end=new Uint8Array(22),ev=new DataView(end.buffer);ev.setUint32(0,0x06054b50,true);ev.setUint16(4,0,true);ev.setUint16(6,0,true);ev.setUint16(8,files.length,true);ev.setUint16(10,files.length,true);ev.setUint32(12,cdSize,true);ev.setUint32(16,offset,true);ev.setUint16(20,0,true);var all=parts.concat(central);all.push(end);var total=0;all.forEach(function(p){total+=p.length});var out=new Uint8Array(total),pos=0;all.forEach(function(p){out.set(p,pos);pos+=p.length});return out}
function __frXmlEsc(s){return String(s==null?'':s).replace(/[&<>"']/g,function(m){return ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&apos;'}[m])})}
function __frColName(i){var s='';i++;while(i>0){var r=(i-1)%26;s=String.fromCharCode(65+r)+s;i=Math.floor((i-1)/26)}return s}
function __frSheetXml(rows){var body=rows.map(function(row,ri){var cells=row.map(function(cell,ci){var ref=__frColName(ci)+(ri+1);if(cell&&typeof cell==='object'&&cell.n!=null&&cell.n!=='')return '<c r="'+ref+'"><v>'+Number(cell.n)+'</v></c>';var v=cell&&typeof cell==='object'?cell.t:cell;return '<c r="'+ref+'" t="inlineStr"><is><t xml:space="preserve">'+__frXmlEsc(v==null?'':v)+'</t></is></c>'}).join('');return '<row r="'+(ri+1)+'">'+cells+'</row>'}).join('');return '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetViews><sheetView rightToLeft="1" workbookViewId="0"/></sheetViews><sheetFormatPr defaultRowHeight="15"/><sheetData>'+body+'</sheetData></worksheet>'}
function __frXlsxBytes(rows){var enc=new TextEncoder();function e(s){return enc.encode(s)}var CT='<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/></Types>';var RELS='<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>';var WB='<?xml version="1.0" encoding="UTF-8" standalone="yes"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets><sheet name="گزارش" sheetId="1" r:id="rId1"/></sheets></workbook>';var WBRELS='<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>';var STYLES='<?xml version="1.0" encoding="UTF-8" standalone="yes"?><styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><fonts count="1"><font><sz val="11"/><name val="Calibri"/></font></fonts><fills count="1"><fill><patternFill patternType="none"/></fill></fills><borders count="1"><border/></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/></cellXfs></styleSheet>';var files=[{nameBytes:e('[Content_Types].xml'),data:e(CT)},{nameBytes:e('_rels/.rels'),data:e(RELS)},{nameBytes:e('xl/workbook.xml'),data:e(WB)},{nameBytes:e('xl/_rels/workbook.xml.rels'),data:e(WBRELS)},{nameBytes:e('xl/styles.xml'),data:e(STYLES)},{nameBytes:e('xl/worksheets/sheet1.xml'),data:e(__frSheetXml(rows))}];return __frZipStore(files)}
function exportFundReportXlsx(){var evs=fundReportFiltered();if(!evs.length){alert('برای خروجی، ابتدا بازهٔ تاریخ را انتخاب کنید.');return}var sorted=evs.slice().sort(function(a,b){var da=dateKey(a.date),db=dateKey(b.date);if(da!==db)return da.localeCompare(db);return String(a.name).localeCompare(String(b.name))});var rows=[['تاریخ','نام راننده','نوع','مبلغ ('+currencyUnit()+')']];sorted.forEach(function(e){rows.push([e.date||'',e.name,FUND_REPORT_KIND_LABEL[e.kind]||'',{n:e.amount}])});var total=sorted.reduce(function(a,e){return a+e.amount},0);rows.push(['','','جمع کل بازه',{n:total}]);var bytes=__frXlsxBytes(rows);var blob=new Blob([bytes],{type:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'});var url=URL.createObjectURL(blob);var a=document.createElement('a');a.href=url;a.download='گزارش-واریزی-رانندگان.xlsx';document.body.appendChild(a);a.click();a.remove();setTimeout(function(){URL.revokeObjectURL(url)},5000)}
(function(){
 var from=document.getElementById('fundReportFrom'),to=document.getElementById('fundReportTo');
 if(from){from.addEventListener('input',renderFundReport);from.addEventListener('click',function(){openJalaliPicker(from)})}
 if(to){to.addEventListener('input',renderFundReport);to.addEventListener('click',function(){openJalaliPicker(to)})}
 var fc=document.getElementById('fundReportFromCal'),tc=document.getElementById('fundReportToCal');
 if(fc)fc.addEventListener('click',function(e){e.preventDefault();openJalaliPicker(from)});
 if(tc)tc.addEventListener('click',function(e){e.preventDefault();openJalaliPicker(to)});
 Array.prototype.forEach.call(document.querySelectorAll('[data-fund-report-kind]'),function(c){c.addEventListener('change',renderFundReport)});
 var xb=document.getElementById('fundReportExcel');if(xb)xb.addEventListener('click',exportFundReportXlsx);
 var block=document.getElementById('fundReportBlock'),tg=document.getElementById('fundReportToggle');
 if(tg&&block)tg.addEventListener('click',function(){var open=block.classList.toggle('open');tg.setAttribute('aria-expanded',open?'true':'false')});
 renderFundReport();
})();

/* ================= v298: خروجی اکسل گردش حساب — ستون مانده دقیقاً برابر ماندهٔ اپ پس از هر تراکنش (balanceAt، ترتیب آرایهٔ txs) و ردیف‌های اشخاص بر پایهٔ ماندهٔ واقعی ================= */
/* ================= v287: حالت تجمیعی گردش حساب + خروجی اکسل ================= */
(function(){
 var AGG_KEY='saman_ledger_agg_v1';
 var aggMode=false;
 try{aggMode=(localStorage.getItem(AGG_KEY)==='1')}catch(_e){}
 var origTypeOpts=null;

 function lat(v){return String(v==null?'':v).replace(/[۰-۹]/g,function(d){return String('۰۱۲۳۴۵۶۷۸۹'.indexOf(d))}).replace(/[٠-٩]/g,function(d){return String('٠١٢٣٤٥٦٧٨٩'.indexOf(d))})}
 function jdateDisplay(v){var s=String(v==null?'':v).trim();if(/^\d{8}$/.test(s))return s.slice(0,4)+'/'+s.slice(4,6)+'/'+s.slice(6,8);return s}

 /* ---------- وضعیت واریزی‌های مصرف‌شده ---------- */
 function fundConsumedStatus(f){
  var allocs=(Array.isArray(f&&f.allocations)?f.allocations:[]).filter(function(a){return a&&Number(a.amount)>0});
  if(!allocs.length)return 'مصرف‌شده';
  function k(a){return String(a.kind||'')}
  var hasPurchase=allocs.some(function(a){return k(a)==='purchase'});
  var hasWithdraw=allocs.some(function(a){return k(a)==='withdraw'});
  var hasCash=allocs.some(function(a){return k(a)==='cashbox'});
  if(hasCash&&!hasPurchase&&!hasWithdraw)return 'واریز به تنخواه';
  var parts=[];
  if(hasPurchase)parts.push('خرید');
  if(hasWithdraw)parts.push('برداشت');
  if(hasCash)parts.push('تنخواه');
  if(!parts.length)return 'مصرف‌شده';
  return 'مصرف در '+parts.join(' و ');
 }
 function depItemName(it){return (it&&it.fund&&it.fund.desc)||'واریزی کارت رانندگان'}
 function depItemRef(it){return (it&&it.fund&&it.fund.ref)||''}
 function depItemUsed(it){return it&&it.fund?fundUsed(it.fund):0}
 function depItemStatus(it){return fundConsumedStatus(it&&it.fund)}
 function dayTitle(d){return 'واریزی کارت رانندگان'}
 function dayOverallStatus(d){
  if(d.closed)return 'بسته‌شده';
  return 'تعیین‌تکلیف‌شده';
 }
 function buildDays(){
  var map={};
  function day(dk,raw){if(!map[dk])map[dk]={date:dk,dateRaw:'',items:[],usedTotal:0,closed:false,hasPerson:false};var d=map[dk];if(raw&&!d.dateRaw)d.dateRaw=jdateDisplay(raw);return d}
  (Array.isArray(driverFunds)?driverFunds:[]).forEach(function(f){
   if(!f)return;var dk=dateKey(f.date);if(!dk)return;
   var used=fundUsed(f);if(!(used>0))return;
   var d=day(dk,f.date);d.items.push({kind:'fund',fund:f});d.usedTotal+=used;
  });
  (Array.isArray(txs)?txs:[]).forEach(function(x){
   if(!x||!x.deposit)return;if(String(x.depositType||'')!=='person')return;
   var dk=dateKey(x.date);if(!dk)return;day(dk).hasPerson=true;
  });
  Object.keys(map).forEach(function(k){map[k].closed=!!fundDayClosureOf(k);if(!map[k].dateRaw)map[k].dateRaw=jdateDisplay(k)});
  return map;
 }
 /* ---------- واریزی‌های عمومی تنخواه (نقد) ---------- */
 function buildCashboxDays(){
  var map={};
  (Array.isArray(txs)?txs:[]).forEach(function(x){
   if(!x||!x.deposit)return;
   if(String(x.depositType||'')!=='cashbox')return;
   if(x.driverFundId||x.driverFundAllocationId||(Array.isArray(x.driverFundAllocationIds)&&x.driverFundAllocationIds.length)||x.driverFundKind)return;
   if(x.isReturn||x.notBoughtRefund)return;
   var dk=dateKey(x.date);if(!dk)return;
   if(!map[dk])map[dk]={date:dk,dateRaw:jdateDisplay(x.date),items:[],total:0};
   map[dk].items.push({kind:'tx',tx:x});
   map[dk].total+=Math.max(0,Number(x.deposit)||0);
  });
  return map;
 }
 function buildSettlements(){
  var map={},used={},info={};
  function markSettled(inf,part){
   if(!inf||!part)return;
   var amt=Math.max(0,Number(part.amount)||0);
   if(!(amt>0.000001))return;
   inf.parts.push(part);
   inf.settled+=amt;
   inf.remaining=Math.max(0,inf.remaining-amt);
  }
  try{
   var api=window.__samanPplApi;
   if(api&&typeof api.arr==='function'&&typeof api.compute==='function'){
    api.arr().forEach(function(p){
     var c;try{c=api.compute(p)}catch(_e){return}
     var lots=[];
     var opening=Number(p&&p.opening)||0;
     if(opening<-0.000001)lots.push({id:null,left:-opening,byPurchase:false});
     ((c&&c.rows)||[]).forEach(function(r){
      if(!r)return;
      if(r.t==='withdraw'||r.t==='return'){
       var amount=Math.max(0,Number(r.amount)||0);
       var inf=r.row?(info[String(r.row.id)]={amount:amount,settled:0,remaining:amount,parts:[]}):null;
       var hit=false;
       (Array.isArray(r.allocations)?r.allocations:[]).forEach(function(a){
        if(!a)return;
        var amt=Math.max(0,Number(a.amount)||0);
        if(!(amt>0.000001))return;
        if(a.kind==='purchase'&&a.refId){var key=String(a.refId);if(!map[key])map[key]=[];map[key].push({amount:amt,date:r.date||'',person:(p&&p.name)||''})}
        markSettled(inf,{kind:String(a.kind||''),refId:a.refId,amount:amt,date:r.date||''});
        if(a.kind==='purchase')hit=true;
       });
       if(hit&&r.row)used[String(r.row.id)]=true;
       var over=Number(r.over)||0;
       if(over>0.000001&&r.row)lots.push({id:String(r.row.id),left:over,byPurchase:false});
       return;
      }
      var off=Number(r.offset)||0;
      if(!(off>0.000001))return;
      var byPurchase=(r.t==='purchase');
      for(var i=0;i<lots.length&&off>0.000001;i++){
       var take=Math.min(lots[i].left,off);
       if(!(take>0.000001))continue;
       lots[i].left-=take;off-=take;
       if(lots[i].id)markSettled(info[lots[i].id],{kind:String(r.t||''),refId:(r.row&&r.row.id)||null,amount:take,date:r.date||''});
       if(byPurchase&&lots[i].id)lots[i].byPurchase=true;
      }
     });
     for(var k=0;k<lots.length;k++){if(lots[k].byPurchase)used[lots[k].id]=true}
    });
   }
  }catch(_e){}
  return {map:map,used:used,info:info};
 }
 function filters(){return {q:$('searchBox').value.trim(),amount:$('amountFilter').value.trim(),from:dateKey($('dateFrom').value),to:dateKey($('dateTo').value),typ:String($('typeFilter').value||'')}}
 function dateInRange(dk,f){if(!dk)return true;if(f.from&&dk<f.from)return false;if(f.to&&dk>f.to)return false;return true}
 function dayMatches(d,f){
  if(!d.items||!d.items.length)return false;
  if(!dateInRange(d.date,f))return false;
  if(f.typ==='purchase')return false;
  if(f.q){
   var hay=[d.date,dayTitle(d)].concat(d.items.map(function(it){return depItemName(it)+' '+depItemRef(it)+' '+depItemStatus(it)})).join(' ').toLowerCase();
   if(hay.indexOf(f.q.toLowerCase())<0)return false;
  }
  if(f.amount){var n=num(f.amount);if(!d.items.some(function(it){return Number(depItemUsed(it))===n}))return false}
  return true;
 }
 function cashboxMatches(d,f){
  if(!d.items||!d.items.length)return false;
  if(!dateInRange(d.date,f))return false;
  if(f.typ==='purchase'||f.typ==='withdraw')return false;
  if(f.q){
   var hay=['واریزی تنخواه (نقد)',d.date].concat(d.items.map(function(it){return String(it.tx.desc||'')})).join(' ').toLowerCase();
   if(hay.indexOf(f.q.toLowerCase())<0)return false;
  }
  if(f.amount){var n=num(f.amount);if(!d.items.some(function(it){return Number(it.tx.deposit)===n})&&Number(d.total)!==n)return false}
  return true;
 }

 /* ---------- رندر ردیف‌ها ---------- */
 function purchaseSettlementHtml(x,map){
  if(!x||!x.personId)return '';
  var list=(map&&map[String(x.id)])||[];
  if(!list.length)return '';
  var body=list.map(function(it){return esc((it.date?it.date+' · ':'')+money(it.amount)+' ریال'+(it.person?' · '+esc(it.person):''))}).join('<br>');
  return '<div class="details driverUseBreakdown"><div><span>تسویهٔ این خرید از پرداختی به شخص</span><b>'+body+'</b><small>این پرداخت‌ها برای تسویهٔ همین خرید انجام شده‌اند.</small></div></div>';
 }
 function reconRowHtml(x){
  return '<div class="ledgerEntry reconItem"><div class="ledgerSummary reconSummary"><span class="ledgerSummaryTop"><span class="ledgerSummaryTitle">'+esc(x.desc)+'</span></span><span class="ledgerSummaryMeta"><span>'+esc(x.reconDate)+'</span>'+(x.reconTime?'<span>ساعت '+esc(x.reconTime)+'</span>':'')+(x.reconBy?'<span>توسط '+esc(x.reconBy)+'</span>':'')+'</span><span class="reconBadgeWrap">'+(isAdmin()?'<button type="button" class="reconDelBtn" data-recon-del="'+esc(x.reconId)+'" aria-label="حذف مغایرت‌گیری" title="حذف این ثبت مغایرت‌گیری"><svg viewBox="0 0 24 24"><path d="M3 6h18"/><path d="M8 6V4h8v2"/><path d="M19 6l-1 15H6L5 6"/><path d="M10 11v6M14 11v6"/></svg></button>':'')+'<span class="reconCheckBadge" aria-hidden="true"><svg viewBox="0 0 24 24"><path d="m5 12.5 4.2 4.2L19 7"/></svg></span></span></div></div>';
 }
 function dayRowHtml(d){
  var id='aggday-'+d.date,opened=openLedgerTxs.has(id);
  var items=(d.items||[]).map(function(it){
   return '<div class="aggDepItem"><div class="aggDepMain"><b>'+esc(depItemName(it))+'</b>'+(depItemRef(it)?'<small>'+esc(depItemRef(it))+'</small>':'')+'</div><div class="aggDepSide"><span class="aggDepAmt">'+money(depItemUsed(it))+'</span><span class="aggDepTag">'+esc(depItemStatus(it))+'</span></div></div>';
  }).join('');
  return '<div class="ledgerEntry depositItem'+(opened?' open':'')+'">'
   +'<button type="button" class="ledgerSummary" data-ledger-toggle="'+esc(id)+'" aria-expanded="'+(opened?'true':'false')+'">'
   +'<span class="ledgerSummaryTop"><span class="ledgerSummaryTitle">'+esc(dayTitle(d))+' — '+esc(d.dateRaw||d.date)+'</span><span class="ledgerSummaryAmount green">+'+money(d.usedTotal)+'</span></span>'
   +'<span class="ledgerSummaryMeta"><span>'+esc(d.dateRaw||d.date)+'</span><span class="ledgerTypePill deposit">واریزی رانندگان</span><span class="ledgerLockPill">'+esc(dayOverallStatus(d))+'</span>'+(d.hasPerson?'<span class="aggPersonNote">واریز به حساب شخص</span>':'')+'</span>'
   +'<span class="ledgerExpandIcon" aria-hidden="true"><svg viewBox="0 0 24 24"><path d="m6 9 6 6 6-6"/></svg></span></button>'
   +(opened?('<div class="ledgerExpanded"><div class="details"><div class="aggDepList"><span class="aggDepListTitle">ریز واریزی‌های مصرف‌شدهٔ این روز</span>'+items+'</div></div></div>'):'')
   +'</div>';
 }
 function cashboxRowHtml(d){
  var id='aggcash-'+d.date,opened=openLedgerTxs.has(id);
  var items=(d.items||[]).map(function(it){
   var x=it.tx,amt=Math.max(0,Number(x.deposit)||0);
   return '<div class="aggDepItem"><div class="aggDepMain"><b>'+esc(x.desc||'شارژ تنخواه')+'</b></div><div class="aggDepSide"><span class="aggDepAmt">'+money(amt)+'</span><span class="aggDepTag">واریز به تنخواه</span></div></div>';
  }).join('');
  return '<div class="ledgerEntry depositItem'+(opened?' open':'')+'">'
   +'<button type="button" class="ledgerSummary" data-ledger-toggle="'+esc(id)+'" aria-expanded="'+(opened?'true':'false')+'">'
   +'<span class="ledgerSummaryTop"><span class="ledgerSummaryTitle">واریزی تنخواه (نقد) — '+esc(d.dateRaw||d.date)+'</span><span class="ledgerSummaryAmount green">+'+money(d.total)+'</span></span>'
   +'<span class="ledgerSummaryMeta"><span>'+esc(d.dateRaw||d.date)+'</span><span class="ledgerTypePill deposit">واریزی تنخواه</span></span>'
   +'<span class="ledgerExpandIcon" aria-hidden="true"><svg viewBox="0 0 24 24"><path d="m6 9 6 6 6-6"/></svg></span></button>'
   +(opened?('<div class="ledgerExpanded"><div class="details"><div class="aggDepList"><span class="aggDepListTitle">ریز واریزی‌های تنخواه این روز</span>'+items+'</div></div></div>'):'')
   +'</div>';
 }
 /* v305: ردیف مستقل «مرجوعی» در گردش حساب کلی (پیش‌تر مرجوعی‌ها هیچ ردیفی در حالت کلی و خروجی اکسل نداشتند
    و مبلغشان فقط داخل ماندهٔ همان روز پنهان می‌شد). */
 function returnRowHtml(x){
  var amt=Math.max(0,Number(x.returnAmount)||Number(x.deposit)||0);
  var dest=x.returnDestination==='credit'?'قابل استفاده در خرید دیگر':'بازگشت به تنخواه';
  var items=(Array.isArray(x.returnItems)?x.returnItems:[]).map(function(it){return esc(String((it&&it.name)||'کالا'))+' × '+fa((it&&it.qty)||0)+' '+esc(String((it&&it.unit)||''))}).join('، ');
  return '<div class="ledgerEntry returnItem">'
   +'<div class="ledgerSummary">'
   +'<span class="ledgerSummaryTop"><span class="ledgerSummaryTitle">'+esc(x.desc||'مرجوعی')+'</span><span class="ledgerSummaryAmount green">+'+money(amt)+'</span></span>'
   +'<span class="ledgerSummaryMeta"><span>'+esc(String(x.date||''))+'</span><span class="ledgerTypePill return">مرجوعی · '+esc(dest)+'</span>'+(items?'<span>'+items+'</span>':'')+'</span>'
   +'</div></div>';
 }
 function txRowHtml(x,extra,opt){
  var isDeposit=!!x.deposit,isWithdraw=!isDeposit&&isWithdrawTx(x),official=!isDeposit&&!isWithdraw&&!!x.officialInvoice;
  var total=isWithdraw?Number(x.withdraw)||0:effectivePurchaseOf(x)+(Number(x.freight)||0);
  var shown=(opt&&opt.amount!=null)?Math.max(0,Number(opt.amount)||0):total;
  var idx=txs.indexOf(x),b=idx>=0?balanceAt(idx):0;
  var cls=isDeposit?'depositItem':isWithdraw?'withdrawItem':(official?'officialItem':'purchaseItem');
  var opened=openLedgerTxs.has(String(x.id));
  var drvLock=txDriverLocked(x),drvFull=drvLock&&txDriverFullyLocked(x),finalDoc=txDocumentFinalized(x);
  var canEditRow=canEditLedgerRow(x),canDelRow=canDeleteLedgerRow(x)&&!drvLock,canDiscount=canDiscountPurchase(x);
  var h='<div class="ledgerEntry '+cls+(opened?' open':'')+'">'
   +'<button type="button" class="ledgerSummary" data-ledger-toggle="'+esc(x.id)+'" aria-expanded="'+(opened?'true':'false')+'">'
   +'<span class="ledgerSummaryTop"><span class="ledgerSummaryTitle">'+esc(x.desc||'بدون شرح')+'</span><span class="ledgerSummaryAmount '+(isDeposit?'green':isWithdraw?'withdraw':(official?'official':'red'))+'">'+(isDeposit?'+':(official?'':'−'))+money(isDeposit?x.deposit:shown)+'</span></span>'
   +'<span class="ledgerSummaryMeta"><span>'+esc(x.date||'')+'</span><span class="ledgerTypePill '+(isDeposit?'deposit':isWithdraw?'withdraw':(official?'official':'purchase'))+'">'+(isDeposit?'واریزی · '+esc(sourceText(x.depositType)):isWithdraw?'برداشت · '+esc(withdrawSourceLabel(x)):(official?'فاکتور رسمی':'خرید + کرایه'))+'</span>'
   +(x.purchaseBasket&&Number(x.purchaseBasket.remaining||0)>0.000001?'<span class="ledgerLockPill basketPill" title="ماندهٔ این خرید که از واریزی روزهای بعد تسویه می‌شود">سبد: '+money(Number(x.purchaseBasket.remaining||0))+'</span>':'')
   +(drvLock?'<span class="ledgerLockPill" title="بخش کارت رانندگان این تراکنش">🔒 '+(drvFull?'کارت رانندگان قفل':'قفل کارت رانندگان')+'</span>':'')
   +'</span><span class="ledgerExpandIcon" aria-hidden="true"><svg viewBox="0 0 24 24"><path d="m6 9 6 6 6-6"/></svg></span></button>';
  if(opened){
   h+='<div class="ledgerExpanded">'+sourceDetailHtml(x);
   if(x.purchaseBasket&&(x.purchaseBasket.settlements||[]).length){h+='<div class="details driverUseBreakdown"><div><span>تسویه‌های «تعهد روزهای بعد»</span><b>'+(x.purchaseBasket.settlements||[]).map(function(s){return esc((s.desc||'کارت رانندگان')+' · '+s.date+' · '+money(Number(s.amount)||0)+' ریال')}).join('<br>')+'</b></div></div>'}
   if(extra)h+=extra;
   if(x.supplyLink)h+='<button type="button" class="supplyLinkTag" data-supply-card="'+esc(x.id)+'" title="نمایش کارت درخواست تأمین"><b>قیمت مرتبط با تأمین:</b> '+supplyLinkSummary(x.supplyLink)+'</button>';
   h+='<div class="itemfoot"><span>مانده پس از این تراکنش: '+money(b)+' ریال</span>'
    +(!isDeposit&&finalDoc?'<span class="txFinalizeBadge is-finalized" title="سند نهایی شده و قابل ویرایش نیست"><svg viewBox="0 0 24 24"><path d="m5 12.5 4.2 4.2L19 7"/></svg><span>سند نهایی شد</span></span>':'')
    +(!isDeposit&&txHasInvoice(x)?'<button class="iconBtn invoiceViewBtn" data-invoice-view="'+x.id+'" aria-label="نمایش عکس فاکتور" title="نمایش عکس فاکتور"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M4 8h3l1.5-2h7L17 8h3v11H4z"/><circle cx="12" cy="13" r="3.5"/></svg></button>':'')
    +(!isDeposit&&!txHasInvoice(x)&&canUploadInvoice(x)?'<button class="iconBtn invoiceUploadBtn" data-invoice-upload="'+x.id+'" aria-label="بارگذاری عکس فاکتور" title="بارگذاری عکس فاکتور"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M4 8h3l1.5-2h7L17 8h3v11H4z"/><circle cx="12" cy="13" r="3.2"/><path d="M18.4 3.4v4M16.4 5.4h4"/></svg></button>':'')
    +(!drvLock&&!finalDoc&&(canEditRow||canDelRow||canDiscount)?((canDiscount?'<button class="iconBtn discount" data-discount="'+x.id+'" aria-label="ثبت تخفیف" title="ثبت تخفیف خرید">٪</button>':'')+(canEditRow?'<button class="iconBtn edit" data-edit="'+x.id+'" aria-label="ویرایش" title="ویرایش"><svg viewBox="0 0 24 24" fill="none" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L8 18l-4 1 1-4Z"/></svg></button>':'')+(canDelRow?'<button class="iconBtn delete" data-del="'+x.id+'" aria-label="حذف" title="حذف"><svg viewBox="0 0 24 24" fill="none" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 6h18"/><path d="M8 6V4h8v2"/><path d="M19 6l-1 15H6L5 6"/><path d="M10 11v6M14 11v6"/></svg></button>':'')):'')
    +'</div></div>';
  }
  h+='</div>';
  return h;
 }
 function personPaymentDetailHtml(x,inf){
  if(!inf)return '';
  var labels={purchase:'تسویه خرید',deposit:'واریزی به حساب شخص',debtOffset:'تسویه بدهی',opening:'ماندهٔ اولیه',withdraw:'برداشت',return:'مرجوعی'};
  var parts=(inf.parts||[]).map(function(pt){
   var lbl=labels[String(pt.kind||'')]||String(pt.kind||'تسویه');
   return (pt.date?esc(pt.date)+' · ':'')+esc(lbl)+' · '+money(pt.amount)+' ریال';
  }).join('<br>');
  var body='مبلغ اصلی پرداخت: '+money(inf.amount)+' ریال<br>تسویه‌شده: '+money(inf.settled)+' ریال<br>ماندهٔ تعیین‌تکلیف‌نشده: '+money(inf.remaining)+' ریال'+(parts?'<br>'+parts:'');
  return '<div class="details driverUseBreakdown"><div><span>وضعیت این پرداخت به شخص</span><b>'+body+'</b><small>در جمع، فقط ماندهٔ تعیین‌تکلیف‌نشده نمایش داده می‌شود.</small></div></div>';
 }
 /* هر ردیف علاوه بر html، مقدار اثر روی مانده (delta) و کلید ترتیب زمانی (chronoKey) و
    وضعیت تطابق با فیلتر (match) را نگه می‌دارد تا خروجی اکسل بتواند ستون‌های بدهکار/بستانکار/مانده را
    در ترتیب زمانی صعودی بسازد. */
 function collectRows(f){
  var days=buildDays(),cb=buildCashboxDays(),st=buildSettlements(),rows=[];
  Object.keys(days).forEach(function(k){var d=days[k];if(!d.items.length)return;var m=dayMatches(d,f);rows.push({date:d.date,order:0,sort:0,chronoKey:-1,match:m,delta:Math.max(0,Number(d.usedTotal)||0),html:dayRowHtml(d),row:{type:'day',d:d}})});
  Object.keys(cb).forEach(function(k){var d=cb[k];if(!d.items.length)return;var m=cashboxMatches(d,f);rows.push({date:d.date,order:0,sort:-1,chronoKey:-2,match:m,delta:Math.max(0,Number(d.total)||0),html:cashboxRowHtml(d),row:{type:'cash',d:d}})});
  (Array.isArray(txs)?txs:[]).forEach(function(x,i){
   if(!x)return;
   if(x.isReturn){
    var dkr=dateKey(x.date);
    var mr=dateInRange(dkr,f)&&f.typ!=='purchase'&&f.typ!=='withdraw'&&(!f.q||ledgerSearchMatch(x,f.q))&&(!f.amount||amountMatches(x,f.amount));
    rows.push({date:dkr,order:0,sort:-0.5,chronoKey:i,txIndex:i,match:mr,delta:Math.max(0,Number(x.returnAmount)||Number(x.deposit)||0),html:returnRowHtml(x),row:{type:'ret',x:x}});
    return;
   }
   if(x.deposit)return;
   if(x.officialInvoice)return;
   var dk=dateKey(x.date),isW=isWithdrawTx(x);
   if(isW){
    var pinf=(x.personId&&st.info)?st.info[String(x.id)]:null;
    if(pinf&&!(Number(pinf.remaining)>0.000001))return;
    var wamt=pinf?Math.max(0,Number(pinf.remaining)||0):(Number(x.withdraw)||0);
    var mw=dateInRange(dk,f)&&f.typ!=='deposit'&&f.typ!=='purchase'&&(!f.q||ledgerSearchMatch(x,f.q))&&(!f.amount||amountMatches(x,f.amount));
    rows.push({date:dk,order:2,sort:i,chronoKey:i,txIndex:i,match:mw,delta:-wamt,html:txRowHtml(x,pinf?personPaymentDetailHtml(x,pinf):'',pinf?{amount:pinf.remaining}:null),row:{type:'w',x:x}});
    return;
   }
   var pamt=effectivePurchaseOf(x)+(Number(x.freight)||0);
   var mp=dateInRange(dk,f)&&f.typ!=='deposit'&&(!f.q||ledgerSearchMatch(x,f.q))&&(!f.amount||amountMatches(x,f.amount));
   rows.push({date:dk,order:1,sort:i,chronoKey:i,txIndex:i,match:mp,delta:-pamt,html:txRowHtml(x,purchaseSettlementHtml(x,st.map)),row:{type:'p',x:x}});
  });
  if(Array.isArray(recons)){
   recons.forEach(function(r){
    if(!r)return;if(!isAdmin()&&(r.ledger===false||!canReconcileLedger()))return;
    var rd=dateKey(r.date);if(!rd)return;
    var mr=dateInRange(rd,f)&&!f.amount&&!f.typ&&(!f.q||(String(r.by||'').toLowerCase().indexOf(f.q.toLowerCase())>=0||String(r.date||'').indexOf(f.q)>=0));
    var pos=-1;for(var i2=txs.length-1;i2>=0;i2--){var dk2=dateKey(txs[i2]&&txs[i2].date);if(dk2&&dk2<=rd){pos=i2;break}}
    var info={desc:'تا این لحظه مغایرت‌گیری انجام شده است',reconId:r.id,reconDate:r.date||'',reconTime:r.time||'',reconBy:r.by||''};
    rows.push({date:rd,order:3,sort:Number(r.ts)||Date.parse(r.iso)||0,chronoKey:(pos>=0?pos+0.5:-0.5),match:mr,delta:0,html:reconRowHtml(info),row:{type:'recon'}});
   });
  }
  rows.sort(function(a,b){if(a.date!==b.date)return b.date<a.date?-1:1;if(a.order!==b.order)return a.order-b.order;return (b.sort||0)-(a.sort||0)});
  return rows;
 }
 function renderAggregated(){
  var rows=collectRows(filters()).filter(function(r){return r.match});
  $('ledger').innerHTML=rows.length?rows.map(function(r){return r.html}).join(''):'<div class="empty">تراکنشی با این فیلترها پیدا نشد.</div>';
  try{if(typeof v248DecorateReturnRows==='function')v248DecorateReturnRows()}catch(_e){}
 }

 /* ---------- خروجی اکسل ---------- */
 /* خروجی اکسل با ستون‌های بدهکار/بستانکار/مانده و ترتیب زمانی صعودی (قدیمی‌ترین بالا). */
 function collectFlatExport(f){
  var base=txs.map(function(x,i){return Object.assign({},x,{x:x,i:i,stamp:i*2,chronoKey:i,txIndex:i})});
  var virt=[];
  txs.forEach(function(tx,i){
   var uses=(Array.isArray(tx.driverFundUses)?tx.driverFundUses:[]).filter(function(u){return !u.basket});
   var amount=uses.reduce(function(a,u){return a+Math.max(0,Number(u.amount)||0)},0);
   if(amount>0)virt.push({date:tx.date,desc:(tx.withdraw?'تجمیع واریزی کارت رانندگان در برداشت: ':'تجمیع مصرف کارت رانندگان در خرید: ')+(tx.desc||''),deposit:amount,depositType:'driver',purchase:0,freight:0,stamp:i*2+1,chronoKey:i+0.5,txIndex:i,driverFundUses:uses});
  });
  var rc=[];
  if(Array.isArray(recons))recons.forEach(function(r){if(!r)return;if(!isAdmin()&&(r.ledger===false||!canReconcileLedger()))return;var rd=dateKey(r.date);if(!rd)return;var pos=-1;for(var i=txs.length-1;i>=0;i--){var dk=dateKey(txs[i]&&txs[i].date);if(dk&&dk<=rd){pos=i;break}}rc.push({recon:true,reconId:r.id,reconDate:r.date||'',reconTime:r.time||'',reconBy:r.by||'',date:r.date||'',reconTs:(Number(r.ts)||Date.parse(r.iso)||0),chronoKey:(pos>=0?pos+0.5:-0.5),stamp:(pos>=0?pos*2+1.5:-1)})});
  return base.concat(virt,rc).map(function(o){
   if(o.recon){
    o.match=!f.amount&&!f.typ&&dateInRange(dateKey(o.date),f)&&(!f.q||(String(o.reconBy||'').toLowerCase().indexOf(f.q.toLowerCase())>=0||String(o.date||'').indexOf(f.q)>=0));
    o.type='مغایرت‌گیری';o.delta=0;
    o.desc='تا این لحظه مغایرت‌گیری انجام شده است'+(o.reconTime?(' — ساعت '+o.reconTime):'');
    return o;
   }
   var dk=dateKey(o.date),isDep=!!o.deposit,isW=!isDep&&isWithdrawTx(o),off=!isDep&&!isW&&!!o.officialInvoice;
   o.match=dateInRange(dk,f)&&(!f.q||ledgerSearchMatch(o,f.q))&&(!f.amount||amountMatches(o,f.amount))&&(f.typ!=='deposit'||isDep)&&(f.typ!=='purchase'||!(isDep||isW))&&(f.typ!=='withdraw'||isW);
   o.type=isDep?'واریزی · '+sourceText(o.depositType):isW?'برداشت · '+withdrawSourceLabel(o):(off?'فاکتور رسمی':'خرید + کرایه');
   var amt=isDep?(Number(o.deposit)||0):isW?(Number(o.withdraw)||0):(effectivePurchaseOf(o)+(Number(o.freight)||0));
   o.delta=isDep?amt:-amt;
   return o;
  });
 }
 /* ترتیب زمانی صعودی (تاریخ تراکنش، سپس زمان ثبت). */
 function ledgerChronoSorter(a,b){var da=dateKey(a.date),db=dateKey(b.date);if(da!==db)return da<db?-1:1;return (Number(a.chronoKey)||0)-(Number(b.chronoKey)||0)}
 function ledgerDebitCredit(delta){if(delta>0.000001)return {d:Math.round(delta),c:0};if(delta<-0.000001)return {d:0,c:Math.round(-delta)};return {d:0,c:0}}
 /* v301: بازگشت به مبنای پیش از v298 — ماندهٔ تجمعی واقعی حساب به ترتیب تاریخ (نه ترتیب آرایهٔ txs).
    خروجی اکسل گردش حساب باید جمع تجمعی اثر واقعی ردیف‌ها باشد، نه ماندهٔ لحظه‌ای هر ایندکس. */
 function ledgerBuildRealBalances(){
  var list=txs.map(function(x,i){return {x:x,i:i}});
  list.sort(function(a,b){var da=dateKey(a.x&&a.x.date),db=dateKey(b.x&&b.x.date);if(da!==db)return da<db?-1:1;return a.i-b.i});
  var cumByIndex={},dates=[],bal=0,lastDk=null;
  list.forEach(function(o){
   var d=0;try{d=(typeof balanceDeltaOf==='function')?(balanceDeltaOf(o.x)||0):0}catch(_e){d=0}
   bal+=d;
   cumByIndex[String(o.i)]=bal;
   var dk=dateKey(o.x&&o.x.date);
   if(dk){
    if(dk!==lastDk){dates.push({dk:dk,bal:bal});lastDk=dk}
    else if(dates.length){dates[dates.length-1].bal=bal}
   }
  });
  return {total:bal,cumByIndex:cumByIndex,dates:dates};
 }
 /* ماندهٔ تجمعی واقعیِ حساب تا پیش از یک تاریخ (برای شروع درست بازه‌های فیلترشده). */
 function ledgerGlobalBefore(real,dk){
  if(!dk)return 0;
  var arr=real.dates,best=0;
  for(var i=0;i<arr.length;i++){if(arr[i].dk&&arr[i].dk<dk)best=arr[i].bal;else break}
  return best;
 }
 /* ماندهٔ آغازین یک خروجی: ماندهٔ واقعیِ حساب تا پیش از نخستین ردیفِ نمایش‌داده‌شده. */
 function ledgerOpeningOf(ordered,real){
  var minDk='';
  for(var i=0;i<ordered.length;i++){var it=ordered[i];if(!it||!it.match)continue;var dk=dateKey(it.date);if(dk&&(!minDk||dk<minDk))minDk=dk}
  return ledgerGlobalBefore(real,minDk);
 }
 /* اعتبار کارت رانندگانِ یک تراکنش — این بخش در ردیف تجمیعی «کارت رانندگان» حساب می‌شود. */
 function ledgerDriverCreditOf(x){var uses=Array.isArray(x&&x.driverFundUses)?x.driverFundUses:[];var s=0;for(var i=0;i<uses.length;i++){s+=Math.max(0,Number(uses[i]&&uses[i].amount)||0)}return s}
 /* اثر واقعی یک تراکنش روی مانده، بدون بخش کارت رانندگان (تا در ردیف تجمیعی روز دوبار حساب نشود). */
 function ledgerTxRealEff(x){var d=0;try{d=(typeof balanceDeltaOf==='function')?(balanceDeltaOf(x)||0):0}catch(_e){d=0}return d-ledgerDriverCreditOf(x)}
 /* واریزی‌های دفتریِ غیرتنخواه (کارت رانندگان / شخص) که ردیف تجمیعی روز برایشان ساخته نمی‌شود؛
    اثر واقعی همین واریزی‌ها هم باید در مانده بیاید تا آخرین ردیف تراکنش‌ها دقیقاً برابر ماندهٔ اپ شود. */
 function ledgerUnlistedDeposits(){
  var map={},total=0;
  (txs||[]).forEach(function(x){
   if(!x||!x.deposit)return;
   if(String(x.depositType||'')==='cashbox')return;
   var v=0;try{v=balanceDeltaOf(x)||0}catch(_e){v=0}
   var dk=dateKey(x.date);
   if(dk)map[dk]=(map[dk]||0)+v;
   total+=v;
  });
  return {map:map,total:total};
 }
 /* ردیف‌های پایانی اشخاص: بدهکاران (طلب ما) در ستون بدهکار و بستانکاران در ستون بستانکار. */
 function ledgerPersonAdjustments(){
  var out=[],api=window.__samanPplApi;
  if(!api||typeof api.arr!=='function'||typeof api.balance!=='function')return out;
  var arr=[];try{arr=api.arr()||[]}catch(_e){return out}
  arr.forEach(function(p){
   var b=0;try{b=Number(api.balance(p))||0}catch(_e){b=0}
   var name=String((p&&p.name)||'بدون نام');
   if(b<-0.000001)out.push({kind:'debt',name:name,amount:Math.round(-b)});
   else if(b>0.000001)out.push({kind:'credit',name:name,amount:Math.round(b)});
  });
  var debt=out.filter(function(x){return x.kind==='debt'}).sort(function(a,b){return b.amount-a.amount});
  var cred=out.filter(function(x){return x.kind==='credit'}).sort(function(a,b){return b.amount-a.amount});
  return debt.concat(cred);
 }
 function ledgerAppendPersonRows(rows,withExtra,total){
  var list=ledgerPersonAdjustments();if(!list.length)return;
  var run=Number(total)||0;
  list.forEach(function(pe){
   var d=pe.kind==='debt'?pe.amount:0,c=pe.kind==='credit'?pe.amount:0;
   run+=d-c;
   var desc=(pe.kind==='debt'?'بابت بدهکاری شخص ':'بابت بستانکاری شخص ')+pe.name+'، '+money(pe.amount)+' ریال';
   var row=['',(pe.kind==='debt'?'بدهی اشخاص':'بستانکاری اشخاص'),desc,{n:d},{n:c},{n:Math.round(run)}];
   if(withExtra)row.push('');
   rows.push(row);
  });
 }
 function downloadXlsx(rows,name){
  try{
   var bytes=__frXlsxBytes(rows);
   var blob=new Blob([bytes],{type:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'});
   var url=URL.createObjectURL(blob);
   var a=document.createElement('a');a.href=url;a.download=name+'.xlsx';
   document.body.appendChild(a);a.click();a.remove();
   setTimeout(function(){URL.revokeObjectURL(url)},5000);
  }catch(_e){alert('ساخت فایل اکسل ممکن نشد.')}
 }
 function exportLedgerExcel(){
  var f=filters(),rows=[],real=ledgerBuildRealBalances();
  if(aggMode){
   rows.push(['تاریخ','نوع','شرح','بدهکار (ریال)','بستانکار (ریال)','مانده (ریال)','ریز / وضعیت']);
   var st=buildSettlements();
   var ordered=collectRows(f).slice().sort(ledgerChronoSorter);
   /* v303: ستون مانده = ماندهٔ واقعی حساب به ترتیب تاریخ. اثر هر ردیف همان تغییر واقعی ماندهٔ حساب است
      (balanceDeltaOf)؛ پول کارت رانندگان هرگز وارد ماندهٔ حساب نمی‌شود، پس سهم آن روز در ردیف تجمیعی همان روز
      می‌آید. با این کار جمع ستون مانده دقیقاً برابر ماندهٔ اپ می‌شود و آخرین ردیف تراکنش‌ها = ماندهٔ اپ. */
   var dayReal={};(txs||[]).forEach(function(x){var k=dateKey(x&&x.date);if(!k)return;var v=0;try{v=balanceDeltaOf(x)||0}catch(_e){v=0}dayReal[k]=(dayReal[k]||0)+v});
   var effs=[],assigned={},dayIdx={},lastIdx={},minDk='',maxDk='';
   ordered.forEach(function(r){
    if(!r.match){effs.push(null);return}
    var rr=r.row,dk=null,ef=0;
    if(rr.type==='day'){dk=dateKey(rr.d.date)}
    else if(rr.type==='cash'){dk=dateKey(rr.d.date);var cs=0;(rr.d.items||[]).forEach(function(it){try{cs+=balanceDeltaOf(it.tx)||0}catch(_e){}});ef=cs}
    else if(rr.type==='w'||rr.type==='p'||rr.type==='ret'){dk=dateKey(rr.x&&rr.x.date);try{ef=balanceDeltaOf(rr.x)||0}catch(_e){ef=0}}
    else{dk=dateKey(r.date)}
    if(dk){assigned[dk]=(assigned[dk]||0)+ef;if(!minDk||dk<minDk)minDk=dk;if(!maxDk||dk>maxDk)maxDk=dk;lastIdx[dk]=effs.length;if(rr.type==='day'&&dayIdx[dk]==null)dayIdx[dk]=effs.length}
    effs.push(ef);
   });
   Object.keys(assigned).forEach(function(k){var rem=(dayReal[k]||0)-(assigned[k]||0);if(!rem)return;var ix=(dayIdx[k]!=null)?dayIdx[k]:lastIdx[k];if(ix!=null&&effs[ix]!=null)effs[ix]+=rem});
   var orphan=0;
   Object.keys(dayReal).forEach(function(k){if(assigned[k]!=null)return;if(minDk&&(k<minDk||k>maxDk))return;orphan+=dayReal[k]});
   if(orphan){for(var oi=effs.length-1;oi>=0;oi--){if(effs[oi]!=null){effs[oi]+=orphan;break}}}
   var run=ledgerOpeningOf(ordered,real);
   ordered.forEach(function(r,ri){
    if(!r.match)return;
    var rr=r.row,date=r.date,tl='',ds='',det='',eff=(effs[ri]!=null?effs[ri]:0);
    var dc=ledgerDebitCredit(r.delta);
    if(rr.type==='day'){var d=rr.d;tl=dayTitle(d);ds=dayOverallStatus(d);det=(d.items||[]).map(function(it){return depItemName(it)+' · '+money(depItemUsed(it))+' · '+depItemStatus(it)}).join(' | ');if(d.hasPerson)det=(det?det+' | ':'')+'واریز به حساب شخص';date=d.dateRaw||d.date}
    else if(rr.type==='cash'){var cd=rr.d;tl='واریزی تنخواه (نقد)';ds='واریزی عمومی تنخواه';det=(cd.items||[]).map(function(it){return (it.tx.desc||'شارژ تنخواه')+' · '+money(Math.max(0,Number(it.tx.deposit)||0))}).join(' | ');date=cd.dateRaw||cd.date}
    else if(rr.type==='w'){var xw=rr.x;var iw=st.info?st.info[String(xw.id)]:null;tl='برداشت';ds=xw.desc||'';det=iw?('مبلغ اصلی پرداخت: '+money(iw.amount)+' | تسویه‌شده: '+money(iw.settled)+' | ماندهٔ تعیین‌تکلیف‌نشده: '+money(iw.remaining)):'';date=xw.date||''}
    else if(rr.type==='p'){var x=rr.x;tl='خرید';ds=x.desc||'';var pts=(st.map[String(x.id)]||[]).map(function(it){return (it.date?it.date+' ':'')+money(it.amount)}).join(' | ');det=pts?('تسویه از پرداخت به شخص: '+pts):'';date=x.date||''}
    else if(rr.type==='recon'){tl='مغایرت‌گیری';ds='تا این لحظه مغایرت‌گیری انجام شده است';date=r.date||''}
    else if(rr.type==='ret'){var xr=rr.x;tl='مرجوعی';ds=xr.desc||'';det=(xr.returnDestination==='credit'?'قابل استفاده در خرید دیگر':'بازگشت به تنخواه')+(Array.isArray(xr.returnItems)&&xr.returnItems.length?(' | '+xr.returnItems.map(function(it){return String((it&&it.name)||'کالا')+' × '+fa((it&&it.qty)||0)+' '+String((it&&it.unit)||'')}).join('، ')):'');date=xr.date||''}
    run+=eff;
    rows.push([date,tl,ds,{n:dc.d},{n:dc.c},{n:Math.round(run)||0},det]);
   });
   ledgerAppendPersonRows(rows,true,run);
  }else{
   rows.push(['تاریخ','نوع','شرح','بدهکار (ریال)','بستانکار (ریال)','مانده (ریال)']);
   var ordered=collectFlatExport(f).slice().sort(ledgerChronoSorter);
   var run=ledgerOpeningOf(ordered,real);
   ordered.forEach(function(r){
    if(!r.match)return;
    var dc=ledgerDebitCredit(r.delta);
    var eff=0;try{eff=r.x?(balanceDeltaOf(r.x)||0):0}catch(_e){eff=0}
    run+=eff;
    rows.push([r.date||'',r.type,r.desc||'',{n:dc.d},{n:dc.c},{n:Math.round(run)||0}]);
   });
   ledgerAppendPersonRows(rows,false,run);
  }
  downloadXlsx(rows,'گردش حساب '+lat(today()).replace(/[\/\-]/g,''));
 }

 /* ---------- سوئیچ و دکمه‌ها ---------- */
 function applyTypeOptions(){
  var sel=$('typeFilter');if(!sel)return;
  if(!origTypeOpts)origTypeOpts=[].map.call(sel.options,function(o){return {v:o.value,t:o.textContent}});
  var opts=aggMode?[{v:'',t:'همه تراکنش‌ها'},{v:'deposit',t:'واریزی رانندگان'},{v:'purchase',t:'خرید'}]:origTypeOpts;
  var cur=sel.value;sel.innerHTML='';
  opts.forEach(function(o){var op=document.createElement('option');op.value=o.v;op.textContent=o.t;sel.appendChild(op)});
  sel.value=opts.some(function(o){return o.v===cur})?cur:'';
 }
 function syncModeSwitch(){
  var sw=$('ledgerModeSwitch');if(!sw)return;
  Array.prototype.forEach.call(sw.querySelectorAll('button[data-mode]'),function(b){
   b.classList.toggle('on',(b.getAttribute('data-mode')==='agg')===aggMode);
  });
 }
 function setAgg(v){
  aggMode=!!v;
  try{localStorage.setItem(AGG_KEY,aggMode?'1':'0')}catch(_e){}
  applyTypeOptions();
  syncModeSwitch();
  openLedgerTxs.clear();
  try{renderLedger()}catch(_e){}
 }

 var _origRenderLedger=renderLedger;
 renderLedger=function(){if(aggMode){try{renderAggregated();return}catch(_e){console.warn('agg ledger render failed',_e)}}return _origRenderLedger.apply(this,arguments)};

 var style=document.createElement('style');style.id='v287-ledger-agg-style';
 style.textContent='#ledgerModeSwitch{display:inline-flex;align-items:center;gap:3px;padding:3px;border:1px solid #dce5eb;border-radius:13px;background:#eef2f6}'
  +'#ledgerModeSwitch button{border:0;background:transparent;color:#64727d;font:inherit;font-size:11px;font-weight:800;line-height:1;padding:7px 13px;border-radius:10px;cursor:pointer;transition:background .15s ease,color .15s ease}'
  +'#ledgerModeSwitch button.on{background:#176087;color:#fff}'
  +'#ledgerFilters .toolbar{grid-template-columns:1fr!important}'
  +'#ledgerFilters .toolbar input:first-child{grid-column:auto!important}'
  +'#ledgerFilters .ledgerFilterActions{display:grid;grid-template-columns:1fr 1fr;gap:7px}'
  +'#ledgerFilters .ledgerFilterActions input{width:100%;min-width:0}'
  +'#ledger .aggDepList{margin-top:6px;border:1px solid #e0e8ed;border-radius:12px;background:#fff;overflow:hidden}'
  +'#ledger .aggDepListTitle{display:block;font-size:10px;font-weight:700;color:#7b8794;padding:7px 10px;background:#f6f9fb;border-bottom:1px solid #eceff2}'
  +'#ledger .aggDepItem{display:flex;align-items:center;justify-content:space-between;gap:8px;padding:8px 10px}'
  +'#ledger .aggDepItem+.aggDepItem{border-top:1px dashed #eceff2}'
  +'#ledger .aggDepMain{min-width:0;display:flex;flex-direction:column;gap:2px}'
  +'#ledger .aggDepMain b{font-size:11px;font-weight:700;overflow-wrap:anywhere}'
  +'#ledger .aggDepMain small{font-size:9px;color:#7b8794}'
  +'#ledger .aggDepSide{flex:none;display:flex;flex-direction:column;align-items:flex-end;gap:3px}'
  +'#ledger .aggDepAmt{font-size:11px;font-weight:800;color:#16834e}'
  +'#ledger .aggDepTag{font-size:8.5px;font-weight:700;color:#5c6b77;background:#eef2f6;border-radius:6px;padding:1px 7px;white-space:nowrap}'
  +'#ledger .aggPersonNote{font-size:9px;font-weight:700;color:#8a5a12;background:#fff7e6;border:1px solid #f0e3c4;border-radius:6px;padding:1px 7px;white-space:nowrap}';
 document.head.appendChild(style);

 var searchBtn=$('toggleLedgerSearch');
 if(searchBtn&&searchBtn.parentNode&&!$('ledgerModeSwitch')){
  var sw=document.createElement('div');
  sw.id='ledgerModeSwitch';sw.className='ledgerModeSwitch';
  sw.setAttribute('role','group');sw.setAttribute('aria-label','حالت نمایش گردش حساب');
  sw.innerHTML='<button type="button" data-mode="agg">کلی</button><button type="button" data-mode="detail">ریز</button>';
  sw.onclick=function(e){var b=(e.target&&e.target.closest)?e.target.closest('button[data-mode]'):null;if(!b)return;setAgg(b.getAttribute('data-mode')==='agg')};
  searchBtn.parentNode.insertBefore(sw,searchBtn.nextSibling);
 }
 var fr=document.querySelector('#ledgerFilters .filterRow');
 if(fr&&fr.parentNode&&!$('ledgerFilterActions')){
  var acts=document.createElement('div');
  acts.id='ledgerFilterActions';acts.className='ledgerFilterActions';
  var rb=$('resetFilters');if(rb){rb.className='outline';acts.appendChild(rb)}
  var xb=document.createElement('input');
  xb.type='button';xb.id='ledgerExcelBtn';xb.value='دریافت اکسل';xb.className='outline';
  xb.onclick=exportLedgerExcel;
  acts.appendChild(xb);
  fr.parentNode.insertBefore(acts,fr.nextSibling);
 }

 applyTypeOptions();
 syncModeSwitch();
 ['searchBox','amountFilter','dateFrom','dateTo','typeFilter'].forEach(function(id){var el=$(id);if(el){el.oninput=renderLedger;el.onchange=renderLedger}});
})();

/* ================= v295: دستیار هوشمند — مغایرت‌گیری گردش حساب ================= */
(function(){
 'use strict';
 var R=window.__samanRecon;
 var state={result:null};

 function setStatus(msg,kind){var el=$('aiStatus');if(!el)return;el.textContent=msg||'';el.className='aiStatus'+(kind?' is-'+kind:'')}
 function stampNow(){var el=$('aiStamp');if(el&&R)el.textContent=R.shamsiNow()}
 function renderSummary(s){
  var el=$('aiSummary');if(!el)return;
  var html='';
  function row(label,value,cls){html+='<div class="aiSumRow'+(cls?' '+cls:'')+'"><span>'+esc(label)+'</span><b>'+value+'</b></div>'}
  row('سطرهای اکسل اپ',esc(fa(s.appRows)+' سطر'));
  row('سطرهای اکسل شرکت',esc(fa(s.compRows)+' سطر'));
  row('تطبیق یکسان','<i><span class="aiDot g"></span>'+esc(fa(s.exact))+'</i>');
  row('تطبیق تقریبی','<i><span class="aiDot y"></span>'+esc(fa(s.fuzzy))+'</i>');
  row('مغایرت (اپ / شرکت)','<i><span class="aiDot r"></span>'+esc(fa(s.unmatchedApp)+' / '+fa(s.unmatchedComp))+'</i>');
  html+='<div class="aiSumSep"></div>';
  row('بازهٔ تاریخ اپ',esc((s.minDate||'—')+' تا '+(s.maxDate||'—')));
  row('ماندهٔ ابتدای بازه (اکسل شرکت)',esc(fa(s.openManade)));
  row('ماندهٔ پایانی اکسل اپ',esc(fa(s.appMande)));
  row('ماندهٔ پایانی اکسل شرکت',esc(fa(s.compMande)));
  row('اختلاف ماندهٔ پایانی',esc(fa(s.diff)),'aiSumTotal');
  el.innerHTML=html;
 }
 async function doRun(){
  if(!R){setStatus('موتور مغایرت‌گیری بارگذاری نشد؛ صفحه را دوباره باز کن.','err');return}
  var cf=$('aiCompanyFile'),af=$('aiAppFile'),run=$('aiRunBtn');
  if(!cf||!cf.files||!cf.files[0]){setStatus('اول فایل اکسل گردش حساب شرکت را انتخاب کن.','err');return}
  if(!af||!af.files||!af.files[0]){setStatus('فایل اکسل خروجی اپ را انتخاب کن.','err');return}
  var dl=$('aiDownloadBtn'),sum=$('aiSummary');
  if(dl)dl.classList.add('hidden');
  if(sum)sum.innerHTML='';
  if(run)run.disabled=true;
  setStatus('در حال خواندن فایل‌ها…','busy');
  try{
   var c=await R.readRows(cf.files[0]);
   var a=await R.readRows(af.files[0]);
   setStatus('در حال مغایرت‌گیری…','busy');
   await new Promise(function(res){setTimeout(res,20)});
   var result=R.build(c,a);
   state.result=result;
   renderSummary(result.summary);
   setStatus('آماده شد؛ فایل مغایرت‌گیری قابل دریافت است.','ok');
   if(dl){stampNow();dl.classList.remove('hidden')}
  }catch(err){
   console.error(err);
   setStatus('خطا: '+(err&&err.message?err.message:'مشکلی پیش آمد'),'err');
  }finally{if(run)run.disabled=false}
 }
 function doDownload(){
  var result=state.result;if(!result||!R)return;
  stampNow();
  try{
   var bytes=R.xlsxBytes(result.sheets);
   var blob=new Blob([bytes],{type:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'});
   var url=URL.createObjectURL(blob);
   var a=document.createElement('a');a.href=url;a.download='مغایرت‌گیری '+R.fileStamp()+'.xlsx';
   document.body.appendChild(a);a.click();a.remove();
   setTimeout(function(){URL.revokeObjectURL(url)},8000);
  }catch(err){console.error(err);setStatus('ساخت فایل اکسل ممکن نشد.','err')}
 }
 (function wire(){
  if(!$('aiAssistantSheet'))return;
  [['aiCompanyFile','aiCompanyName'],['aiAppFile','aiAppName']].forEach(function(p){
   var input=$(p[0]),label=$(p[1]);
   if(!input||!label)return;
   input.addEventListener('change',function(){
    var fn=input.files&&input.files[0]?input.files[0].name:'';
    label.textContent=fn||'فایلی انتخاب نشده';
    label.className=fn?'has':'';
   });
  });
  var run=$('aiRunBtn');if(run)run.addEventListener('click',doRun);
  var dl=$('aiDownloadBtn');if(dl)dl.addEventListener('click',doDownload);
  var openBtn=$('aiAssistantBtn');if(openBtn)openBtn.addEventListener('click',function(){setTimeout(stampNow,60)});
  stampNow();
  setInterval(stampNow,30000);
 })();
})();

boot();
})();
