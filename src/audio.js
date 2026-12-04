// Arena sound engine — 100% procedural WebAudio synthesis, no audio files, no downloads.
// Every effect is built from oscillators, one shared noise buffer, filters and envelopes.
// Muted with ?mute, and by the speaker toggle if present. Starts on the first touch (browser rule).
//
// Public API (backwards compatible with the original 47-line version):
//   sfx(name, minGap)   — one-shot effects; old names (play/hit/hitBig/spell/zap/gate/tower/
//                         win/lose/deny) keep working, new family/element names added below.
//   unlockAudio()       — create/resume the context on a user gesture.
//   setMuted(m), isMuted()
//   ambienceStart() / ambienceStop() — the battle ambience loop (wind + distant war drums/horns).
//
// Safety: a DynamicsCompressor acts as a master limiter so stacked hits never clip, every
// named sound has its own minimum retrigger gap, and a global voice cap drops extra
// one-shots instead of letting 10 simultaneous hits pile into noise. Audio errors are
// swallowed — sound must never break the game.

let ctx = null, master = null, muted = new URLSearchParams(location.search).has('mute');
const last = {};

// Per-name minimum retrigger gaps (seconds). sfx(name, minGap) uses max(callerGap, GAP[name]).
const GAP = {
  hit: .06, slash: .06, slam: .09, hitBig: .09, giantRoar: .5,
  bowShoot: .07, bowHit: .07, heal: .15,
  castFire: .12, castIce: .12, castLightning: .1, castThunder: .15, castMagic: .12,
  spell: .1, zap: .08, gate: .25, tower: .25,
};

// Global polyphony guard: beyond this many live voices, new one-shots are dropped.
const MAX_VOICES = 24;
let voices = 0;

function ensure() {
  if (ctx) return ctx.state === 'suspended' ? (ctx.resume(), ctx) : ctx;
  const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return null;
  ctx = new AC();
  // master -> limiter/compressor -> out. Low threshold + high ratio = brick-wall-ish safety.
  const comp = ctx.createDynamicsCompressor();
  comp.threshold.value = -14; comp.knee.value = 18; comp.ratio.value = 12;
  comp.attack.value = .002; comp.release.value = .18;
  comp.connect(ctx.destination);
  master = ctx.createGain(); master.gain.value = .5; master.connect(comp);
  return ctx;
}
export function unlockAudio() { ensure(); }
export function setMuted(m) { muted = m; if (m) ambienceStop(); }
export function isMuted() { return muted; }

// One shared white-noise buffer, reused by every noise-based sound (no per-hit allocation).
let noiseBuf = null;
function getNoiseBuf() {
  if (!noiseBuf) {
    noiseBuf = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
    const d = noiseBuf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  }
  return noiseBuf;
}
function noiseSrc(dur) {
  const s = ctx.createBufferSource(); s.buffer = getNoiseBuf(); s.loop = true;
  s.loopStart = Math.random() * 1.2; s.loopEnd = s.loopStart + Math.max(.05, dur);
  return s;
}

function env(g, t, a, peak, dur) { g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(peak, t + a); g.gain.exponentialRampToValueAtTime(0.0001, t + dur); }
function track(src) { voices++; src.onended = () => { voices--; }; }

// Oscillator voice. dest defaults to the master bus.
function tone(type, f0, f1, dur, peak, t0 = 0, dest = null) {
  const t = ctx.currentTime + t0, o = ctx.createOscillator(), g = ctx.createGain();
  o.type = type; o.frequency.setValueAtTime(Math.max(20, f0), t);
  o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur);
  env(g, t, .01, peak, dur); o.connect(g); g.connect(dest || master);
  track(o); o.start(t); o.stop(t + dur + .05);
}
// Filtered noise voice. type: 'lowpass'|'bandpass'|'highpass'.
function burst(dur, f0, f1, peak, t0 = 0, q = 1, type = 'lowpass', dest = null, a = .005) {
  const t = ctx.currentTime + t0, s = noiseSrc(dur), f = ctx.createBiquadFilter(), g = ctx.createGain();
  f.type = type; f.Q.value = q; f.frequency.setValueAtTime(f0, t);
  f.frequency.exponentialRampToValueAtTime(Math.max(40, f1), t + dur);
  env(g, t, a, peak, dur); s.connect(f); f.connect(g); g.connect(dest || master);
  track(s); s.start(t); s.stop(t + dur + .05);
}

