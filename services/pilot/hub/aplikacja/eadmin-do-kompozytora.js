// Copyright (c) 2026 Danaco Official | Danaco Holding Group Sp. z o.o. All rights reserved.
// Use is subject to license terms: see the LICENSE file or https://www.danaco-group.pl
// https://github.com/DanacoOfficial | support@danaco-group.pl
/* eadmin-do-kompozytora.js — przycisk „Do kompozytora" w bibliotece skryptów:
   wstawia treść otwartego wpisu wprost do pola wiadomości. Osobny plik, żeby
   nie modyfikować eadmin-biblioteka.js — przycisk wstrzykiwany do wiersza
   akcji po DOMContentLoaded. Szczegóły: §10. */
(function () {
  'use strict';
  if (window.EADOKOMP) return;
  window.EADOKOMP = { wersja: 1 };

  function el(id) { return document.getElementById(id); }
  function ik(nazwa, rozmiar) { return window.eaIkona ? window.eaIkona(nazwa, rozmiar) : ''; }

  function wstaw() {
    var pole = el('ea-wiadomosc');
    if (!pole) return;
    var tekst = (el('ea-bib-tekst') ? el('ea-bib-tekst').value : '').replace(/\s+$/, '');
    if (!tekst.trim()) {
      var s = el('ea-bib-status');
      if (s) {
        s.className = 'ea-pamiec-status blad';
        s.innerHTML = ik('krzyzyk', 12) + ' Pusta treść — nie ma czego wstawić do kompozytora.';
      }
      return;
    }
    var baza = pole.value.replace(/\s+$/, '');
    pole.value = baza ? baza + '\n\n' + tekst : tekst;
    // powiadom ewentualnych słuchaczy pola (autosize/aktywacja wysyłki)
    try { pole.dispatchEvent(new Event('input', { bubbles: true })); } catch (_) { /* stare przeglądarki */ }
    var modal = el('ea-bib-modal');
    if (modal) modal.classList.remove('otwarty');
    pole.focus();
    try { pole.selectionStart = pole.selectionEnd = pole.value.length; } catch (_) { /* bez kursora */ }
  }

  function start() {
    var wzor = el('ea-bib-uruchom');            // kotwica DOM: wstawiamy PRZED „Uruchom”
    if (!wzor || !wzor.parentNode || el('ea-bib-do-kompozytora')) return;
    var b = document.createElement('button');
    b.type = 'button';
    b.className = 'ea-btn ghost';
    b.id = 'ea-bib-do-kompozytora';
    b.title = 'Wstaw treść tego wpisu wprost do pola wiadomości (bez kopiuj-wklej)';
    b.innerHTML = ik('wyslij', 13) + 'Do kompozytora';
    b.addEventListener('click', wstaw);
    wzor.parentNode.insertBefore(b, wzor);
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', start);
  } else {
    start();
  }
})();
