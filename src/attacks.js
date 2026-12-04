// ---------- signature attack engine (animation batch 1, plan steps 2.1 + 2.2)
// Data + a pure scheduler, per docs/SKILLS-SYSTEM.md. This module has NO three.js
// dependency on purpose: the timing state machine is exercised headlessly by
// tools/atk-test.mjs, and main.js only adds the three.js side (bone posing,
// damage, fx) on top of the events the scheduler emits.
//
// A skill is one data row. Damage is applied by the caller exactly when the
// scheduler crosses strikeAt — never at attack start. Keyframes follow the spec
// shape [t01, degrees, easing?] but per axis: bones: { spine: { y: [...], x: [...] } }
// (the spec's single-track example maps to that bone's primary axis here).
// Bone names are the spec's rig names; main.js resolves them to the soldier rig
// (spine -> Spine1, armR -> RightArm, foreR -> RightForeArm, head -> Head,
//  armL -> LeftArm, foreL -> LeftForeArm, hips -> Hips).
// A special track, rootDash: [[t01, metres, easing?], ...], slides the whole unit
// forward along its facing (the knight pierce / bulwark bash advance).
// Batch 2 special tracks: rootY: [[t01, metres, easing?], ...] is the same idea
// vertically (thunderbird's hop and dive — its Parrot rig has no alias bones,
// so the flyer family is authored on root tracks). A skill with
// dashToTarget: true treats rootDash values as a NORMALISED 0..1 progress that
// main.js scales by the distance to the target captured at attack start (the
// dive must travel exactly as far as its target is, from any range).
// A skill with fade: true (shadow) fades the unit's own materials to 25%
// opacity across its recover and back — handled in main.js, data flag here.

// ---------- easing dictionary (closed set, per spec) ----------
export const EASINGS = {
  linear: t => t,
  out: t => 1 - Math.pow(1 - t, 3),
  in: t => t * t * t,
  snap: t => 1 - Math.pow(1 - t, 5),
  soft: t => t * t * (3 - 2 * t),
};

// sample one keyframe track at normalised time t01 -> value (degrees or metres).
// the easing named on a keyframe shapes the segment ENDING at that keyframe.
export function sampleKeys(keys, t) {
  if (!keys || !keys.length) return 0;
  if (t <= keys[0][0]) return keys[0][1];
  for (let i = 1; i < keys.length; i++) {
    if (t <= keys[i][0]) {
      const [t1, v1] = keys[i - 1], [t2, v2, ez] = keys[i];
      const k = t2 > t1 ? (t - t1) / (t2 - t1) : 1;
      return v1 + (v2 - v1) * (EASINGS[ez] || EASINGS.linear)(k);
    }
  }
  return keys[keys.length - 1][1];
}

// ---------- locomotion tables (plan step 2.1) ----------
// STRIDE[type] = the world speed (units/s, UNSCALED model) the Walk clip was
// authored at. Measured from Soldier.glb: Walk is an in-place cycle, 1.033 s,
// ~1.5 m of stride per cycle at model scale (height 1.88 m -> 1.95 world units),
// so the base is 1.5. A unit's visual stride scales with its group scale, hence
// timeScale = speed / (stride * (C.scale||1)) — that is what stops foot sliding.
// Per-type overrides are gait choices, tune here only.
export const STRIDE = {
  _base: 1.5,
  goblins: 2.3,   // bounding gait: longer relative stride, else the legs blur at speed 3.6
  bomber: 2.1,    // same reason, speed 3.4 on a 0.85 body
};
export const WALK_DUR = 1.033;   // seconds, Soldier Walk clip at timeScale 1
export function walkTimeScale(type, C) {
  const base = STRIDE[type] !== undefined ? STRIDE[type] : STRIDE._base;
  const ts = C.speed / (base * (C.scale || 1));
  return Math.max(.3, Math.min(2.6, ts));
}