// ---------------------------------------------------------------- giant voice
// Low formant growl ("هووو"): a stack of detuned saws around 82 Hz pitch-bent down,
// pushed through two bandpass formants (~280 Hz and ~720 Hz) that droop as he exhales,
// amplitude-chopped by a ~9 Hz growl LFO, plus a band-passed noise breath underneath
// and a sine sub so the roar is felt, not just heard. Total ~0.75 s.
function giantRoar() {
  const t = ctx.currentTime, dur = .75;
  const g = ctx.createGain(); g.connect(master);
  g.gain.setValueAtTime(.0001, t);
  g.gain.exponentialRampToValueAtTime(.85, t + .12);
  g.gain.setValueAtTime(.85, t + dur - .25);
  g.gain.exponentialRampToValueAtTime(.0001, t + dur);
  const chop = ctx.createOscillator(), chopG = ctx.createGain();
  chop.frequency.value = 9; chopG.gain.value = .3;
  chop.connect(chopG); chopG.connect(g.gain); track(chop); chop.start(t); chop.stop(t + dur);
  for (const form of [280, 720]) {
    const bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.Q.value = 4;
    bp.frequency.setValueAtTime(form, t);
    bp.frequency.linearRampToValueAtTime(form * .8, t + dur);
    bp.connect(g);
    for (const det of [0, 4, -3]) { // Hz detune around the fundamental stack
      const o = ctx.createOscillator(); o.type = 'sawtooth';
      o.frequency.setValueAtTime(82 + det, t);
      o.frequency.exponentialRampToValueAtTime(58 + det * .7, t + dur);
      const og = ctx.createGain(); og.gain.value = .3;
      o.connect(og); og.connect(bp); track(o); o.start(t); o.stop(t + dur + .05);
    }
  }
  // breath: band-passed noise riding the same envelope bus
  const bs = noiseSrc(dur), bf = ctx.createBiquadFilter(), bg = ctx.createGain();
  bf.type = 'bandpass'; bf.Q.value = 1.1; bf.frequency.setValueAtTime(500, t);
  bf.frequency.exponentialRampToValueAtTime(300, t + dur);
  bg.gain.value = .35; bs.connect(bf); bf.connect(bg); bg.connect(g);
  track(bs); bs.start(t); bs.stop(t + dur + .05);
  // sub weight
  tone('sine', 55, 34, dur, .5, 0);
}

const FX = {
  // ---- legacy names (existing call sites in main.js — behaviour preserved, slightly richer)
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

  // ---- weapon families
  // blade: fast band-pass noise sweep (the swish) + a short metallic ping on contact
  slash() { burst(.13, 3800, 700, .4, 0, 2.5, 'bandpass'); tone('square', 1250, 700, .05, .07, .03); burst(.05, 2400, 900, .22, .03); },
  // heavy slam (giant / bulwark / bomber impact): low thud + sine drop + dirt burst
  slam()  { burst(.24, 900, 90, .75); tone('sine', 115, 34, .3, .65); burst(.12, 300, 80, .3, .01); },
  // bow: string pluck at release, soft airy whoosh of the arrow
  bowShoot() { tone('triangle', 210, 90, .09, .25); burst(.16, 1600, 3200, .14, .01, 1.5, 'bandpass'); },
  // arrow landing: woody thunk + tiny splinter noise
  bowHit() { tone('sine', 240, 90, .08, .3); burst(.06, 1800, 500, .25); },
  // heal: soft rising sine chimes, no hard attack anywhere
  heal()  { tone('sine', 784, 784, .28, .2); tone('sine', 1046, 1046, .34, .18, .09); tone('triangle', 1318, 1318, .3, .1, .18); },

  // ---- giant voice
  giantRoar() { giantRoar(); },
  roar() { giantRoar(); }, // alias

  // ---- spell casts per element (element = data layer; motion never changes, sound does)
  // fire: rising whoosh into a low burst bloom
  castFire() { burst(.32, 500, 2600, .4, 0, 1.2, 'bandpass', null, .09); burst(.4, 1500, 150, .5, .1); tone('sawtooth', 160, 60, .35, .16, .08); },
  // ice: crystalline gliss up + detuned shimmering partials + faint high noise sparkle
  castIce() { tone('sine', 900, 2100, .3, .2); [1568, 2093, 2637].forEach((f, i) => tone('triangle', f, f * 1.01, .4, .09, .06 + i * .05)); burst(.25, 6000, 8000, .08, 0, 1, 'highpass'); },
  // lightning: hard crack first, then the zap sizzle
  castLightning() { burst(.06, 7000, 2500, .6, 0, .7, 'highpass'); for (let i = 0; i < 5; i++) tone('square', 900 + Math.random() * 900, 200, .05, .16, .04 + i * .035); burst(.2, 5000, 800, .28, .03); },
  // thunder: deep rolling boom, long sub tail + low rumble noise
  castThunder() { tone('sine', 68, 26, .9, .8); burst(.8, 420, 60, .55, 0, .8, 'lowpass', null, .02); tone('sawtooth', 48, 24, .7, .18, .03); },
  // generic arcane cast (wizard default): the legacy spell sound under its family name
  castMagic() { FX.spell(); },
};

