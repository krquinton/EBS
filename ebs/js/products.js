/* ---------- products ---------- */
const categories=()=>[...new Set(ids().filter(i=>P[i].active!==false).map(i=>P[i].category).filter(Boolean))].sort((a,b)=>a.localeCompare(b)); // from the loaded products, no extra reads
const unitFields=(p={},id='p')=>`<label>Category<input id="${id}g" list="cats" value="${esc(p.category||'')}" autocomplete="off"><datalist id="cats">${categories().map(c=>`<option value="${esc(c)}">`).join('')}</datalist></label><label>Unit (how it is counted and sold)<input id="${id}u" value="${esc(p.unit||'pc')}" required></label>
  <label>Buy unit, if different (box, roll)<input id="${id}k" value="${esc(p.pack||'')}"></label><label>Units in one buy unit<input id="${id}z" type="number" min="0" step="any" value="${p.size||''}" placeholder="Example: 25"></label>`;
function prod(){
  return `<div class="page-head"><h2>Products</h2>${can('products')?`<button class="p" onclick="openAddProduct()">+ Add product</button>`:''}</div>
  <div class="card w"><div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap;margin-bottom:10px"><input id="q" placeholder="Search name, SKU, unit, or category…" oninput="filt()" style="flex:1;min-width:180px"> <select id="pf" aria-label="Show" onchange="filt()"><option value="">All products</option><option value="special">Special orders</option></select> <select id="pcat" aria-label="Category" onchange="filt()"><option value="">All categories</option>${categories().map(c=>`<option>${esc(c)}</option>`).join('')}<option value="-">No category</option></select> <button onclick="expStock()">Export CSV</button> ${can('products')?`<button onclick="expTpl()">Download CSV template</button> <button onclick="$('#imp').click()">Import CSV</button><input type="file" id="imp" accept=".csv,text/csv" hidden onchange="impFile(this)">`:''}${can('count')?' <button onclick="reconcile()">Reconcile stock</button>':''}</div><table><thead><tr><th>Item<th>Category<th>SKU<th>Unit<th class="r">Stock<th class="r">Level<th class="r">Base price<th class="r">Price<th>Status<th>Actions</tr></thead><tbody id="tb"></tbody></table><div style="display:flex;gap:10px;align-items:center;justify-content:space-between;flex-wrap:wrap;padding-top:12px"><small id="productPageInfo" aria-live="polite"></small><div><button id="productPrev" onclick="changeProductPage(-1)">Previous</button> <button id="productNext" onclick="changeProductPage(1)">Next</button></div></div></div>`;
}
const openAddProduct=()=>openAdd('Add product',`<label>Name<input id="pn" required></label><label>SKU<input id="ps"></label>${unitFields()}
  <label>Opening stock (per unit)<input id="po" type="number" min="0" step="any" value="0"></label><label>Base price ₱ (per unit)<input id="pc" type="number" min="0" step="any" value="0"></label>
  <label>Selling price ₱ (per unit)<input id="pp" type="number" min="0" step="0.01" value="0"></label><label>Restock level (0 = no reminder)<input id="pr" type="number" min="0" step="any" value="0"></label><label class="check"><input id="px" type="checkbox">Special order (one time only, no restock reminder)</label>`,'addProd');
