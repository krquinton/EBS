const cfg={apiKey:"AIzaSyC_WSKlDHdgYeAY9vGVvrwhMJMk1JtE6OQ",authDomain:"ebsuzara.firebaseapp.com",projectId:"ebsuzara",storageBucket:"ebsuzara.firebasestorage.app",messagingSenderId:"1095243303031",appId:"1:1095243303031:web:ae5b5370194ffde5cd5e72"};
// test database on this PC only: open a page with ?emu while the emulators run (tests/seed.mjs)
if(location.hostname==='127.0.0.1'&&/[?&]emu\b/.test(location.search))sessionStorage.emu='1';
const EMU=location.hostname==='127.0.0.1'&&sessionStorage.emu==='1';
if(EMU)cfg.projectId='demo-ebs';
firebase.initializeApp(cfg);
const auth=firebase.auth(),fs=firebase.firestore(),TS=firebase.firestore.FieldValue.serverTimestamp(),inc=firebase.firestore.FieldValue.increment;
if(EMU){auth.useEmulator('http://127.0.0.1:9099',{disableWarnings:true});fs.useEmulator('127.0.0.1',8787)}
fs.enablePersistence({synchronizeTabs:true}).catch(()=>{}); // offline cache + durable write queue (IndexedDB)
const $=s=>document.querySelector(s),C=n=>fs.collection(n),nid=n=>fs.collection(n).doc();
// Customers and suppliers for the forms: one server read a day per device, then the saved copy. The day's record count catches a saved copy that lost records.
async function dayList(col,force){
  const key='day.'+col,q=C(col).limit(500),[day,n]=(localStorage[key]||'').split(':');let s;
  if(!force&&day===today())s=await q.get({source:'cache'}).catch(()=>null);
  if(!s||s.empty||s.size<Number(n)){s=await q.get(force?{source:'server'}:{});if(!s.metadata.fromCache)localStorage[key]=today()+':'+s.size}
  return s.docs.map(d=>({id:d.id,...d.data()})).filter(x=>x.active!==false).sort((a,b)=>(a.name||'').localeCompare(b.name||''));
}
const uuid=()=>globalThis.crypto?.randomUUID?crypto.randomUUID():'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g,c=>{const r=Math.random()*16|0;return(c==='x'?r:(r&3|8)).toString(16)});
const transactionRef=n=>fs.collection(n).doc(uuid());
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const peso=c=>(c<0?'-₱':'₱')+(Math.abs(c)/100).toLocaleString('en-PH',{minimumFractionDigits:2,maximumFractionDigits:2});
const toC=v=>Math.round(parseFloat(v||0)*100),pe=c=>(c/100).toFixed(2);
const today=()=>new Date().toLocaleDateString('en-CA',{timeZone:'Asia/Manila'});
const dk=s=>s.toUpperCase().replace(/[\/\s]/g,'_');
const MODES=['Cash','Check','Charge','Lost'];
let me,P={},U={},Q={},D=[],cur='dash',started=false,R=[],unsub=null,PEND=0;
let sortedProductIds=[], productSignature='', renderQueued=false, lastPageHtml='', productPage=0;
const PRODUCT_PAGE_SIZE=100;
/* ---------- roles + permissions (enforced by firestore.rules; a key added here needs a rule there) ---------- */
const ROLES={encoder:'Encoder',inventory:'Inventory',admin:'Admin',superadmin:'Superadmin'};
const PERMS=[ // key, label, roles that have it by default
 ['sales','Sales, returns, payments, borrowed','encoder admin'],
 ['customers','Add and edit customers and accounts','encoder admin'],
 ['reports','Reports and profit','encoder admin'],
 ['restock','Restock','inventory admin'],
 ['products','Add and edit products, CSV import','inventory admin'],
 ['count','Adjust stock (Admin role only) and reconcile','admin'],
 ['price','Change selling price','admin'],
 ['cost','Change cost','admin'],
 ['saleAdmin','Edit, reverse and delete sales','admin'],
 ['reverse','Reverse restocks, delete products','admin'],
 ['supplierPay','Pay suppliers, 2307 and bank details','admin'],
 ['archive','Archive customers, accounts and suppliers','admin'],
 ['audit','Audit log and resolving sync conflicts','admin'],
 ['analytics','Analytics','admin'],
 ['payroll','Employees, payroll, cash advances and saved pay','admin'],
 ['hours','Enter work hours','admin'],
 ['request','Request a cash advance or expense','encoder admin'],
 ['expenses','Approve requests, expenses and closing the day','admin'],
 ['bank','Checking accounts and checks','admin']];
