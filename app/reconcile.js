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
var PASS1_DAYS = 3;      /* پاس یکم: بازهٔ نزدیک تاریخ */
var PASS2_DAYS = 14;     /* پاس دوم و سوم: بازهٔ گسترده‌تر */
var MAX_GROUP  = 6;      /* بیشترین تعداد سطر شرکت در تجمیع */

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
  amount:hi(h,['مبلغ']),debit:hi(h,['بدهکار']),credit:hi(h,['بستانکار'])
 };
 if(ci.date<0)ci.date=0;
 if(ci.kind<0)ci.kind=1;
 if(ci.sharh<0)ci.sharh=2;
 if(ci.amount<0&&ci.debit<0)ci.amount=3;
 var list=[];
 for(var i=1;i<rows.length;i++){
  var r=rows[i]||[];
  var kind=String(r[ci.kind]==null?'':r[ci.kind]).trim();
  var date=normDate(r[ci.date]);
  var amt=(ci.amount>=0)?toInt(r[ci.amount]):(toInt(r[ci.debit])+toInt(r[ci.credit]));
  if(!kind&&!amt)continue;
  list.push({
   row:i+1,date:date,kind:kind,
   sharh:String(r[ci.sharh]==null?'':r[ci.sharh]).trim(),
   amount:amt,side:appSide(kind)
  });
 }
 return {list:list,cols:ci};
}

/* ---------- تجمیع چند سطر شرکت برابر یک سطر اپ ---------- */
function subsetSum(list,target){
 var arr=list.slice().sort(function(a,b){return b.amount-a.amount}),res=null;
 function dfs(start,sum,chosen){
  if(res)return;
  if(sum===target&&chosen.length){res=chosen.slice();return}
  if(sum>=target)return;
  if(chosen.length>=MAX_GROUP)return;
  for(var i=start;i<arr.length;i++){
   var v=arr[i];
   if(sum+v.amount>target)continue;
   chosen.push(v);dfs(i+1,sum+v.amount,chosen);chosen.pop();
   if(res)return;
  }
 }
 dfs(0,0,[]);
 return res;
}

