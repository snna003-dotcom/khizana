import * as DB from './db.js';
import { Stage, KINDS, SHAPE, slotOf, prepare, dressAll, bodyFrom, normaliseBody, sideProfile, mannequin, canvas, blobCanvas, toBlob, bbox } from './figure.js';
import { bodyGroup } from './mannequin.js';
import { wrap, WRAPS, COLORS, fabricTexture } from './hijab.js';
const ml = () => import('./ml.js');           // 13 MB runtime: loaded only when something is cut
const SEASONS=['شتا','ربيع','صيف','خريف'], WARM=['خفيف','متوسط','دافي','دافي كتير'];
const CUTKINDS=Object.keys(KINDS).filter(k=>k!=='hijab'), CUTNAMES=CUTKINDS.map(k=>KINDS[k]);
const $=(q,r=document)=>r.querySelector(q), $$=(q,r=document)=>[...r.querySelectorAll(q)];
const esc=s=>String(s).replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'})[c]);
const PATHS={plus:'<path d="M12 5v14M5 12h14"/>',x:'<path d="M6 6l12 12M18 6L6 18"/>',swap:'<path d="M7 4L3.5 7.5 7 11M3.5 7.5H17M17 13l3.5 3.5L17 20M20.5 16.5H7"/>',trash:'<path d="M4 7h16M9 7V4h6v3M6.5 7l1 13h9l1-13"/>',save:'<path d="M12 4v11M7.5 10.5L12 15l4.5-4.5M5 20h14"/>',temp:'<path d="M14 14.5V5a2 2 0 10-4 0v9.5a4 4 0 104 0z"/>',cam:'<path d="M4 8h3.5L9 5.5h6L16.5 8H20v11H4z"/><circle cx="12" cy="13" r="3.4"/>',img:'<path d="M4 5h16v14H4zM4 16l5-5 4 4 2.5-2.5L20 17"/>',grid:'<path d="M4 4h6.5v6.5H4zM13.5 4H20v6.5h-6.5zM4 13.5h6.5V20H4zM13.5 13.5H20V20h-6.5z"/>',body:'<circle cx="12" cy="5" r="2.4"/><path d="M8 21l1-7-2-4.5h10L15 14l1 7"/>',size:'<path d="M4 9V4h5M20 15v5h-5M4 4l6 6M20 20l-6-6"/>',dots:'<circle cx="6" cy="12" r="1"/><circle cx="12" cy="12" r="1"/><circle cx="18" cy="12" r="1"/>'};
const icon=n=>`<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${PATHS[n]}</svg>`;
const urls=new WeakMap(), src=b=>{ if(!b) return ''; if(!urls.has(b)) urls.set(b,URL.createObjectURL(b)); return urls.get(b); };
const uid=()=>Date.now().toString(36)+Math.random().toString(36).slice(2,6), deg=t=>`\u2066${t}°\u2069`;
const FULL='ما انحفظت. يمكن مساحة الموبايل مليانة';

/* ---------- small UI ---------- */
function toast(t){
  let e=$('#toast'); if(!e){ e=document.createElement('div'); e.id='toast'; e.setAttribute('role','status'); }
  ($$('dialog[open]').pop()||document.body).append(e); e.textContent=t; void e.offsetWidth; e.classList.add('on');
  clearTimeout(e.t); e.t=setTimeout(()=>e.classList.remove('on'),3000);
}
function dialog(cls, html){
  const d=document.createElement('dialog'); d.className=cls; d.innerHTML=html; document.body.append(d);
  d.addEventListener('close',()=>{ const t=$('#toast',d); if(t) document.body.append(t); d.remove(); }); d.showModal(); return d;
}
function sheet(html){ const d=dialog('sheet','<div class="grab"></div>'+html); d.addEventListener('click',e=>{ if(e.target===d) d.close(); }); return d; }
const choose=(title,note,opts)=>new Promise(ok=>{
  let r=null; const d=sheet(`<h2>${title}</h2>${note?`<p class="note">${note}</p>`:''}<div class="stack">${opts.map((o,i)=>`<button class="opt ${o.danger?'danger':''}" data-i="${i}">${o.icon?icon(o.icon):''}<span>${o.label}${o.sub?`<small>${o.sub}</small>`:''}</span></button>`).join('')}</div>`);
  $$('.opt',d).forEach(b=>b.onclick=()=>{ r=opts[b.dataset.i].value; d.close(); }); d.addEventListener('close',()=>ok(r));
});
const sure=async(title,note)=>await choose(title,note,[{label:'حذف',danger:true,icon:'trash',value:1},{label:'إلغاء',value:0}])===1;
const chips=(list,on,multi)=>`<div class="chips">${list.map((s,i)=>`<button type="button" class="chip" data-v="${i}" aria-pressed="${multi?on.includes(s):i===on}">${s}</button>`).join('')}</div>`;
const wireChips=(d,multi)=>$$('.chip',d).forEach(c=>c.onclick=()=>{ if(multi) c.setAttribute('aria-pressed',c.getAttribute('aria-pressed')!=='true'); else $$('.chip',d).forEach(x=>x.setAttribute('aria-pressed',x===c)); });
const picked=d=>+$('.chip[aria-pressed=true]',d).dataset.v;
// the Android back button calls this; false means "nothing to close"
window.goBack=()=>{ const d=$$('dialog[open]').pop(); if(d){ d.close(); return true; } if(!$('#menu').hidden){ closeMenu(); return true; } if(!$('#fit').hidden){ $('#fit .ok').click(); return true; } return false; };

