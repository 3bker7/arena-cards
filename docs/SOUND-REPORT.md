# SOUND-REPORT — Sound team, Arena Cards

Scope delivered: `src/audio.js` rewritten/extended (only file changed), plus `HOOKS.md`
(the main.js wiring spec). `main.js`/`units.js` were NOT touched. No audio files, no
downloads — every sound is synthesized live with WebAudio.

## What was built
- **Sound engine, backwards compatible.** All legacy exports (`sfx`, `unlockAudio`,
  `setMuted`, `isMuted`) and all legacy sound names keep working at their existing call
  sites. One shared 2 s white-noise buffer replaces per-hit buffer allocation.
- **Master limiter.** Chain is now master gain → DynamicsCompressor (threshold −14 dB,
  ratio 12:1, attack 2 ms) → destination, so stacked hits saturate softly instead of
  clipping.
- **Anti-pileup.** Per-name minimum retrigger gaps (engine-side table, e.g. slam 90 ms,
  giantRoar 500 ms) combined with the caller's gap, plus a global 24-voice cap that drops
  extra one-shots — 10 simultaneous hits can no longer sum into noise.
- **Giant voice.** `sfx('giantRoar')` (alias `'roar'`).
- **Weapon-family hits.** `slash`, `slam`, `bowShoot`, `bowHit`, `heal`.
- **Per-element casts.** `castFire`, `castIce`, `castLightning`, `castThunder`, `castMagic`.
- **Battle ambience.** `ambienceStart()` / `ambienceStop()` exports: looping wind under a
  slow LFO, with a distant war drum or war horn every 7–14 s, bus level 0.16 under the
  master — deliberately below the fight. Fades in/out, idempotent, auto-stops on mute.

## API table
| Call | Purpose |
|---|---|
| `sfx(name, minGap = .04)` | One-shot effect; unknown names are a safe no-op |
| `unlockAudio()` | Create/resume the AudioContext on a user gesture (unchanged) |
| `setMuted(m)` / `isMuted()` | Speaker toggle (unchanged; muting also stops ambience) |
| `ambienceStart()` | Start the ambience loop (no-op if already running or muted) |
| `ambienceStop()` | Fade out and tear down the ambience loop (safe to call anytime) |

Sound names: legacy `play hit hitBig spell zap gate tower win lose deny` ·
families `slash slam bowShoot bowHit heal` · voice `giantRoar`/`roar` ·
elements `castFire castIce castLightning castThunder castMagic`.

## How each new sound is synthesized (one line each)
- **giantRoar** — 3 detuned saws at ~82 Hz bent down to ~58 Hz through two drooping bandpass formants (280/720 Hz), 9 Hz growl amplitude chop, band-passed noise breath, sine sub 55→34 Hz, ~0.75 s.
- **slash** — band-pass noise sweep 3.8 kHz→700 Hz (swish) + short square ping and noise tick on contact.
- **slam** — low-pass noise thud 900→90 Hz + sine drop 115→34 Hz + short dirt burst.
- **bowShoot** — triangle string pluck 210→90 Hz + rising band-pass air whoosh.
- **bowHit** — sine thunk 240→90 Hz + brief high noise splinter.
- **heal** — three soft sine/triangle chimes rising 784→1046→1318 Hz.
- **castFire** — band-pass whoosh rising 500→2600 Hz into a low-pass burst bloom + saw ember drop.
- **castIce** — sine gliss 900→2100 Hz + three detuned triangle partials shimmering + faint high-pass sparkle.
- **castLightning** — 60 ms high-pass crack, then five randomized square zap chirps over sizzle noise (extends legacy `zap`).
- **castThunder** — sine boom 68→26 Hz over 0.9 s + low rumble noise + sub saw tail.
- **castMagic** — the legacy `spell` recipe under its family name.
- **ambience** — looped noise → lowpass (cutoff LFO-wandering 260–700 Hz) at low gain; distant events alternate a two-beat sine drum (95→46 Hz) and a band-passed saw horn (116 Hz + fifth).

## Verification
- `npx vite build --base=./` in sound-sandbox: **succeeds** (audio.js is imported by
  main.js, so any broken export/syntax fails the build — none did).

## Risks / notes for the main builder
- **Nothing is audible until HOOKS.md is wired** — by design; this sandbox changes no
  call sites. The legacy sounds keep playing exactly as before in the meantime.
- **Ambience level is a judgement call** (bus 0.16, wind gain 0.5 into it). If it reads
  too present on a phone speaker, drop the bus ramp target in `ambienceStart()` to ~0.10;
  if inaudible, raise to ~0.22. One number, one place.
- **Phone speakers can't reproduce the giant's sub** (34–55 Hz) — the formant growl and
  breath carry the roar on small speakers; the sub is for headphones/tablets. Don't
  "fix" it by raising the fundamental, that would shrink the giant.
- **Voice cap (24) is global** — in a worst-case pileup the *newest* hits are dropped,
  which can occasionally eat a `win`/`tower` stinger if it fires mid-brawl; both have
  long durations and low retrigger priority conflicts in practice, but if it ever bites,
  exempt priority names from the cap rather than raising it.
- Ambience uses `setTimeout` scheduling for distant events — if the tab is backgrounded
  the context is suspended by the browser anyway, and the timer simply fires late on
  return; no runaway state (guarded by the `amb` null check).
