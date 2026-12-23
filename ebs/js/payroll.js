/* ---------- employees, payroll, cash advances and saved pay (look: mockups/payroll.html) ---------- */
let EMP=null,HTAB='emps',WK='',EDITS={}; // EDITS = typed pay changes, by week then employee, until payroll is paid
const ED=id=>(EDITS[WK]??={})[id]??={};
const typeTag=t=>`<span class="tag ${t==='Regular'?'ok':'lo'}">${esc(t)}</span>`,byAt=o=>Object.values(o).sort((a,b)=>(b.at?.toMillis?.()||9e15)-(a.at?.toMillis?.()||9e15));
function openEmployees(){
  WK=weekOf(today());const w=EMP={list:{},pay:{},adv:{},sheets:{},runs:{},got:new Set(),past:{},stops:[],error:''};
  hrOn('list',C('employees').where('active','==',true));hrOn('pay',C('employeePay'));hrOn('adv',C('cashAdvances').where('open','==',true));hrOn('sheets',C('timesheets').where('open','==',true));hrOn('runs',C('payrolls').orderBy('at','desc').limit(12));
  if(HTAB!=='emps')hrMore();
  return{onSnapshot:()=>()=>w.stops.forEach(f=>f())}; // go() stops this page's listeners through its usual way
}
function hrOn(k,q){
  const w=EMP;w.stops.push(q.onSnapshot(s=>{
    w[k]=Object.fromEntries(s.docs.map(d=>[d.id,{id:d.id,...d.data()}]));w.got.add(k);if(w!==EMP||cur!=='employees')return;
    if($('#main').contains(document.activeElement)&&document.activeElement.matches('.pay .ca'))payRecalc();else soft(); // keep the place while an amount is typed
  },e=>{w.error=e.message;soft()}));
}
function hrMore(){ // history is read only when its tab is opened
  if(HTAB==='adv'&&!EMP.advs){EMP.advs={};hrOn('advs',C('cashAdvances').orderBy('at','desc').limit(50))}
  if(HTAB==='sav'&&!EMP.savs){EMP.savs={};hrOn('savs',C('savings').orderBy('at','desc').limit(50))}
}
const hrTab=k=>{HTAB=k;hrMore();render()};
const team=()=>Object.values(EMP.list).map(e=>({...EMP.pay[e.id],...e})).sort((a,b)=>a.name.localeCompare(b.name));
const advOf=id=>Object.values(EMP.adv).filter(a=>a.emp===id),empOwes=id=>total(advOf(id),a=>a.left);
const runOf=w=>Object.values(EMP.runs).find(r=>r.week===w&&!r.undone)||EMP.past[w]||null;
const lastRun=()=>byAt(EMP.runs).find(r=>!r.undone); // paid last, whichever week it was for
const unpaidWeeks=()=>Object.values(EMP.sheets).filter(s=>Object.values(s.hrs||{}).some(h=>Object.values(h).some(x=>x>0))).map(s=>s.week).sort();
async function toWeek(w){
  if(!w||w>weekOf(today()))return;WK=w;HTAB='pay';
  if(!runOf(w)&&!EMP.sheets[w]&&!(w in EMP.past)&&Object.keys(EMP.runs).length>=12){ // older than the payrolls already loaded
    const m=EMP;m.busy=true;render();
    try{m.past[w]=(await C('payrolls').where('week','==',w).get()).docs.map(d=>({id:d.id,...d.data()})).find(r=>!r.undone)||null}catch(e){uiAlert('Unable to load this week: '+e.message)}
    m.busy=false;if(m!==EMP||cur!=='employees')return;
  }
  render();
}
function employeesPage(){
  if(EMP.error)return `<div class="card" role="alert">Unable to load employees: ${esc(EMP.error)} <button onclick="go('employees')">Try again</button></div>`;
  const ready=EMP.got.size>=5&&!EMP.busy;
  return `<div class="hrp"><div class="page-head"><h2>Employees <small>records, payroll, cash advances and saved pay</small></h2>${HTAB==='emps'?'<button class="p" onclick="empForm()">+ Add employee</button>':HTAB==='adv'?'<button class="p" onclick="advForm()">+ Add cash advance</button>':''}</div>
  <div class="tabs" role="group" aria-label="Employees">${[['emps','Employees'],['pay','Payroll'],['adv','Cash advances'],['sav','Saved pay (Ipon)']].map(([k,n])=>`<button aria-pressed="${HTAB===k}" onclick="hrTab('${k}')">${n}</button>`).join('')}</div>${ready?({emps:empsView,pay:payView,adv:advView,sav:savView})[HTAB]():'<div class="card">Loading…</div>'}</div>`;
}