/* ---------- state ---------- */
const S={items:[],bodies:[],outfits:[],worn:{},bodyId:'m',bodyRev:0,dollShape:{},cat:'top',temp:18}, ready=new Map();
const SLOTS=['head','top','outer','bottom','shoes','bag'];
const item=id=>S.items.find(i=>i.id===id);
let stage, doll, dollBody;
const getDoll=()=>doll||=mannequin(bodyGroup);
async function bodyOf(id){
  const b=S.bodies.find(x=>x.id===id); if(b) return bodyFrom(await blobCanvas(b.front),b.back?await blobCanvas(b.back):null,b.lm,b.shape,b.side);
  const m=getDoll(); return bodyFrom(m.front,m.back,m.lm,S.dollShape);
}
async function prepared(i){
  const k=i.id+(i.rev||0); let g=ready.get(k);
  if(!g){ g=prepare(i,await blobCanvas(i.front),i.back?await blobCanvas(i.back):null); ready.set(k,g);
    if(ready.size>20) for(const [q,o] of ready) if(!Object.values(S.worn).includes(o.it.id)){ o.ft.dispose(); o.bt.dispose(); ready.delete(q); if(ready.size<=14) break; } }
  g.it=i; return g;
}
const scarf=async(i,body)=>wrap(i.style,i.color,i.fabric?fabricTexture(await blobCanvas(i.fabric)):null,body);
let chain=Promise.resolve();
const queue=f=>chain=chain.then(f).catch(e=>{ console.error(e); toast('ما زبط تلبيس القطعة'); }); // one at a time, so quick taps cannot overtake each other
let shown='';
const refresh=()=>queue(async()=>{
  const on=SLOTS.map(s=>[s,item(S.worn[s])]).filter(([,i])=>i), key=S.bodyRev+JSON.stringify(on.map(([s,i])=>[s,i.id,i.rev||0,i.adj||{}])); if(key===shown) return; shown=key;
  const parts={}; let hj=null; for(const [s,i] of on) if(i.style) hj=i; else parts[s]=await prepared(i);
  const {groups,body}=dressAll(parts,stage.body); if(hj) groups.head=await scarf(hj,body); for(const s of SLOTS) stage.setPart(s,groups[s]||null); });
const changed=()=>{ DB.setKV('worn',S.worn); drawTray(); return refresh(); };
function wear(id){
  const i=item(id); if(!i) return; if(i.kind==='dress') delete S.worn.bottom;
  if(i.kind==='bottom'&&item(S.worn.top)?.kind==='dress') delete S.worn.top;
  S.worn[slotOf(i.kind)]=id; return changed();
}
function setWorn(w){ S.worn={}; for(const k in w) if(item(w[k])) S.worn[k]=w[k]; return changed(); }
async function setBody(id){ S.bodyId=id; DB.setKV('body',id); drawWho(); await queue(async()=>{ stage.setBody(await bodyOf(id)); S.bodyRev++; }); return refresh(); }

/* ---------- temperature ---------- */
const WEIGHT={top:1,outer:1.5,bottom:.8,head:.4,shoes:.4,bag:0};
const ideal=w=>{ let s=0; for(const k in w){ const i=item(w[k]); if(i) s+=((i.warm||0)+(k==='outer'?.6:0))*WEIGHT[k]; } return Math.round(30-s*3.1); };
const rangeText=w=>`من ${deg(ideal(w)-6)} إلى ${deg(ideal(w)+6)}`;
const forTemp=t=>S.outfits.filter(o=>Math.abs(ideal(o.worn)-t)<=6).sort((a,b)=>Math.abs(ideal(a.worn)-t)-Math.abs(ideal(b.worn)-t));

/* ---------- getting a photo ---------- */
function limit(source,w,h,max=1280){ const k=Math.min(1,max/Math.max(w,h)),c=canvas(w*k,h*k),x=c.getContext('2d',{willReadFrequently:true}); x.imageSmoothingQuality='high'; x.drawImage(source,0,0,c.width,c.height); return c; }
const fromGallery=()=>new Promise(ok=>{
  const f=document.createElement('input'); f.type='file'; f.accept='image/*'; f.style.display='none'; document.body.append(f); const end=v=>{ f.remove(); ok(v); };
  f.onchange=async()=>{ try{ const b=await createImageBitmap(f.files[0]); end(limit(b,b.width,b.height)); }catch{ toast('ما انفتحت الصورة. جرّب صورة JPG أو PNG'); end(null); } };
  f.oncancel=()=>end(null); f.click();
});
const GUIDE='<svg class="guide" viewBox="0 0 100 240" fill="none" stroke="#fff" stroke-width="1.4" stroke-dasharray="4 4"><ellipse cx="50" cy="20" rx="11" ry="15"/><path d="M44 36c-12 4-20 6-22 16L9 116l8 3 14-48 2 45-2 112h15l4-92 4 92h15l-2-112 2-45 14 48 8-3-13-64c-2-10-10-12-22-16"/></svg>';
const fromCamera=mode=>new Promise(async ok=>{
  let stream,face='environment',wait=mode?5:0,out=null,timer=null;
  const title=mode==='side'?'وقفة من الجنب، من الراس للقدم':mode?'كل الجسم من الراس للقدم':'القطعة لحالها وبإضاءة منيحة';
  const d=dialog('full',`<div class="bar"><button class="no" aria-label="إغلاق">${icon('x')}</button><h2>${title}</h2><span class="sp"></span></div><div class="view"><video playsinline muted autoplay></video>${mode==='body'?GUIDE:''}<div class="count" hidden></div></div><div class="shoot"><button class="tm"></button><button class="snap" aria-label="تصوير"></button><button class="fl">قلب الكاميرا</button></div>`), v=$('video',d);
  const stop=()=>stream?.getTracks().forEach(t=>t.stop());
  const start=async()=>{ stop(); stream=await navigator.mediaDevices.getUserMedia({audio:false,video:{facingMode:face,width:{ideal:1920},height:{ideal:1080}}}); if(!d.isConnected) return stop(); v.srcObject=stream; };
  const tm=()=>$('.tm',d).textContent=wait?`مؤقت ${wait} ث`:'بدون مؤقت'; tm(); $('.tm',d).onclick=()=>{ wait=wait===0?5:wait===5?10:0; tm(); };
  $('.no',d).onclick=()=>d.close(); $('.fl',d).onclick=()=>{ face=face==='user'?'environment':'user'; start().catch(()=>toast('ما في كاميرا تانية')); };
  const shoot=()=>{ if(!v.videoWidth) return; out=limit(v,v.videoWidth,v.videoHeight); d.close(); };
  $('.snap',d).onclick=()=>{ if(timer) return; if(!wait) return shoot(); let n=wait; const c=$('.count',d); c.hidden=false; c.textContent=n; timer=setInterval(()=>{ c.textContent=--n; if(n<=0){ clearInterval(timer); shoot(); } },1000); };
  d.addEventListener('close',()=>{ clearInterval(timer); stop(); ok(out); });
  try{ await start(); }catch{ d.close(); toast('ما في وصول للكاميرا. اسمح فيها من إعدادات الموبايل أو اختار من الصور'); }
});
async function photo(title,note,mode,extra=[]){
  const a=await choose(title,note,[{label:'تصوير بالكاميرا',icon:'cam',value:'c'},{label:'اختيار من الصور',icon:'img',value:'g'},...extra]);
  return a==='c'?fromCamera(mode):a==='g'?fromGallery():a;
}

