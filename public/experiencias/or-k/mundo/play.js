// The pavilion answers to you: throw balls of light anywhere, wake the power each stand hides (it changes the whole hall)
// and, once all eight are awake, ride the orca through rings of light.
import * as THREE from 'three';
import { scene, camera, renderer, world, LOW, params } from './core.js';
import { HALL, ISLANDS, PLATFORMS, groundAt, pushOut } from './terrain.js';
import { P, keys, TOUCH } from './player.js';
import { NPCS } from './npc.js';
import { oneShot, play as clip } from './models.js';
import { orcaPath, orcaCtl, startShow, endShow } from './wow.js';
import { brand, company } from './brand.js';
import { mark2d } from './themes.js';

const TAU = Math.PI * 2, V3 = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z), rnd = (a, b) => a + Math.random() * (b - a), clamp = THREE.MathUtils.clamp;
const ss = (a, b, x) => { const k = clamp((x - a) / (b - a), 0, 1); return k * k * (3 - 2 * k); };
export const CALM = params.has('still') || matchMedia('(prefers-reduced-motion: reduce)').matches;
const POWERS = {
  aldea: { title: 'Desatar la tormenta', secs: 12, tip: 'Tienes el rayo en la mano: {click} para lanzarlo' },
  molino: { title: 'Hacer llover oro', secs: 17, tip: 'Corre y atrapa las monedas' },
  bosque: { title: 'Poner a todos a bailar', secs: 19, tip: 'Toda la gente viene a bailar contigo' },
  lago: { title: 'Dibujar en el aire', secs: 17, tip: 'Mueve la mirada: tu trazo se multiplica en 3D' },
  torre: { title: 'Construir la escalera web', secs: 60, tip: 'Sube por las páginas hasta la orca' },
  ruinas: { title: 'Levantar los datos', secs: 17, tip: 'Salta para mandar una ola por todo el pabellón' },
  helada: { title: 'Congelar el tiempo', secs: 11, tip: 'Sonríe: te estamos tomando la foto' },
  volcan: { title: 'Pintar todo con mi marca', secs: 22, tip: 'Camina: dejas tu color en el piso' },
};
let H = {}, colors = {}, floorU = null;
const awake = new Set(), run = new Map();        // stands already woken; powers running now (id -> seconds)
let T = 0, inviteT = 0, scale = 1;

// ======================================================================
//  light painted on the floor (kept on the GPU, fades slowly)
// ======================================================================
const PN = LOW ? 768 : 1536, paintRT = new THREE.WebGLRenderTarget(PN, PN, { type: THREE.HalfFloatType, depthBuffer: false });
const paintCam = new THREE.OrthographicCamera(-HALL.R, HALL.R, HALL.R, -HALL.R, -1, 1), paintScene = new THREE.Scene(), SPL = 48, splats = [];
const splatMat = new THREE.ShaderMaterial({ transparent: true, depthTest: false, depthWrite: false, blending: THREE.CustomBlending, blendEquation: THREE.MaxEquation, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor,
  vertexShader: 'varying vec2 q; varying vec3 c; varying float s; void main(){ q = position.xy * 2.0; c = instanceColor; s = instanceMatrix[3].x * 7.0 + instanceMatrix[3].y * 3.0; gl_Position = projectionMatrix * instanceMatrix * vec4(position, 1.0); }',
  fragmentShader: `varying vec2 q; varying vec3 c; varying float s; void main(){ float a = atan(q.y, q.x), r = length(q), e = 0.62 + 0.16 * sin(a * 5.0 + s) + 0.12 * sin(a * 9.0 - s * 2.0) + 0.08 * sin(a * 14.0 + s * 3.0);
    float k = 1.0 - smoothstep(e - 0.12, e, r); vec2 d = q - 0.8 * vec2(cos(s), sin(s)); k = max(k, 1.0 - smoothstep(0.08, 0.12, length(d))); gl_FragColor = vec4(c * k, k); }` });
const splatMesh = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1), splatMat, SPL); splatMesh.setColorAt(0, new THREE.Color(0)); splatMesh.frustumCulled = false; splatMesh.renderOrder = 2; splatMesh.count = 0; paintScene.add(splatMesh);
const fade = new THREE.Mesh(new THREE.PlaneGeometry(HALL.R * 2, HALL.R * 2), new THREE.MeshBasicMaterial({ color: 0, transparent: true, opacity: 0.03, depthTest: false, depthWrite: false })); paintScene.add(fade);
let fadeT = 0, paintLeft = 0;
const splat = (x, z, size, color) => { splats.push([x, z, size, color.clone()]); paintLeft = 60; };
const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _e = new THREE.Euler(), _p = V3(), _s = V3(), _a = V3(), _b = V3(), _c = V3();
function paintTick(dt) {
  if (paintLeft <= 0) return; paintLeft -= dt; fadeT += dt;
  const doFade = fadeT > 0.4; if (!splats.length && !doFade) return; if (doFade) fadeT = 0;
  const n = Math.min(SPL, splats.length); for (let i = 0; i < n; i++) { const [x, z, s, c] = splats.shift(); splatMesh.setMatrixAt(i, _m.compose(_p.set(x, z, 0), _q.setFromEuler(_e.set(0, 0, x + z)), _s.set(s, s, 1))); splatMesh.setColorAt(i, c); }
  splatMesh.count = n; splatMesh.visible = n > 0; if (n) splatMesh.instanceMatrix.needsUpdate = splatMesh.instanceColor.needsUpdate = true;
  fade.visible = doFade;
  const old = renderer.getRenderTarget(), auto = renderer.autoClear; renderer.autoClear = false; renderer.setRenderTarget(paintRT); renderer.render(paintScene, paintCam); renderer.setRenderTarget(old); renderer.autoClear = auto;
}

