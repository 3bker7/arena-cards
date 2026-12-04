// Measure the environment's real triangle budget without a browser.
//
//   node tools/measure-env.mjs
//
// Part 1 runs the actual loadEnv() from src/env.js in node (DOM stubs, portrait
// phone config 390x844 -> SP=2.95, XK=0.72, the config HANDOFF's numbers came
// from) and sums triangles over the built scene: geometry tris x instance
// count for every mesh. These numbers are exact for the code as written.
//
// Part 2 measures the GLTF props that loadProps() bakes: raw triangle counts
// read straight from the .gltf/.bin accessors, post-decimation counts from a
// faithful port of env.js simplify(), multiplied by the placement counts in
// loadProps (place() constants are exact; brush-patch split and propQueue /
// belt-boulder expectations are labelled where they are probabilistic).
//
// Part 3 lists public/models file weights.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const fmt = n => Math.round(n).toLocaleString('en-US');

// ---------- DOM stubs (must exist before env.js is imported) ----------
const gradient = { addColorStop() {} };
function makeCtx() {
  return {
    fillStyle: '', globalCompositeOperation: 'source-over', filter: '',
    drawImage() {}, fillRect() {}, clearRect() {}, beginPath() {}, arc() {}, fill() {},
    createRadialGradient: () => gradient, createLinearGradient: () => gradient,
  };
}
const makeCanvas = () => ({ width: 0, height: 0, getContext: () => makeCtx() });
globalThis.window = globalThis;
globalThis.innerWidth = 390; globalThis.innerHeight = 844;
globalThis.location = { search: '' };
globalThis.document = {
  createElement: tag => (tag === 'canvas' ? makeCanvas() : {}),
  createElementNS: () => ({
    _err: null,
    addEventListener(t, fn) { if (t === 'error') this._err = fn; },
    removeEventListener() {},
    set src(_v) { if (this._err) queueMicrotask(() => this._err(new Event('error'))); },
  }),
};

// env.js reads import.meta.env.BASE_URL unguarded; patch a throwaway copy.
const srcDir = path.join(ROOT, 'src');
const tmpFile = path.join(srcDir, '.measure-copy.mjs');
fs.writeFileSync(tmpFile, fs.readFileSync(path.join(srcDir, 'env.js'), 'utf8')
  .replaceAll('import.meta.env.BASE_URL', 'undefined'));

let loadEnv, SCENERY;
try {
  ({ loadEnv, SCENERY } = await import(tmpFile));
} finally {
  fs.unlinkSync(tmpFile);
}

const THREE = await import('three');
const scene = new THREE.Scene();
await loadEnv(scene, null);

// ---------- Part 1: loadEnv scene ----------
const geoTris = g => (g.index ? g.index.count : g.attributes.position.count) / 3;
const rows = [];
let envTris = 0, envCalls = 0, shadowCasters = 0;
scene.traverse(o => {
  if (!o.isMesh) return;
  const per = geoTris(o.geometry);
  const n = o.isInstancedMesh ? o.count : 1;
  const total = per * n;
  envTris += total; envCalls += 1; if (o.castShadow) shadowCasters += 1;
  let kind = 'mesh';
  if (o.isInstancedMesh) kind = SCENERY.includes(o) ? (o.userData.trees ? 'trees(instanced)' : 'scatter(instanced)') : 'instanced';
  rows.push({ kind, per, n, total, castShadow: !!o.castShadow });
});
rows.sort((a, b) => b.total - a.total);
console.log('\n== Part 1: loadEnv() scene (portrait phone config, full quality) ==');
console.log('kind                 tris/inst   count      total  castShadow');
for (const r of rows) console.log(`${r.kind.padEnd(20)} ${fmt(r.per).padStart(9)} ${String(r.n).padStart(7)} ${fmt(r.total).padStart(10)}  ${r.castShadow}`);
console.log(`loadEnv total: ${fmt(envTris)} tris, ${envCalls} draw calls (${shadowCasters} cast into the shadow map)`);

// ---------- Part 2: GLTF props (raw -> simplified -> placed) ----------
// GRID is parsed out of src/env.js so this script always measures the code
// as written, before or after tuning.
const GRID = Object.fromEntries([...fs.readFileSync(path.join(srcDir, 'env.js'), 'utf8')
  .match(/const GRID = \{([^}]*)\}/)[1].matchAll(/(\w+): (\d+)/g)].map(m => [m[1], +m[2]]));
const MODELS = Object.keys(GRID);
const COMP = { 5121: [Uint8Array, 1], 5123: [Uint16Array, 2], 5125: [Uint32Array, 4], 5126: [Float32Array, 4] };
const TYPE_N = { SCALAR: 1, VEC2: 2, VEC3: 3 };

function readAccessor(gltf, bin, ai) {
  const a = gltf.accessors[ai], bv = gltf.bufferViews[a.bufferView];
  const [Arr, size] = COMP[a.componentType];
  const n = TYPE_N[a.type], stride = bv.byteStride || size * n;
  const base = (bv.byteOffset || 0) + (a.byteOffset || 0);
  const out = new Arr(a.count * n);
  for (let i = 0; i < a.count; i++) {
    const src = new Arr(bin.buffer, bin.byteOffset + base + i * stride, n);
    out.set(src, i * n);
  }
  return out;
}

