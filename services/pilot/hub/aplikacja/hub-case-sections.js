// Copyright (c) 2026 Danaco Official | Danaco Holding Group Sp. z o.o. All rights reserved.
// Use is subject to license terms: see the LICENSE file or https://www.danaco-group.pl
// https://github.com/DanacoOfficial | support@danaco-group.pl
/* ═════════════════════════════════════════════════════════════
   DANACO HUB — Sekcje widoku sprawy (11 zakładek)
   ─────────────────────────────────────────────────────────────
   Kolejność i zawartość zgodnie ze specyfikacją operatora:
     1. Pulpit sprawy   — dane + przycisk pełnego wypełnienia
     2. Akta sprawy     — wykaz dokumentów + analiza Claude (per i ogólna)
     3. Pisma procesowe — wykaz + Claude do przygotowania pisma
     4. Mapa sprawy     — Claude w danaco-core-crs (mapa)
     5. Karta kontrolna — Claude w danaco-core-crs (karta)
     6. Materiały LEX   — wykaz wyselekcjonowanych przez Claude'a
     7. Analiza prawna  — wykaz analiz + Claude w danaco-core-crs
     8. Zarządzenia     — manualne (dodawanie/usuwanie)
     9. Notatki         — manualne
    10. Terminarz       — daty krytyczne sprawy
    11. Historia        — log zmian (manual + Claude)

   Most do Claude'a — wszędzie przez openEksportModal(preset)
   z odpowiednim presetem (zdefiniowanym lokalnie).
   ═════════════════════════════════════════════════════════════ */