/* ---------- employee records ---------- */
const empsView=()=>`<div class="card w"><table><thead><tr><th>Name<th>Type<th>Contact<th class="r">Daily rate<th class="r">Hourly rate<th class="r">Weekly contributions<th class="r">Cash advance<th>Actions</tr></thead><tbody>${team().map(e=>`<tr><td><b>${esc(e.name)}</b><td>${typeTag(e.type)}<td>${esc(e.contact||'—')}<small class="sub">${esc(e.email||'')}</small><td class="r">${peso(e.rate||0)}<td class="r">${peso(payHourly(e.rate||0))}<td class="r">${payGov(e)?peso(payGov(e)):'—'}<td class="r">${empOwes(e.id)?peso(empOwes(e.id)):'—'}<td><button class="p" onclick="empForm('${e.id}')">Edit</button> <button onclick="archiveEmp('${e.id}')">Archive</button></tr>`).join('')||'<tr><td colspan="8" class="empty">No employees yet. Add the first one to start payroll.</tr>'}</tbody></table></div>`;
const EMP_TEXT=['contact','email','address','start','sss','ph','pi','tin'],EMP_PAY=['rate','dSss','dPh','dPi'];
function empForm(id=''){
  const e=team().find(x=>x.id===id)||{type:'Regular'},i=(k,l,x='')=>`<label>${l}<input id="f_${k}" value="${esc(e[k]||'')}" ${x}></label>`,m=(k,l)=>`<label>${l}<input id="f_${k}" type="number" min="0" step="0.01" inputmode="decimal" value="${e[k]?pe(e[k]):''}"></label>`;
  hrModal(`<h3>${id?'Edit '+esc(e.name):'Add employee'}</h3><form onsubmit="saveEmp(event,'${id}')">
  <h4>Person</h4><div class="f">${i('name','Full name','required')}<label>Type<select id="f_type">${['Regular','Reliever'].map(t=>`<option ${t===e.type?'selected':''}>${t}</option>`).join('')}</select></label>${i('contact','Contact number','inputmode="tel"')}${i('email','Email (optional)','type="email"')}${i('address','Address')}${i('start','Start date','type="date"')}</div>
  <h4>Pay</h4><div class="f"><label>Daily rate (8 hours)<input id="f_rate" type="number" min="1" step="0.01" inputmode="decimal" required value="${e.rate?pe(e.rate):''}" oninput="$('#f_hr').value=peso(payHourly(toC(this.value)))"></label><label>Hourly rate (computed)<output id="f_hr">${peso(payHourly(e.rate||0))}</output></label></div>
  <h4>Government numbers</h4><div class="f">${i('sss','SSS')}${i('ph','PhilHealth')}${i('pi','Pag-IBIG')}${i('tin','TIN')}</div>
  <h4>Deduct every week</h4><div class="f">${m('dSss','SSS')}${m('dPh','PhilHealth')}${m('dPi','Pag-IBIG')}</div>${hrEnd('Save employee')}</form>`);
}
async function saveEmp(ev,id){
  ev.preventDefault();const v=k=>$('#f_'+k).value.trim(),name=v('name'),type=v('type'),old=team().find(e=>e.id===id),pay=Object.fromEntries([...EMP_TEXT.map(k=>[k,v(k)]),...EMP_PAY.map(k=>[k,toC(v(k))])]);
  if(!name)return uiAlert('The full name is required.');if(!(pay.rate>0))return uiAlert('The daily rate must be above zero.');
  if(team().some(e=>e.id!==id&&e.name.toLowerCase()===name.toLowerCase()))return uiAlert('An employee with this name is already in the list.');
  const bt=fs.batch(),r=id?fs.doc('employees/'+id):nid('employees'),p=fs.doc('employeePay/'+r.id),pick=o=>Object.fromEntries(['name','type',...EMP_PAY].map(k=>[k,o[k]??'']));
  if(old){bt.update(r,{name,type});bt.update(p,pay)}else{bt.set(r,{name,type,active:true,saving:false,...stamp()});bt.set(p,{...pay,ipon:0,saves:false})}
  const after=pick({name,type,...pay});if(!old||JSON.stringify(pick(old))!==JSON.stringify(after))aud(bt,old?'EMPLOYEE_EDIT':'EMPLOYEE_ADD','employees',r.id,old?pick(old):null,after,'');
  if(await send(bt,'Employee saved.'))closeM();
}
async function archiveEmp(id){
  const e=team().find(x=>x.id===id);if(!e)return;
  if(empOwes(id))return uiAlert(`${e.name} still has a cash advance. Collect or cancel the ${peso(empOwes(id))} balance first.`);
  if(e.ipon)return uiAlert(`${e.name} still has saved pay. Release the ${peso(e.ipon)} first.`);
  if(Object.values(EMP.sheets).some(s=>Object.values(s.hrs?.[id]||{}).some(h=>h>0)))return uiAlert(`${e.name} has unpaid hours. Pay the open payroll first.`);
  if(!await uiConfirm(`Archive ${e.name}? Old payrolls are kept.`))return;
  const bt=fs.batch();bt.update(fs.doc('employees/'+id),{active:false});aud(bt,'EMPLOYEE_ARCHIVE','employees',id,{name:e.name},{active:false},'');send(bt,'Employee archived.');
}

