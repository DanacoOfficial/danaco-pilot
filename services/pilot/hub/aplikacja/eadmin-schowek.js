// Copyright (c) 2026 Danaco Official | Danaco Holding Group Sp. z o.o. All rights reserved.
// Use is subject to license terms: see the LICENSE file or https://www.danaco-group.pl
// https://github.com/DanacoOfficial | support@danaco-group.pl
/* eadmin-schowek.js — schowek przypiętych odpowiedzi modelu (localStorage).
   „Do schowka" z paska akcji dodaje wpis; podgląd, kopiuj, odepnij.
   API: window.EASCHOWEK.dodaj(tekst, meta) i .otworz(). Szczegóły: §12. */
(function () {
  'use strict';

  var KLUCZ = 'danaco_eadmin_schowek_v1';
  var el = function (id) { return document.getElementById(id); };
  function ik(nazwa, rozmiar) { return window.eaIkona ? window.eaIkona(nazwa, rozmiar) : ''; }

  function wczytaj() {
    try {
      var a = JSON.parse(localStorage.getItem(KLUCZ) || '[]');
      return Array.isArray(a) ? a : [];
    } catch (e) { return []; }
  }
  function zapisz(a) {
    try { localStorage.setItem(KLUCZ, JSON.stringify(a.slice(0, 200))); } catch (e) { /* pełny localStorage */ }
  }

  function dodaj(tekst, meta) {
    tekst = String(tekst || '').trim();
    if (!tekst) return;
    var a = wczytaj();
    a.unshift({
      id: 's' + Date.now().toString(36) + Math.random().toString(36).slice(2, 5),
      tekst: tekst,
      model: (meta && meta.model) || '',
      prompt: (meta && meta.prompt) || '',
      czas: new Date().toISOString()
    });
    zapisz(a);
    if (el('ea-schowek-modal') && el('ea-schowek-modal').classList.contains('otwarty')) renderuj();
    aktualizujLicznik();
  }

  function odepnij(id) {
    zapisz(wczytaj().filter(function (w) { return w.id !== id; }));
    renderuj();
    aktualizujLicznik();
  }
  function wyczysc() {
    if (!wczytaj().length) return;
    if (!window.confirm('Odpiąć wszystkie wpisy ze schowka?')) return;
    zapisz([]);
    renderuj();
    aktualizujLicznik();
  }

  function podglad(t) {
    t = String(t || '');
    return t.length > 600 ? t.slice(0, 600) + '…' : t;
  }

  function przyciskMini(nazwaIkony, etykieta, tytul, klasaExtra, fn) {
    var b = document.createElement('button');
    b.className = 'ea-schowek-mini' + (klasaExtra ? ' ' + klasaExtra : '');
    b.title = tytul;
    b.innerHTML = ik(nazwaIkony, 12) + '<span>' + etykieta + '</span>';
    b.addEventListener('click', fn);
    return b;
  }

  function renderuj() {
    var cel = el('ea-schowek-lista');
    if (!cel) return;
    var a = wczytaj();
    if (!a.length) {
      cel.innerHTML = '<div class="ea-schowek-pusto">Schowek jest pusty.<br>'
        + 'Pod odpowiedzią Danaco Pilota użyj „Do schowka”, aby przypiąć ją tutaj.</div>';
      return;
    }
    cel.innerHTML = '';
    a.forEach(function (w) {
      var poz = document.createElement('div');
      poz.className = 'ea-schowek-poz';

      var gora = document.createElement('div');
      gora.className = 'gora';
      var meta = document.createElement('span');
      meta.className = 'meta';
      meta.textContent = (w.model ? w.model + ' · ' : '')
        + String(w.czas || '').replace('T', ' ').slice(0, 16);
      var akcje = document.createElement('span');
      akcje.className = 'akcje';

      var bKop = przyciskMini('kopiuj', 'Kopiuj', 'Kopiuj do schowka systemowego', '', function () {
        if (navigator.clipboard && navigator.clipboard.writeText) {
          navigator.clipboard.writeText(w.tekst).then(function () {
            bKop.innerHTML = ik('ptaszek', 12) + '<span>Skopiowano</span>';
            setTimeout(function () { bKop.innerHTML = ik('kopiuj', 12) + '<span>Kopiuj</span>'; }, 1300);
          });
        }
      });
      var bOd = przyciskMini('krzyzyk', 'Odepnij', 'Odepnij ten wpis ze schowka', 'odepnij', function () {
        odepnij(w.id);
      });
      akcje.appendChild(bKop); akcje.appendChild(bOd);
      gora.appendChild(meta); gora.appendChild(akcje);

      var pod = document.createElement('div');
      pod.className = 'podglad';
      pod.textContent = podglad(w.tekst);

      poz.appendChild(gora); poz.appendChild(pod);
      cel.appendChild(poz);
    });
  }

  function otworz() {
    var m = el('ea-schowek-modal');
    if (m) m.classList.add('otwarty');
    renderuj();
  }
  function zamknij() {
    var m = el('ea-schowek-modal');
    if (m) m.classList.remove('otwarty');
  }

  function aktualizujLicznik() {
    var b = el('ea-otworz-schowek');
    if (!b) return;
    var n = wczytaj().length;
    var lic = b.querySelector('.ea-schowek-licznik');
    if (n > 0) {
      if (!lic) { lic = document.createElement('span'); lic.className = 'ea-schowek-licznik'; b.appendChild(lic); }
      lic.textContent = n;
    } else if (lic) {
      lic.remove();
    }
    b.title = 'Schowek — przypięte odpowiedzi' + (n ? ' (' + n + ')' : '');
  }

  function podepnij() {
    if (el('ea-otworz-schowek')) el('ea-otworz-schowek').addEventListener('click', otworz);
    if (el('ea-schowek-zamknij')) el('ea-schowek-zamknij').addEventListener('click', zamknij);
    if (el('ea-schowek-czysc')) el('ea-schowek-czysc').addEventListener('click', wyczysc);
    if (el('ea-schowek-modal')) el('ea-schowek-modal').addEventListener('click', function (e) {
      if (e.target === this) zamknij();
    });
    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape') {
        var m = el('ea-schowek-modal');
        if (m && m.classList.contains('otwarty')) zamknij();
      }
    });
    aktualizujLicznik();
  }

  window.EASCHOWEK = { dodaj: dodaj, otworz: otworz };

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', podepnij);
  } else {
    podepnij();
  }
})();
