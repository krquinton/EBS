/* ---------- Customer > Account > DR workspace ---------- */
// Loaded once when a customer is opened; moving between its pages and saving redraw from here, with no new reads.
let customerTrail={cid:null,aid:null,sid:null},TRAIL=null;
async function trailSales(c){ // by id, so a rename keeps history; by name only for sales saved without an id
 const [a,b]=await Promise.all([C('sales').where('customerId','==',c.id).limit(500).get(),C('sales').where('customer','==',c.name).limit(500).get()]);
 return {docs:[...a.docs,...b.docs.filter(d=>!d.data().customerId)]};
}
function trailBelongs(s,a){if(s.accountId)return s.accountId===a.id;const norm=v=>String(v||'').trim().toLowerCase().replace(/\s+/g,' ');const v=norm(s.account),code=norm(a.code),desc=norm(a.description);return v===norm(`${a.code||''} — ${a.description||''}`)||v===norm(`${a.code||''} - ${a.description||''}`)||v===code||v===desc;}
const saleBalance=s=>Math.max(0,(s.total||0)-(s.paid||0)-(s.adj||0));
const isOwed=s=>s.mode==='Charge'&&!s.rev&&!s.deleted&&saleBalance(s)>0;
const sumOf=(list,f)=>list.reduce((n,x)=>n+f(x),0);
const niceDate=d=>d?dayLabel(d,{dateStyle:'medium'}):'—';
async function customerDetails(id){
  const c=D.find(x=>x.id===id);if(!c)return;
  const t=TRAIL={accounts:[],sales:[],payments:[],loading:true,error:''};trailTo(id);
  try{
    const [as,ss]=await Promise.all([C(`customers/${id}/accounts`).get(),trailSales(c)]);
    t.accounts=as.docs.map(d=>({id:d.id,...d.data()}));t.sales=ss.docs.map(d=>({id:d.id,...d.data()})).filter(s=>!s.deleted).sort((x,y)=>String(y.date||'').localeCompare(String(x.date||'')));
    const paid=t.sales.filter(s=>s.paid>0).map(s=>s.id); // unpaid sales have no payments to read
    for(let i=0;i<paid.length;i+=30)(await C('payments').where('sale','in',paid.slice(i,i+30)).get()).forEach(d=>t.payments.push(d.data()));
    t.payments.sort((a,b)=>String(b.date||'').localeCompare(String(a.date||'')));
  }catch(e){t.error=e.message}
  t.loading=false;if(t===TRAIL&&$('.trail-workspace')&&!$('#md').classList.contains('on'))drawTrail();
}
function trailTo(cid,aid=null,sid=null){customerTrail={cid,aid,sid};drawTrail();scrollTo(0,0)}
function trailBack(){customerTrail={cid:null,aid:null,sid:null};lastPageHtml='';render()} // the customer list is still loaded
function drawTrail(){
  const {cid,aid,sid}=customerTrail,c=D.find(x=>x.id===cid&&x.active!==false);if(!c||!TRAIL)return trailBack();
  const a=TRAIL.accounts.find(x=>x.id===aid),s=TRAIL.sales.find(x=>x.id===sid),link=(label,go)=>go?`<button type="button" onclick="${go}">${esc(label)}</button>`:`<strong aria-current="page">${esc(label)}</strong>`;
  const crumbs=[link('Customers','trailBack()'),link(c.name,a&&`trailTo('${cid}')`)];if(a)crumbs.push(link(a.code||a.description||'Account',s&&`trailTo('${cid}','${aid}')`));if(s)crumbs.push(link('DR '+(s.dr||s.id)));
  $('#main').innerHTML=`<div class="trail-workspace"><div class="breadcrumbs" role="navigation" aria-label="Breadcrumb">${crumbs.join('<span aria-hidden="true">›</span>')}</div>${TRAIL.error?`<div class="card" role="alert">Unable to load this customer: ${esc(TRAIL.error)} <button type="button" onclick="customerDetails('${cid}')">Try again</button></div>`:s?trailSaleView(s):a?trailAccountView(c,a):trailCustomerView(c)}</div>`;
}
const trailHead=(title,info,actions='')=>`<div class="detail-head"><div><h2>${esc(title)}</h2><p class="muted">${esc(info)}</p></div>${actions?`<div class="detail-actions">${actions}</div>`:''}</div>`;
const payButton=aid=>can('sales')?`<button class="p" onclick="payFromTrail(${aid?`'${aid}'`:''})">Record payment</button>`:'';
function trailCustomerView(c){
  const {accounts,sales,payments,loading}=TRAIL,list=accounts.filter(a=>a.active!==false),info=[c.partner&&'Partner store',c.tin&&'TIN '+c.tin,c.contact,c.address].filter(Boolean).join(', ')||'No TIN, contact number, or address yet';
  const none=(n,text)=>`<tr><td colspan="${n}" class="empty">${loading?'Loading…':text}</td></tr>`,owed=sumOf(sales.filter(isOwed),saleBalance),drOf=p=>sales.find(s=>s.id===p.sale);
  return trailHead(c.name,info,payButton()+(can('customers')?`<button onclick="editCustomer('${c.id}')">Edit customer</button>`:''))+`
  <p class="owed">Outstanding balance <b class="${owed?'due':''}">${loading?'…':peso(owed)}</b></p>
  <div class="section-head"><h3>Accounts</h3>${can('customers')?`<button onclick="openAddAccount()">+ Add account</button>`:''}</div>
  <div class="card w"><table><thead><tr><th>Code<th>Account name<th class="r">Total<th class="r">Balance<th>Actions</tr></thead><tbody>${list.map(a=>{const own=sales.filter(s=>trailBelongs(s,a)&&!s.rev);return`<tr><td>${esc(a.code||'—')}<td>${esc(a.description||'—')}<td class="r">${peso(sumOf(own,s=>Math.max(0,(s.total||0)-(s.adj||0))))}<td class="r">${peso(sumOf(own.filter(isOwed),saleBalance))}<td><button onclick="trailTo('${c.id}','${a.id}')">View transactions</button> ${can('customers')?`<button onclick="editAccount('${a.id}')">Edit</button> `:''}${can('archive')?`<button onclick="deleteAccount('${a.id}')">Archive</button>`:''}</tr>`}).join('')||none(5,'No accounts yet.')}</tbody></table></div>
  <div class="section-head"><h3>Payments</h3></div>
  <div class="card w"><table><thead><tr><th>Date<th>DR<th>Account<th>Method<th>Reference<th class="r">Amount<th>Recorded by</tr></thead><tbody>${payments.map(p=>`<tr><td>${niceDate(p.date)}<td>${esc(drOf(p)?.dr||'—')}<td>${esc(p.account||drOf(p)?.account||'—')}<td>${esc(p.method||'—')}<td>${esc(p.ref||'—')}<td class="r">${peso(p.amount||0)}<td>${esc(p.byName||'—')}</tr>`).join('')||none(7,'No payments yet.')}</tbody></table></div>`;
}
function trailAccountView(c,a){
  const rows=TRAIL.sales.filter(s=>trailBelongs(s,a));
  return trailHead([a.code,a.description].filter(Boolean).join(' — '),`Balance ${peso(sumOf(rows.filter(isOwed),saleBalance))}`,payButton(a.id))+`<div class="card w"><table><thead><tr><th>Date<th>DR number<th>Mode<th class="r">Total<th class="r">Paid<th class="r">Balance<th>Actions</tr></thead><tbody>${rows.map(s=>`<tr><td>${niceDate(s.date)}<td>${esc(s.dr||'—')}<td>${esc(s.mode||'—')}${s.rev?' <span class="tag no">Voided</span>':''}<td class="r">${peso(s.total||0)}<td class="r">${s.mode==='Charge'?peso(s.paid||0):'—'}<td class="r">${s.mode==='Charge'?peso(s.rev?0:saleBalance(s)):'—'}<td><button onclick="trailTo('${c.id}','${a.id}','${s.id}')">View items</button> <button onclick="printDR('${s.id}')">Print</button></tr>`).join('')||'<tr><td colspan="7" class="empty">No transactions for this account yet.</td></tr>'}</tbody></table></div>`;
}
function trailSaleView(s){
  return trailHead('DR '+(s.dr||s.id),[niceDate(s.date),s.mode].filter(Boolean).join(', '),`<button onclick="printDR('${s.id}')">Print</button>`)+`<div class="card w"><table><thead><tr><th>Item<th class="r">Quantity<th class="r">Unit price<th class="r">Line total</tr></thead><tbody>${(s.lines||[]).map(l=>`<tr><td>${esc(l.name||P[l.pid]?.name||'Item')}<td class="r">${l.qty||0}<td class="r">${peso(l.price||0)}<td class="r">${peso((l.qty||0)*(l.price||0))}</tr>`).join('')||'<tr><td colspan="4" class="empty">No item details found.</td></tr>'}</tbody><tfoot><tr><th colspan="3" class="r">Total<th class="r">${peso(s.total||0)}</tr></tfoot></table></div>`;
}

