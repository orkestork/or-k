// Portals and themed worlds. Every stand has a gate; walking into it takes the hero to a separate three.js scene
// (so the pavilion costs nothing meanwhile) where a small game explains the service. The games live in stages.js.
import * as THREE from 'three';
import { params, scene, camera, renderer, composer, gtao, gradePass, bloom, NOISE, LOW } from './core.js';
import { ISLANDS, OBST, ARENA, addObstacle } from './terrain.js';
import { play } from './models.js';
import { P, teleport, releaseKeys } from './player.js';
import { STAGES } from './stages.js';
import { isTouch } from './touch.js';
import { HOST } from './hosts.js';
import { brand, company, hasBrand, saveBrand, clearBrand, clientLink, readLogo, cleanName } from './brand.js';
import { SECTORS } from './sectors.js';
import { passport } from './themes.js';
import { Reflector } from 'three/addons/objects/Reflector.js';

const CX = 1000;                      // worlds sit far from the pavilion so its walls and people never interfere
const $ = (s) => document.querySelector(s), clamp = THREE.MathUtils.clamp;
const H = { toast() {}, burst() {}, chime() {}, bloop() {}, thud() {}, fanfare() {}, onDone() {}, talk() {}, onEnter() {}, onLeave() {}, level() {}, staff() {}, voice() {}, finale() {}, burstPts: null, hosts: {} };
const portals = [], done = new Set();
let D = {}, S = null, warp = null, armed = true, ui = null, clock = 0;

const BEST = 'ork-mundos', best = (() => { try { return JSON.parse(localStorage.getItem(BEST)) ?? {}; } catch { return {}; } })();       // stars earned in each world
const calm = matchMedia('(prefers-reduced-motion: reduce)').matches || params.has('still');
const starText = (n) => '★★★'.slice(0, n) + '☆☆☆'.slice(0, 3 - n);
// the same hints, said for someone who plays with their fingers
const byHand = (h) => !isTouch ? h : h.replace('Apunta con el ratón y haz <b>clic</b> (o <b>Q</b>)', 'Apunta arrastrando y toca <b>◎</b>').replace('dispara con <b>clic</b> (o <b>Q</b>)', 'dispara con <b>◎</b>').replace('haz <b>clic</b> (o <b>Q</b>)', 'toca <b>◎</b>').replace('Cambia de pintura con <b>1</b>, <b>2</b> y <b>3</b>', 'Toca el color que vas a usar').replace('Elige el formato con <b>1</b>, <b>2</b> o <b>3</b>', 'Toca el formato')
  .replace('Cambia el público con <b>1</b>, <b>2</b> o <b>3</b>', 'Toca abajo el público').replace('Elige con <b>1</b>, <b>2</b> o <b>3</b>', 'Toca una opción').replace('elige cómo responder con <b>1</b>, <b>2</b> o <b>3</b>', 'toca la mejor respuesta').replace('elige con los <b>números</b>', 'toca una opción').replace('Salta con <b>espacio</b> de bloque en bloque. Mantén <b>Shift</b> para tomar impulso.', 'Salta con <b>⤒</b> de bloque en bloque.').replaceAll('<b>E</b>', '<b>💬</b>');
export const inWorld = () => !!S;
export const warping = () => !!warp;
export const worldsSnapshot = () => [...done];
export function worldsRestore(ids) { for (const id of [...(ids ?? []), ...Object.keys(best)]) if (STAGES[id]) done.add(id);       // the stars survive a second tab saving over the game
  portals.forEach(p => p.draw()); }

// ======================================================================
//  text on canvas
// ======================================================================
function makeLabel(text, { size = 0.5, bg = 'rgba(12,13,18,.88)', color = '#fff', border = null, font = '600 44px Inter' } = {}) {
  const cv = document.createElement('canvas'), tex = new THREE.CanvasTexture(cv); tex.colorSpace = THREE.SRGBColorSpace;
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true, depthWrite: false, toneMapped: false, fog: false }));
  s.renderOrder = 8;
  s.set = (txt, o = {}) => {
    const lines = String(txt).split('\n'), c = cv.getContext('2d'); c.font = o.font ?? font;
    const w = Math.ceil(Math.max(...lines.map(l => c.measureText(l).width))) + 56, h = lines.length * 54 + 30;
    cv.width = w; cv.height = h; c.font = o.font ?? font; c.textAlign = 'center'; c.textBaseline = 'middle';
    c.fillStyle = o.bg ?? bg; c.beginPath(); c.roundRect(3, 3, w - 6, h - 6, 24); c.fill();
    if (o.border ?? border) { c.strokeStyle = o.border ?? border; c.lineWidth = 5; c.stroke(); }
    c.fillStyle = o.color ?? color; lines.forEach((l, i) => c.fillText(l, w / 2, 17 + 27 + i * 54));
    tex.dispose(); tex.needsUpdate = true; s.scale.set(size * w / 84, size * h / 84, 1);
  };
  s.set(text); return s;
}

