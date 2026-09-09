/* hub-drag.js — resize kolumn + reorder kart */
(function () {
  'use strict';

  /* ══ CSS ═════════════════════════════════════════════════════ */
  var S = document.createElement('style');
  S.id = 'hub-drag-css';
  S.textContent = [
    '#pulpit-sprawy .sprawa-grid{position:relative}',
    /* Resize handle */
    '.__rh{position:absolute;top:0;bottom:0;width:20px;transform:translateX(-50%);',
    'cursor:col-resize;z-index:calc(var(--dn-warstwa-okno) + 7);display:flex;align-items:stretch;justify-content:center}',
    '.__rh-bar{width:3px;border-radius:var(--dn-r-xs);pointer-events:none;',
    'background:rgba(170,135,72,.35);transition:background .12s,width .12s}',
    '.__rh:hover .__rh-bar,.__rh.act .__rh-bar{background:var(--gold,#aa8748);width:5px}',
    /* Drag reorder — grab tylko na card-head TŁE, nie na przyciskach */
    '#pulpit-sprawy .ps-col .card .card-head{cursor:grab}',
    '#pulpit-sprawy .ps-col .card .card-head:active{cursor:grabbing}',
    '#pulpit-sprawy .ps-col .card .card-head button,',
    '#pulpit-sprawy .ps-col .card .card-head a,',
    '#pulpit-sprawy .ps-col .card .card-head .card-action{cursor:pointer!important}',
    /* Drop feedback */
    '.__drop-above{outline:2px dashed var(--gold,#aa8748)!important;outline-offset:3px}',
    '.__drop-below{outline:2px dashed var(--gold,#aa8748)!important;outline-offset:-3px}',
    '.dragging-card{opacity:.25;pointer-events:none}'
  ].join('');
  document.head.appendChild(S);

  /* ══ RESIZE ═══════════════════════════════════════════════════ */
  var GAP = 18;
  var _resizing = false;

  function placeHandles(grid) {
    if (_resizing) return;
    grid.querySelectorAll('.__rh').forEach(function (h) { h.remove(); });
    var cols = Array.from(grid.children).filter(function (el) { return el.classList.contains('ps-col'); });
    if (cols.length < 2) return;
    var gr = grid.getBoundingClientRect();
    if (gr.width < 50) return;

    cols.slice(0, -1).forEach(function (col, i) {
      var cr = col.getBoundingClientRect();
      if (!cr.width) return;
      var x = (cr.right - gr.left) + GAP / 2;
      var rh = document.createElement('div');
      rh.className = '__rh';
      rh.style.left = x + 'px';
      var bar = document.createElement('div');
      bar.className = '__rh-bar';
      rh.appendChild(bar);
      rh.addEventListener('mousedown', function (ev) { startResize(ev, grid, cols, i); });
      grid.appendChild(rh);
    });
  }

  function startResize(e, grid, cols, idx) {
    e.preventDefault();
    _resizing = true;
    var rh = e.currentTarget;
    rh.classList.add('act');
    var ws = cols.map(function (c) { return c.getBoundingClientRect().width; });
    var x0 = e.clientX, L0 = ws[idx], R0 = ws[idx + 1], total = L0 + R0;
    var MIN = 120;
    var savedSel = document.body.style.userSelect;
    document.body.style.userSelect = 'none';
    document.body.style.cursor = 'col-resize';

    function onMove(ev) {
      var dx = ev.clientX - x0;
      var nL = L0 + dx, nR = R0 - dx;
      if (nL < MIN) { nL = MIN; nR = total - MIN; }
      if (nR < MIN) { nR = MIN; nL = total - MIN; }
      ws[idx] = nL; ws[idx + 1] = nR;
      grid.style.gridTemplateColumns = ws.map(function (w) { return w + 'px'; }).join(' ');
    }
    function onUp() {
      document.removeEventListener('mousemove', onMove);
      document.removeEventListener('mouseup', onUp);
      document.body.style.userSelect = savedSel;
      document.body.style.cursor = '';
      rh.classList.remove('act');
      _resizing = false;
      setTimeout(function () { placeHandles(grid); }, 60);
    }
    document.addEventListener('mousemove', onMove);
    document.addEventListener('mouseup', onUp);
  }

  /* ══ DRAG REORDER ══════════════════════════════════════════ */
  var _dragged = null;

  function initCard(card) {
    if (card.__di) return; card.__di = true;
    var head = card.querySelector('.card-head');
    if (!head) return;

    head.addEventListener('mousedown', function (e) {
      if (e.target.closest('button,a,.card-action,[role="button"]')) return;
      card.draggable = true;
    });
    head.addEventListener('mouseup', function () {
      if (!_dragged) card.draggable = false;
    });
    card.addEventListener('dragstart', function (e) {
      if (!card.draggable) { e.preventDefault(); return; }
      _dragged = card;
      e.dataTransfer.effectAllowed = 'move';
      requestAnimationFrame(function () { card.classList.add('dragging-card'); });
    });
    card.addEventListener('dragend', function () {
      card.draggable = false;
      card.classList.remove('dragging-card');
      _dragged = null;
      clearMark();
    });
    card.addEventListener('dragover', function (e) {
      if (!_dragged || _dragged === card) return;
      e.preventDefault();
      clearMark();
      var r = card.getBoundingClientRect();
      card.classList.add(e.clientY < r.top + r.height / 2 ? '__drop-above' : '__drop-below');
    });
    card.addEventListener('dragleave', function (e) {
      if (!card.contains(e.relatedTarget)) clearMark(card);
    });
    card.addEventListener('drop', function (e) {
      e.preventDefault();
      var above = card.classList.contains('__drop-above');
      clearMark();
      if (!_dragged || _dragged === card) return;
      card.parentNode.insertBefore(_dragged, above ? card : card.nextSibling);
    });
  }

  function clearMark(el) {
    (el ? [el] : Array.from(document.querySelectorAll('.__drop-above,.__drop-below')))
      .forEach(function (x) { x.classList && x.classList.remove('__drop-above', '__drop-below'); });
  }

  /* ══ SCAN ══════════════════════════════════════════════════ */
  function scan() {
    document.querySelectorAll('#pulpit-sprawy .sprawa-grid').forEach(function (g) {
      placeHandles(g);
      if (!g.__ro) {
        g.__ro = true;
        new ResizeObserver(function () { if (!_resizing) placeHandles(g); }).observe(g);
      }
    });
    document.querySelectorAll('#pulpit-sprawy .ps-col .card').forEach(initCard);
  }

  /* ══ HOOKS ══════════════════════════════════════════════════ */

  /* Hook goTab — wywoływany przy każdej zmianie zakładki */
  function hookGoTab() {
    if (typeof window.goTab !== 'function') { setTimeout(hookGoTab, 300); return; }
    if (window.goTab.__dh) return;
    var orig = window.goTab;
    window.goTab = function (t) {
      var r = orig.apply(this, arguments);
      if (t && String(t).indexOf('pulpit') !== -1) setTimeout(scan, 180);
      return r;
    };
    window.goTab.__dh = true;
  }

  /* Hook renderPulpitSprawy — wywoływany przy zmianie sprawy */
  function hookRPS() {
    if (typeof window.renderPulpitSprawy !== 'function') { setTimeout(hookRPS, 300); return; }
    if (window.renderPulpitSprawy.__dh) return;
    var orig = window.renderPulpitSprawy;
    window.renderPulpitSprawy = function () {
      var r = orig.apply(this, arguments);
      setTimeout(scan, 200);
      return r;
    };
    window.renderPulpitSprawy.__dh = true;
  }

  /* IntersectionObserver — backup gdy grid staje się widoczny */
  function watchIO() {
    var grid = document.querySelector('#pulpit-sprawy .sprawa-grid');
    if (!grid) { setTimeout(watchIO, 500); return; }
    if (grid.__io) return; grid.__io = true;
    new IntersectionObserver(function (en) {
      if (en[0].isIntersecting) setTimeout(scan, 120);
    }, { threshold: 0.02 }).observe(grid);
  }

  window.addEventListener('resize', function () {
    if (!_resizing) document.querySelectorAll('#pulpit-sprawy .sprawa-grid').forEach(placeHandles);
  });

  hookGoTab();
  hookRPS();
  watchIO();
  setTimeout(scan, 700);
  window.__initDrag = scan;
})();
