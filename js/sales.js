/* ---------- line editor + entry modals ---------- */
let K=null;
const blank=n=>[...Array(n)].map(()=>({pid:'',qty:'',price:'',np:''}));
// A row counts in units, or in packs (r.u==='pack'). An edited line keeps the pack size it was sold with.
const packOf=r=>r.pk||(P[r.pid]?.pack?{u:P[r.pid].pack,size:P[r.pid].size}:null);
const rowLine=r=>packLine(P[r.pid]?.unit,r.u==='pack'?packOf(r):null,r.qty,String(r.price).trim()===''?NaN:toR(r.price)),mq=r=>rowLine(r).qty||0;
const rowOf=l=>{const s=shown(l,l.price||0);return{pid:l.pid,qty:s.q,price:pr(s.each),np:'',u:l.pk?'pack':'unit',...(l.pk?{pk:{u:l.pk.u,size:l.pk.size}}:{})}}; // a saved line back to a row
const rowErr=()=>{const r=R.find(r=>r.pid&&!(mq(r)>0));return r?`${P[r.pid].name}: ${badQty(P[r.pid].unit)}`:''};
const opts=v=>'<option value="">Select item</option>'+ids().filter(i=>P[i].active!==false).map(i=>`<option value="${i}" ${i===v?'selected':''}>${esc(P[i].name)}</option>`).join('');
const mh=t=>`<div class="mh"><h2>${t}</h2><button type="button" onclick="closeM()" aria-label="Close" title="Close"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18"/></svg></button></div>`;
function openM(k){K=k;EDIT=null;selectedCustomer=null;customerCache=[];accountCache=[];supplierCache=[];R=blank(10);$('#md').innerHTML=k==='s'?saleForm():restForm();$('#md').classList.add('on');document.body.style.overflow='hidden';drawRows();if(k!=='s')loadSupplierOptions()}
function closeM(){K=null;EDIT=null;$('#md').classList.remove('on');$('#md').innerHTML='';document.body.style.overflow='';if(me)soft()} // soft() waits while a modal is open, so catch up here
function openAdd(title,fields,save,hint='',label=title){
  K='a';$('#md').innerHTML=`<div class="mbox modal-form add-form" role="dialog" aria-modal="true" aria-labelledby="addTitle"><div class="detail-head"><h2 id="addTitle">${title}</h2><button type="button" onclick="closeM()">Close</button></div><form onsubmit="submitAdd(event,${save})"><div class="f">${fields}</div>${hint?`<p>${hint}</p>`:''}<div class="detail-actions"><button type="button" onclick="closeM()">Cancel</button><button class="p" id="addSave">${label}</button></div></form></div>`;
  $('#md').classList.add('on');$('.add-form').querySelector('input,select').focus();
}
async function submitAdd(e,save){e.preventDefault();const b=$('#addSave');b.disabled=true;try{await save()}finally{b.disabled=false}}
const clearM=async()=>{if(await uiConfirm('Clear the form?'))openM(K)};
function drawRows(){
  const s=K==='s',b=K==='in'||K==='out'; // in, out = the Borrow forms; only in has a price, the lender's
  $('#rows').innerHTML=R.map((r,i)=>`<tr><td style="width:80px"><input type="number" min="0" step="any" inputmode="decimal" value="${r.qty}" oninput="setR(${i},'qty',this.value)">
  <td><div class="item-search"><input type="text" autocomplete="off" placeholder="Type item name" value="${esc(r.pid?(P[r.pid]?.name||''):(r.search||''))}" oninput="searchItem(${i},this.value)" aria-label="Search item"><div class="item-suggestions" id="suggest${i}" hidden></div></div>${b?'':unitPick(r,i)}${s?`<div class="lent" id="ln${i}"></div>`:''}
  ${b?`${K==='in'?`<td><input type="number" min="0.01" step="any" value="${r.lp||''}" placeholder="If known" aria-label="Lender's price each" oninput="setR(${i},'lp',this.value)">`:''}<td class="r" style="width:110px" id="rs${i}"></tr>`:`${s?`<td class="r" style="width:110px">${r.pid?rate(basePrice(P[r.pid])*(r.u==='pack'?packOf(r)?.size||1:1)):''}<td style="width:110px"><input type="number" min="0" step="any" value="${r.price}" oninput="setR(${i},'price',this.value)">`
     :`<td style="width:110px"><input type="number" min="0" step="any" value="${r.price}" oninput="setR(${i},'price',this.value)">${can('price')?`<td style="width:110px"><input type="number" min="0" step="0.01" value="${r.np||''}" placeholder="${r.pid?'Now '+pe(P[r.pid].price||0)+(packOf(r)?' / '+esc(P[r.pid].unit):''):''}" aria-label="New selling price" oninput="setR(${i},'np',this.value)">`:''}`}
  <td class="r" style="width:110px" id="lt${i}">${s?'<td class="r" style="width:110px" id="rs'+i+'">':''}${EDIT?`<td class="x"><button type="button" onclick="dropRow(${i})" aria-label="Remove ${esc(P[r.pid]?.name||'empty row')}">Remove</button>`:''}</tr>`}`).join('');
  tot();
}
// box or kg: a restock must choose, because a wrong guess puts 25 times too much or too little in stock
const unitPick=(r,i)=>r.pid&&packOf(r)?`<div class="upick" role="group" aria-label="Unit of ${esc(P[r.pid]?.name)}">${[['pack',packOf(r).u],['unit',P[r.pid]?.unit||'pc']].map(([u,t])=>`<button type="button" aria-pressed="${r.u===u}" onclick="setU(${i},'${u}')">${esc(t)}</button>`).join('')}<small id="un${i}"></small></div>`:r.pid?`<small class="unote" id="un${i}"></small>`:'';
function setU(i,u){
  const r=R[i],k=packOf(r).size,c=toR(r.price),was=r.u;if(was===u)return;r.u=u;
  if(was)r.price=r.price===''?'':pr(u==='pack'?c*k:c/k);else if(r.price==='')r.price=pr(basePrice(P[r.pid])*(u==='pack'?k:1)); // a price typed before choosing stays
  drawRows();
}
function unitNote(r){ // what this row does to stock, and a warning when the cost each looks like the wrong unit
  const p=P[r.pid],k=packOf(r);if(!p)return'';if(k&&!r.u)return`<b class="low">Choose ${esc(k.u)} or ${esc(p.unit)}</b>`;
  const l=rowLine(r),n=l.qty||0,last=basePrice(p),a=[];if(String(r.qty).trim()&&!n)return`<b class="low">${esc(badQty(p.unit))}</b>`;
  if(k)a.push(r.u==='pack'?`1 ${esc(k.u)} = ${k.size} ${esc(p.unit)}. ${K==='r'?'Adds to stock':'Takes from stock'}: ${n} ${esc(p.unit)}, ${rate(l.each||0)} per ${esc(p.unit)}`:`Per ${esc(p.unit)}`);
  if(K==='r'&&costOdd(l.each,last))a.push(`<b class="low">Last cost was ${rate(last)} per ${esc(p.unit||'pc')}. Check the ${k?'unit and ':''}price.</b>`);
  return a.join('<br>');
}
function tot(){
  const s=K==='s',b=K==='in'||K==='out';let t=0;
  R.forEach((r,i)=>{const l=rowLine(r),v=b?0:lineAmt(l.qty||0,l.each||0);t+=v;const u=$('#un'+i);if(u)u.innerHTML=unitNote(r);if(!b)$('#lt'+i).textContent=r.pid?peso(v):'';const e=$('#rs'+i);if(e){e.textContent=r.pid?`${stk(r.pid)} ${P[r.pid]?.unit||''}`:'';e.classList.toggle('short',!!r.pid&&K!=='in'&&mq(r)>r3(stk(r.pid)+(EDIT?.lines.find(l=>l.pid===r.pid)?.qty||0)))}const n=$('#ln'+i);if(n)n.innerHTML=lentNote(r)});
  if(b)return;
  if(!s){$('#sub').textContent=peso(t);t+=toC($('#r_other').value)+toC($('#r_del').value)}
  $('#tot').textContent=peso(t);
}
function lentNote(r){ // a borrowed item: what the lender charges, next to our selling price
  const at=r.pid?owedAt(r.pid):null;if(at===null)return'';const low=at-(rowLine(r).each||0);
  return `Borrowed, ${r3(P[r.pid].owe)} not returned yet. ${at?`Lender's price: <b>${rate(at)}</b>`:"No lender's price yet."}${at&&low>0?`<br><b class="low">Selling below it by ${rate(low)} each</b>`:''}`;
}
function searchItem(i,value){
  R[i].search=value;R[i].pid='';hideItemSuggest();
  const box=$('#suggest'+i);if(!box)return;
  const q=value.trim().toLocaleLowerCase();
  if(!q){box.hidden=true;box.innerHTML='';tot();return}
  const found=ids().filter(id=>P[id].active!==false&&[P[id].name,P[id].sku].some(v=>String(v||'').toLocaleLowerCase().includes(q))).slice(0,30);
  box.innerHTML=found.length?found.map(id=>`<button type="button" data-choose-item="1" data-row="${i}" data-pid="${esc(id)}">${esc(P[id].name)}${specialTag(P[id])} <small style="color:var(--m)">${stk(id)} ${esc(P[id].unit)}${packText(P[id],stk(id))?` (${esc(packText(P[id],stk(id)))})`:''} in stock · ${peso(P[id].price||0)}</small></button>`).join(''):'<div class="no-match">No matching items found.</div>';
  box.hidden=false;tot();
  // fixed, so the scrolling table does not clip the list; opens upward when there is more room above
  const a=box.parentElement.getBoundingClientRect(),below=innerHeight-a.bottom-12,up=below<200&&a.top>below;
  Object.assign(box.style,{position:'fixed',left:a.left+'px',width:a.width+'px',right:'auto',top:up?'auto':a.bottom+'px',bottom:up?innerHeight-a.top+'px':'auto',maxHeight:Math.min(280,up?a.top-12:below)+'px'});
}
const hideItemSuggest=()=>document.querySelectorAll('.mt .item-suggestions').forEach(b=>b.hidden=true);
document.addEventListener('click',e=>{if(!e.target.closest('.mt .item-search'))hideItemSuggest()});
addEventListener('resize',hideItemSuggest);
addEventListener('scroll',e=>{if(!e.target.closest?.('.item-suggestions'))hideItemSuggest()},true);
document.addEventListener('click',e=>{const b=e.target.closest('button[data-choose-item]');if(!b)return;e.preventDefault();chooseItem(Number(b.dataset.row),b.dataset.pid)});
function chooseItem(i,id){R[i].search='';setR(i,'pid',id)}
function setR(i,k,v){R[i][k]=v;if(k==='pid'){R[i].lp='';delete R[i].pk;if(v){R[i].u=K==='r'&&P[v].pack?'':'unit';R[i].price=!R[i].u?'':K==='s'?pe(P[v].price):pr(basePrice(P[v]));if(!mq(R[i]))R[i].qty=1}drawRows()}else tot()}
const addR=(n=5)=>{R.push(...blank(n));drawRows();$('#rows').lastElementChild.scrollIntoView({block:'nearest'})};
function saleForm(){
  return `<div class="mbox entry">${mh('New sale')}<h3 class="sec">Sold to</h3><div class="f4">
  <label>Date<input id="s_date" type="date" value="${today()}"></label>
  <label>Customer <div class="item-search"><input id="s_cust" autocomplete="off" placeholder="Type to search customers…" onfocus="searchCustomer(this.value)" oninput="searchCustomer(this.value)"><div id="cust-suggest" class="item-suggestions" hidden></div></div></label>
  <label>Account <div class="item-search"><input id="s_acc" autocomplete="off" placeholder="Select a customer first" onfocus="searchAccount(this.value)" oninput="searchAccount(this.value)" disabled><div id="acct-suggest" class="item-suggestions" hidden></div></div></label>
  <label>Mode of payment<select id="s_mode">${MODES.map(m=>`<option>${m}</option>`).join('')}</select></label>
  <label>DR Number<input id="s_dr" placeholder="Optional"></label><label>PO Number<input id="s_po" placeholder="Optional"></label><label>SI Number<input id="s_si" placeholder="Optional"></label>
  <label>Notes<input id="s_notes" placeholder="Required for Lost"></label></div>
  <div class="w"><table class="mt s"><thead><tr><th>Quantity<th>Item<th class="r">Base price<th class="r">Price<th class="r">Total<th class="r">Stock left</tr></thead><tbody id="rows"></tbody></table></div>
  <div class="entry-foot"><button onclick="addR()">Add rows</button><span>Total <b id="tot">₱0.00</b></span><button onclick="clearM()">Clear</button><button class="p" id="pb" onclick="postSale()">Record sale</button></div></div>`;
}
let selectedCustomer=null, selectedAccountId='', customerCache=[], accountCache=[];
async function getCustomers(force){if(force||!customerCache.length)customerCache=await dayList('customers',force);return customerCache}
async function refreshCustomers(){try{await getCustomers(true);searchCustomer($('#s_cust').value);toast('Customer list is up to date.')}catch(e){toast('Unable to refresh the customer list: '+e.message,6000)}}
async function customerIdByName(name){const n=name.trim().toLowerCase(),hits=(await getCustomers().catch(()=>[])).filter(c=>(c.name||'').trim().toLowerCase()===n);return hits.length===1?hits[0].id:''}
async function searchCustomer(value){const box=$('#cust-suggest');if(!box)return;const addCust=`<div class="suggest-footer">${can('customers')?'<button type="button" data-add-customer="1">+ Add new customer</button>':''}<button type="button" data-refresh-customers="1">Refresh list</button></div>`;selectedCustomer=null;selectedAccountId='';accountCache=[];$('#s_acc').value='';$('#s_acc').disabled=true;const q=(value||'').trim().toLowerCase();try{const all=await getCustomers(),hits=all.filter(c=>(c.name||'').toLowerCase().includes(q)).slice(0,12);box.innerHTML=`<div class="suggest-results">${hits.map(c=>`<button type="button" data-customer-id="${esc(c.id)}">${esc(c.name)} <small>${esc(c.contact||'')}</small></button>`).join('')||'<div class="no-match">No matching customers found.</div>'}</div>${addCust}`;box.hidden=false}catch(e){box.innerHTML='<div class="no-match">Unable to load customers: '+esc(e.message)+'</div>'+addCust;box.hidden=false}}
function useCustomer(c){selectedCustomer=c;$('#s_cust').value=c.name;$('#cust-suggest').hidden=true;$('#s_acc').disabled=false;$('#s_acc').placeholder='Type to search accounts…'}
async function chooseCustomer(id){try{const all=await getCustomers(),c=all.find(x=>x.id===id);if(!c)return;useCustomer(c);const snap=await C('customers/'+id+'/accounts').get();if(selectedCustomer!==c||!$('#s_acc'))return;const got=snap.docs.map(d=>({id:d.id,...d.data()})).filter(a=>a.active!==false);accountCache=[...got,...accountCache.filter(a=>!got.some(x=>x.id===a.id))];$('#s_acc').focus();searchAccount($('#s_acc').value)}catch(e){uiAlert('Unable to load customer accounts: '+e.message)}}
const accountLabel=a=>a.code+' — '+a.description;
function searchAccount(value){const cur=accountCache.find(a=>a.id===selectedAccountId);if(cur&&value===accountLabel(cur))value='';else selectedAccountId='';const box=$('#acct-suggest');if(!box||!selectedCustomer)return;const q=(value||'').trim().toLowerCase();const hits=accountCache.filter(a=>`${a.code||''} ${a.description||''}`.toLowerCase().includes(q)).slice(0,15);box.innerHTML=`<div class="suggest-results">${hits.map(a=>`<button type="button" data-account-id="${esc(a.id)}">${esc(a.code)} — ${esc(a.description)} <small>${peso(a.total||0)}</small></button>`).join('')||'<div class="no-match">No matching accounts found.</div>'}</div>${can('customers')?`<div class="suggest-footer"><button type="button" data-add-account="1">+ Add account for ${esc(selectedCustomer.name)}</button></div>`:''}`;box.hidden=false}
function chooseAccount(id){const a=accountCache.find(x=>x.id===id);if(!a)return;selectedAccountId=id;$('#s_acc').value=accountLabel(a);$('#acct-suggest').hidden=true}
async function quickAddCustomer(){
  const typed=await uiPrompt('Customer name');if(typed===null)return;const name=typed.trim();if(!name)return uiAlert('Customer name is required. The customer was not saved.');
  const old=await customerIdByName(name);if(old){toast(name+' is already in the list.');return chooseCustomer(old)}
  const contact=await uiPrompt('Contact number (optional)')||'',address=await uiPrompt('Address (optional)')||'',ref=nid('customers'),data={name,contact,address,notes:'',active:true,by:me.uid,byName:me.name,at:TS},c={id:ref.id,...data},bt=fs.batch();
  bt.set(ref,data);aud(bt,'CUSTOMER_ADD','customers',ref.id,null,{name},'Add customer');
  if(customerCache.length)customerCache.push(c);accountCache=[];useCustomer(c); // chosen before the server answers, same as an account
  if(await send(bt,'Customer added.'))return;
  customerCache=customerCache.filter(x=>x.id!==c.id);if(selectedCustomer===c&&$('#s_cust'))searchCustomer(name);
}
async function quickAddAccount(){if(!selectedCustomer)return uiAlert('Select a customer first.');const code=await uiPrompt('Account code');if(code===null)return;if(!code.trim())return uiAlert('Account code is required. The account was not saved.');if(accountCache.some(a=>(a.code||'').toLowerCase()===code.trim().toLowerCase()))return uiAlert('This customer already has an account with that code.');const description=await uiPrompt('Account description');if(description===null)return;if(!description.trim())return uiAlert('Account description is required. The account was not saved.');const total=await uiPrompt('Account total (₱)','0');if(total===null||!Number.isFinite(Number(total))||Number(total)<0)return uiAlert('Invalid account total.');const ref=nid('customers/'+selectedCustomer.id+'/accounts'),data={code:code.trim(),description:description.trim(),total:toC(total),active:true,by:me.uid,byName:me.name,at:TS},bt=fs.batch();bt.set(ref,data);aud(bt,'CUSTOMER_ACCOUNT_ADD','customers/'+selectedCustomer.id+'/accounts',ref.id,null,{code:data.code,description:data.description},'Add customer account');
  accountCache.push({id:ref.id,...data});chooseAccount(ref.id); // listed before the server answers, which can take long on a weak connection
  if(await send(bt,'Account added to '+selectedCustomer.name+'.'))return;
  accountCache=accountCache.filter(a=>a.id!==ref.id);if(selectedAccountId===ref.id){selectedAccountId='';const f=$('#s_acc');if(f)f.value=''}
}
document.addEventListener('click',e=>{const c=e.target.closest('[data-customer-id]');if(c){e.preventDefault();chooseCustomer(c.dataset.customerId);return}const a=e.target.closest('[data-account-id]');if(a){e.preventDefault();chooseAccount(a.dataset.accountId);return}if(e.target.closest('[data-refresh-customers]')){e.preventDefault();refreshCustomers();return}if(e.target.closest('[data-add-customer]')){e.preventDefault();quickAddCustomer();return}if(e.target.closest('[data-add-account]')){e.preventDefault();quickAddAccount();return}if(!e.target.closest('#s_cust')&&!e.target.closest('#cust-suggest')&&$('#cust-suggest'))$('#cust-suggest').hidden=true;if(!e.target.closest('#s_acc')&&!e.target.closest('#acct-suggest')&&$('#acct-suggest'))$('#acct-suggest').hidden=true});
async function postSale(){
  const g=i=>$('#'+i).value.trim(),mode=g('s_mode'),dr=g('s_dr'),date=g('s_date')||today();
  const bad=rowErr();if(bad)return uiAlert(bad);
  const lines=R.filter(r=>r.pid).map(r=>{const{qty,each,pk}=rowLine(r);return{pid:r.pid,name:P[r.pid].name,qty,price:each,cost:P[r.pid].cost||0,...(pk?{pk}:{})}});
  if(!lines.length||lines.some(l=>!(l.qty>0)||!(l.price>=0)))return uiAlert('Check items, quantity, and price.');
  if(new Set(lines.map(l=>l.pid)).size!==lines.length)return uiAlert('Duplicate item detected. Combine quantities into one line.');
  if(!g('s_cust'))return uiAlert('Customer name is required.');
  if(mode==='Lost'&&!g('s_notes'))return uiAlert('A reason in Notes is required for Lost transactions.');
  let negReason='';const neg=lines.filter(l=>l.qty>stk(l.pid));
  if(neg.length){negReason=await uiPrompt('This will exceed available stock: '+neg.map(l=>l.name).join(', ')+'.\nReason for proceeding?')||'';if(!negReason)return}
  const total=lines.reduce((a,l)=>a+lineAmt(l.qty,l.price),0);
  if(!await uiConfirm(`Post this ${mode} transaction for ${peso(total)}?`))return;
  const customerId=selectedCustomer?.id||await customerIdByName(g('s_cust'));
  const {bt,meta}=buildSale({date,customer:g('s_cust'),customerId,account:g('s_acc'),accountId:selectedAccountId||'',mode,dr,po:g('s_po'),si:g('s_si'),notes:g('s_notes'),negReason,lines});
  $('#pb').disabled=true;
  if(await send(bt,'Sale posted successfully.',meta))closeM();else $('#pb').disabled=false;
}