/* ---------- accounts of the open customer ---------- */
const accountFields=(a={})=>`<label>Account code<input id="acode" value="${esc(a.code||'')}" required></label><label>Account name<input id="adesc" value="${esc(a.description||'')}" required></label>`;
const openAddAccount=()=>openAdd('Add account',accountFields(),'addAccount');
function readAccount(aid){
  const data={code:$('#acode').value.trim(),description:$('#adesc').value.trim()};
  if(!data.code||!data.description)return uiAlert('Account code and name are required.');
  if(TRAIL.accounts.some(a=>a.id!==aid&&a.active!==false&&(a.code||'').toLowerCase()===data.code.toLowerCase()))return uiAlert('This customer already has an account with that code.');
  return data;
}
async function addAccount(){
  const data=readAccount();if(!data)return;const t=TRAIL,path=`customers/${customerTrail.cid}/accounts`,r=nid(path),bt=fs.batch(),full={...data,total:0,by:me.uid,byName:me.name,at:TS};
  bt.set(r,full);aud(bt,'CUSTOMER_ACCOUNT_ADD',path,r.id,null,data,'Add customer account');
  if(await send(bt,'Account added.')){t.accounts.push({id:r.id,...full});accountCache=[];closeM()}
}
function editAccount(aid){const a=TRAIL.accounts.find(x=>x.id===aid);if(a)openAdd('Edit account',accountFields(a),`()=>saveAccountEdit('${aid}')`,'','Save changes')}
async function saveAccountEdit(aid){
  const data=readAccount(aid);if(!data)return;const a=TRAIL.accounts.find(x=>x.id===aid),path=`customers/${customerTrail.cid}/accounts`,bt=fs.batch();
  bt.update(fs.doc(path+'/'+aid),data);aud(bt,'CUSTOMER_ACCOUNT_EDIT',path,aid,{code:a.code||'',description:a.description||''},data,'');
  if(await send(bt,'Account updated.')){Object.assign(a,data);accountCache=[];closeM()}
}
async function deleteAccount(aid){
  const a=TRAIL.accounts.find(x=>x.id===aid),path=`customers/${customerTrail.cid}/accounts`;if(!a||!await uiConfirm(`Archive account ${a.code}?`))return;
  const why=await uiPrompt('Reason (required)');if(!why)return;const bt=fs.batch();
  bt.update(fs.doc(path+'/'+aid),{active:false,deletedAt:TS,deleteReason:why});aud(bt,'CUSTOMER_ACCOUNT_DELETE',path,aid,{active:true},{active:false},why);
  if(await send(bt,'Account archived.')){a.active=false;soft()}
}

