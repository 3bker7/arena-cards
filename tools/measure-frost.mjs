// CHAR3 measure: frost-witch tri budget, OLD dressCaster path vs NEW dressFrost,
// in node. Replicates buildUnit up to the dress call (real Soldier.glb, kk
// scale, Idle at weight 1 / Walk 0, mixer.update(.01)) and runs the REAL
// dress functions sliced out of src/units.js — same pattern as
// tools/measure-giant.mjs. Dressing tris = every non-skinned mesh added under
// the unit group (merged buckets deduped by geometry; the old path's ground
// ring counts too, it is a real rendered mesh). Base body = the GLB's 11,376
// tris (11,186 body + 190 visor, the CHAR1 counting).
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import * as SkeletonUtils from 'three/addons/utils/SkeletonUtils.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const BASE_BODY = 11376;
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

function freshRig() {
  const model = SkeletonUtils.clone(gltf.scene);
  const g = new THREE.Group(); g.add(model);
  model.updateMatrixWorld(true);
  const bb0 = new THREE.Box3().setFromObject(model, true), sz0 = new THREE.Vector3(); bb0.getSize(sz0);
  const kk = 1.95 / sz0.y;
  model.scale.multiplyScalar(kk); model.position.y = -bb0.min.y * kk;
  const mixer = new THREE.AnimationMixer(model), acts = {};
  for (const c of gltf.animations) acts[c.name] = mixer.clipAction(c);
  if (acts.idle && !acts.Idle) acts.Idle = acts.idle;
  if (acts.walk && !acts.Walk) acts.Walk = acts.walk;
  acts.Idle.play(); acts.Walk.play(); acts.Walk.weight = 0;
  mixer.update(.01);
  g.updateMatrixWorld(true);
  return { model, g };
}
function dressTris(g) {
  const seen = new Set(); let tris = 0;
  g.traverse(o => {
    if (!o.isMesh || o.isSkinnedMesh || seen.has(o.geometry)) return;
    seen.add(o.geometry);
    tris += o.geometry.index ? o.geometry.index.count / 3 : o.geometry.attributes.position.count / 3;
  });
  return tris;
}

const src = fs.readFileSync(path.join(ROOT, 'src/units.js'), 'utf8');
const tex = () => new THREE.Texture();
const DET = { plate: tex(), scale: tex(), cloth: tex(), leather: tex(), skin: tex(), robe: tex() };
const RIM_MAT = new THREE.MeshBasicMaterial({ side: THREE.BackSide });
const TEAM = [0x2f7cff, 0xff3b4a];

// ── OLD path: dressCaster('frost') ──
const dSt = src.indexOf('const DRESS =');
const dressDecl = src.slice(dSt, src.indexOf('};', dSt) + 2);
const cSt = src.indexOf('function dressCaster');
const casterSlice = src.slice(cSt, src.indexOf('\nexport function buildUnit', cSt));
const dressCaster = new Function('THREE', dressDecl + '\n' + casterSlice + '\nreturn dressCaster;')(THREE);
{
  const { model, g } = freshRig();
  dressCaster(model, g, 'frost');
  g.updateMatrixWorld(true);
  const t = dressTris(g);
  console.log('OLD dressing (dressCaster frost):', t, 'tris');
  console.log('OLD dressed frost total:', BASE_BODY + t);
  var OLD = t;
}

// ── NEW path: dressFrost ──
const fSt = src.indexOf('function dressFrost');
const frostSlice = src.slice(fSt, src.indexOf('\nfunction dressUnit', fSt));
const dressFrost = new Function('THREE', 'DET', 'RIM_MAT', 'mergeGeometries', 'TEAM',
  frostSlice + '\nreturn dressFrost;')(THREE, DET, RIM_MAT, mergeGeometries, TEAM);
{
  const { model, g } = freshRig();
  dressFrost(model, 0);
  g.updateMatrixWorld(true);
  model.traverse(o => { if (o.isSkinnedMesh) o.skeleton.update(); });
  const t = dressTris(g);
  console.log('NEW dressing (dressFrost):', t, 'tris', t <= OLD ? 'WITHIN BUDGET' : 'OVER BUDGET');
  console.log('NEW dressed frost total:', BASE_BODY + t, '(old total:', BASE_BODY + OLD + ')');
  const boxes = {};
  model.traverse(o => {
    if (!o.userData || !o.userData.dress) return;
    const key = (o.parent.name || '?').replace(/^mixamorig:?/, '');
    const b = new THREE.Box3().setFromObject(o, true);
    if (!boxes[key]) boxes[key] = b; else boxes[key].union(b);
  });
  for (const [k, b] of Object.entries(boxes))
    console.log(' ', k.padEnd(12), 'x', b.min.x.toFixed(2), '..', b.max.x.toFixed(2), ' y', b.min.y.toFixed(2), '..', b.max.y.toFixed(2), ' z', b.min.z.toFixed(2), '..', b.max.z.toFixed(2));
  console.log('crown top (Head dressing max y):', boxes.Head ? boxes.Head.max.y.toFixed(2) : 'n/a', '(base helmet top 1.84)');
  console.log('hem bottom (Hips dressing min y):', boxes.Hips ? boxes.Hips.min.y.toFixed(2) : 'n/a');
  let width = 0;
  for (const b of Object.values(boxes)) width = Math.max(width, b.max.x, -b.min.x);
  console.log('silhouette half-width:', width.toFixed(2), '(knight ~0.49, giant ~0.45-0.49 — frost must be the narrow one)');
}
