import re
p = 'src/main.js'
s = open(p).read()
if 'spawnWave' not in s:
    anchor = "function step(dt) {"
    wave = """
let waveT = 4;
const WAVE_POOL = ['goblins', 'archers', 'lancer', 'bomber', 'knight', 'bulwark', 'reaper', 'giant'];
function spawnWave() {
  const lanes = [-13, 0, 13];
  for (const tm of [0, 1]) {
    const lane = lanes[Math.floor(Math.random() * 3)] + (Math.random() - .5) * 4;
    const kind = WAVE_POOL[Math.floor(Math.random() * WAVE_POOL.length)];
    const n = 2 + Math.floor(Math.random() * 2);
    const z0 = tm === 0 ? 15 : -15;
    for (let i = 0; i < n; i++) spawnUnit(kind, tm, lane + (i - 1) * 2.4, z0 + (i % 2) * 1.8, i * .14);
  }
}
"""
    s = s.replace(anchor, wave + anchor, 1)

    old = """  mana[0] = Math.min(10, mana[0] + dt * .36 * SURGE);
  mana[1] = Math.min(10, mana[1] + dt * .36 * LV[LEVEL].mana * SURGE);"""
    new = """  mana[0] = Math.min(10, mana[0] + dt * MANA_RATE * SURGE);
  mana[1] = Math.min(10, mana[1] + dt * MANA_RATE * LV[LEVEL].mana * SURGE);
  waveT -= dt;
  if (waveT <= 0) { waveT = (Q.has('waves') ? 5 : 7) + Math.random() * 4; spawnWave(); }"""
    assert old in s
    s = s.replace(old, new, 1)

    s = s.replace("const CAPX = 23 * XK, CAPZ = 13 * SPACING;",
                  "const CAPX = 23 * XK, CAPZ = 13 * SPACING;\nconst MANA_RATE = +(Q.get('mana') || .62);   // was .36/s: cards should come constantly, not once in a while", 1)
    s = s.replace("const cap = (ph === 0 ? 2 : ph === 1 ? 4 : 6) + lv.cap + (fin ? (LEVEL === 1 ? 2 : 5) : 0);",
                  "const cap = (ph === 0 ? 3 : ph === 1 ? 5 : 7) + lv.cap + (fin ? (LEVEL === 1 ? 2 : 5) : 0);", 1)
    s = s.replace("(ph === 0 ? 6.4 + Math.random() * 2.6 : ph === 1 ? 3.4 + Math.random() * 1.8 : 1.8 + Math.random() * 1.2) * lv.think",
                  "(ph === 0 ? 4.2 + Math.random() * 1.8 : ph === 1 ? 2.2 + Math.random() * 1.2 : 1.2 + Math.random() * .8) * lv.think", 1)
    open(p, 'w').write(s)
print('density', s.count('MANA_RATE'), s.count('spawnWave'))
