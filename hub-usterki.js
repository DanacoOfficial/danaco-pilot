/* ════════════════════════════════════════════════════════════════════
   DANACO HUB — DZIENNIK USTEREK
   ════════════════════════════════════════════════════════════════════
   390 bloków `catch` w warstwie Hub nie robiło nic: awaria była
   połykana bez śladu, więc obraz działającej aplikacji bywał pozorny
   (ustalenie K-07 audytu frontendu z 2026-09-09).

   Ten moduł nie zmienia przebiegu programu — zamienia ciszę na zapis.
   Blok, który wcześniej milczał, oddaje wyjątek do dziennika; dziennik
   trzyma ostatnie 200 wpisów w pamięci i wystawia je pod
   `window.__danacoUsterki()`. Do interfejsu nic nie trafia, bo część
   tych wyjątków jest spodziewana (brak elementu w widoku, który jeszcze
   się nie zamontował) i powiadomienie o każdym zasypałoby operatora.

   Awarie NIEobsłużone — wyjątek poza try i odrzucona obietnica bez
   `catch` — idą tą samą drogą, ale z wagą „nieobsłużona".
   ════════════════════════════════════════════════════════════════════ */
(function(){
  'use strict';

  const POJEMNOSC = 200;
  const dziennik = [];

  function zapisz(waga, blad, miejsce){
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
  window.__danacoUsterka = function(blad, miejsce){
    zapisz('pominieta', blad, miejsce);
  };

  /* Wgląd operatora i narzędzi kontrolnych. */
  window.__danacoUsterki = function(ile){
    return dziennik.slice(-(ile || POJEMNOSC));
  };

  window.addEventListener('error', function(e){
    zapisz('nieobsluzona', e.error || e.message, (e.filename || '') + ':' + (e.lineno || 0));
  });

  window.addEventListener('unhandledrejection', function(e){
    zapisz('nieobsluzona', e.reason, 'obietnica bez catch');
  });
})();
