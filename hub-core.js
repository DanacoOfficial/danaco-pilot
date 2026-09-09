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
     CACHE GET + DEDUPLIKACJA ŻĄDAŃ (problem 2 — wydajność)
     ─────────────────────────────────────────────────────────────
     Te same zapytania (/api/szablony, /api/skaner/uploads, /api/lex/items,
     /api/biblioteka/list, vault.json?v=...) były powtarzane 7–8× przy każdej
     nawigacji. Warstwa poniżej owija window.fetch (hub-core.js ładuje się
     PIERWSZY, więc jest najgłębiej w łańcuchu hooków — hub-autorefresh i
     hub-ux owijają już wersję z cache):
       • cache w pamięci z TTL: 30 s dla list API, 4 s dla vault.json
         (krótki TTL, żeby autorefresh nadal szybko wykrywał zmiany z zewnątrz),
       • deduplikacja w locie: równoległe identyczne GET-y dzielą jeden fetch,
       • inwalidacja: KAŻDY POST/PUT/PATCH/DELETE na /api/ lub /vault czyści
         cały cache GET (świeżość vault po zapisach gwarantowana),
       • ominięcie: fetch(url, {__danacoNoCache:true}) albo
         window.__danacoApiCacheClear().
     Klucz cache normalizuje cache-busting ?v=123 (vault.json?v=… → vault.json),
     dzięki czemu seria odczytów vault w jednym przebiegu nawigacji trafia
     w cache mimo różnych stempli.
     ═════════════════════════════════════════════════════════════ */
  (function(){
    if(!window.__DANACO_API_MODE__) return;
    const TTL_API   = 30000;  // listy API
    const TTL_VAULT = 4000;   // vault.json — krótko, by nie opóźniać autorefresh
    const CACHEABLE = /^\/(api\/(szablony(\?|$)|skaner\/uploads|lex\/items|biblioteka\/list)|vault\.json)/;
    const cache    = new Map();  // key -> {t, ttl, resp}
    const inflight = new Map();  // key -> Promise<Response>

    function urlKey(u){
      // ścieżka względna + normalizacja bustingu v=<cyfry>
      let s = String(u || '');
      try { if(/^https?:/i.test(s)) s = new URL(s).pathname + new URL(s).search; } catch(_){ window.__danacoUsterka && window.__danacoUsterka(_, 'hub-core.js:155'); }
      s = s.replace(/([?&])v=\d+(&|$)/, (m, a, b) => (b === '&' ? a : '')).replace(/[?&]$/, '');
      return s;
    }

    window.__danacoApiCacheClear = function(){ cache.clear(); };

    const _bazowyFetch = window.fetch.bind(window);
    window.fetch = function(input, init){
      let url = '', method = 'GET';
      try {
        url = typeof input === 'string' ? input : (input && input.url) || '';
        method = ((init && init.method) || (input && input.method) || 'GET').toUpperCase();
      } catch(_){ window.__danacoUsterka && window.__danacoUsterka(_, 'hub-core.js:168'); }

      // Mutacje: przepuść + wyczyść cache GET (przed i po), żeby kolejne odczyty były świeże.
      if(method !== 'GET'){
        if(/^(POST|PUT|PATCH|DELETE)$/.test(method) && /\/api\/|\/vault/.test(url)){
          cache.clear();
          const p = _bazowyFetch(input, init);
          p.then(() => cache.clear(), () => cache.clear());
          return p;
        }
        return _bazowyFetch(input, init);
      }

      const key = urlKey(url);
      if(!CACHEABLE.test(key) || (init && init.__danacoNoCache)) return _bazowyFetch(input, init);

      const ttl = key.indexOf('/vault.json') === 0 ? TTL_VAULT : TTL_API;
      const now = Date.now();
      const hit = cache.get(key);
      if(hit && (now - hit.t) < hit.ttl){
        return Promise.resolve(hit.resp.clone());
      }
      if(inflight.has(key)){
        return inflight.get(key).then(r => r.clone());
      }
      const p = _bazowyFetch(input, init).then(r => {
        inflight.delete(key);
        if(r.ok) cache.set(key, {t: Date.now(), ttl: ttl, resp: r.clone()});
        return r;
      }, e => { inflight.delete(key); throw e; });
      inflight.set(key, p);
      return p.then(r => r.clone());
    };
    console.debug('[DANACO] cache GET aktywny (TTL 30s API / 4s vault, dedup in-flight, inwalidacja po mutacjach)');
  })();

  console.debug('[DANACO] API mode:', window.__DANACO_API_MODE__ ? 'LIVE (server)' : 'DEMO (file://)');
})();
