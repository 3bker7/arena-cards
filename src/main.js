import * as THREE from 'three';
import { CARDS, DECK, PORTRAITS, TEAM, UNIT_SCALE, buildUnit, buildTower, loadModels, makePortraits, isSharedMaterial } from './units.js';
import { FX, ring, updateRings } from './fx.js';
import { sfx, unlockAudio, ambienceStart, ambienceStop } from './audio.js';
import { loadEnv, loadProps, waterAt, dryPoint, riverC, CROSSINGS, CROSS_HW, RIVER_HW, FORESTS, LAKES, XK, setSceneryDensity, setTreeDensity, setPropBudget } from './env.js';
import { createFog, BRUSH } from './fog.js';
import { skillFor, newAtkState, advanceAtk, atkT01, sampleKeys, walkTimeScale, locoOf, WALK_DUR } from './attacks.js';

const Q = new URLSearchParams(location.search);
const SPACING = Q.get('spacing') === 'old' ? 1 : (+Q.get('spacing') || (innerWidth / innerHeight < .9 ? 2.85 : 1.2));   // 1.34 widens the field for longer wars
const W = 26 * XK, L = 20 * SPACING, ZONE = 2.5, DUR = 180;
const CAPX = 23 * XK, CAPZ = 13 * SPACING;
const MANA_RATE = +(Q.get('mana') || .62);   // was .36/s: cards should come constantly, not once in a while   // deployable rectangle, scaled with the field
const NOAI = Q.has('noai');

// ---------- renderer / scene
const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance', preserveDrawingBuffer: new URLSearchParams(location.search).has('shot') });
renderer.setPixelRatio(Math.min(devicePixelRatio || 1, new URLSearchParams(location.search).has('hipx') ? 2 : 1.5));
renderer.setSize(innerWidth, innerHeight);
// a lost WebGL context on a phone used to leave a frozen dark canvas with nothing in the log
renderer.domElement.addEventListener('webglcontextlost', ev => {
  ev.preventDefault();
  window.__glLost = (window.__glLost || 0) + 1;
  console.error('webgl context lost, draw buffers are gone; waiting for restore');
  showGlBanner();
}, false);
renderer.domElement.addEventListener('webglcontextrestored', () => {
  window.__glRestored = (window.__glRestored || 0) + 1;
  console.error('webgl context restored');
  hideGlBanner();
  renderer.shadowMap.needsUpdate = true;
  scene.traverse(o => { if (o.material) (Array.isArray(o.material) ? o.material : [o.material]).forEach(m => { m.needsUpdate = true; }); });
}, false);
renderer.shadowMap.enabled = !Q.has('noshadow');
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.20;
document.getElementById('app').appendChild(renderer.domElement);

const scene = new THREE.Scene();
scene.background = new THREE.Color(0x93a9bd);
scene.fog = new THREE.Fog(0xa9bdd2, 170, 340);

const camera = new THREE.PerspectiveCamera(46, innerWidth / innerHeight, 1, 1200);
// ---------- impact: floating damage numbers, hit flash, recoil and camera shake.
const dmgLayer = document.createElement('div');
dmgLayer.style.cssText = 'position:fixed;inset:0;pointer-events:none;z-index:60;overflow:hidden';
document.body.appendChild(dmgLayer);
const DMG = [];
// damage numbers are off by default: the fight and the strike are the point, the numbers are a
// diagnostic. the toggle in the top bar turns them on, and the setting survives a reload.
let showDmg = false;
try { showDmg = localStorage.getItem('arena.dmg') === '1'; } catch (e) { /* private mode */ }
function dmgNumber(x, y, z, amt) {
  if (!started || !showDmg) return;
  if (DMG.length > 36) { const o = DMG.shift(); if (o.el.parentNode) o.el.parentNode.removeChild(o.el); }
  const el = document.createElement('div');
  el.textContent = String(Math.round(amt));
  el.style.cssText = 'position:absolute;font:700 12px/1 system-ui,-apple-system,sans-serif;color:#fff3d0;text-shadow:0 1px 2px #000b;transform:translate(-50%,-50%)';
  dmgLayer.appendChild(el);
  DMG.push({ x, y, z, t: .45, el });
}
const _dmgV = new THREE.Vector3();   // batch 5: shared temp — updateDmg runs every frame
function updateDmg(dt) {
  for (let i = DMG.length - 1; i >= 0; i--) {
    const d = DMG[i]; d.t -= dt;
    if (d.t <= 0) { if (d.el.parentNode) d.el.parentNode.removeChild(d.el); DMG.splice(i, 1); continue; }
    const p = _dmgV.set(d.x, d.y + (.45 - d.t) * 3.0, d.z).project(camera);
    d.el.style.left = ((p.x + 1) / 2 * innerWidth).toFixed(1) + 'px';
    d.el.style.top = ((1 - p.y) / 2 * innerHeight).toFixed(1) + 'px';
    d.el.style.opacity = String(Math.min(.9, d.t * 3.2));
  }
}
let camShake = 0;
let camBase = null;   // the fitted camera position; shake is an offset from this, never a drift

const CAM_TARGET = new THREE.Vector3(0, 0, 1);
// default elevation 38 degrees above the horizontal: three-quarter view, slightly raised
// CAMERA TILT. Landscape 38 degrees (Ahmed's setting). Portrait 46 degrees, picked by the builder on 2:34 PM
// while Ahmed was away, so the arena fills more of a tall screen (measured: 54% vs 46% of height).
// To flip portrait back to 38, set PORTRAIT_TILT_DEG = 38. Fully reversible, nothing else depends on it.
const PORTRAIT_TILT_DEG = 46;
const _portrait = innerWidth / innerHeight < .9;
const _defDir = (_portrait ? (Math.tan(PORTRAIT_TILT_DEG * Math.PI / 180) * 48).toFixed(2) : '38') + ',48';
const CAM_DIR = new THREE.Vector3(0, +(Q.get('dir') || _defDir).split(',')[0], +(Q.get('dir') || _defDir).split(',')[1]).normalize();
function safeRect() {
  const handEl = document.getElementById('hand');
  const handH = (handEl && handEl.getBoundingClientRect().height) || 110;
  return { l: 6, r: innerWidth - 6, t: 64, b: innerHeight - handH - 10 };
}
function towerWorldBoxes() {
  return ents.filter(e => e.tower).map(e => {
    const box = new THREE.Box3().setFromObject(e.obj);
    if (e.king && e.team === 0) box.min.y = Math.max(box.min.y, 0.3);
    return { e, box };
  });
}
function projectBox(box) {
  let minx = 1e9, maxx = -1e9, miny = 1e9, maxy = -1e9;
  for (const x of [box.min.x, box.max.x]) for (const y of [box.min.y, box.max.y]) for (const z of [box.min.z, box.max.z]) {
    const v = new THREE.Vector3(x, y, z).project(camera);
    const sx = (v.x + 1) / 2 * innerWidth, sy = (1 - v.y) / 2 * innerHeight;
    if (sx < minx) minx = sx; if (sx > maxx) maxx = sx; if (sy < miny) miny = sy; if (sy > maxy) maxy = sy;
  }
  return { minx, maxx, miny, maxy };
}
// screen coverage of the play rectangle (curb and posts): the fraction of the safe area it fills, per axis
function arenaCoverage() {
  const sr = safeRect(), AX = 26.5 * XK, AZ = L + 1.2;
  const b = projectBox(new THREE.Box3(new THREE.Vector3(-AX, 0, -AZ), new THREE.Vector3(AX, 0, AZ)));
  const w = (Math.min(b.maxx, sr.r) - Math.max(b.minx, sr.l)) / (sr.r - sr.l), h = (Math.min(b.maxy, sr.b) - Math.max(b.miny, sr.t)) / (sr.b - sr.t);
  return { w: +w.toFixed(2), h: +h.toFixed(2) };
}
function fitCheck() {
  const sr = safeRect();
  return towerWorldBoxes().map(({ e, box }) => {
    const b = projectBox(box);
    return { x: e.x, z: e.z, king: e.king, team: e.team,
      px: [Math.round(b.minx), Math.round(b.maxx), Math.round(b.miny), Math.round(b.maxy)],
      inside: b.minx >= sr.l && b.maxx <= sr.r && b.miny >= sr.t && b.maxy <= sr.b };
  });
}
function fitCamera() {
  fitCameraOnce();
  const zf = +(Q.get('zoom') || 1);   // pull the fitted camera in; the tower fit sets the ceiling
  if (zf !== 1) { camera.position.multiplyScalar(zf); camera.lookAt(0, 0, CAM_TARGET.z); camera.updateMatrixWorld(); }
  camBase = camera.position.clone();
  { const dd = camera.position.length(); scene.fog.near = dd + 60; scene.fog.far = dd + 260; }
}
function fitCameraOnce() {
  camera.fov = +(Q.get('fov') || ((innerWidth / innerHeight) < .9 ? 50 : 46)); camera.updateProjectionMatrix();
  if (Q.get('cam')) { const [cy, cz, lz] = Q.get('cam').split(',').map(Number); camera.position.set(0, cy, cz); camera.lookAt(0, 0, lz); return; }
  const sr = safeRect();
  const boxes = towerWorldBoxes();
  const nearKing = boxes.find(o => o.e.king && o.e.team === 0);
  const AX = 26.5 * XK;
  const groundPts = [[-AX, 0], [AX, 0]].map(([x, z]) => new THREE.Vector3(x, 0, z));
  // place the camera at distance d, then slide the view along z until the near king's base sits on the bottom of the safe rect
  const place = d => {
    let z = CAM_TARGET.z;
    for (let i = 0; i < 60; i++) {
      const tg = new THREE.Vector3(0, 0, z);
      camera.position.copy(tg).addScaledVector(CAM_DIR, d); camera.lookAt(tg); camera.updateMatrixWorld(); camera.updateProjectionMatrix();
      if (!nearKing) break;
      const err = sr.b - projectBox(nearKing.box).maxy;
      if (Math.abs(err) < .5) break;
      z += (err > 0 ? -1 : 1) * Math.min(3, Math.abs(err) / 12);
    }
  };
  const fits = d => {
    place(d);
    let mnx = 1e9, mxx = -1e9, mny = 1e9;
    for (const { box } of boxes) { const b = projectBox(box); mnx = Math.min(mnx, b.minx); mxx = Math.max(mxx, b.maxx); mny = Math.min(mny, b.miny); }
    if (mnx < sr.l || mxx > sr.r || mny < sr.t) return false;   // width and the far king's top must fit; the near king is pinned to the bottom
    for (const p of groundPts) {
      const v = p.clone().project(camera), sx = (v.x + 1) / 2 * innerWidth;
      if (sx < sr.l || sx > sr.r) return false;
    }
    return true;
  };
  let lo = 16, hi = 700;
  if (!fits(hi)) { place(hi); return; }
  for (let i = 0; i < 24; i++) { const mid = (lo + hi) / 2; if (fits(mid)) hi = mid; else lo = mid; }
  place(hi);
}

// cool sky fill keeps shadowed sides coloured instead of black
scene.add(new THREE.HemisphereLight(0x9ec8ff, 0x4a3f2e, 1.15));
// warm key from one side and lower, so towers and trees throw long readable shadows across the field
const sun = new THREE.DirectionalLight(0xffd9a8, 3.5);
sun.position.set(-30, 26, 13); sun.castShadow = true;
sun.shadow.mapSize.set(Q.has('lowshadow') ? 1024 : 2048, Q.has('lowshadow') ? 1024 : 2048);
const sc0 = sun.shadow.camera;
sc0.left = -48; sc0.right = 48; sc0.top = 44; sc0.bottom = -44; sc0.near = 1; sc0.far = 120;
sun.shadow.bias = -.0008; sun.shadow.normalBias = .18;
scene.add(sun);
// cool rim from the far side: separates units and towers from the ground at game distance
const rimLight = new THREE.DirectionalLight(0x8fbaff, 1.05);
rimLight.position.set(14, 16, -26);
scene.add(rimLight);

const BASE = import.meta.env.BASE_URL || './';
// boot screen: real load counts from the asset loaders, plus a slow creep so it never looks stuck
const bootEl = document.getElementById('load'), bootFill = document.getElementById('bootfill'), bootPct = document.getElementById('bootpct');
let bootP = 6;
const bootSet = (p) => {
  bootP = Math.max(bootP, Math.min(100, p));
  if (bootFill) bootFill.style.width = bootP.toFixed(0) + '%';
  if (bootPct) bootPct.textContent = bootP.toFixed(0) + '%';
};
bootSet(6);
const bootCreep = setInterval(() => bootSet(bootP + (bootP < 60 ? 1.8 : 0.5)), 200);
THREE.DefaultLoadingManager.onProgress = (u, l, t) => { if (t > 0) bootSet(8 + 82 * (l / t)); };
const envReady = loadEnv(scene, renderer).catch(e => console.warn('env', e));
const modelsReady = loadModels().catch(e => console.warn('models', e));

