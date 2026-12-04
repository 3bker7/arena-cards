import * as THREE from 'three';
import { buildSmokeAtlas } from './smokeatlas.js';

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
    uniforms: { tVeil: { value: tex }, uTime: { value: 0 }, uMaskScale: { value: new THREE.Vector2(PW / MW, PL / ML) },
      tAtlas: { value: (() => { const at = buildSmokeAtlas(); const tx = new THREE.CanvasTexture(at.canvas);
        tx.minFilter = tx.magFilter = THREE.LinearFilter; tx.generateMipmaps = false;
        tx.wrapS = tx.wrapT = THREE.ClampToEdgeWrapping; tx.needsUpdate = true;
        console.log('smoke atlas', at.grid + 'x' + at.grid, at.ms.toFixed(0) + 'ms'); window.__atlas = at.canvas; return tx; })() } },
    transparent: true, depthWrite: false, depthTest: false,
    vertexShader: `varying vec2 vUv; varying vec3 vW;
      void main(){ vUv = uv; vW = (modelMatrix * vec4(position, 1.0)).xyz; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader: `
      uniform sampler2D tVeil; uniform sampler2D tAtlas; uniform float uTime; uniform vec2 uMaskScale;
      varying vec2 vUv; varying vec3 vW;
      void main(){
        // the mask covers a fixed rect around the arena; outside it the texture clamps to solid
        vec2 muv = (vUv - 0.5) * uMaskScale + 0.5;
        float mask = texture2D(tVeil, muv).a;
        // pre-baked smoke: two fetches of the same atlas at different scales and drifts,
        // so the tiling cannot be found by eye
        float fr = mod(floor(uTime * 10.0), 64.0);
        vec2 cell = vec2(mod(fr, 8.0), floor(fr / 8.0));
        vec2 P = vW.xz;
        vec2 warp = vec2(sin(P.y * 0.021 + uTime * 0.03), cos(P.x * 0.024 - uTime * 0.025)) * 0.20;
        vec2 tA = fract(P * 0.028 + warp + vec2(uTime * 0.016, -uTime * 0.010));
        mat2 R = mat2(0.87, 0.50, -0.50, 0.87);
        vec2 tB = fract(R * P * 0.0092 + warp * 0.5 + vec2(-uTime * 0.006, uTime * 0.004));
        float sA = texture2D(tAtlas, (cell + tA * 0.9922 + 0.0039) / 8.0).r;
        float sB = texture2D(tAtlas, (cell + tB * 0.9922 + 0.0039) / 8.0).r;
        float churn = sA * 0.62 + sB * 0.38;
        // body saturates, so ground and anything standing in the fog are swallowed;
        // the rim is frayed by the smoke itself, so no arc survives
        float m = mask + (churn - 0.5) * 0.85;
        float cover = smoothstep(0.18, 0.55, m);
        float depth = smoothstep(0.32, 0.72, m);
        vec3 deepC = vec3(0.120, 0.122, 0.132);
        vec3 warmC = vec3(0.335, 0.297, 0.256);
        vec3 thinC = vec3(0.440, 0.398, 0.348);
        vec3 col = mix(deepC, warmC, smoothstep(0.22, 0.82, churn));
        col *= mix(0.78, 1.0, 1.0 - depth);
        float edgeT = 1.0 - depth;
        col = mix(col, thinC, edgeT * edgeT * 0.9);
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
