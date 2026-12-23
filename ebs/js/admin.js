/* ---------- void (reversal), reconcile, conflicts, audit ---------- */
async function voidSale(id){
  const s=D.find(x=>x.id===id);
  if(s.paid>0||s.adj||Object.values(s.ret||{}).some(v=>v>0))return uiAlert('A payment or return is already recorded, so this cannot be reversed. Use Delete instead: it also cancels those.');
  if(!await cashFree(saleCash(s)?[s.date]:[]))return;
  if(!await uiConfirm(`Reverse DR ${s.dr||'—'} (${peso(s.total)})? ${s.borrow?'The item goes back to They owe on the Borrow page. Stock does not change.':'This restores stock and retains the transaction in history.'}`))return;const why=await uiPrompt('Reason for voiding (required)');if(!why)return;
  const bt=fs.batch(),date=today();
  if(s.borrow)reopenLent(bt,s);else s.lines.forEach(l=>{bt.set(nid('movements'),{pid:l.pid,qty:l.qty,type:'REVERSAL',ref:id,date,by:me.uid,byName:me.name,cost:l.cost,reason:why,at:TS});bt.update(fs.doc('products/'+l.pid),{upAt:TS,stock:inc(l.qty)})});
  bt.update(fs.doc('sales/'+id),{rev:{by:me.uid,byName:me.name,reason:why,date},open:false,borrowOpen:false});
  aud(bt,'SALE_VOID','sales',id,{dr:s.dr,total:s.total},{voided:true},why);send(bt,s.borrow?'Payment reversed. The item is open again on the Borrow page.':'Sale voided. The reversal is in the stock ledger.');
}
async function reconcile(){
  if(!navigator.onLine)return uiAlert('This needs an internet connection.');
  if(!await uiConfirm('This reads the entire stock ledger and uses many Firestore reads. Continue?'))return;
  try{
    const s=await C('movements').get({source:'server'}),sum={};s.forEach(d=>{const m=d.data();sum[m.pid]=r3((sum[m.pid]||0)+m.qty)});
    const bad=ids().filter(i=>(sum[i]||0)!==stk(i));if(!bad.length)return uiAlert('All stock matches the ledger.');
    if(!await uiConfirm(bad.map(i=>`${P[i].name}: stock ${stk(i)}, ledger ${sum[i]||0}`).join('\n')+'\n\nSet stock to match the ledger?'))return;
    const bt=fs.batch();bad.forEach(i=>{bt.update(fs.doc('products/'+i),{upAt:TS,stock:sum[i]||0});aud(bt,'RECONCILE','products',i,{stock:stk(i)},{stock:sum[i]||0},'Ledger reconcile')});send(bt,'Stock reconciled.');
  }catch(e){uiAlert(e.message)}
}
function conflicts(){
  const adm=can('audit'),l=D.slice().sort((a,b)=>(b.at?.seconds??9e9)-(a.at?.seconds??9e9));
  return `<h2>Sync Conflicts</h2><div class="card w"><p style="margin-top:0;color:var(--m)">Offline transactions rejected by the server. No silent overwrites: review, re-enter correctly, and resolve.</p><table><thead><tr><th>Date<th>Transaction<th>Reason<th>By<th>Status<th></tr></thead><tbody>${l.map(c=>`<tr><td>${fmt(c.at)}<td>${esc(c.label)}<td>${esc(c.error)}<td>${esc(c.byName)}<td><span class="tag ${c.status==='OPEN'?'no':'ok'}">${c.status}</span>${c.resolution?'<br><small>'+esc(c.resolution)+' — '+esc(c.reason)+' ('+esc(c.resolvedByName)+')</small>':''}<td>${can('sales')&&c.kind==='sales'&&c.payload&&c.status==='OPEN'?`<button onclick="reenter('${c.id}')">Re-enter</button> `:''}${adm&&c.status==='OPEN'?`<button onclick="resolveC('${c.id}')">Resolve</button>`:''}</tr>`).join('')||'<tr><td colspan=6>No conflicts.</tr>'}</tbody></table></div>`;
}
function reenter(id){
  const p=JSON.parse(D.find(x=>x.id===id).payload),ok=p.lines.filter(l=>P[l.pid]);if(ok.length<p.lines.length)uiAlert('Some products no longer exist and will be excluded.');
  openM('s');const m={s_date:'date',s_cust:'customer',s_acc:'account',s_mode:'mode',s_dr:'dr',s_po:'po',s_si:'si',s_notes:'notes'};
  Object.keys(m).forEach(k=>$('#'+k).value=p[m[k]]||'');
  R=blank(Math.max(10,ok.length)).map((r,i)=>ok[i]?rowOf(ok[i]):r);drawRows();
}
async function resolveC(id){
  const a=await uiPrompt('Resolution (e.g. "Re-entered as new sale", "Rejected"): ');if(!a)return;const r=await uiPrompt('Reason (required):');if(!r)return;
  const bt=fs.batch();bt.update(fs.doc('syncConflicts/'+id),{status:'RESOLVED',resolution:a,reason:r,resolvedBy:me.uid,resolvedByName:me.name,resolvedAt:TS});
  aud(bt,'CONFLICT_RESOLVE','syncConflicts',id,{status:'OPEN'},{status:'RESOLVED',resolution:a},r);send(bt,'Resolved.');
}
function audit(){
  return `<h2>Audit Log <small>${latest()}</small></h2><div class="card w"><input id="q" placeholder="Search…" oninput="filt()" style="margin-bottom:8px"><table><thead><tr><th>Date<th>Who<th>Action<th>Record<th>Before → After<th>Reason</tr></thead><tbody id="tb">${D.map(a=>`<tr><td>${fmt(a.at)}<td>${esc(a.byName)} (${esc(a.role)})<td>${esc(a.action)}<td>${esc(a.entity)}/${esc(String(a.eid||'').slice(0,6))}<td><small>${esc(JSON.stringify(a.before))} → ${esc(JSON.stringify(a.after))}</small><td>${esc(a.reason)}</tr>`).join('')}</tbody></table>${olderBtn()}</div>`;
}
function toggleU(u,v){const bt=fs.batch();bt.update(fs.doc('users/'+u),{active:v});aud(bt,v?'USER_ENABLE':'USER_DISABLE','users',u,{active:!v},{active:v},'');bt.commit().catch(x=>uiAlert(x.message))}

