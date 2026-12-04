// Minimal synthesized sound, no audio files: every effect is built from oscillators and noise.
// Muted with ?mute, and by the speaker toggle if present. Starts on the first touch (browser rule).
let ctx = null, master = null, muted = new URLSearchParams(location.search).has('mute');
const last = {};
function ensure() {
  if (ctx) return ctx.state === 'suspended' ? (ctx.resume(), ctx) : ctx;
  const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return null;
  ctx = new AC(); master = ctx.createGain(); master.gain.value = .5; master.connect(ctx.destination);
  return ctx;
}
export function unlockAudio() { ensure(); }
export function setMuted(m) { muted = m; }
export function isMuted() { return muted; }
function noise(dur) {
  const b = ctx.createBuffer(1, Math.max(1, Math.floor(ctx.sampleRate * dur)), ctx.sampleRate), d = b.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  const s = ctx.createBufferSource(); s.buffer = b; return s;
}
function env(g, t, a, peak, dur) { g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(peak, t + a); g.gain.exponentialRampToValueAtTime(0.0001, t + dur); }
function tone(type, f0, f1, dur, peak, t0 = 0) {
  const t = ctx.currentTime + t0, o = ctx.createOscillator(), g = ctx.createGain();
  o.type = type; o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur);
  env(g, t, .01, peak, dur); o.connect(g); g.connect(master); o.start(t); o.stop(t + dur + .05);
}
function burst(dur, f0, f1, peak, t0 = 0, q = 1) {
  const t = ctx.currentTime + t0, s = noise(dur), f = ctx.createBiquadFilter(), g = ctx.createGain();
  f.type = 'lowpass'; f.Q.value = q; f.frequency.setValueAtTime(f0, t); f.frequency.exponentialRampToValueAtTime(Math.max(40, f1), t + dur);
  env(g, t, .005, peak, dur); s.connect(f); f.connect(g); g.connect(master); s.start(t); s.stop(t + dur + .05);
}
const FX = {
  play()  { tone('triangle', 330, 660, .16, .35); tone('sine', 660, 990, .12, .18, .06); },
  hit()   { burst(.09, 2600, 400, .35); tone('square', 180, 80, .07, .12); },
  hitBig(){ burst(.2, 1800, 120, .6); tone('sawtooth', 120, 40, .22, .3); },
  spell() { burst(.45, 3200, 200, .6); tone('sawtooth', 220, 55, .4, .25); },
  zap()   { for (let i = 0; i < 5; i++) tone('square', 900 + Math.random() * 900, 200, .05, .18, i * .035); burst(.18, 5000, 800, .3); },
  gate()  { burst(.5, 900, 60, .8); tone('sine', 90, 35, .5, .6); },
  tower() { burst(1.1, 1400, 50, .9); tone('sine', 70, 28, 1.0, .7); tone('sawtooth', 60, 25, .9, .25, .05); },
  win()   { [523, 659, 784, 1046].forEach((f, i) => tone('triangle', f, f, .35, .35, i * .13)); },
  lose()  { [392, 330, 262, 196].forEach((f, i) => tone('sawtooth', f, f * .98, .4, .22, i * .18)); },
  deny()  { tone('square', 140, 110, .12, .2); },
};
export function sfx(name, minGap = .04) {
  if (muted) return;
  const c = ensure(); if (!c || c.state !== 'running') return;
  const now = c.currentTime; if (last[name] && now - last[name] < minGap) return; last[name] = now;
  try { FX[name] && FX[name](); } catch (e) { /* audio must never break the game */ }
}
