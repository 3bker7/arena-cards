import * as THREE from 'three';
import { CARDS, DECK, PORTRAITS, buildUnit, buildTower, loadModels, makePortraits } from './units.js';
import { FX, ring, updateRings } from './fx.js';
import { loadEnv } from './env.js';

const Q = new URLSearchParams(location.search);
const W = 23, L = 18, ZONE = 2.5, DUR = 180;
const CAPX = 18, CAPZ = 11;          // deployable rectangle decided by main
const NOAI = Q.has('noai');

// ---------- renderer / scene
const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(devicePixelRatio || 1, 2));
renderer.setSize(innerWidth, innerHeight);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.02;
document.getElementById('app').appendChild(renderer.domElement);

const scene = new THREE.Scene();
scene.background = new THREE.Color(0x93a9bd);
scene.fog = new THREE.Fog(0x93a9bd, 62, 118);

const camera = new THREE.PerspectiveCamera(46, innerWidth / innerHeight, .5, 240);
const CAM_TARGET = new THREE.Vector3(0, 0, 1);
const CAM_DIR = new THREE.Vector3(0, +(Q.get('dir') || '40,16').split(',')[0], +(Q.get('dir') || '40,16').split(',')[1]).normalize();
function fitCamera() {
  if (Q.get('cam')) { const [cy, cz, lz] = Q.get('cam').split(',').map(Number); camera.position.set(0, cy, cz); camera.lookAt(0, 0, lz); return; }
  const zmax = +(Q.get('zmax') || 12.5);
  const pts = [[-20, -18.5], [20, -18.5], [-20, zmax], [20, zmax], [0, -18.5], [0, zmax]].map(([x, z]) => new THREE.Vector3(x, 0, z));
  const handEl0 = document.getElementById('hand');
  const handH = (handEl0 && handEl0.getBoundingClientRect().height) || 110;
  const safeBottom = innerHeight - handH - 10, safeTop = 64;
  const place = d => { camera.position.copy(CAM_TARGET).addScaledVector(CAM_DIR, d); camera.lookAt(CAM_TARGET); camera.updateMatrixWorld(); camera.updateProjectionMatrix(); };
  const fits = d => {
    place(d);
    for (const p of pts) {
      const v = p.clone().project(camera);
      const sx = (v.x + 1) / 2 * innerWidth, sy = (1 - v.y) / 2 * innerHeight;
      if (sx < 6 || sx > innerWidth - 6 || sy < safeTop || sy > safeBottom) return false;
    }
    return true;
  };
  let lo = 18, hi = 110;
  if (!fits(hi)) { place(hi); return; }
  for (let i = 0; i < 24; i++) { const mid = (lo + hi) / 2; if (fits(mid)) hi = mid; else lo = mid; }
  place(hi);
}

scene.add(new THREE.HemisphereLight(0xd8e6ff, 0x6a5f48, 1.75));
const sun = new THREE.DirectionalLight(0xfff2e2, 2.5);
sun.position.set(16, 30, 14); sun.castShadow = true;
sun.shadow.mapSize.set(1024, 1024);
const sc0 = sun.shadow.camera;
sc0.left = -34; sc0.right = 34; sc0.top = 30; sc0.bottom = -30; sc0.near = 1; sc0.far = 90;
sun.shadow.bias = -.0008;
scene.add(sun);

const BASE = import.meta.env.BASE_URL || './';
const envReady = loadEnv(scene, renderer).catch(e => console.warn('env', e));
const modelsReady = loadModels(BASE).catch(e => console.warn('models', e));

FX.init(scene);

// ---------- entities
const ents = [];
let mana = [10, 10], crowns = [0, 0], time = 0, over = false, winner = -1;

