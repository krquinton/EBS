/* ---------- cash on hand, requests, expenses and closing the day (look: mockups/payroll.html) ---------- */
let CASH=null,REQ={},BELL=false,RANGE='week',SPENDING=false;
const hrModal=(html,wide)=>{$('#md').innerHTML=`<div class="mbox hrp ${wide?'':'sm'}" role="dialog" aria-modal="true">${html}</div>`;$('#md').classList.add('on');$('#md input,#md select,#md button')?.focus()};
const hrEnd=(label,cancel='Cancel')=>`<div class="end"><button type="button" onclick="closeM()">${cancel}</button><button class="p">${label}</button></div>`;

// Listeners stay on for the session, so cash on hand costs one load and then 1 read per change.
function watchCash(){
  const day=today();if(CASH?.day===day&&!CASH.error)return;
  CASH?.stop();let parts=[];const c=CASH={day,from:'',data:{},fresh:{},modes:{},error:''};
  const on=(k,q,after)=>{c.fresh[k]=false;return q.onSnapshot({includeMetadataChanges:true},s=>{c.data[k]=s.docs.map(d=>({id:d.id,...d.data()}));if(!s.metadata.fromCache)c.fresh[k]=true;after?.();cashMoved(c)},e=>{c.error=e.message;cashMoved(c)})};
  const days=on('days',C('cashDays').orderBy('date','desc').limit(2),()=>{
    if(!c.fresh.days)return; // the saved copy may miss a closing, and then everything since would be wrong
    const last=c.data.days.find(d=>d.date<day),from=last?addDay(last.date,1):day;if(from===c.from)return;
    c.from=from;parts.forEach(f=>f());const range=n=>C(n).where('date','>=',from).where('date','<=',day);
    parts=[on('sales',range('sales')),on('payments',C('payments').where('at','>=',new Date(Date.parse(from)-288e5))),on('expenses',range('expenses')),on('returns',range('returns'),()=>{
      // returns saved before this page existed do not say how the sale was paid
      for(const r of c.data.returns)if(!r.mode&&!(r.sale in c.modes)){c.modes[r.sale]=null;fs.doc('sales/'+r.sale).get().then(d=>c.modes[r.sale]=d.data()?.mode||'?',()=>c.modes[r.sale]='?').then(()=>cashMoved(c))}
    })];
  });
  c.stop=()=>{days();parts.forEach(f=>f())};
}
function cashMoved(c){if(c!==CASH)return;if(cur==='analytics'){if(!$('#md').classList.contains('on'))render()}else if(cur==='daily'||cur==='expenses')soft()}
// null while loading. shut = today's closing, if there is one.
function cashNowOr(){
  const c=CASH;if(!c||c.error||!['days','sales','payments','returns','expenses'].every(k=>c.fresh[k])||Object.values(c.modes).includes(null))return null;
  const last=c.data.days.find(d=>d.date<c.day),shut=c.data.days.find(d=>d.date===c.day),r=cashNow({...c.data,day:c.day,last,returns:c.data.returns.map(x=>({...x,mode:x.mode||c.modes[x.sale]}))});
  return{...r,last,shut,left:shut?shut.count:r.now};
}
async function needCash(){ // before any window that moves cash
  if(!navigator.onLine){uiAlert('This needs an internet connection.');return false}
  watchCash();for(let i=0;i<100&&!cashNowOr()&&!CASH.error;i++)await new Promise(r=>setTimeout(r,100));
  const c=cashNowOr();if(!c){uiAlert('Cash on hand could not be loaded. '+(CASH.error||'Check the internet connection, then try again.'));return false}
  if(c.shut){uiAlert('Today is already closed. Reopen it in Daily Sales first.');return false}
  return true;
}
// Everything that moves cash is one transaction: all of it is saved, or none. news = ids of the expenses it adds.
// drawer = false for money that never touches the drawer, so a closed day does not matter.
const dayOpen=async t=>{if((await t.get(fs.doc('cashDays/'+today()))).exists)throw Error('Today is already closed. Reopen it in Daily Sales first.')};
async function spendTx(done,news,fn,drawer=true){
  if(SPENDING)return false;if(!navigator.onLine){uiAlert('This needs an internet connection.');return false}
  SPENDING=true;toast('Saving…',20000);
  try{
    await fs.runTransaction(async t=>{
      if(drawer)await dayOpen(t);
      for(const id of news)if((await t.get(fs.doc('expenses/'+id))).exists)throw Error('This was already saved.'); // the first try worked but its answer was lost
      await fn(t);
    });
    toast(done);closeM();return true;
  }catch(e){toast('Not saved.');uiAlert(e.code==='permission-denied'?"Not saved. Something changed on another device, this account does not have permission, or this computer's date is wrong. Check the page, then try again.":'Not saved. '+e.message);return false}
  finally{SPENDING=false}
}
const putExpense=(t,id,{cat,note,amount,fromSales,src,...more})=>{if(amount)t.set(fs.doc('expenses/'+id),{date:today(),cat,note:note||'',amount,fromSales,src,...more,undone:false,...stamp()})};
function putAdvance(t,id,{emp,name,note,askedBy},amount,fromSales){
  t.set(fs.doc('cashAdvances/'+id),{emp,name,date:today(),amount,left:amount,open:true,undone:false,note:note||'',askedBy:askedBy||'',...stamp()});
  putExpense(t,id,{cat:'Cash advance',note:name+(note?', '+note:''),amount,fromSales,src:'advance'});
}
// Cancelling never deletes: it adds an opposite entry dated today, because that is when the cash comes back. o = the expense, already read in t.
function putReverse(t,o){
  if(!o.exists)return;const x=o.data();if(x.undone)throw Error('This was already cancelled.');
  t.update(o.ref,{undone:true});t.set(fs.doc(`expenses/${o.id}_x`),{date:today(),cat:x.cat,note:'Cancelled: '+(x.note||x.cat),amount:-x.amount,fromSales:-x.fromSales,src:x.src,rev:o.id,undone:true,...stamp()});
}

