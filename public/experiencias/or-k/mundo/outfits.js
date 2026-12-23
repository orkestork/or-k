// Re-tailors the KayKit adventurers into pavilion people. Instead of their fantasy texture, every vertex is
// re-mapped (once per body type) to a clothing "role" picked from its skeleton bone and position: hands → skin,
// feet → shoes, legs → trousers, torso → jacket with an open collar, shirt and tie, plus a belt. Each person
// then only needs a tiny palette texture (16 roles × 32 px of soft vertical shading), so outfits are cheap.
import * as THREE from 'three';
import { mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';

export const ROLE = { skin: 0, hair: 1, eyes: 2, jacket: 3, shirt: 4, pants: 5, shoes: 6, tie: 7, forearm: 8, belt: 9 };
const NR = 16, PH = 32;
const geoCache = new Map(), palCache = new Map();

// gentle top-light → bottom-shade ramp, like the original swatches
const ramp = (v) => 1.07 - 0.2 * v;

function palette(o) {
  const key = JSON.stringify(o);
  if (palCache.has(key)) return palCache.get(key);
  const cols = [o.skin, o.hair, 0x1b1c21, o.jacket, o.shirt, o.pants, o.shoes, o.tie ?? o.shirt, o.forearm ?? o.jacket, o.belt ?? 0x1a1a1d];
  const data = new Uint8Array(NR * PH * 4);
  for (let y = 0; y < PH; y++) for (let x = 0; x < NR; x++) {
    const hex = cols[x] ?? 0x808080, k = ramp(y / (PH - 1)), i = (y * NR + x) * 4;   // raw sRGB bytes (texture is tagged sRGB)
    data[i] = Math.min(255, ((hex >> 16) & 255) * k); data[i + 1] = Math.min(255, ((hex >> 8) & 255) * k); data[i + 2] = Math.min(255, (hex & 255) * k); data[i + 3] = 255;
  }
  const t = new THREE.DataTexture(data, NR, PH); t.colorSpace = THREE.SRGBColorSpace; t.flipY = false;
  t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearFilter; t.needsUpdate = true;
  palCache.set(key, t); return t;
}

// soft rim light so the little people read against the floor (shared program for everyone)
function clothMaterial(map) {
  const m = new THREE.MeshStandardMaterial({ map, roughness: 0.82, metalness: 0 });
  m.onBeforeCompile = (sh) => {
    sh.vertexShader = 'attribute vec4 cut; varying vec4 vCut;\n' + sh.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nvCut = cut;');
    sh.fragmentShader = 'varying vec4 vCut;\n' + sh.fragmentShader.replace('#include <map_fragment>', `#include <map_fragment>
      float lapel = 0.0, role = floor(vMapUv.x * 16.0), bare = 1.0 - step(0.5, role), shod = step(5.5, role) * (1.0 - step(6.5, role));
      #define SWATCH(n) texture2D(map, vec2((n + 0.5) / 16.0, vMapUv.y)).rgb
      #define ABOVE(v, at) smoothstep(at - fwidth(v) * 0.7 - 0.0005, at + fwidth(v) * 0.7 + 0.0005, v)
      #define HEM(v, at, wide) (ABOVE(v, at) * (1.0 - smoothstep(at, at + wide, v)))
      // where one garment ends and the next begins is decided per pixel, so hems are clean lines
      if (vCut.w > 3.5) { float k = ABOVE(vCut.x, 0.5); diffuseColor.rgb = mix(SWATCH(5.0), SWATCH(6.0), k) * (1.0 - 0.3 * HEM(1.0 - vCut.x, 0.5, 0.14)); shod = k; }
      else if (vCut.w > 2.5) { float a = ABOVE(vCut.x, 0.5), b = ABOVE(vCut.y, 0.5); diffuseColor.rgb = mix(mix(SWATCH(3.0), SWATCH(8.0), a), SWATCH(0.0), b); bare = b; diffuseColor.rgb *= 1.0 - 0.25 * HEM(1.0 - vCut.y, 0.5, 0.12) * (1.0 - b); }
      else if (vCut.w > 1.5) { float a = ABOVE(vCut.y, 0.25), b = ABOVE(vCut.y, 0.31); diffuseColor.rgb = mix(mix(SWATCH(5.0), SWATCH(9.0), a), SWATCH(3.0), b) * (1.0 - 0.28 * HEM(vCut.y, 0.31, 0.03)); }
      if (vCut.w > 1.5 && vCut.w < 2.5) {                                            // an open collar with shirt, tie and lapels, crisp at any distance
        float dx = abs(vCut.x), h = vCut.y, e = fwidth(dx) + 0.002, f = smoothstep(0.56, 0.6, vCut.z), open = max(0.0, h - 0.47) * 0.42;
        float shirt = f * (1.0 - smoothstep(open - e, open + e, dx)) * step(0.47, h), knot = smoothstep(0.86, 0.82, h) * 0.012 + 0.02 + (0.8 - h) * 0.03, tie = shirt * (1.0 - smoothstep(knot - e, knot + e, dx));
        lapel = f * smoothstep(open - e, open + e, dx) * (1.0 - smoothstep(open + 0.045 - e, open + 0.045 + e, dx)) * step(0.5, h);
        vec3 cs = texture2D(map, vec2(4.5 / 16.0, vMapUv.y)).rgb, ct = texture2D(map, vec2(7.5 / 16.0, vMapUv.y)).rgb;
        diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * 0.72, lapel); diffuseColor.rgb = mix(mix(diffuseColor.rgb, cs, shirt), ct, tie);
        float seam = f * (1.0 - smoothstep(0.003, 0.003 + e, dx)) * step(h, 0.47); diffuseColor.rgb *= 1.0 - seam * 0.5;
      }`).replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
      float skin = bare, shoe = shod, eye = step(2.0 / 16.0, vMapUv.x) * (1.0 - step(3.0 / 16.0, vMapUv.x));
      roughnessFactor = mix(roughnessFactor, 0.5, skin); roughnessFactor = mix(roughnessFactor, 0.32, shoe); roughnessFactor = mix(roughnessFactor, 0.08, eye);`).replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
      { float w = dot(normalize(normal), normalize(vViewPosition)); totalEmissiveRadiance += diffuseColor.rgb * vec3(0.32, 0.1, 0.06) * skin * (1.0 - w * w) * 0.5; }      // light passing through skin
      float rim = pow(1.0 - clamp(dot(normalize(normal), normalize(vViewPosition)), 0.0, 1.0), 3.0);
      totalEmissiveRadiance += vec3(0.75, 0.8, 1.0) * rim * 0.16;`);
  };
  m.customProgramCacheKey = () => 'orkcloth4';
  return m;
}