// ======================================================================
//  ribbons of light: always face the camera (lightning and air drawing)
// ======================================================================
class Ribbons {
  constructor(max, copies = 1) {
    this.max = max; this.head = 0;
    const g = this.geo = new THREE.InstancedBufferGeometry(), n = max * 4, idx = []; g.instanceCount = copies;
    for (const [k, s] of [['position', 3], ['b', 3], ['k', 3], ['col', 3]]) g.setAttribute(k, new THREE.BufferAttribute(new Float32Array(n * s), s).setUsage(THREE.DynamicDrawUsage));
    for (let i = 0; i < max; i++) { const o = i * 4; idx.push(o, o + 1, o + 2, o + 2, o + 1, o + 3); }
    g.setIndex(idx); g.setAttribute('turn', new THREE.InstancedBufferAttribute(new Float32Array(Array.from({ length: copies }, (_, i) => i / copies * TAU)), 1));
    this.u = { c: { value: V3() }, lift: { value: 0 }, spin: { value: 0 }, size: { value: 1 }, a: { value: 1 }, white: { value: copies > 1 ? 0.22 : 0.9 } };
    this.mesh = new THREE.Mesh(g, new THREE.ShaderMaterial({ uniforms: this.u, transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending,
      vertexShader: `uniform vec3 c; uniform float lift, spin, size; attribute vec3 b, k, col; attribute float turn; varying float s; varying vec3 vC;
        vec3 w(vec3 p){ float a = turn + spin; vec3 d = (p - c) * size; d.xz = mat2(cos(a), -sin(a), sin(a), cos(a)) * d.xz; return c + d + vec3(0.0, lift, 0.0); }
        void main(){ vec3 A = (viewMatrix * vec4(w(position), 1.0)).xyz, B = (viewMatrix * vec4(w(b), 1.0)).xyz, d = B - A, m = k.x > 0.5 ? B : A; vec3 n = cross(d, m); float l = length(n); n = l > 1e-5 ? n / l : vec3(0.0);
          s = k.y; vC = col; gl_Position = projectionMatrix * vec4(m + n * k.y * k.z * size + normalize(d + 1e-6) * (k.x - 0.5) * k.z * 0.5, 1.0); }`,
      fragmentShader: 'uniform float a, white; varying float s; varying vec3 vC; void main(){ float d = abs(s), g = exp(-d * d * 5.0) - 0.0067, h = smoothstep(0.34, 0.0, d); gl_FragColor = vec4(vC * g * 1.5 + vec3(h) * white * length(vC), g * a); }' }));
    this.mesh.frustumCulled = false; this.mesh.visible = false; this.mesh.renderOrder = 6; scene.add(this.mesh);
  }
  seg(a, b, w, col) {
    const o = (this.head++ % this.max) * 4, g = this.geo.attributes;
    for (let i = 0; i < 4; i++) { g.position.setXYZ(o + i, a.x, a.y, a.z); g.b.setXYZ(o + i, b.x, b.y, b.z); g.k.setXYZ(o + i, i >> 1, (i & 1) * 2 - 1, w); g.col.setXYZ(o + i, col.r, col.g, col.b); }
    this.dirty = true;
  }
  flush() { if (!this.dirty) return; this.dirty = false; for (const k of ['position', 'b', 'k', 'col']) this.geo.attributes[k].needsUpdate = true; this.geo.setDrawRange(0, Math.min(this.head, this.max) * 6); }
  clear() { this.head = 0; this.geo.setDrawRange(0, 0); this.dirty = false; }
}
let bolts, ink;
const thrown = [];        // lightning cast by the visitor: { a, b, life }
function zigzag(a, b, w, col) {
  const n = 12, d = _c.subVectors(b, a), len = d.length(), prev = a.clone(), next = V3();
  for (let i = 1; i <= n; i++) { const u = i / n, j = Math.sin(u * Math.PI) * len * 0.075; next.lerpVectors(a, b, u); next.x += rnd(-j, j); next.y += rnd(-j, j); next.z += rnd(-j, j); bolts.seg(prev, next, w * (1 - u * 0.4), col); if (i % 4 === 0 && i < n) { const f = next.clone().add(V3(rnd(-1, 1), rnd(-1, 0.6), rnd(-1, 1)).multiplyScalar(len * 0.1)); bolts.seg(next, f, w * 0.45, col); } prev.copy(next); }
}

// ======================================================================
//  balls of light
// ======================================================================
const NB = 28, balls = Array.from({ length: NB }, () => ({ on: false, p: V3(), v: V3(), c: new THREE.Color(), life: 0, touched: null, chain: 0 })), PALETTE = [0x6a35ff, 0x00b4ff, 0xff2f86, 0xffa51f, 0x12e08a];
let ballMesh, ballN = 0, lastThrow = -9, told = 0;
const aim = (d = 20) => camera.getWorldDirection(_a).multiplyScalar(d + P.dist).add(camera.position);
function throwBall() {
  if (!P.active || P.mode !== 'walk' || frozen > 0) return true;
  if (T - lastThrow < 0.22) return true; lastThrow = T;
  P.heading = P.yaw + Math.PI; P.m.busy = 0; oneShot(P.m, P.m.A.shoot ? 'shoot' : 'attack', 0.05, 1.9); P.m.busy = Math.min(P.m.busy, 0.32);
  const from = V3(P.pos.x + Math.sin(P.heading) * 0.5, P.pos.y + 1.1, P.pos.z + Math.cos(P.heading) * 0.5), to = aim().clone();
  if (run.has('aldea')) {                                             // during the storm you throw lightning
    const d = to.sub(from).normalize(), q = from.clone(); for (let i = 0; i < 90 && q.y > 0.1 && q.y < 20 && Math.hypot(q.x, q.z) < HALL.R - 1; i++) q.addScaledVector(d, 0.5);
    thrown.push({ a: from, b: q, life: 0.28 }); H.zap(1); H.burst(q, new THREE.Color(0x8fd8ff), 90, 4, 2); splat(q.x, q.z, 3.4, new THREE.Color(0x3fa8ff));
    for (const n of NPCS) if (n.pos.distanceToSquared(q) < 9) hop(n);
    for (const i of ISLANDS) if (i.id !== 'aldea' && Math.hypot(i.c.x - q.x, i.c.z - q.z) < 4) trigger(i.id); return true;
  }
  const b = balls[ballN++ % NB]; b.on = true; b.life = 7; b.touched = null; b.chain = 0; b.p.copy(from); b.v.copy(to.sub(from).normalize()).multiplyScalar(17); b.v.y += 3.2; b.c.set(PALETTE[ballN % PALETTE.length]);
  H.swish(); return true;
}
const hop = (n) => { if (n.behavior === 'sit' || !n.m.A?.cheer) return; n.cheer = 1.8; n.hop = 1; };
function ballsTick(dt) {
  let any = false, gl = 0;
  for (let i = 0; i < NB; i++) {
    const b = balls[i]; if (!b.on) { ballMesh.setMatrixAt(i, _m.makeScale(0, 0, 0)); continue; } any = true;
    b.life -= dt; b.v.y -= 12 * dt; b.p.addScaledVector(b.v, dt);
    const g = (groundAt(b.p.x, b.p.z, b.p.y) ?? 0) + 0.27, r = Math.hypot(b.p.x, b.p.z);
    if (b.p.y < g && b.v.y < 0) { const hit = -b.v.y; b.p.y = g; b.v.y *= -0.68; b.v.x *= 0.86; b.v.z *= 0.86; if (hit > 1.6) { splat(b.p.x, b.p.z, clamp(hit * 0.32, 0.7, 3), b.c); H.burst(b.p, b.c, 10, 1.6, 1.4); H.pling(hit); } }
    if (r > HALL.R - 0.6 && b.p.y < HALL.wallH) { const nx = b.p.x / r, nz = b.p.z / r, d = b.v.x * nx + b.v.z * nz; if (d > 0) { b.v.x -= 1.7 * d * nx; b.v.z -= 1.7 * d * nz; } }
    if (b.p.y > HALL.wallH) { const top = HALL.roofH - 1; if (b.p.y > top) b.v.y = -Math.abs(b.v.y); }
    _p.copy(b.p); if (b.p.y < 1.4) { pushOut(_p, 0.15); const px = _p.x - b.p.x, pz = _p.z - b.p.z, l = Math.hypot(px, pz); if (l > 0.002) { const nx = px / l, nz = pz / l, d = b.v.x * nx + b.v.z * nz; if (d < 0) { b.v.x -= 1.6 * d * nx; b.v.z -= 1.6 * d * nz; } b.p.x = _p.x; b.p.z = _p.z; } }
    for (const n of NPCS) if (n !== b.touched && Math.abs(n.pos.x - b.p.x) < 0.6 && Math.abs(n.pos.z - b.p.z) < 0.6 && b.p.y - n.pos.y < 1.7 && b.p.y >= n.pos.y) { b.touched = n; hop(n); b.chain++; H.burst(b.p, b.c, 40, 2.4, 2.4); H.chime(b.chain * 2); b.v.multiplyScalar(-0.35); b.v.y = 6.5; if (b.chain === 1 && told < 2) { told++; H.toast('¡Le diste! La gente te devuelve la energía.', 2200); } break; }
    for (const isl of ISLANDS) if (!run.has(isl.id) && Math.hypot(isl.c.x - b.p.x, isl.c.z - b.p.z) < 3 && b.p.y < 7) { b.on = false; H.burst(b.p, b.c, 80, 4, 3); if (isl.id !== 'helada' || run.size === 0) trigger(isl.id); break; }
    if (b.life <= 0) { b.on = false; H.burst(b.p, b.c, 30, 1.6, 1); }
    ballMesh.setMatrixAt(i, _m.makeTranslation(b.p.x, b.p.y, b.p.z).scale(_s.setScalar(Math.min(1, b.life * 2)))); ballMesh.setColorAt(i, _col.copy(b.c).multiplyScalar(1.7));
    if (b.on && Math.random() < dt * 45) H.burst(b.p, b.c, 1, 0.35, 0.2);
    if (floorU && gl < 6 && b.on) { floorU.uOrb.value[gl].set(b.p.x, b.p.z, Math.max(0, 1 - b.p.y / 7), 0); floorU.uOrbC.value[gl++].copy(b.c); }
  }
  if (floorU) for (; gl < 6; gl++) floorU.uOrb.value[gl].z = 0;
  ballMesh.visible = any; if (any) ballMesh.instanceMatrix.needsUpdate = ballMesh.instanceColor.needsUpdate = true;
}
const _col = new THREE.Color();

