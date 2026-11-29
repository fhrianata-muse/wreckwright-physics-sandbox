// WRECKWRIGHT — dust, debris, camera shake and tiny procedural audio.
// Dust lingers on the ground after a collapse so the wreck stays readable
// in a still frame; nothing here is a flash that hides the geometry.
(function (global) {
  'use strict';
  var THREE = global.THREE;

  function DustSystem(scene, max, rng) {
    this.rng = rng || { next: Math.random };
    this.max = max || 500;
    this.pos = new Float32Array(this.max * 3);
    this.vel = new Float32Array(this.max * 3);
    this.life = new Float32Array(this.max);
    this.head = 0;
    for (var i = 0; i < this.max; i++) { this.pos[i * 3 + 1] = -100; }
    var geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(this.pos, 3));
    var dc = document.createElement('canvas');
    dc.width = 64; dc.height = 64;
    var dctx = dc.getContext('2d');
    var dg = dctx.createRadialGradient(32, 32, 2, 32, 32, 32);
    dg.addColorStop(0, 'rgba(255,255,255,1)');
    dg.addColorStop(0.5, 'rgba(255,255,255,0.55)');
    dg.addColorStop(1, 'rgba(255,255,255,0)');
    dctx.fillStyle = dg; dctx.fillRect(0, 0, 64, 64);
    var dtex = new THREE.CanvasTexture(dc);
    var mat = new THREE.PointsMaterial({
      color: 0xC9B18A, size: 0.55, transparent: true, opacity: 0.8,
      depthWrite: false, sizeAttenuation: true, map: dtex, alphaTest: 0.02
    });
    this.points = new THREE.Points(geo, mat);
    this.points.frustumCulled = false;
    scene.add(this.points);
  }

  DustSystem.prototype.burst = function (x, y, n, spread, up) {
    for (var k = 0; k < n; k++) {
      var i = this.head; this.head = (this.head + 1) % this.max;
      this.pos[i * 3] = x + (this.rng.next() - 0.5) * spread;
      this.pos[i * 3 + 1] = y + (this.rng.next() - 0.5) * spread * 0.5;
      this.pos[i * 3 + 2] = (this.rng.next() - 0.5) * 1.2;
      this.vel[i * 3] = (this.rng.next() - 0.5) * 2.2;
      this.vel[i * 3 + 1] = this.rng.next() * (up || 1.6);
      this.vel[i * 3 + 2] = (this.rng.next() - 0.5) * 0.8;
      this.life[i] = 1;
    }
    this.points.geometry.attributes.position.needsUpdate = true;
  };

  DustSystem.prototype.update = function (dt, groundHeight) {
    for (var i = 0; i < this.max; i++) {
      if (this.life[i] <= 0) continue;
      this.life[i] -= dt * 0.28; // slow fade: dust hangs in the air
      this.vel[i * 3] *= (1 - dt * 0.8);
      this.vel[i * 3 + 1] -= dt * 0.35; // dust settles, barely falls
      this.pos[i * 3] += this.vel[i * 3] * dt;
      this.pos[i * 3 + 1] += this.vel[i * 3 + 1] * dt;
      this.pos[i * 3 + 2] += this.vel[i * 3 + 2] * dt;
      var g = groundHeight(this.pos[i * 3]) + 0.15;
      if (this.pos[i * 3 + 1] < g) { this.pos[i * 3 + 1] = g; this.vel[i * 3 + 1] = 0; this.life[i] -= dt * 0.5; }
      if (this.life[i] <= 0) this.pos[i * 3 + 1] = -100;
    }
    this.points.geometry.attributes.position.needsUpdate = true;
  };

  function DebrisSystem(scene, rng) {
    this.rng = rng || { next: Math.random };
    this.scene = scene;
    this.items = [];
    var geo = new THREE.BoxGeometry(0.5, 0.16, 0.16);
    this.geo = geo;
    this.woodMat = new THREE.MeshStandardMaterial({ color: 0xB07A3E, roughness: 0.85 });
    this.steelMat = new THREE.MeshStandardMaterial({ color: 0x6E7B8C, roughness: 0.5, metalness: 0.5 });
  }

  DebrisSystem.prototype.spawn = function (x, y, vx, vy, steel) {
    var mesh = new THREE.Mesh(this.geo, steel ? this.steelMat : this.woodMat);
    mesh.position.set(x, y, (this.rng.next() - 0.5) * 0.4);
    mesh.rotation.set(0, 0, this.rng.next() * 3);
    mesh.castShadow = true;
    this.scene.add(mesh);
    this.items.push({ mesh: mesh, vx: vx, vy: vy, spin: (this.rng.next() - 0.5) * 9, life: 4 });
    if (this.items.length > 40) {
      var old = this.items.shift();
      this.scene.remove(old.mesh);
    }
  };

  DebrisSystem.prototype.update = function (dt, groundHeight) {
    for (var i = this.items.length - 1; i >= 0; i--) {
      var d = this.items[i];
      d.life -= dt;
      d.vy -= 9.8 * dt;
      d.mesh.position.x += d.vx * dt;
      d.mesh.position.y += d.vy * dt;
      d.mesh.rotation.z += d.spin * dt;
      var g = groundHeight(d.mesh.position.x) + 0.09;
      if (d.mesh.position.y < g) { d.mesh.position.y = g; d.vy = 0; d.vx *= 0.8; d.spin *= 0.7; }
      if (d.life <= 0) { this.scene.remove(d.mesh); this.items.splice(i, 1); }
    }
  };

  // Trauma-based shake: only big impacts move the camera, and only a little.
  function Shake() { this.trauma = 0; }
  Shake.prototype.add = function (amount) { this.trauma = Math.min(0.3, this.trauma + amount); };
  Shake.prototype.offset = function (dt, t) {
    this.trauma = Math.max(0, this.trauma - dt * 0.9);
    var s = this.trauma * this.trauma;
    return {
      x: s * 0.35 * Math.sin(t * 61.7),
      y: s * 0.3 * Math.sin(t * 47.3 + 1.3)
    };
  };

  // Procedural audio only — no sound files. Created lazily on first gesture.
  function TinyAudio() { this.ctx = null; }
  TinyAudio.prototype.ensure = function () {
    if (this.ctx) return;
    try { this.ctx = new (window.AudioContext || window.webkitAudioContext)(); } catch (e) { this.ctx = null; }
  };
  TinyAudio.prototype.blip = function (freq, dur, type, gain) {
    if (!this.ctx) return;
    try {
      var o = this.ctx.createOscillator(), g = this.ctx.createGain();
      o.type = type || 'sine'; o.frequency.value = freq;
      g.gain.setValueAtTime(gain || 0.12, this.ctx.currentTime);
      g.gain.exponentialRampToValueAtTime(0.001, this.ctx.currentTime + dur);
      o.connect(g); g.connect(this.ctx.destination);
      o.start(); o.stop(this.ctx.currentTime + dur);
    } catch (e) { /* audio is garnish; never break the game */ }
  };
  TinyAudio.prototype.crack = function () { this.blip(180, 0.12, 'square', 0.10); };
  TinyAudio.prototype.thud = function () { this.blip(70, 0.25, 'sine', 0.20); };
  TinyAudio.prototype.boom = function () { this.blip(45, 0.6, 'sine', 0.28); this.blip(120, 0.3, 'sawtooth', 0.08); };
  TinyAudio.prototype.place = function () { this.blip(520, 0.07, 'triangle', 0.08); };

  global.WreckwrightEffects = {
    DustSystem: DustSystem, DebrisSystem: DebrisSystem,
    Shake: Shake, TinyAudio: TinyAudio
  };
})(typeof window !== 'undefined' ? window : globalThis);
