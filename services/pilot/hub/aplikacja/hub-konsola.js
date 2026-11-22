// Copyright (c) 2026 Danaco Official | Danaco Holding Group Sp. z o.o. All rights reserved.
// Use is subject to license terms: see the LICENSE file or https://www.danaco-group.pl
// https://github.com/DanacoOfficial | support@danaco-group.pl
/* hub-konsola.js — pasek kart nad bocznym panelem czatu (#dcz-panel).
   Karty sa izolowane: osobny watek, sesja, konto i endpoint. Karta Harveya
   idzie mostkiem window.__DANACO_HARVEY__, karta Pilota przez /api/eadmin.
   Rodzaje kart, konta, endpointy i klucze localStorage opisuje
   danaco-pilot/konsola-kart-hub.md. */
(function () {
  'use strict';
  if (window.__DANACO_KONSOLA__) return;
  window.__DANACO_KONSOLA__ = true;

  var KEY = 'danaco_konsola_v1';
  var KEY_SZER = 'danaco_konsola_szer_v1';
  var EADMIN_KATALOG_DOMYSLNY = '/danaco-server/danaco-projects';
  var EADMIN_MODELE = [['', 'Domyślny'], ['haiku', 'Haiku'], ['sonnet', 'Sonnet'],
                       ['opus', 'Opus'], ['fable', 'Fable']];

  /* narzędzia DOM */
  function el(tag, cls, txt) {
    var n = document.createElement(tag);
    if (cls) n.className = cls;
    if (txt !== undefined) n.textContent = txt;
    return n;
  }
  function esk(t) {
    return String(t == null ? '' : t)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  }
  // ikony SVG w standardzie Danaco (stroke currentColor, 1.7)
  var IK = {
    plus: '<line x1="12" y1="5" x2="12" y2="19"/><line x1="5" y1="12" x2="19" y2="12"/>',
    zamknij: '<line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/>',
    olowek: '<path d="M12 20h9"/><path d="M16.5 3.5a2.12 2.12 0 0 1 3 3L7 19l-4 1 1-4 12.5-12.5z"/>',
    pobierz: '<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" y1="15" x2="12" y2="3"/>',
    stop: '<rect x="6" y="6" width="12" height="12" rx="1.5"/>',
    rozwin: '<polyline points="15 3 21 3 21 9"/><polyline points="9 21 3 21 3 15"/><line x1="21" y1="3" x2="14" y2="10"/><line x1="3" y1="21" x2="10" y2="14"/>',
    harvey: '<path d="M4 12a8 8 0 0 1 16 0"/><circle cx="12" cy="8" r="3.2"/><path d="M6 20a6 6 0 0 1 12 0"/>',
    eadmin: '<rect x="2" y="4" width="20" height="14" rx="2"/><polyline points="6 9 9 12 6 15"/><line x1="11" y1="15" x2="16" y2="15"/>',
    serwer: '<rect x="3" y="4" width="18" height="7" rx="1.5"/><rect x="3" y="13" width="18" height="7" rx="1.5"/><line x1="7" y1="7.5" x2="7.02" y2="7.5"/><line x1="7" y1="16.5" x2="7.02" y2="16.5"/>',
    galaz: '<line x1="6" y1="3" x2="6" y2="15"/><circle cx="18" cy="6" r="3"/><circle cx="6" cy="18" r="3"/><path d="M18 9a9 9 0 0 1-9 9"/>',
    lista: '<line x1="8" y1="6" x2="21" y2="6"/><line x1="8" y1="12" x2="21" y2="12"/><line x1="8" y1="18" x2="21" y2="18"/><line x1="3" y1="6" x2="3.02" y2="6"/><line x1="3" y1="12" x2="3.02" y2="12"/><line x1="3" y1="18" x2="3.02" y2="18"/>',
    wstecz: '<polyline points="15 18 9 12 15 6"/>'
  };
  function ik(nazwa, cls) {
    var sp = el('span', 'dck-ik' + (cls ? ' ' + cls : ''));
    sp.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" '
      + 'stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" '
      + 'aria-hidden="true">' + (IK[nazwa] || '') + '</svg>';
    return sp;
  }

  /* magazyn kart: Danaco Pilot + otwarte zakładki rozmów Harveya */
  function wczytaj() {
    try {
      var m = JSON.parse(localStorage.getItem(KEY) || 'null');
      if (m && typeof m === 'object') {
        return {
          eadmin: Array.isArray(m.eadmin) ? m.eadmin.map(normEa) : [],
          // otwarte zakładki Harveya (lista id rozmów); null → migracja
          // w init(): wszystkie istniejące rozmowy dostają zakładki
          harvey_karty: Array.isArray(m.harvey_karty)
            ? m.harvey_karty.filter(function (x) { return typeof x === 'string' && x; })
            : null,
          aktywny: (m.aktywny && m.aktywny.typ) ? m.aktywny : { typ: 'harvey', id: '' }
        };
      }
    } catch (_) { /* uszkodzony magazyn */ }
    return { eadmin: [], harvey_karty: null, aktywny: { typ: 'harvey', id: '' } };
  }
  function normEa(t, i) {
    t = t || {};
    var u = t.uprawnienia || {};
    return {
      id: (typeof t.id === 'string' && t.id) ? t.id : ('e' + Date.now().toString(36) + i),
      tytul: (typeof t.tytul === 'string' && t.tytul.trim()) ? t.tytul : ('Danaco Pilot ' + (i + 1)),
      sesja: typeof t.sesja === 'string' ? t.sesja : null,
      katalog: typeof t.katalog === 'string' && t.katalog ? t.katalog : EADMIN_KATALOG_DOMYSLNY,
      uprawnienia: { zapis: !!u.zapis, powloka: !!u.powloka, serwery_ssh: !!u.serwery_ssh },
      model: typeof t.model === 'string' ? t.model : '',
      wpisy: Array.isArray(t.wpisy) ? t.wpisy.slice(-400) : []
    };
  }
  var store = wczytaj();
  function save() {
    try { localStorage.setItem(KEY, JSON.stringify(store)); } catch(_){ window.__danacoUsterka && window.__danacoUsterka(_, 'hub-konsola.js:84'); }
  }
  var eaBieg = {};   // tabId → { trwa, id_biegu, zrodlo, start, tabId, wpisModelu }

  /* start: czekaj na panel Harveya + mostek */
  function gotowe() {
    return document.getElementById('dcz-panel') && window.__DANACO_HARVEY__;
  }
  function start(prob) {
    if (!gotowe()) { if (prob > 200) return; setTimeout(function () { start(prob + 1); }, 120); return; }
    try { init(); } catch (e) { console.error('[konsola] init', e); }
  }
  // UWAGA: bootstrap start() jest wywoływany na KOŃCU IIFE — dzięki temu
  // wszystkie deklaracje modułu (m.in. `var szer`) są już zainicjalizowane,
  // zanim init() może wykonać się synchronicznie (defer: hub-czat już gotowy).

  var panel, H, tabbar, tabsWrap, btnPlus, pane, eaTransk, eaInput, eaBtn, eaCzas;
  var eaKatalogInput, eaModelSel, eaStatusDot, eaZegar = null, eaStatusPobrany = false;

  function init() {
    panel = document.getElementById('dcz-panel');
    H = window.__DANACO_HARVEY__;
    // SESJE: migracja magazynu — brak listy zakładek (starszy zapis) →
    // wszystkie istniejące rozmowy Harveya dostają zakładki (stan sprzed zmiany)
    if (!Array.isArray(store.harvey_karty))
      store.harvey_karty = H.lista().map(function (r) { return r.id; });
    przytnijKarty();
    if (store.aktywny.typ === 'harvey') store.aktywny.id = H.aktywnaId();
    save();
    wstrzyknijCss();
    budujTabbar();
    budujEadminPane();
    ukryjRedundancje();
    ustawSzerokosc();
    ustawTrybWidoku();
    renderTabbar();
    // SESJE: dwukierunkowa synchronizacja — hub-czat.js powiadamia o zmianach
    // rozmów (pigułka/menu rozmów, nowe, rename, usunięcia, koniec biegu)
    if (typeof H.onZmiana === 'function') H.onZmiana(naZmianeHarveya);
    petla();
  }

  /* SESJE: reakcja na zdarzenia mostka __DANACO_HARVEY__ */
  function naZmianeHarveya(zd) {
    zd = zd || {};
    przytnijKarty();
    if (zd.rodzaj === 'aktywna' || zd.rodzaj === 'nowa' || zd.rodzaj === 'wspolna') {
      // przełączenie/nowa rozmowa po stronie czatu (pigułka, menu, konsola) —
      // otwórz/podświetl właściwą kartę i pokaż widok Harveya
      otworzKarteHarvey(H.aktywnaId());
    } else if (zd.rodzaj === 'usun' && store.aktywny.typ === 'harvey'
        && store.aktywny.id === zd.id) {
      // usunięto rozmowę aktywnej zakładki — podążaj za nową aktywną rozmową
      otworzKarteHarvey(H.aktywnaId());
    }
    save();
    renderTabbar(true);
  }
  /* SESJE: zakładki wskazujące usunięte rozmowy — precz z listy */
  function przytnijKarty() {
    var jest = {};
    H.lista().forEach(function (r) { jest[r.id] = true; });
    store.harvey_karty = store.harvey_karty.filter(function (id) { return !!jest[id]; });
  }
  /* SESJE: dopisz zakładkę rozmowy (bez duplikatu) + podświetl (bez przelacz) */
  function otworzKarteHarvey(id) {
    if (!id) return;
    if (store.harvey_karty.indexOf(id) < 0) store.harvey_karty.push(id);
    store.aktywny = { typ: 'harvey', id: id };
    pokazHarvey();
    save();
  }
  function nazwaRozmowy(id) {
    var w = H.lista().filter(function (r) { return r.id === id; })[0];
    return w ? w.nazwa : '(rozmowa usunięta)';
  }

  /* style konsoli */
  function wstrzyknijCss() {
    if (document.getElementById('dck-css')) return;
    var s = document.createElement('style'); s.id = 'dck-css';
    s.textContent = `
    /* panel: bez animacji szerokości podczas przeciągania uchwytem */
    #dcz-panel.dck-dragowanie{transition:none!important}
    /* uchwyt zmiany szerokości (lewa krawędź panelu) */
    #dck-uchwyt{position:absolute;left:0;top:0;bottom:0;width:7px;cursor:col-resize;
      z-index:var(--dn-warstwa-panel);background:transparent;display:none}
    #dcz-panel.open #dck-uchwyt{display:block}
    #dck-uchwyt::after{content:'';position:absolute;left:2px;top:50%;transform:translateY(-50%);
      width:3px;height:46px;border-radius:var(--dn-r-xs);background:var(--border,#E8E6E2);transition:background .15s}
    #dck-uchwyt:hover::after,#dcz-panel.dck-dragowanie #dck-uchwyt::after{background:var(--gold,#B5A17C)}

    /* SESJE: pigułka rozmów zostaje widoczna (pełna lista rozmów — także
       spoza zakładek — oraz usuwanie); chowana tylko w trybie Danaco Pilot */
    #dcz-panel.dcz-tryb-eadmin .dcz-rozmowa-pill{display:none!important}
    #dcz-panel.dcz-tryb-eadmin .dck-harvey-only{display:none!important}

    /* GÓRNY PASEK KART (jak w przeglądarce) */
    #dck-tabbar{display:flex;align-items:stretch;gap:0;min-width:390px;
      border-bottom:1px solid var(--border,#E8E6E2);
      background:linear-gradient(180deg,var(--surface,#F3F3F1) 0%,var(--card,#FFF) 100%);
      padding:6px 6px 0}
    #dck-tabs{display:flex;align-items:stretch;gap:4px;flex:1;overflow-x:auto;
      overflow-y:hidden;scrollbar-width:thin}
    #dck-tabs::-webkit-scrollbar{height:4px}
    #dck-tabs::-webkit-scrollbar-thumb{background:rgba(150,118,42,.22);border-radius:var(--dn-r-xs)}
    .dck-tab{display:flex;align-items:center;gap:6px;flex-shrink:0;max-width:210px;
      border:1px solid var(--border,#E8E6E2);border-bottom:none;background:var(--surface,#F3F3F1);
      color:var(--text-3,#6E6E7A);border-radius:var(--dn-r-sm) var(--dn-r-sm) 0 0;padding:7px 9px 8px;cursor:pointer;
      font:600 var(--dn-fs-sm) var(--ff,'Inter',sans-serif);position:relative;top:1px;transition: background-color .14s, border-color .14s, color .14s, box-shadow .14s, opacity .14s, transform .14s, filter .14s}
    .dck-tab:hover{background:var(--gold-ghost,#F7F5F0);color:var(--gold-dark,#8A7A58)}
    .dck-tab.aktywna{background:var(--card,#FFF);color:var(--text,#1A1A24);
      border-color:var(--border,#E8E6E2);border-bottom:1px solid var(--card,#FFF);
      box-shadow:0 -2px 6px rgba(0,0,0,.03)}
    .dck-tab .dck-typ{display:inline-flex;width:16px;height:16px;flex-shrink:0}
    .dck-tab.harvey .dck-typ{color:var(--gold-dark,#8A7A58)}
    .dck-tab.eadmin .dck-typ{color:var(--steel,#4A5A6A)}
    .dck-tab .dck-nz{overflow:hidden;text-overflow:ellipsis;white-space:nowrap;max-width:120px}
    .dck-tab .dck-busy{width:6px;height:6px;border-radius:50%;background:var(--gold,#B5A17C);
      animation:dckBusy 1s infinite ease-in-out;flex-shrink:0}
    @keyframes dckBusy{0%,100%{opacity:.3}50%{opacity:1}}
    /* SESJE: bieg wstrzymany — kropka bez pulsu */
    .dck-tab .dck-busy.pauza{animation:none;opacity:.85;background:var(--steel,#4A5A6A)}
    /* SESJE: nieprzeczytana odpowiedź w nieaktywnej rozmowie */
    .dck-tab .dck-nowe{width:7px;height:7px;border-radius:50%;flex-shrink:0;
      background:var(--green,#4A7A60);box-shadow:0 0 0 2.5px rgba(74,122,96,.18)}
    /* SESJE: znaczek rozmowy wspólnej (odgałęzienie) */
    .dck-tab .dck-galaz{display:inline-flex;width:12px;height:12px;flex-shrink:0;
      color:var(--gold-dark,#8A7A58);opacity:.85}
    .dck-tab .dck-galaz svg{width:100%;height:100%}
    .dck-tab .dck-nrz{border:none;background:none;cursor:pointer;color:var(--text-4,#9A9AA2);
      padding:1px;border-radius:var(--dn-r-xs);line-height:0;display:none}
    .dck-tab:hover .dck-nrz,.dck-tab.aktywna .dck-nrz{display:inline-flex}
    .dck-tab .dck-nrz:hover{color:var(--gold-dark,#8A7A58);background:var(--gold-ghost,#F7F5F0)}
    .dck-tab .dck-nrz.usun:hover{color:var(--red,#A04040);background:#FBF1F1}
    .dck-ik{display:inline-flex;width:16px;height:16px;flex-shrink:0}
    .dck-ik svg{width:100%;height:100%}
    .dck-ik.s12{width:12px;height:12px}
    .dck-ik.s14{width:14px;height:14px}
    #dck-plus{flex-shrink:0;border:1px dashed var(--border,#E8E6E2);background:none;
      color:var(--text-3,#6E6E7A);cursor:pointer;border-radius:var(--dn-r-sm);width:32px;
      margin:0 2px 5px;display:flex;align-items:center;justify-content:center;transition: background-color .14s, border-color .14s, color .14s, box-shadow .14s, opacity .14s, transform .14s, filter .14s}
    #dck-plus:hover{border-color:var(--gold,#B5A17C);color:var(--gold-dark,#8A7A58);
      background:var(--gold-ghost,#F7F5F0)}

    /* menu wyboru typu nowej karty */
    .dck-menu{position:fixed;z-index:calc(var(--dn-warstwa-okno) + 2);min-width:230px;background:var(--card,#FFF);
      border:1px solid var(--border,#E8E6E2);border-radius:var(--dn-r-md);
      box-shadow:0 12px 36px rgba(0,0,0,.16);padding:6px}
    .dck-menu-tytul{font-family:var(--ff-s,'Cormorant Garamond',serif);font-size:var(--dn-fs-md);
      font-weight:600;color:var(--text,#1A1A24);padding:6px 10px 5px;
      border-bottom:1px solid var(--border-subtle,#EDEDEB);margin-bottom:5px}
    .dck-menu-poz{display:flex;align-items:flex-start;gap:9px;width:100%;border:none;
      background:none;cursor:pointer;text-align:left;border-radius:var(--dn-r-sm);padding:9px 10px;
      font:500 var(--dn-fs-sm) var(--ff,'Inter',sans-serif);color:var(--text-2,#4A4A56);transition:background .12s}
    .dck-menu-poz:hover{background:var(--gold-ghost,#F7F5F0);color:var(--gold-dark,#8A7A58)}
    .dck-menu-poz .dck-ik{margin-top:1px}
    .dck-menu-poz small{display:block;color:var(--text-4,#9A9AA2);font-weight:400;font-size:var(--dn-fs-xs);margin-top:2px}

    /* PANEL DANACO PILOTA (wariant uproszczony) */
    #dcz-eadmin-pane{display:none;flex:1;flex-direction:column;min-width:390px;overflow:hidden}
    #dcz-panel.dcz-tryb-eadmin #dcz-eadmin-pane{display:flex}
    #dcz-panel.dcz-tryb-eadmin > .dcz-pasek,
    #dcz-panel.dcz-tryb-eadmin > .dcz-okna-host,
    #dcz-panel.dcz-tryb-eadmin > .dcz-lista,
    #dcz-panel.dcz-tryb-eadmin > .dcz-komp{display:none!important}
    .dck-ea-toolbar{display:flex;align-items:center;gap:7px;flex-wrap:wrap;padding:9px 14px;
      border-bottom:1px solid var(--border-subtle,#EDEDEB);
      background:linear-gradient(180deg,var(--gold-ghost,#F7F5F0) 0%,var(--card,#FFF) 100%)}
    .dck-ea-kat{display:flex;align-items:center;gap:4px;flex:1;min-width:180px}
    .dck-ea-kat input{flex:1;min-width:90px;border:1px solid var(--border,#E8E6E2);border-radius:var(--dn-r-sm);
      padding:5px 9px;font:400 var(--dn-fs-sm) var(--ff-m,'JetBrains Mono',monospace);
      color:var(--text,#1A1A24);background:var(--card,#FFF);outline:none}
    .dck-ea-kat input:focus{border-color:var(--gold,#B5A17C)}
    .dck-ea-kat button{border:1px solid var(--border,#E8E6E2);background:var(--card,#FFF);
      color:var(--text-3,#6E6E7A);border-radius:var(--dn-r-sm);padding:5px 9px;cursor:pointer;
      font:600 var(--dn-fs-xs) var(--ff,'Inter',sans-serif)}
    .dck-ea-kat button:hover{border-color:var(--gold,#B5A17C);color:var(--gold-dark,#8A7A58)}
    .dck-ea-perms{display:flex;gap:3px;padding:2px;border:1px solid var(--border,#E8E6E2);
      border-radius:var(--dn-r-md);background:var(--surface,#F3F3F1)}
    .dck-perm{border:none;background:none;cursor:pointer;border-radius:var(--dn-r-md);padding:3px 9px;
      font:700 var(--dn-fs-xs) var(--ff,'Inter',sans-serif);color:var(--text-3,#6E6E7A);
      letter-spacing:.03em;transition: background-color .12s, border-color .12s, color .12s, box-shadow .12s, opacity .12s, transform .12s, filter .12s}
    .dck-perm:hover{color:var(--gold-dark,#8A7A58)}
    .dck-perm.wl{background:var(--gold,#B5A17C);color:var(--forest,#0C1F14)}
    .dck-perm.wl.risky{background:#7A2E2E;color:#F2E2E2}
    .dck-ea-model{border:1px solid var(--border,#E8E6E2);border-radius:var(--dn-r-sm);padding:4px 6px;
      font:600 var(--dn-fs-xs) var(--ff,'Inter',sans-serif);color:var(--text-2,#4A4A56);background:var(--card,#FFF);cursor:pointer}
    .dck-ea-pelne{display:inline-flex;align-items:center;gap:4px;text-decoration:none;
      border:1px solid var(--border,#E8E6E2);border-radius:var(--dn-r-sm);padding:4px 9px;
      font:600 var(--dn-fs-xs) var(--ff,'Inter',sans-serif);color:var(--gold-dark,#8A7A58);background:var(--card,#FFF)}
    .dck-ea-pelne:hover{border-color:var(--gold,#B5A17C);background:var(--gold-ghost,#F7F5F0)}
    .dck-ea-dot{width:8px;height:8px;border-radius:50%;background:var(--plat-300,#D0D0D6);flex-shrink:0}
    .dck-ea-dot.ok{background:var(--green,#4A7A60)}
    .dck-ea-dot.err{background:var(--red,#A04040)}

    #dcz-eadmin-pane .dck-ea-transkrypt{flex:1;overflow-y:auto;padding:16px 16px 8px;
      display:flex;flex-direction:column;gap:11px;scroll-behavior:smooth}
    .dck-ea-transkrypt::-webkit-scrollbar{width:5px}
    .dck-ea-transkrypt::-webkit-scrollbar-thumb{background:rgba(150,118,42,.22);border-radius:var(--dn-r-xs)}
    .dck-ea-op{align-self:flex-end;max-width:88%;background:var(--forest,#0C1F14);color:#fff;
      padding:9px 13px;border-radius:var(--dn-r-lg);border-bottom-right-radius:var(--dn-r-xs);
      font:400 var(--dn-fs-base)/1.5 var(--ff,'Inter',sans-serif);white-space:pre-wrap;word-wrap:break-word}
    .dck-ea-info{align-self:center;color:var(--text-4,#9A9AA2);font:italic 400 var(--dn-fs-sm) var(--ff,'Inter',sans-serif)}
    .dck-ea-model-wpis{align-self:flex-start;max-width:94%;background:var(--surface,#F3F3F1);
      border:1px solid var(--border-subtle,#EDEDEB);border-radius:var(--dn-r-lg);border-bottom-left-radius:var(--dn-r-xs);
      padding:10px 13px;font:400 var(--dn-fs-base)/1.55 var(--ff,'Inter',sans-serif);color:var(--text,#1A1A24);
      width:100%;box-sizing:border-box}
    .dck-ea-nag{display:flex;align-items:center;gap:6px;font:700 var(--dn-fs-xs) var(--ff,'Inter',sans-serif);
      letter-spacing:.05em;text-transform:uppercase;color:var(--steel,#4A5A6A);margin-bottom:6px}
    .dck-ea-tresc p{margin:0 0 7px}.dck-ea-tresc p:last-child{margin:0}
    .dck-ea-tresc h1,.dck-ea-tresc h2,.dck-ea-tresc h3{font-family:var(--ff-s,'Cormorant Garamond',serif);
      margin:6px 0 4px;color:var(--text,#1A1A24)}
    .dck-ea-tresc code{font-family:var(--ff-m,'JetBrains Mono',monospace);font-size:var(--dn-fs-sm);
      background:var(--gold-ghost,#F7F5F0);border-radius:var(--dn-r-xs);padding:1px 4px}
    .dck-ea-tresc pre{background:var(--forest,#0C1F14);color:var(--gold-light,#E0D0A8);
      border-radius:var(--dn-r-sm);padding:10px 12px;overflow-x:auto;margin:6px 0}
    .dck-ea-tresc pre code{background:none;color:inherit;font-size:var(--dn-fs-sm)}
    .dck-ea-dzial{border:1px solid var(--border-subtle,#EDEDEB);border-radius:var(--dn-r-sm);
      margin:5px 0;overflow:hidden;background:var(--card,#FFF)}
    .dck-ea-dzial summary{cursor:pointer;padding:5px 9px;font:600 var(--dn-fs-xs) var(--ff,'Inter',sans-serif);
      color:var(--text-2,#4A4A56);display:flex;gap:6px;align-items:baseline;list-style:none}
    .dck-ea-dzial summary::-webkit-details-marker{display:none}
    .dck-ea-dzial .narz{color:var(--steel,#4A5A6A);font-weight:700}
    .dck-ea-dzial .arg{color:var(--text-4,#9A9AA2);font-family:var(--ff-m,'JetBrains Mono',monospace);
      font-size:var(--dn-fs-xs);overflow:hidden;text-overflow:ellipsis;white-space:nowrap;flex:1}
    .dck-ea-dzial .wyn{padding:6px 9px;border-top:1px solid var(--border-subtle,#EDEDEB);
      font:400 var(--dn-fs-xs)/1.5 var(--ff-m,'JetBrains Mono',monospace);color:var(--text-3,#6E6E7A);
      white-space:pre-wrap;word-break:break-word;max-height:180px;overflow-y:auto}
    .dck-ea-dzial .wyn.czeka{color:var(--gold-dark,#8A7A58);font-style:italic}
    .dck-ea-dzial .wyn.blad{color:var(--red,#A04040)}
    .dck-ea-stopka{margin-top:6px;font:500 var(--dn-fs-xs) var(--ff,'Inter',sans-serif);color:var(--gold-dark,#8A7A58)}
    .dck-ea-pliki{display:flex;gap:5px;flex-wrap:wrap;margin-top:6px}
    .dck-ea-plik{display:inline-flex;align-items:center;gap:4px;text-decoration:none;
      font:500 var(--dn-fs-xs) var(--ff-m,'JetBrains Mono',monospace);color:var(--gold-dark,#8A7A58);
      background:var(--gold-ghost,#F7F5F0);border:1px solid var(--border,#E8E6E2);border-radius:var(--dn-r-sm);
      padding:2px 8px;max-width:230px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
    .dck-ea-plik:hover{background:var(--gold,#B5A17C);color:var(--forest,#0C1F14);border-color:var(--gold,#B5A17C)}
    .dck-ea-migacz{display:inline-block;width:7px;height:14px;background:var(--gold,#B5A17C);
      vertical-align:-2px;animation:dckMig 1s steps(2) infinite;margin-left:2px}
    @keyframes dckMig{0%,100%{opacity:1}50%{opacity:0}}
    .dck-ea-pusty{margin:auto;text-align:center;color:var(--text-4,#9A9AA2);
      font:400 var(--dn-fs-base) var(--ff,'Inter',sans-serif);padding:22px;line-height:1.7}
    .dck-ea-pusty b{display:block;font-family:var(--ff-s,'Cormorant Garamond',serif);font-size:var(--dn-fs-lg);
      color:var(--text-2,#4A4A56);margin-bottom:4px}

    .dck-ea-komp{display:flex;flex-direction:column;gap:7px;padding:11px 14px 13px;
      border-top:1px solid var(--border-subtle,#EDEDEB);background:var(--card,#FFF)}
    .dck-ea-komp textarea{width:100%;box-sizing:border-box;resize:none;border:1px solid var(--border,#E8E6E2);
      border-radius:var(--dn-r-md);padding:11px 13px;font:400 var(--dn-fs-base)/1.55 var(--ff,'Inter',sans-serif);
      color:var(--text,#1A1A24);background:var(--card,#FFF);outline:none;min-height:70px}
    .dck-ea-komp textarea:focus{border-color:var(--gold,#B5A17C);box-shadow:0 0 0 3px rgba(181,161,124,.12)}
    .dck-ea-komp-pasek{display:flex;align-items:center;gap:8px}
    .dck-ea-czas{font:600 var(--dn-fs-xs) var(--ff-m,'JetBrains Mono',monospace);color:var(--gold-dark,#8A7A58);display:none}
    .dck-ea-komp-spacer{flex:1}
    .dck-ea-wyslij{border:none;border-radius:var(--dn-r-md);background:var(--forest,#0C1F14);color:var(--gold-light,#E0D0A8);
      font:600 var(--dn-fs-base) var(--ff,'Inter',sans-serif);padding:8px 18px;cursor:pointer;height:32px;
      display:inline-flex;align-items:center;gap:6px}
    .dck-ea-wyslij:hover{background:var(--forest-2,#1A4D2E)}
    .dck-ea-wyslij.stop{background:#7A2E2E;color:#F2E2E2}
    .dck-ea-wyslij.stop:hover{background:var(--red,#A04040)}
    `;
    document.head.appendChild(s);
  }

  /* pasek kart + uchwyt szerokości */
  function budujTabbar() {
    tabbar = el('div'); tabbar.id = 'dck-tabbar';
    tabsWrap = el('div'); tabsWrap.id = 'dck-tabs';
    btnPlus = el('button'); btnPlus.id = 'dck-plus'; btnPlus.type = 'button';
    btnPlus.title = 'Nowa karta — Harvey albo Danaco Pilot';
    btnPlus.appendChild(ik('plus', 's14'));
    btnPlus.addEventListener('click', function (e) { e.stopPropagation(); menuNowa(); });
    tabbar.appendChild(tabsWrap);
    tabbar.appendChild(btnPlus);
    panel.insertBefore(tabbar, panel.firstChild);

    // uchwyt zmiany szerokości
    var uchwyt = el('div'); uchwyt.id = 'dck-uchwyt';
    uchwyt.title = 'Przeciągnij, aby zmienić szerokość konsoli';
    panel.appendChild(uchwyt);
    var drag = false;
    uchwyt.addEventListener('pointerdown', function (e) {
      if (!panel.classList.contains('open')) return;
      drag = true; panel.classList.add('dck-dragowanie');
      document.body.style.userSelect = 'none';
      try { uchwyt.setPointerCapture(e.pointerId); } catch(_){ window.__danacoUsterka && window.__danacoUsterka(_, 'hub-konsola.js:370'); }
      e.preventDefault();
    });
    window.addEventListener('pointermove', function (e) {
      if (!drag) return;
      var rect = panel.getBoundingClientRect();
      szer = clampSzer(rect.right - e.clientX);
      panel.style.width = szer + 'px';
    });
    window.addEventListener('pointerup', function (e) {
      if (!drag) return;
      drag = false; panel.classList.remove('dck-dragowanie');
      document.body.style.userSelect = '';
      try { uchwyt.releasePointerCapture(e.pointerId); } catch(_){ window.__danacoUsterka && window.__danacoUsterka(_, 'hub-konsola.js:383'); }
      try { localStorage.setItem(KEY_SZER, String(szer)); } catch(_){ window.__danacoUsterka && window.__danacoUsterka(_, 'hub-konsola.js:384'); }
    });
    // gdy panel się otwiera (klasa .open dokładana przez hub-czat) — zastosuj szer.
    var obs = new MutationObserver(function () {
      if (panel.classList.contains('open')) { szer = clampSzer(szer); panel.style.width = szer + 'px'; }
      else { panel.style.width = ''; }
    });
    obs.observe(panel, { attributes: true, attributeFilter: ['class'] });
    window.addEventListener('resize', function () {
      if (panel.classList.contains('open')) { szer = clampSzer(szer); panel.style.width = szer + 'px'; }
    });
  }

  var szer = 0;
  function domyslnaSzer() {
    return Math.max(Math.round(window.innerWidth / 3), 460);   // ≥ 1/3 ekranu
  }
  function clampSzer(v) {
    return Math.max(360, Math.min(Math.round(window.innerWidth * 0.92), Math.round(v || 0)));
  }
  function ustawSzerokosc() {
    var zap = parseInt(localStorage.getItem(KEY_SZER) || '', 10);
    szer = (!zap || isNaN(zap)) ? domyslnaSzer() : zap;
    szer = clampSzer(szer);
    if (panel.classList.contains('open')) panel.style.width = szer + 'px';
  }

  function ukryjRedundancje() {
    // SESJE: pigułka rozmów zostaje (lista rozmów spoza zakładek, usuwanie);
    // przyciski Harvey-only (Funkcje, Ustawienia) i pigułkę chowa CSS
    // wyłącznie w trybie Danaco Pilot.
    try {
      var przyciski = panel.querySelectorAll('.dcz-head .dcz-ikona');
      Array.prototype.forEach.call(przyciski, function (b) {
        var tt = b.getAttribute('title') || '';
        if (tt.indexOf('Funkcje') >= 0 || tt.indexOf('Ustawienia') >= 0) b.classList.add('dck-harvey-only');
      });
    } catch(_){ window.__danacoUsterka && window.__danacoUsterka(_, 'hub-konsola.js:421'); }
  }

  /* render pasa kart */
  var ostatniPodpis = '';
  function podpisStanu() {
    var h = store.harvey_karty.join(',') + '§' + H.lista().map(function (r) {
      return r.id + ':' + r.nazwa + ':' + (r.zajety ? 1 : 0)
        + (r.wstrzymany ? 'p' : '') + (r.nowe ? 'n' : '');
    }).join('|');
    var e = store.eadmin.map(function (t) { return t.id + ':' + t.tytul + ':' + ((eaBieg[t.id] && eaBieg[t.id].trwa) ? 1 : 0); }).join('|');
    return h + '#' + e + '#' + store.aktywny.typ + ':' + store.aktywny.id + ':' + H.aktywnaId();
  }
  function renderTabbar(force) {
    var podpis = podpisStanu();
    if (!force && podpis === ostatniPodpis) return;
    ostatniPodpis = podpis;
    tabsWrap.innerHTML = '';
    // SESJE: karty Harveya = tylko OTWARTE zakładki (store.harvey_karty),
    // w kolejności otwierania; rozmowy spoza zakładek — pigułka / „+"
    var info = {};
    H.lista().forEach(function (r) { info[r.id] = r; });
    store.harvey_karty.forEach(function (id) {
      var r = info[id];
      if (r) tabsWrap.appendChild(tabEl('harvey', r.id, r.nazwa, r.zajety, r));
    });
    store.eadmin.forEach(function (t) {
      tabsWrap.appendChild(tabEl('eadmin', t.id, t.tytul, !!(eaBieg[t.id] && eaBieg[t.id].trwa)));
    });
  }
  function jestAktywna(typ, id) {
    if (typ === 'harvey') return store.aktywny.typ === 'harvey' && id === H.aktywnaId();
    return store.aktywny.typ === 'eadmin' && id === store.aktywny.id;
  }
  function tabEl(typ, id, nazwa, busy, dane) {
    var t = el('div', 'dck-tab ' + typ + (jestAktywna(typ, id) ? ' aktywna' : ''));
    t.title = (typ === 'harvey' ? 'Harvey · support@' : 'Danaco Pilot · dnaharnowicz@') + ' — ' + nazwa;
    t.appendChild(ik(typ === 'harvey' ? 'harvey' : 'eadmin', 'dck-typ'));
    t.appendChild(el('span', 'dck-nz', nazwa || (typ === 'harvey' ? 'Rozmowa' : 'Danaco Pilot')));
    // SESJE: znaczek rozmowy wspólnej — tooltip z nazwą rozmowy źródłowej
    if (dane && dane.wspolna_z) {
      var g = ik('galaz', 'dck-galaz');
      g.title = 'Rozmowa wspólna — odgałęzienie z: ' + nazwaRozmowy(dane.wspolna_z);
      t.appendChild(g);
      t.title += ' · wspólna (odgałęzienie z: ' + nazwaRozmowy(dane.wspolna_z) + ')';
    }
    if (busy) {
      // SESJE: kropka biegu — pulsująca; przy wstrzymaniu statyczna
      var kb = el('span', 'dck-busy' + (dane && dane.wstrzymany ? ' pauza' : ''));
      kb.title = (dane && dane.wstrzymany) ? 'Bieg wstrzymany' : 'Model pracuje…';
      t.appendChild(kb);
    } else if (dane && dane.nowe) {
      // SESJE: bieg zakończył się, gdy rozmowa nie była aktywna
      var kn = el('span', 'dck-nowe');
      kn.title = 'Nowa odpowiedź — kliknij, aby przeczytać';
      t.appendChild(kn);
    }
    var pen = el('button', 'dck-nrz'); pen.type = 'button'; pen.title = 'Zmień nazwę';
    pen.appendChild(ik('olowek', 's12'));
    pen.addEventListener('click', function (e) { e.stopPropagation(); zmienNazwe(typ, id, nazwa); });
    t.appendChild(pen);
    var x = el('button', 'dck-nrz usun'); x.type = 'button';
    x.title = typ === 'harvey'
      ? 'Zamknij kartę — rozmowa zostaje na liście (pigułka rozmów); usuwanie w menu rozmów'
      : 'Zamknij kartę';
    x.appendChild(ik('zamknij', 's12'));
    x.addEventListener('click', function (e) { e.stopPropagation(); zamknijKarte(typ, id); });
    t.appendChild(x);
    t.addEventListener('click', function () {
      if (typ === 'harvey') aktywujHarvey(id); else aktywujEadmin(id);
    });
    t.addEventListener('dblclick', function () { zmienNazwe(typ, id, nazwa); });
    return t;
  }

  /* przełączanie trybu widoku (Harvey ↔ Danaco Pilot) */
  function ustawTrybWidoku() {
    if (store.aktywny.typ === 'eadmin' && tabById(store.aktywny.id)) pokazEadmin();
    else pokazHarvey();
  }
  function ustawTytul(tryb) {
    var el0 = panel.querySelector('.dcz-head .dcz-tytul');
    if (!el0) return;
    el0.innerHTML = tryb === 'eadmin'
      ? 'Danaco <span class="lx">Pilot</span>'
      : 'Danaco <span class="lx">Harvey</span>';
  }
  function pokazHarvey() { panel.classList.remove('dcz-tryb-eadmin'); ustawTytul('harvey'); }
  function pokazEadmin() { panel.classList.add('dcz-tryb-eadmin'); ustawTytul('eadmin'); }

  function aktywujHarvey(id) {
    otworzKarteHarvey(id);   // zakładka + podświetlenie + widok Harveya
    H.przelacz(id);          // przełącza rozmowę i czyści „nieprzeczytane"
    if (!H.panelOtwarty()) H.otworzPanel();
    renderTabbar(true);
  }
  function aktywujEadmin(id) {
    var t = tabById(id); if (!t) return;
    store.aktywny = { typ: 'eadmin', id: id };
    save();
    pokazEadmin();
    if (eaKatalogInput) eaKatalogInput.value = t.katalog || '';
    if (eaModelSel) eaModelSel.value = t.model || '';
    odswiezPerms(t);
    eaRenderTransk(t);
    eaOdswiezKomp();
    if (!eaStatusPobrany) { eaStatusPobrany = true; eaPobierzStatus(); }
    if (!H.panelOtwarty()) H.otworzPanel();
    renderTabbar(true);
  }

  /* nowa / nazwa / zamknięcie kart */
  function pozMenu(m, ikona, tytul, opis, fn, zostawMenu) {
    var b = el('button', 'dck-menu-poz'); b.type = 'button';
    b.appendChild(ik(ikona, 's14'));
    var w = el('span'); w.appendChild(document.createTextNode(tytul));
    if (opis) w.appendChild(el('small', '', opis));
    b.appendChild(w);
    b.addEventListener('click', function (e) {
      // nawigacja wewnątrz menu (podmenu) nie może go zamknąć
      if (zostawMenu) e.stopPropagation();
      else zamknijMenuNowa();
      fn();
    });
    m.appendChild(b);
    return b;
  }
  function ustawPozycjeMenu(m) {
    var r = btnPlus.getBoundingClientRect();
    var mw = m.offsetWidth || 230;
    m.style.left = Math.max(8, Math.min(r.left, window.innerWidth - mw - 8)) + 'px';
    m.style.top = (r.bottom + 6) + 'px';
  }
  function menuNowa() {
    zamknijMenuNowa();
    var m = el('div', 'dck-menu');
    zbudujMenuNowa(m);
    document.body.appendChild(m);
    ustawPozycjeMenu(m);
    menuNowaEl = m;
    setTimeout(function () { document.addEventListener('click', zamknijMenuNowa, { once: true }); }, 0);
  }
  function zbudujMenuNowa(m) {
    m.innerHTML = '';
    m.appendChild(el('div', 'dck-menu-tytul', 'Nowa karta'));
    // SESJE: rozmowa izolowana — dzisiejsza „nowa rozmowa" (świeża sesja CLI)
    pozMenu(m, 'harvey', 'Harvey — nowa izolowana (czysty kontekst)',
      'świeża sesja CLI, pusty wątek · konto support@',
      function () { var id = H.nowa(); aktywujHarvey(id); });
    // SESJE: rozmowa wspólna — odgałęzienie z pełną pamięcią bieżącej rozmowy
    var zrodlo = H.aktywnaId();
    pozMenu(m, 'galaz', 'Harvey — wspólna z bieżącą',
      'startuje z kontekstem sesji «' + nazwaRozmowy(zrodlo)
        + '» — po pierwszej wymianie własna sesja (rozwidlenie)',
      function () { var id = H.nowaWspolna(zrodlo); aktywujHarvey(id); });
    // SESJE: rozmowy bez zakładki — otwarcie istniejącej
    var bezKart = H.lista().filter(function (r) {
      return store.harvey_karty.indexOf(r.id) < 0;
    });
    if (bezKart.length) {
      pozMenu(m, 'lista', 'Otwórz istniejącą…',
        'rozmowy spoza zakładek: ' + bezKart.length,
        function () { zbudujMenuIstniejace(m); ustawPozycjeMenu(m); },
        true);
    }
    pozMenu(m, 'eadmin', 'Danaco Pilot',
      'Technika · konto dnaharnowicz@ · środowisko + streaming',
      function () { nowaEadmin(); });
  }
  function zbudujMenuIstniejace(m) {
    m.innerHTML = '';
    m.appendChild(el('div', 'dck-menu-tytul', 'Otwórz istniejącą rozmowę'));
    var bezKart = H.lista().filter(function (r) {
      return store.harvey_karty.indexOf(r.id) < 0;
    });
    if (!bezKart.length)
      m.appendChild(el('div', 'dck-menu-poz', 'Wszystkie rozmowy mają już zakładki.'));
    bezKart.forEach(function (r) {
      var opis = [];
      if (r.wspolna_z) opis.push('wspólna — odgałęzienie z: ' + nazwaRozmowy(r.wspolna_z));
      if (r.zajety) opis.push('model pracuje…');
      else if (r.nowe) opis.push('nowa odpowiedź');
      pozMenu(m, r.wspolna_z ? 'galaz' : 'harvey', r.nazwa, opis.join(' · '),
        function () { aktywujHarvey(r.id); });
    });
    pozMenu(m, 'wstecz', 'Wstecz', '',
      function () { zbudujMenuNowa(m); ustawPozycjeMenu(m); }, true);
  }
  var menuNowaEl = null;
  function zamknijMenuNowa() { if (menuNowaEl) { menuNowaEl.remove(); menuNowaEl = null; } }

  function nowaEadmin() {
    var n = store.eadmin.length + 1;
    var t = normEa({ tytul: 'Danaco Pilot ' + n, katalog: EADMIN_KATALOG_DOMYSLNY }, n - 1);
    store.eadmin.push(t);
    save();
    aktywujEadmin(t.id);
  }
  function zmienNazwe(typ, id, stara) {
    var nowa = prompt('Nazwa karty:', stara || '');
    if (!nowa || !nowa.trim()) return;
    if (typ === 'harvey') H.rename(id, nowa);
    else { var t = tabById(id); if (t) { t.tytul = nowa.trim().slice(0, 42); save(); } }
    renderTabbar(true);
  }
  function zamknijKarte(typ, id) {
    if (typ === 'harvey') {
      // SESJE: zamknięcie karty ≠ usunięcie rozmowy — rozmowa (wątek, sesja
      // CLI) zostaje i wraca do listy w pigułce/menu rozmów oraz do
      // „+ → Otwórz istniejącą…"; usuwanie pozostaje w menu rozmów.
      var i = store.harvey_karty.indexOf(id);
      if (i >= 0) store.harvey_karty.splice(i, 1);
      if (store.aktywny.typ === 'harvey' && store.aktywny.id === id) {
        if (store.harvey_karty.length)
          aktywujHarvey(store.harvey_karty[store.harvey_karty.length - 1]);
        else if (store.eadmin.length)
          aktywujEadmin(store.eadmin[0].id);
        else { save(); renderTabbar(true); }   // brak kart — rozmowa nadal w panelu (pigułka)
      } else { save(); renderTabbar(true); }
      return;
    }
    // Danaco Pilot
    var t = tabById(id); if (!t) return;
    if (eaBieg[id] && eaBieg[id].trwa) { if (!confirm('Bieg Danaco Pilota trwa — przerwać i zamknąć kartę?')) return; eaStop(id); }
    store.eadmin = store.eadmin.filter(function (x) { return x.id !== id; });
    delete eaBieg[id];
    if (store.aktywny.typ === 'eadmin' && store.aktywny.id === id) {
      if (store.eadmin.length) aktywujEadmin(store.eadmin[store.eadmin.length - 1].id);
      else aktywujHarvey(H.aktywnaId());
    } else { save(); renderTabbar(true); }
  }
  function tabById(id) {
    for (var i = 0; i < store.eadmin.length; i++) if (store.eadmin[i].id === id) return store.eadmin[i];
    return null;
  }
  function eaTabAktywna() { return store.aktywny.typ === 'eadmin' ? tabById(store.aktywny.id) : null; }
  function widocznaTab(tabId) { return store.aktywny.typ === 'eadmin' && store.aktywny.id === tabId; }

  /* panel Danaco Pilota (uproszczony) */
  function budujEadminPane() {
    pane = el('div'); pane.id = 'dcz-eadmin-pane';

    var tb = el('div', 'dck-ea-toolbar');
    // status dot
    eaStatusDot = el('span', 'dck-ea-dot'); eaStatusDot.title = 'Łączność Danaco Pilota';
    tb.appendChild(eaStatusDot);
    // katalog roboczy
    var kat = el('div', 'dck-ea-kat');
    eaKatalogInput = document.createElement('input');
    eaKatalogInput.type = 'text';
    eaKatalogInput.placeholder = 'Katalog roboczy (np. /danaco-server/danaco-projects)';
    eaKatalogInput.title = 'Katalog roboczy biegu Danaco Pilota (biała lista korzeni)';
    var katBtn = el('button', '', 'Ustaw'); katBtn.type = 'button';
    function ustawKat() {
      var t = eaTabAktywna(); if (!t) return;
      var v = (eaKatalogInput.value || '').trim(); if (!v) return;
      t.katalog = v; save();
    }
    katBtn.addEventListener('click', ustawKat);
    eaKatalogInput.addEventListener('change', ustawKat);
    kat.appendChild(eaKatalogInput); kat.appendChild(katBtn);
    tb.appendChild(kat);
    // uprawnienia
    var perms = el('div', 'dck-ea-perms');
    [['zapis', 'RW', false], ['powloka', 'Bash', true], ['serwery_ssh', 'SSH', true]].forEach(function (p) {
      var b = el('button', 'dck-perm' + (p[2] ? ' risky' : ''), p[1]);
      b.type = 'button'; b.dataset.pole = p[0];
      b.title = p[0] === 'zapis' ? 'Zapis plików (RW) w katalogu roboczym'
        : p[0] === 'powloka' ? 'Powłoka Bash (pełne zaufanie w granicach konta)'
        : 'Połączenia SSH do serwerów';
      b.addEventListener('click', function () {
        var t = eaTabAktywna(); if (!t) return;
        t.uprawnienia[p[0]] = !t.uprawnienia[p[0]]; save(); odswiezPerms(t);
      });
      perms.appendChild(b);
    });
    tb.appendChild(perms);
    // model
    eaModelSel = document.createElement('select'); eaModelSel.className = 'dck-ea-model';
    EADMIN_MODELE.forEach(function (m) {
      var o = document.createElement('option'); o.value = m[0]; o.textContent = m[1]; eaModelSel.appendChild(o);
    });
    eaModelSel.addEventListener('change', function () { var t = eaTabAktywna(); if (t) { t.model = eaModelSel.value; save(); } });
    tb.appendChild(eaModelSel);
    // pełne okno
    var pelne = el('a', 'dck-ea-pelne'); pelne.href = '/eadmin'; pelne.target = '_blank'; pelne.rel = 'noopener';
    pelne.title = 'Otwórz pełne okno Danaco Pilota (drzewo katalogów, hosty, katalogi dodatkowe)';
    pelne.appendChild(ik('rozwin', 's12')); pelne.appendChild(document.createTextNode('pełne okno'));
    tb.appendChild(pelne);
    pane.appendChild(tb);

    // transkrypt
    eaTransk = el('div', 'dck-ea-transkrypt');
    pane.appendChild(eaTransk);

    // kompozytor
    var komp = el('div', 'dck-ea-komp');
    eaInput = document.createElement('textarea');
    eaInput.rows = 3;
    eaInput.placeholder = 'Polecenie do Danaco Pilota… (Enter — wyślij, Shift+Enter — nowa linia)';
    eaInput.addEventListener('keydown', function (e) {
      if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); eaAkcjaWyslij(); }
    });
    var pasek = el('div', 'dck-ea-komp-pasek');
    eaCzas = el('span', 'dck-ea-czas', '0:00');
    eaBtn = el('button', 'dck-ea-wyslij'); eaBtn.type = 'button';
    eaBtn.appendChild(document.createTextNode('Wyślij'));
    eaBtn.addEventListener('click', eaAkcjaWyslij);
    pasek.appendChild(eaCzas);
    pasek.appendChild(el('span', 'dck-ea-komp-spacer'));
    pasek.appendChild(eaBtn);
    komp.appendChild(eaInput); komp.appendChild(pasek);
    pane.appendChild(komp);

    panel.appendChild(pane);
  }

  function odswiezPerms(t) {
    if (!t) return;
    Array.prototype.forEach.call(pane.querySelectorAll('.dck-perm'), function (b) {
      b.classList.toggle('wl', !!t.uprawnienia[b.dataset.pole]);
    });
  }
  function eaAkcjaWyslij() {
    var t = eaTabAktywna(); if (!t) return;
    if (eaBieg[t.id] && eaBieg[t.id].trwa) { eaStop(t.id); return; }
    eaWyslij(t);
  }

  /* markdown-lite (bloki kodu + inline) */
  function renderTresc(cel, tekst) {
    cel.innerHTML = '';
    String(tekst || '').split(/```/).forEach(function (czesc, i) {
      if (i % 2 === 1) {
        var linie = czesc.replace(/^\n/, '').split('\n');
        if (/^[\w+-]*$/.test(linie[0] || '')) linie.shift();
        var pre = document.createElement('pre');
        var code = document.createElement('code');
        code.textContent = linie.join('\n').replace(/\n$/, '');
        pre.appendChild(code); cel.appendChild(pre);
      } else if (czesc) {
        var html = esk(czesc)
          .replace(/`([^`\n]+)`/g, '<code>$1</code>')
          .replace(/\*\*([^*\n]+)\*\*/g, '<b>$1</b>')
          .replace(/^### (.+)$/gm, '<h3>$1</h3>')
          .replace(/^## (.+)$/gm, '<h2>$1</h2>')
          .replace(/^# (.+)$/gm, '<h1>$1</h1>')
          .replace(/\n{2,}/g, '</p><p>').replace(/\n/g, '<br>');
        var d = document.createElement('div');
        d.innerHTML = '<p>' + html + '</p>';
        cel.appendChild(d);
      }
    });
  }

  /* render transkryptu Danaco Pilot z pełnego stanu karty */
  function eaRenderTransk(t) {
    if (!t || !eaTransk) return;
    eaTransk.innerHTML = '';
    if (!t.wpisy.length) {
      var p = el('div', 'dck-ea-pusty');
      p.appendChild(el('b', '', 'Danaco Pilot Danaco Group'));
      p.appendChild(document.createTextNode('Ustaw katalog roboczy i uprawnienia powyżej, '
        + 'a następnie wydaj polecenie. Pełne środowisko (drzewo, hosty) — w osobnym oknie.'));
      eaTransk.appendChild(p);
      return;
    }
    var trwaTa = !!(eaBieg[t.id] && eaBieg[t.id].trwa);
    t.wpisy.forEach(function (w, idx) {
      if (w.rola === 'operator') {
        eaTransk.appendChild(el('div', 'dck-ea-op', w.tekst));
      } else if (w.rola === 'info') {
        eaTransk.appendChild(el('div', 'dck-ea-info', w.tekst));
      } else if (w.rola === 'model') {
        var box = el('div', 'dck-ea-model-wpis');
        var nag = el('div', 'dck-ea-nag');
        nag.appendChild(ik('eadmin', 's12'));
        nag.appendChild(document.createTextNode('Danaco Pilot' + (w.model ? ' · ' + w.model : '')));
        box.appendChild(nag);
        var tresc = el('div', 'dck-ea-tresc');
        renderTresc(tresc, w.tekst);
        // działania narzędzi
        (w.dzialania || []).forEach(function (dz) {
          var d = document.createElement('details'); d.className = 'dck-ea-dzial';
          var s = document.createElement('summary');
          s.innerHTML = '<span class="narz">' + esk(dz.nazwa) + '</span><span class="arg">'
            + esk(dz.wejscie || '') + '</span>';
          var wyn = el('div', 'dck-ea-wyn wyn' + (dz.wynik ? (dz.blad ? ' blad' : '') : ' czeka'));
          wyn.textContent = dz.wynik || '… w toku';
          d.appendChild(s); d.appendChild(wyn);
          tresc.appendChild(d);
        });
        // pliki wygenerowane (Write/Edit/NotebookEdit z bezwzględną ścieżką)
        var pliki = plikiZWpisu(w);
        if (pliki.length) {
          var pr = el('div', 'dck-ea-pliki');
          pliki.forEach(function (sc) {
            var a = el('a', 'dck-ea-plik');
            a.href = '/api/czat-live/pobierz?p=' + encodeURIComponent(sc);
            a.target = '_blank'; a.rel = 'noopener'; a.setAttribute('download', sc.split('/').pop());
            a.title = 'Pobierz / podgląd pliku zapisanego przez Danaco Pilota: ' + sc;
            a.appendChild(ik('pobierz', 's12'));
            a.appendChild(document.createTextNode(sc.split('/').pop()));
            pr.appendChild(a);
          });
          box.appendChild(tresc); box.appendChild(pr);
        } else {
          box.appendChild(tresc);
        }
        if (w.stopka) { var st = el('div', 'dck-ea-stopka'); st.innerHTML = esk(w.stopka); box.appendChild(st); }
        if (trwaTa && idx === t.wpisy.length - 1 && !w.stopka) box.appendChild(el('span', 'dck-ea-migacz'));
        eaTransk.appendChild(box);
      }
    });
    eaTransk.scrollTop = eaTransk.scrollHeight;
  }
  function plikiZWpisu(w) {
    var out = [];
    (w.dzialania || []).forEach(function (dz) {
      if (['Write', 'Edit', 'NotebookEdit'].indexOf(dz.nazwa) >= 0) {
        var sc = String(dz.wejscie || '');
        if (sc.charAt(0) === '/' && sc.indexOf('…') < 0 && sc.indexOf(' ') < 0 && out.indexOf(sc) < 0) out.push(sc);
      }
    });
    return out;
  }

  /* bieg Danaco Pilot: POST /api/eadmin/czat + SSE /api/eadmin/strumien */
  function eaWyslij(t) {
    var tekst = (eaInput.value || '').trim(); if (!tekst) return;
    if (!t.katalog) { eaInfo(t, '— najpierw ustaw katalog roboczy —'); return; }
    eaInput.value = '';
    t.wpisy.push({ rola: 'operator', tekst: tekst });
    if (t.wpisy.length <= 2) { t.tytul = tekst.slice(0, 30) + (tekst.length > 30 ? '…' : ''); }
    save();
    var id_biegu = 'eadm-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 8);
    var cialo = {
      wiadomosc: tekst,
      sesja: t.sesja || undefined,
      id_biegu: id_biegu,
      katalog_roboczy: t.katalog,
      uprawnienia: {
        zapis: !!t.uprawnienia.zapis, powloka: !!t.uprawnienia.powloka,
        serwery_ssh: !!t.uprawnienia.serwery_ssh, dodatkowe_katalogi: []
      },
      model: t.model || undefined
    };
    var wpisModelu = { rola: 'model', tekst: '', model: t.model, dzialania: [], stopka: '' };
    t.wpisy.push(wpisModelu);
    var st = { trwa: true, id_biegu: id_biegu, zrodlo: null, start: Date.now(), tabId: t.id, wpisModelu: wpisModelu };
    eaBieg[t.id] = st;
    if (widocznaTab(t.id)) { eaRenderTransk(t); eaOdswiezKomp(); }
    renderTabbar(true);
    fetch('/api/eadmin/czat', {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(cialo)
    }).then(function (r) { return r.json().then(function (d) { return { s: r.status, d: d }; }); })
      .then(function (o) {
        if (!o.d.ok) throw new Error(o.d.blad || ('HTTP ' + o.s));
        if (o.d.katalog) { t.katalog = o.d.katalog; if (widocznaTab(t.id) && eaKatalogInput) eaKatalogInput.value = t.katalog; save(); }
        eaStrumien(st);
      })
      .catch(function (e) { eaKoniec(st, { ok: false, blad: String(e.message || e) }); });
  }
  function eaStrumien(st) {
    var zr;
    try { zr = new EventSource('/api/eadmin/strumien/' + encodeURIComponent(st.id_biegu)); }
    catch (e) { eaKoniec(st, { ok: false, blad: 'Nie udało się otworzyć strumienia.' }); return; }
    st.zrodlo = zr;
    zr.addEventListener('init', function (e) {
      var d = safeJson(e.data); var t = tabById(st.tabId);
      if (d.sesja && t) { t.sesja = d.sesja; save(); }
      if (d.model) st.wpisModelu.model = d.model;
      if (widocznaTab(st.tabId)) eaRenderTransk(t);
    });
    zr.addEventListener('text', function (e) {
      var d = safeJson(e.data);
      st.wpisModelu.tekst += (st.wpisModelu.tekst ? '\n\n' : '') + (d.tekst || '');
      save(); if (widocznaTab(st.tabId)) eaRenderTransk(tabById(st.tabId));
    });
    zr.addEventListener('narzedzie', function (e) {
      var d = safeJson(e.data);
      st.wpisModelu.dzialania.push({ nazwa: d.nazwa, wejscie: d.wejscie, wynik: '', blad: false });
      save(); if (widocznaTab(st.tabId)) eaRenderTransk(tabById(st.tabId));
    });
    zr.addEventListener('wynik_narzedzia', function (e) {
      var d = safeJson(e.data);
      var dz = st.wpisModelu.dzialania[st.wpisModelu.dzialania.length - 1];
      if (dz && !dz.wynik) { dz.wynik = d.skrot || '(bez treści)'; dz.blad = !!d.blad; }
      save(); if (widocznaTab(st.tabId)) eaRenderTransk(tabById(st.tabId));
    });
    zr.addEventListener('koniec', function (e) { eaKoniec(st, safeJson(e.data)); });
    zr.onerror = function () {
      if (st.trwa && zr.readyState === 2) eaKoniec(st, { ok: false, blad: 'Strumień zdarzeń przerwany.' });
    };
  }
  function eaKoniec(st, dane) {
    if (st.zrodlo) { try { st.zrodlo.close(); } catch(_){ window.__danacoUsterka && window.__danacoUsterka(_, 'hub-konsola.js:917'); } st.zrodlo = null; }
    st.trwa = false;
    var t = tabById(st.tabId);
    if (t && dane.sesja) t.sesja = dane.sesja;
    var czesci = [];
    if (dane.czas_s != null) czesci.push('czas: ' + dane.czas_s + ' s');
    if (dane.tury != null) czesci.push('tury: ' + dane.tury);
    if (dane.koszt_usd != null) czesci.push('koszt: ' + Number(dane.koszt_usd).toFixed(4) + ' $');
    if (dane.przerwano) czesci.push('przerwano');
    else if (dane.blad) czesci.push('błąd: ' + dane.blad);
    st.wpisModelu.stopka = czesci.join(' · ');
    if (!st.wpisModelu.tekst && dane.blad) st.wpisModelu.tekst = '(bez odpowiedzi — ' + dane.blad + ')';
    save();
    delete eaBieg[st.tabId];
    if (t) { if (t.wpisy.length <= 2 || (t.wpisy[0] && t.wpisy[0].rola === 'operator')) { /* tytuł już ustawiony */ } }
    if (widocznaTab(st.tabId)) { eaRenderTransk(t); eaOdswiezKomp(); }
    renderTabbar(true);
  }
  function eaStop(id) {
    var st = eaBieg[id]; if (!st || !st.id_biegu) return;
    fetch('/api/eadmin/stop', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id_biegu: st.id_biegu })
    }).catch(function () { /* koniec przyjdzie strumieniem albo onerror */ });
  }
  function eaInfo(t, tekst) {
    t.wpisy.push({ rola: 'info', tekst: tekst }); save();
    if (widocznaTab(t.id)) eaRenderTransk(t);
  }
  function eaOdswiezKomp() {
    var t = eaTabAktywna();
    var st = t && eaBieg[t.id];
    var trwa = !!(st && st.trwa);
    eaBtn.textContent = '';
    if (trwa) { eaBtn.appendChild(ik('stop', 's12')); eaBtn.appendChild(document.createTextNode('Stop')); }
    else eaBtn.appendChild(document.createTextNode('Wyślij'));
    eaBtn.classList.toggle('stop', trwa);
    clearInterval(eaZegar);
    if (trwa) {
      eaCzas.style.display = '';
      eaZegar = setInterval(function () {
        var s = Math.floor((Date.now() - st.start) / 1000);
        eaCzas.textContent = Math.floor(s / 60) + ':' + ('0' + (s % 60)).slice(-2);
      }, 500);
    } else { eaCzas.style.display = 'none'; }
  }
  function eaPobierzStatus() {
    fetch('/api/eadmin/status', { cache: 'no-store' })
      .then(function (r) { return r.json(); })
      .then(function (d) {
        var ok = !!(d && d.claude && d.claude.ok);
        eaStatusDot.classList.toggle('ok', ok);
        eaStatusDot.classList.toggle('err', !ok);
        eaStatusDot.title = ok ? ('Danaco Pilot połączony' + (d.claude.wersja ? ' · ' + d.claude.wersja : ''))
          : ('Danaco Pilot: ' + ((d && d.claude && d.claude.blad) || 'brak łączności'));
      })
      .catch(function () { eaStatusDot.classList.add('err'); });
  }
  function safeJson(s) { try { return JSON.parse(s); } catch (_) { return {}; } }

  /* pętla synchronizacji pasa kart (Harvey zmienia się poza konsolą) */
  function petla() {
    renderTabbar();
    setInterval(function () {
      // dosync: gdy Harvey sam przełączył rozmowę (np. skok z pulpitu do okna
      // decyzyjnego) — a jesteśmy w trybie Harvey — podążaj i pokaż Harveya.
      if (store.aktywny.typ === 'harvey' && !panel.classList.contains('dcz-tryb-eadmin')) {
        var id = H.aktywnaId();
        if (store.aktywny.id !== id) { store.aktywny.id = id; }
      }
      renderTabbar();
    }, 900);
  }

  /* Mostek zewnetrzny: otwiera albo aktywuje karte Danaco Pilota w konsoli
     (uzywany przez eadmin-link.js) */
  window.__DANACO_KONSOLA_EADMIN__ = function () {
    if (store.eadmin.length) aktywujEadmin(store.eadmin[0].id);
    else nowaEadmin();
  };

  /* bootstrap (na końcu IIFE — po inicjalizacji całego stanu modułu) */
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', function () { start(0); });
  } else { start(0); }
})();