// procedural layer over the clip: body bob + forward lean while moving.
// bob is in body-group local units (model height ~1.95 there); lean is radians.
export const LOCO = {
  _base: { bob: .015, lean: .06 },
  giant: { bob: .032, lean: .035 },     // slowest, deepest
  bulwark: { bob: .010, lean: .030 },   // short heavy steps, barely sways
  goblins: { bob: .022, lean: .10 },    // fast and light
  bomber: { bob: .020, lean: .12 },    // runs pitched forward under the bomb
  shadow: { bob: .004, lean: .02 },    // near-still by design (spec: his stillness is the signature)
  thunderbird: { bob: 0, lean: 0 },    // flies: the wing flap + hover sine already carry it
  lancer: { bob: .016, lean: .08 },    // batch 2: eager forward pitch, a charger mid-stride
  reaper: { bob: .014, lean: .09 },    // batch 2: low flowing prowl
  archers: { bob: .010, lean: .05 },   // batch 2: light and alert
  wizard: { bob: .008, lean: .03 },    // batch 2: slow and grand, barely sways
  frost: { bob: .006, lean: .02 },     // batch 2: sharp and precise, near-still like glass
  mender: { bob: .012, lean: .04 },    // batch 2: soft sway, calm
};
export const locoOf = type => LOCO[type] || LOCO._base;

// ---------- skills: F1 melee-heavy (batch 1), F2-F5 + lancer (batch 2) ----------
// shared curves for slash_h — the family basic. Members reuse the SHAPE and
// differ in timing/weight/hitStop, exactly as the spec orders.
const SLASH_BONES = {
  spine: {
    y: [[0, 0], [.35, -16, 'out'], [.5, 20, 'snap'], [1, 0, 'soft']],
    x: [[0, 0], [.35, 4], [.5, 9, 'snap'], [1, 0, 'soft']],
  },
  armR: {
    z: [[0, 0], [.35, -78, 'out'], [.5, 14, 'snap'], [1, 0, 'soft']],
    x: [[0, 0], [.35, -18, 'out'], [.5, 30, 'snap'], [1, 0, 'soft']],
  },
  foreR: { x: [[0, 0], [.35, -12], [.5, -34, 'snap'], [1, 0, 'soft']] },
  armL: { z: [[0, 0], [.35, 22, 'out'], [.5, -14, 'snap'], [1, 0, 'soft']] },
  head: { y: [[0, 0], [.5, 10], [1, 0, 'soft']] },
};

// shared curves for stab_quick — the F2 family basic: a straight spear/dagger
// thrust (arm drives forward on x, spine follows through). goblin and lancer
// reuse the SHAPE and differ in timing/weight, per the family rule.
const STAB_BONES = {
  spine: {
    y: [[0, 0], [.3, 8, 'out'], [.5, -6, 'snap'], [1, 0, 'soft']],
    x: [[0, 0], [.3, 4], [.5, 10, 'snap'], [1, 0, 'soft']],
  },
  armR: {
    x: [[0, 0], [.3, 24, 'out'], [.5, -88, 'snap'], [1, 0, 'soft']],
    z: [[0, 0], [.3, -8], [.5, -2], [1, 0, 'soft']],
  },
  foreR: { x: [[0, 0], [.3, 18, 'out'], [.5, -4, 'snap'], [1, 0, 'soft']] },
  armL: { x: [[0, 0], [.3, -14, 'out'], [.5, 16, 'snap'], [1, 0, 'soft']] },
  head: { x: [[0, 0], [.5, 5], [1, 0, 'soft']] },
};

// shared curves for draw_shot — the F3 family basic: bow arm (L) holds
// forward, draw arm (R) pulls back and out, spine twists into the draw and
// untwists at the release. archers reuse it at a confident tempo; shadow's
// version is its own minimal row (his draw is one flick, not a hold).
const DRAW_BONES = {
  spine: {
    y: [[0, 0], [.4, 20, 'out'], [.55, -6, 'snap'], [1, 0, 'soft']],
    x: [[0, 0], [.4, 4], [1, 0, 'soft']],
  },
  armL: { x: [[0, 0], [.3, -80, 'out'], [.55, -84], [1, 0, 'soft']] },
  armR: {
    x: [[0, 0], [.4, -30, 'out'], [.55, 10, 'snap'], [1, 0, 'soft']],
    z: [[0, 0], [.4, 55, 'out'], [.55, 0, 'snap'], [1, 0, 'soft']],
  },
  foreR: { x: [[0, 0], [.4, -34, 'out'], [.55, -6], [1, 0, 'soft']] },
  head: { y: [[0, 0], [.4, 12], [1, 0, 'soft']] },
};

