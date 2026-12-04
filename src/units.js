import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import * as SkeletonUtils from 'three/addons/utils/SkeletonUtils.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { assetURL } from './asseturl.js';

const MODELS = {};
export async function loadModels() {
  const ld = new GLTFLoader();
  for (const n of ['casters/blocky_05_wizard', 'casters/blocky_19_princess', 'casters/blocky_01_hero']) {
    try { MODELS[n.split('/')[1]] = await ld.loadAsync(assetURL('models/' + n + '.glb')); }
    catch (e) { console.warn('caster model fail', n, e); }
  }
  for (const n of ['Soldier', 'Parrot']) {
    try { MODELS[n] = await ld.loadAsync(assetURL('models/' + n + '.glb')); }
    catch (e) { console.warn('model fail', n, e); }
  }
}

const stoneTex = new THREE.TextureLoader().load(assetURL('tex/rocky_terrain_02_Diffuse.jpg'));
stoneTex.wrapS = stoneTex.wrapT = THREE.RepeatWrapping; stoneTex.repeat.set(2.5, 1.6);
stoneTex.colorSpace = THREE.SRGBColorSpace;
const stoneTex2 = stoneTex.clone(); stoneTex2.needsUpdate = true; stoneTex2.repeat.set(3.4, 2.2);

// material cache (batch 2, plan step 1.3): M()/MET()/GLOW() used to mint a brand-new
// material on every buildUnit() call, so a match churned materials and shader programs
// on every spawn. identical parameters now return one shared instance — every call
// site passes plain numbers, and no visual value changes. cached materials are
// registered in SHARED_MATS so the unit pool in main.js never disposes a material
// that other live units may still be using.
const SHARED_MATS = new Set();
export function isSharedMaterial(m) { return SHARED_MATS.has(m); }
const _matCache = new Map();
function _cachedMat(key, make) {
  let m = _matCache.get(key);
  if (!m) { m = make(); SHARED_MATS.add(m); _matCache.set(key, m); }
  return m;
}
const M = (c, o = {}) => _cachedMat('M|' + c + '|' + JSON.stringify(o), () => new THREE.MeshStandardMaterial({ color: c, roughness: .65, metalness: .12, ...o }));
const MET = (c, e = 0x000000, ei = 0) => _cachedMat('MET|' + c + '|' + e + '|' + ei, () => new THREE.MeshStandardMaterial({ color: c, metalness: .7, roughness: .35, emissive: e, emissiveIntensity: ei }));
const GLOW = c => _cachedMat('G|' + c, () => new THREE.MeshBasicMaterial({ color: c }));

// generated material detail: one tileable map per character family, blended triplanar in
// object space so it lands on the rigged body without needing that body's UV atlas. the map
// only modulates the albedo around its own mean, so the per-card tint still reads.
const DET = {};
{
  const ld = new THREE.TextureLoader();
  for (const n of ['plate', 'cloth', 'leather', 'robe', 'scale', 'skin']) {
    const t = ld.load(assetURL('tex/det_' + n + '.jpg'));
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.repeat.set(2.2, 2.2);
    t.anisotropy = 4;
    DET[n] = t;
  }
}
// generated face: mapped as a curved patch on the front of the head sphere rather than wrapped
// round the whole sphere, so the eyes and mouth land where the head geometry expects them
const FACE_TEX = (() => { const t = new THREE.TextureLoader().load(assetURL('tex/face_warrior.jpg')); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t; })();
export const UNIT_SCALE = +(new URLSearchParams(location.search).get('ub') || 5.0);   // one global unit scale, read by the spawn animation too
const DET_OF = {
  knight: 'plate', bulwark: 'plate', lancer: 'cloth', giant: 'cloth', goblins: 'cloth',
  shadow: 'cloth', archers: 'leather', bomber: 'leather', reaper: 'scale',
  thunderbird: 'scale', wizard: 'robe', frost: 'robe', mender: 'robe'
};
function detailify(mat, tex, scale, amt) {
  if (!mat || !tex || mat.userData.det) return mat;
  mat.userData.det = true;
  mat.onBeforeCompile = (sh) => {
    sh.uniforms.tDetail = { value: tex };
    sh.uniforms.uDetScale = { value: scale };
    sh.uniforms.uDetAmt = { value: amt };
    sh.vertexShader = 'varying vec3 vObjP;\nvarying vec3 vObjN;\n' + sh.vertexShader.replace(
      '#include <begin_vertex>', '#include <begin_vertex>\n  vObjP = position;\n  vObjN = normal;');
    sh.fragmentShader = 'uniform sampler2D tDetail;\nuniform float uDetScale;\nuniform float uDetAmt;\nvarying vec3 vObjP;\nvarying vec3 vObjN;\n'
      + sh.fragmentShader.replace('#include <map_fragment>', `#include <map_fragment>
      vec3 an = abs(normalize(vObjN));
      an /= max(an.x + an.y + an.z, 0.0001);
      vec3 dp = vObjP * uDetScale;
      float det = texture2D(tDetail, dp.zy).r * an.x + texture2D(tDetail, dp.xz).r * an.y + texture2D(tDetail, dp.xy).r * an.z;
      diffuseColor.rgb *= mix(1.0, 0.48 + 1.04 * det, uDetAmt);`);
  };
  mat.needsUpdate = true;
  return mat;
}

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

// card art for the two spells: a real 3D object each, lit like the unit portraits
function buildSpellArt(type) {
  const g = new THREE.Group();
  const B = (c, o = {}) => new THREE.MeshBasicMaterial({ color: c, ...o });
  if (type === 'fireball') {
    const core = new THREE.Mesh(new THREE.IcosahedronGeometry(.62, 2), B(0xffd45a)); g.add(core);
    const mid = new THREE.Mesh(new THREE.IcosahedronGeometry(.86, 1), B(0xff8a1f, { transparent: true, opacity: .85 })); g.add(mid);
    const shell = new THREE.Mesh(new THREE.IcosahedronGeometry(1.08, 1), B(0xe0431a, { transparent: true, opacity: .55, wireframe: false })); g.add(shell);
    // flame tail streaming back up and to the right
    for (let i = 0; i < 9; i++) {
      const a = i / 9 * Math.PI * 2, len = 1.3 + (i % 3) * .55;
      const cone = new THREE.Mesh(new THREE.ConeGeometry(.3 - (i % 3) * .04, len, 7), B(i % 2 ? 0xff7a1a : 0xffb02e, { transparent: true, opacity: .9 }));
      cone.position.set(Math.cos(a) * .55 + .9, Math.sin(a) * .55 + .9, 0);
      cone.lookAt(cone.position.clone().add(new THREE.Vector3(1.6, 1.6, 0))); cone.rotateX(Math.PI / 2);
      g.add(cone);
    }
    const t = new THREE.Mesh(new THREE.SphereGeometry(.18, 8, 8), B(0xfff3c0)); t.position.set(-.25, .2, .55); g.add(t);
  } else if (type === 'zap') {
    const pts = [[.15, 1.6], [-.35, .55], [.1, .5], [-.5, -.55], [-.05, -.45], [-.35, -1.6], [.55, -.2], [.1, -.25], [.5, .75], [.05, .72]];
    const shape = new THREE.Shape(); pts.forEach(([x, y], i) => i ? shape.lineTo(x, y) : shape.moveTo(x, y)); shape.closePath();
    const geo = new THREE.ExtrudeGeometry(shape, { depth: .28, bevelEnabled: true, bevelSize: .06, bevelThickness: .06, bevelSegments: 2 }); geo.translate(0, 0, -.14);
    g.add(new THREE.Mesh(geo, B(0xffe14a)));
    const glow = new THREE.Mesh(geo.clone(), B(0x6fd0ff, { transparent: true, opacity: .45 })); glow.scale.set(1.22, 1.12, 1.2); glow.position.z = -.35; g.add(glow);
    const ring = new THREE.Mesh(new THREE.TorusGeometry(1.35, .045, 8, 40), B(0xbfeaff, { transparent: true, opacity: .8 })); g.add(ring);
    for (let i = 0; i < 7; i++) { const a = i * .9 + .3; const s = new THREE.Mesh(new THREE.OctahedronGeometry(.07 + (i % 3) * .03), B(0xfff6b0)); s.position.set(Math.cos(a) * 1.25, Math.sin(a) * 1.25, .1); g.add(s); }
  }
  return g;
}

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
      const isSpell = CARDS[t] && CARDS[t].kind === 'spell';
      const u = isSpell ? buildSpellArt(t) : buildUnit(t, 0); if (!u) continue;
      if (!isSpell) u.traverse(o => { if (o.isMesh && (o.geometry.type === 'RingGeometry' || o.geometry.type === 'CircleGeometry')) o.visible = false; });
      if (!isSpell) u.traverse(o => { if (o.isMesh && o.material && o.material.emissive && !o.userData.dress) { o.material = o.material.clone(); o.material.emissive = o.material.color.clone().multiplyScalar(.7); o.material.emissiveIntensity = 1; } });
      // generic portrait framing: pose first, measure the real (skinned) bounds, then put a
      // three-quarter camera in front so the whole figure, head to feet, fits with a margin
      if (u.userData.mixer) u.userData.mixer.update(.02);
      u.rotation.y = isSpell ? 0 : (+new URLSearchParams(location.search).get('pr') || .8);
      u.updateMatrixWorld(true);
      const bb = new THREE.Box3().setFromObject(u, true), c = bb.getCenter(new THREE.Vector3()), sz = bb.getSize(new THREE.Vector3());
      const holder = new THREE.Group(); holder.add(u); u.position.sub(c); sc.add(holder);
      const span = Math.max(sz.y, sz.x * 1.05, sz.z) * (isSpell ? 1.18 : 1.22);
      const dist = (span / 2) / Math.tan(cam.fov * Math.PI / 360);
      const yaw = isSpell ? 0 : .55, pitch = isSpell ? 0 : .12;
      cam.position.set(Math.sin(yaw) * Math.cos(pitch) * dist, Math.sin(pitch) * dist, Math.cos(yaw) * Math.cos(pitch) * dist);
      cam.lookAt(0, 0, 0); cam.updateProjectionMatrix();
      r.render(sc, cam); PORTRAITS[t] = r.domElement.toDataURL('image/png');
      sc.remove(holder);
    } catch (e) { console.warn('portrait fail', t, e); }
  }
  r.dispose();
}

export const TEAM = [0x2f7cff, 0xff3b4a];


