import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

const MODELS = ['boulder_01', 'rock_moss_set_01', 'dead_tree_trunk_02', 'shrub_01', 'fern_02', 'wooden_barrels_01', 'modular_fort_01', 'pine_sapling_small'];
const BASE = import.meta.env.BASE_URL || './';

let seed = 20261204;
const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
const rr = (a, b) => a + rnd() * (b - a);

const SP = new URLSearchParams(location.search).get('spacing') === 'old' ? 1 : 1.34;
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
  if (Math.abs(x) < 6 && Math.abs(z) < 14.5) return false;            // central corridor
  for (const [tx, tz] of TOWERS) if (Math.hypot(x - tx, z - tz) < 5.2) return false;
  if (waterAt(x, z)) return false;                                    // nothing sits in water
  for (const cx of CROSSINGS) if (Math.abs(x - cx) < CROSS_HW + 1 && Math.abs(z - riverC(cx)) < RIVER_HW + 2) return false;
  for (const [fx, fz, fr] of FORESTS) if (Math.hypot(x - fx, z - fz) < fr + 1.5) return false;
  return true;
}

export async function loadEnv(scene, renderer) {
  const loader = new GLTFLoader();
  const gltfs = {};
  await Promise.all(MODELS.map(async m => {
    try { gltfs[m] = await loader.loadAsync(`${BASE}models/${m}_1k.gltf`); }
    catch (e) { console.warn('env model failed', m, e); }
  }));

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

  const SIZE = { boulder_01: 3.0, rock_moss_set_01: 2.4, dead_tree_trunk_02: 5.0, shrub_01: 1.5, fern_02: 1.1, wooden_barrels_01: 1.7, modular_fort_01: 4.2, pine_sapling_small: 3.0 };
  const bboxCache = {};
  const baseScale = (model) => {
    const g = gltfs[model]; if (!g) return 1;
    if (!bboxCache[model]) { const bb = new THREE.Box3().setFromObject(g.scene); const sz = new THREE.Vector3(); bb.getSize(sz); bboxCache[model] = Math.max(sz.x, sz.y, sz.z) || 1; }
    return (SIZE[model] || 2) / bboxCache[model];
  };
  const add = (model, x, z, s, rotY, shadow) => {
    const g = gltfs[model]; if (!g) return;
    const c = g.scene.clone(true);
    c.position.set(x, 0, z); c.rotation.y = rotY; c.scale.setScalar(baseScale(model) * s);
    c.traverse(o => { if (o.isMesh) { o.castShadow = !!shadow; o.receiveShadow = true; } });
    scene.add(c);
  };

  const place = (model, count, smin, smax, shadow) => {
    let n = 0, guard = 0;
    while (n < count && guard++ < count * 40) {
      const x = rr(-30, 30), z = rr(-20, 20);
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
  const AX = 26.5, AZ = 27.2;
  const seg = (w, d, x, z) => {
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, .55, d), curbMat);
    m.position.set(x, .22, z); m.receiveShadow = true; m.castShadow = true; scene.add(m);
  };
  for (let i = -6; i <= 6; i++) {
    const x = i * (AX / 6.6), z = i * (AZ / 6.6);
    seg(8.2, 1.0, x, -AZ); seg(8.2, 1.0, x, AZ);
    seg(1.0, 8.2, -AX, z); seg(1.0, 8.2, AX, z);
  }
  for (const [px, pz] of [[-AX, -AZ], [AX, -AZ], [-AX, AZ], [AX, AZ], [0, -AZ], [0, AZ], [-AX, 0], [AX, 0]]) {
    const p = new THREE.Mesh(new THREE.CylinderGeometry(.55, .7, 1.5, 6), curbMat);
    p.position.set(px, .75, pz); p.castShadow = true; scene.add(p);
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
  const AX2 = 26.5, AZ2 = 27.2;
  for (let i = 0; i < 30; i++) {
    const a = (i / 30) * Math.PI * 2 + rr(-.05, .05);
    const bx = Math.cos(a) * (AX2 + rr(3.5, 11)), bz = Math.sin(a) * (AZ2 + rr(3.5, 11));
    const n = 3 + Math.floor(rnd() * 4);
    for (let j = 0; j < n; j++)
      pine(bx + rr(-3.2, 3.2), bz + rr(-3.2, 3.2), rr(1.3, 2.3), true);
    if (rnd() < .4) add('boulder_01', bx + rr(-3, 3), bz + rr(-3, 3), rr(.9, 1.8), rnd() * 6.283, false);
    if (rnd() < .25) add('dead_tree_trunk_02', bx + rr(-3, 3), bz + rr(-3, 3), rr(.9, 1.3), rnd() * 6.283, false);
  }
  instanced('pine_sapling_small', pineMats, true);
  instanced('pine_sapling_small', pineMatsFar, false);

  return { ground, count: MODELS.length };
}
