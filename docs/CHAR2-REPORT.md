# CHAR BATCH 2 — The GIANT's Visual Rework

**Status: READY TO UPLOAD** (built and verified locally in char-sandbox; NOT pushed to GitHub — publishing waits for the owner's «ارفع»).
Scope: `src/units.js` only — a new `dressGiant()` routed in `dressUnit()` beside the knight route — plus the new measuring tool `tools/measure-giant.mjs`. No other unit's look, no rig, no stats, no animation-engine changes.

## What changed

The giant no longer goes through the generic kit path (skin head sphere + painted face patch + two steel yoke spheres + wood belt torus + wooden club). He is dressed by a dedicated `dressGiant(model, team)` built to the same idiom as CHAR1's `dressKnight`: bone-baked geometry merged per (bone × material), shared `RIM_MAT` rim shells, per-call materials, visor hidden.

Pieces, per the design bible §3 («جبل بقبضة» — a mountain with a fist):

- **Trapezius mountain (Spine2, light skin):** ONE ellipsoid mass = the wide shoulders as a single silhouette piece. No random protrusions (bible global ban #4).
- **Deltoid caps (arm bones, light skin):** continue the mass out to the arms, knight-pauldron precedent.
- **Head (Head bone):** tight skin cap whose crown and brow emerge from the mountain; heavy brow ledge (card skin) + dark eye slit (the knight's shadow idiom) + a worn leather headband. **No painted face** (bible ban), and the head bone is **never scaled** — every clip carries a Head scale track the mixer would override; the head *reads* small because the mass rises around it.
- **Arms:** bare-muscle segments over the armoured base arm (upper arm + forearm, card skin).
- **Fists — the weapon (Hand bones):** an enlarged fist mass + curled-finger block hanging low, knuckles reinforced with a **leather strap wrap**. The right (lead) fist is 8% larger. The old wooden club is gone — the bible says weaponless, fists are the weapon.
- **Team colour — ONE place only:** a wide strap slung diagonally across the chest mass in team colour, oriented from world-space end points (the `seg` idiom) so it hugs the ellipsoid. Per the card this is the largest team-colour placement in the game — he is the biggest body.
- **Hips/legs:** wide dark-leather belt with a heavy buckle (accent, not team), torn rough-cloth loincloth skirt + front flap, thick bare thighs, skin shins with a dark leather wrap low on the shin, bare feet in darker sun-beaten skin.

Palette is the card verbatim: skin `#B9854F`, leather accent `#5A4632`, cloth `#7A6A52`; the top value is a sun-caught light skin `#DCAE77` and the low skin shade `#8A5A33` (same skin family, value steps of the card colour).

## The plank — solved by occlusion (option a), with proof

**Identification (measured, not guessed).** The plank is the vanguard model's back-armour panel cluster (105 verts, raw x ±11, y −21..−13, z 148..168). Skinned into the game's idle dress pose (posed bone matrices × inverse bind matrices), its bbox is **x −0.147..0.101, y 1.554..1.728, z −0.045..+0.136** — in game space it stands *in front of* the shoulder line beside the head (the model's anatomical front faces −Z; the game presents +Z — a rig quirk shared by the whole cast and out of scope here).

**Why not vertex suppression (option b):** `SkeletonUtils.clone` *shares* geometry with the source GLB, so editing positions would corrupt every unit; a per-giant geometry clone + collapse was possible but is exactly the class of mesh surgery that broke skinning before and was reverted. Option (a) was provably safe and sufficient, so (b) was not attempted. The shared mesh is not touched at all — zero skinning risk by construction.

**Proof (reproducible: `node tools/measure-giant.mjs`).** 75 rays cast at the panel's front face (z = +0.136 grid) and top rim from three view directions — straight front plus the game's real camera tilts (38° landscape / 46° portrait, from `src/main.js`) — **0 rays reach a base-mesh surface at the panel plane; every ray meets dressing first.** The brow probes at both game tilts confirm the brow/eye slit stay visible (first hit = dressing, not blocked by the mass). The panel's top edge (y 1.728) sits below both the mass top and the head dressing top (1.83), so it cannot silhouette as a plank either.

## Performance

Measured with `tools/measure-giant.mjs` (real GLB, real `dressGiant`, unique-geometry tri count — the measure-knight metric):

| | old (generic kit) | new (dressGiant) |
|---|---|---|
| dressing tris | 1,792 | **1,734** |
| base body (rendered) | 11,186 | 11,186 |
| **dressed giant total** | **12,978** | **12,920** |

Under budget on the batch rule (dressed ≤ current). Pooling / flash / bone contracts untouched: dressing uses the same merged-bucket + shared `RIM_MAT` pattern as the shipped knight; no shared material is created or disposed differently; `userData.bones` exposure and the attacks engine are unchanged.

## De-browning / family separation

F1 family grammar (wide/low) is kept, but the giant no longer merges into the brown mass: light skin on the top masses (traps, caps, head cap) catches the light against the knight's steel-blue plate and the bulwark's grey; mid card-skin on arms/fists/thighs; dark leather + torn cloth below the belt. His head-top identifier is the bare crown + headband between the shoulders (vs knight's flat helm top, bulwark's flat cap). Silhouette half-width at the shoulder line grows from the base armour's ~0.41 to ~0.45–0.49 with caps, and the chest mass is 0.61 wide against a 0.22 head — the width read is carried by mass-vs-head proportion plus his 1.7 card scale (the rig's bone spacing itself cannot widen; stated honestly).

## Bible compliance checklist

- Silhouette-first: one wide mass + huge fist; identifiable as a black shape ✓
- Proportions: width via mass/caps, head −read via sunk placement, long hanging fist, legs apart (rig stance) ✓ (bone positions/scales untouched)
- Palette hex verbatim ✓ · 3-value structure ✓ · team colour 5–10% signal, one placement ✓
- No painted face ✓ · no weapon, fists are the weapon, leather knuckle wraps ✓
- No purposeless protruding geometry ✓ (the one protrusion he had is now *inside* the silhouette piece)
- Head-top identifier: bare head between two shoulders ✓

## Verification

- `npx vite build --base=./` — succeeds (the >500 kB chunk warning is pre-existing).
- `node tools/atk-test.mjs` — **ALL PASS** (incl. giant walk timeScale 0.51).
- `node tools/measure-giant.mjs` — tris within budget; 75/75 panel rays occluded; brow visible at 38°/46°.

## Honest caveats

- The occlusion proof is measured in the **idle pose** (the pose dressing is baked in). The mass contains the panel with margin and both ride the same spine chain, but walk-cycle extremes were not raycast frame-by-frame; a transient sliver at a stride extreme is possible in theory.
- The fist hangs *toward* the knee but does not literally reach it — arm length is the rig's and bones were not moved.
- Sub-centimetre face placement (brow height vs mass top) is verified geometrically, not visually. **The owner's phone screenshot is the real verdict on the look**, as with CHAR1.
