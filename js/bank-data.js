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
