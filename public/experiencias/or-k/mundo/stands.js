// The eight service installations of the pavilion. Built with the same art kit as the worlds; whatever never moves is merged per material (few draw calls).
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { NOISE, LOW } from './core.js';
import { artKit } from './art.js';

const TAU = Math.PI * 2, V3 = (x, y, z) => new THREE.Vector3(x, y, z), css = (c) => '#' + new THREE.Color(c).getHexString();
const VIO = 0x7c3cff;

// ---------- context: everything is drawn in "stand units" (deck radius ≈ 11), local +Z faces the lobby ----------
export function standCtx({ group, S, color, block, floorY }, { ticks, U, canvasTex }) {
  const root = new THREE.Group(); root.scale.setScalar(S); root.position.y = floorY(0, 0); group.add(root);
  const live = new THREE.Group(); live.userData.live = true; root.add(live);
  const k = { root, U: { t: U.time, life: { value: 1 } }, LOW,
    std: (c, o = {}) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.45, metalness: 0.15, ...o }),
    neon: (c, i = 1.5) => new THREE.MeshBasicMaterial({ color: new THREE.Color(c).multiplyScalar(i), toneMapped: false }),
    add(geo, mat, x = 0, y = 0, z = 0, parent = root) { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.castShadow = !mat.transparent && !mat.isMeshBasicMaterial && !mat.isShaderMaterial; m.receiveShadow = m.castShadow; parent.add(m); return m; },
    canvas: (w, h, draw) => canvasTex(w, h, draw), tick: (f) => ticks.push((t, dt) => f(dt, t)), solid: (x, z, r) => block(x * S, z * S, r * S), person() {} };
  const A = artKit(k);
  A.metal.color.set(0x4b515f); A.metal.metalness = 0.75; A.metal.roughness = 0.34; A.dark.color.set(0x1b1d25); A.gold.emissiveIntensity = 0.12;
  const n = k.neon(color, 1.15), soft = k.neon(color, 0.8);
  // a real display: rounded body, chrome lip, light line behind; optional foot
  const panel = (w, h, tex, x, y, z, ry = 0, { p = root, foot = false, gain = 0.85, tilt = 0, back = true, d = 0.14 } = {}) => {
    const g = A.group(x, y, z, ry, p), q = tilt ? A.group(0, 0, 0, 0, g) : g; if (tilt) q.rotation.x = tilt;
    A.box(w + 0.2, h + 0.2, d, A.dark, 0, 0, 0, q, 0.07); A.box(w + 0.26, h + 0.26, d * 0.35, A.chrome, 0, 0, -d * 0.2, q, 0.05);
    k.add(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ map: tex, color: new THREE.Color(gain, gain, gain) }), 0, 0, d / 2 + 0.006, q);
    if (back) { A.box(w * 0.5, h * 0.4, 0.06, A.metal, 0, 0, -d / 2 - 0.02, q, 0.03); A.box(w * 0.62, 0.035, 0.03, soft, 0, h * 0.32, -d / 2 - 0.01, q, 0.01); }
    if (foot) { A.lathe([[0, 0], [0.62, 0], [0.62, 0.05], [0.5, 0.09], [0.1, 0.12], [0.075, 0.2], [0.075, y - h / 2 + 0.3]], A.metal, 0, -y, -0.13, g, 32); A.ring(0.56, 0.014, n, 0, -y + 0.075, -0.13, g); }
    return g;
  };
  // machined plinth with a line of light under the lip
  const plinth = (r, h, x = 0, z = 0, mat = A.metal) => { A.lathe([[0, 0], [r + 0.35, 0], [r + 0.35, 0.08], [r + 0.2, 0.16], [r, 0.2], [r - 0.06, h - 0.16], [r + 0.06, h - 0.12], [r + 0.1, h - 0.04], [r + 0.04, h], [0, h]], mat, x, 0, z, root, 72); A.ring(r + 0.27, 0.02, n, x, 0.14, z); A.ring(r - 0.0, 0.022, n, x, h - 0.17, z); };
  return { k, A, root, live, n, soft, panel, plinth, color, block: k.solid, canvasTex };
}

// merge the still meshes of a stand by material
export function bake(root) {
  root.updateMatrixWorld(true); const inv = root.matrixWorld.clone().invert(), by = new Map(), gone = [];
  const walk = (o) => { if (o.userData.live) return; if (o.isMesh && !o.isInstancedMesh && !Array.isArray(o.material) && !o.material.transparent && !o.material.isShaderMaterial && !o.userData.live) { (by.get(o.material) ?? by.set(o.material, []).get(o.material)).push(o); } o.children.forEach(walk); };
  walk(root);
  for (const [mat, list] of by) {
    if (list.length < 2) continue;
    const geos = list.map((m) => { const src = m.geometry.index ? m.geometry.toNonIndexed() : m.geometry.clone(), g = new THREE.BufferGeometry(); for (const a of ['position', 'normal', 'uv']) g.setAttribute(a, src.attributes[a] ?? new THREE.BufferAttribute(new Float32Array(src.attributes.position.count * 2), 2)); return g.applyMatrix4(inv.clone().multiply(m.matrixWorld)); });
    const m = new THREE.Mesh(mergeGeometries(geos), mat); m.castShadow = list.some(q => q.castShadow); m.receiveShadow = m.castShadow; root.add(m); gone.push(...list);
  }
  for (const m of gone) { if (m.children.length) { const g = new THREE.Group(); g.position.copy(m.position); g.quaternion.copy(m.quaternion); g.scale.copy(m.scale); while (m.children.length) g.add(m.children[0]); m.parent.add(g); } m.removeFromParent(); }
}

