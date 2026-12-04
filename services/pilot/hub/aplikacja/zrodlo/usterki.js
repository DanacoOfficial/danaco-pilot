// Copyright (c) 2026 Danaco Official | Danaco Holding Group Sp. z o.o. All rights reserved.
// Use is subject to license terms: see the LICENSE file or https://www.danaco-group.pl
// https://github.com/DanacoOfficial | support@danaco-group.pl
/* ════════════════════════════════════════════════════════════════════
   DZIENNIK USTEREK — moduł
   ════════════════════════════════════════════════════════════════════
   390 bloków `catch` w warstwie Hub nie robiło nic: awaria była
   połykana bez śladu, więc obraz działającej aplikacji bywał pozorny
   (ustalenie K-07 audytu frontendu z 2026-09-09).

   Moduł nie zmienia przebiegu programu — zamienia ciszę na zapis.
   Blok, który wcześniej milczał, oddaje wyjątek do dziennika; dziennik
   trzyma ostatnie 200 wpisów w pamięci. Do interfejsu nic nie trafia,
   bo część tych wyjątków jest spodziewana (brak elementu w widoku,
   który jeszcze się nie zamontował) i powiadomienie o każdym zasypałoby
   operatora.

   Awarie NIEobsłużone — wyjątek poza try i odrzucona obietnica bez
   `catch` — idą tą samą drogą, ale z wagą „nieobsłużona".

   Nazwy globalne (`window.__danacoUsterka`, `window.__danacoUsterki`)
   nadaje warstwa zgodności — patrz `zgodnosc.js`.
   ════════════════════════════════════════════════════════════════════ */

const POJEMNOSC = 200;
const dziennik = [];

export function zapisz(waga, blad, miejsce){
  try {
    const wpis = {
      czas: new Date().toISOString(),
      waga: waga,
      miejsce: miejsce || '—',
      rodzaj: (blad && blad.name) || typeof blad,
      tresc: String((blad && blad.message) || blad || '').slice(0, 300),
      slad: (blad && blad.stack) ? String(blad.stack).split('\n').slice(0, 4).join(' | ') : '',
    };
    dziennik.push(wpis);
    if(dziennik.length > POJEMNOSC) dziennik.shift();
    if(waga === 'nieobsluzona') console.warn('[usterka]', wpis.miejsce, wpis.tresc);
    else console.debug('[usterka]', wpis.miejsce, wpis.tresc);
  } catch(e){ /* dziennik nie może wywrócić aplikacji */ }
}

/* Wywoływane z bloków `catch`, które wcześniej były puste. */
export function usterka(blad, miejsce){
  zapisz('pominieta', blad, miejsce);
}

/* Wgląd operatora i narzędzi kontrolnych. */
export function usterki(ile){
  return dziennik.slice(-(ile || POJEMNOSC));
}

/* Przechwycenie awarii nieobsłużonych. Wołane raz, z punktu wejścia. */
export function zainstaluj(){
  window.addEventListener('error', function(e){
    zapisz('nieobsluzona', e.error || e.message, (e.filename || '') + ':' + (e.lineno || 0));
  });
  window.addEventListener('unhandledrejection', function(e){
    zapisz('nieobsluzona', e.reason, 'obietnica bez catch');
  });
}
