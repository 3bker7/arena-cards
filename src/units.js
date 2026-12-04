import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import * as SkeletonUtils from 'three/addons/utils/SkeletonUtils.js';

const MODELS = {};
export async function loadModels(base) {
  const ld = new GLTFLoader();
  for (const n of ['Soldier', 'Parrot']) {
    try { MODELS[n] = await ld.loadAsync(base + 'models/' + n + '.glb'); }
    catch (e) { console.warn('model fail', n, e); }
  }
}

const _BASE = (import.meta.env && import.meta.env.BASE_URL) || './';
const stoneTex = new THREE.TextureLoader().load(_BASE + 'tex/rocky_terrain_02_Diffuse.jpg');
stoneTex.wrapS = stoneTex.wrapT = THREE.RepeatWrapping; stoneTex.repeat.set(2.5, 1.6);
stoneTex.colorSpace = THREE.SRGBColorSpace;
const stoneTex2 = stoneTex.clone(); stoneTex2.needsUpdate = true; stoneTex2.repeat.set(3.4, 2.2);

const M = (c, o = {}) => new THREE.MeshStandardMaterial({ color: c, roughness: .65, metalness: .12, ...o });
const MET = (c, e = 0x000000, ei = 0) => new THREE.MeshStandardMaterial({ color: c, metalness: .7, roughness: .35, emissive: e, emissiveIntensity: ei });
const GLOW = c => new THREE.MeshBasicMaterial({ color: c });

export const CARDS = {
  knight:  { name: 'فارس', ic: '⚔️', cost: 3, kind: 'unit', n: 1, hp: 620,  dmg: 80,  cd: 1.1, range: 1.5, speed: 2.2, color: 0x4a7bd8 },
  archers: { name: 'رماة', ic: '🏹', cost: 3, kind: 'unit', n: 2, hp: 190,  dmg: 42,  cd: .9,  range: 5.5, speed: 2.1, color: 0x56c27a, ranged: true },
  giant:   { name: 'عملاق', ic: '🗿', cost: 5, kind: 'unit', n: 1, hp: 2100, dmg: 130, cd: 1.5, range: 1.9, speed: 1.3, color: 0xb9854f, buildings: true, scale: 1.7 },
  wizard:  { name: 'ساحر', ic: '🧙', cost: 5, kind: 'unit', n: 1, hp: 360,  dmg: 115, cd: 1.4, range: 5.0, speed: 1.9, color: 0xc04ad8, ranged: true, splash: 1.9 },
  goblins: { name: 'عفاريت', ic: '👺', cost: 2, kind: 'unit', n: 3, hp: 150,  dmg: 55,  cd: .7,  range: 1.2, speed: 3.6, color: 0x7ed23f, scale: .7 },
  fireball:{ name: 'كرة نار', ic: '🔥', cost: 4, kind: 'spell', r: 3.2, dmg: 340, color: 0xe0643a },
  zap:     { name: 'صاعقة', ic: '⚡', cost: 2, kind: 'spell', r: 3.0, dmg: 110, color: 0xffe14a, stun: .45 },
  shadow:  { name: 'قناص الظل', ic: '🎯', cost: 4, kind: 'unit', n: 1, hp: 210,  dmg: 150, cd: 2.1, range: 7.5, speed: 2.0, color: 0x3a8a7a, ranged: true, ambush: true, scale: .95 },
  lancer:  { name: 'فارس العاصفة', ic: '🪶', cost: 4, kind: 'unit', n: 1, hp: 380,  dmg: 90,  cd: 1.2, range: 1.6, speed: 2.5, color: 0xd8a84a, charge: true },
  mender:  { name: 'المداوي', ic: '➕', cost: 4, kind: 'unit', n: 1, hp: 300,  dmg: 30,  cd: 1.0, range: 4.0, speed: 1.9, color: 0x6fe0a0, ranged: true, heal: 26 },
  bulwark: { name: 'حارس الصخر', ic: '🛡️', cost: 4, kind: 'unit', n: 1, hp: 1100, dmg: 60,  cd: 1.3, range: 1.6, speed: 1.2, color: 0x8a8a96, shield: true, scale: 1.3 },
  bomber:  { name: 'المفجّر', ic: '💣', cost: 3, kind: 'unit', n: 1, hp: 140,  dmg: 360, cd: .6,  range: 1.2, speed: 3.4, color: 0xe0643a, bomb: true, scale: .85 },
  frost:   { name: 'ساحرة الصقيع', ic: '❄️', cost: 4, kind: 'unit', n: 1, hp: 280,  dmg: 55,  cd: 1.2, range: 4.8, speed: 1.9, color: 0x8fd8ff, ranged: true, slowHit: true, splash: 1.4 },
  reaper:  { name: 'صائد الدماء', ic: '🩸', cost: 3, kind: 'unit', n: 1, hp: 360,  dmg: 70,  cd: .9,  range: 1.5, speed: 2.7, color: 0xb02a4a, lifesteal: true },
  thunderbird:{ name: 'طائر الرعد', ic: '🦅', cost: 4, kind: 'unit', n: 1, hp: 430, dmg: 95,  cd: 1.3, range: 5.8, speed: 2.7, color: 0x6fb8ff, ranged: true, flying: true, chain: true },
};
export const DECK = Object.keys(CARDS);