// shared curves for cast_raise — the F4 family basic: staff arm rises high,
// off arm sweeps up, spine arches back then pushes through at the release.
// wizard plays it slow and grand, frost plays the SAME curves sharp and
// fast — the spec's reversed rhythm is timing data, not new curves.
const CAST_BONES = {
  spine: { x: [[0, 0], [.4, -8, 'out'], [.55, 10, 'snap'], [1, 0, 'soft']] },
  armR: { x: [[0, 0], [.4, -120, 'out'], [.55, -40, 'snap'], [1, 0, 'soft']] },
  foreR: { x: [[0, 0], [.4, -24, 'out'], [.55, -8], [1, 0, 'soft']] },
  armL: {
    x: [[0, 0], [.4, -40, 'out'], [.55, -14, 'snap'], [1, 0, 'soft']],
    z: [[0, 0], [.4, 20], [1, 0, 'soft']],
  },
  head: { x: [[0, 0], [.4, -6], [.55, 4], [1, 0, 'soft']] },
};

export const SKILLS = {
  // knight — the cleanest, fastest slash_h in the family (spec timings verbatim)
  knight_slash: {
    id: 'knight_slash', family: 'melee_heavy', role: 'basic',
    windup: .28, strikeAt: .34, recover: .42, hitStop: .045, fxSlot: 'slash_arc',
    bones: SLASH_BONES,
  },
  // knight signature — the pierce: he is the only one who ADVANCES as he strikes
  knight_pierce: {
    id: 'knight_pierce', family: 'melee_heavy', role: 'signature',
    windup: .30, strikeAt: .38, recover: .50, hitStop: .060, fxSlot: 'pierce_line',
    bones: {
      spine: {
        y: [[0, 0], [.35, 10, 'out'], [.5, -8, 'snap'], [1, 0, 'soft']],
        x: [[0, 0], [.35, 6, 'out'], [.5, 12, 'snap'], [1, 0, 'soft']],
      },
      armR: {
        x: [[0, 0], [.35, 28, 'out'], [.5, -96, 'snap'], [1, 0, 'soft']],
        z: [[0, 0], [.35, -10], [.5, -4], [1, 0, 'soft']],
      },
      foreR: { x: [[0, 0], [.35, 22, 'out'], [.5, -6, 'snap'], [1, 0, 'soft']] },
      armL: { x: [[0, 0], [.35, -20, 'out'], [.5, 24, 'snap'], [1, 0, 'soft']] },
      head: { x: [[0, 0], [.5, 6], [1, 0, 'soft']] },
    },
    rootDash: [[0, 0], [.38, 0, 'out'], [.55, .35, 'snap'], [.8, .35], [1, .3, 'soft']],
  },
  // bulwark basic — he hits with the SHIELD, not a weapon (spec timings verbatim)
  bulwark_bash: {
    id: 'bulwark_bash', family: 'melee_heavy', role: 'basic',
    windup: .40, strikeAt: .48, recover: .55, hitStop: .070, fxSlot: 'shield_bash',
    bones: {
      spine: {
        x: [[0, 0], [.4, -8, 'out'], [.52, 16, 'snap'], [1, 0, 'soft']],
        y: [[0, 0], [.4, 6], [.52, -5, 'snap'], [1, 0, 'soft']],
      },
      armL: {   // shield arm drives forward and stays up
        x: [[0, 0], [.4, 14, 'out'], [.52, -52, 'snap'], [1, 0, 'soft']],
        z: [[0, 0], [.52, 8], [1, 0, 'soft']],
      },
      armR: { x: [[0, 0], [.4, 16, 'out'], [.52, -8], [1, 0, 'soft']] },
      head: { x: [[0, 0], [.52, 8], [1, 0, 'soft']] },
    },
    rootDash: [[0, 0], [.42, 0, 'out'], [.56, .18, 'snap'], [.8, .18], [1, .15, 'soft']],
  },
  // bulwark's take on the shared slash — same shape, slower and heavier
  bulwark_slash: {
    id: 'bulwark_slash', family: 'melee_heavy', role: 'basic',
    windup: .38, strikeAt: .46, recover: .55, hitStop: .060, fxSlot: 'slash_arc',
    bones: SLASH_BONES,
  },
  // giant basic — slam_over: the slowest windup and the heaviest hitStop in the game
  giant_slam: {
    id: 'giant_slam', family: 'melee_heavy', role: 'basic',
    windup: .60, strikeAt: .72, recover: .63, hitStop: .090, fxSlot: 'slam_ground',
    bones: {
      spine: {
        x: [[0, 0], [.45, -15, 'out'], [.58, 27, 'snap'], [1, 0, 'soft']],
        y: [[0, 0], [.45, -6], [.58, 6, 'snap'], [1, 0, 'soft']],
      },
      armR: {
        x: [[0, 0], [.45, -165, 'out'], [.58, 22, 'snap'], [1, 0, 'soft']],
        z: [[0, 0], [.45, -14], [.58, 4], [1, 0, 'soft']],
      },
      foreR: { x: [[0, 0], [.45, -20, 'out'], [.58, -8], [1, 0, 'soft']] },
      armL: { x: [[0, 0], [.45, -38, 'out'], [.58, 10, 'snap'], [1, 0, 'soft']] },
      head: { x: [[0, 0], [.45, -10], [.58, 14, 'snap'], [1, 0, 'soft']] },
    },
  },
  // giant's take on the shared slash — a bare-arm sweep, slowest in the family
  giant_slash: {
    id: 'giant_slash', family: 'melee_heavy', role: 'basic',
    windup: .50, strikeAt: .62, recover: .60, hitStop: .070, fxSlot: 'slash_arc',
    bones: SLASH_BONES,
  },

  // ================= F2 — melee_agile (batch 2) =================
  // goblin stab — the shared stab_quick shape at goblin timing: almost no
  // windup at all, speed IS the character (spec timings verbatim). jitter
  // staggers each goblin of the trio individually (spec's swarm offsets).
  goblin_stab: {
    id: 'goblin_stab', family: 'melee_agile', role: 'basic',
    windup: .12, strikeAt: .16, recover: .24, hitStop: .020, fxSlot: 'stab_quick', jitter: .09,
    bones: STAB_BONES,
  },
  // goblin signature — the swarm jab: both arms stab in alternation, and the
  // trio's succession emerges from per-entity jitter + spawn offsets (there is
  // no trio coordinator in the game; the spec's wave is an emergent rhythm).
  goblin_swarm: {
    id: 'goblin_swarm', family: 'melee_agile', role: 'signature',
    windup: .14, strikeAt: .18, recover: .26, hitStop: .020, fxSlot: 'stab_quick', jitter: .09,
    bones: {
      spine: {
        y: [[0, 0], [.3, -8, 'out'], [.5, 8, 'snap'], [1, 0, 'soft']],
        x: [[0, 0], [.3, 4], [.5, 11, 'snap'], [1, 0, 'soft']],
      },
      armR: { x: [[0, 0], [.3, 24, 'out'], [.45, -88, 'snap'], [.62, 10], [1, 0, 'soft']] },
      armL: { x: [[0, 0], [.3, -10], [.45, 18, 'out'], [.62, -80, 'snap'], [1, 0, 'soft']] },
      foreR: { x: [[0, 0], [.45, -4], [1, 0, 'soft']] },
      foreL: { x: [[0, 0], [.62, -4], [1, 0, 'soft']] },
      head: { x: [[0, 0], [.5, 6], [1, 0, 'soft']] },
    },
  },
  // reaper basic — the X: the game's only double-strike basic. strikes at
  // .24/.36 with dmgMuls .5/.5: the spec's .6+.6 would raise his per-attack
  // total from 70 to 84 (+20%) — a balance change, not an animation one — so
  // the shape is the spec's and the total stays exactly the legacy number.
  reaper_x: {
    id: 'reaper_x', family: 'melee_agile', role: 'basic',
    windup: .20, strikeAt: .24, strikes: [.24, .36], dmgMuls: [.5, .5], recover: .34, hitStop: .030, fxSlot: 'reaper_x',
    bones: {
      spine: {
        y: [[0, 0], [.25, -22, 'out'], [.36, 16, 'snap'], [.5, -14, 'snap'], [1, 0, 'soft']],
        x: [[0, 0], [.36, 8, 'snap'], [.55, 10, 'snap'], [1, 0, 'soft']],
      },
      armR: {
        z: [[0, 0], [.25, -70, 'out'], [.36, 20, 'snap'], [.44, -64, 'snap'], [.55, 16, 'snap'], [1, 0, 'soft']],
        x: [[0, 0], [.25, -14], [.36, 26, 'snap'], [.44, -10], [.55, 22, 'snap'], [1, 0, 'soft']],
      },
      foreR: { x: [[0, 0], [.36, -30, 'snap'], [.55, -24, 'snap'], [1, 0, 'soft']] },
      armL: { z: [[0, 0], [.25, 18], [.5, -12, 'snap'], [1, 0, 'soft']] },
      head: { y: [[0, 0], [.36, 8], [.55, -6], [1, 0, 'soft']] },
    },
  },
  // reaper signature (every 3rd) — the harvest: a full 360° scythe spin.
  // the spine track ends at 360°, which IS rest (the test checks rest mod 360).
  reaper_harvest: {
    id: 'reaper_harvest', family: 'melee_agile', role: 'signature',
    windup: .32, strikeAt: .40, recover: .48, hitStop: .060, fxSlot: 'harvest_spin',
    bones: {
      spine: {
        y: [[0, 0], [.35, -40, 'out'], [.5, 170, 'snap'], [.75, 300, 'snap'], [1, 360, 'soft']],
        x: [[0, 0], [.35, 8], [.6, 12], [1, 0, 'soft']],
      },
      armR: { z: [[0, 0], [.35, -95, 'out'], [.75, -95], [1, 0, 'soft']] },
      armL: { z: [[0, 0], [.35, 80, 'out'], [.75, 80], [1, 0, 'soft']] },
      foreR: { x: [[0, 0], [.35, -10], [1, 0, 'soft']] },
    },
  },
  // bomber basic — the lob: a two-arm overhead toss (spec's bomber_lob).
  // NOTE: the spec's bomber_final (self-destruct) does NOT exist in the code —
  // the bomber survives his 360-dmg hits on a 0.6s cd — so it is deliberately
  // not implemented here: making him die on attack would be a balance change.
  // his run-up character already lives in LOCO (pitched-forward run).
  bomber_lob: {
    id: 'bomber_lob', family: 'melee_agile', role: 'basic',
    windup: .18, strikeAt: .24, recover: .22, hitStop: 0, fxSlot: 'bomb_lob',
    bones: {
      spine: { x: [[0, 0], [.35, -12, 'out'], [.52, 16, 'snap'], [1, 0, 'soft']] },
      armR: {
        x: [[0, 0], [.35, -150, 'out'], [.52, 30, 'snap'], [1, 0, 'soft']],
        z: [[0, 0], [.35, -10], [1, 0, 'soft']],
      },
      foreR: { x: [[0, 0], [.35, -30, 'out'], [.52, -6], [1, 0, 'soft']] },
      armL: {
        x: [[0, 0], [.35, -140, 'out'], [.52, 26, 'snap'], [1, 0, 'soft']],
        z: [[0, 0], [.35, 12], [1, 0, 'soft']],
      },
      foreL: { x: [[0, 0], [.35, -28, 'out'], [.52, -6], [1, 0, 'soft']] },
      head: { x: [[0, 0], [.35, -8], [.52, 8, 'snap'], [1, 0, 'soft']] },
    },
    rootDash: [[0, 0], [.4, 0], [.55, .12, 'snap'], [1, .08, 'soft']],
  },
  // lancer — unassigned in the spec's family table; the design bible puts him
  // in F2 (speed 2.5 + charge), so he is authored here on the stab shape.
  lancer_jab: {
    id: 'lancer_jab', family: 'melee_agile', role: 'basic',
    windup: .20, strikeAt: .26, recover: .32, hitStop: .030, fxSlot: 'spear_jab',
    bones: STAB_BONES,
  },
  // lancer signature — the charge lunge: a half-metre spear dash. his charge
  // damage modifier is snapshotted in attack() exactly as legacy.
  lancer_lunge: {
    id: 'lancer_lunge', family: 'melee_agile', role: 'signature',
    windup: .26, strikeAt: .34, recover: .40, hitStop: .040, fxSlot: 'charge_line',
    bones: {
      spine: {
        y: [[0, 0], [.35, 8, 'out'], [.5, -6, 'snap'], [1, 0, 'soft']],
        x: [[0, 0], [.35, 8, 'out'], [.5, 15, 'snap'], [1, 0, 'soft']],
      },
      armR: {
        x: [[0, 0], [.35, 26, 'out'], [.5, -98, 'snap'], [1, 0, 'soft']],
        z: [[0, 0], [.35, -20], [.5, -16], [1, 0, 'soft']],
      },
      foreR: { x: [[0, 0], [.35, 20, 'out'], [.5, -4, 'snap'], [1, 0, 'soft']] },
      armL: { x: [[0, 0], [.35, -18, 'out'], [.5, 22, 'snap'], [1, 0, 'soft']] },
      head: { x: [[0, 0], [.5, 6], [1, 0, 'soft']] },
    },
    rootDash: [[0, 0], [.4, 0, 'out'], [.55, .5, 'snap'], [.8, .5], [1, .44, 'soft']],
  },

  // ================= F3 — ranged_bow (batch 2) =================
  // the shared draw_shot: bow arm (L) holds forward, draw arm (R) pulls back,
  // spine twists into the draw and untwists at the release (= strikeAt; there
  // are no projectile entities in the game, so damage lands at strikeAt
  // through the normal resolveHit path, exactly as legacy timing lands it).
  archer_shot: {
    id: 'archer_shot', family: 'ranged_bow', role: 'basic',
    windup: .30, strikeAt: .34, recover: .26, hitStop: 0, fxSlot: 'arrow_release', jitter: .07,
    bones: DRAW_BONES,
  },
  // archer signature (every 4th) — the volley: bow raised skyward, release
  // arcs high. a motion variant only: damage still lands on the one target
  // through resolveHit (the game has no area-projectile system to arc into).
  archer_volley: {
    id: 'archer_volley', family: 'ranged_bow', role: 'signature',
    windup: .38, strikeAt: .46, recover: .34, hitStop: 0, fxSlot: 'arrow_volley',
    bones: {
      spine: {
        x: [[0, 0], [.4, -12, 'out'], [.55, 6, 'snap'], [1, 0, 'soft']],
        y: [[0, 0], [.4, 14, 'out'], [.55, -4, 'snap'], [1, 0, 'soft']],
      },
      armL: { x: [[0, 0], [.35, -112, 'out'], [.55, -104], [1, 0, 'soft']] },
      armR: {
        x: [[0, 0], [.4, -34, 'out'], [.55, 8, 'snap'], [1, 0, 'soft']],
        z: [[0, 0], [.4, 50, 'out'], [.55, 0, 'snap'], [1, 0, 'soft']],
      },
      head: { x: [[0, 0], [.4, -14], [.55, 2], [1, 0, 'soft']] },
    },
  },
  // shadow basic — his take on draw_shot: almost no windup, and ALL of the
  // signature lives in the recover: 1.10s spent sinking into fade (fade: true
  // drives the material fade in main.js across the recover phase).
  shadow_shot: {
    id: 'shadow_shot', family: 'ranged_bow', role: 'basic',
    windup: .10, strikeAt: .14, recover: 1.10, hitStop: 0, fxSlot: 'shadow_shot', fade: true,
    bones: {
      armR: { x: [[0, 0], [.08, -12], [.14, -64, 'snap'], [.3, -20], [1, 0, 'soft']] },
      spine: { y: [[0, 0], [.14, 6, 'snap'], [1, 0, 'soft']] },
    },
  },
  // shadow signature — the ambush shot: rotation puts it FIRST, which is
  // exactly the attack on which attack() consumes C.ambush (x1.7) — an
  // earlier strike (.10) and a bigger raise, same long fading recover.
  shadow_ambush: {
    id: 'shadow_ambush', family: 'ranged_bow', role: 'signature',
    windup: .08, strikeAt: .10, recover: 1.10, hitStop: 0, fxSlot: 'shadow_ambush', fade: true,
    bones: {
      armR: { x: [[0, 0], [.06, -14], [.12, -78, 'snap'], [.3, -22], [1, 0, 'soft']] },
      spine: { y: [[0, 0], [.12, 8, 'snap'], [1, 0, 'soft']] },
    },
  },

  // ================= F4 — caster (batch 2) =================
  // one rig, one shared cast_raise shape, three rhythms: wizard slow and
  // grand, frost on the SAME bones at a sharp tempo, mender soft and round
  // (his own circular variant). the element stays a data layer: the skills
  // below carry no element field at all — colour/particles/sound ride the
  // existing fxSlot + HIT_SFX element dispatch, never the motion.
  wizard_blast: {
    id: 'wizard_blast', family: 'caster', role: 'basic',
    windup: .45, strikeAt: .52, recover: .48, hitStop: .040, fxSlot: 'cast_blast',
    bones: CAST_BONES,
  },
  // wizard signature (every 3rd) — the meteor call: a higher raise and a
  // full staff circle before the push. motion variant: his CARDS splash
  // (1.9) already rides resolveHit unchanged — nothing falls from the sky
  // yet because the game has no falling-projectile entity; the raise sells it.
  wizard_meteor: {
    id: 'wizard_meteor', family: 'caster', role: 'signature',
    windup: .52, strikeAt: .60, recover: .55, hitStop: .050, fxSlot: 'cast_meteor',
    bones: {
      spine: { x: [[0, 0], [.35, -12, 'out'], [.58, 12, 'snap'], [1, 0, 'soft']] },
      armR: {
        x: [[0, 0], [.35, -150, 'out'], [.48, -150], [.58, -46, 'snap'], [1, 0, 'soft']],
        z: [[0, 0], [.35, -30], [.48, 25, 'snap'], [.58, 0], [1, 0, 'soft']],
      },
      foreR: { x: [[0, 0], [.35, -26, 'out'], [.58, -8], [1, 0, 'soft']] },
      armL: { x: [[0, 0], [.35, -60, 'out'], [.58, -18, 'snap'], [1, 0, 'soft']] },
      head: { x: [[0, 0], [.35, -10], [.58, 6], [1, 0, 'soft']] },
    },
  },
  frost_shard: {
    id: 'frost_shard', family: 'caster', role: 'basic',
    windup: .28, strikeAt: .34, recover: .34, hitStop: .015, fxSlot: 'cast_shard',
    bones: CAST_BONES,
  },
  // frost signature (every 3rd) — the nova slam: staff driven DOWN into the
  // ground instead of pushed at a target; the family's only self-centred
  // motion. damage still resolves on her target via resolveHit (her CARDS
  // splash 1.4 + slowHit ride it unchanged).
  frost_nova: {
    id: 'frost_nova', family: 'caster', role: 'signature',
    windup: .32, strikeAt: .40, recover: .42, hitStop: .020, fxSlot: 'frost_nova',
    bones: {
      spine: { x: [[0, 0], [.35, -6], [.52, 20, 'snap'], [1, 0, 'soft']] },
      armR: { x: [[0, 0], [.35, -100, 'out'], [.52, 55, 'snap'], [1, 0, 'soft']] },
      foreR: { x: [[0, 0], [.35, -20, 'out'], [.52, -4], [1, 0, 'soft']] },
      armL: { x: [[0, 0], [.35, -50, 'out'], [.52, 10, 'snap'], [1, 0, 'soft']] },
      head: { x: [[0, 0], [.52, 10], [1, 0, 'soft']] },
    },
  },
  // mender basic — the wave: a soft two-arm circular raise, all 'soft'
  // easings (the family's only all-soft skill). his heal is NOT this attack:
  // the code's heal is a continuous aura in stepUnit and stays untouched;
  // this motion carries his foe-facing attack (dmg 30) exactly as legacy.
  mender_wave: {
    id: 'mender_wave', family: 'caster', role: 'basic',
    windup: .32, strikeAt: .40, recover: .30, hitStop: 0, fxSlot: 'heal_wave',
    bones: {
      spine: { x: [[0, 0], [.45, -5, 'soft'], [.6, 6, 'soft'], [1, 0, 'soft']] },
      armR: {
        x: [[0, 0], [.45, -70, 'soft'], [.6, -50, 'soft'], [1, 0, 'soft']],
        z: [[0, 0], [.45, 25, 'soft'], [.6, 5], [1, 0, 'soft']],
      },
      armL: {
        x: [[0, 0], [.45, -66, 'soft'], [.6, -48, 'soft'], [1, 0, 'soft']],
        z: [[0, 0], [.45, -22, 'soft'], [1, 0, 'soft']],
      },
      head: { x: [[0, 0], [.45, -4], [1, 0, 'soft']] },
    },
  },
  // mender signature (every 3rd) — the grace bow: the game's only bow/kneel
  // silhouette, both arms raised wide in offering. (the spec's mender_renew
  // is a heal trigger, not an attack — his healing stays the aura above.)
  mender_grace: {
    id: 'mender_grace', family: 'caster', role: 'signature',
    windup: .38, strikeAt: .46, recover: .40, hitStop: 0, fxSlot: 'heal_grace',
    bones: {
      spine: { x: [[0, 0], [.4, 22, 'soft'], [.55, 26], [1, 0, 'soft']] },
      armR: {
        x: [[0, 0], [.4, -130, 'soft'], [.55, -120], [1, 0, 'soft']],
        z: [[0, 0], [.4, -25, 'soft'], [1, 0, 'soft']],
      },
      armL: {
        x: [[0, 0], [.4, -126, 'soft'], [.55, -116], [1, 0, 'soft']],
        z: [[0, 0], [.4, 25, 'soft'], [1, 0, 'soft']],
      },
      head: { x: [[0, 0], [.4, 14], [1, 0, 'soft']] },
    },
  },

  // ================= F5 — flyer (batch 2) =================
  // the Parrot rig exposes no alias bones, so the flyer family is authored
  // entirely on root tracks: rootY (vertical) + rootDash (forward). bones
  // stay empty on purpose — applyAtkPose resolves nothing and the root
  // tracks carry the whole performance over the parrot's flap clip.
  bird_zap: {
    id: 'bird_zap', family: 'flyer', role: 'basic',
    windup: .22, strikeAt: .28, recover: .30, hitStop: .020, fxSlot: 'bird_zap',
    bones: {},
    rootDash: [[0, 0], [.45, 0], [.58, .1, 'snap'], [1, .04, 'soft']],
    rootY: [[0, 0], [.4, .16, 'out'], [.55, -.05, 'snap'], [1, 0, 'soft']],
  },
  // bird signature (every 4th) — the dive: climb, then the body itself
  // travels to the target and back. rootDash is NORMALISED (dashToTarget):
  // 1.0 = exactly the target's distance at attack start; the strike lands
  // at t01 .5, the moment the dash peaks. rootY drops him from hover
  // (~2.2) to strike height and returns him by t=1.
  bird_dive: {
    id: 'bird_dive', family: 'flyer', role: 'signature',
    windup: .30, strikeAt: .55, recover: .55, hitStop: .030, fxSlot: 'bird_dive', dashToTarget: true,
    bones: {},
    rootDash: [[0, 0], [.25, 0, 'out'], [.5, 1, 'snap'], [.65, 1], [1, 0, 'soft']],
    rootY: [[0, 0], [.22, .3, 'out'], [.5, -1.45, 'snap'], [.65, -1.45], [1, 0, 'soft']],
  },
};