// ======================================================================
//  people: come running, dance, cheer
// ======================================================================
const crowd = [];
function gather(rad = 3.4, reach = 60) {
  let i = 0;
  for (const n of NPCS) {
    if (n.behavior !== 'wander' || !n.m.A?.cheer || n.pos.distanceTo(P.pos) > reach || crowd.some(c => c.n === n)) continue;
    const ring = i < 9 ? 0 : 1, k = ring ? i - 9 : i, a = k / (ring ? 15 : 9) * TAU + ring * 0.2, spot = { x: P.pos.x + Math.cos(a) * (rad + ring * 1.7), z: P.pos.z + Math.sin(a) * (rad + ring * 1.7) }; pushOut(spot, 0.3);
    if (groundAt(spot.x, spot.z) === null || i >= 24) continue; i++;
    if (n.tooClose && n.pos.distanceTo(P.pos) > 14) { const b = P.yaw + rnd(-0.9, 0.9), q = { x: P.pos.x + Math.sin(b) * 11, z: P.pos.z + Math.cos(b) * 11 }; pushOut(q, 0.3); if (groundAt(q.x, q.z) !== null) { n.pos.x = q.x; n.pos.z = q.z; } }      // off camera: they come in from behind you
    crowd.push({ n, speed: n.speed, spot, give: 7, ph: Math.random() * TAU }); n.speed = 4.2; n.path = [V3(spot.x, 0, spot.z)]; n.talkT = 0; n.pausedPath = null;
  }
}
function release() { for (const c of crowd) { c.n.speed = c.speed; c.n.cheer = 0; c.n.timer = Math.random() * 2; c.n.path = []; } crowd.length = 0; }
function crowdTick(dt, dancing, beat) {
  for (const c of crowd) {
    const n = c.n; c.give -= dt; if (c.give < 0) n.path.length = 0; if (n.path.length) continue;
    n.timer = 1; n.cheer = 0.3; const want = Math.atan2(P.pos.x - n.pos.x, P.pos.z - n.pos.z);
    n.heading += (((want - n.heading + Math.PI * 3) % TAU) - Math.PI) * Math.min(1, dt * 5);
    if (dancing) { const b = beat % 1, bar = Math.floor(beat / 4) % 4; n.root.position.y += Math.abs(Math.sin(b * Math.PI)) * 0.2; n.root.rotation.y = n.heading + (bar === 3 ? (beat % 4) / 4 * TAU : Math.sin(beat * Math.PI) * 0.45); const sway = Math.sin(beat * Math.PI) * 0.18; n.root.position.x += Math.cos(n.heading) * sway; n.root.position.z -= Math.sin(n.heading) * sway; }
  }
  for (const n of NPCS) if (n.hop > 0) { n.hop -= dt * 1.7; n.root.position.y += Math.max(0, Math.sin((1 - n.hop) * Math.PI)) * 0.7; }
}

// ======================================================================
//  coins (Marketing)
// ======================================================================
const NC = LOW ? 180 : 420, coins = Array.from({ length: NC }, () => ({ p: V3(0, -9, 0), v: V3(), r: 0, s: 0 })); let coinMesh, got = 0, lastPling = 0;
function coinsTick(dt, e) {
  coinMesh.visible = true; const gone = ss(15.5, 17, e);
  coins.forEach((c, i) => {
    if (c.s === 0 && e > (i / NC) * 7) { c.s = 1; const up = i < NC * 0.4, isl = isle('molino'); if (up) { const a = Math.random() * TAU; c.p.set(isl.c.x, 7.4, isl.c.z); c.v.set(Math.cos(a) * rnd(1, 6.5), rnd(6, 11), Math.sin(a) * rnd(1, 6.5)); } else { const a = Math.random() * TAU, r = Math.sqrt(Math.random()) * 13; c.p.set(P.pos.x + Math.cos(a) * r, rnd(13, 19), P.pos.z + Math.sin(a) * r); c.v.set(0, -2, 0); } c.r = Math.random() * 9; }
    if (c.s === 1) {
      _a.set(P.pos.x - c.p.x, P.pos.y + 0.8 - c.p.y, P.pos.z - c.p.z); const d = _a.length();
      if (d < 0.6) { c.s = 2; got++; if (T - lastPling > 0.05) { lastPling = T; H.pling(4 + got % 5, true); } H.burst(c.p, GOLD, 5, 1.6, 1.6); $count(); }
      else if (d < 2.9) c.v.lerp(_a.multiplyScalar(13 / d), Math.min(1, dt * 9)); else c.v.y -= 15 * dt;
      c.p.addScaledVector(c.v, dt); const g = (groundAt(c.p.x, c.p.z) ?? -9) + 0.09;
      if (c.p.y < g) { c.p.y = g; c.v.y = Math.abs(c.v.y) > 1.5 ? Math.abs(c.v.y) * 0.45 : 0; c.v.x *= 0.7; c.v.z *= 0.7; }
      c.r += dt * (c.v.lengthSq() > 0.4 ? 9 : 1.6);
    }
    const k = c.s === 1 ? 1 - gone : 0; coinMesh.setMatrixAt(i, _m.compose(c.p, _q.setFromEuler(_e.set(Math.PI / 2 + (c.v.lengthSq() > 0.4 ? Math.sin(c.r) : 0), 0, c.r)), _s.setScalar(k)));
  });
  coinMesh.instanceMatrix.needsUpdate = true;
}
const GOLD = new THREE.Color(0xffc24a), isle = (id) => ISLANDS.find(i => i.id === id);
let countEl; const $count = () => { countEl.textContent = got; };

