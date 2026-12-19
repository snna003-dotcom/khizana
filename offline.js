// Browser version only: stores every app file on the phone, checks each one, resumes where it stopped, and says when it is done.
const el=document.createElement('div'); el.id='net'; el.hidden=true; el.setAttribute('role','status'); document.body.append(el);
const say=(t,ms)=>{ el.textContent=t; el.hidden=false; if(ms) setTimeout(()=>el.hidden=true,ms); };
const hex=b=>[...new Uint8Array(b)].map(x=>x.toString(16).padStart(2,'0')).join('');
const PIECE=1<<20, clean=async(c,sha)=>{ for(const k of await c.keys()) if(k.url.includes(`/part/${sha}/`)) await c.delete(k); };
let busy=false, again=0, awake=null;
const stayOn=async()=>{ try{ awake=await navigator.wakeLock?.request('screen'); }catch{} };
async function store(){
  if(busy) return; busy=true; clearTimeout(again);
  try{
    const {v,files}=await (await fetch('files.json?v='+Date.now(),{cache:'no-store'})).json(), c=await caches.open(v), total=files.reduce((s,f)=>s+f[1],0); let have=0, fresh=false, shown=-1;
    const tick=n=>{ const p=Math.min(99,Math.floor(n/total*100)); if(p!==shown) say(`عم ينزل ليشتغل بدون نت: ${shown=p}%`); };
    const older=await Promise.all((await caches.keys()).filter(k=>k!==v&&k.startsWith('khizana-')).map(k=>caches.open(k)));
    const reuse=async([f,,sha])=>{ for(const o of older){ const r=await o.match(f); if(r&&hex(await crypto.subtle.digest('SHA-256',await r.clone().arrayBuffer()))===sha){ await c.put(f,r); return true; } } return false; }; // unchanged since the last version
    const todo=[]; for(const f of files) if(await c.match(f[0])||await reuse(f)) have+=f[1]; else todo.push(f);
    if(todo.length) await stayOn();
    for(const [f,size,sha] of todo){ fresh=true; tick(have);
      const url=`${f}?v=${sha}`, parts=[]; let type='', got=0;
      const read=async r=>{ const rd=r.body.getReader(), o=[]; for(let n=0;;){ const {done,value}=await rd.read(); if(done) return new Blob(o); o.push(value); n+=value.length; tick(have+got+n); } };
      for(let i=0;got<size;i++){ // big files come in pieces, each kept at once, so a locked screen costs one piece at most
        const key=`part/${sha}/${i}`, end=Math.min(size,(i+1)*PIECE)-1, old=await c.match(key); let p;
        if(old){ p=await old.blob(); type=old.headers.get('Content-Type'); }
        else{ const r=await fetch(url,size>PIECE?{headers:{Range:`bytes=${i*PIECE}-${end}`}}:{}); if(!r.ok) throw Error(f+' '+r.status); type=r.headers.get('Content-Type'); p=await read(r);
          if(r.status===200){ parts.length=0; parts.push(p); break; } // server sent the whole file
          if(p.size!==end+1-i*PIECE) throw Error('cut short: '+f); await c.put(key,new Response(p,{headers:{'Content-Type':type}})); }
        parts.push(p); got+=p.size; tick(have+got); }
      const b=new Blob(parts); if(hex(await crypto.subtle.digest('SHA-256',await b.arrayBuffer()))!==sha) { await clean(c,sha); throw Error('changed on the way: '+f); }
      await c.put(f,new Response(b,{headers:{'Content-Type':type,'Content-Length':String(b.size)}})); await clean(c,sha); have+=size; }
    await navigator.serviceWorker.register('sw.js'); await navigator.serviceWorker.ready; if(fresh) say('جاهز، صار يشتغل بدون نت ✓',6000);
  }catch(e){ console.warn(e); if(!el.hidden) say('وقف التنزيل، بيكمّل لحاله لما يرجع النت'); again=setTimeout(()=>{ if(!el.hidden) store(); },8000); }
  busy=false; awake?.release().catch(()=>{}); awake=null;
}
// An iPhone keeps Safari's data apart from the home-screen app's, so the download belongs in the latter.
if(navigator.standalone===false&&/iPhone|iPad|Macintosh/.test(navigator.userAgent)) say('لتنزيله: مشاركة ← إضافة إلى الشاشة الرئيسية، وافتحه من هناك');
else if('serviceWorker' in navigator&&window.caches){ store(); addEventListener('online',store); document.addEventListener('visibilitychange',()=>{ if(!document.hidden){ if(busy) stayOn(); else if(!el.hidden) store(); } }); }
