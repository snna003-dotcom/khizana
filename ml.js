// On-device cutting. Models and runtime are files inside the app.
import { ImageSegmenter, InteractiveSegmenter, PoseLandmarker } from './vendor/vision_bundle.js';
const url = p => new URL(p, document.baseURI).href;
const fs = { wasmLoaderPath: url('vendor/vision_wasm_internal.js'), wasmBinaryPath: url('vendor/vision_wasm_internal.wasm') };
const base = (f, delegate = 'CPU') => ({ baseOptions: { modelAssetPath: url('models/' + f), delegate } });
let person, pose, tap;
const getPerson = () => person ||= ImageSegmenter.createFromOptions(fs, { ...base('person.tflite'), runningMode:'IMAGE', outputConfidenceMasks:true, outputCategoryMask:false });
const getPose = () => pose ||= PoseLandmarker.createFromOptions(fs, { ...base('pose.task'), runningMode:'IMAGE', numPoses:1 });
const getTap = () => tap ||= InteractiveSegmenter.createFromOptions(fs, { ...base('tap.tflite'), outputConfidenceMasks:true, outputCategoryMask:false });

/* ---------- mask maths ---------- */
function boxBlur(a, w, h, r){
  const t = new Float32Array(a.length), o = new Float32Array(a.length);
  for (let y=0;y<h;y++){ let s=0,n=0; const b=y*w; for(let x=0;x<=r&&x<w;x++){s+=a[b+x];n++;}
    for(let x=0;x<w;x++){ t[b+x]=s/n; if(x+r+1<w){s+=a[b+x+r+1];n++;} if(x-r>=0){s-=a[b+x-r];n--;} } }
  for (let x=0;x<w;x++){ let s=0,n=0; for(let y=0;y<=r&&y<h;y++){s+=t[y*w+x];n++;}
    for(let y=0;y<h;y++){ o[y*w+x]=s/n; if(y+r+1<h){s+=t[(y+r+1)*w+x];n++;} if(y-r>=0){s-=t[(y-r)*w+x];n--;} } }
  return o;
}
function resample(m, w0, h0, w, h){
  if (w0===w && h0===h) return Float32Array.from(m);
  const o = new Float32Array(w*h);
  for (let y=0;y<h;y++){ const fy=Math.min(h0-1,Math.max(0,(y+.5)*h0/h-.5)), y0=fy|0, y1=Math.min(h0-1,y0+1), ty=fy-y0;
    for (let x=0;x<w;x++){ const fx=Math.min(w0-1,Math.max(0,(x+.5)*w0/w-.5)), x0=fx|0, x1=Math.min(w0-1,x0+1), tx=fx-x0;
      o[y*w+x]=(m[y0*w0+x0]*(1-tx)+m[y0*w0+x1]*tx)*(1-ty)+(m[y1*w0+x0]*(1-tx)+m[y1*w0+x1]*tx)*ty; } }
  return o;
}
// guided filter: snaps the model's soft, low-resolution edge to the real edge in the photo
function refine(mask, cv){
  const w=cv.width, h=cv.height, d=cv.getContext('2d').getImageData(0,0,w,h).data, I=new Float32Array(w*h), n=w*h;
  for(let i=0;i<n;i++) I[i]=(d[i*4]*.3+d[i*4+1]*.59+d[i*4+2]*.11)/255;
  const r=Math.max(3,Math.round(Math.max(w,h)/150)), eps=.0008, mul=(a,b)=>{const o=new Float32Array(n);for(let i=0;i<n;i++)o[i]=a[i]*b[i];return o;};
  const mI=boxBlur(I,w,h,r), mP=boxBlur(mask,w,h,r), II=boxBlur(mul(I,I),w,h,r), IP=boxBlur(mul(I,mask),w,h,r), a=new Float32Array(n), b=new Float32Array(n);
  for(let i=0;i<n;i++){ a[i]=(IP[i]-mI[i]*mP[i])/(II[i]-mI[i]*mI[i]+eps); b[i]=mP[i]-a[i]*mI[i]; }
  const A=boxBlur(a,w,h,r), B=boxBlur(b,w,h,r);
  for(let i=0;i<n;i++){ const v=(A[i]*I[i]+B[i]-.3)/.4; a[i]=v<0?0:v>1?1:v; }
  return a;
}
// keep pieces at least `keep` of the biggest one
function mainParts(m, w, h, keep){
  const lab=new Int32Array(w*h), size=[0], st=new Int32Array(w*h);
  for(let i=0;i<m.length;i++) if(m[i]>.5&&!lab[i]){ const L=size.length; let n=0,p=0; st[p++]=i; lab[i]=L;
    while(p){ const j=st[--p], x=j%w; n++; for(const k of [x?j-1:-1, x<w-1?j+1:-1, j-w, j+w]) if(k>=0&&k<m.length&&m[k]>.5&&!lab[k]){lab[k]=L;st[p++]=k;} }
    size.push(n); }
  const big=Math.max(...size);
  for(let i=0;i<m.length;i++) if(lab[i]&&size[lab[i]]<big*keep) m[i]=0;
  return m;
}

