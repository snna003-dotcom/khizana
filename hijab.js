// Scarf wraps, built as real draped surfaces around the person's own head and shoulders.
import * as T from './vendor/three.module.js';
export const WRAPS = { classic:'كلاسيكي', square:'مربع', shawl:'شال ملفوف', shayla:'شيلة', khimar:'خمار', turban:'توربان' };
export const COLORS = ['#f1ece3','#d8c4aa','#b98d6a','#c58f92','#8e3b46','#7d5a86','#2f3d5c','#5d7f9c','#4f6b4d','#8b8c86','#4a4548','#1f1e22'];
const st = (a,b,x) => { const t=Math.max(0,Math.min(1,(x-a)/(b-a))); return t*t*(3-2*t); };
const mix = (a,b,t) => a+(b-a)*t;

function surface(nu, nv, f, look){
  const pos=[], uv=[], idx=[];
  for(let j=0;j<=nv;j++) for(let i=0;i<=nu;i++){ const p=f(i/nu,j/nv); pos.push(p[0],p[1],p[2]); uv.push(p[0]*4+p[2]*3,p[1]*4); }
  for(let j=0;j<nv;j++) for(let i=0;i<nu;i++){ const a=j*(nu+1)+i,b=a+nu+1; idx.push(a,b,a+1,b,b+1,a+1); }
  const g=new T.BufferGeometry(); g.setAttribute('position',new T.Float32BufferAttribute(pos,3)); g.setAttribute('uv',new T.Float32BufferAttribute(uv,2)); g.setIndex(idx); g.computeVertexNormals();
  // baked soft light, so folds read and match the photos, which carry their own light
  const n=g.attributes.normal, c=new Float32Array(n.count*3), k=new T.Color(look.map?'#ffffff':look.color);
  for(let i=0;i<n.count;i++){ const px=pos[i*3], pz=pos[i*3+2]; let x=n.getX(i),y=n.getY(i),z=n.getZ(i); if(x*(px-look.cx)+z*pz<0){x=-x;y=-y;z=-z;}
    const s=.5+.32*Math.max(0,x*.35+y*.45+Math.abs(z)*.82)+.2*Math.abs(z); c[i*3]=k.r*s; c[i*3+1]=k.g*s; c[i*3+2]=k.b*s; }
  g.setAttribute('color',new T.BufferAttribute(c,3));
  return new T.Mesh(g,new T.MeshBasicMaterial({vertexColors:true,side:T.DoubleSide,...(look.map?{map:look.map}:{})}));
}
export function fabricTexture(cv){ const t=new T.CanvasTexture(cv); t.wrapS=t.wrapT=T.MirroredRepeatWrapping; t.colorSpace=T.SRGBColorSpace; t.anisotropy=4; return t; }

