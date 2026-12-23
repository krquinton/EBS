/* ---------- suppliers: deliveries, what we owe, payments and BIR Form 2307 ---------- */
// restocks.paid = money given + tax withheld. A restock without `open` is from before this page, so we do not know if it was paid.
let SUP=null,OWE={open:[],cert:[]},SPAY=null,supplierCache=[];
const isUnpaid=r=>r.open===true&&!r.reversed&&saleBalance(r)>0;
const isOverdue=r=>isUnpaid(r)&&!!r.due&&r.due<today();
const supName=v=>String(v||'').trim().toLowerCase().replace(/\s+/g,' ');
const quarterOf=d=>{const[y,m]=d.split('-').map(Number);return`${y}-Q${Math.ceil(m/3)}`};
const certDue=q=>{const[y,n]=q.split('-Q').map(Number);return n===4?`${y+1}-01-20`:`${y}-${String(n*3+1).padStart(2,'0')}-20`}; // 2307 is due 20 days after the quarter
const taxBase=(gross,s)=>s?.vat===false?gross:Math.round(gross/1.12); // tax is computed on the amount without VAT
const taxOf=(gross,s)=>Math.round(taxBase(gross,s)*(s?.ewt??1)/100);
const supDocs=s=>s.docs.map(d=>({id:d.id,...d.data()}));

function openSuppliers(){SUP=null;OWE={open:[],cert:[]};loadOwed();return C('suppliers').orderBy('name').limit(500)}
async function loadOwed(){
  try{
    const [r,p]=await Promise.all([C('restocks').where('open','==',true).get(),can('supplierPay')?C('supplierPayments').where('cert','==','').get():{docs:[]}]);
    OWE={open:supDocs(r),cert:supDocs(p).filter(p=>!p.cancelled)};if(cur==='suppliers')soft();
  }catch(e){toast('Unable to load supplier balances: '+e.message,6000)}
}
function suppliers(){
  const list=D.filter(s=>s.active!==false),open=OWE.open.filter(isUnpaid),late=open.filter(isOverdue);
  return `<div class="page-head"><h2>Suppliers <small>deliveries and what we owe</small></h2>${can('restock')?`<div class="detail-actions"><button onclick="importSuppliers()">Add from old restocks</button><button class="p" onclick="openAddSupplier()">+ Add supplier</button></div>`:''}</div>
  <p class="owed">We owe <b class="${open.length?'due':''}">${peso(sumOf(open,saleBalance))}</b>${late.length?` <span class="tag no">Overdue ${peso(sumOf(late,saleBalance))}</span>`:''}</p>
  <div class="card w"><input id="q" placeholder="Search supplier…" aria-label="Search supplier" oninput="filt()"><table><thead><tr><th>Supplier<th>Contact<th>Last restock<th class="r">Balance<th>Status<th>Actions</tr></thead><tbody id="tb">${list.map(s=>{
    const own=open.filter(r=>r.supplierId===s.id),tax=OWE.cert.filter(p=>p.supplierId===s.id);
    return `<tr><td>${esc(s.name)}<td>${esc([s.person,s.contact].filter(Boolean).join(', ')||'—')}<td>${niceDate(s.lastDate)}<td class="r">${peso(sumOf(own,saleBalance))}<td>${own.some(isOverdue)?'<span class="tag no">Overdue</span> ':''}${tax.length?'<span class="tag lo">2307 to give</span>':''}<td><button class="p" onclick="supplierDetails('${s.id}')">Details</button> ${can('restock')?`<button onclick="editSupplier('${s.id}')">Edit</button> `:''}${can('archive')?`<button onclick="archiveSupplier('${s.id}')">Archive</button>`:''}</tr>`}).join('')||'<tr><td colspan="6" class="empty">No suppliers yet.</td></tr>'}</tbody></table></div>`;
}