/* ---------- where the money comes from ---------- */
const canTake=sum=>Math.max(0,Math.min(cashNowOr()?.now||0,sum));
const fundBox=sum=>`<h4>Where the money comes from</h4><div class="f"><label>Daily sales cash<input id="fS" type="number" min="0" step="0.01" inputmode="decimal" value="${pe(canTake(sum))}" data-t="${sum}" oninput="fundOther()"></label><label>Other cash<output id="fO">${peso(sum-canTake(sum))}</output></label></div><p class="sub">Cash on hand now: ${peso(cashNowOr()?.now||0)}. "Other cash" is money that did not come from the drawer.</p>`;
function fundSync(sum){const x=$('#fS');x.dataset.t=sum||0;x.value=pe(canTake(sum||0));fundOther()}
const fundOther=()=>{const x=$('#fS');$('#fO').value=peso(x.dataset.t-toC(x.value))};
function fundRead(sum){
  const c=toC($('#fS').value),now=Math.max(0,cashNowOr()?.now||0);
  if(!(c>=0&&c<=sum)){uiAlert('Daily sales cash cannot be more than the amount.');return null}
  if(c>now){uiAlert(`Only ${peso(now)} is on hand.`);return null}return c;
}

/* ---------- bell and requests ---------- */
function startBell(){
  if(!can('expenses'))return;$('#bell').hidden=false;let first=true;drawBell();
  C('cashRequests').where('status','==','pending').onSnapshot(s=>{
    const fresh=s.docChanges().filter(x=>x.type==='added'&&!REQ[x.doc.id]);REQ=Object.fromEntries(s.docs.map(d=>[d.id,{id:d.id,...d.data()}]));
    if(!first&&fresh.length)toast('New request: '+reqName(REQ[fresh[0].doc.id])+', '+peso(REQ[fresh[0].doc.id].amount),5000);first=false;drawBell();if(cur==='expenses')soft();
  },()=>{});
}
const waiting=()=>Object.values(REQ).sort((a,b)=>(a.at?.toMillis?.()||9e15)-(b.at?.toMillis?.()||9e15)),reqName=q=>q.type==='CA'?'Cash advance, '+q.name:q.cat;
const reqRow=q=>`<div class="rq"><div><span><b>${esc(reqName(q))}</b><span class="sub">${esc(q.note||'No reason given')}</span><span class="sub">${esc(q.byName)}, ${fmt(q.at)}</span></span><b>${peso(q.amount)}</b></div><div class="acts"><button class="p" onclick="askApprove('${q.id}')">Review</button><button onclick="askReject('${q.id}')">Reject</button></div></div>`;
function drawBell(){
  const n=waiting().length;$('#bell').innerHTML=`<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M18 9a6 6 0 0 0-12 0c0 6-2 7-2 8h16c0-1-2-2-2-8M10 20.5h4"/></svg>${n?`<i>${n}</i>`:''}`;
  $('#bell').setAttribute('aria-label',`Requests waiting: ${n}`);$('#bell').setAttribute('aria-expanded',BELL);
  $('#panel').hidden=!BELL;$('#panel').innerHTML=`<h3>Waiting for approval</h3>${waiting().map(reqRow).join('')||'<p class="sub">Nothing is waiting.</p>'}`;
}
const setBell=on=>{BELL=on;drawBell()};
addEventListener('click',e=>{if(BELL&&!e.target.closest('#panel,#bell'))setBell(false)});
addEventListener('keydown',e=>{if(BELL&&e.key==='Escape'){setBell(false);$('#bell').focus()}});
async function askApprove(id){
  setBell(false);if(!await needCash())return;const q=REQ[id];if(!q)return toast('This request was already answered.');let owed='';
  if(q.type==='CA')try{
    const [a,p]=await Promise.all([C('cashAdvances').where('open','==',true).get(),can('payroll')?fs.doc('employeePay/'+q.emp).get():null]);
    owed=`<div class="note lo">Unpaid cash advance: <b>${peso(total(a.docs.map(d=>d.data()).filter(x=>x.emp===q.emp),x=>x.left))}</b>.${p?` Saved pay (Ipon): <b>${peso(p.data()?.ipon||0)}</b>.`:''}</div>`;
  }catch(e){return uiAlert('Unable to load the employee balances: '+e.message)}
  hrModal(`<h3>${esc(reqName(q))}</h3><p>${esc(q.byName)} asked for <b>${peso(q.amount)}</b>${q.note?': '+esc(q.note):''}.</p>${owed}<form onsubmit="approveReq(event,'${id}')"><div class="f"><label>Amount to approve<input id="qA" type="number" min="0.01" max="${pe(q.amount)}" step="0.01" inputmode="decimal" required value="${pe(q.amount)}" oninput="fundSync(toC(this.value))"></label></div>${fundBox(q.amount)}<div class="end"><button type="button" onclick="closeM()">Cancel</button><button type="button" onclick="askReject('${id}')">Reject</button><button class="p">Approve and give cash</button></div></form>`);
}
async function approveReq(ev,id){
  ev.preventDefault();const c=toC($('#qA').value),from=fundRead(c);if(from===null||!(c>0))return;
  await spendTx('Approved. Recorded in Expenses.',[id],async t=>{
    const r=fs.doc('cashRequests/'+id),q=(await t.get(r)).data();if(q?.status!=='pending')throw Error('This request was already answered.');if(c>q.amount)throw Error('The amount is more than what was asked for.');
    if(q.type==='CA')putAdvance(t,id,{emp:q.emp,name:q.name,note:q.note,askedBy:q.byName},c,from);else putExpense(t,id,{cat:q.cat,note:q.note,amount:c,fromSales:from,src:'request'});
    t.update(r,{status:'approved',ok:c,ansByName:me.name,ansAt:TS});aud(t,'REQUEST_APPROVE','cashRequests',id,{amount:q.amount,by:q.byName},{for:reqName(q),amount:c,fromSales:from},'');
  });
}
function askReject(id){const q=REQ[id];setBell(false);if(q)hrModal(`<h3>Reject this request?</h3><p>${esc(reqName(q))}, ${peso(q.amount)}. ${esc(q.byName)} will see your reason on the phone.</p><form onsubmit="rejectCash(event,'${id}')"><div class="f"><label>Reason<input id="qR" required></label></div>${hrEnd('Reject request')}</form>`)}
async function rejectCash(ev,id){
  ev.preventDefault();const q=REQ[id],why=$('#qR').value.trim();if(!why)return uiAlert('A reason is required.');if(!q){closeM();return toast('This request was already answered.')}
  const bt=fs.batch();bt.update(fs.doc('cashRequests/'+id),{status:'rejected',why,ansByName:me.name,ansAt:TS});aud(bt,'REQUEST_REJECT','cashRequests',id,{for:reqName(q),amount:q.amount,by:q.byName},null,why);
  if(await send(bt,'Request rejected.'))closeM();
}