// colour of the surroundings at every pixel, spread in from where `out` is 1; returns how far each pixel is from it
function unlike(cv, out){
  const w=cv.width,h=cv.height,n=w*h,d=cv.getContext('2d').getImageData(0,0,w,h).data,R=Math.round(Math.max(w,h)/7),W=boxBlur(out,w,h,R),dist=new Float32Array(n); let all=0; for(let i=0;i<n;i++) all+=out[i]; if(all<n*.02) return null;
  const C=[0,1,2].map(c=>{ const a=new Float32Array(n); let m=0; for(let i=0;i<n;i++){ a[i]=d[i*4+c]*out[i]; m+=a[i]; } m/=all; const b=boxBlur(a,w,h,R); for(let i=0;i<n;i++) b[i]=(b[i]+m*.002)/(W[i]+.002); return b; });
  let v=0; for(let i=0;i<n;i++){ const a=d[i*4]-C[0][i],b=d[i*4+1]-C[1][i],c=d[i*4+2]-C[2][i]; dist[i]=Math.sqrt(a*a+b*b+c*c); if(out[i]>.5) v+=dist[i]*dist[i]; }
  return {dist,limit:Math.min(30,9+1.5*Math.sqrt(v/all))};
}
// the model fills the gap between a sleeve and the body, or between two legs: drop what matches the wall
function clearGaps(m, cv){
  const w=cv.width,h=cv.height,n=w*h,out=new Float32Array(n); let inside=0,alike=0; for(let i=0;i<n;i++){ out[i]=m[i]<.02?1:0; if(m[i]>.5) inside++; }
  const u=unlike(cv,out); if(!u||!inside) return m; const g=new Float32Array(n); for(let i=0;i<n;i++) if(u.dist[i]<u.limit){ g[i]=1; if(m[i]>.5) alike++; }
  const far=[]; for(let i=0;i<n;i+=37) if(m[i]>.5) far.push(u.dist[i]); far.sort((a,b)=>a-b);
  if(alike>inside*.3||far[far.length>>1]<u.limit*2.2) return m; // a white shirt on a white wall: colour says nothing, trust the model
  const s=boxBlur(g,w,h,2), solid=mainParts(Float32Array.from(s,v=>v>.7?1:0),w,h,.004), soft=boxBlur(solid,w,h,2);
  for(let i=0;i<n;i++) m[i]*=1-Math.min(1,soft[i]*1.6); return m;
}
/** Where to tap first: the middle of the `count` biggest things that differ from the edges of the photo. */
export function suggest(cv, count=1){
  const k=220/Math.max(cv.width,cv.height),sm=document.createElement('canvas'),w=sm.width=Math.round(cv.width*k),h=sm.height=Math.round(cv.height*k); sm.getContext('2d').drawImage(cv,0,0,w,h);
  const b=Math.round(Math.min(w,h)*.06),out=new Float32Array(w*h); for(let y=0;y<h;y++) for(let x=0;x<w;x++) if(x<b||y<b||x>=w-b||y>=h-b) out[y*w+x]=1;
  const mid=[{x:cv.width/2,y:cv.height/2}],u=unlike(sm,out); if(!u) return mid; let f=Float32Array.from(u.dist,v=>v>u.limit*1.15?1:0); f=boxBlur(f,w,h,1); for(let i=0;i<f.length;i++) f[i]=f[i]>.5?1:0;
  let n=0; for(const v of f) n+=v; if(n<w*h*.01||n>w*h*.85) return mid; const pts=[]; let first=0;
  for(let c=0;c<count;c++){ // deepest point = survives the widest blur
    const s=boxBlur(boxBlur(f,w,h,7),w,h,7); let best=0,at=0; for(let i=0;i<s.length;i++) if(f[i]&&s[i]>best){best=s[i];at=i;} if(best<.25||c&&best<first*.5) break; first||=best; pts.push({x:(at%w+.5)/k,y:((at/w|0)+.5)/k});
    const st=[at]; f[at]=0; while(st.length){ const j=st.pop(),x=j%w; for(const q of [x?j-1:-1,x<w-1?j+1:-1,j-w,j+w]) if(q>=0&&q<f.length&&f[q]){f[q]=0;st.push(q);} } }
  return pts.length?pts:mid;
}

/* ---------- public ---------- */
export async function findPose(cv){
  const r=(await getPose()).detect(cv), l=r.landmarks?.[0]; r.close?.();
  return l ? l.map(p=>({x:p.x*cv.width,y:p.y*cv.height,v:p.visibility??1})) : null;
}
export async function cutPerson(cv){
  const r=(await getPerson()).segment(cv), M=r.confidenceMasks, w0=M[0].width, h0=M[0].height;
  const bg=M[0].getAsFloat32Array(), hair=resample(M[1].getAsFloat32Array(),w0,h0,cv.width,cv.height), clothes=resample(M[4].getAsFloat32Array(),w0,h0,cv.width,cv.height);
  const inv=new Float32Array(bg.length); for(let i=0;i<bg.length;i++) inv[i]=1-bg[i];
  const mask=mainParts(clearGaps(refine(resample(inv,w0,h0,cv.width,cv.height),cv),cv),cv.width,cv.height,.15); r.close?.();
  return {mask, hair, clothes};
}
/** points: [{x,y}] in canvas pixels; each tap adds the thing under it */
export async function cutAt(cv, points){
  const t=await getTap(), k=Math.min(1,640/Math.max(cv.width,cv.height)), sm=document.createElement('canvas'); let all=null;
  sm.width=Math.round(cv.width*k); sm.height=Math.round(cv.height*k); sm.getContext('2d').drawImage(cv,0,0,sm.width,sm.height);
  for(const p of points){ const r=t.segment(sm,{keypoint:{x:p.x/cv.width,y:p.y/cv.height}}), m=r.confidenceMasks[0], f=Float32Array.from(m.getAsFloat32Array()); const w=m.width, h=m.height; r.close?.();
    if(!all) all={f,w,h}; else for(let i=0;i<f.length;i++) if(f[i]>all.f[i]) all.f[i]=f[i]; }
  return mainParts(clearGaps(refine(resample(all.f,all.w,all.h,cv.width,cv.height),cv),cv),cv.width,cv.height,.12);
}