// ---- caster dressing: robe, hood, wide sleeves and a staff or glowing hand, all parented to the soldier's bones,
// so they follow the same idle and walk clips. Built in the pose the rig has at spawn, in unit-height metres.
const DRESS = {
  wizard: { robe: 0x3b2a78, trim: 0xe0b84a, staff: 2.3, orb: 0xff7cf5, hood: 'tall' },
  frost:  { robe: 0x8cc7e8, trim: 0xf2fbff, staff: 1.9, orb: 0xbff0ff, hood: 'cowl', aura: 0x9fe4ff },
  mender: { robe: 0xd8cfae, trim: 0x4fd88a, staff: 0, orb: 0x7dffb0, hood: 'soft', handGlow: true },
};
// ---- silhouettes on the shared soldier body -------------------------------------------
// at play distance a unit is about eighteen pixels tall, so the only thing that can make two
// cards tell apart is the outline: helm shape, shield size, weapon length, shoulder profile.
// every piece is attached to a bone so it moves with the walk, and shares a cached material so
// the extra cost is draw calls only.
const KMAT = {
  steel: new THREE.MeshStandardMaterial({ color: 0xa2abb5, metalness: .78, roughness: .34 }),
  dark: new THREE.MeshStandardMaterial({ color: 0x3b4047, metalness: .45, roughness: .62 }),
  wood: new THREE.MeshStandardMaterial({ color: 0x6d4a2a, roughness: .88 }),
  cloth: new THREE.MeshStandardMaterial({ color: 0x8a6a45, roughness: .95, side: THREE.DoubleSide }),
  cloak: new THREE.MeshStandardMaterial({ color: 0x3a3340, roughness: .95, side: THREE.DoubleSide }),
  skin: new THREE.MeshStandardMaterial({ color: 0xdfa87e, roughness: .72 }),
  eye: new THREE.MeshBasicMaterial({ color: 0x181216 })
};
Object.values(KMAT).forEach(m => SHARED_MATS.add(m));   // shared by design: the pool must never dispose these
const KIT = {
  knight:  { helm: 'great', shield: 'kite', weapon: 'sword', pauldrons: true },
  lancer:  { helm: 'cone', shield: 'round', weapon: 'spear' },
  bulwark: { helm: 'flat', shield: 'tower', weapon: 'mace' },
  giant:   { helm: 'none', shield: 'none', weapon: 'club', yoke: true },
  archers: { helm: 'hood', shield: 'none', weapon: 'bow', quiver: true },
  reaper:  { helm: 'hood2', shield: 'none', weapon: 'scythe' },
  shadow:  { helm: 'hood2', shield: 'none', weapon: 'none', cape: true },
  bomber:  { helm: 'cap', shield: 'none', weapon: 'bomb', satchel: true },
  goblins: { helm: 'point', shield: 'none', weapon: 'dagger' },
  frost:   { helm: 'none', shield: 'none', weapon: 'none' }   // authored in dressFrost; entry only lets dressUnit reach the route
};

// ---- authored knight, CHAR BATCH 1 rework (design bible card #1): a flat-topped
// great helm, ONE big pointed kite shield, and a clean 3-value structure — light
// polished plate on top (helm + pauldrons, #B9C2CC), identity steel-blue mid
// (#4A7BD8) on the big masses, dark mail/steel below. No modelled face and no
// face texture: the face is a dark cross slit in the helm, identity is silhouette.
// Team colour appears ONLY as the neck scarf and the shield's top band (TEAM[team]).
// built as real geometry per bone, then merged per (bone, material) so a fully
// dressed knight costs a handful of draw calls instead of forty.
const RIM_MAT = new THREE.MeshBasicMaterial({ color: 0x0a0e16, side: THREE.BackSide });
SHARED_MATS.add(RIM_MAT);
function dressKnight(model, team) {
  model.updateMatrixWorld(true);
  const bones = {};
  model.traverse(o => { if (o.isBone) bones[o.name.replace(/^mixamorig:?/, '')] = o; });
  model.traverse(o => { if (o.name && /visor/i.test(o.name)) o.visible = false; });
  const KS = 0.60;
  const W = n => bones[n] ? bones[n].getWorldPosition(new THREE.Vector3()) : null;
  const head = W('Head'), S2 = W('Spine2'), spine = W('Spine'), hips = W('Hips');
  const RH = W('RightHand'), LH = W('LeftHand');
  // the bible palette, verbatim hex: light / identity mid / accent
  const plateLight = new THREE.MeshStandardMaterial({ color: 0xB9C2CC, metalness: .6, roughness: .3, map: DET.plate });
  const plateMid = new THREE.MeshStandardMaterial({ color: 0x4A7BD8, metalness: .45, roughness: .42, map: DET.plate });
  const plateDark = new THREE.MeshStandardMaterial({ color: 0x2C3542, metalness: .5, roughness: .55 });
  const mailDark = new THREE.MeshStandardMaterial({ color: 0x232830, metalness: .3, roughness: .8, map: DET.scale });
  const gold = new THREE.MeshStandardMaterial({ color: 0xD8B45A, metalness: .75, roughness: .35 });
  const leather = new THREE.MeshStandardMaterial({ color: 0x4A3527, roughness: .88, map: DET.leather });
  const shadowMat = new THREE.MeshStandardMaterial({ color: 0x14161C, roughness: .95, metalness: 0 });
  const teamMat = new THREE.MeshStandardMaterial({ color: TEAM[team === 1 ? 1 : 0], roughness: .9, metalness: 0, map: DET.cloth, side: THREE.DoubleSide });
  const buckets = new Map();
  const add = (boneName, geo, mat, pos, quat) => {
    const b = bones[boneName]; if (!b || !pos) return;
    b.updateMatrixWorld(true);
    const bw = b.getWorldPosition(new THREE.Vector3());
    const p2 = bw.clone().addScaledVector(pos.clone().sub(bw), KS);
    const q = quat ? quat.clone() : new THREE.Quaternion();
    const wm = new THREE.Matrix4().compose(p2, q, new THREE.Vector3(KS, KS, KS));
    const lm = new THREE.Matrix4().copy(b.matrixWorld).invert().multiply(wm);
    const g = geo.clone().applyMatrix4(lm);
    const key = boneName + '|' + mat.uuid;
    if (!buckets.has(key)) buckets.set(key, { bone: boneName, mat, geos: [] });
    buckets.get(key).geos.push(g);
  };
  const V = (x, y, z) => new THREE.Vector3(x, y, z);
  const seg = (b1, b2, r1, r2, mat, inset1, inset2) => {
    const p1 = W(b1), p2 = W(b2); if (!p1 || !p2) return;
    const a = p1.clone().lerp(p2, inset1 || 0), b = p2.clone().lerp(p1, inset2 || 0);
    const dir = b.clone().sub(a), len = dir.length() * KS;
    const q = new THREE.Quaternion().setFromUnitVectors(V(0, 1, 0), dir.clone().normalize());
    add(b1, new THREE.CylinderGeometry(r1, r2, len, 12), mat, a.clone().lerp(b, .5), q);
  };
  const at = (bone, geo, mat, p, eul) => add(bone, geo, mat, p, eul ? new THREE.Quaternion().setFromEuler(eul) : null);

  if (head) {
    const H = (dx, dy, dz) => V(head.x + dx, head.y + dy, head.z + dz);
    // flat-topped great helm: one clean cylinder that swallows the whole head —
    // the flat top IS the head-shape identifier, and the base model's face never
    // shows. identity comes from the dark cross slit, not a painted face.
    at('Head', new THREE.CylinderGeometry(.150, .158, .30, 16), plateLight, H(0, .10, 0));
    at('Head', new THREE.BoxGeometry(.17, .028, .03), shadowMat, H(0, .135, .142));
    at('Head', new THREE.BoxGeometry(.026, .13, .03), shadowMat, H(0, .045, .148));
    at('Head', new THREE.CylinderGeometry(.163, .163, .022, 16), gold, H(0, -.048, 0));
    // dark mail coif below the helm (dark value, neck)
    at('Head', new THREE.CylinderGeometry(.118, .135, .09, 12), mailDark, H(0, -.115, 0));
  }
  if (S2) {
    const T = (dx, dy, dz) => V(S2.x + dx, S2.y + dy, S2.z + dz);
    // identity mid: one big cuirass, no layered clutter
    at('Spine2', new THREE.CylinderGeometry(.215, .192, .28, 16), plateMid, T(0, -.02, 0));
    at('Spine2', new THREE.CylinderGeometry(.218, .218, .024, 16), gold, T(0, .125, 0));
    // light on top: ONE large pauldron dome per shoulder, +10% placement per the card
    for (const s2 of [-1, 1]) at('Spine2', new THREE.SphereGeometry(.128, 14, 10, 0, Math.PI * 2, 0, Math.PI * .62), plateLight, T(s2 * .215, .07, 0));
    // team signal #1: the neck scarf, a cloth torus at the collar
    at('Spine2', new THREE.TorusGeometry(.118, .030, 8, 16), teamMat, T(0, .145, 0), new THREE.Euler(Math.PI / 2 - .15, 0, 0));
  }
  if (spine) {
    const S = (dx, dy, dz) => V(spine.x + dx, spine.y + dy, spine.z + dz);
    // dark value: one mail fauld skirt instead of stacked rings
    at('Spine', new THREE.CylinderGeometry(.198, .228, .20, 14), mailDark, S(0, -.08, 0));
  }
  if (hips) at('Hips', new THREE.TorusGeometry(.178, .028, 6, 16), leather, V(hips.x, hips.y + .03, hips.z), new THREE.Euler(Math.PI / 2, 0, 0));
  for (const s2 of ['Left', 'Right']) {
    seg(s2 + 'Arm', s2 + 'ForeArm', .075, .065, plateMid, .12, .10);
    seg(s2 + 'ForeArm', s2 + 'Hand', .068, .057, plateLight, .10, .06);
    const hd = W(s2 + 'Hand'); if (hd) at(s2 + 'Hand', new THREE.BoxGeometry(.095, .10, .115), leather, V(hd.x, hd.y + .01, hd.z + .02));
    seg(s2 + 'UpLeg', s2 + 'Leg', .100, .088, plateMid, .10, .12);
    seg(s2 + 'Leg', s2 + 'Foot', .085, .074, plateDark, .10, .10);
    const ft = W(s2 + 'Foot'); if (ft) at(s2 + 'Foot', new THREE.BoxGeometry(.115, .085, .21), plateDark, V(ft.x, ft.y + .015, ft.z + .045));
  }
  if (LH) {
    const L = (dx, dy, dz) => V(LH.x + dx, LH.y + dy, LH.z + dz);
    // THE silhouette piece: the long kite shield — widest shield in the game,
    // pointed bottom, hanging toward the knee. one flattened 4-sided cone.
    const kg = new THREE.CylinderGeometry(.30, .03, .80, 4); kg.scale(1, 1, .22); kg.rotateY(Math.PI / 4);
    at('LeftHand', kg, plateMid, L(-.06, .0, .12));
    // team signal #2: the shield's top band — same kite profile, top segment only,
    // so it sits flush on the face
    const band = new THREE.CylinderGeometry(.298, .245, .13, 4); band.scale(1, 1, .22); band.rotateY(Math.PI / 4);
    at('LeftHand', band, teamMat, L(-.06, .265, .12));
    at('LeftHand', new THREE.SphereGeometry(.048, 10, 8), gold, L(-.06, .10, .155));
  }
  if (RH) {
    const R = (dx, dy, dz) => V(RH.x + dx, RH.y + dy, RH.z + dz);
    // straight broad sword, plain cross guard in accent gold, blade to the knee
    at('RightHand', new THREE.BoxGeometry(.046, .78, .016), plateLight, R(0, .40, .02));
    at('RightHand', new THREE.BoxGeometry(.22, .030, .035), gold, R(0, .03, .02));
    at('RightHand', new THREE.CylinderGeometry(.019, .019, .11, 8), leather, R(0, -.04, .02));
    at('RightHand', new THREE.SphereGeometry(.034, 8, 6), gold, R(0, -.105, .02));
  }
  for (const { bone, mat, geos } of buckets.values()) {
    const merged = geos.length === 1 ? geos[0] : mergeGeometries(geos, false);
    if (!merged) continue;
    const mesh = new THREE.Mesh(merged, mat);
    mesh.castShadow = true; mesh.userData.dress = true;
    const rim = new THREE.Mesh(merged, RIM_MAT);
    rim.scale.multiplyScalar(1.035); rim.userData.dress = true;
    mesh.add(rim);
    bones[bone].add(mesh);
  }
}