FX.init(scene);
const fog = createFog(scene, W, L);
if (Q.has('nofog')) fog.plane.visible = false;
const fogOn = () => fog.plane.visible;
const FLAMES = [], FLAME_R = 6, FLAME_BURN = 90, FLAME_CHARGE = 60;
// scout reveal: a placeable that lights an area for a fixed time, on the same vision system as units
const REVEALS = [], SCOUT_R = 9.5, SCOUT_T = 16, SCOUT_COST = 2, SCOUT_CD = 20;
let scoutReady = 1, scoutT = 0, scoutArmed = false;
let flameReady = 1, flameT = 0, flameArmed = false, fogTick = 0;

function placeReveal(x, z) {
  const grp = new THREE.Group(); grp.position.set(x, 0, z);
  const disc = new THREE.Mesh(new THREE.CircleGeometry(SCOUT_R, 40),
    new THREE.MeshBasicMaterial({ color: 0xbfe6ff, transparent: true, opacity: .14, depthWrite: false }));
  disc.rotation.x = -Math.PI / 2; disc.position.y = .06; grp.add(disc);
  const rim = new THREE.Mesh(new THREE.RingGeometry(SCOUT_R * .96, SCOUT_R, 48),
    new THREE.MeshBasicMaterial({ color: 0x9fd8ff, transparent: true, opacity: .55, depthWrite: false }));
  rim.rotation.x = -Math.PI / 2; rim.position.y = .07; grp.add(rim);
  const beam = new THREE.Mesh(new THREE.CylinderGeometry(.16, .5, 7, 8, 1, true),
    new THREE.MeshBasicMaterial({ color: 0xbfe6ff, transparent: true, opacity: .18, depthWrite: false, side: THREE.DoubleSide }));
  beam.position.y = 3.5; grp.add(beam);
  scene.add(grp);
  const el = document.createElement('div');
  el.className = 'scouttag';
  el.textContent = String(SCOUT_T);
  barsRoot.appendChild(el);
  REVEALS.push({ x, z, r: SCOUT_R, t: SCOUT_T, grp, rim, disc, beam, el });
}
function updateReveals(dt) {
  for (let i = REVEALS.length - 1; i >= 0; i--) {
    const r = REVEALS[i];
    r.t -= dt;
    if (r.t <= 0) {
      scene.remove(r.grp);
      if (r.el.parentNode) r.el.parentNode.removeChild(r.el);
      REVEALS.splice(i, 1);
      continue;
    }
    const k = r.t / SCOUT_T;
    r.rim.scale.setScalar(.35 + k * .65);
    r.rim.material.opacity = .25 + k * .35;
    r.disc.material.opacity = .07 + k * .1;
    r.beam.material.opacity = .07 + k * .14;
    r.el.textContent = Math.ceil(r.t);
  }
}

function placeFlame(x, z) {
  const grp = new THREE.Group(); grp.position.set(x, 0, z);
  const post = new THREE.Mesh(new THREE.CylinderGeometry(.05, .09, 1.0, 8), new THREE.MeshStandardMaterial({ color: 0x3a2614, roughness: 1 }));
  post.position.y = .5; post.castShadow = true; grp.add(post);
  const bowl = new THREE.Mesh(new THREE.CylinderGeometry(.22, .1, .18, 12), new THREE.MeshStandardMaterial({ color: 0x2a2a2c, metalness: .8, roughness: .5 }));
  bowl.position.y = 1.02; grp.add(bowl);
  const light = new THREE.PointLight(0xff9a3a, 6, 12, 1.4); light.position.y = 1.4; grp.add(light);
  const rim = new THREE.Mesh(new THREE.RingGeometry(FLAME_R - .12, FLAME_R, 64), new THREE.MeshBasicMaterial({ color: 0xffa040, transparent: true, opacity: .55, side: THREE.DoubleSide, depthWrite: false, blending: THREE.AdditiveBlending }));
  rim.rotation.x = -Math.PI / 2; rim.position.y = .09; grp.add(rim);
  const fireM = (c, o) => new THREE.MeshBasicMaterial({ color: c, transparent: true, opacity: o, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide });
  const fire = new THREE.Group(); fire.position.y = 1.12;
  const outer = new THREE.Mesh(new THREE.ConeGeometry(.52, 1.55, 12, 1, true), fireM(0xff6a18, .8)); outer.position.y = .78;
  const inner = new THREE.Mesh(new THREE.ConeGeometry(.29, .98, 12, 1, true), fireM(0xffe6a0, .95)); inner.position.y = .5;
  const glow = new THREE.Mesh(new THREE.SphereGeometry(.66, 14, 10), fireM(0xff8a2a, .2)); glow.position.y = .55;
  fire.add(outer, inner, glow); grp.add(fire);
  scene.add(grp);
  FLAMES.push({ x, z, t: FLAME_BURN, grp, light, rim, fire, seed: Math.random() * 9 });
  ring(scene, x, z, 0xffa040, 2.2, .5);
  fogTick = 1;
}
function updateFlames(dt) {
  for (let i = FLAMES.length - 1; i >= 0; i--) {
    const f = FLAMES[i]; f.t -= dt;
    f.light.intensity = 3 + Math.sin(time * 17 + i) * .6 + Math.random() * .3;
    const k = 1 + Math.sin(time * 13 + f.seed) * .09 + Math.sin(time * 31 + f.seed * 2) * .05;
    f.fire.scale.set(1 / k, k, 1 / k); f.fire.rotation.y += dt * 2.4;
    f.rim.material.opacity = .4 + Math.sin(time * 5 + f.seed) * .12;
    if (f.t <= 0) { scene.remove(f.grp); FLAMES.splice(i, 1); fogTick = 1; }
  }
  if (!over) { flameT -= dt; if (flameT <= 0 && flameReady < 1) flameReady = 1; }
}

// ---------- entities
const ents = [];
const choiceEl = document.getElementById('choice');
let pendingTower = null, pendingTimer = 0;
let surgeShown = false;
let mana = [10, 10], crowns = [0, 0], time = 0, over = false, winner = -1;

function towerAt(team, king, side = 1) {
  const x0 = king ? 0 : side * 23 * XK;
  const z0 = (team === 0 ? 1 : -1) * (king ? 20 : 15.5) * SPACING;
  const variant = king ? null : ((team === 0 ? side > 0 : side < 0) ? 'archer' : 'mage');
  const e = {
    tower: true, king, side, team, x: x0, z: z0,
    hp: king ? 3600 : 2200, maxhp: king ? 3600 : 2200, r: king ? 4.2 : 3.0, cd: 0, dead: false,
    owner: team, startTeam: team, state: 'intact',
    seenDmg: false, hitT: 0, shakeAmp: 0, bar: null,
    gateMax: king ? 0 : 650, gateHp: king ? 0 : 650, gateBroken: !!king,
    garrison: [], defCd: 0,
    obj: buildTower(team, king, variant)
  };
  // one additive shell per tower, hidden until a hit, so damage reads as a flash on the stone itself
  const fh = king ? 7.6 : 5.8, fr = king ? 4.5 : 3.3;
  const shell = new THREE.Mesh(
    new THREE.CylinderGeometry(fr, fr * 1.08, fh, 14, 1, true),
    new THREE.MeshBasicMaterial({ color: 0xfff3d0, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide }));
  shell.position.y = fh / 2; shell.visible = false; shell.renderOrder = 3;
  e.obj.add(shell); e.shell = shell;
  // the tower's own shape, flat unlit and dimmed, is what reads through the smoke
  const ghostMat = new THREE.MeshBasicMaterial({ color: 0x585c66, transparent: true, opacity: .42, depthWrite: false, depthTest: false });
  const ghost = e.obj.clone(true);
  ghost.traverse(o => { if (o.isMesh) { o.material = ghostMat; o.renderOrder = 4; o.castShadow = false; o.receiveShadow = false; } });
  ghost.visible = false;
  e.obj.add(ghost); e.ghost = ghost;
  e.obj.position.set(e.x, 0, e.z); scene.add(e.obj); ents.push(e);
  if (!king) fillSlot(e, 'guard');
  return e;
}

// a tower holds up to three occupants: slot one is the guard picked with the deck,
// slots two and three are filled from the hand during play with any unit
function fillSlot(t, kind) {
  if (!t || t.king || t.garrison.length >= 3) return false;
  const idx = t.garrison.length;
  const C = CARDS[kind];
  const g = { kind, hp: C ? Math.round(C.hp * .55) : 240, maxhp: C ? Math.round(C.hp * .55) : 240,
    dmg: C ? Math.round(C.dmg * .6) : 44, range: C ? Math.max(6, C.range) : 8, fig: idx };
  t.garrison.push(g);
  const figs = (t.obj.userData.figs || []);
  if (figs[idx]) { figs[idx].visible = true; figs[idx].scale.setScalar(C && C.scale ? 1.15 * C.scale : 1.15); }
  return true;
}
function garrisonDamage(t, amt) {
  let left = amt;
  while (left > 0 && t.garrison.length) {
    const g = t.garrison[0];
    if (left >= g.hp) { left -= g.hp; t.garrison.shift(); killDefender(t); }
    else { g.hp -= left; left = 0; }
  }
  if (!t.garrison.length) towerCleared(t);
}
for (const t of [0, 1]) { towerAt(t, false, -1); towerAt(t, false, 1); towerAt(t, true); }

// ---------- unit pool (batch 2, plan step 1.3)
// before this, every spawnUnit() called buildUnit(): a fresh SkeletonUtils.clone of
// the soldier, a new AnimationMixer and dozens of new materials — and death only did
// scene.remove(), with no dispose and no reuse, so a 180 s match churned geometry,
// materials and shader programs from the first wave to the last. now the expensive
// THREE group is pooled per (type, team) and reset on reuse. the entity object is
// still created fresh per spawn: it is cheap plain JS, so every per-life field
// (hp, target, timers, camo, bar) starts clean by construction.
const unitPool = new Map();   // key -> idle groups waiting for reuse
const poolLive = new Map();   // key -> groups currently in play
const poolPeak = new Map();   // key -> max concurrent live count ever seen
const poolKey = (type, team) => type + '|' + team;

function snapshotFlashBase(obj) {
  // the frame loop's hit-flash writes emissiveIntensity on every mesh material of a
  // unit; remember what buildUnit left behind so a reused group can be restored to
  // exactly that state instead of inheriting whatever the last flash left over.
  // batch 5: the same one-time traverse also registers flashMats — the de-duplicated
  // list of emissive-capable materials the frame loop writes to while a unit is
  // flashing, so the flash no longer traverses the whole object tree every frame.
  // both lists are built once per build and survive pool reuse untouched.
  const list = [], mats = [], seen = new Set(), all = [], allSeen = new Set();
  obj.traverse(o => {
    if (!o.isMesh || !o.material) return;
    const ms = Array.isArray(o.material) ? o.material : [o.material];
    for (const m of ms) {
      // anim batch 2: allMats is every material this build OWNS (shared dress
      // materials excluded — fading one would fade every unit wearing it).
      // it drives shadow's recover fade; restored in resetUnitGroup.
      if (!isSharedMaterial(m) && !allSeen.has(m)) { allSeen.add(m); all.push(m); }
      if (m.emissiveIntensity === undefined) continue;
      list.push([m, m.emissiveIntensity]);
      if (!seen.has(m)) { seen.add(m); mats.push(m); }
    }
  });
  obj.userData.flashBase = list;
  obj.userData.flashMats = mats;
  obj.userData.allMats = all;
}

function resetUnitGroup(obj) {
  const ud = obj.userData;
  obj.visible = true;
  obj.rotation.set(0, 0, 0);
  if (ud.flashBase) for (const [m, ei] of ud.flashBase) m.emissiveIntensity = ei;
  // anim batch 2: a group pooled mid-fade (shadow died while fading) must come
  // back opaque — restore every owned material's opacity/transparent flag.
  if (ud.allMats) for (const m of ud.allMats) { m.opacity = 1; m.transparent = false; }
  // animation back to the state buildUnit leaves behind: every action playing from
  // t=0, Walk silent, Idle (and the parrot's flap) at full weight, posed once so a
  // reused unit never shows a T-pose or the previous life's last frame.
  if (ud.mixer && ud.acts) {
    for (const name of Object.keys(ud.acts)) {
      const a = ud.acts[name]; if (!a) continue;
      a.reset(); a.play();
      a.weight = (name === 'Walk' || name === 'walk') ? 0 : 1;
    }
    ud.mixer.update(.01);
  }
  if (ud.limbs) for (const k of ['legL', 'legR', 'armL', 'armR']) if (ud.limbs[k]) ud.limbs[k].rotation.x = 0;
  // anim batch 1: undo any bob/lean the procedural layer left on the body group
  if (ud.limbs && ud.limbs.body && ud.bodyBaseY !== undefined) { ud.limbs.body.position.y = ud.bodyBaseY; ud.limbs.body.rotation.x = 0; }
  ud.animT = Math.random() * 6;
  if (ud.poolScale !== undefined) obj.scale.setScalar(ud.poolScale);
}

function obtainUnitObj(type, team) {
  const pile = unitPool.get(poolKey(type, team));
  if (pile && pile.length) { const obj = pile.pop(); resetUnitGroup(obj); return obj; }
  const obj = buildUnit(type, team);
  obj.userData.poolScale = obj.scale.x;   // buildUnit's own scale, before spawnUnit's ×1.42 below
  snapshotFlashBase(obj);
  return obj;
}

