/* ---------- auth ---------- */
const showLogin=()=>{localStorage.removeItem(ANL_KEY);$('#login').hidden=false;$('#app').hidden=true;$('#lerr').textContent=sessionStorage.m||'';sessionStorage.removeItem('m')};
const deny=m=>{sessionStorage.m=m;auth.signOut().then(()=>location.reload())};
$('#gbtn').onclick=()=>auth.signInWithPopup(new firebase.auth.GoogleAuthProvider()).catch(e=>$('#lerr').textContent=e.message);
$('#lform').onsubmit=e=>{e.preventDefault();auth.signInWithEmailAndPassword($('#em').value,$('#pw').value).catch(()=>$('#lerr').textContent='Invalid email or password.')};
auth.onAuthStateChanged(async u=>{
  if(!u)return showLogin();
  try{
    const s=await fs.doc('users/'+u.uid).get();
    if(s.exists){me={uid:u.uid,...s.data()};return me.active?start():deny('This account is disabled.')}
    const b=await fs.doc('meta/app').get();
    if(!b.exists){
      if(!await uiConfirm('No superadmin exists yet. Make this account a superadmin?'))return deny('Cancelled.');
      const bt=fs.batch();bt.set(fs.doc('users/'+u.uid),{name:u.displayName||u.email,email:u.email||'',role:'superadmin',active:true,at:TS});bt.set(fs.doc('meta/app'),{bootstrapped:true});
      await bt.commit();return location.reload();
    }
    await fs.doc('requests/'+u.uid).set({email:u.email||'',name:u.displayName||'',at:TS});
    deny('Access request sent. Wait for a superadmin to approve it.');
  }catch(e){deny('Error: '+e.message)}
});
function start(){
  $('#login').hidden=true;$('#app').hidden=false;$('#who').textContent=`${me.name} (${ROLES[me.role]||me.role})`;document.querySelectorAll('nav a').forEach(a=>a.hidden=!canPage(a.dataset.p));
  if(started)return;started=true;
  C('products').onSnapshot(s=>{const next={};s.forEach(d=>next[d.id]=d.data());const sig=signatureOf(next);if(sig!==productSignature){P=next;productSignature=sig;refreshProductIndex();soft()}},()=>{});
  if(me.role==='superadmin'){C('users').onSnapshot(s=>{const next={};s.forEach(d=>next[d.id]=d.data());if(signatureOf(next)!==signatureOf(U)){U=next;soft()}},()=>{});C('requests').onSnapshot(s=>{const next={};s.forEach(d=>next[d.id]=d.data());if(signatureOf(next)!==signatureOf(Q)){Q=next;soft()}},()=>{})}
  net();go('dash');checkOutbox();
}
const net=()=>{const e=$('#net'),o=navigator.onLine;e.textContent=(o?'● Online':'● Offline: saved on this device, will sync when connected')+(PEND?` · ${PEND} pending sync`:'');e.style.color=o?'var(--g)':'var(--r)'};
addEventListener('online',()=>{net();if(me)checkOutbox()});addEventListener('offline',net);
const soft=()=>{if(cur==='count'||cur==='reports'||cur==='analytics'||renderQueued)return;renderQueued=true;requestAnimationFrame(()=>{renderQueued=false;if(!$('#md').classList.contains('on'))cur==='suppliers'&&SUP?drawSup():cur==='customers'&&$('.trail-workspace')?drawTrail():render()})};

/* ---------- collapsible sidebar (remembered per browser) ---------- */
const setNav=mini=>{$('#app').classList.toggle('mini',mini);$('#navBtn').setAttribute('aria-expanded',!mini)};
$('#navBtn').onclick=()=>{const mini=!$('#app').classList.contains('mini');setNav(mini);localStorage.nav=mini?'mini':'full'};
setNav(localStorage.nav==='mini');

