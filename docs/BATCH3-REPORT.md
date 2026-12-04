# Performance Batch 3 — FX Instancing (plan step 1.4)

Status: **READY TO UPLOAD** (built and self-reviewed; publishing only on the owner's word, per the standing rule).
Scope: `src/fx.js` only — no call-site changes anywhere else (+92/−18 lines vs the pre-batch file).

## What changed

### Particles — 260 meshes → 1 InstancedMesh
- The pool is now a single `THREE.InstancedMesh` (capacity 260, same low-poly `SphereGeometry(.12, 6, 6)`), created once in `FX.init`.
- Per-particle state (position, velocity, gravity, size, life, base colour) lives in plain JS pool entries — no `THREE.Mesh` per particle, no cloned materials (was: 260 meshes × 260 cloned `MeshBasicMaterial`s).
- Per-particle colour is written to `instanceColor`; per-particle size/position to the instance matrix. Both attributes use `DynamicDrawUsage`.
- Inactive/dead instances are **zero-scale** matrices, written exactly once at the moment of death (tracked by a `drawn` flag), so idle slots cost no fragments and no per-frame writes.
- Buffer uploads are bounded: `instanceMatrix.needsUpdate` / `instanceColor.needsUpdate` are set **only on frames where at least one instance actually changed**. A frame with no live particles and no deaths uploads nothing.
- `frustumCulled = false` on the instanced mesh (instances span the whole arena; the default bounding sphere would cull incorrectly).
- Exported API is unchanged: `FX.init`, `FX.spawn`, `FX.burst`, `FX.dust`, `FX.update` — same signatures, same defaults. `burst`/`dust` bodies are byte-identical (same counts, speeds, lifetimes, gravity, bounce factors).

### How the fade is encoded
The old code faded each particle with its own material opacity (`.95 → 0` over life). An `InstancedMesh` has one material opacity, so the fade moved into the colour:
- Material opacity is fixed at `1`; each frame the instance colour is written as `baseColour × (.95 × life/max)`.
- With `AdditiveBlending` (src factor = src alpha, dst = 1), the light a particle adds is `rgb × alpha`. Old: `base × .95k`. New: `(base × .95k) × 1`. **Same product, same pixels.**
- The old scale shrink `size × (.5 + k×.8)` is kept verbatim, so particles still shrink as they fade — the combined read is identical to before.

### Rings — fixed pool of 12
- Was: every `ring()` call created a new mesh + `RingGeometry` + material, and `updateRings` removed and **disposed** all three at the end of its life — allocation/GC churn on every tower hit, gate break and spell.
- Now: 12 ring meshes are built once (in `FX.init`, lazily re-checked in `ring()`), sharing one `RingGeometry(.4, .55, 40)`; each slot owns one material because colour/opacity are per-ring. Finished rings are hidden and freed — **zero geometry/material creation or disposal during play**.
- `ring(sc, x, z, color, r, life)` and `updateRings(dt)` signatures and the expansion/fade math are unchanged. `RINGS` still lists the live rings with the same `{m, t, life, r}` fields.
- If a 13th ring is requested while all 12 are live, the **oldest** live ring is stolen and restarted (previously it would have allocated a 13th mesh). This is the only behavioural difference, and only in that overload case.

## Draw-call math (FX only)
| | Before | After |
|---|---|---|
| Particles, all 260 alive | 260 draw calls | **1** |
| Particles, typical fight (~40 alive) | ~40 draw calls | **1** |
| Rings, per live ring | 1 draw call + 1 geo + 1 mat alloc | 1 draw call, no alloc |
| FX scene objects | 260 meshes + transient rings | 1 instanced mesh + 12 pooled rings |
| Per-frame allocations in FX | ring geo/mat on every `ring()` | **none** |

## Risks / notes
- **Sorting:** the old 260 transparent meshes were depth-sorted per object by the renderer; the instanced mesh renders its instances in pool order in a single pass. With additive blending the result is order-independent (addition commutes), so this is not expected to be visible.
- **Ring steal:** a stolen ring vanishes mid-expansion instead of finishing. Rings live 0.45–0.7 s, so >12 simultaneous rings means a very dense fight moment; the trade (bounded cost, no churn) is deliberate. If it ever reads badly on a real phone, raising `RING_MAX` to 16 is a one-line change.
- Zero-scale instances still pass through the vertex shader (260 × ~24 verts) — negligible, and the price of keeping `mesh.count` constant with no buffer resizing.

## Verification (honest)
- `npx vite build --base=./` — **succeeded, no errors** (only the pre-existing >500 kB chunk-size warning that predates this batch).
- Full diff of `src/fx.js` self-reviewed hunk by hunk: physics constants, burst/dust formulas, ring expansion math and all exported signatures confirmed identical to the previous version; no other file was modified by this batch.
- **Not** verified live in a running match — the pool-steal case and the fade equivalence should be eyeballed once on a real phone (or via `?fps` build) after the next upload, same as Batches 1–2.
