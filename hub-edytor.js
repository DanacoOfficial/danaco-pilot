/* ═════════════════════════════════════════════════════════════
   DANACO HUB — Edytor pism + Szablony + Ustawienia + Analityka
   ─────────────────────────────────────────────────────────────
   4 moduły w jednym pliku (wszystkie korzystają z tych samych
   API helpers).
   STUDIO×HARVEY (PROD-STUDIO-1/2, sekcja na końcu pliku):
   migawki dokumentu (LIFO ≤ 20) dla „Cofnij" kart czatu, trwałe
   znaczniki zakresu data-studio-frag (span/div w contenteditable),
   edytorStudioZastapFragment + cofanie/akceptacja per fragment,
   pływające menu zaznaczenia (Popraw/Przeredaguj/Rozwiń/Skróć/
   ton urzędowy/prawnie/własne polecenie/Cytuj w czacie) — polecenia
   fragmentów idą automatycznie do czatu (__DANACO_HARVEY__).
   ═════════════════════════════════════════════════════════════ */
(function(){
  'use strict';

  const API = window.__DANACO_API_BASE__ || location.origin;
  const LIVE = window.__DANACO_API_MODE__;

  /* Wartość idąca do ŁAŃCUCHA JAVASCRIPT wewnątrz atrybutu zdarzenia.
     Zamiana na encje tego nie zabezpiecza: przeglądarka rozkodowuje
     encje, zanim JavaScript zobaczy łańcuch, więc apostrof w danych
     zamyka literał. Patrz zrodlo/wartosci-html.js. */
  const jsA = (wartosc) => (typeof window.__danacoWLancuchuJs === 'function')
    ? window.__danacoWLancuchuJs(wartosc) : esc(wartosc);
  function esc(s){ return String(s==null?'':s).replace(/[&<>"]/g, c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c])); }
  function toast(msg, kind){ if(typeof window.toast === 'function'){ window.toast(msg, kind||'ok'); return; } console.debug('[DANACO]', kind||'info', msg); }

  // apiGet zapamiętuje status ostatniej odpowiedzi (apiGet.lastStatus), żeby wywołujący
  // mógł odróżnić 401 (sesja wygasła) / 404 (brak zasobu) / błąd sieci od "brak danych".
  // Wcześniej każdy błąd HTTP był po cichu zamieniany na null i UI pokazywał mylące komunikaty.
  async function apiGet(url){
    if(!LIVE) return null;
    try {
      const r = await fetch(API+url, {cache:'no-store'});
      apiGet.lastStatus = r.status;
      if(!r.ok){ console.warn('apiGet HTTP', r.status, url); return null; }
      return await r.json();
    }
    catch(e){ apiGet.lastStatus = 0; console.warn('apiGet', url, e); return null; }
  }
  async function apiPost(url, body){
    if(!LIVE){ toast('Tryb DEMO — brak zapisu','warn'); return null; }
    try {
      const r = await fetch(API+url, {method:'POST', headers:{'Content-Type':'application/json'}, body: JSON.stringify(body||{})});
      if(!r.ok){ toast('HTTP '+r.status,'warn'); return null; }
      return await r.json();
    } catch(e){ toast('Błąd: '+e.message,'warn'); return null; }
  }
  async function apiDelete(url){
    if(!LIVE) return null;
    try { const r = await fetch(API+url, {method:'DELETE'}); if(!r.ok) return null; return await r.json(); }
    catch(e){ return null; }
  }

  function getCaseList(){
    if(window.__VAULT_BY_FOLDER) return Object.values(window.__VAULT_BY_FOLDER);
    try { if(typeof CASES !== 'undefined') return CASES; } catch(e){ window.__danacoUsterka && window.__danacoUsterka(e, 'hub-edytor.js:52'); }
    return [];
  }

  // ═════════════════════════════════════════════════════════════
  //  SIDEBAR COUNTERS — liczniki w bocznym menu
  //  Jedno źródło prawdy: vault (przez getCaseList) + localStorage.
  //  Każdy badge odzwierciedla REALNĄ zawartość systemu — nie mock,
  //  nie dane "tylko aktualnej sprawy" i nie hardcode.
  // ═════════════════════════════════════════════════════════════
  function __todayISO(){ return new Date().toISOString().slice(0,10); }

  // Sprawy = liczba aktywnych spraw w vault.
  function policzSprawy(){
    try { return getCaseList().length; } catch(e){ return 0; }
  }

  // Dokumenty = suma vault.cases[].dokumenty + uploadów ze skanera (przypisanych i nieprzypisanych).
  // Sidebar musi się zgadzać z widokiem sekcji Dokumenty (#akta), który scala oba źródła w hub-docs.js.
  function policzDokumenty(){
    let n = 0;
    try {
      for(const vc of getCaseList()){
        n += (vc.dokumenty || []).length;
      }
    } catch(e){ window.__danacoUsterka && window.__danacoUsterka(e, 'hub-edytor.js:77'); }
    // Skaner uploads liczymy synchronicznie ze stanu cache (window.__SKANER_UPLOADS_COUNT),
    // który ustawia policzSkanerNieprzypisane (oraz nowy cache poniżej).
    try {
      if(typeof window.__SKANER_UPLOADS_TOTAL === 'number') n += window.__SKANER_UPLOADS_TOTAL;
    } catch(e){ window.__danacoUsterka && window.__danacoUsterka(e, 'hub-edytor.js:82'); }
    return n;
  }

  // Terminarz = przyszłe terminy: pełna lista przez __zbierzWszystkieTerminy (vault + localStorage,
  // z filtrem ISO i deduplikacją po (date,nazwa,case)). Single source of truth — ten sam zbiór, który
  // renderuje widok Terminarza i Kalendarza miesięcznego.
  function policzTerminarz(){
    const today = __todayISO();
    try {
      if(typeof window.__zbierzWszystkieTerminy === 'function'){
        return window.__zbierzWszystkieTerminy().filter(t=>t.date >= today).length;
      }
    } catch(e){ window.__danacoUsterka && window.__danacoUsterka(e, 'hub-edytor.js:95'); }
    // Fallback gdy hub-nav.js nie zdążył załadować
    let n = 0;
    const iso = /^\d{4}-\d{2}-\d{2}$/;
    try {
      for(const vc of getCaseList()){
        for(const t of (vc.terminy || [])){
          if(t && iso.test(String(t.data||'')) && t.data >= today) n++;
        }
      }
    } catch(e){ window.__danacoUsterka && window.__danacoUsterka(e, 'hub-edytor.js:105'); }
    try {
      const ls = JSON.parse(localStorage.getItem('danaco_terminy')||'[]');
      for(const t of ls){ if(t && t.date && t.date >= today) n++; }
    } catch(e){ window.__danacoUsterka && window.__danacoUsterka(e, 'hub-edytor.js:109'); }
    return n;
  }

  // Zarządzenia = aktywne (nie zarchiwizowane / nie zakończone) z vault i localStorage.
  function policzZarzadzenia(){
    let n = 0;
    const aktywne = z => z && z.status !== 'archiwum' && z.status !== 'zakonczone' && z.status !== 'wykonane';
    try {
      for(const vc of getCaseList()){
        for(const z of (vc.zarzadzenia || [])){ if(aktywne(z)) n++; }
        for(const t of (vc.todo || [])){ if(aktywne(t)) n++; }
      }
    } catch(e){ window.__danacoUsterka && window.__danacoUsterka(e, 'hub-edytor.js:122'); }
    try {
      const arr = JSON.parse(localStorage.getItem('danaco_zarzadzenia')||'[]');
      for(const z of arr){ if(aktywne(z)) n++; }
    } catch(e){ window.__danacoUsterka && window.__danacoUsterka(e, 'hub-edytor.js:126'); }
    return n;
  }

  // Notatki = vault.cases[].notatki + globalne danaco_notatki + per-case danaco_notatki_<id> (jeśli niepuste).
  function policzNotatki(){
    let n = 0;
    try {
      for(const vc of getCaseList()){
        const arr = vc.notatki;
        if(Array.isArray(arr)) n += arr.length;
        else if(typeof arr === 'string' && arr.trim()) n += 1;
      }
    } catch(e){ window.__danacoUsterka && window.__danacoUsterka(e, 'hub-edytor.js:139'); }
    try {
      const g = JSON.parse(localStorage.getItem('danaco_notatki')||'[]');
      if(Array.isArray(g)) n += g.length;
    } catch(e){ window.__danacoUsterka && window.__danacoUsterka(e, 'hub-edytor.js:143'); }
    try {
      for(let i = 0; i < localStorage.length; i++){
        const k = localStorage.key(i);
        if(k && k.startsWith('danaco_notatki_') && !k.endsWith('_t')){
          const v = localStorage.getItem(k);
          if(v && v.trim()) n += 1;
        }
      }
    } catch(e){ window.__danacoUsterka && window.__danacoUsterka(e, 'hub-edytor.js:152'); }
    return n;
  }

  async function policzSzablony(){
    const r = await apiGet('/api/szablony');
    return r ? (r.szablony||[]).length : 0;
  }

  // Materiały LEX — biblioteka materiałów prawnych. Storage: _lex/index.json (moduł lex.py).
  // Sidebar synchronizuje się z widokiem sekcji #biblioteka renderowanym przez hub-lex.js.
  // Side-effect: cache w window.__LEX_ITEMS_COUNT pobierany asynchronicznie przez policzLexAsync.
  function policzLex(){
    try {
      if(typeof window.__LEX_ITEMS_COUNT === 'number') return window.__LEX_ITEMS_COUNT;
    } catch(e){ window.__danacoUsterka && window.__danacoUsterka(e, 'hub-edytor.js:167'); }
    return 0;
  }
  async function policzLexAsync(){
    const r = await apiGet('/api/lex/items');
    const n = (r && Array.isArray(r.items)) ? r.items.length : 0;
    window.__LEX_ITEMS_COUNT = n;
    return n;
  }

  // Materiały pomocnicze + Wzory pism — storage serwerowy (_biblioteka, moduł biblioteka.py).
  // Liczniki sidebara muszą czytać z serwera (nie ze starego localStorage), żeby zgadzały się
  // z sekcjami renderowanymi przez hub-biblioteka.js. Cache w window.__BIB_*_COUNT.
  function policzMaterialy(){
    try { if(typeof window.__BIB_MATERIALY_COUNT === 'number') return window.__BIB_MATERIALY_COUNT; } catch(e){ window.__danacoUsterka && window.__danacoUsterka(e, 'hub-edytor.js:181'); }
    return 0;
  }
  function policzWzory(){
    try { if(typeof window.__BIB_WZORY_COUNT === 'number') return window.__BIB_WZORY_COUNT; } catch(e){ window.__danacoUsterka && window.__danacoUsterka(e, 'hub-edytor.js:185'); }
    return 0;
  }
  async function policzBibliotekaAsync(){
    try {
      const [w, m] = await Promise.all([ apiGet('/api/biblioteka/list?kind=wzory'), apiGet('/api/biblioteka/list?kind=materialy') ]);
      window.__BIB_WZORY_COUNT    = (w && Array.isArray(w.items)) ? w.items.length : 0;
      window.__BIB_MATERIALY_COUNT = (m && Array.isArray(m.items)) ? m.items.length : 0;
    } catch(e){
      window.__BIB_WZORY_COUNT = 0; window.__BIB_MATERIALY_COUNT = 0;
    }
    return [window.__BIB_WZORY_COUNT, window.__BIB_MATERIALY_COUNT];
  }

  function policzPisma(){
    try { return JSON.parse(localStorage.getItem('danaco_pisma')||'[]').length; }
    catch(e){ return 0; }
  }

  // Skaner & OCR — pliki w repozytorium skanera NIEPRZYPISANE do żadnej sprawy.
  // Pole `przypisanie` jest ustawiane przy `assign_to_case` (skaner.py). Brak/falsy = nieprzypisany.
  // Side-effect: cache'ujemy też TOTAL (przypisane + nieprzypisane) w window.__SKANER_UPLOADS_TOTAL,
  // żeby policzDokumenty mogła synchronicznie doliczyć je do globalnej liczby dokumentów.
  async function policzSkanerNieprzypisane(){
    const r = await apiGet('/api/skaner/uploads');
    if(!r || !Array.isArray(r.uploads)){
      window.__SKANER_UPLOADS_TOTAL = 0;
      return 0;
    }
    window.__SKANER_UPLOADS_TOTAL = r.uploads.length;
    return r.uploads.filter(u => !u || !u.przypisanie).length;
  }

  window.__odswiezCounters = async function(){
    // Plakietka niesie liczbę, a jej okno czasowe idzie w nazwie dostępnej
    // i w podpowiedzi — sama liczba przy słowie „Terminarz" nie mówiła,
    // czego dotyczy ani że pomija pozycje po terminie (I-15b).
    const set = (id, val, okno) => {
      const el = document.getElementById(id);
      if(!el) return;
      el.textContent = val;
      if(okno){
        el.title = val + ' — ' + okno;
        el.setAttribute('aria-label', val + ' ' + okno);
      }
    };
    // Najpierw pobierz dane wymagające serwera — równolegle.
    // policzSkanerNieprzypisane ustawia też window.__SKANER_UPLOADS_TOTAL, którego potrzebuje policzDokumenty.
    // policzLexAsync ustawia window.__LEX_ITEMS_COUNT używane przez policzLex (synchroniczne).
    const [nSz, nSk, nLx] = await Promise.all([ policzSzablony(), policzSkanerNieprzypisane(), policzLexAsync(), policzBibliotekaAsync() ]);
    // Dopiero teraz przeliczamy resztę (cache skanera jest aktualny).
    set('sb-cnt-cases',       policzSprawy(),      'spraw w toku');
    set('sb-cnt-terms',       policzTerminarz(),   'terminów przyszłych, od dziś (pozycje po terminie w widoku Terminarza)');
    set('sb-cnt-docs',        policzDokumenty(),   'dokumentów w repozytorium');
    set('sb-cnt-zarzadzenia', policzZarzadzenia());
    set('sb-cnt-notatki',     policzNotatki());
    set('sb-cnt-lex',         nLx);
    set('sb-cnt-materialy',   policzMaterialy());
    set('sb-cnt-wzory',       policzWzory());
    set('sb-cnt-pisma',       policzPisma());
    set('sb-cnt-szablony',    nSz);
    set('sb-cnt-skaner',      nSk);
  };

  // ═════════════════════════════════════════════════════════════
  //  USTAWIENIA — server-side persistence (settings.json)
  // ═════════════════════════════════════════════════════════════
  let __SETTINGS = null;

  async function loadSettingsFromServer(){
    const s = await apiGet('/api/settings');
    if(!s) return;
    __SETTINGS = s;
    // Eksportuj do window żeby hub-protokol.js, hub-crm.js mogły czytać konfigurację CRS bez fetch.
    window.__DANACO_SETTINGS = s;
    aplikujUstawieniaUI();
    try { renderCRSConfig(); } catch(e){ console.warn('[crs cfg]', e); }
    // Render panelu „Pozostałe" tą samą sprawdzoną ścieżką co CRS config (hook goTab hub-edytor jest
    // wewnętrzny w łańcuchu = zachowany; hook hub-pozostale jako zewnętrzny bywał nadpisywany i nie odpalał).
    try {
      const pz = document.getElementById('pozostale');
      if(pz && pz.classList.contains('active') && typeof window.renderPozostale === 'function') window.renderPozostale();
    } catch(e){ console.warn('[poz render]', e); }
  }

  function aplikujUstawieniaUI(){
    if(!__SETTINGS) return;
    const op = __SETTINGS.operator || {};
    const sc = __SETTINGS.sciezki || {};
    const ui = __SETTINGS.ui || {};
    const cl = __SETTINGS.claude || {};
    const bk = __SETTINGS.backup || {};
    const set = (id, v) => { const el = document.getElementById(id); if(el && v != null) el.value = v; };
    const setChk = (id, v) => { const el = document.getElementById(id); if(el) el.checked = !!v; };
    set('set-imie', op.imie);
    set('set-nazwisko', op.nazwisko);
    set('set-tytul', op.tytul_zawodowy);
    set('set-wpis', op.numer_wpisu);
    set('set-kancelaria', op.kancelaria);
    set('set-adres', op.adres);
    set('set-kod', op.kod_pocztowy);
    set('set-miasto', op.miasto);
    set('set-tel', op.telefon);
    set('set-email', op.email);
    set('set-edor', op.edoreczenia);
    set('set-sprawy-dir', sc.sprawy_dir);
    set('set-pisma-eksport', sc.pisma_eksport);
    set('set-motyw', ui.motyw);
    set('set-czcionka', ui.czcionka_edytora);
    set('set-fontsize', ui.rozmiar_czcionki);
    set('set-claude-preset', cl.domyslny_preset);
    setChk('set-claude-szablon', cl.dolaczaj_szablon_domyslny);
    setChk('set-claude-auto-log', cl.auto_log_sesji);
    setChk('set-backup-auto', bk.auto_backup_zmian);
    // Aktualizuj theme jeśli zmieniono
    if(ui.motyw && typeof __applyTheme === 'function'){ __applyTheme(ui.motyw); }
    // Aktualizuj sidebar imię
    const un = document.querySelector('.sb-user-name');
    if(un){ const pelne = ((op.tytul_zawodowy?op.tytul_zawodowy+' ':'') + (op.imie||'') + ' ' + (op.nazwisko||'')).trim(); if(pelne) un.textContent = pelne; }
    // Aktualizuj edytor jeśli istnieje
    const area = document.getElementById('ed-area');
    if(area && ui.czcionka_edytora) area.style.fontFamily = "'"+ui.czcionka_edytora+"',Georgia,serif";
    if(area && ui.rozmiar_czcionki) area.style.fontSize = ui.rozmiar_czcionki+'px';
  }

  window.settingsZapisz = async function(){
    const get = (id) => { const el = document.getElementById(id); return el ? el.value.trim() : ''; };
    const patch = { operator: {
      imie: get('set-imie'), nazwisko: get('set-nazwisko'),
      tytul_zawodowy: get('set-tytul'), numer_wpisu: get('set-wpis'),
      kancelaria: get('set-kancelaria'),
      adres: get('set-adres'), kod_pocztowy: get('set-kod'), miasto: get('set-miasto'),
      telefon: get('set-tel'), email: get('set-email'), edoreczenia: get('set-edor'),
    }};
    const r = await apiPost('/api/settings', patch);
    if(r){ __SETTINGS = r.settings; toast('Dane operatora zapisane (trwale)','ok'); aplikujUstawieniaUI(); }
  };
  window.settingsZapiszSciezki = async function(){
    const get = (id) => { const el = document.getElementById(id); return el ? el.value.trim() : ''; };
    const r = await apiPost('/api/settings', { sciezki: { pisma_eksport: get('set-pisma-eksport') }});
    if(r){ __SETTINGS = r.settings; toast('Ścieżki zapisane','ok'); }
  };
  window.settingsZapiszUi = async function(){
    const get = (id) => { const el = document.getElementById(id); return el ? el.value : ''; };
    const r = await apiPost('/api/settings', { ui: {
      motyw: get('set-motyw'),
      czcionka_edytora: get('set-czcionka'),
      rozmiar_czcionki: Number(get('set-fontsize'))||14,
    }});
    if(r){ __SETTINGS = r.settings; aplikujUstawieniaUI(); toast('Ustawienia wyglądu zapisane','ok'); }
  };
  window.settingsUstawMotyw = function(v){
    if(typeof __applyTheme === 'function') __applyTheme(v);
    apiPost('/api/settings', { ui: { motyw: v }}).then(r=>{ if(r) __SETTINGS = r.settings; });
  };
  window.settingsZapiszClaude = async function(){
    const get = (id) => { const el = document.getElementById(id); return el ? el.value : ''; };
    const chk = (id) => { const el = document.getElementById(id); return el ? !!el.checked : false; };
    const r = await apiPost('/api/settings', { claude: {
      domyslny_preset: get('set-claude-preset'),
      dolaczaj_szablon_domyslny: chk('set-claude-szablon'),
      auto_log_sesji: chk('set-claude-auto-log'),
    }});
    if(r){ __SETTINGS = r.settings; toast('Ustawienia Claude zapisane','ok'); }
  };
  window.settingsZapiszBackup = async function(){
    const chk = (id) => { const el = document.getElementById(id); return el ? !!el.checked : false; };
    const r = await apiPost('/api/settings', { backup: { auto_backup_zmian: chk('set-backup-auto') }});
    if(r){ __SETTINGS = r.settings; toast('Ustawienia kopii zapasowych zapisane','ok'); }
  };
  window.settingsPokazAuditLog = async function(){
    const r = await apiGet('/api/audit-log');
    if(!r){ toast('Brak logu','warn'); return; }
    let m = document.getElementById('audit-modal');
    if(!m){ m = document.createElement('div'); m.id='audit-modal';
      m.style.cssText='position:fixed;inset:0;background:rgba(0,0,0,0.45);z-index:calc(var(--dn-warstwa-okno) + 9);display:flex;align-items:center;justify-content:center;padding:20px';
      m.onclick = (ev)=>{ if(ev.target===m) m.remove(); };
      document.body.appendChild(m);
    }
    const rows = (r.log||[]).slice(-50).reverse().map(e =>
      `<tr><td class="mono" style="white-space:nowrap;color:var(--text-3)">${esc(e.ts.slice(0,19).replace('T',' '))}</td><td><strong>${esc(e.action)}</strong></td><td>${esc(e.detail)}</td></tr>`
    ).join('') || '<tr><td colspan="3" style="text-align:center;color:var(--text-4);padding:20px">Brak wpisów.</td></tr>';
    m.innerHTML = `<div class="crm-modal-card" style="max-width:840px;max-height:80vh;display:flex;flex-direction:column">
      <div class="crm-modal-h"><h3>Dziennik audytowy — ostatnie 50 wpisów</h3><button class="crm-modal-x" onclick="document.getElementById('audit-modal').remove()">✕</button></div>
      <div class="crm-modal-body" style="flex:1;overflow:auto"><table class="crm-table"><thead><tr><th>Czas</th><th>Akcja</th><th>Szczegół</th></tr></thead><tbody>${rows}</tbody></table></div>
      <div class="crm-modal-foot"><button class="btn gold" onclick="document.getElementById('audit-modal').remove()">OK</button></div></div>`;
    m.style.display='flex';
  };

  // Hook na router
  function hookUstawienia(){
    if(typeof window.goTab !== 'function'){ setTimeout(hookUstawienia, 300); return; }
    if(window.goTab.__edUstHooked) return;
    const _g = window.goTab;
    window.goTab = function(t){
      const r = _g.apply(this, arguments);
      try {
        if(t==='ustawienia' || t==='konfiguracja-prompt' || t==='pozostale') loadSettingsFromServer();
        if(t==='edytor-pism') setTimeout(edytorInit, 0); // P10: poza ramką przełączenia zakładki — UI maluje się od razu
        if(t==='szablony') szablonyRender();
      } catch(e){ console.warn('[edytor] router hook', e); }
      return r;
    };
    window.goTab.__edUstHooked = true;
  }

  // ═════════════════════════════════════════════════════════════
  //  EDYTOR PISM — WYSIWYG (Word-like)
  // ═════════════════════════════════════════════════════════════

  // ─── Ustawienia strony (per-dokument) ──────────────────────
  // Domyślne ustawienia — zgodne z typowym pismem procesowym (Word-style)
  const DEFAULT_PAGE = {
    format: 'A4',
    orientation: 'portrait',
    margin_top_mm: 25, margin_right_mm: 25,
    margin_bottom_mm: 25, margin_left_mm: 25,
    header_text: '', footer_text: '',
    page_numbering: true,
    page_number_format: 'Strona {n} z {total}',
    page_number_align: 'center',
    page_number_from: 2,
    line_spacing: 1.15,
    font_family: 'Cambria',
    font_size_pt: 11,
    paragraph_spacing_after_pt: 6,
    justify_default: 'both',
  };
  const PAGE_FORMATS_MM = { A4:[210,297], Letter:[216,279], Legal:[216,356] };

  let __pageCfg = Object.assign({}, DEFAULT_PAGE);
  let edytorInited = false;
  let __currentEditedPismo = null;
  let __autosaveTimer = null;
  let __dirty = false;

  // ─── DEFINICJA TOOLBARA ────────────────────────────────────
  const TOOLBAR_ROW1 = [
    // Historia
    {grp:'historia', btns:[
      {cmd:'undo', t:'↶', title:'Cofnij (Ctrl+Z)'},
      {cmd:'redo', t:'↷', title:'Ponów (Ctrl+Y)'},
    ]},
    // Styl tekstu
    {grp:'styl', btns:[
      {cmd:'bold', t:'B', title:'Pogrubienie (Ctrl+B)', style:'font-weight:700'},
      {cmd:'italic', t:'I', title:'Kursywa (Ctrl+I)', style:'font-style:italic'},
      {cmd:'underline', t:'U', title:'Podkreślenie (Ctrl+U)', style:'text-decoration:underline'},
      {cmd:'strikeThrough', t:'S̶', title:'Przekreślenie'},
      {cmd:'__sub', t:'X₂', title:'Indeks dolny'},
      {cmd:'__sup', t:'X²', title:'Indeks górny'},
      {cmd:'removeFormat', t:'⨯ᵃ', title:'Wyczyść formatowanie zaznaczenia'},
    ]},
    // Nagłówki / styl bloku
    {grp:'naglowki', btns:[
      {cmd:'formatBlock', arg:'H1', t:'H1', title:'Nagłówek 1'},
      {cmd:'formatBlock', arg:'H2', t:'H2', title:'Nagłówek 2'},
      {cmd:'formatBlock', arg:'H3', t:'H3', title:'Nagłówek 3'},
      {cmd:'formatBlock', arg:'H4', t:'H4', title:'Nagłówek 4'},
      {cmd:'formatBlock', arg:'P', t:'¶', title:'Akapit normalny'},
      {cmd:'formatBlock', arg:'BLOCKQUOTE', t:'❝', title:'Cytat'},
      {cmd:'formatBlock', arg:'PRE', t:'', title:'Blok kodu'},
    ]},
    // Listy + wcięcie
    {grp:'listy', btns:[
      {cmd:'insertUnorderedList', t:'• —', title:'Lista punktowana (• – ○ ▪)'},
      {cmd:'insertOrderedList', t:'1.', title:'Lista numerowana (1. a. i.)'},
      {cmd:'__listCheck', t:'', title:'Lista zadań (checkboxy)'},
      {cmd:'outdent', t:'⇤', title:'Zmniejsz wcięcie'},
      {cmd:'indent', t:'⇥', title:'Zwiększ wcięcie'},
    ]},
    // Justowanie
    {grp:'align', btns:[
      {cmd:'justifyLeft',   t:'⫷', title:'Do lewej (Ctrl+L)'},
      {cmd:'justifyCenter', t:'≡', title:'Wyśrodkowanie (Ctrl+E)'},
      {cmd:'justifyRight',  t:'⫸', title:'Do prawej (Ctrl+R)'},
      {cmd:'justifyFull',   t:'☰', title:'Obustronnie (Ctrl+J)'},
    ]},
  ];

  function buildToolbarRow1HTML(){
    const parts = [];
    for(const grp of TOOLBAR_ROW1){
      parts.push('<span class="ed-grp">');
      for(const b of grp.btns){
        const arg = b.arg ? ' data-arg="'+esc(b.arg)+'"' : '';
        const style = b.style ? ' style="'+b.style+'"' : '';
        parts.push(`<button class="ed-btn" data-cmd="${esc(b.cmd)}"${arg} title="${esc(b.title)}"${style}>${b.t}</button>`);
      }
      parts.push('</span>');
    }
    return parts.join('');
  }

  function buildToolbarRow2HTML(){
    // Wiersz 2: czcionka, rozmiar, interlinia, odstęp, kolory, wstawianie, strona
    const fontOpts = ['Cambria','Times New Roman','Georgia','Calibri','Arial','Garamond','Verdana','Tahoma','Courier New','JetBrains Mono'].map(f =>
      `<option value="${esc(f)}" style="font-family:'${esc(f)}',serif">${esc(f)}</option>`
    ).join('');
    // Rozmiar 8 → 16 co 0.5
    const sizes = [];
    for(let s = 8; s <= 16.0001; s += 0.5){ sizes.push(s); }
    sizes.push(18, 20, 24, 28, 32, 36, 48);
    const sizeOpts = sizes.map(s => `<option value="${s}"${s===12?' selected':''}>${s}</option>`).join('');
    const lineOpts = [1.0, 1.15, 1.25, 1.5, 1.75, 2.0, 2.5, 3.0].map(v=>`<option value="${v}"${v===1.5?' selected':''}>${v}</option>`).join('');
    return `
      <span class="ed-grp ed-grp-font">
        <select class="ed-sel" id="ed-fontFamily" title="Krój czcionki" style="min-width:130px">${fontOpts}</select>
        <select class="ed-sel" id="ed-fontSize" title="Rozmiar (pt)" style="width:74px">${sizeOpts}</select>
      </span>
      <span class="ed-grp">
        <label class="ed-color-wrap" title="Kolor tekstu">
          <span style="font:600 var(--dn-fs-xs) system-ui">A</span>
          <input type="color" class="ed-color" id="ed-fgColor" value="#1A1A24">
        </label>
        <label class="ed-color-wrap" title="Wyróżnienie (kolor tła)">
          <span style="font:600 var(--dn-fs-xs) system-ui;background:#FFF59D;padding:0 2px;border-radius:var(--dn-r-xs)">A</span>
          <input type="color" class="ed-color" id="ed-bgColor" value="#FFF59D">
        </label>
      </span>
      <span class="ed-grp">
        <select class="ed-sel" id="ed-lineHeight" title="Interlinia" style="width:64px">${lineOpts}</select>
        <select class="ed-sel" id="ed-paraSpacing" title="Odstęp po akapicie (pt)" style="width:74px">
          ${[0,3,6,9,12,18,24].map(v=>`<option value="${v}"${v===6?' selected':''}>${v} pt</option>`).join('')}
        </select>
      </span>
      <span class="ed-grp">
        <button class="ed-btn" data-cmd="__link" title="Wstaw link"><svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71"/><path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71"/></svg></button>
        <button class="ed-btn" data-cmd="__tabela" title="Wstaw tabelę">⊞</button>
        <button class="ed-btn" data-cmd="__hr" title="Linia pozioma">―</button>
        <button class="ed-btn" data-cmd="__pagebreak" title="Łamanie strony">⤓</button>
        <button class="ed-btn" data-cmd="__przypis" title="Wstaw przypis">¹</button>
        <button class="ed-btn" data-cmd="__rozdzialy" title="Wstaw spis treści (z nagłówków)">§</button>
        <button class="ed-btn" data-cmd="__sygnatura" title="Komparycja z danych sprawy i operatora"><svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><line x1="12" y1="3" x2="12" y2="21"/><line x1="4" y1="21" x2="20" y2="21"/><path d="M5 6l-3 6h6l-3-6z"/><path d="M19 6l-3 6h6l-3-6z"/></svg></button>
      </span>
      <span class="ed-grp">
        <button class="ed-btn" data-cmd="__pageSettings" title="Ustawienia strony, marginesy, nagłówek/stopka, numeracja"><svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="3" width="18" height="18" rx="2" ry="2"/><line x1="3" y1="9" x2="21" y2="9"/><line x1="3" y1="15" x2="21" y2="15"/><line x1="9" y1="3" x2="9" y2="21"/></svg></button>
        <button class="ed-btn" data-cmd="__editHeader" title="Edytuj nagłówek strony">⌃H</button>
        <button class="ed-btn" data-cmd="__editFooter" title="Edytuj stopkę strony">⌄F</button>
        <button class="ed-btn" data-cmd="__togglePageNum" title="Pokaż/ukryj numerację stron">№</button>
      </span>
    `;
  }

  // ─── INIT EDYTORA ──────────────────────────────────────────
  window.edytorInit = function(){
    if(edytorInited){ edytorWypelnijDropdownSprawy(); edytorAktualizujLinijke(); return; }
    edytorInited = true;
    // Wczytaj zapisane ustawienia strony PRZED rysowaniem toolbara
    edytorWczytajCfg();
    const tb1 = document.getElementById('ed-toolbar');
    const tb2 = document.getElementById('ed-toolbar2');
    if(!tb1 || !tb2) return;
    tb1.innerHTML = buildToolbarRow1HTML();
    tb2.innerHTML = buildToolbarRow2HTML();

    // Click handlery
    [tb1, tb2].forEach(tb => {
      tb.querySelectorAll('.ed-btn').forEach(b => {
        b.addEventListener('mousedown', ev => ev.preventDefault()); // żeby nie tracić selekcji
        b.addEventListener('click', ev => {
          ev.preventDefault();
          edytorBtn(b.dataset.cmd, b.dataset.arg || null);
        });
      });
    });

    // Dropdowny font/size/line-height/paragraph-spacing
    const fSel = document.getElementById('ed-fontFamily');
    fSel.value = (__pageCfg.font_family || 'Cambria');
    fSel.addEventListener('change', () => edytorUstawCzcionke(fSel.value));
    const sSel = document.getElementById('ed-fontSize');
    sSel.addEventListener('change', () => edytorUstawRozmiar(parseFloat(sSel.value)));
    const lhSel = document.getElementById('ed-lineHeight');
    lhSel.addEventListener('change', () => edytorUstawInterlinie(parseFloat(lhSel.value)));
    const psSel = document.getElementById('ed-paraSpacing');
    psSel.addEventListener('change', () => edytorUstawOdstepAkapitu(parseInt(psSel.value, 10)));
    // Kolory
    document.getElementById('ed-fgColor').addEventListener('input', ev => edytorExec('foreColor', ev.target.value));
    document.getElementById('ed-bgColor').addEventListener('input', ev => edytorExec('hiliteColor', ev.target.value));

    // Skróty klawiaturowe
    const area = document.getElementById('ed-area');
    if(area){
      let __reflowTimer = null;
      area.addEventListener('input', () => {
        __dirty = true;
        // Debounce paginacji i statusu — żeby nie liczyć na każde naciśnięcie
        // klawisza (P10: status czyta textContent+scrollHeight całego dokumentu)
        if(__reflowTimer) clearTimeout(__reflowTimer);
        __reflowTimer = setTimeout(() => { edytorAktualizujPodzialStron(); edytorAktualizujStatus(); }, 150);
      });
      area.addEventListener('keydown', edytorKeydown);
      area.addEventListener('paste', edytorOnPaste);
      area.addEventListener('focus', edytorWykryjStanFormatowania);
      area.addEventListener('keyup', edytorWykryjStanFormatowania);
      area.addEventListener('mouseup', edytorWykryjStanFormatowania);
      area.addEventListener('click', edytorWykryjStanFormatowania);
    }
    // Selectionchange dla najświeższego stanu (Ctrl+B, klik gdziekolwiek itd.)
    // P10: debounce — selectionchange potrafi strzelać seriami (każde zdarzenie
    // = 12× queryCommandState + getComputedStyle na dużym contenteditable).
    let __selChangeT = null;
    document.addEventListener('selectionchange', () => {
      const a = document.getElementById('ed-area');
      if(a && a.contains(window.getSelection()?.anchorNode)){
        if(__selChangeT) clearTimeout(__selChangeT);
        __selChangeT = setTimeout(edytorWykryjStanFormatowania, 120);
      }
    });

    // Aplikuj wstępne ustawienia strony do widoku
    edytorAplikujUstawieniaStrony();

    // Edytowalne nagłówek i stopka — synchronizacja z __pageCfg
    const hdrEl = document.getElementById('ed-page-header');
    const ftrEl = document.getElementById('ed-page-footer');
    if(hdrEl){
      hdrEl.addEventListener('input', () => {
        __pageCfg.header_text = hdrEl.textContent.trim();
        __dirty = true;
      });
      hdrEl.addEventListener('focus', () => hdrEl.classList.add('ed-hf-focus'));
      hdrEl.addEventListener('blur', () => { hdrEl.classList.remove('ed-hf-focus'); edytorAplikujUstawieniaStrony(); });
    }
    if(ftrEl){
      ftrEl.addEventListener('input', () => {
        __pageCfg.footer_text = ftrEl.textContent.trim();
        __dirty = true;
      });
      ftrEl.addEventListener('focus', () => ftrEl.classList.add('ed-hf-focus'));
      ftrEl.addEventListener('blur', () => { ftrEl.classList.remove('ed-hf-focus'); edytorAplikujUstawieniaStrony(); });
    }

    edytorWypelnijDropdownSprawy();
    edytorAktualizujLinijke();
    setInterval(edytorAktualizujStatus, 3000);
    edytorWczytajAutosave();
    // Autozapis co 30 s
    if(__autosaveTimer) clearInterval(__autosaveTimer);
    __autosaveTimer = setInterval(edytorAutosave, 30000);
    // Odśwież linijkę na resize
    window.addEventListener('resize', edytorAktualizujLinijke);
  };

  window.edytorExec = function(cmd, val){
    const area = document.getElementById('ed-area');
    if(area) area.focus();
    try { document.execCommand(cmd, false, val); } catch(e){ window.__danacoUsterka && window.__danacoUsterka(e, 'hub-edytor.js:622'); }
    __dirty = true;
  };

  // Rozmiar czcionki w pt (przez wrap <span style="font-size:Xpt">)
  window.edytorUstawRozmiar = function(pt){
    if(!pt) return;
    const area = document.getElementById('ed-area');
    if(!area) return;
    area.focus();
    const sel = window.getSelection();
    if(!sel || sel.isCollapsed){
      // Brak zaznaczenia — ustaw rozmiar dla kolejnych pisma (poprzez wstawienie span-a)
      // Workaround: ustawiamy execCommand fontSize=7 a potem podmieniamy
      document.execCommand('fontSize', false, '7');
      const fonts = area.querySelectorAll('font[size="7"]');
      fonts.forEach(f => {
        const span = document.createElement('span');
        span.style.fontSize = pt + 'pt';
        while(f.firstChild) span.appendChild(f.firstChild);
        f.parentNode.replaceChild(span, f);
      });
      return;
    }
    // Z zaznaczeniem — owiń <span style="font-size:Xpt">
    document.execCommand('fontSize', false, '7');
    const fonts = area.querySelectorAll('font[size="7"]');
    fonts.forEach(f => {
      const span = document.createElement('span');
      span.style.fontSize = pt + 'pt';
      while(f.firstChild) span.appendChild(f.firstChild);
      f.parentNode.replaceChild(span, f);
    });
    __dirty = true;
  };

  window.edytorUstawCzcionke = function(family){
    document.getElementById('ed-area').focus();
    document.execCommand('fontName', false, family);
    __pageCfg.font_family = family;
    const area = document.getElementById('ed-area');
    if(area) area.style.fontFamily = "'"+family+"',Georgia,serif";
    __dirty = true;
    edytorZapiszCfg();
  };

  window.edytorUstawInterlinie = function(v){
    const area = document.getElementById('ed-area');
    const sel = window.getSelection();
    if(sel && sel.rangeCount && !sel.isCollapsed){
      const range = sel.getRangeAt(0);
      const paras = edytorParaWZakresie(range);
      paras.forEach(p => { p.style.lineHeight = v; });
    } else {
      area.style.lineHeight = v;
    }
    __pageCfg.line_spacing = v;
    __dirty = true;
    edytorZapiszCfg();
    edytorAktualizujPodzialStron();
  };

  window.edytorUstawOdstepAkapitu = function(pt){
    const area = document.getElementById('ed-area');
    const sel = window.getSelection();
    if(sel && sel.rangeCount && !sel.isCollapsed){
      const range = sel.getRangeAt(0);
      const paras = edytorParaWZakresie(range);
      paras.forEach(p => { p.style.marginBottom = pt + 'pt'; });
    } else {
      area.style.setProperty('--ed-para-spacing', pt + 'pt');
    }
    __pageCfg.paragraph_spacing_after_pt = pt;
    __dirty = true;
    edytorZapiszCfg();
    edytorAktualizujPodzialStron();
  };

  function edytorParaWZakresie(range){
    const result = [];
    const startNode = range.startContainer.nodeType === 1 ? range.startContainer : range.startContainer.parentNode;
    const endNode = range.endContainer.nodeType === 1 ? range.endContainer : range.endContainer.parentNode;
    const area = document.getElementById('ed-area');
    const walker = document.createTreeWalker(area, NodeFilter.SHOW_ELEMENT, {
      acceptNode: (n) => /^(P|H1|H2|H3|H4|LI|BLOCKQUOTE|PRE)$/.test(n.tagName) ? NodeFilter.FILTER_ACCEPT : NodeFilter.FILTER_SKIP
    });
    let n;
    while((n = walker.nextNode())){
      if(range.intersectsNode(n)) result.push(n);
    }
    return result;
  }

  // ─── KLIKNIĘCIA BUTTON-ów ──────────────────────────────────
  window.edytorBtn = function(cmd, arg){
    const area = document.getElementById('ed-area');
    if(area) area.focus();
    if(cmd === '__sub')      return edytorExec('subscript');
    if(cmd === '__sup')      return edytorExec('superscript');
    if(cmd === '__link'){
      const url = prompt('URL linku:', 'https://');
      if(url) document.execCommand('createLink', false, url);
      return;
    }
    if(cmd === '__tabela')        return edytorPokazTabelaModal();
    if(cmd === '__hr')            return edytorExec('insertHTML', '<hr style="margin:14px 0;border:none;border-top:1px solid #c0bcb4">');
    if(cmd === '__pagebreak')     return edytorExec('insertHTML', '<div class="ed-pagebreak" data-pb="1" style="page-break-after:always;border-top:1px dashed #c8b97a;margin:24px 0;height:1px"></div>');
    if(cmd === '__przypis')       return edytorWstawPrzypis();
    if(cmd === '__rozdzialy')     return edytorWstawSpisTresci();
    if(cmd === '__sygnatura')     return edytorWstawKomparycje();
    if(cmd === '__listCheck')     return edytorWstawListeZadan();
    if(cmd === '__pageSettings')  return edytorUstStronyPokaz();
    if(cmd === '__editHeader')    return edytorEdytujNaglowek();
    if(cmd === '__editFooter')    return edytorEdytujStopke();
    if(cmd === '__togglePageNum'){
      __pageCfg.page_numbering = !__pageCfg.page_numbering;
      edytorAplikujUstawieniaStrony();
      toast('Numeracja stron: '+(__pageCfg.page_numbering?'WŁ.':'WYŁ.'), 'ok');
      return;
    }
    if(cmd === 'formatBlock'){
      try { document.execCommand('formatBlock', false, arg); } catch(e){ window.__danacoUsterka && window.__danacoUsterka(e, 'hub-edytor.js:743'); }
      return;
    }
    document.execCommand(cmd, false, arg);
  };

  // ─── SKRÓTY ────────────────────────────────────────────────
  function edytorKeydown(ev){
    if(ev.ctrlKey && !ev.shiftKey && !ev.altKey){
      const k = ev.key.toLowerCase();
      if(k === 's'){ ev.preventDefault(); edytorZapiszDoSprawy(); return; }
      if(k === 'p'){ ev.preventDefault(); edytorDrukuj(); return; }
      if(k === 'k'){ ev.preventDefault(); edytorBtn('__link'); return; }
      if(k === 'l'){ ev.preventDefault(); edytorExec('justifyLeft'); return; }
      if(k === 'e'){ ev.preventDefault(); edytorExec('justifyCenter'); return; }
      if(k === 'r'){ ev.preventDefault(); edytorExec('justifyRight'); return; }
      if(k === 'j'){ ev.preventDefault(); edytorExec('justifyFull'); return; }
    }
  }

  // ─── WKLEJANIE (plain text + filtrowanie Worda) ───────────
  function edytorOnPaste(ev){
    const cd = ev.clipboardData || window.clipboardData;
    if(!cd) return;
    const html = cd.getData('text/html');
    const txt = cd.getData('text/plain');
    if(html && /<o:p|<w:|class="?Mso|mso-/i.test(html)){
      // Word/Office paste — wyczyść
      ev.preventDefault();
      const clean = edytorOczyscWordHTML(html);
      document.execCommand('insertHTML', false, clean);
      return;
    }
    if(html){
      // Zwykły HTML — usuń style/script i niebezpieczne tagi
      ev.preventDefault();
      const clean = edytorOczyscHTML(html);
      document.execCommand('insertHTML', false, clean);
      return;
    }
    if(txt){
      ev.preventDefault();
      const lines = txt.split(/\r?\n/);
      const html2 = lines.map(l => '<p>'+esc(l)+'</p>').join('');
      document.execCommand('insertHTML', false, html2);
    }
  }
  /* Czyszczenie wklejki wyprowadzone do modułu: zrodlo/wklejony-html.js,
     testy w testy/wklejony-html.test.js. Atrybuty zdarzeń były tam usuwane
     wyłącznie w zapisie z cudzysłowem podwójnym — zapis z apostrofem
     i bez cudzysłowu przechodził nietknięty; moduł usuwa wszystkie trzy
     postaci oraz adresy javascript: w href i src. */
  const edytorOczyscHTML = (html) =>
    (typeof window.__danacoWklejkaZeStrony === 'function')
      ? window.__danacoWklejkaZeStrony(html) : String(html == null ? '' : html);
  const edytorOczyscWordHTML = (html) =>
    (typeof window.__danacoWklejkaZWorda === 'function')
      ? window.__danacoWklejkaZWorda(html) : String(html == null ? '' : html);

  // ─── PRZYPIS ────────────────────────────────────────────────
  function edytorWstawPrzypis(){
    const tresc = prompt('Treść przypisu:', '');
    if(!tresc) return;
    const num = (document.querySelectorAll('.ed-przypis-mark').length || 0) + 1;
    document.execCommand('insertHTML', false,
      '<sup class="ed-przypis-mark" style="color:var(--gold-dark);font-weight:600">['+num+']</sup>');
    const area = document.getElementById('ed-area');
    let przypisy = area.querySelector('.ed-przypisy');
    if(!przypisy){
      przypisy = document.createElement('div');
      przypisy.className = 'ed-przypisy';
      przypisy.contentEditable = 'true';
      przypisy.style.cssText = 'margin-top:36px;padding-top:14px;border-top:1px solid #ccc;font-size:11pt;color:var(--text-2)';
      przypisy.innerHTML = '<h4 style="font:600 12pt Cambria,serif;margin:0 0 8px">Przypisy</h4>';
      area.appendChild(przypisy);
    }
    const p = document.createElement('p');
    p.style.margin = '4px 0';
    p.innerHTML = '<sup>['+num+']</sup> ' + esc(tresc);
    przypisy.appendChild(p);
  }

  function edytorWstawListeZadan(){
    document.execCommand('insertHTML', false,
      '<ul class="ed-checklist" style="list-style:none;padding-left:24px">' +
      '<li><label><input type="checkbox" style="margin-right:6px"> </label></li>' +
      '</ul>');
  }

  function edytorWstawSpisTresci(){
    const area = document.getElementById('ed-area');
    const headings = area.querySelectorAll('h1, h2, h3, h4');
    if(!headings.length){ toast('Brak nagłówków w piśmie','warn'); return; }
    let html = '<nav class="ed-toc" style="margin:20px 0;padding:16px 22px;background:#f6f4ef;border-left:3px solid var(--gold);border-radius:0 var(--dn-r-xs) var(--dn-r-xs) 0">'
             + '<h3 style="margin:0 0 10px;font:600 13pt Cambria,serif">Spis treści</h3>'
             + '<ol style="margin:0;padding-left:22px;font-size:11pt;line-height:1.8">';
    headings.forEach((h, i) => {
      const level = parseInt(h.tagName[1]);
      const id = 'sec-'+i;
      h.id = id;
      const indent = (level-1) * 18;
      html += `<li style="margin-left:${indent}px"><a href="#${id}" style="color:var(--text);text-decoration:none">${esc(h.textContent)}</a></li>`;
    });
    html += '</ol></nav>';
    document.execCommand('insertHTML', false, html);
  }

  function edytorWstawKomparycje(){
    const op = (__SETTINGS && __SETTINGS.operator) || {};
    const caseId = document.getElementById('ed-case').value;
    const vc = caseId ? (window.__VAULT_BY_FOLDER && Object.values(window.__VAULT_BY_FOLDER).find(c=>(c.id||c.folder)===caseId)) : null;
    const sygn = vc ? (vc.sygnatura||'—') : '—';
    const sad = vc ? (vc.sad||vc.organ||'—') : '—';
    const sd = vc ? (vc.sprawa_dane||{}) : {};
    const kd = vc ? (vc.klient_dane||{}) : {};
    const dataDzis = new Date().toLocaleDateString('pl-PL');
    const miastoOp = op.miasto || 'Cieszyn';
    const opName = ((op.tytul_zawodowy?op.tytul_zawodowy+' ':'') + (op.imie||'') + ' ' + (op.nazwisko||'')).trim();
    const opAdres = [op.adres, (op.kod_pocztowy||'')+' '+(op.miasto||'')].filter(x=>x&&x.trim()).join(', ');
    const stronaImie = kd.typ==='firma' ? (kd.firma||vc?.klient||'—') : ((kd.imie||'')+' '+(kd.nazwisko||vc?.klient||'')).trim();
    const stronaAdres = [kd.adres, (kd.kod_pocztowy||'')+' '+(kd.miasto||'')].filter(x=>x&&x.trim()).join(', ');
    const ident = kd.typ==='firma'?(kd.nip?'NIP: '+kd.nip:''):(kd.pesel?'PESEL: '+kd.pesel:'');
    const html = `
<p style="text-align:right">${esc(miastoOp)}, dnia ${esc(dataDzis)}</p>
<p style="margin-top:18px"><strong>${esc(sad)}</strong>${sd.wydzial?'<br>'+esc(sd.wydzial):''}</p>
<p style="margin-top:14px"><strong>Sygnatura akt: ${esc(sygn)}</strong></p>
<p style="margin-top:14px"><strong>${esc(vc?.rola||'Strona')}:</strong><br>${esc(stronaImie)}${stronaAdres?'<br>'+esc(stronaAdres):''}${ident?'<br>'+esc(ident):''}</p>
${vc?.strona_przeciw?'<p style="margin-top:10px"><strong>Strona przeciwna:</strong> '+esc(vc.strona_przeciw)+(sd.pelnomocnik_przeciw?'<br>reprezentowana przez: '+esc(sd.pelnomocnik_przeciw):'')+'</p>':''}
${opName?'<p style="margin-top:18px"><em>działający osobiście / pełnomocnik:</em><br>'+esc(opName)+(opAdres?', '+esc(opAdres):'')+(op.numer_wpisu?', '+esc(op.numer_wpisu):'')+'</p>':''}
<hr style="margin:20px 0;border:none;border-top:1px solid #c0bcb4">
`;
    document.execCommand('insertHTML', false, html);
  }

  // ─── DROPDOWN SPRAWY ───────────────────────────────────────
  function edytorWypelnijDropdownSprawy(){
    const sel = document.getElementById('ed-case');
    if(!sel) return;
    const cur = sel.value;
    const cases = getCaseList();
    sel.innerHTML = '<option value="">— sprawa ogólna —</option>' +
      cases.map(c => {
        const sygn = c.sygnatura && c.sygnatura.indexOf('uzupe')<0 ? c.sygnatura+' — ' : '';
        return `<option value="${esc(c.id||c.folder)}">${esc(sygn + (c.klient||c.folder||''))}</option>`;
      }).join('');
    if(cur) sel.value = cur;
  }

  window.edytorOnCaseChange = function(){
    const caseId = document.getElementById('ed-case').value;
    if(!caseId){
      const list = document.getElementById('ed-attach-list');
      if(list) list.innerHTML = '<div class="ed-empty">Wybierz sprawę powyżej, by zobaczyć załączniki.</div>';
      return;
    }
    edytorZaladujZalaczniki(caseId);
  };

  // ─── STATUS / LINIJKA / NUMERACJA WIRTUALNA ────────────────
  function edytorAktualizujStatus(){
    const el = document.getElementById('ed-status-info');
    if(!el) return;
    const area = document.getElementById('ed-area');
    if(!area) return;
    const txt = (area.textContent||'').trim();
    const words = txt.split(/\s+/).filter(Boolean).length;
    const chars = txt.length;
    const pages = edytorOblIloscStron();
    el.textContent = `${pages} str. · ${words} słów · ${chars} znaków`;
  }

  function edytorOblIloscStron(){
    const area = document.getElementById('ed-area');
    if(!area) return 1;
    const fmt = __pageCfg.format;
    const dims = PAGE_FORMATS_MM[fmt] || PAGE_FORMATS_MM.A4;
    let hMm = dims[1];
    if(__pageCfg.orientation === 'landscape'){ hMm = dims[0]; }
    const pageHpx = mmToPx(hMm);
    const innerHpx = pageHpx - mmToPx(__pageCfg.margin_top_mm + __pageCfg.margin_bottom_mm);
    const hdr = document.getElementById('ed-page-header');
    const ftr = document.getElementById('ed-page-footer');
    const hdrH = hdr ? hdr.offsetHeight : 0;
    const ftrH = ftr ? ftr.offsetHeight : 0;
    const areaAvailH = Math.max(100, innerHpx - hdrH - ftrH);
    const pb = area.querySelectorAll('[data-pb="1"]').length;
    const auto = Math.max(1, Math.ceil(area.scrollHeight / areaAvailH));
    return Math.max(1 + pb, auto);
  }

  function edytorAktualizujLinieStron(){
    // (placeholder) — wirtualne linie podziału stron jako overlay można rozwinąć w przyszłości
  }

  function mmToPx(mm){
    // 96 DPI / 25.4 mm/in = ~3.78 px/mm
    return Math.round(mm * 3.7795275591);
  }

  function edytorAktualizujLinijke(){
    const ruler = document.getElementById('ed-ruler');
    const page = document.getElementById('ed-page');
    if(!ruler || !page) return;
    const fmt = __pageCfg.format;
    const dims = PAGE_FORMATS_MM[fmt] || PAGE_FORMATS_MM.A4;
    let wMm = dims[0];
    if(__pageCfg.orientation === 'landscape'){ wMm = dims[1]; }
    const wPx = mmToPx(wMm);
    const left = mmToPx(__pageCfg.margin_left_mm);
    const right = wPx - mmToPx(__pageCfg.margin_right_mm);
    let ticks = '';
    for(let cm = 0; cm <= Math.ceil(wMm / 10); cm++){
      const x = mmToPx(cm * 10);
      ticks += `<div class="ed-ruler-tick" style="left:${x}px"><span>${cm}</span></div>`;
    }
    ruler.innerHTML = `
      <div class="ed-ruler-inner" style="width:${wPx}px">
        <div class="ed-ruler-area" style="left:${left}px;width:${right-left}px"></div>
        ${ticks}
        <div class="ed-ruler-marker ed-ruler-marker-l" style="left:${left}px" title="Lewy margines: ${__pageCfg.margin_left_mm} mm"></div>
        <div class="ed-ruler-marker ed-ruler-marker-r" style="left:${right}px" title="Prawy margines: ${__pageCfg.margin_right_mm} mm"></div>
      </div>`;
  }

  // ─── USTAWIENIA STRONY (modal) ─────────────────────────────
  function edytorUstStronyPokaz(){
    const m = document.getElementById('ed-page-modal');
    if(!m) return;
    document.getElementById('ed-ps-format').value = __pageCfg.format;
    document.getElementById('ed-ps-orient').value = __pageCfg.orientation;
    document.getElementById('ed-ps-mt').value = __pageCfg.margin_top_mm;
    document.getElementById('ed-ps-mr').value = __pageCfg.margin_right_mm;
    document.getElementById('ed-ps-mb').value = __pageCfg.margin_bottom_mm;
    document.getElementById('ed-ps-ml').value = __pageCfg.margin_left_mm;
    document.getElementById('ed-ps-header').value = __pageCfg.header_text;
    document.getElementById('ed-ps-footer').value = __pageCfg.footer_text;
    document.getElementById('ed-ps-pn').checked = !!__pageCfg.page_numbering;
    document.getElementById('ed-ps-pnfmt').value = __pageCfg.page_number_format;
    document.getElementById('ed-ps-pnfrom').value = String(__pageCfg.page_number_from);
    document.getElementById('ed-ps-justify').value = __pageCfg.justify_default;
    document.getElementById('ed-ps-ls').value = String(__pageCfg.line_spacing);
    document.getElementById('ed-ps-sp').value = __pageCfg.paragraph_spacing_after_pt;
    const fontFamSel = document.getElementById('ed-ps-fontfam');
    if(fontFamSel) fontFamSel.value = __pageCfg.font_family;
    const fontSzInp = document.getElementById('ed-ps-fontsize');
    if(fontSzInp) fontSzInp.value = __pageCfg.font_size_pt;
    m.style.display = 'flex';
  }
  // Wystawienie na window — inline onclick="edytorUstStronyPokaz()" (#ed-pagenum-band) działa w globalnym
  // scope, a funkcja była zadeklarowana lokalnie w IIFE (siostry Zamknij/Zapisz mają window.). Bez tego
  // klik w bandę numeracji stron rzucał ReferenceError.
  window.edytorUstStronyPokaz = edytorUstStronyPokaz;
  window.edytorUstStronyZamknij = function(){
    const m = document.getElementById('ed-page-modal');
    if(m) m.style.display = 'none';
  };
  window.edytorUstStronyZapisz = function(){
    __pageCfg.format = document.getElementById('ed-ps-format').value;
    __pageCfg.orientation = document.getElementById('ed-ps-orient').value;
    __pageCfg.margin_top_mm = parseFloat(document.getElementById('ed-ps-mt').value) || 25;
    __pageCfg.margin_right_mm = parseFloat(document.getElementById('ed-ps-mr').value) || 25;
    __pageCfg.margin_bottom_mm = parseFloat(document.getElementById('ed-ps-mb').value) || 25;
    __pageCfg.margin_left_mm = parseFloat(document.getElementById('ed-ps-ml').value) || 25;
    __pageCfg.header_text = document.getElementById('ed-ps-header').value;
    __pageCfg.footer_text = document.getElementById('ed-ps-footer').value;
    __pageCfg.page_numbering = document.getElementById('ed-ps-pn').checked;
    __pageCfg.page_number_format = document.getElementById('ed-ps-pnfmt').value;
    __pageCfg.page_number_from = parseInt(document.getElementById('ed-ps-pnfrom').value, 10) || 2;
    __pageCfg.justify_default = document.getElementById('ed-ps-justify').value;
    __pageCfg.line_spacing = parseFloat(document.getElementById('ed-ps-ls').value) || 1.15;
    __pageCfg.paragraph_spacing_after_pt = parseInt(document.getElementById('ed-ps-sp').value, 10) || 6;
    const fontFamSel = document.getElementById('ed-ps-fontfam');
    if(fontFamSel) __pageCfg.font_family = fontFamSel.value || 'Cambria';
    const fontSzInp = document.getElementById('ed-ps-fontsize');
    if(fontSzInp){
      const v = parseFloat(fontSzInp.value);
      if(v >= 6 && v <= 48) __pageCfg.font_size_pt = v;
    }
    edytorAplikujUstawieniaStrony();
    edytorAktualizujLinijke();
    edytorUstStronyZamknij();
    edytorZapiszCfg(); // natychmiastowa persystencja
    toast('Ustawienia strony zastosowane (zapisane)', 'ok');
    __dirty = true;
  };

  // Persystencja __pageCfg do localStorage (osobny klucz, niezależny od autozapisu treści)
  function edytorZapiszCfg(){
    try { localStorage.setItem('danaco_edytor_pagecfg', JSON.stringify(__pageCfg)); }
    catch(e){ console.warn('cfg save', e); }
  }
  function edytorWczytajCfg(){
    try {
      const raw = localStorage.getItem('danaco_edytor_pagecfg');
      if(!raw) return;
      const saved = JSON.parse(raw);
      if(saved && typeof saved === 'object'){
        // Tylko nadpisz klucze które istnieją w DEFAULT_PAGE
        for(const k of Object.keys(DEFAULT_PAGE)){
          if(saved[k] !== undefined) __pageCfg[k] = saved[k];
        }
      }
    } catch(e){ console.warn('cfg load', e); }
  }

  function edytorAplikujUstawieniaStrony(){
    const page = document.getElementById('ed-page');
    const area = document.getElementById('ed-area');
    const hdr = document.getElementById('ed-page-header');
    const ftr = document.getElementById('ed-page-footer');
    const pnBand = document.getElementById('ed-pagenum-band');
    if(!page || !area) return;
    const fmt = __pageCfg.format;
    const dims = PAGE_FORMATS_MM[fmt] || PAGE_FORMATS_MM.A4;
    let wMm = dims[0], hMm = dims[1];
    if(__pageCfg.orientation === 'landscape'){ const t = wMm; wMm = hMm; hMm = t; }
    page.style.width = mmToPx(wMm) + 'px';
    // min-height jest ustawiana dynamicznie w edytorAktualizujPodzialStron
    page.style.paddingTop = mmToPx(__pageCfg.margin_top_mm) + 'px';
    page.style.paddingBottom = mmToPx(__pageCfg.margin_bottom_mm) + 'px';
    page.style.paddingLeft = mmToPx(__pageCfg.margin_left_mm) + 'px';
    page.style.paddingRight = mmToPx(__pageCfg.margin_right_mm) + 'px';
    // TRYB WIERNY: nie wymuszaj stylów edytora — scoped CSS importu (LibreOffice)
    // ma pierwszeństwo, dokument zachowuje własną typografię wzoru.
    const __wierny = area.dataset.tryb === 'wierny' || !!area.querySelector('[data-tryb="wierny"]');
    if(__wierny){
      area.style.fontFamily = '';
      area.style.fontSize = '';
      area.style.lineHeight = '';
      area.style.textAlign = '';
    } else {
      area.style.fontFamily = "'"+__pageCfg.font_family+"',Georgia,serif";
      area.style.fontSize = __pageCfg.font_size_pt + 'pt';
      area.style.lineHeight = __pageCfg.line_spacing;
      area.style.textAlign = __pageCfg.justify_default === 'both' ? 'justify' : __pageCfg.justify_default;
    }
    area.style.setProperty('--ed-para-spacing', __pageCfg.paragraph_spacing_after_pt + 'pt');
    // Nagłówek — zsynchronizuj tylko gdy element nie jest focusowany
    if(hdr && document.activeElement !== hdr){
      hdr.textContent = __pageCfg.header_text || '';
    }
    if(ftr && document.activeElement !== ftr){
      ftr.textContent = __pageCfg.footer_text || '';
    }
    // Pasek numeracji stron (osobny, klikalny — pod kartką)
    if(pnBand){
      if(__pageCfg.page_numbering){
        const total = edytorOblIloscStron();
        const fmtTxt = (__pageCfg.page_number_format || 'Strona {n} z {total}')
          .replace('{n}', '1').replace('{total}', String(total));
        const od = __pageCfg.page_number_from > 1 ? ` (od s. ${__pageCfg.page_number_from})` : '';
        pnBand.innerHTML = `<span class="ed-pn-lbl">№</span><span class="ed-pn-val">${esc(fmtTxt)}</span><span class="ed-pn-od">${esc(od)}</span><span class="ed-pn-edit">✎ edytuj</span>`;
        pnBand.style.display = 'inline-flex';
      } else {
        pnBand.innerHTML = '<span class="ed-pn-lbl">№</span><span class="ed-pn-val">Numeracja wyłączona</span><span class="ed-pn-edit">✎ włącz</span>';
        pnBand.style.display = 'inline-flex';
      }
    }
    // Wywołaj paginację po zmianie ustawień
    edytorAktualizujPodzialStron();
  }

  // Wstaw wizualne markery podziału stron (— Strona 2 — itd.) + linie marginesów + ustaw min-height
  function edytorAktualizujPodzialStron(){
    const page = document.getElementById('ed-page');
    const area = document.getElementById('ed-area');
    if(!page || !area) return;
    // TRYB WIERNY: dokument zaimportowany 1:1 (LibreOffice) ma własny layout
    // z tabelami formularza — spacery paginacji rozjeżdżają tabele. Pomiń.
    if(area.dataset.tryb === 'wierny' || area.querySelector('[data-tryb="wierny"]')){
      area.querySelectorAll('.ed-page-spacer').forEach(s => s.remove());
      page.querySelectorAll('.ed-page-break-marker, .ed-margin-guide, .ed-page-num-overlay').forEach(el => el.remove());
      page.style.minHeight = '';
      return;
    }
    const fmt = __pageCfg.format;
    const dims = PAGE_FORMATS_MM[fmt] || PAGE_FORMATS_MM.A4;
    let hMm = dims[1];
    if(__pageCfg.orientation === 'landscape'){ hMm = dims[0]; }
    const pageHpx = mmToPx(hMm);
    const mTop = mmToPx(__pageCfg.margin_top_mm);
    const mBot = mmToPx(__pageCfg.margin_bottom_mm);
    const mLeft = mmToPx(__pageCfg.margin_left_mm);
    const mRight = mmToPx(__pageCfg.margin_right_mm);
    const innerHpx = pageHpx - mTop - mBot;

    const hdr = document.getElementById('ed-page-header');
    const ftr = document.getElementById('ed-page-footer');
    const hdrH = hdr ? hdr.offsetHeight : 0;
    const ftrH = ftr ? ftr.offsetHeight : 0;
    const areaAvailH = Math.max(100, innerHpx - hdrH - ftrH);

    // ─── KROK 1: USUŃ STARE SPACERY i overlaye ─────────────────
    area.querySelectorAll('.ed-page-spacer').forEach(s => s.remove());
    page.querySelectorAll('.ed-page-break-marker, .ed-margin-guide, .ed-page-num-overlay').forEach(el => el.remove());

    // ─── KROK 2: WSTAW SPACERY (rzeczywista paginacja Word-style) ──
    // Spacer obejmuje:
    //   (a) wypełnienie pozostałe na bieżącej stronie (areaAvailH - blockTop)
    //   (b) widoczną przerwę "między stronami" = mBot + mTop
    // Dzięki temu treść nie wchodzi w obszar między marginesami sąsiednich stron.
    let pageNum = 1;
    let pageBottomY = areaAvailH;
    const interPageGap = mBot + mTop;
    const directChildren = [...area.children].filter(c => !c.classList.contains('ed-page-spacer'));
    // Zapisz selekcję by przywrócić po reflowie
    const sel = window.getSelection();
    let savedRange = null;
    if(sel && sel.rangeCount){
      try { savedRange = sel.getRangeAt(0).cloneRange(); } catch(_){ window.__danacoUsterka && window.__danacoUsterka(_, 'hub-edytor.js:1163'); }
    }
    // WYDAJNOŚĆ (P10): rozdzielenie ODCZYT → OBLICZENIA → ZAPIS.
    // Poprzednia wersja przeplatała odczyt offsetTop/offsetHeight z
    // insertBefore(spacer) — każdy wstawiony spacer unieważniał layout,
    // więc kolejny odczyt wymuszał pełny synchroniczny reflow całego
    // dokumentu (O(liczba stron) reflowów dużego contenteditable → przy
    // obszernym piśmie blokada głównego wątku na dziesiątki sekund).
    // FAZA 1 — ODCZYT: geometria wszystkich bloków (jeden reflow)
    const geo = directChildren.map(c => ({ child: c, top: c.offsetTop, h: c.offsetHeight }));
    // FAZA 2 — OBLICZENIA: symulacja przesunięć od spacerów (bez DOM)
    const inserts = [];
    let shift = 0;
    for(const g of geo){
      const top = g.top + shift;
      const bot = top + g.h;
      // Już przeszliśmy aktualną stronę (block jest dalej niż dolny brzeg + gap)
      while(top >= pageBottomY + interPageGap){
        pageBottomY += areaAvailH + interPageGap;
        pageNum++;
      }
      // Blok przekracza dolny brzeg strony — zaplanuj spacer
      if(bot > pageBottomY){
        const nextPageTop = pageBottomY + interPageGap;
        const spacerH = nextPageTop - top;
        if(spacerH > 4 && spacerH < (areaAvailH + interPageGap)){
          inserts.push({ before: g.child, h: spacerH, page: pageNum + 1 });
          shift += spacerH;
          pageBottomY += areaAvailH + interPageGap;
          pageNum++;
        } else if(spacerH >= (areaAvailH + interPageGap)){
          // Blok większy niż cała strona — pozwól mu przepłynąć
          pageBottomY += areaAvailH + interPageGap;
          pageNum++;
        }
      }
    }
    // FAZA 3 — ZAPIS: wszystkie spacery jednym przebiegiem (zero odczytów layoutu)
    for(const ins of inserts){
      const spacer = document.createElement('div');
      spacer.className = 'ed-page-spacer';
      spacer.contentEditable = 'false';
      spacer.setAttribute('data-page', String(ins.page));
      spacer.setAttribute('data-label', 'Strona ' + ins.page);
      spacer.style.height = ins.h + 'px';
      ins.before.parentNode.insertBefore(spacer, ins.before);
    }
    // Przywróć selekcję
    if(savedRange){
      try { sel.removeAllRanges(); sel.addRange(savedRange); } catch(_){ window.__danacoUsterka && window.__danacoUsterka(_, 'hub-edytor.js:1212'); }
    }

    // Liczba stron po reflowie
    const lastChild = area.children[area.children.length - 1];
    let pages = pageNum;
    if(lastChild){
      const lastBot = lastChild.offsetTop + lastChild.offsetHeight;
      const pageWithGap = areaAvailH + interPageGap;
      pages = Math.max(pageNum, Math.ceil(lastBot / pageWithGap));
    }
    pages = Math.max(1, pages);

    // Min-height kartki = pages × pageHpx
    page.style.minHeight = (pages * pageHpx) + 'px';

    // ─── PIONOWE LINIE MARGINESÓW (lewy + prawy) ──────────────
    const guideL = document.createElement('div');
    guideL.className = 'ed-margin-guide ed-mg-v';
    guideL.contentEditable = 'false';
    guideL.style.cssText = 'position:absolute;top:0;bottom:0;left:'+mLeft+'px;width:0;'+
      'border-left:1px dashed rgba(180,140,60,0.45);pointer-events:none;z-index:calc(var(--dn-warstwa-tresc) + 1)';
    page.appendChild(guideL);

    const guideR = document.createElement('div');
    guideR.className = 'ed-margin-guide ed-mg-v';
    guideR.contentEditable = 'false';
    guideR.style.cssText = 'position:absolute;top:0;bottom:0;right:'+mRight+'px;width:0;'+
      'border-left:1px dashed rgba(180,140,60,0.45);pointer-events:none;z-index:calc(var(--dn-warstwa-tresc) + 1)';
    page.appendChild(guideR);

    // ─── POZIOME LINIE MARGINESÓW (góra + dół KAŻDEJ strony) ──
    for(let p = 0; p < pages; p++){
      const topY = p * pageHpx + mTop;
      const botY = (p+1) * pageHpx - mBot;
      const gh1 = document.createElement('div');
      gh1.className = 'ed-margin-guide ed-mg-h';
      gh1.contentEditable = 'false';
      gh1.style.cssText = 'position:absolute;top:'+topY+'px;left:'+mLeft+'px;right:'+mRight+'px;'+
        'height:0;border-top:1px dashed rgba(180,140,60,0.30);pointer-events:none;z-index:calc(var(--dn-warstwa-tresc) + 1)';
      page.appendChild(gh1);
      const gh2 = document.createElement('div');
      gh2.className = 'ed-margin-guide ed-mg-h';
      gh2.contentEditable = 'false';
      gh2.style.cssText = 'position:absolute;top:'+botY+'px;left:'+mLeft+'px;right:'+mRight+'px;'+
        'height:0;border-top:1px dashed rgba(180,140,60,0.30);pointer-events:none;z-index:calc(var(--dn-warstwa-tresc) + 1)';
      page.appendChild(gh2);
    }

    // ─── ROŻKI ARKUSZA — narożniki marginesów (Word-style) ────
    const pageW = parseInt(page.style.width, 10) || mmToPx(__pageCfg.orientation === 'landscape' ? dims[1] : dims[0]);
    for(let p = 0; p < pages; p++){
      const topY = p * pageHpx + mTop;
      const botY = (p+1) * pageHpx - mBot;
      const xL = mLeft;
      const xR = pageW - mRight;
      [
        {y: topY, x: xL, t: 'tl'},
        {y: topY, x: xR, t: 'tr'},
        {y: botY, x: xL, t: 'bl'},
        {y: botY, x: xR, t: 'br'},
      ].forEach(c => {
        const el = document.createElement('div');
        el.className = 'ed-margin-guide ed-mg-corner ed-mg-corner-'+c.t;
        el.contentEditable = 'false';
        el.style.cssText = 'position:absolute;left:'+c.x+'px;top:'+c.y+'px;width:12px;height:12px;'+
          'pointer-events:none;z-index:calc(var(--dn-warstwa-tresc) + 2);transform:translate(-50%,-50%)';
        page.appendChild(el);
      });
    }

    // ─── SNAP: zbierz pozycje końców akapitów (Y w układzie .ed-page) ──
    // Dzięki temu pasek "Strona 3" wpasowuje się MIĘDZY akapity, a nie w środku.
    // pageOffsetTop = offsetTop area względem page (zwykle: padding-top page = margin_top)
    const areaOffsetTop = area.offsetTop; // w obrębie .ed-page
    const blockSnapPoints = []; // [{topY, bottomY}] dla każdego dziecka area
    for(const child of area.children){
      const top = areaOffsetTop + child.offsetTop;
      const bot = top + child.offsetHeight;
      blockSnapPoints.push({top, bot});
    }
    function snapY(targetY){
      // Znajdź "szczelinę" między blokami najbliższą targetY
      if(!blockSnapPoints.length) return targetY;
      let best = targetY; let bestDist = Infinity;
      for(let i = 0; i < blockSnapPoints.length; i++){
        // Środek szczeliny między bottom[i] a top[i+1]
        const bot = blockSnapPoints[i].bot;
        const nextTop = i+1 < blockSnapPoints.length ? blockSnapPoints[i+1].top : bot;
        const gapMid = (bot + nextTop) / 2;
        const d = Math.abs(gapMid - targetY);
        if(d < bestDist){ bestDist = d; best = gapMid; }
      }
      // Jeśli przyciągnięcie jest blisko (< 80px), użyj snappedY, inaczej zostań przy oryginale
      return bestDist < 80 ? best : targetY;
    }

    // ─── PRZERWA MIĘDZY STRONAMI ──────────────────────────────
    const pnEnabled = !!__pageCfg.page_numbering;
    const pnFrom = __pageCfg.page_number_from || 1;
    const pnFmt = __pageCfg.page_number_format || 'Strona {n} z {total}';

    for(let p = 1; p < pages; p++){
      const rawY = p * pageHpx;
      const yPx = snapY(rawY);
      const gap = document.createElement('div');
      gap.className = 'ed-page-break-marker';
      gap.contentEditable = 'false';
      gap.style.cssText = 'position:absolute;left:-14px;right:-14px;top:'+yPx+'px;height:34px;'+
        'transform:translateY(-50%);pointer-events:none;z-index:var(--dn-warstwa-przyklejone)';
      const nDisplay = p + 1;
      let label = 'Strona ' + nDisplay + ' z ' + pages;
      if(pnEnabled && nDisplay >= pnFrom){
        label = pnFmt.replace('{n}', String(nDisplay)).replace('{total}', String(pages));
      }
      gap.innerHTML =
        '<div class="ed-pbm-bg"></div>'+
        '<div class="ed-pbm-label">'+esc(label)+'</div>';
      page.appendChild(gap);
    }

    // ─── NUMERY STRON na każdej stronie (badge przy stopce) ───
    if(pnEnabled){
      for(let p = 0; p < pages; p++){
        const nDisplay = p + 1;
        if(nDisplay < pnFrom) continue;
        const yPx = (p+1) * pageHpx - mBot - 4;
        const align = __pageCfg.page_number_align || 'center';
        const badge = document.createElement('div');
        badge.className = 'ed-page-num-overlay';
        badge.contentEditable = 'false';
        const label = pnFmt.replace('{n}', String(nDisplay)).replace('{total}', String(pages));
        badge.textContent = label;
        let posStyle = '';
        if(align === 'left')        posStyle = 'left:'+(mLeft+4)+'px';
        else if(align === 'right')  posStyle = 'right:'+(mRight+4)+'px';
        else                        posStyle = 'left:50%;transform:translateX(-50%)';
        badge.style.cssText += ';position:absolute;top:'+yPx+'px;'+posStyle;
        page.appendChild(badge);
      }
    }

    // Aktualizuj status info (licznik stron)
    const stat = document.getElementById('ed-status-info');
    if(stat){
      const txt = (area.textContent||'').trim();
      const words = txt.split(/\s+/).filter(Boolean).length;
      const chars = txt.length;
      stat.textContent = pages + ' str. · ' + words + ' słów · ' + chars + ' znaków';
    }
  }

  function edytorEdytujNaglowek(){
    const v = prompt('Nagłówek strony (pojawi się na każdej stronie u góry):', __pageCfg.header_text || '');
    if(v === null) return;
    __pageCfg.header_text = v;
    edytorAplikujUstawieniaStrony();
    __dirty = true;
  }
  function edytorEdytujStopke(){
    const v = prompt('Stopka strony (pojawi się na dole — pod ewentualnym numerem):', __pageCfg.footer_text || '');
    if(v === null) return;
    __pageCfg.footer_text = v;
    edytorAplikujUstawieniaStrony();
    __dirty = true;
  }

  // ─── TABELA (modal) ────────────────────────────────────────
  function edytorPokazTabelaModal(){
    const m = document.getElementById('ed-table-modal');
    if(m) m.style.display = 'flex';
  }
  window.edytorTabelaZamknij = function(){
    const m = document.getElementById('ed-table-modal');
    if(m) m.style.display = 'none';
  };
  window.edytorTabelaWstaw = function(){
    const rows = parseInt(document.getElementById('ed-tab-rows').value, 10) || 3;
    const cols = parseInt(document.getElementById('ed-tab-cols').value, 10) || 3;
    const hasHead = document.getElementById('ed-tab-header').checked;
    const hasBorder = document.getElementById('ed-tab-border').checked;
    const border = hasBorder ? '1px solid #c0bcb4' : 'none';
    let html = `<table class="ed-table" style="border-collapse:collapse;width:100%;margin:14px 0"><tbody>`;
    for(let i=0;i<rows;i++){
      html += '<tr>';
      const tag = (i===0 && hasHead) ? 'th' : 'td';
      const baseStyle = `border:${border};padding:6px 10px;min-width:60px;` + (tag==='th'?'background:#f6f4ef;font-weight:600;':'');
      for(let j=0;j<cols;j++){
        html += `<${tag} style="${baseStyle}"><br></${tag}>`;
      }
      html += '</tr>';
    }
    html += '</tbody></table><p><br></p>';
    document.execCommand('insertHTML', false, html);
    edytorTabelaZamknij();
  };

  // ─── AUTOZAPIS (localStorage) ──────────────────────────────
  function edytorAutosave(){
    if(!__dirty) return;
    const area = document.getElementById('ed-area');
    if(!area) return;
    const data = {
      tytul: getEdytorTytul(),
      case_id: getEdytorCaseId(),
      status: getEdytorStatus(),
      tresc: area.innerHTML,
      pageCfg: __pageCfg,
      ts: new Date().toISOString(),
    };
    try {
      localStorage.setItem('danaco_edytor_autosave', JSON.stringify(data));
      const el = document.getElementById('ed-autosave-info');
      if(el) el.textContent = '⤓ autozapis '+new Date().toLocaleTimeString('pl-PL');
      __dirty = false;
    } catch(e){ window.__danacoUsterka && window.__danacoUsterka(e, 'hub-edytor.js:1427'); }
  }
  function edytorWczytajAutosave(){
    try {
      const raw = localStorage.getItem('danaco_edytor_autosave');
      if(!raw) return;
      const d = JSON.parse(raw);
      // Pytaj tylko jeśli edytor pusty
      const area = document.getElementById('ed-area');
      if(area && (area.innerHTML.trim() === '' || area.innerHTML.trim() === '<br>')){
        if(d.tresc && confirm('Znaleziono autozapis z '+window.__danacoData.sformatujZCzasem(d.ts)+'. Wczytać?')){
          area.innerHTML = d.tresc;
          if(d.tytul) document.getElementById('ed-title').value = d.tytul;
          if(d.case_id){ document.getElementById('ed-case').value = d.case_id; edytorOnCaseChange(); }
          if(d.status) document.getElementById('ed-status').value = d.status;
          if(d.pageCfg) Object.assign(__pageCfg, d.pageCfg);
          edytorAplikujUstawieniaStrony();
          edytorAktualizujLinijke();
        }
      }
    } catch(e){ window.__danacoUsterka && window.__danacoUsterka(e, 'hub-edytor.js:1447'); }
  }

  // ─── ZAŁĄCZNIKI Z AKT SPRAWY ───────────────────────────────
  window.edytorPokazZalaczniki = function(){
    const panel = document.getElementById('ed-sidepanel');
    if(!panel) return;
    panel.style.display = 'block';
    const caseId = document.getElementById('ed-case').value;
    if(caseId) edytorZaladujZalaczniki(caseId);
  };
  window.edytorUkryjZalaczniki = function(){
    const panel = document.getElementById('ed-sidepanel');
    if(panel) panel.style.display = 'none';
  };
  async function edytorZaladujZalaczniki(caseId){
    const list = document.getElementById('ed-attach-list');
    if(!list) return;
    list.innerHTML = '<div class="ed-empty">Ładowanie…</div>';
    if(!LIVE){
      list.innerHTML = '<div class="ed-empty" style="color:#b4570a">'
        + '⚠ Załączniki wymagają połączenia z serwerem Danaco Hub.</div>';
      return;
    }
    let resp, r;
    const url = '/api/case/' + encodeURIComponent(caseId) + '/attachments';
    try {
      resp = await fetch(API + url, {cache: 'no-store'});
    } catch(e){
      list.innerHTML = `<div class="ed-empty" style="color:#b4570a">⚠ Błąd sieci: ${esc(e.message||e)}<br><small>Sprawdź czy serwer Danaco działa na <code>${esc(API)}</code>.</small></div>`;
      return;
    }
    if(!resp.ok){
      let detail = 'HTTP ' + resp.status;
      try { const j = await resp.json(); if(j.error) detail += ' — ' + j.error; } catch(_){ window.__danacoUsterka && window.__danacoUsterka(_, 'hub-edytor.js:1481'); }
      if(resp.status === 404){
        list.innerHTML = `<div class="ed-empty" style="color:#b4570a">⚠ Endpoint nie znaleziony (${esc(detail)}).<br>`
          + `<small>Najczęściej: serwer uruchomiony przed dodaniem nowych endpointów.<br>`
          + `<strong>Zrestartuj serwer Danaco Hub.</strong></small></div>`;
      } else {
        list.innerHTML = `<div class="ed-empty" style="color:#b4570a">⚠ Błąd serwera: ${esc(detail)}<br><small>Sprawa <code>${esc(caseId)}</code></small></div>`;
      }
      console.error('[edytor] attachments error', detail, 'URL:', url);
      return;
    }
    try { r = await resp.json(); }
    catch(e){
      list.innerHTML = '<div class="ed-empty" style="color:#b4570a">⚠ Niepoprawna odpowiedź serwera (nie JSON).</div>';
      return;
    }
    const files = r.files || [];
    const pisma = r.pisma || [];
    let html = '';
    // ─── Drafty Claude (artefakty sekcyjne MD z _claude/) ───
    // Źródłem pisma generowanego przez silnik/Claude jest draft sekcyjny (md+json),
    // NIE re-import DOCX — dzięki temu edytor dostaje strukturę bez strat.
    let artefakty = [];
    try {
      const ra = await apiGet('/api/case/'+encodeURIComponent(caseId)+'/artefakty');
      artefakty = (ra && ra.artefakty) || [];
    } catch(e){ window.__danacoUsterka && window.__danacoUsterka(e, 'hub-edytor.js:1507'); }
    // Lista „Drafty Claude — sekcje" — ograniczona do artefaktów pism (brief/redaktor),
    // bo plik_md emituje KAŻDY agent (mapa/karta/analizy też) i mieszał typy w tej liście.
    const PISMA_AGENCI = ['agent-7-brief','agent-8-redaktor'];
    const artPisma = artefakty.filter(a => a.plik_md && PISMA_AGENCI.includes(a.agent));
    if(artPisma.length){
      html += '<div class="ed-attach-section">Drafty Claude — sekcje ('+artPisma.length+')</div>';
      html += artPisma.slice(0, 30).map(a => {
        // Pokrycie względem oczekiwanych sekcji presetu (window.__PROTOKOL_PRESETY[a.agent].sekcje),
        // zamiast surowego licznika nagłówków sugerującego kompletność.
        const expected = (window.__PROTOKOL_PRESETY && window.__PROTOKOL_PRESETY[a.agent] && window.__PROTOKOL_PRESETY[a.agent].sekcje) || [];
        const have = a.sekcje_klucze || [];
        const sekcjeTxt = expected.length
          ? (have.filter(s => expected.includes(s)).length + '/' + expected.length + ' sekcji')
          : (have.length + ' sekcji wykrytych');
        return `
        <div class="ed-attach-item">
          <div class="ed-attach-meta">
            <div class="ed-attach-name">${esc(a.title||a.agent)}</div>
            <div class="ed-attach-sub">v${esc(String(a.wersja||'?'))} · ${esc((a.data_utworzenia||'').slice(0,16).replace('T',' '))} · ${esc(sekcjeTxt)}</div>
          </div>
          <button class="btn ghost sm" onclick="edytorWklejArtefakt('${jsA(caseId)}','${jsA(a.plik_md)}','${jsA((a.title||a.agent||'').replace(/'/g,''))}')" title="Wczytaj draft (sekcje MD) do edytora">⤵</button>
        </div>`;
      }).join('');
    }
    if(pisma.length){
      html += '<div class="ed-attach-section">Pisma w sprawie ('+pisma.length+')</div>';
      html += pisma.map(p => `
        <div class="ed-attach-item">
          <div class="ed-attach-meta">
            <div class="ed-attach-name">${esc(p.tytul||'(pismo)')}</div>
            <div class="ed-attach-sub">${esc(p.data||'')} · ${esc(p.status||'')}</div>
          </div>
          <button class="btn ghost sm" onclick="edytorWklejPismoZeSprawy('${jsA(caseId)}','${jsA(p.id||'')}')" title="Wklej treść pisma do edytora">⤵</button>
        </div>`).join('');
    }
    if(files.length){
      html += '<div class="ed-attach-section">Pliki z folderu sprawy ('+files.length+')</div>';
      html += files.map(f => `
        <div class="ed-attach-item">
          <div class="ed-attach-meta">
            <div class="ed-attach-name" title="${esc(f.path)}">${esc(f.nazwa)}</div>
            <div class="ed-attach-sub">${esc(f.ext.toUpperCase()||'?')} · ${formatRozmiar(f.rozmiar)} · ${esc(f.modyfikacja||'')}</div>
          </div>
          <div class="ed-attach-actions">
            ${(['docx','md','html','htm','txt'].includes(f.ext))
              ? `<button class="btn ghost sm" onclick="edytorWklejPlikSprawy('${jsA(caseId)}','${jsA(f.path)}')" title="Wklej zawartość">⤵</button>`
              : ''}
            <button class="btn ghost sm" onclick="edytorWstawJakoZalacznik('${jsA(caseId)}','${jsA(f.path)}','${jsA(f.nazwa)}')" title="Dodaj do listy załączników"><svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21.44 11.05l-9.19 9.19a6 6 0 0 1-8.49-8.49l9.19-9.19a4 4 0 0 1 5.66 5.66l-9.2 9.19a2 2 0 0 1-2.83-2.83l8.49-8.48"/></svg></button>
            <a class="btn ghost sm" href="/pliki/${esc((r.folder||'').split(/[\\\/]/).pop()||'')}/${esc(f.path)}" target="_blank" title="Otwórz w nowej karcie">↗</a>
          </div>
        </div>`).join('');
    }
    if(!html){
      html = '<div class="ed-empty">'
        + 'Folder sprawy jest pusty (brak plików, pism, dokumentów).<br>'
        + `<small>Folder: <code>${esc((r.folder||'').split(/[\\\/]/).slice(-2).join('/'))}</code></small><br><br>`
        + '<small>Dodaj pliki w sekcji Akta sprawy lub przez Skaner OCR.</small>'
        + '</div>';
    } else {
      // Pasek dodawania pliku z dysku do akt sprawy
      html = `<div class="ed-attach-uploadbar">
        <label class="btn ghost sm" style="cursor:pointer">Dołącz nowy plik
          <input type="file" id="ed-attach-upload" multiple style="display:none" onchange="edytorDolaczPlikiDoAkt('${jsA(caseId)}', event)">
        </label>
      </div>` + html;
    }
    list.innerHTML = html;
  }

  // Dołącz pliki z dysku do folderu sprawy (przez nowy endpoint)
  window.edytorDolaczPlikiDoAkt = async function(caseId, ev){
    const files = ev.target.files;
    if(!files || !files.length) return;
    if(!LIVE){ toast('Tryb DEMO — wymagany serwer','warn'); return; }
    let ok = 0, fail = 0;
    for(const f of files){
      try {
        const buf = await f.arrayBuffer();
        const b64 = arrayBufferToBase64(buf);
        const r = await apiPost('/api/case/'+encodeURIComponent(caseId)+'/upload-file', {
          nazwa: f.name, content_base64: b64
        });
        if(r) ok++; else fail++;
      } catch(e){ fail++; console.error('upload', f.name, e); }
    }
    toast(`Dołączono ${ok}/${files.length} ${fail?`(${fail} błędów)`:''}`, fail?'warn':'ok');
    ev.target.value = '';
    edytorZaladujZalaczniki(caseId);
  };

  function formatRozmiar(b){
    if(!b) return '0 B';
    if(b < 1024) return b+' B';
    if(b < 1048576) return (b/1024).toFixed(1)+' kB';
    return (b/1048576).toFixed(1)+' MB';
  }

  window.edytorWklejPismoZeSprawy = async function(caseId, pismoId){
    const c = await apiGet('/api/case/'+encodeURIComponent(caseId));
    if(!c){ toast('Brak danych sprawy','warn'); return; }
    const p = (c.pisma||[]).find(x => x.id === pismoId);
    if(!p){ toast('Nie znaleziono pisma','warn'); return; }
    // tresc_html bez zmian; MD konwertujemy strukturalnie (nagłówki/listy/bold),
    // NIE spłaszczamy do <pre> — to gubiło całe formatowanie pisma.
    const html = p.tresc_html
      || edytorKonwertujKlient(p.tresc_md || p.tresc || '', 'md')
      || ('<p>'+esc(p.tresc_md||p.tresc||'')+'</p>');
    document.getElementById('ed-area').focus();
    document.execCommand('insertHTML', false, '<hr><h3>'+esc(p.tytul||'Pismo')+'</h3>'+html+'<hr>');
    toast('Wklejono pismo: '+(p.tytul||pismoId),'ok');
  };

  window.edytorWklejPlikSprawy = async function(caseId, relPath){
    const r = await apiGet('/api/case/'+encodeURIComponent(caseId)+'/attachment-content?path='+encodeURIComponent(relPath));
    if(!r){ toast('Błąd odczytu pliku','warn'); return; }
    let html;
    if(r.format === 'html') html = r.content;
    else if(r.format === 'md') {
      // Prosta konwersja MD → HTML
      html = r.content
        .replace(/^### (.+)$/gm, '<h3>$1</h3>')
        .replace(/^## (.+)$/gm, '<h2>$1</h2>')
        .replace(/^# (.+)$/gm, '<h1>$1</h1>')
        .replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>')
        .replace(/^- (.+)$/gm, '<li>$1</li>')
        .replace(/(<li>.*<\/li>\s*)+/g, m => '<ul>'+m+'</ul>')
        .replace(/\n\n+/g, '</p><p>');
      html = '<p>'+html+'</p>';
    }
    else if(r.format === 'txt') html = r.content.split(/\n\n/).map(p=>'<p>'+esc(p).replace(/\n/g,'<br>')+'</p>').join('');
    else { toast('Format binarny — wstaw jako załącznik','warn'); return; }
    document.getElementById('ed-area').focus();
    document.execCommand('insertHTML', false, '<hr><div class="ed-source-note" style="font:italic 10pt system-ui;color:var(--text-3);margin:0 0 8px">↳ z pliku: '+esc(r.nazwa)+'</div>'+html+'<hr>');
    toast('Wklejono: '+r.nazwa,'ok');
  };

  window.edytorWstawJakoZalacznik = function(caseId, relPath, nazwa){
    const area = document.getElementById('ed-area');
    let zal = area.querySelector('.ed-zalaczniki');
    if(!zal){
      zal = document.createElement('div');
      zal.className = 'ed-zalaczniki';
      zal.contentEditable = 'true';
      zal.innerHTML = '<h4 style="font:600 12pt Cambria,serif;margin:24px 0 8px">Załączniki:</h4><ol style="padding-left:24px"></ol>';
      area.appendChild(zal);
    }
    const ol = zal.querySelector('ol');
    const li = document.createElement('li');
    li.textContent = nazwa;
    ol.appendChild(li);
    toast('Dodano do załączników: '+nazwa,'ok');
    __dirty = true;
  };

  // ─── IMPORT (DOCX / MD / HTML / TXT) ───────────────────────
  window.edytorImportujPlik = function(){
    const inp = document.getElementById('ed-import-file');
    if(inp){ inp.value = ''; inp.click(); }
  };

  // Kodowanie ArrayBuffer → base64 — chunked, bez RangeError dla dużych plików
  function arrayBufferToBase64(buf){
    const bytes = new Uint8Array(buf);
    const CHUNK = 0x8000; // 32 KB — bezpieczny rozmiar dla apply()
    let binary = '';
    for(let i = 0; i < bytes.length; i += CHUNK){
      const slice = bytes.subarray(i, Math.min(i + CHUNK, bytes.length));
      binary += String.fromCharCode.apply(null, slice);
    }
    return btoa(binary);
  }

  window.edytorImportFileSelected = function(ev){
    const f = ev.target.files && ev.target.files[0];
    if(!f){ return; }
    const ext = (f.name.split('.').pop() || '').toLowerCase();
    const isText = (ext === 'md' || ext === 'markdown' || ext === 'html' || ext === 'htm' || ext === 'txt');
    const isDocx = (ext === 'docx');
    if(!isText && !isDocx){
      toast('Nieobsługiwany format: .'+ext+' (obsługiwane: DOCX, MD, HTML, TXT)', 'warn');
      ev.target.value = '';
      return;
    }
    toast('Importowanie: '+f.name+' ('+formatRozmiar(f.size)+')…', 'ok');
    const reader = new FileReader();
    reader.onerror = () => { toast('Błąd odczytu pliku: '+(reader.error&&reader.error.message||''), 'warn'); };
    if(isDocx){
      reader.onload = async (e) => {
        try {
          const b64 = arrayBufferToBase64(e.target.result);
          await edytorImportujPostBody({nazwa: f.name, format: 'docx', content_base64: b64}, f);
        } catch(err){
          console.error('[edytor] import DOCX', err);
          toast('Błąd kodowania DOCX: '+(err.message||err), 'warn');
        }
      };
      reader.readAsArrayBuffer(f);
    } else {
      reader.onload = async (e) => {
        const fmt = (ext === 'md' || ext === 'markdown') ? 'md' :
                    (ext === 'html' || ext === 'htm') ? 'html' : 'txt';
        // Konwersja klienta — działa nawet bez serwera (DEMO)
        const html = edytorKonwertujKlient(e.target.result, fmt);
        if(html){
          await edytorWstawZImportu(html, f.name.replace(/\.[^.]+$/, ''), f.name);
        } else {
          // Fallback — spróbuj serwerową konwersję
          await edytorImportujPostBody({nazwa: f.name, format: fmt, content: e.target.result}, f);
        }
      };
      reader.readAsText(f);
    }
    ev.target.value = '';
  };

  // Konwersja po stronie klienta (MD/HTML/TXT) — działa offline / w DEMO
  function edytorKonwertujKlient(content, fmt){
    if(fmt === 'html'){
      const m = content.match(/<body[^>]*>([\s\S]*?)<\/body>/i);
      const surowy = m ? m[1] : content;
      // Plik .html z dysku to ta sama droga wejścia co wklejka ze schowka:
      // treść z dowolnego źródła, wstawiana potem przez innerHTML albo
      // insertHTML. `innerHTML` nie wykonuje <script>, ale atrybuty zdarzeń
      // na wstawionych elementach owszem. Przepuszczamy więc przez to samo
      // czyszczenie co wklejkę (zrodlo/wklejony-html.js).
      return edytorOczyscHTML(surowy);
    }
    if(fmt === 'txt'){
      const paras = content.split(/\r?\n\r?\n/).filter(p => p.trim());
      return paras.map(p => '<p>'+esc(p).replace(/\r?\n/g, '<br>')+'</p>').join('');
    }
    if(fmt === 'md'){
      // Strip YAML front-matter
      let md = content.replace(/^---[\s\S]*?---\s*/m, '');
      const blocks = md.split(/\r?\n\s*\r?\n/);
      const out = [];
      for(const blk of blocks){
        const b = blk.trim();
        if(!b) continue;
        if(b.startsWith('#### ')) { out.push('<h4>'+esc(b.slice(5))+'</h4>'); continue; }
        if(b.startsWith('### '))  { out.push('<h3>'+esc(b.slice(4))+'</h3>'); continue; }
        if(b.startsWith('## '))   { out.push('<h2>'+esc(b.slice(3))+'</h2>'); continue; }
        if(b.startsWith('# '))    { out.push('<h1>'+esc(b.slice(2))+'</h1>'); continue; }
        if(/^[-*]\s+/.test(b)){
          const items = b.split(/\r?\n/).filter(l => /^[-*]\s+/.test(l))
            .map(l => '<li>'+esc(l.replace(/^[-*]\s+/, ''))+'</li>').join('');
          out.push('<ul>'+items+'</ul>'); continue;
        }
        if(/^\d+\.\s+/.test(b)){
          const items = b.split(/\r?\n/).filter(l => /^\d+\.\s+/.test(l))
            .map(l => '<li>'+esc(l.replace(/^\d+\.\s+/, ''))+'</li>').join('');
          out.push('<ol>'+items+'</ol>'); continue;
        }
        if(/^[-=_]{3,}\s*$/.test(b)){ out.push('<hr>'); continue; }
        // Inline: **bold** *italic* __underline__
        let p = esc(b);
        p = p.replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>');
        p = p.replace(/__([^_]+)__/g, '<u>$1</u>');
        p = p.replace(/(?<!\*)\*([^*\n]+)\*(?!\*)/g, '<em>$1</em>');
        p = p.replace(/\r?\n/g, '<br>');
        out.push('<p>'+p+'</p>');
      }
      return out.join('\n');
    }
    return '';
  }

  async function edytorWstawZImportu(html, tytulSugerowany, nazwaPlik, tryb){
    if(!html){ toast('Pusty dokument', 'warn'); return; }
    const replace = confirm('Zastąpić obecną treść edytora zaimportowanym dokumentem?\n\nOK = zastąp całość\nAnuluj = wklej po kursorze');
    const area = document.getElementById('ed-area');
    if(replace){
      area.innerHTML = html;
      const titleInp = document.getElementById('ed-title');
      if(titleInp && !titleInp.value && tytulSugerowany) titleInp.value = tytulSugerowany;
      // Tryb wierny (import LibreOffice 1:1): flaga na obszarze edycji —
      // wyłącza paginację spacerami i wymusza eksport przez soffice.
      if(tryb === 'wierny') area.dataset.tryb = 'wierny';
      else delete area.dataset.tryb;
    } else {
      area.focus();
      document.execCommand('insertHTML', false, html);
      if(tryb === 'wierny') area.dataset.tryb = 'wierny';
    }
    edytorAplikujUstawieniaStrony();
    toast('Zaimportowano: '+(nazwaPlik||tytulSugerowany||'dokument')+(tryb==='wierny'?' (tryb wierny — układ 1:1)':''), 'ok');
    __dirty = true;
  }

  async function edytorImportujPostBody(body, fileRef){
    if(!LIVE){
      if(body.format === 'docx'){
        toast('Import DOCX wymaga połączenia z serwerem Danaco Hub.', 'warn');
      } else {
        toast('Tryb DEMO — brak połączenia z serwerem', 'warn');
      }
      return;
    }
    let resp;
    // DOCX → najpierw tor WIERNY (LibreOffice, układ 1:1); przy 404/503
    // (stary serwer / brak soffice) fallback na klasyczny /api/pismo/import.
    if(body.format === 'docx'){
      try {
        resp = await fetch(API + '/api/pismo/import-docx', {
          method: 'POST',
          headers: {'Content-Type': 'application/json'},
          body: JSON.stringify({nazwa: body.nazwa, content_base64: body.content_base64}),
        });
        if(resp.ok){
          let rw = null;
          try { rw = await resp.json(); } catch(_){ window.__danacoUsterka && window.__danacoUsterka(_, 'hub-edytor.js:1812'); }
          if(rw && rw.html){
            await edytorWstawZImportu(rw.html, rw.tytul || (fileRef && fileRef.name.replace(/\.[^.]+$/, '')), body.nazwa, rw.tryb);
            return;
          }
        } else if(resp.status !== 404 && resp.status !== 503){
          let det = 'HTTP ' + resp.status;
          try { const j = await resp.json(); if(j.error) det += ' — ' + j.error; } catch(_){ window.__danacoUsterka && window.__danacoUsterka(_, 'hub-edytor.js:1819'); }
          console.warn('[edytor] import-docx (wierny) odrzucony, fallback:', det);
        }
      } catch(e){ console.warn('[edytor] import-docx (wierny) błąd sieci, fallback:', e); }
    }
    try {
      resp = await fetch(API + '/api/pismo/import', {
        method: 'POST',
        headers: {'Content-Type': 'application/json'},
        body: JSON.stringify(body),
      });
    } catch(e){
      toast('Błąd sieci: '+(e.message||e), 'warn');
      return;
    }
    if(!resp.ok){
      let detail = 'HTTP ' + resp.status;
      try {
        const errJson = await resp.json();
        if(errJson && errJson.error) detail += ' — ' + errJson.error;
      } catch(_){ try { detail += ' — ' + (await resp.text()).slice(0, 200); } catch(__){ window.__danacoUsterka && window.__danacoUsterka(__, 'hub-edytor.js:1839'); } }
      toast('Serwer odrzucił import: '+detail, 'warn');
      console.error('[edytor] import error', detail);
      return;
    }
    let r;
    try { r = await resp.json(); }
    catch(e){ toast('Niepoprawna odpowiedź serwera', 'warn'); return; }
    if(!r || !r.html){
      toast('Import zwrócił pustą treść (sprawdź plik)', 'warn');
      return;
    }
    await edytorWstawZImportu(r.html, r.tytul || (fileRef && fileRef.name.replace(/\.[^.]+$/, '')), body.nazwa);
  }

  // ─── WYKRYWANIE STANU FORMATOWANIA ─────────────────────────
  function edytorWykryjStanFormatowania(){
    try {
      // 1) Komendy które wykrywa execCommand
      const cmdMap = {
        'bold': 'bold', 'italic': 'italic', 'underline': 'underline',
        'strikeThrough': 'strikeThrough', '__sub': 'subscript', '__sup': 'superscript',
        'insertUnorderedList': 'insertUnorderedList', 'insertOrderedList': 'insertOrderedList',
        'justifyLeft': 'justifyLeft', 'justifyCenter': 'justifyCenter',
        'justifyRight': 'justifyRight', 'justifyFull': 'justifyFull',
      };
      for(const [btnCmd, qCmd] of Object.entries(cmdMap)){
        const btn = document.querySelector('.ed-btn[data-cmd="'+btnCmd+'"]');
        if(!btn) continue;
        let on = false;
        try { on = document.queryCommandState(qCmd); } catch(_){ window.__danacoUsterka && window.__danacoUsterka(_, 'hub-edytor.js:1869'); }
        btn.classList.toggle('active', !!on);
      }

      // 2) Detekcja na podstawie DOM (bardziej niezawodna niż queryCommandState)
      const sel = window.getSelection();
      if(!sel || !sel.rangeCount) return;
      let node = sel.getRangeAt(0).startContainer;
      if(node.nodeType === 3) node = node.parentNode;

      // Czy w danym elemencie istnieje przodek o tag-ach…
      const ancestors = [];
      let n = node;
      const area = document.getElementById('ed-area');
      while(n && n !== area && n !== document.body){
        ancestors.push(n);
        n = n.parentNode;
      }
      const hasTag = (tagNames) => ancestors.some(a => a.nodeType === 1 && tagNames.includes(a.tagName));

      // formatBlock: podświetl H1/H2/H3/H4/P
      ['H1','H2','H3','H4','P','BLOCKQUOTE','PRE'].forEach(tag => {
        const btn = document.querySelector('.ed-btn[data-cmd="formatBlock"][data-arg="'+tag+'"]');
        if(btn) btn.classList.toggle('active', hasTag([tag]));
      });

      // Listy (jeśli queryCommandState zawiodło)
      const btnUL = document.querySelector('.ed-btn[data-cmd="insertUnorderedList"]');
      const btnOL = document.querySelector('.ed-btn[data-cmd="insertOrderedList"]');
      if(btnUL && hasTag(['UL'])) btnUL.classList.add('active');
      if(btnOL && hasTag(['OL'])) btnOL.classList.add('active');

      // Bold/italic/underline z DOM (dla pewności)
      if(hasTag(['STRONG','B']))  document.querySelector('.ed-btn[data-cmd="bold"]')?.classList.add('active');
      if(hasTag(['EM','I']))      document.querySelector('.ed-btn[data-cmd="italic"]')?.classList.add('active');
      if(hasTag(['U']))           document.querySelector('.ed-btn[data-cmd="underline"]')?.classList.add('active');
      if(hasTag(['S','STRIKE','DEL'])) document.querySelector('.ed-btn[data-cmd="strikeThrough"]')?.classList.add('active');
      if(hasTag(['SUB']))         document.querySelector('.ed-btn[data-cmd="__sub"]')?.classList.add('active');
      if(hasTag(['SUP']))         document.querySelector('.ed-btn[data-cmd="__sup"]')?.classList.add('active');

      // Justowanie z computed style
      const blockEl = ancestors.find(a => a.nodeType === 1 && /^(P|H1|H2|H3|H4|LI|BLOCKQUOTE|PRE|DIV)$/.test(a.tagName));
      if(blockEl){
        const al = (window.getComputedStyle(blockEl).textAlign || '').toLowerCase();
        const alignMap = {'left':'justifyLeft','start':'justifyLeft',
                          'center':'justifyCenter',
                          'right':'justifyRight','end':'justifyRight',
                          'justify':'justifyFull'};
        const wantedCmd = alignMap[al];
        ['justifyLeft','justifyCenter','justifyRight','justifyFull'].forEach(c => {
          const b = document.querySelector('.ed-btn[data-cmd="'+c+'"]');
          if(b){
            if(c === wantedCmd) b.classList.add('active');
            else b.classList.remove('active');
          }
        });
      }

      // Aktualizuj dropdowny font/rozmiar pod aktualną selekcją
      try {
        const cs = window.getComputedStyle(node.nodeType === 1 ? node : node.parentNode);
        const fontFam = (cs.fontFamily || '').replace(/['"]/g,'').split(',')[0].trim();
        const fSel = document.getElementById('ed-fontFamily');
        if(fSel && fontFam){
          for(const opt of fSel.options){
            if(opt.value === fontFam){ fSel.value = fontFam; break; }
          }
        }
        const fontSizePx = parseFloat(cs.fontSize);
        if(fontSizePx > 0){
          const pt = fontSizePx * 0.75; // 1pt = 1.333px
          const sSel = document.getElementById('ed-fontSize');
          if(sSel){
            // Znajdź najbliższą wartość w opcjach
            let best = null, bestDiff = Infinity;
            for(const opt of sSel.options){
              const v = parseFloat(opt.value);
              if(!isNaN(v)){
                const d = Math.abs(v - pt);
                if(d < bestDiff){ bestDiff = d; best = opt.value; }
              }
            }
            if(best != null) sSel.value = best;
          }
        }
      } catch(_){ window.__danacoUsterka && window.__danacoUsterka(_, 'hub-edytor.js:1954'); }
    } catch(e){ window.__danacoUsterka && window.__danacoUsterka(e, 'hub-edytor.js:1955'); }
  }

  // ─── GETTERY ───────────────────────────────────────────────
  function getEdytorTresc(){
    // Klonuj i usuń wewnętrzne spacery paginacji + inne overlaye nie do eksportu
    const area = document.getElementById('ed-area');
    if(!area) return '';
    const clone = area.cloneNode(true);
    clone.querySelectorAll('.ed-page-spacer, .ed-margin-guide, .ed-page-num-overlay, .ed-page-break-marker').forEach(el => el.remove());
    return clone.innerHTML;
  }
  function getEdytorTytul(){ return (document.getElementById('ed-title').value || 'pismo').trim(); }
  function getEdytorCaseId(){ return document.getElementById('ed-case').value || ''; }
  function getEdytorStatus(){ return document.getElementById('ed-status').value || 'szkic'; }

  // ─── ZAPISY / EKSPORTY ─────────────────────────────────────
  window.edytorWyczysc = function(){
    if(!confirm('Wyczyścić treść edytora? (autozapis zostanie usunięty)')) return;
    const __areaClr = document.getElementById('ed-area');
    __areaClr.innerHTML = '';
    delete __areaClr.dataset.tryb;
    __currentEditedPismo = null;
    __dirty = false;
    try { localStorage.removeItem('danaco_edytor_autosave'); } catch(e){ window.__danacoUsterka && window.__danacoUsterka(e, 'hub-edytor.js:1979'); }
    document.getElementById('ed-status-info').textContent = '— wyczyszczono';
    document.getElementById('ed-autosave-info').textContent = '';
    edytorAktualizujPodzialStron();
  };

  window.edytorZapiszDoSprawy = async function(){
    const caseId = getEdytorCaseId();
    if(!caseId){ toast('Wybierz sprawę z dropdownu','warn'); return; }
    const tytul = getEdytorTytul();
    const tresc = getEdytorTresc();
    if(!tresc || tresc === '<br>'){ toast('Pusta treść pisma','warn'); return; }
    const entry = {
      data: new Date().toISOString().slice(0,10),
      tytul: tytul,
      status: getEdytorStatus(),
      zrodlo: 'edytor_wewnetrzny',
      tresc_html: tresc,
      tresc_md: '',
      page_cfg: __pageCfg,
    };
    if(!LIVE){ toast('Tryb DEMO — zapisano lokalnie (autozapis)','warn'); return; }
    const r = await fetch(API+'/api/case/'+encodeURIComponent(caseId)+'/append/pisma', {
      method:'POST', headers:{'Content-Type':'application/json'}, body: JSON.stringify(entry)
    });
    if(r.ok){
      toast('Zapisano do sprawy ('+entry.status+')','ok');
      document.getElementById('ed-status-info').textContent = 'zapisano '+new Date().toLocaleTimeString('pl-PL');
      const dz = { data: new Date().toISOString().slice(0,10), typ: 'pismo_wyslane', opis: 'Wytworzono pismo: '+tytul };
      fetch(API+'/api/case/'+encodeURIComponent(caseId)+'/append/dziennik', {
        method:'POST', headers:{'Content-Type':'application/json'}, body: JSON.stringify(dz)
      });
      __dirty = false;
    } else {
      toast('Błąd zapisu HTTP '+r.status,'warn');
    }
  };

  // Eksport DOCX/PDF — ZAWSZE przez szablony DOCX pluginu Danaco
  // (szablon pism.docx — obszerne A–J / szablon pism krótkich.docx).
  // Serwer raportuje nagłówkiem X-Szablon-Uzyty czy szablon był dostępny
  // (fallback stdlib bez brandingu — komunikat dla operatora).
  window.edytorEksportSzablon = async function(fmt){
    const tytul = getEdytorTytul();
    const tresc = getEdytorTresc();
    if(!tresc.trim()){ toast('Pusta treść','warn'); return; }
    if(!LIVE){ toast('Tryb DEMO — eksport wymaga serwera','warn'); return; }
    // TRYB WIERNY: dokument ma własny layout (wzór sądowy) — eksport przez
    // LibreOffice (HTML→DOCX/PDF), BEZ szablonu A–J i bez pytania o wariant.
    const __areaEl = document.getElementById('ed-area');
    const __wierny = __areaEl && (__areaEl.dataset.tryb === 'wierny' || /data-tryb="wierny"/.test(tresc));
    let wariant = 'pelny';
    if(__wierny){
      toast('Generowanie '+fmt.toUpperCase()+' (tryb wierny — układ 1:1)…','ok');
    } else {
      try {
        const dl = (__areaEl.textContent||'').length;
        if(dl < 2200) wariant = 'krotki';
      } catch(e){ window.__danacoUsterka && window.__danacoUsterka(e, 'hub-edytor.js:2037'); }
      wariant = prompt('Wariant szablonu pisma:\n  pelny  = obszerne pismo (struktura A–J)\n  krotki = pismo krótkie\n', wariant);
      if(wariant === null) return;
      wariant = (wariant||'pelny').trim().toLowerCase();
      if(wariant !== 'krotki') wariant = 'pelny';
      toast('Generowanie '+fmt.toUpperCase()+' (szablon: '+wariant+')…','ok');
    }
    let resp;
    try {
      resp = await fetch(API+'/api/pismo/eksport', {
        method:'POST', headers:{'Content-Type':'application/json'},
        body: JSON.stringify({ tytul, tresc, format: fmt, wariant, page: __pageCfg, tryb: __wierny ? 'wierny' : '' })
      });
    } catch(e){ toast('Błąd sieci: '+(e.message||e),'warn'); return; }
    if(!resp.ok){
      let det = 'HTTP '+resp.status;
      try { const j = await resp.json(); if(j.error) det += ' — '+j.error; } catch(_){ window.__danacoUsterka && window.__danacoUsterka(_, 'hub-edytor.js:2053'); }
      toast('Eksport nieudany: '+det,'warn'); return;
    }
    const blob = await resp.blob();
    pobierzBlob(blob, tytul.replace(/[^A-Za-z0-9_\-ąćęłńóśźżĄĆĘŁŃÓŚŹŻ]+/g,'_')+'.'+fmt);
    if(resp.headers.get('X-Szablon-Uzyty') === '0'){
      toast('Uwaga: szablon DOCX pluginu niedostępny — użyto wersji prostej (bez brandingu)','warn');
    } else {
      toast('Pobrano '+fmt.toUpperCase()+' na szablonie pisma','ok');
    }
  };
  window.edytorPobierzDocx = function(){ edytorEksportSzablon('docx'); };
  window.edytorPobierzPdf  = function(){ edytorEksportSzablon('pdf'); };

  window.edytorPobierzHtml = function(){
    const tytul = getEdytorTytul();
    const tresc = getEdytorTresc();
    const fmt = __pageCfg.format;
    const dims = PAGE_FORMATS_MM[fmt] || PAGE_FORMATS_MM.A4;
    const html = `<!DOCTYPE html><html lang="pl"><head><meta charset="UTF-8"><title>${esc(tytul)}</title>
<style>
  @page { size: ${dims[0]}mm ${dims[1]}mm; margin: ${__pageCfg.margin_top_mm}mm ${__pageCfg.margin_right_mm}mm ${__pageCfg.margin_bottom_mm}mm ${__pageCfg.margin_left_mm}mm }
  body { font-family: '${esc(__pageCfg.font_family)}', Georgia, serif; font-size: ${__pageCfg.font_size_pt}pt; line-height: ${__pageCfg.line_spacing}; color:#1a1a24; text-align: ${__pageCfg.justify_default==='both'?'justify':__pageCfg.justify_default} }
  h1,h2,h3,h4 { font-family: Georgia, serif }
  table { border-collapse: collapse; width: 100% }
  td, th { border: 1px solid #888; padding: 6px 10px }
  hr { border: none; border-top: 1px solid #c0bcb4 }
</style></head><body>${tresc}</body></html>`;
    const blob = new Blob([html], {type:'text/html;charset=utf-8'});
    pobierzBlob(blob, tytul.replace(/[^A-Za-z0-9_\-]+/g,'_')+'.html');
    toast('Pobrano HTML','ok');
  };

  window.edytorPobierzMd = function(){
    const tytul = getEdytorTytul();
    const tresc = getEdytorTresc();
    let md = tresc
      .replace(/<h1[^>]*>(.*?)<\/h1>/gi, '\n# $1\n')
      .replace(/<h2[^>]*>(.*?)<\/h2>/gi, '\n## $1\n')
      .replace(/<h3[^>]*>(.*?)<\/h3>/gi, '\n### $1\n')
      .replace(/<h4[^>]*>(.*?)<\/h4>/gi, '\n#### $1\n')
      .replace(/<strong[^>]*>(.*?)<\/strong>/gi, '**$1**')
      .replace(/<b\b[^>]*>(.*?)<\/b>/gi, '**$1**')
      .replace(/<em[^>]*>(.*?)<\/em>/gi, '*$1*')
      .replace(/<i\b[^>]*>(.*?)<\/i>/gi, '*$1*')
      .replace(/<u\b[^>]*>(.*?)<\/u>/gi, '__$1__')
      .replace(/<li[^>]*>(.*?)<\/li>/gi, '- $1\n')
      .replace(/<\/?(ul|ol)[^>]*>/gi, '\n')
      .replace(/<br\s*\/?>/gi, '\n')
      .replace(/<hr\s*\/?>/gi, '\n---\n')
      .replace(/<\/p>\s*<p[^>]*>/gi, '\n\n')
      .replace(/<\/?p[^>]*>/gi, '\n')
      .replace(/<[^>]+>/g, '')
      .replace(/\n{3,}/g, '\n\n')
      .trim();
    const blob = new Blob([md], {type:'text/markdown;charset=utf-8'});
    pobierzBlob(blob, tytul.replace(/[^A-Za-z0-9_\-]+/g,'_')+'.md');
    toast('Pobrano MD','ok');
  };

  window.edytorPobierzTxt = function(){
    const tytul = getEdytorTytul();
    const tresc = getEdytorTresc();
    let txt = tresc
      .replace(/<br\s*\/?>/gi, '\n')
      .replace(/<\/p>\s*<p[^>]*>/gi, '\n\n')
      .replace(/<[^>]+>/g, '')
      .replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"');
    const blob = new Blob([txt], {type:'text/plain;charset=utf-8'});
    pobierzBlob(blob, tytul.replace(/[^A-Za-z0-9_\-]+/g,'_')+'.txt');
    toast('Pobrano TXT','ok');
  };

  function pobierzBlob(blob, fname){
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = fname;
    document.body.appendChild(a); a.click(); document.body.removeChild(a);
    URL.revokeObjectURL(a.href);
  }

  window.edytorDrukuj = function(){
    const tytul = getEdytorTytul();
    const tresc = getEdytorTresc();
    const fmt = __pageCfg.format;
    const dims = PAGE_FORMATS_MM[fmt] || PAGE_FORMATS_MM.A4;
    const w = window.open('', '_blank', 'width=900,height=900');
    const total = edytorOblIloscStron();
    // Numeracja stron — przez @page CSS counter w widoku drukowania
    const pnFrom = __pageCfg.page_number_from || 2;
    const pnFmt = (__pageCfg.page_number_format || 'Strona {n} z {total}')
      .replace('{total}', String(total));
    w.document.write(`<!DOCTYPE html><html lang="pl"><head><meta charset="UTF-8"><title>${esc(tytul)}</title>
<style>
  @page {
    size: ${dims[0]}mm ${dims[1]}mm;
    margin: ${__pageCfg.margin_top_mm}mm ${__pageCfg.margin_right_mm}mm ${__pageCfg.margin_bottom_mm}mm ${__pageCfg.margin_left_mm}mm;
    @top-center { content: "${esc(__pageCfg.header_text||'')}"; font: 9pt 'Cambria',serif; color:#555 }
    @bottom-center { content: ${__pageCfg.page_numbering ? `"${esc(pnFmt.replace('{n}',''))}" counter(page)` : '""'}; font: 9pt 'Cambria',serif; color:#555 }
  }
  @page :first {
    @bottom-center { content: ${__pageCfg.page_numbering && pnFrom <= 1 ? `"${esc(pnFmt.replace('{n}',''))}" counter(page)` : '""'} }
  }
  body { font-family:'${esc(__pageCfg.font_family)}',Georgia,serif; font-size:${__pageCfg.font_size_pt}pt; line-height:${__pageCfg.line_spacing}; color:#1a1a24; text-align:${__pageCfg.justify_default==='both'?'justify':__pageCfg.justify_default}; margin:0 }
  h1,h2,h3,h4 { font-family:Georgia,serif }
  table { border-collapse:collapse; width:100% }
  td,th { border:1px solid #888; padding:6px 10px }
  hr { border:none; border-top:1px solid #c0bcb4 }
  .ed-pagebreak { page-break-after:always; height:0 }
</style></head><body>${tresc}</body></html>`);
    w.document.close();
    setTimeout(()=>{ w.print(); }, 250);
  };

  window.edytorZapiszLokalnie = async function(fmt){
    const tytul = getEdytorTytul();
    const tresc = getEdytorTresc();
    if(!tresc || tresc==='<br>'){ toast('Pusta treść','warn'); return; }
    if(!LIVE){ toast('Tryb DEMO — zapis lokalny wymaga serwera','warn'); return; }
    const r = await apiPost('/api/pismo/save-local', {
      tytul, format: fmt||'docx', tresc, case_id: getEdytorCaseId(), page: __pageCfg
    });
    if(r){ toast('Zapisano lokalnie: '+r.sciezka, 'ok'); }
  };

  // ─── SZABLON Z BIBLIOTEKI ──────────────────────────────────
  window.edytorWczytajSzablon = async function(){
    const r = await apiGet('/api/szablony');
    if(!r){ toast('Nie można pobrać szablonów','warn'); return; }
    const opts = (r.szablony||[]).map((s,i) =>
      `<option value="${esc(s.plik)}">${esc(s.nazwa||s.plik)} (${esc(s.kategoria||'inne')})</option>`
    ).join('');
    if(!opts){ toast('Brak szablonów. Idź do Szablony i utwórz pierwszy.','warn'); return; }
    let m = document.getElementById('szb-wybor-modal');
    if(!m){ m = document.createElement('div'); m.id='szb-wybor-modal';
      m.style.cssText='position:fixed;inset:0;background:rgba(0,0,0,0.45);z-index:calc(var(--dn-warstwa-okno) + 9);display:flex;align-items:center;justify-content:center;padding:20px';
      m.onclick = (ev)=>{ if(ev.target===m) m.remove(); };
      document.body.appendChild(m);
    }
    m.innerHTML = `<div class="crm-modal-card" style="max-width:520px">
      <div class="crm-modal-h"><h3>Wczytaj szablon do edytora</h3><button class="crm-modal-x" onclick="document.getElementById('szb-wybor-modal').remove()">✕</button></div>
      <div class="crm-modal-body">
        <label class="crm-field"><span>Wybierz szablon</span><select id="szb-wybor-sel">${opts}</select></label>
      </div>
      <div class="crm-modal-foot">
        <button class="btn ghost" onclick="document.getElementById('szb-wybor-modal').remove()">Anuluj</button>
        <button class="btn gold" id="szb-wybor-ok">Wczytaj</button>
      </div></div>`;
    m.style.display='flex';
    document.getElementById('szb-wybor-ok').onclick = async ()=>{
      const plik = document.getElementById('szb-wybor-sel').value;
      const sz = await apiGet('/api/szablony/'+encodeURIComponent(plik.replace('.md','')));
      if(!sz){ toast('Błąd ładowania szablonu','warn'); return; }
      let html = sz.tresc
        .replace(/^---[\s\S]*?---\s*/m, '')
        .replace(/^#### (.+)$/gm, '<h4>$1</h4>')
        .replace(/^### (.+)$/gm, '<h3>$1</h3>')
        .replace(/^## (.+)$/gm, '<h2>$1</h2>')
        .replace(/^# (.+)$/gm, '<h1>$1</h1>')
        .replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>')
        .replace(/^- (.+)$/gm, '<li>$1</li>')
        .replace(/(<li>.*<\/li>\s*)+/g, m => '<ul>'+m+'</ul>')
        .replace(/\n\n+/g, '</p><p>')
        .replace(/\n/g, '<br>');
      html = '<p>'+html+'</p>';
      document.getElementById('ed-area').innerHTML = html;
      document.getElementById('ed-title').value = sz.meta.nazwa || plik.replace('.md','');
      toast('Szablon wczytany','ok');
      m.remove();
      __dirty = true;
      edytorAplikujUstawieniaStrony();
    };
  };

  // ═════════════════════════════════════════════════════════════
  //  SZABLONY — lista, edycja, upload, ustawienie domyślnego
  // ═════════════════════════════════════════════════════════════
  let __SZABLONY = [];
  let __SZB_EDIT = null;

  window.szablonyRender = async function(){
    const list = document.getElementById('szb-list');
    if(!list) return;
    const r = await apiGet('/api/szablony');
    __SZABLONY = (r && r.szablony) || [];
    // Dropdown domyślnego
    const sel = document.getElementById('szb-domyslny');
    if(sel){
      const dom = (__SETTINGS && __SETTINGS.claude && __SETTINGS.claude.szablon_domyslny) || '';
      sel.innerHTML = '<option value="">— brak (bez szablonu) —</option>' +
        __SZABLONY.map(s => `<option value="${esc(s.plik)}"${s.plik===dom?' selected':''}>${esc(s.nazwa||s.plik)} (${esc(s.kategoria||'inne')})</option>`).join('');
    }
    if(!__SZABLONY.length){
      list.innerHTML = '<div class="crm-empty">Brak szablonów. Wgraj plik MD lub utwórz nowy pusty.</div>';
      return;
    }
    list.innerHTML = __SZABLONY.map(s => {
      const kat = s.kategoria || 'inne';
      const opis = s.opis || '(bez opisu)';
      return `<div class="crm-card" style="margin:10px 0">
        <div class="crm-card-h">
          <div>
            <h3>${esc(s.nazwa || s.plik)}</h3>
            <div style="font:400 var(--dn-fs-sm) system-ui;color:var(--text-3);margin-top:4px">${esc(kat)} · ${esc(s.plik)} · ${esc(String(s.rozmiar||0))} B · ${esc(s.modyfikacja||'')}</div>
          </div>
          <div class="row" style="gap:6px">
            <button class="btn ghost sm" onclick="szablonEdytuj('${jsA(s.plik)}')">✎ Edytuj</button>
            <button class="btn ghost sm" onclick="szablonPobierz('${jsA(s.plik)}')">Pobierz</button>
            <button class="nc-del" onclick="szablonUsun('${jsA(s.plik)}')">×</button>
          </div>
        </div>
        <div style="font:400 var(--dn-fs-base)/1.6 system-ui;color:var(--text-2)">${esc(opis)}</div>
      </div>`;
    }).join('');
  };

  window.szablonNowyPusty = async function(){
    const nazwa = (document.getElementById('szb-nazwa').value || 'nowy_szablon').trim();
    const kat = document.getElementById('szb-kat').value;
    const fname = nazwa.replace(/[^a-zA-Z0-9_\-]+/g, '_');
    const tresc = `---
nazwa: ${nazwa}
kategoria: ${kat}
opis: (opis szablonu — co generuje Claude przy użyciu)
instrukcja_claude: ZAWSZE generuj odpowiedź według poniższej struktury sekcji ##. Trzymaj się formatów wewnątrz każdej sekcji.
---

# ${nazwa.toUpperCase()}

## SEKCJA_1
- punkt 1
- punkt 2

## SEKCJA_2
treść akapitu

## REKOMENDACJA
krótki akapit
`;
    const r = await apiPost('/api/szablony/'+encodeURIComponent(fname), {tresc});
    if(r){ toast('Utworzono: '+r.plik,'ok'); document.getElementById('szb-nazwa').value=''; szablonyRender(); szablonEdytuj(r.plik); window.__odswiezCounters && window.__odswiezCounters(); }
  };

  window.szablonUpload = function(ev){
    const f = ev.target.files && ev.target.files[0];
    if(!f) return;
    const reader = new FileReader();
    reader.onload = async (e) => {
      const tresc = e.target.result;
      const fname = f.name.replace(/[^a-zA-Z0-9_\-\.]+/g, '_');
      const r = await apiPost('/api/szablony/'+encodeURIComponent(fname.replace(/\.[^.]+$/, '')), {tresc});
      if(r){ toast('Wgrano: '+r.plik,'ok'); szablonyRender(); window.__odswiezCounters && window.__odswiezCounters(); }
    };
    reader.readAsText(f);
    ev.target.value = '';
  };

  window.szablonEdytuj = async function(plik){
    const sz = await apiGet('/api/szablony/'+encodeURIComponent(plik.replace('.md','')));
    if(!sz){ toast('Błąd ładowania','warn'); return; }
    __SZB_EDIT = plik;
    document.getElementById('szb-ed-title').textContent = (sz.meta.nazwa || plik) + ' — ' + plik;
    document.getElementById('szb-ed-area').value = sz.tresc;
    document.getElementById('szb-editor-wrap').style.display = 'block';
    document.getElementById('szb-editor-wrap').scrollIntoView({behavior:'smooth', block:'nearest'});
  };

  window.szablonZapisz = async function(){
    if(!__SZB_EDIT){ toast('Nic do zapisu','warn'); return; }
    const tresc = document.getElementById('szb-ed-area').value;
    const r = await apiPost('/api/szablony/'+encodeURIComponent(__SZB_EDIT.replace('.md','')), {tresc});
    if(r){ toast('Szablon zapisany','ok'); szablonyRender(); }
  };

  window.szablonZamknij = function(){
    document.getElementById('szb-editor-wrap').style.display = 'none';
    __SZB_EDIT = null;
  };

  window.szablonUsun = async function(plik){
    if(!confirm('Usunąć szablon '+plik+'?')) return;
    const r = await apiDelete('/api/szablony/'+encodeURIComponent(plik.replace('.md','')));
    if(r){ toast('Usunięto. Kopia w _backups/.','ok'); szablonyRender(); window.__odswiezCounters && window.__odswiezCounters(); }
  };

  window.szablonPobierz = async function(plik){
    const sz = await apiGet('/api/szablony/'+encodeURIComponent(plik.replace('.md','')));
    if(!sz){ toast('Błąd','warn'); return; }
    const blob = new Blob([sz.tresc], {type:'text/markdown;charset=utf-8'});
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = sz.plik;
    document.body.appendChild(a); a.click(); document.body.removeChild(a);
    URL.revokeObjectURL(a.href);
  };

  window.szablonUstawDomyslny = async function(){
    const sel = document.getElementById('szb-domyslny');
    if(!sel) return;
    const r = await apiPost('/api/settings', {claude: {szablon_domyslny: sel.value}});
    if(r){ __SETTINGS = r.settings; toast('Domyślny szablon ustawiony: '+(sel.value||'brak'),'ok'); }
  };

  // ═════════════════════════════════════════════════════════════
  //  ANALITYKA — przeliczanie z server endpoint
  // ═════════════════════════════════════════════════════════════
  window.analitykaRender = async function(){
    const r = await apiGet('/api/analityka');
    if(!r){ toast('Brak danych analityki','warn'); return; }
    const kpi = r.kpi || {};
    const ro = r.rozklady || {};
    const top = r.top || {};
    const akt = r.aktywnosc || {};

    // GŁÓWNE KPI ROW (id="an-kpi")
    const kpiEl = document.getElementById('an-kpi');
    if(kpiEl){
      kpiEl.innerHTML = renderKpiBlok([
        {l:'Sprawy ogółem', v:kpi.sprawy_total, sub:`${kpi.sprawy_aktywne||0} aktywnych · ${kpi.sprawy_zawieszone||0} zawieszonych · ${kpi.sprawy_zakonczone||0} zakończonych`},
        {l:'Dokumenty', v:kpi.dokumenty, sub:'w aktach wszystkich spraw'},
        {l:'Pisma wytworzone', v:kpi.pisma_wytworzone, sub:`${kpi.wpisy_dziennika||0} wpisów w dziennikach`},
        {l:'Terminy · 30 dni', v:kpi.terminy_30d, sub:`${kpi.terminy_7d||0} w 7d · ${kpi.terminy_przeterminowane||0} po terminie`, cls:(kpi.terminy_przeterminowane>0?'red':kpi.terminy_7d>0?'amber':'green')},
      ]);
    }

    // GRID-1 — rozkłady
    const g1 = document.getElementById('an-grid-1');
    if(g1){
      g1.innerHTML = [
        renderRozkladCard('Rozkład wg reżimu', ro.rezim || [], kpi.sprawy_total),
        renderRozkladCard('Rozkład wg etapu', (ro.etap||[]).slice(0,8), kpi.sprawy_total),
        renderRozkladCard('Rozkład wg sądu/organu', (ro.sad||[]).slice(0,10), kpi.sprawy_total),
        renderRozkladCard('Rozkład wg roli', ro.rola || [], kpi.sprawy_total),
      ].join('');
    }

    // GRID-2 — top + aktywność
    const g2 = document.getElementById('an-grid-2');
    if(g2){
      g2.innerHTML = [
        renderListaCard('Top: najwięcej dokumentów',
          (top.najwiecej_dokumentow||[]).map(c=>({
            l: `<a href="#" onclick="openCase('${jsA(c.id)}');return false">${esc(c.sygnatura)}</a> — ${esc(c.klient.slice(0,30))}`,
            v: c.docs+' dok.'
          }))
        ),
        renderListaCard('Najdłużej bez ruchu (>30 dni)',
          (top.najdluzej_bez_ruchu||[]).map(c=>({
            l: `<a href="#" onclick="openCase('${jsA(c.id)}');return false">${esc(c.sygnatura)}</a> — ${esc(c.klient.slice(0,30))}`,
            v: c.dni+' dni'
          }))
        ),
        renderListaCard('Najbliższe rozprawy',
          (top.najblizsze_rozprawy||[]).map(t=>({
            l: `${esc(t.data)} <a href="#" onclick="openCase('${jsA(t.id)}');return false">${esc(t.sygnatura)}</a> — ${esc(t.opis||'')}`,
            v: t.dni+' dni'
          }))
        ),
        renderAktywnoscCard(akt.tygodnie || []),
      ].join('');
    }
  };

  function renderKpiBlok(items){
    return items.map(it=>{
      const sub = it.sub ? `<div class="kpi-sub ${it.cls||''}">${it.sub}</div>` : '';
      return `<div class="kpi"><div class="kpi-label">${esc(it.l)}</div><div class="kpi-value">${it.v==null?'—':esc(String(it.v))}</div>${sub}</div>`;
    }).join('');
  }
  function renderRozkladCard(title, pairs, total){
    const rows = pairs.length ? pairs.map(p=>{
      const pct = total ? Math.round(p[1]/total*100) : 0;
      return `<div style="display:flex;justify-content:space-between;padding:6px 0;border-bottom:1px solid var(--border-subtle)"><span style="font:400 var(--dn-fs-base) system-ui;color:var(--text-2)">${esc(p[0])}</span><span style="font:600 var(--dn-fs-base) JetBrains Mono,monospace;color:var(--text)">${p[1]} (${pct}%)</span></div>`;
    }).join('') : '<div style="padding:14px;color:var(--text-4);font:400 var(--dn-fs-sm) system-ui;text-align:center">Brak danych</div>';
    return `<div class="an-card"><div class="an-card-h"><div class="an-card-title">${esc(title)}</div></div><div style="padding:8px 14px 14px">${rows}</div></div>`;
  }
  function renderListaCard(title, items){
    const rows = items.length ? items.map(it=>
      `<div style="display:flex;justify-content:space-between;padding:6px 0;border-bottom:1px solid var(--border-subtle);gap:10px"><span style="font:400 var(--dn-fs-base) system-ui;color:var(--text);min-width:0;overflow:hidden;text-overflow:ellipsis">${it.l}</span><span style="font:500 var(--dn-fs-sm) JetBrains Mono,monospace;color:var(--text-3);white-space:nowrap">${esc(it.v)}</span></div>`
    ).join('') : '<div style="padding:14px;color:var(--text-4);font:400 var(--dn-fs-sm) system-ui;text-align:center">Brak danych</div>';
    return `<div class="card"><div class="card-head"><div class="card-title">${esc(title)}</div></div><div class="card-body">${rows}</div></div>`;
  }
  function renderAktywnoscCard(tygodnie){
    if(!tygodnie.length) return '<div class="card"><div class="card-head"><div class="card-title">Aktywność (wpisy dziennika)</div></div><div class="card-body"><div style="padding:14px;color:var(--text-4);text-align:center">Brak wpisów w dziennikach</div></div></div>';
    const maxv = Math.max(...tygodnie.map(t=>t[1]));
    const bars = tygodnie.map(t=>{
      const h = Math.max(4, Math.round(t[1]/maxv*60));
      return `<div title="${esc(t[0])}: ${t[1]} wpisów" style="display:inline-flex;flex-direction:column;align-items:center;margin:0 2px;vertical-align:bottom"><div style="width:18px;height:${h}px;background:var(--gold);border-radius:var(--dn-r-xs) var(--dn-r-xs) 0 0"></div><div style="font:400 var(--dn-fs-xs) JetBrains Mono,monospace;color:var(--text-3);margin-top:2px">${esc(t[0].slice(-3))}</div></div>`;
    }).join('');
    return `<div class="card"><div class="card-head"><div class="card-title">Aktywność (wpisy dziennika · 12 tygodni)</div></div><div class="card-body" style="text-align:center;padding:18px">${bars}</div></div>`;
  }

  // ═════════════════════════════════════════════════════════════
  //  ENHANCED EXPORT (most do Claude.ai) — dolejka domyślnego szablonu
  // ═════════════════════════════════════════════════════════════
  // Hook na openEksportModal: w jego treści dorzucimy szablon
  // (tylko jeśli ustawienie 'dolaczaj_szablon_domyslny' = true)
  let __szablonDomyslnyTresc = '';
  async function loadSzablonDomyslny(){
    if(!__SETTINGS) return;
    const cl = __SETTINGS.claude || {};
    if(!cl.dolaczaj_szablon_domyslny) return;
    const plik = cl.szablon_domyslny;
    if(!plik) return;
    const want = plik.replace('.md','');
    // Najpierw sprawdź listę szablonów — pobieraj TYLKO gdy szablon istnieje.
    // Inaczej przeglądarka loguje 404 w konsoli (folder szablonów bywa pusty).
    try {
      const lst = await fetch('/api/szablony', {cache:'no-store'}).then(r => r.ok ? r.json() : null).catch(() => null);
      const names = ((lst && lst.szablony) || []).map(s => String((s && (s.nazwa || s.id)) || s).replace('.md',''));
      if(names.indexOf(want) < 0) return; // brak → nie pytamy (zero 404 w konsoli)
      const r = await fetch('/api/szablony/' + encodeURIComponent(want), {cache:'no-store'});
      if(r.ok){ const sz = await r.json(); if(sz) __szablonDomyslnyTresc = sz.tresc; }
    } catch(e){ window.__danacoUsterka && window.__danacoUsterka(e, 'hub-edytor.js:2466'); }
  }
  // Eksponujemy do wykorzystania w hub-crm.js (przez globalny obiekt)
  window.__getSzablonDolaczany = function(){
    return __szablonDomyslnyTresc || '';
  };

  // ═════════════════════════════════════════════════════════════
  //  BOOT
  // ═════════════════════════════════════════════════════════════
  function injectStyles(){
    if(document.getElementById('ed-styles')) return;
    const s = document.createElement('style');
    s.id = 'ed-styles';
    s.textContent = `
      /* === TOOLBAR === */
      .ed-toolbar-card { border-radius:var(--dn-r-md) var(--dn-r-md) 0 0; overflow:hidden; box-shadow:0 1px 2px rgba(0,0,0,0.04) }
      .ed-toolbar{display:flex;flex-wrap:wrap;gap:6px;padding:8px 12px;background:var(--surface);border-bottom:1px solid var(--border);align-items:center}
      .ed-toolbar-sub{padding:6px 12px;background:var(--card);border-bottom:1px solid var(--border-subtle)}
      .ed-grp{display:inline-flex;gap:2px;padding:2px 6px;border-right:1px solid var(--border-subtle);align-items:center}
      .ed-grp:last-child{border-right:none}
      .ed-grp-font{gap:6px}
      .ed-btn{min-width:30px;height:30px;padding:0 7px;background:var(--card);border:1px solid var(--border-subtle);border-radius:var(--dn-r-xs);cursor:pointer;font:500 var(--dn-fs-base) system-ui;color:var(--text);transition:background 0.12s, color 0.12s, border-color 0.12s, box-shadow 0.12s;display:inline-flex;align-items:center;justify-content:center;position:relative}
      .ed-btn:hover{background:var(--gold-ghost);border-color:var(--gold);color:var(--gold-dark)}
      .ed-btn:active{background:var(--gold);color:#fff;border-color:var(--gold-dark)}
      /* AKTYWNY stan — wyraźnie zaznaczony jak w Wordzie */
      .ed-btn.active{
        background:linear-gradient(to bottom,#e9c87a,#d4a55a) !important;
        color:#fff !important;
        border-color:#9a7a3a !important;
        font-weight:700 !important;
        box-shadow:inset 0 1px 3px rgba(0,0,0,0.25), 0 0 0 1px rgba(212,165,90,0.4);
      }
      .ed-btn.active::after{
        content:'';position:absolute;left:50%;bottom:-4px;width:6px;height:3px;
        background:#9a7a3a;border-radius:0 0 var(--dn-r-xs) var(--dn-r-xs);transform:translateX(-50%);
      }
      .ed-sel{height:30px;padding:0 6px;background:var(--card);border:1px solid var(--border-subtle);border-radius:var(--dn-r-xs);font:500 var(--dn-fs-sm) system-ui;color:var(--text);cursor:pointer}
      .ed-sel:focus{outline:none;border-color:var(--gold)}
      .ed-color{height:22px;width:28px;padding:0;background:var(--card);border:1px solid var(--border-subtle);border-radius:var(--dn-r-xs);cursor:pointer}
      .ed-color-wrap{display:inline-flex;gap:4px;align-items:center;padding:4px 6px;background:var(--card);border:1px solid var(--border-subtle);border-radius:var(--dn-r-xs);cursor:pointer}
      .ed-color-wrap:hover{background:var(--gold-ghost);border-color:var(--gold)}

      /* === LINIJKA === */
      .ed-ruler{background:var(--surface);border-bottom:1px solid var(--border-subtle);height:24px;overflow:hidden;display:flex;justify-content:center}
      .ed-ruler-inner{position:relative;height:24px}
      .ed-ruler-area{position:absolute;top:0;height:24px;background:rgba(212,177,107,0.10);border-left:1px solid var(--gold);border-right:1px solid var(--gold)}
      .ed-ruler-tick{position:absolute;top:0;width:1px;height:8px;background:var(--text-3)}
      .ed-ruler-tick span{position:absolute;left:3px;top:0;font:400 var(--dn-fs-xs)/1 'JetBrains Mono',monospace;color:var(--text-3);user-select:none}
      .ed-ruler-marker{position:absolute;top:0;width:0;height:0;border-left:5px solid transparent;border-right:5px solid transparent;border-top:8px solid var(--gold);transform:translateX(-5px);bottom:0;cursor:ew-resize}
      .ed-ruler-marker-r{border-top-color:var(--gold-dark)}

      /* === WORKSPACE: KARTKA A4 + PANEL BOCZNY === */
      .ed-workspace{display:flex;align-items:flex-start;background:#e8e6e1;min-height:600px;border-radius:0 0 var(--dn-r-md) var(--dn-r-md);position:relative}
      .ed-page-scroll{flex:1;overflow:auto;max-height:80vh;padding:24px 20px;display:flex;justify-content:center}
      .ed-page{background:#fff;box-shadow:0 4px 24px rgba(0,0,0,0.12),0 1px 4px rgba(0,0,0,0.06);border-radius:var(--dn-r-xs);position:relative;display:flex;flex-direction:column;height:auto}
      .ed-page .ed-area{flex:1 1 auto;position:relative;z-index:var(--dn-warstwa-tresc)}
      /* — wyłącz focus outline na area (zakłóca linie marginesów) — */
      .ed-area:focus{outline:none}

      /* === LINIE MARGINESÓW (Word-style) === */
      .ed-margin-guide{position:absolute;pointer-events:none;user-select:none}
      .ed-mg-corner{
        background:transparent;
        border:1px solid rgba(120,100,60,0.40);
        border-radius:0;
        width:8px !important;height:8px !important;
      }
      .ed-mg-corner-tl{border-right:none !important;border-bottom:none !important}
      .ed-mg-corner-tr{border-left:none !important;border-bottom:none !important}
      .ed-mg-corner-bl{border-right:none !important;border-top:none !important}
      .ed-mg-corner-br{border-left:none !important;border-top:none !important}

      /* === SPACER PAGINACJI (w treści — pcha akapit na następną stronę) === */
      .ed-page-spacer{
        position:relative;
        background:linear-gradient(to bottom,
          rgba(232,230,225,0) 0%,
          rgba(232,230,225,0.92) 25%,
          rgba(232,230,225,0.92) 75%,
          rgba(232,230,225,0) 100%);
        border-top:1px dashed rgba(150,130,80,0.45);
        border-bottom:1px dashed rgba(150,130,80,0.45);
        margin:0 -8px;width:calc(100% + 16px);
        user-select:none;pointer-events:none;
        display:flex;align-items:center;justify-content:center;
        overflow:hidden;
      }
      .ed-page-spacer::before{
        content:attr(data-label);
        font:700 10pt 'Cambria',serif;color:#806d3e;
        background:linear-gradient(to bottom,#fbf6e3,#f3eccc);
        padding:5px 16px;border-radius:var(--dn-r-md);
        border:1px solid #d4b16b;
        white-space:nowrap;letter-spacing:0.05em;
        box-shadow:0 2px 6px rgba(180,140,40,0.20),0 1px 2px rgba(0,0,0,0.06);
      }

      /* === PRZERWA MIĘDZY STRONAMI (już niepotrzebna — spacery załatwiają) === */
      .ed-page-break-marker{
        display:none !important;
      }
      .ed-page-break-marker .ed-pbm-bg{
        position:absolute;left:0;right:0;top:0;bottom:0;
        background:linear-gradient(to bottom,
          rgba(220,217,209,0) 0%,
          rgba(220,217,209,0.85) 30%,
          rgba(220,217,209,0.85) 70%,
          rgba(220,217,209,0) 100%);
        border-top:1px dashed rgba(150,130,80,0.55);
        border-bottom:1px dashed rgba(150,130,80,0.55);
      }
      .ed-page-break-marker .ed-pbm-label{
        position:relative;z-index:var(--dn-warstwa-tresc);
        font:700 10pt 'Cambria',serif;color:#7a6532;
        background:linear-gradient(to bottom,#fbf6e3,#f3eccc);
        padding:5px 18px;border-radius:var(--dn-r-lg);
        border:1px solid #d4b16b;
        white-space:nowrap;letter-spacing:0.05em;
        box-shadow:0 2px 6px rgba(180,140,40,0.25),0 1px 2px rgba(0,0,0,0.06);
      }
      .ed-page-wrap{display:flex;flex-direction:column;align-items:center}
      .ed-page-header,.ed-page-footer{font:400 9pt 'Cambria',serif;color:#666;text-align:center;min-height:18px;cursor:text;outline:none;padding:6px 10px;border-radius:var(--dn-r-xs);transition:background 0.15s;flex:0 0 auto}
      .ed-page-header{padding-bottom:8px;margin-bottom:8px;border-bottom:1px dashed #ddd}
      .ed-page-footer{padding-top:8px;margin-top:14px;border-top:1px dashed #ddd}
      .ed-page-header:hover,.ed-page-footer:hover{background:rgba(212,177,107,0.06)}
      .ed-page-header.ed-hf-focus,.ed-page-footer.ed-hf-focus{background:rgba(212,177,107,0.12);outline:1px dashed var(--gold)}
      .ed-page-header:empty:before,.ed-page-footer:empty:before{content:attr(data-placeholder);color:#bdb6a8;font-style:italic}
      .ed-pagenum-band{font:600 11pt 'Cambria',serif;color:var(--text-2);text-align:center;padding:11px 22px;margin:14px auto;background:linear-gradient(to bottom,#fbf6e3,#f3eccc);border:1px solid #d4b16b;border-radius:var(--dn-r-xl);cursor:pointer;transition: background-color 0.15s, border-color 0.15s, color 0.15s, box-shadow 0.15s, opacity 0.15s, transform 0.15s, filter 0.15s;user-select:none;display:inline-flex;gap:10px;align-items:center;align-self:center;box-shadow:0 2px 6px rgba(180,140,40,0.18),0 1px 2px rgba(0,0,0,0.06)}
      .ed-pagenum-band:hover{background:linear-gradient(to bottom,#fceeb6,#ecdfa3);color:#7a6532;border-color:#9a7a3a;transform:translateY(-1px);box-shadow:0 4px 10px rgba(180,140,40,0.28),0 1px 2px rgba(0,0,0,0.08)}
      .ed-pagenum-band .ed-pn-lbl{font-weight:800;color:#9a7a3a;font-size:13pt;margin-right:4px}
      .ed-pagenum-band .ed-pn-val{font-weight:700;color:#5a4a20;font-size:11pt}
      .ed-pagenum-band .ed-pn-od{color:#9a8a5a;font-size:9.5pt;margin-left:2px}
      .ed-pagenum-band .ed-pn-edit{margin-left:10px;font-size:9.5pt;color:#9a7a3a;text-decoration:underline;font-weight:500}

      /* Per-page page number badge (overlay przy stopce każdej strony) */
      .ed-page-num-overlay{
        position:absolute;pointer-events:none;z-index:calc(var(--dn-warstwa-tresc) + 3);
        font:600 9pt 'Cambria',serif;color:#888;
        padding:3px 10px;background:rgba(255,255,255,0.85);
        border:1px solid rgba(180,140,60,0.4);border-radius:var(--dn-r-md);
        white-space:nowrap;letter-spacing:0.04em;
        box-shadow:0 1px 2px rgba(0,0,0,0.05);
      }
      .ed-pagenum-band .ed-pn-lbl{font-weight:600;color:var(--gold-dark);margin-right:4px}
      .ed-pagenum-band .ed-pn-val{font-weight:500}
      .ed-pagenum-band .ed-pn-od{color:#aaa;margin-left:4px;font-size:8.5pt}
      .ed-pagenum-band .ed-pn-edit{margin-left:8px;font-size:8.5pt;color:var(--gold-dark);opacity:0.7}
      .ed-pagenum-band:hover .ed-pn-edit{opacity:1;text-decoration:underline}
      .ed-attach-uploadbar{padding:8px 4px 12px;border-bottom:1px solid var(--border-subtle);margin-bottom:8px}
      .ed-attach-uploadbar .btn{display:inline-flex;gap:6px;align-items:center;width:100%;justify-content:center;padding:8px 10px}
      .ed-empty code{background:var(--gold-ghost);color:var(--gold-dark);padding:1px 5px;border-radius:var(--dn-r-xs);font:500 var(--dn-fs-xs) 'JetBrains Mono',monospace}
      .ed-area{flex:1;outline:none;color:var(--text);min-height:400px;--ed-para-spacing:6pt}
      .ed-area:focus{outline:1px dashed var(--gold);outline-offset:4px}
      .ed-area > p, .ed-area > h1, .ed-area > h2, .ed-area > h3, .ed-area > h4,
      .ed-area > ul, .ed-area > ol, .ed-area > blockquote, .ed-area > pre{margin-bottom:var(--ed-para-spacing,6pt)}
      .ed-area h1{font:600 18pt Georgia,serif;margin:14pt 0 8pt;text-align:center}
      .ed-area h2{font:600 15pt Georgia,serif;margin:12pt 0 6pt}
      .ed-area h3{font:600 13pt Georgia,serif;margin:10pt 0 5pt}
      .ed-area h4{font:600 12pt Georgia,serif;margin:8pt 0 4pt}
      .ed-area p{margin:0 0 var(--ed-para-spacing,6pt)}
      .ed-area ul, .ed-area ol{margin:0 0 var(--ed-para-spacing,6pt);padding-left:24pt}
      .ed-area ul{list-style:disc}
      .ed-area ul ul{list-style:circle}
      .ed-area ul ul ul{list-style:square}
      .ed-area ol{list-style:decimal}
      .ed-area ol ol{list-style:lower-alpha}
      .ed-area ol ol ol{list-style:lower-roman}
      .ed-area a{color:var(--gold-dark);text-decoration:underline}
      .ed-area blockquote{margin:8pt 0 8pt 0;padding-left:14pt;border-left:3px solid var(--gold);color:var(--text-2);font-style:italic}
      .ed-area pre{background:#f4f1ec;padding:10pt;border-radius:var(--dn-r-xs);font:400 10pt 'JetBrains Mono',monospace;white-space:pre-wrap;overflow-x:auto}
      .ed-area hr{border:none;border-top:1px solid #c0bcb4;margin:14pt 0}
      .ed-area table{border-collapse:collapse;width:100%;margin:10pt 0}
      .ed-area table td, .ed-area table th{border:1px solid #c0bcb4;padding:5pt 8pt;min-width:40pt}
      .ed-area table th{background:#f6f4ef;font-weight:600}
      .ed-area .ed-pagebreak{page-break-after:always}
      .ed-area .ed-checklist{list-style:none;padding-left:24pt}
      .ed-area .ed-checklist li{position:relative}

      /* === PANEL BOCZNY ZAŁĄCZNIKÓW === */
      .ed-sidepanel{width:300px;flex-shrink:0;background:var(--card);border-left:1px solid var(--border);max-height:80vh;display:flex;flex-direction:column}
      .ed-sidepanel-head{padding:12px 14px;border-bottom:1px solid var(--border);font:600 var(--dn-fs-base) 'Inter',system-ui;color:var(--text);display:flex;justify-content:space-between;align-items:center;background:var(--surface)}
      .ed-x{background:none;border:none;font:400 var(--dn-fs-lg) system-ui;color:var(--text-3);cursor:pointer;padding:2px 6px;border-radius:var(--dn-r-xs)}
      .ed-x:hover{background:var(--gold-ghost);color:var(--gold-dark)}
      .ed-attach-list{flex:1;overflow:auto;padding:6px 10px}
      .ed-attach-section{font:600 var(--dn-fs-xs)/1.4 'Inter',system-ui;letter-spacing:0.1em;text-transform:uppercase;color:var(--gold-dark);padding:10px 4px 6px;border-bottom:1px solid var(--border-subtle);margin-bottom:6px}
      .ed-attach-item{display:flex;gap:6px;align-items:center;padding:6px 4px;border-bottom:1px solid var(--border-subtle)}
      .ed-attach-item:last-child{border-bottom:none}
      .ed-attach-meta{flex:1;min-width:0}
      .ed-attach-name{font:500 var(--dn-fs-sm)/1.3 system-ui;color:var(--text);overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
      .ed-attach-sub{font:400 var(--dn-fs-xs)/1.3 'JetBrains Mono',monospace;color:var(--text-4);margin-top:2px}
      .ed-attach-actions{display:flex;gap:3px}
      .ed-attach-actions .btn{padding:3px 6px;min-width:24px;height:24px;font-size:var(--dn-fs-xs)}
      .ed-empty{padding:20px 10px;color:var(--text-4);font:400 var(--dn-fs-sm) system-ui;text-align:center}

      /* === MODALE === */
      .ed-modal{position:fixed;inset:0;background:rgba(0,0,0,0.45);z-index:calc(var(--dn-warstwa-okno) + 9);display:flex;align-items:center;justify-content:center;padding:20px}
      .ed-modal-card{background:var(--card);border-radius:var(--dn-r-md);max-width:560px;width:100%;max-height:88vh;display:flex;flex-direction:column;box-shadow:0 8px 32px rgba(0,0,0,0.25)}
      .ed-modal-h{display:flex;justify-content:space-between;align-items:center;padding:16px 22px;border-bottom:1px solid var(--border)}
      .ed-modal-h h3{margin:0;font:600 var(--dn-fs-lg) var(--ff-s,'Cormorant Garamond',Georgia,serif);color:var(--text)}
      .ed-modal-body{flex:1;overflow:auto;padding:20px 22px}
      .ed-modal-foot{display:flex;justify-content:flex-end;gap:10px;padding:14px 22px;border-top:1px solid var(--border);background:var(--surface);border-radius:0 0 var(--dn-r-md) var(--dn-r-md)}
      .ed-fld{display:flex;flex-direction:column;gap:5px;margin-bottom:14px}
      .ed-fld > span{font:600 var(--dn-fs-xs)/1.4 'Inter',system-ui;letter-spacing:0.08em;text-transform:uppercase;color:var(--text-3)}
      .ed-fld input[type="text"], .ed-fld input[type="number"], .ed-fld input:not([type]), .ed-fld select{
        padding:8px 12px;font:400 var(--dn-fs-base) 'Inter',system-ui;color:var(--text);background:var(--card);
        border:1px solid var(--border);border-radius:var(--dn-r-xs)
      }
      .ed-fld input:focus, .ed-fld select:focus{outline:none;border-color:var(--gold);box-shadow:0 0 0 3px var(--gold-ghost)}
      .ed-fld-inline{flex-direction:row;align-items:center;gap:8px}
      .ed-fld-inline input[type="checkbox"]{margin:0;width:16px;height:16px;accent-color:var(--gold-dark)}
      .ed-grid2{display:grid;grid-template-columns:1fr 1fr;gap:12px}
      .ed-grid3{display:grid;grid-template-columns:1fr 1fr 1fr;gap:12px}
      .ed-grid4{display:grid;grid-template-columns:1fr 1fr 1fr 1fr;gap:10px}
      .ed-fld-group-title{font:600 var(--dn-fs-xs)/1.4 'Inter',system-ui;letter-spacing:0.1em;text-transform:uppercase;color:var(--gold-dark);margin:14px 0 8px;padding-bottom:6px;border-bottom:1px solid var(--border-subtle)}

      /* === LISTA ZAŁĄCZNIKÓW W DOKUMENCIE === */
      .ed-area .ed-zalaczniki{margin-top:24pt;padding:12pt 0;border-top:1px solid #ccc}
      .ed-area .ed-przypisy{font-size:10pt;color:#444}
      .ed-area .ed-source-note{margin-bottom:4pt}

      /* Tryb ciemny: kartka pozostaje biała (czytelność) */
      html[data-theme="dark"] .ed-workspace{background:#1f1d1a}
      html[data-theme="dark"] .ed-page{box-shadow:0 4px 24px rgba(0,0,0,0.5)}

      /* (Tryb DEBUG OVERLAY usunięty — ramki, etykiety HIDDEN/ACTIVE/sec-head start) */

      /* ═══ FIX KORZENIOWY ═══
         <div class="content"> ma padding:40px (CSS oryginalny). Gdy aktywna
         sekcja JEST poza .content (czyli jedna z 6: materialy-pom, wzory-pism,
         pisma-robocze, edytor-pism, szablony, ustawienia + nowsze pisma-sprawy,
         sesje-claude, dziennik, todo-sprawy), wszystkie sekcje WEWNĄTRZ .content
         są display:none, ale sam .content wciąż zajmuje 80px (padding góra+dół).
         Tę pustą przestrzeń widać nad banerem.
         Fix: schowaj .content gdy nie zawiera aktywnej sekcji. */
      .main .content:not(:has(> .section.active)) { display: none !important; }

      /* SECTION-COMPACT — kompaktowy padding sekcji (te sekcje są POZA .content
         i muszą mieć własny padding:40px dla spójności z .content). */
      body .main > section.section-compact.active,
      body section.section-compact.active { padding: 40px !important; }

      /* ═══ UJEDNOLICENIE BANERÓW SEC-HEAD — wszystkie sekcje muszą wyglądać
         identycznie: ten sam padding, ten sam font tytułu, ta sama wielkość
         opisu, ten sam margin. ═══ */
      body section.section .sec-head{
        background: var(--card) !important;
        border-radius: var(--dn-r-lg) !important;
        padding: 28px 34px !important;
        margin-bottom: 24px !important;
        box-shadow: var(--sh-1, 0 1px 2px rgba(0,0,0,0.04)) !important;
        position: relative !important;
        overflow: hidden !important;
        border-left: 4px solid var(--gold) !important;
      }
      body section.section .sec-head .section-label{
        margin: 0 0 10px 0 !important;
        font: 600 var(--dn-fs-xs)/1.4 'Inter',system-ui,sans-serif !important;
        letter-spacing: 0.16em !important;
        text-transform: uppercase !important;
        color: var(--text-4) !important;
      }
      body section.section .sec-head .sec-title{
        font-family: var(--ff-s, 'Cormorant Garamond', Georgia, serif) !important;
        font-size: var(--dn-fs-2xl) !important;
        font-weight: 600 !important;
        color: var(--text) !important;
        letter-spacing: -0.01em !important;
        line-height: 1.15 !important;
        margin: 6px 0 8px 0 !important;
      }
      body section.section .sec-head .sec-desc{
        font: 400 var(--dn-fs-base)/1.6 'Inter',system-ui,sans-serif !important;
        color: var(--text-3) !important;
        max-width: var(--dn-miara) !important;
        margin: 0 !important;
      }
      #ustawienia .card{ background:var(--card); border:1px solid var(--border); border-radius:var(--dn-r-md); box-shadow:var(--sh-1,0 1px 2px rgba(0,0,0,0.03)); }
      #ustawienia .card-body{ padding:24px 28px !important; }
      #ustawienia .card-label{
        font:600 var(--dn-fs-xs)/1.4 'Inter',system-ui,sans-serif !important;
        letter-spacing:0.12em;
        text-transform:uppercase;
        color:var(--gold-dark);
        margin:0 0 18px 0;
        padding-bottom:12px;
        border-bottom:1px solid var(--border-subtle);
      }
      #ustawienia .field{ display:block; margin:0 0 16px 0; }
      #ustawienia .field:last-of-type{ margin-bottom:22px; }
      #ustawienia .field.row{ display:flex; gap:14px; }
      #ustawienia .field.row > div{ flex:1; }
      #ustawienia .fld-label{
        display:block !important;
        font:600 var(--dn-fs-xs)/1.4 'Inter',system-ui,sans-serif !important;
        letter-spacing:0.1em !important;
        text-transform:uppercase !important;
        color:var(--text-3) !important;
        margin:0 0 6px 0 !important;
        font-weight:600 !important;
      }
      #ustawienia .fld-input,
      #ustawienia .fld-select{
        width:100%;
        padding:10px 14px !important;
        font:400 var(--dn-fs-base)/1.5 'Inter',system-ui,sans-serif !important;
        color:var(--text) !important;
        background:var(--card) !important;
        border:1px solid var(--border) !important;
        border-radius:var(--dn-r-sm) !important;
        transition:border-color 0.15s, box-shadow 0.15s;
        box-sizing:border-box;
      }
      #ustawienia .fld-input:focus,
      #ustawienia .fld-select:focus{
        outline:none !important;
        border-color:var(--gold) !important;
        box-shadow:0 0 0 3px var(--gold-ghost) !important;
      }
      #ustawienia .fld-input[readonly]{ background:var(--surface) !important; color:var(--text-3) !important; cursor:not-allowed; }
      #ustawienia .text-3{ font:400 var(--dn-fs-sm)/1.5 'Inter',system-ui,sans-serif !important; color:var(--text-3) !important; margin:6px 0 14px !important; }
      #ustawienia .text-3.f-sm code{
        background:var(--gold-ghost); color:var(--gold-dark); padding:1px 6px; border-radius:var(--dn-r-xs);
        font:500 var(--dn-fs-sm) 'JetBrains Mono',monospace;
      }
      /* CTA — przyciski zapisu mają zawsze top-margin + grupa razem */
      #ustawienia .card-body > .btn,
      #ustawienia .card-body > button.btn{
        margin-top:8px;
      }
      #ustawienia .card-body > .row{ margin-top:8px; flex-wrap:wrap; gap:8px; }
      /* Specjalny styl ostatniego CTA — wyraźna separacja */
      #ustawienia .card-body > .btn.gold{
        margin-top:12px;
        display:inline-flex;
        font:600 var(--dn-fs-base)/1.2 'Inter',system-ui,sans-serif !important;
        padding:11px 22px !important;
      }
      /* Checkboxy w polu — spójne wyrównanie */
      #ustawienia .field label{
        display:inline-flex !important; align-items:center; gap:10px;
        font:400 var(--dn-fs-base)/1.5 'Inter',system-ui,sans-serif !important; color:var(--text-2);
        cursor:pointer; margin:0; padding:6px 0;
      }
      #ustawienia .field input[type="checkbox"]{
        width:16px; height:16px; accent-color:var(--gold-dark); cursor:pointer;
      }
      /* Tryb jasny/ciemny — wyrównanie row.between */
      #ustawienia .row.between{
        display:flex; justify-content:space-between; align-items:center; gap:14px; margin-bottom:14px;
      }
      #ustawienia .text-2.f-sm{
        font:500 var(--dn-fs-base)/1.4 'Inter',system-ui,sans-serif !important; color:var(--text-2) !important;
      }
      /* Stopka kart (kopie zapasowe) — odstęp przed grupą buttonów */
      #ustawienia .card-body > .row + .row,
      #ustawienia .field + .row{ margin-top:14px; }
      /* Sekcyjne nagłówki w grid-2 prawej kolumnie — odstęp między kartami */
      #ustawienia .grid-2 > div + div .card{ margin-bottom:18px; }
      /* Ogólny rytm: górny header sekcji */
      #ustawienia .sec-head{ margin-bottom:24px; }
      #ustawienia .sec-desc{ font:400 var(--dn-fs-base)/1.6 'Inter',system-ui,sans-serif !important; color:var(--text-2) !important; max-width:var(--dn-miara); }
      /* W trybie ciemnym — kontrast inputów */
      html[data-theme="dark"] #ustawienia .fld-input,
      html[data-theme="dark"] #ustawienia .fld-select{ background:var(--surface) !important; }
    `;
    document.head.appendChild(s);
  }

  // ═════════════════════════════════════════════════════════════
  //  KONFIGURACJA CRS — system Danaco Core CRS (plugin danaco-core-crs)
  //  Architektura: orkiestrator + rejestr stanu sprawy (.danaco-index /
  //  .danaco-log) + 10 etapów analizy / 32 komponenty eksperckie.
  //  Renderuje 6 paneli w sekcji #konfiguracja-prompt.
  //  Zapis: POST /api/settings (deep_merge). Dane czytane przy generowaniu
  //  promptów (hub-protokol.js) i zleceń DanacoMost (hub-silnik.js).
  // ═════════════════════════════════════════════════════════════
  const CRS_AGENTS = [
    // ── ETAP: Sterowanie i orkiestracja ──
    {key:'danaco-orchestrator', lab:'Danaco Orchestrator',  opis:'Magister operis — mózg sprawy: dobór scenariusza, delegacja etapów wyspecjalizowanym agentom, ocena jakości po każdym etapie, wybór wiodącej linii argumentacyjnej z grafu sprawy', grupa:'Sterowanie i orkiestracja'},
    {key:'danaco-rejestr',      lab:'Danaco Rejestr',       opis:'Archivarius — jedyne źródło prawdy: plik .danaco-index (stan w sekcjach) + nieusuwalny dziennik .danaco-log, projekcja stanu, delta, wersjonowanie, eksporty z sumą kontrolną', grupa:'Sterowanie i orkiestracja'},
    {key:'danaco-tools',        lab:'Danaco Tools',         opis:'Faber documenti — narzędzia dokumentowe: struktura PDF, ekstrakcja tekstu i tabel, OCR skanów, skład DOCX→PDF, suma kontrolna (prowenancja), porównanie wersji', grupa:'Sterowanie i orkiestracja'},
    {key:'danaco-most',         lab:'Danaco Most',          opis:'Pontifex — most z aplikacją Danaco HUB: skrzynka zleceń _mcp_inbox/_mcp_outbox, sync-back stanu do vault.json, punkt kontrolny briefu (STOP po briefie)', grupa:'Sterowanie i orkiestracja'},
    // ── ETAP: Wejście i ramowanie sprawy (pre-0, 0, 1) ──
    {key:'danaco-entry',        lab:'Danaco Entry',         opis:'Ianitor — rozpoznanie wariantu wejścia (nowa sprawa bez akt / akta na wejściu / sprawa w toku) i wybór scenariusza prowadzenia; pierwszy krok każdej sprawy', grupa:'Wejście i ramowanie sprawy (bramki 0–1)'},
    {key:'danaco-case',         lab:'Danaco Case',          opis:'Referens causae — wszczęcie i ramowanie: wywiad z prowadzącym, reżim i rola procesowa, cel i tryb, WPS, konsolidacja Case Header w rejestrze sprawy', grupa:'Wejście i ramowanie sprawy (bramki 0–1)'},
    {key:'danaco-forum',        lab:'Danaco Forum',         opis:'Index fori — właściwość rzeczowa, miejscowa i funkcjonalna, dopuszczalność drogi sądowej, pion sądownictwa (bramka 0)', grupa:'Wejście i ramowanie sprawy (bramki 0–1)'},
    {key:'danaco-terminy',      lab:'Danaco Terminy',       opis:'Custos temporis — terminy procesowe i materialne liczone do konkretnej daty (data upływu + dni pozostałe), przedawnienie, prawo właściwe w czasie (bramka 1)', grupa:'Wejście i ramowanie sprawy (bramki 0–1)'},
    {key:'danaco-update',       lab:'Danaco Update',        opis:'Vigil — aktualizacja sprawy w toku: praca na delcie i historii czynności z rejestru, reakcja na stagnację z terminem i podstawą prawną', grupa:'Wejście i ramowanie sprawy (bramki 0–1)'},
    {key:'danaco-event',        lab:'Danaco Event',         opis:'Incidens — wątek wpadkowy: podsprawa dziedzicząca kontekst sprawy głównej (zażaleniowa, skargowa, wnioskowa, egzekucyjna), prowadzona własnym strumieniem', grupa:'Wejście i ramowanie sprawy (bramki 0–1)'},
    // ── ETAP: Diagnostyka akt i dowodu (2, 7) ──
    {key:'danaco-diagnostic',   lab:'Danaco Diagnostic',    opis:'Anatomista actorum — rekonstrukcja stanu faktycznego: ekstrakcja faktów z przypisaniem dowodowym, oś czasu jako dowód, mapa dowodowa + równoległa dekompozycja narracji przeciwnika w 6 wymiarach', grupa:'Diagnostyka akt i dowodu (bramki 2, 7)'},
    {key:'danaco-proof',        lab:'Danaco Proof',         opis:'Onus probandi — rozkład ciężaru dowodu, mapowanie tez do dowodów, luki dowodowe i wnioski dowodowe je domykające (bramka 2)', grupa:'Diagnostyka akt i dowodu (bramki 2, 7)'},
    // ── ETAP: Prawo i orzecznictwo (3, 8) ──
    {key:'danaco-lex',          lab:'Danaco Lex',           opis:'Inquisitor iuris — rdzeń antyhalucynacyjny systemu: podstawy wyłącznie z bazy Danaco LEX, rejestr prowenancji każdego cytatu, progi pokrycia prawnego per rygor (bramki 3, 8)', grupa:'Prawo i orzecznictwo (bramki 3, 8)'},
    {key:'danaco-orzecznictwo', lab:'Danaco Orzecznictwo',  opis:'Lector iudicii — linie orzecznicze i rozbieżności judykatury, ocena wagi i aktualności orzeczeń, kontrola wierności cytatu', grupa:'Prawo i orzecznictwo (bramki 3, 8)'},
    {key:'danaco-zgodnosc',     lab:'Danaco Zgodność',      opis:'Custos constitutionis — kontrola konstytucyjno-konwencyjna: wzorzec kontroli, test proporcjonalności, ścieżka procesowa (wykładnia prokonstytucyjna, pytanie do TK, zarzut konwencyjny), orzecznictwo TK i ETPC (bramka 7)', grupa:'Prawo i orzecznictwo (bramki 3, 8)'},
    // ── ETAP: Subsumpcja i argumentacja (zasila 7, 8) ──
    {key:'danaco-ratio',        lab:'Danaco Ratio',         opis:'Subsumptor evidens — subsumpcja klasyczna w kotwicy 5-elementowej (norma, próg uznania, fakt, dowód, skutek), warianty strategiczne A/B/C, kandydaci na wiodącą linię argumentacyjną', grupa:'Subsumpcja i argumentacja (bramki 7, 8)'},
    {key:'danaco-flow',         lab:'Danaco Flow',          opis:'Subsumptor inveniens — argumentacja nieoczywista w 6 wymiarach: ukryty przepis szczególny, klauzule generalne, synteza międzygałęziowa, wykładnia konstytucyjna i konwencyjna, zasady prawa; każda propozycja zakotwiczona w bazie', grupa:'Subsumpcja i argumentacja (bramki 7, 8)'},
    // ── ETAP: Kontrargumentacja i analiza przeciwnika (7) ──
    {key:'danaco-contra',       lab:'Danaco Contra',        opis:'Advocatus diaboli — czerwony zespół: macierz kontrargumentów w 6 wymiarach ataku, riposta i ocena ryzyka dla każdego, relacje podważające w grafie sprawy (bramka 7)', grupa:'Kontrargumentacja i analiza przeciwnika (bramka 7)'},
    {key:'danaco-armata',       lab:'Danaco Armata',        opis:'Explorator — pogłębione podważenie stanowiska przeciwnego: dwa równoległe przebiegi (własna linia ↔ dekompozycja przeciwnika), normy i orzeczenia przecinające najsilniejszą linię przeciwnika, kontrola wierności cytatu', grupa:'Kontrargumentacja i analiza przeciwnika (bramka 7)'},
    // ── ETAP: Strategia, prognoza, koszty, ugoda (9, 1) ──
    {key:'danaco-trigger',      lab:'Danaco Trigger',       opis:'Strategos — synteza strategiczna: konwergencja wszystkich etapów w jedną strategię, wybór wiodącej linii argumentacyjnej (1–2) z grafu sprawy, plan długoterminowy pism w cyklu sprawy (bramki 7, 9)', grupa:'Strategia, prognoza, koszty, ugoda (bramki 9, 1)'},
    {key:'danaco-prognoza',     lab:'Danaco Prognoza',      opis:'Augur litis — scoring i BATNA: prognoza szans z siły linii wiodącej i ryzyk kontrargumentacji, ryzyko najsłabszego ogniwa, scenariusze optymistyczny/bazowy/pesymistyczny, próg ugodowy (bramka 9)', grupa:'Strategia, prognoza, koszty, ugoda (bramki 9, 1)'},
    {key:'danaco-koszty',       lab:'Danaco Koszty',        opis:'Computator sumptuum — kosztorys i WPS: opłaty sądowe, wynagrodzenie pełnomocnika, wydatki, ryzyko kosztowe, zwolnienie od kosztów; konkretne kwoty wg stawek z bazy (bramka 1)', grupa:'Strategia, prognoza, koszty, ugoda (bramki 9, 1)'},
    {key:'danaco-ugoda',        lab:'Danaco Ugoda',         opis:'Negotiator — widełki ugodowe z prognozy ilościowej: próg odejścia, punkt równowagi, kotwica otwarcia; porównanie oferty ze sporem (wartość oczekiwana + czas), rekomendacja PRZYJMIJ/NEGOCJUJ/ODRZUĆ', grupa:'Strategia, prognoza, koszty, ugoda (bramki 9, 1)'},
    // ── ETAP: Redakcja i kontrola pisma (4, 5, 6) ──
    {key:'danaco-studio',       lab:'Danaco Studio ★',      opis:'Redactor plenus — pakiet artefaktów brandowanych (mapa sprawy, karta kontrolna, analiza prawna, memorandum), brief pisma w 11 elementach konstytutywnych (PUNKT KONTROLNY prowadzącego) i pełne pismo we wzorcu sądowym A–I (bramki 4, 6, 8)', grupa:'Redakcja i kontrola pisma (bramki 4–6)'},
    {key:'danaco-styl',         lab:'Danaco Styl',          opis:'Stilista — linter językowy / styl ekspercki: ton stanowczy, most argumentacyjny TEZA→NORMA→AUTORYTET→SKUTEK, pełny pinpoint cytatu, gęstość formuł i skala siły zarzutu, eliminacja hedgingu; progi rosną z rygorem (bramka 6)', grupa:'Redakcja i kontrola pisma (bramki 4–6)'},
    {key:'danaco-zarzuty',      lab:'Danaco Zarzuty',       opis:'Faber querelarum — zarzuty zaskarżeniowe trójelementowe (zaskarżone rozstrzygnięcie + naruszony przepis w prawidłowym formacie + wykazanie wpływu uchybienia), hierarchia materialnoprawne–procesowe, granice zaskarżenia (bramka 5)', grupa:'Redakcja i kontrola pisma (bramki 4–6)'},
    {key:'danaco-zabezpieczenie',lab:'Danaco Zabezpieczenie',opis:'Tutor pignoris — zabezpieczenie roszczenia: uprawdopodobnienie + interes prawny, dobór sposobu stosownego do roszczenia, opłata i termin, redakcja wniosku, zakaz zaspokojenia roszczenia (bramki 1, 2)', grupa:'Redakcja i kontrola pisma (bramki 4–6)'},
    // ── ETAP: Audyt jakości ──
    {key:'danaco-gate',         lab:'Danaco Gate',          opis:'Custos qualitatis — końcowy audyt pisma i sprawy w 10 bramkach (0–9) z punktacją i werdyktem DOPUSZCZONE / DO POPRAWY / ZABLOKOWANE; bramka bez danych zwraca POMINIĘTA — nigdy nie pozoruje wyniku pozytywnego', grupa:'Audyt jakości (bramki 0–9)'},
    // ── ETAP: Wykonawczy i egzekucyjny ──
    {key:'danaco-reach',        lab:'Danaco Reach',         opis:'Executor — etap wykonawczy po korzystnym rozstrzygnięciu: klauzula wykonalności, wszczęcie egzekucji właściwym sposobem, sekwencja czynności do realnego zaspokojenia', grupa:'Etap wykonawczy i egzekucyjny (bramki 0–1)'},
    {key:'danaco-egzekucja',    lab:'Danaco Egzekucja',     opis:'Executor realis — tytuł wykonawczy, dobór sposobu egzekucji, wniosek egzekucyjny do komornika, skarga na czynności komornika (art. 767 KPC), kalkulacja opłat egzekucyjnych', grupa:'Etap wykonawczy i egzekucyjny (bramki 0–1)'},
    {key:'danaco-doreczenia',   lab:'Danaco Doręczenia',    opis:'Apparitor — doręczenia i e-składanie: pakiet doręczeniowy (e-Doręczenia, Portal Informacyjny, EPU) z checklistą gotowości, rejestr doręczeń wiązany z magistralą terminów; podpis i złożenie pozostają czynnością człowieka', grupa:'Etap wykonawczy i egzekucyjny (bramki 0–1)'},
  ];

  const PROGI_LEX_DEFAULT = {
    'liberalny':  { pokaz_artykul: 3,  wzmocnij: 5,  znajdz_linie: 1, pokaz_komentarz: 0 },
    'rygor':      { pokaz_artykul: 5,  wzmocnij: 10, znajdz_linie: 3, pokaz_komentarz: 2 },
    'sciezka_sn': { pokaz_artykul: 10, wzmocnij: 20, znajdz_linie: 5, pokaz_komentarz: 4 },
  };

  function getCRS(){
    const s = __SETTINGS || window.__DANACO_SETTINGS || {};
    return s.crs || {};
  }

  function renderCRSConfig(){
    const host = document.getElementById('crs-config-host');
    if(!host) return;
    const crs = getCRS();
    const agenci = crs.agenci || {};
    const gates = crs.gates || {};
    const pk = crs.punkty_kontrolne || {};
    const lex = crs.lex || {};
    const fx = crs.format_wymiany || {};

    const rygor = crs.domyslny_rygor || 'rygor';
    const progi = PROGI_LEX_DEFAULT[rygor] || PROGI_LEX_DEFAULT.rygor;

    // Pomocniczy renderer karty agenta
    function renderAgentCard(a){
      const cfg = agenci[a.key] || {aktywny: true, instrukcje: ''};
      const id = 'crs-ag-'+a.key.replace(/[^a-z0-9]/gi,'_');
      return `
        <div class="crs-agent-card">
          <div class="crs-agent-head">
            <label class="crs-agent-toggle">
              <input type="checkbox" id="${id}-aktywny" ${cfg.aktywny!==false?'checked':''}>
              <div>
                <div class="crs-agent-lab">${a.lab}</div>
                <div class="crs-agent-opis">${a.opis}</div>
                ${a.szablon ? `<div class="crs-agent-szablon">Szablon: <code>${a.szablon}</code></div>` : ''}
              </div>
            </label>
          </div>
          <details class="crs-agent-details">
            <summary>Custom instructions operatora</summary>
            <textarea id="${id}-instrukcje" class="fld-input" rows="3" placeholder="Dodatkowe instrukcje dopisywane do prompta tego agenta (opcjonalne — pozostaw puste by używać domyślnego prompta z silnika)">${(cfg.instrukcje||'').replace(/</g,'&lt;')}</textarea>
          </details>
        </div>
      `;
    }

    // Render komponentów pogrupowanych po etapach (kolejność wg pierwszego wystąpienia)
    const etapyKolejnosc = [];
    CRS_AGENTS.forEach(a => { if(!etapyKolejnosc.includes(a.grupa)) etapyKolejnosc.push(a.grupa); });
    const komponentyHtml = etapyKolejnosc.map((g, i) =>
      `<div class="crs-agents-title" ${i>0?'style="margin-top:18px"':''}>Etap — ${g}</div>` +
      CRS_AGENTS.filter(a => a.grupa === g).map(renderAgentCard).join('')
    ).join('');

    host.innerHTML = `
      <div class="crs-cfg-grid">

        <!-- ═══ PANEL 1 — Reżim CRS globalny ═══ -->
        <div class="card crs-panel"><div class="card-body" style="padding:22px 26px">
          <div class="card-label">1. Reżim CRS — defaulty globalne</div>
          <div class="text-3 f-sm" style="margin-bottom:14px">Ustawienia stosowane dla nowych spraw. Każda sprawa może mieć override w nagłówku.</div>

          <label class="fld-label">Scenariusz prowadzenia (tryb pracy)</label>
          <select id="crs-tryb_pracy" class="fld-select">
            <option value="STANDARD">STANDARD — pełny tok /danaco-dissect: wszystkie etapy + audyt 0–9</option>
            <option value="EMERGENCY">EMERGENCY — fast-path dla terminów &lt;48h (etapy krytyczne)</option>
            <option value="PREVIEW">PREVIEW — wersja robocza bez audytu (do iteracji)</option>
            <option value="PRODUKCJA">PRODUKCJA — wszystkie bramki wymagane DOPUSZCZONE</option>
            <option value="AUDYT">AUDYT — tylko /danaco-gate na istniejącym piśmie</option>
          </select>

          <label class="fld-label" style="margin-top:14px">Domyślny rygor pisma</label>
          <select id="crs-rygor" class="fld-select">
            <option value="liberalny">liberalny — wersja robocza, minimalne progi pokrycia</option>
            <option value="rygor">rygor — standard procesowy (zalecane)</option>
            <option value="sciezka_sn">sciezka_sn — najwyższe progi (kasacja, SN, sprawy precedensowe)</option>
          </select>

          <div class="crs-progi-preview" id="crs-progi-preview">
            <div class="crs-progi-title">Progi pokrycia bazy LEX dla rygoru <code>${rygor}</code> (doktryna danaco-lex):</div>
            <div class="crs-progi-grid">
              <div><strong>${progi.pokaz_artykul}</strong> <span>pokaz_artykul</span></div>
              <div><strong>${progi.wzmocnij}</strong> <span>wzmocnij</span></div>
              <div><strong>${progi.znajdz_linie}</strong> <span>znajdz_linie</span></div>
              <div><strong>${progi.pokaz_komentarz}</strong> <span>pokaz_komentarz</span></div>
            </div>
          </div>

          <label class="fld-label" style="margin-top:14px">Domyślny reżim procesowy</label>
          <select id="crs-rezim" class="fld-select">
            <option value="KPC">KPC — postępowanie cywilne</option>
            <option value="KPK">KPK — postępowanie karne</option>
            <option value="KPA">KPA — postępowanie administracyjne</option>
            <option value="PPSA">PPSA — sądy administracyjne</option>
            <option value="OP">OP — postępowanie podatkowe</option>
            <option value="KP">KP — prawo pracy</option>
          </select>

          <label class="fld-label" style="margin-top:14px">Język odpowiedzi</label>
          <select id="crs-jezyk" class="fld-select">
            <option value="pl">Polski (standardowy)</option>
            <option value="pl_latin">Polski + cytowania łacińskie (per substantialną swą strukturę…)</option>
          </select>

          <div class="field" style="margin-top:14px">
            <label style="display:flex;gap:8px;align-items:center;cursor:pointer">
              <input type="checkbox" id="crs-wymuszaj_szablony"> <span><strong>Wymuszaj artefakty brandowane i wzorzec A–I</strong> — pakiet dokumentów „Danaco Core" (mapa sprawy, karta kontrolna, analiza prawna, memorandum) oraz pisma wyłącznie w kanonicznym wzorcu sądowym A–I (danaco-studio)</span>
            </label>
          </div>

          <label class="fld-label" style="margin-top:14px">Lokalizacja silnika (paczka <code>danaco-core-crs/</code>)</label>
          <input type="text" id="crs-lokalizacja_silnika" class="fld-input" placeholder="np. C:\\Users\\Użytkownik\\Documents\\danaco-core-crs">
          <div class="text-3 f-sm" style="margin-top:6px">Pole opcjonalne — używane gdy Claude Cowork ma dostęp do silnika lokalnie.</div>

          <button class="btn gold sm" onclick="crsZapiszPanel1()" style="margin-top:16px">Zapisz reżim CRS</button>
        </div></div>

        <!-- ═══ PANEL 2 — Pipeline agentowy ═══ -->
        <div class="card crs-panel crs-panel-wide"><div class="card-body" style="padding:22px 26px">
          <div class="card-label">2. Pipeline analityczny — 10 etapów / 32 komponenty (plugin danaco-core-crs)</div>
          <div class="text-3 f-sm" style="margin-bottom:14px">Aktywuj/dezaktywuj poszczególne komponenty eksperckie. Custom instructions operatora są dopisywane do promptu / zlecenia danego komponentu (etapy grupowe: /etap-wejscie … /etap-egzekucja; pełny tok: /danaco-dissect).</div>

          ${komponentyHtml}

          <button class="btn gold sm" onclick="crsZapiszPanel2()" style="margin-top:14px">Zapisz konfigurację komponentów</button>
        </div></div>

        <!-- ═══ PANEL 3 — Audyt jakości: bramki 0–9 ═══ -->
        <div class="card crs-panel"><div class="card-body" style="padding:22px 26px">
          <div class="card-label">3. Audyt jakości — dziesięć bramek 0–9 (danaco-gate)</div>
          <div class="text-3 f-sm" style="margin-bottom:14px">Werdykt audytu: <strong>DOPUSZCZONE / DO POPRAWY / ZABLOKOWANE</strong> z punktacją; bramka pozbawiona danych zwraca <strong>POMINIĘTA</strong> — nigdy nie pozoruje wyniku pozytywnego. Bramka 2 ma dodatkowo poziom blokady.</div>

          <label class="crs-gate-row"><input type="checkbox" id="crs-gate0"><span><strong>Bramka 0 — Zgodność reżimowa</strong> — właściwa procedura (KPC/KPK/KPA/PPSA/OP/KP), droga sądowa i forum</span></label>
          <label class="crs-gate-row"><input type="checkbox" id="crs-gate1"><span><strong>Bramka 1 — Dopuszczalność środka i terminy</strong> — terminy, legitymacja, opłaty i koszty, doręczenia</span></label>
          <div class="crs-gate-row-with-select">
            <label><input type="checkbox" id="crs-gate2_on"><span><strong>Bramka 2 — Pokrycie dowodowe</strong> — każda teza z przypisanym dowodem i pinpointem (k.NN)</span></label>
            <select id="crs-gate2_lvl" class="fld-select crs-gate-select">
              <option value="KRYTYCZNA">poziom: KRYTYCZNA (blokada)</option>
              <option value="WYSOKA">poziom: WYSOKA (ostrzeżenie)</option>
              <option value="INFO">poziom: INFO (log)</option>
            </select>
          </div>
          <label class="crs-gate-row"><input type="checkbox" id="crs-gate3"><span><strong>Bramka 3 — Prowenancja źródeł</strong> — każde stanowisko prawne poprzedzone wywołaniem bazy LEX; rejestr prowenancji cytatów + progi pokrycia per rygor</span></label>
          <label class="crs-gate-row"><input type="checkbox" id="crs-gate4"><span><strong>Bramka 4 — Zgodność z briefem</strong> — pismo realizuje wszystkie 11 elementów zaakceptowanego briefu + formalia (komparycja, petitum, załączniki)</span></label>
          <div class="crs-gate-row-with-select">
            <label><span><strong>Bramka 5 — Zarzuty zaskarżeniowe</strong> — format trójelementowy zarzutu, wykazanie wpływu uchybienia, granice zaskarżenia</span></label>
            <select id="crs-gate5" class="fld-select crs-gate-select">
              <option value="auto">tryb: auto (włącz dla środków zaskarżenia)</option>
              <option value="on">tryb: zawsze on</option>
              <option value="off">tryb: off</option>
            </select>
          </div>
          <label class="crs-gate-row"><input type="checkbox" id="crs-gate6"><span><strong>Bramka 6 — Warstwa językowa (Danaco Styl)</strong> — hedging, mosty argumentacyjne, gęstość formuł, skala siły zarzutu, pinpointy</span></label>
          <label class="crs-gate-row"><input type="checkbox" id="crs-gate7"><span><strong>Bramka 7 — Spójność grafu sprawy</strong> — wiodąca linia argumentacyjna spójna z subsumpcją, kontrargumentacją i ripostami</span></label>
          <label class="crs-gate-row"><input type="checkbox" id="crs-gate8"><span><strong>Bramka 8 — Wierność cytatu</strong> — każde powołane orzeczenie i przepis wierne źródłu z bazy LEX</span></label>
          <label class="crs-gate-row"><input type="checkbox" id="crs-gate9"><span><strong>Bramka 9 — Prognoza i strategia</strong> — spójność pisma z syntezą strategiczną i oceną szans (scoring/BATNA)</span></label>

          <button class="btn gold sm" onclick="crsZapiszPanel3()" style="margin-top:14px">Zapisz bramki audytu</button>
        </div></div>

        <!-- ═══ PANEL 4 — Punkty kontrolne operatora ═══ -->
        <div class="card crs-panel"><div class="card-body" style="padding:22px 26px">
          <div class="card-label">4. Punkty kontrolne prowadzącego</div>
          <div class="text-3 f-sm" style="margin-bottom:14px">Miejsca w toku sprawy, w których decyzja i odpowiedzialność pozostają po stronie człowieka — system zatrzymuje się i czeka na akceptację.</div>

          <label class="crs-gate-row"><input type="checkbox" id="crs-pk-agent7"><span><strong>STOP po briefie pisma (danaco-studio)</strong> — brief w 11 elementach konstytutywnych jest punktem kontrolnym: bez akceptacji prowadzącego redakcja pełnego pisma nie startuje (Danaco Most: status CZEKA_NA_OPERATORA)</span></label>
          <label class="crs-gate-row"><input type="checkbox" id="crs-pk-agent9"><span><strong>STOP po audycie (danaco-gate)</strong> — raport bramek 0–9 z werdyktem przedstawiany prowadzącemu przed dopuszczeniem pisma do złożenia</span></label>
          <label class="crs-gate-row"><input type="checkbox" id="crs-pk-termin"><span><strong>Powiadom o terminach &lt;48h</strong> — magistrala terminów (danaco-terminy) rekomenduje przełączenie w tryb EMERGENCY</span></label>

          <button class="btn gold sm" onclick="crsZapiszPanel4()" style="margin-top:14px">Zapisz punkty kontrolne</button>
        </div></div>

        <!-- ═══ PANEL 5 — LEX ═══ -->
        <div class="card crs-panel"><div class="card-body" style="padding:22px 26px">
          <div class="card-label">5. Baza Danaco LEX — warstwa autorytetu prawnoźródłowego</div>
          <div class="text-3 f-sm" style="margin-bottom:14px">Rdzeń antyhalucynacyjny systemu (danaco-lex): żadne stanowisko prawne nie powstaje bez poprzedzającego wywołania narzędzia bazy. Bazy: ustawy, tezy orzecznictwa SN/SA, linie orzecznicze, komentarze doktrynalne.</div>

          <label class="fld-label">Lokalizacja baz LEX</label>
          <input type="text" id="crs-lex-lokalizacja" class="fld-input" placeholder="np. C:\\...\\danaco-lex\\bazy">
          <div class="text-3 f-sm" style="margin-top:6px">Pusty = używaj baz dołączonych do pluginu / serwera MCP danaco-core</div>

          <label class="crs-gate-row" style="margin-top:12px"><input type="checkbox" id="crs-lex-trace"><span><strong>Wymuszaj rejestr prowenancji</strong> — pełna obserwowalność cytowań: każdy cytat z wpisem prowenancji i pomiarem wierności (bramki 3, 8)</span></label>

          <div class="text-3 f-sm" style="margin-top:14px">Progi pokrycia prawnego są pochodną domyślnego rygoru z panelu 1. Doprecyzowania per komponent można dodać w panelu 2 (custom instructions).</div>

          <button class="btn gold sm" onclick="crsZapiszPanel5()" style="margin-top:14px">Zapisz LEX</button>
        </div></div>

        <!-- ═══ PANEL 6 — Format wymiany ═══ -->
        <div class="card crs-panel"><div class="card-body" style="padding:22px 26px">
          <div class="card-label">6. Format wymiany z Claude</div>
          <div class="text-3 f-sm" style="margin-bottom:14px">Jak generowany jest prompt eksportowany do Claude (plugin <code>danaco-core-crs</code> aktywuje się automatycznie). Zlecenia z przycisków HUB idą równolegle przez skrzynkę Danaco Most (<code>_mcp_inbox</code>).</div>

          <label class="fld-label">Domyślny tryb eksportu</label>
          <select id="crs-fx-tryb" class="fld-select">
            <option value="brief">Brief — sam prompt + metadane akt (Claude bez treści dokumentów)</option>
            <option value="brief_z_aktami">Brief + treść akt (z OCR) ★ — pełen materiał do ekstrakcji</option>
          </select>

          <label class="crs-gate-row" style="margin-top:12px"><input type="checkbox" id="crs-fx-auto-otworz"><span><strong>Auto-otwórz Claude.ai</strong> po skopiowaniu promptu do schowka</span></label>

          <div class="text-3 f-sm" style="margin-top:14px">Sesje Claude są zawsze logowane do <code>vault.cases[].sesje_claude</code> (audyt).</div>

          <button class="btn gold sm" onclick="crsZapiszPanel6()" style="margin-top:14px">Zapisz format wymiany</button>
        </div></div>

      </div>
    `;

    // Wczytaj wartości pól z __SETTINGS
    const sel = (id, v) => { const e = document.getElementById(id); if(e && v != null) e.value = v; };
    const chk = (id, v) => { const e = document.getElementById(id); if(e) e.checked = !!v; };
    sel('crs-tryb_pracy', crs.tryb_pracy);
    sel('crs-rygor', crs.domyslny_rygor);
    sel('crs-rezim', crs.domyslny_rezim);
    sel('crs-jezyk', crs.jezyk);
    chk('crs-wymuszaj_szablony', crs.wymuszaj_szablony_docx);
    sel('crs-lokalizacja_silnika', crs.lokalizacja_silnika);

    chk('crs-gate0', gates.gate0_rezim !== false);
    chk('crs-gate1', gates.gate1_dopuszczalnosc !== false);
    chk('crs-gate2_on', gates.gate2_pokrycie_dowodowe && gates.gate2_pokrycie_dowodowe !== 'OFF');
    sel('crs-gate2_lvl', (gates.gate2_pokrycie_dowodowe && gates.gate2_pokrycie_dowodowe !== 'OFF') ? gates.gate2_pokrycie_dowodowe : 'KRYTYCZNA');
    chk('crs-gate3', gates.gate3_lex_trace !== false);
    chk('crs-gate4', gates.gate4_formalia_brief !== false);
    sel('crs-gate5', gates.gate5_zarzuty || 'auto');
    chk('crs-gate6', gates.gate6_styl !== false);
    chk('crs-gate7', gates.gate7_graf !== false);
    chk('crs-gate8', gates.gate8_cytat !== false);
    chk('crs-gate9', gates.gate9_prognoza !== false);

    chk('crs-pk-agent7', pk.auto_pauza_agent7_brief !== false);
    chk('crs-pk-agent9', pk.auto_pauza_agent9_audyt !== false);
    chk('crs-pk-termin', pk.powiadom_termin_lt48h !== false);

    sel('crs-lex-lokalizacja', lex.lokalizacja_baz);
    chk('crs-lex-trace', lex.wymuszaj_lex_trace !== false);

    sel('crs-fx-tryb', fx.tryb_eksportu || 'brief_z_aktami');
    chk('crs-fx-auto-otworz', fx.auto_otworz_claude !== false);

    // Live preview progów LEX przy zmianie rygoru
    const rygorSel = document.getElementById('crs-rygor');
    if(rygorSel){
      rygorSel.addEventListener('change', () => {
        const r = rygorSel.value;
        const p = PROGI_LEX_DEFAULT[r] || PROGI_LEX_DEFAULT.rygor;
        const prev = document.getElementById('crs-progi-preview');
        if(prev) prev.innerHTML = `
          <div class="crs-progi-title">Progi pokrycia bazy LEX dla rygoru <code>${r}</code> (doktryna danaco-lex):</div>
          <div class="crs-progi-grid">
            <div><strong>${p.pokaz_artykul}</strong> <span>pokaz_artykul</span></div>
            <div><strong>${p.wzmocnij}</strong> <span>wzmocnij</span></div>
            <div><strong>${p.znajdz_linie}</strong> <span>znajdz_linie</span></div>
            <div><strong>${p.pokaz_komentarz}</strong> <span>pokaz_komentarz</span></div>
          </div>
        `;
      });
    }
  }

  // ── Zapisy poszczególnych paneli ──────────────────────────────
  async function crsApiPatch(patch){
    const r = await apiPost('/api/settings', { crs: patch });
    if(r){
      __SETTINGS = r.settings;
      window.__DANACO_SETTINGS = r.settings;
      return true;
    }
    return false;
  }
  window.crsZapiszPanel1 = async function(){
    const get = id => (document.getElementById(id) || {}).value;
    const chk = id => (document.getElementById(id) || {}).checked;
    const ok = await crsApiPatch({
      tryb_pracy:           get('crs-tryb_pracy'),
      domyslny_rygor:       get('crs-rygor'),
      domyslny_rezim:       get('crs-rezim'),
      jezyk:                get('crs-jezyk'),
      wymuszaj_szablony_docx: chk('crs-wymuszaj_szablony'),
      lokalizacja_silnika:  get('crs-lokalizacja_silnika').trim(),
    });
    toast(ok ? 'Reżim CRS zapisany' : 'Błąd zapisu', ok ? 'ok' : 'warn');
  };
  window.crsZapiszPanel2 = async function(){
    const agenci = {};
    CRS_AGENTS.forEach(a => {
      const id = 'crs-ag-'+a.key.replace(/[^a-z0-9]/gi,'_');
      const aktywny = (document.getElementById(id+'-aktywny') || {}).checked !== false;
      const instrukcje = ((document.getElementById(id+'-instrukcje') || {}).value || '').trim();
      agenci[a.key] = { aktywny, instrukcje };
    });
    const ok = await crsApiPatch({ agenci });
    toast(ok ? 'Konfiguracja agentów zapisana' : 'Błąd zapisu', ok ? 'ok' : 'warn');
  };
  window.crsZapiszPanel3 = async function(){
    const chk = id => (document.getElementById(id) || {}).checked;
    const get = id => (document.getElementById(id) || {}).value;
    const gate2 = chk('crs-gate2_on') ? (get('crs-gate2_lvl') || 'KRYTYCZNA') : 'OFF';
    const ok = await crsApiPatch({ gates: {
      gate0_rezim:             chk('crs-gate0'),
      gate1_dopuszczalnosc:    chk('crs-gate1'),
      gate2_pokrycie_dowodowe: gate2,
      gate3_lex_trace:         chk('crs-gate3'),
      gate4_formalia_brief:    chk('crs-gate4'),
      gate5_zarzuty:           get('crs-gate5') || 'auto',
      gate6_styl:              chk('crs-gate6'),
      gate7_graf:              chk('crs-gate7'),
      gate8_cytat:             chk('crs-gate8'),
      gate9_prognoza:          chk('crs-gate9'),
    }});
    toast(ok ? 'Bramki audytu zapisane' : 'Błąd zapisu', ok ? 'ok' : 'warn');
  };
  window.crsZapiszPanel4 = async function(){
    const chk = id => (document.getElementById(id) || {}).checked;
    const ok = await crsApiPatch({ punkty_kontrolne: {
      auto_pauza_agent7_brief: chk('crs-pk-agent7'),
      auto_pauza_agent9_audyt: chk('crs-pk-agent9'),
      powiadom_termin_lt48h:   chk('crs-pk-termin'),
    }});
    toast(ok ? 'Punkty kontrolne zapisane' : 'Błąd zapisu', ok ? 'ok' : 'warn');
  };
  window.crsZapiszPanel5 = async function(){
    const get = id => ((document.getElementById(id) || {}).value || '').trim();
    const chk = id => (document.getElementById(id) || {}).checked;
    const ok = await crsApiPatch({ lex: {
      lokalizacja_baz:    get('crs-lex-lokalizacja'),
      wymuszaj_lex_trace: chk('crs-lex-trace'),
    }});
    toast(ok ? 'LEX zapisany' : 'Błąd zapisu', ok ? 'ok' : 'warn');
  };
  window.crsZapiszPanel6 = async function(){
    const get = id => (document.getElementById(id) || {}).value;
    const chk = id => (document.getElementById(id) || {}).checked;
    const ok = await crsApiPatch({ format_wymiany: {
      tryb_eksportu:      get('crs-fx-tryb') || 'brief_z_aktami',
      auto_otworz_claude: chk('crs-fx-auto-otworz'),
    }});
    toast(ok ? 'Format wymiany zapisany' : 'Błąd zapisu', ok ? 'ok' : 'warn');
  };

  // Style dla CRS config
  function injectCRSStyles(){
    if(document.getElementById('crs-cfg-styles')) return;
    const s = document.createElement('style');
    s.id = 'crs-cfg-styles';
    s.textContent = `
      .crs-cfg-grid{display:grid; grid-template-columns:1fr 1fr; gap:18px; max-width:1400px; align-items:stretch}
      @media (max-width:1100px){ .crs-cfg-grid{grid-template-columns:1fr} }
      .crs-panel{display:flex; flex-direction:column}
      .crs-panel > .card-body{flex:1}
      .crs-panel-wide{grid-column: span 2}
      @media (max-width:1100px){ .crs-panel-wide{grid-column:auto} }

      .crs-progi-preview{
        margin-top:12px; padding:12px 14px; background:var(--gold-ghost);
        border-radius:var(--dn-r-sm); border-left:3px solid var(--gold);
      }
      .crs-progi-title{font:500 var(--dn-fs-xs) 'Inter',system-ui; color:var(--gold-dark); margin-bottom:8px}
      .crs-progi-title code{background:rgba(150,118,42,0.12); padding:1px 6px; border-radius:var(--dn-r-xs);
                            font:600 var(--dn-fs-xs) 'JetBrains Mono',monospace}
      .crs-progi-grid{display:grid; grid-template-columns:repeat(4,1fr); gap:8px}
      .crs-progi-grid > div{
        background:var(--card); border:1px solid var(--border); border-radius:var(--dn-r-xs);
        padding:8px 6px; text-align:center;
      }
      .crs-progi-grid strong{display:block; font:700 var(--dn-fs-lg) 'JetBrains Mono',monospace; color:var(--gold-dark)}
      .crs-progi-grid span{font:400 var(--dn-fs-xs) 'Inter',system-ui; color:var(--text-3); text-transform:uppercase; letter-spacing:0.5px}

      .crs-agents-title{
        font:600 var(--dn-fs-sm) 'Inter',system-ui; color:var(--gold-dark); text-transform:uppercase;
        letter-spacing:1.5px; padding:8px 4px 12px; border-bottom:1px solid var(--border-subtle); margin-bottom:12px;
      }
      .crs-agent-card{
        background:var(--surface); border:1px solid var(--border-subtle); border-radius:var(--dn-r-sm);
        padding:10px 14px; margin-bottom:8px; transition:border-color 0.12s;
      }
      .crs-agent-card:hover{border-color:var(--gold)}
      .crs-agent-head{display:flex; align-items:flex-start}
      .crs-agent-toggle{display:flex; gap:10px; align-items:flex-start; cursor:pointer; width:100%}
      .crs-agent-toggle input{margin-top:3px; flex-shrink:0}
      .crs-agent-lab{font:600 var(--dn-fs-base) 'Inter',system-ui; color:var(--text); margin-bottom:2px}
      .crs-agent-opis{font:400 var(--dn-fs-sm)/1.45 'Inter',system-ui; color:var(--text-3)}
      .crs-agent-szablon{font:400 var(--dn-fs-xs) 'Inter',system-ui; color:var(--text-4); margin-top:4px}
      .crs-agent-szablon code{background:rgba(0,0,0,0.04); padding:1px 5px; border-radius:var(--dn-r-xs);
                              font:500 var(--dn-fs-xs) 'JetBrains Mono',monospace}
      .crs-agent-details{margin-top:8px; padding-left:24px}
      .crs-agent-details summary{cursor:pointer; font:500 var(--dn-fs-xs) 'Inter',system-ui; color:var(--text-3); padding:2px 0}
      .crs-agent-details summary:hover{color:var(--gold-dark)}
      .crs-agent-details textarea{margin-top:8px; font:400 var(--dn-fs-sm) 'Inter',system-ui; min-height:60px}

      .crs-gate-row{
        display:flex; gap:10px; align-items:flex-start; padding:8px 0;
        cursor:pointer; font:400 var(--dn-fs-base)/1.5 'Inter',system-ui; color:var(--text);
      }
      .crs-gate-row input{margin-top:3px; flex-shrink:0}
      .crs-gate-row strong{color:var(--gold-dark)}
      .crs-gate-row-with-select{display:flex; gap:10px; align-items:center; padding:8px 0; flex-wrap:wrap}
      .crs-gate-row-with-select > label{flex:1; min-width:240px; display:flex; gap:10px; align-items:flex-start; cursor:pointer;
                                       font:400 var(--dn-fs-base)/1.5 'Inter',system-ui; color:var(--text)}
      .crs-gate-row-with-select > label input{margin-top:3px; flex-shrink:0}
      .crs-gate-select{flex:0 0 220px}
    `;
    document.head.appendChild(s);
  }
  injectCRSStyles();

  // ═════════════════════════════════════════════════════════════
  //  PISMO STUDIO — drafty Claude (sekcje), szablony DOCX pluginu,
  //  komentarze do poprawek (cykl operator ↔ Claude)
  // ═════════════════════════════════════════════════════════════

  // ─── Draft Claude (artefakt sekcyjny MD) → edytor ───────────
  window.edytorWklejArtefakt = async function(caseId, plikMd, tytul){
    if(!LIVE){ toast('Tryb DEMO — wymagany serwer','warn'); return; }
    let md = '';
    try {
      const resp = await fetch(API+'/api/case/'+encodeURIComponent(caseId)+'/artefakt-file?p='+encodeURIComponent(plikMd), {cache:'no-store'});
      if(!resp.ok){ toast('Błąd pobrania draftu: HTTP '+resp.status,'warn'); return; }
      md = await resp.text();
    } catch(e){ toast('Błąd sieci: '+(e.message||e),'warn'); return; }
    if(!md.trim()){ toast('Pusty draft','warn'); return; }
    const html = edytorKonwertujKlient(md, 'md');
    await edytorWstawZImportu(html, tytul||'Draft Claude', plikMd.split('/').pop());
    edytorKomentarzeWczytaj();
  };

  // ─── Szablon DOCX pluginu (A–J / krótki) → edytor ────────────
  window.edytorWczytajSzablonDocx = async function(wariant){
    if(!LIVE){ toast('Tryb DEMO — wymagany serwer','warn'); return; }
    const r = await apiGet('/api/pismo/szablon-tresc?wariant='+encodeURIComponent(wariant||'pelny'));
    if(!r || !r.html){
      // Rozróżnij realną przyczynę (wcześniej każdy błąd = "szablon niedostępny", co myliło,
      // bo endpoint potrafił zwracać 200, a problem leżał w sesji/cache przeglądarki).
      const st = apiGet.lastStatus;
      if(st === 401){ toast('Sesja wygasła — odśwież stronę (F5) i zaloguj się ponownie','warn'); return; }
      if(st === 404){ toast('Szablon DOCX pluginu niedostępny na serwerze (404 — brak pliku szablonu)','warn'); return; }
      if(st === 0){ toast('Błąd sieci przy pobieraniu szablonu — sprawdź połączenie i spróbuj ponownie','warn'); return; }
      toast('Nie udało się wczytać szablonu (HTTP '+st+') — odśwież stronę z pominięciem cache (Ctrl+F5)','warn');
      return;
    }
    await edytorWstawZImportu(r.html, null, r.plik, r.tryb);
    toast('Wczytano szablon pisma ('+(wariant==='krotki'?'krótki':'A–J obszerny')+(r.tryb==='wierny'?', tryb wierny':'')+') — uzupełnij pola [w nawiasach]','ok');
  };

  // ─── KOMENTARZE DO POPRAWEK ──────────────────────────────────
  let __ED_KOMENTARZE = [];

  function edytorKomCase(){
    const caseId = getEdytorCaseId();
    if(!caseId) return null;
    const vc = getCaseList().find(c => (c.id||c.folder) === caseId || c.folder === caseId);
    return vc ? { id: caseId, folder: vc.folder || caseId, sygnatura: vc.sygnatura || '' } : { id: caseId, folder: caseId, sygnatura: '' };
  }

  function edytorKomSekcja(node){
    // Najbliższy poprzedzający nagłówek H1–H4 = sekcja pisma
    const area = document.getElementById('ed-area');
    let el = node && node.nodeType === 3 ? node.parentNode : node;
    while(el && el !== area && el.parentNode !== area) el = el.parentNode;
    if(!el || el === area) return '';
    while(el){
      if(el.tagName && /^H[1-4]$/.test(el.tagName)) return (el.textContent||'').trim().slice(0,120);
      el = el.previousElementSibling;
    }
    return '';
  }

  window.edytorKomentarzDodaj = function(){
    const area = document.getElementById('ed-area');
    const sel = window.getSelection();
    if(!sel || sel.isCollapsed || !sel.rangeCount || !area.contains(sel.anchorNode)){
      toast('Najpierw zaznacz fragment pisma w edytorze','warn'); return;
    }
    const fragment = sel.toString().trim().slice(0, 400);
    const tresc = prompt('Komentarz do poprawki (instrukcja dla Claude):', '');
    if(!tresc || !tresc.trim()) return;
    const kid = 'K-' + Date.now().toString(36);
    const sekcja = edytorKomSekcja(sel.getRangeAt(0).startContainer);
    // Wyróżnij fragment w treści
    try {
      const range = sel.getRangeAt(0);
      const mark = document.createElement('mark');
      mark.className = 'ed-koment';
      mark.dataset.kid = kid;
      mark.title = tresc.trim();
      range.surroundContents(mark);
    } catch(e){ /* zaznaczenie przez granice bloków — komentarz i tak zapisany */ }
    __ED_KOMENTARZE.push({
      id: kid, pismo: getEdytorTytul(), sekcja, fragment,
      tresc: tresc.trim(), status: 'OTWARTY', autor: 'operator',
      ts: new Date().toISOString().slice(0,19),
    });
    __dirty = true;
    edytorKomentarzeRender();
    edytorKomentarzeZapisz(true);
  };

  function edytorKomentarzeRender(){
    const list = document.getElementById('ed-koment-list');
    if(!list) return;
    if(!__ED_KOMENTARZE.length){
      list.innerHTML = '<div class="ed-empty">Brak komentarzy. Wybierz sprawę i zaznacz fragment pisma.</div>';
      return;
    }
    const badge = s => s === 'UWZGLEDNIONY'
      ? '<span style="font:600 var(--dn-fs-xs) system-ui;color:#0F6E56;background:#E1F0EB;padding:2px 8px;border-radius:var(--dn-r-md)">✓ UWZGLĘDNIONY</span>'
      : (s === 'ODRZUCONY'
        ? '<span style="font:600 var(--dn-fs-xs) system-ui;color:#C0392B;background:#FBEAE7;padding:2px 8px;border-radius:var(--dn-r-md)">✕ ODRZUCONY</span>'
        : '<span style="font:600 var(--dn-fs-xs) system-ui;color:#B7791F;background:#FFF3BF;padding:2px 8px;border-radius:var(--dn-r-md)">● OTWARTY</span>');
    list.innerHTML = __ED_KOMENTARZE.map((k,i) => `
      <div class="crm-card" style="margin:8px 0;padding:10px 14px">
        <div style="display:flex;gap:10px;align-items:center;flex-wrap:wrap">
          <code style="font:600 var(--dn-fs-xs) 'JetBrains Mono',monospace;color:var(--text-3)">${esc(k.id)}</code>
          ${badge(k.status)}
          ${k.sekcja ? '<span style="font:400 var(--dn-fs-xs) system-ui;color:var(--text-3)">§ '+esc(k.sekcja)+'</span>' : ''}
          <span style="font:400 var(--dn-fs-xs) system-ui;color:var(--text-4)">${esc((k.ts||'').replace('T',' '))}</span>
          <span style="margin-left:auto;display:flex;gap:6px">
            ${k.status === 'OTWARTY' ? `<button class="btn ghost sm" onclick="edytorKomentarzStatus(${i},'UWZGLEDNIONY')" title="Oznacz ręcznie jako uwzględniony">✓</button>` : ''}
            <button class="nc-del" onclick="edytorKomentarzUsun(${i})" title="Usuń komentarz">×</button>
          </span>
        </div>
        ${k.fragment ? '<div style="font:italic var(--dn-fs-sm)/1.5 Georgia,serif;color:var(--text-3);margin:6px 0 2px;border-left:3px solid var(--gold);padding-left:10px">„'+esc(k.fragment.slice(0,200))+(k.fragment.length>200?'…':'')+'”</div>' : ''}
        <div style="font:400 var(--dn-fs-base)/1.55 system-ui;color:var(--text);margin-top:4px">${esc(k.tresc)}</div>
      </div>`).join('');
  }

  window.edytorKomentarzStatus = function(i, status){
    if(!__ED_KOMENTARZE[i]) return;
    __ED_KOMENTARZE[i].status = status;
    edytorKomentarzeRender();
    edytorKomentarzeZapisz(true);
  };
  window.edytorKomentarzUsun = function(i){
    const k = __ED_KOMENTARZE[i];
    if(!k) return;
    if(!confirm('Usunąć komentarz '+k.id+'?')) return;
    __ED_KOMENTARZE.splice(i,1);
    // Zdejmij wyróżnienie z treści
    document.querySelectorAll('.ed-koment[data-kid="'+k.id+'"]').forEach(m => {
      const parent = m.parentNode;
      while(m.firstChild) parent.insertBefore(m.firstChild, m);
      parent.removeChild(m);
    });
    edytorKomentarzeRender();
    edytorKomentarzeZapisz(true);
  };

  window.edytorKomentarzeZapisz = async function(cicho){
    const c = edytorKomCase();
    if(!c){ if(!cicho) toast('Wybierz sprawę z dropdownu — komentarze zapisują się do sprawy','warn'); return; }
    const r = await apiPost('/api/case/'+encodeURIComponent(c.id)+'/komentarze-pisma', { komentarze: __ED_KOMENTARZE });
    if(r && !cicho) toast('Komentarze zapisane do sprawy ('+r.liczba+') — plik '+r.plik,'ok');
  };

  window.edytorKomentarzeWczytaj = async function(){
    const c = edytorKomCase();
    if(!c){ __ED_KOMENTARZE = []; edytorKomentarzeRender(); return; }
    const r = await apiGet('/api/case/'+encodeURIComponent(c.id)+'/komentarze-pisma');
    __ED_KOMENTARZE = (r && Array.isArray(r.komentarze)) ? r.komentarze : [];
    edytorKomentarzeRender();
  };

  window.edytorWyslijDoPoprawy = async function(){
    const c = edytorKomCase();
    if(!c){ toast('Wybierz sprawę z dropdownu','warn'); return; }
    const otwarte = __ED_KOMENTARZE.filter(k => k.status === 'OTWARTY').length;
    if(!otwarte){ toast('Brak OTWARTYCH komentarzy do przekazania','warn'); return; }
    await edytorKomentarzeZapisz(true);
    const r = await apiPost('/api/inbox', {
      case_folder: c.folder,
      sygnatura: c.sygnatura,
      preset: 'pismo',
      parametry: {
        tryb: 'poprawki',
        pismo_tytul: getEdytorTytul(),
        komentarze_plik: 'komentarze_pisma.json',
        liczba_otwartych: otwarte,
        instrukcja: 'Uwzględnij komentarze operatora z pliku komentarze_pisma.json '
          + '(status=OTWARTY). Po każdej uwzględnionej poprawce ustaw status=UWZGLEDNIONY '
          + 'w tym pliku i zapisz poprawioną wersję pisma jako artefakt.',
      },
    });
    if(r){ toast('Zlecenie poprawek w skrzynce Danaco Most ('+otwarte+' komentarzy) — wykona Claude','ok'); }
  };

  // Po zmianie sprawy w edytorze wczytaj jej komentarze
  (function(){
    const _occ = window.edytorOnCaseChange;
    window.edytorOnCaseChange = function(){
      const r = _occ ? _occ.apply(this, arguments) : undefined;
      try { edytorKomentarzeWczytaj(); } catch(e){ window.__danacoUsterka && window.__danacoUsterka(e, 'hub-edytor.js:3480'); }
      return r;
    };
  })();

  // Styl wyróżnienia komentowanych fragmentów
  (function(){
    if(document.getElementById('ed-koment-styles')) return;
    const s = document.createElement('style');
    s.id = 'ed-koment-styles';
    s.textContent = '.ed-koment{background:#FFF3BF;border-bottom:2px solid var(--gold);cursor:help}';
    document.head.appendChild(s);
  })();

  function boot(){
    injectStyles();
    hookUstawienia();
    // Pierwsze załadowanie settings + counters
    setTimeout(async ()=>{
      await loadSettingsFromServer();
      await loadSzablonDomyslny();
      window.__odswiezCounters();
    }, 600);
    // Cyklicznie odświeżaj counters (gdy user dodaje notatki/zarządzenia)
    setInterval(()=>{ try { window.__odswiezCounters(); } catch(e){ window.__danacoUsterka && window.__danacoUsterka(e, 'hub-edytor.js:3504'); } }, 5000);
    console.debug('[DANACO Edytor+Ustawienia+Szablony+Analityka+CRS] gotowy');
  }
  if(document.readyState==='loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();

  // ─── MOST HARVEY ↔ DANACO STUDIO (capability) ──────────────────────────
  //    Publiczny, minimalny mostek dla bocznego czatu (hub-czat.js): odczyt
  //    bieżącej treści dokumentu oraz wstawianie/zastępowanie treści od modelu.
  //    Treść od modelu jest ESCAPE'owana (wstawiamy tekst, nie surowy HTML) —
  //    ochrona edytora przed wstrzyknięciem znaczników z niezaufanych akt.
  function _studioTekstNaHtml(tekst){
    const norm = String(tekst == null ? '' : tekst).replace(/\r\n?/g, '\n');
    const akapity = norm.split(/\n{2,}/);
    return akapity.map(function(blok){
      const bezpieczny = esc(blok).replace(/\n/g, '<br>');
      return '<p>' + (bezpieczny || '<br>') + '</p>';
    }).join('');
  }
  window.edytorStudioObecny = function(){
    const a = document.getElementById('ed-area');
    return !!(a && a.offsetParent !== null);
  };
  window.edytorStudioOdczyt = function(){
    const a = document.getElementById('ed-area');
    if(!a) return { ok:false, blad:'Danaco Studio nie jest otwarte.' };
    const clone = a.cloneNode(true);
    clone.querySelectorAll('.ed-page-spacer, .ed-margin-guide, .ed-page-num-overlay, .ed-page-break-marker').forEach(function(el){ el.remove(); });
    const tekst = (clone.innerText || clone.textContent || '').replace(/\n{3,}/g, '\n\n').trim();
    const tytEl = document.getElementById('ed-title');
    const caseEl = document.getElementById('ed-case');
    return { ok:true, tytul: ((tytEl && tytEl.value) || '').trim(),
             caseId: ((caseEl && caseEl.value) || ''), tekst: tekst, html: clone.innerHTML };
  };
  window.edytorStudioWstaw = function(tekst){
    const a = document.getElementById('ed-area');
    if(!a || a.offsetParent === null) return { ok:false, blad:'Danaco Studio nie jest otwarte.' };
    a.focus();
    try { document.execCommand('insertHTML', false, _studioTekstNaHtml(tekst)); }
    catch(e){ return { ok:false, blad:String(e) }; }
    __dirty = true;
    try { edytorAktualizujPodzialStron(); } catch(_){ window.__danacoUsterka && window.__danacoUsterka(_, 'hub-edytor.js:3545'); }
    return { ok:true };
  };
  window.edytorStudioZastap = function(tekst){
    const a = document.getElementById('ed-area');
    if(!a) return { ok:false, blad:'Danaco Studio nie jest otwarte.' };
    a.innerHTML = _studioTekstNaHtml(tekst);
    __dirty = true;
    try { edytorAktualizujPodzialStron(); } catch(_){ window.__danacoUsterka && window.__danacoUsterka(_, 'hub-edytor.js:3553'); }
    return { ok:true };
  };

  // ═══ STUDIO×HARVEY (PROD-STUDIO-1/2) ════════════════════════════════════
  //    1) MIGAWKI: lekki rejestr pełnej treści dokumentu (LIFO ≤ 20, w pamięci
  //       okna) — hub-czat.js woła migawkę PRZED każdym wykonaniem bloku
  //       [STUDIO-*]; „Cofnij" na karcie przywraca stan sprzed TEJ operacji.
  //    2) FRAGMENTY: trwałe znaczniki zakresu data-studio-frag="<uuid>".
  //       TECHNIKA: edytor to contenteditable (#ed-area), więc znacznik jest
  //       elementem DOM — <span data-studio-frag> dla zaznaczenia w obrębie
  //       akapitu, <div data-studio-frag> gdy zaznaczenie obejmuje elementy
  //       blokowe (extractContents dzieli akapity na granicach zaznaczenia;
  //       span z <p> w środku byłby nieprawidłowym HTML). Znacznik przeżywa
  //       edycję dokumentu wokół — bez kruchych rejestrów offsetów.
  //    3) MENU ZAZNACZENIA: pływający pasek akcji AI nad zaznaczeniem
  //       (Popraw / Przeredaguj / Rozwiń / Skróć / ton urzędowy / prawnie /
  //       własne polecenie) + „Cytuj w czacie". Polecenie fragmentu idzie
  //       AUTOMATYCZNIE do czatu (mostek __DANACO_HARVEY__.wyslijDoCzatu).
  //    Treść od modelu wchodzi do znacznika WYŁĄCZNIE jako tekst
  //    (esc + <br> / _studioTekstNaHtml) — nigdy surowy HTML modelu.
  const __edMigawki = [];        // [{id, ts, etykieta, tresc}] LIFO ≤ 20
  const __fragMigawki = {};      // uuid → [poprzednie innerHTML] LIFO ≤ 20
  const __fragAkcje = {};        // uuid → {akcja, polecenie} („Iteruj ponownie")
  const FRAG_LIMIT = 20;

  function _studioTekstNaHtmlInline(tekst){
    const norm = String(tekst == null ? '' : tekst).replace(/\r\n?/g, '\n')
      .replace(/^(?:[ \t]*\n)+/, '').replace(/(?:\n[ \t]*)+$/, '');
    return esc(norm).replace(/\n/g, '<br>');
  }

  window.edytorStudioMigawka = function(etykieta){
    const a = document.getElementById('ed-area');
    if(!a) return { ok:false, blad:'Danaco Studio nie jest otwarte.' };
    const id = 'mg' + Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
    __edMigawki.push({ id, ts: Date.now(), etykieta: String(etykieta || ''),
                       tresc: a.innerHTML });
    if(__edMigawki.length > FRAG_LIMIT)
      __edMigawki.splice(0, __edMigawki.length - FRAG_LIMIT);
    return { ok:true, id };
  };
  window.edytorStudioMigawkaJest = function(id){
    return __edMigawki.some(m => m.id === id);
  };
  window.edytorStudioPrzywroc = function(id){
    const a = document.getElementById('ed-area');
    if(!a) return { ok:false, blad:'Danaco Studio nie jest otwarte.' };
    let i = -1;
    for(let j = __edMigawki.length - 1; j >= 0; j--)
      if(__edMigawki[j].id === id){ i = j; break; }
    if(i < 0) return { ok:false,
      blad:'Migawka niedostępna (rejestr trzyma ostatnie ' + FRAG_LIMIT
        + ' operacji w tym oknie).' };
    a.innerHTML = __edMigawki[i].tresc;
    __dirty = true;
    try { edytorAktualizujPodzialStron(); } catch(_){ window.__danacoUsterka && window.__danacoUsterka(_, 'hub-edytor.js:3609'); }
    return { ok:true };
  };

  function _fragEl(uuid){
    const a = document.getElementById('ed-area');
    if(!a) return null;
    const bez = String(uuid == null ? '' : uuid);
    try {
      const sel = (window.CSS && CSS.escape)
        ? CSS.escape(bez) : bez.replace(/["\\\]]/g, '');
      return a.querySelector('[data-studio-frag="' + sel + '"]');
    } catch(_){ return null; }
  }
  window.edytorStudioZastapFragment = function(uuid, tekst){
    const a = document.getElementById('ed-area');
    if(!a || a.offsetParent === null)
      return { ok:false, blad:'Danaco Studio nie jest otwarte.' };
    const f = _fragEl(uuid);
    if(!f) return { ok:false, fragment_brak:true,
                    blad:'Fragment nie istnieje w dokumencie.' };
    const stos = __fragMigawki[uuid] = __fragMigawki[uuid] || [];
    stos.push(f.innerHTML);                    // migawka TEGO zakresu (LIFO)
    if(stos.length > FRAG_LIMIT) stos.splice(0, stos.length - FRAG_LIMIT);
    f.innerHTML = (f.tagName === 'SPAN')
      ? _studioTekstNaHtmlInline(tekst) : _studioTekstNaHtml(tekst);
    f.classList.add('ed-frag-harvey');         // oznaczenie do czasu akceptacji
    f.title = 'Edytowane przez Harveya — kliknij: Akceptuj / Cofnij / Iteruj';
    __dirty = true;
    try { edytorAktualizujPodzialStron(); } catch(_){ window.__danacoUsterka && window.__danacoUsterka(_, 'hub-edytor.js:3638'); }
    return { ok:true };
  };
  window.edytorStudioCofnijFragment = function(uuid){
    const f = _fragEl(uuid);
    if(!f) return { ok:false, blad:'Fragment nie istnieje w dokumencie.' };
    const stos = __fragMigawki[uuid];
    if(!stos || !stos.length) return { ok:false, blad:'Brak wcześniejszej wersji tego fragmentu.' };
    f.innerHTML = stos.pop();
    if(!stos.length){                          // wróciliśmy do treści sprzed Harveya
      f.classList.remove('ed-frag-harvey');
      f.removeAttribute('title');
    }
    __dirty = true;
    try { edytorAktualizujPodzialStron(); } catch(_){ window.__danacoUsterka && window.__danacoUsterka(_, 'hub-edytor.js:3652'); }
    return { ok:true };
  };
  window.edytorStudioAkceptujFragment = function(uuid){
    const f = _fragEl(uuid);
    if(!f) return { ok:false, blad:'Fragment nie istnieje w dokumencie.' };
    const rodzic = f.parentNode;
    while(f.firstChild) rodzic.insertBefore(f.firstChild, f);   // zdejmij znacznik
    rodzic.removeChild(f);
    delete __fragMigawki[uuid];
    delete __fragAkcje[uuid];
    __dirty = true;
    try { edytorAktualizujPodzialStron(); } catch(_){ window.__danacoUsterka && window.__danacoUsterka(_, 'hub-edytor.js:3664'); }
    return { ok:true };
  };

  // ─── style fragmentów i menu zaznaczenia (Platinum Premium) ─────────────
  (function(){
    if(document.getElementById('ed-frag-styles')) return;
    const s = document.createElement('style');
    s.id = 'ed-frag-styles';
    s.textContent = `
    [data-studio-frag].ed-frag-harvey{background:rgba(181,161,124,.14);
      outline:1px dashed var(--gold,#B5A17C);outline-offset:1px;
      border-radius:var(--dn-r-xs);cursor:pointer}
    @media print{[data-studio-frag].ed-frag-harvey{background:none;outline:none}}
    .ed-frag-menu{position:fixed;z-index:calc(var(--dn-warstwa-okno) + 5);display:none;flex-direction:column;
      gap:0;background:var(--card,#fff);border:1px solid var(--border,#E8E6E2);
      border-radius:var(--dn-r-md);box-shadow:0 14px 44px rgba(0,0,0,.20);padding:6px;
      max-width:min(480px,92vw)}
    .ed-frag-menu.otwarte{display:flex}
    .ed-frag-rzad{display:flex;flex-wrap:wrap;gap:3px}
    .ed-frag-menu button{display:inline-flex;align-items:center;gap:6px;
      border:none;background:none;cursor:pointer;border-radius:var(--dn-r-sm);
      padding:6px 9px;font:600 var(--dn-fs-sm) var(--ff,'Inter',sans-serif);
      color:var(--text-2,#4A4A56);transition: background-color .12s, border-color .12s, color .12s, box-shadow .12s, opacity .12s, transform .12s, filter .12s;white-space:nowrap}
    .ed-frag-menu button:hover{background:var(--gold-ghost,#F7F5F0);
      color:var(--gold-dark,#8A7A58)}
    .ed-frag-menu button svg{width:13px;height:13px;flex-shrink:0}
    .ed-frag-sep{width:1px;align-self:stretch;background:var(--border,#E8E6E2);
      margin:2px 3px}
    .ed-frag-wlasne{display:none;gap:6px;padding:6px 4px 2px;align-items:center}
    .ed-frag-wlasne.otwarte{display:flex}
    .ed-frag-wlasne input{flex:1;min-width:220px;border:1px solid var(--border,#E8E6E2);
      border-radius:var(--dn-r-sm);padding:6px 10px;font:400 var(--dn-fs-sm) var(--ff,'Inter',sans-serif);
      color:var(--text,#1A1A24);background:var(--card,#fff)}
    .ed-frag-wlasne input:focus{outline:none;border-color:var(--gold,#B5A17C)}
    .ed-frag-wlasne button.wyslij{border:1px solid var(--gold,#B5A17C);
      color:var(--gold-dark,#8A7A58)}
    .ed-frag-marker-menu{position:fixed;z-index:calc(var(--dn-warstwa-okno) + 5);display:none;
      flex-direction:column;background:var(--card,#fff);
      border:1px solid var(--border,#E8E6E2);border-radius:var(--dn-r-md);
      box-shadow:0 14px 44px rgba(0,0,0,.20);padding:6px;min-width:190px}
    .ed-frag-marker-menu.otwarte{display:flex}
    .ed-frag-marker-menu button{justify-content:flex-start}
    `;
    document.head.appendChild(s);
  })();

  // ─── menu podręczne zaznaczenia w #ed-area ──────────────────────────────
  function _fragSvg(tresc){
    return '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" '
      + 'stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" '
      + 'aria-hidden="true">' + tresc + '</svg>';
  }
  const FRAG_IKONY = {
    popraw: '<polyline points="20 6 9 17 4 12"/>',
    przered: '<polyline points="1 4 1 10 7 10"/><path d="M3.51 15a9 9 0 1 0 2.13-9.36L1 10"/>',
    rozwin: '<polyline points="15 3 21 3 21 9"/><polyline points="9 21 3 21 3 15"/><line x1="21" y1="3" x2="14" y2="10"/><line x1="3" y1="21" x2="10" y2="14"/>',
    skroc: '<polyline points="4 14 10 14 10 20"/><polyline points="20 10 14 10 14 4"/><line x1="14" y1="10" x2="21" y2="3"/><line x1="3" y1="21" x2="10" y2="14"/>',
    urzad: '<line x1="3" y1="21" x2="21" y2="21"/><line x1="5" y1="21" x2="5" y2="9"/><line x1="9.5" y1="21" x2="9.5" y2="9"/><line x1="14.5" y1="21" x2="14.5" y2="9"/><line x1="19" y1="21" x2="19" y2="9"/><path d="M3 9l9-6 9 6z"/>',
    prawo: '<line x1="12" y1="3" x2="12" y2="21"/><line x1="4" y1="21" x2="20" y2="21"/><path d="M5 6l-3 6h6l-3-6z"/><path d="M19 6l-3 6h6l-3-6z"/><line x1="5" y1="6" x2="19" y2="6"/>',
    wlasne: '<path d="M12 20h9"/><path d="M16.5 3.5a2.12 2.12 0 0 1 3 3L7 19l-4 1 1-4 12.5-12.5z"/>',
    cytat: '<path d="M10 11H6a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2h2a2 2 0 0 1 2 2v6a4 4 0 0 1-4 4"/><path d="M20 11h-4a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2h2a2 2 0 0 1 2 2v6a4 4 0 0 1-4 4"/>',
    akceptuj: '<polyline points="20 6 9 17 4 12"/>',
    cofnij: '<polyline points="9 14 4 9 9 4"/><path d="M20 20v-7a4 4 0 0 0-4-4H4"/>',
  };
  // [klucz ikony, etykieta akcji, polecenie dla modelu]
  const FRAG_AKCJE = [
    ['popraw',  'Popraw',
     'Popraw ten fragment: błędy językowe, interpunkcja, składnia — bez zmiany sensu i faktów.'],
    ['przered', 'Przeredaguj',
     'Przeredaguj ten fragment: jaśniej i płynniej, z zachowaniem sensu, faktów i stylu reszty pisma.'],
    ['rozwin',  'Rozwiń',
     'Rozwiń ten fragment: rozbuduj treść i argumentację, zachowaj styl reszty pisma.'],
    ['skroc',   'Skróć',
     'Skróć ten fragment do niezbędnej treści, bez utraty sensu i elementów wymaganych prawem.'],
    ['urzad',   'Zmień ton na urzędowy',
     'Zmień ton tego fragmentu na urzędowy — styl pisma procesowego / korespondencji urzędowej.'],
    ['prawo',   'Sprawdź pod kątem prawnym',
     'Sprawdź ten fragment pod kątem prawnym (podstawy prawne, terminologia, ryzyka) i zwróć wersję poprawioną.'],
  ];
  let __fragMenu = null, __fragWlasneRzad = null, __fragWlasneInput = null;
  let __fragZakres = null;      // zapamiętany Range zaznaczenia
  let __markerMenu = null, __markerUuid = null;

  function _fragUuid(){
    try { if(crypto && crypto.randomUUID) return crypto.randomUUID(); } catch(_){ window.__danacoUsterka && window.__danacoUsterka(_, 'hub-edytor.js:3749'); }
    return 'f' + Date.now().toString(36) + Math.random().toString(36).slice(2, 10);
  }
  function _fragUkryjMenu(){
    if(__fragMenu){ __fragMenu.classList.remove('otwarte'); }
    if(__fragWlasneRzad){ __fragWlasneRzad.classList.remove('otwarte'); }
    __fragZakres = null;
  }
  function _markerUkryj(){
    if(__markerMenu) __markerMenu.classList.remove('otwarte');
    __markerUuid = null;
  }
  function _fragPozycjonuj(elMenu, rect){
    elMenu.classList.add('otwarte');
    const mw = elMenu.offsetWidth || 320, mh = elMenu.offsetHeight || 40;
    let x = rect.left + rect.width / 2 - mw / 2;
    x = Math.max(8, Math.min(x, window.innerWidth - mw - 8));
    let y = rect.top - mh - 10;                 // NAD zaznaczeniem
    if(y < 8) y = Math.min(rect.bottom + 10, window.innerHeight - mh - 8);
    elMenu.style.left = x + 'px';
    elMenu.style.top = y + 'px';
  }
  function _fragTytulPisma(){
    const t = document.getElementById('ed-title');
    return ((t && t.value) || '').trim() || 'bez tytułu';
  }
  // otoczenie zapamiętanego zaznaczenia trwałym znacznikiem zakresu
  function _fragOtoczZakres(range){
    const uuid = _fragUuid();
    let tresc;
    try { tresc = range.extractContents(); }
    catch(e){ return null; }
    const maBloki = !!(tresc.querySelector
      && tresc.querySelector('p,div,h1,h2,h3,h4,h5,h6,ul,ol,li,table,blockquote,pre'));
    const znacznik = document.createElement(maBloki ? 'div' : 'span');
    znacznik.setAttribute('data-studio-frag', uuid);
    znacznik.appendChild(tresc);
    try { range.insertNode(znacznik); }
    catch(e){ return null; }
    return { uuid, el: znacznik };
  }
  function _fragWyslijPolecenie(uuid, akcja, polecenie, trescFragmentu){
    __fragAkcje[uuid] = { akcja, polecenie };
    const kaseta = ((document.getElementById('ed-case') || {}).value || '');
    const t = '[POLECENIE FRAGMENTU id=' + uuid + ' akcja=' + akcja + ']\n'
      + trescFragmentu + '\n[/POLECENIE FRAGMENTU]\n'
      + 'Polecenie: ' + polecenie + '\n'
      + 'Kontekst: pismo „' + _fragTytulPisma() + '”'
      + (kaseta ? ' · sprawa: ' + kaseta : '') + '.\n'
      + 'Zwróć wyłącznie nową wersję tego fragmentu w bloku '
      + '[STUDIO-FRAGMENT id=' + uuid + ']…[/STUDIO-FRAGMENT] '
      + '(w bloku sam tekst fragmentu, bez komentarzy); '
      + 'ewentualny komentarz umieść poza blokiem.';
    if(window.__DANACO_HARVEY__ && window.__DANACO_HARVEY__.wyslijDoCzatu)
      window.__DANACO_HARVEY__.wyslijDoCzatu(t);   // wyslij() + otwarcie panelu
    else toast('Czat Harveya nie jest dostępny w tym oknie', 'warn');
  }
  function _fragWykonajAkcje(akcja, polecenie){
    if(!__fragZakres){ _fragUkryjMenu(); return; }
    const owin = _fragOtoczZakres(__fragZakres);
    _fragUkryjMenu();
    try { window.getSelection().removeAllRanges(); } catch(_){ window.__danacoUsterka && window.__danacoUsterka(_, 'hub-edytor.js:3810'); }
    if(!owin){ toast('Nie udało się oznaczyć zakresu zaznaczenia', 'warn'); return; }
    const tekst = (owin.el.innerText || owin.el.textContent || '').trim();
    if(!tekst){
      try { window.edytorStudioAkceptujFragment(owin.uuid); } catch(_){ window.__danacoUsterka && window.__danacoUsterka(_, 'hub-edytor.js:3814'); }
      toast('Puste zaznaczenie — nic nie wysłano', 'warn');
      return;
    }
    __dirty = true;
    _fragWyslijPolecenie(owin.uuid, akcja, polecenie, tekst);
  }
  function _fragCytujWCzacie(){
    if(!__fragZakres){ _fragUkryjMenu(); return; }
    const tekst = __fragZakres.toString();
    _fragUkryjMenu();
    if(!tekst.trim()){ toast('Puste zaznaczenie', 'warn'); return; }
    if(window.__DANACO_HARVEY__ && window.__DANACO_HARVEY__.cytatDoPola)
      window.__DANACO_HARVEY__.cytatDoPola(
        '[cytat ze Studio „' + _fragTytulPisma() + '”]', tekst);
    else toast('Czat Harveya nie jest dostępny w tym oknie', 'warn');
  }
  function _fragZbudujMenu(){
    if(__fragMenu) return;
    __fragMenu = document.createElement('div');
    __fragMenu.className = 'ed-frag-menu';
    const rzad = document.createElement('div');
    rzad.className = 'ed-frag-rzad';
    const guzik = (ikona, etykieta, tytul, fn) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.title = tytul || etykieta;
      b.innerHTML = _fragSvg(FRAG_IKONY[ikona] || '');
      b.appendChild(document.createTextNode(etykieta));
      b.addEventListener('mousedown', ev => ev.preventDefault());  // nie gub zaznaczenia
      b.addEventListener('click', ev => { ev.stopPropagation(); fn(); });
      rzad.appendChild(b);
      return b;
    };
    FRAG_AKCJE.forEach(([ikona, etykieta, polecenie]) =>
      guzik(ikona, etykieta,
        etykieta + ' — Harvey podmieni TYLKO zaznaczony fragment',
        () => _fragWykonajAkcje(etykieta, polecenie)));
    const sep1 = document.createElement('span');
    sep1.className = 'ed-frag-sep';
    rzad.appendChild(sep1);
    guzik('wlasne', 'Własne polecenie…',
      'Własne polecenie dla Harveya dotyczące zaznaczonego fragmentu',
      () => {
        __fragWlasneRzad.classList.toggle('otwarte');
        if(__fragWlasneRzad.classList.contains('otwarte'))
          setTimeout(() => __fragWlasneInput.focus(), 0);
      });
    const sep2 = document.createElement('span');
    sep2.className = 'ed-frag-sep';
    rzad.appendChild(sep2);
    guzik('cytat', 'Cytuj w czacie',
      'Wstaw zaznaczenie jako cytat do pola wiadomości czatu (bez wysyłki)',
      _fragCytujWCzacie);
    __fragMenu.appendChild(rzad);
    // wiersz własnego polecenia
    __fragWlasneRzad = document.createElement('div');
    __fragWlasneRzad.className = 'ed-frag-wlasne';
    __fragWlasneInput = document.createElement('input');
    __fragWlasneInput.type = 'text';
    __fragWlasneInput.placeholder = 'Własne polecenie dla Harveya dot. zaznaczenia…';
    const bWyslij = document.createElement('button');
    bWyslij.type = 'button';
    bWyslij.className = 'wyslij';
    bWyslij.textContent = 'Wyślij';
    const wyslijWlasne = () => {
      const p = __fragWlasneInput.value.trim();
      if(!p) return;
      __fragWlasneInput.value = '';
      _fragWykonajAkcje('Własne polecenie', p);
    };
    bWyslij.addEventListener('click', ev => { ev.stopPropagation(); wyslijWlasne(); });
    __fragWlasneInput.addEventListener('keydown', ev => {
      if(ev.key === 'Enter'){ ev.preventDefault(); wyslijWlasne(); }
      ev.stopPropagation();                     // nie wyzwalaj skrótów edytora
    });
    __fragWlasneRzad.appendChild(__fragWlasneInput);
    __fragWlasneRzad.appendChild(bWyslij);
    __fragMenu.appendChild(__fragWlasneRzad);
    document.body.appendChild(__fragMenu);
  }
  // menu znacznika (klik w oznaczony fragment): Akceptuj / Cofnij / Iteruj
  function _markerZbuduj(){
    if(__markerMenu) return;
    __markerMenu = document.createElement('div');
    __markerMenu.className = 'ed-frag-marker-menu';
    const poz = (ikona, etykieta, tytul, fn) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.title = tytul;
      b.innerHTML = _fragSvg(FRAG_IKONY[ikona] || '');
      b.appendChild(document.createTextNode(etykieta));
      b.addEventListener('click', ev => {
        ev.stopPropagation();
        const uuid = __markerUuid;
        _markerUkryj();
        if(uuid) fn(uuid);
      });
      __markerMenu.appendChild(b);
    };
    poz('akceptuj', 'Akceptuj',
      'Zdejmij oznaczenie — treść zostaje, znacznik znika (koniec iteracji)',
      (uuid) => {
        const w = window.edytorStudioAkceptujFragment(uuid);
        if(!(w && w.ok)) toast((w && w.blad) || 'Nie udało się', 'warn');
      });
    poz('cofnij', 'Cofnij fragment',
      'Przywróć poprzednią treść TEGO zakresu (bez ruszania reszty dokumentu)',
      (uuid) => {
        const w = window.edytorStudioCofnijFragment(uuid);
        if(!(w && w.ok)) toast((w && w.blad) || 'Nie udało się', 'warn');
      });
    poz('przered', 'Iteruj ponownie',
      'Wyślij to samo polecenie jeszcze raz — na BIEŻĄCEJ treści fragmentu',
      (uuid) => {
        const f = _fragEl(uuid);
        if(!f){ toast('Fragment nie istnieje w dokumencie', 'warn'); return; }
        const tekst = (f.innerText || f.textContent || '').trim();
        const zap = __fragAkcje[uuid];
        if(zap){ _fragWyslijPolecenie(uuid, zap.akcja, zap.polecenie, tekst); return; }
        const p = prompt('Polecenie dla Harveya dotyczące tego fragmentu:');
        if(p && p.trim())
          _fragWyslijPolecenie(uuid, 'Własne polecenie', p.trim(), tekst);
      });
    document.body.appendChild(__markerMenu);
  }
  // pokazywanie menu zaznaczenia: mouseup/keyup w #ed-area
  function _fragObsluzZaznaczenie(){
    setTimeout(() => {
      const a = document.getElementById('ed-area');
      if(!a || a.offsetParent === null){ _fragUkryjMenu(); return; }
      const sel = window.getSelection();
      if(!sel || sel.isCollapsed || !sel.rangeCount){ _fragUkryjMenu(); return; }
      const range = sel.getRangeAt(0);
      if(!a.contains(range.commonAncestorContainer)){ _fragUkryjMenu(); return; }
      if(!sel.toString().trim()){ _fragUkryjMenu(); return; }
      const rect = range.getBoundingClientRect();
      if(!rect || (!rect.width && !rect.height)){ _fragUkryjMenu(); return; }
      _fragZbudujMenu();
      __fragZakres = range.cloneRange();
      __fragWlasneRzad.classList.remove('otwarte');
      _fragPozycjonuj(__fragMenu, rect);
    }, 0);
  }
  document.addEventListener('mouseup', (e) => {
    const a = document.getElementById('ed-area');
    if(__fragMenu && __fragMenu.contains(e.target)) return;   // klik w menu
    if(a && a.contains(e.target)) _fragObsluzZaznaczenie();
  });
  document.addEventListener('keyup', (e) => {
    // zaznaczanie klawiaturą (Shift+strzałki) w edytorze
    if(!e.shiftKey && ['ArrowLeft','ArrowRight','ArrowUp','ArrowDown','Home','End']
       .indexOf(e.key) < 0) return;
    const a = document.getElementById('ed-area');
    if(a && a.contains(document.activeElement || e.target)) _fragObsluzZaznaczenie();
  });
  document.addEventListener('mousedown', (e) => {
    if(__fragMenu && __fragMenu.classList.contains('otwarte')
       && !__fragMenu.contains(e.target)) _fragUkryjMenu();
    if(__markerMenu && __markerMenu.classList.contains('otwarte')
       && !__markerMenu.contains(e.target)) _markerUkryj();
  }, true);
  document.addEventListener('keydown', (e) => {
    if(e.key !== 'Escape') return;
    if(__fragMenu && __fragMenu.classList.contains('otwarte')){
      e.stopPropagation(); _fragUkryjMenu();
    }
    if(__markerMenu && __markerMenu.classList.contains('otwarte')){
      e.stopPropagation(); _markerUkryj();
    }
  }, true);
  window.addEventListener('scroll', () => { _fragUkryjMenu(); _markerUkryj(); }, true);
  // klik w oznaczony znacznik → menu Akceptuj / Cofnij / Iteruj
  document.addEventListener('click', (e) => {
    const a = document.getElementById('ed-area');
    if(!a || !a.contains(e.target)) return;
    const zn = e.target.closest
      ? e.target.closest('[data-studio-frag].ed-frag-harvey') : null;
    if(!zn || !a.contains(zn)) return;
    const sel = window.getSelection();
    if(sel && !sel.isCollapsed) return;         // trwa zaznaczanie — nie przeszkadzaj
    _markerZbuduj();
    __markerUuid = zn.getAttribute('data-studio-frag');
    _fragPozycjonuj(__markerMenu, zn.getBoundingClientRect());
  });

  // Eksport do innych modułów
  window.renderCRSConfig = renderCRSConfig;
  window.__CRS_AGENTS = CRS_AGENTS;
  window.__CRS_PROGI_LEX = PROGI_LEX_DEFAULT;

})();