/* ---------- product CSV template + import ---------- */
let IMP=[],IMPFN='';
const expTpl=()=>csv([['Name','Category','SKU','Unit','Opening Stock','Cost','Price','Restock Level','Convert?','Buy Unit','Qty per Buy Unit'],['Sample: Hammer 16oz (delete this row)','Hand Tools','HM-16','pc',24,150,225,5,'No','',''],['Sample: Common nail 3in (delete this row)','Nails','CWN-3','kg',75,52,78,25,'Yes','box',25]],'product-template');
function csvParse(t){
  t=t.replace(/^\ufeff/,'');const rows=[];let r=[],c='',q=false;
  for(let i=0;i<t.length;i++){const ch=t[i];
    if(q){if(ch==='"'){if(t[i+1]==='"'){c+='"';i++}else q=false}else c+=ch}
    else if(ch==='"')q=true;
    else if(ch===','){r.push(c);c=''}
    else if(ch==='\n'||ch==='\r'){if(ch==='\r'&&t[i+1]==='\n')i++;r.push(c);c='';rows.push(r);r=[]}
    else c+=ch}
  if(c!==''||r.length){r.push(c);rows.push(r)}
  return rows.filter(x=>x.some(v=>v.trim()!==''));
}
function impFile(inp){const f=inp.files[0];if(!f)return;const fr=new FileReader();fr.onload=()=>{inp.value='';prepImport(csvParse(String(fr.result)),f.name)};fr.readAsText(f)}
const num=v=>{v=String(v??'').replace(/[₱,\s]/g,'');return v===''?0:Number(v)};
function prepImport(rows,fn){
  const norm=s=>String(s).toLowerCase().replace(/[^a-z0-9]/g,''),al={name:'name',item:'name',itemname:'name',sku:'sku',code:'sku',productcode:'sku',unit:'unit',uom:'unit',openingstock:'stock',stock:'stock',cost:'cost',basecost:'cost',baseprice:'cost',price:'price',sellingprice:'price',restocklevel:'level',level:'level',reorderlevel:'level',category:'category',convert:'convert',buyunit:'pack',qtyperbuyunit:'size',status:'status'};
  if(!rows.length)return uiAlert('The file is empty.');
  const h=rows[0].map(x=>al[norm(x)]||'');if(!h.includes('name'))return uiAlert('Missing "Name" column. Download and use the template.');
  if(rows.length<2)return uiAlert('No data rows found.');
  const skus=new Set(Object.values(P).map(p=>(p.sku||'').toLowerCase()).filter(Boolean)),names=new Set(Object.values(P).map(p=>p.name.toLowerCase())),sS=new Set(),sN=new Set();
  IMP=rows.slice(1).map((r,i)=>{
    const o={line:i+2};h.forEach((k,j)=>{if(k)o[k]=(r[j]??'').trim()});
    o.name=o.name||'';o.sku=o.sku||'';o.unit=o.unit||'pc';o.category=o.category||'';const conv=o.convert?!/^(no|n|hindi)$/i.test(o.convert):!!o.pack;o.pack=conv?o.pack||'':'';o.stock=num(o.stock);o.cost=num(o.cost);o.price=num(o.price);o.level=num(o.level);
    const nl=o.name.toLowerCase(),sl=o.sku.toLowerCase();
    const bad=conv?!o.pack?'Convert is Yes, but Buy Unit is missing':packErr(o.unit,o.pack,num(o.size)||''):'';
    o.err=!o.name?'Name is required':o.status&&o.status.toUpperCase()!=='OK'?'Not finished: '+o.status:[o.stock,o.level].some(v=>isNaN(qtyOf(v,o.unit)))?(decOk(o.unit)?'Stock/Level must be 0 or more, up to 3 decimals':'Stock/Level must be a whole number ≥ 0'):bad?bad:[o.cost,o.price].some(v=>!isFinite(v)||v<0)?'Invalid cost/price':sl&&(skus.has(sl)||sS.has(sl))?'Duplicate SKU':(names.has(nl)||sN.has(nl))?'Duplicate name':'';
    if(!o.err){if(sl)sS.add(sl);sN.add(nl)}return o});
  IMPFN=fn;K='i';const bad=IMP.filter(x=>x.err).length,ok=IMP.length-bad,good=IMP.filter(x=>!x.err),by={},none=k=>good.filter(x=>!x[k]).length;good.forEach(x=>by[x.category||'No category']=(by[x.category||'No category']||0)+1);
  const worth=good.reduce((n,x)=>n+lineAmt(x.stock,toR(x.cost)),0);
  $('#md').innerHTML=`<div class="mbox">${mh('Import products')}<p>${esc(fn)} · <b>${ok}</b> valid, <b style="color:var(--r)">${bad}</b> with errors (will be skipped)${IMP.length>500?' · showing the first 500 rows only, errors first':''}</p>
  <div class="summary-grid"><div class="summary-box"><span>Total stock value</span><b>${peso(worth)}</b></div><div class="summary-box"><span>With stock</span><b>${good.filter(x=>x.stock>0).length}</b></div><div class="summary-box"><span>Bought by box or roll</span><b>${good.filter(x=>x.pack).length}</b></div></div>
  <details><summary>${Object.keys(by).length} categories</summary><p>${Object.keys(by).sort().map(c=>`${esc(c)}: <b>${by[c]}</b>`).join('<br>')}</p></details>
  ${none('cost')||none('price')?`<p class="tag lo">${none('cost')} without cost, ${none('price')} without price. They will be imported at ₱0.</p>`:''}
  <div class="w" style="max-height:55vh;overflow:auto"><table><thead><tr><th>Row<th>Name<th>Category<th>SKU<th>Unit<th>Buy unit<th class="r">Stock<th class="r">Cost<th class="r">Price<th class="r">Level<th>Status</tr></thead><tbody>${[...IMP.filter(x=>x.err),...good].slice(0,500).map(x=>`<tr><td>${x.line}<td>${esc(x.name)}<td>${esc(x.category)}<td>${esc(x.sku)}<td>${esc(x.unit)}<td>${x.pack?`${esc(x.pack)} = ${esc(x.size)} ${esc(x.unit)}`:''}<td class="r">${isNaN(x.stock)?'?':x.stock}<td class="r">${isNaN(x.cost)?'?':rate(toR(x.cost))}<td class="r">${isNaN(x.price)?'?':peso(toC(x.price))}<td class="r">${isNaN(x.level)?'?':x.level}<td>${x.err?`<span class="tag no">${esc(x.err)}</span>`:'<span class="tag ok">OK</span>'}</tr>`).join('')}</tbody></table></div>
  <p><button onclick="closeM()">Cancel</button> <button class="p" id="ib" ${ok?'':'disabled'} onclick="doImport()">Import ${ok} product</button></p></div>`;
  $('#md').classList.add('on');
}
async function doImport(){
  const ok=IMP.filter(x=>!x.err);if(!ok.length)return;if(!await uiConfirm(`Import ${ok.length} product(s)?`))return;
  $('#ib').disabled=true;const date=today();let n=0;
  try{
    for(let i=0;i<ok.length;i+=100){
      const ch=ok.slice(i,i+100),bt=fs.batch();
      ch.forEach(x=>{
        const r=nid('products'),cost=toR(x.cost),price=toC(x.price);
        bt.set(r,{name:x.name,sku:x.sku,unit:x.unit,...(x.category?{category:x.category}:{}),...(x.pack?{pack:x.pack,size:num(x.size)}:{}),restock:x.level,price,cost,stock:x.stock,active:true,by:me.uid,at:TS,upAt:TS});
        if(cost>0)bt.set(nid('priceHistory'),{pid:r.id,type:'COST',old:0,new:cost,src:'Import',by:me.uid,byName:me.name,at:TS});
        if(price>0)bt.set(nid('priceHistory'),{pid:r.id,type:'SELLING',old:0,new:price,src:'Import',by:me.uid,byName:me.name,at:TS});
        if(x.stock>0)bt.set(nid('movements'),{pid:r.id,qty:x.stock,type:'OPENING',ref:r.id,date,by:me.uid,byName:me.name,cost,at:TS});
      });
      aud(bt,'PRODUCT_IMPORT','products','batch',null,{count:ch.length},IMPFN);
      const p=bt.commit();if(navigator.onLine)await p;else p.catch(e=>uiAlert('Rejected by the server: '+e.message));
      n+=ch.length;
    }
    uiAlert(navigator.onLine?`Imported ${n} product(s).`:'Saved offline; sync pending.');closeM();
  }catch(e){uiAlert(`Imported ${n} product(s) before an error: ${e.message}. Import the file again for the rest; products already imported will be marked as duplicates.`);closeM()}
}

