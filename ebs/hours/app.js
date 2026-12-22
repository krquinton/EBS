/* ---------- EBS - Staff Hours: hours each day, and requests for money. No pay is ever loaded here. ---------- */
const app=$('#app'),ic=d=>`<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${d}"/></svg>`,say=(message,title='Paalala')=>showDialog({title,message});
const why=e=>e?.code==='permission-denied'?'Walang permission ang account na ito, o nabago na ito ng Admin.':e?.message||'Hindi alam ang dahilan.';
const NOW=()=>weekOf(today()),dayNow=()=>Math.min(5,(new Date(Date.parse(today())).getUTCDay()+6)%7);
let page='hrs',mode='day',WEEK=NOW(),day=dayNow(),form=false,kind='CA',drafts={},waits={},TEAM=[],REQS=[],SHEET=null,stopWeek=null,stale=false,loadErr='';

/* ---------- sign in ---------- */
function gate(html){app.innerHTML=`<div class="gate"><h1>EBS - Staff Hours</h1>${html}</div>`}
function signIn(msg=''){
  gate(`<p>Gamitin ang account mo sa EBS.</p><form id="in"><label class="f">Email<input id="em" type="email" autocomplete="username" required></label><label class="f">Password<input id="pw" type="password" autocomplete="current-password" required></label><div class="err" id="inErr" role="alert">${esc(msg)}</div><button class="go" id="inGo">Mag-sign in</button></form><button class="alt" id="inG">Mag-sign in gamit ang Google (Admin)</button>`);
  const bad=x=>$('#inErr').textContent=x.code==='auth/network-request-failed'?'Walang internet. Subukan ulit.':x.code==='auth/too-many-requests'?'Masyadong maraming subok. Subukan ulit mamaya.':/popup/.test(x.code)?'Hindi natuloy ang Google sign-in. Subukan ulit.':'Mali ang email o password.';
  $('#in').onsubmit=async e=>{e.preventDefault();$('#inGo').disabled=true;$('#inErr').textContent='';delete sessionStorage.m;try{await auth.signInWithEmailAndPassword($('#em').value.trim(),$('#pw').value)}catch(x){bad(x);$('#inGo').disabled=false}};
  $('#inG').onclick=()=>{$('#inErr').textContent='';delete sessionStorage.m;auth.signInWithPopup(new firebase.auth.GoogleAuthProvider()).catch(bad)};
}
const refuse=m=>{sessionStorage.m=m;auth.signOut().then(()=>location.reload())};
// Only a clear answer from the server signs the user out. With no signal, the saved profile is used.
const noNet=()=>{if(me)return;gate('<p>Walang internet. Subukan ulit.</p><button class="go" onclick="location.reload()">Subukan ulit</button>')};
auth.onAuthStateChanged(u=>{
  if(!u){me=null;return signIn(sessionStorage.m)}
  fs.doc('users/'+u.uid).onSnapshot({includeMetadataChanges:true},s=>{
    const d=s.data(),old=s.metadata.fromCache;
    if(!d||!d.active)return old?noNet():refuse(d?'Naka-disable ang account na ito. Sabihin sa Admin.':'Wala pang access ang account na ito. Sabihin sa Admin.');
    const before=me&&JSON.stringify(me);me={uid:u.uid,...d};if(before===JSON.stringify(me))return;
    if(!can('hours','request')){gate(`<p>Wala pang access dito ang account ni ${esc(me.name)}. Pa-check sa Superadmin ang "Enter work hours" o "Request a cash advance or expense" sa Users.</p><button class="alt" onclick="signOff()">Mag-sign out</button>`);return}
    started?draw():start();
  },noNet);
});
async function signOff(){
  const n=outbox().filter(x=>x.uid===me.uid).length;
  if(await showDialog({title:'Mag-sign out?',message:n?`May ${n} na hindi pa na-sync. Mapapadala lang ito kapag nag-sign in ka ulit sa phone na ito.`:me.name,kind:'confirm',confirmText:'Mag-sign out',cancelText:'Huwag muna'}))auth.signOut().then(()=>location.reload());
}

