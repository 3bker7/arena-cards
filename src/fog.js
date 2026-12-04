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
  // batch 1: 230 -> 120 puffs, each ~35% larger (see the scale below), so the bank
  // covers the same ground with roughly half the blended billboards. the look and the
  // vision logic are unchanged; only the fill rate the phone pays for them drops.
  const PN = 120;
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
      varying vec2 vUv; varying float vTile; varying float vAlpha; varying float vFade;
      varying vec4 vSeed; varying float vQuadY;
      void main(){
        vec3 ip = vec3(instanceMatrix[3][0], instanceMatrix[3][1], instanceMatrix[3][2]);
        float sc = length(instanceMatrix[0].xyz);
        float T = uTime; float ph = aSeed.w * 6.2831;
        // drift, re-tuned in batch 1 to move like ground fog instead of sliding scenery:
        // under the per-puff travel there is now a very slow bank-wide swell (75 s in x,
        // 90 s in z) driven by WORLD position, not by the per-instance seed, so the whole
        // bank leans, settles and breathes as one body of air. the medium churn terms
        // (88 s and 118 s) are cut ~30% (0.85 -> 0.60, 0.75 -> 0.53), and so are the
        // swell/thin cycles below (grow 0.22 -> 0.15, fade 0.38 -> 0.27): what is left
        // is the slow travel (300 s and 385 s) plus the swell — fog, not a conveyor.
        float swell = sin(T * 0.0838 + ip.x * 0.045 + ip.z * 0.028);
        float swellZ = cos(T * 0.0698 + ip.z * 0.038 - ip.x * 0.021);
        vec3 drift;
        drift.x = sin(T * 0.0209 + aSeed.x * 6.2831) * 3.6 + sin(T * 0.0713 + aSeed.y * 6.2831) * 0.60 + swell * 1.3;
        drift.z = cos(T * 0.0163 + aSeed.y * 6.2831) * 2.8 + sin(T * 0.0531 + aSeed.z * 6.2831) * 0.53 + swellZ * 1.0;
        drift.y = sin(T * 0.0117 + aSeed.z * 6.2831) * 0.8 + swell * 0.25;
        // each billow still swells and thins on its own cycle (34 s and 47 s), gentler
        // than before, and the bank-wide swell breathes through size and density too
        float grow = 1.0 + 0.15 * sin(T * 0.1849 + ph) + 0.10 * sin(T * 0.0713 + ph * 1.7) + 0.07 * swell;
        float fade = 0.68 + 0.27 * sin(T * 0.1337 + ph * 0.63 + 1.1) + 0.05 * swell;
        vec4 mv = modelViewMatrix * vec4(ip + drift, 1.0);
        mv.xy += position.xy * sc * grow;
        // four rotations and a mirror per instance, so nine puff tiles read as seventy two
        // shapes instead of nine repeats when the camera is pulled in close
        vec2 tuv = uv - 0.5;
        float rot = floor(aSeed.x * 4.0);
        if (rot > 2.5) tuv = vec2(-tuv.y, tuv.x);
        else if (rot > 1.5) tuv = -tuv;
        else if (rot > 0.5) tuv = vec2(tuv.y, -tuv.x);
        if (aSeed.z > 0.5) tuv.x = -tuv.x;
        // realism pass (field team): a very slow per-puff roll — direction and rate from
        // the seed, a full turn takes minutes — so no billboard sits frozen in its
        // stamped pose. the 0.86 shrink keeps the rotated corners inside the atlas
        // tile, where alpha is already near zero, so a neighbour tile never bleeds in.
        float ra = T * (aSeed.y - 0.5) * 0.10;
        float ca = cos(ra), sa = sin(ra);
        tuv = mat2(ca, -sa, sa, ca) * tuv * 0.86;
        vUv = tuv + 0.5; vTile = aTile; vAlpha = aAlpha; vFade = fade;
        vSeed = aSeed; vQuadY = position.y + 0.5;
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: `
      uniform sampler2D tAtlas;
      uniform float uTime;
      varying vec2 vUv; varying float vTile; varying float vAlpha; varying float vFade;
      varying vec4 vSeed; varying float vQuadY;
      // cheap hash value noise for edge erosion: two octaves, no texture fetch, and the
      // domain is the puff's own 0..1 quad, so the ALU cost is bounded by the smoke
      // pixels already being blended — it adds no pass, no texture and no draw call
      float shash(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
      float snoise(vec2 p){
        vec2 i = floor(p); vec2 f = fract(p);
        f = f * f * (3.0 - 2.0 * f);
        float a = shash(i); float b = shash(i + vec2(1.0, 0.0));
        float c = shash(i + vec2(0.0, 1.0)); float d = shash(i + vec2(1.0, 1.0));
        return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
      }
      void main(){
        vec2 cell = vec2(mod(vTile, 3.0), floor(vTile / 3.0));
        float d = texture2D(tAtlas, (cell + vUv) / 3.0).r;
        // erosion: slowly drifting noise eats the silhouette, hardest where the atlas
        // density is already low, so the rim dissolves into irregular wisps instead of
        // ending on the stamped circular edge of the tile — the biggest single reason
        // the bank read as cartoon solids. the dense core is barely touched.
        vec2 np = vUv * 5.0 + vSeed.xy * 41.0;
        float n = snoise(np + vec2(uTime * 0.013, -uTime * 0.009)) * 0.65
                + snoise(np * 2.3 - vec2(uTime * 0.021, uTime * 0.006) + vSeed.z * 17.0) * 0.35;
        float er = clamp(d - (1.0 - n) * 0.46 * (1.0 - d * 0.85), 0.0, 1.0);
        float a = pow(er, 0.9) * vAlpha * vFade * 1.12;
        if (a < 0.01) discard;
        // real war smoke colour: a dust grey-brown body, cool and dark at the shadowed
        // base, warm where the sun catches the top of the billow; each puff is tinted
        // slightly differently from its own seed so the bank is not one flat colour
        float top = clamp(vQuadY, 0.0, 1.0);
        float light = smoothstep(0.12, 0.88, d) * 0.52 + top * 0.48;
        vec3 shade = vec3(0.225, 0.205, 0.185);
        vec3 mid   = vec3(0.455, 0.425, 0.385);
        vec3 lit   = vec3(0.845, 0.790, 0.700);
        vec3 col = mix(shade, mid, smoothstep(0.05, 0.55, d));
        col = mix(col, lit, clamp(light - 0.18, 0.0, 1.0));
        col *= mix(vec3(0.96, 0.97, 1.02), vec3(1.05, 1.01, 0.93), vSeed.z);
        col *= 0.92 + 0.16 * vSeed.w;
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
      // ~35% larger than the old 230-puff bank: area per puff x1.82 at 120/230 of the
      // count holds total coverage at ~0.95x, so the bank reads the same size
      const sc = (6 + Math.random() * 8.5 + Math.max(0, -z) * 0.14) * 1.35;
      m4.compose(v3.set(x, y, z), q0, s3.set(sc, sc, sc));
      // deliberate windows: the bank thins in columns so crowns break through and the far
      // treeline reads as forest receding into smoke instead of a wall, and it thins upward
      const win = 0.5 + 0.5 * Math.sin(x * 0.19 + (side ? 2.1 : 0.4)) * Math.sin(z * 0.115 - (side ? 0.9 : 2.6));
      const heightFade = 1 - 0.38 * Math.min(1, y / 6.0);
      // base alpha up 12%: fewer, larger puffs overlap less, so each one carries a
      // little more density to keep the bank's total opacity where it was
      puffs.push({ x, z, y, side, base: (0.52 + Math.random() * 0.36) * 1.12 * (0.50 + 0.85 * win) * heightFade, m: m4.clone() });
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

  // a plume standing around each enemy tower: dense low, thin high. the stone reads faint and
  // half dissolved through it while the crown of the king still breaks the top of the bank.
  // it is smoke in front of the tower, not a silhouette drawn over it, so the depth stays real.
  const PL_PER = 14, PL_MAX = 3, PL_N = PL_PER * PL_MAX;   // batch 1: 24 -> 14 per tower (72 -> 42 total), each ~30% larger below so a tower stays as veiled as before
  const plumeQuad = new THREE.PlaneGeometry(1, 1);
  const plSeeds = new Float32Array(PL_N * 4), plTiles = new Float32Array(PL_N), plAlpha = new Float32Array(PL_N);
  plumeQuad.setAttribute('aSeed', new THREE.InstancedBufferAttribute(plSeeds, 4));
  plumeQuad.setAttribute('aTile', new THREE.InstancedBufferAttribute(plTiles, 1));
  plumeQuad.setAttribute('aAlpha', new THREE.InstancedBufferAttribute(plAlpha, 1));
  const plumeMesh = new THREE.InstancedMesh(plumeQuad, puffMat, PL_N);
  plumeMesh.frustumCulled = false; plumeMesh.renderOrder = 4; scene.add(plumeMesh);
  const plumes = [];
  for (let k = 0; k < PL_N; k++) {
    // the quads stand on the camera side of the tower, not inside its footprint, so the depth
    // test keeps them and they genuinely sit between the camera and the stone
    plumes.push({ dx: (Math.random() - 0.5) * 9.5, dz: 1.4 + Math.random() * 7.0,
      y: 0.5 + Math.pow(Math.random(), 0.9) * 6.1, sc: (4.0 + Math.random() * 4.4) * 1.3,
      base: 0.78 + Math.random() * 0.22 });
    for (let j = 0; j < 4; j++) plSeeds[k * 4 + j] = Math.random();
    plTiles[k] = Math.floor(Math.random() * 9);
  }
  plumeQuad.attributes.aTile.needsUpdate = true; plumeQuad.attributes.aSeed.needsUpdate = true;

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
        vec2 frameCell(float f){ return vec2(mod(f, 8.0), floor(f / 8.0)); }
        float smp(vec2 uv, vec2 cell){ return texture2D(tAtlas, (cell + uv * 0.9922 + 0.0039) / 8.0).r; }
        void main(){
          // the mask covers a fixed rect around the arena; outside it the texture clamps to solid
          vec2 muv = (vUv - 0.5) * uMaskScale + 0.5;
          float mask = texture2D(tVeil, muv).r;
          // the atlas used to step ten frames a second through a 6.4 s loop, which is the short
          // looping video he was seeing. it now runs 64 frames over 96 s and blends between
          // neighbouring frames, so no step is ever visible.
          float fr = uTime * 0.6667;
          float f0 = mod(floor(fr), 64.0), ff = fract(fr);
          vec2 c0 = frameCell(f0), c1 = frameCell(mod(f0 + 1.0, 64.0));
          vec2 P = vW.xz;
          float lay = uLayer;
          // three time scales: a slow bank-wide roll (84 s), a medium churn (23 s), fine grain (7 s)
          float macro = sin(uTime * 0.0748 + P.y * 0.021 + lay);
          float meso  = sin(uTime * 0.2732 + P.x * 0.024 - lay);
          float micro = sin(uTime * 0.8976 + P.y * 0.11 + P.x * 0.07);
          vec2 warp = vec2(macro, cos(uTime * 0.0628 + P.x * 0.024 - lay)) * (0.20 + lay * 0.07);
          warp += vec2(meso, micro) * 0.055;
          vec2 tA = fract(P * (0.036 + lay * 0.012) + warp + vec2(uTime * 0.0060, -uTime * 0.0042));
          mat2 R = mat2(0.87, 0.50, -0.50, 0.87);
          vec2 tB = fract(R * P * (0.0115 + lay * 0.0042) + warp * 0.5 + vec2(-uTime * 0.0022, uTime * 0.0016));
          float sA = mix(smp(tA, c0), smp(tA, c1), ff);
          float sB = mix(smp(tB, c0), smp(tB, c1), ff);
          float churn = sA * 0.58 + sB * 0.42;
          // cluster the bank into lobes with gaps, so it reads as billows rather than a wash
          float cluster = smoothstep(0.22, 0.72, sB * 0.75 + sA * 0.25);
          // atmosphere, not a cover: a bank lying over the enemy half, thinning toward the middle,
          // with the arena still readable through it. vision and reveals thin it locally.
          float far = smoothstep(23.0, -38.0, vW.z);
          float bank = mix(0.16, 1.45, far);
          // ragged leading edge so the near boundary never reads as a line or an arc
          float lead = smoothstep(3.0, -13.0, vW.z) * (1.0 - smoothstep(-15.0, -32.0, vW.z));
          bank *= mix(1.0, 0.12 + 1.45 * sA, lead * 0.9);
          // a slow breath across the whole bank (120 s) so even a still frame keeps moving
          bank *= 0.94 + 0.06 * sin(uTime * 0.0524 + vW.z * 0.03);
          float clear = mix(0.30, 1.0, mask);
          float w = mix(0.62, 0.34, lay / 2.0);
          bank *= 0.30 + 1.00 * cluster;
          float a = bank * clear * w * (0.35 + 1.05 * pow(churn, 1.3));
          // sunlit smoke, not soot: cool grey in shade, warm near-white where it catches the key light
          vec3 shadeC = vec3(0.520, 0.550, 0.590);
          vec3 litC   = vec3(0.960, 0.935, 0.885);
          vec3 col = mix(shadeC, litC, smoothstep(0.36, 0.66, churn));
          col = mix(col, litC, 0.28 * lay);
          gl_FragColor = vec4(col, clamp(a, 0.0, 0.80));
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
    const st = detail >= 1 ? 1 : 2;      // a low step rebuilds the veil at half resolution
    for (let j = 0; j < CH; j += st) {
      const z = (0.5 - j / (CH - 1)) * MLv;
      for (let i = 0; i < CW; i += st) {
        const x = (i / (CW - 1) - .5) * MWv;
        let cov = 0;
        for (let k = 0; k < sources.length; k++) {
          const s2 = sources[k];
          const dx = x - s2.x, dz = z - s2.z, r = s2.r;
          const d2 = dx * dx + dz * dz;
          if (d2 < r * r) { const c = 1 - Math.sqrt(d2) / r; if (c > cov) cov = c; }
        }
        const v = Math.max(0, Math.min(255, (1 - cov) * 255)) | 0;
        for (let b = 0; b < st; b++) for (let a = 0; a < st; a++) {
          const jj = j + b, ii = i + a;
          if (jj < CH && ii < CW) d[jj * CW + ii] = v;
        }
      }
    }
    tex.needsUpdate = true;
  }
  return {
    plane, tex, smokeMat: smokeMats[0], smokeMats,
    setDetail(k) {
      detail = k >= 1 ? 1 : .5;
      // the quality ladder's FIRST step down already lands here (smoke keep 0.6, batch 1):
      // the smoke is full-screen overlapping translucent puffs, so on a phone it is fill
      // rate, not triangles — thinning it is the cheapest frame time in the whole scene,
      // which is why it is step one and not step five any more. below full keep, the
      // billboard counts drop, the sheets stay, and the veil mask is rebuilt less often
      // (240 ms instead of 100 ms) and at half resolution.
      maskEvery = detail >= 1 ? 100 : 240;
      const keep = Math.max(.45, Math.min(1, k));
      puffMesh.count = Math.max(1, Math.round(PN * keep));
      plumeMesh.count = Math.max(1, Math.round(PL_N * keep));
      for (let i = 0; i < group.children.length; i++) group.children[i].visible = true;
    },
    layers() { return { puffs: puffMesh.count, plumes: plumeMesh.count, sheets: group.children.length }; },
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
    // list: [{x, z, k}] one entry per living enemy tower; k thins the plume where friendly
    // vision already reaches, so the tower clears as the line advances instead of popping
    setPlumes(list) {
      const m4 = new THREE.Matrix4(), v3 = new THREE.Vector3(), s3 = new THREE.Vector3(), q0 = new THREE.Quaternion();
      for (let k = 0; k < PL_N; k++) {
        const idx = Math.floor(k / PL_PER), t = list[idx], p = plumes[k];
        if (!t) { m4.makeScale(0.0001, 0.0001, 0.0001); plumeMesh.setMatrixAt(k, m4); plAlpha[k] = 0; continue; }
        m4.compose(v3.set(t.x + p.dx, p.y, t.z + p.dz), q0, s3.set(p.sc, p.sc, p.sc));
        plumeMesh.setMatrixAt(k, m4);
        // thinner toward the top, so the crown of the king reads above the bank
        plAlpha[k] = p.base * (1.0 - 0.66 * Math.min(1, p.y / 6.6)) * (t.k === undefined ? 1 : t.k);
      }
      plumeMesh.instanceMatrix.needsUpdate = true;
      plumeQuad.attributes.aAlpha.needsUpdate = true;
    },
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
