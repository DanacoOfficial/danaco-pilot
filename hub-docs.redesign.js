/* ═════════════════════════════════════════════════════════════
   DANACO HUB — Dokumenty kancelarii (globalne repozytorium)
   ─────────────────────────────────────────────────────────────
   Renderuje sekcję #akta jako globalne repo wszystkich dokumentów:
   - dokumenty z vault.cases[].dokumenty (przypisane do spraw)
   - uploady ze skanera (/api/skaner/uploads) — przypisane i nieprzypisane

   Funkcje:
   - Lewy nawigator: Wszystkie / Nieprzypisane / per-sprawa
   - Prawa lista: filtrowanie kategorii, wyszukiwarka pełnotekstowa
   - Akcje per-dokument: podgląd, pobierz, Claude prompt
     (streszczenie/analiza/OCR), przypisz do sprawy, usuń,
     edycja streszczenia z zapisem do vault/meta.
   - Upload przez drag&drop lub przycisk
   ═════════════════════════════════════════════════════════════ */
(function(){
  'use strict';

  const API = window.__DANACO_API_BASE__ || location.origin;
  const LIVE = window.__DANACO_API_MODE__;

  // ─── stan repo ───────────────────────────────────────────────
  const STATE = {
    docs: [],            // ujednolicona lista wszystkich dokumentów
    cases: [],           // mapowane sprawy (z vault)
    selectedScope: 'all',// 'all' | 'unassigned' | case-folder
    selectedCat: 'all',  // all | wlasne | przeciw | sad | zalaczniki | lex | inne | kluczowe
    search: '',
    expanded: new Set(), // ID dokumentów ze streszczeniem rozwiniętym
    picked: new Set(),   // ID dokumentów zaznaczonych checkboxem (multi-select dla bulk akcji)
    sortBy: 'data-desc', // data-desc | data-asc | nazwa-asc | nazwa-desc | rozmiar-desc | kat-asc
    quickFilters: new Set(), // chips: has-summary | no-ocr | recent | no-case
    previewDocId: null,  // ID dokumentu w inline PDF viewer (split-pane); null = zamknięte
  };

  // ─── helpers ─────────────────────────────────────────────────
  function esc(s){
    return String(s==null?'':s).replace(/[&<>"]/g, c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));
  }
  function toast(msg, kind){
    if(typeof window.toast === 'function'){ window.toast(msg, kind||'ok'); return; }
    console.debug('[DANACO docs]', kind||'info', msg);
  }
  // ─── streszczenie: markdown → tekst/HTML ────────────────────
  // Streszczenia generowane przez Claude przychodzą jako markdown
  // (**Plik:**, **Organ:**, listy). W skróconym wierszu pokazujemy
  // czysty tekst, w rozwiniętym — sformatowany HTML.
  function sumStripMd(s){
    return String(s||'')
      .replace(/^#{1,4}\s*/gm, '')
      .replace(/\*\*([^*]+)\*\*/g, '$1')
      .replace(/\*([^*]+)\*/g, '$1')
      .replace(/`([^`]+)`/g, '$1')
      .replace(/^\s*[-•]\s+/gm, '')
      .replace(/\s+/g, ' ')
      .trim();
  }
  function sumMdToHtml(s){
    let t = esc(String(s||'').trim());
    t = t
      .replace(/^#{1,4}\s*(.+)$/gm,
        '<div style="font:600 var(--dn-fs-sm) system-ui;color:var(--gold-dark,#8a6a33);text-transform:uppercase;letter-spacing:.8px;margin:10px 0 4px">$1</div>')
      // "**Etykieta:** wartość" → wyróżniona etykieta
      .replace(/\*\*([^*]+):\*\*/g, '<span style="font:600 var(--dn-fs-sm) system-ui;color:var(--gold-dark,#8a6a33)">$1:</span>')
      .replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>')
      .replace(/\*([^*\n]+)\*/g, '<em>$1</em>')
      .replace(/`([^`]+)`/g, '<code style="background:var(--gold-ghost,#f6efe0);padding:1px 5px;border-radius:var(--dn-r-xs);font:500 var(--dn-fs-sm) monospace">$1</code>')
      .replace(/^\s*[-•]\s+(.+)$/gm, '<div style="display:flex;gap:8px;margin:2px 0"><span style="color:var(--gold,#aa8748)">▸</span><span>$1</span></div>');
    // akapity
    return t.split(/\n{2,}/).map(b => {
      b = b.trim(); if(!b) return '';
      if(b.startsWith('<div')) return b;
      return '<div style="margin:5px 0">' + b.replace(/\n/g,'<br>') + '</div>';
    }).join('');
  }
  // Globalnie — używane też przez widoki w DanacoHub.html (lista dokumentów sprawy, viewer)
  window.danacoSumMdToHtml = sumMdToHtml;
  window.danacoSumStripMd = sumStripMd;
  async function apiGet(url){
    try{ const r = await fetch(API+url, {cache:'no-store'}); if(!r.ok) return null; return await r.json(); }
    catch(e){ console.warn('[docs] GET', url, e); return null; }
  }
  async function apiPost(url, body){
    try{
      const r = await fetch(API+url, {method:'POST', headers:{'Content-Type':'application/json'}, body: JSON.stringify(body||{})});
      if(!r.ok){ const t = await r.text().catch(()=>'?'); throw new Error('HTTP '+r.status+': '+t.slice(0,200)); }
      return await r.json();
    } catch(e){ console.warn('[docs] POST', url, e); throw e; }
  }
  async function apiDelete(url){
    try{ const r = await fetch(API+url, {method:'DELETE'}); if(!r.ok) throw new Error('HTTP '+r.status); return await r.json(); }
    catch(e){ console.warn('[docs] DELETE', url, e); throw e; }
  }

  // ─── zbieranie danych ────────────────────────────────────────
  async function loadAll(){
    const out = { docs: [], cases: [] };
    // (1) Vault: cases + ich dokumenty
    const vault = await apiGet('/vault.json');  // ODCHUDZONY (szybki) — bez ocr_text; treść OCR doczytywana w tle (_loadOcrTextLazy)
    if(vault && Array.isArray(vault.cases)){
      for(const vc of vault.cases){
        out.cases.push({
          id: vc.id || vc.folder,
          folder: vc.folder,
          sygnatura: vc.sygnatura || '',
          klient: vc.klient || '—',
          rodzaj: vc.rodzaj || '',
        });
        for(const vd of (vc.dokumenty || [])){
          const rel = (vd.sciezka_wzgledna||'').split('/').map(encodeURIComponent).join('/');
          out.docs.push({
            _src: 'vault',
            id: vd.id,
            // UID globalny — każda sprawa numeruje D-01, D-02... lokalnie.
            // Bez prefiksu sprawy STATE.docs.find(d => d.id === 'D-19') zwraca PIERWSZE D-19
            // z dowolnej sprawy, co powoduje crossover akcji (klik na streszczenie pokazywał inny doc).
            _uid: (vc.folder || '') + ':' + (vd.id || ''),
            uid: null,
            nazwa: vd.nazwa,
            ext: vd.ext,
            rozmiar_kb: vd.rozmiar_kb,
            data: vd.data_modyfikacji,
            cat: vd.cat || 'wlasne',
            kluczowy: !!vd.kluczowy,
            streszczenie: vd.streszczenie || '',
            uwaga: vd.uwaga || '',
            ocr_text: vd.ocr_text || '',
            ocr_len: vd.ocr_len || (vd.ocr_text ? vd.ocr_text.length : 0),
            ocr_method: vd.ocr_method || '',
            karty: vd.karty || '',
            org: vd.org || '',
            zrodlo: vd.zrodlo || '',
            url_view: '/pliki/' + encodeURIComponent(vc.folder) + '/' + rel,
            url_download: '/pliki/' + encodeURIComponent(vc.folder) + '/' + rel,
            url_claude: null,
            case_id: vc.id || vc.folder,
            case_folder: vc.folder,
            case_sygn: vc.sygnatura || '',
            case_klient: vc.klient || '',
            // BLOK #43: pola metadanych potrzebne do hierarchii powiązań + zachowania edycji
            linki: Array.isArray(vd.linki) ? vd.linki : [],
            status: vd.status || '',
            deadline: vd.deadline || '',
            karty_od: vd.karty_od ?? null,
            karty_do: vd.karty_do ?? null,
            uwaga_prywatna: vd.uwaga_prywatna || '',
          });
        }
      }
    }

    // (2) Skaner: uploady (przypisane i nieprzypisane)
    const skR = await apiGet('/api/skaner/uploads');
    const uploads = (skR && skR.uploads) || [];
    for(const u of uploads){
      const meta = u.metadane || {};
      const przypisany = !!u.przypisanie;
      out.docs.push({
        _src: 'skaner',
        id: u.id,
        // Skanerowe uploady mają UID 'U-...' globalnie unikalne — używamy go bezpośrednio
        _uid: 'sk:' + u.id,
        uid: u.id,
        nazwa: u.oryg_nazwa || meta.nazwa_robocza || u.id,
        ext: '.' + (u.oryg_nazwa || '').split('.').pop().toLowerCase(),
        rozmiar_kb: u.rozmiar_kb || Math.round((u.rozmiar_bajty||0)/1024),
        data: (u.data_uploadu || '').slice(0,10),
        cat: meta.kategoria || (przypisany ? 'wlasne' : 'nieprzypisany'),
        kluczowy: !!meta.kluczowy,
        streszczenie: meta.streszczenie || meta.opis || '',
        uwaga: '',
        ocr_text: u.ocr_text || '',
        ocr_len: u.ocr_text ? u.ocr_text.length : 0,
        ocr_method: u.ocr_method || '',
        karty: '',
        org: meta.organ || '',
        zrodlo: 'skaner',
        url_view: API + '/api/skaner/upload/' + encodeURIComponent(u.id) + '/file',
        url_download: API + '/api/skaner/upload/' + encodeURIComponent(u.id) + '/file',
        url_claude: '/api/skaner/upload/' + encodeURIComponent(u.id) + '/claude-prompt',
        case_id: przypisany ? (u.przypisanie.case_id || u.przypisanie.folder) : null,
        case_folder: przypisany ? u.przypisanie.folder : null,
        case_sygn: przypisany ? (u.przypisanie.sygnatura || '') : '',
        case_klient: przypisany ? (u.przypisanie.klient || '') : '',
        _przypisanie: u.przypisanie || null,
      });
    }
    // OCR sidecar (.ocr.txt) NIE jest osobnym dokumentem — to tylko zapis tekstu OCR pliku
    // macierzystego (pokazywany jako badge „OCR"). Wyklucz z listy we WSZYSTKICH widokach
    // (globalne #akta, per-sprawa mountForCase, zakładka Akta w widoku sprawy).
    out.docs = out.docs.filter(d => !String(d.nazwa || '').toLowerCase().endsWith('.ocr.txt'));
    return out;
  }

  // Czy dokument MA tekst OCR — działa też na odchudzonym vault (ocr_len) zanim doczyta się treść.
  function _hasOcr(d){ return !!(((d && d.ocr_text) || '').trim()) || (Number(d && d.ocr_len) > 0); }

  // Leniwy doczyt treści OCR (pełny vault 8+ MB) PO załadowaniu listy z odchudzonego vaulta.
  // Lista renderuje się natychmiast; treść OCR (wyszukiwarka pełnotekstowa, podgląd, prompty)
  // dochodzi w tle. Błąd doczytu NIE psuje listy.
  let _ocrLazyLoaded = false, _ocrLazyBusy = false;
  async function _loadOcrTextLazy(){
    if(_ocrLazyLoaded || _ocrLazyBusy) return;
    _ocrLazyBusy = true;
    try {
      const full = await apiGet('/api/vault-full');
      if(full && Array.isArray(full.cases)){
        const map = {};
        for(const vc of full.cases){
          for(const vd of (vc.dokumenty || [])){
            if(vd.ocr_text) map[(vc.folder || '') + ':' + (vd.id || '')] = { t: vd.ocr_text, m: vd.ocr_method, p: vd.ocr_pages };
          }
        }
        let merged = 0;
        for(const d of STATE.docs){ const hit = map[d._uid]; if(hit){ d.ocr_text = hit.t; if(hit.m) d.ocr_method = hit.m; if(hit.p) d.ocr_pages = hit.p; merged++; } }
        _ocrLazyLoaded = true;
        if(merged){ try { renderMain(); } catch(e){ window.__danacoUsterka && window.__danacoUsterka(e, 'hub-docs.redesign.js:217'); } }
      }
    } catch(e){ console.warn('[docs] lazy OCR', e); }
    finally { _ocrLazyBusy = false; }
  }

  // ─── filtrowanie / grupowanie ────────────────────────────────
  // Normalizacja kategorii: stare wartości 'protok'/'bieg' (z heurystyki indeksera, wyłączonej 2026-05-25)
  // mapowane do 'wlasne'. 7 kategorii kanonicznych: wlasne / przeciw / sad / zalaczniki / lex / inne / nieprzypisany.
  // Po ręcznej zmianie przez UI wartość zapisywana jest jako jedna z nich.
  function catNorm(c){
    const v = String(c||'').toLowerCase();
    if(v === 'protok' || v === 'bieg') return 'wlasne';
    if(['wlasne','przeciw','sad','zalaczniki','lex','inne','nieprzypisany'].includes(v)) return v;
    return 'wlasne';
  }

  function activeDocs(){
    let arr = STATE.docs;
    // Scope
    if(STATE.selectedScope === 'unassigned'){
      arr = arr.filter(d => d._src === 'skaner' && !d.case_folder);
    } else if(STATE.selectedScope !== 'all'){
      arr = arr.filter(d => d.case_folder === STATE.selectedScope);
    }
    // Kategoria
    if(STATE.selectedCat === 'kluczowe') arr = arr.filter(d => d.kluczowy);
    else if(STATE.selectedCat !== 'all') arr = arr.filter(d => catNorm(d.cat) === STATE.selectedCat);
    // Search (BLOK 4: rozszerzony o ocr_text — pełnotekstowe)
    const q = STATE.search.trim().toLowerCase();
    if(q){
      arr = arr.filter(d => (d.nazwa+' '+d.case_sygn+' '+d.case_klient+' '+(d.streszczenie||'')+' '+(d.uwaga||'')+' '+(d.uwaga_prywatna||'')+' '+(d.ocr_text||'')).toLowerCase().includes(q));
    }
    // Quick filters (BLOK 1) — chipy łączone AND-em
    if(STATE.quickFilters.size){
      const today = Date.now();
      const week = 7 * 86400000;
      arr = arr.filter(d => {
        if(STATE.quickFilters.has('has-summary') && !(d.streszczenie||'').trim()) return false;
        if(STATE.quickFilters.has('no-summary') && (d.streszczenie||'').trim()) return false;
        if(STATE.quickFilters.has('no-ocr') && (!_isOcrCapable(d) || _hasOcr(d))) return false;
        if(STATE.quickFilters.has('recent')){
          const t = d.data ? new Date(d.data).getTime() : 0;
          if(!t || (today - t) > week) return false;
        }
        if(STATE.quickFilters.has('no-case') && d.case_folder) return false;
        return true;
      });
    }
    // Sortowanie (BLOK 1)
    const [field, dir] = STATE.sortBy.split('-');
    const sign = dir === 'desc' ? -1 : 1;
    const keyFn = {
      data:    d => d.data || '',
      nazwa:   d => (d.nazwa||'').toLowerCase(),
      rozmiar: d => Number(d.rozmiar_kb) || 0,
      kat:     d => catNorm(d.cat),
    }[field] || (d => d.data || '');
    arr = arr.slice().sort((a,b) => {
      const A = keyFn(a), B = keyFn(b);
      if(A < B) return -1 * sign;
      if(A > B) return  1 * sign;
      return 0;
    });
    // BLOK #43: hierarchia załączników — pliki z `linki: [{typ:'zalacznik_do', id:X}]`
    // wstawiane są bezpośrednio pod parent X z wcięciem (`_indent: 1`).
    // Pozostałe wiersze (top-level) zachowują kolejność sortowania.
    function _normLink(l){ return typeof l === 'string' ? { id: l, typ: 'zwiazany' } : l; }
    const byId = new Map();
    arr.forEach(d => byId.set(d.id, d));
    const parentOf = new Map();    // childId -> parentId
    const childrenOf = new Map();  // parentId -> [childId, ...]
    arr.forEach(d => {
      const link = (d.linki || []).map(_normLink).find(l => l.typ === 'zalacznik_do' && byId.has(l.id));
      if(link){
        parentOf.set(d.id, link.id);
        const list = childrenOf.get(link.id) || [];
        list.push(d.id);
        childrenOf.set(link.id, list);
      }
    });
    // Buduj wynikową listę: top-levele w kolejności sortu, dla każdego dokleją dzieci
    const result = [];
    const placed = new Set();
    function _placeWithChildren(d, depth){
      if(placed.has(d.id)) return;
      placed.add(d.id);
      result.push(Object.assign({}, d, { _indent: depth }));
      const kids = (childrenOf.get(d.id) || []).map(id => byId.get(id)).filter(Boolean);
      for(const k of kids) _placeWithChildren(k, depth + 1);
    }
    arr.forEach(d => { if(!parentOf.has(d.id)) _placeWithChildren(d, 0); });
    // Sieroty (zalacznik_do wskazuje na dokument poza obecnym filtrem) — dopisz na końcu jako top-level
    arr.forEach(d => { if(!placed.has(d.id)) _placeWithChildren(d, 0); });
    return result;
  }
  function countByScope(){
    const all = STATE.docs.length;
    const unassigned = STATE.docs.filter(d => d._src === 'skaner' && !d.case_folder).length;
    const perCase = {};
    for(const d of STATE.docs){
      if(d.case_folder) perCase[d.case_folder] = (perCase[d.case_folder]||0) + 1;
    }
    return { all, unassigned, perCase };
  }

  // ─── render: lewy nawigator ──────────────────────────────────
  function renderNav(){
    const target = document.getElementById('docs-nav');
    if(!target) return;
    if(typeof renderNavRef === 'function'){ renderNavRef(target); return; }
    const cnt = countByScope();
    function row(scope, label, n, icon, klass){
      const active = STATE.selectedScope === scope;
      return `<button class="docs-nav-row ${active?'active':''} ${klass||''}" data-scope="${esc(scope)}">
        <span class="docs-nav-ic">${icon}</span>
        <span class="docs-nav-lbl">${esc(label)}</span>
        <span class="docs-nav-cnt">${n}</span>
      </button>`;
    }
    const caseRows = STATE.cases
      .filter(c => (cnt.perCase[c.folder]||0) > 0)
      .map(c => {
        const lbl = c.sygnatura && c.sygnatura.indexOf('uzupe') < 0 ? c.sygnatura : (c.klient || c.folder).slice(0,40);
        return row(c.folder, lbl, cnt.perCase[c.folder]||0, '', 'docs-nav-case');
      })
      .join('');
    target.innerHTML = `
      <div class="docs-nav-section">
        ${row('all', 'Wszystkie dokumenty', cnt.all, '')}
        ${row('unassigned', 'Nieprzypisane', cnt.unassigned, '')}
      </div>
      <div class="docs-nav-label">Sprawy (${STATE.cases.filter(c => (cnt.perCase[c.folder]||0)>0).length})</div>
      <div class="docs-nav-section docs-nav-cases">
        ${caseRows || '<div class="docs-nav-empty">Brak spraw z dokumentami</div>'}
      </div>
    `;
    target.querySelectorAll('.docs-nav-row').forEach(el => {
      el.addEventListener('click', () => {
        STATE.selectedScope = el.dataset.scope;
        renderNav(); renderMain();
      });
    });
    // BLOK 3: Drop-zone na sprawach w nawigatorze — drop dokumentu skanera = przypisanie
    target.querySelectorAll('.docs-nav-row.docs-nav-case').forEach(el => {
      el.addEventListener('dragover', ev => {
        if(ev.dataTransfer.types.includes('text/danaco-doc-id')){
          ev.preventDefault();
          ev.dataTransfer.dropEffect = 'move';
          el.classList.add('docs-nav-row-dragover');
        }
      });
      el.addEventListener('dragleave', () => el.classList.remove('docs-nav-row-dragover'));
      el.addEventListener('drop', async ev => {
        ev.preventDefault();
        el.classList.remove('docs-nav-row-dragover');
        const docId = ev.dataTransfer.getData('text/danaco-doc-id');
        const folder = el.dataset.scope;
        const d = STATE.docs.find(x => String(x._uid || x.id) === docId);
        const c = STATE.cases.find(x => x.folder === folder);
        if(!d || !c || d._src !== 'skaner'){ toast('Drop tylko dla dokumentów skanera', 'warn'); return; }
        try {
          await apiPost('/api/skaner/upload/' + encodeURIComponent(d.uid) + '/assign', { case_id: c.id || c.folder });
          toast(`Przypisano „${d.nazwa}" do sprawy`, 'ok');
          await refresh(true);
        } catch(e){ toast('Błąd przypisania: '+e.message, 'warn'); }
      });
    });
  }

  // ─── render: prawa lista ─────────────────────────────────────
  // STATE.targetMainId pozwala renderować do innego kontenera (per-case widok #docs-main-case).
  // Default 'docs-main' = globalna sekcja Dokumenty.
  function renderMain(){
    const targetId = STATE.targetMainId || 'docs-main';
    const target = document.getElementById(targetId);
    if(!target) return;
    if(targetId === 'docs-main' && typeof renderMainRef === 'function'){ renderMainRef(target); return; }
    const arr = activeDocs();

    // 7 kategorii ręcznych + filtr "wszystkie" + "kluczowe" (flaga bool, ortogonalna).
    // Stare wartości 'protok'/'bieg' (z wyłączonej heurystyki indeksera) → mapowane do 'wlasne' w catNorm.
    const cats = [
      ['all','Wszystkie'],['wlasne','Własne'],['przeciw','Strona przeciwna'],
      ['sad','Sąd'],['zalaczniki','Załączniki'],['lex','LEX'],['inne','Inne'],
      ['kluczowe','★ Kluczowe']
    ];
    const catRow = cats.map(([id,lbl]) => {
      const active = STATE.selectedCat === id;
      const n = id === 'all' ? activeDocsIgnoreCat().length
              : id === 'kluczowe' ? activeDocsIgnoreCat().filter(d => d.kluczowy).length
              : activeDocsIgnoreCat().filter(d => catNorm(d.cat) === id).length;
      return `<button class="docs-cat ${active?'active':''}" data-cat="${id}">${esc(lbl)}<span class="docs-cat-cnt">${n}</span></button>`;
    }).join('');

    // Header — kontekst wybranego scope
    const scopeLabel = scopeTitle();
    const isCaseScope = STATE.selectedScope !== 'all' && STATE.selectedScope !== 'unassigned';

    // Akcje per-scope (gdy aktywna sprawa — streszczenia zbiorcze + eksport ZIP)
    // Usunięte (#43): Spis akt (DOCX), Graf powiązań — graf nieużyteczny, spis duplikacja eksportu ZIP.
    const scopeActions = isCaseScope ? `
      <div class="docs-scope-acts">
        <button class="btn gold sm" id="__docs-batch-summary">Streszczenia całej sprawy</button>
        <button class="btn ghost sm" id="__docs-export-zip" data-tip="Pobierz wszystkie pliki + meta sprawy jako jedno ZIP-archiwum">Eksport akt .zip</button>
      </div>
    ` : '';

    // Pasek akcji zbiorczych — widoczny gdy ≥1 dokument zaznaczony
    const pickedVisibleIds = arr.map(d => String(d.id)).filter(id => STATE.picked.has(id));
    const allVisibleIds = arr.map(d => String(d.id));
    const allVisiblePicked = allVisibleIds.length > 0 && allVisibleIds.every(id => STATE.picked.has(id));
    const bulkBar = STATE.picked.size > 0 ? `
      <div class="docs-bulk-bar">
        <div class="docs-bulk-info">
          <span class="docs-bulk-count">✓ Zaznaczono: <strong>${STATE.picked.size}</strong></span>
          ${pickedVisibleIds.length < STATE.picked.size ? `<span class="docs-bulk-hint">(${STATE.picked.size - pickedVisibleIds.length} poza obecnym filtrem)</span>` : ''}
        </div>
        <div class="docs-bulk-acts">
          <button class="btn ghost sm" id="__docs-bulk-pick-all">${allVisiblePicked?'Odznacz widoczne':'Zaznacz wszystkie widoczne ('+allVisibleIds.length+')'}</button>
          <button class="btn ghost sm" id="__docs-bulk-clear">Wyczyść</button>
          <button class="btn ghost sm" id="__docs-bulk-cat">Kategoria (${STATE.picked.size})</button>
          <button class="btn ghost sm" id="__docs-bulk-assign">Przypisz do sprawy</button>
          <button class="btn ghost sm" id="__docs-bulk-ocr" data-tip="OCR Tesseract pol+eng dla wszystkich zaznaczonych dokumentów (sekwencyjnie). Każdy plik tworzy sidecar .ocr.txt + zapis ocr_text do vault.">Zbiorczy OCR (${STATE.picked.size})</button>
          <button class="btn ghost sm" id="__docs-bulk-export">Eksportuj listę</button>
          <button class="btn ghost sm docs-bulk-danger" id="__docs-bulk-del"><svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" style="vertical-align:-2px;margin-right:4px"><polyline points="3 6 5 6 21 6"/><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2"/></svg>Usuń (${STATE.picked.size})</button>
        </div>
      </div>` : '';

    // BLOK 1: pasek sortowania + chipy quick-filter
    const sortOpts = [
      ['data-desc',    'Data ↓ (najnowsze)'],
      ['data-asc',     'Data ↑ (najstarsze)'],
      ['nazwa-asc',    'Nazwa A→Z'],
      ['nazwa-desc',   'Nazwa Z→A'],
      ['rozmiar-desc', 'Rozmiar ↓'],
      ['kat-asc',      'Kategoria'],
    ];
    const quickChips = [
      ['has-summary', 'Ze streszczeniem'],
      ['no-summary',  '⊘ Bez streszczenia'],
      ['no-ocr',      'Bez OCR'],
      ['recent',      'Dodane <7 dni'],
      ['no-case',     '⚠ Bez sprawy'],
    ];
    const sortBar = `
      <div class="docs-sortbar">
        <div class="docs-sortbar-left">
          <label class="docs-sortbar-lbl">Sortuj:</label>
          <select id="__docs-sort" class="docs-sortbar-select">
            ${sortOpts.map(([v,lbl]) => `<option value="${v}" ${STATE.sortBy===v?'selected':''}>${esc(lbl)}</option>`).join('')}
          </select>
        </div>
        <div class="docs-sortbar-chips">
          ${quickChips.map(([id,lbl]) => `<button class="docs-chip ${STATE.quickFilters.has(id)?'active':''}" data-chip="${id}">${esc(lbl)}</button>`).join('')}
        </div>
      </div>
    `;

    // BLOK 1: inline PDF viewer (split-pane) gdy STATE.previewDocId
    // Lookup po _uid (composite case_folder:id) — fallback do id dla starszych elementów.
    const previewDoc = STATE.previewDocId ? STATE.docs.find(d => String(d._uid || d.id) === STATE.previewDocId) : null;
    const splitClass = previewDoc ? 'docs-split docs-split-active' : 'docs-split';
    // Dla obrazów używamy <img>, dla PDF/HTML/TXT — <iframe>
    const _pExt = String(previewDoc?.ext || '').toLowerCase();
    const _isImage = ['.jpg','.jpeg','.png','.gif','.webp'].includes(_pExt);
    const previewPane = previewDoc ? `
      <div class="docs-preview-pane">
        <div class="docs-preview-head">
          <div class="docs-preview-title">${esc(previewDoc.nazwa)}</div>
          <div class="docs-preview-acts">
            <a href="${esc(previewDoc.url_view)}" target="_blank" rel="noopener" class="btn ghost sm" title="Otwórz w nowej karcie">↗</a>
            <button class="btn ghost sm" id="__docs-preview-close" title="Zamknij podgląd">✕</button>
          </div>
        </div>
        ${_isImage
          ? `<div class="docs-preview-img-wrap"><img class="docs-preview-img" src="${esc(previewDoc.url_view)}" alt="Podgląd ${esc(previewDoc.nazwa)}"></div>`
          : `<iframe class="docs-preview-iframe" src="${esc(previewDoc.url_view)}" title="Podgląd ${esc(previewDoc.nazwa)}"></iframe>`
        }
      </div>` : '';

    target.innerHTML = `
      <div class="docs-main-head">
        <div class="docs-main-head-left">
          <div class="docs-main-title">${esc(scopeLabel)}</div>
          <div class="docs-main-sub">${arr.length} ${arr.length===1?'dokument':arr.length<5?'dokumenty':'dokumentów'}${STATE.search?' · filtr: „'+esc(STATE.search)+'"':''}${STATE.quickFilters.size?' · quick-filtry: '+STATE.quickFilters.size:''}</div>
        </div>
        ${scopeActions}
      </div>
      <div class="docs-cats">${catRow}</div>
      ${sortBar}
      ${bulkBar}
      <div class="${splitClass}">
        <div class="docs-list">${arr.map(renderDocRow).join('') || '<div class="docs-empty">Brak dokumentów spełniających kryteria.</div>'}</div>
        ${previewPane}
      </div>
    `;

    // Bind sortowanie + chipy quick-filter
    const sortSel = document.getElementById('__docs-sort');
    if(sortSel){
      sortSel.addEventListener('change', () => {
        STATE.sortBy = sortSel.value;
        renderMain();
      });
    }
    target.querySelectorAll('.docs-chip').forEach(el => {
      el.addEventListener('click', () => {
        const id = el.dataset.chip;
        // Wyłączny dla has-summary / no-summary
        if(id === 'has-summary' && STATE.quickFilters.has('no-summary')) STATE.quickFilters.delete('no-summary');
        if(id === 'no-summary' && STATE.quickFilters.has('has-summary')) STATE.quickFilters.delete('has-summary');
        if(STATE.quickFilters.has(id)) STATE.quickFilters.delete(id);
        else STATE.quickFilters.add(id);
        renderMain();
      });
    });
    // Bind zamknięcia inline PDF
    const closeBtn = document.getElementById('__docs-preview-close');
    if(closeBtn){
      closeBtn.addEventListener('click', () => { STATE.previewDocId = null; renderMain(); });
    }

    // Bind przycisk streszczeń zbiorczych
    const batchBtn = document.getElementById('__docs-batch-summary');
    if(batchBtn){
      batchBtn.addEventListener('click', () => openBatchSummaryDialog(STATE.selectedScope));
    }
    // BLOK 5: eksport akt ZIP (jedyny zostawiony — Spis akt / Graf powiązań usunięte #43)
    const zipBtn = document.getElementById('__docs-export-zip');
    if(zipBtn) zipBtn.addEventListener('click', () => exportZipSprawy(STATE.selectedScope));

    // ─── Multi-select: checkboxy + bulk-toolbar ──────────────────────
    target.querySelectorAll('.docs-row-pick-cb').forEach(cb => {
      cb.addEventListener('click', ev => { ev.stopPropagation(); });
      cb.addEventListener('change', ev => {
        const id = String(ev.target.dataset.pickId || '');
        if(!id) return;
        if(ev.target.checked) STATE.picked.add(id);
        else STATE.picked.delete(id);
        renderMain();  // re-render dla aktualizacji paska bulk
      });
    });
    const bulkPickAll = document.getElementById('__docs-bulk-pick-all');
    if(bulkPickAll){
      bulkPickAll.addEventListener('click', () => {
        const visIds = activeDocs().map(d => String(d.id));
        const allVisIn = visIds.length > 0 && visIds.every(id => STATE.picked.has(id));
        if(allVisIn) visIds.forEach(id => STATE.picked.delete(id));
        else visIds.forEach(id => STATE.picked.add(id));
        renderMain();
      });
    }
    const bulkClear = document.getElementById('__docs-bulk-clear');
    if(bulkClear) bulkClear.addEventListener('click', () => { STATE.picked.clear(); renderMain(); });
    const bulkCat = document.getElementById('__docs-bulk-cat');
    if(bulkCat) bulkCat.addEventListener('click', () => openBulkCategoryMenu());
    const bulkAssign = document.getElementById('__docs-bulk-assign');
    if(bulkAssign) bulkAssign.addEventListener('click', () => openBulkAssignDialog());
    const bulkExport = document.getElementById('__docs-bulk-export');
    if(bulkExport) bulkExport.addEventListener('click', () => bulkExportList());
    const bulkOcr = document.getElementById('__docs-bulk-ocr');
    if(bulkOcr) bulkOcr.addEventListener('click', () => bulkOcrDocs());
    const bulkDel = document.getElementById('__docs-bulk-del');
    if(bulkDel) bulkDel.addEventListener('click', () => bulkDeleteDocs());

    // Bind kategorie
    target.querySelectorAll('.docs-cat').forEach(el => {
      el.addEventListener('click', () => {
        STATE.selectedCat = el.dataset.cat;
        renderMain();
      });
    });
    // Bind akcje dokumentów (delegacja przez data-action)
    target.querySelectorAll('[data-action]').forEach(el => {
      el.addEventListener('click', ev => {
        ev.stopPropagation();
        const action = el.dataset.action;
        const docId = el.closest('.docs-row')?.dataset?.docId;
        // _uid (case_folder:id) ma priorytet nad id — chroni przed kolizją D-XX między sprawami
        const doc = STATE.docs.find(d => String(d._uid || d.id) === String(docId));
        if(!doc) return;
        handleAction(action, doc);
      });
    });
    // Toggle streszczenia
    target.querySelectorAll('.docs-row-summary-toggle').forEach(el => {
      el.addEventListener('click', () => {
        const id = el.closest('.docs-row')?.dataset?.docId;
        if(!id) return;
        if(STATE.expanded.has(id)) STATE.expanded.delete(id); else STATE.expanded.add(id);
        renderMain();
      });
    });
    // BLOK 3 (#43): Drag&drop wiersz → wiersz = utwórz powiązanie (załącznik / odpowiedź / itp.)
    //   ─ dragstart: zapisz UID źródłowy
    //   ─ dragover/drop na innym wierszu → otwórz popup wyboru typu
    //   ─ dragover/drop na sprawie w nawigatorze (skaner-only) → przypisanie (kod w renderNav)
    target.querySelectorAll('.docs-row[draggable="true"]').forEach(el => {
      el.addEventListener('dragstart', ev => {
        const id = el.dataset.docId;
        ev.dataTransfer.setData('text/danaco-doc-id', id);
        ev.dataTransfer.effectAllowed = 'linkMove';
        el.classList.add('docs-row-dragging');
      });
      el.addEventListener('dragend', () => {
        el.classList.remove('docs-row-dragging');
        target.querySelectorAll('.docs-row-droptarget').forEach(x => x.classList.remove('docs-row-droptarget'));
      });
      // Drop target — gdy upuszczamy nad innym wierszem
      el.addEventListener('dragover', ev => {
        if(!ev.dataTransfer.types.includes('text/danaco-doc-id')) return;
        ev.preventDefault();
        ev.dataTransfer.dropEffect = 'link';
        // Nie podświetlaj samego siebie
        if(!el.classList.contains('docs-row-dragging')){
          el.classList.add('docs-row-droptarget');
        }
      });
      el.addEventListener('dragleave', () => el.classList.remove('docs-row-droptarget'));
      el.addEventListener('drop', async ev => {
        ev.preventDefault();
        el.classList.remove('docs-row-droptarget');
        const sourceUid = ev.dataTransfer.getData('text/danaco-doc-id');
        const targetUid = el.dataset.docId;
        if(!sourceUid || !targetUid || sourceUid === targetUid) return;
        const source = STATE.docs.find(x => String(x._uid || x.id) === sourceUid);
        const targetDoc = STATE.docs.find(x => String(x._uid || x.id) === targetUid);
        if(!source || !targetDoc){ toast('Nie znaleziono dokumentu', 'warn'); return; }
        // Ostrzeżenie: powiązania mają sens tylko w obrębie jednej sprawy
        if(source.case_folder && targetDoc.case_folder && source.case_folder !== targetDoc.case_folder){
          if(!confirm('Dokumenty są z różnych spraw. Czy na pewno utworzyć powiązanie?')) return;
        }
        openLinkTypeMenu(source, targetDoc, ev.clientX, ev.clientY);
      });
    });
  }

  // ─── BLOK #43: Menu wyboru typu powiązania po drag&drop dokument→dokument ───
  function openLinkTypeMenu(source, targetDoc, x, y){
    document.querySelectorAll('.docs-link-menu').forEach(m => m.remove());
    // Pozycjonuj menu w bezpiecznym obszarze viewportu
    const W = 320, H = 280;
    const left = Math.max(8, Math.min(window.innerWidth - W - 8, x));
    const top  = Math.max(8, Math.min(window.innerHeight - H - 8, y));
    const m = document.createElement('div');
    m.className = 'docs-link-menu';
    m.style.cssText = `position:fixed;top:${top}px;left:${left}px;z-index:calc(var(--dn-warstwa-dymek) + 2);background:var(--card);border:1px solid var(--gold);border-radius:var(--dn-r-md);box-shadow:0 12px 36px rgba(0,0,0,0.20);padding:10px;min-width:300px;font:400 var(--dn-fs-base) Inter,system-ui`;
    const opts = [
      { typ: 'zalacznik_do', ic: '', lbl: 'Załącznik do',
        desc: 'Plik zostanie wcięty pod dokumentem nadrzędnym' },
      { typ: 'odpowiedz_na', ic: '↩', lbl: 'Odpowiedź na',
        desc: 'Strzałka między dokumentami; auto-status „Odpowiedź wysłana"' },
      { typ: 'cytuje',       ic: '"',  lbl: 'Cytuje',
        desc: 'Powołanie się w tekście' },
      { typ: 'zwiazany',     ic: '', lbl: 'Powiązany',
        desc: 'Powiązanie bez konkretnego typu' },
    ];
    m.innerHTML = `
      <div style="padding:6px 10px 10px;border-bottom:1px solid var(--border-subtle);margin-bottom:8px">
        <div style="font:600 var(--dn-fs-xs) Inter,system-ui;color:var(--gold-dark);text-transform:uppercase;letter-spacing:0.08em;margin-bottom:4px">Typ powiązania</div>
        <div style="font:400 var(--dn-fs-sm) Inter,system-ui;color:var(--text-2);line-height:1.4">
          <strong>${esc(source.nazwa.slice(0,50))}</strong><br>
          <span style="color:var(--text-3)">→</span> <strong>${esc(targetDoc.nazwa.slice(0,50))}</strong>
        </div>
      </div>
      ${opts.map(o => `
        <button class="docs-link-menu-btn" data-typ="${esc(o.typ)}" style="width:100%;text-align:left;padding:8px 10px;background:transparent;border:1px solid transparent;border-radius:var(--dn-r-xs);cursor:pointer;font:400 var(--dn-fs-base) Inter,system-ui;color:var(--text);display:flex;gap:10px;align-items:flex-start;margin-bottom:2px">
          <span style="font-size:var(--dn-fs-lg);line-height:1;width:24px;text-align:center;flex-shrink:0">${o.ic}</span>
          <span style="flex:1">
            <span style="font:500 var(--dn-fs-base) Inter,system-ui">${esc(o.lbl)}</span>
            <span style="display:block;font:400 var(--dn-fs-xs) Inter,system-ui;color:var(--text-3);margin-top:2px">${esc(o.desc)}</span>
          </span>
        </button>
      `).join('')}
      <div style="margin-top:8px;padding-top:8px;border-top:1px solid var(--border-subtle);display:flex;justify-content:flex-end">
        <button class="btn ghost sm" data-typ="cancel">Anuluj</button>
      </div>
    `;
    document.body.appendChild(m);
    // Hover effect
    m.querySelectorAll('.docs-link-menu-btn').forEach(b => {
      b.onmouseover = () => { b.style.background = 'var(--gold-ghost)'; b.style.borderColor = 'var(--gold)'; };
      b.onmouseout  = () => { b.style.background = 'transparent';      b.style.borderColor = 'transparent'; };
    });
    // Klik typu
    m.querySelectorAll('[data-typ]').forEach(b => {
      b.addEventListener('click', async () => {
        const typ = b.dataset.typ;
        m.remove();
        if(typ === 'cancel') return;
        await addLinkBetweenDocs(source, targetDoc, typ);
      });
    });
    // Klik poza zamyka
    setTimeout(() => {
      function close(e){
        if(!m.contains(e.target)){ m.remove(); document.removeEventListener('click', close); }
      }
      document.addEventListener('click', close);
    }, 0);
  }

  // Zapis nowego powiązania source.linki[] += {id: targetDoc.id, typ}
  // Używa saveDocLinki — patcha TYLKO pole linki (i opcjonalnie status), nie nadpisuje innych metadanych.
  async function addLinkBetweenDocs(source, targetDoc, typ){
    if(source._src === 'skaner'){
      toast('Najpierw przypisz dokument do sprawy (przeciągnij na sprawę w lewym panelu), potem twórz powiązania', 'warn');
      return;
    }
    if(!source.case_folder){
      toast('Dokument źródłowy nie jest przypisany do sprawy', 'warn');
      return;
    }
    function _normLink(l){ return typeof l === 'string' ? { id: l, typ: 'zwiazany' } : l; }
    // Pobierz aktualne linki z VAULT (a nie z STATE.docs) — bo STATE.docs mógł nie mieć
    // wszystkich pól sprzed naszej naprawy. To gwarantuje że nie wyrzucimy starych powiązań.
    let current = [];
    let needSetStatus = false;
    try {
      const v = await apiGet('/api/case/' + encodeURIComponent(source.case_id));
      if(v && Array.isArray(v.dokumenty)){
        const dvault = v.dokumenty.find(x => x.id === source.id);
        if(dvault){
          current = (dvault.linki || []).map(_normLink);
          // Auto-status: dla odpowiedzi nadaj 'odpowiedz_wyslana' tylko gdy obecny status pusty
          if(typ === 'odpowiedz_na' && !(dvault.status||'').trim()) needSetStatus = true;
        }
      }
    } catch(e){ console.warn('[link] fetch current linki failed:', e); }

    // Usuń istniejące powiązanie do tego targetu (replace) i dodaj nowe
    const filtered = current.filter(l => l.id !== targetDoc.id);
    filtered.push({ id: targetDoc.id, typ });

    try {
      await saveDocLinki(source, filtered, needSetStatus ? 'odpowiedz_wyslana' : null);
      const labels = { zalacznik_do:'załącznik do', odpowiedz_na:'odpowiedź na', cytuje:'cytuje', zwiazany:'powiązany z' };
      toast(`✓ „${source.nazwa.slice(0,30)}" → ${labels[typ]||typ} → „${targetDoc.nazwa.slice(0,30)}"`, 'ok');
      await refresh(false);
    } catch(e){
      toast('Błąd zapisu powiązania: '+e.message, 'warn');
    }
  }

  // Dedykowana funkcja zapisu samych linki (ew. + auto-status) — bez nadpisywania innych pól.
  // Robi GET pełnej sprawy, podmienia tylko docelowe pola w dokumencie, POST z całym dokumenty[].
  async function saveDocLinki(d, linki, newStatus){
    if(d._src === 'skaner') throw new Error('Powiązania niedostępne dla skaner uploads');
    if(!d.case_id) throw new Error('Brak case_id w dokumencie');
    const v = await apiGet('/api/case/' + encodeURIComponent(d.case_id));
    if(!v || !Array.isArray(v.dokumenty)) throw new Error('Sprawa nie znaleziona');
    const idx = v.dokumenty.findIndex(x => x.id === d.id);
    if(idx < 0) throw new Error('Dokument '+d.id+' nie znaleziony w sprawie');
    v.dokumenty[idx].linki = linki;
    if(newStatus) v.dokumenty[idx].status = newStatus;
    await apiPost('/api/case/' + encodeURIComponent(d.case_id), { dokumenty: v.dokumenty });
  }

  function activeDocsIgnoreCat(){
    // Lista po filtrze scope+search+quick-filters ale ignorując KATEGORIĘ — do liczników filtrów kategorii.
    // Liczniki muszą uwzględniać aktualne quick-filtry, inaczej suma w kategoriach nie zgadza się z licznikiem głównym.
    let arr = STATE.docs;
    if(STATE.selectedScope === 'unassigned') arr = arr.filter(d => d._src === 'skaner' && !d.case_folder);
    else if(STATE.selectedScope !== 'all') arr = arr.filter(d => d.case_folder === STATE.selectedScope);
    const q = STATE.search.trim().toLowerCase();
    if(q) arr = arr.filter(d => (d.nazwa+' '+d.case_sygn+' '+d.case_klient+' '+(d.streszczenie||'')+' '+(d.uwaga||'')+' '+(d.uwaga_prywatna||'')+' '+(d.ocr_text||'')).toLowerCase().includes(q));
    // Quick filters (synchronicznie z activeDocs)
    if(STATE.quickFilters && STATE.quickFilters.size){
      const today = Date.now();
      const week = 7 * 86400000;
      arr = arr.filter(d => {
        if(STATE.quickFilters.has('has-summary') && !(d.streszczenie||'').trim()) return false;
        if(STATE.quickFilters.has('no-summary') && (d.streszczenie||'').trim()) return false;
        if(STATE.quickFilters.has('no-ocr') && (!_isOcrCapable(d) || _hasOcr(d))) return false;
        if(STATE.quickFilters.has('recent')){
          const t = d.data ? new Date(d.data).getTime() : 0;
          if(!t || (today - t) > week) return false;
        }
        if(STATE.quickFilters.has('no-case') && d.case_folder) return false;
        return true;
      });
    }
    return arr;
  }

  function scopeTitle(){
    if(STATE.selectedScope === 'all') return 'Wszystkie dokumenty kancelarii';
    if(STATE.selectedScope === 'unassigned') return 'Dokumenty nieprzypisane';
    const c = STATE.cases.find(x => x.folder === STATE.selectedScope);
    if(c) return (c.sygnatura && c.sygnatura.indexOf('uzupe')<0 ? c.sygnatura + ' · ' : '') + (c.klient || c.folder);
    return STATE.selectedScope;
  }

  function renderDocRow(d){
    const _uid = String(d._uid || d.id);
    const expanded = STATE.expanded.has(_uid);
    const catN = catNorm(d.cat);  // wlasne/przeciw/sad/zalaczniki/lex/inne/nieprzypisany
    const catLabels = { wlasne:'Własne', przeciw:'Przeciwna', sad:'Sąd', zalaczniki:'Załącznik', lex:'LEX', inne:'Inne', nieprzypisany:'Nieprzypisany' };
    const catColors = { wlasne:'#4A7A60', przeciw:'#A04040', sad:'#4A7090', zalaczniki:'#8A6820', lex:'#6A4090', inne:'#6A6A76', nieprzypisany:'#9A9AA2' };
    const catLbl = catLabels[catN] || 'Własne';
    const catCol = catColors[catN] || 'var(--text-3)';
    const _svg = (p) => '<svg viewBox="0 0 24 24" width="11" height="11" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" style="vertical-align:-2px;margin-right:3px">' + p + '</svg>';
    const _icScan = '<polyline points="6 18 6 22 18 22 18 18"/><path d="M19 8h-1a2 2 0 0 0-2 2v3H8v-3a2 2 0 0 0-2-2H5a2 2 0 0 0-2 2v5a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-5a2 2 0 0 0-2-2z"/><polyline points="6 8 6 2 18 2 18 8"/>';
    const _icFolder = '<path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V7z"/>';
    const srcBadge = d._src === 'skaner'
      ? '<span class="docs-row-srcbadge" style="background:rgba(74,112,144,0.10);color:var(--steel)" title="Dokument w repozytorium skanera">' + _svg(_icScan) + 'SKANER</span>'
      : '<span class="docs-row-srcbadge" style="background:rgba(74,122,96,0.10);color:var(--green)" title="Dokument w aktach sprawy (na dysku)">' + _svg(_icFolder) + 'AKTA</span>';
    const klBadge = d.kluczowy ? '<span class="docs-row-kl" title="Dokument kluczowy">★</span>' : '';
    const ocrBadge = _hasOcr(d) ? '<span class="docs-row-ocr" title="Dokument ma osadzony tekst OCR — wyszukiwarka indeksuje treść">' + _svg('<polyline points="20 6 9 17 4 12"/>') + 'OCR</span>' : '';
    const caseLine = d.case_folder
      ? `<span class="docs-row-case">${_svg(_icFolder)}${esc(d.case_sygn || d.case_klient || d.case_folder)}</span>`
      : `<span class="docs-row-case docs-row-case-empty">⚠ Nieprzypisany</span>`;

    // Badge powiązanych terminów — dwukierunkowość termin↔dokument.
    // Korzysta z window.__terminyDlaDokumentu (hub-nav.js). Klik = przejście do Terminarza.
    let termBadge = '';
    try {
      if(typeof window.__terminyDlaDokumentu === 'function' && d.case_folder){
        const terms = window.__terminyDlaDokumentu(d.case_folder, d.id);
        if(terms.length){
          const tt = terms.slice(0,5).map(t => t.date+' — '+t.nazwa).join('\n');
          const more = terms.length>5 ? '\n+ '+(terms.length-5)+' kolejnych' : '';
          const lbl = terms.length===1 ? 'termin' : (terms.length<5 ? 'terminy' : 'terminów');
          termBadge = '<span class="docs-row-term-badge" title="'+esc(tt+more)+'\n\nKliknij — Terminarz" onclick="event.stopPropagation();goTab&&goTab(\'terminy\')">'+terms.length+' '+lbl+'</span>';
        }
      }
    } catch(e){ window.__danacoUsterka && window.__danacoUsterka(e, 'hub-docs.redesign.js:844'); }

    // BLOK 2: badge'y status / deadline / pinpoint (karty)
    const statusLabels = {
      do_przeczytania:  ['','Do przeczytania','#4A7090'],
      przeczytany:      ['','Przeczytany','#6A6A76'],
      w_analizie:       ['','W analizie','#8A6820'],
      odpowiedz_wyslana:['✓','Odpowiedź wysłana','#4A7A60'],
      zarchiwizowany:   ['','Zarchiwizowany','#9A9AA2'],
    };
    const stInfo = statusLabels[d.status] || null;
    const statusBadge = stInfo
      ? `<span class="docs-row-status" style="background:${stInfo[2]}1A;color:${stInfo[2]}" title="Status: ${stInfo[1]}">${stInfo[0]} ${esc(stInfo[1])}</span>`
      : '';
    let deadlineBadge = '';
    if(d.deadline && /^\d{4}-\d{2}-\d{2}$/.test(d.deadline)){
      const dni = Math.ceil((window.__locD(d.deadline) - new Date()) / 86400000);
      const cls = dni < 0 ? 'past' : dni <= 3 ? 'crit' : dni <= 14 ? 'warn' : 'norm';
      const lbl = dni < 0 ? `przeterminowany +${Math.abs(dni)} dni` : dni === 0 ? 'DZIŚ' : dni === 1 ? 'JUTRO' : `za ${dni} dni`;
      deadlineBadge = `<span class="docs-row-deadline docs-row-deadline-${cls}" title="Deadline: ${esc(d.deadline)}">${esc(lbl)}</span>`;
    }
    const pinpoint = (d.karty_od || d.karty_do)
      ? `<span class="docs-row-pinpoint" title="Pinpoint kart akt sądowych">k. ${esc(String(d.karty_od||'?'))}${d.karty_do && d.karty_do !== d.karty_od ? '-' + esc(String(d.karty_do)) : ''}</span>`
      : '';
    const uwagaPrywatna = (d.uwaga_prywatna||'').trim()
      ? `<div class="docs-row-uwaga" title="Notatka prywatna">${esc(d.uwaga_prywatna.slice(0,140))}${d.uwaga_prywatna.length > 140 ? '…' : ''}</div>`
      : '';

    const canAssign = d._src === 'skaner';      // assign dotyczy tylko uploadów ze skanera
    // OCR działa dla obu źródeł, ale tylko dla typów obsługiwanych przez pdfplumber/Tesseract.
    // Dla docs które już mają OCR — przycisk pokazuje się jako „ponownie OCR" (re-run).
    const ocrCandidate = (function(){
      const e = String(d.ext||'').toLowerCase();
      return e === '.pdf' || e === '.jpg' || e === '.jpeg' || e === '.png' || e === '.tif' || e === '.tiff';
    })();
    const canOcr = ocrCandidate;
    const hasOcr = _hasOcr(d);
    const ocrTitle = hasOcr
      ? `Ponów OCR (obecny: ${esc((d.ocr_method||'?').toString().slice(0,40))}, ${(d.ocr_text||'').length} zn.)`
      : 'Uruchom OCR (pdfplumber / Tesseract pol+eng) — zapisze ocr_text w vault + sidecar .ocr.txt obok pliku';
    const deleteTitle = d._src === 'skaner'
      ? 'Usuń z repozytorium skanera (nieodwracalne)'
      : 'Usuń dokument ze sprawy (plik przeniesiony do _backups)';

    const actions = [
      `<button class="docs-act" data-action="preview" title="Podgląd w nowej karcie">${ricon('eye')}</button>`,
      `<button class="docs-act" data-action="download" title="Pobierz oryginał">${ricon('download')}</button>`,
      `<button class="docs-act" data-action="cat-menu" title="Zmień kategorię (Własne / Strona przeciwna / Sąd) i flagę ★ Kluczowy">${ricon('tag')}</button>`,
      `<button class="docs-act docs-act-ai" data-action="claude-menu" title="Streszczenie / analiza / OCR — prompt do silnika AI">${ricon('sparkles')}</button>`,
      canAssign ? `<button class="docs-act" data-action="assign" title="Przypisz do sprawy">${ricon('link')}</button>` : '',
      canOcr ? `<button class="docs-act docs-act-ocr ${hasOcr?'docs-act-done':''}" data-action="ocr" title="${ocrTitle}"><span class="docs-act-ocr-lbl">OCR</span></button>` : '',
      `<button class="docs-act docs-act-danger" data-action="delete" title="${deleteTitle}">${ricon('trash')}</button>`,
    ].join('');

    const sumPlain = sumStripMd(d.streszczenie || '');
    const summaryShort = d.streszczenie
      ? `<div class="docs-row-summary-toggle" title="Pokaż/ukryj streszczenie">${_svg('<path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/><line x1="16" y1="13" x2="8" y2="13"/><line x1="16" y1="17" x2="8" y2="17"/>')}${esc(sumPlain.slice(0,160))}${sumPlain.length > 160 ? '…' : ''}</div>`
      : `<button class="docs-row-summary-add" data-action="summary-edit" title="Dodaj streszczenie">+ Dodaj streszczenie</button>`;

    const summaryExpanded = expanded && d.streszczenie
      ? `<div class="docs-row-summary-full">
          <div class="docs-row-summary-text">${sumMdToHtml(d.streszczenie)}</div>
          <div class="docs-row-summary-acts">
            <button class="btn ghost sm" data-action="summary-edit">✎ Edytuj streszczenie</button>
            <button class="btn ghost sm" data-action="claude-summary" title="Wygeneruj streszczenie — prompt do silnika AI">${_svg('<path d="M12 3l1.9 5.1L19 10l-5.1 1.9L12 17l-1.9-5.1L5 10l5.1-1.9z"/>')}Wygeneruj streszczenie</button>
          </div>
        </div>`
      : '';

    // BLOK OCR: podgląd treści OCR w expanded row (tylko gdy rozwinięte + jest OCR).
    // Pełnotekstowa treść wyciągnięta przez Tesseract/pdfplumber.
    const ocrExpanded = expanded && (d.ocr_text||'').trim()
      ? `<div class="docs-row-ocr-full" data-tip="Treść OCR zapisana w vault + sidecar .ocr.txt obok oryginału (idzie do archiwum ZIP i promptów Claude.ai).">
          <div class="docs-row-ocr-h">
            <span class="docs-row-ocr-lbl">OCR — pełny tekst dokumentu</span>
            <span class="docs-row-ocr-meta">${esc(d.ocr_method||'?')} · ${esc(String(d.ocr_pages||1))} ${d.ocr_pages==1?'strona':'stron'} · ${(d.ocr_text||'').length.toLocaleString('pl-PL')} znaków</span>
          </div>
          <div class="docs-row-ocr-text">${esc(d.ocr_text.slice(0, 5000)).replace(/\n/g,'<br>')}${d.ocr_text.length > 5000 ? '<br><em style="color:var(--text-4)">… (skrócono — pełny tekst dostępny w sidecar .ocr.txt obok pliku)</em>' : ''}</div>
          <div class="docs-row-ocr-acts">
            <button class="btn ghost sm" data-action="ocr">↻ Ponów OCR</button>
            <button class="btn ghost sm" onclick="navigator.clipboard.writeText(\`${esc(d.ocr_text).replace(/`/g,'\\\\`')}\`).then(()=>toast&&toast('Skopiowano '+(${d.ocr_text.length})+' zn. treści OCR','ok'))">Kopiuj całość</button>
          </div>
        </div>`
      : '';

    // BLOK 4: powiązane dokumenty (dwukierunkowość)
    // Format linki: starszy = ['D-XX'] (string), nowy = [{id, typ}].
    // Renderujemy zarówno powiązania wychodzące (z tego dokumentu) jak i przychodzące (kto cytuje ten).
    const TYP_LABELS = {
      'zwiazany':          { ic: '', lbl: 'w związku z' },
      'odpowiedz_na':      { ic: '↩',  lbl: 'odpowiedź na' },
      'zalacznik_do':      { ic: '', lbl: 'załącznik do' },
      'cytuje':            { ic: '"',  lbl: 'cytuje' },
      'poprzednia_wersja': { ic: 'v',  lbl: 'poprzednia wersja' },
      'kontynuacja':       { ic: '→',  lbl: 'kontynuacja' },
    };
    // Typ powiązania zwrotny (np. „X jest odpowiedzią na Y" → na karcie Y: „odpowiedź wysłano: X")
    const TYP_REVERSE = {
      'odpowiedz_na':      'odpowiedź wysłano',
      'zalacznik_do':      'załączniki',
      'cytuje':            'cytowane przez',
      'poprzednia_wersja': 'nowsza wersja',
      'kontynuacja':       'poprzedzony przez',
      'zwiazany':          'powiązany z',
    };
    function _normLink(l){ return typeof l === 'string' ? { id: l, typ: 'zwiazany' } : l; }

    const linkiWych = (d.linki || []).map(_normLink);
    // Powiązania zwrotne — przeszukaj wszystkie dokumenty z tej sprawy
    const linkiPrzych = [];
    if(d.case_folder){
      STATE.docs.forEach(x => {
        if(x.case_folder !== d.case_folder || x.id === d.id) return;
        (x.linki || []).map(_normLink).forEach(l => {
          if(l.id === d.id) linkiPrzych.push({ srcDoc: x, typ: l.typ });
        });
      });
    }

    const linkiList = (linkiWych.length || linkiPrzych.length)
      ? `<div class="docs-row-linki">
          ${linkiWych.length ? `<span class="docs-row-linki-lbl">Powiązane:</span>` + linkiWych.map(l => {
            const lDoc = STATE.docs.find(x => x.id === l.id && x.case_folder === d.case_folder);
            const t = TYP_LABELS[l.typ] || TYP_LABELS.zwiazany;
            return lDoc
              ? `<span class="docs-row-linki-pill" title="${esc(t.lbl + ': ' + lDoc.nazwa)}"><span style="opacity:.7">${t.ic}</span> ${esc(lDoc.id)} <em style="font-size:var(--dn-fs-xs);color:var(--text-4)">${esc(t.lbl)}</em></span>`
              : `<span class="docs-row-linki-pill docs-row-linki-pill-broken" title="Powiązanie zerwane: dokument ${esc(l.id)} nie istnieje">⊘ ${esc(l.id)}</span>`;
          }).join('') : ''}
          ${linkiPrzych.length ? `<span class="docs-row-linki-lbl" style="margin-left:${linkiWych.length?'8px':'0'}">↩ Zwrotnie:</span>` + linkiPrzych.map(r => {
            const lbl = TYP_REVERSE[r.typ] || 'powiązany z';
            return `<span class="docs-row-linki-pill docs-row-linki-pill-rev" title="${esc(lbl + ': ' + r.srcDoc.nazwa)}">${esc(r.srcDoc.id)} <em style="font-size:var(--dn-fs-xs);color:var(--text-4)">${esc(lbl)}</em></span>`;
          }).join('') : ''}
        </div>`
      : '';

    const isPicked = STATE.picked.has(String(d.id));
    // BLOK 3: drag&drop — WSZYSTKIE wiersze draggable (#43):
    //   - drop na innym wierszu → menu typu powiązania (załącznik / odpowiedź / cytuje / powiązany)
    //   - drop na sprawie w nawigatorze (skaner-only) → przypisanie do sprawy
    const draggable = 'draggable="true"';
    // Wcięcie dla załączników (z _indent w activeDocs)
    const indent = Number(d._indent || 0);
    const indentPx = indent > 0 ? indent * 32 : 0;
    const indentStyle = indentPx ? `margin-left:${indentPx}px;` : '';
    const childBadge = indent > 0
      ? `<span class="docs-row-child-marker" title="Załącznik do dokumentu nadrzędnego">↳ Załącznik</span>`
      : '';
    // Strzałka odpowiedzi — pokazuje że ten dokument jest odpowiedzią na inny
    const odpowLink = (d.linki || []).map(l => typeof l === 'string' ? { id: l, typ: 'zwiazany' } : l)
      .find(l => l.typ === 'odpowiedz_na');
    const odpowParent = odpowLink ? STATE.docs.find(x => x.id === odpowLink.id && x.case_folder === d.case_folder) : null;
    const odpowiedzBadge = odpowParent
      ? `<span class="docs-row-odpow-badge" title="Odpowiedź na: ${esc(odpowParent.nazwa)}">↩ odpowiedź na ${esc(odpowParent.id)}</span>`
      : '';
    return `
      <div class="docs-row${isPicked?' docs-row-picked':''}${indent>0?' docs-row-child':''}" data-doc-id="${esc(d._uid || d.id)}" data-doc-raw-id="${esc(d.id)}" data-case-folder="${esc(d.case_folder||'')}" data-src="${esc(d._src||'')}" ${draggable} style="${indentStyle}">
        ${indent > 0 ? '<div class="docs-row-tree-connector"></div>' : ''}
        <div class="docs-row-head">
          <label class="docs-row-pick" title="Zaznacz do akcji zbiorczych">
            <input type="checkbox" class="docs-row-pick-cb" ${isPicked?'checked':''} data-pick-id="${esc(d.id)}">
          </label>
          <div class="docs-row-ic" style="background:${catCol}1A;color:${catCol}">${esc((d.ext||'').replace('.','').slice(0,3).toUpperCase() || 'DK')}</div>
          <div class="docs-row-main">
            <div class="docs-row-title">${esc(d.nazwa)} ${klBadge} ${childBadge} ${odpowiedzBadge}</div>
            <div class="docs-row-meta">
              ${caseLine}
              <span class="docs-row-cat" style="color:${catCol}">● ${esc(catLbl)}</span>
              ${d.data ? `<span class="docs-row-date">${esc(d.data)}</span>` : ''}
              ${d.rozmiar_kb ? `<span class="docs-row-size">${esc(String(d.rozmiar_kb))} KB</span>` : ''}
              ${pinpoint}
              ${srcBadge}
              ${ocrBadge}
              ${termBadge}
              ${statusBadge}
              ${deadlineBadge}
            </div>
            ${uwagaPrywatna}
            ${linkiList}
            ${summaryShort}
            ${summaryExpanded}
            ${ocrExpanded}
          </div>
          <div class="docs-row-acts">${actions}</div>
        </div>
      </div>
    `;
  }

  // ─── akcje ──────────────────────────────────────────────────
  async function handleAction(action, doc){
    try{
      switch(action){
        case 'preview': openPreview(doc); break;
        case 'download': openDownload(doc); break;
        case 'cat-menu': openCategoryMenu(doc); break;
        case 'claude-menu': openClaudeMenu(doc); break;
        case 'claude-summary': await sendClaudePrompt(doc, 'summary'); break;
        case 'assign': openAssignDialog(doc); break;
        case 'delete': await deleteDoc(doc); break;
        case 'ocr': await runOcr(doc); break;
        case 'summary-edit': openSummaryEditor(doc); break;
        default: console.warn('[docs] nieznana akcja:', action);
      }
    } catch(e){ console.warn('[docs] handleAction:', e); toast('Błąd: '+e.message, 'warn'); }
  }

  // ═══ BLOK 5: ZIP sprawy ════════════
  async function exportZipSprawy(caseFolder){
    const c = STATE.cases.find(x => x.folder === caseFolder);
    if(!c){ toast('Sprawa nie znaleziona', 'warn'); return; }
    toast('Pakuję sprawę do ZIP… (może potrwać)', 'info');
    try {
      const url = API + '/api/case/' + encodeURIComponent(c.id || c.folder) + '/archive.zip';
      const r = await fetch(url);
      if(!r.ok){ toast('ZIP nieudany: HTTP '+r.status, 'warn'); return; }
      const blob = await r.blob();
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = 'Sprawa_' + (c.sygnatura || c.folder).replace(/[^A-Za-z0-9_-]+/g,'_').slice(0,50) + '.zip';
      document.body.appendChild(a); a.click(); document.body.removeChild(a);
      URL.revokeObjectURL(a.href);
      toast('Archiwum ZIP pobrane', 'ok');
    } catch(e){ toast('Błąd ZIP: '+e.message, 'warn'); }
  }

  // ─── BLOK 2: Pełny edytor metadanych dokumentu (kategoria + status + deadline + pinpoint + notatka)
  function openCategoryMenu(d){
    const cur = catNorm(d.cat);
    const opts = [
      ['wlasne',     'Własne',         'Dokumenty Twoje/klienta (pozwy, wnioski, pisma, dowody własne).'],
      ['przeciw',    'Strona przeciwna','Pisma strony przeciwnej (akt oskarżenia, odpowiedź na pozew).'],
      ['sad',        'Sąd',             'Pisma sądu/organu (postanowienia, wyroki, wezwania, doręczenia).'],
      ['zalaczniki', 'Załącznik',      'Załącznik do pisma (faktura, wyciąg, zaświadczenie, zdjęcie).'],
      ['lex',        'LEX',            'Materiał LEX dotyczący tej sprawy (komentarz, opracowanie, glosa).'],
      ['inne',       '· Inne',            'Niesklasyfikowane — notatki robocze, materiały pomocnicze.'],
    ];
    const statuses = [
      ['',                 '— nieoznaczony —'],
      ['do_przeczytania',  'Do przeczytania'],
      ['przeczytany',      'Przeczytany'],
      ['w_analizie',       'W analizie'],
      ['odpowiedz_wyslana','✓ Odpowiedź wysłana'],
      ['zarchiwizowany',   'Zarchiwizowany'],
    ];
    const html = `
      <div class="docs-modal-back" onclick="if(event.target===this){window.__docsCloseModal()}">
        <div class="docs-modal docs-modal-wide">
          <div class="docs-modal-h">
            <h3>Metadane dokumentu</h3>
            <button class="docs-modal-x" onclick="window.__docsCloseModal()">✕</button>
          </div>
          <div class="docs-modal-sub">${esc(d.nazwa)}</div>
          <div class="docs-modal-body">
            <div class="docs-meta-section">
              <div class="docs-meta-section-lbl">Kategoria</div>
              <div class="docs-cat-opts">
                ${opts.map(([id,lbl,desc]) => `
                  <label class="docs-cat-opt ${cur===id?'active':''}">
                    <input type="radio" name="__docs-cat-pick" value="${id}" ${cur===id?'checked':''}>
                    <div>
                      <div class="docs-cat-opt-lbl">${lbl}</div>
                      <div class="docs-cat-opt-desc">${esc(desc)}</div>
                    </div>
                  </label>
                `).join('')}
              </div>
              <label class="docs-cat-kluczowy">
                <input type="checkbox" id="__docs-cat-kluczowy" ${d.kluczowy?'checked':''}>
                <span><strong>★ Kluczowy</strong> — filtr „Kluczowe" w pasku kategorii.</span>
              </label>
            </div>

            <div class="docs-meta-grid">
              <div>
                <label class="fld-label">Status workflow</label>
                <select id="__docs-meta-status" class="fld-select">
                  ${statuses.map(([v,l]) => `<option value="${v}" ${(d.status||'')===v?'selected':''}>${esc(l)}</option>`).join('')}
                </select>
              </div>
              <div>
                <label class="fld-label">Deadline (data reakcji)</label>
                <input type="date" id="__docs-meta-deadline" class="fld-input" value="${esc(d.deadline||'')}">
              </div>
              <div>
                <label class="fld-label">Pinpoint — karta od</label>
                <input type="number" id="__docs-meta-karty-od" class="fld-input" min="1" placeholder="np. 62" value="${d.karty_od!=null?esc(String(d.karty_od)):''}">
              </div>
              <div>
                <label class="fld-label">Pinpoint — karta do</label>
                <input type="number" id="__docs-meta-karty-do" class="fld-input" min="1" placeholder="np. 65" value="${d.karty_do!=null?esc(String(d.karty_do)):''}">
              </div>
            </div>

            <label class="fld-label" style="margin-top:12px">Notatka prywatna (nie idzie do Claude przez auto-eksport)</label>
            <textarea id="__docs-meta-uwaga" class="fld-input" style="min-height:90px;font:400 var(--dn-fs-base)/1.5 'Inter',system-ui;resize:vertical" placeholder="Notatka kancelaryjna, obserwacje, przypomnienia…">${esc(d.uwaga_prywatna || d.uwaga || '')}</textarea>

            <div class="text-3 f-sm" style="margin-top:10px">
              ${d.deadline ? `Deadline jest <strong>publikowany w Terminarzu</strong> (auto-sync) — usuń datę by wycofać termin.` : 'Wpisz datę deadline aby automatycznie pojawiła się w sekcji Terminarz tej sprawy.'}
            </div>

            ${(d._src === 'vault' && d.case_folder) ? `
              <label class="fld-label" style="margin-top:14px">Powiązane dokumenty (z tej samej sprawy)</label>
              <div class="text-3 f-sm" style="margin-bottom:6px">Zaznacz dokumenty na które ten się powołuje lub które są z nim merytorycznie związane. Wybierz typ powiązania w rozwijanej liście — typ jest pokazywany w wierszu dokumentu i w archiwum sprawy.</div>
              <div class="docs-links-pick" id="__docs-meta-linki">
                ${STATE.docs
                  .filter(x => x._src === 'vault' && x.case_folder === d.case_folder && x.id !== d.id)
                  .map(x => {
                    // Stary format: linki = ['D-XX']  (string). Nowy: linki = [{id, typ}]
                    // Akceptuj obie formy — przy ekstrakcji szukamy zarówno stringa jak i .id
                    const existing = (d.linki || []).find(l => (typeof l === 'string' ? l === x.id : l.id === x.id));
                    const checked = existing ? 'checked' : '';
                    const currentTyp = (typeof existing === 'object' && existing) ? existing.typ : 'zwiazany';
                    const catN2 = catNorm(x.cat);
                    return `<div class="docs-links-row">
                      <label style="display:flex;gap:8px;align-items:center;flex:1;cursor:pointer">
                        <input type="checkbox" class="docs-link-cb" data-doc-id="${esc(x.id)}" ${checked}>
                        <span><strong>${esc(x.id)}</strong> · ${esc(x.nazwa.slice(0,55))} <em style="color:var(--text-4);font-size:var(--dn-fs-xs)">[${esc(catN2)}]</em></span>
                      </label>
                      <select class="docs-link-typ fld-select" data-doc-id="${esc(x.id)}" style="width:auto;min-width:160px;font-size:var(--dn-fs-xs);padding:4px 6px" ${checked?'':'disabled'}>
                        <option value="zwiazany" ${currentTyp==='zwiazany'?'selected':''}>w związku z</option>
                        <option value="odpowiedz_na" ${currentTyp==='odpowiedz_na'?'selected':''}>↩ odpowiedź na</option>
                        <option value="zalacznik_do" ${currentTyp==='zalacznik_do'?'selected':''}>załącznik do</option>
                        <option value="cytuje" ${currentTyp==='cytuje'?'selected':''}>" cytuje</option>
                        <option value="poprzednia_wersja" ${currentTyp==='poprzednia_wersja'?'selected':''}>v poprzednia wersja</option>
                        <option value="kontynuacja" ${currentTyp==='kontynuacja'?'selected':''}>→ kontynuacja</option>
                      </select>
                    </div>`;
                  }).join('')
                }
              </div>
            ` : ''}
          </div>
          <div class="docs-modal-foot">
            <button class="btn ghost sm" onclick="window.__docsCloseModal()">Anuluj</button>
            <button class="btn gold sm" id="__docs-cat-save">Zapisz metadane</button>
          </div>
        </div>
      </div>`;
    showModal(html);

    // Bind: zaznacz/odznacz checkbox → enabled/disabled selector typu
    const linkiBox0 = document.getElementById('__docs-meta-linki');
    if(linkiBox0){
      linkiBox0.querySelectorAll('.docs-link-cb').forEach(cb => {
        cb.addEventListener('change', e => {
          const docId = e.target.dataset.docId;
          const sel = linkiBox0.querySelector('.docs-link-typ[data-doc-id="'+docId+'"]');
          if(sel) sel.disabled = !e.target.checked;
        });
      });
    }

    document.getElementById('__docs-cat-save').addEventListener('click', async () => {
      const linkiBox = document.getElementById('__docs-meta-linki');
      // Nowy format: [{id, typ}] — pozwala odróżniać typy powiązań i renderować w wierszu
      const linki = linkiBox
        ? Array.from(linkiBox.querySelectorAll('.docs-link-cb:checked')).map(cb => {
            const docId = cb.dataset.docId;
            const sel = linkiBox.querySelector('.docs-link-typ[data-doc-id="'+docId+'"]');
            return { id: docId, typ: (sel ? sel.value : 'zwiazany') };
          })
        : (d.linki || []);
      const meta = {
        cat: (document.querySelector('input[name="__docs-cat-pick"]:checked') || {}).value || cur,
        kluczowy: document.getElementById('__docs-cat-kluczowy').checked,
        status: document.getElementById('__docs-meta-status').value || '',
        deadline: document.getElementById('__docs-meta-deadline').value || '',
        karty_od: (function(){ const v = document.getElementById('__docs-meta-karty-od').value; return v ? parseInt(v,10) : null; })(),
        karty_do: (function(){ const v = document.getElementById('__docs-meta-karty-do').value; return v ? parseInt(v,10) : null; })(),
        uwaga_prywatna: document.getElementById('__docs-meta-uwaga').value.trim(),
        linki: linki,
      };
      try {
        await saveDocMeta(d, meta);
        toast('Metadane zaktualizowane', 'ok');
        closeModal();
        await refresh(false);
      } catch(e){ toast('Błąd zapisu: '+e.message, 'warn'); }
    });
  }

  // Zapis pełnego patcha meta + automatyczna synchronizacja deadline → terminarz sprawy.
  async function saveDocMeta(d, meta){
    if(d._src === 'skaner'){
      const patch = {
        'metadane.kategoria': meta.cat,
        'metadane.kluczowy': !!meta.kluczowy,
        'metadane.status': meta.status,
        'metadane.deadline': meta.deadline,
        'metadane.karty_od': meta.karty_od,
        'metadane.karty_do': meta.karty_do,
        'metadane.uwaga_prywatna': meta.uwaga_prywatna,
      };
      await apiPost('/api/skaner/upload/' + encodeURIComponent(d.uid) + '/meta', patch);
      return;
    }
    if(!d.case_id) throw new Error('Brak case_id w dokumencie');
    const v = await apiGet('/api/case/' + encodeURIComponent(d.case_id));
    if(!v || !Array.isArray(v.dokumenty)) throw new Error('Sprawa nie znaleziona w vault');
    const idx = v.dokumenty.findIndex(x => x.id === d.id);
    if(idx < 0) throw new Error('Dokument '+d.id+' nie znaleziony w sprawie');
    const doc = v.dokumenty[idx];
    doc.cat = meta.cat;
    doc.kluczowy = !!meta.kluczowy;
    doc.status = meta.status || '';
    doc.deadline = meta.deadline || '';
    doc.karty_od = meta.karty_od;
    doc.karty_do = meta.karty_do;
    doc.uwaga_prywatna = meta.uwaga_prywatna || '';
    if(Array.isArray(meta.linki)) doc.linki = meta.linki;

    // Sync deadline → vault.cases[].terminy. Klucz: id terminu (D-deadline-<doc.id>).
    const termId = 'DOC-DL-' + (doc.id || '');
    v.terminy = (v.terminy || []).filter(t => t.id !== termId);
    if(meta.deadline && /^\d{4}-\d{2}-\d{2}$/.test(meta.deadline)){
      v.terminy.push({
        id: termId,
        data: meta.deadline,
        kind: 'termin',
        rodzaj: 'doc_deadline',
        label: 'Deadline dokumentu: ' + (doc.nazwa || doc.id),
        opis: 'Auto-rejestracja z metadanych dokumentu ' + doc.id + (meta.uwaga_prywatna ? ' — '+meta.uwaga_prywatna.slice(0,80) : ''),
        _src_doc: doc.id,
      });
    }
    await apiPost('/api/case/' + encodeURIComponent(d.case_id), { dokumenty: v.dokumenty, terminy: v.terminy });
  }

  // ─── BLOK 3: Bulk — przypisanie do sprawy (tylko dla skaner uploads) ────
  function openBulkAssignDialog(){
    const pickedAll = STATE.docs.filter(d => STATE.picked.has(String(d.id)));
    const pickedSkaner = pickedAll.filter(d => d._src === 'skaner');
    if(!pickedSkaner.length){
      toast('Bulk przypisanie działa tylko dla uploadów ze skanera (AKTA są już w katalogach spraw)', 'warn');
      return;
    }
    const opts = STATE.cases.map(c => {
      const lbl = (c.sygnatura && c.sygnatura.indexOf('uzupe')<0 ? c.sygnatura + ' · ' : '') + (c.klient || c.folder);
      return `<option value="${esc(c.folder)}">${esc(lbl)}</option>`;
    }).join('');
    const html = `
      <div class="docs-modal-back" onclick="if(event.target===this){window.__docsCloseModal()}">
        <div class="docs-modal">
          <div class="docs-modal-h"><h3>Bulk przypisanie do sprawy</h3><button class="docs-modal-x" onclick="window.__docsCloseModal()">✕</button></div>
          <div class="docs-modal-sub">${pickedSkaner.length} ${pickedSkaner.length===1?'dokument':'dokumentów'} ze skanera${pickedAll.length>pickedSkaner.length?' ('+(pickedAll.length-pickedSkaner.length)+' z AKTA pominiętych)':''}</div>
          <div class="docs-modal-body">
            <label class="fld-label">Sprawa docelowa (wspólna dla wszystkich)</label>
            <select id="__docs-bulkasn-case" class="fld-select"><option value="">— wybierz sprawę —</option>${opts}</select>
            <label style="display:flex;gap:8px;align-items:center;cursor:pointer;margin-top:12px">
              <input type="checkbox" id="__docs-bulkasn-keep"> <span>Zachowaj plik w repo skanera (kopia, nie przenoś)</span>
            </label>
          </div>
          <div class="docs-modal-foot">
            <button class="btn ghost sm" onclick="window.__docsCloseModal()">Anuluj</button>
            <button class="btn gold sm" id="__docs-bulkasn-go">Przypisz ${pickedSkaner.length}</button>
          </div>
        </div>
      </div>`;
    showModal(html);
    document.getElementById('__docs-bulkasn-go').addEventListener('click', async () => {
      const folder = document.getElementById('__docs-bulkasn-case').value;
      const keep = document.getElementById('__docs-bulkasn-keep').checked;
      if(!folder){ toast('Wybierz sprawę', 'warn'); return; }
      const c = STATE.cases.find(x => x.folder === folder);
      const caseId = c ? c.id : folder;
      closeModal();
      toast(`Przypisuję ${pickedSkaner.length} dokumentów…`, 'info');
      let ok = 0, fail = 0;
      for(const d of pickedSkaner){
        try {
          await apiPost('/api/skaner/upload/' + encodeURIComponent(d.uid) + '/assign', { case_id: caseId, keep_in_repo: keep });
          ok++;
        } catch(e){ fail++; console.warn('[docs] bulk assign', d.uid, e); }
      }
      toast(`Przypisano ${ok}/${pickedSkaner.length}${fail?', '+fail+' błędów':''}`, fail ? 'warn' : 'ok');
      STATE.picked.clear();
      await refresh(true);  // reindex bo pliki wędrują
    });
  }

  // ─── BLOK 3: Bulk delete zaznaczonych ────
  async function bulkDeleteDocs(){
    const picked = STATE.docs.filter(d => STATE.picked.has(String(d.id)));
    if(!picked.length) return;
    if(!confirm(`Usunąć ${picked.length} ${picked.length===1?'zaznaczony dokument':'zaznaczone dokumenty'}?\n\nPliki z AKTA trafią do _backups (bezpiecznie). Pliki ze skanera zostaną skasowane na stałe.`)) return;
    toast(`Usuwam ${picked.length}…`, 'info');
    let ok = 0, fail = 0;
    for(const d of picked){
      try {
        if(d._src === 'skaner'){
          await apiDelete('/api/skaner/upload/' + encodeURIComponent(d.uid));
        } else if(d.case_id){
          await apiDelete('/api/case/' + encodeURIComponent(d.case_id) + '/document/' + encodeURIComponent(d.id));
        } else { fail++; continue; }
        ok++;
      } catch(e){ fail++; console.warn('[docs] bulk delete', d.id, e); }
    }
    STATE.picked.clear();
    toast(`Usunięto ${ok}/${picked.length}${fail?', '+fail+' błędów':''}`, fail ? 'warn' : 'ok');
    await refresh(false);
  }

  // ─── Bulk OCR — wsadowe uruchomienie Tesseract/pdfplumber dla zaznaczonych ────
  // Sekwencyjnie (nie równolegle) bo Tesseract jest zasobożerny dla wielostronicowych PDF.
  // Każdy plik: nadpisuje vault.cases[].dokumenty[].ocr_text + sidecar .ocr.txt obok pliku.
  // Postęp pokazywany toastem co iterację.
  async function bulkOcrDocs(){
    const picked = STATE.docs.filter(d => STATE.picked.has(String(d.id)));
    if(!picked.length) return;
    // Filtruj tylko dokumenty obsługiwane przez OCR (PDF/JPG/PNG/TIFF)
    const okExts = ['.pdf','.jpg','.jpeg','.png','.tif','.tiff'];
    const ocrCandidates = picked.filter(d => okExts.includes(String(d.ext||'').toLowerCase()));
    const skipped = picked.length - ocrCandidates.length;
    if(!ocrCandidates.length){
      toast(`Brak kandydatów do OCR (zaznaczone ${picked.length} dokumentów, żaden nie jest PDF/JPG/PNG/TIFF)`, 'warn');
      return;
    }
    const alreadyOcr = ocrCandidates.filter(d => _hasOcr(d)).length;
    let prompt = `Uruchomić OCR dla ${ocrCandidates.length} ${ocrCandidates.length===1?'dokumentu':'dokumentów'}?`;
    if(alreadyOcr > 0) prompt += `\n\n${alreadyOcr} ${alreadyOcr===1?'dokument już ma':'dokumenty już mają'} OCR — zostaną PONOWNIE przetworzone i nadpisane.`;
    if(skipped > 0) prompt += `\n\n${skipped} ${skipped===1?'plik zostanie pominięty':'plików zostanie pominiętych'} (nieobsługiwane rozszerzenia).`;
    prompt += `\n\nOperacja może potrwać kilka minut (Tesseract pol+eng dla wielostronicowych PDF).`;
    if(!confirm(prompt)) return;

    toast(`Uruchamiam OCR dla ${ocrCandidates.length} dokumentów…`, 'info');
    let ok = 0, fail = 0;
    const failedNames = [];
    for(let i = 0; i < ocrCandidates.length; i++){
      const d = ocrCandidates[i];
      try {
        const url = d._src === 'skaner'
          ? '/api/skaner/upload/' + encodeURIComponent(d.uid) + '/ocr'
          : '/api/case/' + encodeURIComponent(d.case_id) + '/document/' + encodeURIComponent(d.id) + '/ocr';
        // Progres co 3 dokumenty (żeby nie spamować)
        if(i % 3 === 0 || i === ocrCandidates.length - 1){
          toast(`OCR ${i+1}/${ocrCandidates.length}: ${d.nazwa.slice(0,40)}…`, 'info');
        }
        const r = await apiPost(url, { lang: 'pol+eng', save_sidecar: true });
        if(r && r.success){ ok++; }
        else { fail++; failedNames.push(d.nazwa); }
      } catch(e){
        fail++; failedNames.push(d.nazwa);
        console.warn('[docs] bulk OCR', d.id, e);
      }
    }
    const msg = `OCR zakończony: ${ok}/${ocrCandidates.length} sukces${fail?', '+fail+' nieudanych':''}${skipped?', '+skipped+' pominiętych (zła ekstensja)':''}`;
    toast(msg, fail || skipped ? 'warn' : 'ok');
    if(failedNames.length && failedNames.length <= 5){
      console.warn('[docs] Failed OCR:', failedNames.join(', '));
    }
    STATE.picked.clear();
    await refresh(false);
  }

  // ─── OCR dla WSZYSTKICH bez OCR (w bieżącym scope/widoku) — bez ręcznego zaznaczania ────
  const OCR_EXTS = ['.pdf', '.jpg', '.jpeg', '.png', '.tif', '.tiff'];
  // Czy dokument w ogóle nadaje się do OCR (PDF/obraz). DOCX/TXT/XLSX itd. → false:
  // nie są liczone jako „bez OCR" ani pokazywane z plakietką braku OCR.
  function _isOcrCapable(d){ return OCR_EXTS.includes(String(d.ext || '').toLowerCase()); }
  // Kandydaci do OCR w bieżącym scope (PDF/obraz) którzy NIE mają jeszcze tekstu OCR.
  function _ocrMissing(){
    return activeDocsIgnoreCat().filter(d => OCR_EXTS.includes(String(d.ext || '').toLowerCase()) && !_hasOcr(d));
  }
  // Wspólny sekwencyjny runner OCR z callbackiem postępu i obsługą anulowania.
  async function _ocrRunBatch(docs, { onProgress, abortRef } = {}){
    let ok = 0, fail = 0; const failedNames = [];
    for(let i = 0; i < docs.length; i++){
      if(abortRef && abortRef.cancelled) break;
      const d = docs[i];
      try {
        const url = d._src === 'skaner'
          ? '/api/skaner/upload/' + encodeURIComponent(d.uid) + '/ocr'
          : '/api/case/' + encodeURIComponent(d.case_id) + '/document/' + encodeURIComponent(d.id) + '/ocr';
        if(onProgress) onProgress({ i, total: docs.length, d, ok, fail, status: 'running' });
        const r = await apiPost(url, { lang: 'pol+eng', save_sidecar: true });
        if(r && r.success) ok++; else { fail++; failedNames.push(d.nazwa); }
      } catch(e){ fail++; failedNames.push(d.nazwa); console.warn('[docs] OCR', d.id, e); }
      if(onProgress) onProgress({ i, total: docs.length, d, ok, fail, status: 'after' });
    }
    return { ok, fail, failedNames, cancelled: !!(abortRef && abortRef.cancelled) };
  }

  // ─── Progress modal dla batch OCR ────
  function _showOcrProgressModal(total, abortRef){
    const id = '__ocr-progress-modal';
    document.getElementById(id)?.remove();
    const el = document.createElement('div');
    el.id = id;
    el.innerHTML = `
      <div style="position:fixed;inset:0;background:rgba(0,0,0,.55);z-index:calc(var(--dn-warstwa-dymek) + 3);display:flex;align-items:center;justify-content:center">
        <div style="background:var(--card);border-radius:var(--dn-r-xl);padding:32px 36px;min-width:420px;max-width:560px;box-shadow:0 8px 40px rgba(0,0,0,.35);border:1px solid var(--border)">
          <div style="font:700 var(--dn-fs-lg) var(--ff-s);color:var(--text);margin-bottom:6px">Przetwarzanie OCR</div>
          <div id="__ocr-pm-sub" style="font:400 var(--dn-fs-sm) var(--ff);color:var(--text-3);margin-bottom:20px">Inicjalizacja…</div>
          <div style="background:var(--surface);border-radius:var(--dn-r-xl);height:10px;overflow:hidden;margin-bottom:16px">
            <div id="__ocr-pm-bar" style="height:100%;width:0%;background:linear-gradient(90deg,var(--gold),var(--gold-dark));border-radius:var(--dn-r-xl);transition:width .3s ease"></div>
          </div>
          <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:20px">
            <div>
              <span id="__ocr-pm-cnt" style="font:700 var(--dn-fs-2xl) var(--ff-s);color:var(--gold-dark)">0</span>
              <span id="__ocr-pm-tot" style="font:400 var(--dn-fs-base) var(--ff);color:var(--text-3)"> / ${total}</span>
            </div>
            <div style="text-align:right">
              <span id="__ocr-pm-ok" style="font:600 var(--dn-fs-sm) var(--ff);color:var(--green,#22c55e)">✓ 0</span>
              <span style="color:var(--border);margin:0 6px">|</span>
              <span id="__ocr-pm-fail" style="font:600 var(--dn-fs-sm) var(--ff);color:var(--amber)">✗ 0</span>
            </div>
          </div>
          <div id="__ocr-pm-file" style="font:400 var(--dn-fs-sm) var(--ff);color:var(--text-4);min-height:16px;margin-bottom:20px;overflow:hidden;white-space:nowrap;text-overflow:ellipsis"></div>
          <button id="__ocr-pm-cancel" style="width:100%;padding:11px;border-radius:var(--dn-r-md);border:1px solid var(--border);background:var(--surface);color:var(--text-2);font:600 var(--dn-fs-base) var(--ff);cursor:pointer;transition: background-color .14s, border-color .14s, color .14s, box-shadow .14s, opacity .14s, transform .14s, filter .14s">Anuluj</button>
        </div>
      </div>`;
    document.body.appendChild(el);
    document.getElementById('__ocr-pm-cancel').addEventListener('click', () => {
      abortRef.cancelled = true;
      const btn = document.getElementById('__ocr-pm-cancel');
      if(btn){ btn.textContent = 'Anulowanie…'; btn.disabled = true; }
    });
    // Tykający licznik czasu dla bieżącego pliku — pokazuje, że praca trwa
    // nawet gdy jeden wielostronicowy skan mieli się kilkanaście minut.
    let tickTimer = null, tickStart = 0, tickName = '';
    function _fmtSec(s){ const m = Math.floor(s / 60), ss = s % 60; return m + ':' + String(ss).padStart(2, '0'); }
    function _renderTick(){
      const file = document.getElementById('__ocr-pm-file');
      if(!file) return;
      const el = Math.floor((Date.now() - tickStart) / 1000);
      const warn = el >= 60 ? ' · duży skan, OCR strona po stronie' : '';
      file.textContent = `${tickName} — ${_fmtSec(el)}${warn}`;
    }
    function _startTick(name){
      tickName = (name || '').slice(0, 56);
      tickStart = Date.now();
      _renderTick();
      if(tickTimer) clearInterval(tickTimer);
      tickTimer = setInterval(_renderTick, 1000);
    }
    function _stopTick(){ if(tickTimer){ clearInterval(tickTimer); tickTimer = null; } }
    let _lastPollCurrent = null;
    return {
      // Aktualizacja z odpytywania statusu zadania serwerowego (bulk OCR w tle).
      poll({ total: t, done, ok, fail, current }){
        const tot = t || total || 1;
        const pct = Math.round((done / tot) * 100);
        const bar = document.getElementById('__ocr-pm-bar');
        const cnt = document.getElementById('__ocr-pm-cnt');
        const sub = document.getElementById('__ocr-pm-sub');
        const totEl = document.getElementById('__ocr-pm-tot');
        const okEl = document.getElementById('__ocr-pm-ok');
        const failEl = document.getElementById('__ocr-pm-fail');
        if(bar) bar.style.width = pct + '%';
        if(cnt) cnt.textContent = done;
        if(totEl) totEl.textContent = ' / ' + tot;
        if(okEl) okEl.textContent = '✓ ' + ok;
        if(failEl) failEl.textContent = '✗ ' + fail;
        if(sub) sub.textContent = `Ukończono ${done} z ${tot} (${pct}%)`;
        if(current && current !== _lastPollCurrent){
          _lastPollCurrent = current;
          _startTick(current); // reset licznika czasu na nowy plik
        } else if(!current){
          _stopTick();
        }
      },
      // phase: 'running' (request w toku) lub 'after' (zakończony) — używane przez OCR per-sprawa
      update({ i, total: t, d, ok, fail, phase }){
        const done = phase === 'after' ? (i + 1) : i; // ukończone dotąd
        const pct = Math.round((done / t) * 100);
        const bar = document.getElementById('__ocr-pm-bar');
        const cnt = document.getElementById('__ocr-pm-cnt');
        const sub = document.getElementById('__ocr-pm-sub');
        const file = document.getElementById('__ocr-pm-file');
        const okEl = document.getElementById('__ocr-pm-ok');
        const failEl = document.getElementById('__ocr-pm-fail');
        if(bar) bar.style.width = pct + '%';
        if(cnt) cnt.textContent = done;
        if(okEl) okEl.textContent = '✓ ' + ok;
        if(failEl) failEl.textContent = '✗ ' + fail;
        if(phase === 'running'){
          if(sub) sub.textContent = `Przetwarzam dokument ${i + 1} z ${t}…`;
          _startTick(d.nazwa || '');
        } else {
          _stopTick();
          if(sub) sub.textContent = `Ukończono ${done} z ${t} (${pct}%)`;
          if(file) file.textContent = '✓ ' + (d.nazwa || '').slice(0, 70);
        }
      },
      close(){ _stopTick(); document.getElementById(id)?.remove(); }
    };
  }

  // ─── Bulk OCR: zadanie po stronie SERWERA (przeżywa przeładowania) ────
  // Klient tylko startuje i odpytuje status — porzucenie karty nie tworzy „zombie",
  // a po reloadzie modal sam podłącza się do trwającego zadania.
  let _bulkPollTimer = null;
  async function _bulkPollLoop(modal){
    let lastDone = -1, stalls = 0;
    const tick = async () => {
      let st;
      try { st = await apiPost('/api/ocr/bulk-status', {}); }
      catch(e){ stalls++; if(stalls > 5){ _stopBulkPoll(); modal.close(); toast('Utracono połączenie z zadaniem OCR', 'warn'); await refresh(false); } return; }
      stalls = 0;
      modal.poll({ total: st.total, done: st.done, ok: st.ok, fail: st.fail, current: st.current });
      if(!st.running){
        _stopBulkPoll();
        modal.close();
        const tot = st.total || (st.done || 0);
        if(st.cancel) toast(`OCR anulowany: ${st.done} przetworzonych (${st.ok} ✓, ${st.fail} ✗)`, 'warn');
        else toast(`OCR zakończony: ${st.ok}/${tot} sukces${st.fail ? ', ' + st.fail + ' nieudanych' : ''}`, st.fail ? 'warn' : 'ok');
        await refresh(false);
      }
    };
    await tick();
    _bulkPollTimer = setInterval(tick, 1500);
  }
  function _stopBulkPoll(){ if(_bulkPollTimer){ clearInterval(_bulkPollTimer); _bulkPollTimer = null; } }
  // Wspólny handler „Anuluj": NATYCHMIAST zamyka modal i odblokowuje UI,
  // a w tle prosi serwer o przerwanie zadania (serwer ubija bieżący OCR).
  function _wireBulkCancel(modal){
    const btn = document.getElementById('__ocr-pm-cancel');
    if(!btn) return;
    btn.onclick = () => {
      _stopBulkPoll();
      modal.close();
      if(window.toast) toast('Anulowano OCR — zatrzymuję zadanie w tle…', 'info');
      apiPost('/api/ocr/bulk-cancel', {}).catch(() => {});
      setTimeout(() => { try { refresh(false); } catch(e){ window.__danacoUsterka && window.__danacoUsterka(e, 'hub-docs.redesign.js:1567'); } }, 1500);
    };
  }

  // Uruchom zadanie bulk-OCR dla DOKŁADNIE podanej listy dokumentów (zakres bieżącego widoku).
  async function _runBulkOcr(missing){
    const abortRef = { cancelled: false };
    const modal = _showOcrProgressModal(missing.length, abortRef);
    _wireBulkCancel(modal);
    // Zakres = dokładnie to, co przekazano (scope/filtr/sprawa) — NIE całe repo.
    const targets = missing.map(d => ({ src: d._src, folder: d.case_folder, id: d.id }));
    try {
      const r = await apiPost('/api/ocr/bulk-start', { lang: 'pol+eng', targets });
      if(r && r.already_running) toast('Zadanie OCR już trwa — podłączam podgląd postępu.', 'info');
    } catch(e){ modal.close(); toast('Nie udało się uruchomić OCR: ' + e.message, 'warn'); return; }
    _bulkPollLoop(modal);
  }

  // Przycisk „OCR wszystkich" — TYLKO dokumenty bez OCR w bieżącym widoku (scope/filtr).
  async function ocrAllMissing(){
    const missing = _ocrMissing();
    if(!missing.length){ toast('Wszystkie dokumenty w tym widoku mają już OCR (lub brak kandydatów PDF/JPG/PNG/TIFF).', 'ok'); return; }
    if(!confirm(`Wykonać OCR dla ${missing.length} ${missing.length === 1 ? 'dokumentu' : 'dokumentów'} bez OCR (w bieżącym widoku)?\n\nZadanie wykona się W TLE na serwerze (sekwencyjnie, małe pliki najpierw). Możesz zamknąć to okno lub przeładować stronę — OCR będzie działać dalej, a postęp znów się pokaże.`)) return;
    _runBulkOcr(missing);
  }

  // Po wejściu do widoku Akta: jeśli zadanie OCR trwa w tle, podłącz modal automatycznie.
  async function _reattachBulkOcrIfRunning(){
    try {
      const st = await apiPost('/api/ocr/bulk-status', {});
      if(st && st.running){
        const abortRef = { cancelled: false };
        const modal = _showOcrProgressModal(st.total || 1, abortRef);
        _wireBulkCancel(modal);
        _bulkPollLoop(modal);
      }
    } catch(e){ window.__danacoUsterka && window.__danacoUsterka(e, 'hub-docs.redesign.js:1603'); }
  }
  window.__reattachBulkOcr = _reattachBulkOcrIfRunning;

  // ─── BLOK 3: Bulk eksport listy zaznaczonych do schowka jako tekst/markdown ────
  function bulkExportList(){
    const picked = STATE.docs.filter(d => STATE.picked.has(String(d.id)));
    if(!picked.length){ toast('Brak zaznaczonych', 'warn'); return; }
    const lines = ['# Lista dokumentów (export ' + new Date().toLocaleString('pl-PL') + ')', ''];
    picked.forEach((d, i) => {
      const meta = [d.cat, d.data, d.rozmiar_kb ? d.rozmiar_kb+' KB' : null].filter(Boolean).join(' · ');
      lines.push(`${i+1}. **${d.nazwa}**`);
      lines.push(`   - Sprawa: ${d.case_sygn || d.case_klient || d.case_folder || '(nieprzypisany)'}`);
      lines.push(`   - Meta: ${meta}`);
      if((d.karty_od || d.karty_do)) lines.push(`   - Pinpoint: k. ${d.karty_od||'?'}${d.karty_do && d.karty_do !== d.karty_od ? '-'+d.karty_do : ''}`);
      if(d.streszczenie) lines.push(`   - Streszczenie: ${d.streszczenie.slice(0,200)}${d.streszczenie.length>200?'…':''}`);
      lines.push('');
    });
    const text = lines.join('\n');
    navigator.clipboard.writeText(text).then(
      () => toast(`Skopiowano listę ${picked.length} dokumentów do schowka (Markdown)`, 'ok'),
      () => { const ta=document.createElement('textarea'); ta.value=text; ta.style.position='fixed'; ta.style.left='-9999px'; document.body.appendChild(ta); ta.select(); document.execCommand('copy'); document.body.removeChild(ta); toast('Skopiowano (fallback)','ok'); }
    );
  }

  // ─── Bulk: zmiana kategorii dla zaznaczonych dokumentów ────
  function openBulkCategoryMenu(){
    const pickedDocs = STATE.docs.filter(d => STATE.picked.has(String(d.id)));
    if(!pickedDocs.length){ toast('Brak zaznaczonych dokumentów', 'warn'); return; }
    const opts = [
      ['wlasne',     'Własne',         'Pozwy, wnioski, pisma, dowody Twoje/klienta.'],
      ['przeciw',    'Strona przeciwna','Pisma strony przeciwnej.'],
      ['sad',        'Sąd',             'Pisma sądu/organu: postanowienia, wyroki, wezwania, zarządzenia, doręczenia.'],
      ['zalaczniki', 'Załącznik',      'Załączniki do pism (faktury, wyciągi, zaświadczenia, korespondencja, zdjęcia).'],
      ['lex',        'LEX',            'Materiały LEX dotyczące spraw (komentarze, glosy, opracowania).'],
      ['inne',       '· Inne',            'Niesklasyfikowane.'],
    ];
    const html = `
      <div class="docs-modal-back" onclick="if(event.target===this){window.__docsCloseModal()}">
        <div class="docs-modal">
          <div class="docs-modal-h">
            <h3>Zmiana kategorii — akcja zbiorcza</h3>
            <button class="docs-modal-x" onclick="window.__docsCloseModal()">✕</button>
          </div>
          <div class="docs-modal-sub">Zaznaczono ${pickedDocs.length} ${pickedDocs.length===1?'dokument':pickedDocs.length<5?'dokumenty':'dokumentów'} — wybierz wspólną kategorię.</div>
          <div class="docs-modal-body">
            <div class="docs-cat-opts">
              <label class="docs-cat-opt">
                <input type="radio" name="__docs-bulk-cat-pick" value="__skip" checked>
                <div>
                  <div class="docs-cat-opt-lbl">⊘ Nie zmieniaj kategorii</div>
                  <div class="docs-cat-opt-desc">Pozostaw kategorię każdego dokumentu bez zmian (możesz nadal zmienić tylko flagę kluczowy poniżej).</div>
                </div>
              </label>
              ${opts.map(([id,lbl,desc]) => `
                <label class="docs-cat-opt">
                  <input type="radio" name="__docs-bulk-cat-pick" value="${id}">
                  <div>
                    <div class="docs-cat-opt-lbl">${lbl}</div>
                    <div class="docs-cat-opt-desc">${esc(desc)}</div>
                  </div>
                </label>
              `).join('')}
            </div>
            <div class="docs-cat-kluczowy" style="margin-top:8px">
              <label class="fld-label" style="margin:0 8px 0 0">★ Kluczowy:</label>
              <select id="__docs-bulk-kluczowy" class="fld-select" style="width:auto;min-width:140px">
                <option value="">— bez zmian —</option>
                <option value="true">tak — oznacz wszystkie</option>
                <option value="false">nie — usuń flagę z wszystkich</option>
              </select>
            </div>
            <div class="text-3 f-sm" style="margin-top:10px">Operacja działa na ${pickedDocs.length} dokumentach jednocześnie. Vault: jeden zapis per sprawa. Skaner: per upload.</div>
          </div>
          <div class="docs-modal-foot">
            <button class="btn ghost sm" onclick="window.__docsCloseModal()">Anuluj</button>
            <button class="btn gold sm" id="__docs-bulk-cat-save">Zastosuj do ${pickedDocs.length}</button>
          </div>
        </div>
      </div>`;
    showModal(html);
    document.getElementById('__docs-bulk-cat-save').addEventListener('click', async () => {
      const catPick = (document.querySelector('input[name="__docs-bulk-cat-pick"]:checked') || {}).value;
      const klPick = document.getElementById('__docs-bulk-kluczowy').value;
      const newCat = (catPick && catPick !== '__skip') ? catPick : null;
      const newKluczowy = klPick === 'true' ? true : klPick === 'false' ? false : null;
      if(newCat === null && newKluczowy === null){
        toast('Wybierz kategorię lub zmień flagę kluczowy', 'warn'); return;
      }
      const btn = document.getElementById('__docs-bulk-cat-save');
      btn.disabled = true; btn.textContent = 'Zapisuję…';
      try {
        const r = await saveBulkCategory(pickedDocs, newCat, newKluczowy);
        toast(`Zaktualizowano ${r.ok} ${r.ok===1?'dokument':r.ok<5?'dokumenty':'dokumentów'}${r.err?' ('+r.err+' błędów)':''}`, r.err ? 'warn' : 'ok');
        closeModal();
        STATE.picked.clear();
        await refresh(false);
      } catch(e){
        toast('Błąd: '+e.message, 'warn');
        btn.disabled = false; btn.textContent = 'Zastosuj';
      }
    });
  }

  // Batch save — grupuje per case (vault: jeden POST z całą tablicą), skaner: per item.
  async function saveBulkCategory(docs, newCat /*string|null*/, newKluczowy /*bool|null*/){
    const byCase = {};
    const skanerOps = [];
    for(const d of docs){
      if(d._src === 'skaner') skanerOps.push(d);
      else (byCase[d.case_id] = byCase[d.case_id] || []).push(d);
    }
    let ok = 0, err = 0;
    // Vault: per sprawa
    for(const caseId of Object.keys(byCase)){
      try {
        const v = await apiGet('/api/case/' + encodeURIComponent(caseId));
        if(!v || !Array.isArray(v.dokumenty)){ err += byCase[caseId].length; continue; }
        for(const d of byCase[caseId]){
          const idx = v.dokumenty.findIndex(x => x.id === d.id);
          if(idx < 0){ err++; continue; }
          if(newCat !== null) v.dokumenty[idx].cat = newCat;
          if(newKluczowy !== null) v.dokumenty[idx].kluczowy = !!newKluczowy;
          ok++;
        }
        await apiPost('/api/case/' + encodeURIComponent(caseId), { dokumenty: v.dokumenty });
      } catch(e){ console.warn('[docs] bulk vault', caseId, e); err += byCase[caseId].length; ok -= byCase[caseId].length; if(ok < 0) ok = 0; }
    }
    // Skaner: per upload
    for(const d of skanerOps){
      try {
        const patch = {};
        if(newCat !== null) patch['metadane.kategoria'] = newCat;
        if(newKluczowy !== null) patch['metadane.kluczowy'] = !!newKluczowy;
        await apiPost('/api/skaner/upload/' + encodeURIComponent(d.uid) + '/meta', patch);
        ok++;
      } catch(e){ console.warn('[docs] bulk skaner', d.uid, e); err++; }
    }
    return { ok, err };
  }

  function openPreview(d){
    // BLOK 1: inline PDF viewer w split-pane (zamiast nowej karty).
    // PDF i obrazy ładują się przez iframe; DOCX/inne — fallback do nowej karty (brak natywnego renderera).
    const ext = String(d.ext || '').toLowerCase();
    const inline = (ext === '.pdf' || ext === '.png' || ext === '.jpg' || ext === '.jpeg' || ext === '.gif' || ext === '.webp' || ext === '.txt' || ext === '.html' || ext === '.htm');
    if(inline){
      // Używamy _uid (case_folder:id) żeby uniknąć kolizji D-XX między sprawami
      STATE.previewDocId = String(d._uid || d.id);
      renderMain();
      return;
    }
    // Fallback dla DOCX/DOC/RTF — natywny viewer przeglądarki nie obsłuży, otwórz w nowej karcie
    window.open(d.url_view, '_blank', 'noopener');
  }
  function openDownload(d){
    const a = document.createElement('a');
    a.href = d.url_download;
    a.download = d.nazwa || ('dokument' + (d.ext||''));
    document.body.appendChild(a); a.click(); document.body.removeChild(a);
  }

  // ── Claude prompt menu ──────────────────────────────────────
  function openClaudeMenu(d){
    const opts = [
      ['summary',   'Streszczenie dokumentu', 'Wygenerowanie streszczenia 5-8 zdań — fakty, strony, podstawa prawna, znaczenie procesowe.'],
      ['analysis',  'Analiza prawna',          'Pełna analiza dokumentu: kwalifikacja, ocena, ryzyka, rekomendacje, podstawa prawna.'],
      ['ocr',       'OCR / ekstrakcja tekstu', 'Sytuacja gdy dokument to skan — proszę o przepisanie/uporządkowanie tekstu.'],
      ['extract',   'Wyekstrahuj kluczowe fakty', 'Lista bullet pointów: daty, kwoty, sygnatury, nazwiska, fakty bezsporne.'],
    ];
    const html = `
      <div class="docs-modal-back" onclick="if(event.target===this){window.__docsCloseModal()}">
        <div class="docs-modal">
          <div class="docs-modal-h">
            <h3>Prompt Claude.ai dla dokumentu</h3>
            <button class="docs-modal-x" onclick="window.__docsCloseModal()">✕</button>
          </div>
          <div class="docs-modal-sub">${esc(d.nazwa)}</div>
          <div class="docs-prompts">
            ${opts.map(([kind,lbl,desc]) => `
              <button class="docs-prompt-opt" data-kind="${kind}">
                <div class="docs-prompt-lbl">${lbl}</div>
                <div class="docs-prompt-desc">${desc}</div>
              </button>
            `).join('')}
          </div>
          <div class="docs-modal-foot">
            <span class="text-3 f-sm">Prompt skopiuje się do schowka, a Claude.ai otworzy się w nowej karcie. Po otrzymaniu odpowiedzi możesz wkleić wynik w „Edytuj streszczenie".</span>
          </div>
        </div>
      </div>`;
    showModal(html);
    document.querySelectorAll('.docs-prompt-opt').forEach(el => {
      el.addEventListener('click', async () => {
        const kind = el.dataset.kind;
        closeModal();
        await sendClaudePrompt(d, kind);
      });
    });
  }

  function buildPrompt(d, kind){
    const ctx = `Dokument: "${d.nazwa}"\n` +
                (d.case_sygn ? `Sprawa: ${d.case_sygn}\n` : '') +
                (d.case_klient ? `Klient: ${d.case_klient}\n` : '') +
                (d.cat ? `Kategoria: ${d.cat}\n` : '') +
                (d.data ? `Data dokumentu: ${d.data}\n` : '') +
                (d.org ? `Organ/autor: ${d.org}\n` : '') +
                (d.ocr_text ? `\n── Treść z OCR (odczytaj ją w całości) ──\n${d.ocr_text.slice(0, 12000)}` : '\n[Brak OCR w bazie — NIE opisuj dokumentu z nazwy pliku; otwórz i przeczytaj oryginał załączony do tej rozmowy. Jeśli go nie ma — poproś o załączenie i nie zmyślaj treści.]');
    const READ_RULE = 'ZASADA: pracuj na rzeczywistej TREŚCI dokumentu (powyżej lub z załącznika), nie na jego nazwie. Wpleć konkretny szczegół z wnętrza (data/kwota/nazwisko/sygnatura) na dowód odczytu.\n';
    const tasks = {
      summary:  READ_RULE + 'Zadanie: Sporządź **streszczenie dokumentu** w 5-8 zdaniach. Wskaż:\n- strony / autorów\n- przedmiot dokumentu\n- istotne daty, kwoty, sygnatury (przepisane z treści)\n- podstawę prawną (jeśli jest)\n- znaczenie procesowe / dlaczego ten dokument jest ważny.\nFormat: ZWIĘZŁY, BEZ NAGŁÓWKÓW — gotowy tekst do wklejenia jako streszczenie w bazie kancelaryjnej.',
      analysis: 'Zadanie: **Analiza prawna** tego dokumentu. Obejmij:\n1) kwalifikacja prawna (jaki to dokument, czyje stanowisko)\n2) ocena merytoryczna (mocne i słabe strony)\n3) ryzyka procesowe wynikające z tego dokumentu\n4) rekomendowane czynności (co zrobić w odpowiedzi)\n5) podstawa prawna (przepisy + orzecznictwo)\nFormat: pełna analiza ~600-1200 słów.',
      ocr:      'Zadanie: To skan dokumentu — proszę o **odczytanie i uporządkowanie treści**. Zachowaj strukturę (akapity, listy, tabele). Jeśli widzisz pieczęcie, podpisy lub znaki wodne — opisz je w nawiasach kwadratowych. Na końcu krótkie streszczenie 3-5 zdań.',
      extract:  'Zadanie: Wyekstrahuj **kluczowe fakty** z dokumentu w formie listy bullet pointów. Każda pozycja jeden fakt — daty, kwoty, sygnatury, nazwiska, oświadczenia stron, kwalifikacje prawne. Bez komentarza — same fakty.',
    };
    return ctx + '\n\n══════════════════════════════════════════\n' + tasks[kind] + '\n══════════════════════════════════════════\n';
  }

  // MOST: zamiast starego trybu „kopiuj prompt → Claude.ai → wklej ręcznie",
  // zlecamy pracę do skrzynki — watcher wykona ją przez silnik, a wynik wróci SAM
  // do aplikacji (artefakt sprawy + sync vault). To samo, co robią przyciski w
  // hub-case-sections.js (preset 'dokument', akcja ∈ ocr|streszczenie|analiza).
  async function sendClaudePrompt(d, kind){
    const akcjaMap = { summary:'streszczenie', analysis:'analiza', ocr:'ocr', extract:'analiza' };
    const akcja = akcjaMap[kind] || 'streszczenie';
    const cf = d.case_folder || d.case_id || '';
    if(!cf){ toast('Dokument nie jest przypisany do sprawy — przypisz go najpierw do sprawy, wtedy Claude go opracuje.', 'warn'); return; }
    const enq = window.enqueueMostJobZUwagami || window.enqueueMostJob;
    if(typeof enq !== 'function'){ toast('Most niedostępny (hub-silnik.js nie załadowany).', 'warn'); return; }
    try {
      await enq(cf, 'dokument', { dokument: d.id, nazwa: d.nazwa, akcja: akcja }, false,
                'Dokument „'+(d.nazwa||'')+'" — '+akcja);
      toast('✓ Zlecono Claude przez most (akcja: '+akcja+'). Wynik pojawi się sam — nic nie trzeba wklejać.', 'ok');
      if(typeof window.mostStartPolling === 'function') window.mostStartPolling();
    } catch(e){
      toast('Błąd zlecenia do mostu: '+(e && e.message || e), 'warn');
    }
  }

  // ── Przypisanie do sprawy (skaner) ──────────────────────────
  function openAssignDialog(d){
    if(d._src !== 'skaner'){ toast('Tylko uploady ze skanera można przypisywać tym narzędziem', 'warn'); return; }
    const opts = STATE.cases.map(c => {
      const lbl = (c.sygnatura && c.sygnatura.indexOf('uzupe')<0 ? c.sygnatura + ' · ' : '') + (c.klient || c.folder);
      return `<option value="${esc(c.folder)}">${esc(lbl)}</option>`;
    }).join('');
    const html = `
      <div class="docs-modal-back" onclick="if(event.target===this){window.__docsCloseModal()}">
        <div class="docs-modal">
          <div class="docs-modal-h">
            <h3>Przypisz dokument do sprawy</h3>
            <button class="docs-modal-x" onclick="window.__docsCloseModal()">✕</button>
          </div>
          <div class="docs-modal-sub">${esc(d.nazwa)}</div>
          <div class="docs-modal-body">
            <label class="fld-label">Sprawa docelowa</label>
            <select id="__docs-assign-case" class="fld-select">
              <option value="">— wybierz sprawę —</option>
              ${opts}
            </select>
            <label class="fld-label" style="margin-top:14px">Konwersja (opcjonalnie)</label>
            <select id="__docs-assign-conv" class="fld-select">
              <option value="">Bez konwersji — kopiuj plik 1:1</option>
              <option value="pdf">Konwertuj na PDF</option>
              <option value="pdf_cover">PDF + strona tytułowa z metadanymi</option>
            </select>
            <label style="display:flex;gap:8px;align-items:center;cursor:pointer;margin-top:14px">
              <input type="checkbox" id="__docs-assign-keep"> <span>Zachowaj plik w repo skanera (kopia, nie przenoś)</span>
            </label>
          </div>
          <div class="docs-modal-foot">
            <button class="btn ghost sm" onclick="window.__docsCloseModal()">Anuluj</button>
            <button class="btn gold sm" id="__docs-assign-go">Przypisz</button>
          </div>
        </div>
      </div>`;
    showModal(html);
    document.getElementById('__docs-assign-go').addEventListener('click', async () => {
      const caseFolder = document.getElementById('__docs-assign-case').value;
      const conv = document.getElementById('__docs-assign-conv').value;
      const keep = document.getElementById('__docs-assign-keep').checked;
      if(!caseFolder){ toast('Wybierz sprawę', 'warn'); return; }
      const c = STATE.cases.find(x => x.folder === caseFolder);
      const caseId = c ? c.id : caseFolder;
      try {
        const r = await apiPost('/api/skaner/upload/' + encodeURIComponent(d.uid) + '/assign',
          { case_id: caseId, convert_to: conv || undefined, keep_in_repo: keep });
        toast('Dokument przypisany do sprawy', 'ok');
        closeModal();
        await refresh(true);  // reindex
      } catch(e){
        toast('Nie udało się przypisać: '+e.message, 'warn');
      }
    });
  }

  // ── Usunięcie dokumentu ─────────────────────────────────────
  // Vault: DELETE /api/case/{id}/document/{docId} → plik trafia do _backups/, wpis znika z vault.
  // Skaner: DELETE /api/skaner/upload/{id} → plik trwale kasowany z repo skanera.
  async function deleteDoc(d){
    if(d._src === 'skaner'){
      if(!confirm(`Usunąć „${d.nazwa}" z repozytorium skanera?\n\nOperacja nieodwracalna — plik zostanie skasowany.`)) return;
      try {
        await apiDelete('/api/skaner/upload/' + encodeURIComponent(d.uid));
        toast('Usunięto z repo skanera', 'ok');
        await refresh(false);
      } catch(e){ toast('Błąd: '+e.message, 'warn'); }
      return;
    }
    // Vault
    if(!d.case_id){ toast('Brak case_id w dokumencie', 'warn'); return; }
    if(!confirm(`Usunąć „${d.nazwa}" ze sprawy „${d.case_sygn || d.case_folder}"?\n\nPlik zostanie przeniesiony do _backups/ (bezpieczna kopia po stronie serwera). Wpis zostanie usunięty z vault.`)) return;
    try {
      await apiDelete('/api/case/' + encodeURIComponent(d.case_id) + '/document/' + encodeURIComponent(d.id));
      toast('Dokument usunięty (plik w _backups)', 'ok');
      await refresh(false);
    } catch(e){ toast('Nie udało się usunąć: '+e.message, 'warn'); }
  }

  // ── OCR — działa dla obu źródeł (skaner upload + vault doc)
  // - Skaner: POST /api/skaner/upload/{uid}/ocr (jak było)
  // - Vault:  POST /api/case/{case_id}/document/{doc_id}/ocr (NOWY endpoint, sidecar .ocr.txt obok pliku)
  const OCR_UNSUPPORTED = ['.doc', '.docx', '.odt', '.rtf', '.xlsx', '.xls', '.pptx', '.ppt', '.txt', '.csv'];
  async function runOcr(d){
    const ext = String(d.ext || '').toLowerCase();
    if(OCR_UNSUPPORTED.includes(ext)){
      const fmtMap = { '.docx': 'Word (.docx)', '.doc': 'Word (.doc)', '.odt': 'OpenDocument (.odt)', '.rtf': 'RTF', '.xlsx': 'Excel', '.xls': 'Excel', '.pptx': 'PowerPoint', '.ppt': 'PowerPoint', '.txt': 'plik tekstowy (.txt)', '.csv': 'CSV' };
      toast(`Format ${fmtMap[ext] || ext} nie obsługuje OCR. Skonwertuj dokument do PDF i spróbuj ponownie.`, 'warn');
      return;
    }
    if(ext && !OCR_EXTS.includes(ext)){
      toast(`Format ${ext} nie jest obsługiwany przez OCR. Obsługiwane: PDF, JPG, PNG, TIFF.`, 'warn');
      return;
    }
    const url = d._src === 'skaner'
      ? '/api/skaner/upload/' + encodeURIComponent(d.uid) + '/ocr'
      : '/api/case/' + encodeURIComponent(d.case_id) + '/document/' + encodeURIComponent(d.id) + '/ocr';
    toast('Uruchamiam OCR (Tesseract pol+eng) — może potrwać dla wielostronicowych PDFów…', 'info');
    try {
      const r = await apiPost(url, { lang: 'pol+eng', save_sidecar: true });
      if(r && r.success){
        const sc = r.sidecar ? ' · sidecar zapisany' : '';
        toast(`OCR zakończony (${r.method||'?'}, ${r.text_length||0} zn., ${r.pages||1} stron${sc})`, 'ok');
        await refresh(false);
      } else {
        toast('OCR niepowodzenie: ' + (r?.error || 'nieznany błąd'), 'warn');
      }
    } catch(e){ toast('Błąd OCR: '+e.message, 'warn'); }
  }

  // ── Edycja streszczenia (zapis do vault/meta) ──────────────
  function openSummaryEditor(d){
    const html = `
      <div class="docs-modal-back" onclick="if(event.target===this){window.__docsCloseModal()}">
        <div class="docs-modal docs-modal-wide">
          <div class="docs-modal-h">
            <h3>Streszczenie dokumentu</h3>
            <button class="docs-modal-x" onclick="window.__docsCloseModal()">✕</button>
          </div>
          <div class="docs-modal-sub">${esc(d.nazwa)} ${d.case_sygn ? '· '+esc(d.case_sygn) : ''}</div>
          <div class="docs-modal-body">
            <label class="fld-label">Streszczenie (wkleisz tu odpowiedź Claude.ai lub wpisz ręcznie)</label>
            <textarea id="__docs-summary-text" class="fld-input" style="min-height:220px;font:400 var(--dn-fs-base)/1.55 'Inter',system-ui;resize:vertical">${esc(d.streszczenie || '')}</textarea>
            <div class="text-3 f-sm" style="margin-top:8px">Dla dokumentów z akt sprawy zapis idzie do <code>vault.cases[].dokumenty[].streszczenie</code> (deep-merge). Dla uploadów skanera — do <code>metadane.streszczenie</code>.</div>
          </div>
          <div class="docs-modal-foot">
            <button class="btn ghost sm" onclick="window.__docsCloseModal()">Anuluj</button>
            <button class="btn ghost sm" id="__docs-summary-claude">Wygeneruj via Claude</button>
            <button class="btn gold sm" id="__docs-summary-save">Zapisz streszczenie</button>
          </div>
        </div>
      </div>`;
    showModal(html);
    document.getElementById('__docs-summary-claude').addEventListener('click', async () => {
      await sendClaudePrompt(d, 'summary');
    });
    document.getElementById('__docs-summary-save').addEventListener('click', async () => {
      const text = document.getElementById('__docs-summary-text').value.trim();
      try {
        await saveSummary(d, text);
        toast('Streszczenie zapisane', 'ok');
        closeModal();
        await refresh(false);
        STATE.expanded.add(String(d._uid || d.id));
      } catch(e){
        toast('Nie udało się zapisać: '+e.message, 'warn');
      }
    });
  }

  async function saveSummary(d, text){
    if(d._src === 'skaner'){
      await apiPost('/api/skaner/upload/' + encodeURIComponent(d.uid) + '/meta',
        { 'metadane.streszczenie': text });
      return;
    }
    // Vault: deep-merge cases[].dokumenty[id].streszczenie
    if(!d.case_id){ throw new Error('Dokument nie ma przypisanej sprawy'); }
    const patch = {
      dokumenty: [ { id: d.id, streszczenie: text } ]
    };
    // /api/case/{id}/merge robi deep merge — ale tablice trzeba traktować ostrożnie.
    // Lepiej wykorzystać dedykowany endpoint append/dokumenty z patchem po id — ale serwer
    // ma tylko POST /api/case/{id}/append/{field}. Streszczenie aktualizujemy ręcznie:
    // pobierz, podmień, zapisz przez /api/case/{id}.
    const v = await apiGet('/api/case/' + encodeURIComponent(d.case_id));
    if(!v || !Array.isArray(v.dokumenty)) throw new Error('Sprawa nie znaleziona w vault');
    const idx = v.dokumenty.findIndex(x => x.id === d.id);
    if(idx < 0) throw new Error('Dokument '+d.id+' nie znaleziony w sprawie');
    v.dokumenty[idx].streszczenie = text;
    await apiPost('/api/case/' + encodeURIComponent(d.case_id), { dokumenty: v.dokumenty });
  }

  // ── Upload nowych plików ────────────────────────────────────
  async function handleUpload(files){
    if(!files || !files.length) return;
    toast(`Wgrywam ${files.length} ${files.length===1?'plik':'plików'}…`, 'info');
    let ok = 0, fail = 0;
    for(const f of files){
      try {
        const buf = await f.arrayBuffer();
        const r = await fetch(API + '/api/skaner/upload', {
          method: 'POST',
          headers: { 'Content-Type': f.type || 'application/octet-stream', 'X-Filename': encodeURIComponent(f.name) },
          body: buf
        });
        if(!r.ok){ fail++; continue; }
        ok++;
      } catch(e){ fail++; console.warn('[docs] upload', f.name, e); }
    }
    if(ok) toast(`Wgrano ${ok} ${ok===1?'plik':'plików'}${fail?', '+fail+' błędów':''}`, ok ? 'ok' : 'warn');
    else toast(`Upload nieudany (${fail} błędów)`, 'warn');
    await refresh(false);
  }

  // ═════════════════════════════════════════════════════════════
  //  STRESZCZENIA ZBIORCZE — prompt + parser + batch save
  //  ─────────────────────────────────────────────────────────────
  //  Format odpowiedzi Claude (separator MUSI być na osobnej linii):
  //
  //      == DOK ID: D-01 ==
  //      [streszczenie 5-8 zdań]
  //
  //      == DOK ID: D-02 ==
  //      [streszczenie 5-8 zdań]
  //
  //  Parser dzieli odpowiedź po regexie i mapuje ID → tekst.
  // ═════════════════════════════════════════════════════════════
  function docsInCase(caseFolder){
    return STATE.docs.filter(d => d.case_folder === caseFolder);
  }

  function buildBatchPrompt(caseFolder, opts){
    const c = STATE.cases.find(x => x.folder === caseFolder);
    const docs = docsInCase(caseFolder);
    const filtered = opts.onlyMissing ? docs.filter(d => !d.streszczenie || !d.streszczenie.trim()) : docs;

    if(!filtered.length) return null;

    const header = [
      `KONTEKST:`,
      `Sprawa: "${c ? (c.sygnatura || c.folder) : caseFolder}"`,
      c && c.klient ? `Klient: ${c.klient}` : '',
      c && c.rodzaj ? `Rodzaj: ${c.rodzaj}` : '',
      `Folder akt: ${caseFolder}`,
      `Liczba dokumentów do streszczenia: ${filtered.length}${opts.onlyMissing ? ' (tylko brakujące streszczenia)' : ' (wszystkie)'}`,
    ].filter(Boolean).join('\n');

    const list = filtered.map(d => {
      const meta = [
        d.cat ? `kat: ${d.cat}` : '',
        d.data ? `data: ${d.data}` : '',
        d.org ? `organ: ${d.org}` : '',
        d.kluczowy ? '★ KLUCZOWY' : '',
      ].filter(Boolean).join(' · ');
      // Limit treści per dokument: 6000 zn. (poprzednio 1500 — za mało dla pism wielostronicowych,
      // przez co model dostawał urywek i zjeżdżał na streszczanie z nazwy). Większy fragment = rzetelniejsze streszczenie.
      const OCR_LIMIT = 6000;
      const ocrInfo = d.ocr_text && d.ocr_text.trim()
        ? `\n   TREŚĆ (OCR ${d.ocr_text.length} zn.): ${d.ocr_text.slice(0, OCR_LIMIT).replace(/\s+/g,' ').trim()}${d.ocr_text.length > OCR_LIMIT ? '… [dalsza treść obcięta — jeśli potrzeba, odczytaj pełny plik z załączników/Projektu]' : ''}`
        : '\n   [BRAK OCR w bazie — NIE streszczaj z nazwy pliku; otwórz i przeczytaj plik z załączników/Projektu Claude, a jeśli go nie ma — oznacz brak wglądu w treść]';
      return `[${d.id}] ${d.nazwa}\n   ${meta}${ocrInfo}`;
    }).join('\n\n');

    const tplExample = filtered.slice(0, 2).map(d => `== DOK ID: ${d.id} ==\n[tutaj streszczenie 5-8 zdań]\n`).join('\n');

    return `${header}

══════════════════════════════════════════
DOKUMENTY DO STRESZCZENIA (${filtered.length}):
══════════════════════════════════════════
${list}

══════════════════════════════════════════
ZADANIE:
══════════════════════════════════════════
ZASADA NACZELNA — RZECZYWISTY ODCZYT: streszczenie MUSI wynikać z faktycznie przeczytanej
TREŚCI dokumentu (z pola TREŚĆ OCR powyżej albo z pliku załączonego do tej rozmowy / Projektu
Claude). ZAKAZ streszczania na podstawie samej NAZWY pliku — to najczęstszy błąd, którego masz
nie popełnić. Jeśli przy dokumencie jest treść OCR — oprzyj streszczenie wyłącznie na niej.
Jeśli treści brak w prompcie, a plik jest w załącznikach/Projekcie — OTWÓRZ go i przeczytaj.

Dla KAŻDEGO z powyższych ${filtered.length} dokumentów sporządź streszczenie 5-8 zdań oparte na treści.
Wskaż KONKRETNIE (przepisane z treści, nie ogólnikowo): strony / autorów, przedmiot pisma,
istotne daty, kwoty i sygnatury, podstawę prawną powołaną w dokumencie, znaczenie procesowe.
Na DOWÓD odczytu wpleć w streszczenie co najmniej jeden konkretny szczegół z wnętrza dokumentu
(data / kwota / nazwisko / numer / cytat), którego NIE da się zgadnąć z nazwy pliku.
Tylko gdy treści naprawdę nie ma (brak OCR i pliku niezałączonego) — rozpocznij streszczenie od:
"[BRAK WGLĄDU W TREŚĆ — plik nieodczytany, wymaga OCR lub załączenia]" i nie zmyślaj zawartości.

══════════════════════════════════════════
FORMAT ODPOWIEDZI — KRYTYCZNE:
══════════════════════════════════════════
Użyj DOKŁADNIE poniższego formatu. Separator "== DOK ID: <ID> ==" MUSI być na osobnej linii,
BEZ żadnych dodatkowych znaków (gwiazdek, hashtagów, cudzysłowów). Aplikacja parsuje odpowiedź
regexem i wymaga DOKŁADNEGO formatu, by przypisać streszczenie do właściwego pliku.

Przykład poprawnej struktury:

${tplExample}
(itd. dla wszystkich ${filtered.length} dokumentów — w tej samej kolejności co lista wyżej)

NIE pomijaj żadnego dokumentu. NIE łącz kilku dokumentów w jednym bloku. NIE dodawaj nagłówków
między blokami. Każdy dokument = jeden blok z separatorem == DOK ID: X ==.
`;
  }

  function parseBatchResponse(text, caseFolder){
    // Dziel na bloki po separatorze. Kanon: `== DOK ID: X ==` na osobnej linii,
    // ale parser toleruje warianty, którymi Claude potrafi ozdobić odpowiedź:
    //   ## == DOK ID: D-01 ==   |  **DOK ID: D-01**  |  DOK ID: D-01
    //   ### D-01 — nazwa dokumentu   |  **D-01 — nazwa**
    const re = new RegExp(
      '^(?:'
      + '[#>\\s]*[*_~`]*=*\\s*DOK\\s*ID\\s*[:\\-–—]\\s*([A-Za-z0-9._\\-]+)[\\s=*_~`#]*'   // DOK ID: X (dowolne dekoracje)
      + '|#{1,6}\\s*[*_]*\\s*(D-?\\d+[a-zA-Z]?)\\b[^\\n]*'                                  // ### D-01 — nazwa
      + '|\\*\\*\\s*(D-?\\d+[a-zA-Z]?)\\s*[—\\-–:][^\\n]*\\*\\*'                            // **D-01 — nazwa**
      + ')\\s*$', 'gm');
    const parts = [];
    let last = null;
    let m;
    while((m = re.exec(text)) !== null){
      const id = (m[1] || m[2] || m[3] || '').trim();
      if(!id) continue;
      if(last) last.end = m.index;
      last = { id, start: m.index + m[0].length, end: text.length };
      parts.push(last);
    }
    if(!parts.length) return { matched: [], unmatched: [], skipped: [] };

    const docs = docsInCase(caseFolder);
    const byId = {};
    const byIdNorm = {};
    const norm = s => String(s||'').toLowerCase().replace(/[^a-z0-9]/g,'');
    docs.forEach(d => { byId[String(d.id).toLowerCase()] = d; byIdNorm[norm(d.id)] = d; });

    const matched = [];
    const unmatched = [];
    for(const p of parts){
      const summary = text.slice(p.start, p.end).trim();
      if(!summary) continue;
      const key = String(p.id).toLowerCase();
      const doc = byId[key] || byIdNorm[norm(p.id)];
      if(doc){
        matched.push({ doc, summary });
      } else {
        unmatched.push({ id: p.id, summary: summary.slice(0,120) });
      }
    }
    const matchedIds = new Set(matched.map(x => String(x.doc.id).toLowerCase()));
    const skipped = docs.filter(d => !matchedIds.has(String(d.id).toLowerCase())).map(d => d.id);
    return { matched, unmatched, skipped };
  }

  async function saveBatchSummaries(matched){
    // Grupuj po case_id (vault: jeden POST z całą tablicą)
    const byCase = {};
    const skanerOps = [];
    for(const { doc, summary } of matched){
      if(doc._src === 'skaner'){
        skanerOps.push({ doc, summary });
      } else {
        const key = doc.case_id;
        if(!byCase[key]) byCase[key] = [];
        byCase[key].push({ doc, summary });
      }
    }
    let okCount = 0, errCount = 0;
    // Vault: per sprawa — pobierz, zaktualizuj wszystkie, zapisz raz
    for(const caseId of Object.keys(byCase)){
      try{
        const v = await apiGet('/api/case/' + encodeURIComponent(caseId));
        if(!v || !Array.isArray(v.dokumenty)){ errCount += byCase[caseId].length; continue; }
        for(const { doc, summary } of byCase[caseId]){
          const idx = v.dokumenty.findIndex(x => x.id === doc.id);
          if(idx >= 0){ v.dokumenty[idx].streszczenie = summary; okCount++; }
          else errCount++;
        }
        await apiPost('/api/case/' + encodeURIComponent(caseId), { dokumenty: v.dokumenty });
      } catch(e){ console.warn('[docs] batch vault save', caseId, e); errCount += byCase[caseId].length; }
    }
    // Skaner: per upload
    for(const { doc, summary } of skanerOps){
      try{
        await apiPost('/api/skaner/upload/' + encodeURIComponent(doc.uid) + '/meta', { 'metadane.streszczenie': summary });
        okCount++;
      } catch(e){ console.warn('[docs] batch skaner save', doc.uid, e); errCount++; }
    }
    return { okCount, errCount };
  }

  function openBatchSummaryDialog(caseFolder){
    const c = STATE.cases.find(x => x.folder === caseFolder);
    const docs = docsInCase(caseFolder);
    const missing = docs.filter(d => !d.streszczenie || !d.streszczenie.trim()).length;
    const titleSygn = c ? (c.sygnatura || c.folder) : caseFolder;

    const html = `
      <div class="docs-modal-back" onclick="if(event.target===this){window.__docsCloseModal()}">
        <div class="docs-modal docs-modal-wide">
          <div class="docs-modal-h">
            <h3 style="display:flex;align-items:center;gap:8px"><svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="var(--gold-dark,#7a5c1e)" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3l1.9 5.1L19 10l-5.1 1.9L12 17l-1.9-5.1L5 10l5.1-1.9z"/><path d="M19 15l.8 2.2L22 18l-2.2.8L19 21l-.8-2.2L16 18l2.2-.8z"/></svg>Streszczenia zbiorcze całej sprawy</h3>
            <button class="docs-modal-x" onclick="window.__docsCloseModal()">✕</button>
          </div>
          <div class="docs-modal-sub">${esc(titleSygn)} · ${docs.length} dokumentów (${missing} bez streszczenia)</div>
          <div class="docs-modal-body">
            <div class="docs-batch-step">
              <div class="docs-batch-step-h"><span class="docs-batch-step-num">1</span> Zleć streszczenia Claude (Danaco Most — praca w tle)</div>
              <label style="display:flex;gap:8px;align-items:center;cursor:pointer;margin:8px 0 12px">
                <input type="checkbox" id="__docs-batch-onlymissing" ${missing>0?'checked':''}>
                <span>Tylko brakujące streszczenia (${missing}) — jeśli odznaczone, zlecenie obejmuje wszystkie ${docs.length}</span>
              </label>
              <div class="text-3 f-sm" style="margin-bottom:10px">Zlecenie trafia do skrzynki Danaco Most. Claude (watcher w tle albo „obsłuż skrzynkę HUB") czyta treść każdego dokumentu narzędziami silnika i zapisuje wynik jako artefakt sprawy. Po wykonaniu wróć tutaj i kliknij „Wczytaj wynik" — streszczenia przypiszą się do plików.</div>
              <div style="display:flex;gap:8px;flex-wrap:wrap">
                <button class="btn gold" id="__docs-batch-zlec" style="display:inline-flex;align-items:center;gap:7px"><svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M22 2L11 13"/><polygon points="22 2 15 22 11 13 2 9 22 2"/></svg>Zleć Claude w tle</button>
                <button class="btn ghost" id="__docs-batch-genprompt" title="Stary tryb ręczny: skopiuj prompt, wklej w Claude.ai, odpowiedź wklej w kroku 2" style="display:inline-flex;align-items:center;gap:7px"><svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M16 4h2a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h2"/><rect x="8" y="2" width="8" height="4" rx="1" ry="1"/></svg>Tryb ręczny (prompt do Claude.ai)</button>
              </div>
            </div>

            <div class="docs-batch-sep"></div>

            <div class="docs-batch-step">
              <div class="docs-batch-step-h"><span class="docs-batch-step-num">2</span> Odbierz wynik i zapisz</div>
              <div style="display:flex;gap:8px;flex-wrap:wrap;margin:8px 0 10px">
                <button class="btn gold sm" id="__docs-batch-wczytaj" style="display:inline-flex;align-items:center;gap:7px"><svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" y1="15" x2="12" y2="3"/></svg>Wczytaj wynik Claude (artefakt streszczeń)</button>
                <span class="text-3 f-sm" style="align-self:center">albo wklej odpowiedź ręcznie poniżej</span>
              </div>
              <textarea id="__docs-batch-response" class="fld-input" style="min-height:280px;font:400 var(--dn-fs-sm)/1.55 'JetBrains Mono',Consolas,monospace;resize:vertical" placeholder="Treść z separatorami == DOK ID: X == — wczytana z artefaktu Claude albo wklejona ręcznie. Aplikacja podzieli ją i przypisze streszczenie do każdego pliku…"></textarea>
              <div id="__docs-batch-preview" class="docs-batch-preview" style="display:none"></div>
            </div>
          </div>
          <div class="docs-modal-foot">
            <button class="btn ghost sm" onclick="window.__docsCloseModal()">Anuluj</button>
            <button class="btn ghost sm" id="__docs-batch-parse">Sprawdź podział</button>
            <button class="btn gold sm" id="__docs-batch-save" disabled>Zapisz streszczenia</button>
          </div>
        </div>
      </div>`;
    showModal(html);

    const onlyMissingEl = document.getElementById('__docs-batch-onlymissing');
    const respEl = document.getElementById('__docs-batch-response');
    const previewEl = document.getElementById('__docs-batch-preview');
    const saveBtn = document.getElementById('__docs-batch-save');
    let lastParsed = null;

    document.getElementById('__docs-batch-genprompt').addEventListener('click', async () => {
      const prompt = buildBatchPrompt(caseFolder, { onlyMissing: onlyMissingEl.checked });
      if(!prompt){ toast('Brak dokumentów do streszczenia', 'warn'); return; }
      try {
        await navigator.clipboard.writeText(prompt);
        toast('Prompt skopiowany — wklej w Claude.ai', 'ok');
      } catch(e){
        const ta = document.createElement('textarea');
        ta.value = prompt; ta.style.position='fixed'; ta.style.left='-9999px';
        document.body.appendChild(ta); ta.select(); document.execCommand('copy'); document.body.removeChild(ta);
        toast('Prompt skopiowany (fallback) — wklej w Claude.ai', 'ok');
      }
      setTimeout(() => window.open('https://claude.ai/new', '_blank', 'noopener'), 200);
    });

    // Nowy obieg: zlecenie 'streszczenia' do skrzynki DanacoMost.
    document.getElementById('__docs-batch-zlec').addEventListener('click', () => {
      const tylkoBrakujace = !!onlyMissingEl.checked;
      const wybrane = (tylkoBrakujace ? docs.filter(d => !d.streszczenie || !d.streszczenie.trim()) : docs)
        .map(d => ({id: String(d.id), nazwa: d.nazwa || ''}));
      if(!wybrane.length){ toast('Brak dokumentów do streszczenia', 'warn'); return; }
      // Czekaj do 5 s na moduł mostu zamiast kazać użytkownikowi odświeżać stronę
      // (wyścig kolejności ładowania skryptów przy starcie).
      let proby = 0;
      (function wyslij(){
        if(typeof window.enqueueMostJob === 'function'){
          window.enqueueMostJob(caseFolder, 'streszczenia',
            {tylko_brakujace: tylkoBrakujace, dokumenty: wybrane});
          toast('Zlecenie streszczeń (' + wybrane.length + ' dok.) w skrzynce Danaco Most — po wykonaniu kliknij „Wczytaj wynik".', 'ok');
          if(typeof window.mostStartPolling === 'function') window.mostStartPolling();
          return;
        }
        if(++proby > 25){ toast('Moduł mostu (hub-silnik.js) nie załadował się — odśwież stronę', 'warn'); return; }
        setTimeout(wyslij, 200);
      })();
    });

    // Odbiór wyniku: najnowszy artefakt streszczeń → textarea → auto-podział.
    document.getElementById('__docs-batch-wczytaj').addEventListener('click', async () => {
      const cid = encodeURIComponent((c && (c.id || c.sygnatura)) || caseFolder);
      try {
        const r = await fetch('/api/case/' + cid + '/artefakty', {cache:'no-store'});
        const data = r.ok ? await r.json() : {artefakty:[]};
        const art = (data.artefakty || []).find(a =>
          /streszczen/i.test((a.agent||'') + ' ' + (a.title||'') + ' ' + (a.preset_label||'')));
        if(!art || !art.plik_md){
          toast('Brak artefaktu streszczeń. Zleć w kroku 1 i poczekaj na wykonanie (status w modalu silnika).', 'warn'); return;
        }
        const rr = await fetch('/api/case/' + cid + '/artefakt-file?p=' + encodeURIComponent(art.plik_md), {cache:'no-store'});
        if(!rr.ok){ toast('Błąd odczytu artefaktu (' + rr.status + ')', 'warn'); return; }
        respEl.value = await rr.text();
        toast('Wczytano artefakt „' + (art.title || art.agent) + '" (v' + (art.wersja||'?') + ') — sprawdzam podział…', 'ok');
        document.getElementById('__docs-batch-parse').click();
      } catch(e){ toast('Błąd: ' + e.message, 'warn'); }
    });

    document.getElementById('__docs-batch-parse').addEventListener('click', () => {
      const text = respEl.value || '';
      if(!text.trim()){ toast('Najpierw wklej odpowiedź Claude', 'warn'); return; }
      const r = parseBatchResponse(text, caseFolder);
      lastParsed = r;
      previewEl.style.display = 'block';
      previewEl.innerHTML = `
        <div class="docs-batch-preview-stats">
          <span class="docs-batch-stat ok">✓ Rozpoznano: ${r.matched.length}</span>
          ${r.unmatched.length ? `<span class="docs-batch-stat warn">⚠ Nieznane ID: ${r.unmatched.length}</span>` : ''}
          ${r.skipped.length ? `<span class="docs-batch-stat info">⊘ Pominięte: ${r.skipped.length}</span>` : ''}
        </div>
        ${r.matched.length ? `<div class="docs-batch-preview-list">${r.matched.slice(0,8).map(x => `
          <div class="docs-batch-preview-item">
            <span class="docs-batch-preview-id">${esc(x.doc.id)}</span>
            <span class="docs-batch-preview-name">${esc(x.doc.nazwa.slice(0,40))}</span>
            <span class="docs-batch-preview-len">${x.summary.length} zn.</span>
          </div>`).join('')}${r.matched.length > 8 ? `<div class="docs-batch-preview-more">+ ${r.matched.length - 8} więcej</div>` : ''}</div>` : ''}
        ${r.unmatched.length ? `<div class="docs-batch-preview-warn">Nieznane ID (zignorowane): ${r.unmatched.map(u => esc(u.id)).join(', ')}</div>` : ''}
        ${r.skipped.length && r.matched.length ? `<div class="docs-batch-preview-info">Dokumenty bez odpowiedzi w odpowiedzi Claude: ${r.skipped.slice(0,12).map(esc).join(', ')}${r.skipped.length > 12 ? ` (+${r.skipped.length-12})` : ''}</div>` : ''}
      `;
      saveBtn.disabled = r.matched.length === 0;
    });

    saveBtn.addEventListener('click', async () => {
      if(!lastParsed || !lastParsed.matched.length){ toast('Najpierw kliknij „Sprawdź podział"', 'warn'); return; }
      saveBtn.disabled = true; saveBtn.textContent = 'Zapisuję…';
      try {
        const r = await saveBatchSummaries(lastParsed.matched);
        toast(`Zapisano ${r.okCount} streszczeń${r.errCount?' ('+r.errCount+' błędów)':''}`, r.errCount ? 'warn' : 'ok');
        closeModal();
        await refresh(false);
        // Rozwiń wszystkie streszczenia żeby były widoczne od razu
        lastParsed.matched.forEach(x => STATE.expanded.add(String(x.doc._uid || x.doc.id)));
        renderMain();
      } catch(e){
        toast('Błąd zapisu: '+e.message, 'warn');
        saveBtn.disabled = false; saveBtn.textContent = 'Zapisz streszczenia';
      }
    });
  }

  // ─── Modal helpers ──────────────────────────────────────────
  function showModal(html){
    let h = document.getElementById('__docs-modal-host');
    if(!h){ h = document.createElement('div'); h.id = '__docs-modal-host'; document.body.appendChild(h); }
    h.innerHTML = html;
  }
  function closeModal(){
    const h = document.getElementById('__docs-modal-host');
    if(h) h.innerHTML = '';
  }
  window.__docsCloseModal = closeModal;

  // Liczniki sidebara: „Akta spraw" = dokumenty PRZYPISANE do spraw, „Dokumenty" = NIEPRZYPISANE
  // (skaner bez sprawy). hub-edytor.js (produkcja) myli je (docs=total ~1433, akta=0) — korygujemy
  // z STATE.docs. Redesign-safe: nie dotykamy pliku produkcyjnego, tylko nadpisujemy wartości badge'y.
  function updateSidebarDocCounts(){
    if(!STATE.docs || !STATE.docs.length) return;  // jeszcze nie załadowano — nie nadpisuj na 0
    const real = STATE.docs.filter(d => !String(d.nazwa || '').toLowerCase().endsWith('.ocr.txt'));
    const assigned = real.filter(d => d.case_folder).length;
    const unassigned = real.filter(d => d._src === 'skaner' && !d.case_folder).length;
    const a = document.getElementById('sb-cnt-akta'); if(a) a.textContent = assigned;
    const u = document.getElementById('sb-cnt-docs'); if(u) u.textContent = unassigned;
  }
  window.__docsUpdateSidebarCounts = updateSidebarDocCounts;

  // ─── Refresh całości ────────────────────────────────────────
  // Używany przez globalny widok #akta — przywraca też domyślny target ('docs-main')
  // żeby renderMain trafił do globalnego widoku (a nie do per-case).
  async function refresh(doReindex){
    if(doReindex){
      try { await apiPost('/api/reindex', {}); } catch(e){ window.__danacoUsterka && window.__danacoUsterka(e, 'hub-docs.redesign.js:2398'); }
    }
    _ocrLazyLoaded = false; // świeże STATE.docs (bez treści OCR) — pozwól doczytać ją ponownie
    const data = await loadAll();
    STATE.docs = data.docs;
    STATE.cases = data.cases;
    STATE.targetMainId = 'docs-main';
    renderNav();
    renderMain();
    // Odśwież badge'y w sidebarze
    try { if(typeof window.__odswiezCounters === 'function') window.__odswiezCounters(); } catch(e){ window.__danacoUsterka && window.__danacoUsterka(e, 'hub-docs.redesign.js:2408'); }
    try { updateSidebarDocCounts(); } catch(e){ window.__danacoUsterka && window.__danacoUsterka(e, 'hub-docs.redesign.js:2409'); }
    // Lista już widoczna — treść OCR doczytaj w tle (nie blokuje otwarcia widoku).
    _loadOcrTextLazy();
  }

  // ─── Bootstrap repo dla sekcji #akta ────────────────────────
  /* ═════════════════════════════════════════════════════════════
     REDESIGN (handoff "design_handoff_redesign_css") — re-skin widoku
     GLOBALNEGO repo #akta do układu referencji. Per-sprawa (#akta-sprawy),
     viewer i cała logika danych/akcji pozostają nietknięte.
     Aktywne tylko w hub-docs.redesign.js (ładowany przez DanacoHub.redesign.html).
     ═════════════════════════════════════════════════════════════ */
  const _RIC = {
    file: '<path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/><line x1="16" y1="13" x2="8" y2="13"/><line x1="16" y1="17" x2="8" y2="17"/>',
    check: '<polyline points="20 6 9 17 4 12"/>',
    layers: '<polygon points="12 2 2 7 12 12 22 7 12 2"/><polyline points="2 17 12 22 22 17"/><polyline points="2 12 12 17 22 12"/>',
    folder: '<path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V7z"/>',
    search: '<circle cx="11" cy="11" r="8"/><line x1="21" y1="21" x2="16.65" y2="16.65"/>',
    inbox: '<polyline points="22 12 16 12 14 15 10 15 8 12 2 12"/><path d="M5.45 5.11 2 12v6a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2v-6l-3.45-6.89A2 2 0 0 0 16.76 4H7.24a2 2 0 0 0-1.79 1.11z"/>',
    upload: '<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="17 8 12 3 7 8"/><line x1="12" y1="3" x2="12" y2="15"/>',
    download: '<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" y1="15" x2="12" y2="3"/>',
    refresh: '<polyline points="23 4 23 10 17 10"/><polyline points="1 20 1 14 7 14"/><path d="M3.51 9a9 9 0 0 1 14.85-3.36L23 10M1 14l4.64 4.36A9 9 0 0 0 20.49 15"/>',
    scan: '<polyline points="6 18 6 22 18 22 18 18"/><path d="M19 8h-1a2 2 0 0 0-2 2v3H8v-3a2 2 0 0 0-2-2H5a2 2 0 0 0-2 2v5a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-5a2 2 0 0 0-2-2z"/><polyline points="6 8 6 2 18 2 18 8"/>',
    sparkles: '<path d="M12 3l1.9 5.1L19 10l-5.1 1.9L12 17l-1.9-5.1L5 10l5.1-1.9z"/>',
    trash: '<polyline points="3 6 5 6 21 6"/><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/>',
    link: '<path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71"/><path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71"/>',
    eye: '<circle cx="12" cy="12" r="3"/><path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7-10-7-10-7z"/>',
    tag: '<path d="M20.59 13.41l-7.17 7.17a2 2 0 0 1-2.83 0L2 12V2h10l8.59 8.59a2 2 0 0 1 0 2.82z"/><line x1="7" y1="7" x2="7.01" y2="7"/>',
    edit: '<path d="M12 20h9"/><path d="M16.5 3.5a2.12 2.12 0 0 1 3 3L7 19l-4 1 1-4 12.5-12.5z"/>'
  };
  function ricon(n){ return '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round">' + (_RIC[n] || _RIC.file) + '</svg>'; }
  const _M = ['sty','lut','mar','kwi','maj','cze','lip','sie','wrz','paź','lis','gru'];
  function _ago(data){ if(!data) return 99999; const d = window.__locD(data); if(isNaN(d)) return 99999; return Math.floor((Date.now() - d.getTime()) / 86400000); }
  function _fmtWhen(data){ const a = _ago(data); if(a === 0) return 'dziś'; if(a === 1) return 'wczoraj'; const d = new Date(data); if(isNaN(d)) return '—'; return d.getDate() + ' ' + _M[d.getMonth()]; }
  function _dayGroup(data){ const a = _ago(data); return a <= 0 ? 0 : a <= 7 ? 1 : 2; }
  const CAT_META = { wlasne:['Własne','wlasne'], przeciw:['Przeciwna','przeciw'], sad:['Sąd','sad'], zalaczniki:['Załączniki','zalaczniki'], lex:['LEX','lex'], inne:['Inne','inne'], nieprzypisany:['Nieprzypisany','inne'] };
  function secHeadRef(label, title, desc, right){
    return `<div class="sec-head"><div class="sec-head-main"><div class="section-label">${esc(label)}</div>
      <div class="sh-row"><div><h2 class="sec-title">${esc(title)}</h2><p class="sec-desc">${esc(desc)}</p></div>${right || ''}</div></div></div>`;
  }
  function renderNavRef(target){
    const cnt = countByScope();
    const tot = STATE.docs.length;
    const tc = document.getElementById('docs-total-count'); if(tc) tc.textContent = tot;
    const ocrOk = STATE.docs.filter(d => _hasOcr(d)).length;
    const ocrNo = tot - ocrOk;
    const skut = tot ? Math.round(ocrOk / tot * 100) : 0;
    const item = (scope, label, n, icon, extra) => {
      const active = STATE.selectedScope === scope;
      return `<button class="m2-tree-item ${active ? 'active' : ''}" data-scope="${esc(scope)}"><span class="ti-ic">${ricon(icon)}</span><span class="ti-lbl">${esc(label)}</span><span class="ti-cnt">${n}</span></button>`;
    };
    const caseItems = STATE.cases.filter(c => (cnt.perCase[c.folder] || 0) > 0)
      .map(c => { const lbl = (c.sygnatura && c.sygnatura.indexOf('uzupe') < 0) ? c.sygnatura : (c.klient || c.folder).slice(0, 36); return item(c.folder, lbl, cnt.perCase[c.folder] || 0, 'folder'); }).join('');
    target.innerHTML = `
      <div class="card m2-tree">
        <div class="m2-tree-h">Akta</div>
        ${item('all', 'Wszystkie akta', cnt.all, 'layers')}
        ${item('unassigned', 'Nieprzypisane', cnt.unassigned, 'inbox')}
        <div class="m2-tree-h" style="margin-top:6px">Sprawy</div>
        ${caseItems || '<div class="m2-tree-empty">Brak spraw z dokumentami</div>'}
      </div>
      <div class="card m2-mini">
        <div class="m2-mini-h">Status OCR</div>
        <div class="m2-mini-row">Rozpoznane <b>${ocrOk}</b></div>
        <div class="m2-mini-row">Do przetworzenia <b>${ocrNo}</b></div>
        <div class="m2-mini-row">Skuteczność <b>${skut}%</b></div>
      </div>`;
    target.querySelectorAll('.m2-tree-item').forEach(el => {
      el.addEventListener('click', () => { STATE.selectedScope = el.dataset.scope; _docLimit = 50; renderNav(); renderMain(); });
      const scope = el.dataset.scope;
      if(scope && scope !== 'all' && scope !== 'unassigned'){  // tylko sprawy = cele upuszczenia dokumentu
        el.addEventListener('dragover', ev => { ev.preventDefault(); ev.dataTransfer.dropEffect = 'move'; el.classList.add('drop-target'); });
        el.addEventListener('dragleave', () => el.classList.remove('drop-target'));
        el.addEventListener('drop', ev => { ev.preventDefault(); el.classList.remove('drop-target'); const uid = ev.dataTransfer.getData('text/danaco-doc'); if(uid && window.__docDropAssign) window.__docDropAssign(uid, scope); });
      }
    });
  }
  function refDocRow(d){
    const cat = catNorm(d.cat);
    const meta = CAT_META[cat] || ['Inne', 'inne'];
    const ocr = _hasOcr(d);
    const uid = String(d._uid || d.id);
    const active = STATE.previewDocId === uid;
    return `<div class="doc-row${active ? ' active' : ''}" data-uid="${esc(uid)}" data-src="${esc(d._src || '')}" draggable="true" title="Przeciągnij na sprawę w nawigatorze, aby przypisać">
      <div class="doc-ic">${ricon('file')}</div>
      <div class="doc-main">
        <div class="doc-name">${esc(d.nazwa)}</div>
        <div class="doc-meta">
          ${d.case_sygn ? `<span class="mono">${esc(d.case_sygn)}</span>` : '<span class="mono">nieprzypisany</span>'}
          ${d.karty ? `<span class="doc-karty">k. ${esc(d.karty)}</span>` : ''}
          ${ocr ? `<span class="ocr-badge">${ricon('check')} OCR</span>` : (_isOcrCapable(d) ? '<span class="ocr-badge no">bez OCR</span>' : '')}
          <span>${esc(_fmtWhen(d.data))}</span>
        </div>
      </div>
      <div class="doc-end">
        <span class="doc-typ ${meta[1]}">${esc(meta[0])}</span>
        <div class="doc-acts">
          <button class="doc-act" data-action="download" title="Pobierz">${ricon('download')}</button>
          <button class="doc-act" data-action="claude-menu" title="Prompt do Claude (streszczenie / analiza)">${ricon('sparkles')}</button>
          <button class="doc-act" data-action="ocr" title="OCR (Tesseract)">${ricon('scan')}</button>
          ${d._src === 'skaner' ? `<button class="doc-act" data-action="assign" title="Przypisz do sprawy">${ricon('link')}</button>` : ''}
          <button class="doc-act doc-act-del" data-action="delete" title="Usuń">${ricon('trash')}</button>
        </div>
      </div>
    </div>`;
  }
  // Paginacja listy (zamiast nieskończonego scrolla 969 dok.) — reset przy zmianie scope/kat/szukania.
  let _docLimit = 50;
  // Dynamiczny baner #akta wg scope (Akta spraw / Dokumenty / konkretna sprawa).
  function setAktaBanner(){
    const sec = document.getElementById('akta'); if(!sec) return;
    const lbl = sec.querySelector('.section-label'), h1 = sec.querySelector('.sec-title'), desc = sec.querySelector('.sec-desc');
    const sc = STATE.selectedScope; let L, T, D;
    if(sc === 'unassigned'){ L = 'Repozytorium / Dokumenty'; T = 'Dokumenty'; D = 'Dokumenty nieprzypisane do żadnej sprawy — nowe ze skrzynki, zeskanowane, otrzymane od Claude. Przeciągnij dokument na sprawę w nawigatorze po lewej, aby go przypisać.'; }
    else if(sc === 'all'){ L = 'Repozytorium / Akta spraw'; T = 'Akta spraw'; D = 'Wszystkie dokumenty przypisane do spraw, pogrupowane w nawigatorze po sprawach. Na każdej pozycji: podgląd, OCR, przypisanie i usuwanie. Przeciągnij dokument na inną sprawę, aby przenieść.'; }
    else { const c = STATE.cases.find(x => x.folder === sc); L = 'Repozytorium / Akta sprawy'; T = (c && c.sygnatura && c.sygnatura.indexOf('uzupe') < 0) ? c.sygnatura : (c && c.klient) || sc; D = 'Dokumenty przypisane do tej sprawy.'; }
    if(lbl) lbl.textContent = L; if(h1) h1.textContent = T; if(desc) desc.textContent = D;
  }
  // Przeciągnięcie dokumentu na sprawę w nawigatorze = przypisanie (assign).
  async function __docDropAssign(uid, caseFolder){
    const doc = STATE.docs.find(d => String(d._uid || d.id) === uid); if(!doc) return;
    const c = STATE.cases.find(x => x.folder === caseFolder); if(!c) return;
    if(doc.case_folder === caseFolder){ if(window.toast) toast('Dokument już należy do tej sprawy', 'info'); return; }
    if(doc._src !== 'skaner'){ if(window.toast) toast('Na razie przeciągać można dokumenty nieprzypisane / ze skanera. Przenoszenie akt już przypisanych między sprawami wymaga rozszerzenia serwera.', 'warn'); return; }
    if(!confirm('Przypisać „' + doc.nazwa + '" do sprawy „' + (c.sygnatura || c.folder) + '"?')) return;
    try {
      await apiPost('/api/skaner/upload/' + encodeURIComponent(doc.uid) + '/assign', { case_id: c.id || c.folder });
      if(window.toast) toast('Dokument przypisany do sprawy', 'ok');
      _docLimit = 50;
      await refresh(true);
    } catch(e){ if(window.toast) toast('Nie udało się przypisać: ' + e.message, 'warn'); }
  }
  window.__docDropAssign = __docDropAssign;

  function renderMainRef(target){
    const arr = activeDocs().slice();
    const _sb = STATE.sortBy || 'data-desc';
    arr.sort((a, b) => _sb === 'data-asc' ? (a.data || '').localeCompare(b.data || '')
      : _sb === 'nazwa-asc' ? (a.nazwa || '').localeCompare(b.nazwa || '')
      : _sb === 'nazwa-desc' ? (b.nazwa || '').localeCompare(a.nazwa || '')
      : (b.data || '').localeCompare(a.data || ''));
    const cats = [['all', 'Wszystkie'], ['wlasne', 'Własne'], ['przeciw', 'Przeciwna'], ['sad', 'Sąd'], ['zalaczniki', 'Załączniki'], ['lex', 'LEX'], ['inne', 'Inne']];
    const cnt = id => id === 'all' ? activeDocsIgnoreCat().length : activeDocsIgnoreCat().filter(d => catNorm(d.cat) === id).length;
    const catbar = document.getElementById('docs-catbar');
    if(catbar) catbar.innerHTML = cats.map(([id, lbl]) => `<button class="spr-chip ${STATE.selectedCat === id ? 'active' : ''}" data-cat="${id}">${lbl}<span class="c">${cnt(id)}</span></button>`).join('');
    // podgląd (reużyte STATE.previewDocId)
    const previewDoc = STATE.previewDocId ? STATE.docs.find(d => String(d._uid || d.id) === STATE.previewDocId) : null;
    const _ext = String(previewDoc && previewDoc.ext || '').toLowerCase();
    const _isImg = ['.jpg', '.jpeg', '.png', '.gif', '.webp'].includes(_ext);
    const previewPane = previewDoc ? `
      <div class="docs-preview-pane">
        <div class="docs-preview-head">
          <div class="docs-preview-title">${esc(previewDoc.nazwa)}</div>
          <div class="docs-preview-acts">
            <a href="${esc(previewDoc.url_view)}" target="_blank" rel="noopener" class="m2-tbtn" title="Otwórz w nowej karcie">↗</a>
            <a href="${esc(previewDoc.url_download)}" download class="m2-tbtn" title="Pobierz">⤓</a>
            <button class="m2-tbtn" id="__docs-ref-prev-close" title="Zamknij podgląd">✕</button>
          </div>
        </div>
        ${_isImg
        ? `<div class="docs-preview-img-wrap"><img class="docs-preview-img" src="${esc(previewDoc.url_view)}" alt="Podgląd"></div>`
        : `<iframe class="docs-preview-iframe" src="${esc(previewDoc.url_view)}#zoom=100&toolbar=1" title="Podgląd ${esc(previewDoc.nazwa)}"></iframe>`}
        ${(() => { const t = (previewDoc.ocr_text || '').trim(); return (t.length > 40 && !/^dokument elektroniczny\.?$/i.test(t)) ? `<details class="docs-preview-ocr"><summary>Tekst OCR · ${t.length.toLocaleString('pl-PL')} zn.</summary><pre>${esc(t)}</pre></details>` : ''; })()}
      </div>` : '';
    const groups = [['Dziś', 0], ['Ten tydzień', 1], ['Wcześniej', 2]];
    const total = arr.length;
    const shown = arr.slice(0, _docLimit);
    const listHtml = shown.length
      ? groups.map(([lbl, g]) => { const it = shown.filter(d => _dayGroup(d.data) === g); return it.length ? `<div class="doc-daysep">${lbl} · ${it.length}</div><div class="doc-list">${it.map(refDocRow).join('')}</div>` : ''; }).join('')
        + (total > _docLimit
          ? `<button class="docs-loadmore" id="__docs-more">Pokaż więcej (pozostało ${total - _docLimit})</button>`
          : `<div class="docs-listend">— wszystkie ${total} ${total === 1 ? 'dokument' : 'dok.'} —</div>`)
      : '<div class="doc-empty-ref">Brak dokumentów spełniających kryteria.</div>';
    setAktaBanner();
    target.innerHTML = `<div class="docs-split${previewDoc ? ' docs-split-active' : ''}"><div class="docs-list-wrap">${listHtml}</div>${previewPane}</div>`;
    const moreBtn = document.getElementById('__docs-more'); if(moreBtn) moreBtn.addEventListener('click', () => { _docLimit += 50; renderMain(); });
    if(catbar) catbar.querySelectorAll('.spr-chip[data-cat]').forEach(b => b.addEventListener('click', () => { STATE.selectedCat = b.dataset.cat; _docLimit = 50; renderMain(); }));
    target.querySelectorAll('.doc-row[data-uid]').forEach(el => {
      el.addEventListener('click', () => { STATE.previewDocId = el.dataset.uid; renderMain(); });
      el.addEventListener('dragstart', ev => { try { ev.dataTransfer.setData('text/danaco-doc', el.dataset.uid); ev.dataTransfer.effectAllowed = 'move'; el.classList.add('dragging'); } catch(e){ window.__danacoUsterka && window.__danacoUsterka(e, 'hub-docs.redesign.js:2588'); } });
      el.addEventListener('dragend', () => el.classList.remove('dragging'));
    });
    target.querySelectorAll('.doc-act[data-action]').forEach(b => b.addEventListener('click', ev => {
      ev.stopPropagation();
      const row = b.closest('.doc-row'); if (!row) return;
      const doc = STATE.docs.find(d => String(d._uid || d.id) === row.dataset.uid);
      if (doc && typeof handleAction === 'function') handleAction(b.dataset.action, doc);
    }));
    const cb = document.getElementById('__docs-ref-prev-close'); if(cb) cb.addEventListener('click', () => { STATE.previewDocId = null; renderMain(); });
    // Licznik „bez OCR" + stan przycisku „OCR wszystkich" (w bieżącym scope/widoku).
    try {
      const missingN = _ocrMissing().length;
      const badge = document.getElementById('docs-ocr-missing');
      if(badge){ badge.textContent = missingN; badge.style.display = missingN > 0 ? '' : 'none'; }
      const ob = document.getElementById('__docs-ocr-all');
      if(ob && !ob.dataset.busy){
        ob.disabled = missingN === 0;
        ob.classList.toggle('has-missing', missingN > 0);
        ob.title = missingN > 0
          ? `Wykonaj OCR dla ${missingN} ${missingN === 1 ? 'dokumentu' : 'dokumentów'} bez OCR (w tym widoku)`
          : 'Wszystkie dokumenty w tym widoku mają OCR';
      }
    } catch(e){ window.__danacoUsterka && window.__danacoUsterka(e, 'hub-docs.redesign.js:2611'); }
  }
  function injectRefCSS(){
    if(document.getElementById('docs-redesign-css')) return;
    const s = document.createElement('style'); s.id = 'docs-redesign-css';
    s.textContent = `
      #akta .sec-head{background:var(--card);border-radius:var(--dn-r-lg);padding:24px 30px;margin-bottom:18px;box-shadow:var(--sh-1);border-left:4px solid var(--gold)}
      #akta .section-label{font-size:var(--dn-fs-xs);font-weight:500;color:var(--text-4);text-transform:uppercase;letter-spacing:2px;margin-bottom:10px}
      #akta .sh-row{display:flex;justify-content:space-between;align-items:flex-end;gap:20px;flex-wrap:wrap}
      #akta .sec-title{font-family:var(--ff-s);font-size:var(--dn-fs-2xl);font-weight:600;color:var(--text);line-height:1.1;margin:0 0 6px}
      #akta .sec-desc{font-size:var(--dn-fs-base);color:var(--text-3);line-height:1.6;max-width:var(--dn-miara);margin:0}
      #akta .m2-head-right{display:flex;align-items:center;gap:12px;flex-shrink:0}
      #akta .m2-count{text-align:center;padding:10px 18px;background:var(--surface);border:1px solid var(--border);border-radius:var(--dn-r-md)}
      #akta .m2-count-v{font-family:var(--ff-s);font-size:var(--dn-fs-3xl);font-weight:600;color:var(--gold-dark);line-height:1}
      #akta .m2-count-l{font-size:var(--dn-fs-xs);color:var(--text-4);text-transform:uppercase;letter-spacing:1px;margin-top:4px}
      #akta .m2-tbtn{display:inline-flex;align-items:center;gap:6px;padding:9px 13px;border-radius:var(--dn-r-sm);font:600 var(--dn-fs-sm) var(--ff);border:1px solid var(--border);background:var(--card);color:var(--text-2);transition: background-color .15s var(--ease), border-color .15s var(--ease), color .15s var(--ease), box-shadow .15s var(--ease), opacity .15s var(--ease), transform .15s var(--ease), filter .15s var(--ease);cursor:pointer;text-decoration:none}
      #akta .m2-tbtn:hover{border-color:var(--gold);color:var(--text)}
      #akta .m2-tbtn.gold{background:linear-gradient(135deg,var(--gold),var(--gold-dark));color:#fff;border-color:var(--gold-dark)}
      #akta .m2-layout{display:grid;grid-template-columns:264px 1fr;gap:18px;align-items:start}
      @media(max-width:1080px){#akta .m2-layout{grid-template-columns:1fr}}
      #akta .m2-aside{display:flex;flex-direction:column;gap:14px;position:sticky;top:16px}
      @media(max-width:1080px){#akta .m2-aside{position:static}}
      #akta .card{background:var(--card);border:1px solid var(--border-subtle);border-radius:var(--dn-r-lg);box-shadow:var(--sh-1)}
      #akta .m2-tree{padding:8px}
      #akta .m2-tree-h{font:600 var(--dn-fs-xs)/1 var(--ff);text-transform:uppercase;letter-spacing:1.6px;color:var(--text-4);padding:10px 12px 8px}
      #akta .m2-tree-item{display:flex;align-items:center;gap:11px;width:100%;padding:10px 12px;border-radius:var(--dn-r-sm);font:500 var(--dn-fs-base) var(--ff);color:var(--text-2);text-align:left;transition: background-color .14s var(--ease), border-color .14s var(--ease), color .14s var(--ease), box-shadow .14s var(--ease), opacity .14s var(--ease), transform .14s var(--ease), filter .14s var(--ease);cursor:pointer;border:none;background:none}
      #akta .m2-tree-item .ti-ic{width:18px;height:18px;display:flex;flex-shrink:0;color:var(--text-3)}#akta .m2-tree-item .ti-ic svg{width:17px;height:17px}
      #akta .m2-tree-item .ti-lbl{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
      #akta .m2-tree-item:hover{background:var(--hover);color:var(--text)}
      #akta .m2-tree-item.active{background:var(--gold-ghost);color:var(--text);font-weight:600;box-shadow:inset 0 0 0 1px rgba(150,118,42,.22)}
      #akta .m2-tree-item.active .ti-ic{color:var(--gold-dark)}
      #akta .m2-tree-item .ti-cnt{margin-left:auto;font:700 var(--dn-fs-xs) var(--ff);color:var(--text-3);background:rgba(0,0,0,.04);padding:2px 8px;border-radius:var(--dn-r-xl);font-variant-numeric:tabular-nums}
      #akta .m2-tree-item.active .ti-cnt{background:var(--card);color:var(--gold-dark)}
      #akta .m2-tree-empty{font:400 var(--dn-fs-sm) var(--ff);color:var(--text-4);padding:10px 12px}
      #akta .m2-mini{padding:16px 18px}
      #akta .m2-mini-h{font:600 var(--dn-fs-xs)/1 var(--ff);text-transform:uppercase;letter-spacing:1.4px;color:var(--text-4);margin-bottom:12px}
      #akta .m2-mini-row{display:flex;align-items:center;justify-content:space-between;padding:7px 0;font:400 var(--dn-fs-sm) var(--ff);color:var(--text-2);border-bottom:1px solid var(--border-subtle)}
      #akta .m2-mini-row:last-child{border-bottom:none}
      #akta .m2-mini-row b{font:700 var(--dn-fs-base) var(--ff);color:var(--text);font-variant-numeric:tabular-nums}
      #akta .m2-bar{display:flex;justify-content:space-between;align-items:center;gap:16px;flex-wrap:wrap;margin-bottom:16px}
      #akta .spr-filters{display:flex;gap:6px;flex-wrap:wrap}
      #akta .spr-chip{display:inline-flex;align-items:center;gap:7px;padding:8px 14px;border-radius:var(--dn-r-sm);border:1px solid var(--border);background:var(--card);font:500 var(--dn-fs-sm)/1 var(--ff);color:var(--text-3);cursor:pointer;transition: background-color .14s, border-color .14s, color .14s, box-shadow .14s, opacity .14s, transform .14s, filter .14s}
      #akta .spr-chip:hover{border-color:var(--gold);color:var(--text)}
      #akta .spr-chip.active{background:var(--text);color:var(--text-inv);border-color:var(--text)}
      #akta .spr-chip .c{font-weight:700;color:inherit}
      #akta .m2-search{display:flex;align-items:center;gap:9px;background:var(--card);border:1px solid var(--border);border-radius:var(--dn-r-md);padding:9px 14px;min-width:240px;flex:1;max-width:380px}
      #akta .m2-search svg{width:16px;height:16px;stroke:var(--text-4);flex-shrink:0}
      #akta .m2-search input{flex:1;border:none;outline:none;background:transparent;font:400 var(--dn-fs-base) var(--ff);color:var(--text);min-width:0}
      #akta .m2-toolbar{display:flex;justify-content:space-between;align-items:center;gap:16px;flex-wrap:wrap;margin:0 0 18px}
      #akta .m2-toolbar-count{font:400 var(--dn-fs-base) var(--ff);color:var(--text-4)}
      #akta .m2-toolbar-count b{font:700 var(--dn-fs-md) var(--ff);color:var(--gold-dark);font-variant-numeric:tabular-nums}
      #akta .m2-toolbar-acts{display:flex;gap:8px;flex-wrap:wrap}
      #akta .m2-btn{display:inline-flex;align-items:center;gap:8px;padding:9px 15px;border-radius:var(--dn-r-md);font:600 var(--dn-fs-sm) var(--ff);border:1px solid var(--border);background:var(--card);color:var(--text-2);cursor:pointer;transition: background-color .15s var(--ease), border-color .15s var(--ease), color .15s var(--ease), box-shadow .15s var(--ease), opacity .15s var(--ease), transform .15s var(--ease), filter .15s var(--ease)}
      #akta .m2-btn svg{width:15px;height:15px;stroke:currentColor}
      #akta .m2-btn:hover{border-color:var(--gold);color:var(--text);box-shadow:var(--sh-2);transform:translateY(-1px)}
      #akta .m2-btn-ocrall.has-missing{border-color:var(--amber);color:var(--amber)}
      #akta .m2-btn-ocrall:disabled{opacity:.5;cursor:default;transform:none;box-shadow:none}
      #akta .m2-ocr-badge{font:700 var(--dn-fs-xs) var(--ff);background:var(--dn-ostrz);color:var(--dn-tekst-na-akcencie);border-radius:var(--dn-r-xl);padding:1px 7px;margin-left:2px;font-variant-numeric:tabular-nums}
      .docs-toolbar .btn{display:inline-flex;align-items:center;gap:7px}
      .docs-toolbar .btn svg{width:15px;height:15px;fill:none;stroke:currentColor;stroke-width:1.7;stroke-linecap:round;stroke-linejoin:round}
      .docs-toolbar .btn-ocrall.has-missing{border-color:var(--amber)!important;color:var(--amber)!important}
      .docs-toolbar .btn-ocrall:disabled{opacity:.55;cursor:default}
      .docs-toolbar .btn-ocrall .cnt{font-weight:700}
      .docs-act{display:inline-flex;align-items:center;justify-content:center}
      .docs-act svg{width:16px;height:16px;fill:none;stroke:currentColor;stroke-width:1.7;stroke-linecap:round;stroke-linejoin:round}
      .docs-act-ai,.docs-act-ai svg{stroke:var(--gold-dark);color:var(--gold-dark)}
      #akta .m2-bar-right{display:flex;align-items:center;gap:10px;flex:1;justify-content:flex-end;min-width:240px}
      #akta .m2-sort{padding:9px 12px;border-radius:var(--dn-r-md);border:1px solid var(--border);background:var(--card);font:500 var(--dn-fs-sm) var(--ff);color:var(--text-2);cursor:pointer}
      #akta .doc-acts{display:flex;gap:6px;opacity:1}
      #akta .doc-act{width:36px;height:36px;border-radius:var(--dn-r-sm);display:flex;align-items:center;justify-content:center;border:1px solid var(--border);background:var(--card);color:var(--text-2);cursor:pointer;transition: background-color .14s, border-color .14s, color .14s, box-shadow .14s, opacity .14s, transform .14s, filter .14s;padding:0}
      #akta .doc-act svg{width:17px;height:17px}
      #akta .doc-row[draggable="true"]{cursor:grab}
      #akta .doc-row.dragging{opacity:.45}
      #akta .docs-loadmore{display:block;width:100%;margin:16px 0 6px;padding:13px;border:1px dashed var(--border);border-radius:var(--dn-r-md);background:var(--surface);color:var(--gold-dark);font:600 var(--dn-fs-base) var(--ff);cursor:pointer;transition: background-color .14s, border-color .14s, color .14s, box-shadow .14s, opacity .14s, transform .14s, filter .14s}
      #akta .docs-loadmore:hover{border-color:var(--gold);background:var(--gold-ghost)}
      #akta .docs-listend{text-align:center;padding:16px;color:var(--text-4);font:400 var(--dn-fs-sm) var(--ff)}
      #akta .m2-tree-item.drop-target{background:var(--gold-ghost);box-shadow:inset 0 0 0 2px var(--gold);color:var(--text)}
      #akta .docs-list-wrap{max-height:calc(100vh - 150px);overflow-y:auto;padding-right:8px}
      #akta .docs-split-active .docs-list-wrap{height:calc(100vh - 72px);max-height:none}
      #akta .doc-act svg{width:15px;height:15px;stroke:currentColor}
      #akta .doc-act:hover{border-color:var(--gold);color:var(--gold-dark);background:var(--gold-ghost)}
      #akta .doc-act.doc-act-del:hover{border-color:var(--red);color:var(--red);background:rgba(160,64,64,.08)}
      #akta .docs-split{display:block}
      #akta .docs-split-active{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1.25fr);gap:18px;align-items:start}
      @media(max-width:1080px){#akta .docs-split-active{grid-template-columns:1fr}}
      #akta .docs-split-active .docs-list-wrap > .doc-daysep:first-child{margin-top:2px}
      #akta .doc-list{display:flex;flex-direction:column;gap:10px}
      #akta .doc-daysep{font:600 var(--dn-fs-xs)/1 var(--ff);text-transform:uppercase;letter-spacing:1.5px;color:var(--text-4);margin:18px 2px 10px;display:flex;align-items:center;gap:10px}
      #akta .doc-daysep::after{content:'';flex:1;height:1px;background:linear-gradient(90deg,var(--border),transparent)}
      #akta .doc-row{display:grid;grid-template-columns:40px 1fr auto;gap:16px;align-items:center;background:var(--card);border:1px solid var(--border-subtle);border-radius:var(--dn-r-md);padding:14px 18px;box-shadow:var(--sh-1);cursor:pointer;transition: background-color .16s var(--ease), border-color .16s var(--ease), color .16s var(--ease), box-shadow .16s var(--ease), opacity .16s var(--ease), transform .16s var(--ease), filter .16s var(--ease)}
      #akta .doc-row:hover{box-shadow:var(--sh-card-hover);transform:translateY(-1px);border-color:var(--border)}
      #akta .doc-row.active{border-color:var(--gold);box-shadow:0 0 0 1px var(--gold),var(--sh-card-hover)}
      #akta .doc-ic{width:40px;height:40px;border-radius:var(--dn-r-md);background:var(--surface);border:1px solid var(--border-subtle);display:flex;align-items:center;justify-content:center}
      #akta .doc-ic svg{width:19px;height:19px;stroke:var(--gold-dark)}
      #akta .doc-main{min-width:0}
      #akta .doc-name{font:600 var(--dn-fs-base)/1.3 var(--ff);color:var(--text);display:flex;align-items:center;gap:9px;flex-wrap:wrap;overflow:hidden;text-overflow:ellipsis}
      #akta .doc-meta{display:flex;gap:12px;margin-top:5px;flex-wrap:wrap;align-items:center;font:400 var(--dn-fs-sm) var(--ff);color:var(--text-4)}
      #akta .doc-meta .mono{font-family:var(--ff-m);font-weight:600;color:var(--text-3);font-size:var(--dn-fs-xs)}
      #akta .doc-karty{font:600 var(--dn-fs-xs) var(--ff-m);color:var(--steel);background:rgba(74,112,144,.10);padding:3px 8px;border-radius:var(--dn-r-xs)}
      #akta .doc-end{display:flex;flex-direction:column;align-items:flex-end;gap:6px;flex-shrink:0}
      #akta .doc-typ{font:600 var(--dn-fs-xs)/1 var(--ff);text-transform:uppercase;letter-spacing:.05em;padding:4px 9px;border-radius:var(--dn-r-xl);background:var(--surface);color:var(--text-3)}
      #akta .doc-typ.wlasne{background:var(--gold-ghost);color:var(--gold-dark)}
      #akta .doc-typ.przeciw{background:rgba(160,64,64,.12);color:var(--red)}
      #akta .doc-typ.sad{background:rgba(74,112,144,.12);color:var(--steel)}
      #akta .doc-typ.zalaczniki{background:rgba(138,104,32,.12);color:var(--amber)}
      #akta .doc-typ.lex{background:rgba(74,122,96,.12);color:var(--green)}
      #akta .ocr-badge{display:inline-flex;align-items:center;gap:5px;font:600 var(--dn-fs-xs) var(--ff);color:var(--green);background:rgba(74,122,96,.10);padding:3px 8px;border-radius:var(--dn-r-xs)}
      #akta .ocr-badge.no{color:var(--text-4);background:var(--surface)}
      #akta .ocr-badge svg{width:11px;height:11px;stroke:currentColor;stroke-width:2.4}
      #akta .doc-empty-ref{padding:50px 20px;text-align:center;font:400 var(--dn-fs-base) var(--ff);color:var(--text-4)}
      #akta .docs-preview-pane{position:sticky;top:14px;display:flex;flex-direction:column;background:var(--card);border:1px solid var(--border);border-radius:var(--dn-r-lg);box-shadow:var(--sh-2);overflow:hidden;height:calc(100vh - 72px)}
      #akta .docs-preview-head{display:flex;align-items:center;justify-content:space-between;gap:12px;padding:12px 16px;border-bottom:1px solid var(--border-subtle)}
      #akta .docs-preview-title{font:600 var(--dn-fs-base)/1.3 var(--ff);color:var(--text);overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
      #akta .docs-preview-acts{display:flex;gap:6px;flex-shrink:0}
      #akta .docs-preview-iframe{width:100%;flex:1;border:none;background:#f5f5f5;min-height:calc(100vh - 180px)}
      #akta .docs-preview-img-wrap{flex:1;overflow:auto;background:var(--surface);text-align:center;min-height:calc(100vh - 180px)}
      #akta .docs-preview-img{max-width:100%;height:auto;display:inline-block}
      #akta .docs-preview-ocr{border-top:1px solid var(--border-subtle);padding:8px 14px;max-height:180px;overflow:auto}
      #akta .docs-preview-ocr summary{font:600 var(--dn-fs-xs) var(--ff);color:var(--gold-dark);cursor:pointer;text-transform:uppercase;letter-spacing:.06em}
      #akta .docs-preview-ocr pre{font:400 var(--dn-fs-sm)/1.5 var(--ff-m);color:var(--text-2);white-space:pre-wrap;margin-top:8px}
    `;
    document.head.appendChild(s);
  }

  function bootRepo(){
    const sec = document.getElementById('akta');
    if(!sec) return;
    const host = document.getElementById('docs-repo');
    if(!host) return;
    injectRefCSS();
    // BEZ drugiego banera — sekcja #akta ma już statyczny baner "Dokumenty kancelarii".
    // Tu tylko spójny toolbar (jednolite przyciski) + układ referencji.
    host.innerHTML = `
      <div class="m2-toolbar">
        <div class="m2-toolbar-count"><b id="docs-total-count">0</b> dokumentów w aktach</div>
        <div class="m2-toolbar-acts">
          <button class="m2-btn" id="__docs-upload-btn">${ricon('upload')}<span>Wgraj</span></button>
          <button class="m2-btn" onclick="goTab('skaner')">${ricon('scan')}<span>Skanuj OCR</span></button>
          <button class="m2-btn" onclick="window.__skanLokalny&&window.__skanLokalny()" title="Skanuj przez lokalny agent eSCL (ADF duplex) — wymaga uruchomionego Uruchom-skaner-Danaco.bat">${ricon('scan')}<span>Skanuj (agent)</span></button>
          <button class="m2-btn m2-btn-ocrall" id="__docs-ocr-all" title="Wykonaj OCR dla wszystkich dokumentów bez OCR w bieżącym widoku">${ricon('scan')}<span>OCR wszystkich</span><span class="m2-ocr-badge" id="docs-ocr-missing" style="display:none">0</span></button>
          <button class="m2-btn" id="__docs-refresh-btn">${ricon('refresh')}<span>Odśwież</span></button>
        </div>
      </div>
      <div class="m2-layout">
        <div class="m2-aside" id="docs-nav"></div>
        <div class="m2-main">
          <div class="m2-bar">
            <div class="spr-filters" id="docs-catbar"></div>
            <div class="m2-bar-right">
              <select class="m2-sort" id="__docs-sort" title="Sortowanie">
                <option value="data-desc">Najnowsze</option>
                <option value="data-asc">Najstarsze</option>
                <option value="nazwa-asc">Nazwa A→Z</option>
                <option value="nazwa-desc">Nazwa Z→A</option>
              </select>
              <div class="m2-search">${ricon('search')}<input type="text" id="__docs-search" placeholder="Szukaj w aktach…"></div>
            </div>
          </div>
          <div id="docs-main"></div>
        </div>
      </div>`;
    // Bind toolbar
    document.getElementById('__docs-upload-btn').addEventListener('click', () => {
      document.getElementById('docs-upload-input').click();
    });
    document.getElementById('__docs-refresh-btn').addEventListener('click', () => refresh(true));
    const ocrAllBtn = document.getElementById('__docs-ocr-all');
    if(ocrAllBtn) ocrAllBtn.addEventListener('click', ocrAllMissing);
    // Jeśli zadanie OCR trwa w tle (np. po przeładowaniu) — podłącz podgląd postępu.
    _reattachBulkOcrIfRunning();
    document.getElementById('__docs-search').addEventListener('input', (e) => {
      STATE.search = e.target.value || '';
      _docLimit = 50;
      renderMain();
    });
    const sortSel = document.getElementById('__docs-sort');
    if(sortSel){ if(STATE.sortBy) sortSel.value = STATE.sortBy; sortSel.addEventListener('change', () => { STATE.sortBy = sortSel.value; renderMain(); }); }
    // Upload input
    const upIn = document.getElementById('docs-upload-input');
    if(upIn && !upIn.__bound){
      upIn.__bound = true;
      upIn.addEventListener('change', (e) => {
        const files = Array.from(e.target.files || []);
        e.target.value = '';
        if(files.length) handleUpload(files);
      });
    }
    // Drop-zone na całą sekcję
    sec.addEventListener('dragover', (e) => { e.preventDefault(); sec.classList.add('docs-drag'); });
    sec.addEventListener('dragleave', () => sec.classList.remove('docs-drag'));
    sec.addEventListener('drop', (e) => {
      e.preventDefault(); sec.classList.remove('docs-drag');
      const files = Array.from(e.dataTransfer?.files || []);
      if(files.length) handleUpload(files);
    });
  }

  // ═════════════════════════════════════════════════════════════
  //  MOUNT FOR CASE — wariant bez nawigatora, pre-scope na konkretną sprawę.
  //  Używane przez sekcję #akta-sprawy (per-case "Akta sprawy") — host: dowolny div.
  //  Każde wywołanie nadpisuje host świeżym widokiem i ustawia STATE.selectedScope.
  // ═════════════════════════════════════════════════════════════
  async function mountForCase(caseFolder, hostId){
    const host = document.getElementById(hostId);
    if(!host){ console.warn('[docs] mountForCase: brak hosta', hostId); return; }
    if(!caseFolder){ host.innerHTML = '<div style="padding:32px;text-align:center;color:var(--text-3);font:400 var(--dn-fs-base) system-ui">Wybierz sprawę aby zobaczyć jej akta</div>'; return; }

    // 1) Załaduj dane jeśli jeszcze nie ma (lub w trakcie nawigacji case→case)
    if(!STATE.docs.length){
      _ocrLazyLoaded = false;
      const data = await loadAll();
      STATE.docs = data.docs;
      STATE.cases = data.cases;
      _loadOcrTextLazy();
    }
    // 2) Pre-set scope na tę sprawę + KLUCZOWE: ustaw inny target ID by uniknąć kolizji
    //    z globalnym widokiem #akta (oba używałyby ID 'docs-main' → renderMain trafiałby do
    //    pierwszego z DOM, czyli globalnego, niewidocznego). 'docs-main-case' rozróżnia.
    STATE.selectedScope = caseFolder;
    STATE.selectedCat   = 'all';
    STATE.search        = '';
    STATE.targetMainId  = 'docs-main-case';

    // 3) Render uproszczonego widoku (toolbar + main, BEZ nawigatora)
    host.innerHTML = `
      <div class="docs-toolbar">
        <button class="btn gold sm" id="__docs-case-upload-btn">${ricon('upload')}Wgraj dokument</button>
        <button class="btn ghost sm btn-ocrall" id="__docs-case-ocr-all" title="Wykonaj OCR dla wszystkich dokumentów tej sprawy, które nie mają jeszcze OCR">${ricon('scan')}OCR wszystkich bez OCR <span class="cnt"></span></button>
        <button class="btn ghost sm" onclick="goTab('skaner')">${ricon('scan')}Skanuj</button>
        <button class="btn ghost sm" id="__docs-case-refresh-btn">${ricon('refresh')}Odśwież</button>
        <button class="btn ghost sm" onclick="goTab('akta')">${ricon('folder')}Globalne repo →</button>
        <div class="docs-toolbar-spacer"></div>
        <div class="docs-search-wrap">
          <input type="text" class="docs-search" id="__docs-case-search" placeholder="Szukaj w aktach tej sprawy…">
        </div>
      </div>
      <main class="docs-main" id="docs-main-case" style="grid-column:1 / -1"></main>
      <input type="file" id="__docs-case-upload-input" multiple style="display:none" accept=".pdf,.PDF,.docx,.DOCX,.doc,.jpg,.jpeg,.JPG,.png,.PNG,.tif,.tiff,.txt,.md">
    `;

    // 4) Bind toolbar
    document.getElementById('__docs-case-upload-btn').addEventListener('click', () => {
      document.getElementById('__docs-case-upload-input').click();
    });
    document.getElementById('__docs-case-refresh-btn').addEventListener('click', async () => {
      await refresh(false);
      // Po refresh ponownie odpal mount żeby zachować scope (bo refresh renderuje globalny widok)
      mountForCase(caseFolder, hostId);
    });
    // OCR dla wszystkich bez OCR W TEJ SPRAWIE (scope = caseFolder, więc _ocrMissing zwraca dok. tej sprawy)
    const __caseOcrBtn = document.getElementById('__docs-case-ocr-all');
    if(__caseOcrBtn){
      let __miss = []; try { __miss = _ocrMissing(); } catch(e){ window.__danacoUsterka && window.__danacoUsterka(e, 'hub-docs.redesign.js:2863'); }
      const __cnt = __caseOcrBtn.querySelector('.cnt');
      if(__cnt) __cnt.textContent = __miss.length ? '(' + __miss.length + ')' : '';
      __caseOcrBtn.classList.toggle('has-missing', __miss.length > 0);
      __caseOcrBtn.disabled = __miss.length === 0;
      __caseOcrBtn.addEventListener('click', async () => {
        let missing = []; try { missing = _ocrMissing(); } catch(e){ window.__danacoUsterka && window.__danacoUsterka(e, 'hub-docs.redesign.js:2869'); }
        if(!missing.length){ if(window.toast) toast('Wszystkie dokumenty tej sprawy mają już OCR (lub brak kandydatów PDF/JPG/PNG/TIFF).', 'ok'); return; }
        if(!confirm('Wykonać OCR dla ' + missing.length + ' ' + (missing.length === 1 ? 'dokumentu' : 'dokumentów') + ' tej sprawy bez OCR?\n\nZadanie wykona się W TLE na serwerze. Możesz zamknąć okno lub przeładować — OCR działa dalej.')) return;
        _runBulkOcr(missing);
      });
    }
    document.getElementById('__docs-case-search').addEventListener('input', (e) => {
      STATE.search = e.target.value || '';
      renderMain();
    });
    // Upload — POST /api/skaner/upload + auto-assign do tej sprawy (po uploadzie)
    const upIn = document.getElementById('__docs-case-upload-input');
    upIn.addEventListener('change', async (e) => {
      const files = Array.from(e.target.files || []);
      e.target.value = '';
      if(!files.length) return;
      await handleUploadAutoAssign(files, caseFolder);
      // Po uploadzie odśwież widok per-case
      mountForCase(caseFolder, hostId);
    });

    // 5) Drop-zone na host
    const sec = document.getElementById('akta-sprawy');
    if(sec && !sec.__docsCaseDragBound){
      sec.__docsCaseDragBound = true;
      sec.addEventListener('dragover', (e) => { e.preventDefault(); sec.classList.add('docs-drag'); });
      sec.addEventListener('dragleave', () => sec.classList.remove('docs-drag'));
      sec.addEventListener('drop', async (e) => {
        e.preventDefault(); sec.classList.remove('docs-drag');
        const files = Array.from(e.dataTransfer?.files || []);
        if(files.length){
          await handleUploadAutoAssign(files, caseFolder);
          mountForCase(caseFolder, hostId);
        }
      });
    }

    // 6) Render listy (z pre-set scope)
    renderMain();
  }

  // Upload pliku → /api/skaner/upload → przypisanie do sprawy (zamiast trafiania do "nieprzypisanych").
  // Używane gdy user wgrywa z poziomu Akta sprawy konkretnej sprawy.
  async function handleUploadAutoAssign(files, caseFolder){
    if(!files || !files.length) return;
    toast(`Wgrywam ${files.length} ${files.length===1?'plik':'plików'} do sprawy…`, 'info');
    let ok = 0, fail = 0;
    const caseObj = STATE.cases.find(c => c.folder === caseFolder);
    const caseId = caseObj ? caseObj.id : caseFolder;
    for(const f of files){
      try {
        // 1) Upload do repo skanera
        const buf = await f.arrayBuffer();
        const r = await fetch(API + '/api/skaner/upload', {
          method: 'POST',
          headers: { 'Content-Type': f.type || 'application/octet-stream', 'X-Filename': encodeURIComponent(f.name) },
          body: buf
        });
        if(!r.ok){ fail++; continue; }
        const up = await r.json();
        const uid = up?.upload?.id;
        if(!uid){ fail++; continue; }
        // 2) Auto-assign do sprawy
        const ra = await fetch(API + '/api/skaner/upload/' + encodeURIComponent(uid) + '/assign', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ case_id: caseId })
        });
        if(!ra.ok){ fail++; continue; }
        ok++;
      } catch(e){ fail++; console.warn('[docs/case-upload]', f.name, e); }
    }
    toast(ok ? `Wgrano i przypisano ${ok} ${ok===1?'plik':'plików'}${fail?', '+fail+' błędów':''}` : `Upload nieudany (${fail} błędów)`, ok ? 'ok' : 'warn');
    // Reload vault by zaktualizować listę dokumentów sprawy
    try { if(typeof window.__loadVaultFromServer === 'function'){
      const v = await window.__loadVaultFromServer();
      if(v){ const M={}; (v.cases||[]).forEach(vc=>{M[vc.folder]=vc;}); window.__VAULT_BY_FOLDER=M; }
    }} catch(e){ window.__danacoUsterka && window.__danacoUsterka(e, 'hub-docs.redesign.js:2946'); }
    const data = await loadAll();
    STATE.docs = data.docs;
    STATE.cases = data.cases;
  }

  // ─── Style ──────────────────────────────────────────────────
  function injectStyles(){
    if(document.getElementById('docs-styles')) return;
    const s = document.createElement('style');
    s.id = 'docs-styles';
    s.textContent = `
      #akta.docs-drag::before{
        content:'Upuść tutaj pliki aby wgrać do repo'; position:fixed; inset:0;
        z-index:var(--dn-warstwa-nakladka); background:rgba(181,161,124,0.18); border:3px dashed var(--gold);
        display:flex; align-items:center; justify-content:center;
        font:600 var(--dn-fs-xl) 'Cormorant Garamond',Georgia,serif; color:var(--gold-dark);
        pointer-events:none;
      }
      .docs-toolbar{
        display:flex; gap:10px; align-items:center; margin-bottom:18px; flex-wrap:wrap;
      }
      .docs-toolbar-spacer{flex:1}
      .docs-search-wrap{flex:0 0 360px; max-width:100%}
      .docs-search{
        width:100%; padding:8px 14px; border:1px solid var(--border); border-radius:var(--dn-r-sm);
        font:400 var(--dn-fs-base) 'Inter',system-ui; background:var(--card); color:var(--text);
      }
      .docs-search:focus{outline:none; border-color:var(--gold)}

      .docs-layout{
        display:grid; grid-template-columns: 280px 1fr; gap:18px;
        align-items:start; /* nav nie rośnie do wysokości main — przykleja się do góry */
        min-height:600px;
      }
      @media (max-width:1100px){ .docs-layout{grid-template-columns:1fr} }

      /* ─── LEFT NAV ─── */
      /* Sticky: przykleja się do góry viewportu podczas scrollowania długiej listy dokumentów.
         Wewnętrzny scroll uruchamia się dopiero gdy lista spraw nie mieści się w wysokości okna. */
      .docs-nav{
        background:var(--card); border:1px solid var(--border); border-radius:var(--dn-r-md);
        padding:12px 8px;
        position:sticky; top:20px;
        max-height:calc(100vh - 40px); overflow-y:auto;
      }
      @media (max-width:1100px){ .docs-nav{position:static; max-height:none} }
      .docs-nav-section{display:flex; flex-direction:column; gap:2px; margin-bottom:14px}
      .docs-nav-label{
        font:600 var(--dn-fs-xs)/1.4 'Inter',system-ui; color:var(--gold-dark);
        text-transform:uppercase; letter-spacing:0.15em;
        padding:14px 12px 6px; display:flex; align-items:center; gap:8px;
      }
      .docs-nav-label::after{content:''; flex:1; height:1px; background:linear-gradient(90deg,rgba(150,118,42,0.25),transparent)}
      /* Lista spraw rośnie do końca panelu nav — wewnętrzny scroll dziedziczy z .docs-nav */
      .docs-nav-cases{display:flex; flex-direction:column; gap:2px}
      .docs-nav-empty{padding:14px; font:400 var(--dn-fs-sm) 'Inter',system-ui; color:var(--text-4); text-align:center}
      .docs-nav-row{
        display:flex; align-items:center; gap:10px; padding:9px 12px; border-radius:var(--dn-r-sm);
        cursor:pointer; transition: background-color 0.12s, border-color 0.12s, color 0.12s, box-shadow 0.12s, opacity 0.12s, transform 0.12s, filter 0.12s; background:transparent; border:none; width:100%; text-align:left;
        font:500 var(--dn-fs-base)/1.3 'Inter',system-ui; color:var(--text-2);
      }
      .docs-nav-row:hover{background:var(--hover); color:var(--text)}
      .docs-nav-row.active{background:var(--gold-ghost); color:var(--text); font-weight:600}
      .docs-nav-row.active .docs-nav-cnt{background:var(--gold); color:#fff}
      .docs-nav-ic{font-size:var(--dn-fs-base); flex-shrink:0; width:20px; text-align:center}
      .docs-nav-lbl{flex:1; overflow:hidden; text-overflow:ellipsis; white-space:nowrap}
      .docs-nav-cnt{
        font:700 var(--dn-fs-xs) 'JetBrains Mono',monospace; color:var(--text-3);
        background:rgba(0,0,0,0.04); padding:2px 8px; border-radius:var(--dn-r-xl); min-width:24px; text-align:center;
      }
      .docs-nav-case .docs-nav-lbl{font-size:var(--dn-fs-sm)}

      /* ─── MAIN ─── */
      .docs-main{display:flex; flex-direction:column; gap:14px}
      .docs-main-head{
        display:flex; justify-content:space-between; align-items:flex-end; gap:14px;
        padding:8px 4px; border-bottom:1px solid var(--border-subtle); margin-bottom:6px; flex-wrap:wrap;
      }
      .docs-main-head-left{flex:1; min-width:200px}
      .docs-main-title{font:600 var(--dn-fs-lg) 'Cormorant Garamond',Georgia,serif; color:var(--text)}
      .docs-main-sub{font:400 var(--dn-fs-sm) 'Inter',system-ui; color:var(--text-3); margin-top:3px}
      .docs-scope-acts{display:flex; gap:8px}

      /* ── Batch streszczeń ── */
      .docs-batch-step{padding:6px 0}
      .docs-batch-step-h{
        font:600 var(--dn-fs-base) 'Inter',system-ui; color:var(--text); margin-bottom:6px;
        display:flex; align-items:center; gap:10px;
      }
      .docs-batch-step-num{
        display:inline-flex; align-items:center; justify-content:center;
        width:26px; height:26px; border-radius:50%; background:var(--gold-ghost);
        color:var(--gold-dark); font:700 var(--dn-fs-base) 'Inter',system-ui;
      }
      .docs-batch-sep{height:1px; background:var(--border-subtle); margin:18px 0}
      .docs-batch-preview{
        margin-top:12px; padding:12px 14px; background:var(--surface);
        border-radius:var(--dn-r-sm); border-left:3px solid var(--gold);
      }
      .docs-batch-preview-stats{display:flex; gap:10px; flex-wrap:wrap; margin-bottom:10px}
      .docs-batch-stat{
        font:600 var(--dn-fs-sm) 'JetBrains Mono',monospace; padding:3px 10px; border-radius:var(--dn-r-xl);
      }
      .docs-batch-stat.ok{background:rgba(74,122,96,0.10); color:var(--green)}
      .docs-batch-stat.warn{background:rgba(138,104,32,0.10); color:var(--amber)}
      .docs-batch-stat.info{background:rgba(74,112,144,0.10); color:var(--steel)}
      .docs-batch-preview-list{display:flex; flex-direction:column; gap:4px; max-height:200px; overflow-y:auto}
      .docs-batch-preview-item{
        display:grid; grid-template-columns:80px 1fr 80px; gap:10px; align-items:center;
        font:400 var(--dn-fs-sm) 'Inter',system-ui; padding:4px 0;
      }
      .docs-batch-preview-id{font:600 var(--dn-fs-xs) 'JetBrains Mono',monospace; color:var(--gold-dark)}
      .docs-batch-preview-name{color:var(--text-2); overflow:hidden; text-overflow:ellipsis; white-space:nowrap}
      .docs-batch-preview-len{font:500 var(--dn-fs-xs) 'JetBrains Mono',monospace; color:var(--text-3); text-align:right}
      .docs-batch-preview-more{font:400 var(--dn-fs-xs) 'Inter',system-ui; color:var(--text-3); text-align:center; padding:4px}
      .docs-batch-preview-warn{margin-top:10px; padding:8px 10px; background:rgba(138,104,32,0.06);
        border-radius:var(--dn-r-xs); font:400 var(--dn-fs-xs) 'Inter',system-ui; color:var(--amber)}
      .docs-batch-preview-info{margin-top:8px; padding:8px 10px; background:rgba(74,112,144,0.05);
        border-radius:var(--dn-r-xs); font:400 var(--dn-fs-xs) 'Inter',system-ui; color:var(--text-3)}

      .docs-cats{display:flex; flex-wrap:wrap; gap:6px; margin-bottom:6px}
      .docs-cat{
        padding:6px 12px; border-radius:var(--dn-r-sm); background:var(--surface); border:1px solid var(--border-subtle);
        font:500 var(--dn-fs-sm) 'Inter',system-ui; color:var(--text-2); cursor:pointer; transition: background-color 0.12s, border-color 0.12s, color 0.12s, box-shadow 0.12s, opacity 0.12s, transform 0.12s, filter 0.12s;
        display:inline-flex; align-items:center; gap:8px;
      }
      .docs-cat:hover{background:var(--hover); color:var(--text)}
      .docs-cat.active{background:var(--gold-ghost); border-color:var(--gold); color:var(--gold-dark); font-weight:600}
      .docs-cat-cnt{font:700 var(--dn-fs-xs) 'JetBrains Mono',monospace; opacity:0.65}

      /* BLOK 1: sortbar + quick-filter chipy */
      .docs-sortbar{display:flex; justify-content:space-between; align-items:center; gap:12px;
                    margin-bottom:10px; flex-wrap:wrap}
      .docs-sortbar-left{display:flex; align-items:center; gap:8px}
      .docs-sortbar-lbl{font:500 var(--dn-fs-sm) 'Inter',system-ui; color:var(--text-3)}
      .docs-sortbar-select{padding:5px 10px; border:1px solid var(--border); border-radius:var(--dn-r-xs);
                          font:400 var(--dn-fs-sm) 'Inter',system-ui; color:var(--text); background:var(--card)}
      .docs-sortbar-chips{display:flex; flex-wrap:wrap; gap:5px}
      .docs-chip{padding:4px 10px; border-radius:var(--dn-r-xl); background:var(--surface); border:1px solid var(--border-subtle);
                font:500 var(--dn-fs-xs) 'Inter',system-ui; color:var(--text-3); cursor:pointer; transition: background-color 0.12s, border-color 0.12s, color 0.12s, box-shadow 0.12s, opacity 0.12s, transform 0.12s, filter 0.12s}
      .docs-chip:hover{background:var(--hover); color:var(--text-2)}
      .docs-chip.active{background:var(--gold-ghost); border-color:var(--gold); color:var(--gold-dark); font-weight:600}

      /* BLOK 1: split-pane lista | inline PDF */
      .docs-split{display:flex; flex-direction:column; gap:8px}
      .docs-split-active{flex-direction:row; gap:14px; min-height:0}
      .docs-split-active .docs-list{flex:1 1 50%; max-width:50%; max-height:78vh; overflow-y:auto}
      @media (max-width:1400px){
        .docs-split-active .docs-list{flex:1 1 42%; max-width:42%}
      }
      .docs-preview-pane{
        flex:1 1 50%; min-width:0; display:flex; flex-direction:column;
        background:var(--card); border:1px solid var(--border); border-radius:var(--dn-r-md); overflow:hidden;
        position:sticky; top:20px; max-height:calc(100vh - 40px);
      }
      .docs-preview-head{
        display:flex; justify-content:space-between; align-items:center; gap:10px;
        padding:10px 14px; border-bottom:1px solid var(--border-subtle);
      }
      .docs-preview-title{font:500 var(--dn-fs-base) 'Inter',system-ui; color:var(--text);
                         overflow:hidden; text-overflow:ellipsis; white-space:nowrap; flex:1; min-width:0}
      .docs-preview-acts{display:flex; gap:5px; flex-shrink:0}
      .docs-preview-iframe{flex:1; border:none; background:#f5f5f5; min-height:600px}
      /* Podgląd obrazów (JPEG/PNG/GIF/WEBP) — img w kontenerze ze scrollem dla dużych obrazów */
      .docs-preview-img-wrap{flex:1; overflow:auto; background:#f0f0f0; padding:14px;
                             display:flex; align-items:flex-start; justify-content:center;
                             min-height:600px}
      .docs-preview-img{max-width:100%; height:auto; border:1px solid var(--border);
                        background:#fff; box-shadow:0 2px 8px rgba(0,0,0,0.08); border-radius:var(--dn-r-xs)}

      .docs-list{display:flex; flex-direction:column; gap:8px}
      .docs-empty{padding:48px; text-align:center; color:var(--text-4); font:400 var(--dn-fs-base) 'Inter',system-ui;
                  background:var(--card); border:1px dashed var(--border); border-radius:var(--dn-r-md)}

      .docs-row{
        background:var(--card); border:1px solid var(--border); border-radius:var(--dn-r-sm);
        transition:border-color 0.12s, box-shadow 0.12s;
      }
      .docs-row:hover{border-color:var(--gold); box-shadow:var(--sh-card-hover, 0 4px 16px rgba(0,0,0,0.05))}
      .docs-row-picked{border-color:var(--gold); background:linear-gradient(180deg, var(--gold-ghost), var(--card))}
      .docs-row-head{display:flex; gap:14px; padding:12px 16px; align-items:flex-start}
      .docs-row-pick{display:flex; align-items:center; padding-top:13px; flex-shrink:0; cursor:pointer}
      .docs-row-pick-cb{width:18px; height:18px; cursor:pointer; accent-color:var(--gold-dark)}

      /* Pasek akcji zbiorczych */
      .docs-bulk-bar{
        display:flex; justify-content:space-between; align-items:center; gap:14px; flex-wrap:wrap;
        padding:12px 18px; margin-bottom:10px; border-radius:var(--dn-r-sm);
        background:linear-gradient(135deg, var(--gold-ghost), var(--card));
        border:1px solid var(--gold);
        box-shadow:0 2px 8px rgba(150,118,42,0.10);
      }
      .docs-bulk-info{display:flex; gap:10px; align-items:baseline; flex-wrap:wrap}
      .docs-bulk-count{font:500 var(--dn-fs-base) 'Inter',system-ui; color:var(--text)}
      .docs-bulk-count strong{font-family:'JetBrains Mono',monospace; color:var(--gold-dark); font-size:var(--dn-fs-md)}
      .docs-bulk-hint{font:400 var(--dn-fs-xs) 'Inter',system-ui; color:var(--text-3); font-style:italic}
      .docs-bulk-acts{display:flex; gap:6px; flex-wrap:wrap}
      .docs-row-ic{
        width:42px; height:42px; flex-shrink:0; border-radius:var(--dn-r-sm);
        display:flex; align-items:center; justify-content:center;
        font:700 var(--dn-fs-xs) 'JetBrains Mono',monospace; letter-spacing:0.05em;
      }
      .docs-row-main{flex:1; min-width:0}
      .docs-row-title{
        font:500 var(--dn-fs-base)/1.35 'Inter',system-ui; color:var(--text); margin-bottom:5px;
        overflow:hidden; text-overflow:ellipsis;
      }
      .docs-row-kl{color:var(--gold-dark); font-weight:700; margin-left:6px}
      .docs-row-meta{
        display:flex; flex-wrap:wrap; gap:10px; align-items:center;
        font:400 var(--dn-fs-xs) 'Inter',system-ui; color:var(--text-3);
      }
      .docs-row-case{font-weight:600; color:var(--text-2)}
      .docs-row-case-empty{color:var(--amber)}
      .docs-row-cat{font-weight:600}
      .docs-row-date,.docs-row-size{font-family:'JetBrains Mono',monospace}
      .docs-row-srcbadge{
        font:700 var(--dn-fs-xs) 'Inter',system-ui; padding:2px 7px; border-radius:var(--dn-r-xl);
        text-transform:uppercase; letter-spacing:0.06em;
      }
      .docs-row-ocr{font:600 var(--dn-fs-xs) 'Inter',system-ui; color:var(--green)}
      .docs-row-term-badge{
        font:700 var(--dn-fs-xs) 'Inter',system-ui; padding:2px 8px; border-radius:var(--dn-r-xl);
        background:rgba(181,161,124,0.15); color:var(--gold-dark); cursor:pointer;
        text-transform:uppercase; letter-spacing:0.04em; white-space:nowrap;
        border:1px solid rgba(181,161,124,0.30);
      }
      .docs-row-term-badge:hover{background:var(--gold-ghost); border-color:var(--gold)}
      .docs-row-status{font:600 var(--dn-fs-xs) 'Inter',system-ui; padding:2px 8px; border-radius:var(--dn-r-xl);
                       letter-spacing:0.03em}
      .docs-row-deadline{font:700 var(--dn-fs-xs) 'JetBrains Mono',monospace; padding:2px 9px; border-radius:var(--dn-r-xl)}
      .docs-row-deadline-norm{background:rgba(150,118,42,0.10); color:var(--gold-dark)}
      .docs-row-deadline-warn{background:rgba(138,104,32,0.12); color:var(--amber)}
      .docs-row-deadline-crit{background:rgba(160,64,64,0.12); color:var(--red)}
      .docs-row-deadline-past{background:rgba(160,64,64,0.18); color:var(--red); text-decoration:line-through}
      .docs-row-pinpoint{font:600 var(--dn-fs-xs) 'JetBrains Mono',monospace; color:var(--text-2);
                         background:var(--surface); padding:1px 7px; border-radius:var(--dn-r-xs);
                         border:1px solid var(--border-subtle)}
      .docs-row-uwaga{margin-top:7px; padding:6px 10px; background:rgba(255,237,200,0.40);
                      border-left:2px solid var(--gold); border-radius:0 var(--dn-r-xs) var(--dn-r-xs) 0;
                      font:400 var(--dn-fs-sm)/1.45 'Inter',system-ui; color:var(--text-2)}

      /* BLOK 3: drag&drop */
      .docs-row[draggable="true"]{cursor:grab}
      .docs-row[draggable="true"]:active{cursor:grabbing}
      .docs-row-dragging{opacity:0.4}
      .docs-nav-row-dragover{
        background:var(--gold-ghost) !important; border:2px dashed var(--gold);
        transform:scale(1.02); transition:transform 0.1s;
      }
      /* BLOK #43: drop-target = wiersz nad którym najechano w trakcie drag */
      .docs-row-droptarget{
        background:var(--gold-ghost) !important;
        border:2px dashed var(--gold) !important;
        box-shadow:0 6px 20px rgba(170,135,72,0.20);
        transition: background-color 0.12s, border-color 0.12s, color 0.12s, box-shadow 0.12s, opacity 0.12s, transform 0.12s, filter 0.12s;
      }
      .docs-row-droptarget::after{
        content:'⇩ Powiąż z tym dokumentem';
        position:absolute; top:6px; right:14px;
        font:700 var(--dn-fs-xs) 'Inter',system-ui; color:var(--gold-dark);
        background:#fff; padding:2px 8px; border-radius:var(--dn-r-xl);
        border:1px solid var(--gold); pointer-events:none;
      }
      .docs-row{position:relative}
      /* Załącznik — wcięcie + lewa pionowa linia (drzewko) */
      .docs-row-child{
        border-left:2px solid var(--gold-dark); border-radius:0 var(--dn-r-md) var(--dn-r-md) 0;
        background:rgba(170,135,72,0.04);
      }
      .docs-row-child:hover{background:rgba(170,135,72,0.08)}
      .docs-row-tree-connector{
        position:absolute; left:-12px; top:22px; width:12px; height:18px;
        border-left:2px solid var(--gold-dark); border-bottom:2px solid var(--gold-dark);
        border-bottom-left-radius:var(--dn-r-xs);
      }
      .docs-row-child-marker{
        font:700 var(--dn-fs-xs) 'Inter',system-ui; color:var(--gold-dark);
        background:var(--gold-ghost); padding:2px 8px; border-radius:var(--dn-r-xl);
        text-transform:uppercase; letter-spacing:0.04em;
      }
      /* Badge odpowiedzi — strzałka↩ z parent ID */
      .docs-row-odpow-badge{
        font:700 var(--dn-fs-xs) 'Inter',system-ui; color:#fff;
        background:linear-gradient(135deg, var(--gold-dark), var(--gold));
        padding:2px 9px; border-radius:var(--dn-r-xl);
        text-transform:uppercase; letter-spacing:0.04em;
        box-shadow:0 1px 3px rgba(150,118,42,0.30);
      }
      /* Popup menu wyboru typu powiązania (po drop) */
      .docs-link-menu{
        animation: docsMenuFadeIn 0.15s ease;
      }
      @keyframes docsMenuFadeIn{from{opacity:0;transform:translateY(-4px)}to{opacity:1;transform:translateY(0)}}
      .docs-bulk-danger{color:var(--red); border-color:rgba(160,64,64,0.30)}
      .docs-bulk-danger:hover{background:rgba(160,64,64,0.08); color:var(--red)}

      /* BLOK 4: graf + linki */
      .docs-graph-wrap{background:var(--surface); border:1px solid var(--border-subtle); border-radius:var(--dn-r-md);
                      padding:12px; max-height:60vh; overflow:auto}
      .docs-graph-svg{width:100%; height:auto; display:block}
      .docs-graph-legend{display:flex; flex-wrap:wrap; gap:14px; padding:10px 14px;
                        font:500 var(--dn-fs-xs) 'Inter',system-ui; color:var(--text-2)}
      .docs-graph-leg{display:inline-flex; align-items:center; gap:5px}
      .docs-graph-leg-dot{width:10px; height:10px; border-radius:50%; display:inline-block}
      /* OCR expanded panel — pokazuje treść wyciągniętą z PDF/JPG przez Tesseract */
      .docs-row-ocr-full{margin-top:10px; padding:10px 12px; border-radius:var(--dn-r-sm);
                         background:rgba(74,112,144,0.06); border:1px solid rgba(74,112,144,0.18);
                         font:400 var(--dn-fs-sm)/1.55 'Inter',system-ui}
      .docs-row-ocr-h{display:flex; justify-content:space-between; align-items:baseline;
                      margin-bottom:6px; flex-wrap:wrap; gap:8px}
      .docs-row-ocr-lbl{font:600 var(--dn-fs-xs) 'Inter',system-ui; color:var(--steel,#4A7090);
                        letter-spacing:0.04em; text-transform:uppercase}
      .docs-row-ocr-meta{font:500 var(--dn-fs-xs) 'JetBrains Mono',monospace; color:var(--text-4)}
      .docs-row-ocr-text{max-height:240px; overflow-y:auto; padding:8px 10px;
                         background:var(--card); border:1px solid var(--border-subtle); border-radius:var(--dn-r-xs);
                         font:400 var(--dn-fs-xs)/1.5 'JetBrains Mono',monospace; color:var(--text-2);
                         white-space:pre-wrap; word-wrap:break-word}
      .docs-row-ocr-acts{display:flex; gap:6px; margin-top:8px; flex-wrap:wrap}
      .docs-row-linki{margin-top:7px; display:flex; flex-wrap:wrap; gap:5px; align-items:center}
      .docs-row-linki-lbl{font:600 var(--dn-fs-xs) 'Inter',system-ui; color:var(--gold-dark);
                         text-transform:uppercase; letter-spacing:0.08em}
      .docs-row-linki-pill{font:500 var(--dn-fs-xs) 'JetBrains Mono',monospace; padding:3px 9px; border-radius:var(--dn-r-xl);
                          background:rgba(150,118,42,0.10); color:var(--gold-dark);
                          display:inline-flex; align-items:center; gap:4px; transition: background-color .15s, border-color .15s, color .15s, box-shadow .15s, opacity .15s, transform .15s, filter .15s}
      .docs-row-linki-pill:hover{background:rgba(150,118,42,0.20); transform:translateY(-1px)}
      .docs-row-linki-pill-broken{background:rgba(160,64,64,0.10); color:var(--red); text-decoration:line-through}
      /* Zwrotne (przychodzące) powiązania — odróżnione kolorem (szarość/błękit dla kontekstu) */
      .docs-row-linki-pill-rev{background:rgba(74,112,144,0.10); color:var(--steel,#4A7090)}
      .docs-row-linki-pill-rev:hover{background:rgba(74,112,144,0.20)}
      .docs-links-pick{max-height:260px; overflow-y:auto; border:1px solid var(--border-subtle);
                      border-radius:var(--dn-r-xs); padding:6px; background:var(--surface); margin-top:4px}
      .docs-links-row{display:flex; gap:8px; align-items:center; padding:6px 8px;
                     font:400 var(--dn-fs-sm) 'Inter',system-ui; color:var(--text-2); border-radius:var(--dn-r-xs);
                     transition:background .15s}
      .docs-links-row:hover{background:var(--hover)}
      .docs-link-typ:disabled{opacity:0.5; cursor:not-allowed}

      /* BLOK 2: edytor meta — grid + sekcje */
      .docs-meta-section{margin-bottom:18px}
      .docs-meta-section-lbl{font:600 var(--dn-fs-xs) 'Inter',system-ui; color:var(--gold-dark);
                            text-transform:uppercase; letter-spacing:0.1em; margin-bottom:8px}
      .docs-meta-grid{display:grid; grid-template-columns:1fr 1fr; gap:12px}
      @media (max-width:600px){ .docs-meta-grid{grid-template-columns:1fr} }
      .docs-row-summary-toggle{
        margin-top:8px; padding:6px 10px; background:var(--surface); border-radius:var(--dn-r-xs);
        font:400 var(--dn-fs-sm)/1.5 'Inter',system-ui; color:var(--text-2); cursor:pointer;
        border-left:2px solid var(--gold);
      }
      .docs-row-summary-toggle:hover{background:var(--gold-ghost)}
      .docs-row-summary-add{
        margin-top:8px; padding:5px 10px; background:transparent; border:1px dashed var(--border);
        border-radius:var(--dn-r-xs); font:500 var(--dn-fs-xs) 'Inter',system-ui; color:var(--text-3); cursor:pointer;
      }
      .docs-row-summary-add:hover{border-color:var(--gold); color:var(--gold-dark)}
      .docs-row-summary-full{
        margin-top:10px; padding:12px 14px; background:var(--gold-ghost);
        border-radius:var(--dn-r-sm); border-left:3px solid var(--gold);
      }
      .docs-row-summary-text{
        font:400 var(--dn-fs-base)/1.6 'Inter',system-ui; color:var(--text);
      }
      .docs-row-summary-acts{display:flex; gap:6px; margin-top:10px}

      .docs-row-acts{display:flex; gap:4px; flex-shrink:0}
      .docs-act{
        width:32px; height:32px; border-radius:var(--dn-r-xs); background:transparent; border:1px solid transparent;
        font-size:var(--dn-fs-base); cursor:pointer; transition: background-color 0.12s, border-color 0.12s, color 0.12s, box-shadow 0.12s, opacity 0.12s, transform 0.12s, filter 0.12s;
        display:flex; align-items:center; justify-content:center;
      }
      .docs-act:hover{background:var(--hover); border-color:var(--border)}
      .docs-act-danger:hover{background:rgba(160,64,64,0.08); border-color:rgba(160,64,64,0.30); color:var(--red)}
      .docs-act-disabled{opacity:0.30; cursor:not-allowed}
      .docs-act-disabled:hover{background:transparent; border-color:transparent}
      .docs-act-done{background:rgba(74,122,96,0.10); color:var(--green)}
      .docs-act-done:hover{background:rgba(74,122,96,0.18); border-color:var(--green); color:var(--green)}

      /* Akcja OCR — tekstowa etykieta zamiast emoji-lupy (która myliła się z "Search") */
      .docs-act-ocr{
        font: 700 var(--dn-fs-xs) 'JetBrains Mono', Consolas, monospace;
        letter-spacing: 0.6px;
        color: var(--gold-dark);
        background: rgba(150,118,42,0.06);
        border: 1px solid rgba(150,118,42,0.18);
      }
      .docs-act-ocr:hover{
        background: var(--gold-ghost);
        border-color: var(--gold);
        color: var(--gold-dark);
      }
      .docs-act-ocr.docs-act-done{
        background: rgba(74,122,96,0.12);
        border-color: rgba(74,122,96,0.30);
        color: var(--green);
      }
      .docs-act-ocr.docs-act-done:hover{
        background: rgba(74,122,96,0.20);
        border-color: var(--green);
      }
      .docs-act-ocr-lbl{
        display: inline-block; line-height: 1;
      }

      /* ─── MODAL ─── */
      .docs-modal-back{
        position:fixed; inset:0; background:rgba(12,31,20,0.45); z-index:calc(var(--dn-warstwa-dymek) + 4);
        display:flex; align-items:center; justify-content:center; padding:24px;
        animation: docsFadeIn 0.15s ease;
      }
      @keyframes docsFadeIn{from{opacity:0}to{opacity:1}}
      /* Modal: max wysokość 92vh; header + sub + footer pozostają widoczne (sticky),
         body przewija się gdy treść jest za długa (np. lista 100+ powiązanych dokumentów). */
      .docs-modal{
        background:var(--card); border-radius:var(--dn-r-lg); max-width:560px; width:100%;
        max-height:92vh; display:flex; flex-direction:column;
        box-shadow:0 20px 60px rgba(0,0,0,0.30); overflow:hidden;
      }
      .docs-modal-wide{max-width:720px}
      .docs-modal-h{
        flex:0 0 auto;
        display:flex; justify-content:space-between; align-items:center;
        padding:18px 22px; border-bottom:1px solid var(--border-subtle);
        background:var(--card); z-index:calc(var(--dn-warstwa-tresc) + 1);
      }
      .docs-modal-h h3{font:500 var(--dn-fs-lg) 'Cormorant Garamond',Georgia,serif; color:var(--text); margin:0}
      .docs-modal-x{
        background:transparent; border:none; font-size:var(--dn-fs-lg); color:var(--text-3); cursor:pointer;
        width:32px; height:32px; border-radius:var(--dn-r-xs);
      }
      .docs-modal-x:hover{background:var(--hover); color:var(--text)}
      .docs-modal-sub{
        flex:0 0 auto;
        padding:8px 22px; font:400 var(--dn-fs-sm) 'Inter',system-ui; color:var(--text-3);
        border-bottom:1px solid var(--border-subtle); background:var(--surface);
      }
      .docs-modal-body{flex:1 1 auto; padding:18px 22px; overflow-y:auto; min-height:0;}
      .docs-modal-foot{
        flex:0 0 auto;
        display:flex; gap:8px; padding:14px 22px; justify-content:flex-end;
        background:var(--surface); border-top:1px solid var(--border-subtle); flex-wrap:wrap;
        z-index:calc(var(--dn-warstwa-tresc) + 1);
      }
      .docs-prompts{padding:14px 22px; display:flex; flex-direction:column; gap:8px}
      .docs-prompt-opt{
        text-align:left; padding:12px 16px; background:var(--surface); border:1px solid var(--border);
        border-radius:var(--dn-r-sm); cursor:pointer; transition: background-color 0.12s, border-color 0.12s, color 0.12s, box-shadow 0.12s, opacity 0.12s, transform 0.12s, filter 0.12s;
      }
      .docs-prompt-opt:hover{background:var(--gold-ghost); border-color:var(--gold)}
      .docs-prompt-lbl{font:600 var(--dn-fs-base) 'Inter',system-ui; color:var(--text); margin-bottom:3px}
      .docs-prompt-desc{font:400 var(--dn-fs-sm)/1.45 'Inter',system-ui; color:var(--text-3)}

      /* Menu kategorii (akcja ) */
      .docs-cat-opts{display:flex; flex-direction:column; gap:8px; margin-bottom:14px}
      .docs-cat-opt{
        display:flex; gap:12px; align-items:flex-start;
        padding:12px 14px; background:var(--surface); border:1px solid var(--border);
        border-radius:var(--dn-r-sm); cursor:pointer; transition: background-color 0.12s, border-color 0.12s, color 0.12s, box-shadow 0.12s, opacity 0.12s, transform 0.12s, filter 0.12s;
      }
      .docs-cat-opt:hover{background:var(--gold-ghost); border-color:var(--gold)}
      .docs-cat-opt.active{background:var(--gold-ghost); border-color:var(--gold); box-shadow:0 0 0 1px var(--gold)}
      .docs-cat-opt input[type=radio]{margin-top:3px; flex-shrink:0}
      .docs-cat-opt-lbl{font:600 var(--dn-fs-base) 'Inter',system-ui; color:var(--text); margin-bottom:3px}
      .docs-cat-opt-desc{font:400 var(--dn-fs-sm)/1.45 'Inter',system-ui; color:var(--text-3)}
      .docs-cat-kluczowy{
        display:flex; gap:10px; align-items:flex-start; padding:12px 14px;
        background:rgba(181,161,124,0.08); border:1px solid var(--gold-ghost);
        border-radius:var(--dn-r-sm); cursor:pointer; font:400 var(--dn-fs-base)/1.5 'Inter',system-ui; color:var(--text-2);
      }
      .docs-cat-kluczowy input{margin-top:3px; flex-shrink:0}
    `;
    document.head.appendChild(s);
  }

  // ─── Bootstrap modułu ──────────────────────────────────────
  function boot(){
    injectStyles();
    bootRepo();

    // Hook do routera goTab — render gdy wchodzimy w sekcję #akta
    function hookRouter(){
      if(typeof window.goTab !== 'function'){ setTimeout(hookRouter, 300); return; }
      if(window.goTab.__docsHooked) return;
      const _g = window.goTab;
      window.goTab = function(t){
        const r = _g.apply(this, arguments);
        try { if(t === 'akta') refresh(false); } catch(e){ console.warn('[docs] router hook', e); }
        return r;
      };
      window.goTab.__docsHooked = true;
    }
    hookRouter();

    // Korekta liczników dokumentów: po każdym produkcyjnym __odswiezCounters (które ustawia
    // sb-cnt-docs=total i nie ustawia sb-cnt-akta) reaplikuj poprawne wartości z STATE.docs.
    (function patchCounters(){
      if(typeof window.__odswiezCounters !== 'function'){ setTimeout(patchCounters, 300); return; }
      if(window.__odswiezCounters.__docsCountPatched) return;
      const _oc = window.__odswiezCounters;
      window.__odswiezCounters = async function(){
        let r; try { r = await _oc.apply(this, arguments); } catch(e){ window.__danacoUsterka && window.__danacoUsterka(e, 'hub-docs.redesign.js:3446'); }
        try { updateSidebarDocCounts(); } catch(e){ window.__danacoUsterka && window.__danacoUsterka(e, 'hub-docs.redesign.js:3447'); }
        return r;
      };
      window.__odswiezCounters.__docsCountPatched = true;
    })();

    // Pierwszy render po załadowaniu vault
    let n = 0;
    const tick = setInterval(() => {
      n++;
      if(n > 30){ clearInterval(tick); return; }
      if(window.__VAULT_BY_FOLDER){
        clearInterval(tick);
        refresh(false);
      }
    }, 500);

    console.debug('[DANACO Docs Repo] gotowy');
  }
  if(document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();

  // Eksport API dla zewnętrznych wywołań (np. po reindeksie)
  window.docsRepoRefresh = refresh;
  window.renderDocsRepo = () => refresh(false);
  // Per-case mount: używany przez crmRenderAktaSprawy w hub-protokol.js
  window.docsRepoMountForCase = mountForCase;
  // Ustaw scope globalnego widoku #akta i przerenderuj.
  //  'all'        → "Akta spraw"  (wszystkie, pogrupowane po sprawach w nawigatorze)
  //  'unassigned' → "Dokumenty"   (nieprzypisane: nowe ze skrzynki / zeskanowane / od Claude bez sprawy)
  window.docsRepoSetScope = function(scope){
    scope = scope || 'all';
    STATE.selectedScope = scope;
    STATE.selectedCat   = 'all';
    STATE.search        = '';
    _docLimit           = 50;
    STATE.targetMainId  = 'docs-main';   // globalny widok (mountForCase używa 'docs-main-case')
    // Nawigacja do sekcji #akta (goTab czyści active na wszystkich sb-link wg data-tab;
    // nasze przyciski nie mają data-tab, więc po goTab ŻADEN nie jest aktywny)...
    try { if(typeof window.goTab === 'function') window.goTab('akta'); } catch(e){ window.__danacoUsterka && window.__danacoUsterka(e, 'hub-docs.redesign.js:3486'); }
    // ...więc aktywność ustawiamy ręcznie: podświetl TYLKO przycisk zgodny ze scope
    // (Akta spraw = all, Dokumenty = unassigned) — koniec mylącego dublowania.
    try {
      document.querySelectorAll('.sb-link[data-scope]').forEach(function(b){
        b.classList.toggle('active', (b.dataset.scope || 'all') === scope);
      });
    } catch(e){ window.__danacoUsterka && window.__danacoUsterka(e, 'hub-docs.redesign.js:3493'); }
    refresh(false);
  };

  // BLOK 3: Generator listy załączników dla edytora pism.
  // Wywołanie: window.danacoListaZalacznikow(caseFolder, {format: 'markdown'|'plain'|'html'})
  // Zwraca string z numerowaną listą dokumentów z kategorią 'zalaczniki' dla danej sprawy.
  window.danacoListaZalacznikow = async function(caseFolder, opts){
    opts = opts || {};
    const fmt = opts.format || 'plain';
    // Świeży fetch żeby uwzględnić ewentualne zmiany z innych kart
    const data = await loadAll();
    const docs = data.docs.filter(d => d.case_folder === caseFolder && catNorm(d.cat) === 'zalaczniki');
    if(!docs.length) return '';
    if(fmt === 'html'){
      return '<ol>' + docs.map(d => {
        const pp = (d.karty_od || d.karty_do) ? ' (k. ' + (d.karty_od||'?') + (d.karty_do && d.karty_do !== d.karty_od ? '-'+d.karty_do : '') + ')' : '';
        return '<li>' + esc(d.nazwa) + esc(pp) + '</li>';
      }).join('') + '</ol>';
    }
    if(fmt === 'markdown'){
      return docs.map((d,i) => {
        const pp = (d.karty_od || d.karty_do) ? ' (k. ' + (d.karty_od||'?') + (d.karty_do && d.karty_do !== d.karty_od ? '-'+d.karty_do : '') + ')' : '';
        return (i+1) + '. ' + d.nazwa + pp;
      }).join('\n');
    }
    // plain (do edytora WYSIWYG jako tekst)
    return docs.map((d,i) => {
      const pp = (d.karty_od || d.karty_do) ? ' (k. ' + (d.karty_od||'?') + (d.karty_do && d.karty_do !== d.karty_od ? '-'+d.karty_do : '') + ')' : '';
      return (i+1) + ') ' + d.nazwa + pp;
    }).join('\n');
  };
})();
