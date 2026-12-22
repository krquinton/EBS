/* ---------- builds the writes for each posting, shared by the desktop and the phone page (m/) ---------- */
// Callers check the input first. Each returns the batch and the outbox entry for queue() or send().
const listed=lines=>lines.map(l=>`${l.qty} ${l.name}`).join(', '); // in the label, so a rejected record can be typed again
const stamp=()=>({by:me.uid,byName:me.name,at:TS});
function buildSale(s){ // UUID transaction ID; external document numbers are optional
  const r=transactionRef('sales'),bt=fs.batch(),total=s.lines.reduce((a,l)=>a+l.qty*l.price,0),{date,customer,account,mode,dr,po,si,notes}=s;
  bt.set(r,{date,customer,customerId:s.customerId,account,accountId:s.accountId,mode,dr,po,si,notes,lines:s.lines,total,negReason:s.negReason,paid:0,open:mode==='Charge',borrowOpen:false,ret:{},...stamp()});
  s.lines.forEach(l=>{bt.set(nid('movements'),{pid:l.pid,qty:-l.qty,type:mode==='Lost'?'LOSS':'SALE',ref:r.id,date,cost:l.cost,...stamp()});bt.update(fs.doc('products/'+l.pid),{stock:inc(-l.qty)})});
  return{bt,id:r.id,total,meta:{col:'sales',id:r.id,label:`Sale DR ${dr||'-'} · ${customer} · ${peso(total)}`,payload:JSON.stringify({date,customer,account,mode,dr,po,si,notes,lines:s.lines.map(l=>({pid:l.pid,qty:l.qty,price:l.price}))})}};
}
function buildRestock(s){ // supplier is its record: id, name, lastDate. Reads the current stock and cost from P for the average cost
  const {date,other,delivery}=s,r=transactionRef('restocks'),bt=fs.batch(),charges=other+delivery,sub=s.lines.reduce((a,l)=>a+l.qty*l.cost,0),total=sub+charges;
  let left=charges;
  const lines=s.lines.map((l,i)=>{const alloc=i===s.lines.length-1?left:(sub?Math.round(charges*l.qty*l.cost/sub):0);left-=alloc;return{...l,alloc}});
  lines.forEach(l=>{
    const p=P[l.pid],log=(type,old,now)=>bt.set(nid('priceHistory'),{pid:l.pid,type,old,new:now,src:'Restock',ref:r.id,...stamp()});
    l.oldCost=p.cost||0;l.oldPrice=p.price||0;l.oldBase=basePrice(p);
    const landed=l.qty*l.cost+l.alloc,have=Math.max(0,stk(l.pid)),avg=Math.round((have*l.oldCost+landed)/(have+l.qty));l.landedUnit=Math.round(landed/l.qty);
    bt.set(nid('movements'),{pid:l.pid,qty:l.qty,type:'RESTOCK',ref:r.id,date,cost:l.landedUnit,...stamp()});
    const up={cost:avg,base:l.cost,stock:inc(l.qty)};if(l.np!==null)Object.assign(up,{price:l.np,priceWas:l.oldPrice,priceAt:today()});bt.update(fs.doc('products/'+l.pid),up);
    log('COST',l.oldCost,avg);
    if(l.cost!==l.oldBase)log('BASE',l.oldBase,l.cost);
    if(l.np!==null)log('SELLING',l.oldPrice,l.np);
  });
  const {supplier}=s,rec={date,supplier:supplier.name,supplierId:supplier.id,due:s.due,paid:0,open:total>0,ref:s.ref,notes:s.notes,lines,subtotal:sub,other,delivery,total,...stamp()};
  bt.set(r,rec);if(date>(supplier.lastDate||''))bt.update(fs.doc('suppliers/'+supplier.id),{lastDate:date});
  return{bt,id:r.id,total,rec:{id:r.id,...rec},meta:{col:'restocks',id:r.id,label:`Restock ${supplier.name} · ${peso(total)} · ${listed(lines)}`}};
}
function buildPrice(pid,price,reason){
  const bt=fs.batch(),h=nid('priceHistory'),old=P[pid].price;
  bt.update(fs.doc('products/'+pid),{price,priceWas:old||0,priceAt:today()});bt.set(h,{pid,type:'SELLING',old,new:price,src:'Manual',reason,...stamp()});
  aud(bt,'PRICE_CHANGE','products',pid,{price:old},{price},reason);
  return{bt,meta:{col:'priceHistory',id:h.id,label:`Price ${P[pid].name} · ${peso(price)}`}};
}

