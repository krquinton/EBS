/* ---------- dashboard ---------- */
function dash(){
  const w=wk(),d=today(),sm=(dt,m)=>D.filter(s=>!s.rev&&s.date===dt&&s.mode===m).reduce((a,s)=>a+s.total,0);
  const act=ids().filter(i=>P[i].active!==false),low=act.filter(i=>ours(i)<=(P[i].restock||0)),M3=['Cash','Check','Charge'],col=['#16a34a','#6d4aff','#d97706'];
  const seeSales=canSeeSales(),c=[...(seeSales?[...M3.map(m=>[m,peso(sm(d,m))]),['Overall sales',peso(M3.reduce((a,m)=>a+sm(d,m),0))],['Lost (count)',D.filter(s=>!s.rev&&s.date===d&&s.mode==='Lost').length]]:[]),['Items to restock',low.length],['Borrowed, to return',ids().reduce((n,i)=>n+(P[i].owe||0),0)],['Lent out',ids().reduce((n,i)=>n+(P[i].lent||0),0)],['Negative stock',act.filter(i=>stk(i)<0).length]];
  const by=w.map(x=>M3.map(m=>sm(x,m))),mx=Math.max(1,...by.flat());
  return `<h2>Dashboard <small>${d} ${seeSales?'· posted sale value; Lost/Borrow excluded':''}</small></h2><div style="display:flex;gap:8px;margin-bottom:16px;flex-wrap:wrap">${can('sales')?`<button class="p" onclick="openM('s')">+ Record Sales</button>`:''}${can('restock')?`<button class="g" onclick="openM('r')">+ Record Stock</button>`:''}</div><div class="grid">${c.map(([k,v])=>`<div class="card"><span>${k}</span><b>${v}</b></div>`).join('')}</div>
  ${seeSales?`<div class="card"><h3 style="margin-top:0">This week <small style="color:var(--m);font-weight:400">${M3.map((m,k)=>`<span style="color:${col[k]}">■</span> ${m}`).join(' ')}</small></h3><div style="display:flex;gap:8px">${w.map((x,i)=>`<div style="flex:1;text-align:center"><div style="display:flex;gap:2px;align-items:flex-end;height:130px;justify-content:center">${by[i].map((v,k)=>`<div title="${M3[k]} ${peso(v)}" style="width:14px;height:${Math.round(v/mx*130)}px;background:${col[k]}"></div>`).join('')}</div><small>${x.slice(5)}</small></div>`).join('')}</div></div>`:''}
  <div class="card w"><h3 style="margin-top:0">Restock list</h3><table><tr><th>Item<th>Stock<th>Level<th>Status</tr>${low.map(i=>`<tr><td>${esc(P[i].name)}<td>${stk(i)}<td>${P[i].restock||0}<td><span class="tag ${status(i)[0]}">${status(i)[1]}</span></tr>`).join('')||'<tr><td colspan=4>No low-stock items.</tr>'}</table></div>`;
}