/* ---------- cutting out: resolves {cut, kind, lm} or null ---------- */
const cutter=(cv,{person=false,kind='top',fixed=false}={})=>new Promise(ok=>{
  const w=cv.width,h=cv.height,mk=canvas(w,h),mx=mk.getContext('2d',{willReadFrequently:true}),undo=[];
  let out=null,tool='tap',pts=[],auto=true,lm=null,clothes=null,job=0,last=null;
  const d=dialog('full',`<div class="bar"><button class="no" aria-label="إلغاء">${icon('x')}</button><h2>${person?'تحديد الشخص':'تحديد القطعة'}</h2><button class="next" disabled>تمام</button></div>${person||fixed?'':chips(CUTNAMES,CUTKINDS.indexOf(kind))}<div class="view"><canvas width="${w}" height="${h}"></canvas><div class="busy"><i></i><span>عم بقص الصورة...</span></div></div><p class="tip"></p><div class="tools">${person?'':'<button data-t="tap">ضغطة عالقطعة</button>'}<button data-t="add">فرشاة إضافة</button><button data-t="cut">ممحاة</button><button data-t="undo">تراجع</button></div>`);
  const c=$('canvas',d),x=c.getContext('2d'),busy=$('.busy',d),next=$('.next',d),tip=$('.tip',d),tmp=canvas(w,h),tx=tmp.getContext('2d');
  const paint=()=>{ x.globalAlpha=1; x.fillStyle='#101714'; x.fillRect(0,0,w,h); x.globalAlpha=.28; x.drawImage(cv,0,0); x.globalAlpha=1;
    tx.globalCompositeOperation='copy'; tx.drawImage(mk,0,0); tx.globalCompositeOperation='source-in'; tx.drawImage(cv,0,0); x.drawImage(tmp,0,0); };
  const keep=()=>{ undo.push(mx.getImageData(0,0,w,h)); if(undo.length>6) undo.shift(); };
  const setMask=m=>{ const g=mx.createImageData(w,h); let n=0; for(let i=0;i<m.length;i++){ const v=m[i]*255; g.data[i*4]=g.data[i*4+1]=g.data[i*4+2]=255; g.data[i*4+3]=v; if(v>127) n++; }
    mx.putImageData(g,0,0); next.disabled=n<200; tip.textContent=n<200?(person?'ما لقيت شخص. لوّن عليه بفرشاة الإضافة':'ما لقيت قطعة. اضغط عليها بالصورة'):person?'صلّح الأطراف بالفرشاة أو الممحاة إذا لزم':'إذا التحديد غلط، اضغط على القطعة نفسها'; paint(); };
  const tools=()=>$$('.tools button',d).forEach(b=>b.setAttribute('aria-pressed',b.dataset.t===tool)); if(person) tool='add'; tools();
  const spots=M=>{ const mid=(a,b,t=.5)=>({x:a.x+(b.x-a.x)*t,y:a.y+(b.y-a.y)*t}); if(!lm||lm[11].v<.6||lm[12].v<.6) return M.suggest(cv,kind==='shoes'?2:1);
    const sh=mid(lm[11],lm[12]),hp=mid(lm[23],lm[24]);
    return kind==='bottom'?[mid(lm[23],lm[25]),mid(lm[24],lm[26])]:kind==='shoes'?[lm[31],lm[32]]:kind==='head'?[{x:lm[0].x,y:lm[0].y-Math.abs(lm[7].x-lm[8].x)*.95}]:kind==='outer'?[mid(lm[11],lm[23],.3),mid(lm[12],lm[24],.3)]:kind==='dress'?[mid(sh,hp,.4),mid(hp,mid(lm[25],lm[26]),.5)]:kind==='bag'?[{x:w/2,y:h/2}]:[mid(sh,hp,.4)]; };
  const run=async()=>{ const me=++job; busy.hidden=false; await new Promise(r=>setTimeout(r,60));
    try{ const M=await ml(); let m;
      if(person){ lm=await M.findPose(cv); m=(await M.cutPerson(cv)).mask; }
      else { if(auto&&lm===null){ lm=await M.findPose(cv)||false; if(lm) clothes=(await M.cutPerson(cv)).clothes; }
        if(auto) pts=spots(M).map(p=>({x:Math.min(w-1,Math.max(0,p.x)),y:Math.min(h-1,Math.max(0,p.y))})); m=await M.cutAt(cv,pts);
        if(auto&&clothes&&['top','outer','dress','bottom'].includes(kind)) for(let i=0;i<m.length;i++) if(clothes[i]<.25) m[i]=0; }
      if(me===job&&d.isConnected) setMask(m);
    }catch(e){ console.error(e); if(d.isConnected){ tip.textContent='القص التلقائي ما اشتغل على هالجهاز. لوّن القطعة بفرشاة الإضافة'; tool='add'; tools(); paint(); } }
    if(me===job) busy.hidden=true; };
  const at=e=>{ const b=c.getBoundingClientRect(); return {x:(e.clientX-b.left)/b.width*w,y:(e.clientY-b.top)/b.height*h,r:20/b.width*w}; };
  const stroke=(a,b)=>{ mx.globalCompositeOperation=tool==='add'?'source-over':'destination-out'; mx.strokeStyle='#fff'; mx.lineWidth=b.r*2; mx.lineCap='round'; mx.beginPath(); mx.moveTo(a.x,a.y); mx.lineTo(b.x+.01,b.y); mx.stroke(); mx.globalCompositeOperation='source-over'; next.disabled=false; paint(); };
  c.onpointerdown=e=>{ const p=at(e); c.setPointerCapture(e.pointerId); keep(); if(tool==='tap'){ pts=auto?[p]:[...pts,p]; auto=false; run(); } else { last=p; stroke(p,p); } };
  c.onpointermove=e=>{ if(last){ const p=at(e); stroke(last,p); last=p; } }; c.onpointerup=c.onpointercancel=()=>last=null;
  $$('.tools button',d).forEach(b=>b.onclick=()=>{ if(b.dataset.t!=='undo'){ tool=b.dataset.t; return tools(); } const g=undo.pop(); if(g){ mx.putImageData(g,0,0); paint(); if(tool==='tap') pts.pop(); } });
  $$('.chip',d).forEach(b=>b.onclick=()=>{ kind=CUTKINDS[b.dataset.v]; $$('.chip',d).forEach(z=>z.setAttribute('aria-pressed',z===b)); auto=true; run(); });
  $('.no',d).onclick=()=>d.close();
  next.onclick=()=>{ const o=canvas(w,h),q=o.getContext('2d',{willReadFrequently:true}); q.drawImage(cv,0,0); q.globalCompositeOperation='destination-in'; q.drawImage(mk,0,0); out={cut:o,kind,lm:lm||null}; d.close(); };
  d.addEventListener('close',()=>{ job++; ok(out); }); paint(); run();
});
async function trimmed(cut,max=900){ const b=bbox(cut); if(!b) return null; const p=2,k=Math.min(1,max/Math.max(b.w,b.h)),c=canvas((b.w+p*2)*k,(b.h+p*2)*k),x=c.getContext('2d'); x.imageSmoothingQuality='high'; x.drawImage(cut,(p-b.x)*k,(p-b.y)*k,cut.width*k,cut.height*k); return toBlob(c); }