/* ---------- start ---------- */
const keep=(k,v)=>{try{localStorage[`h.${k}.${me.uid}`]=JSON.stringify(v)}catch(e){}},kept=k=>{try{return JSON.parse(localStorage[`h.${k}.${me.uid}`]||'{}')}catch(e){return{}}};
function start(){
  started=true;drafts=kept('draft');waits=kept('wait');if(!can('hours'))page='req';
  C('employees').where('active','==',true).onSnapshot(s=>{TEAM=s.docs.map(d=>({id:d.id,...d.data()})).sort((a,b)=>a.name.localeCompare(b.name));live()},e=>{loadErr=why(e);live()});
  if(can('hours'))watchWeek();
  if(can('request'))C('cashRequests').where('by','==',me.uid).orderBy('at','desc').limit(20).onSnapshot({includeMetadataChanges:true},s=>{REQS=s.docs.map(d=>({id:d.id,...d.data(),wait:d.metadata.hasPendingWrites}));live()},e=>{loadErr=why(e);live()});
  draw();sync();
}
function watchWeek(){
  stopWeek?.();SHEET=null;
  stopWeek=fs.doc('timesheets/'+WEEK).onSnapshot({includeMetadataChanges:true},s=>{SHEET={data:s.exists?s.data():null,cached:s.metadata.fromCache,wait:s.metadata.hasPendingWrites};live()},e=>{loadErr=why(e);live()});
}
async function sync(){ // saves the server rejected after the app was closed would otherwise vanish silently
  if(!navigator.onLine)return;const lost=await checkOutbox();
  try{
    await fs.waitForPendingWrites();
    for(const w of Object.keys(waits)){
      const {id,label}=waits[w],d=(await fs.doc('timesheets/'+w).get({source:'server'})).data();if(waits[w]?.id!==id)continue;
      if(d?.open===false&&d.saves?.[me.uid]!==id)lost.push(label);delete waits[w];keep('wait',waits);
    }
  }catch(e){}
  if(lost.length)say(`Hindi natanggap ng server: ${lost.join(', ')}. Baka bayad na ang linggo. Sabihin sa Admin.`,'Hindi na-save');
}
const net=()=>{if(me&&started)live();sync()};addEventListener('online',()=>me&&started&&net());addEventListener('offline',()=>me&&started&&live());
// New data arrived. A redraw would drop what is being typed, so it waits until the box is left.
const typing=()=>form||document.activeElement?.matches('#app input');
function live(){if(!started||!me)return;if(typing())stale=true;else draw()}
app.addEventListener('focusout',()=>setTimeout(()=>{if(stale&&!typing())draw()},60));
addEventListener('popstate',()=>{if(form){form=false;draw()}});

/* ---------- screen ---------- */
function draw(){
  stale=false;const top=$('.body')?.scrollTop||0,n=REQS.filter(q=>q.status==='pending').length,on=navigator.onLine;
  app.innerHTML=`<header class="top"><h1>${page==='hrs'?'Oras ng trabaho':'Request ng pera'}<small>${page==='hrs'?'Lunes hanggang Sabado':'Kailangan ng approval ng Admin'}</small></h1><button onclick="signOff()" aria-label="${esc(me.name)}, mag-sign out">${esc(me.name)}<small class="${on?'':'off'}">${on?'Online':'Offline'}</small></button></header>${page==='hrs'?hrsView():reqView()}
  ${can('hours')&&can('request')?`<nav class="nav"><button ${page==='hrs'?'aria-current="page"':''} onclick="goPage('hrs')">${ic('M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM12 7v5l3 2')}Oras</button><button ${page==='req'?'aria-current="page"':''} onclick="goPage('req')">${ic('M3 6h18v12H3zM12 9.5a2.5 2.5 0 1 0 0 5 2.5 2.5 0 0 0 0-5zM6.5 12h.1M17.5 12h.1')}Request${n?` <i>${n}</i>`:''}</button></nav>`:''}${form?reqForm():''}`;
  if($('.body'))$('.body').scrollTop=top;
}
const goPage=p=>{page=p;draw();$('.body').scrollTop=0};

