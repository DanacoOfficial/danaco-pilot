// Copyright (c) 2026 Danaco Official | Danaco Holding Group Sp. z o.o. All rights reserved.
// Use is subject to license terms: see the LICENSE file or https://www.danaco-group.pl
// https://github.com/DanacoOfficial | support@danaco-group.pl
/* eadmin-skille.js — wgrywanie skilli (ZIP z SKILL.md) do katalogu
   przejściowego. Skille tu wgrane NIE są aktywne w żadnym agencie — aktywacja
   to osobna, świadoma decyzja. Backend waliduje strukturę i chroni przed
   zip-slip. Endpointy /api/eadmin/skille*. Szczegóły: §9. */
(function () {
  'use strict';

  /* P1-13: wspolna kontrola odpowiedzi HTTP. 401 albo przekierowanie na /login
     daje komunikat o wygaslej sesji zamiast bledu parsera. Rozwiazywane przy
     kazdym wywolaniu, bo modul bywa ladowany przed eadmin.js. Szczegoly: §9. */
  function odpJSON(r) {
    var f = window.EA && window.EA.odpowiedzJSON;
    return f ? f(r) : r.json();
  }

  var API = {
    lista: '/api/eadmin/skille',
    upload: '/api/eadmin/skille',
    usun: '/api/eadmin/skille/usun'
  };
  var LIMIT_ZIP = 20 * 1024 * 1024;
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

  function otworz() { var m = el('ea-skille-modal'); if (m) m.classList.add('otwarty'); wczytajListe(); }
  function zamknij() { var m = el('ea-skille-modal'); if (m) m.classList.remove('otwarty'); }

  function status(txt, klasa) {
    var s = el('ea-skille-status');
    if (!s) return;
    s.className = 'ea-skille-status' + (klasa ? ' ' + klasa : '');
    s.textContent = txt || '';
  }

  function rozmiar(b) {
    if (b == null) return '';
    if (b < 1024) return b + ' B';
    if (b < 1024 * 1024) return (b / 1024).toFixed(1) + ' kB';
    return (b / 1024 / 1024).toFixed(1) + ' MB';
  }

  function renderujListe(skille) {
    var lista = el('ea-skille-lista');
    if (!lista) return;
    lista.innerHTML = '';
    if (!skille || !skille.length) {
      lista.innerHTML = '<div class="ea-skille-lista-pusto">Brak wgranych skilli. Użyj „Wgraj skill (.zip)”.</div>';
      return;
    }
    skille.forEach(function (s) {
      var poz = document.createElement('div');
      poz.className = 'ea-skille-poz';
      var znak = s.ma_skill_md
        ? '<span class="znak ok">SKILL.md ✓</span>'
        : '<span class="znak brak">brak SKILL.md</span>';
      poz.innerHTML =
        '<div><div class="nz">' + esc(s.nazwa) + '</div>'
        + '<div class="mt">' + esc((s.mtime_iso || '').replace('T', ' ')) + ' · '
        + esc(String(s.plikow || 0)) + ' plik(ów) · ' + rozmiar(s.bajty) + '</div></div>'
        + '<span class="prawa">' + znak
        + '<button class="ea-btn ghost ea-pamiec-usun" data-nazwa="' + esc(s.nazwa) + '">Usuń</button>'
        + '</span>';
      var btn = poz.querySelector('button');
      if (btn) btn.addEventListener('click', function () { usun(s.nazwa); });
      lista.appendChild(poz);
    });
  }

  function wczytajListe() {
    var lista = el('ea-skille-lista');
    if (lista) lista.innerHTML = '<div class="ea-skille-lista-pusto">Wczytywanie…</div>';
    fetch(API.lista, { cache: 'no-store' })
      .then(odpJSON)
      .then(function (d) {
        if (!d.ok) throw new Error(d.blad || 'błąd');
        renderujListe(d.skille || []);
      })
      .catch(function (e) {
        if (lista) lista.innerHTML = '<div class="ea-skille-lista-pusto">Błąd: ' + esc(e.message || e) + '</div>';
      });
  }

  function sanityzujNazwe(fname) {
    var baza = String(fname || '').replace(/\\/g, '/').split('/').pop();
    baza = baza.replace(/\.zip$/i, '');
    baza = baza.replace(/[^A-Za-z0-9_-]+/g, '-').replace(/^-+|-+$/g, '');
    return baza.slice(0, 64);
  }

  function wybierzPlik() {
    var inp = el('ea-skille-plik');
    if (inp) { inp.value = ''; inp.click(); }
  }

  function obsluzWybor(ev) {
    var f = ev.target.files && ev.target.files[0];
    if (!f) return;
    if (f.size > LIMIT_ZIP) { status('Archiwum przekracza limit 20 MB.', 'blad'); return; }
    var nazwa = sanityzujNazwe(f.name);
    if (!nazwa) { status('Nie udało się ustalić poprawnej nazwy skilla z pliku.', 'blad'); return; }
    var wpisana = window.prompt('Nazwa skilla (katalog docelowy). Dozwolone: [A-Za-z0-9_-].', nazwa);
    if (wpisana == null) return;
    nazwa = sanityzujNazwe(wpisana);
    if (!nazwa) { status('Niepoprawna nazwa skilla.', 'blad'); return; }
    status('Wczytywanie archiwum…');
    var czyt = new FileReader();
    czyt.onerror = function () { status('Błąd odczytu pliku.', 'blad'); };
    czyt.onload = function () {
      var b64 = String(czyt.result || '');
      var przec = b64.indexOf(',');
      if (przec >= 0) b64 = b64.slice(przec + 1);
      status('Wysyłanie i walidacja…');
      fetch(API.upload, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ nazwa: nazwa, content_base64: b64 })
      }).then(odpJSON)
        .then(function (d) {
          if (!d.ok) throw new Error(d.blad || 'błąd uploadu');
          status('Wgrano skill „' + d.nazwa + '” do katalogu przejściowego (nieaktywny).', 'ok');
          wczytajListe();
        })
        .catch(function (e) { status((e.message || e), 'blad'); });
    };
    czyt.readAsDataURL(f);
  }

  function usun(nazwa) {
    if (!window.confirm('Przenieść skill „' + nazwa + '” do kosza?\n\n'
      + 'Katalog trafi do eadmin-skille/_kosz (odwracalne — nie jest trwale kasowany).')) return;
    status('Przenoszenie do kosza…');
    fetch(API.usun, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ nazwa: nazwa })
    }).then(odpJSON)
      .then(function (d) {
        if (!d.ok) throw new Error(d.blad || 'błąd');
        status('Przeniesiono „' + d.nazwa + '” do kosza.', 'ok');
        wczytajListe();
      })
      .catch(function (e) { status((e.message || e), 'blad'); });
  }

  function podepnij() {
    if (el('ea-otworz-skille')) el('ea-otworz-skille').addEventListener('click', otworz);
    if (el('ea-skille-zamknij')) el('ea-skille-zamknij').addEventListener('click', zamknij);
    if (el('ea-skille-odswiez')) el('ea-skille-odswiez').addEventListener('click', wczytajListe);
    if (el('ea-skille-wgraj')) el('ea-skille-wgraj').addEventListener('click', wybierzPlik);
    if (el('ea-skille-plik')) el('ea-skille-plik').addEventListener('change', obsluzWybor);
    if (el('ea-skille-modal')) el('ea-skille-modal').addEventListener('click', function (e) {
      if (e.target === this) zamknij();
    });
    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape') {
        var m = el('ea-skille-modal');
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