// ======================================================================  01 · Tecnología: data centre around a live reactor
export function tech({ k, A, live, n, panel, plinth, color, block, canvasTex }, T) {
  const led = canvasTex(256, 768, (c, w, h) => { c.fillStyle = '#07080f'; c.fillRect(0, 0, w, h); for (let y = 8, i = 0; y < h - 30; y += 38, i++) { c.fillStyle = i % 5 === 4 ? '#0c0e18' : '#171a28'; c.beginPath(); c.roundRect(8, y, w - 16, 32, 4); c.fill(); if (i % 5 === 4) { c.fillStyle = '#23283a'; for (let x = 18; x < w - 18; x += 9) c.fillRect(x, y + 6, 4, 20); continue; } c.fillStyle = '#2a3048'; c.fillRect(16, y + 6, 88, 20); c.fillStyle = '#0a0c14'; for (let x = 20; x < 100; x += 8) c.fillRect(x, y + 9, 4, 14); for (let x = 118; x < w - 20; x += 13) for (const q of [8, 19]) { const r = Math.random(); c.fillStyle = r < 0.42 ? css(color) : r < 0.62 ? '#7affd2' : r < 0.67 ? '#ffb84d' : '#20263a'; c.fillRect(x, y + q, 8, 5); } } });
  const face = new THREE.MeshBasicMaterial({ map: led.tex }), glass = k.std(0xbfe9ff, { transparent: true, opacity: 0.1, roughness: 0.03, metalness: 0.3, depthWrite: false });
  let blink = 0; k.tick((dt) => { blink += dt; if (blink > 0.35) { blink = 0; led.redraw(); } });
  const tops = [], vents = [];
  for (let i = 0; i < 7; i++) {
    const a = Math.PI + 0.25 + i * (Math.PI - 0.5) / 6, x = Math.cos(a) * 6.6, z = Math.sin(a) * 6.6, h = 3.5 + (i % 3) * 0.5, g = A.group(x, 0, z, Math.atan2(-x, -z));
    A.box(1.6, h, 1.25, A.metal, 0, h / 2 + 0.12, 0, g, 0.07); A.box(1.5, 0.14, 1.15, A.dark, 0, 0.07, 0, g, 0.03);
    k.add(new THREE.PlaneGeometry(1.24, h - 0.36), face, 0, h / 2 + 0.12, 0.632, g); k.add(new THREE.PlaneGeometry(1.34, h - 0.24), glass, 0, h / 2 + 0.12, 0.69, g);
    for (const s of [-1, 1]) A.box(0.05, h - 0.2, 0.06, n, s * 0.73, h / 2 + 0.12, 0.62, g, 0.015); A.box(0.05, 0.7, 0.09, A.chrome, 0.56, h / 2 + 0.1, 0.72, g, 0.02);
    for (let j = 0; j < 6; j++) vents.push(new THREE.BoxGeometry(1.2, 0.03, 0.07).translate(0, h + 0.14, -0.4 + j * 0.16).applyMatrix4(new THREE.Matrix4().makeRotationY(g.rotation.y).setPosition(x, 0, z)));
    A.cyl(0.13, 0.16, 0.24, A.chrome, 0, h + 0.22, 0, g, 20); tops.push(V3(x, h + 0.3, z)); block(x, z, 1);
  }
  k.add(mergeGeometries(vents), A.dark);
  plinth(1.6, 1); block(0, 0, 1.9);
  const cy = 3.9, plasma = k.add(new THREE.SphereGeometry(1.15, 48, 32), new THREE.ShaderMaterial({ uniforms: { t: k.U.t, c: { value: new THREE.Color(color) } }, vertexShader: 'varying vec3 q, n, e; void main(){ q = position; n = normalMatrix * normal; vec4 m = modelViewMatrix * vec4(position, 1.0); e = -m.xyz; gl_Position = projectionMatrix * m; }', fragmentShader: NOISE + 'uniform float t; uniform vec3 c; varying vec3 q, n, e; void main(){ float a = snoise(q * 1.6 + vec3(0.0, t * 0.5, 0.0)), b = 1.0 - abs(snoise(q * 2.6 + a + t * 0.3)), f = pow(1.0 - abs(dot(normalize(n), normalize(e))), 2.0); gl_FragColor = vec4(mix(c * 0.05, c * 0.9, pow(b, 4.0)) + vec3(0.6, 0.9, 1.0) * pow(b, 14.0) * 0.8 + c * f, 1.0); }' }), 0, cy, 0, live);
  A.halo(color, 5, 0, cy, 0, live, 0.22);
  for (let i = 0; i < 4; i++) { const g = A.group(0, 0, 0, i * TAU / 4 + 0.78), c = new THREE.CatmullRomCurve3([V3(1.45, 0.95, 0), V3(2.05, 2.1, 0), V3(2.15, 3.9, 0), V3(1.6, 5.3, 0), V3(0.9, 5.8, 0)]); k.add(new THREE.TubeGeometry(c, 36, 0.1, 10), A.metal, 0, 0, 0, g); k.add(new THREE.TubeGeometry(c, 36, 0.026, 6), n, -0.1, 0, 0, g); }
  const rings = [1.55, 1.75, 1.95].map((r, i) => { const m = k.add(new THREE.TorusGeometry(r, 0.045, 10, 90), i === 1 ? n : A.chrome, 0, cy, 0, live); for (let j = 0; j < 4; j++) k.add(new THREE.SphereGeometry(0.09, 14, 10), i === 1 ? A.chrome : n, Math.cos(j * TAU / 4) * r, Math.sin(j * TAU / 4) * r, 0, m); return m; });
  // data cables from every rack to the core, with packets running through them
  const packets = new THREE.InstancedMesh(new RoundedBoxGeometry(0.19, 0.19, 0.19, 2, 0.04), k.neon(0x9ff5dc, 1.3), 14); packets.frustumCulled = false; live.add(packets);
  const curves = tops.map((p) => { const q = new THREE.CatmullRomCurve3([p, V3(p.x * 0.92, p.y + 1.5, p.z * 0.92), V3(p.x * 0.45, 6.9, p.z * 0.45), V3(0, 6.1, 0)]); k.add(new THREE.TubeGeometry(q, 40, 0.045, 8), A.rubber); k.add(new THREE.TubeGeometry(q, 40, 0.012, 5), n, 0, 0.045, 0); return q; });
  A.lathe([[0, 5.75], [0.95, 5.75], [1, 5.85], [0.6, 6.1], [0.2, 6.25], [0, 6.25]], A.metal); A.ring(0.98, 0.02, n, 0, 5.82, 0);
  const M = new THREE.Matrix4(), P = V3(), Q = new THREE.Quaternion(), E = new THREE.Euler(), O = V3(1, 1, 1);
  k.tick((dt, t) => { rings.forEach((r, i) => r.rotation.set(t * (0.3 + i * 0.12), t * (0.22 - i * 0.2) + i, 0)); plasma.scale.setScalar(1 + Math.sin(t * 2) * 0.02); for (let i = 0; i < 14; i++) { let u = (i * 0.37 + t * 0.2) % 1; if (i & 1) u = 1 - u; curves[i % 7].getPoint(u, P); packets.setMatrixAt(i, M.compose(P, Q.setFromEuler(E.set(t, t * 1.4, 0)), O)); } packets.instanceMatrix.needsUpdate = true; });
  // two workstations with the code being written
  for (const s of [-1, 1]) { const code = T.codeTexture(color), g = panel(3, 2.05, code.tex, s * 5.7, 2.35, 1.9, -s * 0.55, { foot: true }); void g; block(s * 5.7, 1.9, 0.9); k.tick((dt) => { code.tex.offset.y -= dt * 0.03; }); }
}

