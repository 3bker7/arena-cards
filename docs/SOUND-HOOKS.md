# HOOKS.md — Sound wiring spec for the main builder

The sound team rewrote `src/audio.js` only. Everything below is the exact list of call
sites to add/change in `src/main.js` so the new sounds actually play. No other file
needs changes. All sounds are procedural WebAudio — no assets to add.

## 0. Import line (line 4)

Replace:
```js
import { sfx, unlockAudio } from './audio.js';
```
with:
```js
import { sfx, unlockAudio, ambienceStart, ambienceStop } from './audio.js';
```

## 1. Giant roar on spawn — in `spawnUnit(type, team, x, z, delay)` (~line 430)

At the end of the function, just before `return e;`:
```js
if (type === 'giant') sfx('giantRoar', .5);
```
(The engine enforces a 0.5 s minimum gap itself, so wave spawns can't stack roars.)

## 2. Attack sounds by weapon family — in `attack(e, tgt)` (~line 580)

Replace the current generic line:
```js
if (!(e.team === 1 && e.obj && !e.obj.visible)) sfx(C.dmg >= 120 || C.bomb ? 'hitBig' : 'hit', .07);
```
with a family dispatch (paste the map once, above `attack`):
```js
const HIT_SFX = {
  knight: 'slash', lancer: 'slash', reaper: 'slash', goblins: 'slash',   // blade family
  giant: 'slam', bulwark: 'slam', bomber: 'slam',                        // heavy family
  archers: 'bowHit', shadow: 'bowHit',                                   // ranged family
  wizard: 'castMagic', frost: 'castIce', thunderbird: 'castLightning',   // caster family (element layer)
  mender: 'heal',
};
```
and inside `attack`, at the same place the old line was:
```js
if (!(e.team === 1 && e.obj && !e.obj.visible)) sfx(HIT_SFX[e.type] || (C.dmg >= 120 || C.bomb ? 'hitBig' : 'hit'), .07);
if (e.type === 'giant' && Math.random() < .35) sfx('giantRoar', .5); // occasional bellow on a slam — delete this line if it feels too much
```
Notes:
- `bowShoot` (release + arrow whoosh) is available if a future animation pass wants the
  sound at the *start* of the bow draw instead of on impact: `sfx('bowShoot', .07)`.
  Today damage lands inside `attack()`, so `bowHit` is the honest sync point.
- Element rule: the caster's sound follows its element, never its motion — a future
  fire-element wizard variant only changes this map entry to `'castFire'`.

## 3. Spell casts by element — in `play(k, team, x, z)` (~line 725)

Replace:
```js
if (C.kind === 'spell') sfx(k === 'zap' ? 'zap' : 'spell', .1);
```
with:
```js
if (C.kind === 'spell') sfx(k === 'fireball' ? 'castFire' : k === 'zap' ? 'castLightning' : 'castMagic', .1);
```
(Alternatively put the same dispatch at the top of `castSpell(k, team, x, z)` (~line 699)
and delete the spell branch in `play()` — pick ONE of the two places, never both, or the
cast will double-trigger. The engine's per-name gap will mask most doubles, but don't
rely on it.)
Future spell cards: fire → `'castFire'`, ice → `'castIce'`, lightning → `'castLightning'`,
thunder → `'castThunder'`, generic arcane → `'castMagic'`.

## 4. Battle ambience — match start / match end

In `startMatch()` (~line 1116), right after `started = true;`:
```js
ambienceStart();
```
In `end(w)` (~line 880), right after `over = true; winner = w;`:
```js
ambienceStop();
```
Ambience is very low volume (wind + a distant drum or horn every 7–14 s), fades in over
2.5 s and out over 0.8 s, and is idempotent — calling start twice or stop twice is safe.
`setMuted(true)` already stops it automatically; if the speaker toggle unmutes mid-match,
add `if (started && !over) ambienceStart();` to the unmute branch.

## What does NOT need wiring
- Legacy names (`play`, `hit`, `hitBig`, `spell`, `zap`, `gate`, `tower`, `win`, `lose`,
  `deny`) are unchanged and keep working at their existing call sites.
- The master limiter and per-sound cooldowns live inside the engine — no call-site
  discipline required beyond the hooks above.
