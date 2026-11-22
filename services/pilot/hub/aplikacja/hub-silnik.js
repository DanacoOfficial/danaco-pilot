// Copyright (c) 2026 Danaco Official | Danaco Holding Group Sp. z o.o. All rights reserved.
// Use is subject to license terms: see the LICENSE file or https://www.danaco-group.pl
// https://github.com/DanacoOfficial | support@danaco-group.pl
/* ════════════════════════════════════════════════════════════════════
   DANACO HUB — Sterownik silnika danaco-core-crs (plugin runtime)
   ════════════════════════════════════════════════════════════════════
   - Modal ze szczegółami silnika (po kliknięciu w pill statusu)
   - Funkcja runEnginePipeline(case_folder, pipeline) — wywołanie
     pełnego pipeline silnika z UI (bootstrap/analiza/pismo/audyt)
   - Funkcja runEngineTool(tool, case_folder, params) — pojedyncze
     narzędzie
   - Wyświetlanie wyników w toast/modalu z pełnym raportem
   ════════════════════════════════════════════════════════════════════ */
(function(){
  'use strict';
  // Endpointy silnika stoją zawsze na tym samym pochodzeniu co dokument:
  // w chmurze serwuje je odwrotne proxy, lokalnie serwer_hub.py. Zaszyty numer
  // portu kierował instancję uruchomioną na innym porcie do produkcyjnej.
  const API = window.__API__ || location.origin;

  // ─── K6 (Dok.2 §4.1) — JEDEN KANAŁ SILNIKA: most plikowy (Tor A) ──────
  // Decyzja H-1/N-1: Tor B (engine_client in-process, /api/engine/run +
  // /api/engine/case_run) jest WYCOFANY z UI. UI zleca wyłącznie przez
  // POST /api/inbox (skrzynka → most_watcher → claude -p), wynik czyta przez
  // /api/inbox-mcp + /api/outbox-mcp + reloadVault(). Endpointy /api/engine/run
  // i /api/engine/case_run nie są już wołane przez UI; pozostają tylko
  // diagnostyczne /api/engine/status i /api/engine/tools (read-only, do modala).
  //
  // Awaryjny powrót do Tora B (np. debug lokalny): window.DANACO_ENGINE_INPROCESS = true
  // przed załadowaniem skryptu — przywraca bezpośrednie wywołania in-process.
  const ENGINE_INPROCESS = (window.DANACO_ENGINE_INPROCESS === true);

  // ─── MODAL silnika ──────────────────────────────────────────────────
  function ensureEngineModal(){
    if(document.getElementById('engine-modal')) return;
    const css = `
      .engine-modal{position:fixed;inset:0;background:rgba(15,23,42,.6);z-index:calc(var(--dn-warstwa-dymek) + 4);
        display:flex;align-items:center;justify-content:center;backdrop-filter:blur(4px)}
      .engine-modal .em-box{background:#0f172a;color:#e2e8f0;border-radius:var(--dn-r-lg);
        max-width:780px;width:96%;max-height:85vh;overflow:auto;padding:24px;
        border:1px solid #334155;box-shadow:0 24px 64px rgba(0,0,0,.5)}
      .engine-modal h2{margin:0 0 8px;font-size:var(--dn-fs-xl);font-weight:600;color:#fff}
      .engine-modal .em-sub{color:#94a3b8;font-size:var(--dn-fs-base);margin-bottom:16px}
      .engine-modal .em-grid{display:grid;grid-template-columns:1fr 1fr;gap:12px;margin-bottom:18px}
      .engine-modal .em-cell{background:#1e293b;padding:10px 12px;border-radius:var(--dn-r-sm);font-size:var(--dn-fs-base)}
      .engine-modal .em-cell b{color:#fbbf24;display:block;font-size:var(--dn-fs-xs);margin-bottom:4px;
        text-transform:uppercase;letter-spacing:.05em}
      .engine-modal .em-pipelines{display:flex;flex-wrap:wrap;gap:8px;margin:12px 0}
      .engine-modal .em-pipe{background:#1e40af;color:#fff;padding:8px 14px;border-radius:var(--dn-r-sm);
        cursor:pointer;font-size:var(--dn-fs-base);border:none;transition:background .15s}
      .engine-modal .em-pipe:hover{background:#2563eb}
      .engine-modal .em-pipe:disabled{background:#475569;cursor:not-allowed}
      .engine-modal .em-mods{font-size:var(--dn-fs-xs);color:#94a3b8;max-height:120px;overflow:auto;
        background:#020617;padding:8px;border-radius:var(--dn-r-xs);line-height:1.6}
      .engine-modal .em-tools{display:grid;grid-template-columns:1fr 1fr;gap:6px;margin-top:8px}
      .engine-modal .em-tool{background:#334155;color:#cbd5e1;padding:6px 10px;border-radius:var(--dn-r-xs);
        font-size:var(--dn-fs-sm);cursor:pointer;border:none;text-align:left;transition:background .15s}
      .engine-modal .em-tool:hover{background:#475569}
      .engine-modal .em-actions{display:flex;justify-content:space-between;align-items:center;
        margin-top:18px;padding-top:16px;border-top:1px solid #334155}
      .engine-modal .em-close{background:#dc2626;color:#fff;border:none;padding:8px 18px;
        border-radius:var(--dn-r-xs);cursor:pointer;font-weight:500}
      .engine-modal .em-close:hover{background:#b91c1c}
      .engine-modal .em-result{margin-top:14px;background:#020617;padding:12px;border-radius:var(--dn-r-xs);
        font-family:'JetBrains Mono',monospace;font-size:var(--dn-fs-sm);color:#22c55e;white-space:pre-wrap;
        max-height:300px;overflow:auto}
      .engine-modal .em-result.err{color:#ef4444}
      .engine-modal .em-spinner{display:inline-block;width:14px;height:14px;
        border:2px solid #334155;border-top-color:#3b82f6;border-radius:50%;
        animation:em-spin 0.8s linear infinite;vertical-align:middle;margin-right:6px}
      @keyframes em-spin{to{transform:rotate(360deg)}}
    `;
    const style = document.createElement('style');
    style.textContent = css;
    document.head.appendChild(style);

    const modal = document.createElement('div');
    modal.id = 'engine-modal';
    modal.className = 'engine-modal';
    modal.style.display = 'none';
    modal.innerHTML = `
      <div class="em-box">
        <h2>Silnik Danaco Core CRS</h2>
        <div class="em-sub" id="em-sub">Plugin runtime — autonomiczne agenty 0–9 + moduły specjalistyczne</div>

        <div class="em-grid" id="em-meta"></div>

        <div style="margin-bottom:10px">
          <b style="color:#fbbf24;font-size:var(--dn-fs-xs);text-transform:uppercase;letter-spacing:.05em">
            Aktywna sprawa
          </b>
          <div id="em-case" style="color:#cbd5e1;font-size:var(--dn-fs-base);margin-top:4px">— (wybierz sprawę)</div>
        </div>

        <div>
          <b style="color:#fbbf24;font-size:var(--dn-fs-xs);text-transform:uppercase;letter-spacing:.05em">
            Pipeline'y zbiorcze
          </b>
          <div class="em-pipelines" id="em-pipelines"></div>
        </div>

        <div style="margin-top:8px;padding-top:12px;border-top:1px solid #334155">
          <b style="color:#34d399;font-size:var(--dn-fs-xs);text-transform:uppercase;letter-spacing:.05em">
            DanacoMost — zlecenia dla Claude (skrzynka)
          </b>
          <div style="color:#64748b;font-size:var(--dn-fs-xs);margin:4px 0 8px">
            Zapisuje zlecenie do skrzynki. Wykonuje je Claude (klient MCP) — w czacie powiedz: „obsłuż skrzynkę HUB".
          </div>
          <div class="em-pipelines" id="em-most"></div>
          <div style="display:flex;align-items:center;gap:8px;margin-top:6px">
            <button class="em-tool" id="em-most-refresh" style="max-width:160px">↻ Odśwież wyniki</button>
            <div id="em-most-status" style="font-size:var(--dn-fs-xs);color:#94a3b8"></div>
          </div>
          <div class="em-mods" id="em-most-outbox" style="margin-top:8px;display:none"></div>
        </div>

        <div>
          <b style="color:#fbbf24;font-size:var(--dn-fs-xs);text-transform:uppercase;letter-spacing:.05em">
            Pojedyncze narzędzia
          </b>
          <div class="em-tools" id="em-tools"></div>
        </div>

        <div id="em-result-wrap" style="display:none">
          <b style="color:#fbbf24;font-size:var(--dn-fs-xs);text-transform:uppercase;letter-spacing:.05em">
            Wynik
          </b>
          <pre class="em-result" id="em-result"></pre>
        </div>

        <details style="margin-top:14px">
          <summary style="cursor:pointer;color:#94a3b8;font-size:var(--dn-fs-sm)">Moduły silnika (klik aby rozwinąć)</summary>
          <div class="em-mods" id="em-mods" style="margin-top:8px"></div>
        </details>

        <div class="em-actions">
          <div style="font-size:var(--dn-fs-xs);color:#64748b" id="em-path"></div>
          <button class="em-close" id="em-close">Zamknij</button>
        </div>
      </div>
    `;
    document.body.appendChild(modal);
    document.getElementById('em-close').onclick = () => modal.style.display = 'none';
    modal.onclick = (e) => { if(e.target === modal) modal.style.display = 'none'; };
  }

  // ─── HELPER: aktywna sprawa ─────────────────────────────────────────
  function activeCaseFolder(){
    return (window.CURRENT_CASE && window.CURRENT_CASE.folder) || '';
  }

  // ─── OPEN modal ─────────────────────────────────────────────────────
  window.openEngineModal = async function openEngineModal(){
    ensureEngineModal();
    const modal = document.getElementById('engine-modal');
    modal.style.display = 'flex';

    // Świeże dane
    let st = window.ENGINE_STATUS;
    try {
      const r = await fetch(API + '/api/engine/status', {cache:'no-store'});
      if(r.ok) st = await r.json();
    } catch(_){ window.__danacoUsterka && window.__danacoUsterka(_, 'hub-silnik.js:160'); }

    const meta = document.getElementById('em-meta');
    meta.innerHTML = `
      <div class="em-cell"><b>Status</b>
        ${st && st.available
          ? '<span style="color:#22c55e">● dostępny</span>'
          : '<span style="color:#ef4444">● niedostępny</span>'}</div>
      <div class="em-cell"><b>Wersja silnika</b>${(st && st.engine_version) || '?'}</div>
      <div class="em-cell"><b>CRS</b>${(st && st.crs_version) || '?'}</div>
      <div class="em-cell"><b>Modułów</b>${(st && st.modules_count) || 0}</div>
      <div class="em-cell"><b>Schema</b>${(st && st.schema_version) || '?'}</div>
      <div class="em-cell"><b>Źródło</b>${(st && st.source) || '?'}</div>
    `;
    const path = document.getElementById('em-path');
    if(st && st.engine_dir) path.textContent = st.engine_dir;
    const modsEl = document.getElementById('em-mods');
    if(st && st.modules) modsEl.innerHTML = st.modules.map(m => `• ${m}`).join('<br>');

    // Aktywna sprawa
    const cf = activeCaseFolder();
    const caseEl = document.getElementById('em-case');
    if(cf){
      caseEl.innerHTML = '<span style="color:#22c55e">✓</span> ' + cf;
    } else {
      caseEl.innerHTML = '<span style="color:#f97316">⚠</span> Wybierz sprawę aby uruchomić pipeline';
    }

    // Pipeline'y
    const pipes = document.getElementById('em-pipelines');
    const pipelinesList = [
      {key:'bootstrap', label:'Bootstrap', desc:'intake → compas → brief'},
      {key:'analiza',   label:'Analiza',   desc:'+ lex → ratio'},
      {key:'pismo',     label:'Pismo',     desc:'pełny + draft → audit'},
      {key:'audyt',     label:'Audyt',     desc:'Gate 0–6'},
    ];
    pipes.innerHTML = '';
    pipelinesList.forEach(p => {
      const btn = document.createElement('button');
      btn.className = 'em-pipe';
      btn.textContent = p.label;
      btn.title = p.desc;
      // K6: w trybie mostu (domyślny) pipeline idzie przez /api/inbox — wystarczy
      // wybrana sprawa; dostępność in-process silnika nie warunkuje przycisku.
      btn.disabled = ENGINE_INPROCESS ? (!cf || !st || !st.available) : !cf;
      btn.onclick = () => runEnginePipeline(cf, p.key);
      pipes.appendChild(btn);
    });

    // DanacoMost — zlecenia do skrzynki (wykonuje Claude przez MCP)
    const most = document.getElementById('em-most');
    const mostPresets = [
      // ── Kanon 11 przycisków (most-hub/presety_hub.json) ──
      {key:'analiza_pelna', label:'Pełna analiza sprawy'},
      {key:'mapa_sprawy',  label:'Mapa sprawy'},
      {key:'karta_sprawy', label:'Karta sprawy'},
      {key:'analiza',      label:'Analiza prawna'},
      {key:'dossier',      label:'Dossier'},
      {key:'pismo',        label:'Pismo (brief → akceptacja)', pk:true},
      {key:'ewidencja',    label:'Ewidencja z akt'},
      {key:'opis_pulpit',  label:'Opis na pulpit'},
      {key:'streszczenia', label:'Streszczenia dokumentów'},
      {key:'terminarz',    label:'Terminarz czynności'},
      {key:'kalendarz',    label:'Kalendarz ogólny'},
      // ── Sterujące (poza kanonem 11) ──
      {key:'akcept_brief', label:'Akceptuję brief → pismo'},
      {key:'aktualizacja', label:'Aktualizacja (delta)'},
      {key:'audyt',        label:'Audyt'},
      {key:'wokanda',      label:'Wokanda'},
    ];
    most.innerHTML = '';
    mostPresets.forEach(p => {
      const btn = document.createElement('button');
      btn.className = 'em-pipe';
      btn.style.background = '#047857';
      btn.textContent = p.label;
      btn.disabled = !cf;
      btn.onclick = () => p.key === 'akcept_brief'
        ? enqueueMostJob(cf, p.key, undefined, false)
        : enqueueMostJobZUwagami(cf, p.key, undefined, p.pk === true, p.label);
      most.appendChild(btn);
    });
    // ── CUTOVER F6: 7 ETAPÓW pipeline (Start→Renewal) jako jednostki postępu ──
    // Operator widzi 7 ETAPÓW (kanon silnika ETAPY_PIPELINE), nie 10 klastrów/komponentów.
    // Dyspozycja idzie nadal przez bridge-preset 'etap' z parametry.klaster (KANON
    // KLASTRY_OPERACYJNE — KONTRAKT MOSTU NIETKNIĘTY). Etapy złożone z ≥2 klastrów
    // (LexRatio = prawo+subsumpcja; Strategia = kontra+strategia) niosą listę klastrów —
    // każdy klaster zachowuje własny przycisk zlecenia, ale POD wspólnym etapem.
    // ŚWIADOMIE POMINIĘTE w widoku operatora: klaster DanacoGate (audyt/bramki —
    // należą do Orchestratora, nie do operatora) oraz DanacoControl (sterowanie/
    // orkiestracja — infrastruktura Orchestratora). Most/vault/POLA_SYNC bez zmian.
    const etapy = [
      {nr:1, label:'Start',     opis:'Przyjęcie i ramowanie',          klastry:[{k:'DanacoIntake',     label:'Wejście i ramowanie'}]},
      {nr:2, label:'Akta',      opis:'Analiza akt i dowodu',           klastry:[{k:'DanacoDiagnostic', label:'Diagnostyka akt'}]},
      {nr:3, label:'LexRatio',  opis:'Prawo i subsumpcja',             klastry:[{k:'DanacoLex',        label:'Prawo i orzecznictwo'},
                                                                                {k:'DanacoRatio',      label:'Subsumpcja'}]},
      {nr:4, label:'Strategia', opis:'Kontra, prognoza, ugoda',        klastry:[{k:'DanacoContra',     label:'Kontrargumentacja'},
                                                                                {k:'DanacoStrategia',  label:'Strategia i prognoza'}]},
      {nr:5, label:'Redakcja',  opis:'Redakcja i kontrola pisma',      klastry:[{k:'DanacoStudio',     label:'Redakcja pisma'}]},
      {nr:6, label:'Flex',      opis:'Egzekucja i doręczenia',         klastry:[{k:'DanacoEgzekucja',  label:'Wykonanie i egzekucja'}]},
      // Etap 7 (Renewal) — bez własnego klastra operacyjnego w kanonie mostu;
      // aktualizacja sprawy w toku biegnie przez klaster wejścia (DanacoIntake:
      // DanacoUpdate/DanacoEvent). Prezentowany jako etap, dyspozycja przez wejście.
      {nr:7, label:'Renewal',   opis:'Aktualizacja sprawy w toku',     klastry:[{k:'DanacoIntake',     label:'Aktualizacja (delta/zdarzenia)'}]},
    ];
    let etapyWrap = document.getElementById('em-most-etapy');
    if(!etapyWrap){
      etapyWrap = document.createElement('div');
      etapyWrap.id = 'em-most-etapy';
      etapyWrap.innerHTML = '<div style="color:#64748b;font-size:var(--dn-fs-xs);margin:8px 0 4px">' +
        '7 etapów pipeline — Claude uruchamia <code>orchestrator_etap</code> dla etapu ' +
        '(bramki/audyt prowadzi Orchestrator, nie operator):</div>' +
        '<div id="em-most-etapy-btns"></div>';
      most.parentElement.insertBefore(etapyWrap, most.nextSibling);
    }
    const etapyBtns = document.getElementById('em-most-etapy-btns');
    etapyBtns.innerHTML = '';
    etapy.forEach(e => {
      const row = document.createElement('div');
      row.style.cssText = 'display:flex;align-items:center;gap:8px;margin:4px 0;flex-wrap:wrap';
      const tag = document.createElement('span');
      tag.style.cssText = 'min-width:118px;color:#cbd5e1;font-size:var(--dn-fs-xs);font-weight:600';
      tag.innerHTML = '<span style="display:inline-block;width:18px;height:18px;line-height:18px;text-align:center;' +
        'border-radius:50%;background:#0f5132;color:#d1fae5;font-size:var(--dn-fs-xs);margin-right:6px">' + e.nr + '</span>' + e.label;
      tag.title = e.opis;
      row.appendChild(tag);
      const btns = document.createElement('div');
      btns.className = 'em-pipelines';
      btns.style.cssText = 'display:flex;gap:6px;flex-wrap:wrap;margin:0';
      e.klastry.forEach(c => {
        const btn = document.createElement('button');
        btn.className = 'em-pipe';
        btn.style.background = '#0f5132';
        btn.style.fontSize = '11px';
        btn.textContent = c.label;
        btn.title = 'Zlecenie etapu ' + e.label + ' (klaster: ' + c.k + ')';
        btn.disabled = !cf;
        btn.onclick = () => enqueueMostJobZUwagami(cf, 'etap', {klaster: c.k}, false, e.label + ' · ' + c.label);
        btns.appendChild(btn);
      });
      row.appendChild(btns);
      etapyBtns.appendChild(row);
    });
    // Zlecenie indywidualne (prompt ogólny) — preset 'zlecenie' (parametry.tresc)
    let wolneWrap = document.getElementById('em-most-wolne');
    if(!wolneWrap){
      wolneWrap = document.createElement('div');
      wolneWrap.id = 'em-most-wolne';
      wolneWrap.innerHTML =
        '<div style="color:#64748b;font-size:var(--dn-fs-xs);margin:10px 0 4px">' +
        'Zlecenie indywidualne — wpisz własne polecenie/uwagi; Claude wykona je ' +
        'na aktywnej sprawie narzędziami silnika (wynik: artefakt „Analiza prawna").</div>' +
        '<textarea id="em-wolne-tresc" rows="3" placeholder="Np.: Oceń ryzyko przedawnienia roszczenia odsetkowego i zaproponuj treść zarzutu…" ' +
        'style="width:100%;background:#020617;color:#e2e8f0;border:1px solid #334155;' +
        'border-radius:var(--dn-r-sm);padding:10px;font-size:var(--dn-fs-base);font-family:inherit;resize:vertical"></textarea>' +
        '<div style="display:flex;gap:8px;margin-top:6px;align-items:center">' +
        '<button class="em-pipe" id="em-wolne-wyslij" style="background:#7c3aed"><svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><line x1="22" y1="2" x2="11" y2="13"/><polygon points="22 2 15 22 11 13 2 9 22 2"/></svg>Wyślij zlecenie do Claude</button>' +
        '<span style="font-size:var(--dn-fs-xs);color:#64748b">trafia do skrzynki DanacoMost (preset „zlecenie")</span></div>';
      const etWrap = document.getElementById('em-most-etapy');
      etWrap.parentElement.insertBefore(wolneWrap, etWrap.nextSibling);
    }
    const wolneBtn = document.getElementById('em-wolne-wyslij');
    wolneBtn.disabled = !cf;
    wolneBtn.onclick = () => {
      const tresc = (document.getElementById('em-wolne-tresc').value || '').trim();
      if(!tresc){ (window.toast||alert)('Wpisz treść zlecenia.','warn'); return; }
      enqueueMostJob(activeCaseFolder(), 'zlecenie', {tresc});
      document.getElementById('em-wolne-tresc').value = '';
    };

    document.getElementById('em-most-refresh').onclick = loadMostOutbox;
    document.getElementById('em-most-status').textContent = '';
    mostPollTick();   // pokaż stan kolejki od razu po otwarciu modala

    // Pojedyncze narzędzia
    try {
      const r = await fetch(API + '/api/engine/tools', {cache:'no-store'});
      const data = r.ok ? await r.json() : {tools:[]};
      const toolsEl = document.getElementById('em-tools');
      toolsEl.innerHTML = '';
      (data.tools || []).forEach(t => {
        const btn = document.createElement('button');
        btn.className = 'em-tool';
        btn.innerHTML = `<b>${t.tool}</b><br><small style="color:#94a3b8">${t.opis || t.module}</small>`;
        btn.disabled = !cf;
        btn.onclick = () => runEngineTool(t.tool, cf);
        toolsEl.appendChild(btn);
      });
    } catch(_){ window.__danacoUsterka && window.__danacoUsterka(_, 'hub-silnik.js:348'); }
  };

  // ─── RUN PIPELINE ───────────────────────────────────────────────────
  // K6: domyślnie (ENGINE_INPROCESS=false) zlecenie idzie przez most plikowy
  // (POST /api/inbox), NIE przez in-process /api/engine/case_run. Mapowanie
  // pipeline → preset kanonu 11 (most-hub/presety_hub.json).
  const PIPELINE_NA_PRESET = {
    bootstrap: {preset:'ewidencja'},
    analiza:   {preset:'analiza'},
    pismo:     {preset:'pismo', punkt_kontrolny:true},
    audyt:     {preset:'audyt'},
  };
  async function runEnginePipeline(case_folder, pipeline){
    if(!case_folder){ (window.toast||alert)('Wybierz sprawę.','warn'); return; }
    if(!ENGINE_INPROCESS){
      // Tor A (kanon): zamiast in-process pipeline — zlecenie do skrzynki.
      const m = PIPELINE_NA_PRESET[pipeline] || {preset:'analiza'};
      enqueueMostJob(case_folder, m.preset, undefined, !!m.punkt_kontrolny);
      return;
    }
    const resWrap = document.getElementById('em-result-wrap');
    const resEl = document.getElementById('em-result');
    resWrap.style.display = 'block';
    resEl.classList.remove('err');
    resEl.innerHTML = '<span class="em-spinner"></span>Uruchamianie pipeline „' + pipeline + '"…';

    try {
      const r = await fetch(API + '/api/engine/case_run', {
        method:'POST',
        headers:{'Content-Type':'application/json'},
        body: JSON.stringify({case_folder, pipeline}),
      });
      const data = await r.json();
      let txt = `[${data.status}] pipeline: ${pipeline}\n`;
      txt += `total: ${data.total_duration_ms}ms\n\n`;
      (data.steps || []).forEach(s => {
        const icon = s.status === 'ok' ? '✓' : '✗';
        const dur  = String(s.duration_ms).padStart(5);
        txt += `${icon} ${dur}ms  ${s.tool.padEnd(14)} ${s.callable_used || ''}\n`;
        if(s.error) txt += `       ⚠ ${s.error.slice(0,200)}\n`;
        if(s.result && typeof s.result === 'object'){
          const keys = Object.keys(s.result).slice(0, 6).join(', ');
          txt += `       → ${keys}\n`;
        }
      });
      resEl.textContent = txt;
      if(data.status !== 'ok') resEl.classList.add('err');
    } catch(e){
      resEl.classList.add('err');
      resEl.textContent = 'Błąd: ' + e.message;
    }
  }
  window.runEnginePipeline = runEnginePipeline;

  // ─── RUN POJEDYNCZE NARZĘDZIE ───────────────────────────────────────
  // K6: domyślnie pojedyncze narzędzie też idzie przez most (preset 'zlecenie'
  // z treścią identyfikującą narzędzie) — NIE przez in-process /api/engine/run.
  async function runEngineTool(tool, case_folder, params){
    if(!case_folder){ (window.toast||alert)('Wybierz sprawę.','warn'); return; }
    if(!ENGINE_INPROCESS){
      const tresc = 'Uruchom narzędzie silnika „' + tool + '" na aktywnej sprawie'
        + (params && Object.keys(params).length ? (' z parametrami: ' + JSON.stringify(params)) : '') + '.';
      enqueueMostJob(case_folder, 'zlecenie', {tresc, narzedzie: tool, params: params || {}}, false);
      return;
    }
    const resWrap = document.getElementById('em-result-wrap');
    const resEl = document.getElementById('em-result');
    resWrap.style.display = 'block';
    resEl.classList.remove('err');
    resEl.innerHTML = '<span class="em-spinner"></span>Uruchamianie „' + tool + '"…';

    try {
      const r = await fetch(API + '/api/engine/run', {
        method:'POST',
        headers:{'Content-Type':'application/json'},
        body: JSON.stringify({tool, case_folder, params: params || {}}),
      });
      const data = await r.json();
      let txt = `[${data.status}] ${tool}\n`;
      txt += `callable: ${data.callable_used || '?'}\n`;
      txt += `args: ${(data.args_used || []).join(', ')}\n`;
      txt += `duration: ${data.duration_ms}ms\n\n`;
      if(data.error){
        txt += '⚠ ' + data.error + '\n';
        if(data.missing_args) txt += 'missing: ' + data.missing_args.join(', ') + '\n';
      }
      if(data.result){
        if(typeof data.result === 'object'){
          txt += JSON.stringify(data.result, null, 2).slice(0, 1500);
        } else {
          txt += String(data.result).slice(0, 1500);
        }
      }
      resEl.textContent = txt;
      if(data.status !== 'ok') resEl.classList.add('err');
    } catch(e){
      resEl.classList.add('err');
      resEl.textContent = 'Błąd: ' + e.message;
    }
  }
  window.runEngineTool = runEngineTool;

  // ─── DanacoMost — zlecenie do skrzynki + odczyt wyników ─────────────
  function _mostStatus(html){
    const el = document.getElementById('em-most-status');
    if(el) el.innerHTML = html;
    else if(typeof window.toast === 'function') window.toast(html.replace(/<[^>]*>/g,''), 'info');
  }

  async function enqueueMostJob(case_folder, preset, parametry, punkt_kontrolny){
    if(!case_folder){ (window.toast||alert)('Wybierz sprawę.','warn'); return; }
    const sygnatura = (window.CURRENT_CASE && window.CURRENT_CASE.sygnatura) || '';
    _mostStatus('Zapisywanie zlecenia „' + preset + '"…');
    try {
      const r = await fetch(API + '/api/inbox', {
        method:'POST',
        headers:{'Content-Type':'application/json'},
        body: JSON.stringify({case_folder, sygnatura, preset,
                              parametry: parametry || {},
                              punkt_kontrolny: !!punkt_kontrolny}),
      });
      const data = await r.json();
      if(r.status === 409 && typeof window.__danacoCzatPrzygotuj === 'function'){
        // Analiza w tle wyłączona decyzją Właściciela — to samo zlecenie jako
        // polecenie w oknie rozmowy; nic nie rusza bez wysłania przez Operatora.
        const opis = [];
        if(parametry && typeof parametry === 'object'){
          if(parametry.tresc) opis.push('Treść zlecenia: ' + parametry.tresc);
          if(parametry.zlecenie) opis.push('Zlecenie: ' + parametry.zlecenie);
          if(parametry.klaster) opis.push('Obszar: ' + parametry.klaster);
          if(parametry.narzedzie) opis.push('Narzędzie: ' + parametry.narzedzie);
          if(parametry.nazwa) opis.push('Dokument: ' + parametry.nazwa + (parametry.akcja ? ' (' + parametry.akcja + ')' : ''));
          if(parametry.uwagi) opis.push('Uwagi Operatora: ' + parametry.uwagi);
          if(Array.isArray(parametry.moduly) && parametry.moduly.length) opis.push('Moduły: ' + parametry.moduly.map(m => (m && (m.nazwa || m.modul)) ? (m.nazwa || m.modul) + (m.poziom ? ' — ' + m.poziom : '') : String(m)).join('; '));
        }
        const polecenie = 'Zlecenie z widoku sprawy: „' + preset + '”'
          + (sygnatura ? ' w sprawie ' + sygnatura : '') + ' (folder: ' + case_folder + ').\n'
          + (opis.length ? opis.join('\n') + '\n' : '')
          + 'Najpierw przedstaw plan pracy (etapy, akta, narzędzia, agenci, przewidywane zapisy) i poczekaj na moją akceptację.';
        window.__danacoCzatPrzygotuj(polecenie);
        _mostStatus('Analiza w tle jest wyłączona — polecenie „' + preset + '” czeka w oknie czatu Harveya. Sprawdź je i wyślij.');
        return;
      }
      if(data.ok){
        const par = parametry && parametry.klaster ? ' [' + parametry.klaster + ']' : '';
        _mostStatus('<span style="color:#34d399">✓</span> Zlecenie „' + preset + par +
          '" w skrzynce. Wykona je Claude (watcher / „obsłuż skrzynkę HUB").');
        mostStartPolling();
      } else {
        _mostStatus('<span style="color:#ef4444">✗</span> ' + (data.error || 'błąd zapisu'));
      }
    } catch(e){
      _mostStatus('<span style="color:#ef4444">✗</span> ' + e.message);
    }
  }
  window.enqueueMostJob = enqueueMostJob;

  // ─── Dialog zlecenia operatora — przed KAŻDYM zleceniem do skrzynki ─────
  // Operator widzi zakres merytoryczny zlecenia (moduły) i suwakami ustawia
  // nacisk analizy per moduł (pomiń/zwięźle/standard/maksymalny), dodaje uwagi,
  // a dla pism — także parametry języka. Wszystko wędruje w parametrach
  // zlecenia (moduly, jezyk, uwagi, instrukcja) i jest dla wykonawcy wiążące.
  const MOST_POZIOMY = ['pomiń', 'zwięźle', 'standard', 'maksymalny'];
  const MOST_MODULY_KLASTROW = {
    DanacoIntake:      ['Rozpoznanie wejścia', 'Ramowanie sprawy (Case Header)', 'Właściwość i forum', 'Terminy na wejściu', 'Wątki wpadkowe'],
    DanacoDiagnostic:  ['Rekonstrukcja stanu faktycznego', 'Mapa dowodowa i korelacje', 'Oś czasu jako dowód', 'Dekonstrukcja narracji przeciwnika', 'Ciężar dowodu i luki dowodowe'],
    DanacoLex:         ['Dobór przepisów (baza LEX)', 'Orzecznictwo i linie orzecznicze', 'Komentarze doktryny', 'Kontrola konstytucyjno-konwencyjna', 'Prowenancja cytatów'],
    DanacoRatio:       ['Subsumpcja klasyczna (kotwica 5-elementowa)', 'Warianty strategiczne A/B/C', 'Argumentacja nieoczywista (6 wymiarów)'],
    DanacoContra:      ['Macierz kontrargumentów (czerwony zespół)', 'Riposty i ocena ryzyka', 'Pogłębiona analiza stanowiska przeciwnika'],
    DanacoStrategia:   ['Synteza strategiczna (wiodąca linia)', 'Prognoza szans i BATNA', 'Koszty / WPS', 'Widełki ugodowe'],
    DanacoStudio:      ['Brief pisma (11 elementów)', 'Redakcja — wzorzec sądowy A–I', 'Styl ekspercki (linter)', 'Zarzuty zaskarżeniowe', 'Zabezpieczenie roszczenia'],
    DanacoGate:        ['Bramki audytu 0–9', 'Wierność cytatów', 'Spójność grafu sprawy', 'Werdykt i punktacja'],
    DanacoEgzekucja:   ['Tytuł wykonawczy / klauzula', 'Dobór sposobu egzekucji', 'Skarga na czynności komornika (art. 767 KPC)', 'Doręczenia i e-składanie'],
    DanacoControl:     ['Orkiestracja i delegacje', 'Rejestr stanu sprawy', 'Narzędzia dokumentowe (OCR/PDF)', 'Most HUB'],
  };
  const MOST_MODULY_PRESETOW = {
    // ── Kanon 11 (most-hub/presety_hub.json) — zakres merytoryczny per przycisk ──
    analiza_pelna: ['Orkiestracja pełnego toku (router → pętla)', 'Diagnostyka akt i stan faktyczny', 'Prawo i orzecznictwo (LEX)', 'Subsumpcja i warianty A/B/C', 'Kontrargumentacja (czerwony zespół)', 'Strategia, prognoza i koszty', 'Mapa sprawy i karta kontrolna', 'Terminy', 'Audyt bramek 0–9'],
    mapa:          ['Projekcja stanu sprawy', 'Relacje, wątki i oś czasu', 'Artefakt: mapa sprawy'],
    karta:         ['Projekcja stanu sprawy', 'Etap, ryzyka i braki dowodowe', 'Artefakt: karta kontrolna'],
    dossier:       ['Projekcja sprawy', 'Memorandum na rozprawę', 'Artefakt: dossier / memorandum'],
    ewidencja:     ['Ekstrakcja metadanych z treści akt', 'Zapis banera sprawy (pola ewidencyjne)'],
    opis_pulpit:   ['Odczyt treści akt', 'Synteza opisu sprawy', 'Zapis pełnego opisu na pulpit'],
    terminarz:     ['Rejestracja terminów czynności z akt', 'Skan węzłów czasu', 'Alerty (30/14/7/3/1 dni)'],
    kalendarz:     ['Portfel terminów wszystkich spraw', 'Render kalendarza globalnego'],
    analiza:      ['Diagnostyka akt i stan faktyczny', 'Dekonstrukcja narracji przeciwnika', 'Prawo i orzecznictwo (LEX)', 'Subsumpcja klasyczna', 'Argumentacja nieoczywista', 'Kontrargumentacja', 'Strategia i prognoza', 'Terminy', 'Artefakt analizy prawnej'],
    aktualizacja: ['Delta nowych dokumentów i faktów', 'Aktualizacja stanu faktycznego', 'Aktualizacja podstaw prawnych (LEX)', 'Aktualizacja strategii i ryzyk', 'Regeneracja artefaktów (mapa/karta/analiza/memorandum/stan)', 'Nota zmian'],
    audyt:        ['Zgodność reżimowa', 'Dopuszczalność i terminy', 'Pokrycie dowodowe', 'Prowenancja źródeł', 'Zarzuty', 'Warstwa językowa', 'Spójność grafu', 'Wierność cytatów'],
    terminy:      ['Terminy procesowe', 'Przedawnienie', 'Alerty (30/14/7/3/1 dni)'],
    pismo:        ['Terminy na wejściu pisma', 'Brief (11 elementów, punkt kontrolny)', 'Redakcja — wzorzec sądowy A–I', 'Audyt bramek'],
    akcept_brief: ['Redakcja pisma po briefie', 'Korekty operatora', 'Audyt bramek'],
    wokanda:      ['Memorandum rozprawy', 'Scenariusze przesłuchań', 'Mowa końcowa'],
    metadane:     ['Ekstrakcja metadanych z treści akt', 'Zapis banera sprawy'],
    dokument:     ['Odczyt pełnej treści (OCR gdy skan)', 'Streszczenie i klasyfikacja dowodowa', 'Analiza dokumentu i powiązania'],
    zlecenie:     [],
    lex:          ['Przepisy bazowe', 'Orzecznictwo', 'Linie orzecznicze', 'Komentarze doktryny'],
    stan_sprawy:  ['Etap i ostatnie zdarzenia', 'Terminy otwarte', 'Rekomendowane następne kroki'],
    streszczenia: ['Odczyt pełnej treści dokumentów', 'OCR skanów', 'Klasyfikacja dowodowa'],
  };
  // Konfiguracja operatora (Ustawienia → Konfiguracja prompt): nadpisania
  // katalogów modułów, stałe specyfikacje promptów, wzbogacenia językowe.
  // Trwałość: settings.json → klucz 'most_konfiguracja' (GET/POST /api/settings).
  let MOST_KONFIG = {};
  (async function wczytajMostKonfig(){
    try {
      const r = await fetch(API + '/api/settings', {cache:'no-store'});
      if(r.ok){ MOST_KONFIG = ((await r.json()) || {}).most_konfiguracja || {}; }
    } catch(_){ window.__danacoUsterka && window.__danacoUsterka(_, 'hub-silnik.js:535'); }
  })();
  const MOST_JEZYK_WZBOGACENIA_DOMYSLNE = [
    {id:'orzecznictwo_lex',   label:'dodaj orzecznictwo / poglądy judykatury (baza LEX)', domyslnie:true},
    {id:'doprecyzuj_watki',   label:'doprecyzuj wątki', domyslnie:false},
    {id:'udoskonal_redakcje', label:'udoskonal redakcję', domyslnie:false},
  ];
  function _mostWzbogacenia(){
    const w = MOST_KONFIG.jezyk_wzbogacenia;
    return (Array.isArray(w) && w.length) ? w : MOST_JEZYK_WZBOGACENIA_DOMYSLNE;
  }
  function _mostModulyDla(preset, parametry){
    if(preset === 'etap' && parametry && parametry.klaster){
      const k = parametry.klaster;
      const ovr = (MOST_KONFIG.moduly_klastrow || {})[k];
      return (Array.isArray(ovr) && ovr.length) ? ovr : (MOST_MODULY_KLASTROW[k] || []);
    }
    const ovr = (MOST_KONFIG.moduly_presetow || {})[preset];
    return (Array.isArray(ovr) && ovr.length) ? ovr : (MOST_MODULY_PRESETOW[preset] || []);
  }
  function _esc(s){ return String(s).replace(/&/g,'&amp;').replace(/</g,'&lt;'); }

  function enqueueMostJobZUwagami(case_folder, preset, parametry, punkt_kontrolny, etykieta, recznyCallback){
    if(!case_folder){ (window.toast||alert)('Wybierz sprawę.','warn'); return; }
    let dlg = document.getElementById('most-uwagi-dialog');
    if(dlg) dlg.remove();
    dlg = document.createElement('div');
    dlg.id = 'most-uwagi-dialog';
    dlg.style.cssText = 'position:fixed;inset:0;background:rgba(15,23,42,.55);z-index:calc(var(--dn-warstwa-powiadomienie) + 1);display:flex;align-items:center;justify-content:center;backdrop-filter:blur(3px)';
    const nazwa = etykieta || (parametry && parametry.klaster) || preset;
    const moduly = _mostModulyDla(preset, parametry);
    const jezykowy = (preset === 'pismo' || preset === 'akcept_brief');

    // Jasny design spójny z aplikacją (zmienne motywu HUB), duże okno, czytelne sekcje.
    const SEKCJA = 'background:var(--card,#fff);border:1px solid var(--border,#ddd6c8);border-radius:var(--dn-r-md);padding:18px 22px;margin:0 0 16px';
    const SEKCJA_H = 'font:600 var(--dn-fs-sm) system-ui;color:var(--gold-dark,#8a6a33);text-transform:uppercase;letter-spacing:.07em;margin:0 0 4px';
    const SEKCJA_SUB = 'font:400 var(--dn-fs-base)/1.5 system-ui;color:var(--text-3,#8a857a);margin:0 0 12px';
    const POZIOM_STYL = {
      0: 'background:#fdeaea;color:#a04040;border:1px solid #e3b8b8',
      1: 'background:#fdf6e3;color:#8a6820;border:1px solid #e0d0a0',
      2: 'background:#f1efe9;color:#6a655a;border:1px solid #d8d2c4',
      3: 'background:#e8f2ec;color:#1A4D2E;border:1px solid #b8d4c2',
    };
    const POZIOM_OPIS = ['pomiń ten moduł', 'zwięźle (skrótowo)', 'standard', 'maksymalny nacisk'];

    const modulyHtml = moduly.length ? `
      <div style="${SEKCJA}">
        <div style="${SEKCJA_H}">Zakres merytoryczny zlecenia</div>
        <div style="${SEKCJA_SUB}">To moduły analizy zawarte w tym zleceniu. Suwakiem ustawiasz, jak mocno Claude ma się skupić na każdym z nich — od „pomiń" po „maksymalny nacisk". Ustawienia są wiążące.</div>
        <div style="display:flex;justify-content:flex-end;gap:18px;font:500 var(--dn-fs-sm) system-ui;color:var(--text-3,#8a857a);padding:0 4px 8px;border-bottom:1px solid var(--border-subtle,#eee8da);margin-bottom:4px">
          <span>◀ pomiń</span><span>zwięźle</span><span>standard</span><span>maksymalny ▶</span>
        </div>
        <div id="most-moduly">
          ${moduly.map(m => `
            <div style="display:flex;align-items:center;gap:16px;padding:10px 4px;border-bottom:1px solid var(--border-subtle,#eee8da)">
              <div style="flex:1;font:500 var(--dn-fs-base) system-ui;color:var(--text,#33302a)">${_esc(m)}</div>
              <input type="range" min="0" max="3" value="2" data-modul="${_esc(m)}" class="most-suwak" style="width:200px;accent-color:var(--gold,#aa8748);cursor:pointer">
              <span class="most-suwak-chip" style="width:160px;text-align:center;font:600 var(--dn-fs-sm) system-ui;padding:5px 10px;border-radius:var(--dn-r-xl);${POZIOM_STYL[2]}">standard</span>
            </div>`).join('')}
        </div>
      </div>` : '';

    const jezykHtml = jezykowy ? `
      <div style="${SEKCJA}">
        <div style="${SEKCJA_H}">Warstwa językowa pisma</div>
        <div style="${SEKCJA_SUB}">Jak Claude ma zredagować treść: poziom języka prawniczego, długość oraz dodatkowe wzbogacenia.</div>
        <div style="display:flex;align-items:center;gap:16px;padding:10px 4px;border-bottom:1px solid var(--border-subtle,#eee8da)">
          <div style="flex:1;font:500 var(--dn-fs-base) system-ui;color:var(--text,#33302a)">Stopień zaawansowania języka</div>
          <input type="range" min="0" max="2" value="1" id="most-jezyk-poziom" style="width:200px;accent-color:var(--gold,#aa8748);cursor:pointer">
          <span id="most-jezyk-poziom-chip" style="width:160px;text-align:center;font:600 var(--dn-fs-sm) system-ui;padding:5px 10px;border-radius:var(--dn-r-xl);${POZIOM_STYL[2]}">profesjonalny</span>
        </div>
        <div style="display:flex;align-items:center;gap:16px;padding:10px 4px;border-bottom:1px solid var(--border-subtle,#eee8da)">
          <div style="flex:1;font:500 var(--dn-fs-base) system-ui;color:var(--text,#33302a)">Długość treści</div>
          <input type="range" min="0" max="4" value="2" id="most-jezyk-dlugosc" style="width:200px;accent-color:var(--gold,#aa8748);cursor:pointer">
          <span id="most-jezyk-dlugosc-chip" style="width:160px;text-align:center;font:600 var(--dn-fs-sm) system-ui;padding:5px 10px;border-radius:var(--dn-r-xl);${POZIOM_STYL[2]}">bez zmian</span>
        </div>
        <div style="display:flex;gap:22px;flex-wrap:wrap;padding:12px 4px 8px">
          ${_mostWzbogacenia().map(w => `<label style="display:flex;gap:8px;align-items:center;cursor:pointer;font:500 var(--dn-fs-base) system-ui;color:var(--text,#33302a)"><input type="checkbox" class="most-jezyk-wzb" data-id="${_esc(w.id)}" ${w.domyslnie?'checked':''} style="width:16px;height:16px;accent-color:var(--gold,#aa8748)"> ${_esc(w.label)}</label>`).join('')}
        </div>
        <input type="text" id="most-jezyk-instrukcja" placeholder="Krótka instrukcja jakości języka — np. ton stanowczy, pełne pinpointy cytatów, bez sformułowań osłabiających…" style="width:100%;margin-top:4px;background:var(--surface,#faf8f3);color:var(--text,#33302a);border:1px solid var(--border,#ddd6c8);border-radius:var(--dn-r-sm);padding:12px 14px;font:400 var(--dn-fs-base) system-ui">
      </div>` : '';

    dlg.innerHTML = `
      <div style="background:var(--surface,#f7f5f0);color:var(--text,#33302a);border:1px solid var(--border,#ddd6c8);border-radius:var(--dn-r-lg);max-width:900px;width:96%;max-height:92vh;overflow:auto;padding:28px 32px;box-shadow:0 24px 64px rgba(40,35,25,.25)">
        <div style="display:flex;align-items:baseline;justify-content:space-between;gap:14px;flex-wrap:wrap;margin-bottom:6px">
          <div style="font:600 var(--dn-fs-xl) 'Cormorant Garamond',Georgia,serif;color:var(--text,#2a2722)">Zlecenie dla Claude</div>
          <div style="font:600 var(--dn-fs-base) system-ui;color:var(--gold-dark,#8a6a33);background:var(--gold-ghost,#f3eee2);border:1px solid var(--gold,#aa8748);border-radius:var(--dn-r-xl);padding:5px 14px">${_esc(nazwa)}</div>
        </div>
        <div style="font:400 var(--dn-fs-base)/1.5 system-ui;color:var(--text-3,#8a857a);margin-bottom:18px">Ustaw zakres i nacisk analizy, dodaj własne uwagi — całość trafia do skrzynki DanacoMost i jest dla wykonawcy wiążąca.</div>
        ${modulyHtml}
        ${jezykHtml}
        <div style="${SEKCJA}">
          <div style="${SEKCJA_H}">Uwagi / doprecyzowanie operatora</div>
          <div style="${SEKCJA_SUB}">Opcjonalnie: na czym się skupić, co pominąć, dodatkowy kontekst.</div>
          <textarea id="most-uwagi-tresc" rows="4" placeholder="Np.: Skup się na zarzucie przedawnienia; pomiń wątek kosztów; uwzględnij pismo pozwanej z 12.05…" style="width:100%;background:var(--surface,#faf8f3);color:var(--text,#33302a);border:1px solid var(--border,#ddd6c8);border-radius:var(--dn-r-sm);padding:12px 14px;font:400 var(--dn-fs-base)/1.6 system-ui;resize:vertical"></textarea>
        </div>
        <div style="display:flex;justify-content:flex-end;gap:10px;flex-wrap:wrap">
          <button id="most-uwagi-anuluj" style="background:none;color:var(--text-2,#5a564c);border:1px solid var(--border,#ddd6c8);border-radius:var(--dn-r-sm);padding:11px 22px;cursor:pointer;font:500 var(--dn-fs-base) system-ui">Anuluj</button>
          <button id="most-uwagi-kopiuj" style="display:inline-flex;align-items:center;gap:7px;background:linear-gradient(135deg,#1a4d2e,#0c1f14);color:#fff;border:none;border-radius:var(--dn-r-sm);padding:11px 22px;cursor:pointer;font:600 var(--dn-fs-base) system-ui"><svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="9" y="2" width="6" height="4" rx="1"/><path d="M17 4h2a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h2"/></svg>Kopiuj prompt</button>
          ${recznyCallback ? '<button id="most-uwagi-recznie" style="display:inline-flex;align-items:center;gap:7px;background:none;color:var(--gold-dark,#8a6a33);border:1px solid var(--gold,#aa8748);border-radius:var(--dn-r-sm);padding:11px 22px;cursor:pointer;font:500 var(--dn-fs-base) system-ui"><svg viewBox=\'0 0 24 24\' width=\'14\' height=\'14\' fill=\'none\' stroke=\'currentColor\' stroke-width=\'2\' stroke-linecap=\'round\' stroke-linejoin=\'round\'><rect x=\'9\' y=\'2\' width=\'6\' height=\'4\' rx=\'1\'/><path d=\'M17 4h2a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h2\'/></svg>Kopiuj (pełny prompt silnika)</button>' : ''}
          <button id="most-uwagi-wyslij" style="background:var(--gold,#aa8748);color:#fff;border:none;border-radius:var(--dn-r-sm);padding:11px 26px;cursor:pointer;font:600 var(--dn-fs-base) system-ui;box-shadow:0 2px 8px rgba(170,135,72,.35)">✦ Wyślij zlecenie</button>
        </div>
      </div>`;
    document.body.appendChild(dlg);
    const zamknij = () => dlg.remove();
    dlg.onclick = (e) => { if(e.target === dlg) zamknij(); };
    // Suwaki: czytelne etykiety poziomów (chip zmienia treść i kolor).
    const CHIP_BAZA = 'width:160px;text-align:center;font:600 var(--dn-fs-sm) system-ui;padding:5px 10px;border-radius:var(--dn-r-xl);';
    const ustawChip = (chip, tekst, kolorIdx) => {
      if(!chip) return;
      chip.textContent = tekst;
      chip.style.cssText = CHIP_BAZA + POZIOM_STYL[Math.max(0, Math.min(3, kolorIdx))];
    };
    dlg.querySelectorAll('.most-suwak').forEach(r => {
      r.addEventListener('input', () => {
        const v = parseInt(r.value, 10);
        ustawChip(r.parentElement.querySelector('.most-suwak-chip'), POZIOM_OPIS[v], v);
      });
    });
    const jp = dlg.querySelector('#most-jezyk-poziom');
    if(jp) jp.addEventListener('input', () => {
      const opisy = ['język przystępny', 'profesjonalny', 'ekspercki (poziom SN)'];
      ustawChip(dlg.querySelector('#most-jezyk-poziom-chip'), opisy[parseInt(jp.value,10)], parseInt(jp.value,10)+1);
    });
    const jd = dlg.querySelector('#most-jezyk-dlugosc');
    if(jd) jd.addEventListener('input', () => {
      const opisy = ['znacznie skróć', 'skróć', 'bez zmian', 'rozwiń', 'znacznie rozwiń'];
      const map = [0, 1, 2, 3, 3];
      ustawChip(dlg.querySelector('#most-jezyk-dlugosc-chip'), opisy[parseInt(jd.value,10)], map[parseInt(jd.value,10)]);
    });
    document.getElementById('most-uwagi-anuluj').onclick = zamknij;
    if(recznyCallback){ const rb = document.getElementById('most-uwagi-recznie'); if(rb) rb.onclick = () => { zamknij(); recznyCallback(); }; }
    // Kopiuj prompt — buduje samodzielny prompt z kontekstu sprawy + wybranego zakresu + uwag.
    document.getElementById('most-uwagi-kopiuj').onclick = () => {
      const uw = (document.getElementById('most-uwagi-tresc').value || '').trim();
      const modLines = [];
      dlg.querySelectorAll('#most-moduly input[type=range]').forEach(r => {
        modLines.push('- ' + r.dataset.modul + ': ' + POZIOM_OPIS[parseInt(r.value, 10)]);
      });
      let jezLine = '';
      if(jezykowy){
        const pOpis = ['przystępny', 'profesjonalny', 'ekspercki (poziom SN)'];
        const dOpis = ['znacznie skróć', 'skróć', 'bez zmian', 'rozwiń', 'znacznie rozwiń'];
        const jp2 = document.getElementById('most-jezyk-poziom');
        const jd2 = document.getElementById('most-jezyk-dlugosc');
        jezLine = '\nWarstwa językowa: ' + pOpis[parseInt(jp2.value, 10)] + ', długość: ' + dOpis[parseInt(jd2.value, 10)];
        const ji2 = (document.getElementById('most-jezyk-instrukcja').value || '').trim();
        if(ji2) jezLine += '\nInstrukcja językowa: ' + ji2;
      }
      const vc = (window.__VAULT_BY_FOLDER && window.__VAULT_BY_FOLDER[case_folder]) || {};
      const sygn = vc.sygnatura || case_folder;
      const txt = 'Jesteś asystentem prawnym w systemie Danaco HUB.\n'
        + 'Sprawa: ' + sygn + (vc.klient ? (' | ' + vc.klient) : '') + (vc.rodzaj ? (' | ' + vc.rodzaj) : '') + (vc.etap ? (' | Etap: ' + vc.etap) : '') + '\n'
        + 'Folder akt: ' + case_folder + '\n\n'
        + 'ODCZYT AKT: hub_akta_lista(case_folder="' + case_folder + '") → dla każdego pliku PDF z listy: tools_pdf_tekst(sciezka="[pełna ścieżka z listy]") — czytaj CAŁĄ treść.\n\n'
        + 'Zadanie: ' + nazwa
        + (modLines.length ? ('\n\nZakres merytoryczny (wiążący — ustawienia operatora):\n' + modLines.join('\n')) : '')
        + jezLine
        + (uw ? ('\n\nUwagi operatora:\n' + uw) : '');
      const fin = () => (window.toast || function(){})('Prompt skopiowany — wklej w Claude Desktop', 'ok');
      if(navigator.clipboard && navigator.clipboard.writeText){
        navigator.clipboard.writeText(txt).then(fin, () => { _fallbackCopy(txt); fin(); });
      } else { _fallbackCopy(txt); fin(); }
    };
    function _fallbackCopy(t){ try { const ta = document.createElement('textarea'); ta.value = t; ta.style.position = 'fixed'; ta.style.left = '-9999px'; document.body.appendChild(ta); ta.select(); document.execCommand('copy'); document.body.removeChild(ta); } catch(_){ window.__danacoUsterka && window.__danacoUsterka(_, 'hub-silnik.js:699'); } }
    document.getElementById('most-uwagi-wyslij').onclick = () => {
      const par = Object.assign({}, parametry || {});
      const uw = (document.getElementById('most-uwagi-tresc').value || '').trim();
      if(uw) par.uwagi = uw;
      // Moduły: zapisujemy tylko odstępstwa od poziomu 'standard'.
      const mod = {};
      dlg.querySelectorAll('#most-moduly input[type=range]').forEach(r => {
        const v = parseInt(r.value, 10);
        if(v !== 2) mod[r.dataset.modul] = MOST_POZIOMY[v];
      });
      if(Object.keys(mod).length) par.moduly = mod;
      if(jezykowy){
        const jez = {
          poziom: ['przystepny','profesjonalny','ekspercki'][parseInt(document.getElementById('most-jezyk-poziom').value,10)],
          dlugosc: ['znacznie_skroc','skroc','bez_zmian','rozwin','znacznie_rozwin'][parseInt(document.getElementById('most-jezyk-dlugosc').value,10)],
        };
        dlg.querySelectorAll('.most-jezyk-wzb').forEach(cb => { jez[cb.dataset.id] = cb.checked; });
        const ji = (document.getElementById('most-jezyk-instrukcja').value || '').trim();
        if(ji) jez.instrukcja = ji;
        par.jezyk = jez;
      }
      // Stała specyfikacja operatora dla tego presetu (Ustawienia → Konfiguracja prompt).
      const spec = (MOST_KONFIG.specyfikacje || {})[preset];
      if(typeof spec === 'string' && spec.trim()) par.specyfikacja = spec.trim();
      zamknij();
      enqueueMostJob(case_folder, preset, par, punkt_kontrolny);
    };
    setTimeout(() => { try { document.getElementById('most-uwagi-tresc').focus(); } catch(_){ window.__danacoUsterka && window.__danacoUsterka(_, 'hub-silnik.js:727'); } }, 50);
  }
  window.enqueueMostJobZUwagami = enqueueMostJobZUwagami;

  // ─── Polling kolejki: licznik NOWE/PRZETWARZANE + auto-odświeżanie wyników ──
  let _mostPollTimer = null, _mostPollPrev = -1;
  async function mostPollTick(){
    try {
      const r = await fetch(API + '/api/inbox-mcp', {cache:'no-store'});
      const data = r.ok ? await r.json() : {items:[]};
      const wToku = (data.items || []).filter(it =>
        it.status === 'NOWE' || it.status === 'PRZETWARZANE');
      const n = wToku.length;
      if(n > 0){
        _mostStatus('Kolejka zleceń: <b>' + n + '</b> (' +
          wToku.map(it => (it.preset || '?') + ':' + (it.status || '?')).join(' · ') + ')');
      } else if(_mostPollPrev > 0){
        // kolejka właśnie się opróżniła — pokaż wyniki i odbij vault w UI
        _mostStatus('<span style="color:#34d399">✓</span> Wszystkie zlecenia wykonane.');
        loadMostOutbox();
        try { if(typeof window.reloadVault === 'function') window.reloadVault(); } catch(_){ window.__danacoUsterka && window.__danacoUsterka(_, 'hub-silnik.js:747'); }
      }
      _mostPollPrev = n;
      if(n === 0 && _mostPollTimer){ clearInterval(_mostPollTimer); _mostPollTimer = null; }
      return n;
    } catch(_){ return -1; }
  }
  function mostStartPolling(){
    if(_mostPollTimer) return;
    _mostPollPrev = -1;
    _mostPollTimer = setInterval(mostPollTick, 15000);
    mostPollTick();
  }
  window.mostStartPolling = mostStartPolling;

  function _mostOutboxRowMcp(it){
    const st = it.status || '?';
    const col = st === 'OK' ? '#34d399' : (st === 'BLAD' ? '#ef4444' : '#fbbf24');
    const w = it.werdykt ? (' · ' + it.werdykt) : '';
    return '<span style="color:'+col+'">●</span> ' + (it.id||'?') + ' — ' + st + w;
  }
  // C-03: wynik kanału in-process trafia do sprawy/_outbox (OB-*.json) i jest
  // serwowany przez /api/outbox-vault. UI czytał tylko /api/outbox-mcp, więc te
  // rekordy nie pojawiały się w panelu. Mapujemy OB-* {kind:engine_result,
  // status, tool} na ten sam widok co rekordy MCP {status, werdykt, id}.
  function _mostOutboxRowVault(it){
    const stRaw = String(it.status || '?');
    const stU = stRaw.toUpperCase();
    const ok  = (stU === 'OK' || stU === 'DONE');
    const err = (stU === 'BLAD' || stU === 'ERROR' || stU === 'ERR' || stU === 'FAIL');
    const col = ok ? '#34d399' : (err ? '#ef4444' : '#fbbf24');
    const tool = it.tool ? (' · ' + it.tool) : '';
    return '<span style="color:'+col+'">●</span> ' + (it.id||'?') + ' — ' + stRaw + tool;
  }
  async function loadMostOutbox(){
    const box = document.getElementById('em-most-outbox');
    const statusEl = document.getElementById('em-most-status');
    try {
      // Dwa kanały: MCP (watcher/Claude) z /api/outbox-mcp oraz silnik in-process
      // (OB-*.json) z /api/outbox-vault. Dociągamy oba równolegle i scalamy widok.
      const [rMcp, rVault] = await Promise.all([
        fetch(API + '/api/outbox-mcp', {cache:'no-store'}).catch(() => null),
        fetch(API + '/api/outbox-vault', {cache:'no-store'}).catch(() => null),
      ]);
      const dataMcp   = (rMcp   && rMcp.ok)   ? await rMcp.json()   : {items:[]};
      const dataVault = (rVault && rVault.ok) ? await rVault.json() : {items:[]};
      const mcpItems   = (dataMcp.items   || []).slice(-10).reverse();
      // /api/outbox-vault zwraca już najnowsze pierwsze (sort malejący po mtime).
      const vaultItems = (dataVault.items || []).slice(0, 10);
      if(!mcpItems.length && !vaultItems.length){
        box.style.display='none'; statusEl.textContent='Skrzynka wyników pusta.'; return;
      }
      box.style.display='block';
      const sekcje = [];
      if(mcpItems.length){
        sekcje.push('<div style="color:#94a3b8;font-size:var(--dn-fs-xs);text-transform:uppercase;letter-spacing:.05em;margin-bottom:4px">Wyniki MCP (watcher / Claude)</div>'
          + mcpItems.map(_mostOutboxRowMcp).join('<br>'));
      }
      if(vaultItems.length){
        sekcje.push('<div style="color:#94a3b8;font-size:var(--dn-fs-xs);text-transform:uppercase;letter-spacing:.05em;margin:10px 0 4px">Wyniki silnika (in-process)</div>'
          + vaultItems.map(_mostOutboxRowVault).join('<br>'));
      }
      box.innerHTML = sekcje.join('');
      statusEl.textContent = (mcpItems.length + vaultItems.length) + ' ostatnich wyników.';
    } catch(e){ statusEl.textContent = 'Błąd odczytu wyników: ' + e.message; }
  }
  window.loadMostOutbox = loadMostOutbox;

  // ─── DanacoMost — PRZEJĘCIE przycisków Claude: zlecenie zamiast kopiuj/wklej ──
  // Wszystkie przyciski „uruchom przez Claude" w aplikacji przechodzą przez
  // openProtokolExport(presetKey) albo openSzablonModal(szablonKey) — generowały
  // prompt do ręcznego wklejenia w Claude.ai. Od teraz znane klucze idą BEZPOŚREDNIO
  // do skrzynki DanacoMost (POST /api/inbox); wykonawcą jest Claude (watcher w tle
  // albo komenda „obsłuż skrzynkę HUB"). Stary tryb ręczny pozostaje dostępny:
  //   window.openProtokolExportRecznie(...) / window.openSzablonModalRecznie(...)
  // albo globalnie window.DANACO_MOST_RECZNY = true (przywraca kopiuj/wklej).
  // Mapowanie przycisk → preset KANONICZNY (most-hub/presety_hub.json). Przyciski główne
  // 11 kanonu emitują preset wprost (silnik ma dla nich PRESET_SEKWENCJE + recepta
  // prompty/01..11). Granularne etapy analizy zostają jako preset 'etap'+klaster
  // (orchestrator_etap) — to dodatkowe, drobnoziarniste sterowanie, nie część kanonu 11.
  const MOST_MAPA_PRESETOW = {
    // ── Kanon: pełna analiza całościowa → 'analiza_pelna' (orchestrator_router → petla → artefakty → audyt)
    'agent-0-orchestrator': {preset:'analiza_pelna'},
    'pelny':                {preset:'analiza_pelna'},
    'pulpit_full':          {preset:'analiza_pelna'},
    // ── Kanon: analiza prawna (artefakt analizy) → 'analiza'
    'analiza_prawna':       {preset:'analiza'},
    // ── Kanon: mapa sprawy → 'mapa' (studio_artefakt(mapa_sprawy))
    'agent-1-mapa':         {preset:'mapa_sprawy'},
    'mapa_sprawy':          {preset:'mapa_sprawy'},
    // ── Kanon: karta kontrolna → 'karta' (studio_artefakt(karta_kontrolna))
    'agent-1-karta':        {preset:'karta_sprawy'},
    'karta_kontrolna':      {preset:'karta_sprawy'},
    // ── Kanon: dossier → 'dossier' (studio_memorandum_rozprawa / artefakt(memorandum))
    'agent-0-dossier':      {preset:'dossier'},
    // ── Etapy analizy (klastry operacyjne — orchestrator_etap; sterowanie granularne, poza kanonem 11)
    'analiza_dok':          {preset:'etap', parametry:{klaster:'DanacoDiagnostic'}},
    'agent-2-dekonstrukcja':{preset:'etap', parametry:{klaster:'DanacoDiagnostic'}},
    'danaco-proc':          {preset:'etap', parametry:{klaster:'DanacoIntake'}},
    'agent-6-contra':       {preset:'etap', parametry:{klaster:'DanacoContra'}},
    'agent-3-lex':          {preset:'etap', parametry:{klaster:'DanacoLex'}},
    'materialy_lex':        {preset:'etap', parametry:{klaster:'DanacoLex'}},
    'agent-4-subsumpcja-klasyczna': {preset:'etap', parametry:{klaster:'DanacoRatio'}},
    'agent-5-subsumpcja-kreatywna': {preset:'etap', parametry:{klaster:'DanacoRatio'}},
    'danaco-strategia':     {preset:'etap', parametry:{klaster:'DanacoStrategia'}},
    'danaco-koszty':        {preset:'etap', parametry:{klaster:'DanacoStrategia'}},
    'danaco-zarzuty':       {preset:'etap', parametry:{klaster:'DanacoStudio'}},
    'danaco-render':        {preset:'etap', parametry:{klaster:'DanacoStudio'}},
    'danaco-egzekucja':     {preset:'etap', parametry:{klaster:'DanacoEgzekucja'}},
    'danaco-mowa':          {preset:'wokanda'},
    // ── Tok pisma (punkt kontrolny briefu honorowany przez silnik) ──
    'agent-7-brief':        {preset:'pismo', punkt_kontrolny:true},
    'pismo_proc':           {preset:'pismo', punkt_kontrolny:true},
    'agent-8-redaktor':     {preset:'akcept_brief'},
    'agent-9-audyt':        {preset:'audyt'},
  };
  const MOST_MAPA_SZABLONOW = {
    // Kanon presetów (most-hub/presety_hub.json) — przycisk szablonu → preset silnika.
    'mapa_sprawy':        {preset:'mapa_sprawy'},
    'karta_kontrolna':    {preset:'karta_sprawy'},
    'analiza_prawna':     {preset:'analiza'},
    'memorandum_dossier': {preset:'dossier'},
    'pismo_procesowe':    {preset:'pismo', punkt_kontrolny:true},
    'pelna_synteza':      {preset:'analiza_pelna'},
  };

  function _mostToast(msg){
    if(typeof window.toast === 'function') window.toast(msg, 'ok');
    else _mostStatus(msg);
  }

  function _mostPrzejmij(nazwaFn, mapa){
    const probuj = () => {
      const oryginal = window[nazwaFn];
      if(typeof oryginal !== 'function'){ setTimeout(probuj, 300); return; }
      if(oryginal.__mostHooked) return;
      const wrapped = function(klucz, instrukcja){
        const job = klucz ? mapa[klucz] : null;
        const cf = activeCaseFolder();
        if(job && cf && window.DANACO_MOST_RECZNY !== true){
          // Wbudowana instrukcja przycisku → parametry.instrukcja; uwagi
          // operatora dopisuje dialog (parametry.uwagi). Oba wiążące.
          const parametry = Object.assign({}, job.parametry || {});
          if(typeof instrukcja === 'string' && instrukcja.trim()){
            parametry.instrukcja = instrukcja.trim();
          }
          const etykieta = klucz + ((parametry && parametry.klaster) ? ' [' + parametry.klaster + ']' : '');
          const _reczny = () => oryginal.apply(this, arguments);
          enqueueMostJobZUwagami(cf, job.preset, parametry, job.punkt_kontrolny, etykieta, _reczny);
          return;
        }
        return oryginal.apply(this, arguments); // brak mapowania/sprawy → stary eksport promptu
      };
      wrapped.__mostHooked = true;
      window[nazwaFn] = wrapped;
      window[nazwaFn + 'Recznie'] = oryginal;
      console.debug('[danaco-most] przejęto ' + nazwaFn + ' → zlecenia bezpośrednie (tryb ręczny: ' + nazwaFn + 'Recznie)');
    };
    probuj();
  }
  _mostPrzejmij('openProtokolExport', MOST_MAPA_PRESETOW);
  _mostPrzejmij('openSzablonModal', MOST_MAPA_SZABLONOW);

  // „Metadane z akt (Claude)" — bez argumentu, więc osobne przejęcie: zlecenie
  // preset 'metadane' (Claude czyta akta narzędziami tools_* i wypełnia baner
  // przez hub_metadane_zapisz). Tryb ręczny: openMetadaneClaudeRecznie().
  (function przejmijMetadane(){
    const oryginal = window.openMetadaneClaude;
    if(typeof oryginal !== 'function'){ setTimeout(przejmijMetadane, 300); return; }
    if(oryginal.__mostHooked) return;
    const wrapped = function(){
      const cf = activeCaseFolder();
      if(cf && window.DANACO_MOST_RECZNY !== true){
        // Kanon: przycisk „Metadane/Ewidencja z akt" → preset 'ewidencja' (most-hub
        // presety_hub.json #7): tools_pdf_analiza → tekst → OCR → hub_metadane_zapisz.
        const _recznyMeta = () => oryginal.apply(this, arguments);
        enqueueMostJobZUwagami(cf, 'ewidencja', undefined, false, 'Ewidencja z akt', _recznyMeta);
        return;
      }
      return oryginal.apply(this, arguments);
    };
    wrapped.__mostHooked = true;
    window.openMetadaneClaude = wrapped;
    window.openMetadaneClaudeRecznie = oryginal;
    console.debug('[danaco-most] przejęto openMetadaneClaude → zlecenie preset metadane');
  })();

  // ─── USTAWIENIA → Konfiguracja zleceń DanacoMost (edytor operatora) ──
  // Edycja katalogów modułów (per preset i per klaster), stałych specyfikacji
  // promptów oraz wzbogaceń językowych pism. Zapis trwały: settings.json
  // (klucz most_konfiguracja). Pusta lista/pole = wartości domyślne z kodu.
  const MOST_PRESET_ETYKIETY = {
    // ── Kanon 11 (most-hub/presety_hub.json) ──
    analiza_pelna:'Pełna analiza sprawy', mapa:'Mapa sprawy', karta:'Karta kontrolna',
    analiza:'Analiza prawna', dossier:'Dossier', pismo:'Pismo',
    ewidencja:'Ewidencja z akt', opis_pulpit:'Opis na pulpit',
    streszczenia:'Streszczenia dokumentów', terminarz:'Terminarz czynności', kalendarz:'Kalendarz ogólny',
    // ── Sterujące / rozszerzone HUB ──
    aktualizacja:'Aktualizacja (delta)', audyt:'Audyt', terminy:'Terminy (sterujący)',
    akcept_brief:'Akceptacja briefu', wokanda:'Wokanda', metadane:'Metadane (sterujący)',
    dokument:'Dokument (akcje per plik)', lex:'LEX (wykaz/ocena)', stan_sprawy:'Stan sprawy (krótki)',
    zlecenie:'Zlecenie indywidualne',
  };
  function _konfListaHtml(idPrefix, klucz, domyslne, nadpisania){
    const wartosci = (Array.isArray(nadpisania[klucz]) && nadpisania[klucz].length)
      ? nadpisania[klucz] : (domyslne || []);
    const wiersz = (v) => `
      <div class="mk-wiersz" style="display:flex;gap:8px;align-items:center;margin:4px 0">
        <input type="text" value="${_esc(v)}" style="flex:1;background:var(--surface,#faf8f3);color:var(--text,#33302a);border:1px solid var(--border,#ddd6c8);border-radius:var(--dn-r-xs);padding:8px 10px;font:400 var(--dn-fs-base) system-ui">
        <button onclick="this.parentElement.remove()" title="Usuń moduł" style="background:none;border:1px solid var(--border,#ddd6c8);border-radius:var(--dn-r-xs);padding:6px 10px;cursor:pointer;color:#a04040;font:600 var(--dn-fs-base) system-ui">✕</button>
      </div>`;
    return `
      <div id="${idPrefix}-${_esc(klucz)}" data-klucz="${_esc(klucz)}" class="mk-lista">
        ${wartosci.map(wiersz).join('')}
        <button class="mk-dodaj-modul" style="margin-top:6px;background:none;border:1px dashed var(--gold,#aa8748);color:var(--gold-dark,#8a6a33);border-radius:var(--dn-r-xs);padding:7px 14px;cursor:pointer;font:500 var(--dn-fs-sm) system-ui">+ dodaj moduł</button>
      </div>`;
  }
  function renderMostKonfigurator(){
    const host = document.getElementById('crs-config-host');
    if(!host){ setTimeout(renderMostKonfigurator, 800); return; }
    if(document.getElementById('most-konfigurator')) return;
    const k = MOST_KONFIG || {};
    const panel = document.createElement('div');
    panel.id = 'most-konfigurator';
    panel.style.cssText = 'background:var(--card,#fff);border:1px solid var(--border,#ddd6c8);border-radius:var(--dn-r-md);padding:20px 24px;margin:18px 0';
    const det = (tytul, inner) => `<details style="margin:8px 0;border:1px solid var(--border-subtle,#eee8da);border-radius:var(--dn-r-sm);padding:10px 14px"><summary style="cursor:pointer;font:600 var(--dn-fs-base) system-ui;color:var(--text,#33302a)">${tytul}</summary><div style="margin-top:8px">${inner}</div></details>`;
    panel.innerHTML = `
      <div style="font:600 var(--dn-fs-lg) 'Cormorant Garamond',Georgia,serif;color:var(--text,#2a2722);margin-bottom:4px">Konfiguracja zleceń DanacoMost (dialog operatora)</div>
      <div class="tekst-ciagly" style="font:400 var(--dn-fs-base)/1.5 system-ui;color:var(--text-3,#8a857a);margin-bottom:14px">Edytuj zakresy merytoryczne (moduły) widoczne w oknie zlecenia — dodawaj, zmieniaj i usuwaj pozycje per preset i per etap. Dodatkowo: stałe specyfikacje dołączane do każdego zlecenia danego typu oraz wzbogacenia językowe pism. Zapis trwały do <code>settings.json</code>; pusta lista = domyślne z aplikacji.</div>
      <div style="font:600 var(--dn-fs-sm) system-ui;color:var(--gold-dark,#8a6a33);text-transform:uppercase;letter-spacing:.06em;margin:12px 0 4px">Presety zleceń — moduły i stała specyfikacja</div>
      ${Object.keys(MOST_MODULY_PRESETOW).map(p => det(MOST_PRESET_ETYKIETY[p] || p,
        _konfListaHtml('mk-preset', p, MOST_MODULY_PRESETOW[p], k.moduly_presetow || {}) +
        `<div class="tekst-ciagly" style="font:600 var(--dn-fs-xs) system-ui;color:var(--text-3,#8a857a);margin:10px 0 4px;text-transform:uppercase">Stała specyfikacja promptu (dołączana do każdego zlecenia „${_esc(p)}")</div>
         <textarea class="mk-spec" data-preset="${_esc(p)}" rows="2" placeholder="Np.: Zawsze podawaj pinpointy k.NN; cytuj wyłącznie z bazy LEX…" style="width:100%;background:var(--surface,#faf8f3);color:var(--text,#33302a);border:1px solid var(--border,#ddd6c8);border-radius:var(--dn-r-xs);padding:8px 10px;font:400 var(--dn-fs-base) system-ui;resize:vertical">${_esc((k.specyfikacje||{})[p]||'')}</textarea>`
      )).join('')}
      <div style="font:600 var(--dn-fs-sm) system-ui;color:var(--gold-dark,#8a6a33);text-transform:uppercase;letter-spacing:.06em;margin:16px 0 4px">Etapy pipeline (klastry) — moduły</div>
      ${Object.keys(MOST_MODULY_KLASTROW).map(kl => det(kl,
        _konfListaHtml('mk-klaster', kl, MOST_MODULY_KLASTROW[kl], k.moduly_klastrow || {})
      )).join('')}
      <div style="font:600 var(--dn-fs-sm) system-ui;color:var(--gold-dark,#8a6a33);text-transform:uppercase;letter-spacing:.06em;margin:16px 0 4px">Wzbogacenia językowe pism (checkboxy w oknie zlecenia)</div>
      <div id="mk-wzbogacenia">
        ${_mostWzbogacenia().map(w => `
          <div class="mk-wzb" style="display:flex;gap:8px;align-items:center;margin:4px 0">
            <input type="text" class="mk-wzb-label" aria-label="Nazwa wzbogacenia zlecenia" value="${_esc(w.label)}" style="flex:1;background:var(--surface,#faf8f3);color:var(--text,#33302a);border:1px solid var(--border,#ddd6c8);border-radius:var(--dn-r-xs);padding:8px 10px;font:400 var(--dn-fs-base) system-ui">
            <label style="display:flex;gap:5px;align-items:center;font:400 var(--dn-fs-sm) system-ui;color:var(--text-3)"><input type="checkbox" class="mk-wzb-dom" ${w.domyslnie?'checked':''}> domyślnie ✓</label>
            <button onclick="this.parentElement.remove()" style="background:none;border:1px solid var(--border,#ddd6c8);border-radius:var(--dn-r-xs);padding:6px 10px;cursor:pointer;color:#a04040;font:600 var(--dn-fs-base) system-ui">✕</button>
          </div>`).join('')}
      </div>
      <button id="mk-wzb-dodaj" style="margin-top:6px;background:none;border:1px dashed var(--gold,#aa8748);color:var(--gold-dark,#8a6a33);border-radius:var(--dn-r-xs);padding:7px 14px;cursor:pointer;font:500 var(--dn-fs-sm) system-ui">+ dodaj wzbogacenie</button>
      <div style="display:flex;justify-content:flex-end;gap:10px;margin-top:18px;padding-top:14px;border-top:1px solid var(--border-subtle,#eee8da)">
        <button id="mk-reset" style="background:none;color:var(--red,#A93731);border:1px solid var(--dn-blad-br,#e3b8b8);border-radius:var(--dn-r-sm);padding:10px 18px;cursor:pointer;font:500 var(--dn-fs-base) system-ui">↩ Przywróć domyślne</button>
        <button id="mk-zapisz" style="display:inline-flex;align-items:center;gap:7px;background:var(--gold,#aa8748);color:var(--dn-tekst-na-akcencie,#12161F);border:none;border-radius:var(--dn-r-sm);padding:10px 24px;cursor:pointer;font:600 var(--dn-fs-base) system-ui"><svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M19 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11l5 5v11a2 2 0 0 1-2 2z"/><polyline points="17 21 17 13 7 13 7 21"/><polyline points="7 3 7 8 15 8"/></svg>Zapisz konfigurację</button>
      </div>
      <div id="mk-status" style="font:400 var(--dn-fs-sm) system-ui;color:var(--text-3);margin-top:8px;text-align:right"></div>
    `;
    host.parentElement.appendChild(panel);

    // Delegowany handler „+ dodaj moduł" (wiersz z inputem + ✕).
    panel.addEventListener('click', (e) => {
      const btn = e.target.closest && e.target.closest('.mk-dodaj-modul');
      if(!btn) return;
      const w = document.createElement('div');
      w.className = 'mk-wiersz';
      w.style.cssText = 'display:flex;gap:8px;align-items:center;margin:4px 0';
      w.innerHTML = `
        <input type="text" placeholder="Nazwa nowego modułu / zakresu analizy…" style="flex:1;background:var(--surface,#faf8f3);color:var(--text,#33302a);border:1px solid var(--border,#ddd6c8);border-radius:var(--dn-r-xs);padding:8px 10px;font:400 var(--dn-fs-base) system-ui">
        <button onclick="this.parentElement.remove()" title="Usuń moduł" style="background:none;border:1px solid var(--border,#ddd6c8);border-radius:var(--dn-r-xs);padding:6px 10px;cursor:pointer;color:#a04040;font:600 var(--dn-fs-base) system-ui">✕</button>`;
      btn.parentElement.insertBefore(w, btn);
      w.querySelector('input').focus();
    });

    document.getElementById('mk-wzb-dodaj').onclick = () => {
      const w = document.createElement('div');
      w.className = 'mk-wzb';
      w.style.cssText = 'display:flex;gap:8px;align-items:center;margin:4px 0';
      w.innerHTML = `
        <input type="text" class="mk-wzb-label" placeholder="Treść dyrektywy językowej…" style="flex:1;background:var(--surface,#faf8f3);color:var(--text,#33302a);border:1px solid var(--border,#ddd6c8);border-radius:var(--dn-r-xs);padding:8px 10px;font:400 var(--dn-fs-base) system-ui">
        <label style="display:flex;gap:5px;align-items:center;font:400 var(--dn-fs-sm) system-ui;color:var(--text-3)"><input type="checkbox" class="mk-wzb-dom"> domyślnie ✓</label>
        <button onclick="this.parentElement.remove()" style="background:none;border:1px solid var(--border,#ddd6c8);border-radius:var(--dn-r-xs);padding:6px 10px;cursor:pointer;color:#a04040;font:600 var(--dn-fs-base) system-ui">✕</button>`;
      document.getElementById('mk-wzbogacenia').appendChild(w);
    };

    const zbierz = () => {
      const out = {moduly_presetow:{}, moduly_klastrow:{}, specyfikacje:{}, jezyk_wzbogacenia:[]};
      panel.querySelectorAll('.mk-lista').forEach(l => {
        const klucz = l.dataset.klucz;
        const vals = Array.from(l.querySelectorAll('input[type=text]'))
          .map(i => i.value.trim()).filter(Boolean);
        const cel = l.id.startsWith('mk-preset') ? 'moduly_presetow' : 'moduly_klastrow';
        const dom = l.id.startsWith('mk-preset') ? MOST_MODULY_PRESETOW[klucz] : MOST_MODULY_KLASTROW[klucz];
        // zapisuj tylko realne odstępstwa od domyślnych
        out[cel][klucz] = JSON.stringify(vals) === JSON.stringify(dom || []) ? null : vals;
      });
      panel.querySelectorAll('.mk-spec').forEach(t => {
        out.specyfikacje[t.dataset.preset] = t.value.trim() || null;
      });
      panel.querySelectorAll('.mk-wzb').forEach((w, i) => {
        const label = w.querySelector('.mk-wzb-label').value.trim();
        if(!label) return;
        const id = label.toLowerCase().replace(/[^a-z0-9ąćęłńóśźż]+/g,'_').replace(/^_+|_+$/g,'').slice(0,40) || ('wzb_' + i);
        out.jezyk_wzbogacenia.push({id: id, label: label, domyslnie: w.querySelector('.mk-wzb-dom').checked});
      });
      return out;
    };
    const zapisz = async (konf, info) => {
      const st = document.getElementById('mk-status');
      st.textContent = 'Zapisywanie…';
      try {
        const r = await fetch(API + '/api/settings', {method:'POST',
          headers:{'Content-Type':'application/json'},
          body: JSON.stringify({most_konfiguracja: konf})});
        if(!r.ok) throw new Error('HTTP ' + r.status);
        MOST_KONFIG = konf || {};
        st.innerHTML = '<span style="color:#1A4D2E">✓ ' + info + '</span>';
      } catch(e){ st.innerHTML = '<span style="color:#a04040">✗ Błąd zapisu: ' + _esc(e.message) + '</span>'; }
    };
    document.getElementById('mk-zapisz').onclick = () => zapisz(zbierz(), 'Konfiguracja zapisana (settings.json) — obowiązuje od następnego zlecenia.');
    document.getElementById('mk-reset').onclick = () => {
      if(!confirm('Przywrócić domyślne katalogi modułów, specyfikacje i wzbogacenia?')) return;
      zapisz({moduly_presetow:null, moduly_klastrow:null, specyfikacje:null, jezyk_wzbogacenia:null},
        'Przywrócono domyślne — odśwież stronę, aby przeładować edytor.').then(() => { MOST_KONFIG = {}; });
    };
  }
  setTimeout(renderMostKonfigurator, 1200);

  // ─── PUBLIC API (do innych modułów) ─────────────────────────────────
  window.danacoEngine = {
    openModal: () => window.openEngineModal(),
    runPipeline: runEnginePipeline,
    runTool: runEngineTool,
    isAvailable: () => !!(window.ENGINE_STATUS && window.ENGINE_STATUS.available),
  };
})();

/* ═════════════════════════════════════════════════════════════
   Globalny wskaźnik „Claude pracuje" — pokazuje zlecenia MOST w toku
   NIEZALEŻNIE od otwartego panelu, żeby przy ciężkiej analizie nie było
   wrażenia „nic się nie dzieje". Samowystarczalny: własny element +
   poller /api/inbox-mcp, zero wpływu na istniejące renderery.
   ═════════════════════════════════════════════════════════════ */
(function(){
  if(window.__danacoMostBadge) return;
  window.__danacoMostBadge = true;
  const API = (typeof window.__DANACO_API_BASE__ === 'string') ? window.__DANACO_API_BASE__ : '';
  let el = null;
  function ensure(){
    if(el && document.body.contains(el)) return el;
    el = document.createElement('div');
    el.id = 'danaco-most-progress';
    el.style.cssText = 'position:fixed;left:50%;bottom:18px;transform:translateX(-50%);z-index:calc(var(--dn-warstwa-powiadomienie) + 2);display:none;align-items:center;gap:9px;padding:10px 17px;border-radius:var(--dn-r-xl);background:var(--forest-2,#1A4D2E);color:var(--text-inv,#fff);font:600 var(--dn-fs-base) system-ui;box-shadow:0 6px 20px rgba(0,0,0,.24);cursor:pointer;max-width:92vw';
    el.title = 'Zobacz zlecenia Claude';
    el.addEventListener('click', function(){ try{ if(typeof window.openZleceniaModal==='function') window.openZleceniaModal(); }catch(_){ window.__danacoUsterka && window.__danacoUsterka(_, 'hub-silnik.js:1098'); } });
    document.body.appendChild(el);
    return el;
  }
  async function tick(){
    try{
      const r = await fetch(API + '/api/inbox-mcp', {cache:'no-store'});
      if(!r.ok) return;
      const d = await r.json();
      const wToku = (d.items||[]).filter(it => { const s=String(it.status||'').toUpperCase(); return s==='NOWE'||s==='PRZETWARZANE'; });
      const n = wToku.length;
      const e = ensure();
      if(n>0){
        const presety = Array.from(new Set(wToku.map(it=>it.preset||'?'))).slice(0,3).join(', ');
        const slowo = n===1?'zlecenie':(n<5?'zlecenia':'zleceń');
        e.innerHTML = '<span style="display:inline-block;width:14px;height:14px;border:2px solid rgba(255,255,255,.35);border-top-color:#fff;border-radius:50%;animation:danacoSpin .8s linear infinite"></span>'
          + ' Claude pracuje — <b>'+n+'</b> '+slowo+' w toku <span style="opacity:.72;font-weight:400">('+presety+')</span>';
        e.style.display = 'flex';
      } else if(e){
        e.style.display = 'none';
      }
    }catch(_){ window.__danacoUsterka && window.__danacoUsterka(_, 'hub-silnik.js:1119'); }
  }
  try{
    const st = document.createElement('style');
    st.textContent = '@keyframes danacoSpin{to{transform:rotate(360deg)}}';
    document.head.appendChild(st);
  }catch(_){ window.__danacoUsterka && window.__danacoUsterka(_, 'hub-silnik.js:1125'); }
  setInterval(tick, 12000);
  setTimeout(tick, 1800);
})();