async function addProd(){
  const g=i=>$('#'+i).value.trim(),name=g('pn'),sku=g('ps'),all=Object.values(P);if(!name)return uiAlert('Item name is required.');
  if(sku&&all.some(p=>(p.sku||'').toLowerCase()===sku.toLowerCase()))return uiAlert('Another product already uses this SKU.');
  const d=all.find(p=>p.name.toLowerCase()===name.toLowerCase());
  if(d&&!await uiConfirm('A product with this name already exists: '+d.name+'. Add anyway?'))return;
  const unit=g('pu'),pack=g('pk'),category=g('pg'),bad=packErr(unit,pack,g('pz')),open=qtyOf(g('po')||0,unit),level=qtyOf(g('pr')||0,unit);if(bad)return uiAlert(bad);
  if(isNaN(open)||isNaN(level))return uiAlert(badQty(unit));
  const r=nid('products'),cost=toR(g('pc')),special=$('#px').checked,bt=fs.batch();
  bt.set(r,{name,sku,unit,...(category?{category}:{}),...(pack?{pack,size:Number(g('pz'))}:{}),restock:level,price:toC(g('pp')),cost,stock:open,active:true,...(special?{special,...(open>0?{base:cost}:{})}:{}),by:me.uid,at:TS,upAt:TS});
  const ph=(t,v)=>v>0&&bt.set(nid('priceHistory'),{pid:r.id,type:t,old:0,new:v,src:'Opening',by:me.uid,byName:me.name,at:TS});ph('COST',cost);ph('SELLING',toC(g('pp')));
  if(open>0)bt.set(nid('movements'),{pid:r.id,qty:open,type:'OPENING',ref:r.id,date:today(),by:me.uid,byName:me.name,cost,at:TS});
  if(await send(bt,'Product added.'))closeM();
}
// Each group of fields shows only to people who may change it, same as firestore.rules.
function editProduct(id){
  const p=P[id];if(!p)return;
  openAdd('Edit '+esc(p.name),`${can('products')?`<label>Name<input id="en" value="${esc(p.name)}" required></label><label>SKU<input id="es" value="${esc(p.sku)}"></label>${unitFields(p,'e')}<label>Restock level (0 = no reminder)<input id="er" type="number" min="0" step="any" value="${p.restock||0}"></label>`:''}
  ${can('price')?`<label>Selling price ₱<input id="ep" type="number" min="0" step="0.01" value="${pe(p.price||0)}" required></label>`:''}${can('cost')?`<label>Average cost ₱<input id="ec" type="number" min="0" step="any" value="${pr(p.cost||0)}" required></label>`:''}
  ${can('products')?`<label class="check"><input id="ex" type="checkbox"${p.special?' checked':''}>Special order (one time only, no restock reminder)</label>`:''}<label>Reason for the change<input id="ew" required></label>`,`()=>saveProduct('${id}')`,'','Save changes');
}
async function saveProduct(id){
  // Only fields the user changed are saved, so a restock posted while the form is open keeps its new cost.
  const p=P[id],val=i=>$('#'+i).value.trim(),edited=i=>$('#'+i)&&val(i)!==$('#'+i).defaultValue.trim(),why=val('ew'),before={},after={},up={},bt=fs.batch();
  const put=(k,old,v)=>{if(v!==old){before[k]=old;after[k]=v}};
  if(edited('en')){if(!val('en'))return uiAlert('Item name is required.');put('name',p.name,val('en'))}
  if(edited('es')){const sku=val('es');if(sku&&ids().some(x=>x!==id&&(P[x].sku||'').toLowerCase()===sku.toLowerCase()))return uiAlert('Another item already uses this SKU.');put('sku',p.sku||'',sku)}
  const unit=edited('eu')?val('eu'):p.unit||'pc';
  if(edited('eu')){ // stock and cost are per unit, so a new unit would turn 75 kg into 75 pc
    if(stk(id)||r3(p.owe)||r3(p.lent))return uiAlert(`The unit cannot be changed while there is stock, or something borrowed or lent. Bring them to 0 first.`);
    if(!unit)return uiAlert('Unit is required.');put('unit',p.unit||'pc',unit)}
  if(edited('eg'))put('category',p.category||'',val('eg'));
  if(edited('ek')||edited('ez')||edited('eu')&&p.pack){const bad=packErr(unit,val('ek'),val('ez'));if(bad)return uiAlert(bad);put('pack',p.pack||'',val('ek'));put('size',p.size||0,Number(val('ez'))||0)}
  if(edited('er')||edited('eu')&&p.restock){const n=qtyOf(val('er')||0,unit);if(isNaN(n))return uiAlert(badQty(unit));put('restock',p.restock||0,n)}
  if($('#ex')&&$('#ex').checked!==$('#ex').defaultChecked)put('special',!!p.special,$('#ex').checked);
  const price=edited('ep')?toC(val('ep')):p.price||0,cost=edited('ec')?toR(val('ec')):p.cost||0;
  if(!(price>=0))return uiAlert('Invalid price');if(!(cost>=0))return uiAlert('Invalid cost');
  if(!why)return uiAlert('Reason is required.');
  const hist=(type,old,n)=>bt.set(nid('priceHistory'),{pid:id,type,old,new:n,src:'Manual',reason:why,by:me.uid,byName:me.name,at:TS});
  if(Object.keys(after).length){Object.assign(up,after);if(up.pack==='')up.pack=up.size=firebase.firestore.FieldValue.delete();aud(bt,'PRODUCT_EDIT','products',id,before,after,why)}
  if(price!==(p.price||0)){Object.assign(up,{price,priceWas:p.price||0,priceAt:today()});hist('SELLING',p.price||0,price);aud(bt,'PRICE_CHANGE','products',id,{price:p.price||0},{price},why)}
  if(cost!==(p.cost||0)){up.cost=cost;hist('COST',p.cost||0,cost);aud(bt,'COST_ADJUST','products',id,{cost:p.cost||0},{cost},why)}
  if(!Object.keys(up).length)return uiAlert('Nothing was changed.');
  bt.update(fs.doc('products/'+id),{...up,upAt:TS});
  if(await send(bt,'Item updated.'))closeM();
}
async function deleteProduct(id){
  const p=P[id];if(!p)return;
  if(!await uiConfirm(`Delete “${p.name}”? It leaves the active list, but its stock history is kept.`))return;
  const why=await uiPrompt('Reason for deletion (required)');if(!why)return;
  const bt=fs.batch();bt.update(fs.doc('products/'+id),{upAt:TS,active:false,deletedAt:TS,deletedBy:me.uid,deleteReason:why});aud(bt,'PRODUCT_DELETE','products',id,{active:true},{active:false},why);send(bt,'Item deleted. Its history is kept.');
}
// Movement type -> label, filter group, collection its ref points to
const MOVES={SALE:['Sale','Sales','sales'],REVERSAL:['Sale reversed','Sales','sales'],SALE_EDIT_ADJUSTMENT:['Sale edited','Sales','sales'],SALE_DELETE_ADJUSTMENT:['Sale deleted','Sales','sales'],SALE_RETURN:['Returned','Returns','returns'],
  BORROW_OUT:['Borrowed','Borrowed','sales'],BORROW_RETURN:['Borrow returned','Borrowed','sales'],BORROW_IN:['We borrowed','Borrowed','borrows'],BORROW_IN_RETURN:['We returned','Borrowed','borrows'],LEND_OUT:['We lent','Borrowed','borrows'],LEND_RETURN:['They returned','Borrowed','borrows'],LOSS:['Lost','Lost','sales'],RESTOCK:['Restock','Restock','restocks'],RESTOCK_REVERSAL:['Restock reversed','Restock','restocks'],ADJUSTMENT:['Count','Counts'],OPENING:['Opening','']};
