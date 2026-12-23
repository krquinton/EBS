// Run from the repo root: node tests/mobile-app.test.mjs
// Runs the real phone page code with a fake screen and database, to test what happens while a save is waiting.
import assert from 'assert/strict';
import {readFileSync} from 'fs';
const rd=f=>readFileSync(new URL('../ebs/'+f,import.meta.url),'utf8');
const tick=(n=30)=>new Promise(r=>setTimeout(r,n));
function boot({perms={sales:true,customers:true,restock:true,price:true},serverGet,commit}={}){
  const els={},h={},log={batches:[],sets:[],toasts:[],says:[]};
  const el=s=>els[s]??={innerHTML:'',textContent:'',value:'',dataset:{},classList:{contains:()=>false,add(){},remove(){}},addEventListener(t,f){(h[s+t]??=[]).push(f)},focus(){},select(){},scrollIntoView(){},style:{}};
  const always=new Set(['#app','#uiDialog','#toast','.sheet','#saveErr','#npErr','#rqErr','#np','#npWhy','#rq','#lp','#lpErr','#res']);
  const $=s=>always.has(s)?el(s):null;
  let hist=[{stack:[{v:'home'}]}],pos=0,pop;
  const history={get state(){return hist[pos]},pushState(s){hist=hist.slice(0,pos+1);hist.push(JSON.parse(JSON.stringify(s)));pos++},replaceState(s){hist[pos]=s},go(n){setTimeout(()=>{pos=Math.max(0,pos+n);pop({state:hist[pos]})},5)}};
  let n=0;const ref=p=>({path:p,id:p.split('/').pop(),get:o=>serverGet(p,o),set:async d=>{log.sets.push([p,d])},onSnapshot(){return()=>{}}});
  const q=c=>({where:(...a)=>({...q(c),w:a}),orderBy(){return this},limit(){return this},onSnapshot(){return()=>{}},doc:id=>ref(c+'/'+(id||'auto'+(++n))),get:function(o){return o?.source==='cache'?Promise.resolve({docs:[],empty:true}):serverGet(c,o,this.w)}});
  const fs={collection:q,doc:ref,waitForPendingWrites:async()=>{},batch:()=>{const w=[];return{set:(r,d)=>w.push(['set',r.path,d]),update:(r,d)=>w.push(['update',r.path,d]),commit:()=>{log.batches.push(w);return commit?commit(w):Promise.resolve()}}}};
  const firebase={firestore:{FieldPath:{documentId:()=>'__id'}}};
  const document={querySelectorAll:()=>[],addEventListener(){},querySelector:$,activeElement:{closest:()=>null}};
  const core=rd('js/core.js').split('\n').filter(l=>/^const (peso|toC|today|dk|MODES|esc|pe|ROLES|can|stk|ours|basePrice|PRICE_CHIP|priceUpdated)|^let (me|sorted)/.test(l)).join('\n');
  const env={$,history,fs,firebase,document,C:q,nid:c=>q(c).doc(),transactionRef:c=>q(c).doc(),TS:'TS',inc:x=>({inc:x}),auth:{onAuthStateChanged(){}},navigator:{onLine:true},localStorage:{},sessionStorage:{},addEventListener:(t,f)=>{if(t==='popstate')pop=f},toast:m=>log.toasts.push(m),showDialog:async o=>{log.says.push(o.message);return o.kind==='prompt'?'':true},refreshProductIndex(){},location:{},CSS:{escape:x=>x}};
  const api=new Function(...Object.keys(env),core+'\n'+rd('js/units.js')+rd('js/outbox.js')+rd('js/post.js')+rd('m/logic.js')+rd('m/app.js')+`;return{A,V,LISTS,checkOutbox,get sync(){return sync},queue,setMe(m){me=m},P,get F(){return F},live,get stack(){return stack},get ACC(){return ACC},set ACC(v){ACC=v},setBOR(b){BOR=b},drafts,accPick,choose,show,useDraft,entries,setWait(w){WAIT=w}}`)(...Object.values(env));
  api.setMe({uid:'u',name:'U',role:'encoder',active:true,perms});
  const typeIn=v=>{const e=el('#q');e.id='q';e.value=v;h['#appinput'].forEach(f=>f({target:e}))};
  return{api,log,env,els,history,typeIn};
}

const prod={a:{name:'Nail',stock:10,cost:6000,base:6500,price:8500,owe:3},b:{name:'Bar',stock:5,cost:1000,price:2000}};
const loan=()=>({dir:'in',partner:'S',date:'2026-12-01',lines:[{pid:'a',name:'Nail',qty:3,cost:1}],ret:{},paid:{},open:true});
let waiting=[];const answer=async()=>{const x=waiting;waiting=[];x.forEach(f=>f());await tick(60)};
const slow=(p,o,w)=>new Promise(r=>waiting.push(()=>r(p==='products'?{docs:w[2].map(i=>({id:i,data:()=>({...prod[i]})}))}:p.startsWith('suppliers')?{exists:true,id:'v',data:()=>({name:'Sup'})}:p.startsWith('borrows')?{id:'bw',exists:true,data:loan}:{docs:[],empty:true})));
const app=o=>{waiting=[];const t=boot({serverGet:slow,...o});Object.assign(t.api.P,structuredClone(prod));return t};
const line=(pid,more={})=>({pid,name:prod[pid].name,qty:'1',price:'85',ref:prod[pid].price,...more});
const restock=t=>{t.api.A.form('r');Object.assign(t.api.F,{who:'Sup',whoId:'v',lines:[line('a')]});t.api.A.review()};
const back=async t=>{t.api.A.back();await tick()};

