/* ---------- checking accounts page (look: mockups/checking-accounts.html; saving: js/bank-data.js) ---------- */
// Listeners stay on for the session: the totals, the checks that have not cleared, and the month on screen.
let BK=null,BANK_VIEW='all',BANK_SHOW='all',CK=null;
const KINDS={deposit:'Deposit',withdraw:'Withdrawal',interest:'Interest',charge:'Bank charge'};
const bankShown=()=>BANK_VIEW==='all'?Object.keys(BANKS):[BANK_VIEW];
const seg=(list,now,fn)=>`<div class="seg">${list.map(([k,n])=>`<button type="button" aria-pressed="${k===now}" onclick="${fn}('${k}')">${n}</button>`).join('')}</div>`;

function openBanks(){
  if(BK&&!BK.error)return null;
  BK?.stop();const b=BK={month:today().slice(0,7),acct:null,open:null,rows:null,error:'',offs:{}};b.stop=()=>Object.values(b.offs).forEach(f=>f());
  watchBank('acct',banksRef(),s=>s.data()?.list||{});watchBank('open',C('bankEntries').where('open','==',true),supDocs);watchBankMonth();return null;
}
// A saved copy may miss entries, and then the balance would be wrong, so nothing shows until the server has answered once.
function watchBank(k,q,read){
  const b=BK;let ready=false;b.offs[k]?.();b[k]=null;
  b.offs[k]=q.onSnapshot({includeMetadataChanges:true},s=>{if(b!==BK)return;if(!s.metadata.fromCache)ready=true;if(ready){b[k]=read(s);if(cur==='bank')soft()}},e=>{if(b!==BK)return;b.error=e.message;if(cur==='bank')soft()});
}
const watchBankMonth=()=>watchBank('rows',C('bankEntries').where('date','>=',BK.month+'-01').where('date','<=',BK.month+'-31'),supDocs);
function bankMonth(n){const m=BK.month;BK.month=n>0?nextMonth(m):addDay(m+'-01',-1).slice(0,7);watchBankMonth();render()}
const setBankView=v=>{BANK_VIEW=v;render()},setBankShow=v=>{BANK_SHOW=v;render()};
// after saving, show the entry that was saved
function showEntry(bank,date){if(!BK)return;if(BANK_VIEW!=='all')BANK_VIEW=bank;if(BANK_SHOW==='open'&&date>today())BANK_SHOW='all';const m=date.slice(0,7);if(m!==BK.month){BK.month=m;watchBankMonth()}if(cur==='bank')soft()}
const bankEntry=id=>[...(BK?.open||[]),...(BK?.rows||[])].find(e=>e.id===id);
const mayUndo=e=>!(e.kind==='check'&&e.pays?.length&&!can('supplierPay'))&&!(e.exp&&!can('expenses','payroll'));