const moveOf=m=>MOVES[m.type]||[m.type,''];
const canReadRef=c=>c==='restocks'?can('restock','reverse'):can('sales','saleAdmin','reports','customers','archive'); // same as firestore.rules
const HIST_STEP=50,refDocs={};let HIST=null;
// Names come from memory, then the offline cache (free), then one query per 30 missing documents.
async function loadRefs(rows){
  const want={};rows.forEach(m=>{const c=moveOf(m)[2];if(c&&m.ref&&canReadRef(c)&&!refDocs[c+'/'+m.ref])(want[c]??=new Set).add(m.ref)});
  await Promise.all(Object.entries(want).map(async([c,set])=>{
    const keep=d=>{if(d.exists)refDocs[c+'/'+d.id]=d.data();return d.exists};
    const hit=await Promise.all([...set].map(async x=>{try{return keep(await fs.doc(c+'/'+x).get({source:'cache'}))}catch(_){return false}}));
    const miss=[...set].filter((_,i)=>!hit[i]);
    for(let i=0;i<miss.length;i+=30)try{(await C(c).where(firebase.firestore.FieldPath.documentId(),'in',miss.slice(i,i+30)).get()).forEach(keep)}catch(_){} // offline: the generic label shows instead
  }));
}
function moveInfo(m){
  const c=moveOf(m)[2],d=refDocs[c+'/'+m.ref],join=(...x)=>[moveOf(m)[0],...x].filter(Boolean).join(', ');
  if(m.type==='ADJUSTMENT'){const n=m.counted??m.bal;return[`Counted ${n}, ${m.qty?'system had '+r3(n-m.qty):'no difference'}`,m.reason||'']}
  if(m.type==='OPENING')return['Opening stock',''];
  if(!c)return[m.type,m.reason||''];
  if(!d||!canReadRef(c))return[{restocks:'Supplier restock',borrows:'Partner store'}[c]||'Customer sale',join(m.reason)];
  return c==='restocks'?[d.supplier||'No supplier',join(d.ref&&'Invoice '+d.ref,m.reason)]:[d.partner||d.customer||'No customer',join(d.dr&&'DR '+d.dr,m.reason)];
}
// rows are newest first; the balance counts back from the current stock, so older movements need not be read
function withBalance(rows,now){for(const m of rows){m.bal=now;now=r3(now-(m.qty||0))}return rows}
const dayLabel=(d,o)=>new Date(d+'T00:00:00').toLocaleDateString('en-US',o);
const canAdjust=()=>['admin','superadmin'].includes(me.role)&&can('count'); // the count permission itself is enforced by firestore.rules
const ADJ_REASONS=['Recount','Damaged','Missing','Encoding error','Found extra'];
async function loadMoves(h){
  let q=C('movements').where('pid','==',h.id).orderBy('at','desc').limit(HIST_STEP);if(h.last)q=q.startAfter(h.last);
  const docs=(await q.get()).docs,rows=docs.map(d=>d.data()),end=h.rows.at(-1);await loadRefs(rows);
  h.rows.push(...withBalance(rows,end?r3(end.bal-(end.qty||0)):stk(h.id)));h.last=docs.at(-1)||h.last;h.more=docs.length===HIST_STEP;
}
async function stockHist(id){
  const h=HIST={id,rows:[],last:null,more:false,group:'',seen:stk(id)};
  $('#md').innerHTML=`<div class="mbox"><div class="detail-head hist-head"><div><h2>${esc(P[id]?.name||'Item')}</h2><p id="sh_sum">Loading…</p></div><div class="detail-actions"><button type="button" class="p" id="sh_adj" aria-expanded="false" aria-controls="sh_form" onclick="toggleAdjust()" hidden>Adjust stock</button><button type="button" onclick="closeM()">Close</button></div></div><div id="shb"></div></div>`;$('#md').classList.add('on');
  try{
    await loadMoves(h);if(h!==HIST||!$('#shb'))return;
    $('#shb').innerHTML=`<form id="sh_form" class="adjust" onsubmit="saveAdjust(event)" hidden>
      <div class="adjust-nums"><div>In the system<output id="adj_sys"></output></div><label>Actual count<input id="adj_n" type="number" min="0" step="any" inputmode="decimal" required oninput="drawAdjust()"></label><div>Difference<output id="adj_diff"></output></div></div>
      <fieldset><legend>Reason</legend>${ADJ_REASONS.map(r=>`<label><input type="radio" name="adj_why" value="${r}" required>${r}</label>`).join('')}</fieldset>
      <label class="adjust-note">Note (optional)<input id="adj_note"></label>
      <div class="detail-actions"><button type="button" onclick="toggleAdjust()">Cancel</button><button class="p" id="adj_save">Save count</button></div></form>
    <div class="hist-tabs" role="group" aria-label="Movement type"></div>
    <div class="f"><label>Search<input id="sh_q" placeholder="Customer, supplier, DR or invoice" oninput="drawHist()"></label><label>From<input id="sh_from" type="date" onchange="drawHist()"></label><label>To<input id="sh_to" type="date" onchange="drawHist()"></label></div>
    <div class="w"><table class="stock-card"><thead><tr><th>Customer / supplier<th class="r">In<th class="r">Out<th class="r">Balance<th>By</tr></thead><tbody id="sh_rows"></tbody></table></div><div class="hist-foot"><small id="sh_info" role="status"></small><button type="button" id="sh_more" onclick="moreHist()">Show older</button></div>`;
    $('#sh_adj').hidden=!canAdjust();drawHist();
  }catch(e){if(h===HIST&&$('#shb')){$('#sh_sum').textContent='';$('#shb').textContent='Error: '+e.message}}
}
function drawHist(){
  const h=HIST,q=$('#sh_q').value.trim().toLowerCase(),from=$('#sh_from').value,to=$('#sh_to').value,last=h.rows.find(m=>m.type==='ADJUSTMENT');
  const list=h.rows.filter(m=>(!h.group||moveOf(m)[1]===h.group)&&(!from||m.date>=from)&&(!to||m.date<=to)&&(!q||moveInfo(m).join(' ').toLowerCase().includes(q)));
  $('#sh_sum').textContent=`${stk(h.id)} ${P[h.id]?.unit||'pc'}${packText(P[h.id],stk(h.id))?` (${packText(P[h.id],stk(h.id))})`:''} on hand. ${last?'Last counted '+dayLabel(last.date,{dateStyle:'medium'}):h.more?`No count in the latest ${h.rows.length} movements`:'Not counted yet'}.`;
  const groups=[...new Set(Object.values(MOVES).map(m=>m[1]))].filter(g=>g&&h.rows.some(m=>moveOf(m)[1]===g));
  const tabs=$('.hist-tabs'),want=['',...groups];
  if(tabs.children.length!==want.length)tabs.innerHTML=want.map(g=>`<button type="button" data-g="${g}" onclick="HIST.group=this.dataset.g;drawHist()">${g||'All'}</button>`).join('');
  tabs.querySelectorAll('button').forEach(b=>b.setAttribute('aria-pressed',b.dataset.g===h.group));
  let day='';
  $('#sh_rows').innerHTML=list.map(m=>{
    const[name,sub]=moveInfo(m),n=m.qty||0,head=m.date!==day?`<tr class="day"><th colspan="5" scope="colgroup">${esc(m.date?dayLabel(m.date,{weekday:'long',month:'long',day:'numeric',year:'numeric'}):'No date')}</th></tr>`:'';day=m.date;
    return head+`<tr${m.type==='ADJUSTMENT'?' class="adj"':''}><td>${esc(name)}${sub?`<small class="sub">${esc(sub)}</small>`:''}<td class="r">${n>0?n:''}<td class="r">${n<0?-n:''}<td class="r bal${m.bal<0?' neg':''}">${m.bal}<td>${esc(m.byName||'')}</tr>`}).join('')||`<tr><td colspan="5">${h.rows.length?'No movements match these filters.':'No stock history yet.'}</td></tr>`;
  $('#sh_info').textContent=`Showing ${list.length} of ${h.more?'the latest ':''}${h.rows.length} movements${h.more?'. Filters cover only these.':''}`;
  $('#sh_more').hidden=!h.more;
}
async function moreHist(){const h=HIST,b=$('#sh_more');b.disabled=true;try{await loadMoves(h)}catch(e){toast('Unable to load older movements: '+e.message,6000)}if(h===HIST&&$('#sh_rows')){b.disabled=false;drawHist()}}

