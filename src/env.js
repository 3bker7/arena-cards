import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

const MODELS = ['boulder_01', 'rock_moss_set_01', 'dead_tree_trunk_02', 'shrub_01', 'fern_02', 'wooden_barrels_01', 'modular_fort_01'];
const BASE = import.meta.env.BASE_URL || './';

let seed = 20261204;
const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
const rr = (a, b) => a + rnd() * (b - a);

const SP = new URLSearchParams(location.search).get('spacing') === 'old' ? 1 : (+new URLSearchParams(location.search).get('spacing') || (innerWidth / innerHeight < .9 ? 2.1 : 1.34));
const AZ_ARENA = 20 * SP + .4;
const TOWERS = [[-23, 15.5], [23, 15.5], [-23, -15.5], [23, -15.5], [0, 20], [0, -20]].map(([x, z]) => [x, z * SP]);

// ---- terrain: river with fords, lakes, forest ----
export const RIVER_HW = 2.1;                       // deep water half-width
export const riverC = x => 1.8 * Math.sin(x * .09); // gentle meander of the river centreline
export const CROSSINGS = [-23, 0, 23];             // stone fords, one per lane
export const CROSS_HW = 3.4;                       // walkable half-width of a ford
export const LAKES = [[-15, -9, 3.6], [15, 9, 3.6]];
export const FORESTS = [[-20, 12, 3.8], [20, -12, 3.8]];  // in-arena clusters: concealment
export function inRiver(x, z) {
  for (const cx of CROSSINGS) if (Math.abs(x - cx) < CROSS_HW) return false;
  return Math.abs(z - riverC(x)) < RIVER_HW;
}
export function waterAt(x, z) {
  if (inRiver(x, z)) return true;
  for (const [lx, lz, lr] of LAKES) if (Math.hypot(x - lx, z - lz) < lr) return true;
  return false;
}
export function dryPoint(x, z) {
  for (let i = 0; i < 6 && waterAt(x, z); i++) {
    if (inRiver(x, z)) {
      const c = riverC(x);
      z = c + (z >= c ? 1 : -1) * (RIVER_HW + .5);
    } else {
      for (const [lx, lz, lr] of LAKES) {
        const dx = x - lx, dz = z - lz, d = Math.hypot(dx, dz);
        if (d < lr + .3) { const k = (lr + .5) / (d || .001); x = lx + dx * k; z = lz + dz * k; }
      }
    }
  }
  return [x, z];
}

function clearOf(x, z) {
  if (Math.abs(x) < 6 && Math.abs(z) < 14.5 * SP / 1.34) return false;            // central corridor
  for (const [tx, tz] of TOWERS) if (Math.hypot(x - tx, z - tz) < 5.2) return false;
  if (waterAt(x, z)) return false;                                    // nothing sits in water
  for (const cx of CROSSINGS) if (Math.abs(x - cx) < CROSS_HW + 1 && Math.abs(z - riverC(cx)) < RIVER_HW + 2) return false;
  for (const [fx, fz, fr] of FORESTS) if (Math.hypot(x - fx, z - fz) < fr + 1.5) return false;
  return true;
}


