// Greenery of the pavilion: a planted bench all along the glass, trees between the stands and an arrival garden with water. All instanced: a handful of draw calls.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { scene, LOW, NOISE, world } from './core.js';
import { HALL, ISLANDS, addObstacle } from './terrain.js';
import { texMat } from './textures.js';

const TAU = Math.PI * 2, V3 = (x, y, z) => new THREE.Vector3(x, y, z), UP = V3(0, 1, 0), time = { value: 0 };
let seed = 7; const R = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; }, rr = (a, b) => a + R() * (b - a);
const wrap = (a) => ((a + Math.PI * 3) % TAU) - Math.PI;

// folded leaf: two triangles per side, bent down at the tip
function leafGeo(l, w) {
  const p = [0, 0, 0, -w, 0.05 * l, l * 0.45, w, 0.05 * l, l * 0.45, 0, 0.0, l * 0.5, 0, -0.16 * l, l], g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setIndex([0, 3, 1, 0, 2, 3, 1, 3, 4, 3, 2, 4]); g.computeVertexNormals(); return g;
}
function leafMat(emis = 0.05) {
  const m = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.55, side: THREE.DoubleSide, emissive: 0x3c5a22, emissiveIntensity: emis });
  m.onBeforeCompile = (sh) => { sh.uniforms.gt = time; sh.vertexShader = 'uniform float gt;\n' + sh.vertexShader.replace('#include <project_vertex>', `vec4 gp = vec4(transformed, 1.0);
    #ifdef USE_INSTANCING
      gp = instanceMatrix * gp; float gs = sin(gt * 1.1 + gp.x * 0.7 + gp.z * 0.9) * 0.03 + sin(gt * 2.3 + gp.x * 3.0) * 0.012; gp.xz += gs * min(gp.y, 4.0) * 0.5;
    #endif
    vec4 mvPosition = modelViewMatrix * gp; gl_Position = projectionMatrix * mvPosition;`); };
  m.customProgramCacheKey = () => 'orkleaf'; return m;
}
class Leaves { constructor() { this.m = []; this.c = []; } add(p, q, s, c) { this.m.push(new THREE.Matrix4().compose(p, q, V3(s, s, s))); this.c.push(c); }
  mesh(geo, mat) { const o = new THREE.InstancedMesh(geo, mat, this.m.length); this.m.forEach((x, i) => { o.setMatrixAt(i, x); o.setColorAt(i, this.c[i]); }); o.castShadow = false; o.receiveShadow = true; o.frustumCulled = false; scene.add(o); return o; } }
const green = (a, b) => new THREE.Color(a).lerp(new THREE.Color(b), R());