function disposeUnitGroup(obj) {
  // only for groups beyond the pool cap. never dispose what other units share:
  // skinned geometry belongs to the loaded GLTF source (SkeletonUtils.clone shares
  // it), and materials registered as shared in units.js are used by every unit of
  // that kind. what IS disposed is the per-build waste: cloned model materials,
  // merged dress geometry and procedural parts.
  const ud = obj.userData;
  if (ud.mixer) ud.mixer.stopAllAction();
  obj.traverse(o => {
    if (!o.isMesh) return;
    if (o.geometry && !o.isSkinnedMesh) o.geometry.dispose();
    const mats = Array.isArray(o.material) ? o.material : (o.material ? [o.material] : []);
    for (const m of mats) if (!isSharedMaterial(m)) m.dispose();
  });
}

function releaseUnitObj(e) {
  if (!e.obj || e.tower || e.objPooled) return;
  e.objPooled = true;
  if (e.obj.parent) scene.remove(e.obj);
  // the camo ring belongs to the entity, not the pooled group: take it down with
  // the unit. it used to stay in the scene, frozen at its last state, for the
  // rest of the match — one leaked mesh per brush death.
  if (e.camo) {
    if (e.camo.parent) scene.remove(e.camo);
    e.camo.geometry.dispose(); e.camo.material.dispose();
    e.camo = null;
  }
  const key = poolKey(e.type, e.team);
  poolLive.set(key, Math.max(0, (poolLive.get(key) || 1) - 1));
  const cap = (poolPeak.get(key) || 0) + 2;
  let pile = unitPool.get(key);
  if (!pile) { pile = []; unitPool.set(key, pile); }
  if (pile.length < cap) pile.push(e.obj); else disposeUnitGroup(e.obj);
}

function poolStats() {
  const out = {};
  for (const [k, pile] of unitPool) out[k] = { pooled: pile.length, live: poolLive.get(k) || 0, peak: poolPeak.get(k) || 0 };
  return out;
}

function spawnUnit(type, team, x, z, delay = 0) {
  const C = CARDS[type];
  const key = poolKey(type, team);
  const live = (poolLive.get(key) || 0) + 1;
  poolLive.set(key, live);
  if (live > (poolPeak.get(key) || 0)) poolPeak.set(key, live);
  const e = {
    type, team, C, x, z, hp: C.hp, maxhp: C.hp, r: .45 * (C.scale || 1), cd: Math.random() * .3,
    target: null, dead: false, spawn: .001 + delay, atkT: 0, slow: 0, stun: 0, walk: 0, moved: 0,
    // anim batch 1: locomotion + attack-engine state lives on the entity (fresh
    // per spawn), never on the pooled object — pool reuse is clean by construction.
    walkTS: walkTimeScale(type, C), walkW: 0, bobPh: Math.random() * 6, atkCount: 0, atkState: null, pendingHit: null, atkDash: 0, atkY: 0, atkDashMax: 0,
    obj: obtainUnitObj(type, team)
  };
  e.obj.position.set(x, 0, z); e.obj.scale.multiplyScalar(1.42); scene.add(e.obj); ents.push(e); if (type === 'giant') sfx('giantRoar', .5);
  return e;
}

function dist(a, b) { return Math.hypot(a.x - b.x, a.z - b.z); }
const kingLocked = (o) => !!(o.tower && o.king && ents.some(t => t.tower && !t.king && !t.dead && t.state !== 'razed' && t.owner === o.team));

function breakGate(e) {
  if (e.obj && e.obj.userData.gate) e.obj.userData.gate.visible = false;
  FX.burst(e.x, 1.2, e.z, 0xd8c090, 16, 6, .6, 1.1);
  ring(scene, e.x, e.z, 0xffd08a, 2.6, .5);
}
function killDefender(e) {
  const figs = e.obj && e.obj.userData.figs;
  if (figs && figs.length) { const last = figs.filter(f => f.visible).pop(); if (last) last.visible = false; }
  FX.burst(e.x, 3.4, e.z, 0xffd0a0, 10, 4, .5, .9);
}

function damage(e, amt, src) {
  if (e.dead || over) return;
  if (kingLocked(e)) return;
  if (e.tower) { e.seenDmg = true; e.hitT = HIT_T; e.shakeAmp = Math.min(.16, e.shakeAmp + .05 + amt / 1400); camShake = Math.min(.5, camShake + amt / 900 + .05); }
  else if (e.obj) {
    e.flashT = .16;
    const hy = e.obj.position.y + 1.5 + (e.C && e.C.scale ? e.C.scale : 1) * 1.1;
    dmgNumber(e.x, hy, e.z, amt);
    FX.burst(e.x, 1.3 + hy * .35, e.z, 0xffd9a0, 3, 2.6, .28, .5);
  }
  if (e.C && e.C.shield && src && src.C && src.C.ranged) amt *= .45;
  if (e.tower && !e.king && !e.gateBroken) {
    e.gateHp -= amt;
    FX.burst(e.x, 1.4, e.z, 0xc8b48a, 4, 3, .3, .6);
    if (e.gateHp <= 0) { e.gateHp = 0; e.gateBroken = true; sfx('gate', .3); breakGate(e); }
    return;
  }
  if (e.tower && !e.king && e.garrison.length) {
    garrisonDamage(e, amt);
    FX.burst(e.x, 3.2, e.z, 0xffd0a0, 4, 3, .3, .6);
    return;
  }
  e.hp -= amt;
  FX.burst(e.x, e.tower ? 2.6 : 1.4 * (e.C && e.C.scale || 1), e.z, e.tower ? 0xffe0a0 : 0xff9a7a, e.tower ? 9 : 6, 4, .38, .8);
  if (e.hp <= 0 && !e.dead) die(e, src);
}

function die(e, src) {
  e.dead = true;
  e.pendingHit = null; e.atkState = null;   // anim batch 1: a dead attacker's scheduled strike whiffs with him
  if (e.tower) {
    const other = e.team === 0 ? 1 : 0;
    crowns[other] += e.king ? 3 : 1;
    FX.burst(e.x, 2.5, e.z, 0xffc46a, 26, 9, 1.0, 1.5);
    ring(scene, e.x, e.z, 0xffa040, 5, .7);
    if (!e.king && e.team === 1) placeFlame(e.x, e.z);
    if (e.king) end(other);
  } else {
    FX.burst(e.x, .9, e.z, 0xcccccc, 10, 4, .55, .9);
    releaseUnitObj(e);
  }
  if (src && src.C && src.C.lifesteal && !src.dead) src.hp = Math.min(src.maxhp, src.hp + 40);
}

function recomputeCrowns() {
  for (const team of [0, 1]) {
    const foe = team === 0 ? 1 : 0;
    crowns[team] = ents.filter(t => t.tower && !t.king && t.startTeam === foe && t.owner !== foe).length;
  }
}
function razeTower(t) {
  sfx('tower', .3);
  t.state = 'razed'; t.dead = true; t.owner = -1;
  t.obj.scale.set(1, .22, 1);
  const rub = new THREE.Mesh(new THREE.CylinderGeometry(t.r * 1.05, t.r * 1.25, .5, 14), new THREE.MeshStandardMaterial({ color: 0x8f887c, roughness: 1 }));
  rub.position.set(t.x, .25, t.z); rub.receiveShadow = true; rub.castShadow = true; scene.add(rub);
  for (let i = 0; i < 9; i++) {
    const b = new THREE.Mesh(new THREE.BoxGeometry(.45 + Math.random() * .8, .35 + Math.random() * .5, .45 + Math.random() * .8),
      new THREE.MeshStandardMaterial({ color: 0x9c958a, roughness: 1 }));
    const a = Math.random() * 6.283, d = t.r * (.9 + Math.random() * .8);
    b.position.set(t.x + Math.cos(a) * d, .18, t.z + Math.sin(a) * d);
    b.rotation.y = Math.random() * 3; b.castShadow = true; scene.add(b);
  }
  placeFlame(t.x, t.z);
  if (FLAMES.length) FLAMES[FLAMES.length - 1].t = 1e9;
  FX.burst(t.x, 2.2, t.z, 0xffc46a, 22, 8, .9, 1.3);
  ring(scene, t.x, t.z, 0xffa040, 5, .7);
}
function occupyTower(t, attacker) {
  t.state = 'occupied'; t.owner = attacker; t.team = attacker;
  t.garrison = []; t.gateHp = 500; t.gateBroken = true;
  fillSlot(t, 'guard'); fillSlot(t, 'guard'); fillSlot(t, 'guard');
  const col = new THREE.Color(TEAM[attacker]);
  if (t.obj.userData.gate) t.obj.userData.gate.visible = false;
  const figs = t.obj.userData.figs || [];
  figs.forEach(f => { f.traverse(o => { if (o.isMesh && o.material && o.material.color) { o.material = o.material.clone(); if (o.geometry.type !== 'SphereGeometry' || o.material.type === 'MeshBasicMaterial') {} } }); });
  figs.forEach(f => f.traverse(o => { if (o.isMesh && o.material && o.material.emissive) { o.material.emissive = col.clone().multiplyScalar(.25); } }));
  const fl = t.obj.userData.flag;
  if (fl) fl.material.color.set(col);
  FX.burst(t.x, 3.0, t.z, TEAM[attacker], 16, 5, .6, 1.0);
}
function towerCleared(t) {
  if (t.state === 'razed' || t.state === 'occupied') return;
  t.state = 'open';
  const attacker = t.owner === 0 ? 1 : 0;
  recomputeCrowns();
  if (attacker === 0) { pendingTower = t; pendingTimer = 14; choiceEl.classList.add('on'); }
  else resolveChoice(t, Math.random() < .5 ? 'raze' : 'occupy');
}
function resolveChoice(t, kind) {
  if (!t || t.state === 'razed' || t.state === 'occupied') { hideChoice(); return; }
  const attacker = t.owner === 0 ? 1 : 0;
  hideChoice();
  if (kind === 'raze') razeTower(t); else occupyTower(t, attacker);
  recomputeCrowns();
}
function hideChoice() { pendingTower = null; choiceEl.classList.remove('on'); }
document.getElementById('chRaze').addEventListener('click', () => { if (pendingTower) resolveChoice(pendingTower, 'raze'); });
document.getElementById('chOcc').addEventListener('click', () => { if (pendingTower) resolveChoice(pendingTower, 'occupy'); });

function nearestFoe(e, maxD, buildingsOnly) {
  let best = null, bd = maxD;
  for (const o of ents) {
    if (o.dead || o.team === e.team) continue;
    if (buildingsOnly && !o.tower) continue;
    if (kingLocked(o)) continue;
    if (o.hid) continue;
    if (o.C && o.C.flying && e.C && !e.C.ranged) continue;
    const d = dist(e, o) - (o.r || 0);
    if (d < bd) { bd = d; best = o; }
  }
  return best;
}
function laneTower(e) {
  let best = null, bd = 1e9;
  for (const o of ents) {
    if (o.dead || !o.tower || o.team === e.team || kingLocked(o)) continue;
    const d = Math.abs(o.x - e.x) * 1.3 + Math.abs(o.z - e.z) * .5 + (o.king ? 4 : 0);
    if (d < bd) { bd = d; best = o; }
  }
  return best;
}