export function wrap(style, color, map, body){
  const L=body.lm, cx=L.nose.x, ny=L.nose.y, sy=(L.shoulder[0].y+L.shoulder[1].y)/2, scx=(L.shoulder[0].x+L.shoulder[1].x)/2, G=new T.Group(), look={color,map,cx};
  const hw=Math.max(.066,Math.min(.105,body.span(cx,ny)/2)), top=1.8, chin=Math.max(sy+.07,ny-.092), brow=ny+.066, S=(L.shoulder[1].x-L.shoulder[0].x)/2+.055;
  let hd=0; for(let y=chin;y<top;y+=.02) hd=Math.max(hd,body.zs(cx,y,1),body.zs(cx,y,-1));
  const rx=hw+.017, rz=hd+.02, mid=(chin+top)/2+.01, ry=top-mid+.024, faceW=hw*.8, jaw=chin-.004;
  const shell=y=>{ const t=Math.max(-1,Math.min(1,(y-mid)/ry)); return Math.pow(1-Math.pow(Math.abs(t),2.5),1/2.1); };
  const open=y=>{ if(y>=brow||y<=jaw) return 0; const c=(brow+jaw)/2,h=(brow-jaw)/2; return faceW*Math.pow(1-Math.pow(Math.abs((y-c)/h),2.3),1/2.3); };
  const turn=(x,z,y,i)=>[x,y,z];
  // keep cloth outside the body (and the clothes on it)
  const clear=(x,y,z,m)=>{ const b=body.zs(x,y,z<0?-1:1); return b<.004?z:(z<0?Math.min(z,-b-m):Math.max(z,b+m)); };

  if(style==='turban'){
    const low=a=>mix(ny-.01,brow-.012,st(-.1,.9,Math.sin(a))); // ears covered, forehead free
    G.add(surface(120,44,(u,v)=>{ const a=u*Math.PI*2, b=low(a), y=mix(top+.034,b,Math.pow(v,.8)), k=Math.max(.02,shell(Math.max(mid-.02,Math.min(y,mid+ry)-.004)));
      const fold=.006*Math.sin(v*24+Math.cos(a)*5)+.016*st(0,.5,v); return turn(cx+Math.cos(a)*(rx*k+fold+.004),Math.sin(a)*(rz*k+fold+.004),y); },look));
    const ky=brow+.035, kz=rz*shell(ky)+.022; // front knot
    G.add(surface(28,18,(u,v)=>{ const a=u*Math.PI*2,b=v*Math.PI,r=1+.1*Math.sin(a*5+b*2); return [cx+Math.cos(a)*Math.sin(b)*.032*r,ky+Math.cos(b)*.042,kz+Math.sin(a)*Math.sin(b)*.02*r]; },look));
    for(const s of [-1,1]) G.add(surface(16,20,(u,v)=>{ const w=mix(.03,.012,Math.abs(v-.15)), x=cx+s*mix(.01,rx*.93,v), q=Math.sqrt(Math.max(.02,1-Math.pow((x-cx)/(rx+.016),2))); return [x,ky+(u-.5)*2*w-v*.028,rz*shell(ky)*q+.024*(1-v*.5)+.008*Math.sin(u*9)]; },look));
    return G;
  }
  const P={ classic:{f:.17,s:.05,b:.17,w:1,n:.006}, square:{f:.1,s:.03,b:.1,w:1,n:.004}, shawl:{f:.075,s:.015,b:.08,w:.97,n:.026}, shayla:{f:.13,s:.06,b:.2,w:1.03,n:.012}, khimar:{f:.46,s:.42,b:.5,w:1.3,n:.004} }[style];
  const neckY=chin-.045, nrx=hw*.86+.012+P.n, nrz=Math.max(body.zs(cx,neckY,1),body.zs(cx,neckY,-1),hd*.72)+.014+P.n;
  const hem=a=>{ const z=Math.sin(a), f=z>0?P.f:P.b; let y=sy-mix(P.s,f,Math.pow(Math.abs(z),1.5)); if(style==='square') y-=.17*Math.pow(Math.max(0,Math.abs(z)-.72)/.28,1.4); return y; };
  // hood: crown to chin, leaving an oval for the face
  const loose=style==='shayla'?.012:style==='khimar'?.006:0;
  G.add(surface(110,70,(u,v)=>{ const y=mix(top+.023,neckY,Math.pow(v,.85)), o=open(y); let k=y>mid?Math.max(.015,shell(y)):1, X=rx*k, Z=rz*k;
    if(y<=mid){ const t=st(mid-.03,neckY,y); X=mix(rx,nrx,t); Z=mix(rz,nrz,t); } X+=loose; Z+=loose;
    const gap=o>0?Math.asin(Math.min(.98,o/X)):0, a=Math.PI/2+gap+u*(Math.PI*2-2*gap), back=Math.max(0,-Math.sin(a));
    const fold=.0035*Math.sin(a*9+y*70)*st(brow+.02,chin,y)+.012*back*st(top,ny-.02,y);
    const edge=o>0?.005*(1-st(0,.05,Math.min(u,1-u))):0; return [cx+Math.cos(a)*(X+fold),y,Math.sin(a)*(Z+fold)+edge]; },look));
  // drape: neck to hem, resting on the shoulders
  const steps=style==='khimar'?56:34;
  G.add(surface(132,steps,(u,v)=>{ const a=Math.PI/2+u*Math.PI*2, y=mix(neckY+.006,hem(a),v), down=st(neckY,sy-.005,y), c=mix(cx,scx,down), sin=Math.sin(a), cos=Math.cos(a);
    const X=mix(nrx,S*P.w,Math.pow(down,.75))+(style==='khimar'?.05*st(sy,sy-.4,y):0), bz=Math.max(body.zs(c,y,sin<0?-1:1),.05), Z=mix(nrz,bz+.05,down), e=2/mix(2,2.7,down);
    const amp=mix(.003,style==='khimar'?.016:.009,down), fold=amp*(Math.sin(a*11+y*6)+.6*Math.sin(a*19-y*13)), x=c+Math.sign(cos)*Math.pow(Math.abs(cos),e)*(X+fold); let z=Math.sign(sin)*Math.pow(Math.abs(sin),e)*(Z+fold);
    if(style==='classic'||style==='shayla') z+=sin>0?.007*Math.sin(y*95+x*26)*down:0; // swagged front
    z=clear(x,y,z,.04+Math.abs(fold)*.5); return [x,y,z]; },look));
  if(style==='shawl') for(const [h,r] of [[-.004,.017],[-.034,.02]]) G.add(surface(90,14,(u,v)=>{ const a=u*Math.PI*2,b=v*Math.PI*2,k=1+.16*Math.sin(a*3+b*2); return [cx+Math.cos(a)*(nrx+.004+r*k*Math.cos(b)),neckY+h+r*k*Math.sin(b)+.014*Math.sin(a+.7),Math.sin(a)*(nrz+.004+r*k*Math.cos(b))]; },look));
  const tail=(x0,w,y1,lean)=>G.add(surface(22,46,(u,v)=>{ const y=mix(sy+.045,y1,v), half=w*mix(.72,1.05,v), x=x0+lean*v+(u-.5)*2*half, f=.008*Math.sin(u*15+v*3)+.004*Math.sin(u*29); return [x,y+(v>.97?.004*Math.sin(u*40):0),Math.max(body.zs(x,y,1),body.zs(x0*.6,y,1)*.86)+.062+f]; },look));
  if(style==='shawl') tail(scx+S*.42,.045,sy-.44,.02);
  if(style==='shayla'){ tail(scx+S*.34,.05,sy-.58,.015); tail(scx-S*.34,.045,sy-.34,-.01); }
  return G;
}
