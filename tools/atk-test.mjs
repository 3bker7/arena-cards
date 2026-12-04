// Headless check for the attack scheduler (src/attacks.js), anim batches 1+2.
// Run: node tools/atk-test.mjs
// It exercises the SAME pure state machine main.js drives in stepUnit, at a
// fixed 30 fps step, and checks: (1) every strike event fires inside the frame
// that crosses its scheduled time — never before it (including multi-strike
// skills and jitter-delayed states); (2) every authored skill obeys the spec
// guard lastStrike+recover <= the card's real cd (cd/kind parsed from
// units.js); (3) EVERY unit type in CARDS is authored (no legacy fallback
// left among units); (4) dmgMuls fractions sum to 1 (zero balance change);
// (5) the locomotion timeScale table produces the calibrated values.
import { SKILLS, TYPE_SKILLS, skillFor, newAtkState, advanceAtk, atkT01, sampleKeys, walkTimeScale } from '../src/attacks.js';
import { readFileSync } from 'node:fs';

const src = readFileSync(new URL('../src/units.js', import.meta.url), 'utf8');
const cdOf = {}, kindOf = {};
for (const m of src.matchAll(/(\w+):\s*\{[^}]*?cd:\s*([\d.]+)/g)) cdOf[m[1]] = parseFloat(m[2]);
for (const m of src.matchAll(/(\w+):\s*\{[^}]*?kind:\s*'(\w+)'/g)) kindOf[m[1]] = m[2];

let fail = 0;
const ok = (cond, msg) => { console.log((cond ? 'PASS' : 'FAIL') + '  ' + msg); if (!cond) fail++; };
const DT = 1 / 30;
const restAt1 = v => { const m = ((v % 360) + 360) % 360; return Math.abs(m) < 1e-9 || Math.abs(m - 360) < 1e-9; };

// run one skill state to completion, collecting strike times
function runSkill(skill, delay = 0) {
  const st = newAtkState(skill, delay);
  let t = 0; const strikes = []; let doneT = null;
  for (let i = 0; i < 400 && doneT === null; i++) {
    const ev = advanceAtk(st, DT);
    t += DT;
    if (ev === 'strike') strikes.push(t);
    if (ev === 'done') doneT = t;
  }
  return { st, strikes, doneT };
}