function towerAt(team, king) {
  const e = {
    tower: true, king, team, x: king ? 0 : (team === 0 ? 1 : -1) * 18, z: (team === 0 ? 1 : -1) * (king ? 16 : 12.5),
    hp: king ? 2600 : 1500, maxhp: king ? 2600 : 1500, r: king ? 3.1 : 2.2, cd: 0, dead: false,
    obj: buildTower(team, king)
  };
  e.obj.position.set(e.x, 0, e.z); scene.add(e.obj); ents.push(e); return e;
}
for (const t of [0, 1]) { towerAt(t, false); towerAt(t, false); towerAt(t, true); }

function spawnUnit(type, team, x, z, delay = 0) {
  const C = CARDS[type];
  const e = {
    type, team, C, x, z, hp: C.hp, maxhp: C.hp, r: .45 * (C.scale || 1), cd: Math.random() * .3,
    target: null, dead: false, spawn: .001 + delay, atkT: 0, slow: 0, stun: 0, walk: 0, moved: 0,
    obj: buildUnit(type, team)
  };
  e.obj.position.set(x, 0, z); scene.add(e.obj); ents.push(e); return e;
}

function dist(a, b) { return Math.hypot(a.x - b.x, a.z - b.z); }
const kingLocked = (o) => !!(o.tower && o.king && ents.some(t => t.tower && !t.king && !t.dead && t.team === o.team));

function damage(e, amt, src) {
  if (e.dead || over) return;
  if (kingLocked(e)) return;
  if (e.C && e.C.shield && src && src.C && src.C.ranged) amt *= .45;
  e.hp -= amt;
  FX.burst(e.x, e.tower ? 2.6 : 1.4 * (e.C && e.C.scale || 1), e.z, e.tower ? 0xffe0a0 : 0xff9a7a, e.tower ? 9 : 6, 4, .38, .8);
  if (e.hp <= 0 && !e.dead) die(e, src);
}

function die(e, src) {
  e.dead = true;
  if (e.tower) {
    const other = e.team === 0 ? 1 : 0;
    crowns[other] += e.king ? 3 : 1;
    FX.burst(e.x, 2.5, e.z, 0xffc46a, 26, 9, 1.0, 1.5);
    ring(scene, e.x, e.z, 0xffa040, 5, .7);
    if (e.king) end(other);
  } else {
    FX.burst(e.x, .9, e.z, 0xcccccc, 10, 4, .55, .9);
    if (e.obj.parent) scene.remove(e.obj);
  }
  if (src && src.C && src.C.lifesteal && !src.dead) src.hp = Math.min(src.maxhp, src.hp + 40);
}

