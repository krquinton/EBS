/* ---------- borrow: items exchanged with partner stores ---------- */
// borrows/{id}: dir 'in' = we borrowed, 'out' = we lent. products.owe and products.lent hold the open quantities, so other pages need no extra reads.
let SIDE='in',PARTNERS=null,SETTLE=null,OLD_LENDS=[];
// Lends made before this page existed are sales with mode Borrow; they stay listed until returned.
function openBorrows(){
  PARTNERS=null;
  C('sales').where('borrowOpen','==',true).get().then(s=>{OLD_LENDS=s.docs.map(d=>({id:d.id,...d.data()}));if(cur==='borrow')soft()},()=>{});
  return C('borrows').where('open','==',true);
}
function borrow(){
  const rows={in:[],out:[]},row=(b,l,left,btn,price='')=>`<tr><td>${dayLabel(b.date,{dateStyle:'medium'})}${b._p?' <span class="tag">pending</span>':''}<td>${esc(b.partner||b.customer)}<td>${esc(l.name)}<td class="r">${l.qty} ${esc(P[l.pid]?.unit||'')}<td class="r">${r3(l.qty-left)}<td class="r"><b>${left}</b>${price}<td>${!b.due?'—':b.due<today()?`<span class="tag no">Overdue, ${dayLabel(b.due,{month:'short',day:'numeric'})}</span>`:dayLabel(b.due,{dateStyle:'medium'})}<td>${btn}</tr>`;
  const newest=(a,b)=>a.date<b.date?1:-1,mine=[];
  D.slice().sort(newest).forEach(b=>b.lines.forEach(l=>{const left=leftOf(b,l);if(!(left>0))return;const at=lentAt(b,l.pid),own=b.dir==='in';if(own)mine.push({b,l});
    rows[b.dir].push(row(b,l,left,`${own?`<button onclick="openLenderPrice('${b.id}','${l.pid}')">${at?'Edit price':'Add price'}</button> `:''}<button onclick="openSettle('${b.id}','${l.pid}')">Settle</button>`,own?`<td class="r">${at?rate(at):'<span class="tag lo">None yet</span>'}<td class="r">${at?peso(lineAmt(left,at)):'—'}`:''))}));
  OLD_LENDS.slice().sort(newest).forEach(s=>s.lines.forEach(l=>{const left=r3(l.qty-((s.ret||{})[l.pid]||0));if(left>0)rows.out.push(row(s,l,left,`<button onclick="retB('${s.id}','${l.pid}')">Return</button>`))}));
  const owed=owedTotal(mine),cols=SIDE==='in'?10:8;
  return `<div class="page-head"><h2>Borrow <small>open items with partner stores</small></h2><div class="detail-actions"><button class="p" onclick="openBorrow('in')">+ We borrowed</button><button class="p" onclick="openBorrow('out')">+ We lent</button></div></div>
  <div class="hist-tabs" role="group" aria-label="Direction">${['in','out'].map(d=>`<button type="button" aria-pressed="${d===SIDE}" onclick="SIDE='${d}';render()">${IN_OUT[d].title} (${rows[d].length})</button>`).join('')}</div>
  ${SIDE==='in'&&mine.length?`<p class="owed" style="margin:0 0 14px">To pay if nothing is returned: <b>${peso(owed.pay)}</b>${owed.none?` <span class="tag lo">${owed.none} without a lender's price</span>`:''}</p>`:''}
  <div class="card w"><input id="q" placeholder="Search partner store or item" aria-label="Search" oninput="filt()"><table><thead><tr><th>Date<th>Partner store<th>Item<th class="r">Qty<th class="r">Settled<th class="r">${IN_OUT[SIDE].left}${SIDE==='in'?'<th class="r">Lender\'s price<th class="r">Total':''}<th>Return by<th>Actions</tr></thead><tbody id="tb">${rows[SIDE].join('')||`<tr><td colspan="${cols}" class="empty">${SIDE==='in'?'We have nothing to return.':'Nothing is lent out.'}</td></tr>`}</tbody></table></div>`;
}
async function openBorrow(dir){
  try{PARTNERS??=(await C('customers').where('partner','==',true).get()).docs.map(d=>({id:d.id,...d.data()})).filter(c=>c.active!==false).sort((a,b)=>a.name.localeCompare(b.name))}catch(e){return uiAlert('Unable to load partner stores: '+e.message)}
  if(!PARTNERS.length){PARTNERS=null;return uiAlert('No partner stores yet. In Customers, add or edit a customer and check "Partner store".')}
  openAdd(IN_OUT[dir].title,`<label>Partner store<select id="bw_who" required><option value="">Select a store</option>${PARTNERS.map(c=>`<option value="${esc(c.id)}">${esc(c.name)}</option>`).join('')}</select></label><label>Date<input id="bw_date" type="date" value="${today()}" required></label><label>Return by (optional)<input id="bw_due" type="date"></label><label>Notes (optional)<input id="bw_notes"></label>
  <div class="wide w"><table class="mt"><thead><tr><th>Quantity<th>Item${dir==='in'?'<th>Lender\'s price each (optional)':''}<th class="r">In stock</tr></thead><tbody id="rows"></tbody></table></div><div class="wide"><button type="button" onclick="addR(1)">+ Add item</button></div>`,`()=>saveBorrow('${dir}')`,'','Save');
  K=dir;R=blank(2);drawRows();
}
async function saveBorrow(dir){
  const g=i=>$('#'+i).value.trim(),who=PARTNERS.find(c=>c.id===g('bw_who')),date=g('bw_date')||today(),due=g('bw_due');
  const lines=R.filter(r=>r.pid).map(r=>({pid:r.pid,name:P[r.pid].name,qty:qtyOf(r.qty,P[r.pid].unit),cost:P[r.pid].cost||0,...(dir==='in'?{price:toR(r.lp)}:{})}));
  if(!who)return uiAlert('Select a partner store.');
  if(R.some(r=>!r.pid&&(r.search||'').trim()))return uiAlert('Choose each item from the list that appears as you type.');
  if(!lines.length)return uiAlert('Add at least one item.');const bad=lines.find(l=>!(l.qty>0));if(bad)return uiAlert(`${bad.name}: ${badQty(P[bad.pid].unit)}`);
  if(new Set(lines.map(l=>l.pid)).size!==lines.length)return uiAlert('The same item is listed twice. Combine the quantities into one line.');
  if(dir==='in'&&R.some(r=>r.pid&&String(r.lp||'').trim()&&!(toR(r.lp)>0)))return uiAlert('Enter a lender\'s price above ₱0, or leave it blank.');
  if(due&&due<date)return uiAlert('The return date is before the borrow date.');
  const short=dir==='out'&&lines.find(l=>l.qty>stk(l.pid));if(short)return uiAlert(`Only ${stk(short.pid)} of ${short.name} in stock.`);
  const {bt,meta}=buildBorrow({dir,partner:who.name,partnerId:who.id,date,due,notes:g('bw_notes'),lines});
  if(await send(bt,'Saved. Stock updated.',meta)){SIDE=dir;closeM()}
}

