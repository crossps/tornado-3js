// the house and the barn coming apart (flown by tools/sim_debris.py), everything the funnel carries round itself,
// the big pieces that go past your face, the flock that leaves early and the one bird that comes back
import * as THREE from 'three';
import { clamp, smooth, lerp, rng, mat, loadRaw } from './lib.js';
import { solidMat, G, COMMON } from './common.js';
import { Kit, M, kitMesh, lamp, SURF } from './geo.js';

const V = (x, y, z) => new THREE.Vector3(x, y, z);
const ROT = `vec3 rotq(vec4 q, vec3 v){ return v+2.*cross(q.xyz, cross(q.xyz,v)+q.w*v); }`;
const PIECE_FRAG = `in vec3 vCol, vObj, vDim; flat in int vMat; ${SURF}
  void main(){ vec3 N=normalize(vN); if(!gl_FrontFacing) N=-N; vec3 alb=vCol, emit=vec3(0.); float rough=.8,f0=.03,thin=0.,ao=1.;
    surface(vMat,vObj,vDim,alb,N,rough,f0,thin,ao,emit); ao*=.6+.4*smoothstep(0.,1.1,vP.y);
    O=vec4(shade(vP,N,alb,rough,f0,thin,ao)+emit, distance(uCam,vP)); }`;

function boxInstances(count, attrs) {
  const box = new THREE.BoxGeometry(1, 1, 1).toNonIndexed();
  const g = new THREE.InstancedBufferGeometry();
  g.setAttribute('position', box.attributes.position); g.setAttribute('normal', box.attributes.normal);
  for (const [k, [a, n]] of Object.entries(attrs)) g.setAttribute(k, new THREE.InstancedBufferAttribute(a, n));
  g.instanceCount = count;
  return g;
}
function shaded(geo, vert, depthVert, uniforms) {
  const m = new THREE.Mesh(geo, solidMat(vert, PIECE_FRAG, uniforms, { side: THREE.DoubleSide }));
  m.frustumCulled = false;
  if (depthVert) m.userData.shadow = mat(COMMON + 'out vec3 vP; out vec3 vN;\n' + depthVert, `in vec3 vCol, vObj, vDim; flat in int vMat; layout(location=0) out vec4 O; void main(){ O=vec4(1.); }`,
    Object.assign({}, G, uniforms), { side: THREE.DoubleSide });
  return m;
}

