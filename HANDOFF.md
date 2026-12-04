# ARENA - handoff

Real-time 3D card battle game, Clash Royale style, built for Ahmed Nasr. This document is for
whoever picks it up next. It assumes you have never seen the project.

Playable build: https://3bker7.github.io/arena-cards-play/
Source: https://github.com/3bker7/arena-cards (public, includes assets)

## 1. What the game is meant to be

In Ahmed's words: a real-time 3D card battle against the computer, Clash Royale style - mana
that charges over time, drop your units where you want them, break the enemy towers before the
clock runs out. He wants weight, atmosphere and real animation, not a cartoon. He judges the
game from screenshots taken on his phone, in the first two seconds, and he is blunt when it does
not land.

Two things he repeated and that must survive any refactor:

- The game has to feel like action. A fight that happens silently and small is a failure, no
  matter how good the code is.
- The field being long is not a problem. Empty field is the problem. He explicitly rejected
  shortening the arena to fix how small things read.

## 2. Stack, build and deploy

- Vite 5 + three.js 0.169, plain ES modules, no framework, no TypeScript.
- `npm install && npm run dev` for local dev. `npx vite build --base=./` for the production
  build into `dist/`.
- Deploy: the built `dist/` is pushed to a second, public repo `3bker7/arena-cards-play`, branch
  `main`, served by GitHub Pages. Pages takes about 60-70 s to pick up a new build. Verify with a
  headless load of the live URL that `window.__ready === true` and the console is clean.
- Both repos are public. The source repo carries `public/models` and `public/tex` so a fresh
  clone can build; they were gitignored until the handoff.

### File map

| path | owns |
| --- | --- |
| `index.html` | HUD, deck/level screen, Arabic UI strings, damage-number toggle |
| `src/main.js` | the game: loop, towers, units, combat, AI, waves, camera fit, quality ladder, impact effects |
| `src/units.js` | how a unit is built and dressed: rigs, kits, the authored knight, material maps |
| `src/env.js` | terrain, river, forests, props, `XK` width scale, scenery density |
| `src/fog.js` | fog of war as real compositing: vision mask, smoke veil, billboards, plume |
| `src/fx.js` | particle bursts and rings |
| `src/smokeatlas.js` | generates the smoke atlas at runtime |
| `src/audio.js` | sfx |
| `src/asseturl.js` | asset path helper that respects the Vite base |

### Where the tuning lives

All in `src/main.js` unless noted:

- `SPACING` - field depth multiplier (portrait default 2.85). The arena is deliberately long.
- `XK` (in `src/env.js`) - field width scale, portrait 0.72.
- `L = 20 * SPACING`, `W = 26 * XK`, `CAPX/CAPZ` - deployable rectangle.
- `MANA_RATE` - mana per second, currently .62 (was .36). Final minute doubles it (`SURGE`).
- `UNIT_SCALE` (in `src/units.js`) - global unit scale, currently 5.0.
- `DUR` - match length, 180 s.
- `waveT` / `spawnWave()` - both sides get a squad of 2-3 every 7-10 s, capped at ~34 live units.
- `QL` - the quality ladder: smoke density, dpr, shadow map size, shadows on/off, tree density,
  prop budget. Since Batch 1 (2026-12-04) smoke thins FIRST, before resolution or shadows; the
  judge samples fps over a 0.6 s window, drops TWO steps at once below 20 fps (collapse mode),
  and the reached level persists in localStorage (`arena.q`) so the next session starts there.
  It can still be pinned with `?q=N`.

A unit is defined by a `CARDS` entry (cost, hp, dmg, cooldown, range, speed, scale, kind) and a
build path in `src/units.js` (`DRESS`, `KIT`, `dressUnit`, `dressKnight`). A tower is created by
`towerAt(team, king, side)` in `main.js`, which also creates its hit shell and its ghost copy.

## 3. Design decisions Ahmed made, in order, with the reason

1. Long arena, not a square one. Clash Royale's 1.8:1 was proposed and he overruled it: the long
   field is compensated by more units and faster mana, and shortening it was explicitly refused.
2. Units as big as possible. He does not care if the giant is as tall as a tower. Current 5x;
   the measured ceiling is 6x, where units merge into one brown mass when they stack and the
   giant blocks the lane behind it.
3. Fog of war is real compositing, not a toggle: a vision mask drives smoke density, and enemy
   units and their health bars are hidden completely inside it.
