/* ---------- phone page for encoders: screens ---------- */
const app=$('#app'),ic=d=>`<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${d}"/></svg>`;
const I={swap:'M7 4 3 8l4 4M3 8h18M17 12l4 4-4 4M21 16H3',bell:'M18 9a6 6 0 0 0-12 0c0 6-2 7-2 8h16c0-1-2-2-2-8M10 20.5h4',find:'M10.5 4a6.5 6.5 0 1 0 0 13 6.5 6.5 0 0 0 0-13zM15.5 15.5 21 21',back:'M15 5l-7 7 7 7',x:'M6 6l12 12M18 6L6 18',sale:'M5 3v18l2.5-1.5L10 21l2-1.5L14 21l2.5-1.5L19 21V3zM9 8h6M9 12h6',box:'M12 3 4 7v10l8 4 8-4V7zM4 7l8 4 8-4M12 11v10',more:'M9 5l7 7-7 7'};
const BT={in:{t:'Hiniram natin',btn:'Isauli',add:'Manghiram',did:'Isinauli natin',paid:'Binayaran natin'},out:{t:'Pinahiram natin',btn:'Naisauli na',add:'Magpahiram',did:'Isinauli sa atin',paid:'Binayaran sa atin'}};
const KIND={s:'sale',r:'restock',bi:'hiniram',bo:'pinahiram'},dirOf=k=>k==='bi'?'in':'out';
const nice=d=>new Date(d+'T00:00:00').toLocaleDateString('en-US',{month:'short',day:'numeric'});
const say=(message,title='Paalala')=>showDialog({title,message});
const why=e=>e?.code==='permission-denied'?'Walang permission ang account na ito. Sabihin sa admin.':e?.message||'Hindi alam ang dahilan.';
// A get() can hang on Wi-Fi that has no internet, so anything the user waits for has a limit.
const soon=p=>Promise.race([p,new Promise((_,no)=>setTimeout(no,8000,{code:'unavailable'}))]);

/* ---------- screens: each one is a history entry, so Android Back goes back one screen ---------- */
let stack=history.state?.stack||[{v:'home'}],busy=false,q='';
const V={},SHEETS=['review','see','price','ret','lp'],scrolls={},lastView=()=>stack[stack.length-1];
const mayOpen=x=>x.v==='form'||x.v==='find'||x.v==='review'?x.a==='look'||can(x.a==='r'||x.k==='r'?'restock':'sales'):x.v==='bor'||x.v==='ret'||x.v==='lp'?can('sales'):x.v==='price'?can('price'):true;
function show(v,a,more={}){stack=[...stack,{v,a,...more}];history.pushState({stack},'');delete scrolls[v];q='';draw();$('#q,#np,#lp')?.focus()}
const back=(n=1)=>history.go(-n);
addEventListener('popstate',e=>{stack=e.state?.stack||[{v:'home'}];busy=false;if($('#uiDialog').classList.contains('on'))($('#uiDialogCancel')||$('#uiDialogOK')).click();if(me)draw()});
function draw(){
  const no=stack.findIndex(x=>!mayOpen(x));if(no>0)return back(stack.length-no);
  document.querySelectorAll('[data-scroll]').forEach(e=>scrolls[e.dataset.scroll]=e.scrollTop);
  const more=$('details')?.open;
  let i=stack.length-1;while(SHEETS.includes(stack[i].v))i--;
  watch();
  app.innerHTML=stack.slice(i).map(x=>V[x.v](x.a,x)).join('');if(lastView().v==='find')results();
  document.querySelectorAll('[data-scroll]').forEach(e=>e.scrollTop=scrolls[e.dataset.scroll]||0);
  if(more&&$('details'))$('details').open=true;
}
// New data arrived. A full redraw would drop what is being typed, so forms only refresh their figures.
function live(){if(!me)return;const v=lastView().v;if(v==='form')sums();else if(v==='find')document.activeElement?.closest('#res input')?sums():results();else if(!SHEETS.includes(v)||!$('.sheet'))draw()}
const A={back(){back()}};
const topBar=(title,extra='')=>`<div class="top"><button data-do="back" aria-label="Bumalik">${ic(I.back)}</button><h1>${title}</h1>${extra}</div>`;
app.addEventListener('click',e=>{const b=e.target.closest('[data-do]');if(!b||(b.classList.contains('shade')&&e.target!==b))return;A[b.dataset.do](b.dataset.v,b)});

/* ---------- unfinished forms, kept per user as they are typed ---------- */
let drafts={s:null,r:null,bi:null,bo:null};
const saveDrafts=()=>{try{localStorage['m.draft.'+me.uid]=JSON.stringify(drafts)}catch(e){}};
const used=d=>!!d&&!!(d.lines.length||d.who||d.dr);

/* ---------- sign in ---------- */
function gate(html){app.innerHTML=`<div class="gate"><h1>EBS Encoder</h1>${html}</div>`}
function signIn(msg=''){
  gate(`<p>Gamitin ang account mo sa EBS.</p><form id="in"><label class="f">Email<input id="em" type="email" autocomplete="username" required></label><label class="f">Password<input id="pw" type="password" autocomplete="current-password" required></label><div class="err" id="inErr" role="alert">${esc(msg)}</div><button class="go wide" id="inGo">Mag-sign in</button></form>`);
  $('#in').onsubmit=async e=>{
    e.preventDefault();$('#inGo').disabled=true;$('#inErr').textContent='';delete sessionStorage.m;
    try{await auth.signInWithEmailAndPassword($('#em').value.trim(),$('#pw').value)}
    catch(x){$('#inErr').textContent=x.code==='auth/network-request-failed'?'Walang internet. Subukan ulit.':x.code==='auth/too-many-requests'?'Masyadong maraming subok. Subukan ulit mamaya.':'Mali ang email o password.';$('#inGo').disabled=false}
  };
}
const refuse=m=>{sessionStorage.m=m;auth.signOut().then(()=>location.reload())};
// Only a clear answer from the server signs the user out. With no signal, the saved profile is used.
const noNet=()=>{if(me)return;gate('<p>Walang internet. Subukan ulit.</p><button class="go wide" id="again">Subukan ulit</button>');$('#again').onclick=()=>location.reload()};
auth.onAuthStateChanged(u=>{
  if(!u){me=null;return signIn(sessionStorage.m)}
  fs.doc('users/'+u.uid).onSnapshot({includeMetadataChanges:true},s=>{
    const d=s.data(),old=s.metadata.fromCache;
    if(!d||!d.active)return old?noNet():refuse(d?'Naka-disable ang account na ito. Sabihin sa admin.':'Wala pang access ang account na ito. Sabihin sa admin.');
    const before=me&&JSON.stringify(me);me={uid:u.uid,...d};
    if(!before)start();else if(before!==JSON.stringify(me)){watchToday();draw()}
  },noNet);
});
A.out=async()=>{
  const n=unsent();
  if(await showDialog({title:'Mag-sign out?',message:n?`May ${n} record na hindi pa na-sync. Mapapadala lang ito kapag nag-sign in ka ulit sa phone na ito.`:me.name,kind:'confirm',confirmText:'Mag-sign out',cancelText:'Huwag muna'})){history.replaceState(null,'');auth.signOut().then(()=>location.reload())}
};

