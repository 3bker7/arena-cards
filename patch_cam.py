p = 'src/main.js'
s = open(p).read()

# camera shake must be an offset from the fitted camera, not an accumulating drift
if 'camBase' not in s:
    s = s.replace("let camShake = 0;", "let camShake = 0;\nlet camBase = null;   // the fitted camera position; shake is an offset from this, never a drift", 1)
    old = """function fitCamera() {
  fitCameraOnce();"""
    new = """function fitCamera() {
  fitCameraOnce();"""
    # store the base right after the whole fit settles
    s = s.replace("""  { const dd = camera.position.length(); scene.fog.near = dd + 60; scene.fog.far = dd + 260; }
}""", """  camBase = camera.position.clone();
  { const dd = camera.position.length(); scene.fog.near = dd + 60; scene.fog.far = dd + 260; }
}""", 1)
    old3 = """  if (camShake > 0) {
    camShake = Math.max(0, camShake - dt * 1.6);
    const a = camShake * camShake * 3.2;
    camera.position.x += (Math.random() - .5) * a;
    camera.position.y += (Math.random() - .5) * a * .6;
    camera.position.z += (Math.random() - .5) * a;
    camera.updateMatrixWorld();
  }"""
    new3 = """  if (camShake > 0 || camera.userData.shaking) {
    camShake = Math.max(0, camShake - dt * 1.6);
    const a = camShake * camShake * 3.2;
    if (camBase) {
      camera.position.copy(camBase);
      if (a > 0) {
        camera.position.x += (Math.random() - .5) * a;
        camera.position.y += (Math.random() - .5) * a * .6;
        camera.position.z += (Math.random() - .5) * a;
      }
      camera.updateMatrixWorld();
    }
    camera.userData.shaking = camShake > 0;
  }"""
    assert old3 in s
    s = s.replace(old3, new3, 1)
    open(p, 'w').write(s)
print('camBase', s.count('camBase'))