// ── CHAR BATCH 2: the GIANT (design bible §3 — «جبل بقبضة», a mountain with a fist) ──
// Silhouette: wide low mass — extremely wide shoulders as ONE mass, a small head
// sunk between them, one huge fist hanging toward the knee. NO weapon: the fists
// are the weapon, knuckles wrapped in leather straps. Palette verbatim from the
// card: skin #B9854F (sun-tanned), accent leather #5A4632, rough cloth #7A6A52.
// 3-value structure: sun-caught light skin on the top masses, card skin mid,
// dark leather + torn cloth below. Team colour in ONE place only — the wide
// diagonal chest strap, the largest team-colour placement in the game.
// THE PLANK (HANDOFF): the shared vanguard mesh carries a back-armour panel
// that in game space stands beside the head, in front of the shoulder line
// (measured in the idle pose: x −0.147..0.101, y 1.554..1.728, z −0.045..+0.136).
// A previous mesh-surgery attempt broke skinning and was reverted, so the mesh
// is NOT touched — option (a): the trapezius mountain below is the bible's own
// silhouette piece (the wide shoulders as one mass), sized so the whole panel
// box sits inside it; the plank is swallowed by the silhouette, zero skinning
// risk. The head is never scaled (every clip carries a Head scale track the
// mixer would override) — it READS small because the mass rises around it, and
// its face is a brow ledge + shadow slit, never a painted face (bible ban).
function dressGiant(model, team) {
  model.updateMatrixWorld(true);
  const bones = {};
  model.traverse(o => { if (o.isBone) bones[o.name.replace(/^mixamorig:?/, '')] = o; });
  model.traverse(o => { if (o.name && /visor/i.test(o.name)) o.visible = false; });
  const KS = 0.60;
  const W = n => bones[n] ? bones[n].getWorldPosition(new THREE.Vector3()) : null;
  const head = W('Head'), S2 = W('Spine2'), hips = W('Hips');
  const skinL = new THREE.MeshStandardMaterial({ color: 0xDCAE77, roughness: .58, metalness: 0, map: DET.skin });
  const skinM = new THREE.MeshStandardMaterial({ color: 0xB9854F, roughness: .66, metalness: 0, map: DET.skin });
  const skinD = new THREE.MeshStandardMaterial({ color: 0x8A5A33, roughness: .74, metalness: 0, map: DET.skin });
  const leather = new THREE.MeshStandardMaterial({ color: 0x5A4632, roughness: .85, metalness: 0, map: DET.leather });
  const clothM = new THREE.MeshStandardMaterial({ color: 0x7A6A52, roughness: .95, metalness: 0, map: DET.cloth, side: THREE.DoubleSide });
  const shadowMat = new THREE.MeshStandardMaterial({ color: 0x14161C, roughness: .95, metalness: 0 });
  const teamMat = new THREE.MeshStandardMaterial({ color: TEAM[team === 1 ? 1 : 0], roughness: .88, metalness: 0, map: DET.cloth });
  const buckets = new Map();
  const add = (boneName, geo, mat, pos, quat) => {
    const b = bones[boneName]; if (!b || !pos) return;
    b.updateMatrixWorld(true);
    const bw = b.getWorldPosition(new THREE.Vector3());
    const p2 = bw.clone().addScaledVector(pos.clone().sub(bw), KS);
    const q = quat ? quat.clone() : new THREE.Quaternion();
    const wm = new THREE.Matrix4().compose(p2, q, new THREE.Vector3(KS, KS, KS));
    const lm = new THREE.Matrix4().copy(b.matrixWorld).invert().multiply(wm);
    const g = geo.clone().applyMatrix4(lm);
    const key = boneName + '|' + mat.uuid;
    if (!buckets.has(key)) buckets.set(key, { bone: boneName, mat, geos: [] });
    buckets.get(key).geos.push(g);
  };
  const V = (x, y, z) => new THREE.Vector3(x, y, z);
  const seg = (b1, b2, r1, r2, mat, inset1, inset2) => {
    const p1 = W(b1), p2 = W(b2); if (!p1 || !p2) return;
    const a = p1.clone().lerp(p2, inset1 || 0), b = p2.clone().lerp(p1, inset2 || 0);
    const dir = b.clone().sub(a), len = dir.length() * KS;
    const q = new THREE.Quaternion().setFromUnitVectors(V(0, 1, 0), dir.clone().normalize());
    add(b1, new THREE.CylinderGeometry(r1, r2, len, 10), mat, a.clone().lerp(b, .5), q);
  };
  const at = (bone, geo, mat, p, eul) => add(bone, geo, mat, p, eul ? new THREE.Quaternion().setFromEuler(eul) : null);
  const E = (x, y, z) => new THREE.Euler(x, y, z);

  if (S2) {
    const T = (dx, dy, dz) => V(S2.x + dx, S2.y + dy, S2.z + dz);
    // the trapezius mountain: ONE ellipsoid mass — the wide shoulders as a
    // single piece (no random protrusions, bible global ban #4). It is also
    // the plank's coffin: measured to contain the panel box (see header).
    const trap = new THREE.SphereGeometry(1, 13, 9); trap.scale(.50, .30, .27);
    at('Spine2', trap, skinL, T(0, .257, .075));
    // the ONE team-colour piece: a wide strap slung diagonally across the
    // mass. It is oriented from world-space end points (the seg idiom) so it
    // hugs the ellipsoid's surface instead of fighting the bone bake with
    // euler guesses — the ends sit on the surface, the middle bridges it.
    const sA = T(-.367, .340, .492), sB = T(.400, -.110, .392);
    const sx = sB.clone().sub(sA).normalize();
    const sn = V(.10, .42, 1).normalize();
    const sy = new THREE.Vector3().crossVectors(sn, sx).normalize();
    const sx2 = new THREE.Vector3().crossVectors(sy, sn).normalize();
    const sq = new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(sx2, sy, sn));
    add('Spine2', new THREE.BoxGeometry(.735, .15, .06), teamMat, sA.clone().lerp(sB, .5), sq);
  }
  // deltoid caps ride the arm bones (knight-pauldron precedent) and continue
  // the mountain out to the arms — together they set the silhouette width
  for (const s of [1, -1]) {
    const side = s > 0 ? 'Right' : 'Left';
    const A = W(side + 'Arm'); if (!A) continue;
    const cap = new THREE.SphereGeometry(1, 9, 6); cap.scale(.23, .25, .23);
    at(side + 'Arm', cap, skinL, V(A.x + s * .135, A.y + .15, A.z - s * .052));
  }
  if (head) {
    const H = (dx, dy, dz) => V(head.x + dx, head.y + dy, head.z + dz);
    // tight skin cap: crown and brow emerge from the mountain, the jaw stays
    // sunk in it — the head reads small against the mass, never scaled
    at('Head', new THREE.SphereGeometry(.17, 12, 9), skinL, H(0, .243, .037));
    at('Head', new THREE.BoxGeometry(.23, .06, .07), skinM, H(0, .375, .19), E(.15, 0, 0));
    at('Head', new THREE.BoxGeometry(.17, .035, .04), shadowMat, H(0, .33, .215));
    // worn leather headband above the brow — his only headgear
    at('Head', new THREE.TorusGeometry(.148, .027, 5, 9), leather, H(0, .36, .01), E(Math.PI / 2 - .10, 0, 0));
  }
  for (const s of [1, -1]) {
    const side = s > 0 ? 'Right' : 'Left';
    const HN = W(side + 'Hand'); if (!HN) continue;
    const P = (dx, dy, dz) => V(HN.x + dx, HN.y + dy, HN.z + dz);
    // bare muscle over the armoured base arm: upper arm + forearm
    seg(side + 'Arm', side + 'ForeArm', .135, .115, skinM, .06, .05);
    seg(side + 'ForeArm', side + 'Hand', .115, .095, skinM, .05, .02);
    // THE fist — the weapon. Right (lead) fist a touch larger; fingers curled
    // under it so the whole hand hangs long toward the knee
    const big = s > 0 ? 1.08 : 1.0;
    const fist = new THREE.SphereGeometry(1, 10, 7); fist.scale(.17 * big, .22 * big, .185 * big);
    at(side + 'Hand', fist, skinM, P(0, -.10, .05));
    at(side + 'Hand', new THREE.BoxGeometry(.20 * big, .18, .21 * big), skinM, P(0, -.30, .06));
    // knuckles reinforced with leather strap wraps (the card's weapon detail)
    at(side + 'Hand', new THREE.TorusGeometry(.115, .032, 5, 8), leather, P(0, -.03, .045), E(1.35, 0, 0));
  }
  if (hips) {
    const P = (dx, dy, dz) => V(hips.x + dx, hips.y + dy, hips.z + dz);
    // wide dark-leather belt with a heavy front buckle (accent, not team)
    at('Hips', new THREE.TorusGeometry(.31, .06, 6, 12), leather, P(0, .075, 0), E(Math.PI / 2, 0, 0));
    at('Hips', new THREE.BoxGeometry(.13, .10, .045), leather, P(0, .05, .33));
    // torn rough-cloth loincloth skirt + front flap
    at('Hips', new THREE.CylinderGeometry(.34, .42, .38, 11, 1, true), clothM, P(0, -.13, 0));
    at('Hips', new THREE.PlaneGeometry(.24, .34), clothM, P(0, -.20, .42), E(.08, 0, 0));
  }
  for (const s of [1, -1]) {
    const side = s > 0 ? 'Right' : 'Left';
    const FT = W(side + 'Foot'); if (!FT) continue;
    // thick bare thighs, skin shins with a dark leather wrap low on the shin
    seg(side + 'UpLeg', side + 'Leg', .14, .115, skinM, .05, .08);
    seg(side + 'Leg', side + 'Foot', .11, .09, skinM, .06, .42);
    seg(side + 'Leg', side + 'Foot', .115, .095, leather, .55, .04);
    // bare feet, darker sun-beaten skin
    at(side + 'Foot', new THREE.BoxGeometry(.17, .11, .31), skinD, V(FT.x, FT.y + .02, FT.z + .075));
  }
  for (const { bone, mat, geos } of buckets.values()) {
    const merged = geos.length === 1 ? geos[0] : mergeGeometries(geos, false);
    if (!merged) continue;
    const mesh = new THREE.Mesh(merged, mat);
    mesh.castShadow = true; mesh.userData.dress = true;
    const rim = new THREE.Mesh(merged, RIM_MAT);
    rim.scale.multiplyScalar(1.035); rim.userData.dress = true;
    mesh.add(rim);
    bones[bone].add(mesh);
  }
}

