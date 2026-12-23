/* ---------- monthly bills, a card on the Expenses page ---------- */
// All bills are one record, so opening Expenses reads 1 more document. next = month to pay "YYYY-MM", amount 0 = changes every month.
let BILLS=null,BILL_ERR='',billsOn=false;
const billsRef=()=>fs.doc('meta/bills');
const nextMonth=m=>addDay(m+'-28',4).slice(0,7);
const dueDate=b=>b.next+'-'+String(Math.min(b.day,+addDay(nextMonth(b.next)+'-01',-1).slice(8))).padStart(2,'0'); // the 31st becomes the last day of a short month
const monthName=m=>new Date(m+'-01').toLocaleDateString('en-US',{timeZone:'UTC',month:'long',year:'numeric'});
const billBack=(b,x)=>!!b&&b.next===nextMonth(x.month); // x = a payment. False when a later month is already paid
const putBill=(t,id,b)=>t.set(billsRef(),{list:{[id]:b},...stamp()},{merge:true});

function watchBills(){
  if(billsOn)return;billsOn=true;BILL_ERR='';
  const show=()=>{if(cur==='expenses')soft()};
  billsRef().onSnapshot(s=>{if(s.exists||!s.metadata.fromCache)BILLS=s.data()?.list||{};show()},e=>{billsOn=false;BILL_ERR=e.message;show()});
}
function billsCard(){
  const rows=Object.entries(BILLS||{}).filter(([,b])=>b.next).map(([id,b])=>({...b,id,due:dueDate(b)})).sort((a,b)=>a.due.localeCompare(b.due)); // no next = removed on another device while it was edited here
  const tag=d=>d<today()?' <span class="tag no">Overdue</span>':d===today()?' <span class="tag lo">Due today</span>':'';
  return `<div class="card w"><div class="page-head"><h3 style="margin:0">Monthly bills</h3>${BILLS?'<button onclick="billForm()">+ Add bill</button>':''}</div>
  ${BILL_ERR?`<div class="note no" role="alert">Monthly bills could not be loaded: ${esc(BILL_ERR)}</div>`:!BILLS?'<p class="sub">Loading bills…</p>':!rows.length?'<p class="sub">No bills yet. Add the ones you pay every month, like electricity, internet and water.</p>':`<table><thead><tr><th>Bill<th>Category<th>Due<th class="r">Amount<th>Actions</tr></thead><tbody>${rows.map(b=>`<tr><td><b>${esc(b.name)}</b><td>${esc(b.cat)}<td>${niceDate(b.due)}${tag(b.due)}<td class="r">${b.amount?peso(b.amount):`Varies${b.last?`<small class="sub">Last ${peso(b.last)}</small>`:''}`}<td><button class="p" aria-label="Pay ${esc(b.name)}" onclick="payBill('${b.id}')">Pay</button> <button aria-label="Edit ${esc(b.name)}" onclick="billForm('${b.id}')">Edit</button> <button aria-label="Remove ${esc(b.name)}" onclick="dropBill('${b.id}')">Remove</button></tr>`).join('')}</tbody></table>`}</div>`;
}

function billForm(id){
  const b=id?BILLS[id]:null;if(id&&!b)return;
  hrModal(`<h3>${b?'Edit bill':'Add monthly bill'}</h3><form onsubmit="saveBill(event,'${id||nid('expenses').id}',${!b})"><div class="f"><label>Name<input id="bN" required value="${esc(b?.name)}"></label><label>Category<select id="bC">${CATS.map(c=>`<option${c===b?.cat?' selected':''}>${c}</option>`).join('')}</select></label><label>Next due date<input id="bD" type="date" required value="${b?dueDate(b):''}"></label><label>Amount every month<input id="bA" type="number" min="0.01" step="0.01" inputmode="decimal" value="${b?.amount?pe(b.amount):''}" aria-describedby="bH"></label></div><p class="sub" id="bH">Leave the amount blank if it changes every month, like electricity. The bill repeats every month on the same day.</p>${hrEnd('Save bill')}</form>`);
}
async function saveBill(ev,id,isNew){
  ev.preventDefault();const d=$('#bD'),b={name:$('#bN').value.trim(),cat:$('#bC').value,amount:toC($('#bA').value)};if(!b.name)return uiAlert('Type the name of the bill.');
  if(d.value!==d.defaultValue)Object.assign(b,{day:+d.value.slice(8),next:d.value.slice(0,7)}); // only when changed, so an edit never undoes a payment made on another device
  const bt=fs.batch();putBill(bt,id,b);aud(bt,isNew?'BILL_ADD':'BILL_EDIT','bills',id,isNew?null:BILLS[id],b,'');
  if(await send(bt,'Bill saved.'))closeM();
}
async function dropBill(id){
  const b=BILLS[id];if(!b||!await uiConfirm(`Remove ${b.name} from the monthly bills? Past payments stay in Expenses.`))return;
  const bt=fs.batch();putBill(bt,id,firebase.firestore.FieldValue.delete());aud(bt,'BILL_REMOVE','bills',id,b,null,'');await send(bt,'Bill removed.');
}

async function payBill(id){
  if(!await needCash())return;const b=BILLS[id];if(!b)return;
  hrModal(`<h3>Pay ${esc(b.name)}</h3><p>For ${monthName(b.next)}, due ${niceDate(dueDate(b))}.${b.last?` Last payment: ${peso(b.last)}.`:''}</p><form onsubmit="payNow(event,'${id}','${b.next}','${nid('expenses').id}')"><div class="f"><label>Amount<input id="dA" type="number" min="0.01" step="0.01" inputmode="decimal" required value="${b.amount?pe(b.amount):''}" oninput="fundSync(toC(this.value))"></label></div>${fundBox(b.amount)}${hrEnd('Record payment')}</form>`);
}
async function payNow(ev,id,month,exp){
  ev.preventDefault();const amount=toC($('#dA').value),fromSales=fundRead(amount);if(fromSales===null||!(amount>0))return;
  await spendTx('Paid. Recorded in Expenses.',[exp],async t=>{
    const b=(await t.get(billsRef())).data()?.list?.[id];if(!b?.next)throw Error('This bill was removed.');if(b.next!==month)throw Error(`This bill changed on another device. It may already be paid for ${monthName(month)}.`);
    const note=`${b.name}, ${monthName(month)}`;putExpense(t,exp,{cat:b.cat,note,amount,fromSales,src:'bill',bill:id,month});
    putBill(t,id,{next:nextMonth(month),last:amount});aud(t,'BILL_PAY','expenses',exp,null,{cat:b.cat,note,amount,fromSales},'');
  });
}