// ======================================================================
//  gates in the pavilion
// ======================================================================
const portalU = { t: { value: 0 } };
function gate(color, w = 1.15, h = 2.7) {
  const g = new THREE.Group(), c = new THREE.Color(color);
  const shape = (ww, hh) => { const s = new THREE.Shape(); s.moveTo(-ww, 0); s.lineTo(-ww, hh - ww); s.absarc(0, hh - ww, ww, Math.PI, 0, true); s.lineTo(ww, 0); s.closePath(); return s; };
  const outer = shape(w + 0.22, h + 0.22); outer.holes.push(new THREE.Path(shape(w, h).getPoints(24)));
  const frame = new THREE.Mesh(new THREE.ExtrudeGeometry(outer, { depth: 0.3, bevelEnabled: true, bevelSize: 0.03, bevelThickness: 0.03, bevelSegments: 2, curveSegments: 24 }), new THREE.MeshStandardMaterial({ color: 0x17181d, metalness: 0.8, roughness: 0.3 }));
  frame.position.z = -0.15; frame.castShadow = true; g.add(frame);
  const line = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(shape(w + 0.02, h + 0.02).getPoints(24).slice(0, -1).map(p => new THREE.Vector3(p.x, p.y, 0.19)), false, 'centripetal'), 90, 0.028, 6), new THREE.MeshBasicMaterial({ color: c.clone().multiplyScalar(1.7), toneMapped: false }));
  g.add(line);
  const film = new THREE.Mesh(new THREE.ShapeGeometry(shape(w, h), 24), new THREE.ShaderMaterial({
    uniforms: { t: portalU.t, c: { value: c }, near: { value: 0 } }, transparent: true, depthWrite: false, side: THREE.DoubleSide,
    vertexShader: `varying vec2 v; void main(){ v = position.xy; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader: `uniform float t, near; uniform vec3 c; varying vec2 v;
      void main(){ vec2 p = v - vec2(0.0, 1.4); float r = length(p * vec2(1.15, 0.85)), a = atan(p.y, p.x);
        float s1 = sin(a * 3.0 + r * 7.0 - t * 2.6 + sin(r * 5.0 - t) * 0.8), s2 = sin(a * 5.0 - r * 11.0 + t * 1.7);
        float arms = pow(0.5 + 0.5 * s1, 3.0) * 0.8 + pow(0.5 + 0.5 * s2, 6.0) * 0.7, core = exp(-r * r * 3.2);
        vec3 col = c * (0.16 + arms * (0.75 + near)) + mix(c, vec3(1.0), 0.65) * core * (0.75 + 0.25 * sin(t * 2.0) + near);
        gl_FragColor = vec4(col, 0.93); }` }));
  g.add(film); g.film = film; return g;
}
// before the stands are furnished: reserves the spot so nothing lands in front of the gate
export function buildPortals(districts) {
  D = districts;
  for (const isl of ISLANDS) {
    const st = STAGES[isl.id]; if (!st) continue;
    const yaw = Math.atan2(-isl.c.x, -isl.c.z), at = (lx, lz) => new THREE.Vector3(lx, 0, lz).applyAxisAngle(THREE.Object3D.DEFAULT_UP, yaw).add(isl.c);
    const pos = at(-3.1, isl.R * 0.56), g = gate(districts[isl.id].color); g.position.copy(pos).setY(0.1); g.rotation.y = yaw; scene.add(g);
    const css = '#' + new THREE.Color(districts[isl.id].color).getHexString();
    const tag = makeLabel('', { size: 0.3, border: css }); tag.position.set(0, 3.4, 0); g.add(tag);
    const p = { id: isl.id, g, pos, yaw, front: at(-3.1, isl.R * 0.56 + 2.6), draw: () => tag.set(`${st.name}\n${done.has(isl.id) ? `${starText(best[isl.id] ?? 1)}  Entrar de nuevo` : 'Entrar a este mundo'}`) };
    p.draw(); portals.push(p);
    const hold = { x: pos.x, z: pos.z, r: 2.2 }; OBST.push(hold); p.hold = hold;
  }
}
export function openPortalSpots() {
  for (const p of portals) {
    OBST.splice(OBST.indexOf(p.hold), 1);
    for (const s of [-1.3, 1.3]) addObstacle(p.pos.x + Math.cos(p.yaw) * s, p.pos.z - Math.sin(p.yaw) * s, 0.2);
  }
  document.fonts?.ready.then(() => portals.forEach(p => p.draw()));
}
export const nearbyPortal = (pos, d = 2.6) => portals.find(p => Math.hypot(p.pos.x - pos.x, p.pos.z - pos.z) < d) ?? null;
export const worldName = (id) => STAGES[id]?.name ?? '';

// ======================================================================
//  world kit: what every stage builds with
// ======================================================================
const SKY_FS = NOISE + `
  uniform vec3 top, hor, low, glow; uniform float t, stars, aurora, sun, life; varying vec3 vD;
  float hh(vec3 p){ p = fract(p * 0.3183099 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
  void main(){ vec3 d = normalize(vD); float y = d.y;
    vec3 c = mix(hor, top, smoothstep(0.0, 0.55, y)); c = mix(c, low, smoothstep(-0.03, -0.25, y));
    vec3 g = d * 90.0, f = fract(g) - 0.5; float h = hh(floor(g));
    c += vec3(1.0) * step(0.985, h) * smoothstep(0.28, 0.0, length(f)) * stars * (0.5 + 0.5 * sin(t * 2.0 + h * 900.0)) * smoothstep(0.02, 0.25, y) * 1.4;
    if (aurora > 0.0) { float n = snoise(vec3(d.x * 2.4, y * 1.2 - t * 0.02, d.z * 2.4 + t * 0.05)), b = pow(1.0 - abs(n), 7.0); c += mix(glow, glow.gbr, 0.5 + 0.5 * snoise(d * 1.4 + 4.0)) * b * aurora * (0.5 + life) * smoothstep(0.03, 0.3, y); }
    if (sun > 0.0) { vec3 s = normalize(vec3(0.0, 0.2, -1.0)); float a = dot(d, s), disc = smoothstep(0.957, 0.96, a), rg = acos(clamp(a, -1.0, 1.0)) / 0.295 * 3.5, bar = 1.0; c = mix(c, mix(glow * vec3(1.0, 0.45, 0.6), vec3(1.0, 0.62, 0.22), smoothstep(0.02, 0.42, y)) * 0.95, disc * sun); c = mix(c, vec3(0.42, 0.05, 0.2), disc * smoothstep(0.47, 0.5, fract(rg)) * (1.0 - smoothstep(0.97, 1.0, fract(rg))) * sun); c += glow * pow(max(a, 0.0), 9.0) * 0.4 * sun; }
    c += glow * exp(-abs(y) * 9.0) * (0.12 + life * 0.35);
    gl_FragColor = vec4(c, 1.0); }`;
const FLOOR_FS = NOISE + `
  uniform vec3 base, c1, c2, hor; uniform float t, wave, life; uniform int pat; uniform vec2 hero; uniform vec3 glow; uniform float mirror; uniform sampler2D tDiffuse; varying vec2 v; varying vec4 vM; varying vec3 vE;
  float ln(float x, float w){ float f = abs(fract(x - 0.5) - 0.5) / fwidth(x); return 1.0 - smoothstep(w, w + 1.0, f); }
  float h2(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
  void main(){ float r = length(v), a = atan(v.y, v.x); float nr = exp(-r * 0.03), gr = snoise(vec3(v * 1.7, 5.0)) * 0.5 + snoise(vec3(v * 6.0, 9.0)) * 0.5 * nr; vec3 c = base * (1.0 + gr * 0.13), sheen = vec3(1.0); float e = 0.0; vec3 g = c1;
    if (pat == 0) { vec2 q = v / 2.0, id = floor(q); float l = max(ln(q.x, 0.6) * step(0.35, h2(id.xx + floor(q.y / 3.0))), ln(q.y, 0.6) * step(0.35, h2(id.yy + 7.0 + floor(q.x / 3.0))));
      float run = pow(fract(q.x * 0.12 + h2(id.yy) - t * 0.16), 14.0) * ln(q.y, 0.6) + pow(fract(q.y * 0.12 + h2(id.xx) - t * 0.13), 14.0) * ln(q.x, 0.6); e = l * (0.16 + life * 0.3) + run * 2.2; vec2 b = floor(v / 4.0); c *= 0.8 + 0.45 * h2(b); sheen *= 0.55 + 0.6 * h2(b + 3.0); c *= 1.0 - 0.6 * max(ln(v.x / 4.0, 1.0), ln(v.y / 4.0, 1.0)) * nr; }
    else if (pat == 1) { float b = step(0.5, fract(r / 5.0)); c = mix(base, base * 1.9 + c1 * 0.07, b); e = ln(r / 2.5, 1.0) * 0.55 + pow(fract(r / 25.0 + t * 0.12), 16.0) * 0.5; }
    else if (pat == 2) { float n = snoise(vec3(v * 0.16, 0.0)) * 0.6 + snoise(vec3(v * 0.6, 2.0)) * 0.3; c = base * (0.75 + n * 0.55); float s = snoise(vec3(v * 0.9, t * 0.12)); e = pow(max(s, 0.0), 5.0) * (0.35 + life * 2.0) + ln(n * 3.0 + t * 0.05, 0.4) * life * 0.35; g = mix(c1, c2, 0.5 + 0.5 * sin(v.x * 0.4 + v.y * 0.3)); }
    else if (pat == 4) { e = (ln(v.x, 0.3) + ln(v.y, 0.3)) * 0.09 + (ln(v.x / 5.0, 0.8) + ln(v.y / 5.0, 0.8)) * 0.32; c *= 0.85 + 0.3 * h2(floor(v / 5.0)); }
    else if (pat == 5) { float n = snoise(vec3(v * 0.075, t * 0.03)); e = ln(n * 7.0, 0.7) * (0.35 + 0.4 * smoothstep(-0.3, 0.8, n)); c *= 0.8 + n * 0.5; g = mix(c2, c1, smoothstep(-0.5, 0.7, n)); }
    else if (pat == 6) { c = base * (0.7 + 1.6 * exp(-r * r / 160.0)); e = (1.0 - smoothstep(0.03, 0.07, abs(r - 20.0))) * 0.8; }
    else if (pat == 7) { float n = abs(snoise(vec3(v * 0.14, t * 0.02))) + abs(snoise(vec3(v * 0.37, 3.0))) * 0.35; float cr = 1.0 - smoothstep(0.0, 0.13, n); e = cr * (1.1 + 0.4 * sin(t * 1.4 + r * 0.6)); g = mix(c1, c2, cr); c *= 0.7 + n * 0.7; }
    else if (pat == 8) { e = (ln(v.x / 1.5, 0.3) + ln(v.y / 1.5, 0.3)) * 0.06 + ln(r / 5.75, 0.8) * 0.4 + ln((v.x + v.y) / 23.0, 0.7) * 0.16 + ln((v.x - v.y) / 23.0, 0.7) * 0.16 + (ln(v.x / 200.0, 0.8) + ln(v.y / 200.0, 0.8)) * 0.35; e += ln(length(abs(v) - vec2(5.75)) / 5.75, 0.6) * step(length(abs(v) - vec2(5.75)), 6.4) * 0.22; }
    else if (pat == 9) { vec2 q = v / 1.6, id = floor(q), f = fract(q) - 0.5; float d = length(f), tw = 0.5 + 0.5 * sin(t * 1.5 + h2(id) * 40.0); e = (1.0 - smoothstep(0.05, 0.05 + fwidth(d) * 1.5 + 0.01, d)) * (0.25 + tw * (0.35 + life)) * nr * 1.6; c += mix(c1, c2, step(0.72, h2(id + 3.0))) * e; e = pow(fract(r / 22.0 - t * 0.1), 18.0) * (0.15 + life * 0.6); }
    float hd = length(v - hero); e += pow(0.5 + 0.5 * sin(hd * 7.0 - t * 5.0), 10.0) * smoothstep(2.2, 0.3, hd) * 0.5;
    if (wave >= 0.0) { float w = r - wave; e += exp(-w * w * 1.4) * 1.8 + smoothstep(-10.0, 0.0, w) * step(w, 0.0) * 0.45; }
    if (mirror > 0.0) { vec2 q = vM.xy / vM.w; float fr = pow(1.0 - abs(normalize(vE).y), 3.0), rg = 0.0028; q += vec2(snoise(vec3(v * 1.3, 2.0)), snoise(vec3(v * 1.3, 7.0))) * 0.0022; vec3 rf = vec3(0.0); for (int i = -2; i <= 2; i++) { float o = float(i); rf += texture2D(tDiffuse, q + vec2(o * rg * 0.35, o * rg)).rgb + texture2D(tDiffuse, q + vec2(o * rg * 0.5, -o * rg * 0.5)).rgb; } rf = min(rf / 10.0, vec3(1.6)); c = mix(c, rf, clamp(mirror * sheen * (0.18 + fr * 0.82), 0.0, 0.85)); }
    c += g * e; c = mix(c, hor + glow * (0.12 + life * 0.35), smoothstep(26.0, 110.0, r));
    gl_FragColor = vec4(c, 1.0); }`;

function makeKit(id) {
  const color = D[id].color, ws = new THREE.Scene(), root = new THREE.Group(); root.position.x = CX; ws.add(root);
  ws.environment = scene.environment; ws.environmentIntensity = 0.85;
  const s = { id, ws, root, color, ticks: [], acts: [], plats: [], solids: [], texs: [], R: 22, fire: null, shots: [], U: { t: { value: 0 }, life: { value: 0 }, wave: { value: -1 } }, waveAt: -1, t: 0, over: false, after: [], choiceCb: null, lifeTo: 0, people: [], timers: [], play: 0, guide: null, view: null, cine: calm ? null : { u: 0 }, real: null, realQ: new THREE.Quaternion(), shake: 0, pops: [], last: 0, quiet: 0, host: null };
  const v3 = (x, y, z) => new THREE.Vector3(x, y, z);
  const k = {
    id, color, col: new THREE.Color(color), root, U: s.U, LOW, v3,
    std: (c, o = {}) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.45, metalness: 0.15, ...o }),
    neon: (c, i = 1.5) => new THREE.MeshBasicMaterial({ color: new THREE.Color(c).multiplyScalar(i), toneMapped: false }),
    add(geo, mat, x = 0, y = 0, z = 0, parent = root) { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.castShadow = !mat.transparent && !mat.isMeshBasicMaterial; m.receiveShadow = m.castShadow; parent.add(m); return m; },
    label(text, o, x = 0, y = 0, z = 0, parent = root) { const l = makeLabel(text, o); l.position.set(x, y, z); parent.add(l); return l; },
    canvas(w, h, draw) { const cv = document.createElement('canvas'); cv.width = w; cv.height = h; const c = cv.getContext('2d'), tex = new THREE.CanvasTexture(cv); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 4; s.texs.push(tex); const redraw = (...a) => { c.clearRect(0, 0, w, h); draw(c, w, h, ...a); tex.needsUpdate = true; }; redraw(); return { tex, cv, c, redraw }; },
    env({ top, hor, low = hor, stars = 0, aurora = 0, sun = 0, hemi = 1.2, key = 2.2, keyCol = 0xffffff, ground = 0x20202a, envI = 0.7 }) { ws.environmentIntensity = envI;
      const C = (x) => ({ value: new THREE.Color(x) }); s.sky = { top: C(top), hor: C(hor), low: C(low), glow: C(color), t: s.U.t, life: s.U.life, stars: { value: stars }, aurora: { value: aurora }, sun: { value: sun } };
      const sky = new THREE.Mesh(new THREE.SphereGeometry(600, 40, 24), new THREE.ShaderMaterial({ uniforms: s.sky, side: THREE.BackSide, depthWrite: false, vertexShader: `varying vec3 vD; void main(){ vD = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`, fragmentShader: SKY_FS }));
      sky.renderOrder = -10; root.add(sky); ws.fog = new THREE.Fog(hor, 40, 130);
      k.hemi = new THREE.HemisphereLight(new THREE.Color(hor).lerp(new THREE.Color(0xffffff), 0.6), ground, hemi); ws.add(k.hemi);
      const sun_ = s.key = new THREE.DirectionalLight(keyCol, key); sun_.castShadow = true; sun_.shadow.mapSize.setScalar(1024); Object.assign(sun_.shadow.camera, { left: -16, right: 16, top: 16, bottom: -16, near: 1, far: 70 }); sun_.shadow.normalBias = 0.04; ws.add(sun_, sun_.target);
      return s.sky;
    },
    floor(pat, base, c1 = color, c2 = 0xffffff, mirror = 0) {
      s.floorU = { base: { value: new THREE.Color(base) }, c1: { value: new THREE.Color(c1) }, c2: { value: new THREE.Color(c2) }, hor: s.sky.hor, t: s.U.t, wave: s.U.wave, life: s.U.life, pat: { value: pat }, hero: { value: new THREE.Vector2() }, glow: s.sky.glow, mirror: { value: LOW ? 0 : mirror } };
      const vertexShader = `uniform mat4 textureMatrix; varying vec2 v; varying vec4 vM; varying vec3 vE; void main(){ v = vec2(position.x, -position.y); vM = textureMatrix * vec4(position, 1.0); vec4 w = modelMatrix * vec4(position, 1.0); vE = cameraPosition - w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }`, geo = new THREE.CircleGeometry(300, 96);
      let f; if (mirror && !LOW) { const q = Math.min(1, renderer.getPixelRatio()) * 0.6; f = new Reflector(geo, { textureWidth: Math.round(innerWidth * q), textureHeight: Math.round(innerHeight * q), multisample: 2, clipBias: 0.002, shader: { name: 'orkfloor', uniforms: { tDiffuse: { value: null }, color: { value: null }, textureMatrix: { value: null } }, vertexShader, fragmentShader: FLOOR_FS } }); Object.assign(f.material.uniforms, s.floorU); }
      else f = new THREE.Mesh(geo, new THREE.ShaderMaterial({ uniforms: { ...s.floorU, tDiffuse: { value: null }, textureMatrix: { value: new THREE.Matrix4() } }, vertexShader, fragmentShader: FLOOR_FS }));
      f.rotation.x = -Math.PI / 2; root.add(f);
      const sh = new THREE.Mesh(new THREE.CircleGeometry(40, 48).rotateX(-Math.PI / 2), new THREE.ShadowMaterial({ opacity: 0.45 })); sh.position.y = 0.012; sh.receiveShadow = true; root.add(sh);
      return s.floorU;
    },
    dust(n = 500, c1 = color, c2 = 0xffffff, size = 1) {
      const a = [], q = [], N = LOW ? n / 2 : n; for (let i = 0; i < N; i++) { const an = Math.random() * 6.283, r = 3 + Math.sqrt(Math.random()) * 34; a.push(Math.cos(an) * r, 0.4 + Math.random() * 14, Math.sin(an) * r); q.push(Math.random()); }
      const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(a, 3)); g.setAttribute('q', new THREE.Float32BufferAttribute(q, 1));
      const p = new THREE.Points(g, new THREE.ShaderMaterial({ uniforms: { t: s.U.t, life: s.U.life, a: { value: new THREE.Color(c1) }, b: { value: new THREE.Color(c2) }, px: { value: renderer.getPixelRatio() * size } }, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
        vertexShader: `uniform float t, px, life; attribute float q; varying float vA, vQ; void main(){ vec3 p = position; p.x += sin(t * 0.3 + q * 40.0) * 1.2; p.y += sin(t * 0.4 + q * 70.0) * 0.8; vec4 mv = modelViewMatrix * vec4(p, 1.0); vQ = q; vA = (0.35 + 0.65 * pow(0.5 + 0.5 * sin(t * (1.0 + q) + q * 90.0), 2.0)) * (0.6 + life * 0.6); gl_PointSize = min(px * 46.0 * (0.4 + q) / -mv.z, 14.0 * px); gl_Position = projectionMatrix * mv; }`,
        fragmentShader: `uniform vec3 a, b; varying float vA, vQ; void main(){ float g = smoothstep(0.5, 0.0, length(gl_PointCoord - 0.5)); gl_FragColor = vec4(mix(a, b, vQ) * 1.3, g * g * vA); }` })); p.frustumCulled = false; root.add(p); return p;
    },
    tick: (fn) => s.ticks.push(fn), after: (fn) => s.after.push(fn), later: (ms, fn) => s.timers.push(setTimeout(() => S === s && fn(), ms)),
    size: (r) => { s.R = r; }, solid: (x, z, r) => { const o = { x, z, r }; s.solids.push(o); return o; },
    plat: (x, z, hx, hz, y) => { const p = { x, z, hx, hz, y }; s.plats.push(p); return p; },
    movePlat(p, x, z) { const m = k.me(); if (P.onGround && Math.abs(m.y - p.y) < 0.06 && Math.abs(m.x - p.x) < p.hx + 0.15 && Math.abs(m.z - p.z) < p.hz + 0.15) { P.pos.x += x - p.x; P.pos.z += z - p.z; } p.x = x; p.z = z; },
    act: (o) => { s.acts.push({ r: 2.4, when: () => true, ...o }); return s.acts.at(-1); },
    me: () => _me.set(P.pos.x - CX, P.pos.y, P.pos.z), goTo: (x, y, z) => { teleport(_go.set(x + CX, y, z), P.yaw); P.pos.y = y + 0.05; },
    person(m, x, y, z, ry = 0) { m.root.userData.keep = true; m.root.position.set(x, y, z); m.root.rotation.y = ry; root.add(m.root); s.people.push(m); return m; },
    onFire: (fn) => { s.fire = fn; document.body.classList.add('aim'); },
    aim(targets) {                                                       // what the crosshair is pointing at
      _ray.setFromCamera(_mid, camera); _ray.near = camera.position.distanceTo(P.pos) * 0.75; _ray.far = 120;
      const h = _ray.intersectObjects(targets, true)[0]; if (h) return { obj: h.object, point: h.point.clone().sub(root.position) };
      const d = _ray.ray.direction, o = _ray.ray.origin; if (d.y < -0.01) { const u = -o.y / d.y; if (u < 60) return { obj: null, floor: true, point: o.clone().addScaledVector(d, u).sub(root.position) }; }
      return { obj: null, point: o.clone().addScaledVector(d, 45).sub(root.position) };
    },
    shoot(hit, c, onLand, follow) {
      P.heading = P.yaw + Math.PI; const m = k.add(_ball, k.neon(c, 1.8), 0, 0, 0); m.scale.setScalar(0.16); const from = k.me().clone(); from.y += 0.95; m.position.copy(from);
      s.shots.push({ m, from, to: hit.point, follow, u: 0, dur: Math.max(0.08, from.distanceTo(hit.point) / 42), onLand }); H.bloop();
    },
    burst: (p, c = color, n = 120, sp = 3.4, up = 2) => H.burst(_b.set(p.x + CX, p.y, p.z), new THREE.Color(c), n, sp, up),
    chime: (...a) => H.chime(...a), bloop: () => H.bloop(), thud: (h) => { H.thud(h); if (!h) { s.shake = 0.4; ui.hurt.classList.remove('go'); void ui.hurt.offsetWidth; ui.hurt.classList.add('go'); speak(s, 'bad'); } },
    pop(text, p, c = color) { const l = makeLabel(text, { size: 0.5, border: '#' + new THREE.Color(c).getHexString() }); l.position.set(p.x, p.y, p.z); root.add(l); s.pops.push({ l, u: 0, y: p.y, w: l.scale.x, h: l.scale.y }); }, toast: (...a) => H.toast(...a),
    wave: () => { s.waveAt = s.t; s.shake = Math.max(s.shake, 0.12); }, life: (x) => { s.lifeTo = x; },
    goal(text, total) { s.total = total; s.last = 0; ui.goal.textContent = text; k.step(0); },
    step(n, txt) { if (n > s.last) { s.quiet = 0; if (n > 0) speak(s, 'good'); } s.last = n; ui.fill.style.width = Math.min(100, n / s.total * 100) + '%'; ui.count.textContent = txt ?? `${n} de ${s.total}`; },
    hint: (html) => { ui.hint.innerHTML = byHand(html); }, cam: camera,
    guide: (fn) => { s.guide = fn; }, view: (o) => { s.view = o; }, orbit: () => { if (!calm) s.cine ??= { win: true, u: 0 }; },          // show the whole world while something happens in it
    seconds: () => s.play,
    choices(list, cb) {
      const key = list ? JSON.stringify(list) : ''; if (key === s.choiceKey) { if (list) s.choiceCb = cb; return; } s.choiceKey = key; s.choiceCb = cb; ui.choices.replaceChildren();
      (list ?? []).forEach((o, i) => { const b = document.createElement('button'); b.type = 'button'; b.className = o.on ? 'on' : ''; const n = document.createElement('kbd'); n.textContent = i + 1; b.append(n); if (o.swatch) { const w = document.createElement('i'); w.style.background = o.swatch; b.append(w); } b.append(o.label); b.onclick = () => s.choiceCb?.(i); ui.choices.append(b); });
    },
    field(value, cb) { if (cb && !ui.field.hidden) return; ui.field.hidden = !cb; if (cb) { ui.input.value = value; ui.input.oninput = () => cb(ui.input.value); } else ui.input.blur(); },
    win({ stat, text, shots, stars = 3, tip = '', download }) {
      if (s.over) return; s.over = true; speak(s, 'win'); s.lifeTo = 1; k.wave(); H.fanfare(); k.choices(null); k.field('', null); ui.root.classList.add('won');
      for (let i = 0; i < 9; i++) k.later(i * 320, () => k.burst(v3((Math.random() - 0.5) * 18, 5 + Math.random() * 5, (Math.random() - 0.5) * 18), new THREE.Color().setHSL(Math.random(), 0.9, 0.62), 130, 4.5, 2));
      const first = !done.has(id), sec = Math.max(1, Math.round(s.play)); done.add(id); if (!(best[id] >= stars)) { best[id] = stars; try { localStorage.setItem(BEST, JSON.stringify(best)); } catch { /* private mode */ } } if (!calm) s.cine ??= { win: true, u: 0 }; portals.forEach(p => p.draw()); H.onDone(id, first, done.size);
      k.later(calm ? 3600 : 5200, () => { ui.stars.textContent = starText(stars); ui.stars.setAttribute('aria-label', `${stars} de 3 estrellas`); ui.endTip.textContent = stars < 3 ? tip : ''; ui.time.textContent = `${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, '0')} min`; const nx = nextWorld(id); ui.next.hidden = !nx; if (nx) { ui.next.textContent = `Siguiente mundo: ${STAGES[nx].name}`; ui.next.onclick = () => go(nx); } ui.passB.textContent = nx ? `Mi pasaporte (${done.size} de 8)` : 'Ver mi pasaporte completo'; ui.passB.classList.toggle('main', !nx); ui.save.hidden = !download; if (download) { ui.save.textContent = download.label; ui.save.onclick = () => download.cv.toBlob((b) => { const a = document.createElement('a'); a.href = URL.createObjectURL(b); a.download = download.name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 4000); }); } ui.endStat.textContent = stat; ui.endText.textContent = text; ui.endShots.replaceChildren(...(shots ?? [])); ui.talk.textContent = `Hablar con ${H.hosts[id] ?? 'el equipo'}`; ui.end.hidden = false; document.exitPointerLock?.(); });
    },
  };
  s.k = k; return s;
}
const _fog = new THREE.Color(), _me = new THREE.Vector3(), _go = new THREE.Vector3(), _b = new THREE.Vector3(), _ray = new THREE.Raycaster(), _mid = new THREE.Vector2(0, 0), _ball = new THREE.SphereGeometry(1, 14, 10), _t = new THREE.Vector3();

// ======================================================================
//  panel
// ======================================================================
function buildUi() {
  const root = document.createElement('div'); root.id = 'worldHud'; root.hidden = true;
  root.innerHTML = `<div class="wIntro" aria-hidden="true"><b></b><span></span></div>
    <section class="wCard" aria-live="polite"><h2></h2><p class="wGoal"></p><div class="wBar"><i></i></div><span class="wCount"></span><p class="wHint"></p></section>
    <button type="button" class="wExit">Volver al pabellón</button>
    <div class="wCross" aria-hidden="true"></div><div class="wFrame" aria-hidden="true" hidden><span></span></div><div class="wFlash" aria-hidden="true"></div><div class="wHurt" aria-hidden="true"></div>
    <div class="wBottom"><label class="wField" hidden>Nombre de tu marca <input maxlength="16" autocomplete="off"></label><div class="wChoices"></div></div>
    <section class="wEnd" hidden><div class="wTop"><span class="wStars" role="img"></span><span class="wTime"></span></div><h2>Mundo superado</h2><b class="wStat"></b><p></p><small class="wTip"></small><div class="wShots"></div><div class="wBtns"><button type="button" class="main wNext"></button><button type="button" class="wSave"></button><button type="button" class="wTalk"></button><a href="/#contacto" target="_blank" rel="noopener">Contar mi caso</a><button type="button" class="wPassB"></button><button type="button" class="wAgain">Jugar otra vez</button><button type="button" class="wBack">Volver al pabellón</button></div></section>
    <section class="wPass" hidden aria-label="Tu pasaporte"><div class="wPassArt"></div><div class="wBtns"><button type="button" class="main wPassSave">Descargar mi pasaporte</button><a href="/#contacto" target="_blank" rel="noopener">Contar mi caso</a><button type="button" class="wPassClose">Cerrar</button></div></section>`;
  document.body.append(root); const q = (s) => root.querySelector(s);
  ui = { root, intro: q('.wIntro'), title: q('.wCard h2'), goal: q('.wGoal'), fill: q('.wBar i'), count: q('.wCount'), hint: q('.wHint'), choices: q('.wChoices'), field: q('.wField'), input: q('.wField input'), frame: q('.wFrame'), flash: q('.wFlash'), hurt: q('.wHurt'), pass: q('.wPass'), passB: q('.wPassB'), end: q('.wEnd'), endStat: q('.wStat'), endText: q('.wEnd p'), endShots: q('.wShots'), endTip: q('.wTip'), stars: q('.wStars'), time: q('.wTime'), next: q('.wNext'), save: q('.wSave'), talk: q('.wTalk') };
  q('.wExit').onclick = q('.wBack').onclick = () => leaveWorld();
  q('.wAgain').onclick = () => S && go(S.id);
  let sheet = null; const file = (cv, name) => cv.toBlob((b) => { const a = document.createElement('a'); a.href = URL.createObjectURL(b); a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 4000); });
  ui.showPass = () => { sheet = passport(brand(), company(), ISLANDS.filter(i => STAGES[i.id]).map(i => ({ world: STAGES[i.id].name, service: D[i.id].name, color: '#' + new THREE.Color(D[i.id].color).getHexString(), stars: done.has(i.id) ? best[i.id] ?? 1 : 0 }))); sheet.setAttribute('role', 'img'); sheet.setAttribute('aria-label', `${done.size} mundos superados`); q('.wPassArt').replaceChildren(sheet); ui.pass.hidden = false; ui.end.hidden = true; q('.wPassSave').focus(); };
  ui.passB.onclick = ui.showPass; q('.wPassClose').onclick = () => { ui.pass.hidden = true; ui.end.hidden = false; }; q('.wPassSave').onclick = () => file(sheet, 'pasaporte-or-k.png');
  // asked once, before the first world
  const dlg = askDlg = document.createElement('dialog'); dlg.id = 'askBrand'; dlg.setAttribute('aria-labelledby', 'abTitle');
  dlg.innerHTML = `<form method="dialog"><h2 id="abTitle"></h2><p>Los mundos se adaptan a ella: su nombre, su logo, su color y lo que hace cada día.</p>
    <label class="abField">Nombre<input class="abName" maxlength="24" autocomplete="off" placeholder="Nombre de la empresa"></label>
    <label class="abField">A qué se dedica<select class="abSector">${Object.entries(SECTORS).map(([k, v]) => `<option value="${k}">${v.label}</option>`).join('')}</select></label>
    <div class="abRow"><label class="abLogo"><span class="abPrev" aria-hidden="true"></span><span class="abTxt">Subir logo</span><input type="file" accept="image/png,image/jpeg,image/webp,image/svg+xml"></label><label class="abCol"><input type="color" aria-label="Color de la marca"><span>Color</span></label><button type="button" class="abNo" hidden>Quitar logo</button></div>
    <p class="abMsg" role="status"></p><div class="wBtns"><button class="main" value="ok"></button><button value="skip" class="abSkip" formnovalidate>Entrar sin nombre</button><button type="button" class="abLink">Copiar enlace para el cliente</button><button type="button" class="abClear">Borrar datos</button></div><input class="abUrl" readonly hidden aria-label="Enlace para el cliente"><small>El nombre, el logo y el color se guardan sólo en este navegador.</small></form>`;
  document.body.append(dlg); const d = (c) => dlg.querySelector(c), msg = (t) => { d('.abMsg').textContent = t; }; let draft = {};
  const paint = () => { const p = d('.abPrev'); p.replaceChildren(); p.style.background = draft.logo ? draft.logoBg : ''; if (draft.logo) { const i = new Image(); i.src = draft.logo; i.alt = ''; p.append(i); } else p.textContent = '+'; d('.abTxt').textContent = draft.logo ? 'Cambiar logo' : 'Subir logo'; d('.abNo').hidden = !draft.logo; d('.abCol input').value = draft.col; };
  const store = () => { const name = cleanName(d('.abName').value); if (name.length < 2) { msg('Escribe el nombre de la empresa.'); d('.abName').focus(); return null; } return saveBrand({ name, sector: d('.abSector').value, col: draft.col, logo: draft.logo, logoBg: draft.logoBg, sy: draft.logo ? 'logo' : draft.sy === 'logo' ? 'orbita' : draft.sy, real: !!draft.logo || draft.real }); };
  H.openBrand = openBrand = (to = '') => { releaseKeys(); document.exitPointerLock?.(); const b = brand(); draft = { col: b.col, logo: b.logo, logoBg: b.logoBg, sy: b.sy, real: b.real }; dlg.dataset.to = to; dlg.returnValue = 'esc'; d('#abTitle').textContent = to ? '¿Cuál es tu empresa?' : 'La empresa del recorrido'; d('.abName').value = company(); d('.abSector').value = b.sector; d('.main').textContent = to ? 'Entrar' : 'Guardar'; d('.abSkip').hidden = !to; d('.abLink').hidden = !!to; d('.abClear').hidden = !!to || !hasBrand(); d('.abUrl').hidden = true; msg(''); paint(); dlg.showModal(); d('.abName').focus(); };
  d('.abLogo input').onchange = async (e) => { const f = e.target.files[0]; e.target.value = ''; if (!f) return; msg('Leyendo el logo…'); try { Object.assign(draft, await readLogo(f), { real: true }); paint(); msg('Listo. Tomamos el color del logo; cámbialo si quieres.'); } catch (er) { msg(er.message); } };
  d('.abCol input').oninput = (e) => { draft.col = e.target.value; draft.real = true; }; d('.abNo').onclick = () => { draft.logo = draft.logoBg = undefined; paint(); d('.abLogo input').focus(); };
  d('.abLink').onclick = async () => { const r = store(); if (!r) return; await r; const u = d('.abUrl'); u.value = clientLink(); u.hidden = false; const lone = brand().logo ? ' El logo no viaja en el enlace: allá verá su nombre y su color.' : ''; try { await navigator.clipboard.writeText(u.value); msg('Enlace copiado.' + lone); } catch { u.focus(); u.select(); msg('Copia el enlace de abajo.' + lone); } };
  d('.abClear').onclick = async () => { await clearBrand(); dlg.returnValue = 'esc'; dlg.close('esc'); H.toast('Datos borrados. El pabellón vuelve a ser de O R-K.', 3500); };
  dlg.querySelector('form').addEventListener('submit', async (e) => { if (e.submitter?.value === 'skip') return; e.preventDefault(); const r = store(); if (!r) return; if (!await r) H.toast('Este navegador no pudo guardar los datos: sirven hasta que cierres la página.', 5000); dlg.close('ok'); });
  dlg.addEventListener('close', () => { const id = dlg.dataset.to; if (dlg.returnValue === 'esc' || !id) { if (id) armed = false; else if (dlg.returnValue === 'ok') H.toast(`Listo: el pabellón y los mundos son de ${company()}`, 3500); return; } asked = true; go(id); }); dlg.addEventListener('cancel', () => { dlg.returnValue = 'esc'; });
  ui.talk.onclick = () => { const id = S?.id; leaveWorld(() => H.talk(id)); };
  ui.input.addEventListener('keydown', (e) => { if (e.key === 'Enter') ui.input.blur(); });
  addEventListener('keydown', (e) => { if (!S || warp || e.target?.closest?.('input')) return; const n = /^(?:Digit|Numpad)([1-9])$/.exec(e.code)?.[1]; if (n && ui.choices.children[n - 1]) S.choiceCb?.(n - 1); });
}
export const worldUi = () => ui;
const nextWorld = (id) => { const o = ISLANDS.map(i => i.id).filter(i => STAGES[i]), at = o.indexOf(id); for (let j = 1; j < o.length; j++) { const n = o[(at + j) % o.length]; if (!done.has(n)) return n; } return null; };

// ======================================================================
//  travel
// ======================================================================
export function initWorlds(hooks) { Object.assign(H, hooks); buildUi(); }
function travel(color, swap) { if (warp) return; releaseKeys(); warp = { u: 0, phase: 0, hold: 0, swap }; gradePass.uniforms.warpCol.value.set(color).lerp(new THREE.Color(0xffffff), 0.35); H.chime(2, 0.8); H.chime(6, 0.8); H.chime(9, 0.6); }
function go(id) { travel(D[id].color, () => { if (S) close(); open(id); }); }
let asked = params.has('still') || params.has('noshow'), askDlg = null; export let openBrand = () => {};
export function enterWorld(id) { if (!STAGES[id] || S || warp || askDlg?.open || !P.active || P.mode !== 'walk') return; if (!asked && !hasBrand()) { openBrand(id); return; } go(id); }
export function leaveWorld(then) {
  if (!S || warp) return; const id = S.id;
  travel(D[id].color, () => { close(); const p = portals.find(x => x.id === id); armed = false; teleport(p.front, p.yaw); P.pitch = 0.1; H.onLeave(id); if (done.size === 8 && !best.fin) { best.fin = 1; try { localStorage.setItem(BEST, JSON.stringify(best)); } catch { /* private mode */ } H.finale(); } then && setTimeout(then, 900); });
}
function open(id) {
  const st = STAGES[id]; S = makeKit(id);
  Object.assign(ARENA, { on: true, look: 0.8, lift: 1.6, minPitch: -0.62, pitch0: 0.12, ground: (x, z, y) => { let g = 0; for (const p of S.plats) if (p.y > g && p.y <= (y ?? 1e9) + 0.35 && Math.abs(x - CX - p.x) < p.hx + 0.15 && Math.abs(z - p.z) < p.hz + 0.15) g = p.y; return g; },
    push: (p, r) => { let x = p.x - CX, z = p.z; for (const o of S.solids) { const dx = x - o.x, dz = z - o.z, d = Math.hypot(dx, dz), m = o.r + r; if (d < m && d > 1e-4) { x = o.x + dx / d * m; z = o.z + dz / d * m; } } const d = Math.hypot(x, z), L = S.R - r; if (d > L) { x *= L / d; z *= L / d; } p.x = x + CX; p.z = z; } });
  document.body.classList.add('inworld'); document.body.classList.remove('aim'); ui.root.hidden = false; ui.root.classList.remove('won'); ui.end.hidden = true; ui.pass.hidden = true; ui.frame.hidden = true; ui.field.hidden = true; ui.choices.replaceChildren(); ui.hint.textContent = '';
  ui.root.style.setProperty('--wc', '#' + new THREE.Color(D[id].color).getHexString()); ui.title.textContent = st.name;
  ui.intro.children[0].textContent = st.name; ui.intro.children[1].textContent = `Mundo de ${D[id].name}`; ui.intro.classList.remove('go'); void ui.intro.offsetWidth; ui.intro.classList.add('go');
  P.keepDist = P.dist; P.dist = 5.6;
  S.ws.add(P.m.root, H.burstPts); nameTag(false);
  const g = gate(D[id].color); g.position.set(0, 0, S.R - 1.4); st.build(S.k); g.position.z = S.R - 1; g.rotation.y = Math.PI; S.root.add(g);
  const tag = makeLabel('Volver al pabellón', { size: 0.3 }); tag.position.set(0, 3.3, 0); g.add(tag); S.k.act({ x: 0, z: S.R - 1.6, r: 2, label: 'Volver al pabellón', fn: () => leaveWorld() });
  teleport(_go.set(CX, 0, S.R - 9.5), 0); P.pitch = ARENA.pitch0; S.gate = g;
  composer.passes[0].scene = S.ws; if (gtao) gtao.enabled = false; ui.root.classList.toggle('arriving', !!S.cine); buildPointer(S); buildHost(S);
  H.onEnter(id);
}
function nameTag(on) { P.m.root.traverse(o => { if (o.isSprite) o.visible = on; }); }      // it would sit right under the crosshair
function close() {
  const s = S; S = null; s.timers.forEach(clearTimeout); s.cleanup?.(); s.k.cleanup?.();
  scene.add(P.m.root, H.burstPts); P.m.root.visible = true; nameTag(true); P.dist = P.keepDist ?? 6; ui.root.classList.remove('arriving');
  const drop = (o) => { if (o.userData.keep) return; o.children.forEach(drop); if (o === s.ws) return; o.geometry?.dispose(); o.dispose?.(); for (const m of [o.material].flat()) if (m) { m.map?.dispose(); m.dispose(); } }; drop(s.ws); s.texs.forEach(t => t.dispose());
  ARENA.on = false; ui.root.hidden = true; document.body.classList.remove('inworld', 'aim'); composer.passes[0].scene = scene; if (gtao) gtao.enabled = true;
}

// ======================================================================
//  per frame
// ======================================================================
// runs always: the warp itself, and the gates while you walk in the pavilion
export function tickPortals(dt, t) {
  portalU.t.value = t;
  if (warp) {
    const w = warp;
    if (w.phase === 0) { w.u += dt / 0.95; if (w.u >= 1) { w.u = 1; w.phase = 1; } }
    else if (w.phase === 1) { if (w.hold === 1) w.swap(); if (++w.hold > 4) w.phase = 2; }         // the screen is one flat colour while everything is swapped
    else { w.u -= dt / 1.1; if (w.u <= 0) { w.u = 0; warp = null; } }
    gradePass.uniforms.warp.value = w.u;
  }
  if (S || !P.active || P.mode !== 'walk') return;
  let close = false;
  for (const p of portals) { const d = Math.hypot(p.pos.x - P.pos.x, p.pos.z - P.pos.z); if (d < 3) close = true; p.g.film.material.uniforms.near.value = clamp(1.4 - d / 5, 0, 1); if (armed && !warp && d < 0.75) enterWorld(p.id); }
  if (!close) armed = true;
}
// the host of the stand comes along, walks beside you and reacts
const wrapText = (t, n = 27) => t.split(' ').reduce((a, w) => { if ((a.at(-1) + ' ' + w).length > n) a.push(w); else a[a.length - 1] += (a.at(-1) ? ' ' : '') + w; return a; }, ['']).join('\n');
function buildHost(s) {
  const m = H.staff(s.id); if (!m) return; s.k.person(m, 2.6, 0, s.R - 11, 0); const tag = makeLabel('…', { size: 0.27, border: '#' + new THREE.Color(s.color).getHexString(), font: '600 40px Inter' }); tag.visible = false; s.root.add(tag);
  s.host = { m, tag, until: 0, next: 0, hi: false, fixed: s.id === 'helada' ? new THREE.Vector3(3.6, 0, 9.5) : null }; if (s.host.fixed) m.root.position.copy(s.host.fixed); play(m, 'idle', 0);
}
function speak(s, kind, force) {
  const h = s.host, L = HOST[s.id]?.[kind]; if (!h || !L || (s.t < h.next && kind !== 'win' && !force)) return; const line = Array.isArray(L) ? L[h.n = ((h.n ?? -1) + 1) % L.length] : L;
  h.tag.set(wrapText(byHand(line).replaceAll('{m}', company() || 'tu empresa')).replaceAll('Mantén Shift para saltar más lejos.', isTouch ? 'Empuja el control hasta el fondo.' : 'Mantén Shift para saltar más lejos.')); h.tag.visible = true; h.until = s.t + 2.4 + line.length * 0.045; h.next = h.until + (kind === 'good' ? 3 : 0.6); h.mood = kind; H.voice();
}
function tickHost(s, dt, me) {
  const h = s.host; if (!h) return; const r = h.m.root.position, busy = s.t < h.until; if (!s.cine && !h.hi) { h.hi = true; speak(s, 'hi', true); }
  if (!s.over && !s.cine) { s.quiet += dt; if (s.quiet > 24) { s.quiet = 0; speak(s, 'idle'); } }
  let x, z; if (h.fixed) { x = h.fixed.x; z = h.fixed.z; } else { const y = P.yaw, up = me.y > 0.6; if (up) { const l = Math.hypot(me.x, me.z) || 1; x = me.x / l * 14; z = me.z / l * 14; } else { const tall = innerWidth < innerHeight, sd = tall ? 1.05 : 1.95, fw = tall ? 1.9 : 0.9; x = me.x + Math.cos(y) * sd - Math.sin(y) * fw; z = me.z - Math.sin(y) * sd - Math.cos(y) * fw; } }
  const dx = x - r.x, dz = z - r.z, d = Math.hypot(dx, dz); if (d > 16) { r.x = x; r.z = z; } else if (d > (h.run ? 0.3 : 1.3)) { h.run = true; const v = Math.min(d, dt * (d > 5 ? 10 : 6)); _go.set(r.x + dx / d * v + CX, 0, r.z + dz / d * v); ARENA.push(_go, 0.35); r.x = _go.x - CX; r.z = _go.z; h.m.root.rotation.y = Math.atan2(dx, dz); play(h.m, 'run'); } else { h.run = false; const a = Math.atan2(me.x - r.x, me.z - r.z), o = Math.atan2(Math.sin(a - h.m.root.rotation.y), Math.cos(a - h.m.root.rotation.y)); h.m.root.rotation.y += o * Math.min(1, dt * 6); play(h.m, s.over || (busy && h.mood === 'good') ? 'cheer' : busy ? 'talk' : 'idle'); }
  h.m.root.visible = Math.hypot(r.x + CX - camera.position.x, r.z - camera.position.z) > 1.5 || camera.position.y > 3; h.tag.visible = busy && h.m.root.visible; h.tag.center.x = innerWidth < innerHeight ? 0.74 : 0.5; h.tag.position.set(r.x, r.y + 1.62 + h.tag.scale.y / 2, r.z);
}
// little notes that jump out of what you just did, and the shake of a blow
function tickFeel(s, dt) {
  for (let i = s.pops.length - 1; i >= 0; i--) { const p = s.pops[i]; p.u += dt / 1.3; const e = Math.min(1, p.u * 5), b = 1 + Math.sin(Math.min(1, p.u * 4) * Math.PI) * 0.35; p.l.position.y = p.y + 0.6 + (1 - (1 - Math.min(1, p.u)) ** 3) * 1.5; p.l.scale.set(p.w * e * b, p.h * e * b, 1); p.l.material.opacity = Math.min(1, (1 - p.u) * 3); if (p.u >= 1) { s.root.remove(p.l); p.l.material.map.dispose(); p.l.material.dispose(); s.pops.splice(i, 1); } }
  if (s.shake > 0.005 && !s.cine && !calm) { (s.real ??= new THREE.Vector3()).copy(camera.position); const q = s.shake * 0.28; camera.position.x += (Math.random() - 0.5) * q; camera.position.y += (Math.random() - 0.5) * q; camera.updateMatrixWorld(); } s.shake *= Math.exp(-dt * 7);
}
// a marker over the next thing to do, and an arrow at the hero's feet when it is far
function buildPointer(s) {
  const m = new THREE.MeshBasicMaterial({ color: new THREE.Color(s.color).lerp(new THREE.Color(0xffffff), 0.45).multiplyScalar(1.25), toneMapped: false, transparent: true, depthWrite: false, side: THREE.DoubleSide }), g = s.arrow = new THREE.Group(), sh = new THREE.Shape([[-0.3, 0], [0, 0.26], [0.3, 0], [0.3, 0.16], [0, 0.42], [-0.3, 0.16]].map(p => new THREE.Vector2(...p)));
  s.chev = [0, 1, 2].map((i) => { const c = new THREE.Mesh(new THREE.ShapeGeometry(sh).rotateX(-Math.PI / 2), m.clone()); c.position.z = -0.95 - i * 0.34; g.add(c); return c; });
  s.mark = new THREE.Mesh(new THREE.ConeGeometry(0.26, 0.5, 4).rotateX(Math.PI), m); g.visible = s.mark.visible = false; s.root.add(g, s.mark);
}
function tickPointer(s, t, me) {
  const p = !s.over && !s.cine && s.guide ? s.guide(me) : null; s.arrow.visible = s.mark.visible = !!p; if (!p) return;
  const dx = p.x - me.x, dz = p.z - me.z, d = Math.hypot(dx, dz); s.mark.position.set(p.x, p.y + Math.sin(t * 3.4) * 0.16, p.z); s.mark.rotation.y = t * 1.8;
  s.arrow.visible = d > 3.2 && P.onGround; s.arrow.position.set(me.x, me.y + 0.04, me.z); s.arrow.rotation.y = Math.atan2(-dx, -dz); s.chev.forEach((c, i) => { c.material.opacity = 0.2 + 0.75 * Math.pow(0.5 + 0.5 * Math.sin(t * 6 - i * 1.1), 2); });
}
// the arrival flies over the world and lands behind the hero; the ending circles what the visitor achieved
const _cp = new THREE.Vector3(), _cq = new THREE.Quaternion(), _cm = new THREE.Matrix4(), ease = (x) => x * x * (3 - 2 * x);
export function beforeWorld() { if (S?.real) camera.position.copy(S.real); }
function tickCine(s, dt) {
  const c = s.cine; if (!c) { s.real = null; return; } if (warp && warp.phase < 2) return;
  (s.real ??= new THREE.Vector3()).copy(camera.position); s.realQ.copy(camera.quaternion); const v = { r: 23, h: 13, y: 4, ...s.view };
  let a, r, h, w; c.u += dt;
  if (c.win) { a = Math.atan2(s.real.z, s.real.x - CX) + c.u * 0.22; r = v.r; h = v.h * 0.8; w = ease(Math.min(1, c.u / 1.8)); }
  else { const e = Math.min(1, c.u / 3.6); a = Math.PI / 2 + 1.15 * (1 - e); r = v.r; h = v.h; w = ease(clamp((e - 0.3) / 0.7, 0, 1)); if (e >= 1) { s.cine = null; s.real = null; ui.root.classList.remove('arriving'); return; } }
  _cp.set(CX + Math.cos(a) * r, h, Math.sin(a) * r); _cm.lookAt(_cp, _t.set(CX, v.y, 0), camera.up); _cq.setFromRotationMatrix(_cm); if (!c.win) w = 1 - w;
  camera.position.copy(s.real).lerp(_cp, w); if (!c.win) camera.position.y += Math.sin(w * Math.PI) * 1.5; camera.quaternion.copy(s.realQ).slerp(_cq, w); camera.updateMatrixWorld();
}
addEventListener('pointerdown', () => { if (S?.cine && !S.cine.win && S.cine.u > 0.3) S.cine.u = Math.max(S.cine.u, 3); });

export function updateWorld(dt, raw) {
  const s = S; if (!s) return; tickCine(s, dt); if (!s.cine && !s.over) s.play += dt; H.level(Math.max(s.U.life.value, s.over ? 1 : 0)); s.t += dt; const t = s.t; s.U.t.value = t; clock = t;
  renderer.toneMappingExposure = 0.95; bloom.strength = 0.42; gradePass.uniforms.time.value = t % 100; gradePass.uniforms.night.value = 0;
  s.U.life.value += (s.lifeTo - s.U.life.value) * Math.min(1, dt * 1.5); s.U.wave.value = s.waveAt < 0 || t - s.waveAt > 7 ? -1 : (t - s.waveAt) * 14;
  if (s.sky && s.ws.fog) s.ws.fog.color.copy(s.sky.hor.value).add(_fog.copy(s.sky.glow.value).multiplyScalar(0.12 + s.U.life.value * 0.35));
  const me = s.k.me(); s.floorU?.hero.value.set(me.x, me.z);
  s.key.target.position.copy(P.pos); s.key.position.copy(P.pos).add(_t.set(9, 22, 10));
  for (let i = s.shots.length - 1; i >= 0; i--) {
    const b = s.shots[i]; b.u += dt / b.dur; if (b.follow) b.to = b.follow(); b.m.position.lerpVectors(b.from, b.to, Math.min(1, b.u));
    if (b.u >= 1) { s.shots.splice(i, 1); s.root.remove(b.m); b.m.material.dispose(); b.onLand?.(b.to); }
  }
  s.gate.visible = camera.position.z < s.gate.position.z - 0.6 || Math.abs(camera.position.x - CX) > 4;      // never between the lens and the hero
  for (const m of s.people) { if (m.busy > 0) m.busy -= dt; m.mixer.update(dt); }
  for (const f of s.ticks) f(dt, t, me);
  if (S === s) { tickPointer(s, t, me); tickHost(s, dt, me); tickFeel(s, dt); }
}
export function afterWorldRender() { if (S) for (const f of S.after) f(); }
function nearestAct() { if (!S) return null; const m = S.k.me(); let best = null, bd = 1e9; for (const a of S.acts) { const d = Math.hypot(a.x - m.x, a.z - m.z); if (d < a.r && d < bd && Math.abs((a.y ?? 0) - m.y) < 1.6 && a.when()) { best = a; bd = d; } } return best; }
export const worldPrompt = () => { const a = S?.cine || S?.over ? null : nearestAct(); return a ? `<b>E</b> · ${typeof a.label === 'function' ? a.label() : a.label}` : ''; };
export function worldInteract() { if (S?.cine || S?.over) return; const a = nearestAct(); if (a) a.fn(); }
export function worldAction() { if (!S) return false; if (!warp && !S.over && !S.cine && S.fire) S.fire(); return true; }
