# Animation Batch 1 — Report (plan steps 2.1 + 2.2, foundation)

Status: **READY TO UPLOAD** (not pushed — publishing is the owner's word).
Scope: `src/attacks.js` (new), `src/main.js`, `src/units.js`, `tools/atk-test.mjs` (new).
No new assets. No balance numbers changed: damage, hp, ranges, cooldowns, AI, spells and fog are untouched.

---

## 1) Locomotion fix (step 2.1) — all units

**Crossfade.** stepUnit used to snap `Walk.weight`/`Idle.weight` between 0 and 1. Now a per-entity `e.walkW` lerps toward moving/idle at `dt / 0.15` (≈0.15 s crossfade) and drives both weights (`Walk = walkW`, `Idle = 1 − walkW`). The same `walkW` also fades the procedural layer, so clip and body motion breathe together.

**Stride-calibrated timeScale.** Measured from `Soldier.glb` directly (node script over the GLB JSON): the Walk clip is an **in-place** cycle, duration **1.033 s**, Hips z merely oscillates 96→105 cm (no forward travel), model height ≈1.88 m mapped to 1.95 world units → authored stride ≈ **1.5 world-units/s at timeScale 1** for the unscaled body. A unit's visual stride scales with its group scale, so:

```
timeScale = C.speed / (STRIDE[type] × (C.scale || 1)),  clamped [0.3, 2.6]
```

| type | speed | scale | timeScale | reading |
|---|---|---|---|---|
| knight | 2.2 | 1.0 | **1.47** | brisk disciplined walk |
| bulwark | 1.2 | 1.3 | **0.62** | slow heavy steps |
| giant | 1.3 | 1.7 | **0.51** | slowest, longest stride |
| goblins | 3.6 | 0.7 | **2.33** (STRIDE override 2.3 — bounding gait) | fast scurry |
| bomber | 3.4 | 0.85 | **1.90** (override 2.1) | hurried |
| lancer / reaper | 2.5 / 2.7 | 1.0 | 1.67 / 1.80 | |
| archers / casters | 1.9–2.1 | ~1 | 1.27–1.40 | |

`STRIDE` lives in `attacks.js` — one tunable table, per-type overrides only where the gait differs. A slowed unit (`e.slow`) also slows its clip ×0.45, matching its body.

**Procedural layer.** On the `limbs.body` group (which carries the model): bob = `|sin(bobPhase)| × LOCO.bob × walkW`, with `bobPhase` advancing on the **same stride clock** as the clip (`walkTS / WALK_DUR × 2π`) so the bob lands on the footsteps; lean = `LOCO.lean × walkW` rad forward. Per-type weights (`attacks.js` LOCO): giant deepest/slowest-feeling (.032/.035), goblins light (.022/.10), bomber pitched forward (.020/.12), bulwark minimal (.010/.030), shadow near-still (.004/.02, per spec), thunderbird 0 (hover sine already carries it).

**Pooling compatibility.** All locomotion/attack state lives on the **entity** (fresh object per spawn), never on the pooled group. `resetUnitGroup` additionally restores the body group's Y/rotation from the captured `bodyBaseY`. Bone-curve offsets need no restore: the mixer rewrites every bone each frame before the engine adds offsets, so a finished or interrupted skill leaves zero residue — including on a group that died mid-swing and is reused.

## 2) Signature attack engine (step 2.2)

**`src/attacks.js`** — pure data + a pure scheduler (no three.js import, on purpose):

- `SKILLS` rows in the spec's shape `{ windup, strikeAt, recover, hitStop, fxSlot, bones, rootDash? }`. One documented deviation: keyframes are **per axis** — `bones: { armR: { x: [[t, deg, ease], …], z: […] } }` — because a slash is a twist (spine Y) *and* a swing (arm Z); the spec's single-track example maps to a bone's primary axis in this form. Easings restricted to the spec's closed dictionary (`linear/out/in/snap/soft`).
- `newAtkState(skill)` / `advanceAtk(st, dt)` — returns `'strike'` on the exact step crossing `strikeAt`, `'done'` at `strikeAt + recover`.
- `sampleKeys(keys, t01)` — segment interpolation with the ending keyframe's easing.

**main.js wiring.**

- `attack()` branches: types with a skill take the engine path — it only *starts* the motion, snapshots damage (charge/ambush modifiers computed as before), sets the unchanged cooldown, and records a trace entry. Everything else keeps the legacy instant attack byte-for-byte.
- `stepUnit` advances the scheduler (after the stun return, so a stunned attacker's windup **and** strike pause with him — the spec's interrupt rule).
- On `'strike'`, `resolveHit()` re-validates the target: dead or beyond `reach + 0.45` ⇒ **whiff** (motion plays out, nothing lands, no hit-stop). Otherwise it lands exactly what the legacy attack landed — damage, hit sound (now synced to impact instead of wind-up), FX burst, splash/slow/chain — plus `hitStop`.
- **Hit-stop**: a global dip of `step()` to 8% speed for the skill's `hitStop` (frame loop only; bars/FX/UI keep real time). Only the heavy family has hitStop values this batch, capped at 90 ms.
- **Posing**: `applyAtkPose()` runs right after `mixer.update(dt)`: for each tracked bone it builds an offset quaternion from the sampled curves and multiplies it onto the clip pose. Bone aliases: spine→`Spine1`, armR→`RightArm`, foreR→`RightForeArm`, armL→`LeftArm`, foreL→`LeftForeArm`, head→`Head`, hips→`Hips`. `units.js` now stores the rig's bones (stripped `mixamorig:` names) in `userData.bones` at build time.
- `rootDash` slides the whole unit forward along its facing (knight pierce +0.35 m, bulwark bash +0.18 m) — applied after the position write in stepUnit.

**Authored data — melee-heavy family only** (spec timings verbatim where the spec gives them; rotation = which skill fires on attack #n):

| skill | role | windup → strike → recover | hitStop | total vs cd |
|---|---|---|---|---|
| knight_slash | shared `slash_h` | .28 → .34 → .42 | 45 ms | .76 ≤ 1.1 ✓ |
| knight_pierce | **signature** (dash thrust) | .30 → .38 → .50 | 60 ms | .88 ≤ 1.1 ✓ |
| bulwark_bash | basic — shield, not sword (+dash) | .40 → .48 → .55 | 70 ms | 1.03 ≤ 1.3 ✓ |
| bulwark_slash | shared `slash_h`, heavier | .38 → .46 → .55 | 60 ms | 1.01 ≤ 1.3 ✓ |
| giant_slam | basic — `slam_over` | .60 → .72 → .63 | **90 ms** | 1.35 ≤ 1.5 ✓ |
| giant_slash | shared `slash_h`, slowest | .50 → .62 → .60 | 70 ms | 1.22 ≤ 1.5 ✓ |

Rotation: knight [slash, slash, pierce], bulwark [bash, bash, slash], giant [slam, slam, slash].

## 3) What stays legacy

- **Every other type** (archers, shadow, wizard, frost, mender, goblins, reaper, bomber, lancer, thunderbird) attacks exactly as before — instant damage, recoil, procedural limb swing. Their locomotion (crossfade/timeScale/bob) *is* upgraded; only their attacks await their family batches.
- The spec's other F1 skills (knight_oath, bulwark_wall, bulwark_slam, giant_sweep, giant_stomp) are **not** in this batch — bash + slam + slash + pierce cover the foundation; situational triggers are a later batch.
- Towers, garrisons, spells, AI: untouched code paths.

## 4) Verification — what was actually checked

- `npx vite build --base=./` — **succeeds**, no errors (only the pre-existing >500 kB chunk warning).
- `node tools/atk-test.mjs` — **ALL PASS** (~110 assertions) against the *same* scheduler main.js drives, at a fixed 30 fps step:
  - for every authored skill, the strike event fires inside the frame crossing `strikeAt` and **never before it** (e.g. knight_slash scheduled 0.34 → fires 0.367 at 30 fps);
  - `strikeAt + recover ≤ cd` for every skill, with `cd` parsed from the real `CARDS` in units.js;
  - hitStop ≤ 90 ms everywhere; every bone track rests at 0 at t=1 (no pose residue);
  - skill rotation and legacy fallback (`skillFor('archers') === null`) verified;
  - timeScale calibration values verified (knight 1.47, giant 0.51, bulwark 0.62).
- In-game hook for live verification after upload: `window.__dbg.atkTrace` records `{type, skill, t0, strikeAt, applied, whiff}` for the last 200 engine attacks — on a real match, `applied − (t0 + strikeAt)` should stay within one frame.
- **Honestly NOT verified**: how the authored bone curves *look* (axis feel/amplitudes) and foot-slide elimination on a real screen — no live match was run in the sandbox. The curves use conservative amplitudes on the Mixamo axes; expect one tuning pass on Ahmed's phone feedback (the knobs are all in `attacks.js`: STRIDE, LOCO, and the keyframe tables).

## 5) Risks / notes

- **Behavioural change to expect**: melee-heavy damage now lands 0.34–0.72 s after the swing starts instead of instantly. Raw DPS is unchanged (same damage per same cooldown), but a knight/giant can now be killed or stunned mid-windup and his strike whiffs — this is the spec's design (anticipation must be real), and it slightly favours fast units in duels. Flagging it as the one gameplay-feel change in an otherwise numbers-identical batch.
- The ambush/charge damage modifiers are snapshotted at attack *start* (ambush is consumed even if the strike whiffs). No F1 unit has those flags today, so this is a note for the shadow/lancer batches, not a live behaviour.
- The legacy giant-roar line inside the old attack body is now unreachable (giant always takes the engine path; the roar lives in `resolveHit`). Harmless, left in place to keep the legacy block byte-identical.
- Hit-stop dips the whole world simulation (both teams) — standard for the genre and capped at 90 ms, but if it reads as "lag" on a weak phone, the dip factor (0.08) and per-skill values are the two knobs.