function bankCard(b){
  const a=BK.acct[b],s=bankSums(a,BK.open.filter(e=>e.bank===b),today()),has=s.now!==null,row=(l,v,c='')=>`<dt class="${c}">${l}<dd class="${c}${v<0?' bad':''}">${peso(v)}`,out=l=>-total(l,e=>e.amt);
  return `<div class="card acct"><h3>${BANKS[b]}</h3>${has?`<span class="sub">Balance today, all checks deducted</span><b class="big${s.now<0?' bad':''}">${peso(s.now)}</b>`:`<span class="sub">No balance yet. Checks are still tracked.</span><p><button onclick="startForm('${b}')">Set starting balance</button></p>`}
  <dl>${row(`Not yet cleared (${s.due.length})`,out(s.due))}${has?row('Bank should show',s.bank,'t'):''}${s.wait.length?row(`Customer checks not yet cleared (${s.wait.length})`,total(s.wait,e=>e.amt)):''}${row(`Post-dated checks (${s.later.length})`,out(s.later))}${has&&s.later.length?row('Left after post-dated checks',s.after,'t'):''}</dl></div>`;
}
function bankPage(){
  const head=`<div class="hrp"><div class="page-head"><h2>Checking Accounts <small>checks, deposits and balance</small></h2><div class="detail-actions"><button onclick="entryForm()">+ Deposit or other entry</button><button class="p" onclick="checkForm()">+ Issue check</button></div></div>`;
  if(BK?.error)return head+`<div class="note no" role="alert">Checking accounts could not be loaded: ${esc(BK.error)} <button onclick="go('bank')">Try again</button></div></div>`;
  if(!BK?.acct||!BK.open)return head+`<div class="card">${navigator.onLine?'Loading…':'Checking accounts need an internet connection.'}</div></div>`;
  const on=bankShown(),one=BANK_VIEW!=='all',a=one?BK.acct[BANK_VIEW]:null,yr=BK.month.slice(0,4),year=k=>total(on,b=>BK.acct[b]?.[k]?.[yr]||0),hold=BK.open.filter(e=>!e.bank),late=BANK_SHOW==='open';
  const before=one&&BANK_SHOW==='all'?bankBefore(a,BK.month):null,bal=before!==null,src=late?BK.open:BK.rows;
  const rows=src&&bankRun(src.filter(e=>on.includes(e.bank)&&(BANK_SHOW!=='checks'||['check','customer'].includes(e.kind))),before||0);
  const miss=b=>{const m=Object.keys(BK.acct[b]?.miss||{}).map(n=>padLike(n,BK.acct[b].last));return m.length?`<div class="note lo"><b>${BANKS[b]}: no record for check ${m.slice(0,5).join(', ')}${m.length>5?` and ${m.length-5} more`:''}.</b> Was it used or spoiled? <button onclick="checkForm({bank:'${b}',no:'${m[0]}'})">Record it</button> <button onclick="voidNumber('${b}','${m[0]}')">Mark as void</button></div>`:''};
  return head+`<div class="bar">${seg([['all','Both banks'],...Object.entries(BANKS)],BANK_VIEW,'setBankView')}</div><div class="accts">${on.map(bankCard).join('')}</div>
  ${hold.length?`<div class="card w"><h3 style="margin:0">Customer checks to deposit</h3><p class="sub">Received, but no account chosen yet.</p><table><tbody>${hold.map(e=>`<tr><td>${niceDate(e.date)}<td><b>${esc(e.no)}</b><td><b>${esc(e.who)}</b><small class="sub">${esc([e.from,e.note].filter(Boolean).join(', '))}</small><td class="r"><b>${peso(e.amt)}</b><td><button class="p" onclick="depositForm('${e.id}')">Deposit</button> <button onclick="cancelForm('${e.id}')">Cancel</button></tr>`).join('')}</tbody></table></div>`:''}
  ${on.map(miss).join('')}
  <div class="card w"><div class="wknav">${late?'<b>All months</b>':`<button aria-label="Previous month" onclick="bankMonth(-1)">‹</button><b>${monthName(BK.month)}</b><button aria-label="Next month" onclick="bankMonth(1)">›</button>`}${seg([['all','All entries'],['checks','Checks'],['open','Not cleared']],BANK_SHOW,'setBankShow')}</div>
  <p class="sums">${one?hasBal(a)?`<span>Starting balance <b>${peso(a.start)}</b>, end of ${monthName(a.from)} <button onclick="startForm('${BANK_VIEW}')">Change</button></span>`:'':'<span>Choose one bank to see its running balance.</span>'}<span>Interest earned ${yr} <b>${peso(year('int'))}</b></span><span>Tax on interest ${yr} <b>${peso(year('tax'))}</b></span></p>
  <table class="reg"><thead><tr><th>Date${one?'':'<th>Bank'}<th>Check no.<th>Details<th class="r">Money in<th class="r">Money out${bal?'<th class="r">Balance':''}<th>Status<th>Actions</tr></thead><tbody>${bal?`<tr><td><td><td class="sub">Balance before ${monthName(BK.month)}<td><td><td class="r"><b>${peso(before)}</b><td><td></tr>`:''}${rows?rows.map(e=>bankRow(e,one,bal)).join('')||`<tr><td colspan="8" class="empty">${late?'All checks are cleared.':'No entries in this month.'}</tr>`:'<tr><td colspan="8" class="empty">Loading…</tr>'}</tbody></table></div></div>`;
}
function bankRow(e,one,bal){
  const cust=e.kind==='customer',chk=cust||e.kind==='check',later=e.date>today(),b=(label,fn,cls='')=>`<button${cls} aria-label="${label}: ${esc(e.no?'check '+e.no:KINDS[e.kind])}" onclick="${fn}">${label}</button> `;
  const tag=e.void?`<span class="tag no">${cust?'Bounced':'Void'}</span>`:!chk?'':!e.open?'<span class="tag ok">Cleared</span>':later?'<span class="tag">Post-dated</span>':'<span class="tag lo">Not cleared</span>';
  const what=chk?`<b>${esc(e.who||'Void check')}</b><small class="sub">${esc([cust&&'Customer check',e.from,e.note,e.why].filter(Boolean).join(', '))}</small>`:`<b>${KINDS[e.kind]}</b><small class="sub">${e.kind==='interest'?`Earned ${peso(e.gross)}, tax ${peso(e.tax)}`:esc(e.note)}</small>`;
  const undo=mayUndo(e),acts=e.void?cust||!undo?'':b('Remove',`cancelForm('${e.id}')`):chk&&!e.open?b('Undo',`setCleared('${e.id}',false)`):(cust?b('Move',`depositForm('${e.id}')`):'')+(chk&&!later?b('Cleared',cust?`clearForm('${e.id}')`:`setCleared('${e.id}',true)`,' class="p"'):'')+(undo?b(cust?'Bounced':'Cancel',`cancelForm('${e.id}')`):'');
  return `<tr class="${e.void?'void':later?'later':''}"><td>${niceDate(e.date)}${one?'':`<td>${BANKS[e.bank]}`}<td><b>${esc(e.no||'—')}</b><td>${what}<td class="r amt">${e.amt>0?peso(e.amt):''}<td class="r amt">${e.amt<0?peso(-e.amt):''}${bal?`<td class="r">${e.bal===null?'':`<b class="${e.bal<0?'bad':''}">${peso(e.bal)}</b>`}`:''}<td>${tag}<td class="acts">${acts}</tr>`;
}

