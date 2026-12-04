# Performance Batch 5 — plan step 1.6 (per-frame CPU cost) + fish fix (shrub GRID)

Status: **ready to upload** (not pushed — publishing only on the owner's word).
Scope: `src/main.js` (vision staggering, flash list, one temp vector) and `src/env.js`
(one GRID value). No gameplay numbers, AI, fog logic, or quality-ladder changes.

## 1. Vision/hiding scans staggered (was O(n²) per frame)

`updateHidden()` ran four full scans per entity per frame (CONCEAL, ents×2, FLAMES —
all `Math.hypot`-based), and for team-1 units a fifth scan inside `inVision()`.

- Split into `recomputeHidden(e)` (the scans, verbatim logic) and the cheap per-frame
  parts. `step()` now keeps a rotating phase (`visPhase`, 0-2) and hands each unit a
  scan turn once every 3 frames — a rotating third of the field per frame, i.e. each
  unit's hidden/visible state refreshes at ~20 Hz at 60 fps, ~10 Hz at 30 fps.
- `revealT` still decrements **every frame** in `stepUnit`, in seconds, exactly as
  before — attack-reveal timing (1.1 s) is unchanged; only the boolean recomputation
  that consumes it is staggered (worst-case added latency: 2 frames).
- The camo ring's per-frame work (position + pulse scale) moved to `updateCamo(e)`,
  still every frame, reading the last computed `e.inB`. Ring creation stays inside
  `recomputeHidden` (once per life, as before; batch 2 already disposes it on death).
- Net effect at ~40 live units: scan cost per frame drops to roughly one third
  (~13 units × ~5 scans instead of ~40 × ~5).

## 2. Hit-flash without traverse

The frame loop used to `traverse()` a flashing unit's whole object tree every frame
of the 0.16 s flash, writing `emissiveIntensity = 1 + 6k` per mesh material.

- Batch 2's `snapshotFlashBase()` (already a one-time traverse at first build) now
  also registers `userData.flashMats`: the de-duplicated list of emissive-capable
  materials (handles material arrays too). The frame loop writes straight to that
  list — same values, same materials, zero traversal.
- Pooling-safe: the list is built once per build and survives pool reuse;
  `resetUnitGroup()` still restores base intensities from `flashBase` exactly as
  batch 2 left it. A lazy fallback rebuilds the lists if an object ever reaches
  the flash loop without them.

## 3. Per-frame allocations in the touched hot paths

- `updateDmg()` (runs every frame) allocated a `new THREE.Vector3` per floating
  damage number per frame → now reuses one module temp (`_dmgV`).
- The vision/flash paths themselves allocate nothing per frame (the only remaining
  allocation is the one-time-per-life camo ring, pre-existing). `projectBox()` still
  allocates, but it is only called from camera fitting / debug checks, not the
  frame loop — left alone deliberately.

## 4. Fish fix: shrubs were invisible (env.js)

`tools/measure-env.mjs` before: `shrub_01` simplified **156,012 → 2 tris** at
GRID 12 (placed total 134 tris — effectively no shrubs on the field).

- Trialled GRID 24 / 36 / 48 / 64 → 137 / 178 / 494 / 736 tris per shrub.
- Chosen **GRID 48 → 494 tris/shrub** (target band 300-900): placed shrub cost
  134 → **32,975 tris** across ~67.75 placements (~+33k field tris, stated plainly:
  this is a deliberate small give-back to restore a missing visual, not a saving).
- Verified after with the tool: `shrub_01 … 494 … 32,975`; props placed total
  263,231 → 296,072 tris (the delta is the shrubs).

## Verification (honest)

- `npx vite build --base=./` — succeeds, no errors (only the pre-existing
  >500 kB chunk warning).
- `tools/measure-env.mjs` run before/after for the shrub numbers above.
- Full diff of the batch-5 hunks self-reviewed. Behaviour equivalence of the
  staggered vision (worst case a unit's hide/show flips up to 2 frames later) and
  the flash list were reasoned through, **not** measured in a live match — a real
  phone check after the next upload remains the gate, same as batches 1-4.
- Caught and reverted during the work: a test-loop `sed` briefly also touched the
  unrelated `SIZE.shrub_01` entry (1.5); restored to 1.5 and re-verified in the
  final diff — the only env.js change in this batch is the GRID value + comment.
