// everything small in the air: rain, hail and what lies after it, straw and torn leaves, grit, the slow things in the eye, sparks
import * as THREE from 'three';
import { mat, NOISE, rng, clamp, smooth } from './lib.js';
import { G, COMMON } from './common.js';

const SHUT = 1 / 105;

// premultiplied "over", leaving the target's alpha alone
const OVER = { transparent: true, depthTest: false, depthWrite: false, side: THREE.DoubleSide, blending: THREE.CustomBlending,
  blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor };

const HEAD = /* glsl */`
in vec3 position; in vec4 iR, iS; uniform float uPixW, uAmt, uAccum;
out vec2 vQ; out vec3 vCol; out float vA, vD;
// wrap into a box that travels with you
vec3 boxed(vec3 p, vec3 L){ p.x=mod(p.x-uCam.x+L.x*.5, L.x)+uCam.x-L.x*.5; p.z=mod(p.z-uCam.z+L.z*.5, L.z)+uCam.z-L.z*.5; return p; }
// a quad stretched from tail to head, never thinner than a pixel; returns how much of the pixel it really covers
float streak(vec3 a, vec3 b, float w){
  vec3 m=(a+b)*.5; float d=distance(m,uCam);
  vec3 ax=b-a; float l=length(ax); ax= l>1e-5? ax/l : vec3(0.,1.,0.);
  float W=max(w, d*uPixW*.65);
  vec3 s=normalize(cross(ax, uCam-m)+1e-6);
  vec3 p=(position.y<0.? a-ax*W : b+ax*W) + s*position.x*W;
  vQ=position.xy; vP=p; vD=d;
  gl_Position=projectionMatrix*viewMatrix*vec4(p,1.);
  return min(1., w/W);
}
void hide(){ gl_Position=vec4(2.,2.,2.,1.); vA=0.; }
vec3 airLight(vec3 p, float thru){
  float vis=uSun*funnelShadow(p)*mix(1.,.35,min(uDust,1.));
  float mu=max(dot(normalize(p-uCam),SUND),0.);
  vec3 amb=mix(vec3(.30,.36,.50), DUSTAMB*2.2, min(uDust,1.));
  amb=mix(amb, vec3(.20,.25,.40), uInEye);
  return SUNCOL*vis*(.10+thru*pow(mu,6.)*.9)+amb+BOLTCOL*boltE(p,34.)*2.4+arcLight(p)*2.;
}
// the murk between you and it
float through(float d){ return exp(-d*uDust*.040); }
`;

const FRAG_HEAD = /* glsl */`
uniform sampler2D tSolid; in vec2 vQ; in vec3 vCol; in float vA, vD; in vec3 vP; layout(location=0) out vec4 O;
bool behind(){ float s=texelFetch(tSolid, ivec2(gl_FragCoord.xy), 0).a; return vD>s+.02 || vP.y<-.02; }
`;