/* ---------- payroll ---------- */
const dayChips=h=>`<div class="days">${DAYS6.map((d,i)=>`<i class="${h[i]==null?'q':h[i]?'':'z'}" title="${d}">${d[0]} ${h[i]??'?'}</i>`).join('')}</div>`;
const payLines=()=>team().map(e=>{const x=EDITS[WK]?.[e.id]||{};return payLine(e,EMP.sheets[WK],advOf(e.id),x.adds,x.ca,x.saved)});
const cashOf=L=>total(L.filter(l=>!l.saved),l=>l.net),keptOf=L=>total(L.filter(l=>l.saved),l=>l.net);
function payView(){
  const now=weekOf(today()),sh=EMP.sheets[WK],miss=DAYS6.filter((_,i)=>!sh?.saved?.[i]),done=runOf(WK),other=unpaidWeeks().filter(w=>w!==WK);
  return `<div class="wknav"><button onclick="toWeek(addDay(WK,-7))">‹ Previous</button><b>${weekName(WK)}</b><button onclick="toWeek(addDay(WK,7))" ${WK===now?'disabled':''}>Next ›</button>${WK===now?'':`<button onclick="toWeek('${now}')">This week</button>`}<label>Go to date<input type="date" max="${today()}" value="${WK>today()?today():WK}" onchange="this.value&&toWeek(weekOf(this.value))"></label></div>${other.length?`<div class="note lo"><b>Not paid yet:</b> ${other.map(w=>`<button onclick="toWeek('${w}')">${weekName(w)}</button>`).join(' ')}</div>`:''}`+(done?runView(done):`<div class="bar"><p><span class="tag ${sh?.final?'ok':'lo'}">${sh?.final?'Final, not paid':'Not paid'}</span><span class="sub">${sh?.final?`Hours finalized by ${esc(sh.byName)}`:WK===now?'Payout this Saturday':'Past week. It can still be entered and paid.'}</span></p><span>Cash to prepare <b id="tCash"></b><span class="sub">Saved for later <b id="tKept"></b></span></span>${sh?.final?'<button onclick="reopenHours()">Open hours again</button>':'<button onclick="hoursForm()">Enter or edit hours</button>'}<button class="p" id="payBtn" onclick="askPay()">Pay and close week</button></div>
  ${miss.length?`<div class="note lo"><b>No hours yet for ${miss.join(', ')}.</b> Enter them here or in the hours app, then payroll can be paid.</div>`:''}
  <div class="card w pay"><table><thead><tr><th>Pay in cash<th>Employee and hours each day<th class="r">Hours<th class="r">Basic pay<th class="r">Additional pay<th class="r">Contributions<th>Cash advance to deduct<th class="r">Take-home pay</tr></thead><tbody>${payLines().map(l=>`<tr data-e="${l.emp}"><td><input type="checkbox" ${l.saved?'':'checked'} aria-label="Pay ${esc(l.name)} in cash" title="Uncheck to save this pay for later" onchange="ED('${l.emp}').saved=!this.checked;render()"><td><b>${esc(l.name)}</b> ${l.type==='Reliever'?typeTag(l.type):''}<small class="sub">${peso(l.rate)} a day</small>${dayChips(l.days)}<td class="r">${l.hours}<td class="r">${peso(l.basic)}<td class="r">${l.add?`<b>${peso(l.add)}</b><small class="sub">${l.adds.map(a=>esc(a.note)).join(', ')}</small>`:''}<button onclick="addForm('${l.emp}')" aria-label="${l.add?'Edit':'Add'} additional pay, ${esc(l.name)}">${l.add?'Edit':'+ Add'}</button><td class="r gov"><td>${l.bal?`<input type="number" min="0" step="0.01" max="${pe(l.bal)}" inputmode="decimal" class="ca" aria-label="Cash advance, ${esc(l.name)}" value="${pe(l.ca)}" oninput="editCa('${l.emp}',this.value)" onblur="setTimeout(soft)"><small class="left sub"></small>`:'—'}<td class="r net"></tr>`).join('')||'<tr><td colspan="8" class="empty">No employees yet.</tr>'}</tbody><tfoot><tr><th><th>Total<th class="r" id="tH"><th class="r" id="tB"><th class="r" id="tA"><th class="r" id="tG"><th id="tC"><th class="r net" id="tN"></tr></tfoot></table></div>`)+
  `<h3>Paid payrolls</h3><div class="card w"><table><thead><tr><th>Week<th>Paid<th class="r">Employees<th class="r">Gross pay<th class="r">Deductions<th class="r">Cash paid out<th class="r">Saved<th>Actions</tr></thead><tbody>${byAt(EMP.runs).map(r=>`<tr><td>${weekName(r.week)}<td>${shortDay(r.paid)}${r.undone?` <span class="tag no" title="${esc(r.undoneWhy)}">Undone</span>`:''}<td class="r">${r.lines.length}<td class="r">${peso(total(r.lines,l=>l.gross))}<td class="r">${peso(total(r.lines,l=>l.gov+l.ca))}<td class="r"><b>${peso(cashOf(r.lines))}</b><td class="r">${keptOf(r.lines)?peso(keptOf(r.lines)):'—'}<td><button onclick="toWeek('${r.week}')">Open</button></tr>`).join('')||'<tr><td colspan="8" class="empty">No paid payrolls yet.</tr>'}</tbody></table></div>`;
}
function editCa(id,v){ED(id).ca=v===''?0:toC(v);payRecalc()}
function payRecalc(){ // updates numbers without redrawing, so typing keeps its place
  if(cur!=='employees'||!$('#tN'))return;const L=payLines();
  L.forEach(l=>{
    const r=$(`tr[data-e="${l.emp}"]`);if(!r)return;const ca=r.querySelector('.ca'),n=r.querySelector('.net'),bad=badLine(l);
    r.querySelector('.gov').textContent=l.gov?peso(l.gov):'—';n.innerHTML=peso(l.net)+(l.saved?'<span class="tag lo">To Ipon</span>':'');n.classList.toggle('bad',bad);
    if(ca){if(document.activeElement!==ca)ca.value=pe(l.ca);ca.setAttribute('aria-invalid',bad);const t=r.querySelector('.left');t.textContent=l.ca>l.bal?`More than the ${peso(l.bal)} balance`:l.net<0?'More than the pay':`of ${peso(l.bal)}, ${peso(l.bal-l.ca)} left`;t.classList.toggle('bad',bad)}
  });
  $('#tCash').textContent=peso(cashOf(L));$('#tKept').textContent=peso(keptOf(L));$('#tH').textContent=total(L,l=>l.hours);
  [['#tB','basic'],['#tA','add'],['#tG','gov'],['#tC','ca'],['#tN','net']].forEach(([i,k])=>$(i).textContent=peso(total(L,l=>l[k])));
  $('#payBtn').disabled=L.some(badLine)||DAYS6.some((_,i)=>!EMP.sheets[WK]?.saved?.[i])||!L.some(l=>l.gross);
}
async function askPay(){
  if(!await needCash())return;const L=payLines(),kept=L.filter(l=>l.gross&&l.saved);
  hrModal(`<h3>Pay ${weekName(WK)}?</h3><p>Prepare <b>${peso(cashOf(L))}</b> in cash for ${L.filter(l=>l.gross&&!l.saved).length} employees.${kept.length?` <b>${peso(keptOf(L))}</b> will be saved for ${esc(kept.map(l=>l.name).join(', '))}.`:''} ${peso(total(L,l=>l.ca))} of cash advances will be collected. Hours for this week will be locked.</p><form onsubmit="payWeek(event)">${fundBox(cashOf(L))}${hrEnd('Pay and close week')}</form>`);
}
async function payWeek(ev){
  ev.preventDefault();const w=WK,all=payLines(),L=all.filter(l=>l.gross),out=cashOf(L),id=nid('payrolls').id,was=Object.fromEntries(team().map(e=>[e.id,!!e.saves]));
  if(Number($('#fS').dataset.t)!==out)return uiAlert('The payroll changed while this window was open. Close it, check the amounts, then pay again.');
  const from=fundRead(out);if(from===null)return;const cuts=L.flatMap(l=>payCuts(advOf(l.emp),l.ca)),savers=L.filter(l=>l.saved&&l.net>0);
  const ok=await spendTx('Payroll paid. Payslips are ready to print.',[id],async t=>{
    const ref=fs.doc('timesheets/'+w),sh=(await t.get(ref)).data();if(!sh?.open)throw Error('This week is already paid.');
    if(all.some(l=>l.days.some((h,i)=>h!==(sh.hrs?.[l.emp]?.[i]??null))))throw Error('The hours just changed. Check the payroll, then pay again.');
    const adv=[],pay={};for(const [a] of cuts)adv.push(await t.get(fs.doc('cashAdvances/'+a)));for(const l of savers)pay[l.emp]=await t.get(fs.doc('employeePay/'+l.emp));
    if(adv.some(a=>a.data()?.left!==EMP.adv[a.id]?.left))throw Error('A cash advance just changed. Check the payroll, then pay again.');
    const lines=L.map(l=>l.saved&&l.net>0?{...l,ipon:pay[l.emp].data().ipon+l.net}:l);
    t.set(fs.doc('payrolls/'+id),{week:w,paid:today(),lines,cuts:cuts.map(([adv,amount])=>({adv,amount})),undone:false,...stamp()});t.update(ref,{open:false});
    cuts.forEach(([a,c],i)=>{const left=adv[i].data().left-c;t.update(adv[i].ref,{left,open:left>0})});
    savers.forEach(l=>{t.update(pay[l.emp].ref,{ipon:pay[l.emp].data().ipon+l.net,saves:true});t.update(fs.doc('employees/'+l.emp),{saving:true});t.set(fs.doc(`savings/${id}_${l.emp}`),{emp:l.emp,name:l.name,date:today(),week:w,amount:l.net,note:'',undone:false,...stamp()})});
    all.filter(l=>l.saved!==was[l.emp]&&!savers.includes(l)).forEach(l=>t.update(fs.doc('employeePay/'+l.emp),{saves:l.saved})); // remembered for the next payroll
    putExpense(t,id,{cat:'Payroll',note:weekName(w),amount:out,fromSales:from,src:'payroll'});
    aud(t,'PAYROLL_PAY','payrolls',id,null,{week:weekName(w),employees:L.length,cash:out,saved:keptOf(L),collected:total(L,l=>l.ca)},'');
  });
  if(ok){delete EDITS[w];delete EMP.past[w];soft()}
}
function runView(r){
  return `<div class="bar"><p><span class="tag ok">Paid ${niceDate(r.paid)}</span><span class="sub">Closed by ${esc(r.byName)}. Cash ${peso(cashOf(r.lines))}${keptOf(r.lines)?', saved '+peso(keptOf(r.lines)):''}</span></p>${lastRun()?.id===r.id?`<button onclick="askUndo('${r.id}')">Undo payroll</button>`:''}<button class="p" onclick="printSlips('${r.week}')">Print payslips</button></div><div class="slips">${r.lines.map(l=>paySlip(l,r)).join('')}</div>`;
}
const paySlip=(l,r)=>{const row=(a,b)=>b?`<dt>${a}<dd>${peso(b)}`:'';return `<article class="slip"><b>${esc(l.name)}</b><p>${weekName(r.week)}. Paid ${niceDate(r.paid)}</p>${dayChips(l.days)}<dl><dt>${l.hours} hours at ${peso(l.rate)} a day<dd>${peso(l.basic)}${l.adds.map(a=>row(esc(a.note),a.amount)).join('')}${row('SSS',-l.sss)}${row('PhilHealth',-l.ph)}${row('Pag-IBIG',-l.pi)}${row('Cash advance',-l.ca)}<dt class="t">${l.saved?'Saved to Ipon':'Take-home pay'}<dd class="t">${peso(l.net)}${row('Total saved pay',l.saved&&l.ipon)}${row('Cash advance left',l.bal-l.ca)}</dl><footer>${l.saved?'Agreed to save this pay':'Received by'} (signature and date)</footer></article>`};
const printHtml=h=>{$('#print').innerHTML=`<div class="hrp"><div class="slips">${h}</div></div>`;print()};
const printSlips=w=>{const r=runOf(w);printHtml(r.lines.map(l=>paySlip(l,r)).join(''))};
async function askUndo(id){
  if(!await needCash())return;const r=lastRun();if(r?.id!==id)return uiAlert('Only the payroll paid last can be undone.');
  const used=r.lines.filter(l=>l.saved&&(EMP.pay[l.emp]?.ipon||0)<l.net);
  if(used.length)return uiAlert(`Saved pay from this week was already released to ${used.map(l=>l.name).join(', ')}. Cancel that release under Saved pay first.`);
  hrModal(`<h3>Undo this payroll?</h3><p>Hours will open again and collected cash advances will go back to each balance. Pay saved this week is taken out of Ipon. The cash paid out is put back in cash on hand today, so collect it from the employees first.</p><form onsubmit="undoRun(event,'${id}')"><div class="f"><label>Reason<input id="uW" required></label></div>${hrEnd('Undo payroll')}</form>`);
}
async function undoRun(ev,id){
  ev.preventDefault();const why=$('#uW').value.trim(),r=EMP.runs[id];if(!why)return uiAlert('A reason is required.');if(lastRun()?.id!==id)return uiAlert('Only the payroll paid last can be undone.');
  const ok=await spendTx('Payroll undone.',[],async t=>{
    const ref=fs.doc('payrolls/'+id);if((await t.get(ref)).data()?.undone!==false)throw Error('This payroll was already undone.');
    const saved=r.lines.filter(l=>l.saved&&l.net>0),adv=[],pay=[];for(const c of r.cuts)adv.push(await t.get(fs.doc('cashAdvances/'+c.adv)));for(const l of saved)pay.push(await t.get(fs.doc('employeePay/'+l.emp)));const o=await t.get(fs.doc('expenses/'+id));
    const low=saved.find((l,i)=>pay[i].data().ipon<l.net);if(low)throw Error(`Saved pay was already released to ${low.name}. Cancel that release first.`);
    t.update(ref,{undone:true,undoneWhy:why,undoneByName:me.name,undoneAt:TS});t.update(fs.doc('timesheets/'+r.week),{open:true,final:false});
    r.cuts.forEach((c,i)=>t.update(adv[i].ref,{left:adv[i].data().left+c.amount,open:true}));
    saved.forEach((l,i)=>{const ipon=pay[i].data().ipon-l.net;t.update(pay[i].ref,{ipon});t.update(fs.doc('employees/'+l.emp),{saving:ipon>0});t.update(fs.doc(`savings/${id}_${l.emp}`),{undone:true})});
    putReverse(t,o);aud(t,'PAYROLL_UNDO','payrolls',id,{week:weekName(r.week),cash:cashOf(r.lines),saved:keptOf(r.lines)},null,why);
  });
  if(ok){delete EMP.past[r.week];soft()}
}

