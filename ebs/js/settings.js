/* ---------- settings (superadmin): permanent deletes ---------- */
// Stock never moves here, except in "Reset stock to 0". firestore.rules lists the same collections.
// cols = deleted whole, moves = stock ledger types deleted with them, fix = fields cleared on records that stay.
const WIPES={
 sales:{name:'Sales',info:'Sales, payments, returns and their stock ledger entries. Stock stays as it is.',cols:['sales','payments','returns'],moves:['SALE','SALE_RETURN','LOSS','REVERSAL','SALE_EDIT_ADJUSTMENT','SALE_DELETE_ADJUSTMENT','BORROW_OUT','BORROW_RETURN'],note:'Cash on hand is computed from sales, so it will change.'},
 restocks:{name:'Restocks',info:'Restocks, supplier payments, 2307 records and their stock ledger entries. Stock stays as it is.',cols:['restocks','supplierPayments'],moves:['RESTOCK','RESTOCK_REVERSAL'],fix:['suppliers',s=>s.lastDate?{lastDate:''}:null]},
 borrows:{name:'Borrowed and lent',info:'Borrow records and their stock ledger entries. "Owe" and "Lent" on products go back to 0. Stock stays as it is.',cols:['borrows','borrowReturns'],moves:['BORROW_IN','BORROW_IN_RETURN','LEND_OUT','LEND_RETURN'],fix:['products',p=>p.owe||p.lent||p.oweAt?{owe:0,lent:0,oweAt:0,upAt:TS}:null],note:'Sales made from lent items can no longer be reversed.'},
 clients:{name:'Clients',info:'Customers, partner stores and their accounts.',cols:['customers','accounts'],note:'Old sales keep the client name.'},
 suppliers:{name:'Suppliers',info:'Suppliers with their bank and tax details.',cols:['suppliers'],note:'Old restocks stay, but their unpaid balances can no longer be opened in Suppliers.'},
 products:{name:'Products',info:'Products, price history, stock counts and the whole stock ledger.',cols:['products','priceHistory','stockCounts','movements'],note:'Old sales and restocks can still be viewed, but not edited or reversed.'},
 stock:{name:'Stock',verb:'Reset',word:'RESET STOCK',info:'Sets the stock of every product to 0. Products and history stay.',cols:[],fix:['products',p=>p.stock?{stock:inc(-p.stock),upAt:TS}:null],note:'Borrowed items still count as owed.'},
 prices:{name:'Price history',info:'Old price and cost changes. Current prices stay.',cols:['priceHistory']},
 expenses:{name:'Expenses',info:'Expenses, cash requests and closed days.',cols:['expenses','cashRequests','cashDays'],note:'Payrolls paid through these expenses can no longer be undone.'},
 banks:{name:'Checking accounts',info:'Checks, deposits, interest and balances of both accounts.',cols:['bankEntries'],note:'Supplier payments, customer payments and expenses made by check stay as they are.'},
 payroll:{name:'Payroll',info:'Employees, pay rates, work hours, payrolls, cash advances and saved pay (Ipon).',cols:['employees','employeePay','timesheets','payrolls','cashAdvances','savings'],note:'Payroll expenses stay in Expenses.'},
 logs:{name:'Logs',info:'Audit log, sync conflicts and checked Analytics problems. Records of deleted data always stay.',cols:['auditLogs','syncConflicts','checks']}
};
WIPES.all={name:'All data',word:'DELETE ALL DATA',info:'Everything above. Only users, permissions, the list of monthly bills and the minimum markup stay.',cols:[...new Set(Object.values(WIPES).flatMap(w=>w.cols))]};
const COL_NAMES={supplierPayments:'supplier payments',borrows:'borrow records',borrowReturns:'borrow returns',priceHistory:'price changes',stockCounts:'stock counts',movements:'stock ledger entries',cashRequests:'cash requests',cashDays:'closed days',employeePay:'pay rates',timesheets:'weeks of work hours',cashAdvances:'cash advances',savings:'saved pay entries',bankEntries:'checking account entries',auditLogs:'audit log entries',syncConflicts:'sync conflicts',checks:'checked problems',meta:'record of checking account totals'};
const wipeWord=k=>WIPES[k].word||'DELETE '+WIPES[k].name.toUpperCase();
const WIPE_BATCH=200; // up to 2 writes each, and Firestore takes 500 in one batch
let WIPE=null;

function settings(){
  const row=k=>{const w=WIPES[k],verb=w.verb||'Delete';return `<tr><td><b>${w.name}</b><small class="sub">${w.info}</small><td class="r"><button type="button" class="del" aria-label="${verb} ${w.name}" onclick="openWipe('${k}')">${verb}</button></tr>`};
  return `<h2>Settings</h2><div class="card w wipes"><h3 style="margin-top:0">Delete data</h3><p class="muted">Deleted data cannot be restored. You will see what is included before anything is deleted.</p><table><tbody>${Object.keys(WIPES).map(row).join('')}</tbody></table></div>`;
}

