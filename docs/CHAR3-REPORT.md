# CHAR BATCH 3 — The FROST WITCH's Visual Rework

**Status: READY TO UPLOAD** (built and verified locally in char-sandbox; NOT pushed to GitHub — publishing waits for the owner's «ارفع»).
Scope: `src/units.js` only — a new `dressFrost()` routed in `dressUnit()` beside the knight/giant routes, the `dressed` flag in `buildUnit` now excludes frost (same pattern as the knight), and one additive `KIT.frost` entry so `dressUnit` reaches the route. Diff vs dev-sandbox is additions plus those two routing lines — **every other unit's code path is byte-identical**. Plus the new measuring tool `tools/measure-frost.mjs`. No stats, no rig, no animation-engine changes; `attacks.js` untouched.

## What changed

Frost no longer goes through `dressCaster` (lathe robe + painted skin face with dot eyes + orbiting chest shards + additive ground ring + glowing orb on a long staff). She is dressed by a dedicated `dressFrost(model, team)` built to the same idiom as CHAR1's `dressKnight` / CHAR2's `dressGiant`: bone-baked geometry merged per (bone × material), shared `RIM_MAT` rim shells, per-call materials, visor hidden.

Pieces, per the design bible §11 («تاج من الشظايا» — a crown of shards):

- **THE crown (Head, accent white crystal):** three sharp prongs — centre tallest, sides shorter and raked outward — on small pyramid collars that plant them on the hood. It is the tallest head-top in the game (measured dressing top **y 2.19** vs the base helmet's 1.84, the knight's 1.73) and no other character shares it: wizard = bent pointed hat, mender = round hood (bible §consistency matrix).
- **The hood (Head, card cloth):** one dark-blue sphere segment, open toward the game front (the same phi window `dressCaster` proved), sized from measured rig cross-sections to swallow the whole vanguard helmet (helmet x ±0.105, z −0.254..+0.061; hood spans x ±0.245, z −0.27..+0.14 at the head) so no armour edge pokes through.
- **No painted face (bible ban):** inside the opening sits a dark shadow void (the knight's shadow material), set proud of the helmet's shallow game-front — the eye meets shadow, and the hood/crown carries the identity. An emissive ice rim torus frames the opening.
- **The robe column (Spine1 + Spine2 mantle, card cloth):** the F4 family's narrowest torso — world r .235/.255 against the wizard/mender lathe robes that flare past .40 — with one ice-shard brooch worn on the chest.
- **The jagged hem (Hips):** a skirt band plus nine flattened 4-sided shards of alternating length raked outward — broken-glass triangles, not a smooth cone. **Shard #0 at the front centre is team-coloured** (see team colour below).
- **Sleeves & legs:** cloth sleeves with a flaring cuff toward the hand, dark-value leggings and plain dark shoes under the shards.
- **The staff (RightHand):** SHORT dark shaft per the card — the length is in the weapon's head: one long sharp ice shard (stretched octahedron) on a crystal collar, replacing the old orb + halo.
- **Retired from her old look:** the orbiting chest shards and the additive ground ring (fx clutter, not body identity), the painted face and dot eyes, the long orb staff, the generic cowl.

## Element as material, never motion

Her ice identity is carried entirely by materials: real transmission is far too expensive on a phone, so the crystal is faked — high-gloss pale material (roughness .12–.15) plus **emissive accents in the element colour `#8FD8FF`**, bounded to exactly four places (crown in accent white with an ice emissive edge, staff shard, chest brooch, hood rim). A future element swap (the SKILLS-SYSTEM storm-witch recipe) recolours those four materials and nothing else; no bone, timing or attack data changes. `attacks.js` was not touched.

## Palette & team colour

Verbatim from the card: Main `#8FD8FF` (crystal emissive + tint), Accent `#FFFFFF` (the crown), Cloth `#4A7BA6` (robe/hood/sleeves), with `#3A5F82` as the cloth's dark value step (leggings, gloves, shoes) and the knight's `#14161C` shadow for the face void — a 3-value structure: bright crystal on top, identity cloth mid, dark below.
**Team colour in the card's two spots only:** the thin waist sash (torus) and ONE hem shard — the front-centre shard is literally one edge of the robe, in `TEAM[team]`.

## Performance — measured, not guessed

`node tools/measure-frost.mjs` runs the REAL `dressCaster('frost')` and the REAL `dressFrost` (both sliced verbatim from units.js) against the real Soldier.glb in the dress pose, counting every non-skinned dressing mesh (old ground ring included; base body = the GLB's 11,376 tris, the CHAR1 counting):

| | old (dressCaster) | new (dressFrost) |
|---|---|---|
| dressing tris | 3,028 | **1,380** |
| base body (unchanged) | 11,376 | 11,376 |
| **dressed frost total** | **14,404** | **12,756** |

−55% dressing, −11% total — inside the batch rule (dressed ≤ current path). One real bug was caught by the measure run and fixed inside this dresser only: `OctahedronGeometry` is non-indexed while every other primitive is indexed, so `mergeGeometries` refused the staff/brooch buckets and silently dropped them; `dressFrost`'s bake now normalises its own pieces to non-indexed (tri counts unchanged, knight/giant untouched).
Pooling / flash / bone contracts untouched: same merged-bucket + shared `RIM_MAT` pattern as the shipped knight/giant; crystal materials are per-call like theirs, and their emissive base values are recorded by the existing flash snapshot exactly as the base rig's are.

## Bible compliance checklist

- Silhouette-first: narrow column + jagged hem + three-prong crown; identifiable as a black shape ✓
- The crown is hers alone — no other character's top piece (wizard hat / mender hood / others per the §248 head-top table) ✓
- Proportions: family's thinnest body (robe r .235/.255, hem span 0.58 vs her old skirt's 0.84 flare); rigid straight posture is the rig's, bones untouched ✓
- Palette hex verbatim ✓ · 3-value structure ✓ · team colour only in the card's two spots ✓
- Materials: crystal/ice hero + dark cloth support ✓ · no painted face ✓ (shadow void)
- Element reads from materials/accents only; motion and attacks untouched ✓

## Verification

- `npx vite build --base=./` — succeeds (the >500 kB chunk warning is pre-existing).
- `node tools/atk-test.mjs` — **ALL PASS**.
- `node tools/measure-frost.mjs` — dressing 1,380 ≤ 3,028 old; crown top 2.19; hood covers the measured helmet box; hem bottom 0.77.

## Honest caveats

- All geometry is verified in the **idle dress pose** (the pose dressing is baked in), same as CHAR1/CHAR2. The hood has margin over the helmet box, but walk-cycle extremes were not raycast frame-by-frame.
- The bible card asks for "one hand half-raised" as her resting posture — that is a rig-pose property; bones were not moved (the attacks engine owns raised-arm poses when she casts). Her idle keeps the rig's stance.
- The −12% family width is honoured against the caster family's robe grammar (her column and hem are measurably the narrowest caster dressing); the base soldier armour underneath sets a floor no dressing can go below without mesh surgery.
- Sub-centimetre placement (void depth inside the hood, brooch embed) is verified geometrically, not visually. **The owner's phone screenshot is the real verdict on the look**, as with CHAR1/CHAR2.