/* ---------- hours ---------- */
const usual=usualHours,val=(d,e)=>drafts[WEEK]?.[d]?.[e.id]??SHEET?.data?.hrs?.[e.id]?.[d]??usual(e);
const setH=(d,id,v)=>{((drafts[WEEK]??={})[d]??={})[id]=v;keep('draft',drafts)},numOf=x=>x.value.trim()===''?NaN:Number(x.value),sumH=e=>total(DAYS6,d=>val(DAYS6.indexOf(d),e)||0);
const hint=h=>!okHours(h)?'<small class="z">0 hanggang 16, kada kalahating oras</small>':h===0?'<small class="z">Walang pasok</small>':h>8?`<small class="o">${h-8} oras lampas sa 8</small>`:h<8?'<small class="o">Kulang sa 8 oras</small>':'<small>Buong araw</small>';
function goWeek(n){const w=addDay(WEEK,n);if(w>NOW())return;WEEK=w;day=w===NOW()?dayNow():0;watchWeek();draw()}
function hrsView(){
  const now=NOW(),sh=SHEET?.data,paid=sh?.open===false,unsure=SHEET?.cached&&!sh,no=paid||!SHEET||(unsure&&WEEK!==now),dis=no?'disabled':'';
  const body=loadErr?`<p class="msg" role="alert">Hindi ma-load: ${esc(loadErr)}</p>`:!TEAM.length?'<p class="msg">Wala pang empleyado. Idagdag muna sila sa Employees sa desktop.</p>':!SHEET?'<p class="msg">Kinukuha ang oras…</p>':
    `${paid?'<p class="msg g">Bayad na ang linggong ito. Hindi na mababago ang oras.</p>':unsure?`<p class="msg">${WEEK===now?'Walang internet. Hindi pa makita kung may naka-save nang oras ngayong linggo.':'Kailangan ng internet para mabuksan ang linggong ito.'}</p>`:''}`+
    (mode==='day'?`${no?'':`<div class="quick"><button onclick="fill(()=>0)">Walang pasok lahat</button><button onclick="fill(usual)">Ibalik sa 8 oras</button></div>`}${TEAM.map(e=>{const h=val(day,e);return `<div class="row"><span><b>${esc(e.name)}</b><i id="n_${e.id}">${hint(h)}</i></span><div class="step"><button ${dis} aria-label="Bawasan, ${esc(e.name)}" onclick="bump('${e.id}',-.5)">−</button><input id="h_${e.id}" inputmode="decimal" aria-label="Oras, ${esc(e.name)}" value="${h}" ${dis} onfocus="this.select()" oninput="typed('${e.id}',this)"><button ${dis} aria-label="Dagdagan, ${esc(e.name)}" onclick="bump('${e.id}',.5)">+</button></div></div>`}).join('')}`
    :TEAM.map(e=>`<div class="wk"><header><b>${esc(e.name)}</b><b id="t_${e.id}">${sumH(e)} oras</b></header><div>${DAYS6.map((d,i)=>`<label>${d}<input inputmode="decimal" aria-label="${d}, ${esc(e.name)}" value="${val(i,e)}" ${dis} onfocus="this.select()" oninput="typedW('${e.id}',${i},this)"></label>`).join('')}</div></div>`).join(''));
  const st=i=>drafts[WEEK]?.[i]&&!paid?['','Hindi pa saved']:sh?.saved?.[i]?SHEET.wait?['wait','Hintay net']:['ok','Saved']:['','Wala pa'];
  return `<div class="wn"><button aria-label="Nakaraang linggo" onclick="goWeek(-7)">${ic('M15 5l-7 7 7 7')}</button><b>${weekName(WEEK)}<small>${paid?'Bayad na':WEEK===now?'Ngayong linggo':'Nakaraan, hindi pa bayad'}</small></b><button aria-label="Susunod na linggo" ${WEEK===now?'disabled':''} onclick="goWeek(7)">${ic('M9 5l7 7-7 7')}</button></div>
  <div class="seg"><button aria-pressed="${mode==='day'}" onclick="mode='day';draw()">Kada araw</button><button aria-pressed="${mode==='week'}" onclick="mode='week';draw()">Buong linggo</button></div>${mode==='day'?`<div class="dys">${DAYS6.map((d,i)=>{const [k,t]=st(i);return `<button class="${k}" aria-pressed="${day===i}" onclick="day=${i};draw()">${d}<small>${t}</small></button>`}).join('')}</div>`:''}
  <div class="body">${body}</div>${no||!TEAM.length?'':`<div class="foot"><button class="go" onclick="saveHrs()">${mode==='day'?`I-save ang ${DAYS6[day]}, ${shortDay(addDay(WEEK,day-5))}`:'I-save ang buong linggo'}</button></div>`}`;
}
const fill=f=>{TEAM.forEach(e=>setH(day,e.id,f(e)));draw()};
function bump(id,n){const e=TEAM.find(x=>x.id===id),h=Math.min(16,Math.max(0,(val(day,e)||0)+n));setH(day,id,h);$('#h_'+id).value=h;$('#h_'+id).setAttribute('aria-invalid',!okHours(h));$('#n_'+id).innerHTML=hint(h)}
function typed(id,x){const h=numOf(x);setH(day,id,h);x.setAttribute('aria-invalid',!okHours(h));$('#n_'+id).innerHTML=hint(h)}
function typedW(id,d,x){const h=numOf(x);setH(d,id,h);x.setAttribute('aria-invalid',!okHours(h));$('#t_'+id).textContent=sumH(TEAM.find(e=>e.id===id))+' oras'}
function saveHrs(){
  const week=WEEK,days=mode==='day'?[day]:DAYS6.map((_,i)=>i),vals=Object.fromEntries(TEAM.map(e=>[e.id,Object.fromEntries(days.map(d=>[d,val(d,e)]))]));
  if(Object.values(vals).some(h=>Object.values(h).some(x=>!okHours(x))))return toast('May maling oras. 0 hanggang 16 lang, kada kalahati.');
  const bt=fs.batch(),id=uuid(),label=`oras ng ${weekName(week)}${mode==='day'?', '+DAYS6[day]:''}`;buildHours(bt,week,SHEET.data,TEAM,vals,days,id);
  waits[week]={id,label};keep('wait',waits);const typedHours=Object.fromEntries(days.map(d=>[d,drafts[week]?.[d]]));days.forEach(d=>delete drafts[week]?.[d]);keep('draft',drafts);
  const done=()=>{if(waits[week]?.id===id){delete waits[week];keep('wait',waits)}};
  queue(bt,{col:'timesheets',id:week,label:'Hours, '+weekName(week)}).then(done,e=>{done();days.forEach(d=>{if(typedHours[d])(drafts[week]??={})[d]??=typedHours[d]});keep('draft',drafts);live();say(`Hindi na-save ang ${label}. ${why(e)} Baka bayad na ang linggo.`,'Hindi na-save')});
  toast(navigator.onLine?`Na-save ang ${mode==='day'?DAYS6[day]:'buong linggo'}.`:'Naka-save sa phone. Ipapadala kapag may internet.');draw();
}