4. Enemy towers stay faintly visible through the smoke, with the middle tower showing part of its
   top. He reversed an earlier instruction to conceal them completely, because the field read
   shallow without them.
5. Smoke front position and drift: slow. Sheet cycles 84 s / 23 s / 7 s, billboards drift over
   300-537 s. Fast smoke reads as noise.
6. Symmetry with artistic variation: both sides mirror, but props, gaps in the smoke and
   treetops breaking through vary deliberately.
7. Generated imagery over procedural noise. He asked twice for generated textures, not canvas
   noise: `public/tex/det_*.jpg` (six material maps) and `public/tex/face_warrior.jpg`.
8. Faster mana and more units per push, so the second half of the field is never empty.
9. Damage numbers small, short-lived, off by default, with a visible toggle. He wants to see the
   fight, not the numbers.
10. Attacks: per-character authored motion, multiple unique skills each, elements (ice, fire,
    lightning, thunder) as a data layer that changes colour, particle, light, impact shape and
    damage type but never the motion. He first accepted a shared-archetype plan and then
    overruled it: shared motion makes characters forgettable.

## 4. What works right now, with numbers

- Playable end to end on a phone viewport: opening screen, start, pick a card by touch, place it,
  full match to a win or a loss, end screen. Verified on the live URL, no console errors.
- Units: 5x. At play distance on a 390 px wide screen: knight 86 px tall, archers 85, reaper 97,
  bulwark 110, lancer 123, giant 160.
- Impact: target flash, attacker recoil, spark at the contact point, floating damage numbers
  (off by default, 12 px, 0.45 s), camera shake on tower hits (an offset from the fitted camera,
  never a drift).
- Density: waves on both sides every 7-10 s, ~40 units peak on the field.
- Fog of war: 3 full-screen smoke sheets + 120 larger billboards + 42 plume billboards at full
  quality (Batch 1, 2026-12-04: was 230 + 72); the first quality step down already cuts the
  field smoke to 72 puffs / 25 plumes. Drift gained a slow, wide swell layer, so the bank
  breathes instead of sliding; the vision-mask logic is unchanged.
- Scene cost: 139 draw calls and 818k triangles with the field empty; about 420-460 calls and
  977k triangles at peak unit count.

## 5. What is broken or unfinished - no softening

- Phone framerate - IMPROVED, NOT PROVEN. Ahmed's screenshot showed 15 fps with quality
  auto-dropped to "props 45%", and a freeze that went dark. Batch 1 (2026-12-04, live) attacked
  the leading hypothesis - fill rate from the smoke - with fewer, larger puffs (230 -> 120,
  plumes 72 -> 42), a ladder that thins smoke first, and collapse double-steps below 20 fps.
  But the freeze was never reproduced on real hardware; only software GL was available here, so
  frame times measured locally are meaningless, and the per-pixel overdraw was still never
  measured on a GPU. Whether Batch 1 actually fixed the phone framerate is UNVERIFIED:
  Ahmed's check on his real phone is the gate, and the freeze question stays open until then.
- Every unit except the knight is the same shared CC0 low-poly soldier mesh with a tint. At 5x
  this is obvious and it is what Ahmed rejected.
- The authored knight (layered plate, modelled face, generated face map) is dark, muddy and
  cluttered at close range. It does not clear the Clash Royale bar. It also only has one attack
  motion, not the two or three unique skills he asked for.
- A plank sticks up behind the giant's shoulder. It is baked into the single-material soldier
  mesh, so there is no node or material to switch off; removing it needs mesh surgery. One attempt
  broke the skinning and was reverted.
- Units stack into one brown mass when several land in the same spot. Partly mitigated by spacing
  waves out, not solved.
- The bot is serviceable but shallow: it defends the deepest threat, spells clusters, and now
  spends faster mana, but it does not build pushes with intent.
- Enemy towers are drawn through smoke at all times and units are hidden completely; that
  asymmetry is intentional but has never been reviewed by Ahmed on a real device.

## 6. Plan from here, biggest risk first

1. Measure overdraw on real hardware. Instrument a pass that counts blended layers per pixel, or
   use a GPU profiler on a real phone. Fix fill rate before adding anything. PARTLY DONE in
   Batch 1 (2026-12-04): fewer and larger puffs and a ladder that thins smoke from the first
   step. STILL OPEN: the overdraw measurement itself, a hard cap on overlapping layers, and
   rendering the smoke at lower resolution and upscaling it.
