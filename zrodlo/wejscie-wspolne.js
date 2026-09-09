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

   Czego tu NIE ma i nie będzie bez pomiaru: warstwy dostępu do danych.
   Owija `window.fetch`, a zachowania sieciowego E-Admina nikt nie mierzył —
   audyt rozstrzygnął, że E-Admin jest wzorcem, nie przedmiotem naprawy
   (`I-22`), więc zmiana wprowadzona tam przy okazji byłaby błędem.

   Hub ładuje oba wyniki budowy, E-Admin tylko ten.
   ════════════════════════════════════════════════════════════════════ */

import * as daty from './daty.js';
import { parsuj as parsujStudio } from './studio-parser.js';
import { parsuj as parsujMost, LINIE_DOZWOLONE } from './most-parser.js';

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
