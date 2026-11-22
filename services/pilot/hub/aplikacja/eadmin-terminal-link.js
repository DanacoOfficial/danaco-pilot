// Copyright (c) 2026 Danaco Official | Danaco Holding Group Sp. z o.o. All rights reserved.
// Use is subject to license terms: see the LICENSE file or https://www.danaco-group.pl
// https://github.com/DanacoOfficial | support@danaco-group.pl
/* eadmin-terminal-link.js — terminal PTY jako nakladka w oknie Huba (zakladka
   railu oraz menu kompozytora). P2-44: dawne window.open('/terminal') wynosilo
   Wlasciciela poza okno Huba. Przycisk „Otworz w nowym oknie" zostawia stara
   sciezke na wypadek odmowy osadzenia w ramce. Szczegoly: §2. */
(function () {
  'use strict';
  if (window.EATERMLINK) return;

  var nakladka = null;

  function zamknij() {
    if (nakladka) { nakladka.remove(); nakladka = null; }
    document.removeEventListener('keydown', naEscape);
  }
  function naEscape(e) { if (e.key === 'Escape') zamknij(); }

  function wNowymOknie() {
    window.open('/terminal', 'danaco-terminal',
                'width=1100,height=700,menubar=no,toolbar=no');
  }

  function otworz() {
    if (nakladka) return;
    nakladka = document.createElement('div');
    nakladka.id = 'ea-terminal-nakladka';
    // KROK 3 PILOT: --dn-tlo JEST zdefiniowany w tym dokumencie i wskazuje barwe
    // jasna, wiec ciemna wartosc zapasowa nigdy nie wchodzila i nakladka wychodzila
    // jasna. Stad jawny --dp-atrament. Szczegoly: §2.
    nakladka.style.cssText = 'position:fixed;inset:0;z-index:var(--dp-z-modal,900);'
      + 'display:flex;flex-direction:column;background:var(--dp-atrament)';

    var pasek = document.createElement('div');
    pasek.style.cssText = 'display:flex;align-items:center;gap:10px;flex-shrink:0;'
    // Napis szedl na blade zloto na jasnej powierzchni (ok. 1,3:1). Teraz atrament
    // i para pomiarowa do niego (11,88:1). Szczegoly: §2.
      + 'padding:7px 12px;background:var(--dp-atrament);color:var(--dp-atrament-tekst);'
      // Pasek i ramka stoja na tej samej plamie, wiec rozdziela je obrys.
      + 'border-bottom:1px solid var(--dp-atrament-obrys);'
      // KROK 2 PILOT: rozmiar polowkowy 12,5 px renderuje sie zaleznie od gestosci
      // ekranu, stad stopien --dp-fs-xs. Szczegoly: §2.
      + 'font:var(--dp-waga-mocna) var(--dp-fs-xs)/var(--dp-lh-naglowka) var(--ff)';
    var tytul = document.createElement('span');
    tytul.textContent = 'Terminal — powłoka systemowa danaco-system';
    tytul.style.flex = '1';
    pasek.appendChild(tytul);

    function przyciskPaska(tekst, tytulPelny, fn) {
      var b = document.createElement('button');
      b.type = 'button';
      b.textContent = tekst;
      b.title = tytulPelny;
      b.setAttribute('aria-label', tytulPelny);
      // Obrys przycisku był mieszanką rgba(232,220,192,.35) — dawne blade złoto
      // przy 35% krycia. Na powierzchni atramentowej obrys ma własny żeton.
      // Najechanie: przycisk nie miał go wcale (ani jednego stanu poza
      // spoczynkiem), a to dwie jedyne kontrolki tej nakładki.
      b.style.cssText = 'background:none;border:1px solid var(--dp-atrament-obrys);color:inherit;'
        + 'font-size:var(--dp-fs-xs);line-height:1;cursor:pointer;padding:5px 11px;border-radius:var(--dp-r-mikro);'
        + 'transition:background-color .15s var(--ease,ease),border-color .15s var(--ease,ease)';
      b.addEventListener('mouseenter', function () {
        b.style.background = 'var(--dp-atrament-obrys)';
        b.style.borderColor = 'var(--dp-atrament-akcent)';
      });
      b.addEventListener('mouseleave', function () {
        b.style.background = 'none';
        b.style.borderColor = 'var(--dp-atrament-obrys)';
      });
      b.addEventListener('click', fn);
      pasek.appendChild(b);
      return b;
    }
    przyciskPaska('Otwórz w nowym oknie',
      'Otwórz terminal w osobnym oknie przeglądarki', function () { wNowymOknie(); zamknij(); });
    przyciskPaska('Zamknij', 'Zamknij terminal (Escape)', zamknij);

    var ramka = document.createElement('iframe');
    ramka.src = '/terminal';
    ramka.title = 'Terminal danaco-system';
    ramka.style.cssText = 'flex:1;border:0;width:100%;background:var(--dp-atrament)';

    nakladka.appendChild(pasek);
    nakladka.appendChild(ramka);
    document.body.appendChild(nakladka);
    document.addEventListener('keydown', naEscape);
    try { ramka.focus(); } catch(_){ window.__danacoUsterka && window.__danacoUsterka(_, 'eadmin-terminal-link.js:85'); }
  }

  function podepnij() {
    var tab = document.getElementById('ea-rail-tab-terminal');
    if (!tab || tab.dataset.podpiete) return;
    tab.dataset.podpiete = '1';
    tab.addEventListener('click', function (e) {
      e.preventDefault();
      e.stopPropagation();
      otworz();
    });
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', podepnij);
  } else {
    podepnij();
  }

  window.EATERMLINK = { podepnij: podepnij, otworz: otworz, zamknij: zamknij };
})();
