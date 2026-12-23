/* ---------- analytics page (look: mockups/analytics.html) ---------- */
let ANL=null,ANLV={tab:'now',days:7,kind:'all',who:'all'},ANL_BUSY=false,ANL_ERR='',ANL_PREV=0,LANG=localStorage.lang==='tl'?'tl':'en';
const tx=(en,tl)=>LANG==='tl'?tl:en;
const anlPeso=c=>'₱'+Math.round(c/100).toLocaleString('en-PH');
const anlDay=(d,o={month:'short',day:'numeric'})=>new Date(d+'T00:00:00Z').toLocaleDateString(LANG==='tl'?'fil-PH':'en-PH',{timeZone:'UTC',...o});
const anlTime=ms=>new Date(ms).toLocaleTimeString('en-PH',{timeZone:'Asia/Manila',hour:'numeric',minute:'2-digit'});
const anlWhen=ms=>{const d=anlDate(ms),n=anlGap(d,today());return (n===0?tx('Today','Ngayon'):n===1?tx('Yesterday','Kahapon'):anlDay(d,{weekday:'short',month:'short',day:'numeric'}))+', '+anlTime(ms)};
const anlAgo=n=>n===0?tx('Today','Ngayon'):n===1?tx('1 day','1 araw'):tx(`${n} days`,`${n} araw`);
const anlHour=h=>`${h%12||12} ${h<12?'AM':'PM'}`;
const anlSome=(a,n=3)=>a.slice(0,n).join('; ')+(a.length>n?tx(`; and ${a.length-n} more`,`; at ${a.length-n} pa`):'');
async function anlLoad(){
  if(ANL_BUSY)return;ANL_BUSY=true;
  if(ANL?.uid!==me.uid){ANL=anlRead(me.uid);ANL_PREV=ANL.seen}
  if(cur==='analytics')render();
  try{await anlSync(ANL);ANL_ERR='';
    try{const d=await fs.doc('meta/pricing').get({source:'server'});if(d.exists)ANL.minUp=d.data().minUp;else delete ANL.minUp}catch(e){if(e.code==='permission-denied')delete ANL.minUp} // offline keeps the last known minimum, or 10%
    ANL.seen=Date.now();anlStore(ANL)}
  catch(e){ANL_ERR=e.code==='permission-denied'?tx('Your account cannot read all of this data yet. The Firestore rules may need an update.','Hindi pa mabasa ng account mo ang lahat ng data. Baka kailangang i-update ang Firestore rules.'):tx('Could not get the newest records. Check the internet connection, then press Refresh.','Hindi makuha ang pinakabagong records. Tingnan ang internet, saka pindutin ang I-refresh.')}
  finally{ANL_BUSY=false}
  if(cur==='analytics')render();
}
function anlSet(k,v){ANLV[k]=v;render();$(`[data-anl="${k}:${v}"]`)?.focus()}
function anlLang(l){LANG=l;try{localStorage.lang=l}catch(_){}render();$(`[data-anl="lang:${l}"]`)?.focus()}
async function anlCheck(id,on){
  const c={on,by:me.uid,byName:me.name,at:TS},bt=fs.batch();bt.set(fs.doc('checks/'+id),c);
  if(await send(bt,on?tx('Marked as checked.','Na-check na.'):tx('Back on the list.','Naibalik sa listahan.'))){ANL.checks[id]={on,byName:me.name,at:Date.now()};anlStore(ANL);if(cur==='analytics')render()}
}
// pid '' is the minimum for all items
async function anlSetMin(pid){
  const p=P[pid],old=pid?p.minUp??null:anlMinOf(ANL),v=await uiPrompt(pid?tx(`Lowest markup allowed for ${p.name}, in %. Leave blank to use the minimum for all items (${anlMinOf(ANL)}%).`,`Pinakamababang patong ng ${p.name}, sa %. Iwanang blangko para gamitin ang minimum sa lahat (${anlMinOf(ANL)}%).`):tx('Lowest markup allowed for all items, in %. Items with their own minimum do not change.','Pinakamababang patong sa lahat ng paninda, sa %. Hindi magbabago ang may sariling minimum.'),old??'');if(v===null)return;
  const n=anlPct(v);if(Number.isNaN(n)||(n===null&&!pid))return uiAlert(tx('Enter a number from 0 to 1000.','Maglagay ng numero mula 0 hanggang 1000.'));if(n===old)return;
  const bt=fs.batch();
  if(pid)bt.update(fs.doc('products/'+pid),{minUp:n??firebase.firestore.FieldValue.delete()});else bt.set(fs.doc('meta/pricing'),{minUp:n,by:me.uid,byName:me.name,at:TS});
  aud(bt,'MIN_MARKUP',pid?'products':'meta',pid||'pricing',{minUp:old},{minUp:n});
  if(await send(bt,tx('Minimum saved.','Na-save ang minimum.'))){
    if(!pid){ANL.minUp=n;anlStore(ANL)}else if(P[pid]){if(n===null)delete P[pid].minUp;else P[pid].minUp=n} // offline, the product listener comes after this
    if(cur==='analytics')render()}
}
const anlRead1=b=>{b.closest('.card').querySelector('.read').textContent=b.dataset.read};

