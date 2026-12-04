// Copyright (c) 2026 Danaco Official | Danaco Holding Group Sp. z o.o. All rights reserved.
// Use is subject to license terms: see the LICENSE file or https://www.danaco-group.pl
// https://github.com/DanacoOfficial | support@danaco-group.pl
/* eadmin-mowa.js — mikrofon (mowa→tekst) w kompozytorze Danaco Pilot, Web Speech
   API (pl-PL); mechanizm przeniesiony z hub-czat.js. Brak Web Speech API
   oznacza ukryty przycisk, bez błędu. Szczegóły: §11. */
(function () {
  'use strict';

  var el = function (id) { return document.getElementById(id); };
  var SR = window.SpeechRecognition || window.webkitSpeechRecognition;

  function start() {
    var btn = el('ea-mikrofon');
    var pole = el('ea-wiadomosc');
    if (!btn || !pole) return;
    if (!SR) { btn.style.display = 'none'; return; }   // brak API → ukryty
    btn.style.display = '';

    var SLOWA_PYTAJACE = ['czy', 'kiedy', 'dlaczego', 'jak', 'gdzie', 'kto', 'co', 'ile', 'jaki', 'jaka', 'jakie'];
    // oczywiste wtrącenia (nie-słowa) — usuwane po granicach słów
    var WTRACENIA = ['yyy', 'yyyy', 'eee', 'eeee', 'mmm', 'hmm', 'yy', 'ee', 'aaa'];
    var rec = null;
    var baza = '';
    var finalTekst = '';

    function filtrujWtracenia(t) {
      WTRACENIA.forEach(function (w) {
        var wz = w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
        t = t.replace(new RegExp('(^|[\\s,;])' + wz + '(?=$|[\\s,;.!?…])', 'gi'), '$1');
      });
      return t.replace(/\s{2,}/g, ' ').replace(/\s+([,.;!?…])/g, '$1').trim();
    }
    function przetworzFraze(surowa) {
      var t = filtrujWtracenia(String(surowa).trim());
      if (!t) return '';
      t = t.charAt(0).toUpperCase() + t.slice(1);         // nowe zdanie od wielkiej litery
      if (!/[.!?…:;]$/.test(t)) {
        var pierwsze = (t.split(/\s+/)[0] || '').toLowerCase().replace(/[^a-ząćęłńóśźż]/g, '');
        t += SLOWA_PYTAJACE.indexOf(pierwsze) >= 0 ? '?' : '.';
      }
      return t;
    }
    function odswiezPole(interim) {
      pole.value = baza + finalTekst + (interim ? (finalTekst ? ' ' : '') + interim : '');
    }
    function pokazDymek(tekst, kolor) {
      var d = document.createElement('div');
      d.textContent = tekst;
      d.style.cssText = 'position:fixed;z-index:var(--dp-warstwa-nakladka);background:' + (kolor || 'var(--dp-dymek-blad-tlo,#7a1f1f)')
        + ';color:var(--dp-dymek-tekst,#fff);padding:8px 14px;border-radius:var(--dp-r-kontrolka);font-size:var(--dp-fs-xs);'
        + 'box-shadow:0 6px 18px rgba(0,0,0,.35);max-width:420px;line-height:var(--dp-lh-bazowa)';
      var r = btn.getBoundingClientRect();
      d.style.left = Math.max(8, r.left - 40) + 'px';
      d.style.bottom = (window.innerHeight - r.top + 10) + 'px';
      document.body.appendChild(d);
      setTimeout(function () { d.remove(); }, 6000);
      return d;
    }
    function pokazBlad(tekst) {
      return pokazDymek('\uD83C\uDF99 ' + tekst, 'var(--dp-dymek-blad-tlo,#7a1f1f)');
    }
    function pokazBladStary(tekst) {
      var d = document.createElement('div');
      d.textContent = '\uD83C\uDF99 ' + tekst;
      d.style.cssText = 'position:fixed;z-index:var(--dp-warstwa-nakladka);background:var(--dp-dymek-blad-tlo,#7a1f1f);color:var(--dp-dymek-tekst,#fff);'
        + 'padding:8px 14px;border-radius:var(--dp-r-kontrolka);font-size:var(--dp-fs-xs);box-shadow:0 6px 18px rgba(0,0,0,.35);'
        + 'max-width:420px;line-height:var(--dp-lh-bazowa)';
      var r = btn.getBoundingClientRect();
      d.style.left = Math.max(8, r.left - 40) + 'px';
      d.style.bottom = (window.innerHeight - r.top + 10) + 'px';
      document.body.appendChild(d);
      setTimeout(function () { d.remove(); }, 8000);
    }
    var OPISY_BLEDOW = {
      'not-allowed': 'Przegl\u0105darka blokuje mikrofon dla tej strony. Kliknij k\u0142\u00f3dk\u0119 przy adresie \u2192 Uprawnienia \u2192 zezw\u00f3l na Mikrofon i od\u015bwie\u017c.',
      'service-not-allowed': 'Us\u0142uga rozpoznawania mowy jest zablokowana w tej przegl\u0105darce (sprawd\u017a ustawienia prywatno\u015bci).',
      'audio-capture': 'Nie znaleziono mikrofonu \u2014 sprawd\u017a, czy jest pod\u0142\u0105czony i wybrany w systemie.',
      'network': 'Rozpoznawanie mowy wymaga po\u0142\u0105czenia z us\u0142ug\u0105 mowy przegl\u0105darki (b\u0142\u0105d sieci).',
      'no-speech': 'Nie wykryto mowy \u2014 spr\u00f3buj ponownie, m\u00f3w bli\u017cej mikrofonu.',
      'aborted': ''
    };
    function ustawStan(nagrywa) {
      btn.classList.toggle('nagrywa', nagrywa);
      var komp = btn.closest && btn.closest('.ea-kompozytor');
      if (komp) komp.classList.toggle('nagrywa', nagrywa);
      btn.title = nagrywa
        ? 'Nagrywanie… kliknij, by zakończyć'
        : 'Wprowadzanie głosowe (pl-PL) — kliknij, mów, kliknij ponownie by zakończyć';
    }

    var diag = null;
    function startuj() {
      rec = new SR();
      rec.lang = 'pl-PL';
      rec.interimResults = true;
      rec.continuous = true;
      diag = { audio: false, dzwiek: false, mowa: false, wyniki: 0, blad: '' };
      rec.onaudiostart = function () { diag.audio = true; };
      rec.onsoundstart = function () { diag.dzwiek = true; };
      rec.onspeechstart = function () { diag.mowa = true; };
      baza = pole.value ? (pole.value.replace(/\s+$/, '') + ' ') : '';
      finalTekst = '';
      rec.onresult = function (e) {
        diag.wyniki++;
        var interim = '';
        for (var i = e.resultIndex; i < e.results.length; i++) {
          var t = e.results[i][0].transcript;
          if (e.results[i].isFinal) {
            var f = przetworzFraze(t);
            if (f) finalTekst += (finalTekst ? ' ' : '') + f;
          } else {
            interim += t;
          }
        }
        odswiezPole(interim);
      };
      rec.onerror = function (e) {
        var kod = (e && e.error) || '';
        diag.blad = kod;
        var opis = OPISY_BLEDOW.hasOwnProperty(kod) ? OPISY_BLEDOW[kod]
          : ('B\u0142\u0105d rozpoznawania mowy: ' + kod);
        if (opis) pokazBlad(opis);
        try { rec.stop(); } catch(_){ window.__danacoUsterka && window.__danacoUsterka(_, 'eadmin-mowa.js:121'); }
      };
      rec.onend = function () {
        rec = null;
        ustawStan(false);
        pole.focus();
        if (diag && diag.wyniki === 0) {
          var t = 'Diagnoza: mikrofon ' + (diag.audio ? 'OTWARTY' : 'NIEOTWARTY')
            + ' \u00b7 d\u017awi\u0119k: ' + (diag.dzwiek ? 'wykryty' : 'BRAK')
            + ' \u00b7 mowa: ' + (diag.mowa ? 'wykryta' : 'BRAK')
            + ' \u00b7 wyniki: 0' + (diag.blad ? ' \u00b7 b\u0142\u0105d: ' + diag.blad : '');
          pokazDymek('\uD83C\uDF99 ' + t, 'var(--dp-dymek-ostrz-tlo,#5a4a12)');
        }
      };
      try { rec.start(); } catch (blad) {
        pokazBlad('Nie uda\u0142o si\u0119 uruchomi\u0107 nagrywania: ' + (blad && blad.message || blad));
        rec = null; return;
      }
      ustawStan(true);
      pokazDymek('\uD83C\uDF99 Nagrywam \u2014 m\u00f3w teraz (klikni\u0119cie ko\u0144czy)', 'var(--dp-dymek-ok-tlo,#2e6b34)');
    }

    btn.addEventListener('click', function () {
      if (rec) { try { rec.stop(); } catch(_){ window.__danacoUsterka && window.__danacoUsterka(_, 'eadmin-mowa.js:144'); } return; }
      startuj();
    });
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', start);
  } else {
    start();
  }
})();