const cellOf = (u, v) => [Math.min(7, Math.floor(u * 8)), Math.min(3, Math.floor(v * 4))];

function remap(mesh, type) {
  const key = type + '|' + mesh.name;
  if (geoCache.has(key)) return geoCache.get(key);
  // un-indexed, so every triangle knows its garment; `cut` carries what the material needs to draw the hems
  const g = mesh.geometry.index ? mesh.geometry.toNonIndexed() : mesh.geometry.clone();
  const uv = g.attributes.uv, pos = g.attributes.position, si = g.attributes.skinIndex, sw = g.attributes.skinWeight;
  const bones = mesh.skeleton.bones.map(b => b.name);
  g.computeBoundingBox(); const bb = g.boundingBox, H = bb.max.y - bb.min.y, W = bb.max.x - bb.min.x, xc = (bb.max.x + bb.min.x) / 2, D = bb.max.z - bb.min.z;
  const cut = new THREE.BufferAttribute(new Float32Array(pos.count * 4), 4); g.setAttribute('cut', cut);
  const isHead = /Head/.test(mesh.name), isBody = /Body/.test(mesh.name), isArm = /Arm/.test(mesh.name), isLeg = /Leg/.test(mesh.name);
  const skinCells = new Set(['0,0', ...(type === 'Mage' ? ['7,2'] : [])]);
  for (let f = 0; f < uv.count; f += 3) {
    const bw = {}, cells = {};
    for (let i = f; i < f + 3; i++) {
      for (let k = 0; k < 4; k++) { const b = bones[si.getComponent(i, k)] ?? ''; bw[b] = (bw[b] ?? 0) + sw.getComponent(i, k); }
      const [cx, cy] = cellOf(uv.getX(i), uv.getY(i)), c = cx + ',' + cy; cells[c] = (cells[c] ?? 0) + 1;
    }
    const bone = Object.entries(bw).sort((a, b) => b[1] - a[1])[0][0], cell = Object.entries(cells).sort((a, b) => b[1] - a[1])[0][0];
    const tag = (kind, of) => { for (let i = f; i < f + 3; i++) cut.setXYZW(i, ...of(i), kind); }, weight = (i, re) => { let w = 0; for (let k = 0; k < 4; k++) if (re.test(bones[si.getComponent(i, k)] ?? '')) w += sw.getComponent(i, k); return w; };
    let r;
    if (isHead) r = cell === '0,0' ? ROLE.skin : cell === '2,0' ? ROLE.eyes : ROLE.hair;
    else if (skinCells.has(cell)) r = ROLE.skin;
    else if (isArm) { r = ROLE.jacket; tag(3, i => [weight(i, /lowerarm|hand|wrist/), weight(i, /hand|wrist/), 0]); }
    else if (isLeg) { r = ROLE.pants; tag(4, i => [weight(i, /foot|toes/), 0, 0]); }
    else if (/hand|wrist/.test(bone)) r = ROLE.skin;
    else if (/foot|toes/.test(bone)) r = ROLE.shoes;
    else if (isBody) { r = ROLE.jacket; tag(2, i => [(pos.getX(i) - xc) / W, (pos.getY(i) - bb.min.y) / H, (pos.getZ(i) - bb.min.z) / D]);
    } else r = ROLE.jacket;
    for (let i = f; i < f + 3; i++) { const [, cy] = cellOf(uv.getX(i), uv.getY(i)); uv.setXY(i, (r + 0.5) / NR, Math.min(0.98, Math.max(0.02, uv.getY(i) * 4 - cy))); }
  }
  uv.needsUpdate = true;
  const m = mergeVertices(g, 1e-4); geoCache.set(key, m); return m;
}

