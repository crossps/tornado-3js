// THE REAPING shared helpers: asset loading, render targets, full-screen passes, raw materials, GLSL chunks
import * as THREE from 'three';

export async function loadBin(name) {
  const [hdr, buf] = await Promise.all([
    fetch(`/assets/${name}.json`).then(r => r.json()),
    fetch(`/assets/${name}.bin`).then(r => r.arrayBuffer()),
  ]);
  const T = { float32: Float32Array, uint32: Uint32Array, int16: Int16Array, int32: Int32Array, uint8: Uint8Array, uint16: Uint16Array };
  const out = {};
  for (const [k, m] of Object.entries(hdr)) {
    const n = m.shape.reduce((a, b) => a * b, 1);
    out[k] = new T[m.dtype](buf, m.off, n);
    out[k].shape = m.shape;
  }
  return out;
}

export function rt(w, h, o = {}) {
  const t = new THREE.WebGLRenderTarget(w, h, {
    type: o.type ?? THREE.HalfFloatType, format: THREE.RGBAFormat, count: o.count ?? 1,
    minFilter: o.min ?? THREE.LinearFilter, magFilter: o.mag ?? THREE.LinearFilter,
    wrapS: o.wrap ?? THREE.ClampToEdgeWrapping, wrapT: o.wrap ?? THREE.ClampToEdgeWrapping,
    depthBuffer: !!o.depth, stencilBuffer: false, generateMipmaps: !!o.mips,
  });
  for (const tx of t.textures) {
    tx.generateMipmaps = !!o.mips;
    tx.wrapS = tx.wrapT = o.wrap ?? THREE.ClampToEdgeWrapping;
    tx.minFilter = o.mips ? THREE.LinearMipmapLinearFilter : (o.min ?? THREE.LinearFilter);
    tx.magFilter = o.mag ?? THREE.LinearFilter;
    if (o.aniso) tx.anisotropy = o.aniso;
  }
  return t;
}

export const PRE = `precision highp float; precision highp int; precision highp sampler3D; precision highp sampler2D;
#define PI 3.14159265359
`;

const tri = new THREE.BufferGeometry();
tri.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3));
const triCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);

export class Pass {
  constructor(frag, uniforms = {}, opts = {}) {
    this.uniforms = uniforms;
    this.mat = new THREE.RawShaderMaterial({
      glslVersion: THREE.GLSL3, uniforms,
      vertexShader: `in vec3 position; out vec2 vUv; void main(){ vUv=position.xy*0.5+0.5; gl_Position=vec4(position.xy,0.,1.); }`,
      fragmentShader: PRE + frag, depthTest: false, depthWrite: false, ...opts,
    });
    this.scene = new THREE.Scene();
    const m = new THREE.Mesh(tri, this.mat); m.frustumCulled = false; this.scene.add(m);
    this.mesh = m;
  }
  render(r, target) { r.setRenderTarget(target); r.render(this.scene, triCam); }
}

/** shader material in GLSL3 with three's matrices */
export function mat(vert, frag, uniforms, opts = {}) {
  return new THREE.RawShaderMaterial({
    glslVersion: THREE.GLSL3, uniforms,
    vertexShader: PRE + `uniform mat4 modelMatrix, modelViewMatrix, viewMatrix, projectionMatrix; uniform mat3 normalMatrix; uniform vec3 cameraPosition;\n` + vert,
    fragmentShader: PRE + `uniform mat4 viewMatrix, projectionMatrix; uniform vec3 cameraPosition;\n` + frag,
    ...opts,
  });
}

export const NOISE = `
// the same value noise on an integer hash: exact on every lattice line, for patterns that scroll a long way
float ihash(ivec2 q){ uint h=uint(q.x)*0x27d4eb2du ^ uint(q.y)*0x165667b1u; h^=h>>15u; h*=0x2c1b3c6du; h^=h>>12u; h*=0x297a2d39u; h^=h>>15u; return float(h>>8u)*(1./16777216.); }
float vnI(vec2 p){ vec2 i=floor(p), f=p-i; f=f*f*(3.-2.*f); ivec2 k=ivec2(i);
  return mix(mix(ihash(k),ihash(k+ivec2(1,0)),f.x),mix(ihash(k+ivec2(0,1)),ihash(k+ivec2(1,1)),f.x),f.y); }
float fbI(vec2 p){ float s=0.,a=.5; for(int i=0;i<4;i++){ s+=a*vnI(p); p=mat2(1.6,1.2,-1.2,1.6)*p+7.1; a*=.5;} return s; }
float hash12(vec2 p){ vec3 p3=fract(vec3(p.xyx)*.1031); p3+=dot(p3,p3.yzx+33.33); return fract((p3.x+p3.y)*p3.z); }
float hash13(vec3 p3){ p3=fract(p3*.1031); p3+=dot(p3,p3.zyx+31.32); return fract((p3.x+p3.y)*p3.z); }
vec2 hash22(vec2 p){ vec3 p3=fract(vec3(p.xyx)*vec3(.1031,.1030,.0973)); p3+=dot(p3,p3.yzx+33.33); return fract((p3.xx+p3.yz)*p3.zy); }
vec3 hash31(float p){ vec3 p3=fract(vec3(p)*vec3(.1031,.1030,.0973)); p3+=dot(p3,p3.yzx+33.33); return fract((p3.xxy+p3.yzz)*p3.zyx); }
float vn(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.-2.*f);
  return mix(mix(hash12(i),hash12(i+vec2(1,0)),f.x),mix(hash12(i+vec2(0,1)),hash12(i+vec2(1,1)),f.x),f.y); }
float fb2(vec2 p){ float s=0.,a=.5; for(int i=0;i<4;i++){ s+=a*vn(p); p=mat2(1.6,1.2,-1.2,1.6)*p+7.1; a*=.5;} return s; }
`;


export async function loadRaw(url) { return new Uint8Array(await (await fetch(url)).arrayBuffer()); }
export const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
export const smooth = (a, b, x) => { const u = clamp((x - a) / (b - a)); return u * u * (3 - 2 * u); };
export const lerp = (a, b, k) => a + (b - a) * k;
export function rng(seed) { let s = (seed * 2654435761) >>> 0 || 1; return () => { s ^= s << 13; s >>>= 0; s ^= s >>> 17; s ^= s << 5; s >>>= 0; return s / 4294967296; }; }
