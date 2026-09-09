/* ════════════════════════════════════════════════════════════════════
   WARSTWA ZGODNOŚCI — jedyne miejsce, w którym moduł staje się globalną
   ════════════════════════════════════════════════════════════════════
   Warstwa Hub to wciąż 36 klasycznych skryptów w jednej przestrzeni
   globalnej. Odwołują się do trzech nazw z tej podstawy w 20 plikach:

     window.__danacoUsterka     — 390 domkniętych bloków `catch`
     window.__danacoData        — formatowanie dat w tabelach i kartach
     window.__danacoDane        — statystyki warstwy dostępu do danych

   Parsery bloków sterujących mają własną granicę — `wejscie-parsery.js` —
   bo potrzebuje ich także E-Admin, który tej podstawy nie ładuje.

   Modułów nie da się wprowadzić inaczej niż stopniowo, plik po pliku,
   a przez cały ten czas obie postaci muszą działać obok siebie. Ten
   plik jest granicą: powyżej stoją moduły, które nic nie wiedzą o
   `window`, poniżej reszta aplikacji, która innej drogi jeszcze nie ma.

   Ubywa go tak, jak ubywa klasycznych skryptów. Gdy ostatni plik
   przejdzie na `import`, znika cały — i to jest miara postępu paczki
   FUND-02, mierzalna narzędziem `narzedzia/kontrola-modulow.py`.
   ════════════════════════════════════════════════════════════════════ */

import { usterka, usterki } from './usterki.js';
import * as daty from './daty.js';
import { statystyki, wyczysc, PAMIEC_MS } from './dane.js';

export function nadajNazwyGlobalne(){
  window.__danacoUsterka = usterka;
  window.__danacoUsterki = usterki;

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

  window.__danacoDane = {
    statystyki: statystyki,
    wyczysc: wyczysc,
    PAMIEC_MS: PAMIEC_MS,
  };

  /* Spis tego, co przeszło już na moduły — wgląd operatora z konsoli
     przeglądarki, potwierdzenie, że podstawa faktycznie się wykonała.
     Miarę postępu paczki liczy `narzedzia/kontrola-modulow.py` ze źródeł;
     ten spis niczego nie zastępuje, tylko pokazuje stan uruchomiony. */
  window.__danacoModuly = {
    podstawa: ['usterki', 'daty', 'dane', 'dostepnosc', 'trasa'],
    parsery: ['studio-parser', 'most-parser'],
    globalneZeZgodnosci: ['__danacoUsterka', '__danacoUsterki',
      '__danacoData', '__danacoDane'],
  };
}