// ======================================================================  02 · Marketing: glass funnel that turns people into sales
export function marketing({ k, A, live, n, panel, plinth, color, block }, T) {
  plinth(2, 0.8); block(0, 0, 2.2);
  const fr = (u) => 0.42 + 3.1 * Math.pow(u, 1.7), H = 5.2, y0 = 2.3, prof = []; for (let i = 0; i <= 40; i++) { const u = i / 40; prof.push([fr(u), u * H]); }
  const bands = [color, 0xffb35c, 0xffd98a, 0x9371ff];
  const glass = new THREE.ShaderMaterial({ uniforms: { c: { value: new THREE.Color(color) }, g: { value: new THREE.Color(0xffc46a) }, t: k.U.t }, transparent: true, depthWrite: false, side: THREE.DoubleSide,
    vertexShader: 'varying vec3 n, e; varying vec2 u; void main(){ u = uv; n = normalMatrix * normal; vec4 m = modelViewMatrix * vec4(position, 1.0); e = -m.xyz; gl_Position = projectionMatrix * m; }',
    fragmentShader: 'uniform vec3 c, g; uniform float t; varying vec3 n, e; varying vec2 u; void main(){ float f = pow(1.0 - abs(dot(normalize(n), normalize(e))), 1.8), s = pow(0.5 + 0.5 * sin(u.x * 75.4 + u.y * 9.0 + t * 0.4), 24.0); vec3 k = mix(g, c, smoothstep(0.0, 0.7, u.y)); gl_FragColor = vec4(mix(k, vec3(1.0), f * 0.45 + s * 0.4), 0.2 + f * 0.6 + s * 0.12); }' }), fun = A.lathe(prof, glass, 0, y0, 0, k.root, 90); fun.renderOrder = 3;
  [0, 0.34, 0.67, 1].forEach((u, i) => { A.ring(fr(u), i === 3 ? 0.09 : 0.05, A.chrome, 0, y0 + u * H, 0); if (i) A.ring(fr(u) + 0.02, 0.025, k.neon(bands[3 - i], 1.1), 0, y0 + u * H + 0.1, 0); });
  for (let i = 0; i < 3; i++) { const g = A.group(0, 0, 0, i * TAU / 3 + 0.5); k.add(new THREE.TubeGeometry(new THREE.CatmullRomCurve3([V3(fr(1), y0 + H, 0), V3(3.75, 5.2, 0), V3(2.5, 2.4, 0), V3(1.9, 0.75, 0)]), 40, 0.075, 10), A.chrome, 0, 0, 0, g); }
  // coins piling up at the bottom: the sale
  const coin = new THREE.CylinderGeometry(0.3, 0.3, 0.08, 28), coins = []; for (let i = 0; i < 46; i++) { const a = i * 2.4, r = Math.sqrt(i / 46) * 1.45, h = Math.floor((1.5 - r) * 5); for (let j = 0; j <= h; j++) coins.push(coin.clone().rotateX((Math.random() - 0.5) * 0.12).translate(Math.cos(a) * r, 0.85 + j * 0.085, Math.sin(a) * r)); }
  k.add(mergeGeometries(coins), A.gold);
  // people as little pawns that enter at the top; those who convert turn gold
  const pawn = mergeGeometries([new THREE.SphereGeometry(0.1, 14, 10).translate(0, 0.17, 0), new THREE.LatheGeometry([[0, -0.12], [0.13, -0.12], [0.12, -0.05], [0.05, 0.05], [0.07, 0.1], [0, 0.1]].map(q => new THREE.Vector2(...q)), 16)].map(g => g.toNonIndexed()));
  const N = 64, leads = new THREE.InstancedMesh(pawn, k.std(0xffffff, { roughness: 0.3, emissive: 0xffffff, emissiveIntensity: 0.12 }), N), M = new THREE.Matrix4(), P = V3(), Q = new THREE.Quaternion(), O = V3(), E = new THREE.Euler(), cc = new THREE.Color(), hi = new THREE.Color(0xffc23d), lo = new THREE.Color(color).lerp(new THREE.Color(0xffffff), 0.45);
  leads.frustumCulled = false; live.add(leads); for (let i = 0; i < N; i++) leads.setColorAt(i, lo);
  k.tick((dt, t) => { for (let i = 0; i < N; i++) { const u = 1 - (i * 0.618034 + t * 0.045) % 1, a = (Math.sin(i * 78.2) * 43758.5 % 1) * TAU + (1 - u) * 6, r = fr(u) * (0.2 + 0.62 * Math.abs(Math.sin(i * 12.9) * 4375.8 % 1)); P.set(Math.cos(a) * r, y0 + u * H, Math.sin(a) * r); if (u < 0.05) P.y -= (0.05 - u) * 24; M.compose(P, Q.setFromEuler(E.set(0, a, Math.sin(t + i) * 0.3)), O.setScalar(0.9 + u * 0.5)); leads.setMatrixAt(i, M); leads.setColorAt(i, cc.copy(hi).lerp(lo, Math.min(1, u * 1.7))); } leads.instanceMatrix.needsUpdate = leads.instanceColor.needsUpdate = true; });
  [['CTR', 'clics que llegan', true], ['CPA', 'coste por cliente', false], ['ROAS', 'retorno de inversión', true], ['CONVERSIÓN', 'visitas → ventas', true]].forEach(([l, s, up], i) => { const a = -Math.PI + 0.42 + i * (Math.PI - 0.84) / 3, x = Math.cos(a) * 7.1, z = Math.sin(a) * 7.1; panel(3.2, 1.6, T.metricCard(l, s, color, up).tex, x, 2.7, z, Math.atan2(-x, 6 - z), { foot: true }); block(x, z, 0.8); });
  // megaphone that opens the campaign
  const g = A.group(5.9, 0, 2, -0.9); A.lathe([[0, 0], [0.75, 0], [0.75, 0.07], [0.12, 0.14], [0.08, 0.3], [0.08, 1.9]], A.metal, 0, 0, 0, g, 32); const m = A.group(0, 2.2, 0, 0, g); m.rotation.x = -0.25; const red = k.std(color, { roughness: 0.28 }), horn = A.lathe([[0.24, 0], [0.3, 0.5], [0.5, 1.1], [0.95, 1.7], [1.02, 1.74], [0.9, 1.72], [0.44, 1.1], [0.2, 0.4]], red, 0, 0, 0, m, 48); horn.rotation.x = Math.PI / 2; horn.material.side = THREE.DoubleSide; A.cyl(0.32, 0.26, 0.55, A.white, 0, 0, -0.2, m, 32).rotation.x = Math.PI / 2; A.cyl(0.18, 0.32, 0.2, A.dark, 0, 0, -0.55, m, 32).rotation.x = Math.PI / 2; A.box(0.14, 0.6, 0.2, A.dark, 0, -0.42, 0.05, m, 0.05); block(5.9, 2, 0.9);
}

// ======================================================================  03 · Comunidad: a real phone and the reactions flying out of it
export function communityStage({ k, A, live, n, plinth, color, block }, T) {
  plinth(2.4, 0.45); block(0, 0, 2.6);
  const g = A.group(0, 3.9, 0, 0, live), feed = T.feedTexture(color);
  A.box(3.1, 6, 0.36, A.chrome, 0, 0, 0, g, 0.17); A.box(3, 5.9, 0.38, A.dark, 0, 0, 0, g, 0.18);
  const rr = new THREE.Shape(), w = 1.38, h = 2.83, r = 0.3; rr.moveTo(-w + r, -h); rr.lineTo(w - r, -h); rr.quadraticCurveTo(w, -h, w, -h + r); rr.lineTo(w, h - r); rr.quadraticCurveTo(w, h, w - r, h); rr.lineTo(-w + r, h); rr.quadraticCurveTo(-w, h, -w, h - r); rr.lineTo(-w, -h + r); rr.quadraticCurveTo(-w, -h, -w + r, -h);
  const sg = new THREE.ShapeGeometry(rr, 10), uv = sg.attributes.uv, ps = sg.attributes.position; for (let i = 0; i < uv.count; i++) uv.setXY(i, ps.getX(i) / w / 2 + 0.5, ps.getY(i) / h / 2 + 0.5);
  const sm = new THREE.MeshBasicMaterial({ map: feed.tex, color: 0xdcdcdc }); k.add(sg, sm, 0, 0, 0.196, g); k.add(new THREE.CapsuleGeometry(0.1, 0.5, 6, 16).rotateZ(Math.PI / 2).scale(1, 1, 0.2), A.rubber, 0, 2.55, 0.2, g);
  for (const [y, l] of [[1.4, 0.5], [0.6, 0.8]]) A.box(0.05, l, 0.12, A.chrome, 1.56, y, 0, g, 0.02);
  A.box(1.15, 1.15, 0.12, A.metal, -0.78, 2.1, -0.2, g, 0.05); for (const [x, y] of [[-1.03, 2.35], [-0.53, 2.35], [-1.03, 1.85]]) { A.cyl(0.2, 0.2, 0.1, A.chrome, x, y, -0.28, g, 28).rotation.x = Math.PI / 2; k.add(new THREE.SphereGeometry(0.15, 20, 14).scale(1, 1, 0.3), k.std(0x140d30, { roughness: 0.04, metalness: 0.5 }), x, y, -0.33, g); }
  // reactions: hearts, chat bubbles and stars in solid glossy material
  const heart = new THREE.Shape(); heart.moveTo(0, -0.55); heart.bezierCurveTo(-0.95, 0.1, -0.55, 0.72, 0, 0.3); heart.bezierCurveTo(0.55, 0.72, 0.95, 0.1, 0, -0.55);
  const chat = new THREE.Shape(); chat.moveTo(-0.45, -0.3); chat.lineTo(-0.2, -0.3); chat.lineTo(-0.3, -0.62); chat.lineTo(0.12, -0.3); chat.lineTo(0.45, -0.3); chat.quadraticCurveTo(0.65, -0.3, 0.65, -0.1); chat.lineTo(0.65, 0.25); chat.quadraticCurveTo(0.65, 0.45, 0.45, 0.45); chat.lineTo(-0.45, 0.45); chat.quadraticCurveTo(-0.65, 0.45, -0.65, 0.25); chat.lineTo(-0.65, -0.1); chat.quadraticCurveTo(-0.65, -0.3, -0.45, -0.3);
  const star = new THREE.Shape(); for (let i = 0; i < 10; i++) { const a = i / 10 * TAU + Math.PI / 2, q = i % 2 ? 0.27 : 0.62; star[i ? 'lineTo' : 'moveTo'](Math.cos(a) * q, Math.sin(a) * q); } star.closePath();
  const ex = (s) => new THREE.ExtrudeGeometry(s, { depth: 0.16, bevelEnabled: true, bevelSize: 0.07, bevelThickness: 0.07, bevelSegments: 5, curveSegments: 18 }).translate(0, 0, -0.08), mat = (c) => k.std(c, { roughness: 0.18, emissive: c, emissiveIntensity: 0.22 });
  const kinds = [[ex(heart), mat(0xff4f7d)], [ex(chat), mat(color)], [ex(star), mat(0xffc23d)], [ex(chat), mat(0x4fd0f5)]], items = Array.from({ length: LOW ? 8 : 14 }, (_, i) => { const m = k.add(...kinds[i % 4], 0, 0, 0, live); return { m, i }; });
  // three dots on the bubbles
  items.forEach(({ m, i }) => { if (i % 4 % 2) for (const x of [-0.3, 0, 0.3]) for (const s of [-1, 1]) k.add(new THREE.SphereGeometry(0.075, 12, 8), A.white, x, 0.08, s * 0.16, m); });
  k.tick((dt, t) => { g.rotation.y = Math.sin(t * 0.25) * 0.9; g.position.y = 3.9 + Math.sin(t * 0.9) * 0.1; feed.tex.offset.y -= dt * 0.04; items.forEach(({ m, i }) => { const u = (i / items.length + t * 0.045) % 1, a = i * 2.4 + u * 3.2, r = 2 + Math.sin(u * Math.PI) * 1.5; m.position.set(Math.cos(a) * r, 1 + u * 7.2, Math.sin(a) * r); m.rotation.set(0, Math.sin(t * 0.8 + i) * 0.6, Math.sin(t + i) * 0.15); m.scale.setScalar(Math.min(1, Math.sin(u * Math.PI) * 2.4) * 0.72 + 0.001); }); });
}