/* ---------- clothes ---------- */
async function addItem(){
  if(S.cat==='hijab') return editScarf(null);
  const p=await photo('إضافة قطعة','صوّرها مفرودة، معلّقة، أو وهي ملبوسة.'); if(!p) return;
  const r=await cutter(p,{kind:CUTKINDS.includes(S.cat)?S.cat:'top'}); if(!r) return; const front=await trimmed(r.cut); if(!front) return toast('التحديد فاضي، جرّب مرة تانية');
  editItem({id:uid(),name:'',kind:r.kind,warm:1,front,back:null,adj:{},rev:0,created:Date.now()},true);
}
async function store(i,fresh){ try{ await DB.put('items',i); }catch{ toast(FULL); return false; } if(fresh){ S.items.unshift(i); DB.persist(); } S.cat=i.kind; return true; }
async function dropItem(i){
  const used=S.outfits.filter(o=>Object.values(o.worn).includes(i.id)).length;
  if(!await sure('حذف القطعة نهائياً؟',used?`موجودة بـ ${used} من أوتفتاتك ورح تنشال منهم.`:'ما فيك ترجّعها بعد الحذف.')) return false;
  await DB.del('items',i.id); S.items=S.items.filter(q=>q!==i); for(const s in S.worn) if(S.worn[s]===i.id) delete S.worn[s];
  for(const o of S.outfits){ const k=Object.keys(o.worn).find(k=>o.worn[k]===i.id); if(k){ delete o.worn[k]; await DB.put('outfits',o); } }
  changed(); toast('انحذفت القطعة'); return true;
}
function editItem(i,fresh){
  if(i.style) return editScarf(i);
  const d=sheet(`<h2>${fresh?'قطعة جديدة':'تعديل القطعة'}</h2><div class="thumbrow"><div><img alt="من قدام" src="${src(i.front)}"></div><button class="bk"></button></div><label>الاسم<input maxlength="30" value="${esc(i.name)}" placeholder="مثلاً: قميص أزرق"></label>
    <p class="lab">النوع</p><div class="kd">${chips(CUTNAMES,CUTKINDS.indexOf(i.kind))}</div><p class="lab">الدفا</p><div class="wm">${chips(WARM,i.warm)}</div><button class="main gap">حفظ القطعة</button>${fresh?'':'<button class="ghost danger">حذف من الخزانة</button>'}`);
  let back=i.back; const bk=()=>$('.bk',d).innerHTML=back?`<img alt="من ورا" src="${src(back)}">`:icon('cam')+'صورة من ورا<small>اختياري</small>'; bk(); wireChips($('.kd',d)); wireChips($('.wm',d));
  $('.bk',d).onclick=async()=>{ const p=await photo('القطعة من ورا','بتبيّن لما تلف الشخص.'); if(!p) return; const r=await cutter(p,{kind:CUTKINDS[picked($('.kd',d))],fixed:true}); if(r){ back=await trimmed(r.cut); bk(); } };
  $('.main',d).onclick=async()=>{ const kind=CUTKINDS[picked($('.kd',d))]; if(kind!==i.kind) for(const s in S.worn) if(S.worn[s]===i.id) delete S.worn[s];
    Object.assign(i,{name:$('input',d).value.trim()||KINDS[kind],kind,warm:picked($('.wm',d)),back,rev:(i.rev||0)+1}); if(!await store(i,fresh)) return; d.close(); await wear(i.id); toast(fresh?'انضافت للخزانة':'انحفظ التعديل'); };
  const x=$('.danger',d); if(x) x.onclick=async()=>{ if(await dropItem(i)) d.close(); };
}

