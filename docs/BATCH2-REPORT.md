# Performance Batch 2 — Unit Pooling + Leak Stop (plan step 1.3)

Scope: `src/main.js` + `src/units.js` only. Not pushed — main builder publishes.

## The problem (verified in code)
Every `spawnUnit()` called `buildUnit()`: a fresh `SkeletonUtils.clone` of Soldier.glb,
a new `AnimationMixer`, and dozens of new materials (`units.js` `M()` minted a
`MeshStandardMaterial` per call). Death (`die()`) only did `scene.remove(e.obj)` —
no dispose, no reuse. A 180 s match with waves every 7–10 s churned geometry,
materials and shader programs continuously. A second, smaller leak: a team-0 unit's
camo ring (`e.camo`, created in `updateHidden`) was never removed on death and stayed
in the scene, frozen, for the rest of the match.

## Changes — src/units.js
- `M()` / `MET()` / `GLOW()` are now cached by their exact parameters: identical
  params return one shared material instance instead of a new one per build. All call
  sites pass plain numbers; **no visual value changed**.
- New registry `SHARED_MATS` + exported `isSharedMaterial(m)`. The pre-existing
  by-design shared materials (`KMAT.*`, `RIM_MAT`) are registered too, so the pool's
  dispose path can never dispose a material other live units still use.

## Changes — src/main.js
- **Unit pool** keyed by `type|team` (`unitPool` / `poolLive` / `poolPeak`):
  - `spawnUnit()` now gets its group from `obtainUnitObj()` (pool first, `buildUnit()`
    only on a miss) and tracks live/peak counts per key.
  - `die()` (non-tower branch) and `__dbg.reset()` now route through
    `releaseUnitObj(e)` instead of a bare `scene.remove`. Release is idempotent
    (`e.objPooled` flag) so reset-after-death can never double-pool a group.
  - Pool cap per key = **peak concurrent + 2**. Beyond cap, `disposeUnitGroup()`
    disposes only per-build resources (cloned model materials, merged dress
    geometry, procedural parts). It never disposes skinned geometry (shared with
    the GLTF source) or `isSharedMaterial()` materials — and three.js
    geometry/material `dispose()` is non-destructive anyway (buffers re-upload on
    next render), so the worst case is a re-upload, never corruption.
  - Death also removes and disposes the entity's camo ring (leak above).
- **Reset on reuse** (`resetUnitGroup`) restores the exact state `buildUnit()`
  leaves behind: `visible = true`, rotation zeroed, scale restored from the
  recorded `poolScale` (spawnUnit's ×1.42 then applies identically), limb
  rotations zeroed, `animT` re-randomised, and every mixer action
  `reset()` + `play()` with weights set to build-time defaults (Walk 0, Idle /
  parrot flap 1) followed by `mixer.update(.01)` so a reused unit never shows a
  T-pose or the previous life's last frame.
- **Flash restore:** at first build, `snapshotFlashBase()` records every mesh
  material's `emissiveIntensity` as built; reuse restores those values, undoing
  whatever the frame loop's hit-flash left behind.
- Entity objects are still created fresh per spawn (cheap plain JS), so hp,
  target, timers, bar and fog state start clean by construction. Stats, spawn/
  death flow, damage numbers, bars and fog behaviour are untouched.
- `__dbg.poolStats()` exposes `{ pooled, live, peak }` per key for verification.

## Risks / notes
- The hit-flash loop writes `emissiveIntensity` on shared dress materials
  (`KMAT`) — that sharing (and its cross-unit flash quirk) predates this batch;
  batch 2's restore writes the same base values and the flash loop rewrites them
  next frame for any unit still flashing. No new visual behaviour introduced:
  the newly cached `M()` materials sit on the procedural body, which is invisible
  whenever a model is loaded (the normal path), and no visible system shares an
  `M()` cache key with it (checked all call sites).
- The beyond-cap dispose path should be rare by construction (cap = peak + 2);
  pooling is deliberately preferred over disposing, per plan.
- `poolLive`/`poolPeak` only ever grow in accuracy; a `__dbg.reset()` releases
  live units through the same path, keeping the counts consistent.

## Verification
- `npx vite build --base=./` — **succeeded, no errors** (only the pre-existing
  >500 kB chunk-size warning, same as batch 1).
- Full diff self-reviewed hunk by hunk: spawn/death/reset are the only flow
  changes; all other hunks in the sandbox diff belong to batch 1.
- Not verified: no headless/browser run of a live match was performed in the
  sandbox, so pool behaviour under real gameplay (reuse across waves, bomber /
  thunderbird reuse, reset-mid-match) still needs the main builder's live check
  via `__dbg.poolStats()` before/after a match.