/* ---------- payments (customer page and Receivables) ---------- */
let PAY=null;
function payFromTrail(aid){
  const a=TRAIL.accounts.find(x=>x.id===aid),list=TRAIL.sales.filter(s=>isOwed(s)&&(!a||trailBelongs(s,a)));
  if(TRAIL.loading)return;if(!list.length)return uiAlert('There are no unpaid charge transactions here.');openPay(list,TRAIL);
}
const pay=id=>{const s=D.find(x=>x.id===id);if(s)openPay([s],null)};
function openPay(list,trail){
  PAY={list,trail};
  openAdd('Record payment',`<label class="wide">Transaction<select id="py_sale" onchange="payBalance()">${list.map(s=>`<option value="${esc(s.id)}">${esc(`DR ${s.dr||'(none)'}, ${niceDate(s.date)}, balance ${peso(saleBalance(s))}`)}</option>`).join('')}</select></label><label>Amount ₱<input id="py_amt" type="number" min="0.01" step="0.01" inputmode="decimal" required></label><label>Payment date<input id="py_date" type="date" value="${today()}" required></label><label>Method<select id="py_method">${['Cash','Check','Bank','GCash'].map(m=>`<option>${m}</option>`).join('')}</select></label><label>Reference or OR number (optional)<input id="py_ref"></label>`,'savePay');
  payBalance();$('#py_amt').focus();$('#py_amt').select();
}
function payBalance(){const s=PAY.list.find(x=>x.id===$('#py_sale').value);$('#py_amt').value=pe(saleBalance(s));$('#py_amt').max=pe(saleBalance(s))}
async function savePay(){
  const p=PAY,v=i=>$('#'+i).value.trim(),s=p.list.find(x=>x.id===v('py_sale')),ref=fs.doc('sales/'+s.id),amount=toC(v('py_amt')),bt=fs.batch();
  const data={sale:s.id,customer:s.customer,account:s.account||'',amount,method:v('py_method'),ref:v('py_ref'),date:v('py_date')||today()};
  if(p.trail)try{const d=await ref.get();if(d.exists)Object.assign(s,d.data())}catch(_){} // the page may be old: 1 read, so a payment from another device is not missed
  const balance=isOwed(s)?saleBalance(s):0;
  if(!(amount>0)||amount>balance)return uiAlert(balance?`Enter an amount from ₱0.01 to ${peso(balance)}.`:'This transaction is already paid or no longer open.');
  bt.set(nid('payments'),{...data,by:me.uid,byName:me.name,at:TS});bt.update(ref,{paid:inc(amount),open:amount<balance});
  if(await send(bt,'Payment recorded.')){if(p.trail){s.paid=(s.paid||0)+amount;p.trail.payments.unshift({...data,byName:me.name})}closeM()}
}