// vertex-clustering decimation: the scans are 30k-400k triangles each and get repeated dozens of times
const GRID = { boulder_01: 22, rock_moss_set_01: 26, dead_tree_trunk_02: 34, shrub_01: 12, fern_02: 16, wooden_barrels_01: 40, modular_fort_01: 34, pine_sapling_small: 8 };
function simplify(geo, N) {
  const pos = geo.attributes.position, uv = geo.attributes.uv, idx = geo.index;
  const n = pos.count;
  if (n < 300) return geo;
  geo.computeBoundingBox();
  const bb = geo.boundingBox, size = new THREE.Vector3(); bb.getSize(size);
  const cell = Math.max(size.x, size.y, size.z) / N;
  const map = new Map(), remap = new Int32Array(n), P = [], U = [], C = [];
  for (let i = 0; i < n; i++) {
    const kx = Math.floor((pos.getX(i) - bb.min.x) / cell), ky = Math.floor((pos.getY(i) - bb.min.y) / cell), kz = Math.floor((pos.getZ(i) - bb.min.z) / cell);
    const key = kx + ',' + ky + ',' + kz;
    let j = map.get(key);
    if (j === undefined) { j = P.length / 3; map.set(key, j); P.push(0, 0, 0); U.push(0, 0); C.push(0); }
    remap[i] = j; P[j * 3] += pos.getX(i); P[j * 3 + 1] += pos.getY(i); P[j * 3 + 2] += pos.getZ(i);
    if (uv) { U[j * 2] += uv.getX(i); U[j * 2 + 1] += uv.getY(i); } C[j]++;
  }
  for (let j = 0; j < C.length; j++) { P[j*3] /= C[j]; P[j*3+1] /= C[j]; P[j*3+2] /= C[j]; U[j*2] /= C[j]; U[j*2+1] /= C[j]; }
  const out = [], tri = idx ? idx.count : n;
  for (let t = 0; t < tri; t += 3) {
    const a = remap[idx ? idx.getX(t) : t], b = remap[idx ? idx.getX(t + 1) : t + 1], c = remap[idx ? idx.getX(t + 2) : t + 2];
    if (a !== b && b !== c && a !== c) out.push(a, b, c);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3));
  if (uv) g.setAttribute('uv', new THREE.Float32BufferAttribute(U, 2));
  g.setIndex(out); g.computeVertexNormals();
  return g;
}

