// CHAR2 measure: dressed-giant tri budget + plank occlusion proof, in node.
// Replicates buildUnit up to the dress call (real Soldier.glb, kk scale,
// Idle at weight 1 / Walk 0, mixer.update(.01)) and runs the REAL dressGiant
// sliced out of src/units.js — same pattern as tools/measure-knight.mjs.
// OLD dressing (pre-CHAR2 generic kit path, measured with this same rig
// before the rework): head sphere 352 + face patch 648 + steel yoke 432 +
// wood belt 192 + club 168 = 1,792 tris; base body 11,186 → total 12,978.
// The plank: the vanguard back-panel's idle-pose vertex bbox, measured by
// manual skinning (posed bone matrices x inverse bind matrices):
// x −0.147..0.101, y 1.554..1.728, z −0.045..+0.136. Occlusion is proven by
// raycast, not by bbox: rays from the game's camera directions (straight
// front + the real 38° landscape / 46° portrait tilts from src/main.js) are
// cast at the panel's front face and top rim — every ray must meet dressing
// before any base-mesh surface. Bboxes print with precise=true (per-vertex);
// setFromObject(o) without it overstates extents on merged geometry.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import * as SkeletonUtils from 'three/addons/utils/SkeletonUtils.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const OLD_DRESS = 1792, BASE_BODY = 11186;
const raw = fs.readFileSync(path.join(ROOT, 'public/models/Soldier.glb'));
const jl = raw.readUInt32LE(12);
let buf = raw;
{ const j2 = JSON.parse(raw.slice(20, 20 + jl).toString('utf8'));
  delete j2.images; delete j2.textures; delete j2.samplers;
  for (const m of j2.materials || []) { if (m.pbrMetallicRoughness) delete m.pbrMetallicRoughness.baseColorTexture; delete m.normalTexture; delete m.emissiveTexture; }
  const bin = raw.slice(20 + jl); let jbuf = Buffer.from(JSON.stringify(j2), 'utf8');
  while (jbuf.length % 4) jbuf = Buffer.concat([jbuf, Buffer.from(' ')]);
  const head = Buffer.alloc(20); head.writeUInt32LE(0x46546C67, 0); head.writeUInt32LE(2, 4);
  head.writeUInt32LE(12 + jbuf.length + bin.length, 8); head.writeUInt32LE(jbuf.length, 12); head.writeUInt32LE(0x4E4F534A, 16);
  buf = Buffer.concat([head, jbuf, bin]); }
const gltf = await new GLTFLoader().parseAsync(buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength), '');
const model = SkeletonUtils.clone(gltf.scene);
const g = new THREE.Group(); g.add(model);
model.updateMatrixWorld(true);
const bb0 = new THREE.Box3().setFromObject(model, true), sz0 = new THREE.Vector3(); bb0.getSize(sz0);
const kk = 1.95 / sz0.y;
model.scale.multiplyScalar(kk); model.position.y = -bb0.min.y * kk;
const mixer = new THREE.AnimationMixer(model), acts = {};
for (const c of gltf.animations) acts[c.name] = mixer.clipAction(c);
acts.Idle.play(); acts.Walk.play(); acts.Walk.weight = 0;
mixer.update(.01);

const src = fs.readFileSync(path.join(ROOT, 'src/units.js'), 'utf8');
const st = src.indexOf('function dressGiant');
const slice = src.slice(st, st + src.slice(st).indexOf('\nfunction ', 10));
const tex = () => new THREE.Texture();
const DET = { plate: tex(), scale: tex(), cloth: tex(), leather: tex(), skin: tex(), robe: tex() };
const RIM_MAT = new THREE.MeshBasicMaterial({ side: THREE.BackSide });
const dressGiant = new Function('THREE', 'DET', 'RIM_MAT', 'mergeGeometries', 'TEAM',
  slice + '\nreturn dressGiant;')(THREE, DET, RIM_MAT, mergeGeometries, [0x2f7cff, 0xff3b4a]);
dressGiant(model, 0);
g.updateMatrixWorld(true);
model.traverse(o => { if (o.isSkinnedMesh) o.skeleton.update(); });

const seen = new Set(); let tris = 0; const boxes = {};
model.traverse(o => {
  if (!o.userData || !o.userData.dress || seen.has(o.geometry)) return;
  seen.add(o.geometry);
  tris += o.geometry.index ? o.geometry.index.count / 3 : o.geometry.attributes.position.count / 3;
  const key = (o.parent.name || '?').replace(/^mixamorig:?/, '');
  const b = new THREE.Box3().setFromObject(o, true);
  if (!boxes[key]) boxes[key] = b; else boxes[key].union(b);
});
console.log('new dressing tris:', tris, '(old:', OLD_DRESS + ')', tris <= OLD_DRESS ? 'WITHIN BUDGET' : 'OVER BUDGET');
console.log('dressed giant total:', BASE_BODY + tris, '(old total:', BASE_BODY + OLD_DRESS + ')');
console.log('trap mass (Spine2 skin) bbox:', boxes.Spine2.min.toArray().map(x => x.toFixed(2)).join(','), '->', boxes.Spine2.max.toArray().map(x => x.toFixed(2)).join(','));
console.log('head dressing top:', boxes.Head.max.y.toFixed(2), '(base head top 1.839, panel top 1.728)');
let width = 0;
for (const b of Object.values(boxes)) width = Math.max(width, b.max.x, -b.min.x);
console.log('silhouette half-width:', width.toFixed(2), '(base body ~0.41)');

// ── occlusion proof by raycast ──
const base = [], dress = [];
model.traverse(o => { if (o.isSkinnedMesh) base.push(o); if (o.userData && o.userData.dress) dress.push(o); });
const rc = new THREE.Raycaster();
function probe(p, tiltDeg) {
  const t = tiltDeg * Math.PI / 180;
  const dir = new THREE.Vector3(0, -Math.sin(t), -Math.cos(t)).normalize();
  rc.set(p.clone().addScaledVector(dir, -6), dir);
  const hits = rc.intersectObjects([...base, ...dress], false);
  return hits.length ? hits[0] : null;
}
let exposed = 0, probed = 0;
for (const tilt of [0, 38, 46]) {
  for (const x of [-0.147, -0.07, 0, 0.05, 0.101])
    for (const y of [1.554, 1.60, 1.66, 1.728]) {
      probed++;
      const h = probe(new THREE.Vector3(x, y, 0.136), tilt);
      // exposed = the ray's first surface is the BASE mesh at the panel plane
      if (h && !h.object.userData.dress && h.distance > 5.96 && h.distance < 6.04) exposed++;
    }
  for (const x of [-0.147, -0.07, 0, 0.05, 0.101]) {
    probed++;
    const h = probe(new THREE.Vector3(x, 1.728, 0.05), tilt);
    if (h && !h.object.userData.dress && h.distance > 5.96 && h.distance < 6.04) exposed++;
  }
}
console.log(`panel probes: ${probed} rays, ${exposed} exposed base-mesh hits at the panel plane`, exposed === 0 ? '— PLANK OCCLUDED' : '— REVIEW');
for (const tilt of [38, 46]) {
  const brow = probe(new THREE.Vector3(0, 1.80, 0.10), tilt);
  console.log(`brow probe tilt ${tilt}:`, brow && brow.object.userData.dress ? 'VISIBLE (first hit is dressing)' : 'NOT VISIBLE');
}