export function sfx(name, minGap = .04) {
  if (muted) return;
  const c = ensure(); if (!c || c.state !== 'running') return;
  const now = c.currentTime;
  const gap = Math.max(minGap, GAP[name] || 0);
  if (last[name] && now - last[name] < gap) return;
  if (voices >= MAX_VOICES) return; // drop, never pile up
  last[name] = now;
  try { FX[name] && FX[name](); } catch (e) { /* audio must never break the game */ }
}

// ---------------------------------------------------------------- battle ambience
// Very low-volume loop: wind = looped noise through a lowpass whose cutoff breathes on a
// slow LFO; every 7-14 s a distant event — a war drum (low sine beats) or a war horn
// (detuned saws through a bandpass, slow swell) — at a level that sits UNDER the fight.
let amb = null; // { bus, windSrc, lfo, timer }
export function ambienceStart() {
  if (muted) return;
  const c = ensure(); if (!c || amb) return;
  try {
    const bus = ctx.createGain(); bus.gain.value = 0; bus.connect(master);
    bus.gain.linearRampToValueAtTime(.16, ctx.currentTime + 2.5); // fade in gently
    const wind = noiseSrc(2); wind.loop = true;
    const wf = ctx.createBiquadFilter(); wf.type = 'lowpass'; wf.Q.value = .6; wf.frequency.value = 480;
    const lfo = ctx.createOscillator(), lfoG = ctx.createGain();
    lfo.frequency.value = .07; lfoG.gain.value = 220; // cutoff wanders 260..700 Hz over ~14 s
    lfo.connect(lfoG); lfoG.connect(wf.frequency);
    const wg = ctx.createGain(); wg.gain.value = .5;
    wind.connect(wf); wf.connect(wg); wg.connect(bus); wind.start(); lfo.start();
    amb = { bus, windSrc: wind, lfo, timer: 0 };
    const distant = () => {
      if (!amb) return;
      try {
        if (Math.random() < .5) { // distant war drum: two low beats
          tone('sine', 95, 46, .5, .16, 0, bus); tone('sine', 90, 44, .55, .13, .55, bus);
        } else { // distant war horn: fundamental + fifth, slow swell through a bandpass
          const t = ctx.currentTime, hg = ctx.createGain();
          hg.gain.setValueAtTime(.0001, t); hg.gain.exponentialRampToValueAtTime(.12, t + .5);
          hg.gain.exponentialRampToValueAtTime(.0001, t + 1.6);
          const hf = ctx.createBiquadFilter(); hf.type = 'bandpass'; hf.frequency.value = 620; hf.Q.value = 1.4;
          hf.connect(hg); hg.connect(bus);
          for (const f of [116, 174]) { const o = ctx.createOscillator(); o.type = 'sawtooth'; o.frequency.value = f; o.connect(hf); track(o); o.start(t); o.stop(t + 1.7); }
        }
      } catch (e) { /* ignore */ }
      amb.timer = setTimeout(distant, 7000 + Math.random() * 7000);
    };
    amb.timer = setTimeout(distant, 4000 + Math.random() * 4000);
  } catch (e) { amb = null; }
}
export function ambienceStop() {
  if (!amb || !ctx) { amb = null; return; }
  const a = amb; amb = null;
  try {
    clearTimeout(a.timer);
    a.bus.gain.cancelScheduledValues(ctx.currentTime);
    a.bus.gain.setValueAtTime(a.bus.gain.value, ctx.currentTime);
    a.bus.gain.linearRampToValueAtTime(0, ctx.currentTime + .8);
    setTimeout(() => { try { a.windSrc.stop(); a.lfo.stop(); a.bus.disconnect(); } catch (e) {} }, 900);
  } catch (e) { /* ignore */ }
}
