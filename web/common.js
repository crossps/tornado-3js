// shared uniforms and the GLSL every material speaks: sun, sky ambient, funnel shape, lightning, shadows
import * as THREE from 'three';
import { mat, NOISE } from './lib.js';

export const SUN = new THREE.Vector3(-.873, .148, -.464).normalize();

const V2 = () => ({ value: new THREE.Vector2() });
const F = (v = 0) => ({ value: v });
export const G = {
  uN3: { value: null }, uN2: { value: null }, uShadow: { value: null }, uShadowM: { value: new THREE.Matrix4() },
  uT: F(), uRs: F(1), uSpin: F(), uRise: F(), uSun: F(1), uInWall: F(), uInEye: F(), uDust: F(), uLeanK: F(1), uWSpd: F(), uRain: F(),
  uWet: F(), uRainbow: F(), uRope: F(), uHail: F(),
  uC: V2(), uAdv: V2(), uWind: V2(),
  uCam: { value: new THREE.Vector3() },
  uBA: { value: [new THREE.Vector3(), new THREE.Vector3()] }, uBB: { value: [new THREE.Vector3(0, 1, 0), new THREE.Vector3(0, 1, 0)] },
  uBI: { value: [0, 0] },
  uArc: { value: [new THREE.Vector4(), new THREE.Vector4(), new THREE.Vector4()] },
};

export const COMMON = /* glsl */`
uniform sampler3D uN3; uniform sampler2D uN2;
uniform float uT, uRs, uSpin, uRise, uSun, uInWall, uInEye, uDust, uLeanK, uWSpd, uRain, uWet, uRainbow, uRope, uHail;
uniform vec2 uC, uAdv, uWind;
uniform vec3 uCam;
uniform vec3 uBA[2]; uniform vec3 uBB[2]; uniform float uBI[2];
uniform vec4 uArc[3];
uniform sampler2D uShadow; uniform mat4 uShadowM;
const vec3 SUND = vec3(-.87307,.14802,-.46404);
const vec3 SUNH = vec3(-.88288,0.,-.46960);
const vec3 SUNCOL = vec3(1.0,.585,.265)*6.6;
const vec3 BOLTCOL = vec3(.60,.70,1.0);
const vec3 ARCCOL = vec3(.22,.80,1.0);
const vec3 DUSTAMB = vec3(.17,.118,.072);
const float ROADX = -.4;

float Rf(float h){ float a=(h-105.)/95., b=max(0.,(h-420.)/150.); return 103.-26.*exp(-a*a)+104.*pow(max(h,0.)/450.,2.3)+270.*b*b; }
float Ri(float h){ return 57.+70.*pow(max(h/560.,0.),1.35); }
vec2 axisAt(float h){ float k=h/560.;
  return uC + vec2(86.,-70.)*k*k*uLeanK + vec2(sin(h*.0115+uT*.72), cos(h*.0093+uT*.55))*11.*uLeanK*smoothstep(15.,300.,h); }
float pathX(float z){ return 5.+z*(z<0.?.066:.052); }
// where the tornado has already been over the crop
float swath(vec2 p){ float d=abs(p.x-pathX(p.y)) + (textureLod(uN2,p/83.,0.).g-.5)*58.;
  return smoothstep(108.,56.,d)*smoothstep(-25.,45.,uC.y-p.y)*smoothstep(.22,.6,textureLod(uN2,p/29.+.37,0.).r+.28); }

float funnelShadow(vec3 p){
  vec2 o=p.xz-axisAt(clamp(p.y+25.,40.,300.)), d=SUNH.xz; float tc=max(-dot(o,d),0.);
  float r=length(o+d*tc), h=p.y+tc*.1497; float R=Rf(clamp(h,0.,500.))*uRs;
  return 1.-.86*smoothstep(R*1.25,R*.62,r)*(1.-smoothstep(480.,580.,h));
}
vec3 skyAmb(vec3 N){
  float s=max(dot(N,SUNH),0.);
  vec3 side=mix(vec3(.175,.210,.290), vec3(.90,.50,.22), s*s);
  return N.y>0. ? mix(side, vec3(.185,.245,.385), N.y) : mix(side, vec3(.215,.140,.062), -N.y);
}
float segDist(vec3 p, vec3 a, vec3 b){ vec3 ab=b-a; float k=clamp(dot(p-a,ab)/max(dot(ab,ab),1e-4),0.,1.); return length(p-a-ab*k); }
float boltE(vec3 p, float R){ float e=0.; for(int i=0;i<2;i++){ if(uBI[i]<=0.) continue; float d=segDist(p,uBA[i],uBB[i]); e+=uBI[i]/(1.+d*d/(R*R)); } return e; }
vec3 arcLight(vec3 p){ vec3 s=vec3(0.); for(int i=0;i<3;i++){ if(uArc[i].w<=0.) continue; vec3 d=p-uArc[i].xyz; s+=ARCCOL*uArc[i].w/(1.+dot(d,d)/20.); } return s; }
// what the same flash looks like thrown across the ground: a hard blue-white
vec3 arcWhite(vec3 p){ float s=0.; for(int i=0;i<3;i++){ if(uArc[i].w<=0.) continue; vec3 d=p-uArc[i].xyz; s+=uArc[i].w/(1.+dot(d,d)/20.); } return vec3(.52,.70,1.0)*s; }

float shadowAt(vec3 p){
  vec4 q=uShadowM*vec4(p,1.); vec3 s=q.xyz/q.w*.5+.5;
  if(s.x<0.||s.x>1.||s.y<0.||s.y>1.||s.z>1.) return 1.;
  vec2 px=1./vec2(textureSize(uShadow,0)); float v=0.;
  for(int i=0;i<4;i++){ vec2 o=vec2(float(i&1),float(i>>1))-.5;
    v+=smoothstep(-.0007,.0001, textureLod(uShadow,s.xy+o*px*1.6,0.).r-s.z+.0006); }
  return v*.25;
}
float hg(float c, float g){ float g2=g*g; return (1.-g2)/pow(1.+g2-2.*g*c,1.5)*.0796; }
`;

