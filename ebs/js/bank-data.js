/* ---------- checking accounts: math and saving (page: js/bank.js) ---------- */
// bankEntries: one record per check, deposit or other entry. amt = its effect on the balance, in centavos. open = a check that has not cleared.
// meta/banks: per account the starting balance (from = month, start null = none), the change per month (net), interest and tax per year,
// the last check number and the skipped ones. So a balance never needs old entries.
const BANKS={rcbc:'RCBC',mbtc:'Metrobank'},BOOK=50; // a jump of more than BOOK check numbers is a new checkbook
const checkId=(bank,no)=>`${bank}_${Number(no)}`;
const pending=r=>r.kind==='customer'&&r.open; // a customer's check may still bounce, so it is not in the balance yet
const hasBal=a=>a?.start!=null;
const netFrom=(a,test)=>a.start+total(Object.entries(a.net||{}).filter(([m])=>m>a.from&&test(m)),x=>x[1]);

// open = the entries of one account that have not cleared
function bankSums(a,open,day){
  const checks=open.filter(r=>r.kind==='check'),due=checks.filter(r=>r.date<=day),later=checks.filter(r=>r.date>day),wait=open.filter(pending),r={due,later,wait,now:null,bank:null,after:null};
  if(hasBal(a)){r.after=netFrom(a,()=>true);r.now=r.after-total(later,x=>x.amt);r.bank=r.now-total(due,x=>x.amt)}
  return r;
}
const bankBefore=(a,month)=>hasBal(a)&&month>a.from?netFrom(a,m=>m<month):null;
function bankRun(rows,opening){
  let bal=opening;const at=r=>r.at?.toMillis?.()??9e15;
  return [...rows].sort((x,y)=>x.date.localeCompare(y.date)||at(x)-at(y)).map(r=>({...r,bal:r.void||pending(r)?null:bal+=r.amt}));
}

const padLike=(n,no)=>String(n).padStart(no.length,'0');
const nextCheck=a=>a?.last?padLike(Number(a.last)+1,a.last):'';
function useNumber(a,no){
  const n=Number(no),last=Number(a?.last||0),miss={...a?.miss};delete miss[n];
  if(a?.last&&n<last&&last-n<=BOOK)return{last:a.last,miss}; // an older number of the same checkbook
  if(a?.last&&n>last&&n-last<=BOOK)for(let i=last+1;i<n;i++)miss[i]=true;
  return{last:no,miss};
}
function freeNumber(a,no){
  const n=Number(no),miss={...a?.miss};if(!a?.last)return{last:'',miss};
  if(n===Number(a.last)){let k=n-1;while(miss[k])delete miss[k--];return{last:padLike(k,a.last),miss}} // the numbers it skipped were not skipped after all
  if(n<Number(a.last)&&Number(a.last)-n<=BOOK)miss[n]=true;
  return{last:a.last,miss};
}
// Shares the tax over the deliveries by amount. cuts = [[id, amount]]
function splitTax(cuts,wht){
  const sum=total(cuts,c=>c[1]),out=cuts.map(c=>Math.floor(wht*c[1]/sum));let left=wht-total(out,x=>x);
  for(let i=0;left>0&&i<out.length;i++)if(out[i]<cuts[i][1]){out[i]++;left--}
  return out;
}

/* ---------- saving: one transaction each, so the entry, the totals and the linked payment never disagree ---------- */
const banksRef=()=>fs.doc('meta/banks'),entryRef=id=>fs.doc('bankEntries/'+id);
const refuse=m=>{uiAlert(m);return false},MOVED='This changed on another device. Check the page, then try again.';
const getAcct=async(t,bank)=>(await t.get(banksRef())).data()?.list?.[bank]||{};
// sign -1 takes an entry back out. nums = the result of useNumber or freeNumber, old = the account before it
function putTotals(t,bank,{amt=0,date,gross=0,tax=0,start=0},sign=1,nums,old){
  const x={};if(start)x.start=inc(sign*start);if(amt)x.net={[date.slice(0,7)]:inc(sign*amt)};if(gross){x.int={[date.slice(0,4)]:inc(sign*gross)};x.tax={[date.slice(0,4)]:inc(sign*tax)}}
  if(nums){
    const miss={...nums.miss};for(const k in old.miss||{})if(!miss[k])miss[k]=firebase.firestore.FieldValue.delete();
    x.last=nums.last;if(Object.keys(miss).length)x.miss=miss; // an empty map would erase the saved one, even in a merge
  }
  if(Object.keys(x).length)t.set(banksRef(),{list:{[bank]:x},...stamp()},{merge:true});
}
const badNo=no=>!/^\d{1,15}$/.test(no)||!Number(no);