/* ---------- expenses page ---------- */
const rangeFrom=()=>RANGE==='today'?today():RANGE==='week'?wk()[0]:today().slice(0,8)+'01';
function openExpenses(){watchCash();watchBills();return C('expenses').where('date','>=',rangeFrom()).orderBy('date','desc').limit(500)}
const setRange=r=>{RANGE=r;go('expenses')};
const ownExp=e=>['manual','request','bill'].includes(e.src)&&!e.undone; // the others are cancelled where they were made
function expensesPage(){
  const by={},c=cashNowOr(),q=waiting(),L=[...D].sort((a,b)=>b.date.localeCompare(a.date)||(b.at?.toMillis?.()||9e15)-(a.at?.toMillis?.()||9e15));L.forEach(e=>by[e.cat]=(by[e.cat]||0)+e.amount);
  return `<div class="hrp"><div class="page-head"><h2>Expenses <small>money that went out</small></h2><button class="p" onclick="expForm()">+ Add expense</button></div>
  <div class="grid"><div class="card"><span>Expenses today</span><b>${peso(total(D.filter(e=>e.date===today()),e=>e.amount))}</b></div><div class="card"><span>${c?.shut?'Left in the drawer':'Cash on hand now'}</span><b>${c?peso(c.left):'…'}</b></div><div class="card"><span>Waiting for approval</span><b>${q.length}</b></div></div>
  ${CASH?.error?`<div class="note no" role="alert">Cash on hand could not be loaded: ${esc(CASH.error)}</div>`:''}${q.length?`<div class="card"><h3 style="margin:0 0 10px">Waiting for approval</h3>${q.map(reqRow).join('')}</div>`:''}
  ${billsCard()}
  <div class="card w"><div class="bar"><div class="seg">${[['today','Today'],['week','This week'],['month','This month']].map(([k,n])=>`<button aria-pressed="${RANGE===k}" onclick="setRange('${k}')">${n}</button>`).join('')}</div></div><p class="sums"><span>Total <b>${peso(total(L,e=>e.amount))}</b></span>${Object.entries(by).filter(x=>x[1]).sort((a,b)=>b[1]-a[1]).map(([k,v])=>`<span>${esc(k)} <b>${peso(v)}</b></span>`).join('')}</p>
  <table><thead><tr><th>Date<th>Category<th>Details<th>Recorded by<th class="r">From daily sales<th class="r">Other cash<th class="r">Amount<th>Actions</tr></thead><tbody>${L.map(e=>`<tr><td>${niceDate(e.date)}<td><b>${esc(e.cat)}</b><td>${esc(e.note||'—')}${e.undone&&!e.rev?' <span class="tag no">Cancelled</span>':''}<td>${esc(e.byName)}<td class="r">${peso(e.fromSales)}<td class="r">${e.amount-e.fromSales?peso(e.amount-e.fromSales):'—'}<td class="r"><b>${peso(e.amount)}</b><td>${ownExp(e)?`<button onclick="cancelExp('${e.id}')">Cancel</button>`:''}</tr>`).join('')||'<tr><td colspan="8" class="empty">No expenses in this period.</tr>'}</tbody></table>${D.length===500?'<p class="sub">Only the latest 500 are shown.</p>':''}</div></div>`;
}
async function expForm(){if(await needCash())hrModal(`<h3>Add expense</h3><form onsubmit="saveExp(event,'${nid('expenses').id}')"><div class="f"><label>Category<select id="dC">${CATS.map(c=>`<option>${c}</option>`).join('')}</select></label><label>Amount<input id="dA" type="number" min="0.01" step="0.01" inputmode="decimal" required oninput="fundSync(toC(this.value))"></label><label>What it was for<input id="dN" required></label></div>${fundBox(0)}<p class="sub">For a cash advance, use the Cash advances tab under Employees.</p>${hrEnd('Save expense')}</form>`)}
async function saveExp(ev,id){
  ev.preventDefault();const amount=toC($('#dA').value),note=$('#dN').value.trim(),cat=$('#dC').value,fromSales=fundRead(amount);if(fromSales===null||!(amount>0))return;if(!note)return uiAlert('Type what it was for.');
  await spendTx('Expense saved.',[id],async t=>{putExpense(t,id,{cat,note,amount,fromSales,src:'manual'});aud(t,'EXPENSE_ADD','expenses',id,null,{cat,note,amount,fromSales},'')});
}
async function cancelExp(id){
  if(!await needCash())return;const e=D.find(x=>x.id===id);
  if(e)hrModal(`<h3>Cancel this expense?</h3><p>${esc(e.cat)}, ${peso(e.amount)}. An opposite entry is added today, and ${peso(e.fromSales)} goes back to cash on hand.${e.bill?billBack(BILLS?.[e.bill],e)?` The bill for ${monthName(e.month)} becomes unpaid again.`:' The monthly bill stays as it is, because it was removed, changed, or paid for a later month.':''}</p><form onsubmit="cancelExpNow(event,'${id}')"><div class="f"><label>Reason<input id="xW" required></label></div>${hrEnd('Cancel expense','Keep it')}</form>`);
}
async function cancelExpNow(ev,id){
  ev.preventDefault();const why=$('#xW').value.trim();if(!why)return uiAlert('A reason is required.');
  await spendTx('Expense cancelled.',[],async t=>{const o=await t.get(fs.doc('expenses/'+id)),x=o.data(),back=x?.bill&&billBack((await t.get(billsRef())).data()?.list?.[x.bill],x);putReverse(t,o);if(back)putBill(t,x.bill,{next:x.month});aud(t,'EXPENSE_CANCEL','expenses',id,{cat:o.data().cat,note:o.data().note,amount:o.data().amount},null,why)});
}

