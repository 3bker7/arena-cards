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
  const smokeMat = new THREE.ShaderMaterial({
    uniforms: { tVeil: { value: tex }, uTime: { value: 0 } },
    transparent: true, depthWrite: false, depthTest: false,
    vertexShader: `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader: `
      uniform sampler2D tVeil; uniform float uTime; varying vec2 vUv;
      float hash(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
      float vnoise(vec2 p){
        vec2 i = floor(p), f = fract(p);
        float a = hash(i), b = hash(i + vec2(1.0, 0.0)), c = hash(i + vec2(0.0, 1.0)), d = hash(i + vec2(1.0, 1.0));
        vec2 u = f * f * (3.0 - 2.0 * f);
        return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
      }
      float fbm2(vec2 p){ return 0.58 * vnoise(p) + 0.30 * vnoise(p * 2.03 + 11.7); }
      float fbm3(vec2 p){ float v = 0.0, a = 0.55; for (int i = 0; i < 3; i++) { v += a * vnoise(p); p = p * 2.07 + 11.7; a *= 0.5; } return v; }
      void main(){
        float mask = texture2D(tVeil, vUv).a;
        // layer 1: slow heavy drift, domain warps the rest so the mass billows instead of sliding
        vec2 drift = vec2(uTime * 0.006, -uTime * 0.004);
        vec2 q = vUv * vec2(3.4, 4.4) + drift;
        vec2 warp = vec2(fbm2(q), fbm2(q + vec2(5.3, 1.7)));
        // layer 2: the smoke body as a height field, lit like a cloud top so it has volume
        vec2 p = vUv * vec2(11.0, 14.0) + drift * 2.4 + (warp - 0.5) * 1.05;
        float e = 0.03;
        float h  = fbm3(p), hx = fbm3(p + vec2(e, 0.0)), hy = fbm3(p + vec2(0.0, e));
        vec3 nrm = normalize(vec3((h - hx) * 30.0, (h - hy) * 30.0, 1.0));
        float lit = smoothstep(0.12, 0.95, clamp(dot(nrm, normalize(vec3(-0.45, 0.62, 0.64))), 0.0, 1.0));
        // layer 3: fine grain, fast, breaks the smooth gradient up
        float n2 = vnoise(vUv * vec2(19.0, 25.0) + vec2(uTime * 0.026, uTime * 0.017));
        float n3 = vnoise(vUv * vec2(41.0, 53.0) - vec2(uTime * 0.041, uTime * 0.030));
        float churn = h * 0.70 + n2 * 0.30;
        // opaque body, frayed rim: ground and anything standing in the fog are swallowed
        float m = mask + (churn - 0.55) * 0.44 + (n3 - 0.5) * 0.15;
        float cover = smoothstep(0.14, 0.40, m);
        float depth = smoothstep(0.34, 0.66, m);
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

  const wispMat = new THREE.ShaderMaterial({
    uniforms: { tVeil: { value: tex }, uTime: { value: 0 } },
    transparent: true, depthWrite: false, depthTest: false,
    vertexShader: `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader: `
      uniform sampler2D tVeil; uniform float uTime; varying vec2 vUv;
      float hash(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
      float vnoise(vec2 p){
        vec2 i = floor(p), f = fract(p);
        float a = hash(i), b = hash(i + vec2(1.0, 0.0)), c = hash(i + vec2(0.0, 1.0)), d = hash(i + vec2(1.0, 1.0));
        vec2 u = f * f * (3.0 - 2.0 * f);
        return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
      }
      float fbm(vec2 p){ float v = 0.0, a = 0.55; for (int i = 0; i < 3; i++) { v += a * vnoise(p); p = p * 2.05 + 7.3; a *= 0.5; } return v; }
      void main(){
        float mask = texture2D(tVeil, vUv).a;
        vec2 p = vUv * vec2(7.5, 9.5) + vec2(uTime * 0.019, -uTime * 0.013);
        float n = fbm(p + vec2(fbm(vUv * vec2(3.0, 3.8) - uTime * 0.009), 0.0) * 0.8);
        float w = smoothstep(0.56, 0.98, mask) * smoothstep(0.30, 0.78, n);
        gl_FragColor = vec4(vec3(0.450, 0.415, 0.378), w * 0.30);
      }`
  });
  const wisp = new THREE.Mesh(new THREE.PlaneGeometry(PW, PL), wispMat);
  wisp.rotation.x = -Math.PI / 2;
  wisp.position.y = 2.6;
  wisp.renderOrder = 3;
  scene.add(wisp);
  const plane = new THREE.Mesh(new THREE.PlaneGeometry(PW, PL), smokeMat);
  plane.rotation.x = -Math.PI / 2;
  plane.position.y = .9;
  plane.renderOrder = 2;
  scene.add(plane);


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
    plane, tex, smokeMat, wispMat,
    update(sources) {
      ctx.globalCompositeOperation = 'source-over';
      ctx.clearRect(0, 0, CW, CH);
      ctx.fillStyle = 'rgba(38,50,58,0.64)';
      ctx.fillRect(0, 0, CW, CH);
      ctx.drawImage(mot, 0, 0);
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
      feather();
      tex.needsUpdate = true;
      smokeMat.uniforms.uTime.value = wispMat.uniforms.uTime.value = performance.now() / 1000;
    }
  };
}
