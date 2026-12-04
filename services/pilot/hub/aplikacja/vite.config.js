// Copyright (c) 2026 Danaco Official | Danaco Holding Group Sp. z o.o. All rights reserved.
// Use is subject to license terms: see the LICENSE file or https://www.danaco-group.pl
// https://github.com/DanacoOfficial | support@danaco-group.pl
/* ════════════════════════════════════════════════════════════════════
   ŁAŃCUCH BUDOWY — Danaco Hub (paczka FUND-02)
   ════════════════════════════════════════════════════════════════════
   Dwa wyniki, oba w postaci IIFE, oba ładowane zwykłym znacznikiem:

     assets/zbudowane/podstawa.js  — Hub (ten plik)
     assets/zbudowane/wspolne.js   — Hub i E-Admin (vite.wspolne.config.js)

   Trzy decyzje wymagają uzasadnienia, bo nie są domyślne:

   1. POSTAĆ IIFE, NIE MODUŁ. `<script type="module">` jest odroczony:
      wykonałby się po wszystkich skryptach powłoki, a te wołają nazwy
      z podstawy w trakcie własnego wykonania. Postać modułowa wejdzie
      dopiero wtedy, gdy powłoka też będzie modułem.

   2. MINIFIKACJA Z MAPĄ ŹRÓDEŁ. Na początku paczki oba wyniki ważyły
      25 KiB i minifikacja nie była warta nieczytelnej różnicy przy każdej
      rewizji. Przy 50 KiB i kolejnych modułach rachunek się odwrócił.
      Czytelność zachowuje mapa źródeł (`*.js.map` obok wyniku): narzędzia
      deweloperskie przeglądarki pokazują moduły z zrodlo/, a zgodność
      wyniku ze źródłem i tak pilnuje suma kontrolna w bramce.

   3. WYNIK BUDOWY W REPOZYTORIUM. Zwyczajowo `dist/` zostaje poza VCS,
      ale ta aplikacja nie ma kroku wdrożeniowego: `serwer_hub.py` oddaje
      pliki wprost z katalogu roboczego. Gdyby wyniku budowy nie było
      w repozytorium, świeży klon nie wystartowałby bez `npm install`
      i `npm run buduj` — a właśnie tego wymaga ustalenie K-01. Cenę
      (możliwość rozjechania się wyniku ze źródłem) spłaca kontrola
      świeżości w `narzedzia/kontrola-budowy.py`, wpięta w bramkę
      przed rewizją.
   ════════════════════════════════════════════════════════════════════ */
import { defineConfig } from 'vite';
import { budowa } from './vite.pomocnicze.js';

export default defineConfig(budowa({
  wejscie: 'zrodlo/wejscie.js',
  nazwa: 'DanacoPodstawa',
  plik: 'podstawa.js',
  opisZrodla: 'zrodlo/wejscie.js i moduły obok',
}));
