// THE REAPING: one pure function from frame number to picture. beats.json holds the only clock.
import * as THREE from 'three';
import { rt, Pass, loadRaw, clamp, smooth } from './lib.js';
import { makeClock } from './clock.js';
import { G, SUN } from './common.js';
import { makeVolume } from './volume.js';
import { makePost } from './post.js';

const qs = new URLSearchParams(location.search);
const W = +(qs.get('w') || 1920), H = Math.round(W * 9 / 16);
const SPP = +(qs.get('spp') || 4);
const SHUTTER = 1 / 105;

const canvas = document.getElementById('c');
canvas.width = W; canvas.height = H;
const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, preserveDrawingBuffer: true, powerPreference: 'high-performance', alpha: false });
renderer.setPixelRatio(1); renderer.setSize(W, H, false);
renderer.autoClear = false;
renderer.outputColorSpace = THREE.LinearSRGBColorSpace;

const look = { expo: 1.0, bloom: .085, fl: 1.0, warm: 1.0 };

async function noiseTextures() {
  const [a, b] = await Promise.all([loadRaw('/assets/n3.bin'), loadRaw('/assets/n2.bin')]);
  const n3 = new THREE.Data3DTexture(a, 128, 128, 128);
  n3.format = THREE.RGBAFormat; n3.type = THREE.UnsignedByteType;
  n3.wrapS = n3.wrapT = n3.wrapR = THREE.RepeatWrapping;
  n3.minFilter = THREE.LinearMipmapLinearFilter; n3.magFilter = THREE.LinearFilter; n3.generateMipmaps = true; n3.unpackAlignment = 1; n3.needsUpdate = true;
  const n2 = new THREE.DataTexture(b, 1024, 1024, THREE.RGBAFormat, THREE.UnsignedByteType);
  n2.wrapS = n2.wrapT = THREE.RepeatWrapping; n2.minFilter = THREE.LinearMipmapLinearFilter; n2.magFilter = THREE.LinearFilter;
  n2.generateMipmaps = true; n2.anisotropy = 8; n2.needsUpdate = true;
  return { n3, n2 };
}

