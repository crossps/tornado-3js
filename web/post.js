// lens and film: bloom, water and grit on the glass, colour grade, grain
import * as THREE from 'three';
import { rt, Pass, NOISE } from './lib.js';

export function makePost(W, H) {
  const down = new Pass(`uniform sampler2D t; uniform vec2 px; uniform float first; in vec2 vUv; layout(location=0) out vec4 O;
    vec3 f(vec2 o){ vec3 c=textureLod(t,vUv+o*px,0.).rgb; if(!(c.r+c.g+c.b<1e6)) c=vec3(0.); return min(c,vec3(60.)); }
    float w(vec3 c){ return first>0.? 1./(1.+max(c.r,max(c.g,c.b))*.25) : 1.; }
    void main(){
      vec3 a=f(vec2(-2,-2)),b=f(vec2(0,-2)),c=f(vec2(2,-2)),d=f(vec2(-2,0)),e=f(vec2(0)),g=f(vec2(2,0)),h=f(vec2(-2,2)),i=f(vec2(0,2)),j=f(vec2(2,2));
      vec3 k=f(vec2(-1,-1)),l=f(vec2(1,-1)),m=f(vec2(-1,1)),n=f(vec2(1,1));
      vec3 q0=(k+l+m+n)*.25,q1=(a+b+d+e)*.25,q2=(b+c+e+g)*.25,q3=(d+e+h+i)*.25,q4=(e+g+i+j)*.25;
      float w0=.5*w(q0),w1=.125*w(q1),w2=.125*w(q2),w3=.125*w(q3),w4=.125*w(q4);
      O=vec4((q0*w0+q1*w1+q2*w2+q3*w3+q4*w4)/(w0+w1+w2+w3+w4),1.); }`,
    { t: { value: null }, px: { value: new THREE.Vector2() }, first: { value: 0 } });
  const up = new Pass(`uniform sampler2D t; uniform vec2 px; uniform float k; in vec2 vUv; layout(location=0) out vec4 O;
    void main(){ vec3 s=vec3(0.); for(int y=-1;y<=1;y++) for(int x=-1;x<=1;x++){ float w=(2.-abs(float(x)))*(2.-abs(float(y)))/16.; s+=w*textureLod(t,vUv+vec2(x,y)*px,0.).rgb; }
      O=vec4(s*k,1.); }`,
    { t: { value: null }, px: { value: new THREE.Vector2() }, k: { value: 1 } },
    { blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, transparent: true });
  const mips = [];
  for (let i = 0, w = W >> 1, h = H >> 1; i < 7; i++, w = Math.max(2, w >> 1), h = Math.max(2, h >> 1)) mips.push(rt(w, h));

  const rtSoft = rt(W >> 3, H >> 3);
  const fin = new Pass(`uniform sampler2D tC, tB, tW; uniform float uMud, uExpo, uBloom, uTime, uSeed, uDrops, uGrit, uFade, uCA, uWarm, uWhite;
    uniform vec2 uRes, uBlow;
    in vec2 vUv; layout(location=0) out vec4 O;
    ${NOISE}
    // a bead of water on the glass: returns the bend and the cover
    vec3 drops(vec2 uv, float scale, float seed, float amt){
      vec2 p=uv*vec2(uRes.x/uRes.y,1.)*scale; p-=uBlow*uTime*scale*(.016+.01*fract(seed*7.3));
      vec2 i=floor(p), f=fract(p)-.5;
      vec3 h=hash31(dot(i,vec2(17.3,91.7))+seed*131.);
      float life=fract(uTime*(.22+.25*h.z)+h.x*9.);
      if(h.y>amt) return vec3(0.);
      vec2 c=(h.xz-.5)*.45; vec2 d=f-c; d.x*=1.+.35*h.x; d.y*=.85+.3*h.z;
      float R=.062+.135*h.x*h.x*h.x; float r=length(d)+ (vn(p*5.+seed)-.5)*.055;
      float k=smoothstep(R,R*.62,r)*smoothstep(1.,.55,life)*smoothstep(0.,.035,life);
      return vec3(-d/R*k*(.9/scale), k);
    }
    vec3 aces(vec3 x){
      const mat3 i=mat3(.59719,.07600,.02840, .35458,.90834,.13383, .04823,.01566,.83777);
      const mat3 o=mat3(1.60475,-.10208,-.00327, -.53108,1.10813,-.07276, -.07367,-.00605,1.07602);
      vec3 v=i*x; vec3 a=v*(v+.0245786)-.000090537; vec3 b=v*(.983729*v+.4329510)+.238081; return clamp(o*(a/b),0.,1.);
    }
    void main(){
      vec2 uv=vUv; float wetm=0.; vec2 bend=vec2(0.);
      if(uDrops>.002){ vec3 a=drops(uv,5.5,1.,uDrops*.30), b=drops(uv,11.,2.,uDrops*.36), c=drops(uv,23.,3.,uDrops*.42);
        bend=a.xy+b.xy+c.xy; wetm=clamp(a.z+b.z+c.z,0.,1.); uv+=bend*.55; }
      vec2 q=uv-.5; float r2=dot(q,q);
      vec2 ca=q*r2*uCA;
      vec3 col=vec3(textureLod(tC,uv-ca,0.).r, textureLod(tC,uv,0.).g, textureLod(tC,uv+ca,0.).b);
      vec3 bl=vec3(textureLod(tB,uv-ca*1.6,0.).r, textureLod(tB,uv,0.).g, textureLod(tB,uv+ca*1.6,0.).b)*.28; // the folded chain holds about 3.5x the light
      if(wetm>0.){ vec3 soft=textureLod(tW,uv+bend*.4,0.).rgb; col=mix(col, soft*1.03+bl*.10, wetm*.56); }
      col=mix(col,bl,uBloom);
      col+=bl*uBloom*.35;
      // wet earth on the glass
      if(uGrit>.002){ vec2 p=vUv*vec2(1.778,1.); vec2 pp=p*9.-uBlow*uTime*.07;
        float n=fb2(pp*1.3)+.55*fb2(p*31.-uBlow*uTime*.5);
        float blot=smoothstep(.93,1.10,n)*uGrit*(.35+1.7*r2);
        vec3 soft=textureLod(tW,uv,0.).rgb; col=mix(col, soft*vec3(.30,.22,.15), clamp(blot,0.,.72)); }
      col*=uExpo;
      col*=1.-.30*smoothstep(.12,.56,r2*(1.+.2*r2));
      col=aces(col*1.04);
      float l=dot(col,vec3(.2126,.7152,.0722));
      // shadows lean to slate blue, lights to amber
      col=mix(vec3(l),col,1.10);
      col+=vec3(-.006,.001,.014)*(1.-smoothstep(.0,.35,l))*(1.-uMud*.92);
      col*=mix(vec3(1.),vec3(1.045,1.0,.935),smoothstep(.25,.85,l)*uWarm);
      col=mix(col,col*col*(3.-2.*col),.14);
      col=mix(col,vec3(1.),uWhite);
      col=clamp(col,0.,1.);
      vec3 g=mix(col*12.92, 1.055*pow(col,vec3(1./2.4))-.055, step(.0031308,col));
      float n=hash13(vec3(gl_FragCoord.xy,uSeed))-.5, n2=hash13(vec3(gl_FragCoord.xy*.5+9.,uSeed+3.))-.5;
      g+=(n*.021+n2*.012)*(1.-.55*abs(l*2.-1.));
      g*=1.-uFade;
      g+=(hash13(vec3(gl_FragCoord.yx,uSeed+11.))-.5)/255.;
      O=vec4(clamp(g,0.,1.),1.);
    }`,
    { tC: { value: null }, tB: { value: null }, tW: { value: null }, uExpo: { value: 1 }, uBloom: { value: .06 }, uTime: { value: 0 }, uSeed: { value: 1 },
      uDrops: { value: 0 }, uGrit: { value: 0 }, uFade: { value: 0 }, uCA: { value: .006 }, uWarm: { value: 1 }, uWhite: { value: 0 }, uMud: { value: 0 },
      uRes: { value: new THREE.Vector2(W, H) }, uBlow: { value: new THREE.Vector2(.5, -1) } });

  function render(r, src) {
    let s = src;
    for (let i = 0; i < mips.length; i++) {
      down.uniforms.t.value = s.texture; down.uniforms.px.value.set(1 / s.width, 1 / s.height); down.uniforms.first.value = i === 0 ? 1 : 0;
      down.render(r, mips[i]); s = mips[i];
    }
    // a soft copy for drops and dirt, taken before the levels are folded together
    down.uniforms.t.value = mips[1].texture; down.uniforms.px.value.set(1.3 / mips[1].width, 1.3 / mips[1].height); down.uniforms.first.value = 0;
    down.render(r, rtSoft); fin.uniforms.tW.value = rtSoft.texture;
    r.autoClear = false;
    for (let i = mips.length - 1; i > 3; i--) {
      up.uniforms.t.value = mips[i].texture; up.uniforms.px.value.set(1 / mips[i].width, 1 / mips[i].height); up.uniforms.k.value = .82;
      up.render(r, mips[i - 1]);
    }
    for (let i = 3; i > 0; i--) {
      up.uniforms.t.value = mips[i].texture; up.uniforms.px.value.set(1 / mips[i].width, 1 / mips[i].height); up.uniforms.k.value = .8;
      up.render(r, mips[i - 1]);
    }
    const u = fin.uniforms;
    u.tC.value = src.texture; u.tB.value = mips[0].texture;
    fin.render(r, null);
  }
  return { render, uniforms: fin.uniforms };
}