/* ---------- adjust stock: one item, from an actual count ---------- */
function toggleAdjust(){
  const f=$('#sh_form'),open=f.hidden;f.hidden=!open;f.reset();$('#sh_adj').setAttribute('aria-expanded',open);
  HIST.seen=stk(HIST.id);drawAdjust();(open?$('#adj_n'):$('#sh_adj')).focus();
}
function drawAdjust(){const v=$('#adj_n').value,d=v===''?null:r3(Number(v)-HIST.seen);$('#adj_sys').textContent=HIST.seen;$('#adj_diff').textContent=d===null?'—':d>0?'+'+d:d}
// Someone sold or restocked during the count: show the new figure and stop, so the user can count again.
function stockMoved(h){const now=stk(h.id);if(now===h.seen)return false;uiAlert(`Stock changed from ${h.seen} to ${now} while you were counting. Count again, then save.`);h.seen=now;drawAdjust();return true}
async function saveAdjust(e){
  e.preventDefault();const h=HIST,counted=qtyOf($('#adj_n').value,P[h.id].unit),note=$('#adj_note').value.trim(),reason=$('input[name=adj_why]:checked').value+(note?': '+note:'');
  if(!canAdjust())return;if(isNaN(counted))return uiAlert(badQty(P[h.id].unit));if(stockMoved(h))return;
  const sys=h.seen,v=r3(counted-sys),name=P[h.id].name;
  if(!await uiConfirm(v?`Change ${name} from ${sys} to ${counted}? Difference: ${v>0?'+':''}${v}.`:`${name} matches the system at ${counted}. Save this count?`)||h!==HIST||!$('#sh_form')||stockMoved(h))return;
  const bt=fs.batch(),date=today(),r=nid('stockCounts'),mv={pid:h.id,qty:v,counted,type:'ADJUSTMENT',ref:r.id,date,by:me.uid,byName:me.name,cost:P[h.id].cost||0,reason,at:TS};
  bt.set(r,{date,reason,lines:[{pid:h.id,name,sys,counted,v}],by:me.uid,byName:me.name,at:TS});bt.set(nid('movements'),mv);
  if(v)bt.update(fs.doc('products/'+h.id),{upAt:TS,stock:inc(v)});
  aud(bt,'STOCK_COUNT','products',h.id,{stock:sys},{stock:counted},reason);
  $('#adj_save').disabled=true;const ok=await send(bt,'Count saved.',{col:'stockCounts',id:r.id,label:`Stock count · ${name} · ${counted}`});
  if(h!==HIST||!$('#sh_form'))return;$('#adj_save').disabled=false;
  if(ok){h.rows=withBalance([mv,...h.rows],counted);toggleAdjust();drawHist()} // added locally, so the history is not read again
}
const phHead=nm=>`<thead><tr><th>Date${nm?'<th>Item':''}<th>Type<th class="r">Old<th class="r">New<th class="r">Change<th>Source<th>By</tr></thead>`;
const phRow=(h,nm)=>`<tr><td>${fmt(h.at)}${nm?`<td>${esc(P[h.pid]?.name)}`:''}<td>${{COST:'Avg cost',BASE:'Base price'}[h.type]||'Selling'}<td class="r">${rate(h.old||0)}<td class="r">${rate(h.new)}<td class="r">${h.old?((h.new-h.old)/h.old*100).toFixed(1)+'%':'—'}<td>${h.src||(h.ref?'Restock':'Manual')}${h.reason?' · '+esc(h.reason):''}<td>${esc(h.byName)}</tr>`;
async function phist(id){
  K='h';$('#md').innerHTML=`<div class="mbox">${mh('Price history')}<h3>${esc(P[id].name)}</h3><div class="w" id="phb">Loading…</div></div>`;$('#md').classList.add('on');
  try{const s=await C('priceHistory').where('pid','==',id).get(),l=s.docs.map(d=>d.data()).sort((a,b)=>(b.at?.seconds??9e9)-(a.at?.seconds??9e9));
    $('#phb').innerHTML=`<table>${phHead(0)}<tbody>${l.map(h=>phRow(h,0)).join('')||'<tr><td colspan=7>No history available.'}</tbody></table>`}catch(e){$('#phb').textContent=e.message}
}
function prices(){return `<h2>Price History <small>${latest()}, cost and selling</small></h2><div class="card w"><input id="q" placeholder="Search item…" oninput="filt()" style="margin-bottom:8px"><table>${phHead(1)}<tbody id="tb">${D.map(h=>phRow(h,1)).join('')}</tbody></table>${olderBtn()}</div>`; }