// ======================================================================  04 · Diseño: the pencil that draws the curve
export function design({ k, A, live, n, panel, plinth, color, block, canvasTex }, T) {
  plinth(2, 0.7, 0, 0, A.white); block(0, 0, 2.3);
  // bezier curve in space: anchor squares, handles and the pencil drawing it
  const C = new THREE.CubicBezierCurve3(V3(-3.3, 2.1, 0), V3(-1.9, 8.2, -0.4), V3(1.5, 0.3, 0.6), V3(3.3, 6.7, 0)), ink = k.std(VIO, { roughness: 0.2, emissive: VIO, emissiveIntensity: 0.25 }), curve = k.add(new THREE.TubeGeometry(C, 160, 0.11, 14), ink, 0, 0, 0, live), full = curve.geometry.index.count;
  const L = (a, b) => k.add(A.bar(a, b, 0.022, 6), A.chrome); L(C.v0, C.v1); L(C.v3, C.v2); for (const p of [C.v0, C.v3]) A.box(0.34, 0.34, 0.34, A.white, p.x, p.y, p.z, k.root, 0.04); for (const p of [C.v1, C.v2]) k.add(new THREE.SphereGeometry(0.17, 24, 16), ink, p.x, p.y, p.z);
  for (const p of [C.v0, C.v3]) k.add(A.bar(V3(p.x * 0.45, 0.7, 0), p, 0.04, 8), A.chrome);
  const pen = A.group(0, 0, 0, 0, live), body = k.std(color, { roughness: 0.3 }); { const g = A.group(0, 0, 0, 0, pen); A.cyl(0.3, 0.3, 3.4, body, 0, 2.75, 0, g, 6); k.add(new THREE.ConeGeometry(0.3, 0.95, 24).rotateX(Math.PI), k.std(0xe9c79a, { roughness: 0.7 }), 0, 0.57, 0, g); k.add(new THREE.ConeGeometry(0.1, 0.32, 18).rotateX(Math.PI), ink, 0, 0.25, 0, g); A.cyl(0.32, 0.32, 0.32, A.chrome, 0, 4.55, 0, g, 28); A.cyl(0.29, 0.3, 0.42, k.std(0xff8f9f, { roughness: 0.6 }), 0, 4.9, 0, g, 28); g.position.y = -0.1; g.rotation.set(0.35, 0, -0.5); }
  k.tick((dt, t) => { const q = t * 0.12 % 1, u = Math.min(1, q * 1.35), e = u * u * (3 - 2 * u); curve.geometry.setDrawRange(0, Math.floor(e * full / 84) * 84); C.getPoint(e, pen.position); });
  // boards on wooden easels
  const wood = A.wood(0xb98a5a); ['palette', 'type', 'logo'].forEach((kind, i) => { const a = Math.PI + 0.62 + i * (Math.PI - 1.24) / 2, x = Math.cos(a) * 7.8, z = Math.sin(a) * 7.8, g = A.group(x, 0, z, Math.atan2(-x, -z)); for (const s of [-1, 1]) k.add(A.bar(V3(s * 1.7, 0, 0.35), V3(s * 0.35, 6.1, -0.35), 0.075, 8), wood, 0, 0, 0, g); k.add(A.bar(V3(0, 0, -1.9), V3(0, 6, -0.4), 0.07, 8), wood, 0, 0, 0, g); A.box(3.7, 0.12, 0.42, wood, 0, 1.18, 0.3, g, 0.03); panel(3.3, 4.1, T.brandBoard(kind, color).tex, 0, 3.4, 0.16, 0, { p: g, gain: 0.72, tilt: -0.1, back: false, d: 0.1 }); block(x, z, 1.6); });
  // swatch fan and paint pots
  const fan = A.group(6, 1.5, 3.1, -0.5, live), chips = [0x7c3cff, 0x9371ff, 0x4f7dff, 0x67deff, 0x7affd2, 0xffca8a, 0xff8a4a, 0xff698a, 0x2a2c33]; const bl = chips.map((c, i) => { const g = A.group(0, 0, i * 0.045, 0, fan); A.box(0.75, 3, 0.035, A.white, 0, 1.4, 0, g, 0.015); A.box(0.67, 1.75, 0.04, k.std(c, { roughness: 0.35 }), 0, 1.95, 0, g, 0.015); return g; }); A.cyl(0.12, 0.12, 0.6, A.chrome, 0, 0, 0.2, fan, 20).rotation.x = Math.PI / 2;
  A.lathe([[0, 0], [0.8, 0], [0.8, 0.08], [0.2, 0.16], [0.1, 0.3], [0.1, 1.5]], A.metal, 6, 0, 3.1); block(6, 3.1, 0.8); k.tick((dt, t) => { const s = 0.12 + Math.sin(t * 0.4) * 0.05; bl.forEach((b, i) => { b.rotation.z = (i - 4) * s; }); });
  [[-5.6, 3.4, 0x7c3cff], [-6.35, 2.7, 0xff698a], [-6.5, 3.75, 0x67deff]].forEach(([x, z, c]) => { const m = k.std(c, { roughness: 0.12 }); A.lathe([[0, 0.02], [0.4, 0.02], [0.43, 0.85], [0.47, 0.87], [0.47, 0.92], [0.4, 0.92], [0.38, 0.7]], A.chrome, x, 0, z, k.root, 36); k.add(new THREE.CircleGeometry(0.4, 32).rotateX(-Math.PI / 2), m, x, 0.8, z); for (const [d, l] of [[0.2, 0.42], [0.6, 0.22], [-0.3, 0.3]]) k.add(new THREE.CapsuleGeometry(0.05, l, 6, 10), m, x + Math.sin(d) * 0.44, 0.86 - l / 2, z + Math.cos(d) * 0.44); }); block(-6.1, 3.3, 1);
}

