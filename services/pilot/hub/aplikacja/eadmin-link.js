// Copyright (c) 2026 Danaco Official | Danaco Holding Group Sp. z o.o. All rights reserved.
// Use is subject to license terms: see the LICENSE file or https://www.danaco-group.pl
// https://github.com/DanacoOfficial | support@danaco-group.pl
/* Danaco Pilot Danaco Group — pozycja menu w Danaco Hub. Jedyna
   ingerencja w Hub: skrypt dodaje w sekcji „Narzędzia" pozycję otwierającą
   /eadmin jako nakładkę wewnątrz okna Huba (16-decyzje-moduly-js.md §12). */
(function () {
  'use strict';

  // P3-21: szerokość sidebara Huba NIE jest już zaszyta w JS. Mierzymy realny
  // element `.sidebar` i podajemy wynik zmienną --eao-sidebar; 288px zostaje
  // wyłącznie jako awaryjna wartość zapasowa na wypadek braku elementu.
  var SIDEBAR_ZAPAS = '288px';

  function zmierzSidebar() {
    try {
      var sb = document.querySelector('.sidebar');
      if (!sb) return;
      var w = sb.getBoundingClientRect().width;
      if (w > 0) document.documentElement.style.setProperty('--eao-sidebar', Math.round(w) + 'px');
    } catch(e){ window.__danacoUsterka && window.__danacoUsterka(e, 'eadmin-link.js:18'); }
  }

  function wstawStyl() {
    if (document.getElementById('eao-styl')) return;
    var st = document.createElement('style');
    st.id = 'eao-styl';
    st.textContent =
      // P1-25 / P3-22 / domkniecie motywu 01.09: tlo nakladki idzie lancuchem
      // zetonow --dp-tlo → --dn-tlo → Canvas, nie golym #fff, a reguly
      // usunietego paska tytulu nie wracaja. Kolejnosc zetonow i powod (skrypt
      // zyje w dokumencie HUBA, nie modulu): 16-decyzje-moduly-js.md §13.
      
      
      
      
      
      
      
      
      
      
      
      
      
      
      
      
      
      
      
      
      
      
      '#eadmin-overlay{position:fixed;top:0;left:var(--eao-sidebar,' + SIDEBAR_ZAPAS + ');right:0;bottom:0;' +
      'z-index:var(--dp-warstwa-powiadomienie);background:var(--dp-tlo,var(--dn-tlo,Canvas));display:none;flex-direction:column}' +
      '#eadmin-overlay.eao-widoczny{display:flex}' +
      '#eadmin-overlay-frame{flex:1;border:0;width:100%;background:var(--dp-tlo,var(--dn-tlo,Canvas))}' +
      '@media(max-width:860px){#eadmin-overlay{left:0}}';
    document.head.appendChild(st);
  }

  function otworzOverlay() {
    wstawStyl();
    zmierzSidebar();
    var ov = document.getElementById('eadmin-overlay');
    if (!ov) {
      ov = document.createElement('div');
      ov.id = 'eadmin-overlay';
      // czarny pasek tytułu USUNIĘTY (decyzja Operatora 30.08) — zamykanie:
      // Esc albo kliknięcie innej pozycji menu Huba; ramka na pełną wysokość.
      var ramka = document.createElement('iframe');
      ramka.id = 'eadmin-overlay-frame';
      ramka.src = '/eadmin';
      ramka.title = 'Danaco Pilot';
      ov.appendChild(ramka);
      document.body.appendChild(ov);
      document.addEventListener('keydown', function (e) {
        if (e.key === 'Escape') zamknijOverlay();
      });
      // Kliknięcie innej pozycji nawigacji Huba zamyka nakładkę.
      document.addEventListener('click', function (e) {
        if (!ov.classList.contains('eao-widoczny')) return;
        var nav = e.target.closest && e.target.closest('.sb-nav');
        if (nav && !e.target.closest('#sb-link-eadmin')) zamknijOverlay();
      }, true);
    }
    ov.classList.add('eao-widoczny');
  }

  function zamknijOverlay() {
    var ov = document.getElementById('eadmin-overlay');
    if (ov) ov.classList.remove('eao-widoczny');
  }

  // P1-22: Escape wcisniety WEWNATRZ ramki nie dociera do tego dokumentu —
  // zdarzenia klawiatury nie przechodza przez granice iframe, wiec modul
  // wysyla jawny komunikat. Warunek origin obowiazkowy (§14).
  
  
  
  window.addEventListener('message', function (e) {
    if (e.origin !== location.origin) return;
    if (!e.data || e.data.typ !== 'eadmin:zamknij-nakladke') return;
    zamknijOverlay();
  });

  function wstaw() {
    if (document.getElementById('sb-link-eadmin')) return true;
    var cel = document.querySelector('.sb-sec[data-sec="narzedzia"] .sb-sec-body')
           || document.querySelector('.sb-nav');
    if (!cel) return false;
    var przycisk = document.createElement('button');
    przycisk.type = 'button';
    przycisk.className = 'sb-link';
    przycisk.id = 'sb-link-eadmin';
    przycisk.title = 'Danaco Pilot · Danaco Group — pełna aplikacja wewnątrz Huba';
    przycisk.innerHTML = '<span class="ic"><svg viewBox="0 0 24 24">'
      + '<rect x="2" y="3" width="20" height="14" rx="2"/>'
      + '<line x1="8" y1="21" x2="16" y2="21"/><line x1="12" y1="17" x2="12" y2="21"/>'
      + '<polyline points="6 8 9 11 6 14"/><line x1="11" y1="14" x2="15" y2="14"/></svg></span>'
      + '<span>Danaco Pilot</span>';
    przycisk.addEventListener('click', otworzOverlay);
    cel.appendChild(przycisk);
    return true;
  }

  // Przycisk w menu jest teraz wpisany STATYCZNIE w DanacoHub.redesign.html
  // (id=sb-link-eadmin, onclick woła __eadminOtworz) — maluje się razem z
  // resztą menu. Ten moduł wystawia otwieranie nakładki + fallback wstaw().
  window.__eadminOtworz = otworzOverlay;

  // Sidebar Huba budowany jest dynamicznie — zamiast czekać sztywne 1,5 s,
  // obserwujemy DOM i wstawiamy pozycję w chwili pojawienia się menu.
  function wstawGdyGotowe() {
    if (wstaw()) return;
    var obs = new MutationObserver(function () {
      if (wstaw()) obs.disconnect();
    });
    obs.observe(document.documentElement, { childList: true, subtree: true });
    setTimeout(function () { obs.disconnect(); wstaw(); }, 8000); // bezpiecznik
  }
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', wstawGdyGotowe);
  } else {
    wstawGdyGotowe();
  }
})();
