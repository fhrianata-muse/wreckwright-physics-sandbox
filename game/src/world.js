// WRECKWRIGHT — the yard: golden-hour sky, displaced dirt, round fence,
// the crane the wrecking ball hangs from, spare parts and old rubble.
(function (global) {
  'use strict';
  var THREE = global.THREE;

  function skyDome(scene) {
    var geo = new THREE.SphereGeometry(150, 24, 14);
    var pos = geo.attributes.position;
    var colors = new Float32Array(pos.count * 3);
    var top = new THREE.Color('#2E3A5C'), mid = new THREE.Color('#7A6A8C');
    var low = new THREE.Color('#E88B4A'), sun = new THREE.Color('#FFD27A');
    var c = new THREE.Color();
    for (var i = 0; i < pos.count; i++) {
      var y = pos.getY(i) / 150; // -1..1
      if (y > 0.10) c.copy(mid).lerp(top, Math.min(1, (y - 0.10) / 0.45));
      else if (y > -0.05) c.copy(low).lerp(mid, (y + 0.05) / 0.15);
      else c.copy(low);
      // Warm patch where the low sun sits (west, -x).
      var x = pos.getX(i) / 150, z = pos.getZ(i) / 150;
      var d = Math.sqrt((x + 0.8) * (x + 0.8) + y * y + z * z);
      if (d < 0.55) c.lerp(sun, (0.55 - d) * 1.1);
      colors[i * 3] = c.r; colors[i * 3 + 1] = c.g; colors[i * 3 + 2] = c.b;
    }
    geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    var mat = new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.BackSide, fog: false });
    var dome = new THREE.Mesh(geo, mat);
    scene.add(dome);
    return dome;
  }

  function buildLights(scene) {
    var sun = new THREE.DirectionalLight(0xFFD27A, 2.2);
    sun.position.set(-30, 24, 14);
    sun.castShadow = true;
    sun.shadow.mapSize.set(2048, 2048);
    sun.shadow.camera.left = -30; sun.shadow.camera.right = 30;
    sun.shadow.camera.top = 30; sun.shadow.camera.bottom = -30;
    sun.shadow.camera.near = 1; sun.shadow.camera.far = 90;
    sun.shadow.bias = -0.0006;
    scene.add(sun);
    var hemi = new THREE.HemisphereLight(0x2E3A5C, 0x8A6F4D, 0.6);
    scene.add(hemi);
    var fill = new THREE.DirectionalLight(0x8FA3C8, 0.35);
    fill.position.set(20, 12, -18);
    scene.add(fill);
    scene.fog = new THREE.Fog(0xE8A06A, 60, 140);
    return { sun: sun, hemi: hemi };
  }

  function buildGround(scene, textures, groundHeight2) {
    var geo = new THREE.CircleGeometry(27, 72, 0, Math.PI * 2);
    geo.rotateX(-Math.PI / 2);
    var pos = geo.attributes.position;
    for (var i = 0; i < pos.count; i++) {
      var x = pos.getX(i), z = pos.getZ(i);
      pos.setY(i, groundHeight2(x, z));
    }
    geo.computeVertexNormals();
    var mat = new THREE.MeshStandardMaterial({ map: textures.dirt, roughness: 0.95, metalness: 0 });
    var ground = new THREE.Mesh(geo, mat);
    ground.receiveShadow = true;
    scene.add(ground);
    return ground;
  }

  function buildFence(scene) {
    var group = new THREE.Group();
    var postGeo = new THREE.CylinderGeometry(0.07, 0.09, 1.25, 8);
    var postMat = new THREE.MeshStandardMaterial({ color: 0x7A5A34, roughness: 0.9 });
    var count = 40;
    var posts = new THREE.InstancedMesh(postGeo, postMat, count);
    var m = new THREE.Matrix4();
    for (var i = 0; i < count; i++) {
      var a = (i / count) * Math.PI * 2;
      var x = Math.cos(a) * 24, z = Math.sin(a) * 24;
      m.makeTranslation(x, 0.62, z);
      posts.setMatrixAt(i, m);
    }
    posts.castShadow = true;
    group.add(posts);
    var railMat = new THREE.MeshStandardMaterial({ color: 0x8A6A40, roughness: 0.85 });
    [0.55, 1.05].forEach(function (h) {
      var rail = new THREE.Mesh(new THREE.TorusGeometry(24, 0.045, 6, 72), railMat);
      rail.rotation.x = Math.PI / 2;
      rail.position.y = h;
      group.add(rail);
    });
    scene.add(group);
    return group;
  }

  function box(w, h, d, mat, x, y, z, ry) {
    var mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
    mesh.position.set(x, y, z);
    if (ry) mesh.rotation.y = ry;
    mesh.castShadow = true; mesh.receiveShadow = true;
    return mesh;
  }

  // The crane the wrecking ball hangs from. Its jib tip IS the ball pivot:
  // pivot (-4.5, 12.5, 0) — the physics ball is attached to the same point.
  function buildCrane(scene, textures) {
    var group = new THREE.Group();
    var steel = new THREE.MeshStandardMaterial({ map: textures.steel, roughness: 0.55, metalness: 0.55 });
    var yellow = new THREE.MeshStandardMaterial({ color: 0xD8A03A, roughness: 0.6, metalness: 0.35 });
    var dark = new THREE.MeshStandardMaterial({ color: 0x3A4149, roughness: 0.7, metalness: 0.4 });
    // Mast: lattice of four corner posts + cross braces.
    [[-0.45, -0.45], [0.45, -0.45], [-0.45, 0.45], [0.45, 0.45]].forEach(function (o) {
      group.add(box(0.22, 12.5, 0.22, yellow, -13 + o[0], 6.25, o[1]));
    });
    for (var y = 1; y < 12; y += 1.6) {
      var brace = box(1.1, 0.14, 0.14, yellow, -13, y, 0.45);
      brace.rotation.z = 0.5; group.add(brace);
      var brace2 = box(1.1, 0.14, 0.14, yellow, -13, y, -0.45);
      brace2.rotation.z = -0.5; group.add(brace2);
    }
    group.add(box(1.4, 1.6, 1.4, dark, -13, 12.2, 0)); // slew cab
    // Jib out to the pivot, counter-jib back, apex + tie bars.
    var jib = box(8.8, 0.5, 0.5, yellow, -8.6, 12.6, 0);
    group.add(jib);
    group.add(box(3.2, 0.45, 0.45, yellow, -14.6, 12.6, 0));
    group.add(box(0.3, 2.2, 0.3, yellow, -13, 14.2, 0));
    var tie = box(9.2, 0.08, 0.08, steel, -8.4, 13.9, 0);
    tie.rotation.z = 0.22; group.add(tie);
    group.add(box(1.6, 1.2, 1.2, dark, -15.6, 12.4, 0)); // counterweight
    group.add(box(1.8, 1.4, 1.6, dark, -13, 0.7, 0)); // base
    scene.add(group);
    return { group: group, pivot: new THREE.Vector3(-4.5, 12.5, 0) };
  }

  function buildDressing(scene, textures, rng) {
    var group = new THREE.Group();
    var wood = new THREE.MeshStandardMaterial({ map: textures.wood, roughness: 0.8 });
    var concrete = new THREE.MeshStandardMaterial({ map: textures.concrete, roughness: 0.9 });
    // Spare beam pile, right side.
    for (var i = 0; i < 5; i++) {
      var b = box(3.4, 0.24, 0.24, wood, 9.5 + (i % 2) * 0.15, 0.35 + Math.floor(i / 2) * 0.28, 3.2, 0.15 + rng.range(-0.06, 0.06));
      b.rotation.z = rng.range(-0.04, 0.04);
      group.add(b);
    }
    // Old rubble: broken beams + a tipped crate, left side.
    for (var j = 0; j < 4; j++) {
      var rb = box(rng.range(1, 2.2), 0.24, 0.24, wood, -9 + rng.range(-1.5, 1.5), 0.3, 4.5 + rng.range(-1, 1), rng.range(0, 3));
      rb.rotation.z = rng.range(-0.5, 0.5);
      group.add(rb);
    }
    var tip = box(1.2, 1.2, 1.2, concrete, -7.5, 0.7, 4.8, 0.7);
    tip.rotation.z = 0.7; group.add(tip);
    // Dirt mounds near the fence: the yard has relief, not a flat disc.
    var dirtMat = new THREE.MeshStandardMaterial({ map: textures.dirt, roughness: 1 });
    [[-16, -9, 3.2], [15, -12, 2.6], [18, 8, 3.6], [-6, -18, 2.4]].forEach(function (md) {
      var mound = new THREE.Mesh(new THREE.SphereGeometry(md[2], 18, 10), dirtMat);
      mound.scale.y = 0.28;
      mound.position.set(md[0], 0, md[1]);
      mound.receiveShadow = true; mound.castShadow = true;
      group.add(mound);
    });
    scene.add(group);
    return group;
  }

  // Low sun disc in the west, so the golden hour has a source in frame.
  function buildSun(scene) {
    var c = document.createElement('canvas');
    c.width = 128; c.height = 128;
    var ctx = c.getContext('2d');
    var g = ctx.createRadialGradient(64, 64, 4, 64, 64, 64);
    g.addColorStop(0, 'rgba(255,230,160,1)');
    g.addColorStop(0.35, 'rgba(255,210,122,0.95)');
    g.addColorStop(0.6, 'rgba(255,180,90,0.35)');
    g.addColorStop(1, 'rgba(255,180,90,0)');
    ctx.fillStyle = g; ctx.fillRect(0, 0, 128, 128);
    var tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    var spr = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true, fog: false, depthWrite: false }));
    spr.scale.set(44, 44, 1);
    spr.position.set(-100, 10, -55);
    scene.add(spr);
    return spr;
  }

  function buildYard(scene, seed) {
    var rng = global.WreckwrightRng.makeRng(seed);
    var textures = global.WreckwrightTextures.buildTextures(seed + 7);
    skyDome(scene);
    buildSun(scene);
    var lights = buildLights(scene);
    buildGround(scene, textures, global.WreckwrightRng.groundHeight2);
    buildFence(scene);
    var crane = buildCrane(scene, textures);
    buildDressing(scene, textures, rng);
    return { textures: textures, lights: lights, crane: crane };
  }

  global.WreckwrightWorld = { buildYard: buildYard };
})(typeof window !== 'undefined' ? window : globalThis);
