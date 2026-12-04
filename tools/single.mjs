// Build one self-contained html file that runs from file:// with no server.
// Run: node tools/single.mjs   (after `npm run build`)
// Writes dist/arena.html and prints its size.
//
// Everything (models, buffers, textures) goes into one gzipped pack, base64 in the page.
// The app script is held in a text/plain tag and only started once the pack is decoded,
// so asset urls are already blob urls by the time three.js asks for them.
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { execFileSync } from 'node:child_process';

const ROOT = process.cwd();
const PUB = path.join(ROOT, 'public');
const DIST = path.join(ROOT, 'dist');
const TMP = '/tmp/arena-webp';

const ENV_MODELS = ['boulder_01', 'rock_moss_set_01', 'dead_tree_trunk_02', 'shrub_01', 'fern_02', 'wooden_barrels_01', 'modular_fort_01'];
const GLBS = ['Soldier', 'Parrot', 'casters/blocky_05_wizard', 'casters/blocky_19_princess', 'casters/blocky_01_hero'].map(n => `models/${n}.glb`);
const TEX = ['rocky_terrain_02_Diffuse', 'rocky_terrain_02_nor_gl', 'rocky_terrain_02_Rough'].map(n => `tex/${n}.jpg`);

// textures that keep 1024: the ground fills the frame every match, everything else is a small prop
const KEEP_1024 = p => p.startsWith('tex/');
const SMALL_PX = 512, SMALL_Q = 72, BIG_PX = 1024, BIG_Q = 75;

fs.mkdirSync(TMP, { recursive: true });
const read = p => fs.readFileSync(path.join(PUB, p));

function webp(p) {
  const px = KEEP_1024(p) ? BIG_PX : SMALL_PX, q = KEEP_1024(p) ? BIG_Q : SMALL_Q;
  const out = path.join(TMP, `${p.replace(/[\/]/g, '_')}_${px}_${q}.webp`);
  if (!fs.existsSync(out)) {
    execFileSync('magick', [path.join(PUB, p), '-resize', `${px}x${px}>`, '-quality', String(q), '-define', 'webp:method=6', out]);
  }
  return fs.readFileSync(out);
}

const entries = [];   // { path, mime, bytes }
const imgs = {};      // path -> bytes, reused inside the gltf json
let rawBytes = 0;

for (const t of TEX) { imgs[t] = webp(t); rawBytes += fs.statSync(path.join(PUB, t)).size; }

for (const m of ENV_MODELS) {
  const gp = `models/${m}_1k.gltf`;
  const j = JSON.parse(read(gp).toString('utf8'));
  for (const b of j.buffers || []) {
    if (!b.uri) continue;
    const bp = path.posix.normalize('models/' + b.uri);
    const bytes = read(bp);
    entries.push({ path: bp, mime: 'application/octet-stream', bytes });
    rawBytes += bytes.length;
    b.uri = `@@${bp}@@`;
  }
  for (const im of j.images || []) {
    if (!im.uri) continue;
    const ip = path.posix.normalize('models/' + im.uri);
    if (!imgs[ip]) { imgs[ip] = webp(ip); rawBytes += fs.statSync(path.join(PUB, ip)).size; }
    im.uri = `@@${ip}@@`;
  }
  entries.push({ path: gp, mime: 'model/gltf+json', bytes: Buffer.from(JSON.stringify(j), 'utf8') });
}

for (const g of GLBS) { const bytes = read(g); entries.push({ path: g, mime: 'model/gltf-binary', bytes }); rawBytes += bytes.length; }
for (const p in imgs) entries.push({ path: p, mime: 'image/webp', bytes: imgs[p] });

// one pack: [4-byte header length][header json][payload]
const head = {};
let off = 0;
const chunks = [];
for (const e of entries) { head[e.path] = [e.mime, off, e.bytes.length]; chunks.push(e.bytes); off += e.bytes.length; }
const headBuf = Buffer.from(JSON.stringify(head), 'utf8');
const lenBuf = Buffer.alloc(4); lenBuf.writeUInt32LE(headBuf.length, 0);
const pack = Buffer.concat([lenBuf, headBuf, ...chunks]);
const gz = zlib.gzipSync(pack, { level: 9 });

const prelude = `<script id="__pack" type="application/octet-stream">${gz.toString('base64')}</script>
<script>
(function(){
  function boot(code){
    var s = document.createElement('script');
    s.type = 'module'; s.textContent = code;
    document.body.appendChild(s);
  }
  function decode(str){
    var b = atob(str), n = b.length, u = new Uint8Array(n);
    for (var i = 0; i < n; i++) u[i] = b.charCodeAt(i);
    if (typeof DecompressionStream === 'undefined') return Promise.resolve(u);
    return new Response(new Blob([u]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer()
      .then(function(buf){ return new Uint8Array(buf); });
  }
  function install(buf){
    var hl = buf[0] | (buf[1] << 8) | (buf[2] << 16) | (buf[3] << 24);
    var head = JSON.parse(new TextDecoder().decode(buf.subarray(4, 4 + hl)));
    var base = 4 + hl, MAP = window.__ASSET_MAP = {}, URLS = {}, G = {};
    for (var p in head) {
      var e = head[p], bytes = buf.subarray(base + e[1], base + e[1] + e[2]);
      URLS[p] = URL.createObjectURL(new Blob([bytes], { type: e[0] }));
      if (e[0].indexOf('image/') === 0) MAP[p] = URLS[p];
    }
    for (var p in head) if (head[p][0] === 'model/gltf+json') {
      G[p] = new TextDecoder().decode(buf.subarray(base + head[p][1], base + head[p][1] + head[p][2]))
        .replace(/@@([^@]+)@@/g, function(_, q){ return URLS[q] || q; });
    }
    var rf = window.fetch.bind(window);
    window.fetch = function(input, init){
      var url = typeof input === 'string' ? input : (input && input.url) || '';
      var p = String(url).replace(/^[a-z][a-z0-9+.-]*:\\/\\/[^/]*/i, '').replace(/^\\.?\\//, '');
      if (G[p]) return Promise.resolve(new Response(G[p], { status: 200, headers: { 'content-type': 'application/json' } }));
      if (URLS[p]) return rf(URLS[p], init);
      return rf(input, init);
    };
  }
  var code = document.getElementById('__app').textContent;
  decode(document.getElementById('__pack').textContent.trim()).then(function(buf){ install(buf); boot(code); });
})();
</script>`;

let html = fs.readFileSync(path.join(DIST, 'index.html'), 'utf8');
const jsFile = (html.match(/src="(\/assets\/[^"]+\.js)"/) || [])[1];
if (!jsFile) throw new Error('no bundle script found in dist/index.html');
const js = fs.readFileSync(path.join(DIST, jsFile.replace(/^\//, '')), 'utf8').replace(/<\/script/gi, '<\\/script');
const held = `<script id="__app" type="text/plain">${js}</script>`;
html = html.replace(/\s*<script type="module"[^>]*src="[^"]+"[^>]*><\/script>/, () => '\n' + held + '\n' + prelude);
if (html.includes(jsFile)) throw new Error('bundle tag was not replaced');

const out = path.join(DIST, 'arena.html');
fs.writeFileSync(out, html);
const mb = n => (n / 1048576).toFixed(2) + ' MB';
console.log('entries: ' + entries.length + ' (' + Object.keys(imgs).length + ' images)');
console.log('raw assets ' + mb(rawBytes) + ', pack ' + mb(pack.length) + ', gzipped ' + mb(gz.length));
console.log('single file ' + mb(fs.statSync(out).size));
