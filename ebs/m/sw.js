// Keeps the app files on the phone so it opens fast and without internet. Data and sign-in never pass through here.
// VERSION must change with the files: node tests/mobile.test.mjs prints the value to use.
const VERSION='f85e3137bc00';
const FILES=['./','index.html','style.css','logic.js','app.js','manifest.webmanifest','icon-192.png','../js/core.js','../js/units.js','../js/outbox.js','../js/post.js','https://www.gstatic.com/firebasejs/10.12.2/firebase-app-compat.js','https://www.gstatic.com/firebasejs/10.12.2/firebase-auth-compat.js','https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore-compat.js'];
const APP='ebs-m-'+VERSION,FONTS='ebs-m-fonts',urls=new Set(FILES.map(f=>new URL(f,location).href));
addEventListener('install',e=>e.waitUntil(caches.open(APP).then(c=>c.addAll(FILES.map(f=>new Request(f,{cache:'reload'}))))));
// No skipWaiting: a new version starts on the next open, never in the middle of a form.
addEventListener('activate',e=>e.waitUntil(caches.keys().then(ks=>Promise.all(ks.filter(k=>k.startsWith('ebs-m-')&&k!==APP&&k!==FONTS).map(k=>caches.delete(k))))));
addEventListener('fetch',e=>{
  const r=e.request,u=new URL(r.url);if(r.method!=='GET')return;
  if(r.mode==='navigate')e.respondWith(caches.open(APP).then(c=>c.match('./')).then(x=>x||fetch(r)));
  else if(urls.has(u.href))e.respondWith(caches.open(APP).then(c=>c.match(r)).then(x=>x||fetch(r)));
  else if(/^fonts\.(googleapis|gstatic)\.com$/.test(u.hostname))e.respondWith(caches.open(FONTS).then(c=>c.match(r).then(x=>x||fetch(r).then(n=>{if(n.ok||n.type==='opaque')c.put(r,n.clone());return n}))));
});
