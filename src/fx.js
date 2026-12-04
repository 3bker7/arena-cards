import * as THREE from 'three';

const MAX = 260;
const geo = new THREE.SphereGeometry(.12, 6, 6);
const mat = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: .9, blending: THREE.AdditiveBlending, depthWrite: false });
const pool = [];
let scene = null;

export const FX = {
  init(sc) {
    scene = sc;
    for (let i = 0; i < MAX; i++) {
      const m = new THREE.Mesh(geo, mat.clone()); m.visible = false; sc.add(m);
      pool.push({ m, life: 0, max: 1, vx: 0, vy: 0, vz: 0, g: 0, size: 1 });
    }
  },
  spawn(x, y, z, vx, vy, vz, color, size, life, gravity = 0) {
    const p = pool.find(p => p.life <= 0); if (!p) return;
    p.m.position.set(x, y, z); p.m.scale.setScalar(size); p.m.material.color.setHex(color);
    p.m.material.opacity = .95; p.m.visible = true;
    p.vx = vx; p.vy = vy; p.vz = vz; p.g = gravity; p.life = life; p.max = life; p.size = size;
  },
  burst(x, y, z, color, n = 10, speed = 4, life = .5, size = .9, gravity = -6) {
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2, e = Math.random() * Math.PI - Math.PI / 2;
      const s = speed * (.4 + Math.random() * .8);
      this.spawn(x, y, z, Math.cos(a) * Math.cos(e) * s, Math.sin(e) * s + speed * .4, Math.sin(a) * Math.cos(e) * s, color, size * (.6 + Math.random() * .8), life * (.7 + Math.random() * .6), gravity);
    }
  },
  dust(x, z, color = 0xb9a98a) { this.burst(x, .2, z, color, 6, 2, .5, .8, -3); },
  update(dt) {
    for (const p of pool) {
      if (p.life <= 0) continue;
      p.life -= dt;
      if (p.life <= 0) { p.m.visible = false; continue; }
      p.vy += p.g * dt;
      p.m.position.x += p.vx * dt; p.m.position.y += p.vy * dt; p.m.position.z += p.vz * dt;
      if (p.m.position.y < .05) { p.m.position.y = .05; p.vy *= -.35; p.vx *= .7; p.vz *= .7; }
      const k = p.life / p.max;
      p.m.material.opacity = .95 * k;
      p.m.scale.setScalar(p.size * (.5 + k * .8));
    }
  }
};

export const RINGS = [];
export function ring(sc, x, z, color, r = 2, life = .5) {
  const m = new THREE.Mesh(new THREE.RingGeometry(.4, .55, 40), new THREE.MeshBasicMaterial({ color, transparent: true, opacity: .85, side: THREE.DoubleSide, depthWrite: false, blending: THREE.AdditiveBlending }));
  m.rotation.x = -Math.PI / 2; m.position.set(x, .1, z); sc.add(m);
  RINGS.push({ m, t: 0, life, r });
}
export function updateRings(dt) {
  for (let i = RINGS.length - 1; i >= 0; i--) {
    const g = RINGS[i]; g.t += dt;
    const k = g.t / g.life;
    if (k >= 1) { g.m.parent && g.m.parent.remove(g.m); g.m.geometry.dispose(); g.m.material.dispose(); RINGS.splice(i, 1); continue; }
    const s = .4 + k * g.r;
    g.m.scale.setScalar(s / .5);
    g.m.material.opacity = .85 * (1 - k);
  }
}
