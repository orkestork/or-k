// "Ocean of light": the dome becomes the sea seen from below, a luminous orca swims through the hall,
// a kinetic sculpture hangs over the lobby and a 26-second show brings everything together.
// Everything moves on the GPU: the CPU only updates a handful of uniforms per frame.
import * as THREE from 'three';
import { scene, LOW, world, bloom, renderer } from './core.js';
import { HALL, ISLANDS } from './terrain.js';

const SHOW_SECS = 26, U = { t: { value: 0 }, show: { value: 0 }, u0: { value: 0.6 }, dive: { value: 0 }, px: { value: 1 } };
const ss = (a, b, x) => { const k = Math.min(1, Math.max(0, (x - a) / (b - a))); return k * k * (3 - 2 * k); };
const state = { at: -1, floor: null, beams: [], hooks: {}, fired: new Set(), cool: 0, bloom: 0.32, exposure: 0.9 };

// ---------- the path every part of the orca follows ----------
const pathR = (d) => 21 + (13.2 - 21) * d;
const PATH = /* glsl */`
  uniform float t, u0, dive;
  float pathR(){ return mix(21.0, 13.2, dive); }
  vec3 path(float u){ float R = pathR() + sin(u * 2.0) * mix(2.4, 0.7, dive);
    return vec3(cos(u) * R, mix(14.6, 6.6, dive) + sin(u * 3.0) * mix(1.6, 0.8, dive), sin(u) * R); }
  void frame(float u, out vec3 c, out vec3 T, out vec3 S, out vec3 Up){
    c = path(u); T = normalize(path(u + 0.02) - path(u - 0.02)); S = normalize(cross(vec3(0.0, 1.0, 0.0), T)); Up = cross(T, S); }
  // body space (x side, y up, z metres behind the nose) -> world, bending along the path with the tail beating up and down
  vec3 swim(vec3 b, out vec3 T, out vec3 S, out vec3 Up){
    vec3 c; frame(u0 - b.z / pathR(), c, T, S, Up); float s = b.z / 15.0;
    return c + S * b.x + Up * (b.y + sin(t * 2.5 - s * 4.2) * 1.25 * s * s); }`;

export function orcaGeometry() {
  const L = 15, keys = [[0, 0.1], [0.025, 0.5], [0.07, 0.86], [0.14, 1.22], [0.27, 1.66], [0.4, 1.8], [0.55, 1.52], [0.7, 0.98], [0.84, 0.5], [0.94, 0.28], [1, 0.2]];
  const rad = (s) => { let i = 1; while (i < keys.length - 1 && s > keys[i][0]) i++; const [a, ra] = keys[i - 1], [b, rb] = keys[i], k = ss(0, 1, (s - a) / (b - a)) * 0.35 + 0.65 * (s - a) / (b - a); return ra + (rb - ra) * k; };
  const pos = [], nor = [], info = [], idx = [];      // info: s along the body, part (0 body, 1 fin)
  const RINGS = 72, SEG = 36;
  for (let i = 0; i <= RINGS; i++) {
    const s = i / RINGS, r = rad(s), slope = (rad(Math.min(1, s + 0.01)) - rad(Math.max(0, s - 0.01))) / (0.02 * L);
    for (let j = 0; j <= SEG; j++) {
      const a = j / SEG * Math.PI * 2, x = Math.cos(a), y = Math.sin(a), peduncle = ss(0.7, 0.95, s);
      pos.push(x * r * (0.94 - peduncle * 0.35), y * r * (0.98 + peduncle * 0.35), s * L);
      const n = new THREE.Vector3(x, y, -slope).normalize(); nor.push(n.x, n.y, n.z); info.push(s, 0);
      if (i < RINGS && j < SEG) { const k = i * (SEG + 1) + j; idx.push(k, k + SEG + 1, k + 1, k + 1, k + SEG + 1, k + SEG + 2); }
    }
  }
  // fins: a lens-shaped sheet given by fn(along span 0..1, along chord 0..1) and a flat normal
  const fin = (fn, n, thick) => {
    const A = 14, B = 10;
    for (const side of [1, -1]) {
      const base = pos.length / 3;
      for (let i = 0; i <= A; i++) for (let j = 0; j <= B; j++) {
        const u = i / A, v = j / B, p = fn(u, v), h = Math.sin(v * Math.PI) * thick * (1 - u * 0.8) * side;
        pos.push(p[0] + n[0] * h, p[1] + n[1] * h, p[2] + n[2] * h); nor.push(n[0] * side, n[1] * side, n[2] * side); info.push(p[2] / L, 1);
        if (i < A && j < B) { const k = base + i * (B + 1) + j; idx.push(k, k + B + 1, k + 1, k + 1, k + B + 1, k + B + 2); }
      }
    }
  };
  fin((u, v) => [0, 1.55 + u * 2.7, 5.3 + u * 1.55 + (v * 2.1) * (1 - u * 0.86) + Math.sin(u * 3) * 0.12], [1, 0, 0], 0.17);                                     // dorsal
  for (const s of [-1, 1]) {
    const w = (u) => Math.sin(Math.min(1, u * 0.82 + 0.22) * Math.PI) ** 0.6;
    fin((u, v) => [s * (1.15 + u * 2.35), -0.75 - u * 1.15, 3.3 + u * 0.95 + (v - 0.35) * 1.65 * w(u)], [s * 0.44, 0.9, 0], 0.13);                              // paddles
    fin((u, v) => [s * u * 2.5, 0.05, 14.3 + u * 1.25 + v * 1.45 * (1 - u) ** 0.75 - (1 - u) * 0.1 * v], [0, 1, 0], 0.1);                                      // flukes
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); g.setAttribute('info', new THREE.Float32BufferAttribute(info, 2)); g.setIndex(idx);
  return g;
}