const HIT_SFX = {
  knight: 'slash', lancer: 'slash', reaper: 'slash', goblins: 'slash',
  giant: 'slam', bulwark: 'slam', bomber: 'slam',
  archers: 'bowHit', shadow: 'bowHit',
  wizard: 'castMagic', frost: 'castIce', thunderbird: 'castLightning',
  mender: 'heal',
};
// ---------- anim batch 1: signature attack engine wiring (attacks.js) ----------
// atkTrace is the verification hook: every engine attack records when its strike
// was scheduled (t0 + strikeAt) and when damage was actually applied.
const atkTrace = [];
let hitStopT = 0;
const BONE_ALIAS = { spine: 'Spine1', head: 'Head', armR: 'RightArm', foreR: 'RightForeArm', armL: 'LeftArm', foreL: 'LeftForeArm', hips: 'Hips', shoulderR: 'RightShoulder', shoulderL: 'LeftShoulder' };
const D2R = Math.PI / 180, _aq = new THREE.Quaternion(), _ae = new THREE.Euler();
// pose the rig bones along the skill's curves, additively over the clip pose.
// the mixer rewrites every bone earlier in this same frame, so offsets never
// accumulate and there is nothing to restore when the skill ends.
function applyAtkPose(e) {
  const st = e.atkState, ud = e.obj && e.obj.userData;
  if (!st || !ud || !ud.bones) { e.atkDash = 0; e.atkY = 0; return; }
  const t = atkT01(st), bones = st.skill.bones || {};
  for (const name of Object.keys(bones)) {
    const bone = ud.bones[BONE_ALIAS[name] || name]; if (!bone) continue;
    const tr = bones[name];
    _ae.set(sampleKeys(tr.x, t) * D2R, sampleKeys(tr.y, t) * D2R, sampleKeys(tr.z, t) * D2R);
    _aq.setFromEuler(_ae);
    bone.quaternion.multiply(_aq);
  }
  e.atkDash = st.skill.rootDash ? sampleKeys(st.skill.rootDash, t) : 0;
  // anim batch 2: the vertical root track (flyer hop/dive) and shadow's fade.
  e.atkY = st.skill.rootY ? sampleKeys(st.skill.rootY, t) : 0;
  if (st.skill.fade) applyAtkFade(e, st, t);
}
// shadow's signature: across the recover he sinks to 25% opacity and returns
// by the end of it. only materials this build owns (allMats) are touched;
// restoreFade runs when the skill ends, and resetUnitGroup re-restores on
// pool reuse, so a fade can never leak into a group's next life.
function applyAtkFade(e, st, t01) {
  const ud = e.obj && e.obj.userData; if (!ud || !ud.allMats) return;
  const strikeT = st.skill.strikeAt / st.total;
  let f = 0;
  if (t01 > strikeT) { const r = (t01 - strikeT) / (1 - strikeT); f = r < .3 ? r / .3 : (r > .8 ? Math.max(0, (1 - r) / .2) : 1); }
  const op = 1 - .75 * f;
  for (const m of ud.allMats) { m.transparent = op < 1; m.opacity = op; }
}
function restoreFade(e) {
  const ud = e.obj && e.obj.userData;
  if (ud && ud.allMats) for (const m of ud.allMats) { m.opacity = 1; m.transparent = false; }
}
// the strike frame arrives: re-validate the target (spec: dead or out of area =
// whiff, the motion still plays out), then land everything the legacy instant
// attack used to land at start — damage, sound, fx, splash/slow/chain, hitStop.
function resolveHit(e) {
  const p = e.pendingHit; if (!p) return;
  const C = e.C, tgt = p.tgt, skill = e.atkState ? e.atkState.skill : null;
  // anim batch 2: a multi-strike skill (reaper_x) resolves once per strike
  // frame. pendingHit survives until the LAST strike; each strike
  // re-validates the target on its own (a strike can whiff while a later one
  // lands) and carries its own dmgMuls fraction of the snapshotted damage —
  // the fractions sum to 1, so the per-attack total is the legacy number.
  const st = e.atkState;
  const nStrikes = st && st.strikes ? st.strikes.length : 1;
  const idx = st ? Math.min(nStrikes - 1, Math.max(0, st.fired - 1)) : 0;
  if (idx >= nStrikes - 1) e.pendingHit = null;
  const reach = C.range + (tgt && tgt.r !== undefined ? tgt.r : e.r || 0);
  const live = !!(tgt && !tgt.dead && dist(e, tgt) <= reach + .45);
  if (p.rec) { if (p.rec.applied === null) p.rec.applied = time; p.rec.strikes.push(time); p.rec.whiff = !live; }
  if (!live) return;
  const dmg = p.dmg * (skill && skill.dmgMuls ? (skill.dmgMuls[idx] ?? 1) : 1);
  if (!(e.team === 1 && e.obj && !e.obj.visible)) sfx(HIT_SFX[e.type] || (C.dmg >= 120 || C.bomb ? 'hitBig' : 'hit'), .07);
  if (e.type === 'giant' && Math.random() < .35) sfx('giantRoar', .5);
  e.revealT = 1.1;
  damage(tgt, dmg, e);
  FX.burst(tgt.x, 1.1, tgt.z, e.team === 0 ? 0x9ec8ff : 0xffa0a8, 5, 3, .3, .7);
  // secondary effects ride the FIRST strike only, exactly as the single
  // legacy hit applied them once (multi-strike types carry none of them).
  if (idx === 0) {
    if (C.splash) for (const o of ents) if (!o.dead && o.team !== e.team && o !== tgt && dist(o, tgt) < C.splash) damage(o, dmg * .5, e);
    if (C.slowHit && tgt.C) tgt.slow = 1.3;
    if (C.chain) { let n = 0; for (const o of ents) { if (n >= 2 || o.dead || o.team === e.team || o === tgt) continue; if (dist(o, tgt) < 4) { damage(o, dmg * .55, e); n++; } } }
  }
  if (skill && skill.hitStop > 0) hitStopT = Math.max(hitStopT, skill.hitStop);
}

function attack(e, tgt) {
  const C = e.C;
  const skill = skillFor(e.type, e.atkCount || 0);
  if (skill) {
    // engine path (melee-heavy family this batch): starting the attack only
    // starts the MOTION. damage waits for the strike frame — see resolveHit,
    // driven by advanceAtk in stepUnit. cooldown and damage numbers untouched;
    // windup+recover fit inside C.cd by the spec's guard (checked in the report).
    e.atkCount = (e.atkCount || 0) + 1;
    e.cd = C.cd; e.atkT = .18;
    let dmg = C.dmg;
    if (C.charge && e.moved > 5) dmg *= 1.6;
    if (C.ambush && !e.usedAmbush) { dmg *= 1.7; e.usedAmbush = true; }
    // anim batch 2: jitter shifts the whole state clock (pose + strikes
    // together) so goblin trios and archer pairs stagger per individual;
    // dashToTarget captures the dive's travel distance at attack start.
    e.atkState = newAtkState(skill, skill.jitter ? Math.random() * skill.jitter : 0);
    e.atkDashMax = skill.dashToTarget ? Math.max(0, dist(e, tgt) - ((tgt && tgt.r) || .5)) : 0;
    const rec = { type: e.type, skill: skill.id, t0: time, strikeAt: skill.strikeAt, applied: null, strikes: [], whiff: false };
    atkTrace.push(rec); if (atkTrace.length > 200) atkTrace.shift();
    e.pendingHit = { tgt, dmg, rec };
    return;
  }
  if (!(e.team === 1 && e.obj && !e.obj.visible)) sfx(HIT_SFX[e.type] || (C.dmg >= 120 || C.bomb ? 'hitBig' : 'hit'), .07);
  if (e.type === 'giant' && Math.random() < .35) sfx('giantRoar', .5);
  e.revealT = 1.1;
  e.cd = C.cd; e.atkT = .18;
  if (e.obj && tgt) { const dx = e.x - tgt.x, dz = e.z - tgt.z, dl = Math.hypot(dx, dz) || 1; e.recoil = { x: dx / dl * .28, z: dz / dl * .28, t: .16 }; }
  let dmg = C.dmg;
  if (C.charge && e.moved > 5) dmg *= 1.6;
  if (C.ambush && !e.usedAmbush) { dmg *= 1.7; e.usedAmbush = true; }
  damage(tgt, dmg, e);
  FX.burst(tgt.x, 1.1, tgt.z, e.team === 0 ? 0x9ec8ff : 0xffa0a8, 5, 3, .3, .7);
  if (C.splash) for (const o of ents) if (!o.dead && o.team !== e.team && o !== tgt && dist(o, tgt) < C.splash) damage(o, dmg * .5, e);
  if (C.slowHit && tgt.C) tgt.slow = 1.3;
  if (C.chain) { let n = 0; for (const o of ents) { if (n >= 2 || o.dead || o.team === e.team || o === tgt) continue; if (dist(o, tgt) < 4) { damage(o, dmg * .55, e); n++; } } }
}

function inVision(x, z) {
  for (const o of ents) {
    if (o.dead || o.team !== 0) continue;
    const r = o.tower ? 13 : 8;
    if (Math.hypot(o.x - x, o.z - z) < r) return true;
  }
  for (const f of FLAMES) if (Math.hypot(f.x - x, f.z - z) < FLAME_R + .5) return true;
  return false;
}
// batch 5 (plan step 1.6): the visibility scans below are O(ents) each, and this used
// to run for every entity on every frame — O(n²) hypot calls per frame for a question
// whose answer cannot visibly change faster than a few times a second. now the scans
// recompute at a staggered cadence: step() hands each unit a turn once every 3 frames
// (a rotating third per frame, ~10-20 Hz depending on frame rate), while the cheap
// per-frame parts — the revealT countdown (unchanged, in seconds) and the camo ring's
// position/pulse — still run every frame in stepUnit.
function recomputeHidden(e) {
  const inB = CONCEAL.some(([bx, bz, br]) => Math.hypot(e.x - bx, e.z - bz) < br);
  const foeNear = ents.some(o => !o.dead && !o.tower && o.team !== e.team && Math.hypot(o.x - e.x, o.z - e.z) < 3);
  const lit = FLAMES.some(f => Math.hypot(f.x - e.x, f.z - e.z) < FLAME_R);
  const towerLit = ents.some(t => t.tower && !t.dead && t.team !== e.team && Math.hypot(t.x - e.x, t.z - e.z) < FLAME_R);
  e.inB = inB;
  e.hid = inB && e.revealT <= 0 && !foeNear && !lit && !towerLit;
  if (e.team === 1) e.obj.visible = !e.hid && inVision(e.x, e.z);
  else if (inB && !e.camo) {
    e.camo = new THREE.Mesh(new THREE.RingGeometry(.7, .95, 32), new THREE.MeshBasicMaterial({ color: 0x66ff88, transparent: true, opacity: .8, side: THREE.DoubleSide, depthWrite: false, blending: THREE.AdditiveBlending }));
    e.camo.rotation.x = -Math.PI / 2; scene.add(e.camo);
  }
}
function updateCamo(e) {
  if (e.camo) { e.camo.visible = !!e.inB; e.camo.position.set(e.x, .12, e.z); e.camo.scale.setScalar(1 + Math.sin(time * 5) * .08); }
}

const CONCEAL = BRUSH.concat(FORESTS);
function stepUnit(e, dt, doVision) {
  if (e.dead) return;
  if (e.spawn > 0) { e.spawn -= dt; const k = Math.max(0, Math.min(1, 1 - e.spawn / .35)); e.obj.scale.setScalar((e.C.scale || 1) * UNIT_SCALE * k); if (e.spawn <= 0) e.obj.scale.setScalar((e.C.scale || 1) * UNIT_SCALE); return; }
  if (e.stun > 0) { e.stun -= dt; return; }
  if (e.slow > 0) e.slow -= dt;
  e.cd -= dt; e.atkT = Math.max(0, e.atkT - dt);
  // anim batch 1: advance the attack scheduler on the same clock the pose uses.
  // (it sits after the stun return, so a stunned attacker's windup — and his
  // strike — pause with him, exactly as the spec's interrupt rule intends.)
  if (e.atkState) { const ev = advanceAtk(e.atkState, dt); if (ev === 'strike') resolveHit(e); else if (ev === 'done') { if (e.atkState.skill.fade) restoreFade(e); e.atkState = null; e.atkDash = 0; e.atkY = 0; e.atkDashMax = 0; } }
  const C = e.C;
  e.revealT = Math.max(0, (e.revealT || 0) - dt);   // batch 5: countdown stays per-frame; only the scans stagger
  if (doVision) recomputeHidden(e);
  if (e.team !== 1) updateCamo(e);
  if (C.heal) for (const o of ents) {
    if (o === e || o.dead || o.tower || o.team !== e.team || o.hp >= o.maxhp) continue;
    if (dist(o, e) < 3.6) { o.hp = Math.min(o.maxhp, o.hp + C.heal * dt); if (Math.random() < dt * 6) FX.spawn(o.x, 1.4, o.z, 0, 1.2, 0, 0x7dffb0, .6, .5); }
  }
  let tgt = e.target;
  if (!tgt || tgt.dead || dist(e, tgt) > 9) tgt = nearestFoe(e, C.buildings ? 30 : 7.5, C.buildings);
  if (!tgt) tgt = laneTower(e);
  e.target = tgt;
  if (!tgt) return;
  const reach = C.range + (tgt.r || e.r || 0);
  const d = dist(e, tgt);
  if (d > reach) {
    const sp = C.speed * (e.slow > 0 ? .45 : 1) * dt;
    const ang = Math.atan2(tgt.x - e.x, tgt.z - e.z);
    let nx = e.x + Math.sin(ang) * sp, nz = e.z + Math.cos(ang) * sp, face = ang;
    if (!C.flying && waterAt(nx, nz)) {
      // deep water: ground units make for the nearest ford, or slide along a lake bank
      let bx = CROSSINGS[0];
      for (const cx of CROSSINGS) if (Math.abs(cx - e.x) < Math.abs(bx - e.x)) bx = cx;
      const side = e.z >= riverC(e.x) ? 1 : -1, atFord = Math.abs(bx - e.x) < CROSS_HW * .6;
      const ang2 = Math.atan2(bx - e.x, atFord ? riverC(bx) - e.z : riverC(bx) + side * (RIVER_HW + .9) - e.z);   // follow the bank to the ford, then cross
      nx = e.x + Math.sin(ang2) * sp; nz = e.z + Math.cos(ang2) * sp; face = ang2;
      if (waterAt(nx, nz)) {       // walk along the bank toward the ford, never into the water
        const dx = Math.sign(bx - e.x) * sp;
        if (Math.abs(bx - e.x) > .3 && !waterAt(e.x + dx, e.z)) { nx = e.x + dx; nz = e.z; face = dx > 0 ? Math.PI / 2 : -Math.PI / 2; }
      }
      if (waterAt(nx, nz) && waterAt(e.x, e.z)) { nx = e.x + Math.sin(ang2) * sp; nz = e.z + Math.cos(ang2) * sp; face = ang2; }   // already in the shallows: wade straight to the ford
      else if (waterAt(nx, nz)) {
        face = ang;
        const sx = e.x + Math.sin(ang) * sp;
        if (!waterAt(sx, e.z)) { nx = sx; nz = e.z; }
        else { const sz = e.z + Math.cos(ang) * sp; if (!waterAt(e.x, sz)) { nx = e.x; nz = sz; } else {
          // boxed in against a lake: walk round its bank on the side that leads toward the target
          nx = e.x; nz = e.z;
          for (const [lx, lz, lr] of LAKES) {
            const dx = e.x - lx, dz = e.z - lz, dd = Math.hypot(dx, dz) || .001;
            if (dd > lr + 1.6) continue;
            let tx = -dz / dd, tz = dx / dd; if (tx * (tgt.x - e.x) + tz * (tgt.z - e.z) < 0) { tx = -tx; tz = -tz; }
            const ox = (dx / dd) * .25 * sp, oz = (dz / dd) * .25 * sp;   // a little outward so it never slides into the water
            const cx2 = e.x + tx * sp + ox, cz2 = e.z + tz * sp + oz;
            if (!waterAt(cx2, cz2)) { nx = cx2; nz = cz2; face = Math.atan2(tx, tz); }
            break;
          }
        } }
      }
    }
    e.x = nx; e.z = nz;
    e.moved += sp; e.walk += sp;
    e.obj.rotation.y = face;
  } else if (e.cd <= 0) attack(e, tgt);
  e.obj.position.set(e.x, (e.C.flying ? 2.2 + Math.sin(time * 2 + e.obj.userData.animT) * .18 : 0) + (e.atkY || 0), e.z);
  if (e.atkDash) { const ry = e.obj.rotation.y, dm = e.atkDashMax || 1; e.obj.position.x += Math.sin(ry) * e.atkDash * dm; e.obj.position.z += Math.cos(ry) * e.atkDash * dm; }
  const ud = e.obj.userData;
  const moving = d > reach;
  // anim batch 1 (step 2.1): crossfade weight, lerped over ~0.15s — shared by the
  // clip path and the procedural layer below, so both fade in/out together.
  e.walkW = Math.max(0, Math.min(1, (e.walkW || 0) + (moving ? dt : -dt) / .15));
  if (ud.mixer) {
    // the Walk clip now runs at the speed the feet need (attacks.js STRIDE:
    // timeScale = speed / (authored stride x body scale)) — no more foot
    // sliding, and a slowed unit's clip slows with its body.
    if (ud.acts && ud.acts.Walk) { ud.acts.Walk.weight = e.walkW; ud.acts.Walk.timeScale = (e.walkTS || 1) * (e.slow > 0 ? .45 : 1); }
    if (ud.acts && ud.acts.Idle) ud.acts.Idle.weight = 1 - e.walkW;
    ud.mixer.update(dt);
    if (e.atkState) applyAtkPose(e);
  }
  const L = e.obj.userData.limbs;
  if (L) {
    const sw = Math.sin(e.walk * 6) * (d > reach ? .5 : .12);
    L.legL.rotation.x = sw; L.legR.rotation.x = -sw;
    L.armL.rotation.x = -sw * .7; L.armR.rotation.x = sw * .7 + (e.atkT > 0 ? -1.1 : 0);
    // procedural layer: body bob on the stride clock (same walkTS / WALK_DUR as
    // the clip, so the bob lands on the footsteps) + a forward lean that grows
    // with the crossfade. per-type weight lives in attacks.js LOCO.
    const lc = locoOf(e.type);
    if (ud.bodyBaseY === undefined) ud.bodyBaseY = L.body.position.y;
    e.bobPh = (e.bobPh || 0) + (moving ? dt * (e.walkTS || 1) / WALK_DUR * Math.PI * 2 : 0);
    L.body.position.y = ud.bodyBaseY + Math.abs(Math.sin(e.bobPh)) * lc.bob * e.walkW;
    L.body.rotation.x = lc.lean * e.walkW;
  }
}