// ======================================================================
//  columns of data (Analítica)
// ======================================================================
let bars; const barU = { t: { value: 0 }, amp: { value: 0 }, me: { value: new THREE.Vector2() }, ring: { value: new THREE.Vector3(0, 0, -1) }, col: { value: new THREE.Color() } }; let wasUp = false;
function buildBars() {
  const at = [], g = LOW ? 2.7 : 2; for (let x = -52; x <= 52; x += g) for (let z = -52; z <= 52; z += g) { const r = Math.hypot(x, z); if (r > 52 || r < 9.4 || ISLANDS.some(i => Math.hypot(i.c.x - x, i.c.z - z) < i.R * 0.78)) continue; at.push([x, z]); }
  bars = new THREE.InstancedMesh(new THREE.BoxGeometry(0.62, 1, 0.62).translate(0, 0.5, 0), new THREE.ShaderMaterial({ uniforms: barU, transparent: true, depthWrite: false,
    vertexShader: `uniform float t, amp; uniform vec2 me; uniform vec3 ring; varying vec2 u; varying float h, y, top;
      void main(){ vec2 p = instanceMatrix[3].xz; float d = distance(p, me), n = sin(p.x * 0.23 + t * 0.9) * sin(p.y * 0.19 - t * 0.7) * 0.5 + 0.5, w = 0.5 + 0.5 * sin(d * 0.55 - t * 3.2);
        float rd = ring.z < 0.0 ? 99.0 : distance(p, ring.xy) - ring.z; h = (0.25 + smoothstep(2.5, 15.0, d) * (n * 4.4 + w * 1.4) + exp(-rd * rd * 0.22) * 6.5 * smoothstep(44.0, 6.0, ring.z)) * amp;
        u = uv; y = position.y; top = step(0.5, normal.y); vec3 q = position; q.y *= h; q.xz += p; gl_Position = projectionMatrix * viewMatrix * vec4(q.x, q.y + 0.04, q.z, 1.0); }`,
    fragmentShader: `uniform vec3 col; uniform float amp; varying vec2 u; varying float h, y, top; void main(){ vec2 e = abs(u - 0.5); float b = smoothstep(0.42, 0.5, max(e.x, top > 0.5 ? e.y : 0.0)); vec3 c = mix(vec3(0.25, 0.12, 0.9), col, smoothstep(0.0, 3.5, h)); c = mix(c, vec3(1.0, 0.75, 0.3), smoothstep(4.5, 8.0, h));
      float a = (0.1 + 0.3 * y * y + b * 0.4 * (0.3 + y) + top * 0.75) * min(1.0, amp * 1.5); gl_FragColor = vec4(c * (0.55 + y * 0.7 + top * 0.9 + b * 0.6), min(a, 0.95)); }` }), at.length);
  at.forEach(([x, z], i) => bars.setMatrixAt(i, _m.makeTranslation(x, 0, z))); bars.frustumCulled = false; bars.visible = false; bars.renderOrder = 4; scene.add(bars);
}

// ======================================================================
//  stairway of pages (Web)
// ======================================================================
const steps = []; let stairs, deck, stairsOn = false;
function page(i, col) {
  const cv = document.createElement('canvas'); cv.width = 512; cv.height = 360; const c = cv.getContext('2d'), b = (x, y, w, h, f, r = 8) => { c.fillStyle = f; c.beginPath(); c.roundRect(x, y, w, h, r); c.fill(); };
  b(0, 0, 512, 360, '#f6f4fb', 0); b(0, 0, 512, 34, '#dcd6ea', 0); ['#ff5f57', '#febc2e', '#28c840'].forEach((f, k) => b(14 + k * 20, 11, 12, 12, f, 6)); b(90, 8, 300, 18, '#fff', 9);
  if (i === 0) { b(24, 60, 230, 28, '#17131f'); b(24, 98, 180, 28, '#17131f'); b(24, 150, 120, 34, col, 17); b(280, 56, 208, 270, col, 16); } else if (i === 1) for (let k = 0; k < 6; k++) { b(24 + k % 3 * 158, 56 + (k > 2 ? 146 : 0), 146, 98, k & 1 ? col : '#cfc6e6', 12); b(24 + k % 3 * 158, 160 + (k > 2 ? 146 : 0), 90, 12, '#17131f'); }
  else if (i === 2) { b(24, 56, 464, 130, '#17131f', 14); b(48, 84, 220, 24, '#fff'); b(48, 122, 100, 32, col, 16); for (let k = 0; k < 4; k++) b(24 + k * 118, 206, 108, 120, '#fff', 12); } else { b(24, 56, 130, 270, '#17131f', 12); for (let k = 0; k < 7; k++) b(178 + k * 45, 316 - 60 - k * 24, 30, 60 + k * 24, col, 6); b(178, 60, 200, 20, '#17131f'); }
  const x = new THREE.CanvasTexture(cv); x.colorSpace = THREE.SRGBColorSpace; x.anisotropy = 4; return x;
}
function buildStairs() {
  stairs = new THREE.Group(); stairs.visible = false; scene.add(stairs); const isl = isle('torre'), dir = isl.c.clone().setY(0).normalize(), col = '#' + colors.torre.getHexString(), cx = dir.x * 21, cz = dir.z * 21;
  const edge = new THREE.MeshBasicMaterial({ color: colors.torre.clone().multiplyScalar(1.5), toneMapped: false }), tops = [0, 1, 2, 3].map(i => new THREE.MeshStandardMaterial({ map: page(i, col), roughness: 0.4, emissive: 0xffffff, emissiveIntensity: 0.16 })).map(m => { m.emissiveMap = m.map; return m; }), geo = new THREE.BoxGeometry(2.1, 0.12, 1.5);
  const a0 = Math.atan2(dir.z, dir.x), N = 24;
  for (let i = 0; i < N; i++) { const a = a0 + i * 0.33, t = tops[i % 4], m = new THREE.Mesh(geo, [edge, edge, t, t, edge, edge]); m.userData.to = V3(cx + Math.cos(a) * 3.5, 0.36 + i * 0.4, cz + Math.sin(a) * 3.5); m.userData.rot = -a; m.userData.from = V3(isl.c.x, 3 + (i % 7), isl.c.z); m.castShadow = true; stairs.add(m); steps.push(m); }
  deck = new THREE.Mesh(new THREE.CylinderGeometry(2.75, 2.75, 0.14, 48), [edge, tops[2], tops[0]]); deck.userData = { to: V3(cx, 0.36 + N * 0.4, cz), rot: -a0, from: V3(isl.c.x, 9, isl.c.z) }; deck.castShadow = true; stairs.add(deck); steps.push(deck);
}
function stairsTick(e) {
  const secs = POWERS.torre.secs, out = ss(secs - 2, secs, e);
  steps.forEach((m, i) => { const u = m.userData, k = ss(i * 0.09, i * 0.09 + 1.1, e) * (1 - out); m.visible = k > 0.001; m.position.lerpVectors(u.from, u.to, k); m.position.y += Math.sin(k * Math.PI) * 3 * (1 - out); m.rotation.set((1 - k) * 5, u.rot + (1 - k) * 7, 0); m.scale.setScalar(Math.max(0.001, k)); });
  if (!stairsOn && e > 0.4) { stairsOn = true; }
  PLATFORMS.length = 0; steps.forEach((m, i) => { if (e > i * 0.09 + 0.9 && out < 0.3) PLATFORMS.push({ x: m.userData.to.x, z: m.userData.to.z, r: m === deck ? 2.75 : 1.02, y: m.userData.to.y + 0.06 }); });
}
const onDeck = () => run.has('torre') && P.pos.y > 8.5 && Math.hypot(P.pos.x - deck.userData.to.x, P.pos.z - deck.userData.to.z) < 4.6;

