/* ---------- units: quantities, packs and line amounts. No page or database code; shared by the desktop and the phone page (m/) ---------- */
// Stock, cost and price are per unit (kg). A product may also have a pack (box) with size units in it, for buying and selling.
const r3=n=>Math.round((n||0)*1000)/1000; // repeated decimal increments drift (0.1 + 0.2)
const decOk=u=>['kg','m','ft'].includes(String(u||'').trim().toLowerCase()); // the only units sold in parts
const fits=(n,unit)=>r3(n)===n&&(decOk(unit)||Number.isInteger(n));
// A typed quantity, or NaN when it is not a number or this unit does not allow it. Never cut to a whole number.
const qtyOf=(v,unit)=>{const t=String(v??'').trim(),n=/^(\d+\.?\d*|\.\d+)$/.test(t)?Number(t):NaN;return fits(n,unit)?n:NaN};
const badQty=unit=>decOk(unit)?'Check the quantity. Up to 3 decimals are allowed.':`Check the quantity. It must be a whole number${unit?' of '+unit:''}.`;
const lineAmt=(q,each)=>Math.round(q*each+1e-6); // whole centavos, once per line; the small gap absorbs decimal rounding
const backAmt=(each,before,q)=>lineAmt(r3(before+q),each)-lineAmt(before,each); // so partial returns add up to exactly the line
// Money each may hold a fraction of a centavo: a ₱132 box of 1,000 rivets is 13.2 centavos a piece.
const toR=v=>Math.round(parseFloat(v||0)*1e6)/1e4;
const pr=c=>{const n=Math.round(c*1e4)/1e4;return Number.isInteger(n)?pe(n):String(+(n/100).toFixed(6))};
const rate=c=>Math.abs(c)<1000&&!Number.isInteger(c)?'₱'+(c/100).toLocaleString('en-PH',{minimumFractionDigits:2,maximumFractionDigits:4}):peso(c);
const cr=c=>Math.abs(c)<1000?Math.round(c*1e4)/1e4:Math.round(c); // average cost: a fraction matters only below ₱10
// What was typed, turned into a stored line. pack = {u,size} when the pack was chosen; pk keeps what was typed.
function packLine(unit,pack,q,each){
  if(!pack)return{qty:qtyOf(q,unit),each};
  const n=qtyOf(q,'kg'),qty=r3(n*pack.size);return{qty:n>0&&fits(qty,unit)?qty:NaN,each:each/pack.size,pk:{u:pack.u,q:n,size:pack.size}};
}
const shown=(l,each,unit='')=>l.pk?{q:l.pk.q,u:l.pk.u,each:each*l.pk.size}:{q:l.qty,u:unit,each}; // a line the way it was typed
const packErr=(unit,pack,size)=>!pack&&!size?'':!pack?'Enter the buy unit too, or clear its quantity.':pack.toLowerCase()===unit.toLowerCase()?'The buy unit must be different from the unit.':!(qtyOf(size,unit)>0)?`Enter how many ${unit||'units'} are in one ${pack}.`:'';
const packText=(p,n)=>{if(!p?.pack||!(n>=p.size))return'';const k=Math.floor(n/p.size+1e-9),left=r3(n-k*p.size);return`${k} ${p.pack}${left?` + ${left} ${p.unit}`:''}`};
const costOdd=(now,last)=>last>0&&now>0&&(now>last*3||now<last/3); // box price typed as a kilo price, or the reverse