/* ---------- scarves: pick a wrap, then a colour or a photo of the fabric ---------- */
function editScarf(i){
  const fresh=!i, keys=Object.keys(WRAPS), m=getDoll(); dollBody||=bodyFrom(m.front,m.back,m.lm);
  let style=i?.style||'classic', color=i?.color||COLORS[3], fabric=i?.fabric||null, job=0;
  const d=sheet(`<h2>${fresh?'حجاب جديد':'تعديل الحجاب'}</h2><p class="lab">اللفة</p><div class="wraps">${keys.map(k=>`<button data-w="${k}"><canvas width="160" height="190"></canvas>${WRAPS[k]}</button>`).join('')}</div>
    <p class="lab">اللون</p><div class="swatches">${COLORS.map((c,n)=>`<button data-c="${c}" style="--c:${c}" aria-label="لون ${n+1}"></button>`).join('')}<label class="own" aria-label="لون تاني"><input type="color" value="${color}"></label></div><button class="opt fab"></button>
    <label class="gap">الاسم<input class="nm" maxlength="30" value="${esc(i?.name||'')}" placeholder="مثلاً: شال العيد"></label><p class="lab">الدفا</p><div class="wm">${chips(WARM,i?.warm??0)}</div><button class="main gap">حفظ الحجاب</button>${fresh?'':'<button class="ghost danger">حذف من الخزانة</button>'}`);
  const make=async k=>stage.thumb(await scarf({style:k,color,fabric},dollBody),320,380);
  const draw=async()=>{ const me=++job; $$('.wraps button',d).forEach(b=>b.setAttribute('aria-pressed',b.dataset.w===style)); $$('.swatches button',d).forEach(b=>b.setAttribute('aria-pressed',!fabric&&b.dataset.c===color));
    $('.fab',d).innerHTML=fabric?`<img class="fb" alt="" src="${src(fabric)}"><span>قماش من صورتك<small>اختار لون لترجع للسادة</small></span>`:icon('cam')+'<span>قماش من صورة<small>للنقشات: صوّر القماش من قريب</small></span>';
    for(const k of keys){ if(me!==job||!d.isConnected) return; const c=$(`[data-w=${k}] canvas`,d).getContext('2d'), t=await make(k); c.clearRect(0,0,160,190); c.drawImage(t,0,0,160,190); await new Promise(requestAnimationFrame); } };
  $$('.wraps button',d).forEach(b=>b.onclick=()=>{ style=b.dataset.w; $$('.wraps button',d).forEach(z=>z.setAttribute('aria-pressed',z===b)); });
  $$('.swatches button',d).forEach(b=>b.onclick=()=>{ color=b.dataset.c; fabric=null; draw(); }); $('input[type=color]',d).onchange=e=>{ color=e.target.value; fabric=null; draw(); };
  $('.fab',d).onclick=async()=>{ const p=await photo('صورة القماش','قرّب الكاميرا لحد ما يعبّي القماش الصورة.'); if(!p) return; const n=Math.min(p.width,p.height)*.8,c=canvas(384,384); c.getContext('2d').drawImage(p,(p.width-n)/2,(p.height-n)/2,n,n,0,0,384,384); fabric=await toBlob(c,'image/jpeg',.9); draw(); }; wireChips($('.wm',d));
  $('.main',d).onclick=async()=>{ const front=await toBlob(await make(style)), v=i||{id:uid(),created:Date.now(),kind:'hijab',back:null,adj:{}}; Object.assign(v,{style,color,fabric,front,name:$('.nm',d).value.trim()||WRAPS[style],warm:picked($('.wm',d)),rev:(v.rev||0)+1}); if(!await store(v,fresh)) return; d.close(); await wear(v.id); toast(fresh?'انضاف للخزانة':'انحفظ التعديل'); };
  const x=$('.danger',d); if(x) x.onclick=async()=>{ if(await dropItem(i)) d.close(); }; draw();
}

