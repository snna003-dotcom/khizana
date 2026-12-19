// Turns flat cut-outs into a figure that can be turned all the way round.
// A cut-out is "inflated": solving ∇²u = -2 inside its outline gives √u, a smooth rounded depth.
import * as T from './vendor/three.module.js';
export const H = 1.8;               // every figure is 1.8 units tall
const CELL = .0105;
const sstep=(a,b,x)=>{const t=Math.max(0,Math.min(1,(x-a)/(b-a)));return t*t*(3-2*t);};

/* ---------- images ---------- */
export const canvas=(w,h)=>{const c=document.createElement('canvas');c.width=Math.max(1,Math.round(w));c.height=Math.max(1,Math.round(h));return c;};
export async function blobCanvas(b){ const i=await createImageBitmap(b), c=canvas(i.width,i.height); c.getContext('2d').drawImage(i,0,0); i.close(); return c; }
export const toBlob=(c,t='image/png',q)=>new Promise(r=>c.toBlob(r,t,q));
// spread the edge colours outwards so no background peeks round the sides
function bleed(cv){
  const w=cv.width,h=cv.height,o=canvas(w,h),x=o.getContext('2d',{willReadFrequently:true});
  // the outermost pixels are half wall: keep only colours from a little further in
  const core=canvas(w,h),q=core.getContext('2d'),e=Math.max(2,Math.round(Math.max(w,h)/260)); q.drawImage(cv,0,0); q.globalCompositeOperation='destination-in'; for(const [a,b] of [[e,0],[-e,0],[0,e],[0,-e]]) q.drawImage(cv,a,b);
  x.drawImage(core,0,0); x.globalCompositeOperation='destination-over'; let prev=core, s=2; while(w/s>=1||h/s>=1){ const c=canvas(w/s,h/s); c.getContext('2d').drawImage(prev,0,0,c.width,c.height); for(let k=0;k<4;k++) x.drawImage(c,0,0,w,h); prev=c; s*=2; }
  return o;
}
function texture(color, alphaFrom){
  const w=color.width,h=color.height, d=color.getContext('2d').getImageData(0,0,w,h), a=alphaFrom.getContext('2d').getImageData(0,0,w,h).data;
  for(let i=3;i<a.length;i+=4) d.data[i]=a[i];
  const t=new T.DataTexture(new Uint8Array(d.data.buffer),w,h); t.colorSpace=T.SRGBColorSpace; t.magFilter=T.LinearFilter; t.minFilter=T.LinearMipmapLinearFilter; t.generateMipmaps=true; t.anisotropy=4; t.needsUpdate=true; return t;
}
export function bbox(cv, min=100){
  const w=cv.width,h=cv.height,d=cv.getContext('2d').getImageData(0,0,w,h).data; let x0=w,y0=h,x1=-1,y1=-1;
  for(let y=0;y<h;y++) for(let x=0;x<w;x++) if(d[(y*w+x)*4+3]>min){ if(x<x0)x0=x; if(x>x1)x1=x; if(y<y0)y0=y; if(y>y1)y1=y; }
  return x1<0?null:{x:x0,y:y0,w:x1-x0+1,h:y1-y0+1};
}
// coarse coverage grid, rows from the top
function coverage(cv, nx, ny){
  const c=canvas(nx,ny),x=c.getContext('2d'); x.imageSmoothingQuality='high';
  let p=cv; while(p.width>nx*2&&p.height>ny*2){ const q=canvas(p.width/2,p.height/2); q.getContext('2d').drawImage(p,0,0,q.width,q.height); p=q; }
  x.drawImage(p,0,0,nx,ny); const d=x.getImageData(0,0,nx,ny).data,o=new Float32Array(nx*ny); for(let i=0;i<o.length;i++) o[i]=d[i*4+3]/255; return o;
}
function inflate(cov, nx, ny, cell){
  const u=new Float32Array(nx*ny), w=1.85, s=2*cell*cell;
  for(let it=0;it<260;it++) for(let y=0;y<ny;y++) for(let x=0;x<nx;x++){ const i=y*nx+x; if(cov[i]<.5) continue;
    const g=((x?u[i-1]:0)+(x<nx-1?u[i+1]:0)+(y?u[i-nx]:0)+(y<ny-1?u[i+nx]:0)+s)/4; u[i]+=w*(g-u[i]); }
  for(let i=0;i<u.length;i++) u[i]=Math.sqrt(Math.max(0,u[i])); return u;
}
const sampler=(f,nx,ny)=>(gx,gy)=>{ if(gx<0||gy<0||gx>nx-1||gy>ny-1) return 0; const x=gx|0,y=gy|0,a=Math.min(nx-1,x+1),b=Math.min(ny-1,y+1),tx=gx-x,ty=gy-y;
  return (f[y*nx+x]*(1-tx)+f[y*nx+a]*tx)*(1-ty)+(f[b*nx+x]*(1-tx)+f[b*nx+a]*tx)*ty; };