/* ---------- daily sales: cash on hand and closing ---------- */
function cashBox(){
  if(!can('expenses'))return '';const c=cashNowOr();
  if(!c)return `<div class="card">${CASH?.error?`<span role="alert">Cash on hand could not be loaded: ${esc(CASH.error)}</span>`:navigator.onLine?'Loading cash on hand…':'Cash on hand needs an internet connection.'}</div>`;
  const z=c.shut,row=(a,b,k='')=>`<dt class="${k}">${a}<dd class="${k}">${peso(b)}`,diff=z&&z.count-z.expected,gap=c.last?anlGap(c.last.date,c.day)-1:0;
  return `<div class="hrp"><div class="card cashbox"><div><span class="sub">${z?'Left in the drawer':'Cash on hand now'}</span><b class="big">${peso(c.left)}</b>${z?`<p><span class="tag ok">Closed</span> ${diff?`<span class="tag no">${diff<0?'Short':'Over'} ${peso(Math.abs(diff))}</span>`:'<span class="tag ok">Exact</span>'}</p><button onclick="reopenDay()">Reopen day</button>`:'<p><button class="p" onclick="closeForm()">Close the day</button></p>'}</div>
  <dl>${row(c.last?'Left in the drawer, '+shortDay(c.last.date):'Left in the drawer (no closing yet)',c.open)}${row('Cash sales',c.sales)}${row('Cash payments of credit',c.paid)}${row('Cash refunds',-c.ref)}${row('Expenses from daily sales',-c.out)}${z?row('Taken home',-z.taken)+row('Should be left',z.expected,'t'):row('Cash on hand',c.now,'t')}</dl></div>${gap&&!z?`<p class="sub">Includes ${gap} earlier day${gap>1?'s':''} that ${gap>1?'were':'was'} not closed. Closing every day keeps this right.</p>`:''}</div>`;
}
async function closeForm(){
  if(!await needCash())return;const n=cashNowOr().now;
  hrModal(`<h3>Close the day</h3><p>There should be <b>${peso(n)}</b> in the drawer.</p><form onsubmit="closeDay(event)"><div class="f"><label>Taken home<input id="zT" type="number" min="0" step="0.01" inputmode="decimal" required oninput="zCheck()"></label><label>Counted and left in the drawer<input id="zC" type="number" min="0" step="0.01" inputmode="decimal" required oninput="zCheck()"></label></div><div class="note lo" id="zR" role="status">Type both amounts to compare them.</div>${hrEnd('Close the day')}</form>`);
}
function zCheck(){
  const t=$('#zT').value,c=$('#zC').value,r=$('#zR');if(t===''||c===''){r.className='note lo';return r.textContent='Type both amounts to compare them.'}
  const d=toC(c)-(cashNowOr().now-toC(t));r.className='note '+(d?'no':'ok');r.textContent=d?`${d<0?'Short':'Over'} by ${peso(Math.abs(d))}. Count again, or close and it will be recorded.`:'Exact. The cash matches.';
}
async function closeDay(ev){
  ev.preventDefault();const taken=toC($('#zT').value),count=toC($('#zC').value),c=cashNowOr(),day=today();if(!c||CASH.day!==day)return uiAlert('The date changed. Close this window and try again.');const expected=c.now-taken;
  await spendTx(`Day closed. Tomorrow starts with ${peso(count)}.`,[],async t=>{t.set(fs.doc('cashDays/'+day),{date:day,expected,count,taken,...stamp()});aud(t,'DAY_CLOSE','cashDays',day,null,{expected,count,taken},'')});
}
async function reopenDay(){
  const z=cashNowOr()?.shut;if(!z||!await uiConfirm('Reopen today? The closing amounts must be typed again.'))return;
  const bt=fs.batch();bt.delete(fs.doc('cashDays/'+z.date));aud(bt,'DAY_REOPEN','cashDays',z.date,{expected:z.expected,count:z.count,taken:z.taken,by:z.byName},null,'');await send(bt,'Day reopened.');
}