/* ---------- load what will be deleted (this is also the backup, so the records are read once) ---------- */
async function wipeRead(q,seen){
  const out=[];let last;
  for(;;){const s=await(last?q.startAfter(last):q).limit(1000).get({source:'server'});out.push(...s.docs);seen(s.size);if(s.size<1000)return out;last=s.docs[s.size-1]}
}
async function wipeLoad(k,progress=()=>{}){
  const w=WIPES[k],dels={},fixes=[];let n=0;const seen=x=>progress(n+=x);
  for(const c of w.cols)dels[c]=await wipeRead(c==='accounts'?fs.collectionGroup('accounts'):C(c),seen);
  if(w.moves)dels.movements=await wipeRead(C('movements').where('type','in',w.moves),seen);
  if(dels.auditLogs)dels.auditLogs=dels.auditLogs.filter(d=>d.data().action!=='DATA_DELETE');
  if(w.fix)for(const d of await wipeRead(C(w.fix[0]),seen)){const up=w.fix[1](d.data());if(up)fixes.push({d,up})}
  if(dels.bankEntries){const d=await fs.doc('meta/banks').get({source:'server'});if(d.exists)fixes.push({d,up:{list:{},...stamp()}})} // the totals go with the entries
  return{k,dels,fixes,total:Object.values(dels).reduce((a,l)=>a+l.length,fixes.length)};
}
const wipeCounts=t=>({...Object.fromEntries(Object.entries(t.dels).filter(([,l])=>l.length).map(([c,l])=>[c,l.length])),...(t.fixes.length?{changed:t.fixes.length}:{})});
function wipeWarnings(t){
  const rows=c=>(t.dels[c]||[]).map(d=>d.data()),sum=(l,f)=>l.reduce((a,x)=>a+f(x),0),out=[];
  const owed=sum(rows('sales').filter(s=>s.open&&!s.deleted),saleBalance),owe=sum(rows('restocks').filter(r=>r.open&&!r.reversed),saleBalance),ca=sum(rows('cashAdvances').filter(a=>a.open&&!a.undone),a=>a.left||0),open=rows('borrows').filter(b=>b.open).length;
  if(owed)out.push(`Customers still owe ${peso(owed)}.`);if(owe)out.push(`We still owe suppliers ${peso(owe)}.`);if(ca)out.push(`Employees still owe ${peso(ca)} in cash advances.`);if(open)out.push(`${open} borrow record${open>1?'s are':' is'} still open.`);
  if(WIPES[t.k].note)out.push(WIPES[t.k].note);
  return out;
}

/* ---------- delete ---------- */
async function wipeRun(t,progress=()=>{}){
  const w=WIPES[t.k],log=fs.batch();
  aud(log,'DATA_DELETE','data',t.k,wipeCounts(t),null,wipeWord(t.k));await log.commit(); // first, so a delete that stops halfway is on record too
  const ops=t.fixes.map(({d,up})=>bt=>{bt.update(d.ref,up);if(t.k==='stock')bt.set(nid('movements'),{pid:d.id,qty:-d.data().stock,type:'ADJUSTMENT',ref:'reset',date:today(),cost:d.data().cost||0,reason:'Reset stock to 0',...stamp()})});
  for(const l of Object.values(t.dels))for(const d of l)ops.push(bt=>bt.delete(d.ref));
  for(let i=0;i<ops.length;i+=WIPE_BATCH){const bt=fs.batch();ops.slice(i,i+WIPE_BATCH).forEach(f=>f(bt));await bt.commit();progress(Math.min(i+WIPE_BATCH,ops.length),ops.length)}
  // copies saved on this device
  ['day.customers','day.suppliers',ANL_KEY].forEach(x=>localStorage.removeItem(x));customerCache=[];supplierCache=[];
}