/* ---------- lender's price: added or corrected after saving ---------- */
let LP=null;
function openLenderPrice(id,pid){
  const b=D.find(x=>x.id===id),l=b?.lines.find(x=>x.pid===pid);if(!l)return;LP={id,pid};const at=lentAt(b,pid);
  openAdd("Lender's price",`<p class="wide">${esc(l.name)}, ${esc(b.partner)}</p><label class="wide">Price each ₱<input id="lp_price" type="number" min="0.01" step="any" inputmode="decimal" value="${at?pr(at):''}" required></label>`,'saveLenderPrice','What we pay each if we do not return it. Our own cost does not change.','Save');
}
async function saveLenderPrice(){
  const b=D.find(x=>x.id===LP.id),l=b?.lines.find(x=>x.pid===LP.pid),price=toR($('#lp_price').value);
  if(!l||!(leftOf(b,l)>0))return uiAlert('This item is already settled.');if(!(price>0))return uiAlert('Enter a price above ₱0.');
  const {bt,meta}=buildLenderPrice({b,l,price});if(await send(bt,'Price saved.',meta))closeM();
}

/* ---------- settle: return the item or pay for it ---------- */
function openSettle(id,pid){
  const b=D.find(x=>x.id===id),l=b?.lines.find(x=>x.pid===pid);if(!l)return;const t=IN_OUT[b.dir],left=leftOf(b,l);SETTLE={id,pid,kind:'item'};
  openAdd('Settle '+esc(l.name),`<p class="wide">${esc(b.partner)}, ${t.left.toLowerCase()} ${left}</p><div class="wide hist-tabs" role="group" aria-label="How it was settled">${['item','pay'].map(k=>`<button type="button" data-kind="${k}" onclick="SETTLE.kind='${k}';drawSettle()">${t[k]}</button>`).join('')}</div>
  <label>Quantity${P[pid]?.unit?` (${esc(P[pid].unit)})`:''}<input id="st_qty" type="number" min="0" step="any" inputmode="decimal" value="${left}" required oninput="drawSettle()"></label><label>Date<input id="st_date" type="date" value="${today()}" required></label><label data-pay>Price each ₱<input id="st_price" type="number" min="0.01" step="any" inputmode="decimal" value="${pr(b.dir==='in'?lentAt(b,pid)||basePrice(P[pid]):P[pid]?.price||0)}" oninput="drawSettle()"></label><label data-pay>Paid by<select id="st_mode"><option>Cash</option><option>Check</option></select></label><p class="wide" id="st_info" role="status"></p>`,'saveSettle','','Save');
  drawSettle();$('#st_qty').focus();
}
// D stays live while the form is open, so this also catches a settlement made on another device.
function settlePlan(){
  const {id,pid,kind}=SETTLE,b=D.find(x=>x.id===id),l=b?.lines.find(x=>x.pid===pid),left=l?leftOf(b,l):0,q=qtyOf($('#st_qty').value,P[pid]?.unit),price=kind==='pay'?toR($('#st_price').value):0;
  const error=!(left>0)?'This item is already settled.':!(q>0)||q>left?(decOk(P[pid]?.unit)?`Enter a quantity up to ${left}.`:`Enter a quantity from 1 to ${left}.`):kind==='pay'&&!(price>0)?'Enter a price above ₱0.':kind==='item'&&b.dir==='in'&&q>stk(pid)?`Only ${Math.max(0,stk(pid))} in stock, so that is the most you can return now.`:'';
  return {b,l,pid,kind,left,q,price,error};
}
function drawSettle(){
  const s=settlePlan(),pay=s.kind==='pay',total=peso(lineAmt(s.q||0,s.price));
  document.querySelectorAll('.add-form [data-kind]').forEach(x=>x.setAttribute('aria-pressed',x.dataset.kind===s.kind));
  document.querySelectorAll('.add-form [data-pay]').forEach(x=>{x.hidden=!pay;x.querySelector('input,select').disabled=!pay});
  $('#st_info').textContent=s.error||(pay?(s.b.dir==='in'?`We pay ${total}. Stock stays the same.${lentAt(s.b,s.pid)?'':' No lender\'s price yet, so check the price each.'}`:`Recorded as a sale of ${total}. Stock stays the same.`):`Stock ${s.b.dir==='in'?'−':'+'}${s.q}.`)+(s.left>s.q?` ${r3(s.left-s.q)} still open.`:' Fully settled.');
}
async function saveSettle(){
  const {b,l,pid,kind,q,price,error}=settlePlan();if(error)return uiAlert(error);
  const {bt}=buildSettle({b,l,kind,q,price,date:$('#st_date').value||today(),mode:$('#st_mode').value,list:D});
  if(await send(bt,'Settled.'))closeM();
}
// Reversing the sale of a lent item: they owe the item again, and stock does not move.
function reopenLent(bt,s){const l=s.lines[0];bt.update(fs.doc('borrows/'+s.borrow),{['paid.'+l.pid]:inc(-l.qty),open:true});bt.update(fs.doc('products/'+l.pid),{upAt:TS,lent:inc(l.qty)})}
async function retB(sid,pid){
  const s=OLD_LENDS.find(x=>x.id===sid),l=s.lines.find(x=>x.pid===pid),out=r3(l.qty-((s.ret||{})[pid]||0)),t=await uiPrompt(`How many were returned? (outstanding ${out})`),v=qtyOf(t,P[pid]?.unit);
  if(!t)return;if(!(v>0)||v>out)return uiAlert(`Enter a quantity up to ${out}. ${badQty(P[pid]?.unit)}`);
  const date=today(),left=r3(s.lines.reduce((a,x)=>a+x.qty-((s.ret||{})[x.pid]||0),0)-v),bt=fs.batch();
  bt.set(nid('borrowReturns'),{sale:sid,pid,qty:v,date,by:me.uid,byName:me.name,at:TS});
  bt.set(nid('movements'),{pid,qty:v,type:'BORROW_RETURN',ref:sid,date,by:me.uid,byName:me.name,cost:l.cost,at:TS});
  bt.update(fs.doc('products/'+pid),{upAt:TS,stock:inc(v)});bt.update(fs.doc('sales/'+sid),{['ret.'+pid]:inc(v),borrowOpen:left>0});
  if(await send(bt,'Return recorded.')){s.ret={...s.ret,[pid]:((s.ret||{})[pid]||0)+v};soft()}
}
