import * as THREE from 'three';

const _SP = new URLSearchParams(location.search).get('spacing') || (innerWidth / innerHeight < .9 ? 3.4 : 1.34), _K = +_SP / 2.1;
const _X = +(new URLSearchParams(location.search).get('xk') || (innerWidth / innerHeight < .9 ? .76 : 1));
export const BRUSH = [[14 * _X, -7 * _K, 4.2], [-5 * _X, 10.5 * _K, 3.4], [5 * _X, -10.5 * _K, 3.4], [-14 * _X, 11 * _K, 3.0], [14 * _X, -11 * _K, 3.0]];
export const FOG_ON = true;

function softCircle(size, inner, color) {
  const c = document.createElement('canvas'); c.width = c.height = size;
  const g = c.getContext('2d');
  const grd = g.createRadialGradient(size / 2, size / 2, size * inner, size / 2, size / 2, size / 2);
  grd.addColorStop(0, color.replace('ALPHA', '1'));
  grd.addColorStop(.72, color.replace('ALPHA', '.85'));
  grd.addColorStop(1, color.replace('ALPHA', '0'));
  g.fillStyle = grd; g.fillRect(0, 0, size, size);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}

// deterministic mottling so the veil does not flicker between updates
function mottle(CW, CH) {
  const c = document.createElement('canvas'); c.width = CW; c.height = CH;
  const g = c.getContext('2d');
  let s = 1337;
  const rnd = () => (s = (s * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff;
  for (let i = 0; i < 90; i++) {
    const x = rnd() * CW, y = rnd() * CH, r = 14 + rnd() * 46;
    const grd = g.createRadialGradient(x, y, 0, x, y, r);
    const a = .05 + rnd() * .09;
    grd.addColorStop(0, `rgba(0,0,0,${a})`);
    grd.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = grd; g.beginPath(); g.arc(x, y, r, 0, 7); g.fill();
  }
  return c;
}

export function createFog(scene, W, L) {
  const CW = 320, CH = 250;
  const cv = document.createElement('canvas'); cv.width = CW; cv.height = CH;
  const ctx = cv.getContext('2d');
  const out = document.createElement('canvas'); out.width = CW; out.height = CH;
  const octx = out.getContext('2d');
  const mot = mottle(CW, CH);
  const tex = new THREE.CanvasTexture(out);
  tex.colorSpace = THREE.SRGBColorSpace;
  const PW = W * 2.4, PL = L * 2.4;
  const plane = new THREE.Mesh(
    new THREE.PlaneGeometry(PW, PL),
    new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false, opacity: 1 })
  );
  plane.rotation.x = -Math.PI / 2;
  plane.position.y = .5;
  plane.renderOrder = 2;
  scene.add(plane);

  // brush patches: darker, softer ground so the player can see where concealment is
  const brushTex = softCircle(128, .04, 'rgba(30,48,28,ALPHA)');
  for (const [x, z, r] of BRUSH) {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(r * 2.3, r * 2.3), new THREE.MeshBasicMaterial({ map: brushTex, transparent: true, depthWrite: false, opacity: .34 }));
    m.rotation.x = -Math.PI / 2; m.position.set(x, .07, z); scene.add(m);
  }

  const px = (x) => (x + PW / 2) / PW * CW;
  const py = (z) => (z + PL / 2) / PL * CH;
  const pr = (r) => r / PW * CW;

  // border feather mask: 1 in the middle, 0 at the edges, so the plane has no visible seam
  function feather() {
    octx.globalCompositeOperation = 'destination-in';
    const gx = octx.createLinearGradient(0, 0, CW, 0);
    gx.addColorStop(0, 'rgba(0,0,0,0)'); gx.addColorStop(.22, 'rgba(0,0,0,1)');
    gx.addColorStop(.78, 'rgba(0,0,0,1)'); gx.addColorStop(1, 'rgba(0,0,0,0)');
    octx.fillStyle = gx; octx.fillRect(0, 0, CW, CH);
    const gy = octx.createLinearGradient(0, 0, 0, CH);
    gy.addColorStop(0, 'rgba(0,0,0,0)'); gy.addColorStop(.2, 'rgba(0,0,0,1)');
    gy.addColorStop(.8, 'rgba(0,0,0,1)'); gy.addColorStop(1, 'rgba(0,0,0,0)');
    octx.fillStyle = gy; octx.fillRect(0, 0, CW, CH);
    octx.globalCompositeOperation = 'source-over';
  }

  return {
    plane, tex,
    update(sources) {
      ctx.globalCompositeOperation = 'source-over';
      ctx.clearRect(0, 0, CW, CH);
      ctx.fillStyle = 'rgba(40,52,66,0.42)';
      ctx.fillRect(0, 0, CW, CH);
      ctx.drawImage(mot, 0, 0);
      // torch-lit and tower-lit ground reads warmer than open ground
      ctx.globalCompositeOperation = 'destination-out';
      { const gz = ctx.createLinearGradient(0, py(-L * .1), 0, py(L * .2)); // the player's own half is always visible
        gz.addColorStop(0, 'rgba(0,0,0,0)'); gz.addColorStop(1, 'rgba(0,0,0,1)');
        ctx.fillStyle = gz; ctx.fillRect(0, py(-L * .1), CW, CH); }
      for (const s of sources) {
        const R = pr(s.r), X = px(s.x), Y = py(s.z);
        const g = ctx.createRadialGradient(X, Y, R * .25, X, Y, R);
        g.addColorStop(0, 'rgba(0,0,0,1)');
        g.addColorStop(.55, 'rgba(0,0,0,.95)');
        g.addColorStop(.85, 'rgba(0,0,0,.55)');
        g.addColorStop(1, 'rgba(0,0,0,0)');
        ctx.fillStyle = g;
        ctx.beginPath(); ctx.arc(X, Y, R, 0, 7); ctx.fill();
      }
      ctx.globalCompositeOperation = 'source-over';
      octx.clearRect(0, 0, CW, CH);
      octx.filter = 'blur(3px)';
      octx.drawImage(cv, 0, 0);
      octx.filter = 'none';
      feather();
      tex.needsUpdate = true;
    }
  };
}