function castSpell(k, team, x, z) {
  const C = CARDS[k];
  ring(scene, x, z, C.color, C.r * 1.6, .5);
  FX.burst(x, .8, z, C.color, 26, 7, .6, 1.3);
  for (const o of ents) {
    if (o.dead || o.team === team) continue;
    if (dist(o, { x, z }) < C.r + (o.r || 0)) { damage(o, C.dmg, null); if (C.stun && o.C) o.stun = C.stun; }
  }
}

function play(k, team, x, z) {
  const C = CARDS[k]; if (!C || mana[team] < C.cost || over) return false;
  if (C.kind === 'unit') {
    const zz = Math.max(Math.min(Math.abs(z), CAPZ), ZONE) * (team === 0 ? 1 : -1);
    const xx = Math.max(-CAPX, Math.min(CAPX, x));
    for (let i = 0; i < C.n; i++) {
      const ox = C.n > 1 ? (i - (C.n - 1) / 2) * 1.0 : 0, oz = C.n > 1 ? (i % 2) * .6 : 0;
      const [px, pz] = C.flying ? [Math.max(-CAPX, Math.min(CAPX, xx + ox)), zz + oz] : dryPoint(Math.max(-CAPX, Math.min(CAPX, xx + ox)), zz + oz);
      spawnUnit(k, team, px, pz, i * .08);
    }
    ring(scene, xx, zz, team === 0 ? 0x2f7cff : 0xff3b4a, 1.6, .45);
  } else {
    const zz = team === 0 ? Math.min(z, -ZONE) : Math.max(z, ZONE);
    castSpell(k, team, Math.max(-W, Math.min(W, x)), Math.max(-L, Math.min(L, zz)));
  }
  mana[team] -= C.cost;
  if (C.kind === 'spell') sfx(k === 'fireball' ? 'castFire' : k === 'zap' ? 'castLightning' : 'castMagic', .1); else if (team === 0) sfx('play', .05);
  return true;
}

// ---------- AI
// difficulty: 1 easy, 2 normal, 3 hard. Saved in localStorage, ?level=1|2|3 overrides.
let LEVEL = +(Q.get('level') || (() => { try { return localStorage.getItem('arena.level'); } catch (e) { return 0; } })() || 1);
if (![1, 2, 3].includes(LEVEL)) LEVEL = 1;
const LV = { 1: { think: 1.7, phase: -1, spells: false, cap: -1, mana: .85 }, 2: { think: 1.0, phase: 0, spells: true, cap: 0, mana: 1.0 }, 3: { think: .6, phase: 1, spells: true, cap: 1, mana: 1.12 } };
function setLevel(n) { LEVEL = n; try { localStorage.setItem('arena.level', String(n)); } catch (e) { /* private mode */ } }
let aiT = 6; const aiLane = [0, 0];
function aiStep(dt, team = 1) {
  if (over || NOAI) return;
  aiT -= dt; if (aiT > 0) return;
  const dir = team === 0 ? 1 : -1;               // own side of the field
  const lv = LV[LEVEL];
  const fin = time >= DUR - 60 && !Q.has('nopush');   // final minute: every bot spends its double mana and attacks
  const ph = Math.max(fin ? (LEVEL === 1 ? 1 : 2) : 0, Math.min(2, (time < 60 ? 0 : time < 120 ? 1 : 2) + lv.phase)); // difficulty phase, shifted by level
  const M = mana[team];
  const pool = Object.keys(CARDS).filter(k => CARDS[k].cost <= M);
  if (!pool.length) { aiT = .4; return; }
  const units = pool.filter(k => CARDS[k].kind === 'unit');
  const spells = pool.filter(k => CARDS[k].kind === 'spell');
  const mine = ents.filter(e => !e.dead && e.team === team && !e.tower);

  // threats: enemy units that crossed onto my half
  const threats = ents.filter(e => !e.dead && e.team !== team && !e.tower && e.z * dir > 0);
  const clampZ = z => team === 1 ? Math.max(-(L - .6), Math.min(-3, z)) : Math.min(L - .6, Math.max(3, z));
  const clampX = x => Math.max(-CAPX, Math.min(CAPX, x));

  // 1. spell a cluster of three or more
  if (spells.length && ph >= 1 && lv.spells) {
    for (const t of threats) {
      const cl = threats.filter(o => Math.hypot(o.x - t.x, o.z - t.z) < 3.2);
      if (cl.length >= 3) {
        const cx = cl.reduce((a, o) => a + o.x, 0) / cl.length, cz = cl.reduce((a, o) => a + o.z, 0) / cl.length;
        play(spells[0], team, clampX(cx), clampZ(cz)); aiT = 1.4 + Math.random(); return;
      }
    }
  }

  // 2. defend: answer the deepest threat in its own lane
  if (threats.length && units.length && (ph > 0 || time > 25)) {
    const t = threats.reduce((a, b) => (b.z * dir > a.z * dir ? b : a));
    const sc = k => { const C = CARDS[k]; let s = 0;
      if (C.ranged && !t.C.ranged) s += 2;
      if (!C.ranged && t.C.ranged) s += 1;
      if (C.splash) s += 1;
      if (C.cost <= 3) s += 1;
      if (t.C.scale > 1.3 && C.shield) s += 2;
      return s; };
    const pick = units.slice().sort((a, b) => sc(b) - sc(a))[0];
    play(pick, team, clampX(t.x * .9 + (Math.random() - .5) * 2), clampZ(t.z + dir * 2.6));
    aiT = ((ph === 0 ? 2.4 : ph === 1 ? 1.3 : .9) + Math.random() * .8) * lv.think; return;
  }

  // 3. push: reinforce the lane that already has my units, else the weaker lane
  if (units.length) {
    const cap = (ph === 0 ? 3 : ph === 1 ? 5 : 7) + lv.cap + (fin ? (LEVEL === 1 ? 2 : 5) : 0);
    if (mine.length >= cap) { aiT = .8; return; }
    if (!fin && M < 5 && Math.random() < .5) { aiT = .7; return; }
    let lane = 0;
    if (mine.length) lane = mine.reduce((a, o) => a + o.x, 0) / mine.length > 0 ? 1 : -1;
    else lane = Math.random() < .5 ? -1 : 1;
    if (fin && time < DUR - 52) aiLane[team] = lane;
    if (fin && aiLane[team]) lane = aiLane[team];
    const C = fin ? units.slice().sort((a, b) => CARDS[b].cost - CARDS[a].cost)[0] : units[Math.floor(Math.random() * units.length)];   // final minute: the heaviest affordable card, one lane
    const x = clampX(lane * (15 + Math.random() * 3));
    const z = clampZ(dir * (fin ? ZONE + 1 + Math.random() * 3 : CAPZ * .92 + Math.random() * 3));   // final minute: drop at the river so troops arrive before time runs out
    play(C, team, x, z);
    aiT = fin ? (1.2 + Math.random() * .9) * (LEVEL === 1 ? 1.5 : LEVEL === 2 ? 1.0 : .8) : (ph === 0 ? 4.2 + Math.random() * 1.8 : ph === 1 ? 2.2 + Math.random() * 1.2 : 1.2 + Math.random() * .8) * lv.think;
    return;
  }
  aiT = .6;
}

// ---------- step

let waveT = 4;
const WAVE_POOL = ['goblins', 'archers', 'lancer', 'bomber', 'knight', 'bulwark', 'reaper', 'giant'];
function spawnWave() {
  // the field stays busy, not bottomless: past this many live units the wave is skipped
  const live = ents.filter(e => !e.tower && !e.dead).length;
  if (live >= 34) return;
  const lanes = [-13, 0, 13];
  for (const tm of [0, 1]) {
    const lane = lanes[Math.floor(Math.random() * 3)] + (Math.random() - .5) * 4;
    const kind = WAVE_POOL[Math.floor(Math.random() * WAVE_POOL.length)];
    const n = 2 + Math.floor(Math.random() * 2);
    const z0 = tm === 0 ? 15 : -15;
    for (let i = 0; i < n; i++) spawnUnit(kind, tm, lane + (i - 1) * 2.4, z0 + (i % 2) * 1.8, i * .14);
  }
}
let visPhase = 0;   // batch 5: which third of the field gets its vision scans this frame
function step(dt) {
  if (over) return;
  time += dt;
  const SURGE = time >= DUR - 60 ? 2 : 1;   // final minute: double mana income
  if (SURGE === 2 && !surgeShown) { surgeShown = true; const s = document.getElementById('surge'); if (s) { s.classList.add('on'); setTimeout(() => s.classList.remove('on'), 2600); } }
  const sgEl = document.getElementById('manawrap'); if (sgEl) sgEl.classList.toggle('surge', SURGE === 2);
  mana[0] = Math.min(10, mana[0] + dt * MANA_RATE * SURGE);
  mana[1] = Math.min(10, mana[1] + dt * MANA_RATE * LV[LEVEL].mana * SURGE);
  visPhase = (visPhase + 1) % 3;   // batch 5: rotating third for the vision/hiding scans
  let visIdx = 0;
  waveT -= dt;
  if (waveT <= 0) { waveT = (Q.has('waves') ? 5 : 7) + Math.random() * 4; spawnWave(); }
  for (const e of ents) {
    if (e.dead) continue;
    if (e.tower) {
      e.team = e.owner;
      if (e.garrison.length) {
        e.defCd -= dt;
        if (e.defCd <= 0) {
          e.defCd = 1.1;
          for (const g of e.garrison) {
            const t = nearestFoe(e, g.range, false);
            if (t) { damage(t, g.dmg, e); FX.burst(t.x, 1.0, t.z, 0x9ec8ff, 4, 3, .3, .6); break; }
          }
        }
      }
      e.cd -= dt;
      if (e.cd <= 0) {
        const t = nearestFoe(e, 10.5, false);
        if (t) { e.cd = 1.0; damage(t, 60, e); FX.burst(t.x, 1.2, t.z, 0xffe0a0, 5, 3, .3, .7); }
      }
      continue;
    }
    stepUnit(e, dt, (visIdx++ % 3) === visPhase);
  }
  aiStep(dt, 1);
  if (pendingTower) { pendingTimer -= dt; if (pendingTimer <= 0) resolveChoice(pendingTower, 'raze'); }
  updateFlames(dt);
  fogTick -= dt;
  if (fogTick <= 0) {
    fogTick = .1;
    const src = [];
    visionSrc = src;
    for (const o of ents) { if (o.dead || o.team !== 0) continue; src.push({ x: o.x, z: o.z, r: visionOf(o) }); }
    for (const f of FLAMES) src.push({ x: f.x, z: f.z, r: FLAME_R + .5 });
    for (const rv of REVEALS) src.push({ x: rv.x, z: rv.z, r: rv.r });
    // the front advances a little as friendly units push into the far half and recedes when
    // they fall back. moderate on purpose: small steps, never a sweep
    let deepest = 0;
    for (const o of ents) if (!o.dead && o.team === 0 && !o.tower) deepest = Math.max(deepest, -o.z);
    fog.setFront(24 + Math.max(-4, Math.min(4, (deepest - 6) * 0.18)));
    const pl = [];
    for (const o of ents) if (o.tower && o.team === 1 && !o.dead) pl.push({ x: o.x, z: o.z, k: o.seen ? 0.28 : 1 });
    fog.setPlumes(pl);
    fog.update(src);
  }
  enemyVision();
  updateReveals(dt);
  if (scoutReady < 1) { scoutT -= dt; if (scoutT <= 0) { scoutReady = 1; scoutT = 0; renderHand(); } }
  FX.update(dt); updateRings(dt);
  if (time >= DUR) end(crowns[0] > crowns[1] ? 0 : crowns[1] > crowns[0] ? 1 : -1);
  updHUD();
}

