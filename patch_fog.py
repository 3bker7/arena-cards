p = 'src/fog.js'
s = open(p).read()

old = """    setDetail(k) {
      detail = k >= 1 ? 1 : .5;
      // the smoke's layers are the concealment, so a low quality step never takes one off.
      // the only thing it lowers is the internal resolution of the vision veil and how often
      // that veil is rebuilt.
      maskEvery = detail >= 1 ? 100 : 240;
      for (let i = 0; i < group.children.length; i++) group.children[i].visible = true;
    },"""
new = """    setDetail(k) {
      detail = k >= 1 ? 1 : .5;
      // a low quality step now thins the smoke as well. the smoke is full-screen overlapping
      // translucent puffs, so on a phone it is fill rate, not triangles: fewer billboards is
      // the cheapest frame time in the whole scene. the sheets stay, the plume shrinks, and
      // the veil is rebuilt less often at half resolution.
      maskEvery = detail >= 1 ? 100 : 240;
      const keep = Math.max(.45, Math.min(1, k));
      puffMesh.count = Math.max(1, Math.round(PN * keep));
      plumeMesh.count = Math.max(1, Math.round(PL_N * keep));
      for (let i = 0; i < group.children.length; i++) group.children[i].visible = true;
    },
    layers() { return { puffs: puffMesh.count, plumes: plumeMesh.count, sheets: group.children.length }; },"""
assert old in s
s = s.replace(old, new, 1)
open(p, 'w').write(s)

p2 = 'src/main.js'
m = open(p2).read()
if 'fog.layers' not in m:
    m = m.replace("  unitPx() {", "  fogLayers() { return fog.layers ? fog.layers() : null; },\n  unitPx() {", 1)
    open(p2, 'w').write(m)
print('fog thinning wired')