function finish(pos, uv, idx, cells){
  const g=new T.BufferGeometry(); g.setAttribute('position',new T.BufferAttribute(pos,3)); g.setAttribute('uv',new T.BufferAttribute(uv,2)); g.setIndex(idx); g.computeVertexNormals(); g.userData={idx,cells};
  // photos carry their own light: only darken gently where the surface turns away
  const n=g.attributes.normal, c=new Float32Array(n.count*3); for(let i=0;i<n.count;i++) c[i*3]=c[i*3+1]=c[i*3+2]=.8+.2*Math.min(1,Math.abs(n.getZ(i))*1.5);
  g.setAttribute('color',new T.BufferAttribute(c,3)); return g;
}
/* front or back sheet; `place(i,j)` gives [x,y,z], `keep(cell)` can drop cells */
function sheet(nx, ny, cov, place, side, keep=()=>true){
  const pos=new Float32Array((nx+1)*(ny+1)*3), uv=new Float32Array((nx+1)*(ny+1)*2), idx=[], cells=[];
  for(let j=0;j<=ny;j++) for(let i=0;i<=nx;i++){ const k=j*(nx+1)+i,p=place(i,j); pos[k*3]=p[0];pos[k*3+1]=p[1];pos[k*3+2]=p[2]*side; uv[k*2]=i/nx;uv[k*2+1]=j/ny; }
  for(let j=0;j<ny;j++) for(let i=0;i<nx;i++){ let on=false; for(let b=-1;b<=1&&!on;b++) for(let a=-1;a<=1;a++){ const x=i+a,y=j+b; if(x>=0&&y>=0&&x<nx&&y<ny&&cov[y*nx+x]>.02){on=true;break;} } if(!on||!keep(j*nx+i)) continue;
    const a=j*(nx+1)+i,b=a+1,c=a+nx+1,d=c+1; side>0?idx.push(a,c,b,b,c,d):idx.push(a,b,c,b,d,c); cells.push(j*nx+i,j*nx+i); }
  return finish(pos,uv,idx,cells);
}
/* the cut edge sits a little above zero depth, so join front to back along the outline */
function wall(nx, ny, cov, front, back, all, keep=()=>true){
  const pos=[],uv=[],idx=[],cells=[], at=(i,j)=>i<0||j<0||i>=nx||j>=ny?0:cov[j*nx+i], lv=.56;
  for(let j=-1;j<ny;j++) for(let i=-1;i<nx;i++){ const q=[at(i,j),at(i+1,j),at(i+1,j+1),at(i,j+1)], n=q.reduce((m,v,k)=>m|(v>lv?1<<k:0),0); if(n===0||n===15) continue;
    const cut=(a,b)=>{const t=(lv-q[a])/(q[b]-q[a]),C=[[0,0],[1,0],[1,1],[0,1]]; return [i+.5+C[a][0]+(C[b][0]-C[a][0])*t, j+.5+C[a][1]+(C[b][1]-C[a][1])*t];}, pts=[]; for(let k=0;k<4;k++) if((q[k]>lv)!==(q[(k+1)%4]>lv)) pts.push(cut(k,(k+1)%4));
    const cell=Math.min(ny-1,Math.max(0,j))*nx+Math.min(nx-1,Math.max(0,i)); if(!keep(cell)) continue;
    for(let m=0;m+1<pts.length;m+=2){ const A=pts[m],B=pts[m+1],a=front(...A),b=front(...B); if(!all&&Math.abs(a[1]-b[1])<Math.abs(a[0]-b[0])*.6) continue; const c=back(...A),d=back(...B),k=pos.length/3;
      pos.push(...a,...b,c[0],c[1],-c[2],d[0],d[1],-d[2]); for(const P of [A,B,A,B]) uv.push(Math.min(1,Math.max(0,P[0]/nx)),Math.min(1,Math.max(0,P[1]/ny))); idx.push(k,k+1,k+2,k+1,k+3,k+2); cells.push(cell,cell); } }
  return finish(new Float32Array(pos),new Float32Array(uv),idx,cells);
}
// position between grid vertices, matching how the sheets are drawn
const between=(nx,ny,at)=>(i,j)=>{ i=Math.max(0,Math.min(nx,i)); j=Math.max(0,Math.min(ny,j)); const a=Math.min(nx-1,i|0),b=Math.min(ny-1,j|0),u=i-a,v=j-b,p=at(a,b),q=at(a+1,b),r=at(a,b+1),s=at(a+1,b+1); return [0,1,2].map(k=>(p[k]*(1-u)+q[k]*u)*(1-v)+(r[k]*(1-u)+s[k]*u)*v); };
const skin=(t,side)=>new T.MeshBasicMaterial({map:t,vertexColors:true,alphaTest:.3,alphaToCoverage:true,side});
const rim=t=>new T.MeshBasicMaterial({map:t,vertexColors:true,side:T.DoubleSide});