/* ---------- start ---------- */
function start(){
  try{drafts={...drafts,...JSON.parse(localStorage['m.draft.'+me.uid]||'{}')}}catch(e){}
  history.replaceState({stack},'');
  C('products').onSnapshot(s=>{
    let sort=false;s.docChanges().forEach(c=>{const d=c.doc.data();if(c.type==='removed'){delete P[c.doc.id];sort=true}else{if(P[c.doc.id]?.name!==d.name||P[c.doc.id]?.active!==d.active)sort=true;P[c.doc.id]=d}});
    if(sort){refreshProductIndex();sortedProductIds=sortedProductIds.filter(i=>P[i].active!==false)}live();
  },()=>{});
  watchToday();watchPrices();draw();sync();
}
addEventListener('online',()=>{if(me){draws();sync()}});addEventListener('offline',()=>{if(me)draws()});
const draws=()=>lastView().v==='home'&&draw();
document.addEventListener('visibilitychange',()=>{if(me&&!document.hidden&&logDay!==today()){watchToday();live()}});

/* ---------- home: what this user encoded today, by save time, so older DRs count too ---------- */
let LOG={},WAIT=[],logDay='',logOff=[],logBad=false;
let lost=[];
function tellLost(list){if(!list.length)return;lost.push(...list);say(lost.join('\n\n')+'\n\nHindi ito na-save sa EBS. Sabihin sa admin; nasa Sync Conflicts ito sa desktop.','Hindi tinanggap ng server').then(()=>lost=[])}
const sync=()=>checkOutbox().then(list=>{tellLost(list);live();return findWaiting()});
const unsent=()=>JSON.parse(localStorage.ob||'[]').filter(x=>x.uid===me.uid).length;
function watchToday(){
  logOff.forEach(f=>f());LOG={};logBad=false;logDay=today();
  const from=new Date(logDay+'T00:00:00+08:00');
  logOff=logCols().map(c=>C(c).where('by','==',me.uid).where('at','>=',from).orderBy('at','desc').limit(100).onSnapshot({includeMetadataChanges:true},s=>{LOG[c]=toEntries(c,s.docs);live();findWaiting()},()=>{logBad=true;live()}));
}
const logCols=()=>[...(can('sales')?['sales','borrows','borrowReturns']:[]),...(can('restock')?['restocks']:[])];
const toEntries=(c,docs)=>docs.map(d=>entry(c,{id:d.id,...d.data({serverTimestamps:'estimate'}),ok:!d.metadata.hasPendingWrites})).filter(Boolean);
// A record waiting to sync has no time yet, so the query above leaves it out. These come from the phone's cache and cost no reads.
async function findWaiting(){
  const all=await Promise.all(logCols().map(c=>C(c).where('by','==',me.uid).orderBy('at','desc').limit(100).get({source:'cache'}).then(s=>toEntries(c,s.docs.filter(d=>d.metadata.hasPendingWrites)),()=>[])));
  const next=all.flat(),same=next.map(x=>x.id).join()===WAIT.map(x=>x.id).join();WAIT=next;if(!same)live();
}
const pcs=n=>n+' pcs',unitOf=pid=>P[pid]?.unit||'',uq=(pid,n)=>['','pc'].includes(unitOf(pid))?pcs(n):n+' '+unitOf(pid);
const sumQty=ls=>ls.some(l=>decOk(unitOf(l.pid)))?ls.length+(ls.length>1?' items':' item'):pcs(ls.reduce((n,l)=>n+l.qty,0)); // kilos and pieces do not add up
function entry(c,d){ // one shape for the four kinds of record
  if(d.deleted)return null;const at=d.at?.toMillis?.()||0,x={id:d.id,ok:d.ok,at,date:d.date,who:d.customer||d.supplier||d.partner||'',dr:d.dr||d.ref||'',lines:d.lines||[]};
  if(c==='sales')return{...x,k:'s',what:`Sale, ${d.dr?'DR '+d.dr:'walang DR'}, ${d.mode}${d.rev?', binawi na':''}`,money:l=>l.price,total:peso(d.total||0)};
  if(c==='restocks')return{...x,k:'r',what:'Restock'+(d.reversed?', binawi na':''),money:l=>l.cost,extra:(d.other||0)+(d.delivery||0),total:peso(d.total||0)};
  if(c==='borrows')return{...x,k:'b',what:BT[d.dir].t,total:sumQty(x.lines)};
  const name=P[d.pid]?.name||'Item',b=BT[d.dir||'out'];
  return{...x,k:'b',who:x.who||name,what:d.kind==='pay'?b.paid:b.did,lines:[{pid:d.pid,name,qty:d.qty}],total:d.kind==='pay'?peso(d.amount||0):uq(d.pid,d.qty)};
}
const entries=()=>[...new Map([...WAIT,...Object.values(LOG).flat()].map(x=>[x.id,x])).values()].sort((a,b)=>b.at-a.at);
V.home=()=>{
  const on=navigator.onLine,n=unsent(),list=entries(),sell=can('sales');
  return `<div class="scr"><div class="hi"><button class="me" data-do="out" aria-label="${esc(me.name)}, mag-sign out">${esc(me.name)}</button><span class="net ${on?'':'off'}">${on?'Online':'Walang internet'}${n?`, ${n} hindi pa na-sync`:''}</span>${bell()}</div>
  <div class="body" data-scroll="home">${Object.keys(KIND).filter(k=>used(drafts[k])&&can(k==='r'?'restock':'sales')).map(k=>`<div class="draft"><span><b>Hindi pa tapos na ${KIND[k]}</b><br>${esc(drafts[k].who||'Wala pang pangalan')}</span><button class="link" data-do="form" data-v="${k}">Ituloy</button></div>`).join('')}
  <div class="big">${sell?`<button class="s" data-do="form" data-v="s">${ic(I.sale)}Mag-encode ng sale</button>`:''}${can('restock')?`<button class="r" data-do="form" data-v="r">${ic(I.box)}Mag-encode ng restock</button>`:''}<button class="n" data-do="look">${ic(I.find)}Tingnan ang item</button>${sell?`<button class="b" data-do="bor">${ic(I.swap)}Borrow Items</button>`:''}</div>
  <div class="lh"><h2>Na-encode ngayon</h2><span>${list.length} records</span></div>
  <div class="list">${list.map(x=>`<button data-do="see" data-v="${esc(x.id)}"><span><b>${esc(x.who)}</b><small>${esc(x.what)}</small></span><span class="end" style="flex:none"><b>${x.total}</b><small class="${x.ok?'good':'wait'}">${x.ok?'Na-sync na':'Hindi pa na-sync'}</small></span></button>`).join('')||`<div class="none">${logBad?'Hindi makuha ang listahan. Buksan ulit ang app.':'Dito lalabas ang mga na-save mo ngayong araw.'}</div>`}</div></div></div>`;
};
A.see=id=>show('see',id);
const sumRow=(l,each,more='')=>{const s=shown(l,each,unitOf(l.pid));return`<tr><td>${esc(l.name)}${each===undefined?'':`<br><small>${s.q}${s.u?' '+esc(s.u):''} × ${rate(s.each)}</small>`}${more}</td><td>${each===undefined?esc(uq(l.pid,l.qty)):peso(lineAmt(l.qty,each))}</td></tr>`};
V.see=id=>{
  const x=entries().find(e=>e.id===id);if(!x)return'';
  return `<div class="shade ${x.k}" data-do="back"><div class="sheet" role="dialog" aria-modal="true" aria-label="Record"><h2>${esc(x.who)}</h2><p>${esc(x.date)}, ${esc(x.what)}</p><table class="sum">${x.lines.map(l=>sumRow(l,x.money?.(l))).join('')}${x.extra?`<tr><td>Delivery at iba pang bayarin</td><td>${peso(x.extra)}</td></tr>`:''}<tr><td>Total</td><td>${x.total}</td></tr></table><p style="margin-bottom:14px">${x.ok?'Nasa EBS na.':'Naka-save sa phone na ito. Masi-sync kapag may internet.'} Kung may mali, sabihin sa admin.</p><button class="go wide" data-do="back">Isara</button></div></div>`;
};

