/* ════════════════════════════════════════════════════════════════════
   WARSTWA ZGODNOŚCI — jedyne miejsce, w którym moduł staje się globalną
   ════════════════════════════════════════════════════════════════════
   Warstwa Hub to wciąż 36 klasycznych skryptów w jednej przestrzeni
   globalnej. Odwołują się do trzech nazw z tej podstawy w 20 plikach:

     window.__danacoUsterka     — 390 domkniętych bloków `catch`
     window.__danacoDane        — statystyki warstwy dostępu do danych
     window.__skanLokalny       — skan przez agenta na komputerze operatora
     window.__skanAgentStatus   — czy ten agent w ogóle działa
     window.__crsMdMiniHtml     — markdown silnika do HTML (wejście od modelu)

   Druga granica to `wejscie-wspolne.js`: parsery bloków sterujących
   i formatowanie dat, których potrzebuje także E-Admin — a ten podstawy
   Huba nie ładuje.

   Modułów nie da się wprowadzić inaczej niż stopniowo, plik po pliku,
   a przez cały ten czas obie postaci muszą działać obok siebie. Ten
   plik jest granicą: powyżej stoją moduły, które nic nie wiedzą o
   `window`, poniżej reszta aplikacji, która innej drogi jeszcze nie ma.

   Ubywa go tak, jak ubywa klasycznych skryptów. Gdy ostatni plik
   przejdzie na `import`, znika cały — i to jest miara postępu paczki
   FUND-02, mierzalna narzędziem `narzedzia/kontrola-modulow.py`.
   ════════════════════════════════════════════════════════════════════ */

import { usterka, usterki } from './usterki.js';
import { statystyki, wyczysc, PAMIEC_MS } from './dane.js';
import { stanAgenta, skanuj } from './skaner-lokalny.js';
import { naHtml } from './markdown-mini.js';

export function nadajNazwyGlobalne(){
  window.__danacoUsterka = usterka;
  window.__danacoUsterki = usterki;

  window.__danacoDane = {
    statystyki: statystyki,
    wyczysc: wyczysc,
    PAMIEC_MS: PAMIEC_MS,
  };

  /* Most do skanera na komputerze operatora. Wołane z widoku skanera
     przyciskiem, nie z kodu — stąd nazwy globalne. */
  window.__skanAgentStatus = stanAgenta;
  window.__skanLokalny = skanuj;

  /* Markdown odpowiedzi silnika do HTML. Woła go hub-protokol.js
     w sekcjach analiz; wejściem jest tekst od modelu, więc zamiana na
     encje w tym module jest granicą bezpieczeństwa (D-09). */
  window.__crsMdMiniHtml = naHtml;

  /* Spis tego, co przeszło już na moduły — wgląd operatora z konsoli
     przeglądarki, potwierdzenie, że podstawa faktycznie się wykonała.
     Miarę postępu paczki liczy `narzedzia/kontrola-modulow.py` ze źródeł;
     ten spis niczego nie zastępuje, tylko pokazuje stan uruchomiony. */
  window.__danacoModuly = {
    podstawa: ['usterki', 'dane', 'dostepnosc', 'trasa', 'skaner-lokalny',
      'drag', 'markdown-mini'],
    wspolne: ['daty', 'studio-parser', 'most-parser'],
    globalneZeZgodnosci: ['__danacoUsterka', '__danacoUsterki',
      '__danacoDane', '__skanAgentStatus', '__skanLokalny', '__crsMdMiniHtml'],
  };
}