// arched blade with a central fold, for grasses and ferns
function bladeGeo(l, w) {
  const p = [], ix = [], n = 5; for (let i = 0; i <= n; i++) { const u = i / n, z = l * u * (1 - 0.18 * u), y = -l * 0.42 * u * u, k = w * Math.sin(Math.PI * Math.min(0.98, 0.16 + u * 0.84)) ** 0.8; p.push(-k, y + k * 0.35, z, 0, y, z, k, y + k * 0.35, z); if (i) { const a = i * 3 - 3; ix.push(a, a + 1, a + 3, a + 1, a + 4, a + 3, a + 1, a + 2, a + 4, a + 2, a + 5, a + 4); } }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setIndex(ix); g.computeVertexNormals(); return g;
}
export function buildGarden(entrance) {
  const W = HALL.R, big = new Leaves(), small = new Leaves(), wood = [], q = new THREE.Quaternion(), e = new THREE.Euler();
  // ---- trees: branching tubes, leaves gathered at the tips ----
  const tree = (x, z, h, y0 = 0) => {
    const tip = (p, r, n) => { for (let i = 0; i < n; i++) { const d = V3(R() - 0.5, (R() - 0.42) * 0.72, R() - 0.5).normalize().multiplyScalar(r * Math.cbrt(R())), at = p.clone().add(d); e.set(rr(-0.7, 0.9), Math.atan2(d.x, d.z) + rr(-0.6, 0.6), rr(-0.5, 0.5), 'YXZ'); const lit = THREE.MathUtils.clamp((d.y / r + 0.6) * 0.75, 0, 1); small.add(at, q.setFromEuler(e).clone(), rr(0.75, 1.3), new THREE.Color(0x2f4a22).lerp(new THREE.Color(0x9fb45a), lit * rr(0.55, 1))); } };
    const base = V3(x, y0, z), fork = V3(x + rr(-0.25, 0.25), y0 + h * 0.42, z + rr(-0.25, 0.25)), limb = (a, b, r0, r1) => { const m = a.clone().lerp(b, 0.5).add(V3(rr(-0.18, 0.18), rr(0, 0.15), rr(-0.18, 0.18))), c = new THREE.CatmullRomCurve3([a, m, b]), g = new THREE.TubeGeometry(c, 8, 1, 8), ps = g.attributes.position, n = g.attributes.normal; for (let i = 0; i < ps.count; i++) { const u = Math.floor(i / 9) / 8, r = r0 + (r1 - r0) * u; ps.setXYZ(i, ps.getX(i) + n.getX(i) * (r - 1), ps.getY(i) + n.getY(i) * (r - 1), ps.getZ(i) + n.getZ(i) * (r - 1)); } wood.push(g); };
    limb(base, fork, 0.17 * h / 5, 0.12 * h / 5); const N = 6;
    for (let i = 0; i < N; i++) { const a = i / N * TAU + rr(-0.3, 0.3), ro = h * rr(0.17, 0.27), p = V3(x + Math.cos(a) * ro, y0 + h * rr(0.68, 0.92), z + Math.sin(a) * ro); limb(fork, p, 0.075 * h / 5, 0.03); tip(p, h * 0.19, LOW ? 60 : 170); } tip(V3(x, y0 + h * 0.93, z), h * 0.2, LOW ? 60 : 170);
  };
  // rosette of long leaves
  const plant = (x, y, z, s, a, b) => { const n = (LOW ? 7 : 11) + (R() * 5 | 0), o = R() * TAU; for (let i = 0; i < n; i++) { e.set(-rr(0.35, 1.15), o + i * 2.4, 0, 'YXZ'); big.add(V3(x, y, z), q.setFromEuler(e).clone(), s * rr(0.75, 1.2), green(a, b)); } };

  // ---- bench-planter that follows the wall ----
  const gap = 0.3, th0 = Math.PI / 2 - entrance + gap / 2, len = TAU - gap, prof = [[W - 0.12, 0], [W - 1.35, 0], [W - 1.35, 0.1], [W - 1.42, 0.12], [W - 1.42, 0.56], [W - 1.36, 0.62], [W - 1.16, 0.62], [W - 1.14, 0.5], [W - 0.12, 0.5]].map(p => new THREE.Vector2(...p));
  const planter = new THREE.Mesh(new THREE.LatheGeometry(prof, 200, th0, len), new THREE.MeshStandardMaterial({ color: 0xe9e5de, roughness: 0.6, side: THREE.DoubleSide })); planter.receiveShadow = true; scene.add(planter);
  const line = new THREE.Mesh(new THREE.TorusGeometry(W - 1.46, 0.03, 6, 260, len), new THREE.MeshBasicMaterial({ color: new THREE.Color(1.5, 1.15, 0.72), toneMapped: false })); line.rotation.set(-Math.PI / 2, 0, th0 - Math.PI / 2); line.position.y = 0.09; scene.add(line);
  const soil = new THREE.Mesh(new THREE.RingGeometry(W - 1.16, W - 0.12, 200, 1, th0 - Math.PI / 2, len), new THREE.MeshStandardMaterial({ color: 0x2c2119, roughness: 1 })); soil.rotation.x = -Math.PI / 2; soil.position.y = 0.53; soil.receiveShadow = true; scene.add(soil);
  const n = LOW ? 150 : 460; for (let i = 0; i < n; i++) { const a = entrance + gap / 2 + 0.02 + (len - 0.04) * (i + R() * 0.8) / n, r = W - rr(0.35, 1), k = Math.sin(a * 9) * 0.5 + 0.5; plant(Math.cos(a) * r, 0.53, Math.sin(a) * r, rr(0.7, 1.1) * (0.85 + k * 0.75), k > 0.5 ? 0x2f5a2a : 0x4a6b2f, k > 0.5 ? 0x7fa34a : 0xa9b85e); }

  // timber battens over the skirt wall
  { const nb = Math.floor((TAU * W) / 0.42), bat = new THREE.InstancedMesh(new THREE.BoxGeometry(0.1, 2.62, 0.13), new THREE.MeshStandardMaterial({ color: 0x8d6a4c, roughness: 0.7 }), nb), m = new THREE.Matrix4(), c = new THREE.Color(); let i = 0; for (let j = 0; j < nb; j++) { const a = entrance + 0.13 + (TAU - 0.26) * j / nb; m.makeRotationY(-a).setPosition(Math.cos(a) * (W - 0.1), 1.83, Math.sin(a) * (W - 0.1)); const s = new THREE.Matrix4().makeRotationY(Math.PI / 2); bat.setMatrixAt(i, m.multiply(s)); bat.setColorAt(i++, c.setScalar(0.8 + R() * 0.35)); } bat.receiveShadow = true; bat.frustumCulled = false; scene.add(bat); }
  // ---- trees between the stands, in round pots with a light line ----
  const pots = [], glow = [], pot = new THREE.LatheGeometry([[0, 0], [0.95, 0], [1, 0.06], [1.12, 0.62], [1.16, 0.7], [1.04, 0.7], [1, 0.6], [0, 0.6]].map(p => new THREE.Vector2(...p)), 40);
  const potted = (x, z, h) => { pots.push(pot.clone().translate(x, 0, z)); glow.push(new THREE.TorusGeometry(1, 0.02, 6, 40).rotateX(Math.PI / 2).translate(x, 0.04, z)); tree(x, z, h, 0.55); for (let i = 0; i < 7; i++) { const a = i / 7 * TAU; plant(x + Math.cos(a) * 0.7, 0.6, z + Math.sin(a) * 0.7, 0.5, 0x3d6330, 0x9db25a); } addObstacle(x, z, 1.25); };
  for (const isl of ISLANDS) { const a = Math.atan2(isl.c.z, isl.c.x) + Math.PI / 8; if (Math.abs(wrap(a - entrance)) < 0.3) continue; potted(Math.cos(a) * 30, Math.sin(a) * 30, rr(5, 5.8)); }

  // ---- arrival garden: two water mirrors with trees on both sides of the path ----
  const dir = V3(Math.cos(entrance), 0, Math.sin(entrance)), side = V3(-dir.z, 0, dir.x), at = (d, s) => dir.clone().multiplyScalar(d).addScaledVector(side, s), L = HALL.plazaR - W - 9;
  const water = new THREE.ShaderMaterial({ uniforms: { t: time, night: { value: 0 } }, vertexShader: 'varying vec3 w; void main(){ vec4 p = modelMatrix * vec4(position, 1.0); w = p.xyz; gl_Position = projectionMatrix * viewMatrix * p; }',
    fragmentShader: NOISE + `uniform float t, night; varying vec3 w; void main(){ vec2 p = w.xz; float a = snoise(vec3(p * 0.7, t * 0.25)), b = snoise(vec3(p * 1.9 + a, t * 0.4)); vec3 n = normalize(vec3(a * 0.05 + b * 0.04, 1.0, b * 0.05 - a * 0.03)), e = normalize(cameraPosition - w), r = reflect(-e, n); float f = 0.06 + 0.94 * pow(1.0 - max(dot(n, e), 0.0), 4.0);
      vec3 sky = mix(mix(vec3(0.85, 0.62, 0.55), vec3(0.2, 0.24, 0.5), smoothstep(0.0, 0.6, r.y)), mix(vec3(0.12, 0.14, 0.34), vec3(0.02, 0.03, 0.1), smoothstep(0.0, 0.5, r.y)), night); vec3 c = mix(vec3(0.03, 0.1, 0.13), sky, f) + pow(max(1.0 - abs(b), 0.0), 9.0) * vec3(0.1, 0.13, 0.14); gl_FragColor = vec4(c, 1.0);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
    }` });
  const rim = new THREE.MeshStandardMaterial({ color: 0x24252c, roughness: 0.35, metalness: 0.3 }), yaw = -entrance;
  if (L > 6) for (const s of [-1, 1]) {
    const c = at(W + 2.5 + L / 2, s * 11.6), wp = 4.6, w = new THREE.Mesh(new THREE.PlaneGeometry(L, wp).rotateX(-Math.PI / 2), water); w.position.copy(c).setY(0.2); w.rotation.y = yaw; scene.add(w);
    for (const [l, d, dx, dz] of [[L + 0.7, 0.35, 0, wp / 2 + 0.17], [L + 0.7, 0.35, 0, -wp / 2 - 0.17], [0.35, wp, L / 2 + 0.17, 0], [0.35, wp, -L / 2 - 0.17, 0]]) { const m = new THREE.Mesh(new THREE.BoxGeometry(l, 0.32, d), rim); m.position.copy(c).add(V3(dx, 0, dz).applyAxisAngle(UP, yaw)).setY(0.16); m.rotation.y = yaw; m.castShadow = m.receiveShadow = true; scene.add(m); }
    const nT = Math.max(2, Math.floor(L / 6)); for (let i = 0; i < nT; i++) { const p = at(W + 2.5 + L * (i + 0.5) / nT, s * 16.2); potted(p.x, p.z, rr(6, 7.5)); }
    for (let i = 0; i < Math.ceil(L / 3); i++) { const p = at(W + 4 + i * 3, s * 11.6); addObstacle(p.x, p.z, 2.6); }
  }
  for (let k = 0; k < 4; k++) for (const s of [-1, 1]) { const p = at(W + 4.5 + k * 4.6, s * 5.6); for (let i = 0; i < 6; i++) { const a = i / 6 * TAU; plant(p.x + Math.cos(a) * 0.4, 0.88, p.z + Math.sin(a) * 0.4, 0.95, 0x35602c, 0x9ab056); } plant(p.x, 1, p.z, 1.5, 0x35602c, 0xb0c066); }   // the pots along the path
  // merged stills
  const M = (g, m) => { const o = new THREE.Mesh(mergeGeometries(g), m); o.castShadow = o.receiveShadow = true; scene.add(o); return o; };
  M(pots, new THREE.MeshStandardMaterial({ color: 0xf0ece5, roughness: 0.55 })); M(glow, line.material).castShadow = false; M(wood, texMat('bark', { color: 0x9a8270, roughness: 0.95 }, 1));
  big.mesh(bladeGeo(1.15, 0.085), leafMat(0.12)); small.mesh(leafGeo(0.3, 0.075), leafMat(0.1)).castShadow = !LOW;
  return { update(t) { time.value = t; water.uniforms.night.value = world.mode; } };
}