// ======================================================================  05 · Web: a mast of live pages and the cursor that visits them
export function web({ k, A, live, n, panel, plinth, color, block }, T) {
  plinth(1.7, 0.7); block(0, 0, 1.9); const H = 13.4;
  A.cyl(0.13, 0.16, H, k.neon(color, 0.75), 0, H / 2 + 0.6, 0, k.root, 20); for (let i = 0; i < 6; i++) { const a = i * TAU / 6; k.add(A.bar(V3(Math.cos(a) * 0.42, 0.6, Math.sin(a) * 0.42), V3(Math.cos(a) * 0.3, H + 0.6, Math.sin(a) * 0.3), 0.035, 8), A.chrome); } for (let y = 2.2; y < H; y += 1.7) { A.lathe([[0.36, -0.07], [0.5, -0.07], [0.52, 0], [0.5, 0.07], [0.36, 0.07]], A.metal, 0, y, 0, k.root, 40); }
  const helix = A.group(0, 0, 0, 0, live), code = T.codeTexture(color), rev = new THREE.MeshBasicMaterial({ map: code.tex, color: 0xcccccc }); k.tick((dt) => { code.tex.offset.y -= dt * 0.03; });
  ['inicio', 'catalogo', 'producto', 'checkout', 'panel', 'catalogo', 'inicio'].forEach((kind, i) => { const a = i * 0.95, g = A.group(Math.sin(a) * 3.2, 3.7 + i * 1.6, Math.cos(a) * 3.2, a, helix); panel(3.4, 2.25, T.browserTexture(kind, color).tex, 0, 0, 0, 0, { p: g, gain: 0.8, back: false, d: 0.12 }); k.add(new THREE.PlaneGeometry(3.4, 2.25).rotateY(Math.PI), rev, 0, 0, -0.07, g); for (const y of [-0.5, 0.5]) k.add(A.bar(V3(0, y, -0.1), V3(0, y * 0.3, -2.75), 0.035, 8), A.chrome, 0, 0, 0, g); });
  bake(helix);
  const cur = A.cursor(0xffffff, 1.1); cur.material.emissiveIntensity = 0.1; live.add(cur); k.tick((dt, t) => { helix.rotation.y = t * 0.1; const a = t * 0.35; cur.position.set(Math.cos(a) * 4.7, 4.4 + Math.sin(t * 0.7) * 1.3, Math.sin(a) * 4.7); cur.rotation.y = -a + Math.PI / 2 + Math.sin(t) * 0.25; });
  // counter with the same site on laptop, tablet and phone
  const cx = 5.6, cz = 2.6, b = A.group(cx, 0, cz, -0.5); A.box(4.4, 1.05, 1.5, A.white, 0, 0.6, 0, b, 0.12); A.box(4.2, 0.1, 1.35, A.dark, 0, 0.05, 0, b, 0.03); A.box(4.5, 0.07, 1.6, A.wood(0xb98a5a), 0, 1.15, 0, b, 0.03); A.box(4, 0.025, 0.03, n, 0, 0.13, 0.7, b, 0.01);
  A.box(1.7, 0.055, 1.1, A.chrome, -1.15, 1.21, 0.12, b, 0.025); const keys = []; for (let r = 0; r < 4; r++) for (let c = 0; c < 12; c++) keys.push(new THREE.BoxGeometry(0.1, 0.02, 0.1).translate(-1.15 - 0.66 + c * 0.12, 1.243, -0.2 + r * 0.125)); k.add(mergeGeometries(keys), A.rubber, 0, 0, 0, b); A.box(0.5, 0.012, 0.28, A.metal, -1.15, 1.24, 0.47, b, 0.005);
  panel(1.6, 1.0, T.browserTexture('inicio', color).tex, -1.15, 1.8, -0.55, 0, { p: b, tilt: -0.22, back: false, d: 0.05 }); panel(0.85, 1.2, T.browserTexture('catalogo', color).tex, 0.45, 1.88, -0.1, 0, { p: b, tilt: -0.2, back: false, d: 0.06 }); panel(0.42, 0.85, T.browserTexture('producto', color).tex, 1.5, 1.68, 0.1, 0, { p: b, tilt: -0.2, back: false, d: 0.06 }); for (const x of [0.45, 1.5]) k.add(A.bar(V3(x, 1.2, -0.55), V3(x, 1.75, -0.2), 0.03, 8), A.chrome, 0, 0, 0, b); block(cx, cz, 1.9);
}

