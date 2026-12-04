// Copyright (c) 2026 Danaco Official | Danaco Holding Group Sp. z o.o. All rights reserved.
// Use is subject to license terms: see the LICENSE file or https://www.danaco-group.pl
// https://github.com/DanacoOfficial | support@danaco-group.pl
/* ════════════════════════════════════════════════════════════════════
   PUNKT WEJŚCIA PODSTAWY — Danaco Hub
   ════════════════════════════════════════════════════════════════════
   Jeden punkt wejścia łańcucha budowy (paczka FUND-02). Zbiera cztery
   moduły podstawy, które wcześniej były czterema osobnymi znacznikami
   `<script>` w powłoce, i wystawia je reszcie aplikacji przez warstwę
   zgodności.

   Wynik budowy jest KLASYCZNYM skryptem (IIFE), nie modułem: znacznik
   `<script type="module">` jest odroczony i wykonałby się dopiero po
   wszystkich 36 skryptach powłoki, a te wołają `window.__danacoUsterka`
   i `window.__danacoData` w trakcie własnego wykonania. Podstawa musi
   stać przed nimi, więc wchodzi tak jak dotąd — zwykłym znacznikiem
   u góry dokumentu.

   Kolejność uruchomienia nie jest dowolna:
     1. dziennik usterek — żeby awaria kolejnych kroków miała gdzie trafić;
     2. warstwa dostępu do danych — musi owinąć `window.fetch`, zanim
        którykolwiek skrypt powłoki wykona pierwsze żądanie;
     3. nazwy globalne — zanim skrypty powłoki zaczną je wołać;
     4. dostępność — działa na gotowym drzewie, więc czeka na DOMContentLoaded;
     5. pamięć trasy — zapisuje na zdarzeniach wyjścia, a przywraca dopiero
        wtedy, gdy pojawi się magazyn i obie funkcje nawigacji, więc może
        wystartować równie dobrze tutaj, co na końcu powłoki;
     6. gesty pulpitu sprawy — wstawiają własny arkusz i czekają w pętli
        na funkcje, które owijają.
   ════════════════════════════════════════════════════════════════════ */

import { zainstaluj as usterkiZainstaluj } from './usterki.js';
import { zainstaluj as daneZainstaluj } from './dane.js';
import { zainstaluj as dostepnoscZainstaluj } from './dostepnosc.js';
import { zainstaluj as trasaZainstaluj } from './trasa.js';
import { zainstaluj as dragZainstaluj } from './drag.js';
import { nadajNazwyGlobalne } from './zgodnosc.js';

usterkiZainstaluj();
daneZainstaluj();
nadajNazwyGlobalne();
dostepnoscZainstaluj();
trasaZainstaluj();
dragZainstaluj();