export const PORTRAITS = {};
export function makePortraits(types) {
  let r;
  try { r = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true }); } catch (e) { return; }
  const S = 132; r.setSize(S, S); r.setClearAlpha(0); r.outputColorSpace = THREE.SRGBColorSpace;
  const sc = new THREE.Scene();
  sc.add(new THREE.HemisphereLight(0xdfeaff, 0x40304a, 3.4));
  const dl = new THREE.DirectionalLight(0xfff2e0, 3.6); dl.position.set(2.4, 4.2, 3.4); sc.add(dl);
  const rim = new THREE.DirectionalLight(0x88bbff, 1.8); rim.position.set(-3, 2, -3); sc.add(rim);
  const cam = new THREE.PerspectiveCamera(30, 1, .1, 60);
  for (const t of types) {
    try {
      const u = buildUnit(t, 0); if (!u) continue;
      u.traverse(o => { if (o.isMesh && (o.geometry.type === 'RingGeometry' || o.geometry.type === 'CircleGeometry')) o.visible = false; });
      u.traverse(o => { if (o.isMesh && o.material && o.material.emissive) { o.material = o.material.clone(); o.material.emissive = o.material.color.clone().multiplyScalar(.7); o.material.emissiveIntensity = 1; } });
      u.rotation.y = -.45;
      const bb = new THREE.Box3().setFromObject(u), c = bb.getCenter(new THREE.Vector3()), sz = bb.getSize(new THREE.Vector3());
      const k = 2.75 / Math.max(sz.x, sz.y, sz.z);
      const holder = new THREE.Group(); holder.add(u); u.position.sub(c); holder.scale.setScalar(k); sc.add(holder);
      cam.position.set(0, .2, 4.0); cam.lookAt(0, 0, 0); cam.updateProjectionMatrix();
      r.render(sc, cam); PORTRAITS[t] = r.domElement.toDataURL('image/png');
      sc.remove(holder);
    } catch (e) { console.warn('portrait fail', t, e); }
  }
  r.dispose();
}

const TEAM = [0x2f7cff, 0xff3b4a];

