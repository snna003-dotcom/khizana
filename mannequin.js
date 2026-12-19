// A plain stand-in figure, shown until the person adds their own photo.
import * as T from './vendor/three.module.js';
// [y, x, z, radiusX, radiusZ]
const TORSO=[[.755,0,0,.012,.03],[.80,0,0,.10,.07],[.90,0,0,.172,.122],[.98,0,0,.160,.115],[1.10,0,0,.128,.094],[1.22,0,.004,.146,.108],[1.32,0,.004,.158,.110],[1.40,0,0,.168,.088],[1.445,0,0,.130,.072],[1.475,0,0,.066,.056],[1.56,0,.004,.048,.048]];
const ARM=[[.75,.300,.035,.016,.022],[.80,.296,.03,.026,.034],[.87,.286,.02,.024,.026],[1.0,.262,.006,.032,.034],[1.12,.236,0,.037,.039],[1.28,.204,0,.045,.048],[1.36,.182,0,.050,.054],[1.41,.158,0,.038,.046],[1.442,.128,0,.010,.020]];
const LEG=[[.03,.088,0,.036,.040],[.10,.088,0,.036,.040],[.30,.088,-.008,.054,.058],[.48,.088,0,.054,.056],[.70,.088,0,.076,.082],[.86,.084,0,.086,.100],[.92,.080,0,.084,.100]];
const HEAD=[[1.548,0,.030,.004,.005],[1.556,0,.026,.034,.046],[1.59,0,.014,.060,.074],[1.66,0,0,.076,.094],[1.72,0,-.004,.074,.092],[1.76,0,-.006,.058,.072],[1.785,0,-.006,.032,.040],[1.794,0,-.006,.004,.005]];
function at(P, y){
  let i = 0; while (i < P.length-2 && y > P[i+1][0]) i++;
  const a=P[i], b=P[i+1], p=P[i-1]||a, q=P[i+2]||b, h=b[0]-a[0], t=Math.max(0,Math.min(1,(y-a[0])/h)), t2=t*t, t3=t2*t;
  return a.map((v,k) => { if(!k) return y; // Hermite curve through the rings
    const m0=p===a?(b[k]-v)/h:(b[k]-p[k])/(b[0]-p[0]), m1=q===b?(b[k]-v)/h:(q[k]-v)/(q[0]-a[0]);
    const o=(2*t3-3*t2+1)*v+(t3-2*t2+t)*h*m0+(3*t2-2*t3)*b[k]+(t3-t2)*h*m1; return k>2?Math.max(.002,o):o; });
}
const cut = (P,y0,y1,grow=0,fn) => {
  const n = Math.max(8, Math.ceil((y1-y0)/.022)), R=[];
  for (let i=0;i<=n;i++){ const r=at(P,y0+(y1-y0)*i/n); r[3]+=grow; r[4]+=grow; if(fn) fn(r,i/n); R.push(r); }
  return R;
};
function loft(R, mat, {mirror=false, gap=0, wave=0}={}){
  const N=48, pos=[], uv=[], idx=[], s=mirror?-1:1, a0=Math.PI/2+gap, span=Math.PI*2-gap*2;
  R.forEach((r,j)=>{ for(let i=0;i<=N;i++){
    const a=a0+span*i/N, w=1+wave*Math.sin(a*22)*(1-j/(R.length-1));
    pos.push(s*(r[1]+Math.cos(a)*r[3]*w), r[0], r[2]+Math.sin(a)*r[4]*w); uv.push(i/N*3, r[0]*4);
  }});
  for(let j=0;j<R.length-1;j++) for(let i=0;i<N;i++){ const a=j*(N+1)+i,b=a+N+1;
    mirror ? idx.push(a,a+1,b,b,a+1,b+1) : idx.push(a,b,a+1,b,b+1,a+1); }
  const g=new T.BufferGeometry();
  g.setAttribute('position',new T.Float32BufferAttribute(pos,3)); g.setAttribute('uv',new T.Float32BufferAttribute(uv,2));
  g.setIndex(idx); g.computeVertexNormals();
  return new T.Mesh(g,mat);
}
const mat = c => new T.MeshStandardMaterial({color:c, roughness:.88, side:T.DoubleSide});
const both = (g,R,m,o) => g.add(loft(R,m,o), loft(R,m,{...o,mirror:true}));

export function bodyGroup(){
  const g=new T.Group(), m=mat('#cdbfb4');
  g.add(loft(cut(TORSO,.755,1.565),m), loft(HEAD.flatMap((r,i)=>i?cut(HEAD,HEAD[i-1][0],r[0]).slice(1):[r]),m));
  both(g,cut(ARM,.75,1.442),m); both(g,cut(LEG,.03,.92),m);
  for(const s of [-1,1]){ const f=new T.Mesh(new T.SphereGeometry(1,24,16),m); f.scale.set(.038,.03,.098); f.position.set(s*.088,.028,.045); g.add(f); }
  return g;
}
