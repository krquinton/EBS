/* ---------- customers / receivables / csv ---------- */
function customers(){
 return `<div class="page-head"><h2>Customers <small>customers and their accounts</small></h2>${can('customers')?`<button class="p" onclick="openAddCustomer()">+ Add customer</button>`:''}</div><div class="card w"><input id="q" placeholder="Search customer…" oninput="filt()"><table><thead><tr><th>Customer<th>TIN<th>Contact<th>Address<th>Actions</tr></thead><tbody id="tb">${D.filter(c=>c.active!==false).map(c=>`<tr><td>${esc(c.name)}${c.partner?' <span class="tag">Partner store</span>':''}<td>${esc(c.tin||'—')}<td>${esc(c.contact||'')}<td>${esc(c.address||'')}<td><button class="p" onclick="customerDetails('${c.id}')">Details</button> ${can('customers')?`<button onclick="editCustomer('${c.id}')">Edit</button> `:''}${can('archive')?`<button onclick="deleteCustomer('${c.id}')">Archive</button>`:''}</tr>`).join('')}</tbody></table></div>`;
}

// Returns the formatted TIN, or null when it is invalid or the user backs out of a duplicate.
async function checkTin(v,id){if(!tinOk(v)){uiAlert('Enter a 9-digit TIN, or 12 to 14 digits with the branch code.');return null}const tin=fmtTin(v),d=tin&&D.find(c=>c.id!==id&&c.active!==false&&c.tin===tin);return d&&!await uiConfirm(`${d.name} already has this TIN. Save anyway?`)?null:tin}
const customerFields=(c={})=>`<label>Customer name<input id="cn" value="${esc(c.name||'')}" required></label><label>TIN (optional)<input id="ctin" value="${esc(c.tin||'')}" placeholder="000-000-000-00000" inputmode="numeric" onchange="this.value=fmtTin(this.value)"></label><label>Contact number<input id="ct" value="${esc(c.contact||'')}"></label><label>Address<input id="ca" value="${esc(c.address||'')}"></label><label>Notes<input id="cnotes" value="${esc(c.notes||'')}"></label><label class="wide check"><input id="cpartner" type="checkbox" ${c.partner?'checked':''}>Partner store (we borrow from or lend to them)</label>`;
const openAddCustomer=()=>openAdd('Add customer',customerFields(),'addCustomer');
async function addCustomer(){
  const g=id=>$('#'+id).value.trim(),name=g('cn');if(!name)return uiAlert('Customer name is required.');
  const tin=await checkTin(g('ctin'));if(tin===null)return;
  const r=nid('customers'),bt=fs.batch();
  bt.set(r,{name,tin,contact:g('ct'),address:g('ca'),notes:g('cnotes'),partner:$('#cpartner').checked,active:true,by:me.uid,byName:me.name,at:TS});aud(bt,'CUSTOMER_ADD','customers',r.id,null,{name,tin},'Add customer');
  if(await send(bt,'Customer added.')){customerCache=[];closeM()}
}
function editCustomer(id){const c=D.find(x=>x.id===id);if(c)openAdd('Edit customer',customerFields(c),`()=>saveCustomerEdit('${id}')`,'','Save changes')}
async function saveCustomerEdit(id){
  const c=D.find(x=>x.id===id),v=i=>$('#'+i).value.trim();if(!c)return;if(!v('cn'))return uiAlert('Customer name is required.');
  const tin=await checkTin(v('ctin'),id);if(tin===null)return;
  const after={name:v('cn'),tin,contact:v('ct'),address:v('ca'),notes:v('cnotes'),partner:$('#cpartner').checked},bt=fs.batch();
  bt.update(fs.doc('customers/'+id),after);aud(bt,'CUSTOMER_EDIT','customers',id,{name:c.name,tin:c.tin||'',contact:c.contact||'',address:c.address||'',notes:c.notes||'',partner:!!c.partner},after,'');
  if(await send(bt,'Customer updated.')){customerCache=[];closeM()}
}
async function deleteCustomer(id){const c=D.find(x=>x.id===id);if(!c)return;if(!await uiConfirm(`Archive ${c.name}?`))return;const why=await uiPrompt('Reason (required)');if(!why)return;const bt=fs.batch();bt.update(fs.doc('customers/'+id),{active:false,deletedAt:TS,deletedBy:me.uid});aud(bt,'CUSTOMER_DELETE','customers',id,{active:true},{active:false},why);send(bt,'Customer archived successfully.')}
function viewRestock(id){const r=D.find(x=>x.id===id);if(!r)return;$('#md').innerHTML=`<div class="mbox">${deliveryView(r,'<button onclick="closeM()">Close</button>',r.supplier)}</div>`;$('#md').classList.add('on')}
function restocks(){return `<h2>Restock Records <small>${latest()}, deleting adds a reversal to the ledger</small></h2><div class="card w"><input id="q" placeholder="Search supplier / reference" oninput="filt()"><table><thead><tr><th>Date<th>Supplier<th>Reference<th class="r">Total<th>By<th>Actions</tr></thead><tbody id="tb">${D.map(r=>`<tr><td>${esc(r.date)}<td>${esc(r.supplier)}<td>${esc(r.ref||'')}<td class="r">${peso(r.total||0)}<td>${esc(r.byName||'')}<td><button onclick="viewRestock('${r.id}')">View items</button> ${r.reversed?'<span class="tag no">REVERSED</span>':!can('reverse')?'':`<button onclick="reverseRestock('${r.id}')">Delete / Reverse</button>`}</tr>`).join('')}</tbody></table>${olderBtn()}</div>`}
async function reverseRestock(id){const r=D.find(x=>x.id===id);if(!r||r.reversed)return;const why=await uiPrompt(`Reverse restock from ${r.supplier} for ${peso(r.total||0)}? Reason (required):`);if(!why)return;if(r.paid>0&&!await uiConfirm(`${peso(r.paid)} was already settled for this delivery. Ask ${r.supplier} for a refund or credit. Continue?`))return;if(!await uiConfirm('This will add reversal entries to the stock ledger; the history will not be deleted. Continue?'))return;const bt=fs.batch(),date=today();
 // the supplier's delivery before this one may be older than the loaded rows
 const before=list=>list.find(x=>x.supplierId===r.supplierId&&x.id!==id&&!x.reversed);let prev=before(D),known=!hasOlder();
 if(r.supplierId&&!prev&&!known)try{const s=await C('restocks').where('supplierId','==',r.supplierId).limit(500).get({source:'server'});prev=before(supDocs(s).sort((a,b)=>String(b.date||'').localeCompare(String(a.date||''))));known=true}catch(_){}
 r.lines.forEach(l=>{bt.set(nid('movements'),{pid:l.pid,qty:-l.qty,type:'RESTOCK_REVERSAL',ref:id,date,by:me.uid,byName:me.name,cost:l.landedUnit||l.cost||0,reason:why,at:TS});bt.update(fs.doc('products/'+l.pid),{upAt:TS,stock:inc(-l.qty)});if(l.oldCost!==undefined){bt.update(fs.doc('products/'+l.pid),{upAt:TS,cost:l.oldCost});bt.set(nid('priceHistory'),{pid:l.pid,type:'COST',old:P[l.pid]?.cost||0,new:l.oldCost,src:'Restock reversal',ref:id,reason:why,by:me.uid,byName:me.name,at:TS})}if(l.oldBase!==undefined&&l.oldBase!==l.cost&&basePrice(P[l.pid])===l.cost){bt.update(fs.doc('products/'+l.pid),{upAt:TS,base:l.oldBase});bt.set(nid('priceHistory'),{pid:l.pid,type:'BASE',old:l.cost,new:l.oldBase,src:'Restock reversal',ref:id,reason:why,by:me.uid,byName:me.name,at:TS})}if(l.np!==null&&l.np!==undefined&&l.oldPrice!==undefined){bt.update(fs.doc('products/'+l.pid),{upAt:TS,price:l.oldPrice,priceAt:null});bt.set(nid('priceHistory'),{pid:l.pid,type:'SELLING',old:P[l.pid]?.price||0,new:l.oldPrice,src:'Restock reversal',ref:id,reason:why,by:me.uid,byName:me.name,at:TS})}});
 bt.update(fs.doc('restocks/'+id),{reversed:true,open:false,reversedAt:TS,reversedBy:me.uid,reversedByName:me.name,reversalReason:why});if(r.supplierId&&(prev||known))bt.update(fs.doc('suppliers/'+r.supplierId),{lastDate:prev?.date||''});aud(bt,'RESTOCK_REVERSE','restocks',id,{reversed:false},{reversed:true},why);send(bt,'Restock reversed. The reversal is in the stock ledger.')}