function end(w) {
  if (over) return;
  over = true; winner = w; ambienceStop();
  sfx(w === 0 ? 'win' : 'lose', .5);
  const el = document.getElementById('msg');
  el.classList.add('on');
  el.querySelector('h1').textContent = w === 0 ? 'كسبت!' : w === 1 ? 'خسرت' : 'تعادل';
}

// ---------- first-match coach: what mana is, what tapping a card does
let coachStep = Q.has('nocoach') ? 9 : 0;
function coach(step) {
  if (step <= coachStep && step !== 0) return;
  coachStep = step;
  const c = document.getElementById('coach'), w = document.getElementById('manawrap');
  const T = ['المانا بتتشحن لوحدها. كل كارت ليه تكلفة، والكارت بيشتغل لما المانا تكفيه', 'اضغط على مكان في ساحتك (النصف القريب) عشان تنزل القوة', 'برافو! كمل، المانا بترجع تتشحن', 'لو ضغطت على برج من أبراجك وانت مختار كارت قوة، القوة بتتحصن على البرج وبتدافع عنه'];
  if (!c) return;
  const hn = document.getElementById('hint'); if (hn) hn.style.display = step < 4 ? 'none' : '';
  if (step >= 4) { c.classList.remove('on'); w && w.classList.remove('pulse'); document.querySelectorAll('.card.hl').forEach(e => e.classList.remove('hl')); return; }
  c.firstElementChild.textContent = T[step]; c.classList.add('on');
  if (w) w.classList.toggle('pulse', step === 0);
  if (step === 2) setTimeout(() => coach(3), 2600);
  if (step === 3) setTimeout(() => { if (coachStep === 3) coach(4); }, 15000);
}
window.__coach = coach;
// ---------- HUD
let visionSrc = [];
let deck = DECK.slice().sort(() => Math.random() - .5);
let hand = deck.splice(0, 4);
let selected = -1;
const handEl = document.getElementById('hand');

function renderHand() {
  handEl.innerHTML = '';
  hand.forEach((k, i) => {
    const C = CARDS[k];
    const d = document.createElement('div');
    d.className = 'card' + (i === selected ? ' sel' : '') + (mana[0] < C.cost ? ' off' : '');
    d.style.setProperty('--c', '#' + C.color.toString(16).padStart(6, '0'));
    d.dataset.i = i;
    d.innerHTML = `<div class="cost">${C.cost}</div><div class="ic">${PORTRAITS[k] ? `<img class="pt" src="${PORTRAITS[k]}" alt="">` : C.ic}</div><div class="nm">${C.name}</div>`;
    handEl.appendChild(d);
  });
  const fc = document.createElement('div');
  fc.className = 'card fc' + (flameArmed ? ' sel' : '') + (flameReady < 1 ? ' off' : '');
  fc.style.setProperty('--c', '#ff7a1f');
  fc.innerHTML = `<div class="cost">${flameReady >= 1 ? 0 : Math.ceil(flameT)}</div><div class="ic"><span class="flm"></span></div><div class="nm">شعلة</div>`;

  handEl.appendChild(fc);
  const sc = document.createElement('div');
  sc.className = 'card fc' + (scoutArmed ? ' sel' : '') + (scoutReady < 1 || mana[0] < SCOUT_COST ? ' off' : '');
  sc.style.setProperty('--c', '#7fd8ff');
  sc.innerHTML = `<div class="cost">${scoutReady >= 1 ? SCOUT_COST : Math.ceil(scoutT)}</div><div class="ic">🔭</div><div class="nm">كشاف</div>`;

  handEl.appendChild(sc);
}
// the deck row owns its gestures. pointer events were not enough on his phone: the browser
// took the horizontal drag as a page gesture before the handler ever saw a move, so the row
// now listens to touch events directly, cancels them, and has arrows as a fallback that works
// no matter what the browser does with gestures.
let hd = null;
const CARD_STEP = 62;
const handPrev = document.getElementById('handPrev');
const handNext = document.getElementById('handNext');
function handSelect(i) {
  const n = hand.length;
  if (!n) return;
  i = Math.max(0, Math.min(n - 1, i));
  selected = i; flameArmed = false; scoutArmed = false;
  if (coachStep < 1) coach(1);
  renderHand();
}
function handStep(d) {
  const base = selected < 0 ? (d > 0 ? -1 : hand.length) : selected;
  handSelect(base + d);
}
handPrev.addEventListener('touchstart', ev => { ev.preventDefault(); handStep(-1); }, { passive: false });
handPrev.addEventListener('click', ev => { ev.preventDefault(); handStep(-1); });
handNext.addEventListener('touchstart', ev => { ev.preventDefault(); handStep(1); }, { passive: false });
handNext.addEventListener('click', ev => { ev.preventDefault(); handStep(1); });

function handIndexAt(x, y) {
  const els = [...handEl.children];
  for (let i = 0; i < els.length; i++) {
    const r = els[i].getBoundingClientRect();
    if (x >= r.left - 2 && x <= r.right + 2 && y >= r.top - 14 && y <= r.bottom + 14) return i;
  }
  let best = -1, bd = 1e9;
  for (let i = 0; i < els.length; i++) {
    const r = els[i].getBoundingClientRect();
    const d = Math.hypot(x - (r.left + r.width / 2), y - (r.top + r.height / 2));
    if (d < bd) { bd = d; best = i; }
  }
  return bd < 90 ? best : -1;
}
function handStart(x, y) {
  hd = { x0: x, y0: y, i0: handIndexAt(x, y), moved: 0, steps: 0, base: selected };
}
function handMove(x, y) {
  if (!hd) return;
  const dx = x - hd.x0, dy = y - hd.y0;
  const d = Math.hypot(dx, dy);
  if (d > hd.moved) hd.moved = d;
  if (hd.moved < 10) return;
  const steps = Math.round(dx / CARD_STEP);
  if (steps !== hd.steps) {
    hd.steps = steps;
    const n = hand.length;
    if (n) {
      const base = hd.base < 0 ? (steps > 0 ? -1 : n) : hd.base;
      const next = Math.max(0, Math.min(n - 1, base + steps));
      if (next !== selected) { selected = next; flameArmed = false; scoutArmed = false; if (coachStep < 1) coach(1); renderHand(); }
    }
  }
}
function handEnd() {
  if (!hd) return;
  const tap = hd.moved < 12, i = hd.i0;
  hd = null;
  if (!tap || i < 0) return;
  const n = hand.length;
  if (i < n) { selected = selected === i ? -1 : i; flameArmed = false; if (selected >= 0 && coachStep < 1) coach(1); }
  else if (i === n) { if (flameReady >= 1) { flameArmed = !flameArmed; selected = -1; } }
  else if (i === n + 1) { if (scoutReady >= 1 && mana[0] >= SCOUT_COST) { scoutArmed = !scoutArmed; selected = -1; flameArmed = false; } }
  renderHand();
}
handEl.addEventListener('touchstart', ev => {
  if (!ev.touches.length) return;
  ev.preventDefault();
  const t = ev.touches[0];
  handStart(t.clientX, t.clientY);
}, { passive: false });
handEl.addEventListener('touchmove', ev => {
  if (!hd || !ev.touches.length) return;
  ev.preventDefault();
  const t = ev.touches[0];
  handMove(t.clientX, t.clientY);
}, { passive: false });
handEl.addEventListener('touchend', ev => { ev.preventDefault(); handEnd(); }, { passive: false });
handEl.addEventListener('touchcancel', () => { hd = null; }, { passive: true });
// mouse and pen still work through pointer events; touch is handled above
handEl.addEventListener('pointerdown', ev => {
  if (ev.pointerType === 'touch') return;
  ev.preventDefault();
  handStart(ev.clientX, ev.clientY);
  try { handEl.setPointerCapture(ev.pointerId); } catch (e) {}
});
handEl.addEventListener('pointermove', ev => { if (ev.pointerType === 'touch') return; handMove(ev.clientX, ev.clientY); });
handEl.addEventListener('pointerup', ev => { if (ev.pointerType === 'touch') return; handEnd(); });

function updHUD() {
  document.getElementById('timer').textContent = `${Math.floor(Math.max(0, DUR - time) / 60)}:${String(Math.max(0, Math.floor(DUR - time) % 60)).padStart(2, '0')}`;
  document.getElementById('score').innerHTML = `<span class="me">${crowns[0]}</span><span style="opacity:.5">-</span><span class="foe">${crowns[1]}</span>`;
  document.getElementById('mana').style.width = (mana[0] / 10 * 100) + '%';
  const ml = document.getElementById('manalab'); if (ml) ml.textContent = 'المانا ' + Math.floor(mana[0]);
  [...handEl.children].forEach((el, i) => { const C = CARDS[hand[i]]; if (C) el.classList.toggle('off', mana[0] < C.cost); });
  const fcEl = handEl.querySelector('.fc');
  if (fcEl) {
    const ready = flameReady >= 1;
    fcEl.classList.toggle('off', !ready);
    fcEl.classList.toggle('sel', flameArmed);
    const cost = fcEl.querySelector('.cost'); if (cost) cost.textContent = ready ? '0' : String(Math.ceil(flameT));
  }
}

// ---------- input
const ray = new THREE.Raycaster(), ndc = new THREE.Vector2(), plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0), hit = new THREE.Vector3();
addEventListener('pointerdown', unlockAudio, { once: true });
renderer.domElement.addEventListener('pointerdown', ev => {
  if (over) return;
  ndc.x = (ev.clientX / innerWidth) * 2 - 1;
  ndc.y = -(ev.clientY / innerHeight) * 2 + 1;
  ray.setFromCamera(ndc, camera);
  if (!ray.ray.intersectPlane(plane, hit)) return;
  if (scoutArmed && scoutReady >= 1 && mana[0] >= SCOUT_COST) {
    placeReveal(Math.max(-W, Math.min(W, hit.x)), Math.max(-L, Math.min(L, hit.z)));
    mana[0] -= SCOUT_COST; scoutReady = 0; scoutT = SCOUT_CD; scoutArmed = false; renderHand(); return;
  }
  if (flameArmed && flameReady >= 1) {
    placeFlame(Math.max(-W, Math.min(W, hit.x)), Math.max(-L, Math.min(L, hit.z)));
    flameReady = 0; flameT = FLAME_CHARGE; flameArmed = false; renderHand(); return;
  }
  if (selected < 0) return;
  const k = hand[selected];
  if (CARDS[k] && CARDS[k].kind === 'unit') {
    const t = ents.find(e => e.tower && !e.king && e.owner === 0 && e.garrison.length < 3 && Math.hypot(e.x - hit.x, e.z - hit.z) < e.r * 1.15);
    if (t && mana[0] >= CARDS[k].cost) {
      mana[0] -= CARDS[k].cost; fillSlot(t, k);
      ring(scene, t.x, t.z, 0x2f7cff, 1.9, .5);
      FX.burst(t.x, 3.4, t.z, 0x9ec8ff, 8, 4, .4, .8);
      deck.push(k); hand[selected] = deck.shift(); selected = -1; renderHand();
      if (coachStep < 4) coach(4);
      return;
    }
    if (t && coachStep < 4) coach(4);
  }
  if (play(k, 0, hit.x, hit.z)) {
    deck.push(k); hand[selected] = deck.shift(); selected = -1; if (coachStep < 2) coach(2); renderHand();
  }
});

