// the standing crop and the verge: tufts of stalks that answer the wind, ripple with the gusts and lie down behind the funnel
import * as THREE from 'three';
import { rng } from './lib.js';
import { solidMat } from './common.js';

const WINDG = /* glsl */`
// the same wind the clock uses at the eye, anywhere on the ground
vec2 windAt(vec2 p){
  vec2 rr=p-uC; float r=length(rr)+1e-3;
  float vt=82.*(r<98.? r/98. : pow(98./r,1.15)); if(r<66.) vt*=pow(r/66.,3.); vt*=.2+.8*smoothstep(285.,122.,r);
  vec2 tg=vec2(rr.y,-rr.x)/r;
  float inflow=.48*vt*smoothstep(55.,100.,r)+13.*exp(-pow((r-330.)/300.,2.))*smoothstep(60.,160.,r);
  return tg*vt - rr/r*inflow + vec2(1.6,-2.4*(1.-smoothstep(32.,36.,uT))+2.*smoothstep(32.,36.,uT));
}`;

const VERT = /* glsl */`
in vec3 position;        // x: across (-1..1), y: height 0..1, z: which part (0 stem, 1 head, 2 leaf, 3 awn)
in vec4 aS;              // which stalk of the tuft: offset x, offset z, height, phase
in vec4 iP;              // root x, root z, height, kind (0 wheat, 1 verge grass)
in vec4 iR;
out float vH; flat out int vPart; out vec3 vAlb;
${WINDG}
void main(){
  float part=position.z; float h=position.y;
  int kind=int(iP.w+.5);
  vec2 root=iP.xy+aS.xy*(kind==1? .55:1.);
  float dist=distance(vec3(root.x,.5,root.y),uCam);
  float L=iP.z*(.82+.36*aS.z);
  float ph=aS.w*6.2832+iR.x*40.;
  vec2 w=windAt(root);
  float sp=length(w);
  vec2 wd=w/max(sp,1e-3);
  // gust fronts running over the field with the wind
  vec2 q=vec2(dot(root-uAdv*.55,wd), dot(root-uAdv*.55,vec2(-wd.y,wd.x)));
  float gust=textureLod(uN2,q/vec2(47.,29.),2.).r*.65+textureLod(uN2,q/vec2(13.,8.)+.4,1.).g*.35;
  float push=sp*(.30+1.45*smoothstep(.30,.72,gust));
  float th=1.42*(1.-exp(-push*push/(kind==1? 700.:520.)))+push*.0035;
  float sh=min(sp/45.,1.);
  float f=uT*(7.5+6.*iR.y)*(1.+1.2*sh)+ph;
  th+=(sin(f)*.55+sin(f*1.73+2.)*.35)*(.045+.20*sh)*min(1.,sp/6.)+sin(uT*1.4+ph)*.035;
  vec2 dir=wd + vec2(-wd.y,wd.x)*(sin(f*.61+iR.z*9.)*.30*sh+(iR.z-.5)*.45*(1.-sh));
  // each stalk also leans its own way
  vec2 own=vec2(cos(ph),sin(ph))*(.10+.22*aS.z);
  // where it has already been over, most of the crop lies flat
  float fl=swath(root);
  if(fl>0.){
    float side=root.x<pathX(root.y)?1.:-1.; float an=.55*side+(textureLod(uN2,root/317.,0.).r-.5)*1.7+(iR.w-.5)*.75;
    float k=fl*step(.10,iR.y)*(.78+.22*iR.w);
    dir=mix(dir,vec2(cos(an),sin(an)),k); th=mix(th,1.50+.03*sin(f),k*.97); own*=1.-k;
  }
  vec2 lean=normalize(dir+1e-4)*th + own*(part==1.? 1.25:1.);
  float lm=length(lean); vec2 ld=lean/max(lm,1e-4); lm=min(lm,1.53);
  // the stalk bends most near the top
  float hh=part==2.? h*.62 : h;
  float a=lm*(.35+.65*hh); float s=L*hh;
  vec3 p=vec3(root.x+ld.x*sin(a)*s, cos(a)*s + .004, root.y+ld.y*sin(a)*s);
  if(part==2.){ // a dry leaf hanging off the stem
    float u=position.y; vec2 o=vec2(cos(ph*2.3),sin(ph*2.3));
    p.xz+=(o*.55+ld*sh*1.6)*u*u*L*.34; p.y+= u*L*.10-u*u*u*L*.20*(1.-sh) + sin(f*1.4+u*4.)*.03*sh*u; }
  vec3 tang=normalize(vec3(ld.x*sin(a+.2), cos(a+.2), ld.y*sin(a+.2)));
  vec3 E=uCam-p; vec3 sd=normalize(cross(tang,E)+1e-5);
  float grow=1.+max(dist-6.,0.)*.052;
  float wdt;
  if(part==0.) wdt=.0036*(1.-h*.45);
  else if(part==1.){ float u=clamp((h-.80)/.20,0.,1.); wdt=.0035+.0135*sin(3.14159*pow(u,.8))*(1.+.22*sin(u*38.)); }
  else if(part==2.) wdt=.0085*(1.-position.y*.95);
  else wdt=.0012;
  if(kind==1){ wdt= part==1.? .0014 : wdt*1.15; }
  wdt*=grow;
  p+=sd*position.x*wdt;
  if(part==3.){ float u=clamp((h-.9)/.24,0.,1.); p+=sd*sign(position.x+ .001)*u*.034*(1.+max(dist-6.,0.)*.02); }
  vP=p;
  vec3 face=normalize(cross(sd,tang)); vN=normalize(face*(dot(face,E)<0.?-1.:1.)+sd*position.x*.8+vec3(0.,.35,0.));
  vH=h; vPart=int(part+.5);
  float t=iR.x*.55+aS.z*.45;
  vec3 gold=mix(vec3(.335,.188,.040), vec3(.80,.555,.165), t);
  gold*=.80+.40*textureLod(uN2,root/47.,0.).r;
  if(kind==1) gold=mix(vec3(.085,.115,.022), vec3(.40,.34,.085), t*t+iR.y*.18);
  vAlb=gold*(part==1.? vec3(1.08,1.0,.9):vec3(1.));
  gl_Position=projectionMatrix*viewMatrix*vec4(p,1.);
  if(dist<.55) gl_Position=vec4(2.,2.,2.,1.);
}`;

