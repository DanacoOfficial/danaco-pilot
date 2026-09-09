/* ═════════════════════════════════════════════════════════════
   DANACO HUB — Persystencja trasy (route persistence) · v2
   ─────────────────────────────────────────────────────────────
   F5 / odświeżenie zawsze wracało na „Pulpit kancelarii".
   Teraz: zapisujemy aktualny widok i przywracamy go po przeładowaniu.

   Podejście v2 (solidniejsze niż v1 — bez wrapowania funkcji):
     • SAVE: snapshot stanu wprost z DOM (która sekcja .active + czy widok
       sprawy) w momencie pagehide / visibilitychange(hidden) / po kliknięciu.
     • RESTORE: po załadowaniu realnego vault wywołujemy window.goTab /
       window.enterCaseView.

   sessionStorage → przeżywa F5 w tej samej karcie; świeże uruchomienie
   aplikacji startuje od Pulpitu. Logo „Danaco Core" czyści trasę.
   ═════════════════════════════════════════════════════════════ */
(function(){
  'use strict';
  const KEY = 'danaco_route';

  // Lista globalnych tabów (sekcje przełączane przez goTab). Sub-sekcje sprawy
  // (np. 'akta-sprawy') NIE są tutaj — rozpoznajemy je przez widok sprawy.
  const GLOBAL_TABS = ['pulpit','sprawy','terminy','kalendarz','akta','notatki','zarzadzenia',
    'biblioteka','materialy-pom','wzory-pism','pisma-robocze','edytor-pism','szablony',
    'skaner','ustawienia','konfiguracja-prompt','pozostale','klienci','analityka'];

  // ── Odczyt aktualnego stanu z DOM ──
  function snapshot(){
    try {
      // Widok sprawy? Jawny marker window.__inCaseView (ustawiany przez enter/exit/switchCaseTab)
      // + CURRENT_CASE. case-view-block jest „widoczny" nawet na Pulpicie (pusty), więc
      // NIE używamy go jako sygnału — tylko jawnej flagi.
      const cc = window.CURRENT_CASE;
      if(window.__inCaseView === true && cc && cc.id){
        const activeCvTab = document.querySelector('.cv-tab.active[data-tabid]');
        const subTab = activeCvTab ? activeCvTab.getAttribute('data-tabid') : 'pulpit-sprawy';
        return { view: 'case', caseId: cc.id, subTab };
      }
      // Widok globalny — aktywna sekcja, której id jest globalnym tabem.
      const activeSections = document.querySelectorAll('.section.active');
      for(const s of activeSections){
        if(GLOBAL_TABS.indexOf(s.id) >= 0) return { view: 'tab', tab: s.id };
      }
      // Fallback: aktywny link w sidebarze
      const link = document.querySelector('.sb-link.active[data-tab]');
      if(link){ const t = link.getAttribute('data-tab'); if(t) return { view: 'tab', tab: t }; }
    } catch(_){ window.__danacoUsterka && window.__danacoUsterka(_, 'hub-route-persist.js:46'); }
    return null;
  }

  function save(){
    const st = snapshot();
    if(!st) return;
    // Nie zapisuj „pulpit" (default) — żeby nie blokować naturalnego startu
    if(st.view === 'tab' && st.tab === 'pulpit'){
      try { sessionStorage.removeItem(KEY); } catch(_){ window.__danacoUsterka && window.__danacoUsterka(_, 'hub-route-persist.js:55'); }
      return;
    }
    try { sessionStorage.setItem(KEY, JSON.stringify(st)); } catch(_){ window.__danacoUsterka && window.__danacoUsterka(_, 'hub-route-persist.js:58'); }
  }

  // ── Zapis na zdarzeniach które poprzedzają reload/zamknięcie ──
  window.addEventListener('pagehide', save);
  window.addEventListener('beforeunload', save);
  document.addEventListener('visibilitychange', () => { if(document.hidden) save(); });
  // Dodatkowo: zapis krótko po każdym kliknięciu (łapie nawigację nawet gdy pagehide zawiedzie)
  let clickT = null;
  document.addEventListener('click', () => {
    clearTimeout(clickT);
    clickT = setTimeout(save, 400);
  }, true);

  // ── Przywracanie ──
  function caseExists(caseId){
    try {
      if(window.__VAULT_BY_FOLDER){
        return Object.values(window.__VAULT_BY_FOLDER).some(vc => (vc.id || vc.folder) === caseId || vc.folder === caseId);
      }
    } catch(_){ window.__danacoUsterka && window.__danacoUsterka(_, 'hub-route-persist.js:78'); }
    return false;
  }

  function restore(){
    let st = null;
    try { st = JSON.parse(sessionStorage.getItem(KEY) || 'null'); } catch(_){ st = null; }
    if(!st) return;

    try {
      if(st.view === 'case' && st.caseId && caseExists(st.caseId) && typeof window.enterCaseView === 'function'){
        window.enterCaseView(st.caseId, st.subTab || 'pulpit-sprawy');
        console.debug('[route] przywrócono sprawę', st.caseId, st.subTab);
      } else if(st.view === 'tab' && st.tab && st.tab !== 'pulpit' && typeof window.goTab === 'function'){
        window.goTab(st.tab);
        console.debug('[route] przywrócono zakładkę', st.tab);
      }
    } catch(e){ console.warn('[route] restore', e); }
  }

  // Czekaj aż REALNY vault (__VAULT_BY_FOLDER z hub-nav) się załaduje.
  (function waitAndRestore(n){
    const realVault = window.__VAULT_BY_FOLDER && Object.keys(window.__VAULT_BY_FOLDER).length;
    const fnReady = (typeof window.goTab === 'function' && typeof window.enterCaseView === 'function');
    if(realVault && fnReady){
      setTimeout(restore, 250);
      return;
    }
    if(n > 80){ if(fnReady) restore(); return; }
    setTimeout(() => waitAndRestore(n + 1), 250);
  })(0);

  window.__danacoClearRoute = function(){ try { sessionStorage.removeItem(KEY); } catch(_){ window.__danacoUsterka && window.__danacoUsterka(_, 'hub-route-persist.js:110'); } };
  console.debug('[DANACO route-persist v2] ready');
})();
