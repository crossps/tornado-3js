// reads beats.json (written by tools/timeline.py) and answers "what is true at time t"
import * as THREE from 'three';
import { clamp } from './lib.js';

export async function makeClock() {
  const B = await (await fetch('/beats.json')).json();
  const HZ = B.hz, K = B.track, last = K.cx.length - 1;
  const v = (name, t) => {
    const a = K[name], x = clamp(t * HZ, 0, last), i = Math.min(Math.floor(x), last - 1), f = x - i;
    return a[i] + (a[i + 1] - a[i]) * f;
  };
  const e = new THREE.Euler(0, 0, 0, 'YXZ');
  const D = Math.PI / 180;
  function at(t) {
    const s = { t };
    for (const k in K) s[k] = v(k, t);
    e.set(s.pitch * D, -s.yaw * D, s.roll * D);
    s.camP = new THREE.Vector3(s.camx, s.camy, s.camz);
    s.camQ = new THREE.Quaternion().setFromEuler(e);
    return s;
  }
  // one discharge: a fast rise and a decay that never climbs again (flash safety)
  const pulse = (dt, tau) => dt < 0 ? 0 : dt < .035 ? dt / .035 : Math.exp(-(dt - .035) / tau);
  const boltI = (b, t) => b.I * pulse(t - b.t, b.kind === 'eye' ? .2 : .15);
  const arcI = (a, t) => {
    const dt = t - a.t;
    if (dt < 0 || dt > .9) return 0;
    const buzz = .82 + .18 * Math.sin(dt * 260) * Math.sin(dt * 91);
    return a.I * pulse(dt, .2) * buzz;
  };
  return { B, at, v, boltI, arcI };
}

// the funnel's shape, the same numbers as tools/timeline.py and the shaders
export const Rf = h => 103 - 26 * Math.exp(-(((h - 105) / 95) ** 2)) + 104 * (Math.max(h, 0) / 450) ** 2.3 + 270 * Math.max(0, (h - 420) / 150) ** 2;
export const Ri = h => 57 + 70 * Math.max(h / 560, 0) ** 1.35;
