// Copyright (c) 2026 Danaco Official | Danaco Holding Group Sp. z o.o. All rights reserved.
// Use is subject to license terms: see the LICENSE file or https://www.danaco-group.pl
// https://github.com/DanacoOfficial | support@danaco-group.pl
/* ═════════════════════════════════════════════════════════════
   DANACO HUB — TRYB CLAUDE-ONLY
   ─────────────────────────────────────────────────────────────
   Filozofia: aplikacja jako INTERFEJS do współpracy z Claude.ai.
   Zostają tylko sekcje, które albo łączą się z Claude'em (most:
   eksport/import/outbox), albo są ZASILANE przez parser jego
   odpowiedzi (Mapa, Etapy, Strategia, Orzecznictwo, Pisma, Audyt,
   Sesje Claude).

   Wszystkie sekcje manualne (CRM, Dziennik, Zadania, Kalkulator,
   Terminarz, Kalendarz, Notatki ogólne, Biblioteka, Skaner,
   Analityka, Materiały, Wzory, Pisma robocze, Zarządzenia,
   Pismo Studio manualny edytor, Memorandum, Powiązania, Analiza
   prawna, Fakty, Historia) — ukryte przez CSS display:none.

   Pliki kodu zostają na dysku (nic nie kasujemy fizycznie).
   Toggle w Ustawieniach pozwala wrócić do pełnego trybu.
   ═════════════════════════════════════════════════════════════ */