// ======================================================================
//  the visitor's name turning around the hall (Branding)
// ======================================================================
let banner, bannerCtx, bannerTex;
function drawBanner() {
  const b = brand(), c = bannerCtx, name = (company() || 'O R-K').toUpperCase(); c.clearRect(0, 0, 2048, 256); c.font = `150px ${b.ty === 'Anton' || !company() ? 'Anton' : b.ty}, sans-serif`; c.textBaseline = 'middle'; c.textAlign = 'center'; c.fillStyle = '#fff';
  c.shadowColor = b.col; c.shadowBlur = 26; c.fillText(name, 1130, 134, 1500); mark2d(c, b.sy, 190, 128, 36, '#ffffff'); c.shadowBlur = 0; c.fillStyle = b.col; c.fillRect(0, 6, 2048, 8); c.fillRect(0, 242, 2048, 8); bannerTex.needsUpdate = true;
}
function buildBanner() {
  const cv = document.createElement('canvas'); cv.width = 2048; cv.height = 256; bannerCtx = cv.getContext('2d'); bannerTex = new THREE.CanvasTexture(cv); bannerTex.colorSpace = THREE.SRGBColorSpace; bannerTex.wrapS = THREE.RepeatWrapping; bannerTex.repeat.x = -5; bannerTex.anisotropy = 8;
  banner = new THREE.Mesh(new THREE.CylinderGeometry(20.5, 20.5, 3.2, 96, 1, true), new THREE.MeshBasicMaterial({ map: bannerTex, transparent: true, side: THREE.BackSide, depthWrite: false, toneMapped: false, color: 0xe8e8f0 })); banner.position.y = 9.6; banner.visible = false; banner.renderOrder = 5; scene.add(banner);
}

// ======================================================================
//  frozen time (Audiovisual)
// ======================================================================
let frozen = 0, shot = false, card = null; const pivot = V3();
export const timeScale = () => scale;
export const holding = () => frozen > 0;
function freezeStart() {
  frozen = 0.001; shot = false; pivot.copy(P.pos); clip(P.m, 'jumpIdle', 0.2); P.m.busy = 0;
  for (let i = 0; i < 9; i++) { const b = balls[ballN++ % NB], a = i / 9 * TAU; b.on = true; b.life = 7; b.touched = null; b.chain = 0; b.p.set(P.pos.x + Math.cos(a) * 0.6, P.pos.y + 1.6, P.pos.z + Math.sin(a) * 0.6); b.v.set(Math.cos(a) * 3.4, rnd(6, 9), Math.sin(a) * 3.4); b.c.set(PALETTE[i % 5]); }
  for (const n of NPCS) if (n.pos.distanceTo(P.pos) < 18) hop(n);
  document.body.classList.add('cine', 'frozen');
}
function freezeTick(dt) {
  frozen += dt; const e = frozen, hold = ss(0.55, 1.1, e) * (1 - ss(8.6, 9.6, e)); scale = 1 - hold * 0.985;
  if (e > 0.5 && e < 0.5 + dt * 1.5) { H.burst(_p.copy(pivot).setY(pivot.y + 3), new THREE.Color(0x8fe0ff), 260, 4.5, 2); H.boom(); }
  const y = pivot.y + 2.5 * ss(0, 0.8, e) * (1 - ss(8.9, 9.9, e)); P.pos.set(pivot.x, y, pivot.z); P.vy = 0; P.m.root.position.copy(P.pos); P.m.root.rotation.y = P.heading; if (e < 1) P.m.mixer.update(dt); else if (e > 8.8) P.m.mixer.update(dt);
  const k = ss(0.4, 9.2, e), turn = P.yaw + k * TAU * (CALM ? 0.5 : 1), r = P.dist + (2.95 - P.dist) * ss(0.2, 2.4, e) + (P.dist - 2.95) * ss(8, 9.8, e), up = Math.sin(k * TAU) * 0.9 + 0.7;
  _c.set(P.pos.x, P.pos.y + 0.75, P.pos.z); camera.position.lerp(_b.set(_c.x + Math.sin(turn) * r, Math.max(0.6, _c.y + up), _c.z + Math.cos(turn) * r), Math.min(1, dt * 10)); camera.lookAt(_c);
  if (e >= 10) { frozen = 0; scale = 1; if (CALM) P.yaw = P.heading + Math.PI; document.body.classList.remove('cine', 'frozen'); }
}
// called right after the picture is drawn, so the canvas can still be read
export function afterRender() {
  if (!frozen || shot || frozen < (CALM ? 8 : 4.9)) return; shot = true; H.click();
  const src = renderer.domElement, w = 1080, h = 1240, cv = document.createElement('canvas'); cv.width = w; cv.height = h; const c = cv.getContext('2d'), z = Math.max(1000 / src.width, 1000 / src.height); c.fillStyle = '#f6f4ef'; c.fillRect(0, 0, w, h);
  c.save(); c.beginPath(); c.rect(40, 40, 1000, 1000); c.clip(); c.drawImage(src, 540 - src.width * z / 2, 540 - src.height * z / 2, src.width * z, src.height * z); c.restore();
  c.fillStyle = '#16171c'; c.font = '64px Anton, sans-serif'; c.fillText((P.look?.name || 'Visitante').toUpperCase(), 44, 1128, 620); c.font = '500 30px Inter, sans-serif'; c.fillStyle = '#5b5c66'; c.fillText(company() ? `${company()} en el pabellón O R-K` : 'En el pabellón O R-K', 46, 1182, 760); mark2d(c, company() ? brand().sy : 'orbita', 965, 1140, 24, company() ? brand().col : '#7c3cff');
  card.querySelector('img').src = cv.toDataURL('image/jpeg', 0.9); setTimeout(() => { card.classList.add('on'); clearTimeout(card.tm); card.tm = setTimeout(() => card.classList.remove('on'), 16000); }, 700);
}
function savePhoto() { const a = document.createElement('a'); a.href = card.querySelector('img').src; a.download = 'mi-foto-ork.jpg'; a.click(); card.classList.remove('on'); }