/* ---------- lists of customers and suppliers: read from the server once a day per phone, then from its cache ---------- */
const LISTS={},listCol=()=>F?.k==='r'?'suppliers':'customers';
async function loadList(col,force){
  const day='m.day.'+col,get=source=>C(col).limit(500).get({source});let s;
  try{
    if(!force&&localStorage[day]===today())s=await get('cache');
    if(!s||s.empty){s=await soon(get('server'));localStorage[day]=today()}
  }catch(e){if(force)throw e;s=await get('cache').catch(()=>({docs:[]}))}
  LISTS[col]=s.docs.map(d=>({id:d.id,...d.data()})).filter(x=>x.active!==false).sort((a,b)=>(a.name||'').localeCompare(b.name||''));
}
let ACC={id:'',list:[]};
function loadAccounts(){
  const id=F.whoId;if(F.k!=='s'||ACC.id===id)return;ACC={id,list:[]};if(!id)return;
  C(`customers/${id}/accounts`).get().then(s=>{if(ACC.id!==id)return;ACC.list=s.docs.map(d=>({id:d.id,...d.data()})).filter(a=>a.active!==false);const box=$('#accBox');if(box)box.innerHTML=accPick()},()=>{ACC={id:'',list:[]}});
}

/* ---------- forms: sale, restock, borrow, lend ---------- */
const TITLE={s:'Sale',r:'Restock',bi:BT.in.add,bo:BT.out.add},css=k=>k[0];
let F=null,err={};
const over=l=>(F.k==='s'||F.k==='bo')&&count(l)>stk(l.pid),gone=l=>!P[l.pid]||P[l.pid].active===false,nameOf=l=>P[l.pid]?.name||l.name;
const totalText=()=>F.k[0]==='b'?sumQty(F.lines.map(l=>({pid:l.pid,qty:count(l)}))):peso(draftTotal(F));
// The unit and pack come from the product each time. A pack that changed under a draft makes its price wrong, so it must be typed again.
function fit(l){
  const p=P[l.pid];if(!p)return;const pk=F.k[0]!=='b'&&p.pack?{u:p.pack,size:p.size}:null;
  if(l.u==='pack'&&(l.pk?.u!==pk?.u||l.pk?.size!==pk?.size)){l.u=pk&&F.k==='r'?'':'unit';l.price=''}
  l.unit=p.unit||'';l.pk=pk;if(!l.u)l.u=pk&&F.k==='r'?'':'unit';
}
const sizeOf=l=>l.u==='pack'?l.pk.size:1;
function useDraft(k){F=drafts[k]??=newDraft(k,today());F.lines.forEach(fit);return F}
A.form=k=>{if(!used(drafts[k]))drafts[k]=newDraft(k,today());err={};show('form',k)};
A.clear=async()=>{if(used(F)&&!await showDialog({title:'Burahin ang form?',message:'Mawawala ang lahat ng na-type dito.',kind:'confirm',confirmText:'Burahin',cancelText:'Huwag'}))return;drafts[F.k]=null;err={};saveDrafts();draw()};
const field=(k,label,x='')=>`<label class="f ${err[k]?'bad':''}">${label}<input data-f="${k}" value="${esc(F[k])}" ${x}>${err[k]?`<div class="err">${err[k]}</div>`:''}</label>`;
const pick=(k,label,blank)=>`<div class="f ${err[k]?'bad':''}">${label}<button class="pick ${F[k]?'':'blank'}" data-do="find" data-v="${k}" aria-label="${label}: ${esc(F[k]||blank)}"><span>${esc(F[k]||blank)}</span>${ic(I.more)}</button>${err[k]?`<div class="err">${err[k]}</div>`:''}</div>`;
const accPick=()=>ACC.list.length||F.acc?pick('acc','Account','Pumili ng account (kung meron)'):'';
const step=l=>`<div class="step"><button data-do="dec" data-v="${esc(l.pid)}" aria-label="Bawasan">−</button><input inputmode="${l.pk||decOk(l.unit)?'decimal':'numeric'}" data-q="${esc(l.pid)}" value="${esc(l.qty)}" aria-label="Bilang ng ${esc(nameOf(l))}"><button data-do="inc" data-v="${esc(l.pid)}" aria-label="Dagdagan">+</button></div>`;
function note(l){
  if(gone(l))return'<span class="over">Wala na sa listahan ang item na ito. Tanggalin.</span>';
  const p=P[l.pid],x=asLine(l),low=F.k==='s'&&x.each<basePrice(p),has=esc(stk(l.pid)+(l.unit?' '+l.unit:'')),n=count(l),odd=F.k==='r'&&(!l.pk||l.u)&&costOdd(x.each,basePrice(p));
  return `<span class="${over(l)?'over':''}">${over(l)?`${has} na lang ang stock`:`${has} ang stock`}</span>`+(l.u==='pack'?`<br>1 ${esc(l.pk.u)} = ${l.pk.size} ${esc(l.unit)}. ${F.k==='r'?'Dagdag':'Bawas'} sa stock: ${n} ${esc(l.unit)}`:'')
  +(F.k==='s'?`<br><span class="${low?'over':''}">Puhunan ${rate(basePrice(p)*sizeOf(l))}${low?', lugi sa presyong ito':''}</span>`:'')+(odd?`<br><span class="over">Dating puhunan ${rate(basePrice(p))} bawat ${esc(l.unit||'isa')}, ngayon ${rate(x.each)}. I-check ang ${l.pk?'unit at ':''}presyo.</span>`:'');
}
const priceMoved=l=>F.k==='s'&&P[l.pid]&&l.ref!==P[l.pid].price?`<div class="warn moved">Nagbago ang presyo: ${peso(l.ref)} naging <b>${peso(P[l.pid].price)}</b>.<div class="two"><button class="alt" data-do="newP" data-v="${esc(l.pid)}">Gamitin ang bago</button><button class="alt" data-do="oldP" data-v="${esc(l.pid)}">Huwag palitan</button></div></div>`:'';
const NOLP='<span class="wait">Wala pang puhunan</span>';
const lpSum=l=>{const p=fine(l.lp),n=count(l);return p>0?`${n} × ${rate(p)} = ${peso(lineAmt(n,p))}`:''};
// an item we borrowed and still owe: what the lender charges, beside our selling price
function lentNote(l){
  const at=F.k==='s'?owedAt(l.pid):null;if(at===null)return'';const low=at-(asLine(l).each||0);
  return `<div class="warn moved ${at&&low>0?'low':''}">Hiniram, ${r3(P[l.pid].owe)} ang hindi pa naisasauli. ${at?`Puhunan sa hiniraman: <b>${rate(at)}</b>`:'<span class="wait">Wala pang puhunan sa hiniraman</span>'}${at&&low>0?`<br><b class="over">Lugi ng ${rate(low)} bawat isa kung babayaran ito</b>`:''}</div>`;
}
const unitPick=l=>l.pk?`<div class="modes u" role="group" aria-label="Unit ng ${esc(nameOf(l))}">${[['pack',l.pk.u],['unit',l.unit]].map(([u,t])=>`<button data-do="unit" data-v="${u}" data-pid="${esc(l.pid)}" class="${l.u===u?'on':''}" aria-pressed="${l.u===u}">${esc(t)}</button>`).join('')}</div>${l.u?'':`<div class="over pickU">Piliin muna kung ${esc(l.pk.u)} o ${esc(l.unit)}.</div>`}`:'';
A.unit=(u,b)=>{
  const l=lineOf(b.dataset.pid),k=l.pk.size,c=fine(l.price),was=l.u;if(was===u)return;l.u=u;
  if(was){if(l.price!==''&&c>=0)l.price=pr(u==='pack'?c*k:c/k)}else if(l.price==='')l.price=pr(basePrice(P[l.pid])*sizeOf(l)); // a price typed before choosing stays
  delete err.lines;saveDrafts();draw();
};
function lineCard(l){
  const i=esc(l.pid),s=F.k==='s',b=F.k[0]==='b';
  return `<div class="item"><header><b>${esc(nameOf(l))}</b><button class="x" data-do="rm" data-v="${i}" aria-label="Tanggalin ang ${esc(nameOf(l))}">${ic(I.x)}</button></header>${unitPick(l)}<div class="line">${step(l)}${b?`<span data-n="${i}">${note(l)}</span></div>${F.k==='bi'?`<label class="f np">Puhunan sa hiniraman, bawat isa<span class="money">₱<input inputmode="decimal" data-lp="${i}" value="${esc(l.lp||'')}" placeholder="Kung alam na"></span></label><footer><span>Sa atin: ${rate(basePrice(P[l.pid]))}</span><span data-h="${i}">${lpSum(l)}</span></footer>`:''}`:`<label class="money">${s?'':'<small>Puhunan</small>'}₱<input inputmode="decimal" data-p="${i}" value="${esc(l.price)}" aria-label="${s?'Presyo':'Puhunan'} bawat isa"></label></div>
  ${!s&&can('price')?`<label class="f np">Bagong presyo ng benta${l.pk?' bawat '+esc(l.unit):''} (kung papalitan)<input inputmode="decimal" data-np="${i}" value="${esc(l.np||'')}" placeholder="Ngayon ${pe(P[l.pid]?.price||0)}"></label>`:''}<footer><span data-n="${i}">${note(l)}</span><b data-t="${i}">${peso(lineTotal(l))}</b></footer>`}<div data-m="${i}">${priceMoved(l)}</div><div data-o="${i}">${lentNote(l)}</div></div>`;
}
V.form=k=>{
  useDraft(k);loadAccounts();const s=k==='s',b=k[0]==='b',lost=s&&F.mode==='Lost';
  return `<div class="scr ${css(k)}">${topBar(TITLE[k],'<button data-do="clear" class="wipe">Burahin</button>')}
  <div class="body" data-scroll="form"><div class="two">${field('date','Petsa','type="date"')}${b?field('due','Isauli bago ang','type="date"'):s?field('dr','DR number','inputmode="numeric" placeholder="Kung meron"'):field('dr','Invoice number','placeholder="Kung meron"')}</div>
  ${s?pick('who','Customer','Pumili ng customer')+`<div id="accBox">${accPick()}</div>`:b?pick('who','Partner store','Pumili ng partner store'):pick('who','Supplier','Pumili ng supplier')+field('due','Bayaran bago ang (kung meron)','type="date"')}
  <h2 class="sec">Items${F.lines.length?` (${F.lines.length})`:''}</h2>${err.lines?`<div class="err lines">${err.lines}</div>`:''}${F.lines.map(lineCard).join('')}
  <button class="add" data-do="find" data-v="items">+ Magdagdag ng item</button>
  ${s?`<div class="f pay">Bayad<div class="modes">${MODES.map(m=>`<button data-do="mode" data-v="${m}" class="${F.mode===m?'on':''}" aria-pressed="${F.mode===m}">${m}</button>`).join('')}</div></div>${lost?field('notes','Bakit nawala o nasira?'):''}`:b?'':`<div class="two pay">${field('del','Delivery','inputmode="decimal" placeholder="0.00"')}${field('other','Iba pang bayarin','inputmode="decimal" placeholder="0.00"')}</div>${err.charges?`<div class="err">${err.charges}</div>`:''}`}
  <details ${F.po||F.si?'open':''}><summary>${s?'PO, SI at notes':'Notes'}</summary>${s?`<div class="two">${field('po','PO number')}${field('si','SI number')}</div>`:''}${lost?'':field('notes','Notes')}</details></div>
  <div class="foot"><div><small>Total</small><b class="tot">${totalText()}</b></div><button class="go" data-do="review">I-check</button></div></div>`;
};
const each=(sel,f)=>document.querySelectorAll(sel).forEach(f),lineOf=i=>F.lines.find(l=>l.pid===i);
function sums(){ // refresh the figures only, so the field being typed in keeps its focus
  each('.tot',e=>e.textContent=totalText());each('[data-t]',e=>e.textContent=peso(lineTotal(lineOf(e.dataset.t))));each('[data-n]',e=>e.innerHTML=note(lineOf(e.dataset.n)));each('[data-m]',e=>e.innerHTML=priceMoved(lineOf(e.dataset.m)));each('[data-o]',e=>e.innerHTML=lentNote(lineOf(e.dataset.o)));each('[data-h]',e=>e.textContent=lpSum(lineOf(e.dataset.h)));each('#cnt',e=>e.textContent=F.lines.length+' items');
}
const typedIn=()=>{saveDrafts();sums()};
function setQty(i,v){lineOf(i).qty=v;each(`[data-q="${CSS.escape(i)}"]`,e=>{if(e!==document.activeElement)e.value=v});typedIn()}
const typedQty=i=>qtyOf(lineOf(i).qty,'kg')||0;
A.inc=i=>setQty(i,r3(typedQty(i)+1));
A.dec=i=>{const v=r3(typedQty(i)-1);if(v>0)setQty(i,v);else if(lastView().v==='find')A.rm(i)};
A.rm=i=>{F.lines=F.lines.filter(l=>l.pid!==i);saveDrafts();if(lastView().v==='find'){results();sums()}else draw()};
A.plus=i=>{const l={pid:i,name:P[i].name,qty:1,ref:P[i].price};fit(Object.assign(l,{u:''}));l.price=!l.u?'':pr(F.k==='s'?P[i].price||0:basePrice(P[i]));F.lines.push(l);delete err.lines;typedIn();results();const s=$('#q');if(s.value){s.focus();s.select()}};
A.newP=i=>{const l=lineOf(i);l.ref=P[i].price;l.price=pr(l.ref*sizeOf(l));saveDrafts();draw()};
A.oldP=i=>{lineOf(i).ref=P[i].price;typedIn()};
A.mode=m=>{F.mode=m;saveDrafts();draw()};
const setTerms=()=>{if(F.k==='r')F.due=addDays(F.date,F.terms)};
app.addEventListener('input',e=>{const t=e.target,d=t.dataset;
  if(t.id==='q'){q=t.value;$('#res').scrollTop=0;results()}
  else if(d.f){F[d.f]=t.value;if(d.f==='date'){setTerms();const due=$('[data-f="due"]');if(due&&F.k==='r')due.value=F.due}typedIn()}
  else if(d.q)setQty(d.q,t.value);else if(d.p){lineOf(d.p).price=t.value;typedIn()}else if(d.lp){lineOf(d.lp).lp=t.value;typedIn()}else if(d.np){lineOf(d.np).np=t.value;typedIn()}});
