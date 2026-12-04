// Copyright (c) 2026 Danaco Official | Danaco Holding Group Sp. z o.o. All rights reserved.
// Use is subject to license terms: see the LICENSE file or https://www.danaco-group.pl
// https://github.com/DanacoOfficial | support@danaco-group.pl
/* eadmin-most.js — E-2 fundament: wspolne API sesji, transkryptu, zadan
   i plikow (window.EAMOST) dla pelnego okna /eadmin i karty w panelu
   bocznym Harveya, plus BroadcastChannel do synchronizacji miedzy nimi.
   MUSI byc ladowany PRZED eadmin-sesje.js, eadmin-transkrypt-tryb.js,
   eadmin-zadania.js i eadmin-pliki.js (16-decyzje-moduly-js.md §7). */
(function () {
  'use strict';

  /* Fala 2 (P1-13): wspolna kontrola odpowiedzi HTTP — 401 albo
     przekierowanie na /login daje komunikat o wygaslej sesji zamiast bledu
     parsera. Rozwiazywane przy KAZDYM wywolaniu, bo modul bywa ladowany
     zanim wystartuje eadmin.js (16-decyzje-moduly-js.md §8). */
  function odpJSON(r) {
    var f = window.EA && window.EA.odpowiedzJSON;
    return f ? f(r) : r.json();
  }
  if (window.EAMOST) return;

  var KANAL_NAZWA = 'danaco_eadmin_v1';
  var kanal = null;
  try {
    if (typeof BroadcastChannel !== 'undefined') kanal = new BroadcastChannel(KANAL_NAZWA);
  } catch (_) { kanal = null; }

  function fetchJson(url) {
    return fetch(url, { cache: 'no-store' })
      .then(odpJSON)
      .catch(function (e) { return { ok: false, blad: String(e && e.message || e) }; });
  }

  function qs(params) {
    var czesci = [];
    Object.keys(params || {}).forEach(function (k) {
      var v = params[k];
      if (v === undefined || v === null || v === '') return;
      czesci.push(encodeURIComponent(k) + '=' + encodeURIComponent(v));
    });
    return czesci.length ? '?' + czesci.join('&') : '';
  }

 // E-2: sesje
  function listujSesje(opcje) {
    opcje = opcje || {};
    return fetchJson('/api/eadmin/sesje' + qs({ limit: opcje.limit, katalog: opcje.katalog, q: opcje.q }));
  }

 // E-1: transkrypt (pelne dane — Thinking/Verbose czerpia z tego samego
  //    zrodla co "lista sesji"; brak osobnego endpointu "dzialanie-pelne" —
 // transkrypt juz zwraca pelna, nieucieta tresc kazdego zdarzenia)
  function wczytajTranskrypt(sesjaId, opcje) {
    opcje = opcje || {};
    return fetchJson('/api/eadmin/transkrypt/' + encodeURIComponent(sesjaId)
      + qs({ limit: opcje.limit, od: opcje.od }));
  }

 // E-3: zadania (Background tasks)
  function listujZadania(opcje) {
    opcje = opcje || {};
    return fetchJson('/api/eadmin/zadania' + qs({
      stan: opcje.stan, katalog: opcje.katalog, sesja: opcje.sesja,
      limit: opcje.limit, przed: opcje.przed,
    }));
  }

 // E-4: pliki
  function listujPliki(sesje) {
    var lista = Array.isArray(sesje) ? sesje : [sesje];
    return fetchJson('/api/eadmin/pliki' + qs({ sesja: lista.filter(Boolean).join(',') }));
  }

  function podgladPliku(idBiegu, rel) {
    return fetchJson('/api/eadmin/snapshot/plik' + qs({ id_biegu: idBiegu, rel: rel }));
  }

 // synchronizacja miedzy panelem bocznym a pelnym oknem
  function nadaj(typ, dane) {
    if (!kanal) return;
    try { kanal.postMessage(Object.assign({ typ: typ, zrodlo: window.self === window.top ? 'hub' : 'eadmin' }, dane || {})); }
    catch (_) { /* BroadcastChannel niedostepny — cicha degradacja */ }
  }

  function nasluchuj(fn) {
    if (!kanal) return function () {};
    var uchwyt = function (e) { fn(e.data); };
    kanal.addEventListener('message', uchwyt);
    return function () { kanal.removeEventListener('message', uchwyt); };
  }

 // zarzadzanie panelami bocznymi (E-1..E-4 layout 4-kolumnowy)
  var KLUCZ_PANELE = 'danaco_eadmin_panele_v1';
  var sluchaczeZmianyRail = [];

  function wczytajStanPaneli() {
    try { return JSON.parse(localStorage.getItem(KLUCZ_PANELE) || '{}'); }
    catch (_) { return {}; }
  }
  function zapiszStanPaneli(stan) {
    try { localStorage.setItem(KLUCZ_PANELE, JSON.stringify(stan)); } catch(_){ window.__danacoUsterka && window.__danacoUsterka(_, 'eadmin-most.js:98'); }
  }
  function ustawKlase(elId, klasa, wl) {
    var el = document.getElementById(elId);
    if (el) el.classList.toggle(klasa, !!wl);
  }
  // REGRESJA F-7 (Fala 1.1): bylo `>= 1400`, a regula w eadmin.html to
  // `@media(max-width:1400px)` — przy DOKLADNIE 1400 px oba warunki byly
  // prawdziwe naraz. `max-width` jest domkniete obustronnie, wiec jego
  // scislym dopelnieniem jest `> 1400` (16-decyzje-moduly-js.md §9).
  
  
  
  
  
  
  
  function szerokiEkran() { return window.innerWidth > 1400; }

  // P0-3: warunek `&& szerokiEkran()` USUNIETY z zastosujRail/przelaczSesje/
  // inicjalizujPanele/resize — ponizej progu przyciski byly cichymi no-opami.
  // Panel otwiera sie tam teraz jako szuflada nakladkowa (@media w
  // eadmin.html), a szerokiEkran() decyduje juz tylko o zamykaniu klikiem.
  
  
  
  
  function zastosujRail(stan) {
    var otwarty = !!stan.railOtwarty;
    ustawKlase('ea-rail-prawy', 'otwarty', otwarty);
    ['czynnosci', 'zadania', 'pliki'].forEach(function (z) {
      var aktywna = otwarty && stan.rail === z;
      ustawKlase('ea-rail-tab-' + z, 'aktywna', aktywna);
      ustawKlase('ea-rail-tresc-' + z, 'aktywna', aktywna);
    });
    if (otwarty) sluchaczeZmianyRail.forEach(function (fn) { try { fn(stan.rail); } catch(_){ window.__danacoUsterka && window.__danacoUsterka(_, 'eadmin-most.js:133'); } });
  }

  function przelaczSesje() {
    var stan = wczytajStanPaneli();
    stan.sesje = !stan.sesje;
    zapiszStanPaneli(stan);
    ustawKlase('ea-sesje-panel', 'otwarty', !!stan.sesje);   // P0-3
    return stan.sesje;
  }

  function przelaczRail(zakladka) {
    var stan = wczytajStanPaneli();
    if (stan.rail === zakladka && stan.railOtwarty) {
      stan.railOtwarty = false;
    } else {
      stan.rail = zakladka;
      stan.railOtwarty = true;
    }
    zapiszStanPaneli(stan);
    zastosujRail(stan);
    return stan;
  }

  function naZmianeRail(fn) { sluchaczeZmianyRail.push(fn); }

  function inicjalizujPanele() {
    var stan = wczytajStanPaneli();
    if (stan.sesje === undefined) stan.sesje = false;
    if (stan.railOtwarty === undefined) stan.railOtwarty = false;
    if (!stan.rail) stan.rail = 'zadania';
    ustawKlase('ea-sesje-panel', 'otwarty', !!stan.sesje);   // P0-3
    zastosujRail(stan);

    var bSesje = document.getElementById('ea-toggle-sesje');
    if (bSesje) bSesje.addEventListener('click', przelaczSesje);
    var bZadania = document.getElementById('ea-toggle-zadania');
    if (bZadania) bZadania.addEventListener('click', function () { przelaczRail('zadania'); });
    var bPliki = document.getElementById('ea-toggle-pliki');
    if (bPliki) bPliki.addEventListener('click', function () { przelaczRail('pliki'); });
    var bCzyn = document.getElementById('ea-toggle-czynnosci');
    if (bCzyn) bCzyn.addEventListener('click', function () { przelaczRail('czynnosci'); });
    var tCzyn = document.getElementById('ea-rail-tab-czynnosci');
    if (tCzyn) tCzyn.addEventListener('click', function () { przelaczRail('czynnosci'); });
    var tZadania = document.getElementById('ea-rail-tab-zadania');
    if (tZadania) tZadania.addEventListener('click', function () { przelaczRail('zadania'); });
    var tPliki = document.getElementById('ea-rail-tab-pliki');
    if (tPliki) tPliki.addEventListener('click', function () { przelaczRail('pliki'); });

    window.addEventListener('resize', function () {
      var s = wczytajStanPaneli();
      ustawKlase('ea-sesje-panel', 'otwarty', !!s.sesje);   // P0-3
      zastosujRail(s);
    });

    // P0-3: w trybie szuflady panel lezy NAD trescia i musi dac sie zamknac
    // klikiem poza nim. Faza przechwytywania i `mousedown` (nie `click`) sa
    // tu istotne — powod w 16-decyzje-moduly-js.md §11.
    
    
    
    document.addEventListener('mousedown', function (e) {
      if (szerokiEkran()) return;
      var t = e.target;
      if (!t || !t.closest) return;
      if (t.closest('#ea-sesje-panel, #ea-rail-prawy')) return;
      if (t.closest('#ea-toggle-sesje, #ea-toggle-czynnosci, #ea-toggle-zadania, #ea-toggle-pliki')) return;
      var s = wczytajStanPaneli();
      if (!s.sesje && !s.railOtwarty) return;
      s.sesje = false;
      s.railOtwarty = false;
      zapiszStanPaneli(s);
      ustawKlase('ea-sesje-panel', 'otwarty', false);
      zastosujRail(s);
    }, true);
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', inicjalizujPanele);
  } else {
    inicjalizujPanele();
  }

  window.EAMOST = {
    listujSesje: listujSesje,
    wczytajTranskrypt: wczytajTranskrypt,
    listujZadania: listujZadania,
    listujPliki: listujPliki,
    podgladPliku: podgladPliku,
    nadaj: nadaj,
    nasluchuj: nasluchuj,
    jestOsadzony: window.self !== window.top,
    panele: {
      przelaczSesje: przelaczSesje,
      przelaczRail: przelaczRail,
      naZmianeRail: naZmianeRail,
      stan: wczytajStanPaneli,
    },
  };
})();
