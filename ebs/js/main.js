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
  const [sale,stock]=$('#quick').children;sale.hidden=!can('sales');stock.hidden=!can('restock');$('#quick').hidden=sale.hidden&&stock.hidden;
  if(started)return;started=true;
  C('products').onSnapshot(s=>{const next={};s.forEach(d=>next[d.id]=d.data());const sig=signatureOf(next);if(sig!==productSignature){P=next;productSignature=sig;refreshProductIndex();soft()}},()=>{});
  if(me.role==='superadmin'){C('users').onSnapshot(s=>{const next={};s.forEach(d=>next[d.id]=d.data());if(signatureOf(next)!==signatureOf(U)){U=next;soft()}},()=>{});C('requests').onSnapshot(s=>{const next={};s.forEach(d=>next[d.id]=d.data());if(signatureOf(next)!==signatureOf(Q)){Q=next;soft()}},()=>{})}
  net();startBell();go('dash');checkOutbox();
}
const net=()=>{const e=$('#net'),o=navigator.onLine;e.textContent=(o?'● Online':'● Offline: saved on this device, will sync when connected')+(PEND?` · ${PEND} pending sync`:'');e.style.color=o?'var(--g)':'var(--r)'};
addEventListener('online',()=>{net();if(me)checkOutbox()});addEventListener('offline',net);
const soft=()=>{if(cur==='count'||cur==='reports'||cur==='analytics'||renderQueued)return;renderQueued=true;requestAnimationFrame(()=>{renderQueued=false;if(!$('#md').classList.contains('on'))cur==='suppliers'&&SUP?drawSup():cur==='customers'&&$('.trail-workspace')?drawTrail():render()})};

// On narrow screens the header scrolls away until only the + Sale and + Restock row is left; --up is the height above that row.
new ResizeObserver(([e])=>{const h=e.target,q=$('#quick');h.style.setProperty('--up',(q.offsetHeight?q.offsetTop-10:h.offsetHeight)+'px')}).observe($('#app header'));

/* ---------- collapsible sidebar (remembered per browser) ---------- */
const setNav=mini=>{$('#app').classList.toggle('mini',mini);$('#navBtn').setAttribute('aria-expanded',!mini)};
$('#navBtn').onclick=()=>{const mini=!$('#app').classList.contains('mini');setNav(mini);localStorage.nav=mini?'mini':'full'};
setNav(localStorage.nav==='mini');

