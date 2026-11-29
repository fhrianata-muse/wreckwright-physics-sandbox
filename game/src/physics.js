// WRECKWRIGHT — verlet node-and-beam physics (the whole game is one solver).
// Everything is nodes joined by distance constraints: tower beams, crate
// frames, rope links, wheel spokes and the wrecking-ball chain. A beam
// carries strain; past its break strain it snaps and the tower fails the
// way a real frame fails — at the overloaded joint, not all at once.
(function (global) {
  'use strict';

  var DT = 1 / 60;
  var GRAVITY = 9.8;

  function VerletWorld(groundHeight) {
    this.groundHeight = groundHeight;
    this.nodes = [];
    this.beams = [];
    this.crates = [];
    this.wheels = [];
    this.bombs = [];
    this.broken = []; // beams that snapped this step (for effects + sound)
    this.ball = null;
    this.quakeT = 0;
    this.quakeAmp = 0;
    this.iterations = 10;
    this.time = 0;
    this.stepCount = 0;
    this.settledSteps = 0;
  }

  VerletWorld.prototype.addNode = function (x, y, opt) {
    opt = opt || {};
    var n = {
      x: x, y: y, px: x, py: y,
      pinned: !!opt.pinned, mass: opt.mass || 1,
      r: opt.r || 0.11, id: this.nodes.length,
      tag: opt.tag || ''
    };
    n.invMass = n.pinned ? 0 : 1 / n.mass;
    this.nodes.push(n);
    return n;
  };

  VerletWorld.prototype.pin = function (node, pinned) {
    node.pinned = pinned;
    node.invMass = pinned ? 0 : 1 / node.mass;
  };

  VerletWorld.prototype.addBeam = function (a, b, opt) {
    opt = opt || {};
    var dx = b.x - a.x, dy = b.y - a.y;
    var beam = {
      a: a, b: b, rest: Math.sqrt(dx * dx + dy * dy),
      kind: opt.kind || 'beam', // beam | strut | rope | spoke | rim | chain
      breakStrain: opt.breakStrain !== undefined ? opt.breakStrain : 0.10,
      unbreakable: !!opt.unbreakable,
      strain: 0, broken: false, id: this.beams.length
    };
    this.beams.push(beam);
    return beam;
  };

  // A rigid crate: four corner nodes, four edge beams, two diagonals.
  VerletWorld.prototype.addCrate = function (cx, cy, size) {
    var h = size / 2, s = size;
    var n0 = this.addNode(cx - h, cy - h, { mass: 2.2, r: 0.14 });
    var n1 = this.addNode(cx + h, cy - h, { mass: 2.2, r: 0.14 });
    var n2 = this.addNode(cx + h, cy + h, { mass: 2.2, r: 0.14 });
    var n3 = this.addNode(cx - h, cy + h, { mass: 2.2, r: 0.14 });
    var ns = [n0, n1, n2, n3];
    var bs = [];
    for (var i = 0; i < 4; i++) bs.push(this.addBeam(ns[i], ns[(i + 1) % 4], { kind: 'strut', breakStrain: 0.30, unbreakable: true }));
    bs.push(this.addBeam(n0, n2, { kind: 'strut', breakStrain: 0.30, unbreakable: true }));
    bs.push(this.addBeam(n1, n3, { kind: 'strut', breakStrain: 0.30, unbreakable: true }));
    var crate = { nodes: ns, beams: bs, size: s, cx: cx, cy: cy };
    this.crates.push(crate);
    return crate;
  };

  // A hanging rope: a chain of light nodes between two endpoints.
  VerletWorld.prototype.addRope = function (x1, y1, x2, y2, segments) {
    var prev = null, first = null;
    var ropeNodes = [];
    for (var i = 0; i <= segments; i++) {
      var t = i / segments;
      var n = this.addNode(x1 + (x2 - x1) * t, y1 + (y2 - y1) * t, { mass: 0.25, r: 0.05 });
      ropeNodes.push(n);
      if (prev) this.addBeam(prev, n, { kind: 'rope', breakStrain: 0.22 });
      else first = n;
      prev = n;
    }
    return { nodes: ropeNodes, first: first, last: prev };
  };

  // A wheel: hub + rim nodes joined by spokes and a rim ring.
  VerletWorld.prototype.addWheel = function (cx, cy, r) {
    var hub = this.addNode(cx, cy, { mass: 1.6, r: 0.16 });
    var rim = [];
    var N = 8;
    for (var i = 0; i < N; i++) {
      var a = (i / N) * Math.PI * 2;
      rim.push(this.addNode(cx + Math.cos(a) * r, cy + Math.sin(a) * r, { mass: 0.5, r: 0.09 }));
    }
    for (var j = 0; j < N; j++) {
      this.addBeam(hub, rim[j], { kind: 'spoke', breakStrain: 0.30, unbreakable: true });
      this.addBeam(rim[j], rim[(j + 1) % N], { kind: 'rim', breakStrain: 0.30, unbreakable: true });
    }
    var wheel = { hub: hub, rim: rim, r: r };
    this.wheels.push(wheel);
    return wheel;
  };

  // The wrecking ball: a heavy node on a chain of links from a fixed pivot.
  VerletWorld.prototype.addBall = function (pivotX, pivotY, chainLen, ballR) {
    var pivot = this.addNode(pivotX, pivotY, { pinned: true, r: 0.05 });
    var links = 7, prev = pivot, chainNodes = [];
    for (var i = 1; i <= links; i++) {
      var t = i / links;
      var n = this.addNode(pivotX, pivotY - chainLen * t, { mass: 0.4, r: 0.06, tag: 'chain' });
      this.addBeam(prev, n, { kind: 'chain', breakStrain: 0.5, unbreakable: true });
      chainNodes.push(n);
      prev = n;
    }
    var ballNode = this.addNode(pivotX, pivotY - chainLen - ballR, { mass: 24, r: ballR, tag: 'ball' });
    this.addBeam(prev, ballNode, { kind: 'chain', breakStrain: 0.5, unbreakable: true });
    chainNodes.push(ballNode);
    this.ball = { pivot: pivot, chain: chainNodes, node: ballNode, r: ballR, len: chainLen };
    return this.ball;
  };

  // Pose the ball at a swing angle (radians from straight down) and hold it.
  VerletWorld.prototype.poseBall = function (angle) {
    if (!this.ball) return;
    var b = this.ball;
    var x = b.pivot.x + Math.sin(angle) * b.len;
    var y = b.pivot.y - Math.cos(angle) * b.len;
    var n = b.node;
    n.x = x; n.y = y; n.px = x; n.py = y;
    // Straighten the chain along the same line.
    for (var i = 0; i < b.chain.length - 1; i++) {
      var c = b.chain[i], t = (i + 1) / b.chain.length;
      var cx = b.pivot.x + Math.sin(angle) * b.len * t;
      var cy = b.pivot.y - Math.cos(angle) * b.len * t;
      c.x = cx; c.y = cy; c.px = cx; c.py = cy;
    }
  };

  VerletWorld.prototype.attachBomb = function (beam) {
    var mx = (beam.a.x + beam.b.x) / 2, my = (beam.a.y + beam.b.y) / 2;
    var bomb = { x: mx, y: my, beam: beam, fuse: 90, done: false };
    this.bombs.push(bomb);
    return bomb;
  };

  VerletWorld.prototype.startQuake = function (seconds, amp) {
    this.quakeT = Math.round(seconds * 60);
    this.quakeAmp = amp;
  };

  VerletWorld.prototype.explode = function (x, y, radius) {
    for (var i = 0; i < this.nodes.length; i++) {
      var n = this.nodes[i];
      if (n.invMass === 0) continue;
      var dx = n.x - x, dy = n.y - y;
      var d = Math.sqrt(dx * dx + dy * dy);
      if (d < radius && d > 0.001) {
        var f = (1 - d / radius) * 9;
        n.px -= (dx / d) * f * DT * 8;
        n.py -= (dy / d) * f * DT * 8;
      }
    }
    for (var j = 0; j < this.beams.length; j++) {
      var b = this.beams[j];
      if (b.broken || b.unbreakable) continue;
      var mx = (b.a.x + b.b.x) / 2, my = (b.a.y + b.b.y) / 2;
      var md = Math.sqrt((mx - x) * (mx - x) + (my - y) * (my - y));
      if (md < radius * 0.7) b.strain = Math.max(b.strain, b.breakStrain * (1.2 - md / radius));
    }
  };

  VerletWorld.prototype.maxHeight = function () {
    var m = 0;
    for (var i = 0; i < this.nodes.length; i++) {
      var n = this.nodes[i];
      if (n.tag === 'tower' && n.y > m) m = n.y;
    }
    return m;
  };

  VerletWorld.prototype.kinetic = function () {
    var k = 0;
    for (var i = 0; i < this.nodes.length; i++) {
      var n = this.nodes[i];
      if (n.invMass === 0) continue;
      var vx = n.x - n.px, vy = n.y - n.py;
      k += (vx * vx + vy * vy) * n.mass;
    }
    return k;
  };

  VerletWorld.prototype.step = function () {
    this.broken.length = 0;
    var i, n, b;
    var dt2 = DT * DT;
    // Integrate.
    for (i = 0; i < this.nodes.length; i++) {
      n = this.nodes[i];
      if (n.invMass === 0) continue;
      var vx = (n.x - n.px) * 0.998, vy = (n.y - n.py) * 0.998;
      n.px = n.x; n.py = n.y;
      n.x += vx; n.y += vy - GRAVITY * dt2;
      if (this.quakeT > 0) n.x += Math.sin(this.time * 22) * this.quakeAmp * dt2 * 60;
    }
    if (this.quakeT > 0) this.quakeT--;
    // Bombs tick.
    for (i = 0; i < this.bombs.length; i++) {
      var bomb = this.bombs[i];
      if (bomb.done) continue;
      bomb.fuse--;
      if (bomb.fuse <= 0) { bomb.done = true; this.explode(bomb.x, bomb.y, 6.5); }
    }
    // Load pass: the stretch the solver is about to remove is the force
    // the beam carries. Smoothed, so a hard hit leaves a visible glow.
    for (i = 0; i < this.beams.length; i++) {
      b = this.beams[i];
      if (b.broken) continue;
      var lx = b.b.x - b.a.x, ly = b.b.y - b.a.y;
      var llen = Math.sqrt(lx * lx + ly * ly);
      var inst = Math.abs(llen - b.rest) / b.rest;
      b.load = b.load === undefined ? inst : b.load * 0.82 + inst * 0.18;
    }
    // Solve distance constraints.
    for (var it = 0; it < this.iterations; it++) {
      for (i = 0; i < this.beams.length; i++) {
        b = this.beams[i];
        if (b.broken) continue;
        var dx = b.b.x - b.a.x, dy = b.b.y - b.a.y;
        var d = Math.sqrt(dx * dx + dy * dy) || 0.0001;
        var diff = (d - b.rest) / d;
        var w = b.a.invMass + b.b.invMass;
        if (w === 0) continue;
        var wa = b.a.invMass / w, wb = b.b.invMass / w;
        var ox = dx * diff, oy = dy * diff;
        b.a.x += ox * wa; b.a.y += oy * wa;
        b.b.x -= ox * wb; b.b.y -= oy * wb;
      }
      // Ball strikes structure nodes and beam midpoints.
      if (this.ball) {
        var bn = this.ball.node, br = this.ball.r;
        var ballSpeed = Math.hypot(bn.x - bn.px, bn.y - bn.py) / DT;
        for (i = 0; i < this.nodes.length; i++) {
          n = this.nodes[i];
          if (n === bn || n.invMass === 0 || n.tag === 'chain') continue;
          var ddx = n.x - bn.x, ddy = n.y - bn.y;
          var dd = Math.sqrt(ddx * ddx + ddy * ddy);
          var min = br + n.r + 0.05;
          if (dd < min && dd > 0.0001) {
            var push = (min - dd) / dd;
            var wsum = bn.invMass + n.invMass;
            n.x += ddx * push * (bn.invMass / wsum) * 1.6;
            n.y += ddy * push * (bn.invMass / wsum) * 1.6;
            bn.x -= ddx * push * (n.invMass / wsum) * 0.15;
            bn.y -= ddy * push * (n.invMass / wsum) * 0.15;
            // Hard hit: the struck joint fails — every timber beam pinned
            // to it snaps. A wrecking ball that only bounces off a timber
            // frame is not a sandbox; a joint that fails drops the leg.
            if (ballSpeed > 2.5 && (n.hitStep === undefined || this.stepCount - n.hitStep > 20)) {
              var hitAny = false;
              for (var bi = 0; bi < this.beams.length; bi++) {
                var cb = this.beams[bi];
                if (cb.broken || cb.unbreakable || cb.kind !== 'beam') continue;
                if (cb.a !== n && cb.b !== n) continue;
                cb.broken = true;
                this.broken.push(cb);
                hitAny = true;
              }
              if (hitAny) n.hitStep = this.stepCount;
            }
          }
        }
      }
      // Ground collision for every free node.
      for (i = 0; i < this.nodes.length; i++) {
        n = this.nodes[i];
        if (n.invMass === 0) continue;
        var g = this.groundHeight(n.x) + n.r * 0.6;
        if (n.y < g) {
          n.y = g;
          // Ground friction: kill most of the horizontal slide.
          n.px = n.x - (n.x - n.px) * 0.25;
        }
        if (n.y > 60) { n.y = 60; n.py = n.y; }
        if (n.x < -24) { n.x = -24; n.px = n.x; }
        if (n.x > 24) { n.x = 24; n.px = n.x; }
      }
    }
    // Strain pass: break what is overloaded.
    for (i = 0; i < this.beams.length; i++) {
      b = this.beams[i];
      if (b.broken) continue;
      var sx = b.b.x - b.a.x, sy = b.b.y - b.a.y;
      var len = Math.sqrt(sx * sx + sy * sy);
      b.strain = Math.abs(len - b.rest) / b.rest;
      if (!b.unbreakable && b.strain > b.breakStrain) {
        b.broken = true;
        this.broken.push(b);
      }
    }
    var k = this.kinetic();
    this.settledSteps = k < 0.0009 ? this.settledSteps + 1 : 0;
    this.time += DT;
    this.stepCount++;
  };

  VerletWorld.prototype.snapshot = function () {
    var snap = [];
    for (var i = 0; i < this.nodes.length; i++) {
      var n = this.nodes[i];
      snap.push([n.x, n.y, n.px, n.py]);
    }
    return snap;
  };

  VerletWorld.prototype.restore = function (snap) {
    for (var i = 0; i < this.nodes.length && i < snap.length; i++) {
      var n = this.nodes[i], s = snap[i];
      n.x = s[0]; n.y = s[1]; n.px = s[2]; n.py = s[3];
    }
    for (var j = 0; j < this.beams.length; j++) this.beams[j].broken = false;
    this.bombs.length = 0;
    this.quakeT = 0;
    this.settledSteps = 0;
  };

  global.VerletWorld = VerletWorld;
})(typeof window !== 'undefined' ? window : globalThis);