/* pieces */
const anlNum=(l,v,s='')=>`<div><span>${l}</span><b>${v}</b><small>${s}</small></div>`;
const anlTable=(h,rows,none)=>rows.length?`<div class="w"><table><thead><tr>${h.map(([x,r])=>`<th${r?' class="r"':''}>${x}</th>`).join('')}</tr></thead><tbody>${rows.map(r=>`<tr>${r.map((c,i)=>`<td${h[i][1]?' class="r"':''}>${c}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`:`<p class="mute">${none}</p>`;
const anlBar=(l,v,mx)=>`<div class="hbar"><span>${l}</span><div><i style="width:${mx?Math.max(0,v/mx*100):0}%"></i></div><b>${anlPeso(v)}</b></div>`;
const anlSeg=(k,label,opts)=>`<div class="seg" role="group" aria-label="${label}">${opts.map(([v,l])=>`<button type="button" data-anl="${k}:${esc(v)}" aria-pressed="${String(ANLV[k])===String(v)}" onclick="anlSet('${k}',${typeof v==='number'?v:`'${esc(v)}'`})">${l}</button>`).join('')}</div>`;
const anlChart=(vals,labels,texts)=>{const mx=Math.max(1,...vals),n=vals.length-1;return `<p class="read" aria-live="polite">${texts[n]}</p><div class="bars">${vals.map((v,i)=>`<button type="button" class="${i===n?'now':''}" data-read="${texts[i]}" aria-label="${texts[i]}" onclick="anlRead1(this)" onmouseenter="anlRead1(this)" onfocus="anlRead1(this)"><i style="height:${Math.max(0,v/mx*100)}%"></i></button>`).join('')}</div><div class="axis" aria-hidden="true">${labels.map(l=>`<span>${l}</span>`).join('')}</div>`};

const anlPc=v=>+v.toFixed(2)+'%';
const anlMinBtn=(pid,name)=>can('price')?` <button type="button" onclick="anlSetMin('${esc(pid)}')" aria-label="${tx('Change minimum','Baguhin ang minimum')}: ${esc(name)}">${tx('Change','Baguhin')}</button>`:'';

/* problems in words: [title, what happened, why it matters, what to do, tab with details] */
const ANL_ISSUE={
 cancel(i){const n=i.items.length,w=esc(i.who),l=anlSome(i.items.map(x=>`DR ${esc(x.sale?.dr||x.before?.dr||'—')}, ${anlPeso(x.amount)}, ${anlWhen(x.at)}${x.reason?` ("${esc(x.reason)}")`:''}`));return [
  tx(`${w} cancelled ${n} ${n===1?'sale':'sales'}`,`${n} benta ang kinansela ni ${w}`),l+'.',
  tx('A cancelled sale puts the items back in the count, but the items or the money may already be gone.','Bumabalik sa bilang ang paninda kapag kinansela, pero baka wala na ang paninda o ang pera.'),
  tx('Check the receipts and count those items on the shelf.','Tingnan ang mga resibo at bilangin ang mga panindang iyon sa istante.'),'staff']},
 debt(i){const o=i.owe,c=esc(o.name);return [
  tx(`${c} has an old debt and is still buying on credit`,`May lumang utang ang ${c} at umuutang pa rin`),
  tx(`The oldest unpaid sale is ${o.oldest} days old. ${o.lastPay?`The last payment was on ${anlDay(o.lastPay)}.`:'There is no payment in the last 60 days.'} New credit in the last 7 days: ${anlPeso(o.fresh.reduce((n,s)=>n+s.total,0))}.`,`${o.oldest} araw na ang pinakamatagal na utang. ${o.lastPay?`Huling bayad: ${anlDay(o.lastPay)}.`:'Walang bayad sa huling 60 araw.'} Bagong utang sa huling 7 araw: ${anlPeso(o.fresh.reduce((n,s)=>n+s.total,0))}.`),
  tx('The debt is growing while the old part stays unpaid.','Lumalaki ang utang habang hindi pa bayad ang luma.'),
  tx('Call them, and tell staff to stop their credit until they pay.','Tawagan sila, at sabihan ang staff na huwag munang magpautang hangga\'t hindi nagbabayad.'),'owe']},
 low(i){const n=i.items.length,out=i.items.filter(p=>p.left<=0).length;return [
  tx(`${n} ${n===1?'item is':'items are'} out or will run out within a week`,`${n} paninda ang ubos na o mauubos sa loob ng isang linggo`),
  anlSome(i.items.map(p=>`${esc(p.name)}: ${p.left<=0?tx('out','ubos na'):tx(`about ${p.days} days left`,`mga ${p.days} araw na lang`)}`))+'.',
  out?tx('Customers who cannot find an item buy elsewhere.','Sa iba bibili ang customer kapag wala ang hanap nila.'):tx('These items are selling now.','Mabenta ang mga ito ngayon.'),
  tx('Order these. The suggested quantities are in Stock.','Umorder na. Nasa Paninda ang mungkahing dami.'),'stock']},
 count(i){const n=i.items.length,w=esc(i.who);return [
  tx(`${w} lowered the stock count of ${n} ${n===1?'item':'items'} by hand`,`Binawasan ni ${w} nang mano-mano ang bilang ng ${n} paninda`),
  anlSome(i.items.map(l=>tx(`${esc(l.name)}: from ${l.before.stock} to ${l.after.stock}`,`${esc(l.name)}: mula ${l.before.stock} naging ${l.after.stock}`)+(l.reason?` ("${esc(l.reason)}")`:'')))+'.',
  tx('These items were not sold and not recorded as lost. The amount is what we paid for them.','Hindi ito naibenta at hindi nailistang nawala. Puhunan ang halagang nakasulat.'),
  tx('Ask someone else to count the same items again.','Ipabilang ulit sa ibang tao ang mga panindang ito.'),'staff']},
 under(i){const n=i.items.length;return [
  tx(`${n===1?'An item was':n+' items were'} sold for less than we paid`,`${n} paninda ang naibenta nang mas mura sa puhunan`),
  anlSome(i.items.map(l=>tx(`${esc(l.by)} sold ${l.qty} ${esc(l.name)} at ${peso(l.price)}; we paid ${peso(l.cost)}`,`Nagbenta si ${esc(l.by)} ng ${l.qty} ${esc(l.name)} sa ${peso(l.price)}; ${peso(l.cost)} ang puhunan`)))+'.',
  tx(`We lost ${anlPeso(i.amount)} on ${n===1?'this':'these'}.`,`Lugi tayo ng ${anlPeso(i.amount)} dito.`),
  tx('Raise the selling price, or ask who approved the discount. Check that the recorded cost is right.','Taasan ang presyo, o itanong kung sino ang pumayag sa tawad. Tingnan din kung tama ang nakalistang puhunan.'),'sales']},
 thin(i){const n=i.items.length;return [
  tx(`${n} ${n===1?'price is':'prices are'} too low`,`${n} presyo ang masyadong mababa ang patong`),
  anlSome(i.items.map(p=>tx(`${esc(p.name)}: supplier price ${peso(p.base)}, our price ${peso(p.price)}, raise to at least ${peso(p.floor)}`,`${esc(p.name)}: ${peso(p.base)} sa supplier, ${peso(p.price)} ang presyo natin, itaas sa ${peso(p.floor)} o higit pa`)))+'.',
  tx('At the latest supplier price, the markup is below the minimum, so each sale earns too little.','Sa huling presyo ng supplier, kulang sa minimum ang patong, kaya maliit ang kita sa bawat benta.'),
  tx('Raise these prices, or set a lower minimum for items that always have a thin markup.','Itaas ang presyo, o babaan ang minimum ng panindang talagang manipis ang patong.'),'sales']},
 late(i){const n=i.items.length,w=esc(i.who);return [
  tx(`${n} ${n===1?'sale':'sales'} by ${w} ${n===1?'was':'were'} saved on a later day`,`${n} benta ni ${w} ang na-save nang mas huli sa petsa nito`),
  anlSome(i.items.map(s=>tx(`${anlDay(s.date)} sale of ${anlPeso(s.total)}, saved ${anlWhen(s.at)}`,`Benta noong ${anlDay(s.date)} na ${anlPeso(s.total)}, na-save ${anlWhen(s.at)}`)))+'.',
  tx('Late entries make that day\'s cash and stock hard to check. It can also happen when the store had no internet.','Mahirap i-check ang cash at paninda ng araw na iyon. Puwede ring mangyari ito kapag walang internet ang tindahan.'),
  tx('Ask staff to record each sale while the customer is there.','Sabihan ang staff na ilista ang benta habang nandoon pa ang customer.'),'staff']}
};
const ANL_FINE={cancel:()=>tx('No sale was cancelled or deleted in the last 7 days','Walang kinansela o binurang benta sa huling 7 araw'),debt:()=>tx('No customer with debt over 30 days took new credit','Walang umutang ulit na may utang nang higit 30 araw'),low:()=>tx('No selling item will run out within a week','Walang mabentang paninda na mauubos sa loob ng isang linggo'),count:()=>tx('No stock count was lowered by hand','Walang bilang na binawasan nang mano-mano'),under:()=>tx('Nothing was sold for less than we paid','Walang naibenta nang mas mura sa puhunan'),thin:()=>tx('Every price meets its minimum markup','Abot sa minimum ang patong ng lahat ng presyo'),late:()=>tx('Every sale was saved on its own day','Na-save ang lahat ng benta sa mismong araw')};
const ANL_ACT={
 SALE_VOID:l=>tx(`Cancelled sale DR ${l.before?.dr||'—'}, ${anlPeso(l.before?.total||0)}`,`Kinansela ang bentang DR ${l.before?.dr||'—'}, ${anlPeso(l.before?.total||0)}`),
 SALE_DELETE:l=>tx(`Deleted a sale, ${anlPeso(ANL.sales[l.eid]?.total||0)}`,`Binura ang isang benta, ${anlPeso(ANL.sales[l.eid]?.total||0)}`),
 SALE_EDIT:l=>tx(`Edited a sale: ${anlPeso(l.before?.total||0)} to ${anlPeso(l.after?.total||0)}`,`Binago ang isang benta: ${anlPeso(l.before?.total||0)} naging ${anlPeso(l.after?.total||0)}`),
 STOCK_COUNT:l=>l.after?.stock===undefined?tx('Saved a stock count','Nag-save ng bilang ng paninda'):tx(`Counted ${P[l.eid]?.name||'an item'}: ${l.before?.stock} to ${l.after.stock}`,`Binilang ang ${P[l.eid]?.name||'paninda'}: ${l.before?.stock} naging ${l.after.stock}`),
 PRICE_CHANGE:l=>tx(`Changed the price of ${P[l.eid]?.name||'an item'}: ${peso(l.before?.price||0)} to ${peso(l.after?.price||0)}`,`Binago ang presyo ng ${P[l.eid]?.name||'paninda'}: ${peso(l.before?.price||0)} naging ${peso(l.after?.price||0)}`),
 COST_ADJUST:l=>tx(`Changed the cost of ${P[l.eid]?.name||'an item'}: ${peso(l.before?.cost||0)} to ${peso(l.after?.cost||0)}`,`Binago ang puhunan ng ${P[l.eid]?.name||'paninda'}: ${peso(l.before?.cost||0)} naging ${peso(l.after?.cost||0)}`),
 MIN_MARKUP:l=>{const v=x=>x?.minUp==null?tx('the minimum for all items','minimum sa lahat'):x.minUp+'%',w=l.entity==='meta'?tx('all items','lahat ng paninda'):P[l.eid]?.name||tx('an item','paninda');return tx(`Changed the minimum markup of ${w}: ${v(l.before)} to ${v(l.after)}`,`Binago ang minimum na patong ng ${w}: ${v(l.before)} naging ${v(l.after)}`)},
 RECONCILE:l=>tx(`Matched ${P[l.eid]?.name||'an item'} to the stock ledger: ${l.before?.stock} to ${l.after?.stock}`,`Itinugma sa stock ledger ang ${P[l.eid]?.name||'paninda'}: ${l.before?.stock} naging ${l.after?.stock}`),
 PRODUCT_EDIT:l=>tx(`Edited ${P[l.eid]?.name||'an item'}`,`Binago ang detalye ng ${P[l.eid]?.name||'paninda'}`),PRODUCT_DELETE:l=>tx(`Removed ${P[l.eid]?.name||'an item'} from the product list`,`Inalis sa listahan ang ${P[l.eid]?.name||'paninda'}`),PRODUCT_IMPORT:l=>tx(`Imported ${l.after?.count||0} products`,`Nag-import ng ${l.after?.count||0} paninda`),
 RESTOCK_REVERSE:()=>tx('Cancelled a delivery record','Kinansela ang isang record ng delivery'),CONFLICT_RESOLVE:()=>tx('Settled a record that did not save','Inayos ang isang record na hindi na-save'),
 CUSTOMER_ADD:l=>tx(`Added customer ${l.after?.name||''}`,`Nagdagdag ng customer: ${l.after?.name||''}`),CUSTOMER_EDIT:l=>tx(`Edited customer ${l.after?.name||''}`,`Binago ang customer: ${l.after?.name||''}`),CUSTOMER_DELETE:()=>tx('Archived a customer','Nag-archive ng customer'),
 CUSTOMER_ACCOUNT_ADD:()=>tx('Added a customer account','Nagdagdag ng account ng customer'),CUSTOMER_ACCOUNT_EDIT:()=>tx('Edited a customer account','Binago ang account ng customer'),CUSTOMER_ACCOUNT_DELETE:()=>tx('Archived a customer account','Nag-archive ng account ng customer'),
 USER_CREATE:l=>tx(`Added user ${l.after?.name||''}`,`Nagdagdag ng user: ${l.after?.name||''}`),USER_APPROVE:()=>tx('Approved a new user','Inaprubahan ang bagong user'),USER_ENABLE:()=>tx('Turned on a user account','Binuksan ang isang user account'),USER_DISABLE:()=>tx('Turned off a user account','Isinara ang isang user account'),USER_ROLE:()=>tx('Changed a user\'s role','Binago ang role ng isang user'),USER_PERMS:()=>tx('Changed what a user can do','Binago ang mga puwedeng gawin ng isang user')
};
function anlEvent(x){ // plain text; the caller escapes it
  const how=m=>({Charge:tx('on credit','utang'),Check:tx('check','tseke'),Cash:'cash'}[m]||m);
  if(x.t==='sale')return x.mode==='Lost'?tx('Recorded lost or damaged items','Naglista ng nawala o nasirang paninda'):tx(`Sold ${anlPeso(x.total)} to ${x.customer}, ${how(x.mode)}`,`Benta kay ${x.customer}: ${anlPeso(x.total)}, ${how(x.mode)}`)+(x.rev||x.deleted?tx(' (cancelled later)',' (kinansela na)'):'');
  if(x.t==='pay')return tx(`Received ${anlPeso(x.amount)} from ${x.customer} for credit, ${how(x.method)}`,`Tumanggap ng ${anlPeso(x.amount)} mula kay ${x.customer}, bayad sa utang, ${how(x.method)}`);
  if(x.t==='ret')return tx(`Accepted a return from ${x.customer}, ${anlPeso(x.amount)}`,`Tumanggap ng ibinalik ni ${x.customer}, ${anlPeso(x.amount)}`);
  if(x.t==='restock')return tx(`Received a delivery from ${x.supplier}, ${anlPeso(x.total)}`,`Tumanggap ng delivery mula sa ${x.supplier}, ${anlPeso(x.total)}`);
  return (ANL_ACT[x.action]?.(x)||x.action)+(x.reason?` ("${x.reason}")`:'');
}

const ANL_VIEW={
 now(r){
  const T=r.today,open=r.issues.filter(i=>!i.check),shown=open.filter(i=>ANLV.kind==='all'||i.kind===ANLV.kind),checked=r.issues.filter(i=>i.check),mayCheck=i=>i.kind!=='staff'||me.role==='superadmin';
  const fine=Object.keys(ANL_FINE).filter(k=>!r.issues.some(i=>i.rule===k)&&(k!=='low'||r.span>=7));
  return `<div class="card"><div class="page-head"><div><h3>${tx('Needs your attention','Kailangan mong tingnan')}</h3><p class="mute">${tx('Most urgent first. Open one to see what happened and what to do.','Una ang pinaka-urgent. Buksan para makita ang nangyari at ang gagawin.')}</p></div>${anlSeg('kind',tx('Type of problem','Uri ng problema'),[['all',tx('All','Lahat')],['money',tx('Money','Pera')],['stock',tx('Stock','Paninda')],['staff','Staff']])}</div>
  ${shown.map(i=>{const [h,w,y,d,tab]=ANL_ISSUE[i.rule](i);return `<details class="iss"><summary><span class="tag ${i.urgent?'no':'lo'}">${i.urgent?tx('Act today','Asikasuhin'):tx('Check','Tingnan')}</span><b>${h}</b><span class="amt">${i.amount?anlPeso(i.amount):''}</span></summary><div class="in"><dl><div><dt>${tx('What happened','Ano ang nangyari')}</dt><dd>${w}</dd></div><div><dt>${tx('Why it matters','Bakit mahalaga')}</dt><dd>${y}</dd></div><div><dt>${tx('What to do','Ano ang gagawin')}</dt><dd>${d}</dd></div></dl><div class="detail-actions"><button type="button" class="p" onclick="anlSet('tab','${tab}')">${tx('See details','Tingnan ang detalye')}</button>${mayCheck(i)?`<button type="button" onclick="anlCheck('${i.id}',true)">${tx('Mark as checked','Na-check ko na')}</button>`:`<span class="mute">${tx('Only a Superadmin can mark staff problems as checked.','Superadmin lang ang puwedeng mag-check ng problema sa staff.')}</span>`}</div></div></details>`}).join('')||`<p class="mute">${tx('Nothing left to check here.','Wala nang kailangang tingnan dito.')}</p>`}
  ${checked.length?`<details class="iss"><summary><span class="tag ok">${tx('Checked','Na-check')}</span><b>${tx(`${checked.length} already checked`,`${checked.length} ang na-check na`)}</b><span></span></summary><ul class="good in">${checked.map(i=>`<li><span>${ANL_ISSUE[i.rule](i)[0]} <span class="mute">${esc(i.check.byName)}, ${anlWhen(i.check.at)}</span></span>${mayCheck(i)?` <button type="button" onclick="anlCheck('${i.id}',false)">${tx('Put back on the list','Ibalik sa listahan')}</button>`:''}</li>`).join('')}</ul></details>`:''}</div>
  <div class="card"><h3>${tx('Today so far','Ngayong araw')}</h3><p class="mute">${anlDay(r.day,{weekday:'long',month:'long',day:'numeric'})}</p><div class="nums">
  ${anlNum(tx('Total sold','Kabuuang benta'),anlPeso(T.sold),T.usual?tx(`A usual full ${anlDay(r.day,{weekday:'long'})} is ${anlPeso(T.usual)}`,`Karaniwan sa buong araw: ${anlPeso(T.usual)}`):'')}
  ${anlNum(tx('What we earned','Kita'),anlPeso(T.earned),tx('After what we paid for the items','Bawas na ang puhunan'))}
  ${anlNum(tx('Cash that should be in the drawer','Cash na dapat nasa kaha'),anlPeso(T.drawer),tx(`${anlPeso(T.Cash)} sales + ${anlPeso(T.oldCash)} credit payments${T.refunds?` − ${anlPeso(T.refunds)} returns`:''}. Change money and expenses are not counted.`,`${anlPeso(T.Cash)} benta + ${anlPeso(T.oldCash)} bayad sa utang${T.refunds?` − ${anlPeso(T.refunds)} ibinalik`:''}. Hindi kasama ang panukli at gastos.`))}
  ${anlNum(tx('Sold on credit','Inutang ngayon'),anlPeso(T.Charge),tx('Before any payment','Bago ang anumang bayad'))}</div>
  <h3>${tx('Sales each hour','Benta bawat oras')}</h3>${T.hours.length?`<p class="mute">${tx(`First sale saved at ${anlTime(T.firstAt)}, latest at ${anlTime(T.lastAt)}.`,`Unang benta: ${anlTime(T.firstAt)}. Pinakahuli: ${anlTime(T.lastAt)}.`)}</p>${anlChart(T.hours.map(h=>h[1]),T.hours.map(h=>anlHour(h[0])),T.hours.map(([h,n])=>`${anlHour(h)}: ${n} ${tx(n===1?'sale':'sales','benta')}`))}`:`<p class="mute">${tx('No sale has been saved today.','Wala pang na-save na benta ngayon.')}</p>`}</div>
  ${fine.length?`<div class="card"><h3>${tx('Checked, no problem','Na-check, walang problema')}</h3><ul class="good">${fine.map(k=>`<li><span class="tag ok">OK</span>${ANL_FINE[k]()}</li>`).join('')}</ul></div>`:''}`},

 sales(r){
  const n=ANLV.days,from=anlAdd(r.day,1-n),S=anlTotals(ANL,from,r.day),K=anlMarkup(ANL,P,from,r.day),B=r.span>=2*n?anlTotals(ANL,anlAdd(from,-n),anlAdd(from,-1)):null,ch=B?.sold>0?Math.round((S.sold/B.sold-1)*100):null;
  const days=[...Array(n)].map((_,i)=>{const d=anlAdd(from,i);return [d,anlTotals(ANL,d,d)]}),mx=Math.max(S.Cash,S.Check,S.Charge);
  return `<div class="card"><div class="page-head"><h3>${tx('How much did we make?','Magkano ang kinita natin?')}</h3>${anlSeg('days',tx('Period','Panahon'),[[7,tx('Last 7 days','Huling 7 araw')],[30,tx('Last 30 days','Huling 30 araw')]])}</div><div class="nums">
  ${anlNum(tx('Total sold','Kabuuang benta'),anlPeso(S.sold),ch===null?'':ch===0?tx(`Same as the ${n} days before`,`Kapareho ng nakaraang ${n} araw`):tx(`${Math.abs(ch)}% ${ch<0?'less':'more'} than the ${n} days before`,`${Math.abs(ch)}% na mas ${ch<0?'mababa':'mataas'} sa nakaraang ${n} araw`))}
  ${anlNum(tx('What we paid for those items','Puhunan sa mga nabenta'),anlPeso(S.cost))}${anlNum(tx('What we earned','Kita'),anlPeso(S.earned),tx('Before rent, pay, and electricity','Hindi pa bawas ang upa, sahod, at kuryente'))}${S.sold>0?anlNum(tx('Earned from every ₱100 sold','Kita sa bawat ₱100 na benta'),anlPeso(S.earned/S.sold*1e4)):''}${K.pct===null?'':anlNum(tx('Average markup','Average na patong'),anlPc(K.pct),tx('Added on top of what we paid','Ipinatong sa puhunan'))}</div>
  ${anlChart(days.map(([,t])=>t.sold),days.map(([d],i)=>n===7?anlDay(d,{weekday:'short'}):i%7===0?anlDay(d):''),days.map(([d,t])=>`${anlDay(d,{weekday:'short',month:'short',day:'numeric'})}: ${t.n?tx(`${anlPeso(t.sold)} sold, ${anlPeso(t.earned)} earned`,`${anlPeso(t.sold)} benta, ${anlPeso(t.earned)} kita`):tx('no sales','walang benta')}`))}</div>
  <div class="card"><h3>${tx('How customers paid','Paano nagbayad ang customer')}</h3><p class="mute">${tx('Before returns.','Hindi pa bawas ang mga ibinalik.')}</p>${anlBar('Cash',S.Cash,mx)}${anlBar(tx('On credit','Utang'),S.Charge,mx)}${anlBar(tx('Check','Tseke'),S.Check,mx)}</div>
  <div class="card"><h3>${tx('Items that earned the most','Panindang pinakamalaki ang kita')}</h3><p class="mute">${tx('Try not to run out of these. Returns are not subtracted.','Huwag sanang maubusan ng mga ito. Hindi bawas ang mga ibinalik.')}</p>${anlTable([[tx('Item','Paninda')],[tx('Sold','Nabenta'),1],[tx('Earned','Kita'),1]],anlTop(ANL,from,r.day).map(x=>[esc(x.name),x.qty,anlPeso(x.earned)]),tx('No sales in this period.','Walang benta sa panahong ito.'))}</div>
  <div class="card"><h3>${tx('Are our prices high enough?','Sapat ba ang patong natin?')}</h3><p class="mute">${tx('Based on actual sales, discounts included. Furthest below the minimum first. Returns are not subtracted.','Batay sa totoong benta, kasama ang tawad. Una ang pinakamalayo sa minimum. Hindi bawas ang mga ibinalik.')}</p>
  <p class="set">${tx('Minimum for all items','Minimum sa lahat ng paninda')}: <b>${anlPc(anlMinOf(ANL))}</b>${anlMinBtn('',tx('all items','lahat ng paninda'))}</p>
  ${anlTable([[tx('Item','Paninda')],[tx('Markup','Patong'),1],[tx('We paid','Puhunan'),1],[tx('Sold for','Benta'),1],['Minimum',1]],K.rows.slice(0,50).map(x=>[esc(x.name)+(x.low?` <span class="tag no">${tx('Low','Mababa')}</span>`:''),`<b>${anlPc(x.pct)}</b><small class="sub">${peso(x.price-x.cost)}</small>`,peso(x.cost),peso(x.price),`<span class="min">${anlPc(x.min)}${x.own?` <span class="mute">(${tx('own','sarili')})</span>`:''}${P[x.id]?anlMinBtn(x.id,x.name):''}</span>`]),tx('No sales in this period.','Walang benta sa panahong ito.'))}
  ${K.rows.length>50?`<p class="mute">${tx(`Showing 50 of ${K.rows.length}.`,`Ipinapakita ang 50 sa ${K.rows.length}.`)}</p>`:''}${K.noCost.length?`<p class="mute">${tx('Not in the average because no cost is recorded','Hindi kasama sa average dahil walang nakalistang puhunan')}: ${K.noCost.map(esc).join(', ')}.</p>`:''}</div>
  ${r.thin.length?`<div class="card"><h3>${tx('Prices to raise','Mga presyong dapat itaas')}</h3><p class="mute">${tx('Compares our price today with the latest supplier price. Items nobody bought are included.','Presyo natin ngayon kumpara sa huling presyo ng supplier. Kasama ang mga hindi pa nabibili.')}</p>${anlTable([[tx('Item','Paninda')],[tx('Raise to at least','Itaas sa'),1],[tx('Our price','Presyo natin'),1],[tx('Supplier price','Presyo ng supplier'),1],['Minimum',1]],r.thin.map(p=>[esc(p.name),`<b>${peso(p.floor)}</b>`,peso(p.price),peso(p.base),`<span class="min">${anlPc(p.min)}${P[p.id].minUp==null?'':` <span class="mute">(${tx('own','sarili')})</span>`}${anlMinBtn(p.id,p.name)}</span>`]),'')}</div>`:''}`},

 owe(r){
  const lab=[tx('0 to 7 days','0 hanggang 7 araw'),tx('8 to 30 days','8 hanggang 30 araw'),tx('31 to 60 days','31 hanggang 60 araw'),tx('Over 60 days','Higit 60 araw')],mx=Math.max(...r.aged),give=ids().filter(i=>P[i].owe>0);
  return `<div class="card"><h3>${tx('Who owes us money?','Sino ang may utang sa atin?')}</h3><div class="nums">${anlNum(tx('Total owed to us','Kabuuang utang sa atin'),anlPeso(r.owedAll),tx(`${r.owes.length} ${r.owes.length===1?'customer':'customers'}`,`${r.owes.length} customer`))}${anlNum(tx('Unpaid for over 30 days','Higit 30 araw nang hindi bayad'),anlPeso(r.aged[2]+r.aged[3]),tx('Collect these first','Ito ang unang singilin'))}${anlNum(tx('Collected in the last 7 days','Nasingil sa huling 7 araw'),anlPeso(r.collected))}</div>
  <h3>${tx('How long unpaid','Gaano na katagal')}</h3>${lab.map((l,i)=>anlBar(l,r.aged[i],mx)).join('')}</div>
  <div class="card"><h3>${tx('Who to collect from first','Sino ang unang sisingilin')}</h3><p class="mute">${tx('Longest unpaid first.','Una ang pinakamatagal nang hindi bayad.')}</p>${anlTable([[tx('Customer','Customer')],[tx('Owes','Utang'),1],[tx('Oldest unpaid sale','Pinakamatagal na utang')],[tx('Last payment','Huling bayad')]],r.owes.map(o=>[esc(o.name)+(o.oldest>30?` <span class="tag no">${tx('Collect now','Singilin na')}</span>`:''),anlPeso(o.owed),anlAgo(o.oldest),o.lastPay?anlDay(o.lastPay):o.paid?tx('Over 60 days ago','Higit 60 araw na'):tx('None yet','Wala pa')]),tx('Nobody owes us money.','Walang may utang sa atin.'))}</div>
  <div class="card"><h3>${tx('Items we must return to other stores','Panindang dapat nating isauli sa ibang tindahan')}</h3>${anlTable([[tx('Item','Paninda')],[tx('Left to return','Isasauli pa'),1]],give.map(i=>[esc(P[i].name),P[i].owe]),tx('We have nothing to return.','Wala tayong dapat isauli.'))}${give.length&&canPage('borrow')?`<p><button type="button" onclick="go('borrow')">${tx('See stores and dates','Tingnan ang tindahan at petsa')}</button></p>`:''}</div>`},

 stock(r){
  return `<div class="card"><h3>${tx('What is happening to our stock?','Kumusta ang paninda natin?')}</h3><div class="nums">${anlNum(tx('Money tied up in stock','Perang nasa paninda'),anlPeso(r.value),tx('What we paid for all our items','Puhunan sa lahat ng paninda natin'))}${anlNum(tx('Out, or will run out within a week','Ubos na, o mauubos sa loob ng isang linggo'),r.soon.length)}${anlNum(tx('Lost or damaged, last 7 days','Nawala o nasira, huling 7 araw'),anlPeso(r.lost))}</div></div>
  <div class="card"><h3>${tx('Order these soon','Umorder na ng mga ito')}</h3><p class="mute">${tx(`Based on ${Math.min(30,r.span)} days of sales. The order amount is enough for 14 days.`,`Batay sa ${Math.min(30,r.span)} araw na benta. Sapat para sa 14 araw ang mungkahing order.`)}${r.span<14?' <b>'+tx('This is still a rough guess: it needs at least 14 days of sales.','Tantiya pa lang ito: kailangan ng 14 araw na benta o higit pa.')+'</b>':''}</p>${anlTable([[tx('Item','Paninda')],[tx('Left','Natitira'),1],[tx('Sold per day','Benta bawat araw'),1],[tx('Lasts for','Tatagal ng')],[tx('Order','Umorder ng'),1]],r.soon.map(p=>[esc(p.name),p.left,+p.rate.toFixed(1)||'<0.1',p.left<=0?`<span class="tag no">${tx('Out','Ubos na')}</span>`:p.days<1?tx('Less than a day','Wala pang isang araw'):anlAgo(p.days),`<b>${p.order}</b>`]),tx('Nothing to order right now.','Wala pang kailangang orderin.'))}</div>
  <div class="card"><h3>${tx('Not selling: money stuck on the shelf','Hindi nabebenta: perang natutulog')}</h3>${r.span<ANL_DAYS?`<p class="mute">${tx(`This needs ${ANL_DAYS} days of sales. There are ${r.span} so far.`,`Kailangan nito ng ${ANL_DAYS} araw na benta. ${r.span} pa lang ngayon.`)}</p>`:`<p class="mute">${tx(`No sale in ${ANL_DAYS} days. Try a lower price or a better spot, and do not order more.`,`Walang benta sa loob ng ${ANL_DAYS} araw. Subukang ibaba ang presyo o ilipat ng puwesto, at huwag munang umorder.`)}</p>${anlTable([[tx('Item','Paninda')],[tx('Left','Natitira'),1],[tx('We paid','Puhunan'),1]],r.slow.slice(0,50).map(p=>[esc(p.name),p.left,anlPeso(p.worth)]),tx('Every item sold at least once.','Nabenta kahit minsan ang bawat paninda.'))}${r.slow.length>50?`<p class="mute">${tx(`Showing the 50 with the most money, of ${r.slow.length}.`,`Ipinapakita ang 50 na may pinakamalaking puhunan, sa ${r.slow.length}.`)}</p>`:''}`}</div>`},

 staff(r){
  const who=r.staff.some(s=>s.id===ANLV.who)?ANLV.who:'all',f=r.feed.filter(x=>who==='all'||x.by===who),hot=n=>n?`<b>${n}</b>`:0;
  return `<div class="card"><h3>${tx('Who did what?','Sino ang gumawa ng ano?')}</h3><p class="mute">${tx('Last 7 days. A high number is a reason to ask, not proof that someone did wrong.','Huling 7 araw. Dahilan ito para magtanong, hindi patunay na may ginawang mali.')}</p>${anlTable([[tx('Name','Pangalan')],[tx('Sales recorded','Nailistang benta'),1],[tx('Amount','Halaga'),1],[tx('Sales cancelled','Kinanselang benta'),1],[tx('Sales edited','Binagong benta'),1],[tx('Counts changed by hand','Binagong bilang'),1],[tx('Saved on a later day','Late na na-save'),1]],r.staff.map(s=>[esc(s.name),s.n,anlPeso(s.sold),hot(s.cancelled),hot(s.edited),hot(s.counts),hot(s.late)]),tx('No activity in the last 7 days.','Walang galaw sa huling 7 araw.'))}</div>
  <div class="card"><div class="page-head"><div><h3>${tx('Everything that happened','Lahat ng nangyari')}</h3>${f.length>50?`<p class="mute">${tx(`Latest 50 of ${f.length} in the last 7 days.`,`Pinakahuling 50 sa ${f.length} sa huling 7 araw.`)}</p>`:''}</div>${r.staff.length?`<label class="mute">${tx('Show','Ipakita')} <select data-anl="who" onchange="anlSet('who',this.value)"><option value="all">${tx('Everyone','Lahat')}</option>${r.staff.map(s=>`<option value="${esc(s.id)}" ${s.id===who?'selected':''}>${esc(s.name)}</option>`).join('')}</select></label>`:''}</div><ul class="feed">${f.slice(0,50).map(x=>`<li><span class="mute">${anlWhen(x.at)}</span><span><b>${esc(x.byName)}</b> · ${esc(anlEvent(x))}</span></li>`).join('')||`<li>${tx('Nothing yet.','Wala pa.')}</li>`}</ul></div>`}
};

function analytics(){
  const lang=`<div class="seg" role="group" aria-label="Language / Wika">${[['en','English'],['tl','Tagalog']].map(([l,n])=>`<button type="button" data-anl="lang:${l}" aria-pressed="${LANG===l}" onclick="anlLang('${l}')">${n}</button>`).join('')}</div>`;
  const page=(title,sub,body)=>`<div class="anl" lang="${LANG==='tl'?'fil':'en'}"><div class="page-head"><div><p class="mute">Analytics</p><h2>${title}</h2><p class="mute">${sub}</p></div>${lang}</div>${ANL_ERR?`<div class="card" role="alert"><b>${ANL_ERR}</b> <button type="button" onclick="anlLoad()">${tx('Refresh','I-refresh')}</button></div>`:''}${body}</div>`;
  if(!ANL?.synced)return page(ANL_ERR?tx('Nothing to show yet','Wala pang maipakita'):tx('Loading…','Naglo-load…'),ANL_ERR?'':tx('The first time on this device takes a little longer.','Mas matagal nang kaunti ang unang bukas sa device na ito.'),'');
  const r=anlCalc(ANL,P),open=r.issues.filter(i=>!i.check),u=open.filter(i=>i.urgent).length,since=Object.values(ANL.sales).filter(s=>anlPosted(s)&&s.at>ANL_PREV);
  const title=(r.today.hours.length?tx('The store is running. ','Tumatakbo ang tindahan. '):tx('No sale saved yet today. ','Wala pang na-save na benta ngayon. '))+(u?tx(`${u} ${u===1?'thing needs':'things need'} you today.`,`${u} ang kailangan mong asikasuhin.`):tx('Nothing urgent.','Walang urgent.'));
  const sub=(ANL_PREV?tx(`Since your last visit (${anlWhen(ANL_PREV)}): <b>${anlPeso(since.reduce((n,s)=>n+s.total,0))}</b> sold in ${since.length} ${since.length===1?'sale':'sales'}. `,`Mula noong huli mong tingin (${anlWhen(ANL_PREV)}): <b>${anlPeso(since.reduce((n,s)=>n+s.total,0))}</b> sa ${since.length} benta. `):'')+tx(`Updated ${anlWhen(ANL.synced)}.`,`Na-update: ${anlWhen(ANL.synced)}.`)+` <button type="button" class="link" ${ANL_BUSY?'disabled':''} onclick="anlLoad()">${ANL_BUSY?tx('Updating…','Ina-update…'):tx('Refresh','I-refresh')}</button>`;
  return page(title,sub,`<div class="tabs" role="group" aria-label="Analytics">${[['now',tx('Today','Ngayon')+(open.length?` (${open.length})`:'')],['sales',tx('Sales and earnings','Benta at kita')],['owe',tx('Who owes us','May utang')],['stock',tx('Stock','Paninda')],['staff',tx('Staff activity','Gawa ng staff')]].map(([k,l])=>`<button type="button" data-anl="tab:${k}" aria-pressed="${ANLV.tab===k}" onclick="anlSet('tab','${k}')">${l}</button>`).join('')}</div>${ANL_VIEW[ANLV.tab](r)}`);
}