/* ---------- daily sales ---------- */
function dailySales(){
 const d=today(),rows=D.filter(s=>s.date===d&&!s.rev).sort(lastFirst),posted=rows.filter(s=>!['Borrow','Lost'].includes(s.mode));
 const total=posted.reduce((n,s)=>n+(s.total||0),0),cash=rows.filter(s=>s.mode==='Cash').reduce((n,s)=>n+(s.total||0),0),check=rows.filter(s=>s.mode==='Check').reduce((n,s)=>n+(s.total||0),0),charge=rows.filter(s=>s.mode==='Charge').reduce((n,s)=>n+(s.total||0),0);
 return `<div class="detail-head" style="margin-bottom:18px"><div><h2 style="margin-bottom:5px">Daily Sales</h2><small style="color:var(--m)">Today's transactions · ${d}</small></div><div class="detail-actions"><button onclick="expSales()">Export CSV</button></div></div>
 <div class="grid"><div class="card"><span>Total Sales Today</span><b>${peso(total)}</b></div><div class="card"><span>Transactions</span><b>${rows.length}</b></div><div class="card"><span>Cash</span><b>${peso(cash)}</b></div><div class="card"><span>Check</span><b>${peso(check)}</b></div><div class="card"><span>Charge</span><b>${peso(charge)}</b></div></div>
 ${cashBox()}
 <div class="card w"><div style="display:flex;justify-content:space-between;align-items:center;gap:10px;flex-wrap:wrap;margin-bottom:14px"><h3 style="margin:0">Today's Transactions</h3><span class="tag">${rows.length} records</span></div><table><thead><tr><th>Time / Date</th><th>DR No.</th><th>Customer</th><th>Account</th><th>Payment</th><th class="r">Amount</th><th>Encoder</th><th>Actions</th></tr></thead><tbody>${rows.map(s=>`<tr><td>${clock(s.at)}<small class="sub">${niceDate(s.date)}</small></td><td>${esc(s.dr||'—')}</td><td>${esc(s.customer||'—')}</td><td>${esc(s.account||'—')}</td><td><span class="tag ${s.mode==='Charge'?'lo':s.mode==='Cash'?'ok':''}">${esc(s.mode||'—')}</span></td><td class="r"><b>${peso(s.total||0)}</b></td><td>${esc(s.byName||'—')}</td><td><button onclick="viewSale('${s.id}')">View</button> <button onclick="printDR('${s.id}')">Print</button> ${saleActions(s)}</td></tr>`).join('')||'<tr><td colspan="8" style="text-align:center;padding:30px;color:var(--m)">No sales transactions recorded today.</td></tr>'}</tbody></table></div>`;
}
const qtyCells=(l,c=0)=>{const s=shown(l,c,P[l.pid]?.unit||'');return`<td class="r">${s.q||0} ${esc(s.u)}${l.pk?`<small class="sub">${l.qty} ${esc(P[l.pid]?.unit||'')}</small>`:''}<td class="r">${rate(s.each)}<td class="r">${peso(lineAmt(l.qty||0,c))}`}; // quantity, price each, total
function viewSale(id){const s=D.find(x=>x.id===id);if(!s)return;$('#md').innerHTML=`<div class="mbox"><div class="detail-head"><div><span class="tag">TRANSACTION DETAILS</span><h2 style="margin:8px 0">DR ${esc(s.dr||'—')}</h2><div style="color:var(--m)">${esc(s.date||'')} · ${esc(s.customer||'')} · ${esc(s.mode||'')}</div></div><button onclick="closeM()">Close</button></div><div class="summary-grid"><div class="summary-box"><span>Total</span><b>${peso(s.total||0)}</b></div><div class="summary-box"><span>Paid</span><b>${peso(s.paid||0)}</b></div><div class="summary-box"><span>Balance</span><b>${peso(Math.max(0,(s.total||0)-(s.paid||0)-(s.adj||0)))}</b></div></div><div class="card w"><table><thead><tr><th>Item</th><th class="r">Qty</th><th class="r">Unit Price</th><th class="r">Line Total</th></tr></thead><tbody>${(s.lines||[]).map(l=>`<tr><td>${esc(l.name||P[l.pid]?.name||'Item')}</td>${qtyCells(l,l.price)}</tr>`).join('')}</tbody></table></div><div style="display:flex;justify-content:flex-end;gap:8px"><button onclick="printDR('${s.id}')">Print Receipt</button><button class="p" onclick="closeM()">Done</button></div></div>`;$('#md').classList.add('on');}

