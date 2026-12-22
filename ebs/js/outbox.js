/* ---------- sending writes safely, shared by the desktop and the phone page (m/) ---------- */
const aud=(bt,action,entity,eid,before,after,reason)=>bt.set(nid('auditLogs'),{action,entity,eid,before:before||null,after:after||null,reason:reason||'',by:me.uid,byName:me.name,role:me.role,at:TS});
const reportConflict=(m,e)=>fs.doc('syncConflicts/'+m.id).set({kind:m.col,label:m.label,payload:m.payload||'',error:e?(e.code==='permission-denied'?'Duplicate DR number or insufficient permission':e.message):'The server rejected this during sync',status:'OPEN',by:me.uid,byName:me.name,at:TS}).catch(()=>{});
async function checkOutbox(){ // offline writes the server rejected after a restart would otherwise vanish silently
  const mine=()=>JSON.parse(localStorage.ob||'[]').filter(x=>x.uid===me.uid);if(!mine().length||!navigator.onLine)return;
  try{await fs.waitForPendingWrites();for(const m of mine()){const d=await fs.doc(m.col+'/'+m.id).get({source:'server'});if(!d.exists)reportConflict(m,null)}
    localStorage.ob=JSON.stringify(JSON.parse(localStorage.ob||'[]').filter(x=>x.uid!==me.uid))}catch(e){}
}
// Commits without waiting for a connection. The entry stays in localStorage.ob until the server answers.
function queue(bt,meta){
  if(meta){const o=JSON.parse(localStorage.ob||'[]');o.push({...meta,uid:me.uid,at:Date.now()});localStorage.ob=JSON.stringify(o)}
  const done=()=>{if(meta)localStorage.ob=JSON.stringify(JSON.parse(localStorage.ob||'[]').filter(x=>x.id!==meta.id))};
  return bt.commit().then(done,e=>{done();if(meta)reportConflict(meta,e);throw e});
}
async function send(bt,ok,meta){ // offline-safe commit: never claims "synced" before server confirms
  const p=queue(bt,meta),bad=e=>uiAlert('Rejected by the server: '+(e.code==='permission-denied'?'This account does not have permission to write to one of these collections. This does not necessarily mean the DR number is duplicated. Check Sync Conflicts and Firestore Security Rules.':e.message));
  if(!navigator.onLine){p.catch(bad);toast('Saved offline; will sync when online.');return true}
  try{await p;toast(ok);return true}catch(e){bad(e);return false}
}