app.addEventListener('focusin',e=>{if(e.target.dataset.q||e.target.dataset.p)e.target.select()});

/* ---------- search: items, customers, suppliers, accounts ---------- */
const LIMIT=50,hl=n=>{const w=typed(q)[0],i=w?n.toLowerCase().indexOf(w):-1;return i<0?esc(n):esc(n.slice(0,i))+'<mark>'+esc(n.slice(i,i+w.length))+'</mark>'+esc(n.slice(i+w.length))};
const lowStock=i=>stk(i)<=0?'ubos na':ours(i)<=(P[i].restock||0)?'paubos na':'';
A.look=()=>show('find','look');
A.find=a=>show('find',a,{k:F.k});
V.find=(a,x)=>{
  if(x.k)useDraft(x.k);const col=listCol();if(a==='who'&&!LISTS[col])loadList(col).then(()=>{if(lastView().v==='find')results()});
  const title={look:'Tingnan ang item',items:'Magdagdag ng item',acc:'Pumili ng account',who:{s:'Pumili ng customer',r:'Pumili ng supplier'}[x.k]||'Pumili ng partner store'}[a];
  return `<div class="scr ${x.k?css(x.k):'n'}">${topBar(title)}<div class="find"><input id="q" type="search" autocomplete="off" placeholder="I-type ang pangalan" aria-label="Hanapin sa pangalan" value="${esc(q)}"></div><div class="res" id="res" data-scroll="find"></div>${a==='items'?`<div class="foot"><div><small id="cnt">${F.lines.length} items</small><b class="tot">${totalText()}</b></div><button class="go" data-do="back">Tapos na</button></div>`:''}</div>`;
};
function results(){
  const box=$('#res'),x=lastView();if(!box||x.v!=='find')return;const y=box.scrollTop,row=(id,title,sub='',act='chose')=>`<button class="row" data-do="${act}" data-v="${esc(id)}"><span><b>${title}</b>${sub?`<small>${sub}</small>`:''}</span></button>`;
  const more=n=>n>LIMIT?`<div class="none">Unang ${LIMIT} lang ito. Dagdagan ang na-type para umikli ang listahan.</div>`:'';
  let h;
  if(x.a==='look'||x.a==='items'){
    const hits=search(q,sortedProductIds,P),look=x.a==='look';
    h=hits.slice(0,LIMIT).map(i=>{const p=P[i],l=!look&&lineOf(i),st=lowStock(i),id=esc(i);
      return look?`<button class="row" data-do="item" data-v="${id}"><span><b>${hl(p.name)}</b><small>Presyo ${peso(p.price||0)}<br>Puhunan ${rate(basePrice(p))}</small></span><span class="end count"><b>${stk(i)}</b><small class="${st?'over':''}">${p.unit&&p.unit!=='pc'?esc(p.unit)+' ':''}${st||'stock'}</small></span></button>`
      :`<div class="row ${l?'in':''}"><span><b>${hl(p.name)}</b><small>${stk(i)}${p.unit?' '+esc(p.unit):''} ang stock${F.k[0]==='b'?'':`<br>Presyo ${peso(p.price||0)}<br>Puhunan ${rate(basePrice(p))}`}</small></span>${l?step(l):`<button class="plus" data-do="plus" data-v="${id}" aria-label="Idagdag ang ${esc(p.name)}">Idagdag</button>`}</div>`}).join('')+more(hits.length)
      ||`<div class="none">${sortedProductIds.length?`Walang item na “${esc(q)}”. Subukan ang mas maikling salita.`:'Kinukuha ang mga item…'}</div>`;
  }else if(x.a==='acc')h=ACC.list.filter(a=>typed(q).every(w=>`${a.code} ${a.description}`.toLowerCase().includes(w))).map(a=>row(a.id,esc(a.code),esc(a.description),'choseAcc')).join('')||'<div class="none">Walang account na tugma.</div>';
  else{
    const all=LISTS[listCol()],k=F.k,list=(all||[]).filter(c=>k[0]!=='b'||c.partner===true),hits=list.filter(c=>typed(q).every(w=>(c.name||'').toLowerCase().includes(w))),t=q.trim(),same=list.some(c=>(c.name||'').trim().toLowerCase()===t.toLowerCase());
    h=(all?'':'<div class="none">Kinukuha ang listahan…</div>')+hits.slice(0,LIMIT).map(c=>row(c.id,hl(c.name||''),esc(c.contact||''))).join('')+more(hits.length)
    +(k==='s'&&t&&!same?row(t,`Gamitin ang “${esc(t)}”`,'Pangalan lang, walang customer record','useName')+(all&&can('customers')?row(t,`Idagdag ang “${esc(t)}” sa customers`,'','addCust'):''):'')
    +(k==='s'?'':`<div class="none">${k==='r'?'Wala sa listahan? Idagdag muna sa desktop, sa Suppliers.':'Wala sa listahan? Sa desktop, buksan ang Customers at i-check ang “Partner store”.'}</div>`)+row('','I-update ang listahan','Kapag may bagong dagdag sa desktop','reload');
  }
  box.innerHTML=h;box.scrollTop=y;
}
A.reload=async(_,b)=>{b.disabled=true;b.textContent='Kinukuha…';try{await loadList(listCol(),true);toast('Updated na ang listahan')}catch(e){toast('Hindi makuha ang listahan. Kailangan ng internet.')}results()};
function choose(c){F.who=c.name;F.whoId=c.id;F.acc=F.accId='';F.terms=c.terms||0;setTerms();delete err.who;saveDrafts();back()}
A.chose=id=>choose(LISTS[listCol()].find(c=>c.id===id));
A.useName=name=>choose({name,id:''});
A.choseAcc=id=>{const a=ACC.list.find(x=>x.id===id);F.acc=a.code+' — '+a.description;F.accId=id;saveDrafts();back()};
A.addCust=async name=>{
  const ask=message=>showDialog({title:name,message,kind:'prompt',confirmText:'Susunod',cancelText:'Huwag na'});
  const contact=await ask('Contact number (kung meron)');if(contact===null)return;const address=await ask('Address (kung meron)');if(address===null)return;
  const r=nid('customers'),c={name,contact:contact.trim(),address:address.trim(),notes:'',active:true};
  r.set({...c,by:me.uid,byName:me.name,at:TS}).catch(e=>say('Hindi naidagdag ang customer. '+why(e)));
  LISTS.customers.push({id:r.id,...c});choose({id:r.id,...c});
};

