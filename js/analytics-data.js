/* ---------- analytics data: download once per device, then read only records saved since ---------- */
const ANL_DAYS=60,ANL_KEY='anl';
const anlDate=ms=>new Date(ms+288e5).toISOString().slice(0,10); // Manila is always UTC+8
const anlAdd=(d,n)=>new Date(Date.parse(d)+n*864e5).toISOString().slice(0,10);
const anlGap=(a,b)=>Math.round((Date.parse(b)-Date.parse(a))/864e5);
const anlMs=v=>v?.toMillis?.()??0; // 0 = still waiting to sync
const anlHash=s=>{let h=5381;for(const c of s)h=(h*33^c.codePointAt(0))>>>0;return h.toString(36)};
const ANL_SLIM={
 sales:s=>({date:s.date,customer:s.customer||'',customerId:s.customerId||'',mode:s.mode,dr:s.dr||'',total:s.total||0,paid:s.paid||0,adj:s.adj||0,open:!!s.open,rev:!!s.rev,deleted:!!s.deleted,by:s.by,byName:s.byName||'',lines:(s.lines||[]).map(l=>({pid:l.pid,name:l.name,qty:l.qty,price:l.price,cost:l.cost||0}))}),
 payments:p=>({cancelled:!!p.cancelled,sale:p.sale,customer:p.customer||'',amount:p.amount,method:p.method||'',date:p.date,by:p.by,byName:p.byName||''}),
 returns:r=>({cancelled:!!r.cancelled,sale:r.sale,customer:r.customer||'',amount:r.amount||0,cogs:r.cogs||0,date:r.date,by:r.by,byName:r.byName||'',lines:(r.lines||[]).map(l=>({pid:l.pid,qty:l.qty}))}),
 auditLogs:a=>({action:a.action,entity:a.entity,eid:a.eid||'',before:anlFields(a.before),after:anlFields(a.after),reason:a.reason||'',by:a.by,byName:a.byName||''}),
 restocks:r=>({supplier:r.supplier||'',total:r.total||0,n:(r.lines||[]).length,by:r.by,byName:r.byName||''}),
 checks:c=>({on:c.on,byName:c.byName||''})
};
const anlFields=o=>o&&Object.fromEntries(['stock','price','cost','total','dr','name','role','count','minUp'].filter(k=>o[k]!==undefined).map(k=>[k,o[k]]));
const anlEmpty=uid=>({uid,last:0,seen:0,synced:0,...Object.fromEntries(Object.keys(ANL_SLIM).map(k=>[k,{}]))});
function anlRead(uid){try{const a=JSON.parse(localStorage[ANL_KEY]||'null');if(a?.uid===uid)return a}catch(_){}return anlEmpty(uid)}
// shortcut: localStorage holds about 5 MB; past that the page still works but downloads again each visit. Move to IndexedDB if that happens.
function anlStore(a){try{localStorage[ANL_KEY]=JSON.stringify(a)}catch(_){try{localStorage.removeItem(ANL_KEY)}catch(e){}}}
// Changes A only after every read succeeded, so a failed sync never skips records.
async function anlSync(A,now=Date.now()){
  const from=anlAdd(anlDate(now),-ANL_DAYS),names=Object.keys(ANL_SLIM),got=Object.fromEntries(names.map(n=>[n,{}]));let last=A.last;
  const take=async(n,q)=>(await q.get({source:'server'})).forEach(d=>{const x=d.data(),at=anlMs(x.at);got[n][d.id]={...ANL_SLIM[n](x),at};if(at>last)last=at});
  if(!A.last){
    const since=d=>new Date(Date.parse(anlAdd(anlDate(now),-d))-288e5);
    await Promise.all([take('sales',C('sales').where('date','>=',from)),take('sales',C('sales').where('open','==',true)),...names.slice(1).map(n=>take(n,C(n).where('at','>=',since(['auditLogs','restocks'].includes(n)?8:ANL_DAYS))))]);
  }else{
    // one minute of overlap, for records saved at the same moment as the last sync
    await Promise.all(names.map(n=>take(n,C(n).where('at','>=',new Date(A.last-6e4)))));
    // a payment, return, edit, cancel or delete changes an older sale, so read those sales again
    const ids=[...new Set([...Object.values(got.payments),...Object.values(got.returns)].map(x=>x.sale).concat(Object.values(got.auditLogs).filter(l=>l.entity==='sales').map(l=>l.eid)))].filter(Boolean);
    for(let i=0;i<ids.length;i+=30)await take('sales',C('sales').where(firebase.firestore.FieldPath.documentId(),'in',ids.slice(i,i+30)));
  }
  names.forEach(n=>Object.assign(A[n],got[n]));
  const drop=(n,old)=>Object.keys(A[n]).forEach(k=>{if(old(A[n][k]))delete A[n][k]}),ago=d=>now-d*864e5;
  const gone=x=>x.date<from||x.cancelled||A.sales[x.sale]?.deleted; // a cancelled record keeps its old time, so only its sale is read again
  drop('payments',gone);drop('returns',gone);drop('sales',s=>s.date<from&&!s.open);
  drop('auditLogs',l=>l.at&&l.at<ago(9));drop('restocks',l=>l.at&&l.at<ago(9));drop('checks',c=>c.at&&c.at<ago(ANL_DAYS));
  A.last=last;A.synced=now;return A;
}

