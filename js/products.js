/* ---------- products ---------- */
function prod(){
  return `<h2>Products</h2>${can('products')?`<div class="card"><form class="f" onsubmit="addProd(event)">
  <label>Name<input id="pn" required></label><label>SKU<input id="ps"></label><label>Unit<input id="pu" value="pc"></label>
  <label>Opening stock<input id="po" type="number" min="0" step="1" value="0"></label><label>Cost ₱<input id="pc" type="number" min="0" step="0.01" value="0"></label>
  <label>Price ₱<input id="pp" type="number" min="0" step="0.01" value="0"></label><label>Restock level<input id="pr" type="number" min="0" step="1" value="0"></label>
  <label>&nbsp;<button class="p">Add product</button></label></form></div>`:''}
  <div class="card w"><div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap;margin-bottom:10px"><input id="q" placeholder="Search name, SKU, or unit…" oninput="filt()" style="flex:1;min-width:180px"> <button onclick="expStock()">Export CSV</button> ${can('products')?`<button onclick="expTpl()">Download CSV template</button> <button onclick="$('#imp').click()">Import CSV</button><input type="file" id="imp" accept=".csv,text/csv" hidden onchange="impFile(this)">`:''}${can('count')?' <button onclick="reconcile()">Reconcile stock</button>':''}</div><table><thead><tr><th>Item<th>SKU<th>Unit<th class="r">Stock<th class="r">Level<th class="r">Avg cost<th class="r">Price<th>Status<th>Actions</tr></thead><tbody id="tb"></tbody></table><div style="display:flex;gap:10px;align-items:center;justify-content:space-between;flex-wrap:wrap;padding-top:12px"><small id="productPageInfo" aria-live="polite"></small><div><button id="productPrev" onclick="changeProductPage(-1)">Previous</button> <button id="productNext" onclick="changeProductPage(1)">Next</button></div></div></div>`;
}
async function addProd(e){
  e.preventDefault();const f=e.target,g=i=>$('#'+i).value.trim(),name=g('pn'),sku=g('ps'),all=Object.values(P);
  if(sku&&all.some(p=>(p.sku||'').toLowerCase()===sku.toLowerCase()))return uiAlert('May product na gumagamit ng SKU na ito.');
  const d=all.find(p=>p.name.toLowerCase()===name.toLowerCase());
  if(d&&!await uiConfirm('A customer/item with this name already exists: '+d.name+'. Add anyway?'))return;
  const r=nid('products'),cost=toC(g('pc')),open=parseInt(g('po'))||0,bt=fs.batch();
  bt.set(r,{name,sku,unit:g('pu'),restock:parseInt(g('pr'))||0,price:toC(g('pp')),cost,stock:Math.max(0,open),active:true,by:me.uid,at:TS});
  const ph=(t,v)=>v>0&&bt.set(nid('priceHistory'),{pid:r.id,type:t,old:0,new:v,src:'Opening',by:me.uid,byName:me.name,at:TS});ph('COST',cost);ph('SELLING',toC(g('pp')));
  if(open>0)bt.set(nid('movements'),{pid:r.id,qty:open,type:'OPENING',ref:r.id,date:today(),by:me.uid,byName:me.name,cost,at:TS});
  if(await send(bt,'Na-add ang product.'))f.reset();
}
async function editProduct(id){
  const p=P[id]; if(!p)return;
  const name=await uiPrompt('Item name',p.name); if(name===null)return;
  const sku=await uiPrompt('SKU / Code',p.sku||''); if(sku===null)return;
  const unit=await uiPrompt('Unit',p.unit||'pc'); if(unit===null)return;
  const level=await uiPrompt('Restock level',p.restock||0); if(level===null)return;
  if(!name.trim())return uiAlert('Kailangan ang item name.');
  if(sku.trim()&&ids().some(x=>x!==id&&(P[x].sku||'').toLowerCase()===sku.trim().toLowerCase()))return uiAlert('May ibang item na gumagamit ng SKU na ito.');
  const why=await uiPrompt('Reason for editing (audit log)'); if(!why)return;
  const before={name:p.name,sku:p.sku||'',unit:p.unit||'pc',restock:p.restock||0},after={name:name.trim(),sku:sku.trim(),unit:unit.trim(),restock:Math.max(0,parseInt(level)||0)};
  const bt=fs.batch();bt.update(fs.doc('products/'+id),after);aud(bt,'PRODUCT_EDIT','products',id,before,after,why);send(bt,'Updated ang item.');
}
async function deleteProduct(id){
  const p=P[id];if(!p)return;
  if(!await uiConfirm(`Delete ang item na “${p.name}”? Itatago ito sa active list pero pananatilihin ang stock ledger/history.`))return;
  const why=await uiPrompt('Reason for deletion (required)');if(!why)return;
  const bt=fs.batch();bt.update(fs.doc('products/'+id),{active:false,deletedAt:TS,deletedBy:me.uid,deleteReason:why});aud(bt,'PRODUCT_DELETE','products',id,{active:true},{active:false},why);send(bt,'Na-delete (archived) ang item; nanatili ang history.');
}
async function stockHist(id){
  $('#md').innerHTML=`<div class="mbox">${mh('s','STOCK HISTORY')}<h3>${esc(P[id]?.name||'Item')}</h3><div id="shb" class="w">Loading…</div></div>`;$('#md').classList.add('on');
  try{const snap=await C('movements').where('pid','==',id).get();const rows=snap.docs.map(d=>({id:d.id,...d.data()})).sort((a,b)=>(b.at?.seconds||0)-(a.at?.seconds||0));let bal=rows.reduce((a,m)=>a+(m.qty||0),0);
    const asc=[...rows].reverse();let running=0;const balances={};asc.forEach(m=>{running+=m.qty||0;balances[m.id]=running});
    $('#shb').innerHTML=`<table><thead><tr><th>Date<th>Type<th>Reference<th class="r">Qty change<th class="r">Balance after<th>By<th>Reason</tr></thead><tbody>${rows.map(m=>`<tr><td>${esc(m.date||fmt(m.at))}<td>${esc(m.type)}<td>${esc(m.ref||'')}<td class="r">${(m.qty||0)>0?'+':''}${m.qty||0}<td class="r">${balances[m.id]??''}<td>${esc(m.byName||'')}<td>${esc(m.reason||'')}</tr>`).join('')||'<tr><td colspan="7">No stock history available.</td></tr>'}</tbody></table>`;
  }catch(e){$('#shb').textContent='Error: '+e.message}
}
async function editPrice(id){
  const v=await uiPrompt('Bagong selling price ₱',pe(P[id].price));if(v===null)return;const n=toC(v);if(!(n>=0))return uiAlert('Invalid price');if(n===P[id].price)return;
  const why=await uiPrompt('Reason (hal. supplier increase, promo)')||'',bt=fs.batch();
  bt.update(fs.doc('products/'+id),{price:n});bt.set(nid('priceHistory'),{pid:id,type:'SELLING',old:P[id].price,new:n,src:'Manual',reason:why,by:me.uid,byName:me.name,at:TS});
  aud(bt,'PRICE_CHANGE','products',id,{price:P[id].price},{price:n},why);send(bt,'Updated ang price.');
}
async function editCost(id){
  const v=await uiPrompt('New average cost ₱ (manual adjustment, e.g. additional expenses)',pe(P[id].cost||0));if(v===null)return;const n=toC(v);if(!(n>=0))return uiAlert('Invalid cost');if(n===(P[id].cost||0))return;
  const why=await uiPrompt('Reason (required)');if(!why)return;const bt=fs.batch();
  bt.update(fs.doc('products/'+id),{cost:n});bt.set(nid('priceHistory'),{pid:id,type:'COST',old:P[id].cost||0,new:n,src:'Manual',reason:why,by:me.uid,byName:me.name,at:TS});
  aud(bt,'COST_ADJUST','products',id,{cost:P[id].cost||0},{cost:n},why);send(bt,'Updated ang cost.');
}
const phHead=nm=>`<thead><tr><th>Date${nm?'<th>Item':''}<th>Type<th class="r">Old<th class="r">New<th class="r">Change<th>Source<th>By</tr></thead>`;
const phRow=(h,nm)=>`<tr><td>${fmt(h.at)}${nm?`<td>${esc(P[h.pid]?.name)}`:''}<td>${h.type==='COST'?'Cost':'Selling'}<td class="r">${peso(h.old||0)}<td class="r">${peso(h.new)}<td class="r">${h.old?((h.new-h.old)/h.old*100).toFixed(1)+'%':'—'}<td>${h.src||(h.ref?'Restock':'Manual')}${h.reason?' · '+esc(h.reason):''}<td>${esc(h.byName)}</tr>`;
async function phist(id){
  K='h';$('#md').innerHTML=`<div class="mbox">${mh('s','PRICE HISTORY')}<h3>${esc(P[id].name)}</h3><div class="w" id="phb">Loading…</div></div>`;$('#md').classList.add('on');
  try{const s=await C('priceHistory').where('pid','==',id).get(),l=s.docs.map(d=>d.data()).sort((a,b)=>(b.at?.seconds??9e9)-(a.at?.seconds??9e9));
    $('#phb').innerHTML=`<table>${phHead(0)}<tbody>${l.map(h=>phRow(h,0)).join('')||'<tr><td colspan=7>No history available.'}</tbody></table>`}catch(e){$('#phb').textContent=e.message}
}
function prices(){return `<h2>Price History <small>pinakabagong 200 · cost at selling</small></h2><div class="card w"><input id="q" placeholder="Search item…" oninput="filt()" style="margin-bottom:8px"><table>${phHead(1)}<tbody id="tb">${D.map(h=>phRow(h,1)).join('')}</tbody></table></div>`; }

