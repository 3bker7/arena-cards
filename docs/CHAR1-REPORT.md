# CHAR BATCH 1 — Knight Visual Rework (Programming Stage)

Status: **ready to upload** (not pushed — publishing only on the owner's word).
Scope: `src/units.js` — `dressKnight` rewritten; `dressUnit` gained a `team`
parameter and the single call site in `buildUnit` passes it (knight path only;
every other unit's branch is byte-identical). Plus the new measurement tool
`tools/measure-knight.mjs`. No stats, rig, animation, or other-unit changes.

## Triangle budget — measured, not guessed

`node tools/measure-knight.mjs` runs the real `dressKnight` source (sliced
verbatim from units.js) against a fake mixamorig rig — geometry tri counts
depend only on constructor segment parameters, so the counts are exact — and
reads the Soldier.glb base straight from its accessors.

| | before | after | Δ |
|---|---|---|---|
| Knight dressing (merged buckets) | 4,736 tris / 29 buckets | **2,104 tris / 27 buckets** | −56% |
| Soldier.glb base body (unchanged) | 11,376 tris | 11,376 tris | 0 |
| **Total dressed knight** | **16,112 tris** | **13,480 tris** | **−16%** |

## What changed vs the old knight

**Removed (the documented failures):**
- The entire modelled face — skin skull, brow ridge, nose, cheekbones, jaw —
  and the generated face-texture patch (`FACE_TEX` sphere slice). This was the
  mud source and is banned by the bible (§1, ban 5).
- The open sallet with cheek plates, nose guard, crest bar and red cloth plume.
- Layered clutter: triple pauldron discs per shoulder, triple fauld rings,
  separate back plate, chest ridge bar, red front/back cloth panels
  (`0xb2353c` — an enemy-red that was also off-palette), elbow and knee spheres.

**Added (the design card, faithfully):**
- **Flat-topped great helm** — one clean polished cylinder (`.150/.158 × .30`,
  16 seg) that swallows the whole head; identity is the **dark cross slit**
  (horizontal + vertical shadow boxes), gold bottom ring. The flat top is the
  family's head-shape identifier; the base model's face never shows.
- **THE kite shield** — the card's single big silhouette piece: a flattened
  4-sided cone `.30 → .03 × .80` long, pointed bottom, hanging toward the knee
  from the left hand; deliberately longer and wider than the old `.64` shield
  and geometrically distinct from bulwark's rectangular tower shield.
- **One big pauldron dome per shoulder** (r `.128`) placed at ±.215 — the
  card's +10% shoulders.
- **One-piece cuirass** (identity blue) with a single gold top trim ring, and
  **one mail fauld skirt** instead of stacked rings.
- **Broad sword**: longer plain blade (`.78`, to the knee), gold crossguard and
  pommel, leather grip — no ornament.

## How each bible rule was honoured

- **Palette verbatim**: Main `#4A7BD8` (cuirass, upper arms, thighs, shield
  body), Metal `#B9C2CC` (helm, pauldrons, forearms, blade), Accent `#D8B45A`
  (helm ring, cuirass trim, crossguard, pommel, shield boss).
- **3-value structure**: Light ~20% on top (helm + pauldron domes + blade),
  Mid ~50% identity blue on the big masses, Dark ~30% below/inner (mail fauld
  + coif, dark-steel greaves and sabatons, leather belt/gloves/grip). No
  fourth value, no close-value browns — the old red cloth and mid-grey
  `steelDark` layers are gone.
- **Team colour only in the card's two spots, ~5–10%**: the neck scarf (cloth
  torus at the collar) and the shield's top band (a flush kite-profile segment
  in `TEAM[team]`). Identity colour, weapon and shield body are never tinted
  by team. This required plumbing `team` from `buildUnit` through `dressUnit`
  into `dressKnight` — previously the dresser never knew the team.
- **Silhouette audit**: every attached piece is one of — helm (head shape),
  shield (the piece), pauldron, cuirass, fauld, limb armour, sword. Nothing
  protrudes without a card entry (the giant's-plank lesson).
- **Materials**: hero = polished plate (with the existing `DET.plate` detail
  map), support = mail/leather — two material families per the card.

## Compatibility (unchanged contracts)

- Soldier rig animations: dressing still attaches per-bone merged buckets
  with `userData.dress`, exactly as before.
- attacks.js bone-curve engine: `userData.bones` exposure in `buildUnit`
  untouched; dressing rides the same bones the engine poses.
- Batch-2 pooling: no new per-frame state; materials are per-build as before
  and the pool reset path is untouched.
- Flash registry: all dress meshes remain `MeshStandardMaterial` (emissive-
  capable) + the shared `RIM_MAT` shell, as the registry expects.

## Verification

- `npx vite build --base=./` — succeeds (only the pre-existing chunk-size
  warning).
- `node tools/atk-test.mjs` — **ALL PASS** (incl. knight walk timeScale 1.47).
- `node tools/measure-knight.mjs` — executes the real new `dressKnight`
  end-to-end (team 0) and produced the counts above, so the new code path has
  no runtime reference errors.

## Honest caveat

The final look verdict is the owner's phone screenshot at 390 px — brightness,
the shield band's flush fit, and the scarf's read at distance can only be
judged there. The value structure was raised exactly per the bible (light
polished top, saturated identity mid), but no headless check can prove the
knight no longer reads as a dark mass in a real match frame.