// ── CHAR BATCH 3: the FROST WITCH (design bible §11 — «تاج من الشظايا», a crown
// of shards) ──
// Silhouette: the F4 caster family's visual anchor and its thinnest member —
// a narrow dark-blue robe column, a jagged triangular hem like broken glass,
// and ONE unmistakable top piece: a three-pronged ice crystal crown. No other
// character shares the crown (wizard = bent pointed hat, mender = round hood).
// Palette verbatim from the card: Main ice #8FD8FF, Accent snow white #FFFFFF
// (the crown), Cloth #4A7BA6 (the robe), with #3A5F82 as the cloth's dark value
// step below the waist. NO painted face (bible ban): a dark shadow void sits
// deep inside the hood and the crown/hood shadow carries the identity.
// Ice is a MATERIAL language only (the element is a data layer — attacks.js
// is untouched): real transmission is far too expensive on a phone, so the
// crystal is faked with a high-gloss pale material plus emissive rim accents
// in the element colour, bounded to crown / staff shard / chest brooch / hood
// rim. Team colour appears ONLY in the card's two spots: the thin waist sash
// and ONE hem shard (the front-centre shard — literally one edge of the robe).
// The dressCaster path she used before (lathe robe, orbiting shards, ground
// ring, painted face + eyes) is retired for her: the orbit/ring clutter is
// gone and the identity lives in the body, per the bible.
// All sizes below are authored in the dressKnight/dressGiant bake space
// (KS 0.60: world size = authored × 0.6, world offset = authored × 0.6 from
// the bone) and were placed from measured rig cross-sections: helmet x ±0.105
// z −0.254..+0.061 (top 1.84), torso armour half-width ~0.24, head bone y 1.574.
function dressFrost(model, team) {
  model.updateMatrixWorld(true);
  const bones = {};
  model.traverse(o => { if (o.isBone) bones[o.name.replace(/^mixamorig:?/, '')] = o; });
  model.traverse(o => { if (o.name && /visor/i.test(o.name)) o.visible = false; });
  const KS = 0.60;
  const W = n => bones[n] ? bones[n].getWorldPosition(new THREE.Vector3()) : null;
  const head = W('Head'), S2 = W('Spine2'), S1 = W('Spine1'), spine = W('Spine'), hips = W('Hips');
  const RH = W('RightHand');
  const clothM = new THREE.MeshStandardMaterial({ color: 0x4A7BA6, roughness: .92, metalness: 0, map: DET.cloth, side: THREE.DoubleSide });
  const clothDark = new THREE.MeshStandardMaterial({ color: 0x3A5F82, roughness: .95, metalness: 0, map: DET.cloth, side: THREE.DoubleSide });
  const crystalWhite = new THREE.MeshStandardMaterial({ color: 0xFFFFFF, roughness: .12, metalness: .1, emissive: 0x8FD8FF, emissiveIntensity: .35 });
  const crystalIce = new THREE.MeshStandardMaterial({ color: 0xD8F4FF, roughness: .15, metalness: .15, emissive: 0x8FD8FF, emissiveIntensity: .5 });
  const shaftMat = new THREE.MeshStandardMaterial({ color: 0x2E3D4D, roughness: .55, metalness: .35 });
  const shadowMat = new THREE.MeshStandardMaterial({ color: 0x14161C, roughness: .95, metalness: 0 });
  const teamMat = new THREE.MeshStandardMaterial({ color: TEAM[team === 1 ? 1 : 0], roughness: .9, metalness: 0, map: DET.cloth, side: THREE.DoubleSide });
  const buckets = new Map();
  const add = (boneName, geo, mat, pos, quat) => {
    const b = bones[boneName]; if (!b || !pos) return;
    b.updateMatrixWorld(true);
    const bw = b.getWorldPosition(new THREE.Vector3());
    const p2 = bw.clone().addScaledVector(pos.clone().sub(bw), KS);
    const q = quat ? quat.clone() : new THREE.Quaternion();
    const wm = new THREE.Matrix4().compose(p2, q, new THREE.Vector3(KS, KS, KS));
    const lm = new THREE.Matrix4().copy(b.matrixWorld).invert().multiply(wm);
    const g0 = geo.clone().applyMatrix4(lm);
    // OctahedronGeometry (the ice shards) is non-indexed while every other
    // primitive here is indexed, and mergeGeometries refuses the mix — one
    // failed bucket would silently drop the whole staff. Normalise every
    // piece to non-indexed inside this dresser only (tri counts unchanged).
    const g = g0.index ? g0.toNonIndexed() : g0;
    const key = boneName + '|' + mat.uuid;
    if (!buckets.has(key)) buckets.set(key, { bone: boneName, mat, geos: [] });
    buckets.get(key).geos.push(g);
  };
  const V = (x, y, z) => new THREE.Vector3(x, y, z);
  const seg = (b1, b2, r1, r2, mat, inset1, inset2) => {
    const p1 = W(b1), p2 = W(b2); if (!p1 || !p2) return;
    const a = p1.clone().lerp(p2, inset1 || 0), b = p2.clone().lerp(p1, inset2 || 0);
    const dir = b.clone().sub(a), len = dir.length() * KS;
    const q = new THREE.Quaternion().setFromUnitVectors(V(0, 1, 0), dir.clone().normalize());
    add(b1, new THREE.CylinderGeometry(r1, r2, len, 10), mat, a.clone().lerp(b, .5), q);
  };
  const at = (bone, geo, mat, p, eul) => add(bone, geo, mat, p, eul ? new THREE.Quaternion().setFromEuler(eul) : null);
  const E = (x, y, z) => new THREE.Euler(x, y, z);

  if (head) {
    const H = (dx, dy, dz) => V(head.x + dx, head.y + dy, head.z + dz);
    // the hood: one dark cloth sphere segment, open toward the game front
    // (same phi window dressCaster proved), big enough to swallow the whole
    // vanguard helmet (measured above) so no armour edge pokes through
    at('Head', new THREE.SphereGeometry(.392, 14, 10, Math.PI / 2 + 1.05, Math.PI * 2 - 2.1), clothM, H(-.007, .168, .037));
    // the face is a shadow, not a face: a dark void set deep in the opening,
    // proud of the helmet's shallow game-front so it is what the eye meets
    const voidGeo = new THREE.SphereGeometry(.208, 12, 9); voidGeo.scale(1, 1.08, .72);
    at('Head', voidGeo, shadowMat, H(.002, .152, .162));
    // emissive ice rim around the hood opening — frames the shadow
    at('Head', new THREE.TorusGeometry(.333, .023, 5, 14, 4.4), crystalIce, H(.002, .143, .253), E(0, 0, -.55));
    // THE silhouette piece: the three-pronged crystal crown (accent white).
    // centre prong tallest, sides shorter and raked outward; small pyramid
    // collars plant them on the hood so they read as grown ice, not glued on
    at('Head', new THREE.ConeGeometry(.083, .60, 5), crystalWhite, H(.002, .693, .037), E(-.06, 0, 0));
    at('Head', new THREE.ConeGeometry(.070, .467, 5), crystalWhite, H(.160, .602, .037), E(-.06, 0, -.32));
    at('Head', new THREE.ConeGeometry(.070, .467, 5), crystalWhite, H(-.160, .602, .037), E(-.06, 0, .32));
    at('Head', new THREE.ConeGeometry(.125, .167, 5), crystalWhite, H(0, .427, .037));
    at('Head', new THREE.ConeGeometry(.125, .167, 5), crystalWhite, H(.142, .420, .037));
    at('Head', new THREE.ConeGeometry(.125, .167, 5), crystalWhite, H(-.142, .420, .037));
  }
  if (S2) {
    const T = (dx, dy, dz) => V(S2.x + dx, S2.y + dy, S2.z + dz);
    // cloth mantle over the shoulder line, under the hood
    at('Spine2', new THREE.CylinderGeometry(.267, .433, .267, 12, 1, true), clothM, T(.017, .132, -.008));
    // one ice shard brooch on the chest — the element worn on the body
    const brooch = new THREE.OctahedronGeometry(.085); brooch.scale(.62, 1.7, .62);
    at('Spine2', brooch, crystalIce, T(.017, .007, .383));
  }
  if (S1) {
    const P = (dx, dy, dz) => V(S1.x + dx, S1.y + dy, S1.z + dz);
    // the robe column: the family's narrowest torso (world r .235/.255
    // against the wizard/mender lathe robes that flare past .40)
    at('Spine1', new THREE.CylinderGeometry(.392, .425, .567, 12), clothM, P(.020, .165, -.020));
  }
  if (spine) {
    const S = (dx, dy, dz) => V(spine.x + dx, spine.y + dy, spine.z + dz);
    // team signal #1: the thin waist sash
    at('Spine', new THREE.TorusGeometry(.408, .030, 5, 14), teamMat, S(.010, .038, -.012), E(Math.PI / 2, 0, 0));
  }
  if (hips) {
    const P = (dx, dy, dz) => V(hips.x + dx, hips.y + dy, hips.z + dz);
    // skirt band the shards hang from
    at('Hips', new THREE.CylinderGeometry(.417, .450, .167, 12, 1, true), clothM, P(-.007, .178, .008));
    // the jagged hem: nine flattened crystal-glass shards of alternating
    // length, raked outward. shard #0 hangs at the front centre and is team
    // coloured — team signal #2, literally one edge of the robe
    for (let i = 0; i < 9; i++) {
      const a = i / 9 * Math.PI * 2, long = i % 2 === 0;
      const sg = new THREE.ConeGeometry(.142, long ? .60 : .50, 4);
      sg.rotateY(Math.PI / 4); sg.scale(1, 1, .45);
      const d = V(Math.sin(a) * .179, -.984, Math.cos(a) * .179).normalize();
      const q = new THREE.Quaternion().setFromUnitVectors(V(0, 1, 0), d);
      add('Hips', sg, i === 0 ? teamMat : clothM, P(Math.sin(a) * .408, long ? -.147 : -.113, Math.cos(a) * .408), q);
    }
  }
  for (const s of [1, -1]) {
    const side = s > 0 ? 'Right' : 'Left';
    // robe sleeves: plain upper, flaring cuff toward the hand
    seg(side + 'Arm', side + 'ForeArm', .133, .120, clothM, .05, .05);
    seg(side + 'ForeArm', side + 'Hand', .120, .175, clothM, .05, .02);
    const hd = W(side + 'Hand'); if (hd) at(side + 'Hand', new THREE.BoxGeometry(.095, .10, .115), clothDark, V(hd.x, hd.y + .01, hd.z + .02));
    // dark leggings under the shards, plain dark shoes
    seg(side + 'UpLeg', side + 'Leg', .150, .130, clothDark, .08, .10);
    seg(side + 'Leg', side + 'Foot', .130, .112, clothDark, .08, .12);
    const ft = W(side + 'Foot'); if (ft) at(side + 'Foot', new THREE.BoxGeometry(.115, .085, .21), clothDark, V(ft.x, ft.y + .015, ft.z + .045));
  }
  if (RH) {
    const R = (dx, dy, dz) => V(RH.x + dx, RH.y + dy, RH.z + dz);
    // short dark staff, per the card — the length is in the shard, not the shaft
    at('RightHand', new THREE.CylinderGeometry(.033, .033, 1.03, 8), shaftMat, R(0, .037, 0));
    at('RightHand', new THREE.ConeGeometry(.075, .14, 6), crystalIce, R(0, .603, 0), E(Math.PI, 0, 0));
    // ONE long sharp ice shard on top — a broken piece of ice, not an orb
    const shard = new THREE.OctahedronGeometry(.105); shard.scale(.62, 2.6, .62);
    at('RightHand', shard, crystalIce, R(0, .870, 0));
  }
  for (const { bone, mat, geos } of buckets.values()) {
    const merged = geos.length === 1 ? geos[0] : mergeGeometries(geos, false);
    if (!merged) continue;
    const mesh = new THREE.Mesh(merged, mat);
    mesh.castShadow = true; mesh.userData.dress = true;
    const rim = new THREE.Mesh(merged, RIM_MAT);
    rim.scale.multiplyScalar(1.035); rim.userData.dress = true;
    mesh.add(rim);
    bones[bone].add(mesh);
  }
}