/* ---------- body ---------- */
/** Crop and scale a cut-out person so feet are at 0 and the head at 1.8. lm: pixel landmarks. */
export function normaliseBody(cut, lm){
  const b=bbox(cut); if(!b) return null;
  const ppu=b.h/H, mid=lm?(lm[23].x+lm[24].x)/2:b.x+b.w/2, half=Math.max(mid-b.x,b.x+b.w-mid)+ppu*.02, k=Math.min(1,1000/b.h);
  const c=canvas(half*2*k,b.h*k), x=c.getContext('2d'); x.imageSmoothingQuality='high'; x.drawImage(cut,(half-mid)*k,-b.y*k,cut.width*k,cut.height*k);
  let L=null; if(lm){ const P=i=>({x:(lm[i].x-mid)/ppu,y:(b.y+b.h-lm[i].y)/ppu}), pair=(a,c)=>{const p=P(a),q=P(c);return p.x<q.x?[p,q]:[q,p];};
    L={nose:P(0),shoulder:pair(11,12),elbow:pair(13,14),wrist:pair(15,16),hip:pair(23,24),knee:pair(25,26),ankle:pair(27,28)}; }
  return {canvas:c, lm:L};
}
export const SHAPE={wShoulder:1,wWaist:1,wHip:1,dChest:1,dWaist:1,dHip:1};
/** From a cut-out side photo: how far the body reaches forward and back at 60 heights. */
export function sideProfile(cut, lm){
  const b=bbox(cut); if(!b) return null; const ppu=b.h/H, N=60, w=cut.width, d=cut.getContext('2d').getImageData(0,0,w,cut.height).data;
  const mid=lm?(lm[23].x+lm[24].x+lm[11].x+lm[12].x)/4:b.x+b.w/2, dir=lm&&lm[0].x<(lm[7].x+lm[8].x)/2?-1:1, f=[], k=[];
  for(let i=0;i<N;i++){ const y=Math.min(cut.height-1,Math.round(b.y+(i+.5)/N*b.h)); let a=w,c=-1; for(let x=b.x;x<b.x+b.w;x++) if(d[(y*w+x)*4+3]>128){ if(x<a)a=x; c=x; }
    const lo=c<0?0:(a-mid)/ppu, hi=c<0?0:(c-mid)/ppu; f.push(dir>0?hi:-lo); k.push(dir>0?-lo:hi); }
  return {f,k};
}
export function bodyFrom(front, back, lm, shape={}, side=null){
  const ppu=front.height/H, W=front.width/ppu, nx=Math.ceil(W/CELL), ny=Math.ceil(H/CELL), cov=coverage(front,nx,ny), raw=inflate(cov,nx,ny,CELL);
  const depth=new Float32Array(raw.length); for(let i=0;i<raw.length;i++){ const r=raw[i]; depth[i]=r<.05?r:.05+(r-.05)*.68; } // limbs round, torso flatter than a cylinder
  const q={...SHAPE,...shape}, sy=(lm.shoulder[0].y+lm.shoulder[1].y)/2, hy=(lm.hip[0].y+lm.hip[1].y)/2, wy=hy+(sy-hy)*.42, ky=(lm.knee[0].y+lm.knee[1].y)/2;
  // blend the measurements smoothly between heights
  const along=pts=>y=>{ if(y<=pts[0][0]) return pts[0][1]; for(let i=1;i<pts.length;i++) if(y<=pts[i][0]) return pts[i-1][1]+(pts[i][1]-pts[i-1][1])*sstep(pts[i-1][0],pts[i][0],y); return pts[pts.length-1][1]; };
  const wide=along([[ky-.2,1],[hy-.12,q.wHip],[hy+.02,q.wHip],[wy,q.wWaist],[sy-.07,q.wShoulder],[sy,q.wShoulder],[sy+.12,1]]), deep=along([[ky,1],[hy-.05,q.dHip],[hy+.02,q.dHip],[wy,q.dWaist],[sy-.14,q.dChest],[sy+.08,1]]);
  const rowMax=new Float32Array(ny); for(let j=0;j<ny;j++) for(let i=0;i<nx;i++) rowMax[j]=Math.max(rowMax[j],depth[j*nx+i]);
  const reach=(arr,y)=>{ const p=Math.max(0,Math.min(arr.length-1,(H-y)/H*arr.length-.5)),i=p|0,n=Math.min(arr.length-1,i+1),a=(arr[Math.max(0,i-1)]+arr[i]+arr[n])/3; return Math.max(.02,a); };
  // the side photo sets the thickness of the trunk and thighs; thin limbs keep their round section
  const ratio=k=>{ const o=new Float32Array(ny); for(let j=0;j<ny;j++){ const y=H-(j+.5)/ny*H; o[j]=side&&rowMax[j]>.03&&y>.12?Math.max(.55,Math.min(2.2,reach(side[k],y)/rowMax[j])):1; } const m=Float32Array.from(o); for(let j=0;j<ny;j++){ let t=0,n=0; for(let c=-4;c<=4;c++) if(j+c>=0&&j+c<ny){t+=o[j+c];n++;} m[j]=t/n; } return m; };
  const rF=ratio('f'), rB=ratio('k'), at=sampler(depth,nx,ny);
  const zed=(x,y,R)=>{ const j=Math.max(0,Math.min(ny-1,(H-y)/H*ny|0)), v=at((x/wide(y)+W/2)/W*nx-.5,(H-y)/H*ny-.5), t=sstep(.045,.085,v); return v*(1+(R[j]*deep(y)-1)*t); };
  const z=(x,y,s=1)=>zed(x,y,s>0?rF:rB);
  lm=Object.fromEntries(Object.entries(lm).map(([k,v])=>[k,Array.isArray(v)?v.map(p=>({x:p.x*wide(p.y),y:p.y})):{x:v.x*wide(v.y),y:v.y}]));
  // clothes rest on a slightly smoothed body
  const zs=(x,y,s=1)=>(z(x,y,s)*2+z(x+.015,y,s)+z(x-.015,y,s)+z(x,y+.015,s)+z(x,y-.015,s))/6;
  const fc=bleed(front), w=front.width,h=front.height; let bc;
  if(back){ const m=canvas(w,h),x=m.getContext('2d'); x.translate(w,0); x.scale(-1,1); x.drawImage(back,(w-back.width*h/back.height)/2,0,back.width*h/back.height,h); bc=bleed(m); }
  else { // no back photo: reuse the colours, and cover the face with the hair or scarf colour
    bc=canvas(w,h); const x=bc.getContext('2d'); x.drawImage(fc,0,0); const t=canvas(1,1),q=t.getContext('2d'); q.drawImage(fc,w*.5-ppu*.04,ppu*.012,ppu*.08,ppu*.03,0,0,1,1); const p=q.getImageData(0,0,1,1).data, col=`${p[0]},${p[1]},${p[2]}`;
    const chin=H-(lm.shoulder[0].y+lm.shoulder[1].y)/2-.07, g=x.createLinearGradient(0,0,0,chin*ppu); g.addColorStop(0,`rgb(${col})`); g.addColorStop(.86,`rgb(${col})`); g.addColorStop(1,`rgba(${col},0)`); x.fillStyle=g; x.fillRect(0,0,w,chin*ppu); }
  const g=new T.Group(), place=s=>(i,j)=>{const y=H-j/ny*H,x=(i/nx*W-W/2)*wide(y);return [x,y,z(x,y,s)];};
  const ft=texture(fc,front), bt=texture(bc,front), meshes=[new T.Mesh(sheet(nx,ny,cov,place(1),1),skin(ft,T.FrontSide)),new T.Mesh(sheet(nx,ny,cov,place(-1),-1),skin(bt,T.FrontSide)),new T.Mesh(wall(nx,ny,cov,between(nx,ny,place(1)),between(nx,ny,place(-1)),true),rim(ft))]; g.add(...meshes);
  // hide skin that is under clothes, so nothing pokes through; a bare arm next to a covered trunk stays
  const hide=L=>{ const gone=new Uint8Array(nx*ny); if(L) for(let j=0;j<ny;j++){ const y=H-(j+.5)/ny*H, on=i=>{const x=((i+.5)/nx*W-W/2)*wide(y); return L.at(x,y)&&L.at(x,y+.02)&&L.at(x,y-.02);};
      for(let i=0;i<nx;i++){ if(cov[j*nx+i]<=.02) continue; let e=i; while(e<nx&&cov[j*nx+e]>.02) e++; const c=[]; for(let k=i;k<e;k++) c.push(on(k)); let p=0; while(p<c.length){ let q=p; while(q<c.length&&c[q]===c[p]) q++; const edge=p===0||q===c.length; if(c[p]||edge&&q-p<c.length&&(q-p)*CELL<.034) for(let k=p;k<q;k++) gone[j*nx+i+k]=1; p=q; } i=e; } }
    for(const m of meshes){ const {idx,cells}=m.geometry.userData, o=[]; for(let t=0;t<cells.length;t++) if(!gone[cells[t]]) o.push(idx[t*3],idx[t*3+1],idx[t*3+2]); m.geometry.setIndex(o); } };
  // half-width of the silhouette around a point, used to size clothes
  const span=(x,y)=>{ const j=Math.round((H-y)/H*ny-.5), c=Math.round((x/wide(y)+W/2)/W*nx-.5); if(j<0||j>=ny) return 0; let a=c,b=c; while(a>0&&cov[j*nx+a-1]>.5)a--; while(b<nx-1&&cov[j*nx+b+1]>.5)b++; return (b-a+1)*CELL*wide(y); };
  return {group:g, lm, z, zs, span, hide, dispose(){ ft.dispose(); bt.dispose(); }};
}

