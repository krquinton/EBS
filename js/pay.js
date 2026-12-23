/* ---------- pay and cash math, shared by the desktop and the hours app (hours/) ---------- */
// Money is in centavos. A week is named by its Saturday.
const DAYS6=['Mon','Tue','Wed','Thu','Fri','Sat'],CATS=['Gas','Food','Delivery','Supplies','Electricity and water','Internet','Repair','Other'];
const addDay=(d,n)=>new Date(Date.parse(d)+n*864e5).toISOString().slice(0,10);
const weekOf=d=>{const n=new Date(Date.parse(d)).getUTCDay();return addDay(d,n?6-n:-1)}; // Sunday counts with the week that just ended
const shortDay=d=>new Date(Date.parse(d)).toLocaleDateString('en-US',{timeZone:'UTC',month:'short',day:'numeric'});
const weekName=w=>`${shortDay(addDay(w,-5))} to ${shortDay(w)}, ${w.slice(0,4)}`;
const total=(list,f)=>list.reduce((n,x)=>n+f(x),0);
const okHours=h=>typeof h==='number'&&h>=0&&h<=16&&h*2%1===0;
const usualHours=e=>e.type==='Reliever'?0:8;

const payHourly=rate=>Math.round(rate/8); // for display only
const payBasic=(rate,hours)=>Math.round(rate*hours/8); // from the daily rate, so rounding the hourly rate never costs anyone
const payGov=e=>(e.dSss||0)+(e.dPh||0)+(e.dPi||0);
const oldestFirst=(a,b)=>a.date<b.date?-1:a.date>b.date?1:a.id<b.id?-1:1;
// One employee's pay. adds = [{note,amount}], ca = cash advance to deduct (null = suggest), advs = that person's advances.
function payLine(e,sheet,advs,adds=[],ca=null,saved=!!e.saves){
  const days=DAYS6.map((_,i)=>sheet?.hrs?.[e.id]?.[i]??null),hours=total(days,h=>h||0),basic=payBasic(e.rate||0,hours),add=total(adds,a=>a.amount),gross=basic+add,gov=gross>0?payGov(e):0,bal=total(advs,a=>a.left);
  const take=ca??Math.max(0,Math.min(bal,gross-gov));
  return{emp:e.id,name:e.name,type:e.type,rate:e.rate||0,days,hours,basic,adds,add,gross,sss:gov?e.dSss||0:0,ph:gov?e.dPh||0:0,pi:gov?e.dPi||0:0,gov,bal,ca:take,net:gross-gov-take,saved};
}
const badLine=l=>!Number.isInteger(l.net)||l.net<0||l.ca<0||l.ca>l.bal||l.gross<0;
// How much to collect from each advance, oldest first: [[id, amount]]
function payCuts(advs,amount){const cuts=[];for(const a of [...advs].sort(oldestFirst)){const c=Math.min(a.left,amount);if(c>0){cuts.push([a.id,c]);amount-=c}}return cuts}

// Cash on hand = counted at the last closing + everything since. Before the first closing only today counts.
function cashNow({day,last,sales,payments,returns,expenses}){
  const since=x=>x.date<=day&&(last?x.date>last.date:x.date===day),r={open:last?last.count:0};
  r.sales=total(sales.filter(s=>since(s)&&s.mode==='Cash'&&!s.rev&&!s.deleted),s=>s.total||0);
  r.paid=total(payments.filter(p=>since(p)&&!p.cancelled&&p.method==='Cash'),p=>p.amount);
  r.ref=total(returns.filter(x=>since(x)&&!x.cancelled&&x.mode==='Cash'),x=>x.amount||0);
  r.out=total(expenses.filter(since),e=>e.fromSales);
  r.now=r.open+r.sales+r.paid-r.ref-r.out;return r;
}

// Writes only the hours that changed, so two people saving the same week keep each other's work.
// vals[employee][day] = hours, days = the days being saved. Changes to an already saved day go to the audit log.
function buildHours(bt,week,sheet,team,vals,days,saveId){
  const hrs={},before={},after={};
  for(const e of team)for(const d of days){
    const v=vals[e.id][d],old=sheet?.hrs?.[e.id]?.[d];if(v===old)continue;(hrs[e.id]??={})[d]=v;
    if(sheet?.saved?.[d]){before[`${e.name}, ${DAYS6[d]}`]=old??'blank';after[`${e.name}, ${DAYS6[d]}`]=v}
  }
  // An empty map would erase the saved hours, even in a merge, so it is left out.
  bt.set(fs.doc('timesheets/'+week),{week,open:true,...(Object.keys(hrs).length?{hrs}:{}),saved:Object.fromEntries(days.map(d=>[d,true])),saves:{[me.uid]:saveId},by:me.uid,byName:me.name,at:TS},{merge:true});
  if(Object.keys(after).length)aud(bt,'HOURS_EDIT','timesheets',week,before,after,'');
}

// Final = hours are done and waiting for payment. It locks the hours until the week is opened again. bt = a batch or a transaction.
function setFinal(bt,week,on){
  bt.update(fs.doc('timesheets/'+week),{final:on,by:me.uid,byName:me.name,at:TS});
  aud(bt,on?'HOURS_FINAL':'HOURS_REOPEN','timesheets',week,null,{week:weekName(week)},'');
}
