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
  // depth composited smoke: a volume of camera facing billboards with the generated puff
  // atlas, drawn with the depth test on, so a unit behind the smoke is swallowed by it and a
  // unit in front of it occludes it. nothing is switched on or off; the density does the work.
  const puffTex = (() => {
    const t = new THREE.TextureLoader().load((import.meta.env.BASE_URL || './') + 'tex/smoke_atlas.png');
    t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter;
    t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping; t.anisotropy = 4; return t;
  })();
  const PN = 230;
  const quad = new THREE.PlaneGeometry(1, 1);
  const pSeeds = new Float32Array(PN * 4), pTiles = new Float32Array(PN), pAlphas = new Float32Array(PN);
  quad.setAttribute('aSeed', new THREE.InstancedBufferAttribute(pSeeds, 4));
  quad.setAttribute('aTile', new THREE.InstancedBufferAttribute(pTiles, 1));
  quad.setAttribute('aAlpha', new THREE.InstancedBufferAttribute(pAlphas, 1));
  const puffMat = new THREE.ShaderMaterial({
    uniforms: { tAtlas: { value: puffTex }, uTime: { value: 0 } },
    transparent: true, depthWrite: false, depthTest: true,
    vertexShader: `
      attribute vec4 aSeed; attribute float aTile; attribute float aAlpha;
      uniform float uTime;
      varying vec2 vUv; varying float vTile; varying float vAlpha;
      void main(){
        vec3 ip = vec3(instanceMatrix[3][0], instanceMatrix[3][1], instanceMatrix[3][2]);
        float sc = length(instanceMatrix[0].xyz);
        vec3 drift = vec3(sin(uTime * 0.07 + aSeed.x * 6.283) * 2.2, sin(uTime * 0.05 + aSeed.z * 6.283) * 0.5, cos(uTime * 0.055 + aSeed.y * 6.283) * 1.8);
        vec4 mv = modelViewMatrix * vec4(ip + drift, 1.0);
        mv.xy += position.xy * sc;
        vUv = uv; vTile = aTile; vAlpha = aAlpha;
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: `
      uniform sampler2D tAtlas;
      varying vec2 vUv; varying float vTile; varying float vAlpha;
      void main(){
        vec2 cell = vec2(mod(vTile, 3.0), floor(vTile / 3.0));
        float d = texture2D(tAtlas, (cell + vUv) / 3.0).r;
        float a = pow(d, 0.85) * vAlpha;
        if (a < 0.01) discard;
        vec3 shade = vec3(0.255, 0.275, 0.315);
        vec3 lit = vec3(0.760, 0.735, 0.700);
        vec3 col = mix(shade, lit, smoothstep(0.15, 0.85, d));
        gl_FragColor = vec4(col, clamp(a, 0.0, 0.96));
      }`
  });
  const puffs = [];
  {
    const m4 = new THREE.Matrix4(), v3 = new THREE.Vector3(), s3 = new THREE.Vector3();
    const q0 = new THREE.Quaternion();
    for (let i = 0; i < PN; i++) {
      // the leading edge is not a line: each billboard is pulled toward or away from the
      // camera by a wave along x, so the boundary between clear and smoke undulates
      const u = Math.random();
      const x = (Math.random() - 0.5) * 66;
      // both halves carry the same treatment, but not as a reflection: the two sides get
      // different edge waves, different phases and different gap placement
      const side = i % 2;                       // 0 = the far half, 1 = the near half
      const edge = side
        ? 24.0 + 6.0 * Math.sin(x * 0.28 + 1.3) + 3.2 * Math.sin(x * 0.62 - 0.7) + 1.6 * Math.sin(x * 1.35)
        : 22.5 + 5.2 * Math.sin(x * 0.31 - 2.4) + 3.6 * Math.sin(x * 0.55 + 1.9) + 1.4 * Math.sin(x * 1.21 + 0.5);
      const z = side ? -(edge - Math.pow(u, 0.50) * 54) : (edge - Math.pow(u, 0.50) * 54);
      const y = 0.8 + Math.random() * 5.5;
      const sc = 6 + Math.random() * 8.5 + Math.max(0, -z) * 0.14;
      m4.compose(v3.set(x, y, z), q0, s3.set(sc, sc, sc));
      // deliberate windows: the bank thins in columns so crowns break through and the far
      // treeline reads as forest receding into smoke instead of a wall, and it thins upward
      const win = 0.5 + 0.5 * Math.sin(x * 0.19 + (side ? 2.1 : 0.4)) * Math.sin(z * 0.115 - (side ? 0.9 : 2.6));
      const heightFade = 1 - 0.38 * Math.min(1, y / 6.0);
      puffs.push({ x, z, y, side, base: (0.52 + Math.random() * 0.36) * (0.50 + 0.85 * win) * heightFade, m: m4.clone() });
      pSeeds[i * 4] = Math.random(); pSeeds[i * 4 + 1] = Math.random(); pSeeds[i * 4 + 2] = Math.random();
      pTiles[i] = Math.floor(Math.random() * 9);
    }
  }
  const puffMesh = new THREE.InstancedMesh(quad, puffMat, PN);
  for (let i = 0; i < PN; i++) puffMesh.setMatrixAt(i, puffs[i].m);
  puffMesh.instanceMatrix.needsUpdate = true;
  puffMesh.frustumCulled = false;
  puffMesh.renderOrder = 4;
  scene.add(puffMesh);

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
          float far = smoothstep(23.0, -38.0, vW.z);
          float bank = mix(0.16, 1.0, far);
          // ragged leading edge so the near boundary never reads as a line or an arc
          float lead = smoothstep(3.0, -13.0, vW.z) * (1.0 - smoothstep(-15.0, -32.0, vW.z));
          bank *= mix(1.0, 0.12 + 1.45 * sC, lead * 0.9);
          float clear = mix(0.30, 1.0, mask);
          float w = mix(0.62, 0.34, lay / 2.0);
          bank *= 0.30 + 1.00 * cluster;
          float a = bank * clear * w * (0.35 + 1.05 * pow(churn, 1.3));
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
  let lastMask = -1, maskEvery = 100, detail = 1, front = 24;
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
    // how thick the smoke is at a world point, 0 clear to 1 opaque: the same number that drives
    // the billboards drives the health bar fade, so nothing flips on or off by itself
    densityAt(x, z, sources) {
      const far = Math.max(0, Math.min(1, (23 - z) / 50));
      let cov = 0;
      if (sources) for (let i = 0; i < sources.length; i++) {
        const s2 = sources[i], dx = x - s2.x, dz = z - s2.z, r = s2.r;
        const d2 = dx * dx + dz * dz;
        if (d2 < r * r) { const c = 1 - Math.sqrt(d2) / r; if (c > cov) cov = c; }
      }
      return Math.max(0, Math.min(1, (0.15 + 0.85 * far) * (1 - cov * 0.9)));
    },
    setFront(z) { front = Math.max(14, Math.min(32, z)); },
    update(sources) {
      const now = performance.now();
      if (now - lastMask >= maskEvery) {
        lastMask = now; rebuildMask(sources);
        for (let i = 0; i < puffs.length; i++) {
          const p = puffs[i];
          let cov = 0;
          for (let k = 0; k < sources.length; k++) {
            const s2 = sources[k], dx = p.x - s2.x, dz = p.z - s2.z, r = s2.r * 0.95;
            const d2 = dx * dx + dz * dz;
            if (d2 < r * r) { const c = 1 - Math.sqrt(d2) / r; if (c > cov) cov = c; }
          }
          // how far this billboard sits behind its own side's front, and therefore how dense
          const d = p.side ? -p.z : p.z;
          const behind = Math.max(0, Math.min(1, (front - d) / 10));
          pAlphas[i] = p.base * (1 - 0.75 * cov) * (0.25 + 0.75 * behind);
        }
        quad.attributes.aAlpha.needsUpdate = true;
      }
      const t = now / 1000;
      for (const m of smokeMats) m.uniforms.uTime.value = t;
      puffMat.uniforms.uTime.value = t;
    }
  };
}