/* ---------- hours, entered by an Admin ---------- */
let HOURS=null; // the week as it was when the window opened, so only what was typed here is written
function hoursForm(){
  const sh=HOURS={week:WK,sheet:EMP.sheets[WK]||null,team:team()};if(!sh.team.length)return uiAlert('Add an employee first.');
  hrModal(`<h3>Hours, ${weekName(WK)}</h3><p>Leave a day blank if it is not finished yet. Use 0 for absent.</p><form onsubmit="saveHours(event)"><div class="w"><table class="hrs"><thead><tr><th>Employee${DAYS6.map((d,i)=>`<th>${d}<br><button type="button" onclick="fillDay(${i})" aria-label="Fill blanks for ${d}">Fill</button>`).join('')}</tr></thead><tbody>${sh.team.map(e=>`<tr><td><b>${esc(e.name)}</b>${e.type==='Reliever'?'<small class="sub">Reliever</small>':''}${DAYS6.map((d,i)=>`<td><input type="number" min="0" max="16" step="0.5" inputmode="decimal" data-h="${e.id}" data-d="${i}" aria-label="${d}, ${esc(e.name)}" value="${sh.sheet?.hrs?.[e.id]?.[i]??''}">`).join('')}</tr>`).join('')}</tbody></table></div><p class="sub">Fill puts 8 for regulars and 0 for relievers in the blanks.</p>${hrEnd('Save hours')}</form>`,true);
}
const reopenHours=()=>{const bt=fs.batch();setFinal(bt,WK,false);return send(bt,'Hours are open again.')};
const dayBoxes=i=>[...document.querySelectorAll(`#md [data-d="${i}"]`)];
function fillDay(i){dayBoxes(i).forEach(x=>{if(x.value==='')x.value=usualHours(HOURS.team.find(e=>e.id===x.dataset.h))})}
async function saveHours(ev){
  ev.preventDefault();const {week,sheet,team}=HOURS;
  const part=DAYS6.findIndex((_,i)=>{const n=dayBoxes(i).filter(x=>x.value==='').length;return n&&(n<dayBoxes(i).length||sheet?.saved?.[i])}); // a day is all or nothing, and a saved day cannot be emptied
  if(part>=0){dayBoxes(part).find(x=>x.value==='').focus();return toast(DAYS6[part]+' has blanks. Type the hours, or 0 for absent.')}
  const days=DAYS6.map((_,i)=>i).filter(i=>dayBoxes(i)[0].value!==''),vals={};if(!days.length)return toast('No hours typed yet.');
  days.forEach(i=>dayBoxes(i).forEach(x=>(vals[x.dataset.h]??={})[i]=Number(x.value)));if(Object.values(vals).some(h=>Object.values(h).some(x=>!okHours(x))))return uiAlert('Hours must be 0 to 16, in half hours.');
  const bt=fs.batch();buildHours(bt,week,sheet,team,vals,days,uuid());if(await send(bt,'Hours saved.'))closeM();
}