/* ---------- people ---------- */
const TALL='لازم كل الجسم يبيّن من الراس للقدم. جرّب صورة تانية';
async function addBody(){
  const p=await photo('صورة من قدام','وقفة مستقيمة، الإيدين بعيدين شوي عن الجسم، ولبس ضيق أو بسيط. كل الجسم لازم يبيّن.','body'); if(!p) return;
  const r=await cutter(p,{person:true}); if(!r) return;
  if(!r.lm||r.lm[0].v<.5||Math.min(r.lm[27].v,r.lm[28].v)<.4) return toast(TALL);
  const f=normaliseBody(r.cut,r.lm); let back=null;
  const q=await photo('صورة من ورا','نفس الوقفة بس من ورا، عشان الاستدارة تطلع حقيقية.','body',[{label:'بدون صورة من ورا',sub:'الضهر رح يكون تقريبي',value:'skip'}]); if(q===null) return;
  if(q!=='skip'){ const z=await cutter(q,{person:true}); if(z){ const n=normaliseBody(z.cut,z.lm&&Math.min(z.lm[23].v,z.lm[24].v)>.5?z.lm:null); if(n) back=await toBlob(n.canvas); } }
  const side=await sideShot([{label:'بدون صورة من الجنب',sub:'بتقدر تعدّل السماكة بإيدك',value:'skip'}]);
  const b={id:uid(),name:'صورتي '+(S.bodies.length+1),front:await toBlob(f.canvas),back,side,shape:{},lm:f.lm,created:Date.now()};
  try{ await DB.put('bodies',b); }catch{ return toast(FULL); } DB.persist(); S.bodies.push(b); await setBody(b.id); toast('جاهز! لف الشخص بإصبعك');
}
async function sideShot(extra=[]){ const p=await photo('صورة من الجنب','بتعطي المجسّم سماكة جسمك الحقيقية. وقفة مستقيمة والإيدين عالجنب.','side',extra); if(!p||p==='skip') return null; const z=await cutter(p,{person:true}); return z?sideProfile(z.cut,z.lm):null; }
function people(){
  const m=getDoll(); m.url||=m.front.toDataURL();
  const d=sheet(`<h2>مين بدنا نلبّس؟</h2><div class="people"><div class="lk ${S.bodyId==='m'?'on':''}"><button class="pickit" data-i="m"><img alt="" src="${m.url}">مانيكان</button></div>${S.bodies.map(b=>`<div class="lk ${S.bodyId===b.id?'on':''}"><button class="more" data-i="${b.id}" aria-label="حذف ${esc(b.name)}">${icon('trash')}</button><button class="pickit" data-i="${b.id}"><img alt="" src="${src(b.front)}">${esc(b.name)}</button></div>`).join('')}</div><div class="stack"><button class="main">إضافة صورتي</button><button class="opt shp">${icon('size')}<span>شكل الجسم<small>عرض وسماكة الكتاف والخصر والوراك</small></span></button></div><p class="note">الصور بتضل على هالموبايل بس.</p>`);
  $$('.pickit',d).forEach(b=>b.onclick=()=>{ d.close(); setBody(b.dataset.i); }); $('.main',d).onclick=()=>{ d.close(); addBody(); }; $('.shp',d).onclick=()=>{ d.close(); shapePanel(); };
  $$('.more',d).forEach(b=>b.onclick=async()=>{ if(!await sure('حذف هالصورة نهائياً؟','القطع والأوتفتات بيضلوا.')) return; await DB.del('bodies',b.dataset.i); S.bodies=S.bodies.filter(x=>x.id!==b.dataset.i); d.close(); if(S.bodyId===b.dataset.i) setBody('m'); else drawWho(); });
}
const drawWho=()=>$('#who').innerHTML=icon('body')+(S.bodies.length?esc(S.bodies.find(b=>b.id===S.bodyId)?.name||'مانيكان'):'إضافة صورتي');

/* ---------- bottom panel with sliders: fit of one piece, or the body itself ---------- */
function panel({title,rows,get,set,reset,done,extra}){
  const f=$('#fit'), draw=()=>{ f.innerHTML=`<div class="t"><b>${title}</b><button class="rs">رجّع الأصل</button><button class="ok">تم</button></div><div class="g">${rows.map(([k,n,a,b,z])=>`<label>${n}<input type="range" dir="ltr" data-k="${k}" min="${a}" max="${b}" step=".005" value="${get(k)??z}"></label>`).join('')}</div>${extra?`<button class="opt ex">${extra.label}</button>`:''}`; f.hidden=false;
    let busy=false,more=false; $$('input',f).forEach(r=>r.oninput=async()=>{ set(r.dataset.k,+r.value); more=true; if(busy) return; busy=true; while(more){ more=false; await done.live(); await new Promise(requestAnimationFrame); } busy=false; });
    $('.rs',f).onclick=()=>{ reset(); done.live(); draw(); }; $('.ok',f).onclick=()=>{ f.hidden=true; document.body.classList.remove('shaping'); done.save(); }; if(extra) $('.ex',f).onclick=extra.run; }; draw();
}
function fitPanel(i){ panel({title:esc(i.name),rows:[['s','الحجم',.6,1.6,1],['w','العرض',.6,1.6,1],['y','لفوق ولتحت',-.25,.25,0],['x','يمين وشمال',-.15,.15,0]],get:k=>i.adj?.[k],set:(k,v)=>i.adj={...i.adj,[k]:v},reset:()=>i.adj={},done:{live:refresh,save:()=>DB.put('items',i)}}); }
function shapePanel(){
  const b=S.bodies.find(x=>x.id===S.bodyId), get=()=>b?(b.shape||={}):S.dollShape, save=()=>b?DB.put('bodies',b):DB.setKV('shape',S.dollShape); document.body.classList.add('shaping'); stage.turn(-.6);
  panel({title:'شكل الجسم',rows:[['wShoulder','عرض الكتاف',.8,1.25,1],['dChest','سماكة الصدر',.6,1.6,1],['wWaist','عرض الخصر',.7,1.4,1],['dWaist','سماكة البطن',.6,1.8,1],['wHip','عرض الوراك',.75,1.4,1],['dHip','سماكة الوراك',.6,1.7,1]],
    get:k=>get()[k],set:(k,v)=>get()[k]=v,reset:()=>{ for(const k in SHAPE) delete get()[k]; },done:{live:()=>setBody(S.bodyId),save},
    extra:b&&{label:b.side?'تغيير الصورة الجانبية':'إضافة صورة من الجنب لسماكة أدق',run:async()=>{ const s=await sideShot(); if(s){ b.side=s; await save(); await setBody(b.id); stage.turn(-1.2); shapePanel(); } }}});
}

