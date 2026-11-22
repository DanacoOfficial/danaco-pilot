// Copyright (c) 2026 Danaco Official | Danaco Holding Group Sp. z o.o. All rights reserved.
// Use is subject to license terms: see the LICENSE file or https://www.danaco-group.pl
// https://github.com/DanacoOfficial | support@danaco-group.pl
/* Danaco Pilot Danaco Group — eadmin-tablice.js (Faza 2, frontend).
   Dwie tablice obok czatu: „Wymiana" (pytania i pliki Danaco Pilota) oraz
   „Kolejka" (zadania ze statusem). Moduł samodzielny: własny CSS, montaż
   na DOMContentLoaded, zmiana rozmowy przez window.eaTablice.
   Zakres, kontrakt API i stan pusty: 16-decyzje-moduly-js.md §1. */
(function () {
  'use strict';

  /* Fala 2 (P1-13): wspolna kontrola odpowiedzi HTTP — patrz eadmin.js.
     Rozwiazywane przy kazdym wywolaniu, nie przy ladowaniu pliku. */
  function odpJSON(r) {
    var f = window.EA && window.EA.odpowiedzJSON;
    return f ? f(r) : r.json();
  }
  if (window.eaTablice) return;

 /* stałe / narzędzia */
  var API_BAZA = '/api/eadmin/tablice';

  function esc(t) {
    return String(t == null ? '' : t)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }
  function ik(nazwa, rozmiar, klasa) {
    return window.eaIkona ? window.eaIkona(nazwa, rozmiar, klasa) : '';
  }
  function aktRozmowa() {
    try {
      if (typeof window.eaAktywnaRozmowa === 'function') return window.eaAktywnaRozmowa();
    } catch (e) { /* ignoruj */ }
    return null;
  }

  // Etykiety i kolejność cyklu statusów (klik ikony przełącza).
  var STATUSY = ['do_zrobienia', 'w_trakcie', 'zrobione'];
  var ETYKIETY_STATUSU = {
    do_zrobienia: 'Do zrobienia',
    w_trakcie: 'W trakcie',
    zrobione: 'Zrobione',
    czeka_na_ciebie: 'Czeka na Ciebie'
  };
  function nastepnyStatus(s) {
    if (s === 'czeka_na_ciebie') return 'w_trakcie';
    var i = STATUSY.indexOf(s);
    if (i < 0) return 'w_trakcie';
    return STATUSY[(i + 1) % STATUSY.length];
  }

 /* stan modułu */
  var kontener = null;        // #ea-tablice-panel
  var idRozmowy = null;
  var dane = { wymiana: [], kolejka: [] };
  var otwarte = {};           // id zadania -> true (rozwinięty boks)
  var wpisujaceFormy = {};    // id -> {typ:'odpowiedz'|'zalacznik', pola...} — zapamiętane wartości pól (opcjonalne)
  var backendDostepny = true; // po pierwszym udanym/nieudanym GET
  var ladowanie = false;

 /* warstwa API (koduje do kontraktu Fazy 2) */
  function jGet(url) {
    return fetch(url, { cache: 'no-store' }).then(function (r) {
      if (!r.ok && r.status !== 401) { var e = new Error('HTTP ' + r.status); e.status = r.status; throw e; }
      return odpJSON(r);
    });
  }
  function jWyslij(metoda, url, cialo) {
    return fetch(url, {
      method: metoda,
      headers: { 'Content-Type': 'application/json' },
      body: cialo != null ? JSON.stringify(cialo) : undefined
    }).then(function (r) {
      if (!r.ok && r.status !== 401) { var e = new Error('HTTP ' + r.status); e.status = r.status; throw e; }
      return odpJSON(r).catch(function (e) {
        // puste cialo przy 200 OK — tolerujemy; wygasla sesja — NIE.
        if (e && e.ea) throw e;
        return {};
      });
    });
  }
  function q(id) { return encodeURIComponent(id == null ? '' : id); }

  function apiPobierz() {
    return jGet(API_BAZA + '?id_rozmowy=' + q(idRozmowy));
  }
  function apiDodajZadanie(tablica, naglowek, opis, zaleznosci) {
    return jWyslij('POST', API_BAZA + '/zadanie', {
      id_rozmowy: idRozmowy, tablica: tablica,
      naglowek: naglowek, opis: opis || '',
      zaleznosci: zaleznosci || []
    });
  }
  function apiAktualizujZadanie(id, zmiana) {
    var c = {}; for (var k in zmiana) if (zmiana.hasOwnProperty(k)) c[k] = zmiana[k];
    c.id_rozmowy = idRozmowy;
    return jWyslij('POST', API_BAZA + '/zadanie/' + q(id) + '/aktualizuj', c);
  }
  function apiZalacznik(id, nazwa, sciezka) {
    return jWyslij('POST', API_BAZA + '/zadanie/' + q(id) + '/zalacznik', {
      id_rozmowy: idRozmowy, nazwa: nazwa, sciezka: sciezka
    });
  }
  function apiOdpowiedz(id, tekst, sciezka) {
    var c = { id_rozmowy: idRozmowy };
    if (tekst != null && tekst !== '') c.tekst = tekst;
    if (sciezka != null && sciezka !== '') c.sciezka = sciezka;
    return jWyslij('POST', API_BAZA + '/zadanie/' + q(id) + '/odpowiedz', c);
  }
  function apiUsun(id) {
    return jWyslij('POST', API_BAZA + '/zadanie/' + q(id) + '/usun', {
      id_rozmowy: idRozmowy
    });
  }

 /* operacje z odświeżeniem */
  function poMutacji() {
    return odswiez().catch(function () { /* render pokaże pusty stan */ });
  }

 /* budowa DOM: szkielet */
  function ustawSzkielet() {
    if (!kontener) return;
    kontener.innerHTML =
      '<div class="ea-tab-naglowek-panelu">' +
        ik('pineska', 13) + '<span>Tablice</span>' +
        '<button type="button" class="ea-tab-odswiez ea-tab-reset" title="Reset położenia i rozmiaru">' + ik('cofnij', 13) + '</button>' +
        '<button type="button" class="ea-tab-odswiez" title="Odśwież tablice">' + ik('powtorz', 13) + '</button>' +
      '</div>' +
      '<div class="ea-tab-scroll">' +
        '<section class="ea-tab-sekcja" data-tab="wymiana">' +
          '<div class="ea-tab-sek-naglowek">' +
            '<span class="ea-tab-sek-tytul">Wymiana</span>' +
            '<span class="ea-tab-sek-podtytul">pytania · potrzeby · pliki do dostarczenia</span>' +
          '</div>' +
          '<div class="ea-tab-lista" id="ea-tab-lista-wymiana"></div>' +
        '</section>' +
        '<section class="ea-tab-sekcja" data-tab="kolejka">' +
          '<div class="ea-tab-sek-naglowek">' +
            '<span class="ea-tab-sek-tytul">Kolejka</span>' +
            '<span class="ea-tab-sek-podtytul">plan zadań Danaco Pilota</span>' +
            // P0-2: Wstrzymaj / Wznow / plakietka NIE sa renderowane tutaj.
            // Ten panel znika pod @media(max-width:1200px), a auto-kolejka
            // uruchamia PLATNE biegi — wylacznik musi byc dostepny zawsze.
            // Miejsce renderowania: 16-decyzje-moduly-js.md §2.
            
            
          '</div>' +
          '<div class="ea-tab-lista" id="ea-tab-lista-kolejka"></div>' +
          '<div class="ea-tab-dodaj" id="ea-tab-dodaj-kolejka"></div>' +
        '</section>' +
      '</div>';

    var przy = kontener.querySelector('.ea-tab-odswiez');
    if (przy) przy.addEventListener('click', function () { odswiez(); });

    zbudujFormaDodania();
    // Ustaw stan przycisków Wstrzymaj/Wznów wg auto-kolejki (interfejs z eadmin.js).
    if (window.EADMIN_KOLEJKA && typeof window.EADMIN_KOLEJKA.odswiezWskaznik === 'function') {
      try { window.EADMIN_KOLEJKA.odswiezWskaznik(); } catch(e){ window.__danacoUsterka && window.__danacoUsterka(e, 'eadmin-tablice.js:158'); }
    }
  }

 /* forma: nowe zadanie do Kolejki */
  function zbudujFormaDodania() {
    var host = document.getElementById('ea-tab-dodaj-kolejka');
    if (!host) return;
    host.innerHTML = '';

    var naglowek = document.createElement('input');
    naglowek.type = 'text';
    naglowek.className = 'ea-tab-input';
    naglowek.setAttribute('aria-label', 'Nagłówek zadania');
    naglowek.placeholder = 'Nowe zadanie — nagłówek…';

    var opis = document.createElement('textarea');
    opis.className = 'ea-tab-textarea';
    opis.setAttribute('aria-label', 'Opis zadania');
    opis.placeholder = 'Opis (opcjonalny)…';
    opis.rows = 2;
    opis.style.display = 'none';

    var przycisk = document.createElement('button');
    przycisk.type = 'button';
    przycisk.className = 'ea-tab-btn glowny';
    przycisk.innerHTML = ik('plus', 13) + '<span>Dodaj zadanie</span>';

    // pokaż pole opisu po pierwszym kliknięciu w nagłówek
    naglowek.addEventListener('focus', function () { opis.style.display = ''; });

    function wyslij() {
      var n = naglowek.value.trim();
      if (!n) { naglowek.focus(); return; }
      przycisk.disabled = true;
      apiDodajZadanie('kolejka', n, opis.value.trim(), [])
        .then(function () {
          naglowek.value = ''; opis.value = ''; opis.style.display = 'none';
          return poMutacji();
        })
        .catch(function () { /* pusty stan po stronie renderu */ })
        .then(function () { przycisk.disabled = false; naglowek.focus(); });
    }
    przycisk.addEventListener('click', wyslij);
    naglowek.addEventListener('keydown', function (e) {
      if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); wyslij(); }
    });

    host.appendChild(naglowek);
    host.appendChild(opis);
    var pasek = document.createElement('div');
    pasek.className = 'ea-tab-dodaj-pasek';
    pasek.appendChild(przycisk);
    host.appendChild(pasek);
  }

 /* wskaźnik statusu (ikona) */
  function budujStatus(z) {
    var s = z.status || 'do_zrobienia';
    var wrap = document.createElement('button');
    wrap.type = 'button';
    wrap.className = 'ea-tab-status st-' + s;
    wrap.title = ETYKIETY_STATUSU[s] || s;
    wrap.setAttribute('aria-label', 'Status: ' + (ETYKIETY_STATUSU[s] || s));
    var kropka = document.createElement('span');
    kropka.className = 'ea-tab-status-kropka';
    wrap.appendChild(kropka);
    wrap.addEventListener('click', function (e) {
      e.stopPropagation();
      var nowy = nastepnyStatus(s);
      wrap.disabled = true;
      apiAktualizujZadanie(z.id, { status: nowy }).then(poMutacji).catch(function () { wrap.disabled = false; });
    });
    return wrap;
  }

 /* wspólne: lista pytań / odpowiedzi / załączników w otwartym boksie */
  function budujPytania(z) {
    var frag = document.createDocumentFragment();
    var pytania = z.pytania || [];
    if (pytania.length) {
      var tyt = document.createElement('div');
      tyt.className = 'ea-tab-pod-tytul';
      tyt.textContent = 'Pytania Danaco Pilota';
      frag.appendChild(tyt);
      pytania.forEach(function (p) {
        var w = document.createElement('div');
        w.className = 'ea-tab-pytanie';
        w.innerHTML = ik('pioro', 12) + '<span>' + esc(typeof p === 'string' ? p : (p && (p.tekst || p.tresc)) || '') + '</span>';
        frag.appendChild(w);
      });
    }
    return frag;
  }

  function budujOdpowiedzi(z) {
    var frag = document.createDocumentFragment();
    var odp = z.odpowiedzi || [];
    if (odp.length) {
      var tyt = document.createElement('div');
      tyt.className = 'ea-tab-pod-tytul';
      tyt.textContent = 'Odpowiedzi Operatora';
      frag.appendChild(tyt);
      odp.forEach(function (o) {
        var w = document.createElement('div');
        w.className = 'ea-tab-odpowiedz';
        var tekst = typeof o === 'string' ? o : (o && (o.tekst || o.sciezka)) || '';
        var czyPlik = o && o.sciezka && !o.tekst;
        w.innerHTML = ik(czyPlik ? 'plik' : 'ptaszek', 12) + '<span>' + esc(tekst) + '</span>';
        frag.appendChild(w);
      });
    }
    return frag;
  }

  function budujZalaczniki(z) {
    var frag = document.createDocumentFragment();
    var zal = z.zalaczniki || [];
    if (zal.length) {
      var tyt = document.createElement('div');
      tyt.className = 'ea-tab-pod-tytul';
      tyt.textContent = 'Załączniki';
      frag.appendChild(tyt);
      zal.forEach(function (a) {
        var w = document.createElement('div');
        w.className = 'ea-tab-zalacznik';
        var nazwa = typeof a === 'string' ? a : (a && (a.nazwa || a.sciezka)) || '';
        var sciezka = (a && a.sciezka) || '';
        w.innerHTML = ik('spinacz', 12) + '<span title="' + esc(sciezka) + '">' + esc(nazwa) + '</span>';
        frag.appendChild(w);
      });
    }
    return frag;
  }

 /* forma: dopięcie odpowiedzi / załącznika do punktu */
  function budujFormeOdpowiedzi(z) {
    var box = document.createElement('div');
    box.className = 'ea-tab-forma';

    var odp = document.createElement('input');
    odp.type = 'text';
    odp.className = 'ea-tab-input';
    odp.placeholder = 'Odpowiedź tekstowa…';
    odp.setAttribute('aria-label', 'Odpowiedź tekstowa');

    var wiersz = document.createElement('div');
    wiersz.className = 'ea-tab-forma-wiersz';
    var sciezka = document.createElement('input');
    sciezka.type = 'text';
    sciezka.className = 'ea-tab-input';
    sciezka.placeholder = 'Ścieżka pliku do dopięcia…';
    sciezka.setAttribute('aria-label', 'Ścieżka pliku do dopięcia');
    var nazwa = document.createElement('input');
    nazwa.type = 'text';
    nazwa.className = 'ea-tab-input waski';
    nazwa.placeholder = 'Nazwa (opcj.)';
    nazwa.setAttribute('aria-label', 'Nazwa pliku');
    wiersz.appendChild(sciezka);
    wiersz.appendChild(nazwa);

    var pasek = document.createElement('div');
    pasek.className = 'ea-tab-forma-pasek';

    var bOdp = document.createElement('button');
    bOdp.type = 'button';
    bOdp.className = 'ea-tab-btn';
    bOdp.innerHTML = ik('ptaszek', 12) + '<span>Dodaj odpowiedź</span>';
    bOdp.addEventListener('click', function () {
      var t = odp.value.trim();
      if (!t) { odp.focus(); return; }
      bOdp.disabled = true;
      apiOdpowiedz(z.id, t, null).then(function () { odp.value = ''; return poMutacji(); })
        .catch(function () {}).then(function () { bOdp.disabled = false; });
    });

    var bZal = document.createElement('button');
    bZal.type = 'button';
    bZal.className = 'ea-tab-btn';
    bZal.innerHTML = ik('spinacz', 12) + '<span>Dodaj plik</span>';
    bZal.addEventListener('click', function () {
      var sc = sciezka.value.trim();
      if (!sc) { sciezka.focus(); return; }
      var nz = nazwa.value.trim() || sc.split('/').pop();
      bZal.disabled = true;
      apiZalacznik(z.id, nz, sc).then(function () {
        sciezka.value = ''; nazwa.value = ''; return poMutacji();
      }).catch(function () {}).then(function () { bZal.disabled = false; });
    });

    pasek.appendChild(bOdp);
    pasek.appendChild(bZal);

    box.appendChild(odp);
    box.appendChild(wiersz);
    box.appendChild(pasek);
    return box;
  }

 /* priorytet i przekładanie zadań w Kolejce */
  var ETYKIETY_PRIORYTETU = { normalny: 'Normalny', pilne: 'Pilne', pierwszy: 'Pierwszy' };

  // Plakietka priorytetu w nagłówku (widoczna tylko dla pilne/pierwszy).
  function budujPriorytetZnak(z) {
    var p = z.priorytet || 'normalny';
    if (p === 'normalny') return null;
    var znak = document.createElement('span');
    znak.className = 'ea-tab-prio-znak prio-' + p;
    znak.textContent = p === 'pierwszy' ? '① pierwszy' : '⚡ pilne';
    znak.title = 'Priorytet: ' + (ETYKIETY_PRIORYTETU[p] || p);
    return znak;
  }

 // Strzałki w nagłówku — przekładanie zadania w kolejce.
  function budujStrzalki(z) {
    var kol = dane.kolejka || [];
    var idx = -1;
    for (var i = 0; i < kol.length; i++) if (kol[i].id === z.id) { idx = i; break; }
    var box = document.createElement('span');
    box.className = 'ea-tab-strzalki';
    function strzalka(kier, symbol, opis, wylaczona) {
      var b = document.createElement('button');
      b.type = 'button';
      b.className = 'ea-tab-strzalka';
      b.innerHTML = symbol;
      b.title = opis;
      b.disabled = !!wylaczona;
      b.addEventListener('click', function (e) {
        e.stopPropagation();
        b.disabled = true;
        przesunZadanie(idx, kier);
      });
      return b;
    }
    box.appendChild(strzalka(-1, '&#9650;', 'Przesuń wyżej w kolejce', idx <= 0));
    box.appendChild(strzalka(1, '&#9660;', 'Przesuń niżej w kolejce', idx < 0 || idx >= kol.length - 1));
    return box;
  }

  // Przełóż zadanie o 1 pozycję i PRZENUMERUJ całą kolejkę (kolejnosc = pozycja+1) —
  // odporne na duplikaty kolejności; aktualizacje wysyłane sekwencyjnie, tylko zmienione.
  function przesunZadanie(idx, kierunek) {
    var kol = (dane.kolejka || []).slice();
    var cel = idx + kierunek;
    if (idx < 0 || cel < 0 || cel >= kol.length) return;
    var tmp = kol[idx]; kol[idx] = kol[cel]; kol[cel] = tmp;
    var zmiany = [];
    for (var i = 0; i < kol.length; i++) {
      if ((kol[i].kolejnosc || 0) !== i + 1) zmiany.push({ id: kol[i].id, kolejnosc: i + 1 });
    }
    var lancuch = Promise.resolve();
    zmiany.forEach(function (c) {
      lancuch = lancuch.then(function () { return apiAktualizujZadanie(c.id, { kolejnosc: c.kolejnosc }); });
    });
    lancuch.then(poMutacji).catch(poMutacji);
  }

  // Wybór priorytetu w rozwinięciu boksu (trzy przyciski; „pierwszy" jest singletonem —
  // backend sam zdejmuje go z pozostałych zadań rozmowy).
  function budujWyborPriorytetu(z) {
    var box = document.createElement('div');
    box.className = 'ea-tab-prio-wybor';
    var etyk = document.createElement('span');
    etyk.className = 'ea-tab-prio-etykieta';
    etyk.textContent = 'Priorytet:';
    box.appendChild(etyk);
    ['normalny', 'pilne', 'pierwszy'].forEach(function (p) {
      var b = document.createElement('button');
      b.type = 'button';
      b.className = 'ea-tab-btn cichy ea-tab-prio-btn prio-' + p + ((z.priorytet || 'normalny') === p ? ' aktywny' : '');
      b.textContent = ETYKIETY_PRIORYTETU[p];
      if (p === 'pierwszy') b.title = 'Zadanie podejmowane jako pierwsze (tylko jedno w rozmowie)';
      b.addEventListener('click', function (e) {
        e.stopPropagation();
        if ((z.priorytet || 'normalny') === p) return;
        b.disabled = true;
        apiAktualizujZadanie(z.id, { priorytet: p }).then(poMutacji).catch(function () { b.disabled = false; });
      });
      box.appendChild(b);
    });
    return box;
  }

 /* boks Kolejki (nagłówek + rozwinięcie) */
  function budujBoksKolejki(z) {
    var s = z.status || 'do_zrobienia';
    var rozwiniety = !!otwarte[z.id];

    var boks = document.createElement('div');
    boks.className = 'ea-tab-boks st-' + s + (rozwiniety ? ' otwarty' : '') +
      (s === 'czeka_na_ciebie' ? ' czeka' : '');

 // nagłówek klikalny
    var glowa = document.createElement('div');
    glowa.className = 'ea-tab-glowa';

    glowa.appendChild(budujStatus(z));

    var tyt = document.createElement('div');
    tyt.className = 'ea-tab-tytul';
    tyt.textContent = z.naglowek || '(bez nagłówka)';
    glowa.appendChild(tyt);

    var prioZnak = budujPriorytetZnak(z);
    if (prioZnak) glowa.appendChild(prioZnak);

    if (s === 'czeka_na_ciebie') {
      var znak = document.createElement('span');
      znak.className = 'ea-tab-czeka-znak';
      znak.textContent = 'czeka na Ciebie';
      glowa.appendChild(znak);
    }

    var zal = (z.zalaczniki || []).length;
    var pyt = (z.pytania || []).length;
    if (pyt || zal) {
      var meta = document.createElement('span');
      meta.className = 'ea-tab-meta';
      meta.innerHTML = (pyt ? ik('pioro', 11) + pyt + ' ' : '') + (zal ? ik('spinacz', 11) + zal : '');
      glowa.appendChild(meta);
    }

    glowa.appendChild(budujStrzalki(z));

    var chev = document.createElement('span');
    chev.className = 'ea-tab-chevron';
    chev.innerHTML = ik('chevron', 13);
    glowa.appendChild(chev);

    glowa.addEventListener('click', function () {
      otwarte[z.id] = !otwarte[z.id];
      renderuj();
    });

    boks.appendChild(glowa);

    // zależności — mały pasek pod nagłówkiem
    var zaleznosci = z.zaleznosci || [];
    if (zaleznosci.length) {
      var zdiv = document.createElement('div');
      zdiv.className = 'ea-tab-zaleznosci';
      zdiv.innerHTML = ik('cofnij', 11) + '<span>zależy od: ' + esc(zaleznosci.join(', ')) + '</span>';
      boks.appendChild(zdiv);
    }

 // rozwinięcie
    if (rozwiniety) {
      var body = document.createElement('div');
      body.className = 'ea-tab-body';

      if (z.opis) {
        var opis = document.createElement('div');
        opis.className = 'ea-tab-opis';
        opis.textContent = z.opis;
        body.appendChild(opis);
      } else {
        var brak = document.createElement('div');
        brak.className = 'ea-tab-opis pusto';
        brak.textContent = 'Brak opisu.';
        body.appendChild(brak);
      }

      body.appendChild(budujPytania(z));
      body.appendChild(budujOdpowiedzi(z));
      body.appendChild(budujZalaczniki(z));
      body.appendChild(budujFormeOdpowiedzi(z));

      // pasek narzędzi: priorytet + usuń
      var narz = document.createElement('div');
      narz.className = 'ea-tab-narz';
      narz.appendChild(budujWyborPriorytetu(z));
      var bUsun = document.createElement('button');
      bUsun.type = 'button';
      bUsun.className = 'ea-tab-btn cichy niebezp';
      bUsun.innerHTML = ik('kosz', 12) + '<span>Usuń</span>';
      bUsun.addEventListener('click', function () {
        bUsun.disabled = true;
        apiUsun(z.id).then(function () { delete otwarte[z.id]; return poMutacji(); })
          .catch(function () { bUsun.disabled = false; });
      });
      narz.appendChild(bUsun);
      body.appendChild(narz);

      boks.appendChild(body);
    }

    return boks;
  }

 /* wiersz Wymiany (kompaktowy, rozwijalny) */
  function budujWierszWymiany(z) {
    var s = z.status || 'do_zrobienia';
    var rozwiniety = !!otwarte[z.id];

    var wrap = document.createElement('div');
    wrap.className = 'ea-tab-wym st-' + s + (rozwiniety ? ' otwarty' : '') +
      (s === 'czeka_na_ciebie' ? ' czeka' : '');

    var glowa = document.createElement('div');
    glowa.className = 'ea-tab-wym-glowa';

    glowa.appendChild(budujStatus(z));

    var tyt = document.createElement('div');
    tyt.className = 'ea-tab-wym-tekst';
    tyt.textContent = z.naglowek || z.opis || '(punkt)';
    glowa.appendChild(tyt);

    var zal = (z.zalaczniki || []).length;
    var odp = (z.odpowiedzi || []).length;
    if (zal || odp) {
      var meta = document.createElement('span');
      meta.className = 'ea-tab-meta';
      meta.innerHTML = (odp ? ik('ptaszek', 11) + odp + ' ' : '') + (zal ? ik('spinacz', 11) + zal : '');
      glowa.appendChild(meta);
    }

    var chev = document.createElement('span');
    chev.className = 'ea-tab-chevron';
    chev.innerHTML = ik('chevron', 12);
    glowa.appendChild(chev);

    glowa.addEventListener('click', function () {
      otwarte[z.id] = !otwarte[z.id];
      renderuj();
    });

    wrap.appendChild(glowa);

    if (rozwiniety) {
      var body = document.createElement('div');
      body.className = 'ea-tab-wym-body';
      if (z.opis && z.opis !== z.naglowek) {
        var opis = document.createElement('div');
        opis.className = 'ea-tab-opis';
        opis.textContent = z.opis;
        body.appendChild(opis);
      }
      body.appendChild(budujPytania(z));
      body.appendChild(budujOdpowiedzi(z));
      body.appendChild(budujZalaczniki(z));
      body.appendChild(budujFormeOdpowiedzi(z));
      wrap.appendChild(body);
    }

    return wrap;
  }

 /* pusty stan */
  function pusto(tekst) {
    var d = document.createElement('div');
    d.className = 'ea-tab-pusto';
    d.textContent = tekst;
    return d;
  }

 /* render obu list */
  function renderuj() {
    var hostW = document.getElementById('ea-tab-lista-wymiana');
    var hostK = document.getElementById('ea-tab-lista-kolejka');
    if (!hostW || !hostK) return;

    hostW.innerHTML = '';
    hostK.innerHTML = '';

    var wym = dane.wymiana || [];
    var kol = dane.kolejka || [];

    if (!wym.length) {
      hostW.appendChild(pusto(backendDostepny
        ? 'Brak punktów wymiany — Danaco Pilot nie zgłosił jeszcze pytań ani potrzeb.'
        : 'Tablica „Wymiana" — backend jeszcze niedostępny.'));
    } else {
      wym.forEach(function (z) { hostW.appendChild(budujWierszWymiany(z)); });
    }

    if (!kol.length) {
      hostK.appendChild(pusto(backendDostepny
        ? 'Kolejka pusta — dodaj pierwsze zadanie poniżej.'
        : 'Tablica „Kolejka" — backend jeszcze niedostępny.'));
    } else {
      kol.forEach(function (z) { hostK.appendChild(budujBoksKolejki(z)); });
    }
  }

 /* budzenie dyspozytora auto-kolejki po świeżych danych */
  // Po każdym udanym odczycie tablic (w tym po dopisaniu odpowiedzi przez Operatora,
  // która przywraca zadanie do „do zrobienia") szturchamy dyspozytor w eadmin.js —
  // sam sprawdzi, czy jest uzbrojony i wolny. Bez tego zadania wznawiały się dopiero
  // po następnym biegu albo ręcznym Wznów.
  function zbudzDyspozytora() {
    if (window.EADMIN_KOLEJKA && typeof window.EADMIN_KOLEJKA.sprobujPodjac === 'function') {
      try { window.EADMIN_KOLEJKA.sprobujPodjac(); } catch(e){ window.__danacoUsterka && window.__danacoUsterka(e, 'eadmin-tablice.js:650'); }
    }
  }

 /* wczytanie danych */
  function odswiez() {
    if (!kontener) return Promise.resolve();
    if (!idRozmowy) { dane = { wymiana: [], kolejka: [] }; backendDostepny = true; renderuj(); return Promise.resolve(); }
    if (ladowanie) return Promise.resolve();
    ladowanie = true;
    return apiPobierz()
      .then(function (d) {
        backendDostepny = true;
        dane = {
          wymiana: (d && d.wymiana) || [],
          kolejka: (d && d.kolejka) || []
        };
        renderuj();
        zbudzDyspozytora();   // odpowiedź Operatora mogła przywrócić zadanie do kolejki
      })
      .catch(function (e) {
        // 404 / brak backendu / błąd sieci — PUSTY STAN, moduł żyje dalej.
        backendDostepny = false;
        dane = { wymiana: [], kolejka: [] };
        renderuj();
      })
      .then(function () { ladowanie = false; });
  }

 /* ruchomość i skalowanie panelu (drag / resize / persist) */
  var KLUCZ_GEO = 'ea-tablice-geometria-v1';
  var geoBiezaca = null;
  var geoRO = null;
  var geoNasluchOkna = false;

  function zaladujGeometrie() {
    try { return JSON.parse(localStorage.getItem(KLUCZ_GEO) || 'null'); }
    catch (e) { return null; }
  }
  function zapiszGeometrie(g) {
    try { localStorage.setItem(KLUCZ_GEO, JSON.stringify(g)); } catch (e) { /* np. tryb prywatny */ }
  }
  function domyslnaGeometria() {
    // domyślnie WIĘKSZY panel: ~600px szerokości, ~80vh wysokości,
    // zadokowany do prawego-górnego rogu (pod belką zakładek, przy prawym railu).
    var w = Math.min(600, Math.max(320, window.innerWidth - 40));
    var h = Math.min(Math.round(window.innerHeight * 0.80), Math.round(window.innerHeight * 0.94));
    var left = Math.max(8, window.innerWidth - w);
    var top = 64;
    // POPRAWKA UI 01.09: `dok` = panel trzyma się PRAWEJ krawędzi także po
    // zmianie szerokości okna. Bez tej flagi zwężenie okna (np. nakładka Huba
    // na mniejszym ekranie) klamrowało `left` do nowej szerokości, ResizeObserver
    // utrwalał tę pozycję, a po powrocie do szerokiego okna panel pływał na
    // środku ekranu zamiast stać przy krawędzi.
    return { left: left, top: top, width: w, height: h, dok: true };
  }
  function klamruj(g) {
    if (!g) g = domyslnaGeometria();
    var maxW = Math.floor(window.innerWidth * 0.96);
    var maxH = Math.floor(window.innerHeight * 0.94);
    g.width = Math.max(320, Math.min(Math.round(g.width || 600), maxW));
    g.height = Math.max(240, Math.min(Math.round(g.height || 600), maxH));
    g.left = Math.max(0, Math.min(Math.round(g.left || 0), window.innerWidth - g.width));
    g.top = Math.max(0, Math.min(Math.round(g.top || 0), window.innerHeight - g.height));
    return g;
  }
  // Magnetyczne dokowanie: po zakończeniu przeciągania, jeśli panel jest blisko
  // krawędzi/rogu okna (próg PROG_DOK px), przyciągnij go RÓWNO do niej.
  // Osie X i Y liczone niezależnie → obsługa 4 rogów i krawędzi bocznych.
  var PROG_DOK = 28;
  function dokujDoKrawedzi(g) {
    if (!g) return g;
    var prawaLuka = window.innerWidth - (g.left + g.width);
    var dolnaLuka = window.innerHeight - (g.top + g.height);
    if (g.left <= PROG_DOK) { g.left = 0; g.dok = false; }
    else if (prawaLuka <= PROG_DOK) { g.left = window.innerWidth - g.width; g.dok = true; }
    else g.dok = false;
    if (g.top <= PROG_DOK) g.top = 0;
    else if (dolnaLuka <= PROG_DOK) g.top = window.innerHeight - g.height;
    klamruj(g);
    return g;
  }
  function zastosujGeometrie(g) {
    if (!kontener || !g) return;
    kontener.style.right = 'auto';
    kontener.style.left = g.left + 'px';
    kontener.style.top = g.top + 'px';
    kontener.style.width = g.width + 'px';
    kontener.style.height = g.height + 'px';
    // panel ZADOKOWANY do prawej krawędzi odsuwa kolumnę czatu; przeciągnięty
    // w głąb okna pływa NAD treścią. Pytamy o styl WYLICZONY, bo pod 1200 px
    // panel chowa arkusz (@media), a nie styl inline — inline było puste i
    // kolumna trzymała dopełnienie po niewidocznym panelu (§3).
    
    
    
    
    
    var widoczny = window.getComputedStyle(kontener).display !== 'none';
    var zadokowany = (g.dok || (g.left + g.width) >= (window.innerWidth - 6)) && widoczny;
    document.documentElement.style.setProperty('--ea-tab-szer', g.width + 'px');
    document.body.classList.toggle('ea-tab-zadokowany', zadokowany);
  }
  function resetGeometrii() {
    geoBiezaca = klamruj(domyslnaGeometria());
    zastosujGeometrie(geoBiezaca);
    zapiszGeometrie(geoBiezaca);
  }
  function wlaczRuchomosc() {
    if (!kontener) return;
    geoBiezaca = klamruj(zaladujGeometrie() || domyslnaGeometria());
    // geometria zapisana przed wprowadzeniem flagi `dok`: dokowanie wnioskujemy z położenia
    if (geoBiezaca.dok == null) geoBiezaca.dok = (geoBiezaca.left + geoBiezaca.width) >= (window.innerWidth - 6);
    if (geoBiezaca.dok) geoBiezaca.left = Math.max(0, window.innerWidth - geoBiezaca.width);
    zastosujGeometrie(geoBiezaca);

    // PRZENOSZENIE: chwyt za nagłówek panelu
    var naglowek = kontener.querySelector('.ea-tab-naglowek-panelu');
    if (naglowek && !naglowek.dataset.ruch) {
      naglowek.dataset.ruch = '1';
      naglowek.addEventListener('pointerdown', function (e) {
        if (e.button !== 0) return;
        if (e.target.closest('button')) return; // klik przycisku (odśwież/reset) nie startuje drag
        e.preventDefault();
        var startX = e.clientX, startY = e.clientY;
        var bazaLeft = geoBiezaca.left, bazaTop = geoBiezaca.top;
        document.body.classList.add('ea-tab-przeciaganie');
        function ruch(ev) {
          geoBiezaca.left = bazaLeft + (ev.clientX - startX);
          geoBiezaca.top = bazaTop + (ev.clientY - startY);
          klamruj(geoBiezaca);
          zastosujGeometrie(geoBiezaca);
        }
        function koniec() {
          document.removeEventListener('pointermove', ruch);
          document.removeEventListener('pointerup', koniec);
          document.body.classList.remove('ea-tab-przeciaganie');
          dokujDoKrawedzi(geoBiezaca);   // magnetyczne dokowanie do krawędzi/rogu
          zastosujGeometrie(geoBiezaca);
          zapiszGeometrie(geoBiezaca);
        }
        document.addEventListener('pointermove', ruch);
        document.addEventListener('pointerup', koniec);
      });
    }

    // reset położenia i rozmiaru
    var bReset = kontener.querySelector('.ea-tab-reset');
    if (bReset && !bReset.dataset.ruch) {
      bReset.dataset.ruch = '1';
      bReset.addEventListener('click', function (e) { e.stopPropagation(); resetGeometrii(); });
    }

    // SKALOWANIE: CSS resize:both → utrwalanie rozmiaru przez ResizeObserver
    if (window.ResizeObserver && !geoRO) {
      geoRO = new ResizeObserver(function () {
        if (!kontener || !geoBiezaca) return;
        // POPRAWKA UI 01.09: panel ukryty arkuszem (@media) ma 0×0 — takiej
        // geometrii nie wolno utrwalić, bo po powrocie do szerokiego okna
        // panel wracałby w rozmiarze minimalnym.
        if (!kontener.offsetWidth || !kontener.offsetHeight) return;
        geoBiezaca.width = kontener.offsetWidth;
        geoBiezaca.height = kontener.offsetHeight;
        var maxLeft = window.innerWidth - geoBiezaca.width;
        var maxTop = window.innerHeight - geoBiezaca.height;
        if (geoBiezaca.left > maxLeft) { geoBiezaca.left = Math.max(0, maxLeft); kontener.style.left = geoBiezaca.left + 'px'; }
        if (geoBiezaca.top > maxTop) { geoBiezaca.top = Math.max(0, maxTop); kontener.style.top = geoBiezaca.top + 'px'; }
        clearTimeout(geoRO._t);
        geoRO._t = setTimeout(function () { zapiszGeometrie(geoBiezaca); }, 300);
      });
      geoRO.observe(kontener);
    }

    // przy zmianie rozmiaru okna — utrzymaj panel w widocznym obszarze
    if (!geoNasluchOkna) {
      geoNasluchOkna = true;
      window.addEventListener('resize', function () {
        if (!kontener || !geoBiezaca) return;
        if (geoBiezaca.dok) geoBiezaca.left = Math.max(0, window.innerWidth - geoBiezaca.width);   // POPRAWKA UI 01.09
        klamruj(geoBiezaca);
        zastosujGeometrie(geoBiezaca);
      });
    }
  }

  /* API publiczne modułu */
  /* P0-2: sterowanie auto-kolejką montowane poza panelem Tablic — panel
     znika pod 1200 px, a kolejka uruchamia PŁATNE biegi (§4). */
  /* POPRAWKA UI 01.09: sterowanie idzie do NAGŁÓWKA modułu (gniazdo
     #ea-autokolejka-host); brak gniazda = dawne miejsce w kompozytorze. */
  function osadzSterowanieKolejka() {
    if (document.getElementById('ea-kolejka-sterowanie')) return true;
    var host = document.getElementById('ea-autokolejka-host');
    var wnetrze = document.querySelector('.ea-kompozytor-wnetrze');
    if (!host && !wnetrze) return false;
    var pasek = document.createElement('div');
    pasek.className = 'ea-pauza-pasek';
    pasek.id = 'ea-kolejka-sterowanie';
    pasek.innerHTML =
      (host ? '<span class="ea-autokolejka-etyk">Auto-kolejka</span>' +
              '<span class="ea-autokolejka-stan" aria-hidden="true"></span>' : '') +
      '<span class="ea-pauza-plakietka" id="ea-pauza-plakietka" style="display:none" aria-live="polite">▶ auto-kolejka aktywna</span>' +
      '<button type="button" class="ea-btn-pauza" id="ea-wstrzymaj">⏸ Wstrzymaj</button>' +
      '<button type="button" class="ea-btn-pauza wznow" id="ea-wznow">▶ Wznów</button>';
    if (host) {
      host.appendChild(pasek);
    } else {
      var wskaznik = document.getElementById('ea-kolejka-wskaznik');
      if (wskaznik && wskaznik.parentNode === wnetrze) wnetrze.insertBefore(pasek, wskaznik.nextSibling);
      else wnetrze.insertBefore(pasek, wnetrze.firstChild);
    }
    odswiezStanPrzyciskowKolejki();
    return true;
  }

  // Stan przyciskow (ktory klikalny) zna eadmin.js. Gdyby jego interfejs nie byl
  // jeszcze gotowy w chwili montazu, ponawiamy po zaladowaniu strony.
  function odswiezStanPrzyciskowKolejki() {
    if (window.EADMIN_KOLEJKA && typeof window.EADMIN_KOLEJKA.odswiezWskaznik === 'function') {
      try { window.EADMIN_KOLEJKA.odswiezWskaznik(); } catch(e){ window.__danacoUsterka && window.__danacoUsterka(e, 'eadmin-tablice.js:869'); }
      return;
    }
    window.addEventListener('load', function () {
      if (window.EADMIN_KOLEJKA && typeof window.EADMIN_KOLEJKA.odswiezWskaznik === 'function') {
        try { window.EADMIN_KOLEJKA.odswiezWskaznik(); } catch(e){ window.__danacoUsterka && window.__danacoUsterka(e, 'eadmin-tablice.js:874'); }
      }
    });
  }

  function mount(el, id) {
    kontener = el || document.getElementById('ea-tablice-panel');
    if (!kontener) return;
    idRozmowy = id != null ? id : aktRozmowa();
    wstrzyknijStyl();
    ustawSzkielet();
    wlaczRuchomosc();
    osadzSterowanieKolejka();   // P0-2 - idempotentne
    renderuj();
    odswiez();
  }

  function naZmianeRozmowy(id) {
    if (id === idRozmowy) return;
    idRozmowy = id;
    otwarte = {};           // nowy kontekst — zwiń wszystko
    odswiez();
  }

  // AUTO-KOLEJKA: wybór następnego zadania i zmiana statusu.
  // Świeży pobór z backendu; zwraca {id,naglowek,opis,priorytet} albo null.
  // Reguły wyboru i kolejność: 16-decyzje-moduly-js.md §5.
  
  
  
  var RANGA_PRIORYTETU = { pierwszy: 0, pilne: 1, normalny: 2 };
  function nastepneZadanie() {
    return apiPobierz().then(function (d) {
      var kol = (d && d.kolejka) || [];
      var i, j;
      for (i = 0; i < kol.length; i++) if (kol[i].status === 'w_trakcie') return null;
      var poId = {};
      for (i = 0; i < kol.length; i++) poId[kol[i].id] = kol[i];
      var kand = [];
      for (i = 0; i < kol.length; i++) {
        var z = kol[i];
        if (z.status !== 'do_zrobienia') continue;
        var zal = z.zaleznosci || [], ok = true;
        for (j = 0; j < zal.length; j++) {
          var dep = poId[zal[j]];
          if (dep && dep.status !== 'zrobione') { ok = false; break; }
        }
        if (ok) kand.push(z);
      }
      if (!kand.length) return null;
      kand.sort(function (a, b) {
        var ra = RANGA_PRIORYTETU[a.priorytet] != null ? RANGA_PRIORYTETU[a.priorytet] : 2;
        var rb = RANGA_PRIORYTETU[b.priorytet] != null ? RANGA_PRIORYTETU[b.priorytet] : 2;
        if (ra !== rb) return ra - rb;
        var ka = a.kolejnosc || 0, kb = b.kolejnosc || 0;
        if (ka !== kb) return ka - kb;
        return String(a.utworzono || '').localeCompare(String(b.utworzono || ''));
      });
      var w = kand[0];
      return { id: w.id, naglowek: w.naglowek, opis: w.opis, priorytet: w.priorytet,
               pytania: w.pytania || [], odpowiedzi: w.odpowiedzi || [] };
    }).catch(function () { return null; });
  }
  function ustawStatusZadania(id, status) {
    return apiAktualizujZadanie(id, { status: status }).then(function (r) { poMutacji(); return r; });
  }

  window.eaTablice = {
    mount: mount,
    naZmianeRozmowy: naZmianeRozmowy,
    odswiez: odswiez,
    nastepneZadanie: nastepneZadanie,
    ustawStatusZadania: ustawStatusZadania
  };

 /* auto-montowanie (jak inne moduły eadmin-*.js) */
  function autoStart() {
    // P0-2: wylacznik auto-kolejki montujemy ZAWSZE - takze wtedy, gdy panel
    // Tablic w ogole sie nie zamontowal (brak hosta, waskie okno). Nie zalezy
    // od stylu wstrzykiwanego przez mount(): klasy paska pauzy sa w eadmin.html.
    if (!osadzSterowanieKolejka()) {
      window.addEventListener('load', osadzSterowanieKolejka);
    }
    var host = document.getElementById('ea-tablice-panel');
    if (host) mount(host, aktRozmowa());
  }
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', autoStart);
  } else {
    autoStart();
  }

 /* STYLE (na tokenach z eadmin.html) */
  function wstrzyknijStyl() {
    if (document.getElementById('ea-tablice-styl')) return;
    var st = document.createElement('style');
    st.id = 'ea-tablice-styl';
    st.textContent = [
      // panel RUCHOMY i SKALOWALNY (floating): pozycja/rozmiar utrwalane w localStorage
      '#ea-tablice-panel{position:fixed;z-index:var(--dp-warstwa-przyklejone);box-sizing:border-box;',
      '  width:600px;height:80vh;min-width:320px;min-height:240px;max-width:96vw;max-height:94vh;',
      '  overflow:hidden;resize:both;background:var(--sidebar-bg);',
      '  border:1px solid var(--border);border-radius:var(--dp-r-kontrolka);box-shadow:var(--sh-2);',
      '  display:flex;flex-direction:column}',
      '@media(max-width:1200px){#ea-tablice-panel{display:none}}',
      'body.ea-tab-zadokowany main.ea-glowna{padding-right:calc(var(--ea-tab-szer,600px) + 14px);',
      '  transition:padding-right .18s ease}',
      // POPRAWKA UI 01.09: gdy panel znika, kolumna rozmowy odzyskuje pełną szerokość
      '@media(max-width:1200px){body.ea-tab-zadokowany main.ea-glowna{padding-right:0}}',
      'body.ea-tab-przeciaganie{user-select:none;cursor:move}',
      '.ea-tab-naglowek-panelu{display:flex;align-items:center;gap:7px;padding:9px 12px;',
      '  border-bottom:1px solid var(--border);font-size:var(--dp-fs-xs);font-weight:var(--dp-waga-mocna);color:var(--gold-dark);',
      '  letter-spacing:.03em;flex-shrink:0;cursor:move;touch-action:none}',
      '.ea-tab-naglowek-panelu>span{cursor:move}',
      '.ea-tab-naglowek-panelu>span{flex:1}',
      '.ea-tab-odswiez{background:none;border:none;color:var(--text-3);cursor:pointer;padding:0;height:var(--dp-h-kontrolka-sm);min-width:var(--dp-h-kontrolka-sm);justify-content:center;',
      '  border-radius:var(--dp-r-mikro);display:flex;align-items:center}',
      '.ea-tab-odswiez:hover{background:var(--hover);color:var(--text)}',
      '.ea-tab-scroll{flex:1;overflow-y:auto;min-height:0;display:flex;flex-direction:column;gap:12px;padding:12px}',
      '.ea-tab-sekcja{display:flex;flex-direction:column;gap:7px}',
      '.ea-tab-sek-naglowek{display:flex;flex-direction:column;gap:1px;padding:0 2px}',
      '.ea-tab-sterowanie{display:flex;align-items:center;gap:6px;margin-top:6px;flex-wrap:wrap}',
      '.ea-tab-sterowanie .ea-pauza-plakietka{font-size:var(--dp-fs-2xs);font-weight:var(--dp-waga-mocna);color:var(--gold-dark,#8A7A58);margin-left:2px}',
      '.ea-tab-sek-tytul{font-family:var(--ff-s);font-size:var(--dp-fs-md);font-weight:var(--dp-waga-mocna);color:var(--text);line-height:var(--dp-lh-ciasna)}',
      '.ea-tab-sek-podtytul{font-size:var(--dp-fs-2xs);color:var(--text-4);letter-spacing:.02em}',
      '.ea-tab-lista{display:flex;flex-direction:column;gap:6px}',
      '.ea-tab-pusto{font-size:var(--dp-fs-2xs);color:var(--text-4);padding:10px 8px;text-align:center;',
      '  background:var(--card);border:1px dashed var(--border);border-radius:var(--dp-r-kontrolka);line-height:var(--dp-lh-bazowa)}',
      // status
      '.ea-tab-status{width:20px;height:20px;flex-shrink:0;border:none;background:none;cursor:pointer;',
      '  display:flex;align-items:center;justify-content:center;padding:0;border-radius:var(--dp-r-kolo)}',
      '.ea-tab-status:hover{background:var(--hover)}',
      '.ea-tab-status-kropka{width:11px;height:11px;border-radius:var(--dp-r-kolo);background:var(--plat-300);',
      '  box-shadow:0 0 0 2px var(--card)}',
      '.ea-tab-status.st-do_zrobienia .ea-tab-status-kropka{background:var(--steel)}',
      '.ea-tab-status.st-czeka_na_ciebie .ea-tab-status-kropka{background:var(--amber)}',
      '.ea-tab-status.st-w_trakcie .ea-tab-status-kropka{background:var(--green);animation:ea-tab-miga 1s ease-in-out infinite}',
      '.ea-tab-status.st-zrobione .ea-tab-status-kropka{background:var(--plat-300);box-shadow:none}',
      '@keyframes ea-tab-miga{0%,100%{opacity:1;transform:scale(1)}50%{opacity:.35;transform:scale(.7)}}',
      // boks kolejki
      '.ea-tab-boks{background:var(--card);border:1px solid var(--border);border-radius:var(--dp-r-kontrolka);',
      '  box-shadow:var(--sh-1);overflow:hidden}',
      '.ea-tab-boks.czeka{border-color:var(--amber);box-shadow:0 0 0 2px rgba(138,104,32,.18),var(--sh-2);',
      '  background:linear-gradient(0deg,var(--gold-ghost),var(--card))}',
      '.ea-tab-glowa{display:flex;align-items:center;gap:7px;padding:8px 9px;cursor:pointer;user-select:none}',
      '.ea-tab-glowa:hover{background:var(--hover)}',
      '.ea-tab-tytul{flex:1;font-size:var(--dp-fs-xs);font-weight:var(--dp-waga-mocna);color:var(--text);line-height:var(--dp-lh-naglowka);',
      '  overflow:hidden;text-overflow:ellipsis;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical}',
      '.ea-tab-boks.st-zrobione .ea-tab-tytul{color:var(--text-4);text-decoration:line-through}',
      '.ea-tab-czeka-znak{font-size:var(--dp-fs-2xs);font-weight:var(--dp-waga-mocna);text-transform:uppercase;letter-spacing:.04em;',
      // KROK 3 PILOT, TYP 3 — biel wpisana wprost na plamie uwagi. Wartość
      // szesnastkowa w komponencie jest zakazana (02-tokeny.md §5), a para
      // „tekst na pełnej plamie stanu” ma nazwę w bloku żetonów kroku 3
      // (--dp-tekst-na-stanie, 7,17:1 na --dp-uwaga).
      '  color:var(--dp-tekst-na-stanie);background:var(--dp-uwaga);padding:2px 6px;border-radius:var(--dp-r-okno);white-space:nowrap;',
      '  animation:ea-tab-migaznak 1.4s ease-in-out infinite}',
      '@keyframes ea-tab-migaznak{0%,100%{opacity:1}50%{opacity:.55}}',
      '.ea-tab-meta{display:flex;align-items:center;gap:3px;font-size:var(--dp-fs-2xs);color:var(--text-3);white-space:nowrap}',
      '.ea-tab-meta svg{vertical-align:-1px}',
      '.ea-tab-chevron{display:flex;align-items:center;color:var(--text-4);transition:transform .18s var(--ease)}',
      '.ea-tab-boks.otwarty .ea-tab-chevron,.ea-tab-wym.otwarty .ea-tab-chevron{transform:rotate(90deg)}',
      '.ea-tab-zaleznosci{display:flex;align-items:center;gap:4px;font-size:var(--dp-fs-2xs);color:var(--text-3);',
      '  padding:0 9px 6px 34px}',
      '.ea-tab-body{border-top:1px solid var(--border-subtle);padding:9px;display:flex;flex-direction:column;gap:8px}',
      '.ea-tab-opis{font-size:var(--dp-fs-sm);color:var(--text-2);line-height:var(--dp-lh-bazowa);white-space:pre-wrap;word-break:break-word;',
      '  max-height:48vh;overflow:auto;overscroll-behavior:contain;padding:8px 10px;',
      '  background:var(--card);border:1px solid var(--border-subtle);border-radius:var(--dp-r-kontrolka)}',
      '.ea-tab-opis.pusto{color:var(--text-4);font-style:italic;max-height:none;overflow:visible;',
      '  background:none;border:none;padding:0}',
      '.ea-tab-pod-tytul{font-size:var(--dp-fs-2xs);font-weight:var(--dp-waga-mocna);text-transform:uppercase;letter-spacing:.04em;',
      '  color:var(--text-4);margin-top:2px}',
      '.ea-tab-pytanie,.ea-tab-odpowiedz,.ea-tab-zalacznik{display:flex;align-items:flex-start;gap:6px;',
      '  font-size:var(--dp-fs-xs);line-height:var(--dp-lh-bazowa);color:var(--text-2)}',
      '.ea-tab-pytanie svg,.ea-tab-odpowiedz svg,.ea-tab-zalacznik svg{flex-shrink:0;margin-top:2px}',
      '.ea-tab-pytanie{color:var(--gold-dark)}',
      '.ea-tab-zalacznik span,.ea-tab-odpowiedz span{word-break:break-word}',
      // formy
      '.ea-tab-forma{display:flex;flex-direction:column;gap:5px;margin-top:2px;',
      '  padding-top:8px;border-top:1px dashed var(--border-subtle)}',
      '.ea-tab-forma-wiersz{display:flex;gap:5px}',
      '.ea-tab-forma-pasek{display:flex;gap:5px;flex-wrap:wrap}',
      '.ea-tab-input,.ea-tab-textarea{width:100%;font-family:var(--ff);font-size:var(--dp-fs-2xs);color:var(--text);',
      '  background:var(--card);border:1px solid var(--border);border-radius:var(--dp-r-mikro);padding:6px 8px;box-sizing:border-box}',
      '.ea-tab-input.waski{width:96px;flex-shrink:0}',
      '.ea-tab-textarea{resize:vertical;line-height:var(--dp-lh-bazowa)}',
      '.ea-tab-input:focus,.ea-tab-textarea:focus{border-color:var(--gold);',
      '  box-shadow:0 0 0 2px var(--gold-ghost)}',
      '.ea-tab-btn{display:inline-flex;align-items:center;gap:5px;font-family:var(--ff);font-size:var(--dp-fs-2xs);',
      '  font-weight:var(--dp-waga-mocna);color:var(--text-2);background:var(--card);border:1px solid var(--border);',
      '  border-radius:var(--dp-r-mikro);padding:5px 9px;cursor:pointer;transition: background-color .15s var(--ease), border-color .15s var(--ease), color .15s var(--ease), box-shadow .15s var(--ease), opacity .15s var(--ease), transform .15s var(--ease), filter .15s var(--ease)}',
      '.ea-tab-btn:hover{background:var(--hover);border-color:var(--gold-light)}',
      // Stopień krycia nieaktywności: .5 → .45, jedyny, jaki zna
      // 03-standard-css.md §4. Reguła najechania (0,2,0) stała WYŻEJ i wygrywała
      // kolejnością z regułą nieaktywności (też 0,2,0), więc przycisk wyłączony
      // nadal zmieniał tło pod kursorem — stąd druga reguła (0,3,0).
      '.ea-tab-btn:disabled{opacity:.45;cursor:default}',
      '.ea-tab-btn:disabled:hover{background:var(--card);border-color:var(--border)}',
      // KROK 3 PILOT, TYP 1 — przycisk główny na atramencie działania.
      // Biel na bursztynie i najechanie w JAŚNIEJSZY stopień dawały pod
      // kursorem kontrast ok. 2,0:1 (16-decyzje-moduly-js.md §6).
      
      
      
      
      
      
      '.ea-tab-btn.glowny{color:var(--dp-tekst-na-dzialaniu);background:var(--dp-dzialanie);border-color:var(--dp-dzialanie)}',
      '.ea-tab-btn.glowny:hover{background:var(--dp-dzialanie-najechanie);border-color:var(--dp-dzialanie-najechanie)}',
      '.ea-tab-btn.cichy{background:none;border-color:transparent}',
      '.ea-tab-btn.niebezp{color:var(--red)}',
      '.ea-tab-btn.niebezp:hover{background:rgba(160,64,64,.08);border-color:rgba(160,64,64,.25)}',
      '.ea-tab-narz{display:flex;justify-content:space-between;align-items:center;gap:8px;margin-top:2px;flex-wrap:wrap}',
 /* przekładanie zadań: strzałki */
      '.ea-tab-strzalki{display:inline-flex;flex-direction:column;gap:1px;margin-left:auto}',
      '.ea-tab-strzalka{border:0;background:transparent;cursor:pointer;font-size:var(--dp-fs-2xs);line-height:1;padding:1px 4px;color:var(--gold-dark,#8A7A58);opacity:.55;transition:opacity .15s}',
      '.ea-tab-strzalka:hover:not(:disabled){opacity:1}',
      '.ea-tab-strzalka:disabled{opacity:.15;cursor:default}',
      /* priorytet: plakietka w nagłówku */
      '.ea-tab-prio-znak{font-size:var(--dp-fs-2xs);font-weight:var(--dp-waga-mocna);padding:1px 7px;border-radius:var(--dp-r-kontrolka);white-space:nowrap;letter-spacing:.02em}',
      '.ea-tab-prio-znak.prio-pilne{background:var(--dp-ostrz-bg,#FBF1DA);color:var(--dp-ostrz-fg,#8A6212);border:1px solid var(--dp-ostrz-br,#ECD8A6)}',
      '.ea-tab-prio-znak.prio-pierwszy{background:var(--dp-blad-bg,#FBECEB);color:var(--dp-blad-fg,#B23A34);border:1px solid var(--dp-blad-br,#F0C9C6)}',
      /* priorytet: wybór w rozwinięciu */
      '.ea-tab-prio-wybor{display:inline-flex;align-items:center;gap:4px;flex-wrap:wrap}',
      '.ea-tab-prio-etykieta{font-size:var(--dp-fs-2xs);color:var(--gold-dark,#8A7A58);margin-right:2px}',
      '.ea-tab-prio-btn{font-size:var(--dp-fs-2xs);padding:2px 8px;border-radius:var(--dp-r-kontrolka)}',
      '.ea-tab-prio-btn.aktywny{font-weight:var(--dp-waga-mocna);outline:1px solid var(--gold-dark,#8A7A58);opacity:1}',
      '.ea-tab-prio-btn.prio-pilne.aktywny{color:var(--dp-ostrz-fg,#8A6212);outline-color:var(--dp-ostrz-fg,#8A6212)}',
      '.ea-tab-prio-btn.prio-pierwszy.aktywny{color:var(--dp-blad-fg,#B23A34);outline-color:var(--dp-blad-fg,#B23A34)}',
      // dodawanie
      '.ea-tab-dodaj{display:flex;flex-direction:column;gap:5px;margin-top:2px;padding:9px;',
      '  background:var(--card);border:1px dashed var(--border);border-radius:var(--dp-r-kontrolka)}',
      '.ea-tab-dodaj-pasek{display:flex;justify-content:flex-end}',
      // wiersz wymiany
      '.ea-tab-wym{background:var(--card);border:1px solid var(--border);border-radius:var(--dp-r-kontrolka);',
      '  box-shadow:var(--sh-1);overflow:hidden}',
      '.ea-tab-wym.czeka{border-color:var(--amber);box-shadow:0 0 0 2px rgba(138,104,32,.18),var(--sh-2)}',
      '.ea-tab-wym-glowa{display:flex;align-items:center;gap:7px;padding:7px 9px;cursor:pointer;user-select:none}',
      '.ea-tab-wym-glowa:hover{background:var(--hover)}',
      '.ea-tab-wym-tekst{flex:1;font-size:var(--dp-fs-2xs);color:var(--text);line-height:var(--dp-lh-naglowka);',
      '  overflow:hidden;text-overflow:ellipsis;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical}',
      '.ea-tab-wym.st-zrobione .ea-tab-wym-tekst{color:var(--text-4);text-decoration:line-through}',
      '.ea-tab-wym-body{border-top:1px solid var(--border-subtle);padding:9px;display:flex;flex-direction:column;gap:8px}'
    ].join('\n');
    document.head.appendChild(st);
  }
})();