/* ---------- clothes ---------- */
export const KINDS={hijab:'حجاب',head:'قبعة',top:'فوق',dress:'فستان / عباية',outer:'جاكيت',bottom:'تحت',shoes:'حذاء',bag:'شنطة'};
export const slotOf=k=>k==='dress'?'top':k==='hijab'?'head':k;
const GAP={bottom:.009,shoes:.012,top:.017,dress:.017,outer:.03,head:.016,bag:.045};
export function prepare(it, front, back){ // the heavy, pose-independent part; cached by the caller
  const asp=front.width/front.height, N=asp>1?96:Math.max(24,Math.round(110*asp)), nx=N, ny=Math.max(16,Math.round(N/asp)), cov=coverage(front,nx,ny);
  const rows=[]; for(let j=0;j<ny;j++){ const r=[]; let s=-1; for(let i=0;i<=nx;i++){ const on=i<nx&&cov[j*nx+i]>.5; if(on&&s<0)s=i; if(!on&&s>=0){ if(i-s>1) r.push([s/nx,i/nx]); s=-1; } } rows.push(r); }
  const fc=bleed(front); let bc=fc;
  if(back){ const m=canvas(front.width,front.height),x=m.getContext('2d'); x.translate(m.width,0); x.scale(-1,1); x.drawImage(back,0,0,m.width,m.height); bc=bleed(m); }
  const g={it,asp,nx,ny,cov,rows,u:inflate(cov,nx,ny,1/ny),ft:texture(fc,front),bt:texture(bc,front)}; g.arms=armMap(g); const t=it.kind==='dress'?trunk(g,.22,.45,.2):trunk(g,.45,.95,.35); g.trunkW=g.arms?t.w:1; g.armC=t.c; return g;
}
const pct=(a,p)=>a.length?a.sort((x,y)=>x-y)[Math.min(a.length-1,Math.floor(a.length*p))]:0;
// width of the run that crosses the middle, over a band of rows
function trunk(g,a,b,p){ const o=[],m=[]; for(let j=Math.floor(a*g.ny);j<b*g.ny;j++){ const r=g.rows[j]?.reduce((s,q)=>!s||q[1]-q[0]>s[1]-s[0]?q:s,null); if(r){o.push(r[1]-r[0]);m.push((r[0]+r[1])/2);} } return {w:pct(o,p)||1,c:pct(m,.5)||.5}; }
export function fitBox(g, body){ // → centre x, top y, width, height in figure units
  const L=body.lm,k=g.it.kind,[s0,s1]=L.shoulder,sy=(s0.y+s1.y)/2,sx=(s0.x+s1.x)/2,hy=(L.hip[0].y+L.hip[1].y)/2,hx=(L.hip[0].x+L.hip[1].x)/2,sw=Math.max(.2,s1.x-s0.x);
  // the silhouette is a better guide than joints, but arms touching the body make it too wide
  const at=(y,lo,hi)=>Math.min(hi,Math.max(lo,body.span((sx+hx)/2,y))), chest=at(sy-.2,sw*.84,sw*1.2), hips=at(hy-.02,sw*.95,sw*1.45), neck=sy+.075; let t,w,h;
  const sized=(tr,target)=>{ w=target/tr.w; h=w/g.asp; return (.5-tr.c)*w; };
  if(k==='top'||k==='outer'){ t=trunk(g,.45,.95,.35); const dx=sized(t,chest*(k==='outer'?1.24:1.13)); return {x:sx+dx,y:neck+(k==='outer'?.012:0),w,h}; }
  if(k==='dress'){ t=trunk(g,.22,.45,.2); let dx=sized(t,chest*1.13); const sh=trunk(g,.05,.09,.5), w2=(sw+.1)*1.04/sh.w; // wide sleeves hide the waist, so the shoulders are a second opinion
    if(w2>w&&w2<w*1.8){ dx=(.5-sh.c)*w2; w=w2; h=w/g.asp; } if(h>neck-.02) h=neck-.02; return {x:sx+dx,y:neck,w,h}; }
  if(k==='bottom'){ t=trunk(g,.0,.14,.6); const dx=sized(t,hips*1.03), y=hy+(sy-hy)*.24; h=Math.min(h*1.02,y-.03); return {x:hx+dx,y,w,h}; }
  if(k==='shoes'){ const a=L.ankle; w=Math.max(.2,a[1].x-a[0].x+.15); h=Math.min(.34,w/g.asp); return {x:(a[0].x+a[1].x)/2,y:h,w,h}; }
  if(k==='head'){ const hd=Math.max(.13,Math.min(.24,body.span(L.nose.x,L.nose.y))); w=hd*1.2; h=w/g.asp; return {x:L.nose.x,y:H+.02,w,h}; }
  w=.27; h=w/g.asp; if(h>.42){h=.42;w=h*g.asp;} return {x:L.wrist[0].x-.02,y:L.wrist[0].y+Math.min(.12,h*.35),w,h};
}
const rot=(x,y,c,a)=>{const s=Math.sin(a),k=Math.cos(a);return [c.x+(x-c.x)*k-(y-c.y)*s,c.y+(x-c.x)*s+(y-c.y)*k];};
// how much each cell belongs to the left / right sleeve (0..1)
function armMap(g){
  const k=g.it.kind; if(k!=='top'&&k!=='outer'&&k!=='dress') return null; const {nx,ny,rows}=g,t=k==='dress'?trunk(g,.22,.45,.2):trunk(g,.45,.95,.35),e=t.w/2,out=[];
  for(const dir of [-1,1]){ const w=new Float32Array(nx*ny); let on=false,split=0,last=0;
    for(let j=0;j<ny;j++){ const r=rows[j]; if(!r.length) continue; const ends=r.map(q=>dir>0?q[1]-t.c:t.c-q[0]), R=Math.max(...ends); if(R<=e*1.1){ if(on) break; continue; } on=true; last=j;
      const main=r.reduce((a,q)=>Math.abs((q[0]+q[1])/2-t.c)<Math.abs((a[0]+a[1])/2-t.c)?q:a), apart=r.some(q=>q!==main&&((q[0]+q[1])/2-t.c)*dir>e*.6); if(apart) split++;
      for(let i=0;i<nx;i++){ const x=(i+.5)/nx, d=(x-t.c)*dir; if(d<=0) continue; w[j*nx+i]=apart?(x<main[0]||x>main[1]?1:0):sstep(e*.88,e*1.12,d); } }
    if(!split&&last>ny*.72) w.fill(0); // a gown whose sleeves merge into the skirt already hangs like an arm
    const o=new Float32Array(nx*ny); for(let j=0;j<ny;j++) for(let i=0;i<nx;i++){ let s=0,n=0; for(let b=-2;b<=2;b++) for(let a=-1;a<=1;a++){ const x=i+a,y=j+b; if(x<0||y<0||x>=nx||y>=ny||g.cov[y*nx+x]<.3) continue; s+=w[y*nx+x]; n++; } o[j*nx+i]=n?s/n:w[j*nx+i]; } out.push(o); }
  return out;
}
function sleeves(g, b, body){ // swing each sleeve from the way it was photographed to the arm's direction
  const L=body.lm,out=[]; if(!g.arms) return out;
  for(const s of [0,1]){ const dir=s?1:-1,J=L.shoulder[s],px=[]; let cx=0,cy=0,top=-9,low=9; for(let j=0;j<g.ny;j++) for(let i=0;i<g.nx;i++) if(g.cov[j*g.nx+i]>.5&&g.arms[s][j*g.nx+i]>.5){ const x=b.x-b.w/2+(i+.5)/g.nx*b.w,y=b.y-(j+.5)/g.ny*b.h; px.push([x,y]); cx+=x; cy+=y; top=Math.max(top,y); low=Math.min(low,y); }
    if(px.length<g.nx*g.ny*.004){ out.push(null); continue; } cx/=px.length; cy/=px.length;
    // turn about the shoulder seam so the cuff lands on the arm, at whatever length the sleeve has
    const P={x:b.x-b.w/2+(g.armC+dir*g.trunkW/2*.97)*b.w,y:Math.min(b.y,top)-.05}, far=px.map(q=>[Math.hypot(q[0]-P.x,q[1]-P.y),q]).sort((m,n)=>n[0]-m[0]).slice(0,Math.max(3,px.length*.18|0)); let tx=0,ty=0; for(const [,q] of far){ tx+=q[0]/far.length; ty+=q[1]/far.length; }
    const d=Math.hypot(tx-P.x,ty-P.y),Q=L.elbow[s],W=L.wrist[s],l=Math.hypot(Q.x-P.x,Q.y-P.y),m=Math.min(1.15,(d-l)/Math.max(.05,Math.hypot(W.x-Q.x,W.y-Q.y))), E=d<l?{x:P.x+(Q.x-P.x)*d/l,y:P.y+(Q.y-P.y)*d/l}:{x:Q.x+(W.x-Q.x)*m,y:Q.y+(W.y-Q.y)*m};
    let a=Math.atan2(E.y-P.y,E.x-P.x)-Math.atan2(ty-P.y,tx-P.x); while(a>Math.PI)a-=2*Math.PI; while(a<-Math.PI)a+=2*Math.PI;
    out.push(Math.abs(a)>2?null:{a:Math.abs(a)<.04?0:a,P,low}); }
  return out;
}
/* ---- a coarse map of what is already worn: coverage and depth at each point ---- */
const GX=152,GY=178,X0=-.798,Y0=1.845;
class Layers{ constructor(){ this.F=new Float32Array(GX*GY); this.B=new Float32Array(GX*GY); this.C=new Uint8Array(GX*GY); }
  i(x,y){ const a=Math.round((x-X0)/CELL),b=Math.round((Y0-y)/CELL); return a<0||b<0||a>=GX||b>=GY?-1:b*GX+a; }
  at(x,y){ const i=this.i(x,y); return i>=0&&this.C[i]===1; }
  depth(x,y,side){ const A=side<0?this.B:this.F,i=this.i(x,y); if(i<0) return 0; let m=A[i]; for(const q of [i-1,i+1,i-GX,i+GX]) if(A[q]>m) m=A[q]; return m; }
  add(f){ const {g,X,Y,Z}=f,n=g.nx+1; for(let j=0;j<g.ny;j++) for(let i=0;i<g.nx;i++){ if(g.cov[j*g.nx+i]<.5||f.skip?.(j*g.nx+i)) continue; const k=j*n+i; for(let b=0;b<3;b++) for(let a=0;a<3;a++){ const u=(a+.5)/3,v=(b+.5)/3,m=A=>(A[k]*(1-u)+A[k+1]*u)*(1-v)+(A[k+n]*(1-u)+A[k+n+1]*u)*v, q=this.i(m(X),m(Y)); if(q<0) continue; this.C[q]=1; this.F[q]=Math.max(this.F[q],m(Z[0])); this.B[q]=Math.max(this.B[q],m(Z[1])); } } for(const A of [this.F,this.B]){ const o=A.slice(); for(let y=1;y<GY-1;y++) for(let x=1;x<GX-1;x++){ const i=y*GX+x; let t=0,n=0; for(let b=-1;b<=1;b++) for(let a=-1;a<=1;a++){ const v=o[i+b*GX+a]; if(v>0){t+=v;n++;} } if(n>2&&o[i]>0) A[i]=Math.max(o[i],t/n); } } } }
