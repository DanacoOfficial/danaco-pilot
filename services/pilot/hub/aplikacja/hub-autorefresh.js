// Copyright (c) 2026 Danaco Official | Danaco Holding Group Sp. z o.o. All rights reserved.
// Use is subject to license terms: see the LICENSE file or https://www.danaco-group.pl
// https://github.com/DanacoOfficial | support@danaco-group.pl
/* ═════════════════════════════════════════════════════════════
   DANACO HUB — Auto-refresh / live sync
   ─────────────────────────────────────────────────────────────
   Eliminuje konieczność ręcznego F5 po każdej akcji.
   Mechanizmy:
     1) Globalna funkcja __danacoReload() — re-fetch vault + re-render
     2) Hook na fetch() — po każdym mutującym POST/PUT/PATCH/DELETE
        do /api/case|skaner|reindex|claude|lex|artefakt|auth|engine
        wywołuje reload z lekkim debounce.
     3) Auto-refresh przy visibilitychange / focus okna.
     4) Periodyczny backstop co 20 s (tylko gdy karta widoczna).
     5) Hash-based change detection — jeśli vault.json się nie zmienił,
        renderery nie odpalają się niepotrzebnie.
   ═════════════════════════════════════════════════════════════ */
(function(){
  'use strict';

  // Stan
  let _lastVaultSig = null;     // hash zawartości vault.json (do detekcji zmian)
  let _reloadInFlight = false;  // anti-thrash flag
  let _pendingReason = null;    // jeśli reload toczy się, kolejny request jest "zapisany"
  let _lastReloadTs = 0;

  function _sig(obj){
    // Sygnatura zmian: PRAWDZIWY hash (djb2) treści widoku, nie sama długość.
    // Śledzi też stan OCR dokumentów (ocr_status, ma_tekst, tekst.length) żeby
    // wykryć zmiany po _case_doc_ocr — wcześniej nie zmieniało to sygnatury.
    try {
      const arr = (obj && obj.cases) || [];
      const parts = arr.map(c => {
        // Hash stanu dokumentów (OCR, ilość, ostatnia zmiana)
        const docsHash = (c.dokumenty || []).map(d =>
          (d.id||d.nazwa||'') + '|' + (d.ocr_status||d.status||'') + '|' + (d.ma_tekst?'1':'0') + '|' + ((d.tekst||'').length) + '|' + (d._reindexed_at||d._uploaded_at||'')
        ).join(';');
        // C-02: bramka audytu serializowana po TREŚCI (werdykt PASS/FAIL per klucz),
        // nie jako stały [object Object] — zmiana werdyktu odświeża pulpit.
        const gateHash = Object.entries(c.audyt_gate || {}).map(([k, v]) =>
          k + ':' + (v && v.pass != null ? (v.pass ? 'P' : 'F') : ((v && v.status) || v))
        ).sort().join(',');
        // B-08: lekki hash treści terminów (data/status/typ), nie sama długość —
        // edycja istniejącego terminu też odświeża widok.
        const terminyHash = (c.terminy || []).map(t =>
          (t.data_uplywu || t.data || '') + '|' + (t.status || '') + '|' + (t.typ || t.rodzaj || '')
        ).join(';');
        return [
          c.folder || c.id,
          c._updated_at || c._reindexed_at || c.zaktualizowano || '',
          (c.dokumenty || []).length,
          terminyHash,
          (c.todo || []).length,
          c.termin || '',
          c.etap || '',
          c.status || '',
          c._priority === true ? 'P1' : '',
          c.portal_doreczenia === true ? 'PD' : '',
          gateHash,
          (c.artefakty || []).length,
          c.liczba_artefaktow || 0,
          docsHash
        ].join('|');
      });
      const s = parts.join('\n');
      let h = 5381;
      for(let i = 0; i < s.length; i++){ h = ((h << 5) + h + s.charCodeAt(i)) | 0; }
      return h + ':' + s.length + ':' + arr.length;
    } catch(_) { return Math.random().toString(36); }
  }

  function _safeCall(name, ...args){
    try {
      const fn = window[name];
      if(typeof fn === 'function') return fn(...args);
    } catch(e){ console.warn('[autorefresh] '+name+':', e); }
  }

  // Czy użytkownik aktualnie edytuje pole tekstowe / textarea / contentEditable?
  // Jeśli tak — pomijamy heavy DOM-rerendery, żeby nie wyrzucało focusu i nie kasowało wpisanego tekstu.
  function _userIsEditing(){
    try {
      const ae = document.activeElement;
      if(!ae) return false;
      const tag = (ae.tagName || '').toUpperCase();
      if(tag === 'INPUT'){
        const t = (ae.type || 'text').toLowerCase();
        // checkbox/radio/button NIE są edycją tekstową — można odświeżać
        if(['checkbox','radio','button','submit','reset','file'].includes(t)) return false;
        return true;
      }
      if(tag === 'TEXTAREA') return true;
      if(ae.isContentEditable) return true;
      // Modal otwarty z polami — pomiń. Obejmuje także modale tworzone dynamicznie
      // (id kończące się na "-modal", np. #zlecenia-modal) i dowolne contentEditable w modalu.
      const modalOpen = document.querySelector(
        '.modal-back:not([style*="none"]), .docs-modal-back, .ced-modal, [id$="-modal"], .hub-modal');
      if(modalOpen && modalOpen.querySelector('input, textarea, [contenteditable="true"]')) return true;
    } catch(_){ window.__danacoUsterka && window.__danacoUsterka(_, 'hub-autorefresh.js:96'); }
    return false;
  }

  function _renderAll(reason){
    const editing = _userIsEditing();
    // Sidebar — lekkie, nie odbiera focusu
    _safeCall('__renderSidebarCases');
    _safeCall('__odswiezCounters');
    _safeCall('__updateCounters');

    if(editing){
      // Tylko event — heavy rerendery pomijamy żeby nie zniszczyć input/textarea
      try { window.dispatchEvent(new CustomEvent('danaco-vault-changed', {detail:{reason, skipped:'editing'}})); } catch(_){ window.__danacoUsterka && window.__danacoUsterka(_, 'hub-autorefresh.js:109'); }
      return;
    }

    // Pulpit kancelarii (jeśli widoczny — renderer sam to sprawdza wewn.)
    _safeCall('renderPulpitDashboard');
    _safeCall('renderPulpitOperacyjny');
    _safeCall('renderBanner');
    // Pulpit sprawy (jeśli na widoku sprawy)
    _safeCall('renderPulpitSprawy');
    _safeCall('renderCaseViewHeader');
    // Listy
    _safeCall('renderAkta');
    _safeCall('renderDocs');
    _safeCall('renderTerminy');
    _safeCall('renderTerminyLive');
    _safeCall('renderCalendar');
    _safeCall('renderKalendarzLive');
    _safeCall('renderNotatki');
    _safeCall('renderZarz');
    _safeCall('renderCases');
    _safeCall('renderAlertBoard');
    _safeCall('renderFakty');
    _safeCall('renderGates');
    // Hub-case-sections: aktywna sekcja sprawy
    try {
      if(window.__caseSectionRenderers){
        const activeBtn = document.querySelector('.cv-tab.active[data-tab], .case-tab.active[data-tab]');
        const tab = activeBtn && activeBtn.dataset.tab;
        const fn = tab && window.__caseSectionRenderers[tab];
        if(typeof fn === 'function') fn();
      }
    } catch(_){ window.__danacoUsterka && window.__danacoUsterka(_, 'hub-autorefresh.js:141'); }
    // Event dla skryptów subskrybujących
    try { window.dispatchEvent(new CustomEvent('danaco-vault-changed', {detail:{reason}})); } catch(_){ window.__danacoUsterka && window.__danacoUsterka(_, 'hub-autorefresh.js:143'); }
  }

  async function _doReload(reason){
    if(_reloadInFlight){
      _pendingReason = reason;
      return false;
    }
    _reloadInFlight = true;
    try {
      // Odświeżanie cykliczne ma dostać stan świeży, nie zapamiętany —
      // `cache: 'reload'` omija pamięć zrodlo/dane.js. Wyjątek: „init",
      // półtorej sekundy po starcie. Magazyn wczytano przed chwilą, więc
      // przeładowanie z pominięciem pamięci szło po sieci drugi raz (269 KiB)
      // w co trzecim starcie — zależnie od tego, czy pierwsze pobranie zdążyło
      // się skończyć. Bez dyrektywy dostaje kopię sprzed chwili albo dołącza
      // do pobrania w toku, a sygnaturę startową ustawia tak samo.
      const opcje = reason === 'init' ? {} : {cache:'reload'};
      const r = await fetch('/vault.json?v='+Date.now(), opcje);
      if(!r.ok) return false;
      const v = await r.json();
      const sig = _sig(v);
      if(sig === _lastVaultSig && reason !== 'force'){
        // Brak zmian — nie odpalamy rerenderingu
        return false;
      }
      _lastVaultSig = sig;
      // Update window.__VAULT_BY_FOLDER
      const m = {};
      (v.cases||[]).forEach(vc => { m[vc.folder] = vc; });
      window.__VAULT_BY_FOLDER = m;
      // Update CASES (global) jeśli istnieje mapCase
      try {
        if(typeof window.CASES !== 'undefined' && Array.isArray(window.CASES) && typeof window.mapCase === 'function'){
          window.CASES.length = 0;
          (v.cases||[]).forEach(vc => window.CASES.push(window.mapCase(vc)));
        }
      } catch(_){ window.__danacoUsterka && window.__danacoUsterka(_, 'hub-autorefresh.js:172'); }
      // Render
      _renderAll(reason);
      _lastReloadTs = Date.now();
      console.debug('[autorefresh] reloaded:', reason, '·', (v.cases||[]).length, 'spraw');
      return true;
    } catch(e){
      console.warn('[autorefresh] reload failed:', e);
      return false;
    } finally {
      _reloadInFlight = false;
      if(_pendingReason){
        const r = _pendingReason; _pendingReason = null;
        setTimeout(() => _doReload(r), 50);
      }
    }
  }

  // Publiczne API
  window.__danacoReload = function(reason){
    return _doReload(reason || 'manual');
  };
  // Wymusza pełny refresh nawet jeśli sygnatura się nie zmieniła
  window.__danacoForceReload = function(reason){
    _lastVaultSig = null;
    return _doReload((reason || 'manual') + '-forced');
  };

  // ── 1) Hook na fetch() — po mutujących wywołaniach ─────────────
  // Skrypt ten wstrzykuje się PO załadowaniu zwykłego fetch, więc owijamy oryginał.
  const _origFetch = window.fetch.bind(window);
  window.fetch = function(input, init){
    const promise = _origFetch(input, init);
    try {
      const url = typeof input === 'string' ? input : (input && input.url) || '';
      const method = ((init && init.method) || (input && input.method) || 'GET').toUpperCase();
      const isMutating = /^(POST|PUT|PATCH|DELETE)$/.test(method);
      // Pełna lista endpointów mutujących stan widoczny w UI. Brakowało:
      // biblioteka, szablony, inbox (zlecenia mostu), kosz, integralnosc, backupy, vault.
      const isInteresting = /\/api\/(case|skaner|reindex|claude|lex|artefakt|auth\/pin|engine|settings|biblioteka|szablony|inbox|kosz|integralnosc|backupy|vault)/i.test(url);
      const isVaultRead = /\/vault\.json/i.test(url);
      if(isMutating && isInteresting && !isVaultRead){
        // Wykryj operacje które mogą powrócić z 202 (OCR, upload, reindex)
        // lub mieć opóźniony efekt — dla nich użyj forceReload po dłuższym debounce.
        const isSlowOp = /\/(ocr|upload|reindex|skaner)/i.test(url);
        promise.then(r => {
          if(r && (r.status >= 200 && r.status < 300)){
            const key = 'after:'+method+' '+url.split('?')[0].replace(/^.*\/api\//,'/api/');
            if(isSlowOp){
              // Krótki reload natychmiast (UI feedback), a potem force po 1.5s gdy serwer skończy
              setTimeout(() => _doReload(key), 300);
              setTimeout(() => { _lastVaultSig = null; _doReload(key+'-force'); }, 1800);
            } else {
              setTimeout(() => _doReload(key), 250);
            }
          }
        }).catch(()=>{});
      }
    } catch(_){ window.__danacoUsterka && window.__danacoUsterka(_, 'hub-autorefresh.js:230'); }
    return promise;
  };

  // ── 2) visibilitychange / focus ────────────────────────────────
  document.addEventListener('visibilitychange', () => {
    if(!document.hidden) _doReload('visibility-visible');
  });
  window.addEventListener('focus', () => {
    if(Date.now() - _lastReloadTs > 2000) _doReload('window-focus');
  });

  // ── 3) Periodyczny backstop ────────────────────────────────────
  setInterval(() => {
    if(document.hidden) return;
    if(Date.now() - _lastReloadTs < 18000) return;
    _doReload('interval');
  }, 20000);

  // ── 4) Init: ustaw sygnaturę startową (żeby pierwszy reload nie był no-op)
  // Po załadowaniu strony — pierwsze odświeżenie wymuszone.
  function init(){
    setTimeout(() => _doReload('init'), 1500);
  }
  if(document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();

  console.debug('[DANACO autorefresh] ready · fetch hook, visibility, interval, force API');
})();
