import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { assetURL } from './asseturl.js';

const MODELS = ['boulder_01', 'rock_moss_set_01', 'dead_tree_trunk_02', 'shrub_01', 'fern_02', 'wooden_barrels_01', 'modular_fort_01'];
const BASE = import.meta.env.BASE_URL || './';

let seed = 20261204;
const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
const rr = (a, b) => a + rnd() * (b - a);

const SP = new URLSearchParams(location.search).get('spacing') === 'old' ? 1 : (+new URLSearchParams(location.search).get('spacing') || (innerWidth / innerHeight < .9 ? 2.95 : 1.34));
export const XK = +(new URLSearchParams(location.search).get('xk') || (innerWidth / innerHeight < .9 ? .72 : 1));   // arena width scale (portrait narrower)
const ZK = SP / 2.1;   // scenery that was placed for the 2.1 field is spread along the longer one
const AZ_ARENA = 20 * SP + .4;
const TOWERS = [[-23, 15.5], [23, 15.5], [-23, -15.5], [23, -15.5], [0, 20], [0, -20]].map(([x, z]) => [x * XK, z * SP]);

// ---- terrain: river with fords, lakes, forest ----
export const RIVER_HW = 2.1;                       // deep water half-width
export const riverC = x => 1.8 * Math.sin(x * .09); // gentle meander of the river centreline
export const CROSSINGS = [-23 * XK, 0, 23 * XK];             // stone fords, one per lane
export const CROSS_HW = 2.6;                       // walkable half-width of a ford
export const LAKES = [[-15 * XK, -9 * ZK, 3.6], [15 * XK, 9 * ZK, 3.6]];
export const FORESTS = [[-20 * XK, 12 * ZK, 3.8], [20 * XK, -12 * ZK, 3.8], [-20 * XK, -26 * ZK / 1.4, 3.6], [20 * XK, 26 * ZK / 1.4, 3.6]];  // in-arena clusters: concealment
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


// vertex-clustering decimation: the scans are 30k-400k triangles each and get repeated dozens of times.
// grid sizes tuned in batch 4 (tools/measure-env.mjs): the old grids left rock_moss at 16.5k tris and
// the barrels at 22.7k tris per placement — photogrammetry detail nobody can see at battlefield distance.
// batch 5 fish fix: shrub_01 at GRID 12 collapsed to 2 tris (invisible shrubs) — its foliage
// clusters far more coarsely than the rock scans. GRID 48 measures 494 tris/shrub
// (tools/measure-env.mjs): a readable low-poly bush, ~+33k placed tris over ~67 shrubs.
const GRID = { boulder_01: 15, rock_moss_set_01: 13, dead_tree_trunk_02: 26, shrub_01: 48, fern_02: 11, wooden_barrels_01: 12, modular_fort_01: 20, pine_sapling_small: 8 };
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

// scenery that can be thinned when the device cannot hold the frame rate
export const SCENERY = [];
export const PROPS = [];   // baked dressing meshes, biggest triangle count first
const propQueue = [];      // prop placements queued while the terrain is built; applied when the models arrive
export function setPropBudget(keep) {
  let left = keep;
  for (const m of PROPS) {
    const tri = m.userData.tri || 0;
    if (tri <= left) { m.visible = true; left -= tri; } else m.visible = false;
  }
}
export function setSceneryDensity(k) {
  for (const im of SCENERY) { if (im.userData.trees) continue; im.count = Math.max(0, Math.round((im.userData.full || im.count) * k)); }
}
// the forest is the look of this game: it thins, but it never drops below a readable stand.
// backdrop trees (userData.far: the belt extras and the beyond-arena scatter) are exempt from
// that floor — they may thin far harder, because at their distance only the mass reads.
export function setTreeDensity(k) {
  const kk = Math.max(.8, Math.min(1, k));
  const kf = Math.max(.3, Math.min(1, 2 * k - 1));
  for (const im of SCENERY) {
    if (!im.userData.trees) continue;
    const f = im.userData.far ? kf : kk;
    im.count = Math.max(0, Math.round((im.userData.full || im.count) * f));
  }
}