/* ---------- dialog ---------- */
const wipeBox=(k,body)=>{const w=WIPES[k];$('#md').innerHTML=`<div class="mbox modal-form wipe" role="dialog" aria-modal="true" aria-labelledby="wipeTitle"><h2 id="wipeTitle">${w.verb||'Delete'} ${w.name.toLowerCase()}</h2>${body}</div>`;$('#md').classList.add('on')};
const wipeSay=(m,bad)=>{const e=$('#wipeInfo');if(e){e.textContent=m;e.classList.toggle('bad',!!bad)}};
async function openWipe(k){
  if(!navigator.onLine)return uiAlert('This needs an internet connection.');
  const cancel='<div class="detail-actions"><button type="button" onclick="closeWipe()">Cancel</button></div>',t=WIPE={k};
  wipeBox(k,`<p id="wipeInfo" role="status">Loading records…</p>${cancel}`);
  try{
    if(PEND||outbox().length){wipeSay('Waiting for saved records on this device to sync…');await fs.waitForPendingWrites();wipeSay('Loading records…')}
    const loaded=await wipeLoad(k,n=>{if(WIPE===t)wipeSay(`Loading records… ${n.toLocaleString()}`)});
    if(WIPE!==t)return;Object.assign(t,loaded);
  }catch(e){if(WIPE===t)wipeSay('Unable to load the records, so nothing was deleted. '+e.message,true);return}
  if(!t.total)return wipeSay(k==='stock'?'Every product is already at 0.':'There is nothing to delete.');
  const list=Object.entries(t.dels).filter(([,l])=>l.length).map(([c,l])=>`<li><b>${l.length.toLocaleString()}</b> ${COL_NAMES[c]||c}</li>`),col=t.fixes[0]?.d.ref.parent.id;
  if(t.fixes.length)list.push(`<li><b>${t.fixes.length.toLocaleString()}</b> ${COL_NAMES[col]||col} ${k==='stock'?'set to 0':'updated, not deleted'}</li>`);
  const warn=wipeWarnings(t),verb=WIPES[k].verb||'Delete';if(t.total>=20000)warn.push('The free Firebase plan allows 20,000 deletes a day. If this stops, continue tomorrow.');
  wipeBox(k,`<ul>${list.join('')}</ul>${warn.map(x=>`<p>${esc(x)}</p>`).join('')}
  <p><b>This cannot be undone.</b> Download the backup first. It is for looking up old records only and cannot be loaded back. Keep it private.</p>
  <button type="button" id="wipeSave" onclick="wipeBackup()">Download backup</button>
  <form onsubmit="startWipe(event)"><label>Type ${wipeWord(k)} to continue<input id="wipeWord" autocomplete="off" autocapitalize="characters" spellcheck="false"></label>
  <p id="wipeInfo" role="status"></p><div class="detail-actions"><button type="button" onclick="closeWipe()">Cancel</button><button class="del" id="wipeGo">${verb} ${WIPES[k].name.toLowerCase()}</button></div></form>`);
  $('#wipeSave').focus();
}
function closeWipe(){if(WIPE?.busy)return;WIPE=null;closeM()}
function wipeBackup(){
  const t=WIPE,data=Object.fromEntries(Object.entries(t.dels).map(([c,l])=>[c,l.map(d=>({_path:d.ref.path,...d.data()}))]));
  if(t.fixes.length)data[t.fixes[0].d.ref.parent.id]=t.fixes.map(({d})=>({_path:d.ref.path,...d.data()}));
  const a=document.createElement('a');a.href=URL.createObjectURL(new Blob([JSON.stringify(data)],{type:'application/json'}));a.download=`ebs-backup-${t.k}-${today()}.json`;a.click();setTimeout(()=>URL.revokeObjectURL(a.href),6e4);
  t.saved=true;$('#wipeSave').textContent='Download again';wipeSay('Backup downloaded. Check that the file is on this device.');$('#wipeWord').focus();
}
async function startWipe(e){
  e.preventDefault();const t=WIPE,word=wipeWord(t.k);if(t.busy)return;
  if(!t.saved)return wipeSay('Download the backup first.',true);
  if($('#wipeWord').value.trim().toUpperCase()!==word)return wipeSay(`Type ${word} exactly.`,true);
  if(!navigator.onLine)return wipeSay('This needs an internet connection.',true);
  t.busy=true;document.querySelectorAll('.wipe button,.wipe input').forEach(x=>x.disabled=true);
  const stay=ev=>{ev.preventDefault();ev.returnValue=''};addEventListener('beforeunload',stay);
  wipeSay('Working… Keep this page open.');
  try{
    await wipeRun(t,(n,all)=>wipeSay(`Working… ${n.toLocaleString()} of ${all.toLocaleString()}. Keep this page open.`));
    t.busy=false;closeWipe();toast(t.k==='stock'?'Stock reset to 0.':WIPES[t.k].name+' deleted.');
  }catch(x){
    t.busy=false;wipeBox(t.k,`<p id="wipeInfo" class="bad" role="alert"></p><div class="detail-actions"><button type="button" onclick="closeWipe()">Close</button><button type="button" class="p" onclick="openWipe('${t.k}')">Continue</button></div>`);
    wipeSay('This stopped before it finished. Continue to load and delete what is left. '+(x.code==='permission-denied'?'The server refused: the new Firestore rules may not be published yet.':x.message),true);
  }finally{removeEventListener('beforeunload',stay)}
}