export async function make(ctx) {
  const fx = new THREE.Group();
  const uPixW = { value: .001 }, tSolid = { value: ctx.tSolid };
  const quad = new THREE.BufferGeometry();
  quad.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, -1, 0, 1, 1, 0, -1, 1, 0], 3));
  let order = 0;
  function system(count, seed, vert, frag, extra = {}) {
    const r = rng(seed), a = new Float32Array(count * 4), b = new Float32Array(count * 4);
    for (let i = 0; i < count * 4; i++) { a[i] = r(); b[i] = r(); }
    const g = new THREE.InstancedBufferGeometry();
    g.setAttribute('position', quad.attributes.position);
    g.setAttribute('iR', new THREE.InstancedBufferAttribute(a, 4)); g.setAttribute('iS', new THREE.InstancedBufferAttribute(b, 4));
    g.instanceCount = count;
    const u = Object.assign({}, G, { uPixW, tSolid, uAmt: { value: 0 }, uAccum: { value: 0 } }, extra);
    const m = new THREE.Mesh(g, mat(NOISE + COMMON + 'out vec3 vP;\n' + HEAD + vert, NOISE + COMMON + FRAG_HEAD + frag, u, OVER));
    m.frustumCulled = false; m.renderOrder = order++;
    fx.add(m);
    return u;
  }
  const STREAK = `void main(){ if(behind()) discard; float x=1.-vQ.x*vQ.x; float a=vA*x*smoothstep(1.,.55,abs(vQ.y)); if(a<.002) discard; O=vec4(vCol*a, a); }`;

  // rain
  system(15000, 21, `void main(){
    if(iS.x>uRain){ hide(); return; }
    vec3 L=vec3(34.,15.,34.); float fall=9.+4.*iR.w;
    vec3 p=iR.xyz*L + vec3(uAdv.x*.8, -uT*fall, uAdv.y*.8);
    p+=vec3(sin(uT*2.3+iS.y*40.+p.y*.4), 0., cos(uT*1.9+iS.z*40.+p.y*.3))*(.15+uWSpd*.008);
    p=boxed(p,L); p.y=mod(p.y,L.y);
    vec3 v=vec3(uWind.x*.8, -fall, uWind.y*.8);
    float c=streak(p-v*${SHUT.toFixed(6)}, p, .0017+.0012*iS.w);
    vA=.34*c*smoothstep(.45,1.4,vD)*smoothstep(17.,9.,vD)*(.5+.8*iS.y)*through(vD);
    vCol=airLight(p,2.6)*vec3(.60,.66,.74);
  }`, STREAK);

  // hail coming down and jumping where it lands
  system(1500, 33, `void main(){
    if(iS.x>uHail){ hide(); return; }
    vec3 L=vec3(30.,17.,30.); float fall=19.+7.*iR.w; float tf=L.y/fall, tb=.30+.22*iS.y, Tc=tf+tb;
    float s=mod(uT+iR.y*Tc, Tc);
    vec3 p=vec3(iR.x*L.x+uAdv.x*.45, 0., iR.z*L.z+uAdv.y*.45);
    vec3 v=vec3(uWind.x*.45, -fall, uWind.y*.45);
    if(s<tf) p.y=L.y-s*fall;
    else { float k=(s-tf)/tb, bh=.07+.42*iS.z*iS.z; p.y=4.*bh*k*(1.-k); p.xz+=(vec2(iS.w,iS.y)-.5)*k*1.5; v=vec3(uWind.x*.12+(iS.w-.5)*3., 4.*bh*(1.-2.*k)/tb, uWind.y*.12+(iS.y-.5)*3.); }
    p=boxed(p,L); p.y+=.012;
    float rad=.0065+.010*iR.w*iR.w;
    float c=streak(p-v*${SHUT.toFixed(6)}*.8, p, rad);
    vA=.90*c*smoothstep(.5,1.5,vD)*through(vD);
    vCol=airLight(p,1.1)*vec3(.80,.86,.95)*.82;
  }`, STREAK);

  // what the hail leaves lying about
  const settled = system(2600, 44, `void main(){
    float far=iR.x; float d=1.2+far*far*24.; float a=iR.y*6.2832;
    vec3 p=vec3(cos(a)*d, .009, sin(a)*d);
    if(iS.x>uAccum || abs(p.x+.4)>4.2&&iS.y>.25){ hide(); return; }
    float rad=.006+.008*iR.w*iR.w;
    vec3 E=normalize(uCam-p); vec3 s=normalize(cross(vec3(0.,1.,0.),E)); vec3 u=cross(E,s);
    float W=max(rad, distance(p,uCam)*uPixW*.6);
    vec3 q=p+(s*position.x+u*position.y)*W; vQ=position.xy; vP=q+vec3(0.,W,0.); vD=distance(p,uCam);
    gl_Position=projectionMatrix*viewMatrix*vec4(vP,1.);
    vA=.92*min(1.,rad*rad/(W*W))*through(vD)*smoothstep(1.,.7,uWet*0.+iS.z*0.);
    vCol=(airLight(p,.4)*.55+vec3(.04,.05,.07))*vec3(.82,.87,.95);
  }`, `void main(){ if(behind()) discard; float r=length(vQ); float a=vA*smoothstep(1.,.7,r); if(a<.003) discard; O=vec4(vCol*(.65+.5*max(vQ.y,0.))*a, a); }`);

  // straw, chaff and torn leaves
  const straw = system(8500, 55, `void main(){
    if(iS.x>uAmt){ hide(); return; }
    vec3 L=vec3(34.,12.,34.); float k=.72+.42*iR.w;
    float yy=iR.y*iR.y*L.y;
    vec3 p=vec3(iR.x*L.x+uAdv.x*k, yy, iR.z*L.z+uAdv.y*k);
    float tb=.25+min(uWSpd,60.)*.018;
    p+=vec3(sin(uT*(1.7+iS.y*2.)+iS.z*40.+p.z*.21), 0., cos(uT*(1.3+iS.w*2.)+iS.y*40.+p.x*.19))*tb;
    p.y=abs(mod(yy+sin(uT*(1.1+2.*iS.z)+iS.w*30.)*tb+uT*(iS.y-.42)*(.3+uInWall*2.4), L.y*2.)-L.y)+.02;
    p=boxed(p,L);
    vec3 v=vec3(uWind.x*k, (iS.y-.42)*(.3+uInWall*2.4), uWind.y*k);
    float spin=uT*(5.+14.*iS.w)+iS.y*60.;
    vec3 ax=normalize(vec3(cos(spin)*sin(iS.z*9.), sin(spin), cos(spin*.7+iS.y*5.))+1e-4);
    bool leaf=iS.z>.86;
    float len= leaf? .028+.03*iR.w : .035+.12*iR.w*iR.w; float wid= leaf? .014+.012*iS.y : .0017+.0030*iS.y;
    if(leaf) wid*=.35+.65*abs(sin(spin*1.3));
    vec3 h=ax*len*.5 + v*${SHUT.toFixed(6)}*.45;
    float c=streak(p-h, p+h, wid);
    float glint=.45+.9*abs(sin(spin*.9+1.));
    vA=c*smoothstep(.7,2.2,vD)*smoothstep(19.,11.,vD)*through(vD)*min(1.,.55*len/(length(h)*2.)+.45);
    vec3 alb= leaf? mix(vec3(.10,.15,.025), vec3(.34,.27,.04), iR.x) : mix(vec3(.50,.32,.085), vec3(.86,.64,.22), iR.x);
    vCol=alb*airLight(p,1.9)*glint;
  }`, STREAK);

  // grit: the earth itself going by
  const grit = system(9000, 66, `void main(){
    if(iS.x>uAmt){ hide(); return; }
    vec3 L=vec3(15.,7.,15.); float k=.8+.4*iR.w;
    vec3 p=vec3(iR.x*L.x+uAdv.x*k, 0., iR.z*L.z+uAdv.y*k);
    p+=vec3(sin(uT*4.1+iS.y*40.+p.z*.9), 0., cos(uT*3.3+iS.z*40.+p.x*.8))*.28;
    p.y=mod(iR.y*iR.y*L.y+sin(uT*(3.+4.*iS.z)+iS.w*30.)*.35+uT*(iS.y-.3)*2.2, L.y)+.02;
    p=boxed(p,L);
    vec3 v=vec3(uWind.x*k, (iS.y-.3)*2.2, uWind.y*k);
    float big=iS.w>.985? 3.2 : 1.;
    float rad=(.0022+.0060*iR.w*iR.w*iR.w)*big;
    float c=streak(p-v*${SHUT.toFixed(6)}*.75, p+vec3(rad,0.,0.), rad);
    vA=.88*c*smoothstep(.45,1.5,vD)*through(vD*.8);
    vCol=mix(vec3(.030,.018,.009), vec3(.17,.10,.042), iS.y*iS.y)*airLight(p,.7)*1.35;
  }`, STREAK);

  // the eye: gold motes hanging in the light
  const motes = system(2400, 77, `void main(){
    if(uAmt<=0.){ hide(); return; }
    float d=.8+iR.x*iR.x*17.; float a=iR.y*6.2832 - uT*(.10+.30/(1.+d*.35))*(.5+iS.x);
    float y=mod(iR.z*17.+uT*(.12+.55*iS.y), 17.)+.05;
    vec3 p=vec3(uCam.x+cos(a)*d, y, uCam.z+sin(a)*d) + vec3(sin(uT*.9+iS.z*30.), sin(uT*.7+iS.w*30.)*.6, cos(uT*.8+iS.y*30.))*.22;
    float tw=pow(max(sin(uT*(1.6+3.*iS.w)+iR.w*50.),0.),10.);
    float rad=.0028+.0042*iR.w*iR.w;
    float c=streak(p-vec3(rad*.6,0.,0.), p+vec3(rad*.6,0.,0.), rad);
    vA=uAmt*(.20+.80*tw)*c*smoothstep(.5,1.3,vD)*smoothstep(0.,1.5,y)*smoothstep(17.,12.,y);
    vCol=vec3(1.5,1.02,.46)*(.45+2.6*tw) + BOLTCOL*boltE(p,40.)*4.;
  }`, `void main(){ if(behind()) discard; float a=vA*max(0.,1.-dot(vQ,vQ)*.8); if(a<.002) discard; O=vec4(vCol*a, a*.35); }`);

  // ...and loose pages and straw turning over very slowly
  const pages = system(84, 88, `void main(){
    if(uAmt<=0.){ hide(); return; }
    float d=2.2+iR.x*13.; float a=iR.y*6.2832 - uT*(.16+.2*iS.x)*(1.2-iR.x*.6);
    float y=mod(iR.z*15.+uT*(.16+.42*iS.y), 15.)+.4;
    vec3 c=vec3(uCam.x+cos(a)*d, y, uCam.z+sin(a)*d) + vec3(sin(uT*.8+iS.z*30.), sin(uT*.6+iS.w*30.)*.5, cos(uT*.7+iS.y*30.))*.45;
    float r1=uT*(.5+1.1*iS.z)+iS.w*30., r2=uT*(.4+.8*iS.w)+iS.z*30.;
    vec3 e1=vec3(cos(r1), sin(r1)*cos(r2), sin(r1)*sin(r2)), e2=normalize(cross(e1, vec3(.3,.8,.52)));
    bool paper=iR.w<.45;
    vec2 sz= paper? vec2(.075,.100)*(.7+.6*iS.x) : vec2(.10+.12*iS.x, .0045);
    float curl=paper? position.x*position.x*.35 : 0.;
    vec3 n=normalize(cross(e1,e2));
    vec3 p=c+e1*position.x*sz.x+e2*position.y*sz.y+n*curl*sz.x;
    vQ=position.xy; vP=p; vD=distance(p,uCam);
    gl_Position=projectionMatrix*viewMatrix*vec4(p,1.);
    if(dot(n,uCam-p)<0.) n=-n;
    float lit=.35+.65*abs(dot(n,normalize(vec3(-.3,.9,-.2))));
    vec3 alb=paper? vec3(.66,.62,.52) : vec3(.70,.50,.16);
    vCol=alb*(vec3(.26,.31,.46)*lit + vec3(.50,.32,.15)*max(dot(n,SUNH),0.)*smoothstep(0.,12.,y) + BOLTCOL*boltE(p,36.)*2.6);
    vA=uAmt*smoothstep(.4,2.,y)*smoothstep(15.4,12.,y)*(paper? 1.:.9);
  }`, `void main(){ if(behind()) discard; float a=vA; vec3 c=vCol; if(fract(vQ.y*5.5)<.16&&abs(vQ.x)<.72&&vA>0.) c*=.74; O=vec4(c*a, a); }`);

  // sparks off the line
  {
    const arcs = ctx.clock.B.arcs, per = 230, N = arcs.length * per, r = rng(99);
    const iP = new Float32Array(N * 4), iR = new Float32Array(N * 4);
    arcs.forEach((a, k) => { for (let i = 0; i < per; i++) { const j = k * per + i; iP.set([a.p[0], a.p[1], a.p[2], a.t + Math.pow(r(), 2.2) * .22], j * 4); iR.set([r(), r(), r(), r() * a.I], j * 4); } });
    const g = new THREE.InstancedBufferGeometry();
    g.setAttribute('position', quad.attributes.position);
    g.setAttribute('iP', new THREE.InstancedBufferAttribute(iP, 4)); g.setAttribute('iR', new THREE.InstancedBufferAttribute(iR, 4)); g.instanceCount = N;
    const u = Object.assign({}, G, { uPixW, tSolid, uAmt: { value: 0 }, uAccum: { value: 0 } });
    const m = new THREE.Mesh(g, mat(NOISE + COMMON + 'out vec3 vP;\n' + HEAD.replace('in vec4 iR, iS;', 'in vec4 iR, iP;') + `void main(){
      float d=uT-iP.w; float life=.35+1.05*iR.z*iR.z;
      if(d<0.||d>life){ hide(); return; }
      float th=iR.x*6.2832, ph=acos(iR.y*2.-1.);
      vec3 v0=vec3(sin(ph)*cos(th), cos(ph)*.8+.35, sin(ph)*sin(th))*(2.+13.*iR.w*iR.w);
      // each one catches the wind differently and tumbles, so the shower opens out
      vec3 w=vec3(uWind.x, 0., uWind.y)*(.10+.95*fract(iR.x*7.31)*fract(iR.y*3.17+.5));
      float drag=1.7; float e=(1.-exp(-drag*d))/drag;
      vec3 p=iP.xyz + v0*e + w*(d-e) + vec3(0.,-4.6*d*d,0.);
      p+=vec3(sin(d*19.+iR.y*60.), cos(d*23.+iR.x*60.), sin(d*17.+iR.z*60.))*d*d*(.6+min(uWSpd,80.)*.022);
      vec3 v=v0*exp(-drag*d)+w*(1.-exp(-drag*d))+vec3(0.,-9.2*d,0.);
      if(p.y<0.){ p.y=-p.y*.25; v.y=-v.y*.3; }
      float c=streak(p-v*.012, p, .0085);
      float k=1.-d/life;
      vA=c*k*through(vD*.5);
      vCol=mix(vec3(1.0,.22,.03), vec3(1.0,.78,.45), smoothstep(.25,.9,k))*(2.+26.*k*k) + vec3(.3,.8,1.)*18.*smoothstep(.12,0.,d);
    }`, NOISE + COMMON + FRAG_HEAD + `void main(){ if(behind()) discard; float a=vA*(1.-vQ.x*vQ.x); if(a<.002) discard; O=vec4(vCol*a, 0.); }`, u, OVER));
    m.frustumCulled = false; m.renderOrder = 20; fx.add(m);
  }

  // how much hail is lying: it only ever gathers
  const K = ctx.clock.B.track, HZ = ctx.clock.B.hz, lying = new Float32Array(K.hail.length);
  { let a = 0; for (let i = 0; i < lying.length; i++) { a = Math.min(1, a + K.hail[i] / HZ / 5.5); if (K.inWall[i] > .6) a = Math.max(.35, a - .08 / HZ); lying[i] = a; } }

  function update(t, s, camera) {
    uPixW.value = 2 * Math.tan(camera.fov * Math.PI / 360) / ctx.H;
    straw.uAmt.value = clamp(Math.max(smooth(6, 34, s.wspd) * .55, s.dust * .95) * (1 - s.inEye) * (1 - .85 * smooth(31.8, 34.5, t)) + .012);
    grit.uAmt.value = clamp(Math.max(s.dust, smooth(24, 55, s.wspd) * .4) * (1 - s.inEye));
    motes.uAmt.value = s.inEye;
    pages.uAmt.value = s.inEye;
    settled.uAccum.value = lying[Math.min(lying.length - 1, Math.round(t * HZ))];
  }
  return { fx, update };
}