// faithful port of env.js simplify(): returns output triangle count only
// (uv averaging in the original cannot change the count).
function simplifyCount(pos, idx, N) {
  const n = pos.length / 3;
  if (n < 300) return idx ? idx.length / 3 : n / 3;
  let mnx = 1e9, mny = 1e9, mnz = 1e9, mxx = -1e9, mxy = -1e9, mxz = -1e9;
  for (let i = 0; i < n; i++) {
    mnx = Math.min(mnx, pos[i * 3]); mxx = Math.max(mxx, pos[i * 3]);
    mny = Math.min(mny, pos[i * 3 + 1]); mxy = Math.max(mxy, pos[i * 3 + 1]);
    mnz = Math.min(mnz, pos[i * 3 + 2]); mxz = Math.max(mxz, pos[i * 3 + 2]);
  }
  const cell = Math.max(mxx - mnx, mxy - mny, mxz - mnz) / N;
  const map = new Map(), remap = new Int32Array(n);
  for (let i = 0; i < n; i++) {
    const key = Math.floor((pos[i * 3] - mnx) / cell) + ',' + Math.floor((pos[i * 3 + 1] - mny) / cell) + ',' + Math.floor((pos[i * 3 + 2] - mnz) / cell);
    let j = map.get(key);
    if (j === undefined) { j = map.size; map.set(key, j); }
    remap[i] = j;
  }
  let out = 0;
  const tri = idx ? idx.length : n;
  for (let t = 0; t < tri; t += 3) {
    const a = remap[idx ? idx[t] : t], b = remap[idx ? idx[t + 1] : t + 1], c = remap[idx ? idx[t + 2] : t + 2];
    if (a !== b && b !== c && a !== c) out++;
  }
  return out;
}

function measureAsset(name) {
  const dir = path.join(ROOT, 'public', 'models');
  const gltf = JSON.parse(fs.readFileSync(path.join(dir, `${name}_1k.gltf`), 'utf8'));
  const bin = fs.readFileSync(path.join(dir, gltf.buffers[0].uri));
  let raw = 0, simp = 0;
  for (const mesh of gltf.meshes) for (const prim of mesh.primitives) {
    const pos = readAccessor(gltf, bin, prim.attributes.POSITION);
    const idx = prim.indices !== undefined ? readAccessor(gltf, bin, prim.indices) : null;
    raw += idx ? idx.length / 3 : pos.length / 9;
    simp += simplifyCount(pos, idx, GRID[name]);
  }
  return { raw, simp };
}

// placement counts from loadProps(): place() constants are exact; brush =
// 5 patches x 9 with a 55/45 shrub/fern split (expected); propQueue assumes
// 12 groves (4 FORESTS + 8 random; the generation loop succeeds ~always) x
// (4 brush items ~2 shrub/2 fern + 1 dead trunk); belt boulders = 150 x 0.12
// (expected). Queue/brush/belt figures are expectations, the rest exact.
const PLACED = {
  boulder_01: 16 + 18, rock_moss_set_01: 12, dead_tree_trunk_02: 8 + 12,
  shrub_01: 18 + 24.75 + 24, fern_02: 20 + 20.25 + 24,
  wooden_barrels_01: 6, modular_fort_01: 6, pine_sapling_small: 0,
};
console.log('\n== Part 2: GLTF props (per-asset tris, raw -> after env.js simplify) ==');
console.log('asset                 raw tris   simplified   placed x   placed tris');
let propsRaw = 0, propsSimp = 0, propsPlaced = 0;
for (const m of MODELS) {
  const { raw, simp } = measureAsset(m);
  const placed = simp * PLACED[m];
  propsRaw += raw; propsSimp += simp; propsPlaced += placed;
  console.log(`${m.padEnd(20)} ${fmt(raw).padStart(9)} ${fmt(simp).padStart(11)} ${String(PLACED[m]).padStart(9)} ${fmt(placed).padStart(12)}`);
}
console.log(`props totals: raw ${fmt(propsRaw)} -> simplified ${fmt(propsSimp)} per set; placed on field ${fmt(propsPlaced)} tris`);

console.log(`\n== ENV TOTAL (loadEnv + placed props): ${fmt(envTris + propsPlaced)} tris ==`);

// ---------- Part 3: file weights ----------
console.log('\n== Part 3: public/models weights ==');
let tot = 0;
for (const f of fs.readdirSync(path.join(ROOT, 'public', 'models')).sort()) {
  const p = path.join(ROOT, 'public', 'models', f);
  if (fs.statSync(p).isFile()) { const s = fs.statSync(p).size; tot += s; if (s > 200000) console.log(`${f.padEnd(28)} ${(s / 1048576).toFixed(2)} MB`); }
}
console.log(`models dir total (top level): ${(tot / 1048576).toFixed(2)} MB`);
