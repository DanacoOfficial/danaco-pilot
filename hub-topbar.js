/* ═════════════════════════════════════════════════════════════
   DANACO HUB — Top Bar (wyszukiwarka, powiadomienia, status, nowa sprawa)
   ─────────────────────────────────────────────────────────────
   Funkcje:
   - Live search po sygnatura/klient/sąd/organ/strona przeciwna/etap/reżim
   - Filtry kluczowe: "sygn:" "klient:" "sad:" "rezim:" "strona:" "etap:"
   - Pokazuje też wyniki z wpisów sprawy: zarzuty, dokumenty (top 3 trafień)
   - Wskaźnik statusu serwera (polling /api/health co 30s)
   - Panel powiadomień: pilne TODO, terminy <7 dni, konflikty terminów
   - Modal "+ Nowa sprawa": tworzy folder + dopisuje do vault
   - Aktualizacja daty (dziś + dzień tygodnia)
   - Skrót Ctrl+N = nowa sprawa
   ═════════════════════════════════════════════════════════════ */
(function(){
  'use strict';

  const API = window.__DANACO_API_BASE__ || location.origin;
  const LIVE = window.__DANACO_API_MODE__;

  // ───────────────────────────────────────────────────────────
  //  Helpery
  // ───────────────────────────────────────────────────────────
  function esc(s){ return String(s==null?'':s).replace(/[&<>"]/g, c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c])); }
  function toast(msg, kind){
    if(typeof window.toast === 'function'){ window.toast(msg, kind||'ok'); return; }
    console.log('[topbar]', kind||'info', msg);
  }
  function isoToday(){ return new Date().toISOString().slice(0,10); }

  function getCases(){
    if(window.__VAULT_BY_FOLDER) return Object.values(window.__VAULT_BY_FOLDER);
    if(typeof CASES !== 'undefined' && Array.isArray(CASES)) return CASES;
    return [];
  }

  // ───────────────────────────────────────────────────────────
  //  Data + dzień tygodnia (lewa strona)
  // ───────────────────────────────────────────────────────────
  const DNI_TYG = ['niedziela','poniedziałek','wtorek','środa','czwartek','piątek','sobota'];
  const MIES = ['stycznia','lutego','marca','kwietnia','maja','czerwca','lipca','sierpnia','września','października','listopada','grudnia'];
  function updateDate(){
    const el = document.getElementById('topbar-date');
    if(!el) return;
    const d = new Date();
    el.textContent = DNI_TYG[d.getDay()] + ', ' + d.getDate() + ' ' + MIES[d.getMonth()] + ' ' + d.getFullYear();
  }

  // ───────────────────────────────────────────────────────────
  //  Status serwera (polling /api/health)
  // ───────────────────────────────────────────────────────────
  let SERVER_OK = false;
  async function checkServer(){
    const dot = document.getElementById('ss-dot');
    const txt = document.getElementById('ss-text');
    if(!dot || !txt) return;
    if(!LIVE){
      dot.className = 'ss-dot err';
      txt.textContent = 'demo';
      SERVER_OK = false;
      return;
    }
    try {
      const r = await fetch(API + '/api/health', {cache:'no-store'});
      if(r.ok){
        const data = await r.json();
        dot.className = 'ss-dot ok';
        txt.textContent = 'online';
        SERVER_OK = true;
        const _ss=document.getElementById('server-status'); if(_ss) _ss.title = 'Serwer aktywny · vault: ' + (data.vault_exists?'OK':'BRAK') + ' · sprawy: ' + (data.sprawy_exists?'OK':'BRAK');
      } else {
        dot.className = 'ss-dot err';
        txt.textContent = 'błąd';
        SERVER_OK = false;
      }
    } catch(e){
      dot.className = 'ss-dot err';
      txt.textContent = 'offline';
      SERVER_OK = false;
    }
  }

  // ───────────────────────────────────────────────────────────
  //  Status silnika danaco-core-crs (plugin runtime)
  // ───────────────────────────────────────────────────────────
  window.ENGINE_STATUS = null;
  async function checkEngine(){
    const dot = document.getElementById('engine-dot');
    const txt = document.getElementById('engine-text');
    const wrap = document.getElementById('engine-status');
    if(!dot || !txt) return;
    if(!LIVE){
      dot.style.background = '#94a3b8';
      txt.textContent = 'demo';
      return;
    }
    try {
      const r = await fetch(API + '/api/engine/status', {cache:'no-store'});
      if(!r.ok){
        dot.style.background = '#94a3b8';
        txt.textContent = 'silnik?';
        window.ENGINE_STATUS = {available:false};
        return;
      }
      const data = await r.json();
      window.ENGINE_STATUS = data;
      if(data.available && data.import_test === 'ok'){
        dot.style.background = '#22c55e';
        txt.textContent = 'silnik v' + (data.engine_version || '?');
        if(wrap){
          wrap.title = 'Silnik Danaco Core CRS v' + data.engine_version
            + ' (CRS ' + data.crs_version + ')'
            + '\n' + data.modules_count + ' modułów'
            + '\n' + data.engine_dir;
        }
      } else {
        dot.style.background = '#f97316';
        txt.textContent = 'silnik off';
        if(wrap) wrap.title = 'Silnik niedostępny — sprawdź plugin runtime';
      }
    } catch(e){
      dot.style.background = '#ef4444';
      txt.textContent = 'silnik X';
    }
  }

  // Klik w pill → modal ze szczegółami silnika
  document.addEventListener('DOMContentLoaded', () => {
    const wrap = document.getElementById('engine-status');
    if(wrap){
      wrap.addEventListener('click', () => {
        if(typeof window.openEngineModal === 'function'){
          window.openEngineModal();
        } else if(window.ENGINE_STATUS){
          alert('Silnik Danaco Core CRS\n\n' + JSON.stringify(window.ENGINE_STATUS, null, 2));
        }
      });
    }
  });

  // ───────────────────────────────────────────────────────────
  //  Globalna wyszukiwarka — z filtrami i auto-suggest
  // ───────────────────────────────────────────────────────────
  // Parsowanie filtrów typu "sygn:II K klient:Mita"
  function parseQuery(q){
    const filters = {};
    let free = q;
    const re = /(sygn|klient|sad|sąd|rezim|reżim|strona|etap|organ|rodzaj):"([^"]+)"|(sygn|klient|sad|sąd|rezim|reżim|strona|etap|organ|rodzaj):(\S+)/gi;
    free = free.replace(re, (match, k1, v1, k2, v2) => {
      const k = (k1 || k2).toLowerCase().replace('sąd','sad').replace('reżim','rezim');
      filters[k] = (v1 || v2).toLowerCase();
      return '';
    });
    return { filters, free: free.trim().toLowerCase() };
  }

  function matchCase(vc, q){
    const { filters, free } = q;
    function txt(v){ return String(v||'').toLowerCase(); }
    // Filtry punktowe — wszystkie muszą trafić
    if(filters.sygn && !txt(vc.sygnatura).includes(filters.sygn)) return null;
    if(filters.klient && !txt(vc.klient).includes(filters.klient)) return null;
    if(filters.sad && !txt(vc.sad).includes(filters.sad) && !txt(vc.organ).includes(filters.sad)) return null;
    if(filters.rezim && !txt(vc.rezim).includes(filters.rezim)) return null;
    if(filters.strona && !txt(vc.strona_przeciw).includes(filters.strona)) return null;
    if(filters.etap && !txt(vc.etap).includes(filters.etap)) return null;
    if(filters.organ && !txt(vc.organ).includes(filters.organ)) return null;
    if(filters.rodzaj && !txt(vc.rodzaj).includes(filters.rodzaj)) return null;
    // Free-text — szukamy wszędzie
    if(free){
      const hay = [vc.sygnatura, vc.klient, vc.sad, vc.organ, vc.strona_przeciw,
                   vc.rodzaj, vc.rezim, vc.etap, vc.rola, vc.folder].map(txt).join(' ');
      if(!hay.includes(free)){
        // Spróbuj jeszcze w zarzutach i dokumentach
        const docs = (vc.dokumenty||[]).map(d=>txt(d.nazwa)).join(' ');
        const zarzuty = (vc.zarzuty||[]).map(z=>txt(z.podstawa)+' '+txt(z.tresc)).join(' ');
        if(!docs.includes(free) && !zarzuty.includes(free)) return null;
      }
    }
    return vc;
  }

  function highlightMatch(text, query){
    if(!query || !text) return esc(text||'');
    const idx = text.toLowerCase().indexOf(query.toLowerCase());
    if(idx === -1) return esc(text);
    return esc(text.slice(0,idx)) + '<mark>' + esc(text.slice(idx,idx+query.length)) + '</mark>' + esc(text.slice(idx+query.length));
  }

  let searchActiveIdx = -1;
  let searchHits = [];
  let searchActiveFilter = 'all';  // 'all' | 'sygn' | 'klient' | 'sad' | 'rezim' | 'strona' | 'etap'

  // Definicje filtrów chip
  const SEARCH_FILTERS = [
    {k:'all',     lab:'Wszystko',         ph:'Szukaj wszędzie...'},
    {k:'sygn',    lab:'Sygnatura',        ph:'np. II K 1329 lub I C 1059/25...'},
    {k:'klient',  lab:'Strona',           ph:'np. Mita, Naharnowicz, Lisiecka...'},
    {k:'sad',     lab:'Sąd / Organ',      ph:'np. Cieszyn, Bielsko, Prokuratura...'},
    {k:'rezim',   lab:'Reżim',            ph:'np. KPC, KPK, KPA, PPSA...'},
    {k:'strona',  lab:'Strona przeciwna', ph:'np. ZUS, Link 4, Warta, Balcia...'},
    {k:'etap',    lab:'Etap',             ph:'np. apelacja, I instancja, postępowanie przygotowawcze...'},
  ];

  function setSearchFilter(k){
    searchActiveFilter = k;
    const inp = document.getElementById('global-search');
    const f = SEARCH_FILTERS.find(x=>x.k===k);
    if(inp){
      inp.placeholder = (f && f.ph) || 'Szukaj...';
      inp.focus();
    }
    // Re-render chipy
    document.querySelectorAll('.sf-chip').forEach(c=>{
      c.classList.toggle('active', c.dataset.k === k);
    });
    // Re-render wyniki z nowym filtrem
    renderSearchResults(inp ? inp.value : '');
  }
  window.__setSearchFilter = setSearchFilter;

  function renderSearchFilters(){
    const wrap = document.getElementById('search-results');
    // Chipy renderujemy raz przy pierwszym otwarciu wewnątrz dropdownu
    if(wrap && !wrap.querySelector('.search-filters')){
      const chipBar = document.createElement('div');
      chipBar.className = 'search-filters';
      chipBar.innerHTML = SEARCH_FILTERS.map(f =>
        `<button class="sf-chip${f.k===searchActiveFilter?' active':''}" data-k="${f.k}">${esc(f.lab)}</button>`
      ).join('');
      chipBar.querySelectorAll('.sf-chip').forEach(c=>{
        c.onclick = (ev)=>{ ev.stopPropagation(); setSearchFilter(c.dataset.k); };
      });
      wrap.insertBefore(chipBar, wrap.firstChild);
    }
  }

  function bindChipHandlers(scope){
    if(!scope) return;
    scope.querySelectorAll('.sf-chip').forEach(c=>{
      c.onclick = (ev)=>{ ev.stopPropagation(); setSearchFilter(c.dataset.k); };
    });
  }

  function applyActiveFilter(query){
    // Łączy active chip + parsed filters z query
    const q = parseQuery(query);
    if(searchActiveFilter && searchActiveFilter !== 'all'){
      // Jeśli user nie wpisał filtra w składni, dodaj go z chipa
      const free = q.free;
      if(free && !q.filters[searchActiveFilter]){
        q.filters[searchActiveFilter] = free;
        q.free = '';
      }
    }
    return q;
  }

  function renderSearchResults(query){
    const target = document.getElementById('search-results');
    if(!target) return;
    const q = applyActiveFilter(query);
    const all = getCases();

    // Najpierw chipy filtrów (zawsze widoczne na górze dropdownu)
    const chipBarHTML = '<div class="search-filters">' + SEARCH_FILTERS.map(f =>
      `<button class="sf-chip${f.k===searchActiveFilter?' active':''}" data-k="${f.k}">${esc(f.lab)}</button>`
    ).join('') + '</div>';

    if(!query.trim() && searchActiveFilter === 'all'){
      target.innerHTML = chipBarHTML +
        `<div class="sr-section-h">Wskazówki</div>
         <div class="sr-help">
           Wybierz filtr powyżej, albo wpisz fragment dowolnego pola.<br>
           Możesz też użyć składni: <code>sygn:II K</code>, <code>klient:Mita</code>, <code>sad:Cieszyn</code>, <code>rezim:KPC</code>.<br>
           <strong>Enter</strong> otwiera, <strong>↑↓</strong> wybiera, <strong>Esc</strong> zamyka.
         </div>`;
      target.classList.add('open');
      searchHits = [];
      bindChipHandlers(target);
      return;
    }

    const matched = all.map(vc => matchCase(vc, q)).filter(x=>x).slice(0, 30);
    searchHits = matched;
    searchActiveIdx = matched.length ? 0 : -1;

    if(!matched.length){
      const activeF = SEARCH_FILTERS.find(f=>f.k===searchActiveFilter);
      const filterInfo = (searchActiveFilter !== 'all' && activeF)
        ? `<div class="sr-help">Filtrujesz po: <strong>${esc(activeF.lab)}</strong>. Zmień filtr powyżej lub wyczyść tekst.</div>` : '';
      target.innerHTML = chipBarHTML + '<div class="sr-empty">Brak wyników dla zapytania.</div>' + filterInfo;
      target.classList.add('open');
      bindChipHandlers(target);
      return;
    }

    const free = q.free || (searchActiveFilter !== 'all' ? query.toLowerCase().trim() : query.toLowerCase());
    target.innerHTML = chipBarHTML + '<div class="sr-section-h">' + matched.length + ' wyników</div>' +
      matched.map((vc, i)=>{
        const sygn = vc.sygnatura && vc.sygnatura.indexOf('uzupe')<0 ? vc.sygnatura : '(brak sygnatury)';
        const id = vc.id || vc.folder;
        const sad = vc.sad || vc.organ || '—';
        const strona = vc.strona_przeciw || '—';
        const meta = [
          'Sprawa: ' + (vc.klient || '—'),
          vc.rodzaj || '—',
          vc.rezim || '—',
          vc.etap || '—'
        ].filter(x=>x && x!=='—').join(' · ');
        return `<button class="sr-item${i===searchActiveIdx?' active':''}" data-id="${esc(id)}" data-idx="${i}">
          <div class="sr-sygn">${highlightMatch(sygn, free)}</div>
          <div class="sr-meta">${highlightMatch(meta, free)}</div>
          <div class="sr-meta">${highlightMatch(sad, free)} · vs ${highlightMatch(strona, free)}</div>
        </button>`;
      }).join('') +
      '<div class="sr-help"><strong>Enter</strong> = otwórz · <strong>↑↓</strong> = nawigacja · Kliknij chip filtra, żeby zawęzić.</div>';

    target.classList.add('open');
    bindChipHandlers(target);

    // Click handlers
    target.querySelectorAll('.sr-item').forEach(btn=>{
      btn.onclick = ()=>{
        const id = btn.dataset.id;
        if(typeof openCase === 'function') openCase(id);
        else if(typeof setActiveCase === 'function') setActiveCase(id);
        closeSearch();
      };
    });
  }

  function closeSearch(){
    const target = document.getElementById('search-results');
    if(target){ target.classList.remove('open'); }
    const inp = document.getElementById('global-search');
    if(inp){ inp.value = ''; inp.blur(); }
    searchHits = []; searchActiveIdx = -1;
  }

  function focusSearch(){
    const inp = document.getElementById('global-search');
    if(inp){ inp.focus(); inp.select(); renderSearchResults(inp.value || ''); }
  }

  function setupSearch(){
    const inp = document.getElementById('global-search');
    if(!inp) return;
    inp.addEventListener('focus', ()=>renderSearchResults(inp.value || ''));
    inp.addEventListener('input', ()=>renderSearchResults(inp.value));
    inp.addEventListener('keydown', (ev)=>{
      if(ev.key === 'Escape'){ closeSearch(); }
      else if(ev.key === 'ArrowDown'){
        ev.preventDefault();
        if(searchHits.length){
          searchActiveIdx = (searchActiveIdx + 1) % searchHits.length;
          refreshActiveResult();
        }
      } else if(ev.key === 'ArrowUp'){
        ev.preventDefault();
        if(searchHits.length){
          searchActiveIdx = (searchActiveIdx - 1 + searchHits.length) % searchHits.length;
          refreshActiveResult();
        }
      } else if(ev.key === 'Enter'){
        ev.preventDefault();
        if(searchActiveIdx >= 0 && searchHits[searchActiveIdx]){
          const vc = searchHits[searchActiveIdx];
          if(typeof openCase === 'function') openCase(vc.id || vc.folder);
          else if(typeof setActiveCase === 'function') setActiveCase(vc.id || vc.folder);
          closeSearch();
        }
      }
    });
    // Klik poza wyszukiwarką = zamknij
    document.addEventListener('click', (ev)=>{
      if(!ev.target.closest('#search-wrapper')) closeSearch();
    });
  }

  function refreshActiveResult(){
    const target = document.getElementById('search-results');
    if(!target) return;
    target.querySelectorAll('.sr-item').forEach((btn, i)=>{
      btn.classList.toggle('active', i === searchActiveIdx);
    });
    // Scroll do aktywnego
    const active = target.querySelector('.sr-item.active');
    if(active) active.scrollIntoView({block:'nearest'});
  }

  // ───────────────────────────────────────────────────────────
  //  Powiadomienia
  // ───────────────────────────────────────────────────────────
  function computeNotifs(){
    const all = getCases();
    const today = new Date(); today.setHours(0,0,0,0);
    const in7 = new Date(today.getTime() + 7*86400000);

    const piln_termin = [];
    const otwart_todo = [];
    const events_by_day = {};

    for(const vc of all){
      const id = vc.id || vc.folder;
      const sygn = vc.sygnatura && vc.sygnatura.indexOf('uzupe')<0 ? vc.sygnatura : (vc.klient || vc.folder);
      // Terminy ≤ 7 dni
      for(const t of (vc.terminy || [])){
        if(!t.data) continue;
        const d = new Date(t.data);
        if(d >= today && d <= in7){
          const dni = Math.ceil((d - today)/86400000);
          piln_termin.push({ id, sygn, data: t.data, dni, opis: t.opis||t.rodzaj||'termin', rodzaj: t.rodzaj });
        }
        // Konflikty: rozprawy / posiedzenia tego samego dnia
        const r = (t.rodzaj || t.typ || '').toLowerCase();
        if(r === 'rozprawa' || r === 'posiedzenie'){
          (events_by_day[t.data] = events_by_day[t.data] || []).push({id, sygn, opis: t.opis||r});
        }
      }
      // Otwarte TODO z deadline ≤ 7 dni
      for(const td of (vc.todo || [])){
        if(td.zakonczone) continue;
        if(td.deadline){
          const d = new Date(td.deadline);
          if(d <= in7){
            const dni = Math.ceil((d - today)/86400000);
            otwart_todo.push({ id, sygn, tresc: td.tresc, deadline: td.deadline, dni, priorytet: td.priorytet });
          }
        } else if(td.priorytet === 'wysoki'){
          otwart_todo.push({ id, sygn, tresc: td.tresc, deadline: '—', dni: null, priorytet: 'wysoki' });
        }
      }
    }

    const konflikty = Object.entries(events_by_day).filter(([d,list])=>list.length>=2);
    piln_termin.sort((a,b)=>(a.data||'').localeCompare(b.data||''));
    otwart_todo.sort((a,b)=>{
      if((a.dni===null) !== (b.dni===null)) return a.dni===null?1:-1;
      return (a.dni||0) - (b.dni||0);
    });

    return { piln_termin, otwart_todo, konflikty };
  }

  function renderNotifs(){
    const notifs = computeNotifs();
    const total = notifs.piln_termin.length + notifs.otwart_todo.length + notifs.konflikty.length;
    const dot = document.getElementById('notif-dot');
    if(dot) dot.style.display = total > 0 ? 'block' : 'none';

    let panel = document.getElementById('notif-panel');
    if(!panel){
      panel = document.createElement('div');
      panel.id = 'notif-panel';
      panel.className = 'notif-panel';
      document.body.appendChild(panel);
    }

    const sec = (title, items, fmt) => {
      if(!items.length) return '';
      return '<div class="notif-section">' + esc(title) + ' (' + items.length + ')</div>' +
             items.slice(0, 6).map(fmt).join('');
    };

    panel.innerHTML = `
      <div class="notif-h">
        <h3 style="display:flex;align-items:center;gap:8px"><svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9"/><path d="M13.73 21a2 2 0 0 1-3.46 0"/></svg>Powiadomienia</h3>
        <button class="icon-btn" style="width:32px;height:32px" onclick="document.getElementById('notif-panel').classList.remove('open')">✕</button>
      </div>
      <div class="notif-body">
        ${total===0 ? '<div class="sr-empty">Brak pilnych spraw.<br>Sprawdź ponownie później.</div>' : ''}
        ${sec('Terminy ≤ 7 dni', notifs.piln_termin, t=>{
          const col = t.dni<=2 ? 'red' : 'amber';
          return `<button class="notif-item" data-id="${esc(t.id)}" style="display:block;width:100%;text-align:left;background:none;border:none;border-bottom:1px solid var(--border-subtle);cursor:pointer">
            <div class="ni-t">${esc(t.opis)}<span class="ni-tag ${col}">${t.dni===0?'dziś':t.dni===1?'jutro':t.dni+' dni'}</span></div>
            <div class="ni-m">${esc(t.sygn)} · ${esc(t.data)}</div>
          </button>`;
        })}
        ${sec('Konflikty terminów', notifs.konflikty, ([data, list])=>{
          return `<div class="notif-item" style="cursor:default">
            <div class="ni-t">${esc(data)}<span class="ni-tag red">${list.length} rozpraw</span></div>
            <div class="ni-m">${list.map(x=>esc(x.sygn)).join(' · ')}</div>
          </div>`;
        })}
        ${sec('✓ Pilne zadania ≤ 7 dni', notifs.otwart_todo, td=>{
          const col = td.dni!==null && td.dni<=2 ? 'red' : 'amber';
          return `<button class="notif-item" data-id="${esc(td.id)}" style="display:block;width:100%;text-align:left;background:none;border:none;border-bottom:1px solid var(--border-subtle);cursor:pointer">
            <div class="ni-t">${esc(td.tresc||'zadanie')}<span class="ni-tag ${col}">${td.dni===null?td.priorytet:td.dni+' dni'}</span></div>
            <div class="ni-m">${esc(td.sygn)} · deadline: ${esc(td.deadline)}</div>
          </button>`;
        })}
      </div>`;

    panel.querySelectorAll('button.notif-item[data-id]').forEach(btn=>{
      btn.onclick = ()=>{
        const id = btn.dataset.id;
        if(typeof openCase === 'function') openCase(id);
        panel.classList.remove('open');
      };
    });
  }

  function toggleNotifPanel(){
    let panel = document.getElementById('notif-panel');
    renderNotifs();
    panel = document.getElementById('notif-panel');
    if(!panel) return;
    panel.classList.toggle('open');
  }

  // Zamykaj panel po kliknięciu poza nim
  document.addEventListener('click', (ev)=>{
    const panel = document.getElementById('notif-panel');
    if(!panel || !panel.classList.contains('open')) return;
    if(ev.target.closest('#notif-panel') || ev.target.closest('#notif-btn')) return;
    panel.classList.remove('open');
  });

  // ───────────────────────────────────────────────────────────
  //  Modal: + Nowa sprawa
  // ───────────────────────────────────────────────────────────
  function openNewCaseModal(){
    let m = document.getElementById('new-case-modal');
    if(!m){
      m = document.createElement('div');
      m.id = 'new-case-modal';
      m.className = 'nc-overlay';
      document.body.appendChild(m);
    }
    m.innerHTML = `
      <div class="nc-card">
        <div class="nc-h">
          <h3>+ Nowa sprawa</h3>
          <button class="icon-btn" style="width:32px;height:32px" onclick="document.getElementById('new-case-modal').classList.remove('open')">✕</button>
        </div>
        <div class="nc-body">
          <div style="margin-bottom:14px;padding:10px 14px;background:var(--gold-ghost);border-radius:6px;font:400 12px/1.5 var(--ff)">
            Utworzymy folder w „Katalog spraw procesowych" i dodamy sprawę do vault.json. Zachowana konwencja nazewnictwa: <code>Strona - Sygnatura - Przeciwnik - Typ sprawy</code>.
          </div>
          <label class="nc-field"><span>Strona / uczestnik</span>
            <input id="nc-strona" type="text" autofocus>
          </label>
          <label class="nc-field"><span>Sygnatura</span>
            <input id="nc-sygn" type="text">
          </label>
          <label class="nc-field"><span>Strona przeciwna / organ</span>
            <input id="nc-przeciw" type="text">
          </label>
          <label class="nc-field"><span>Typ sprawy</span>
            <select id="nc-typ">
              <option value="Pozew o zapłatę">Pozew o zapłatę</option>
              <option value="Pozew o ochronę dóbr osobistych">Pozew o ochronę dóbr osobistych</option>
              <option value="Pozew o zwrot wynagrodzenia">Pozew o zwrot wynagrodzenia</option>
              <option value="Pozew o zadośćuczynienie">Pozew o zadośćuczynienie</option>
              <option value="Akt oskarżenia">Akt oskarżenia</option>
              <option value="Prywatny akt oskarżenia">Prywatny akt oskarżenia</option>
              <option value="Zawiadomienie o przestępstwie">Zawiadomienie o przestępstwie</option>
              <option value="Wezwanie do zapłaty">Wezwanie do zapłaty</option>
              <option value="Postępowanie ZUS">Postępowanie ZUS</option>
              <option value="Postępowanie MOPS">Postępowanie MOPS</option>
              <option value="Skarga WSA">Skarga WSA</option>
              <option value="Zażalenie">Zażalenie</option>
              <option value="Apelacja">Apelacja</option>
              <option value="Inna">Inna</option>
            </select>
          </label>
          <label class="nc-field"><span>Sąd / Organ</span>
            <input id="nc-sad" type="text">
          </label>
          <label class="nc-field"><span>Notatka startowa</span>
            <textarea id="nc-notatka" rows="3"></textarea>
          </label>
          <div id="nc-preview" style="margin-top:14px;padding:10px 14px;background:var(--card);border:1px solid var(--gold);border-radius:6px;font:400 12px var(--ff);color:var(--text-2)">
            <strong>Nazwa folderu:</strong> <span id="nc-folder-name" class="mono" style="font-family:var(--ff-m);color:var(--gold-dark)">—</span>
          </div>
        </div>
        <div class="nc-foot">
          <button class="btn ghost" onclick="document.getElementById('new-case-modal').classList.remove('open')">Anuluj</button>
          <button class="btn gold" id="nc-create-btn">Utwórz sprawę</button>
        </div>
      </div>`;
    m.classList.add('open');

    function buildFolderName(){
      const strona = (document.getElementById('nc-strona').value || '').trim();
      const sygn = (document.getElementById('nc-sygn').value || '').trim().replace('/','_');
      const przeciw = (document.getElementById('nc-przeciw').value || '').trim();
      const typ = document.getElementById('nc-typ').value;
      if(!strona){ return '(wpisz stronę)'; }
      const parts = [strona];
      if(sygn) parts.push(sygn);
      if(przeciw) parts.push(przeciw);
      if(typ && typ !== 'Inna') parts.push(typ);
      return parts.join(' - ');
    }
    function refreshPreview(){
      document.getElementById('nc-folder-name').textContent = buildFolderName();
    }
    ['nc-strona','nc-sygn','nc-przeciw','nc-typ','nc-sad'].forEach(id=>{
      const el = document.getElementById(id);
      if(el){ el.addEventListener('input', refreshPreview); el.addEventListener('change', refreshPreview); }
    });
    refreshPreview();

    document.getElementById('nc-create-btn').onclick = async ()=>{
      const folder = buildFolderName();
      if(!folder || folder === '(wpisz stronę)'){ toast('Wpisz przynajmniej stronę','warn'); return; }
      const strona = document.getElementById('nc-strona').value.trim();
      const sygn = document.getElementById('nc-sygn').value.trim();
      const przeciw = document.getElementById('nc-przeciw').value.trim();
      const typ = document.getElementById('nc-typ').value;
      const sad = document.getElementById('nc-sad').value.trim();
      const notatka = document.getElementById('nc-notatka').value.trim();

      const r = await fetch(API + '/api/case/new', {
        method:'POST', headers:{'Content-Type':'application/json'},
        body: JSON.stringify({ folder, strona, sygnatura: sygn, strona_przeciw: przeciw, rodzaj: typ, sad, notatka })
      });
      if(!r.ok){
        const err = await r.text();
        toast('Błąd: '+err, 'warn');
        return;
      }
      const data = await r.json();
      toast('Utworzono sprawę: '+folder.slice(0,40),'ok');
      document.getElementById('new-case-modal').classList.remove('open');
      // Reload vault i przejdź do nowej sprawy
      if(typeof window.__loadVaultFromServer === 'function'){
        const vault = await window.__loadVaultFromServer();
        if(vault && Array.isArray(vault.cases)){
          const VAULT_BY_FOLDER = {};
          vault.cases.forEach(vc=>{ VAULT_BY_FOLDER[vc.folder]=vc; });
          window.__VAULT_BY_FOLDER = VAULT_BY_FOLDER;
          // KLUCZOWE: przebuduj globalną CASES — sidebar, openCase i pulpit czytają z CASES,
          // NIE z __VAULT_BY_FOLDER. Bez tego nowa sprawa nie pojawia się aż do pełnego reloadu.
          try {
            if(typeof CASES !== 'undefined' && typeof window.mapCase === 'function'){
              CASES.length = 0; vault.cases.forEach(vc=>CASES.push(window.mapCase(vc)));
            }
          } catch(e){ console.warn('[nowa sprawa] przebudowa CASES', e); }
        }
      }
      if(typeof window.__renderSidebarCases === 'function') window.__renderSidebarCases();
      try { if(typeof window.renderPulpitDashboard === 'function') window.renderPulpitDashboard(); } catch(e){}
      if(data && data.case_id && typeof openCase === 'function'){
        setTimeout(()=>openCase(data.case_id), 250);
      }
    };
  }

  // ───────────────────────────────────────────────────────────
  //  Reindex z paska
  // ───────────────────────────────────────────────────────────
  async function doReindex(){
    if(!LIVE){ toast('Reindeks działa tylko w trybie LIVE','warn'); return; }
    const btn = document.getElementById('reindex-btn');
    if(btn){ btn.style.opacity = '0.5'; btn.disabled = true; }
    toast('Reindeksuję katalog spraw...','ok');
    try {
      const r = await fetch(API + '/api/reindex', {method:'POST'});
      const d = await r.json();
      if(d.status === 'ok'){
        toast('Zindeksowano '+d.liczba_spraw+' spraw · CRM zachowane dla '+(d.zachowano_CRM_dla||0),'ok');
        // Reload vault
        if(typeof window.__loadVaultFromServer === 'function'){
          const vault = await window.__loadVaultFromServer();
          if(vault){
            const VAULT_BY_FOLDER = {};
            (vault.cases||[]).forEach(vc=>{ VAULT_BY_FOLDER[vc.folder]=vc; });
            window.__VAULT_BY_FOLDER = VAULT_BY_FOLDER;
          }
        }
        renderNotifs();
        if(typeof window.__renderSidebarCases === 'function') window.__renderSidebarCases();
      } else {
        toast('Błąd reindeksu','warn');
      }
    } catch(e){
      toast('Błąd reindeksu: '+e.message,'warn');
    } finally {
      if(btn){ btn.style.opacity=''; btn.disabled = false; }
    }
  }

  // ═══════════════════════════════════════════════════════════
  //  CUSTOM DROPDOWN AKTYWNEJ SPRAWY (zastąpienie <select>)
  // ═══════════════════════════════════════════════════════════
  function getRezimColor(rezim){
    const r = (rezim||'').toUpperCase();
    if(r.indexOf('KPC') >= 0) return 'kpc';
    if(r.indexOf('KPK') >= 0) return 'kpk';
    if(r.indexOf('KPA') >= 0) return 'kpa';
    if(r.indexOf('PPSA') >= 0) return 'ppsa';
    if(r.indexOf('KRS') >= 0) return 'krs';
    return '';
  }

  function getRezimAbbr(rezim){
    const r = (rezim||'').toUpperCase();
    if(r.indexOf('KPC') >= 0) return 'C';
    if(r.indexOf('KPK') >= 0) return 'K';
    if(r.indexOf('KPA') >= 0) return 'A';
    if(r.indexOf('PPSA') >= 0) return 'SA';
    if(r.indexOf('KRS') >= 0) return 'KR';
    return '·';
  }

  function ensureCddPanel(){
    let p = document.getElementById('case-dropdown-panel');
    if(!p){
      p = document.createElement('div');
      p.id = 'case-dropdown-panel';
      p.className = 'cdd-panel';
      document.body.appendChild(p);
    }
    return p;
  }

  function updateCddDisplay(){
    const sygEl = document.getElementById('cdd-syg');
    const kliEl = document.getElementById('cdd-kli');
    if(!sygEl || !kliEl) return;
    const cur = (typeof CURRENT_CASE !== 'undefined' && CURRENT_CASE) ? CURRENT_CASE : null;
    if(!cur){
      sygEl.textContent = '— wybierz sprawę —';
      kliEl.textContent = '';
      return;
    }
    const sygn = cur.sygnatura && cur.sygnatura.indexOf('uzupe')<0 ? cur.sygnatura : (cur.klient || cur.folder || '—');
    const klient = cur.klient || '—';
    if(sygn === klient){
      sygEl.textContent = sygn;
      kliEl.textContent = (cur.rodzaj || '').split('·').pop().trim() || cur.rezim || '';
    } else {
      sygEl.textContent = sygn;
      kliEl.textContent = klient;
    }
  }

  function groupCasesByClient(cases){
    const groups = {};
    for(const vc of cases){
      const key = vc.klient || vc.folder || '(nieznany)';
      (groups[key] = groups[key] || []).push(vc);
    }
    return Object.entries(groups).sort((a,b)=>{
      // Najpierw klienci z najwięcej sprawami
      if(b[1].length !== a[1].length) return b[1].length - a[1].length;
      return a[0].localeCompare(b[0], 'pl');
    });
  }

  function renderCddPanel(query){
    const panel = ensureCddPanel();
    const all = getCases();
    const q = (query || '').toLowerCase().trim();
    const cur = (typeof CURRENT_CASE !== 'undefined' && CURRENT_CASE) ? CURRENT_CASE : null;
    const curId = cur ? (cur.id || cur.folder) : null;

    // Filtrowanie
    const filtered = !q ? all : all.filter(vc=>{
      const hay = [vc.sygnatura, vc.klient, vc.sad, vc.organ, vc.strona_przeciw,
                   vc.rodzaj, vc.rezim, vc.etap, vc.folder]
        .map(x=>String(x||'').toLowerCase()).join(' ');
      return hay.indexOf(q) >= 0;
    });

    const groups = groupCasesByClient(filtered);
    const sumCases = filtered.length;

    const body = !filtered.length
      ? '<div class="cdd-empty">Brak spraw spełniających kryteria.</div>'
      : groups.map(([klient, list])=>{
          const items = list.map(vc=>{
            const id = vc.id || vc.folder;
            const isCur = id === curId;
            const sygn = vc.sygnatura && vc.sygnatura.indexOf('uzupe')<0 ? vc.sygnatura : '(brak sygnatury)';
            const rezim = vc.rezim || '';
            const icCls = getRezimColor(rezim);
            const icTxt = getRezimAbbr(rezim);
            const status = (vc.sprawa_dane && vc.sprawa_dane.status_sprawy) || vc.status || 'aktywna';
            const rodzaj = (vc.rodzaj || '').split('·').pop().trim();
            const sad = vc.sad || vc.organ || '';
            return `<button class="cdd-item${isCur?' current':''}" data-id="${esc(id)}" style="position:relative">
              <div class="cdd-item-ic ${icCls}">${esc(icTxt)}</div>
              <div class="cdd-item-body">
                <div class="cdd-item-l1">${esc(sygn)}</div>
                <div class="cdd-item-l2">${esc(rodzaj || rezim || '—')}</div>
                ${sad ? '<div class="cdd-item-l3">' + esc(sad) + '</div>' : ''}
              </div>
              <span class="cdd-item-status ${esc(status)}">${esc(status)}</span>
            </button>`;
          }).join('');
          return `<div class="cdd-group">${esc(klient)} · ${list.length} ${list.length===1?'sprawa':'spraw'}</div>${items}`;
        }).join('');

    panel.innerHTML = `
      <div class="cdd-search">
        <input id="cdd-search-input" type="text" placeholder="Szukaj sprawy w liście..." value="${esc(query||'')}">
      </div>
      <div class="cdd-list">${body}</div>
      <div class="cdd-foot">
        <span>${sumCases} ${sumCases===1?'sprawa':'spraw'}</span>
        <span>Esc — zamknij · Klik — wybierz</span>
      </div>`;

    // Position panel pod case-pill
    positionCddPanel();

    const inp = document.getElementById('cdd-search-input');
    if(inp){
      inp.oninput = ()=>renderCddPanel(inp.value);
      inp.onkeydown = (ev)=>{
        if(ev.key === 'Escape'){ closeCddPanel(); }
      };
      setTimeout(()=>inp.focus(), 30);
    }
    panel.querySelectorAll('.cdd-item').forEach(btn=>{
      btn.onclick = ()=>{
        const id = btn.dataset.id;
        if(typeof openCase === 'function') openCase(id);
        else if(typeof setActiveCase === 'function') setActiveCase(id);
        closeCddPanel();
      };
    });
  }

  function positionCddPanel(){
    const panel = document.getElementById('case-dropdown-panel');
    const pill = document.getElementById('case-pill');
    if(!panel || !pill) return;
    const r = pill.getBoundingClientRect();
    panel.style.position = 'fixed';
    panel.style.top = (r.bottom + 6) + 'px';
    panel.style.right = (window.innerWidth - r.right) + 'px';
    panel.style.left = 'auto';
  }

  function openCddPanel(){
    const pill = document.getElementById('case-pill');
    if(pill) pill.classList.add('open');
    renderCddPanel('');
    const panel = ensureCddPanel();
    panel.classList.add('open');
  }
  function closeCddPanel(){
    const pill = document.getElementById('case-pill');
    if(pill) pill.classList.remove('open');
    const panel = document.getElementById('case-dropdown-panel');
    if(panel) panel.classList.remove('open');
  }
  function toggleCddPanel(){
    const panel = document.getElementById('case-dropdown-panel');
    if(panel && panel.classList.contains('open')) closeCddPanel();
    else openCddPanel();
  }
  // Klik poza panelem = zamknij
  document.addEventListener('click', (ev)=>{
    const panel = document.getElementById('case-dropdown-panel');
    if(!panel || !panel.classList.contains('open')) return;
    if(ev.target.closest('#case-dropdown-panel') || ev.target.closest('#case-pill')) return;
    closeCddPanel();
  });
  // Esc = zamknij
  document.addEventListener('keydown', (ev)=>{
    if(ev.key === 'Escape'){
      const panel = document.getElementById('case-dropdown-panel');
      if(panel && panel.classList.contains('open')) closeCddPanel();
    }
  });
  // Reposition przy resize
  window.addEventListener('resize', ()=>{
    const panel = document.getElementById('case-dropdown-panel');
    if(panel && panel.classList.contains('open')) positionCddPanel();
  });

  function setupCustomDropdown(){
    const pill = document.getElementById('case-pill');
    if(!pill) return;
    pill.onclick = (ev)=>{
      // Klik w sam <select> (ukryty fallback) ignorujemy
      if(ev.target.tagName === 'SELECT') return;
      ev.preventDefault();
      toggleCddPanel();
    };
    updateCddDisplay();
  }

  // ═══════════════════════════════════════════════════════════
  //  AKTUALIZACJA TYTUŁU PASKA — przy zmianie sprawy / zakładki
  // ═══════════════════════════════════════════════════════════
  // Mapa zakładek widoku sprawy → ładny tytuł
  const CASE_TAB_TITLES = {
    'pulpit-sprawy': 'Pulpit sprawy',
    'karta':         'Karta sprawy',
    'dziennik':      'Dziennik czynności',
    'todo-sprawy':   'Zadania',
    'mapa':          'Mapa sprawy',
    'etapy':         'Etapy procesowe',
    'fakty':         'Fakty & twierdzenia',
    'powiazania':    'Powiązania',
    'analiza':       'Analiza prawna',
    'strategia':     'Strategia A/B/C',
    'orzecznictwo':  'Orzecznictwo',
    'pisma-sprawy':  'Pisma + DOCX',
    'watki':         'Wątki pism',
    'pismo':         'Pismo Studio',
    'audyt':         'Audyt bramek 0-6',
    'sesje-claude':  'Sesje Claude',
    'historia':      'Historia procesowa',
  };

  function updateTitleFromCase(tabId){
    const titleEl = document.getElementById('page-title');
    const crumbEl = document.getElementById('page-crumb');
    if(!titleEl || !crumbEl) return;
    const cur = (typeof CURRENT_CASE !== 'undefined' && CURRENT_CASE) ? CURRENT_CASE : null;
    if(!cur || !window.__IN_CASE_VIEW__){
      // Poza widokiem sprawy — pozwól standardowemu titleMap działać
      return;
    }
    const sygn = cur.sygnatura && cur.sygnatura.indexOf('uzupe')<0 ? cur.sygnatura : (cur.klient || cur.folder);
    const tabLab = CASE_TAB_TITLES[tabId] || '';
    titleEl.textContent = tabLab ? (tabLab + ' · ' + sygn) : sygn;
    const klient = cur.klient || '';
    const rodzaj = (cur.rodzaj || '').split('·').pop().trim();
    const crumbParts = ['Danaco Core / Sprawa'];
    if(klient) crumbParts.push(klient);
    if(rodzaj && rodzaj !== klient) crumbParts.push(rodzaj);
    crumbEl.textContent = crumbParts.join(' / ');
  }

  // ═════════════════════════════════════════════════════════════
  //  ensureCaseViewVisible(tabId) — gwarantuje widoczność nagłówka
  //  sprawy + cv-tabs przy każdym wywołaniu switchCaseTab.
  //
  //  Dla każdej zakładki per-case (Pulpit, Karta, Dziennik, Zadania,
  //  Mapa, Etapy, Fakty, Powiązania, Analiza, Strategia, Orzecznictwo,
  //  Pisma+DOCX, Wątki, Pismo Studio, Audyt, Sesje Claude, Historia)
  //  — sekcja zawartości MA być wyświetlona POD nagłówkiem sprawy.
  // ═════════════════════════════════════════════════════════════
  function ensureCaseViewVisible(tabId){
    // 1. Sprawdź dostępność CURRENT_CASE — sięgamy też do __VAULT_BY_FOLDER jako fallback
    let cur = null;
    try { if(typeof CURRENT_CASE !== 'undefined' && CURRENT_CASE) cur = CURRENT_CASE; } catch(e){}
    if(!cur && window.__VAULT_BY_FOLDER){
      const vals = Object.values(window.__VAULT_BY_FOLDER);
      // Bez CURRENT_CASE — nie wymuszamy. Renderujemy nagłówek tylko gdy jest aktywna sprawa.
    }
    // Jeśli nie ma kontekstu sprawy — nadal pokaż case-view-block (bo zakładka per-case
    // wymaga widoku sprawy), ale nie próbuj wypełniać cv-hdr/cv-tabs jeśli brak danych
    const hasCase = !!cur;

    // 2. WYMUS case-view-block widoczność (agresywnie, z !important)
    const cvb = document.getElementById('case-view-block');
    if(cvb){
      // Usuń wszelkie inline display:none + ustaw !important
      cvb.style.setProperty('display', 'block', 'important');
      cvb.style.removeProperty('visibility');
      cvb.removeAttribute('hidden');
    }

    // 3. Flaga wewnętrzna hub-topbar (osobna od HTML local let IN_CASE_VIEW)
    try { window.__IN_CASE_VIEW__ = true; } catch(e){}
    // NIE ustawiamy window.IN_CASE_VIEW — to lokalna let w HTML scope; pisanie na window
    // zaśmieca globalny stan, którego nigdy nie czyścimy po exitCaseView.

    if(!hasCase) return;  // dalej tylko jeśli mamy sprawę

    // 4. ZAWSZE wymuś renderowanie cv-hdr (idempotentne — renderCaseViewHeader
    //    nadpisuje innerHTML, więc wielokrotne wywołanie jest bezpieczne).
    //    Bez tego: po race condition cv-hdr mogło zostać wyczyszczone gdzieś
    //    pomiędzy switchCaseTab a tym callem.
    const cvHdr = document.getElementById('cv-hdr');
    if(cvHdr){
      try {
        if(typeof renderCaseViewHeader === 'function') renderCaseViewHeader();
      } catch(e){ console.warn('[topbar] renderCaseViewHeader', e); }
    }

    // 5. ZAWSZE wymuś renderowanie cv-tabs
    const cvTabs = document.getElementById('cv-tabs');
    if(cvTabs){
      try {
        if(typeof renderCaseViewTabs === 'function') renderCaseViewTabs(tabId);
      } catch(e){ console.warn('[topbar] renderCaseViewTabs', e); }
    }

    // 6. Aktywny tab
    if(cvTabs){
      cvTabs.querySelectorAll('.cv-tab').forEach(x=>{
        x.classList.toggle('active', x.getAttribute('data-tabid') === tabId);
      });
    }
  }
  window.__ensureCaseViewVisible = ensureCaseViewVisible;

  function setupTitleSync(){
    // Hook na enterCaseView (HTML)
    if(typeof window.enterCaseView === 'function' && !window.enterCaseView.__titleHooked){
      const _orig = window.enterCaseView;
      window.enterCaseView = function(caseId, subTab){
        const r = _orig.apply(this, arguments);
        try {
          window.__IN_CASE_VIEW__ = true;
          updateTitleFromCase(subTab || 'pulpit-sprawy');
          updateCddDisplay();
        } catch(e){ console.warn('[topbar] enterCaseView hook', e); }
        return r;
      };
      window.enterCaseView.__titleHooked = true;
    }
    // Hook na exitCaseView (jeśli istnieje)
    if(typeof window.exitCaseView === 'function' && !window.exitCaseView.__titleHooked){
      const _orig = window.exitCaseView;
      window.exitCaseView = function(){
        const r = _orig.apply(this, arguments);
        try { window.__IN_CASE_VIEW__ = false; } catch(e){}
        return r;
      };
      window.exitCaseView.__titleHooked = true;
    }
    // Hook na switchCaseTab (HTML) — z DEFENSYWNĄ NAPRAWĄ widoku sprawy
    // Każda zakładka per-case MUSI być wyświetlona poniżej pełnego nagłówka sprawy
    // (cv-hdr + cv-tabs). Hook gwarantuje, że nawet jeśli ktoś przyciemnił/ukrył
    // case-view-block lub wyzerował cv-hdr, naprawiamy stan przed renderem zakładki.
    if(typeof window.switchCaseTab === 'function' && !window.switchCaseTab.__titleHooked){
      const _orig = window.switchCaseTab;
      window.switchCaseTab = function(tabId){
        try {
          // ZANIM odpalimy switchCaseTab: upewnij się, że jesteśmy w widoku sprawy
          // i nagłówek sprawy + cv-tabs są wyrenderowane.
          ensureCaseViewVisible(tabId);
        } catch(e){ console.warn('[topbar] preSwitch ensureCaseView', e); }
        const r = _orig.apply(this, arguments);
        try {
          // PO switchCaseTab: jeszcze raz weryfikacja (na wypadek że oryginał coś popsuł)
          ensureCaseViewVisible(tabId);
          updateTitleFromCase(tabId);
        } catch(e){}
        return r;
      };
      window.switchCaseTab.__titleHooked = true;
    }
    // Hook na setActiveCase (zmiana sprawy)
    if(typeof window.setActiveCase === 'function' && !window.setActiveCase.__titleHooked){
      const _orig = window.setActiveCase;
      window.setActiveCase = function(id){
        const r = _orig.apply(this, arguments);
        try {
          updateCddDisplay();
          if(window.__IN_CASE_VIEW__){
            updateTitleFromCase((typeof CURRENT_TAB !== 'undefined' ? CURRENT_TAB : null) || 'pulpit-sprawy');
          }
        } catch(e){}
        return r;
      };
      window.setActiveCase.__titleHooked = true;
    }
    // Hook na goTab (przejście do globalnej zakładki — wychodzimy z widoku sprawy)
    if(typeof window.goTab === 'function' && !window.goTab.__titleHooked){
      const _orig = window.goTab;
      window.goTab = function(t){
        const r = _orig.apply(this, arguments);
        try {
          if(typeof GLOBAL_TABS !== 'undefined' && GLOBAL_TABS.indexOf(t) >= 0){
            window.__IN_CASE_VIEW__ = false;
            // titleMap[t] obsłuży tytuł — nie nadpisujemy
          }
        } catch(e){}
        return r;
      };
      window.goTab.__titleHooked = true;
    }
  }

  // ───────────────────────────────────────────────────────────
  //  Skróty klawiaturowe
  // ───────────────────────────────────────────────────────────
  document.addEventListener('keydown', (ev)=>{
    // Ctrl/Cmd + K — focus search
    if((ev.ctrlKey || ev.metaKey) && ev.key.toLowerCase() === 'k'){
      ev.preventDefault();
      focusSearch();
    }
    // Ctrl/Cmd + N — nowa sprawa
    if((ev.ctrlKey || ev.metaKey) && ev.key.toLowerCase() === 'n' && !ev.shiftKey){
      ev.preventDefault();
      openNewCaseModal();
    }
  });

  // ───────────────────────────────────────────────────────────
  //  Boot
  // ───────────────────────────────────────────────────────────
  function boot(){
    updateDate();
    setInterval(updateDate, 60000);  // odświeżaj co minutę (data po północy)
    setupSearch();
    // Custom dropdown aktywnej sprawy USUNIĘTY z paska — wybór sprawy przez sidebar / Ctrl+K
    checkServer();
    setInterval(checkServer, 30000); // co 30s polling
    // Status silnika danaco-core-crs (rzadziej — co 60s)
    setTimeout(checkEngine, 600);
    setInterval(checkEngine, 60000);
    // Powiadomienia: licz badge na podstawie vault
    function recalcNotifs(){
      const n = computeNotifs();
      const total = n.piln_termin.length + n.otwart_todo.length + n.konflikty.length;
      const dot = document.getElementById('notif-dot');
      if(dot) dot.style.display = total > 0 ? 'block' : 'none';
    }
    setTimeout(recalcNotifs, 1500);
    setInterval(recalcNotifs, 60000); // co minutę
    // Bind buttons
    const notifBtn = document.getElementById('notif-btn');
    if(notifBtn) notifBtn.addEventListener('click', toggleNotifPanel);
    const reindexBtn = document.getElementById('reindex-btn');
    if(reindexBtn) reindexBtn.addEventListener('click', doReindex);
    const newCaseBtn = document.getElementById('new-case-btn');
    if(newCaseBtn) newCaseBtn.addEventListener('click', openNewCaseModal);

    // Hooki na funkcje aplikacji (po opóźnieniu — żeby HTML zdążył je zdefiniować)
    setTimeout(setupTitleSync, 300);
    setTimeout(setupTitleSync, 1500);  // ponowna próba na wypadek lazy-init

    // ─── DEFENSYWNY WATCHDOG widoku sprawy ───
    // Gdy aktywna jest jakakolwiek sekcja per-case, a case-view-block jest ukryty
    // — wymuś jego widoczność. Działa co 500ms przez pierwsze 60 sekund po starcie,
    // potem co 2 sekundy. To naprawia przypadki gdy coś innego ukryło case-view-block.
    const PER_CASE_SECTION_IDS = [
      'pulpit-sprawy','karta','dziennik','todo-sprawy','mapa','etapy','fakty',
      'powiazania','analiza','strategia','orzecznictwo','pisma-sprawy','watki',
      'pismo','audyt','sesje-claude','historia'
    ];
    function watchdogCaseView(){
      try {
        // Czy aktywna jest jakaś sekcja per-case?
        const activeSec = document.querySelector('section.section.active');
        if(!activeSec) return;
        if(PER_CASE_SECTION_IDS.indexOf(activeSec.id) < 0) return;
        // Aktywna sekcja per-case — case-view-block MUSI być widoczny
        const cvb = document.getElementById('case-view-block');
        if(!cvb) return;
        const cs = window.getComputedStyle(cvb);
        if(cs.display === 'none' || cvb.style.display === 'none'){
          // 'contents' — wrapper jest "przezroczysty" dla layoutu, dzieci renderują się normalnie.
          // Dzięki temu poza widokiem sprawy nie ma pustego paska, a w widoku sprawy cv-hdr/cv-tabs renderują się jak zwykle.
          cvb.style.setProperty('display', 'contents', 'important');
          // Wypełnij cv-hdr i cv-tabs jeśli puste
          if(typeof CURRENT_CASE !== 'undefined' && CURRENT_CASE){
            const cvHdr = document.getElementById('cv-hdr');
            if(cvHdr && !cvHdr.innerHTML.trim() && typeof renderCaseViewHeader === 'function'){
              try { renderCaseViewHeader(); } catch(e){}
            }
            const cvTabs = document.getElementById('cv-tabs');
            if(cvTabs && !cvTabs.innerHTML.trim() && typeof renderCaseViewTabs === 'function'){
              try { renderCaseViewTabs(activeSec.id); } catch(e){}
            }
          }
        }
      } catch(e){}
    }
    // Częsta kontrola przez pierwszą minutę
    let watchdogCount = 0;
    const fastWatchdog = setInterval(()=>{
      watchdogCaseView();
      watchdogCount++;
      if(watchdogCount > 120){  // 60s / 500ms = 120 razy
        clearInterval(fastWatchdog);
        // Potem rzadko (co 2s)
        setInterval(watchdogCaseView, 2000);
      }
    }, 500);

    console.log('[DANACO topbar] gotowy · search + title-sync + notif + reindex + new-case + watchdog');
  }

  if(document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();

  // Expose for debugging / other modules
  window.__topbar = {
    renderNotifs, doReindex, openNewCaseModal, focusSearch, closeSearch,
    openCddPanel, closeCddPanel, updateCddDisplay, updateTitleFromCase,
    setSearchFilter
  };
})();