/* ---------- check, then save ---------- */
function check(){
  F.lines.forEach(fit);
  err=checkDraft(F,stk);if(!err.lines&&F.lines.some(gone))err.lines='Tanggalin ang item na wala na sa listahan.';
  if(!err.lines&&F.lines.some(priceMoved))err.lines='Nagbago ang presyo ng item. Piliin kung alin ang gagamitin.';
  return!Object.keys(err).length;
}
A.review=()=>{if(check())return show('review',F.k);draw();$('.err')?.scrollIntoView({block:'center'})};
V.review=k=>{
  useDraft(k);const s=k==='s',b=k[0]==='b',neg=s?F.lines.filter(over):[],extra=k==='r'?(money(F.del)||0)+(money(F.other)||0):0;
  return `<div class="shade ${css(k)}" data-do="back"><div class="sheet" role="dialog" aria-modal="true" aria-label="I-check bago i-save"><h2>${esc(F.who)}</h2><p>${esc(F.date)}${F.dr?`, ${s?'DR':'invoice'} ${esc(F.dr)}`:''}${s?', '+F.mode:b?', '+BT[dirOf(k)].t.toLowerCase()+(F.due?', isauli bago ang '+nice(F.due):''):F.due?', bayaran bago ang '+nice(F.due):''}</p>
  <table class="sum">${F.lines.map(l=>sumRow({...asLine(l),pid:l.pid,name:nameOf(l)},b?undefined:asLine(l).each,k==='bi'?`<br><small>${lpSum(l)||NOLP}</small>`:k==='r'&&newPrice(l)!==null?`<br><small>Bagong presyo ng benta: <b>${peso(newPrice(l))}</b></small>`:'')).join('')}${extra?`<tr><td>Delivery at iba pang bayarin</td><td>${peso(extra)}</td></tr>`:''}<tr><td>Total</td><td>${totalText()}</td></tr></table>
  ${neg.length?`<div class="warn"><b>Lampas sa stock na nakatala</b><br>${neg.map(l=>`${esc(nameOf(l))}: ${stk(l.pid)} ang stock`).join('<br>')}<label class="f np">Bakit itutuloy?<input id="neg"></label></div>`:''}
  <div class="err" id="saveErr" role="alert">${k==='r'&&!navigator.onLine?'Kailangan ng internet para ma-save ang restock, para tama ang puhunan. Naka-draft na ito sa phone.':''}</div>
  <div class="acts"><button class="go" data-do="save" data-v="next">I-save, tapos sunod na</button><button class="alt" data-do="save">I-save at tapusin</button><button class="link" data-do="back">Bumalik at baguhin</button></div></div></div>`;
};
const lock=on=>{busy=on;each('.sheet button',b=>b.disabled=on)};
const tell=(id,m)=>{const e=$(id);if(e){e.textContent=m;e.scrollIntoView({block:'nearest'})}};
const NET='Kailangan ng internet para dito. Subukan ulit kapag may signal.';
// Sends without waiting. A rejection can come much later, so it names the record.
const post=({bt,meta})=>{queue(bt,meta).then(()=>{},e=>tellLost([`${meta.label}. ${why(e)}`])).then(()=>{live();findWaiting()});findWaiting()};
const BUILD={
  s(negReason){
    const t=k=>F[k].trim(),who=t('who'),same=(LISTS.customers||[]).filter(c=>(c.name||'').trim().toLowerCase()===who.toLowerCase());
    return buildSale({date:F.date||today(),customer:who,customerId:F.whoId||(same.length===1?same[0].id:''),account:F.acc,accountId:F.accId,mode:F.mode,dr:t('dr'),po:t('po'),si:t('si'),notes:t('notes'),negReason,lines:F.lines.map(l=>{const{qty,each,pk}=asLine(l);return{pid:l.pid,name:P[l.pid].name,qty,price:each,cost:P[l.pid].cost||0,...(pk?{pk}:{})}})});
  }
};
A.save=async next=>{
  if(busy)return;const k=F.k,neg=$('#neg');
  if(!check()){toast(Object.values(err)[0]);return back()}
  if(k==='s'&&F.lines.some(over)&&!neg)return draw();
  if(neg&&!neg.value.trim()){tell('#saveErr','Ilagay ang dahilan para ma-save.');return neg.focus()}
  const at=lastView();lock(true);let out;
  try{out=await BUILD[k](neg?neg.value.trim():'')}
  catch(e){if(lastView()===at){lock(false);tell('#saveErr',e.code==='unavailable'?NET+' Naka-draft na ito sa phone.':why(e))}return}
  if(lastView()!==at)return; // the user left this sheet while waiting, even if a new one is open: save nothing
  post(out);drafts[k]=next?newDraft(k,today(),F):null;saveDrafts();scrolls.form=0;err={};each('[data-scroll]',e=>e.scrollTop=0);
  toast((k==='s'?'Sale':k==='r'?'Restock':'Borrow')+(navigator.onLine?' na-save na':' naka-save sa phone'));back(next?1:2);
};

