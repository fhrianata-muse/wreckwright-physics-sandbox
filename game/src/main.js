// WRECKWRIGHT — entry point: read the URL, build the game.
// ?shot=1..4 renders one staged, deterministic frame and stops (the
// screenshot harness uses this). No parameters: the playable game.
(function (global) {
  'use strict';

  function param(name) {
    var m = new RegExp('[?&]' + name + '=([^&#]*)').exec(window.location.search);
    return m ? decodeURIComponent(m[1]) : null;
  }

  function boot() {
    var shot = parseInt(param('shot') || '0', 10) || 0;
    var seed = parseInt(param('seed') || '1337', 10) || 1337;
    var container = document.getElementById('ww-game');
    var game = new global.WreckwrightGame(container, {
      seed: seed,
      shot: shot,
      still: shot > 0
    });
    global.__wreckwright = game;
    if (shot > 0) {
      // One frame is rendered by setupShot already; expose the read flag.
      window.__ready = true;
    }
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
})(typeof window !== 'undefined' ? window : globalThis);