/* ---------- sales records + print ---------- */
function sales(){
  return `<h2>Sales Records <small>${latest()}</small></h2><div class="card w"><input id="q" placeholder="Search DR / customer / PO / SI" oninput="filt()" style="margin-bottom:8px"> <button onclick="expSales()">Export CSV</button>
  <table><thead><tr><th>Date<th>DR<th>Customer<th>PO<th>SI<th>Mode<th class="r">Total<th>By<th></tr></thead><tbody id="tb">
  ${D.filter(s=>!s.deleted).sort((a,b)=>b.date.localeCompare(a.date)||lastFirst(a,b)).map(s=>`<tr><td>${esc(s.date)}<td>${esc(s.dr)}<td>${esc(s.customer)}<td>${esc(s.po)}<td>${esc(s.si)}<td>${s.mode}${s.rev?' <span class="tag no" title="'+esc(s.rev.reason)+'">VOIDED</span>':''}${s.negReason?' <span class="tag lo" title="'+esc(s.negReason)+'">neg stock</span>':''}${s._p?' <span class="tag">pending sync</span>':''}${s.adj?' <span class="tag lo">returns</span>':''}<td class="r">${peso(s.total)}<td>${esc(s.byName)}<td><button onclick="printDR('${s.id}')">Print</button> ${can('sales')&&!s.rev&&['Cash','Check','Charge'].includes(s.mode)?`<button onclick="openRet('${s.id}')">Return</button>`:''} ${!s.rev&&!s.deleted&&can('saleAdmin')?`<button onclick="voidSale('${s.id}')">Reverse</button> ${saleActions(s)}`:''}${s.deleted?' <span class="tag no">DELETED</span>':''}</tr>`).join('')}</tbody></table>${olderBtn()}</div>`;
}