export async function loadEnv(scene, renderer) {

  // ground
  const tl = new THREE.TextureLoader();
  const [diff, nor, rough] = await Promise.all([
    tl.loadAsync(assetURL('tex/rocky_terrain_02_Diffuse.jpg')).catch(() => null),
    tl.loadAsync(assetURL('tex/rocky_terrain_02_nor_gl.jpg')).catch(() => null),
    tl.loadAsync(assetURL('tex/rocky_terrain_02_Rough.jpg')).catch(() => null),
  ]);
  for (const t of [diff, nor, rough]) if (t) { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(18, 18); t.anisotropy = 4; if (t.colorSpace !== undefined) t.colorSpace = THREE.SRGBColorSpace; }
  const gmat = new THREE.MeshStandardMaterial({
    map: diff || null, normalMap: nor || null, roughnessMap: rough || null,
    color: diff ? 0xc6d69c : 0x7a8a5e, roughness: .95, metalness: 0
  });
  // one continuous ground surface: a worn clearing that grades outward into darker, rougher ground.
  // everything is painted into one map over the whole plane, so there is no patch, seam or rectangle.
  const groundMap = (() => {
    const S = 2048, cv = document.createElement('canvas'); cv.width = cv.height = S;
    const g = cv.getContext('2d');
    const WORLD = 420, w2p = S / WORLD;
    const PX = (x) => (x + WORLD / 2) * w2p, PZ = (z) => (z + WORLD / 2) * w2p;
    if (diff && diff.image) {
      const n = 4, t = S / n;
      for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) g.drawImage(diff.image, i * t, j * t, t, t);
    } else { g.fillStyle = '#7a7a52'; g.fillRect(0, 0, S, S); }
    const grad = g.createRadialGradient(S / 2, S / 2, S * .06, S / 2, S / 2, S * .46);
    grad.addColorStop(0, 'rgba(132,162,84,.92)');
    grad.addColorStop(.45, 'rgba(104,140,70,.88)');
    grad.addColorStop(.75, 'rgba(60,92,50,.92)');
    grad.addColorStop(1, 'rgba(32,48,30,.97)');
    g.globalCompositeOperation = 'multiply';
    g.fillStyle = grad; g.fillRect(0, 0, S, S);
    g.globalCompositeOperation = 'source-over';
    const blob = (x, z, rx, rz, col) => {
      const R = Math.max(rx, rz) * w2p;
      const gr = g.createRadialGradient(PX(x), PZ(z), 0, PX(x), PZ(z), R);
      gr.addColorStop(0, col.replace('ALPHA', .55)); gr.addColorStop(1, col.replace('ALPHA', 0));
      g.fillStyle = gr; g.beginPath(); g.arc(PX(x), PZ(z), R, 0, 6.284); g.fill();
    };
    for (let i = 0; i < 180; i++) {
      const a = rnd() * 6.283, rad = (22 + rnd() * 26) * (rnd() < .5 ? .78 : 1.12);
      blob(Math.cos(a) * rad * .72, Math.sin(a) * rad * 1.5, rr(4, 11), rr(5, 14), 'rgba(62,84,46,ALPHA)');
    }
    for (let i = 0; i < 42; i++) {
      const a = rnd() * 6.283, rad = rnd() * 20;
      blob(Math.cos(a) * rad * .7, Math.sin(a) * rad * 1.6, rr(2.5, 6), rr(3, 8), 'rgba(150,146,98,ALPHA)');
    }
    for (let x = -70; x <= 70; x += .8) {
      const cz = riverC(x);
      for (const side of [-1, 1]) {
        blob(x, cz + side * (RIVER_HW + rr(.4, 2.0)), rr(.8, 1.8), rr(.6, 1.4), 'rgba(186,180,158,ALPHA)');
      }
    }
    for (const cx of CROSSINGS) {
      const wHalf = 2.2;
      const gr = g.createLinearGradient(PX(cx - wHalf), 0, PX(cx + wHalf), 0);
      gr.addColorStop(0, 'rgba(150,132,96,0)'); gr.addColorStop(.18, 'rgba(146,126,90,.34)');
      gr.addColorStop(.38, 'rgba(116,96,64,.62)'); gr.addColorStop(.5, 'rgba(104,84,56,.7)');
      gr.addColorStop(.62, 'rgba(116,96,64,.62)'); gr.addColorStop(.82, 'rgba(146,126,90,.34)'); gr.addColorStop(1, 'rgba(150,132,96,0)');
      g.fillStyle = gr; g.fillRect(PX(cx - wHalf), PZ(-AZ_ARENA - 3), PX(cx + wHalf) - PX(cx - wHalf), PZ(AZ_ARENA + 3) - PZ(-AZ_ARENA - 3));
      for (const rut of [-1.05, 1.05]) {
        const rg = g.createLinearGradient(PX(cx + rut - .45), 0, PX(cx + rut + .45), 0);
        rg.addColorStop(0, 'rgba(74,58,38,0)'); rg.addColorStop(.5, 'rgba(74,58,38,.5)'); rg.addColorStop(1, 'rgba(74,58,38,0)');
        g.fillStyle = rg; g.fillRect(PX(cx + rut - .45), PZ(-AZ_ARENA - 3), PX(cx + rut + .45) - PX(cx + rut - .45), PZ(AZ_ARENA + 3) - PZ(-AZ_ARENA - 3));
      }
      for (let i = 0; i < 320; i++) {
        const x = cx + rr(-wHalf * 1.25, wHalf * 1.25), z = rr(-AZ_ARENA - 2, AZ_ARENA + 2);
        blob(x, z, rr(.25, 1.1), rr(.2, .9), rnd() < .55 ? 'rgba(88,70,46,ALPHA)' : 'rgba(160,142,104,ALPHA)');
      }
    }
    for (const cx of CROSSINGS) blob(cx, riverC(cx), 6, 4.5, 'rgba(112,90,60,ALPHA)');
    blob(0, 0, 10, 8, 'rgba(120,98,66,ALPHA)');
    const t = new THREE.CanvasTexture(cv);
    t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; t.needsUpdate = true;
    return t;
  })();
  gmat.map = groundMap; gmat.color.set(0xffffff); gmat.needsUpdate = true;
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(420, 420, 1, 1), gmat);
  ground.rotation.x = -Math.PI / 2; ground.receiveShadow = true; scene.add(ground);

  // ground cover: grass tufts and small stones, instanced, kept off the lane centres
  {
    const parts = [];
    for (let i = 0; i < 3; i++) {
      const g2 = new THREE.ConeGeometry(.085, .32, 3).toNonIndexed();
      g2.translate(0, .16, 0); g2.rotateZ((i - 1) * .38); g2.rotateY(i * 2.1);
      parts.push(g2);
    }
    const tuftG = mergeGeometries(parts, false);
    const tuftM = new THREE.MeshStandardMaterial({ color: 0x7d8f4a, roughness: 1, flatShading: true });
    const T = [], S2 = [], stG = new THREE.IcosahedronGeometry(.16, 0);
    const stM = new THREE.MeshStandardMaterial({ color: 0x9d9482, roughness: 1, flatShading: true });
    const spot = () => { for (let k = 0; k < 40; k++) { const x = rr(-28, 28), z = rr(-AZ_ARENA + 2, AZ_ARENA - 2); let laneD = 99; for (const cx of CROSSINGS) laneD = Math.min(laneD, Math.abs(x - cx)); if (laneD < 2.6 || waterAt(x, z)) continue; let towerD = 99; for (const [tx, tz] of TOWERS) towerD = Math.min(towerD, Math.hypot(x - tx, z - tz)); if (towerD < 4.4) continue; return [x, z]; } return null; };
    for (let i = 0; i < 300; i++) { const s2 = spot(); if (!s2) continue; const k = rr(.55, 1.35); T.push(new THREE.Matrix4().compose(new THREE.Vector3(s2[0], 0, s2[1]), new THREE.Quaternion().setFromEuler(new THREE.Euler(0, rnd() * 6.283, 0)), new THREE.Vector3(k, rr(.7, 1.5), k))); }
    for (let i = 0; i < 150; i++) { const s2 = spot(); if (!s2) continue; const k = rr(.35, 1.1); S2.push(new THREE.Matrix4().compose(new THREE.Vector3(s2[0], .04, s2[1]), new THREE.Quaternion().setFromEuler(new THREE.Euler(rnd(), rnd() * 6.283, rnd())), new THREE.Vector3(k, k * .7, k))); }
    for (const [gm, mt, L, sh] of [[tuftG, tuftM, T, false], [stG, stM, S2, false]]) {
      if (!L.length) continue;
      const im = new THREE.InstancedMesh(gm, mt, L.length);
      L.forEach((m, i) => im.setMatrixAt(i, m)); im.castShadow = sh; im.receiveShadow = true; scene.add(im);
      im.userData.full = im.count; SCENERY.push(im);
    }
  }
  {
    const moundG = new THREE.SphereGeometry(1, 10, 6), mounds = [];
    for (let i = 0; i < 16; i++) {
      const x = rr(-24 * XK, 24 * XK), z = rr(-AZ_ARENA * .85, AZ_ARENA * .85);
      if (waterAt(x, z)) continue;
      let laneD = 99; for (const cx of CROSSINGS) laneD = Math.min(laneD, Math.abs(x - cx));
      if (laneD < 4.2) continue;
      let towerD = 99; for (const [tx, tz] of TOWERS) towerD = Math.min(towerD, Math.hypot(x - tx, z - tz));
      if (towerD < 6) continue;
      mounds.push(new THREE.Matrix4().compose(new THREE.Vector3(x, -.14, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(0, rnd() * 6.283, 0)), new THREE.Vector3(rr(1.6, 3.4), rr(.10, .22), rr(1.6, 3.4))));
    }
    const mm2 = new THREE.MeshStandardMaterial({ color: 0x8d9a5f, roughness: 1 });
    const im = new THREE.InstancedMesh(moundG, mm2, mounds.length);
    mounds.forEach((m, i) => im.setMatrixAt(i, m));
    im.receiveShadow = true; scene.add(im);
  }

  // dress the towers in the same stone
  // towers keep their plain stone material: the ground texture turned them olive
  scene.background = new THREE.Color(0xa9bdd2);

  // sky dome
  const sky = new THREE.Mesh(new THREE.SphereGeometry(150, 24, 16), new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false,
    uniforms: { top: { value: new THREE.Color(0x6f93bb) }, bot: { value: new THREE.Color(0xa9bdd2) } },
    vertexShader: 'varying float h; void main(){ h = normalize(position).y; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
    fragmentShader: 'uniform vec3 top; uniform vec3 bot; varying float h; void main(){ gl_FragColor = vec4(mix(bot, top, clamp(h*1.35+0.18,0.0,1.0)), 1.0); }'
  }));
  scene.add(sky);

  // arena boundary: a low ruined curb so the map edge is visible and the towers sit on it
  const curbMat = new THREE.MeshStandardMaterial({ color: 0x8d867a, roughness: 1 });
  const AX = 26.5 * XK, AZ = AZ_ARENA;
  // no painted curb: the arena is delimited by the ground itself, a lighter trodden-earth field with a soft darker rim
  {
    const cw = 256, ch = 512, cv = document.createElement('canvas'); cv.width = cw; cv.height = ch;
    const g = cv.getContext('2d');
    g.fillStyle = 'rgba(0,0,0,0)'; g.clearRect(0, 0, cw, ch);
    g.filter = 'blur(7px)';
    g.fillStyle = 'rgba(30,26,16,.7)'; g.fillRect(6, 6, cw - 12, ch - 12);
    g.globalCompositeOperation = 'destination-out'; g.fillStyle = '#000'; g.fillRect(20, 20, cw - 40, ch - 40);
    g.globalCompositeOperation = 'source-over'; g.fillStyle = 'rgba(214,200,140,.3)'; g.fillRect(20, 20, cw - 40, ch - 40);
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
  const ribbon = (wHalf, y, mat, colorFn, hFn) => {
    const g = new THREE.PlaneGeometry(72, wHalf * 2, 72, 8);
    g.rotateX(-Math.PI / 2);
    const p = g.attributes.position, col = new Float32Array(p.count * 3), cc = new THREE.Color();
    for (let i = 0; i < p.count; i++) { const zc = p.getZ(i); p.setZ(i, zc + riverC(p.getX(i))); if (hFn) p.setY(i, hFn(Math.abs(zc) / wHalf)); if (colorFn) { colorFn(cc, Math.abs(zc) / wHalf); col.set([cc.r, cc.g, cc.b], i * 3); } }
    if (colorFn) g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    g.computeVertexNormals();
    const m = new THREE.Mesh(g, mat); m.position.y = y; m.receiveShadow = true; scene.add(m); return m;
  };
  const sandMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1 });
  const deepMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .12, metalness: .25, transparent: true, opacity: .98 });
  const bankH = t => t < .74 ? 0 : .22 * Math.sin(Math.PI * Math.min(1, (t - .74) / .26) * .85);
  ribbon(RIVER_HW + 2.0, .02, sandMat, (c, t) => { c.set(0x8a7c58).lerp(new THREE.Color(0x6a6444), Math.min(1, Math.max(0, (t - .72) / .28))); if (t < .8) c.lerp(new THREE.Color(0xb4a06e), .5); }, bankH);   // thin sand fringe and a low earth lip
  ribbon(RIVER_HW + .5, .06, deepMat, (c, t) => { c.set(0x0e3c58).lerp(new THREE.Color(0x2c7a90), Math.pow(t, 3)); });   // one continuous band, darkest on the centre line
  // pebbles, rocks and reeds along both banks
  const pebG = new THREE.IcosahedronGeometry(.18, 0), rockG = new THREE.IcosahedronGeometry(.5, 1), reedG = new THREE.ConeGeometry(.05, 1.1, 4);
  const pebM = new THREE.MeshStandardMaterial({ color: 0xb4ab98, roughness: 1, flatShading: true }), rockM = new THREE.MeshStandardMaterial({ color: 0x7d786c, roughness: 1, flatShading: true }), reedM = new THREE.MeshStandardMaterial({ color: 0x7c9a3c, roughness: .9, side: THREE.DoubleSide });
  const pebs = [], rocks = [], reeds = [];
  const inFord = x => CROSSINGS.some(cx => Math.abs(x - cx) < CROSS_HW + .8);
  const mm = (x, y, z, sx, sy, sz, ry) => new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(0, ry, 0)), new THREE.Vector3(sx, sy, sz));
  for (let i = 0; i < 260; i++) {
    const x = rr(-30, 30), side = rnd() < .5 ? -1 : 1, off = RIVER_HW + rr(.5, 1.7);
    if (inFord(x)) continue;
    const z = riverC(x) + side * off;
    pebs.push(mm(x, .1, z, rr(.6, 1.6), rr(.5, 1), rr(.6, 1.6), rnd() * 6));
    if (i % 9 === 0) rocks.push(mm(x, .2, riverC(x) + side * (RIVER_HW + rr(1.0, 2.0)), rr(.7, 1.5), rr(.5, 1.0), rr(.7, 1.5), rnd() * 6));
    if (i % 4 === 0) for (let k = 0; k < 4; k++) reeds.push(mm(x + rr(-.3, .3), .5, riverC(x) + side * (RIVER_HW + rr(.5, 1.3)) + rr(-.3, .3), 1, rr(.7, 1.6), 1, rnd() * 6));
  }
  for (const [g, mt, L, sh] of [[pebG, pebM, pebs, false], [rockG, rockM, rocks, true], [reedG, reedM, reeds, false]]) {
    const im = new THREE.InstancedMesh(g, mt, L.length); L.forEach((m, i) => im.setMatrixAt(i, m)); im.castShadow = sh; im.receiveShadow = true; scene.add(im);
    im.userData.full = im.count; SCENERY.push(im);
  }
  // fords: a short run of flat stones, the water visibly continuing on both sides
  const flat = [], stoneG = new THREE.CylinderGeometry(.55, .6, .16, 7);
  const stoneM2 = new THREE.MeshStandardMaterial({ color: 0x8d887c, roughness: 1, flatShading: true });
  for (const cx of CROSSINGS) {
    for (let i = 0; i < 22; i++) {
      const xx = cx + rr(-CROSS_HW, CROSS_HW) * .9, zz = riverC(xx) + rr(-(RIVER_HW + 1.1), RIVER_HW + 1.1);
      flat.push(mm(xx, .07, zz, rr(.8, 1.5), 1, rr(.8, 1.5), rnd() * 6));
    }
  }
  { const im = new THREE.InstancedMesh(stoneG, stoneM2, flat.length); flat.forEach((m, i) => im.setMatrixAt(i, m)); im.receiveShadow = true; im.castShadow = false; scene.add(im); }   // flat stones at water level: a cast shadow nobody can see

  // trees: five original species. A visible tapered trunk with a root flare, foliage built from several
  // irregular blobs at different heights, and a bare species for dead timber. Nothing is placed in a lane.
  let ts = 4242; const trnd = () => (ts = (ts * 1664525 + 1013904223) >>> 0) / 4294967296;
  const paint = (g, c, jit = .08) => { const n = g.attributes.position.count, a = new Float32Array(n * 3); const col = new THREE.Color(c); for (let i = 0; i < n; i++) { const k = 1 + (trnd() - .5) * jit * 2; a[i*3] = col.r * k; a[i*3+1] = col.g * k; a[i*3+2] = col.b * k; } g.setAttribute('color', new THREE.BufferAttribute(a, 3)); return g; };
  const blob = (r, x, y, z, c, sy = 1) => {
    const g = new THREE.IcosahedronGeometry(r, 0).toNonIndexed(); const p = g.attributes.position;
    for (let i = 0; i < p.count; i += 3) { const j = 1 + (trnd() - .5) * .5; for (let k = 0; k < 3; k++) p.setXYZ(i + k, p.getX(i + k) * j, p.getY(i + k) * j * sy, p.getZ(i + k) * j); }
    g.translate(x, y, z); g.computeVertexNormals(); return paint(g, c, .12);
  };
  // two tapering segments with a flare at the base, so the trunk reads as wood and not as a cone
  const trunk = (r, h, lean = 0, c = 0x4a3524) => {
    const flare = new THREE.CylinderGeometry(r * .95, r * 1.5, h * .18, 6).toNonIndexed(); flare.translate(0, h * .09, 0);
    const upper = new THREE.CylinderGeometry(r * .45, r * .95, h * .84, 6).toNonIndexed(); upper.translate(r * lean * .3, h * .56, 0);
    return [paint(flare, c, .05), paint(upper, c, .05)];
  };
  const branch = (len, rad, ang, tilt, y, c) => {
    const g = new THREE.CylinderGeometry(rad * .3, rad, len, 5).toNonIndexed();
    g.translate(0, len / 2, 0); g.rotateZ(tilt); g.rotateY(ang); g.translate(0, y, 0);
    return paint(g, c, .06);
  };
  const SPECIES = {
    oak: () => { const o = trunk(.27, 2.5, .05);
      o.push(blob(1.1, 0, 3.35, 0, 0x2f6a2c, .82), blob(.92, .88, 2.95, .34, 0x3b7633, .78), blob(.88, -.82, 3.05, -.38, 0x28582a, .82),
              blob(.78, .16, 4.1, .18, 0x44803a, .78), blob(.68, -.52, 3.75, .55, 0x356e30, .72), blob(.6, .55, 3.85, -.5, 0x3d7536, .7));
      return o; },
    fir: () => { const o = trunk(.21, 2.1, 0, 0x40301f);
      o.push(blob(.88, 0, 2.35, 0, 0x24472b, .72), blob(.74, .06, 3.15, .05, 0x2b5733, .78), blob(.6, -.04, 3.95, -.03, 0x336b3c, .82),
              blob(.44, .03, 4.7, 0, 0x3b7a44, .9), blob(.27, 0, 5.4, 0, 0x437f4a, 1.05));
      return o; },
    birch: () => { const o = trunk(.14, 3.1, -.04, 0xd6cfbb);
      o.push(blob(.72, .18, 3.55, 0, 0x6f9a3a, .8), blob(.58, -.44, 3.05, .2, 0x64893a, .78), blob(.52, .5, 2.95, -.18, 0x7aa042, .78),
              blob(.42, .06, 4.15, .1, 0x82a84a, .86), blob(.3, -.2, 4.6, -.3, 0x8cb152, .9));
      return o; },
    dead: () => { const o = trunk(.19, 2.8, .04, 0x6b5a46);
      o.push(branch(1.6, .1, .4, .82, 2.0, 0x6b5a46), branch(1.3, .09, 2.5, -1.0, 2.4, 0x6b5a46), branch(.95, .07, 4.2, .55, 2.9, 0x6b5a46), branch(.7, .06, 5.4, -.75, 3.2, 0x6b5a46));
      return o; },
    bush: () => [blob(.62, 0, .42, 0, 0x4a7a38, .8), blob(.48, .48, .33, .2, 0x3f6e32, .78), blob(.44, -.44, .3, -.2, 0x56853f, .78), blob(.34, .1, .66, .3, 0x5d8c44, .8)],
  };
  const treeMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .95, flatShading: true });
  const geos = {}, treeMats = {}, treeMatsFar = {};
  for (const k in SPECIES) { geos[k] = mergeGeometries(SPECIES[k]().map(g => g.index ? g.toNonIndexed() : g), false); treeMats[k] = []; treeMatsFar[k] = []; }
  // a lane is sacred: no trunk or crown inside a lane corridor or on a tower pad
  const RX = 29 * XK, RZ = AZ_ARENA + 3;
  const clearK = (a) => 1 + .2 * Math.sin(a * 3 + 1.1) + .13 * Math.sin(a * 7 + 2.3) + .07 * Math.sin(a * 11 + .4);
  const clearDist = (x, z) => { const a = Math.atan2(z / RZ, x / RX); return Math.hypot(x / RX, z / RZ) / clearK(a); };
  const laneClear = (x, z) => {
    for (const cx of CROSSINGS) if (Math.abs(x - cx) < 5.0) return false;
    for (const [tx, tz] of TOWERS) if (Math.hypot(x - tx, z - tz) < 6.2) return false;
    if (waterAt(x, z)) return false;
    return true;
  };
  const TREE_SCALE = .58;   // half size, many more of them: canopy mass instead of chunky props
  const farGeo = mergeGeometries([...trunk(.17, 1.7, .03, 0x3a2c1e), blob(.85, 0, 2.2, 0, 0x2a4a28, .9)], false);
  geos.far = farGeo; treeMats.far = []; treeMatsFar.far = [];
  const pine = (x, z, s, far, forceKind, y = 0) => {
    const r = trnd();
    const kind = forceKind || (r < .32 ? 'oak' : r < .6 ? 'fir' : r < .74 ? 'birch' : r < .82 ? 'dead' : 'bush');
    const farOnly = forceKind === 'far';
    const hk = Math.pow(trnd(), 2.4);                      // mostly short and mid, a few emergents
    const sc = s * TREE_SCALE * (.55 + hk * 1.5 + trnd() * .3);
    const q = new THREE.Quaternion().setFromEuler(new THREE.Euler((trnd() - .5) * .08, trnd() * 6.283, (trnd() - .5) * .08));
    const m = new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), q, new THREE.Vector3(sc * (.88 + trnd() * .24), sc * (.82 + trnd() * .5), sc * (.88 + trnd() * .24)));
    (far ? treeMatsFar : treeMats)[kind].push(m);
    if (!farOnly && kind !== 'bush' && trnd() < .5) {                    // understory: growth at the base, not bare ground
      const a2 = trnd() * 6.283, r2 = sc * (.5 + trnd() * 1.1);
      pine(x + Math.cos(a2) * r2, z + Math.sin(a2) * r2, s * .42, far, 'bush', y);
    }
  };
  const instanced = (_model, mats, shadow, far = false) => {
    const cc = new THREE.Color();
    for (const k in geos) {
      const L = mats[k]; if (!L.length) continue;
      const im = new THREE.InstancedMesh(geos[k], treeMat, L.length);
      L.forEach((m, i) => { im.setMatrixAt(i, m); const v = .86 + trnd() * .28; im.setColorAt(i, cc.setRGB(v, v * (.98 + trnd() * .06), v * .96)); });
      im.instanceMatrix.needsUpdate = true; if (im.instanceColor) im.instanceColor.needsUpdate = true;
      im.castShadow = shadow; im.receiveShadow = true; scene.add(im);
      im.userData.full = im.count; im.userData.trees = true; im.userData.far = far; SCENERY.push(im);
    }
  };
  const pineMats = treeMats, pineMatsFar = treeMatsFar;

  // groves: deliberate clusters, each with a few outliers, instead of an even sprinkle
  const groves = FORESTS.map(([x, z, r]) => [x, z, r]);
  for (let i = 0; i < 8; i++) {
    for (let k = 0; k < 40; k++) {
      const gx = rr(-25 * XK, 25 * XK), gz = rr(-AZ_ARENA * .78, AZ_ARENA * .78);
      if (!laneClear(gx, gz) || Math.abs(gx) < 9) continue;
      groves.push([gx, gz, rr(2.8, 4.6)]); break;
    }
  }
  for (const [gx, gz, gr] of groves) {
    const n = 14 + Math.floor(rnd() * 8);
    for (let i = 0; i < n; i++) {
      const a = rnd() * 6.283, r = Math.sqrt(rnd()) * gr;
      const x = gx + Math.cos(a) * r, z = gz + Math.sin(a) * r;
      if (!laneClear(x, z)) continue;
      pine(x, z, rr(.85, 1.5));
    }
    for (let i = 0; i < 7; i++) {
      const a = rnd() * 6.283, r = gr + rr(1.2, 7.5);
      const x = gx + Math.cos(a) * r, z = gz + Math.sin(a) * r;
      if (!laneClear(x, z)) continue;
      pine(x, z, rr(.55, .95));
    }
    for (let i = 0; i < 4; i++) {
      const a = rnd() * 6.283, r = Math.sqrt(rnd()) * gr;
      propQueue.push([rnd() < .5 ? 'shrub_01' : 'fern_02', gx + Math.cos(a) * r, gz + Math.sin(a) * r, rr(1.1, 1.8), rnd() * 6.283, false]);
    }
    propQueue.push(['dead_tree_trunk_02', gx + rr(-1, 1), gz + rr(-1, 1), rr(.8, 1.1), rnd() * 6.283, true]);
  }

  // a broken line of trees along both river banks, skipping the fords
  for (let x = -30; x <= 30; x += 1.7) {
    if (CROSSINGS.some(cx => Math.abs(x - cx) < 6.5)) continue;
    for (const side of [-1, 1]) {
      if (rnd() < .18) continue;
      const z = riverC(x) + side * (RIVER_HW + rr(2.0, 6.0));
      if (!laneClear(x, z)) continue;
      pine(x + rr(-.9, .9), z, rr(.7, 1.3));
    }
  }

  // the belt around the arena edge: a line with depth behind it, not a scatter
  const AX2 = 26.5 * XK, AZ2 = AZ_ARENA;
  for (let i = 0; i < 150; i++) {
    const a = (i / 150) * Math.PI * 2 + rr(-.02, .02);
    const near = Math.sin(a) > .25;             // camera side: keep it low and further out so the near towers stay readable
    const out = near ? rr(6, 12) : rr(3, 9);
    const bx = Math.cos(a) * (AX2 + out), bz = Math.sin(a) * (AZ2 + out);
    pine(bx, bz, near ? rr(.9, 1.4) : rr(1.1, 1.9), true);
    // the two depth rows behind the belt line are backdrop only: thinned in batch 4,
    // the belt line itself (the pine above) is untouched
    if (rnd() < .65) pine(bx + rr(-4, 4), bz + rr(-4, 4), rr(.7, 1.4), true);
    if (rnd() < .35) pine(bx + rr(-5, 5), bz + rr(-5, 5), rr(.6, 1.2), true);
    // feather the edge: density falls off gradually into the field over ten to fifteen metres
    for (let k = 0; k < 4; k++) {
      if (rnd() < .45) continue;
      const inset = rr(1, 15);
      const fx = Math.cos(a) * (AX2 + out - inset), fz = Math.sin(a) * (AZ2 + out - inset);
      if (Math.abs(fx) > AX2 - 1 && Math.abs(fz) > AZ2 - 1) continue;
      if (!laneClear(fx, fz)) continue;
      if (Math.abs(fx) < AX2 * .92 && Math.abs(fz) < AZ2 * .92) continue;
      pine(fx + rr(-2, 2), fz + rr(-2, 2), rr(.6, 1.2));
    }
    if (rnd() < .12) propQueue.push(['boulder_01', bx + rr(-4, 4), bz + rr(-4, 4), rr(.9, 1.6), rnd() * 6.283, false]);
  }

  // beyond-arena backdrop scatter: pure silhouette mass at distance, so batch 4 cuts the
  // attempt count and steepens the falloff — the arena frame itself is placed elsewhere
  for (let i = 0; i < 2000; i++) {
    const a = rnd() * 6.283, r = 1 + Math.pow(rnd(), .72) * 2.4;
    const x = Math.cos(a) * RX * r, z = Math.sin(a) * RZ * r;
    if (Math.abs(x) > 180 || Math.abs(z) > 180) continue;
    const d = clearDist(x, z);
    if (d < 1) continue;
    if (rnd() > Math.max(.04, 1.12 - d * .55)) continue;
    pine(x, z, rr(.75, 1.6) * (1 - Math.min(.45, (d - 1) * .22)), true, 'far');
  }
  for (let i = 0; i < 120; i++) {
    const a = rnd() * 6.283, d = .82 + rnd() * .22;
    const x = Math.cos(a) * RX * d * clearK(a), z = Math.sin(a) * RZ * d * clearK(a);
    if (!laneClear(x, z)) continue;
    pine(x, z, rr(.7, 1.3), clearDist(x, z) > 1);
  }

  // the trees were generated into matrices but never instanced: without these two calls the
  // whole forest is built and thrown away, which is why the field looked bare
  instanced(null, pineMats, true);
  instanced(null, pineMatsFar, false, true);
  return { ground, count: MODELS.length };
}