function dressUnit(model, root, type, team) {
  const K = KIT[type]; if (!K) return;
  root.updateMatrixWorld(true);
  const bones = {};
  model.traverse(o => { if (o.isBone) bones[o.name.replace(/^mixamorig:?/, '')] = o; });
  const wp = n => bones[n] ? bones[n].getWorldPosition(new THREE.Vector3()) : null;
  const KS = 0.60;   // one scale for the whole kit: the first pass came out about two thirds too big
  const attach = (bone, geo, mat, pos, eul) => {
    const b = bones[bone]; if (!b) return null;
    b.updateMatrixWorld(true);
    const q = eul ? new THREE.Quaternion().setFromEuler(eul) : new THREE.Quaternion();
    const bw = b.getWorldPosition(new THREE.Vector3());
    const p2 = bw.clone().addScaledVector(pos.clone().sub(bw), KS);
    const wm = new THREE.Matrix4().compose(p2, q, new THREE.Vector3(1, 1, 1));
    const lm = new THREE.Matrix4().copy(b.matrixWorld).invert().multiply(wm);
    const mesh = new THREE.Mesh(geo, mat);
    lm.decompose(mesh.position, mesh.quaternion, mesh.scale);
    mesh.scale.multiplyScalar(KS);
    mesh.castShadow = true; mesh.userData.dress = true; b.add(mesh); return mesh;
  };
  if (type === 'knight') { dressKnight(model, team); return; }
  if (type === 'giant') { dressGiant(model, team); return; }
  if (type === 'frost') { dressFrost(model, team); return; }
  const V = (x, y, z) => new THREE.Vector3(x, y, z);
  const head = wp('Head'), RH = wp('RightHand'), LH = wp('LeftHand'), S2 = wp('Spine2'), hips = wp('Hips');
  model.traverse(o => { if (o.name && /visor/i.test(o.name)) o.visible = false; });
  if (head) {
    attach('Head', new THREE.SphereGeometry(.135, 16, 12), KMAT.skin, V(head.x, head.y + .12, head.z + .01));
    // face patch: a slice of a slightly larger sphere across the front, textured 1:1 so the
    // generated eyes and mouth sit at the height the head expects instead of smearing round it
    const fmat = new THREE.MeshStandardMaterial({ map: FACE_TEX, roughness: .74, metalness: 0 });
    const fp = new THREE.SphereGeometry(.139, 18, 18, Math.PI / 2 - .62, 1.24, .92, 1.30);
    attach('Head', fp, fmat, V(head.x, head.y + .12, head.z + .01));
  }
  if (head && K.helm === 'great') {
    attach('Head', new THREE.CylinderGeometry(.155, .17, .3, 8), KMAT.steel, V(head.x, head.y + .13, head.z));
    attach('Head', new THREE.BoxGeometry(.24, .045, .06), KMAT.dark, V(head.x, head.y + .155, head.z + .11));
  }
  if (head && K.helm === 'cone') attach('Head', new THREE.ConeGeometry(.16, .34, 8), KMAT.steel, V(head.x, head.y + .2, head.z));
  if (head && K.helm === 'flat') {
    attach('Head', new THREE.CylinderGeometry(.16, .16, .22, 10), KMAT.steel, V(head.x, head.y + .14, head.z));
    attach('Head', new THREE.CylinderGeometry(.19, .19, .035, 10), KMAT.dark, V(head.x, head.y + .04, head.z));
  }
  if (head && K.helm === 'hood') attach('Head', new THREE.ConeGeometry(.19, .36, 9), KMAT.cloth, V(head.x, head.y + .2, head.z - .02));
  if (head && K.helm === 'hood2') attach('Head', new THREE.ConeGeometry(.2, .42, 9), KMAT.cloak, V(head.x, head.y + .2, head.z - .02));
  if (head && K.helm === 'point') attach('Head', new THREE.ConeGeometry(.15, .3, 7), KMAT.cloak, V(head.x, head.y + .19, head.z));
  if (head && K.helm === 'cap') attach('Head', new THREE.CylinderGeometry(.15, .16, .12, 8), KMAT.cloth, V(head.x, head.y + .18, head.z));
  if (S2) {
    if (K.pauldrons) for (const s of [-1, 1]) attach('Spine2', new THREE.SphereGeometry(.15, 10, 8), KMAT.steel, V(S2.x + s * .21, S2.y + .06, S2.z));
    if (K.yoke) for (const s of [-1, 1]) attach('Spine2', new THREE.SphereGeometry(.19, 12, 10), KMAT.steel, V(S2.x + s * .245, S2.y - .06, S2.z));
    if (K.quiver) attach('Spine2', new THREE.CylinderGeometry(.07, .07, .42, 8), KMAT.wood, V(S2.x - .17, S2.y + .1, S2.z - .16), new THREE.Euler(.3, 0, .35));
    if (K.cape) attach('Spine2', new THREE.PlaneGeometry(.66, 1.05), KMAT.cloak, V(S2.x, S2.y - .42, S2.z - .16), new THREE.Euler(.16, 0, 0));
  }
  if (hips && K.satchel) attach('Hips', new THREE.BoxGeometry(.28, .24, .16), KMAT.cloth, V(hips.x + .2, hips.y - .02, hips.z + .05));
  if (hips && type === 'giant') attach('Hips', new THREE.TorusGeometry(.31, .055, 6, 16), KMAT.wood, V(hips.x, hips.y + .04, hips.z), new THREE.Euler(Math.PI / 2, 0, 0));
  if (LH) {
    if (K.shield === 'kite') {
      const kg = new THREE.CylinderGeometry(.03, .26, .62, 4);
      kg.scale(1, 1, .22); kg.rotateY(Math.PI / 4);
      attach('LeftHand', kg, KMAT.steel, V(LH.x - .05, LH.y + .04, LH.z + .11));
      attach('LeftHand', new THREE.TorusGeometry(.2, .022, 5, 12), KMAT.dark, V(LH.x - .05, LH.y + .16, LH.z + .12), new THREE.Euler(0, Math.PI / 2, 0));
    }
    if (K.shield === 'round') attach('LeftHand', new THREE.CylinderGeometry(.24, .24, .045, 14), KMAT.steel, V(LH.x, LH.y + .02, LH.z + .08), new THREE.Euler(Math.PI / 2, 0, 0));
    if (K.shield === 'tower') {
      attach('LeftHand', new THREE.BoxGeometry(.52, .82, .07), KMAT.steel, V(LH.x - .05, LH.y + .1, LH.z + .12));
      attach('LeftHand', new THREE.BoxGeometry(.58, .07, .09), KMAT.dark, V(LH.x - .05, LH.y + .5, LH.z + .12));
    }
    if (K.weapon === 'bow') {
      // a bow, not a stick: curved limbs meeting at a wrapped grip, a taut string between the
      // tips, held upright at the side of the body
      attach('LeftHand', new THREE.TorusGeometry(.4, .036, 6, 22, Math.PI * 1.35), KMAT.wood, V(LH.x, LH.y + .06, LH.z + .02), new THREE.Euler(0, Math.PI / 2, Math.PI * .325));
      attach('LeftHand', new THREE.CylinderGeometry(.028, .028, .16, 6), KMAT.dark, V(LH.x, LH.y + .06, LH.z + .02));
      attach('LeftHand', new THREE.CylinderGeometry(.006, .006, .78, 4), KMAT.dark, V(LH.x, LH.y + .06, LH.z - .02));
    }
    if (K.weapon === 'dagger') attach('LeftHand', new THREE.BoxGeometry(.035, .3, .02), KMAT.steel, V(LH.x, LH.y - .1, LH.z + .04));
  }
  if (RH) {
    const W = K.weapon;
    if (W === 'sword') {
      attach('RightHand', new THREE.BoxGeometry(.055, .92, .022), KMAT.steel, V(RH.x, RH.y - .3, RH.z + .05));
      attach('RightHand', new THREE.BoxGeometry(.13, .04, .04), KMAT.dark, V(RH.x, RH.y + .14, RH.z + .05));
    }
    if (W === 'spear') {
      attach('RightHand', new THREE.CylinderGeometry(.026, .026, 2.3, 6), KMAT.wood, V(RH.x, RH.y + .25, RH.z + .04));
      attach('RightHand', new THREE.ConeGeometry(.055, .22, 6), KMAT.steel, V(RH.x, RH.y + 1.5, RH.z + .04));
    }
    if (W === 'mace') {
      attach('RightHand', new THREE.CylinderGeometry(.045, .05, .78, 6), KMAT.wood, V(RH.x, RH.y - .22, RH.z + .04));
      attach('RightHand', new THREE.SphereGeometry(.13, 10, 8), KMAT.steel, V(RH.x, RH.y - .62, RH.z + .04));
    }
    if (W === 'club') {
      attach('RightHand', new THREE.CylinderGeometry(.09, .13, 1.25, 7), KMAT.wood, V(RH.x, RH.y - .3, RH.z + .04));
      attach('RightHand', new THREE.SphereGeometry(.24, 10, 8), KMAT.wood, V(RH.x, RH.y - .95, RH.z + .04));
    }
    if (W === 'scythe') {
      attach('RightHand', new THREE.CylinderGeometry(.03, .03, 2.0, 6), KMAT.dark, V(RH.x, RH.y + .2, RH.z + .04));
      attach('RightHand', new THREE.TorusGeometry(.34, .032, 5, 12, Math.PI * .8), KMAT.steel, V(RH.x + .18, RH.y + 1.1, RH.z + .04), new THREE.Euler(0, 0, Math.PI * .15));
    }
    if (W === 'bomb') attach('RightHand', new THREE.SphereGeometry(.14, 12, 10), KMAT.dark, V(RH.x, RH.y - .12, RH.z + .04));
    if (W === 'dagger') attach('RightHand', new THREE.BoxGeometry(.035, .3, .02), KMAT.steel, V(RH.x, RH.y - .1, RH.z + .04));
  }
}
function dressCaster(model, root, type) {
  const D = DRESS[type]; if (!D) return;
  root.updateMatrixWorld(true);
  const bones = {};
  model.traverse(o => { if (o.isBone) bones[o.name.replace(/^mixamorig:?/, '')] = o; });
  const wp = n => bones[n] ? bones[n].getWorldPosition(new THREE.Vector3()) : new THREE.Vector3();
  const cloth = new THREE.MeshStandardMaterial({ color: D.robe, roughness: .9, metalness: 0, side: THREE.DoubleSide });
  const trim = new THREE.MeshStandardMaterial({ color: D.trim, roughness: .5, metalness: .35, side: THREE.DoubleSide });
  const glow = c => new THREE.MeshBasicMaterial({ color: c });
  const attach = (bone, mesh, pos, quat) => {
    const b = bones[bone]; if (!b) return;
    b.updateMatrixWorld(true);
    const wm = new THREE.Matrix4().compose(pos, quat || new THREE.Quaternion(), new THREE.Vector3(1, 1, 1));
    const lm = new THREE.Matrix4().copy(b.matrixWorld).invert().multiply(wm);
    lm.decompose(mesh.position, mesh.quaternion, mesh.scale);
    mesh.castShadow = true; mesh.userData.dress = true; b.add(mesh);
  };
  const hips = wp('Hips'), neck = wp('Neck'), head = wp('Head'), LA = wp('LeftArm'), RA = wp('RightArm'), LH = wp('LeftHand'), RH = wp('RightHand');
  // mid-calf skirt: flares from the waist but ends above the boots so the walk reads
  const prof = []; for (let i = 0; i <= 8; i++) { const t = i / 8; prof.push(new THREE.Vector2(.19 + .21 * Math.pow(t, 1.25) + .02 * Math.sin(t * 6), .5 + (1 - t) * (hips.y + .12 - .5))); }
  attach('Hips', new THREE.Mesh(new THREE.LatheGeometry(prof, 18), cloth), new THREE.Vector3(hips.x, .04, hips.z));
  const hem = new THREE.Mesh(new THREE.TorusGeometry(.4, .03, 6, 20), trim);
  attach('Hips', hem, new THREE.Vector3(hips.x, .54, hips.z), new THREE.Quaternion().setFromEuler(new THREE.Euler(Math.PI / 2, 0, 0)));
  // torso robe over the armour
  const tl = neck.y - hips.y + .1;
  attach('Spine1', new THREE.Mesh(new THREE.CylinderGeometry(.2, .27, tl, 14, 1, true), cloth), new THREE.Vector3(hips.x, hips.y + tl / 2 - .05, hips.z));
  // waist belt: pinches the silhouette so the robe is not one cone
  const sash = new THREE.Mesh(new THREE.TorusGeometry(.27, .045, 6, 16), trim);
  attach('Spine', sash, new THREE.Vector3(hips.x, hips.y + .06, hips.z), new THREE.Quaternion().setFromEuler(new THREE.Euler(Math.PI / 2, 0, 0)));
  // mantle over the shoulders
  attach('Spine2', new THREE.Mesh(new THREE.ConeGeometry(.42, .3, 14, 1, true), cloth), new THREE.Vector3(neck.x, neck.y - .12, neck.z));
  // face: the soldier's black visor goes, a simple skin-toned face takes its place
  model.traverse(o => { if (o.name === 'vanguard_visor') o.visible = false; });
  const skin = new THREE.MeshStandardMaterial({ color: 0xe0aa80, roughness: .7 });
  attach('Head', new THREE.Mesh(new THREE.SphereGeometry(D.hood === 'soft' ? .125 : .15, 16, 12), skin), new THREE.Vector3(head.x, head.y + .13, head.z + .02));
  const eyeM = new THREE.MeshBasicMaterial({ color: 0x1a1216 });
  for (const s of [-1, 1]) attach('Head', new THREE.Mesh(new THREE.SphereGeometry(.022, 8, 6), eyeM), new THREE.Vector3(head.x + s * .055, head.y + .16, head.z + .15));
  // hood lining: a cap behind the head so the armoured soldier head never shows through the back of the open hood
  attach('Head', new THREE.Mesh(new THREE.SphereGeometry(.2, 14, 10, Math.PI * .5 + .2, Math.PI * 1.6, 0, Math.PI * .75), cloth), new THREE.Vector3(head.x, head.y + .11, head.z - .06));
  // hood: wide open at the front so it frames the face instead of covering it
  const hoodGeo = new THREE.SphereGeometry(.24, 16, 12, Math.PI / 2 + 1.05, Math.PI * 2 - 2.1);
  const hood = new THREE.Mesh(hoodGeo, cloth); hood.scale.set(1, D.hood === 'cowl' ? 1.05 : 1.1, 1.05);
  attach('Head', hood, new THREE.Vector3(head.x, head.y + .11, head.z - .07));
  if (D.hood === 'tall') {
    const tip = new THREE.Mesh(new THREE.ConeGeometry(.2, .6, 12, 1, true), cloth);
    attach('Head', tip, new THREE.Vector3(head.x, head.y + .52, head.z - .09), new THREE.Quaternion().setFromEuler(new THREE.Euler(-.35, 0, 0)));
  }
  if (D.hood === 'cowl') {
    const rim = new THREE.Mesh(new THREE.TorusGeometry(.215, .025, 6, 16, Math.PI * 1.45), trim);
    attach('Head', rim, new THREE.Vector3(head.x, head.y + .1, head.z + .04), new THREE.Quaternion().setFromEuler(new THREE.Euler(0, 0, Math.PI * .78)));
  }
  // wide sleeves that break the human outline
  const sleeve = (A, H, bone) => {
    const d = A.clone().sub(H), len = d.length() * 1.05;
    const m = new THREE.Mesh(new THREE.CylinderGeometry(.1, .27, len, 12, 1, true), cloth);
    attach(bone, m, A.clone().add(H).multiplyScalar(.5), new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize()));
    const cuff = new THREE.Mesh(new THREE.TorusGeometry(.27, .025, 6, 14), trim);
    attach(bone, cuff, H.clone().add(new THREE.Vector3(0, .02, 0)), new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 0, 1), d.clone().normalize()));
  };
  sleeve(LA, LH, 'LeftArm'); sleeve(RA, RH, 'RightArm');
  // staff in the right hand, orb on top
  if (D.staff) {
    const sx = RH.x, sz = RH.z, base = RH.y - .55;
    attach('RightHand', new THREE.Mesh(new THREE.CylinderGeometry(.035, .045, D.staff, 8), new THREE.MeshStandardMaterial({ color: 0x4a3322, roughness: .8 })), new THREE.Vector3(sx, base + D.staff / 2, sz));
    attach('RightHand', new THREE.Mesh(new THREE.SphereGeometry(.12, 12, 10), glow(D.orb)), new THREE.Vector3(sx, base + D.staff + .08, sz));
    const halo = new THREE.Mesh(new THREE.SphereGeometry(.22, 12, 10), new THREE.MeshBasicMaterial({ color: D.orb, transparent: true, opacity: .28, depthWrite: false, blending: THREE.AdditiveBlending }));
    attach('RightHand', halo, new THREE.Vector3(sx, base + D.staff + .08, sz));
    if (type === 'wizard') {
      const crown = new THREE.Mesh(new THREE.TorusGeometry(.09, .018, 6, 12), trim);
      attach('RightHand', crown, new THREE.Vector3(sx, base + D.staff - .06, sz), new THREE.Quaternion().setFromEuler(new THREE.Euler(Math.PI / 2, 0, 0)));
    }
  }
  // healer: a glowing hand with a halo
  if (D.handGlow) {
    attach('LeftHand', new THREE.Mesh(new THREE.SphereGeometry(.11, 12, 10), glow(D.orb)), LH.clone().add(new THREE.Vector3(0, -.05, .1)));
    attach('LeftHand', new THREE.Mesh(new THREE.SphereGeometry(.24, 12, 10), new THREE.MeshBasicMaterial({ color: D.orb, transparent: true, opacity: .3, depthWrite: false, blending: THREE.AdditiveBlending })), LH.clone().add(new THREE.Vector3(0, -.05, .1)));
    const cross = new THREE.Mesh(new THREE.BoxGeometry(.18, .05, .02), trim); const cross2 = new THREE.Mesh(new THREE.BoxGeometry(.05, .18, .02), trim);
    attach('Spine2', cross, new THREE.Vector3(neck.x, neck.y - .22, neck.z + .26)); attach('Spine2', cross2, new THREE.Vector3(neck.x, neck.y - .22, neck.z + .26));
  }
  // frost: shards orbiting the chest and a cold ring on the ground
  if (D.aura) {
    for (let i = 0; i < 5; i++) {
      const a = i / 5 * Math.PI * 2, sh = new THREE.Mesh(new THREE.OctahedronGeometry(.07 + (i % 2) * .03), new THREE.MeshBasicMaterial({ color: 0xd8f6ff }));
      attach('Spine1', sh, new THREE.Vector3(hips.x + Math.cos(a) * .5, hips.y + .25 + (i % 3) * .12, hips.z + Math.sin(a) * .5));
    }
    const ring = new THREE.Mesh(new THREE.RingGeometry(.55, .75, 28), new THREE.MeshBasicMaterial({ color: D.aura, transparent: true, opacity: .5, side: THREE.DoubleSide, depthWrite: false, blending: THREE.AdditiveBlending }));
    ring.rotation.x = -Math.PI / 2; ring.position.y = .07; root.add(ring);
  }
}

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
  if (type === 'bulwark') { kit(new THREE.BoxGeometry(.1, .8, .55), MET(0x8a8a96, 0x223344, .15), -.45, 1.1, .2); kit(new THREE.ConeGeometry(.17, .24, 6), MET(0x8a8a96), -.45, 1.62, .2); }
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
  if (type === 'giant') { kit(new THREE.BoxGeometry(.7, .18, .38), MET(0xb08a60), 0, 1.5, -.05); }  // shoulder yoke, sits on the soldier's shoulders
  if (type === 'archers') { kit(new THREE.TorusGeometry(.36, .03, 6, 16, Math.PI), MET(0x7a4a22), .42, 1.1, .32, 0, Math.PI / 2, Math.PI / 2); }
  if (type === 'thunderbird') { kit(new THREE.ConeGeometry(.5, 1.2, 4), MET(0x7fb6ff, 0x224488, .5), 0, 1.3, 0, Math.PI / 2, 0, 0); body.position.y = 1.6; }

  let gm = 1;
  const UNIT_BOOST = UNIT_SCALE;
  const CASTERS_ON = new URLSearchParams(location.search).has('casters');   // off by default: blocky toy style clashes with the soldier body, needs a style decision
  const SOLDIER = ['knight', 'lancer', 'bulwark', 'giant', 'reaper', 'bomber', 'goblins', 'shadow', 'archers'].concat(CASTERS_ON ? [] : ['mender', 'wizard', 'frost']);
  // casters use their own CC0 rigs (Vuena blocky pack, one shared skeleton): wizard, frost witch (princess), mender (hero)
  const CASTER = { wizard: 'blocky_05_wizard', frost: 'blocky_19_princess', mender: 'blocky_01_hero' };
  const casterSrc = CASTERS_ON && CASTER[type] && MODELS[CASTER[type]];
  let src = type === 'thunderbird' ? MODELS.Parrot : (SOLDIER.includes(type) ? MODELS.Soldier : null);
  if (casterSrc) { src = casterSrc; body.traverse(o => { if (o.isMesh) o.visible = false; }); }
  const dressed = !casterSrc && type !== 'knight' && type !== 'frost' && DRESS[type] && src;   // knight + frost are authored in dressUnit
  if (dressed) body.traverse(o => { if (o.isMesh) o.visible = false; });   // the old hat, orb and staff kit is replaced by the dressing
  const preKids = body.children.slice();   // the procedural body and its old kit pieces
  if (src) {
    body.traverse(o => { if (o.isMesh && o.userData.proc) o.visible = false; });
    const model = SkeletonUtils.clone(src.scene);
    const tint = new THREE.Color(C.color);
    model.traverse(o => {
      if (o.isMesh) {
        o.castShadow = true; o.material = o.material.clone();
        if (o.material.color) { if (casterSrc) o.material.color.lerp(tint, type === 'frost' ? .45 : type === 'mender' ? .3 : .12); else o.material.color.multiply(tint).multiplyScalar(1.18); }
        // the base model carries its own baked camo map, which is what made every unit read as
        // the same plastic soldier. drop it and let the generated material map be the surface.
        const fam = DET_OF[type] || 'cloth';
        o.material.map = DET[fam];
        const SURF = { plate: [.45, .55], cloth: [.92, 0], leather: [.8, .05], scale: [.55, .35], robe: [.9, 0] };
        const sf = SURF[fam] || SURF.cloth;
        o.material.roughness = sf[0]; o.material.metalness = sf[1];

      }
    });
    model.updateMatrixWorld(true);
    const bb = new THREE.Box3().setFromObject(model, true), sz = new THREE.Vector3(); bb.getSize(sz);   // precise: from the skinned vertices
    const targetH = type === 'thunderbird' ? 1.2 : 1.95;
    // the detail map is sampled in the model's own units, which can be tens or hundreds of
    // units tall, so the tiling has to be derived from its real height or it mips to flat grey

    const kk = sz.y > .01 && isFinite(sz.y) ? targetH / sz.y : 1;
    model.scale.multiplyScalar(kk);
    if (type !== 'thunderbird') model.position.y = -bb.min.y * kk;
    window.__soldierBox = [sz.x, sz.y, sz.z, kk];
    if (type === 'thunderbird') { model.rotation.y = Math.PI; body.position.y = 2.2; }
    body.add(model);
    const mixer = new THREE.AnimationMixer(model), acts = {};
    for (const c of src.animations) acts[c.name] = mixer.clipAction(c);
    if (acts.idle && !acts.Idle) acts.Idle = acts.idle;
    if (acts.walk && !acts.Walk) acts.Walk = acts.walk;
    if (acts.Idle) acts.Idle.play();
    if (acts.Walk) { acts.Walk.play(); acts.Walk.weight = 0; }
    if (acts.parrot_A_) { acts.parrot_A_.play(); acts.parrot_A_.timeScale = 1.6; }
    mixer.update(.01);   // pose immediately, never show the T-pose
    if (dressed) { g.updateMatrixWorld(true); dressCaster(model, g, type); }
    else {
      // the soldier body replaces the procedural one entirely: the old kit pieces (the giant's
      // shoulder box, the knight's cone helm, the archers' torus bow) were still drawing over it
      for (const c of preKids) c.visible = false;
      g.updateMatrixWorld(true); dressUnit(model, g, type, team);
    }
    g.userData.mixer = mixer; g.userData.acts = acts; gm = 1;
    // anim batch 1: expose the rig's bones under stripped names (Hips, Spine1,
    // RightArm, ...) so the signature-attack engine in attacks.js/main.js can pose
    // them additively over the clip. base quaternions are NOT stored: the mixer
    // rewrites every bone each frame before the engine adds its offsets.
    const boneMap = {};
    model.traverse(o => { if (o.isBone) boneMap[o.name.replace(/^mixamorig:?/, '')] = o; });
    g.userData.bones = boneMap;
  }

  const disc = new THREE.Mesh(new THREE.RingGeometry(.52, .72, 28), new THREE.MeshBasicMaterial({ color: tc, transparent: true, opacity: .75, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide }));
  disc.rotation.x = -Math.PI / 2; disc.position.y = .05; g.add(disc);
  const shadow = new THREE.Mesh(new THREE.CircleGeometry(.5, 16), new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: .32, depthWrite: false }));
  shadow.rotation.x = -Math.PI / 2; shadow.position.y = .03; g.add(shadow);

  // characters were reading small on a phone screen: one global boost, tuned against the
  // camera fit, so every unit type grows together and the relative sizes stay as designed
  g.scale.setScalar(s * gm * UNIT_BOOST);
  g.userData.fly = !!C.flying;
  g.userData.animT = Math.random() * 6;
  return g;
}

