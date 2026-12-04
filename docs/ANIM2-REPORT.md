# Animation Batch 2 — Report (F2–F5 families + lancer, completing the engine's coverage)

Status: **READY TO UPLOAD** (not pushed — publishing is the owner's word).
Scope: `src/attacks.js`, `src/main.js`, `tools/atk-test.mjs`. No new assets.
**Zero balance changes**: no damage, hp, range, cooldown, AI, spell or fog numbers were touched — see the two documented spec deviations below, both made *to protect* that rule.

---

## 1) What was authored — every unit type now runs on the engine

Rotations (skill on attack #n) and timings (windup → strike(s) → recover / hitStop; total vs the card's real cd):

| type | rotation | skills (total ≤ cd) |
|---|---|---|
| goblins (F2) | stab, stab, swarm | `goblin_stab` .12→.16→.24 / 20ms (.40 ≤ .7) · `goblin_swarm` .14→.18→.26 / 20ms (.44 ≤ .7) |
| reaper (F2) | x, x, harvest | `reaper_x` .20→**.24 + .36**→.34 / 30ms (.70 ≤ .9) · `reaper_harvest` .32→.40→.48 / 60ms (.88 ≤ .9) |
| bomber (F2) | lob | `bomber_lob` .18→.24→.22 / 0 (.46 ≤ .6) |
| lancer (F2*) | jab, jab, lunge | `lancer_jab` .20→.26→.32 / 30ms (.58 ≤ 1.2) · `lancer_lunge` .26→.34→.40 / 40ms, rootDash .5m (.74 ≤ 1.2) |
| archers (F3) | shot ×3, volley | `archer_shot` .30→.34→.26 / 0 (.60 ≤ .9) · `archer_volley` .38→.46→.34 / 0 (.80 ≤ .9) |
| shadow (F3) | ambush, shot, shot | `shadow_ambush` .08→.10→1.10 / 0, fade (1.20 ≤ 2.1) · `shadow_shot` .10→.14→1.10 / 0, fade (1.24 ≤ 2.1) |
| wizard (F4) | blast, blast, meteor | `wizard_blast` .45→.52→.48 / 40ms (1.00 ≤ 1.4) · `wizard_meteor` .52→.60→.55 / 50ms (1.15 ≤ 1.4) |
| frost (F4) | shard, shard, nova | `frost_shard` .28→.34→.34 / 15ms (.68 ≤ 1.2) · `frost_nova` .32→.40→.42 / 20ms (.82 ≤ 1.2) |
| mender (F4) | wave, wave, grace | `mender_wave` .32→.40→.30 / 0 (.70 ≤ 1.0) · `mender_grace` .38→.46→.40 / 0 (.86 ≤ 1.0) |
| thunderbird (F5) | zap ×3, dive | `bird_zap` .22→.28→.30 / 20ms (.58 ≤ 1.3) · `bird_dive` .30→.55→.55 / 30ms (1.10 ≤ 1.3) |

Family shapes are shared exactly as the spec orders: F2 reuses one `STAB_BONES` thrust (goblin/lancer), F3 one `DRAW_BONES` draw (archers; shadow's is its own minimal flick), F4 one `CAST_BONES` raise played at three rhythms — wizard slow/grand (.45 windup), frost sharp on the *same curves* (.28), mender on an all-`soft` circular variant. Signatures never repeat: swarm alternation, X double-strike, 360° harvest spin, skyward volley, fading recover, staff-circle meteor, ground-slam nova, offering bow, and the dive.

Per-character feel notes:
- **Goblins/archers — per-individual offsets**: `jitter` (goblins .09s, archers .07s) delays the whole state clock per entity, so a trio/pair staggers organically; pose and damage shift together (verified in the test).
- **Shadow — the signature is the recover**: near-zero windup, then a 1.10s recover spent sinking to 25% opacity (`fade`), returning by its end. Rotation puts `shadow_ambush` first — exactly the attack on which `attack()` consumes the ×1.7 ambush modifier.
- **Thunderbird — authored on root tracks**: the Parrot rig exposes no alias bones, so F5 uses `rootY` (hop/dive height) + `rootDash`. The dive *travels*: see the engine extension below.
- **LOCO** gained gait rows for lancer (eager pitch), reaper (low prowl), archers, wizard (barely sways), frost (near-still), mender (soft sway).

## 2) Engine extensions — three, each forced by a family, all data-side

The Batch 1 engine/data format is unchanged for F1. Batch 2 added only:

1. **Multi-strike** (`strikes: [t…]`, `dmgMuls: […]`) — reaper's X is two strike frames in one attack. `newAtkState` precomputes the strike list and `total = lastStrike + recover`; `advanceAtk` returns `'strike'` per crossing. In `main.js`, `resolveHit` resolves per strike: `pendingHit` survives until the last strike, each strike re-validates its target (one can whiff, the next can land), splash/slow/chain ride the first strike only, and the trace records every strike time.
2. **Jitter delay** (`newAtkState(skill, delay)`) — the state clock starts at `-delay`; `atkT01` already clamps at 0, so the pose waits with the damage.
3. **Dive tracks** (`rootY`, `dashToTarget`) — `applyAtkPose` samples `rootY` into `e.atkY` (added to the hover/ground Y at the position write); a `dashToTarget` skill's `rootDash` is a normalised 0..1 profile multiplied by `e.atkDashMax`, the distance to the target captured in `attack()`. Non-dive dashes are untouched (`atkDashMax` 0 ⇒ ×1).
4. **Fade registry** (`fade: true`) — `snapshotFlashBase` now also builds `userData.allMats`: every material the build *owns* (shared dress materials are explicitly excluded — fading one would fade every unit wearing it). `applyAtkFade` writes opacity across the recover; restored on skill end and again in `resetUnitGroup`, so a shadow pooled mid-fade returns opaque.

Pooling: all new state (atkY, atkDashMax, fired/strikes) lives on the entity or the scheduler state — both discarded per life — and `die()` already nulls `atkState`/`pendingHit`. Nothing new is stored on the pooled group except the read-only `allMats` list.

## 3) Honest deviations from the spec (both protect zero-balance)

- **Reaper dmgMuls are .5/.5, not the spec's .6+.6.** The spec's fractions total 84 damage against the card's 70 (+20%) — a balance buff wearing an animation costume. The double-strike *shape* is the spec's; the total is the legacy number, enforced by a test assertion (dmgMuls must sum to 1). Raising it is a one-line data change whenever balance wants it.
- **`bomber_final` (self-destruct) was NOT implemented.** Code inspection: no death-bomb exists today — the bomber survives his 360-dmg hits on a 0.6s cd. Making his attack kill him would gut his DPS role; that is a balance decision, not an animation one. His authored attack is the spec's `bomber_lob` (two-arm overhead toss + hop). His death remains the ordinary death burst.
- **Situational triggers remain rotation-approximated** (same approach as Batch 1): frost_nova (spec: when surrounded), wizard_meteor / reaper_harvest (every-Nth — those *are* rotation-exact), mender_renew and reaper_rush (ally-hp / target-hp triggers) are not attack-path skills — mender's healing is a continuous aura in `stepUnit` and was left exactly as it is; his authored skills carry his foe-facing attack.
- **No projectiles exist in this game.** Ranged damage (archers, shadow, casters, bird) lands at `strikeAt` through the same `resolveHit` range validation as Batch 1's melee — the release moment is now the authored strike frame instead of the attack-start instant, which is the spec's timing rule; there is no arrow/bolt entity to release. The volley and meteor are motion signatures over that same single-target resolution.

## 4) What stays legacy

**Nothing among units.** All 13 unit types resolve through `TYPE_SKILLS`; the legacy instant-attack branch in `attack()` is still in the code and still serves any type without a row — the test proves no unit type is one. Towers, garrisons and the two spell cards never enter this path and are untouched.

## 5) Verification — what was actually checked

- `npx vite build --base=./` — **succeeds**, no errors (only the pre-existing >500 kB chunk warning).
- `node tools/atk-test.mjs` — **ALL PASS, 650 assertions** (Batch 1's ~110 included), extended to:
  - every skill of every type: each strike event fires inside the frame crossing its scheduled time, never early — including reaper_x's second strike and jitter-delayed goblin/archer states (delay shifts the strike by exactly the delay);
  - `lastStrike + recover ≤ cd` for all 25 skills, cd parsed from the real `CARDS`;
  - **coverage**: all 13 unit types parsed from `CARDS` have rotations and non-null `skillFor` for counts 0–7; spell cards correctly return null;
  - dmgMuls sum to exactly 1; hitStop ≤ 90 ms everywhere; windup ≤ first strike; strike lists strictly ascending;
  - all bone/rootY tracks rest at 0 at t=1 (spin tracks checked mod 360 — the harvest ends at 360° ≡ rest); the dive's normalised dash peaks at exactly 1.0 at the strike's t01 and returns to 0.
- **Honestly NOT verified**: how any of this *looks* — curve amplitudes on the Mixamo axes, the fade's readability against the fog, the dive's travel feel, whether the goblin stagger reads as a swarm. No live match was run in the sandbox. All of it is data in `attacks.js` (plus `LOCO`), so the owner's phone check after upload drives one tuning pass, exactly as Batch 1 planned.

## 6) Risks / notes

- **Behavioural change, same as Batch 1 but now universal**: every unit's damage lands at its strike frame (0.10s–0.72s after the swing starts) instead of instantly. Per-attack totals and cooldowns are identical, but any unit can now be killed or stunned mid-windup and whiff — anticipation is real for all 13 types now, and fast units gain a small duel edge the owner should feel on the phone before judging balance.
- Shadow's fade writes `transparent/opacity` on his own materials — with the fog's own visibility logic this is additive (he can be fog-hidden *and* faded), and the restore paths (skill end, pool reset) are both covered; if a material ever renders sorted oddly for one frame at fade start, it is cosmetic.
- The dive moves only the *visual* group; logical position (`e.x/e.z`) never changes, so range validation, fog and AI see the same bird as before — he strikes from his hover position's range check while his body visits the target.