async function boot() {
  const clock = await makeClock();
  const { n3, n2 } = await noiseTextures();
  G.uN3.value = n3; G.uN2.value = n2;

  const camera = new THREE.PerspectiveCamera(55, W / H, .06, 4000);
  const rtSolid = rt(W, H, { depth: true, type: THREE.FloatType, min: THREE.NearestFilter, mag: THREE.NearestFilter });
  const rtVol = rt(W, H);
  const rtAcc = rt(W, H);

  // the low sun's shadows of everything that stands: one map a frame
  const SW = 4096, SH = 2048;
  const rtShadow = new THREE.WebGLRenderTarget(SW, SH, { depthBuffer: true });
  rtShadow.depthTexture = new THREE.DepthTexture(SW, SH, THREE.UnsignedIntType);
  const noShadow = new THREE.DataTexture(new Uint8Array([255, 255, 255, 255]), 1, 1); noShadow.needsUpdate = true;
  const sunCam = new THREE.OrthographicCamera(-95, 95, 19, -19, 1, 520);
  sunCam.position.copy(SUN).multiplyScalar(230).add(new THREE.Vector3(2, 3, -34)); sunCam.lookAt(2, 3, -34); sunCam.updateMatrixWorld(true);
  const shadowM = new THREE.Matrix4().multiplyMatrices(sunCam.projectionMatrix, sunCam.matrixWorldInverse);

  const ctx = { renderer, camera, clock, G, W, H, tSolid: rtSolid.texture, look };
  const scene = new THREE.Scene(), fx = new THREE.Scene();
  const mods = [];
  for (const name of (qs.has('mods') ? qs.get('mods') : 'farm,wheat,debris,particles,bolts').split(',')) {
    if (!name) continue;
    const m = await import(`./${name}.js`);
    const o = await m.make(ctx);
    if (o.solid) scene.add(o.solid);
    if (o.fx) fx.add(o.fx);
    mods.push(o);
  }

  const volume = makeVolume();
  volume.uniforms.tSolid.value = rtSolid.texture;
  const post = makePost(W, H);
  const copyAdd = new Pass(`uniform sampler2D t; uniform float k; in vec2 vUv; layout(location=0) out vec4 O;
    void main(){ vec3 v=textureLod(t,vUv,0.).rgb; if(!(v.r+v.g+v.b>=0.&&v.r+v.g+v.b<1e5)) v=vec3(0.); O=vec4(v*k,1.); }`,
    { t: { value: null }, k: { value: 1 } }, { blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, transparent: true });

  const N = clock.B.n, FPS = clock.B.fps;
  const inv = new THREE.Matrix4();

  function lights(t) {
    const bl = clock.B.lightning.map(b => [clock.boltI(b, t), b]).filter(x => x[0] > .002).sort((a, b) => b[0] - a[0]);
    for (let i = 0; i < 2; i++) {
      const q = bl[i];
      if (q) { G.uBA.value[i].fromArray(q[1].a); G.uBB.value[i].fromArray(q[1].b); G.uBI.value[i] = q[0] * look.fl; } else G.uBI.value[i] = 0;
    }
    const ar = clock.B.arcs.map(a => [clock.arcI(a, t), a]).filter(x => x[0] > .002).sort((a, b) => b[0] - a[0]);
    for (let i = 0; i < 3; i++) {
      const q = ar[i];
      if (q) G.uArc.value[i].set(q[1].p[0], q[1].p[1], q[1].p[2], q[0] * look.fl); else G.uArc.value[i].set(0, -100, 0, 0);
    }
  }

  function place(t, jx, jy) {
    const s = clock.at(t);
    camera.position.copy(s.camP); camera.quaternion.copy(s.camQ); camera.fov = s.fov;
    camera.updateProjectionMatrix();
    camera.projectionMatrix.elements[8] += jx * 2 / W; camera.projectionMatrix.elements[9] += jy * 2 / H;
    camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert();
    camera.updateMatrixWorld(true);
    G.uT.value = t; G.uRs.value = s.rs; G.uSpin.value = s.spin; G.uRise.value = s.rise; G.uSun.value = s.sun; G.uInWall.value = s.inWall;
    G.uInEye.value = s.inEye; G.uDust.value = s.dust; G.uLeanK.value = s.lean; G.uWSpd.value = s.wspd; G.uRain.value = s.rain;
    G.uHail.value = s.hail; G.uWet.value = s.wet; G.uRainbow.value = s.rainbow; G.uRope.value = s.rope;
    G.uC.value.set(s.cx, s.cz); G.uAdv.value.set(s.advx, s.advz); G.uWind.value.set(s.wx, s.wz); G.uCam.value.copy(camera.position);
    lights(t);
    return s;
  }

  function shadows(t) {
    G.uShadow.value = noShadow;
    place(t, 0, 0);
    for (const m of mods) if (m.update) m.update(t, clock.at(t), camera, true);
    const swapped = [];
    scene.traverse(o => {
      if (!o.isMesh) return;
      if (o.userData.shadow) { swapped.push([o, o.material, o.frustumCulled]); o.material = o.userData.shadow; o.frustumCulled = false; }
      else if (o.visible) { swapped.push([o, null, o.frustumCulled]); o.visible = false; }
    });
    renderer.setRenderTarget(rtShadow); renderer.setClearColor(0xffffff, 1); renderer.clear(true, true, false);
    renderer.render(scene, sunCam);
    for (const [o, mm, fc] of swapped) { if (mm) { o.material = mm; o.frustumCulled = fc; } else o.visible = true; }
    G.uShadow.value = rtShadow.depthTexture; G.uShadowM.value.copy(shadowM);
  }

  function sample(t, jx, jy, seed) {
    const s = place(t, jx, jy);
    for (const m of mods) if (m.update) m.update(t, s, camera, false);
    renderer.setRenderTarget(rtSolid); renderer.setClearColor(0x000000, 1e5); renderer.clear(true, true, false);
    renderer.render(scene, camera);
    inv.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse).invert();
    volume.uniforms.uInvVP.value.copy(inv);
    volume.uniforms.uPix.value = 2 * Math.tan(camera.fov * Math.PI / 360) / H;
    volume.uniforms.uSeed.value = seed;
    volume.render(renderer, rtVol);
    renderer.setRenderTarget(rtVol); renderer.clear(false, true, false);
    renderer.render(fx, camera);
  }

  // how far the picture swings while the shutter is open: where it is a lot, take more samples
  function motionPx(tc) {
    const a = clock.at(Math.max(0, tc - SHUTTER / 2)), b = clock.at(tc + SHUTTER / 2);
    return a.camQ.angleTo(b.camQ) * H / 2 / Math.tan(a.fov * Math.PI / 360);
  }
  const halton = (i, b) => { let f = 1, r = 0; while (i > 0) { f /= b; r += f * (i % b); i = Math.floor(i / b); } return r; };

  function showFrame(f, opts = {}) {
    f = clamp(Math.round(f), 0, N - 1);
    const tc = f / FPS;
    let spp = opts.spp ?? SPP;
    const sc = clock.at(tc);
    if (spp >= 4) {
      let want = spp + (sc.dust > .2 ? 2 : 0);
      // something big going past close: enough samples that it smears instead of repeating
      let need = 0;
      for (const p of clock.B.passes) {
        const dt = Math.abs(tc - p.t); if (dt > .3) continue;
        const speed = Math.hypot(...p.v), near = Math.max(1.5, Math.hypot(p.p[0], p.p[1] - 1.66, p.p[2]) - .5);
        need = Math.max(need, dt < .18 ? clamp(speed / near * SHUTTER * H * .87 / 3.6, 9, 28) : 9);
      }
      want = Math.max(want, Math.round(need));
      spp = Math.round(clamp(motionPx(tc) / 2.4, want, Math.max(12, want)));
    }
    shadows(tc);
    renderer.setRenderTarget(rtAcc); renderer.setClearColor(0, 1); renderer.clear(true, false, false);
    for (let k = 0; k < spp; k++) {
      const t = Math.max(0, tc + (spp > 1 ? ((k + .5) / spp - .5) * SHUTTER : 0));
      const j = spp > 1 ? [halton(k + 1, 2) - .5, halton(k + 1, 3) - .5] : [0, 0];
      sample(t, j[0], j[1], (f * 13 + k) % 1024);
      copyAdd.uniforms.t.value = rtVol.texture; copyAdd.uniforms.k.value = 1 / spp; copyAdd.render(renderer, rtAcc);
    }
    const s = place(tc, 0, 0);
    const u = post.uniforms;
    u.uMud.value = clamp(s.dust); u.uExpo.value = look.expo * s.expo * (1 + .34 * clamp(s.dust)); u.uBloom.value = look.bloom; u.uWarm.value = look.warm; u.uTime.value = tc; u.uSeed.value = (f % 997) + 1;
    const lens = clamp(.75 * s.inWall + .35 * s.rain + .4 * s.wet * smooth(31.5, 33, tc) * (1 - smooth(33.4, 36, tc)));
    u.uDrops.value = lens * .8 * (1 - .75 * s.inEye) * smooth(9, 12, tc) * (1 - smooth(34.2, 36.4, tc));
    u.uGrit.value = clamp(s.dust * .9) * (1 - s.inEye);
    const right = new THREE.Vector3(1, 0, 0).applyQuaternion(s.camQ);
    u.uBlow.value.set(clamp((right.x * s.wx + right.z * s.wz) / 38, -2.4, 2.4), -.55);
    u.uCA.value = .007 + .011 * Math.min(s.shake, 1.6);
    u.uFade.value = smooth(clock.B.T.fade0, clock.B.T.fade1 - .02, tc);
    post.render(renderer, rtAcc);
    return f;
  }

  const gl = renderer.getContext();
  const pixels = new Uint8Array(W * H * 4);
  async function send(f, url, opts) {
    showFrame(f, opts);
    renderer.setRenderTarget(null);
    gl.readPixels(0, 0, W, H, gl.RGBA, gl.UNSIGNED_BYTE, pixels);
    const res = await fetch(url, { method: 'POST', body: pixels });
    if (!res.ok) throw new Error('frame rejected ' + res.status);
  }
  const dbg = gl.getExtension('WEBGL_debug_renderer_info');
  showFrame(0, { spp: 1 });
  return {
    N, W, H, FPS, clock, look, showFrame, send, renderer, G, scene, camera,
    png: () => canvas.toDataURL('image/png'),
    gpu: dbg ? gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL) : '?',
    finish: () => { gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(4)); },
  };
}

window.filmReady = boot().then(async film => {
  window.film = film;
  if (qs.has('t')) film.showFrame(+qs.get('t') * 60);
  if (qs.has('play')) { const t0 = performance.now(), from = +(qs.get('from') || 0); const tick = () => { const t = from + (performance.now() - t0) / 1000; film.showFrame(Math.min(t * 60, film.N - 1), { spp: 1 }); if (t < 42) requestAnimationFrame(tick); }; tick(); }
  return true;
}).catch(e => { console.error(e && e.stack || e); window.filmError = String(e && e.stack || e); throw e; });