/* ---------- supplier > delivery (loaded once, then redrawn from memory) ---------- */
async function supplierDetails(id){
  const t=SUP={id,rid:null,rows:[],pays:[],loading:true,error:''};drawSup();scrollTo(0,0);
  try{ // shortcut: 500 per supplier with no order, add a date index when one supplier gets near that
    const [r,p]=await Promise.all([C('restocks').where('supplierId','==',id).limit(500).get(),can('supplierPay')?C('supplierPayments').where('supplierId','==',id).limit(500).get():{docs:[]}]);
    const newest=(a,b)=>String(b.date||'').localeCompare(String(a.date||''));t.rows=supDocs(r).sort(newest);t.pays=supDocs(p).sort(newest);
  }catch(e){t.error=e.message}
  t.loading=false;if(t===SUP&&cur==='suppliers'&&!$('#md').classList.contains('on'))drawSup();
}
function supTo(rid=null){SUP.rid=rid;drawSup();scrollTo(0,0)}
function supBack(){ // carry what changed here back to the list, so it needs no new reads
  if(SUP&&!SUP.loading&&!SUP.error){
    const other=x=>x.supplierId!==SUP.id;OWE.open=[...OWE.open.filter(other),...SUP.rows.filter(isUnpaid)];OWE.cert=[...OWE.cert.filter(other),...SUP.pays.filter(p=>p.cert===''&&!p.cancelled)];
  }
  SUP=null;lastPageHtml='';render();
}
function drawSup(){
  const s=D.find(x=>x.id===SUP.id&&x.active!==false);if(!s)return supBack();
  const r=SUP.rows.find(x=>x.id===SUP.rid),link=(label,go)=>go?`<button type="button" onclick="${go}">${esc(label)}</button>`:`<strong aria-current="page">${esc(label)}</strong>`;
  const crumbs=[link('Suppliers','supBack()'),link(s.name,r&&'supTo()')];if(r)crumbs.push(link(r.ref?'Invoice '+r.ref:'Delivery '+niceDate(r.date)));
  $('#main').innerHTML=`<div class="trail-workspace"><div class="breadcrumbs" role="navigation" aria-label="Breadcrumb">${crumbs.join('<span aria-hidden="true">›</span>')}</div>${SUP.error?`<div class="card" role="alert">Unable to load this supplier: ${esc(SUP.error)} <button type="button" onclick="supplierDetails('${s.id}')">Try again</button></div>`:r?deliveryView(r):supplierView(s)}</div>`;
}
const payStatus=r=>r.reversed?'<span class="tag no">Reversed</span>':r.open===undefined?'<span class="tag">Not tracked</span>':!isUnpaid(r)?'<span class="tag ok">Paid</span>':`<span class="tag ${r.paid?'lo':'no'}">${r.paid?'Partial':'Unpaid'}</span>${isOverdue(r)?' <span class="tag no">Overdue</span>':''}`;
const payActions=r=>!can('supplierPay')||r.reversed?'':r.open===undefined?`<button onclick="markUnpaid('${r.id}')">Mark as unpaid</button>`:isUnpaid(r)?`<button onclick="payDelivery('${r.id}')">Record payment</button>`:'';
function supplierView(s){
  const {rows,pays,loading}=SUP,open=rows.filter(isUnpaid),none=(n,text)=>`<tr><td colspan="${n}" class="empty">${loading?'Loading…':text}</td></tr>`,refOf=p=>rows.find(r=>r.id===p.restock)?.ref||'—';
  const info=[s.tin&&'TIN '+s.tin,s.person,s.contact,s.address,s.terms&&`${s.terms} days to pay`].filter(Boolean).join(', ')||'No TIN, contact, or address yet';
  const quarters={};pays.filter(p=>p.wht>0&&!p.cancelled).forEach(p=>(quarters[quarterOf(p.date)]??=[]).push(p));
  return trailHead(s.name,info,(can('supplierPay')&&open.length?`<button class="p" onclick="payDelivery()">Record payment</button>`:'')+(can('restock')?`<button onclick="editSupplier('${s.id}')">Edit supplier</button>`:''))+`
  ${s.bank&&can('supplierPay')?`<p class="muted">Pay to: ${esc(s.bank)}</p>`:''}${s.notes?`<p class="muted">Notes: ${esc(s.notes)}</p>`:''}
  <p class="owed">We owe <b class="${open.length?'due':''}">${loading?'…':peso(sumOf(open,saleBalance))}</b></p>
  <div class="section-head"><h3>Deliveries</h3></div>
  <div class="card w"><table><thead><tr><th>Date<th>Invoice<th class="r">Items<th class="r">Total<th class="r">Balance<th>Due<th>Status<th>Actions</tr></thead><tbody>${rows.map(r=>`<tr><td>${niceDate(r.date)}<td>${esc(r.ref||'—')}<td class="r">${(r.lines||[]).length}<td class="r">${peso(r.total||0)}<td class="r">${r.open===undefined?'—':peso(isUnpaid(r)?saleBalance(r):0)}<td>${niceDate(r.due)}<td>${payStatus(r)}<td><button onclick="supTo('${r.id}')">View items</button> ${payActions(r)}</tr>`).join('')||none(8,'No deliveries yet.')}</tbody></table></div>
  ${can('supplierPay')?`<div class="section-head"><h3>Payments</h3></div>
  <div class="card w"><table><thead><tr><th>Date<th>Invoice<th>Method<th>Reference<th class="r">Paid to supplier<th class="r">Tax withheld<th>Recorded by</tr></thead><tbody>${pays.map(p=>`<tr><td>${niceDate(p.date)}<td>${esc(refOf(p))}<td>${esc(p.method)}${p.checkDate?`<small class="sub">Check date ${niceDate(p.checkDate)}</small>`:''}<td>${esc(p.ref||'—')}${p.cancelled?' <span class="tag no">Cancelled</span>':''}<td class="r">${peso(p.amount)}<td class="r">${peso(p.wht||0)}<td>${esc(p.byName||'—')}</tr>`).join('')||none(7,'No payments yet.')}</tbody></table></div>
  <div class="section-head"><h3>BIR Form 2307 (we give this to the supplier)</h3></div>
  <div class="card w"><table><thead><tr><th>Quarter<th class="r">Amount without VAT<th class="r">Tax withheld<th>Give on or before<th>Status<th>Actions</tr></thead><tbody>${Object.keys(quarters).sort().reverse().map(q=>{const list=quarters[q],left=list.filter(p=>!p.cert);return`<tr><td>${q.replace('-',' ')}<td class="r">${peso(sumOf(list,p=>p.base||0))}<td class="r">${peso(sumOf(list,p=>p.wht))}<td>${niceDate(certDue(q))}<td>${left.length?`<span class="tag ${certDue(q)<today()?'no':'lo'}">${certDue(q)<today()?'Late':'Not given yet'}</span>`:`<span class="tag ok">Given ${niceDate(list.map(p=>p.cert).sort().pop())}</span>`}<td>${left.length?`<button onclick="giveCert('${q}')">Mark as given</button>`:''}</tr>`}).join('')||none(6,'No tax withheld yet.')}</tbody></table></div>`:''}`;
}
function deliveryView(r,actions=payActions(r),from=''){
  const row=(a,b)=>`<tr><th colspan="3" class="r">${a}<th class="r">${peso(b)}</tr>`;
  return trailHead(r.ref?'Invoice '+r.ref:'Delivery',[from,niceDate(r.date),r.due&&'due '+niceDate(r.due),r.byName&&'received by '+r.byName,r.notes].filter(Boolean).join(', '),actions)+`<p>${payStatus(r)}</p>
  <div class="card w"><table><thead><tr><th>Item<th class="r">Quantity<th class="r">Unit cost<th class="r">Line total</tr></thead><tbody>${(r.lines||[]).map(l=>`<tr><td>${esc(l.name||P[l.pid]?.name||'Item')}<td class="r">${l.qty||0}<td class="r">${peso(l.cost||0)}<td class="r">${peso((l.qty||0)*(l.cost||0))}</tr>`).join('')||'<tr><td colspan="4" class="empty">No item details found.</td></tr>'}</tbody><tfoot>${r.other?row('Other charges',r.other):''}${r.delivery?row('Delivery',r.delivery):''}${row('Total',r.total||0)}${r.open===undefined?'':row('Paid, with tax withheld',r.paid||0)+row('Balance',isUnpaid(r)?saleBalance(r):0)}</tfoot></table></div>`;
}