/* ---------- router + page-level queries (limits reads on Spark) ---------- */
const wk=()=>{const m=new Date(today()+'T00:00:00Z');m.setUTCDate(m.getUTCDate()-(m.getUTCDay()+6)%7);return[...Array(7)].map((_,i)=>new Date(m.getTime()+i*864e5).toISOString().slice(0,10))};
const LQ={analytics:()=>{anlLoad();return null},dash:()=>{if(!canSeeSales())return null;const w=wk();return C('sales').where('date','>=',w[0]).where('date','<=',w[6])},daily:()=>C('sales').where('date','==',today()),sales:()=>C('sales').orderBy('date','desc').limit(200),recv:()=>C('sales').where('open','==',true),borrow:openBorrows,ledger:()=>C('movements').orderBy('at','desc').limit(200),prices:()=>C('priceHistory').orderBy('at','desc').limit(200),customers:()=>C('customers').orderBy('name').limit(500),suppliers:openSuppliers,restocks:()=>C('restocks').orderBy('date','desc').limit(200),audit:()=>C('auditLogs').orderBy('at','desc').limit(200),conflicts:()=>!can('audit')?C('syncConflicts').where('by','==',me.uid):C('syncConflicts').orderBy('at','desc').limit(100)};
const pages={dash,daily:dailySales,prod,sales,users,recv,borrow,count,reports,ledger,prices,conflicts,audit,customers,restocks,suppliers,analytics};
function go(p){
  if(!canPage(p))p='dash';
  cur=p;if(p==='prod')productPage=0;lastPageHtml='';if(unsub){unsub();unsub=null}D=[];PEND=0;
  const query=LQ[p]?.();if(query)unsub=query.onSnapshot(s=>{const next=s.docs.map(d=>({id:d.id,...d.data(),_p:d.metadata.hasPendingWrites})).filter(x=>!x.deleted);const changed=signatureOf(next)!==signatureOf(D);D=next;PEND=D.filter(x=>x._p).length;net();if(changed)soft()},()=>{});
  document.querySelectorAll('nav a').forEach(a=>{const on=a.dataset.p===p;a.classList.toggle('on',on);on?a.setAttribute('aria-current','page'):a.removeAttribute('aria-current')});render();
}
function render(){ const html=pages[cur](); if(html!==lastPageHtml){const q=lastPageHtml&&$('#q')?.value;$('#main').innerHTML=html;lastPageHtml=html;if(q&&$('#q')){$('#q').value=q;filt()}} if(cur==='prod')updateProductList(); }
const ids=()=>sortedProductIds;
const status=id=>{const s=stk(id);return s<0?['no','Negative']:s===0?specialDone(P[id])?['','Special order, done']:P[id].special&&!P[id].owe&&!P[id].lent?['lo','Waiting for stock']:['no','Out of stock']:!P[id].special&&ours(id)<=(P[id].restock||0)?['lo',P[id].owe?ours(id)>0?`Low, only ${ours(id)} ours`:'Low, none are ours':'Low stock']:['ok','In stock']};
function filt(){
  if(cur==='prod'){productPage=0;return updateProductList()}
  const q=($('#q')?.value||'').trim().toLowerCase(); // button cells are skipped so "edit" or "print" does not match every row
  document.querySelectorAll('#tb tr').forEach(r=>r.hidden=!!q&&![...r.cells].some(c=>!c.querySelector('button')&&c.textContent.toLowerCase().includes(q)));
}
function changeProductPage(delta){productPage=Math.max(0,productPage+delta);updateProductList()}
const iconBtn=(label,path,click)=>`<button class="icon-btn" onclick="${click}"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="${path}"/></svg><span>${label}</span></button>`; // the label is for screen readers and doubles as the tooltip
function productRow(i){const p=P[i],s=status(i),base=basePrice(p);return `<tr><td>${esc(p.name)}${specialTag(p)}${priceUpdated(p)?' <span class="tag ok">Price updated</span>':''}<td>${esc(p.sku)}<td>${esc(p.unit)}<td class="r">${stk(i)}${p.owe?` <span class="tag lo">Owe ${p.owe}</span>`:''}${p.lent?` <span class="tag">Lent ${p.lent}</span>`:''}<td class="r">${p.restock||0}<td class="r">${peso(basePrice(p))}${basePrice(p)!==(p.cost||0)?`<small class="sub">Avg ${peso(p.cost||0)}</small>`:''}<td class="r">${peso(p.price||0)}${base>0&&p.price>0?`<small class="sub">Markup ${((p.price-base)/base*100).toFixed(1)}%</small>`:''}${priceUpdated(p)?`<small class="sub">Was ${peso(p.priceWas||0)}</small>`:''}<td><span class="tag ${s[0]}">${s[1]}</span><td><button onclick="phist('${i}')">Price History</button> <button onclick="stockHist('${i}')">Stock History</button> ${can('products','price','cost')?iconBtn('Edit','M4 20h4L19 9l-4-4L4 16zM13 7l4 4',`editProduct('${i}')`)+' ':''}${can('reverse')?iconBtn('Delete','M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13M10 11v5M14 11v5',`deleteProduct('${i}')`):''}</tr>`}
function updateProductList(){const body=$('#tb');if(!body)return;const q=($('#q')?.value||'').trim().toLowerCase(),special=$('#pf')?.value==='special';const all=ids().filter(i=>P[i]&&P[i].active!==false&&(special?P[i].special:q||!specialDone(P[i]))&&(!q||[P[i].name,P[i].sku,P[i].unit].some(v=>String(v||'').toLowerCase().includes(q))));const pages=Math.max(1,Math.ceil(all.length/PRODUCT_PAGE_SIZE));productPage=Math.min(productPage,pages-1);const start=productPage*PRODUCT_PAGE_SIZE;body.innerHTML=all.slice(start,start+PRODUCT_PAGE_SIZE).map(productRow).join('')||'<tr><td colspan="9">No matching products.</td></tr>';const info=$('#productPageInfo');if(info)info.textContent=`Showing ${all.length?start+1:0}–${Math.min(start+PRODUCT_PAGE_SIZE,all.length)} of ${all.length.toLocaleString()} products`;const prev=$('#productPrev'),next=$('#productNext');if(prev)prev.disabled=productPage===0;if(next)next.disabled=productPage>=pages-1;}
const aud=(bt,action,entity,eid,before,after,reason)=>bt.set(nid('auditLogs'),{action,entity,eid,before:before||null,after:after||null,reason:reason||'',by:me.uid,byName:me.name,role:me.role,at:TS});
const fmt=t=>t?.toDate?t.toDate().toLocaleString('en-PH',{timeZone:'Asia/Manila',dateStyle:'medium',timeStyle:'short'}):'pending';
const reportConflict=(m,e)=>fs.doc('syncConflicts/'+m.id).set({kind:m.col,label:m.label,payload:m.payload||'',error:e?(e.code==='permission-denied'?'Duplicate DR number or insufficient permission':e.message):'The server rejected this during sync',status:'OPEN',by:me.uid,byName:me.name,at:TS}).catch(()=>{});
async function checkOutbox(){ // offline writes the server rejected after a restart would otherwise vanish silently
  const mine=()=>JSON.parse(localStorage.ob||'[]').filter(x=>x.uid===me.uid);if(!mine().length||!navigator.onLine)return;
  try{await fs.waitForPendingWrites();for(const m of mine()){const d=await fs.doc(m.col+'/'+m.id).get({source:'server'});if(!d.exists)reportConflict(m,null)}
    localStorage.ob=JSON.stringify(JSON.parse(localStorage.ob||'[]').filter(x=>x.uid!==me.uid))}catch(e){}
}
async function send(bt,ok,meta){ // offline-safe commit: never claims "synced" before server confirms
  if(meta){const o=JSON.parse(localStorage.ob||'[]');o.push({...meta,uid:me.uid,at:Date.now()});localStorage.ob=JSON.stringify(o)}
  const done=()=>{if(meta)localStorage.ob=JSON.stringify(JSON.parse(localStorage.ob||'[]').filter(x=>x.id!==meta.id))};
  const p=bt.commit(),bad=e=>{done();if(meta)reportConflict(meta,e);uiAlert('Rejected by the server: '+(e.code==='permission-denied'?'This account does not have permission to write to one of these collections. This does not necessarily mean the DR number is duplicated. Check Sync Conflicts and Firestore Security Rules.':e.message))};
  p.then(done,()=>{});
  if(!navigator.onLine){p.catch(bad);toast('Saved offline; will sync when online.');return true}
  try{await p;toast(ok);return true}catch(e){bad(e);return false}
}

