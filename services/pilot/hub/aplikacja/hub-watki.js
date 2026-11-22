// Copyright (c) 2026 Danaco Official | Danaco Holding Group Sp. z o.o. All rights reserved.
// Use is subject to license terms: see the LICENSE file or https://www.danaco-group.pl
// https://github.com/DanacoOfficial | support@danaco-group.pl
/* ═════════════════════════════════════════════════════════════
   DANACO HUB — Wątki pism (łączenie w sekwencje procesowe)
   ─────────────────────────────────────────────────────────────
   Pismo → Odpowiedź → Replika → Duplika    (cykl polemiczny)
   Apelacja → Odpowiedź na apelację → ...   (kolejna instancja)
   Wniosek → Postanowienie → Zażalenie      (zaskarżenia)
   Akt oskarżenia → Wniosek dowodowy → Wyrok  (postępowanie karne)

   Funkcje:
   - Zakładka „Wątki" w widoku sprawy — lista wątków + drzewo elementów
   - „+ Nowy wątek" — modal z rodzajem (pozew / apelacja / wniosek...)
   - Przypisywanie pism do wątku z dropdownu
   - Auto-detekcja typu pisma z nazwy (po stronie serwera)
   - Wizualizacja drzewa: parent → child (odpowiedz_na)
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
  function toast(msg, kind){
    if(typeof window.toast === 'function'){ window.toast(msg, kind||'ok'); return; }
    console.debug('[watki]', kind||'info', msg);
  }
  function nowISO(){ return new Date().toISOString(); }
  function todayISO(){ return new Date().toISOString().slice(0,10); }

  function getCurrentCase(){
    if(typeof CURRENT_CASE !== 'undefined' && CURRENT_CASE) return CURRENT_CASE;
    return null;
  }
  function getCurrentVaultCase(){
    const c = getCurrentCase();
    if(!c || !window.__VAULT_BY_FOLDER) return null;
    return window.__VAULT_BY_FOLDER[c.folder] || null;
  }

  async function apiMerge(caseId, patch){
    if(!LIVE) return false;
    const r = await fetch(API + '/api/case/' + encodeURIComponent(caseId) + '/merge', {
      method:'POST', headers:{'Content-Type':'application/json'},
      body: JSON.stringify(patch)
    });
    if(!r.ok){ toast('Błąd zapisu: HTTP '+r.status,'warn'); return false; }
    return await r.json();
  }
  async function apiAppend(caseId, field, entry){
    if(!LIVE) return false;
    const r = await fetch(API + '/api/case/' + encodeURIComponent(caseId) + '/append/' + field, {
      method:'POST', headers:{'Content-Type':'application/json'},
      body: JSON.stringify(entry)
    });
    if(!r.ok){ toast('Błąd dopisania: HTTP '+r.status,'warn'); return false; }
    return await r.json();
  }
  async function reloadVault(){
    if(!LIVE) return;
    try {
      const r = await fetch('/vault.json?v='+Date.now(), {cache:'no-store'});
      if(!r.ok) return;
      const vault = await r.json();
      const VBF = {};
      (vault.cases||[]).forEach(vc=>{ VBF[vc.folder]=vc; });
      window.__VAULT_BY_FOLDER = VBF;
    } catch(e){ console.warn('[watki] reload vault', e); }
  }

  // ───────────────────────────────────────────────────────────
  //  Lista typów pism (z serwera, cached)
  // ───────────────────────────────────────────────────────────
  let PISMO_TYPY_CACHE = null;
  async function loadPismoTypy(){
    if(PISMO_TYPY_CACHE) return PISMO_TYPY_CACHE;
    try {
      const r = await fetch('/api/pismo-typy', {cache:'force-cache'});
      if(r.ok){
        const data = await r.json();
        PISMO_TYPY_CACHE = data.typy || [];
        return PISMO_TYPY_CACHE;
      }
    } catch(e){ window.__danacoUsterka && window.__danacoUsterka(e, 'hub-watki.js:83'); }
    // Fallback statyczny (gdy serwer niedostępny)
    PISMO_TYPY_CACHE = [
      {k:'pozew', lab:'Pozew', role:'inicjujący'},
      {k:'odpowiedz_na_pozew', lab:'Odpowiedź na pozew', role:'odpowiedź'},
      {k:'replika', lab:'Replika', role:'replika'},
      {k:'duplika', lab:'Duplika', role:'duplika'},
      {k:'apelacja', lab:'Apelacja', role:'inicjujący'},
      {k:'odpowiedz_na_apelacje', lab:'Odpowiedź na apelację', role:'odpowiedź'},
      {k:'zazalenie', lab:'Zażalenie', role:'inicjujący'},
      {k:'odpowiedz_na_zazalenie', lab:'Odpowiedź na zażalenie', role:'odpowiedź'},
      {k:'wniosek', lab:'Wniosek', role:'inicjujący'},
      {k:'postanowienie', lab:'Postanowienie', role:'rozstrzygnięcie'},
      {k:'wyrok', lab:'Wyrok / nakaz', role:'rozstrzygnięcie'},
      {k:'uzasadnienie', lab:'Uzasadnienie', role:'uzupełnienie'},
      {k:'wezwanie', lab:'Wezwanie/zawiadomienie', role:'doręczenie'},
      {k:'sprzeciw', lab:'Sprzeciw', role:'inicjujący'},
      {k:'akt_oskarzenia', lab:'Akt oskarżenia', role:'inicjujący'},
      {k:'oplata', lab:'Opłata sądowa', role:'opłata'},
      {k:'skarga_kasacyjna', lab:'Skarga kasacyjna', role:'inicjujący'},
      {k:'skarga_wsa', lab:'Skarga WSA/NSA', role:'inicjujący'},
      {k:'pismo_procesowe', lab:'Pismo procesowe', role:'—'},
      {k:'inne', lab:'Inne', role:'—'},
    ];
    return PISMO_TYPY_CACHE;
  }

  function typLabel(k){
    if(!PISMO_TYPY_CACHE) return k || '—';
    const t = PISMO_TYPY_CACHE.find(x=>x.k===k);
    return t ? t.lab : (k || '—');
  }

  // Kolor ikony wg roli typu
  function typColor(k){
    if(!PISMO_TYPY_CACHE) return 'var(--text-3)';
    const t = PISMO_TYPY_CACHE.find(x=>x.k===k);
    const r = t ? t.role : '';
    if(r === 'inicjujący') return 'var(--forest-2,#1A4D2E)';
    if(r === 'odpowiedź' || r === 'replika' || r === 'duplika') return 'var(--amber,#8A6820)';
    if(r === 'rozstrzygnięcie') return 'var(--red,#A04040)';
    if(r === 'doręczenie') return 'var(--steel,#4A7090)';
    if(r === 'opłata') return 'var(--green,#4A7A60)';
    if(r === 'uzupełnienie') return 'var(--text-3,#6E6E7A)';
    return 'var(--text-3)';
  }

  function typIcon(k){
    const _f = '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round">';
    const SCALE = _f+'<path d="M12 3v18"/><path d="M5 7h14"/><path d="M5 7l-3 6h6l-3-6z"/><path d="M19 7l-3 6h6l-3-6z"/><path d="M8 21h8"/></svg>';
    const FILE  = _f+'<path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/></svg>';
    const CLIP  = _f+'<rect x="9" y="2" width="6" height="4" rx="1"/><path d="M17 4h2a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h2"/></svg>';
    const MAIL  = _f+'<polyline points="22 12 16 12 14 15 10 15 8 12 2 12"/><path d="M5.45 5.11L2 12v6a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2v-6l-3.45-6.89A2 2 0 0 0 16.76 4H7.24a2 2 0 0 0-1.79 1.11z"/></svg>';
    const COIN  = _f+'<line x1="12" y1="1" x2="12" y2="23"/><path d="M17 5H9.5a3.5 3.5 0 0 0 0 7h5a3.5 3.5 0 0 1 0 7H6"/></svg>';
    const ARR_U = _f+'<line x1="12" y1="19" x2="12" y2="5"/><polyline points="5 12 12 5 19 12"/></svg>';
    const ARR_UR= _f+'<line x1="7" y1="17" x2="17" y2="7"/><polyline points="7 7 17 7 17 17"/></svg>';
    const ARR_L = _f+'<polyline points="9 10 4 15 9 20"/><path d="M20 4v7a4 4 0 0 1-4 4H4"/></svg>';
    const ARR_H = _f+'<line x1="5" y1="12" x2="19" y2="12"/><polyline points="12 5 19 12 12 19"/></svg>';
    const SEC   = _f+'<path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/><line x1="16" y1="13" x2="8" y2="13"/><line x1="16" y1="17" x2="8" y2="17"/><polyline points="10 9 9 9 8 9"/></svg>';
    const DOT   = _f+'<circle cx="12" cy="12" r="2" fill="currentColor"/></svg>';
    const map = {
      'pozew':SCALE,'apelacja':ARR_U,'zazalenie':ARR_UR,'sprzeciw':ARR_H,'akt_oskarzenia':SCALE,
      'odpowiedz_na_pozew':ARR_L,'odpowiedz_na_apelacje':ARR_L,'odpowiedz_na_zazalenie':ARR_L,
      'replika':ARR_H,'duplika':ARR_H,'wniosek':CLIP,'postanowienie':SEC,'wyrok':SCALE,
      'uzasadnienie':SEC,'wezwanie':MAIL,'oplata':COIN,'skarga_kasacyjna':ARR_U,'skarga_wsa':ARR_U,
      'pismo_procesowe':FILE,'inne':DOT,
    };
    return map[k] || DOT;
  }

  // ═════════════════════════════════════════════════════════════
  //  Wczytanie wątków z serwera + cache
  // ═════════════════════════════════════════════════════════════
  async function loadWatki(caseId){
    if(!LIVE) return null;
    try {
      const r = await fetch(API + '/api/case/' + encodeURIComponent(caseId) + '/watki', {cache:'no-store'});
      if(!r.ok) return null;
      return await r.json();
    } catch(e){ return null; }
  }

  // ═════════════════════════════════════════════════════════════
  //  Renderowanie zakładki Wątki
  // ═════════════════════════════════════════════════════════════
  window.crmRenderWatki = async function(){
    const target = document.getElementById('watki-list');
    if(!target) return;
    const c = getCurrentCase();
    if(!c){ target.innerHTML = '<div class="crm-empty">Wybierz sprawę.</div>'; return; }
    await loadPismoTypy();
    target.innerHTML = '<div style="padding:30px;text-align:center;color:var(--text-4)">Ładuję wątki...</div>';
    const data = await loadWatki(c.id);
    if(!data){
      target.innerHTML = '<div class="crm-empty">Nie udało się załadować wątków.</div>';
      return;
    }
    renderWatkiPanel(target, data);
  };

  function renderWatkiPanel(target, data){
    const c = getCurrentCase();
    const watki = (data.watki || []).filter(w => w.id !== '_unassigned');
    const unassigned = (data.watki || []).find(w => w.id === '_unassigned');

    let html = `
      <div class="row" style="gap:8px;margin-bottom:14px;flex-wrap:wrap;align-items:center">
        <button class="btn gold sm" onclick="watkiNew()">+ Nowy wątek</button>
        <button class="btn ghost sm" onclick="watkiAutoSuggest()">Auto-zaproponuj wątki</button>
        <span style="margin-left:auto;color:var(--text-3);font:400 var(--dn-fs-sm) system-ui">${data.liczba_watkow || 0} wątków</span>
      </div>`;

    if(!watki.length && (!unassigned || !unassigned.elementy.length)){
      html += `<div class="crm-empty">
        Brak wątków. Wątek to logiczna sekwencja pism (np. <em>pozew → odpowiedź → replika</em>).<br><br>
        Kliknij <strong>+ Nowy wątek</strong> aby utworzyć ręcznie, lub <strong>Auto-zaproponuj</strong>
        aby aplikacja zaproponowała wątki na podstawie nazw pism w sprawie.
      </div>`;
    } else {
      // Drzewa wątków
      html += watki.map(w => renderWatekTree(w, c.id)).join('');
      // Sieroty (pisma bez wątku)
      if(unassigned && unassigned.elementy && unassigned.elementy.length){
        html += renderUnassigned(unassigned, c.id);
      }
    }

    target.innerHTML = html;
  }

  function renderWatekTree(w, caseId){
    const dni = w.ostatnia_data ? Math.ceil((new Date() - window.__locD(w.ostatnia_data))/86400000) : null;
    const stCol = w.status==='zakonczony' ? 'var(--text-3)' : w.status==='zawieszony' ? 'var(--amber)' : 'var(--green)';
    const stLab = w.status || 'aktywny';

    // Buduj drzewo: znajdź korzenie (bez odpowiedz_na), potem dzieci rekurencyjnie
    const elems = w.elementy || [];
    const byId = {};
    elems.forEach(e => { byId[e.id] = Object.assign({}, e, {children: []}); });
    const roots = [];
    elems.forEach(e => {
      const parentId = e.odpowiedz_na;
      if(parentId && byId[parentId]){
        byId[parentId].children.push(byId[e.id]);
      } else {
        roots.push(byId[e.id]);
      }
    });

    function renderNode(node, depth){
      const indent = depth * 28;
      const col = typColor(node.typ);
      const ic = typIcon(node.typ);
      const lab = typLabel(node.typ);
      const tytul = esc(node.tytul || node.nazwa || '—');
      const data = node.data ? esc(node.data) : '—';
      const src = node.src === 'dokumenty' ? 'z akt' : 'robocze';
      const childMarker = node.children.length ? ' <span style="color:var(--gold-dark);font-size:var(--dn-fs-xs)">▾</span>' : '';
      let line = `
        <div class="watek-node" style="margin-left:${indent}px;display:flex;align-items:flex-start;gap:10px;padding:10px 12px;border-left:3px solid ${col};background:var(--card);border-radius:0 var(--dn-r-xs) var(--dn-r-xs) 0;margin-bottom:4px;border-top:1px solid var(--border-subtle);border-right:1px solid var(--border-subtle);border-bottom:1px solid var(--border-subtle)">
          <span style="display:inline-flex;align-items:center;flex-shrink:0;color:${col}">${ic}</span>
          <div style="flex:1;min-width:0">
            <div style="font:500 var(--dn-fs-base)/1.3 system-ui;color:var(--text)">${tytul}${childMarker}</div>
            <div style="font:400 var(--dn-fs-xs)/1.4 system-ui;color:var(--text-3);margin-top:2px">
              <span style="color:${col};font-weight:600">${esc(lab)}</span>
              · ${data}
              · ${src}
              ${node.wersja ? '· wersja '+esc(node.wersja) : ''}
              ${node.status ? '· '+esc(node.status) : ''}
            </div>
          </div>
          <button class="btn ghost sm" onclick="watkiEditElement('${jsA(node.src)}','${jsA(node.id)}')" title="Edytuj typ/parent" style="padding:4px 8px;font-size:var(--dn-fs-xs)">✎</button>
        </div>`;
      // Dzieci
      const sortedChildren = node.children.sort((a,b)=>(a.data||'9999').localeCompare(b.data||'9999'));
      line += sortedChildren.map(ch => renderNode(ch, depth+1)).join('');
      return line;
    }

    const tree = roots.sort((a,b)=>(a.data||'9999').localeCompare(b.data||'9999'))
                      .map(r => renderNode(r, 0)).join('');

    return `<div class="crm-card watek-card" style="border-top:3px solid var(--gold)">
      <div class="crm-card-h">
        <div style="flex:1;min-width:0">
          <h3 style="font-size:var(--dn-fs-lg);display:flex;align-items:center;gap:10px;flex-wrap:wrap">
            <span>${esc(w.rodzaj || 'Wątek')}</span>
            <span style="font:500 var(--dn-fs-xs)/1 system-ui;padding:3px 8px;border-radius:var(--dn-r-xl);background:rgba(74,122,96,0.12);color:${stCol};text-transform:uppercase;letter-spacing:0.05em">● ${esc(stLab)}</span>
          </h3>
          <div style="font:400 var(--dn-fs-sm)/1.4 system-ui;color:var(--text-3);margin-top:4px">
            ${w.liczba_elementow || 0} elementów (${w.liczba_pism || 0} pism roboczych + ${w.liczba_dokumentow || 0} z akt)
            ${dni !== null ? '· ostatni ruch '+dni+' dni temu' : ''}
            ${w.opis ? '<br>'+esc(w.opis) : ''}
          </div>
        </div>
        <div class="row" style="gap:6px">
          <button class="btn ghost sm" onclick="watkiEdit('${jsA(w.id)}')" title="Edytuj wątek">✎</button>
          <button class="nc-del" onclick="watkiDelete('${jsA(w.id)}')" title="Usuń wątek (elementy pozostają)">×</button>
        </div>
      </div>
      ${tree || '<div class="crm-empty" style="padding:20px">Brak elementów w wątku. Przypisz pisma z innej zakładki lub dodaj nowe pismo.</div>'}
      <div style="margin-top:10px">
        <button class="btn ghost sm" onclick="watkiAddElement('${jsA(w.id)}')" style="font-size:var(--dn-fs-xs)">+ Przypisz pismo / dokument do wątku</button>
      </div>
    </div>`;
  }

  function renderUnassigned(u, caseId){
    return `<div class="crm-card" style="border-left:3px solid var(--text-4);background:var(--surface)">
      <div class="crm-card-h">
        <h3 style="font-size:var(--dn-fs-base)">Pisma bez wątku (${u.liczba_elementow})</h3>
        <span style="font:400 var(--dn-fs-xs) system-ui;color:var(--text-3)">Przypisz do wątku przez ✎ edytuj</span>
      </div>
      ${u.elementy.map(e => {
        const col = typColor(e.typ);
        const ic = typIcon(e.typ);
        return `<div style="display:flex;align-items:center;gap:10px;padding:8px 10px;border-bottom:1px solid var(--border-subtle)">
          <span style="display:inline-flex;align-items:center;flex-shrink:0;color:${col}">${ic}</span>
          <div style="flex:1;min-width:0">
            <div style="font:500 var(--dn-fs-base) system-ui">${esc(e.tytul || e.nazwa || '—')}</div>
            <div style="font:400 var(--dn-fs-xs) system-ui;color:var(--text-3)">${esc(typLabel(e.typ))} · ${esc(e.data||'—')}</div>
          </div>
          <button class="btn ghost sm" onclick="watkiEditElement('${jsA(e.src)}','${jsA(e.id)}')">Przypisz</button>
        </div>`;
      }).join('')}
    </div>`;
  }

  // ═════════════════════════════════════════════════════════════
  //  Modal: Nowy wątek
  // ═════════════════════════════════════════════════════════════
  window.watkiNew = async function(){
    const c = getCurrentCase();
    if(!c){ toast('Wybierz sprawę','warn'); return; }
    await loadPismoTypy();
    openWatekModal({
      title: '+ Nowy wątek pism',
      mode: 'create',
      entry: { id:'', rodzaj:'', opis:'', status:'aktywny' },
    });
  };

  window.watkiEdit = async function(watekId){
    const c = getCurrentCase(); const vc = getCurrentVaultCase();
    if(!c || !vc) return;
    const w = (vc.watki || []).find(x => x.id === watekId);
    if(!w){ toast('Wątek nie znaleziony','warn'); return; }
    openWatekModal({
      title: 'Edycja wątku',
      mode: 'edit',
      entry: w,
    });
  };

  function openWatekModal({title, mode, entry}){
    let m = document.getElementById('watek-modal');
    if(!m){
      m = document.createElement('div');
      m.id = 'watek-modal';
      m.style.cssText = 'position:fixed;inset:0;background:rgba(0,0,0,0.45);z-index:calc(var(--dn-warstwa-okno) + 9);display:flex;align-items:center;justify-content:center;padding:20px';
      document.body.appendChild(m);
    }
    m.innerHTML = `
      <div class="crm-modal-card" style="max-width:520px">
        <div class="crm-modal-h">
          <h3>${esc(title)}</h3>
          <button class="crm-modal-x" onclick="document.getElementById('watek-modal').remove()">✕</button>
        </div>
        <div class="crm-modal-body">
          <div style="margin-bottom:14px;padding:10px 14px;background:var(--gold-ghost);border-radius:var(--dn-r-xs);font:400 var(--dn-fs-sm)/1.5 system-ui">
            Wątek to logiczna sekwencja pism, np. <em>pozew → odpowiedź na pozew → replika</em>
            lub <em>apelacja → odpowiedź → wyrok II inst.</em>
            Po utworzeniu wątku możesz przypisywać do niego pisma robocze i dokumenty z akt.
          </div>
          <label class="crm-field"><span>Rodzaj wątku</span>
            <input id="watek-rodzaj" type="text" value="${esc(entry.rodzaj||'')}" placeholder="np. „Pozew główny", „Apelacja w sprawie I C 1868/25", „Wniosek o zabezpieczenie"">
          </label>
          <label class="crm-field"><span>Status</span>
            <select id="watek-status">
              <option value="aktywny" ${entry.status==='aktywny'?'selected':''}>aktywny</option>
              <option value="zakonczony" ${entry.status==='zakonczony'?'selected':''}>zakończony</option>
              <option value="zawieszony" ${entry.status==='zawieszony'?'selected':''}>zawieszony</option>
            </select>
          </label>
          <label class="crm-field"><span>Opis / kontekst (opcjonalnie)</span>
            <textarea id="watek-opis" rows="3" placeholder="np. Pozew o zapłatę 250.000 zł vs PGNiG, etap I instancji">${esc(entry.opis||'')}</textarea>
          </label>
        </div>
        <div class="crm-modal-foot">
          <button class="btn ghost" onclick="document.getElementById('watek-modal').remove()">Anuluj</button>
          <button class="btn gold" id="watek-save-btn">${mode==='create'?'Utwórz wątek':'Zapisz'}</button>
        </div>
      </div>`;

    document.getElementById('watek-save-btn').onclick = async ()=>{
      const c = getCurrentCase();
      const rodzaj = document.getElementById('watek-rodzaj').value.trim();
      const status = document.getElementById('watek-status').value;
      const opis = document.getElementById('watek-opis').value.trim();
      if(!rodzaj){ toast('Podaj rodzaj wątku','warn'); return; }

      if(mode === 'create'){
        const r = await apiAppend(c.id, 'watki', {
          rodzaj, status, opis, _created_at: nowISO(),
        });
        if(r){
          toast('Wątek utworzony','ok');
          document.getElementById('watek-modal').remove();
          await reloadVault();
          crmRenderWatki();
        }
      } else {
        // Edycja — patch całej tablicy
        const vc = getCurrentVaultCase();
        const arr = (vc.watki || []).map(w => w.id === entry.id ? Object.assign({}, w, {rodzaj, status, opis}) : w);
        const r = await apiMerge(c.id, {watki: arr});
        if(r){
          toast('Zapisano','ok');
          document.getElementById('watek-modal').remove();
          await reloadVault();
          crmRenderWatki();
        }
      }
    };
  }

  window.watkiDelete = async function(watekId){
    if(!confirm('Usunąć wątek? Elementy (pisma, dokumenty) pozostaną w sprawie ale stracą przypisanie.')) return;
    const c = getCurrentCase(); const vc = getCurrentVaultCase();
    if(!c || !vc) return;
    // Usuń wątek + odepnij elementy
    const arr = (vc.watki || []).filter(w => w.id !== watekId);
    const pisma = (vc.pisma || []).map(p => p.watek_id === watekId ? Object.assign({}, p, {watek_id: ''}) : p);
    const dokumenty = (vc.dokumenty || []).map(d => d.watek_id === watekId ? Object.assign({}, d, {watek_id: ''}) : d);
    const r = await apiMerge(c.id, {watki: arr, pisma, dokumenty});
    if(r){ toast('Wątek usunięty','ok'); await reloadVault(); crmRenderWatki(); }
  };

  // ═════════════════════════════════════════════════════════════
  //  Modal: Edycja typu / parent'a elementu (pismo lub dokument)
  // ═════════════════════════════════════════════════════════════
  window.watkiEditElement = async function(src, elementId){
    const c = getCurrentCase(); const vc = getCurrentVaultCase();
    if(!c || !vc) return;
    await loadPismoTypy();

    const arr = src === 'pisma' ? (vc.pisma || []) : (vc.dokumenty || []);
    const elem = arr.find(x => x.id === elementId);
    if(!elem){ toast('Element nie znaleziony','warn'); return; }

    const watki = vc.watki || [];
    const allPisma = (vc.pisma||[]).concat(vc.dokumenty||[]).filter(x => x.id !== elementId);

    let m = document.getElementById('watek-elem-modal');
    if(!m){
      m = document.createElement('div');
      m.id = 'watek-elem-modal';
      m.style.cssText = 'position:fixed;inset:0;background:rgba(0,0,0,0.45);z-index:calc(var(--dn-warstwa-okno) + 9);display:flex;align-items:center;justify-content:center;padding:20px';
      document.body.appendChild(m);
    }
    const tytul = elem.tytul || elem.nazwa || elem.id;
    const auto_typ = (PISMO_TYPY_CACHE.find(t => (t.lab||'').toLowerCase()===(elem.pismo_typ||'').toLowerCase()) ? null : 'auto');

    m.innerHTML = `
      <div class="crm-modal-card" style="max-width:560px">
        <div class="crm-modal-h">
          <h3>Przypisz do wątku / typ pisma</h3>
          <button class="crm-modal-x" onclick="document.getElementById('watek-elem-modal').remove()">✕</button>
        </div>
        <div class="crm-modal-body">
          <div style="margin-bottom:14px;padding:10px 14px;background:var(--gold-ghost);border-radius:var(--dn-r-xs);font:400 var(--dn-fs-sm)/1.5 system-ui">
            <strong>Element:</strong> ${esc(tytul)}<br>
            <strong>Źródło:</strong> ${src === 'pisma' ? 'pisma robocze' : 'dokumenty / akta'}
          </div>
          <label class="crm-field"><span>Wątek</span>
            <select id="elem-watek">
              <option value="">— bez wątku —</option>
              ${watki.map(w => `<option value="${esc(w.id)}" ${elem.watek_id===w.id?'selected':''}>${esc(w.rodzaj || w.id)}</option>`).join('')}
            </select>
          </label>
          <label class="crm-field"><span>Typ pisma</span>
            <select id="elem-typ">
              ${PISMO_TYPY_CACHE.map(t => `<option value="${esc(t.k)}" ${elem.pismo_typ===t.k?'selected':''}>${esc(t.lab)} (${esc(t.role)})</option>`).join('')}
            </select>
          </label>
          <label class="crm-field"><span>Odpowiedź na (parent w wątku, opcjonalnie)</span>
            <select id="elem-parent">
              <option value="">— samodzielne / inicjujące —</option>
              ${allPisma.map(p => {
                const lab = (p.tytul || p.nazwa || p.id) + ' [' + (p.data||p.data_modyfikacji||'—') + ']';
                return `<option value="${esc(p.id)}" ${elem.odpowiedz_na===p.id?'selected':''}>${esc(lab)}</option>`;
              }).join('')}
            </select>
          </label>
        </div>
        <div class="crm-modal-foot">
          <button class="btn ghost" onclick="document.getElementById('watek-elem-modal').remove()">Anuluj</button>
          <button class="btn gold" id="elem-save-btn">Zapisz</button>
        </div>
      </div>`;

    document.getElementById('elem-save-btn').onclick = async ()=>{
      const watek_id = document.getElementById('elem-watek').value;
      const pismo_typ = document.getElementById('elem-typ').value;
      const odpowiedz_na = document.getElementById('elem-parent').value;

      // Aktualizuj odpowiednią tablicę (pisma lub dokumenty)
      const newArr = arr.map(x => x.id === elementId
        ? Object.assign({}, x, {watek_id, pismo_typ, odpowiedz_na})
        : x);

      const patch = {};
      patch[src] = newArr;
      const r = await apiMerge(c.id, patch);
      if(r){
        toast('Przypisano','ok');
        document.getElementById('watek-elem-modal').remove();
        await reloadVault();
        crmRenderWatki();
      }
    };
  };

  // ═════════════════════════════════════════════════════════════
  //  Modal: Dodaj pismo/dokument do wątku
  // ═════════════════════════════════════════════════════════════
  window.watkiAddElement = async function(watekId){
    const c = getCurrentCase(); const vc = getCurrentVaultCase();
    if(!c || !vc) return;
    await loadPismoTypy();
    // Pokaż wszystkie pisma + dokumenty bez wątku
    const allItems = [];
    (vc.pisma || []).forEach(p => {
      if(p.watek_id !== watekId){
        allItems.push({src:'pisma', id:p.id, label:(p.tytul||p.id), data:p.data||'', typ:p.pismo_typ||''});
      }
    });
    (vc.dokumenty || []).forEach(d => {
      if(d.watek_id !== watekId){
        allItems.push({src:'dokumenty', id:d.id, label:(d.nazwa||d.id), data:d.data_modyfikacji||'', typ:d.pismo_typ||''});
      }
    });
    if(!allItems.length){ toast('Brak pism/dokumentów do dodania','warn'); return; }

    let m = document.getElementById('watek-add-modal');
    if(!m){
      m = document.createElement('div');
      m.id = 'watek-add-modal';
      m.style.cssText = 'position:fixed;inset:0;background:rgba(0,0,0,0.45);z-index:calc(var(--dn-warstwa-okno) + 9);display:flex;align-items:center;justify-content:center;padding:20px';
      document.body.appendChild(m);
    }
    const sorted = allItems.sort((a,b) => (b.data||'').localeCompare(a.data||''));
    m.innerHTML = `
      <div class="crm-modal-card" style="max-width:640px;max-height:80vh;display:flex;flex-direction:column">
        <div class="crm-modal-h">
          <h3>Przypisz do wątku</h3>
          <button class="crm-modal-x" onclick="document.getElementById('watek-add-modal').remove()">✕</button>
        </div>
        <div class="crm-modal-body" style="flex:1;overflow:auto">
          <div style="margin-bottom:14px;font:400 var(--dn-fs-sm) system-ui;color:var(--text-3)">Zaznacz elementy do przypisania:</div>
          ${sorted.map((it, i) => `<label style="display:flex;align-items:center;gap:10px;padding:8px 12px;border-bottom:1px solid var(--border-subtle);cursor:pointer">
            <input type="checkbox" class="wa-chk" data-src="${esc(it.src)}" data-id="${esc(it.id)}">
            <div style="flex:1;min-width:0">
              <div style="font:500 var(--dn-fs-base) system-ui;color:var(--text)">${esc(it.label)}</div>
              <div style="font:400 var(--dn-fs-xs) system-ui;color:var(--text-3)">${it.src==='pisma'?'robocze':'z akt'} · ${esc(it.data||'—')} · ${esc(typLabel(it.typ))}</div>
            </div>
          </label>`).join('')}
        </div>
        <div class="crm-modal-foot">
          <button class="btn ghost" onclick="document.getElementById('watek-add-modal').remove()">Anuluj</button>
          <button class="btn gold" id="wa-save-btn">Przypisz zaznaczone</button>
        </div>
      </div>`;

    document.getElementById('wa-save-btn').onclick = async ()=>{
      const selected = Array.from(m.querySelectorAll('.wa-chk:checked')).map(ch => ({src: ch.dataset.src, id: ch.dataset.id}));
      if(!selected.length){ toast('Nic nie zaznaczono','warn'); return; }
      // Patchuj pisma i dokumenty oddzielnie
      const newPisma = (vc.pisma || []).map(p => {
        const sel = selected.find(s => s.src==='pisma' && s.id===p.id);
        return sel ? Object.assign({}, p, {watek_id: watekId, pismo_typ: p.pismo_typ || ''}) : p;
      });
      const newDoks = (vc.dokumenty || []).map(d => {
        const sel = selected.find(s => s.src==='dokumenty' && s.id===d.id);
        return sel ? Object.assign({}, d, {watek_id: watekId, pismo_typ: d.pismo_typ || ''}) : d;
      });
      const r = await apiMerge(c.id, {pisma: newPisma, dokumenty: newDoks});
      if(r){
        toast(`Przypisano ${selected.length} elementów`,'ok');
        document.getElementById('watek-add-modal').remove();
        await reloadVault();
        crmRenderWatki();
      }
    };
  };

  // ═════════════════════════════════════════════════════════════
  //  Auto-zaproponuj wątki na podstawie typów pism
  // ═════════════════════════════════════════════════════════════
  window.watkiAutoSuggest = async function(){
    const c = getCurrentCase(); const vc = getCurrentVaultCase();
    if(!c || !vc){ toast('Wybierz sprawę','warn'); return; }
    if(!confirm('Aplikacja przejrzy nazwy pism i dokumentów i zaproponuje 1-3 wątki na podstawie wzorców (pozew/apelacja/wniosek). Kontynuować?')) return;

    await loadPismoTypy();
    const allItems = [];
    (vc.pisma || []).forEach(p => allItems.push({src:'pisma', obj:p, label:(p.tytul||'')+' '+(p.tresc_md||'').slice(0,200)}));
    (vc.dokumenty || []).forEach(d => allItems.push({src:'dokumenty', obj:d, label:d.nazwa||''}));

    // Pogrupuj wg "głównego" typu
    const GROUP_MAP = {
      'pozew':'pozew', 'odpowiedz_na_pozew':'pozew', 'replika':'pozew', 'duplika':'pozew',
      'apelacja':'apelacja', 'odpowiedz_na_apelacje':'apelacja',
      'zazalenie':'zazalenie', 'odpowiedz_na_zazalenie':'zazalenie',
      'wniosek':'wniosek', 'postanowienie':'wniosek',
      'akt_oskarzenia':'kk', 'sprzeciw':'kk', 'wyrok':'kk',
      'skarga_wsa':'sa', 'skarga_kasacyjna':'sn',
    };
    const GROUP_LAB = {
      'pozew':'Pozew główny', 'apelacja':'Apelacja', 'zazalenie':'Zażalenie',
      'wniosek':'Wnioski incydentalne', 'kk':'Postępowanie karne',
      'sa':'Postępowanie sądowo-administracyjne', 'sn':'Skarga kasacyjna',
    };

    const groups = {};
    for(const it of allItems){
      // Wykryj typ na podstawie nazwy (klient strony)
      const name = (it.label||'').toLowerCase();
      let detectedTyp = 'inne';
      const order = ['odpowiedz_na_pozew','odpowiedz_na_apelacje','odpowiedz_na_zazalenie','skarga_kasacyjna','akt_oskarzenia','apelacja','zazalenie','sprzeciw','skarga_wsa','pozew','wniosek','replika','duplika','postanowienie','wyrok'];
      for(const t of order){
        const typObj = PISMO_TYPY_CACHE.find(x=>x.k===t);
        // Skróty: szukaj słów kluczowych w nazwie
        const kw = {
          'pozew':['pozew'],'odpowiedz_na_pozew':['odpowiedz na pozew','odpowiedź na pozew'],
          'replika':['replika'],'duplika':['duplika'],'apelacja':['apelacja','apelacyjn'],
          'odpowiedz_na_apelacje':['odpowiedz na apelac','odpowiedź na apelac'],
          'zazalenie':['zazalenie','zażalenie'],
          'odpowiedz_na_zazalenie':['odpowiedz na zazal','odpowiedź na zażal'],
          'wniosek':['wniosek'],'postanowienie':['postanowien'],'wyrok':['wyrok','nakaz'],
          'sprzeciw':['sprzeciw'],'akt_oskarzenia':['akt oskarż','akt oskarz'],
          'skarga_kasacyjna':['skarga kasacyjna','kasacja'],
          'skarga_wsa':['skarga'],
        }[t] || [];
        if(kw.some(k => name.indexOf(k) >= 0)){ detectedTyp = t; break; }
      }
      const grp = GROUP_MAP[detectedTyp];
      if(!grp) continue;
      if(!groups[grp]) groups[grp] = {rodzaj: GROUP_LAB[grp], elementy:[], pisma:[], dokumenty:[]};
      groups[grp].elementy.push({src: it.src, id: it.obj.id, typ: detectedTyp});
    }

    const propozycje = Object.values(groups).filter(g => g.elementy.length >= 1);
    if(!propozycje.length){
      toast('Nie znaleziono pism, które można zgrupować w wątki','warn');
      return;
    }

    // Pokaż propozycję
    let preview = propozycje.map(g => `${g.rodzaj}: ${g.elementy.length} elementów (${g.elementy.map(e=>e.typ).join(', ')})`).join('\n');
    if(!confirm('Proponuję utworzyć ' + propozycje.length + ' wątków:\n\n' + preview + '\n\nKontynuować?')) return;

    // Utwórz wątki sekwencyjnie + przypisz elementy
    for(const grp of propozycje){
      const watek = await apiAppend(c.id, 'watki', {
        rodzaj: grp.rodzaj, status:'aktywny', opis:'Auto-wygenerowany ('+nowISO().slice(0,10)+')',
        _created_at: nowISO(),
      });
      if(!watek) continue;
      const watekId = watek.entry_id;
      // Przeładuj vault żeby mieć aktualny stan
      await reloadVault();
      const vc2 = getCurrentVaultCase();
      const newPisma = (vc2.pisma || []).map(p => {
        const el = grp.elementy.find(e => e.src==='pisma' && e.id===p.id);
        return el ? Object.assign({}, p, {watek_id: watekId, pismo_typ: el.typ}) : p;
      });
      const newDoks = (vc2.dokumenty || []).map(d => {
        const el = grp.elementy.find(e => e.src==='dokumenty' && e.id===d.id);
        return el ? Object.assign({}, d, {watek_id: watekId, pismo_typ: el.typ}) : d;
      });
      await apiMerge(c.id, {pisma: newPisma, dokumenty: newDoks});
    }

    toast('Utworzono '+propozycje.length+' wątków · pisma przypisane','ok');
    await reloadVault();
    crmRenderWatki();
  };

  // ═════════════════════════════════════════════════════════════
  //  Style CSS dla wątków
  // ═════════════════════════════════════════════════════════════
  function injectStyles(){
    if(document.getElementById('watki-styles')) return;
    const s = document.createElement('style');
    s.id = 'watki-styles';
    s.textContent = `
      .watek-card{transition:box-shadow 0.18s}
      .watek-card:hover{box-shadow:var(--sh-2)}
      .watek-node{transition:background 0.15s}
      .watek-node:hover{background:var(--gold-ghost) !important}
    `;
    document.head.appendChild(s);
  }

  // ═════════════════════════════════════════════════════════════
  //  Hook do routera — rendering przy przejściu na zakładkę 'watki'
  // ═════════════════════════════════════════════════════════════
  function hookRouter(){
    if(typeof window.goTab === 'function' && !window.goTab.__watkiHooked){
      const _g = window.goTab;
      window.goTab = function(t){
        const r = _g.apply(this, arguments);
        try { if(t==='watki') crmRenderWatki(); } catch(e){ window.__danacoUsterka && window.__danacoUsterka(e, 'hub-watki.js:696'); }
        return r;
      };
      window.goTab.__watkiHooked = true;
    }
    if(typeof window.switchCaseTab === 'function' && !window.switchCaseTab.__watkiHooked){
      const _s = window.switchCaseTab;
      window.switchCaseTab = function(tabId){
        const r = _s.apply(this, arguments);
        try {
          // KRYTYCZNE — TWARDE wymuszenie pełnego widoku sprawy dla NOWYCH zakładek
          // (watki, dziennik, todo-sprawy, pisma-sprawy, sesje-claude).
          // Stare sekcje (mapa, karta, strategia, etc.) działają OK przez sam HTML.
          const NEW_TABS = ['watki','dziennik','todo-sprawy','pisma-sprawy','sesje-claude'];
          if(NEW_TABS.indexOf(tabId) >= 0){
            try {
              // Wymuszamy że jesteśmy w widoku sprawy
              if(typeof window.CURRENT_CASE === 'undefined'){
                // CURRENT_CASE może być w HTML script-scope, nie window
              }
              // Wywołaj globalne renderCaseViewHeader i renderCaseViewTabs
              // (oba w HTML, dostępne jako window.* dzięki function declaration)
              if(typeof window.renderCaseViewHeader === 'function'){
                try { window.renderCaseViewHeader(); } catch(e){ console.warn('[watki] renderHeader', e); }
              }
              if(typeof window.renderCaseViewTabs === 'function'){
                try { window.renderCaseViewTabs(tabId); } catch(e){ console.warn('[watki] renderTabs', e); }
              }
            } catch(e){ console.warn('[watki] force render', e); }
          }
          if(typeof window.__ensureCaseViewVisible === 'function'){
            window.__ensureCaseViewVisible(tabId);
          }
          if(tabId==='watki') crmRenderWatki();
        } catch(e){ console.warn('[watki] switchCaseTab hook', e); }
        return r;
      };
      window.switchCaseTab.__watkiHooked = true;
    }
  }

  function boot(){
    injectStyles();
    // Załaduj typy pism z serwera w tle
    loadPismoTypy();
    // Hook routera z retry (czekamy na hub-nav.js)
    let n = 0;
    const t = setInterval(()=>{
      n++;
      hookRouter();
      if(n > 20){ clearInterval(t); }
    }, 300);
    console.debug('[DANACO watki] gotowy · auto-detect + drzewo wątków');
  }

  if(document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();

  window.__watki = { loadWatki, watkiAutoSuggest, loadPismoTypy };
})();