2. Prove the phone does not freeze. If it still does, capture whether the screen goes black (a
   context loss) or stalls (fill rate), and on which device.
3. Character work, one character at a time: authored geometry with clean value structure, then
   two or three hand-authored skills per character with matching effects, then elements as data.
4. Silhouette and stacking: space units on the way in, keep the 6x ceiling in mind.
5. Only then new content: more cards, more elements, progression.

## 7. Constraints and gotchas

- Static hosting on GitHub Pages: no server, no headers control, no runtime image processing.
- First load is about 4.7 MB. Pages caches aggressively; a stale build can look like a bug, so
  hard-reload or cache-bust when verifying.
- Phone GPU budget is the real constraint, not desktop performance. Everything that matters has
  to hold at 390x844 with a mid-range phone.
- Screenshots sent over WhatsApp are compressed; send captures at phone resolution with the
  important detail cropped and enlarged, or the detail is lost before he sees it.
- Ahmed judges from phone screenshots, fast. A capture that fails the "game someone would play"
  test does more damage than a missing feature.
- Never commit the GitHub token. Pushes were done with a transient `GIT_ASKPASS` script reading
  it from the vault; the script was deleted after each push. No secrets, keys or personal data
  were found in the tree at handoff.

## 8. Running it locally, and how to verify a change

```
npm install
npm run dev            # local dev server
npx vite build --base=./   # production build into dist/
python3 -m http.server 8123 -d dist   # serve the build
```

Useful URL parameters: `?q=N` pins the quality step, `?cam=cy,cz,lz` fixes the camera,
`?ub=N` overrides the unit scale, `?mana=N` overrides the mana rate, `?fps` shows the frame
readout, `?skipdeck&nocoach&lowshadow=1&noai=1&q=0` is the capture setup used for screenshots.

Debug hooks on `window.__dbg`: `start()`, `spawn(type, team, x, z)`, `advance(steps)`,
`fitCheck()` (are the towers inside the safe rect), `unitPx()` (unit size in pixels),
`fogLayers()`, `arenaCoverage()`. `window.__perf` records frame deltas and renderer info.

Verification before shipping anything:

1. Build, serve, load with `?fps` at 390x844 and confirm no console errors.
2. Check `__dbg.fitCheck()` - all four side towers and the far king inside, the near king on the
   bottom edge (that is by design).
3. Run a full match: start, place by touch, play to the end screen.
4. Capture the change at phone resolution and look at it before reporting it.
5. Push the source, rebuild, push `dist/` to the play repo, wait ~70 s, then load the live URL and
   confirm `window.__ready === true` with a clean console.

## 9. Addendum - 2026-12-04 evening (read this before trusting sections 4-6)

- **Performance Batch 1 is DONE and LIVE.** Quality ladder reordered (smoke thins first), smoke
  puffs 230 -> 120 larger with plumes 72 -> 42 and a slower natural swell drift, judge window
  0.6 s, collapse double-step below 20 fps, quality level persisted in localStorage. Published
  as source commit `de88920` and preview commit `45c3fce`; the live bundle is
  `index-D8cP6ook.js` and its load was verified clean. Details: `docs/BATCH1-REPORT.md`.
- **New docs in the source repo (`docs/`, added in `de88920`):** `docs/SKILLS-SYSTEM.md` - the
  full modular skills system (5 move families, skill sheets for all 13 characters, elements as
  a pure data layer that never changes the motion); `docs/BOARD.md` and `docs/BOARD-LOG.md` -
  the lean, token-frugal development council (v2) and its log: sandbox production, serialized
  merges by the main builder, senior review before merge.
- **Standing owner rules (binding):** continuous development - work never stops and never waits
  for replies or publish approvals; every upload goes to GitHub AND straight to the live
  preview immediately. Target: at least 30 original characters (the current 13 reworked plus
  new ones), in the action logic of Clash Royale / Wild Rift, never copies. The full game UI
  from entry, account registration, multiplayer/online on FREE Cloudflare hosting comes LAST,
  only after the real battlefield and all its characters are complete. A dev-cycle cron advances
  one plan step every 3 hours.
- **In progress:** Performance Batch 2 (unit pooling / leak stop - plan step 1.3) is being built
  in the dev sandbox. Everything in section 5 that Batch 1 did not touch - the shared soldier
  model, the missing attack animation, the unverified phone freeze - is still exactly as bad as
  written there. Do not let this addendum soften it.