/* ---------- analytics calculations: no reads, no page code ---------- */
const anlPosted=s=>!s.rev&&!s.deleted&&['Cash','Check','Charge'].includes(s.mode);
const anlCost=s=>s.lines.reduce((n,l)=>n+lineAmt(l.qty,l.cost),0);
// Same figures as the Reports page: returns count on the day they happened.
function anlTotals(A,f,t){
  const r={sold:0,cost:0,n:0,Cash:0,Check:0,Charge:0};
  for(const s of Object.values(A.sales))if(anlPosted(s)&&s.date>=f&&s.date<=t){r.sold+=s.total;r.cost+=anlCost(s);r.n++;r[s.mode]+=s.total}
  for(const x of Object.values(A.returns))if(x.date>=f&&x.date<=t){r.sold-=x.amount;r.cost-=x.cogs}
  r.earned=r.sold-r.cost;return r;
}
// Markup is a percent of the cost. An item's own minimum comes before the store minimum.
const anlMinOf=(A,p)=>p?.minUp??A.minUp??10;
const anlLow=(price,cost,min)=>price*100<cost*(100+min)-1e-6; // the small gap absorbs decimal rounding
const anlFloor=(cost,min)=>Math.ceil(cost*(100+min)/100-1e-6);
const anlUp=(price,cost)=>(price-cost)/cost*100;
const anlPct=v=>{const t=String(v).trim(),d=t.replace('%','').trim(),n=Number(d);return t===''?null:d!==''&&n>=0&&n<=1000?n:NaN};
// Averages are totals over totals. Lines with no recorded cost would look like pure profit, so they are left out.
function anlMarkup(A,P,f,t){
  const m={},no={};let sold=0,cost=0;
  for(const s of Object.values(A.sales))if(anlPosted(s)&&s.date>=f&&s.date<=t)for(const l of s.lines){
    const name=P[l.pid]?.name||l.name;if(!(l.cost>0)){no[l.pid]=name;continue}
    const x=m[l.pid]??={id:l.pid,name,qty:0,sold:0,paid:0};const a=lineAmt(l.qty,l.price),c=lineAmt(l.qty,l.cost);x.qty=r3(x.qty+l.qty);x.sold+=a;x.paid+=c;sold+=a;cost+=c;
  }
  const rows=Object.values(m).map(x=>{const p=P[x.id],min=anlMinOf(A,p);return {id:x.id,name:x.name,cost:x.paid/x.qty,price:x.sold/x.qty,pct:anlUp(x.sold,x.paid),min,own:p?.minUp!=null,low:anlLow(x.sold,x.paid,min)}}).sort((a,b)=>a.pct-a.min-b.pct+b.min);
  return {pct:cost?anlUp(sold,cost):null,rows,noCost:Object.values(no).sort((a,b)=>a.localeCompare(b))};
}
function anlCalc(A,P,now=Date.now()){
  const day=anlDate(now),week=anlAdd(day,-6),month=anlAdd(day,-29),list=n=>Object.entries(A[n]).map(([id,x])=>({id,...x})),sales=list('sales'),ok=sales.filter(anlPosted),logs=list('auditLogs'),pays=list('payments'),rets=list('returns');
  const recent=x=>x.at&&anlDate(x.at)>=week,first=ok.reduce((m,s)=>s.date<m?s.date:m,day),span=Math.min(ANL_DAYS,anlGap(first,day)+1);
  // today
  const live=ok.filter(s=>s.date===day&&s.at&&anlDate(s.at)===day).sort((a,b)=>a.at-b.at),hour=s=>new Date(s.at+288e5).getUTCHours(),hours=[];
  if(live.length)for(let h=hour(live[0]);h<=Math.max(hour(live.at(-1)),anlDate(now)===day?new Date(now+288e5).getUTCHours():0);h++)hours.push([h,live.filter(s=>hour(s)===h).length]);
  const same=[7,14,21,28].map(n=>anlTotals(A,anlAdd(day,-n),anlAdd(day,-n))).filter(x=>x.n),T=anlTotals(A,day,day);
  const today={...T,hours,firstAt:live[0]?.at,lastAt:live.at(-1)?.at,usual:same.length>1?same.reduce((n,x)=>n+x.sold,0)/same.length:0};
  // who owes us
  const owe={};
  for(const s of sales)if(isOwed(s)){const k=s.customerId||s.customer.trim().toLowerCase(),d=Math.max(0,anlGap(s.date,day)),o=owe[k]??={name:s.customer,owed:0,oldest:0,paid:0,fresh:[],debts:[],lastPay:''},b=saleBalance(s);o.owed+=b;o.oldest=Math.max(o.oldest,d);o.paid+=s.paid;o.debts.push([d,b]);if(s.date>=week)o.fresh.push(s)}
  for(const p of pays){const s=A.sales[p.sale],o=owe[s?.customerId]||owe[(s?.customer||p.customer).trim().toLowerCase()];if(o&&p.date>o.lastPay)o.lastPay=p.date}
  const owes=Object.values(owe).sort((a,b)=>b.oldest-a.oldest),aged=[[0,7],[8,30],[31,60],[61,Infinity]].map(([a,b])=>owes.flatMap(o=>o.debts).filter(([d])=>d>=a&&d<=b).reduce((n,[,x])=>n+x,0));
  // stock
  const qty={},seen=new Set,backQty={};
  for(const s of ok)for(const l of s.lines){seen.add(l.pid);if(s.date>=month)qty[l.pid]=(qty[l.pid]||0)+l.qty}
  for(const r of rets)if(r.date>=month)for(const l of r.lines)backQty[l.pid]=(backQty[l.pid]||0)+l.qty;
  const mine=p=>r3((p.stock||0)-(p.owe||0)),worth=p=>Math.max(0,mine(p)+(p.lent||0))*(p.cost||0),act=Object.entries(P).filter(([,p])=>p.active!==false).map(([id,p])=>({id,...p}));
  const soon=act.map(p=>({id:p.id,name:p.name,left:mine(p),rate:Math.max(0,(qty[p.id]||0)-(backQty[p.id]||0))/Math.min(30,span)})).filter(p=>p.rate>0&&!P[p.id].special&&(p.left<=0||p.left/p.rate<7)).map(p=>({...p,days:p.left<=0?0:Math.floor(p.left/p.rate),order:Math.ceil(p.rate*14-p.left)})).sort((a,b)=>a.days-b.days);
  const slow=span<ANL_DAYS?[]:act.filter(p=>mine(p)>0&&!seen.has(p.id)&&!(anlMs(p.at)>now-ANL_DAYS*864e5)).map(p=>({name:p.name,left:mine(p),worth:mine(p)*(p.cost||0)})).sort((a,b)=>b.worth-a.worth);
  const lost=sales.filter(s=>s.mode==='Lost'&&!s.rev&&!s.deleted&&s.date>=week&&s.date<=day).reduce((n,s)=>n+anlCost(s),0),value=act.reduce((n,p)=>n+worth(p),0);
  // prices on the list today against the latest supplier price; ₱0 means no price was recorded
  const thin=act.filter(p=>p.price>0&&basePrice(p)>0&&!specialDone(p)).map(p=>{const base=basePrice(p),min=anlMinOf(A,p);return {id:p.id,name:p.name,price:p.price,base,min,floor:anlFloor(base,min)}}).filter(p=>anlLow(p.price,p.base,p.min)).sort((a,b)=>anlUp(a.price,a.base)-a.min-anlUp(b.price,b.base)+b.min);
  // staff
  const cancels=logs.filter(l=>recent(l)&&['SALE_VOID','SALE_DELETE'].includes(l.action)).map(l=>({...l,amount:A.sales[l.eid]?.total??l.before?.total??0,sale:A.sales[l.eid]}));
  const lowered=logs.filter(l=>recent(l)&&l.action==='STOCK_COUNT'&&l.after?.stock<l.before?.stock).map(l=>({...l,name:P[l.eid]?.name||'?',amount:(l.before.stock-l.after.stock)*(P[l.eid]?.cost||0)}));
  const late=ok.filter(s=>recent(s)&&anlDate(s.at)>s.date),staff={},who=x=>staff[x.by]??={id:x.by,name:x.byName,n:0,sold:0,cancelled:0,edited:0,counts:0,late:0};
  ok.filter(s=>s.date>=week&&s.date<=day).forEach(s=>{const w=who(s);w.n++;w.sold+=s.total});late.forEach(s=>who(s).late++);cancels.forEach(l=>who(l).cancelled++);
  logs.filter(recent).forEach(l=>{if(l.action==='SALE_EDIT')who(l).edited++;if(l.action==='STOCK_COUNT'&&l.after?.stock!==l.before?.stock)who(l).counts++});
  const feed=[...sales.map(s=>({...s,t:'sale'})),...pays.map(x=>({...x,t:'pay'})),...rets.map(x=>({...x,t:'ret'})),...list('restocks').map(x=>({...x,t:'restock'})),...logs.map(x=>({...x,t:'log'}))].filter(recent).sort((a,b)=>b.at-a.at);
  feed.forEach(x=>who(x)); // delivery and stock staff belong in the table even with no sales
  // needs attention: the id covers the records behind it, so a checked problem comes back when something new is added
  const issues=[],add=(kind,rule,urgent,amount,ids,data)=>{const id=`${kind}_${rule}_${anlHash([...ids].sort().join())}`;issues.push({id,kind,rule,urgent,amount,check:A.checks[id]?.on?A.checks[id]:null,...data})};
  const group=(a,f)=>Object.values(a.reduce((o,x)=>{(o[f(x)]??=[]).push(x);return o},{})),amt=a=>a.reduce((n,x)=>n+(x.amount||0),0);
  group(cancels,l=>l.by).forEach(g=>add('staff','cancel',1,amt(g),g.map(l=>l.id),{who:g[0].byName,items:g}));
  owes.filter(o=>o.oldest>30&&o.fresh.length).forEach(o=>add('money','debt',1,o.owed,o.fresh.map(s=>s.id),{owe:o}));
  if(span>=7&&soon.length)add('stock','low',0,0,soon.map(p=>p.id),{items:soon});
  group(lowered,l=>l.by).forEach(g=>add('staff','count',0,amt(g),g.map(l=>l.id),{who:g[0].byName,items:g}));
  const under=ok.filter(s=>s.date>=week&&s.date<=day).flatMap(s=>s.lines.filter(l=>l.price<l.cost).map(l=>({...l,id:s.id+l.pid,by:s.byName,amount:lineAmt(l.qty,l.cost-l.price)})));
  if(under.length)add('money','under',0,amt(under),under.map(l=>l.id),{items:under});
  if(thin.length)add('money','thin',0,0,thin.map(p=>`${p.id}:${p.price}:${p.base}`),{items:thin});
  group(late,s=>s.by).forEach(g=>add('staff','late',0,0,g.map(s=>s.id),{who:g[0].byName,items:g}));
  issues.sort((a,b)=>b.urgent-a.urgent||b.amount-a.amount);
  return {day,week,span,today,owes,aged,owedAll:owes.reduce((n,o)=>n+o.owed,0),collected:pays.filter(p=>p.date>=week&&p.date<=day).reduce((n,p)=>n+p.amount,0),soon,slow,thin,lost,value,staff:Object.values(staff).sort((a,b)=>b.sold-a.sold),feed,issues};
}
function anlTop(A,f,t){
  const m={},add=(pid,name,q,e)=>{const x=m[pid]??={name,qty:0,earned:0};x.qty=r3(x.qty+q);x.earned+=e};
  for(const s of Object.values(A.sales))if(anlPosted(s)&&s.date>=f&&s.date<=t)s.lines.forEach(l=>add(l.pid,l.name,l.qty,lineAmt(l.qty,l.price)-lineAmt(l.qty,l.cost)));
  return Object.values(m).filter(x=>x.earned>0).sort((a,b)=>b.earned-a.earned).slice(0,5);
}
