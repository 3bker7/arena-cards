p = 'src/main.js'
s = open(p).read()

# 1. damage numbers belong to a match, not to the opening screen
if 'if (!started) return;' not in s.split('function dmgNumber')[1][:400]:
    s = s.replace("""function dmgNumber(x, y, z, amt) {
  if (DMG.length > 36)""", """function dmgNumber(x, y, z, amt) {
  if (!started) return;   // no damage numbers floating over the opening screen
  if (DMG.length > 36)""", 1)

# clear them on reset
s = s.replace("""  reset() {
    for (const e of ents)""", """  reset() {
    for (const d of DMG) { if (d.el.parentNode) d.el.parentNode.removeChild(d.el); }
    DMG.length = 0;
    for (const e of ents)""", 1)

# 2. lighter field at the low quality steps: the trees are the triangle bulk
s = s.replace("{ dpr: 1.5,  shadow: Q.has('lowshadow') ? 1024 : 2048, shadows: true,  tree: 1, cover: 1, smoke: 1, label: 'full' },",
              "{ dpr: 1.5,  shadow: Q.has('lowshadow') ? 1024 : 2048, shadows: true,  tree: 1, cover: 1, smoke: 1, budget: 900000, label: 'full' },", 1)
s = s.replace("{ dpr: 1,    shadow: 1024, shadows: false, tree: 1, cover: 1, smoke: 1, label: 'pixel 1.0' },",
              "{ dpr: 1,    shadow: 1024, shadows: false, tree: .85, cover: .8, smoke: 1, budget: 520000, label: 'pixel 1.0' },", 1)
open(p, 'w').write(s)
print('dmg gated', 'if (!started) return;   // no damage numbers' in s, 'budget', s.count('budget:'))
