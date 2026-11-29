// WRECKWRIGHT — procedural canvas textures (seeded, deterministic).
// No image files are shipped: every material is painted here once at load.
(function (global) {
  'use strict';
  var THREE = global.THREE;

  function canvasTexture(size, painter, repeatX, repeatY) {
    var c = document.createElement('canvas');
    c.width = size; c.height = size;
    painter(c.getContext('2d'), size);
    var tex = new THREE.CanvasTexture(c);
    tex.wrapS = THREE.RepeatWrapping; tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(repeatX || 1, repeatY || 1);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = 4;
    return tex;
  }

  function speckle(ctx, size, rng, colors, n, maxR) {
    for (var i = 0; i < n; i++) {
      ctx.fillStyle = rng.pick(colors);
      ctx.globalAlpha = rng.range(0.08, 0.35);
      var r = rng.range(0.6, maxR || 2.2);
      ctx.beginPath();
      ctx.arc(rng.range(0, size), rng.range(0, size), r, 0, 6.2832);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
  }

  function woodTexture(rng) {
    return canvasTexture(256, function (ctx, s) {
      ctx.fillStyle = '#B07A3E'; ctx.fillRect(0, 0, s, s);
      // Long grain fibres along x.
      for (var i = 0; i < 90; i++) {
        var y = rng.range(0, s);
        ctx.strokeStyle = rng.pick(['#8A5A26', '#C8924F', '#9C6B30', '#7A4E20']);
        ctx.globalAlpha = rng.range(0.15, 0.5);
        ctx.lineWidth = rng.range(0.6, 2.4);
        ctx.beginPath();
        ctx.moveTo(0, y);
        for (var x = 0; x <= s; x += 16) ctx.lineTo(x, y + rng.range(-2.5, 2.5));
        ctx.stroke();
      }
      ctx.globalAlpha = 1;
      // A few knots.
      for (var k = 0; k < 4; k++) {
        var kx = rng.range(20, s - 20), ky = rng.range(20, s - 20);
        for (var r = 9; r > 1; r -= 2.5) {
          ctx.strokeStyle = '#7A4E20'; ctx.globalAlpha = 0.35;
          ctx.beginPath(); ctx.ellipse(kx, ky, r * 1.6, r, 0, 0, 6.2832); ctx.stroke();
        }
      }
      ctx.globalAlpha = 1;
      // Wear: darker near the two ends where clamps bite.
      var g = ctx.createLinearGradient(0, 0, s, 0);
      g.addColorStop(0, 'rgba(60,35,10,0.35)'); g.addColorStop(0.12, 'rgba(60,35,10,0)');
      g.addColorStop(0.88, 'rgba(60,35,10,0)'); g.addColorStop(1, 'rgba(60,35,10,0.35)');
      ctx.fillStyle = g; ctx.fillRect(0, 0, s, s);
    }, 1, 1);
  }

  function steelTexture(rng) {
    return canvasTexture(128, function (ctx, s) {
      ctx.fillStyle = '#6E7B8C'; ctx.fillRect(0, 0, s, s);
      for (var i = 0; i < 70; i++) {
        ctx.strokeStyle = rng.pick(['#55606E', '#8A97A8', '#4A545F']);
        ctx.globalAlpha = rng.range(0.2, 0.55);
        ctx.lineWidth = rng.range(0.5, 1.4);
        var x = rng.range(0, s), y = rng.range(0, s), a = rng.range(0, 6.2832), l = rng.range(6, 30);
        ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + Math.cos(a) * l, y + Math.sin(a) * l); ctx.stroke();
      }
      ctx.globalAlpha = 1;
      speckle(ctx, s, rng, ['#7A5A3A', '#8A6A45'], 26, 2.5); // rust freckles at joints
    }, 1, 1);
  }

  function concreteTexture(rng) {
    return canvasTexture(128, function (ctx, s) {
      ctx.fillStyle = '#9A938A'; ctx.fillRect(0, 0, s, s);
      speckle(ctx, s, rng, ['#7E776E', '#B0A89E', '#6E675F'], 420, 1.8);
      // Stains running down.
      for (var i = 0; i < 7; i++) {
        var x = rng.range(0, s);
        ctx.fillStyle = 'rgba(70,64,56,0.18)';
        ctx.fillRect(x, rng.range(0, s * 0.4), rng.range(2, 7), rng.range(20, 70));
      }
      // Steel edge frame, painted into the texture's border.
      ctx.strokeStyle = '#5C6672'; ctx.lineWidth = 7;
      ctx.strokeRect(3.5, 3.5, s - 7, s - 7);
      ctx.strokeStyle = 'rgba(255,255,255,0.18)'; ctx.lineWidth = 1.5;
      ctx.strokeRect(8, 8, s - 16, s - 16);
    }, 1, 1);
  }

  function dirtTexture(rng) {
    return canvasTexture(256, function (ctx, s) {
      ctx.fillStyle = '#77572F'; ctx.fillRect(0, 0, s, s);
      speckle(ctx, s, rng, ['#5E4423', '#8A6B3E', '#4A3517', '#9A7A4E'], 900, 2.6);
      // Dry grass tufts, sparse.
      for (var i = 0; i < 60; i++) {
        var x = rng.range(0, s), y = rng.range(0, s);
        ctx.strokeStyle = rng.pick(['#A89A5B', '#8F8448', '#C2B36A']);
        ctx.globalAlpha = rng.range(0.3, 0.7); ctx.lineWidth = 1;
        for (var b = 0; b < 4; b++) {
          ctx.beginPath(); ctx.moveTo(x, y);
          ctx.lineTo(x + rng.range(-3, 3), y - rng.range(3, 8)); ctx.stroke();
        }
      }
      ctx.globalAlpha = 1;
      // Wheel ruts of the crane, two dark arcs.
      ctx.strokeStyle = 'rgba(60,45,25,0.35)'; ctx.lineWidth = 9;
      ctx.beginPath(); ctx.arc(s * 0.3, s * 1.1, s * 0.55, 3.4, 4.4); ctx.stroke();
      ctx.beginPath(); ctx.arc(s * 0.3, s * 1.1, s * 0.62, 3.4, 4.4); ctx.stroke();
    }, 6, 6);
  }

  function buildTextures(seed) {
    var rng = global.WreckwrightRng.makeRng(seed);
    return {
      wood: woodTexture(rng),
      steel: steelTexture(rng),
      concrete: concreteTexture(rng),
      dirt: dirtTexture(rng)
    };
  }

  global.WreckwrightTextures = { buildTextures: buildTextures };
})(typeof window !== 'undefined' ? window : globalThis);