/* ---------- issue a check ---------- */
const bankPick=(id,now,more='')=>`<label>Account<select id="${id}"${more}>${Object.entries(BANKS).map(([k,n])=>`<option value="${k}"${k===now?' selected':''}>${n}</option>`).join('')}</select></label>`;
const nowBank=()=>BANK_VIEW==='all'?'rcbc':BANK_VIEW;
// supplier and list (its unpaid deliveries) are given when it opens from Suppliers
async function checkForm({bank=nowBank(),no,supplier=null,list=null,picked,amount,done}={}){
  if(!navigator.onLine)return uiAlert('This needs an internet connection.');
  let acct=BK?.acct;if(!acct)try{acct=(await banksRef().get({source:'server'})).data()?.list||{}}catch(e){return uiAlert('The checking accounts could not be loaded: '+e.message)}
  const kinds=[...(can('supplierPay')?[['sup','Supplier delivery']]:[]),...(can('expenses','payroll')?[['exp','Expense']]:[]),['other','Other']];
  CK={acct,supplier,list,picked,fixed:!!supplier,kinds,done};
  hrModal(`<h3>Issue check</h3><form onsubmit="submitCheck(event)"><div class="f">${bankPick('kB',bank,` onchange="$('#kN').value=nextCheck(CK.acct[this.value])"`)}<label>Check number<input id="kN" inputmode="numeric" autocomplete="off" required value="${esc(no||nextCheck(acct[bank]))}"></label><label>Date on the check<input id="kD" type="date" required value="${today()}"></label></div>${supplier?'':'<h4>What is it for?</h4>'}<div id="kF"></div><div id="kX"></div>${hrEnd('Save check')}</form>`);
  checkKind(kinds[0][0]);if(amount){$('#kA').value=pe(amount);checkTax()}
}
function checkKind(k){
  CK.kind=k;$('#kF').innerHTML=CK.fixed?'':seg(CK.kinds,k,'checkKind');
  const amt='<label>Amount ₱<input id="kA" type="number" min="0.01" step="0.01" inputmode="decimal" required></label>',to='<label>Pay to<input id="kP" required></label>';
  $('#kX').innerHTML=k==='sup'?`<div class="f">${CK.fixed?`<label>Supplier<output>${esc(CK.supplier.name)}</output></label>`:'<label>Supplier<select id="kS" onchange="checkSupplier(this.value)"><option value="">Loading…</option></select></label>'}</div><div class="pick" id="kL"></div><div class="f"><label>Amount to settle ₱<input id="kA" type="number" min="0.01" step="0.01" inputmode="decimal" required oninput="checkTax()"></label><label>Tax withheld ₱ (2307)<input id="kW" type="number" min="0" step="0.01" inputmode="decimal" required oninput="checkNet()"></label><label>Amount on the check<output id="kO"></output></label></div>`
   :k==='exp'?`<div class="f">${to}<label>Category<select id="kC">${CATS.map(c=>`<option>${c}</option>`).join('')}</select></label>${amt}<label>Details<input id="kT" required></label></div><p class="sub">Also recorded in Expenses. It is not taken from cash on hand.</p>`
   :`<div class="f">${to}${amt}<label>Details<input id="kT" required></label></div><p class="sub">Recorded here only. Use this for a check that is already recorded somewhere else in EBS.</p>`;
  if(k!=='sup')return;if(CK.fixed)return checkList();
  const ck=CK;dayList('suppliers').then(l=>{if(ck!==CK||!$('#kS'))return;ck.sups=l;$('#kS').innerHTML='<option value="">Select supplier</option>'+l.map(s=>`<option value="${esc(s.id)}">${esc(s.name)}</option>`).join('')},e=>uiAlert('Unable to load suppliers: '+e.message));
}
async function checkSupplier(id){
  const ck=CK;ck.supplier=ck.sups.find(s=>s.id===id)||null;ck.list=null;if(!ck.supplier){$('#kL').innerHTML='';return}$('#kL').innerHTML='<p class="sub">Loading deliveries…</p>';
  try{const l=supDocs(await C('restocks').where('supplierId','==',id).where('open','==',true).get({source:'server'}));if(ck!==CK||ck.supplier?.id!==id||!$('#kL'))return;ck.list=l;checkList()}catch(e){uiAlert('Unable to load the deliveries: '+e.message)}
}
function checkList(){
  CK.list=CK.list.filter(isUnpaid).sort(oldestFirst);const all=CK.fixed&&CK.list.length===1;
  $('#kL').innerHTML=CK.list.map((r,i)=>`<label><input type="checkbox" value="${esc(r.id)}"${(CK.picked?r.id===CK.picked:!i)||all?' checked':''} onchange="checkSum()"><span><b>${r.ref?'Invoice '+esc(r.ref):'No invoice'}</b><small class="sub">${niceDate(r.date)}</small></span><b>${peso(saleBalance(r))}</b></label>`).join('')||'<p class="sub">No unpaid deliveries.</p>';checkSum();
}
const ticked=(sel,list)=>{const on=[...document.querySelectorAll(sel+' :checked')].map(x=>x.value);return list.filter(r=>on.includes(r.id))};
const cutsOf=(list,amount)=>payCuts(list.map(r=>({id:r.id,date:r.date||'',left:saleBalance(r)})),amount); // oldest first
function checkSum(){const n=total(ticked('#kL',CK.list||[]),saleBalance);$('#kA').value=pe(n);$('#kA').max=pe(n);checkTax()}
function checkTax(){$('#kW').value=pe(total(cutsOf(ticked('#kL',CK.list||[]),toC($('#kA').value)),c=>taxOf(c[1],CK.supplier)));checkNet()}
const checkNet=()=>{$('#kO').value=peso(toC($('#kA').value)-toC($('#kW').value))};
async function submitCheck(ev){
  ev.preventDefault();const v=i=>$('#'+i)?.value.trim()||'',ck=CK,amount=toC(v('kA')),c={bank:v('kB'),no:v('kN'),date:v('kD'),kind:ck.kind};
  if(c.kind==='sup'){const l=ticked('#kL',ck.list||[]);if(!l.length)return uiAlert('Tick at least one delivery.');if(!(amount>0)||amount>total(l,saleBalance))return uiAlert(`Enter an amount from ₱0.01 to ${peso(total(l,saleBalance))}.`);Object.assign(c,{supplier:ck.supplier,cuts:cutsOf(l,amount),wht:toC(v('kW'))})}
  else Object.assign(c,{who:v('kP'),amount,note:v('kT'),cat:v('kC')});
  if(await saveCheck(c)){showEntry(c.bank,c.date);ck.done?.()}
}

