/* ---------- sending writes safely, shared by the desktop and the phone page (m/) ---------- */
const aud=(bt,action,entity,eid,before,after,reason)=>bt.set(nid('auditLogs'),{action,entity,eid,before:before||null,after:after||null,reason:reason||'',by:me.uid,byName:me.name,role:me.role,at:TS});
const reportConflict=(m,e)=>fs.doc('syncConflicts/'+m.id).set({kind:m.col,label:m.label,payload:m.payload||'',error:e?(e.code==='permission-denied'?'Duplicate DR number or insufficient permission':e.message):'The server rejected this during sync',status:'OPEN',by:me.uid,byName:me.name,at:TS}).catch(()=>{});
const outbox=()=>JSON.parse(localStorage.ob||'[]'),dropSent=id=>{localStorage.ob=JSON.stringify(outbox().filter(x=>x.id!==id))};
async function checkOutbox(){ // offline writes the server rejected after a restart would otherwise vanish silently; returns their labels
  const mine=outbox().filter(x=>x.uid===me.uid),lost=[];if(!mine.length||!navigator.onLine)return lost;
  try{
    await fs.waitForPendingWrites();
    for(const m of mine){
      const d=await fs.doc(m.col+'/'+m.id).get({source:'server'}).catch(e=>{if(e.code==='permission-denied')return{exists:false};throw e});
      if(!outbox().some(x=>x.id===m.id))continue; // answered in the meantime
      if(!d.exists){reportConflict(m,null);lost.push(m.label)}dropSent(m.id);
    }
  }catch(e){}
  return lost;
}
// Commits without waiting for a connection. The entry stays in localStorage.ob until the server answers.
function queue(bt,meta){
  if(meta){const o=outbox();o.push({...meta,uid:me.uid,at:Date.now()});localStorage.ob=JSON.stringify(o)}
  const done=()=>{if(meta)dropSent(meta.id)};
  return bt.commit().then(done,e=>{done();if(meta)reportConflict(meta,e);throw e});
}
async function send(bt,ok,meta){ // offline-safe commit: never claims "synced" before server confirms
  const p=queue(bt,meta),bad=e=>uiAlert('Rejected by the server: '+(e.code==='permission-denied'?'This account does not have permission to write to one of these collections. This does not necessarily mean the DR number is duplicated. Check Sync Conflicts and Firestore Security Rules.':e.message));
  if(!navigator.onLine){p.catch(bad);toast('Saved offline; will sync when online.');return true}
  try{await p;toast(ok);return true}catch(e){bad(e);return false}
}