/* ---------- restock: the average cost needs the current stock, so it reads its items first ---------- */
async function freshProducts(pids){ // one query for every 30 items
  const id=firebase.firestore.FieldPath.documentId(),parts=[];for(let i=0;i<pids.length;i+=30)parts.push(pids.slice(i,i+30));
  const got=await soon(Promise.all(parts.map(p=>C('products').where(id,'in',p).get({source:'server'}))));
  const docs=got.flatMap(s=>s.docs);docs.forEach(d=>P[d.id]=d.data());
  if(docs.length<pids.length||docs.some(d=>d.data().active===false))throw Error('May item na wala na sa listahan. Tanggalin muna ito.');
}
const newPrice=l=>can('price')&&String(l.np||'').trim()&&money(l.np)!==P[l.pid]?.price?money(l.np):null;
BUILD.r=async()=>{
  const [sup]=await Promise.all([soon(fs.doc('suppliers/'+F.whoId).get({source:'server'})),freshProducts(F.lines.map(l=>l.pid))]);
  if(!sup.exists||sup.data().active===false)throw Error('Wala na ang supplier na ito sa listahan. Pumili ng iba.');
  return buildRestock({date:F.date||today(),supplier:{id:sup.id,...sup.data()},due:F.due,ref:F.dr.trim(),notes:F.notes.trim(),other:money(F.other),delivery:money(F.del),lines:F.lines.map(l=>{const{qty,each,pk}=asLine(l);return{pid:l.pid,name:P[l.pid].name,qty,cost:each,...(pk?{pk}:{}),np:newPrice(l)}})});
};