function paint(g, c) {
  const n = g.attributes.position.count, arr = new Float32Array(n * 3);
  for (let k = 0; k < n * 3; k += 3) { arr[k] = c.r; arr[k + 1] = c.g; arr[k + 2] = c.b; }
  g.setAttribute('color', new THREE.BufferAttribute(arr, 3));
  return g;
}
const _v = new THREE.Vector3(), _q = new THREE.Quaternion(), _e = new THREE.Euler();

// one ring of carved stone blocks at a given height
function course(out, radius, y, courseH, count, depth, base, tint) {
  for (let i = 0; i < count; i++) {
    const a = (i + .5) / count * Math.PI * 2 + (Math.random() - .5) * .06;
    const w = (2 * Math.PI * radius / count) * (.80 + Math.random() * .17);
    const h = courseH * (.84 + Math.random() * .14);
    const d = depth * (.85 + Math.random() * .3);
    const g = new THREE.BoxGeometry(w, h, d);
    _e.set((Math.random() - .5) * .035, a, (Math.random() - .5) * .035, 'YXZ');
    _q.setFromEuler(_e);
    const rr = radius + (Math.random() - .5) * .05;
    _v.set(Math.sin(a) * rr, y + (Math.random() - .5) * .02, Math.cos(a) * rr);
    g.applyMatrix4(new THREE.Matrix4().compose(_v, _q, new THREE.Vector3(1, 1, 1)));
    const c = base.clone().offsetHSL(0, (Math.random() - .5) * .02, tint + (Math.random() - .5) * .075);
    out.push(paint(g, c));
  }
}

