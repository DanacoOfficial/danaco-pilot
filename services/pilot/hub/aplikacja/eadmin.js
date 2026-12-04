// Copyright (c) 2026 Danaco Official | Danaco Holding Group Sp. z o.o. All rights reserved.
// Use is subject to license terms: see the LICENSE file or https://www.danaco-group.pl
// https://github.com/DanacoOfficial | support@danaco-group.pl
/* DANACO PILOT DANACO GROUP — logika osobnego okna (eadmin.html).
   Wielorozmowy w localStorage (klucz danaco_eadmin_v1, wzór LexExpert),
   bieg = POST /api/eadmin/czat + SSE /api/eadmin/strumien/<id_biegu>.
   Decyzje: robocze/audyt-pilot/14-decyzje-eadmin-js.md §1 „Nagłówek modułu”. */
(function () {
  'use strict';

  /* E1: ikony Danaco (inline SVG, stroke currentColor ~1.7, zaokrąglone)
     Wspólny zestaw dla eadmin.js oraz paneli/pamięci/mowy (window.eaIkona). */
  var EA_IKONY = {
    zebatka: '<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.6 1.6 0 0 0 .32 1.77l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.6 1.6 0 0 0-1.77-.32 1.6 1.6 0 0 0-.97 1.47V21a2 2 0 0 1-4 0v-.09a1.6 1.6 0 0 0-1.05-1.47 1.6 1.6 0 0 0-1.77.32l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.6 1.6 0 0 0 .32-1.77 1.6 1.6 0 0 0-1.47-.97H3a2 2 0 0 1 0-4h.09a1.6 1.6 0 0 0 1.47-1.05 1.6 1.6 0 0 0-.32-1.77l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.6 1.6 0 0 0 1.77.32H9a1.6 1.6 0 0 0 .97-1.47V3a2 2 0 0 1 4 0v.09a1.6 1.6 0 0 0 .97 1.47 1.6 1.6 0 0 0 1.77-.32l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.6 1.6 0 0 0-.32 1.77V9a1.6 1.6 0 0 0 1.47.97H21a2 2 0 0 1 0 4h-.09a1.6 1.6 0 0 0-1.47.97z"/>',
    licznik: '<path d="M12 14a2 2 0 1 0 0-4"/><path d="M13.4 12.6 18 8"/><path d="M4.5 18a8 8 0 1 1 15 0"/>',
    plus: '<path d="M12 5v14M5 12h14"/>',
    spinacz: '<path d="M21.4 11.05 12.2 20.24a6 6 0 0 1-8.49-8.49l9.2-9.19a4 4 0 0 1 5.65 5.66l-9.19 9.19a2 2 0 0 1-2.83-2.83l8.49-8.48"/>',
    mikrofon: '<rect x="9" y="2" width="6" height="12" rx="3"/><path d="M19 10v1a7 7 0 0 1-14 0v-1"/><path d="M12 18v4M8 22h8"/>',
    stop: '<rect x="6" y="6" width="12" height="12" rx="2.5"/>',
    wyslij: '<path d="M22 2 11 13"/><path d="M22 2 15 22l-4-9-9-4z"/>',
    ptaszek: '<path d="M20 6 9 17l-5-5"/>',
    krzyzyk: '<path d="M18 6 6 18M6 6l12 12"/>',
    kosz: '<path d="M3 6h18"/><path d="M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/><path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6"/><path d="M10 11v6M14 11v6"/>',
    pobierz: '<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><path d="M7 10l5 5 5-5"/><path d="M12 15V3"/>',
    wgore: '<path d="M12 19V6"/><path d="M5 12l7-7 7 7"/>',
    chevron: '<path d="M9 6l6 6-6 6"/>',
    folder: '<path d="M22 19a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5l2 3h9a2 2 0 0 1 2 2z"/>',
    plik: '<path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><path d="M14 2v6h6"/>',
    cofnij: '<path d="M3 8h11a5 5 0 0 1 0 10H7"/><path d="M7 4 3 8l4 4"/>',
    kopiuj: '<rect x="9" y="9" width="12" height="12" rx="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/>',
    rozgalez: '<circle cx="6" cy="6" r="2.5"/><circle cx="6" cy="18" r="2.5"/><circle cx="18" cy="7" r="2.5"/>'
      + '<path d="M6 8.5v7"/><path d="M18 9.5c0 4.5-4.5 3.5-6.5 6"/>',
    powtorz: '<path d="M23 4v6h-6"/><path d="M20.49 15a9 9 0 1 1-2.12-9.36L23 10"/>',
    pineska: '<path d="M9 4h6l-1 6 3 3v2H7v-2l3-3z"/><path d="M12 15v6"/>',
    oko: '<path d="M1 12s4-7 11-7 11 7 11 7-4 7-11 7-11-7-11-7z"/><circle cx="12" cy="12" r="3"/>',
    pioro: '<path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4z"/>',
    dyskietka: '<path d="M19 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11l5 5v11a2 2 0 0 1-2 2z"/><path d="M17 21v-8H7v8M7 3v5h7"/>'
  };
  function ikona(nazwa, rozmiar, klasa) {
    var s = rozmiar || 16;
    return '<svg class="ea-ik' + (klasa ? ' ' + klasa : '') + '" width="' + s + '" height="' + s
      + '" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" '
      + 'stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + (EA_IKONY[nazwa] || '') + '</svg>';
  }
  window.EAIKONY = EA_IKONY;
  window.eaIkona = ikona;

  /* P3-16: nazwa marki w jednym miejscu
     Grunt pod rebranding (Danaco Pilot): każdy tekst widoczny dla Operatora
     budowany w tym pliku bierze nazwę stąd. Dwie stałe, bo polska odmiana
     wymaga mianownika i dopełniacza. eadmin.html nadal ma nazwę wpisaną
     wprost — 14-decyzje-eadmin-js.md §2 „Nazwa marki w jednym miejscu”. */
  var MARKA = 'Danaco Pilot';
  var MARKA_D = 'Danaco Pilota'; // dopełniacz: „Zamknij <MARKA_D>”

  var KLUCZ_MAGAZYNU = 'danaco_eadmin_v1';
  var API = {
    czat: '/api/eadmin/czat',
    strumien: function (id) { return '/api/eadmin/strumien/' + encodeURIComponent(id); },
    stop: '/api/eadmin/stop',
    drzewo: '/api/eadmin/drzewo',
    status: '/api/eadmin/status',
    plik: '/api/eadmin/plik',
    pobierz: '/api/eadmin/pobierz'
  };

  /* P1-13: wspólna kontrola odpowiedzi HTTP
     Bez niej `r.json()` pokazywał Operatorowi „SyntaxError” zamiast wygasłej
     sesji (401 z JSON, 302 na /login, 502 z Caddy). Kolejność sprawdzeń
     i wyjęte spod niej 403 są wiążące — 14-decyzje-eadmin-js.md §3 „Wspólna kontrola odpowiedzi HTTP”. */
  var EA_KOM_SESJA = 'Sesja Huba wygasła — zaloguj się ponownie w karcie Huba i ponów polecenie.';
  /* Każdy błąd stąd nosi znacznik `.ea = true`: moduły, których `.catch`
     celowo połyka błąd parsowania, muszą przepuścić komunikat o wygasłej
     sesji dalej (patrz eadmin-tablice.js jWyslij) — 14-decyzje-eadmin-js.md §4 „Znacznik `.ea` na błędach sesji”. */
  function bladEA(komunikat) {
    var e = new Error(komunikat);
    e.ea = true;
    return e;
  }
  function odpowiedzJSON(odp) {
    var ct = (odp && odp.headers && odp.headers.get('content-type')) || '';
    if (odp.status === 401 || odp.redirected) throw bladEA(EA_KOM_SESJA);
    if (ct.indexOf('application/json') < 0) {
      throw bladEA('Serwer nie odesłał danych (HTTP ' + odp.status + ') — najczęściej to '
        + 'wygasła sesja Huba albo przerwa w usłudze. Zaloguj się ponownie w karcie Huba '
        + 'i ponów polecenie.');
    }
    return odp.json();
  }
  window.EA = window.EA || {};
  window.EA.odpowiedzJSON = odpowiedzJSON;
  var PROFILE = {
    pelny:     { zapis: true,  powloka: true,  serwery_ssh: true,  nazwa: 'Pełny administrator' },
    odczyt:    { zapis: false, powloka: false, serwery_ssh: false, nazwa: 'Tylko odczyt' },
    zamkniety: { zapis: false, powloka: false, serwery_ssh: false, nazwa: 'Zamknięty', czysc_dodatkowe: true }
  };

  var el = function (id) { return document.getElementById(id); };
  function domyslneEA() { return window.DANACO_EADMIN_DOMYSLNE || {}; }
  function domyslneUprawnieniaEA() {
    var u = domyslneEA().uprawnienia || {};
    return { zapis: !!u.zapis, powloka: !!u.powloka, serwery_ssh: !!u.serwery_ssh, dodatkowe_katalogi: [] };
  }

  /* stan */
  var magazyn = wczytajMagazyn();
  var rozmowa = null;            // aktywna rozmowa (obiekt z magazynu)
  // RÓWNOLEGŁE SESJE: każda KARTA (rozmowa) prowadzi WŁASNY bieg niezależnie.
  // BIEGI[id_rozmowy] = {id, rozmowa, wpis, dom, migacz, tekst, zrodlo,
  //                      ostatnieDzialanie, start}. Backend od zawsze wspiera
  //                      wiele biegów; tu znika dawna globalna „jednobiegowość".
  var BIEGI = {};
  var KOLEJKI = {};              // id_rozmowy → wiadomości czekające na koniec biegu SWOJEJ karty
  var zegar = null;              // zegar paska stanu (pokazuje bieg AKTYWNEJ karty)
  function biegAktywnej() { return rozmowa ? (BIEGI[rozmowa.id] || null) : null; }
  function kolejkaRozmowy(id) { return KOLEJKI[id] || (KOLEJKI[id] = []); }
  function aktKolejka() { return rozmowa ? kolejkaRozmowy(rozmowa.id) : []; }
  var zalaczniki = [];           // F1: pliki wgrane do bieżącej wiadomości
  var trybStrumien = false;      // KROK 3: tryb strumieniowy backendu (mid-turn injection),
                                 // ustalany z /api/eadmin/status; OFF => kolejka — 14-decyzje-eadmin-js.md §5 „Auto-kolejka zadań i bramka trybu strumieniowego”.
  var trzymajDole = true;       // B2: sticky-bottom — czy transkrypt „trzyma się" dołu
  // AUTO-KOLEJKA ZADAŃ: po biegu podaje następne zadanie z tablicy „Kolejka”,
  // domyślnie WYŁĄCZONA — 14-decyzje-eadmin-js.md §5 „Auto-kolejka zadań i bramka trybu strumieniowego”.
  var KLUCZ_AUTOKOLEJKA = 'ea-autokolejka';
  var autoKolejka = (function () {
    try { return localStorage.getItem(KLUCZ_AUTOKOLEJKA) === '1'; } catch (e) { return false; }
  })();
  var zadanieAktywne = null;     // id zadania podanego z kolejki i wykonywanego w bieżącym biegu
  // Miękka pauza kolejki WIADOMOŚCI — NIEZALEŻNA od auto-kolejki zadań (domyślnie OFF,
  // by follow-up wpisany w trakcie biegu wysyłał się jak dotąd).
  var KLUCZ_WSTRZYMANE = 'ea-wstrzymane';
  var wstrzymane = (function () {
    try { return localStorage.getItem(KLUCZ_WSTRZYMANE) === '1'; } catch (e) { return false; }
  })();
  var ZNACZNIK_ZROBIONE = /⟦kolejka:zrobione⟧/;
  var ZNACZNIK_CZEKA = /⟦kolejka:czeka⟧/;
  var ZNACZNIKI_KOLEJKI = /⟦kolejka:(?:zrobione|czeka)⟧/g;

  // P1-11: ostrzeżenie o pełnej pamięci pokazujemy raz na wczytanie strony
  // (a nie raz na zawsze) — flaga świadomie NIE trafia do zapisanego magazynu.
  var ostrzezonoOKwocie = false;
  var ostatniaKleskaKwoty = 0;   // znacznik czasu ostatniej nieudanej drabinki skracania

  // P1-11: kopia magazynu ze skróconymi transkryptami — do PRÓBNEGO zapisu.
  // Oryginał pozostaje nietknięty, dopóki zapis się nie powiedzie.
  function plytkaKopiaZeSkroceniem(zrodlowy, prog) {
    var kopia = {}, k;
    for (k in zrodlowy) {
      if (Object.prototype.hasOwnProperty.call(zrodlowy, k)) kopia[k] = zrodlowy[k];
    }
    kopia.rozmowy = zrodlowy.rozmowy.map(function (r) {
      if (!r || !Array.isArray(r.wpisy) || r.wpisy.length <= prog) return r;
      var kr = {}, kk;
      for (kk in r) {
        if (Object.prototype.hasOwnProperty.call(r, kk)) kr[kk] = r[kk];
      }
      kr.wpisy = r.wpisy.slice(-prog);
      return kr;
    });
    return kopia;
  }

  function wczytajMagazyn() {
    // P1-11: surowy zapis trzymamy osobno — gdy magazyn okaże się uszkodzony,
    // zachowujemy oryginał pod kluczem `.uszkodzony` ZANIM zaczniemy od zera.
    var surowy = null;
    try { surowy = localStorage.getItem(KLUCZ_MAGAZYNU); } catch (e) { surowy = null; }
    var ratuj = false;
    try {
      var m = JSON.parse(surowy || 'null');
      if (m && !Array.isArray(m.rozmowy)) ratuj = true;   // JSON parsowalny, struktura zepsuta
      if (m && Array.isArray(m.rozmowy) && m.rozmowy.length) {
        // migracja fala 2 (G2): rozmowy stają się KARTAMI. Struktura zgodna
        // (każda rozmowa ma już id/tytul/sesja/katalog/uprawnienia/wpisy),
        // więc migracja jest niedestrukcyjna — uzupełniamy braki i wersję.
        m.wersja = 2;
        m.rozmowy.forEach(function (r) {
          if (!r.tytul) r.tytul = 'Karta';
          if (!Array.isArray(r.wpisy)) r.wpisy = [];
        });
        return m;
      }
    } catch (e) { ratuj = !!surowy; /* uszkodzony JSON — ratujemy oryginał poniżej */ }
    // P1-11: kopia ratunkowa uszkodzonego magazynu. Wcześniej historia WSZYSTKICH
    // kart znikała tu w milczeniu i bez śladu.
    if (ratuj && surowy) {
      try { localStorage.setItem(KLUCZ_MAGAZYNU + '.uszkodzony', surowy); } catch (e2) { /* brak miejsca */ }
    }
    return { rozmowy: [], aktywna: null, wersja: 2 };
  }
  function zapiszMagazyn() {
    try {
      // transkrypt trzymany oszczędnie: ostatnie 400 wpisów na rozmowę
      magazyn.rozmowy.forEach(function (r) {
        if (r.wpisy.length > 400) r.wpisy = r.wpisy.slice(-400);
      });
      localStorage.setItem(KLUCZ_MAGAZYNU, JSON.stringify(magazyn));
    } catch (e) {
      // P1-11: QuotaExceededError nie jest połykany — skracamy stopniowo i stajemy
      // na PIERWSZYM progu, który się mieści. Każdy próg testujemy na KOPII, a gdy
      // nie mieści się żaden, pamięć strony zostaje NIETKNIĘTA — 14-decyzje-eadmin-js.md §6 „Zapis magazynu przy przepełnieniu”.
      var progi = [300, 200, 120, 80];
      var zapisano = false;
      var prog = 0;
      // Po całkowitym niepowodzeniu nie powtarzamy drabinki częściej niż raz na
      // 30 s (zapiszMagazyn bywa wołany przy każdym zdarzeniu strumienia).
      if (!(ostatniaKleskaKwoty && Date.now() - ostatniaKleskaKwoty < 30000)) {
        for (var i = 0; i < progi.length && !zapisano; i++) {
          prog = progi[i];
          var kandydat = plytkaKopiaZeSkroceniem(magazyn, prog);
          try {
            localStorage.setItem(KLUCZ_MAGAZYNU, JSON.stringify(kandydat));
            zapisano = true;
          } catch (e2) { /* nadal za dużo — spróbuj ostrzejszego progu */ }
        }
        if (zapisano) {
          ostatniaKleskaKwoty = 0;
          magazyn.rozmowy.forEach(function (r) {
            if (r && Array.isArray(r.wpisy) && r.wpisy.length > prog) r.wpisy = r.wpisy.slice(-prog);
          });
        } else {
          ostatniaKleskaKwoty = Date.now();
        }
      }
      if (!ostrzezonoOKwocie) {
        ostrzezonoOKwocie = true;
        try {
          domWpisInfo(zapisano
            ? '— pamięć przeglądarki pełna: historia kart skrócona do ' + prog + ' ostatnich wpisów na kartę —'
            : '— pamięć przeglądarki pełna: NIE UDAŁO SIĘ zapisać historii; praca istnieje tylko w tym oknie przeglądarki — nie odświeżaj strony —');
        } catch (e3) { /* transkrypt jeszcze nie istnieje (start modułu) */ }
      }
    }
    try {
      document.dispatchEvent(new CustomEvent('ea:wpisy-zmienione'));
    } catch (e) { /* stare przeglądarki */ }
  }

  // P1-17: moduł bywa otwarty dwa razy naraz (nakładka w Hubie + okno /eadmin)
  // na tym samym kluczu magazynu. Scalanie jest asymetryczne: DOKŁADAMY karty
  // nieznane temu oknu i NIGDY nie kasujemy karty już posiadanej — 14-decyzje-eadmin-js.md §7 „Scalanie magazynu między oknami”.
  window.addEventListener('storage', function (ev) {
    if (!ev || ev.key !== KLUCZ_MAGAZYNU || !ev.newValue) return;
    var obcy = null;
    try { obcy = JSON.parse(ev.newValue); } catch (e) { return; }
    if (!obcy || !Array.isArray(obcy.rozmowy)) return;
    var mam = {};
    magazyn.rozmowy.forEach(function (r) { if (r && r.id) mam[r.id] = true; });
    var dodane = 0;
    obcy.rozmowy.forEach(function (r) {
      if (!r || !r.id || mam[r.id]) return;
      if (!r.tytul) r.tytul = 'Karta';
      if (!Array.isArray(r.wpisy)) r.wpisy = [];
      magazyn.rozmowy.push(r);
      dodane++;
    });
    if (!dodane) return;
    // Świadomie NIE wywołujemy tu zapiszMagazyn(): natychmiastowy zapis zwrotny
    // wywołałby wyścig z drugim oknem. Suma utrwali się przy najbliższym
    // naturalnym zapisie tego okna.
    odswiezListeRozmow();
    try { document.dispatchEvent(new CustomEvent('ea:wpisy-zmienione')); } catch (e) { /* stare przeglądarki */ }
  });

  function nowaRozmowa() {
    var poprzednia = rozmowa;
    var r = {
      id: 'r' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6),
      tytul: 'Rozmowa ' + new Date().toLocaleString('pl-PL', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }),
      sesja: null,
      katalog: poprzednia ? poprzednia.katalog : (domyslneEA().katalog_startowy || null),
      uprawnienia: poprzednia
        ? JSON.parse(JSON.stringify(poprzednia.uprawnienia))
        : domyslneUprawnieniaEA(),
      wpisy: []
    };
    magazyn.rozmowy.push(r);
    magazyn.aktywna = r.id;
    zapiszMagazyn();
    return r;
  }

  function ustawAktywna(id) {
    rozmowa = null;
    magazyn.rozmowy.forEach(function (r) { if (r.id === id) rozmowa = r; });
    if (!rozmowa) rozmowa = magazyn.rozmowy[magazyn.rozmowy.length - 1] || nowaRozmowa();
    magazyn.aktywna = rozmowa.id;
    zapiszMagazyn();
    odswiezListeRozmow();
    odswiezSrodowiskoUI(false);
    przerysujTranskrypt();
    odswiezTrybBieguUI();
    odswiezWskaznikKolejki();
    // FAZA 2: zgłoś zmianę aktywnej rozmowy tablicom (jeśli moduł załadowany).
    if (window.eaTablice && typeof window.eaTablice.naZmianeRozmowy === 'function') {
      try { window.eaTablice.naZmianeRozmowy(rozmowa.id); } catch (e) { /* tablice zadaptują się później */ }
    }
  }

  // FAZA 2: udostępnij aktywną rozmowę modułowi tablic (eadmin-tablice.js).
  window.eaAktywnaRozmowa = function () { return rozmowa ? rozmowa.id : null; };

  // G2: pasek KART — każda karta to osobna rozmowa z własną sesją, katalogiem,
  // uprawnieniami i wątkiem (izolacja).
  // P1-23 krok (2): nawigacja ←/→/Home/End wisi na PASKU, bo pasek jest
  // przerysowywany i listener na karcie ginąłby wraz z nią; przełączenie karty
  // wymaga Entera — 14-decyzje-eadmin-js.md §8 „Pasek kart i nawigacja klawiaturą”.
  function eaKartyElementy() {
    var pasek = el('ea-karty');
    return pasek ? Array.prototype.slice.call(pasek.querySelectorAll('.ea-karta')) : [];
  }
  function eaSkupNaAktywnejKarcie() {
    var a = el('ea-karty') && el('ea-karty').querySelector('.ea-karta.aktywna');
    if (a) { try { a.focus(); } catch (e) { /* karta zniknęła w międzyczasie */ } }
  }
  function eaPodepnijKlawiszePaska() {
    var pasek = el('ea-karty');
    if (!pasek || pasek.getAttribute('data-a11y') === '1') return;
    pasek.setAttribute('data-a11y', '1');
    pasek.addEventListener('keydown', function (e) {
      if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight'
          && e.key !== 'Home' && e.key !== 'End') return;
      var karty = eaKartyElementy();
      if (karty.length < 1) return;
      var biezaca = e.target && e.target.closest ? e.target.closest('.ea-karta') : null;
      var i = biezaca ? karty.indexOf(biezaca) : -1;
      var cel;
      if (e.key === 'Home') cel = 0;
      else if (e.key === 'End') cel = karty.length - 1;
      else if (i < 0) cel = 0;
      else cel = (i + (e.key === 'ArrowRight' ? 1 : -1) + karty.length) % karty.length;
      e.preventDefault();
      karty.forEach(function (k, j) { k.tabIndex = (j === cel ? 0 : -1); });
      karty[cel].focus();
    });
  }

  function odswiezListeRozmow() {
    var pasek = el('ea-karty');
    if (!pasek) return;
    eaPodepnijKlawiszePaska();
    pasek.innerHTML = '';
    magazyn.rozmowy.forEach(function (r) {
      var aktywna = !!(rozmowa && r.id === rozmowa.id);
      var karta = document.createElement('div');
      karta.className = 'ea-karta' + (aktywna ? ' aktywna' : '');
      karta.setAttribute('role', 'tab');
      karta.setAttribute('aria-selected', aktywna ? 'true' : 'false');
      // P1-23 krok (2): roving tabindex. Pasek kart to JEDEN przystanek Taba
      // (aktywna karta), a między kartami chodzi się strzałkami — wzorzec WAI-ARIA
      // dla `tablist`. Wcześniej `.ea-karta` nie było osiągalne z klawiatury wcale.
      karta.tabIndex = aktywna ? 0 : -1;
      karta.title = r.tytul + (r.katalog ? '\n' + r.katalog : '\n— katalog nie wybrany —');
      // P1-21: dla karty Z BIEGIEM kropka przestaje być ozdobą i staje się
      // przyciskiem „zatrzymaj bieg tej karty". Pasek kart zna stan każdego biegu
      // (BIEGI[r.id]), ale dotąd wystawiał wyłącznie kropkę bez akcji. Dla kart
      // bez biegu zostaje zwykły <span> — nie robimy z ozdoby przystanku Taba.
      var wBiegu = !!BIEGI[r.id];
      var kropka = document.createElement(wBiegu ? 'button' : 'span');
      kropka.className = 'kropka-sesji' + (wBiegu ? ' bieg' : '');
      if (wBiegu) {
        kropka.type = 'button';
        kropka.title = 'Zatrzymaj bieg tej karty';
        kropka.setAttribute('aria-label', 'Zatrzymaj bieg karty: ' + r.tytul);
        kropka.tabIndex = aktywna ? 0 : -1;
        kropka.addEventListener('click', function (e) {
          e.stopPropagation();          // nie przełączaj się na kartę przy zatrzymaniu
          zatrzymajBieg(BIEGI[r.id]);
        });
        kropka.addEventListener('keydown', function (e) {
          // Enter/Spacja obsługuje przeglądarka; blokujemy tylko wyciek do karty,
          // która na tych klawiszach przełącza rozmowę.
          if (e.key === 'Enter' || e.key === ' ' || e.key === 'Spacebar') e.stopPropagation();
        });
      }
      var nz = document.createElement('span');
      nz.className = 'nz';
      nz.textContent = r.tytul;
      // P1-23 krok (1): zamknięcie karty było <span> — niewidoczne dla klawiatury
      // i dla czytnika ekranu. Teraz przycisk z nazwą dostępną. tabIndex=0 tylko
      // na karcie aktywnej, żeby pasek nie rozrósł się do 2×N przystanków Taba;
      // dla pozostałych kart drogą jest Delete/Backspace na karcie.
      var x = document.createElement('button');
      x.type = 'button';
      x.className = 'x';
      x.innerHTML = ikona('krzyzyk', 12);
      x.title = 'Zakończ rozmowę';
      x.setAttribute('aria-label', 'Zakończ rozmowę: ' + r.tytul);
      x.tabIndex = aktywna ? 0 : -1;
      karta.appendChild(kropka);
      karta.appendChild(nz);
      karta.appendChild(x);
      karta.addEventListener('click', function (e) {
        // `x` jest teraz przyciskiem z <svg> w środku — e.target bywa tym <svg>,
        // więc porównanie tożsamościowe (e.target === x) już by nie zadziałało.
        if (x.contains(e.target)) return;
        if (!aktywna) ustawAktywna(r.id);
      });
      x.addEventListener('click', function (e) {
        e.stopPropagation();
        zakonczRozmowe(r.id);           // E5: dialog „zapisać czy usunąć?”
      });
      karta.addEventListener('keydown', function (e) {
        if (x.contains(e.target)) return;   // Enter/Spacja na przycisku zamknięcia obsługuje przeglądarka
        if (e.key === 'Enter' || e.key === ' ' || e.key === 'Spacebar') {
          e.preventDefault();
          if (!aktywna) { ustawAktywna(r.id); eaSkupNaAktywnejKarcie(); }
        } else if (e.key === 'Delete' || e.key === 'Backspace') {
          e.preventDefault();
          zakonczRozmowe(r.id);
        }
      });
      nz.addEventListener('dblclick', function (e) {
        e.stopPropagation();
        edytujNazweKarty(karta, nz, r);
      });
      pasek.appendChild(karta);
    });
  }

  function edytujNazweKarty(karta, nz, r) {
    var inp = document.createElement('input');
    inp.type = 'text';
    inp.className = 'ea-karta-edycja';
    inp.value = r.tytul;
    karta.replaceChild(inp, nz);
    inp.focus();
    inp.select();
    var zakonczone = false;
    function zatwierdz() {
      if (zakonczone) return;
      zakonczone = true;
      var nowa = (inp.value || '').trim().slice(0, 60);
      if (nowa) r.tytul = nowa;
      zapiszMagazyn();
      odswiezListeRozmow();
    }
    inp.addEventListener('keydown', function (e) {
      if (e.key === 'Enter') { e.preventDefault(); zatwierdz(); }
      else if (e.key === 'Escape') { e.preventDefault(); zakonczone = true; odswiezListeRozmow(); }
    });
    inp.addEventListener('blur', zatwierdz);
  }

  function zamknijRozmowe(id) {
    var idx = -1;
    magazyn.rozmowy.forEach(function (r, i) { if (r.id === id) idx = i; });
    if (idx < 0) return;
    if (BIEGI[id]) {
      // P1-14: odmowa dotyczy karty o podanym `id` — także wtedy, gdy Operator
      // kliknął przycisk zamknięcia na karcie NIEAKTYWNEJ. Komunikat idzie do jej transkryptu,
      // nie do karty widocznej.
      dodajWpisInfo('— nie można zakończyć rozmowy w trakcie jej biegu; najpierw zatrzymaj bieg tej karty —',
                    magazyn.rozmowy[idx]);
      return;
    }
    var byloAktywne = !!(rozmowa && rozmowa.id === id);
    magazyn.rozmowy.splice(idx, 1);
    if (!magazyn.rozmowy.length) {
      rozmowa = nowaRozmowa();
      ustawAktywna(rozmowa.id);
      return;
    }
    if (byloAktywne) {
      var nast = magazyn.rozmowy[Math.min(idx, magazyn.rozmowy.length - 1)];
      ustawAktywna(nast.id);
    } else {
      zapiszMagazyn();
      odswiezListeRozmow();
    }
  }

  /* środowisko: stan rozmowy → zdarzenie (chipy kompozytora; dawny panel
        boczny i pasek RW/BASH/SSH usunięte z HTML) */
  /* `idKarty` mówi, KTÓREJ karty dotyczy zmiana — przy podwójnym czacie oba
     paski chipów słyszą to samo zdarzenie. Brak argumentu = karta aktywna — 14-decyzje-eadmin-js.md §9 „Zdarzenie zmiany środowiska i adresowanie karty”. */
  function odswiezSrodowiskoUI(plakietki, idKarty) {
    try {
      document.dispatchEvent(new CustomEvent('ea:stan-zmieniony',
        { detail: { plakietki: !!plakietki, id: idKarty || null } }));
    } catch (e) { /* stare przeglądarki — chipy odpytają stan same */ }
  }

  var zegaryPlakietek = {};
  function pokazPlakietke(id) {
    var p = el(id);
    if (!p) return;
    p.classList.add('widoczna');
    clearTimeout(zegaryPlakietek[id]);
    zegaryPlakietek[id] = setTimeout(function () { p.classList.remove('widoczna'); }, 6000);
  }

  /* PODWÓJNY CZAT: obie funkcje niżej dostały wariant „dla wskazanej karty".
     Kompozytor przestał być singletonem (patrz HOOK.karta) i drugi jego
     egzemplarz musi przestawiać uprawnienia oraz katalog karty, która NIE jest
     na ekranie. Wariant bez karty = karta aktywna, czyli dokładnie dawne
     zachowanie — obie stare nazwy zostają i wołają uogólnioną wersję. */
  function przelaczDla(r, pole) {
    if (!r) return;
    r.uprawnienia[pole] = !r.uprawnienia[pole];
    zapiszMagazyn();
    odswiezSrodowiskoUI(true, r.id);
  }
  function przelacz(pole) { przelaczDla(rozmowa, pole); }
  // Suwaki, profile i katalogi dodatkowe obsługuje pasek chipów kompozytora
  // (eadmin-kompozytor.js) przez API window.EADMIN_HOOK poniżej.
  /* katalog roboczy + drzewo */
  function ustawKatalogDla(r, sciezka) {
    sciezka = (sciezka || '').trim();
    if (!sciezka || !r) return;
    var zmiana = r.katalog && r.katalog !== sciezka;
    r.katalog = sciezka;
    zapiszMagazyn();
    odswiezSrodowiskoUI(false, r.id);
    if (zmiana && r.wpisy.length) {
      dodajWpisInfo('— zmieniono środowisko na ' + sciezka + ' —', r);
    }
  }
  function ustawKatalog(sciezka) { ustawKatalogDla(rozmowa, sciezka); }
  // P3-15: kontener jest WYMAGANY. Dawny fallback `el('ea-drzewo')` był ścieżką
  // martwą — id `ea-drzewo` nie istnieje w eadmin.html ani w żadnym module
  // (w HTML jest tylko klasa `.ea-drzewo`), więc odczyt zawsze zwracał null.
  function wczytajDrzewo(sciezka, kontener) {
    var drzewo = kontener;
    if (!drzewo) return;
    drzewo.innerHTML = '<div style="padding:8px;color:var(--text-4)">Wczytywanie…</div>';
    fetch(API.drzewo + '?sciezka=' + encodeURIComponent(sciezka), { cache: 'no-store' })
      .then(odpowiedzJSON)
      .then(function (d) {
        if (!d.ok) {
          drzewo.innerHTML = '<div style="padding:8px;color:var(--red)">' + eskapuj(d.blad || 'Błąd') + '</div>';
          return;
        }
        drzewo.innerHTML = '';
        var naglowek = document.createElement('div');
        naglowek.className = 'ea-drzewo-naglowek';
        if (d.nadrzedny) {
          var wstecz = document.createElement('button');
          wstecz.innerHTML = ikona('wgore', 13);
          wstecz.title = 'Katalog nadrzędny';
          wstecz.addEventListener('click', function () { wczytajDrzewo(d.nadrzedny, drzewo); });
          naglowek.appendChild(wstecz);
        }
        var biezacy = document.createElement('code');
        biezacy.textContent = d.sciezka;
        naglowek.appendChild(biezacy);
        var uzyj = document.createElement('button');
        uzyj.innerHTML = ikona('ptaszek', 12) + '<span>Ustaw</span>';
        uzyj.className = 'ea-drzewo-uzyj';
        uzyj.style.marginLeft = 'auto';
        uzyj.title = 'Ustaw ten katalog jako roboczy';
        uzyj.addEventListener('click', function () {
          ustawKatalog(d.sciezka);
        });
        naglowek.appendChild(uzyj);
        drzewo.appendChild(naglowek);
        d.pozycje.forEach(function (p) {
          var w = document.createElement('button');
          w.type = 'button';
          w.className = 'ea-wpis' + (p.typ === 'plik' ? ' plik' : '');
          var ik = document.createElement('span');
          ik.className = 'ik';
          ik.innerHTML = ikona(p.typ === 'katalog' ? 'folder' : 'plik', 13);
          var nazwa = document.createElement('span');
          nazwa.className = 'nazwa';
          nazwa.textContent = p.nazwa;
          w.appendChild(ik); w.appendChild(nazwa);
          if (p.typ === 'plik') {
            var rozm = document.createElement('span');
            rozm.className = 'rozm';
            rozm.textContent = ludzkiRozmiar(p.rozmiar);
            w.appendChild(rozm);
          } else {
            w.addEventListener('click', function () {
              wczytajDrzewo(d.sciezka.replace(/\/+$/, '') + '/' + p.nazwa, drzewo);
            });
          }
          drzewo.appendChild(w);
        });
        if (d.obciete) {
          var info = document.createElement('div');
          info.style.cssText = 'padding:6px 8px;color:var(--text-4)';
          info.textContent = '… lista obcięta (limit pozycji)';
          drzewo.appendChild(info);
        }
      })
      .catch(function (e) {
        drzewo.innerHTML = '<div style="padding:8px;color:var(--red)">Błąd sieci: ' + eskapuj(String(e)) + '</div>';
      });
  }

  function ludzkiRozmiar(b) {
    if (b == null) return '';
    if (b < 1024) return b + ' B';
    if (b < 1048576) return (b / 1024).toFixed(0) + ' kB';
    return (b / 1048576).toFixed(1) + ' MB';
  }

  function nazwaZeSciezki(s) {
    s = String(s || '').replace(/\/+$/, '');
    var i = s.lastIndexOf('/');
    return i >= 0 ? s.slice(i + 1) : s;
  }
  // Chip pobrania pliku wygenerowanego przez model (ze ścieżki Write/Edit).
  function dodajChipPobrania(pobraniaEl, sciezka) {
    if (!pobraniaEl || !sciezka) return;
    sciezka = String(sciezka);
    if (sciezka.charAt(0) !== '/' || sciezka.slice(-1) === '…') return;
    var juz = Array.prototype.some.call(pobraniaEl.querySelectorAll('a'), function (a) {
      return a.getAttribute('data-sciezka') === sciezka;
    });
    if (juz) return;
    var a = document.createElement('a');
    a.className = 'ea-pobierz-chip';
    a.href = API.pobierz + '?p=' + encodeURIComponent(sciezka);
    a.setAttribute('download', '');
    a.setAttribute('data-sciezka', sciezka);
    a.title = 'Pobierz ' + sciezka;
    var ik = document.createElement('span'); ik.className = 'ik'; ik.innerHTML = ikona('pobierz', 13);
    var nz = document.createElement('span'); nz.className = 'nz'; nz.textContent = nazwaZeSciezki(sciezka);
    a.appendChild(ik); a.appendChild(nz);
    pobraniaEl.appendChild(a);
    przewin();
  }

  var korzenieDozwolone = [];

  /* status hostów */
  function odswiezStatus() {
    fetch(API.status, { cache: 'no-store' })
      .then(odpowiedzJSON)
      .then(function (d) {
        trybStrumien = !!d.strumien;   // KROK 3: bramka mid-turn (OFF => kolejka jak dotąd)
        /* P2-34: kropki hostów nie istnieją dziś w eadmin.html, więc pętla
           niżej jest bezczynna. Fetcha NIE usuwamy — ta sama odpowiedź ustawia
           bramkę mid-turn i listę dozwolonych katalogów — 14-decyzje-eadmin-js.md §10 „Wskaźniki dostępności hostów”. */
        var mapa = { 'danaco-system': 'kropka-system', 'danaco-data': 'kropka-data', 'komputer-operatora': 'kropka-pc' };
        (d.hosty || []).forEach(function (h) {
          var kropka = el(mapa[h.id]);
          if (!kropka) return;
          kropka.className = 'ea-kropka ' + (h.stan === 'ok' ? 'ok' : h.stan === 'wymaga-konfiguracji' ? 'konfig' : 'blad');
          kropka.parentElement.title = h.etykieta + ' — '
            + (h.stan === 'ok' ? 'połączenie sprawne (' + (h.szczegoly || '') + ')'
               : h.stan === 'wymaga-konfiguracji' ? 'wymaga konfiguracji: ' + (h.szczegoly || '')
               : 'błąd: ' + (h.szczegoly || ''));
        });
        // korzenie dozwolone — wystawiane chipom przez EADMIN_HOOK.korzenie()
        korzenieDozwolone = d.korzenie || [];
      })
      .catch(function () { /* status wróci przy następnym odświeżeniu */ });
  }

  /* transkrypt */
  function eskapuj(t) {
    return String(t == null ? '' : t)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  }

  // Render markdown-lite: bloki kodu (JetBrains Mono na --forest, przycisk
  // „kopiuj"), kod w linii, pogrubienia, nagłówki, listy, akapity.
  function renderujTresc(cel, tekst) {
    cel.innerHTML = '';
    var czesci = String(tekst || '').split(/```/);
    czesci.forEach(function (czesc, i) {
      if (i % 2 === 1) {
        var linie = czesc.replace(/^\n/, '').split('\n');
        var jezyk = /^[\w+-]*$/.test(linie[0] || '') ? linie.shift() : '';
        var kod = linie.join('\n').replace(/\n$/, '');
        var blok = document.createElement('div');
        blok.className = 'ea-blok-kodu';
        var pre = document.createElement('pre');
        var code = document.createElement('code');
        code.textContent = kod;
        if (jezyk) code.setAttribute('data-jezyk', jezyk);
        pre.appendChild(code);
        var kopiuj = document.createElement('button');
        kopiuj.className = 'ea-kopiuj';
        kopiuj.textContent = 'kopiuj';
        kopiuj.addEventListener('click', function () {
          navigator.clipboard.writeText(kod).then(function () {
            kopiuj.innerHTML = ikona('ptaszek', 11) + ' skopiowano';
            setTimeout(function () { kopiuj.textContent = 'kopiuj'; }, 1400);
          });
        });
        blok.appendChild(pre); blok.appendChild(kopiuj);
        cel.appendChild(blok);
      } else if (czesc) {
        var html = eskapuj(czesc)
          .replace(/`([^`\n]+)`/g, '<code>$1</code>')
          .replace(/\*\*([^*\n]+)\*\*/g, '<b>$1</b>')
          .replace(/^### (.+)$/gm, '<h3>$1</h3>')
          .replace(/^## (.+)$/gm, '<h2>$1</h2>')
          .replace(/^# (.+)$/gm, '<h1>$1</h1>')
          .replace(/^[-*] (.+)$/gm, '<li>$1</li>')
          .replace(/(<li>[\s\S]*?<\/li>)(?!\s*<li>)/g, '<ul>$1</ul>')
          .replace(/\n{2,}/g, '</p><p>')
          .replace(/\n/g, '<br>');
        var p = document.createElement('div');
        p.innerHTML = '<p>' + html + '</p>';
        cel.appendChild(p);
      }
    });
  }

  // B2: sticky-bottom. Auto-przewijamy TYLKO gdy Operator jest przy dole
  // (albo gdy wymuszono, np. własna wiadomość / przełączenie karty). Gdy
  // Operator przewinął w górę — zachowujemy jego pozycję i pokazujemy
  // dyskretny przycisk „↓ nowe wiadomości".
  function odlegloscOdDolu(t) {
    return t.scrollHeight - t.scrollTop - t.clientHeight;
  }
  function przewin(wymus) {
    var t = el('ea-transkrypt');
    if (!t) return;
    if (wymus) trzymajDole = true;
    if (trzymajDole) {
      t.scrollTop = t.scrollHeight;
      ukryjNowe();
    } else {
      pokazNowe();
    }
  }
  function pokazNowe() {
    var b = el('ea-nowe-wiadomosci');
    if (b) b.classList.add('widoczny');
  }
  function ukryjNowe() {
    var b = el('ea-nowe-wiadomosci');
    if (b) b.classList.remove('widoczny');
  }
  function ukryjPusty() {
    var p = el('ea-pusty');
    if (p) p.style.display = 'none';
  }

  function domWpisOperatora(tekst, wpisRef) {
    ukryjPusty();
    var otoczka = document.createElement('div');
    otoczka.className = 'ea-wpis-operatora-otoczka';
    var d = document.createElement('div');
    d.className = 'ea-wpis-operatora';
    d.textContent = tekst;
    otoczka.appendChild(d);
    var pasek = document.createElement('div');
    pasek.className = 'ea-akcje-op';
    pasek.setAttribute('role', 'group');
    pasek.setAttribute('aria-label', 'Akcje tej wiadomości');
    /* P2-46: dawniej gole znaki `⧉ ↻ ⑂` jako textContent, bez etykiety dostepnej.
       Czytnik ekranu ogłaszał je jako pojedyncze znaki interpunkcyjne albo
       pomijał, a `⑂` (U+2442) nie ma glifu w wiekszosci krojow UI i potrafil
       wypasc jako pusty prostokat. Teraz: ikona inline SVG (aria-hidden),
       krotka etykieta tekstowa i aria-label z pelnym opisem. */
    function mini(nazwaIkony, etykieta, tytul, fn) {
      var b = document.createElement('button');
      b.type = 'button';
      b.className = 'ea-akcja-op';
      b.title = tytul;
      b.setAttribute('aria-label', tytul);
      b.innerHTML = ikona(nazwaIkony, 12);
      var et = document.createElement('span');
      et.textContent = etykieta;
      b.appendChild(et);
      b.addEventListener('click', fn);
      pasek.appendChild(b);
    }
    mini('kopiuj', 'Kopiuj', 'Kopiuj treść wiadomości', function () {
      if (navigator.clipboard) navigator.clipboard.writeText(tekst);
    });
    mini('powtorz', 'Powtórz', 'Powtórz — wyślij tę wiadomość ponownie', function () {
      if (biegAktywnej()) { dodajWpisInfo('— trwa bieg; zaczekaj na zakończenie —'); return; }
      wyslijZTekstem(tekst);
    });
    // P1-19: dawny tooltip obiecywał rozgałęzienie od wskazanego punktu. Backend
    // dokłada --fork-session do --resume, a to KOPIA CAŁEJ SESJI z nowym
    // identyfikatorem, nie obcięcie historii. Nie obiecujemy cięcia kontekstu,
    // dopóki nie zostanie zaimplementowane.
    mini('rozgalez', 'Rozgałęź',
         'Rozgałęź w nowej karcie — model zachowuje pamięć całej rozmowy źródłowej', function () {
      forkOdWpisu(wpisRef || null, tekst);
    });
    otoczka.appendChild(pasek);
    el('ea-transkrypt-wnetrze').appendChild(otoczka);
    przewin(true);
  }

  // FORK: nowa karta-gałąź od wskazanego wpisu; oryginał nietknięty
  function forkOdWpisu(wpisRef, tekstOper) {
    if (!rozmowa) return;
    var zrodlo = rozmowa;
    var idx = wpisRef ? zrodlo.wpisy.indexOf(wpisRef) : -1;
    if (idx < 0 && tekstOper) {
      for (var i = zrodlo.wpisy.length - 1; i >= 0; i--) {
        if (zrodlo.wpisy[i].rola === 'operator' && zrodlo.wpisy[i].tekst === tekstOper) { idx = i; break; }
      }
    }
    if (idx < 0) idx = zrodlo.wpisy.length - 1;
    var kopia = JSON.parse(JSON.stringify(zrodlo.wpisy.slice(0, idx + 1)));
    var r = nowaRozmowa();
    // P3-19: prefiks rozgałęzienia NIE narasta. Dawniej każdy fork doklejał
    // kolejne „⑂ ” („⑂ ⑂ ⑂ Rozmowa…”), a przycięcie do 60 znaków zjadało
    // resztę tytułu — po kilku gałęziach były nierozróżnialne. Teraz prefiks
    // jest jeden, a poziom zagnieżdżenia niesie liczba: „⑂2 Rozmowa…”.
    var tytulBaz = String(zrodlo.tytul || 'Rozmowa');
    var mFork = tytulBaz.match(/^⑂(\d*)\s+/);
    var poziomFork = 1;
    if (mFork) {
      poziomFork = (parseInt(mFork[1], 10) || 1) + 1;
      tytulBaz = tytulBaz.slice(mFork[0].length);
    }
    r.tytul = ('⑂' + (poziomFork > 1 ? String(poziomFork) : '') + ' ' + tytulBaz).slice(0, 60);
    r.katalog = zrodlo.katalog;
    r.uprawnienia = JSON.parse(JSON.stringify(zrodlo.uprawnienia || {}));
    r.model = zrodlo.model || '';
    r.effort = zrodlo.effort || '';
    r.skille = (zrodlo.skille || []).slice();
    r.narzedzia_wylaczone = (zrodlo.narzedzia_wylaczone || []).slice();
    r.konektory_wylaczone = (zrodlo.konektory_wylaczone || []).slice();
    r.sesja = zrodlo.sesja || null;
    r.fork_pending = !!r.sesja;   // następny bieg: --fork-session (nowa gałąź serwera)
    r.wpisy = kopia;
    // P1-19: model nadal pamięta wszystko PO punkcie rozgałęzienia — ucięcie
    // transkryptu jest wyłącznie wizualne, a stary komunikat o tym milczał.
    // Dwa warianty treści opisują dwa wykluczające się stany (`fork_pending`),
    // więc treść rozgałęziamy tak jak kod — 14-decyzje-eadmin-js.md §11 „Rozgałęzienie karty i treść komunikatu”.
    var tytulZrodla = zrodlo.tytul || 'bez nazwy';
    r.wpisy.push({ rola: 'info', tekst: r.fork_pending
      ? 'Rozgałęziono z karty „' + tytulZrodla + '” od wskazanego miejsca.\n'
        + 'Widok powyżej urwano w punkcie rozgałęzienia — to podział WIZUALNY, dla Twojej wygody.\n'
        + 'Model pamięta natomiast CAŁĄ rozmowę źródłową do jej końca, także to, co było po tym '
        + 'punkcie: gałąź serwerowa (--fork-session) kopiuje sesję w całości.\n'
        + 'Jeśli chcesz, żeby model naprawdę zapomniał dalszą część — załóż NOWĄ KARTĘ zamiast gałęzi.\n'
        + 'Zapisy w obu kartach są od tej chwili niezależne; karta źródłowa pozostaje nietknięta.'
      : 'Rozgałęziono z karty „' + tytulZrodla + '”.\n'
        + 'Karta źródłowa nie odbyła jeszcze żadnego biegu, więc gałąź startuje z PUSTĄ PAMIĘCIĄ '
        + 'MODELU — widoczny powyżej transkrypt jest wyłącznie kopią zapisu w przeglądarce '
        + 'i model go nie zna.' });
    zapiszMagazyn();
    ustawAktywna(r.id);
  }
  function domWpisInfo(tekst) {
    ukryjPusty();
    var d = document.createElement('div');
    // P1-19: `.ea-wpis-info` to pigułka o promieniu 99px, zaprojektowana pod
    // jedno zdanie. Komunikat gałęzi jest wieloakapitowy, więc wpisy z łamaniem
    // wiersza dostają wariant blokowy (reguła w arkuszu kompozytora).
    d.className = 'ea-wpis-info' + (String(tekst).indexOf('\n') >= 0 ? ' dlugi' : '');
    d.textContent = tekst;
    el('ea-transkrypt-wnetrze').appendChild(d);
    przewin();
  }
  function domWpisModelu(meta) {
    ukryjPusty();
    var otoczka = document.createElement('div');
    otoczka.className = 'ea-wpis-modelu';
    var naglowek = document.createElement('div');
    naglowek.className = 'naglowek-biegu';
    naglowek.innerHTML = '<span class="znak"><svg width="13" height="13" viewBox="0 0 96 96" aria-hidden="true" style="vertical-align:-1px"><path fill="var(--dp-akcent,#F0A03A)" d="M48.0 54.5 L36.20 36.04 A14.0 14.0 0 1 1 59.80 36.04 Z"/><path fill="currentColor" d="M48.0 54.5 L37.91 73.95 A14.0 14.0 0 1 1 26.11 53.51 Z"/><path fill="currentColor" d="M48.0 54.5 L69.89 53.51 A14.0 14.0 0 1 1 58.09 73.95 Z"/></svg></span> ' + MARKA
      + (meta && meta.model ? ' · <span>' + eskapuj(meta.model) + '</span>' : '');
    var tresc = document.createElement('div');
    tresc.className = 'ea-tresc';
    var stopka = document.createElement('div');
    stopka.className = 'ea-stopka-biegu';
    var pobrania = document.createElement('div');
    pobrania.className = 'ea-pobrania';
    otoczka.appendChild(naglowek); otoczka.appendChild(tresc); otoczka.appendChild(pobrania); otoczka.appendChild(stopka);
    el('ea-transkrypt-wnetrze').appendChild(otoczka);
    przewin();
    return { otoczka: otoczka, naglowek: naglowek, tresc: tresc, stopka: stopka, pobrania: pobrania, dzialania: [] };
  }
  /* P2-42: `idWywolania` to tool_use_id ze strumienia SSE. Front je wyrzucał,
     a eadmin-transkrypt-tryb.js dobierał zdarzenie heurystyką indeksową i przy
     równoległych narzędziach pokazywał treść INNEGO narzędzia. Domknięcie
     pozycji wymaga jeszcze zmiany w hub_eadmin.py — 14-decyzje-eadmin-js.md §12 „Identyfikator wywołania narzędzia”. */
  function domDzialanie(rodzic, nazwa, wejscie, idWywolania) {
    var d = document.createElement('details');
    d.className = 'ea-dzialanie';
    if (idWywolania) d.setAttribute('data-id-wywolania', idWywolania);
    var s = document.createElement('summary');
    s.innerHTML = '<span class="strzalka">' + ikona('chevron', 12) + '</span><span class="narz">' + eskapuj(nazwa)
      + ':</span><span class="arg">' + eskapuj(wejscie || '') + '</span>';
    var w = document.createElement('div');
    w.className = 'wynik czeka';
    w.textContent = '… w toku';
    d.appendChild(s); d.appendChild(w);
    rodzic.appendChild(d);
    przewin();
    return d;
  }

  // P1-16: odtworzenie blokow myslenia przy przerysowaniu transkryptu.
  // Wezel musi byc IDENTYCZNY z tym, ktory tworzy na zywo
  // eadmin-transkrypt-tryb.js, bo ten sam selektor `.ea-mysl` przelacza
  // widocznosc przy zmianie trybu widoku.
  function domMysl(rodzic, tekst) {
    var seg = document.createElement('div');
    seg.className = 'ea-mysl';
    var tryb = (window.EATRYB && typeof window.EATRYB.aktualny === 'function')
      ? window.EATRYB.aktualny() : 'normal';
    if (tryb !== 'thinking') seg.style.display = 'none';
    var etyk = document.createElement('div');
    etyk.className = 'etyk';
    etyk.textContent = 'Myślenie';
    var tresc = document.createElement('div');
    tresc.textContent = tekst;
    seg.appendChild(etyk);
    seg.appendChild(tresc);
    rodzic.appendChild(seg);
    return seg;
  }

  // P1-14: komunikat należy do KARTY, której dotyczy zdarzenie, a nie do tej
  // na ekranie — domknięcia asynchroniczne wracają często po przełączeniu
  // karty. Do DOM piszemy wyłącznie wtedy, gdy karta docelowa jest widoczna;
  // bez drugiego argumentu zachowanie jest jak dotąd — 14-decyzje-eadmin-js.md §13 „Wpisy informacyjne kierowane do karty”.
  function dodajWpisInfo(tekst, cel) {
    var r = cel || rozmowa;
    if (!r) return;
    if (!Array.isArray(r.wpisy)) r.wpisy = [];
    r.wpisy.push({ rola: 'info', tekst: tekst });
    zapiszMagazyn();
    if (rozmowa && rozmowa.id === r.id) domWpisInfo(tekst);
  }

  // P1-18: panel „Środowisko” został USUNIĘTY, a komunikat nadal do niego
  // odsyłał — i blokował PIERWSZĄ wysyłkę nowego Operatora. Migamy chipem
  // katalogu, żeby wskazanie było wizualne, nie tylko tekstowe — 14-decyzje-eadmin-js.md §14 „Prośba o katalog roboczy”.
  function poprosOKatalog(cel) {
    dodajWpisInfo('— najpierw wybierz katalog roboczy: chip „Wybierz katalog…” nad polem wiadomości —', cel);
    if (window.EAKompozytor && typeof window.EAKompozytor.wskazChipKatalogu === 'function') {
      try { window.EAKompozytor.wskazChipKatalogu(); } catch (e) { /* kompozytor jeszcze nie zamontowany */ }
    }
  }

  // P1-24: zwięzły opis reguł twardych karty. Tryb omijający zgody idzie NA
  // POCZĄTEK i ze znakiem ostrzegawczym — to najbardziej ryzykowny stan modułu.
  function opisUprawnien(u) {
    u = u || {};
    var cz = [];
    if ((u.tryb || '') === 'bypassPermissions') cz.push('⚠ Bypass');
    cz.push(u.zapis ? 'RW' : 'RO');
    if (u.powloka) cz.push('Bash');
    if (u.serwery_ssh) cz.push('SSH');
    return cz.join(' + ');
  }

  // P1-18 + P1-24: stan pusty karty pokazuje, CO karta odziedziczyła —
  // nowaRozmowa() kopiuje komplet uprawnień poprzedniej karty, a pusty
  // transkrypt sugeruje czysty start. Operator musi zobaczyć realny stan
  // ZANIM wyśle pierwsze polecenie — 14-decyzje-eadmin-js.md §15 „Stan pusty karty”.
  function budujPusty() {
    var pusty = document.createElement('div');
    pusty.className = 'ea-pusty';
    pusty.id = 'ea-pusty';
    var u = (rozmowa && rozmowa.uprawnienia) || {};
    var bypass = (u.tryb || '') === 'bypassPermissions';
    var czesci = ['<div class="herb">' + '<span class="ea-herb-sygnet"><svg width="64" height="64" viewBox="0 0 96 96" aria-hidden="true"><path fill="var(--dp-akcent,#F0A03A)" d="M48.0 54.5 L36.20 36.04 A14.0 14.0 0 1 1 59.80 36.04 Z"/><path fill="currentColor" d="M48.0 54.5 L37.91 73.95 A14.0 14.0 0 1 1 26.11 53.51 Z"/><path fill="currentColor" d="M48.0 54.5 L69.89 53.51 A14.0 14.0 0 1 1 58.09 73.95 Z"/></svg></span>' + '</div><h2>' + MARKA + '</h2>'];
    if (rozmowa && rozmowa.katalog) {
      czesci.push('<p class="ea-pusty-srodowisko">Ta karta przejęła środowisko poprzedniej rozmowy:<br>'
        + 'Katalog: <code>' + eskapuj(rozmowa.katalog) + '</code><br>'
        + 'Uprawnienia: <b' + (bypass ? ' class="ostrzega"' : '') + '>'
        + eskapuj(opisUprawnien(u)) + '</b> '
        + '<button type="button" class="ea-pusty-zmien" id="ea-pusty-zmien">zmień</button></p>');
      if (bypass) {
        czesci.push('<p class="ea-pusty-ostrzezenie">⚠ Tryb <b>Bypass permissions</b>: model użyje '
          + 'narzędzi BEZ pytania Cię o zgodę'
          + (u.powloka ? ', łącznie z poleceniami powłoki na koncie <code>ubuntu</code> (sudo)' : '')
          + (u.serwery_ssh ? ' oraz połączeniami SSH do serwerów' : '')
          + '. Tryb został odziedziczony po poprzedniej karcie — nie jest ustawieniem domyślnym.</p>');
      }
      czesci.push('<p>Wydaj polecenie. Katalog i uprawnienia zmienisz w każdej chwili '
        + 'chipami nad polem wiadomości — także w trakcie rozmowy.</p>');
    } else {
      czesci.push('<p>Wybierz <b>katalog roboczy</b> chipem <b>„Wybierz katalog…”</b> nad polem '
        + 'wiadomości, nadaj uprawnienia chipem obok i wydaj polecenie. Uprawnienia oraz katalog '
        + 'możesz zmieniać w każdej chwili — także w trakcie rozmowy.</p>');
    }
    pusty.innerHTML = czesci.join('');
    var zm = pusty.querySelector('#ea-pusty-zmien');
    if (zm) {
      zm.addEventListener('click', function (e) {
        // Chip otwiera menu synchronicznie, a kompozytor zamyka menu nasłuchem
        // 'click' NA DOKUMENCIE — bez stopPropagation i setTimeout menu gasłoby
        // w tym samym kliknięciu, które je otworzyło — 14-decyzje-eadmin-js.md §16 „Otwarcie menu uprawnień ze stanu pustego”.
        e.stopPropagation();
        setTimeout(function () {
          if (window.EAKompozytor && typeof window.EAKompozytor.otworzUprawnienia === 'function') {
            window.EAKompozytor.otworzUprawnienia();
          }
        }, 0);
      });
    }
    return pusty;
  }

  function przerysujTranskrypt() {
    var w = el('ea-transkrypt-wnetrze');
    w.innerHTML = '';
    w.appendChild(budujPusty());
    rozmowa.wpisy.forEach(function (wpis) {
      if (wpis.rola === 'operator') domWpisOperatora(wpis.tekst, wpis);
      else if (wpis.rola === 'info') domWpisInfo(wpis.tekst);
      else if (wpis.rola === 'model') {
        var dom = domWpisModelu({ model: wpis.model });
        renderujTresc(dom.tresc, wpis.tekst);
        // P1-16: `mysli` byly zapisywane w danych, ale nigdy odrysowywane —
        // po powrocie na karte i po odswiezeniu strony myslenie znikalo.
        (wpis.mysli || []).forEach(function (m) { domMysl(dom.tresc, m); });
        (wpis.dzialania || []).forEach(function (dz) {
          var d = domDzialanie(dom.tresc, dz.nazwa, dz.wejscie, dz.id_wywolania);
          var wynik = d.querySelector('.wynik');
          wynik.classList.remove('czeka');
          if (dz.blad) wynik.classList.add('blad');
          wynik.textContent = dz.wynik || '(bez wyniku)';
        });
        (wpis.dzialania || []).forEach(function (dz) {
          if (dz.sciezka) dodajChipPobrania(dom.pobrania, dz.sciezka);
        });
        if (wpis.stopka) dom.stopka.innerHTML = wpis.stopka;
        if (wpis.mozna_cofnac && wpis.id_biegu) {
          dodajPrzyciskCofania(dom, wpis.id_biegu, wpis.zmienione_n, rozmowa);
        }
        var zywy = BIEGI[rozmowa.id];
        if (zywy && zywy.wpis === wpis) {
          // karta wraca na ekran w TRAKCIE biegu — podłącz strumień pod nowy DOM
          zywy.dom = dom;
          zywy.ostatnieDzialanie = null;
          if (zywy.migacz) dom.tresc.appendChild(zywy.migacz);
        } else {
          dodajPasekAkcji(dom, wpis);          // E2: pasek akcji pod odpowiedzią
        }
      }
    });
    if (rozmowa.wpisy.length) ukryjPusty();
    przewin(true);
  }

  /* bieg: wysłanie + SSE */
  // E4: wskaźnik „Danaco Pilot pisze…” w pasku stanu.
  function ustawEtykietePisania(txt) {
    var t = el('ea-pisze-tekst');
    if (t) t.textContent = txt;
  }

  function odswiezTrybBieguUI() {
    var b = biegAktywnej();
    var trwa = !!b;
    // przycisk wysyłania POZOSTAJE aktywny — wiadomość w trakcie biegu karty
    // zostaje wstrzyknięta albo zakolejkowana dla TEJ karty.
    el('ea-wyslij').disabled = false;
    el('ea-stop').style.display = trwa ? '' : 'none';
    odswiezWskaznikKolejki();   // P1-20: wskaźnik zmienia treść i klikalność ze stanem biegu
    var zegarEl = el('ea-czas-biegu');
    zegarEl.classList.toggle('aktywny', trwa);
    var pisze = el('ea-pisze');
    if (pisze) pisze.classList.toggle('aktywny', trwa);
    if (trwa) ustawEtykietePisania(MARKA + ' myśli…');
    clearInterval(zegar);
    if (trwa) {
      zegar = setInterval(function () {
        var bb = biegAktywnej();
        if (!bb) { clearInterval(zegar); return; }
        var s = Math.floor((Date.now() - bb.start) / 1000);
        el('ea-czas-wartosc').textContent = Math.floor(s / 60) + ':' + ('0' + (s % 60)).slice(-2);
      }, 500);
    }
  }

  function wyslij() {
    var tekst = (el('ea-wiadomosc').value || '').trim();
    if (!tekst) return;
    // PODWÓJNY CZAT: adresat rozstrzyga się PRZED prośbą o katalog roboczy.
    // W trybie „tylko drugi czat" karta główna nie jest odbiorcą, więc brak jej
    // katalogu nie ma prawa zatrzymać wysyłki do drugiej karty.
    var duoTryb = 'glowny';
    if (window.EADuo && window.EADuo.aktywny && window.EADuo.aktywny()) {
      duoTryb = (window.EADuo.trybAdresata && window.EADuo.trybAdresata()) || 'oba';
    }
    if (duoTryb !== 'drugi' && !rozmowa.katalog) {
      poprosOKatalog(rozmowa);
      return;
    }
    if (duoTryb !== 'glowny') {
      var duoTekst = tekst;
      setTimeout(function () { window.EADuo.wyslijRownolegle(duoTekst); }, 0);
    }
    el('ea-wiadomosc').value = '';
    if (duoTryb === 'drugi') return;     // główny czat nie dostaje wiadomości
    // B1: gdy trwa bieg — kolejkuj (front jest jednobiegowy, a równoległy bieg
    // na tej samej sesji groziłby utratą odpowiedzi / korupcją --resume).
    // Wiadomość wyśle się automatycznie po zakończeniu bieżącego biegu.
    if (biegAktywnej()) {
      // KROK 3: tryb strumieniowy + brak miękkiej pauzy → NIE kolejkujemy,
      // tylko wstrzykujemy do trwającej tury TEJ karty (mid-turn).
      if (trybStrumien && !wstrzymane) {
        wyslijWstrzykniecie(tekst);
        return;
      }
      kolejkaRozmowy(rozmowa.id).push(tekst);
      odswiezWskaznikKolejki();
      return;
    }
    wyslijZTekstem(tekst);
  }

  // B1: dyskretny wskaźnik „wiadomość w kolejce" pod kompozytorem.
  function odswiezWskaznikKolejki() {
    var w = el('ea-kolejka-wskaznik');
    if (!w) return;
    var kolejka = aktKolejka();
    if (!kolejka.length) {
      w.style.display = 'none';
      w.textContent = '';
      w.classList.remove('klikalny');
      w.removeAttribute('role');
      w.removeAttribute('tabindex');
      w.title = '';
      return;
    }
    var n = kolejka.length;
    var opis = n === 1 ? 'wiadomość w kolejce' : n + ' wiadomości w kolejce';
    // P1-20: skoro „Do kolejki" już nie wysyła sama z siebie, Operator musi mieć
    // JAWNĄ drogę wysłania zaparkowanej wiadomości — inaczej na wolnej karcie
    // wiadomość czekałaby bez końca. Wskaźnik przestaje być tylko napisem.
    if (biegAktywnej()) {
      w.textContent = '⏳ ' + opis + ' — wyślę po zakończeniu bieżącego biegu';
      w.classList.remove('klikalny');
      w.removeAttribute('role');
      w.removeAttribute('tabindex');
      w.title = '';
    } else {
      w.textContent = '⏳ ' + opis + ' — kliknij, aby wysłać teraz';
      w.classList.add('klikalny');
      w.setAttribute('role', 'button');
      w.setAttribute('tabindex', '0');
      w.title = 'Wyślij zaparkowaną wiadomość z kolejki tej karty';
    }
    w.style.display = 'block';
  }

  // P1-20: ręczne „Wyślij kolejkę". Podpięte raz, przy starcie modułu —
  // element wskaźnika istnieje w eadmin.html i nie jest przerysowywany.
  (function () {
    var w = el('ea-kolejka-wskaznik');
    if (!w) return;
    function wyslijZKolejki() {
      if (!w.classList.contains('klikalny')) return;   // trwa bieg — kolejka pójdzie sama
      if (rozmowa) opuscKolejke(rozmowa.id);
    }
    w.addEventListener('click', wyslijZKolejki);
    w.addEventListener('keydown', function (e) {
      if (e.key === 'Enter' || e.key === ' ' || e.key === 'Spacebar') { e.preventDefault(); wyslijZKolejki(); }
    });
  })();

  // B1+: miękka pauza auto-kolejki — Wstrzymaj / Wznów.
  // WSTRZYMAJ: wstrzymane=true; opuscKolejke() nic nie wysyła. Kolejka NIE jest
  // kasowana, a bieżący bieg NIE jest ubijany (to pauza, nie stop).
  // WZNÓW: wstrzymane=false i natychmiastowa próba dosłania (jeśli nie trwa bieg).
  function odswiezWskaznikWstrzymania() {
    var bW = el('ea-wstrzymaj');
    var bR = el('ea-wznow');
    var plak = el('ea-pauza-plakietka');
    var komp = document.querySelector('.ea-kompozytor');
    // Wstrzymaj aktywny (klikalny) gdy auto-kolejka WŁĄCZONA; Wznów gdy WYŁĄCZONA.
    if (bW) { bW.disabled = !autoKolejka; bW.classList.toggle('aktywny', autoKolejka); bW.title = autoKolejka ? 'Wstrzymaj auto-kolejkę zadań' : 'Auto-kolejka jest wstrzymana'; }
    if (bR) { bR.disabled = autoKolejka; bR.classList.toggle('aktywny', !autoKolejka); bR.title = autoKolejka ? 'Auto-kolejka jest aktywna' : 'Wznów — uzbrój auto-kolejkę i podejmij następne zadanie'; }
    // POPRAWKA UI 01.09: plakietka stoi teraz za etykietą „AUTO-KOLEJKA” w nagłówku — sam stan, bez powtarzania nazwy.
    if (plak) { plak.style.display = autoKolejka ? 'inline-flex' : 'none'; if (autoKolejka) plak.textContent = '● aktywna'; }
    // Auto-kolejka NIE blokuje wpisywania — kompozytor pozostaje w stanie normalnym.
    if (komp) komp.classList.remove('wstrzymane');
  }

  // Uzbrojenie/rozbrojenie AUTO-KOLEJKI ZADAŃ (przyciski Wstrzymaj/Wznów).
  // NIE dotyka pauzy kolejki wiadomości (wstrzymane) — to niezależny mechanizm.
  function ustawAutoKolejka(v) {
    autoKolejka = !!v;
    try { localStorage.setItem(KLUCZ_AUTOKOLEJKA, autoKolejka ? '1' : '0'); } catch(e){ window.__danacoUsterka && window.__danacoUsterka(e, 'eadmin.js:1174'); }
    odswiezWskaznikWstrzymania();
    // WZNÓW: gdy wolne i kolejka wiadomości pusta — podejmij następne zadanie z tablicy.
    if (autoKolejka && !biegAktywnej() && !aktKolejka().length) setTimeout(opuscKolejkeZadan, 0);
  }
  // Niezależna miękka pauza kolejki wiadomości (bez przypisania do przycisków po zmianie).
  function ustawWstrzymane(v) {
    wstrzymane = !!v;
    try { localStorage.setItem(KLUCZ_WSTRZYMANE, wstrzymane ? '1' : '0'); } catch(e){ window.__danacoUsterka && window.__danacoUsterka(e, 'eadmin.js:1182'); }
    if (!wstrzymane && !biegAktywnej() && aktKolejka().length) setTimeout(function () { opuscKolejke(rozmowa && rozmowa.id); }, 0);
  }

  /* Środowiska pracy należą do karty, nie do okna. Karty sprzed rozdzielenia
     nie mają pola `srodowiska` — dla nich obowiązuje dawny wybór wspólny. */
  function srodowiskaRozmowy(r) {
    if (r && Array.isArray(r.srodowiska)) return r.srodowiska.slice();
    return (window.EAKompozytor && window.EAKompozytor.srodowiska()) || [];
  }
  function srodowiskaZadania(r) {
    var l = srodowiskaRozmowy(r);
    return l.length ? l : undefined;
  }

  // B1: opróżnij kolejkę — wyślij następną zakolejkowaną wiadomość (jeśli jest)
  // po zakończeniu bieżącego biegu. Kolejne wyślą się łańcuchowo (każdy koniec
  // biegu wywoła tę funkcję ponownie).
  function opuscKolejke(idRozmowy) {
    if (wstrzymane) return;        // B1+: miękka pauza — kolejka czeka nienaruszona
    var r = null;
    var szukane = idRozmowy || (rozmowa && rozmowa.id);
    magazyn.rozmowy.forEach(function (x) { if (x.id === szukane) r = x; });
    if (!r || BIEGI[r.id]) return;
    var kolejka = kolejkaRozmowy(r.id);
    if (!kolejka.length) return;
    if (!r.katalog) { odswiezWskaznikKolejki(); return; }
    var tekst = kolejka.shift();
    odswiezWskaznikKolejki();
    wyslijZTekstem(tekst, r);
  }

  // AUTO-KOLEJKA ZADAŃ: dyspozytor tablicy „Kolejka"
  // Gdy auto-kolejka uzbrojona, nie trwa bieg, kolejka wiadomości pusta i nic nie jest
  // „w trakcie" — pobierz następne zadanie z tablicy, oznacz je „w trakcie" i uruchom jako
  // nowy bieg. Zadanie niesie kontrakt: zakończ ⟦kolejka:zrobione⟧ albo ⟦kolejka:czeka⟧.
  function opuscKolejkeZadan() {
    if (!autoKolejka || biegAktywnej() || aktKolejka().length || zadanieAktywne) return;
    if (!rozmowa || !rozmowa.katalog) return;
    if (!window.eaTablice || typeof window.eaTablice.nastepneZadanie !== 'function') return;
    window.eaTablice.nastepneZadanie().then(function (z) {
      if (!z) return;                                   // brak zadań do zrobienia
      if (!autoKolejka || biegAktywnej() || aktKolejka().length || zadanieAktywne) return; // stan mógł się zmienić
      zadanieAktywne = z.id;
      return window.eaTablice.ustawStatusZadania(z.id, 'w_trakcie').then(function () {
        var odp = z.odpowiedzi || [];
        var wznowienie = odp.length
          ? '\n\nODPOWIEDZI OPERATORA (zadanie wznowione po odpowiedzi na tablicy):\n'
            + odp.map(function (o, i) {
                var t = typeof o === 'string' ? o : (o && (o.tekst || o.sciezka)) || '';
                var plik = o && o.sciezka && !o.tekst ? ' [plik: ' + o.sciezka + ']' : '';
                return (i + 1) + '. ' + t + plik;
              }).join('\n')
          : '';
        var kom = '▶ [Auto-kolejka] Podejmuję zadanie z kolejki: «' + z.naglowek + '» (id ' + z.id + ').\n\n'
          + (z.opis || '') + wznowienie + '\n\n'
          + '— Po pełnym ukończeniu zakończ odpowiedź znacznikiem ⟦kolejka:zrobione⟧. '
          + 'Jeśli potrzebujesz decyzji Operatora lub materiałów — zakończ ⟦kolejka:czeka⟧ '
          + 'i opisz czego brakuje na tablicy Wymiana.';
        wyslijZTekstem(kom);
      });
    }).catch(function () { zadanieAktywne = null; });
  }

  // Po zakończeniu biegu będącego realizacją zadania: odczytaj znacznik kontrolny,
  // oznacz status na tablicy i (jeśli zrobione) podaj następne zadanie.
  function obsluzUkonczenieZadania(wpisModelu, dane) {
    if (!zadanieAktywne) {
      // Bieg nie-zadaniowy: jeśli auto-kolejka uzbrojona i wolne — podejmij pierwsze zadanie.
      if (autoKolejka && !aktKolejka().length && !biegAktywnej()) setTimeout(opuscKolejkeZadan, 400);
      return;
    }
    var id = zadanieAktywne;
    var txt = (wpisModelu && wpisModelu.tekst) || '';
    var et = window.eaTablice && window.eaTablice.ustawStatusZadania;
    // Błąd lub przerwanie biegu → zadanie „czeka na Ciebie", NIE kaskadujemy dalej.
    if (dane && (dane.blad || dane.przerwano)) {
      if (et) window.eaTablice.ustawStatusZadania(id, 'czeka_na_ciebie');
      zadanieAktywne = null;
      return;
    }
    if (ZNACZNIK_ZROBIONE.test(txt)) {
      zadanieAktywne = null;
      if (et) window.eaTablice.ustawStatusZadania(id, 'zrobione');
      if (autoKolejka && !aktKolejka().length && !biegAktywnej()) setTimeout(opuscKolejkeZadan, 500);
    } else if (ZNACZNIK_CZEKA.test(txt)) {
      zadanieAktywne = null;
      if (et) window.eaTablice.ustawStatusZadania(id, 'czeka_na_ciebie');
    }
    // Brak znacznika → zadanie nadal „w trakcie" (np. praca w tle); nie kaskadujemy.
  }

  // E2: „Powtórz” — ponów to samo zapytanie jako NOWY bieg tej samej sesji
  // (backend kontynuuje przez --resume, jeśli sesja jest ustawiona).
  function powtorz(tekst) {
    if (biegAktywnej()) { dodajWpisInfo('— trwa bieg tej karty; zaczekaj na zakończenie, aby powtórzyć zapytanie —'); return; }
    if (!tekst) return;
    if (!rozmowa.katalog) { poprosOKatalog(rozmowa); return; }
    dodajWpisInfo('— ponawiam poprzednie zapytanie —');
    wyslijZTekstem(tekst);
  }

  function wyslijZTekstem(tekst, rozmowaCel) {
    var r = rozmowaCel || rozmowa;
    if (!r || BIEGI[r.id]) return;
    var naEkranie = !!(rozmowa && rozmowa.id === r.id);
    var wpisOp = { rola: 'operator', tekst: tekst };
    r.wpisy.push(wpisOp);
    if (r.wpisy.length <= 2) {
      r.tytul = tekst.slice(0, 42) + (tekst.length > 42 ? '…' : '');
      odswiezListeRozmow();
    }
    zapiszMagazyn();
    if (naEkranie) domWpisOperatora(tekst, wpisOp);

    var prefiks = '';
    if (naEkranie && zalaczniki.length) {
      prefiks = zalaczniki.map(function (z) { return '[ZAŁĄCZNIK: ' + z.sciezka + ']'; }).join('\n') + '\n\n';
      dodajWpisInfo('— załączono do katalogu roboczego: '
        + zalaczniki.map(function (z) { return z.nazwa; }).join(', ') + ' —', r);
    }

    var idBiegu = 'eadm-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 8);
    var cialo = {
      wiadomosc: prefiks + tekst,
      sesja: r.sesja || undefined,
      id_biegu: idBiegu,
      id_rozmowy: r.id,   // KROK 3: włącza backendową ścieżkę strumieniową (gdy flaga ON)
      katalog_roboczy: r.katalog,
      uprawnienia: {
        zapis: !!r.uprawnienia.zapis,
        powloka: !!r.uprawnienia.powloka,
        serwery_ssh: !!r.uprawnienia.serwery_ssh,
        dodatkowe_katalogi: r.uprawnienia.dodatkowe_katalogi || []
      },
      tryb_uprawnien: r.uprawnienia.tryb || undefined,
      skille: r.skille || [],
      narzedzia_wylaczone: r.narzedzia_wylaczone || [],
      konektory_wylaczone: r.konektory_wylaczone || [],
      model: r.model || undefined,
      effort: r.effort || undefined,
      fork_sesji: r.fork_pending || undefined,
      srodowiska: srodowiskaZadania(r),
      limit_s: domyslneEA().limit_czasu_s || undefined
    };
    if (naEkranie) { zalaczniki = []; odswiezZalaczniki(); }
    var wpisModelu = { rola: 'model', tekst: '', model: cialo.model, dzialania: [], stopka: '',
                       id_biegu: idBiegu, mozna_cofnac: false, zmienione_n: 0 };
    r.wpisy.push(wpisModelu);
    var bieg = { id: idBiegu, rozmowa: r, wpis: wpisModelu, dom: null, migacz: null,
                 tekst: '', zrodlo: null, ostatnieDzialanie: null, start: Date.now() };
    BIEGI[r.id] = bieg;
    if (naEkranie) bieg.dom = domWpisModelu({ model: cialo.model });
    odswiezTrybBieguUI();
    odswiezListeRozmow();

    // udostępniony katalog: sync Operator→serwer + znacznik w żądaniu
    (window.DanacoUdostepnienia
      ? window.DanacoUdostepnienia.przedWyslaniem('eadmin', r.id, cialo)
      : Promise.resolve()
    ).then(function () {
      return fetch(API.czat, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(cialo)
      });
    }).then(function (odp) { return odpowiedzJSON(odp).then(function (d) { return { status: odp.status, dane: d }; }); })
      .then(function (o) {
        if (!o.dane.ok) throw new Error(o.dane.blad || ('HTTP ' + o.status));
        // P1-10: backend odsyła efektywny limit biegu — jest podstawą limitu
        // ciszy strażnika. Utrwalamy go we wpisie, żeby po F5 (P1-12) odtworzony
        // bieg nie spadał na krótką wartość zapasową.
        if (o.dane.limit_s) { bieg.limit_s = o.dane.limit_s; wpisModelu.limit_s = o.dane.limit_s; }
        if (r.fork_pending) { r.fork_pending = false; zapiszMagazyn(); }
        otworzStrumien(bieg);
      })
      .catch(function (e) {
        zakonczBieg(bieg, { ok: false, blad: String(e.message || e) });
      });
  }

  // KROK 3: wysłanie W TRAKCIE tury — backend wstrzykuje wiadomość do żywej
  // sesji i odpowiedź płynie ISTNIEJĄCYM strumieniem, więc nic nie otwieramy.
  // Przypadki brzegowe (koniec tury w wyścigu, 409 zmiana kontekstu) — 14-decyzje-eadmin-js.md §17 „Wysyłka w trakcie tury (KROK 3)”.
  function wyslijWstrzykniecie(tekst) {
    var r = rozmowa;
    var wpisOp2 = { rola: 'operator', tekst: tekst };
    r.wpisy.push(wpisOp2);
    zapiszMagazyn();
    domWpisOperatora(tekst, wpisOp2);
    dodajWpisInfo('— wysłano w trakcie pracy (wstrzyknięcie do bieżącej tury) —', r);

    var prefiks = '';
    if (zalaczniki.length) {
      prefiks = zalaczniki.map(function (z) { return '[ZAŁĄCZNIK: ' + z.sciezka + ']'; }).join('\n') + '\n\n';
      dodajWpisInfo('— załączono do katalogu roboczego: '
        + zalaczniki.map(function (z) { return z.nazwa; }).join(', ') + ' —', r);
    }
    var nowyId = 'eadm-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 8);
    var cialo = {
      wiadomosc: prefiks + tekst,
      sesja: rozmowa.sesja || undefined,
      id_biegu: nowyId,
      id_rozmowy: rozmowa.id,
      katalog_roboczy: rozmowa.katalog,
      uprawnienia: {
        zapis: !!rozmowa.uprawnienia.zapis,
        powloka: !!rozmowa.uprawnienia.powloka,
        serwery_ssh: !!rozmowa.uprawnienia.serwery_ssh,
        dodatkowe_katalogi: rozmowa.uprawnienia.dodatkowe_katalogi || []
      },
      tryb_uprawnien: rozmowa.uprawnienia.tryb || undefined,
      skille: rozmowa.skille || [],
      narzedzia_wylaczone: rozmowa.narzedzia_wylaczone || [],
      konektory_wylaczone: rozmowa.konektory_wylaczone || [],
      model: r.model || undefined,
      effort: r.effort || undefined,
      fork_sesji: r.fork_pending || undefined,
      srodowiska: srodowiskaZadania(r),
      limit_s: domyslneEA().limit_czasu_s || undefined
    };
    zalaczniki = [];
    odswiezZalaczniki();

    // udostępniony katalog: sync Operator→serwer + znacznik w żądaniu
    (window.DanacoUdostepnienia
      ? window.DanacoUdostepnienia.przedWyslaniem('eadmin', rozmowa.id, cialo)
      : Promise.resolve()
    ).then(function () {
      return fetch(API.czat, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(cialo)
      });
    }).then(function (r) { return odpowiedzJSON(r).then(function (d) { return { status: r.status, dane: d }; }); })
      .then(function (o) {
        if (!o.dane.ok) {
          if (o.dane.wstrzykniecie_odrzucone) {
            // kontekst zmienił się w trakcie tury — nie mieszamy; doślemy po biegu.
            kolejkaRozmowy(r.id).unshift(tekst);
            odswiezWskaznikKolejki();
            // P1-14: domknięcie ma `r` — odpowiedź 409 potrafi wrócić po
            // przełączeniu karty; komunikat musi trafić do karty, której dotyczy.
            dodajWpisInfo('— kontekst zmienił się w trakcie tury; doślę tę wiadomość po zakończeniu biegu —', r);
            return;
          }
          throw new Error(o.dane.blad || ('HTTP ' + o.status));
        }
        if (o.dane.wstrzykniete) {
          // wstrzyknięto do trwającej tury — odpowiedź płynie już otwartym strumieniem.
          return;
        }
        // wyścig: tura się zakończyła zanim doszło żądanie → backend zaczął NOWY
        // bieg. Otwieramy dla niego strumień (jak w zwykłej ścieżce).
        var idBiegu2 = o.dane.id_biegu || nowyId;
        var wpisModelu = { rola: 'model', tekst: '', model: cialo.model, dzialania: [], stopka: '',
                           id_biegu: idBiegu2, mozna_cofnac: false, zmienione_n: 0 };
        r.wpisy.push(wpisModelu);
        var bieg2 = { id: idBiegu2, rozmowa: r, wpis: wpisModelu, dom: null, migacz: null,
                      tekst: '', zrodlo: null, ostatnieDzialanie: null, start: Date.now() };
        if (o.dane.limit_s) { bieg2.limit_s = o.dane.limit_s; wpisModelu.limit_s = o.dane.limit_s; }  // P1-10
        BIEGI[r.id] = bieg2;
        if (rozmowa && rozmowa.id === r.id) bieg2.dom = domWpisModelu({ model: cialo.model });
        odswiezTrybBieguUI();
        odswiezListeRozmow();
        otworzStrumien(bieg2);
      })
      .catch(function (e) {
        dodajWpisInfo('— nie udało się wstrzyknąć wiadomości: ' + String(e.message || e) + '; wróci do kolejki —', r);
        kolejkaRozmowy(r.id).push(tekst);
        odswiezWskaznikKolejki();
      });
  }

  // P1-10: strażnik ciszy biegu. EventSource przy zerwaniu sieci ponawia
  // połączenie w stanie CONNECTING i NIGDY nie osiąga CLOSED, więc gałąź
  // `readyState === 2` zostawiała kartę zablokowaną na stałe — 14-decyzje-eadmin-js.md §18 „Strażnik ciszy biegu”.
  var LIMIT_CISZY_ZAPASOWY_MS = 300000;
  function limitCiszyMs(bieg) {
    var s = Number((bieg && bieg.limit_s) || domyslneEA().limit_czasu_s || 0);
    if (s > 0) return s * 1000 + 60000;
    return LIMIT_CISZY_ZAPASOWY_MS;
  }

  function otworzStrumien(bieg) {
    var wpisModelu = bieg.wpis;
    var r = bieg.rozmowa;
    bieg.migacz = document.createElement('span');
    bieg.migacz.className = 'ea-migacz';
    function domZyje() {
      return !!(bieg.dom && bieg.dom.tresc && bieg.dom.tresc.isConnected);
    }
    function naEkranie() { return !!(rozmowa && rozmowa.id === r.id); }
    if (domZyje()) bieg.dom.tresc.appendChild(bieg.migacz);
    var zrodlo = new EventSource(API.strumien(bieg.id));
    bieg.zrodlo = zrodlo;

    // P1-10: watchdog — każde zdarzenie strumienia odświeża `ostatniRuch`;
    // cisza dłuższa niż LIMIT_CISZY_MS zwalnia kartę zamiast blokować ją bez wyjścia.
    var LIMIT_CISZY_MS = limitCiszyMs(bieg);
    bieg.ostatniRuch = Date.now();
    if (bieg.straznik) { clearInterval(bieg.straznik); bieg.straznik = null; }
    bieg.straznik = setInterval(function () {
      if (BIEGI[r.id] !== bieg) { clearInterval(bieg.straznik); bieg.straznik = null; return; }
      if (Date.now() - bieg.ostatniRuch > LIMIT_CISZY_MS) {
        zakonczBieg(bieg, { ok: false, blad: 'Brak zdarzeń przez '
          + Math.round(LIMIT_CISZY_MS / 60000) + ' min — bieg uznany za zerwany.' });
      }
    }, 15000);

    zrodlo.addEventListener('init', function (e) {
      bieg.ostatniRuch = Date.now();
      var d = JSON.parse(e.data);
      if (d.sesja) { r.sesja = d.sesja; zapiszMagazyn(); }
      if (d.model) {
        if (domZyje()) {
          bieg.dom.naglowek.innerHTML = '<span class="znak"><svg width="13" height="13" viewBox="0 0 96 96" aria-hidden="true" style="vertical-align:-1px"><path fill="var(--dp-akcent,#F0A03A)" d="M48.0 54.5 L36.20 36.04 A14.0 14.0 0 1 1 59.80 36.04 Z"/><path fill="currentColor" d="M48.0 54.5 L37.91 73.95 A14.0 14.0 0 1 1 26.11 53.51 Z"/><path fill="currentColor" d="M48.0 54.5 L69.89 53.51 A14.0 14.0 0 1 1 58.09 73.95 Z"/></svg></span> ' + MARKA + ' · '
            + eskapuj(d.model) + ' · ' + eskapuj(d.katalog || r.katalog);
        }
        wpisModelu.model = d.model;
      }
    });
    zrodlo.addEventListener('text', function (e) {
      bieg.ostatniRuch = Date.now();
      var d = JSON.parse(e.data);
      if (naEkranie()) ustawEtykietePisania(MARKA + ' pisze…');
      bieg.tekst += (bieg.tekst ? '\n\n' : '') + d.tekst;
      wpisModelu.tekst = bieg.tekst;
      if (domZyje()) {
        // P2-32: nowy wezel zakladamy tylko wtedy, gdy poprzedni nie istnieje
        // albo zostal odlaczony (rdzen podmienia bieg.dom przy powrocie na karte).
        if (!bieg.segmentTekstu || !bieg.segmentTekstu.isConnected) {
          bieg.segmentTekstu = document.createElement('div');
          bieg.tekstSegmentu = '';
          bieg.dom.tresc.appendChild(bieg.segmentTekstu);
        }
        bieg.tekstSegmentu += (bieg.tekstSegmentu ? '\n\n' : '') + d.tekst;
        renderujTresc(bieg.segmentTekstu, bieg.tekstSegmentu);
        bieg.migacz.remove();
        bieg.dom.tresc.appendChild(bieg.migacz);
      }
      zapiszMagazyn();
      if (naEkranie()) przewin();
    });
    zrodlo.addEventListener('narzedzie', function (e) {
      bieg.ostatniRuch = Date.now();
      var d = JSON.parse(e.data);
      if (naEkranie()) ustawEtykietePisania(MARKA + ' pracuje…');
      wpisModelu.dzialania.push({ nazwa: d.nazwa, wejscie: d.wejscie, sciezka: d.sciezka || '',
                                 id_wywolania: d.id_wywolania || '', wynik: '', blad: false });
      // P2-32: dzialanie narzedzia zamyka biezacy segment tekstu — kolejny tekst
      // zaczyna nowy wezel PO tym dzialaniu, wiec przeplot zostaje zachowany.
      bieg.segmentTekstu = null;
      bieg.tekstSegmentu = '';
      if (domZyje()) {
        bieg.migacz.remove();
        bieg.ostatnieDzialanie = domDzialanie(bieg.dom.tresc, d.nazwa, d.wejscie, d.id_wywolania);
        if (d.sciezka) dodajChipPobrania(bieg.dom.pobrania, d.sciezka);
        bieg.dom.tresc.appendChild(bieg.migacz);
      } else {
        bieg.ostatnieDzialanie = null;
      }
    });
    zrodlo.addEventListener('wynik_narzedzia', function (e) {
      bieg.ostatniRuch = Date.now();
      var d = JSON.parse(e.data);
      if (bieg.ostatnieDzialanie && bieg.ostatnieDzialanie.isConnected) {
        var w = bieg.ostatnieDzialanie.querySelector('.wynik');
        w.classList.remove('czeka');
        if (d.blad) w.classList.add('blad');
        w.textContent = d.skrot || '(bez treści)';
      }
      var dz = wpisModelu.dzialania[wpisModelu.dzialania.length - 1];
      if (dz && !dz.wynik) { dz.wynik = d.skrot; dz.blad = !!d.blad; }
      zapiszMagazyn();
    });
    zrodlo.addEventListener('koniec', function (e) {
      bieg.ostatniRuch = Date.now();
      bieg.migacz.remove();
      zakonczBieg(bieg, JSON.parse(e.data));
    });
    // E-1: punkt wpięcia trybów widoku (Thinking na żywo).
    // P1-15: haczyk wołamy ZAWSZE, także bez żywego węzła DOM — nasłuch
    // zdarzenia 'myslenie' rejestruje się WEWNĄTRZ haczyka.
    // P1-16: haczyk dostaje ŻYWY uchwyt biegu, dwiema drogami, bo pośrednie
    // ogniwa przekazują dalej tylko cztery argumenty — 14-decyzje-eadmin-js.md §19 „Haczyk trybów widoku strumienia”.
    if (window.EADMIN_HOOK && typeof window.EADMIN_HOOK.naNowyStrumien === 'function') {
      try {
        zrodlo.__eaBieg = bieg;
        window.EADMIN_HOOK.naNowyStrumien(zrodlo, wpisModelu, bieg.dom, bieg.migacz, bieg);
      }
      catch (blad) { console.warn('[eadmin] naNowyStrumien:', blad); }
    }
    zrodlo.onerror = function () {
      if (BIEGI[r.id] === bieg) {
        // EventSource sam wznowi (retry); twardy błąd tylko gdy CLOSED
        if (zrodlo.readyState === 2) {
          zakonczBieg(bieg, { ok: false, blad: 'Strumień zdarzeń przerwany.' });
        }
      }
    };
  }

  function zakonczBieg(bieg, dane) {
    var wpisModelu = bieg.wpis || {};
    var r = bieg.rozmowa;
    if (bieg.zrodlo) { try { bieg.zrodlo.close(); } catch(_){ window.__danacoUsterka && window.__danacoUsterka(_, 'eadmin.js:1588'); } bieg.zrodlo = null; }
    if (bieg.straznik) { clearInterval(bieg.straznik); bieg.straznik = null; }   // P1-10
    if (BIEGI[r.id] === bieg) delete BIEGI[r.id];
    odswiezTrybBieguUI();
    odswiezListeRozmow();
    if (dane.sesja) r.sesja = dane.sesja;
    var czesci = [];
    if (dane.czas_s != null) czesci.push('czas: <b>' + dane.czas_s + ' s</b>');
    if (dane.tury != null) czesci.push('tury: <b>' + dane.tury + '</b>');
    if (dane.koszt_usd != null) czesci.push('koszt: <b>' + Number(dane.koszt_usd).toFixed(4) + ' $</b>');
    if (dane.przerwano) czesci.push('<span class="blad">' + ikona('stop', 11) + ' przerwano</span>');
    else if (dane.blad) czesci.push('<span class="blad">' + ikona('krzyzyk', 11) + ' ' + eskapuj(dane.blad) + '</span>');
    var domZyje = !!(bieg.dom && bieg.dom.tresc && bieg.dom.tresc.isConnected);
    if (domZyje) bieg.dom.stopka.innerHTML = czesci.join(' · ');
    wpisModelu.stopka = czesci.join(' · ');
    if (!wpisModelu.tekst && dane.blad && domZyje) {
      var segment = document.createElement('div');
      renderujTresc(segment, '(bez odpowiedzi — ' + dane.blad + ')');
      bieg.dom.tresc.appendChild(segment);
    }
    // G6: bieg zmienił pliki i ma snapshot → przycisk cofania w tym biegu.
    if (dane.mozna_cofnac) {
      wpisModelu.mozna_cofnac = true;
      wpisModelu.id_biegu = wpisModelu.id_biegu || bieg.id;
      wpisModelu.zmienione_n = dane.zmienione || 0;
      if (domZyje) dodajPrzyciskCofania(bieg.dom, wpisModelu.id_biegu, dane.zmienione, r);
    }
    if (domZyje) dodajPasekAkcji(bieg.dom, wpisModelu);   // E2: pasek akcji pod gotową odpowiedzią
    // synchronizacja zwrotna udostępnionego katalogu (RW) po odpowiedzi
    if (window.DanacoUdostepnienia)
      window.DanacoUdostepnienia.poOdpowiedzi('eadmin', r.id);
    // AUTO-KOLEJKA: odczytaj znacznik kontrolny z odpowiedzi PRZED jego usunięciem z widoku.
    obsluzUkonczenieZadania(wpisModelu, dane);
    // Usuń znaczniki ⟦kolejka:…⟧ z zapisu i z widoku (nie zaśmiecają rozmowy).
    if (wpisModelu.tekst) wpisModelu.tekst = wpisModelu.tekst.replace(ZNACZNIKI_KOLEJKI, '').replace(/\n{3,}/g, '\n\n').trim();
    if (domZyje) bieg.dom.tresc.innerHTML = bieg.dom.tresc.innerHTML.replace(ZNACZNIKI_KOLEJKI, '');
    zapiszMagazyn();
    if (rozmowa && rozmowa.id === r.id) {
      przewin();
      // karta wróciła na ekran po pracy w tle (DOM odłączony) — dorysuj całość
      if (!domZyje) przerysujTranskrypt();
    }
    // po zakończeniu biegu karty wyślij następną wiadomość z JEJ kolejki.
    if (kolejkaRozmowy(r.id).length) setTimeout(function () { opuscKolejke(r.id); }, 0);
  }

  /* G6: cofanie zmian biegu (rollback ze snapshotu) */
  // P1-14: `celR` = karta, do której należy ten bieg. Odpowiedź /api/eadmin/cofnij
  // potrafi wrócić po przełączeniu karty, a „— cofnięto bieg: … —" to komunikat
  // o operacji na PLIKACH — najcięższy przypadek zapisu w cudzym transkrypcie.
  function dodajPrzyciskCofania(dom, idBiegu, ile, celR) {
    if (!dom || !dom.otoczka || !idBiegu) return;
    if (dom.otoczka.querySelector('.ea-cofnij')) return;   // już dodany
    var b = document.createElement('button');
    b.type = 'button';
    b.className = 'ea-cofnij';
    b.innerHTML = '<span class="ik">' + ikona('cofnij', 13) + '</span> Cofnij zmiany tego biegu'
      + (ile ? ' (' + ile + ')' : '');
    b.addEventListener('click', function () { cofnijBieg(idBiegu, b, celR || rozmowa); });
    dom.otoczka.appendChild(b);
  }

  function cofnijBieg(idBiegu, przycisk, celR) {
    if (!window.confirm('Przywrócić pliki katalogu roboczego do stanu SPRZED tego biegu?\n\n'
        + 'Pliki zmienione zostaną nadpisane wersją sprzed biegu, a pliki utworzone w biegu — usunięte. '
        + 'Działa wyłącznie w katalogu roboczym.')) return;
    if (przycisk) { przycisk.disabled = true; przycisk.innerHTML = '<span class="ik">' + ikona('cofnij', 13) + '</span> Przywracanie…'; }
    fetch('/api/eadmin/cofnij', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id_biegu: idBiegu })
    }).then(odpowiedzJSON)
      .then(function (d) {
        if (!d.ok) throw new Error(d.blad || 'błąd cofania');
        var pr = (d.przywrocone || []).length;
        var us = (d.usuniete || []).length;
        var po = (d.pominiete || []).length;
        var czesci = [];
        if (pr) czesci.push('przywrócono ' + pr + ' plik(ów)');
        if (us) czesci.push('usunięto ' + us + ' utworzony(ch)');
        if (po) czesci.push('pominięto ' + po);
        dodajWpisInfo('— cofnięto bieg: ' + (czesci.join(', ') || 'brak zmian do cofnięcia') + ' —', celR);
        if (przycisk) { przycisk.disabled = true; przycisk.innerHTML = '<span class="ik">' + ikona('ptaszek', 13) + '</span> Cofnięto zmiany'; }
      })
      .catch(function (e) {
        dodajWpisInfo('— nie udało się cofnąć biegu: ' + (e.message || e) + ' —', celR);
        if (przycisk) { przycisk.disabled = false; przycisk.innerHTML = '<span class="ik">' + ikona('cofnij', 13) + '</span> Cofnij zmiany tego biegu'; }
      });
  }

  /* E2: pasek akcji pod odpowiedzią modelu (Kopiuj / Powtórz / Do schowka) */
  function poprzedniPrompt(wpisModelu) {
    var idx = rozmowa.wpisy.indexOf(wpisModelu);
    for (var i = (idx < 0 ? rozmowa.wpisy.length : idx) - 1; i >= 0; i--) {
      if (rozmowa.wpisy[i].rola === 'operator') return rozmowa.wpisy[i].tekst;
    }
    return null;
  }

  function migniAkcja(b, nazwaIkony, tekst) {
    var stary = b.innerHTML;
    b.classList.add('ok');
    b.innerHTML = ikona(nazwaIkony, 14) + '<span>' + tekst + '</span>';
    setTimeout(function () { b.innerHTML = stary; b.classList.remove('ok'); }, 1400);
  }

  function dodajPasekAkcji(dom, wpisModelu) {
    if (!dom || !dom.otoczka || dom.otoczka.querySelector('.ea-akcje')) return;
    var pasek = document.createElement('div');
    pasek.className = 'ea-akcje';
    function przycisk(nazwaIkony, etykieta, tytul, fn) {
      var b = document.createElement('button');
      b.type = 'button';
      b.className = 'ea-akcja';
      b.title = tytul;
      b.setAttribute('aria-label', tytul);
      b.innerHTML = ikona(nazwaIkony, 14) + '<span>' + etykieta + '</span>';
      b.addEventListener('click', function () { fn(b); });
      pasek.appendChild(b);
    }
    przycisk('kopiuj', 'Kopiuj', 'Kopiuj całą odpowiedź do schowka systemowego', function (b) {
      var t = wpisModelu.tekst || dom.tresc.textContent || '';
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(t).then(function () { migniAkcja(b, 'ptaszek', 'Skopiowano'); },
          function () { migniAkcja(b, 'krzyzyk', 'Błąd'); });
      }
    });
    przycisk('powtorz', 'Powtórz', 'Ponów to zapytanie — nowa odpowiedź w tej samej sesji', function () {
      var p = poprzedniPrompt(wpisModelu);
      if (p) powtorz(p);
      else dodajWpisInfo('— nie znaleziono zapytania do powtórzenia —');
    });
    przycisk('rozgalez', 'Rozgałęź', 'Rozgałęź w nowej karcie — model zachowuje pamięć całej rozmowy źródłowej', function () {   // P1-19
      forkOdWpisu(wpisModelu, null);
    });
    przycisk('pineska', 'Do schowka', 'Zapisz tę odpowiedź do schowka z pineskami', function (b) {
      if (window.EASCHOWEK && window.EASCHOWEK.dodaj) {
        window.EASCHOWEK.dodaj(wpisModelu.tekst || '',
          { model: wpisModelu.model, prompt: poprzedniPrompt(wpisModelu) });
        migniAkcja(b, 'ptaszek', 'Przypięto');
      } else {
        dodajWpisInfo('— schowek niedostępny —');
      }
    });
    // akcje w JEDNYM wierszu z metadanymi biegu (stopka: statystyki ← … → akcje)
    if (dom.stopka) dom.stopka.appendChild(pasek);
    else dom.otoczka.appendChild(pasek);
  }

  /* E5: zakończenie rozmowy z wyborem zapisu / usunięcia */
  var zakonczId = null;
  function zakonczRozmowe(id) {
    var r = null;
    magazyn.rozmowy.forEach(function (x) { if (x.id === id) r = x; });
    if (!r) return;
    if (BIEGI[id]) {
      // P1-14: jak w zamknijRozmowe — komunikat należy do karty o podanym `id`.
      dodajWpisInfo('— nie można zakończyć rozmowy w trakcie jej biegu; najpierw zatrzymaj bieg tej karty —', r);
      return;
    }
    zakonczId = id;
    var opis = el('ea-zakoncz-opis');
    if (opis) {
      opis.textContent = 'Rozmowa „' + r.tytul + '” — ' + r.wpisy.length
        + ' wpis(ów). Zapisać historię na dysk (plik .md) czy usunąć rozmowę bez śladu?';
    }
    var m = el('ea-zakoncz-modal');
    if (m) m.classList.add('otwarty');
  }
  function zamknijDialogZakoncz() {
    var m = el('ea-zakoncz-modal');
    if (m) m.classList.remove('otwarty');
    zakonczId = null;
  }
  function eksportujRozmowe(r) {
    var linie = ['# ' + (r.tytul || 'Rozmowa'), '',
                 '_' + MARKA + ' Danaco Group — eksport rozmowy_', ''];
    if (r.katalog) { linie.push('Katalog roboczy: `' + r.katalog + '`', ''); }
    r.wpisy.forEach(function (w) {
      if (w.rola === 'operator') linie.push('## Właściciel', '', w.tekst || '', '');
      else if (w.rola === 'model') {
        linie.push('## ' + MARKA + (w.model ? ' (' + w.model + ')' : ''), '', w.tekst || '', '');
        (w.dzialania || []).forEach(function (dz) {
          linie.push('- narzędzie `' + dz.nazwa + '` ' + (dz.wejscie || ''));
        });
        if ((w.dzialania || []).length) linie.push('');
      } else if (w.rola === 'info') linie.push('_' + (w.tekst || '') + '_', '');
    });
    var blob = new Blob([linie.join('\n')], { type: 'text/markdown;charset=utf-8' });
    var url = URL.createObjectURL(blob);
    var a = document.createElement('a');
    a.href = url;
    a.download = 'rozmowa-' + String(r.tytul || 'eadmin').replace(/[^\w-]+/g, '_').slice(0, 40) + '.md';
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(function () { URL.revokeObjectURL(url); }, 1500);
  }
  if (el('ea-zakoncz-anuluj')) el('ea-zakoncz-anuluj').addEventListener('click', zamknijDialogZakoncz);
  if (el('ea-zakoncz-usun')) el('ea-zakoncz-usun').addEventListener('click', function () {
    var id = zakonczId; zamknijDialogZakoncz();
    if (id) zamknijRozmowe(id);
  });
  if (el('ea-zakoncz-zapisz')) el('ea-zakoncz-zapisz').addEventListener('click', function () {
    var id = zakonczId, r = null;
    magazyn.rozmowy.forEach(function (x) { if (x.id === id) r = x; });
    zamknijDialogZakoncz();
    if (r) { eksportujRozmowe(r); zamknijRozmowe(id); }
  });
  if (el('ea-zakoncz-modal')) el('ea-zakoncz-modal').addEventListener('click', function (e) {
    if (e.target === this) zamknijDialogZakoncz();
  });
  document.addEventListener('keydown', function (e) {
    if (e.key === 'Escape') {
      var m = el('ea-zakoncz-modal');
      if (m && m.classList.contains('otwarty')) zamknijDialogZakoncz();
    }
  });

  // P1-22: Escape jako wyjście z nakładki Huba — moduł pracuje w ramce, więc
  // handler w dokumencie RODZICA nigdy nie dostaje zdarzenia. Faza
  // PRZECHWYTYWANIA sprawia, że pierwsze Escape zamyka otwarte okno, a dopiero
  // kolejne nakładkę.
  // REGRESJA F-1: okna rozpoznajemy PO STANIE DOM, nie po liście nazw — 14-decyzje-eadmin-js.md §20 „Escape jako wyjście z nakładki”.
  var EA_COS_OTWARTE = '.ea-modal.otwarty, .ea-popover.otwarty, .ea-chip-menu';
  function eaWidoczny(w) {
    if (!w || w.nodeType !== 1) return false;
    var s;
    try { s = window.getComputedStyle(w); } catch (e) { return false; }
    if (!s || s.display === 'none' || s.visibility === 'hidden' || s.opacity === '0') return false;
    return w.getClientRects().length > 0;
  }
  function eaOknoModuluOtwarte() {
    var i, w, n = document.querySelectorAll(EA_COS_OTWARTE);
    for (i = 0; i < n.length; i++) { if (eaWidoczny(n[i])) return true; }
    var dzieci = document.body ? document.body.children : [];
    for (i = 0; i < dzieci.length; i++) {
      w = dzieci[i];
      if (!eaWidoczny(w)) continue;
      var s;
      try { s = window.getComputedStyle(w); } catch (e) { continue; }
      if (!s || s.position !== 'fixed') continue;
      var r = w.getBoundingClientRect();
      // przyslona = element kryjacy cala ramke; `.ea-app` jest `static`, wiec
      // uklad modulu nie trafia tu nigdy.
      if (r.width >= window.innerWidth - 2 && r.height >= window.innerHeight - 2) return true;
    }
    return false;
  }
  function eaSygnaturaOkien() {
    var s = '', dzieci = document.body ? document.body.children : [], i, w, k;
    for (i = 0; i < dzieci.length; i++) {
      w = dzieci[i];
      k = w.getAttribute ? (w.getAttribute('class') || '') : '';
      s += w.tagName + '#' + (w.id || '') + '.' + k + (eaWidoczny(w) ? '+' : '-') + ';';
    }
    // `otwarty` to uniwersalny znacznik otwarcia w tym module - liczymy go tez
    // w glebi drzewa, zeby zlapac okna zamykane zdjeciem klasy, a nie usunieciem.
    return s + '|' + document.querySelectorAll('.otwarty').length;
  }
  function eaPoprosRodzicaOZamkniecie() {
    if (window.parent === window) return;
    try { window.parent.postMessage({ typ: 'eadmin:zamknij-nakladke' }, location.origin); }
    catch (e) { /* brak rodzica albo inny origin - cicha degradacja */ }
  }
  document.addEventListener('keydown', function (e) {
    if (e.key !== 'Escape') return;
    if (window.parent === window) return;   // pelne okno /eadmin - nie ma nakladki
    if (eaOknoModuluOtwarte()) return;      // prog (A): okno jest otwarte teraz
    var przed = eaSygnaturaOkien();
    setTimeout(function () {                // prog (B): czy Escape cos zamknal?
      if (eaSygnaturaOkien() !== przed) return;
      if (eaOknoModuluOtwarte()) return;
      eaPoprosRodzicaOZamkniecie();
    }, 0);
  }, true);

  // P1-22: widoczny przycisk wyjścia — funkcja o jednej, ukrytej drodze wyjścia
  // jest pułapką. Przycisk pojawia się WYŁĄCZNIE w nakładce i jest dokładany do
  // nagłówka modułu, nie kładziony nad treścią; czarny pasek tytułu nie wraca — 14-decyzje-eadmin-js.md §21 „Widoczny przycisk wyjścia”.
  (function () {
    if (window.parent === window) return;
    var prawa = document.querySelector('.ea-header-prawa');
    if (!prawa || document.getElementById('ea-zamknij-nakladke')) return;
    var b = document.createElement('button');
    b.type = 'button';
    b.className = 'ea-ikona-btn';
    b.id = 'ea-zamknij-nakladke';
    b.title = 'Zamknij ' + MARKA_D + ' (Esc)';
    b.setAttribute('aria-label', 'Zamknij ' + MARKA_D);
    b.innerHTML = '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" '
      + 'stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">'
      + '<path d="M18 6 6 18M6 6l12 12"/></svg>';
    b.addEventListener('click', eaPoprosRodzicaOZamkniecie);
    prawa.appendChild(b);
  })();

  el('ea-wyslij').addEventListener('click', wyslij);
  el('ea-wiadomosc').addEventListener('keydown', function (e) {
    if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); wyslij(); }
  });

  // B2: sticky-bottom — śledź pozycję Operatora. Gdy jest przy dole (≤40px),
  // trzymamy się dołu; gdy przewinął w górę — zostawiamy go w spokoju.
  (function () {
    var t = el('ea-transkrypt');
    if (t) {
      t.addEventListener('scroll', function () {
        trzymajDole = odlegloscOdDolu(t) <= 40;
        if (trzymajDole) ukryjNowe();
      });
    }
    var nowe = el('ea-nowe-wiadomosci');
    if (nowe) {
      nowe.addEventListener('click', function () { przewin(true); });
    }
  })();

  // P3-17: przycisk „Nowe wiadomości” miał sztywne bottom:150px przy zmiennej
  // wysokości kompozytora i wchodził na jego kartę. Mierzymy realną wysokość
  // dolnej strefy i podajemy ją zmienną --ea-dol-h; bez JS zostaje 150px — 14-decyzje-eadmin-js.md §22 „Wysokość dolnej strefy”.
  (function () {
    var glowna = document.querySelector('.ea-glowna');
    var komp = document.querySelector('.ea-kompozytor');
    var pasek = document.querySelector('.ea-pasek-stanu');
    if (!glowna || !komp) return;
    function zmierzDol() {
      var h = komp.offsetHeight + (pasek ? pasek.offsetHeight : 0);
      if (h > 0) glowna.style.setProperty('--ea-dol-h', h + 'px');
    }
    zmierzDol();
    if (window.ResizeObserver) {
      var ro = new ResizeObserver(zmierzDol);
      ro.observe(komp);
      if (pasek) ro.observe(pasek);
    } else {
      window.addEventListener('resize', zmierzDol);
    }
  })();
  // Przyciski Wstrzymaj/Wznów żyją teraz w panelu Tablice (nagłówek sekcji „Kolejka"),
  // renderowanym przez eadmin-tablice.js — mogą pojawić się po tym init. Dlatego delegacja
  // zdarzeń na document (działa niezależnie od momentu powstania przycisków).
  document.addEventListener('click', function (e) {
    var t = e.target && e.target.closest ? e.target.closest('#ea-wstrzymaj, #ea-wznow') : null;
    if (!t) return;
    ustawAutoKolejka(t.id === 'ea-wznow');
  });
  // Interfejs dla panelu Tablice: przełączanie i odświeżenie wskaźnika po (prze)renderowaniu.
  window.EADMIN_KOLEJKA = {
    ustaw: ustawAutoKolejka,
    stan: function () { return autoKolejka; },
    odswiezWskaznik: odswiezWskaznikWstrzymania,
    // Budzenie dyspozytora z zewnątrz (tablice po odświeżeniu danych): sam się pilnuje —
    // podejmie zadanie tylko gdy uzbrojony, bez biegu, bez kolejki wiadomości i nic w toku.
    sprobujPodjac: function () { setTimeout(opuscKolejkeZadan, 0); }
  };
  odswiezWskaznikWstrzymania();

  // P1-21: zatrzymanie biegu wyjęte z handlera przycisku „Stop”, bo bieg da się
  // zatrzymać także z paska kart — dla karty, która NIE jest na ekranie.
  // Wcześniej jedynym sposobem było przełączenie się na tę kartę — 14-decyzje-eadmin-js.md §23 „Zatrzymanie biegu spoza karty aktywnej”.
  function zatrzymajBieg(b) {
    if (!b) return;
    fetch(API.stop, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id_biegu: b.id })
    })
      .then(odpowiedzJSON)
      .then(function (d) {
        // P1-10: backend zwraca 404 {ok:false, blad:…} dla biegu nieznanego albo
        // już zakończonego. Bez odczytu odpowiedzi karta zostawała zablokowana
        // w milczeniu, a jedynym wyjściem było odświeżenie strony.
        if (d && d.ok === false && BIEGI[b.rozmowa.id] === b) {
          zakonczBieg(b, { ok: false, przerwano: true, blad: d.blad });
        }
      })
      .catch(function () { /* koniec i tak przyjdzie strumieniem */ });
  }

  el('ea-stop').addEventListener('click', function () { zatrzymajBieg(biegAktywnej()); });

  el('ea-nowa-rozmowa').addEventListener('click', function () {
    rozmowa = nowaRozmowa();
    ustawAktywna(rozmowa.id);
  });
  if (el('ea-karta-nowa')) el('ea-karta-nowa').addEventListener('click', function () {
    rozmowa = nowaRozmowa();
    ustawAktywna(rozmowa.id);
  });

  /* F1: wymiana plików (upload + chipy załączników) */
  function odswiezZalaczniki() {
    var box = el('ea-zalaczniki');
    if (!box) return;
    box.innerHTML = '';
    zalaczniki.forEach(function (z, i) {
      var chip = document.createElement('span');
      chip.className = 'ea-zal-chip';
      var nz = document.createElement('span'); nz.className = 'nz'; nz.textContent = z.nazwa;
      var rz = document.createElement('span'); rz.className = 'rz'; rz.textContent = ludzkiRozmiar(z.bajty);
      var x = document.createElement('button'); x.innerHTML = ikona('krzyzyk', 12); x.title = 'Usuń załącznik';
      x.addEventListener('click', function () { zalaczniki.splice(i, 1); odswiezZalaczniki(); });
      chip.appendChild(nz); chip.appendChild(rz); chip.appendChild(x);
      box.appendChild(chip);
    });
    box.style.display = zalaczniki.length ? 'flex' : 'none';
  }
  function wgrajPliki(pliki) {
    if (!rozmowa || !rozmowa.katalog) { dodajWpisInfo('— najpierw wybierz katalog roboczy, aby wgrać plik —'); return; }
    // P1-14: wgrywanie jest asynchroniczne (FileReader + fetch) i potrafi
    // skończyć się długo po przełączeniu karty. Kartę oraz jej katalog roboczy
    // zamrażamy TUTAJ — inaczej plik trafiłby do katalogu innej sprawy, a
    // komunikat o błędzie do jej transkryptu.
    var celR = rozmowa;
    Array.prototype.forEach.call(pliki, function (f) {
      var rd = new FileReader();
      rd.onload = function () {
        var b64 = String(rd.result || '').split(',')[1] || '';
        fetch(API.plik, {
          method: 'POST', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ nazwa: f.name, content_base64: b64, katalog_roboczy: celR.katalog })
        }).then(odpowiedzJSON)
          .then(function (d) {
            if (!d.ok) throw new Error(d.blad || 'błąd wgrywania');
            // chipy załączników należą do kompozytora karty widocznej — dokładamy
            // je tylko wtedy, gdy Operator nadal jest na karcie, z której wgrywał.
            if (rozmowa && rozmowa.id === celR.id) {
              zalaczniki.push({ nazwa: d.nazwa, sciezka: d.sciezka, bajty: d.bajty });
              odswiezZalaczniki();
            } else {
              dodajWpisInfo('— wgrano do katalogu roboczego: ' + d.nazwa
                + ' — wróć na tę kartę, aby dołączyć plik do wiadomości —', celR);
            }
          })
          .catch(function (e) { dodajWpisInfo('— nie udało się wgrać ' + f.name + ': ' + (e.message || e) + ' —', celR); });
      };
      rd.readAsDataURL(f);
    });
  }
  if (el('ea-spinacz')) el('ea-spinacz').addEventListener('click', function () { el('ea-plik-input').click(); });
  if (el('ea-plik-input')) el('ea-plik-input').addEventListener('change', function () { wgrajPliki(this.files); this.value = ''; });
  // Udostępnianie katalogu Operatora — wspólny moduł czat-udostepnienia.js
  // (przycisk obok spinacza + plakietka nad polem wiadomości)
  if (window.DanacoUdostepnienia) {
    window.DanacoUdostepnienia.zamontuj({
      typ: 'eadmin',
      pasek: document.querySelector('.ea-kompozytor-stopka'),
      gniazdo: document.querySelector('.ea-kompozytor-wnetrze'),
      przed: '.prawa',   // przycisk w lewej grupie (obok mikrofonu), nie za Wyślij
      idRozmowy: function () { return rozmowa ? rozmowa.id : ''; }
    });
  }

  /* F1b: WKLEJANIE (Ctrl+V) i PRZECIĄGANIE obrazów/plików wprost do okna → upload */
  var _wklejkaN = 0;
  function _obrazyZeSchowka(items) {
    var obrazy = [];
    Array.prototype.forEach.call(items || [], function (it) {
      if (it && it.type && it.type.indexOf('image/') === 0) {
        var f = it.getAsFile && it.getAsFile();
        if (f) {
          var brakNazwy = !f.name || f.name === 'image.png' || f.name === 'blob';
          if (brakNazwy) {
            var ext = (String(it.type).split('/')[1] || 'png').replace('jpeg', 'jpg');
            _wklejkaN++;
            try { f = new File([f], 'wklejka-' + _wklejkaN + '.' + ext, { type: it.type }); } catch(e){ window.__danacoUsterka && window.__danacoUsterka(e, 'eadmin.js:2052'); }
          }
          obrazy.push(f);
        }
      }
    });
    return obrazy;
  }
  var _msgWkl = el('ea-wiadomosc');
  // Wklejanie na CAŁYM oknie (nie tylko w polu) — pewniejsze dla screenów ze schowka.
  document.addEventListener('paste', function (e) {
    var cd = e.clipboardData || window.clipboardData;
    if (!cd || !cd.items) return;
    var obrazy = _obrazyZeSchowka(cd.items);
    if (obrazy.length) { e.preventDefault(); wgrajPliki(obrazy); }
  });
  var _komp = document.querySelector('.ea-kompozytor') || _msgWkl;
  if (_komp) {
    ['dragenter', 'dragover'].forEach(function (ev) {
      _komp.addEventListener(ev, function (e) {
        if (e.dataTransfer) e.dataTransfer.dropEffect = 'copy';
        e.preventDefault(); e.stopPropagation();
        _komp.style.outline = '2px dashed var(--gold-dark, #b8892b)';
        _komp.style.outlineOffset = '3px';
      });
    });
    ['dragleave', 'drop'].forEach(function (ev) {
      _komp.addEventListener(ev, function (e) {
        e.preventDefault(); e.stopPropagation();
        _komp.style.outline = ''; _komp.style.outlineOffset = '';
      });
    });
    _komp.addEventListener('drop', function (e) {
      var dt = e.dataTransfer;
      if (dt && dt.files && dt.files.length) { wgrajPliki(dt.files); }
    });
  }

  /* most do panelu ustawień (F2): domyślne świeżej rozmowy */
  window.EADMIN_HOOK = {
    biezaceOkno: function () {
      if (!rozmowa) {
        return { katalog: null, sesja: null,
                 uprawnienia: { zapis: false, powloka: false, serwery_ssh: false } };
      }
      return {
        katalog: rozmowa.katalog || null,
        sesja: rozmowa.sesja || null,
        uprawnienia: JSON.parse(JSON.stringify(rozmowa.uprawnienia || {}))
      };
    },
    zastosujDomyslne: function (dom) {
      if (!rozmowa || rozmowa.wpisy.length || rozmowa.katalog) return;   // tylko pusta, świeża rozmowa
      var zmiana = false;
      if (dom.katalog_startowy) {
        rozmowa.katalog = dom.katalog_startowy;
        zmiana = true;
      }
      if (dom.uprawnienia) {
        rozmowa.uprawnienia.zapis = !!dom.uprawnienia.zapis;
        rozmowa.uprawnienia.powloka = !!dom.uprawnienia.powloka;
        rozmowa.uprawnienia.serwery_ssh = !!dom.uprawnienia.serwery_ssh;
        zmiana = true;
      }
      if (zmiana) {
        zapiszMagazyn();
        odswiezSrodowiskoUI(false);
      }
    },
    zapisz: function () { zapiszMagazyn(); },
    ustawModel: function (m) {
      if (!rozmowa) return;
      rozmowa.model = String(m || '');
      zapiszMagazyn(); odswiezSrodowiskoUI(false);
    },
    ustawEffort: function (e2) {
      if (!rozmowa) return;
      rozmowa.effort = String(e2 || '');
      zapiszMagazyn(); odswiezSrodowiskoUI(false);
    },
    // P1-20: przycisk „Do kolejki” PARKUJE wiadomość. Dawniej przy wolnej karcie
    // wysyłał ją natychmiast, wbrew własnej etykiecie i tooltipowi. Kolejkę
    // opróżnia koniec biegu, wznowienie pauzy albo kliknięcie wskaźnika — 14-decyzje-eadmin-js.md §24 „Przycisk „Do kolejki””.
    dodajDoKolejki: function (tekst) {
      tekst = String(tekst || '').trim();
      if (!tekst || !rozmowa) return;
      kolejkaRozmowy(rozmowa.id).push(tekst);
      odswiezWskaznikKolejki();
    },
    wyslijDoRozmowy: function (id, tekst) {
      var cel = null;
      magazyn.rozmowy.forEach(function (x) { if (x.id === id) cel = x; });
      if (!cel || !tekst) return;
      if (BIEGI[cel.id]) {
        kolejkaRozmowy(cel.id).push(tekst);
      } else {
        wyslijZTekstem(tekst, cel);
      }
    },
    listaRozmow: function () {
      return magazyn.rozmowy.map(function (x) {
        return { id: x.id, tytul: x.tytul, model: x.model || '',
                 effort: x.effort || '',
                 katalog: x.katalog || '', bieg: !!BIEGI[x.id],
                 wpisy: x.wpisy };
      });
    },
    rozmowaWpisy: function (id) {
      var cel = null;
      magazyn.rozmowy.forEach(function (x) { if (x.id === id) cel = x; });
      return cel ? cel.wpisy : null;
    },
    ustawModelDla: function (id, m) {
      magazyn.rozmowy.forEach(function (x) {
        if (x.id === id) { x.model = String(m || ''); }
      });
      zapiszMagazyn();
    },
    utworzKarteDuo: function () {
      var zrodlo = rozmowa;
      var r = nowaRozmowa();
      if (zrodlo) {
        r.tytul = ('Duo: ' + (zrodlo.tytul || 'Rozmowa')).slice(0, 60);
        r.katalog = zrodlo.katalog;
        r.uprawnienia = JSON.parse(JSON.stringify(zrodlo.uprawnienia || {}));
        r.skille = (zrodlo.skille || []).slice();
        r.narzedzia_wylaczone = (zrodlo.narzedzia_wylaczone || []).slice();
        r.konektory_wylaczone = (zrodlo.konektory_wylaczone || []).slice();
        magazyn.aktywna = zrodlo.id;   // aktywna zostaje karta źródłowa
        rozmowa = zrodlo;
      }
      zapiszMagazyn();
      odswiezListeRozmow();
      return r.id;
    },
    renderujTresc: function (cel, tekst) { renderujTresc(cel, tekst); },
    aktywnaId: function () { return rozmowa ? rozmowa.id : null; },
    maBieg: function (id) { return !!BIEGI[id]; },
    przelaczNa: function (id) { ustawAktywna(id); },
    ustawNarzedziaWylaczone: function (lista) {
      if (!rozmowa) return;
      rozmowa.narzedzia_wylaczone = Array.isArray(lista) ? lista.slice() : [];
      zapiszMagazyn(); odswiezSrodowiskoUI(true);
    },
    narzedziaWylaczone: function () { return (rozmowa && rozmowa.narzedzia_wylaczone) || []; },
    ustawKonektoryWylaczone: function (lista) {
      if (!rozmowa) return;
      rozmowa.konektory_wylaczone = Array.isArray(lista) ? lista.slice() : [];
      zapiszMagazyn(); odswiezSrodowiskoUI(true);
    },
    konektoryWylaczone: function () { return (rozmowa && rozmowa.konektory_wylaczone) || []; },
    ustawSkille: function (lista) {
      if (!rozmowa) return;
      rozmowa.skille = Array.isArray(lista) ? lista.slice() : [];
      zapiszMagazyn();
      odswiezSrodowiskoUI(true);
    },
    skilleSesji: function () { return (rozmowa && rozmowa.skille) || []; },
    ustawTrybUprawnien: function (tryb) {
      if (!rozmowa) return;
      rozmowa.uprawnienia.tryb = String(tryb || '');
      zapiszMagazyn();
      odswiezSrodowiskoUI(true);
    },
    ustawKatalog: ustawKatalog,
    korzenie: function () { return korzenieDozwolone.slice(); },
    drzewo: wczytajDrzewo,
    dodajKatalogDodatkowy: function (kat) {
      kat = String(kat || '').trim();
      if (!kat || !rozmowa) return;
      rozmowa.uprawnienia.dodatkowe_katalogi = rozmowa.uprawnienia.dodatkowe_katalogi || [];
      if (rozmowa.uprawnienia.dodatkowe_katalogi.indexOf(kat) === -1) {
        rozmowa.uprawnienia.dodatkowe_katalogi.push(kat);
      }
      zapiszMagazyn(); odswiezSrodowiskoUI(true);
    },
    usunKatalogDodatkowy: function (kat) {
      if (!rozmowa) return;
      var d = rozmowa.uprawnienia.dodatkowe_katalogi || [];
      var i = d.indexOf(kat);
      if (i >= 0) { d.splice(i, 1); zapiszMagazyn(); odswiezSrodowiskoUI(true); }
    },
    przelaczUprawnienie: function (pole) { przelacz(pole); },
    zastosujProfilUprawnien: function (nazwaProfilu) {
      var p = PROFILE[nazwaProfilu];
      if (!p || !rozmowa) return;
      rozmowa.uprawnienia.zapis = p.zapis;
      rozmowa.uprawnienia.powloka = p.powloka;
      rozmowa.uprawnienia.serwery_ssh = p.serwery_ssh;
      if (p.czysc_dodatkowe) rozmowa.uprawnienia.dodatkowe_katalogi = [];
      zapiszMagazyn();
      odswiezSrodowiskoUI(true);
      dodajWpisInfo('— profil uprawnień: ' + p.nazwa + ' (obowiązuje od następnej wiadomości) —');
    },
    // E-2: wznawia istniejaca sesje serwerowa w NOWEJ karcie. Wizualna
    // historia NIE jest odtwarzana (transkrypt dzis nie eksponuje tresci
    // wiadomosci Wlasciciela, tylko odpowiedzi modelu) - kontynuacja
    // dziala w pelni po stronie modelu przez --resume niezaleznie od
    // tego, co widac w UI.
    wznowSesje: function (sesjaId, katalog, tytul) {
      var r = nowaRozmowa();
      r.sesja = sesjaId;
      if (katalog) r.katalog = katalog;
      if (tytul) r.tytul = String(tytul).slice(0, 60);
      r.wpisy.push({ rola: 'info',
        tekst: 'Wznowiono sesję serwerową' + (tytul ? ' „' + tytul + '”' : '')
          + '. Pełna historia jest zachowana po stronie modelu — kontynuuj rozmowę.' });
      zapiszMagazyn();
      ustawAktywna(r.id);
      return r.id;
    },

    /* PODWÓJNY CZAT: fasada JEDNEJ karty
       Metody powyżej operują na karcie AKTYWNEJ, a drugi kompozytor musi czytać
       ustawienia karty, która aktywna nie jest. `karta(id)` zwraca operacje
       jednej karty; `null` = karta aktywna, wiązanie LENIWE — 14-decyzje-eadmin-js.md §25 „Fasada jednej karty — `EADMIN_HOOK.karta(id)`”. */
    karta: function (id) {
      function R() {
        if (!id) return rozmowa;
        var c = null;
        magazyn.rozmowy.forEach(function (x) { if (x.id === id) c = x; });
        return c;
      }
      function zapisz(plakietki) {
        var r = R();
        zapiszMagazyn();
        odswiezSrodowiskoUI(!!plakietki, r && r.id);
      }
      return {
        id: function () { var r = R(); return r ? r.id : null; },
        istnieje: function () { return !!R(); },
        tytul: function () { var r = R(); return (r && r.tytul) || ''; },
        okno: function () {
          var r = R();
          if (!r) {
            return { katalog: null, sesja: null,
                     uprawnienia: { zapis: false, powloka: false, serwery_ssh: false,
                                    dodatkowe_katalogi: [] } };
          }
          return { katalog: r.katalog || null, sesja: r.sesja || null,
                   uprawnienia: JSON.parse(JSON.stringify(r.uprawnienia || {})) };
        },
        model: function () { var r = R(); return (r && r.model) || ''; },
        ustawModel: function (m) { var r = R(); if (!r) return; r.model = String(m || ''); zapisz(false); },
        effort: function () { var r = R(); return (r && r.effort) || ''; },
        ustawEffort: function (e2) { var r = R(); if (!r) return; r.effort = String(e2 || ''); zapisz(false); },
        skille: function () { var r = R(); return (r && r.skille) || []; },
        ustawSkille: function (l) {
          var r = R(); if (!r) return;
          r.skille = Array.isArray(l) ? l.slice() : [];
          zapisz(true);
        },
        narzedziaWylaczone: function () { var r = R(); return (r && r.narzedzia_wylaczone) || []; },
        ustawNarzedziaWylaczone: function (l) {
          var r = R(); if (!r) return;
          r.narzedzia_wylaczone = Array.isArray(l) ? l.slice() : [];
          zapisz(true);
        },
        konektoryWylaczone: function () { var r = R(); return (r && r.konektory_wylaczone) || []; },
        ustawKonektoryWylaczone: function (l) {
          var r = R(); if (!r) return;
          r.konektory_wylaczone = Array.isArray(l) ? l.slice() : [];
          zapisz(true);
        },
        ustawTrybUprawnien: function (tryb) {
          var r = R(); if (!r) return;
          r.uprawnienia.tryb = String(tryb || '');
          zapisz(true);
        },
        przelaczUprawnienie: function (pole) { przelaczDla(R(), pole); },
        ustawKatalog: function (s) { ustawKatalogDla(R(), s); },
        dodajKatalogDodatkowy: function (kat) {
          kat = String(kat || '').trim();
          var r = R();
          if (!kat || !r) return;
          r.uprawnienia.dodatkowe_katalogi = r.uprawnienia.dodatkowe_katalogi || [];
          if (r.uprawnienia.dodatkowe_katalogi.indexOf(kat) === -1) {
            r.uprawnienia.dodatkowe_katalogi.push(kat);
          }
          zapisz(true);
        },
        usunKatalogDodatkowy: function (kat) {
          var r = R(); if (!r) return;
          var d = r.uprawnienia.dodatkowe_katalogi || [];
          var i = d.indexOf(kat);
          if (i >= 0) { d.splice(i, 1); zapisz(true); }
        },
        dodajDoKolejki: function (tekst) {
          tekst = String(tekst || '').trim();
          var r = R();
          if (!tekst || !r) return;
          kolejkaRozmowy(r.id).push(tekst);
          odswiezWskaznikKolejki();
        },
        dlugoscKolejki: function () { var r = R(); return r ? kolejkaRozmowy(r.id).length : 0; },
        // Ręczne wysłanie zaparkowanej wiadomości — prawy panel podwójnego
        // czatu ma tę samą drogę co panel główny.
        opuscKolejke: function () { var r = R(); if (r) opuscKolejke(r.id); },
        srodowiska: function () { return srodowiskaRozmowy(R()); },
        ustawSrodowiska: function (l) {
          var r = R(); if (!r) return;
          r.srodowiska = Array.isArray(l) ? l.slice() : [];
          zapisz(false);
        },
        // Wysyłka WŁASNEGO pola panelu. Zajęta karta → kolejka tej karty
        // (front jest jednobiegowy na kartę); wolna → nowy bieg.
        wyslij: function (tekst) {
          var r = R();
          tekst = String(tekst || '').trim();
          if (!r || !tekst) return false;
          if (!r.katalog) { poprosOKatalog(r); return false; }
          if (BIEGI[r.id]) {
            kolejkaRozmowy(r.id).push(tekst);
            odswiezWskaznikKolejki();
          } else {
            wyslijZTekstem(tekst, r);
          }
          return true;
        },
        maBieg: function () { var r = R(); return !!(r && BIEGI[r.id]); },
        zatrzymaj: function () { var r = R(); if (r && BIEGI[r.id]) zatrzymajBieg(BIEGI[r.id]); }
      };
    },
  };

  /* start */
  if (!magazyn.rozmowy.length) nowaRozmowa();
  ustawAktywna(magazyn.aktywna || magazyn.rozmowy[magazyn.rozmowy.length - 1].id);

  // P1-12: odtworzenie biegów po odświeżeniu strony. BIEGI żyją tylko w pamięci
  // strony, ale wpis modelu ma utrwalone `id_biegu`, a proces po F5 pracuje
  // dalej — bez tego odpowiedź i zapisane pliki przepadały. Degradacja jest
  // bezpieczna: nieznane id → 404 → zakonczBieg zwalnia kartę — 14-decyzje-eadmin-js.md §26 „Odtworzenie biegów po odświeżeniu”.
  (function odtworzBiegi() {
    var odtworzono = 0;
    magazyn.rozmowy.forEach(function (r) {
      var ost = r.wpisy[r.wpisy.length - 1];
      if (!ost || ost.rola !== 'model' || ost.stopka || !ost.id_biegu) return;
      var bieg = { id: ost.id_biegu, rozmowa: r, wpis: ost, dom: null, migacz: null,
                   tekst: ost.tekst || '', zrodlo: null, ostatnieDzialanie: null,
                   start: Date.now(), limit_s: ost.limit_s || null, odtworzony: true };
      BIEGI[r.id] = bieg;
      odtworzono++;
      if (rozmowa && rozmowa.id === r.id) przerysujTranskrypt();
      otworzStrumien(bieg);
    });
    if (odtworzono) { odswiezTrybBieguUI(); odswiezListeRozmow(); }
  })();

  /* P1-23 krok (4): warstwa dostępności modali
     Osiem modali, pułapkę fokusu miało zero z nich. Obserwator klasy
     `.otwarty` obejmuje okna z pięciu innych plików bez ich zmiany — 14-decyzje-eadmin-js.md §27 „Warstwa dostępności modali”. */
  // P1-23 krok (1): `.x` jest teraz <button>; reguła niżej zdejmuje jego
  // domyślny wygląd. Idzie z JS, bo eadmin.html jest poza zakresem — 14-decyzje-eadmin-js.md §28 „Styl przycisku zamknięcia karty”.
  (function stylZamknieciaKarty() {
    var st = document.createElement('style');
    st.textContent = '.ea-karty .ea-karta .x{border:0;background:none;padding:0;margin:0;'
      + 'font-family:inherit;cursor:pointer;-webkit-appearance:none;appearance:none}';
    document.head.appendChild(st);
  })();

  var EA_OGNISKOWALNE = 'a[href], button:not([disabled]), input:not([disabled]):not([type="hidden"]),'
    + ' select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

  function eaOgniskowalne(korzen) {
    var out = [];
    if (!korzen) return out;
    Array.prototype.forEach.call(korzen.querySelectorAll(EA_OGNISKOWALNE), function (n) {
      if (n.getAttribute('aria-hidden') === 'true') return;
      // element ukryty (display:none / szerokość 0) nie ma żadnego prostokąta —
      // to jedyny pewny test widoczności, który nie wymaga getComputedStyle.
      if (!n.getClientRects().length) return;
      out.push(n);
    });
    return out;
  }

  // Zwraca funkcję zwalniającą pułapkę. Powtórne wywołanie na tym samym oknie
  // jest bezpieczne (nie zakłada drugiej pułapki i nie gubi `wrocDo`).
  function eaPulapkaFokusu(okno, opcje) {
    if (!okno) return function () {};
    if (okno.__eaPulapka) return okno.__eaPulapka;
    opcje = opcje || {};
    var wrocDo = opcje.wrocDo || document.activeElement;

    function naKlawisz(e) {
      if (e.key !== 'Tab') return;
      var lista = eaOgniskowalne(okno);
      var akt = document.activeElement;
      if (!lista.length) {                       // okno bez kontrolek — trzymamy fokus na oknie
        e.preventDefault();
        try { okno.focus(); } catch (e2) { /* okno zdjęte z DOM */ }
        return;
      }
      var pierwszy = lista[0], ostatni = lista[lista.length - 1];
      if (!okno.contains(akt)) { e.preventDefault(); (e.shiftKey ? ostatni : pierwszy).focus(); }
      else if (e.shiftKey && akt === pierwszy) { e.preventDefault(); ostatni.focus(); }
      else if (!e.shiftKey && akt === ostatni) { e.preventDefault(); pierwszy.focus(); }
    }
    document.addEventListener('keydown', naKlawisz, true);

    var start = opcje.fokus || eaOgniskowalne(okno)[0] || okno;
    if (start === okno && !okno.hasAttribute('tabindex')) okno.setAttribute('tabindex', '-1');
    try { start.focus(); } catch (e) { /* okno mogło zniknąć zanim doszło do fokusu */ }

    function zwolnij() {
      document.removeEventListener('keydown', naKlawisz, true);
      okno.__eaPulapka = null;
      // Powrót fokusa TYLKO jeśli fokus wciąż jest w zamykanym oknie albo uciekł
      // na <body>. Gdy Operator zdążył kliknąć gdzie indziej, nie wyrywamy mu go.
      var akt = document.activeElement;
      if (akt && akt !== document.body && !okno.contains(akt)) return;
      if (wrocDo && document.contains(wrocDo) && wrocDo.getClientRects().length) {
        try { wrocDo.focus(); } catch (e) { /* element zniknął */ }
      }
    }
    okno.__eaPulapka = zwolnij;
    return zwolnij;
  }
  // udostępnione kompozytorowi (eadmin-kompozytor.js buduje własne okna w JS)
  window.eaPulapkaFokusu = eaPulapkaFokusu;

  (function pulapkiModaliHTML() {
    if (typeof MutationObserver !== 'function') return;   // stara przeglądarka — cicha degradacja
    var modale = document.querySelectorAll('.ea-modal');
    if (!modale.length) return;
    function oknoModalu(m) { return m.querySelector('.ea-modal-okno, .ea-dialog-okno'); }
    function przelacz(m) {
      var okno = oknoModalu(m);
      if (!okno) return;
      if (m.classList.contains('otwarty')) { if (!okno.__eaPulapka) eaPulapkaFokusu(okno); }
      else if (okno.__eaPulapka) okno.__eaPulapka();
    }
    var obs = new MutationObserver(function (zmiany) {
      for (var i = 0; i < zmiany.length; i++) przelacz(zmiany[i].target);
    });
    Array.prototype.forEach.call(modale, function (m) {
      obs.observe(m, { attributes: true, attributeFilter: ['class'] });
      if (m.classList.contains('otwarty')) przelacz(m);   // modal otwarty już przy starcie
    });
  })();

  odswiezStatus();
  setInterval(odswiezStatus, 90000);
})();