/* ---------- requests: cash advance or expense, approved by an Admin on the desktop ---------- */
const ST={pending:['o','Hinihintay ang Admin'],approved:['ok','Approved'],rejected:['z','Hindi inaprubahan'],cancelled:['','Binawi']};
const when=t=>t?.toDate?t.toDate().toLocaleString('en-US',{timeZone:'Asia/Manila',month:'short',day:'numeric',hour:'numeric',minute:'2-digit'}):'Hindi pa naipapadala';
const reqView=()=>`<div class="body"><h2 class="s">Mga request ko</h2>${loadErr?`<p class="msg" role="alert">Hindi ma-load: ${esc(loadErr)}</p>`:''}${REQS.map(q=>`<div class="row"><span><b>${esc(q.type==='CA'?'Cash advance, '+q.name:q.cat)}</b><small>${esc(q.note||'Walang dahilan')}</small><small>${when(q.at)}</small><small class="${ST[q.status][0]}">${q.wait?'Hinihintay ang internet':ST[q.status][1]}${q.status==='approved'&&q.ok<q.amount?', '+peso(q.ok)+' lang':''}${q.why?': '+esc(q.why):''}</small></span><div class="amt">${peso(q.amount)}${q.status==='pending'?`<button class="un" onclick="takeBack('${q.id}')">Bawiin</button>`:''}</div></div>`).join('')||'<p class="msg g">Wala ka pang request.</p>'}</div><div class="foot"><button class="go" onclick="openForm()">Mag-request ng pera</button></div>`;
const reqForm=()=>`<div class="shade"><form class="sheet" role="dialog" aria-modal="true" aria-label="Mag-request ng pera" onsubmit="sendReq(event)"><h2>Mag-request ng pera</h2><div class="seg"><button type="button" aria-pressed="${kind==='CA'}" onclick="kind='CA';draw()">Cash advance</button><button type="button" aria-pressed="${kind==='EXP'}" onclick="kind='EXP';draw()">Gastos</button></div>
  ${kind==='CA'?`<label class="f">Empleyado<select id="cE" required onchange="$('#cW').hidden=!TEAM.find(e=>e.id===this.value)?.saving"><option value="">Pumili</option>${TEAM.map(e=>`<option value="${e.id}">${esc(e.name)}</option>`).join('')}</select></label><p class="msg" id="cW" hidden>May naipong sahod siya. Puwedeng iyon muna ang kunin, sabihan ang Admin. Puwede ring ituloy ang request.</p>`:`<label class="f">Para saan<select id="cE" required><option value="">Pumili</option>${CATS.map(c=>`<option>${c}</option>`).join('')}</select></label>`}
  <label class="f">Halaga<input id="cA" type="number" min="1" step="0.01" inputmode="decimal" required></label><label class="f">${kind==='CA'?'Dahilan (optional)':'Detalye'}<input id="cN" ${kind==='CA'?'':'required'}></label><button class="go">Ipadala sa Admin</button><button type="button" class="alt" onclick="history.back()">Isara</button></form></div>`;
