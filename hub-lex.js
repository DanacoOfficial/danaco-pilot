/* ═════════════════════════════════════════════════════════════
   DANACO HUB — Biblioteka materiałów LEX (sekcja #biblioteka)
   ─────────────────────────────────────────────────────────────
   Renderuje globalną bibliotekę materiałów prawnych:
   - upload pliku (PDF/DOCX/MD/TXT/HTML/RTF/ODT) → POST /api/lex/upload
   - upload tekstu (textarea / markdown)          → POST /api/lex/text
   - lista materiałów z grupowaniem po kategorii  → GET /api/lex/items
   - akcje per-item: podgląd, pobierz, edytuj, przypisz do spraw, usuń
   - przypisanie do jednej LUB wielu spraw (multi-select)
   ═════════════════════════════════════════════════════════════ */
(function(){
  'use strict';

  // ─── Inline SVG icon helper (styl liniowy, currentColor, ~1em) ───
  function _ico(n){
    var P={
      eye:'<circle cx="12" cy="12" r="3"/><path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7-10-7-10-7z"/>',
      download:'<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" y1="15" x2="12" y2="3"/>',
      edit:'<path d="M12 20h9"/><path d="M16.5 3.5a2.12 2.12 0 0 1 3 3L7 19l-4 1 1-4 12.5-12.5z"/>',
      link:'<path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71"/><path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71"/>',
      trash:'<polyline points="3 6 5 6 21 6"/><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/>',
      print:'<polyline points="6 9 6 2 18 2 18 9"/><path d="M6 18H4a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-2"/><rect x="6" y="14" width="12" height="8"/>',
      gear:'<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z"/>',
      copy:'<rect x="9" y="9" width="13" height="13" rx="2" ry="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/>',
      sparkles:'<path d="M12 3l1.9 5.1L19 10l-5.1 1.9L12 17l-1.9-5.1L5 10l5.1-1.9z"/>',
      paperclip:'<path d="M21.44 11.05l-9.19 9.19a6 6 0 0 1-8.49-8.49l9.19-9.19a4 4 0 0 1 5.66 5.66l-9.2 9.19a2 2 0 0 1-2.83-2.83l8.49-8.48"/>',
      book:'<path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20"/><path d="M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2z"/>',
      folder:'<path d="M22 19a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5l2 3h9a2 2 0 0 1 2 2z"/>',
      file:'<path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/>',
      save:'<path d="M19 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11l5 5v11a2 2 0 0 1-2 2z"/><polyline points="17 21 17 13 7 13 7 21"/><polyline points="7 3 7 8 15 8"/>',
      search:'<circle cx="11" cy="11" r="8"/><line x1="21" y1="21" x2="16.65" y2="16.65"/>',
      import:'<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" y1="15" x2="12" y2="3"/>',
      x:'<line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/>',
      check:'<polyline points="20 6 9 17 4 12"/>',
      warn:'<path d="M10.29 3.86 1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z"/><line x1="12" y1="9" x2="12" y2="13"/><line x1="12" y1="17" x2="12.01" y2="17"/>',
      unlock:'<rect x="3" y="11" width="18" height="11" rx="2" ry="2"/><path d="M7 11V7a5 5 0 0 1 9.9-1"/>',
      plus:'<line x1="12" y1="5" x2="12" y2="19"/><line x1="5" y1="12" x2="19" y2="12"/>',
      refresh:'<polyline points="23 4 23 10 17 10"/><polyline points="1 20 1 14 7 14"/><path d="M3.51 9a9 9 0 0 1 14.85-3.36L23 10M1 14l4.64 4.36A9 9 0 0 0 20.49 15"/>'
    };
    return '<svg viewBox="0 0 24 24" width="1em" height="1em" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" style="vertical-align:-0.12em;flex-shrink:0">'+(P[n]||'')+'</svg>';
  }

  const API = window.__DANACO_API_BASE__ || location.origin;

  const STATE = {
    items: [],
    kategorie: ['KK', 'KPK', 'KPC', 'KPA', 'UKSC', 'Orzecznictwo', 'Doktryna', 'Inne'],
    selectedKat: 'all',
    selectedScope: 'all',   // 'all' | 'unassigned' | <case_folder>
    search: '',
    previewItemId: null,    // ID materiału w inline viewer (split-pane); null = zamknięte
  };

  // ─── helpers ─────────────────────────────────────────────────
  function esc(s){
    return String(s==null?'':s).replace(/[&<>"]/g, c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));
  }
  function toast(msg, kind){
    if(typeof window.toast === 'function'){ window.toast(msg, kind||'ok'); return; }
    console.log('[lex]', kind||'info', msg);
  }
  async function apiGet(url){
    try{ const r = await fetch(API+url, {cache:'no-store'}); if(!r.ok) return null; return await r.json(); }
    catch(e){ console.warn('[lex] GET', url, e); return null; }
  }
  async function apiPost(url, body){
    try{
      const r = await fetch(API+url, {method:'POST', headers:{'Content-Type':'application/json'}, body: JSON.stringify(body||{})});
      if(!r.ok){ const t = await r.text().catch(()=>'?'); throw new Error('HTTP '+r.status+': '+t.slice(0,200)); }
      return await r.json();
    } catch(e){ throw e; }
  }
  async function apiDelete(url){
    try{ const r = await fetch(API+url, {method:'DELETE'}); if(!r.ok) throw new Error('HTTP '+r.status); return await r.json(); }
    catch(e){ throw e; }
  }

  function fmtDate(iso){
    if(!iso) return '—';
    try { return new Date(iso).toLocaleDateString('pl-PL', {day:'numeric',month:'short',year:'numeric'}); }
    catch(e){ return iso; }
  }
  function fmtSize(kb){
    if(!kb) return '—';
    return kb < 1024 ? kb+' KB' : (kb/1024).toFixed(1)+' MB';
  }

  // ── Minimalny Markdown renderer (bez zewn. zależności) ─────────────────────
  // Obsługuje: # ## ### nagłówki · **bold** · *italic* · `code` · ```block``` ·
  //   - listy · 1. numerowane · > cytat · [text](url) · paragrafy · linie poziome ---
  // HTML escapowany przed parsowaniem (bezpieczne dla treści użytkownika).
  function renderMarkdown(src){
    if(!src) return '';
    let txt = esc(String(src));
    // Bloki kodu ``` ``` — najpierw, żeby ich zawartość nie była dalej parsowana
    const codeBlocks = [];
    txt = txt.replace(/```([\s\S]*?)```/g, (_, code) => {
      codeBlocks.push(code.trim());
      return `@@LEXCB_${codeBlocks.length-1}@@`;
    });
    // Inline code `...`
    txt = txt.replace(/`([^`\n]+)`/g, '<code class="lex-md-code">$1</code>');
    // Nagłówki
    txt = txt.replace(/^######\s+(.*)$/gm, '<h6 class="lex-md-h6">$1</h6>');
    txt = txt.replace(/^#####\s+(.*)$/gm, '<h5 class="lex-md-h5">$1</h5>');
    txt = txt.replace(/^####\s+(.*)$/gm, '<h4 class="lex-md-h4">$1</h4>');
    txt = txt.replace(/^###\s+(.*)$/gm, '<h3 class="lex-md-h3">$1</h3>');
    txt = txt.replace(/^##\s+(.*)$/gm, '<h2 class="lex-md-h2">$1</h2>');
    txt = txt.replace(/^#\s+(.*)$/gm, '<h1 class="lex-md-h1">$1</h1>');
    // Cytaty (linie zaczynające się od `>`)
    txt = txt.replace(/^(?:>\s?.*(?:\n|$))+?/gm, m => {
      const inner = m.replace(/^>\s?/gm, '').trim();
      return `<blockquote class="lex-md-quote">${inner}</blockquote>\n`;
    });
    // Linie poziome ---
    txt = txt.replace(/^---+\s*$/gm, '<hr class="lex-md-hr">');
    // Listy nieuporządkowane (- item lub * item)
    txt = txt.replace(/(?:^[\-\*]\s+.*(?:\n|$))+/gm, m => {
      const items = m.trim().split(/\n/).map(l => l.replace(/^[\-\*]\s+/, '').trim()).map(l => `<li>${l}</li>`).join('');
      return `<ul class="lex-md-ul">${items}</ul>\n`;
    });
    // Listy uporządkowane (1. item)
    txt = txt.replace(/(?:^\d+\.\s+.*(?:\n|$))+/gm, m => {
      const items = m.trim().split(/\n/).map(l => l.replace(/^\d+\.\s+/, '').trim()).map(l => `<li>${l}</li>`).join('');
      return `<ol class="lex-md-ol">${items}</ol>\n`;
    });
    // Bold ** ** (przed italic, żeby nie konfliktowało)
    txt = txt.replace(/\*\*([^\*\n]+)\*\*/g, '<strong>$1</strong>');
    // Italic * *
    txt = txt.replace(/(^|[^\*])\*([^\*\n]+)\*/g, '$1<em>$2</em>');
    // Linki [text](url) — tylko https?:
    txt = txt.replace(/\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)/g, '<a href="$2" target="_blank" rel="noopener" class="lex-md-link">$1</a>');
    // Paragrafy: linie nieprzylegające do bloków
    const lines = txt.split(/\n{2,}/);
    txt = lines.map(blk => {
      const t = blk.trim();
      if(!t) return '';
      // Czy blok już zaczyna się od tagu HTML (h1/h2/.../ul/ol/blockquote/hr/code...)?
      if(/^<(h\d|ul|ol|blockquote|hr|pre|table)/.test(t)) return t;
      return `<p class="lex-md-p">${t.replace(/\n/g, '<br>')}</p>`;
    }).join('\n');
    // Przywróć bloki kodu
    txt = txt.replace(/@@LEXCB_(\d+)@@/g, (_, i) => `<pre class="lex-md-pre"><code>${codeBlocks[+i]}</code></pre>`);
    return txt;
  }

  function getCases(){
    if(window.__VAULT_BY_FOLDER) return Object.values(window.__VAULT_BY_FOLDER);
    try { if(typeof CASES !== 'undefined') return CASES; } catch(e){}
    return [];
  }
  function caseLabel(folder){
    const cases = getCases();
    const c = cases.find(x => x.folder === folder || x.id === folder);
    if(!c) return folder;
    return (c.sygnatura && c.sygnatura.indexOf('uzupe') < 0 ? c.sygnatura + ' · ' : '') + (c.klient || c.folder);
  }

  // ─── refresh data ───────────────────────────────────────────
  async function refresh(){
    const r = await apiGet('/api/lex/items');
    if(r){
      STATE.items = r.items || [];
      if(r.kategorie) STATE.kategorie = r.kategorie;
    }
    render();
    try { if(typeof window.__odswiezCounters === 'function') window.__odswiezCounters(); } catch(e){}
  }

  // ─── filtrowanie ────────────────────────────────────────────
  // Scope (lewy nawigator): 'all' / 'unassigned' (cases==[]) / <case_folder>
  // Search: PEŁNOTEKSTOWY — szuka w nazwa + opis + streszczenie + cała tresc (format=text).
  function activeItems(){
    let arr = STATE.items;
    // Scope
    if(STATE.selectedScope === 'unassigned'){
      arr = arr.filter(it => !it.cases || it.cases.length === 0);
    } else if(STATE.selectedScope !== 'all'){
      arr = arr.filter(it => Array.isArray(it.cases) && it.cases.includes(STATE.selectedScope));
    }
    // Kategoria
    if(STATE.selectedKat !== 'all'){
      arr = arr.filter(it => it.kategoria === STATE.selectedKat);
    }
    // Fulltext
    const q = STATE.search.trim().toLowerCase();
    if(q){
      arr = arr.filter(it => {
        const pelna = (it.nazwa||'') + ' ' +
                      (it.opis||'') + ' ' +
                      (it.streszczenie||'') + ' ' +
                      (it.kategoria||'') + ' ' +
                      (it.tresc||'');   // pełna treść (text), nie obciętą do 500
        return pelna.toLowerCase().includes(q);
      });
    }
    return arr;
  }

  // ─── liczniki scope (dla nawigatora) ────────────────────────
  function countByScope(){
    const all = STATE.items.length;
    const unassigned = STATE.items.filter(it => !it.cases || it.cases.length === 0).length;
    const perCase = {};
    for(const it of STATE.items){
      for(const c of (it.cases || [])) perCase[c] = (perCase[c]||0) + 1;
    }
    return { all, unassigned, perCase };
  }

  // ─── render ─────────────────────────────────────────────────
  function render(){
    const host = document.getElementById('lex-host');
    if(!host) return;
    const items = activeItems();

    // Liczniki po kategorii (z całego zbioru, nie po filter — żeby pokazać też 0)
    const counts = { all: STATE.items.length };
    for(const k of STATE.kategorie) counts[k] = 0;
    for(const it of STATE.items){ const k = it.kategoria || 'Inne'; counts[k] = (counts[k]||0) + 1; }

    const catRow = [
      ['all','Wszystkie'],
      ...STATE.kategorie.map(k => [k, k])
    ].map(([id,lbl]) => {
      const active = STATE.selectedKat === id;
      const n = counts[id] || 0;
      return `<button class="lex-cat ${active?'active':''}" data-kat="${esc(id)}">${esc(lbl)}<span class="lex-cat-cnt">${n}</span></button>`;
    }).join('');

    // Lewy nawigator: Wszystkie / Nieprzypisane / per-sprawa (analogicznie do hub-docs.js)
    const cnt = countByScope();
    const cases = getCases();
    function navRow(scope, label, n, icon, klass){
      const active = STATE.selectedScope === scope;
      return `<button class="lex-nav-row ${active?'active':''} ${klass||''}" data-scope="${esc(scope)}">
        <span class="lex-nav-ic">${icon}</span>
        <span class="lex-nav-lbl">${esc(label)}</span>
        <span class="lex-nav-cnt">${n}</span>
      </button>`;
    }
    const navCaseRows = cases
      .filter(c => (cnt.perCase[c.folder]||0) > 0)
      .map(c => {
        const lbl = c.sygnatura && c.sygnatura.indexOf('uzupe') < 0 ? c.sygnatura : (c.klient || c.folder).slice(0,40);
        return navRow(c.folder, lbl, cnt.perCase[c.folder]||0, _ico('folder'), 'lex-nav-case');
      })
      .join('');

    host.innerHTML = `
      <div class="lex-toolbar">
        <button class="btn gold sm" id="__lex-upload-file">${_ico('plus')} Wgraj plik (PDF / DOCX / MD / TXT)</button>
        <button class="btn ghost sm" id="__lex-add-text">${_ico('plus')} Dodaj jako tekst</button>
        <button class="btn ghost sm" id="__lex-refresh">${_ico('refresh')} Odśwież</button>
        <div class="lex-toolbar-spacer"></div>
        <input type="text" class="lex-search" id="__lex-search" placeholder="Szukaj fulltext (nazwa, treść, streszczenie)…" value="${esc(STATE.search)}">
      </div>

      <div class="lex-layout">
        <aside class="lex-nav" id="lex-nav">
          <div class="lex-nav-section">
            ${navRow('all', 'Wszystkie materiały', cnt.all, _ico('book'))}
            ${navRow('unassigned', 'Nieprzypisane', cnt.unassigned, _ico('import'))}
          </div>
          <div class="lex-nav-label">Sprawy (${cases.filter(c => (cnt.perCase[c.folder]||0)>0).length})</div>
          <div class="lex-nav-section lex-nav-cases">
            ${navCaseRows || '<div class="lex-nav-empty">Brak materiałów przypisanych do spraw</div>'}
          </div>
        </aside>

        <main class="lex-main" id="lex-main">
          <div class="lex-cats">${catRow}</div>
          ${(() => {
            // Inline preview w split-pane (gdy STATE.previewItemId aktywny).
            const previewItem = STATE.previewItemId
              ? STATE.items.find(it => it.id === STATE.previewItemId)
              : null;
            const fileUrl = previewItem ? (API + '/api/lex/' + encodeURIComponent(previewItem.id) + '/file') : '';
            const previewPane = previewItem ? `
              <div class="lex-preview-pane">
                <div class="lex-preview-head">
                  <div class="lex-preview-title">${esc(previewItem.nazwa)}</div>
                  <div class="lex-preview-acts">
                    <a href="${esc(fileUrl)}" target="_blank" rel="noopener" class="btn ghost sm" title="Otwórz w nowej karcie">↗</a>
                    <button class="btn ghost sm" id="__lex-preview-close" title="Zamknij podgląd">${_ico('x')}</button>
                  </div>
                </div>
                <iframe class="lex-preview-iframe" src="${esc(fileUrl)}" title="Podgląd ${esc(previewItem.nazwa)}"></iframe>
              </div>` : '';
            const splitClass = previewItem ? 'lex-split lex-split-active' : 'lex-split';
            if(!items.length) return renderEmpty();
            return `<div class="${splitClass}">
              <div class="lex-list">${items.map(renderItem).join('')}</div>
              ${previewPane}
            </div>`;
          })()}
        </main>
      </div>
    `;

    // bind toolbar
    document.getElementById('__lex-upload-file').addEventListener('click', () => {
      document.getElementById('lex-upload-input').click();
    });
    document.getElementById('__lex-add-text').addEventListener('click', openTextEditor);
    document.getElementById('__lex-refresh').addEventListener('click', refresh);
    document.getElementById('__lex-search').addEventListener('input', (e) => {
      STATE.search = e.target.value || '';
      render();
      // focus zachowany
      const inp = document.getElementById('__lex-search');
      if(inp){ inp.focus(); inp.setSelectionRange(inp.value.length, inp.value.length); }
    });
    document.querySelectorAll('.lex-cat').forEach(el => {
      el.addEventListener('click', () => {
        STATE.selectedKat = el.dataset.kat;
        render();
      });
    });
    document.querySelectorAll('.lex-nav-row').forEach(el => {
      el.addEventListener('click', () => {
        STATE.selectedScope = el.dataset.scope;
        render();
      });
    });

    // Per-item actions
    document.querySelectorAll('.lex-item [data-action]').forEach(el => {
      el.addEventListener('click', ev => {
        ev.stopPropagation();
        const action = el.dataset.action;
        const itemId = el.closest('.lex-item')?.dataset?.itemId;
        const item = STATE.items.find(it => it.id === itemId);
        if(!item) return;
        handleAction(action, item);
      });
    });

    // Bind input file (raz)
    const upIn = document.getElementById('lex-upload-input');
    if(upIn && !upIn.__lexBound){
      upIn.__lexBound = true;
      upIn.addEventListener('change', (e) => {
        const files = Array.from(e.target.files || []);
        e.target.value = '';
        if(files.length) uploadFiles(files);
      });
    }

    // Bind close inline preview
    const closeBtn = document.getElementById('__lex-preview-close');
    if(closeBtn) closeBtn.addEventListener('click', () => { STATE.previewItemId = null; render(); });

    // Bind przyciski empty-state (renderEmpty wstrzyknięty przez host.innerHTML — wymaga osobnego bindowania).
    const ef = document.getElementById('__lex-empty-file');
    if(ef) ef.addEventListener('click', () => document.getElementById('lex-upload-input').click());
    const et = document.getElementById('__lex-empty-text');
    if(et) et.addEventListener('click', () => openTextEditor());
  }

  function renderEmpty(){
    return `
      <div class="lex-empty">
        <div class="lex-empty-ic">${_ico('book')}</div>
        <div class="lex-empty-title">Biblioteka LEX jest pusta</div>
        <div class="lex-empty-desc">Wgraj pierwszy materiał klikając „+ Wgraj plik" lub „+ Dodaj jako tekst". Obsługiwane formaty plików: PDF, DOCX, DOC, MD, TXT, HTML, RTF, ODT.</div>
        <div class="lex-empty-acts">
          <button class="btn gold" id="__lex-empty-file">${_ico('plus')} Wgraj plik</button>
          <button class="btn ghost" id="__lex-empty-text">${_ico('plus')} Dodaj jako tekst</button>
        </div>
      </div>
    `;
  }

  function renderItem(it){
    const isFile = it.format === 'file';
    const catColors = { KK:'#A04040', KPK:'#8A6820', KPC:'#4A7A60', KPA:'#4A7090',
                        UKSC:'#6A4090', Orzecznictwo:'#0C1F14', Doktryna:'#8A4A20', Inne:'#6A6A76' };
    const catCol = catColors[it.kategoria] || 'var(--text-3)';
    const fmtBadge = isFile
      ? `<span class="lex-item-fmt" style="background:rgba(74,112,144,0.10);color:var(--steel)">${_ico('file')} ${esc((it.ext||'').replace('.','').toUpperCase())}</span>`
      : `<span class="lex-item-fmt" style="background:rgba(74,122,96,0.10);color:var(--green)">${_ico('edit')} TEKST</span>`;
    const casesBadges = (it.cases || []).length
      ? `<div class="lex-item-cases">${it.cases.map(f => `<span class="lex-item-casebadge" title="${esc(caseLabel(f))}">${_ico('folder')} ${esc(caseLabel(f).slice(0,40))}</span>`).join('')}</div>`
      : `<div class="lex-item-cases lex-item-cases-none">⊘ Nieprzypisany do żadnej sprawy</div>`;
    const summaryBlock = it.streszczenie
      ? `<div class="lex-item-summary" title="Streszczenie">${_ico('edit')} ${esc(it.streszczenie.slice(0,200))}${it.streszczenie.length > 200 ? '…' : ''}</div>`
      : '';

    return `
      <div class="lex-item" data-item-id="${esc(it.id)}">
        <div class="lex-item-head">
          <div class="lex-item-ic" style="background:${catCol}1A;color:${catCol}">${esc((it.kategoria||'??').slice(0,3).toUpperCase())}</div>
          <div class="lex-item-main">
            <div class="lex-item-title">${esc(it.nazwa)}</div>
            <div class="lex-item-meta">
              <span class="lex-item-kat" style="color:${catCol}">● ${esc(it.kategoria||'Inne')}</span>
              ${fmtBadge}
              <span class="lex-item-size">${esc(fmtSize(it.rozmiar_kb))}</span>
              <span class="lex-item-date">${esc(fmtDate(it.data_wgrania))}</span>
            </div>
            ${it.opis ? `<div class="lex-item-opis">${esc(it.opis)}</div>` : ''}
            ${summaryBlock}
            ${casesBadges}
          </div>
          <div class="lex-item-acts">
            ${isFile ? `<button class="lex-act" data-action="preview" title="Podgląd w nowej karcie">${_ico('eye')}</button>` : `<button class="lex-act" data-action="view-text" title="Pokaż treść (Markdown)">${_ico('eye')}</button>`}
            ${isFile ? `<button class="lex-act" data-action="download" title="Pobierz oryginał">${_ico('download')}</button>` : ''}
            <button class="lex-act" data-action="claude-summary" title="Generuj streszczenie via Claude.ai">${_ico('sparkles')}</button>
            <button class="lex-act" data-action="edit" title="Edytuj metadane (nazwa, opis, kategoria, streszczenie${it.format==='text'?', treść':''})">${_ico('edit')}</button>
            <button class="lex-act" data-action="assign" title="Przypisz do sprawy / spraw">${_ico('link')}</button>
            <button class="lex-act lex-act-danger" data-action="delete" title="Usuń materiał">${_ico('trash')}</button>
          </div>
        </div>
      </div>
    `;
  }

  // ─── inline preview (split-pane) ────────────────────────────
  // PDF / obrazy / TXT / HTML — natywny renderer przeglądarki w iframe.
  // DOCX / DOC / RTF / ODT / MD — brak natywnego viewera → fallback do nowej karty
  // (przeglądarka pobierze plik zamiast wyświetlić).
  function openInlinePreview(item){
    const ext = String(item.ext || '').toLowerCase();
    const inlineExts = ['.pdf', '.png', '.jpg', '.jpeg', '.gif', '.webp', '.svg', '.txt', '.html', '.htm'];
    if(inlineExts.includes(ext)){
      STATE.previewItemId = item.id;
      render();
      return;
    }
    // Fallback dla DOCX/DOC/RTF/ODT/MD — natywny viewer ich nie obsługuje
    window.open(API + '/api/lex/' + encodeURIComponent(item.id) + '/file', '_blank', 'noopener');
  }

  // ─── akcje per-item ─────────────────────────────────────────
  async function handleAction(action, item){
    try{
      switch(action){
        case 'preview': openInlinePreview(item); break;
        case 'view-text': openTextViewer(item); break;
        case 'claude-summary': await sendClaudeSummary(item); break;
        case 'download': {
          const a = document.createElement('a');
          a.href = API + '/api/lex/' + encodeURIComponent(item.id) + '/file';
          a.download = (item.nazwa || 'lex') + (item.ext || '');
          document.body.appendChild(a); a.click(); document.body.removeChild(a);
          break;
        }
        case 'edit': openEditDialog(item); break;
        case 'assign': openAssignDialog(item); break;
        case 'delete': await deleteItem(item); break;
      }
    } catch(e){ toast('Błąd: '+e.message, 'warn'); }
  }

  async function deleteItem(item){
    if(!confirm(`Usunąć materiał LEX „${item.nazwa}"?\n\nOperacja nieodwracalna — plik zostanie skasowany z _lex/.`)) return;
    try {
      await apiDelete('/api/lex/' + encodeURIComponent(item.id));
      toast('Materiał usunięty', 'ok');
      await refresh();
    } catch(e){ toast('Nie udało się usunąć: '+e.message, 'warn'); }
  }

  // ─── Claude — streszczenie materiału LEX ────────────────────
  function buildLexSummaryPrompt(item){
    const meta = [
      'KONTEKST:',
      `Materiał LEX: "${item.nazwa}"`,
      `Kategoria: ${item.kategoria || 'Inne'}`,
      item.opis ? `Opis / źródło: ${item.opis}` : '',
      `Format: ${item.format === 'text' ? 'tekst / Markdown' : (item.ext || 'plik')}`,
      `Rozmiar: ${fmtSize(item.rozmiar_kb)}`,
    ].filter(Boolean).join('\n');

    const tresc = item.format === 'text' && item.tresc
      ? `\n\n══════════════════════════════════════════\nTREŚĆ MATERIAŁU:\n══════════════════════════════════════════\n${item.tresc.slice(0, 30000)}${item.tresc.length > 30000 ? '\n…[obcięte — pełna treść ma '+item.tresc.length+' znaków]' : ''}`
      : '\n\n[Brak treści tekstowej — to plik. Załącz oryginał do tego czatu Claude (drag&drop), żeby streszczenie było rzetelne.]';

    return `${meta}${tresc}

══════════════════════════════════════════
ZADANIE:
══════════════════════════════════════════
Sporządź **streszczenie materiału LEX** w 6-10 zdaniach. Skup się na:
- przedmiot materiału (jakiej ustawy / jakiego zagadnienia dotyczy)
- kluczowe tezy / wnioski autora
- kontrowersje doktrynalne (jeśli są)
- praktyczne zastosowanie procesowe (jak to wykorzystać w pismie)
- powiązane przepisy / orzecznictwo (jeśli wzmiankowane)

══════════════════════════════════════════
FORMAT ODPOWIEDZI:
══════════════════════════════════════════
Sam tekst streszczenia, bez nagłówków, bez listy bullet points. Gotowy do wklejenia jako pole "streszczenie" materiału LEX w bazie kancelaryjnej.
`;
  }

  async function sendClaudeSummary(item){
    const prompt = buildLexSummaryPrompt(item);
    try {
      await navigator.clipboard.writeText(prompt);
      toast('Prompt skopiowany — wklej w Claude.ai, potem wynik wklej w „Edytuj" → pole Streszczenie', 'ok');
    } catch(e){
      const ta = document.createElement('textarea');
      ta.value = prompt; ta.style.position='fixed'; ta.style.left='-9999px';
      document.body.appendChild(ta); ta.select(); document.execCommand('copy'); document.body.removeChild(ta);
      toast('Prompt skopiowany (fallback)', 'ok');
    }
    setTimeout(() => window.open('https://claude.ai/new', '_blank', 'noopener'), 200);
  }

  // ─── Cytat z auto-przypisem ─────────────────────────────────
  // Buduje cytat: „fragment..." — Autor/Opis, Nazwa materiału (kategoria).
  function buildCytat(fragment, item){
    const src = (item.opis || '').trim() || (item.nazwa || '').trim();
    const tytul = item.nazwa || '—';
    const kat = item.kategoria || 'LEX';
    // Cudzysłowy polskie „..."
    const f = (fragment || '').trim().replace(/^["„"]+|["""]+$/g, '');
    return `„${f}" — ${src}, *${tytul}* (${kat}).`;
  }

  async function copyCytatToClipboard(item, fragment){
    if(!fragment || !fragment.trim()){
      toast('Najpierw zaznacz fragment treści w viewerze', 'warn');
      return;
    }
    const cytat = buildCytat(fragment, item);
    try {
      await navigator.clipboard.writeText(cytat);
      toast('Cytat z przypisem skopiowany do schowka', 'ok');
    } catch(e){
      const ta = document.createElement('textarea');
      ta.value = cytat; ta.style.position='fixed'; ta.style.left='-9999px';
      document.body.appendChild(ta); ta.select(); document.execCommand('copy'); document.body.removeChild(ta);
      toast('Cytat skopiowany (fallback)', 'ok');
    }
  }

  // ─── upload pliku ───────────────────────────────────────────
  async function uploadFiles(files){
    // Najpierw zapytaj o kategorię i opis
    const ans = await askMetadata({title: 'Wgrywanie ' + files.length + ' ' + (files.length===1?'pliku':'plików')});
    if(!ans) return;
    let ok = 0, fail = 0;
    toast(`Wgrywam ${files.length} ${files.length===1?'plik':'plików'}…`, 'info');
    for(const f of files){
      try {
        const buf = await f.arrayBuffer();
        const r = await fetch(API + '/api/lex/upload', {
          method: 'POST',
          headers: {
            'Content-Type': f.type || 'application/octet-stream',
            'X-Filename': encodeURIComponent(f.name),
            'X-Kategoria': encodeURIComponent(ans.kategoria),
            'X-Opis': encodeURIComponent(ans.opis || ''),
          },
          body: buf,
        });
        if(!r.ok){
          fail++;
          const errText = await r.text().catch(()=>'?');
          console.warn('[lex] upload', f.name, errText);
        } else { ok++; }
      } catch(e){ fail++; console.warn('[lex] upload', f.name, e); }
    }
    toast(ok ? `Wgrano ${ok} ${ok===1?'plik':'plików'}${fail?', '+fail+' błędów':''}` : `Upload nieudany (${fail} błędów)`, ok ? 'ok' : 'warn');
    await refresh();
  }

  function askMetadata({title}){
    return new Promise(resolve => {
      const html = `
        <div class="lex-modal-back" onclick="if(event.target===this){window.__lexCloseModal();window.__lexResolve&&window.__lexResolve(null)}">
          <div class="lex-modal">
            <div class="lex-modal-h"><h3>${esc(title)}</h3><button class="lex-modal-x" onclick="window.__lexCloseModal();window.__lexResolve&&window.__lexResolve(null)">${_ico('x')}</button></div>
            <div class="lex-modal-body">
              <label class="fld-label">Kategoria</label>
              <select id="__lex-meta-kat" class="fld-select">
                ${STATE.kategorie.map(k => `<option value="${esc(k)}">${esc(k)}</option>`).join('')}
              </select>
              <label class="fld-label" style="margin-top:12px">Opis (opcjonalnie)</label>
              <input type="text" id="__lex-meta-opis" class="fld-input" placeholder="np. autor, rocznik, ISBN, krótki opis tematyczny…">
            </div>
            <div class="lex-modal-foot">
              <button class="btn ghost sm" onclick="window.__lexCloseModal();window.__lexResolve&&window.__lexResolve(null)">Anuluj</button>
              <button class="btn gold sm" id="__lex-meta-ok">Wgraj</button>
            </div>
          </div>
        </div>`;
      showModal(html);
      window.__lexResolve = resolve;
      document.getElementById('__lex-meta-ok').addEventListener('click', () => {
        const kategoria = document.getElementById('__lex-meta-kat').value;
        const opis = document.getElementById('__lex-meta-opis').value.trim();
        closeModal();
        resolve({kategoria, opis});
      });
    });
  }

  // ─── upload tekstu / Markdown ───────────────────────────────
  function openTextEditor(item){
    const isEdit = !!item;
    const html = `
      <div class="lex-modal-back" onclick="if(event.target===this){window.__lexCloseModal()}">
        <div class="lex-modal lex-modal-wide">
          <div class="lex-modal-h">
            <h3>${isEdit?'Edycja materiału tekstowego':'Dodaj materiał tekstowy / Markdown'}</h3>
            <button class="lex-modal-x" onclick="window.__lexCloseModal()">${_ico('x')}</button>
          </div>
          <div class="lex-modal-body">
            <label class="fld-label">Tytuł</label>
            <input type="text" id="__lex-text-nazwa" class="fld-input" placeholder="np. Notatka analityczna art. 286 KK" value="${esc(item?.nazwa || '')}">
            <div class="row" style="gap:12px;margin-top:12px">
              <div style="flex:1">
                <label class="fld-label">Kategoria</label>
                <select id="__lex-text-kat" class="fld-select">
                  ${STATE.kategorie.map(k => `<option value="${esc(k)}" ${item?.kategoria===k?'selected':''}>${esc(k)}</option>`).join('')}
                </select>
              </div>
              <div style="flex:2">
                <label class="fld-label">Opis (opcjonalnie)</label>
                <input type="text" id="__lex-text-opis" class="fld-input" placeholder="autor, źródło, krótka adnotacja…" value="${esc(item?.opis || '')}">
              </div>
            </div>
            <label class="fld-label" style="margin-top:12px">Streszczenie (krótkie podsumowanie — może wygenerować Claude)</label>
            <textarea id="__lex-text-streszczenie" class="fld-input" style="min-height:90px;resize:vertical" placeholder="6-10 zdań streszczenia — przedmiot materiału, kluczowe tezy, znaczenie procesowe…">${esc(item?.streszczenie || '')}</textarea>
            <label class="fld-label" style="margin-top:12px">Treść (zwykły tekst lub Markdown)</label>
            <textarea id="__lex-text-tresc" class="fld-input" style="min-height:340px;font:400 13px/1.55 'JetBrains Mono',Consolas,monospace;resize:vertical" placeholder="# Tytuł materiału&#10;&#10;Treść materiału (Markdown obsługiwany)…">${esc(item?.tresc || '')}</textarea>
          </div>
          <div class="lex-modal-foot">
            <button class="btn ghost sm" onclick="window.__lexCloseModal()">Anuluj</button>
            ${isEdit ? `<button class="btn ghost sm" id="__lex-text-claude">${_ico('sparkles')} Streszczenie via Claude</button>` : ''}
            <button class="btn gold sm" id="__lex-text-save">${_ico('save')} ${isEdit?'Zapisz zmiany':'Dodaj do biblioteki'}</button>
          </div>
        </div>
      </div>`;
    showModal(html);
    if(isEdit){
      const claudeBtn = document.getElementById('__lex-text-claude');
      if(claudeBtn) claudeBtn.addEventListener('click', () => sendClaudeSummary(item));
    }
    document.getElementById('__lex-text-save').addEventListener('click', async () => {
      const nazwa = document.getElementById('__lex-text-nazwa').value.trim();
      const kategoria = document.getElementById('__lex-text-kat').value;
      const opis = document.getElementById('__lex-text-opis').value.trim();
      const streszczenie = document.getElementById('__lex-text-streszczenie').value.trim();
      const tresc = document.getElementById('__lex-text-tresc').value;
      if(!nazwa){ toast('Tytuł jest wymagany', 'warn'); return; }
      if(!tresc.trim()){ toast('Treść jest wymagana', 'warn'); return; }
      try {
        if(isEdit){
          await apiPost('/api/lex/' + encodeURIComponent(item.id) + '/meta', { nazwa, kategoria, opis, streszczenie, tresc });
          toast('Materiał zapisany', 'ok');
        } else {
          await apiPost('/api/lex/text', { nazwa, kategoria, opis, streszczenie, tresc });
          toast('Materiał dodany do biblioteki', 'ok');
        }
        closeModal();
        await refresh();
      } catch(e){ toast('Błąd zapisu: '+e.message, 'warn'); }
    });
  }

  // ─── viewer tekstu (Markdown jako pre) ─────────────────────
  function openTextViewer(item){
    const summarySection = item.streszczenie
      ? `<div class="lex-view-summary">
           <div class="lex-view-summary-h">${_ico('edit')} Streszczenie</div>
           <div class="lex-view-summary-text">${esc(item.streszczenie)}</div>
         </div>`
      : '';
    const html = `
      <div class="lex-modal-back" onclick="if(event.target===this){window.__lexCloseModal()}">
        <div class="lex-modal lex-modal-wide">
          <div class="lex-modal-h">
            <h3>${esc(item.nazwa)}</h3>
            <button class="lex-modal-x" onclick="window.__lexCloseModal()">${_ico('x')}</button>
          </div>
          <div class="lex-modal-sub">${esc(item.kategoria||'Inne')} · ${esc(fmtDate(item.data_wgrania))} · ${esc(fmtSize(item.rozmiar_kb))}${item.opis?' · '+esc(item.opis):''}</div>
          <div class="lex-modal-body" style="max-height:62vh;overflow-y:auto">
            ${summarySection}
            <div class="lex-text-content" id="__lex-view-tresc">${renderMarkdown(item.tresc || '')}</div>
          </div>
          <div class="lex-modal-foot">
            <button class="btn ghost sm" onclick="window.__lexCloseModal()">Zamknij</button>
            <button class="btn ghost sm" id="__lex-view-claude">${_ico('sparkles')} Streszczenie via Claude</button>
            <button class="btn ghost sm" id="__lex-view-cytuj">${_ico('copy')} Cytuj zaznaczony fragment</button>
            <button class="btn ghost sm" id="__lex-view-copy">${_ico('copy')} Kopiuj treść</button>
            <button class="btn gold sm" id="__lex-view-edit">${_ico('edit')} Edytuj</button>
          </div>
        </div>
      </div>`;
    showModal(html);
    document.getElementById('__lex-view-edit').addEventListener('click', () => {
      closeModal();
      openTextEditor(item);
    });
    document.getElementById('__lex-view-copy').addEventListener('click', async () => {
      try { await navigator.clipboard.writeText(item.tresc||''); toast('Treść skopiowana','ok'); }
      catch(e){ toast('Błąd kopiowania','warn'); }
    });
    document.getElementById('__lex-view-claude').addEventListener('click', () => sendClaudeSummary(item));
    document.getElementById('__lex-view-cytuj').addEventListener('click', () => {
      const sel = window.getSelection().toString();
      if(!sel || !sel.trim()){
        toast('Najpierw zaznacz fragment treści w widoku materiału', 'warn');
        return;
      }
      copyCytatToClipboard(item, sel);
    });
  }

  // ─── edycja metadanych (działa dla obu formatów) ───────────
  function openEditDialog(item){
    if(item.format === 'text'){ openTextEditor(item); return; }
    // dla file: edycja nazwa/opis/kategoria
    const html = `
      <div class="lex-modal-back" onclick="if(event.target===this){window.__lexCloseModal()}">
        <div class="lex-modal">
          <div class="lex-modal-h">
            <h3>Edycja materiału</h3>
            <button class="lex-modal-x" onclick="window.__lexCloseModal()">${_ico('x')}</button>
          </div>
          <div class="lex-modal-sub">${esc(item.filename||'')} · ${esc(fmtSize(item.rozmiar_kb))}</div>
          <div class="lex-modal-body">
            <label class="fld-label">Tytuł / nazwa</label>
            <input type="text" id="__lex-edit-nazwa" class="fld-input" value="${esc(item.nazwa)}">
            <label class="fld-label" style="margin-top:12px">Kategoria</label>
            <select id="__lex-edit-kat" class="fld-select">
              ${STATE.kategorie.map(k => `<option value="${esc(k)}" ${item.kategoria===k?'selected':''}>${esc(k)}</option>`).join('')}
            </select>
            <label class="fld-label" style="margin-top:12px">Opis</label>
            <input type="text" id="__lex-edit-opis" class="fld-input" value="${esc(item.opis||'')}" placeholder="autor, źródło, adnotacja…">
            <label class="fld-label" style="margin-top:12px">Streszczenie (krótkie podsumowanie — można wygenerować Claude)</label>
            <textarea id="__lex-edit-streszczenie" class="fld-input" style="min-height:120px;resize:vertical" placeholder="6-10 zdań streszczenia…">${esc(item.streszczenie||'')}</textarea>
          </div>
          <div class="lex-modal-foot">
            <button class="btn ghost sm" onclick="window.__lexCloseModal()">Anuluj</button>
            <button class="btn ghost sm" id="__lex-edit-claude">${_ico('sparkles')} Generuj streszczenie via Claude</button>
            <button class="btn gold sm" id="__lex-edit-save">${_ico('save')} Zapisz</button>
          </div>
        </div>
      </div>`;
    showModal(html);
    document.getElementById('__lex-edit-claude').addEventListener('click', () => sendClaudeSummary(item));
    document.getElementById('__lex-edit-save').addEventListener('click', async () => {
      const nazwa = document.getElementById('__lex-edit-nazwa').value.trim();
      const kategoria = document.getElementById('__lex-edit-kat').value;
      const opis = document.getElementById('__lex-edit-opis').value.trim();
      const streszczenie = document.getElementById('__lex-edit-streszczenie').value.trim();
      if(!nazwa){ toast('Tytuł wymagany', 'warn'); return; }
      try {
        await apiPost('/api/lex/' + encodeURIComponent(item.id) + '/meta', { nazwa, kategoria, opis, streszczenie });
        toast('Zapisano', 'ok');
        closeModal();
        await refresh();
      } catch(e){ toast('Błąd: '+e.message, 'warn'); }
    });
  }

  // ─── przypisanie do spraw (multi-select) ───────────────────
  function openAssignDialog(item){
    const cases = getCases().slice().sort((a,b) => (a.sygnatura||a.folder).localeCompare(b.sygnatura||b.folder));
    const selected = new Set(item.cases || []);
    const rows = cases.map(c => {
      const lbl = (c.sygnatura && c.sygnatura.indexOf('uzupe')<0 ? c.sygnatura + ' · ' : '') + (c.klient || c.folder);
      const checked = selected.has(c.folder) ? 'checked' : '';
      return `<label class="lex-assign-row">
        <input type="checkbox" class="lex-assign-cb" value="${esc(c.folder)}" ${checked}>
        <span class="lex-assign-lbl">${esc(lbl)}</span>
      </label>`;
    }).join('');

    const html = `
      <div class="lex-modal-back" onclick="if(event.target===this){window.__lexCloseModal()}">
        <div class="lex-modal lex-modal-wide">
          <div class="lex-modal-h">
            <h3>${_ico('link')} Przypisz materiał do spraw</h3>
            <button class="lex-modal-x" onclick="window.__lexCloseModal()">${_ico('x')}</button>
          </div>
          <div class="lex-modal-sub">${esc(item.nazwa)} · ${esc(item.kategoria||'Inne')}</div>
          <div class="lex-modal-body">
            <div class="row" style="gap:8px;margin-bottom:10px;align-items:center">
              <input type="text" class="fld-input" id="__lex-assign-filter" placeholder="filtr po sygnaturze / kliencie…" style="flex:1">
              <button class="btn ghost sm" id="__lex-assign-all">Zaznacz widoczne</button>
              <button class="btn ghost sm" id="__lex-assign-none">Odznacz wszystkie</button>
            </div>
            <div class="lex-assign-list" id="__lex-assign-list">${rows || '<div style="padding:24px;text-align:center;color:var(--text-4)">Brak spraw w bazie.</div>'}</div>
            <div class="text-3 f-sm" style="margin-top:10px">Wybierz dowolną liczbę spraw — materiał LEX zostanie powiązany z każdą z nich (jeden materiał ↔ wiele spraw).</div>
          </div>
          <div class="lex-modal-foot">
            <button class="btn ghost sm" onclick="window.__lexCloseModal()">Anuluj</button>
            <button class="btn gold sm" id="__lex-assign-save">${_ico('save')} Zapisz przypisanie</button>
          </div>
        </div>
      </div>`;
    showModal(html);

    const filterInput = document.getElementById('__lex-assign-filter');
    const list = document.getElementById('__lex-assign-list');
    filterInput.addEventListener('input', () => {
      const q = filterInput.value.toLowerCase();
      Array.from(list.querySelectorAll('.lex-assign-row')).forEach(row => {
        const lbl = row.querySelector('.lex-assign-lbl').textContent.toLowerCase();
        row.style.display = (!q || lbl.includes(q)) ? '' : 'none';
      });
    });
    document.getElementById('__lex-assign-all').addEventListener('click', () => {
      Array.from(list.querySelectorAll('.lex-assign-row')).forEach(row => {
        if(row.style.display !== 'none') row.querySelector('input').checked = true;
      });
    });
    document.getElementById('__lex-assign-none').addEventListener('click', () => {
      Array.from(list.querySelectorAll('input.lex-assign-cb')).forEach(cb => cb.checked = false);
    });
    document.getElementById('__lex-assign-save').addEventListener('click', async () => {
      const picked = Array.from(list.querySelectorAll('input.lex-assign-cb:checked')).map(cb => cb.value);
      try {
        await apiPost('/api/lex/' + encodeURIComponent(item.id) + '/meta', { cases: picked });
        toast(picked.length ? `Przypisano do ${picked.length} ${picked.length===1?'sprawy':'spraw'}` : 'Usunięto wszystkie przypisania', 'ok');
        closeModal();
        await refresh();
      } catch(e){ toast('Błąd: '+e.message, 'warn'); }
    });
  }

  // ─── Modal helpers ──────────────────────────────────────────
  function showModal(html){
    let h = document.getElementById('__lex-modal-host');
    if(!h){ h = document.createElement('div'); h.id = '__lex-modal-host'; document.body.appendChild(h); }
    h.innerHTML = html;
    // Bind empty-state buttons jeśli istnieją (po refresh)
    const ef = document.getElementById('__lex-empty-file');
    if(ef) ef.addEventListener('click', () => document.getElementById('lex-upload-input').click());
    const et = document.getElementById('__lex-empty-text');
    if(et) et.addEventListener('click', openTextEditor);
  }
  function closeModal(){
    const h = document.getElementById('__lex-modal-host');
    if(h) h.innerHTML = '';
  }
  window.__lexCloseModal = closeModal;

  // ─── Styles ─────────────────────────────────────────────────
  function injectStyles(){
    if(document.getElementById('lex-styles')) return;
    const s = document.createElement('style');
    s.id = 'lex-styles';
    s.textContent = `
      .lex-toolbar{display:flex; gap:10px; align-items:center; margin-bottom:14px; flex-wrap:wrap}
      .lex-toolbar-spacer{flex:1}
      .lex-search{width:280px; max-width:100%; padding:8px 14px; border:1px solid var(--border); border-radius:8px;
                  font:400 13px 'Inter',system-ui; background:var(--card); color:var(--text)}
      .lex-search:focus{outline:none; border-color:var(--gold)}

      .lex-cats{display:flex; flex-wrap:wrap; gap:6px; margin-bottom:18px}
      .lex-cat{padding:7px 14px; border-radius:7px; background:var(--surface); border:1px solid var(--border-subtle);
              font:500 12px 'Inter',system-ui; color:var(--text-2); cursor:pointer; transition:all 0.12s;
              display:inline-flex; align-items:center; gap:8px}
      .lex-cat:hover{background:var(--hover); color:var(--text)}
      .lex-cat.active{background:var(--gold-ghost); border-color:var(--gold); color:var(--gold-dark); font-weight:600}
      .lex-cat-cnt{font:700 11px 'JetBrains Mono',monospace; opacity:0.65}

      .lex-list{display:flex; flex-direction:column; gap:10px}

      .lex-empty{padding:64px 32px; text-align:center; background:var(--card);
                border:2px dashed var(--border); border-radius:14px; color:var(--text-3)}
      .lex-empty-ic{font-size:48px; margin-bottom:14px}
      .lex-empty-title{font:600 18px 'Cormorant Garamond',Georgia,serif; color:var(--text); margin-bottom:8px}
      .lex-empty-desc{font:400 13px/1.6 'Inter',system-ui; max-width:520px; margin:0 auto 22px}
      .lex-empty-acts{display:flex; gap:10px; justify-content:center; flex-wrap:wrap}

      .lex-item{background:var(--card); border:1px solid var(--border); border-radius:10px; transition:all 0.12s}
      .lex-item:hover{border-color:var(--gold); box-shadow:var(--sh-card-hover, 0 4px 16px rgba(0,0,0,0.05))}
      .lex-item-head{display:flex; gap:14px; padding:14px 18px; align-items:flex-start}
      .lex-item-ic{width:46px; height:46px; flex-shrink:0; border-radius:8px;
                  display:flex; align-items:center; justify-content:center;
                  font:700 12px 'JetBrains Mono',monospace; letter-spacing:0.05em}
      .lex-item-main{flex:1; min-width:0}
      .lex-item-title{font:500 15px/1.35 'Inter',system-ui; color:var(--text); margin-bottom:6px}
      .lex-item-meta{display:flex; flex-wrap:wrap; gap:10px; align-items:center;
                    font:400 11px 'Inter',system-ui; color:var(--text-3)}
      .lex-item-kat{font-weight:600}
      .lex-item-fmt{font:700 9px 'Inter',system-ui; padding:2px 7px; border-radius:99px;
                   text-transform:uppercase; letter-spacing:0.06em}
      .lex-item-size,.lex-item-date{font-family:'JetBrains Mono',monospace}
      .lex-item-opis{margin-top:8px; font:400 12px/1.5 'Inter',system-ui; color:var(--text-2);
                    padding:6px 10px; background:var(--surface); border-radius:6px;
                    border-left:2px solid var(--gold-dark)}
      .lex-item-cases{display:flex; flex-wrap:wrap; gap:5px; margin-top:10px}
      .lex-item-casebadge{font:500 11px 'Inter',system-ui; color:var(--text-2);
                         padding:3px 9px; background:var(--gold-ghost); border-radius:99px}
      .lex-item-cases-none{font:400 11px 'Inter',system-ui; color:var(--text-4); margin-top:8px}
      .lex-item-acts{display:flex; gap:6px; flex-shrink:0}
      .lex-act{width:34px; height:34px; border-radius:8px; background:var(--card); border:1px solid var(--border);
              color:var(--text-2); font-size:15px; cursor:pointer; transition:all 0.12s;
              display:flex; align-items:center; justify-content:center}
      .lex-act svg{width:16px;height:16px}
      .lex-act:hover{background:var(--gold-ghost); border-color:var(--gold); color:var(--gold-dark)}
      .lex-act-danger:hover{background:rgba(160,64,64,0.08); border-color:rgba(160,64,64,0.30); color:var(--red)}

      /* Modal */
      .lex-modal-back{position:fixed; inset:0; background:rgba(12,31,20,0.45); z-index:9999;
                     display:flex; align-items:center; justify-content:center; padding:24px;
                     animation: lexFadeIn 0.15s ease}
      @keyframes lexFadeIn{from{opacity:0}to{opacity:1}}
      .lex-modal{background:var(--card); border-radius:14px; max-width:560px; width:100%;
                box-shadow:0 20px 60px rgba(0,0,0,0.30); overflow:hidden}
      .lex-modal-wide{max-width:820px}
      .lex-modal-h{display:flex; justify-content:space-between; align-items:center;
                  padding:18px 22px; border-bottom:1px solid var(--border-subtle)}
      .lex-modal-h h3{font:500 18px 'Cormorant Garamond',Georgia,serif; color:var(--text); margin:0}
      .lex-modal-x{background:transparent; border:none; font-size:18px; color:var(--text-3); cursor:pointer;
                  width:32px; height:32px; border-radius:6px}
      .lex-modal-x:hover{background:var(--hover); color:var(--text)}
      .lex-modal-sub{padding:8px 22px; font:400 12px 'Inter',system-ui; color:var(--text-3);
                    border-bottom:1px solid var(--border-subtle); background:var(--surface)}
      .lex-modal-body{padding:18px 22px}
      .lex-modal-foot{display:flex; gap:8px; padding:14px 22px; justify-content:flex-end;
                     background:var(--surface); border-top:1px solid var(--border-subtle); flex-wrap:wrap}

      /* Layout główny: nawigator po lewej, lista po prawej */
      .lex-layout{
        display:grid; grid-template-columns:280px 1fr; gap:18px;
        align-items:stretch; min-height:600px;
      }
      @media (max-width:1100px){ .lex-layout{grid-template-columns:1fr} }

      /* Lewy nawigator (analogicznie do hub-docs.js) */
      .lex-nav{
        background:var(--card); border:1px solid var(--border); border-radius:10px;
        padding:12px 8px;
        position:sticky; top:20px;
        max-height:calc(100vh - 40px); overflow-y:auto;
      }
      @media (max-width:1100px){ .lex-nav{position:static; max-height:none} }
      .lex-nav-section{display:flex; flex-direction:column; gap:2px; margin-bottom:14px}
      .lex-nav-label{
        font:600 10px/1.4 'Inter',system-ui; color:var(--gold-dark);
        text-transform:uppercase; letter-spacing:0.15em;
        padding:14px 12px 6px; display:flex; align-items:center; gap:8px;
      }
      .lex-nav-label::after{content:''; flex:1; height:1px;
        background:linear-gradient(90deg,rgba(150,118,42,0.25),transparent)}
      .lex-nav-cases{max-height:46vh; overflow-y:auto}
      .lex-nav-empty{padding:14px; font:400 12px 'Inter',system-ui; color:var(--text-4); text-align:center}
      .lex-nav-row{
        display:flex; align-items:center; gap:10px; padding:9px 12px; border-radius:7px;
        cursor:pointer; transition:all 0.12s; background:transparent; border:none; width:100%; text-align:left;
        font:500 13px/1.3 'Inter',system-ui; color:var(--text-2);
      }
      .lex-nav-row:hover{background:var(--hover); color:var(--text)}
      .lex-nav-row.active{background:var(--gold-ghost); color:var(--text); font-weight:600}
      .lex-nav-row.active .lex-nav-cnt{background:var(--gold); color:#fff}
      .lex-nav-ic{font-size:14px; flex-shrink:0; width:20px; text-align:center}
      .lex-nav-lbl{flex:1; overflow:hidden; text-overflow:ellipsis; white-space:nowrap}
      .lex-nav-cnt{font:700 11px 'JetBrains Mono',monospace; color:var(--text-3);
        background:rgba(0,0,0,0.04); padding:2px 8px; border-radius:99px; min-width:24px; text-align:center}
      .lex-nav-case .lex-nav-lbl{font-size:12px}

      .lex-main{display:flex; flex-direction:column; gap:14px}

      /* Split-pane: lista | inline preview iframe */
      .lex-split{display:flex; flex-direction:column; gap:8px}
      .lex-split-active{flex-direction:row; gap:14px; min-height:0; align-items:flex-start}
      .lex-split-active .lex-list{flex:1 1 50%; max-width:50%; max-height:78vh; overflow-y:auto}
      @media (max-width:1400px){
        .lex-split-active .lex-list{flex:1 1 42%; max-width:42%}
      }
      .lex-preview-pane{
        flex:1 1 50%; min-width:0; display:flex; flex-direction:column;
        background:var(--card); border:1px solid var(--border); border-radius:10px; overflow:hidden;
        position:sticky; top:20px; max-height:calc(100vh - 40px);
      }
      .lex-preview-head{
        display:flex; justify-content:space-between; align-items:center; gap:10px;
        padding:10px 14px; border-bottom:1px solid var(--border-subtle);
      }
      .lex-preview-title{font:500 13px 'Inter',system-ui; color:var(--text);
                        overflow:hidden; text-overflow:ellipsis; white-space:nowrap; flex:1; min-width:0}
      .lex-preview-acts{display:flex; gap:5px; flex-shrink:0}
      .lex-preview-iframe{flex:1; border:none; background:#f5f5f5; min-height:600px}

      /* Streszczenie w wierszu listy */
      .lex-item-summary{
        margin-top:8px; padding:6px 10px; background:var(--surface); border-radius:6px;
        font:400 12px/1.5 'Inter',system-ui; color:var(--text-2); border-left:2px solid var(--gold);
      }

      /* Markdown rendering (lex-md-*) */
      .lex-text-content{
        font:400 14px/1.65 'Inter',system-ui; color:var(--text);
        background:var(--card); padding:22px 26px; border-radius:8px;
        border:1px solid var(--border-subtle);
      }
      .lex-md-h1{font:600 22px/1.3 'Cormorant Garamond',Georgia,serif; color:var(--text); margin:18px 0 10px; border-bottom:1px solid var(--gold-ghost); padding-bottom:6px}
      .lex-md-h2{font:600 18px/1.3 'Cormorant Garamond',Georgia,serif; color:var(--text); margin:14px 0 8px}
      .lex-md-h3{font:600 15px/1.3 'Inter',system-ui; color:var(--text); margin:12px 0 6px}
      .lex-md-h4,.lex-md-h5,.lex-md-h6{font:600 13px/1.3 'Inter',system-ui; color:var(--text-2); margin:10px 0 5px}
      .lex-md-p{margin:8px 0; color:var(--text)}
      .lex-md-ul,.lex-md-ol{padding-left:24px; margin:8px 0}
      .lex-md-ul li,.lex-md-ol li{margin:3px 0}
      .lex-md-quote{margin:10px 0; padding:8px 14px; background:var(--gold-ghost); border-left:3px solid var(--gold-dark); color:var(--text-2); font-style:italic}
      .lex-md-hr{margin:14px 0; border:none; border-top:1px solid var(--border-subtle)}
      .lex-md-code{font:500 12.5px 'JetBrains Mono',monospace; background:var(--surface); padding:1px 6px; border-radius:4px; color:var(--gold-dark)}
      .lex-md-pre{margin:10px 0; padding:14px 16px; background:var(--surface); border-radius:8px; border-left:3px solid var(--text-3); overflow-x:auto}
      .lex-md-pre code{font:500 12.5px/1.55 'JetBrains Mono',monospace; background:none; padding:0; color:var(--text)}
      .lex-md-link{color:var(--gold-dark); text-decoration:underline}
      .lex-md-link:hover{color:var(--gold)}

      /* Sekcja streszczenia w viewerze */
      .lex-view-summary{
        margin-bottom:14px; padding:12px 16px; background:var(--gold-ghost);
        border-radius:8px; border-left:3px solid var(--gold);
      }
      .lex-view-summary-h{font:600 12px/1.4 'Inter',system-ui; color:var(--gold-dark); text-transform:uppercase; letter-spacing:0.08em; margin-bottom:6px}
      .lex-view-summary-text{font:400 13.5px/1.6 'Inter',system-ui; color:var(--text)}

      .lex-assign-list{
        max-height:50vh; overflow-y:auto; padding:6px;
        border:1px solid var(--border-subtle); border-radius:8px;
      }
      .lex-assign-row{
        display:flex; align-items:center; gap:10px; padding:7px 10px;
        cursor:pointer; border-radius:5px; font:400 13px 'Inter',system-ui; color:var(--text);
      }
      .lex-assign-row:hover{background:var(--hover)}
      .lex-assign-cb{flex-shrink:0}
      .lex-assign-lbl{flex:1; overflow:hidden; text-overflow:ellipsis; white-space:nowrap}
    `;
    document.head.appendChild(s);
  }

  // ─── Bootstrap ──────────────────────────────────────────────
  function hookRouter(){
    if(typeof window.goTab !== 'function'){ setTimeout(hookRouter, 300); return; }
    if(window.goTab.__lexHooked) return;
    const _g = window.goTab;
    window.goTab = function(t){
      const r = _g.apply(this, arguments);
      try { if(t === 'biblioteka') refresh(); } catch(e){ console.warn('[lex] router', e); }
      return r;
    };
    window.goTab.__lexHooked = true;
  }

  function boot(){
    injectStyles();
    hookRouter();
    // Pierwszy render po załadowaniu
    let n = 0;
    const tick = setInterval(() => {
      n++;
      if(n > 30){ clearInterval(tick); return; }
      if(document.getElementById('lex-host')){
        clearInterval(tick);
        refresh();
      }
    }, 500);
    console.log('[DANACO LEX] gotowy');
  }

  if(document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();

  // Export API
  window.renderLexLibrary = refresh;
  window.lexRefresh = refresh;

  /* ═══════════════════════════════════════════════════════════════
     WERSJA CASE-SCOPED — sekcja Materiały LEX wewnątrz sprawy.
     Renderuje tę samą bibliotekę ale zfiltrowaną po danej sprawie,
     z dodatkowym przyciskiem „Analizuj w kontekście sprawy".
     Upload automatycznie przypina materiał do bieżącej sprawy.
     ═══════════════════════════════════════════════════════════════ */

  const CASE_STATE = {
    folder: null,            // bieżąca sprawa
    selectedKat: 'all',
    search: '',
    showUnassigned: false,   // tymczasowy widok biblioteki pomocniczej (do dowiązania)
    previewItemId: null,
  };

  function getCaseObj(folder){
    const cases = getCases();
    return cases.find(x => x.folder === folder || x.id === folder) || null;
  }

  async function refreshCase(folder){
    if(!folder){
      console.warn('[lex-case] refreshCase called without folder');
      return;
    }
    CASE_STATE.folder = folder;
    try {
      const r = await apiGet('/api/lex/items');
      console.log('[lex-case] /api/lex/items →', r ? `${(r.items||[]).length} items, ${(r.kategorie||[]).length} kategorii` : 'NULL');
      if(r){
        STATE.items = r.items || [];
        if(r.kategorie) STATE.kategorie = r.kategorie;
      }
    } catch(e){
      console.error('[lex-case] apiGet failed:', e);
    }
    try {
      renderCase();
      console.log('[lex-case] renderCase OK for folder=', folder, 'items_total=', STATE.items.length);
    } catch(e){
      console.error('[lex-case] renderCase failed:', e);
      // Pokaż błąd w UI żeby operator widział że coś się stało
      const host = document.getElementById('lex-sprawa-container');
      if(host){
        host.innerHTML = `<div style="padding:24px;background:rgba(160,64,64,0.10);border:1px solid rgba(160,64,64,0.30);border-radius:8px;color:var(--red);font:400 13px system-ui">
          <strong>Błąd renderowania biblioteki LEX dla sprawy:</strong><br>
          ${esc(e.message || String(e))}<br>
          <small style="color:var(--text-3)">Otwórz konsolę przeglądarki (F12) żeby zobaczyć stack trace.</small>
        </div>`;
      }
    }
  }

  function caseActiveItems(){
    const folder = CASE_STATE.folder;
    if(!folder) return [];
    let arr = STATE.items.filter(it => Array.isArray(it.cases) && it.cases.includes(folder));
    if(CASE_STATE.showUnassigned){
      const unassigned = STATE.items.filter(it => !it.cases || it.cases.length === 0);
      arr = arr.concat(unassigned);
    }
    if(CASE_STATE.selectedKat !== 'all'){
      arr = arr.filter(it => it.kategoria === CASE_STATE.selectedKat);
    }
    const q = CASE_STATE.search.trim().toLowerCase();
    if(q){
      arr = arr.filter(it => {
        const pelna = (it.nazwa||'') + ' ' + (it.opis||'') + ' ' + (it.streszczenie||'') + ' ' + (it.kategoria||'') + ' ' + (it.tresc||'');
        return pelna.toLowerCase().includes(q);
      });
    }
    return arr;
  }

  function renderCaseItem(it){
    const folder = CASE_STATE.folder;
    const isFile = it.format === 'file';
    const isAssigned = Array.isArray(it.cases) && it.cases.includes(folder);
    const catColors = { KK:'#A04040', KPK:'#8A6820', KPC:'#4A7A60', KPA:'#4A7090',
                        UKSC:'#6A4090', Orzecznictwo:'#0C1F14', Doktryna:'#8A4A20', Inne:'#6A6A76' };
    const catCol = catColors[it.kategoria] || 'var(--text-3)';
    const fmtBadge = isFile
      ? `<span class="lex-item-fmt" style="background:rgba(74,112,144,0.10);color:var(--steel)">${_ico('file')} ${esc((it.ext||'').replace('.','').toUpperCase())}</span>`
      : `<span class="lex-item-fmt" style="background:rgba(74,122,96,0.10);color:var(--green)">${_ico('edit')} TEKST</span>`;
    const assignedBadge = !isAssigned
      ? `<span class="lex-item-fmt" style="background:rgba(138,104,32,0.14);color:var(--amber);margin-left:4px" title="Materiał z biblioteki pomocniczej — możesz powiązać go z tą sprawą">⊘ NIEPRZYPISANY</span>`
      : '';
    const summaryBlock = it.streszczenie
      ? `<div class="lex-item-summary" title="Streszczenie">${_ico('edit')} ${esc(it.streszczenie.slice(0,200))}${it.streszczenie.length > 200 ? '…' : ''}</div>`
      : '';
    // Akcje case-scoped:
    //   podgląd (file) / viewer tekstu
    //   pobierz (file)
    //   analizuj w kontekście sprawy (KLUCZOWE)
    //   streszczenie via Claude (kontekst neutralny)
    //   cytuj (kopiuje cytat z auto-przypisem)
    //   ✎ edytuj metadane
    //   powiąż / odpowiąż od tej sprawy (toggle)
    //   usuń
    const linkBtn = isAssigned
      ? `<button class="lex-act" data-action="case-unlink" title="Odepnij od tej sprawy">${_ico('unlock')}</button>`
      : `<button class="lex-act" data-action="case-link" title="Powiąż z tą sprawą">${_ico('link')}</button>`;
    return `
      <div class="lex-item ${!isAssigned?'lex-item-orphan':''}" data-item-id="${esc(it.id)}">
        <div class="lex-item-head">
          <div class="lex-item-ic" style="background:${catCol}1A;color:${catCol}">${esc((it.kategoria||'??').slice(0,3).toUpperCase())}</div>
          <div class="lex-item-main">
            <div class="lex-item-title">${esc(it.nazwa)}</div>
            <div class="lex-item-meta">
              <span class="lex-item-kat" style="color:${catCol}">● ${esc(it.kategoria||'Inne')}</span>
              ${fmtBadge}${assignedBadge}
              <span class="lex-item-size">${esc(fmtSize(it.rozmiar_kb))}</span>
              <span class="lex-item-date">${esc(fmtDate(it.data_wgrania))}</span>
            </div>
            ${it.opis ? `<div class="lex-item-opis">${esc(it.opis)}</div>` : ''}
            ${summaryBlock}
          </div>
          <div class="lex-item-acts">
            ${isFile ? `<button class="lex-act" data-action="preview" title="Podgląd w split-pane">${_ico('eye')}</button>` : `<button class="lex-act" data-action="view-text" title="Pokaż treść (Markdown)">${_ico('eye')}</button>`}
            ${isFile ? `<button class="lex-act" data-action="download" title="Pobierz oryginał">${_ico('download')}</button>` : ''}
            <button class="lex-act lex-act-claude" data-action="case-analyze" title="Analizuj materiał w kontekście TEJ sprawy (Claude.ai)">${_ico('sparkles')}</button>
            <button class="lex-act" data-action="claude-summary" title="Generuj streszczenie via Claude.ai (kontekst neutralny)">${_ico('sparkles')}</button>
            <button class="lex-act" data-action="cytuj" title="Kopiuj cytat z przypisem (zaznacz fragment w viewerze)">${_ico('copy')}</button>
            <button class="lex-act" data-action="edit" title="Edytuj metadane">${_ico('edit')}</button>
            ${linkBtn}
            <button class="lex-act lex-act-danger" data-action="delete" title="Usuń materiał">${_ico('trash')}</button>
          </div>
        </div>
      </div>
    `;
  }

  function renderCase(){
    const host = document.getElementById('lex-sprawa-container');
    if(!host || !CASE_STATE.folder) return;
    const folder = CASE_STATE.folder;
    const caseObj = getCaseObj(folder);
    const items = caseActiveItems();

    // Liczniki po kategorii (per ta sprawa)
    const myAll = STATE.items.filter(it => Array.isArray(it.cases) && it.cases.includes(folder));
    const counts = { all: myAll.length };
    for(const k of STATE.kategorie) counts[k] = 0;
    for(const it of myAll){ const k = it.kategoria || 'Inne'; counts[k] = (counts[k]||0) + 1; }

    const catRow = [['all','Wszystkie'], ...STATE.kategorie.map(k => [k, k])].map(([id, lbl]) => {
      const active = CASE_STATE.selectedKat === id;
      const n = counts[id] || 0;
      return `<button class="lex-cat ${active?'active':''}" data-kat="${esc(id)}">${esc(lbl)}<span class="lex-cat-cnt">${n}</span></button>`;
    }).join('');

    // Inline preview pane
    const previewItem = CASE_STATE.previewItemId
      ? STATE.items.find(it => it.id === CASE_STATE.previewItemId)
      : null;
    const fileUrl = previewItem ? (API + '/api/lex/' + encodeURIComponent(previewItem.id) + '/file') : '';
    const previewPane = previewItem ? `
      <div class="lex-preview-pane">
        <div class="lex-preview-head">
          <div class="lex-preview-title">${esc(previewItem.nazwa)}</div>
          <div class="lex-preview-acts">
            <a href="${esc(fileUrl)}" target="_blank" rel="noopener" class="btn ghost sm" title="Otwórz w nowej karcie">↗</a>
            <button class="btn ghost sm" id="__lexcase-preview-close" title="Zamknij podgląd">${_ico('x')}</button>
          </div>
        </div>
        <iframe class="lex-preview-iframe" src="${esc(fileUrl)}" title="Podgląd ${esc(previewItem.nazwa)}"></iframe>
      </div>` : '';
    const splitClass = previewItem ? 'lex-split lex-split-active' : 'lex-split';

    const emptyState = !items.length ? `
      <div class="lex-empty">
        <div class="lex-empty-ic">${_ico('book')}</div>
        <div class="lex-empty-title">${CASE_STATE.search || CASE_STATE.selectedKat !== 'all' ? 'Brak wyników dla wybranego filtra' : 'Brak materiałów LEX dla tej sprawy'}</div>
        <div class="lex-empty-desc">${CASE_STATE.search || CASE_STATE.selectedKat !== 'all' ? 'Zmień filtr lub szukaj inaczej. Możesz też włączyć pokaż „nieprzypisane" żeby przejrzeć bibliotekę pomocniczą.' : 'Wgraj orzeczenia, komentarze, glosy lub linie orzecznicze powiązane z tą sprawą. Możesz też powiązać istniejący materiał z biblioteki globalnej.'}</div>
        <div class="lex-empty-acts">
          <button class="btn gold" id="__lexcase-empty-file">${_ico('plus')} Wgraj plik</button>
          <button class="btn ghost" id="__lexcase-empty-text">${_ico('plus')} Dodaj jako tekst</button>
          <button class="btn ghost" id="__lexcase-empty-link">${_ico('link')} Powiąż istniejący</button>
        </div>
      </div>` : '';

    host.innerHTML = `
      <div class="lex-toolbar">
        <button class="btn gold sm" id="__lexcase-upload-file">${_ico('plus')} Wgraj plik (auto-przypisany do sprawy)</button>
        <button class="btn ghost sm" id="__lexcase-add-text">${_ico('plus')} Dodaj jako tekst</button>
        <button class="btn ghost sm" id="__lexcase-link-existing">${_ico('link')} Powiąż istniejący materiał</button>
        <button class="btn ghost sm" id="__lexcase-refresh">${_ico('refresh')} Odśwież</button>
        <label class="lex-case-unassigned-toggle">
          <input type="checkbox" id="__lexcase-toggle-unassigned" ${CASE_STATE.showUnassigned?'checked':''}>
          Pokaż także nieprzypisane (biblioteka pomocnicza)
        </label>
        <div class="lex-toolbar-spacer"></div>
        <input type="text" class="lex-search" id="__lexcase-search" placeholder="Szukaj fulltext…" value="${esc(CASE_STATE.search)}">
      </div>

      <div class="lex-case-summary">
        <span class="lex-case-summary-lbl">Sprawa</span>
        <strong>${esc(caseObj?.sygnatura || folder)}</strong>
        ${caseObj?.klient ? `<span class="lex-case-summary-dim"> · ${esc(caseObj.klient)}</span>` : ''}
        <span class="lex-case-summary-dim"> · ${myAll.length} ${myAll.length===1?'materiał':'materiałów'} przypisanych do tej sprawy</span>
      </div>

      <div class="lex-cats">${catRow}</div>

      ${items.length ? `
        <div class="${splitClass}">
          <div class="lex-list">${items.map(renderCaseItem).join('')}</div>
          ${previewPane}
        </div>` : emptyState}

      <!-- Ukryty input pliku dla case-scoped uploadu -->
      <input type="file" id="__lexcase-upload-input" style="display:none" accept=".pdf,.PDF,.docx,.DOCX,.doc,.md,.markdown,.txt,.html,.htm,.rtf,.odt" multiple>
    `;

    bindCaseToolbar();
    bindCaseActions();
  }

  function bindCaseToolbar(){
    const folder = CASE_STATE.folder;
    const uploadBtn = document.getElementById('__lexcase-upload-file');
    if(uploadBtn) uploadBtn.addEventListener('click', () => document.getElementById('__lexcase-upload-input').click());
    const addTextBtn = document.getElementById('__lexcase-add-text');
    if(addTextBtn) addTextBtn.addEventListener('click', () => openCaseTextEditor());
    const linkBtn = document.getElementById('__lexcase-link-existing');
    if(linkBtn) linkBtn.addEventListener('click', () => openLinkExistingDialog(folder));
    const refreshBtn = document.getElementById('__lexcase-refresh');
    if(refreshBtn) refreshBtn.addEventListener('click', () => refreshCase(folder));
    const toggleUn = document.getElementById('__lexcase-toggle-unassigned');
    if(toggleUn) toggleUn.addEventListener('change', () => { CASE_STATE.showUnassigned = toggleUn.checked; renderCase(); });
    const search = document.getElementById('__lexcase-search');
    if(search) search.addEventListener('input', (e) => {
      CASE_STATE.search = e.target.value || '';
      renderCase();
      const inp = document.getElementById('__lexcase-search');
      if(inp){ inp.focus(); inp.setSelectionRange(inp.value.length, inp.value.length); }
    });
    document.querySelectorAll('#lex-sprawa-container .lex-cat').forEach(el => {
      el.addEventListener('click', () => { CASE_STATE.selectedKat = el.dataset.kat; renderCase(); });
    });
    // Empty-state buttons
    const ef = document.getElementById('__lexcase-empty-file');
    if(ef) ef.addEventListener('click', () => document.getElementById('__lexcase-upload-input').click());
    const et = document.getElementById('__lexcase-empty-text');
    if(et) et.addEventListener('click', () => openCaseTextEditor());
    const el2 = document.getElementById('__lexcase-empty-link');
    if(el2) el2.addEventListener('click', () => openLinkExistingDialog(folder));
    // Inline preview close
    const closeBtn = document.getElementById('__lexcase-preview-close');
    if(closeBtn) closeBtn.addEventListener('click', () => { CASE_STATE.previewItemId = null; renderCase(); });
    // File input
    const upIn = document.getElementById('__lexcase-upload-input');
    if(upIn && !upIn.__caseBound){
      upIn.__caseBound = true;
      upIn.addEventListener('change', (e) => {
        const files = Array.from(e.target.files || []);
        e.target.value = '';
        if(files.length) caseUploadFiles(folder, files);
      });
    }
  }

  function bindCaseActions(){
    document.querySelectorAll('#lex-sprawa-container .lex-item [data-action]').forEach(el => {
      el.addEventListener('click', async ev => {
        ev.stopPropagation();
        const action = el.dataset.action;
        const itemId = el.closest('.lex-item')?.dataset?.itemId;
        const item = STATE.items.find(it => it.id === itemId);
        if(!item) return;
        try {
          switch(action){
            case 'preview':
              // Inline split-pane preview (PDF/IMG/TXT/HTML)
              const ext = String(item.ext || '').toLowerCase();
              const inlineExts = ['.pdf','.png','.jpg','.jpeg','.gif','.webp','.svg','.txt','.html','.htm'];
              if(inlineExts.includes(ext)){
                CASE_STATE.previewItemId = item.id;
                renderCase();
              } else {
                window.open(API + '/api/lex/' + encodeURIComponent(item.id) + '/file', '_blank', 'noopener');
              }
              break;
            case 'view-text': openTextViewer(item); break;
            case 'claude-summary': await sendClaudeSummary(item); break;
            case 'case-analyze': await sendCaseAnalysisToClaude(item, CASE_STATE.folder); break;
            case 'cytuj':
              // Otwórz viewer + przypomnij użytkownikowi o zaznaczeniu
              if(item.format === 'text') openTextViewer(item);
              else { toast('Cytat działa tylko dla materiałów tekstowych. Zaznacz fragment w viewerze i kliknij "Cytuj zaznaczony fragment"', 'warn'); }
              break;
            case 'download': {
              const a = document.createElement('a');
              a.href = API + '/api/lex/' + encodeURIComponent(item.id) + '/file';
              a.download = (item.nazwa || 'lex') + (item.ext || '');
              document.body.appendChild(a); a.click(); document.body.removeChild(a);
              break;
            }
            case 'edit': openEditDialog(item); break;
            case 'case-link': await caseLinkToggle(item, CASE_STATE.folder, true); break;
            case 'case-unlink': await caseLinkToggle(item, CASE_STATE.folder, false); break;
            case 'delete':
              if(!confirm(`Usunąć materiał LEX „${item.nazwa}"?\n\nUWAGA: materiał zostanie usunięty z całej biblioteki LEX (nie tylko z tej sprawy). Jeśli chcesz tylko odpiąć od sprawy — użyj .`)) return;
              await apiDelete('/api/lex/' + encodeURIComponent(item.id));
              toast('Materiał usunięty', 'ok');
              await refreshCase(CASE_STATE.folder);
              break;
          }
        } catch(e){ toast('Błąd: '+e.message, 'warn'); }
      });
    });
  }

  // ─── Upload pliku do sprawy (auto-przypisany) ─────────────────
  async function caseUploadFiles(folder, files){
    const ans = await askMetadata({title: 'Wgrywanie ' + files.length + ' ' + (files.length===1?'pliku':'plików') + ' do sprawy'});
    if(!ans) return;
    let ok = 0, fail = 0, createdIds = [];
    toast(`Wgrywam ${files.length} ${files.length===1?'plik':'plików'} do sprawy…`, 'info');
    for(const f of files){
      try {
        const buf = await f.arrayBuffer();
        const r = await fetch(API + '/api/lex/upload', {
          method: 'POST',
          headers: {
            'Content-Type': f.type || 'application/octet-stream',
            'X-Filename': encodeURIComponent(f.name),
            'X-Kategoria': encodeURIComponent(ans.kategoria),
            'X-Opis': encodeURIComponent(ans.opis || ''),
          },
          body: buf,
        });
        if(!r.ok){
          fail++;
          const errText = await r.text().catch(()=>'?');
          console.warn('[lex-case] upload', f.name, errText);
        } else {
          ok++;
          try { const j = await r.json(); if(j && j.item && j.item.id) createdIds.push(j.item.id); } catch(e){}
        }
      } catch(e){ fail++; console.warn('[lex-case] upload', f.name, e); }
    }
    // Auto-przypisanie do sprawy
    for(const id of createdIds){
      try {
        await apiPost('/api/lex/' + encodeURIComponent(id) + '/meta', { cases: [folder] });
      } catch(e){ console.warn('[lex-case] auto-assign', id, e); }
    }
    toast(ok ? `Wgrano ${ok} ${ok===1?'plik':'plików'} i przypisano do sprawy${fail?', '+fail+' błędów':''}` : `Upload nieudany (${fail} błędów)`, ok ? 'ok' : 'warn');
    await refreshCase(folder);
  }

  // ─── Tekstowy edytor z auto-przypisaniem do sprawy ─────────────
  function openCaseTextEditor(){
    const folder = CASE_STATE.folder;
    const html = `
      <div class="lex-modal-back" onclick="if(event.target===this){window.__lexCloseModal()}">
        <div class="lex-modal lex-modal-wide">
          <div class="lex-modal-h">
            <h3>Dodaj materiał tekstowy / Markdown — auto-przypisany do sprawy</h3>
            <button class="lex-modal-x" onclick="window.__lexCloseModal()">${_ico('x')}</button>
          </div>
          <div class="lex-modal-body">
            <label class="fld-label">Tytuł</label>
            <input type="text" id="__lexcase-text-nazwa" class="fld-input" placeholder="np. Notatka analityczna art. 286 KK">
            <div class="row" style="gap:12px;margin-top:12px">
              <div style="flex:1">
                <label class="fld-label">Kategoria</label>
                <select id="__lexcase-text-kat" class="fld-select">
                  ${STATE.kategorie.map(k => `<option value="${esc(k)}">${esc(k)}</option>`).join('')}
                </select>
              </div>
              <div style="flex:2">
                <label class="fld-label">Opis (opcjonalnie)</label>
                <input type="text" id="__lexcase-text-opis" class="fld-input" placeholder="autor, źródło, krótka adnotacja…">
              </div>
            </div>
            <label class="fld-label" style="margin-top:12px">Streszczenie (krótkie podsumowanie)</label>
            <textarea id="__lexcase-text-streszczenie" class="fld-input" style="min-height:90px;resize:vertical" placeholder="6-10 zdań streszczenia — przedmiot materiału, kluczowe tezy…"></textarea>
            <label class="fld-label" style="margin-top:12px">Treść (zwykły tekst lub Markdown)</label>
            <textarea id="__lexcase-text-tresc" class="fld-input" style="min-height:340px;font:400 13px/1.55 'JetBrains Mono',Consolas,monospace;resize:vertical" placeholder="# Tytuł&#10;&#10;Treść…"></textarea>
          </div>
          <div class="lex-modal-foot">
            <button class="btn ghost sm" onclick="window.__lexCloseModal()">Anuluj</button>
            <button class="btn gold sm" id="__lexcase-text-save">${_ico('save')} Dodaj i przypisz do sprawy</button>
          </div>
        </div>
      </div>`;
    showModal(html);
    document.getElementById('__lexcase-text-save').addEventListener('click', async () => {
      const nazwa = document.getElementById('__lexcase-text-nazwa').value.trim();
      const kategoria = document.getElementById('__lexcase-text-kat').value;
      const opis = document.getElementById('__lexcase-text-opis').value.trim();
      const streszczenie = document.getElementById('__lexcase-text-streszczenie').value.trim();
      const tresc = document.getElementById('__lexcase-text-tresc').value;
      if(!nazwa){ toast('Tytuł jest wymagany', 'warn'); return; }
      if(!tresc.trim()){ toast('Treść jest wymagana', 'warn'); return; }
      try {
        const j = await apiPost('/api/lex/text', { nazwa, kategoria, opis, streszczenie, tresc });
        // Auto-przypisanie do bieżącej sprawy
        if(j && j.item && j.item.id){
          await apiPost('/api/lex/' + encodeURIComponent(j.item.id) + '/meta', { cases: [folder] });
        }
        toast('Materiał dodany i przypisany do sprawy', 'ok');
        closeModal();
        await refreshCase(folder);
      } catch(e){ toast('Błąd zapisu: '+e.message, 'warn'); }
    });
  }

  // ─── Powiąż / odepnij pojedynczy materiał od bieżącej sprawy ───
  async function caseLinkToggle(item, folder, linkOn){
    const current = Array.isArray(item.cases) ? item.cases.slice() : [];
    const idx = current.indexOf(folder);
    if(linkOn && idx < 0) current.push(folder);
    if(!linkOn && idx >= 0) current.splice(idx, 1);
    try {
      await apiPost('/api/lex/' + encodeURIComponent(item.id) + '/meta', { cases: current });
      toast(linkOn ? 'Powiązano materiał ze sprawą' : 'Odpięto materiał od sprawy', 'ok');
      await refreshCase(folder);
    } catch(e){ toast('Błąd: '+e.message, 'warn'); }
  }

  // ─── Modal "Powiąż istniejący" — wybór materiałów z biblioteki ──
  function openLinkExistingDialog(folder){
    const candidates = STATE.items.filter(it => !Array.isArray(it.cases) || !it.cases.includes(folder));
    if(!candidates.length){
      toast('Brak dostępnych materiałów do powiązania — wszystkie materiały biblioteki są już przypisane do tej sprawy', 'warn');
      return;
    }
    const rows = candidates.map(it => `
      <label class="lex-assign-row">
        <input type="checkbox" class="__lexcase-link-cb" value="${esc(it.id)}">
        <span class="lex-assign-lbl">${esc(it.nazwa)} <span style="color:var(--text-4);font-size:11px">· ${esc(it.kategoria||'Inne')} · ${esc(fmtDate(it.data_wgrania))}</span></span>
      </label>`).join('');
    const html = `
      <div class="lex-modal-back" onclick="if(event.target===this){window.__lexCloseModal()}">
        <div class="lex-modal lex-modal-wide">
          <div class="lex-modal-h">
            <h3>${_ico('link')} Powiąż materiały z tą sprawą</h3>
            <button class="lex-modal-x" onclick="window.__lexCloseModal()">${_ico('x')}</button>
          </div>
          <div class="lex-modal-sub">Wybierz materiały z biblioteki globalnej, które chcesz powiązać z tą sprawą (multi-select).</div>
          <div class="lex-modal-body">
            <div class="row" style="gap:8px;margin-bottom:10px;align-items:center">
              <input type="text" class="fld-input" id="__lexcase-link-filter" placeholder="filtr po nazwie / kategorii…" style="flex:1">
              <button class="btn ghost sm" id="__lexcase-link-all">Zaznacz widoczne</button>
              <button class="btn ghost sm" id="__lexcase-link-none">Odznacz wszystkie</button>
            </div>
            <div class="lex-assign-list" id="__lexcase-link-list">${rows}</div>
          </div>
          <div class="lex-modal-foot">
            <button class="btn ghost sm" onclick="window.__lexCloseModal()">Anuluj</button>
            <button class="btn gold sm" id="__lexcase-link-save">${_ico('save')} Powiąż wybrane</button>
          </div>
        </div>
      </div>`;
    showModal(html);
    const list = document.getElementById('__lexcase-link-list');
    document.getElementById('__lexcase-link-filter').addEventListener('input', (e) => {
      const q = e.target.value.toLowerCase();
      Array.from(list.querySelectorAll('.lex-assign-row')).forEach(row => {
        row.style.display = (!q || row.querySelector('.lex-assign-lbl').textContent.toLowerCase().includes(q)) ? '' : 'none';
      });
    });
    document.getElementById('__lexcase-link-all').addEventListener('click', () => {
      Array.from(list.querySelectorAll('.lex-assign-row')).forEach(row => {
        if(row.style.display !== 'none') row.querySelector('input').checked = true;
      });
    });
    document.getElementById('__lexcase-link-none').addEventListener('click', () => {
      Array.from(list.querySelectorAll('input.__lexcase-link-cb')).forEach(cb => cb.checked = false);
    });
    document.getElementById('__lexcase-link-save').addEventListener('click', async () => {
      const picked = Array.from(list.querySelectorAll('input.__lexcase-link-cb:checked')).map(cb => cb.value);
      if(!picked.length){ toast('Nie wybrano żadnego materiału', 'warn'); return; }
      let ok = 0, fail = 0;
      for(const id of picked){
        const it = STATE.items.find(x => x.id === id);
        if(!it) continue;
        const cs = Array.isArray(it.cases) ? it.cases.slice() : [];
        if(!cs.includes(folder)) cs.push(folder);
        try { await apiPost('/api/lex/' + encodeURIComponent(id) + '/meta', { cases: cs }); ok++; }
        catch(e){ fail++; }
      }
      toast(ok ? `Powiązano ${ok} ${ok===1?'materiał':'materiałów'} ze sprawą${fail?', '+fail+' błędów':''}` : 'Błąd powiązania', ok ? 'ok' : 'warn');
      closeModal();
      await refreshCase(folder);
    });
  }

  // ─── Claude: analiza materiału w kontekście SPRAWY ─────────────
  function buildCaseAnalysisPrompt(item, folder){
    const c = getCaseObj(folder) || {};
    const sygn = c.sygnatura || folder;
    const klient = c.klient || '—';
    const sad = c.sad_organ || c.sad || '—';
    const strony = c.strony || '—';
    const rola = c.rola_operatora || '—';
    const etap = c.etap || '—';
    const rezim = c.rezim || c.tryb || '—';
    const meta = [
      `KONTEKST SPRAWY:`,
      `Sygnatura: ${sygn}`,
      `Klient (mocodawca): ${klient}`,
      `Sąd / organ: ${sad}`,
      `Strony: ${strony}`,
      `Rola operatora: ${rola}`,
      `Etap: ${etap}`,
      `Reżim procesowy: ${rezim}`,
      ``,
      `MATERIAŁ LEX DO ANALIZY:`,
      `Tytuł: "${item.nazwa}"`,
      `Kategoria: ${item.kategoria || 'Inne'}`,
      item.opis ? `Opis / źródło: ${item.opis}` : '',
      `Format: ${item.format === 'text' ? 'tekst / Markdown' : (item.ext || 'plik')}`,
    ].filter(Boolean).join('\n');

    const tresc = item.format === 'text' && item.tresc
      ? `\n\n══════════════════════════════════════════\nTREŚĆ MATERIAŁU:\n══════════════════════════════════════════\n${item.tresc.slice(0, 30000)}${item.tresc.length > 30000 ? '\n…[obcięte — pełna treść ma '+item.tresc.length+' znaków]' : ''}`
      : `\n\n[Materiał to plik (${item.ext||'?'}) — załącz oryginał do tego czatu Claude.ai metodą drag&drop, żeby analiza była rzetelna.]`;

    const streszczenieSekcja = item.streszczenie
      ? `\n\n══════════════════════════════════════════\nSTRESZCZENIE MATERIAŁU (z biblioteki LEX):\n══════════════════════════════════════════\n${item.streszczenie}`
      : '';

    return `${meta}${streszczenieSekcja}${tresc}

══════════════════════════════════════════
ZADANIE — ANALIZA W KONTEKŚCIE SPRAWY:
══════════════════════════════════════════
Przeanalizuj **materiał LEX powyżej w kontekście sprawy o sygnaturze ${sygn}**. Operator (adwokat) chce wiedzieć:

1. **Czy materiał jest aplikowalny do tej sprawy?** (oceń trafność, podaj uzasadnienie 2-3 zdania)
2. **Jakie konkretne tezy / wnioski z materiału można powołać** w pismach procesowych w tej sprawie (lista 3-7 najmocniejszych punktów, z propozycjami sformułowań cytatu z auto-przypisem)
3. **Jakie kontrowanie / linia obrony przeciwnika** może być oparta o ten materiał (gdyby przeciwnik znał ten materiał — jak go użyje przeciw nam?) — i jak na to ripostować
4. **Powiązane przepisy i orzecznictwo** które warto przywołać razem z tym materiałem w sprawie (lista 3-5 odniesień)
5. **Praktyczne wskazówki** — w jakim konkretnie miejscu pisma (sekcji A-J) ten materiał wzmocni nasze stanowisko najmocniej

══════════════════════════════════════════
FORMAT ODPOWIEDZI:
══════════════════════════════════════════
Markdown z nagłówkami "## 1. Aplikowalność", "## 2. Tezy do powołania", itd. Każdy punkt konkretny i operacyjny — gotowy do zastosowania w pismach. Cytaty z materiału w cudzysłowach polskich „..." z odsyłaczem do tytułu i kategorii.
`;
  }

  async function sendCaseAnalysisToClaude(item, folder){
    const prompt = buildCaseAnalysisPrompt(item, folder);
    try {
      await navigator.clipboard.writeText(prompt);
      toast('Prompt analizy w kontekście sprawy skopiowany — wklej w Claude.ai (otwieram nową kartę)', 'ok');
    } catch(e){
      const ta = document.createElement('textarea');
      ta.value = prompt; ta.style.position='fixed'; ta.style.left='-9999px';
      document.body.appendChild(ta); ta.select(); document.execCommand('copy'); document.body.removeChild(ta);
      toast('Prompt skopiowany (fallback) — wklej w Claude.ai', 'ok');
    }
    setTimeout(() => window.open('https://claude.ai/new', '_blank', 'noopener'), 200);
  }

  // ─── Style case-scoped (dodatkowe, ponad lex-styles) ──────────
  (function injectCaseStyles(){
    if(document.getElementById('lex-case-styles')) return;
    const s = document.createElement('style');
    s.id = 'lex-case-styles';
    s.textContent = `
      .lex-case-summary{
        padding:10px 14px; margin-bottom:14px;
        background:var(--gold-ghost); border:1px solid var(--gold-dark);
        border-radius:8px; font:400 13px 'Inter',system-ui; color:var(--text);
      }
      .lex-case-summary-lbl{font:600 11px 'Inter',system-ui; color:var(--gold-dark);
        text-transform:uppercase; letter-spacing:0.08em; margin-right:6px}
      .lex-case-summary-dim{color:var(--text-3)}
      .lex-case-unassigned-toggle{display:inline-flex; align-items:center; gap:6px;
        font:400 12px 'Inter',system-ui; color:var(--text-2); cursor:pointer; user-select:none;
        padding:6px 10px; background:var(--surface); border-radius:6px;
        border:1px solid var(--border-subtle)}
      .lex-case-unassigned-toggle:hover{background:var(--hover); color:var(--text)}
      .lex-item-orphan{border-style:dashed; opacity:0.86}
      .lex-item-orphan:hover{opacity:1}
      .lex-act-claude{color:var(--gold-dark); background:rgba(170,135,72,0.10)}
      .lex-act-claude:hover{background:var(--gold-ghost); border-color:var(--gold-dark); color:var(--gold-dark)}
    `;
    document.head.appendChild(s);
  })();

  // ─── Auto-render po wejściu w zakładkę „Materiały LEX" ─
  // Redundantne triggery — switchCaseTab jest hookowane przez wiele modułów
  // (hub-crm, hub-protokol, hub-docs) i kolejność wraperów jest niedeterministyczna.

  // Pomocnik: wykonaj refreshCase tylko jeśli kontener jest pusty (placeholder)
  // lub sprawa się zmieniła. Zapobiega niepotrzebnym re-renderom.
  function _maybeRefreshLexCase(reason){
    const cc = window.CURRENT_CASE || null;
    const folder = cc && (cc.folder || cc.id);
    if(!folder) return;
    const sec = document.getElementById('lex-sprawa');
    if(!sec || !sec.classList.contains('active')) return;
    const container = document.getElementById('lex-sprawa-container');
    if(!container) return;
    // Wykrywaj wszystkie stany "niezainicjowane": placeholder, panel debug, pusty kontener,
    // legacy renderowanie z hub-protokol.js (LEX_TRACE / „Brak materiałów LEX"). Render po naszej
    // stronie pokazuje toolbar `.lex-toolbar` — jeśli go nie ma, znaczy że trzeba wyrenderować.
    const hasOurToolbar = !!container.querySelector('.lex-toolbar');
    const caseChanged = CASE_STATE.folder !== folder;
    if(!hasOurToolbar || caseChanged){
      console.log('[lex-case] refresh trigger:', reason, '→ folder=', folder, 'hasOurToolbar=', hasOurToolbar);
      refreshCase(folder);
    }
  }

  // Triggera 1: bezpośredni hook na switchCaseTab
  (function hookCaseTab(){
    function tryHook(){
      if(typeof window.switchCaseTab !== 'function'){ setTimeout(tryHook, 300); return; }
      if(window.switchCaseTab.__lexCaseHooked) return;
      const _orig = window.switchCaseTab;
      window.switchCaseTab = function(tabId){
        const r = _orig.apply(this, arguments);
        try {
          if(tabId === 'lex' || tabId === 'lex-sprawa'){
            setTimeout(() => _maybeRefreshLexCase('switchCaseTab'), 100);
            setTimeout(() => _maybeRefreshLexCase('switchCaseTab-retry'), 600);
          }
        } catch(e){ console.warn('[lex-case] hook', e); }
        return r;
      };
      window.switchCaseTab.__lexCaseHooked = true;
    }
    tryHook();
  })();

  // Triggera 2: MutationObserver na sekcji #lex-sprawa — klasa 'active' się pojawia → trigger
  (function observeLexSection(){
    function tryObserve(){
      const sec = document.getElementById('lex-sprawa');
      if(!sec){ setTimeout(tryObserve, 500); return; }
      const obs = new MutationObserver(() => setTimeout(() => _maybeRefreshLexCase('mutation'), 50));
      obs.observe(sec, { attributes: true, attributeFilter: ['class', 'style'] });
      // Initial check
      setTimeout(() => _maybeRefreshLexCase('observer-init'), 600);
    }
    if(document.readyState === 'loading'){
      document.addEventListener('DOMContentLoaded', tryObserve);
    } else {
      tryObserve();
    }
  })();

  // Triggera 3: delegacja kliknięcia na pasek zakładek sprawy (.cv-tabs)
  // — bezpośrednio po kliknięciu „Materiały LEX" wymuszamy refresh, omijając wszystkie wrapery.
  // UWAGA: w trybie minimalnym (hub-minimal.js) tab ma data-tabid="lex-sprawa", w pełnym 'lex'.
  document.addEventListener('click', (ev) => {
    const tab = ev.target.closest && ev.target.closest('.cv-tab');
    if(!tab) return;
    const tabId = tab.getAttribute('data-tabid') || '';
    if(tabId !== 'lex' && tabId !== 'lex-sprawa') return;
    setTimeout(() => _maybeRefreshLexCase('tab-click'), 150);
    setTimeout(() => _maybeRefreshLexCase('tab-click-retry'), 700);
  }, true);

  // Triggera 4: hook na setActiveCase — gdy operator zmienia sprawę będąc w zakładce LEX,
  // CURRENT_CASE się aktualizuje i musimy przerenderować z nową sprawą
  (function hookSetActiveCase(){
    function tryHook(){
      if(typeof window.setActiveCase !== 'function'){ setTimeout(tryHook, 300); return; }
      if(window.setActiveCase.__lexCaseHooked) return;
      const _orig = window.setActiveCase;
      window.setActiveCase = function(){
        const r = _orig.apply(this, arguments);
        setTimeout(() => _maybeRefreshLexCase('setActiveCase'), 200);
        return r;
      };
      window.setActiveCase.__lexCaseHooked = true;
    }
    tryHook();
  })();

  // Triggera 5: watchdog co 1s — gwarancja końcowa, że biblioteka się załaduje.
  // Sprawdza czy sekcja jest aktywna ale toolbar biblioteki nie wyrenderował.
  (function watchdog(){
    let attempts = 0;
    const id = setInterval(() => {
      attempts++;
      try {
        const sec = document.getElementById('lex-sprawa');
        if(!sec) return;
        if(!sec.classList.contains('active')){
          attempts = Math.max(0, attempts - 1);
          return;
        }
        const container = document.getElementById('lex-sprawa-container');
        if(!container) return;
        const hasOurToolbar = !!container.querySelector('.lex-toolbar');
        if(!hasOurToolbar){
          console.log('[lex-case] watchdog #'+attempts+' — brak toolbara, force refresh');
          _maybeRefreshLexCase('watchdog');
        } else {
          // Wszystko OK — zatrzymaj watchdog
          clearInterval(id);
        }
      } catch(e){ console.warn('[lex-case] watchdog', e); }
      if(attempts >= 30) clearInterval(id);
    }, 1000);
  })();

  // Triggera 6: ekspozycja funkcji manualnego odświeżenia — gdy nic nie pomoże,
  // operator może wpisać window.renderLexCase('folder') w konsoli.

  // Public API
  window.renderLexCase = refreshCase;
  window.lexCaseRefresh = refreshCase;
})();
