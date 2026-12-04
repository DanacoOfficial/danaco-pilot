// Copyright (c) 2026 Danaco Official | Danaco Holding Group Sp. z o.o. All rights reserved.
// Use is subject to license terms: see the LICENSE file or https://www.danaco-group.pl
// https://github.com/DanacoOfficial | support@danaco-group.pl
/* Terminal jako nakładka w oknie modułu. Poprzednia wersja otwierała
   `window.open('/terminal')`, co wynosiło Operatora poza okno Huba; ramka
   trzyma go na miejscu, a przycisk „Otwórz w nowym oknie" zostaje na wypadek
   odmowy osadzenia (nagłówki ramek bywają zaostrzane po stronie serwera).

   Cykl życia nakładki należy do `okno.js` — wcześniej terminal miał własną,
   identyczną kopię. */

import { el, przycisk, komunikat } from './elementy.js';
import { otworzOkno, zamknijOkno, czyOtwarte } from './okno.js';

const ADRES = '/terminal';
const ZNACZNIK = 'terminal';

export function otworzTerminal() {
  if (czyOtwarte(ZNACZNIK)) { zamknijOkno(); return; }

  const wNowym = przycisk('Otwórz w nowym oknie', ['dp-przycisk--cichy', 'dp-przycisk--sm']);
  wNowym.addEventListener('click', () => window.open(ADRES, '_blank', 'noopener'));

  const tresc = otworzOkno({
    tytul: 'Terminal',
    klasy: ['pilot-terminal'],
    znacznik: ZNACZNIK,
    dodatkoweWNaglowku: [wNowym],
  });

  const ramka = el('iframe', ['pilot-terminal__ramka'], { src: ADRES });
  ramka.setAttribute('title', 'Terminal serwera');

  /* Gdy serwer odmówi osadzenia, ramka zostaje pusta i nic o tym nie mówi.
     Po chwili sprawdzamy, czy cokolwiek się w niej pojawiło, i podpowiadamy
     drogę zapasową zamiast zostawiać Operatora z czarnym prostokątem. */
  const zapasowa = komunikat(
    'Terminal nie osadził się w oknie. Użyj „Otwórz w nowym oknie".', 'uwaga');
  zapasowa.hidden = true;
  setTimeout(() => {
    let pusta = false;
    try { pusta = !ramka.contentWindow || ramka.contentWindow.length === undefined; }
    catch { pusta = false; }      // inne pochodzenie = ramka żyje, to nie błąd
    if (pusta) zapasowa.hidden = false;
  }, 4000);

  tresc.append(zapasowa, ramka);
}
