// Sample data and pay math shared by payroll.html (desktop) and payroll-hours.html (phone). Money is in centavos, as in the app.
const TODAY='2026-12-19',THIS=TODAY,DAYS=['Mon','Tue','Wed','Thu','Fri','Sat'],KEY='ebs-payroll-mock4'; // the mockup pretends it is Saturday
let WEEK=THIS; // the week on screen, named by its Saturday
const $=s=>document.querySelector(s);
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>'&#'+c.charCodeAt(0)+';');
const peso=c=>(c<0?'-':'')+'₱'+(Math.abs(c)/100).toLocaleString('en-PH',{minimumFractionDigits:2,maximumFractionDigits:2});
const toC=v=>Math.round(parseFloat(v||0)*100),pe=c=>(c/100).toFixed(2),sum=(a,f)=>a.reduce((t,x)=>t+f(x),0);
const shift=(d,n)=>{const t=new Date(d+'T12:00');t.setDate(t.getDate()+n);return t.toLocaleDateString('en-CA')};
const nice=d=>new Date(d+'T12:00').toLocaleDateString('en-PH',{month:'short',day:'numeric'});
const weekName=sat=>`${nice(shift(sat,-5))} to ${nice(sat)}, ${sat.slice(0,4)}`;
const weekOf=d=>{const n=new Date(d+'T12:00').getDay();return shift(d,n?6-n:-1)}; // Sunday counts with the week that just ended
const sheet0=w=>S.sheets[w]??={hrs:{},saved:[0,0,0,0,0,0],locked:false};
const unpaidWeeks=()=>Object.keys(S.sheets).filter(w=>!S.runs[w]&&Object.values(S.sheets[w].hrs).some(h=>h.some(x=>x>0))).sort();
/* ---------- pay math ---------- */
const hourly=rate=>Math.round(rate/8); // for display only
const payFor=(rate,hours)=>Math.round(rate*hours/8); // from the daily rate, so rounding the hourly rate never costs anyone
const govOf=e=>e.dSss+e.dPh+e.dPi;
const owes=(s,id)=>sum(s.adv.filter(a=>a.emp===id),a=>a.left);
const ipon=(s,id)=>sum(s.sav.filter(x=>x.emp===id),x=>x.amount); // saved pay: weeks put in are plus, releases are minus
function lineFor(s,e,sat,add=0,ca=null){
  const hours=sum(s.sheets[sat]?.hrs[e.id]||[],h=>h||0),basic=payFor(e.rate,hours),gross=basic+add,gov=gross>0?govOf(e):0,bal=owes(s,e.id);
  const take=ca??Math.max(0,Math.min(bal,gross-gov)); // suggest the full balance, but never more than the pay
  return{emp:e.id,name:e.name,type:e.type,rate:e.rate,hours,basic,add,gross,sss:gov&&e.dSss,ph:gov&&e.dPh,pi:gov&&e.dPi,gov,bal,ca:take,net:gross-gov-take};
}
/* ---------- cash and expenses ---------- */
const CATS=['Gas','Food','Delivery','Supplies','Electricity and water','Repair','Other'];
// Cash on hand = counted at the last closing + everything since then. Days that were not closed simply add up.
function drawer(s){
  const last=Object.keys(s.days).filter(d=>d<TODAY).sort().pop(),since=d=>d<=TODAY&&(!last||d>last),C=Object.keys(s.cashIn).filter(since).map(d=>s.cashIn[d]);
  const r={last,open:last?s.days[last].count:0,sales:sum(C,c=>c.cash),paid:sum(C,c=>c.paid),ref:sum(C,c=>c.ref),out:sum(s.exp.filter(e=>since(e.date)),e=>e.fromSales)};
  r.now=r.open+r.sales+r.paid-r.ref-r.out;return r;
}
// Cancelling never deletes: it adds an opposite entry dated today, because that is when the cash comes back.
function reverseExp(s,link,by){const o=s.exp.find(e=>e.link===link&&!e.undone&&e.amount>0);if(!o)return;o.undone=true;s.exp.push({...o,id:'x'+Date.now(),date:TODAY,amount:-o.amount,fromSales:-o.fromSales,note:'Cancelled: '+(o.note||o.cat),by})}
/* ---------- sample data ---------- */
function sample(){
  const E=(id,name,type,rate,contact,email,sss,ph,pi,d=[0,0,0])=>({id,name,type,rate:rate*100,contact,email,address:'Calapan City',start:'2025-02-03',sss,ph,pi,tin:'',dSss:d[0]*100,dPh:d[1]*100,dPi:d[2]*100,active:true});
  const emps=[E('e1','Arnel Bautista','Regular',650,'0917 000 0001','arnel@example.com','00-0000001-1','00-000000001-1','0000-0000-0001',[185,95,50]),
    E('e2','Joy Mercado','Regular',600,'0917 000 0002','joy@example.com','00-0000002-2','00-000000002-2','0000-0000-0002',[170,90,50]),
    E('e3','Rico Salazar','Regular',580,'0917 000 0003','','00-0000003-3','00-000000003-3','0000-0000-0003',[165,85,50]),
    E('e4','Liza Ramos','Regular',560,'0917 000 0004','liza@example.com','00-0000004-4','00-000000004-4','0000-0000-0004',[160,80,50]),
    E('e5','Ben Aquino','Reliever',520,'0917 000 0005','','','','')];
  emps[3].saves=true;const s={emps,sheets:{},runs:{},sav:[],adv:[{id:'a0',emp:'e1',date:'2026-12-09',amount:100000,left:100000,note:'Tuition',by:'Marites'}]};
  const prev=shift(THIS,-7),old=shift(THIS,-14);
  s.sheets[old]={saved:[1,1,1,1,1,1],locked:true,hrs:{e1:[8,8,8,8,8,8],e2:[8,0,8,8,8,8],e3:[8,8,8,8,8,8],e4:[8,8,8,8,8,8],e5:[0,8,0,0,0,0]}};
  s.runs[old]={week:old,paid:old,seq:1,by:'Admin',cuts:[],lines:emps.map(e=>lineFor(s,e,old,0,0)).map(l=>({...l,bal:0}))};
  s.sheets[prev]={saved:[1,1,1,1,1,1],locked:true,hrs:{e1:[8,8,8,8,8,8],e2:[8,8,8,8,8,8],e3:[8,8,0,8,8,8],e4:[8,8,8,8,8,4],e5:[0,0,8,0,0,0]}};
  const lines=emps.map(e=>({...lineFor(s,e,prev,0,e.id==='e1'?50000:0),saved:!!e.saves}));
  s.sav.push({id:'s0',emp:'e4',date:prev,week:prev,amount:lines[3].net,note:'',by:'Admin'});lines[3].ipon=lines[3].net;
  s.adv[0].left=50000;
  s.runs[prev]={week:prev,paid:prev,seq:2,lines,by:'Admin',cuts:[['a0',50000]]};
  s.adv.push({id:'a1',emp:'e3',date:'2026-12-15',amount:150000,left:150000,note:'Medicine',by:'Marites'},{id:'a2',emp:'e5',date:'2026-12-17',amount:50000,left:50000,note:'',by:'Marites'});
  s.sheets[THIS]={saved:[1,1,1,1,1,0],locked:false,hrs:{e1:[8,8,8,8,10,null],e2:[8,8,7.5,8,8,null],e3:[8,8,8,0,8,null],e4:[8,8,8,8,8,null],e5:[0,0,0,8,0,null]}};
  const X=(id,date,cat,note,amount,link)=>({id,date,cat,note,amount:amount*100,fromSales:amount*100,link,by:'Admin'});
  s.exp=[X('x1',old,'Payroll','Nov 30 to Dec 5',sum(s.runs[old].lines,l=>l.net)/100,'run'+old),X('x2','2026-12-09','Cash advance','Arnel Bautista, Tuition',1000,'a0'),X('x3',prev,'Payroll','Dec 7 to Dec 12',sum(s.runs[prev].lines.filter(l=>!l.saved),l=>l.net)/100,'run'+prev),
    X('x4','2026-12-15','Cash advance','Rico Salazar, Medicine',1500,'a1'),X('x5','2026-12-16','Electricity and water','Electric bill',2840),X('x6','2026-12-17','Cash advance','Ben Aquino',500,'a2'),X('x7',TODAY,'Gas','Delivery truck',500)];
  s.cashIn={[TODAY]:{cash:320000,check:420000,charge:860000,paid:150000,ref:35000}};
  s.days={[shift(TODAY,-1)]:{expected:300000,count:300000,taken:1250000,by:'Admin'}};
  s.req=[{id:'q1',type:'CA',emp:'e2',cat:'Cash advance',amount:80000,note:'School project',by:'Marites',time:'9:12 AM',status:'pending'},{id:'q2',type:'EXP',cat:'Delivery',amount:35000,note:'Tricycle to Bayanan',by:'Marites',time:'10:40 AM',status:'pending'},
    {id:'q0',type:'EXP',cat:'Gas',amount:50000,note:'Delivery truck',by:'Marites',time:'8:05 AM',status:'approved',ok:50000}];
  return s;
}
let S;const load=()=>{try{S=JSON.parse(localStorage[KEY])}catch{S=sample()}},save=()=>{try{localStorage[KEY]=JSON.stringify(S)}catch{}};
load();addEventListener('storage',e=>{if(e.key===KEY||e.key===null){load();draw()}}); // the other page changed something
function resetMock(){S=sample();save();location.reload()}