(function(){
  'use strict';

  // U-3 + F fix: tryb minimal jest teraz OPT-IN (domyślnie WYŁĄCZONY).
  // Toggle: w sekcji Ustawienia → ten skrypt sam wstawia kartę "Tryb interfejsu".
  // Powód zmiany: poprzednio default ON ukrywał 60% UI (zarządzenia, notatki,
  // strategia, fakty, terminy, kalendarz itd.), powodując że operator widział
  // przyciski prowadzące do nieosiągalnych sekcji.
  function isClaudeOnly(){
    try {
      const v = localStorage.getItem('danaco_minimal');
      return v === 'true';   // domyślnie OFF — pełny tryb pokazuje wszystkie sekcje
    } catch(_){ return false; }
  }

  // Toggle w Ustawieniach — pokazywany ZAWSZE (niezależnie od stanu trybu),
  // żeby operator mógł włączyć/wyłączyć minimal bez ręcznego edytowania localStorage.
  function injectToggleAlways(){
    let tries = 0;
    function tryAdd(){
      const ust = document.getElementById('ustawienia');
      if(!ust){
        if(++tries < 40) setTimeout(tryAdd, 300);
        return;
      }
      // Usuń stary toggle (z aktywnego trybu) jeśli istnieje — zastąpimy nowym
      ust.querySelectorAll('.danaco-claude-only-toggle, .danaco-minimal-toggle').forEach(el => el.remove());
      const active = isClaudeOnly();
      const card = document.createElement('div');
      card.className = 'danaco-minimal-toggle';
      card.style.cssText = 'background:var(--card,#fff);border:1px solid var(--border,#e8e6e2);border-radius:var(--dn-r-sm);padding:18px 22px;margin:16px 0;max-width:780px';
      card.innerHTML = `
        <div style="font:600 var(--dn-fs-base)/1.4 system-ui;color:var(--text);margin-bottom:8px">Tryb interfejsu aplikacji</div>
        <div style="font:400 var(--dn-fs-base)/1.6 system-ui;color:var(--text-2);margin-bottom:14px">
          <strong>Tryb pełny (domyślny):</strong> wszystkie sekcje aplikacji — zarządzenia, notatki, terminy, kalendarz, biblioteka, skaner, analityka, pisma manualne.<br>
          <strong>Tryb CLAUDE-ONLY (opt-in):</strong> ogranicza UI tylko do sekcji bezpośrednio łączących się z Claude.ai (Mapa, Karta, Analiza, Memorandum, Pisma procesowe, Materiały LEX) oraz mostu eksport/import/outbox. Ukrywa narzędzia manualne ale ich nie usuwa.
        </div>
        <div style="display:flex;gap:12px;align-items:center;flex-wrap:wrap;margin-bottom:8px">
          ${active
            ? '<button class="btn gold sm" id="danaco-minimal-disable">Wyłącz tryb Claude-Only (pokaż wszystko)</button><span style="font:500 var(--dn-fs-sm) system-ui;color:var(--gold-dark,#aa8748)">✓ Tryb CLAUDE-ONLY aktywny</span>'
            : '<button class="btn ghost sm" id="danaco-minimal-enable">Włącz tryb Claude-Only (uprość UI)</button><span style="font:500 var(--dn-fs-sm) system-ui;color:var(--green,#4a7a60)">✓ Tryb pełny aktywny</span>'
          }
        </div>
        <div style="font:400 var(--dn-fs-xs) system-ui;color:var(--text-4)">Przełączenie wymaga F5. Stan zapisany w <code>localStorage.danaco_minimal</code>.</div>
      `;
      ust.insertBefore(card, ust.firstChild);
      const enableBtn = document.getElementById('danaco-minimal-enable');
      if(enableBtn) enableBtn.onclick = () => {
        try { localStorage.setItem('danaco_minimal', 'true'); } catch(_){ window.__danacoUsterka && window.__danacoUsterka(_, 'hub-minimal.js:67'); }
        if(confirm('Włączyć tryb Claude-Only?\n\nUkryje sekcje narzędzi manualnych (zarządzenia, kalendarz, biblioteka, skaner itd.).\nStrona się przeładuje.')){
          location.reload();
        }
      };
      const disableBtn = document.getElementById('danaco-minimal-disable');
      if(disableBtn) disableBtn.onclick = () => {
        try { localStorage.setItem('danaco_minimal', 'false'); } catch(_){ window.__danacoUsterka && window.__danacoUsterka(_, 'hub-minimal.js:74'); }
        if(confirm('Przywrócić pełen tryb z wszystkimi sekcjami?\n\nStrona się przeładuje.')){
          location.reload();
        }
      };
    }
    tryAdd();
  }
  // Box „Tryb interfejsu aplikacji" usunięty z UI na życzenie operatora.
  // Funkcja injectToggleAlways pozostaje zdefiniowana (kompatybilność), ale nie jest wołana —
  // karta nie pojawia się już w Ustawieniach. Tryb można nadal przełączyć przez
  // localStorage.danaco_minimal jeśli zajdzie potrzeba.
  // injectToggleAlways();

  if(!isClaudeOnly()){
    console.debug('[DANACO claude-only] WYŁĄCZONY — pełen tryb (default)');
    return;
  }
  console.debug('[DANACO claude-only] AKTYWNY — pokazuję tylko sekcje współpracujące z Claude.ai');

  // ═════════════════════════════════════════════════════════════
  // 1. CSS: ukryj wszystko poza Claude-related
  // ═════════════════════════════════════════════════════════════
  function injectCSS(){
    if(document.getElementById('danaco-claude-only-css')) return;
    const s = document.createElement('style');
    s.id = 'danaco-claude-only-css';
    s.textContent = `
      /* ── SIDEBAR: zostają Pulpit, Sprawy, Dokumenty (globalna), + cała Biblioteka, Skaner OCR, Ustawienia ── */
      /* (Biblioteka i Skaner przywrócone na życzenie operatora) */
      [data-tab="terminy"],
      [data-tab="kalendarz"],
      [data-tab="notatki"],
      [data-tab="zarzadzenia"],
      [data-tab="analityka"]{ display:none !important; }

      /* ── Sekcje globalne, których nie chcemy ── */
      /* (Biblioteka i Skaner przywrócone — patrz wybór operatora) */
      #klienci,
      #terminy,
      #kalendarz,
      #notatki,
      #zarzadzenia,
      #analityka{ display:none !important; }

      /* ── Sekcje per-sprawa: zostają wszystkie z nowej listy 11 zakładek ── */
      /* Ukryte tylko te, które nie są w nowej kolejności: */
      #dziennik,
      #todo-sprawy,
      #fakty,
      #powiazania,
      #strategia,
      #orzecznictwo,
      #pismo,
      #memorandum,
      #etapy,
      #audyt,
      #sesje-claude{ display:none !important; }

      /* ── Sygnalizatory CRM / manualne narzędzia w nagłówku sprawy ── */
      .tools-bar-extra{ display:none !important; }

      /* Diagnostyka wypełnienia (z karty sprawy CRM) */
      .danaco-diagnostyka-wypelnienia{ display:none !important; }

      /* Banner promo dla pipeline (jeśli się gdzieś pojawia) */
      [data-claude-promo]{ display:none !important; }

      /* ── RYGOR pill w nagłówku sprawy — niepotrzebny, nie zmieniamy rygoru ── */
      .cv-rygor-pill{ display:none !important; }
      .cv-rygor-menu{ display:none !important; }

      /* ── PULPIT KANCELARII: ukryj tylko PUSTE boxy (nie nuclear) ── */
      /* Nuclear hide-all + revert psuł flex w pulpit-quick-actions */
      #pulpit > div:empty,
      #pulpit .banner:empty,
      #pulpit .case-banner:empty,
      #pulpit .scope-banner:empty,
      #pulpit-critical-alert:empty,
      #pulpit-critical-alert:not(:has(*)),
      #pulpit-banner:empty,
      #pulpit-banner:not(:has(*)){ display:none !important; }
      /* Force display:flex dla pulpit-quick-actions na wypadek konfliktu */
      .pulpit-quick-actions{ display:flex !important; gap:10px; flex-wrap:wrap; }

      /* ── PULPIT SPRAWY: ukryj zbędne karty ── */
      /* User: zostają tylko 4 KPI + Zarządzenia + Notatki + Ostatnio dodane dokumenty */
      #pulpit-sprawy .card:has(#ps-pipeline){ display:none !important; }
      #pulpit-sprawy .card:has(#ps-terms){ display:none !important; }
      #pulpit-sprawy .card:has(#ps-actions){ display:none !important; }
      /* Karta "Skróty kluczowych sekcji" — usuń przez JS (nie ma unikalnego id) */
      #pulpit-sprawy .card.ps-shortcuts-hide{ display:none !important; }
      /* Jeśli grid-2 ma tylko jeden widoczny child — wyświetl jak grid-1 */
      #pulpit-sprawy .grid-2{ grid-template-columns:1fr 1fr }

      /* ── KPI: zmniejszone fonty w boxach Pulpit sprawy ── */
      /* Oryginał: kpi-value 36px / kpi-label 11px / kpi-sub 12px
         User: "wielkosc fontu jest zbyt duza" → zmniejszamy do ~24px */
      .kpi-value{ font-size:var(--dn-fs-2xl) !important; letter-spacing:-0.4px !important; font-weight:400 !important; }
      .kpi-value.small{ font-size:var(--dn-fs-lg) !important; }
      .kpi-value .pct{ font-size:var(--dn-fs-base) !important; }
      .kpi-label{ font-size:var(--dn-fs-xs) !important; letter-spacing:1.2px !important; margin-bottom:8px !important; }
      .kpi-sub{ font-size:var(--dn-fs-xs) !important; margin-top:6px !important; line-height:1.4 !important; }

      /* ── AKTA SPRAWY: prosta biblioteka, bez filtrów kategorii ── */
      /* Kategoryzacja jest autogenerowana z nazwy pliku przez ekstraktor
         i często myli — chowamy paski filtrów, kolorowe tagi, fałszywe
         streszczenia i pseudo-uwagi obronne z demo. */
      .doc-filters{ display:none !important; }
      .doc-item .tag{ display:none !important; }
      .doc-item .doc-summary{ display:none !important; }
      .doc-item .doc-note{ display:none !important; }
      /* Ikona dokumentu — neutralna, bez kolorów kategorii */
      .doc-ic{ background:var(--surface,#f7f5f0) !important; color:var(--text-3,#6e6e7a) !important; }
    `;
    document.head.appendChild(s);
  }
  injectCSS();

  // ═════════════════════════════════════════════════════════════
  // 2. CASE_TABS — tylko 9 zakładek zasilanych przez Claude'a
  // ═════════════════════════════════════════════════════════════
  const CLAUDE_TABS = [
    {id:'pulpit-sprawy',  label:'Pulpit sprawy',    num:'1'},
    {id:'akta-sprawy',    label:'Akta sprawy',      num:'2', sec:'akta'},
    {id:'pisma-sprawy',   label:'Pisma procesowe',  num:'3'},
    {id:'mapa',           label:'Mapa sprawy',      num:'4'},
    {id:'karta',          label:'Karta kontrolna',  num:'5'},
    {id:'lex-sprawa',     label:'Materiały LEX',    num:'6'},
    {id:'analiza',        label:'Analiza prawna',   num:'7'},
    {id:'zarzadzenia-sprawy', label:'Zarządzenia',  num:'8'},
    {id:'notatki-sprawy', label:'Notatki',          num:'9'},
    {id:'terminarz-sprawy', label:'Terminarz',      num:'10'},
    {id:'historia',       label:'Historia',         num:'11'},
  ];

  function applyCaseTabs(){
    try {
      if(typeof window.CASE_TABS === 'undefined' || !Array.isArray(window.CASE_TABS)){
        setTimeout(applyCaseTabs, 200);
        return;
      }
      window.CASE_TABS = CLAUDE_TABS.slice();
      // Re-render zakładek jeśli jesteśmy w widoku sprawy
      try {
        if(typeof window.renderCaseViewTabs === 'function' && window.IN_CASE_VIEW){
          window.renderCaseViewTabs('pulpit-sprawy');
        }
      } catch(e){ window.__danacoUsterka && window.__danacoUsterka(e, 'hub-minimal.js:222'); }
    } catch(e){ console.warn('[DANACO claude-only] applyCaseTabs', e); }
  }
  applyCaseTabs();

  // Re-aplikuj po każdym wejściu w sprawę
  document.addEventListener('click', (e) => {
    const t = e.target && e.target.closest && e.target.closest('[onclick*="openCase"], [onclick*="enterCaseView"]');
    if(t) setTimeout(applyCaseTabs, 100);
  });

  // ═════════════════════════════════════════════════════════════
  // 3. Pasek mostu Claude w nagłówku sprawy — TYLKO 3 przyciski
  //    (Eksport / Import / Outbox), bez Kalkulatora/Konfliktów/etc.
  // ═════════════════════════════════════════════════════════════
  function overrideEnsureBridge(){
    const noop = () => {};
    function setBridge(){
      if(typeof window.ensureClaudeBridge !== 'function'){
        setTimeout(setBridge, 300);
        return;
      }
      // Zachowaj oryginalny pasek .claude-bridge (Eksport/Import) — usuń .tools-bar-extra
      const _orig = window.ensureClaudeBridge;
      window.ensureClaudeBridge = function(){
        try {
          _orig();
          const hdr = document.getElementById('cv-hdr');
          if(hdr){
            hdr.querySelectorAll('.tools-bar-extra, .minimal-tools').forEach(el => el.remove());
            // Dorzuć jeden przycisk: Outbox (Artefakty z Pobrane)
            const bar = hdr.querySelector('.claude-bridge');
            if(bar && !bar.querySelector('.claude-only-outbox-btn')){
              const btn = document.createElement('button');
              btn.className = 'btn gold sm claude-only-outbox-btn';
              btn.innerHTML = 'Artefakty Claude z Pobrane';
              btn.onclick = () => { if(typeof window.openOutboxModal === 'function') window.openOutboxModal(); };
              bar.appendChild(btn);
            }
            // Usuń wszystkie inne dodatkowe paski (Karta sprawy itp.)
            bar && bar.querySelectorAll('button[onclick*="karta"]').forEach(b => b.remove());
          }
        } catch(e){ console.warn('[DANACO claude-only] bridge', e); }
      };
    }
    setBridge();
  }
  overrideEnsureBridge();

  // ═════════════════════════════════════════════════════════════
  // 4. Pulpit sprawy — uproszczony, bez pipeline pseudo-Claude
  // ═════════════════════════════════════════════════════════════
  function overrideRenderPulpitSprawy(){
    if(typeof window.renderPulpitSprawy !== 'function'){
      setTimeout(overrideRenderPulpitSprawy, 300);
      return;
    }
    if(window.renderPulpitSprawy.__claudeOnlyOverridden) return;
    const _orig = window.renderPulpitSprawy;
    window.renderPulpitSprawy = function(){
      try {
        _orig.apply(this, arguments);
        // Pipeline placeholder → komunikat o instrukcji
        const pipe = document.getElementById('ps-pipeline');
        if(pipe){
          pipe.innerHTML = `<div style="padding:16px;background:var(--gold-ghost,#f7f5f0);border-left:3px solid var(--gold,#aa8748);border-radius:0 var(--dn-r-xs) var(--dn-r-xs) 0;font:400 var(--dn-fs-base)/1.6 system-ui;color:var(--text-2)">
            <strong>Most do Claude.ai aktywny.</strong> Pełna analiza sprawy (Mapa · Etapy · Strategia · Orzecznictwo · Pisma · Audyt) wypełni się automatycznie po imporcie artefaktu od Claude'a.<br>
            <span style="color:var(--text-3);font-size:var(--dn-fs-sm);margin-top:6px;display:inline-block">Użyj: Eksportuj kontekst → wklej w Claude.ai → Pobierz artefakt</span>
          </div>`;
        }
        // Usuń manualne narzędzia (przyciski jeśli się pojawią)
        document.querySelectorAll('#cv-hdr [onclick*="crmDownloadDossier"], #cv-hdr [onclick*="openKalkulatorTerminow"], #cv-hdr [onclick*="crmSprawdzKonflikty"]').forEach(el => el.remove());

        // ── KPI "Termin krytyczny": wyczyść NaN i mock 999d ──
        // Realny termin = pierwszy przyszły z vc.terminy[] z poprawną datą YYYY-MM-DD
        let realnyTermin = null;
        try {
          const c = (typeof CURRENT_CASE !== 'undefined') ? CURRENT_CASE : null;
          const vc = c && window.__VAULT_BY_FOLDER ? window.__VAULT_BY_FOLDER[c.folder] : null;
          if(vc && Array.isArray(vc.terminy)){
            const today = new Date(); today.setHours(0,0,0,0);
            const przyszle = vc.terminy
              .filter(t => /^\d{4}-\d{2}-\d{2}$/.test(t.data||''))   // tylko poprawne ISO daty
              .filter(t => new Date(t.data) >= today)
              .sort((a,b) => (a.data||'').localeCompare(b.data||''));
            if(przyszle.length) realnyTermin = przyszle[0];
          }
        } catch(_){ window.__danacoUsterka && window.__danacoUsterka(_, 'hub-minimal.js:309'); }

        const kpiTerm = document.getElementById('ps-term');
        const kpiTermSub = document.getElementById('ps-term-sub');
        if(realnyTermin){
          const dni = Math.ceil((window.__locD(realnyTermin.data) - new Date(new Date().setHours(0,0,0,0)))/86400000);
          if(kpiTerm) kpiTerm.textContent = dni + 'd';
          if(kpiTermSub){
            const opis = (realnyTermin.opis || realnyTermin.rodzaj || 'termin').toString().slice(0,80);
            kpiTermSub.textContent = opis + ' · ' + realnyTermin.data;
            kpiTermSub.className = 'kpi-sub ' + (dni<=3 ? 'red' : dni<=7 ? 'red' : dni<=30 ? 'amber' : 'green');
          }
        } else {
          if(kpiTerm) kpiTerm.textContent = '—';
          if(kpiTermSub){ kpiTermSub.textContent = 'brak terminów'; kpiTermSub.className = 'kpi-sub'; }
        }
      } catch(e){ console.warn('[DANACO claude-only] pulpitSprawy', e); }
    };
    window.renderPulpitSprawy.__claudeOnlyOverridden = true;
  }
  overrideRenderPulpitSprawy();

  // ─── DOBICIE KPI: __clearPulpitSprawy z hub-nav.js (wywoływane setTimeout
  //     po setActiveCase) ma liberalny filtr `new Date(t.data||'9999')`,
  //     który łapie śmieciowe wpisy terminy[] z pustą datą i długimi opisami
  //     ("opłata stała 600 zł..."). Nadpisuję funkcję ze ścisłym filtrem ISO. ─
  function patchClearPulpitSprawy(){
    function override(){
      const fn = window.__clearPulpitSprawy;
      if(typeof fn !== 'function'){
        setTimeout(override, 200);
        return;
      }
      if(fn.__claudeOnlyPatched) return;
      window.__clearPulpitSprawy = function(caseObj){
        try {
          const vc = caseObj && window.__VAULT_BY_FOLDER ? window.__VAULT_BY_FOLDER[caseObj.folder] : null;
          const today = new Date(); today.setHours(0,0,0,0);

          // STRICT filter — tylko poprawne ISO daty YYYY-MM-DD i tylko przyszłe
          const przyszle = vc && Array.isArray(vc.terminy)
            ? vc.terminy
                .filter(t => /^\d{4}-\d{2}-\d{2}$/.test(t.data || ''))
                .filter(t => new Date(t.data) >= today)
                .sort((a,b) => (a.data||'').localeCompare(b.data||''))
            : [];

          // ps-term / ps-term-sub
          const kpiTerm = document.getElementById('ps-term');
          const kpiTermSub = document.getElementById('ps-term-sub');
          if(przyszle.length){
            const nast = przyszle[0];
            const dni = Math.ceil((window.__locD(nast.data) - today) / 86400000);
            if(kpiTerm) kpiTerm.textContent = dni + 'd';
            if(kpiTermSub){
              const opis = (nast.opis || nast.rodzaj || 'termin').toString().slice(0,80);
              kpiTermSub.textContent = opis + ' · ' + nast.data;
              kpiTermSub.className = 'kpi-sub ' + (dni<=3 ? 'red' : dni<=7 ? 'red' : dni<=30 ? 'amber' : 'green');
            }
          } else {
            if(kpiTerm) kpiTerm.textContent = '—';
            if(kpiTermSub){ kpiTermSub.textContent = 'brak terminów'; kpiTermSub.className = 'kpi-sub'; }
          }

          // ps-pipeline (placeholder Claude'a)
          const pipe = document.getElementById('ps-pipeline');
          if(pipe){
            pipe.innerHTML = `<div style="padding:16px;background:var(--gold-ghost,#f7f5f0);border-left:3px solid var(--gold,#aa8748);border-radius:0 var(--dn-r-xs) var(--dn-r-xs) 0;font:400 var(--dn-fs-base)/1.6 system-ui;color:var(--text-2)">
              <strong>Most do Claude.ai aktywny.</strong> Pełna analiza sprawy wypełni się automatycznie po imporcie artefaktu od Claude'a.
            </div>`;
          }

          // ps-zarz — pominięte; renderowanie obsługuje renderPsZarz IIFE
          // w DanacoHub.html (linia ~4650) z pełnym formatowaniem treści.

          // ps-terms (lista terminów w pulpicie)
          const ter = document.getElementById('ps-terms');
          if(ter){
            if(przyszle.length){
              ter.innerHTML = przyszle.slice(0,5).map(t => {
                const dni = Math.ceil((window.__locD(t.data) - today)/86400000);
                const col = dni<=3?'var(--red,#a04040)':dni<=7?'var(--red,#a04040)':dni<=30?'var(--amber,#8a6820)':'var(--text-3)';
                return `<div style="padding:8px 0;border-bottom:1px solid var(--border-subtle)"><div style="font:500 var(--dn-fs-base) system-ui">${(t.opis||t.rodzaj||'termin').toString().slice(0,80)}</div><div style="font:400 var(--dn-fs-xs) system-ui;color:${col};margin-top:2px">${t.data} · ${dni} dni</div></div>`;
              }).join('');
            } else {
              ter.innerHTML = '<div style="padding:18px;text-align:center;color:var(--text-4);font:400 var(--dn-fs-base)/1.5 system-ui">Brak terminów. Dodaj w zakładce <em>Terminarz</em>.</div>';
            }
          }

          // ps-ready / ps-ready-sub
          const kpiReady = document.getElementById('ps-ready');
          const kpiReadySub = document.getElementById('ps-ready-sub');
          if(kpiReady) kpiReady.innerHTML = '—';
          if(kpiReadySub){ kpiReadySub.textContent = 'brak zadań w sprawie'; kpiReadySub.className = 'kpi-sub'; }

          // ps-stage (etap procesowy) — z indeksu, bez sztucznego "X/7 etapów"
          const kpiStage = document.getElementById('ps-stage');
          if(kpiStage) kpiStage.textContent = (caseObj && caseObj.etap) || '—';
          const stageSub = document.getElementById('ps-stage-sub');
          if(stageSub) stageSub.textContent = '';

          // ── Ukryj kartę "Skróty kluczowych sekcji" (nie ma unikalnego id) ──
          document.querySelectorAll('#pulpit-sprawy .card .card-title').forEach(t => {
            const txt = (t.textContent || '').toLowerCase();
            if(txt.includes('skróty') || txt.includes('skroty') || txt.includes('kluczowych sekcji')){
              const card = t.closest('.card');
              if(card) card.classList.add('ps-shortcuts-hide');
            }
          });

          // ── Dodaj kartę "Notatki sprawy" obok Zarządzeń ──
          const zarzCard = document.getElementById('ps-zarz') && document.getElementById('ps-zarz').closest('.card');
          if(zarzCard && !document.getElementById('ps-notatki-card')){
            const notCard = document.createElement('div');
            notCard.className = 'card';
            notCard.id = 'ps-notatki-card';
            notCard.innerHTML = `
              <div class="card-head">
                <div class="card-title">Notatki</div>
                <button class="card-action" onclick="if(typeof switchCaseTab==='function')switchCaseTab('notatki-sprawy')">Wszystkie →</button>
              </div>
              <div class="card-body"><div id="ps-notatki-list"></div></div>
            `;
            // Wstaw kartę w grid-2 z Zarządzeniami: usuń stary grid-2 dla Pipeline+Zarządzenia,
            // utwórz nowy układ Zarządzenia + Notatki
            const oldGrid = zarzCard.parentElement;
            if(oldGrid && oldGrid.classList.contains('grid-2')){
              oldGrid.appendChild(notCard);
            }
          }
          // Wypełnij listę notatek
          const notList = document.getElementById('ps-notatki-list');
          if(notList){
            const notatki = (vc && vc.notatki_sprawy) || [];
            if(notatki.length){
              notList.innerHTML = notatki.slice().reverse().slice(0,4).map(n => {
                const tytul = n.tytul ? '<div style="font:600 var(--dn-fs-base) system-ui;color:var(--text);margin-bottom:3px">'+String(n.tytul).slice(0,60)+'</div>' : '';
                const tresc = typeof n.tresc === 'string' ? n.tresc.slice(0,120) : '';
                const data = (n.data||'').replace('T',' ').slice(0,16);
                return `<div style="padding:8px 0;border-bottom:1px solid var(--border-subtle)">${tytul}<div style="font:400 var(--dn-fs-sm)/1.5 system-ui;color:var(--text-2)">${tresc.replace(/[<>&]/g,'')}</div><div style="font:400 var(--dn-fs-xs) system-ui;color:var(--text-3);margin-top:3px">${data}</div></div>`;
              }).join('');
            } else {
              notList.innerHTML = '<div style="padding:18px;text-align:center;color:var(--text-4);font:400 var(--dn-fs-base)/1.5 system-ui">Brak notatek. Dodaj w zakładce <em>Notatki</em>.</div>';
            }
          }
        } catch(e){ console.warn('[DANACO claude-only] __clearPulpitSprawy override', e); }
      };
      window.__clearPulpitSprawy.__claudeOnlyPatched = true;
    }
    override();
  }
  patchClearPulpitSprawy();

  // ═════════════════════════════════════════════════════════════
  // 4b. Nagłówek widoku sprawy — wyczyść "Najbliższy termin" mock
  // ═════════════════════════════════════════════════════════════
  // Bootstrap mapCase ustawia:
  //   termin:'2099-12-31', termin_label:'do ustalenia', termin_dni:999
  // co renderCaseViewHeader wyświetla jako "do ustalenia · 999 dni (31.12.2099)".
  // Jeśli nie ma realnego terminu w vc.terminy[], pokażmy "—".
  function overrideRenderCaseViewHeader(){
    if(typeof window.renderCaseViewHeader !== 'function'){
      setTimeout(overrideRenderCaseViewHeader, 300);
      return;
    }
    if(window.renderCaseViewHeader.__claudeOnlyTermin) return;
    const _orig = window.renderCaseViewHeader;
    window.renderCaseViewHeader = function(){
      const r = _orig.apply(this, arguments);
      try {
        const hdr = document.getElementById('cv-hdr');
        if(!hdr) return r;
        // Znajdź realny termin (analogicznie jak w pulpit sprawy)
        let realny = null;
        try {
          const c = (typeof CURRENT_CASE !== 'undefined') ? CURRENT_CASE : null;
          const vc = c && window.__VAULT_BY_FOLDER ? window.__VAULT_BY_FOLDER[c.folder] : null;
          if(vc && Array.isArray(vc.terminy)){
            const today = new Date(); today.setHours(0,0,0,0);
            const przyszle = vc.terminy
              .filter(t => /^\d{4}-\d{2}-\d{2}$/.test(t.data||''))
              .filter(t => new Date(t.data) >= today)
              .sort((a,b) => (a.data||'').localeCompare(b.data||''));
            if(przyszle.length) realny = przyszle[0];
          }
        } catch(_){ window.__danacoUsterka && window.__danacoUsterka(_, 'hub-minimal.js:494'); }

        // Znajdź <dd> dla "Najbliższy termin" w cv-meta.
        // Hierarchia źródeł terminu:
        //   1) realny = najbliższy przyszły wpis z vc.terminy[] (jeśli istnieje)
        //   2) c.termin (z mapCase) — gdy nie ma terminy[], a operator wpisał termin ręcznie
        //   3) "—" — gdy żadne źródło nie ma realnej daty
        const c = (typeof CURRENT_CASE !== 'undefined') ? CURRENT_CASE : null;
        hdr.querySelectorAll('.cv-meta-item').forEach(item => {
          const dt = item.querySelector('dt');
          const dd = item.querySelector('dd');
          if(!dt || !dd) return;
          const label = (dt.textContent || '').toLowerCase().trim();
          if(label.includes('najbliższy termin') || label.includes('najblizszy termin') || label.includes('termin')){
            const today0 = new Date(new Date().setHours(0,0,0,0));
            if(realny){
              const dni = Math.ceil((window.__locD(realny.data) - today0)/86400000);
              const opis = (realny.opis || realny.rodzaj || 'termin').toString().slice(0,60);
              const dataPL = window.__danacoData.sformatuj(realny.data);
              dd.innerHTML = '<span class="bold">' + opis + ' · ' + dni + ' dni (' + dataPL + ')</span>';
              dd.style.color = dni<=7 ? 'var(--red,#a04040)' : dni<=30 ? 'var(--amber,#8a6820)' : 'var(--text)';
            } else if(c && c.termin && c.termin !== '2099-12-31' && /^\d{4}-\d{2}-\d{2}$/.test(c.termin)){
              const td = new Date(c.termin);
              const dni = Math.ceil((td - today0)/86400000);
              const opis = (c.termin_label || 'termin').toString().slice(0,80);
              const dataPL = td.toLocaleDateString('pl-PL');
              dd.innerHTML = '<span class="bold">' + opis + ' · ' + dni + ' dni (' + dataPL + ')</span>';
              dd.style.color = dni<0 ? 'var(--red,#a04040)' : dni<=7 ? 'var(--red,#a04040)' : dni<=30 ? 'var(--amber,#8a6820)' : 'var(--text)';
            } else if(c && c.termin_label && c.termin_label !== 'do ustalenia'){
              // Sentinel 2099 ale etykieta wypełniona — pokaż samą etykietę
              dd.innerHTML = '<span class="bold">' + (c.termin_label) + '</span>';
              dd.style.color = '';
            } else {
              dd.innerHTML = '<span class="bold" style="color:var(--text-3,#6e6e7a)">—</span>';
              dd.style.color = '';
            }
          }
        });
      } catch(e){ console.warn('[DANACO claude-only] renderCaseViewHeader', e); }
      return r;
    };
    window.renderCaseViewHeader.__claudeOnlyTermin = true;
  }
  overrideRenderCaseViewHeader();

  // ═════════════════════════════════════════════════════════════
  // 5. Toggle w Ustawieniach
  // ═════════════════════════════════════════════════════════════
  function injectToggle(){
    let tries = 0;
    function tryAdd(){
      const ust = document.getElementById('ustawienia');
      if(!ust){
        if(++tries < 40) setTimeout(tryAdd, 300);
        return;
      }
      if(ust.querySelector('.danaco-claude-only-toggle')) return;
      const card = document.createElement('div');
      card.className = 'danaco-claude-only-toggle';
      card.style.cssText = 'background:var(--card,#fff);border:1px solid var(--border,#e8e6e2);border-radius:var(--dn-r-sm);padding:18px 22px;margin:16px 0;max-width:780px';
      card.innerHTML = `
        <div style="font:600 var(--dn-fs-base)/1.4 system-ui;color:var(--text);margin-bottom:8px">Tryb interfejsu</div>
        <div style="font:400 var(--dn-fs-base)/1.6 system-ui;color:var(--text-2);margin-bottom:14px">
          <strong>Tryb CLAUDE-ONLY</strong> ogranicza aplikację do sekcji, które albo łączą się z Claude.ai (most: eksport / import / outbox),
          albo są zasilane parserem jego odpowiedzi (Mapa · Etapy · Strategia · Orzecznictwo · Pisma · Audyt · Sesje).
          Wszystkie ręczne narzędzia (CRM, Dziennik, Zadania, Kalkulator, Terminarz, Kalendarz, Notatki, Biblioteka, Skaner, Analityka itd.)
          są ukryte — nie usunięte, można je w każdej chwili przywrócić.
        </div>
        <div style="display:flex;gap:12px;align-items:center;flex-wrap:wrap">
          <button class="btn gold sm" id="danaco-claude-only-disable">Przywróć pełen tryb (wszystkie sekcje)</button>
          <span style="font:500 var(--dn-fs-sm) system-ui;color:var(--green,#4a7a60)">✓ Tryb CLAUDE-ONLY jest AKTYWNY</span>
        </div>
        <div style="margin-top:10px;font:400 var(--dn-fs-xs) system-ui;color:var(--text-4)">Przełączenie wymaga F5. Stan w localStorage <code>danaco_minimal</code>.</div>
      `;
      ust.insertBefore(card, ust.firstChild);
      document.getElementById('danaco-claude-only-disable').onclick = () => {
        try { localStorage.setItem('danaco_minimal', 'false'); } catch(_){ window.__danacoUsterka && window.__danacoUsterka(_, 'hub-minimal.js:570'); }
        if(confirm('Przywrócić pełen tryb z wszystkimi sekcjami? Strona się przeładuje.')){
          location.reload();
        }
      };
    }
    tryAdd();
  }
  injectToggle();

  // ═════════════════════════════════════════════════════════════
  // 6. Banner informacyjny
  // ═════════════════════════════════════════════════════════════
  function showBanner(){
    try { if(sessionStorage.getItem('danaco_claude_only_banner')) return; } catch(_){ window.__danacoUsterka && window.__danacoUsterka(_, 'hub-minimal.js:584'); }
    const b = document.createElement('div');
    b.style.cssText = 'position:fixed;bottom:20px;right:20px;background:var(--card,#fff);border:1px solid var(--gold,#aa8748);border-left:4px solid var(--gold-dark,#8a6a30);border-radius:var(--dn-r-sm);padding:14px 18px;box-shadow:0 8px 24px rgba(0,0,0,0.12);max-width:380px;z-index:calc(var(--dn-warstwa-powiadomienie) + 3);font:400 var(--dn-fs-base)/1.5 system-ui';
    b.innerHTML = `
      <div style="font:600 var(--dn-fs-base) system-ui;color:var(--text);margin-bottom:4px">Tryb CLAUDE-ONLY aktywny</div>
      <div style="color:var(--text-2);margin-bottom:10px">Widoczne tylko sekcje współpracujące z Claude.ai (most + zakładki zasilane parserem).</div>
      <div style="display:flex;gap:8px">
        <button class="btn ghost sm" onclick="this.closest('div[style*=fixed]').remove();try{sessionStorage.setItem('danaco_claude_only_banner','1')}catch(_){ window.__danacoUsterka && window.__danacoUsterka(_, 'hub-minimal.js:591'); }">Rozumiem</button>
        <button class="btn ghost sm" onclick="if(typeof goTab==='function')goTab('ustawienia')">Ustawienia</button>
      </div>`;
    document.body.appendChild(b);
    try { sessionStorage.setItem('danaco_claude_only_banner','1'); } catch(_){ window.__danacoUsterka && window.__danacoUsterka(_, 'hub-minimal.js:595'); }
    setTimeout(()=>{ if(b.parentNode) b.remove(); }, 18000);
  }
  if(document.readyState === 'loading'){
    document.addEventListener('DOMContentLoaded', () => setTimeout(showBanner, 1500));
  } else {
    setTimeout(showBanner, 1500);
  }

  // ═════════════════════════════════════════════════════════════
  // 6b. AKTA SPRAWY — prosta biblioteka bez filtrów kategorii
  // ═════════════════════════════════════════════════════════════
  // Kategoryzacja dokumentów jest autogenerowana z nazwy pliku
  // (np. "wezwanie" → kat='sad') i często myli. User chce zwykłą
  // listę wszystkich dokumentów sprawy — bez podziału na kategorie.
  // Force'ujemy CURRENT_FILTER='all' przy każdym renderze.
  function patchAkta(){
    function setup(){
      // Force filtr na 'all'
      try {
        if(typeof CURRENT_FILTER !== 'undefined'){
          CURRENT_FILTER = 'all';
        }
        if(typeof window.CURRENT_FILTER !== 'undefined'){
          window.CURRENT_FILTER = 'all';
        }
      } catch(_){ window.__danacoUsterka && window.__danacoUsterka(_, 'hub-minimal.js:621'); }

      // Override renderAkta — zawsze pokazuje wszystkie dokumenty
      if(typeof window.renderAkta !== 'function'){
        setTimeout(setup, 200);
        return;
      }
      if(window.renderAkta.__claudeOnlyAkta) return;
      const _orig = window.renderAkta;
      window.renderAkta = function(){
        try {
          if(typeof CURRENT_FILTER !== 'undefined') CURRENT_FILTER = 'all';
          if(typeof window.CURRENT_FILTER !== 'undefined') window.CURRENT_FILTER = 'all';
        } catch(_){ window.__danacoUsterka && window.__danacoUsterka(_, 'hub-minimal.js:634'); }
        const r = _orig.apply(this, arguments);
        // Po renderze — usuń ze stylowania kolorowe tagi które oryginalny
        // renderAkta umieszcza w innerHTML każdego .doc-item
        try {
          document.querySelectorAll('#doc-list-container .doc-item').forEach(item => {
            // Usuń tagi kategorii (są w span.tag w .doc-row1)
            item.querySelectorAll('.tag').forEach(t => t.remove());
            // Usuń pseudo-streszczenia i mock-uwagi
            item.querySelectorAll('.doc-summary, .doc-note').forEach(s => s.remove());
          });
        } catch(e){ window.__danacoUsterka && window.__danacoUsterka(e, 'hub-minimal.js:645'); }
        return r;
      };
      window.renderAkta.__claudeOnlyAkta = true;
      // Wymuś re-render natychmiast jeśli już jesteśmy w aktach
      try { _orig(); } catch(_){ window.__danacoUsterka && window.__danacoUsterka(_, 'hub-minimal.js:650'); }
    }
    setup();
  }
  patchAkta();

  // ═════════════════════════════════════════════════════════════
  // 7. VIEWER DOKUMENTÓW — wycina mock-data
  // ═════════════════════════════════════════════════════════════
  // Bug: HTML zawiera DOC_PELNE z fikcyjnymi treściami (scenariusz
  // demo II K 1329/24 Kowalski/oszustwo). openViewer wstawia te
  // mock-treści dla każdego D-XX, niezależnie od realnej zawartości
  // pliku. Skutek: klikasz "zawiadomienie o posiedzeniu sądu" a
  // widzisz protokół przesłuchania księgowej z scenariusza demo.
  //
  // Naprawa: kasujemy DOC_PELNE (zarówno globalnie, jak i sekcję
  // "Pełna treść dokumentu" + ewentualne "Uwagi obronne" / "Powiązane
  // fakty" które też pochodzą z demo). Zostawiamy tylko: tytuł, meta,
  // link do oryginalnego pliku, opcjonalnie ★ kluczowy.
  function patchDocumentViewer(){
    // 7a. Wyczyść DOC_PELNE (defensywnie — w globalnym scope)
    function clearMock(){
      try {
        // const DOC_PELNE w klasycznym <script> jest w "script-scope" -
        // dostępna w innych <script> tagach po nazwie, ale NIE przez window.
        // Próbujemy obu dróg:
        if(typeof DOC_PELNE !== 'undefined' && DOC_PELNE && typeof DOC_PELNE === 'object'){
          for(const k of Object.keys(DOC_PELNE)){
            try { delete DOC_PELNE[k]; } catch(_){ DOC_PELNE[k] = ''; }
          }
        }
      } catch(_){ window.__danacoUsterka && window.__danacoUsterka(_, 'hub-minimal.js:681'); }
      try {
        if(typeof window.DOC_PELNE !== 'undefined' && window.DOC_PELNE){
          for(const k of Object.keys(window.DOC_PELNE)){
            try { delete window.DOC_PELNE[k]; } catch(_){ window.DOC_PELNE[k] = ''; }
          }
        }
      } catch(_){ window.__danacoUsterka && window.__danacoUsterka(_, 'hub-minimal.js:688'); }
    }
    clearMock();
    // Powtórzenie po krótkim opóźnieniu — gdyby skrypt inline jeszcze
    // ładował się asynchronicznie.
    setTimeout(clearMock, 200);
    setTimeout(clearMock, 1000);

    // 7b. Override openViewer — renderuje TYLKO realne dane
    function setupViewer(){
      if(typeof window.openViewer !== 'function'){
        setTimeout(setupViewer, 200);
        return;
      }
      if(window.openViewer.__claudeOnlyClean) return;

      window.openViewer = function(id){
        try {
          const d = (typeof DOCS !== 'undefined') ? DOCS.find(x => x.id === id) : null;
          if(!d){ console.warn('[viewer] brak dokumentu', id); return; }

          // Tytuł i meta
          const titleEl = document.getElementById('viewer-title');
          const metaEl = document.getElementById('viewer-meta');
          if(titleEl) titleEl.textContent = d.nazwa || d.id;
          if(metaEl){
            const parts = [];
            if(d.data) parts.push('<span>'+esc(d.data)+'</span>');
            if(d.rozmiar_kb) parts.push('<span>'+esc(String(d.rozmiar_kb))+' KB</span>');
            if(d.cat){
              const catLabels = {wlasne:'Własne',przeciw:'Strona przeciwna',sad:'Sąd',protok:'Protokół',bieg:'Biegły'};
              parts.push('<span>'+esc(catLabels[d.cat]||d.cat)+'</span>');
            }
            if(d.kluczowy) parts.push('<span style="color:var(--gold-dark,#8a6a30);font-weight:600">★ kluczowy</span>');
            metaEl.innerHTML = parts.join(' · ');
          }

          // Body — czysta wersja, bez mocków
          const body = document.getElementById('viewer-body');
          if(body){
            const url = d.url || ('/pliki/' + encodeURIComponent(d.case_id||'') + '/' + encodeURIComponent(d.sciezka_wzgledna||d.nazwa));
            const ext = (d.ext || '').replace('.','').toUpperCase() || 'PLIK';
            const star = d.kluczowy ? '★' : '☆';
            const starCol = d.kluczowy ? 'var(--gold-dark,#8a6a30)' : 'var(--text-4,#9a9aa2)';
            const starLab = d.kluczowy ? 'Odznacz jako kluczowy' : 'Oznacz jako kluczowy';

            // PDF można pokazać w iframe (przeglądarka renderuje natywnie)
            // DOCX/inne — tylko link do otwarcia
            const ext_lower = (d.ext||'').toLowerCase();
            const showInline = (ext_lower === '.pdf');
            const isImg = ['.png','.jpg','.jpeg','.gif','.webp'].includes(ext_lower);

            let previewHtml = '';
            if(showInline){
              previewHtml = `
                <div class="viewer-section">
                  <div class="viewer-sh">Podgląd dokumentu (PDF)</div>
                  <div class="viewer-content" style="padding:0">
                    <iframe src="${esc(url)}" style="width:100%;height:70vh;border:1px solid var(--border,#e8e6e2);border-radius:var(--dn-r-xs);background:#fff" title="${esc(d.nazwa||'')}"></iframe>
                  </div>
                </div>`;
            } else if(isImg){
              previewHtml = `
                <div class="viewer-section">
                  <div class="viewer-sh">Podgląd obrazu</div>
                  <div class="viewer-content" style="text-align:center;padding:0">
                    <img src="${esc(url)}" alt="${esc(d.nazwa||'')}" style="max-width:100%;max-height:70vh;border-radius:var(--dn-r-xs);border:1px solid var(--border,#e8e6e2)">
                  </div>
                </div>`;
            } else {
              previewHtml = `
                <div class="viewer-section">
                  <div class="viewer-sh">Podgląd</div>
                  <div class="viewer-content" style="font:400 var(--dn-fs-base)/1.6 system-ui;color:var(--text-3,#6e6e7a);font-style:italic">
                    Format ${esc(ext)} nie obsługuje podglądu inline w przeglądarce. Klik „Otwórz oryginał" otworzy plik w natywnej aplikacji (Word / inny).
                  </div>
                </div>`;
            }

            body.innerHTML = `
              <div class="viewer-section">
                <div class="viewer-sh">Akcje</div>
                <div class="viewer-content" style="display:flex;align-items:center;gap:10px;flex-wrap:wrap">
                  <a href="${esc(url)}" target="_blank" rel="noopener" style="display:inline-flex;align-items:center;gap:8px;padding:10px 18px;background:var(--forest-2,#1A4D2E);color:var(--text-inv,#fff);border-radius:var(--dn-r-sm);text-decoration:none;font:600 var(--dn-fs-base) system-ui">
                    Otwórz oryginał (${esc(ext)}) w nowej karcie
                  </a>
                  <a href="${esc(url)}" download="${esc(d.nazwa||'')}" style="display:inline-flex;align-items:center;gap:8px;padding:10px 18px;background:none;border:1px solid var(--border,#e8e6e2);color:var(--text);border-radius:var(--dn-r-sm);text-decoration:none;font:500 var(--dn-fs-base) system-ui">
                    Pobierz
                  </a>
                  <button onclick="if(typeof crmToggleKluczowy==='function')crmToggleKluczowy('${jsA(id)}', event)" style="display:inline-flex;align-items:center;gap:6px;padding:10px 16px;background:none;border:1px solid var(--border,#e8e6e2);border-radius:var(--dn-r-sm);cursor:pointer;font:500 var(--dn-fs-base) system-ui;color:${starCol}" title="${esc(starLab)}">
                    <span style="font-size:var(--dn-fs-lg)">${star}</span> ${esc(starLab)}
                  </button>
                </div>
              </div>
              ${previewHtml}`;
          }

          // Pokaż viewer
          const viewer = document.getElementById('viewer');
          const bg = document.getElementById('viewer-bg');
          if(viewer) viewer.classList.add('show');
          if(bg) bg.classList.add('show');
        } catch(e){
          console.warn('[viewer] błąd', e);
        }
      };
      window.openViewer.__claudeOnlyClean = true;

      // Helper escape (lokalny — jeśli nie istnieje globalnie)
      /* Wartość idąca do ŁAŃCUCHA JAVASCRIPT wewnątrz atrybutu zdarzenia.
         Zamiana na encje tego nie zabezpiecza — patrz zrodlo/wartosci-html.js. */
      const jsA = (wartosc) => (typeof window.__danacoWLancuchuJs === 'function')
        ? window.__danacoWLancuchuJs(wartosc) : esc(wartosc);
      function esc(s){
        return String(s==null?'':s).replace(/[&<>"]/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));
      }
      // Expose dla onclick='...esc(...)'
      window.__viewerEsc = esc;
    }
    setupViewer();
  }
  patchDocumentViewer();

  // ═════════════════════════════════════════════════════════════
  // 9. PULPIT KANCELARII — KPI + alert krytyczny
  // ═════════════════════════════════════════════════════════════
  // User chce: Wszystkie sprawy / W toku / Zakończone / Dokumenty
  // Plus naprawić filtr "terminów krytycznych" który łapie wpisy
  // z opisem "brak terminu zawitego" jako rzekomo krytyczne.
  function patchPulpitDashboard(){
    function getCases(){
      try { return window.__VAULT_BY_FOLDER ? Object.values(window.__VAULT_BY_FOLDER) : []; }
      catch(_){ return []; }
    }
    function todayDate(){ const d=new Date();d.setHours(0,0,0,0);return d; }
    function daysFromToday(iso){
      // STRICT filter: tylko poprawne ISO daty YYYY-MM-DD
      if(!iso || !/^\d{4}-\d{2}-\d{2}$/.test(iso)) return null;
      const d = new Date(iso);
      if(isNaN(d.getTime())) return null;
      return Math.ceil((d - todayDate()) / 86400000);
    }

    // Blacklist opisów które nie są realnymi terminami procesowymi
    function isRealTermin(t){
      const opis = (t.opis || t.rodzaj || '').toLowerCase();
      const blacklist = [
        'brak terminu', 'brak twardego', 'oczekiwanie na zarządzeni',
        'oczekiwanie na zarzadzeni', 'nie określono', 'nie okreslono',
        'informacyjne', 'brak ustalonego', 'do ustalenia',
        'pozew wniesiony', 'pozew nadany',
        'dalsze terminy zależne', 'dalsze terminy zalezne',
      ];
      for(const b of blacklist){
        if(opis.includes(b)) return false;
      }
      return true;
    }

    function setText(id, v){ const e=document.getElementById(id); if(e) e.textContent = v; }

    function customRenderKpi(){
      const cases = getCases();
      const all = cases.length;
      // STATUS sprawy
      const wToku = cases.filter(c => {
        const s = (c.sprawa_dane && c.sprawa_dane.status_sprawy) || 'aktywna';
        return s === 'aktywna' || s === 'zawieszona';
      }).length;
      const zakonczone = cases.filter(c => {
        const s = (c.sprawa_dane && c.sprawa_dane.status_sprawy) || '';
        return s === 'zakonczona' || s === 'zakończona' || s === 'archiwum';
      }).length;
      const docs = cases.reduce((s,c) => s + (c.liczba_dokumentow || (c.dokumenty||[]).length), 0);

      setText('pul-cases', all);
      setText('pul-cases-sub', 'w bazie');
      setText('pul-terms', wToku);
      const t1 = document.getElementById('pul-terms-sub'); if(t1){ t1.textContent='aktywne'; t1.className='kpi-sub'; }
      setText('pul-todo', zakonczone);
      setText('pul-todo-sub', 'w archiwum');
      setText('pul-docs', docs);
      setText('pul-docs-sub', 'w aktach');

      // Click navigation — KPI prowadzą do listy spraw
      document.querySelectorAll('.pul-kpi[data-tab]').forEach(el => {
        el.onclick = () => window.goTab && window.goTab(el.dataset.tab);
      });
    }

    function customRenderCriticalAlert(){
      const target = document.getElementById('pulpit-critical-alert');
      if(!target) return;
      const cases = getCases();
      const krit = [];
      for(const c of cases){
        for(const t of (c.terminy || [])){
          if(!isRealTermin(t)) continue;  // Wyklucz pseudo-terminy
          const d = daysFromToday(t.data);
          if(d !== null && d >= 0 && d <= 3){
            krit.push(Object.assign({}, t, {
              case_id: c.id || c.folder,
              sygnatura: c.sygnatura,
              dni: d,
            }));
          }
        }
      }
      krit.sort((a,b) => a.dni - b.dni);
      if(!krit.length){ target.style.display = 'none'; target.innerHTML=''; return; }
      target.style.display = 'block';
      target.innerHTML = `
        <div class="pulpit-alert-crit">
          <div class="pulpit-alert-ic">⚠</div>
          <div class="pulpit-alert-body">
            <div class="pulpit-alert-head">
              <div class="pulpit-alert-title">${krit.length} ${krit.length===1?'termin krytyczny':'terminy krytyczne'} (≤3 dni)</div>
              <div class="pulpit-alert-tag">Wymaga reakcji</div>
            </div>
            <div class="pulpit-alert-list">
              ${krit.slice(0,4).map(t => `
                <div class="pulpit-alert-item" onclick="openCase&&openCase('${(t.case_id||'').replace(/'/g,'')}')">
                  <span class="pulpit-alert-dni">${t.dni===0?'DZIŚ':t.dni===1?'JUTRO':'za '+t.dni+' dni'}</span>
                  <span class="pulpit-alert-sygn">${(t.sygnatura||'—').replace(/[<>&]/g,'')}</span>
                  <span class="pulpit-alert-opis">${(t.opis||t.rodzaj||'termin').toString().slice(0,80).replace(/[<>&]/g,'')}</span>
                  <span class="pulpit-alert-data">${t.data||''}</span>
                </div>
              `).join('')}
            </div>
          </div>
        </div>
      `;
    }

    // Hook: nadpisz renderPulpitDashboard z hub-pulpit.js po jego ukończeniu
    function hook(){
      if(typeof window.renderPulpitDashboard !== 'function'){
        setTimeout(hook, 200);
        return;
      }
      if(window.renderPulpitDashboard.__claudeOnlyPatched) return;
      const _orig = window.renderPulpitDashboard;
      window.renderPulpitDashboard = async function(){
        const r = await _orig.apply(this, arguments);
        try {
          customRenderKpi();
          customRenderCriticalAlert();
        } catch(e){ console.warn('[DANACO claude-only] pulpit override', e); }
        return r;
      };
      window.renderPulpitDashboard.__claudeOnlyPatched = true;
      // Wymuś natychmiastowy re-render
      try { window.renderPulpitDashboard(); } catch(_){ window.__danacoUsterka && window.__danacoUsterka(_, 'hub-minimal.js:936'); }
    }
    hook();
  }
  patchPulpitDashboard();

  // ═════════════════════════════════════════════════════════════
  // 10. UKRYJ PUSTE BOXY — szukanie po GEOMETRII (nie po klasie)
  // ═════════════════════════════════════════════════════════════
  // User raportuje pusty box między topbarem (~h:97px) a banerem
  // "Witaj — strona startowa". Nie wiemy która klasa/id — szukamy po:
  //   - pozycji top na stronie (60-250px od góry — między topbarem a banerem)
  //   - szerokości (>500px — to pełna kolumna main, nie wąski widget)
  //   - wysokości (20-200px — typowy banner)
  //   - brak meritorycznego tekstu (<10 znaków po stripe whitespace)
  //   - brak interaktywnych dzieci (h1/h2/h3/input/button/a)
  function nukeEmptyBoxesGeometric(){
    function scan(){
      const everything = document.querySelectorAll('div, section, header, aside');
      for(const el of everything){
        if(!el || !el.parentElement) continue;
        if(el.dataset && el.dataset.nukedByMinimal) continue;
        // Pomijaj kluczowe znane elementy
        if(el.id === 'pulpit') continue;
        if(el.id === 'pulpit-banner-xl') continue;
        if(el.id === '__danaco_banner') continue;
        if(el.classList && (el.classList.contains('sidebar') || el.classList.contains('header') || el.classList.contains('main'))) continue;
        // Sprawdź geometrię
        const r = el.getBoundingClientRect();
        if(r.top < 30 || r.top > 250) continue;       // tylko górny pas
        if(r.width < 500) continue;                    // tylko szerokie
        if(r.height < 25 || r.height > 200) continue;  // typowy banner
        // Sprawdź treść
        const txt = (el.textContent || '').replace(/\s+/g, ' ').trim();
        if(txt.length > 15) continue;
        // Sprawdź interaktywne / nagłówkowe dzieci
        if(el.querySelector('input, button, select, textarea, a[href], h1, h2, h3, .kpi-value, .kpi-label')) continue;
        // Sprawdź czy ma "container" rolę (nie ukrywaj wrapperów flex/grid których child ma content)
        const directKids = el.children.length;
        if(directKids > 0){
          // Sprawdź czy któryś z dzieci ma realną treść
          let hasContentChild = false;
          for(const c of el.children){
            const ct = (c.textContent || '').trim();
            if(ct.length > 5 || c.querySelector('h1,h2,h3,p,button,a[href]')){
              hasContentChild = true; break;
            }
          }
          if(hasContentChild) continue;
        }
        // OK — to puste box. Ukryj.
        el.style.display = 'none';
        if(el.dataset) el.dataset.nukedByMinimal = '1';
      }
    }
    // Uruchom raz po DOM ready + po opóźnieniach (na async rendery)
    if(document.readyState === 'loading'){
      document.addEventListener('DOMContentLoaded', () => setTimeout(scan, 200));
    } else {
      setTimeout(scan, 200);
    }
    [600, 1200, 2500, 5000].forEach(t => setTimeout(scan, t));
    // MutationObserver na body — re-scan po każdej zmianie
    try {
      const obs = new MutationObserver(() => { setTimeout(scan, 50); });
      setTimeout(() => obs.observe(document.body, {childList:true, subtree:true}), 400);
    } catch(_){ window.__danacoUsterka && window.__danacoUsterka(_, 'hub-minimal.js:1002'); }
  }
  nukeEmptyBoxesGeometric();

  // ═════════════════════════════════════════════════════════════
  // 10c. NAPRAW TOAST STARTOWY — pokazuje liczbę z mocka (3) zamiast vault
  // ═════════════════════════════════════════════════════════════
  function fixStartupToast(){
    function update(){
      const toast = document.getElementById('toast');
      if(!toast) return;
      const realCount = window.__VAULT_BY_FOLDER ? Object.keys(window.__VAULT_BY_FOLDER).length : 0;
      if(realCount > 0 && toast.textContent.includes('DanacoHub gotowy')){
        toast.textContent = 'Danaco HUB gotowy · ' + realCount + ' spraw aktywnych';
      }
    }
    setTimeout(update, 800);
    setTimeout(update, 1500);
    setTimeout(update, 3000);
  }
  fixStartupToast();

  // ═════════════════════════════════════════════════════════════
  // 10b. UKRYJ PUSTE BOXY W PULPICIE (białą listą)
  // ═════════════════════════════════════════════════════════════
  // User zgłaszał wielokrotnie pusty box między topbarem a banerem powitalnym.
  // Iterujemy WSZYSTKIE dzieci #pulpit (rekurencyjnie poziomy 1-2) i ukrywamy
  // te które wyglądają na puste banery.
  function hideEmptyPulpitBox(){
    function isEmptyBox(el){
      if(!el || !(el instanceof Element)) return false;
      if(el.tagName === 'SCRIPT' || el.tagName === 'STYLE') return false;
      const txt = (el.textContent || '').replace(/\s+/g,'').trim();
      if(txt.length > 0) return false;
      // Pusty bez tekstu — sprawdź czy ma interakcyjne dzieci
      const hasInteractive = el.querySelector('input, button, select, textarea, a[href], img, svg, video, iframe');
      if(hasInteractive) return false;
      // Sprawdź czy ma kolor tła / border (heurystyka: pusty BOX, nie wrapper)
      const style = getComputedStyle(el);
      const hasBg = style.backgroundColor && style.backgroundColor !== 'rgba(0, 0, 0, 0)' && style.backgroundColor !== 'transparent';
      const hasBorder = style.borderTopWidth !== '0px' || style.borderBottomWidth !== '0px';
      const hasMinHeight = parseFloat(style.minHeight) > 10 || el.offsetHeight > 10;
      return (hasBg || hasBorder) && hasMinHeight;
    }
    function clean(){
      const pulpit = document.getElementById('pulpit');
      if(!pulpit) return;
      // Iteruj direct children + 1 poziom głębiej
      const candidates = [];
      for(const child of pulpit.children){
        candidates.push(child);
        for(const grand of child.children){
          candidates.push(grand);
        }
      }
      for(const el of candidates){
        if(isEmptyBox(el)){
          el.style.display = 'none';
        }
      }
    }

    // DIAGNOSTYKA — wypisz pierwsze 5 dzieci #pulpit po załadowaniu
    function debugDOM(){
      const pulpit = document.getElementById('pulpit');
      if(!pulpit){ console.warn('[empty-box-debug] #pulpit nie istnieje'); return; }
      console.debug('[empty-box-debug] === Struktura #pulpit (pierwsze 8 dzieci) ===');
      let i = 0;
      for(const child of pulpit.children){
        if(i++ >= 8) break;
        const tag = child.tagName;
        const cls = child.className || '(brak)';
        const id = child.id || '(brak)';
        const txt = (child.textContent || '').trim().slice(0,50);
        const style = getComputedStyle(child);
        const visible = style.display !== 'none' && style.visibility !== 'hidden';
        const h = child.offsetHeight;
        console.debug(`[${i}] <${tag} class="${cls}" id="${id}"> | visible:${visible} | h:${h}px | text:"${txt}"`);
      }
    }
    setTimeout(debugDOM, 2000);
    if(document.readyState === 'loading'){
      document.addEventListener('DOMContentLoaded', () => setTimeout(clean, 300));
    } else {
      setTimeout(clean, 300);
    }
    // Re-clean kilka razy — pulpit jest re-renderowany przez async vault loading
    [800, 1500, 3000, 6000].forEach(t => setTimeout(clean, t));
    // MutationObserver na #pulpit — gdy coś się zmienia, sprawdzaj
    const obs = new MutationObserver(() => clean());
    setTimeout(() => {
      const p = document.getElementById('pulpit');
      if(p) obs.observe(p, {childList:true, subtree:true});
    }, 500);
  }
  hideEmptyPulpitBox();

  // ═════════════════════════════════════════════════════════════
  // 11. API
  // ═════════════════════════════════════════════════════════════
  window.danacoMinimalDisable = function(){
    try { localStorage.setItem('danaco_minimal', 'false'); } catch(_){ window.__danacoUsterka && window.__danacoUsterka(_, 'hub-minimal.js:1103'); }
    return 'Przeładuj F5';
  };
  window.danacoMinimalEnable = function(){
    try { localStorage.setItem('danaco_minimal', 'true'); } catch(_){ window.__danacoUsterka && window.__danacoUsterka(_, 'hub-minimal.js:1107'); }
    return 'Przeładuj F5';
  };
})();
