# Arena — real-time 3D card battle prototype

Clash Royale style: mana, hand of four cards, towers, crowns. Built with three.js and vite.
Every character, name and design here is original.

## Run it

```
python3 fetch-assets.py   # CC0 models and textures, not in the repo (see ASSETS.txt)
npm install
npm run dev        # dev server
npm run build -- --base ./   # static build in dist/
```

## Current state

Rebuilt from the design record after the first prototype was lost to an environment reset.
This is the core loop: map, six towers, mana, hand, deploy, fighting, crowns, win and loss,
king lock. Environment, roster art, torch, fog and brush, balance and the AI curve come next
in that order.

- Arena 46 x 36 (x +-23, z +-18). Princess towers x +-18 z +-12.5 (HP 1500), kings z +-16 (HP 2600).
- Deployable area is capped to the visible rectangle: |x| <= 18, z between 2.5 and 11.
- Crowns: princess 1, king 3. Round is 180 seconds; more crowns wins.
- A king tower cannot be damaged while either of its princess towers still stands.
- Cards and stats: see `src/units.js` (15 cards, 7 of them original units with their own silhouettes).

## Debug options

`?noai=1` AI off · `?dir=40,16` camera elevation/depth · `?zmax=12.5` camera fit depth ·
`?cam=y,z,lookZ` fixed camera (skips the auto-fit) · `?ff` reserved.

`window.__dbg` exposes ents, mana, hand, time, over, advance(n), spawn(type, team, x, z),
damage(e, amt), proj(x, z). `window.__game.state()` returns over, crowns, t, winner.

## Assets

Binary art is not in this zip. Fetch it with:

```
python3 fetch-assets.py     # about 61 MB into public/
```

That pulls, from the Poly Haven API, at 1k resolution: boulder_01, rock_moss_set_01,
dead_tree_trunk_02, shrub_01, fern_02, wooden_barrels_01, modular_fort_01, and the
rocky_terrain_02 diffuse/normal/rough maps. The game runs without them (ground falls back to a
flat colour) but the field looks bare.

## Credits

- three.js (MIT).
- Units and towers are procedural primitives; the ground is the rocky_terrain_02 texture.
- Poly Haven, all CC0, licence https://polyhaven.com/license: boulder_01, rock_moss_set_01,
  dead_tree_trunk_02, shrub_01, fern_02, wooden_barrels_01, modular_fort_01, rocky_terrain_02.
- The earlier build also used pine_sapling_small, dead_quiver_trunk, modular_fort_01 (walls),
  textures brown_mud_leaves_01, aerial_grass_rock, and the overcast_soil_puresky HDRI; the pine
  is deliberately left out here because its 22 MB mesh stalls software rendering.

## Monetisation

Cosmetic only, one theme per character. No pay-to-win, nothing implemented, nothing spent.
