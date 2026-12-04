// Copyright (c) 2026 Danaco Official | Danaco Holding Group Sp. z o.o. All rights reserved.
// Use is subject to license terms: see the LICENSE file or https://www.danaco-group.pl
// https://github.com/DanacoOfficial | support@danaco-group.pl
/* ════════════════════════════════════════════════════════════════════
   PUNKT WEJŚCIA WSPÓLNY — Hub i E-Admin
   ════════════════════════════════════════════════════════════════════
   `hub-czat.js` ładują OBIE powłoki i to on wyznacza zawartość tego
   pliku: woła dwa parsery bloków sterujących oraz formatowanie dat.

   Wywołania dat są NIESTRZEŻONE — `window.__danacoData.sformatujGodzine(…)`
   w trzech miejscach, przy każdej wiadomości czatu. W Hubie działa, bo
   podstawa nadaje tę nazwę; w E-Adminie, który podstawy nie ładuje, każde
   z tych miejsc kończyło się wyjątkiem i wiadomość nie renderowała się
   wcale. Dlatego moduł dat wchodzi tutaj, nie do podstawy Huba.

   Jest tu też kanon wstawiania wartości do HTML. Obie powłoki mają własne
   funkcje `esc` — 36 definicji w 28 plikach, w czterech wariantach zakresu,
   z czego sześć najsłabszych zamienia tylko `& < >`. Kanon stoi tutaj, żeby
   każda z nich miała dokąd delegować, niezależnie od powłoki.

   Czego tu NIE ma i nie będzie bez pomiaru: warstwy dostępu do danych.
   Owija `window.fetch`, a zachowania sieciowego E-Admina nikt nie mierzył —
   audyt rozstrzygnął, że E-Admin jest wzorcem, nie przedmiotem naprawy
   (`I-22`), więc zmiana wprowadzona tam przy okazji byłaby błędem.

   Hub ładuje oba wyniki budowy, E-Admin tylko ten.
   ════════════════════════════════════════════════════════════════════ */

import * as daty from './daty.js';
import { wTekscie, wLancuchuJs } from './wartosci-html.js';
import { parsuj as parsujStudio } from './studio-parser.js';
import { parsuj as parsujMost, LINIE_DOZWOLONE } from './most-parser.js';

/* Wstawianie wartości do HTML. Dwie funkcje, bo to dwa różne zadania:
   zamiana na encje NIE zabezpiecza łańcucha JavaScript w atrybucie
   zdarzenia — przeglądarka rozkodowuje encje, zanim JavaScript zobaczy
   łańcuch. Patrz `wartosci-html.js`. */
window.__danacoWTekscie = wTekscie;
window.__danacoWLancuchuJs = wLancuchuJs;

/* Formatowanie dat — kształt obiektu ten sam, którego oczekują wywołania
   rozsiane po warstwie Hub (ustalenie K-09). */
window.__danacoData = {
  BRAK: daty.BRAK,
  NIECZYTELNA: daty.NIECZYTELNA,
  parsuj: daty.parsuj,
  sformatuj: daty.sformatuj,
  sformatujZCzasem: daty.sformatujZCzasem,
  sformatujGodzine: daty.sformatujGodzine,
  doPola: daty.doPola,
  dniDo: daty.dniDo,
  opisDni: daty.opisDni,
};

/* Kształt obiektów ten sam co w poprzedniej postaci UMD, żeby miejsca
   wywołania w `hub-czat.js` nie musiały się zmieniać. */
window.DanacoStudioParser = { parsuj: parsujStudio };

/* `LINIE_DOZWOLONE` idzie kopią — wywołujący nie ma zmieniać listy
   w module, tak samo jak w postaci UMD. */
window.DanacoMostParser = {
  parsuj: parsujMost,
  LINIE_DOZWOLONE: LINIE_DOZWOLONE.slice(),
};