/* ---------- supplier records ---------- */
const supplierFields=(s={})=>`<label>Supplier name<input id="sn" value="${esc(s.name||'')}" required></label><label>TIN (optional)<input id="stin" value="${esc(s.tin||'')}" placeholder="000-000-000-00000" inputmode="numeric" onchange="this.value=fmtTin(this.value)"></label><label>Contact person<input id="sperson" value="${esc(s.person||'')}"></label><label>Contact number<input id="scontact" value="${esc(s.contact||'')}"></label><label>Address<input id="saddr" value="${esc(s.address||'')}"></label><label>Days to pay (0 if none)<input id="sterms" type="number" min="0" max="365" step="1" value="${s.terms||0}"></label><label>Notes<input id="snotes" value="${esc(s.notes||'')}"></label>
  ${can('supplierPay')?`<label>Bank or GCash details<input id="sbank" value="${esc(s.bank||'')}"></label><label>Tax to withhold<select id="sewt">${[[1,'1% (goods)'],[2,'2% (services)'],[0.5,'0.5% (goods for wholesale)'],[0,'None']].map(([v,t])=>`<option value="${v}" ${v===(s.ewt??1)?'selected':''}>${t}</option>`).join('')}</select></label><label class="wide check"><input id="svat" type="checkbox" ${s.vat===false?'':'checked'}>VAT-registered (tax is computed on the amount without VAT)</label>`:''}`;