/* ---------- edit and delete a sale ---------- */
let EDIT=null,DEL=null; // EDIT = the sale as it was when the form opened; DEL = the sale to delete with its payments and returns
const lastFirst=(a,b)=>(b.at?.toMillis?.()??9e15)-(a.at?.toMillis?.()??9e15); // no time yet = just saved
const clock=t=>t?.toDate?t.toDate().toLocaleTimeString('en-PH',{timeZone:'Asia/Manila',hour:'numeric',minute:'2-digit'}):'Saving…';
const saleActions=s=>can('saleAdmin')&&!s.rev&&!s.borrow?`<button onclick="editSale('${s.id}')">Edit</button> <button onclick="deleteSale('${s.id}')">Delete</button>`:'';
const backQty=(s,pid)=>r3(((s.rtn||{})[pid]||0)+((s.ret||{})[pid]||0)); // pieces the customer already returned
const paidOf=s=>s.mode==='Charge'?s.paid||0:0; // only credit has payment records
const saleCash=s=>s.mode==='Cash'&&!s.rev&&!s.deleted?s.total||0:0;
const editCashDays=(a,b)=>{const x=saleCash(a),y=saleCash(b);return x===y&&(a.date===b.date||!x)?[]:[...(x?[a.date]:[]),...(y?[b.date]:[])]};
const saleSig=s=>JSON.stringify([s.date,s.mode,s.total,s.paid||0,s.adj||0,!!s.rev,s.lines.map(l=>[l.pid,l.qty,l.price,backQty(s,l.pid)])]);
const SALE_MOVED='This sale was changed on another device. Close this window and open it again.';
// Money of a closed day was already counted. Returns null after saying why, or the last closing before today.
async function cashFree(dates){
  if(!dates.length)return{};
  if(!navigator.onLine){uiAlert('This changes cash, so it needs an internet connection.');return null}
  let days;try{days=(await C('cashDays').orderBy('date','desc').limit(2).get({source:'server'})).docs.map(d=>d.data().date)}catch(e){uiAlert('The closed days could not be checked: '+e.message);return null}
  const day=today(),last=days.find(d=>d<day),old=dates.find(d=>last&&d<=last);
  if(old){uiAlert(`The cash of ${shortDay(old)} was already counted and closed, so it cannot be changed.`);return null}
  if(days.includes(day)){uiAlert('Today is already closed. Reopen it in Daily Sales first.');return null}
  return{last};
}
function editSale(id){
  const s=D.find(x=>x.id===id);if(!s||s.rev||s.deleted)return uiAlert('This transaction cannot be edited.');
  if(s.borrow)return uiAlert('This payment came from the Borrow page. Reverse it here, then settle the item again.');
  const f=(k,label,v,more='')=>`<label>${label}<input id="es_${k}" value="${esc(v||'')}" ${more}></label>`,fixed=paidOf(s)>0||s.adj||s.lines.some(l=>backQty(s,l.pid));
  K='s';EDIT=s;R=s.lines.map(rowOf);
  $('#md').innerHTML=`<div class="mbox entry" role="dialog" aria-modal="true" aria-label="Edit sale">${mh('Edit sale')}<h3 class="sec">DR ${esc(s.dr||'—')}, recorded by ${esc(s.byName||'—')}</h3><div class="f4">
  ${f('date','Date',s.date,'type="date" required')}${f('customer','Customer',s.customer)}${f('account','Account',s.account)}
  <label>Mode of payment<select id="es_mode" ${fixed?'disabled title="A payment or return is already recorded"':''}>${(s.mode==='Borrow'?[...MODES,'Borrow']:MODES).map(m=>`<option ${m===s.mode?'selected':''}>${m}</option>`).join('')}</select></label>
  ${f('dr','DR Number',s.dr)}${f('po','PO Number',s.po)}${f('si','SI Number',s.si)}${f('notes','Notes',s.notes)}</div>
  <div class="w"><table class="mt s"><thead><tr><th>Quantity<th>Item<th class="r">Base price<th class="r">Price<th class="r">Total<th class="r">Stock left<th>Remove</tr></thead><tbody id="rows"></tbody></table></div>
  <label class="why">Reason for the change<input id="es_why" placeholder="Required"></label>
  <div class="entry-foot"><button onclick="addR(1)">+ Add item</button><span>Before: ${peso(s.total)} &nbsp; Total <b id="tot"></b></span><button class="p" id="pb" onclick="saveSaleEdit()">Save changes</button></div></div>`;
  $('#md').classList.add('on');document.body.style.overflow='hidden';drawRows();
}
function dropRow(i){
  const n=backQty(EDIT,R[i].pid);if(n)return uiAlert(`${n} of ${P[R[i].pid]?.name||'this item'} was already returned, so it cannot be removed.`);
  R.splice(i,1);if(!R.length)R=blank(1);drawRows();
}
async function saveSaleEdit(){
  const s=EDIT,g=k=>$('#es_'+k).value.trim(),why=g('why'),mode=g('mode'),was=pid=>s.lines.find(l=>l.pid===pid);
  if(R.some(r=>!r.pid&&(r.search||'').trim()))return uiAlert('Choose each item from the list, or remove its row.');
  const lines=R.filter(r=>r.pid).map(r=>{const{qty,each,pk}=rowLine(r);return{pid:r.pid,name:P[r.pid]?.name||was(r.pid)?.name||'Item',qty,price:each,cost:was(r.pid)?.cost??P[r.pid]?.cost??0,...(pk?{pk}:{})}}),total=lines.reduce((n,l)=>n+lineAmt(l.qty||0,l.price),0),qty=pid=>lines.find(l=>l.pid===pid)?.qty||0;
  if(!lines.length||lines.some(l=>!(l.qty>0)||!(l.price>=0)))return uiAlert('Check items, quantity, and price.');
  if(new Set(lines.map(l=>l.pid)).size!==lines.length)return uiAlert('Each item should appear only once. Combine the quantities.');
  if(!g('date')||!g('customer'))return uiAlert('Date and customer are required.');
  if(mode==='Lost'&&!g('notes'))return uiAlert('A reason in Notes is required for Lost transactions.');
  const short=s.lines.find(l=>qty(l.pid)<backQty(s,l.pid));if(short)return uiAlert(`${short.name}: ${backQty(s,short.pid)} already returned, so the quantity cannot be lower.`);
  if(total<s.total&&total-(s.adj||0)<paidOf(s))return uiAlert(`The customer already paid ${peso(paidOf(s))}, so the total cannot be lower than that.`);
  const after={date:g('date'),customer:g('customer'),account:g('account'),mode,dr:g('dr'),po:g('po'),si:g('si'),notes:g('notes'),lines,total};
  const items=x=>JSON.stringify(x.map(l=>[l.pid,l.qty,l.price]));
  if(items(lines)===items(s.lines)&&Object.keys(after).every(k=>k==='lines'||after[k]===(s[k]||(k==='total'?0:''))))return uiAlert('Nothing was changed.');
  if(!why)return uiAlert('A reason for the change is required.');
  if(!await cashFree(editCashDays(s,after)))return;
  const over=lines.filter(l=>r3(l.qty-(was(l.pid)?.qty||0))>Math.max(0,stk(l.pid)));
  if(!await uiConfirm(`Save changes to DR ${s.dr||'—'}? Total: ${peso(s.total)} to ${peso(total)}.${over.length?'\nThis will exceed available stock: '+over.map(l=>l.name).join(', ')+'.':''}`))return;
  if(over.length)after.negReason=why;
  if(after.customer!==s.customer){after.customerId=await customerIdByName(after.customer);after.accountId=''}else if(after.account!==(s.account||''))after.accountId='';
  after.open=mode==='Charge'&&total-(s.paid||0)-(s.adj||0)>0;after.borrowOpen=mode==='Borrow'&&!!s.borrowOpen;
  const live=D.find(x=>x.id===s.id);if(EDIT!==s)return;if(!live||saleSig(live)!==saleSig(s))return uiAlert(SALE_MOVED);
  const bt=fs.batch(),pick=x=>({dr:x.dr||'',customer:x.customer||'',mode:x.mode,date:x.date,total:x.total,lines:x.lines});
  for(const pid of new Set([...s.lines,...lines].map(l=>l.pid))){
    const back=r3(s.lines.reduce((n,l)=>n+(l.pid===pid?l.qty:0),0)-qty(pid));if(!back)continue;
    bt.update(fs.doc('products/'+pid),{upAt:TS,stock:inc(back)});bt.set(nid('movements'),{pid,qty:back,type:'SALE_EDIT_ADJUSTMENT',ref:s.id,date:after.date,reason:why,cost:(was(pid)||lines.find(l=>l.pid===pid)).cost||0,...stamp()});
  }
  bt.update(fs.doc('sales/'+s.id),after);aud(bt,'SALE_EDIT','sales',s.id,pick(s),pick(after),why);
  $('#pb').disabled=true;if(await send(bt,'Sale updated.'))closeM();else if($('#pb'))$('#pb').disabled=false;
}
async function deleteSale(id){
  const s=D.find(x=>x.id===id);if(!s||s.deleted||s.rev)return;
  if(s.borrow)return uiAlert('This payment came from the Borrow page. Use Reverse instead.');
  if(!navigator.onLine)return uiAlert('Deleting a sale needs an internet connection.');
  let pays=[],rets=[];
  const docs=q=>q.get({source:'server'}).then(r=>r.docs.map(d=>({id:d.id,...d.data()})).filter(x=>x.sale===id&&!x.cancelled));
  try{ // a return is never dated before its sale was recorded; live has no index on returns.sale
    const made=s.at?.toMillis?new Date(s.at.toMillis()+288e5).toISOString().slice(0,10):today();
    [pays,rets]=await Promise.all([s.paid>0?docs(C('payments').where('sale','==',id)):[],s.lines.some(l=>(s.rtn||{})[l.pid])?docs(C('returns').where('date','>=',made)):[]]);
  }catch(e){return uiAlert('The payments and returns of this sale could not be loaded: '+e.message)}
  // A check that paid this sale leaves the checking accounts too, unless it cleared or paid other sales.
  const checks=[...new Set(pays.map(p=>p.check).filter(Boolean))];
  try{for(const c of checks){const e=(await fs.doc('bankEntries/'+c).get({source:'server'})).data();if(!e)continue;
    if(!e.open&&!e.void)return uiAlert(`Check ${e.no} for this sale already cleared. Undo Cleared in Checking Accounts first.`);
    if(e.pays.some(x=>x.doc!==id))return uiAlert(`Check ${e.no} also paid other sales. Mark it as bounced in Checking Accounts first.`)}
  }catch(e){return uiAlert('The check of this sale could not be loaded: '+e.message)}
  const cash=[...(saleCash(s)?[[s.date,-s.total]]:[]),...pays.filter(p=>p.method==='Cash').map(p=>[p.date,-p.amount]),...rets.filter(r=>(r.mode||s.mode)==='Cash').map(r=>[r.date,r.amount])];
  const free=await cashFree(cash.map(c=>c[0]));if(!free)return;
  const move=cash.filter(([d])=>free.last?d>free.last:d===today()).reduce((n,c)=>n+c[1],0),row=(a,b)=>`<li><span>${esc(a)}</span><b>${esc(b)}</b></li>`,part=(t,list)=>list.length?`<h4>${t}</h4><ul>${list.join('')}</ul>`:'';
  DEL={s,pays,rets,checks};
  openAdd('Delete this sale?',`<div class="del"><p>DR ${esc(s.dr||'—')}, ${esc(s.customer)}, ${niceDate(s.date)}, ${esc(s.mode)}, <b>${peso(s.total)}</b></p>
  ${part('Goes back to stock',s.lines.filter(l=>l.qty>backQty(s,l.pid)).map(l=>row(l.name,'+'+r3(l.qty-backQty(s,l.pid)))))}
  ${part('Payments that will be cancelled',pays.map(p=>row(`${niceDate(p.date)}, ${p.method}`,peso(p.amount))))}
  ${part('Returns that will be cancelled',rets.map(r=>row(`${niceDate(r.date)}, ${r.reason||'no reason'}`,peso(r.amount))))}
  ${part('Cash on hand',move?[row(move<0?'Goes down by':'Goes up by',peso(Math.abs(move)))]:[])}
  <p>It will no longer count in sales, balances and reports. The Audit Log keeps who deleted it and why.</p></div><label class="full">Reason for deleting<input id="dw" required></label>`,`confirmDelete`,'','Delete sale');
  $('#dw').focus();
}
async function confirmDelete(){
  const {s,pays,rets,checks}=DEL,why=$('#dw').value.trim(),ref=fs.doc('sales/'+s.id),date=today();if(!why)return uiAlert('A reason is required.');
  try{
    await fs.runTransaction(async t=>{ // a payment saved while this window was open must not be left behind
      const now=(await t.get(ref)).data();if(!now||now.deleted||saleSig(now)!==saleSig(s))throw Error(SALE_MOVED);
      const open=[];for(const c of checks){const e=await t.get(fs.doc('bankEntries/'+c));if(e.exists&&!e.data().void){if(!e.data().open)throw Error(SALE_MOVED);open.push(e.ref)}}
      open.forEach(r=>t.update(r,{open:false,void:true,why}));
      for(const l of s.lines){const n=r3(l.qty-backQty(s,l.pid));if(n>0){t.update(fs.doc('products/'+l.pid),{upAt:TS,stock:inc(n)});t.set(nid('movements'),{pid:l.pid,qty:n,type:'SALE_DELETE_ADJUSTMENT',ref:s.id,date,reason:why,cost:l.cost||0,...stamp()})}}
      pays.forEach(p=>t.update(fs.doc('payments/'+p.id),{cancelled:true}));rets.forEach(r=>t.update(fs.doc('returns/'+r.id),{cancelled:true}));
      t.update(ref,{deleted:true,open:false,borrowOpen:false,deletedAt:TS,deletedBy:me.uid});
      aud(t,'SALE_DELETE','sales',s.id,{dr:s.dr||'',customer:s.customer,total:s.total,paid:s.paid||0,returned:s.adj||0},{deleted:true,payments:pays.length,returns:rets.length},why);
    });
  }catch(e){return uiAlert(e.code==='permission-denied'?'Not deleted. This account does not have permission, or the cash of that day is already closed.':'Not deleted. '+e.message)}
  closeM();toast('Sale deleted. Stock and totals were adjusted.');
}

