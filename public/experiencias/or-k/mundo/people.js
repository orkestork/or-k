// Turns the KayKit people (two heads tall, faceted) into slimmer, smooth figures without touching their animations:
// every bone gets a new length and thickness, and the mesh, the skeleton and the clips are re-measured to match.
import * as THREE from 'three';

export const HEAD = 0.6, HEIGHT = 1.62;
const LEG = 1.95, ARM = 1.42, TORSO = 1.16;
// how much each bone stretches: sideways, along, front to back
const S = (n) => /^upperleg/.test(n) ? [0.84, LEG, 0.84] : /^lowerleg/.test(n) ? [0.8, LEG, 0.8] : /^(foot|toes)/.test(n) ? [0.86, 0.98, 0.9]
  : /^upperarm/.test(n) ? [0.8, ARM, 0.8] : /^lowerarm/.test(n) ? [0.78, ARM, 0.78] : /^(wrist|hand)/.test(n) ? [0.7, 0.8, 0.7]
  : /^(spine|chest)/.test(n) ? [0.84, TORSO, 0.84] : /^hips/.test(n) ? [0.84, 1, 0.86] : [1, 1, 1];
const hipLift = (pos) => { const leg = (pos.lowerleg + pos.foot) * (LEG - 1) - 0.01; return (pos.hips + leg) / pos.hips; };

function reshape(meshes, skeleton) {
  const bones = skeleton.bones, at = new Map(bones.map((b, i) => [b, i])), old = skeleton.boneInverses.map(m => m.clone().invert());
  const len = (re) => { const i = bones.findIndex(b => re.test(b.name)), p = at.get(bones[i].parent); return new THREE.Vector3().setFromMatrixPosition(old[p].clone().invert().multiply(old[i])).length(); };
  const lift = hipLift({ hips: new THREE.Vector3().setFromMatrixPosition(old[bones.findIndex(b => b.name === 'hips')]).y, lowerleg: len(/^lowerleg/), foot: len(/^foot/) });
  const now = [], done = (i) => {
    if (now[i]) return now[i]; const p = at.get(bones[i].parent); if (p === undefined) return (now[i] = old[i].clone());
    const local = old[p].clone().invert().multiply(old[i]), t = new THREE.Vector3(), q = new THREE.Quaternion(), s = new THREE.Vector3(); local.decompose(t, q, s);
    t.multiply(new THREE.Vector3(...S(bones[p].name))); if (bones[i].name === 'hips') t.y *= lift;
    return (now[i] = done(p).clone().multiply(new THREE.Matrix4().compose(t, q, s)));
  };
  bones.forEach((_, i) => done(i));
  const M = bones.map((b, i) => now[i].clone().scale(new THREE.Vector3(...S(b.name))).multiply(skeleton.boneInverses[i])), N = M.map(m => new THREE.Matrix3().getNormalMatrix(m));
  const v = new THREE.Vector3(), o = new THREE.Vector3(), a = new THREE.Vector3(), headI = bones.findIndex(b => b.name === 'head'); let lo = 1e9, hi = -1e9;
  const headY = new THREE.Vector3().setFromMatrixPosition(now[headI]).y;
  for (const mesh of meshes) {
    const g = mesh.geometry = mesh.geometry.clone(), P = g.attributes.position, Q = g.attributes.normal, J = g.attributes.skinIndex, W = g.attributes.skinWeight, body = /(Body|Head|Leg|Face)/.test(mesh.name);
    for (let i = 0; i < P.count; i++) {
      for (const [A, X, dir] of [[P, M, 0], [Q, N, 1]]) { v.fromBufferAttribute(A, i); o.set(0, 0, 0); let sum = 0; for (let k = 0; k < 4; k++) { const w = W.getComponent(i, k); if (!w) continue; sum += w; const m = X[J.getComponent(i, k)]; o.addScaledVector(dir ? a.copy(v).applyMatrix3(m) : a.copy(v).applyMatrix4(m), w); } if (dir) o.normalize(); else o.divideScalar(sum || 1); A.setXYZ(i, o.x, o.y, o.z); }
      if (body) { let y = P.getY(i); if (J.getX(i) === headI && W.getX(i) > 0.9) y = headY + (y - headY) * HEAD; lo = Math.min(lo, y); hi = Math.max(hi, y); }
    }
    P.needsUpdate = Q.needsUpdate = true; g.computeBoundingSphere(); g.computeBoundingBox();
  }
  skeleton.boneInverses = now.map(m => m.clone().invert());
  return { lift, lo, hi };
}