const FRAG = /* glsl */`
in float vH; flat in int vPart; in vec3 vAlb;
void main(){
  vec3 N=normalize(vN);
  float ao=.20+.80*smoothstep(0.,.78,vH);
  vec3 alb=vAlb*(vPart==0? .55+.55*vH : 1.);
  float mud=smoothstep(0.,.72,min(uDust,1.));
  alb=mix(alb, vec3(1.30,.90,.42)*dot(alb,vec3(.30,.58,.12)), mud*.75);
  if(vPart==1) alb*=.82+.36*step(.5,fract(vH*47.));
  vec3 c=shade(vP,N,alb*(.55+.45*ao),.62,.025,vPart==3? 1.2:.80,ao);
  // the crop shades itself near the ground
  c*=.42+.58*smoothstep(-.05,.62,vH);
  O=vec4(c, distance(uCam,vP));
}`;

/** a tuft: n stalks, each with stem, head, awns and (some) a leaf */
function tuft(n, segs, leaf, awns, r) {
  const P = [], S = [];
  const quadStrip = (part, hs, st) => {
    for (let i = 0; i < hs.length - 1; i++) {
      const a = hs[i], b = hs[i + 1];
      for (const [x, y] of [[-1, a], [1, a], [1, b], [-1, a], [1, b], [-1, b]]) { P.push(x, y, part); S.push(...st); }
    }
  };
  for (let k = 0; k < n; k++) {
    const a = k / n * 6.2832 + r() * 2, d = n > 1 ? .05 + r() * .09 : 0;
    const st = [Math.cos(a) * d, Math.sin(a) * d, r(), r()];
    const stem = []; for (let i = 0; i <= segs; i++) stem.push(.815 * i / segs);
    quadStrip(0, stem, st);
    quadStrip(1, segs > 2 ? [.80, .835, .875, .915, .955, 1.0] : [.80, .88, .95, 1.0], st);
    if (awns) for (const s of [-1, 0, 1]) { for (const [x, y] of [[s - .15, .93], [s + .15, .93], [s * 1.05, 1.14 - Math.abs(s) * .03]]) { P.push(x * .55 + .0001, y, 3); S.push(...st); } }
    if (leaf && k < leaf) quadStrip(2, [0.02, .3, .62, 1.0], [st[0], st[1], st[2], (st[3] + .37) % 1]);
  }
  return [new Float32Array(P), new Float32Array(S)];
}

export async function make() {
  const root = new THREE.Group();
  const build = (rMin, rMax, power, count, geoArgs, seed) => {
    const r = rng(seed);
    const list = [];
    while (list.length < count) {
      const u = r(), d = rMin + (rMax - rMin) * Math.pow(u, power), a = r() * 6.2832;
      const x = Math.cos(a) * d, z = Math.sin(a) * d, ux = x + .4;
      const edge = Math.sin(z * .41) * .22 + Math.sin(z * 1.37 + x) * .16;
      let kind = 0, h;
      const au = Math.abs(ux + edge);
      if (au < 3.05) {
        if (au < .55 && r() < .55) { kind = 1; h = .035 + r() * r() * .10; }           // the crown of the road
        else if (au > 2.75 && r() < .5) { kind = 1; h = .08 + r() * .16; } else continue;
      } else if (au < 4.9 + Math.sin(z * .73) * .35) { kind = 1; h = .13 + r() * r() * .36; }
      else h = .78 + (r() - .5) * .16 + Math.sin(x * .31 + z * .17) * .05;
      // nothing grows through the house, the barn, the tank or under your boots
      if (Math.hypot(x + 25, z + 50) < 8.5 || Math.hypot(x - 47, z + 84) < 11 || Math.hypot(x - 17.9, z + 34.5) < 1.5) continue;
      list.push([d, x, z, h, kind, r(), r(), r(), r()]);
    }
    list.sort((a, b) => a[0] - b[0]);       // near first, so what hides is not shaded
    const iP = new Float32Array(count * 4), iR = new Float32Array(count * 4);
    list.forEach((q, i) => { iP.set([q[1], q[2], q[3], q[4]], i * 4); iR.set([q[5], q[6], q[7], q[8]], i * 4); });
    const [P, S] = tuft(...geoArgs, rng(seed + 1));
    const g = new THREE.InstancedBufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(P, 3));
    g.setAttribute('aS', new THREE.BufferAttribute(S, 4));
    g.setAttribute('iP', new THREE.InstancedBufferAttribute(iP, 4));
    g.setAttribute('iR', new THREE.InstancedBufferAttribute(iR, 4));
    g.instanceCount = count;
    const m = new THREE.Mesh(g, solidMat(VERT, FRAG, {}, { side: THREE.DoubleSide }));
    m.frustumCulled = false;
    root.add(m);
    return m;
  };
  build(.5, 17, .62, 15000, [5, 4, 1, true], 71);
  build(16, 44, .66, 34000, [3, 3, 0, false], 83);
  build(43, 108, .70, 46000, [2, 2, 0, false], 97);
  return { solid: root };
}