// ---------- pre-match deck screen
let started = Q.has('skipdeck');
const guardPick = { '-1': 'wizard', '1': 'archers' };
function applyGuards() {
  for (const t of ents) {
    if (!t.tower || t.king || t.team !== 0) continue;
    t.garrison = [];
    (t.obj.userData.figs || []).forEach(f => { f.visible = false; });
    fillSlot(t, guardPick[t.side > 0 ? '1' : '-1']);
  }
}
function paintLevels() {
  document.querySelectorAll('#levels button').forEach(b => {
    b.classList.toggle('sel', +b.dataset.lv === LEVEL);
    b.onclick = ev => { ev.preventDefault(); setLevel(+b.dataset.lv); paintLevels(); };
  });
}
function buildDeckScreen() {
  paintLevels();
  const wrap = document.getElementById('deck');
  if (!wrap) return;
  const kinds = ['archers', 'wizard', 'knight', 'giant', 'lancer', 'bulwark'];
  for (const side of ['-1', '1']) {
    const row = wrap.querySelector('[data-side="' + side + '"]');
    if (!row) continue;
    row.innerHTML = '';
    for (const k of kinds) {
      const b = document.createElement('button');
      b.className = 'g' + (guardPick[side] === k ? ' sel' : '');
      b.innerHTML = '<span class="ic">' + (PORTRAITS[k] ? '<img src="' + PORTRAITS[k] + '">' : CARDS[k].ic) + '</span><span class="nm">' + CARDS[k].name + '</span>';
      b.addEventListener('click', ev => { ev.preventDefault(); guardPick[side] = k; buildDeckScreen(); });
      row.appendChild(b);
    }
  }
}
function startMatch() {
  if (started) return;
  started = true; ambienceStart();
  const d = document.getElementById('deck');
  if (d) d.classList.remove('on');
  applyGuards();
  renderHand();
  if (coachStep < 9) { coachStep = -1; coach(0); }
}

// ---------- health bars: one pooled DOM element per live entity, drawn over the canvas
const HIT_T = .26;
const barsRoot = document.getElementById('bars');
const barPool = [];
const _bv = new THREE.Vector3();
let _sx = 0, _sy = 0, _sz = 0;
function projectPt(x, y, z) {
  _bv.set(x, y, z).project(camera);
  _sx = (_bv.x + 1) * .5 * innerWidth;
  _sy = (1 - _bv.y) * .5 * innerHeight;
  _sz = _bv.z;
}
function barFor(e) {
  if (e.bar) return e.bar;
  let b = barPool.pop();
  if (!b) {
    const el = document.createElement('div'); el.className = 'hb';
    const fill = document.createElement('i');
    el.appendChild(fill); barsRoot.appendChild(el);
    b = { el, fill, col: '', w: 0, h: 0 };
  }
  e.bar = b;
  return b;
}
function dropBar(e) {
  const b = e.bar;
  if (!b) return;
  e.bar = null;
  if (b.el.style.display !== 'none') b.el.style.display = 'none';
  if (barPool.length < 90) barPool.push(b);
}
function updateBars() {
  const W = innerWidth, H = innerHeight;
  for (const e of ents) {
    if (e.dead) { if (e.bar) dropBar(e); continue; }
    const frac = e.hp > 0 ? e.hp / e.maxhp : 0;
    let worldW, worldH, thick, gap, minW, show, rim = 0;
    if (e.tower) {
      show = e.seenDmg || e.hitT > 0 || frac < 1;
      worldW = e.king ? 5.6 : 4.2;
      worldH = e.king ? 8.6 : 6.7;
      thick = e.king ? 4 : 7; gap = 6; minW = 24; rim = e.king ? 4.2 : 3.0;
    } else {
      const s = (e.C && e.C.scale) || 1;
      show = frac < .999;
      worldW = 1.35 * s;
      worldH = 2.35 * s;
      thick = 4; gap = 4; minW = 12;
    }
    if (!show) { if (e.bar) dropBar(e); continue; }
    projectPt(e.x, worldH, e.z);
    if (_sz > 1) { if (e.bar) dropBar(e); continue; }
    const sx = _sx, y0 = _sy;
    projectPt(e.x, worldH + 1, e.z);
    let w = worldW * Math.abs(y0 - _sy);
    if (w < minW) w = minW; else if (w > 150) w = 150;
    // a tower is round and seen from above: anchor over its far rim so the bar clears the battlements
    let yBar = y0;
    if (rim) { projectPt(e.x, worldH, e.z - rim); if (_sy < yBar) yBar = _sy; }
    if (sx < -60 || sx > W + 60 || yBar < -30 || yBar > H + 40) { if (e.bar) dropBar(e); continue; }
    const b = barFor(e);
    const wpx = w | 0;
    if (b.w !== wpx || b.h !== thick) {
      b.el.style.width = wpx + 'px'; b.el.style.height = thick + 'px';
      b.w = wpx; b.h = thick;
    }
    const col = e.tower ? (e.team === 0 ? '#3d86ff' : '#ff4d5c') : (e.team === 0 ? '#6aa6ff' : '#ff7d89');
    if (b.col !== col) { b.fill.style.background = col; b.col = col; }
    b.el.style.left = (sx | 0) + 'px';
    b.el.style.top = ((yBar - thick - gap) | 0) + 'px';
    b.fill.style.width = (frac >= .999 ? 100 : frac < .03 ? 3 : frac * 100).toFixed(1) + '%';
    // a bar sinks into the smoke with the unit it belongs to: the same density number that
    // thickens the billboards in front of it fades the bar, so nothing switches on or off
    // an enemy bar is hidden while its unit is in the smoke and appears the moment the unit
    // is inside a lit area. no partial fade: the smoke in front of it is the concealment.
    const dn = fog.densityAt(e.x, e.z, visionSrc);
    const vis = e.team === 0 ? 1 : (dn < 0.35 ? 1 : 0);
    if (!vis) { if (b.el.style.display !== 'none') b.el.style.display = 'none'; }
    else if (b.el.style.display !== 'block') b.el.style.display = 'block';
  }
  for (const r of REVEALS) {
    projectPt(r.x, 3.0, r.z);
    const off = _sz > 1 || _sx < -40 || _sx > W + 40;
    r.el.style.display = off ? 'none' : 'block';
    if (!off) { r.el.style.left = (_sx | 0) + 'px'; r.el.style.top = (_sy | 0) + 'px'; }
  }
}

// hit feedback on the tower body: shake, a short scale kick and a brief additive flash shell
function towerFx(dt) {
  for (const e of ents) {
    if (!e.tower || e.hitT <= 0) continue;
    e.hitT -= dt;
    if (e.hitT <= 0) {
      e.hitT = 0; e.shakeAmp = 0;
      e.obj.position.set(e.x, 0, e.z); e.obj.scale.setScalar((e.C && e.C.scale || 1) * UNIT_SCALE);
      if (e.shell) { e.shell.visible = false; e.shell.material.opacity = 0; }
      continue;
    }
    const k = e.hitT / HIT_T, a = e.shakeAmp * k;
    e.obj.position.x = e.x + Math.sin(e.hitT * 110) * a;
    e.obj.position.z = e.z + Math.cos(e.hitT * 88) * a * .7;
    e.obj.scale.setScalar((e.C && e.C.scale || 1) * UNIT_SCALE * (1 + k * .022));
    if (e.shell) { e.shell.visible = true; e.shell.material.opacity = k * .38; }
  }
}


// per-unit vision: towers see far, ranged units see further, champions widest
const VISION_BY_KIND = { giant: 8.5, bulwark: 7.5, knight: 7, lancer: 8, wizard: 9.5, archers: 10, shadow: 10.5, bomber: 7.5, goblins: 8, thunderbird: 11, mender: 8, skeleton: 7 };
function visionOf(o) {
  if (o.tower) return o.king ? 13.5 : 11;
  return (o.C && VISION_BY_KIND[o.type]) || 7.5;
}
function enemyVision() {
  const on = fogOn();
  const friends = [];
  for (const o of ents) if (!o.dead && o.team === 0) friends.push(o);
  for (const e of ents) {
    if (e.dead || e.team === 0) continue;
    // no fog, no concealment: every structure and unit is drawn
    if (!on) { e.seen = true; if (e.obj) e.obj.visible = true; if (e.ghost) e.ghost.visible = false; continue; }
    let seen = false;
    for (const f of friends) {
      const R = visionOf(f);
      if (Math.abs(e.x - f.x) < R && Math.abs(e.z - f.z) < R && Math.hypot(e.x - f.x, e.z - f.z) < R) { seen = true; break; }
    }
    if (!seen) for (const rv of REVEALS) { if (Math.hypot(e.x - rv.x, e.z - rv.z) < rv.r) { seen = true; break; } }
    e.seen = seen;
    // enemy structures stay drawn: their concealment is the plume standing in front of them,
    // which thins where friendly vision or a reveal reaches. no flag hides a tower.
    if (e.tower) { if (e.obj) e.obj.visible = true; if (e.ghost) e.ghost.visible = false; if (!seen && e.bar) dropBar(e); continue; }
    if (e.obj) e.obj.visible = seen;
    if (!seen && e.bar) dropBar(e);
  }
}