// ======================================================================  06 · Analítica: glass columns with the data rising inside
export function analytics({ k, A, live, n, panel, color, block, canvasTex }) {
  const hs = [2.4, 3.3, 2.9, 4.3, 4.9, 6.1], names = ['ENE', 'FEB', 'MAR', 'ABR', 'MAY', 'JUN'];
  A.box(11, 0.36, 2.9, A.metal, 0, 0.18, -0.6, k.root, 0.12); A.box(10.8, 0.03, 0.03, n, 0, 0.035, 0.84, k.root, 0.01); for (let x = -4; x <= 4; x += 2) block(x, -0.6, 1.7);
  const glass = k.std(0xd9fff2, { transparent: true, opacity: 0.15, roughness: 0.03, metalness: 0.25, depthWrite: false });
  const cols = hs.map((h, i) => { const x = (i - 2.5) * 1.72, c = new THREE.Color(VIO).lerp(new THREE.Color(color), i / 5); A.lathe([[0, 0.36], [0.76, 0.36], [0.76, 0.5], [0.66, 0.6], [0, 0.6]], A.chrome, x, 0, -0.6, k.root, 44); const tube = A.cyl(0.58, 0.58, 6.7, glass, x, 3.95, -0.6, k.root, 44); tube.renderOrder = 3; A.lathe([[0, 7.3], [0.66, 7.3], [0.7, 7.38], [0.6, 7.5], [0, 7.52]], A.chrome, x, 0, -0.6, k.root, 44);
    const m = k.add(new THREE.CylinderGeometry(0.5, 0.5, 1, 44).translate(0, 0.5, 0), new THREE.ShaderMaterial({ uniforms: { t: k.U.t, c: { value: c }, h: { value: h } }, vertexShader: 'varying vec3 q, n, e; void main(){ q = position; n = normalMatrix * normal; vec4 m = modelViewMatrix * vec4(position, 1.0); e = -m.xyz; gl_Position = projectionMatrix * m; }', fragmentShader: NOISE + 'uniform float t, h; uniform vec3 c; varying vec3 q, n, e; void main(){ float y = q.y * h, b = snoise(vec3(q.x * 3.0, y * 1.1 - t * 0.7, q.z * 3.0)), f = abs(dot(normalize(n), normalize(e))), bub = smoothstep(0.72, 0.82, snoise(vec3(q.xz * 6.0, 0.0) + vec3(0.0, 0.0, 0.0) + vec3(0.0, y * 2.6 - t * 1.6, 3.0))); vec3 k = c * (0.32 + 0.4 * q.y + 0.18 * b) * (0.55 + 0.6 * f); k += c * smoothstep(0.93, 1.0, q.y) * 0.5 + bub * 0.35; gl_FragColor = vec4(k, 1.0); }' }), x, 0.6, -0.6, live);
    A.screen(1.2, 0.3, 256, (q, w, hh) => { q.fillStyle = '#12141c'; q.fillRect(0, 0, w, hh); q.fillStyle = css(color); q.font = '46px Anton'; q.textAlign = 'center'; q.textBaseline = 'middle'; q.fillText(names[i], w / 2, hh / 2 + 3); }, x, 0.2, 0.858); return { m, h, x }; });
  // trend line over the columns
  const pts = hs.map((h, i) => V3((i - 2.5) * 1.72, h * 0.55 + 5.4, -0.6)), line = new THREE.CatmullRomCurve3(pts); k.add(new THREE.TubeGeometry(line, 90, 0.05, 10), n); pts.forEach(p => { k.add(new THREE.SphereGeometry(0.16, 22, 16), A.white, p.x, p.y, p.z); }); const run = k.add(new THREE.SphereGeometry(0.2, 22, 16), k.neon(color, 1.5), 0, 0, 0, live);
  k.tick((dt, t) => { cols.forEach(({ m, h }, i) => { const s = h * (0.88 + Math.sin(t * 0.7 + i * 0.8) * 0.12); m.scale.y = s; m.material.uniforms.h.value = s; }); line.getPoint(t * 0.12 % 1, run.position); });
  // donut with separated slices
  const dn = A.group(7, 4.3, 2, 0, live); let st = 0; [[0.42, color], [0.26, VIO], [0.2, 0xff698a], [0.12, 0xffca8a]].forEach(([sh, c]) => { const a = sh * TAU - 0.09, s = new THREE.Shape(); s.absarc(0, 0, 1.7, st, st + a, false); s.absarc(0, 0, 1, st + a, st, true); const m = k.add(new THREE.ExtrudeGeometry(s, { depth: 0.42, bevelEnabled: true, bevelSize: 0.05, bevelThickness: 0.05, bevelSegments: 4, curveSegments: 40 }).translate(0, 0, -0.21), k.std(c, { roughness: 0.22, emissive: c, emissiveIntensity: 0.1 }), Math.cos(st + a / 2) * 0.07, Math.sin(st + a / 2) * 0.07, 0, dn); void m; st += sh * TAU; }); A.lathe([[0, 0], [0.85, 0], [0.85, 0.08], [0.16, 0.18], [0.09, 0.4], [0.09, 2.5]], A.metal, 7, 0, 2); block(7, 2, 0.8); k.tick((dt, t) => { dn.rotation.y = Math.sin(t * 0.35) * 0.8; });
  // the shared dashboard
  const kp = [['Ventas', 1284, '', 0.6], ['Conversión', 3.4, '%', 0.02], ['Retención', 86, '%', 0.3], ['Coste por cliente', 18.2, '$', 0.08]];
  const dash = canvasTex(1024, 576, (c, w, h, t) => { const g = c.createLinearGradient(0, 0, w, h); g.addColorStop(0, '#0e1220'); g.addColorStop(1, '#131a26'); c.fillStyle = g; c.fillRect(0, 0, w, h); c.fillStyle = '#fff'; c.font = '46px Anton'; c.textBaseline = 'top'; c.fillText('TABLERO DE KPIs', 40, 34); c.fillStyle = css(color); c.font = '500 22px Inter'; c.fillText('● Una sola fuente · definiciones compartidas', 40, 96); kp.forEach(([nm, v, u, wb], i) => { const x = 40 + (i % 2) * 482, y = 150 + (i >> 1) * 206, val = v + Math.sin(t * 0.7 + i * 2) * v * wb * 0.1; c.fillStyle = '#1c2434'; c.beginPath(); c.roundRect(x, y, 462, 186, 18); c.fill(); c.fillStyle = 'rgba(255,255,255,.65)'; c.font = '500 22px Inter'; c.fillText(nm, x + 24, y + 22); c.fillStyle = '#fff'; c.font = '64px Anton'; c.fillText(u === '$' ? '$' + val.toFixed(1) : u === '%' ? val.toFixed(1) + '%' : Math.round(val).toLocaleString('es'), x + 24, y + 58); c.strokeStyle = i === 3 ? '#ff698a' : css(color); c.lineWidth = 4; c.beginPath(); for (let j = 0; j < 12; j++) { const sx = x + 260 + j * 16, sy = y + 120 - (Math.sin(j * 0.8 + t * 0.5 + i) * 0.4 + (i === 3 ? -j : j) * 0.05 + 0.5) * 60; j ? c.lineTo(sx, sy) : c.moveTo(sx, sy); } c.stroke(); }); });
  panel(8.4, 4.72, dash.tex, 0, 5.6, -7, 0, { d: 0.24 }); for (const s of [-1, 1]) { A.lathe([[0, 0], [0.55, 0], [0.55, 0.06], [0.14, 0.14], [0.11, 0.3], [0.11, 3.3]], A.metal, s * 3.4, 0, -7.1, k.root, 28); block(s * 3.4, -7.1, 0.6); } let acc = 0; k.tick((dt, t) => { if ((acc += dt) > 0.25) { acc = 0; dash.redraw(t); } });
}

