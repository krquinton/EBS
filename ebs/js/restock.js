/* ---------- restock modal ---------- */
function restForm(){
  return `<div class="mbox entry">${mh('New restock')}<h3 class="sec">Received from</h3><div class="f4">
  <label>Date<input id="r_date" type="date" value="${today()}" onchange="setDue()"></label><label>Supplier<select id="r_sup" onchange="pickSupplier()"><option value="">Loading…</option></select></label><label>Supplier ref / invoice<input id="r_ref"></label><label>Notes<input id="r_notes"></label><label>Payment due (optional)<input id="r_due" type="date"></label>${can('supplierPay')?'<label class="check"><input id="r_paid" type="checkbox">Paid now (record the payment next)</label>':''}</div>
  <div class="w"><table class="mt r"><thead><tr><th>Quantity<th>Item<th class="r">Base price${can('price')?'<th class="r">New selling price':''}<th class="r">Total</tr></thead><tbody id="rows"></tbody></table></div>
  <div class="entry-foot"><button onclick="addR()">Add rows</button><label>Subtotal <b id="sub">₱0.00</b></label><label>Other charges<input id="r_other" type="number" min="0" step="0.01" value="0" oninput="tot()"></label><label>Delivery<input id="r_del" type="number" min="0" step="0.01" value="0" oninput="tot()"></label><span>Total <b id="tot">₱0.00</b></span><button onclick="clearM()">Clear</button><button class="p" id="pb" onclick="postRest()">Record restock</button></div></div>`;
}
async function postRest(){
  const g=i=>$('#'+i).value.trim(),date=g('r_date')||today();
  const pick=R.find(r=>r.pid&&packOf(r)&&!r.u);if(pick)return uiAlert(`Choose ${packOf(pick).u} or ${P[pick.pid].unit} for ${P[pick.pid].name}.`);
  const bad=rowErr();if(bad)return uiAlert(bad);
  const lines=R.filter(r=>r.pid).map(r=>{const{qty,each,pk}=rowLine(r);return{pid:r.pid,name:P[r.pid].name,qty,cost:each,...(pk?{pk}:{}),np:r.np&&toC(r.np)!==P[r.pid].price?toC(r.np):null}});
  if(!lines.length||lines.some(l=>!(l.qty>0)||!(l.cost>=0)||(l.np!==null&&!(l.np>=0))))return uiAlert('Check items, quantity, and cost.');
  if(new Set(lines.map(l=>l.pid)).size!==lines.length)return uiAlert('Duplicate item detected. Combine quantities into one line.');
  const s=supplierCache.find(x=>x.id===g('r_sup')),payNow=!!$('#r_paid')?.checked;if(!s)return uiAlert('Select a supplier.');
  const other=toC(g('r_other')),del=toC(g('r_del')),charges=other+del,sub=lines.reduce((a,l)=>a+lineAmt(l.qty,l.cost),0),odd=lines.filter(l=>costOdd(l.cost,basePrice(P[l.pid]))),total=sub+charges;
  if(!(charges>=0))return uiAlert('Invalid charges.');
  if(!await uiConfirm(`Post restock for ${peso(total)}?${odd.map(l=>`\n${l.name}: ${rate(l.cost)} per ${P[l.pid].unit||'pc'}, but the last cost was ${rate(basePrice(P[l.pid]))}.`).join('')}`))return;
  try{const d=await fs.doc('suppliers/'+s.id).get();if(d.exists)Object.assign(s,d.data())}catch(_){} // 1 read: the saved list can be a day old, and this needs the last restock date and tax settings
  const {bt,meta,rec}=buildRestock({date,supplier:s,due:g('r_due'),ref:g('r_ref'),notes:g('r_notes'),other,delivery:del,lines});
  $('#pb').disabled=true;
  if(await send(bt,'Restock posted successfully.',meta)){closeM();if(payNow&&total)openSupPay([rec],s,null)}else $('#pb').disabled=false;
}