// per-type skill rotation. After batch 2 EVERY unit type is authored — the
// legacy instant attack (recoil only) remains reachable only for types with
// no row here, which among units is now none (towers/spells never come here).
export const TYPE_SKILLS = {
  knight: ['knight_slash', 'knight_slash', 'knight_pierce'],
  bulwark: ['bulwark_bash', 'bulwark_bash', 'bulwark_slash'],
  giant: ['giant_slam', 'giant_slam', 'giant_slash'],
  goblins: ['goblin_stab', 'goblin_stab', 'goblin_swarm'],
  reaper: ['reaper_x', 'reaper_x', 'reaper_harvest'],
  bomber: ['bomber_lob'],
  lancer: ['lancer_jab', 'lancer_jab', 'lancer_lunge'],
  archers: ['archer_shot', 'archer_shot', 'archer_shot', 'archer_volley'],
  shadow: ['shadow_ambush', 'shadow_shot', 'shadow_shot'],
  wizard: ['wizard_blast', 'wizard_blast', 'wizard_meteor'],
  frost: ['frost_shard', 'frost_shard', 'frost_nova'],
  mender: ['mender_wave', 'mender_wave', 'mender_grace'],
  thunderbird: ['bird_zap', 'bird_zap', 'bird_zap', 'bird_dive'],
};
export function skillFor(type, count) {
  const seq = TYPE_SKILLS[type];
  if (!seq) return null;
  return SKILLS[seq[count % seq.length]] || null;
}

