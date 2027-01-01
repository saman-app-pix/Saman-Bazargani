/* ==========================================================================
   reconcile.js — مغایرت‌گیری هوشمند (اکسل شرکت ↔ اکسل اپ)
   ماژول مستقل و بدون وابستگی به بقیهٔ برنامه.
   خروجی: window.__samanRecon
   ========================================================================== */
(function (global) {
'use strict';

/* ---------- تنظیمات الگوریتم ---------- */
var TOL_AMOUNT = 1000;   /* کف اختلاف جزئی مجاز (ریال) */
var TOL_RATIO  = 0.001;  /* سقف نسبی اختلاف جزئی (۰٫۱٪ مبلغ) */
var GREEN_TOL  = 20000;  /* اختلاف زیر این مقدار → سبز (یکسان) */
var PASS1_DAYS = 3;      /* بازهٔ نزدیک تاریخ (برای یادداشت) */
var WINDOW_DAYS= 45;     /* بازهٔ تاریخ مجاز برای تطبیق */
var MISSING_GAP= 25;     /* امتیاز تاریخ برای سطر بدون تاریخ */
var MAX_GROUP  = 8;      /* بیشترین تعداد سطر در تجمیع */
var NODE_CAP   = 12000;  /* سقف گرهٔ جست‌وجو در هر تجمیع */
var SIGNED_DAYS= 14;     /* بازهٔ تاریخ برای تطبیق «جمع جبری» (بدهکار − بستانکار) */
var SIGNED_MAX_APP = 3;  /* بیشترین سطر اپ در تطبیق جبری */
var SIGNED_MAX_ITEM= 5;  /* بیشترین سطر/سند شرکت در تطبیق جبری */
var SIGNED_NODE_CAP= 40000; /* سقف گرهٔ جست‌وجو برای زیرمجموعه‌های ۳ تا ۵ سطری شرکت */
var SIGNED_CAND_CAP= 40;    /* سقف تطبیق‌های ثبت‌شده برای هر زیرمجموعهٔ اپ */

/* ---------- ابزارهای عددی و تاریخ ---------- */
function toLatin(s){return String(s==null?'':s).replace(/[۰-۹]/g,function(d){return String('۰۱۲۳۴۵۶۷۸۹'.indexOf(d))}).replace(/[٠-٩]/g,function(d){return String('٠١٢٣٤٥٦٧٨٩'.indexOf(d))})}
/* یکسان‌سازی حروف عربی/فارسی برای مقایسهٔ متن (ي→ی ، ك→ک ، ۀ/ة→ه) */
function normFa(s){return String(s==null?'':s).replace(/[\u064A\u0649]/g,'ی').replace(/\u0643/g,'ک').replace(/[\u0629\u06C0]/g,'ه').replace(/\u200c/g,' ').replace(/\s+/g,' ').trim()}
function pad2(n){return ('0'+Number(n)).slice(-2)}
function fmt(n){return String(Math.round(Number(n)||0)).replace(/\B(?=(\d{3})+(?!\d))/g,',')}
function normDate(v){var m=toLatin(v).match(/(\d{4})\s*[\/\-.]\s*(\d{1,2})\s*[\/\-.]\s*(\d{1,2})/);return m?(m[1]+'/'+pad2(m[2])+'/'+pad2(m[3])):''}
function toInt(v){var t=toLatin(v).replace(/[^0-9]/g,'');return t?Number(t):0}

function div(a,b){return ~~(a/b)}
function mod(a,b){return a-~~(a/b)*b}
function jalCal(jy,withoutLeap){
 var breaks=[-61,9,38,199,426,686,756,818,1111,1181,1210,1635,2060,2097,2192,2262,2324,2394,2456,3178];
 var bl=breaks.length,gy=jy+621,leapJ=-14,jp=breaks[0],jm,jump=0,leap=0,leapG,march,n,i;
 if(jy<jp||jy>=breaks[bl-1])return null;
 for(i=1;i<bl;i+=1){jm=breaks[i];jump=jm-jp;if(jy<jm)break;leapJ=leapJ+div(jump,33)*8+div(mod(jump,33),4);jp=jm}
 n=jy-jp;
 leapJ=leapJ+div(n,33)*8+div(mod(n,33)+3,4);
 if(mod(jump,33)===4&&jump-n===4)leapJ+=1;
 leapG=div(gy,4)-div((div(gy,100)+1)*3,4)-150;
 march=20+leapJ-leapG;
 if(!withoutLeap){if(jump-n<6)n=n-jump+div(jump+4,33)*33;leap=mod(mod(n+1,33)-1,4);if(leap===-1)leap=4}
 return {leap:leap,gy:gy,march:march};
}
function g2d(gy,gm,gd){var d=div((gy+div(gm-8,6)+100100)*1461,4)+div(153*mod(gm+9,12)+2,5)+gd-34840408;d=d-div(div(gy+100100+div(gm-8,6),100)*3,4)+752;return d}
function d2g(jdn){var j,i,gd,gm,gy;j=4*jdn+139361631;j=j+div(div(4*jdn+183187720,146097)*3,4)*4-3908;i=div(mod(j,1461),4)*5+308;gd=div(mod(i,153),5)+1;gm=mod(div(i,153),12)+1;gy=div(j,1461)-100100+div(8-gm,6);return {gy:gy,gm:gm,gd:gd}}
function j2d(jy,jm,jd){var r=jalCal(jy,true);if(!r)return NaN;return g2d(r.gy,3,r.march)+(jm-1)*31-div(jm,7)*(jm-7)+jd-1}
function d2j(jdn){var gy=d2g(jdn).gy,jy=gy-621,r=jalCal(jy,false),jdn1f=g2d(gy,3,r.march),jd,jm,k;k=jdn-jdn1f;if(k>=0){if(k<=185){jm=1+div(k,31);jd=mod(k,31)+1;return {jy:jy,jm:jm,jd:jd}}else{k-=186}}else{jy-=1;k+=179;if(r.leap===1)k+=1}jm=7+div(k,30);jd=mod(k,30)+1;return {jy:jy,jm:jm,jd:jd}}
function jalaliToGregorian(jy,jm,jd){var r=d2g(j2d(jy,jm,jd));return [r.gy,r.gm,r.gd]}
function gregorianToJalali(gy,gm,gd){var r=d2j(g2d(gy,gm,gd));return [r.jy,r.jm,r.jd]}
function daysBetween(a,b){
 if(!a||!b)return 99999;
 var A=a.split('/').map(Number),B=b.split('/').map(Number);
 if(A.length<3||B.length<3)return 99999;
 var ga=jalaliToGregorian(A[0],A[1],A[2]),gb=jalaliToGregorian(B[0],B[1],B[2]);
 if(isNaN(ga[0])||isNaN(gb[0]))return 99999;
 return Math.round((Date.UTC(ga[0],ga[1]-1,ga[2])-Date.UTC(gb[0],gb[1]-1,gb[2]))/86400000);
}
function shamsiNow(){var d=new Date(),j=gregorianToJalali(d.getFullYear(),d.getMonth()+1,d.getDate());return j[0]+'/'+pad2(j[1])+'/'+pad2(j[2])+' '+pad2(d.getHours())+':'+pad2(d.getMinutes())}
function fileStamp(){var d=new Date(),j=gregorianToJalali(d.getFullYear(),d.getMonth()+1,d.getDate());return j[0]+pad2(j[1])+pad2(j[2])+'-'+pad2(d.getHours())+pad2(d.getMinutes())}

/* ---------- خواندن فایل xlsx ---------- */
function xmlDoc(txt){return new DOMParser().parseFromString(txt,'application/xml')}

async function unzipXlsx(file){
 const buf=await file.arrayBuffer(),dv=new DataView(buf),u8=new Uint8Array(buf),entries={};
 let eocd=-1;
 for(let i=u8.length-22;i>=Math.max(0,u8.length-65557);i--){if(dv.getUint32(i,true)===0x06054b50){eocd=i;break}}
 if(eocd<0)throw Error('ساختار فایل اکسل معتبر نیست.');
 const count=dv.getUint16(eocd+10,true),cdOff=dv.getUint32(eocd+16,true);
 let p=cdOff;
 for(let n=0;n<count;n++){
  if(dv.getUint32(p,true)!==0x02014b50)throw Error('فهرست فایل اکسل قابل خواندن نیست.');
  const method=dv.getUint16(p+10,true),csize=dv.getUint32(p+20,true),nlen=dv.getUint16(p+28,true),elen=dv.getUint16(p+30,true),clen=dv.getUint16(p+32,true),lo=dv.getUint32(p+42,true);
  const name=new TextDecoder().decode(u8.slice(p+46,p+46+nlen));
  const lp=lo+30+dv.getUint16(lo+26,true)+dv.getUint16(lo+28,true);
  let raw=u8.slice(lp,lp+csize);
  if(method===8){
   if(!('DecompressionStream'in window))throw Error('مرورگر این دستگاه بازکردن فایل اکسل را پشتیبانی نمی‌کند.');
   const ds=new DecompressionStream('deflate-raw');
   raw=new Uint8Array(await new Response(new Blob([raw]).stream().pipeThrough(ds)).arrayBuffer());
  }else if(method!==0){throw Error('روش فشرده‌سازی فایل اکسل پشتیبانی نمی‌شود.')}
  entries[name]=new TextDecoder().decode(raw);
  p+=46+nlen+elen+clen;
 }
 return entries;
}

/* استخراج سطرهای اولین برگهٔ اکسل به‌صورت آرایه‌ای */
async function readRows(file){
 var z=await unzipXlsx(file);
 var shared=[];
 if(z['xl/sharedStrings.xml']){
  var sis=xmlDoc(z['xl/sharedStrings.xml']).getElementsByTagName('si');
  for(var i=0;i<sis.length;i++){
   var ts=sis[i].getElementsByTagName('t'),s='';
   for(var k=0;k<ts.length;k++)s+=ts[k].textContent;
   shared.push(s);
  }
 }
 var names=Object.keys(z).filter(function(n){return /^xl\/worksheets\/sheet\d+\.xml$/.test(n)});
 names.sort(function(a,b){return Number((a.match(/(\d+)\.xml$/)||[0,0])[1])-Number((b.match(/(\d+)\.xml$/)||[0,0])[1])});
 if(!names.length)throw Error('برگی در فایل اکسل پیدا نشد.');
 var rowsEl=xmlDoc(z[names[0]]).getElementsByTagName('row'),out=[];
 for(var r=0;r<rowsEl.length;r++){
  var cs=rowsEl[r].getElementsByTagName('c'),cells=[];
  for(var c=0;c<cs.length;c++){
   var cell=cs[c],ref=cell.getAttribute('r')||'',col=(ref.match(/[A-Z]+/)||['A'])[0],ix=0;
   for(var q=0;q<col.length;q++)ix=ix*26+col.charCodeAt(q)-64;
   ix--;
   var t=cell.getAttribute('t'),vEl=cell.getElementsByTagName('v')[0],v=vEl?vEl.textContent:'',val;
   if(t==='s'){val=shared[Number(v)]||''}
   else if(t==='inlineStr'){var tts=cell.getElementsByTagName('t'),s2='';for(var kk=0;kk<tts.length;kk++)s2+=tts[kk].textContent;val=s2}
   else{val=v}
   cells[ix]=val;
  }
  out.push(cells);
 }
 return out;
}

/* ---------- تشخیص ستون بر اساس نام سرستون ---------- */
function hi(header,names){
 for(var i=0;i<header.length;i++){
  var h=String(header[i]==null?'':header[i]).replace(/\s+/g,' ').trim();
  if(!h)continue;
  for(var k=0;k<names.length;k++){if(h.indexOf(names[k])>=0)return i}
 }
 return -1;
}

/* ---------- دسته‌بندی ماهیت سطرهای شرکت ---------- */
function companyCategory(s){
 s=normFa(s);
 if(/بابت\s*خرید/.test(s))return 'purchase';
 if(/برداشت\s*\/\s*واریز/.test(s))return 'driver';
 return 'other';
}
/* ماهیت سطرهای اپ: واریزی‌ها بدهکار، خرید و برداشت بستانکار */
function appSide(kind){
 var k=normFa(kind);
 if(k.indexOf('واریز')>=0)return 'debit';
 return 'credit';
}

/* ---------- تجزیهٔ اکسل شرکت ---------- */
function parseCompany(rows){
 var h=(rows[0]||[]).map(function(x){return String(x==null?'':x)});
 var ci={
  date:hi(h,['تاریخ سند','تاریخ']),sanad:hi(h,['شماره']),sharh:hi(h,['شرح']),
  debit:hi(h,['بدهکار']),credit:hi(h,['بستانکار']),manade:hi(h,['مانده'])
 };
 var manadeFound=ci.manade>=0;
 if(ci.date<0)ci.date=0;
 if(ci.sanad<0)ci.sanad=1;
 if(ci.sharh<0)ci.sharh=4;
 if(ci.debit<0)ci.debit=5;
 if(ci.credit<0)ci.credit=6;
 if(ci.manade<0)ci.manade=7;
 var list=[];
 for(var i=1;i<rows.length;i++){
  var r=rows[i]||[];
  var sharh=String(r[ci.sharh]==null?'':r[ci.sharh]).trim();
  var dateRaw=normDate(r[ci.date]);
  var debit=toInt(r[ci.debit]),credit=toInt(r[ci.credit]),manade=toInt(r[ci.manade]);
  if(!sharh&&!dateRaw&&!debit&&!credit)continue;
  if(/^مانده$/.test(sharh)||/مغایرت\s*حساب/.test(sharh))continue;
  list.push({
   row:i+1,date:dateRaw,descDate:normDate(sharh)||dateRaw,
   sanad:toLatin(r[ci.sanad]).replace(/[^0-9]/g,''),
   sharh:sharh,debit:debit,credit:credit,manade:manade,
   cat:companyCategory(sharh)
  });
 }
 var hasManade=manadeFound;
 if(hasManade){hasManade=false;for(var j=0;j<list.length;j++){if(list[j].manade){hasManade=true;break}}}
 return {list:list,cols:ci,hasManade:hasManade};
}

/* ---------- تجزیهٔ اکسل اپ ---------- */
function parseApp(rows){
 var h=(rows[0]||[]).map(function(x){return String(x==null?'':x)});
 var ci={
  date:hi(h,['تاریخ']),kind:hi(h,['نوع']),sharh:hi(h,['شرح']),
  amount:hi(h,['مبلغ']),debit:hi(h,['بدهکار']),credit:hi(h,['بستانکار']),manade:hi(h,['مانده'])
 };
 if(ci.date<0)ci.date=0;
 if(ci.kind<0)ci.kind=1;
 if(ci.sharh<0)ci.sharh=2;
 if(ci.amount<0&&ci.debit<0)ci.amount=3;
 var list=[],hasManade=false;
 for(var i=1;i<rows.length;i++){
  var r=rows[i]||[];
  var kind=String(r[ci.kind]==null?'':r[ci.kind]).trim();
  var date=normDate(r[ci.date]);
  var debit=(ci.debit>=0)?toInt(r[ci.debit]):0;
  var credit=(ci.credit>=0)?toInt(r[ci.credit]):0;
  var manade=(ci.manade>=0)?toInt(r[ci.manade]):0;
  var amt=(ci.amount>=0)?toInt(r[ci.amount]):(debit||credit);
  if(!kind&&!amt&&!manade)continue;
  /* جهت سطر از خود ستون‌های اکسل اپ خوانده می‌شود (نه از متن «نوع») */
  var side=(debit>0)?'debit':(credit>0?'credit':appSide(kind));
  /* مقدار جبری سطر: بدهکار − بستانکار (برای تطبیق جمع جبری چند سطری) */
  var svv=(ci.debit>=0||ci.credit>=0)?(debit-credit):(side==='debit'?amt:-amt);
  if(manade)hasManade=true;
  list.push({
   row:i+1,date:date,kind:kind,
   sharh:String(r[ci.sharh]==null?'':r[ci.sharh]).trim(),
   amount:amt,side:side,debit:debit,credit:credit,manade:manade,sv:svv,
   cells:r.slice(0)
  });
 }
 return {list:list,cols:ci,hasManade:hasManade,header:h};
}

/* ---------- شباهت متنی (پشتیبان امتیازدهی) ---------- */
function tokens(s){return normFa(s).replace(/[#()\-.,:;\/\\]/g,' ').split(/\s+/).filter(function(t){return t.length>=3})}
function textSim(a,b){
 var A=tokens(a),B=tokens(b);
 if(!A.length||!B.length)return 0;
 var set={},i,c=0;
 for(i=0;i<B.length;i++)set[B[i]]=1;
 for(i=0;i<A.length;i++)if(set[A[i]])c++;
 return c/Math.max(A.length,B.length);
}

/* ---------- بهترین زیرمجموعه برای رسیدن به مبلغ هدف ----------
   اولویت: کمترین تعداد سطر → کمترین اختلاف → کمترین فاصلهٔ تاریخ.
   ابتدا همهٔ جفت‌ها به‌صورت کامل بررسی می‌شوند تا کوچک‌ترین ترکیب ممکن (۲ سطر) از دست نرود. */
function bestSubset(pool,target,tol,maxGroup){
 var n=pool.length,i,j;
 if(n<2)return null;
 var bp=null;
 for(i=0;i<n;i++){
  for(j=i+1;j<n;j++){
   if(pool[i].grp&&pool[i].grp===pool[j].grp)continue;
   var pd=Math.abs(pool[i].amount+pool[j].amount-target);
   if(pd>tol)continue;
   var pg=pool[i].gap>pool[j].gap?pool[i].gap:pool[j].gap;
   if(!bp||pd<bp.diff||(pd===bp.diff&&pg<bp.maxGap))bp={idx:[i,j],sum:pool[i].amount+pool[j].amount,diff:pd,len:2,maxGap:pg};
  }
 }
 if(bp)return bp;
 var suf=new Array(n+1);suf[n]=0;
 for(i=n-1;i>=0;i--)suf[i]=suf[i+1]+pool[i].amount;
 var best=null,nodes=0,chosen=[],sum=0,maxGap=0,grpUsed={};
 function consider(){
  var diff=Math.abs(sum-target),len=chosen.length;
  if(diff<=tol&&(!best||len<best.len||(len===best.len&&(diff<best.diff||(diff===best.diff&&maxGap<best.maxGap))))){
   best={idx:chosen.slice(),sum:sum,diff:diff,len:len,maxGap:maxGap};
  }
 }
 function dfs(start){
  if(nodes++>NODE_CAP)return;
  if(sum>target+tol)return;
  if(chosen.length>=2)consider();
  if(sum>=target)return;
  if(chosen.length>=maxGroup)return;
  if(sum+suf[start]<target-tol)return;
  for(var k=start;k<n;k++){
   var v=pool[k],ns=sum+v.amount;
   if(v.grp&&grpUsed[v.grp])continue;
   if(ns<=target+tol){
    var pgv=maxGap;
    chosen.push(k);sum=ns;if(v.gap>maxGap)maxGap=v.gap;if(v.grp)grpUsed[v.grp]=1;
    dfs(k+1);
    chosen.pop();sum=ns-v.amount;maxGap=pgv;if(v.grp)grpUsed[v.grp]=0;
   }
   if(nodes>NODE_CAP)return;
  }
 }
 dfs(0);
 return best;
}

/* ---------- موتور اصلی ---------- */
function build(cRows,aRows){
 var pc=parseCompany(cRows);
 var comp=pc.list;
 var pcApp=parseApp(aRows);
 var app=pcApp.list;

 /* بازهٔ تاریخ اپ (برای تشخیص سطرهای درون/بیرون بازه در تطبیق) */
 var appDates=app.map(function(a){return a.date}).filter(Boolean).sort();
 var minD=appDates[0]||'',maxD=appDates[appDates.length-1]||'';
 function inRange(d){return !!d&&(!minD||!maxD||(d>=minD&&d<=maxD))}

 /* آیتم‌های شرکت: هر سطر بدهکار/بستانکار یک آیتم مستقل است.
    علاوه بر آن، سطرهای خرید یک سند که هم بدهکار و هم بستانکار دارند به‌صورت یک آیتم
    «نتیجهٔ سند» (بستانکار − بدهکار) هم در نظر گرفته می‌شوند تا هم تطبیق تک‌سطری و
    هم تطبیق با ماندهٔ سند ممکن باشد. */
 var items=[],bySanad={},compNote={},rowGrp={};
 function pushRow(r){
  var d0=r.descDate||r.date;
  /* سطر شرکتِ خارج از بازهٔ اپ هرگز کاندید تطبیق نمی‌شود (در ماندهٔ ابتدای بازه لحاظ شده است) */
  if(d0&&!inRange(d0))return;
  var amt=r.credit>0?r.credit:r.debit;
  items.push({side:r.credit>0?'credit':'debit',amount:amt,sv:(r.debit-r.credit),date:d0,cat:r.cat,rows:[r.row],label:r.sharh,kind:'row',sanad:r.sanad,grp:''});
 }
 comp.forEach(function(r){
  if(!r.debit&&!r.credit)return;
  if(r.cat==='purchase'&&r.sanad){if(!bySanad[r.sanad])bySanad[r.sanad]=[];bySanad[r.sanad].push(r)}
  else pushRow(r);
 });
 Object.keys(bySanad).forEach(function(k){
  var rows=bySanad[k],hasD=false,hasC=false;
  rows.forEach(function(r){if(r.debit>0)hasD=true;if(r.credit>0)hasC=true});
  var d=0,c=0,dt='',rs=[];
  rows.forEach(function(r){d+=r.debit;c+=r.credit;rs.push(r.row);if(!dt&&r.descDate)dt=r.descDate});
  if(hasD&&hasC){
   var net=c-d;
   if(net!==0&&(!dt||inRange(dt)))items.push({side:net>0?'credit':'debit',amount:Math.abs(net),sv:(d-c),date:dt,cat:'purchase',rows:rs,label:'سند '+k,kind:'sanad',sanad:k,grp:'s'+k,netCredit:c,netDebit:d});
   /* سطرهای این سند با آیتم «نتیجهٔ سند» هم‌گروه‌اند تا در یک ترکیب دوبار شمرده نشوند */
   rs.forEach(function(rw){compNote[rw]='یک سند: بستانکار '+fmt(c)+' − بدهکار '+fmt(d);rowGrp[rw]='s'+k});
  }
  rows.forEach(pushRow);
 });
 /* هر سطر خارج از سندهای دوسطیه یک گروه یکتا می‌گیرد */
 items.forEach(function(it,idx){if(!it.grp)it.grp=rowGrp[it.rows[0]]||('g'+idx)});

 /* --- وضعیت تطبیق --- */
 var nItems=items.length,nApps=app.length;
 var usedItem=[],usedRow={},appMatch=new Array(nApps),compLevel={},appLevel=new Array(nApps),appNote=new Array(nApps);
 var matches=[];
 comp.forEach(function(r){compLevel[r.row]=2});
 function itemFree(j){
  if(usedItem[j])return false;
  var rs=items[j].rows;
  for(var q=0;q<rs.length;q++)if(usedRow[rs[q]])return false;
  return true;
 }
 function useItem(j){usedItem[j]=true;var rs=items[j].rows;for(var q=0;q<rs.length;q++)usedRow[rs[q]]=true;}
 function pairGap(d1,d2){if(!d1||!d2)return MISSING_GAP;return Math.abs(daysBetween(d1,d2));}

 /* ---- ردهٔ ۰: اولویت «سند کامل» — پیش از تطبیق تک‌سطری، نتیجهٔ یک سند دوخطی
    (بستانکار − بدهکار) با سطر اپ تطبیق داده می‌شود. این کار جلوی تطبیق شانسی
    یک ردیفِ سند با مبلغ یک سطر دیگر را می‌گیرد. ---- */
 var t0=[];
 for(var k0=0;k0<nApps;k0++){
  var a0=app[k0];
  for(var j0=0;j0<nItems;j0++){
   var it0=items[j0];
   if(it0.kind!=='sanad')continue;
   if(it0.rows.length<2)continue;
   if(it0.side!==a0.side)continue;
   var d0=Math.abs(it0.amount-a0.amount);
   if(d0>GREEN_TOL)continue;
   var g0=pairGap(it0.date,a0.date);
   if(g0>WINDOW_DAYS)continue;
   t0.push({i:k0,j:j0,diff:d0,gap:g0,rows:it0.rows.length,sim:textSim(a0.sharh||a0.kind,it0.label||'')});
  }
 }
 t0.sort(function(x,y){
  if(x.diff!==y.diff)return x.diff-y.diff;
  if(x.rows!==y.rows)return x.rows-y.rows;
  if(x.gap!==y.gap)return x.gap-y.gap;
  return y.sim-x.sim;
 });
 t0.forEach(function(c){
  if(appMatch[c.i]||!itemFree(c.j))return;
  useItem(c.j);appMatch[c.i]={diff:c.diff,gap:c.gap};
  matches.push({apps:[c.i],items:[c.j],diff:c.diff,gap:c.gap,kind:'1:1s'});
 });

 /* ---- ردهٔ ۱: تطبیق تک‌به‌تک با اختلاف کمتر از ۲۰٬۰۰۰ ریال (سبز) ---- */
 var t1=[];
 for(var i=0;i<nApps;i++){
  var a=app[i];
  for(var j=0;j<nItems;j++){
   var it=items[j];
   if(it.side!==a.side)continue;
   var diff=Math.abs(it.amount-a.amount);
   if(diff>GREEN_TOL)continue;
   var g=pairGap(it.date,a.date);
   if(g>WINDOW_DAYS)continue;
   t1.push({i:i,j:j,diff:diff,gap:g,rows:it.rows.length,sim:textSim(a.sharh||a.kind,it.label||'')});
  }
 }
 t1.sort(function(x,y){
  if(x.diff!==y.diff)return x.diff-y.diff;
  if(x.rows!==y.rows)return x.rows-y.rows;
  if(x.gap!==y.gap)return x.gap-y.gap;
  return y.sim-x.sim;
 });
 t1.forEach(function(c){
  if(appMatch[c.i]||!itemFree(c.j))return;
  useItem(c.j);appMatch[c.i]={diff:c.diff,gap:c.gap};
  matches.push({apps:[c.i],items:[c.j],diff:c.diff,gap:c.gap,kind:'1:1'});
 });

 /* ---- ردهٔ ۲: تجمیع (چند سطر اپ ↔ یک سطر شرکت و برعکس) با اختلاف کمتر از ۲۰٬۰۰۰ ---- */
 function poolAppsFor(it){
  var pool=[];
  for(var i=0;i<nApps;i++){
   if(appMatch[i])continue;
   var a=app[i];
   if(a.side!==it.side)continue;
   if(a.amount>it.amount+GREEN_TOL)continue;
   var g=pairGap(it.date,a.date);
   if(g>WINDOW_DAYS)continue;
   pool.push({ref:i,amount:a.amount,gap:g});
  }
  pool.sort(function(x,y){return y.amount-x.amount});
  return pool;
 }
 function poolItemsFor(a){
  var pool=[];
  for(var j=0;j<nItems;j++){
   var it=items[j];
   if(!itemFree(j))continue;
   if(it.side!==a.side)continue;
   if(it.amount>a.amount+GREEN_TOL)continue;
   var g=pairGap(it.date,a.date);
   if(g>WINDOW_DAYS)continue;
   pool.push({ref:j,amount:it.amount,gap:g,grp:it.grp});
  }
  pool.sort(function(x,y){return y.amount-x.amount});
  return pool;
 }
 /* گارد اعتماد برای تطبیق‌های تجمیعی (چند سطر شرکت ↔ یک سطر اپ):
    - «خرید»: باید حداقل یک سطر شرکت نزدیک تاریخ اپ باشد (حداکثر NEAR_DAYS روز فاصله).
    - «برداشت»: هیچ سطری از شرکت نباید بعد از تاریخ سطر اپ باشد (پرداخت بعد از سند مقابل ممکن نیست).
    - «فاکتور رسمی»: تجمیع نمی‌شود؛ فقط تک‌سند/نتیجهٔ سند. */
 var NEAR_DAYS=14;
 function aggTrusted(a,itemIdxs){
  var k=normFa(a.kind),ad=a.date,hasFuture=false,minGap=99999;
  for(var q=0;q<itemIdxs.length;q++){
   var d=items[itemIdxs[q]].date;
   if(!d||!ad)continue;
   var g=Math.abs(daysBetween(d,ad));
   if(g<minGap)minGap=g;
   if(d>ad)hasFuture=true;
  }
  var near=minGap<=NEAR_DAYS;
  if(k.indexOf('فاکتور')>=0)return false;              /* فاکتور رسمی فقط تک‌سند/نتیجهٔ سند */
  if(k.indexOf('خرید')>=0&&!near)return false;         /* خرید: نیاز به لنگر تاریخ نزدیک */
  if(k.indexOf('برداشت')>=0&&hasFuture)return false;   /* برداشت نمی‌تواند سندِ بعد از خودش را تسویه کند */
  return true;
 }
 /* همان قاعدهٔ زمانی برای تطبیق تقریبی تک‌به‌تک (برداشت/فاکتور نباید سند بعد از خود را بگیرد) */
 function fuzzyTrusted(a,j){
  var k=normFa(a.kind),d=items[j].date;
  if(!d||!a.date)return true;
  if((k.indexOf('برداشت')>=0||k.indexOf('فاکتور')>=0)&&d>a.date)return false;
  return true;
 }
 var t2=[];
 for(var j2=0;j2<nItems;j2++){
  var it2=items[j2];
  if(!itemFree(j2))continue;
  var pa=poolAppsFor(it2);
  if(pa.length<2)continue;
  var bs=bestSubset(pa,it2.amount,GREEN_TOL,MAX_GROUP);
  if(!bs)continue;
  t2.push({apps:bs.idx.map(function(x){return pa[x].ref}),items:[j2],diff:bs.diff,gap:bs.maxGap,rows:bs.len+1,kind:'1C:nA'});
 }
 for(var i3=0;i3<nApps;i3++){
  if(appMatch[i3])continue;
  var a3=app[i3];
  var pi=poolItemsFor(a3);
  if(pi.length<2)continue;
  var bs2=bestSubset(pi,a3.amount,GREEN_TOL,MAX_GROUP);
  if(!bs2)continue;
  t2.push({apps:[i3],items:bs2.idx.map(function(x){return pi[x].ref}),diff:bs2.diff,gap:bs2.maxGap,rows:bs2.len+1,kind:'nC:1A'});
 }
 t2.sort(function(x,y){
  if(x.diff!==y.diff)return x.diff-y.diff;
  if(x.rows!==y.rows)return x.rows-y.rows;
  return x.gap-y.gap;
 });
 t2.forEach(function(c){
  var q;
  for(q=0;q<c.apps.length;q++)if(appMatch[c.apps[q]])return;
  for(q=0;q<c.items.length;q++)if(!itemFree(c.items[q]))return;
  if(c.kind==='nC:1A'&&!aggTrusted(app[c.apps[0]],c.items))return;
  c.apps.forEach(function(x){appMatch[x]={diff:c.diff,gap:c.gap}});
  c.items.forEach(useItem);
  matches.push(c);
 });

 /* ---- ردهٔ ۲ب: تلاش مجدد برای اپ‌های جامانده با آیتم‌های آزاد (رفع تعارض چیدمان حریصانه) ---- */
 for(var round=0;round<4;round++){
  var progressed=false,pending=[];
  for(var pi=0;pi<nApps;pi++)if(!appMatch[pi])pending.push(pi);
  if(!pending.length)break;
  pending.sort(function(x,y){return app[y].amount-app[x].amount});
  pending.forEach(function(ii){
   if(appMatch[ii])return;
   var aa=app[ii];
   var pool=poolItemsFor(aa);
   if(pool.length<2)return;
   var b=bestSubset(pool,aa.amount,GREEN_TOL,MAX_GROUP);
   if(!b)return;
   var its=b.idx.map(function(x){return pool[x].ref});
   if(!aggTrusted(aa,its))return;
   its.forEach(useItem);
   appMatch[ii]={diff:b.diff,gap:b.maxGap};
   matches.push({apps:[ii],items:its,diff:b.diff,gap:b.maxGap,kind:'nC:1A'});
   progressed=true;
  });
  if(!progressed)break;
 }

 /* ---- ردهٔ ۳: اختلاف جزئی مبلغ (بیش از ۲۰٬۰۰۰ تا سقف مجاز) → تقریبی (زرد) ---- */
 var t3=[];
 for(var i4=0;i4<nApps;i4++){
  if(appMatch[i4])continue;
  var a4=app[i4];
  var tol=Math.max(TOL_AMOUNT,Math.round(a4.amount*TOL_RATIO));
  for(var j4=0;j4<nItems;j4++){
   var it4=items[j4];
   if(!itemFree(j4)||it4.side!==a4.side)continue;
   var diff4=Math.abs(it4.amount-a4.amount);
   if(diff4>tol)continue;
   var g4=pairGap(it4.date,a4.date);
   if(g4>WINDOW_DAYS)continue;
   t3.push({i:i4,j:j4,diff:diff4,gap:g4,rows:it4.rows.length,sim:textSim(a4.sharh||a4.kind,it4.label||'')});
  }
 }
 t3.sort(function(x,y){
  if(x.diff!==y.diff)return x.diff-y.diff;
  if(x.rows!==y.rows)return x.rows-y.rows;
  if(x.gap!==y.gap)return x.gap-y.gap;
  return y.sim-x.sim;
 });
 t3.forEach(function(c){
  if(appMatch[c.i]||!itemFree(c.j))return;
  if(!fuzzyTrusted(app[c.i],c.j))return;
  useItem(c.j);appMatch[c.i]={diff:c.diff,gap:c.gap};
  matches.push({apps:[c.i],items:[c.j],diff:c.diff,gap:c.gap,kind:'1:1f'});
 });

 /* ---- ردهٔ ۴: تطبیق «جمع جبری» (بدهکار − بستانکار) ----
    چند سطر اپ (تا ۳ سطر، با هر جهتی) با جمع جبری چند سطر/سند شرکت (تا ۲ آیتم) مقایسه می‌شود.
    برای پول کارت رانندگان و برداشت‌ها که در اکسل شرکت به یک سند «برداشت/واریز» تبدیل می‌شوند
    لازم است: مثلاً ۱۱٬۳۷۶٬۲۱۳٬۷۱۵ بدهکار اپ با ۵٬۵۰۰٬۰۰۰٬۰۰۰ بستانکار اپ = ۵٬۸۷۶٬۲۱۳٬۷۱۵ شرکت. */
 var sgApps=[],sgItems=[];
 for(var si5=0;si5<nApps;si5++)if(!appMatch[si5])sgApps.push(si5);
 for(var sj5=0;sj5<nItems;sj5++)if(itemFree(sj5))sgItems.push(sj5);
 function svSpanOf(dates){var mn='',mx='';for(var q=0;q<dates.length;q++){var d=dates[q];if(!d)return 99999;if(!mn||d<mn)mn=d;if(!mx||d>mx)mx=d}return Math.abs(daysBetween(mn,mx))}
 var sgAppSubs=[];
 for(var x1=0;x1<sgApps.length;x1++){
  var ga1=sgApps[x1];
  sgAppSubs.push({idx:[ga1],sv:app[ga1].sv,dates:[app[ga1].date]});
  for(var x2=x1+1;x2<sgApps.length;x2++){
   var ga2=sgApps[x2];
   if(svSpanOf([app[ga1].date,app[ga2].date])>SIGNED_DAYS)continue;
   sgAppSubs.push({idx:[ga1,ga2],sv:app[ga1].sv+app[ga2].sv,dates:[app[ga1].date,app[ga2].date]});
   if(SIGNED_MAX_APP<3)continue;
   for(var x3=x2+1;x3<sgApps.length;x3++){
    var ga3=sgApps[x3],ds3=[app[ga1].date,app[ga2].date,app[ga3].date];
    if(svSpanOf(ds3)>SIGNED_DAYS)continue;
    sgAppSubs.push({idx:[ga1,ga2,ga3],sv:app[ga1].sv+app[ga2].sv+app[ga3].sv,dates:ds3});
   }
  }
 }
 var sgItemSubs=[];
 for(var y1=0;y1<sgItems.length;y1++){
  var sj1=sgItems[y1];
  sgItemSubs.push({idx:[sj1],sv:items[sj1].sv,dates:[items[sj1].date],sanadOnly:items[sj1].kind==='sanad'});
  for(var y2=y1+1;y2<sgItems.length;y2++){
   var sj2=sgItems[y2];
   if(items[sj1].grp&&items[sj1].grp===items[sj2].grp)continue;
   sgItemSubs.push({idx:[sj1,sj2],sv:items[sj1].sv+items[sj2].sv,dates:[items[sj1].date,items[sj2].date],sanadOnly:(items[sj1].kind==='sanad'&&items[sj2].kind==='sanad')});
  }
 }
 sgItemSubs.sort(function(x,y){return x.sv-y.sv});
 function sgLower(v){var lo=0,hi=sgItemSubs.length;while(lo<hi){var md=(lo+hi)>>1;if(sgItemSubs[md].sv<v)lo=md+1;else hi=md}return lo}
 var sgCand=[];
 sgAppSubs.forEach(function(asg){
  var base=Math.abs(asg.sv)||1;
  var tol=Math.max(TOL_AMOUNT,Math.round(base*TOL_RATIO));
  var lo=sgLower(asg.sv-tol),hi=sgLower(asg.sv+tol+1);
  for(var q=lo;q<hi&&q<sgItemSubs.length;q++){
   var isg=sgItemSubs[q];
   var df=Math.abs(isg.sv-asg.sv);
   if(df>tol)continue;
   if(df>GREEN_TOL&&!isg.sanadOnly)continue;   /* باند زرد فقط وقتی سمت شرکت «سند کامل» باشد */
   var sp=svSpanOf(asg.dates.concat(isg.dates));
   if(sp>SIGNED_DAYS)continue;
   sgCand.push({apps:asg.idx,items:isg.idx,diff:df,gap:sp});
  }
 });

 /* زیرمجموعه‌های ۳ تا ۵ سطری شرکت: جست‌وجوی هدفمند با هرس.
    بعضی خریدهای اپ در اکسل شرکت به چند سند خرید جدا شکسته شده‌اند؛ مثلاً سه سطر
    خرید اپ با پنج سند خرید شرکت جمع جبری یکسان دارند و با قاعدهٔ ۱ یا ۲ سطری
    شرکت پیدا نمی‌شوند. */
 sgAppSubs.forEach(function(asg){
  var base=Math.abs(asg.sv)||1;
  var tol=Math.max(TOL_AMOUNT,Math.round(base*TOL_RATIO));
  var mn='',mx='';
  for(var qa=0;qa<asg.dates.length;qa++){var da=asg.dates[qa];if(!da)return;if(!mn||da<mn)mn=da;if(!mx||da>mx)mx=da}
  /* فقط آیتم‌هایی که می‌توانند در پنجرهٔ SIGNED_DAYS روزهٔ همین تطبیق جا شوند */
  var cand=[];
  for(var qb=0;qb<sgItems.length;qb++){
   var jb=sgItems[qb],itb=items[jb];
   if(!itb.date)continue;
   if(daysBetween(itb.date,mn)>SIGNED_DAYS)continue;
   if(daysBetween(mx,itb.date)>SIGNED_DAYS)continue;
   cand.push(jb);
  }
  if(cand.length<3)return;
  cand.sort(function(x,y){return items[x].sv-items[y].sv});
  var nC=cand.length,pre=[0];
  for(var qc=0;qc<nC;qc++)pre.push(pre[qc]+items[cand[qc]].sv);
  /* کمترین/بیشترین جمع با k آیتم از بازهٔ [i..nC) */
  function sumLo(i,k){return k<=nC-i?(pre[i+k]-pre[i]):null}
  function sumHi(i,k){return k<=nC-i?(pre[nC]-pre[nC-k]):null}
  var nodes=0,recs=0,pick=[],pdates=[],grpUsed={};
  function deepRec(start,depth,sum){
   if(nodes++>SIGNED_NODE_CAP||recs>=SIGNED_CAND_CAP)return;
   if(depth>=3){
    var df=Math.abs(sum-asg.sv);
    if(df<=tol){
     var allSanad=true;
     for(var qd=0;qd<pick.length;qd++)if(items[pick[qd]].kind!=='sanad'){allSanad=false;break}
     if(df<=GREEN_TOL||allSanad){
      var sp=svSpanOf(asg.dates.concat(pdates));
      if(sp<=SIGNED_DAYS){recs++;sgCand.push({apps:asg.idx,items:pick.slice(),diff:df,gap:sp})}
     }
    }
   }
   if(depth>=SIGNED_MAX_ITEM)return;
   var r=SIGNED_MAX_ITEM-depth,avail=nC-start;
   if(avail<r)r=avail;
   if(r>0){
    var lo=null,hi=null;
    for(var kk=1;kk<=r;kk++){
     var l1=sumLo(start,kk),h1=sumHi(start,kk);
     if(l1!==null&&(lo===null||l1<lo))lo=l1;
     if(h1!==null&&(hi===null||h1>hi))hi=h1;
    }
    if(hi===null)return;
    if(sum+hi<asg.sv-tol)return;
    if(lo!==null&&sum+lo>asg.sv+tol)return;
   }
   for(var k=start;k<nC;k++){
    var jc=cand[k],itc=items[jc];
    if(itc.grp&&grpUsed[itc.grp])continue;
    pick.push(jc);pdates.push(itc.date);if(itc.grp)grpUsed[itc.grp]=1;
    deepRec(k+1,depth+1,sum+itc.sv);
    pick.pop();pdates.pop();if(itc.grp)grpUsed[itc.grp]=0;
    if(nodes>SIGNED_NODE_CAP||recs>=SIGNED_CAND_CAP)return;
   }
  }
  deepRec(0,0,0);
 });

 sgCand.sort(function(x,y){
  if(x.diff!==y.diff)return x.diff-y.diff;
  if(x.apps.length!==y.apps.length)return x.apps.length-y.apps.length;
  if(x.items.length!==y.items.length)return x.items.length-y.items.length;
  return x.gap-y.gap;
 });
 sgCand.forEach(function(c){
  var q;
  for(q=0;q<c.apps.length;q++)if(appMatch[c.apps[q]])return;
  for(q=0;q<c.items.length;q++)if(!itemFree(c.items[q]))return;
  c.apps.forEach(function(x){appMatch[x]={diff:c.diff,gap:c.gap}});
  c.items.forEach(useItem);
  matches.push({apps:c.apps,items:c.items,diff:c.diff,gap:c.gap,kind:'sig'});
 });

 /* --- یادداشت هر تطبیق --- */
 function noteOf(m){
  var diffNote=m.diff>0?('اختلاف مبلغ '+fmt(m.diff)+' ریال'):'';
  if(m.kind==='1:1'||m.kind==='1:1f'||m.kind==='1:1s'){
   var it=items[m.items[0]],a=app[m.apps[0]];
   var noDate=!it.date;
   var dateNote=(!noDate&&m.gap>PASS1_DAYS)?(' و اختلاف تاریخ '+fmt(m.gap)+' روز'):'';
   var n=diffNote?diffNote+dateNote:(m.gap>PASS1_DAYS&&!noDate?'مبلغ یکسان؛ اختلاف تاریخ '+fmt(m.gap)+' روز':'');
   if(noDate)n=(n?n+'؛ ':'')+'سطر شرکت بدون تاریخ';
   return n;
  }
  var appRows=m.apps.map(function(x){return app[x].row}).sort(function(x,y){return x-y});
  var cRows=[];m.items.forEach(function(j){items[j].rows.forEach(function(rw){if(cRows.indexOf(rw)<0)cRows.push(rw)})});
  cRows.sort(function(x,y){return x-y});
  var coLbl='سطر '+cRows.join(' و ')+' شرکت';
  var tail=m.diff>0?('؛ اختلاف مبلغ '+fmt(m.diff)+' ریال'):'';
  if(m.kind==='1C:nA'){
   var sA=0;m.apps.forEach(function(x){sA+=app[x].amount});
   return 'جمع سطرهای '+appRows.join(' و ')+' اپ ('+fmt(sA)+') ↔ '+coLbl+tail;
  }
  if(m.kind==='sig'){
   var sAs=0;m.apps.forEach(function(x){sAs+=app[x].sv});
   var sCs=0;m.items.forEach(function(j){sCs+=items[j].sv});
   return 'جمع جبری سطرهای '+appRows.join(' و ')+' اپ ('+fmt(sAs)+') ↔ '+coLbl+' ('+fmt(sCs)+')'+(tail?tail.replace(/^؛ /,'؛ '):'');
  }
  var sC=0;m.items.forEach(function(j){sC+=items[j].amount});
  return coLbl+' ('+fmt(sC)+') ↔ سطر '+app[m.apps[0]].row+' اپ'+tail;
 }

 /* --- ثبت رنگ و یادداشت تطبیق‌ها --- */
 matches.forEach(function(m){
  var level=m.diff<GREEN_TOL?1:3;
  var note=noteOf(m);
  m.apps.forEach(function(x){appLevel[x]=level;appNote[x]=note});
  m.items.forEach(function(j){
   var it=items[j];
   var base=(it.kind==='sanad')?('یک سند: بستانکار '+fmt(it.netCredit)+' − بدهکار '+fmt(it.netDebit)):'';
   it.rows.forEach(function(rw){compLevel[rw]=level;compNote[rw]=base?(base+(note?' — '+note:'')):note});
  });
 });

 /* سطرهای شرکتِ بی‌طرف بیرون از بازهٔ اپ */
 comp.forEach(function(r){var d0=r.descDate||r.date;if(d0&&!inRange(d0))compLevel[r.row]=0;});

 /* --- ماندهٔ اکسل اپ: از ماندهٔ اکسل شرکت در ابتدای بازه شروع می‌شود --- */
 var openManade=0,openDate='';
 if(pc.hasManade){
  comp.forEach(function(r){if(r.date&&minD&&r.date<minD&&r.manade){openManade=r.manade;openDate=r.date}});
 }
 /* ترتیب زمانی: فایل خروجی اپ «جدیدترین سطر اول» است؛ داخل یک روز هم باید برعکس شود */
 var appDesc=app.length>1&&(app[0].date||'')>(app[app.length-1].date||'');
 var aOrder=app.map(function(a,i){return i});
 aOrder.sort(function(x,y){var dx=app[x].date||'',dy=app[y].date||'';if(dx!==dy)return dx<dy?-1:1;return appDesc?y-x:x-y});
 var run=openManade;
 aOrder.forEach(function(i){var a=app[i];run+=(a.side==='debit'?a.amount:-a.amount);a.mandeCalc=run});
 /* ماندهٔ پایانی اکسل اپ: از خود فایل اپ خوانده می‌شود = ماندهٔ واقعی اپ + ماندهٔ اشخاص
    (آخرین سطری که ستون «مانده» دارد؛ یعنی همان سطر پایانی «بدهی اشخاص») */
 var appClose=run,appCloseDate='';
 if(pcApp.hasManade){
  for(var qi=app.length-1;qi>=0;qi--){
   var aq=app[qi];
   if(!aq.manade)continue;
   appClose=aq.manade;appCloseDate=aq.date||'';break;
  }
 }

 /* --- جمع‌ها (از خود ستون‌های اکسل؛ در نبود ستون، از جهت سطر) --- */
 var appDebit=0,appCredit=0;
 app.forEach(function(a){appDebit+=a.debit||0;appCredit+=a.credit||0});
 if(!appDebit&&!appCredit)app.forEach(function(a){if(a.side==='debit')appDebit+=a.amount;else appCredit+=a.amount});
 var compDebit=0,compCredit=0;
 comp.forEach(function(r){if(!inRange(r.descDate||r.date))return;if(r.debit)compDebit+=r.debit;if(r.credit)compCredit+=r.credit});
 var compClose=openManade+(compDebit-compCredit),compCloseDate='';
 if(pc.hasManade){
  comp.forEach(function(r){if(r.date&&maxD&&r.date<=maxD&&r.manade){compClose=r.manade;compCloseDate=r.date}});
 }

 /* --- برگهٔ ۱: اکسل شرکت --- */
 var s1=[['تاریخ سند','شماره سند','شرح','بدهکار','بستانکار','مانده','وضعیت تطبیق','یادداشت تطبیق']],s1s=[5];
 comp.forEach(function(r){
  var lvl=(compLevel[r.row]==null)?2:compLevel[r.row];
  s1.push([r.date||'',r.sanad||'',r.sharh||'',r.debit?{n:r.debit}:'',r.credit?{n:r.credit}:'',r.manade?{n:r.manade}:'',lvl===1?'یکسان':lvl===3?'تقریبی':lvl===0?'خارج از بازهٔ اپ':'مغایرت',compNote[r.row]||'']);
  s1s.push(lvl);
 });

 /* --- برگهٔ ۲: اکسل اپ — عیناً کپی خود اکسل اپ (+ دو ستون وضعیت تطبیق) --- */
 var appHead=(aRows[0]||[]).map(function(x){return String(x==null?'':x)});
 var nAppCols=appHead.length;
 if(!nAppCols||!appHead.join('').replace(/\s/g,'')){appHead=['تاریخ','نوع','شرح','بدهکار (ریال)','بستانکار (ریال)','مانده (ریال)','ریز / وضعیت'];nAppCols=appHead.length;}
 function cellOut(v){
  var sv=String(v==null?'':v);
  if(/^-?\d+$/.test(sv))return {n:Number(sv)};
  return sv;
 }
 var s2=[appHead.concat(['وضعیت تطبیق','یادداشت تطبیق'])],s2s=[5];
 app.forEach(function(a,i){
  var lvl=(appLevel[i]==null)?2:appLevel[i];
  var cells=[];
  for(var cq=0;cq<nAppCols;cq++)cells.push(cellOut(a.cells?a.cells[cq]:''));
  cells.push(lvl===1?'یکسان':lvl===3?'تقریبی':'مغایرت');
  cells.push(appNote[i]||'');
  s2.push(cells);s2s.push(lvl);
 });
 var appW0=[12,24,52,20,20,20,52],w2=[];
 for(var wq=0;wq<nAppCols;wq++)w2.push(appW0[wq]||20);
 w2.push(14);w2.push(46);

 /* --- برگهٔ ۳: مغایرت‌ها --- */
 var s3=[['ردیف','منبع','شماره سطر اکسل','شرح','مبلغ','وضعیت']],s3s=[5],k=0;
 app.forEach(function(a,i){
  if(appLevel[i]!=null)return;
  k++;
  s3.push([k,'اکسل اپ',a.row,a.kind+(a.sharh?' — '+a.sharh:''),{n:a.amount},'در اکسل شرکت پیدا نشد']);
  s3s.push(2);
 });
 comp.forEach(function(r){
  if(compLevel[r.row]!==2)return;
  k++;
  s3.push([k,'اکسل شرکت',r.row,r.sharh||'',{n:(r.credit>0?r.credit:r.debit)},'در اکسل اپ پیدا نشد']);
  s3s.push(2);
 });
 app.forEach(function(a,i){
  if(appLevel[i]===3){
   k++;
   s3.push([k,'هر دو',a.row,a.kind+(a.sharh?' — '+a.sharh:''),{n:a.amount},'تطبیق تقریبی — '+appNote[i]]);
   s3s.push(3);
  }else if(appLevel[i]===1&&appNote[i]){
   k++;
   s3.push([k,'هر دو',a.row,a.kind+(a.sharh?' — '+a.sharh:''),{n:a.amount},'مبلغ یکسان — '+appNote[i]]);
   s3s.push(1);
  }
 });
 s3.push([]);s3s.push(0);
 s3.push(['','','','جمع بدهکار اکسل اپ',{n:appDebit},'']);s3s.push(4);
 s3.push(['','','','جمع بستانکار اکسل اپ',{n:appCredit},'']);s3s.push(4);
 s3.push(['','','','ماندهٔ ابتدای بازه (از اکسل شرکت'+(openDate?' — آخرین سطر تا '+openDate:'')+')',{n:openManade},'']);s3s.push(4);
 s3.push(['','','','ماندهٔ پایانی اکسل اپ',{n:appClose},'']);s3s.push(4);
 s3.push(['','','','ماندهٔ پایانی اکسل شرکت'+(compCloseDate?' — '+compCloseDate:''),{n:compClose},'']);s3s.push(4);
 s3.push(['','','','اختلاف ماندهٔ پایانی',{n:appClose-compClose},'']);s3s.push(2);

 var exact=0,fuzzy=0,unmatchedApp=0;
 for(var q=0;q<nApps;q++){if(appLevel[q]===1)exact++;else if(appLevel[q]===3)fuzzy++;else unmatchedApp++;}
 var unmatchedComp=0;
 comp.forEach(function(r){if(compLevel[r.row]===2)unmatchedComp++});

 return {
  sheets:[
   {name:'اکسل شرکت',rows:s1,rowStyle:s1s,widths:[12,11,52,20,20,20,14,46]},
   {name:'اکسل اپ',rows:s2,rowStyle:s2s,widths:w2},
   {name:'مغایرت‌ها',rows:s3,rowStyle:s3s,widths:[6,12,16,50,20,40]}
  ],
  summary:{
   appRows:app.length,compRows:comp.length,
   exact:exact,fuzzy:fuzzy,unmatchedApp:unmatchedApp,unmatchedComp:unmatchedComp,
   appDebit:appDebit,appCredit:appCredit,
   compDebit:compDebit,compCredit:compCredit,
   openManade:openManade,openDate:openDate,
   appMande:appClose,compMande:compClose,diff:appClose-compClose,
   minDate:minD,maxDate:maxD
  }
 };
}

/* ---------- نوشتن فایل xlsx چندبرگه با رنگ ---------- */
var __crcTable=null;
function crc32(u8){
 if(!__crcTable){__crcTable=new Uint32Array(256);for(var n=0;n<256;n++){var c=n;for(var k=0;k<8;k++)c=(c&1)?(0xEDB88320^(c>>>1)):(c>>>1);__crcTable[n]=c>>>0}}
 var x=0xFFFFFFFF;
 for(var i=0;i<u8.length;i++)x=(x>>>8)^__crcTable[(x^u8[i])&0xFF];
 return (x^0xFFFFFFFF)>>>0;
}
function xmlEsc(s){return String(s==null?'':s).replace(/[&<>"']/g,function(m){return ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&apos;'}[m])})}
function colName(i){var s='';i++;while(i>0){var r=(i-1)%26;s=String.fromCharCode(65+r)+s;i=Math.floor((i-1)/26)}return s}

function zipStore(files){
 var parts=[],central=[],offset=0,now=new Date();
 var dosTime=((now.getHours()<<11)|(now.getMinutes()<<5)|(Math.floor(now.getSeconds()/2)))&0xFFFF;
 var dosDate=((((now.getFullYear()-1980)&0x7f)<<9)|(((now.getMonth()+1)&0x0f)<<5)|(now.getDate()&0x1f))&0xFFFF;
 files.forEach(function(f){
  var nb=f.nameBytes,data=f.data,crc=crc32(data);
  var local=new Uint8Array(30+nb.length),dv=new DataView(local.buffer);
  dv.setUint32(0,0x04034b50,true);dv.setUint16(4,20,true);dv.setUint16(6,0x0800,true);dv.setUint16(8,0,true);
  dv.setUint16(10,dosTime,true);dv.setUint16(12,dosDate,true);dv.setUint32(14,crc,true);
  dv.setUint32(18,data.length,true);dv.setUint32(22,data.length,true);dv.setUint16(26,nb.length,true);dv.setUint16(28,0,true);
  local.set(nb,30);parts.push(local);parts.push(data);
  var cd=new Uint8Array(46+nb.length),cv=new DataView(cd.buffer);
  cv.setUint32(0,0x02014b50,true);cv.setUint16(4,20,true);cv.setUint16(6,20,true);cv.setUint16(8,0x0800,true);cv.setUint16(10,0,true);
  cv.setUint16(12,dosTime,true);cv.setUint16(14,dosDate,true);cv.setUint32(16,crc,true);cv.setUint32(20,data.length,true);cv.setUint32(24,data.length,true);
  cv.setUint16(28,nb.length,true);cv.setUint16(30,0,true);cv.setUint16(32,0,true);cv.setUint16(34,0,true);cv.setUint16(36,0,true);
  cv.setUint32(38,0,true);cv.setUint32(42,offset,true);
  cd.set(nb,46);central.push(cd);
  offset+=local.length+data.length;
 });
 var cdSize=central.reduce(function(a,c){return a+c.length},0);
 var end=new Uint8Array(22),ev=new DataView(end.buffer);
 ev.setUint32(0,0x06054b50,true);ev.setUint16(4,0,true);ev.setUint16(6,0,true);
 ev.setUint16(8,files.length,true);ev.setUint16(10,files.length,true);
 ev.setUint32(12,cdSize,true);ev.setUint32(16,offset,true);ev.setUint16(20,0,true);
 var all=parts.concat(central);all.push(end);
 var total=all.reduce(function(a,p){return a+p.length},0),out=new Uint8Array(total),pos=0;
 all.forEach(function(p){out.set(p,pos);pos+=p.length});
 return out;
}

function sheetXml(sheet){
 var rows=sheet.rows||[],rs=sheet.rowStyle||[],body='';
 for(var ri=0;ri<rows.length;ri++){
  var row=rows[ri]||[],st=rs[ri]||0,cells='';
  for(var ci=0;ci<row.length;ci++){
   var cell=row[ci],ref=colName(ci)+(ri+1),sf=st?(' s="'+st+'"'):'';
   if(cell&&typeof cell==='object'&&cell.n!=null&&cell.n!==''){
    cells+='<c r="'+ref+'"'+sf+'><v>'+Number(cell.n)+'</v></c>';
   }else{
    var v=cell&&typeof cell==='object'?(cell.t!=null?cell.t:''):cell;
    cells+='<c r="'+ref+'"'+sf+' t="inlineStr"><is><t xml:space="preserve">'+xmlEsc(v==null?'':v)+'</t></is></c>';
   }
  }
  body+='<row r="'+(ri+1)+'">'+cells+'</row>';
 }
 var cols='';
 (sheet.widths||[]).forEach(function(w,i){cols+='<col min="'+(i+1)+'" max="'+(i+1)+'" width="'+w+'" customWidth="1"/>'});
 return '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetViews><sheetView rightToLeft="1" workbookViewId="0"/></sheetViews><sheetFormatPr defaultRowHeight="15"/>'+(cols?'<cols>'+cols+'</cols>':'')+'<sheetData>'+body+'</sheetData></worksheet>';
}

function xlsxBytes(sheets){
 var enc=new TextEncoder();
 function e(s){return enc.encode(s)}
 var overrides=sheets.map(function(s,i){return '<Override PartName="/xl/worksheets/sheet'+(i+1)+'.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>'}).join('');
 var ct='<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>'+overrides+'<Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/></Types>';
 var rels='<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>';
 var wb='<?xml version="1.0" encoding="UTF-8" standalone="yes"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets>'+sheets.map(function(s,i){return '<sheet name="'+xmlEsc(s.name)+'" sheetId="'+(i+1)+'" r:id="rId'+(i+1)+'"/>'}).join('')+'</sheets></workbook>';
 var wbRels='<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">'+sheets.map(function(s,i){return '<Relationship Id="rId'+(i+1)+'" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet'+(i+1)+'.xml"/>'}).join('')+'<Relationship Id="rId'+(sheets.length+1)+'" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>';
 var styles='<?xml version="1.0" encoding="UTF-8" standalone="yes"?><styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><name val="Calibri"/></font></fonts><fills count="6"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FFC6EFCE"/><bgColor indexed="64"/></patternFill></fill><fill><patternFill patternType="solid"><fgColor rgb="FFFFC7CE"/><bgColor indexed="64"/></patternFill></fill><fill><patternFill patternType="solid"><fgColor rgb="FFFFEB9C"/><bgColor indexed="64"/></patternFill></fill><fill><patternFill patternType="solid"><fgColor rgb="FFD9E1F2"/><bgColor indexed="64"/></patternFill></fill></fills><borders count="1"><border/></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="6"><xf numFmtId="3" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/><xf numFmtId="3" fontId="0" fillId="2" borderId="0" xfId="0" applyNumberFormat="1" applyFill="1"/><xf numFmtId="3" fontId="0" fillId="3" borderId="0" xfId="0" applyNumberFormat="1" applyFill="1"/><xf numFmtId="3" fontId="0" fillId="4" borderId="0" xfId="0" applyNumberFormat="1" applyFill="1"/><xf numFmtId="3" fontId="1" fillId="0" borderId="0" xfId="0" applyNumberFormat="1" applyFont="1"/><xf numFmtId="3" fontId="1" fillId="5" borderId="0" xfId="0" applyNumberFormat="1" applyFont="1" applyFill="1"/></cellXfs></styleSheet>';
 var files=[];
 files.push({nameBytes:e('[Content_Types].xml'),data:e(ct)});
 files.push({nameBytes:e('_rels/.rels'),data:e(rels)});
 files.push({nameBytes:e('xl/workbook.xml'),data:e(wb)});
 files.push({nameBytes:e('xl/_rels/workbook.xml.rels'),data:e(wbRels)});
 files.push({nameBytes:e('xl/styles.xml'),data:e(styles)});
 sheets.forEach(function(s,i){files.push({nameBytes:e('xl/worksheets/sheet'+(i+1)+'.xml'),data:e(sheetXml(s))})});
 return zipStore(files);
}

global.__samanRecon={readRows:readRows,build:build,xlsxBytes:xlsxBytes,shamsiNow:shamsiNow,fileStamp:fileStamp,daysBetween:daysBetween,version:'v306'};

})(typeof window!=='undefined'?window:this);
