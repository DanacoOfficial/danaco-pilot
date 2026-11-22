// Copyright (c) 2026 Danaco Official | Danaco Holding Group Sp. z o.o. All rights reserved.
// Use is subject to license terms: see the LICENSE file or https://www.danaco-group.pl
// https://github.com/DanacoOfficial | support@danaco-group.pl
/* eadmin-zadania.js — E-3: panel "Zadania w tle" (Background tasks) w
   #ea-rail-tresc-zadania. Biegi aktywne + historyczne, badge z licznikiem
   aktywnych na przycisku toggle. Odswieza sie co 4s gdy zakladka jest
   aktywna (biegi moga trwac dlugo). Wymaga eadmin-most.js. */
(function () {
  'use strict';
  if (window.EAZADANIA) return;

  function el(id) { return document.getElementById(id); }

  var ETYKIETY_STANU = {
    biegnie: 'Biegnie', zakonczony: 'Zakończony', blad: 'Błąd', przerwany: 'Przerwano',
  };
  var KLASY_STANU = {
    biegnie: 'biegnie', zakonczony: 'ok', blad: 'blad', przerwany: 'przerw',
  };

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
    return Math.floor(godz / 24) + ' dni temu';
  }

  function skrocKatalog(cwd) {
    if (!cwd) return '—';
    return cwd.length > 28 ? '…' + cwd.slice(-24) : cwd;
  }

  function formatKoszt(v) {
    if (v == null) return '—';
    return '$' + Number(v).toFixed(3);
  }

  function pusty(tekst) {
    var d = document.createElement('div');
    d.className = 'ea-rail-pusty';
    d.textContent = tekst;
    return d;
  }

  function wierszZadania(z) {
    var karta = document.createElement('div');
    karta.className = 'ea-zad-wiersz';

    var gora = document.createElement('div');
    gora.className = 'ea-zad-gora';
    var stan = document.createElement('span');
    stan.className = 'ea-zad-stan ' + (KLASY_STANU[z.stan] || '');
    if (z.stan === 'biegnie') {
      var kropka = document.createElement('span');
      kropka.className = 'pulsar';
      stan.appendChild(kropka);
    }
    stan.appendChild(document.createTextNode(ETYKIETY_STANU[z.stan] || z.stan || '—'));
    var czas = document.createElement('span');
    czas.className = 'ea-zad-czas';
    czas.textContent = wzglednyCzas(z.koniec || z.start);
    gora.appendChild(stan);
    gora.appendChild(czas);

    var kat = document.createElement('code');
    kat.className = 'ea-zad-kat';
    kat.textContent = skrocKatalog(z.katalog);

    var dol = document.createElement('div');
    dol.className = 'ea-zad-dol';
    var model = document.createElement('span');
    model.textContent = z.model || 'domyślny';
    var koszt = document.createElement('span');
    koszt.textContent = formatKoszt(z.koszt_usd) + (z.tury != null ? ' · ' + z.tury + ' tur' : '');
    dol.appendChild(model);
    dol.appendChild(koszt);
    if (z.liczba_subagentow) {
      var sub = document.createElement('span');
      sub.className = 'ea-zad-sub';
      sub.title = 'Subagenci (Agent)';
      sub.textContent = '⎇ ' + z.liczba_subagentow;
      dol.appendChild(sub);
    }

    karta.appendChild(gora);
    karta.appendChild(kat);
    karta.appendChild(dol);

    if (z.sesja && z.stan !== 'biegnie') {
      var wznow = document.createElement('button');
      wznow.type = 'button';
      wznow.className = 'ea-zad-wznow';
      wznow.textContent = 'Wznów';
      wznow.addEventListener('click', function () {
        if (window.EADMIN_HOOK && typeof window.EADMIN_HOOK.wznowSesje === 'function') {
          wznow.disabled = true;
          window.EADMIN_HOOK.wznowSesje(z.sesja, z.katalog, null);
        }
      });
      karta.appendChild(wznow);
    }

    return karta;
  }

  function renderuj(dane) {
    var host = el('ea-rail-tresc-zadania');
    if (!host) return;
    host.innerHTML = '';
    if (!dane || !dane.ok) { host.appendChild(pusty('Błąd wczytywania zadań.')); return; }
    var zadania = dane.zadania || [];
    if (!zadania.length) { host.appendChild(pusty('Brak zadań — ani aktywnych, ani w historii.')); return; }
    zadania.forEach(function (z) { host.appendChild(wierszZadania(z)); });
    odswiezBadge(zadania);
  }

  function odswiezBadge(zadania) {
    var aktywne = (zadania || []).filter(function (z) { return z.stan === 'biegnie'; }).length;
    var toggle = el('ea-toggle-zadania');
    if (!toggle) return;
    var badge = toggle.querySelector('.ea-badge-licznik');
    if (aktywne > 0) {
      if (!badge) {
        badge = document.createElement('span');
        badge.className = 'ea-badge-licznik';
        toggle.appendChild(badge);
      }
      badge.textContent = String(aktywne);
    } else if (badge) {
      badge.remove();
    }
  }

  var czasomierz = null;
  function wczytaj() {
    window.EAMOST.listujZadania({ limit: 60 }).then(function (d) {
      renderuj(d);
    }).catch(function () { renderuj({ ok: false }); });
  }

  function panelWidoczny() {
    var rail = el('ea-rail-prawy');
    var tresc = el('ea-rail-tresc-zadania');
    return !!(rail && rail.classList.contains('otwarty') && tresc && tresc.classList.contains('aktywna'));
  }

  function petlaOdswiezania() {
    // P2-31: karta w tle NIE odpytuje serwera. Dawniej ta petla szla co 4 s
    // w nieskonczonosc, takze przy oknie schowanym za innym — 15 zadan HTTP
    // na minute bez odbiorcy. Po powrocie na karte odswiezenie jest natychmiastowe
    // (nasluch visibilitychange w inicjalizuj), wiec Operator nie widzi starych danych.
    if (document.hidden) return;
    // zawsze odswiez badge (tanie, samo listowanie), pelny render tylko gdy widoczne
    window.EAMOST.listujZadania({ limit: 60 }).then(function (d) {
      odswiezBadge((d && d.zadania) || []);
      if (panelWidoczny()) renderuj(d);
    }).catch(function () {});
  }

  function inicjalizuj() {
    wczytaj();
    czasomierz = setInterval(petlaOdswiezania, 4000);
    document.addEventListener('visibilitychange', function () {
      if (!document.hidden) petlaOdswiezania();   // P2-31: nadrobienie po powrocie na karte
    });
    if (window.EAMOST && window.EAMOST.panele) {
      window.EAMOST.panele.naZmianeRail(function (zakladka) {
        if (zakladka === 'zadania') wczytaj();
      });
    }
    if (window.EAMOST && window.EAMOST.nasluchuj) {
      window.EAMOST.nasluchuj(function (d) {
        if (d && d.typ === 'bieg-koniec') wczytaj();
      });
    }
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', inicjalizuj);
  } else {
    inicjalizuj();
  }

  window.EAZADANIA = { wczytaj: wczytaj };
})();