export function buildUnit(type, team) {
  const C = CARDS[type], s = C.scale || 1;
  const g = new THREE.Group(), body = new THREE.Group(); g.add(body);
  const tc = TEAM[team];
  const skin = type === 'goblins' ? 0x7ed23f : 0xf0c9a0;

  const torso = new THREE.Mesh(new THREE.CapsuleGeometry(.3, .44, 4, 10), M(C.color));
  torso.position.y = 1.0; torso.castShadow = true; body.add(torso);
  const sash = new THREE.Mesh(new THREE.TorusGeometry(.32, .06, 6, 14), M(tc, { emissive: tc, emissiveIntensity: .35 }));
  sash.rotation.x = Math.PI / 2; sash.position.y = 1.0; body.add(sash);
  const head = new THREE.Mesh(new THREE.SphereGeometry(.26, 14, 12), M(skin));
  head.position.y = 1.6; head.castShadow = true; body.add(head);
  for (const x of [-.09, .09]) { const e = new THREE.Mesh(new THREE.SphereGeometry(.042, 6, 6), GLOW(0x111111)); e.position.set(x, 1.63, .23); body.add(e); }
  const limb = (x, y, len, col) => {
    const p = new THREE.Group(); p.position.set(x, y, 0);
    const l = new THREE.Mesh(new THREE.CapsuleGeometry(.09, len, 3, 8), M(col));
    l.position.y = -len / 2; l.castShadow = true; p.add(l); body.add(p); return p;
  };
  const legL = limb(-.15, .62, .44, 0x3a3350), legR = limb(.15, .62, .44, 0x3a3350);
  const armL = limb(-.4, 1.28, .4, skin), armR = limb(.4, 1.28, .4, skin);
  g.userData.limbs = { legL, legR, armL, armR, body };

  body.traverse(o => { if (o.isMesh) o.userData.proc = true; });

  // silhouette kit, one shape language per card
  const kit = (geo, mat, x, y, z, rx = 0, ry = 0, rz = 0) => {
    const mm = new THREE.Mesh(geo, mat); mm.position.set(x, y, z); mm.rotation.set(rx, ry, rz);
    mm.castShadow = true; body.add(mm); return mm;
  };
  if (type === 'shadow') {
    kit(new THREE.ConeGeometry(.37, .58, 10), MET(0x14343a), 0, 1.92, 0);
    kit(new THREE.CylinderGeometry(.05, .05, 1.75, 8), MET(0x2b4a52), .44, 1.14, .2, Math.PI / 2, 0, 0);
    kit(new THREE.BoxGeometry(.3, .06, .06), GLOW(0x7fffe0), .44, 1.18, 1.0);
  }
  if (type === 'lancer') {
    kit(new THREE.CylinderGeometry(.035, .035, 2.7, 8), MET(0xd8c070), .5, 1.28, .15, Math.PI / 2.3, 0, 0);
    kit(new THREE.ConeGeometry(.1, .4, 6), MET(0xffe9a0, 0x886600, .6), .5, 1.6, 1.42, Math.PI / 2.3, 0, 0);
    kit(new THREE.PlaneGeometry(.42, .26), new THREE.MeshBasicMaterial({ color: 0xffd24a, side: THREE.DoubleSide }), .5, 2.02, .62);
  }
  if (type === 'mender') { kit(new THREE.BoxGeometry(.38, .1, .1), GLOW(0x7dffb0), .48, 1.5, .32); kit(new THREE.BoxGeometry(.1, .38, .1), GLOW(0x7dffb0), .48, 1.5, .32); }
  if (type === 'bulwark') { kit(new THREE.BoxGeometry(.15, 1.05, .8), MET(0x8a8a96, 0x223344, .15), -.52, 1.12, .26); kit(new THREE.ConeGeometry(.23, .32, 6), MET(0x8a8a96), -.52, 1.78, .26); }
  if (type === 'bomber') { kit(new THREE.SphereGeometry(.25, 12, 10), MET(0x2a2a2e, 0x552200, .3), .5, 1.02, .34); kit(new THREE.CylinderGeometry(.02, .02, .22, 6), MET(0x6a4a2a), .5, 1.3, .34); }
  if (type === 'frost') {
    kit(new THREE.CylinderGeometry(.035, .045, 1.95, 8), MET(0xbfe9ff, 0x2a6a8a, .4), .48, 1.3, .1);
    kit(new THREE.IcosahedronGeometry(.17, 0), GLOW(0xd8f4ff), .48, 2.26, .1);
    kit(new THREE.ConeGeometry(.1, .3, 5), GLOW(0xbfe9ff), -.19, 1.98, 0); kit(new THREE.ConeGeometry(.1, .3, 5), GLOW(0xbfe9ff), .19, 1.98, 0);
  }
  if (type === 'reaper') {
    kit(new THREE.CylinderGeometry(.04, .04, 1.95, 8), MET(0x3a1a24), .46, 1.3, 0);
    kit(new THREE.TorusGeometry(.36, .045, 6, 16, Math.PI * .95), MET(0xc0304a, 0x660018, .5), .46, 1.88, .06, Math.PI / 2, 0, Math.PI * .1);
    kit(new THREE.ConeGeometry(.32, .75, 8, 1, true), MET(0x5a1020, 0x330008, .3), 0, 1.38, -.3, .5, 0, 0);
  }
  if (type === 'wizard') { kit(new THREE.SphereGeometry(.15, 12, 12), GLOW(0xff7cf5), .45, 1.16, .3); kit(new THREE.ConeGeometry(.3, .5, 8), M(0x6a2ecb), 0, 1.92, 0); }
  if (type === 'knight') { kit(new THREE.CylinderGeometry(.2, .22, .22, 10), MET(0xdfe8ff, 0x335577, .5), 0, 1.78, 0); kit(new THREE.BoxGeometry(.07, 1.0, .1), MET(0xdfe8ff, 0x335577, .5), .42, 1.0, .3); }
  if (type === 'giant') { kit(new THREE.BoxGeometry(.5, .3, .5), MET(0xb08a60), 0, 1.85, 0); }
  if (type === 'archers') { kit(new THREE.TorusGeometry(.36, .03, 6, 16, Math.PI), MET(0x7a4a22), .42, 1.1, .32, 0, Math.PI / 2, Math.PI / 2); }
  if (type === 'thunderbird') { kit(new THREE.ConeGeometry(.5, 1.2, 4), MET(0x7fb6ff, 0x224488, .5), 0, 1.3, 0, Math.PI / 2, 0, 0); body.position.y = 1.6; }

  let gm = 1;
  const src = null && (type === 'thunderbird' ? MODELS.Parrot : MODELS.Soldier); // rig disabled: skinned bbox breaks scaling
  if (src) {
    body.traverse(o => { if (o.isMesh && o.userData.proc) o.visible = false; });
    const model = SkeletonUtils.clone(src.scene);
    const tint = new THREE.Color(C.color);
    model.traverse(o => {
      if (o.isMesh) {
        o.castShadow = true; o.material = o.material.clone();
        if (o.material.color) o.material.color.multiply(tint).multiplyScalar(1.5);
      }
    });
    const bb = new THREE.Box3().setFromObject(model), sz = new THREE.Vector3(); bb.getSize(sz);
    const targetH = type === 'thunderbird' ? 1.2 : 2.4;
    const kk = targetH / (sz.y || 1);
    model.scale.multiplyScalar(kk);
    if (type === 'thunderbird') { model.rotation.y = Math.PI; body.position.y = 2.2; }
    body.add(model);
    const mixer = new THREE.AnimationMixer(model), acts = {};
    for (const c of src.animations) acts[c.name] = mixer.clipAction(c);
    if (acts.Idle) acts.Idle.play();
    if (acts.Walk) { acts.Walk.play(); acts.Walk.weight = 0; }
    if (acts.parrot_A_) { acts.parrot_A_.play(); acts.parrot_A_.timeScale = 1.6; }
    g.userData.mixer = mixer; g.userData.acts = acts; gm = 1;
  }

  const disc = new THREE.Mesh(new THREE.RingGeometry(.52, .72, 28), new THREE.MeshBasicMaterial({ color: tc, transparent: true, opacity: .75, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide }));
  disc.rotation.x = -Math.PI / 2; disc.position.y = .05; g.add(disc);
  const shadow = new THREE.Mesh(new THREE.CircleGeometry(.5, 16), new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: .32, depthWrite: false }));
  shadow.rotation.x = -Math.PI / 2; shadow.position.y = .03; g.add(shadow);

  g.scale.setScalar(s * gm);
  g.userData.fly = !!C.flying;
  g.userData.animT = Math.random() * 6;
  return g;
}

