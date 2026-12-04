import * as THREE from 'three';
import { buildSmokeAtlas } from './smokeatlas.js';

const _SP = new URLSearchParams(location.search).get('spacing') || (innerWidth / innerHeight < .9 ? 3.4 : 1.34), _K = +_SP / 2.1;
const _X = +(new URLSearchParams(location.search).get('xk') || (innerWidth / innerHeight < .9 ? .76 : 1));
export const BRUSH = [[14 * _X, -7 * _K, 4.2], [-5 * _X, 10.5 * _K, 3.4], [5 * _X, -10.5 * _K, 3.4], [-14 * _X, 11 * _K, 3.0], [14 * _X, -11 * _K, 3.0]];
export const FOG_ON = true;

export function createFog(scene, W, L) {
  // the veil is a small single channel data texture written straight from the vision list.
  // it used to be a 320x250 canvas, redrawn with a 2px blur and re-uploaded ten times a
  // second, which is real CPU work on a phone for what is only a soft coverage field.
  const CW = 96, CH = 76;
  const maskData = new Uint8Array(CW * CH).fill(255);
  const tex = new THREE.DataTexture(maskData, CW, CH, THREE.RedFormat);
  tex.minFilter = tex.magFilter = THREE.LinearFilter;
  tex.wrapS = tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.needsUpdate = true;
  const MW = W * 2.4, ML = L * 2.4;      // world rect the veil covers
  const PW = W * 26, PL = L * 14;        // the smoke plane covers the whole visible world
  const atlasTex = (() => { const at = buildSmokeAtlas(); const tx = new THREE.CanvasTexture(at.canvas);
    tx.minFilter = tx.magFilter = THREE.LinearFilter; tx.generateMipmaps = false;
    tx.wrapS = tx.wrapT = THREE.ClampToEdgeWrapping; tx.needsUpdate = true;
    console.log('smoke atlas', at.grid + 'x' + at.grid, at.ms.toFixed(0) + 'ms'); window.__atlas = at.canvas; return tx; })();

  // three stacked sheets, not one: parallax between them is what makes the bank read as volume
  // instead of a wash of colour laid over the field
  const LAYERS = [{ y: 1.0, w: 0.42 }, { y: 3.0, w: 0.32 }, { y: 5.6, w: 0.22 }];
  const smokeMats = [];
  const group = new THREE.Group();
  LAYERS.forEach((lay, i) => {
    const m = new THREE.ShaderMaterial({
      uniforms: { tVeil: { value: tex }, uTime: { value: 0 }, uLayer: { value: i },
        uMaskScale: { value: new THREE.Vector2(PW / MW, PL / ML) }, tAtlas: { value: atlasTex } },
      transparent: true, depthWrite: false, depthTest: true,
      vertexShader: `varying vec2 vUv; varying vec3 vW;
        void main(){ vUv = uv; vW = (modelMatrix * vec4(position, 1.0)).xyz; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
      fragmentShader: `
        uniform sampler2D tVeil; uniform sampler2D tAtlas; uniform float uTime; uniform vec2 uMaskScale; uniform float uLayer;
        varying vec2 vUv; varying vec3 vW;
        void main(){
          // the mask covers a fixed rect around the arena; outside it the texture clamps to solid
          vec2 muv = (vUv - 0.5) * uMaskScale + 0.5;
          float mask = texture2D(tVeil, muv).r;
          float fr = mod(floor(uTime * 10.0), 64.0);
          vec2 cell = vec2(mod(fr, 8.0), floor(fr / 8.0));
          vec2 P = vW.xz;
          float lay = uLayer;
          vec2 warp = vec2(sin(P.y * 0.021 + uTime * 0.03 + lay), cos(P.x * 0.024 - uTime * 0.025 - lay)) * (0.20 + lay * 0.07);
          vec2 tA = fract(P * (0.036 + lay * 0.012) + warp + vec2(uTime * (0.016 + lay * 0.005), -uTime * 0.010));
          mat2 R = mat2(0.87, 0.50, -0.50, 0.87);
          vec2 tB = fract(R * P * (0.0115 + lay * 0.0042) + warp * 0.5 + vec2(-uTime * 0.006, uTime * (0.004 + lay * 0.002)));
          vec2 tC = fract(P * (0.055 + lay * 0.012) + vec2(uTime * 0.021, -uTime * 0.016));
          float sA = texture2D(tAtlas, (cell + tA * 0.9922 + 0.0039) / 8.0).r;
          float sB = texture2D(tAtlas, (cell + tB * 0.9922 + 0.0039) / 8.0).r;
          float sC = texture2D(tAtlas, (cell + tC * 0.9922 + 0.0039) / 8.0).r;
          float churn = sA * 0.58 + sB * 0.42;
          // cluster the bank into lobes with gaps, so it reads as billows rather than a wash
          float cluster = smoothstep(0.22, 0.72, sB * 0.75 + sA * 0.25);
          // atmosphere, not a cover: a bank lying over the enemy half, thinning toward the middle,
          // with the arena still readable through it. vision and reveals thin it locally.
          float far = smoothstep(-2.0, -46.0, vW.z);
          float bank = mix(0.05, 0.78, far);
          // ragged leading edge so the near boundary never reads as a line or an arc
          float lead = smoothstep(3.0, -13.0, vW.z) * (1.0 - smoothstep(-15.0, -32.0, vW.z));
          bank *= mix(1.0, 0.12 + 1.45 * sC, lead * 0.9);
          float clear = mix(0.30, 1.0, mask);
          float w = mix(0.52, 0.28, lay / 2.0);
          bank *= 0.30 + 1.00 * cluster;
          float a = bank * clear * w * (0.06 + 1.45 * pow(churn, 1.5));
          // sunlit smoke, not soot: cool grey in shade, warm near-white where it catches the key light
          vec3 shadeC = vec3(0.520, 0.550, 0.590);
          vec3 litC   = vec3(0.960, 0.935, 0.885);
          vec3 col = mix(shadeC, litC, smoothstep(0.36, 0.66, churn));
          col = mix(col, litC, 0.28 * lay);
          gl_FragColor = vec4(col, clamp(a, 0.0, 0.70));
        }`
    });
    m.uniforms.uLayer.value = i;
    m.userData.w = lay.w;
    smokeMats.push(m);
    const pl = new THREE.Mesh(new THREE.PlaneGeometry(PW, PL), m);
    pl.rotation.x = -Math.PI / 2;
    pl.position.y = lay.y;
    pl.renderOrder = 2 + i;
    group.add(pl);
  });
  scene.add(group);
  const plane = group;

  const MWv = MW, MLv = ML;
  let lastMask = -1, maskEvery = 100, detail = 1;
  function rebuildMask(sources) {
    const d = maskData;
    for (let j = 0; j < CH; j++) {
      const z = (0.5 - j / (CH - 1)) * MLv;
      for (let i = 0; i < CW; i++) {
        const x = (i / (CW - 1) - .5) * MWv;
        let cov = 0;
        for (let k = 0; k < sources.length; k++) {
          const s2 = sources[k];
          const dx = x - s2.x, dz = z - s2.z, r = s2.r;
          const d2 = dx * dx + dz * dz;
          if (d2 < r * r) { const c = 1 - Math.sqrt(d2) / r; if (c > cov) cov = c; }
        }
        d[j * CW + i] = Math.max(0, Math.min(255, (1 - cov) * 255)) | 0;
      }
    }
    tex.needsUpdate = true;
  }
  return {
    plane, tex, smokeMat: smokeMats[0], smokeMats,
    setDetail(k) {
      detail = k >= 1 ? 1 : .5;
      maskEvery = detail >= 1 ? 100 : 200;
      for (let i = 1; i < group.children.length; i++) group.children[i].visible = detail >= 1;
    },
    update(sources) {
      const now = performance.now();
      if (now - lastMask >= maskEvery) { lastMask = now; rebuildMask(sources); }
      const t = now / 1000;
      for (const m of smokeMats) m.uniforms.uTime.value = t;
    }
  };
}