for (const [type, seq] of Object.entries(TYPE_SKILLS)) {
  for (let n = 0; n < seq.length; n++) {
    const skill = skillFor(type, n);
    const sched = skill.strikes || [skill.strikeAt];
    const { strikes, doneT } = runSkill(skill);
    ok(strikes.length === sched.length, `${skill.id}: ${strikes.length} strike event(s) for ${sched.length} scheduled`);
    sched.forEach((sAt, i) => {
      const got = strikes[i];
      ok(got !== undefined && got >= sAt - 1e-9 && got < sAt + DT + 1e-9,
        `${skill.id}: strike ${i + 1} at ${got && got.toFixed(3)}s, scheduled ${sAt}s (within 1 frame, never early)`);
    });
    const total = sched[sched.length - 1] + skill.recover;
    ok(total <= cdOf[type] + 1e-9, `${skill.id}: lastStrike+recover ${total.toFixed(2)}s <= ${type} cd ${cdOf[type]}s`);
    ok(doneT !== null && Math.abs(doneT - total) < DT + 1e-9, `${skill.id}: motion ends at ${doneT && doneT.toFixed(3)}s`);
    ok(skill.windup <= sched[0] + 1e-9, `${skill.id}: windup ${skill.windup}s <= first strike ${sched[0]}s`);
    ok(sched.every((v, i) => i === 0 || v > sched[i - 1]), `${skill.id}: strike times strictly ascending`);
    ok(skill.hitStop <= .09, `${skill.id}: hitStop ${skill.hitStop * 1000}ms <= 90ms cap`);
    if (skill.dmgMuls) {
      ok(skill.dmgMuls.length === sched.length, `${skill.id}: one dmgMul per strike`);
      const sum = skill.dmgMuls.reduce((a, b) => a + b, 0);
      ok(Math.abs(sum - 1) < 1e-9, `${skill.id}: dmgMuls sum to ${sum} (per-attack total = legacy damage)`);
    }
    // every bone track starts at its first key and rests at 0 (mod 360 for
    // spin tracks like reaper_harvest) at t=1, so poses never snap or stick
    for (const [bone, tracks] of Object.entries(skill.bones || {}))
      for (const [axis, keys] of Object.entries(tracks))
        ok(sampleKeys(keys, 0) === keys[0][1] && restAt1(sampleKeys(keys, 1)),
          `${skill.id}.${bone}.${axis}: track rests at 0 (mod 360) at t=1`);
    if (skill.rootDash) {
      ok(Math.abs(sampleKeys(skill.rootDash, 0)) < 1e-9, `${skill.id}.rootDash: starts at 0`);
      if (skill.dashToTarget) {
        // normalised dive profile: peaks at exactly 1 at the strike's t01
        // and returns to 0, so the bird ends the dive where it started
        const tStrike = skill.strikeAt / (sched[sched.length - 1] + skill.recover);
        ok(Math.abs(sampleKeys(skill.rootDash, tStrike) - 1) < 1e-9, `${skill.id}.rootDash: peaks at 1.0 at the strike frame (t01 ${tStrike.toFixed(2)})`);
        ok(Math.abs(sampleKeys(skill.rootDash, 1)) < 1e-9, `${skill.id}.rootDash: returns to 0 at t=1`);
      }
    }
    if (skill.rootY) {
      ok(Math.abs(sampleKeys(skill.rootY, 0)) < 1e-9 && Math.abs(sampleKeys(skill.rootY, 1)) < 1e-9,
        `${skill.id}.rootY: starts and ends at hover (0)`);
    }
    if (skill.jitter) {
      // a delayed state must strike late by exactly its delay — pose and
      // damage shift together, never one without the other
      const d = runSkill(skill, skill.jitter);
      ok(d.strikes.length === sched.length && d.strikes[0] >= sched[0] + skill.jitter - 1e-9 && d.strikes[0] < sched[0] + skill.jitter + DT + 1e-9,
        `${skill.id}: jitter delay ${skill.jitter}s shifts strike 1 to ${d.strikes[0] && d.strikes[0].toFixed(3)}s`);
      ok(Math.abs(atkT01(newAtkState(skill, skill.jitter))) < 1e-9, `${skill.id}: pose clock clamps to 0 during the jitter delay`);
    }
  }
}
// coverage: every unit card in CARDS is authored; spells are not skills
const unitTypes = Object.keys(kindOf).filter(k => kindOf[k] === 'unit');
ok(unitTypes.length >= 13, `parsed ${unitTypes.length} unit types from CARDS`);
for (const t of unitTypes) {
  ok(!!TYPE_SKILLS[t], `${t}: has a TYPE_SKILLS rotation`);
  for (let n = 0; n < 8; n++) ok(skillFor(t, n) !== null, `${t}: skillFor(${n}) authored (${skillFor(t, n) && skillFor(t, n).id})`);
}
ok(skillFor('fireball', 0) === null && skillFor('zap', 0) === null, 'spell cards fall back (null) — they are not unit skills');
// skill rotation spot checks (batch 1 + batch 2 signatures land where designed)
ok(skillFor('knight', 0).id === 'knight_slash' && skillFor('knight', 2).id === 'knight_pierce' && skillFor('knight', 3).id === 'knight_slash', 'knight rotation slash,slash,pierce');
ok(skillFor('reaper', 2).id === 'reaper_harvest' && skillFor('reaper', 3).id === 'reaper_x', 'reaper rotation x,x,harvest');
ok(skillFor('shadow', 0).id === 'shadow_ambush' && skillFor('shadow', 1).id === 'shadow_shot', 'shadow rotation ambush first (matches ambush consumption), then shot');
ok(skillFor('thunderbird', 3).id === 'bird_dive' && skillFor('thunderbird', 4).id === 'bird_zap', 'thunderbird rotation zap x3, dive');
ok(skillFor('archers', 3).id === 'archer_volley', 'archer volley every 4th');
// locomotion calibration (stride ~1.5 world/s at scale 1, measured from the GLB)
const approx = (a, b) => Math.abs(a - b) < .02;
ok(approx(walkTimeScale('knight', { speed: 2.2, scale: 1 }), 2.2 / 1.5), 'knight walk timeScale = 1.47');
ok(approx(walkTimeScale('giant', { speed: 1.3, scale: 1.7 }), 1.3 / (1.5 * 1.7)), 'giant walk timeScale = 0.51 (long scaled stride, slow steps)');
ok(approx(walkTimeScale('bulwark', { speed: 1.2, scale: 1.3 }), 1.2 / (1.5 * 1.3)), 'bulwark walk timeScale = 0.62');
console.log(fail ? `\n${fail} FAILURES` : '\nALL PASS');
process.exit(fail ? 1 : 0);
