import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

const MODELS = ['boulder_01', 'rock_moss_set_01', 'dead_tree_trunk_02', 'shrub_01', 'fern_02', 'wooden_barrels_01', 'modular_fort_01'];
const BASE = import.meta.env.BASE_URL || './';

let seed = 20261204;
const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
const rr = (a, b) => a + rnd() * (b - a);

const SP = new URLSearchParams(location.search).get('spacing') === 'old' ? 1 : 1.34;
const TOWERS = [[-23, 15.5], [23, 15.5], [-23, -15.5], [23, -15.5], [0, 20], [0, -20]].map(([x, z]) => [x, z * SP]);

function clearOf(x, z) {
  if (Math.abs(x) < 6 && Math.abs(z) < 14.5) return false;            // central corridor
  for (const [tx, tz] of TOWERS) if (Math.hypot(x - tx, z - tz) < 5.2) return false;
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

  const SIZE = { boulder_01: 3.0, rock_moss_set_01: 2.4, dead_tree_trunk_02: 5.0, shrub_01: 1.5, fern_02: 1.1, wooden_barrels_01: 1.7, modular_fort_01: 4.2 };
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
  const BRUSH = [[13, -0.5, 4.6], [-5, 10.5, 3.4], [5, -10.5, 3.4], [-14, 11, 3.0], [14, -11, 3.0]];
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

  // lake in the corner, matching the design record
  const lake = new THREE.Mesh(new THREE.CircleGeometry(3.6, 40), new THREE.MeshStandardMaterial({ color: 0x3f5f6e, roughness: .18, metalness: .35, transparent: true, opacity: .92 }));
  lake.rotation.x = -Math.PI / 2; lake.position.set(-13, .05, 0); scene.add(lake);
  const bank = new THREE.Mesh(new THREE.RingGeometry(3.5, 4.3, 40), new THREE.MeshStandardMaterial({ color: 0x6b6350, roughness: 1 }));
  bank.rotation.x = -Math.PI / 2; bank.position.set(-13, .04, 0); scene.add(bank);

  return { ground, count: MODELS.length };
}