// ======================================================================  07 · Audiovisual: a working set with a camera crane
export function studio({ k, A, live, n, color, block, canvasTex }) {
  // monitor that switches between landscape and vertical
  let shape = { w: 8, h: 4.5, label: '16:9 · LANDING' }; const video = canvasTex(768, 768, (c, w, h, t) => { const sx = w / shape.w, sy = h / shape.h, g = c.createLinearGradient(0, 0, 0, h); g.addColorStop(0, `hsl(${265 + Math.sin(t * 0.3) * 20},60%,28%)`); g.addColorStop(0.45, `hsl(${318 + Math.sin(t * 0.25) * 14},70%,52%)`); g.addColorStop(0.72, 'hsl(24,95%,66%)'); c.fillStyle = g; c.fillRect(0, 0, w, h); const cx = w * 0.5, cy = h * 0.6; const s = c.createRadialGradient(0, 0, 0, 0, 0, 2.6); s.addColorStop(0, 'rgba(255,240,205,1)'); s.addColorStop(0.36, 'rgba(255,226,170,1)'); s.addColorStop(0.4, 'rgba(255,200,140,.45)'); s.addColorStop(1, 'rgba(255,170,120,0)'); c.save(); c.translate(cx, cy); c.scale(sx, sy); c.fillStyle = s; c.fillRect(-3, -3, 6, 6); c.restore(); [['#8a3f86', 0.68, 26, 0.011], ['#532a68', 0.76, 34, 0.017], ['#24133c', 0.86, 22, 0.026]].forEach(([q, y, a, f], i) => { c.fillStyle = q; c.beginPath(); c.moveTo(0, h); for (let x = 0; x <= w; x += 12) c.lineTo(x, h * y + Math.sin(x * f + t * 0.08 * (i + 1)) * a + Math.sin(x * f * 2.7 + i) * a * 0.4); c.lineTo(w, h); c.fill(); }); c.strokeStyle = 'rgba(255,255,255,.8)'; c.lineWidth = 4; const m = 26; for (const [x, y, dx, dy] of [[m, m, 1, 1], [w - m, m, -1, 1], [m, h - m, 1, -1], [w - m, h - m, -1, -1]]) { c.beginPath(); c.moveTo(x, y + dy * 40); c.lineTo(x, y); c.lineTo(x + dx * 40, y); c.stroke(); } if (Math.sin(t * 4) > 0) { c.fillStyle = '#ff3a4a'; c.beginPath(); c.arc(60, 62, 12, 0, 7); c.fill(); } c.fillStyle = '#fff'; c.font = '600 28px Inter'; c.textBaseline = 'middle'; c.fillText('REC', 82, 63); c.fillStyle = 'rgba(16,8,30,.7)'; c.beginPath(); c.roundRect(34, h - 96, 330, 56, 28); c.fill(); c.fillStyle = '#fff'; c.font = '32px Anton'; c.fillText(shape.label, 58, h - 66); });
  const sc = A.group(0, 5.2, -7, 0, live), fr = k.add(new THREE.BoxGeometry(1, 1, 0.22), A.dark, 0, 0, -0.12, sc), lip = k.add(new THREE.BoxGeometry(1, 1, 0.08), A.chrome, 0, 0, -0.16, sc), pl = k.add(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ map: video.tex, color: 0xd2d2d2 }), 0, 0, 0.004, sc); let mo = 0, acc = 0;
  k.tick((dt, t) => { const v = Math.floor(t / 7) % 2; mo += (v - mo) * Math.min(1, dt * 3); const w = 8 - 4.6 * mo, h = 4.5 + 1.4 * mo; shape = { w, h, label: v ? '9:16 · REELS' : '16:9 · LANDING' }; pl.scale.set(w, h, 1); fr.scale.set(w + 0.24, h + 0.24, 1); lip.scale.set(w + 0.32, h + 0.32, 1); if ((acc += dt) > 0.12) { acc = 0; video.redraw(t); } });
  for (const s of [-1, 1]) { A.lathe([[0, 0], [0.55, 0], [0.55, 0.06], [0.14, 0.14], [0.11, 0.3], [0.11, 5]], A.metal, s * 1.2, 0, -7.35, k.root, 28); block(s * 1.2, -7.3, 0.7); }
  // truss gate with moving heads
  const tr = A.truss(12, 0.42); k.add(tr, A.chrome, 0, 8.5, -6.4); const leg = A.truss(8.4, 0.42).clone().rotateZ(Math.PI / 2); for (const s of [-1, 1]) { k.add(leg, A.chrome, s * 5.9, 4.25, -6.4); A.box(1.1, 0.1, 1.1, A.metal, s * 5.9, 0.05, -6.4, k.root, 0.03); block(s * 5.9, -6.4, 0.7); }
  const heads = [-4, -1.4, 1.4, 4].map((x, i) => { const s = A.spot([color, 0x9a8cff, 0xffc98a, 0x67deff][i], x, 8.28, -6.4, live, 8, 0.2); return s; });
  // camera crane: dolly, column, truss arm, counterweights and cinema camera
  const kx = 5.2, kz = 0.6, d = A.group(kx, 0, kz, 0.5); A.box(2.5, 0.16, 1.7, A.metal, 0, 0.42, 0, d, 0.05); for (const x of [-1, 1]) for (const z of [-0.85, 0.85]) { A.cyl(0.3, 0.3, 0.2, A.rubber, x, 0.3, z, d, 28).rotation.x = Math.PI / 2; A.cyl(0.13, 0.13, 0.24, A.chrome, x, 0.3, z, d, 20).rotation.x = Math.PI / 2; } A.lathe([[0, 0.5], [0.55, 0.5], [0.5, 0.62], [0.2, 0.75], [0.17, 3.1], [0.3, 3.2], [0.3, 3.4], [0, 3.42]], A.chrome, 0, 0, 0, d, 36); A.ring(0.42, 0.02, n, 0, 0.66, 0, d); block(kx, kz, 1.5);
  const arm = A.group(kx, 3.6, kz, 0, live), tilt = A.group(0, 0, 0, 0, arm); A.cyl(0.28, 0.28, 0.7, A.dark, 0, 0, 0, tilt, 28).rotation.x = Math.PI / 2; k.add(A.truss(6.4, 0.34), A.metal, -1.9, 0, 0, tilt); for (let i = 0; i < 4; i++) A.cyl(0.46, 0.46, 0.13, A.rubber, 1.5 + i * 0.17, 0, 0, tilt, 36).rotation.z = Math.PI / 2; const cam = A.group(-5.2, -0.75, 0, 0, tilt); { A.cyl(0.07, 0.07, 0.5, A.chrome, 0, 0.55, 0, cam, 14); A.box(0.6, 0.66, 1.15, A.dark, 0, 0, 0, cam, 0.08); A.box(0.64, 0.05, 1.2, A.metal, 0, 0.2, 0, cam, 0.02); A.lathe([[0.24, 0], [0.24, 0.35], [0.3, 0.4], [0.3, 0.62], [0.25, 0.62], [0.22, 0.4]], A.metal, 0, 0, 0.55, cam, 36).rotation.x = Math.PI / 2; k.add(new THREE.SphereGeometry(0.23, 28, 18).scale(1, 1, 0.35), k.std(0x1a1040, { metalness: 0.5, roughness: 0.03 }), 0, 0, 1.02, cam); A.box(0.8, 0.55, 0.3, A.rubber, 0, 0.02, 1.25, cam, 0.03); A.box(0.55, 0.36, 0.06, A.dark, -0.55, 0.12, -0.1, cam, 0.03); k.add(new THREE.PlaneGeometry(0.48, 0.29).rotateY(Math.PI), new THREE.MeshBasicMaterial({ map: video.tex }), -0.55, 0.12, -0.135, cam); k.add(new THREE.SphereGeometry(0.05, 12, 8), k.neon(0xff3040, 1.8), 0.2, 0.4, -0.4, cam); }
  const tg = V3(), P = V3(); k.tick((dt, t) => { arm.rotation.y = 0.35 + Math.sin(t * 0.22) * 0.4; tilt.rotation.z = -0.1 + Math.sin(t * 0.3) * 0.14; sc.getWorldPosition(tg); cam.lookAt(tg); heads.forEach((s, i) => s.head.rotation.set(-0.35 + Math.sin(t * 0.5 + i * 1.3) * 0.3, 0, Math.cos(t * 0.4 + i * 2.1) * 0.35)); void P; });
  // softbox, director's chair, clapperboard and cases
  const box = (x, z, ry) => { const g = A.group(x, 0, z, ry); for (let i = 0; i < 3; i++) { const a = i * TAU / 3; k.add(A.bar(V3(0, 1, 0), V3(Math.cos(a) * 0.75, 0.03, Math.sin(a) * 0.75), 0.03), A.metal, 0, 0, 0, g); } A.cyl(0.04, 0.04, 3, A.chrome, 0, 2.4, 0, g, 12); const h = A.group(0, 4, 0, 0, g); h.rotation.x = 0.25; A.cyl(0.18, 0.22, 0.5, A.dark, 0, 0, -0.35, h).rotation.x = Math.PI / 2; k.add(new THREE.CylinderGeometry(1.15, 0.28, 0.8, 4, 1, true).rotateY(Math.PI / 4).rotateX(Math.PI / 2), k.std(0x141519, { side: THREE.DoubleSide, roughness: 0.8 }), 0, 0, 0.12, h); k.add(new THREE.PlaneGeometry(1.55, 1.55), k.neon(0xfff2ea, 1.05), 0, 0, 0.5, h); block(x, z, 0.7); }; box(-5.6, -3, 0.9);
  const slate = A.group(-4.7, 0, 2.6, 0.45), txt = canvasTex(512, 340, (c, w, h) => { c.fillStyle = '#15161b'; c.fillRect(0, 0, w, h); c.strokeStyle = '#ffffff66'; c.lineWidth = 3; for (const y of [110, 215]) { c.beginPath(); c.moveTo(0, y); c.lineTo(w, y); c.stroke(); } c.fillStyle = '#fff'; c.font = '64px Anton'; c.fillText('O R-K FILMS', 26, 82); c.font = '600 32px Inter'; c.fillText('Escena 1', 26, 174); c.fillText('Toma 3', 290, 174); c.fillText('Lanzamiento multiformato', 26, 280); }); A.box(3, 2.05, 0.16, A.dark, 0, 1.2, 0, slate, 0.05); k.add(new THREE.PlaneGeometry(2.85, 1.9), new THREE.MeshBasicMaterial({ map: txt.tex, color: 0xcccccc }), 0, 1.18, 0.09, slate);
  const sp = canvasTex(256, 32, (c, w, h) => { c.fillStyle = '#fff'; c.fillRect(0, 0, w, h); c.fillStyle = '#15161b'; for (let i = -1; i < 9; i++) { c.beginPath(); c.moveTo(i * 36, h); c.lineTo(i * 36 + 18, h); c.lineTo(i * 36 + 36, 0); c.lineTo(i * 36 + 18, 0); c.fill(); } }), sm = k.std(0xffffff, { map: sp.tex, roughness: 0.4 }), hl = A.group(0, 0, 0, 0, slate); hl.userData.live = true; const st = A.group(-1.5, 2.3, 0, 0, hl); k.add(new THREE.BoxGeometry(3, 0.36, 0.18).translate(1.5, 0.18, 0), sm, 0, 0, 0, st); block(-4.7, 2.6, 1.4); k.tick((dt, t) => { const c = t % 3.5; st.rotation.z = c < 2.6 ? Math.min(0.5, c * 0.6) : Math.max(0, 0.5 - (c - 2.6) * 6); });
  for (const [x, y, z, r] of [[-7.4, 0, 0.2, 0.3], [-7.3, 0.9, 0.2, 0.1]]) { const g = A.group(x, y, z, r); A.box(1.3, 0.82, 0.85, k.std(0x24252d, { roughness: 0.6 }), 0, 0.45, 0, g, 0.03); for (const q of [0.06, 0.6, 0.86]) A.box(1.34, 0.05, 0.89, A.chrome, 0, q, 0, g, 0.01); } block(-7.4, 0.2, 0.9);
}

