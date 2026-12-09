// the things that stand and the things that fly are built from boxes and struts; this builds them and gives them surfaces
import * as THREE from 'three';
import { mat } from './lib.js';
import { solidMat, G } from './common.js';

export const M = { PAINT: 0, SHINGLE: 1, METAL: 2, GLASS: 3, BARN: 4, TRIM: 5, DOOR: 6, DECK: 7, LAMP: 8, STRAW: 9, WOOD: 10, BARK: 11, BRICK: 12, GALV: 13, ALU: 14, RUBBER: 15, BRASS: 16, FLAT: 17 };

const _v = new THREE.Vector3(), _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _e = new THREE.Euler(), _one = new THREE.Vector3(1, 1, 1);
const unitBox = new THREE.BoxGeometry(1, 1, 1).toNonIndexed();

export class Kit {
  constructor() { this.p = []; this.n = []; this.c = []; this.m = []; this.o = []; this.d = []; }
  add(geo, matrix, color, matId, dim) {
    const g = geo.index ? geo.toNonIndexed() : geo, pos = g.attributes.position, nor = g.attributes.normal;
    const nm = new THREE.Matrix3().getNormalMatrix(matrix);
    for (let i = 0; i < pos.count; i++) {
      _v.fromBufferAttribute(pos, i);
      this.o.push(_v.x * (g === unitBox ? dim[0] : 1), _v.y * (g === unitBox ? dim[1] : 1), _v.z * (g === unitBox ? dim[2] : 1));
      _v.applyMatrix4(matrix); this.p.push(_v.x, _v.y, _v.z);
      _v.fromBufferAttribute(nor, i).applyMatrix3(nm).normalize(); this.n.push(_v.x, _v.y, _v.z);
      this.c.push(color[0], color[1], color[2]); this.m.push(matId); this.d.push(dim[0], dim[1], dim[2]);
    }
    return this;
  }
  /** a box w,h,d centred at x,y,z, turned by Euler angles rx,ry,rz */
  box(x, y, z, w, h, d, color, matId, rx = 0, ry = 0, rz = 0) {
    _m.compose(new THREE.Vector3(x, y, z), _q.setFromEuler(_e.set(rx, ry, rz)), new THREE.Vector3(w, h, d));
    return this.add(unitBox, _m, color, matId, [w, h, d]);
  }
  /** a round bar from a to b */
  strut(a, b, r0, color, matId, r1 = r0, seg = 6) {
    const A = new THREE.Vector3(...a), B = new THREE.Vector3(...b), d = B.clone().sub(A), L = d.length();
    const g = new THREE.CylinderGeometry(r1, r0, L, seg, 1, false);
    _q.setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize());
    _m.compose(A.add(B).multiplyScalar(.5), _q, _one);
    return this.add(g, _m, color, matId, [r0 * 2, L, r0 * 2]);
  }
  shape(geo, x, y, z, color, matId, rx = 0, ry = 0, rz = 0, dim = [1, 1, 1]) {
    _m.compose(new THREE.Vector3(x, y, z), _q.setFromEuler(_e.set(rx, ry, rz)), _one);
    return this.add(geo, _m, color, matId, dim);
  }
  build() {
    const g = new THREE.BufferGeometry();
    const f = (a, n) => new THREE.Float32BufferAttribute(a, n);
    g.setAttribute('position', f(this.p, 3)); g.setAttribute('normal', f(this.n, 3)); g.setAttribute('aCol', f(this.c, 3));
    g.setAttribute('aMat', f(this.m, 1)); g.setAttribute('aObj', f(this.o, 3)); g.setAttribute('aDim', f(this.d, 3));
    g.computeBoundingSphere();
    return g;
  }
}

