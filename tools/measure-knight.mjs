// Measure the knight's real triangle budget without a browser.
//
//   node tools/measure-knight.mjs
//
// Part 1 runs the ACTUAL dressKnight() source sliced verbatim out of
// src/units.js against a fake mixamorig-style bone rig. Triangle counts of
// THREE geometries depend only on their constructor parameters (segments),
// never on bone positions, so the counts are exact for the code as written.
// Part 2 reads the Soldier.glb base mesh triangle count straight from the
// GLB accessors (the base body is identical before/after any dressing work).
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const fmt = n => Math.round(n).toLocaleString('en-US');

// ---------- fake rig (positions plausible, counts exact) ----------
function buildRig() {
  const root = new THREE.Group();
  const bone = (name, parent, x, y, z) => {
    const b = new THREE.Bone(); b.name = name; b.position.set(x, y, z);
    if (parent) parent.add(b); return b;
  };
  const hips = bone('Hips', root, 0, 100, 0);
  const spine = bone('Spine', hips, 0, 12, 0);
  const spine1 = bone('Spine1', spine, 0, 14, 0);
  const spine2 = bone('Spine2', spine1, 0, 14, 0);
  const neck = bone('Neck', spine2, 0, 14, 0);
  bone('Head', neck, 0, 10, 0);
  for (const s of ['Left', 'Right']) {
    const d = s === 'Left' ? 1 : -1;
    const arm = bone(s + 'Arm', spine2, d * 20, 10, 0);
    const fore = bone(s + 'ForeArm', arm, d * 26, 0, 0);
    bone(s + 'Hand', fore, d * 24, 0, 0);
    const up = bone(s + 'UpLeg', hips, d * 10, -4, 0);
    const leg = bone(s + 'Leg', up, 0, -44, 0);
    const foot = bone(s + 'Foot', leg, 0, -44, 0);
    bone(s + 'ToeBase', foot, 0, -4, 10);
  }
  root.updateMatrixWorld(true);
  return root;
}

// ---------- run the real dressKnight ----------
const src = fs.readFileSync(path.join(ROOT, 'src/units.js'), 'utf8');
const start = src.indexOf('function dressKnight');
const end = src.indexOf('\nfunction dressUnit', start);
if (start < 0 || end < 0) { console.error('dressKnight slice not found'); process.exit(1); }
const slice = src.slice(start, end);
const tex = () => new THREE.Texture();
const DET = { plate: tex(), scale: tex(), cloth: tex(), leather: tex(), skin: tex() };
const RIM_MAT = new THREE.MeshBasicMaterial({ color: 0x0a0e16, side: THREE.BackSide });
const dressKnight = new Function('THREE', 'DET', 'FACE_TEX', 'RIM_MAT', 'mergeGeometries', 'TEAM',
  slice + '\nreturn dressKnight;')(THREE, DET, tex(), RIM_MAT, mergeGeometries, [0x2f7cff, 0xff3b4a]);

const rig = buildRig();
dressKnight(rig, 0);
const seen = new Map();
let dressMeshes = 0;
rig.traverse(o => {
  if (o.isMesh && o.userData.dress) {
    dressMeshes++;
    const g = o.geometry;
    if (!seen.has(g.uuid)) seen.set(g.uuid, g.index ? g.index.count / 3 : g.attributes.position.count / 3);
  }
});
let dressTris = 0; for (const t of seen.values()) dressTris += t;

// ---------- Soldier.glb base mesh ----------
const glb = fs.readFileSync(path.join(ROOT, 'public/models/Soldier.glb'));
const jsonLen = glb.readUInt32LE(12);
const js = JSON.parse(glb.slice(20, 20 + jsonLen).toString('utf8'));
let baseTris = 0;
for (const mesh of js.meshes) for (const p of mesh.primitives) {
  const acc = js.accessors[p.indices];
  baseTris += acc.count / 3;
}

console.log('knight dressing (merged buckets): ' + fmt(dressTris) + ' tris in ' + seen.size + ' unique geometries, ' + dressMeshes + ' dress meshes (incl. rim shells)');
console.log('Soldier.glb base body:             ' + fmt(baseTris) + ' tris');
console.log('TOTAL dressed knight:              ' + fmt(dressTris + baseTris) + ' tris');