(function(){
  'use strict';

  // Czekamy na minimal mode + załadowanie zależności
  if(typeof window === 'undefined') return;

  const API = window.__DANACO_API_BASE__ || location.origin;
  const LIVE = window.__DANACO_API_MODE__;

  // ETAP 2: flaga wygaszenia legacy renderu „Aktualny stan sprawy" (renderStanSprawy).
  // Czytana z localStorage (klucz 'danaco_vault22_zastepuje', '1' = włączona)
  // na starcie modułu. DOMYŚLNIE WYŁĄCZONA — legacy pozostaje widoczne.
  // Flaga przygotowana pod wygaszenie po tygodniu obserwacji warstwy 2.2.
  try { window.DANACO_VAULT22_ZASTEPUJE = (localStorage.getItem('danaco_vault22_zastepuje') === '1'); }
  catch(e){ window.DANACO_VAULT22_ZASTEPUJE = false; }

  // ─── Helpery ────────────────────────────────────────────────
  /* Wartość idąca do ŁAŃCUCHA JAVASCRIPT wewnątrz atrybutu zdarzenia.
     Zamiana na encje tego nie zabezpiecza: przeglądarka rozkodowuje
     encje, zanim JavaScript zobaczy łańcuch, więc apostrof w danych
     zamyka literał. Patrz zrodlo/wartosci-html.js. */
  const jsA = (wartosc) => (typeof window.__danacoWLancuchuJs === 'function')
    ? window.__danacoWLancuchuJs(wartosc) : esc(wartosc);
  function esc(s){
    return String(s==null?'':s).replace(/[&<>"]/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));
  }
  // Czy wartość niesie REALNĄ treść (nie pusty-ale-truthy scaffold)? Lustro
  // _ma_tresc z index_sprawy.py — render musi sprawdzać TREŚĆ, nie truthiness,
  // inaczej {} / {tytul:'',norma:''} renderuje się jako gotowa sekcja
  // (i esc({}) => "[object Object]"). Pusty/„pending" string, pusty dict/list
  // oraz dict z samymi pustymi wartościami = brak treści.
  // (W-degradacja-output-4, W-formularze-6 — warstwa render HUB.)
  function _maTresc(w){
    if(w == null) return false;
    if(typeof w === 'string'){
      const s = w.trim();
      return s !== '' && s !== 'pending' && s !== '—' && s !== '— do uzupełnienia';
    }
    if(typeof w === 'number' || typeof w === 'boolean') return true;
    if(Array.isArray(w)) return w.some(_maTresc);
    if(typeof w === 'object'){
      for(const k in w){
        if(!Object.prototype.hasOwnProperty.call(w,k)) continue;
        if(k === 'status' || k.charAt(0) === '_') continue;
        if(_maTresc(w[k])) return true;
      }
      return false;
    }
    return true;
  }
  // Zamienia wartość (string/dict/list) na czytelny tekst do wyświetlenia —
  // ZAMIAST esc(obiekt), które daje „[object Object]". Dict => linie „klucz: wartość"
  // (tylko ogniwa z treścią), lista => kolejne linie. (W-degradacja-output-4.)
  function _naTekst(w){
    if(w == null) return '';
    if(typeof w === 'string') return w;
    if(typeof w === 'number' || typeof w === 'boolean') return String(w);
    if(Array.isArray(w)) return w.map(_naTekst).filter(s => s && s.trim()).join('\n');
    if(typeof w === 'object'){
      const out = [];
      for(const k in w){
        if(!Object.prototype.hasOwnProperty.call(w,k)) continue;
        if(k === 'status' || k.charAt(0) === '_') continue;
        if(!_maTresc(w[k])) continue;
        const v = _naTekst(w[k]);
        out.push(v.indexOf('\n') >= 0 ? (k + ':\n' + v) : (k + ': ' + v));
      }
      return out.join('\n');
    }
    return String(w);
  }
  function nowISO(){ return new Date().toISOString(); }
  function todayISO(){ return new Date().toISOString().slice(0,10); }
  function toast(msg, kind){
    if(typeof window.toast === 'function'){ window.toast(msg, kind||'ok'); return; }
    console.debug('[case]', kind||'info', msg);
  }
  function getCurrentCase(){
    if(typeof CURRENT_CASE !== 'undefined' && CURRENT_CASE) return CURRENT_CASE;
    if(typeof CASES !== 'undefined' && CASES.length) return CASES[0];
    return null;
  }
  // Czeka aż moduł mostu (hub-silnik.js / hub-protokol.js) zdefiniuje funkcję
  // globalną i wtedy ją wywołuje. Eliminuje komunikaty "odśwież stronę" wynikające
  // z wyścigu kolejności ładowania skryptów — moduły ładują się asynchronicznie.
  function zMostem(fnName, cb, timeoutMs){
    const limit = Math.ceil((timeoutMs || 5000) / 200);
    let proby = 0;
    (function tick(){
      const fn = window[fnName];
      if(typeof fn === 'function'){ try { cb(fn); } catch(e){ console.warn('[most]', fnName, e); } return; }
      if(++proby > limit){
        toast('Moduł mostu (' + fnName + ') nie załadował się — sprawdź konsolę / odśwież stronę', 'warn');
        return;
      }
      setTimeout(tick, 200);
    })();
  }
  function getVaultCase(){
    const c = getCurrentCase();
    if(!c || !window.__VAULT_BY_FOLDER) return null;
    return window.__VAULT_BY_FOLDER[c.folder] || null;
  }
  async function apiMerge(caseId, patch){
    if(!LIVE) return false;
    try {
      const r = await fetch(API + '/api/case/' + encodeURIComponent(caseId) + '/merge', {
        method:'POST', headers:{'Content-Type':'application/json'},
        body: JSON.stringify(patch)
      });
      return r.ok ? await r.json() : false;
    } catch(e){ return false; }
  }
  async function apiAppend(caseId, field, entry){
    if(!LIVE) return false;
    try {
      const r = await fetch(API + '/api/case/' + encodeURIComponent(caseId) + '/append/' + field, {
        method:'POST', headers:{'Content-Type':'application/json'},
        body: JSON.stringify(entry)
      });
      return r.ok ? await r.json() : false;
    } catch(e){ return false; }
  }
  async function reloadVault(){
    if(!LIVE) return;
    try {
      // Wywołanie świadome — po zmianie danych. Omija pamięć warstwy danych.
      const r = await fetch('/vault.json?v='+Date.now(), {cache:'reload'});
      if(!r.ok) return;
      const v = await r.json();
      const m = {};
      (v.cases||[]).forEach(vc => { m[vc.folder] = vc; });
      window.__VAULT_BY_FOLDER = m;
    } catch(_){ window.__danacoUsterka && window.__danacoUsterka(_, 'hub-case-sections.js:146'); }
  }

  // ─── Helper: przycisk wywołujący Claude przez modal eksportu ─
  // Każda zakładka ma "preset" promptu — opisuje co Claude ma zrobić.
  // Klik → openEksportModal który już istnieje w hub-crm.js + pre-ustawiamy preset.
  function ClaudeBtn(label, preset, instrukcja){
    return `<button class="claude-btn" data-preset="${esc(preset)}" data-instrukcja="${esc(instrukcja||'')}" style="display:inline-flex;align-items:center;gap:8px;padding:10px 16px;background:var(--forest-2,#1A4D2E);color:var(--text-inv,#fff);border:none;border-radius:var(--dn-r-sm);cursor:pointer;font:600 var(--dn-fs-base) system-ui;box-shadow:0 2px 6px rgba(0,0,0,0.10)"><svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><line x1="22" y1="2" x2="11" y2="13"/><polygon points="22 2 15 22 11 13 2 9 22 2"/></svg> ${esc(label)}</button>`;
  }
  function attachClaudeBtns(root){
    if(!root) return;
    root.querySelectorAll('.claude-btn:not(.bound)').forEach(btn => {
      btn.classList.add('bound');
      btn.onclick = () => {
        const preset = btn.dataset.preset;
        const instr = btn.dataset.instrukcja || '';
        invokeClaude(preset, instr);
      };
    });
  }

  // Wywołanie Claude — bezpośrednio przez window.openProtokolExport(presetKey, extra).
  // ─ KLUCZOWE: NIE używamy już mapy spłaszczającej do 4 generycznych presetów.
  //   Każda sekcja może wskazać konkretnego AGENTA/MODUŁ silnika danaco-core-crs 7.0
  //   (jeden z 17 presetów w hub-protokol.js → PRESETY).
  // ─ Dla starych syntetycznych kluczy (pulpit_full, analiza_dok, mapa_sprawy itp.)
  //   utrzymujemy lekkie mapowanie 1:1 na właściwych agentów — zachowanie kompatybilności
  //   dla legacy przycisków, które mogły być jeszcze gdzieś używane.
  const LEGACY_PRESET_ALIAS = {
    'pulpit_full':      'agent-0-orchestrator', // pełna synteza strategiczna
    'analiza_dok':      'agent-1-mapa',         // mapa sprawy = inwentaryzacja akt
    'pismo_proc':       'agent-7-brief',        // brief przed pełnym pismem
    'mapa_sprawy':      'agent-1-mapa',
    'karta_kontrolna':  'agent-1-karta',
    'materialy_lex':    'agent-3-lex',
    'analiza_prawna':   'agent-4-subsumpcja-klasyczna',
  };

  function invokeClaude(presetKey, instrukcja){
    // Jeśli klucz to legacy alias — przemapuj na realny preset silnika
    const realPreset = LEGACY_PRESET_ALIAS[presetKey] || presetKey;
    // Drugi argument (extra) trafia jako wstępna treść textareaki „Dodatkowe instrukcje operatora"
    zMostem('openProtokolExport', fn => fn(realPreset, instrukcja || ''));
  }

  // ═════════════════════════════════════════════════════════════
  // 1. PULPIT SPRAWY — panel „Stan silnika" (pola sync-back DanacoMost)
  // ═════════════════════════════════════════════════════════════
  // Pasek "Pełna analiza sprawy przez Claude" (Agent-0) — zdeprecjonowany, usuwany z cache.
  // W jego miejsce panel STANU SILNIKA renderowany z pól sync-back vault.cases[] zapisywanych
  // przez plugin (hub_sync_vault): etap, bramy (werdykt/scoring/blokady), audyt_gate,
  // lex_trace_ok, liczba_artefaktow, zaktualizowano oraz punkt kontrolny briefu (inbox).
  function _gateChip(g, status){
    // Tolerancja DWÓCH formatów audyt_gate: plugin (sync-back) pisze {gate_N: 'PASS'},
    // import z czatu (hub-crm.js) pisze {gate_N: {tresc, pass}} — normalizujemy tutaj.
    if(status && typeof status === 'object'){
      status = status.pass === true ? 'PASS'
        : (status.pass === false ? 'FAIL' : (status.status || '?'));
    }
    const col = status === 'PASS' ? 'var(--forest-2,#1A4D2E)'
      : (status === 'FAIL' ? 'var(--red,#a04040)' : 'var(--text-4,#9aa)');
    return `<span style="display:inline-block;padding:2px 8px;margin:2px;border:1px solid ${col};color:${col};border-radius:var(--dn-r-md);font:600 var(--dn-fs-xs) 'JetBrains Mono',monospace" title="${esc(String(status||'?'))}">${esc(g.replace('gate_',''))} ${status==='PASS'?'✓':(status==='FAIL'?'✗':'·')}</span>`;
  }
  function enhancePulpitSprawy(){
    try {
      const sec = document.getElementById('pulpit-sprawy');
      if(!sec) return;
      const old = sec.querySelector('.pulpit-claude-zone');
      if(old) old.remove();

      const c = getCurrentCase();
      const vc = getVaultCase();
      let zone = sec.querySelector('.silnik-stan-zone');
      // Panel „Stan silnika (DanacoMost)" WYŁĄCZONY decyzją operatora (2026-06-10):
      // blok usunięty z pulpitu każdej sprawy. Stan silnika dostępny w modalu
      // (pill statusu), a punkt kontrolny briefu — przyciskiem „Akceptuję brief"
      // w modalu silnika. Wyjątek: gdy brief czeka na akceptację, pokazujemy
      // WYŁĄCZNIE wąski pasek punktu kontrolnego (bez paneli stanu).
      // Panel „Aktualny stan sprawy" — streszczenie od Claude (preset stan_sprawy).
      if(!window.DANACO_VAULT22_ZASTEPUJE){
        try { renderStanSprawy(sec, c); } catch(e){ console.warn('[stan-sprawy]', e); }
      } else {
        // Flaga włączona: warstwa 2.2 zastępuje legacy — ukryj kontener sekcji legacy.
        try { const z = sec.querySelector('.stan-sprawy-zone'); if(z) z.remove(); } catch(e){ window.__danacoUsterka && window.__danacoUsterka(e, 'hub-case-sections.js:229'); }
      }
      // Dwa twarde punkty kontrolne sterowane z telefonu (most-hub §8): akceptacja
      // briefu pisma ORAZ decyzje próbnego sądu (WIODACA_LINIA / WERDYKT_SEDZIEGO).
      // Silnik wystawia je do vault: inbox.stan + (dla decyzji) pole 'decyzje'.
      const stanInbox = (vc && vc.inbox && vc.inbox.stan) || '';
      const czekaBriefTeraz = stanInbox === 'OCZEKUJE_AKCEPTACJI_BRIEFU';
      const czekaDecyzja   = stanInbox === 'OCZEKUJE_DECYZJI';
      if(!vc || (!czekaBriefTeraz && !czekaDecyzja)){ if(zone) zone.remove(); return; }

      if(!zone){
        zone = document.createElement('div');
        zone.className = 'silnik-stan-zone';
        zone.style.cssText = 'background:var(--card,#fff);border:1px solid var(--border-subtle,#ededeb);border-radius:var(--dn-r-lg);padding:16px 20px;margin:14px 0';
        sec.insertBefore(zone, sec.firstElementChild ? sec.firstElementChild.nextSibling : null);
      }
      const _cf = (c && c.folder) || (vc.folder || '');

      if(czekaBriefTeraz){
        zone.innerHTML = `
          <div style="display:flex;align-items:center;gap:14px;padding:2px 0;background:var(--gold-ghost,#fdf6e3);border-radius:var(--dn-r-sm)">
            <div style="flex:1;font:600 var(--dn-fs-base) system-ui;color:var(--amber,#8a6820);padding:8px 12px;display:flex;align-items:center;gap:7px"><svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="9" y="2" width="6" height="4" rx="1"/><path d="M17 4h2a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h2"/><polyline points="9 12 11 14 15 10"/></svg><span>Punkt kontrolny: brief pisma czeka na Twoją akceptację${vc.inbox && vc.inbox.od ? ' (od ' + esc(String(vc.inbox.od).replace('T',' ').slice(0,16)) + ')' : ''}.</span></div>
            <button class="silnik-akcept-brief" style="padding:8px 14px;margin-right:10px;background:var(--forest-2,#1A4D2E);color:var(--text-inv,#fff);border:none;border-radius:var(--dn-r-sm);cursor:pointer;font:600 var(--dn-fs-sm) system-ui">✓ Akceptuję brief — kontynuuj pismo</button>
          </div>
        `;
        const btn = zone.querySelector('.silnik-akcept-brief');
        if(btn) btn.onclick = () => {
          btn.disabled = true;
          btn.textContent = 'Wysyłam zlecenie…';
          zMostem('enqueueMostJob', fn => {
            fn(_cf, 'akcept_brief');
            btn.textContent = 'Zlecenie akcept_brief w skrzynce…';
          });
        };
        return;
      }

      // ── Twardy checkpoint decyzji (WIODACA_LINIA → akcept_linia / WERDYKT_SEDZIEGO →
      //    akcept_werdykt). Render z vc.decyzje {punkt, zrodlo, co, dozwolone}; każda
      //    dozwolona decyzja = przycisk wysyłający preset z parametry {punkt, decyzja, uzasadnienie}.
      const d = vc.decyzje || {};
      const punkt = d.punkt || (vc.inbox && vc.inbox.punkt) || '';
      const preset = punkt === 'WERDYKT_SEDZIEGO' ? 'akcept_werdykt' : 'akcept_linia';
      const dozwolone = Array.isArray(d.dozwolone) ? d.dozwolone
        : (Array.isArray(vc.inbox && vc.inbox.dozwolone) ? vc.inbox.dozwolone : []);
      const tytul = punkt === 'WERDYKT_SEDZIEGO'
        ? 'Werdykt próbnego sądu — Twoja decyzja'
        : 'Wiodąca linia — zatwierdź lub zmień';
      const OPIS_DEC = {
        ZATWIERDZ:'✓ Zatwierdzam linię', ZMIEN_LINIE:'↻ Zmień linię', ODRZUC:'✕ Odrzuć',
        PRZYJMIJ:'✓ Przyjmij werdykt', ARMATA_ZAPASOWA:'Armata zapasowa',
        PRZEBUDUJ:'↻ Przebuduj oś', MIMO_TO_DALEJ:'→ Mimo to dalej',
      };
      const lista = dozwolone.length ? dozwolone : ['ZATWIERDZ'];
      const btnyHtml = lista.map((dec,i) => {
        const prim = i === 0;
        return `<button class="silnik-dec-btn" data-dec="${esc(dec)}" style="padding:9px 15px;background:${prim?'var(--forest-2,#1A4D2E)':'var(--surface,#f7f5f0)'};color:${prim?'var(--text-inv,#fff)':'var(--text-2,#5a564c)'};border:1px solid ${prim?'var(--forest-2,#1A4D2E)':'var(--border,#ddd6c8)'};border-radius:var(--dn-r-sm);cursor:pointer;font:600 var(--dn-fs-sm) system-ui">${esc(OPIS_DEC[dec]||dec)}</button>`;
      }).join('');
      zone.innerHTML = `
        <div style="background:var(--gold-ghost,#fdf6e3);border-radius:var(--dn-r-sm);padding:13px 15px">
          <div style="display:flex;align-items:center;gap:8px;font:700 var(--dn-fs-base) system-ui;color:var(--amber,#8a6820);margin-bottom:6px"><svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3v18"/><path d="M5 7h14"/><path d="M5 7l-3 6h6l-3-6z"/><path d="M19 7l-3 6h6l-3-6z"/><path d="M8 21h8"/></svg>Punkt kontrolny: ${esc(tytul)}</div>
          ${d.co ? `<div style="font:400 var(--dn-fs-sm)/1.6 system-ui;color:var(--text-2,#5a564c);margin-bottom:8px">${esc(d.co)}</div>` : ''}
          <div style="font:400 var(--dn-fs-xs) system-ui;color:var(--text-4);margin-bottom:10px">${d.zrodlo?('Źródło: '+esc(d.zrodlo)):''}${punkt?(d.zrodlo?' · ':'')+esc(punkt):''}</div>
          <input type="text" class="silnik-dec-uzas" placeholder="Uzasadnienie decyzji (opcjonalnie)…" style="width:100%;box-sizing:border-box;margin-bottom:10px;background:var(--surface,#faf8f3);color:var(--text);border:1px solid var(--border,#ddd6c8);border-radius:var(--dn-r-sm);padding:9px 12px;font:400 var(--dn-fs-base) system-ui">
          <div style="display:flex;gap:8px;flex-wrap:wrap">${btnyHtml}</div>
        </div>
      `;
      zone.querySelectorAll('.silnik-dec-btn').forEach(b => {
        b.onclick = () => {
          const dec = b.dataset.dec;
          const uz = ((zone.querySelector('.silnik-dec-uzas') || {}).value || '').trim();
          zone.querySelectorAll('.silnik-dec-btn').forEach(x => { x.disabled = true; });
          b.textContent = 'Wysyłam…';
          zMostem('enqueueMostJob', fn => {
            fn(_cf, preset, {punkt: punkt, decyzja: dec, uzasadnienie: uz});
          });
        };
      });
    } catch(e){ console.warn('[case-sections] stan silnika', e); }
  }

  // ── Panel „Aktualny stan sprawy" (pulpit) — streszczenie od Claude ──
  function renderStanSprawy(sec, c){
    let zone = sec.querySelector('.stan-sprawy-zone');
    if(!c){ if(zone) zone.remove(); return; }
    if(!zone){
      zone = document.createElement('div');
      zone.className = 'stan-sprawy-zone';
      zone.className = 'card stan-sprawy-zone'; zone.style.cssText = '';
      // Preferowany montaż: lewa kolumna układu pulpitu (#ps-stan-col) —
      // streszczenie zajmuje połowę szerokości okna i pełną wysokość (bez ucinania).
      const col = sec.querySelector('#ps-stan-col');
      if(col){ col.appendChild(zone); }
      else {
        zone.style.margin = '14px 0';
        sec.insertBefore(zone, sec.firstElementChild ? sec.firstElementChild.nextSibling : null);
      }
      zone.innerHTML = `
        <div class="card-head">
          <div class="card-title"><span class="ct-ic"><svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><polyline points="22 12 18 12 15 21 9 3 6 12 2 12"/></svg></span>Aktualny stan sprawy</div>
          <span style="font:400 var(--dn-fs-xs) system-ui;color:var(--text-4)" id="stan-sprawy-data"></span>
        </div>
        <div class="card-body" id="stan-sprawy-tresc" style="min-height:60px;white-space:pre-wrap;font:400 var(--dn-fs-base)/1.75 system-ui;color:var(--text)">Ładowanie…</div>
      `;
    }
    loadStanSprawy();
  }

  // ── Markdown → estetyczny HTML dla panelu stanu sprawy ──
  function stanMdToHtml(md){
    const e = s => String(s==null?'':s).replace(/[&<>"]/g, ch=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[ch]));
    // 1. Odfiltruj linie techniczne
    const lines = String(md||'').split(/\r?\n/).filter(raw => {
      const l = raw.trim();
      if(/^#\s*Danaco Core/i.test(l)) return false;
      if(/^\*\*(Wygenerowano|Sprawa|Klient|Strona przeciwna|Forum|Reżim|Etap)[:*]/i.test(l)) return false;
      if(/preset:|zlecenie HUB|job_|runtime|wątek rejestru/i.test(l)) return false;
      if(/^-{3,}$/.test(l)) return false;
      return true;
    });
    // 2. Podziel na sekcje po nagłówkach ##
    const sectionRx = /^#{1,3}\s*(?:\d+\.\s*)?(.+)$/;
    const sections = [];
    let cur = null;
    for(const raw of lines){
      const m = raw.match(sectionRx);
      if(m){ cur={head:m[1].trim(), body:[]}; sections.push(cur); }
      else if(cur){ cur.body.push(raw); }
      else { if(!sections.length) sections.push({head:null,body:[]}); sections[0].body.push(raw); }
    }
    // 3. Kolor sekcji — "Czeka na decyzję" = amber, "Ocena ryzyka/WYSOK" = red, rest = gold
    function sectionColor(head){
      if(!head) return null;
      const h = head.toLowerCase();
      if(/czeka|decyzj|operator/.test(h)) return '#c47c00';
      if(/ryzyko|ocena|prognoz/.test(h)) return '#a04040';
      if(/nastepn|krok|rekomend/.test(h)) return '#2d6a4f';
      return null;
    }
    // 4. Renderuj inline markdown w treści
    function renderBody(bodyLines){
      const raw2 = bodyLines.join('\n');
      let t = e(raw2);
      t = t
        .replace(/\*\*([^*]+)\*\*/g,'<strong>$1</strong>')
        .replace(/`([^`]+)`/g,'<code style="background:var(--gold-ghost,#f6efe0);padding:1px 5px;border-radius:var(--dn-r-xs);font:500 var(--dn-fs-sm) monospace">$1</code>')
        .replace(/^\s*[-•]\s+(.+)$/gm,'<div style="display:flex;gap:8px;margin:3px 0"><span style="color:var(--gold,#aa8748);flex-shrink:0">▸</span><span>$1</span></div>');
      return t.split(/\n{2,}/).map(b=>{
        b=b.trim(); if(!b) return '';
        if(b.startsWith('<div')) return b;
        return '<div style="margin:3px 0">'+b.replace(/\n/g,'<br>')+'</div>';
      }).filter(Boolean).join('');
    }
    // 5. Złóż sekcje w HTML
    return sections.map(({head, body})=>{
      const content = renderBody(body);
      if(!head && !content) return '';
      if(!head) return '<div style="font:400 var(--dn-fs-base)/1.7 system-ui;color:var(--text);margin-bottom:8px">'+content+'</div>';
      const col = sectionColor(head) || 'var(--gold-dark,#8a6a33)';
      const borderCol = sectionColor(head) || 'var(--gold,#aa8748)';
      return `<div style="border-left:3px solid ${borderCol};padding:10px 14px;margin:10px 0;background:var(--surface,#f8f7f4);border-radius:0 var(--dn-r-sm) var(--dn-r-sm) 0">
        <div style="font:700 var(--dn-fs-xs) system-ui;color:${col};text-transform:uppercase;letter-spacing:1.2px;margin-bottom:${content?'6px':'0'}">${e(head)}</div>
        ${content ? '<div style="font:400 var(--dn-fs-base)/1.65 system-ui;color:var(--text)">'+content+'</div>' : ''}
      </div>`;
    }).join('');
  }

  // Silnik 'opis_pulpit' bywa STRUKTURĄ (dict: tytul/etap/stan_faktyczny/zarzuty/
  // najblizszy_termin/co_czeka_na_operatora/rekomendowane_kroki...), a render oczekuje
  // markdownu. Ten konwerter mapuje znane klucze na czytelny brief; nieznane też pokazuje.
  function stanObiektToMd(op){
    if(!op || typeof op !== 'object') return '';
    const ETYK = {
      etap:'Etap', rezim:'Reżim',
      stan_faktyczny:'Gdzie jesteśmy', gdzie_jestesmy:'Gdzie jesteśmy', podsumowanie:'Gdzie jesteśmy',
      przedmiot:'Przedmiot', rola_klienta:'Rola klienta', klient:'Klient',
      strona_przeciwna:'Strona przeciwna', organ_prokuratura:'Organ', sad:'Sąd', pelnomocnik:'Pełnomocnik',
      ostatnio:'Ostatnio', ostatnie_zdarzenia:'Ostatnio',
      zarzuty_zazalenia:'Zarzuty', zarzuty:'Zarzuty', kluczowe_dowody:'Kluczowe dowody', dowody:'Kluczowe dowody',
      najblizszy_termin:'Najbliższy termin', terminy:'Terminy',
      co_czeka_na_operatora:'Czeka na Twoją decyzję', czeka_na_decyzje:'Czeka na Twoją decyzję', czeka:'Czeka na Twoją decyzję',
      rekomendowane_kroki:'Następne kroki', nastepny_krok:'Następne kroki', nastepne_kroki:'Następne kroki'
    };
    const POMIN = new Set(['dowod_odczytu_akt','zrodlo_dowodu_odczytu','dowod_odczytu','zrodlo','cytat_dowodowy']);
    const fmt = (v) => {
      if(v == null) return '';
      if(Array.isArray(v)) return v.filter(x=>x!=null&&String(x).trim())
        .map(x=>'- '+(x&&typeof x==='object'?Object.values(x).filter(Boolean).join(' · '):String(x))).join('\n');
      if(typeof v === 'object') return Object.entries(v).filter(([,vv])=>vv!=null&&String(vv).trim())
        .map(([kk,vv])=>'**'+String(kk).replace(/_/g,' ')+':** '+vv).join(' · ');
      return String(v);
    };
    const parts = [];
    if(op.tytul) parts.push('# ' + op.tytul);
    const meta = [];
    if(op.etap) meta.push('**Etap:** ' + op.etap);
    if(op.rezim) meta.push('**Reżim:** ' + op.rezim);
    if(meta.length) parts.push(meta.join(' · '));
    const seen = new Set(['tytul','etap','rezim']);
    const emit = (k) => {
      if(seen.has(k) || POMIN.has(k) || k.charAt(0)==='_') return;
      seen.add(k);
      const tekst = fmt(op[k]);
      if(!tekst || !tekst.trim()) return;
      const lab = (k in ETYK) ? ETYK[k] : k.replace(/_/g,' ');
      parts.push((lab ? '## ' + lab + '\n' : '') + tekst);
    };
    ['stan_faktyczny','gdzie_jestesmy','podsumowanie','przedmiot','klient','rola_klienta','strona_przeciwna',
     'organ_prokuratura','sad','pelnomocnik','ostatnio','ostatnie_zdarzenia','zarzuty_zazalenia','zarzuty',
     'kluczowe_dowody','dowody','najblizszy_termin','terminy','co_czeka_na_operatora','czeka_na_decyzje','czeka',
     'rekomendowane_kroki','nastepny_krok','nastepne_kroki'].forEach(emit);
    Object.keys(op).forEach(emit);
    return parts.join('\n\n');
  }

  async function loadStanSprawy(){
    const el = document.getElementById('stan-sprawy-tresc');
    const dEl = document.getElementById('stan-sprawy-data');
    if(!el) return;
    const c = getCurrentCase();
    if(!c){ el.textContent = '—'; return; }
    // PRIORYTET: ręcznie wklejony stan z Claude Desktop (sprawa_dane.stan_sprawy)
    const _vrS = (window.__VAULT_BY_FOLDER && c.folder && window.__VAULT_BY_FOLDER[c.folder]) || c._vault_raw || {};
    const _sdStan = (_vrS.sprawa_dane && _vrS.sprawa_dane.stan_sprawy) || '';
    if(_sdStan && String(_sdStan).trim()){
      el.style.whiteSpace = 'normal';
      el.innerHTML = stanMdToHtml(String(_sdStan));
      if(dEl) dEl.textContent = '· wklejone z Claude';
      return;
    }
    // PRIORYTET 2: deterministyczny „Opis na pulpit" zsynchronizowany przez silnik.
    // Preset 'opis_pulpit' zapisuje vault.cases[].opis_pulpit (sync-back, POLA_SYNC) —
    // to autorytatywne, twarde źródło stanu sprawy i MUSI mieć priorytet nad heurystyką
    // nazwy artefaktu (inaczej przypadkowo/nieaktualnie pasujący artefakt zasłania
    // właściwe źródło). ŚWIEŻE dane: __VAULT_BY_FOLDER jest aktualizowane przez
    // autorefresh, a CURRENT_CASE bywa stary → czytaj opis_pulpit z mapy.
    const _vrStan = (window.__VAULT_BY_FOLDER && c && c.folder && window.__VAULT_BY_FOLDER[c.folder])
                    || c._vault_raw || {};
    const op = c.opis_pulpit || _vrStan.opis_pulpit;
    const opTxt = typeof op === 'string' ? op
      : (op && typeof op === 'object' ? (op.tresc || op.text || op.opis || op.md || op.opis_pulpit || stanObiektToMd(op)) : '');
    if(opTxt && String(opTxt).trim()){
      el.style.whiteSpace = 'normal';
      el.innerHTML = stanMdToHtml(String(opTxt));
      if(dEl) dEl.textContent = '· stan bieżący sprawy';
      return;
    }
    const cid = encodeURIComponent(c.id || c.sygnatura || c.folder || '');
    try {
      const r = await fetch(API + '/api/case/' + cid + '/artefakty', {cache:'no-store'});
      const data = r.ok ? await r.json() : {artefakty:[]};
      // PRIORYTET 3 (fallback, gdy brak opis_pulpit): artefakt stanu. Najpierw po
      // deterministycznym polu kontraktu (a.preset==='stan_sprawy'), a dopiero gdy
      // brak takiego trafienia — po heurystyce nazwy. Heurystyka jest niepewna
      // (dopasowanie po etykiecie, nie po typie), więc oznaczamy jej proweniencję.
      const arts = data.artefakty || [];
      let stan = arts.find(a => a.preset === 'stan_sprawy' || a.typ === 'stan_sprawy');
      let stanZNazwy = false;
      if(!stan || !stan.plik_md){
        const stanH = arts.find(a =>
          /stan[_ -]?sprawy|stan aktualny|brief stanu/i.test((a.agent||'') + ' ' + (a.title||'') + ' ' + (a.preset_label||'')));
        if(stanH && stanH.plik_md){ stan = stanH; stanZNazwy = true; }
      }
      if(!stan || !stan.plik_md){
        el.innerHTML = '<span style="color:var(--text-4)">Brak streszczenia stanu sprawy. Kliknij „Aktualizuj stan" w banerze sprawy — Claude przygotuje krótki brief o aktualnym stanie (etap, ostatnie zdarzenia, terminy, następne kroki) i pojawi się on tutaj.</span>';
        if(dEl) dEl.textContent = '';
        return;
      }
      if(dEl) dEl.textContent = '· ' + String(stan.data_utworzenia || '').replace('T',' ').slice(0,16) + ' · v' + (stan.wersja || '?') + (stanZNazwy ? ' · wg nazwy artefaktu' : '');
      const rr = await fetch(API + '/api/case/' + cid + '/artefakt-file?p=' + encodeURIComponent(stan.plik_md), {cache:'no-store'});
      if(rr.ok){
        el.style.whiteSpace = 'normal';
        el.innerHTML = stanMdToHtml(await rr.text());
      } else {
        el.textContent = 'Błąd odczytu (' + rr.status + ')';
      }
    } catch(e){ el.textContent = 'Błąd: ' + e.message; }
  }

  window.__stanSprawyZlec = function(){
    const c = getCurrentCase();
    const cf = (c && c.folder) || '';
    if(!cf){ toast('Wybierz sprawę.', 'warn'); return; }
    // Jeśli Most bridge już załadowany — użyj go (automatyczna ścieżka)
    if(typeof window.enqueueMostJob === 'function'){
      if(typeof window.enqueueMostJobZUwagami === 'function'){
        window.enqueueMostJobZUwagami(cf, 'stan_sprawy', undefined, false, 'Streszczenie aktualnego stanu sprawy');
      } else {
        window.enqueueMostJob(cf, 'stan_sprawy');
      }
      if(typeof window.mostStartPolling === 'function') window.mostStartPolling();
      return;
    }
    // Most niedostępny — otwórz modal z promptem (copy-paste fallback)
    if(typeof window.__stanSprawyKopiuj === 'function'){
      window.__stanSprawyKopiuj();
    } else {
      toast('Moduł mostu niedostępny — odśwież stronę', 'warn');
    }
  };

  // Wariant kopiuj/wklej dla „Aktualny stan sprawy" — spójny z pozostałymi panelami.
  window.__stanSprawyKopiuj = function(){
    const c = getCurrentCase();
    if(!c){ toast('Wybierz sprawę.', 'warn'); return; }
    const sygn = c.sygnatura || c.folder || '';
    const rodzaj = c.rodzaj || '';
    const etap = c.etap || '';
    const folder = c.folder || sygn;
    const prompt = `Jesteś asystentem prawnym w systemie Danaco HUB. Masz dostęp do MCP danaco-core.
Sprawa: ${sygn}${rodzaj?' | '+rodzaj:''}${etap?' | Etap: '+etap:''}
Folder MCP: ${folder}

━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
KROK 1 — ODCZYT AKT
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
hub_akta_lista(case_folder="${folder}") → dla każdego PDF: tools_pdf_tekst(sciezka="[pełna ścieżka]") — czytaj CAŁOŚĆ.

━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
KROK 2 — ZAPIS BEZPOŚREDNI przez MCP (wykonaj teraz)
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
sprawa_zapisz_sekcje(
  case_folder="${folder}",
  sekcje={
    "sprawa_dane": {
      "stan_sprawy": "[2–4 zdania: gdzie jesteśmy, ostatnie zdarzenia, co czeka na decyzję]",
      "przebieg": [
        {"status": "DONE", "nazwa": "[etap zrealizowany]", "data": "[YYYY-MM-DD]"},
        {"status": "ACT", "nazwa": "[aktualny etap — tylko jeden ACT]", "data": ""},
        {"status": "FUTURE", "nazwa": "[planowany etap]", "data": ""}
      ]
    }
  }
)
Następnie: hub_sync_vault(case_folder="${folder}")
Pola nieustalone z akt — POMIŃ.

━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
KROK 3 — AWARYJNY ZWROT TEKSTU (jeśli KROK 2 nie zadziałał)
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
Zwróć brief aktualnego stanu sprawy w markdown (do wklejenia):

## Stan sprawy
[2–4 zdania: gdzie jesteśmy, ostatnie zdarzenia, co czeka na decyzję]

## Najbliższe terminy
[nadchodzące terminy/deadliny — jeśli brak, napisz „brak"]

## Następne kroki
[rekomendowane działania w kolejności]

Konkretnie i merytorycznie, bez ogólników.`;
    const onPaste = async (txt) => {
      const t = (txt||'').trim();
      if(!t) throw new Error('Wklej brief stanu sprawy.');
      const ok = await window.apiMerge(c.id, { sprawa_dane: { stan_sprawy: t } });
      if(ok === false) throw new Error('Zapis nieudany (tryb DEMO?)');
      if(typeof window.reloadVault === 'function') await window.reloadVault();
      if(typeof loadStanSprawy === 'function') loadStanSprawy();
      toast('Aktualny stan sprawy zapisany', 'ok');
    };
    if(typeof window.__showClaudePromptModal === 'function'){
      window.__showClaudePromptModal('Aktualny stan sprawy', prompt, onPaste);
    } else {
      toast('Modal promptu niedostępny — odśwież stronę.', 'warn');
    }
  };

  // ═════════════════════════════════════════════════════════════
  // 2. AKTA SPRAWY — przycisk analizy ogólnej + analiza per-dokument
  // ═════════════════════════════════════════════════════════════
  function enhanceAkta(){
    const sec = document.getElementById('akta');
    if(!sec) return;
    // Globalny pasek analizy nad listą
    if(!sec.querySelector('.akta-claude-zone')){
      const zone = document.createElement('div');
      zone.className = 'akta-claude-zone';
      zone.style.cssText = 'background:var(--card,#fff);border:1px solid var(--border);border-radius:var(--dn-r-md);padding:16px 20px;margin:14px 0;display:flex;align-items:center;gap:14px;flex-wrap:wrap';
      zone.innerHTML = `
        <div style="flex:1;min-width:240px">
          <div style="font:600 var(--dn-fs-base) system-ui;color:var(--text);margin-bottom:3px">Analiza wszystkich akt przez Claude</div>
          <div style="font:400 var(--dn-fs-sm)/1.5 system-ui;color:var(--text-3)">Claude czyta wszystkie dokumenty sprawy i tworzy streszczenia + ekstrakcję kluczowych faktów. Wyniki trafią automatycznie do Mapy sprawy i Karty kontrolnej.</div>
        </div>
        ${ClaudeBtn('Danaco Diagnostic · Inventarium causae — analiza akt', 'agent-1-mapa',
          'Działasz jako Agent-1 (Inventarium causae) reżimu danaco-core-crs. Masz dostęp do silnika i akt przez MCP danaco-core (katalog główny spraw) — NIE oczekuj treści w prompcie, SAM ją odczytaj. BOOTSTRAP: engine_bootstrap + engine_status. ODCZYT (obowiązkowy): hub_akta_lista katalogu sprawy → dla KAŻDEGO dokumentu tools_pdf_tekst, przeczytaj CAŁĄ treść (skany → run_intake/odczyt wizualny) — ZAKAZ streszczania z nazwy pliku. Na dowód odczytu przy każdym D-XX podaj dosłowny cytat (8-20 słów) z wnętrza; plik nieodczytany oznacz [NIE ODCZYTANO]. Dopiero potem: dla każdego dokumentu streszczenie (do 3 zdań oparte na treści) + kluczowe fakty z pinpointami D-XX/k.NN. DODATKOWO SYNTEZA MIĘDZYDOKUMENTOWA: zestaw treść różnych dokumentów i wyprowadź wnioski niewidoczne w żadnym z osobna (sprzeczności, rozbieżności dat/kwot, fakty przyznane vs kwestionowane, twierdzenia bez dowodu) — min. 5 powiązań ze skutkiem prawnym. LEX przez lex_master_lookup/lex_artykul/lex_wzmocnij. Zwróć w formacie ## DOWODY (D-XX | nazwa | rola dowodowa | „cytat-dowód" | streszczenie), ## STAN_FAKTYCZNY (YYYY-MM-DD | fakt | pinpoint D-XX), ## SYNTEZA_MIEDZYDOKUMENTOWA (Dok.A+Dok.B → wniosek → skutek prawny → podstawa), ## ENTITY_TRACKING, ## TIMELINE_AS_PROOF.')}
      `;
      // Wstaw przed listą dokumentów
      const cont = sec.querySelector('#doc-list-container');
      if(cont) cont.parentElement.insertBefore(zone, cont);
      else sec.appendChild(zone);
      attachClaudeBtns(zone);
    }
    // Per-dokument: trzy akcje Claude (preset 'dokument' DanacoMost):
    // OCR · Streszczenie+klasyfikacja · Analiza dokumentu.
    // Zlecenie trafia do skrzynki _mcp_inbox; wykonuje je Claude (watcher).
    function zlecDokument(docId, akcja){
      const c = getCurrentCase();
      const vc = getVaultCase();
      const doc = vc && (vc.dokumenty||[]).find(d => d.id === docId);
      const nazwa = doc ? (doc.nazwa || doc.plik || docId) : docId;
      const cf = (c && c.folder) || (vc && vc.folder) || '';
      if(!cf){ toast('Wybierz sprawę.', 'warn'); return; }
      const opis = {ocr:'OCR', streszczenie:'streszczenie + klasyfikacja',
                    analiza:'analiza dokumentu'}[akcja] || akcja;
      zMostem('enqueueMostJob', () => {
        if(typeof window.enqueueMostJobZUwagami === 'function'){
          window.enqueueMostJobZUwagami(cf, 'dokument',
            {dokument: docId, nazwa: nazwa, akcja: akcja}, false, opis + ' — ' + nazwa);
        } else {
          window.enqueueMostJob(cf, 'dokument', {dokument: docId, nazwa: nazwa, akcja: akcja});
        }
        if(typeof window.mostStartPolling === 'function') window.mostStartPolling();
      });
    }
    const _s = (p) => `<svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round">${p}</svg>`;
    const dokAkcje = [
      {akcja:'ocr',          ikona:_s('<path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/><line x1="16" y1="13" x2="8" y2="13"/><line x1="16" y1="17" x2="8" y2="17"/>'), tytul:'OCR dokumentu (Claude) — rozpoznanie tekstu skanu', right:128},
      {akcja:'streszczenie', ikona:_s('<line x1="8" y1="6" x2="21" y2="6"/><line x1="8" y1="12" x2="21" y2="12"/><line x1="8" y1="18" x2="21" y2="18"/><line x1="3" y1="6" x2="3.01" y2="6"/><line x1="3" y1="12" x2="3.01" y2="12"/><line x1="3" y1="18" x2="3.01" y2="18"/>'), tytul:'Streszczenie + klasyfikacja dowodowa (Claude)', right:88},
      {akcja:'analiza',      ikona:_s('<circle cx="12" cy="12" r="3"/><line x1="12" y1="2" x2="12" y2="4"/><line x1="12" y1="20" x2="12" y2="22"/><line x1="2" y1="12" x2="4" y2="12"/><line x1="20" y1="12" x2="22" y2="12"/><line x1="4.93" y1="4.93" x2="6.34" y2="6.34"/><line x1="17.66" y1="17.66" x2="19.07" y2="19.07"/><line x1="4.93" y1="19.07" x2="6.34" y2="17.66"/><line x1="17.66" y1="6.34" x2="19.07" y2="4.93"/>'), tytul:'Pełna analiza tego dokumentu (Claude)', right:48},
    ];
    sec.querySelectorAll('.doc-item:not(.has-claude-btn)').forEach(item => {
      item.classList.add('has-claude-btn');
      const onclick = item.getAttribute('onclick') || '';
      const m = /openViewer\('([^']+)'\)/.exec(onclick);
      if(!m) return;
      const docId = m[1];
      dokAkcje.forEach(a => {
        const btn = document.createElement('button');
        btn.className = 'doc-claude-mini';
        btn.title = a.tytul;
        btn.innerHTML = a.ikona;
        btn.style.cssText = 'position:absolute;top:10px;right:' + a.right + 'px;background:none;border:1px solid var(--border);border-radius:var(--dn-r-xs);padding:4px 8px;cursor:pointer;font-size:var(--dn-fs-base);color:var(--text-2);z-index:calc(var(--dn-warstwa-tresc) + 4)';
        btn.onmouseover = () => { btn.style.background='var(--gold-ghost)'; };
        btn.onmouseout = () => { btn.style.background='none'; };
        btn.onclick = (ev) => { ev.stopPropagation(); zlecDokument(docId, a.akcja); };
        item.appendChild(btn);
      });
      if(getComputedStyle(item).position === 'static') item.style.position = 'relative';
    });
  }

  // ═════════════════════════════════════════════════════════════
  // 3. PISMA PROCESOWE
  // ═════════════════════════════════════════════════════════════
  function renderPismaProcesowe(){
    const sec = document.getElementById('pisma-sprawy');
    if(!sec) return;
    const vc = getVaultCase();
    const pisma = (vc && vc.pisma) || [];
    const c = getCurrentCase();
    if(!c){ sec.innerHTML = '<div style="padding:40px;text-align:center;color:var(--text-4)">Wybierz sprawę.</div>'; return; }

    sec.innerHTML = `
      <div class="section-label">Pisma procesowe — sprawa ${esc(c.sygnatura||c.folder)}</div>
      <div style="background:var(--gold-ghost,#f7f5f0);border:1px solid var(--gold,#aa8748);border-radius:var(--dn-r-md);padding:18px 22px;margin:16px 0">
        <div style="font:600 var(--dn-fs-base) system-ui;color:var(--text);margin-bottom:6px;display:flex;align-items:center;gap:7px"><svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="3"/><line x1="12" y1="2" x2="12" y2="4"/><line x1="12" y1="20" x2="12" y2="22"/><line x1="2" y1="12" x2="4" y2="12"/><line x1="20" y1="12" x2="22" y2="12"/><line x1="4.93" y1="4.93" x2="6.34" y2="6.34"/><line x1="17.66" y1="17.66" x2="19.07" y2="19.07"/><line x1="4.93" y1="19.07" x2="6.34" y2="17.66"/><line x1="17.66" y1="6.34" x2="19.07" y2="4.93"/></svg>Przygotuj pismo procesowe</div>
        <div style="font:400 var(--dn-fs-base)/1.5 system-ui;color:var(--text-2);margin-bottom:12px">Opisz jakie pismo Claude ma przygotować dla tej sprawy (rodzaj pisma, kluczowe zarzuty/żądania, kontekst). Zlecenie trafia do skrzynki Danaco Most — Claude przygotuje <b>brief</b> i zatrzyma się do Twojej akceptacji (punkt kontrolny). Brief i pismo odbierzesz w panelu „Briefy i pisma od Claude" poniżej.</div>
        <textarea id="pismo-instrukcja" placeholder="np. Apelacja od wyroku I instancji z 22.04.2026 — kluczowe zarzuty: art. 410 KPK (pominięcie zaświadczenia mBank D-11), art. 201 KPK (wadliwa opinia biegłego). Strategia A — uchylenie i uniewinnienie." style="width:100%;min-height:90px;padding:10px 14px;border:1px solid var(--border);border-radius:var(--dn-r-xs);font:400 var(--dn-fs-base) system-ui;resize:vertical;background:var(--card)"></textarea>
        <div style="margin-top:10px">
          <button class="claude-btn-pismo" style="display:inline-flex;align-items:center;gap:8px;padding:10px 18px;background:var(--forest-2,#1A4D2E);color:var(--text-inv,#fff);border:none;border-radius:var(--dn-r-sm);cursor:pointer;font:600 var(--dn-fs-base) system-ui"><svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><line x1="22" y1="2" x2="11" y2="13"/><polygon points="22 2 15 22 11 13 2 9 22 2"/></svg>Wywołaj Claude do przygotowania pisma</button>
        </div>
      </div>
      <div style="background:var(--card);border:1px solid var(--border);border-radius:var(--dn-r-md);padding:18px 22px">
        <div style="font:600 var(--dn-fs-base) system-ui;color:var(--text);margin-bottom:14px">Pisma wytworzone w sprawie (${pisma.length})</div>
        ${pisma.length ? pisma.slice().reverse().map(p => {
          const tytul = esc(p.tytul || p.typ || 'Pismo procesowe');
          const data = esc(p.data || '');
          const status = esc(p.status || 'draft');
          return `<div style="padding:14px;border:1px solid var(--border-subtle);border-radius:var(--dn-r-sm);margin:8px 0;display:flex;justify-content:space-between;align-items:flex-start;gap:14px;flex-wrap:wrap">
            <div style="flex:1;min-width:200px">
              <div style="font:600 var(--dn-fs-base) system-ui;color:var(--text)">${tytul}</div>
              <div style="font:400 var(--dn-fs-sm) system-ui;color:var(--text-3);margin-top:4px">${data} · ${status}${p.zrodlo?' · '+esc(p.zrodlo):''}</div>
            </div>
            <div style="display:flex;gap:6px;flex-wrap:wrap">
              <a class="btn gold sm" href="/api/case/${encodeURIComponent(c.id)}/pismo/${encodeURIComponent(p.id)}/docx" target="_blank">DOCX</a>
              <button class="btn ghost sm" onclick="window.__caseDelPismo&&window.__caseDelPismo('${jsA(p.id)}')">Usuń</button>
            </div>
          </div>`;
        }).join('') : '<div style="padding:24px;text-align:center;color:var(--text-4);font:400 var(--dn-fs-base) system-ui">Brak pism. Użyj przycisku powyżej żeby Claude przygotował pismo.</div>'}
      </div>
    `;
    const btnP = sec.querySelector('.claude-btn-pismo');
    if(btnP) btnP.onclick = () => {
      const instr = document.getElementById('pismo-instrukcja');
      const tresc = instr ? instr.value.trim() : '';
      if(!tresc){ toast('Najpierw opisz jakie pismo Claude ma przygotować','warn'); instr && instr.focus(); return; }
      // Konkretne zlecenie operatora → preset 'pismo' z punktem kontrolnym briefu;
      // dialog dodaje moduły, warstwę językową i uwagi.
      zMostem('enqueueMostJob', () => {
        if(typeof window.enqueueMostJobZUwagami === 'function'){
          window.enqueueMostJobZUwagami(c.folder, 'pismo', {zlecenie: tresc}, true, 'Pismo procesowe — brief → akceptacja');
        } else {
          window.enqueueMostJob(c.folder, 'pismo', {zlecenie: tresc}, true);
        }
        instr.value = '';
        if(typeof window.mostStartPolling === 'function') window.mostStartPolling();
      });
    };
    renderBriefyPisma(sec);
  }

  // ── Briefy i pisma od Claude: podgląd + adnotacje + akceptacja/korekty ──
  function renderBriefyPisma(sec){
    let panel = document.getElementById('pisma-briefy-panel');
    if(!panel){
      panel = document.createElement('div');
      panel.id = 'pisma-briefy-panel';
      panel.style.cssText = 'background:var(--card);border:1px solid var(--border);border-radius:var(--dn-r-md);padding:18px 22px;margin:14px 0';
      sec.appendChild(panel);
    }
    panel.innerHTML = `
      <div style="display:flex;justify-content:space-between;align-items:center;gap:12px;flex-wrap:wrap;margin-bottom:6px">
        <div style="font:600 var(--dn-fs-base) system-ui;color:var(--text)">Briefy i pisma od Claude</div>
        <button onclick="window.__pismaBriefyOdswiez&&window.__pismaBriefyOdswiez()" style="border:1px solid var(--border);border-radius:var(--dn-r-xs);padding:6px 12px;cursor:pointer;font:400 var(--dn-fs-sm) system-ui;background:none">↻ Odśwież</button>
      </div>
      <div style="font:400 var(--dn-fs-sm)/1.5 system-ui;color:var(--text-3);margin-bottom:10px">Kliknij dokument, aby otworzyć go w trybie przeglądu: zaznacz fragment i kliknij „Oznacz korektę" albo dopisuj własne uwagi wprost w treści — Twoje adnotacje zostaną przekazane Claude jako wiążące korekty.</div>
      <div id="pisma-briefy-lista" style="font:400 var(--dn-fs-base) system-ui;color:var(--text-3)">Ładowanie…</div>
      <div id="pisma-brief-edytor" style="display:none;margin-top:12px;border:2px solid var(--gold,#aa8748);border-radius:var(--dn-r-md);background:var(--surface)">
        <div style="display:flex;justify-content:space-between;align-items:center;gap:10px;flex-wrap:wrap;padding:10px 14px;border-bottom:1px solid var(--border)">
          <div id="pisma-brief-tytul" style="font:600 var(--dn-fs-base) system-ui;color:var(--gold-dark)"></div>
          <div style="display:flex;gap:6px;flex-wrap:wrap">
            <button onclick="window.__briefOznaczKorekte()" style="background:var(--red,#a04040);color:var(--text-inv,#fff);border:none;border-radius:var(--dn-r-xs);padding:7px 12px;cursor:pointer;font:600 var(--dn-fs-sm) system-ui">Oznacz korektę (zaznaczenie)</button>
            <button onclick="window.__briefAkceptuj()" style="background:var(--forest-2,#1A4D2E);color:var(--text-inv,#fff);border:none;border-radius:var(--dn-r-xs);padding:7px 12px;cursor:pointer;font:600 var(--dn-fs-sm) system-ui">✓ Akceptuję brief → pismo</button>
            <button onclick="window.__briefWyslijKorekty()" style="background:var(--steel,#4A7090);color:var(--text-inv,#fff);border:none;border-radius:var(--dn-r-xs);padding:7px 12px;cursor:pointer;font:600 var(--dn-fs-sm) system-ui">Wyślij korekty do Claude</button>
            <button onclick="document.getElementById('pisma-brief-edytor').style.display='none'" style="background:none;border:1px solid var(--border);border-radius:var(--dn-r-xs);padding:7px 10px;cursor:pointer;font:400 var(--dn-fs-sm) system-ui">✕</button>
          </div>
        </div>
        <div style="padding:4px 14px 0;font:400 var(--dn-fs-xs) system-ui;color:var(--text-3)">Wpisywany tekst i oznaczenia w kolorze czerwonym = korekty operatora. Treść oryginału możesz swobodnie adnotować — oryginalny plik pozostaje nienaruszony.</div>
        <div id="pisma-brief-tresc" contenteditable="true" spellcheck="false" style="padding:14px 18px;max-height:560px;overflow:auto;font:400 var(--dn-fs-base)/1.7 system-ui;color:var(--text);white-space:pre-wrap;outline:none"></div>
      </div>
    `;
    loadBriefyPismaLista();
  }

  async function loadBriefyPismaLista(){
    const el = document.getElementById('pisma-briefy-lista');
    if(!el) return;
    const c = getCurrentCase();
    if(!c){ el.textContent = '—'; return; }
    const cid = encodeURIComponent(c.id || c.sygnatura || c.folder || '');
    try {
      const r = await fetch(API + '/api/case/' + cid + '/artefakty', {cache:'no-store'});
      const data = r.ok ? await r.json() : {artefakty:[]};
      const items = (data.artefakty || []).slice(0, 20);
      if(!items.length){
        el.innerHTML = '<div style="padding:14px;text-align:center;color:var(--text-4)">Brak opracowań. Zleć pismo powyżej — brief pojawi się tutaj.</div>';
        return;
      }
      el.innerHTML = items.map(a => {
        const jestBrief = /brief/i.test((a.title||'') + ' ' + (a.agent||'') + ' ' + (a.preset_label||''));
        const jestPismo = /pismo|draft|apelacj|pozew|zazalen|wniosek/i.test((a.title||'') + ' ' + (a.agent||''));
        const _ic = (p) => `<svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" style="vertical-align:-2px;margin-right:4px">${p}</svg>`;
        const ikona = jestBrief
          ? _ic('<rect x="9" y="2" width="6" height="4" rx="1"/><path d="M17 4h2a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h2"/><line x1="9" y1="12" x2="15" y2="12"/><line x1="9" y1="16" x2="13" y2="16"/>')
          : jestPismo
          ? _ic('<path d="M12 20h9"/><path d="M16.5 3.5a2.12 2.12 0 0 1 3 3L7 19l-4 1 1-4 12.5-12.5z"/>')
          : _ic('<path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/><line x1="16" y1="13" x2="8" y2="13"/><line x1="16" y1="17" x2="8" y2="17"/>');
        const label = esc(a.title || a.preset_label || a.agent || 'Opracowanie');
        const dataStr = (a.data_utworzenia||'').slice(0,16).replace('T',' ');
        const wersja = a.wersja ? `<span style="background:var(--gold-light,#f5eed4);color:var(--gold-dark,#7a5c1e);border-radius:var(--dn-r-xs);padding:1px 6px;font:600 var(--dn-fs-xs) system-ui">v${a.wersja}</span>` : '';
        const mdBtn = a.plik_md ? `<button onclick="window.__briefOtworz('${jsA(a.plik_md)}','${jsA((a.title||a.agent||'').replace(/'/g,''))}');return false" style="border:1px solid var(--gold,#aa8748);background:transparent;color:var(--gold-dark,#7a5c1e);border-radius:var(--dn-r-xs);padding:3px 9px;font:600 var(--dn-fs-xs) system-ui;cursor:pointer">Podgląd</button>` : '';
        const docxBtn = a.plik_docx ? `<a href="${API}/api/case/${cid}/artefakt-file?p=${encodeURIComponent(a.plik_docx)}" style="border:1px solid var(--border,#ddd);background:transparent;color:var(--text-2);border-radius:var(--dn-r-xs);padding:3px 9px;font:500 var(--dn-fs-xs) system-ui;text-decoration:none;display:inline-block">DOCX</a>` : '';
        // Preferuj realny zapisany PDF (a.plik_pdf) serwowany przez /artefakt-file —
        // działa bez LibreOffice i obejmuje artefakty PDF-only. Dopiero w fallbacku
        // (jest tylko DOCX) użyj konwersji on-demand /artefakt-pdf?p=<docx>.
        const pdfHref = a.plik_pdf
          ? `${API}/api/case/${cid}/artefakt-file?p=${encodeURIComponent(a.plik_pdf)}`
          : (a.plik_docx ? `${API}/api/case/${cid}/artefakt-pdf?p=${encodeURIComponent(a.plik_docx)}` : '');
        const pdfBtn  = pdfHref ? `<a href="${pdfHref}" style="border:1px solid var(--border,#ddd);background:transparent;color:var(--text-2);border-radius:var(--dn-r-xs);padding:3px 9px;font:500 var(--dn-fs-xs) system-ui;text-decoration:none;display:inline-block">PDF</a>` : '';
        // audyt v2 #19: eksporty silnika mają plik_*=None i wypełnioną sciezka
        // (_zrodlo='silnik') → przycisk podglądu z /canvas-file?f=<basename>.
        const _basename19 = (p) => String(p||'').replace(/\\/g,'/').split('/').pop();
        const canvasName = (!a.plik_md && !a.plik_docx && !a.plik_pdf && (a.sciezka || a._zrodlo === 'silnik')) ? _basename19(a.sciezka) : '';
        const canvasBtn = canvasName ? `<a href="${API}/api/case/${cid}/canvas-file?f=${encodeURIComponent(canvasName)}" style="border:1px solid var(--gold,#aa8748);background:transparent;color:var(--gold-dark,#7a5c1e);border-radius:var(--dn-r-xs);padding:3px 9px;font:600 var(--dn-fs-xs) system-ui;text-decoration:none;display:inline-block">Podgląd</a>` : '';
        const delStem = esc(a.plik_md||a.plik_docx||a.plik_pdf||a.sciezka||'');
        const delBtn  = delStem ? `<button onclick="window.__briefArtefaktUsun&&window.__briefArtefaktUsun('${delStem}');return false" title="Usuń artefakt" style="border:1px solid rgba(160,64,64,.3);background:transparent;color:var(--red,#a04040);border-radius:var(--dn-r-xs);padding:3px 7px;font:500 var(--dn-fs-xs) system-ui;cursor:pointer"><svg viewBox='0 0 24 24' width='12' height='12' fill='none' stroke='currentColor' stroke-width='2' stroke-linecap='round' stroke-linejoin='round'><polyline points='3 6 5 6 21 6'/><path d='M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2'/></svg></button>` : '';
        return `<div style="padding:11px 14px;border-left:3px solid var(--gold,#aa8748);background:var(--surface);border-radius:0 var(--dn-r-sm) var(--dn-r-sm) 0;margin:6px 0;display:flex;justify-content:space-between;align-items:flex-start;gap:10px">
          <div style="min-width:0;flex:1">
            <div style="font:600 var(--dn-fs-base) var(--ff,system-ui);color:var(--text);margin-bottom:4px">${ikona}${label}</div>
            <div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap">${wersja}<span style="font:400 var(--dn-fs-xs) system-ui;color:var(--text-4)">${esc(a.agent||'')}</span>${dataStr ? `<span style="font:400 var(--dn-fs-xs) system-ui;color:var(--text-4)">· ${dataStr}</span>` : ''}</div>
          </div>
          <div style="display:flex;gap:5px;align-items:center;flex-shrink:0">${mdBtn}${docxBtn}${pdfBtn}${canvasBtn}${delBtn}</div>
        </div>`;
      }).join('');
    } catch(e){
      el.innerHTML = '<span style="color:var(--red,#a04040)">Błąd: ' + esc(e.message) + '</span>';
    }
  }
  window.__pismaBriefyOdswiez = loadBriefyPismaLista;

  window.__briefArtefaktUsun = async function(stem){
    if(!stem || !confirm('Usunąć artefakt?\nZostaną usunięte pliki MD + DOCX + JSON.')) return;
    const c = getCurrentCase(); if(!c) return;
    const cid = encodeURIComponent(c.id||c.sygnatura||c.folder||'');
    try {
      const r = await fetch(API+'/api/case/'+cid+'/artefakt?p='+encodeURIComponent(stem),{method:'DELETE'});
      if(r.ok){ toast('Artefakt usunięty','ok'); loadBriefyPismaLista(); }
      else { toast('Błąd usuwania artefaktu','warn'); }
    } catch(e){ toast('Błąd: '+e.message,'warn'); }
  };

  let _briefOtwartyTytul = '';
  window.__briefOtworz = async function(rel, tytul){
    const c = getCurrentCase();
    if(!c) return;
    const cid = encodeURIComponent(c.id || c.sygnatura || c.folder || '');
    const wrap = document.getElementById('pisma-brief-edytor');
    const tEl = document.getElementById('pisma-brief-tytul');
    const cEl = document.getElementById('pisma-brief-tresc');
    if(!wrap || !cEl) return;
    _briefOtwartyTytul = tytul || rel;
    tEl.textContent = _briefOtwartyTytul;
    cEl.innerHTML = '<span style="color:var(--text-4)">Ładowanie…</span>';
    wrap.style.display = 'block';
    try {
      const r = await fetch(API + '/api/case/' + cid + '/artefakt-file?p=' + encodeURIComponent(rel), {cache:'no-store'});
      if(r.ok){
        const txt = await r.text();
        // Renderuj markdown jeśli treść wygląda jak markdown (ma nagłówki/listy)
        const hasMd = /^#{1,3}\s|^\*\*|^- |\*\*[^*]+\*\*/m.test(txt);
        if(hasMd){ cEl.style.whiteSpace = 'normal'; cEl.innerHTML = stanMdToHtml(txt); }
        else { cEl.style.whiteSpace = 'pre-wrap'; cEl.textContent = txt; }
      } else {
        cEl.textContent = 'Błąd odczytu (' + r.status + ')';
      }
      wrap.scrollIntoView({behavior:'smooth', block:'start'});
    } catch(e){ cEl.textContent = 'Błąd: ' + e.message; }
  };

  // Oznacz zaznaczony fragment jako korektę (czerwony, pogrubiony).
  window.__briefOznaczKorekte = function(){
    const cEl = document.getElementById('pisma-brief-tresc');
    if(!cEl) return;
    cEl.focus();
    try {
      document.execCommand('styleWithCSS', false, true);
      document.execCommand('foreColor', false, '#c01515');
      document.execCommand('bold', false, null);
    } catch(e){ toast('Zaznacz najpierw fragment tekstu.', 'warn'); }
  };

  // Serializacja adnotacji: czerwone fragmenty → [KOREKTA OPERATORA: …]
  function briefKorektyTekst(){
    const cEl = document.getElementById('pisma-brief-tresc');
    if(!cEl) return {pelny:'', korekty:[]};
    const klon = cEl.cloneNode(true);
    const korekty = [];
    klon.querySelectorAll('span,font,b,strong,i,em,div,p').forEach(n => {
      const kolor = (n.style && n.style.color) || n.getAttribute && (n.getAttribute('color') || '');
      const czerwony = /c01515|rgb\(192,\s*21,\s*21\)|^red$/i.test(String(kolor));
      if(czerwony && n.textContent.trim()){
        korekty.push(n.textContent.trim());
        n.textContent = ' [KOREKTA OPERATORA: ' + n.textContent.trim() + '] ';
      }
    });
    return {pelny: klon.innerText, korekty: korekty};
  }

  window.__briefAkceptuj = function(){
    const c = getCurrentCase();
    const cf = (c && c.folder) || '';
    if(!cf){ toast('Wybierz sprawę.', 'warn'); return; }
    const {korekty} = briefKorektyTekst();
    const par = {};
    if(korekty.length) par.korekty = korekty;
    zMostem('enqueueMostJob', function(fn){ fn(cf, 'akcept_brief', par); });
    toast('Akceptacja briefu w skrzynce' + (korekty.length ? ' (z ' + korekty.length + ' korektami)' : '') + ' — Claude redaguje pełne pismo.', 'ok');
    if(typeof window.mostStartPolling === 'function') window.mostStartPolling();
  };

  window.__briefWyslijKorekty = function(){
    const c = getCurrentCase();
    const cf = (c && c.folder) || '';
    if(!cf){ toast('Wybierz sprawę.', 'warn'); return; }
    const {pelny, korekty} = briefKorektyTekst();
    if(!korekty.length){ toast('Brak oznaczonych korekt — zaznacz fragment i kliknij „Oznacz korektę" albo dopisz uwagi i oznacz je.', 'warn'); return; }
    const tresc = 'KOREKTY OPERATORA do dokumentu „' + _briefOtwartyTytul + '". ' +
      'Wykonaj WSZYSTKIE poprawki oznaczone znacznikami [KOREKTA OPERATORA: …] w poniższej treści ' +
      'i zapisz poprawioną wersję dokumentu jako nowy artefakt sprawy (ta sama struktura, wyższa wersja):\n\n' + pelny;
    zMostem('enqueueMostJob', function(fn){ fn(cf, 'zlecenie', {tresc: tresc}); });
    toast('Korekty (' + korekty.length + ') w skrzynce Danaco Most — Claude przygotuje poprawioną wersję.', 'ok');
    if(typeof window.mostStartPolling === 'function') window.mostStartPolling();
  };

  window.__caseDelPismo = async function(pid){
    if(!confirm('Usunąć pismo '+pid+'?')) return;
    const c = getCurrentCase(); const vc = getVaultCase();
    if(!c || !vc) return;
    const arr = (vc.pisma||[]).filter(p => p.id !== pid);
    await apiMerge(c.id, {pisma: arr});
    await reloadVault();
    renderPismaProcesowe();
  };

  // ═════════════════════════════════════════════════════════════
  // 4. MAPA SPRAWY
  // ═════════════════════════════════════════════════════════════
  function renderMapaSprawy(){
    const sec = document.getElementById('mapa');
    if(!sec) return;
    const c = getCurrentCase(); const vc = getVaultCase();
    if(!c){ sec.innerHTML = '<div style="padding:40px;text-align:center">Wybierz sprawę.</div>'; return; }
    // Gatowanie na TREŚĆ, nie truthiness (W-degradacja-output-4): tablica scaffoldów
    // [{},{}] albo „pending" nie może renderować się jako gotowa Mapa sprawy —
    // pusta-ale-truthy zawartość ma dawać uczciwy stan „Mapa sprawy pusta".
    const sfR = (vc && vc.stan_faktyczny);
    const zarR = (vc && vc.zarzuty);
    const rekR = (vc && vc.rekomendacja);
    const sf = (Array.isArray(sfR) && _maTresc(sfR)) ? sfR : [];
    const zar = (Array.isArray(zarR) && _maTresc(zarR)) ? zarR : [];
    const rek = _maTresc(rekR) ? _naTekst(rekR) : '';
    sec.innerHTML = `
      <div class="section-label">Mapa sprawy — ${esc(c.sygnatura||c.folder)}</div>
      <div style="background:var(--gold-ghost,#f7f5f0);border:1px solid var(--gold,#aa8748);border-radius:var(--dn-r-md);padding:16px 20px;margin:16px 0;display:flex;align-items:center;justify-content:space-between;gap:14px;flex-wrap:wrap">
        <div style="flex:1;min-width:240px">
          <div style="font:600 var(--dn-fs-base) system-ui;color:var(--text);margin-bottom:4px">Mapa sprawy — Danaco Diagnostic</div>
          <div style="font:500 var(--dn-fs-xs)/1.4 system-ui;color:var(--gold-dark);margin-bottom:4px">Inventarium causae</div>
          <div style="font:400 var(--dn-fs-sm)/1.5 system-ui;color:var(--text-3)">Wywołuje Danaco Diagnostic silnika danaco-core-crs 7.0: identyfikacja stron · kalendarium · entity tracking · timeline as proof · stan faktyczny z pinpointami.</div>
        </div>
        ${ClaudeBtn('Danaco Diagnostic · Inventarium causae — Mapa sprawy', 'agent-1-mapa',
          'Wykonaj pełną MAPĘ SPRAWY zgodnie z protokołem Agent-1 Inventarium causae (danaco-core-crs 7.0). Zwróć sekcje: ## IDENTYFIKACJA, ## STAN_FAKTYCZNY (lista YYYY-MM-DD | fakt | D-XX), ## KALENDARIUM, ## ENTITY_TRACKING, ## TIMELINE_AS_PROOF, ## ZARZUTY (numerowane z podstawą prawną), ## DOWODY KLUCZOWE, ## REKOMENDACJA.')}
      </div>
      ${sf.length ? `<div style="background:var(--card);border:1px solid var(--border);border-radius:var(--dn-r-md);padding:18px 22px;margin:14px 0">
        <h3 style="font:500 var(--dn-fs-lg) 'Cormorant Garamond',Georgia,serif;margin-bottom:12px">Stan faktyczny (${sf.length})</h3>
        <table style="width:100%;border-collapse:collapse">${sf.map(x => `<tr><td style="padding:6px 10px;border-bottom:1px solid var(--border-subtle);font:500 var(--dn-fs-sm) 'JetBrains Mono',monospace;color:var(--text-3);white-space:nowrap;width:110px">${esc(x.data||'—')}</td><td style="padding:6px 10px;border-bottom:1px solid var(--border-subtle);font-size:var(--dn-fs-base)">${esc(x.fakt||'')}${x.pinpoint?' <span style="color:var(--gold-dark);font-weight:600;font-size:var(--dn-fs-xs);font-family:JetBrains Mono,monospace">'+esc(x.pinpoint)+'</span>':''}</td></tr>`).join('')}</table>
      </div>` : ''}
      ${zar.length ? `<div style="background:var(--card);border:1px solid var(--border);border-radius:var(--dn-r-md);padding:18px 22px;margin:14px 0">
        <h3 style="font:500 var(--dn-fs-lg) 'Cormorant Garamond',Georgia,serif;margin-bottom:12px">Zarzuty (${zar.length})</h3>
        ${zar.map(z => `<div style="padding:12px 14px;background:var(--gold-ghost);border-left:3px solid var(--gold);border-radius:0 var(--dn-r-xs) var(--dn-r-xs) 0;margin:8px 0"><div style="font:600 var(--dn-fs-sm) system-ui;color:var(--gold-dark);margin-bottom:3px">Zarzut ${esc(String(z.nr||'?'))}${z.podstawa?' · '+esc(z.podstawa):''}</div><div style="font:400 var(--dn-fs-base) system-ui">${esc(z.tresc||'')}</div></div>`).join('')}
      </div>` : ''}
      ${rek ? `<div style="background:var(--card);border:1px solid var(--border);border-radius:var(--dn-r-md);padding:18px 22px;margin:14px 0">
        <h3 style="font:500 var(--dn-fs-lg) 'Cormorant Garamond',Georgia,serif;margin-bottom:8px">Rekomendacja</h3>
        <div style="font:400 var(--dn-fs-base)/1.6 system-ui;color:var(--text)">${esc(rek)}</div>
      </div>` : ''}
      ${!sf.length && !zar.length && !rek ? '<div style="padding:32px;text-align:center;color:var(--text-4);font:400 var(--dn-fs-base) system-ui">Mapa sprawy pusta. Wywołaj Claude przyciskiem powyżej, pobierz artefakt z Pobrane, zaimportuj.</div>' : ''}
    `;
    attachClaudeBtns(sec);
  }

  // ═════════════════════════════════════════════════════════════
  // 5. KARTA KONTROLNA
  // ═════════════════════════════════════════════════════════════
  function renderKartaKontrolna(){
    const sec = document.getElementById('karta');
    if(!sec) return;
    const c = getCurrentCase(); const vc = getVaultCase();
    if(!c){ sec.innerHTML = '<div style="padding:40px;text-align:center">Wybierz sprawę.</div>'; return; }
    const kk = (vc && vc.karta_kompletnosc) || '';
    const braki = (vc && vc.braki_akt) || [];
    sec.innerHTML = `
      <div class="section-label">Karta kontrolna teczki — ${esc(c.sygnatura||c.folder)}</div>
      <div style="background:var(--gold-ghost,#f7f5f0);border:1px solid var(--gold,#aa8748);border-radius:var(--dn-r-md);padding:16px 20px;margin:16px 0;display:flex;align-items:center;justify-content:space-between;gap:14px;flex-wrap:wrap">
        <div style="flex:1;min-width:240px">
          <div style="font:600 var(--dn-fs-base) system-ui;color:var(--text);margin-bottom:4px">Karta kontrolna — Danaco Gate</div>
          <div style="font:500 var(--dn-fs-xs)/1.4 system-ui;color:var(--gold-dark);margin-bottom:4px">Custos qualitatis · danaco-core-crs</div>
          <div style="font:400 var(--dn-fs-sm)/1.5 system-ui;color:var(--text-3)">Claude sprawdza kompletność akt, identyfikuje braki, listuje dowody zabezpieczone i pisma w drodze. Wynik trafia tutaj automatycznie.</div>
        </div>
        ${ClaudeBtn('Danaco Gate · Custos qualitatis — Karta kontrolna', 'agent-1-karta',
          'Wykonaj KARTĘ KONTROLNĄ TECZKI zgodnie z Agent-1 (danaco-core-crs). Zwróć sekcje: ## KARTA_KOMPLETNOSC (ocena stanu akt — 11 elementów obligatoryjnych), ## BRAKI_AKT (lista co brakuje + konkretna ścieżka uzupełnienia), ## DOWODY_ZABEZPIECZONE, ## PISMA_W_DRODZE, ## REKOMENDACJA_AKT.')}
      </div>
      ${kk ? `<div style="background:var(--card);border:1px solid var(--border);border-radius:var(--dn-r-md);padding:18px 22px;margin:14px 0">
        <h3 style="font:500 var(--dn-fs-lg) 'Cormorant Garamond',Georgia,serif;margin-bottom:8px">Ocena kompletności</h3>
        <div style="font:400 var(--dn-fs-base)/1.6 system-ui;color:var(--text);white-space:pre-wrap">${esc(kk)}</div>
      </div>` : ''}
      ${braki.length ? `<div style="background:var(--card);border:1px solid var(--border);border-radius:var(--dn-r-md);padding:18px 22px;margin:14px 0">
        <h3 style="font:500 var(--dn-fs-lg) 'Cormorant Garamond',Georgia,serif;margin-bottom:12px;color:var(--red,#a04040)">⚠ Braki akt (${braki.length})</h3>
        <ul style="margin:0;padding-left:20px;font:400 var(--dn-fs-base)/1.6 system-ui">${braki.map(b => `<li style="margin-bottom:6px">${esc(typeof b === 'string' ? b : (b.opis||b.nazwa||JSON.stringify(b)))}</li>`).join('')}</ul>
      </div>` : ''}
      ${!kk && !braki.length ? '<div style="padding:32px;text-align:center;color:var(--text-4);font:400 var(--dn-fs-base) system-ui">Karta kontrolna pusta. Wywołaj Claude przyciskiem powyżej.</div>' : ''}
    `;
    attachClaudeBtns(sec);
  }

  // ═════════════════════════════════════════════════════════════
  // 6. MATERIAŁY LEX
  // ═════════════════════════════════════════════════════════════
  function ensureSection(id, label){
    let sec = document.getElementById(id);
    if(!sec){
      sec = document.createElement('section');
      sec.className = 'section';
      sec.id = id;
      const main = document.querySelector('main') || document.body;
      main.appendChild(sec);
    }
    return sec;
  }

  // ─── PREBOOT: stwórz wszystkie sekcje DYNAMICZNE od razu przy ładowaniu ────
  // Inaczej switchCaseTab (z HTML) nie ustawi .active na nieistniejącej sekcji
  // i kliknięcie w zakładkę pokaże białą planszę.
  function prebootSections(){
    // Sekcje per-sprawa które dodaliśmy do CLAUDE_TABS:
    // (większość istnieje w HTML, brakuje #zarzadzenia-sprawy)
    const idsToEnsure = ['zarzadzenia-sprawy'];
    idsToEnsure.forEach(id => {
      if(!document.getElementById(id)){
        const s = document.createElement('section');
        s.className = 'section';
        s.id = id;
        const main = document.querySelector('main') || document.body;
        main.appendChild(s);
      }
    });
  }
  if(document.readyState === 'loading'){
    document.addEventListener('DOMContentLoaded', prebootSections);
  } else {
    prebootSections();
  }

  function renderMaterialyLEX(){
    // Sekcja w HTML ma id 'lex-sprawa' z natywnym banerem + #lex-sprawa-container.
    // NIE nadpisujemy całej sekcji (żeby nie konfliktować z hub-protokol.js) —
    // wstrzykujemy treść TYLKO do #lex-sprawa-container.
    const sec = document.getElementById('lex-sprawa') || ensureSection('lex-sprawa', 'Materiały LEX');
    let target = document.getElementById('lex-sprawa-container');
    if(!target){
      target = document.createElement('div');
      target.id = 'lex-sprawa-container';
      sec.appendChild(target);
    }
    const c = getCurrentCase(); const vc = getVaultCase();
    if(!c){ target.innerHTML = '<div style="padding:40px;text-align:center">Wybierz sprawę.</div>'; return; }
    const orz = (vc && vc.orzecznictwo) || [];
    const przepisy = (vc && vc.przepisy_bazowe) || [];
    const komentarze = (vc && vc.komentarze_lex) || [];
    const linie = (vc && vc.linie_orzecznicze) || [];

    target.innerHTML = `
      <div style="background:var(--gold-ghost,#f7f5f0);border:1px solid var(--gold,#aa8748);border-radius:var(--dn-r-md);padding:16px 20px;margin:16px 0;display:flex;align-items:center;justify-content:space-between;gap:14px;flex-wrap:wrap">
        <div style="flex:1;min-width:240px">
          <div style="font:600 var(--dn-fs-base) system-ui;color:var(--text);margin-bottom:4px">Materiały LEX — Danaco Lex</div>
          <div style="font:500 var(--dn-fs-xs)/1.4 system-ui;color:var(--gold-dark);margin-bottom:4px">Inquisitor iuris</div>
          <div style="font:400 var(--dn-fs-sm)/1.5 system-ui;color:var(--text-3)">Claude wyszukuje w bazie danaco-lex (4301 tez SN/SA, 60 linii orzeczniczych, 768 komentarzy doktrynalnych, 53 ustawy) materiały relewantne dla tej sprawy.</div>
        </div>
        ${ClaudeBtn('Danaco Lex · Inquisitor iuris — nawigator', 'agent-3-lex',
          'Wykonaj WYSZUKIWANIE LEX zgodnie z Agent-3 Inquisitor iuris (danaco-core-crs 7.0). Bazując na zarzutach i podstawach prawnych w sprawie, wywołaj nawigator LEX z progami rygoru (pokaz_artykul / wzmocnij / znajdz_linie_orzecznicze / pokaz_komentarz). Zwróć sekcje: ## PRZEPISY_BAZOWE (lista artykułów z treścią), ## ORZECZNICTWO (lista sygnatura | sąd | data | teza), ## LINIE_ORZECZNICZE (z naciskiem na linie!), ## KOMENTARZE (doktryna), ## LEX_TRACE (log wywołań nawigatora — Gate 3 zwaliduje progi).')}
      </div>
      ${orz.length ? `<div style="background:var(--card);border:1px solid var(--border);border-radius:var(--dn-r-md);padding:18px 22px;margin:14px 0">
        <h3 style="font:500 var(--dn-fs-lg) 'Cormorant Garamond',Georgia,serif;margin-bottom:12px">Orzecznictwo (${orz.length})</h3>
        ${orz.map(o => `<div style="padding:10px 0;border-bottom:1px solid var(--border-subtle)"><div style="font:600 var(--dn-fs-base) 'JetBrains Mono',monospace;color:var(--gold-dark)">${esc(o.sygnatura||'')}${o.sad?' · '+esc(o.sad):''}${o.data?' · '+esc(o.data):''}</div>${o.teza?'<div style="font:400 var(--dn-fs-base)/1.5 system-ui;margin-top:4px;color:var(--text-2)">'+esc(o.teza)+'</div>':''}</div>`).join('')}
      </div>` : ''}
      ${przepisy.length ? `<div style="background:var(--card);border:1px solid var(--border);border-radius:var(--dn-r-md);padding:18px 22px;margin:14px 0">
        <h3 style="font:500 var(--dn-fs-lg) 'Cormorant Garamond',Georgia,serif;margin-bottom:12px">Przepisy bazowe (${przepisy.length})</h3>
        ${przepisy.map(p => `<div style="padding:10px 0;border-bottom:1px solid var(--border-subtle)"><div style="font:600 var(--dn-fs-base) 'JetBrains Mono',monospace;color:var(--gold-dark)">${esc(typeof p === 'string' ? p : (p.artykul||p.podstawa||''))}</div>${p.tresc?'<div style="font:400 var(--dn-fs-sm)/1.5 system-ui;margin-top:4px;color:var(--text-2);white-space:pre-wrap">'+esc(p.tresc)+'</div>':''}</div>`).join('')}
      </div>` : ''}
      ${linie.length ? `<div style="background:var(--card);border:1px solid var(--border);border-radius:var(--dn-r-md);padding:18px 22px;margin:14px 0">
        <h3 style="font:500 var(--dn-fs-lg) 'Cormorant Garamond',Georgia,serif;margin-bottom:12px">Linie orzecznicze (${linie.length})</h3>
        ${linie.map(l => `<div style="padding:10px 0;border-bottom:1px solid var(--border-subtle)"><div style="font:600 var(--dn-fs-base) system-ui">${esc(l.nazwa||'—')}</div>${l.sygnatura_zalozycielska?'<div style="font:500 var(--dn-fs-sm) JetBrains Mono,monospace;color:var(--gold-dark);margin-top:3px">założycielska: '+esc(l.sygnatura_zalozycielska)+'</div>':''}${l.podtrzymujace?'<div style="font:400 var(--dn-fs-sm) system-ui;color:var(--text-3);margin-top:3px">podtrzymujące: '+esc(l.podtrzymujace)+'</div>':''}</div>`).join('')}
      </div>` : ''}
      ${komentarze.length ? `<div style="background:var(--card);border:1px solid var(--border);border-radius:var(--dn-r-md);padding:18px 22px;margin:14px 0">
        <h3 style="font:500 var(--dn-fs-lg) 'Cormorant Garamond',Georgia,serif;margin-bottom:12px">Komentarze doktrynalne (${komentarze.length})</h3>
        ${komentarze.map(k => `<div style="padding:10px 0;border-bottom:1px solid var(--border-subtle)"><div style="font:600 var(--dn-fs-base) system-ui">${esc(k.tytul||'—')}</div>${k.autor?'<div style="font:400 var(--dn-fs-xs) system-ui;color:var(--text-3);margin-top:3px">'+esc(k.autor)+(k.zrodlo?' · '+esc(k.zrodlo):'')+'</div>':''}${k.fragment?'<div style="font:400 var(--dn-fs-sm)/1.5 system-ui;margin-top:4px;color:var(--text-2);font-style:italic">"'+esc(k.fragment)+'"</div>':''}</div>`).join('')}
      </div>` : ''}
      ${!orz.length && !przepisy.length && !linie.length && !komentarze.length ? '<div style="padding:32px;text-align:center;color:var(--text-4);font:400 var(--dn-fs-base) system-ui">Brak materiałów LEX. Wywołaj Claude przyciskiem powyżej.</div>' : ''}
      <div style="background:var(--card);border:1px solid var(--border);border-radius:var(--dn-r-md);padding:16px 20px;margin:14px 0;display:flex;gap:14px;flex-wrap:wrap;align-items:center">
        <div style="flex:1;min-width:260px">
          <div style="font:600 var(--dn-fs-base) system-ui;color:var(--text);margin-bottom:3px">Wykaz LEX dla sprawy (Claude)</div>
          <div style="font:400 var(--dn-fs-sm)/1.5 system-ui;color:var(--text-3)">Claude przeszukuje bazę Danaco LEX pod kątem tej sprawy i zwraca wykaz: przepisy, orzecznictwo, linie orzecznicze, komentarze — z prowenancją (LEX trace). Wynik zasila tę sekcję i artefakty.</div>
        </div>
        <button onclick="window.__lexZlecWykaz&&window.__lexZlecWykaz()" style="background:var(--gold,#aa8748);color:#fff;border:none;border-radius:var(--dn-r-sm);padding:9px 16px;cursor:pointer;font:600 var(--dn-fs-sm) system-ui">Dobierz wykaz LEX</button>
      </div>
      <div style="background:var(--card);border:1px solid var(--border);border-radius:var(--dn-r-md);padding:16px 20px;margin:14px 0;display:flex;gap:14px;flex-wrap:wrap;align-items:center">
        <div style="flex:1;min-width:260px">
          <div style="font:600 var(--dn-fs-base) system-ui;color:var(--text);margin-bottom:3px">Oceń moje materiały LEX (Claude)</div>
          <div style="font:400 var(--dn-fs-sm)/1.5 system-ui;color:var(--text-3)">Claude analizuje materiały wgrane do biblioteki LEX (sekcja Danaco LEX), przygotowuje ocenę zwrotną (przydatność, aktualność, wiarygodność), a materiały ocenione jako dobre utrwala na stałe w macierzy sprawy (rejestr + artefakty). W uwagach możesz wskazać konkretne pliki.</div>
        </div>
        <button onclick="window.__lexZlecOcena&&window.__lexZlecOcena()" style="background:var(--forest-2,#1A4D2E);color:var(--text-inv,#fff);border:none;border-radius:var(--dn-r-sm);padding:9px 16px;cursor:pointer;font:600 var(--dn-fs-sm) system-ui">Oceń i wepnij do sprawy</button>
      </div>
    `;
    attachClaudeBtns(target);
  }

  // ── Zlecenia LEX (preset 'lex') ───────────────────────────────
  function _lexZlec(akcja, etykieta){
    const c = getCurrentCase();
    const cf = (c && c.folder) || '';
    if(!cf){ toast('Wybierz sprawę.', 'warn'); return; }
    const wyslij = (pliki) => zMostem('enqueueMostJobZUwagami', fn => {
      const par = {akcja: akcja};
      if(pliki && pliki.length) par.pliki = pliki;
      fn(cf, 'lex', par, false, etykieta);
      if(typeof window.mostStartPolling === 'function') window.mostStartPolling();
    });
    if(akcja === 'ocena'){
      // Dołącz listę materiałów z biblioteki LEX (operator zawęża w uwagach).
      fetch(API + '/api/lex/items', {cache:'no-store'})
        .then(r => r.ok ? r.json() : {items:[]})
        .then(d => wyslij((d.items||[]).map(it => it.filename || it.nazwa || it.id).filter(Boolean)))
        .catch(() => wyslij(null));
    } else {
      wyslij(null);
    }
  }
  window.__lexZlecWykaz = () => _lexZlec('wykaz', 'Wykaz LEX dla sprawy');
  window.__lexZlecOcena = () => _lexZlec('ocena', 'Ocena materiałów LEX + utrwalenie w sprawie');

  // ═════════════════════════════════════════════════════════════
  // 7. ANALIZA PRAWNA
  // ═════════════════════════════════════════════════════════════
  function renderAnalizaPrawna(){
    const sec = document.getElementById('analiza');
    if(!sec) return;
    const c = getCurrentCase(); const vc = getVaultCase();
    if(!c){ sec.innerHTML = '<div style="padding:40px;text-align:center">Wybierz sprawę.</div>'; return; }
    // UWAGA (W-degradacja-output-4): subsumpcja_kotwice i synteza_strategiczna
    // bywają scaffoldami ([] / {teza_glowna:'',...}) — truthiness przepuszczałby
    // pusty obiekt, a esc({}) daje „[object Object]". Gatujemy na _maTresc(treść),
    // a nie na samą obecność pola; obiekt renderujemy przez _naTekst, nie esc(obj).
    const subsR = (vc && vc.subsumpcja_kotwice);
    const stratR = (vc && vc.strategia);
    const ryzykaR = (vc && vc.ryzyka);
    const syntezaR = (vc && vc.synteza_strategiczna);
    const subs = _maTresc(subsR) ? subsR : '';
    const strat = (_maTresc(stratR) && Array.isArray(stratR)) ? stratR : [];
    const ryzyka = (_maTresc(ryzykaR) && Array.isArray(ryzykaR)) ? ryzykaR : [];
    const synteza = _maTresc(syntezaR) ? syntezaR : '';

    sec.innerHTML = `
      <div class="section-label">Analiza prawna — ${esc(c.sygnatura||c.folder)}</div>
      <div style="background:var(--gold-ghost,#f7f5f0);border:1px solid var(--gold,#aa8748);border-radius:var(--dn-r-md);padding:16px 20px;margin:16px 0;display:flex;align-items:center;justify-content:space-between;gap:14px;flex-wrap:wrap">
        <div style="flex:1;min-width:240px">
          <div style="font:600 var(--dn-fs-base) system-ui;color:var(--text);margin-bottom:4px">Analiza prawna — Danaco Ratio / Danaco Flow</div>
          <div style="font:500 var(--dn-fs-xs)/1.4 system-ui;color:var(--gold-dark);margin-bottom:4px">Subsumptor evidens · Subsumptor inveniens · danaco-core-crs</div>
          <div style="font:400 var(--dn-fs-sm)/1.5 system-ui;color:var(--text-3)">Subsumpcja prima facie (Danaco Ratio · Subsumptor evidens), argumentacja nieoczywista (Danaco Flow · Subsumptor inveniens), warianty PVP A/B/C, ryzyka, synteza strategiczna Danaco Orchestrator.</div>
        </div>
        ${ClaudeBtn('Danaco Ratio · Subsumptor evidens — subsumpcja klasyczna (PVP A/B/C)', 'agent-4-subsumpcja-klasyczna',
          'Wykonaj SUBSUMPCJĘ PRIMA FACIE zgodnie z Agent-4 Subsumptor evidens (danaco-core-crs 7.0). Każda teza w 5-elementowej kotwicy: NORMA + PRÓG_UZNANIA + FAKT + DOWÓD (D-XX) + SKUTEK_PRAWNY. Trzy warianty PVP A/B/C z prawdopodobieństwami sukcesu. Zwróć sekcje: ## SUBSUMPCJA_KOTWICE, ## STRATEGIA (### Wariant A / B / C), ## RYZYKA (per wariant), ## KANDYDACI_ARMATY (1-2 dla Orchestratora), ## REKOMENDACJA.')}
      </div>
      ${subs ? `<div style="background:var(--card);border:1px solid var(--border);border-radius:var(--dn-r-md);padding:18px 22px;margin:14px 0">
        <h3 style="font:500 var(--dn-fs-lg) 'Cormorant Garamond',Georgia,serif;margin-bottom:8px">Subsumpcja (kotwica 5-elementowa)</h3>
        <div style="font:400 var(--dn-fs-base)/1.6 system-ui;color:var(--text);white-space:pre-wrap">${esc(_naTekst(subs))}</div>
      </div>` : ''}
      ${strat.length ? `<div style="background:var(--card);border:1px solid var(--border);border-radius:var(--dn-r-md);padding:18px 22px;margin:14px 0">
        <h3 style="font:500 var(--dn-fs-lg) 'Cormorant Garamond',Georgia,serif;margin-bottom:12px">Strategia procesowa (${strat.length})</h3>
        ${strat.map(s => `<div style="padding:14px 16px;background:var(--gold-ghost);border-left:3px solid var(--gold);border-radius:0 var(--dn-r-xs) var(--dn-r-xs) 0;margin:10px 0"><div style="font:600 var(--dn-fs-base) system-ui;color:var(--gold-dark);margin-bottom:6px">${esc(s.wariant||s.nazwa||'—')}${s.prawdopodobienstwo?' · p='+esc(s.prawdopodobienstwo):''}</div>${s.cel?'<div style="font:500 var(--dn-fs-base) system-ui;margin-bottom:6px">'+esc(s.cel)+'</div>':''}${s.kroki && s.kroki.length ? '<ul style="margin:0;padding-left:18px;font:400 var(--dn-fs-sm)/1.5 system-ui">'+s.kroki.map(k => '<li>'+esc(k)+'</li>').join('')+'</ul>' : ''}</div>`).join('')}
      </div>` : ''}
      ${ryzyka.length ? `<div style="background:var(--card);border:1px solid var(--border);border-radius:var(--dn-r-md);padding:18px 22px;margin:14px 0">
        <h3 style="font:500 var(--dn-fs-lg) 'Cormorant Garamond',Georgia,serif;margin-bottom:12px">Ryzyka procesowe (${ryzyka.length})</h3>
        ${ryzyka.map(r => { const col = r.poziom==='wysokie'?'var(--red,#a04040)':r.poziom==='średnie'||r.poziom==='srednie'?'var(--amber,#8a6820)':'var(--green,#4a7a60)'; return `<div style="padding:10px 14px;border-left:3px solid ${col};background:var(--surface);border-radius:0 var(--dn-r-xs) var(--dn-r-xs) 0;margin:6px 0"><div style="font:600 var(--dn-fs-xs) system-ui;color:${col};text-transform:uppercase;margin-bottom:3px">${esc(r.poziom||'?')}</div><div style="font:400 var(--dn-fs-base) system-ui">${esc(r.opis||'')}</div></div>`; }).join('')}
      </div>` : ''}
      ${synteza ? `<div style="background:var(--card);border:1px solid var(--border);border-radius:var(--dn-r-md);padding:18px 22px;margin:14px 0">
        <h3 style="font:500 var(--dn-fs-lg) 'Cormorant Garamond',Georgia,serif;margin-bottom:8px">Synteza strategiczna <span style="font-size:var(--dn-fs-xs);color:var(--gold-dark);font-weight:500">Danaco Orchestrator · Advocatus principalis</span></h3>
        <div style="font:400 var(--dn-fs-base)/1.6 system-ui;color:var(--text);white-space:pre-wrap">${esc(_naTekst(synteza))}</div>
      </div>` : ''}
      ${!subs && !strat.length && !ryzyka.length && !synteza ? '<div style="padding:32px;text-align:center;color:var(--text-4);font:400 var(--dn-fs-base) system-ui">Brak analizy prawnej. Wywołaj Claude przyciskiem powyżej.</div>' : ''}
      <div style="background:var(--card);border:1px solid var(--border);border-radius:var(--dn-r-md);padding:18px 22px;margin:14px 0">
        <div style="display:flex;align-items:center;justify-content:space-between;gap:12px;flex-wrap:wrap;margin-bottom:8px">
          <h3 style="font:500 var(--dn-fs-lg) 'Cormorant Garamond',Georgia,serif;margin:0">Opracowania Claude (artefakty sprawy)</h3>
          <div style="display:flex;gap:8px;flex-wrap:wrap">
            <button class="btn sm" onclick="window.__analizaZlecPelna&&window.__analizaZlecPelna()" style="background:var(--gold,#aa8748);color:#fff;border:none;border-radius:var(--dn-r-xs);padding:6px 14px;cursor:pointer;font:500 var(--dn-fs-sm) system-ui"><svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="11" cy="11" r="8"/><line x1="21" y1="21" x2="16.65" y2="16.65"/></svg>Pełna analiza prawna (Claude)</button>
            <button class="btn sm" onclick="window.__analizaZlecDelta&&window.__analizaZlecDelta()" title="Sprawa już analizowana — Claude liczy wyłącznie deltę nowych dokumentów/faktów i regeneruje artefakty (mapa, karta, analiza, memorandum, stan sprawy) + nota zmian" style="background:var(--forest-2,#1A4D2E);color:var(--text-inv,#fff);border:none;border-radius:var(--dn-r-xs);padding:6px 14px;cursor:pointer;font:500 var(--dn-fs-sm) system-ui"><svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="23 4 23 10 17 10"/><path d="M20.49 15a9 9 0 1 1-2.12-9.36L23 10"/></svg>Aktualizacja analizy (delta)</button>
            <button class="btn ghost sm" onclick="window.__analizaArtefaktyOdswiez&&window.__analizaArtefaktyOdswiez()" style="border:1px solid var(--border);border-radius:var(--dn-r-xs);padding:6px 12px;cursor:pointer;font:400 var(--dn-fs-sm) system-ui;background:none">↻ Odśwież</button>
          </div>
        </div>
        <div style="font:400 var(--dn-fs-sm)/1.5 system-ui;color:var(--text-3);margin-bottom:10px">Dokumenty wygenerowane przez silnik danaco-core-crs w szablonie „Danaco Core — Analiza prawna" (md / DOCX / PDF). Kliknij tytuł, aby otworzyć podgląd.</div>
        <div id="analiza-artefakty-lista" style="font:400 var(--dn-fs-base) system-ui;color:var(--text-3)">Ładowanie artefaktów…</div>
        <div id="analiza-artefakt-podglad" style="display:none;margin-top:12px;border:1px solid var(--gold,#aa8748);border-radius:var(--dn-r-sm);background:var(--surface);padding:18px 22px;max-height:520px;overflow:auto">
          <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:10px">
            <div id="analiza-artefakt-tytul" style="font:600 var(--dn-fs-base) system-ui;color:var(--gold-dark)"></div>
            <button onclick="document.getElementById('analiza-artefakt-podglad').style.display='none'" style="background:none;border:none;cursor:pointer;font-size:var(--dn-fs-lg);color:var(--text-3)">×</button>
          </div>
          <div id="analiza-artefakt-tresc" style="font:400 var(--dn-fs-base)/1.7 system-ui;color:var(--text);white-space:pre-wrap"></div>
        </div>
      </div>
      <div style="background:var(--card);border:1px solid var(--border);border-radius:var(--dn-r-md);padding:18px 22px;margin:14px 0">
        <h3 style="font:500 var(--dn-fs-lg) 'Cormorant Garamond',Georgia,serif;margin:0 0 6px">Zlecenie indywidualne dla Claude</h3>
        <div style="font:400 var(--dn-fs-sm)/1.5 system-ui;color:var(--text-3);margin-bottom:10px">Wpisz własne polecenie lub uwagi do wykonania na tej sprawie. Claude wykona je narzędziami silnika (LEX, rejestr, akta), a wynik zapisze jako artefakt „Analiza prawna" powyżej.</div>
        <textarea id="analiza-wolne-tresc" rows="3" placeholder="Np.: Zbadaj dopuszczalność zażalenia na postanowienie z 12.05 i przygotuj zestaw zarzutów…" style="width:100%;border:1px solid var(--border);border-radius:var(--dn-r-sm);padding:10px;font:400 var(--dn-fs-base) system-ui;resize:vertical;background:var(--surface);color:var(--text)"></textarea>
        <div style="margin-top:8px;display:flex;gap:10px;align-items:center">
          <button onclick="window.__analizaZlecWolne&&window.__analizaZlecWolne()" style="background:#7c3aed;color:#fff;border:none;border-radius:var(--dn-r-xs);padding:8px 16px;cursor:pointer;font:500 var(--dn-fs-base) system-ui"><svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><line x1="22" y1="2" x2="11" y2="13"/><polygon points="22 2 15 22 11 13 2 9 22 2"/></svg>Wyślij zlecenie do Claude</button>
          <span style="font:400 var(--dn-fs-xs) system-ui;color:var(--text-3)">trafia do skrzynki Danaco Most (preset „zlecenie"); wynik pojawi się w artefaktach</span>
        </div>
      </div>
    `;
    attachClaudeBtns(sec);
    loadAnalizaArtefakty();
  }

  // ── Artefakty Claude w sekcji Analiza prawna ──────────────────
  async function loadAnalizaArtefakty(){
    const el = document.getElementById('analiza-artefakty-lista');
    if(!el) return;
    const c = getCurrentCase();
    if(!c){ el.textContent = '—'; return; }
    const cid = encodeURIComponent(c.id || c.sygnatura || c.folder || '');
    try {
      const r = await fetch(API + '/api/case/' + cid + '/artefakty', {cache:'no-store'});
      const data = r.ok ? await r.json() : {artefakty:[]};
      const items = data.artefakty || [];
      if(!items.length){
        el.innerHTML = '<div style="padding:14px;text-align:center;color:var(--text-4)">Brak opracowań. Zleć analizę przyciskiem powyżej — wynik pojawi się tutaj automatycznie.</div>';
        return;
      }
      el.innerHTML = items.map(a => {
        const label = esc(a.title || a.preset_label || a.agent || 'Analiza');
        const dataStr = (a.data_utworzenia||'').slice(0,16).replace('T',' ');
        const wersja = a.wersja ? `<span style="background:var(--gold-light,#f5eed4);color:var(--gold-dark,#7a5c1e);border-radius:var(--dn-r-xs);padding:1px 6px;font:600 var(--dn-fs-xs) system-ui">v${a.wersja}</span>` : '';
        const mdBtn = a.plik_md ? `<button onclick="window.__analizaArtefaktOtworz('${jsA(a.plik_md)}','${jsA((a.title||a.agent||'').replace(/'/g,''))}');return false" style="border:1px solid var(--gold,#aa8748);background:transparent;color:var(--gold-dark,#7a5c1e);border-radius:var(--dn-r-xs);padding:3px 9px;font:600 var(--dn-fs-xs) system-ui;cursor:pointer">Podgląd</button>` : '';
        const docxBtn = a.plik_docx ? `<a href="${API}/api/case/${cid}/artefakt-file?p=${encodeURIComponent(a.plik_docx)}" style="border:1px solid var(--border,#ddd);background:transparent;color:var(--text-2);border-radius:var(--dn-r-xs);padding:3px 9px;font:500 var(--dn-fs-xs) system-ui;text-decoration:none;display:inline-block">DOCX</a>` : '';
        // Preferuj realny zapisany PDF (a.plik_pdf) serwowany przez /artefakt-file —
        // działa bez LibreOffice i obejmuje artefakty PDF-only. Dopiero w fallbacku
        // (jest tylko DOCX) użyj konwersji on-demand /artefakt-pdf?p=<docx>.
        const pdfHref = a.plik_pdf
          ? `${API}/api/case/${cid}/artefakt-file?p=${encodeURIComponent(a.plik_pdf)}`
          : (a.plik_docx ? `${API}/api/case/${cid}/artefakt-pdf?p=${encodeURIComponent(a.plik_docx)}` : '');
        const pdfBtn  = pdfHref ? `<a href="${pdfHref}" style="border:1px solid var(--border,#ddd);background:transparent;color:var(--text-2);border-radius:var(--dn-r-xs);padding:3px 9px;font:500 var(--dn-fs-xs) system-ui;text-decoration:none;display:inline-block">PDF</a>` : '';
        // audyt v2 #19: eksporty silnika mają plik_*=None i wypełnioną sciezka
        // (_zrodlo='silnik') → przycisk podglądu z /canvas-file?f=<basename>.
        const _basename19 = (p) => String(p||'').replace(/\\/g,'/').split('/').pop();
        const canvasName = (!a.plik_md && !a.plik_docx && !a.plik_pdf && (a.sciezka || a._zrodlo === 'silnik')) ? _basename19(a.sciezka) : '';
        const canvasBtn = canvasName ? `<a href="${API}/api/case/${cid}/canvas-file?f=${encodeURIComponent(canvasName)}" style="border:1px solid var(--gold,#aa8748);background:transparent;color:var(--gold-dark,#7a5c1e);border-radius:var(--dn-r-xs);padding:3px 9px;font:600 var(--dn-fs-xs) system-ui;text-decoration:none;display:inline-block">Podgląd</a>` : '';
        const delStem = esc(a.plik_md||a.plik_docx||a.plik_pdf||a.sciezka||'');
        const delBtn  = delStem ? `<button onclick="window.__analizaArtefaktUsun&&window.__analizaArtefaktUsun('${delStem}');return false" title="Usuń artefakt" style="border:1px solid rgba(160,64,64,.3);background:transparent;color:var(--red,#a04040);border-radius:var(--dn-r-xs);padding:3px 7px;font:500 var(--dn-fs-xs) system-ui;cursor:pointer"><svg viewBox='0 0 24 24' width='12' height='12' fill='none' stroke='currentColor' stroke-width='2' stroke-linecap='round' stroke-linejoin='round'><polyline points='3 6 5 6 21 6'/><path d='M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2'/></svg></button>` : '';
        return `<div style="padding:11px 14px;border-left:3px solid var(--gold,#aa8748);background:var(--surface);border-radius:0 var(--dn-r-sm) var(--dn-r-sm) 0;margin:6px 0;display:flex;justify-content:space-between;align-items:flex-start;gap:10px">
          <div style="min-width:0;flex:1">
            <div style="font:600 var(--dn-fs-base) var(--ff,system-ui);color:var(--text);margin-bottom:4px">${label}</div>
            <div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap">${wersja}<span style="font:400 var(--dn-fs-xs) system-ui;color:var(--text-4)">${esc(a.agent||'')}</span>${dataStr ? `<span style="font:400 var(--dn-fs-xs) system-ui;color:var(--text-4)">· ${dataStr}</span>` : ''}</div>
          </div>
          <div style="display:flex;gap:5px;align-items:center;flex-shrink:0">${mdBtn}${docxBtn}${pdfBtn}${canvasBtn}${delBtn}</div>
        </div>`;
      }).join('');
    } catch(e){
      el.innerHTML = '<span style="color:var(--red,#a04040)">Błąd odczytu artefaktów: ' + esc(e.message) + '</span>';
    }
  }
  window.__analizaArtefaktyOdswiez = loadAnalizaArtefakty;

  window.__analizaArtefaktUsun = async function(stem){
    if(!stem || !confirm('Usunąć artefakt?\nZostaną usunięte pliki MD + DOCX + JSON.')) return;
    const c = getCurrentCase(); if(!c) return;
    const cid = encodeURIComponent(c.id||c.sygnatura||c.folder||'');
    try {
      const r = await fetch(API+'/api/case/'+cid+'/artefakt?p='+encodeURIComponent(stem),{method:'DELETE'});
      if(r.ok){ toast('Artefakt usunięty','ok'); loadAnalizaArtefakty(); }
      else { toast('Błąd usuwania artefaktu','warn'); }
    } catch(e){ toast('Błąd: '+e.message,'warn'); }
  };

  window.__analizaArtefaktOtworz = async function(rel, tytul){
    const c = getCurrentCase();
    if(!c) return;
    const cid = encodeURIComponent(c.id || c.sygnatura || c.folder || '');
    const wrap = document.getElementById('analiza-artefakt-podglad');
    const tEl = document.getElementById('analiza-artefakt-tytul');
    const cEl = document.getElementById('analiza-artefakt-tresc');
    if(!wrap || !cEl) return;
    tEl.textContent = tytul || rel;
    cEl.innerHTML = '<span style="color:var(--text-4)">Ładowanie…</span>';
    wrap.style.display = 'block';
    try {
      const r = await fetch(API + '/api/case/' + cid + '/artefakt-file?p=' + encodeURIComponent(rel), {cache:'no-store'});
      if(r.ok){
        const txt = await r.text();
        const hasMd = /^#{1,3}\s|^\*\*|^- |\*\*[^*]+\*\*/m.test(txt);
        if(hasMd){ cEl.style.whiteSpace = 'normal'; cEl.innerHTML = stanMdToHtml(txt); }
        else { cEl.style.whiteSpace = 'pre-wrap'; cEl.textContent = txt; }
      } else {
        cEl.textContent = 'Błąd odczytu (' + r.status + ')';
      }
    } catch(e){ cEl.textContent = 'Błąd: ' + e.message; }
  };

  window.__analizaZlecPelna = function(){
    const c = getCurrentCase();
    const cf = (c && c.folder) || '';
    if(!cf){ toast('Wybierz sprawę.', 'warn'); return; }
    zMostem('enqueueMostJob', fn => {
      fn(cf, 'analiza');
      toast('Zlecenie „pełna analiza prawna" w skrzynce Danaco Most — wykona je Claude.', 'ok');
      if(typeof window.mostStartPolling === 'function') window.mostStartPolling();
    });
  };

  // Aktualizacja analizy sprawy w toku (delta): HUB sam ustala, co doszło od
  // ostatniej analizy (nowe dokumenty względem daty najnowszego artefaktu),
  // i przekazuje tę listę w zleceniu — Claude liczy wyłącznie deltę.
  window.__analizaZlecDelta = async function(){
    const c = getCurrentCase();
    const vc = getVaultCase();
    const cf = (c && c.folder) || '';
    if(!cf){ toast('Wybierz sprawę.', 'warn'); return; }
    const cid = encodeURIComponent(c.id || c.sygnatura || c.folder || '');
    let odKiedy = '';
    try {
      const r = await fetch(API + '/api/case/' + cid + '/artefakty', {cache:'no-store'});
      const data = r.ok ? await r.json() : {artefakty:[]};
      odKiedy = ((data.artefakty || [])[0] || {}).data_utworzenia || '';
    } catch(_){ window.__danacoUsterka && window.__danacoUsterka(_, 'hub-case-sections.js:1319'); }
    const dokumenty = (vc && vc.dokumenty) || [];
    const nowe = odKiedy ? dokumenty.filter(d => {
      const dd = String(d.dodano || d.data_dodania || d.data || '');
      return dd && dd.slice(0,16) > odKiedy.slice(0,16);
    }) : [];
    const par = {};
    if(odKiedy) par.ostatnia_analiza = odKiedy;
    if(nowe.length) par.nowe_dokumenty = nowe.map(d => ({id: String(d.id), nazwa: d.nazwa || d.plik || '', data: d.dodano || d.data || ''}));
    const opis = 'Aktualizacja analizy (delta)' +
      (odKiedy ? ' — od ' + odKiedy.slice(0,16) : '') +
      (nowe.length ? ' · nowych dokumentów: ' + nowe.length : ' · nowości wskaż w uwagach');
    zMostem('enqueueMostJobZUwagami', fn => {
      fn(cf, 'aktualizacja', par, false, opis);
      if(typeof window.mostStartPolling === 'function') window.mostStartPolling();
    });
  };

  window.__analizaZlecWolne = function(){
    const c = getCurrentCase();
    const cf = (c && c.folder) || '';
    if(!cf){ toast('Wybierz sprawę.', 'warn'); return; }
    const ta = document.getElementById('analiza-wolne-tresc');
    const tresc = (ta && ta.value || '').trim();
    if(!tresc){ toast('Wpisz treść zlecenia.', 'warn'); return; }
    zMostem('enqueueMostJob', fn => {
      fn(cf, 'zlecenie', {tresc: tresc});
      ta.value = '';
      toast('Zlecenie indywidualne w skrzynce Danaco Most — wynik pojawi się w artefaktach.', 'ok');
      if(typeof window.mostStartPolling === 'function') window.mostStartPolling();
    });
  };

  // ═════════════════════════════════════════════════════════════
  // 8. ZARZĄDZENIA (per-sprawa)
  // ═════════════════════════════════════════════════════════════
  function renderZarzadzenia(){
    const sec = ensureSection('zarzadzenia-sprawy', 'Zarządzenia');
    const c = getCurrentCase(); const vc = getVaultCase();
    if(!c){ sec.innerHTML = '<div style="padding:40px;text-align:center">Wybierz sprawę.</div>'; return; }
    const zarz = (vc && vc.zarzadzenia) || [];

    sec.innerHTML = `
      <div class="section-label">Zarządzenia wewnętrzne — ${esc(c.sygnatura||c.folder)}</div>
      <div style="background:var(--card);border:1px solid var(--border);border-radius:var(--dn-r-md);padding:18px 22px;margin:14px 0">
        <div style="display:grid;grid-template-columns:1fr 140px 110px;gap:10px;margin-bottom:10px">
          <input id="zarz-tytul" type="text" placeholder="Tytuł zarządzenia (np. 'Przygotować apelację do 26.05')" style="padding:10px 12px;border:1px solid var(--border);border-radius:var(--dn-r-xs);font:400 var(--dn-fs-base) system-ui">
          <select id="zarz-priorytet" style="padding:10px 12px;border:1px solid var(--border);border-radius:var(--dn-r-xs);font:400 var(--dn-fs-base) system-ui">
            <option value="krytyczny">Krytyczny</option>
            <option value="wysoki" selected>Wysoki</option>
            <option value="normalny">Normalny</option>
            <option value="niski">Niski</option>
          </select>
          <button class="btn gold sm" id="zarz-add">+ Dodaj</button>
        </div>
        <textarea id="zarz-tresc" placeholder="Treść / kontekst (opcjonalnie)" style="width:100%;padding:10px 12px;border:1px solid var(--border);border-radius:var(--dn-r-xs);font:400 var(--dn-fs-base) system-ui;min-height:60px;resize:vertical"></textarea>
      </div>
      <div style="background:var(--card);border:1px solid var(--border);border-radius:var(--dn-r-md);padding:18px 22px">
        <div style="font:600 var(--dn-fs-base) system-ui;color:var(--text);margin-bottom:14px">Lista (${zarz.length})</div>
        ${zarz.length ? zarz.slice().reverse().map(z => {
          const col = z.priorytet==='krytyczny'?'var(--red,#a04040)':z.priorytet==='wysoki'?'var(--amber,#8a6820)':'var(--text-3)';
          return `<div style="padding:12px 14px;border-left:3px solid ${col};background:var(--surface);border-radius:0 var(--dn-r-xs) var(--dn-r-xs) 0;margin:8px 0;display:flex;justify-content:space-between;align-items:flex-start;gap:14px"><div style="flex:1"><div style="font:600 var(--dn-fs-base) system-ui;color:var(--text)">${esc(z.tytul||'')}</div>${z.tresc?'<div style="font:400 var(--dn-fs-sm)/1.5 system-ui;color:var(--text-2);margin-top:4px">'+esc(z.tresc)+'</div>':''}<div style="font:400 var(--dn-fs-xs) system-ui;color:var(--text-3);margin-top:4px">${esc(z.data||'')} · ${esc(z.priorytet||'')}</div></div><button class="btn ghost sm" onclick="window.__caseDelZarz&&window.__caseDelZarz('${jsA(z.id)}')">×</button></div>`;
        }).join('') : '<div style="padding:24px;text-align:center;color:var(--text-4);font:400 var(--dn-fs-base) system-ui">Brak zarządzeń.</div>'}
      </div>
    `;
    const btnA = document.getElementById('zarz-add');
    if(btnA) btnA.onclick = async () => {
      const tytul = (document.getElementById('zarz-tytul')||{}).value || '';
      const tresc = (document.getElementById('zarz-tresc')||{}).value || '';
      const prio = (document.getElementById('zarz-priorytet')||{}).value || 'normalny';
      if(!tytul.trim()){ toast('Wpisz tytuł','warn'); return; }
      // 'zarzadzenia' nie jest polem appendowalnym (APPEND_FIELDS w serwer_hub.py
      // nie zawiera tego klucza → /append/zarzadzenia zwraca 400). Zapisujemy więc
      // przez merge z konkatenacją tablicy — spójnie z window.__caseDelZarz poniżej.
      const vc2 = getVaultCase();
      const prevZarz = (vc2 && vc2.zarzadzenia) || [];
      const arr = prevZarz.concat([{
        id: 'ZRZ-' + (prevZarz.length + 1),
        tytul: tytul.trim(), tresc: tresc.trim(), priorytet: prio,
        data: todayISO(), _zrodlo: 'operator'
      }]);
      const ok = await apiMerge(c.id, {zarzadzenia: arr});
      await reloadVault();
      renderZarzadzenia();
      if(ok !== false){ toast('Dodano zarządzenie','ok'); }
      else { toast('Błąd zapisu zarządzenia','err'); }
    };
  }
  window.__caseDelZarz = async function(id){
    if(!confirm('Usunąć?')) return;
    const c = getCurrentCase(); const vc = getVaultCase();
    if(!c || !vc) return;
    const arr = (vc.zarzadzenia||[]).filter(z => z.id !== id);
    await apiMerge(c.id, {zarzadzenia: arr});
    await reloadVault(); renderZarzadzenia();
  };

  // ═════════════════════════════════════════════════════════════
  // 9. NOTATKI (per-sprawa)
  // ═════════════════════════════════════════════════════════════
  function renderNotatki(){
    const sec = ensureSection('notatki-sprawy', 'Notatki');
    const c = getCurrentCase(); const vc = getVaultCase();
    if(!c){ sec.innerHTML = '<div style="padding:40px;text-align:center">Wybierz sprawę.</div>'; return; }
    const notatki = (vc && vc.notatki_sprawy) || [];

    sec.innerHTML = `
      <div class="section-label">Notatki — ${esc(c.sygnatura||c.folder)}</div>
      <div style="background:var(--card);border:1px solid var(--border);border-radius:var(--dn-r-md);padding:18px 22px;margin:14px 0">
        <input id="not-tytul" type="text" placeholder="Tytuł (opcjonalnie)" style="width:100%;padding:10px 12px;border:1px solid var(--border);border-radius:var(--dn-r-xs);font:400 var(--dn-fs-base) system-ui;margin-bottom:10px">
        <textarea id="not-tresc" placeholder="Treść notatki..." style="width:100%;padding:10px 12px;border:1px solid var(--border);border-radius:var(--dn-r-xs);font:400 var(--dn-fs-base)/1.5 system-ui;min-height:120px;resize:vertical"></textarea>
        <div style="margin-top:10px"><button class="btn gold sm" id="not-add">+ Dodaj notatkę</button></div>
      </div>
      <div style="background:var(--card);border:1px solid var(--border);border-radius:var(--dn-r-md);padding:18px 22px">
        <div style="font:600 var(--dn-fs-base) system-ui;color:var(--text);margin-bottom:14px">Lista (${notatki.length})</div>
        ${notatki.length ? notatki.slice().reverse().map(n => `<div style="padding:14px 16px;border:1px solid var(--border-subtle);border-radius:var(--dn-r-sm);margin:8px 0;display:flex;justify-content:space-between;gap:14px;align-items:flex-start">
          <div style="flex:1">
            ${n.tytul ? '<div style="font:600 var(--dn-fs-base) system-ui;color:var(--text);margin-bottom:6px">'+esc(n.tytul)+'</div>' : ''}
            <div style="font:400 var(--dn-fs-base)/1.6 system-ui;color:var(--text-2);white-space:pre-wrap">${esc(typeof n.tresc === 'string' ? n.tresc : (n.tresc?JSON.stringify(n.tresc):''))}</div>
            <div style="font:400 var(--dn-fs-xs) system-ui;color:var(--text-3);margin-top:6px">${esc((n.data||'').replace('T',' ').slice(0,16))}${n._zrodlo?' · '+esc(n._zrodlo):''}</div>
          </div>
          <button class="btn ghost sm" onclick="window.__caseDelNot&&window.__caseDelNot('${jsA(n.id)}')">×</button>
        </div>`).join('') : '<div style="padding:24px;text-align:center;color:var(--text-4);font:400 var(--dn-fs-base) system-ui">Brak notatek.</div>'}
      </div>
    `;
    const btn = document.getElementById('not-add');
    if(btn) btn.onclick = async () => {
      const tytul = (document.getElementById('not-tytul')||{}).value || '';
      const tresc = (document.getElementById('not-tresc')||{}).value || '';
      if(!tresc.trim()){ toast('Wpisz treść notatki','warn'); return; }
      await apiAppend(c.id, 'notatki_sprawy', {tytul:tytul.trim(), tresc:tresc.trim(), data:nowISO()});
      await reloadVault();
      renderNotatki();
      toast('Notatka dodana','ok');
    };
  }
  window.__caseDelNot = async function(id){
    if(!confirm('Usunąć notatkę?')) return;
    const c = getCurrentCase(); const vc = getVaultCase();
    if(!c || !vc) return;
    const arr = (vc.notatki_sprawy||[]).filter(n => n.id !== id);
    await apiMerge(c.id, {notatki_sprawy: arr});
    await reloadVault(); renderNotatki();
  };

  // ═════════════════════════════════════════════════════════════
  // 10. TERMINARZ (per-sprawa)
  // ═════════════════════════════════════════════════════════════
  function renderTerminarz(){
    const sec = ensureSection('terminarz-sprawy', 'Terminarz');
    const c = getCurrentCase(); const vc = getVaultCase();
    if(!c){ sec.innerHTML = '<div style="padding:40px;text-align:center">Wybierz sprawę.</div>'; return; }
    const terminy = (vc && vc.terminy) || [];
    const today = new Date(); today.setHours(0,0,0,0);
    // Tradycyjne terminy proceduralne (edytowalne tutaj) + agregaty (readonly):
    //   • deadline/przypomnienie z vc.todo[] (zarządzenia silnika)
    //   • deadline/przypomnienie z vc.zarzadzenia[] (zarządzenia operatora)
    //   • vc.termin (top-level najbliższy termin sprawy z modalu edycji)
    const isoRx = /^\d{4}-\d{2}-\d{2}$/;
    const aktywne = z => z && !z.zakonczone && z.status !== 'archiwum' && z.status !== 'zakonczone' && z.status !== 'wykonane';
    const derived = [];
    const harvest = (arr, srcKind) => {
      (arr||[]).forEach(z => {
        if(!aktywne(z)) return;
        const tytulBase = (z.tytul || (z.tresc||'').split('\n')[0] || srcKind).toString().slice(0,80);
        if(z.deadline && isoRx.test(String(z.deadline))){
          derived.push({data:z.deadline, rodzaj:'termin', opis:tytulBase, _src:srcKind, _ref:z.id, _kind:'deadline'});
        }
        if(z.przypomnienie && isoRx.test(String(z.przypomnienie)) && z.przypomnienie !== z.deadline){
          derived.push({data:z.przypomnienie, rodzaj:'przypomnienie', opis:tytulBase, _src:srcKind, _ref:z.id, _kind:'reminder'});
        }
      });
    };
    if(vc){
      harvest(vc.todo,        'todo');
      harvest(vc.zarzadzenia, 'zarzadzenie');
      if(vc.termin && isoRx.test(String(vc.termin)) && vc.termin !== '2099-12-31'){
        derived.push({data:vc.termin, rodzaj:'termin sprawy', opis:vc.termin_label||'Najbliższy termin', _src:'case_termin', _ref:'', _kind:'case'});
      }
    }
    // Sort: lista uporządkowana po dacie — vc.terminy[] miesza się z derived
    const sorted = terminy.slice().sort((a,b) => (a.data||'').localeCompare(b.data||''));
    const sortedDerived = derived.slice().sort((a,b) => (a.data||'').localeCompare(b.data||''));

    // Filtruj przeterminowane (zostaw tylko przyszłe i dzisiejsze)
    const sortedVisible = sorted.filter(t => {
      const valid = /^\d{4}-\d{2}-\d{2}$/.test(t.data||'');
      if(!valid) return true;
      return Math.ceil((window.__locD(t.data) - today)/86400000) >= 0;
    });
    const derivedVisible = sortedDerived.filter(t => {
      return Math.ceil((window.__locD(t.data) - today)/86400000) >= 0;
    });
    const hiddenCount = (sorted.length - sortedVisible.length) + (sortedDerived.length - derivedVisible.length);

    sec.innerHTML = `
      <div class="section-label">Terminarz — ${esc(c.sygnatura||c.folder)}</div>
      <div style="background:var(--card);border:1px solid var(--border);border-radius:var(--dn-r-md);padding:18px 22px;margin:14px 0">
        <div style="display:grid;grid-template-columns:130px 160px 1fr 110px;gap:10px">
          <input id="ter-data" type="date" style="padding:10px 12px;border:1px solid var(--border);border-radius:var(--dn-r-xs);font:400 var(--dn-fs-base) system-ui">
          <select id="ter-rodzaj" style="padding:10px 12px;border:1px solid var(--border);border-radius:var(--dn-r-xs);font:400 var(--dn-fs-base) system-ui">
            <option value="rozprawa">Rozprawa</option>
            <option value="posiedzenie">Posiedzenie</option>
            <option value="pismo">Termin pisma</option>
            <option value="oplata">Opłata</option>
            <option value="apelacja">Apelacja</option>
            <option value="zazalenie">Zażalenie</option>
            <option value="skarga">Skarga</option>
            <option value="inne">Inne</option>
          </select>
          <input id="ter-opis" type="text" placeholder="Opis terminu (np. 'Apelacja do SA Katowice za pośr. SO B-B')" style="padding:10px 12px;border:1px solid var(--border);border-radius:var(--dn-r-xs);font:400 var(--dn-fs-base) system-ui">
          <button class="btn gold sm" id="ter-add">+ Dodaj</button>
        </div>
      </div>
      <div style="background:var(--card);border:1px solid var(--border);border-radius:var(--dn-r-md);padding:18px 22px">
        <div style="display:flex;justify-content:space-between;align-items:center;gap:12px;margin-bottom:14px;flex-wrap:wrap">
          <div style="font:600 var(--dn-fs-base) system-ui;color:var(--text)">Daty krytyczne (${sortedVisible.length})${hiddenCount?' <span style="font:400 var(--dn-fs-xs) system-ui;color:var(--text-4)">· '+hiddenCount+' przeterminowanych ukrytych</span>':''}</div>
          <button onclick="window.__termClaudePrompt&&window.__termClaudePrompt()" style="display:inline-flex;align-items:center;gap:6px;background:linear-gradient(135deg,#1a4d2e,#0c1f14);color:#fff;border:none;border-radius:var(--dn-r-sm);padding:7px 14px;cursor:pointer;font:600 var(--dn-fs-sm) system-ui;white-space:nowrap"><svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="9" y="2" width="6" height="4" rx="1"/><path d="M17 4h2a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h2"/><line x1="9" y1="12" x2="15" y2="12"/><line x1="9" y1="16" x2="13" y2="16"/></svg>Claude: przegląd terminarza</button>
        </div>
        ${sortedVisible.length ? sortedVisible.map(t => {
          // Pola silnika (sync_vault) miewają inne nazwy niż ręczne wpisy — czytaj z fallbackiem.
          const tData = t.data || t.uplywa_dnia_roboczego || t.uplywa_dnia || t.data_uplywu || '';
          const tRodzaj = t.rodzaj || t.typ || '';
          const tOpis = t.opis || t.label || t.nazwa || t.tytul || '';
          const valid = /^\d{4}-\d{2}-\d{2}$/.test(tData);
          const dni = valid ? Math.ceil((window.__locD(tData) - today)/86400000) : null;
          const col = dni===null?'var(--text-3)':dni<=3?'var(--red,#a04040)':dni<=7?'var(--red,#a04040)':dni<=30?'var(--amber,#8a6820)':'var(--text-3)';
          const status = dni===null?'—':dni===0?'DZIŚ':dni===1?'jutro':'za '+dni+' dni';
          // Usuwanie po stabilnym kluczu (id || data|rodzaj|opis) — wpisy z silnika
          // często nie mają id. Wpisy silnikowe (brak id) nadpisywane są przy każdym
          // sync, więc ręczne usunięcie i tak nie jest trwałe → ukrywamy '×',
          // żeby nie dawać fałszywej afordancji (analogicznie do terminów pochodnych).
          const isSilnik = !t.id;
          const delKey = t.id || ('k|'+tData+'|'+tRodzaj+'|'+tOpis);
          const delBtn = isSilnik ? '' : `<button class="btn ghost sm" onclick="window.__caseDelTer&&window.__caseDelTer('${jsA(delKey)}')">×</button>`;
          return `<div style="padding:12px 14px;border-left:3px solid ${col};background:var(--surface);border-radius:0 var(--dn-r-xs) var(--dn-r-xs) 0;margin:8px 0;display:flex;justify-content:space-between;gap:14px;align-items:center"><div style="display:flex;gap:14px;align-items:center;flex:1"><div style="font:600 var(--dn-fs-base) 'JetBrains Mono',monospace;color:var(--text);min-width:100px">${esc(tData||'—')}</div><div style="font:500 var(--dn-fs-xs) system-ui;color:var(--gold-dark);text-transform:uppercase;letter-spacing:0.04em;min-width:90px">${esc(tRodzaj||'—')}</div><div style="font:400 var(--dn-fs-base) system-ui;flex:1">${esc(tOpis)}</div></div><div style="font:600 var(--dn-fs-sm) system-ui;color:${col};min-width:90px;text-align:right">${status}</div>${delBtn}</div>`;
        }).join('') : '<div style="padding:24px;text-align:center;color:var(--text-4);font:400 var(--dn-fs-base) system-ui">Brak nadchodzących terminów. Dodaj ręcznie albo skorzystaj z przycisku Claude powyżej.</div>'}
      </div>
      ${derivedVisible.length ? `
      <div style="background:var(--card);border:1px solid var(--border);border-radius:var(--dn-r-md);padding:18px 22px;margin-top:14px">
        <div style="font:600 var(--dn-fs-base) system-ui;color:var(--text);margin-bottom:6px">Terminy pochodne (${derivedVisible.length})</div>
        <div style="font:400 var(--dn-fs-xs) system-ui;color:var(--text-4);margin-bottom:14px">Wyciągnięte z zarządzeń, przypomnień i ustawień sprawy. Edytuj w macierzystej sekcji (Zarządzenia / Edytuj dane sprawy).</div>
        ${derivedVisible.map(t => {
          const dni = Math.ceil((window.__locD(t.data) - today)/86400000);
          const col = dni<=3?'var(--red,#a04040)':dni<=7?'var(--red,#a04040)':dni<=30?'var(--amber,#8a6820)':'var(--text-3)';
          const status = dni===0?'DZIŚ':dni===1?'jutro':'za '+dni+' dni';
          const srcLabel = t._src==='todo'?'zarządzenie silnika':t._src==='zarzadzenie'?'zarządzenie':t._src==='case_termin'?'termin sprawy':t._src;
          return `<div style="padding:12px 14px;border-left:3px dashed ${col};background:var(--surface);border-radius:0 var(--dn-r-xs) var(--dn-r-xs) 0;margin:8px 0;display:flex;justify-content:space-between;gap:14px;align-items:center;opacity:.92">
            <div style="display:flex;gap:14px;align-items:center;flex:1">
              <div style="font:600 var(--dn-fs-base) 'JetBrains Mono',monospace;color:var(--text);min-width:100px">${esc(t.data)}</div>
              <div style="font:500 var(--dn-fs-xs) system-ui;color:var(--gold-dark);text-transform:uppercase;letter-spacing:0.04em;min-width:120px">${esc(t.rodzaj)}</div>
              <div style="font:400 var(--dn-fs-base) system-ui;flex:1">${esc(t.opis)}<div style="font:400 var(--dn-fs-xs) system-ui;color:var(--text-4);margin-top:2px">źródło: ${esc(srcLabel)}${t._ref?' · '+esc(t._ref):''}</div></div>
            </div>
            <div style="font:600 var(--dn-fs-sm) system-ui;color:${col};min-width:90px;text-align:right">${status}</div>
          </div>`;
        }).join('')}
      </div>` : ''}
    `;
    const btn = document.getElementById('ter-add');
    if(btn) btn.onclick = async () => {
      const data = (document.getElementById('ter-data')||{}).value || '';
      const rodzaj = (document.getElementById('ter-rodzaj')||{}).value || 'inne';
      const opis = (document.getElementById('ter-opis')||{}).value || '';
      if(!data){ toast('Wybierz datę','warn'); return; }
      await apiAppend(c.id, 'terminy', {data, rodzaj, opis:opis.trim()});
      await reloadVault();
      renderTerminarz();
      toast('Termin dodany','ok');
    };
  }
  window.__caseDelTer = async function(id){
    if(!id){ toast('Termin bez identyfikatora — odśwież terminarz','warn'); return; }
    if(!confirm('Usunąć termin?')) return;
    const c = getCurrentCase(); const vc = getVaultCase();
    if(!c || !vc) return;
    // Dopasowanie po stabilnym kluczu (id || data|rodzaj|opis) — spójnie z renderem,
    // bo wpisy z silnika często nie mają pola id.
    const sameKey = t => (t.id || ('k|'
      + (t.data||t.uplywa_dnia_roboczego||t.uplywa_dnia||t.data_uplywu||'') + '|'
      + (t.rodzaj||t.typ||'') + '|'
      + (t.opis||t.label||t.nazwa||t.tytul||'')));
    let removed = false;
    const arr = (vc.terminy||[]).filter(t => {
      if(!removed && sameKey(t) === id){ removed = true; return false; }
      return true;
    });
    await apiMerge(c.id, {terminy: arr});
    await reloadVault(); renderTerminarz();
  };

  window.__termClaudePrompt = function(){
    const prompt = `Jesteś asystentem prawnym Danaco HUB. Zadanie: kompleksowy przegląd i reinicjalizacja terminarza WSZYSTKICH spraw.

Użyj MCP danaco-core w takiej kolejności:
1. hub_akta_lista — pobierz listę wszystkich aktywnych spraw
2. Dla KAŻDEJ sprawy:
   a) hub_podejmij(folder) — otwórz sprawę
   b) hub_akta_lista + tools_pdf_tekst — przejrzyj dokumenty, pisma, protokoły, odpisy orzeczeń
   c) Wyciągnij WSZYSTKIE NADCHODZĄCE terminy (od dziś włącznie): rozprawy, posiedzenia, deadline pism, opłaty sądowe, terminy zaskarżenia
   d) hub_metadane_zapisz(folder, {terminy: [...]}) — zapisz tablicę terminów

Format każdego terminu (WYMAGANY):
{
  "id": "t-[folder]-[N]",
  "data": "YYYY-MM-DD",
  "rodzaj": "rozprawa|posiedzenie|pismo|oplata|apelacja|zazalenie|skarga|inne",
  "opis": "Pełny opis — np. Rozprawa przed SO Katowice, sygn. I C 123/24"
}

ZASADY:
- Wpisuj WYŁĄCZNIE terminy z datą DZIŚ lub w przyszłości (nie retrospektywne)
- Jeśli sprawa nie ma żadnych nadchodzących terminów — zapisz pustą tablicę [] (czyści stare dane)
- Każdą sprawę obsłuż osobnym wywołaniem hub_metadane_zapisz
- Po zakończeniu: podsumowanie — folder + liczba zapisanych terminów dla każdej sprawy

Prowadź terminarz wg kalendarza: kiedy pojawią się nowe pisma lub protokoły — aktualizuj terminy.`;
    if(typeof window.__showClaudePromptModal === 'function'){
      window.__showClaudePromptModal('Przegląd terminarza wszystkich spraw', prompt, null);
    } else {
      // fallback — prosty modal
      const old = document.getElementById('ter-claude-modal'); if(old) old.remove();
      const m = document.createElement('div');
      m.id = 'ter-claude-modal';
      m.style.cssText = 'position:fixed;inset:0;background:rgba(0,0,0,.55);z-index:calc(var(--dn-warstwa-powiadomienie) + 6);display:flex;align-items:center;justify-content:center;padding:20px';
      m.innerHTML = `<div style="background:var(--card,#fff);border-radius:var(--dn-r-lg);box-shadow:0 20px 60px rgba(0,0,0,.3);max-width:680px;width:100%;padding:24px">
        <div style="font:700 var(--dn-fs-md) system-ui;color:var(--text);margin-bottom:12px;display:flex;align-items:center;gap:8px"><svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="9" y="2" width="6" height="4" rx="1"/><path d="M17 4h2a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h2"/><line x1="9" y1="12" x2="15" y2="12"/><line x1="9" y1="16" x2="13" y2="16"/></svg>Przegląd terminarza — Claude Desktop</div>
        <textarea readonly style="width:100%;height:300px;padding:12px;border:1px solid var(--border,#ddd);border-radius:var(--dn-r-sm);font:400 var(--dn-fs-sm)/1.6 monospace;resize:vertical;box-sizing:border-box">${prompt.replace(/</g,'&lt;').replace(/>/g,'&gt;')}</textarea>
        <div style="display:flex;justify-content:flex-end;gap:10px;margin-top:12px">
          <button onclick="navigator.clipboard&&navigator.clipboard.writeText(this.closest('[id]').querySelector('textarea').value);this.textContent='✓ Skopiowano!'" style="display:inline-flex;align-items:center;gap:7px;background:#1a4d2e;color:#fff;border:none;border-radius:var(--dn-r-sm);padding:9px 18px;cursor:pointer;font:600 var(--dn-fs-base) system-ui"><svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="9" y="2" width="6" height="4" rx="1"/><path d="M17 4h2a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h2"/></svg>Kopiuj</button>
          <button onclick="document.getElementById('ter-claude-modal').remove()" style="background:none;border:1px solid var(--border,#ddd);border-radius:var(--dn-r-sm);padding:9px 18px;cursor:pointer;font:600 var(--dn-fs-base) system-ui">Zamknij</button>
        </div>
      </div>`;
      document.body.appendChild(m);
      m.addEventListener('click', e=>{ if(e.target===m) m.remove(); });
    }
  };

  // ═════════════════════════════════════════════════════════════
  // 11. HISTORIA
  // ═════════════════════════════════════════════════════════════
  function renderHistoria(){
    const sec = document.getElementById('historia');
    if(!sec) return;
    const c = getCurrentCase(); const vc = getVaultCase();
    if(!c){ sec.innerHTML = '<div style="padding:40px;text-align:center">Wybierz sprawę.</div>'; return; }

    // Zbierz wszystkie zdarzenia z różnych źródeł:
    const events = [];
    (vc && vc.sesje_claude || []).forEach(s => events.push({
      data: s.data, typ: 'Claude', opis: 'Sesja Claude · ' + (s.preset||s.status||'') + (s.sekcje_zaimportowane && s.sekcje_zaimportowane.length ? ' · sekcje: ' + s.sekcje_zaimportowane.join(', ') : ''),
    }));
    (vc && vc.pisma || []).forEach(p => events.push({
      data: p.data, typ: 'Pismo', opis: (p.tytul||p.typ||'Pismo') + (p.status?' · '+p.status:''),
    }));
    (vc && vc.terminy || []).forEach(t => events.push({
      data: t.data, typ: 'Termin', opis: (t.rodzaj||t.typ||'termin') + (t.opis?' · '+t.opis:''),
    }));
    (vc && vc.zarzadzenia || []).forEach(z => events.push({
      data: z.data, typ: 'Zarządzenie', opis: z.tytul,
    }));
    (vc && vc.notatki_sprawy || []).forEach(n => events.push({
      data: n.data, typ: 'Notatka', opis: n.tytul || (typeof n.tresc==='string' ? n.tresc.slice(0,80) : ''),
    }));
    if(vc && vc._reindexed_at) events.push({data: vc._reindexed_at, typ:'Reindex', opis:'Reindeks akt sprawy'});
    if(vc && vc._updated_at) events.push({data: vc._updated_at, typ:'Aktualizacja', opis:'Zmiana danych sprawy'});

    events.sort((a,b) => (b.data||'').localeCompare(a.data||''));

    sec.innerHTML = `
      <div class="section-label">Historia sprawy — ${esc(c.sygnatura||c.folder)}</div>
      <div style="background:var(--card);border:1px solid var(--border);border-radius:var(--dn-r-md);padding:18px 22px;margin:14px 0">
        <div style="font:600 var(--dn-fs-base) system-ui;color:var(--text);margin-bottom:14px">Wszystkie zmiany (${events.length})</div>
        ${events.length ? events.map(e => {
          const dt = (e.data||'').replace('T',' ').slice(0,16);
          const colors = {Claude:'var(--gold-dark,#8a6a30)',Pismo:'var(--forest-2,#1A4D2E)',Termin:'var(--amber,#8a6820)','Zarządzenie':'var(--red,#a04040)',Notatka:'var(--text-3)',Reindex:'var(--text-4)','Aktualizacja':'var(--text-3)'};
          const col = colors[e.typ] || 'var(--text-3)';
          return `<div style="padding:10px 14px;border-left:3px solid ${col};margin:6px 0;background:var(--surface);border-radius:0 var(--dn-r-xs) var(--dn-r-xs) 0"><div style="display:flex;gap:10px;align-items:baseline"><span style="font:500 var(--dn-fs-sm) 'JetBrains Mono',monospace;color:var(--text-3);white-space:nowrap;min-width:130px">${esc(dt)}</span><span style="font:600 var(--dn-fs-xs) system-ui;color:${col};text-transform:uppercase;letter-spacing:0.04em;min-width:90px">${esc(e.typ)}</span><span style="font:400 var(--dn-fs-base) system-ui;color:var(--text);flex:1">${esc(e.opis||'')}</span></div></div>`;
        }).join('') : '<div style="padding:24px;text-align:center;color:var(--text-4);font:400 var(--dn-fs-base) system-ui">Brak historii. Każda akcja (import z Claude, dodanie zarządzenia, terminu, notatki) pojawi się tutaj automatycznie.</div>'}
      </div>
    `;
  }

  // ═════════════════════════════════════════════════════════════
  // ROUTER — podłączamy renderery do switchCaseTab
  // ═════════════════════════════════════════════════════════════
  const RENDERERS = {
    'pulpit-sprawy':      enhancePulpitSprawy,
    'akta-sprawy':        enhanceAkta,
    'akta':               enhanceAkta,
    // Pisma procesowe — przepięte na uniwersalny crmRenderArtefactList z hub-protokol.js
    // (taki sam pattern co Mapa/Karta/Analiza/Memorandum): lista wersji + podgląd PDF
    // + przyciski Wgraj/Drukuj/DOCX/PDF/MD. Legacy renderPismaProcesowe wycofany.
    'pisma-sprawy': () => {
      if(typeof window.crmRenderArtefactList === 'function'){
        window.crmRenderArtefactList('pisma-sprawy');
      } else {
        renderPismaProcesowe();  // fallback gdyby hub-protokol.js nie był jeszcze załadowany
      }
    },
    // mapa / karta / analiza — pełna obsługa w hub-protokol.js (crmRenderMapa,
    // crmRenderKarta, crmRenderAnaliza z 8 sub-zakładkami = szablony 03–10).
    // Lokalne renderery z hub-case-sections.js BYŁY tu wcześniej i NADPISYWAŁY
    // dynamic-container moim renderem, kasując 8 sub-zakładek. Wyłączone.
    'mapa': () => { if(typeof window.crmRenderMapa==='function') window.crmRenderMapa(); },
    'karta': () => { if(typeof window.crmRenderKarta==='function') window.crmRenderKarta(); },
    'analiza': () => { if(typeof window.crmRenderAnaliza==='function') window.crmRenderAnaliza(); },
    // Materiały LEX — używamy renderLexCase z hub-lex.js (pełna biblioteka LEX
    // przefiltrowana do bieżącej sprawy). Legacy renderMaterialyLEX (oparte na
    // vc.orzecznictwo[] z czasów Agent-3 Inquisitor iuris) WYŁĄCZONE — nadpisywało
    // mój kontener placeholdrem z OLD UI.
    'lex-sprawa': () => {
      const fn = window.renderLexCase || window.lexCaseRefresh;
      if(typeof fn === 'function'){
        const cc = window.CURRENT_CASE || null;
        const folder = cc && (cc.folder || cc.id);
        if(folder){
          try { fn(folder); } catch(e){ console.warn('[case-sections] renderLexCase fail', e); }
        }
      }
      // ŻADNEGO fallbacku do renderMaterialyLEX — jeśli hub-lex.js się nie załadował,
      // pokaż czytelny komunikat (zamiast zalegacy UI ze starym schematem vc.orzecznictwo[]).
    },
    'materialy-lex': () => {
      const hasProtokol = typeof window.crmRenderLexSprawa === 'function';
      if(hasProtokol) window.crmRenderLexSprawa();
      else renderMaterialyLEX();
    },
    'zarzadzenia-sprawy': renderZarzadzenia,
    'notatki-sprawy':     renderNotatki,
    'terminarz-sprawy':   renderTerminarz,
    'historia': function(){ if(typeof window.crmRenderHistoria==='function') window.crmRenderHistoria(); else renderHistoria(); },
  };

  function hookSwitchCaseTab(){
    if(typeof window.switchCaseTab !== 'function'){
      setTimeout(hookSwitchCaseTab, 200);
      return;
    }
    if(window.switchCaseTab.__caseSecHooked) return;
    const _orig = window.switchCaseTab;
    window.switchCaseTab = function(tabId){
      const r = _orig.apply(this, arguments);
      try {
        const fn = RENDERERS[tabId];
        if(fn){
          setTimeout(() => {
            fn();
            // Force .active na właściwej sekcji (gdyby switchCaseTab w HTML jej nie ustawił —
            // np. bo sekcja była dynamiczna i nie istniała w momencie wywołania)
            // Znajdź właściwy id sekcji (z CASE_TABS - może być .sec lub .id)
            let targetId = tabId;
            try {
              if(typeof CASE_TABS !== 'undefined' && Array.isArray(CASE_TABS)){
                const tab = CASE_TABS.find(t => t.id === tabId);
                if(tab && tab.sec) targetId = tab.sec;
              }
            } catch(_){ window.__danacoUsterka && window.__danacoUsterka(_, 'hub-case-sections.js:1775'); }
            const target = document.getElementById(targetId);
            if(target && !target.classList.contains('active')){
              // Usuń .active z innych sekcji (CASE_VIEW)
              document.querySelectorAll('section.section').forEach(s => s.classList.remove('active'));
              target.classList.add('active');
            }
          }, 50);
        }
      } catch(e){ console.warn('[case-sections] switchCaseTab', e); }
      return r;
    };
    window.switchCaseTab.__caseSecHooked = true;
  }
  hookSwitchCaseTab();

  // Re-render aktualnej zakładki po setActiveCase
  function hookSetActiveCase(){
    if(typeof window.setActiveCase !== 'function'){
      setTimeout(hookSetActiveCase, 200);
      return;
    }
    if(window.setActiveCase.__caseSecHooked) return;
    const _orig = window.setActiveCase;
    window.setActiveCase = function(id){
      const r = _orig.apply(this, arguments);
      try {
        // Re-render aktualnie aktywnej zakładki sprawy
        setTimeout(() => {
          const activeTab = document.querySelector('.cv-tab.active');
          const tabId = activeTab ? activeTab.getAttribute('data-tabid') : null;
          if(tabId){
            const fn = RENDERERS[tabId];
            if(fn) fn();
          }
        }, 100);
      } catch(e){ window.__danacoUsterka && window.__danacoUsterka(e, 'hub-case-sections.js:1811'); }
      return r;
    };
    window.setActiveCase.__caseSecHooked = true;
  }
  hookSetActiveCase();

  // ═════════════════════════════════════════════════════════════
  // WARUNKOWE PRZYCISKI — pokaż/ukryj na podstawie rodzaju sprawy
  // ═════════════════════════════════════════════════════════════
  function refreshCondButtons(){
    const c = (typeof getCurrentCase === 'function') ? getCurrentCase() : null;
    const rodzaj = (c && c.rodzaj) ? c.rodzaj.toLowerCase() : '';
    const etap   = (c && c.etap)   ? c.etap.toLowerCase()   : '';
    document.querySelectorAll('.cond-btn[data-cond]').forEach(btn => {
      const vals = btn.getAttribute('data-cond').split(',').map(s => s.trim().toLowerCase());
      const show = vals.some(v => rodzaj.includes(v) || etap.includes(v));
      btn.style.display = show ? '' : 'none';
    });
  }
  window.refreshCondButtons = refreshCondButtons;

  // Odśwież po zmianie aktywnej sprawy
  function hookCondOnCaseChange(){
    if(typeof window.setActiveCase !== 'function'){ setTimeout(hookCondOnCaseChange, 300); return; }
    if(window.setActiveCase.__condHooked) return;
    const _orig = window.setActiveCase;
    window.setActiveCase = function(){
      const r = _orig.apply(this, arguments);
      try { setTimeout(refreshCondButtons, 150); } catch(_){ window.__danacoUsterka && window.__danacoUsterka(_, 'hub-case-sections.js:1840'); }
      return r;
    };
    window.setActiveCase.__condHooked = true;
  }
  hookCondOnCaseChange();
  // Pierwsze uruchomienie
  setTimeout(refreshCondButtons, 500);

  console.debug('[case-sections] 11 zakładek sprawy zarejestrowanych');
})();
