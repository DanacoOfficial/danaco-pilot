// Copyright (c) 2026 Danaco Official | Danaco Holding Group Sp. z o.o. All rights reserved.
// Use is subject to license terms: see the LICENSE file or https://www.danaco-group.pl
// https://github.com/DanacoOfficial | support@danaco-group.pl
/* eadmin-transkrypt-tryb.js — tryby widoku transkryptu (Normal/Thinking/
   Verbose/Summary). Zaczepia sie o EADMIN_HOOK.naNowyStrumien; wymaga
   eadmin-most.js i eadmin.js zaladowanych WCZESNIEJ. Szczegoly: §1
   17-decyzje-moduly-pozostale.md. */
(function () {
  'use strict';
  if (window.EATRYB) return;

  var KLUCZ_TRYB = 'danaco_eadmin_tryb_widoku_v1';
  var TRYBY = ['normal', 'thinking', 'verbose', 'summary'];
  var ETYKIETY = { normal: 'Normal', thinking: 'Thinking', verbose: 'Verbose', summary: 'Summary' };

  function wczytajTryb() {
    try {
      var t = localStorage.getItem(KLUCZ_TRYB);
      return TRYBY.indexOf(t) >= 0 ? t : 'normal';
    } catch (_) { return 'normal'; }
  }
  function zapiszTryb(t) {
    try { localStorage.setItem(KLUCZ_TRYB, t); } catch(_){ window.__danacoUsterka && window.__danacoUsterka(_, 'eadmin-transkrypt-tryb.js:20'); }
  }

  var trybAktywny = wczytajTryb();

  function el(id) { return document.getElementById(id); }

  /* P2-33: usuniety martwy popover wyboru trybu — rejestrowal dwa stale
     nasluchy dokumentowe na elementy, ktorych w eadmin.html nie ma ani jednego.
     Tryb ustawia sie dzis przez window.EATRYB.ustaw(). Szczegoly: §1. */
  function ustawTryb(t) {
    if (TRYBY.indexOf(t) < 0) return;
    trybAktywny = t;
    zapiszTryb(t);
    zastosujTrybDoDom();
  }

  // Normal/Thinking: widocznosc .ea-mysl; Verbose: widocznosc linkow pelnej tresci.
  function zastosujTrybDoDom() {
    var pokazMysl = (trybAktywny === 'thinking');
    Array.prototype.forEach.call(document.querySelectorAll('.ea-mysl'), function (m) {
      m.style.display = pokazMysl ? '' : 'none';
    });
    var pokazVerbose = (trybAktywny === 'verbose');
    Array.prototype.forEach.call(document.querySelectorAll('.ea-verbose-link'), function (a) {
      a.style.display = pokazVerbose ? 'inline-block' : 'none';
    });
  }

  // Zapis do danych idzie PRZED straznikiem rysowania (P1-15): bieg w tle nie ma
  // zywego wezla DOM, a myslenie musi trafic do wpisu. Wezel czytamy z `bieg.dom`
  // przy kazdym zdarzeniu (P1-16), bo rdzen podmienia go przy powrocie na karte.
  // Szczegoly: §1.
  function naNowyStrumien(zrodlo, wpisModelu, biegDom, bieg) {
    zrodlo.addEventListener('myslenie', function (e) {
      var d;
      try { d = JSON.parse(e.data); } catch (_) { return; }
      if (!d || !d.tekst) return;
      wpisModelu.mysli = wpisModelu.mysli || [];
      wpisModelu.mysli.push(d.tekst);
      if (window.EADMIN_HOOK && typeof window.EADMIN_HOOK.zapisz === 'function') {
        window.EADMIN_HOOK.zapisz();
      }
      var dom = (bieg && bieg.dom) || biegDom;                 // zywy wezel, nie sierota
      if (!dom || !dom.tresc || !dom.tresc.isConnected) return; // dalej wylacznie rysowanie
      var seg = document.createElement('div');
      seg.className = 'ea-mysl';
      if (trybAktywny !== 'thinking') seg.style.display = 'none';
      var etyk = document.createElement('div');
      etyk.className = 'etyk';
      etyk.textContent = 'Myślenie';
      var tresc = document.createElement('div');
      tresc.textContent = d.tekst;
      seg.appendChild(etyk);
      seg.appendChild(tresc);
      var migacz = dom.tresc.querySelector('.ea-migacz');
      if (migacz) dom.tresc.insertBefore(seg, migacz);
      else dom.tresc.appendChild(seg);
    });
  }

  // Verbose: pelna tresc dociagana na zadanie, takze retroaktywnie.
  function dodajLinkiVerbose(root) {
    if (!root) return;
    var okno = (window.EADMIN_HOOK && window.EADMIN_HOOK.biezaceOkno) ? window.EADMIN_HOOK.biezaceOkno() : null;
    var sesja = okno && okno.sesja;
    // P2-42: dawniej ciche `return` bez sesji — przycisk nie pojawial sie i nic
    // tego nie tlumaczylo. Teraz przycisk jest i mowi, czemu nie ma czego pokazac.
    var brakSesji = !sesja;
    var szczegoly = root.querySelectorAll('.ea-dzialanie');
    Array.prototype.forEach.call(szczegoly, function (dz, indeks) {
      if (dz.querySelector('.ea-verbose-link')) return;
      var wynikDiv = dz.querySelector('.wynik');
      if (!wynikDiv) return;
      var link = document.createElement('button');
      link.type = 'button';
      link.className = 'ea-verbose-link';
      link.textContent = brakSesji
        ? 'Pełna treść dostępna dopiero po pierwszym biegu tej karty'
        : 'Pokaż pełną treść';
      link.style.display = (trybAktywny === 'verbose') ? 'inline-block' : 'none';
      if (brakSesji) { link.disabled = true; dz.appendChild(link); return; }
      link.addEventListener('click', function (ev) {
        ev.stopPropagation();
        link.textContent = 'Wczytywanie…';
        window.EAMOST.wczytajTranskrypt(sesja, { limit: 2000 }).then(function (d) {
          if (!d || !d.ok) { link.textContent = 'Błąd wczytywania'; return; }
          /* P2-42: indeksujemy wylacznie bloki tool_use i sprawdzamy nazwe
             narzedzia. Dawne `indeks*2` zakladalo scisla naprzemiennosc
             tool_use/tool_result i przy narzedziach rownoleglych pokazywalo tresc
             INNEGO narzedzia. Dopasowanie po tool_use_id czeka na backend — §1. */
          var uzycia = (d.zdarzenia || []).filter(function (z) { return z.typ === 'tool_use'; });
          var pasujace = uzycia[indeks] || null;
          var oczekiwana = (dz.querySelector('.narz') || {}).textContent || '';
          oczekiwana = oczekiwana.replace(/:\s*$/, '').trim();
          var znaleziona = (pasujace && pasujace.tresc && pasujace.tresc.nazwa) || '';
          var pelnaTresc = '';
          if (pasujace && pasujace.tresc) {
            pelnaTresc = pasujace.tresc.wejscie || pasujace.tresc.wynik || '';
          }
          if (oczekiwana && znaleziona && oczekiwana !== znaleziona) {
            link.textContent = 'Transkrypt nie zgadza się z tym działaniem ('
              + znaleziona + ' zamiast ' + oczekiwana + ') — pełnej treści nie pokazuję';
          } else if (pelnaTresc) {
            wynikDiv.textContent = pelnaTresc;
            link.remove();
          } else {
            link.textContent = 'Nie znaleziono pełnej treści w transkrypcie';
          }
        }).catch(function () { link.textContent = 'Błąd sieci'; });
      });
      dz.appendChild(link);
    });
  }

  function inicjalizuj() {
    zastosujTrybDoDom();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', inicjalizuj);
  } else {
    inicjalizuj();
  }

  // rejestracja na haczyku eadmin.js (musi byc zaladowany wczesniej)
  window.EADMIN_HOOK = window.EADMIN_HOOK || {};
  var poprzedniHook = window.EADMIN_HOOK.naNowyStrumien;
  window.EADMIN_HOOK.naNowyStrumien = function (zrodlo, wpisModelu, biegDom, migacz, bieg) {
    if (typeof poprzedniHook === 'function') poprzedniHook(zrodlo, wpisModelu, biegDom, migacz, bieg);
    // P1-16: uchwyt biegu podany piatym argumentem albo — gdy posrednie ogniwo
    // lancucha przekazalo dalej tylko cztery — odczytany z wlasciwosci `zrodlo`.
    var uchwyt = bieg || zrodlo.__eaBieg || null;
    naNowyStrumien(zrodlo, wpisModelu, biegDom, uchwyt);
    zrodlo.addEventListener('narzedzie', function () {
      setTimeout(function () {
        var dom = (uchwyt && uchwyt.dom) || biegDom;
        dodajLinkiVerbose(dom && dom.tresc);
      }, 60);
    });
    zrodlo.addEventListener('koniec', function () {
      if (window.EAMOST && typeof window.EAMOST.nadaj === 'function') {
        setTimeout(function () { window.EAMOST.nadaj('bieg-koniec', {}); }, 200);
      }
    });
  };

  window.EATRYB = {
    aktualny: function () { return trybAktywny; },
    ustaw: ustawTryb,
    dodajLinkiVerbose: dodajLinkiVerbose,
  };
})();