// scenery props are heavy (14 MB of buffers). they load after the game is playable, so the
// opening screen and the first match never wait on them.
export async function loadProps(scene) {
  const loader = new GLTFLoader();
  const gltfs = {};
  await Promise.all(MODELS.map(async m => {
    try { gltfs[m] = await loader.loadAsync(assetURL(`models/${m}_1k.gltf`)); }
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
  const SIZE = { boulder_01: 3.0, rock_moss_set_01: 2.4, dead_tree_trunk_02: 5.0, shrub_01: 1.5, fern_02: 1.1, wooden_barrels_01: 1.7, modular_fort_01: 4.2 };
  const bboxCache = {};
  const baseScale = (model) => {
    const g = gltfs[model]; if (!g) return 1;
    if (!bboxCache[model]) { const bb = new THREE.Box3().setFromObject(g.scene); const sz = new THREE.Vector3(); bb.getSize(sz); bboxCache[model] = Math.max(sz.x, sz.y, sz.z) || 1; }
    return (SIZE[model] || 2) / bboxCache[model];
  };
  // static dressing is baked per material into a few big meshes: one draw call each instead of one per mesh
  const baked = new Map();   // material -> geometries
  const bakedShadow = new Map();   // material -> any placement asked for a shadow (the flag add() always received but bakeAll used to drop)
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
      if (shadow) bakedShadow.set(o.material, true);
    });
  };
  const bakeAll = () => {
    for (const [mat, list] of baked) {
      const merged = mergeGeometries(list, false); if (!merged) continue;
      // foliage dressing (shrubs/ferns, placed with shadow=false) no longer pays shadow-pass cost;
      // rocks, trunks, barrels and the fort keep casting, as their placements asked
      const m = new THREE.Mesh(merged, mat); m.castShadow = !!bakedShadow.get(mat); m.receiveShadow = true; scene.add(m);
      m.userData.tri = (merged.index ? merged.index.count : merged.attributes.position.count) / 3;
      PROPS.push(m);
    }
    PROPS.sort((a, b) => b.userData.tri - a.userData.tri);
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


  for (const q of propQueue) add(q[0], q[1], q[2], q[3], q[4], q[5]);
  bakeAll();
  return PROPS.length;
}