/* ---------- additional pay ---------- */
const addRow=(a={})=>`<div class="addrow"><label>Reason<input class="aN" list="why" required value="${esc(a.note||'')}" placeholder="Holiday pay"></label><label>Amount<input class="aA" type="number" min="0.01" step="0.01" inputmode="decimal" required value="${a.amount?pe(a.amount):''}" oninput="addTotal()"></label><button type="button" onclick="this.parentNode.remove();addTotal()">Remove</button></div>`;
const addTotal=()=>$('#aT').textContent=peso(total([...document.querySelectorAll('.aA')],x=>toC(x.value)));
function addForm(id){
  const a=EDITS[WK]?.[id]?.adds||[];hrModal(`<h3>Additional pay</h3><p>${esc(EMP.list[id].name)}, ${weekName(WK)}</p><form onsubmit="saveAdds(event,'${id}')"><datalist id="why">${['Holiday pay','Overtime','Bonus','Allowance','Correction from a past week'].map(x=>`<option>${x}</option>`).join('')}</datalist><div id="aL">${(a.length?a:[{}]).map(addRow).join('')}</div><button type="button" onclick="$('#aL').insertAdjacentHTML('beforeend',addRow());$('#aL').lastElementChild.querySelector('input').focus()">+ Add another</button><p style="margin:16px 0 0">Total <b id="aT"></b></p>${hrEnd('Save additional pay')}</form>`);addTotal();
}
function saveAdds(ev,id){ev.preventDefault();ED(id).adds=[...document.querySelectorAll('.addrow')].map(r=>({note:r.querySelector('.aN').value.trim()||'Additional pay',amount:toC(r.querySelector('.aA').value)}));closeM()}

