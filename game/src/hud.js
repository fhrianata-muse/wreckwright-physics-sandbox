// WRECKWRIGHT — HUD: top bar (phase, height, score), bottom part toolbar,
// test tools, toasts. Plain DOM over the canvas so it stays crisp at any
// capture size and reads in a shrunken contact sheet.
(function (global) {
  'use strict';

  function el(tag, cls, text) {
    var e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text !== undefined) e.textContent = text;
    return e;
  }

  function Hud(root, callbacks) {
    this.cb = callbacks;
    this.root = root;

    var top = el('div', 'ww-top');
    this.titleEl = el('div', 'ww-title', 'WRECKWRIGHT');
    this.tagEl = el('div', 'ww-tag', 'Build it. Break it.');
    var titleWrap = el('div', 'ww-titlewrap');
    titleWrap.appendChild(this.titleEl); titleWrap.appendChild(this.tagEl);
    top.appendChild(titleWrap);

    this.phaseEl = el('div', 'ww-phase ww-phase-build', 'BUILD');
    top.appendChild(this.phaseEl);

    var stats = el('div', 'ww-stats');
    this.heightEl = el('div', 'ww-stat', 'HEIGHT 0.0 m');
    this.scoreEl = el('div', 'ww-stat', 'SCORE —');
    stats.appendChild(this.heightEl); stats.appendChild(this.scoreEl);
    top.appendChild(stats);

    var actions = el('div', 'ww-actions');
    this.testBtn = el('button', 'ww-btn ww-btn-primary', '▶ TEST');
    this.buildBtn = el('button', 'ww-btn', '↩ BUILD');
    this.demoBtn = el('button', 'ww-btn', 'DEMO TOWER');
    this.resetBtn = el('button', 'ww-btn', 'RESET');
    var self = this;
    this.testBtn.onclick = function () { self.cb.onTest(); };
    this.buildBtn.onclick = function () { self.cb.onBuild(); };
    this.demoBtn.onclick = function () { self.cb.onDemo(); };
    this.resetBtn.onclick = function () { self.cb.onReset(); };
    actions.appendChild(this.testBtn); actions.appendChild(this.buildBtn);
    actions.appendChild(this.demoBtn); actions.appendChild(this.resetBtn);
    top.appendChild(actions);
    root.appendChild(top);

    this.toastEl = el('div', 'ww-toast');
    root.appendChild(this.toastEl);

    var bar = el('div', 'ww-toolbar');
    this.partBtns = {};
    var parts = global.WreckwrightParts.PARTS;
    for (var i = 0; i < parts.length; i++) {
      (function (p) {
        var b = el('button', 'ww-part', p.name + '  [' + p.key + ']');
        b.onclick = function () { self.setPart(p.id); };
        self.partBtns[p.id] = b;
        bar.appendChild(b);
      })(parts[i]);
    }
    var sep = el('div', 'ww-sep');
    bar.appendChild(sep);
    this.toolBtns = {};
    var tools = global.WreckwrightParts.TEST_TOOLS;
    for (var j = 0; j < tools.length; j++) {
      (function (t) {
        var b = el('button', 'ww-part ww-tool', t.name + '  [' + t.key + ']');
        b.onclick = function () { self.cb.onTool(t.id); };
        self.toolBtns[t.id] = b;
        bar.appendChild(b);
      })(tools[j]);
    }
    root.appendChild(bar);

    var help = el('div', 'ww-help',
      'Click: place part (beams: click twice) • Drag ball to aim, release to swing • Right-drag: orbit • Wheel: zoom • T: test • R: reset');
    root.appendChild(help);

    this.diagEl = el('div', 'ww-diag', '');
    root.appendChild(this.diagEl);

    this.setPart('beam2');
    this.toastTimer = 0;
  }

  Hud.prototype.setPart = function (id) {
    for (var k in this.partBtns) this.partBtns[k].classList.toggle('ww-active', k === id);
    if (this.cb.onPart) this.cb.onPart(id);
  };

  Hud.prototype.setPhase = function (phase) {
    this.phaseEl.textContent = phase;
    this.phaseEl.className = 'ww-phase ' + (phase === 'TEST' ? 'ww-phase-test' : 'ww-phase-build');
    this.testBtn.disabled = phase === 'TEST';
    this.buildBtn.disabled = phase !== 'TEST';
  };

  Hud.prototype.setHeight = function (h) {
    this.heightEl.textContent = 'HEIGHT ' + h.toFixed(1) + ' m';
  };

  Hud.prototype.setScore = function (text) {
    this.scoreEl.textContent = 'SCORE ' + text;
  };

  Hud.prototype.setDiag = function (text) {
    this.diagEl.textContent = text;
  };

  Hud.prototype.toast = function (msg, ms) {
    this.toastEl.textContent = msg;
    this.toastEl.classList.add('ww-show');
    var self = this;
    clearTimeout(this.toastTimer);
    this.toastTimer = setTimeout(function () { self.toastEl.classList.remove('ww-show'); }, ms || 2600);
  };

  global.WreckwrightHud = Hud;
})(typeof window !== 'undefined' ? window : globalThis);
