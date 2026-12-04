// Pre-baked smoke animation. One atlas, built once at load: an 8x8 grid of 128x128 frames,
// each advected through a curl field so consecutive frames are temporally coherent and the
// smoke churns instead of flickering. The shader then costs one texture fetch per pixel.

const N = 128;          // frame size
const G = 8;            // grid, so 64 frames
const FRAMES = G * G;

// periodic value noise so the field tiles seamlessly
function hash2(x, y, P) {
  let h = (x % P + P) % P * 374761393 + (y % P + P) % P * 668265263;
  h = (h ^ (h >> 13)) * 1274126177;
  return ((h ^ (h >> 16)) >>> 0) / 4294967295;
}
function pnoise(x, y, P) {
  const xi = Math.floor(x), yi = Math.floor(y);
  const xf = x - xi, yf = y - yi;
  const u = xf * xf * (3 - 2 * xf), v = yf * yf * (3 - 2 * yf);
  const a = hash2(xi, yi, P), b = hash2(xi + 1, yi, P), c = hash2(xi, yi + 1, P), d = hash2(xi + 1, yi + 1, P);
  return (a + (b - a) * u) * (1 - v) + (c + (d - c) * u) * v;
}
function fbm(x, y, base, oct) {
  let v = 0, amp = 0.55, f = base;
  for (let i = 0; i < oct; i++) { v += amp * pnoise(x * f, y * f, f); amp *= 0.5; f *= 2; }
  return v;
}

export function buildSmokeAtlas() {
  const t0 = performance.now();
  const S = N * N;
  const u = new Float32Array(S);          // potential field A
  const u2 = new Float32Array(S);         // potential field B, so the curl field itself evolves
  let a = new Float32Array(S);            // working field
  let b = new Float32Array(S);            // next field
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const i = y * N + x, fx = x / N, fy = y / N;
    u[i] = fbm(fx, fy, 4, 3);
    u2[i] = fbm(fx + 0.37, fy + 0.71, 4, 3);
    a[i] = fbm(fx * 1.0, fy * 1.0, 3, 4) * 0.75 + fbm(fx, fy, 9, 2) * 0.25;
  }

  const cv = document.createElement('canvas');
  cv.width = cv.height = N * G;
  const g = cv.getContext('2d');
  const img = g.createImageData(N * G, N * G);
  const px = img.data;
  const inv = 1 / 255;
  const sample = (f, x, y) => {
    const x0 = Math.floor(x), y0 = Math.floor(y);
    const tx = x - x0, ty = y - y0;
    const x1 = (x0 + 1) & (N - 1), y1 = (y0 + 1) & (N - 1);
    const xa = x0 & (N - 1), ya = y0 & (N - 1);
    const r0 = f[ya * N + xa] * (1 - tx) + f[ya * N + x1] * tx;
    const r1 = f[y1 * N + xa] * (1 - tx) + f[y1 * N + x1] * tx;
    return r0 * (1 - ty) + r1 * ty;
  };

  for (let fr = 0; fr < FRAMES; fr++) {
    // the curl field slowly morphs between the two potentials, so the churn never repeats a path
    const w = 0.5 - 0.5 * Math.cos(fr / FRAMES * Math.PI * 2);
    const ox = fr * 0.07, oy = fr * 0.05;
    const dt = 1.6;
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
      const i = y * N + x;
      // curl of the blended potential: velocity perpendicular to its gradient
      const e = 1;
      const gx = (u[y * N + ((x + e) & (N - 1))] * (1 - w) + u2[y * N + ((x + e) & (N - 1))] * w)
               - (u[y * N + ((x - e) & (N - 1))] * (1 - w) + u2[y * N + ((x - e) & (N - 1))] * w);
      const gy = (u[((y + e) & (N - 1)) * N + x] * (1 - w) + u2[((y + e) & (N - 1)) * N + x] * w)
               - (u[((y - e) & (N - 1)) * N + x] * (1 - w) + u2[((y - e) & (N - 1)) * N + x] * w);
      const vx = gy * 26, vy = -gx * 26;
      b[i] = sample(a, x - vx * dt + ox, y - vy * dt + oy);
    }
    // gentle re-seed so the field keeps detail instead of smearing out
    for (let i = 0; i < S; i++) {
      const x = i % N, y = (i / N) | 0;
      const seed = fbm((x / N) + fr * 0.013, (y / N) - fr * 0.009, 5, 3);
      b[i] = b[i] * 0.94 + seed * 0.06;
    }
    const tmp = a; a = b; b = tmp;

    // normalise into the atlas cell, remapped for contrast
    const fx = (fr % G) * N, fy = ((fr / G) | 0) * N;
    let lo = 1, hi = 0;
    for (let i = 0; i < S; i++) { const v = a[i]; if (v < lo) lo = v; if (v > hi) hi = v; }
    const k = 255 / Math.max(0.0001, hi - lo);
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
      const v = (a[y * N + x] - lo) * k;
      const o = ((fy + y) * N * G + fx + x) * 4;
      px[o] = v; px[o + 1] = v; px[o + 2] = v; px[o + 3] = 255;
    }
  }
  g.putImageData(img, 0, 0);
  return { canvas: cv, grid: G, frames: FRAMES, ms: performance.now() - t0 };
}