/* ---------- cash advances ---------- */
const advView=()=>{const L=byAt({...EMP.advs,...EMP.adv});return `<p class="owed">Employees owe <b class="${L.length?'due':''}">${peso(total(Object.values(EMP.adv),a=>a.left))}</b></p><div class="card w"><table><thead><tr><th>Date<th>Employee<th>Reason<th>Requested by<th>Recorded by<th class="r">Given<th class="r">Left to collect<th>Actions</tr></thead><tbody>${L.map(a=>`<tr><td>${niceDate(a.date)}<td><b>${esc(a.name)}</b><td>${esc(a.note||'—')}<td>${esc(a.askedBy||'—')}<td>${esc(a.byName)}<td class="r">${peso(a.amount)}<td class="r">${a.undone?'<span class="tag no">Cancelled</span>':a.left?peso(a.left):'<span class="tag ok">Collected</span>'}<td>${a.open&&a.left===a.amount?`<button onclick="cancelAdv('${a.id}')">Cancel</button>`:''}</tr>`).join('')||'<tr><td colspan="8" class="empty">No cash advances yet. Add one here, or approve a request from the hours app.</tr>'}</tbody></table></div>`};
async function advForm(){
  if(!team().length)return uiAlert('Add an employee first.');if(!await needCash())return;
  hrModal(`<h3>Add cash advance</h3><p>Recorded right away, with no approval needed.</p><form onsubmit="saveAdv(event,'${nid('cashAdvances').id}')"><div class="f"><label>Employee<select id="dE" required><option value="">Choose</option>${team().map(e=>`<option value="${e.id}">${esc(e.name)}</option>`).join('')}</select></label><label>Amount<input id="dA" type="number" min="0.01" step="0.01" inputmode="decimal" required oninput="fundSync(toC(this.value))"></label><label>Reason (optional)<input id="dN"></label></div>${fundBox(0)}${hrEnd('Save cash advance')}</form>`);
}
async function saveAdv(ev,id){
  ev.preventDefault();const c=toC($('#dA').value),emp=$('#dE').value,name=EMP.list[emp]?.name,note=$('#dN').value.trim(),from=fundRead(c);if(from===null||!(c>0)||!name)return;
  await spendTx('Cash advance saved and recorded in Expenses.',[id],async t=>{putAdvance(t,id,{emp,name,note},c,from);aud(t,'ADVANCE_ADD','cashAdvances',id,null,{name,amount:c,fromSales:from,note},'')});
}
async function cancelAdv(id){
  if(!await needCash())return;const a=EMP.adv[id];if(a)hrModal(`<h3>Cancel this cash advance?</h3><p>${esc(a.name)} will no longer owe ${peso(a.amount)}. The cash goes back to cash on hand today. Use this only when it was recorded by mistake.</p><form onsubmit="cancelAdvNow(event,'${id}')"><div class="f"><label>Reason<input id="xW" required></label></div>${hrEnd('Cancel cash advance','Keep it')}</form>`);
}
async function cancelAdvNow(ev,id){
  ev.preventDefault();const why=$('#xW').value.trim();if(!why)return uiAlert('A reason is required.');
  await spendTx('Cash advance cancelled.',[],async t=>{
    const a=await t.get(fs.doc('cashAdvances/'+id)),o=await t.get(fs.doc('expenses/'+id)),x=a.data();if(x.undone||x.left!==x.amount)throw Error('Part of this cash advance was already collected or cancelled.');
    t.update(a.ref,{left:0,open:false,undone:true});putReverse(t,o);aud(t,'ADVANCE_CANCEL','cashAdvances',id,{name:x.name,amount:x.amount},null,why);
  });
}