/* ---------- موتور اصلی ---------- */
function build(cRows,aRows){
 var pc=parseCompany(cRows);
 var comp=pc.list;
 var app=parseApp(aRows).list;

 /* آیتم‌های شرکت: سطرهای خرید یک سند در صورت داشتن بدهکار و بستانکار با هم تجمیع می‌شوند
    (بستانکار منهای بدهکار). سندهای تک‌ماهیتی هر سطر جدا حساب می‌شوند. */
 var items=[],bySanad={},compNote={};
 function pushItem(r){
  var amt=r.credit>0?r.credit:r.debit;
  items.push({side:r.credit>0?'credit':'debit',amount:amt,date:r.descDate||r.date,cat:r.cat,rows:[r.row],label:r.sharh});
 }
 comp.forEach(function(r){
  if(r.cat==='purchase'&&r.sanad){if(!bySanad[r.sanad])bySanad[r.sanad]=[];bySanad[r.sanad].push(r)}
  else{pushItem(r)}
 });
 Object.keys(bySanad).forEach(function(k){
  var rows=bySanad[k],hasD=false,hasC=false;
  rows.forEach(function(r){if(r.debit>0)hasD=true;if(r.credit>0)hasC=true});
  if(hasD&&hasC){
   var d=0,c=0,dt='',rs=[];
   rows.forEach(function(r){d+=r.debit;c+=r.credit;rs.push(r.row);if(r.descDate&&!dt)dt=r.descDate});
   var net=c-d;
   items.push({side:net>=0?'credit':'debit',amount:Math.abs(net),date:dt,cat:'purchase',rows:rs,label:'سند '+k});
   rs.forEach(function(rw){compNote[rw]='یک سند: بستانکار ' + fmt(c) + ' − بدهکار ' + fmt(d)});
  }else{
   rows.forEach(pushItem);
  }
 });

 /* --- تطبیق --- */
 var used={},itemLevel={},appNote={};
 function pick(side,amount,date,maxDay,maxAmt){
  var best=-1,bd=1e9,ba=1e9;
  for(var i=0;i<items.length;i++){
   if(used[i])continue;
   var it=items[i];
   if(it.side!==side)continue;
   var ad=Math.abs(it.amount-amount);
   if(ad>maxAmt)continue;
   var dd=(it.date&&date)?Math.abs(daysBetween(it.date,date)):999;
   if(dd>maxDay)continue;
   if(dd<bd||(dd===bd&&ad<ba)){bd=dd;ba=ad;best=i}
  }
  return best;
 }
 function markItem(i,lvl,note){itemLevel[i]=lvl;items[i].rows.forEach(function(rw){compNote[rw]=note})}
 app.forEach(function(a){a._m=null});

 /* پاس ۱: مبلغ دقیق + تاریخ نزدیک → یکسان */
 app.forEach(function(a){var mi=pick(a.side,a.amount,a.date,PASS1_DAYS,0);if(mi>=0){used[mi]=true;markItem(mi,1,'');a._m={i:mi,level:'exact',dateGap:Math.abs(daysBetween(items[mi].date,a.date))}}});

 /* پاس ۲: مبلغ دقیق + بازهٔ تاریخ گسترده‌تر → باز هم یکسان (اختلاف فقط در تاریخ است) */
 app.forEach(function(a){
  if(a._m)return;
  var mi=pick(a.side,a.amount,a.date,PASS2_DAYS,0);
  if(mi<0)return;
  var dd=Math.abs(daysBetween(items[mi].date,a.date));
  var note='اختلاف تاریخ '+fmt(dd)+' روز';
  used[mi]=true;markItem(mi,1,note);appNote[a.row]=note;
  a._m={i:mi,level:'exact',why:note,dateGap:dd};
 });

 /* پاس ۳: تجمیع چند سطر شرکت که جمعشان «دقیقاً» برابر مبلغ اپ است → یکسان */
 app.forEach(function(a){
  if(a._m)return;
  var pool=[];
  for(var i=0;i<items.length;i++){
   if(used[i])continue;
   var it=items[i];
   if(it.side!==a.side)continue;
   var dd=(it.date&&a.date)?Math.abs(daysBetween(it.date,a.date)):999;
   if(dd>PASS2_DAYS)continue;
   pool.push({i:i,amount:it.amount});
  }
  if(pool.length<2)return;
  var combo=subsetSum(pool,a.amount);
  if(!combo)return;
  var rowList=[],parts=[];
  combo.forEach(function(c){
   used[c.i]=true;itemLevel[c.i]=1;
   parts.push((items[c.i].side==='credit'?'+':'−')+fmt(items[c.i].amount));
   items[c.i].rows.forEach(function(rw){if(rowList.indexOf(rw)<0)rowList.push(rw)});
  });
  rowList.sort(function(x,y){return x-y});
  var note='تجمیع سطرهای '+rowList.join('، ')+' ('+parts.join(' ')+' = '+fmt(a.amount)+')';
  rowList.forEach(function(rw){compNote[rw]=note});
  appNote[a.row]=note;
  a._m={i:combo[0].i,level:'exact',why:'تجمیع '+fmt(combo.length)+' سطر شرکت',agg:combo.map(function(c){return c.i})};
 });

 /* پاس ۴: اختلاف جزئی مبلغ → تقریبی (اپراتور تصمیم می‌گیرد) */
 app.forEach(function(a){
  if(a._m)return;
  var tol=Math.max(TOL_AMOUNT,Math.round(a.amount*TOL_RATIO));
  var mi=pick(a.side,a.amount,a.date,PASS2_DAYS,tol);
  if(mi<0)return;
  var d=Math.abs(items[mi].amount-a.amount);
  var note='اختلاف مبلغ '+fmt(d)+' ریال';
  used[mi]=true;markItem(mi,3,note);appNote[a.row]=note;
  a._m={i:mi,level:'fuzzy',why:'اختلاف جزئی مبلغ',diff:d};
 });

 /* --- بازهٔ تاریخ اپ --- */
 var dates=app.map(function(a){return a.date}).filter(Boolean).sort();
 var minD=dates[0]||'',maxD=dates[dates.length-1]||'';
 function inRange(d){return !!d&&(!minD||!maxD||(d>=minD&&d<=maxD))}

 /* --- رنگ هر سطر: ۱ سبز، ۳ زرد، ۲ قرمز، ۰ خارج از بازه --- */
 var compColor={},appColor={};
 comp.forEach(function(r){compColor[r.row]=2});
 app.forEach(function(a){appColor[a.row]=a._m?(a._m.level==='exact'?1:3):2});
 items.forEach(function(it,i){var lvl=itemLevel[i]||2;it.rows.forEach(function(rw){compColor[rw]=lvl})});
 items.forEach(function(it){if(!inRange(it.date)){it.rows.forEach(function(rw){compColor[rw]=0})}});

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
 aOrder.forEach(function(i){var a=app[i];run+=(a.side==='debit'?a.amount:-a.amount);a.mande=run});
 var appClose=run;

 /* --- جمع‌ها --- */
 var appDebit=0,appCredit=0;
 app.forEach(function(a){if(a.side==='debit')appDebit+=a.amount;else appCredit+=a.amount});
 var compDebit=0,compCredit=0;
 items.forEach(function(it){if(!inRange(it.date))return;if(it.side==='debit')compDebit+=it.amount;else compCredit+=it.amount});
 var compClose=openManade+(compDebit-compCredit),compCloseDate='';
 if(pc.hasManade){
  comp.forEach(function(r){if(r.date&&maxD&&r.date<=maxD&&r.manade){compClose=r.manade;compCloseDate=r.date}});
 }

 /* --- برگهٔ ۱: اکسل شرکت --- */
 var s1=[['تاریخ سند','شماره سند','شرح','بدهکار','بستانکار','مانده','وضعیت تطبیق','یادداشت تطبیق']],s1s=[5];
 comp.forEach(function(r){
  var lvl=(compColor[r.row]==null)?2:compColor[r.row];
  s1.push([r.date||'',r.sanad||'',r.sharh||'',r.debit?{n:r.debit}:'',r.credit?{n:r.credit}:'',r.manade?{n:r.manade}:'',lvl===1?'یکسان':lvl===3?'تقریبی':lvl===0?'خارج از بازهٔ اپ':'مغایرت',compNote[r.row]||'']);
  s1s.push(lvl);
 });

 /* --- برگهٔ ۲: اکسل اپ --- */
 var s2=[['تاریخ','نوع','شرح','بدهکار','بستانکار','مانده','وضعیت تطبیق','یادداشت تطبیق']],s2s=[5];
 app.forEach(function(a){
  var lvl=appColor[a.row]||2;
  s2.push([a.date||'',a.kind||'',a.sharh||'',a.side==='debit'?{n:a.amount}:'',a.side==='credit'?{n:a.amount}:'',{n:a.mande||0},lvl===1?'یکسان':lvl===3?'تقریبی':'مغایرت',appNote[a.row]||'']);
  s2s.push(lvl);
 });

 /* --- برگهٔ ۳: مغایرت‌ها --- */
 var s3=[['ردیف','منبع','شماره سطر اکسل','شرح','مبلغ','وضعیت']],s3s=[5],k=0;
 app.forEach(function(a){
  if(a._m)return;
  k++;
  s3.push([k,'اکسل اپ',a.row,a.kind+(a.sharh?' — '+a.sharh:''),{n:a.amount},'در اکسل شرکت پیدا نشد']);
  s3s.push(2);
 });
 items.forEach(function(it,i){
  if(used[i])return;
  if(!inRange(it.date))return;
  k++;
  s3.push([k,'اکسل شرکت',it.rows.join('، '),it.label||'',{n:it.amount},'در اکسل اپ پیدا نشد']);
  s3s.push(2);
 });
 app.forEach(function(a){
  if(!a._m||a._m.level!=='fuzzy')return;
  k++;
  s3.push([k,'هر دو',a.row,a.kind+(a.sharh?' — '+a.sharh:''),{n:a.amount},'تطبیق تقریبی'+(a._m.why?' ('+a._m.why+')':'')]);
  s3s.push(3);
 });
 app.forEach(function(a){
  if(!a._m||a._m.level!=='exact'||!a._m.dateGap||a._m.dateGap<=PASS1_DAYS)return;
  k++;
  s3.push([k,'هر دو',a.row,a.kind+(a.sharh?' — '+a.sharh:''),{n:a.amount},'مبلغ یکسان؛ '+(a._m.why||'')]);
  s3s.push(1);
 });
 s3.push([]);s3s.push(0);
 s3.push(['','','','جمع بدهکار اکسل اپ',{n:appDebit},'']);s3s.push(4);
 s3.push(['','','','جمع بستانکار اکسل اپ',{n:appCredit},'']);s3s.push(4);
 s3.push(['','','','ماندهٔ ابتدای بازه (از اکسل شرکت'+(openDate?' — آخرین سطر تا '+openDate:'')+')',{n:openManade},'']);s3s.push(4);
 s3.push(['','','','ماندهٔ پایانی اکسل اپ',{n:appClose},'']);s3s.push(4);
 s3.push(['','','','ماندهٔ پایانی اکسل شرکت'+(compCloseDate?' — '+compCloseDate:''),{n:compClose},'']);s3s.push(4);
 s3.push(['','','','اختلاف ماندهٔ پایانی',{n:appClose-compClose},'']);s3s.push(2);

 var exact=app.filter(function(a){return a._m&&a._m.level==='exact'}).length;
 var fuzzy=app.filter(function(a){return a._m&&a._m.level==='fuzzy'}).length;
 var unmatchedApp=app.length-exact-fuzzy;
 var unmatchedComp=items.filter(function(it,i){return !used[i]&&inRange(it.date)}).length;

 return {
  sheets:[
   {name:'اکسل شرکت',rows:s1,rowStyle:s1s,widths:[12,11,52,20,20,20,14,46]},
   {name:'اکسل اپ',rows:s2,rowStyle:s2s,widths:[12,24,52,20,20,20,14,46]},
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

global.__samanRecon={readRows:readRows,build:build,xlsxBytes:xlsxBytes,shamsiNow:shamsiNow,fileStamp:fileStamp,daysBetween:daysBetween,version:'v295'};

})(typeof window!=='undefined'?window:this);
