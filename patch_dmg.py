import io
# 1. damage numbers: off by default, small, short-lived, with a visible toggle in the top bar
p = 'src/main.js'
s = open(p).read()

if 'showDmg' not in s:
    s = s.replace("""const DMG = [];
function dmgNumber(x, y, z, amt) {
  if (!started) return;   // no damage numbers floating over the opening screen""",
"""const DMG = [];
// damage numbers are off by default: the fight and the strike are the point, the numbers are a
// diagnostic. the toggle in the top bar turns them on, and the setting survives a reload.
let showDmg = false;
try { showDmg = localStorage.getItem('arena.dmg') === '1'; } catch (e) { /* private mode */ }
function dmgNumber(x, y, z, amt) {
  if (!started || !showDmg) return;""", 1)
    s = s.replace("""  el.style.cssText = 'position:absolute;font:800 16px/1 system-ui,-apple-system,sans-serif;color:#fff0c4;text-shadow:0 2px 4px #000c,0 0 10px #ff8a2b;transform:translate(-50%,-50%)';""",
"""  el.style.cssText = 'position:absolute;font:700 12px/1 system-ui,-apple-system,sans-serif;color:#fff3d0;text-shadow:0 1px 2px #000b;transform:translate(-50%,-50%)';""", 1)
    s = s.replace("  DMG.push({ x, y, z, t: .8, el });", "  DMG.push({ x, y, z, t: .45, el });", 1)
    s = s.replace("    const p = new THREE.Vector3(d.x, d.y + (.8 - d.t) * 2.2, d.z).project(camera);",
                  "    const p = new THREE.Vector3(d.x, d.y + (.45 - d.t) * 3.0, d.z).project(camera);", 1)
    s = s.replace("    d.el.style.opacity = String(Math.min(1, d.t * 2.4));", "    d.el.style.opacity = String(Math.min(.9, d.t * 3.2));", 1)
    # wire the toggle
    s = s.replace("window.__quality = {", """(() => {
  const b = document.getElementById('dmgToggle');
  if (!b) return;
  const paint = () => { b.classList.toggle('on', showDmg); b.textContent = showDmg ? 'أرقام ✓' : 'أرقام'; };
  paint();
  b.addEventListener('click', e => { e.stopPropagation(); showDmg = !showDmg; try { localStorage.setItem('arena.dmg', showDmg ? '1' : '0'); } catch (err) {} paint(); });
})();
window.__quality = {""", 1)
    open(p, 'w').write(s)

# 2. the toggle button itself
p2 = 'index.html'
h = open(p2).read()
if 'dmgToggle' not in h:
    h = h.replace("""  <div class="pill" id="score"><span class="me">0</span><span style="opacity:.5">-</span><span class="foe">0</span></div>""",
"""  <div class="pill" id="score"><span class="me">0</span><span style="opacity:.5">-</span><span class="foe">0</span></div>
  <button class="pill" id="dmgToggle" style="pointer-events:auto;border:0;font:600 12px/1 system-ui;padding:6px 10px;border-radius:999px;background:#1b2130;color:#8b93a7">أرقام</button>""", 1)
    open(p2, 'w').write(h)
print('dmg toggle', 'showDmg' in open(p).read(), 'dmgToggle' in open(p2).read())