// ======================================================================
//  riding the orca
// ======================================================================
const NR = 14, rings = []; let ride = null;
function buildRings() { const g = new THREE.TorusGeometry(2.9, 0.09, 10, 64); for (let i = 0; i < NR; i++) { const m = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ color: 0xffffff, toneMapped: false, transparent: true })); m.visible = false; scene.add(m); rings.push({ m, u: 0, d: 0, state: 0 }); } }
const frameAt = (u, d, out) => { orcaPath(u, d, out.c); orcaPath(u + 0.02, d, out.T); orcaPath(u - 0.02, d, out.S); out.T.sub(out.S).normalize(); out.S.set(0, 1, 0).cross(out.T).normalize(); out.U.crossVectors(out.T, out.S); return out; };
const F = { c: V3(), T: V3(), S: V3(), U: V3() }, F2 = { c: V3(), T: V3(), S: V3(), U: V3() };
export const inviting = () => inviteT > 0;      // the orca is waiting: E belongs to it
export function boardOrca() {
  if (ride || frozen || !P.active || P.mode !== 'walk') return; const f = document.querySelector('#fade'); f.style.opacity = 1; const token = ride = { t: -1, hits: 0, next: 0, v: 9, yaw: 0, done: false }; endShow();
  setTimeout(() => {
    if (ride !== token || !P.active) { f.style.opacity = 0; ride = null; return; }
    P.mode = 'orca'; P.vy = 0; P.pitch = 0.05; ride.t = 0; orcaCtl.on = true; orcaCtl.dive = 0.3; P.m.busy = 0; release(); inviteT = 0;
    rings.forEach((r, i) => { r.u = orcaCtl.u() + 1.1 + i * 0.78; r.d = i === 0 ? 0.35 : 0.5 + 0.42 * Math.sin(i * 1.9); r.state = 0; const q = frameAt(r.u, r.d, F); r.m.position.copy(q.c); r.m.quaternion.setFromRotationMatrix(_m.makeBasis(q.S, q.U, q.T)); r.m.material.color.set(PALETTE[i % 5]).multiplyScalar(2); r.m.material.opacity = 1; r.m.visible = true; });
    f.style.opacity = 0; H.song(); H.toast(TOUCH.on ? 'Desliza para subir y bajar · joystick: velocidad · atrapa los aros' : 'Mueve el ratón para subir y bajar · W acelera · atrapa los aros de luz', 5500);
  }, 380);
}
export function leaveOrca(quiet) {
  if (!ride) return; const was = ride; ride = null; orcaCtl.on = false; for (const r of rings) r.m.visible = false; document.querySelector('#fade').style.opacity = 0;
  if (P.mode === 'orca') { P.mode = 'walk'; P.pos.copy(P.m.root.position); if (Math.hypot(P.pos.x, P.pos.z) > HALL.R - 2) P.pos.setLength(HALL.R - 4); pushOut(P.pos, 0.4); P.vy = 5; P.heading = Math.atan2(F.T.x, F.T.z); P.yaw = P.heading + Math.PI; P.pitch = 0.25; P.m.root.quaternion.identity(); P.m.busy = 0; if (!quiet) H.swish(); }
  if (!quiet && !was.done && was.hits) H.toast(`Atrapaste ${was.hits} de ${NR} aros`, 3000);
}
function rideTick(dt, t) {
  if (!ride || ride.t < 0) return; ride.t += dt;
  if (keys.Space) P.pitch -= dt * 1.1; if (keys.ShiftLeft || keys.ShiftRight) P.pitch += dt * 1.1; P.pitch = clamp(P.pitch, -0.4, 0.55);
  const go = keys.KeyW || keys.ArrowUp || TOUCH.jy < -0.4 ? 17 : keys.KeyS || keys.ArrowDown || TOUCH.jy > 0.4 ? 5 : 10.5; ride.v += (go + (ride.boost || 0) - ride.v) * Math.min(1, dt * 2); ride.boost = Math.max(0, (ride.boost || 0) - dt * 9);
  orcaCtl.dive += (clamp(0.5 + (P.pitch - 0.05) * 1.35, 0, 1) - orcaCtl.dive) * Math.min(1, dt * 2.6); orcaCtl.v = ride.v;
  const R = orcaCtl.R(), u0 = orcaCtl.u(), d = orcaCtl.dive, z = 3.9, s = z / 15; frameAt(u0 - z / R, d, F);
  P.m.root.position.copy(F.c).addScaledVector(F.U, 1.5 + Math.sin(t * 2.5 - s * 4.2) * 1.25 * s * s); P.m.root.quaternion.setFromRotationMatrix(_m.makeBasis(F.S, F.U, F.T)); P.pos.copy(P.m.root.position);
  const back = frameAt(u0 - (z + 7.6) / R, d, F2); _a.copy(back.c).addScaledVector(back.S, -1.2); _a.y += 4.4; camera.position.lerp(_a, Math.min(1, dt * 7)); frameAt(u0 + 5 / R, d, F2); _b.copy(F2.c); _b.y += 0.9; camera.lookAt(_b);
  camera.fov += (60 + (ride.v - 10) * 0.9 - camera.fov) * Math.min(1, dt * 3); camera.updateProjectionMatrix();
  rings.forEach((r, i) => {
    r.m.rotateZ(dt * 0.6); if (r.state === 1) { r.m.scale.multiplyScalar(1 + dt * 3.5); r.m.material.opacity = Math.max(0, r.m.material.opacity - dt * 2); if (!r.m.material.opacity) r.m.visible = false; }
    if (r.state === 0) { r.m.scale.setScalar(1 + Math.sin(t * 3 + i) * 0.03 + (i === ride.next ? 0.1 : 0)); if (u0 >= r.u) { ride.next = i + 1; if (Math.abs(r.d - d) < 0.24) { r.state = 1; ride.hits++; ride.boost = 8; H.chime(i + 2); H.burst(r.m.position, r.m.material.color.clone().multiplyScalar(0.5), 150, 5, 1); } else { r.state = 2; r.m.material.opacity = 0.12; H.bloop(); } } }
  });
  if (!ride.done && ride.next === NR) { ride.done = true; H.fanfare(); H.toast(ride.hits === NR ? '¡Los 14 aros! Vuelo perfecto.' : `Atrapaste ${ride.hits} de ${NR} aros. Sigue volando o baja cuando quieras.`, 5000); for (let k = 0; k < 5; k++) setTimeout(() => H.burst(V3(rnd(-12, 12), rnd(8, 14), rnd(-12, 12)), new THREE.Color(PALETTE[k]), 200, 5, 2), k * 220); }
}

