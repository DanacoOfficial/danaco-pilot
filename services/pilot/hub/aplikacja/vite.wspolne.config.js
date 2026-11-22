// Copyright (c) 2026 Danaco Official | Danaco Holding Group Sp. z o.o. All rights reserved.
// Use is subject to license terms: see the LICENSE file or https://www.danaco-group.pl
// https://github.com/DanacoOfficial | support@danaco-group.pl
/* ════════════════════════════════════════════════════════════════════
   BUDOWA WSPÓLNA — Hub i E-Admin
   ════════════════════════════════════════════════════════════════════
   Zawartość wyznacza `hub-czat.js`, ładowany przez obie powłoki: dwa
   parsery bloków sterujących w odpowiedzi modelu oraz formatowanie dat
   (wywoływane niestrzeżenie, więc jego brak wywracał renderowanie
   wiadomości w E-Adminie).

   Czego tu nie ma: warstwy dostępu do danych. Owija `window.fetch`,
   a zachowania sieciowego E-Admina nikt nie mierzył.
   ════════════════════════════════════════════════════════════════════ */
import { defineConfig } from 'vite';
import { budowa } from './vite.pomocnicze.js';

export default defineConfig(budowa({
  wejscie: 'zrodlo/wejscie-wspolne.js',
  nazwa: 'DanacoWspolne',
  plik: 'wspolne.js',
  opisZrodla: 'zrodlo/wejscie-wspolne.js i moduły obok',
}));