function openForm(){form=true;history.pushState({form:1},'');draw();$('#cE').focus()}
function sendReq(ev){
  ev.preventDefault();if(!form)return;const v=$('#cE').value,amount=toC($('#cA').value),note=$('#cN').value.trim(),e=TEAM.find(x=>x.id===v);if(!(amount>0)||(kind==='CA'&&!e))return;if(kind==='EXP'&&!note)return toast('Isulat kung para saan.');
  const r=nid('cashRequests'),bt=fs.batch(),label=`${kind==='CA'?'Cash advance, '+e.name:v}, ${peso(amount)}`;
  bt.set(r,{type:kind,...(kind==='CA'?{emp:v,name:e.name,cat:'Cash advance'}:{cat:v}),amount,note,status:'pending',by:me.uid,byName:me.name,at:TS});
  queue(bt,{col:'cashRequests',id:r.id,label}).catch(x=>say(`Hindi naipadala: ${label}. ${why(x)}`,'Hindi naipadala'));
  form=false;history.back();draw();toast(navigator.onLine?'Naipadala. Hintayin ang approval bago magbigay ng pera.':'Naka-save sa phone. Ipapadala kapag may internet.',4000);
}
async function takeBack(id){
  const q=REQS.find(x=>x.id===id);if(!q||!await showDialog({title:'Bawiin ang request?',message:peso(q.amount),kind:'confirm',confirmText:'Bawiin',cancelText:'Huwag muna'}))return;
  const bt=fs.batch();bt.update(fs.doc('cashRequests/'+id),{status:'cancelled'});queue(bt).catch(()=>say('Nasagot na ito ng Admin.'));toast('Binawi ang request.');
}
if(history.state?.form)history.replaceState(null,'');
navigator.serviceWorker?.register('sw.js').catch(()=>{});