export function buildTower(team, king) {
  const g = new THREE.Group(), tc = TEAM[team];
  const stone = new THREE.MeshStandardMaterial({ color: 0xb9b2a4, map: stoneTex, roughness: .92, metalness: .04 });
  const stoneDark = new THREE.MeshStandardMaterial({ color: 0x8f887b, map: stoneTex2, roughness: .95, metalness: .04 });
  const r = king ? 4.2 : 3.0, h = king ? 6.2 : 4.7;
  const base = new THREE.Mesh(new THREE.CylinderGeometry(r, r * 1.14, h, 20), stone);
  base.userData.stone = true;
  base.position.y = h / 2; base.castShadow = true; base.receiveShadow = true; g.add(base);
  for (let i = 0; i < 4; i++) {
    const band = new THREE.Mesh(new THREE.CylinderGeometry(r * (1.02 + i * .028), r * (1.03 + i * .028), .22, 20), stoneDark);
    band.position.y = h * (.2 + i * .2); band.receiveShadow = true; g.add(band);
  }
  const top = new THREE.Mesh(new THREE.CylinderGeometry(r * 1.18, r * 1.18, .7, 20), stoneDark);
  top.userData.stone = true;
  top.position.y = h + .28; top.castShadow = true; top.receiveShadow = true; g.add(top);
  for (let i = 0; i < 10; i++) {
    const a = i / 10 * Math.PI * 2;
    const m = new THREE.Mesh(new THREE.BoxGeometry(.8, 1.15, .8), stone);
    m.position.set(Math.cos(a) * r * 1.04, h + 1.1, Math.sin(a) * r * 1.04);
    m.rotation.y = -a; m.castShadow = true; g.add(m);
  }
  const flag = new THREE.Mesh(new THREE.PlaneGeometry(1.9, 2.4), new THREE.MeshStandardMaterial({ color: tc, roughness: .8, side: THREE.DoubleSide }));
  flag.position.set(0, h * .62, r * 1.13); flag.castShadow = true; g.add(flag);
  const flag2 = flag.clone(); flag2.position.set(0, h * .62, -r * 1.13); g.add(flag2);
  const pole = new THREE.Mesh(new THREE.CylinderGeometry(.07, .07, 3.2, 6), stoneDark);
  pole.position.set(0, h + 2.2, 0); g.add(pole);
  const pennant = new THREE.Mesh(new THREE.PlaneGeometry(1.7, 1.0), new THREE.MeshBasicMaterial({ color: tc, side: THREE.DoubleSide }));
  pennant.position.set(.85, h + 3.2, 0); g.add(pennant);
  if (king) { const crown = new THREE.Mesh(new THREE.ConeGeometry(1.6, 1.8, 6), MET(0xffd34d, 0x553300, .6)); crown.position.y = h + 3.9; crown.castShadow = true; g.add(crown); }
  g.userData.flag = flag; g.userData.h = h;
  return g;
}
