// Copyright (c) 2026 Danaco Official | Danaco Holding Group Sp. z o.o. All rights reserved.
// Use is subject to license terms: see the LICENSE file or https://www.danaco-group.pl
// https://github.com/DanacoOfficial | support@danaco-group.pl
/* eadmin-sesje.js — E-2: panel historii sesji serwerowych (#ea-sesje-panel).
   Lista z prawdziwymi tytulami (ai-title), niezalezna od przegladarki/
   urzadzenia. Klikniecie wznawia sesje w nowej karcie (EADMIN_HOOK.wznowSesje)
   — kontynuacja dziala w pelni po stronie modelu przez --resume. Wymaga
   eadmin-most.js (window.EAMOST) zaladowanego wczesniej. */
(function () {
  'use strict';
  if (window.EASESJE) return;

  function el(id) { return document.getElementById(id); }
  function eskapuj(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }

  function wzglednyCzas(iso) {
    if (!iso) return '';
    var t = new Date(iso).getTime();
    if (isNaN(t)) return '';
    var roznica = Date.now() - t;
    var min = Math.floor(roznica / 60000);
    if (min < 1) return 'teraz';
    if (min < 60) return min + ' min temu';
    var godz = Math.floor(min / 60);
    if (godz < 24) return godz + ' godz. temu';
    var dni = Math.floor(godz / 24);
    if (dni < 30) return dni + ' dni temu';
    return new Date(iso).toLocaleDateString('pl-PL');
  }

  function skrocKatalog(cwd) {
    if (!cwd) return '';
    return cwd.replace(/^\/opt\/danaco\/?/, '/opt/danaco/').length > 34
      ? '…' + cwd.slice(-30) : cwd;
  }

  function wierszSesji(s) {
    var wiersz = document.createElement('button');
    wiersz.type = 'button';
    wiersz.className = 'ea-sesja-wiersz';
    wiersz.title = 'Wznów tę sesję w nowej karcie';

    var tytul = document.createElement('div');
    tytul.className = 'ea-sesja-tytul';
    tytul.textContent = s.tytul || '(bez tytułu)';

    var meta = document.createElement('div');
    meta.className = 'ea-sesja-meta';
    var czasSpan = document.createElement('span');
    czasSpan.textContent = wzglednyCzas(s.ostatnia_aktywnosc);
    var katSpan = document.createElement('code');
    katSpan.textContent = skrocKatalog(s.cwd);
    meta.appendChild(czasSpan);
    meta.appendChild(katSpan);

    wiersz.appendChild(tytul);
    wiersz.appendChild(meta);

    wiersz.addEventListener('click', function () {
      if (!window.EADMIN_HOOK || typeof window.EADMIN_HOOK.wznowSesje !== 'function') return;
      wiersz.disabled = true;
      window.EADMIN_HOOK.wznowSesje(s.session_id, s.cwd, s.tytul);
      if (window.EAMOST && window.EAMOST.panele) window.EAMOST.panele.przelaczSesje();
    });

    return wiersz;
  }

  function renderujListe(dane) {
    var lista = el('ea-sesje-lista');
    if (!lista) return;
    lista.innerHTML = '';
    if (!dane || !dane.ok) {
      lista.appendChild(pusty('Błąd wczytywania listy sesji.'));
      return;
    }
    var sesje = dane.sesje || [];
    if (!sesje.length) {
      lista.appendChild(pusty('Brak zapisanych sesji.'));
      return;
    }
    sesje.forEach(function (s) { lista.appendChild(wierszSesji(s)); });
  }

  function pusty(tekst) {
    var d = document.createElement('div');
    d.className = 'ea-rail-pusty';
    d.textContent = tekst;
    return d;
  }

  function wczytaj(q) {
    var lista = el('ea-sesje-lista');
    if (lista) lista.innerHTML = '';
    if (lista) lista.appendChild(pusty('Wczytywanie…'));
    window.EAMOST.listujSesje({ limit: 100, q: q || undefined })
      .then(renderujListe)
      .catch(function () { renderujListe({ ok: false }); });
  }

  function inicjalizuj() {
    wczytaj();
    // odswiez liste za kazdym razem, gdy panel sesji zostaje otwarty
    if (window.EAMOST && window.EAMOST.nasluchuj) {
      window.EAMOST.nasluchuj(function (d) {
        if (d && d.typ === 'bieg-koniec') wczytaj();
      });
    }
    var toggle = el('ea-toggle-sesje');
    if (toggle) toggle.addEventListener('click', function () {
      setTimeout(function () {
        var panel = el('ea-sesje-panel');
        if (panel && panel.classList.contains('otwarty')) wczytaj();
      }, 50);
    });
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', inicjalizuj);
  } else {
    inicjalizuj();
  }

  window.EASESJE = { wczytaj: wczytaj };
})();
