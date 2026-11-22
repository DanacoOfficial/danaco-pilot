// Copyright (c) 2026 Danaco Official | Danaco Holding Group Sp. z o.o. All rights reserved.
// Use is subject to license terms: see the LICENSE file or https://www.danaco-group.pl
// https://github.com/DanacoOfficial | support@danaco-group.pl
/* ════════════════════════════════════════════════════════════════════
   PAMIĘĆ TRASY — moduł
   ════════════════════════════════════════════════════════════════════
   F5 zawsze wracało na „Pulpit kancelarii", niezależnie od tego, gdzie
   operator był chwilę wcześniej. Moduł zapisuje bieżący widok i wraca
   do niego po przeładowaniu.

   Stan czytany jest z DOM (która sekcja ma klasę `active`, czy trwa
   widok sprawy), nie z owinięcia cudzych funkcji — owinięcie zależało
   od kolejności ładowania i psuło się przy każdej zmianie w powłoce.

   `sessionStorage`, nie `localStorage`: trasa ma przeżyć F5 w tej samej
   karcie, a świeże uruchomienie aplikacji ma zaczynać od Pulpitu.

   Kolejność ładowania nie ma tu znaczenia: przywracanie czeka w pętli,
   aż pojawi się prawdziwy magazyn (`window.__VAULT_BY_FOLDER`) i obie
   funkcje nawigacji. Dlatego moduł mógł wejść do podstawy, choć jako
   klasyczny skrypt stał niemal na końcu powłoki.

   Nazwę globalną (`window.__danacoClearRoute`) nadaje `zgodnosc.js` —
   woła ją sygnet „Danaco Core", żeby powrót na Pulpit był świadomy.
   ════════════════════════════════════════════════════════════════════ */

const KLUCZ = 'danaco_route';

/* Sekcje przełączane przez `goTab`. Podsekcje karty sprawy (np.
   „akta-sprawy") NIE są tutaj — rozpoznaje je widok sprawy. */
const ZAKLADKI = ['pulpit', 'sprawy', 'terminy', 'kalendarz', 'akta', 'notatki',
  'zarzadzenia', 'biblioteka', 'materialy-pom', 'wzory-pism', 'pisma-robocze',
  'edytor-pism', 'szablony', 'skaner', 'ustawienia', 'konfiguracja-prompt',
  'pozostale', 'klienci', 'analityka'];

/* Odczyt bieżącego stanu z drzewa dokumentu. */
export function migawka(){
  try {
    // Widok sprawy rozpoznajemy po jawnej fladze, nie po widoczności
    // `case-view-block` — ten jest „widoczny" także na Pulpicie, pusty.
    const sprawa = window.CURRENT_CASE;
    if(window.__inCaseView === true && sprawa && sprawa.id){
      const zakladka = document.querySelector('.cv-tab.active[data-tabid]');
      return {
        view: 'case',
        caseId: sprawa.id,
        subTab: zakladka ? zakladka.getAttribute('data-tabid') : 'pulpit-sprawy',
      };
    }
    for(const sekcja of document.querySelectorAll('.section.active')){
      if(ZAKLADKI.indexOf(sekcja.id) >= 0) return { view: 'tab', tab: sekcja.id };
    }
    const lacze = document.querySelector('.sb-link.active[data-tab]');
    if(lacze){
      const t = lacze.getAttribute('data-tab');
      if(t) return { view: 'tab', tab: t };
    }
  } catch(e){
    if(window.__danacoUsterka) window.__danacoUsterka(e, 'trasa.js:migawka');
  }
  return null;
}

export function zapisz(){
  const stan = migawka();
  if(!stan) return;
  // Pulpit jest stanem domyślnym — zapisany blokowałby naturalny start.
  if(stan.view === 'tab' && stan.tab === 'pulpit'){ wyczysc(); return; }
  try {
    sessionStorage.setItem(KLUCZ, JSON.stringify(stan));
  } catch(e){
    if(window.__danacoUsterka) window.__danacoUsterka(e, 'trasa.js:zapisz');
  }
}

export function wyczysc(){
  try {
    sessionStorage.removeItem(KLUCZ);
  } catch(e){
    if(window.__danacoUsterka) window.__danacoUsterka(e, 'trasa.js:wyczysc');
  }
}

export function odczytaj(){
  try {
    return JSON.parse(sessionStorage.getItem(KLUCZ) || 'null');
  } catch(e){
    return null;
  }
}

function sprawaIstnieje(id){
  try {
    if(window.__VAULT_BY_FOLDER){
      return Object.values(window.__VAULT_BY_FOLDER)
        .some(vc => (vc.id || vc.folder) === id || vc.folder === id);
    }
  } catch(e){
    if(window.__danacoUsterka) window.__danacoUsterka(e, 'trasa.js:sprawaIstnieje');
  }
  return false;
}

export function przywroc(){
  const stan = odczytaj();
  if(!stan) return;
  try {
    if(stan.view === 'case' && stan.caseId && sprawaIstnieje(stan.caseId)
       && typeof window.enterCaseView === 'function'){
      window.enterCaseView(stan.caseId, stan.subTab || 'pulpit-sprawy');
    } else if(stan.view === 'tab' && stan.tab && stan.tab !== 'pulpit'
       && typeof window.goTab === 'function'){
      window.goTab(stan.tab);
    }
  } catch(e){
    console.warn('[trasa] przywracanie przerwane:', e);
  }
}

/* Wołane raz, z punktu wejścia. */
export function zainstaluj(){
  window.addEventListener('pagehide', zapisz);
  window.addEventListener('beforeunload', zapisz);
  document.addEventListener('visibilitychange', () => { if(document.hidden) zapisz(); });
  // Zapis krótko po kliknięciu łapie nawigację także wtedy, gdy `pagehide`
  // zawiedzie — na części przeglądarek mobilnych nie dochodzi.
  let poKlikniecu = null;
  document.addEventListener('click', () => {
    clearTimeout(poKlikniecu);
    poKlikniecu = setTimeout(zapisz, 400);
  }, true);

  // Przywracanie czeka na PRAWDZIWY magazyn — nie na sam fakt, że obiekt
  // istnieje. Do 20 sekund, potem próba mimo wszystko.
  (function czekaj(proba){
    const magazyn = window.__VAULT_BY_FOLDER
      && Object.keys(window.__VAULT_BY_FOLDER).length;
    const gotowe = typeof window.goTab === 'function'
      && typeof window.enterCaseView === 'function';
    if(magazyn && gotowe){ setTimeout(przywroc, 250); return; }
    if(proba > 80){ if(gotowe) przywroc(); return; }
    setTimeout(() => czekaj(proba + 1), 250);
  })(0);
}