/* ---------- other entries, clearing, cancelling, starting balance ---------- */
function entryForm(){
  const kinds=Object.entries(KINDS).filter(([k])=>k!=='charge'||can('expenses','payroll'));
  hrModal(`<h3>Deposit or other entry</h3><form onsubmit="submitEntry(event,'${nid('bankEntries').id}')"><div class="f">${bankPick('eB',nowBank())}<label>Type<select id="eK" onchange="entryKind()">${kinds.map(([k,n])=>`<option value="${k}">${k==='interest'?'Interest earned and tax':n}</option>`).join('')}</select></label><label>Date<input id="eD" type="date" max="${today()}" required value="${today()}"></label></div><div id="eX"></div>${hrEnd('Save entry')}</form>`);entryKind();
}
function entryKind(){
  const k=$('#eK').value,i=k==='interest';
  $('#eX').innerHTML=`<div class="f"><label>${i?'Interest earned ₱':'Amount ₱'}<input id="eA" type="number" min="0.01" step="0.01" inputmode="decimal" required${i?' oninput="entryTax()"':''}></label>${i?'<label>Tax deducted ₱<input id="eT" type="number" min="0" step="0.01" inputmode="decimal" required oninput="entryNet()"></label><label>Added to the balance<output id="eO"></output></label>':'<label>Details<input id="eN"></label>'}</div>${i?'<p class="sub">The tax is filled in at 20%. Change it if the bank statement shows a different amount.</p>':k==='charge'?'<p class="sub">Also recorded in Expenses as Bank charges.</p>':k==='deposit'?'<p class="sub">Do not add a customer check that is already on the list, or it counts twice.</p>':''}`;
}
const entryTax=()=>{$('#eT').value=pe(Math.round(toC($('#eA').value)*.2));entryNet()},entryNet=()=>{$('#eO').value=peso(toC($('#eA').value)-toC($('#eT').value))};
async function submitEntry(ev,id){ev.preventDefault();const v=i=>$('#'+i)?.value||'',e={id,bank:v('eB'),kind:v('eK'),date:v('eD'),amount:toC(v('eA')),tax:toC(v('eT')),note:v('eN')};if(await saveBankEntry(e))showEntry(e.bank,e.date)}