// where every point of one garment lands, before depth
function layout(g, body, adj={}, under=null){
  const b=fitBox(g,body), k=g.it.kind, S=adj.s||1, cy=k==='shoes'?0:k==='head'||k==='bag'?b.y-b.h/2:b.y, L=body.lm;
  if(under&&b.w*g.trunkW<under*1.1){ const q=under*1.1/(b.w*g.trunkW); b.w*=q; b.h*=Math.sqrt(q); } // a jacket is always roomier than what is under it
  b.x+=adj.x||0; b.w*=S*(adj.w||1); b.h*=S; b.y=cy+(b.y-cy)*S+(adj.y||0);
  const arms=sleeves(g,b,body), legs=k==='bottom'?splitAt(g):0, n=(g.nx+1)*(g.ny+1), X=new Float32Array(n), Y=new Float32Array(n), aw=g.arms?.map(a=>sampler(a,g.nx,g.ny)), mean=s=>{ let t=0,c=0; for(let j=Math.floor(g.ny*.8);j<g.ny*.96;j++){ const r=g.rows[j]; if(r.length>1){ const q=r[s?r.length-1:0]; t+=(q[0]+q[1])/2; c++; } } return c?b.x-b.w/2+t/c*b.w:null; }, lc=legs?[mean(0),mean(1)]:null;
  const ext=new Map();
  const map=(i,j)=>{ const u=i/g.nx,v=j/g.ny; let x=b.x-b.w/2+u*b.w,y=b.y-v*b.h; const ox=x,oy=y;
    arms.forEach((a,s)=>{ if(!a) return; const w=aw[s](Math.max(0,Math.min(g.nx-1,i-.5)),Math.max(0,Math.min(g.ny-1,j-.5))); if(w<=0) return; const t=rot(ox,oy,a.P,a.a); x+=(t[0]-ox)*w; y+=(t[1]-oy)*w; });
    if(legs&&lc[0]!==null&&lc[1]!==null){ const t=sstep(legs-.05,1,v),s=x>b.x?1:0; x+=(L.ankle[s].x-lc[s])*t; } return [x,y]; };
  for(let j=0;j<=g.ny;j++) for(let i=0;i<=g.nx;i++){ const p=map(i,j),q=j*(g.nx+1)+i; X[q]=p[0]; Y[q]=p[1]; }
  // sideways reach of the trunk at each height, to keep inner layers inside outer ones
  for(let j=0;j<g.ny;j++) for(let i=0;i<g.nx;i++) if(g.cov[j*g.nx+i]>.5&&!(g.arms&&(g.arms[0][j*g.nx+i]>.4||g.arms[1][j*g.nx+i]>.4))){ const q=j*(g.nx+1)+i,h=Math.round(Y[q]/.02),e=ext.get(h)||[9,-9]; e[0]=Math.min(e[0],X[q]); e[1]=Math.max(e[1],X[q]); ext.set(h,e); }
  return {g,b,X,Y,map,ext,low:arms.map(a=>a?a.a:null),long:arms.some(a=>a&&b.y-a.low>.42),hasArms:arms.some(Boolean)};
}
function depthOf(f, body, worn){
  const {g,b}=f,k=g.it.kind,gap=GAP[k],own=sampler(g.u,g.nx,g.ny),flat=k==='bag'?.35:k==='shoes'?.9:k==='head'?.85:.6, base=worn?.012:gap;
  f.z=side=>(i,j)=>{ let [x,y]=f.map(i,j); if(f.clamp) x=f.clamp(x,y,i,j); const o=own(Math.max(0,Math.min(g.nx-1,i-.5)),Math.max(0,Math.min(g.ny-1,j-.5)))*b.h*flat, skin=body.zs(x,y,side)+(k==='bag'||k==='shoes'?gap:Math.min(gap,.017)), under=worn?worn.depth(x,y,side):0; return [x,y,Math.max(o+.004,o>0||under>0||skin>gap?skin:0,under>0?under+base:0)]; };
  const n=(g.nx+1)*(g.ny+1); f.Z=[new Float32Array(n),new Float32Array(n)]; [1,-1].forEach((s,m)=>{ const z=f.z(s); for(let j=0;j<=g.ny;j++) for(let i=0;i<=g.nx;i++){ const q=j*(g.nx+1)+i,p=z(i,j); f.Z[m][q]=p[2]; f.X[q]=p[0]; } });
}
function build(f){
  const {g}=f,n=g.nx+1,keep=c=>!f.skip?.(c),at=m=>(i,j)=>{const q=j*n+i;return [f.X[q],f.Y[q],f.Z[m][q]];}, grp=new T.Group();
  grp.add(new T.Mesh(sheet(g.nx,g.ny,g.cov,at(0),1,keep),skin(g.ft,T.DoubleSide)),new T.Mesh(sheet(g.nx,g.ny,g.cov,at(1),-1,keep),skin(g.bt,T.DoubleSide)),new T.Mesh(wall(g.nx,g.ny,g.cov,between(g.nx,g.ny,at(0)),between(g.nx,g.ny,at(1)),g.it.kind==='bag'||g.it.kind==='shoes',keep),rim(g.ft))); return grp;
}
const inside=o=>(x,y)=>{ const e=o.ext.get(Math.round(y/.02)); return e?Math.min(Math.max(x,e[0]+.009),e[1]-.009):x; };
/** Dress everything at once, inside to outside. parts: {slot: prepared garment}; returns {groups, body} where body includes the clothes. */
export function dressAll(parts, body){
  const f={}, worn=new Layers(), out={}; for(const s in parts) f[s]=null;
  if(parts.bottom) f.bottom=layout(parts.bottom,body,parts.bottom.it.adj);
  if(parts.top) f.top=layout(parts.top,body,parts.top.it.adj);
  if(parts.outer) f.outer=layout(parts.outer,body,parts.outer.it.adj,f.top&&f.top.b.w*parts.top.trunkW);
  for(const s of ['shoes','bag','head']) if(parts[s]) f[s]=layout(parts[s],body,parts[s].it.adj);
  if(f.top&&f.outer){ const a=parts.top.arms,fit=inside(f.outer); if(a) f.top.clamp=(x,y,i,j)=>{ const c=Math.min(parts.top.ny-1,j|0)*parts.top.nx+Math.min(parts.top.nx-1,i|0); return a[0][c]>.4||a[1][c]>.4?x:fit(x,y); }; else f.top.clamp=fit;
    if(a&&f.outer.hasArms&&(f.outer.long||!f.top.long)) f.top.skip=c=>a[0][c]>.5||a[1][c]>.5; } // sleeves under sleeves stay out of sight
  if(f.bottom&&(f.top||f.outer)){ const c=[f.top,f.outer].filter(Boolean).map(inside); f.bottom.clamp=(x,y)=>c.reduce((v,q)=>q(v,y),x); }
  const step=(s,l)=>{ if(!f[s]) return; depthOf(f[s],body,l); if(s!=='bag') worn.add(f[s]); out[s]=build(f[s]); };
  step('bottom',null); step('shoes',null); step('top',f.bottom?worn:null); step('outer',worn); step('head',null); step('bag',worn); body.hide(worn);
  return {groups:out, body:{...body, zs:(x,y,side=1)=>Math.max(body.zs(x,y,side),worn.depth(x,y,side))}};
}
// trousers: the height (0..1) where one trunk becomes two legs; 0 for skirts
function splitAt(g){ let n=0; for(let j=Math.floor(g.ny*.6);j<g.ny*.95;j++) if(g.rows[j].length>1) n++; if(n<g.ny*.2) return 0; for(let j=g.ny-1;j>0;j--) if(g.rows[j].length===1&&j<g.ny*.8) return j/g.ny; return .4; }