// puts the smooth mesh of `hd` in place of the faceted one (same names, bones looked up by name)
function swap(mesh, hd) {
  const src = hd?.getObjectByName(mesh.name); const s = src?.isSkinnedMesh ? src : src?.getObjectByProperty('isSkinnedMesh', true); if (!s) return;
  const g = s.geometry.clone(), J = g.attributes.skinIndex, map = s.skeleton.bones.map(b => Math.max(0, mesh.skeleton.bones.findIndex(q => q.name === b.name)));
  const n = new Uint16Array(J.count * 4); for (let i = 0; i < J.count; i++) for (let k = 0; k < 4; k++) n[i * 4 + k] = map[J.getComponent(i, k)];
  g.setAttribute('skinIndex', new THREE.BufferAttribute(n, 4)); mesh.geometry = g;
}
// the clips come from a fighting game: at rest people should stand tall with their arms down, not on guard
function relax(clips, rest) {
  const q = new THREE.Quaternion();
  for (const c of clips) {
    const k = /^(Idle|Unarmed_Idle)$/.test(c.name) ? 0.8 : /^(Walking_A|Interact|Cheer)$/.test(c.name) ? 0.22 : 0; if (!k) continue;
    c.userData = { relax: k };
    for (const t of c.tracks) { const [n, prop] = t.name.split('.'), r = rest[n]; if (!r) continue; const leg = /^(upperleg|lowerleg|foot|hips|spine)/.test(n), arm = k > 0.5 && /^(lowerarm|wrist|hand)/.test(n);
      if (prop === 'quaternion' && (leg || arm)) for (let i = 0; i < t.values.length; i += 4) { q.fromArray(t.values, i).slerp(r.q, arm ? 0.72 : k); q.toArray(t.values, i); }
      if (prop === 'quaternion' && r.hang && k > 0.5) for (let i = 0; i < t.values.length; i += 4) { q.fromArray(t.values, i).slerp(r.hang, 0.82); q.toArray(t.values, i); }
      if (prop === 'position' && n === 'hips') for (let i = 0; i < t.values.length; i += 3) t.values[i + 1] += (r.p.y - t.values[i + 1]) * k; }
  }
}
const skins = (root) => { const by = new Map(); root.traverse(o => { if (o.isSkinnedMesh) by.set(o.skeleton, [...(by.get(o.skeleton) ?? []), o]); }); return by; };

export function refinePerson(gltf, hd) {
  const by = skins(gltf.scene); let size = null;
  for (const [sk, meshes] of by) { if (hd) meshes.forEach(m => swap(m, hd)); const r = reshape(meshes, sk); if (!size || r.hi - r.lo > size.hi - size.lo) size = r; }
  const seen = {}, rest = {}, arms = [];
  gltf.scene.traverse(b => { if (!b.isBone) return; const s = b.parent?.isBone ? S(b.parent.name) : [1, 1, 1]; b.position.multiply(new THREE.Vector3(...s)); if (b.name === 'hips') b.position.y *= size.lift; if (b.name === 'head') b.scale.multiplyScalar(HEAD); seen[b.name] = s; rest[b.name] = { q: b.quaternion.clone(), p: b.position.clone() }; if (/^upperarm/.test(b.name)) arms.push(b); });
  // where the arm points when it simply hangs beside the body
  gltf.scene.updateMatrixWorld(true); for (const b of arms) { const w = b.getWorldQuaternion(new THREE.Quaternion()), p = b.parent.getWorldQuaternion(new THREE.Quaternion()), out = new THREE.Vector3(0, 1, 0).applyQuaternion(w), down = new THREE.Vector3(Math.sign(out.x) * 0.26, -1, 0.06).normalize(); rest[b.name].hang = p.invert().multiply(new THREE.Quaternion().setFromUnitVectors(out, down)).multiply(w); }
  for (const c of gltf.animations) for (const t of c.tracks) {
    const [name, prop] = t.name.split('.'), s = seen[name]; if (!s) continue;
    if (prop === 'position') for (let i = 0; i < t.values.length; i += 3) for (let k = 0; k < 3; k++) t.values[i + k] *= s[k] * (name === 'hips' && k === 1 ? size.lift : 1);
    if (prop === 'scale' && name === 'head') for (let i = 0; i < t.values.length; i++) t.values[i] *= HEAD;
  }
  relax(gltf.animations, rest);
  // measured where they really stand: the lowest point of the shoes in the first frame of the idle clip
  const parts = []; gltf.scene.traverse(o => { if (o.isSkinnedMesh && /(Leg|Body)/.test(o.name)) parts.push(o); });
  const mx = new THREE.AnimationMixer(gltf.scene), v = new THREE.Vector3(), named = (n) => gltf.animations.find(c => c.name === n);
  const lowest = (clip) => { mx.stopAllAction(); mx.clipAction(clip).reset().play(); mx.update(0); gltf.scene.updateMatrixWorld(true); let low = 1e9;
    for (const l of parts) { l.skeleton.update(); for (let i = 0; i < l.geometry.attributes.position.count; i++) low = Math.min(low, l.getVertexPosition(i, v).applyMatrix4(l.matrixWorld).y); } return low; };
  if (parts.length && named('Idle')) {
    const tall = size.hi - size.lo; size.lo = lowest(named('Idle')); size.hi = size.lo + tall;
    // sitting on the floor: longer legs must not lift the hips off it
    const sit = named('Sit_Floor_Idle'), hips = sit?.tracks.find(t => t.name === 'hips.position'); if (hips) { const d = lowest(sit) - size.lo; for (let i = 1; i < hips.values.length; i += 3) hips.values[i] -= d; mx.uncacheClip(sit); }
    mx.stopAllAction(); gltf.scene.traverse(b => { if (b.isBone && rest[b.name]) { b.position.copy(rest[b.name].p); b.quaternion.copy(rest[b.name].q); } });
    // sitting on a seat 0.45 m high: the hips rest just above the cushion
    const seat = named('Sit_Chair_Idle')?.tracks.find(t => t.name === 'hips.position'); if (seat) { const d = size.lo + 0.55 / (HEIGHT / tall) - seat.values[1]; for (let i = 1; i < seat.values.length; i += 3) seat.values[i] += d; }
  }
  return size;
}
// loose heads and hairstyles: same treatment, so they still fit the re-measured skeleton
export function refineHeads(scene) { for (const [sk, meshes] of skins(scene)) reshape(meshes, sk); }
