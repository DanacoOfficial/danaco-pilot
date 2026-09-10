/* ═════════════════════════════════════════════════════════════
   DANACO HUB — Warstwa API (LIVE mode)
   Aktywuje się tylko gdy plik jest serwowany przez serwer_hub.py
   (http:// lub https://). Otwarty bezpośrednio (file://) — DEMO.
   ═════════════════════════════════════════════════════════════ */
(function(){
  window.__DANACO_API_BASE__ = location.origin;
  window.__DANACO_API_MODE__ = (location.protocol === 'http:' || location.protocol === 'https:');

  // ── Globalny strażnik sesji: gdy API zwraca 401 (wygasła sesja / wylogowanie),
  //    przekieruj RAZ do /login zamiast zapętlać dziesiątki ponawianych żądań
  //    (audyt: „retry-storm" 53 żądań po 401). Działa centralnie dla wszystkich modułów.
  (function(){
    if(!window.__DANACO_API_MODE__ || window.__danaco401Patched) return;
    window.__danaco401Patched = true;
    var _origFetch = window.fetch.bind(window);
    var _redirecting = false;
    window.fetch = function(){
      var args = arguments;
      return _origFetch.apply(null, args).then(function(r){
        try {
          if(r && r.status === 401 && !_redirecting){
            var inp = args[0];
            var u = (inp && (inp.url || inp)) + '';
            var isData = /\/api\/|\/vault(\.json|-full)|\/pliki\//.test(u);
            if(isData && location.pathname.indexOf('/login') < 0){
              _redirecting = true;
              console.warn('[DANACO] 401 — sesja wygasła, przekierowanie do logowania');
              setTimeout(function(){ try { location.href = '/login'; } catch(_){ window.__danacoUsterka && window.__danacoUsterka(_, 'hub-core.js:29'); } }, 50);
            }
          }
        } catch(_){ window.__danacoUsterka && window.__danacoUsterka(_, 'hub-core.js:32'); }
        return r;
      });
    };
  })();

  window.__loadVaultFromServer = async function(){
    if(!window.__DANACO_API_MODE__) return null;
    try{
      const r = await fetch('/vault.json', {cache:'no-store'});
      if(!r.ok) return null;
      return await r.json();
    }catch(e){ console.warn('[DANACO] vault load failed:', e); return null; }
  };

  window.__saveVaultToServer = async function(vault){
    if(!window.__DANACO_API_MODE__) return false;
    try{
      const r = await fetch('/api/vault', {
        method:'POST',
        headers:{'Content-Type':'application/json'},
        body: JSON.stringify(vault)
      });
      return r.ok;
    }catch(e){ console.warn('[DANACO] vault save failed:', e); return false; }
  };

  window.__patchCaseOnServer = async function(caseId, patch){
    if(!window.__DANACO_API_MODE__) return false;
    try{
      const r = await fetch('/api/case/' + encodeURIComponent(caseId), {
        method:'POST',
        headers:{'Content-Type':'application/json'},
        body: JSON.stringify(patch)
      });
      return r.ok;
    }catch(e){ console.warn('[DANACO] case patch failed:', e); return false; }
  };

  window.__reindexOnServer = async function(){
    if(!window.__DANACO_API_MODE__) return false;
    try{
      const r = await fetch('/api/reindex', {method:'POST'});
      return r.ok;
    }catch(e){ return false; }
  };

  /* Mapowanie: vault.case → wewnętrzny format CASES Huba */
  window.__mapVaultCase = function(vc){
    return {
      id: vc.id || vc.folder,
      folder: vc.folder,
      klient: vc.klient || '—',
      sygnatura: vc.sygnatura || '— do uzupełnienia',
      sad: vc.sad || vc.organ || '— do uzupełnienia',
      organ: vc.organ || null,
      rodzaj: vc.rodzaj || 'Inna',
      rezim: vc.rezim || '—',
      rola: vc.rola || 'pełnomocnik',
      status: vc.status || 'active',
      etap: vc.etap || '—',
      ostatnia_czynnosc: vc.ostatnia_czynnosc || '—',
      liczba_dokumentow: vc.liczba_dokumentow || 0,
      readiness: typeof vc.readiness === 'number' ? vc.readiness : null,
      next_step: vc.next_step || null,
      deadline: vc.deadline || null,
      notes: vc.notes || '',
      // Flaga archiwum (ręczny override operatora) — MUSI przechodzić do UI,
      // inaczej __isArchivedCase wraca do heurystyki po etapie i ignoruje odznaczenie.
      _archived: (typeof vc._archived === 'boolean') ? vc._archived : undefined,
      archived:  (typeof vc.archived  === 'boolean') ? vc.archived  : undefined,
      sprawa_dane: vc.sprawa_dane || null,
      _vault_raw: vc
    };
  };

  /* Mapowanie: vault.dokument → wewnętrzny DOCS, z linkiem do /pliki/ */
  window.__mapVaultDoc = function(vd, caseFolder){
    const parts = (vd.sciezka_wzgledna||'').split('/').map(encodeURIComponent);
    const rel = (caseFolder ? encodeURIComponent(caseFolder) + '/' : '') + parts.join('/');
    return {
      id: vd.id,
      case_id: caseFolder,
      nazwa: vd.nazwa,
      ext: vd.ext,
      rozmiar_kb: vd.rozmiar_kb,
      data: vd.data_modyfikacji,
      cat: vd.cat || 'wlasne',
      url: '/pliki/' + rel,
      sciezka_wzgledna: vd.sciezka_wzgledna
    };
  };

  /* ═════════════════════════════════════════════════════════════
     PAMIĘĆ GET — przeniesiona do zrodlo/dane.js (FUND-04)
     ─────────────────────────────────────────────────────────────
     Do 10 września 2026 stała tu druga pamięć odczytów na window.fetch
     (30 s dla list, 4 s dla vault.json), NAD warstwą z podstawy. Dwie
     pamięci, dwie umowy: ta nie znała `cache: 'reload'`, tamta go honoruje,
     więc świeżość świadomego odświeżenia zależała od tego, która trafiła
     pierwsza. Okna list są dziś w tablicy POLITYKA w zrodlo/dane.js;
     scalanie w locie i unieważnianie po mutacji były tam od początku.
     `__danacoNoCache` i `window.__danacoApiCacheClear` nie miały ani jednego
     wywołującego w całej bazie — nie przeniesiono ich.
     ═════════════════════════════════════════════════════════════ */

  console.debug('[DANACO] API mode:', window.__DANACO_API_MODE__ ? 'LIVE (server)' : 'DEMO (file://)');
})();