/* ---------- outfits ---------- */
async function download(cv,name){
  const b=await toBlob(cv,'image/jpeg',.93), file=name.replace(/[\\/:*?"<>|]/g,' ')+'.jpg';
  if(window.Android){ const u=await new Promise(r=>{ const f=new FileReader(); f.onload=()=>r(f.result); f.readAsDataURL(b); }); return window.Android.saveImage(u.split(',')[1],file); }
  const f=new File([b],file,{type:'image/jpeg'}); if(/iPhone|iPad/.test(navigator.userAgent)&&navigator.canShare?.({files:[f]})){ try{ await navigator.share({files:[f]}); return true; }catch{ return false; } }
  const a=document.createElement('a'); a.href=URL.createObjectURL(b); a.download=file; a.click(); setTimeout(()=>URL.revokeObjectURL(a.href),5000); return true;
}
async function saveSheet(){
  if(!Object.keys(S.worn).length) return toast('لبّس الشخص قطعة قبل الحفظ'); await chain;
  const t=ideal(S.worn),guess=t<13?'شتا':t<19?'خريف':t<25?'ربيع':'صيف', small=await toBlob(stage.picture(300,500,{bg:false,front:true})), shot=await toBlob(stage.picture(1080,1800),'image/jpeg',.95);
  const d=sheet(`<h2>حفظ الأوتفت</h2><div class="saverow"><img alt="" src="${src(small)}"><div><label>الاسم<input maxlength="30" placeholder="مثلاً: دوام الأحد"></label><p class="lab">الموسم</p>${chips(SEASONS,[guess],true)}<p class="note">بيناسب ${rangeText(S.worn)}</p></div></div><button class="main">حفظ وتنزيل الصورة</button><button class="ghost">حفظ بدون صورة</button>`); wireChips(d,true);
  const worn={...S.worn}, go=async dl=>{ const o={id:uid(),name:$('input',d).value.trim()||'أوتفت '+(S.outfits.length+1),seasons:$$('.chip[aria-pressed=true]',d).map(c=>c.textContent),worn,img:small,created:Date.now()};
    try{ await DB.put('outfits',o); }catch{ return toast(FULL); } S.outfits.unshift(o); DB.persist(); const ok=dl?await download(await blobCanvas(shot),o.name):null; d.close(); drawTray(); toast(ok===false?'انحفظ الأوتفت، بس الصورة ما نزلت':dl?'انحفظ الأوتفت ونزلت صورته':'انحفظ الأوتفت'); };
  $('.main',d).onclick=()=>go(true); $('.ghost',d).onclick=()=>go(false);
}
const cards=l=>l.map(o=>`<div class="lk"><button class="more" data-i="${o.id}" aria-label="تعديل ${esc(o.name)}">${icon('dots')}</button><button class="pickit" data-i="${o.id}"><img alt="" src="${src(o.img)}">${esc(o.name)}<small>${rangeText(o.worn)}</small></button></div>`).join('')||`<p class="note wide">${S.outfits.length?'ما في أوتفت محفوظ بيناسب.':'لسا ما في أوتفتات محفوظة. لبّس الشخص واضغط حفظ.'}</p>`;
const wireCards=(d,again)=>{ const o=b=>S.outfits.find(q=>q.id===b.dataset.i); $$('.pickit',d).forEach(b=>b.onclick=()=>{ setWorn(o(b).worn); d.close(); }); $$('.more',d).forEach(b=>b.onclick=()=>editOutfit(o(b),again)); };
function editOutfit(o,again){
  const d=sheet(`<h2>تعديل الأوتفت</h2><div class="saverow"><img alt="" src="${src(o.img)}"><div><label>الاسم<input maxlength="30" value="${esc(o.name)}"></label><p class="lab">الموسم</p>${chips(SEASONS,o.seasons,true)}</div></div><button class="main">حفظ التعديل</button><button class="ghost danger">حذف الأوتفت</button>`); wireChips(d,true);
  $('.main',d).onclick=async()=>{ o.name=$('input',d).value.trim()||o.name; o.seasons=$$('.chip[aria-pressed=true]',d).map(c=>c.textContent); await DB.put('outfits',o); d.close(); again(); drawTray(); };
  $('.danger',d).onclick=async()=>{ if(!await sure('حذف الأوتفت نهائياً؟','القطع نفسها بتضل بالخزانة.')) return; await DB.del('outfits',o.id); S.outfits=S.outfits.filter(x=>x!==o); d.close(); again(); drawTray(); };
}
function looks(){ let f=-1; const d=sheet(`<h2>أوتفتاتي</h2><div class="gap">${chips(['الكل',...SEASONS],0)}</div><div class="grid"></div>`), p=()=>{ $('.grid',d).innerHTML=cards(S.outfits.filter(o=>f<0||o.seasons.includes(SEASONS[f]))); wireCards(d,p); }; wireChips(d); $$('.chip',d).forEach(c=>c.addEventListener('click',()=>{ f=c.dataset.v-1; p(); })); p(); }
function weather(){ const d=sheet(`<h2>قديش الحرارة برّا؟</h2><div class="big" dir="ltr"></div><input type="range" dir="ltr" min="-5" max="45" value="${S.temp}" aria-label="درجة الحرارة"><div class="grid"></div>`), p=()=>{ $('.big',d).textContent=S.temp+'°'; $('.grid',d).innerHTML=cards(forTemp(S.temp)); wireCards(d,p); drawTemp(); }; $('input',d).oninput=e=>{ S.temp=+e.target.value; DB.setKV('temp',S.temp); p(); }; p(); }
const drawTemp=()=>$('#temp').innerHTML=icon('temp')+`<span dir="ltr">${S.temp}°</span>`;

/* ---------- tray ---------- */
function draggable(el,img,drop){
  let s=null,g=null; el.style.touchAction='pan-x'; el.ondragstart=()=>false;
  el.onpointerdown=e=>{ s={x:e.clientX,y:e.clientY}; el.setPointerCapture(e.pointerId); };
  el.onpointermove=e=>{ if(!s) return; if(!g&&s.y-e.clientY>10&&s.y-e.clientY>Math.abs(e.clientX-s.x)*.8){ g=document.createElement('img'); g.src=img; g.className='ghostimg'; g.alt=''; document.body.append(g); } if(g) g.style.transform=`translate(${e.clientX-65}px,${e.clientY-90}px)`; };
  const end=e=>{ if(g){ g.remove(); g=null; el.dataset.drag=1; setTimeout(()=>delete el.dataset.drag,60); const b=$('#mirror').getBoundingClientRect(); if(e.type==='pointerup'&&e.clientY<b.bottom&&e.clientX>b.left&&e.clientX<b.right) drop(); } s=null; };
  el.onpointerup=end; el.onpointercancel=end; el.onclick=()=>{ if(!el.dataset.drag) drop(); };
}
function drawTray(){
  const tabs={...KINDS,fits:'أوتفتات'}, row=$('#row'), y=row.scrollLeft, cy=$('#cats').scrollLeft;
  $('#cats').innerHTML=Object.entries(tabs).map(([k,n])=>`<button data-k="${k}" aria-pressed="${k===S.cat}">${n}</button>`).join(''); $('#cats').scrollLeft=cy; $$('#cats button').forEach(b=>b.onclick=()=>tab(b.dataset.k));
  if(S.cat==='fits'){ row.innerHTML=S.outfits.map(o=>`<div class="cell"><button class="card" data-i="${o.id}"><img alt="" src="${src(o.img)}"><span>${esc(o.name)}</span></button></div>`).join('')||'<p class="empty">الأوتفتات اللي بتحفظها بتبيّن هون، وبتسحبها عالشخص</p>'; $$('[data-i]',row).forEach(c=>{ const o=S.outfits.find(q=>q.id===c.dataset.i); draggable(c,src(o.img),()=>setWorn(o.worn)); }); row.scrollLeft=y; return; }
  const l=S.items.filter(i=>i.kind===S.cat), hj=S.cat==='hijab';
  row.innerHTML=`<button class="card add">${icon('plus')}${hj?'حجاب جديد':'قطعة جديدة'}</button>`+(l.map(i=>`<div class="cell"><button class="more" data-e="${i.id}" aria-label="تعديل ${esc(i.name)}">${icon('dots')}</button><button class="card ${S.worn[slotOf(i.kind)]===i.id?'on':''}" data-i="${i.id}"><img alt="" src="${src(i.front)}"><span>${esc(i.name)}</span></button></div>`).join('')||`<p class="empty">${hj?'6 لفات مختلفة، بأي لون أو بقماش من صورتك':'ما في قطع هون لسا. صوّر أول قطعة'}</p>`);
  $('.add',row).onclick=addItem; $$('[data-e]',row).forEach(b=>b.onclick=()=>editItem(item(b.dataset.e))); $$('[data-i]',row).forEach(c=>draggable(c,src(item(c.dataset.i).front),()=>wear(c.dataset.i))); row.scrollLeft=y;
}
function tab(k){ S.cat=k; $('#row').scrollLeft=0; drawTray(); $('#cats [aria-pressed=true]')?.scrollIntoView({inline:'center',block:'nearest'}); }

/* ---------- tapping a piece ---------- */
const closeMenu=()=>{ $('#menu').hidden=true; stage.select(null); };
function tapped(slot,x,y){
  const m=$('#menu'); if(!m.hidden) return closeMenu(); const i=item(S.worn[slot]); if(!i) return; stage.select(slot);
  m.innerHTML=`<b>${esc(i.name)}</b><button class="sw">${icon('swap')}استبدال</button><button class="sz">${icon('size')}${i.style?'تغيير اللفة':'ضبط المقاس'}</button><button class="del">${icon('trash')}شيلها</button>`; m.hidden=false;
  m.style.left=Math.min(innerWidth-196,Math.max(12,x-92))+'px'; m.style.top=Math.min(innerHeight-m.offsetHeight-215,Math.max(64,y+14))+'px';
  $('.sw',m).onclick=()=>{ closeMenu(); tab(i.kind); toast('اختار البديل من تحت'); }; $('.del',m).onclick=()=>{ delete S.worn[slot]; closeMenu(); changed(); }; $('.sz',m).onclick=()=>{ closeMenu(); i.style?editScarf(i):fitPanel(i); };
}

/* ---------- start ---------- */
$('#looks').innerHTML=icon('grid')+'أوتفتاتي'; $('#savebtn').innerHTML=icon('save')+'حفظ';
$('#looks').onclick=looks; $('#savebtn').onclick=saveSheet; $('#temp').onclick=weather; $('#who').onclick=people;
$('#mirror').addEventListener('pointerdown',()=>{ $('#hint').hidden=true; });
stage=Stage($('#mirror'),{onTap:tapped});
(async()=>{
  try{ const [a,b,c,w,id,t,sh]=await Promise.all([DB.all('items'),DB.all('bodies'),DB.all('outfits'),DB.getKV('worn'),DB.getKV('body'),DB.getKV('temp'),DB.getKV('shape')]), by=(p,q)=>q.created-p.created;
    S.items=a.sort(by); S.bodies=b.sort((p,q)=>-by(p,q)); S.outfits=c.sort(by); S.temp=t??18; S.dollShape=sh||{}; for(const k in w||{}) if(item(w[k])) S.worn[k]=w[k]; if(S.bodies.some(x=>x.id===id)) S.bodyId=id;
  }catch(e){ console.error(e); toast('التخزين مسكّر بهالمتصفح، ما رح ينحفظ شي'); }
  drawTemp(); drawTray(); await setBody(S.bodyId); document.documentElement.dataset.ready=1;
})();
if('serviceWorker' in navigator&&!window.Android&&(!location.port||location.search==='?sw')) navigator.serviceWorker.register('sw.js').catch(()=>{});
