/* ---------- restock modal ---------- */
function restForm(){
  return `<div class="mbox entry">${mh('r','RESTOCK')}<div class="sec">RECEIVED FROM:</div><div class="f4">
  <label>Date<input id="r_date" type="date" value="${today()}" onchange="setDue()"></label><label>Supplier<select id="r_sup" onchange="pickSupplier()"><option value="">Loading…</option></select></label><label>Supplier ref / invoice<input id="r_ref"></label><label>Notes<input id="r_notes"></label><label>Payment due (optional)<input id="r_due" type="date"></label>${can('supplierPay')?'<label class="check"><input id="r_paid" type="checkbox">Paid now (record the payment next)</label>':''}</div>
  <div class="w"><table class="mt r"><thead><tr><th>Quantity<th>Description<th>Base Price${can('price')?'<th>New Selling Price':''}<th>Total Price</tr></thead><tbody id="rows"></tbody></table></div>
  <div class="entry-foot"><button onclick="addR()">+ Rows</button><label>Subtotal <b id="sub">₱0.00</b></label><label>Other charges<input id="r_other" type="number" min="0" step="0.01" value="0" oninput="tot()"></label><label>Delivery<input id="r_del" type="number" min="0" step="0.01" value="0" oninput="tot()"></label><span><b>TOTAL</b> &nbsp; <b id="tot">₱0.00</b></span><button style="background:#18855f;color:#fff" onclick="clearM()">Clear</button><button style="background:#18855f;color:#fff" id="pb" onclick="postRest()">Add Record</button></div></div>`;
}
async function postRest(){
  const g=i=>$('#'+i).value.trim(),date=g('r_date')||today();
  const lines=R.filter(r=>r.pid).map(r=>({pid:r.pid,name:P[r.pid].name,qty:parseInt(r.qty),cost:toC(r.price),np:r.np&&toC(r.np)!==P[r.pid].price?toC(r.np):null}));
  if(!lines.length||lines.some(l=>!(l.qty>0)||!(l.cost>=0)||(l.np!==null&&!(l.np>=0))))return uiAlert('Check items, quantity, and cost.');
  if(new Set(lines.map(l=>l.pid)).size!==lines.length)return uiAlert('Duplicate item detected. Combine quantities into one line.');
  const s=supplierCache.find(x=>x.id===g('r_sup')),payNow=!!$('#r_paid')?.checked;if(!s)return uiAlert('Select a supplier.');
  const other=toC(g('r_other')),del=toC(g('r_del')),charges=other+del,sub=lines.reduce((a,l)=>a+l.qty*l.cost,0),total=sub+charges;
  if(!(charges>=0))return uiAlert('Invalid charges.');
  let left=charges;lines.forEach((l,i)=>{l.alloc=i===lines.length-1?left:(sub?Math.round(charges*l.qty*l.cost/sub):0);left-=l.alloc});
  if(!await uiConfirm(`Post restock for ${peso(total)}?`))return;
  const r=transactionRef('restocks'),bt=fs.batch();
  lines.forEach(l=>{
    l.oldCost=P[l.pid].cost||0;l.oldPrice=P[l.pid].price||0;l.oldBase=basePrice(P[l.pid]);
    const landed=l.qty*l.cost+l.alloc,have=Math.max(0,stk(l.pid)),avg=Math.round((have*(P[l.pid].cost||0)+landed)/(have+l.qty));l.landedUnit=Math.round(landed/l.qty);
    bt.set(nid('movements'),{pid:l.pid,qty:l.qty,type:'RESTOCK',ref:r.id,date,by:me.uid,byName:me.name,cost:l.landedUnit,at:TS});
    const up={cost:avg,base:l.cost,stock:inc(l.qty)};if(l.np!==null)Object.assign(up,{price:l.np,priceWas:l.oldPrice,priceAt:today()});bt.update(fs.doc('products/'+l.pid),up);
    bt.set(nid('priceHistory'),{pid:l.pid,type:'COST',old:P[l.pid].cost||0,new:avg,by:me.uid,byName:me.name,src:'Restock',ref:r.id,at:TS});
    if(l.cost!==l.oldBase)bt.set(nid('priceHistory'),{pid:l.pid,type:'BASE',old:l.oldBase,new:l.cost,by:me.uid,byName:me.name,src:'Restock',ref:r.id,at:TS});
    if(l.np!==null)bt.set(nid('priceHistory'),{pid:l.pid,type:'SELLING',old:P[l.pid].price||0,new:l.np,by:me.uid,byName:me.name,src:'Restock',ref:r.id,at:TS});
  });
  const rec={date,supplier:s.name,supplierId:s.id,due:g('r_due'),paid:0,open:total>0,ref:g('r_ref'),notes:g('r_notes'),lines,subtotal:sub,other,delivery:del,total,by:me.uid,byName:me.name,at:TS};
  bt.set(r,rec);if(date>(s.lastDate||''))bt.update(fs.doc('suppliers/'+s.id),{lastDate:date});
  $('#pb').disabled=true;
  if(await send(bt,'Restock posted successfully.',{col:'restocks',id:r.id,label:`Restock ${s.name} · ${peso(total)}`})){closeM();if(payNow&&total)openSupPay([{id:r.id,...rec}],s,null)}else $('#pb').disabled=false;
}

