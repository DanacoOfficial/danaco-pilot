// Copyright (c) 2026 Danaco Official | Danaco Holding Group Sp. z o.o. All rights reserved.
// Use is subject to license terms: see the LICENSE file or https://www.danaco-group.pl
// https://github.com/DanacoOfficial | support@danaco-group.pl
/* eadmin-czynnosci.js — żywy podgląd czynności modelu w zakładce „Czynności":
   każda operacja narzędziowa z kategoryzacją ścieżek i filtrami. Źródło danych:
   zdarzenie SSE 'narzedzie'. Korelacja wyników po id_wywolania, nie po ostatnim
   wierszu. Wymaga eadmin.js i eadmin-most.js wcześniej. Szczegóły: §5. */
(function () {
  'use strict';
  if (window.EACZYN) return;

  var MAX_WIERSZY = 400;
  var OP_ETYKIETY = { odczyt: 'Odczyt', zapis: 'Zapis', polecenie: 'Polecenie',
                      subagent: 'Subagent', siec: 'Sieć', inne: 'Narzędzie' };
  var KAT_ETYKIETY = { pamiec: 'Pamięć', log: 'Log', git: 'Git',
                       readme: 'README', notatka: 'Notatka' };
  var KAT_NOTATKOWE = { notatka: true, readme: true, pamiec: true };
  var FILTRY = [['wszystko', 'Wszystko'], ['zapis', 'Zapisy'],
                ['odczyt', 'Odczyty'], ['notatki', 'Notatki i pamięć']];

  var filtr = 'wszystko';
  var lista = null;
  // korelacja wynikow: id_wywolania -> wiersz; FIFO tylko jako awaryjne
  // dopasowanie dla zdarzen bez id (starsze wersje backendu).
  var oczekujace = {};
  var kolejnoscBezId = [];

  function el(id) { return document.getElementById(id); }

  function pasuje(op, kat) {
    if (filtr === 'wszystko') return true;
    if (filtr === 'zapis') return op === 'zapis';
    if (filtr === 'odczyt') return op === 'odczyt';
    if (filtr === 'notatki') return !!KAT_NOTATKOWE[kat];
    return true;
  }

  function zastosujFiltr() {
    if (!lista) return;
    lista.querySelectorAll('.ea-czyn-wiersz').forEach(function (w) {
      w.style.display = pasuje(w.dataset.op, w.dataset.kat || '') ? '' : 'none';
    });
  }

  function zbuduj() {
    var host = el('ea-rail-tresc-czynnosci');
    if (!host || host.dataset.gotowe) return;
    host.dataset.gotowe = '1';
    host.textContent = '';
    var pasek = document.createElement('div');
    pasek.className = 'ea-czyn-filtry';
    FILTRY.forEach(function (para) {
      var b = document.createElement('button');
      b.type = 'button';
      b.className = 'ea-czyn-filtr' + (para[0] === filtr ? ' aktywny' : '');
      b.dataset.f = para[0];
      b.textContent = para[1];
      // KROK 3 PILOT: chip filtra jest przełącznikiem, a sama klasa `aktywny`
      // niosła ten stan wyłącznie dla oka. `aria-pressed` przestawiamy w tej samej
      // pętli co klasę, żeby oba nośniki się nie rozjechały. Szczegóły: §5.
      b.setAttribute('aria-pressed', para[0] === filtr ? 'true' : 'false');
      b.addEventListener('click', function () {
        filtr = para[0];
        pasek.querySelectorAll('.ea-czyn-filtr').forEach(function (x) {
          var wl = x.dataset.f === filtr;
          x.classList.toggle('aktywny', wl);
          x.setAttribute('aria-pressed', wl ? 'true' : 'false');
        });
        zastosujFiltr();
      });
      pasek.appendChild(b);
    });
    host.appendChild(pasek);
    lista = document.createElement('div');
    lista.className = 'ea-czyn-lista';
    var pusty = document.createElement('div');
    pusty.className = 'ea-rail-pusty';
    pusty.id = 'ea-czyn-pusty';
    pusty.textContent = 'Brak czynności — uruchom polecenie, a każda operacja '
      + 'modelu (odczyt, zapis, polecenie, subagent) pojawi się tu na żywo.';
    lista.appendChild(pusty);
    host.appendChild(lista);
  }

  function czasTeraz() {
    var t = new Date();
    function d(n) { return (n < 10 ? '0' : '') + n; }
    return d(t.getHours()) + ':' + d(t.getMinutes()) + ':' + d(t.getSeconds());
  }

  function usunZOczekujacych(wiersz) {
    for (var id in oczekujace) {
      if (oczekujace[id] === wiersz) { delete oczekujace[id]; return; }
    }
    var i = kolejnoscBezId.indexOf(wiersz);
    if (i >= 0) kolejnoscBezId.splice(i, 1);
  }

  function dodaj(zd) {
    zbuduj();
    if (!lista) return;
    var pusty = el('ea-czyn-pusty');
    if (pusty) pusty.remove();

    var w = document.createElement('div');
    w.className = 'ea-czyn-wiersz';
    w.dataset.op = zd.operacja || 'inne';
    w.dataset.kat = zd.kategoria || '';

    var gora = document.createElement('div');
    gora.className = 'gora';
    var op = document.createElement('span');
    op.className = 'ea-czyn-op ' + (zd.operacja || 'inne');
    op.textContent = OP_ETYKIETY[zd.operacja] || zd.nazwa || '—';
    gora.appendChild(op);
    if (zd.kategoria) {
      var kat = document.createElement('span');
      kat.className = 'ea-czyn-kat';
      kat.textContent = KAT_ETYKIETY[zd.kategoria] || zd.kategoria;
      gora.appendChild(kat);
    }
    var czas = document.createElement('span');
    czas.className = 'czas';
    czas.textContent = czasTeraz();
    gora.appendChild(czas);
    w.appendChild(gora);

    var opis = document.createElement('div');
    opis.className = 'opis';
    opis.textContent = zd.plik || zd.wejscie || zd.nazwa || '';
    opis.title = opis.textContent;
    w.appendChild(opis);

    lista.insertBefore(w, lista.firstChild);
    while (lista.children.length > MAX_WIERSZY) {
      usunZOczekujacych(lista.lastChild);
      lista.removeChild(lista.lastChild);
    }
    if (!pasuje(w.dataset.op, w.dataset.kat)) w.style.display = 'none';

    if (zd.id_wywolania) oczekujace[zd.id_wywolania] = w;
    else kolejnoscBezId.push(w);
  }

  function oznaczWynik(zd) {
    var w = null;
    if (zd && zd.id_wywolania && oczekujace[zd.id_wywolania]) {
      w = oczekujace[zd.id_wywolania];
      delete oczekujace[zd.id_wywolania];
    } else if (!zd || !zd.id_wywolania) {
      w = kolejnoscBezId.shift() || null;
    }
    if (!w) return;
    w.classList.remove('blad', 'ok');
    w.classList.add(zd && zd.blad ? 'blad' : 'ok');
  }

  function ustawZywy(wl) {
    var b = el('ea-toggle-czynnosci');
    if (b) b.classList.toggle('zywy', !!wl);
  }

  // rejestracja w lancuchu haczyka (jak eadmin-transkrypt-tryb.js)
  window.EADMIN_HOOK = window.EADMIN_HOOK || {};
  var poprzedni = window.EADMIN_HOOK.naNowyStrumien;
  window.EADMIN_HOOK.naNowyStrumien = function (zrodlo, wpisModelu, biegDom, migacz) {
    if (typeof poprzedni === 'function') poprzedni(zrodlo, wpisModelu, biegDom, migacz);
    ustawZywy(true);
    zrodlo.addEventListener('narzedzie', function (e) {
      var d;
      try { d = JSON.parse(e.data); } catch (_) { return; }
      if (d) dodaj(d);
    });
    zrodlo.addEventListener('wynik_narzedzia', function (e) {
      var d;
      try { d = JSON.parse(e.data); } catch (_) { return; }
      if (d) oznaczWynik(d);
    });
    zrodlo.addEventListener('koniec', function () { ustawZywy(false); });
    // twarda awaria strumienia (restart Huba, zerwana siec): eadmin.js konczy
    // bieg bez zdarzenia 'koniec' — gasimy wskaznik takze na CLOSED (rewizja
    // 16.07: kropka pulsowala bezterminowo).
    zrodlo.addEventListener('error', function () {
      if (zrodlo.readyState === 2) ustawZywy(false);
    });
  };

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', zbuduj);
  } else {
    zbuduj();
  }

  window.EACZYN = { dodaj: dodaj, oznaczWynik: oznaczWynik };
})();