export const SURF = /* glsl */`
uniform float uLamp;
void surface(int m, vec3 q, vec3 d, inout vec3 alb, inout vec3 N, inout float rough, inout float f0, inout float thin, inout float ao, inout vec3 emit){
  bool lx=d.x>=d.y&&d.x>=d.z, ly=!lx&&d.y>=d.z;
  float u=lx? q.x : ly? q.y : q.z;                 // along the longest side
  float v=lx? q.y+q.z : ly? q.x+q.z : q.x+q.y;     // across it
  float far=smoothstep(14.,70.,distance(uCam,vP));
  float g=mix(vnI(vec2(u*2.1+7., v*34.)), .5, far), g2=mix(vnI(vec2(u*8.3, v*10.7+3.)), .5, far*.7), g3=vnI(vec2(u*1.3+31., v*2.9));
  if(m==0||m==5){ float peel=smoothstep(.60,.74,g3*.62+g2*.38); alb*=.90+.20*g;
    alb=mix(alb, vec3(.22,.155,.105)*(.7+.6*g), peel*(m==0?.62:.28)); rough=.62; }
  else if(m==1){ float row=fract(v*5.3+g3*.4); alb*=(.70+.60*g2)*(.72+.40*smoothstep(0.,.22,row)); rough=.72; f0=.035; }
  else if(m==2){ float k=(lx?q.z:q.x)*62.; vec3 ax=normalize(cross(N, abs(N.y)<.9?vec3(0.,1.,0.):vec3(1.,0.,0.))); N=normalize(N+ax*cos(k)*.42*(1.-far));
    float rust=smoothstep(.52,.76,g3*.7+g2*.3); alb=mix(alb*(.85+.3*g), vec3(.24,.10,.045)*(.7+.7*g2), rust); rough=mix(.30,.8,rust); f0=mix(.52,.05,rust); }
  else if(m==3){ rough=.025; f0=.10; }
  else if(m==4){ alb*=.70+.60*g; alb=mix(alb, vec3(.20,.14,.095)*(.7+.6*g2), smoothstep(.58,.76,g3*.65+g2*.35)*.62); rough=.70; }
  else if(m==6){ alb*=.86+.26*g; rough=.40; f0=.045;
    vec2 pn=vec2(abs(q.x)-.245, mod(q.y+1.04,.69)-.345); float e=max(abs(pn.x)-.15, abs(pn.y)-.23);
    float bev=smoothstep(.030,.0,abs(e)); alb*=1.-.45*bev*step(0.,e+.012); alb*=1.+.7*bev*step(e+.012,0.);
    alb=mix(alb, vec3(.22,.16,.11), smoothstep(.70,.80,g3*.6+g2*.4)*.7); }
  else if(m==7||m==10){ alb*=.62+.76*g; alb*=.85+.3*g3; rough=.82; }
  else if(m==8){ emit=vec3(1.0,.50,.16)*2.1*uLamp*(.85+.3*g3); alb*=.1; rough=.05; f0=.08; }
  else if(m==9){ alb*=.55+.90*mix(vnI(vec2(u*17.,v*70.)),.5,far); thin=.45; rough=.9; }
  else if(m==11){ alb*=.50+1.0*mix(vnI(vec2(v*19.,u*2.6)),.5,far); rough=.92; }
  else if(m==12){ vec2 b=vec2((q.x+q.z)/.23, q.y/.085); b.x+=mod(floor(b.y),2.)*.5; vec2 f=abs(fract(b)-.5);
    float mortar=max(smoothstep(.43,.47,f.x),smoothstep(.36,.43,f.y))*(1.-far); alb*=.72+.56*ihash(ivec2(floor(b))); alb=mix(alb,vec3(.34,.29,.23),mortar); rough=.9; }
  else if(m==13){ alb*=.78+.40*g3; alb=mix(alb,vec3(.20,.11,.06),smoothstep(.66,.8,g2)*.5); rough=.42; f0=.36; }
  else if(m==14){ rough=.24; f0=.55; alb*=.95+.1*g; }
  else if(m==15){ rough=.58; f0=.035; alb*=.8+.4*g2; }
  else if(m==16){ rough=.25; f0=.7; }
}
`;

const VERT = /* glsl */`
in vec3 position, normal, aCol, aObj, aDim; in float aMat;
out vec3 vCol, vObj, vDim; flat out int vMat;
void main(){ vec4 w=modelMatrix*vec4(position,1.); vP=w.xyz; vN=mat3(modelMatrix)*normal;
  vCol=aCol; vObj=aObj; vDim=aDim; vMat=int(aMat+.5); gl_Position=projectionMatrix*viewMatrix*w; }`;

export const SOLID_FRAG = /* glsl */`
in vec3 vCol, vObj, vDim; flat in int vMat;
${SURF}
void main(){
  vec3 N=normalize(vN); vec3 alb=vCol, emit=vec3(0.); float rough=.8, f0=.03, thin=0., ao=1.;
  surface(vMat, vObj, vDim, alb, N, rough, f0, thin, ao, emit);
  ao*=.55+.45*smoothstep(0.,1.3,vP.y);
  O=vec4(shade(vP,N,alb,rough,f0,thin,ao)+emit, distance(uCam,vP));
}`;

export const lamp = { value: 1 };
let _solid = null, _depth = null;
export function solidKit() { return _solid || (_solid = solidMat(VERT, SOLID_FRAG, { uLamp: lamp }, { side: THREE.DoubleSide })); }
export function depthKit() {
  return _depth || (_depth = mat(`in vec3 position; void main(){ gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }`,
    `layout(location=0) out vec4 O; void main(){ O=vec4(1.); }`, {}, { side: THREE.DoubleSide }));
}
/** a mesh of one kit that casts the low sun's shadow */
export function kitMesh(kit, shadow = true) {
  const m = new THREE.Mesh(kit.build(), solidKit());
  if (shadow) m.userData.shadow = depthKit();
  return m;
}
export { G };