/* ---------- saved pay (Ipon) ---------- */
function savView(){
  const has=team().filter(e=>e.ipon);
  return `<p class="owed">Saved pay we are holding <b class="${has.length?'due':''}">${peso(total(has,e=>e.ipon))}</b></p>
  <div class="card w"><table><thead><tr><th>Employee<th>Next payroll<th class="r">Saved pay<th>Actions</tr></thead><tbody>${has.map(e=>`<tr><td><b>${esc(e.name)}</b><td>${e.saves?'Save again':'Pay in cash'}<td class="r"><b>${peso(e.ipon)}</b><td><button class="p" onclick="askRelease('${e.id}')">Release pay</button></tr>`).join('')||'<tr><td colspan="4" class="empty">No one has saved pay. Uncheck "Pay in cash" in Payroll to save someone\'s pay.</tr>'}</tbody></table></div>
  <h3>History</h3><div class="card w"><table><thead><tr><th>Date<th>Employee<th>What happened<th>Recorded by<th class="r">Amount<th>Actions</tr></thead><tbody>${byAt(EMP.savs).map(x=>`<tr><td>${niceDate(x.date)}<td>${esc(x.name)}<td>${x.week?'Saved from payroll, '+weekName(x.week):'Released in cash'+(x.note?', '+esc(x.note):'')}${x.undone?' <span class="tag no">Cancelled</span>':''}<td>${esc(x.byName)}<td class="r">${x.amount>0?'+':''}${peso(x.amount)}<td>${x.week||x.undone?'':`<button onclick="printRelease('${x.id}')">Print slip</button> <button onclick="cancelRelease('${x.id}')">Cancel</button>`}</tr>`).join('')||'<tr><td colspan="6" class="empty">Nothing yet.</tr>'}</tbody></table></div>`;
}
async function askRelease(id){
  if(!await needCash())return;const e=team().find(x=>x.id===id),b=e?.ipon;if(b)hrModal(`<h3>Release saved pay</h3><p>${esc(e.name)} has <b>${peso(b)}</b> saved.</p><form onsubmit="releasePay(event,'${id}','${nid('savings').id}')"><div class="f"><label>Amount to give now<input id="rA" type="number" min="0.01" max="${pe(b)}" step="0.01" inputmode="decimal" required value="${pe(b)}" oninput="$('#rL').value=peso(${b}-toC(this.value));fundSync(toC(this.value))"></label><label>Left after this<output id="rL">${peso(0)}</output></label><label>Note (optional)<input id="rN"></label></div>${fundBox(b)}${hrEnd('Release pay')}</form>`);
}
async function releasePay(ev,emp,id){
  ev.preventDefault();const c=toC($('#rA').value),name=EMP.list[emp].name,note=$('#rN').value.trim(),from=fundRead(c);if(from===null||!(c>0))return;
  await spendTx(`${peso(c)} released to ${name}.`,[id],async t=>{
    const p=await t.get(fs.doc('employeePay/'+emp)),left=p.data().ipon-c;if(left<0)throw Error('The amount is more than the saved pay.');
    t.update(p.ref,{ipon:left});t.update(fs.doc('employees/'+emp),{saving:left>0});t.set(fs.doc('savings/'+id),{emp,name,date:today(),amount:-c,left,note,undone:false,...stamp()});
    putExpense(t,id,{cat:'Ipon release',note:name+(note?', '+note:''),amount:c,fromSales:from,src:'ipon'});aud(t,'IPON_RELEASE','savings',id,null,{name,amount:c,left},note);
  });
}
const printRelease=id=>{const x=EMP.savs[id];printHtml(`<article class="slip"><b>${esc(x.name)}</b><p>Saved pay released, ${niceDate(x.date)}</p><dl><dt class="t">Cash given<dd class="t">${peso(-x.amount)}<dt>Saved pay left<dd>${peso(x.left)}</dl><footer>Received by (signature and date)</footer></article>`)};
async function cancelRelease(id){
  if(!await needCash())return;const x=EMP.savs[id];hrModal(`<h3>Cancel this release?</h3><p>${peso(-x.amount)} goes back to ${esc(x.name)}'s saved pay. Use this only when it was recorded by mistake.</p><form onsubmit="cancelReleaseNow(event,'${id}')"><div class="f"><label>Reason<input id="xW" required></label></div>${hrEnd('Cancel release','Keep it')}</form>`);
}
async function cancelReleaseNow(ev,id){
  ev.preventDefault();const why=$('#xW').value.trim();if(!why)return uiAlert('A reason is required.');
  await spendTx('Release cancelled.',[],async t=>{
    const s=await t.get(fs.doc('savings/'+id)),x=s.data();if(x.undone)throw Error('This was already cancelled.');const p=await t.get(fs.doc('employeePay/'+x.emp)),o=await t.get(fs.doc('expenses/'+id));
    t.update(s.ref,{undone:true});t.update(p.ref,{ipon:p.data().ipon-x.amount});t.update(fs.doc('employees/'+x.emp),{saving:true});putReverse(t,o);aud(t,'IPON_CANCEL','savings',id,{name:x.name,amount:-x.amount},null,why);
  });
}
