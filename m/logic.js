/* ---------- phone page rules without screens or database, tested by tests/mobile.test.mjs ---------- */
// Draft kinds: s sale, r restock, bi we borrowed, bo we lent.
const fine=v=>{const t=String(v??'').replace(/[,\s]/g,'');return t===''?0:/^-?(\d+\.?\d*|\.\d+)$/.test(t)?toR(t):NaN}; // a price each may hold a fraction of a centavo
const money=v=>Math.round(fine(v));
// A draft line keeps its unit and pack; l.u is 'pack' or 'unit'. asLine gives quantity and price per unit, the way they are saved.
const asLine=l=>packLine(l.unit,l.u==='pack'?l.pk:null,l.qty,fine(l.price)),count=l=>asLine(l).qty||0;
const newDraft=(k,date,keep={})=>({k,date:keep.date||date,mode:keep.mode||'Cash',who:'',whoId:'',acc:'',accId:'',dr:'',po:'',si:'',notes:'',due:'',other:'',del:'',lines:[]});
const lineTotal=l=>lineAmt(count(l),asLine(l).each||0);
const draftTotal=d=>d.lines.reduce((n,l)=>n+lineTotal(l),0)+(d.k==='r'?(money(d.del)||0)+(money(d.other)||0):0);
function checkDraft(d,stock){
  const e={},borrow=d.k[0]==='b';
  if(!d.who.trim())e.who={s:'Pumili ng customer.',r:'Pumili ng supplier.'}[d.k]||'Pumili ng partner store.';
  if(!d.lines.length)e.lines='Magdagdag ng kahit isang item.';
  else if(d.k==='r'&&d.lines.some(l=>l.pk&&!l.u)){const l=d.lines.find(l=>l.pk&&!l.u);e.lines=`Piliin kung ${l.pk.u} o ${l.unit} ang bilang ng ${l.name}.`}
  else if(borrow&&d.lines.some(l=>!(count(l)>0)))e.lines='I-check ang bilang ng bawat item.';
  else if(d.k==='bi'&&d.lines.some(l=>String(l.lp??'').trim()&&!(fine(l.lp)>0)))e.lines='Ang puhunan sa hiniraman ay dapat higit sa ₱0, o iwanang blangko.';
  else if(!borrow&&d.lines.some(l=>!(count(l)>0)||!String(l.price??'').trim()||!(fine(l.price)>=0)||(d.k==='r'&&!(money(l.np)>=0))))e.lines='I-check ang bilang at presyo ng bawat item.';
  else if(d.k==='bo'&&d.lines.some(l=>count(l)>stock(l.pid)))e.lines='Hindi puwedeng magpahiram nang lampas sa stock.';
  if(d.k==='s'&&d.mode==='Lost'&&!d.notes.trim())e.notes='Ilagay ang dahilan.';
  if(d.k==='r'&&!(money(d.del)>=0&&money(d.other)>=0))e.charges='I-check ang delivery at iba pang bayarin.';
  if(borrow&&d.due&&d.due<d.date)e.due='Mas maaga ito sa petsa ng paghiram.';
  return e;
}
const typed=q=>q.toLowerCase().split(/\s+/).filter(Boolean);
const search=(q,ids,P)=>{const w=typed(q);return ids.filter(i=>{const t=`${P[i].name||''} ${P[i].sku||''}`.toLowerCase();return w.every(x=>t.includes(x))})};
// rows are newest first; walking back from the current stock means only the latest rows need loading
const balances=(rows,stock)=>rows.map(r=>{const bal=stock;stock=r3(stock-(r.qty||0));return{...r,bal}});
const mergeUpdates=(old,fresh)=>[...new Map([...old,...fresh].map(u=>[u.id,u])).values()].sort((a,b)=>b.at-a.at).slice(0,20);
const unread=(ups,readAt,uid)=>ups.filter(u=>u.at>readAt&&u.by!==uid).length;
function checkReturn({dir,left,stock,unit},q){
  if(!(left>0))return'Naisauli na ang lahat nito.';
  if(!(qtyOf(q,unit)>0)||q>left)return decOk(unit)?`Ilagay ang bilang na hanggang ${left}.`:`Ilagay ang bilang mula 1 hanggang ${left}.`;
  return dir==='in'&&q>stock?`${Math.max(0,stock)} lang ang stock, kaya iyon lang ang puwedeng isauli.`:'';
}
const addDays=(d,n)=>d&&n?new Date(Date.parse(d)+n*864e5).toISOString().slice(0,10):'';