/* ---------- router + page-level queries (limits reads on Spark) ---------- */
const wk=()=>{const m=new Date(today()+'T00:00:00Z');m.setUTCDate(m.getUTCDate()-(m.getUTCDay()+6)%7);return[...Array(7)].map((_,i)=>new Date(m.getTime()+i*864e5).toISOString().slice(0,10))};
// Long lists open with 50 rows. Older rows widen the same live query, so their status is never out of date.
const FIRST=50;let LIMIT=FIRST,ROWS=0; // ROWS counts deleted records too; a saved copy may be missing rows, so it counts as full until the server answers
const hasOlder=()=>ROWS>=LIMIT,latest=()=>!ROWS||hasOlder()?'latest '+LIMIT:'all records';
const olderBtn=()=>hasOlder()?`<div class="hist-foot"><small>Search covers only the rows shown.</small><button type="button" onclick="showOlder(this)">Show older</button></div>`:'';
function showOlder(b){b.disabled=true;LIMIT=LIMIT<200?200:LIMIT+200;listen()}
const LQ={analytics:()=>{if(can('expenses'))watchCash();anlLoad();return null},expenses:openExpenses,bank:openBanks,employees:openEmployees,dash:()=>{if(!canSeeSales())return null;const w=wk();return C('sales').where('date','>=',w[0]).where('date','<=',w[6])},daily:()=>{if(can('expenses'))watchCash();return C('sales').where('date','==',today())},sales:()=>C('sales').orderBy('date','desc').limit(LIMIT),recv:()=>C('sales').where('open','==',true),borrow:openBorrows,ledger:()=>C('movements').orderBy('at','desc').limit(LIMIT),prices:()=>C('priceHistory').orderBy('at','desc').limit(LIMIT),customers:()=>C('customers').orderBy('name').limit(500),suppliers:openSuppliers,restocks:()=>C('restocks').orderBy('date','desc').limit(LIMIT),audit:()=>C('auditLogs').orderBy('at','desc').limit(LIMIT),conflicts:()=>!can('audit')?C('syncConflicts').where('by','==',me.uid):C('syncConflicts').orderBy('at','desc').limit(100)};
const pages={dash,daily:dailySales,prod,sales,users,recv,borrow,count,reports,ledger,prices,conflicts,audit,customers,restocks,suppliers,analytics,expenses:expensesPage,bank:bankPage,employees:employeesPage,settings};
function listen(){
  if(unsub){unsub();unsub=null}
  const query=LQ[cur]?.();if(query)unsub=query.onSnapshot({includeMetadataChanges:true},s=>{const next=s.docs.map(d=>({id:d.id,...d.data(),_p:d.metadata.hasPendingWrites})).filter(x=>!x.deleted);const older=hasOlder();ROWS=s.metadata.fromCache?Math.max(s.size,LIMIT):s.size;const changed=signatureOf(next)!==signatureOf(D)||older!==hasOlder();D=next;PEND=D.filter(x=>x._p).length;net();if(changed)soft()},()=>{});
}
function go(p){
  if(!canPage(p))p='dash';
  cur=p;if(p==='prod')productPage=0;lastPageHtml='';D=[];PEND=0;LIMIT=FIRST;ROWS=0;listen();
  document.querySelectorAll('nav a').forEach(a=>{const on=a.dataset.p===p;a.classList.toggle('on',on);on?a.setAttribute('aria-current','page'):a.removeAttribute('aria-current')});render();
}
function render(){ const html=pages[cur](); if(html!==lastPageHtml){const q=lastPageHtml&&$('#q')?.value;$('#main').innerHTML=html;lastPageHtml=html;if(q&&$('#q')){$('#q').value=q;filt()}} if(cur==='prod')updateProductList();if(cur==='employees')payRecalc(); }
const ids=()=>sortedProductIds;
const status=id=>{const s=stk(id);return s<0?['no','Negative']:s===0?specialDone(P[id])?['','Special order, done']:P[id].special&&!P[id].owe&&!P[id].lent?['lo','Waiting for stock']:['no','Out of stock']:!P[id].special&&ours(id)<=(P[id].restock||0)?['lo',P[id].owe?ours(id)>0?`Low, only ${ours(id)} ours`:'Low, none are ours':'Low stock']:['ok','In stock']};
function filt(){
  if(cur==='prod'){productPage=0;return updateProductList()}
  const q=($('#q')?.value||'').trim().toLowerCase(); // button cells are skipped so "edit" or "print" does not match every row
  document.querySelectorAll('#tb tr').forEach(r=>r.hidden=!!q&&![...r.cells].some(c=>!c.querySelector('button')&&c.textContent.toLowerCase().includes(q)));
}
function changeProductPage(delta){productPage=Math.max(0,productPage+delta);updateProductList()}
const iconBtn=(label,path,click)=>`<button class="icon-btn" onclick="${click}"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="${path}"/></svg><span>${label}</span></button>`; // the label is for screen readers and doubles as the tooltip
function productRow(i){const p=P[i],s=status(i),base=basePrice(p);return `<tr><td>${esc(p.name)}${specialTag(p)}${priceUpdated(p)?' <span class="tag ok">Price updated</span>':''}<td>${esc(p.category)}<td>${esc(p.sku)}<td>${esc(p.unit)}${p.pack?`<small class="sub">1 ${esc(p.pack)} = ${p.size} ${esc(p.unit)}</small>`:''}<td class="r">${stk(i)}${p.owe?` <span class="tag lo">Owe ${r3(p.owe)}</span>`:''}${p.lent?` <span class="tag">Lent ${r3(p.lent)}</span>`:''}${packText(p,stk(i))?`<small class="sub">${esc(packText(p,stk(i)))}</small>`:''}<td class="r">${p.restock||0}<td class="r">${rate(basePrice(p))}${basePrice(p)!==(p.cost||0)?`<small class="sub">Avg ${rate(p.cost||0)}</small>`:''}<td class="r">${peso(p.price||0)}${base>0&&p.price>0?`<small class="sub">Markup ${((p.price-base)/base*100).toFixed(1)}%</small>`:''}${priceUpdated(p)?`<small class="sub">Was ${peso(p.priceWas||0)}</small>`:''}<td><span class="tag ${s[0]}">${s[1]}</span><td><button onclick="phist('${i}')">Price History</button> <button onclick="stockHist('${i}')">Stock History</button> ${can('products','price','cost')?iconBtn('Edit','M4 20h4L19 9l-4-4L4 16zM13 7l4 4',`editProduct('${i}')`)+' ':''}${can('reverse')?iconBtn('Delete','M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13M10 11v5M14 11v5',`deleteProduct('${i}')`):''}</tr>`}
function updateProductList(){const body=$('#tb');if(!body)return;const q=($('#q')?.value||'').trim().toLowerCase(),special=$('#pf')?.value==='special',cat=$('#pcat')?.value||'';const all=ids().filter(i=>P[i]&&P[i].active!==false&&(special?P[i].special:q||!specialDone(P[i]))&&(!cat||(cat==='-'?!P[i].category:P[i].category===cat))&&(!q||[P[i].name,P[i].sku,P[i].unit,P[i].category].some(v=>String(v||'').toLowerCase().includes(q))));const pages=Math.max(1,Math.ceil(all.length/PRODUCT_PAGE_SIZE));productPage=Math.min(productPage,pages-1);const start=productPage*PRODUCT_PAGE_SIZE;body.innerHTML=all.slice(start,start+PRODUCT_PAGE_SIZE).map(productRow).join('')||'<tr><td colspan="10">No matching products.</td></tr>';const info=$('#productPageInfo');if(info)info.textContent=`Showing ${all.length?start+1:0}–${Math.min(start+PRODUCT_PAGE_SIZE,all.length)} of ${all.length.toLocaleString()} products`;const prev=$('#productPrev'),next=$('#productNext');if(prev)prev.disabled=productPage===0;if(next)next.disabled=productPage>=pages-1;}
const fmt=t=>t?.toDate?t.toDate().toLocaleString('en-PH',{timeZone:'Asia/Manila',dateStyle:'medium',timeStyle:'short'}):'pending';