async function readSupplier(id){
  const v=i=>$('#'+i).value.trim(),name=v('sn'),terms=Number(v('sterms')||0);if(!name)return uiAlert('Supplier name is required.');
  if(!Number.isInteger(terms)||terms<0)return uiAlert('Days to pay must be a whole number.');
  if(D.some(s=>s.id!==id&&s.active!==false&&supName(s.name)===supName(name)))return uiAlert('This supplier is already in the list.');
  const tin=await checkTin(v('stin'),id);if(tin===null)return;
  return {name,tin,person:v('sperson'),contact:v('scontact'),address:v('saddr'),terms,notes:v('snotes'),...(can('supplierPay')?{bank:v('sbank'),ewt:Number(v('sewt')),vat:$('#svat').checked}:{})};
}
// Old restocks have only a typed name. Linking them by id keeps their history when the supplier is renamed.
function putSupplier(bt,data,old){
  const r=nid('suppliers'),lastDate=old.filter(x=>!x.reversed).map(x=>x.date||'').sort().pop()||'';
  bt.set(r,{...data,lastDate,active:true,by:me.uid,byName:me.name,at:TS});old.forEach(x=>bt.update(fs.doc('restocks/'+x.id),{supplierId:r.id}));
  aud(bt,'SUPPLIER_ADD','suppliers',r.id,null,data,'Add supplier');return {id:r.id,...data,lastDate,active:true};
}
async function createSupplier(data){
  const old=supDocs(await C('restocks').where('supplier','==',data.name).limit(400).get()).filter(x=>!x.supplierId),bt=fs.batch(),s=putSupplier(bt,data,old);
  return await send(bt,'Supplier added.')&&s;
}
const openAddSupplier=()=>openAdd('Add supplier',supplierFields(),'addSupplier');
async function addSupplier(){const data=await readSupplier();if(data&&await createSupplier(data))closeM()}
function editSupplier(id){const s=D.find(x=>x.id===id);if(s)openAdd('Edit supplier',supplierFields(s),`()=>saveSupplierEdit('${id}')`,'','Save changes')}
async function saveSupplierEdit(id){
  const s=D.find(x=>x.id===id),after=s&&await readSupplier(id);if(!after)return;const bt=fs.batch();
  bt.update(fs.doc('suppliers/'+id),after);aud(bt,'SUPPLIER_EDIT','suppliers',id,Object.fromEntries(Object.keys(after).map(k=>[k,s[k]??''])),after,'');
  if(await send(bt,'Supplier updated.'))closeM();
}
async function archiveSupplier(id){
  const s=D.find(x=>x.id===id);if(!s)return;const owed=sumOf(OWE.open.filter(r=>r.supplierId===id&&isUnpaid(r)),saleBalance);
  if(owed)return uiAlert(`We still owe ${s.name} ${peso(owed)}. Pay it before you archive this supplier.`);
  if(!await uiConfirm(`Archive ${s.name}?`))return;const why=await uiPrompt('Reason (required)');if(!why)return;const bt=fs.batch();
  bt.update(fs.doc('suppliers/'+id),{active:false,deletedAt:TS,deletedBy:me.uid});aud(bt,'SUPPLIER_ARCHIVE','suppliers',id,{active:true},{active:false},why);send(bt,'Supplier archived.');
}
async function importSuppliers(){
  let old;try{old=supDocs(await C('restocks').orderBy('date','desc').limit(400).get()).filter(r=>!r.supplierId&&supName(r.supplier))}catch(e){return uiAlert('Unable to load old restocks: '+e.message)}
  const groups={};old.forEach(r=>(groups[supName(r.supplier)]??=[]).push(r));
  const known=Object.fromEntries(D.filter(s=>s.active!==false).map(s=>[supName(s.name),s])),names=Object.keys(groups),added=names.filter(n=>!known[n]);
  if(!names.length)return uiAlert('All recent restocks already have a supplier.');
  if(!await uiConfirm(`Link ${old.length} old restock(s) to suppliers?${added.length?`\nNew suppliers: ${added.map(n=>groups[n][0].supplier.trim()).join(', ')}`:''}`))return;
  for(const n of names){ // one batch per supplier stays under the 500-write limit
    const bt=fs.batch(),list=groups[n],s=known[n];
    if(s){list.forEach(r=>bt.update(fs.doc('restocks/'+r.id),{supplierId:s.id}));const last=list.filter(r=>!r.reversed).map(r=>r.date||'').sort().pop();if(last>(s.lastDate||''))bt.update(fs.doc('suppliers/'+s.id),{lastDate:last})}
    else putSupplier(bt,{name:list[0].supplier.trim().replace(/\s+/g,' '),tin:'',person:'',contact:'',address:'',terms:0,notes:''},list);
    if(!await send(bt,'Suppliers linked.'))return;
  }
}