export const ORCA_FS = `uniform float t, show; varying vec3 vN, vW, vB, vN0; varying vec2 vI;
      float spot(vec2 p, vec2 c, vec2 r){ return 1.0 - smoothstep(0.85, 1.0, length((p - c) / r)); }
      void main(){
        float s = vI.x; vec3 V = normalize(cameraPosition - vW), N = normalize(vN); if (dot(N, V) < 0.0) N = -N;
        // the real pattern: white chin and belly with a flank lobe, eye patch, grey saddle
        float lobe = exp(-pow((s - 0.63) / 0.055, 2.0));
        float w = (1.0 - smoothstep(-0.03, 0.03, vN0.y - mix(-0.62, -0.02, lobe))) * smoothstep(0.012, 0.03, s) * (1.0 - smoothstep(0.7, 0.73, s));
        w = max(w, (1.0 - smoothstep(-0.03, 0.03, vN0.y + 0.18)) * (1.0 - smoothstep(0.08, 0.15, s)));
        w = max(w, spot(vec2(s, vN0.y), vec2(0.135, 0.34), vec2(0.045, 0.17)));
        float saddle = spot(vec2(s, vN0.y), vec2(0.55, 0.9), vec2(0.075, 0.3)) * 0.35;
        w = mix(w, vN0.y < -0.5 && s > 0.93 ? 0.9 : 0.0, vI.y); saddle *= 1.0 - vI.y;
        float eye = spot(vec2(vB.z, vB.y), vec2(1.32, 0.02), vec2(0.1, 0.1)) * (1.0 - vI.y);
        float top = 0.5 + 0.5 * N.y, f = pow(1.0 - max(dot(N, V), 0.0), 2.6);
        vec3 c = mix(vec3(0.012, 0.014, 0.045), vec3(0.46, 0.54, 0.76), max(w, saddle)) * (0.4 + 0.75 * mix(top, 1.0, w * 0.6));
        // light through the water running along its back
        float ca = pow(0.5 + 0.5 * sin(vW.x * 1.7 + sin(vW.z * 1.3 + t * 1.1) * 1.6 + t * 0.9), 7.0) + pow(0.5 + 0.5 * sin(vW.z * 1.9 + sin(vW.x * 1.1 - t * 0.8) * 1.7), 7.0);
        float nr = mix(0.22, 1.0, smoothstep(9.0, 24.0, distance(cameraPosition, vW)));      // from the saddle you see its real skin
        c += nr * vec3(0.25, 0.55, 1.0) * ca * smoothstep(0.35, 1.0, top) * (0.16 + show * 0.25);
        c += vec3(0.2, 0.4, 0.75) * ca * w * (1.0 - top) * 0.3;                        // and bounced up from the floor onto the belly
        c += mix(vec3(0.32, 0.2, 1.0), vec3(0.25, 0.85, 1.0), top) * f * nr * (0.95 + show * 1.3);
        c = mix(c, vec3(1.2, 1.3, 1.6), eye);
        gl_FragColor = vec4(c, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`;
