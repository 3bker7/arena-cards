p = 'src/units.js'
s = open(p).read()

# value structure: lighter, cleaner plates with a darker under-layer so each piece separates
s = s.replace("const steel = new THREE.MeshStandardMaterial({ color: 0xc9d3e2, metalness: .82, roughness: .34, map: DET.plate });",
              "const steel = new THREE.MeshStandardMaterial({ color: 0xe6edf8, metalness: .55, roughness: .28, map: DET.plate });")
s = s.replace("const steelDark = new THREE.MeshStandardMaterial({ color: 0x8d97a8, metalness: .78, roughness: .46, map: DET.plate });",
              "const steelDark = new THREE.MeshStandardMaterial({ color: 0x5b6478, metalness: .62, roughness: .5, map: DET.plate });")
s = s.replace("const mail = new THREE.MeshStandardMaterial({ color: 0x6b6f78, metalness: .7, roughness: .62, map: DET.scale });",
              "const mail = new THREE.MeshStandardMaterial({ color: 0x3d434f, metalness: .55, roughness: .7, map: DET.scale });")
s = s.replace("const cloth = new THREE.MeshStandardMaterial({ color: 0x8d2b32, roughness: .95, map: DET.cloth, side: THREE.DoubleSide });",
              "const cloth = new THREE.MeshStandardMaterial({ color: 0xb2353c, roughness: .9, map: DET.cloth, side: THREE.DoubleSide });")

# a dark inverted hull around each merged piece group: reads as a rim at play distance and
# separates the armour from the ground, which is what the muddy blue mass was missing
old = """    const mesh = new THREE.Mesh(merged, mat);
    mesh.castShadow = true; mesh.userData.dress = true;
    bones[bone].add(mesh);"""
new = """    const mesh = new THREE.Mesh(merged, mat);
    mesh.castShadow = true; mesh.userData.dress = true;
    const rim = new THREE.Mesh(merged, RIM_MAT);
    rim.scale.multiplyScalar(1.035); rim.userData.dress = true;
    mesh.add(rim);
    bones[bone].add(mesh);"""
assert old in s
s = s.replace(old, new, 1)
s = s.replace("function dressKnight(model) {", "const RIM_MAT = new THREE.MeshBasicMaterial({ color: 0x0a0e16, side: THREE.BackSide });\nfunction dressKnight(model) {", 1)
open(p, 'w').write(s)
print('value fix in', s.count('RIM_MAT'))
