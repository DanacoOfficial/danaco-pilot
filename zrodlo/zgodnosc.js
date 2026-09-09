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
     window.__danacoWklejka*    — czyszczenie HTML wklejanego do edytora pism
     window.__buildProtokolContext — kontekst sprawy składany dla silnika
     window.__danacoWTekscie    — wartość jako treść albo wartość atrybutu
     window.__danacoWLancuchuJs — wartość w łańcuchu JS wewnątrz atrybutu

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
import { zeStrony, zWorda } from './wklejony-html.js';
import { zbuduj as zbudujKontekst } from './kontekst-sprawy.js';
import { wTekscie, wLancuchuJs } from './wartosci-html.js';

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

  /* Czyszczenie wklejki do edytora pism. Wejściem jest schowek operatora,
     czyli treść z dowolnej strony internetowej — druga, osobna od modelu
     droga wejścia treści z zewnątrz. */
  window.__danacoWklejkaZeStrony = zeStrony;
  window.__danacoWklejkaZWorda = zWorda;

  /* Kontekst sprawy dla silnika — markdown, który idzie do modelu razem
     z instrukcją wywołania agenta. */
  window.__buildProtokolContext = zbudujKontekst;

  /* Wstawianie wartości do HTML. Dwie funkcje, bo to dwa różne zadania:
     zamiana na encje NIE zabezpiecza łańcucha JavaScript w atrybucie
     zdarzenia — przeglądarka rozkodowuje encje, zanim JavaScript zobaczy
     łańcuch. Ta baza ma 28 własnych funkcji `esc` w ośmiu wariantach
     i żaden z nich tego nie domykał. */
  window.__danacoWTekscie = wTekscie;
  window.__danacoWLancuchuJs = wLancuchuJs;

  /* Spis tego, co przeszło już na moduły — wgląd operatora z konsoli
     przeglądarki, potwierdzenie, że podstawa faktycznie się wykonała.
     Miarę postępu paczki liczy `narzedzia/kontrola-modulow.py` ze źródeł;
     ten spis niczego nie zastępuje, tylko pokazuje stan uruchomiony. */
  window.__danacoModuly = {
    podstawa: ['usterki', 'dane', 'dostepnosc', 'trasa', 'skaner-lokalny',
      'drag', 'markdown-mini', 'wklejony-html', 'kontekst-sprawy',
      'wartosci-html'],
    wspolne: ['daty', 'studio-parser', 'most-parser'],
    globalneZeZgodnosci: ['__danacoUsterka', '__danacoUsterki',
      '__danacoDane', '__skanAgentStatus', '__skanLokalny', '__crsMdMiniHtml',
      '__danacoWklejkaZeStrony', '__danacoWklejkaZWorda',
      '__buildProtokolContext', '__danacoWTekscie', '__danacoWLancuchuJs'],
  };
}