const defaultPerms=role=>Object.fromEntries(PERMS.map(([k,,r])=>[k,role==='superadmin'||r.split(' ').includes(role)]));
const can=(...keys)=>me.role==='superadmin'||keys.some(k=>me.perms?.[k]===true);
const PAGE_PERMS={daily:['sales'],sales:['sales','saleAdmin'],customers:['sales','customers','archive'],restocks:['restock','reverse'],suppliers:['restock','supplierPay'],recv:['sales'],borrow:['sales'],count:['count'],reports:['reports'],audit:['audit'],analytics:['analytics'],expenses:['expenses'],bank:['bank'],employees:['payroll'],users:[],settings:[]};
const canPage=p=>!PAGE_PERMS[p]||can(...PAGE_PERMS[p]);
const canSeeSales=()=>can('sales','saleAdmin','reports');
const stk=i=>r3(P[i]?.stock);
const ours=i=>r3(stk(i)-(P[i]?.owe||0)); // on the shelf minus what we must give back; low-stock checks use this
const owned=i=>r3(ours(i)+(P[i]?.lent||0)); // includes items lent out; stock value uses this
// base = latest supplier price, for display and prefill. cost = weighted average, which profit uses so older stock keeps its own cost.
const basePrice=p=>p?.base??p?.cost??0;
// A special order is bought once. It is done when it arrived (a restock sets base) and nothing is left, owed or lent.
const specialDone=p=>!!p.special&&p.base!=null&&!p.stock&&!p.owe&&!p.lent;
const specialTag=p=>p.special?' <span class="tag">Special order</span>':'';
const PRICE_CHIP_DAYS=14;
const priceUpdated=(p,now=today())=>!!p.priceAt&&(Date.parse(now)-Date.parse(p.priceAt))/864e5<PRICE_CHIP_DAYS;
const fmtTin=v=>{const d=String(v||'').replace(/\D/g,'');return[d.slice(0,3),d.slice(3,6),d.slice(6,9),d.slice(9)].filter(Boolean).join('-')};
const tinOk=v=>/^(\d{9}(\d{3,5})?)?$/.test(String(v||'').replace(/[\s-]/g,''));
function refreshProductIndex(){sortedProductIds=Object.keys(P).sort((a,b)=>(P[a]?.name||'').localeCompare(P[b]?.name||''));}
function signatureOf(obj){try{return JSON.stringify(obj)}catch(_){return String(Object.keys(obj).length)}}

/* ---------- centered app dialogs (replaces browser prompt/confirm/alert) ---------- */
let dialogBusy=Promise.resolve();
function showDialog({title='Notice',message='',kind='alert',value='',placeholder='',inputType='text',confirmText='Continue',cancelText='Cancel'}){
 return new Promise(resolve=>{
  const host=$('#uiDialog');
  host.innerHTML=`<div class="ui-dialog-card" role="dialog" aria-modal="true"><h3>${esc(title)}</h3><p>${esc(message)}</p>${kind==='prompt'?`<input id="uiDialogInput" type="${esc(inputType)}" value="${esc(value)}" placeholder="${esc(placeholder)}" autocomplete="off">`:''}<div class="ui-dialog-actions">${kind==='alert'?'':`<button type="button" id="uiDialogCancel">${esc(cancelText)}</button>`}<button type="button" class="p" id="uiDialogOK">${esc(kind==='alert'?'OK':confirmText)}</button></div></div>`;
  host.classList.add('on');
  const finish=result=>{host.classList.remove('on');host.innerHTML='';resolve(result)};
  $('#uiDialogOK').onclick=()=>finish(kind==='prompt'?$('#uiDialogInput').value:kind==='confirm'?true:undefined);
  const cancel=$('#uiDialogCancel');if(cancel)cancel.onclick=()=>finish(kind==='prompt'?null:false);
  host.onclick=e=>{if(e.target===host&&kind!=='alert')finish(kind==='prompt'?null:false)};
  const inp=$('#uiDialogInput');if(inp){inp.addEventListener('keydown',e=>{if(e.key==='Enter'){$('#uiDialogOK').click()}if(e.key==='Escape'&&cancel)cancel.click()});inp.focus();inp.select()}else $('#uiDialogOK').focus();
 });
}
const toast=(m,ms=2600)=>{const t=$('#toast');t.textContent=m;t.classList.add('on');clearTimeout(toast.h);toast.h=setTimeout(()=>t.classList.remove('on'),ms)};
const uiAlert=message=>{showDialog({title:'Notice',message:String(message??''),kind:'alert'});};
const uiConfirm=(message,title='Please confirm')=>showDialog({title,message:String(message??''),kind:'confirm',confirmText:'Confirm'});
const uiPrompt=(message,value='',opts={})=>showDialog({title:opts.title||'Enter details',message:String(message??''),kind:'prompt',value:value??'',placeholder:opts.placeholder||'',inputType:opts.inputType||'text',confirmText:opts.confirmText||'Save'});