// ======================================================================  08 · Branding: every ray lands on a real object of the brand
export function brandingSet({ k, A, live, n, plinth, color, block, canvasTex }) {
  plinth(1.7, 0.95); block(0, 0, 2);
  const mark = (bg, fg, w = 256, h = 256, f = 0.42) => new THREE.MeshStandardMaterial({ map: canvasTex(w, h, (c, a, b) => { c.fillStyle = bg; c.fillRect(0, 0, a, b); c.fillStyle = fg; c.font = `${b * f}px Anton`; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText('O R-K', a / 2, b / 2 + b * 0.03, a * 0.86); }).tex, roughness: 0.45 });
  const co = css(color), items = [
    ['LOGO', (g) => { const s = new THREE.Shape(); s.absellipse(0, 0, 0.62, 0.74, 0, TAU); const h = new THREE.Path(); h.absellipse(0, 0, 0.3, 0.42, 0, TAU); s.holes.push(h); k.add(new THREE.ExtrudeGeometry(s, { depth: 0.24, bevelEnabled: true, bevelSize: 0.05, bevelThickness: 0.05, bevelSegments: 5, curveSegments: 40 }), A.gold, 0, 0.82, -0.12, g); }],
    ['WEB', (g) => { A.box(1.6, 0.06, 1.05, A.chrome, 0, 0.05, 0.15, g, 0.02); const h = A.group(0, 0.07, -0.37, 0, g); h.rotation.x = -0.25; A.box(1.6, 1.02, 0.06, A.chrome, 0, 0.52, 0, h, 0.03); k.add(new THREE.PlaneGeometry(1.48, 0.9), mark('#1a1230', '#ffffff', 384, 232), 0, 0.52, 0.034, h); }],
    ['EMPAQUE', (g) => { const m = mark(co, '#1b1020'); k.add(new THREE.BoxGeometry(0.95, 1.15, 0.7), m, -0.22, 0.58, 0, g).rotation.y = 0.35; k.add(new THREE.CylinderGeometry(0.24, 0.24, 0.72, 36), A.white, 0.6, 0.36, 0.25, g); A.cyl(0.26, 0.26, 0.14, A.dark, 0.6, 0.76, 0.25, g); }],
    ['REDES', (g) => { const h = A.group(0, 0.82, 0, 0, g); h.rotation.x = -0.12; A.box(0.78, 1.55, 0.1, A.chrome, 0, 0, 0, h, 0.045); k.add(new THREE.PlaneGeometry(0.68, 1.43), mark('#7c3cff', '#ffffff', 192, 400, 0.18), 0, 0, 0.056, h); A.box(0.5, 0.08, 0.5, A.metal, 0, 0.04, -0.1, g, 0.03); }],
    ['SEÑALÉTICA', (g) => { A.cyl(0.05, 0.05, 1.7, A.chrome, 0, 0.85, 0, g, 14); const s = new THREE.Shape(); [[-0.75, -0.24], [0.5, -0.24], [0.85, 0], [0.5, 0.24], [-0.75, 0.24]].forEach((q, i) => s[i ? 'lineTo' : 'moveTo'](...q)); const e = new THREE.ExtrudeGeometry(s, { depth: 0.08, bevelEnabled: true, bevelSize: 0.02, bevelThickness: 0.02, bevelSegments: 3 }); k.add(e, k.std(color, { roughness: 0.3 }), 0, 1.38, -0.04, g); k.add(e, A.white, 0, 0.82, -0.04, g).rotation.y = Math.PI; }],
    ['PAPELERÍA', (g) => { A.box(1.15, 0.03, 0.8, A.white, -0.1, 0.03, 0, g, 0.01).rotation.y = 0.2; const c = mark('#17121f', '#ffffff', 256, 150); for (let i = 0; i < 7; i++) { const b = k.add(new THREE.BoxGeometry(0.75, 0.035, 0.45), c, 0.28, 0.07 + i * 0.036, 0.1, g); b.rotation.y = -0.3 + i * 0.05; } A.cyl(0.2, 0.17, 0.5, mark(co, '#1b1020', 512, 128), -0.45, 0.3, -0.2, g, 32); k.add(new THREE.TorusGeometry(0.14, 0.035, 10, 28), A.white, -0.68, 0.32, -0.2, g); }]];
  const spots = items.map(([label, make], i) => { const a = -1.3 + i * 0.33, x = Math.cos(a) * 8.7, z = Math.sin(a) * 8.7, g = A.group(x, 0, z, Math.atan2(-x, 3 - z)), hue = new THREE.Color().setHSL(i / 6 * 0.8, 0.85, 0.62); A.box(1.75, 1.5, 1.45, A.white, 0, 0.75, 0, g, 0.07); A.box(1.6, 0.03, 0.03, k.neon(hue, 1.1), 0, 0.08, 0.72, g, 0.01); A.screen(1.45, 0.34, 384, (c, w, h) => { c.fillStyle = '#f1f0f4'; c.fillRect(0, 0, w, h); c.fillStyle = '#1b1c22'; c.font = '56px Anton'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText(label, w / 2, h / 2 + 3); }, 0, 1.12, 0.731, g); const o = A.group(0, 1.5, 0, 0, g); make(o); block(x, z, 1.1); return { p: V3(x, 2.9, z), hue }; });
  return spots;
}

// ======================================================================  reception desk: wood slats, stone top, lit name
export function desk(ctxA, front) {
  const { k, A, n } = ctxA, g = A.group(0, 0, 0), sl = [], N = 26;
  A.box(2.5, 0.5, 0.56, A.dark, 0, 0.29, 0, g, 0.06); A.box(2.4, 0.06, 0.5, A.rubber, 0, 0.03, 0, g, 0.02);
  for (let i = 0; i < N; i++) { const x = -1.2 + i * 2.4 / (N - 1); if (Math.abs(x) < 0.86) continue; sl.push(new RoundedBoxGeometry(0.05, 0.48, 0.05, 2, 0.012).translate(x, 0.3, 0.3)); }
  k.add(mergeGeometries(sl), A.wood(0xb98a5a), 0, 0, 0, g); A.box(1.74, 0.46, 0.05, A.dark, 0, 0.3, 0.29, g, 0.02); k.add(new THREE.PlaneGeometry(1.68, 0.4), new THREE.MeshBasicMaterial({ map: front, color: 0xd8d8d8 }), 0, 0.3, 0.318, g);
  A.box(2.72, 0.07, 0.86, A.white, 0, 0.575, -0.04, g, 0.03); A.box(2.5, 0.02, 0.02, n, 0, 0.53, 0.33, g, 0.005); A.box(2.4, 0.02, 0.02, n, 0, 0.055, 0.27, g, 0.005);
  const m = A.group(-0.95, 0.61, -0.18, Math.PI - 0.5, g); A.box(0.72, 0.44, 0.035, A.chrome, 0, 0.34, 0, m, 0.015); k.add(new THREE.PlaneGeometry(0.66, 0.38), n, 0, 0.34, 0.02, m); A.box(0.05, 0.2, 0.03, A.chrome, 0, 0.1, -0.03, m, 0.01); A.box(0.26, 0.015, 0.18, A.chrome, 0, 0.008, 0, m, 0.005); k.add(new THREE.SphereGeometry(0.035, 12, 8), A.gold, 0.85, 0.71, 0.12, g); A.lathe([[0.1, 0], [0.1, 0.015], [0.085, 0.05], [0.04, 0.08], [0, 0.085]], A.gold, 0.85, 0.61, 0.12, g, 28);
}
