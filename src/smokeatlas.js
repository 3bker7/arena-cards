// Pre-baked smoke animation. One atlas, built once at load: an 8x8 grid of 128x128 frames.
// Each frame is multi-octave noise advected along its own direction and rotated slowly, so the
// field churns and drifts while staying temporally coherent, and it never smears into streaks.
// The shader then costs one texture fetch per pixel.

const N = 128;          // frame size
const G = 8;            // grid, so 64 frames
const FRAMES = G * G;

// periodic value noise: the lattice wraps at P, so every octave tiles seamlessly
function hash2(x, y, P) {
  let h = ((x % P) + P) % P * 374761393 + ((y % P) + P) % P * 668265263;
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

export function buildSmokeAtlas() {
  const t0 = performance.now();
  const S = N * N;
  const frames = new Float32Array(FRAMES * S);

  // each octave drifts in its own direction at its own speed, and the whole field slowly
  // rotates, which is what makes smoke churn instead of slide
  const OCT = [
    { f: 3, ax: 0.62, ay: 0.28, amp: 0.50, rot: 0.00 },
    { f: 6, ax: -0.41, ay: 0.55, amp: 0.27, rot: 0.10 },
    { f: 12, ax: 0.22, ay: -0.66, amp: 0.15, rot: -0.14 },
    { f: 24, ax: -0.34, ay: -0.19, amp: 0.08, rot: 0.22 },
  ];

  for (let fr = 0; fr < FRAMES; fr++) {
    const t = fr / FRAMES;                       // one full loop over the atlas
    const ca = Math.cos(t * Math.PI * 2 * 0.5), sa = Math.sin(t * Math.PI * 2 * 0.5);
    const off = fr * S;
    for (let y = 0; y < N; y++) {
      const v0 = y / N - 0.5;
      for (let x = 0; x < N; x++) {
        const u0 = x / N - 0.5;
        let v = 0;
        for (let o = 0; o < 4; o++) {
          const q = OCT[o];
          // slow rotation of this octave's coordinates
          const rr = q.rot * t * Math.PI * 2;
          const cr = Math.cos(rr), sr = Math.sin(rr);
          const ux = (u0 * cr - v0 * sr) + 0.5;
          const vy = (u0 * sr + v0 * cr) + 0.5;
          v += q.amp * pnoise((ux + q.ax * t) * q.f, (vy + q.ay * t) * q.f, q.f);
        }
        frames[off + y * N + x] = v;
      }
    }
  }

  // one global range for every frame, so the field never strobes between frames
  let lo = Infinity, hi = -Infinity;
  for (let i = 0; i < frames.length; i++) { const v = frames[i]; if (v < lo) lo = v; if (v > hi) hi = v; }
  const k = 1 / Math.max(0.0001, hi - lo);

  const cv = document.createElement('canvas');
  cv.width = cv.height = N * G;
  const g = cv.getContext('2d');
  const img = g.createImageData(N * G, N * G);
  const px = img.data;
  for (let fr = 0; fr < FRAMES; fr++) {
    const fx = (fr % G) * N, fy = ((fr / G) | 0) * N;
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
      const v = (frames[fr * S + y * N + x] - lo) * k;
      const c = Math.max(0, Math.min(255, Math.pow(v, 1.05) * 255));
      const o = ((fy + y) * N * G + fx + x) * 4;
      px[o] = c; px[o + 1] = c; px[o + 2] = c; px[o + 3] = 255;
    }
  }
  g.putImageData(img, 0, 0);
  return { canvas: cv, grid: G, frames: FRAMES, ms: performance.now() - t0 };
}