const entryName=e=>['check','customer'].includes(e.kind)?`check ${e.no}`:KINDS[e.kind];
function depositForm(id){const e=bankEntry(id);if(e)hrModal(`<h3>${e.bank?'Move':'Deposit'} check ${esc(e.no)}</h3><p>${esc(e.who)}, ${peso(e.amt)}, dated ${niceDate(e.date)}.</p><form onsubmit="event.preventDefault();depositCheck('${id}',$('#gB').value)"><div class="f">${bankPick('gB',e.bank?Object.keys(BANKS).find(k=>k!==e.bank):nowBank())}</div>${hrEnd(e.bank?'Move check':'Deposit check')}</form>`)}
function clearForm(id){const e=bankEntry(id);if(e)hrModal(`<h3>Check ${esc(e.no)} cleared?</h3><p>${esc(e.who)}, ${peso(e.amt)}. It will be added to the ${BANKS[e.bank]} balance.</p><form onsubmit="event.preventDefault();setCleared('${id}',true,$('#cD').value)"><div class="f"><label>Date it entered the account<input id="cD" type="date" value="${today()}" min="${e.got}" max="${today()}" required></label></div>${hrEnd('Mark as cleared')}</form>`)}
async function cancelForm(id){
  const e=bankEntry(id);if(!e)return;const cust=e.kind==='customer',chk=e.kind==='check',why='<div class="f"><label>Reason<input id="xW" required></label></div>',form=(how,label)=>`<form onsubmit="submitCancel(event,'${id}')">${how}${why}${hrEnd(label,'Keep it')}</form>`;let given='';
  if(chk&&!e.void)for(const p of e.pays||[])try{if((await fs.doc('supplierPayments/'+p.id).get()).data()?.cert)given='<div class="note no"><b>The 2307 for this payment was already given.</b> Tell the supplier it is no longer valid.</div>'}catch(_){}
  const back=e.pays?.length?', and the deliveries become unpaid again':e.exp?', and an opposite entry is added to Expenses today':'';
  hrModal(cust?`<h3>Check ${esc(e.no)} bounced or cancelled?</h3><p>The payment of ${peso(e.amt)} is cancelled, and ${esc(e.who)} owes it again${e.note?` (${esc(e.note)})`:''}.</p>${form('<input type="hidden" name="how" value="void">','Cancel payment')}`
   :chk&&!e.void?`<h3>Cancel check ${esc(e.no)}?</h3><p>${esc(e.who)}, ${peso(-e.amt)}. The amount goes back to the balance${back}.</p>${given}${form('<div class="pick"><label><input type="radio" name="how" value="void" checked><span><b>Void the check</b><small class="sub">It was spoiled, returned or stopped. The number stays on the list.</small></span></label><label><input type="radio" name="how" value="delete"><span><b>Typed wrong</b><small class="sub">Remove this entry so the same number can be recorded again.</small></span></label></div>','Cancel check')}`
   :`<h3>Remove this entry?</h3><p>${esc(entryName(e))}, ${peso(Math.abs(e.amt))}, ${niceDate(e.date)}${chk?'. The number can be recorded again.':back+'.'}</p>${form('<input type="hidden" name="how" value="delete">','Remove entry')}`);
  $('#xW').focus();
}
const submitCancel=(ev,id)=>{ev.preventDefault();return cancelEntry(id,new FormData(ev.target).get('how'),$('#xW').value)};
function startForm(b){
  const a=BK.acct[b]||{},months=[];for(let m=today().slice(0,7),i=0;i<12;i++)months.push(m=addDay(m+'-01',-1).slice(0,7));if(a.from&&!months.includes(a.from))months.push(a.from);
  hrModal(`<h3>${BANKS[b]} starting balance</h3><p>Optional. Without it, checks are tracked but no running balance is shown.</p><form onsubmit="submitStart(event,'${b}')"><div class="f"><label>Balance ₱<input id="sA" type="number" step="0.01" inputmode="decimal" value="${hasBal(a)?pe(a.start):''}"></label><label>At the end of<select id="sD">${months.map(m=>`<option value="${m}"${m===a.from?' selected':''}>${monthName(m)}</option>`).join('')}</select></label></div><p class="sub">Use the ending balance on that month's bank statement, minus the checks not yet cleared then. Entries from the next month on change the balance. Leave the amount blank to turn the balance off.</p>${hrEnd('Save balance')}</form>`);
}
function submitStart(ev,b){ev.preventDefault();const v=$('#sA').value;return v===''?saveStart(b,null,''):saveStart(b,toC(v),$('#sD').value)}