/* ---------- stand-in model, until the person adds their own photo ---------- */
export function mannequin(bodyGroup){
  const r=new T.WebGLRenderer({antialias:true,alpha:true,preserveDrawingBuffer:true}), w=500,h=1000; r.setSize(w,h,false);
  const s=new T.Scene(); s.add(new T.HemisphereLight('#fff','#9a948c',2.1)); const l=new T.DirectionalLight('#fff4e4',1.7); s.add(l); const g=bodyGroup(); s.add(g);
  const c=new T.OrthographicCamera(-.45,.45,1.8,0,.1,10), take=z=>{ c.position.set(0,0,z); c.lookAt(0,0,0); l.position.set(z*.3,2.6,z); r.render(s,c); const o=canvas(w,h); o.getContext('2d').drawImage(r.domElement,0,0); return o; };
  const front=take(4), back=take(-4); r.dispose(); r.forceContextLoss();
  const p=(x,y)=>[{x:-x,y},{x,y}]; return {front,back,lm:{nose:{x:0,y:1.665},shoulder:p(.165,1.395),elbow:p(.236,1.12),wrist:p(.29,.86),hip:p(.085,.92),knee:p(.088,.48),ankle:p(.088,.09)}};
}

/* ---------- stage ---------- */
export function Stage(el, {onTap, pad=[.05,.07]}={}){
  const r=new T.WebGLRenderer({antialias:true,alpha:true}); r.setPixelRatio(Math.min(devicePixelRatio,2)); el.append(r.domElement);
  r.domElement.style.cssText='width:100%;height:100%;display:block;touch-action:none';
  const s=new T.Scene(),cam=new T.PerspectiveCamera(20,1,.1,20),fig=new T.Group(),parts={}; s.add(fig);
  const sh=new T.Mesh(new T.CircleGeometry(.34,48),new T.MeshBasicMaterial({color:'#000',transparent:true,opacity:.12})); sh.rotation.x=-Math.PI/2; s.add(sh);
  let rotY=0,v=0,held=false,dirty=true,body=null;
  const frame=(asp,p=pad)=>{ cam.aspect=asp; const t=Math.tan(10*Math.PI/180),d=Math.max(1.86/(1-p[0]-p[1])/2/t,.47/(t*asp)),vis=2*d*t,cy=.9+(p[0]-p[1])*vis/2; cam.position.set(0,cy,d); cam.lookAt(0,cy,0); cam.updateProjectionMatrix(); };
  const size=()=>{ const w=el.clientWidth,h=el.clientHeight; if(!w||!h) return; r.setSize(w,h,false); frame(w/h); dirty=true; }; new ResizeObserver(size).observe(el); size();
  const ray=new T.Raycaster();
  const hit=(x,y)=>{ const b=r.domElement.getBoundingClientRect(); ray.setFromCamera(new T.Vector2((x-b.left)/b.width*2-1,1-(y-b.top)/b.height*2),cam);
    for(const h of ray.intersectObject(fig,true)){ const im=h.object.material.alphaTest?h.object.material.map.image:null; if(!im) return h.object.parent.userData.slot||'body'; const px=Math.min(im.width-1,h.uv.x*im.width|0),py=Math.min(im.height-1,h.uv.y*im.height|0); if(im.data[(py*im.width+px)*4+3]>110) return h.object.parent.userData.slot||'body'; } return null; };
  const near=(x,y)=>{ let b=null; for(const [p,q] of [[0,0],[12,0],[-12,0],[0,12],[0,-12]]){ const k=hit(x+p,y+q); if(k&&k!=='body') return k; b||=k; } return b; };
  let p=null; const E=r.domElement;
  E.addEventListener('pointerdown',e=>{ p={x:e.clientX,y:e.clientY,l:e.clientX,m:0}; held=true; v=0; E.setPointerCapture(e.pointerId); });
  E.addEventListener('pointermove',e=>{ if(!p) return; const d=e.clientX-p.l; p.l=e.clientX; p.m=Math.max(p.m,Math.hypot(e.clientX-p.x,e.clientY-p.y)); if(p.m>6){ rotY+=d*.011; v=Math.max(-.14,Math.min(.14,d*.011)); dirty=true; } });
  const up=e=>{ if(!p) return; held=false; if(p.m<=6&&e.type==='pointerup'){ v=0; onTap?.(near(e.clientX,e.clientY),e.clientX,e.clientY); } p=null; }; E.addEventListener('pointerup',up); E.addEventListener('pointercancel',up);
  const draw=()=>{ fig.rotation.y=rotY; r.render(s,cam); };
  (function tick(){ requestAnimationFrame(tick); if(!held&&Math.abs(v)>.0005){ rotY+=v; v*=.94; dirty=true; } if(dirty){ dirty=false; draw(); } })();
  const drop=g=>{ fig.remove(g); g.traverse(o=>{ o.geometry?.dispose(); o.material?.dispose(); }); };
  return { hit, get body(){return body;}, get angle(){return rotY;}, turn:a=>{rotY=a;v=0;dirty=true;},
    setBody(b){ if(body){ body.dispose(); drop(body.group); } body=b; fig.add(b.group); dirty=true; },
    setPart(slot,g){ if(parts[slot]) drop(parts[slot]); delete parts[slot]; if(g){ g.userData.slot=slot; parts[slot]=g; fig.add(g); } dirty=true; },
    select(slot){ for(const k in parts) parts[k].children.forEach(m=>m.material.color.set(!slot||k===slot?'#fff':'#b9b9b9')); dirty=true; },
    thumb(g,w=220,h=260){ const q=new T.Scene(),b=new T.Box3(); g.rotation.y=-.35; g.updateMatrixWorld(true); q.add(g); b.setFromObject(g); const c=b.getCenter(new T.Vector3()),z=b.getSize(new T.Vector3()),k=Math.max(z.y/2,z.x/2*h/w)*1.1,o=new T.OrthographicCamera(-k*w/h,k*w/h,k,-k,.1,10); o.position.set(c.x,c.y,4);
      const pr=r.getPixelRatio(),cw=el.clientWidth||300,ch=el.clientHeight||500; r.setPixelRatio(1); r.setSize(w,h,false); r.render(q,o); const u=canvas(w,h); u.getContext('2d').drawImage(r.domElement,0,0); r.setPixelRatio(pr); r.setSize(cw,ch,false); draw(); g.traverse(m=>{m.geometry?.dispose();m.material?.dispose();}); return u; },
    picture(w,h,{bg=true,front=false}={}){ const keep=rotY,pr=r.getPixelRatio(),cw=el.clientWidth||300,ch=el.clientHeight||500; if(front) rotY=-.25; r.setPixelRatio(1); r.setSize(w,h,false); frame(w/h,[.04,.05]); draw();
      const c=canvas(w,h),x=c.getContext('2d'); if(bg){ const g=x.createLinearGradient(0,0,0,h); g.addColorStop(0,'#eef0e8'); g.addColorStop(1,'#cdd5c8'); x.fillStyle=g; x.fillRect(0,0,w,h); } x.drawImage(r.domElement,0,0); rotY=keep; r.setPixelRatio(pr); r.setSize(cw,ch,false); frame(cw/ch); draw(); return c; } };
}