function nearestFoe(e, maxD, buildingsOnly) {
  let best = null, bd = maxD;
  for (const o of ents) {
    if (o.dead || o.team === e.team) continue;
    if (buildingsOnly && !o.tower) continue;
    if (kingLocked(o)) continue;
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

function attack(e, tgt) {
  const C = e.C;
  e.cd = C.cd; e.atkT = .18;
  let dmg = C.dmg;
  if (C.charge && e.moved > 5) dmg *= 1.6;
  if (C.ambush && !e.usedAmbush) { dmg *= 1.7; e.usedAmbush = true; }
  damage(tgt, dmg, e);
  FX.burst(tgt.x, 1.1, tgt.z, e.team === 0 ? 0x9ec8ff : 0xffa0a8, 5, 3, .3, .7);
  if (C.splash) for (const o of ents) if (!o.dead && o.team !== e.team && o !== tgt && dist(o, tgt) < C.splash) damage(o, dmg * .5, e);
  if (C.slowHit && tgt.C) tgt.slow = 1.3;
  if (C.chain) { let n = 0; for (const o of ents) { if (n >= 2 || o.dead || o.team === e.team || o === tgt) continue; if (dist(o, tgt) < 4) { damage(o, dmg * .55, e); n++; } } }
}

function stepUnit(e, dt) {
  if (e.dead) return;
  if (e.spawn > 0) { e.spawn -= dt; const k = Math.max(0, Math.min(1, 1 - e.spawn / .35)); e.obj.scale.setScalar((e.C.scale || 1) * k); if (e.spawn <= 0) e.obj.scale.setScalar(e.C.scale || 1); return; }
  if (e.stun > 0) { e.stun -= dt; return; }
  if (e.slow > 0) e.slow -= dt;
  e.cd -= dt; e.atkT = Math.max(0, e.atkT - dt);
  const C = e.C;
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
    e.x += Math.sin(ang) * sp; e.z += Math.cos(ang) * sp;
    e.moved += sp; e.walk += sp;
    e.obj.rotation.y = ang;
  } else if (e.cd <= 0) attack(e, tgt);
  e.obj.position.set(e.x, e.C.flying ? 2.2 + Math.sin(time * 2 + e.obj.userData.animT) * .18 : 0, e.z);
  const ud = e.obj.userData;
  if (ud.mixer) {
    ud.mixer.update(dt);
    const moving = d > reach;
    if (ud.acts && ud.acts.Walk) ud.acts.Walk.weight = moving ? 1 : 0;
    if (ud.acts && ud.acts.Idle) ud.acts.Idle.weight = moving ? 0 : 1;
  }
  const L = e.obj.userData.limbs;
  if (L) {
    const sw = Math.sin(e.walk * 6) * (d > reach ? .5 : .12);
    L.legL.rotation.x = sw; L.legR.rotation.x = -sw;
    L.armL.rotation.x = -sw * .7; L.armR.rotation.x = sw * .7 + (e.atkT > 0 ? -1.1 : 0);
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
      spawnUnit(k, team, Math.max(-CAPX, Math.min(CAPX, xx + ox)), zz + oz, i * .08);
    }
    ring(scene, xx, zz, team === 0 ? 0x2f7cff : 0xff3b4a, 1.6, .45);
  } else {
    const zz = team === 0 ? Math.min(z, -ZONE) : Math.max(z, ZONE);
    castSpell(k, team, Math.max(-W, Math.min(W, x)), Math.max(-L, Math.min(L, zz)));
  }
  mana[team] -= C.cost;
  return true;
}

// ---------- AI
let aiT = 6;
function aiStep(dt, team = 1) {
  if (over || NOAI) return;
  aiT -= dt; if (aiT > 0) return;
  const pool = Object.keys(CARDS).filter(k => CARDS[k].cost <= mana[team]);
  if (!pool.length) { aiT = .5; return; }
  const pref = pool.filter(k => CARDS[k].cost >= Math.min(mana[team] - .5, 4) || mana[team] > 8);
  const pick = (pref.length ? pref : pool)[Math.floor(Math.random() * (pref.length ? pref.length : pool.length))];
  const C = CARDS[pick];
  const mine = ents.filter(e => !e.dead && e.team === team && !e.tower).length;
  if (C.kind === 'spell') {
    const foes = ents.filter(e => !e.dead && e.team !== team && !e.tower);
    if (foes.length < 2 && mana[team] < 9.5) { aiT = .6; return; }
    const f = foes.length ? foes[Math.floor(Math.random() * foes.length)] : null;
    play(pick, team, f ? f.x : 0, f ? f.z : -6);
  } else {
    const cap = team === 1 && time < 50 ? 3 : 5;
    if (mine > cap) { aiT = 1; return; }
    play(pick, team, -W + 5 + Math.random() * (2 * W - 10), (team === 0 ? 1 : -1) * (3.5 + Math.random() * 8.5));
  }
  aiT = team === 1 ? (time < 50 ? 4.4 + Math.random() * 2.6 : 2.6 + Math.random() * 2.2) : 1.2 + Math.random() * 2;
}

