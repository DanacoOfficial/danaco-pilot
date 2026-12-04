// Copyright (c) 2026 Danaco Official | Danaco Holding Group Sp. z o.o. All rights reserved.
// Use is subject to license terms: see the LICENSE file or https://www.danaco-group.pl
// https://github.com/DanacoOfficial | support@danaco-group.pl
/* ═════════════════════════════════════════════════════════════
   DANACO HUB — Biblioteka (Wzory pism + Materiały pomocnicze) · v2
   ─────────────────────────────────────────────────────────────
   Układ identyczny z „Materiały LEX" (klasy lex-* współdzielone):
     • lewy nawigator: Wszystkie / Nieprzypisane / wg spraw
     • chipy kategorii + licznik
     • fulltext search
     • bogate wiersze z ikonami akcji + split-pane podgląd

   Storage serwerowy (_biblioteka/). Operacje per pozycja:
     Podgląd · ✎ Edytuj treść (DOCX↔HTML) · Drukuj · PDF (DOCX)
     Dołącz do sprawy · Metadane · Pobierz · Usuń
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
  const esc = s => String(s==null?'':s).replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));
  function toast(m,t){ try{ if(typeof window.toast==='function') window.toast(m,t); }catch(_){ window.__danacoUsterka && window.__danacoUsterka(_, 'hub-biblioteka.js:48'); } }

  const EDITABLE = new Set(['.docx','.html','.htm','.txt','.md']);
  const INLINE_PREVIEW = new Set(['.pdf','.png','.jpg','.jpeg','.gif','.webp','.svg','.txt','.html','.htm']);

  const KINDS = {
    wzory: {
      host:'wz-host', uploadInput:'wz-upload-input',
      kategorie:['KPC','KPK','KPA','PPSA','UKSC','Inne'],
      tytul:'wzór', emptyIc:_ico('file'),
    },
    materialy: {
      host:'mp-host', uploadInput:'mp-upload-input',
      kategorie:['Checklista','Schemat postępowania','Notatka metodyczna','Opracowanie','Kalkulator','Inne'],
      tytul:'materiał', emptyIc:_ico('book'),
    },
  };
  const CAT_COL = { KPC:'#4A7A60', KPK:'#8A6820', KPA:'#4A7090', PPSA:'#6A4090', UKSC:'#A04040',
                    Checklista:'#4A7A60', 'Schemat postępowania':'#4A7090', 'Notatka metodyczna':'#8A6820',
                    Opracowanie:'#6A4090', Kalkulator:'#0C1F14', Inne:'#6A6A76' };

  // STATE per kind
  const ST = {
    wzory:    { items:[], kat:'all', scope:'all', search:'', previewId:null },
    materialy:{ items:[], kat:'all', scope:'all', search:'', previewId:null },
  };

  // ── API ──
  async function apiList(kind){ const r=await fetch(API+'/api/biblioteka/list?kind='+kind,{cache:'no-store'}); if(!r.ok) throw new Error('HTTP '+r.status); return (await r.json()).items||[]; }
  async function apiUpload(kind,file,kat){ const r=await fetch(API+'/api/biblioteka/upload?kind='+kind+'&kategoria='+encodeURIComponent(kat||''),{method:'POST',headers:{'X-Filename':encodeURIComponent(file.name),'Content-Type':file.type||'application/octet-stream'},body:file}); if(!r.ok) throw new Error(await r.text()); return r.json(); }
  async function apiText(kind,nazwa,html,kat){ const r=await fetch(API+'/api/biblioteka/text',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({kind,nazwa,html,kategoria:kat})}); if(!r.ok) throw new Error(await r.text()); return r.json(); }
  async function apiDelete(id){ const r=await fetch(API+'/api/biblioteka/item/'+encodeURIComponent(id),{method:'DELETE'}); if(!r.ok) throw new Error(await r.text()); return r.json(); }
  async function apiSaveHtml(id,html){ const r=await fetch(API+'/api/biblioteka/item/'+encodeURIComponent(id)+'/save-html',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({html})}); if(!r.ok) throw new Error(await r.text()); return r.json(); }
  async function apiToPdf(id){ const r=await fetch(API+'/api/biblioteka/item/'+encodeURIComponent(id)+'/to-pdf',{method:'POST'}); if(!r.ok) throw new Error(await r.text()); return r.json(); }
  async function apiAttach(id,caseId,asPdf){ const r=await fetch(API+'/api/biblioteka/item/'+encodeURIComponent(id)+'/attach',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({case_id:caseId,as_pdf:!!asPdf})}); if(!r.ok) throw new Error(await r.text()); return r.json(); }
  async function apiMeta(id,patch){ const r=await fetch(API+'/api/biblioteka/item/'+encodeURIComponent(id)+'/meta',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(patch)}); if(!r.ok) throw new Error(await r.text()); return r.json(); }

  // ── Helpers ──
  function getCases(){
    try {
      if(window.__VAULT_BY_FOLDER) return Object.values(window.__VAULT_BY_FOLDER).map(vc=>({id:vc.id||vc.folder,folder:vc.folder,sygnatura:vc.sygnatura,klient:vc.klient}));
      if(Array.isArray(window.CASES)) return window.CASES.map(c=>({id:c.id,folder:c.folder,sygnatura:c.sygnatura,klient:c.klient}));
    } catch(_){ window.__danacoUsterka && window.__danacoUsterka(_, 'hub-biblioteka.js:90'); }
    return [];
  }
  function caseLabel(folder){
    const c = getCases().find(x=>x.folder===folder);
    if(!c) return folder;
    return (c.sygnatura && c.sygnatura.indexOf('uzupe')<0) ? c.sygnatura : (c.klient||folder).slice(0,40);
  }
  function sizeLabel(kb){ if(!kb) return ''; return kb>1024 ? (kb/1024).toFixed(1)+' MB' : Math.round(kb)+' KB'; }
  function dateLabel(iso){ if(!iso) return ''; try{ return window.__danacoData.sformatuj(iso, {day:'numeric',month:'short',year:'numeric'}); }catch(_){ return (iso||'').slice(0,10); } }

  function activeItems(kind){
    const st = ST[kind];
    let arr = st.items.slice();
    // scope
    if(st.scope==='unassigned') arr = arr.filter(it=>!(it.cases||[]).length);
    else if(st.scope!=='all') arr = arr.filter(it=>(it.cases||[]).includes(st.scope));
    // kategoria
    if(st.kat!=='all') arr = arr.filter(it=>(it.kategoria||'Inne')===st.kat);
    // search
    const q = (st.search||'').trim().toLowerCase();
    if(q) arr = arr.filter(it=>((it.nazwa||'')+' '+(it.oryg_nazwa||'')+' '+(it.opis||'')+' '+(it.streszczenie||'')+' '+(it.kategoria||'')).toLowerCase().includes(q));
    return arr;
  }
  function countByScope(kind){
    const items = ST[kind].items;
    const out = { all: items.length, unassigned: 0, perCase: {} };
    for(const it of items){
      const cs = it.cases||[];
      if(!cs.length) out.unassigned++;
      for(const f of cs) out.perCase[f] = (out.perCase[f]||0)+1;
    }
    return out;
  }

  // ── RENDER ──
  async function render(kind){
    const cfg = KINDS[kind]; const st = ST[kind];
    const host = document.getElementById(cfg.host);
    if(!host) return;
    // (re)load
    try { st.items = await apiList(kind); }
    catch(e){ host.innerHTML='<div class="lex-empty"><div class="lex-empty-ic">'+_ico('warn')+'</div><div class="lex-empty-title">Serwer offline</div><div class="lex-empty-desc">Nie można połączyć z serwerem biblioteki.</div></div>'; return; }

    // Synchronizuj licznik sidebara z realną liczbą z serwera
    try {
      if(kind==='wzory') window.__BIB_WZORY_COUNT = st.items.length;
      else window.__BIB_MATERIALY_COUNT = st.items.length;
      const el = document.getElementById(kind==='wzory'?'sb-cnt-wzory':'sb-cnt-materialy');
      if(el) el.textContent = st.items.length;
    } catch(_){ window.__danacoUsterka && window.__danacoUsterka(_, 'hub-biblioteka.js:140'); }

    const items = activeItems(kind);
    const counts = { all: st.items.length };
    for(const k of cfg.kategorie) counts[k]=0;
    for(const it of st.items){ const k=it.kategoria||'Inne'; counts[k]=(counts[k]||0)+1; }
    const catRow = [['all','Wszystkie'],...cfg.kategorie.map(k=>[k,k])].map(([id,lbl])=>{
      const active = st.kat===id; const n = counts[id]||0;
      return `<button class="lex-cat ${active?'active':''}" data-bibcat="${esc(id)}">${esc(lbl)}<span class="lex-cat-cnt">${n}</span></button>`;
    }).join('');

    const cnt = countByScope(kind); const cases = getCases();
    const navRow = (scope,label,n,icon,klass)=>`<button class="lex-nav-row ${st.scope===scope?'active':''} ${klass||''}" data-bibscope="${esc(scope)}"><span class="lex-nav-ic">${icon}</span><span class="lex-nav-lbl">${esc(label)}</span><span class="lex-nav-cnt">${n}</span></button>`;
    const navCases = cases.filter(c=>(cnt.perCase[c.folder]||0)>0).map(c=>navRow(c.folder, caseLabel(c.folder), cnt.perCase[c.folder]||0, _ico('folder'),'lex-nav-case')).join('');

    const previewItem = st.previewId ? st.items.find(it=>it.id===st.previewId) : null;

    host.innerHTML = `
      <div class="lex-toolbar">
        <button class="btn gold sm" data-bibact="upload-file">${_ico('plus')} Wgraj plik (PDF / DOCX / MD / TXT)</button>
        <button class="btn ghost sm" data-bibact="add-text">${_ico('plus')} Dodaj jako tekst</button>
        <button class="btn ghost sm" data-bibact="refresh">${_ico('refresh')} Odśwież</button>
        <div class="lex-toolbar-spacer"></div>
        <input type="text" class="lex-search" data-bibsearch placeholder="Szukaj (nazwa, treść, kategoria)…" value="${esc(st.search)}">
      </div>
      <div class="lex-layout">
        <aside class="lex-nav">
          <div class="lex-nav-section">
            ${navRow('all','Wszystkie '+(kind==='wzory'?'wzory':'materiały'), cnt.all, _ico('book'))}
            ${navRow('unassigned','Nieprzypisane', cnt.unassigned, _ico('import'))}
          </div>
          <div class="lex-nav-label">Sprawy (${cases.filter(c=>(cnt.perCase[c.folder]||0)>0).length})</div>
          <div class="lex-nav-section lex-nav-cases">
            ${navCases || '<div class="lex-nav-empty">Brak pozycji dołączonych do spraw</div>'}
          </div>
        </aside>
        <main class="lex-main">
          <div class="lex-cats">${catRow}</div>
          ${ !items.length ? renderEmpty(kind) : `<div class="${previewItem?'lex-split lex-split-active':'lex-split'}">
            <div class="lex-list">${items.map(it=>renderItem(kind,it)).join('')}</div>
            ${previewItem?previewPane(kind,previewItem):''}
          </div>`}
        </main>
      </div>`;

    bind(kind, host);
    if(previewItem) loadPreview(kind, previewItem);
  }

  function renderEmpty(kind){
    const cfg = KINDS[kind];
    return `<div class="lex-empty"><div class="lex-empty-ic">${cfg.emptyIc}</div>
      <div class="lex-empty-title">Brak pozycji</div>
      <div class="lex-empty-desc">Wgraj plik (PDF, DOCX, DOC, MD, TXT, HTML, RTF, ODT) lub dodaj treść tekstową. Pliki zapisują się na dysku kancelarii — z pełnym podglądem, edycją DOCX, zapisem do PDF i dołączaniem do spraw.</div>
      <div class="lex-empty-acts"><button class="btn gold" data-bibact="upload-file">${_ico('plus')} Wgraj plik</button><button class="btn ghost" data-bibact="add-text">${_ico('plus')} Dodaj jako tekst</button></div></div>`;
  }

  function renderItem(kind,it){
    const kat = it.kategoria||'Inne';
    const col = CAT_COL[kat] || 'var(--text-3)';
    const editable = EDITABLE.has(it.ext);
    const isDocx = it.ext==='.docx';
    const fmtBadge = `<span class="lex-item-fmt" style="background:${col}1A;color:${col}">${_ico('file')} ${esc((it.ext||'').replace('.','').toUpperCase()||'PLIK')}</span>`;
    const casesBadges = (it.cases||[]).length
      ? `<div class="lex-item-cases">${it.cases.map(f=>`<span class="lex-item-casebadge" title="${esc(caseLabel(f))}">${_ico('folder')} ${esc(caseLabel(f).slice(0,40))}</span>`).join('')}</div>`
      : `<div class="lex-item-cases-none">⊘ Nieprzypisany do żadnej sprawy</div>`;
    const summary = (function(){
      if(!it.streszczenie) return '';
      const plain = window.danacoSumStripMd ? window.danacoSumStripMd(it.streszczenie) : it.streszczenie;
      return `<div class="lex-item-summary">${_ico('edit')} ${esc(plain.slice(0,200))}${plain.length>200?'…':''}</div>`;
    })();
    const id = esc(it.id);
    return `<div class="lex-item" data-bibitem="${id}">
      <div class="lex-item-head">
        <div class="lex-item-ic" style="background:${col}1A;color:${col}">${esc(kat.slice(0,3).toUpperCase())}</div>
        <div class="lex-item-main">
          <div class="lex-item-title">${esc(it.nazwa||it.oryg_nazwa||'(bez nazwy)')}</div>
          <div class="lex-item-meta">
            <span class="lex-item-kat" style="color:${col}">● ${esc(kat)}</span>
            ${fmtBadge}
            <span class="lex-item-size">${esc(sizeLabel(it.rozmiar_kb))}</span>
            <span class="lex-item-date">${esc(dateLabel(it.updated_at||it.uploaded_at))}</span>
          </div>
          ${it.opis?`<div class="lex-item-opis">${esc(it.opis)}</div>`:''}
          ${summary}
          ${casesBadges}
        </div>
        <div class="lex-item-acts">
          <button class="lex-act" data-bibrow="preview" title="Podgląd">${_ico('eye')}</button>
          ${editable?`<button class="lex-act" data-bibrow="edit" title="Edytuj treść">${_ico('edit')}</button>`:''}
          <button class="lex-act" data-bibrow="print" title="Drukuj">${_ico('print')}</button>
          ${isDocx?`<button class="lex-act" data-bibrow="topdf" title="Zapisz kopię PDF do biblioteki">${_ico('file')}</button>`:''}
          <button class="lex-act" data-bibrow="attach" title="Dołącz do sprawy">${_ico('paperclip')}</button>
          <button class="lex-act" data-bibrow="meta" title="Metadane (nazwa, kategoria, opis, streszczenie)">${_ico('gear')}</button>
          <button class="lex-act" data-bibrow="download" title="Pobierz">${_ico('download')}</button>
          <button class="lex-act lex-act-danger" data-bibrow="delete" title="Usuń">${_ico('trash')}</button>
        </div>
      </div>
    </div>`;
  }

  function previewPane(kind,it){
    const url = API+'/api/biblioteka/file/'+encodeURIComponent(it.id);
    return `<div class="lex-preview-pane">
      <div class="lex-preview-head">
        <div class="lex-preview-title">${esc(it.nazwa||'Podgląd')}</div>
        <div class="lex-preview-acts">
          <a href="${url}" target="_blank" rel="noopener" class="btn ghost sm" title="Otwórz w nowej karcie">↗</a>
          <button class="btn ghost sm" data-bibact="preview-close" title="Zamknij podgląd">${_ico('x')}</button>
        </div>
      </div>
      <iframe class="lex-preview-iframe" id="bib-preview-frame-${esc(kind)}" title="Podgląd"></iframe>
    </div>`;
  }

  async function loadPreview(kind, it){
    const frame = document.getElementById('bib-preview-frame-'+kind);
    if(!frame) return;
    const url = API+'/api/biblioteka/file/'+encodeURIComponent(it.id);
    if(it.ext==='.docx'){
      // DOCX → render HTML do srcdoc (bez LibreOffice)
      try {
        const r = await fetch(API+'/api/biblioteka/file/'+encodeURIComponent(it.id)+'/html',{cache:'no-store'});
        const html = r.ok ? ((await r.json()).html||'') : '';
        frame.srcdoc = `<!doctype html><meta charset="utf-8"><div style="font-family:'Cambria',Georgia,serif;font-size:var(--dn-fs-base);line-height:1.7;color:#1a1a1a;max-width:760px;margin:0 auto;padding:28px 36px">${html||'<p style=color:#888>Nie udało się wyrenderować DOCX. Użyj ✎ Edytuj lub Pobierz.</p>'}</div>`;
      } catch(_){ frame.srcdoc='<p style="padding:30px;font-family:system-ui;color:#888">Błąd podglądu.</p>'; }
    } else if(INLINE_PREVIEW.has(it.ext)){
      frame.src = url;
    } else {
      frame.srcdoc = `<div style="padding:40px;text-align:center;font-family:system-ui;color:#888">Brak podglądu dla ${esc(it.ext)}. Użyj Pobierz.</div>`;
    }
  }

  // ── BIND ──
  function bind(kind, host){
    const st = ST[kind]; const cfg = KINDS[kind];
    host.querySelectorAll('[data-bibact]').forEach(el=>{
      el.addEventListener('click', ()=>{
        const a = el.dataset.bibact;
        if(a==='upload-file') document.getElementById(cfg.uploadInput).click();
        else if(a==='add-text') addText(kind);
        else if(a==='refresh') render(kind);
        else if(a==='preview-close'){ st.previewId=null; render(kind); }
      });
    });
    const search = host.querySelector('[data-bibsearch]');
    if(search) search.addEventListener('input', e=>{ st.search=e.target.value||''; render(kind).then(()=>{ const s=document.getElementById(cfg.host).querySelector('[data-bibsearch]'); if(s){ s.focus(); s.setSelectionRange(s.value.length,s.value.length); } }); });
    host.querySelectorAll('[data-bibcat]').forEach(el=> el.addEventListener('click', ()=>{ st.kat=el.dataset.bibcat; render(kind); }));
    host.querySelectorAll('[data-bibscope]').forEach(el=> el.addEventListener('click', ()=>{ st.scope=el.dataset.bibscope; render(kind); }));
    host.querySelectorAll('.lex-item [data-bibrow]').forEach(el=>{
      el.addEventListener('click', ev=>{
        ev.stopPropagation();
        const action = el.dataset.bibrow;
        const id = el.closest('.lex-item').dataset.bibitem;
        const it = st.items.find(x=>x.id===id);
        if(it) rowAction(kind, action, it);
      });
    });
    // upload input (raz)
    const upIn = document.getElementById(cfg.uploadInput);
    if(upIn && !upIn.__bibBound){
      upIn.__bibBound = true;
      upIn.addEventListener('change', async e=>{
        const files = Array.from(e.target.files||[]); e.target.value='';
        for(const f of files){
          try { toast('Wgrywam '+f.name+'…','ok'); await apiUpload(kind, f, st.kat!=='all'?st.kat:''); }
          catch(err){ toast('Błąd: '+(err.message||err),'warn'); }
        }
        if(files.length){ toast('✓ Wgrano '+files.length+' plik(ów)','ok'); render(kind); }
      });
    }
  }

  // ── AKCJE ──
  async function rowAction(kind, action, it){
    try {
      if(action==='preview'){ ST[kind].previewId = (ST[kind].previewId===it.id?null:it.id); return render(kind); }
      if(action==='edit') return editContent(kind, it);
      if(action==='print') return printItem(it);
      if(action==='download'){ const a=document.createElement('a'); a.href=API+'/api/biblioteka/file/'+encodeURIComponent(it.id)+'?dl=1'; a.download=it.oryg_nazwa||it.nazwa||'plik'; document.body.appendChild(a); a.click(); a.remove(); return; }
      if(action==='topdf'){ toast('Konwertuję do PDF…','ok'); await apiToPdf(it.id); toast('✓ Utworzono kopię PDF','ok'); return render(kind); }
      if(action==='attach') return attachDialog(kind, it);
      if(action==='meta') return metaDialog(kind, it);
      if(action==='delete'){
        if(!confirm('Usunąć „'+(it.nazwa||'pozycję')+'" z biblioteki? (nieodwracalne)')) return;
        await apiDelete(it.id); toast('Usunięto','ok'); return render(kind);
      }
    } catch(e){ toast('Błąd: '+(e.message||e),'warn'); }
  }

  async function addText(kind){
    const nazwa = prompt('Nazwa nowej pozycji tekstowej:');
    if(!nazwa || !nazwa.trim()) return;
    try {
      const r = await apiText(kind, nazwa.trim(), '<h2>'+esc(nazwa.trim())+'</h2><p>[treść — kliknij ✎ Edytuj]</p>', ST[kind].kat!=='all'?ST[kind].kat:'');
      toast('✓ Utworzono','ok'); await render(kind);
      if(r.item) setTimeout(()=>editContent(kind, r.item), 150);
    } catch(e){ toast('Błąd: '+(e.message||e),'warn'); }
  }

  // ── MODAL shell (klasy lex-modal) ──
  function modal(title, sub, bodyHtml, footHtml, wide){
    const back = document.createElement('div');
    back.className = 'lex-modal-back';
    back.onclick = e => { if(e.target===back) back.remove(); };
    back.innerHTML = `<div class="lex-modal ${wide?'lex-modal-wide':''}" style="max-height:92vh;display:flex;flex-direction:column">
      <div class="lex-modal-h"><h3>${title}</h3><button class="lex-modal-x" onclick="this.closest('.lex-modal-back').remove()">${_ico('x')}</button></div>
      ${sub?`<div class="lex-modal-sub">${sub}</div>`:''}
      <div class="lex-modal-body" style="flex:1;overflow:auto">${bodyHtml}</div>
      ${footHtml?`<div class="lex-modal-foot">${footHtml}</div>`:''}
    </div>`;
    document.body.appendChild(back);
    return back;
  }

  async function editContent(kind, it){
    if(!EDITABLE.has(it.ext)){ toast('Ten typ pliku nie jest edytowalny — użyj Podgląd','warn'); return; }
    let html='';
    try {
      const r = await fetch(API+'/api/biblioteka/file/'+encodeURIComponent(it.id)+'/html',{cache:'no-store'});
      if(r.status===415){ toast('Plik nieedytowalny w przeglądarce','warn'); return; }
      if(!r.ok) throw new Error('HTTP '+r.status);
      html = (await r.json()).html||'';
    } catch(e){ toast('Nie można wczytać treści: '+e.message,'warn'); return; }
    const back = modal(_ico('edit')+' Edytuj: '+esc(it.nazwa||''), it.ext==='.docx'?'Zapis przebuduje plik DOCX (formatowanie podstawowe).':'Zapis nadpisze treść pliku.',
      `<div id="bib-edit" contenteditable="true" style="min-height:58vh;padding:26px 32px;font-family:'Cambria',Georgia,serif;font-size:var(--dn-fs-md);line-height:1.7;color:var(--text);outline:none;background:#fff;border-radius:var(--dn-r-sm);border:1px solid var(--border-subtle)"></div>`,
      `<button class="btn ghost sm" onclick="this.closest('.lex-modal-back').remove()">Anuluj</button><button class="btn gold sm" id="bib-edit-save">${_ico('save')} Zapisz</button>`, true);
    const area = back.querySelector('#bib-edit'); area.innerHTML = html;
    back.querySelector('#bib-edit-save').onclick = async ()=>{
      try { await apiSaveHtml(it.id, area.innerHTML); back.remove(); toast('✓ Zapisano','ok'); render(kind); }
      catch(e){ toast('Błąd zapisu: '+(e.message||e),'warn'); }
    };
  }

  function metaDialog(kind, it){
    const cfg = KINDS[kind];
    const opts = cfg.kategorie.map(k=>`<option value="${esc(k)}" ${(it.kategoria||'')===k?'selected':''}>${esc(k)}</option>`).join('');
    const back = modal(_ico('gear')+' Metadane: '+esc(it.nazwa||''), '',
      `<div style="display:flex;flex-direction:column;gap:12px">
        <label><div style="font:600 var(--dn-fs-sm) system-ui;color:var(--text-2);margin-bottom:4px">Nazwa</div>
          <input id="bib-m-nazwa" class="fld-input" style="width:100%" value="${esc(it.nazwa||'')}"></label>
        <label><div style="font:600 var(--dn-fs-sm) system-ui;color:var(--text-2);margin-bottom:4px">Kategoria</div>
          <select id="bib-m-kat" class="fld-select" style="width:100%">${opts}</select></label>
        <label><div style="font:600 var(--dn-fs-sm) system-ui;color:var(--text-2);margin-bottom:4px">Opis / źródło</div>
          <input id="bib-m-opis" class="fld-input" style="width:100%" value="${esc(it.opis||'')}"></label>
        <label><div style="font:600 var(--dn-fs-sm) system-ui;color:var(--text-2);margin-bottom:4px">Streszczenie</div>
          <textarea id="bib-m-stresz" class="fld-input" style="width:100%;min-height:120px;resize:vertical">${esc(it.streszczenie||'')}</textarea></label>
      </div>`,
      `<button class="btn ghost sm" onclick="this.closest('.lex-modal-back').remove()">Anuluj</button><button class="btn gold sm" id="bib-m-save">${_ico('save')} Zapisz</button>`);
    back.querySelector('#bib-m-save').onclick = async ()=>{
      try {
        await apiMeta(it.id, {
          nazwa: back.querySelector('#bib-m-nazwa').value.trim(),
          kategoria: back.querySelector('#bib-m-kat').value,
          opis: back.querySelector('#bib-m-opis').value.trim(),
          streszczenie: back.querySelector('#bib-m-stresz').value.trim(),
        });
        back.remove(); toast('✓ Zapisano metadane','ok'); render(kind);
      } catch(e){ toast('Błąd: '+(e.message||e),'warn'); }
    };
  }

  function attachDialog(kind, it){
    const isDocx = it.ext==='.docx';
    const opts = getCases().map(c=>`<option value="${esc(c.id)}">${esc(c.sygnatura||c.id)} — ${esc((c.klient||'').slice(0,40))}</option>`).join('');
    const back = modal(_ico('paperclip')+' Dołącz do sprawy: '+esc(it.nazwa||''), 'Plik zostanie skopiowany do akt sprawy (zakładka „Akta sprawy"). Oryginał pozostaje w bibliotece.',
      `<div style="display:flex;flex-direction:column;gap:14px">
        <label><div style="font:600 var(--dn-fs-sm) system-ui;color:var(--text-2);margin-bottom:4px">Wybierz sprawę</div>
          <select id="bib-at-case" class="fld-select" style="width:100%"><option value="">— wybierz sprawę —</option>${opts}</select></label>
        ${isDocx?`<label style="display:flex;gap:8px;align-items:flex-start;cursor:pointer;font:400 var(--dn-fs-base)/1.5 system-ui;color:var(--text)"><input type="checkbox" id="bib-at-pdf" style="margin-top:3px"><span>Dołącz jako <strong>PDF</strong> (konwersja DOCX→PDF, wymaga LibreOffice). Odznaczone = oryginalny DOCX.</span></label>`:''}
      </div>`,
      `<button class="btn ghost sm" onclick="this.closest('.lex-modal-back').remove()">Anuluj</button><button class="btn gold sm" id="bib-at-go">${_ico('paperclip')} Dołącz</button>`);
    back.querySelector('#bib-at-go').onclick = async ()=>{
      const caseId = back.querySelector('#bib-at-case').value;
      if(!caseId){ toast('Wybierz sprawę','warn'); return; }
      const asPdf = isDocx && back.querySelector('#bib-at-pdf') && back.querySelector('#bib-at-pdf').checked;
      try {
        const r = await apiAttach(it.id, caseId, asPdf);
        back.remove(); toast('✓ Dołączono jako '+(r.dokument_id||'dokument'),'ok'); render(kind);
        try { if(typeof window.__danacoReload==='function') window.__danacoReload('biblioteka-attach'); } catch(_){ window.__danacoUsterka && window.__danacoUsterka(_, 'hub-biblioteka.js:419'); }
      } catch(e){ toast('Błąd dołączania: '+(e.message||e),'warn'); }
    };
  }

  async function printItem(it){
    if(it.ext==='.docx'){
      let html='';
      try { const r=await fetch(API+'/api/biblioteka/file/'+encodeURIComponent(it.id)+'/html',{cache:'no-store'}); if(r.ok) html=(await r.json()).html||''; }catch(_){ window.__danacoUsterka && window.__danacoUsterka(_, 'hub-biblioteka.js:427'); }
      const w=window.open('','_blank'); if(!w){ toast('Pozwól na popupy aby drukować','warn'); return; }
      w.document.write(`<!doctype html><meta charset="utf-8"><title>${esc(it.nazwa||'Druk')}</title><style>body{font-family:'Cambria',Georgia,serif;font-size:12pt;line-height:1.6;color:#000;max-width:18cm;margin:1.5cm auto;padding:0 1cm}@media print{body{margin:0}}</style>${html||'<p>(brak treści)</p>'}`);
      w.document.close(); setTimeout(()=>{ try{ w.focus(); w.print(); }catch(_){ window.__danacoUsterka && window.__danacoUsterka(_, 'hub-biblioteka.js:430'); } },400); return;
    }
    const w=window.open(API+'/api/biblioteka/file/'+encodeURIComponent(it.id),'_blank');
    if(!w){ toast('Pozwól na popupy aby drukować','warn'); return; }
    try{ w.addEventListener('load',()=>setTimeout(()=>{try{w.print();}catch(_){ window.__danacoUsterka && window.__danacoUsterka(_, 'hub-biblioteka.js:434'); }}, 600)); }catch(_){ window.__danacoUsterka && window.__danacoUsterka(_, 'hub-biblioteka.js:434'); }
  }

  // ── OVERRIDE starych funkcji z hub-nav.js ──
  window.renderWzory = () => render('wzory');
  window.renderMat   = () => render('materialy');
  window.uploadWzor = window.uploadMat = function(){ toast('Użyj przycisku „+ Wgraj plik"','warn'); };
  window.addWzorText = ()=>addText('wzory');
  window.addMatText  = ()=>addText('materialy');
  window.editWzor = window.editMat = window.delWzor = window.delMat = function(){ toast('Użyj ikon akcji na kafelku','warn'); };
  window.uzyjWzor = function(id){ const it=ST.wzory.items.find(x=>x.id===id); if(it) attachDialog('wzory', it); };

  // ── Hook router + boot ──
  (function hook(){
    if(typeof window.goTab!=='function'){ setTimeout(hook,200); return; }
    if(window.goTab.__bibHooked) return;
    const _g = window.goTab;
    window.goTab = function(t){ const r=_g.apply(this,arguments); try{ if(t==='wzory-pism') render('wzory'); if(t==='materialy-pom') render('materialy'); }catch(_){ window.__danacoUsterka && window.__danacoUsterka(_, 'hub-biblioteka.js:451'); } return r; };
    window.goTab.__bibHooked = true;
  })();

  function boot(){
    if(document.getElementById('wz-host')) render('wzory');
    if(document.getElementById('mp-host')) render('materialy');
  }
  if(document.readyState==='loading') document.addEventListener('DOMContentLoaded', ()=>setTimeout(boot,500));
  else setTimeout(boot,500);

  console.debug('[DANACO biblioteka v2] ready — układ LEX, storage serwerowy');
})();
