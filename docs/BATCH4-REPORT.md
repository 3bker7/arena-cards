# Performance Batch 4 — Environment triangle/asset budget (plan step 1.5)

Status: **ready to upload** (not pushed — publishing only on the owner's word).
Scope: `src/env.js`, `fetch-assets.py`, new `tools/measure-env.mjs`. No gameplay, fog,
arena-layout or asset-file changes. No files deleted from `public/`.

## How it was measured

`tools/measure-env.mjs` (new, kept in the repo):

- **Part 1** runs the real `loadEnv()` in Node with DOM stubs, in the portrait phone
  config HANDOFF's numbers came from (390×844 → SP 2.95, XK 0.72), and sums
  geometry tris × instance count over the built scene. **Exact** for the code as written.
- **Part 2** reads raw triangle counts straight from each `.gltf`/`.bin`, runs a faithful
  port of env.js `simplify()` at the GRID values parsed out of env.js itself, and
  multiplies by the placement counts in `loadProps()`. `place()` counts are exact;
  brush-patch split, propQueue (≈12 groves) and belt-boulder (150 × 0.12) figures are
  labelled expectations.
- Sanity check: before-total **792,705 tris** vs HANDOFF's 818k for the whole empty
  scene — the ~25k gap is towers/fog/unit statics, which live outside env.js.

## Top offenders (before, placed on the field)

| offender | tris each (after old simplify) | × placed | placed tris |
|---|---|---|---|
| rock_moss_set_01 | 16,468 | 12 | **197,616** |
| wooden_barrels_01 | 22,729 | 6 | **136,374** |
| fern_02 | 2,020 | ~64 | **129,785** |
| boulder_01 | 2,714 | 34 | **92,276** |
| modular_fort_01 | 8,996 | 6 | **53,976** |
| far backdrop scatter (68-tri far geo) | 68 | 577 | 39,236 |
| dead_tree_trunk_02 | 1,278 | 20 | 25,560 |
| belt depth rows + far species trees | 80–168 | ~500 | ~51,000 |

The props were the monster, not the forest: placed GLTF dressing was **635,721** of the
792,705 total, because the decimation grids left photogrammetry detail (16–23k tris)
in rocks and barrels that render a few dozen pixels tall.

## Changes

1. **Decimation grids tightened** (env.js `GRID`) — same placements, same counts, same
   silhouettes at battlefield distance, far fewer tris per prop:
   rock_moss 26→13, barrels 40→12, fort 34→20, boulder 22→15, fern 16→11, dead trunk 34→26.
   (Shrub left alone — see anomaly below.)
2. **Backdrop scatter thinned**: beyond-arena far-tree attempts 3200→2000 and a steeper
   density falloff (`1.25 − d·0.5` → `1.12 − d·0.55`). 577 → 193 instances. These are
   horizon silhouettes only; nothing near the arena changed.
3. **Belt depth rows thinned**: the two extra rows behind the arena belt line
   (probabilities .85→.65 and .5→.35). The belt line itself — the frame the player
   actually reads — is untouched, as are groves, riverbank trees and the edge feather.
4. **LOD hook extended**: far/backdrop instanced meshes are now tagged `userData.far`,
   and `setTreeDensity` (same API) thins them on a steeper curve (floor 0.3) while
   in-arena forest keeps its protected floor of 0.8. At full quality (k = 1) nothing changes.
5. **Shadow waste cut**:
   - `bakeAll` now honours the `shadow` flag `add()` always received but dropped:
     shrub/fern baked meshes (placed with `shadow: false`) no longer cast. Shadow-passing
     prop tris drop from ~635,721 (everything cast) to ~200,000.
   - Ford stepping stones (`castShadow` true→false): flat stones at water level.
   - Near trees, bank rocks, trunks, barrels and the fort keep casting — the shadow
     look near the action is unchanged.
6. **Asset handling**: `fetch-assets.py` no longer downloads `pine_sapling_small`
   (see weight finding). The existing file was **not** deleted (constraint).

## Before / after (measured, same script)

| part | before | after | Δ |
|---|---|---|---|
| loadEnv scene (trees, scatter, terrain) | 156,984 | 125,072 | −20% |
| placed GLTF props | 635,721 | 263,231 | −59% |
| **env total** | **792,705** | **388,303** | **−51%** |
| draw calls (loadEnv) | 27 | 27 | — (props add ~7 baked meshes either way) |
| shadow-cast prop tris | ~635,721 | ~200,000 | −69% |

Per-asset after: rock_moss 4,586/inst (55,032 placed), barrels 8,284 (49,704),
fern 972 (62,451), boulder 1,210 (41,140), fort 6,775 (40,650), dead trunk 706 (14,120).

## Weight finding (biggest single item)

`public/models/pine_sapling_small.bin` is **16.95 MB of the 32.9 MB models folder** and
is **never loaded** — it is not in env.js `MODELS` (only in `fetch-assets.py`, now
removed there, and in env.js's unused GRID entry). It is still copied into every `dist/`
build. Deleting it from `public/` would cut the models folder to ~16 MB in one move,
but file deletion was outside this batch's constraints — **owner decision needed**.

## Honest gaps

- The ≤150k empty-field target is **not** reached: env is at ~388k. What remains is
  deliberate field dressing (props ~263k at placement counts the owner wants for a
  living field; in-arena forest ~112k of loadEnv's 125k). Further cuts would have to
  reduce near-field placement counts or swap the scans for low-poly models — a look
  decision, not a code optimisation, so it is left to the owner.
- Two cheap levers sit in main.js (out of this batch's scope): QL steps 1–5 pass
  `budget || 1e9`, i.e. **unlimited prop budget** — props only thin at the last two
  quality steps; and QL `tree` stays 1.0 until the final step, so the new far-tree
  LOD curve only bites there.
- **Anomaly found, not fixed**: `simplify()` at GRID 12 collapses shrub_01 from
  156,012 raw tris to **2 triangles** — the placed shrubs are effectively invisible
  already. That is a pre-existing quality bug (the concealment brush is fern-only in
  practice) and deserves its own small batch, not a drive-by fix here.
- Coarser prop decimation is a numbers-verified change, not an eyes-verified one:
  rocks/barrels/fort need the owner's real-phone look check, same gate as Batch 1's smoke.

## Verification

- `node tools/measure-env.mjs` — before and after runs, tables above.
- `npx vite build --base=./` — succeeds, no errors (only the pre-existing
  chunk-size warning).
- Diff reviewed: env.js changes are confined to GRID values, the far-scatter loop,
  belt extra-row probabilities, the `instanced()` far tag, `setTreeDensity`,
  ford-stone `castShadow`, and the baked-shadow flag; placements, layout,
  dimensions, water/fog logic untouched.