function receiptHtml(s){ // delivery receipt on short bond, same layout as the store's paper receipt
  const f=(label,v,c='')=>`<div class="${c}"><span>${label}</span><i>${esc(v||'')}</i></div>`,amt=c=>peso(c).replace('₱',''),each=c=>rate(c).replace('₱','');
  return `<article class="dr"><h1>E.B. SUZARA GENERAL MERCHANDISE</h1><p class="ad">Tawiran, Calapan City, Oriental Mindoro</p>
  <div class="drno"><b>DELIVERY RECEIPT</b><strong>Nº ${esc(s.dr||'________')}</strong></div>
  <div class="ln">${f('DELIVERED to:',s.customer)}${f('Date:',(s.date||'').replace(/^(\d+)-(\d+)-(\d+)$/,'$2-$3-$1'),'s')}</div>
  <div class="ln">${f('PROJECT:',s.account)}${f('Payment:',s.mode,'s')}</div>
  <div class="ln">${f('SI No.:',s.si)}${s.po?f('PO No.:',s.po):''}</div>
  <table><colgroup><col style="width:16mm"><col style="width:19mm"><col><col style="width:27mm"><col style="width:32mm"></colgroup>
  <thead><tr><th>QTY<th>UNIT<th>ARTICLES<th>UNIT PRICE<th>AMOUNT</tr></thead><tbody>${s.lines.map(l=>{const x=shown(l,l.price,P[l.pid]?.unit||'');return`<tr><td class="c">${x.q}<td class="c">${esc(x.u)}<td>${esc(l.name)}<td class="n">${each(x.each)}<td class="n">${amt(lineAmt(l.qty,l.price))}</tr>`}).join('')}${'<tr><td><td><td><td><td></tr>'.repeat(Math.max(0,15-s.lines.length))}
  <tr class="tot"><td colspan="3" class="n">TOTAL<td colspan="2" class="n">${peso(s.total)}</tr></tbody></table>
  <div class="fin"><div class="sig"><div>Checked By:<p></p></div><div>Received By:<p></p></div></div><p class="by"><span>Prepared by: ${esc(s.byName)}</span><span>Transaction ID: ${esc(s.id)}</span></p></div></article>`;
}
async function printDR(id){
  let s=D.find(x=>x.id===id); // on the Customers page D holds customers, so fetch the sale
  if(!s)try{const d=await fs.doc('sales/'+id).get();if(!d.exists)return uiAlert('Transaction not found.');s={id,...d.data()}}catch(e){return uiAlert('Unable to load transaction: '+e.message)}
  $('#print').innerHTML=receiptHtml(s);
  window.print();
}

document.addEventListener('keydown',e=>{if(e.ctrlKey&&e.key==='Enter'){const b=$('#pb');if(b&&!b.disabled&&$('#md').classList.contains('on'))b.click()}});