function buildOrca() {
  const geo = orcaGeometry(), uni = { t: U.t, u0: U.u0, dive: U.dive, show: U.show };
  const body = new THREE.Mesh(geo, new THREE.ShaderMaterial({
    uniforms: uni, side: THREE.DoubleSide,
    vertexShader: PATH + `attribute vec2 info; varying vec3 vN, vW, vB; varying vec2 vI; varying vec3 vN0;
      void main(){ vec3 T, S, Up; vec3 w = swim(position, T, S, Up); vN = normalize(S * normal.x + Up * normal.y - T * normal.z); vN0 = normal; vB = position; vI = info; vW = w;
        gl_Position = projectionMatrix * viewMatrix * vec4(w, 1.0); }`,
    fragmentShader: ORCA_FS,
  }));
  body.frustumCulled = false; scene.add(body);

  // sparks: a glowing skin (born on the body) and a wake that drifts behind it for a third of the lap
  const N1 = LOW ? 2200 : 6500, N2 = LOW ? 2500 : 9000, p = geo.attributes.position, n = geo.attributes.normal, a = [], b = [], v = new THREE.Vector3();
  for (let i = 0; i < N1; i++) { const k = Math.floor(Math.random() * p.count), o = Math.random() ** 3 * 0.7 + 0.03; a.push(p.getX(k) + n.getX(k) * o, p.getY(k) + n.getY(k) * o, p.getZ(k) + n.getZ(k) * o + (Math.random() - 0.5) * 0.3); b.push(0, Math.random(), Math.random()); }
  for (let i = 0; i < N2; i++) { v.randomDirection().multiplyScalar(0.3 + Math.random() * 1.1); a.push(v.x * 1.4, v.y, 12.5 + Math.random() ** 1.6 * 34); b.push(1, Math.random(), Math.random()); }
  const pg = new THREE.BufferGeometry(); pg.setAttribute('position', new THREE.Float32BufferAttribute(a, 3)); pg.setAttribute('k', new THREE.Float32BufferAttribute(b, 3));
  const pts = new THREE.Points(pg, new THREE.ShaderMaterial({
    uniforms: { ...uni, px: U.px }, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    vertexShader: PATH + `uniform float px, show; attribute vec3 k; varying float vA; varying vec3 vC;
      void main(){ vec3 T, S, Up, b = position; float age = clamp((b.z - 12.5) / 34.0, 0.0, 1.0) * k.x;
        if (k.x > 0.5) { b.xy *= 1.0 + age * 3.2; b.x += sin(t * 0.7 + k.y * 40.0) * age * 1.6; b.y += sin(t * 0.5 + k.z * 40.0) * age * 1.2 - age * 1.5; }
        vec3 c; vec3 w;
        if (k.x > 0.5) { frame(u0 - b.z / pathR(), c, T, S, Up); w = c + S * b.x + Up * b.y; } else w = swim(b, T, S, Up);
        vec4 mv = viewMatrix * vec4(w, 1.0); float tw = 0.45 + 0.55 * sin(t * (2.0 + k.y * 3.0) + k.z * 60.0);
        vA = (k.x > 0.5 ? pow(1.0 - age, 1.7) * 0.8 : 0.42) * (0.35 + tw * 0.65) * (0.75 + show * 0.6);
        vC = mix(vec3(0.42, 0.28, 1.0), vec3(0.3, 0.9, 1.0), smoothstep(0.3, 0.9, k.y)); if (k.y > 0.94) vC = vec3(1.0);
        gl_PointSize = min(px * (0.35 + k.z * k.z * 0.9) * 30.0 / -mv.z * 2.6, 26.0 * px); gl_Position = projectionMatrix * mv; }`,
    fragmentShader: `varying float vA; varying vec3 vC; void main(){ float d = length(gl_PointCoord - 0.5); float g = smoothstep(0.5, 0.0, d); gl_FragColor = vec4(vC * (0.9 + g * 1.2), g * g * vA); }`,
  }));
  pts.frustumCulled = false; pts.renderOrder = 5; scene.add(pts);
}

