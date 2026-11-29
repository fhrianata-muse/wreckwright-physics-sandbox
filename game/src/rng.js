// WRECKWRIGHT — seeded random + deterministic ground height.
// Every number the simulation or the world shape uses comes from here,
// so two runs with the same seed build byte-identical frames.
(function (global) {
  'use strict';

  function mulberry32(seed) {
    var a = seed >>> 0;
    return function () {
      a |= 0; a = (a + 0x6D2B79F5) | 0;
      var t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  function makeRng(seed) {
    var next = mulberry32(seed);
    return {
      next: next,
      range: function (a, b) { return a + (b - a) * next(); },
      int: function (a, b) { return Math.floor(a + (b - a + 1) * next()); },
      pick: function (arr) { return arr[Math.floor(next() * arr.length)]; },
      // Deterministic 1-D value noise in [-1, 1]; same input, same output.
      noise1: function (x) {
        var xi = Math.floor(x), xf = x - xi;
        var h0 = hashInt(xi), h1 = hashInt(xi + 1);
        var u = xf * xf * (3 - 2 * xf);
        return (h0 + (h1 - h0) * u) * 2 - 1;
      }
    };
  }

  function hashInt(n) {
    var h = (n | 0) * 374761393 + 668265263;
    h = (h ^ (h >> 13)) * 1274126177;
    return ((h ^ (h >> 16)) >>> 0) / 4294967296;
  }

  // Gentle yard undulation. The physics ground collision and the rendered
  // terrain mesh both call this exact function, so feet meet the floor.
  function groundHeight(x) {
    return 0.45 * Math.sin(x * 0.13 + 1.7)
      + 0.25 * Math.sin(x * 0.29 + 0.4)
      + 0.12 * Math.sin(x * 0.53 + 2.1);
  }

  function groundHeight2(x, z) {
    return groundHeight(x) + 0.16 * Math.sin(z * 0.4 + x * 0.2 + 0.9)
      + 0.08 * Math.sin(z * 0.9 - x * 0.35);
  }

  global.WreckwrightRng = { makeRng: makeRng, mulberry32: mulberry32, groundHeight: groundHeight, groundHeight2: groundHeight2 };
})(typeof window !== 'undefined' ? window : globalThis);