// dress a model made by models.instantiate() (KayKit person). Accessories stay as they were (hidden or not).
export function dress(model, type, outfit) {
  const mat = clothMaterial(palette(outfit));
  model.inner.traverse((c) => {
    if (!c.isSkinnedMesh || !/(Body|Head|Arm|Leg)/.test(c.name)) return;
    c.geometry = remap(c, type); c.material = mat;
  });
  model.outfit = outfit;
  return model;
}

// ---- wardrobe ----
export const SKIN = [0xf5cfb0, 0xeab894, 0xd29b74, 0xb07a55, 0x8a5a3c, 0x5e3b27];
export const HAIR = [0x231a15, 0x3b281d, 0x5e3f28, 0x18181b, 0xa7804f, 0x8d8d92, 0x6e3420, 0xc9a46c];
const pick = (a, r = Math.random) => a[Math.floor(r() * a.length)];
// O R-K team: charcoal suit, white shirt, tie in the colour of their service
export function staffOutfit(accent, r = Math.random) {
  return { skin: pick(SKIN, r), hair: pick(HAIR, r), jacket: 0x2a2c33, shirt: 0xf3f1ed, pants: 0x2a2c33, shoes: 0x141519, tie: accent, forearm: 0x2a2c33, belt: 0x141519 };
}
// visitors: smart-casual mixes
const TOPS = [0xf1efe9, 0x24304a, 0xb4956c, 0x5d6b4b, 0x9db4cc, 0xa95a3e, 0x1c1d21, 0x7d828c, 0xd6c6a6, 0x6b4a6e, 0x3f5d62];
const PANTS = [0x33445e, 0x283246, 0xc5b595, 0x1c1d21, 0x62656c, 0x4a3f36];
const SHOES = [0xf1f1ef, 0x18181b, 0x5a3a26, 0x9a7a5a];
export function visitorOutfit(r = Math.random) {
  const top = pick(TOPS, r), pants = pick(PANTS, r), style = r();
  const o = { skin: pick(SKIN, r), hair: pick(HAIR, r), jacket: top, pants, shoes: pick(SHOES, r), belt: pick([0x1a1a1d, 0x5a3a26], r) };
  if (style < 0.35) { o.shirt = top; o.tie = top; o.forearm = o.skin; }                         // t-shirt
  else if (style < 0.75) { o.shirt = pick([0xf3f1ed, 0x1c1d21, 0xd9d3c7], r); o.tie = o.shirt; o.forearm = top; }   // jacket over a tee
  else { o.shirt = top; o.tie = top; o.forearm = top; }                                           // sweater
  return o;
}