// ======================================================================
//  powers
// ======================================================================
const nearStand = (pos) => ISLANDS.find(i => POWERS[i.id] && Math.hypot(i.c.x - pos.x, i.c.z - pos.z) < i.R * 1.12) ?? null;
export function trigger(id) {
  if (!POWERS[id] || run.has(id) || frozen || ride || (id === 'helada' && P.pos.y > 2)) return false;
  if (id === 'helada') { stop('bosque'); stop('molino'); }
  run.set(id, 0); H.toast(POWERS[id].tip.replace('{click}', TOUCH.on ? 'toca ✦' : 'haz clic'), 4200); const c = colors[id], i = isle(id);
  H.burst(_p.copy(i.c).setY(5), c, 320, 7, 4); H.boom(); hopAround(i);
  if (id === 'aldea') { bolts.mesh.visible = true; } else if (id === 'molino') { got = 0; coins.forEach(q => { q.s = 0; }); $count(); document.querySelector('#coinHud').classList.add('on'); gather(5.2, 26); }
  else if (id === 'bosque') { release(); gather(); H.music(true); } else if (id === 'lago') { ink.clear(); ink.mesh.visible = true; ink.u.lift.value = ink.u.spin.value = 0; ink.u.size.value = ink.u.a.value = 1; brush(ink.u.c.value); ink.u.c.value.x += Math.cos(P.yaw) * 1.5; ink.u.c.value.z -= Math.sin(P.yaw) * 1.5; inkAt = null; }
  else if (id === 'torre') { stairs.visible = true; } else if (id === 'ruinas') { bars.visible = true; barU.col.value.copy(c); barU.ring.value.z = -1; } else if (id === 'helada') freezeStart();
  else if (id === 'volcan') { drawBanner(); banner.visible = true; }
  if (!awake.has(id)) { awake.add(id); count(); H.save(); if (awake.size === 8) setTimeout(finale, 9000); }
  return true;
}
const hopAround = (i) => { for (const n of NPCS) if (Math.hypot(n.pos.x - i.c.x, n.pos.z - i.c.z) < 13) hop(n); };
function finale() { if (!P.active || H.away()) { inviteT = 60; return; } if (frozen || ride) { setTimeout(finale, 4000); return; } startShow(); H.fanfare(); H.toast('Despertaste los 8 stands. La orca viene por ti…', 6000); inviteT = 70; }
let inkAt = null, inkEnd = 0;
const brush = (out) => { const s = T * 1.7; camera.getWorldDirection(_a); out.copy(camera.position).addScaledVector(_a, P.dist + 3.4); out.x += Math.cos(s) * 0.5; out.z += Math.sin(s) * 0.5; out.y += Math.sin(s * 1.6) * 0.45 + 0.6; out.y = Math.max(0.35, out.y); return out; };
function stop(id) {
  if (!run.has(id)) return; run.delete(id);
  if (id === 'aldea') { bolts.clear(); bolts.mesh.visible = false; thrown.length = 0; } else if (id === 'molino') { coinMesh.visible = false; document.querySelector('#coinHud').classList.remove('on'); release(); if (got) H.toast(`¡Atrapaste ${got} monedas! Así se siente una campaña que funciona.`, 4500); }
  else if (id === 'bosque') { release(); H.music(false); P.dance = false; if (floorU) floorU.uDance.value = 0; } else if (id === 'torre') { stairs.visible = false; stairsOn = false; PLATFORMS.length = 0; } else if (id === 'ruinas') bars.visible = false;
  else if (id === 'volcan') { banner.visible = false; if (floorU) floorU.uFlood.value.w = 0; } else if (id === 'helada') { frozen = 0; scale = 1; document.body.classList.remove('cine', 'frozen'); }
}
export function stopAll() { leaveOrca(true); inviteT = 0; world.dim = 0; for (const id of [...run.keys()]) stop(id); ink.mesh.visible = false; inkEnd = 0; release(); for (const b of balls) b.on = false; ballMesh.visible = false; card.classList.remove('on'); }