/* ---------- borrow ---------- */
const IN_OUT={in:{title:'We borrowed',left:'We owe',field:'owe',item:'Returned the item',pay:'Paid money'},out:{title:'We lent',left:'They owe',field:'lent',item:'They returned it',pay:'They paid money'}};
const settled=(b,pid)=>((b.ret||{})[pid]||0)+((b.paid||{})[pid]||0);
const leftOf=(b,l)=>l.qty-settled(b,l.pid);
function buildBorrow({dir,partner,partnerId,date,due,notes,lines}){
  const r=transactionRef('borrows'),bt=fs.batch(),n=dir==='in'?1:-1;
  bt.set(r,{dir,partner,partnerId,date,due,notes,lines,ret:{},paid:{},open:true,...stamp()});
  lines.forEach(l=>{bt.set(nid('movements'),{pid:l.pid,qty:n*l.qty,type:dir==='in'?'BORROW_IN':'LEND_OUT',ref:r.id,date,cost:l.cost,...stamp()});bt.update(fs.doc('products/'+l.pid),{stock:inc(n*l.qty),[IN_OUT[dir].field]:inc(l.qty)})});
  return{bt,id:r.id,meta:{col:'borrows',id:r.id,label:`${IN_OUT[dir].title} · ${partner} · ${listed(lines)}`}};
}
function buildSettle({b,l,kind,q,price,date,mode}){
  const pid=l.pid,bt=fs.batch(),field=IN_OUT[b.dir].field,up={[field]:inc(-q)},h=nid('borrowReturns');
  const log={borrow:b.id,dir:b.dir,partner:b.partner,pid,qty:q,kind,price,amount:price*q,method:kind==='pay'?mode:'',date,...stamp()};
  if(kind==='item'){
    const n=b.dir==='in'?-q:q;up.stock=inc(n);bt.set(nid('movements'),{pid,qty:n,type:b.dir==='in'?'BORROW_IN_RETURN':'LEND_RETURN',ref:b.id,date,cost:l.cost,...stamp()});
  }else if(b.dir==='in'){ // now ours: only units still in stock take the price paid
    const have=Math.max(0,stk(pid)),k=Math.min(q,have),old=P[pid].cost||0,cost=k?Math.round(((have-k)*old+k*price)/have):old;
    if(cost!==old){up.cost=cost;bt.set(nid('priceHistory'),{pid,type:'COST',old,new:cost,src:'Borrow paid',ref:b.id,...stamp()})}
  }else{ // the item already left the shelf, so the sale moves no stock
    const r=transactionRef('sales');log.sale=r.id;
    bt.set(r,{date,customer:b.partner,customerId:b.partnerId,account:'',accountId:'',mode,dr:'',po:'',si:'',notes:'Paid for lent item',lines:[{pid,name:l.name,qty:q,price,cost:l.cost}],total:price*q,negReason:'',paid:0,open:false,borrowOpen:false,ret:{},borrow:b.id,...stamp()});
  }
  bt.set(h,log);bt.update(fs.doc('products/'+pid),up);
  bt.update(fs.doc('borrows/'+b.id),{[(kind==='item'?'ret.':'paid.')+pid]:inc(q),open:b.lines.reduce((n,x)=>n+leftOf(b,x),0)>q});
  return{bt,meta:{col:'borrowReturns',id:h.id,label:`${IN_OUT[b.dir].item} · ${b.partner} · ${l.name}`}};
}
