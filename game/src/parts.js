// WRECKWRIGHT — parts, placement and the demo tower.
// Placement is click-click: first click sets the anchor node (snapped to a
// nearby node when one is close), second click sets the far end. The ghost
// preview is green when the beam is legal, red when it is not.
(function (global) {
  'use strict';

  var PARTS = [
    { id: 'beam2', name: 'Beam 2m', kind: 'beam', key: '1' },
    { id: 'beam1', name: 'Beam 1m', kind: 'beam', key: '2' },
    { id: 'crate', name: 'Crate', kind: 'crate', key: '3' },
    { id: 'rope', name: 'Rope 3m', kind: 'rope', key: '4' },
    { id: 'wheel', name: 'Wheel', kind: 'wheel', key: '5' }
  ];

  var TEST_TOOLS = [
    { id: 'ball', name: 'Wrecking Ball', key: '6' },
    { id: 'bomb', name: 'Bomb', key: '7' },
    { id: 'quake', name: 'Quake', key: '8' }
  ];

  function snapNode(world, x, y, exclude) {
    var best = null, bestD = 0.7;
    for (var i = 0; i < world.nodes.length; i++) {
      var n = world.nodes[i];
      if (n === exclude || n.tag === 'chain') continue;
      var d = Math.hypot(n.x - x, n.y - y);
      if (d < bestD) { bestD = d; best = n; }
    }
    return best;
  }

  function groundY(world, x) {
    return world.groundHeight(x);
  }

  // Build the reference tower: two braced legs, six floors, top platform.
  // Returns the tower nodes (tagged 'tower') for height scoring.
  // partial=true stops after two floors — the "build in progress" shot.
  function demoTower(world, partial) {
    var floors = partial ? 2 : 6;
    var legX = 1.5, floorH = 1.5, baseY = 0.4;
    var left = [], right = [];
    for (var f = 0; f <= floors; f++) {
      var y = f === 0 ? 0 : baseY + f * floorH;
      var lx = -legX, rx = legX;
      var ly = f === 0 ? groundY(world, lx) + 0.1 : y;
      var ry = f === 0 ? groundY(world, rx) + 0.1 : y;
      var ln = world.addNode(lx, ly, { tag: 'tower' });
      var rn = world.addNode(rx, ry, { tag: 'tower' });
      left.push(ln); right.push(rn);
      if (f > 0) {
        world.addBeam(left[f - 1], ln, { kind: 'beam', breakStrain: 0.085 });
        world.addBeam(right[f - 1], rn, { kind: 'beam', breakStrain: 0.085 });
        world.addBeam(ln, rn, { kind: 'beam', breakStrain: 0.085 });
        world.addBeam(left[f - 1], rn, { kind: 'beam', breakStrain: 0.075 });
        world.addBeam(right[f - 1], ln, { kind: 'beam', breakStrain: 0.075 });
      } else {
        world.addBeam(ln, rn, { kind: 'beam', breakStrain: 0.085 });
      }
    }
    // Top platform + a lookout crate.
    var topY = baseY + floors * floorH;
    var plat = world.addNode(0, topY + 0.75, { tag: 'tower' });
    world.addBeam(left[floors], plat, { kind: 'beam', breakStrain: 0.085 });
    world.addBeam(right[floors], plat, { kind: 'beam', breakStrain: 0.085 });
    if (!partial) world.addCrate(0, topY + 1.5, 1.1);
    return { left: left, right: right, top: topY };
  }

  function PlacementController(world, hooks) {
    this.world = world;
    this.hooks = hooks || {};
    this.part = 'beam2';
    this.anchor = null; // node or null
    this.cursor = { x: 0, y: 0, valid: false };
  }

  PlacementController.prototype.setPart = function (id) {
    this.part = id;
    this.anchor = null;
    if (this.hooks.onPart) this.hooks.onPart(id);
  };

  PlacementController.prototype.beamLength = function () {
    return this.part === 'beam1' ? 1.0 : 2.0;
  };

  // Mouse position in the physics plane (z = 0).
  PlacementController.prototype.moveCursor = function (x, y) {
    this.cursor.x = x; this.cursor.y = y;
    this.cursor.valid = x > -22 && x < 22 && y > 0 && y < 24;
  };

  PlacementController.prototype.click = function (x, y) {
    var world = this.world;
    if (this.part === 'crate') {
      world.addCrate(x, Math.max(y, groundY(world, x) + 0.7), 1.2);
      if (this.hooks.onPlace) this.hooks.onPlace('crate');
      return true;
    }
    if (this.part === 'wheel') {
      world.addWheel(x, Math.max(y, groundY(world, x) + 0.9), 0.8);
      if (this.hooks.onPlace) this.hooks.onPlace('wheel');
      return true;
    }
    if (this.part === 'rope') {
      if (!this.anchor) {
        this.anchor = snapNode(world, x, y) || world.addNode(x, y, { tag: 'tower' });
        return true;
      }
      var end = snapNode(world, x, y, this.anchor) || world.addNode(x, y, { tag: 'tower' });
      world.addRope(this.anchor.x, this.anchor.y, end.x, end.y, 6);
      this.anchor = null;
      if (this.hooks.onPlace) this.hooks.onPlace('rope');
      return true;
    }
    // Beams: anchor then far end, length clamped to the part size.
    if (!this.anchor) {
      this.anchor = snapNode(world, x, y) || world.addNode(x, y, { tag: 'tower' });
      return true;
    }
    var len = this.beamLength();
    var dx = x - this.anchor.x, dy = y - this.anchor.y;
    var d = Math.hypot(dx, dy) || 0.0001;
    var cl = Math.min(d, len);
    var ex = this.anchor.x + (dx / d) * cl, ey = this.anchor.y + (dy / d) * cl;
    var endNode = snapNode(world, ex, ey, this.anchor);
    if (!endNode) endNode = world.addNode(ex, ey, { tag: 'tower' });
    world.addBeam(this.anchor, endNode, { kind: 'beam', breakStrain: 0.085 });
    this.anchor = null;
    if (this.hooks.onPlace) this.hooks.onPlace('beam');
    return true;
  };

  PlacementController.prototype.cancel = function () { this.anchor = null; };

  global.WreckwrightParts = {
    PARTS: PARTS, TEST_TOOLS: TEST_TOOLS,
    snapNode: snapNode, demoTower: demoTower,
    PlacementController: PlacementController
  };
})(typeof window !== 'undefined' ? window : globalThis);
