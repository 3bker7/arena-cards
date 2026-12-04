// Build one self-contained html file that runs from file:// with no server.
// Run: node tools/single.mjs   (after `npm run build`)
// Writes dist/arena.html and prints its size.
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';

const ROOT = process.cwd();
const PUB = path.join(ROOT, 'public');
const DIST = path.join(ROOT, 'dist');
const TMP = '/tmp/arena-webp';

const ENV_MODELS = ['boulder_01', 'rock_moss_set_01', 'dead_tree_trunk_02', 'shrub_01', 'fern_02', 'wooden_barrels_01', 'modular_fort_01'];
const GLBS = ['Soldier', 'Parrot', 'casters/blocky_05_wizard', 'casters/blocky_19_princess', 'casters/blocky_01_hero'].map(n => `models/${n}.glb`);
const TEX = ['rocky_terrain_02_Diffuse', 'rocky_terrain_02_nor_gl', 'rocky_terrain_02_Rough'].map(n => `tex/${n}.jpg`);

fs.mkdirSync(TMP, { recursive: true });
const read = p => fs.readFileSync(path.join(PUB, p));
const sizeOf = p => fs.statSync(path.join(PUB, p)).size;

// textures are re-encoded to webp at 1024 so the whole pack fits in a chat attachment
function webp(p) {
  const out = path.join(TMP, p.replace(/[\/]/g, '_') + '.webp');
  if (!fs.existsSync(out)) {
    execFileSync('magick', [path.join(PUB, p), '-resize', '1024x1024>', '-quality', '78', '-define', 'webp:method=6', out]);
  }
  return 'data:image/webp;base64,' + fs.readFileSync(out).toString('base64');
}

const imgs = {};       // path -> data uri
const bins = {};       // path -> base64
const glbs = {};       // path -> base64
const gltf = {};       // path -> json text, image uris already inlined, buffer uris marked @@path@@
let rawBytes = 0;

for (const t of TEX) { imgs[t] = webp(t); rawBytes += sizeOf(t); }

for (const m of ENV_MODELS) {
  const gp = `models/${m}_1k.gltf`;
  const j = JSON.parse(read(gp).toString('utf8'));
  for (const b of j.buffers || []) {
    if (!b.uri) continue;
    const bp = path.posix.normalize('models/' + b.uri);
    bins[bp] = read(bp).toString('base64'); rawBytes += sizeOf(bp);
    b.uri = `@@${bp}@@`;
  }
  for (const im of j.images || []) {
    if (!im.uri) continue;
    const ip = path.posix.normalize('models/' + im.uri);
    if (!imgs[ip]) { imgs[ip] = webp(ip); rawBytes += sizeOf(ip); }
    im.uri = imgs[ip];
  }
  gltf[gp] = JSON.stringify(j);
}

for (const g of GLBS) { glbs[g] = read(g).toString('base64'); rawBytes += sizeOf(g); }

const payload = JSON.stringify({ imgs, bins, glbs, gltf }).replace(/<\//g, '<\\/');

const prelude = `<script id="__pack" type="application/json">${payload}</script>
<script>
(function(){
  var P = JSON.parse(document.getElementById('__pack').textContent);
  function b64(s){ var b = atob(s), n = b.length, u = new Uint8Array(n); for (var i = 0; i < n; i++) u[i] = b.charCodeAt(i); return u; }
  var MAP = window.__ASSET_MAP = {}, URLS = {};
  for (var k in P.imgs) MAP[k] = P.imgs[k];
  for (var k in P.bins) URLS[k] = URL.createObjectURL(new Blob([b64(P.bins[k])], { type: 'application/octet-stream' }));
  for (var k in P.glbs) URLS[k] = URL.createObjectURL(new Blob([b64(P.glbs[k])], { type: 'model/gltf-binary' }));
  var G = {};
  for (var k in P.gltf) G[k] = P.gltf[k].replace(/@@([^@]+)@@/g, function(_, p){ return URLS[p] || p; });
  var rf = window.fetch.bind(window);
  window.fetch = function(input, init){
    var url = typeof input === 'string' ? input : (input && input.url) || '';
    var p = String(url).replace(/^[a-z][a-z0-9+.-]*:\\/\\/[^/]*/i, '').replace(/^\\.?\\//, '');
    if (G[p]) return Promise.resolve(new Response(G[p], { status: 200, headers: { 'content-type': 'application/json' } }));
    if (URLS[p]) return rf(URLS[p], init);
    return rf(input, init);
  };
})();
</script>`;

let html = fs.readFileSync(path.join(DIST, 'index.html'), 'utf8');
const jsFile = (html.match(/src="(\/assets\/[^"]+\.js)"/) || [])[1];
if (!jsFile) throw new Error('no bundle script found in dist/index.html');
const js = fs.readFileSync(path.join(DIST, jsFile.replace(/^\//, '')), 'utf8').replace(/<\/script/gi, '<\\/script');
html = html.replace(/\s*<script type="module"[^>]*src="[^"]+"[^>]*><\/script>/, () => '\n' + prelude + '\n<script type="module">\n' + js + '\n</script>');
if (html.includes(jsFile)) throw new Error('bundle tag was not replaced');

const out = path.join(DIST, 'arena.html');
fs.writeFileSync(out, html);
const mb = n => (n / 1048576).toFixed(2) + ' MB';
console.log('assets: ' + Object.keys(imgs).length + ' images, ' + Object.keys(bins).length + ' buffers, ' + Object.keys(glbs).length + ' glb, ' + Object.keys(gltf).length + ' gltf');
console.log('raw assets ' + mb(rawBytes));
console.log('single file ' + mb(fs.statSync(out).size));
