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
  const MW = W * 2.4, ML = L * 2.4;      // world rect the mask canvas covers
  const PW = W * 26, PL = L * 14;        // the smoke plane covers the whole visible world
  const smokeMat = new THREE.ShaderMaterial({
    uniforms: { tVeil: { value: tex }, uTime: { value: 0 }, uMaskScale: { value: new THREE.Vector2(PW / MW, PL / ML) } },
    transparent: true, depthWrite: false, depthTest: false,
    vertexShader: `varying vec2 vUv; varying vec3 vW;
      void main(){ vUv = uv; vW = (modelMatrix * vec4(position, 1.0)).xyz; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader: `
      uniform sampler2D tVeil; uniform float uTime; uniform vec2 uMaskScale; varying vec2 vUv; varying vec3 vW;
      float hash(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
      float vnoise(vec2 p){
        vec2 i = floor(p), f = fract(p);
        float a = hash(i), b = hash(i + vec2(1.0, 0.0)), c = hash(i + vec2(0.0, 1.0)), d = hash(i + vec2(1.0, 1.0));
        vec2 u = f * f * (3.0 - 2.0 * f);
        return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
      }
      float fbm3(vec2 p){ float v = 0.0, a = 0.55; for (int i = 0; i < 3; i++) { v += a * vnoise(p); p = p * 2.07 + 11.7; a *= 0.5; } return v; }
      void main(){
        // the mask covers a fixed rect around the arena; outside it the texture clamps to solid
        vec2 muv = (vUv - 0.5) * uMaskScale + 0.5;
        float mask = texture2D(tVeil, muv).a;
        // noise in world units, so its scale does not change with the size of the plane
        vec2 P = vW.xz;
        vec2 drift = vec2(uTime * 0.020, -uTime * 0.013);
        // layer 1: slow heavy drift, domain warps everything else so the mass billows
        float wq = vnoise(P * 0.012 + drift * 0.4) * 0.6 + vnoise(P * 0.026 + 7.3 + drift * 0.3) * 0.4;
        vec2 warp = vec2(wq, vnoise(P * 0.012 + vec2(5.3, 1.7) + drift * 0.4));
        // layer 2: the body as a height field, lit like a cloud top so it has volume
        vec2 p = P * 0.035 + drift + (warp - 0.5) * 1.1;
        float e = 0.9;
        float h = fbm3(p), hx = fbm3(p + vec2(e, 0.0)), hy = fbm3(p + vec2(0.0, e));
        vec3 nrm = normalize(vec3((h - hx) * 0.85, (h - hy) * 0.85, 1.0));
        float lit = smoothstep(0.12, 0.95, clamp(dot(nrm, normalize(vec3(-0.45, 0.62, 0.64))), 0.0, 1.0));
        // layer 3: fast fine grain
        float n2 = vnoise(P * 0.09 - drift * 1.6);
        float n3 = vnoise(P * 0.22 + drift * 2.4);
        float churn = h * 0.62 + n2 * 0.24 + n3 * 0.14;
        // body saturates: ground never shows through. the rim is warped hard so no arc survives
        float m = mask + (churn - 0.55) * 0.95 + (n3 - 0.5) * 0.10;
        float cover = smoothstep(0.16, 0.52, m);
        float depth = smoothstep(0.30, 0.70, m);
        vec3 deepC = vec3(0.118, 0.120, 0.130);
        vec3 warmC = vec3(0.330, 0.292, 0.252);
        vec3 thinC = vec3(0.430, 0.390, 0.342);
        vec3 col = mix(deepC, warmC, lit * (0.70 + 0.30 * lit));
        col *= mix(0.80, 1.0, 1.0 - depth);
        float edgeT = 1.0 - depth;
        col = mix(col, thinC, edgeT * edgeT * 0.9);
        col *= 0.95 + 0.10 * n3;
        gl_FragColor = vec4(col, cover);
      }`
  });
  const plane = new THREE.Mesh(new THREE.PlaneGeometry(PW, PL), smokeMat);
  plane.rotation.x = -Math.PI / 2;
  plane.position.y = .9;
  plane.renderOrder = 2;
  scene.add(plane);


  const px = (x) => (x + MW / 2) / MW * CW;
  const py = (z) => (z + ML / 2) / ML * CH;
  const pr = (r) => r / MW * CW;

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
    plane, tex, smokeMat,
    update(sources) {
      ctx.globalCompositeOperation = 'source-over';
      ctx.clearRect(0, 0, CW, CH);
      ctx.fillStyle = 'rgba(38,50,58,1)';
      ctx.fillRect(0, 0, CW, CH);
      // nothing is permanently revealed: the veil is only lifted by live vision sources
      ctx.globalCompositeOperation = 'destination-out';
      for (const s of sources) {
        const R = pr(s.r), X = px(s.x), Y = py(s.z);
        const g = ctx.createRadialGradient(X, Y, R * .25, X, Y, R);
        g.addColorStop(0, 'rgba(0,0,0,1)');
        g.addColorStop(.80, 'rgba(0,0,0,.97)');
        g.addColorStop(.93, 'rgba(0,0,0,.55)');
        g.addColorStop(1, 'rgba(0,0,0,0)');
        ctx.fillStyle = g;
        ctx.beginPath(); ctx.arc(X, Y, R, 0, 7); ctx.fill();
      }
      ctx.globalCompositeOperation = 'source-over';
      octx.clearRect(0, 0, CW, CH);
      octx.filter = 'blur(2px)';
      octx.drawImage(cv, 0, 0);
      octx.filter = 'none';
      // the blur eats the outer pixels; restore them solid so the clamped border is opaque
      octx.fillStyle = 'rgba(38,50,58,1)';
      octx.fillRect(0, 0, CW, 3); octx.fillRect(0, CH - 3, CW, 3);
      octx.fillRect(0, 0, 3, CH); octx.fillRect(CW - 3, 0, 3, CH);
      tex.needsUpdate = true;
      smokeMat.uniforms.uTime.value = performance.now() / 1000;
    }
  };
}