/* ---------- supplier choice in the Restock form ---------- */
async function loadSupplierOptions(pick='',force=false){
  try{if(force||!supplierCache.length)supplierCache=await dayList('suppliers',force)}catch(e){uiAlert('Unable to load suppliers: '+e.message)}
  const box=$('#r_sup');if(!box)return;
  box.innerHTML=`<option value="">Select supplier</option>${supplierCache.map(s=>`<option value="${esc(s.id)}" ${s.id===pick?'selected':''}>${esc(s.name)}</option>`).join('')}<option value="+">+ Add new supplier</option><option value="~">Refresh list</option>`;if(pick)setDue();
}
const setDue=()=>{const s=supplierCache.find(x=>x.id===$('#r_sup').value);$('#r_due').value=s?.terms?anlAdd($('#r_date').value||today(),s.terms):''};
async function pickSupplier(){
  if($('#r_sup').value==='~')return loadSupplierOptions('',true);
  if($('#r_sup').value!=='+')return setDue();
  $('#r_sup').value='';const name=(await uiPrompt('Supplier name')||'').trim();if(!name)return;
  let s=supplierCache.find(x=>supName(x.name)===supName(name));
  if(!s)try{s=await createSupplier({name,tin:'',person:'',contact:'',address:'',terms:0,notes:''});if(s)supplierCache.push(s)}catch(e){uiAlert('Unable to add supplier: '+e.message)}
  if(s)loadSupplierOptions(s.id);
}