function recv(){
  const tb=D.reduce((a,s)=>a+s.total-s.paid-(s.adj||0),0);
  return `<h2>Receivables <small>Open balance ${peso(tb)} (unpaid balances only)</small></h2><div class="card w"><input id="q" placeholder="Search…" oninput="filt()" style="margin-bottom:8px"><table><thead><tr><th>Date<th>DR<th>Customer<th class="r">Amount<th class="r">Paid<th class="r">Balance<th>Status<th></tr></thead><tbody id="tb">${D.map(s=>`<tr><td>${esc(s.date)}<td>${esc(s.dr)}<td>${esc(s.customer)}<td class="r">${peso(s.total)}<td class="r">${peso(s.paid)}<td class="r">${peso(s.total-s.paid-(s.adj||0))}<td><span class="tag ${s.paid?'lo':'no'}">${s.paid?'Partial':'Unpaid'}</span>${s._p?' <span class="tag">pending</span>':''}<td><button onclick="pay('${s.id}')">Record payment</button> <button onclick="hist('${s.id}')">History</button></tr>`).join('')}</tbody></table></div>`;
}
async function hist(id){const s=await C('payments').where('sale','==',id).get();uiAlert(s.docs.map(d=>d.data()).sort((x,y)=>x.date<y.date?-1:1).map(p=>`${p.date}  ${peso(p.amount)}  ${p.method} ${p.ref||''}  (${p.byName})${p.cancelled?'  CANCELLED':''}`).join('\n')||'No payments recorded.')}
function csv(rows,name){
  const t='\ufeff'+rows.map(r=>r.map(c=>{if(typeof c!=='number'){c=String(c??'');if(/^[=+\-@]/.test(c))c="'"+c}c=String(c);return /[",\n]/.test(c)?'"'+c.replace(/"/g,'""')+'"':c}).join(',')).join('\r\n');
  const a=document.createElement('a');a.href=URL.createObjectURL(new Blob([t],{type:'text/csv;charset=utf-8'}));a.download=name+'-'+today()+'.csv';a.click();
}
async function expSales(){
  let rows=D;if(cur==='sales'&&hasOlder()&&LIMIT<200)try{rows=(await C('sales').orderBy('date','desc').limit(200).get()).docs.map(d=>({id:d.id,...d.data()})).filter(s=>!s.deleted)}catch(e){return uiAlert('Unable to load the sales to export: '+e.message)}
  csv([['Date','DR','PO','SI','Customer','Account','Mode','Total','Paid (Charge)','Neg-stock reason','By']].concat(rows.map(s=>[s.date,s.dr,s.po,s.si,s.customer,s.account,s.mode,pe(s.total),s.mode==='Charge'?pe(s.paid):'',s.negReason,s.byName])),'sales');
}
const expStock=()=>csv([['Item','SKU','Unit','Stock','We owe','Lent','Restock level','Avg cost','Price','Stock value','Status','Category','Buy unit','Qty per buy unit']].concat(ids().map(i=>{const p=P[i];return [p.name,p.sku,p.unit,stk(i),r3(p.owe),r3(p.lent),p.restock||0,pr(p.cost||0),pe(p.price||0),pe(owned(i)*(p.cost||0)),status(i)[1],p.category||'',p.pack||'',p.size||'']})),'stock');

