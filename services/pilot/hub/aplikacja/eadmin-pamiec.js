// Copyright (c) 2026 Danaco Official | Danaco Holding Group Sp. z o.o. All rights reserved.
// Use is subject to license terms: see the LICENSE file or https://www.danaco-group.pl
// https://github.com/DanacoOfficial | support@danaco-group.pl
/* eadmin-pamiec.js — panel PAMIĘĆ: przegląd, edycja i kasowanie notatek
   Danaco Pilota. Kasowanie WYŁĄCZNIE do kosza (egzekwuje backend). Izolacja
   pamięci wobec Harveya pozostaje nietknięta — panel operuje serwerowo w Hub.
   Endpointy /api/eadmin/pamiec*. Szczegóły: §7. */
(function () {
  'use strict';

  /* P1-13: wspolna kontrola odpowiedzi HTTP. 401 albo przekierowanie na /login
     daje komunikat o wygaslej sesji zamiast bledu parsera. Rozwiazywane przy
     kazdym wywolaniu, bo modul bywa ladowany przed eadmin.js. Szczegoly: §7. */
  function odpJSON(r) {
    var f = window.EA && window.EA.odpowiedzJSON;
    return f ? f(r) : r.json();
  }

  var API = {
    lista: '/api/eadmin/pamiec',
    plik: function (n) { return '/api/eadmin/pamiec?plik=' + encodeURIComponent(n); },
    zapis: '/api/eadmin/pamiec',
    kosz: '/api/eadmin/pamiec/kosz'
  };
  var el = function (id) { return document.getElementById(id); };
  /* Kanon wstawiania wartości: zrodlo/wartosci-html.js przez wspólny wynik
     budowy. Ta definicja zamieniała tylko `& < >`, więc cudzysłów w danych
     wychodził z atrybutu w cudzysłowie. Zapas na wypadek, gdyby część wspólna
     nie zdążyła się wykonać, zachowuje dawne zachowanie. */
  function esc(t) {
    if (typeof window.__danacoWTekscie === 'function') return window.__danacoWTekscie(t);
    return String(t == null ? '' : t)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  }
  // E1: most do wspólnego zestawu ikon (window.eaIkona z eadmin.js).
  function ik(nazwa, rozmiar) { return window.eaIkona ? window.eaIkona(nazwa, rozmiar) : ''; }

  var aktywnaNazwa = null;   // nazwa notatki w edytorze (null = nowa/nieustalona)

  function otworz() {
    var m = el('ea-pamiec-modal');
    if (m) m.classList.add('otwarty');
    wczytajListe();
  }
  function zamknij() {
    var m = el('ea-pamiec-modal');
    if (m) m.classList.remove('otwarty');
  }

  function pokazPusto() {
    aktywnaNazwa = null;
    if (el('ea-pamiec-panel')) el('ea-pamiec-panel').style.display = 'none';
    if (el('ea-pamiec-pusto')) el('ea-pamiec-pusto').style.display = '';
    zaznaczAktywna();
  }
  function pokazPanel() {
    if (el('ea-pamiec-pusto')) el('ea-pamiec-pusto').style.display = 'none';
    if (el('ea-pamiec-panel')) el('ea-pamiec-panel').style.display = 'flex';
  }
  function status(txt, klasa) {
    var s = el('ea-pamiec-status');
    if (!s) return;
    s.className = 'ea-pamiec-status' + (klasa ? ' ' + klasa : '');
    var pre = klasa === 'ok' ? ik('ptaszek', 12) + ' ' : klasa === 'blad' ? ik('krzyzyk', 12) + ' ' : '';
    s.innerHTML = pre + esc(txt || '');
  }

  function zaznaczAktywna() {
    var lista = el('ea-pamiec-lista');
    if (!lista) return;
    Array.prototype.forEach.call(lista.querySelectorAll('.ea-pamiec-poz'), function (b) {
      b.classList.toggle('aktywna', b.getAttribute('data-nazwa') === aktywnaNazwa);
    });
  }

  function renderujListe(pliki) {
    var lista = el('ea-pamiec-lista');
    if (!lista) return;
    lista.innerHTML = '';
    if (!pliki || !pliki.length) {
      lista.innerHTML = '<div class="ea-pamiec-lista-pusto">Brak notatek. Utwórz pierwszą przyciskiem „Nowa notatka”.</div>';
      return;
    }
    pliki.forEach(function (p) {
      var b = document.createElement('button');
      b.type = 'button';
      b.className = 'ea-pamiec-poz' + (p.nazwa === aktywnaNazwa ? ' aktywna' : '');
      b.setAttribute('data-nazwa', p.nazwa);
      b.innerHTML = '<div class="nz">' + esc(p.nazwa) + '</div>'
        + '<div class="mt">' + esc((p.mtime_iso || '').replace('T', ' ')) + ' · ' + rozmiar(p.bajty) + '</div>'
        + '<div class="zj">' + esc(p.zajawka || '') + '</div>';
      b.addEventListener('click', function () { wczytajPlik(p.nazwa); });
      lista.appendChild(b);
    });
  }

  function rozmiar(b) {
    if (b == null) return '';
    if (b < 1024) return b + ' B';
    return (b / 1024).toFixed(1) + ' kB';
  }

  function wczytajListe() {
    var lista = el('ea-pamiec-lista');
    if (lista) lista.innerHTML = '<div class="ea-pamiec-lista-pusto">Wczytywanie…</div>';
    fetch(API.lista, { cache: 'no-store' })
      .then(odpJSON)
      .then(function (d) {
        if (!d.ok) throw new Error(d.blad || 'błąd');
        renderujListe(d.pliki || []);
      })
      .catch(function (e) {
        if (lista) lista.innerHTML = '<div class="ea-pamiec-lista-pusto">Błąd: ' + esc(e.message || e) + '</div>';
      });
  }

  function wczytajPlik(nazwa) {
    status('Wczytywanie…');
    fetch(API.plik(nazwa), { cache: 'no-store' })
      .then(odpJSON)
      .then(function (d) {
        if (!d.ok) throw new Error(d.blad || 'błąd');
        aktywnaNazwa = d.nazwa;
        if (el('ea-pamiec-nazwa')) el('ea-pamiec-nazwa').value = d.nazwa;
        if (el('ea-pamiec-tekst')) el('ea-pamiec-tekst').value = d.tresc || '';
        if (el('ea-pamiec-meta')) el('ea-pamiec-meta').textContent =
          (d.mtime_iso || '').replace('T', ' ') + ' · ' + rozmiar(d.bajty);
        if (el('ea-pamiec-usun')) el('ea-pamiec-usun').style.display = '';
        pokazPanel();
        zaznaczAktywna();
        status('');
      })
      .catch(function (e) { status((e.message || e), 'blad'); });
  }

  function nowaNotatka() {
    aktywnaNazwa = null;
    if (el('ea-pamiec-nazwa')) el('ea-pamiec-nazwa').value = '';
    if (el('ea-pamiec-tekst')) el('ea-pamiec-tekst').value = '';
    if (el('ea-pamiec-meta')) el('ea-pamiec-meta').textContent = 'nowa notatka';
    if (el('ea-pamiec-usun')) el('ea-pamiec-usun').style.display = 'none';
    pokazPanel();
    zaznaczAktywna();
    status('');
    if (el('ea-pamiec-nazwa')) el('ea-pamiec-nazwa').focus();
  }

  function zapisz() {
    var nazwa = (el('ea-pamiec-nazwa') ? el('ea-pamiec-nazwa').value : '').trim();
    var tresc = el('ea-pamiec-tekst') ? el('ea-pamiec-tekst').value : '';
    if (!nazwa) { status('Podaj nazwę pliku (np. notatka.md).', 'blad'); return; }
    status('Zapisywanie…');
    fetch(API.zapis, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ nazwa: nazwa, tresc: tresc })
    }).then(odpJSON)
      .then(function (d) {
        if (!d.ok) throw new Error(d.blad || 'błąd zapisu');
        aktywnaNazwa = d.nazwa;
        if (el('ea-pamiec-nazwa')) el('ea-pamiec-nazwa').value = d.nazwa;
        if (el('ea-pamiec-meta')) el('ea-pamiec-meta').textContent =
          (d.mtime_iso || '').replace('T', ' ') + ' · ' + rozmiar(d.bajty);
        if (el('ea-pamiec-usun')) el('ea-pamiec-usun').style.display = '';
        status('Zapisano', 'ok');
        wczytajListe();
      })
      .catch(function (e) { status((e.message || e), 'blad'); });
  }

  function doKosza() {
    if (!aktywnaNazwa) { status('Najpierw zapisz notatkę.', 'blad'); return; }
    if (!window.confirm('Przenieść notatkę „' + aktywnaNazwa + '” do kosza?\n\n'
      + 'Plik trafi do pamiec-eadmin/_kosz (odwracalne — nie jest trwale kasowany).')) return;
    status('Przenoszenie do kosza…');
    fetch(API.kosz, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ nazwa: aktywnaNazwa })
    }).then(odpJSON)
      .then(function (d) {
        if (!d.ok) throw new Error(d.blad || 'błąd');
        pokazPusto();
        wczytajListe();
      })
      .catch(function (e) { status((e.message || e), 'blad'); });
  }

  function podepnij() {
    if (el('ea-otworz-pamiec')) el('ea-otworz-pamiec').addEventListener('click', otworz);
    if (el('ea-pamiec-zamknij')) el('ea-pamiec-zamknij').addEventListener('click', zamknij);
    if (el('ea-pamiec-odswiez')) el('ea-pamiec-odswiez').addEventListener('click', wczytajListe);
    if (el('ea-pamiec-nowy')) el('ea-pamiec-nowy').addEventListener('click', nowaNotatka);
    if (el('ea-pamiec-zapisz')) el('ea-pamiec-zapisz').addEventListener('click', zapisz);
    if (el('ea-pamiec-usun')) el('ea-pamiec-usun').addEventListener('click', doKosza);
    if (el('ea-pamiec-modal')) el('ea-pamiec-modal').addEventListener('click', function (e) {
      if (e.target === this) zamknij();
    });
    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape') {
        var m = el('ea-pamiec-modal');
        if (m && m.classList.contains('otwarty')) zamknij();
      }
    });
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', podepnij);
  } else {
    podepnij();
  }
})();
