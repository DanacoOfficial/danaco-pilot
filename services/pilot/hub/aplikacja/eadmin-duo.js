// Copyright (c) 2026 Danaco Official | Danaco Holding Group Sp. z o.o. All rights reserved.
// Use is subject to license terms: see the LICENSE file or https://www.danaco-group.pl
// https://github.com/DanacoOfficial | support@danaco-group.pl
/* eadmin-duo.js — PODWÓJNY CZAT: drugi blok rozmowy obok głównego.
 * Lewa kolumna to karta aktywna, prawa — wybrana druga karta z WŁASNYM
 * kompozytorem budowanym przez eadmin-kompozytor.js dla karty B.
 * Przełącznik adresata został jako opcja panelu głównego („wyślij do obu").
 * Zakres i API window.EADuo: 16-decyzje-moduly-js.md §15.
 */
(function () {
  'use strict';
  function el(id) { return document.getElementById(id); }
  function HOOK() { return window.EADMIN_HOOK || null; }

  var panel = null;
  var kartaBId = null;
  /* Adresat wysyłki Z POLA PANELU GŁÓWNEGO. Domyślnie 'glowny' — od kiedy
     prawy panel ma własne pole, kierowanie wiadomości do obu czatów jest
     świadomym wyborem Operatora, a nie jedyną drogą do drugiej karty.
     Wartości: 'glowny' | 'oba' | 'drugi'. */
  var adresat = 'glowny';
  var zegarRysowania = null;
  var kartaBZnikla = false;      // P2-43: karta B zamknieta, panel czeka na decyzje Operatora
  var kompozytorB = null;        // uchwyt drugiego kompozytora (EAKompozytor.osadz)
  var poprzedniaAktywna = null;  // karta lewego panelu sprzed ostatniego przełączenia
  var KL_STAN = 'ea-duo';        // trwałość panelu między odświeżeniami strony

  function zapiszStan() {
    try {
      if (panel && kartaBId) {
        localStorage.setItem(KL_STAN, JSON.stringify({ karta: kartaBId, adresat: adresat }));
      } else {
        localStorage.removeItem(KL_STAN);
      }
    } catch (e) { /* pamięć strony niedostępna — panel po prostu się nie odtworzy */ }
  }

  var MODELE = [
    ['', 'domyślny'], ['fable', 'Fable 5'], ['claude-opus-5', 'Opus 5'],
    ['opus', 'Opus 4.8'], ['sonnet', 'Sonnet 5'], ['haiku', 'Haiku 4.5']
  ];

  var css = document.createElement('style');
  css.textContent =
    /* Panel dostał własny kompozytor, więc rząd chipów potrzebuje odrobinę
       więcej szerokości niż sam transkrypt — stąd 44% / min. 380px zamiast
       40% / 340px. `.duo-tresc` ma `overflow:auto`, czyli jest kontenerem
       przewijania: jej automatyczne minimum wysokości wynosi 0 i to ona się
       kurczy, robiąc miejsce kompozytorowi (ten ma `flex-shrink:0`). */
    '#ea-duo-panel{width:44%;min-width:380px;flex-shrink:0;display:flex;flex-direction:column;' +
    ' border-left:2px solid rgba(181,161,124,.45);background:var(--surface,#fafafa)}' +
    '#ea-duo-panel .duo-naglowek{display:flex;align-items:center;gap:8px;padding:8px 12px;' +
    ' border-bottom:1px solid var(--border-subtle,#EDEDEB);font-size:var(--dp-fs-xs)}' +
    '#ea-duo-panel .duo-naglowek b{font-size:var(--dp-fs-xs);overflow:hidden;text-overflow:ellipsis;white-space:nowrap}' +
    '#ea-duo-panel .duo-naglowek select{font-size:var(--dp-fs-2xs);padding:3px 6px;border-radius:var(--dp-r-mikro);' +
    ' border:1px solid var(--border,#E8E6E2);background:transparent;color:inherit}' +
    '#ea-duo-panel .duo-naglowek button{border:none;background:none;cursor:pointer;color:var(--text-3,#6E6E7A);font-size:var(--dp-fs-sm)}' +
    '#ea-duo-panel .duo-tresc{flex:1;min-height:0;overflow:auto;padding:12px 14px}' +
    // gniazdo drugiego kompozytora — nie wolno mu się kurczyć razem z treścią
    '#ea-duo-panel .duo-kompozytor{flex-shrink:0}' +
    '#ea-duo-panel .duo-stopka{padding:5px 12px;border-top:1px solid var(--border-subtle,#EDEDEB);' +
    ' font-size:var(--dp-fs-2xs);color:var(--text-4,#9A9AA2)}' +
    '.duo-wpis-op{margin:10px 0 4px auto;max-width:88%;background:var(--gold-ghost,#F7F5F0);' +
    ' border-radius:var(--dp-r-karta) var(--dp-r-karta) var(--dp-r-mikro) var(--dp-r-karta);padding:7px 11px;font-size:var(--dp-fs-xs);white-space:pre-wrap;width:fit-content}' +
    '.duo-wpis-model{margin:4px 0 10px;font-size:var(--dp-fs-xs);line-height:var(--dp-lh-bazowa)}' +
    '.duo-wpis-model .naglowek{font-size:var(--dp-fs-2xs);letter-spacing:.06em;text-transform:uppercase;' +
    ' color:var(--gold-dark,#8A7A58);margin-bottom:3px}' +
    '.duo-wpis-model .stopka{font-size:var(--dp-fs-2xs);color:var(--text-4,#9A9AA2);margin-top:3px}' +
    '.duo-wpis-info{font-size:var(--dp-fs-2xs);color:var(--text-4,#9A9AA2);text-align:center;margin:6px 0}' +
    '.duo-pisze{display:inline-block;color:var(--gold-dark,#8A7A58);font-size:var(--dp-fs-2xs);animation:duoPuls 1.1s infinite}' +
    '@keyframes duoPuls{0%,100%{opacity:1}50%{opacity:.35}}' +
    /* Klasa `ea-tab-zadokowany` zostaje na <body> po schowaniu Tablic i trzyma
       odsunięcie prawej krawędzi — bez tego kompozytor ma 190 px. Swoistość
       podniesiona, bo arkusze skryptów wygrywają kolejnością. */
    'body.ea-duo-otwarty.ea-tab-zadokowany main.ea-glowna{padding-right:0}' +
    'body.ea-duo-otwarty main.ea-glowna{padding-right:0}' +
    /* Poniżej 900 px panele nie mieszczą się obok siebie: panel o min. 380 px
       zachodził na kolumnę główną. Reguły zamknięte w `body.ea-duo-otwarty`. */
    '@media(max-width:900px){' +
    ' body.ea-duo-otwarty .ea-body{position:relative}' +
    /* Kierunku `.ea-body` nie obracamy — ma inne dzieci, które po obrocie
       zabierały całą wysokość. Panel kładzie się warstwą na dolnej połowie. */
    ' body.ea-duo-otwarty main.ea-glowna{max-height:48%}' +
    ' body.ea-duo-otwarty #ea-duo-panel{position:absolute;left:0;right:0;bottom:0;' +
    '  height:52%;width:auto;min-width:0;border-left:none;' +
    '  border-top:2px solid rgba(181,161,124,.45);z-index:var(--dp-z-dymek,400)}}';
  document.head.appendChild(css);

  function aktywny() { return !!panel; }

  function kartaB() {
    var h = HOOK();
    if (!h || !kartaBId) return null;
    var w = null;
    h.listaRozmow().forEach(function (x) { if (x.id === kartaBId) w = x; });
    return w;
  }

  var tabliceSchowane = false;
  function zamknij() {
    // Kompozytor B ma własne nasłuchy i zegar — musi je zdjąć SAM, i to zanim
    // panel zniknie z DOM. Samo `panel.remove()` zostawiłoby żywy interwał
    // odpytujący kartę, której panel już nie widać.
    if (kompozytorB && kompozytorB.zniszcz) { try { kompozytorB.zniszcz(); } catch(e){ window.__danacoUsterka && window.__danacoUsterka(e, 'eadmin-duo.js:101'); } }
    kompozytorB = null;
    if (panel) { panel.remove(); panel = null; }
    document.body.classList.remove('ea-duo-otwarty');
    kartaBId = null;
    kartaBZnikla = false;
    adresat = 'glowny';            // wyjście z Duo wraca do zwykłej wysyłki
    clearInterval(zegarRysowania);
    document.removeEventListener('ea:wpisy-zmienione', zaplanujRysowanie);
    if (tabliceSchowane) {
      var tb = el('ea-tablice-panel');
      if (tb) tb.style.display = '';
      tabliceSchowane = false;
    }
    zapiszStan();
    // chip adresata w pasku głównym ma zniknąć razem z panelem
    if (window.EAKompozytor && window.EAKompozytor.odswiezGlowny) {
      window.EAKompozytor.odswiezGlowny();
    }
  }

  var rysowanieZaplanowane = false;
  function zaplanujRysowanie() {
    if (rysowanieZaplanowane) return;
    rysowanieZaplanowane = true;
    setTimeout(function () { rysowanieZaplanowane = false; rysuj(); }, 350);
  }

  function rysuj() {
    if (!panel) return;
    var h = HOOK();
    /* Operator może przełączyć się na kartę, którą pokazuje prawy panel. Dwa
       razy ta sama rozmowa to dwa pola i dwa wskaźniki biegu nad jednym stanem,
       więc panele zamieniają się miejscami zamiast się dublować. */
    var akt = h && h.aktywnaId ? h.aktywnaId() : null;
    if (akt && akt === kartaBId) {
      if (poprzedniaAktywna && poprzedniaAktywna !== akt) {
        // `otworzPanel` przechodzi przez `zamknij`, a to zeruje adresata —
        // przy zamianie miejscami ustawienie Operatora ma zostać.
        var adresatPrzed = adresat;
        otworzPanel(poprzedniaAktywna);
        adresat = adresatPrzed;
        zapiszStan();
        if (window.EAKompozytor && window.EAKompozytor.odswiezGlowny) {
          window.EAKompozytor.odswiezGlowny();
        }
      } else { zamknij(); }
      return;
    }
    if (akt) poprzedniaAktywna = akt;
    var k = kartaB();
    var tresc = panel.querySelector('.duo-tresc');
    var naglowekB = panel.querySelector('.duo-naglowek b');
    if (!k) {
      // P2-43: dawniej `zamknij()` — panel znikal bez slowa i Operator nie wiedzial,
      // czy to awaria, czy skutek zamkniecia drugiej karty. Teraz zostaje wpis
      // informacyjny, a zamkniecie panelu jest decyzja Operatora.
      if (kartaBZnikla) return;
      kartaBZnikla = true;
      if (zegarRysowania) { clearInterval(zegarRysowania); zegarRysowania = null; }
      naglowekB.textContent = 'Druga rozmowa — zamknięta';
      tresc.innerHTML = '';
      var inf = document.createElement('div');
      inf.className = 'duo-wpis-info';
      inf.style.padding = '18px 10px';
      inf.style.lineHeight = '1.6';
      inf.textContent = 'Druga karta została zamknięta — podwójny czat nie ma już drugiego '
        + 'rozmówcy. Zamknij ten panel przyciskiem zamknięcia w nagłówku albo wybierz inną kartę '
        + 'w menu ⋯ → „Podwójny czat”.';
      tresc.appendChild(inf);
      return;
    }
    naglowekB.textContent = k.tytul || 'Druga rozmowa';
    var przyDole = tresc.scrollHeight - tresc.scrollTop - tresc.clientHeight < 60;
    tresc.innerHTML = '';
    if (!(k.wpisy || []).length) {
      var pusty = document.createElement('div');
      pusty.style.cssText = 'display:flex;flex-direction:column;align-items:center;'
        + 'justify-content:center;height:100%;gap:8px;color:var(--text-3,#6E6E7A);'
        + 'text-align:center;padding:0 24px';
      pusty.innerHTML = '<div style="font-size:var(--dp-fs-xl);color:var(--gold,#B5A17C)">⇄</div>'
        + '<b style="font-size:var(--dp-fs-base);color:var(--text-2,#4A4A56)">Drugi czat gotowy</b>'
        + '<div style="font-size:var(--dp-fs-sm);line-height:var(--dp-lh-luzna)">Pisz w polu POD TYM panelem — '
        + 'to jego własne pole i własne ustawienia (katalog, uprawnienia, model, '
        + 'wysiłek, skille, środowiska). Żeby zadać to samo pytanie obu modelom naraz, ustaw '
        + 'w pasku lewego czatu adresata na „Do obu czatów”.</div>';
      tresc.appendChild(pusty);
      return;
    }
    (k.wpisy || []).forEach(function (wpis) {
      if (wpis.rola === 'operator') {
        var o = document.createElement('div');
        o.className = 'duo-wpis-op';
        o.textContent = wpis.tekst;
        tresc.appendChild(o);
      } else if (wpis.rola === 'info') {
        var i2 = document.createElement('div');
        i2.className = 'duo-wpis-info';
        i2.textContent = wpis.tekst;
        tresc.appendChild(i2);
      } else if (wpis.rola === 'model') {
        var m = document.createElement('div');
        m.className = 'duo-wpis-model';
        var ng = document.createElement('div');
        ng.className = 'naglowek';
        ng.textContent = (wpis.model || 'model');
        m.appendChild(ng);
        var cialo = document.createElement('div');
        if (h && h.renderujTresc) h.renderujTresc(cialo, wpis.tekst || '');
        else cialo.textContent = wpis.tekst || '';
        m.appendChild(cialo);
        if (wpis.stopka) {
          var st = document.createElement('div');
          st.className = 'stopka';
          st.innerHTML = wpis.stopka;
          m.appendChild(st);
        }
        tresc.appendChild(m);
      }
    });
    if (h && h.maBieg && h.maBieg(k.id)) {
      var p = document.createElement('div');
      p.innerHTML = '<span class="duo-pisze">● model pracuje…</span>';
      tresc.appendChild(p);
    }
    if (przyDole) tresc.scrollTop = tresc.scrollHeight;
  }

  function otworzPanel(idB) {
    zamknij();
    kartaBId = idB;
    var glowna = document.querySelector('main.ea-glowna');
    if (!glowna || !glowna.parentNode) return;

    panel = document.createElement('aside');
    panel.id = 'ea-duo-panel';
    var naglowek = document.createElement('div');
    naglowek.className = 'duo-naglowek';
    naglowek.innerHTML = '<span style="color:var(--gold-dark,#8A7A58);font-weight:var(--dp-waga-mocna)">⇄</span><b></b>';
    var sel = document.createElement('select');
    MODELE.forEach(function (w) {
      var o = document.createElement('option');
      o.value = w[0]; o.textContent = w[1];
      sel.appendChild(o);
    });
    var k = null;
    (HOOK() && HOOK().listaRozmow() || []).forEach(function (x) { if (x.id === idB) k = x; });
    sel.value = (k && k.model) || '';
    sel.title = 'Model drugiego czatu';
    sel.addEventListener('change', function () {
      var h = HOOK();
      if (h && h.ustawModelDla) h.ustawModelDla(kartaBId, sel.value);
    });
    naglowek.appendChild(sel);
    var skok = document.createElement('button');
    skok.textContent = '⇱';
    skok.title = 'Przełącz się na tę kartę (pełny czat)';
    skok.style.marginLeft = 'auto';
    skok.addEventListener('click', function () {
      var h2 = HOOK();
      var cel = kartaBId;
      if (h2 && h2.przelaczNa && cel) { zamknij(); h2.przelaczNa(cel); }
    });
    naglowek.appendChild(skok);
    var x2 = document.createElement('button');
    x2.innerHTML = '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6.5 6.5 17.5 17.5"/><path d="M17.5 6.5 6.5 17.5"/></svg>';
    x2.title = 'Zamknij podwójny czat';
    x2.addEventListener('click', zamknij);
    naglowek.appendChild(x2);
    panel.appendChild(naglowek);

    var tresc = document.createElement('div');
    tresc.className = 'duo-tresc';
    panel.appendChild(tresc);

    /* WŁASNY KOMPOZYTOR PRAWEGO PANELU
       Kompozytor wstawiamy PRZED wpięciem panelu w dokument: chipy czytają
       stan karty przy montażu i nie mierzą układu, więc panel trafia do DOM
       kompletny, bez skoku wysokości (16-decyzje-moduly-js.md §16). */
    var gniazdo = document.createElement('div');
    gniazdo.className = 'duo-kompozytor';
    panel.appendChild(gniazdo);

    // duo potrzebuje szerokości — Tablice chowamy na czas trybu podwójnego
    var tb = el('ea-tablice-panel');
    if (tb && tb.style.display !== 'none') {
      tb.style.display = 'none';
      tabliceSchowane = true;
    }
    document.body.classList.add('ea-duo-otwarty');
    glowna.parentNode.insertBefore(panel, glowna.nextSibling);

    if (window.EAKompozytor && window.EAKompozytor.osadz) {
      kompozytorB = window.EAKompozytor.osadz(gniazdo, idB);
    }
    if (!kompozytorB) {
      // Starszy eadmin-kompozytor.js bez fabryki — panel działa jak dawniej:
      // jedno pole na dole i przełącznik adresata w pasku głównym.
      var zapas = document.createElement('div');
      zapas.className = 'duo-stopka';
      zapas.textContent = 'Ten panel nie ma własnego pola — użyj pola głównego '
        + 'i przełącznika adresata.';
      gniazdo.appendChild(zapas);
      adresat = 'oba';
    }
    if (window.EAKompozytor && window.EAKompozytor.odswiezGlowny) {
      window.EAKompozytor.odswiezGlowny();   // pokaż chip adresata w pasku głównym
    }

    zapiszStan();
    document.addEventListener('ea:wpisy-zmienione', zaplanujRysowanie);
    zegarRysowania = setInterval(zaplanujRysowanie, 1200);
    rysuj();
    if (kompozytorB && kompozytorB.fokus) kompozytorB.fokus();
  }

  function przelacz() {
    if (panel) { zamknij(); return; }
    var h = HOOK();
    if (!h || !h.listaRozmow) return;
    var aktywna = h.aktywnaId();
    var inne = h.listaRozmow().filter(function (x) { return x.id !== aktywna; });

    // proste menu wyboru drugiej karty
    // P2-43 (a): dialog wygladal jak modal, ale nie mial ani tla, ani zamykania
    // klikiem poza — jedynym wyjsciem byl Escape albo „Anuluj”. Teraz jest tlo,
    // ktore przyciemnia strone i zamyka dialog klikiem obok.
    var tlo = document.createElement('div');
    tlo.style.cssText = 'position:fixed;inset:0;z-index:var(--dp-z-dymek,400);'
      + 'background:rgba(18,18,26,.34);display:flex;align-items:flex-start;'
      + 'justify-content:center;padding-top:14vh';
    var m = document.createElement('div');
    m.style.cssText = 'min-width:320px;max-width:min(92vw,460px);max-height:70vh;overflow:auto;'
      + 'background:var(--card,#FFFFFF);border:1px solid var(--border,#E8E6E2);'
      + 'border-radius:var(--dp-r-karta);box-shadow:0 14px 44px rgba(0,0,0,.3);padding:10px;font-size:var(--dp-fs-sm);color:var(--text,#1A1A24)';
    // P2-30: nasluch Escape zdejmowany w KAZDEJ sciezce zamkniecia, nie tylko
    // wtedy, gdy zamkniecie nastapilo Escapem. Dawniej wybor karty albo „Anuluj”
    // zostawialy nasluch na stale — po 10 otwarciach 10 martwych nasluchow.
    function esc(e) { if (e.key === 'Escape') zamknijDialog(); }
    function zamknijDialog() {
      tlo.remove();
      document.removeEventListener('keydown', esc);
    }
    tlo.addEventListener('click', function (e) { if (e.target === tlo) zamknijDialog(); });
    var t = document.createElement('div');
    t.style.cssText = 'font-weight:var(--dp-waga-mocna);padding:2px 6px 8px';
    t.textContent = 'Podwójny czat — wybierz drugą rozmowę';
    m.appendChild(t);
    function opcja(tekst, opis, fn) {
      var b = document.createElement('button');
      b.type = 'button';
      b.style.cssText = 'display:block;width:100%;text-align:left;border:none;background:none;'
        + 'cursor:pointer;padding:8px 10px;border-radius:var(--dp-r-kontrolka);color:inherit';
      // KROK 2 PILOT — <small> dostaje jawny stopień skali. Bez niego brał
      // --dp-fs-sm (13 px) z podstawa.css, czyli tyle samo co etykieta <b>
      // nad nim, i opcja menu traciła hierarchię (16-decyzje-moduly-js.md §17).
      b.innerHTML = '<b style="font-weight:var(--dp-waga-srednia)"></b>'
        + '<small style="display:block;font-size:var(--dp-fs-2xs);color:var(--text-4,#9A9AA2)"></small>';
      b.querySelector('b').textContent = tekst;
      b.querySelector('small').textContent = opis || '';
      b.addEventListener('mouseenter', function () { b.style.background = 'var(--gold-ghost,#F7F5F0)'; });
      b.addEventListener('mouseleave', function () { b.style.background = 'none'; });
      b.addEventListener('click', function () { zamknijDialog(); fn(); });
      m.appendChild(b);
    }
    opcja('Nowa karta (kopia kontekstu bieżącej)',
      'startuje z katalogiem, uprawnieniami i skillami bieżącej — wszystko '
      + 'zmienisz potem chipami pod prawym panelem',
      function () {
        var id = HOOK().utworzKarteDuo();
        otworzPanel(id);
      });
    inne.forEach(function (x) {
      opcja(x.tytul || x.id, (x.model ? 'model: ' + x.model + ' · ' : '') + (x.katalog || ''),
        function () { otworzPanel(x.id); });
    });
    var anuluj = document.createElement('button');
    anuluj.type = 'button';
    anuluj.textContent = 'Anuluj';
    anuluj.className = 'ea-btn ghost';
    anuluj.style.cssText += ';margin:8px 6px 2px';
    anuluj.addEventListener('click', zamknijDialog);
    m.appendChild(anuluj);
    tlo.appendChild(m);
    document.body.appendChild(tlo);
    document.addEventListener('keydown', esc);
  }

  function wyslijRownolegle(tekst) {
    var h = HOOK();
    if (!panel || !kartaBId || kartaBZnikla || !h || !h.wyslijDoRozmowy) return;
    h.wyslijDoRozmowy(kartaBId, tekst);
    zaplanujRysowanie();
  }

  /* Panel odtwarzany po odświeżeniu strony: karty i biegi przeżywają F5
     (P1-12), więc znikający drugi czat byłby jedynym elementem, który nie.
     Czekamy na rdzeń i na kolumnę główną, najwyżej 10 s. */
  (function odtworz() {
    var prob = 0;
    var zegar = setInterval(function () {
      if (++prob > 100) { clearInterval(zegar); return; }
      var h = HOOK();
      if (!h || !h.listaRozmow || !document.querySelector('main.ea-glowna')) return;
      clearInterval(zegar);
      var stan = null;
      try { stan = JSON.parse(localStorage.getItem(KL_STAN) || 'null'); } catch (e) { return; }
      if (!stan || !stan.karta) return;
      var istnieje = false;
      h.listaRozmow().forEach(function (x) { if (x.id === stan.karta) istnieje = true; });
      // Karta mogła zostać zamknięta w poprzedniej sesji strony — wtedy nie ma
      // czego odtwarzać i zapis idzie do kosza.
      if (!istnieje || stan.karta === h.aktywnaId()) { try { localStorage.removeItem(KL_STAN); } catch(e2){ window.__danacoUsterka && window.__danacoUsterka(e2, 'eadmin-duo.js:413'); } return; }
      otworzPanel(stan.karta);
      if (['glowny', 'oba', 'drugi'].indexOf(stan.adresat) >= 0) { adresat = stan.adresat; }
      if (window.EAKompozytor && window.EAKompozytor.odswiezGlowny) { window.EAKompozytor.odswiezGlowny(); }
    }, 100);
  })();

  window.EADuo = { aktywny: aktywny, przelacz: przelacz,
                   wyslijRownolegle: wyslijRownolegle, zamknij: zamknij,
                   trybAdresata: function () { return adresat; },
                   // Ustawia chip adresata w pasku panelu głównego.
                   ustawTrybAdresata: function (v) {
                     if (['glowny', 'oba', 'drugi'].indexOf(v) < 0) return;
                     adresat = v;
                     zapiszStan();
                   } };
})();
