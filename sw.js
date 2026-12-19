const V='khizana-c26be14eca';
self.addEventListener('install',()=>self.skipWaiting());
// other sites on the same address keep their own storage: touch only caches named khizana-
self.addEventListener('activate',e=>e.waitUntil(caches.keys().then(k=>Promise.all(k.filter(x=>x!==V&&x.startsWith('khizana-')).map(x=>caches.delete(x)))).then(()=>self.clients.claim())));
self.addEventListener('fetch',e=>{ const u=new URL(e.request.url); if(e.request.method!=='GET'||u.origin!==location.origin||u.searchParams.has('v')) return;
  const key=u.href===self.registration.scope||e.request.mode==='navigate'?new URL('index.html',self.registration.scope):e.request;
  e.respondWith(caches.open(V).then(c=>c.match(key,{ignoreSearch:true})).then(r=>r||fetch(e.request))); });
