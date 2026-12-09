// what stands on the farm: the windpump, the power line, the fences, the cottonwoods, mailbox, chimney and the wind chime
import * as THREE from 'three';
import { clamp, smooth, lerp, rng, mat, NOISE } from './lib.js';
import { solidMat, G, COMMON, SOLID } from './common.js';
import { Kit, M, kitMesh, solidKit, depthKit, lamp, SURF } from './geo.js';

const V = (x, y, z) => new THREE.Vector3(x, y, z);
const WOOD = [.20, .125, .072], GALV = [.36, .37, .38], RUST = [.30, .15, .075];

// ease of something heavy going over from tf, with one small bounce
function fall(t, tf, T = 1.15) {
  if (t <= tf) return 0;
  const u = (t - tf) / T;
  if (u < 1) return u * u * (.35 + .65 * u);
  const w = u - 1;
  return 1 - .10 * Math.abs(Math.sin(w * 7.5)) * Math.exp(-w * 4.5);
}

export async function make(ctx) {
  const { clock } = ctx, B = clock.B, K = B.track;
  const root = new THREE.Group();
  const uPixW = { value: .001 };
  const R = rng(91);

  // when the funnel's core comes within d metres of a spot
  const arrive = (x, z, d) => { for (let i = 0; i < K.cx.length; i++) if (Math.hypot(K.cx[i] - x, K.cz[i] - z) < d) return i / B.hz; return 99; };
  // the way the wind is going at a spot at time t
  const blowAt = (x, z, t) => {
    const cx = clock.v('cx', t), cz = clock.v('cz', t), rx = x - cx, rz = z - cz, r = Math.hypot(rx, rz) + 1e-4;
    const tx = rz / r, tz = -rx / r;
    const d = V(tx - .55 * rx / r, 0, tz - .55 * rz / r);
    return d.normalize();
  };

  // ------------------------------------------------------------ the windpump
  const pump = new THREE.Group(); pump.position.fromArray(B.farm.pump); root.add(pump);
  const tower = new THREE.Group(); pump.add(tower);
  {
    const k = new Kit(), H = 9.6, at = (sx, sz, h) => [sx * lerp(1.45, .26, h / H), h, sz * lerp(1.45, .26, h / H)];
    const corners = [[-1, -1], [1, -1], [1, 1], [-1, 1]];
    for (const [sx, sz] of corners) k.strut(at(sx, sz, 0), at(sx, sz, H), .055, GALV, M.GALV, .045);
    const lv = [.15, 2.5, 4.9, 7.2, 9.0];
    for (let i = 0; i < lv.length; i++) for (let c = 0; c < 4; c++) {
      const a = corners[c], b = corners[(c + 1) % 4];
      k.strut(at(a[0], a[1], lv[i]), at(b[0], b[1], lv[i]), .028, GALV, M.GALV);
      if (i < lv.length - 1) { k.strut(at(a[0], a[1], lv[i]), at(b[0], b[1], lv[i + 1]), .014, RUST, M.GALV); k.strut(at(b[0], b[1], lv[i]), at(a[0], a[1], lv[i + 1]), .014, RUST, M.GALV); }
    }
    k.strut([0, 0, 0], [0, 9.8, 0], .022, RUST, M.GALV);
    for (let i = 0; i < 5; i++) k.box(0, 8.92, -.62 + i * .31, 1.5, .05, .27, WOOD, M.WOOD);
    k.box(0, 9.82, 0, .34, .36, .55, [.28, .27, .26], M.GALV);
    for (let i = 0; i < 22; i++) k.box(-.02, .5 + i * .38, lerp(1.45, .26, (.5 + i * .38) / H) + .06, .42, .03, .03, GALV, M.GALV);
    // stock tank at its foot
    k.shape(new THREE.CylinderGeometry(1.25, 1.25, .68, 28, 1, true), 2.4, .34, .5, [.34, .35, .36], M.METAL, 0, 0, 0, [1, 3, 1]);
    tower.add(kitMesh(k));
  }
  const head = new THREE.Group(); head.position.set(0, 9.95, 0); tower.add(head);
  const wheel = new THREE.Group(); wheel.position.set(0, 0, .52); head.add(wheel);
  {
    const k = new Kit();
    for (const rr of [1.62, 1.05, .46]) k.shape(new THREE.TorusGeometry(rr, .017, 5, 48), 0, 0, rr > 1.5 ? 0 : .02, GALV, M.GALV);
    for (let i = 0; i < 6; i++) { const a = i / 6 * 6.2832; k.strut([0, 0, .03], [Math.cos(a) * 1.66, Math.sin(a) * 1.66, 0], .016, GALV, M.GALV); }
    for (let i = 0; i < 20; i++) {
      const a = (i + .5) / 20 * 6.2832;
      const g = new THREE.PlaneGeometry(1, 1, 1, 1);
      const p = g.attributes.position;
      // a tapered sail, set at a pitch to the wind
      p.setXYZ(0, .55, .062, .05); p.setXYZ(1, 1.66, .20, .12); p.setXYZ(2, .55, -.062, -.05); p.setXYZ(3, 1.66, -.20, -.12);
      g.computeVertexNormals();
      k.shape(g, 0, 0, 0, i % 5 === 0 ? [.44, .20, .12] : [.50, .51, .50], M.GALV, 0, 0, a, [1.1, .3, .02]);
    }
    k.shape(new THREE.CylinderGeometry(.13, .13, .22, 12), 0, 0, 0, RUST, M.GALV, Math.PI / 2);
    wheel.add(kitMesh(k));
  }
  const tail = new THREE.Group(); head.add(tail);
  {
    const k = new Kit();
    k.strut([0, .04, -.25], [0, .1, -2.1], .028, GALV, M.GALV); k.strut([0, -.12, -.25], [0, -.2, -1.9], .016, GALV, M.GALV);
    k.box(0, -.04, -2.45, .035, .92, 1.15, [.62, .60, .55], M.GALV);
    k.box(0, -.04, -2.98, .045, .94, .16, [.44, .06, .035], M.PAINT);
    k.box(.022, -.04, -2.38, .006, .24, .72, [.44, .06, .035], M.PAINT);
    k.box(-.022, -.04, -2.38, .006, .24, .72, [.44, .06, .035], M.PAINT);
    tail.add(kitMesh(k));
  }
  // how far the wheel has turned: it answers the wind a little late
  const wheelA = new Float32Array(K.cx.length);
  { let a = 0, w = 1.2; for (let i = 0; i < wheelA.length; i++) { const t = i / B.hz; const want = t < B.farm.tpump ? Math.min(.9 + .52 * K.wspd[i], 13) : 0; w += (want - w) / B.hz / 1.1; a += w / B.hz; wheelA[i] = a; } }

  // ------------------------------------------------------------ the power line
  const poles = B.poles.map((p, i) => {
    const g = new THREE.Group(); g.position.set(p.x, 0, p.z); root.add(g);
    const k = new Kit();
    k.strut([0, 0, 0], [.02 * (p.stay - .5), 9.5, 0], .17, WOOD, M.WOOD, .11, 9);
    k.box(0, 8.95, .13, 2.25, .12, .10, WOOD, M.WOOD);
    for (const x of [-.98, -.45, .45, .98]) { k.strut([x, 9.0, .13], [x, 9.16, .13], .014, GALV, M.GALV); k.shape(new THREE.CylinderGeometry(.045, .06, .09, 8), x, 9.17, .13, [.10, .30, .30], M.GLASS); }
    k.strut([-.6, 8.9, .13], [0, 8.4, .12], .016, GALV, M.GALV); k.strut([.6, 8.9, .13], [0, 8.4, .12], .016, GALV, M.GALV);
    if (i % 3 === 0) { k.shape(new THREE.CylinderGeometry(.27, .27, .7, 14), .34, 7.75, 0, [.24, .26, .27], M.GALV); k.strut([.34, 8.1, 0], [.45, 8.95, .1], .012, GALV, M.GALV); }
    const m = kitMesh(k); g.add(m);
    const d = V(Math.cos(p.az), 0, -Math.sin(p.az));
    const lean = p.stay < .22 ? p.lean * .55 : p.lean;
    return { g, p, axis: V(0, 1, 0).cross(d).normalize(), lean: Math.min(lean, 1.5), q: new THREE.Quaternion(), rest: (p.stay - .5) * .035 };
  });
  poles.sort((a, b) => a.p.z - b.p.z);

  // ------------------------------------------------------------ the fences
  const posts = [];
  for (const [x, side] of [[4.62, 1], [-5.55, -1]]) {
    for (let z = 42; z > -232; z -= 3.2) {
      if (side > 0 && Math.abs(z + 10.5) < 1.7) continue;   // the gap by the mailbox
      const jx = (R() - .5) * .14, h = 1.13 + (R() - .5) * .16;
      const near = arrive(x, z, 80 + R() * 20);
      const tf = R() < .82 ? near + R() * .5 : 99;
      posts.push({ x: x + jx, z: z + (R() - .5) * .25, h, side, tf, lean: .35 + R() * 1.2, rx: (R() - .5) * .09, rz: (R() - .5) * .12 });
    }
  }
  { // one post stays standing for the bird that comes back
    let best = null; for (const p of posts) if (p.side > 0 && (!best || Math.abs(p.z - 6.4) < Math.abs(best.z - 6.4))) best = p;
    Object.assign(best, { x: 3.15, z: 4.55, h: 1.13, tf: 99, lean: 0, rx: 0, rz: 0 });
  }
  const postGeo = (() => { const k = new Kit(); k.strut([0, -.05, 0], [0, 1.0, 0], .068, WOOD, M.WOOD, .054, 7); return k.build(); })();
  const postMesh = new THREE.InstancedMesh(postGeo, null, posts.length);
  {
    const V_ = `in vec3 position, normal, aCol, aObj, aDim; in float aMat; in mat4 instanceMatrix;
      out vec3 vCol, vObj, vDim; flat out int vMat;
      void main(){ mat4 M_=modelMatrix*instanceMatrix; vec4 w=M_*vec4(position,1.); vP=w.xyz; vN=mat3(M_)*normal;
        vCol=aCol; vObj=aObj; vDim=aDim; vMat=int(aMat+.5); gl_Position=projectionMatrix*viewMatrix*w; }`;
    postMesh.material = solidMat(V_, `in vec3 vCol, vObj, vDim; flat in int vMat; ${SURF}
      void main(){ vec3 N=normalize(vN), alb=vCol, emit=vec3(0.); float rough=.8,f0=.03,thin=0.,ao=1.;
        surface(vMat,vObj,vDim,alb,N,rough,f0,thin,ao,emit); ao*=.5+.5*smoothstep(0.,.9,vP.y);
        O=vec4(shade(vP,N,alb,rough,f0,thin,ao)+emit, distance(uCam,vP)); }`, { uLamp: lamp }, { side: THREE.DoubleSide });
    postMesh.userData.shadow = mat(`in vec3 position; in mat4 instanceMatrix; void main(){ gl_Position=projectionMatrix*modelViewMatrix*instanceMatrix*vec4(position,1.); }`,
      `layout(location=0) out vec4 O; void main(){ O=vec4(1.); }`, {}, { side: THREE.DoubleSide });
    postMesh.frustumCulled = false;
    root.add(postMesh);
  }

  // ------------------------------------------------------------ the wires: ribbons rebuilt every sample
  const spans = [];
  for (let i = 0; i < poles.length - 1; i++) for (const x of [-.98, -.45, .98]) spans.push({ kind: 'power', a: i, b: i + 1, x, r: .012, seg: 22, col: 0 });
  for (const side of [1, -1]) {
    const row = posts.map((p, i) => [p, i]).filter(x => x[0].side === side);
    for (let j = 0; j < row.length - 1; j++) {
      if (Math.abs(row[j][0].z - row[j + 1][0].z) > 4.2) continue;
      for (const h of [.52, .90]) spans.push({ kind: 'fence', a: row[j][1], b: row[j + 1][1], h, r: .0045, seg: 4, col: 1 });
    }
  }
  const nSeg = spans.reduce((n, s) => n + s.seg, 0);
  const wPos = new Float32Array(nSeg * 6 * 3), wTan = new Float32Array(nSeg * 6 * 3), wSide = new Float32Array(nSeg * 6 * 2);
  const wGeo = new THREE.BufferGeometry();
  wGeo.setAttribute('position', new THREE.BufferAttribute(wPos, 3).setUsage(THREE.DynamicDrawUsage));
  wGeo.setAttribute('aTan', new THREE.BufferAttribute(wTan, 3).setUsage(THREE.DynamicDrawUsage));
  wGeo.setAttribute('aSide', new THREE.BufferAttribute(wSide, 2));
  { let v = 0; for (const s of spans) for (let i = 0; i < s.seg; i++) for (const [e, side] of [[0, -1], [1, -1], [1, 1], [0, -1], [1, 1], [0, 1]]) { wSide[v * 2] = side; wSide[v * 2 + 1] = s.r; v++; } }
  const wires = new THREE.Mesh(wGeo, solidMat(`in vec3 position, aTan; in vec2 aSide; uniform float uPixW; flat out float vCov; flat out int vK;
    void main(){ vec3 P=position; vec3 E=cameraPosition-P; float d=length(E); vec3 s=normalize(cross(aTan,E)+1e-5);
      float w=max(aSide.y, d*uPixW*.52); vCov=aSide.y/w; vK=aSide.y>.01?0:1; P+=s*aSide.x*w; vP=P; vN=normalize(E)*.6+vec3(0.,.8,0.); gl_Position=projectionMatrix*viewMatrix*vec4(P,1.); }`,
    `flat in float vCov; flat in int vK;
    void main(){ if(hash13(vec3(gl_FragCoord.xy, fract(uT*91.7)*113.))>clamp(vCov*1.7,0.,1.)) discard;
      vec3 alb= vK==0? vec3(.075,.07,.068) : vec3(.19,.13,.095);
      O=vec4(shade(vP,normalize(vN),alb,.5,.12,.0,1.), distance(uCam,vP)); }`, { uPixW }, { side: THREE.DoubleSide }));
  wires.frustumCulled = false;
  root.add(wires);

  const poleTop = (i, x, out) => out.set(x, 9.19, .13).applyQuaternion(poles[i].g.quaternion).add(poles[i].g.position);
  const pm = [];
  const _a = V(0, 0, 0), _b = V(0, 0, 0), _p = V(0, 0, 0), _p0 = V(0, 0, 0);
  function buildWires(t, wsp) {
    let v = 0;
    const put = (A, Bq, tan) => {
      for (const [e] of [[0], [1], [1], [0], [1], [0]]) {
        const q = e ? Bq : A; wPos[v * 3] = q.x; wPos[v * 3 + 1] = q.y; wPos[v * 3 + 2] = q.z;
        wTan[v * 3] = tan.x; wTan[v * 3 + 1] = tan.y; wTan[v * 3 + 2] = tan.z; v++;
      }
    };
    const prev = V(0, 0, 0), cur = V(0, 0, 0), tan = V(0, 0, 0);
    for (const s of spans) {
      let broke = 0, sag, sway, since = 0;
      if (s.kind === 'power') {
        const A = poles[s.a], C = poles[s.b];
        poleTop(s.a, s.x, _a); poleTop(s.b, s.x, _b);
        const first = Math.min(A.p.tf, C.p.tf);
        since = t - first;
        broke = t > first + .55 && ((s.a * 7 + Math.round(s.x * 10)) % 3 !== 0) ? smooth(first + .55, first + .75, t) : 0;
        const stretch = Math.max(0, 40.0 - _a.distanceTo(_b));
        sag = .52 + smooth(first, first + 1.3, t) * 2.3 + stretch * .5;
        sway = Math.min(wsp * .016, .75);
      } else {
        const m0 = pm[s.a], m1 = pm[s.b];
        _a.set(0, s.h, 0).applyMatrix4(m0); _b.set(0, s.h, 0).applyMatrix4(m1);
        const first = Math.min(posts[s.a].tf, posts[s.b].tf);
        since = t - first;
        sag = .025 + smooth(first, first + .6, t) * .2;
        sway = Math.min(wsp * .0016, .06);
        broke = (s.a % 9 === 4 && t > first + .3) ? 1 : 0;
      }
      for (let i = 0; i <= s.seg; i++) {
        const u = i / s.seg;
        cur.lerpVectors(_a, _b, u);
        const k = 4 * u * (1 - u);
        cur.y -= sag * k;
        cur.x += sway * k * Math.sin(t * (3.1 + (s.a % 5) * .43) + s.a + (s.x || 0) * 2.1 + u * 2.2) * 1.0 + sway * k * .8;
        cur.y += sway * .6 * k * Math.sin(t * 4.7 + s.a * 1.7 + (s.x || 0) * 3.);
        if (broke > 0) {
          // parted in the middle: each half drops from its own pole and thrashes
          const half = u < .5 ? u * 2 : (1 - u) * 2;
          cur.y -= broke * Math.pow(half, 1.4) * 9.5;
          cur.x += broke * half * (Math.sin(t * 6.3 + s.a + u * 7) * 1.3 * Math.exp(-Math.max(0, since - .8) / 1.6) + .5);
        }
        if (cur.y < .025) cur.y = .025 + .015 * (i % 2);
        if (i > 0) {
          tan.subVectors(cur, prev).normalize();
          if (broke > .5 && s.kind === 'power' && i === Math.floor(s.seg / 2) + 1) put(prev, prev, tan);
          else put(prev, cur, tan);
        }
        prev.copy(cur);
      }
    }
    wGeo.attributes.position.needsUpdate = true; wGeo.attributes.aTan.needsUpdate = true;
  }

  // ------------------------------------------------------------ the mailbox, the chimney, the porch swing of small things
  const mail = new THREE.Group(); mail.position.set(4.12, 0, -10.5); root.add(mail);
  {
    const k = new Kit(); k.box(0, .52, 0, .1, 1.05, .1, WOOD, M.WOOD); k.box(-.1, 1.02, 0, .34, .06, .09, WOOD, M.WOOD);
    mail.add(kitMesh(k));
  }
  const box = new THREE.Group(); box.position.set(-.16, 1.05, 0); mail.add(box);
  {
    const k = new Kit();
    k.box(0, .09, 0, .50, .18, .22, [.50, .52, .53], M.GALV);
    k.shape(new THREE.CylinderGeometry(.11, .11, .50, 16, 1, false, 0, Math.PI), 0, .18, 0, [.50, .52, .53], M.GALV, 0, 0, Math.PI / 2);
    k.box(.1, .31, .125, .035, .25, .012, [.55, .045, .025], M.PAINT); k.box(.16, .40, .125, .12, .08, .012, [.55, .045, .025], M.PAINT);
    box.add(kitMesh(k));
  }
  {
    const o = B.farm.house, k = new Kit();
    const c = Math.cos(.30), s = Math.sin(.30), lx = 3.15, lz = -.9;
    const x = o[0] + c * lx + s * lz, z = o[2] - s * lx + c * lz;
    k.box(x, 4.4, z, .95, 8.8, .72, [.30, .105, .062], M.BRICK, 0, .30, 0);
    k.box(x, 8.9, z, 1.12, .2, .9, [.24, .17, .13], M.BRICK, 0, .30, 0);
    for (const [dx, h] of [[-.28, .34], [.22, .24]]) k.box(x + dx * c, 9.13 + h / 2, z - dx * s, .27, h, .27, [.36, .14, .07], M.BRICK, 0, .30, 0);
    root.add(kitMesh(k));
  }

  // ------------------------------------------------------------ cottonwoods
  const treeSpots = [
    { x: -37.5, z: -40, s: 1.15 }, { x: -34, z: -64, s: .95 }, { x: -13.5, z: -69, s: .8 }, { x: -47, z: -23, s: 1.0 },
    { x: 30, z: -66, s: .9 }, { x: -68, z: -118, s: 1.2 }, { x: -83, z: -126, s: 1.0 }, { x: -54, z: -132, s: 1.1 },
    { x: 31, z: 41, s: 1.05, falls: false }, { x: -21, z: 57, s: .9 }, { x: 52, z: 74, s: 1.2 }, { x: 23, z: 96, s: .85 },
  ];
  const leafVert = `
    in vec3 position, aAt; in vec4 aR; uniform vec2 uBend; uniform float uStrip, uH, uPixW;
    out vec3 vCol; out vec2 vL;
    void main(){
      float gone=step(aR.w, uStrip);
      vec3 a=aAt; float hk=pow(clamp(a.y/uH,0.,1.2),2.);
      vec2 bend=uBend*hk;
      float f=uT*(7.+aR.x*9.)+aR.y*40.; float ws=clamp(length(uBend)*.55+.12,0.,1.6);
      vec3 flut=vec3(sin(f),sin(f*1.31+1.7),cos(f*.87))*.085*ws + vec3(sin(uT*1.9+a.x*.8+a.y),0.,cos(uT*1.6+a.z*.7))*.07*ws;
      // turn the leaf
      float ang=aR.x*6.28+sin(f*.7)*ws*1.7, tl=aR.y*3.14+cos(f*.9)*ws*1.4;
      vec3 e1=vec3(cos(ang),sin(ang)*cos(tl),sin(ang)*sin(tl));
      vec3 e2=normalize(cross(e1, vec3(.31,.7,.64)));
      float sz=.085+.07*aR.z;
      vec3 P=(modelMatrix*vec4(a+flut,1.)).xyz + vec3(bend.x,-length(bend)*.18,bend.y) + (e1*position.x + e2*position.y*.82)*sz*(1.-gone)*1.55;
      vP=P; vN=normalize(cross(e1,e2)); vL=position.xy;
      vCol=mix(vec3(.052,.092,.014), vec3(.30,.245,.030), aR.z*aR.z) * (.75+.5*aR.x);
      gl_Position=projectionMatrix*viewMatrix*vec4(P,1.);
      if(gone>.5) gl_Position=vec4(2.,2.,2.,1.);
    }`;
  const leafFrag = `in vec3 vCol; in vec2 vL;
    void main(){ if(abs(vL.y)>.52*(1.-vL.x*vL.x*3.2)) discard; vec3 N=normalize(vN); if(dot(N,uCam-vP)<0.) N=-N;
      O=vec4(shade(vP,N,vCol,.55,.035,1.25,.82), distance(uCam,vP)); }`;
  const barkVert = `in vec3 position, normal, aCol, aObj, aDim; in float aMat; uniform vec2 uBend; uniform float uH;
    out vec3 vCol, vObj, vDim; flat out int vMat;
    void main(){ vec4 w=modelMatrix*vec4(position,1.); float hk=pow(clamp(position.y/uH,0.,1.2),2.); w.xz+=uBend*hk; w.y-=length(uBend)*hk*.18;
      vP=w.xyz; vN=mat3(modelMatrix)*normal; vCol=aCol; vObj=aObj; vDim=aDim; vMat=int(aMat+.5); gl_Position=projectionMatrix*viewMatrix*w; }`;
  const quad = new THREE.BufferGeometry();
  quad.setAttribute('position', new THREE.Float32BufferAttribute([-.5, -.55, 0, .5, -.55, 0, .5, .55, 0, -.5, -.55, 0, .5, .55, 0, -.5, .55, 0], 3));
  const trees = treeSpots.map((sp, ti) => {
    const r = rng(300 + ti * 7), k = new Kit(), tips = [];
    const S = sp.s;
    const grow = (p, dir, len, rad, depth) => {
      const mid = p.clone().addScaledVector(dir, len * .5).add(V((r() - .5) * len * .16, (r() - .5) * len * .1, (r() - .5) * len * .16));
      const end = p.clone().addScaledVector(dir, len).add(V((r() - .5) * len * .2, (r() - .3) * len * .12, (r() - .5) * len * .2));
      const bark = [.095 * (.8 + .4 * r()), .07, .05];
      k.strut(p.toArray(), mid.toArray(), rad, bark, M.BARK, rad * .84, depth > 2 ? 5 : 8);
      k.strut(mid.toArray(), end.toArray(), rad * .84, bark, M.BARK, rad * .66, depth > 2 ? 5 : 8);
      if (depth >= 4 || rad < .035) { tips.push([end, len]); return; }
      if (depth >= 2) tips.push([mid, len * .7]);
      const n = depth === 0 ? 4 : 3;
      for (let i = 0; i < n; i++) {
        const a = (i / n) * 6.2832 + r() * 1.4, spread = depth === 0 ? .72 : .85;
        const nd = dir.clone().multiplyScalar(.72).add(V(Math.cos(a) * spread, .22 + r() * .72, Math.sin(a) * spread)).normalize();
        grow(end, nd, len * (.70 + r() * .16), rad * (.50 + r() * .1), depth + 1);
      }
    };
    grow(V(0, -.1, 0), V((r() - .5) * .12, 1, (r() - .5) * .12).normalize(), 3.9 * S, .50 * S, 0);
    const H = Math.max(...tips.map(t => t[0].y)) + .8;
    const nL = ti < 5 || ti === 8 || ti === 9 ? 10500 : 4200;
    const at = new Float32Array(nL * 3), rr = new Float32Array(nL * 4);
    for (let i = 0; i < nL; i++) {
      const [c, len] = tips[Math.floor(r() * tips.length)];
      const rad = (.55 + .55 * Math.min(len, 2)) * S * .88;
      let x, y, z; do { x = r() * 2 - 1; y = r() * 2 - 1; z = r() * 2 - 1; } while (x * x + y * y + z * z > 1);
      at.set([c.x + x * rad, c.y + y * rad * .98 - rad * .18, c.z + z * rad], i * 3);
      rr.set([r(), r(), r(), r()], i * 4);
    }
    const lg = new THREE.InstancedBufferGeometry(); lg.setAttribute('position', quad.attributes.position);
    lg.setAttribute('aAt', new THREE.InstancedBufferAttribute(at, 3)); lg.setAttribute('aR', new THREE.InstancedBufferAttribute(rr, 4)); lg.instanceCount = nL;
    const u = { uBend: { value: new THREE.Vector2() }, uStrip: { value: 0 }, uH: { value: H }, uPixW, uLamp: lamp };
    const leaves = new THREE.Mesh(lg, solidMat(leafVert, leafFrag, u, { side: THREE.DoubleSide }));
    leaves.frustumCulled = false;
    leaves.userData.shadow = mat(COMMON + `out vec3 vP; out vec3 vN;` + leafVert, `in vec3 vCol; in vec2 vL; layout(location=0) out vec4 O; void main(){ if(abs(vL.y)>.52*(1.-vL.x*vL.x*3.2)) discard; O=vec4(1.); }`,
      Object.assign({}, G, u), { side: THREE.DoubleSide });
    const trunk = new THREE.Mesh(k.build(), solidMat(barkVert, `in vec3 vCol, vObj, vDim; flat in int vMat; ${SURF}
      void main(){ vec3 N=normalize(vN), alb=vCol, emit=vec3(0.); float rough=.9,f0=.02,thin=0.,ao=1.; surface(vMat,vObj,vDim,alb,N,rough,f0,thin,ao,emit);
        O=vec4(shade(vP,N,alb,rough,f0,thin,.85), distance(uCam,vP)); }`, u, { side: THREE.DoubleSide }));
    trunk.frustumCulled = false;
    trunk.userData.shadow = mat(COMMON + `out vec3 vP; out vec3 vN;` + barkVert, `layout(location=0) out vec4 O; void main(){ O=vec4(1.); }`, Object.assign({}, G, u), { side: THREE.DoubleSide });
    const g = new THREE.Group(); g.position.set(sp.x, 0, sp.z); g.rotation.y = r() * 6.28; g.add(trunk, leaves); root.add(g);
    const near = arrive(sp.x, sp.z, 92);
    const closest = Math.min(...K.cx.map((cx, i) => Math.hypot(cx - sp.x, K.cz[i] - sp.z)));
    const goes = sp.falls !== false && closest < 78 && r() < .66;
    return { g, u, sp, near, goes, closest, tf: ti === 2 ? 13.9 : ti === 0 ? 15.05 : near + .3 + r() * .8, q0: g.quaternion.clone(), phase: r() * 6.28 };
  });

  // ------------------------------------------------------------ the wind chime
  const HANG = V(B.farm.chimepost[0] - .46, 2.34, B.farm.chimepost[2]);
  {
    const k = new Kit(), c = B.farm.chimepost;
    k.strut([c[0], -.05, c[2]], [c[0] + .02, 2.55, c[2]], .075, WOOD, M.WOOD, .062, 9);
    k.strut([c[0], 2.44, c[2]], [c[0] - .52, 2.47, c[2]], .018, [.12, .105, .09], M.GALV);
    k.strut([c[0], 2.12, c[2]], [c[0] - .30, 2.455, c[2]], .012, [.12, .105, .09], M.GALV);
    root.add(kitMesh(k));
  }
  const chime = new THREE.Group(); root.add(chime);
  const tubes = [];
  let clapper, sail;
  {
    const k = new Kit();
    k.strut([0, 0, 0], [0, -.075, 0], .0028, [.5, .45, .35], M.FLAT);
    k.shape(new THREE.CylinderGeometry(.088, .092, .022, 28), 0, -.086, 0, [.36, .20, .085], M.WOOD, 0, 0, 0, [.18, .022, .18]);
    k.shape(new THREE.TorusGeometry(.012, .0025, 5, 14), 0, -.068, 0, [.75, .56, .24], M.BRASS);
    chime.add(kitMesh(k, false));
    const lens = [.36, .31, .42, .27, .47, .33];
    for (let i = 0; i < 6; i++) {
      const a = i / 6 * 6.2832, g = new THREE.Group(); g.position.set(Math.cos(a) * .067, -.097, Math.sin(a) * .067);
      const tk = new Kit();
      tk.strut([0, 0, 0], [0, -.07, 0], .0012, [.55, .5, .4], M.FLAT);
      tk.strut([0, -.07, 0], [0, -.07 - lens[i], 0], .0125, [.50, .50, .49], M.ALU, .0125, 14);
      g.add(kitMesh(tk, false)); chime.add(g); tubes.push({ g, a, len: lens[i] });
    }
    clapper = new THREE.Group(); clapper.position.y = -.097;
    const ck = new Kit(); ck.strut([0, 0, 0], [0, -.31, 0], .0012, [.55, .5, .4], M.FLAT); ck.shape(new THREE.CylinderGeometry(.036, .036, .014, 20), 0, -.31, 0, [.33, .18, .075], M.WOOD, 0, 0, 0, [.07, .014, .07]);
    clapper.add(kitMesh(ck, false)); chime.add(clapper);
    sail = new THREE.Group(); sail.position.y = -.317; clapper.add(sail); sail.position.y = -.31;
    const sk = new Kit(); sk.strut([0, 0, 0], [0, -.23, 0], .0012, [.55, .5, .4], M.FLAT); sk.box(0, -.31, 0, .115, .115, .006, [.46, .075, .035], M.PAINT, 0, 0, Math.PI / 4);
    sail.add(kitMesh(sk, false));
  }
  const strikes = B.chime.strikes;
  const pchip = (keys, t) => {
    let i = 0; while (i < keys.length - 2 && t > keys[i + 1][0]) i++;
    const p0 = keys[Math.max(i - 1, 0)], p1 = keys[i], p2 = keys[i + 1], p3 = keys[Math.min(i + 2, keys.length - 1)];
    const h = p2[0] - p1[0], u = clamp((t - p1[0]) / h);
    const out = V(0, 0, 0);
    for (let c = 1; c <= 3; c++) {
      const m1 = (p2[c] - p0[c]) / Math.max(p2[0] - p0[0], .01) * h, m2 = (p3[c] - p1[c]) / Math.max(p3[0] - p1[0], .01) * h;
      const u2 = u * u, u3 = u2 * u;
      out.setComponent(c - 1, (2 * u3 - 3 * u2 + 1) * p1[c] + (u3 - 2 * u2 + u) * m1 + (-2 * u3 + 3 * u2) * p2[c] + (u3 - u2) * m2);
    }
    return out;
  };
  function swingEnv(t) {   // the ringing of the last strikes
    let e = 0, ph = 0;
    for (const [ts, s] of strikes) { const d = t - ts; if (d < 0) break; if (d < 3) { const w = s * Math.exp(-d / .55); e += w * Math.cos(d * 13.5 + ts * 11); ph += w * Math.sin(d * 11.2 + ts * 7); } }
    return [e, ph];
  }
  function doChime(t) {
    const rip = B.farm.tchime, E = B.chime.eye, F = B.chime.fall, land = B.T.chimeLand;
    const [a, b] = swingEnv(t);
    chime.visible = true; chime.scale.setScalar(1);
    let loose = 0;
    if (t < rip) {
      const w = smooth(5, 15, t), wd = blowAt(HANG.x, HANG.z, t);
      chime.position.copy(HANG);
      const lean = .05 + w * w * .75;
      chime.rotation.set(wd.z * lean * (1 + .25 * Math.sin(t * 5.3)) + Math.sin(t * 2.6) * (.03 + .16 * w) + a * .05, Math.sin(t * .9) * .4 + w * Math.sin(t * 3.7) * 1.2,
        -wd.x * lean * (1 + .25 * Math.sin(t * 4.4 + 1)) + Math.cos(t * 3.1) * (.03 + .14 * w) + b * .05);
      loose = .15 + w;
    } else if (t < rip + .75) {
      const d = t - rip;
      chime.position.set(HANG.x - 9 * d * d - 2.2 * d, HANG.y + 2.6 * d + 3.2 * d * d, HANG.z - 3.5 * d * d);
      chime.rotation.set(d * 9.1, d * 6.3, d * 12.7); loose = 2.2;
    } else if (t > E[0][0] && t < E[E.length - 1][0] + .45) {
      chime.position.copy(pchip(E, Math.min(t, E[E.length - 1][0])));
      const late = Math.max(0, t - E[E.length - 1][0]);
      chime.position.add(V(9 * late * late + 2 * late, 6 * late * late + late, -3 * late * late));
      const d = t - E[0][0];
      chime.rotation.set(.42 * Math.sin(d * .93) + .18, d * .72, .55 * Math.sin(d * .71 + 2.0) - .12 + late * 8);
      loose = .55;
    } else if (t > F[0][0] && t < land) {
      chime.position.copy(pchip(F, t));
      const d = t - F[0][0]; chime.rotation.set(d * 5.2, d * 3.1 + 1, .6 + d * 4.4); loose = 1.1;
    } else if (t >= land) {
      const d = t - land;
      const hop = Math.abs(Math.sin(d * 13)) * .16 * Math.exp(-d * 7);
      chime.position.set(.95 - .12 * smooth(0, .4, d), .075 + hop, -4.25 + .05 * smooth(0, .4, d));
      chime.rotation.set(.08 * Math.exp(-d * 5) * Math.sin(d * 30), .75, Math.PI / 2 - .06 + .5 * Math.exp(-d * 8) * Math.cos(d * 19));
      loose = 0;
    } else chime.visible = false;
    const lying = t >= land ? smooth(0, .28, t - land) : 0;
    for (const [i, tb] of tubes.entries()) {
      const sw = loose * .22 + Math.abs(a) * .16;
      tb.g.rotation.set(Math.sin(t * (6.1 + i * .9) + i * 2.1) * sw + a * .20 * Math.sin(i * 1.9), 0, Math.cos(t * (5.4 + i * 1.1) + i) * sw + b * .20 * Math.cos(i * 2.4));
      if (lying > 0) {
        // splayed on the dirt, in the chime's own frame (its up now points along the road)
        const spread = (i - 2.5) * .23 + Math.exp(-(t - land) * 6) * Math.sin((t - land) * 24 + i) * .3;
        tb.g.rotation.set(lerp(tb.g.rotation.x, spread, lying), 0, lerp(tb.g.rotation.z, 0, lying));
        tb.g.position.y = lerp(-.097, -.11 - (i % 3) * .035, lying);
      } else tb.g.position.y = -.097;
    }
    clapper.rotation.set(a * .24 + Math.sin(t * 7.7) * loose * .12, 0, b * .24 + Math.cos(t * 6.9) * loose * .12);
    if (lying > 0) clapper.rotation.set(lerp(clapper.rotation.x, .75, lying), 0, lerp(clapper.rotation.z, 0, lying));
    sail.rotation.set(Math.sin(t * 9.2) * loose * .5 * (1 - lying) + lying * .55, Math.sin(t * 3.3) * loose, Math.cos(t * 8.1) * loose * .4 * (1 - lying));
  }

  // ------------------------------------------------------------ one moment
  const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _e = new THREE.Euler(), _s = V(1, 1, 1), _qa = new THREE.Quaternion();
  function update(t, s, camera) {
    uPixW.value = 2 * Math.tan(camera.fov * Math.PI / 360) / ctx.H;
    lamp.value = t < B.farm.thouse + .72 ? (t > B.farm.thouse - .5 ? .5 + .5 * Math.sin(t * 61) : 1) : 0;
    // windpump
    const tp = B.farm.tpump, tv = B.farm.tvane;
    const i = clamp(t * B.hz, 0, wheelA.length - 2), i0 = Math.floor(i);
    wheel.rotation.z = -lerp(wheelA[i0], wheelA[i0 + 1], i - i0);
    const wd = blowAt(pump.position.x, pump.position.z, Math.min(t, tp));
    head.rotation.y = Math.atan2(-wd.x, -wd.z) * smooth(2, 13, t) + Math.sin(t * 2.2) * .06 * smooth(6, 12, t) + Math.sin(t * 5.7) * .05 * smooth(11, 14, t);
    if (t < tv) { tail.visible = true; tail.position.set(0, 0, 0); tail.rotation.set(0, Math.sin(t * 7.1) * .05 * smooth(7, tv, t), Math.sin(t * 9.3) * .04 * smooth(9, tv, t)); }
    else { const d = t - tv; tail.visible = d < 1.2; tail.position.set(5 * d * d + d, 3.5 * d - 2 * d * d, -4 * d * d - d); tail.rotation.set(d * 5, d * 8, d * 3); }
    const shudder = smooth(10.5, tp, t) * (t < tp ? 1 : 0);
    const fd = blowAt(pump.position.x, pump.position.z, tp);
    const fax = V(0, 1, 0).cross(fd).normalize();
    tower.quaternion.setFromAxisAngle(fax, fall(t, tp, 1.05) * 1.43);
    _qa.setFromEuler(_e.set(Math.sin(t * 13.1) * .011 * shudder, 0, Math.sin(t * 10.7) * .013 * shudder));
    tower.quaternion.multiply(_qa);
    // poles
    for (const [j, p] of poles.entries()) {
      const f = fall(t, p.p.tf, 1.2 + p.p.stay * .5);
      p.g.quaternion.setFromAxisAngle(p.axis, f * p.lean);
      const tremble = f === 0 ? smooth(p.p.tf - 5, p.p.tf, t) : 0;
      _qa.setFromEuler(_e.set(Math.sin(t * 6.7 + j) * .007 * tremble, 0, Math.sin(t * 5.1 + j * 2) * .009 * tremble + p.rest));
      p.g.quaternion.multiply(_qa);
    }
    // fence posts
    for (const [j, p] of posts.entries()) {
      const f = fall(t, p.tf, .5);
      const d = p.tf < 90 ? blowAt(p.x, p.z, p.tf) : V(1, 0, 0);
      _q.setFromAxisAngle(V(d.z, 0, -d.x), f * p.lean);
      _qa.setFromEuler(_e.set(p.rx, j * 1.7, p.rz));
      _q.multiply(_qa);
      _s.set(1, p.h, 1);
      _m.compose(_p.set(p.x, 0, p.z), _q, _s);
      postMesh.setMatrixAt(j, _m);
      (pm[j] || (pm[j] = new THREE.Matrix4())).copy(_m);
    }
    postMesh.instanceMatrix.needsUpdate = true;
    for (const p of poles) p.g.updateMatrixWorld(true);
    buildWires(t, s.wspd);
    // mailbox: the box tears off its post
    const tm = 15.47;
    if (t < tm) { box.visible = true; box.position.set(-.16, 1.05, 0); const sh = smooth(11, tm, t); box.rotation.set(Math.sin(t * 23) * .03 * sh, Math.sin(t * 17) * .05 * sh, Math.sin(t * 29) * .03 * sh); }
    else { const d = t - tm; box.visible = d < 1.3; box.position.set(-.16 - 13 * d * d - 3 * d, 1.05 + 4.5 * d, -6 * d * d); box.rotation.set(d * 11, d * 7, d * 13); }
    mail.rotation.set(0, 0, fall(t, 17.4, .6) * .5);
    // trees: bend with the wind, lose their leaves, some go over
    for (const tr of trees) {
      const x = tr.sp.x, z = tr.sp.z;
      const cx = s.cx, cz = s.cz, dist = Math.hypot(x - cx, z - cz);
      const near = clamp(1 - (dist - 70) / 330);
      const d = blowAt(x, z, t);
      const gust = 1 + .38 * Math.sin(t * 2.1 + tr.phase) + .22 * Math.sin(t * 4.9 + tr.phase * 2) + .12 * Math.sin(t * 8.7 + tr.phase);
      const amp = (.07 + 1.75 * near * near) * gust * (t > tr.near + 5 ? .25 : 1);
      tr.u.uBend.value.set(d.x * amp, d.z * amp);
      tr.u.uStrip.value = clamp(smooth(260, 95, dist) * .35 + smooth(tr.near - .4, tr.near + 1.6, t) * (.55 + .38 * clamp((130 - tr.closest) / 70)));
      if (tr.goes) {
        const fd2 = blowAt(x, z, tr.tf);
        const f = fall(t, tr.tf, 1.5) * 1.37;
        _qa.setFromAxisAngle(V(fd2.z, 0, -fd2.x), f);
        tr.g.quaternion.copy(_qa).multiply(tr.q0);
        if (f > .2) tr.u.uBend.value.multiplyScalar(.2);
      }
      tr.g.updateMatrixWorld(true);
    }
    doChime(t);
  }
  return { solid: root, update };
}
