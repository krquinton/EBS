/* ---------- sales returns ---------- */
function openRet(id){
  const s=D.find(x=>x.id===id);K='t';
  $('#md').innerHTML=`<div class="mbox">${mh('Sales return')}<p>DR ${esc(s.dr)} · ${esc(s.customer)}</p><div class="w"><table class="mt s"><thead><tr><th>Item<th>Sold<th>Already returned<th>Return qty<th>Resalable</tr></thead><tbody>${s.lines.map((l,i)=>`<tr><td style="padding:6px">${esc(l.name)}<td class="r">${l.qty} ${esc(P[l.pid]?.unit||'')}${l.pk?`<small class="sub">${l.pk.q} ${esc(l.pk.u)}</small>`:''}<td class="r">${r3((s.rtn||{})[l.pid])}<td><input type="number" min="0" step="any" value="0" id="rq${i}" aria-label="Return quantity of ${esc(l.name)}"><td style="text-align:center"><input type="checkbox" id="rz${i}" checked style="width:auto"></tr>`).join('')}</tbody></table></div>
  <input id="rt_reason" placeholder="Reason (required)" style="width:100%;margin:10px 0"><p style="color:var(--m);font-size:12px">Items that are not resalable will not be added back to stock.</p><button class="p" onclick="postRet('${id}')">Record return</button></div>`;
  $('#md').classList.add('on');
}
async function postRet(id){
  const s=D.find(x=>x.id===id),reason=$('#rt_reason').value.trim();
  const ls=s.lines.map((l,i)=>({...l,q:qtyOf($('#rq'+i).value||0,P[l.pid]?.unit),was:r3((s.rtn||{})[l.pid]),res:$('#rz'+i).checked})).filter(l=>l.q!==0);
  const bad=ls.find(l=>isNaN(l.q));if(bad)return uiAlert(`${bad.name}: ${badQty(P[bad.pid]?.unit)}`);
  if(!ls.length)return uiAlert('Enter a return quantity.');if(!reason)return uiAlert('A reason is required.');
  if(ls.some(l=>l.q>r3(l.qty-l.was)))return uiAlert('The quantity is more than can be returned.');
  const amt=ls.reduce((a,l)=>a+backAmt(l.price,l.was,l.q),0),cg=ls.filter(l=>l.res).reduce((a,l)=>a+backAmt(l.cost,l.was,l.q),0),bt=fs.batch(),date=today(),r=nid('returns');
  bt.set(r,{sale:id,mode:s.mode,dr:s.dr,customer:s.customer,date,lines:ls.map(l=>({pid:l.pid,name:l.name,qty:l.q,price:l.price,cost:l.cost,resalable:l.res})),amount:amt,cogs:cg,reason,by:me.uid,byName:me.name,at:TS});
  const up={adj:inc(amt)};ls.forEach(l=>up['rtn.'+l.pid]=inc(l.q));
  if(s.mode==='Charge')up.open=(s.total-s.paid-(s.adj||0)-amt)>0;
  bt.update(fs.doc('sales/'+id),up);
  ls.filter(l=>l.res).forEach(l=>{bt.set(nid('movements'),{pid:l.pid,qty:l.q,type:'SALE_RETURN',ref:r.id,date,by:me.uid,byName:me.name,cost:l.cost,at:TS});bt.update(fs.doc('products/'+l.pid),{upAt:TS,stock:inc(l.q)})});
  if(await send(bt,'Return recorded.',{col:'returns',id:r.id,label:`Return DR ${s.dr} · ${peso(amt)}`}))closeM();
}

/* ---------- physical count (hidden for now: Adjust stock replaces it; to restore, add its link back to the nav in index.html) ---------- */
function count(){
  return `<h2>Physical Count</h2><div class="card w"><p style="color:var(--m);margin-top:0">Enter the actual count. Differences from system stock (when this page was opened) will be posted as ledger adjustments. Leave uncounted items blank.</p><table><thead><tr><th>Item<th class="r">System stock<th>Counted<th class="r">Variance<th class="r">Cost impact</tr></thead><tbody>${ids().map(i=>`<tr><td>${esc(P[i].name)}<td class="r">${stk(i)}<td><input type="number" min="0" step="any" id="c_${i}" data-s="${stk(i)}" oninput="cv('${i}')" style="width:100px"><td class="r" id="v_${i}"><td class="r" id="x_${i}"></tr>`).join('')}</tbody></table><p><input id="c_reason" placeholder="Reason / count notes" style="width:60%"> <button class="p" onclick="postCount()">Post adjustments</button></p></div>`;
}
function cv(i){const e=$('#c_'+i),v=e.value===''?null:r3(qtyOf(e.value,P[i].unit)-Number(e.dataset.s));$('#v_'+i).textContent=v===null||isNaN(v)?'':v;$('#x_'+i).textContent=v?peso(lineAmt(v,P[i].cost||0)):''}
async function postCount(){
  const reason=$('#c_reason').value.trim(),ls=ids().map(i=>{const e=$('#c_'+i);return e.value===''?null:{pid:i,name:P[i].name,sys:Number(e.dataset.s),counted:qtyOf(e.value,P[i].unit)}}).filter(Boolean);
  if(!ls.length)return uiAlert('No counts entered.');if(ls.some(l=>!(l.counted>=0)))return uiAlert('Invalid count.');
  ls.forEach(l=>l.v=r3(l.counted-l.sys));const df=ls.filter(l=>l.v);
  if(!df.length)return uiAlert('No variances found.');if(!reason)return uiAlert('A reason is required.');
  if(!await uiConfirm(`Post ${df.length} adjustment(s)?`))return;
  const bt=fs.batch(),date=today(),r=nid('stockCounts');
  bt.set(r,{date,reason,lines:ls,by:me.uid,byName:me.name,at:TS});
  df.forEach(l=>{bt.set(nid('movements'),{pid:l.pid,qty:l.v,type:'ADJUSTMENT',ref:r.id,date,by:me.uid,byName:me.name,cost:P[l.pid].cost||0,reason,at:TS});bt.update(fs.doc('products/'+l.pid),{upAt:TS,stock:inc(l.v)})});
  aud(bt,'STOCK_COUNT','stockCounts',r.id,null,{adjusted:df.length},reason);
  if(await send(bt,'Adjustments posted.',{col:'stockCounts',id:r.id,label:`Physical count · ${df.length} adjustments`}))go('prod');
}