// ---------- step
function step(dt) {
  if (over) return;
  time += dt;
  mana[0] = Math.min(10, mana[0] + dt * .36);
  mana[1] = Math.min(10, mana[1] + dt * .36);
  for (const e of ents) {
    if (e.dead) continue;
    if (e.tower) {
      e.cd -= dt;
      if (e.cd <= 0) {
        const t = nearestFoe(e, 7.2, false);
        if (t) { e.cd = 1.0; damage(t, 60, e); FX.burst(t.x, 1.2, t.z, 0xffe0a0, 5, 3, .3, .7); }
      }
      continue;
    }
    stepUnit(e, dt);
  }
  aiStep(dt, 1);
  FX.update(dt); updateRings(dt);
  if (time >= DUR) end(crowns[0] > crowns[1] ? 0 : crowns[1] > crowns[0] ? 1 : -1);
  updHUD();
}

function end(w) {
  if (over) return;
  over = true; winner = w;
  const el = document.getElementById('msg');
  el.classList.add('on');
  el.querySelector('h1').textContent = w === 0 ? '🏆 كسبت!' : w === 1 ? '💀 خسرت' : 'تعادل';
}

// ---------- HUD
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
    d.addEventListener('pointerdown', ev => { ev.preventDefault(); selected = selected === i ? -1 : i; renderHand(); });
    handEl.appendChild(d);
  });
}
function updHUD() {
  document.getElementById('timer').textContent = `${Math.floor(Math.max(0, DUR - time) / 60)}:${String(Math.max(0, Math.floor(DUR - time) % 60)).padStart(2, '0')}`;
  document.getElementById('score').innerHTML = `<span class="me">${crowns[0]}</span><span style="opacity:.5">-</span><span class="foe">${crowns[1]}</span>`;
  document.getElementById('mana').style.width = (mana[0] / 10 * 100) + '%';
  [...handEl.children].forEach((el, i) => { const C = CARDS[hand[i]]; if (C) el.classList.toggle('off', mana[0] < C.cost); });
}

// ---------- input
const ray = new THREE.Raycaster(), ndc = new THREE.Vector2(), plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0), hit = new THREE.Vector3();
renderer.domElement.addEventListener('pointerdown', ev => {
  if (selected < 0 || over) return;
  ndc.x = (ev.clientX / innerWidth) * 2 - 1;
  ndc.y = -(ev.clientY / innerHeight) * 2 + 1;
  ray.setFromCamera(ndc, camera);
  if (!ray.ray.intersectPlane(plane, hit)) return;
  const k = hand[selected];
  if (play(k, 0, hit.x, hit.z)) {
    deck.push(k); hand[selected] = deck.shift(); selected = -1; renderHand();
  }
});

// ---------- loop
const clock = new THREE.Clock();
function frame() {
  const dt = Math.min(.05, clock.getDelta());
  step(dt);
  renderer.render(scene, camera);
  requestAnimationFrame(frame);
}
renderHand(); updHUD();
fitCamera();
document.getElementById('again').addEventListener('click', () => location.reload());
Promise.all([envReady, modelsReady]).finally(() => {
  try { makePortraits(Object.keys(CARDS).filter(k => CARDS[k].kind === 'unit')); renderHand(); } catch (e) { console.warn('portraits', e); }
  document.getElementById('load').style.display = 'none';
  requestAnimationFrame(() => requestAnimationFrame(() => setTimeout(() => { window.__ready = true; }, 300)));
});

window.__game = { ents, mana, state: () => ({ over, crowns, t: time, winner }) };
window.__dbg = {
  get ents() { return ents; }, get mana() { return mana; }, get hand() { return hand; }, get time() { return time; }, get over() { return over; },
  advance(n) { for (let i = 0; i < n; i++) { if (over) break; step(1 / 30); } },
  spawn(t, tm, x, z) { const u = spawnUnit(t, tm, x, z, 0); u.spawn = .001; return u; },
  damage(e, a) { damage(e, a, null); },
  proj(x, z) { const v = new THREE.Vector3(x, 0, z).project(camera); return [(v.x + 1) / 2 * innerWidth, (1 - v.y) / 2 * innerHeight]; }
};
addEventListener('resize', () => {
  camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix();
  renderer.setSize(innerWidth, innerHeight);
  fitCamera();
});
frame();