function defender(kind) {
  const g = new THREE.Group();
  const skin = M(0xd8a878), dark = M(0x2a2a2e);
  if (kind === 'archer') {
    const tunic = M(0x3f6b3a);
    const torso = new THREE.Mesh(new THREE.CylinderGeometry(.17, .21, .58, 8), tunic); torso.position.y = .78;
    const head = new THREE.Mesh(new THREE.SphereGeometry(.16, 10, 8), skin); head.position.y = 1.16;
    const hood = new THREE.Mesh(new THREE.ConeGeometry(.2, .32, 8), tunic); hood.position.y = 1.25;
    const legL = new THREE.Mesh(new THREE.CylinderGeometry(.065, .055, .52, 6), dark); legL.position.set(-.09, .26, 0);
    const legR = legL.clone(); legR.position.x = .09;
    const bow = new THREE.Mesh(new THREE.TorusGeometry(.3, .032, 6, 14, Math.PI * 1.2), M(0x6b4a2a));
    bow.position.set(.24, .88, .1); bow.rotation.set(Math.PI / 2, 0, .5);
    const string = new THREE.Mesh(new THREE.CylinderGeometry(.012, .012, .56, 4), M(0xe8e2d0));
    string.position.set(.36, .88, .1); string.rotation.z = .25;
    const quiver = new THREE.Mesh(new THREE.CylinderGeometry(.075, .075, .5, 8), M(0x5a3a22));
    quiver.position.set(-.15, .88, -.16); quiver.rotation.z = .35;
    g.add(torso, head, hood, legL, legR, bow, string, quiver);
  } else {
    const robe = new THREE.Mesh(new THREE.ConeGeometry(.32, 1.0, 10), M(0x3a2a5e)); robe.position.y = .5;
    const shoulders = new THREE.Mesh(new THREE.SphereGeometry(.22, 10, 8), M(0x4a3573)); shoulders.position.y = .96;
    const head = new THREE.Mesh(new THREE.SphereGeometry(.15, 10, 8), skin); head.position.y = 1.14;
    const hood = new THREE.Mesh(new THREE.ConeGeometry(.21, .38, 8), M(0x241a3e)); hood.position.y = 1.26;
    const staff = new THREE.Mesh(new THREE.CylinderGeometry(.035, .035, 1.6, 6), M(0x5a4630)); staff.position.set(.3, .8, 0);
    const orb = new THREE.Mesh(new THREE.SphereGeometry(.13, 10, 8), new THREE.MeshBasicMaterial({ color: 0x9fd8ff })); orb.position.set(.3, 1.62, 0);
    const glow = new THREE.PointLight(0x9fd8ff, 1.6, 3.2, 1.6); glow.position.set(.3, 1.62, 0);
    g.add(robe, shoulders, head, hood, staff, orb, glow);
  }
  g.traverse(o => { if (o.isMesh) o.castShadow = true; });
  return g;
}