// ---------- adaptive quality: watches real frame time and steps the renderer down, never gameplay or the camera
const QL = [
  // step-down order (batch 1, by real phone cost): the smoke first — it is full-screen
  // overlapping translucency, so on a phone GPU it is fill rate, the most expensive thing
  // in the scene — then resolution, then the shadow map, then resolution again, then
  // shadows off, and only at the very end the scenery, because the forest is the look of
  // the game and it never thins below a stand that still reads as forest.
  // smoke is a keep factor for fog.setDetail: <1 also rebuilds the vision mask less
  // often and at half resolution.
  { dpr: 1.5,  shadow: Q.has('lowshadow') ? 1024 : 2048, shadows: true,  tree: 1, cover: 1, smoke: 1, budget: 900000, label: 'full' },
  { dpr: 1.5,  shadow: Q.has('lowshadow') ? 1024 : 2048, shadows: true,  tree: 1, cover: 1, smoke: .6, label: 'smoke 60%' },
  { dpr: 1.25, shadow: Q.has('lowshadow') ? 1024 : 2048, shadows: true,  tree: 1, cover: 1, smoke: .6, label: 'pixel 1.25' },
  { dpr: 1.25, shadow: 1024, shadows: true,  tree: 1, cover: 1, smoke: .6, label: 'shadow 1k' },
  { dpr: 1,    shadow: 1024, shadows: true,  tree: 1, cover: 1, smoke: .6, label: 'pixel 1.0' },
  { dpr: 1,    shadow: 1024, shadows: false, tree: 1, cover: 1, smoke: .6, label: 'shadow off' },
  { dpr: 1,    shadow: 1024, shadows: false, tree: 1, cover: .7, smoke: .5, label: 'props 70%', budget: 1.7e5 },
  { dpr: 1,    shadow: 1024, shadows: false, tree: .9, cover: .5, smoke: .5, label: 'props 45%', budget: 1.0e5 },
];
// on-screen feedback so a phone screenshot tells us what happened: a context loss banner,
// a short line whenever the quality controller steps down, and a live fps corner
const glBannerEl = document.getElementById('glBanner');
const qToastEl = document.getElementById('qToast');
const fpsBoxEl = document.getElementById('fpsBox');
function showGlBanner() {
  if (!glBannerEl) return;
  const t = new Date().toLocaleTimeString('en-GB');
  glBannerEl.textContent = 'فقد الجهاز سياق الرسومات (WebGL) — ' + t + ' — الجودة: ' + QL[qLevel].label + ' — fps ' + (lastFps || 0).toFixed(0);
  glBannerEl.style.display = 'block';
}
function hideGlBanner() { if (glBannerEl) setTimeout(() => { glBannerEl.style.display = 'none'; }, 2500); }
let qToastT = null;
function showQToast(msg) {
  if (!qToastEl) return;
  qToastEl.textContent = msg; qToastEl.style.display = 'block';
  clearTimeout(qToastT); qToastT = setTimeout(() => { qToastEl.style.display = 'none'; }, 4500);
}
if (fpsBoxEl) {
  if (Q.has('nofps')) fpsBoxEl.style.display = 'none';
  else setInterval(() => { fpsBoxEl.textContent = (lastFps || 0).toFixed(0) + ' fps'; }, 500);
}
// ?q=N pins the renderer quality, so a capture or a bug report is taken at a known level
const QLOCK = Q.has('q') ? Math.max(0, Math.min(QL.length - 1, +Q.get('q') || 0)) : -1;
// the last stable quality level of a previous session: a phone that ended a match
// thinned down starts the next one there, instead of boiling at full quality until
// the ladder notices. ?q=N still wins over the saved level and is never saved itself.
const QSAVED = (() => { try { const v = parseInt(localStorage.getItem('arena.q'), 10); return Number.isFinite(v) ? Math.max(0, Math.min(QL.length - 1, v)) : 0; } catch (e) { return 0; } })();
let qLevel = QLOCK >= 0 ? QLOCK : QSAVED, qApplied = false;
const qBad = new Set();
let qUpTo = -1, qUpAt = -99, lastFps = 0;
function applyQuality(i) {
  i = Math.max(0, Math.min(QL.length - 1, i));
  const q = QL[i];
  const prevLevel = qLevel;
  const changed = i !== qLevel || !qApplied;
  qLevel = i; qApplied = true;
  if (changed) {
    if (QLOCK < 0) { try { localStorage.setItem('arena.q', String(qLevel)); } catch (e) {} }   // last write wins: the level the ladder settles on is the one saved
    renderer.setPixelRatio(Math.min(devicePixelRatio || 1, q.dpr));
    renderer.setSize(innerWidth, innerHeight);
    if (renderer.shadowMap.enabled !== q.shadows) {
      renderer.shadowMap.enabled = q.shadows;
      scene.traverse(o => { if (o.material) (Array.isArray(o.material) ? o.material : [o.material]).forEach(mm => { mm.needsUpdate = true; }); });
    }
    if (sun.shadow.mapSize.x !== q.shadow) {
      sun.shadow.mapSize.set(q.shadow, q.shadow);
      if (sun.shadow.map) { sun.shadow.map.dispose(); sun.shadow.map = null; }
    }
    setTreeDensity(q.tree);
    setSceneryDensity(q.cover);
    setPropBudget(q.budget || 1e9);
    fog.setDetail(q.smoke);
    if (i > prevLevel) showQToast('خُفّضت الجودة إلى ' + q.label + ' · fps ' + (lastFps || 0).toFixed(0));
  }
  return changed;
}
function qualityJudge(fps) {
  if (!qualityJudge.last || performance.now() - qualityJudge.last > 3000) {
    qualityJudge.last = performance.now();
    console.log('fps', fps.toFixed(1), 'quality', QL[qLevel].label, 'dpr', QL[qLevel].dpr);
  }
  lastFps = fps;
  if (fps < 42 && qLevel < QL.length - 1) {
    if (qUpTo === qLevel && performance.now() / 1000 - qUpAt < 12) qBad.add(qLevel);   // that step up did not hold
    // collapse mode: below 20 fps the device is not "a bit slow", it is drowning — one
    // step per window would take seconds to reach a survivable level, so drop two.
    const drop = fps < 20 ? 2 : 1;
    applyQuality(qLevel + drop); perfWin.cool = 2; perfWin.good = 0; return drop;
  }
  if (fps > 57 && qLevel > 0 && !qBad.has(qLevel - 1)) {
    // step back up only on ~8 s of sustained headroom: 13 consecutive good windows at
    // the 0.6 s judge cadence. anything shorter oscillates on the first busy fight.
    if (++perfWin.good >= 13) { perfWin.good = 0; qUpTo = qLevel - 1; qUpAt = performance.now() / 1000; applyQuality(qLevel - 1); perfWin.cool = 4; return -1; }
    return 0;
  }
  perfWin.good = 0;
  return 0;
}
const perfWin = { n: 0, t: 0, warm: 1, good: 0, cool: 0 };
function qualityTick(dt0) {
  if (!started || over) return;
  if (QLOCK >= 0) return;
  if (dt0 > 3) return;                        // a tab switch or a load stall is not a frame cost
  perfWin.n++; perfWin.t += dt0;
  if (perfWin.t < .6) return;                 // judge every 0.6 s (was 1.2 s): a collapsing phone is rescued in half the time
  const fps = perfWin.n / perfWin.t;
  perfWin.n = 0; perfWin.t = 0;
  if (perfWin.warm > 0) { perfWin.warm--; return; }
  if (perfWin.cool > 0) { perfWin.cool--; return; }
  qualityJudge(fps);
}
envReady.then(() => { setTreeDensity(QL[qLevel].tree); setSceneryDensity(QL[qLevel].cover); setPropBudget(QL[qLevel].budget || 1e9); });
applyQuality(qLevel);   // the pinned ?q=N level, or the saved stable level, or full on a first session
(() => {
  const b = document.getElementById('dmgToggle');
  if (!b) return;
  const paint = () => { b.classList.toggle('on', showDmg); b.textContent = showDmg ? 'أرقام ✓' : 'أرقام'; };
  paint();
  b.addEventListener('click', e => { e.stopPropagation(); showDmg = !showDmg; try { localStorage.setItem('arena.dmg', showDmg ? '1' : '0'); } catch (err) {} paint(); });
})();
window.__quality = { level: () => qLevel, label: () => QL[qLevel].label, set: applyQuality, sim: f => { for (let i = 0; i < 6; i++) qualityJudge(f); }, fps: () => lastFps, bad: () => [...qBad] };

// ---------- loop
const clock = new THREE.Clock();
window.__perf = { d: [], info: null, reset() { this.d = []; } };
function frame() {
  const dt0 = clock.getDelta(), dt = Math.min(.05, dt0);
  if (window.__perf.d.length < 900) window.__perf.d.push(dt0 * 1000);
  window.__perf.info = { calls: renderer.info.render.calls, tris: renderer.info.render.triangles };
  if (started) {
    // anim batch 1: hit-stop — on a heavy strike the WORLD dips to 8% speed for
    // the skill's hitStop (<= 90ms by the spec guard). only step() is dipped;
    // bars, fx and UI keep real time, so it reads as weight, not lag.
    let sdt = dt;
    if (hitStopT > 0) { hitStopT -= dt; sdt = dt * .08; }
    step(sdt);
  }
  qualityTick(dt0);
  towerFx(dt);
  updateDmg(dt);
  for (const e of ents) {
    if (e.flashT > 0) {
      e.flashT -= dt;
      const k = Math.max(0, e.flashT / .16);
      // batch 5: write straight to the materials registered once at build time
      // (userData.flashMats, see snapshotFlashBase) instead of traversing the
      // unit's whole object tree on every frame of the flash.
      if (e.obj) {
        if (!e.obj.userData.flashMats) snapshotFlashBase(e.obj);
        const fm = e.obj.userData.flashMats;
        for (let i = 0; i < fm.length; i++) fm[i].emissiveIntensity = 1 + 6 * k;
      }
    }
    if (e.recoil) {
      e.recoil.t -= dt;
      const k = Math.max(0, e.recoil.t / .16);
      if (e.obj) { e.obj.position.x = e.x + e.recoil.x * k; e.obj.position.z = e.z + e.recoil.z * k; }
      if (e.recoil.t <= 0) { e.recoil = null; if (e.obj) { e.obj.position.x = e.x; e.obj.position.z = e.z; } }
    }
  }
  // shake is applied as a small offset on top of the fitted camera, and the fitted camera is
  // re-read every frame so the view can never drift away from the fit
  camShake = Math.max(0, camShake - dt * 1.6);
  if (camBase) {
    const a = camShake * camShake * 2.4;
    camera.position.copy(camBase);
    if (a > 0.001) {
      camera.position.x += (Math.random() - .5) * a;
      camera.position.y += (Math.random() - .5) * a * .6;
      camera.position.z += (Math.random() - .5) * a;
    }
    camera.updateMatrixWorld();
  }
  renderer.render(scene, camera);
  updateBars();
  if (fpsEl) { fpsN++; fpsT += dt0; if (fpsT >= .5) { fpsEl.textContent = Math.round(fpsN / fpsT) + ' fps  ' + renderer.info.render.calls + ' calls  ' + Math.round(renderer.info.render.triangles / 1000) + 'k tris  q' + qLevel + ' ' + QL[qLevel].label; fpsN = 0; fpsT = 0; } }
  requestAnimationFrame(frame);
}
let fpsEl = null, fpsN = 0, fpsT = 0;
if (new URLSearchParams(location.search).has('fps')) { fpsEl = document.createElement('div'); fpsEl.style.cssText = 'position:fixed;left:6px;top:6px;z-index:99;font:12px monospace;color:#9f9;background:#000a;padding:3px 6px;border-radius:4px;pointer-events:none'; document.body.appendChild(fpsEl); }
renderHand(); updHUD();
buildDeckScreen();
if (started) startMatch(); else { const d = document.getElementById('deck'); if (d) d.classList.add('on'); }
document.getElementById('startBtn').addEventListener('click', ev => { ev.preventDefault(); startMatch(); });
fitCamera();
document.getElementById('again').addEventListener('click', () => location.reload());
Promise.all([envReady, modelsReady]).finally(() => {
  if (!Q.has('noportraits')) { try { makePortraits(Object.keys(CARDS)); renderHand(); buildDeckScreen(); } catch (e) { console.warn('portraits', e); } }
  clearInterval(bootCreep);
  bootSet(100);
  // heavy scenery props stream in after the game is playable, never before
  loadProps(scene).then(n => { console.log('props ready', n); setPropBudget(QL[qLevel].budget || 1e9); })
    .catch(e => console.warn('props', e));
  setTimeout(() => { if (bootEl) bootEl.classList.add('done'); }, 140);
  requestAnimationFrame(() => requestAnimationFrame(() => setTimeout(() => { window.__ready = true; }, 300)));
});

window.__cam = camera; window.__scene = scene; window.__setLevel = setLevel; window.__level = () => LEVEL; window.__portraits = PORTRAITS;
window.__info = renderer.info;
window.__game = { ents, mana, state: () => ({ over, crowns, t: time, winner }) };
window.__dbg = {
  waterAt, play, aiStep, fitCheck, arenaCoverage, resolveChoice, fillSlot, start: startMatch, get started() { return started; }, guardPick,
  get pendingTower() { return pendingTower; },
  get ents() { return ents; }, get mana() { return mana; }, get hand() { return hand; }, get time() { return time; }, get over() { return over; },
  get flames() { return FLAMES; }, get reveals() { return REVEALS; }, placeReveal(x, z) { placeReveal(x, z); }, get flameReady() { return flameReady; }, placeFlame(x, z) { placeFlame(x, z); flameReady = 0; flameT = FLAME_CHARGE; },
  advance(n) { for (let i = 0; i < n; i++) { if (over) break; step(1 / 30); } },
  reset() {
    for (const d of DMG) { if (d.el.parentNode) d.el.parentNode.removeChild(d.el); }
    DMG.length = 0;
    for (const e of ents) { dropBar(e); if (e.tower) { if (e.obj && e.obj.parent) scene.remove(e.obj); } else releaseUnitObj(e); }
    ents.length = 0;
    for (const t of [0, 1]) { towerAt(t, false, -1); towerAt(t, false, 1); towerAt(t, true); }
    for (const f of FLAMES) scene.remove(f.grp); FLAMES.length = 0;
    surgeShown = false; mana = [10, 10]; crowns = [0, 0]; time = 0; over = false; winner = -1;
    deck = DECK.slice().sort(() => Math.random() - .5); hand = deck.splice(0, 4);
    flameReady = 1; flameT = 0; flameArmed = false; aiT = 1.5;
    for (const r of REVEALS) { scene.remove(r.grp); if (r.el.parentNode) r.el.parentNode.removeChild(r.el); }
    REVEALS.length = 0; scoutReady = 1; scoutT = 0; scoutArmed = false;
    document.getElementById('msg').classList.remove('on');
    renderHand();
  },
  spawn(t, tm, x, z) { const u = spawnUnit(t, tm, x, z, 0); u.spawn = .001; return u; },
  damage(e, a) { damage(e, a, null); },
  proj(x, z) { const v = new THREE.Vector3(x, 0, z).project(camera); return [(v.x + 1) / 2 * innerWidth, (1 - v.y) / 2 * innerHeight]; },
  fogLayers() { return fog.layers ? fog.layers() : null; },
  poolStats() { return poolStats(); },
  get atkTrace() { return atkTrace; },
  unitPx() { return ents.filter(e => !e.tower && e.obj).map(e => { const b = new THREE.Box3().setFromObject(e.obj); const p = projectBox(b); return { type: e.type, px: Math.round(p.maxy - p.miny), w: Math.round(p.maxx - p.minx) }; }); }
};
addEventListener('resize', () => {
  camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix();
  renderer.setSize(innerWidth, innerHeight);
  fitCamera();
});
// ?diag on the URL shows a small readout of exactly what the device is doing, so a phone
// that freezes or goes dark can be diagnosed from a screenshot instead of a guess
if (Q.has('diag')) {
  const el = document.createElement('div');
  el.style.cssText = 'position:fixed;left:6px;top:6px;z-index:99999;background:rgba(0,0,0,.74);color:#9fe8ff;font:11px/1.4 monospace;padding:6px 8px;border-radius:6px;white-space:pre;pointer-events:none';
  document.body.appendChild(el);
  setInterval(() => {
    const r = renderer.info.render;
    const heap = performance.memory ? Math.round(performance.memory.usedJSHeapSize / 1048576) : -1;
    el.textContent = 'fps ' + (lastFps || 0).toFixed(1) + '  q ' + QL[qLevel].label + '  dpr ' + renderer.getPixelRatio()
      + '\ntris ' + Math.round(r.triangles / 1000) + 'k  calls ' + r.calls
      + '\ngl lost ' + (window.__glLost || 0) + '  restored ' + (window.__glRestored || 0)
      + '\nheap ' + (heap < 0 ? 'n/a' : heap + ' MB') + '  ' + (navigator.hardwareConcurrency || '?') + ' cores';
  }, 500);
}
frame();