{ // a save the user backed out of must not go through, and must not be saved twice
  let t=app();restock(t);t.api.A.save();await tick();await back(t);t.api.A.review();t.api.A.save();await tick();await answer();
  assert.equal(t.log.batches.length,1,'restock saved once');
  t=app();restock(t);t.api.A.save();await tick();await back(t);t.api.A.review();await answer();assert.equal(t.log.batches.length,0,'cancelled restock');
  t=app();t.api.A.bor();t.api.setBOR([{id:'bw',...loan()}]);const ret=()=>{t.api.A.ret('bw',{dataset:{pid:'a'}});t.env.$('#rq').value='3'};
  ret();t.api.A.saveRet();await tick();await back(t);ret();t.api.A.saveRet();await tick();await answer();assert.equal(t.log.batches.length,1,'return saved once');
  t=app();t.api.A.item('a');t.api.A.price();t.env.$('#np').value='99';t.api.A.savePrice();await tick();await back(t);await back(t);t.api.A.item('b');t.api.A.price();await answer();
  assert.equal(t.log.batches.length,0,'cancelled price');assert.equal(t.api.stack.at(-1).v,'price');
}
{ // a name-only customer gets no account from the customer before
  const t=app();t.api.A.form('s');t.api.ACC={id:'santos',list:[{id:'x',code:'SR-01',description:'Site'}]};t.api.A.useName('Juan');await tick();t.api.V.form('s');assert.equal(t.api.accPick(),'');
}
{ // adding a customer waits for the list, so nobody is added twice
  const t=app();t.api.A.form('s');t.api.A.find('who');const type=v=>t.typeIn(v);type('Juan');assert.ok(!t.els['#res'].innerHTML.includes('addCust'));t.api.LISTS.customers=[];type('Juan');assert.ok(t.els['#res'].innerHTML.includes('addCust'));
}
{ // outbox: keeps a record added while it checks, tells about each rejected one, and one unreadable record does not stop the rest
  let go;let t=app({serverGet:()=>new Promise(r=>go=()=>r({exists:true}))});const ob=x=>t.env.localStorage.ob=JSON.stringify(x.map(id=>({uid:'u',id,col:'sales',label:id}))),ids=()=>JSON.parse(t.env.localStorage.ob).map(x=>x.id);
  ob(['old']);const p=t.api.checkOutbox();await tick();ob(['old','new']);go();await p;assert.deepEqual(ids(),['new']);
  t=app({serverGet:async p=>{if(p.endsWith('one'))throw{code:'permission-denied'};return{exists:!p.endsWith('two')}}});ob(['one','two','three']);assert.deepEqual(await t.api.checkOutbox(),['one','two']);assert.deepEqual(ids(),[]);assert.equal(t.log.sets.length,2);
  ob(['two']);await t.api.sync();assert.ok(t.log.says.some(m=>m.includes('two')),'the encoder is told');
}
{ // the encoder must choose when a price moved
  const t=app();t.api.A.form('s');Object.assign(t.api.F,{who:'X',lines:[line('a',{ref:8000})]});t.api.A.review();assert.equal(t.api.stack.at(-1).v,'form');t.api.A.oldP('a');t.api.A.review();assert.equal(t.api.stack.at(-1).v,'review');
}
{ // the restock review shows the new selling price
  const t=app();restock(t);t.api.F.lines[0].np='990';assert.ok(t.api.V.review('r').includes('₱990.00'));
}
{ // borrowing: the lender's price is optional, saved, and shown while the item is being sold
  const t=app();t.api.A.form('bi');Object.assign(t.api.F,{who:'Partner',whoId:'c',lines:[line('a',{lp:'1,070'}),line('b',{lp:''})]});t.api.A.review();
  const sheet=t.api.V.review('bi');assert.ok(sheet.includes('₱1,070.00'));assert.ok(sheet.includes('Wala pang puhunan'));t.api.A.save();await tick();
  const w=t.log.batches[0].find(x=>x[1].startsWith('borrows/'))[2];assert.deepEqual(w.prices,{a:107000});assert.equal(t.log.batches[0].find(x=>x[1]==='products/a')[2].oweAt,107000);
  const card=(p,price)=>{const s=app();Object.assign(s.api.P.a,p);s.api.A.form('s');Object.assign(s.api.F,{who:'X',lines:[line('a',{price})]});return s.api.V.form('s')};
  assert.ok(card({owe:3,oweAt:9000},'95').includes('Puhunan sa hiniraman: <b>₱90.00'));assert.ok(!card({owe:3,oweAt:9000},'95').includes('Lugi ng'));
  assert.ok(card({owe:3,oweAt:9000},'85').includes('Lugi ng ₱5.00'));assert.ok(card({owe:3},'85').includes('Wala pang puhunan sa hiniraman'));assert.ok(!card({owe:0,oweAt:9000},'85').includes('hiniraman'));
}
{ // adding the price later
  const t=app();t.api.A.bor();t.api.setBOR([{id:'bw',...loan()}]);assert.ok(t.api.V.bor().includes('Wala pang puhunan'));t.api.A.lp('bw',{dataset:{pid:'a'}});
  t.env.$('#lp').value='0';t.api.A.saveLp();assert.equal(t.log.batches.length,0);t.env.$('#lp').value='70';t.api.A.saveLp();assert.deepEqual(t.log.batches[0][0],['update','borrows/bw',{'prices.a':7000}]);
  t.api.setBOR([{id:'bw',...loan(),prices:{a:7000}}]);assert.ok(t.api.V.bor().includes('₱210.00'));
}
console.log('phone page checks passed');process.exit();