export async function make(ctx) {
  const { clock } = ctx, B = clock.B;
  const root = new THREE.Group();

  // ------------------------------------------------------------ the farm, piece by piece
  {
    const [info, raw] = await Promise.all([fetch('/assets/parts.json').then(r => r.json()), loadRaw('/assets/anim.bin')]);
    const NF = info.frames, N = info.n;
    const tex = new THREE.DataTexture(new Float32Array(raw.buffer), NF, N * 2, THREE.RGBAFormat, THREE.FloatType);
    tex.minFilter = tex.magFilter = THREE.NearestFilter; tex.needsUpdate = true;
    const dim = new Float32Array(N * 3), col = new Float32Array(N * 3), inf = new Float32Array(N * 3);
    info.parts.forEach((p, i) => { dim.set(p.dim, i * 3); col.set(p.col, i * 3); inf.set([p.mat, p.vis, i], i * 3); });
    const geo = boxInstances(N, { iDim: [dim, 3], iCol: [col, 3], iInfo: [inf, 3] });
    const vert = `in vec3 position, normal, iDim, iCol, iInfo; uniform sampler2D uAnim; out vec3 vCol, vObj, vDim; flat out int vMat; ${ROT}
      void main(){
        int last=${NF - 1}; float f=clamp(uT*${info.fps}., 0., float(last)); int a=int(f), b=min(a+1,last); float k=f-float(a);
        int row=int(iInfo.z+.5)*2;
        vec4 pa=texelFetch(uAnim,ivec2(a,row),0), pb=texelFetch(uAnim,ivec2(b,row),0);
        vec4 qa=texelFetch(uAnim,ivec2(a,row+1),0), qb=texelFetch(uAnim,ivec2(b,row+1),0);
        if(dot(qa,qb)<0.) qb=-qb;
        vec4 q=normalize(mix(qa,qb,k)); vec3 p=mix(pa.xyz,pb.xyz,k);
        vec3 l=position*iDim; vec3 w=p+rotq(q,l);
        vP=w; vN=rotq(q,normal); vCol=iCol; vObj=l; vDim=iDim; vMat=int(iInfo.x+.5);
        gl_Position=projectionMatrix*viewMatrix*vec4(w,1.);
        // loose pieces never fill the lens: the few that would are thinned out as they come close
        float near=distance(w,cameraPosition);
        if(uT<iInfo.y || (pa.w>.5 && near<1.1 && length(pb.xyz-pa.xyz)>.25)) gl_Position=vec4(2.,2.,2.,1.);
      }`;
    root.add(shaded(geo, vert, vert, { uAnim: { value: tex }, uLamp: lamp }));
  }

  // ------------------------------------------------------------ what rides round the funnel
  {
    const N = 2600, r = rng(12);
    const a = new Float32Array(N * 4), b = new Float32Array(N * 4), dim = new Float32Array(N * 3), col = new Float32Array(N * 4);
    const KINDS = [[[.36, .062, .035], M.BARN], [[.72, .68, .6], M.PAINT], [[.115, .09, .085], M.SHINGLE], [[.40, .37, .34], M.METAL], [[.28, .18, .10], M.DECK], [[.50, .36, .12], M.STRAW], [[.09, .11, .03], M.FLAT]];
    for (let i = 0; i < N; i++) {
      // 0 rides in the shell, 1 churns low in the skirt, 2 hangs just inside the wall where the eye can see it
      const kind = i < 1100 ? 0 : i < 2000 ? 1 : 2;
      const h = kind === 0 ? 6 + Math.pow(r(), 1.5) * 300 : kind === 1 ? Math.pow(r(), 1.8) * 46 : 8 + Math.pow(r(), 1.35) * 240;
      a.set([r() * 6.2832, r(), h, kind], i * 4);
      b.set([r(), r(), r(), r()], i * 4);
      const k = KINDS[Math.floor(r() * KINDS.length)];
      const big = r() < .045 ? 2.6 : 1;
      const m = k[1];
      if (m === M.SHINGLE) dim.set([.45 * big, .03, .34 * big], i * 3);
      else if (m === M.METAL) dim.set([(.8 + r()) * big, .025, (.5 + r() * .5) * big], i * 3);
      else if (m === M.STRAW || m === M.FLAT) dim.set([.25 + r() * .5, .08 + r() * .2, .1 + r() * .3], i * 3);
      else dim.set([(.6 + r() * 2.1) * big, .05 + r() * .04, .09 + r() * .16], i * 3);
      col.set([k[0][0], k[0][1], k[0][2], m], i * 4);
    }
    const geo = boxInstances(N, { iA: [a, 4], iB: [b, 4], iDim: [dim, 3], iCol: [col, 4] });
    const vert = `in vec3 position, normal, iDim; in vec4 iA, iB, iCol; out vec3 vCol, vObj, vDim; flat out int vMat; ${ROT}
      void main(){
        int kind=int(iA.w+.5);
        float H= kind==0? 312. : kind==1? 48. : 250.;
        float h=mod(iA.z+uRise*(.18+.55*iB.x)*(kind==1? .3:1.), H)+.6;
        float ends=smoothstep(0.,6.,h)*smoothstep(H,H-24.,h); if(kind==1) ends=smoothstep(H,H-10.,h);
        float rr; float s=iA.y;
        if(kind==0) rr=mix(Rf(h)*.86, Rf(h)*1.22+9., s*s);
        else if(kind==1) rr=mix(Ri(h)*.96, Rf(h)*1.75+26., s*s);
        else rr=Ri(h)*(.74+.22*s)+sin(uT*(.6+iB.y)+iB.z*30.)*2.5;
        rr*=uRs;
        float ang=iA.x - uSpin*(1.05+.75*iB.y)*pow(72./max(rr,30.),.55) + sin(uT*(.8+iB.w)+iB.x*19.)*.07;
        vec2 c=axisAt(h);
        vec3 p=vec3(c.x+cos(ang)*rr, h+sin(uT*(1.3+iB.z*2.)+iB.w*40.)*(.8+h*.012), c.y+sin(ang)*rr);
        vec3 ax=normalize(vec3(iB.x-.5, iB.y-.5, iB.z-.5)+1e-3); float th=uT*(1.5+7.*iB.w)+iB.x*30.;
        vec4 q=vec4(ax*sin(th*.5), cos(th*.5));
        float d=distance(p,cameraPosition);
        float sc=ends*smoothstep(7.,15.,d)*mix(1.,.55,uRope);
        vec3 l=position*iDim; vec3 w=p+rotq(q,l*sc);
        vP=w; vN=rotq(q,normal); vCol=iCol.rgb; vObj=l; vDim=iDim; vMat=int(iCol.w+.5);
        gl_Position=projectionMatrix*viewMatrix*vec4(w,1.);
        if(sc<.02 || (kind!=2&&uInEye>.5&&d<45.)) gl_Position=vec4(2.,2.,2.,1.);
      }`;
    root.add(shaded(geo, vert, null, { uLamp: lamp }));
  }

  // ------------------------------------------------------------ the ones that go past your face
  const passes = B.passes.map((ps) => {
    const r = rng(ps.seed * 31 + 5), g = new THREE.Group(), S = ps.size, subs = [];
    const k = new Kit(), WOOD = [.30, .19, .10], WHITE = [.70, .66, .57], RED = [.66, .066, .036], IRON = [.14, .12, .11];
    if (ps.type === 'shingles') {
      for (let i = 0; i < 9; i++) {
        const kk = new Kit(); const sh = .75 + r() * .5;
        kk.box(0, 0, 0, .42 * S, .018, .30 * S, [.125 * sh, .095 * sh, .085 * sh], M.SHINGLE);
        if (r() < .5) kk.box(.05, .016, .02, .38 * S, .012, .16 * S, [.10, .08, .07], M.SHINGLE, .05, .12, 0);
        const m = kitMesh(kk, false); m.position.set((r() - .5) * 2.3, (r() - .5) * .9, (r() - .5) * 1.3);
        g.add(m); subs.push({ m, ax: V(r() - .5, r() - .5, r() - .5).normalize(), w: 8 + r() * 12, p: m.position.clone(), drift: V((r() - .5) * 2.4, (r() - .5) * 1.6, (r() - .5) * 1.4), a0: r() * 6 });
      }
    } else if (ps.type === 'board') {
      k.box(0, 0, 0, 2.35 * S, .042, .145 * S, WOOD, M.DECK);
      k.box(1.02 * S, .034, .03, .006, .055, .006, IRON, M.GALV); k.box(-.9 * S, -.034, -.03, .006, .06, .006, IRON, M.GALV);
      k.box(1.2 * S, .006, .03, .2, .02, .05, [.45, .30, .16], M.DECK, 0, .12, .05); k.box(1.23 * S, -.012, -.04, .24, .012, .032, [.45, .30, .16], M.DECK, 0, -.16, 0);
      k.box(-.3, .024, 0, .7, .006, .148 * S, WHITE, M.PAINT);
    } else if (ps.type === 'tin') {
      const geo = new THREE.BoxGeometry(1.95, .012, .92, 36, 1, 14).toNonIndexed(), p = geo.attributes.position;
      for (let i = 0; i < p.count; i++) { const x = p.getX(i), z = p.getZ(i); p.setY(i, p.getY(i) + .17 * Math.pow(x / .98, 2) + .13 * Math.max(0, x - .5) * Math.max(0, z) * 6 + .012 * Math.sin(z * 66)); }
      geo.computeVertexNormals();
      k.shape(geo, 0, 0, 0, [.45, .43, .40], M.METAL, 0, 0, 0, [1.95, .012, .92]);
    } else if (ps.type === 'branch') {
      const bark = [.11, .08, .055];
      const grow = (p, d, len, rad, n) => {
        const e = p.clone().addScaledVector(d, len);
        k.strut(p.toArray(), e.toArray(), rad, bark, M.BARK, rad * .65, 5);
        if (n >= 3) { for (let i = 0; i < 26; i++) { const q = p.clone().lerp(e, .3 + r() * .85).add(V((r() - .5) * .3, (r() - .5) * .3, (r() - .5) * .3)); k.box(q.x, q.y, q.z, .085, .004, .055, [.11 + r() * .18, .17 + r() * .08, .025], M.FLAT, r() * 6, r() * 6, r() * 6); } return; }
        for (let i = 0; i < 3; i++) grow(p.clone().lerp(e, .45 + i * .27), d.clone().add(V((r() - .5) * 1.5, (r() - .35) * 1.2, (r() - .5) * 1.5)).normalize(), len * .62, rad * .52, n + 1);
      };
      grow(V(-.95, 0, 0), V(1, .06, 0).normalize(), 1.35, .055, 1);
    } else if (ps.type === 'door') {
      k.box(0, 0, 0, 1.04, 2.08, .062, RED, M.DOOR);
      for (const s of [1, -1]) {
        k.shape(new THREE.SphereGeometry(.043, 14, 10), .37, -.04, s * .085, [.82, .60, .22], M.BRASS);
        k.shape(new THREE.CylinderGeometry(.016, .016, .06, 10), .37, -.04, s * .055, [.82, .60, .22], M.BRASS, Math.PI / 2);
        k.box(.37, -.17, s * .036, .055, .10, .008, [.82, .60, .22], M.BRASS);
      }
      // a piece of its frame still hanging on by the hinges
      k.box(-.60, .08, 0, .11, 2.18, .09, WHITE, M.TRIM, 0, 0, .022); k.box(-.46, 1.17, 0, .42, .09, .09, WHITE, M.TRIM, 0, 0, -.14);
      for (const y of [.72, -.7]) k.box(-.52, y, .045, .12, .10, .014, IRON, M.GALV);
      k.box(0, .66, .036, .13, .09, .006, [.82, .60, .22], M.BRASS);
    } else if (ps.type === 'post') {
      k.strut([0, -.68, 0], [0, .70, 0], .066, [.22, .14, .08], M.WOOD, .052, 9);
      for (const [y, ph] of [[.35, 0], [-.05, 2]]) {
        let prev = [0, y, 0];
        for (let i = 1; i <= 26; i++) { const u = i / 26; const nx = [-u * 3.3, y + Math.sin(u * 9 + ph) * .17 * u - u * u * .5, Math.cos(u * 7 + ph) * .2 * u]; k.strut(prev, nx, .0045, IRON, M.GALV, .0045, 3); if (i % 4 === 0) { k.strut([nx[0], nx[1] - .035, nx[2] - .02], [nx[0], nx[1] + .035, nx[2] + .02], .003, IRON, M.GALV, .003, 3); } prev = nx; }
      }
    } else if (ps.type === 'tire') {
      k.shape(new THREE.TorusGeometry(.36, .135, 18, 48), 0, 0, 0, [.022, .021, .020], M.RUBBER);
      for (let i = 0; i < 34; i++) { const a = i / 34 * 6.2832; k.box(Math.cos(a) * .495, Math.sin(a) * .495, 0, .028, .045, .2, [.016, .015, .015], M.RUBBER, 0, 0, a); }
      k.shape(new THREE.CylinderGeometry(.245, .245, .15, 30, 1, true), 0, 0, 0, [.40, .20, .11], M.METAL, Math.PI / 2);
      for (const s of [-.04, .04]) k.shape(new THREE.CylinderGeometry(.2, .2, .012, 30), 0, 0, s, [.46, .44, .40], M.GALV, Math.PI / 2);
      k.shape(new THREE.CylinderGeometry(.065, .065, .17, 14), 0, 0, 0, [.2, .14, .1], M.GALV, Math.PI / 2);
    } else if (ps.type === 'roof') {
      for (let i = 0; i < 4; i++) k.box(-1.45 + i * .97, .07 + (r() - .5) * .03, (r() - .5) * .25, .95, .02, 2.5 + r() * .4, [.42 + r() * .08, .38, .34], M.METAL, (r() - .5) * .05, (r() - .5) * .07, (r() - .5) * .05);
      for (const z of [-1.0, 0, 1.0]) k.box(0, -.05, z, 3.9 + r() * .6, .15, .1, WOOD, M.DECK, 0, (r() - .5) * .08, 0);
      for (const x of [-1.4, .9]) k.box(x, -.16, 0, .1, .09, 2.5, WOOD, M.DECK, 0, (r() - .5) * .14, 0);
      for (let i = 0; i < 12; i++) k.box(1.8 + r() * .35, -.05 + (r() - .5) * .1, (r() - .5) * 2.3, .5 + r() * .4, .02, .035, [.45, .30, .16], M.DECK, 0, (r() - .5) * .8, (r() - .5) * .4);
    } else if (ps.type === 'chair') {
      const C = [.74, .70, .60];
      k.box(0, 0, 0, .56, .045, .50, C, M.PAINT);
      for (const x of [-.26, .26]) { k.strut([x, -.40, .21], [x, .26, .23], .025, C, M.PAINT); k.strut([x, -.40, -.23], [x, .88, -.34], .027, C, M.PAINT); k.box(x * 1.1, .27, -.02, .075, .035, .56, C, M.PAINT);
        k.shape(new THREE.TorusGeometry(.95, .024, 6, 30, .92), x, .52, 0, C, M.PAINT, 0, Math.PI / 2, -Math.PI / 2 - .46); }
      for (let i = 0; i < 5; i++) k.strut([-.19 + i * .095, .03, -.24], [-.19 + i * .095, .76, -.325], .012, C, M.PAINT);
      k.box(0, .82, -.332, .60, .13, .03, C, M.PAINT, -.13); k.strut([-.26, -.2, .22], [.26, -.2, .22], .014, C, M.PAINT);
    } else if (ps.type === 'vane') {
      k.box(0, 0, 0, 1.15, .92, .032, [.62, .60, .55], M.GALV); k.box(-.53, 0, 0, .16, .94, .042, RED, M.PAINT); k.box(.07, 0, .02, .72, .24, .006, RED, M.PAINT); k.box(.07, 0, -.02, .72, .24, .006, RED, M.PAINT);
      k.strut([.57, .04, 0], [1.9, .12, .06], .028, [.36, .37, .38], M.GALV); k.strut([.57, -.2, 0], [1.6, -.34, -.1], .016, [.36, .37, .38], M.GALV);
      for (const [x, y] of [[-.35, .3], [.28, -.28], [.4, .33]]) k.shape(new THREE.CylinderGeometry(.018, .018, .05, 8), x, y, 0, [.06, .05, .05], M.GALV, Math.PI / 2);
    }
    if (k.p.length) g.add(kitMesh(k, false));
    root.add(g);
    // how each one turns as it goes
    let q0, ax, w;
    if (ps.type === 'door') { q0 = new THREE.Quaternion().setFromEuler(new THREE.Euler(.12, .22, -.22)); ax = V(.25, 1, .35).normalize(); w = 1.55; }
    else if (ps.type === 'tire') { q0 = new THREE.Quaternion().setFromEuler(new THREE.Euler(.25, .55, 0)); ax = V(.2, .15, 1).normalize(); w = -13; }
    else if (ps.type === 'chair') { q0 = new THREE.Quaternion().setFromEuler(new THREE.Euler(.1, .5, .15)); ax = V(.45, .8, .5).normalize(); w = 3.1; }
    else if (ps.type === 'vane') { q0 = new THREE.Quaternion().setFromEuler(new THREE.Euler(.1, -.25, .3)); ax = V(.2, .55, 1).normalize(); w = 4.2; }
    else if (ps.type === 'roof') { q0 = new THREE.Quaternion().setFromEuler(new THREE.Euler(-.75, .3, .25)); ax = V(.3, .2, 1).normalize(); w = 2.6; }
    else if (ps.type === 'tin') { q0 = new THREE.Quaternion().setFromEuler(new THREE.Euler(1.05, .2, .1)); ax = V(1, .35, .25).normalize(); w = 8.5; }
    else if (ps.type === 'branch') { q0 = new THREE.Quaternion().setFromEuler(new THREE.Euler(.2, .3, .2)); ax = V(.6, .7, .4).normalize(); w = 5.5; }
    else { q0 = new THREE.Quaternion().setFromEuler(new THREE.Euler(r() * 6, r() * 6, r() * 6)); ax = V(r() - .5, r() - .5, r() - .5).normalize(); w = 6 + r() * 6; }
    const win = ps.type === 'door' ? 2.1 : ps.type === 'tire' || ps.type === 'chair' ? 1.6 : 1.15;
    return { ps, g, q0, ax, w, win, subs, ph: r() * 6 };
  });

  // ------------------------------------------------------------ birds
  const birdGeo = () => {
    // a body and two wings; aW is how far out along a wing a vertex is (signed)
    const P = [], W = [], C = [];
    const tri = (a, b, c, wa, wb, wc, ca) => { P.push(...a, ...b, ...c); W.push(wa, wb, wc); for (let i = 0; i < 3; i++) C.push(...ca); };
    const dark = [.022, .017, .014];
    const body = new THREE.SphereGeometry(.5, 8, 6).toNonIndexed().attributes.position;
    for (let i = 0; i < body.count; i += 3) tri(...[0, 1, 2].map(j => [body.getX(i + j) * .075, body.getY(i + j) * .07, body.getZ(i + j) * .2]), 0, 0, 0, dark);
    for (const s of [-1, 1]) {
      tri([s * .025, 0, .055], [s * .025, 0, -.04], [s * .13, 0, .03], .08 * s, .08 * s, .55 * s, dark);
      tri([s * .025, 0, -.04], [s * .12, 0, -.035], [s * .13, 0, .03], .08 * s, .5 * s, .55 * s, dark);
      tri([s * .13, 0, .03], [s * .12, 0, -.035], [s * .245, 0, -.045], .55 * s, .5 * s, s, dark);
    }
    tri([0, .005, -.085], [-.04, 0, -.18], [.04, 0, -.18], 0, 0, 0, dark);
    const g = new THREE.InstancedBufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('aW', new THREE.Float32BufferAttribute(W, 1)); g.setAttribute('aC', new THREE.Float32BufferAttribute(C, 3));
    return g;
  };
  {
    const N = B.birds.n, r = rng(404), g = birdGeo();
    const p0 = new Float32Array(N * 4), v0 = new Float32Array(N * 4);
    for (let i = 0; i < N; i++) {
      const lead = i < 14;
      p0.set([-26 + r() * 30 + (lead ? 6 : 0), .9 + r() * 2.2, -15 - r() * 30, lead ? -1.25 + r() * 1.0 : -.3 + r() * 1.6], i * 4);
      v0.set([1.6 + r() * 5.5, 1.5 + r() * 2.2, 8.5 + r() * 5.5, r()], i * 4);
    }
    g.setAttribute('iP', new THREE.InstancedBufferAttribute(p0, 4)); g.setAttribute('iV', new THREE.InstancedBufferAttribute(v0, 4)); g.instanceCount = N;
    const m = new THREE.Mesh(g, solidMat(`in vec3 position, aC; in float aW; in vec4 iP, iV; out vec3 vCol;
      void main(){
        float d=uT-iP.w, ph=iV.w*40.;
        float climb=1.-exp(-max(d,0.)*1.1);
        vec3 v=iV.xyz;
        vec3 p=iP.xyz+vec3(v.x*d + sin(d*2.3+ph)*.55, v.y*climb*1.45 + v.y*max(d,0.)*.22 + sin(d*3.7+ph*2.)*.25, v.z*(d-.45*climb));
        vec3 vel=vec3(v.x+cos(d*2.3+ph)*1.2, v.y*(exp(-max(d,0.))*1.6+.22), v.z*(1.-.5*exp(-max(d,0.)*1.1)));
        vec3 f=normalize(vel), rt=normalize(cross(vec3(0.,1.,0.),f)), up=cross(f,rt);
        // beats of wing with short glides
        float gl=smoothstep(.55,.8,sin(d*2.1+ph*3.));
        float beat=sin(d*(70.+20.*iV.w)+ph);
        float lift=mix(beat*1.05, .12, gl);
        vec3 l=position*(1.05+.35*fract(ph));
        float aw=abs(aW);
        l.y+=lift*aw*.18 + sin(lift)*aw*aw*.05; l.x*=1.-.28*aw*abs(lift);
        vec3 w=p+rt*l.x+up*l.y+f*l.z;
        vP=w; vN=normalize(up-rt*sign(aW)*lift*.8); vCol=aC;
        gl_Position=projectionMatrix*viewMatrix*vec4(w,1.);
        if(d<0.||d>6.5) gl_Position=vec4(2.,2.,2.,1.);
      }`, `in vec3 vCol; void main(){ vec3 N=normalize(vN); if(!gl_FrontFacing) N=-N; O=vec4(shade(vP,N,vCol,.7,.02,.5,1.), distance(uCam,vP)); }`, {}, { side: THREE.DoubleSide }));
    m.frustumCulled = false; root.add(m);
  }
  // the meadowlark that comes back
  const lark = new THREE.Group(); root.add(lark);
  const larkW = [];
  let larkHead;
  {
    const BROWN = [.20, .125, .055], DARK = [.045, .030, .018], YEL = [.92, .60, .028], CREAM = [.52, .42, .24];
    const ell = (k, x, y, z, a, b, c, col, rx = 0) => { const g = new THREE.SphereGeometry(1, 20, 14); g.scale(a, b, c); k.shape(g, x, y, z, col, M.FLAT, rx); };
    const k = new Kit();
    ell(k, 0, .098, -.004, .048, .047, .082, BROWN, -.42);
    ell(k, 0, .088, .016, .044, .044, .064, YEL, -.50);
    ell(k, 0, .072, -.040, .033, .028, .046, CREAM, -.35);
    ell(k, 0, .118, .058, .020, .007, .010, DARK, -.9); ell(k, -.017, .130, .055, .017, .0055, .008, DARK, -.9); ell(k, .017, .130, .055, .017, .0055, .008, DARK, -.9);
    k.box(0, .076, -.108, .042, .008, .082, BROWN, M.STRAW, -.62);
    for (const x of [-.017, .017]) { k.strut([x, .060, -.006], [x, .006, .004], .0035, [.45, .24, .17], M.FLAT, .003, 5); for (const dx of [-.012, 0, .012]) k.strut([x, .006, .004], [x + dx, .002, .029], .0022, [.45, .24, .17], M.FLAT, .0016, 4); k.strut([x, .006, .004], [x, .0, -.016], .0022, [.45, .24, .17], M.FLAT, .0016, 4); }
    lark.add(kitMesh(k, false));
    larkHead = new THREE.Group(); larkHead.position.set(0, .134, .050); lark.add(larkHead);
    const h = new Kit();
    ell(h, 0, .016, .010, .027, .027, .031, BROWN);
    ell(h, 0, .004, .018, .024, .019, .024, YEL);
    ell(h, 0, .038, .006, .008, .006, .024, CREAM);
    for (const s of [-1, 1]) { ell(h, s * .014, .031, .012, .008, .0055, .022, DARK); ell(h, s * .019, .024, .022, .009, .0048, .016, CREAM); ell(h, s * .0238, .018, .021, .0046, .0046, .0046, [.006, .005, .004]); }
    const up = new THREE.ConeGeometry(.0068, .036, 8); up.rotateX(Math.PI / 2); h.shape(up, 0, .016, .054, [.28, .21, .15], M.FLAT);
    const lo = new THREE.ConeGeometry(.0048, .030, 8); lo.rotateX(Math.PI / 2);
    larkHead.add(kitMesh(h, false));
    const jaw = new THREE.Group(); jaw.position.set(0, .010, .036); larkHead.add(jaw);
    const j = new Kit(); j.shape(lo, 0, 0, .015, [.36, .27, .2], M.FLAT); jaw.add(kitMesh(j, false));
    larkHead.userData.jaw = jaw;
    for (const s of [-1, 1]) {
      const wg = new THREE.Group(); wg.position.set(s * .036, .112, .012); lark.add(wg);
      const w = new Kit();
      const g = new THREE.SphereGeometry(1, 14, 8); g.scale(.012, .028, .072); w.shape(g, s * .005, -.014, -.038, BROWN, M.STRAW, -.40);
      const g2 = new THREE.SphereGeometry(1, 10, 6); g2.scale(.006, .013, .050); w.shape(g2, s * .008, -.030, -.088, DARK, M.STRAW, -.36);
      wg.add(kitMesh(w, false)); larkW.push({ wg, s });
    }
  }
  const PERCH = V(3.15, 1.14, 4.55);
  // how far the lark's bill is open, 120 values a second from t0 (a stored curve, 1 KB)
  const song = await fetch('/assets/lark.json').then(r => r.json());
  const songAt = t => { const x = (t - song.t0) * song.hz, i = Math.floor(x); if (i < 0 || i >= song.env.length - 1) return 0; return lerp(song.env[i], song.env[i + 1], x - i); };

  function update(t, s, camera, isShadow) {
    for (const P of passes) {
      const d = t - P.ps.t;
      P.g.visible = Math.abs(d) < P.win;
      if (!P.g.visible) continue;
      const p = P.ps.p, v = P.ps.v;
      const fl = P.ps.type === 'door' ? .35 : 1;
      P.g.position.set(p[0] + v[0] * d, p[1] + v[1] * d - 1.6 * d * d + Math.sin(d * 11 + P.ph) * .10 * fl - Math.sin(P.ph) * .10 * fl,
        p[2] + v[2] * d + (Math.sin(d * 7 + P.ph * 2) - Math.sin(P.ph * 2)) * .12 * fl);
      P.g.quaternion.setFromAxisAngle(P.ax, P.w * d + (P.ps.type === 'door' ? Math.sin(d * 4.3) * .12 : 0)).multiply(P.q0);
      for (const su of P.subs) { su.m.position.copy(su.p).addScaledVector(su.drift, d); su.m.quaternion.setFromAxisAngle(su.ax, su.a0 + su.w * d); }
    }
    // the lark: flies in, lands, shakes out, sings
    const t0 = 38.55, tl = 39.42;
    lark.visible = t > t0;
    if (lark.visible) {
      const u = clamp((t - t0) / (tl - t0)), e = 1 - Math.pow(1 - u, 2.2);
      const from = V(8.6, 2.8, 1.4);
      lark.position.lerpVectors(from, PERCH, e);
      lark.position.y += Math.sin(u * Math.PI) * .45 - Math.abs(Math.sin(u * 9.4)) * .12 * (1 - u);
      const fy = Math.atan2(PERCH.x - from.x, PERCH.z - from.z);
      const sit = Math.atan2(0 - PERCH.x, 0 - PERCH.z) + 1.05;       // side-on to you, so the yellow shows
      lark.rotation.set(-.15 * Math.sin(u * Math.PI), lerp(fy, sit, smooth(.82, 1.0, u) + smooth(tl, tl + .18, t) * 0), 0);
      const flap = u < 1 ? 1 : Math.exp(-(t - tl) * 9);
      const shk = Math.exp(-Math.pow((t - 39.72) / .075, 2));
      for (const w of larkW) {
        const beat = Math.sin(t * 52) * .9 + .75;
        w.wg.rotation.set(0, w.s * (flap * .6 + shk * .1), w.s * (flap * beat * 1.35 + shk * (.5 + .45 * Math.sin(t * 95))));
        w.wg.scale.set(1, 1, 1 + flap * .45);
      }
      // head back while a phrase lasts, bill opening on each note
      let sing = smooth(song.t0 - .09, song.t0 + .06, t) * (1 - smooth(song.t0 + song.env.length / song.hz - .05, song.t0 + song.env.length / song.hz + .22, t));
      const voice = songAt(t);
      larkHead.rotation.set(-sing * .75 + (t > tl && t < 39.95 ? Math.sin(t * 9) * .12 : 0), t > tl + .25 ? (1 - sing) * (Math.round(Math.sin(t * 4.1) * 1.4) * .22) : 0, 0);
      larkHead.userData.jaw.rotation.x = voice * (.50 + .14 * Math.sin(t * 74)) + sing * .04;
      lark.scale.setScalar(1.34);
    }
  }
  return { solid: root, update };
}
