# Performance Batch 1 — Report (dev sandbox, NOT pushed)

Date: 2026-12-04 · Scope: code changes ONLY in `src/main.js` and `src/fog.js` (verified by `git diff --stat`: 2 files, +62/−33). Nothing pushed to GitHub.

## src/main.js — quality ladder + judge

### Ladder reordered (cheapest phone cost first)
Descent order is now: ① smoke → ② resolution → ③ shadow map → ④ resolution → ⑤ shadows off → ⑥ scenery/props. Still 8 steps, `?q=N` pinning untouched.

| # | label | before | after |
|---|---|---|---|
| 0 | full | dpr 1.5 · shadow 2048 · smoke 1 | unchanged |
| 1 | smoke 60% | was 'pixel 1.25' (smoke still 1) | dpr 1.5 · shadow 2048 · **smoke .6** |
| 2 | pixel 1.25 | dpr 1.25 · smoke 1 | dpr 1.25 · smoke .6 |
| 3 | shadow 1k | shadow 1024 · smoke 1 | shadow 1024 · smoke .6 |
| 4 | pixel 1.0 | dpr 1 · shadows already off · tree .85/cover .8 | dpr 1 · **shadows still on** · smoke .6 · scenery untouched |
| 5 | shadow off | was 'smoke half' | shadows off · smoke .6 |
| 6 | props 70% | cover .7 · smoke .5 · budget 170k | unchanged |
| 7 | props 45% | cover .5 · smoke .5 · budget 100k | unchanged |

Before: smoke was first cut at step 5 of 8 ('smoke half'). After: smoke is cut at **step 1** (keep 0.6, and because keep < 1, `fog.setDetail` also rebuilds the vision mask every 240 ms instead of 100 ms and at half resolution).

### Judge
- Evaluation window **1.2 s → 0.6 s** (`qualityTick`).
- **Collapse mode:** fps < 20 drops **two** ladder steps in one judgement instead of one.
- Step-up hardened: threshold fps > 57 (was > 56) and requires **13 consecutive good windows ≈ 7.8 s** of sustained headroom (was 4 windows ≈ 4.8 s at the old cadence) — no more oscillation on the first busy fight. The existing `qBad` guard (a step-up that fails within 12 s marks that level bad) is unchanged.
- **Persistence:** every applied level is saved to `localStorage 'arena.q'` (last write wins, so the level the ladder settles on is what is saved). Startup now applies `qLevel` = pinned `?q=N` if present, else the saved level, else 0/full. Pinned sessions never write the key.

## src/fog.js — cheaper, more natural smoke (design & logic preserved)

Vision mask, `densityAt()`, `setDetail()` API, sheets, plume behaviour and fog-of-war semantics are **unchanged**. Only counts, sizes and motion tuning changed:

| item | before | after |
|---|---|---|
| bank puffs `PN` | 230 | **120** |
| puff scale | 6 + rnd·8.5 (+depth term) | same × **1.35** (area/puff ×1.82 × 120/230 count ⇒ total coverage ≈ 0.95×) |
| puff base alpha | 0.52 + rnd·0.36 | × **1.12** (fewer overlaps, same bank opacity) |
| plumes `PL_PER` | 24/tower (72 total) | **14/tower (42 total)** |
| plume scale | 4.0 + rnd·4.4 | × **1.3** (towers stay as veiled as before) |
| smoke at ladder step 1 | 230 puffs / 72 plumes (full) | **72 puffs / 25 plumes** (keep 0.6) |

### Drift (puff vertex shader) — more natural, not faster
- **New:** a very slow bank-wide **swell** layered under the existing drift — period **75 s** (x) / **90 s** (z), driven by **world position** (`ip.x/ip.z`) instead of the per-instance seed, so the whole bank leans, settles and breathes as one body of air; it also modulates puff size (+0.07) and density (+0.05).
- **Reduced ~30%:** the medium churn terms — 88 s roll 0.85 → 0.60, 118 s roll 0.75 → 0.53 — and the per-puff swell/thin cycles — grow 0.22 → 0.15 (34 s), fade 0.38 → 0.27 (47 s, base raised 0.62 → 0.68 to hold bank density).
- Untouched: the slow bank travel (300 s / 385 s), the sheet shader (84 s / 23 s / 7 s layers), all mask/plume logic.

## Build verification
- `npm install` + `npx vite build --base=./` in the sandbox: **succeeded, no errors** (15 modules, built in ~3 s). The only warning is the pre-existing >500 kB chunk-size notice, unrelated to this batch.
- `git status` after build: only `src/main.js` and `src/fog.js` modified (`dist/` and `node_modules/` are gitignored). This report is the only new file.

## Risks / notes for review
1. **Visual check still owed (real phone):** puffs are now up to ~35% larger, so individual atlas tiles read bigger — possible visible texture repetition at close camera distances. Coverage math says the bank reads the same, but only Ahmed's phone screenshot settles it. If it reads coarse, the fix is a smaller scale bump (+20%) with PN 140, not a revert.
2. **Startup behaviour changed slightly:** `applyQuality(qLevel)` now runs unconditionally at boot (previously only when `?q=N` was pinned). It runs at the same code point the pinned call already used, so all dependencies (renderer, sun, fog) exist; effect is one extra `setSize`/`setDetail` at load.
3. **Saved level is conservative:** if a session is closed mid-collapse, the next session starts at that low level and needs ~8 s of >57 fps to climb — deliberate (a weak phone should never re-boil), but worth knowing when testing.
4. **Debug hook:** `window.__quality.sim(f)` can no longer trigger a step-up (it calls the judge 6 times; step-up now needs 13). Step-down and collapse simulation still work. Flagging in case the capture workflow relied on it.
5. The three full-screen smoke **sheets** were not touched in this batch — if the phone still collapses after this batch, the sheets (render-target at half resolution, per the approved plan step 1.1) are the next lever, before any design change to the smoke.