// cuts = [[restock id, amount taken off its balance]], for kind 'sup'
function saveCheck({bank,no,date,kind,who='',note='',amount=0,cat,supplier,cuts=[],wht=0}){
  who=who.trim();note=note.trim();
  if(badNo(no))return refuse('Type the check number, digits only.');if(!date)return refuse('Type the date on the check.');
  if(kind==='sup'){
    if(!cuts.length)return refuse('Tick at least one delivery.');const gross=total(cuts,c=>c[1]);if(!cuts.every(c=>c[1]>0))return refuse('Type an amount above zero.');
    if(!(wht>=0&&wht<gross))return refuse('Tax withheld must be from ₱0.00 up to less than the amount.');amount=gross-wht;who=supplier.name;
  }else{if(!who)return refuse('Type who the check is paid to.');if(!(amount>0))return refuse('Type an amount above zero.')}
  const id=checkId(bank,no),exp=kind==='exp'?nid('expenses').id:'',taxes=kind==='sup'?splitTax(cuts,wht):[];
  return spendTx('Check saved.',[],async t=>{
    if((await t.get(entryRef(id))).exists)throw Error(`${BANKS[bank]} check ${no} is already recorded.`);
    const a=await getAcct(t,bank),rows=[],pays=[];
    if(kind==='sup')for(const [rid,gross] of cuts){const r=(await t.get(fs.doc('restocks/'+rid))).data();if(!r||!isUnpaid(r)||gross>saleBalance(r))throw Error('A delivery was paid or changed on another device. Close this window and try again.');rows.push(r)}
    rows.forEach((r,i)=>{
      const [rid,gross]=cuts[i],w=taxes[i],p=nid('supplierPayments');pays.push({id:p.id,doc:rid,amount:gross});
      t.set(fs.doc('supplierPayments/'+p.id),{restock:rid,supplierId:supplier.id,supplier:who,amount:gross-w,wht:w,method:'Check',ref:no,date:today(),checkDate:date,check:id,...(w?{base:taxBase(gross,supplier),cert:''}:{}),...stamp()});
      t.update(fs.doc('restocks/'+rid),{paid:inc(gross),open:gross<saleBalance(r)});
    });
    if(rows.length)note='Invoice '+rows.map(r=>r.ref||'(none)').join(', ')+(wht?`, tax withheld ${peso(wht)}`:'');
    if(exp)putExpense(t,exp,{cat,note:[who,note,`${BANKS[bank]} check ${no}`].filter(Boolean).join(', '),amount,fromSales:0,src:'check'});
    t.set(entryRef(id),{bank,date,kind:'check',amt:-amount,no,who,note,open:true,void:false,pays,exp,...stamp()});
    putTotals(t,bank,{amt:-amount,date},1,useNumber(a,no),a);
    aud(t,'CHECK_ISSUE','bankEntries',id,null,{bank:BANKS[bank],check:no,to:who,amount,date,note},'');
  },kind==='exp');
}

// id is made when the form opens, so trying again after a lost answer never saves twice
function saveBankEntry({id=nid('bankEntries').id,bank,kind,date,amount,tax=0,note=''}){
  if(!(amount>0))return refuse('Type an amount above zero.');if(!date||date>today())return refuse('The date cannot be in the future.');
  if(kind!=='interest')tax=0;if(!(tax>=0&&tax<=amount))return refuse('Tax cannot be more than the interest.');note=note.trim();
  const amt=['deposit','interest'].includes(kind)?amount-tax:-amount,charge=kind==='charge',e={amt,date,...(kind==='interest'?{gross:amount,tax}:{})};
  return spendTx('Entry saved.',charge?[id]:[],async t=>{
    if((await t.get(entryRef(id))).exists)throw Error('This was already saved.');
    if(charge)putExpense(t,id,{cat:'Bank charges',note:[BANKS[bank],note].filter(Boolean).join(', '),amount,fromSales:0,src:'check'});
    t.set(entryRef(id),{bank,kind,no:'',who:'',note,open:false,void:false,pays:[],exp:charge?id:'',...e,...stamp()});putTotals(t,bank,e);
    aud(t,'BANK_ENTRY','bankEntries',id,null,{bank:BANKS[bank],kind,amount,tax,date,note},'');
  },charge);
}

function voidNumber(bank,no){
  if(badNo(no))return refuse('Type the check number, digits only.');const id=checkId(bank,no);
  return spendTx(`Check ${no} marked as void.`,[],async t=>{
    if((await t.get(entryRef(id))).exists)throw Error(`${BANKS[bank]} check ${no} is already recorded.`);const a=await getAcct(t,bank);
    t.set(entryRef(id),{bank,date:today(),kind:'check',amt:0,no,who:'',note:'Spoiled or not used',open:false,void:true,pays:[],exp:'',...stamp()});
    putTotals(t,bank,{},1,useNumber(a,no),a);aud(t,'CHECK_VOID','bankEntries',id,null,{bank:BANKS[bank],check:no},'Spoiled or not used');
  },false);
}