/* ---------- one item: stock, price, Puhunan and its latest movements ---------- */
const MOVE={SALE:'Sales (Benta)',REVERSAL:'Sales na binawi',SALE_EDIT_ADJUSTMENT:'Sales na binago',SALE_DELETE_ADJUSTMENT:'Sales na binura',SALE_RETURN:'Ibinalik ng customer',LOSS:'Nawala o nasira',BORROW_OUT:'Hiniram sa atin',BORROW_RETURN:'Ibinalik ang hiniram',BORROW_IN:'Hiniram natin',BORROW_IN_RETURN:'Ibinalik natin',LEND_OUT:'Ipinahiram',LEND_RETURN:'Ibinalik sa atin',RESTOCK:'Restock',RESTOCK_REVERSAL:'Restock na binawi',ADJUSTMENT:'Adjustment ng Stock',OPENING:'Panimulang stock'};
let MOVES=null,BOR=null,bad={},old={};
const oldNote=v=>old[v]?'<div class="none">Walang internet, kaya baka kulang o luma ang listahang ito.</div>':'';
const SOURCE={ // listeners that run only while their screen is open
  item:pid=>{MOVES=null;return C('movements').where('pid','==',pid).orderBy('at','desc').limit(20).onSnapshot({includeMetadataChanges:true},s=>{old.item=s.metadata.fromCache;MOVES=s.docs.map(d=>d.data());live()},()=>{bad.item=true;live()})},
  bor:()=>{BOR=null;return C('borrows').where('open','==',true).onSnapshot({includeMetadataChanges:true},s=>{old.bor=s.metadata.fromCache;BOR=s.docs.map(d=>({id:d.id,...d.data()}));live()},()=>{bad.bor=true;live()})}
};
const running={};
function watch(){
  for(const v in SOURCE){
    const x=stack.filter(y=>y.v===v).pop(),want=x?String(x.a??''):null;if(running[v]?.a===(want??undefined))continue;
    running[v]?.stop();delete running[v];if(want!==null){bad[v]=false;running[v]={a:want,stop:SOURCE[v](want)}}
  }
}
A.item=i=>show('item',i);
V.item=i=>{
  const p=P[i];if(!p)return`<div class="scr n">${topBar('Item')}<div class="none">Kinukuha…</div></div>`;
  const base=basePrice(p),price=p.price||0,st=lowStock(i);
  return `<div class="scr n">${topBar('Item')}<div class="body" data-scroll="item"><h2 class="name">${esc(p.name)}</h2><div class="stock"><b>${stk(i)}</b><span class="${st?'over':''}">${p.unit&&p.unit!=='pc'?esc(p.unit)+' ':''}${st||'ang stock'}${packText(p,stk(i))?`<br><small>${esc(packText(p,stk(i)))}</small>`:''}</span></div>
  ${[['in',p.owe],['out',p.lent]].map(([d,n])=>n>0?`<p class="open">${BT[d].t}: <b>${r3(n)}</b> hindi pa naisasauli${d==='in'?`<br>Puhunan sa hiniraman: ${p.oweAt?`<b>${rate(p.oweAt)}</b>`:NOLP}`:''}</p>`:'').join('')}
  <div class="nums"><div><small>Presyo</small><b>${peso(price)}</b>${priceUpdated(p)?`<small>Dati ${peso(p.priceWas||0)}</small>`:''}</div><div><small>Puhunan</small><b>${rate(base)}</b><small>${price<base?'<span class="over">Mas mataas sa presyo</span>':'Tubo '+rate(price-base)}</small></div></div>
  ${can('price')?'<button class="alt wide" data-do="price">Palitan ang presyo</button>':''}
  <div class="lh"><h2>Galaw ng stock</h2><span>Natira</span></div><div class="list">${bad.item?'<div class="none">Hindi makuha ang galaw. Buksan ulit ang item.</div>':!MOVES?'<div class="none">Kinukuha…</div>':balances(MOVES,stk(i)).map(m=>`<div class="mv"><span><b>${esc(MOVE[m.type]||m.type)}</b><small>${m.date?nice(m.date)+', ':''}${esc(m.byName||'')}</small></span><span class="q ${m.qty>0?'in-q':''}">${m.qty>0?'+':'−'}${Math.abs(m.qty)}</span><span class="bal">${m.bal}</span></div>`).join('')||(old.item?'':'<div class="none">Wala pang galaw ang item na ito.</div>')}${oldNote('item')}</div></div></div>`;
};
let below=null;
A.price=()=>{below=null;show('price',lastView().a)};
V.price=i=>{const p=P[i];return p?`<div class="shade n" data-do="back"><div class="sheet" role="dialog" aria-modal="true" aria-label="Palitan ang presyo"><h2>Palitan ang presyo</h2><p class="gap">${esc(p.name)}<br>Ngayon ${peso(p.price||0)}, puhunan ${rate(basePrice(p))}</p><label class="f">Bagong presyo<input id="np" inputmode="decimal" placeholder="0.00"></label><div class="err" id="npErr" role="alert"></div><label class="f">Dahilan (kung meron)<input id="npWhy" placeholder="Halimbawa: tumaas ang supplier"></label><div class="acts"><button class="go" data-do="savePrice">I-save ang presyo</button><button class="link" data-do="back">Huwag muna</button></div></div></div>`:''};
A.savePrice=async()=>{
  if(busy)return;const at=lastView(),i=at.a,n=money($('#np').value),reason=$('#npWhy').value.trim();
  if(!(n>0)){tell('#npErr','Ilagay ang bagong presyo.');return $('#np').focus()}
  if(!navigator.onLine)return tell('#npErr',NET);
  lock(true);
  try{await freshProducts([i])}catch(e){if(lastView()!==at)return;lock(false);return tell('#npErr',e.code==='unavailable'?NET:why(e))}
  if(lastView()!==at)return;
  if(n<basePrice(P[i])&&below!==n){below=n;lock(false);return tell('#npErr',`Mas mababa ito sa puhunan na ${rate(basePrice(P[i]))}. I-tap ulit ang I-save kung sigurado ka.`)}
  if(n!==P[i].price)post(buildPrice(i,n,reason));
  toast('Napalitan na ang presyo');back();
};

/* ---------- borrow items: open list, borrow, lend and return. Paying for them stays on the desktop. ---------- */
const buildLoan=k=>()=>{
  const c=(LISTS.customers||[]).find(x=>x.id===F.whoId)||{id:F.whoId,name:F.who};
  return buildBorrow({dir:dirOf(k),partner:c.name,partnerId:c.id,date:F.date||today(),due:F.due,notes:F.notes.trim(),lines:F.lines.map(l=>({pid:l.pid,name:P[l.pid].name,qty:count(l),cost:P[l.pid].cost||0,price:fine(l.lp)}))});
};
BUILD.bi=buildLoan('bi');BUILD.bo=buildLoan('bo');
let side='in';
A.bor=()=>show('bor');A.side=d=>{side=d;draw()};A.loan=()=>A.form(side==='in'?'bi':'bo');
const openRows=d=>(BOR||[]).filter(b=>b.dir===d).sort((a,b)=>a.date<b.date?1:-1).flatMap(b=>b.lines.filter(l=>leftOf(b,l)>0).map(l=>({b,l,left:leftOf(b,l)})));
const owedBar=()=>{const r=openRows('in'),t=owedTotal(r);return r.length?`<div class="owed"><small>Babayaran kung walang isasauli</small><b>${peso(t.pay)}</b>${t.none?`<small class="wait">${t.none} item ang wala pang puhunan</small>`:''}</div>`:''};
const lpRow=(b,l,left)=>{const at=lentAt(b,l.pid);return `<div class="lpr"><span>${at?`<b>${rate(at)}</b> bawat ${['','pc'].includes(unitOf(l.pid))?'isa':esc(unitOf(l.pid))}<small>${peso(lineAmt(left,at))} lahat</small>`:NOLP}</span><button class="alt" data-do="lp" data-v="${esc(b.id)}" data-pid="${esc(l.pid)}" aria-label="${at?'Palitan':'Ilagay'} ang puhunan sa hiniraman: ${esc(l.name)}">${at?'Palitan':'Ilagay'}</button></div>`};
V.bor=()=>`<div class="scr b">${topBar('Borrow Items')}<div class="tabs">${['in','out'].map(d=>`<button data-do="side" data-v="${d}" class="${side===d?'on':''}" aria-pressed="${side===d}">${BT[d].t} (${openRows(d).length})</button>`).join('')}</div>${side==='in'?owedBar():''}
  <div class="res" data-scroll="bor">${bad.bor?'<div class="none">Hindi makuha ang listahan. Buksan ulit ito.</div>':!BOR?'<div class="none">Kinukuha…</div>':openRows(side).map(({b,l,left})=>`<div class="bw ${side==='in'?'has':''}"><span><b>${esc(P[l.pid]?.name||l.name)}</b><small>${esc(b.partner)}, ${nice(b.date)}</small><small>${left<l.qty?`${left} sa ${l.qty} ang hindi pa naisasauli`:esc(uq(l.pid,l.qty))}</small>${b.due?`<small class="${b.due<today()?'over':''}">${b.due<today()?'Lampas na, dapat ':'Isauli bago ang '}${nice(b.due)}</small>`:''}</span><button class="alt" data-do="ret" data-v="${esc(b.id)}" data-pid="${esc(l.pid)}" aria-label="${BT[side].btn}: ${esc(l.name)}">${BT[side].btn}</button>${side==='in'?lpRow(b,l,left):''}</div>`).join('')||(old.bor?'':`<div class="none">${side==='in'?'Wala tayong dapat isauli.':'Walang nakahiram sa atin.'}</div>`)}${oldNote('bor')}</div>
  <div class="foot"><button class="go wide" data-do="loan">+ ${BT[side].add}</button></div></div>`;