export function buildTower(team, king, variant) {
  const g = new THREE.Group(), tc = TEAM[team];
  const r = king ? 4.2 : 3.0, h = king ? 6.2 : 4.7;
  const parts = [];
  const base = new THREE.Color(0x9d968a);

  // dark mortar core the blocks sit proud of, so every joint reads as a recess
  const core = new THREE.Mesh(new THREE.CylinderGeometry(r * .93, r * 1.02, h, 24), new THREE.MeshStandardMaterial({ color: 0x4d4943, roughness: 1 }));
  core.position.y = h / 2; core.receiveShadow = true; core.castShadow = true; g.add(core);

  // plinth of big foundation blocks
  course(parts, r * 1.08, .38, .78, Math.round(r * 5.2), .62, base, -.10);
  // main shaft: seven courses, each slightly narrower (batter) and darker at the base
  const courses = king ? 8 : 7;
  for (let c = 0; c < courses; c++) {
    const t = c / (courses - 1);
    const y = .95 + c * ((h - 1.0) / courses) + .5;
    const rad = r * (1.0 - t * .07);
    course(parts, rad, y, (h - 1.0) / courses, Math.round(rad * 5.6), .42, base, -.02 - (1 - t) * .05);
  }
  // corbel brackets under the top ring
  for (let i = 0; i < 14; i++) {
    const a = i / 14 * Math.PI * 2;
    const g2 = new THREE.CylinderGeometry(.16, .3, .62, 4);
    g2.rotateY(Math.PI / 4); g2.rotateX(Math.PI / 2);
    _e.set(0, a, 0, 'YXZ'); _q.setFromEuler(_e);
    _v.set(Math.sin(a) * r * .99, h - .32, Math.cos(a) * r * .99);
    g2.applyMatrix4(new THREE.Matrix4().compose(_v, _q, new THREE.Vector3(1, 1, 1)));
    parts.push(paint(g2, base.clone().offsetHSL(0, 0, -.06 + Math.random() * .05)));
  }
  // top ring
  course(parts, r * 1.12, h + .18, .52, Math.round(r * 5.8), .5, base, .02);

  // carved merlons: tapered square frustums with chamfered corners, alternating with gaps
  for (let i = 0; i < 12; i++) {
    if (i % 2) continue;
    const a = i / 12 * Math.PI * 2;
    const g2 = new THREE.CylinderGeometry(.42, .58, 1.25, 4);
    g2.rotateY(Math.PI / 4);
    _e.set(0, a, 0, 'YXZ'); _q.setFromEuler(_e);
    _v.set(Math.sin(a) * r * 1.1, h + 1.0, Math.cos(a) * r * 1.1);
    g2.applyMatrix4(new THREE.Matrix4().compose(_v, _q, new THREE.Vector3(1, 1, 1)));
    parts.push(paint(g2, base.clone().offsetHSL(0, 0, .04 + Math.random() * .06)));
  }

  // arrow slits cut into the shaft
  const slit = new THREE.MeshStandardMaterial({ color: 0x191713, roughness: 1 });
  for (const [a, yy] of [[.5, h * .45], [2.6, h * .58], [4.4, h * .38]]) {
    const m = new THREE.Mesh(new THREE.BoxGeometry(.3, king ? 1.3 : 1.0, .5), slit);
    m.position.set(Math.sin(a) * r * .97, yy, Math.cos(a) * r * .97);
    m.rotation.y = a; g.add(m);
    const arch = new THREE.Mesh(new THREE.CylinderGeometry(.15, .15, .5, 8, 1, false, 0, Math.PI), slit);
    arch.rotation.set(Math.PI / 2, 0, a); arch.position.set(Math.sin(a) * r * .97, yy + (king ? .65 : .5), Math.cos(a) * r * .97);
    g.add(arch);
  }

  const stoneMesh = new THREE.Mesh(mergeGeometries(parts, false), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .95, metalness: .02 }));
  stoneMesh.castShadow = true; stoneMesh.receiveShadow = true; g.add(stoneMesh);

  // team banner and pennant
  const flag = new THREE.Mesh(new THREE.PlaneGeometry(1.7, 2.2), new THREE.MeshStandardMaterial({ color: tc, roughness: .85, side: THREE.DoubleSide }));
  flag.position.set(0, h * .55, r * 1.18); flag.castShadow = true; g.add(flag);
  const pole = new THREE.Mesh(new THREE.CylinderGeometry(.06, .06, 2.8, 6), new THREE.MeshStandardMaterial({ color: 0x2e2a25, roughness: 1 }));
  pole.position.set(0, h + 2.0, 0); g.add(pole);
  const pennant = new THREE.Mesh(new THREE.PlaneGeometry(1.5, .9), new THREE.MeshBasicMaterial({ color: tc, side: THREE.DoubleSide }));
  pennant.position.set(.75, h + 2.9, 0); g.add(pennant);
  if (king) { const crown = new THREE.Mesh(new THREE.ConeGeometry(1.5, 1.7, 6), MET(0xffd34d, 0x553300, .6)); crown.position.y = h + 3.6; crown.castShadow = true; g.add(crown); }
  // platform floor so the top reads as a battlement walk, not an open well
  const floor = new THREE.Mesh(new THREE.CylinderGeometry(r * 1.06, r * 1.06, .26, 28), new THREE.MeshStandardMaterial({ color: 0x6b665d, roughness: 1 }));
  floor.position.y = h + .33; floor.receiveShadow = true; g.add(floor);
  const floorIn = new THREE.Mesh(new THREE.CylinderGeometry(r * .8, r * .8, .06, 24), new THREE.MeshStandardMaterial({ color: 0x565149, roughness: 1 }));
  floorIn.position.y = h + .47; floorIn.receiveShadow = true; g.add(floorIn);

  // gate on the face toward the enemy lane
  const gz = (team === 0 ? -1 : 1) * r * .99;
  const gateFrame = new THREE.Mesh(new THREE.BoxGeometry(1.9, 2.5, .5), new THREE.MeshStandardMaterial({ color: 0x4a463f, roughness: 1 }));
  gateFrame.position.set(0, 1.25, gz * 1.01); g.add(gateFrame);
  const door = new THREE.Mesh(new THREE.BoxGeometry(1.45, 2.1, .22), new THREE.MeshStandardMaterial({ color: 0x5a3a22, roughness: .95 }));
  door.position.set(0, 1.05, gz * 1.06); g.add(door);
  for (const yy of [.6, 1.5]) {
    const band = new THREE.Mesh(new THREE.BoxGeometry(1.5, .12, .05), new THREE.MeshStandardMaterial({ color: 0x2c2c30, metalness: .7, roughness: .5 }));
    band.position.set(0, yy, gz * 1.13); g.add(band);
  }
  const arch = new THREE.Mesh(new THREE.CylinderGeometry(.75, .75, .3, 12, 1, false, 0, Math.PI), new THREE.MeshStandardMaterial({ color: 0x4a463f, roughness: 1 }));
  arch.rotation.set(Math.PI / 2, 0, 0); arch.position.set(0, 2.1, gz * 1.02); g.add(arch);
  g.userData.gate = door;

  // defenders standing on the platform, silhouettes readable at the game camera
  const figs = [];
  if (variant) {
    const n = 3;
    for (let i = 0; i < n; i++) {
      const a = (i - 1) * .5 + (variant === 'archer' ? .35 : -.35);
      const f = defender(variant);
      f.position.set(Math.sin(a) * r * .52, h + .5, Math.cos(a) * r * .52);
      f.rotation.y = a + Math.PI;
      f.scale.setScalar(1.15); f.visible = false;
      g.add(f); figs.push(f);
    }
  }
  g.userData.flag = flag; g.userData.h = h; g.userData.figs = figs;

  // bake the static detail meshes into one mesh per distinct material: fewer draw calls per tower
  const keep = new Set([flag, pennant, door, stoneMesh, ...figs]);
  const groups = new Map();
  for (const o of [...g.children]) {
    if (!o.isMesh || keep.has(o) || o.material.type !== 'MeshStandardMaterial' || o.material.transparent) continue;
    o.updateMatrix();
    const geo = o.geometry.clone();
    for (const n of Object.keys(geo.attributes)) if (!['position', 'normal', 'uv'].includes(n)) geo.deleteAttribute(n);
    geo.applyMatrix4(o.matrix);
    const ng = geo.index ? geo.toNonIndexed() : geo;
    const key = [o.material.color.getHex(), o.material.roughness, o.material.metalness, o.material.emissive.getHex(), o.material.side].join('|');
    if (!groups.has(key)) groups.set(key, { mat: o.material, list: [], recv: false });
    const grp = groups.get(key); grp.list.push(ng); grp.recv = grp.recv || o.receiveShadow;
    g.remove(o);
  }
  for (const { mat, list, recv } of groups.values()) {
    const merged = mergeGeometries(list, false); if (!merged) continue;
    const m = new THREE.Mesh(merged, mat); m.castShadow = true; m.receiveShadow = true; g.add(m);
  }
  return g;
}