/* ---------- reports + ledger ---------- */
function reports(){
  const t=today();
  return `<h2>Reports</h2><div class="card"><div class="f"><label>From<input id="g_from" type="date" value="${t.slice(0,8)}01"></label><label>To<input id="g_to" type="date" value="${t}"></label><label>&nbsp;<button class="p" onclick="runRep()">Run</button></label></div><div id="rep" class="w"></div></div>
  <div class="card"><b>Inventory valuation (average cost; borrowed items excluded, lent items included):</b> ${peso(ids().reduce((a,i)=>a+Math.max(0,owned(i))*(P[i].cost||0),0))}</div>`;
}
async function runRep(){
  const f=$('#g_from').value,t=$('#g_to').value,q=n=>C(n).where('date','>=',f).where('date','<=',t).get();
  $('#rep').textContent='Loading…';
  try{
    const [s,r,x]=await Promise.all([q('sales'),q('returns'),q('expenses')]),spent=total(x.docs,d=>d.data().amount);let rev=0,cogs=0,lost=0,bor=0;const col={Cash:0,Check:0,Charge:0};
    s.forEach(d=>{const x=d.data();if(x.rev||x.deleted)return;const c=x.lines.reduce((a,l)=>a+lineAmt(l.qty,l.cost),0);if(x.mode==='Lost')lost+=c;else if(x.mode==='Borrow')bor++;else{rev+=x.total;cogs+=c;col[x.mode]+=x.total}});
    let rr=0,rc=0;r.forEach(d=>{if(d.data().cancelled)return;rr+=d.data().amount;rc+=d.data().cogs});
    const gp=rev-rr-(cogs-rc),row=(a,b,bold)=>`<tr><td>${bold?'<b>'+a+'</b>':a}<td class="r">${bold?'<b>'+b+'</b>':b}</tr>`;
    $('#rep').innerHTML=`<table>${row('Cash',peso(col.Cash))}${row('Check',peso(col.Check))}${row('Charge',peso(col.Charge))}${row('Gross sales',peso(rev))}${row('Less: returns',peso(rr))}${row('Net sales',peso(rev-rr))}${row('COGS (weighted avg cost snapshot, net of resalable returns)',peso(cogs-rc))}${row('Gross profit',peso(gp)+(rev-rr?' · '+(gp/(rev-rr)*100).toFixed(1)+'%':''),1)}${row('Less: expenses',peso(-spent))}${row('Profit after expenses',peso(gp-spent),1)}${row('Inventory losses (Lost, at cost; excluded from profit)',peso(lost))}${bor?row('Older borrow records (not sales)',bor):''}</table><small style="color:var(--m)">Operational estimate: uses the cost snapshot at the time of sale. Cost may be inaccurate if stock was negative at that time.</small>`;
  }catch(e){$('#rep').textContent='Error: '+e.message}
}
function ledger(){
  return `<h2>Stock Ledger <small>${latest()}, entries cannot be changed</small></h2><div class="card w"><input id="q" placeholder="Search…" oninput="filt()" style="margin-bottom:8px"><table><thead><tr><th>Date<th>Item<th>Type<th class="r">Qty<th class="r">Cost<th>By<th>Reason</tr></thead><tbody id="tb">${D.map(m=>`<tr><td>${esc(m.date)}<td>${esc(P[m.pid]?.name)}<td>${m.type}${m._p?' <span class="tag">pending</span>':''}<td class="r">${m.qty}<td class="r">${rate(m.cost||0)}<td>${esc(m.byName)}<td>${esc(m.reason)}</tr>`).join('')}</tbody></table>${olderBtn()}</div>`;
}

