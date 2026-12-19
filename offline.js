// Browser version only: stores every app file on the phone, checks each one, resumes where it stopped, and says when it is done.
const el=document.createElement('div'); el.id='net'; el.hidden=true; el.setAttribute('role','status'); document.body.append(el);
const say=(t,ms)=>{ el.textContent=t; el.hidden=false; if(ms) setTimeout(()=>el.hidden=true,ms); };
const hex=b=>[...new Uint8Array(b)].map(x=>x.toString(16).padStart(2,'0')).join('');
let busy=false, again=0;
async function store(){
  if(busy) return; busy=true; clearTimeout(again);
  try{
    const {v,files}=await (await fetch('files.json?v='+Date.now(),{cache:'no-store'})).json(), c=await caches.open(v), total=files.reduce((s,f)=>s+f[1],0); let have=0, fresh=false, shown=-1;
    const tick=n=>{ const p=Math.min(99,Math.floor(n/total*100)); if(p!==shown) say(`عم ينزل ليشتغل بدون نت: ${shown=p}%`); };
    const todo=[]; for(const f of files) if(await c.match(f[0])) have+=f[1]; else todo.push(f);
    for(const [f,size,sha] of todo){ fresh=true; tick(have);
      const r=await fetch(`${f}?v=${sha}`); if(!r.ok) throw Error(f+' '+r.status); const rd=r.body.getReader(), parts=[]; let n=0;
      for(;;){ const {done,value}=await rd.read(); if(done) break; parts.push(value); n+=value.length; tick(have+n); }
      const b=new Blob(parts); if(hex(await crypto.subtle.digest('SHA-256',await b.arrayBuffer()))!==sha) throw Error('changed on the way: '+f);
      await c.put(f,new Response(b,{headers:{'Content-Type':r.headers.get('Content-Type'),'Content-Length':String(b.size)}})); have+=size; }
    await navigator.serviceWorker.register('sw.js'); await navigator.serviceWorker.ready; if(fresh) say('جاهز، صار يشتغل بدون نت ✓',6000);
  }catch(e){ console.warn(e); if(!el.hidden) say('وقف التنزيل، بيكمّل لحاله لما يرجع النت'); again=setTimeout(()=>{ if(!el.hidden) store(); },8000); }
  busy=false;
}
// An iPhone keeps Safari's data apart from the home-screen app's, so the download belongs in the latter.
if(navigator.standalone===false&&/iPhone|iPad|Macintosh/.test(navigator.userAgent)) say('لتنزيله: مشاركة ← إضافة إلى الشاشة الرئيسية، وافتحه من هناك');
else if('serviceWorker' in navigator&&window.caches){ store(); addEventListener('online',store); }