// ---------- the scheduler (pure) ----------
// state: { skill, t, fired, strikes, total }. advance() returns 'strike' on
// EVERY step that crosses a strike frame, 'done' when the last strike plus
// recover have fully played out.
// Batch 2 extensions (data-only hooks, no redesign):
// - skill.strikes = [t1, t2, ...] authorises a multi-strike skill (reaper's X);
//   absent, it defaults to [skill.strikeAt]. skill.dmgMuls[i] is the damage
//   fraction of strike i (their sum must stay 1 — zero balance change).
// - skill.jitter: the caller passes a random delay in [0, jitter] as
//   newAtkState's second argument; the whole state clock (pose AND strikes)
//   starts at -delay, so a goblin trio / archer pair staggers organically
//   instead of striking in mechanical sync, with no visual/damage mismatch.
export function newAtkState(skill, delay = 0) {
  const strikes = skill.strikes || [skill.strikeAt];
  return { skill, t: -(delay || 0), fired: 0, struck: false, strikes, total: strikes[strikes.length - 1] + skill.recover, done: false };
}
export function advanceAtk(st, dt) {
  if (!st || st.done) return null;
  const prev = st.t;
  st.t += dt;
  const next = st.strikes[st.fired];
  if (next !== undefined && prev < next && st.t >= next) { st.fired++; st.struck = true; return 'strike'; }
  if (st.t >= st.total) { st.done = true; return 'done'; }
  return null;
}
// normalised pose time for the bone curves (0 at attack start, 1 at total)
export const atkT01 = st => Math.max(0, Math.min(1, st.t / st.total));
