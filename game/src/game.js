// WRECKWRIGHT — game orchestration: renderer, mesh sync, input, phases,
// scoring and deterministic staged screenshots (?shot=1..4).
(function (global) {
  'use strict';
  var THREE = global.THREE;

  var STRESS_GREEN = new THREE.Color('#58C96B');
  var STRESS_YELLOW = new THREE.Color('#F2C230');
  var STRESS_RED = new THREE.Color('#E5484D');
  var BEAM_WOOD = new THREE.Color('#B07A3E');
  var tmpColor = new THREE.Color();
  var tmpVec = new THREE.Vector3();
  var X_AXIS = new THREE.Vector3(1, 0, 0);

  function stressColor(strain, breakStrain, out) {
    var t = Math.min(1, strain / (breakStrain * 0.85));
    if (t < 0.5) out.copy(STRESS_GREEN).lerp(STRESS_YELLOW, t * 2);
    else out.copy(STRESS_YELLOW).lerp(STRESS_RED, (t - 0.5) * 2);
    return out;
  }

  function WreckwrightGame(container, opts) {
    opts = opts || {};
    this.seed = opts.seed !== undefined ? opts.seed : 1337;
    this.shot = opts.shot || 0; // 0 = interactive
    this.still = !!opts.still;
    this.rng = global.WreckwrightRng.makeRng(this.seed);
    this.fxRng = global.WreckwrightRng.makeRng(this.seed + 99);
    this.container = container;
    this.phase = 'BUILD';
    this.score = null;
    this.heightBefore = 0;
    this.heightAfter = 0;
    this.scored = false;
    this.testSteps = 0;
    this.snapshot = null;
    this.dragBall = false;
    this.orbitDrag = false;
    this.bombArmed = false;
    this.time = 0;

    this.camera = {
      target: new THREE.Vector3(0, 5, 0),
      yaw: 0.65, pitch: 0.32, dist: 20
    };

    this.initRenderer();
    this.initScene();
    this.resetWorld(true);
    this.hud = new global.WreckwrightHud(document.getElementById('ww-hud'), {
      onTest: this.startTest.bind(this),
      onBuild: this.backToBuild.bind(this),
      onDemo: this.loadDemo.bind(this),
      onReset: this.resetWorld.bind(this, false),
      onPart: this.onPart.bind(this),
      onTool: this.onTool.bind(this)
    });
    this.bindInput();
    this.hud.setPhase('BUILD');
    this.hud.setHeight(0);
    if (this.shot) this.setupShot(this.shot);
    if (!this.still) this.loop();
  }

  WreckwrightGame.prototype.initRenderer = function () {
    var renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
    renderer.setPixelRatio(this.still ? 1 : Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(this.container.clientWidth || 1280, this.container.clientHeight || 480);
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.05;
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.container.appendChild(renderer.domElement);
    this.renderer = renderer;
    this.scene = new THREE.Scene();
    this.camera3 = new THREE.PerspectiveCamera(50, 1280 / 480, 0.1, 400);
    var self = this;
    window.addEventListener('resize', function () { self.onResize(); });
  };

  WreckwrightGame.prototype.onResize = function () {
    var w = this.container.clientWidth || 1280, h = this.container.clientHeight || 480;
    this.renderer.setSize(w, h);
    this.camera3.aspect = w / h;
    this.camera3.updateProjectionMatrix();
  };

  WreckwrightGame.prototype.initScene = function () {
    this.yard = global.WreckwrightWorld.buildYard(this.scene, this.seed);
    this.dyn = new THREE.Group();
    this.scene.add(this.dyn);
    this.dust = new global.WreckwrightEffects.DustSystem(this.scene, 500, this.fxRng);
    this.debris = new global.WreckwrightEffects.DebrisSystem(this.scene, this.fxRng);
    this.shake = new global.WreckwrightEffects.Shake();
    this.audio = new global.WreckwrightEffects.TinyAudio();
    // Shared geometries / materials for the synced meshes.
    this.beamGeo = new THREE.BoxGeometry(1, 1, 1);
    this.boltGeo = new THREE.SphereGeometry(0.13, 10, 8);
    this.boltMat = new THREE.MeshStandardMaterial({ color: 0x3A4149, roughness: 0.4, metalness: 0.8 });
    this.woodMat = new THREE.MeshStandardMaterial({ map: this.yard.textures.wood, roughness: 0.8 });
    this.steelMat = new THREE.MeshStandardMaterial({ map: this.yard.textures.steel, roughness: 0.5, metalness: 0.5 });
    this.concreteMat = new THREE.MeshStandardMaterial({ map: this.yard.textures.concrete, roughness: 0.9 });
    this.ropeMat = new THREE.MeshStandardMaterial({ color: 0xC9B18A, roughness: 0.95 });
    this.chainMat = new THREE.MeshStandardMaterial({ color: 0x2E3238, roughness: 0.45, metalness: 0.7 });
    this.ballMat = new THREE.MeshStandardMaterial({ color: 0x4A525C, roughness: 0.35, metalness: 0.75 });
    this.bombMat = new THREE.MeshStandardMaterial({ color: 0x222222, roughness: 0.5, metalness: 0.3 });
    this.beamMeshes = new Map();
    this.boltMeshes = new Map();
    this.crateMeshes = new Map();
    this.wheelMeshes = new Map();
    this.ropeMeshes = [];
    this.chainMeshes = [];
    this.ballMesh = null;
    this.ghost = null;
    this.ghostAnchor = null;
    this.bombMeshes = new Map();
  };

  // ---- world lifecycle -------------------------------------------------
  WreckwrightGame.prototype.resetWorld = function (first) {
    if (this.dyn) {
      this.scene.remove(this.dyn);
      this.dyn.traverse(function (o) { if (o.geometry) o.geometry.dispose(); });
    }
    this.dyn = new THREE.Group();
    this.scene.add(this.dyn);
    this.beamMeshes = new Map(); this.boltMeshes = new Map();
    this.crateMeshes = new Map(); this.wheelMeshes = new Map();
    this.ropeMeshes = []; this.chainMeshes = [];
    this.ballMesh = null; this.bombMeshes = new Map();
    this.ghost = null; this.ghostAnchor = null;
    this.world = new global.VerletWorld(global.WreckwrightRng.groundHeight);
    var pivot = this.yard.crane.pivot;
    this.world.addBall(pivot.x, pivot.y, 7.2, 0.85);
    this.placement = new global.WreckwrightParts.PlacementController(this.world, {
      onPlace: function () { this.audio.ensure(); this.audio.place(); }.bind(this)
    });
    this.phase = 'BUILD';
    this.score = null; this.scored = false; this.testSteps = 0; this.snapshot = null;
    this.bombArmed = false;
    if (this.hud) { this.hud.setPhase('BUILD'); this.hud.setScore('—'); this.hud.setHeight(0); }
    this.syncMeshes(true);
  };

  WreckwrightGame.prototype.loadDemo = function () {
    this.resetWorld(false);
    global.WreckwrightParts.demoTower(this.world, false);
    this.syncMeshes(true);
    this.hud.setHeight(this.world.maxHeight());
    this.hud.toast('Demo tower loaded — press TEST to break it');
  };

  // ---- mesh sync --------------------------------------------------------
  WreckwrightGame.prototype.beamMaterial = function (beam) {
    if (beam.kind === 'rope' || beam.kind === 'chain') return this.ropeMat;
    if (beam.kind === 'strut' || beam.kind === 'rim' || beam.kind === 'spoke') return this.steelMat;
    return null; // wooden beam: own material instance for stress colour
  };

  WreckwrightGame.prototype.syncMeshes = function (force) {
    var world = this.world;
    // Beams.
    for (var i = 0; i < world.beams.length; i++) {
      var beam = world.beams[i];
      var mesh = this.beamMeshes.get(beam.id);
      if (beam.broken) {
        if (mesh) { this.dyn.remove(mesh); this.beamMeshes.delete(beam.id); }
        continue;
      }
      if (!mesh) {
        var baseMat = this.beamMaterial(beam);
        var mat = baseMat;
        if (!mat) {
          mat = new THREE.MeshStandardMaterial({ map: this.yard.textures.wood, roughness: 0.8 });
          mat.color.copy(BEAM_WOOD);
        }
        mesh = new THREE.Mesh(this.beamGeo, mat);
        mesh.castShadow = true; mesh.receiveShadow = true;
        this.beamMeshes.set(beam.id, mesh);
        this.dyn.add(mesh);
      }
      var dx = beam.b.x - beam.a.x, dy = beam.b.y - beam.a.y;
      var len = Math.sqrt(dx * dx + dy * dy) || 0.001;
      var thick = beam.kind === 'beam' ? 0.24 : beam.kind === 'rope' ? 0.07 : beam.kind === 'chain' ? 0.09 : 0.16;
      mesh.position.set((beam.a.x + beam.b.x) / 2, (beam.a.y + beam.b.y) / 2, 0);
      mesh.scale.set(len, thick, thick);
      tmpVec.set(dx / len, dy / len, 0);
      mesh.quaternion.setFromUnitVectors(X_AXIS, tmpVec);
      if (!this.beamMaterial(beam)) {
        // Colour by carried load (pre-solve constraint error), not by
        // post-solve strain: a stiff truss never shows strain, but its
        // loaded members do carry force — and glow for it. The x12 is a
        // strain-gauge gain: raw step error is ~0.2% of rest length, so
        // the gauge amplifies it into a visible range; the break
        // threshold itself is unchanged.
        var sig = (beam.load !== undefined ? beam.load : beam.strain) * 12;
        stressColor(sig, beam.breakStrain, tmpColor);
        // Wood keeps its true albedo at rest; stress tints it toward red.
        var sr = Math.min(1, sig / beam.breakStrain);
        mesh.material.color.setRGB(1, 1, 1).lerp(tmpColor, 0.3 + 0.7 * sr);
        mesh.material.emissive.copy(tmpColor).multiplyScalar(0.22 * sr);
      }
    }
    // Node bolts (skip chain links and rope mids — the chain renders itself).
    for (var j = 0; j < world.nodes.length; j++) {
      var n = world.nodes[j];
      if (n.tag === 'chain') continue;
      var bolt = this.boltMeshes.get(n.id);
      if (!bolt) {
        bolt = new THREE.Mesh(this.boltGeo, this.boltMat);
        bolt.castShadow = true;
        this.boltMeshes.set(n.id, bolt);
        this.dyn.add(bolt);
      }
      bolt.position.set(n.x, n.y, 0.14);
    }
    // Crates.
    for (var c = 0; c < world.crates.length; c++) {
      var crate = world.crates[c];
      var cm = this.crateMeshes.get(crate);
      if (!cm) {
        cm = new THREE.Mesh(new THREE.BoxGeometry(crate.size, crate.size, crate.size), this.concreteMat);
        cm.castShadow = true; cm.receiveShadow = true;
        this.crateMeshes.set(crate, cm);
        this.dyn.add(cm);
      }
      var n0 = crate.nodes[0], n1 = crate.nodes[1], n3 = crate.nodes[3];
      cm.position.set((n0.x + n1.x + crate.nodes[2].x + n3.x) / 4, (n0.y + n1.y + crate.nodes[2].y + n3.y) / 4, 0);
      cm.rotation.z = Math.atan2(n1.y - n0.y, n1.x - n0.x);
    }
    // Wheels.
    for (var w = 0; w < world.wheels.length; w++) {
      var wheel = world.wheels[w];
      var wm = this.wheelMeshes.get(wheel);
      if (!wm) {
        var g = new THREE.Group();
        var tyre = new THREE.Mesh(new THREE.TorusGeometry(wheel.r, 0.16, 10, 24), this.ballMat);
        tyre.castShadow = true;
        var hub = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.22, 0.3, 12), this.steelMat);
        hub.rotation.x = Math.PI / 2;
        g.add(tyre); g.add(hub);
        wm = g;
        this.wheelMeshes.set(wheel, g);
        this.dyn.add(g);
      }
      wm.position.set(wheel.hub.x, wheel.hub.y, 0);
      wm.rotation.z = Math.atan2(wheel.rim[0].y - wheel.hub.y, wheel.rim[0].x - wheel.hub.x);
    }
    // Ball + chain.
    if (world.ball) {
      if (!this.ballMesh) {
        this.ballMesh = new THREE.Mesh(new THREE.SphereGeometry(world.ball.r, 20, 14), this.ballMat);
        this.ballMesh.castShadow = true;
        this.dyn.add(this.ballMesh);
      }
      this.ballMesh.position.set(world.ball.node.x, world.ball.node.y, 0);
      var chain = world.ball.chain;
      while (this.chainMeshes.length < chain.length) {
        var link = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.07, 1, 6), this.chainMat);
        link.castShadow = true;
        this.chainMeshes.push(link);
        this.dyn.add(link);
      }
      var prev = world.ball.pivot;
      for (var ci = 0; ci < chain.length; ci++) {
        var cn = chain[ci], cm2 = this.chainMeshes[ci];
        var cdx = cn.x - prev.x, cdy = cn.y - prev.y;
        var clen = Math.sqrt(cdx * cdx + cdy * cdy) || 0.001;
        cm2.position.set((prev.x + cn.x) / 2, (prev.y + cn.y) / 2, 0);
        cm2.scale.set(1, clen, 1);
        tmpVec.set(cdx / clen, cdy / clen, 0);
        cm2.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), tmpVec);
        prev = cn;
      }
    }
    // Bombs.
    for (var bi = 0; bi < world.bombs.length; bi++) {
      var bomb = world.bombs[bi];
      if (bomb.done) {
        var bm = this.bombMeshes.get(bomb);
        if (bm) { this.dyn.remove(bm); this.bombMeshes.delete(bomb); }
        continue;
      }
      var bmesh = this.bombMeshes.get(bomb);
      if (!bmesh) {
        bmesh = new THREE.Mesh(new THREE.SphereGeometry(0.28, 12, 10), this.bombMat.clone());
        bmesh.castShadow = true;
        this.bombMeshes.set(bomb, bmesh);
        this.dyn.add(bmesh);
      }
      bmesh.position.set(bomb.x, bomb.y, 0.2);
      var blink = (bomb.fuse % 12) < 6 ? 0.6 : 0.1;
      bmesh.material.emissive = new THREE.Color(0xFF2200).multiplyScalar(blink);
    }
    this.syncGhost();
  };

  WreckwrightGame.prototype.syncGhost = function () {
    if (this.phase !== 'BUILD') {
      if (this.ghost) { this.dyn.remove(this.ghost); this.ghost = null; }
      if (this.ghostAnchor) { this.dyn.remove(this.ghostAnchor); this.ghostAnchor = null; }
      return;
    }
    if (!this.ghost) {
      this.ghost = new THREE.Mesh(this.beamGeo, new THREE.MeshBasicMaterial({ color: 0x58C96B, transparent: true, opacity: 0.85, depthWrite: false }));
      this.dyn.add(this.ghost);
      this.ghostAnchor = new THREE.Mesh(new THREE.SphereGeometry(0.2, 10, 8), new THREE.MeshBasicMaterial({ color: 0xFFD27A }));
      this.dyn.add(this.ghostAnchor);
    }
    var p = this.placement;
    var cur = p.cursor;
    if (p.anchor) {
      this.ghostAnchor.visible = true;
      this.ghostAnchor.position.set(p.anchor.x, p.anchor.y, 0.2);
      var dx = cur.x - p.anchor.x, dy = cur.y - p.anchor.y;
      var d = Math.hypot(dx, dy) || 0.001;
      var len = Math.min(d, p.beamLength());
      this.ghost.visible = cur.valid;
      this.ghost.position.set(p.anchor.x + (dx / d) * len / 2, p.anchor.y + (dy / d) * len / 2, 0);
      this.ghost.scale.set(len, 0.24, 0.24);
      tmpVec.set(dx / d, dy / d, 0);
      this.ghost.quaternion.setFromUnitVectors(X_AXIS, tmpVec);
      this.ghost.material.color.setHex(cur.valid ? 0x58C96B : 0xE5484D);
    } else {
      this.ghostAnchor.visible = false;
      this.ghost.visible = false;
    }
  };

  // ---- phases ------------------------------------------------------------
  WreckwrightGame.prototype.startTest = function () {
    if (this.phase === 'TEST') return;
    this.audio.ensure();
    this.snapshot = this.world.snapshot();
    this.heightBefore = this.world.maxHeight();
    this.phase = 'TEST';
    this.scored = false;
    this.testSteps = 0;
    this.hud.setPhase('TEST');
    this.hud.setHeight(this.heightBefore);
    this.hud.toast('TEST — swing the ball, plant a bomb, shake the ground');
  };

  WreckwrightGame.prototype.backToBuild = function (keepScore) {
    if (this.snapshot) this.world.restore(this.snapshot);
    this.phase = 'BUILD';
    if (!keepScore) { this.score = null; this.scored = false; this.hud.setScore('—'); }
    this.hud.setPhase('BUILD');
    this.hud.setHeight(this.world.maxHeight());
    this.syncMeshes(true);
  };

  WreckwrightGame.prototype.finishTest = function () {
    if (this.scored) return;
    this.scored = true;
    this.heightAfter = this.world.maxHeight();
    var standing = 0;
    for (var i = 0; i < this.world.beams.length; i++) if (!this.world.beams[i].broken) standing++;
    this.score = Math.max(0, Math.round((this.heightBefore - this.heightAfter) * 10)) + standing;
    this.hud.setScore(String(this.score));
    this.hud.setHeight(this.heightAfter);
    if (this.heightAfter < 1.0) {
      this.hud.toast('TOWER DOWN — final score ' + this.score + '. Press RESET to build again.', 5000);
    } else {
      this.hud.toast('Height ' + this.heightBefore.toFixed(1) + ' m → ' + this.heightAfter.toFixed(1) + ' m — score ' + this.score, 5000);
    }
  };

  WreckwrightGame.prototype.onPart = function (id) {
    if (this.placement) this.placement.setPart(id);
  };

  WreckwrightGame.prototype.onTool = function (id) {
    this.audio.ensure();
    if (id === 'ball') {
      if (this.phase !== 'TEST') this.startTest();
      this.world.poseBall(-0.96); // 55 degrees left, held for the player to release
      this.hud.toast('Ball raised — drag it to aim, release to swing');
    } else if (id === 'bomb') {
      if (this.phase !== 'TEST') { this.hud.toast('Start TEST first, then plant the bomb'); return; }
      this.bombArmed = true;
      this.hud.toast('Bomb armed — click a beam to plant it');
    } else if (id === 'quake') {
      if (this.phase !== 'TEST') this.startTest();
      this.world.startQuake(2.5, 0.9);
      this.shake.add(0.25);
      this.hud.toast('QUAKE!');
    }
  };

  // ---- input ---------------------------------------------------------------
  WreckwrightGame.prototype.planePoint = function (e) {
    var rect = this.renderer.domElement.getBoundingClientRect();
    var nx = ((e.clientX - rect.left) / rect.width) * 2 - 1;
    var ny = -((e.clientY - rect.top) / rect.height) * 2 + 1;
    var ray = new THREE.Raycaster();
    ray.setFromCamera({ x: nx, y: ny }, this.camera3);
    var plane = new THREE.Plane(new THREE.Vector3(0, 0, 1), 0);
    var pt = new THREE.Vector3();
    if (ray.ray.intersectPlane(plane, pt)) return { x: pt.x, y: pt.y };
    return null;
  };

  WreckwrightGame.prototype.bindInput = function () {
    var self = this;
    var el = this.renderer.domElement;
    var lastX = 0, lastY = 0, moved = 0;
    el.addEventListener('contextmenu', function (e) { e.preventDefault(); });
    el.addEventListener('pointerdown', function (e) {
      self.audio.ensure();
      lastX = e.clientX; lastY = e.clientY; moved = 0;
      if (e.button === 2) { self.orbitDrag = true; return; }
      if (e.button !== 0) return;
      var pt = self.planePoint(e);
      if (!pt) return;
      if (self.phase === 'TEST' && self.world.ball) {
        var bn = self.world.ball.node;
        if (Math.hypot(pt.x - bn.x, pt.y - bn.y) < 1.6) { self.dragBall = true; return; }
        if (self.bombArmed) {
          var best = null, bestD = 1.2;
          for (var i = 0; i < self.world.beams.length; i++) {
            var b = self.world.beams[i];
            if (b.broken) continue;
            var mx = (b.a.x + b.b.x) / 2, my = (b.a.y + b.b.y) / 2;
            var d = Math.hypot(pt.x - mx, pt.y - my);
            if (d < bestD) { bestD = d; best = b; }
          }
          if (best) {
            self.world.attachBomb(best);
            self.bombArmed = false;
            self.hud.toast('Bomb planted — 1.5 s fuse');
          }
          return;
        }
      }
      if (self.phase === 'BUILD') {
        self.placement.moveCursor(pt.x, pt.y);
        self.placement.click(pt.x, pt.y);
        self.syncMeshes(true);
        self.hud.setHeight(self.world.maxHeight());
      }
    });
    el.addEventListener('pointermove', function (e) {
      moved += Math.abs(e.clientX - lastX) + Math.abs(e.clientY - lastY);
      var dx = e.clientX - lastX, dy = e.clientY - lastY;
      lastX = e.clientX; lastY = e.clientY;
      if (self.orbitDrag) {
        self.camera.yaw -= dx * 0.005;
        self.camera.pitch = Math.max(0.08, Math.min(1.2, self.camera.pitch + dy * 0.004));
        return;
      }
      var pt = self.planePoint(e);
      if (!pt) return;
      if (self.dragBall && self.world.ball) {
        var pivot = self.world.ball.pivot;
        var ddx = pt.x - pivot.x, ddy = pt.y - pivot.y;
        var d = Math.hypot(ddx, ddy) || 0.001;
        var len = Math.min(d, self.world.ball.len + self.world.ball.r);
        var ang = Math.atan2(ddx, -ddy);
        ang = Math.max(-1.35, Math.min(1.35, ang));
        self.world.poseBall(ang);
        self.syncMeshes(true);
        return;
      }
      if (self.phase === 'BUILD') {
        self.placement.moveCursor(pt.x, pt.y);
        self.syncGhost();
      }
    });
    window.addEventListener('pointerup', function () {
      self.dragBall = false; self.orbitDrag = false;
    });
    el.addEventListener('wheel', function (e) {
      e.preventDefault();
      self.camera.dist = Math.max(8, Math.min(40, self.camera.dist + e.deltaY * 0.02));
    }, { passive: false });
    window.addEventListener('keydown', function (e) {
      if (e.key === 't' || e.key === 'T') self.phase === 'TEST' ? self.backToBuild() : self.startTest();
      else if (e.key === 'r' || e.key === 'R') self.resetWorld(false);
      else if (e.key === 'Escape') { if (self.placement) self.placement.cancel(); }
      else if (e.key >= '1' && e.key <= '8') {
        var parts = global.WreckwrightParts.PARTS, tools = global.WreckwrightParts.TEST_TOOLS;
        var idx = parseInt(e.key, 10) - 1;
        if (idx < parts.length) self.hud.setPart(parts[idx].id);
        else self.onTool(tools[idx - parts.length].id);
      } else if (e.key === 'ArrowLeft') self.camera.yaw += 0.08;
      else if (e.key === 'ArrowRight') self.camera.yaw -= 0.08;
      else if (e.key === 'ArrowUp') self.camera.pitch = Math.min(1.2, self.camera.pitch + 0.05);
      else if (e.key === 'ArrowDown') self.camera.pitch = Math.max(0.08, self.camera.pitch - 0.05);
    });
  };

  // ---- camera + frame ------------------------------------------------------
  WreckwrightGame.prototype.updateCamera = function () {
    var c = this.camera;
    var off = this.shake.offset(1 / 60, this.time);
    var cx = c.target.x + Math.sin(c.yaw) * Math.cos(c.pitch) * c.dist + off.x;
    var cy = c.target.y + Math.sin(c.pitch) * c.dist + off.y;
    var cz = c.target.z + Math.cos(c.yaw) * Math.cos(c.pitch) * c.dist;
    this.camera3.position.set(cx, cy, cz);
    this.camera3.lookAt(c.target);
  };

  WreckwrightGame.prototype.handleBreaks = function () {
    var broken = this.world.broken;
    for (var i = 0; i < broken.length; i++) {
      var b = broken[i];
      var mx = (b.a.x + b.b.x) / 2, my = (b.a.y + b.b.y) / 2;
      this.dust.burst(mx, my, 42, 2.4, 1.6);
      this.debris.spawn(mx, my, (this.fxRng.next() - 0.5) * 3, this.fxRng.next() * 2, b.kind !== 'beam');
      this.shake.add(0.08);
      this.audio.crack();
    }
    var bombs = this.world.bombs;
    for (var j = 0; j < bombs.length; j++) {
      if (bombs[j].done && !bombs[j].fxDone) {
        bombs[j].fxDone = true;
        this.dust.burst(bombs[j].x, bombs[j].y, 120, 5, 3.5);
        this.shake.add(0.3);
        this.audio.boom();
      }
    }
  };

  // One fixed simulation step (no rendering — the loop renders once per
  // animation frame, however many steps ran).
  WreckwrightGame.prototype.frame = function (dt) {
    this.time += dt;
    if (this.phase === 'TEST' && !this.scored) {
      this.world.step();
      this.testSteps++;
      this.handleBreaks();
      if (this.world.settledSteps > 60 || this.testSteps > 1500) this.finishTest();
    }
    this.dust.update(dt, global.WreckwrightRng.groundHeight);
    this.debris.update(dt, global.WreckwrightRng.groundHeight);
  };

  WreckwrightGame.prototype.render = function () {
    this.syncMeshes(false);
    this.updateCamera();
    this.renderer.render(this.scene, this.camera3);
  };

  WreckwrightGame.prototype.loop = function () {
    var self = this;
    var last = performance.now();
    var acc = 0, frames = 0, diagT = 0;
    function tick(now) {
      var dt = Math.min(0.1, (now - last) / 1000);
      last = now;
      acc += dt;
      var steps = 0;
      while (acc >= 1 / 60 && steps < 5) { self.frame(1 / 60); acc -= 1 / 60; steps++; }
      if (steps === 5) acc = 0;
      self.render();
      frames++;
      diagT += dt;
      if (diagT >= 0.5) {
        var fps = Math.round(frames / diagT);
        self.hud.setDiag(fps + ' fps • ' + self.renderer.info.render.calls + ' calls • ' +
          (self.renderer.info.render.triangles / 1000).toFixed(1) + 'k tris');
        frames = 0; diagT = 0;
      }
      requestAnimationFrame(tick);
    }
    requestAnimationFrame(tick);
  };

  // ---- deterministic staged screenshots ------------------------------------
  WreckwrightGame.prototype.setupShot = function (n) {
    var cam = this.camera;
    if (n === 1) {
      // BUILD in progress: half a tower, ghost beam, toolbar visible.
      global.WreckwrightParts.demoTower(this.world, true);
      this.placement.setPart('beam2');
      this.placement.moveCursor(2.6, 5.6);
      this.placement.anchor = this.world.nodes[this.world.nodes.length - 1];
      cam.target.set(0, 4.5, 0); cam.yaw = 0.65; cam.pitch = 0.28; cam.dist = 14.5;
      this.hud.setHeight(this.world.maxHeight());
      this.hud.toast('BUILD — place beams, then press TEST');
    } else if (n === 2) {
      // Mid-collapse: ball strike, beams snapping, dust in the air.
      global.WreckwrightParts.demoTower(this.world, false);
      this.startTest();
      this.world.poseBall(-0.96);
      var steps = 0, totalBroken = 0;
      while (steps < 600 && totalBroken < 5) {
        this.world.step(); this.handleBreaks(); steps++;
        totalBroken = 0;
        for (var bi = 0; bi < this.world.beams.length; bi++) if (this.world.beams[bi].broken) totalBroken++;
      }
      for (var i = 0; i < 45; i++) { this.world.step(); this.handleBreaks(); }
      this.dust.update(0.5, global.WreckwrightRng.groundHeight);
      cam.target.set(0, 4.5, 0); cam.yaw = 0.65; cam.pitch = 0.3; cam.dist = 17;
      this.hud.setHeight(this.world.maxHeight());
    } else if (n === 3) {
      // Wrecking ball mid-swing, about to hit the tower.
      global.WreckwrightParts.demoTower(this.world, false);
      this.startTest();
      this.world.poseBall(-0.96);
      var s2 = 0, ball = this.world.ball.node;
      while (s2 < 500 && ball.x < -2.2) { this.world.step(); this.handleBreaks(); s2++; }
      for (var j = 0; j < 8; j++) { this.world.step(); this.handleBreaks(); }
      cam.target.set(-1.5, 5, 0); cam.yaw = 0.6; cam.pitch = 0.3; cam.dist = 16;
      this.hud.setHeight(this.world.maxHeight());
    } else {
      // Finished tower, wide overview with the score HUD: a real test run
      // is played to its score first, then the tower is rebuilt (the
      // game's own BUILD restore) with the score kept on screen.
      global.WreckwrightParts.demoTower(this.world, false);
      this.startTest();
      this.world.poseBall(-0.96);
      var guard = 0;
      while (!this.scored && guard < 1600) { this.frame(1 / 60); guard++; }
      this.backToBuild(true);
      cam.target.set(0, 5, 0); cam.yaw = 0.65; cam.pitch = 0.3; cam.dist = 20;
      this.hud.toast('WRECKWRIGHT — Build it. Break it.');
    }
    this.render();
    window.__ready = true;
    window.__diag = {
      calls: this.renderer.info.render.calls,
      triangles: this.renderer.info.render.triangles,
      nodes: this.world.nodes.length,
      beams: this.world.beams.length,
      broken: this.world.broken.length
    };
  };

  global.WreckwrightGame = WreckwrightGame;
})(typeof window !== 'undefined' ? window : globalThis);