const DIM = { aldea: 1, bosque: 0.85, lago: 1, ruinas: 1.05, volcan: 0.35 };      // how much the hall lights go down
let flick = 0, beatT = 0, step = V3();
// real: seconds of the visitor; dt/t: time of the hall (it can freeze)
export function updatePlay(real, dt, t) {
  T += real; if (!floorU) { floorU = H.floor.material.userData.u ?? null; }
  if (inviteT > 0) inviteT -= real;
  if (frozen) freezeTick(real);
  ballsTick(dt); paintTick(dt);
  let dim = 0;
  for (const [id, e0] of [...run]) {
    const e = e0 + real, isl = isle(id); run.set(id, e); const secs = POWERS[id].secs, on = ss(0, 1.2, e) * (1 - ss(secs - 1.5, secs, e));
    dim = Math.max(dim, (DIM[id] ?? 0) * on);
    if (id === 'aldea') {
      if ((flick -= real) < 0) {
        flick = CALM ? 0.4 : 0.07; bolts.clear(); const o = V3(isl.c.x, 4.4, isl.c.z), c = _col.set(0x4aa8ff).clone(), v = new THREE.Color(0x8b5cff);
        for (let i = 0; i < (LOW ? 5 : 9); i++) { const a = Math.random() * TAU, r = rnd(5, 11); zigzag(o, V3(isl.c.x + Math.cos(a) * r, rnd(0.1, 6.5), isl.c.z + Math.sin(a) * r), 0.13, i & 1 ? c : v); }
        zigzag(o, V3(P.pos.x, P.pos.y + 1.5, P.pos.z), 0.12, c);
        if (e > 3) ISLANDS.forEach((q, i) => { if (q !== isl && e > 3 + i * 0.35 && Math.random() < 0.55) zigzag(V3(isl.c.x, 9, isl.c.z), V3(q.c.x, 8, q.c.z), 0.3, i & 1 ? c : v); });
        for (const b of thrown) { zigzag(b.a, b.b, 0.3, c); zigzag(b.a, b.b, 0.12, v); b.life -= flick; } for (let i = thrown.length; i--;) if (thrown[i].life <= 0) thrown.splice(i, 1);
        if (Math.random() < 0.12) H.zap(0.35);
      }
    } else if (id === 'molino') coinsTick(dt, e);
    else if (id === 'bosque') { beatT = e * 102 / 60; P.dance = true; if (P.move < 0.2 && P.onGround) { P.m.root.position.y += Math.abs(Math.sin(beatT * Math.PI)) * 0.16; P.m.root.rotation.y += Math.sin(beatT * Math.PI) * 0.4; } if (floorU) { floorU.uDance.value = on; floorU.uBeat.value = beatT; } if (Math.random() < dt * 5) H.burst(_p.set(P.pos.x + rnd(-5, 5), rnd(2, 5), P.pos.z + rnd(-5, 5)), _col.set(PALETTE[Math.random() * 5 | 0]), 26, 1.6, 2); }
    else if (id === 'lago') { if (e < 14.5) { const q = brush(V3()); if (!inkAt) inkAt = q.clone(); if (inkAt.distanceTo(q) > 0.07) { ink.seg(inkAt, q, 0.075, _col.setHSL((0.52 + e * 0.045) % 1, 1, 0.42).multiplyScalar(0.62)); inkAt.copy(q); if (Math.random() < 0.3) H.burst(q, _col, 3, 0.7, 0.4); } ink.u.spin.value = ss(0, 14, e) * 0.6; } else { const k = ss(14.5, 17, e); ink.u.lift.value = k * 6; ink.u.size.value = 1 + k * 0.7; if (k < 0.05) H.chime(8); } }
    else if (id === 'torre') { const sec = e > secs - 3 && P.pos.y > 1.2 ? secs - 3 : e; run.set(id, sec); stairsTick(sec); }
    else if (id === 'ruinas') { barU.t.value += dt; barU.amp.value = on; barU.me.value.set(P.pos.x, P.pos.z); const up = !P.onGround; if (wasUp && !up) { barU.ring.value.set(P.pos.x, P.pos.z, 0); H.boom(); for (const n of NPCS) if (n.pos.distanceTo(P.pos) < 16) setTimeout(() => hop(n), n.pos.distanceTo(P.pos) * 55); } wasUp = up; if (barU.ring.value.z >= 0) { barU.ring.value.z += dt * 17; if (barU.ring.value.z > 60) barU.ring.value.z = -1; } }
    else if (id === 'volcan') { const b = brand(); _col.set(b.col); if (floorU) { floorU.uFlood.value.set(isl.c.x, isl.c.z, e * 17, on); floorU.uFloodC.value.copy(_col); } banner.rotation.y = t * (CALM ? 0.03 : 0.12); banner.material.opacity = on; banner.position.y = 9.6 - (1 - on) * 5; if (P.onGround && step.distanceToSquared(P.pos) > 0.7) { step.copy(P.pos); splat(P.pos.x, P.pos.z, 1.5, _col); } if (Math.random() < dt * 3) H.burst(_p.set(rnd(-20, 20), rnd(8, 15), rnd(-20, 20)), _col, 60, 3, 0); }
    if (e >= secs && run.get(id) >= secs) { stop(id); if (id === 'lago') inkEnd = 40; }
  }
  if (inkEnd > 0) { inkEnd -= real; ink.u.spin.value += real * 0.12; ink.u.a.value = ss(0, 5, inkEnd); if (inkEnd <= 0) ink.mesh.visible = false; }
  if (inkEnd > 34) dim = Math.max(dim, 0.85 * ss(34, 39, inkEnd)); world.dim = dim;
  bolts.flush(); ink.flush(); crowdTick(dt, run.has('bosque'), beatT); rideTick(real, t);
  if (!ride && P.active && Math.abs(camera.fov - 60) > 0.05) { camera.fov += (60 - camera.fov) * Math.min(1, real * 4); camera.updateProjectionMatrix(); }
}

// what E does here, and the text that says so ('' = nothing)
export function playPrompt() {
  const E = `<b>${TOUCH.on ? '💬' : 'E'}</b> · `; if (frozen) return ''; if (ride) return E + 'Bajar de la orca'; if (onDeck()) return E + 'Saltar a la orca';
  if (inviteT > 0) return E + 'Montar la orca'; const s = nearStand(P.pos); if (s && !run.has(s.id)) return E + POWERS[s.id].title;
  return awake.size === 8 && Math.hypot(P.pos.x, P.pos.z) < 7 ? E + 'Montar la orca' : '';
}
export function playInteract() {
  if (frozen) return true; if (ride) { leaveOrca(); return true; } if (onDeck() || inviteT > 0) { boardOrca(); return true; }
  const s = nearStand(P.pos); if (s && !run.has(s.id)) return trigger(s.id); if (inviteT > 0 || (awake.size === 8 && Math.hypot(P.pos.x, P.pos.z) < 7)) { boardOrca(); return true; } return !!s;
}
export const playAction = () => (ride || frozen ? true : throwBall());
export const playSnapshot = () => [...awake];
export function playRestore(l) { for (const id of l ?? []) if (POWERS[id]) awake.add(id); count(); }
const count = () => { const e = document.querySelector('#powerCount'); if (e) e.textContent = awake.size; };

export function initPlay(hooks) {
  H = hooks; for (const i of ISLANDS) colors[i.id] = new THREE.Color(H.districts[i.id].color);
  bolts = new Ribbons(520); ink = new Ribbons(LOW ? 700 : 1400, 6);
  ballMesh = new THREE.InstancedMesh(new THREE.SphereGeometry(0.27, 16, 12), new THREE.ShaderMaterial({ vertexShader: 'varying vec3 n, v, c; void main(){ vec4 p = viewMatrix * instanceMatrix * vec4(position, 1.0); n = normalize(mat3(viewMatrix) * normal); v = normalize(-p.xyz); c = instanceColor; gl_Position = projectionMatrix * p; }',
    fragmentShader: 'varying vec3 n, v, c; void main(){ float d = max(dot(normalize(n), normalize(v)), 0.0), r = pow(1.0 - d, 2.2), s = pow(max(dot(normalize(n), normalize(vec3(-0.4, 0.75, 0.6))), 0.0), 40.0); gl_FragColor = vec4(c * (0.35 + d * d * 0.75) + (c + 0.35) * r * 1.3 + s * 1.6, 1.0); }' }), NB); ballMesh.setColorAt(0, new THREE.Color(1, 1, 1)); ballMesh.frustumCulled = false; ballMesh.visible = false; ballMesh.userData.noAO = true; scene.add(ballMesh);
  coinMesh = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.17, 0.17, 0.045, 20), new THREE.MeshStandardMaterial({ color: 0xffc04a, metalness: 0.9, roughness: 0.24, emissive: 0xff9a20, emissiveIntensity: 0.35 }), NC); coinMesh.frustumCulled = false; coinMesh.visible = false; coinMesh.userData.noAO = true; scene.add(coinMesh);
  buildBars(); buildStairs(); buildBanner(); buildRings();
  const hud = document.createElement('div'); hud.id = 'coinHud'; hud.innerHTML = '<b>0</b> monedas'; document.body.append(hud); countEl = hud.firstChild;
  card = document.createElement('div'); card.id = 'photoCard'; card.innerHTML = `<img alt="Tu foto en el pabellón"><div><button type="button" class="ok">Guardar foto${TOUCH.on ? '' : ' (G)'}</button><button type="button" class="no" aria-label="Cerrar foto">×</button></div>`; document.body.append(card);
  card.querySelector('.ok').onclick = savePhoto; card.querySelector('.no').onclick = () => card.classList.remove('on');
  addEventListener('keydown', (e) => { if (e.code === 'KeyG' && card.classList.contains('on') && !e.target?.closest?.('input, textarea, select')) savePhoto(); });
}
export const paintTexture = paintRT.texture;