/* ---------- payments and 2307 ---------- */
function payDelivery(rid){const s=D.find(x=>x.id===SUP.id),list=SUP.rows.filter(r=>isUnpaid(r)&&(!rid||r.id===rid));if(s&&list.length)openSupPay([...list].reverse(),s,SUP)} // oldest first
function openSupPay(list,s,trail){
  SPAY={list,s,trail};
  openAdd('Pay '+esc(s.name),`<label class="wide">Delivery<select id="sp_r" onchange="supPayBalance()">${list.map(r=>`<option value="${esc(r.id)}">${esc(`${r.ref?'Invoice '+r.ref:'No invoice'}, ${niceDate(r.date)}, balance ${peso(saleBalance(r))}`)}</option>`).join('')}</select></label><label>Amount to settle ₱<input id="sp_amt" type="number" min="0.01" step="0.01" inputmode="decimal" oninput="supPayTax()" required></label><label>Tax withheld ₱ (2307)<input id="sp_wht" type="number" min="0" step="0.01" inputmode="decimal" oninput="supPayNet()" required></label><label>Payment date<input id="sp_date" type="date" value="${today()}" required></label><label>Method<select id="sp_method" onchange="supPayKind(this)">${['Cash','Check','Bank','GCash'].map(m=>`<option>${m}</option>`).join('')}</select></label><label>Reference or check number (optional)<input id="sp_ref"></label><label id="sp_cd" hidden>Check date<input id="sp_check" type="date"></label>`,'saveSupPay','<span id="sp_net" aria-live="polite"></span>','Record payment');
  supPayBalance();
}
// A check goes to the checking accounts. Without that permission it is recorded here only, as before.
function supPayKind(m){
  const {list,s}=SPAY,check=m.value==='Check';if(!check||!can('bank')){$('#sp_cd').hidden=!check;return}
  if(!navigator.onLine){m.value='Cash';return uiAlert('Paying by check needs an internet connection.')}
  checkForm({supplier:s,list,picked:$('#sp_r').value,amount:toC($('#sp_amt').value),done:()=>{if(cur!=='suppliers')return;SUP?supplierDetails(SUP.id):loadOwed()}});
}
function supPayBalance(){const r=SPAY.list.find(x=>x.id===$('#sp_r').value);$('#sp_amt').value=$('#sp_amt').max=pe(saleBalance(r));supPayTax()}
function supPayTax(){$('#sp_wht').value=pe(taxOf(toC($('#sp_amt').value),SPAY.s));supPayNet()}
function supPayNet(){const s=SPAY.s,gross=toC($('#sp_amt').value);$('#sp_net').textContent=`Give the supplier ${peso(gross-toC($('#sp_wht').value))}. Suggested tax: ${s.ewt??1}% of ${peso(taxBase(gross,s))}${s.vat===false?'':' (without VAT)'}.`}
async function saveSupPay(){
  const p=SPAY,v=i=>$('#'+i).value.trim(),r=p.list.find(x=>x.id===v('sp_r')),ref=fs.doc('restocks/'+r.id),gross=toC(v('sp_amt')),wht=toC(v('sp_wht')),method=v('sp_method'),bt=fs.batch(),pr=nid('supplierPayments');
  try{const d=await ref.get();if(d.exists)Object.assign(r,d.data())}catch(_){} // 1 read, so a payment from another device is not missed
  const balance=isUnpaid(r)?saleBalance(r):0;
  if(!(gross>0)||gross>balance)return uiAlert(balance?`Enter an amount from ₱0.01 to ${peso(balance)}.`:'This delivery is already paid or was reversed.');
  if(!(wht>=0)||wht>gross)return uiAlert('Tax withheld must be from ₱0.00 up to the amount to settle.');
  const data={restock:r.id,supplierId:p.s.id,supplier:p.s.name,amount:gross-wht,wht,method,ref:v('sp_ref'),date:v('sp_date')||today(),...(wht?{base:taxBase(gross,p.s),cert:''}:{}),...(method==='Check'&&v('sp_check')?{checkDate:v('sp_check')}:{})};
  bt.set(pr,{...data,by:me.uid,byName:me.name,at:TS});bt.update(ref,{paid:inc(gross),open:gross<balance});aud(bt,'SUPPLIER_PAY','supplierPayments',pr.id,null,{supplier:p.s.name,total:gross,wht},'');
  if(await send(bt,'Payment recorded.')){if(p.trail){r.paid=(r.paid||0)+gross;r.open=gross<balance;p.trail.pays.unshift({id:pr.id,...data,byName:me.name})}closeM()}
}
async function markUnpaid(id){
  const r=SUP.rows.find(x=>x.id===id);if(!r||!await uiConfirm(`Mark this delivery as unpaid? It adds ${peso(r.total||0)} to what we owe.`))return;
  const bt=fs.batch();bt.update(fs.doc('restocks/'+id),{open:true,paid:0});aud(bt,'RESTOCK_UNPAID','restocks',id,null,{open:true},'');
  if(await send(bt,'Marked as unpaid.')){Object.assign(r,{open:true,paid:0});soft()}
}
async function giveCert(q){
  const list=SUP.pays.filter(p=>p.wht>0&&!p.cert&&!p.cancelled&&quarterOf(p.date)===q),date=today();if(!list.length||!await uiConfirm(`Mark the ${q.replace('-',' ')} Form 2307 (${peso(sumOf(list,p=>p.wht))}) as given to the supplier?`))return;
  const bt=fs.batch();list.forEach(p=>bt.update(fs.doc('supplierPayments/'+p.id),{cert:date}));aud(bt,'SUPPLIER_2307','suppliers',SUP.id,null,{quarter:q,total:sumOf(list,p=>p.wht)},'');
  if(await send(bt,'2307 marked as given.')){list.forEach(p=>p.cert=date);soft()}
}