/** lighting for everything solid. alpha of the output is the distance to the eye, for the storm to stop at */
export const SOLID = /* glsl */`
vec3 shade(vec3 P, vec3 N, vec3 alb, float rough, float f0, float thin, float ao){
  vec3 V=normalize(uCam-P);
  float vis=shadowAt(P)*funnelShadow(P)*uSun;
  float dk=min(uDust,1.);
  // plastered in flying earth, nothing stays green
  alb=mix(alb, vec3(1.28,.92,.46)*dot(alb,vec3(.30,.58,.12)), clamp((alb.g-alb.r*.92)*14.,0.,1.)*smoothstep(0.,.65,dk)*.85);
  if(dk>.001){ vec3 pa=P-vec3(uAdv.x,0.,uAdv.y)+SUND*32.;
    float shaft=smoothstep(.40,.68,textureLod(uN3,pa/vec3(120.,58.,58.),1.).r); vis*=mix(1.,.05+.6*shaft,dk); }
  float NoL=max(dot(N,SUND),0.);
  float back=(pow(max(dot(-V,SUND),0.),4.)*2.2+max(dot(-N,SUND),0.)*.55)*thin;
  vec3 amb=mix(skyAmb(N), DUSTAMB*(.85+.5*max(N.y,0.)), dk);
  amb=mix(amb, vec3(.12,.15,.23)+vec3(.55,.37,.21)*max(N.y,0.), uInEye);
  vec3 col=alb*(SUNCOL*vis*(NoL+back)*.318 + amb*ao);
  vec3 H=normalize(V+SUND); float sh=mix(260.,6.,rough);
  float Fr=f0+(1.-f0)*pow(1.-max(dot(V,H),0.),5.);
  col+=SUNCOL*vis*Fr*NoL*pow(max(dot(N,H),0.),sh)*(sh+8.)*.0398;
  vec3 R=reflect(-V,N);
  float Fe=f0+(1.-f0)*pow(1.-max(dot(N,V),0.),5.);
  col+=mix(skyAmb(R)*1.5+SUNCOL*vis*pow(max(dot(R,SUND),0.),30.)*.12, DUSTAMB, dk)*Fe*(1.-rough)*ao;
  float be=boltE(P,70.);
  if(be>0.){ vec3 L=normalize((uBA[0]+uBB[0])*.5-P); col+=alb*BOLTCOL*be*3.6*(.35+.65*max(dot(N,L),0.)); }
  for(int i=0;i<3;i++){ if(uArc[i].w<=0.) continue; vec3 d=uArc[i].xyz-P; float r2=dot(d,d);
    col+=(mix(alb,vec3(dot(alb,vec3(.30,.58,.12))),.7)+.03)*vec3(.52,.70,1.0)*uArc[i].w*22./(14.+r2*.22)*(.3+.7*max(dot(N,d*inversesqrt(r2+1e-3)),0.)); }
  return col;
}
`;

/** a solid material. vert must set vP (world position), vN and gl_Position; frag body must set O */
export function solidMat(vert, frag, uniforms = {}, opts = {}) {
  return mat(
    COMMON + `\nout vec3 vP; out vec3 vN;\n` + vert,
    NOISE + COMMON + SOLID + `\nin vec3 vP; in vec3 vN; layout(location=0) out vec4 O;\n` + frag,
    Object.assign({}, G, uniforms), opts);
}
