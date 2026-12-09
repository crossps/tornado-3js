// lightning channels (far strikes, the ones that crawl round the inside of the funnel) and the arcs off the power line
import * as THREE from 'three';
import { mat, NOISE, rng, lerp } from './lib.js';
import { G, COMMON } from './common.js';
import { Rf, Ri } from './clock.js';

const V = (x, y, z) => new THREE.Vector3(x, y, z);

function crooked(a, b, levels, amp, r) {
  let pts = [a.clone(), b.clone()];
  for (let l = 0; l < levels; l++) {
    const out = [pts[0]];
    for (let i = 1; i < pts.length; i++) {
      const p = pts[i - 1], q = pts[i], L = p.distanceTo(q);
      const m = p.clone().lerp(q, .38 + r() * .24).add(V(r() - .5, r() - .5, r() - .5).multiplyScalar(L * amp));
      out.push(m, q);
    }
    pts = out; amp *= .93;
  }
  return pts;
}

export async function make(ctx) {
  const B = ctx.clock.B, fx = new THREE.Group();
  const A = [], Bq = [], P = [];          // segment ends; width, strength, channel index, kind
  const channels = [];                     // what drives each one
  const seg = (a, b, w, k, ch, kind) => { A.push(a.x, a.y, a.z); Bq.push(b.x, b.y, b.z); P.push(w, k, ch, kind); };
  const path = (pts, w, k, ch, kind, taper = 0) => { for (let i = 1; i < pts.length; i++) { const u = i / (pts.length - 1); seg(pts[i - 1], pts[i], w * (1 - taper * u), k * (1 - taper * u * .8), ch, kind); } };

  B.lightning.forEach((b) => {
    const r = rng(b.seed * 13 + 3), ch = channels.length;
    channels.push({ bolt: b });
    if (b.kind === 'eye') {
      const [a0, h0, a1, h1] = b.pol, c = b.c;
      const at = (a, h, rr) => V(c[0] + Math.cos(a) * Ri(h) * rr, h, c[1] + Math.sin(a) * Ri(h) * rr);
      const crawl = (a, h, A1, H1, n, w, k, taper) => {
        // jitter in angle, height and depth, built up by halving
        let pts = [[a, h, .78], [A1, H1, .80]];
        let da = .24, dh = 34, dr = .07;
        for (let l = 0; l < n; l++) {
          const out = [pts[0]];
          for (let i = 1; i < pts.length; i++) { const p = pts[i - 1], q = pts[i], u = .38 + r() * .24; out.push([lerp(p[0], q[0], u) + (r() - .5) * da, lerp(p[1], q[1], u) + (r() - .5) * dh, Math.min(.86, Math.max(.70, lerp(p[2], q[2], u) + (r() - .5) * dr))], q); }
          pts = out; da *= .54; dh *= .56; dr *= .6;
        }
        const v = pts.map(p => at(p[0], Math.max(.5, p[1]), p[2]));
        path(v, w, k, ch, 1, taper);
        return pts;
      };
      const main = crawl(a0, h0, a1, h1, 7, .26, 1, 0);
      for (let i = 0; i < 11; i++) {
        const s = main[Math.floor(r() * (main.length - 12)) + 4];
        const br = crawl(s[0], s[1], s[0] + (r() - .5) * 1.15 + Math.sign(a1 - a0) * .2, s[1] + (r() - .38) * 105, 5, .11, .5, .75);
        if (r() < .6) { const t = br[Math.floor(r() * 20) + 6]; crawl(t[0], t[1], t[0] + (r() - .5) * .6, t[1] + (r() - .5) * 55, 4, .06, .3, .8); }
      }
    } else {
      const a = V(...b.a), c = V(...b.b);
      const main = crooked(c, b.kind === 'cg' ? a : a, 8, .30, r);
      path(main, .62, 1, ch, 0);
      const n = b.kind === 'cg' ? 8 : 12;
      for (let i = 0; i < n; i++) {
        const s = main[Math.floor(r() * (main.length * .75)) + 4];
        const L = 45 + r() * 130;
        const d = b.kind === 'cg' ? V(r() - .5, -.25 - r() * .8, r() - .5) : V(r() - .5, (r() - .62) * .8, r() - .5);
        const br = crooked(s, s.clone().addScaledVector(d.normalize(), L), 6, .34, r);
        path(br, .30, .42, ch, 0, .8);
        if (r() < .5) { const t = br[Math.floor(r() * br.length * .7)]; path(crooked(t, t.clone().add(V((r() - .5) * 60, -r() * 55, (r() - .5) * 60)), 4, .36, r), .16, .22, ch, 0, .8); }
      }
    }
  });
  // arcs: three shapes each, shown in turn so it chatters
  B.arcs.forEach((a) => {
    const r = rng(a.seed * 7 + 1), high = a.p[1] > 7;
    for (let v = 0; v < 3; v++) {
      const ch = channels.length;
      channels.push({ arc: a, v });
      const o = V(...a.p);
      for (let i = 0; i < (high ? 4 : 2); i++) {
        const p = o.clone().add(V((r() - .5) * 2.0, (high ? .55 : 0) + (r() - .5) * .5, (r() - .5) * .6));
        const q = o.clone().add(V((r() - .5) * 3.4, (high ? -.3 : -1.6) - r() * 1.7, (r() - .5) * 4.5));
        if (q.y < .05) q.y = .05;
        path(crooked(p, q, 4, .55, r), .028, 1, ch, 2, .3);
      }
      seg(o, o.clone().add(V(0, .01, 0)), 1.5, .13, ch, 3);       // the ball of glare
    }
  });

  const NC = channels.length, NS = A.length / 3;
  const intens = new Float32Array(NC);
  const itex = new THREE.DataTexture(intens, NC, 1, THREE.RedFormat, THREE.FloatType); itex.needsUpdate = true;
  const quad = new THREE.BufferGeometry();
  quad.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, -1, 0, 1, 1, 0, -1, 1, 0], 3));
  const g = new THREE.InstancedBufferGeometry();
  g.setAttribute('position', quad.attributes.position);
  g.setAttribute('iA', new THREE.InstancedBufferAttribute(new Float32Array(A), 3)); g.setAttribute('iB', new THREE.InstancedBufferAttribute(new Float32Array(Bq), 3));
  g.setAttribute('iP', new THREE.InstancedBufferAttribute(new Float32Array(P), 4)); g.instanceCount = NS;
  const uPixW = { value: .001 };
  const u = Object.assign({}, G, { uPixW, tSolid: { value: ctx.tSolid }, uI: { value: itex } });
  const m = new THREE.Mesh(g, mat(NOISE + COMMON + `
    in vec3 position, iA, iB; in vec4 iP; uniform float uPixW; uniform sampler2D uI;
    out vec2 vQ; out vec3 vP; out float vD, vK, vCore; flat out int vKind;
    void main(){
      float I=texelFetch(uI, ivec2(int(iP.z+.5),0), 0).r*iP.y;
      if(I<.002){ gl_Position=vec4(2.,2.,2.,1.); return; }
      int kind=int(iP.w+.5);
      vec3 a=iA, b=iB, mid=(a+b)*.5; float d=distance(mid,uCam);
      vec3 ax=b-a; float l=length(ax); ax/=max(l,1e-5);
      float core=max(iP.x, d*uPixW*.62);
      float W= kind==3? iP.x*2.4 : max(core*9., d*uPixW*9.);
      vec3 s=normalize(cross(ax,uCam-mid)+1e-6);
      vec3 p;
      if(kind==3){ vec3 E=normalize(uCam-mid); s=normalize(cross(vec3(0.,1.,0.),E)); vec3 up=cross(E,s); p=mid+(s*position.x+up*position.y)*W; }
      else p=(position.y<0.? a-ax*core*.5 : b+ax*core*.5)+s*position.x*W;
      vQ=position.xy; vP=p; vD=d; vKind=kind; vCore=core/W;
      float k=I*min(1.,iP.x/core*1.7+.12);
      // far strikes can be behind the funnel, or inside it
      if(kind==0){ float n=0.; for(int i=2;i<=10;i++){ vec3 q=mix(uCam,mid,float(i)/10.); if(q.y<540.){ float rr=length(q.xz-axisAt(q.y)); n+=smoothstep(1.12,.78, rr/(Rf(q.y)*uRs)); } }
        k*=exp(-n*.85)*mix(1.,.16,smoothstep(455.,590.,mid.y)); k*=1.-.85*min(uDust,1.); }
      if(kind==1) k*=mix(1.,.2,smoothstep(500.,600.,mid.y));
      vK=k;
      gl_Position=projectionMatrix*viewMatrix*vec4(p,1.);
    }`, NOISE + COMMON + `
    uniform sampler2D tSolid; in vec2 vQ; in vec3 vP; in float vD, vK, vCore; flat in int vKind; layout(location=0) out vec4 O;
    void main(){
      float s=texelFetch(tSolid, ivec2(gl_FragCoord.xy), 0).a; if(vD>s+(vKind>=2? 1.5:.05)) discard;
      vec3 col;
      if(vKind==3){ float r=length(vQ); col=ARCCOL*vK*(exp(-r*r*34.)*26.+exp(-r*4.2)*3.2)*smoothstep(1.,.6,r); col+=vec3(1.)*vK*exp(-r*r*120.)*60.; }
      else {
        float x=abs(vQ.x);
        float c=exp(-pow(x/max(vCore,1e-3),2.)*1.3), gl=exp(-x*5.0)*(1.-x)*.19;
        vec3 tint= vKind==2? ARCCOL : BOLTCOL;
        col=(mix(tint,vec3(1.),.72)*c*(vKind==2? 22.:30.) + tint*gl*(vKind==2? 7.:6.))*vK*(1.-smoothstep(.75,1.,abs(vQ.y))*.5);
      }
      O=vec4(col,0.);
    }`, u, { transparent: true, depthTest: false, depthWrite: false, side: THREE.DoubleSide, blending: THREE.CustomBlending,
      blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor }));
  m.frustumCulled = false; m.renderOrder = 30; fx.add(m);

  function update(t, s, camera) {
    uPixW.value = 2 * Math.tan(camera.fov * Math.PI / 360) / ctx.H;
    channels.forEach((c, i) => {
      if (c.bolt) intens[i] = ctx.clock.boltI(c.bolt, t) * ctx.look.fl;
      else intens[i] = (Math.floor(t * 41 + c.arc.seed) % 3 + 3) % 3 === c.v ? ctx.clock.arcI(c.arc, t) * 1.25 : 0;
    });
    itex.needsUpdate = true;
  }
  return { fx, update };
}