/* ---------- users (superadmin) ---------- */
// Password accounts stay Encoder/Inventory; Admin and Superadmin sign in with Google.
const rolesFor=u=>Object.keys(ROLES).filter(r=>u.login!=='password'||['encoder','inventory'].includes(r));
const roleOpts=(list,sel)=>list.map(r=>`<option value="${r}" ${r===sel?'selected':''}>${ROLES[r]}</option>`).join('');
function users(){
  const rq=Object.keys(Q);
  return `<div class="page-head"><h2>Users</h2><button class="p" onclick="openAddUser()">+ Add user</button></div>
  ${rq.length?`<div class="card w"><h3 style="margin-top:0">Access requests (Google sign-in)</h3><table>${rq.map(u=>`<tr><td>${esc(Q[u].name)}<td>${esc(Q[u].email)}<td><button onclick="approve('${u}')">Approve as admin</button> <button onclick="rejectReq('${u}')">Reject</button></tr>`).join('')}</table></div>`:''}
  <div class="card w"><table><tr><th>Name<th>Email<th>Role<th>Active<th>Permissions</tr>${Object.keys(U).map(u=>{const x=U[u],self=u===me.uid,n=PERMS.filter(([k])=>x.perms?.[k]===true).length;return `<tr><td>${esc(x.name)}<td>${esc(x.email)}<td>${self?ROLES[x.role]+' (you)':`<select aria-label="Role of ${esc(x.name)}" onchange="setRole('${u}',this.value)">${roleOpts(rolesFor(x),x.role)}</select>`}<td>${self?'—':`<input type="checkbox" aria-label="${esc(x.name)} is active" ${x.active?'checked':''} onchange="toggleU('${u}',this.checked)">`}<td>${x.role==='superadmin'?'Full access':`<button onclick="editPerms('${u}')">${n} of ${PERMS.length} · Edit</button>`}</tr>`}).join('')}</table></div>`;
}
const openAddUser=()=>openAdd('Add user',`<label>Name<input id="un" required></label><label>Email<input id="ue" type="email" required></label><label>Password (min 6)<input id="up" type="password" minlength="6" autocomplete="new-password" required></label><label>Role<select id="ur">${roleOpts(['encoder','inventory'],'encoder')}</select></label>`,'addUser','For an admin: ask them to use "Continue with Google" on the login page, then approve the request here.');
async function addUser(){
  const name=$('#un').value.trim(),email=$('#ue').value.trim(),pw=$('#up').value,role=$('#ur').value,a=firebase.initializeApp(cfg,'x'+Date.now());
  try{const c=await a.auth().createUserWithEmailAndPassword(email,pw),uid=c.user.uid,bt=fs.batch();
    bt.set(fs.doc('users/'+uid),{name,email,role,perms:defaultPerms(role),login:'password',active:true,by:me.uid,at:TS});aud(bt,'USER_CREATE','users',uid,null,{name,role},'');await bt.commit();closeM();toast(ROLES[role]+' account created.')}
  catch(x){uiAlert('Failed: '+x.message)}finally{try{await a.auth().signOut()}catch(_){}a.delete()}
}
function approve(uid){const r=Q[uid],bt=fs.batch();bt.set(fs.doc('users/'+uid),{name:r.name||r.email,email:r.email,role:'admin',perms:defaultPerms('admin'),login:'google',active:true,by:me.uid,at:TS});bt.delete(fs.doc('requests/'+uid));aud(bt,'USER_APPROVE','users',uid,null,{role:'admin'},'');bt.commit().catch(x=>uiAlert(x.message))}
async function rejectReq(uid){if(!await uiConfirm(`Reject the access request from ${Q[uid].email}?`))return;fs.doc('requests/'+uid).delete().catch(x=>uiAlert(x.message))}
async function setRole(uid,role){
  const u=U[uid];
  if(await uiConfirm(`Change ${u.name} from ${ROLES[u.role]} to ${ROLES[role]}? ${role==='superadmin'?'They will have full access, including Users.':'Their permissions will reset to the '+ROLES[role]+' defaults.'}`)){
    const bt=fs.batch(),perms=defaultPerms(role);bt.update(fs.doc('users/'+uid),{role,perms});aud(bt,'USER_ROLE','users',uid,{role:u.role,perms:u.perms||null},{role,perms},'');await send(bt,'Role updated.');
  }
  lastPageHtml='';if(cur==='users')render(); // puts the dropdown back when cancelled or rejected
}
function editPerms(uid){
  const u=U[uid];
  $('#md').innerHTML=`<div class="mbox modal-form"><div class="detail-head"><div><span class="tag">${ROLES[u.role]}</span><h2 style="margin:8px 0 0">${esc(u.name)}</h2></div><button onclick="closeM()">Close</button></div><form onsubmit="savePerms(event,'${uid}')"><div class="perm-list">${PERMS.map(([k,l])=>`<label><input type="checkbox" name="${k}" ${u.perms?.[k]===true?'checked':''}> ${l}</label>`).join('')}</div><div class="detail-actions" style="justify-content:flex-end"><button type="button" onclick="resetPerms('${u.role}')">Reset to ${ROLES[u.role]} defaults</button><button class="p">Save permissions</button></div></form></div>`;
  $('#md').classList.add('on');
}
function resetPerms(role){const d=defaultPerms(role);document.querySelectorAll('.perm-list input').forEach(i=>i.checked=d[i.name])}
async function savePerms(e,uid){
  e.preventDefault();const perms=Object.fromEntries([...document.querySelectorAll('.perm-list input')].map(i=>[i.name,i.checked])),bt=fs.batch();
  bt.update(fs.doc('users/'+uid),{perms});aud(bt,'USER_PERMS','users',uid,U[uid].perms||null,perms,'');if(await send(bt,'Permissions updated.'))closeM();
}