A.lp=(id,b)=>show('lp',id,{pid:b.dataset.pid});
V.lp=(id,x)=>{
  const b=(BOR||[]).find(y=>y.id===id),l=b?.lines.find(y=>y.pid===x.pid);if(!l)return'';const at=lentAt(b,l.pid);
  return `<div class="shade b" data-do="back"><div class="sheet" role="dialog" aria-modal="true" aria-label="Puhunan sa hiniraman"><h2>Puhunan sa hiniraman</h2><p class="gap">${esc(P[l.pid]?.name||l.name)}<br>${esc(b.partner)}, ${leftOf(b,l)} ang hindi pa naisasauli</p><label class="f">Magkano bawat isa? Sa atin: ${rate(basePrice(P[l.pid]||{}))}<input id="lp" inputmode="decimal" value="${at?pr(at):''}" placeholder="0.00"></label><div class="err" id="lpErr" role="alert"></div><div class="acts"><button class="go" data-do="saveLp">I-save ang puhunan</button><button class="link" data-do="back">Huwag muna</button></div></div></div>`;
};
A.saveLp=()=>{
  const x=lastView(),b=(BOR||[]).find(y=>y.id===x.a),l=b?.lines.find(y=>y.pid===x.pid),price=fine($('#lp').value);
  if(!l||!(leftOf(b,l)>0))return tell('#lpErr','Naisauli na ang lahat nito.');
  if(!(price>0)){tell('#lpErr','Maglagay ng halagang higit sa ₱0.');return $('#lp').focus()}
  if(busy)return;lock(true);if(price!==lentAt(b,l.pid))post(buildLenderPrice({b,l,price}));toast(navigator.onLine?'Na-save na ang puhunan':'Naka-save sa phone ang puhunan');back();
};
A.ret=(id,b)=>show('ret',id,{pid:b.dataset.pid});
V.ret=(id,x)=>{
  const b=(BOR||[]).find(y=>y.id===id),l=b?.lines.find(y=>y.pid===x.pid);if(!l)return'';const left=leftOf(b,l);
  return `<div class="shade b" data-do="back"><div class="sheet" role="dialog" aria-modal="true" aria-label="Pagsauli"><h2>${BT[b.dir].did}</h2><p class="gap">${esc(P[l.pid]?.name||l.name)}<br>${esc(b.partner)}, ${left} ang hindi pa naisasauli</p><div class="f">Ilan ang isinauli?<div class="step many"><button data-do="rq" data-v="-1" aria-label="Bawasan">−</button><input id="rq" inputmode="${decOk(unitOf(l.pid))?'decimal':'numeric'}" value="${left}" aria-label="Ilan ang isinauli"><button data-do="rq" data-v="1" aria-label="Dagdagan">+</button></div></div><div class="err" id="rqErr" role="alert">${navigator.onLine?'':NET}</div><div class="acts"><button class="go" data-do="saveRet">I-save ang pagsauli</button><button class="link" data-do="back">Huwag muna</button></div></div></div>`;
};
A.rq=d=>{$('#rq').value=r3(Math.max(1,(qtyOf($('#rq').value,'kg')||0)+Number(d)))};
A.saveRet=async()=>{
  if(busy)return;const x=lastView(),q=$('#rq').value.trim()?Number($('#rq').value):NaN,no=(b,l)=>checkReturn({dir:b.dir,left:l?leftOf(b,l):0,stock:stk(x.pid),unit:unitOf(x.pid)},q),seen=BOR.find(b=>b.id===x.a);
  if(!navigator.onLine)return tell('#rqErr',NET);
  const early=seen&&no(seen,seen.lines.find(l=>l.pid===x.pid));if(early)return tell('#rqErr',early);
  lock(true);let b;
  try{const [s]=await Promise.all([soon(fs.doc('borrows/'+x.a).get({source:'server'})),freshProducts([x.pid])]);b={id:s.id,...s.data()}}
  catch(e){if(lastView()!==x)return;lock(false);return tell('#rqErr',e.code==='unavailable'?NET:why(e))}
  if(lastView()!==x)return;
  const l=b.lines?.find(y=>y.pid===x.pid),late=l?no(b,l):'Naisauli na ang lahat nito.';if(late){lock(false);return tell('#rqErr',late)}
  post(buildSettle({b,l,kind:'item',q,price:0,date:today(),mode:'',list:BOR||[]}));toast('Na-save na ang pagsauli');back();
};

/* ---------- bell: selling price changes, only while the app is open ---------- */
let UPS=[],newBefore=0;
const upsKey=()=>'m.ups.'+me.uid,readAt=()=>Number(localStorage['m.read.'+me.uid]||0),upText=u=>`${u.new>u.old?'Tumaas':'Bumaba'} ang presyo ng ${P[u.pid]?.name||'isang item'}.`;
const when=t=>{const d=new Date(t),day=x=>x.toLocaleDateString('en-CA',{timeZone:'Asia/Manila'}),k=day(d),time=d.toLocaleTimeString('en-US',{hour:'numeric',minute:'2-digit',timeZone:'Asia/Manila'});return(k===today()?'Ngayon':k===day(new Date(Date.now()-864e5))?'Kahapon':nice(k))+', '+time};
function watchPrices(){
  try{UPS=JSON.parse(localStorage[upsKey()]||'[]')}catch(e){}
  const from=UPS.length?UPS[0].at+1:Date.now()-7*864e5;let ready=false;
  C('priceHistory').where('type','==','SELLING').where('at','>',new Date(from)).orderBy('at','desc').limit(20).onSnapshot(s=>{
    const got=s.docs.filter(d=>!d.metadata.hasPendingWrites).map(d=>{const u=d.data();return{id:d.id,pid:u.pid,old:u.old||0,new:u.new||0,reason:u.reason||'',src:u.src||'',by:u.by,byName:u.byName||'',at:u.at.toMillis()}}),known=new Set(UPS.map(u=>u.id)),fresh=got.filter(u=>!known.has(u.id)&&u.by!==me.uid);
    UPS=mergeUpdates(UPS,got);try{localStorage[upsKey()]=JSON.stringify(UPS)}catch(e){}
    if(ready&&fresh.length)toast(upText(fresh[0]),4000);if(!s.metadata.fromCache)ready=true;live();
  },()=>{});
}
const bell=()=>{const n=unread(UPS,readAt(),me.uid);return `<button class="bell" data-do="ups" aria-label="Mga update, ${n} bago">${ic(I.bell)}${n?`<i>${n}</i>`:''}</button>`};
A.ups=()=>{newBefore=readAt();if(UPS.length)localStorage['m.read.'+me.uid]=UPS[0].at;show('ups')};
V.ups=()=>`<div class="scr n">${topBar('Mga update')}<div class="res" data-scroll="ups">${UPS.map(u=>`<button class="up ${u.at>newBefore&&u.by!==me.uid?'nu':''}" data-do="item" data-v="${esc(u.pid)}"><b>${esc(upText(u))}</b><span>${peso(u.old)} naging <strong>${peso(u.new)}</strong></span>${u.reason?`<span>Reason: ${esc(u.reason)}</span>`:u.src==='Restock'?'<span>Galing sa restock</span>':''}<small>${when(u.at)}, ${esc(u.byName)}</small></button>`).join('')||'<div class="none">Dito lalabas ang mga pagbabago sa presyo.</div>'}</div></div>`;
navigator.serviceWorker?.register('sw.js').catch(()=>{});
