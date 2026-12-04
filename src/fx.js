import * as THREE from 'three';

// Particle system: ONE InstancedMesh for the whole pool (was: 260 individual
// meshes, one draw call each). Per-particle colour lives in instanceColor and
// per-particle size in the instance matrix. The material has a single opacity,
// so the old per-particle fade (opacity .95 -> 0 over life) is encoded as
// colour attenuation instead: with AdditiveBlending the contributed light is
// colour x alpha, so scaling the instance colour by .95*k while the material
// opacity stays 1 is the same math, and the existing scale shrink
// (size * (.5 + k*.8)) is kept verbatim. Dead particles are zero-scale.
const MAX = 260;
const geo = new THREE.SphereGeometry(.12, 6, 6);
const mat = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 1, blending: THREE.AdditiveBlending, depthWrite: false });
const pool = [];
let mesh = null;

const _m4 = new THREE.Matrix4();
const _v3 = new THREE.Vector3();
const _s3 = new THREE.Vector3();
const _q0 = new THREE.Quaternion();
const _col = new THREE.Color();
const ZERO_M4 = new THREE.Matrix4().makeScale(0, 0, 0);

function writeInstance(p, i) {
  _m4.compose(_v3.set(p.x, p.y, p.z), _q0, _s3.set(p.s, p.s, p.s));
  mesh.setMatrixAt(i, _m4);
  const a = .95 * (p.life / p.max);
  mesh.setColorAt(i, _col.setRGB(p.cr * a, p.cg * a, p.cb * a));
}

export const FX = {
  init(sc) {
    mesh = new THREE.InstancedMesh(geo, mat, MAX);
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    mesh.frustumCulled = false;
    for (let i = 0; i < MAX; i++) {
      pool.push({ life: 0, max: 1, vx: 0, vy: 0, vz: 0, g: 0, size: 1, x: 0, y: 0, z: 0, s: 0, cr: 1, cg: 1, cb: 1, drawn: false });
      mesh.setMatrixAt(i, ZERO_M4);
      mesh.setColorAt(i, _col.setRGB(0, 0, 0));   // also creates instanceColor
    }
    mesh.instanceColor.setUsage(THREE.DynamicDrawUsage);
    mesh.instanceMatrix.needsUpdate = true;
    mesh.instanceColor.needsUpdate = true;
    sc.add(mesh);
    ensureRingPool(sc);
  },
  spawn(x, y, z, vx, vy, vz, color, size, life, gravity = 0) {
    const p = pool.find(p => p.life <= 0); if (!p) return;
    p.x = x; p.y = y; p.z = z; p.s = size;
    p.vx = vx; p.vy = vy; p.vz = vz; p.g = gravity; p.life = life; p.max = life; p.size = size;
    _col.setHex(color); p.cr = _col.r; p.cg = _col.g; p.cb = _col.b;
    p.drawn = true;
    writeInstance(p, pool.indexOf(p));
    mesh.instanceMatrix.needsUpdate = true;
    mesh.instanceColor.needsUpdate = true;
  },
  burst(x, y, z, color, n = 10, speed = 4, life = .5, size = .9, gravity = -6) {
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2, e = Math.random() * Math.PI - Math.PI / 2;
      const s = speed * (.4 + Math.random() * .8);
      this.spawn(x, y, z, Math.cos(a) * Math.cos(e) * s, Math.sin(e) * s + speed * .4, Math.sin(a) * Math.cos(e) * s, color, size * (.6 + Math.random() * .8), life * (.7 + Math.random() * .6), gravity);
    }
  },
  dust(x, z, color = 0xb9a98a) { this.burst(x, .2, z, color, 6, 2, .5, .8, -3); },
  update(dt) {
    if (!mesh) return;
    let matDirty = false, colDirty = false;
    for (let i = 0; i < MAX; i++) {
      const p = pool[i];
      if (p.life <= 0) {
        if (p.drawn) { mesh.setMatrixAt(i, ZERO_M4); p.drawn = false; matDirty = true; }
        continue;
      }
      p.life -= dt;
      if (p.life <= 0) { mesh.setMatrixAt(i, ZERO_M4); p.drawn = false; matDirty = true; continue; }
      p.vy += p.g * dt;
      p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt;
      if (p.y < .05) { p.y = .05; p.vy *= -.35; p.vx *= .7; p.vz *= .7; }
      const k = p.life / p.max;
      p.s = p.size * (.5 + k * .8);
      writeInstance(p, i);
      matDirty = true; colDirty = true;
    }
    // buffers are only re-uploaded when something actually changed this frame
    if (matDirty) mesh.instanceMatrix.needsUpdate = true;
    if (colDirty) mesh.instanceColor.needsUpdate = true;
  }
};

// Rings: a fixed pool of 12 meshes built once (was: new mesh + geometry +
// material created and disposed for every single ring). All slots share one
// geometry; each slot owns one material (colour/opacity are per-ring).
const RING_MAX = 12;
const ringGeo = new THREE.RingGeometry(.4, .55, 40);
const ringPool = [];   // { m, busy, seq }
let ringSeq = 0;

function ensureRingPool(sc) {
  if (ringPool.length) return;
  for (let i = 0; i < RING_MAX; i++) {
    const m = new THREE.Mesh(ringGeo, new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: .85, side: THREE.DoubleSide, depthWrite: false, blending: THREE.AdditiveBlending }));
    m.rotation.x = -Math.PI / 2; m.position.y = .1; m.visible = false;
    sc.add(m);
    ringPool.push({ m, busy: false, seq: 0 });
  }
}

export const RINGS = [];
export function ring(sc, x, z, color, r = 2, life = .5) {
  ensureRingPool(sc);
  let slot = ringPool.find(s => !s.busy);
  if (!slot) {   // pool exhausted: steal the oldest live ring
    slot = ringPool.reduce((a, b) => (a.seq < b.seq ? a : b));
    const old = RINGS.findIndex(g => g.slot === slot);
    if (old >= 0) RINGS.splice(old, 1);
  }
  slot.busy = true; slot.seq = ++ringSeq;
  const m = slot.m;
  m.material.color.setHex(color);
  m.material.opacity = .85;
  m.position.set(x, .1, z);
  m.scale.setScalar(.8);
  m.visible = true;
  RINGS.push({ m, slot, t: 0, life, r });
}
export function updateRings(dt) {
  for (let i = RINGS.length - 1; i >= 0; i--) {
    const g = RINGS[i]; g.t += dt;
    const k = g.t / g.life;
    if (k >= 1) { g.m.visible = false; g.slot.busy = false; RINGS.splice(i, 1); continue; }
    const s = .4 + k * g.r;
    g.m.scale.setScalar(s / .5);
    g.m.material.opacity = .85 * (1 - k);
  }
}