// date = the day a customer's check entered the account. Our own checks were already deducted on their date.
function setCleared(id,on,date){
  return spendTx(on?'Check cleared.':'The check is not cleared again.',[],async t=>{
    const e=(await t.get(entryRef(id))).data();if(!e||e.void||e.open!==on)throw Error(MOVED);
    if(e.kind==='customer'){
      if(!e.bank)throw Error('Choose the account first.');
      if(on){if(!date||date>today())throw Error('The date cannot be in the future.');if(date<e.got)throw Error('The date is before the date on the check.')}
      t.update(entryRef(id),{open:!on,date:on?date:e.got});putTotals(t,e.bank,{amt:e.amt,date:on?date:e.date},on?1:-1);
    }else{if(on&&e.date>today())throw Error(`This check is dated ${niceDate(e.date)}.`);t.update(entryRef(id),{open:!on})}
    aud(t,on?'CHECK_CLEAR':'CHECK_UNCLEAR','bankEntries',id,null,{bank:BANKS[e.bank],check:e.no,name:e.who,amount:Math.abs(e.amt)},'');
  },false);
}
function depositCheck(id,bank){
  return spendTx(`The check is in ${BANKS[bank]}, waiting to clear.`,[],async t=>{
    const e=(await t.get(entryRef(id))).data();if(!e||e.void)throw Error(MOVED);if(!e.open)throw Error('This check already cleared.');
    t.update(entryRef(id),{bank});aud(t,'CHECK_DEPOSIT','bankEntries',id,{bank:BANKS[e.bank]||''},{bank:BANKS[bank],check:e.no,name:e.who},'');
  },false);
}

// how: 'void' keeps the entry on the list (for a customer's check: it bounced), 'delete' removes one that was typed wrong
function cancelEntry(id,how,why){
  if(!why?.trim())return refuse('A reason is required.');
  return spendTx(how==='void'?'Cancelled.':'Entry removed.',[],async t=>{
    const e=(await t.get(entryRef(id))).data();if(!e)throw Error(MOVED);const cust=e.kind==='customer',gone=how==='delete';
    if(cust&&gone)throw Error('A customer check cannot be removed. Mark it as bounced.');if(e.void&&!gone)throw Error('This is already void.');
    if(!e.void&&!e.open&&['check','customer'].includes(e.kind))throw Error('This check is marked as cleared. Undo that first.');
    const a=e.kind==='check'?await getAcct(t,e.bank):null,undo=[];let exp=null;
    if(!e.void){
      const [pay,doc]=cust?['payments','sales']:['supplierPayments','restocks'];
      for(const p of e.pays||[]){const x=await t.get(fs.doc(pay+'/'+p.id)),d=await t.get(fs.doc(doc+'/'+p.doc));if(x.exists&&!x.data().cancelled)undo.push([x,d,p.amount])}
      if(e.exp){const o=await t.get(fs.doc('expenses/'+e.exp));if(o.exists&&!o.data().undone){await dayOpen(t);exp=o}}
    }
    for(const [x,d,amount] of undo){
      t.update(x.ref,{cancelled:true,...(cust?{at:TS}:{})}); // the new time makes other devices read it again
      if(d.exists){const r=d.data(),dead=r.reversed||r.rev||r.deleted;t.update(d.ref,{paid:inc(-amount),...(dead?{}:{open:saleBalance({...r,paid:(r.paid||0)-amount})>0})})}
    }
    if(exp)putReverse(t,exp);
    if(gone)t.delete(entryRef(id));else t.update(entryRef(id),{open:false,void:true,why:why.trim()});
    const counted=!e.void&&!cust,early=a&&!gone&&hasBal(a)&&e.date.slice(0,7)<=a.from; // already taken off the starting balance, so the money goes back there
    if(counted||gone)putTotals(t,e.bank,counted?{amt:e.amt,date:e.date,gross:e.gross,tax:e.tax,start:early?e.amt:0}:{},-1,a&&gone?freeNumber(a,e.no):null,a);
    aud(t,cust?'CHECK_BOUNCE':e.kind!=='check'?'BANK_ENTRY_DELETE':gone?'CHECK_DELETE':'CHECK_VOID','bankEntries',id,{bank:BANKS[e.bank]||'',kind:e.kind,check:e.no,name:e.who,amount:Math.abs(e.amt),date:e.date,note:e.note||''},null,why.trim());
  },false);
}

// start = null turns the balance off. from = "YYYY-MM", the balance is the one at the end of that month
function saveStart(bank,start,from){
  if(start!==null&&(!Number.isInteger(start)||!from))return refuse('Type the balance and choose the month.');
  return spendTx('Saved.',[],async t=>{const a=await getAcct(t,bank);t.set(banksRef(),{list:{[bank]:{start,from}},...stamp()},{merge:true});aud(t,'BANK_START','bankEntries',bank,{start:a.start??null,from:a.from||''},{start,from},'')},false);
}