export async function loadEnv(scene, renderer) {
  const loader = new GLTFLoader();
  const gltfs = {};
  await Promise.all(MODELS.map(async m => {
    try { gltfs[m] = await loader.loadAsync(`${BASE}models/${m}_1k.gltf`); }
    catch (e) { console.warn('env model failed', m, e); }
  }));

  let trisBefore = 0, trisAfter = 0;
  for (const m of Object.keys(gltfs)) gltfs[m].scene.traverse(o => {
    if (!o.isMesh || !GRID[m] || m === 'pine_sapling_small') return;
    trisBefore += (o.geometry.index ? o.geometry.index.count : o.geometry.attributes.position.count) / 3;
    o.geometry = simplify(o.geometry, GRID[m]);
    trisAfter += o.geometry.index.count / 3;
  });
  window.__envTris = [trisBefore, trisAfter];

  // ground
  const tl = new THREE.TextureLoader();
  const [diff, nor, rough] = await Promise.all([
    tl.loadAsync(`${BASE}tex/rocky_terrain_02_Diffuse.jpg`).catch(() => null),
    tl.loadAsync(`${BASE}tex/rocky_terrain_02_nor_gl.jpg`).catch(() => null),
    tl.loadAsync(`${BASE}tex/rocky_terrain_02_Rough.jpg`).catch(() => null),
  ]);
  for (const t of [diff, nor, rough]) if (t) { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(18, 18); t.anisotropy = 4; if (t.colorSpace !== undefined) t.colorSpace = THREE.SRGBColorSpace; }
  const gmat = new THREE.MeshStandardMaterial({
    map: diff || null, normalMap: nor || null, roughnessMap: rough || null,
    color: diff ? 0xd8d2ae : 0x7a8a5e, roughness: .95, metalness: 0
  });
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(420, 420, 1, 1), gmat);
  ground.rotation.x = -Math.PI / 2; ground.receiveShadow = true; scene.add(ground);

  // a worn dirt path down the middle
  const path = new THREE.Mesh(new THREE.PlaneGeometry(8.5, 44), new THREE.MeshStandardMaterial({ color: 0x8a7a58, roughness: 1, transparent: true, opacity: .2, depthWrite: false }));
  path.rotation.x = -Math.PI / 2; path.position.y = .015; scene.add(path);
  // dress the towers in the same stone
  // towers keep their plain stone material: the ground texture turned them olive
  scene.background = new THREE.Color(0xa9bdd2);
  scene.fog = new THREE.Fog(0xa9bdd2, 170, 340);

  // sky dome
  const sky = new THREE.Mesh(new THREE.SphereGeometry(150, 24, 16), new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false,
    uniforms: { top: { value: new THREE.Color(0x6f93bb) }, bot: { value: new THREE.Color(0xa9bdd2) } },
    vertexShader: 'varying float h; void main(){ h = normalize(position).y; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
    fragmentShader: 'uniform vec3 top; uniform vec3 bot; varying float h; void main(){ gl_FragColor = vec4(mix(bot, top, clamp(h*1.35+0.18,0.0,1.0)), 1.0); }'
  }));
  scene.add(sky);

  const SIZE = { boulder_01: 3.0, rock_moss_set_01: 2.4, dead_tree_trunk_02: 5.0, shrub_01: 1.5, fern_02: 1.1, wooden_barrels_01: 1.7, modular_fort_01: 4.2 };
  const bboxCache = {};
  const baseScale = (model) => {
    const g = gltfs[model]; if (!g) return 1;
    if (!bboxCache[model]) { const bb = new THREE.Box3().setFromObject(g.scene); const sz = new THREE.Vector3(); bb.getSize(sz); bboxCache[model] = Math.max(sz.x, sz.y, sz.z) || 1; }
    return (SIZE[model] || 2) / bboxCache[model];
  };
  // static dressing is baked per material into a few big meshes: one draw call each instead of one per mesh
  const baked = new Map();   // material -> geometries
  const add = (model, x, z, s, rotY, shadow) => {
    const g = gltfs[model]; if (!g) return;
    const k = baseScale(model) * s;
    const M4 = new THREE.Matrix4().compose(new THREE.Vector3(x, 0, z), new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), rotY), new THREE.Vector3(k, k, k));
    g.scene.updateMatrixWorld(true);
    g.scene.traverse(o => {
      if (!o.isMesh) return;
      const geo = o.geometry.clone();
      for (const name of Object.keys(geo.attributes)) if (!['position', 'normal', 'uv'].includes(name)) geo.deleteAttribute(name);
      if (!geo.attributes.uv) geo.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(geo.attributes.position.count * 2), 2));
      if (!geo.attributes.normal) geo.computeVertexNormals();
      geo.applyMatrix4(new THREE.Matrix4().multiplyMatrices(M4, o.matrixWorld));
      const ng = geo.index ? geo.toNonIndexed() : geo;
      if (!baked.has(o.material)) baked.set(o.material, []);
      baked.get(o.material).push(ng);
    });
  };
  const bakeAll = () => {
    for (const [mat, list] of baked) {
      const merged = mergeGeometries(list, false); if (!merged) continue;
      const m = new THREE.Mesh(merged, mat); m.castShadow = true; m.receiveShadow = true; scene.add(m);
    }
    window.__bakedMeshes = baked.size;
  };

  const place = (model, count, smin, smax, shadow) => {
    let n = 0, guard = 0;
    while (n < count && guard++ < count * 40) {
      const x = rr(-30, 30), z = rr(-(AZ_ARENA - 7), AZ_ARENA - 7);
      if (!clearOf(x, z)) continue;
      add(model, x, z, rr(smin, smax), rnd() * Math.PI * 2, shadow); n++;
    }
  };

  place('boulder_01', 16, .7, 1.7, true);
  place('rock_moss_set_01', 12, .8, 1.6, true);
  place('dead_tree_trunk_02', 8, .8, 1.4, true);
  place('shrub_01', 18, .8, 1.4, false);
  place('fern_02', 20, .8, 1.5, false);
  place('wooden_barrels_01', 6, .9, 1.2, true);
  place('modular_fort_01', 6, .9, 1.3, true);

  // brush patches: real shrubs and ferns where concealment happens
  const BRUSH = [[14, -7, 4.2], [-5, 10.5, 3.4], [5, -10.5, 3.4], [-14, 11, 3.0], [14, -11, 3.0]];
  for (const [bx, bz, br] of BRUSH) {
    for (let i = 0; i < 9; i++) {
      const a = rnd() * Math.PI * 2, r = Math.sqrt(rnd()) * br * .92;
      add(rnd() < .55 ? 'shrub_01' : 'fern_02', bx + Math.cos(a) * r, bz + Math.sin(a) * r, rr(1.05, 1.9), rnd() * 6.283, false);
    }
  }

  // arena boundary: a low ruined curb so the map edge is visible and the towers sit on it
  const curbMat = new THREE.MeshStandardMaterial({ color: 0x8d867a, roughness: 1 });
  const AX = 26.5, AZ = AZ_ARENA;
  // no painted curb: the arena is delimited by the ground itself, a lighter trodden-earth field with a soft darker rim
  {
    const cw = 256, ch = 512, cv = document.createElement('canvas'); cv.width = cw; cv.height = ch;
    const g = cv.getContext('2d');
    g.fillStyle = 'rgba(0,0,0,0)'; g.clearRect(0, 0, cw, ch);
    g.filter = 'blur(7px)';
    g.fillStyle = 'rgba(38,34,22,.42)'; g.fillRect(6, 6, cw - 12, ch - 12);
    g.globalCompositeOperation = 'destination-out'; g.fillStyle = '#000'; g.fillRect(20, 20, cw - 40, ch - 40);
    g.globalCompositeOperation = 'source-over'; g.fillStyle = 'rgba(214,200,140,.22)'; g.fillRect(20, 20, cw - 40, ch - 40);
    const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace;
    const edge = new THREE.Mesh(new THREE.PlaneGeometry(AX * 2 + 3, AZ * 2 + 3), new THREE.MeshBasicMaterial({ map: t, transparent: true, depthWrite: false }));
    edge.rotation.x = -Math.PI / 2; edge.position.y = .02; edge.renderOrder = 1; scene.add(edge);
  }

  // lakes: mirrored pair off the lanes
  const waterMat = new THREE.MeshStandardMaterial({ color: 0x3f5f6e, roughness: .18, metalness: .35, transparent: true, opacity: .92 });
  const bankMat = new THREE.MeshStandardMaterial({ color: 0x6b6350, roughness: 1 });
  for (const [lx, lz, lr] of LAKES) {
    const lake = new THREE.Mesh(new THREE.CircleGeometry(lr, 40), waterMat);
    lake.rotation.x = -Math.PI / 2; lake.position.set(lx, .05, lz); scene.add(lake);
    const bank = new THREE.Mesh(new THREE.RingGeometry(lr - .1, lr + .8, 40), bankMat);
    bank.rotation.x = -Math.PI / 2; bank.position.set(lx, .04, lz); scene.add(bank);
  }

  // the river: a meandering band across the middle, with a ford on each lane
  const ribbon = (wHalf, y, mat) => {
    const g = new THREE.PlaneGeometry(72, wHalf * 2, 72, 1);
    g.rotateX(-Math.PI / 2);
    const p = g.attributes.position;
    for (let i = 0; i < p.count; i++) p.setZ(i, p.getZ(i) + riverC(p.getX(i)));
    g.computeVertexNormals();
    const m = new THREE.Mesh(g, mat); m.position.y = y; m.receiveShadow = true; scene.add(m); return m;
  };
  ribbon(RIVER_HW + 1.7, .028, bankMat);            // sandy banks under and around the water
  ribbon(RIVER_HW + .55, .055, waterMat);           // the water itself
  const stoneMat = new THREE.MeshStandardMaterial({ color: 0x9a948a, roughness: .9 });
  for (const cx of CROSSINGS) {
    const c = riverC(cx);
    const shallow = new THREE.Mesh(new THREE.PlaneGeometry(CROSS_HW * 2, (RIVER_HW + .8) * 2), bankMat);
    shallow.rotation.x = -Math.PI / 2; shallow.position.set(cx, .045, c); scene.add(shallow);
    for (let i = 0; i < 5; i++) {
      const s = new THREE.Mesh(new THREE.CylinderGeometry(rr(.55, .85), rr(.7, 1.0), .22, 7), stoneMat);
      s.position.set(cx + rr(-CROSS_HW * .6, CROSS_HW * .6), .1, c - 2.2 + i * 1.1);
      s.rotation.y = rnd() * 6.283; s.receiveShadow = true; s.castShadow = true; scene.add(s);
    }
  }

  // pines: the scanned pine model is ~400k triangles, far too heavy to repeat, so
  // these are low-poly layered pines (about 150 triangles), instanced in one draw call
  const pineMats = [], pineMatsFar = [];
  const pineGeo = (() => {
    const parts = [];
    const paint = (g, c) => { const n = g.attributes.position.count, a = new Float32Array(n * 3); const col = new THREE.Color(c); for (let i = 0; i < n; i++) { a[i*3] = col.r; a[i*3+1] = col.g; a[i*3+2] = col.b; } g.setAttribute('color', new THREE.BufferAttribute(a, 3)); return g; };
    const trunk = new THREE.CylinderGeometry(.14, .2, 1.1, 6); trunk.translate(0, .55, 0); parts.push(paint(trunk, 0x4a3524));
    [[1.25, 1.5, 1.0, 0x24472b], [1.0, 1.4, 1.9, 0x2b5733], [.7, 1.3, 2.7, 0x336b3c]].forEach(([r, h, y, c]) => {
      const cone = new THREE.ConeGeometry(r, h, 7); cone.translate(0, y + h / 2 - .2, 0); parts.push(paint(cone, c));
    });
    return mergeGeometries(parts.map(g => g.toNonIndexed()), false);
  })();
  const pineMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .95, flatShading: true });
  const pine = (x, z, s, far) => {
    const m = new THREE.Matrix4().compose(
      new THREE.Vector3(x, 0, z),
      new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), rnd() * 6.283),
      new THREE.Vector3(1, 1, 1).multiplyScalar(s * (.9 + rnd() * .4)));
    (far ? pineMatsFar : pineMats).push(m);
  };
  const instanced = (_model, mats, shadow) => {
    if (!mats.length) return;
    const im = new THREE.InstancedMesh(pineGeo, pineMat, mats.length);
    mats.forEach((m, i) => im.setMatrixAt(i, m));
    im.instanceMatrix.needsUpdate = true; im.castShadow = shadow; im.receiveShadow = true;
    scene.add(im);
  };

  // dense forest clusters inside the arena (concealment, exported as FORESTS)
  for (const [fx, fz, fr] of FORESTS) {
    for (let i = 0; i < 22; i++) {
      const a = rnd() * 6.283, r = Math.sqrt(rnd()) * fr;
      pine(fx + Math.cos(a) * r, fz + Math.sin(a) * r, rr(1.1, 1.7));
    }
    for (let i = 0; i < 6; i++) {
      const a = rnd() * 6.283, r = Math.sqrt(rnd()) * fr;
      add(rnd() < .5 ? 'shrub_01' : 'fern_02', fx + Math.cos(a) * r, fz + Math.sin(a) * r, rr(1.1, 1.8), rnd() * 6.283, false);
    }
    add('dead_tree_trunk_02', fx + rr(-1, 1), fz + rr(-1, 1), rr(.8, 1.1), rnd() * 6.283, true);
  }

  // natural arena edge: a wild forest-and-rock belt just outside the curb
  const AX2 = 26.5, AZ2 = AZ_ARENA;
  for (let i = 0; i < 30; i++) {
    const a = (i / 30) * Math.PI * 2 + rr(-.05, .05);
    const near = Math.sin(a) > .25;             // camera side: keep it low and further out so the near towers stay readable
    const bx = Math.cos(a) * (AX2 + (near ? rr(7, 13) : rr(4, 11))), bz = Math.sin(a) * (AZ2 + (near ? rr(7, 13) : rr(4, 11)));
    const n = near ? 2 : 3 + Math.floor(rnd() * 3);
    for (let j = 0; j < n; j++)
      pine(bx + rr(-3.2, 3.2), bz + rr(-3.2, 3.2), near ? rr(.9, 1.4) : rr(1.3, 2.2), true);
    if (rnd() < .4) add('boulder_01', bx + rr(-3, 3), bz + rr(-3, 3), rr(.9, 1.8), rnd() * 6.283, false);
    if (rnd() < .25) add('dead_tree_trunk_02', bx + rr(-3, 3), bz + rr(-3, 3), rr(.9, 1.3), rnd() * 6.283, false);
  }
  instanced('pine_sapling_small', pineMats, true);
  instanced('pine_sapling_small', pineMatsFar, false);

  bakeAll();
  return { ground, count: MODELS.length };
}
