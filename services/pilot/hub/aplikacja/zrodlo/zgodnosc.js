// Copyright (c) 2026 Danaco Official | Danaco Holding Group Sp. z o.o. All rights reserved.
// Use is subject to license terms: see the LICENSE file or https://www.danaco-group.pl
// https://github.com/DanacoOfficial | support@danaco-group.pl
/* ════════════════════════════════════════════════════════════════════
   WARSTWA ZGODNOŚCI — jedyne miejsce, w którym moduł staje się globalną
   ════════════════════════════════════════════════════════════════════
   Warstwa Hub to wciąż klasyczne skrypty w jednej przestrzeni globalnej.
   Sięgają po nazwy nadawane tutaj — ile plików i ile odwołań na każdą,
   liczy `npm run moduly` (liczby wpisane w tym miejscu starzały się szybciej,
   niż ktokolwiek je poprawiał):

     window.__danacoUsterka     — dziennik usterek z domkniętych bloków `catch`
     window.__danacoDane        — statystyki warstwy dostępu do danych
     window.__skanLokalny       — skan przez agenta na komputerze operatora
     window.__skanAgentStatus   — czy ten agent w ogóle działa
     window.__crsMdMiniHtml     — markdown silnika do HTML (wejście od modelu)
     window.__danacoWklejka*    — czyszczenie HTML wklejanego do edytora pism
     window.__danacoPrzetworzFraze — fraza z rozpoznawania mowy na zdanie
     window.danacoSumMdToHtml / danacoSumStripMd — streszczenia dokumentów
     window.__danacoSilnik      — rygor, reżim, tryb pracy, agenci (silnik)
     window.__danacoAgenci      — zależności agentów, werdykty bramek
     window.__danacoReanaliza   — stan paska reanalizy (Typ E), licznik ZAWRÓĆ
     window.__danacoInstrukcja  — pełny tekst instrukcji dla silnika
     window.__danacoImportPliku — import pliku albo pisma do edytora (MD/HTML/TXT)
     window.__danacoBase64      — bajty ↔ base64 (pliki) i base64url (klucze dostępu)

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
import { przetworzFraze } from './dyktowanie.js';
import { bezZnacznikow, naHtml as streszczenieNaHtml } from './streszczenia.js';
import * as konfiguracjaSilnika from './konfiguracja-silnika.js';
import * as zaleznosciAgentow from './zaleznosci-agentow.js';
import * as reanaliza from './reanaliza.js';
import * as instrukcjaSilnika from './instrukcja-silnika.js';
import { naHtml as importNaHtml, tekstNaHtml, tekstNaHtmlWWierszu } from './import-pliku.js';
import { buforNaBase64, buforNaBase64url, base64urlNaBufor } from './base64.js';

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

  /* Kontekst sprawy dla silnika (zrodlo/kontekst-sprawy.js) nie ma już nazwy
     globalnej: jedynym wołającym było engineCall w hub-protokol.js, a ta
     funkcja przeszła do zrodlo/instrukcja-silnika.js i importuje moduł
     wprost. Pierwsza nazwa, która z tej granicy ubyła. */

  /* Obróbka frazy z rozpoznawania mowy — wtrącenia, wielka litera, znak
     końca zdania wybierany po pierwszym słowie. */
  window.__danacoPrzetworzFraze = przetworzFraze;

  /* Streszczenia dokumentów — markdown z warstwy skanowania do HTML
     (podgląd) albo do czystego tekstu (wiersz listy). */
  window.danacoSumMdToHtml = streszczenieNaHtml;
  window.danacoSumStripMd = bezZnacznikow;

  /* Konfiguracja silnika i zależności agentów. Woła je hub-protokol.js
     przy składaniu każdej instrukcji dla silnika i przy matrycy pipeline'u.
     Wystawiony jest obiekt przestrzeni nazw modułu — tylko do odczytu,
     więc warstwa klasyczna nie podmieni progów rygoru przez przypadek. */
  window.__danacoSilnik = konfiguracjaSilnika;
  window.__danacoAgenci = zaleznosciAgentow;

  /* Reanaliza zakresowa (Typ E): przejście stanu po zdarzeniu z serwera
     i treść paska nad czatem. Wstawienie paska i nasłuch zostają
     w hub-protokol.js. */
  window.__danacoReanaliza = reanaliza;

  /* Pełny tekst instrukcji dla silnika (dawne engineCall z hub-protokol.js)
     — dokładnie to, co dostaje model przy wywołaniu agenta. */
  window.__danacoInstrukcja = instrukcjaSilnika;

  /* Import do edytora pism: plik z dysku, pismo zapisane w sprawie, szkic
     od modelu oraz tekst od modelu wstawiany mostem Studia — treść
     z zewnątrz, wstawiana przez insertHTML albo innerHTML. Woła go
     hub-edytor.js (dawne edytorKonwertujKlient, _studioTekstNaHtml
     i _studioTekstNaHtmlInline). */
  window.__danacoImportPliku = {
    naHtml: importNaHtml,
    tekstNaHtml: tekstNaHtml,
    tekstNaHtmlWWierszu: tekstNaHtmlWWierszu,
  };

  /* Base64: pliki wgrywane z edytora oraz identyfikatory i wyzwania kluczy
     dostępu (WebAuthn) na ekranie blokady i w ustawieniach konta. Dwie
     kopie base64url w hub-lockscreen.js i hub-pozostale.js były identyczne
     — stały obie na drodze logowania. */
  window.__danacoBase64 = {
    buforNaBase64: buforNaBase64,
    buforNaBase64url: buforNaBase64url,
    base64urlNaBufor: base64urlNaBufor,
  };

  /* Spis tego, co przeszło już na moduły — wgląd operatora z konsoli
     przeglądarki, potwierdzenie, że podstawa faktycznie się wykonała.
     Miarę postępu paczki liczy `narzedzia/kontrola-modulow.py` ze źródeł;
     ten spis niczego nie zastępuje, tylko pokazuje stan uruchomiony. */
  window.__danacoModuly = {
    podstawa: ['usterki', 'dane', 'dostepnosc', 'trasa', 'skaner-lokalny',
      'drag', 'markdown-mini', 'wklejony-html', 'kontekst-sprawy', 'dyktowanie',
      'streszczenia', 'konfiguracja-silnika', 'zaleznosci-agentow', 'reanaliza',
      'instrukcja-silnika', 'metodologia-agentow', 'presety-silnika', 'import-pliku',
      'base64'],
    wspolne: ['daty', 'studio-parser', 'most-parser', 'wartosci-html'],
    globalneZeZgodnosci: ['__danacoUsterka', '__danacoUsterki',
      '__danacoDane', '__skanAgentStatus', '__skanLokalny', '__crsMdMiniHtml',
      '__danacoWklejkaZeStrony', '__danacoWklejkaZWorda',
      '__danacoPrzetworzFraze',
      'danacoSumMdToHtml', 'danacoSumStripMd',
      '__danacoSilnik', '__danacoAgenci', '__danacoReanaliza', '__danacoInstrukcja',
      '__danacoImportPliku', '__danacoBase64'],
  };
}