// ---------- the sea overhead ----------
export function oceanDomeMaterial() {
  return new THREE.ShaderMaterial({
    uniforms: { t: U.t, show: U.show, vis: { value: 1 } }, transparent: true, depthWrite: false, side: THREE.DoubleSide,
    vertexShader: `varying vec3 vW; void main(){ vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }`,
    fragmentShader: `uniform float t, show, vis; varying vec3 vW;
      // interlaced light veins of a water surface
      float veins(vec2 p){ vec2 i = p; float c = 1.0; for (int n = 0; n < 4; n++) { float k = t * 0.32 * (1.0 - 0.28 / float(n + 1)); i = p + vec2(cos(k - i.x) + sin(k + i.y), sin(k - i.y) + cos(k + i.x)); c += 1.0 / length(vec2(p.x / (sin(i.x + k) / 0.006), p.y / (cos(i.y + k) / 0.006))); } c = 1.17 - pow(c / 4.0, 1.4); return clamp(pow(abs(c), 8.0), 0.0, 1.0); }
      void main(){
        float r = length(vW.xz) / ${HALL.R.toFixed(1)}, h = clamp((vW.y - ${HALL.wallH.toFixed(1)}) / ${(HALL.roofH - HALL.wallH).toFixed(1)}, 0.0, 1.0);
        vec2 p = mod(vW.xz * 0.21, 6.2831853) - 250.0, q = mod(vW.xz * 0.093 + 2.0, 6.2831853) - 250.0;
        float a = veins(p), b = veins(q);
        vec3 deep = mix(vec3(0.02, 0.035, 0.16), vec3(0.012, 0.13, 0.30), smoothstep(0.95, 0.15, r));
        vec3 c = deep + vec3(0.10, 0.42, 0.75) * b * 0.65 + mix(vec3(0.30, 0.22, 1.0), vec3(0.35, 0.95, 1.0), smoothstep(0.9, 0.1, r)) * a * (0.5 + show * 0.55);
        c += vec3(0.35, 0.75, 1.0) * exp(-r * r * 14.0) * (0.55 + show * 0.4);                 // daylight falling through the middle
        gl_FragColor = vec4(c, smoothstep(0.0, 0.42, h) * 0.94 * vis);                                // melts into the horizon at the rim
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
}

// the same dome seen from outside: clear glass panes that catch the sky at the edges and let every stand show through
export function glassDomeMaterial() {
  return new THREE.ShaderMaterial({
    uniforms: { t: U.t, show: U.show, vis: { value: 0 } }, transparent: true, depthWrite: false, side: THREE.DoubleSide,
    vertexShader: `varying vec3 vW, vN; varying vec2 vU; void main(){ vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz; vN = normalize(mat3(modelMatrix) * normal); vU = uv; gl_Position = projectionMatrix * viewMatrix * w; }`,
    fragmentShader: `uniform float t, show, vis; varying vec3 vW, vN; varying vec2 vU;
      float h1(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
      void main(){
        vec3 V = normalize(cameraPosition - vW), N = normalize(vN); if (!gl_FrontFacing) N = -N; float nv = abs(dot(N, V)), fr = pow(1.0 - nv, 2.6);
        float a = atan(vW.z, vW.x) / 6.2831853 + 0.5, up = clamp((vW.y - ${HALL.wallH.toFixed(1)}) / ${(HALL.roofH - HALL.wallH).toFixed(1)}, 0.0, 1.0); vec2 cell = vec2(a * 72.0, up * 9.0), id = floor(cell), f = fract(cell), w = fwidth(cell);
        float seam = max(smoothstep(w.x * 1.6, 0.0, min(f.x, 1.0 - f.x)), smoothstep(w.y * 1.6, 0.0, min(f.y, 1.0 - f.y))) * clamp(1.0 - max(w.x, w.y) * 1.6, 0.0, 1.0);
        vec3 R = reflect(-V, N), L = normalize(vec3(-0.45, 0.55, 0.7)); float glint = pow(max(dot(R, L), 0.0), 60.0) * (0.6 + 0.8 * h1(id)) * smoothstep(0.3, 0.75, up) * 0.4, sheen = pow(max(dot(R, L), 0.0), 7.0) * (0.35 + 0.65 * smoothstep(0.1, 0.6, up));
        vec3 sky = mix(vec3(0.42, 0.36, 0.80), vec3(0.62, 0.86, 1.0), smoothstep(-0.1, 0.9, R.y)), c = sky * (0.55 + fr * 0.7) + vec3(1.0, 0.9, 0.82) * (glint * 1.6 + sheen * 0.35) + vec3(0.5, 0.35, 1.0) * show * 0.4;
        float al = 0.055 + 0.03 * h1(id + 3.0) + fr * 0.42 + sheen * 0.16 + glint * 0.6 + seam * 0.20; if (!gl_FrontFacing) al *= 0.45;
        gl_FragColor = vec4(c, clamp(al, 0.0, 0.85) * vis);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
}

// ---------- kinetic sculpture ----------
const FORM = /* glsl */`
  uniform float t, show;
  float form(vec2 p){
    float r = length(p) / 7.4, a = atan(p.y, p.x), c = mod(t / 9.0, 3.0), e = smoothstep(0.72, 1.0, fract(c));
    float ripple = sin(r * 8.5 - t * 1.7) * 1.15 * (1.1 - r * 0.45);
    float vortex = sin(a * 2.0 + r * 5.0 - t * 1.1) * 1.7 * smoothstep(0.0, 0.5, r);
    float bowl = (r * r * 2.6 - 1.3) * sin(t * 0.55) + sin(p.x * 1.1 + t) * 0.35;
    float h = c < 1.0 ? mix(ripple, vortex, e) : c < 2.0 ? mix(vortex, bowl, e) : mix(bowl, ripple, e);
    float beat = sin(r * 11.0 - t * 4.2) * 1.5 * (1.15 - r * 0.6);
    return 12.3 + mix(h, beat, show); }`;
function buildKinetic(roof) {
  const pts = [], rings = LOW ? 10 : 15; pts.push([0, 0]);
  for (let i = 1; i <= rings; i++) { const n = i * 6, r = i / rings * 7.4; for (let j = 0; j < n; j++) { const a = j / n * Math.PI * 2 + i * 0.17; pts.push([Math.cos(a) * r, Math.sin(a) * r]); } }
  const mat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.16, metalness: 0.92, envMapIntensity: 1.6 });
  mat.onBeforeCompile = (sh) => {
    sh.uniforms.t = U.t; sh.uniforms.show = U.show;
    sh.vertexShader = FORM + 'varying float vH; varying float vR;\n' + sh.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
      vec2 at = instanceMatrix[3].xz; float fy = form(at); vH = (fy - 12.3) / 1.8; vR = length(at) / 7.4; transformed.y += fy;`);
    sh.fragmentShader = 'uniform float show; varying float vH; varying float vR;\n' + sh.fragmentShader.replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
      vec3 kc = mix(vec3(0.36, 0.14, 1.0), vec3(0.2, 0.85, 1.0), smoothstep(-0.9, 0.9, vH)); diffuseColor.rgb = mix(vec3(0.95, 0.93, 0.97), kc, 0.45);
      totalEmissiveRadiance += kc * (0.14 + smoothstep(0.2, 1.0, vH) * 0.5 + show * (0.5 + smoothstep(-0.2, 1.0, vH) * 1.3));`);
  };
  mat.customProgramCacheKey = () => 'orkkinetic';
  const im = new THREE.InstancedMesh(new THREE.SphereGeometry(0.15, LOW ? 8 : 12, LOW ? 6 : 8), mat, pts.length), m = new THREE.Matrix4();
  pts.forEach(([x, z], i) => im.setMatrixAt(i, m.makeTranslation(x, 0, z))); im.frustumCulled = false; im.userData.noAO = true; scene.add(im);
  const line = [], end = []; for (const [x, z] of pts) { line.push(x, 26, z, x, 0, z); end.push(0, 1); }
  const lg = new THREE.BufferGeometry(); lg.setAttribute('position', new THREE.Float32BufferAttribute(line, 3)); lg.setAttribute('end', new THREE.Float32BufferAttribute(end, 1));
  const strings = new THREE.LineSegments(lg, new THREE.ShaderMaterial({ uniforms: { t: U.t, show: U.show }, transparent: true, depthWrite: false,
    vertexShader: FORM + `attribute float end; varying float vE; void main(){ vec3 p = position; if (end > 0.5) p.y = form(p.xz); vE = end; gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0); }`,
    fragmentShader: `varying float vE; void main(){ gl_FragColor = vec4(0.65, 0.75, 1.0, 0.05 + vE * 0.12); }` }));
  strings.frustumCulled = false; roof.add(strings);
}

// ---------- shafts of light and the stands' beams ----------
function buildLight(districts) {
  const shaft = (color, x, z, r0, r1, h, gain, showOnly) => {
    const m = new THREE.Mesh(new THREE.CylinderGeometry(r0, r1, h, 28, 1, true), new THREE.ShaderMaterial({
      uniforms: { t: U.t, show: U.show, c: { value: new THREE.Color(color) }, ph: { value: Math.random() * 20 } }, transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending,
      vertexShader: `varying vec2 vUv; varying vec3 vN, vV; void main(){ vUv = uv; vN = normalize(normalMatrix * normal); vec4 mv = modelViewMatrix * vec4(position, 1.0); vV = normalize(-mv.xyz); gl_Position = projectionMatrix * mv; }`,
      fragmentShader: `uniform float t, show, ph; uniform vec3 c; varying vec2 vUv; varying vec3 vN, vV;
        void main(){ float soft = pow(abs(dot(normalize(vN), normalize(vV))), 2.2), st = 0.65 + 0.35 * sin(vUv.x * 50.0 + t * 0.5 + ph) * sin(vUv.x * 19.0 - t * 0.33);
          gl_FragColor = vec4(c, soft * st * smoothstep(0.0, 0.25, vUv.y) * smoothstep(1.0, 0.75, vUv.y) * ${gain.toFixed(3)} * ${showOnly ? '(0.17 + show)' : '(0.55 + show * 0.9)'}); }` }));
    m.position.set(x, h / 2, z); m.renderOrder = 4; scene.add(m); return m;
  };
  for (let i = 0; i < (LOW ? 3 : 6); i++) { const a = i / 6 * Math.PI * 2 + 0.4, r = 15 + (i % 2) * 9, m = shaft(i % 2 ? 0x6a8cff : 0x5fdcff, Math.cos(a) * r, Math.sin(a) * r, 1.1, 3.4, 24, 0.11, false); m.rotation.set(Math.sin(a) * 0.16, 0, -Math.cos(a) * 0.16); }
  for (const isl of ISLANDS) state.beams.push(shaft(districts[isl.id].color, isl.c.x, isl.c.z, 0.5, 2.6, 25, 0.75, true));
  for (const b of state.beams) b.visible = false;
}

// ---------- plankton: tiny lights suspended in the whole hall ----------
function buildPlankton() {
  const N = LOW ? 900 : 2600, a = [], k = [];
  for (let i = 0; i < N; i++) { const an = Math.random() * 6.283, r = Math.sqrt(Math.random()) * 52; a.push(Math.cos(an) * r, 2 + Math.random() * 20, Math.sin(an) * r); k.push(Math.random()); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(a, 3)); g.setAttribute('k', new THREE.Float32BufferAttribute(k, 1));
  const m = new THREE.Points(g, new THREE.ShaderMaterial({ uniforms: { t: U.t, show: U.show, px: U.px }, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    vertexShader: `uniform float t, show, px; attribute float k; varying float vA; varying float vK;
      void main(){ vec3 p = position; float a = t * (0.012 + show * 0.06) * (0.5 + k); p.xz = mat2(cos(a), -sin(a), sin(a), cos(a)) * p.xz; p.y += sin(t * 0.4 + k * 50.0) * 0.9; vK = k;
        vec4 mv = viewMatrix * vec4(p, 1.0); vA = (0.3 + 0.7 * pow(0.5 + 0.5 * sin(t * (0.8 + k) + k * 90.0), 3.0)) * (0.35 + show * 0.55) * smoothstep(1.0, 5.0, -mv.z); gl_PointSize = min(px * 34.0 * (0.5 + k) / -mv.z, 9.0 * px); gl_Position = projectionMatrix * mv; }`,
    fragmentShader: `varying float vA, vK; void main(){ float g = smoothstep(0.5, 0.0, length(gl_PointCoord - 0.5)); gl_FragColor = vec4(mix(vec3(0.45, 0.4, 1.0), vec3(0.4, 0.95, 1.0), vK) * 1.4, g * g * vA); }` }));
  m.frustumCulled = false; m.renderOrder = 4; scene.add(m);
}

// ---------- public API ----------
export function buildWow({ districts, pavilion, hooks }) {
  state.floor = pavilion.floor; state.hooks = hooks; state.bloom = bloom.strength; state.exposure = renderer.toneMappingExposure;
  buildOrca(); buildKinetic(pavilion.roof); buildLight(districts); buildPlankton();
}
export function endShow() { if (state.at >= 0) state.at = SHOW_SECS; document.body.classList.remove('show'); }
export const showRunning = () => state.at >= 0;
export function startShow() { if (state.at >= 0) return false; state.at = 0; state.fired.clear(); state.hooks.onStart?.(); return true; }
export function orcaNose(out) { const u = U.u0.value, d = U.dive.value, R = pathR(d) + Math.sin(u * 2) * (2.4 - 1.7 * d); return out.set(Math.cos(u) * R, 14.6 - 8 * d + Math.sin(u * 3) * (1.6 - 0.8 * d), Math.sin(u) * R); }

// the ride (play.js) steers the orca through these
export const orcaCtl = { on: false, dive: 0, v: 9, u: () => U.u0.value, R: () => pathR(U.dive.value) };
export const orcaPath = (u, d, out) => { const R = pathR(d) + Math.sin(u * 2) * (2.4 - 1.7 * d); return out.set(Math.cos(u) * R, 14.6 - 8 * d + Math.sin(u * 3) * (1.6 - 0.8 * d), Math.sin(u) * R); };

const once = (key, at, fn) => { if (state.at >= at && !state.fired.has(key)) { state.fired.add(key); fn?.(); } };
export function updateWow(dt, t, hero) {
  U.t.value = t; U.px.value = renderer.getPixelRatio();
  let wave = -1;
  if (orcaCtl.on) U.dive.value += (orcaCtl.dive - U.dive.value) * Math.min(1, dt * 6);
  if (state.at >= 0) {
    state.at += dt; const s = state.at;
    U.show.value = ss(0, 3, s) * (1 - ss(21.5, SHOW_SECS, s)); if (!orcaCtl.on) U.dive.value = ss(1.5, 7, s) * (1 - ss(17.5, 24.5, s));
    once('song', 1.2, state.hooks.song); once('hit', 7, state.hooks.hit); once('song2', 13, state.hooks.song); once('hit2', 16, state.hooks.hit);
    wave = s >= 16 ? (s - 16) * 13 : s >= 7 ? (s - 7) * 13 : -1;
    if (s >= SHOW_SECS) { state.at = -1; U.show.value = 0; if (!orcaCtl.on) U.dive.value = 0; state.cool = t + 20; }
  } else if (hero && t > state.cool && !orcaCtl.on && Math.hypot(hero.x, hero.z) < 2.4) { state.cool = t + 20; startShow(); }      // stepping onto the heart of the stage starts it
  const k = U.show.value;
  if (state.at < 0 && !orcaCtl.on && U.dive.value > 0) U.dive.value = U.dive.value < 0.002 ? 0 : U.dive.value * (1 - Math.min(1, dt * 0.9));      // back up to the ceiling after a ride
  U.u0.value += orcaCtl.on ? dt * orcaCtl.v / orcaCtl.R() : dt * (0.15 + U.dive.value * 0.2);
  for (const b of state.beams) b.visible = true;
  document.body.classList.toggle('show', state.at > 0.5 && state.at < SHOW_SECS - 2);
  world.show = k; bloom.strength = state.bloom + k * 0.22; renderer.toneMappingExposure = state.exposure * (1 - k * 0.2) * (1 - (world.dim || 0) * 0.5);
  const u = state.floor.material.userData.u;
  if (u) { u.uShow.value = k; u.uWave.value = wave; if (hero) u.uHero.value.set(hero.x, hero.z); else u.uHero.value.set(999, 999); }
}
