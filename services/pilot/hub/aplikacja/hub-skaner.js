// Copyright (c) 2026 Danaco Official | Danaco Holding Group Sp. z o.o. All rights reserved.
// Use is subject to license terms: see the LICENSE file or https://www.danaco-group.pl
// https://github.com/DanacoOfficial | support@danaco-group.pl
/* ═════════════════════════════════════════════════════════════
   DANACO HUB — Moduł Skaner OCR (UI)
   ─────────────────────────────────────────────────────────────
   - Drag & drop upload PDF/JPG/PNG
   - Repozytorium uploadów (lista + szczegóły)
   - OCR (pdfplumber dla text-PDF, Tesseract dla obrazów, manualny fallback)
   - Manipulacja PDF (obrót, usuwanie stron, łączenie — wymaga pypdf)
   - Edycja tekstu OCR + metadanych dokumentu
   - Przypisanie do istniejącej sprawy / utworzenie nowej sprawy
   - Eksport: DOCX, Markdown
   - Generowanie promptu do Claude.ai (do clipboard)
   - Dodanie notatki / terminu / wpisu w dzienniku z poziomu skanera
   ═════════════════════════════════════════════════════════════ */
(function(){
  'use strict';

  const API = window.__DANACO_API_BASE__ || location.origin;

  // ─── Helpery ───────────────────────────────────────────────
  /* Wartość idąca do ŁAŃCUCHA JAVASCRIPT wewnątrz atrybutu zdarzenia.
     Zamiana na encje tego nie zabezpiecza: przeglądarka rozkodowuje
     encje, zanim JavaScript zobaczy łańcuch, więc apostrof w danych
     zamyka literał. Patrz zrodlo/wartosci-html.js. */
  const jsA = (wartosc) => (typeof window.__danacoWLancuchuJs === 'function')
    ? window.__danacoWLancuchuJs(wartosc) : esc(wartosc);
  function esc(s){ return String(s==null?'':s).replace(/[&<>"]/g, c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c])); }
  function todayISO(){ return new Date().toISOString().slice(0,10); }
  function nowISO(){ return new Date().toISOString(); }
  function toast(msg, kind){ if(typeof window.toast === 'function') window.toast(msg, kind||'ok'); else console.debug('[SKANER]', kind||'info', msg); }
  function fmtKB(kb){ const n=Number(kb)||0; return n<1024?n.toFixed(1)+' KB':(n/1024).toFixed(2)+' MB'; }
  function fmtDate(iso){ if(!iso) return '—'; return iso.replace('T',' ').slice(0,16); }

  // ─── Ustawienia użytkownika (persist w localStorage) ──────────
  const SETTINGS_KEY = 'danaco_skaner_settings_v1';
  const DEFAULT_SETTINGS = {
    ocr_lang: 'pol+eng',           // domyślny język OCR (Tesseract codes)
    auto_ocr_on_upload: false,     // czy auto-uruchamiać OCR po uploadzie
    last_scan_params: null,        // ostatnio użyte parametry skanowania
    pdf_searchable: true,          // czy generować searchable PDF (z warstwą tekstową OCR)
  };
  function loadSettings(){
    try {
      const s = Object.assign({}, DEFAULT_SETTINGS, JSON.parse(localStorage.getItem(SETTINGS_KEY) || '{}'));
      // Defaultowe profile skanowania (jeśli brak własnych)
      if(!s.scan_profiles || !Array.isArray(s.scan_profiles)){
        s.scan_profiles = [
          {id:'p_doreczenie', nazwa:'Doręczenie sądu', params:{dpi:300, color:'color', source:'feeder', pages:0}},
          {id:'p_skan_bw',    nazwa:'Skan BW dokumentu', params:{dpi:300, color:'bw', source:'flatbed', pages:1}},
          {id:'p_akta_kolor', nazwa:'Akta sprawy (kolor)', params:{dpi:300, color:'color', source:'feeder', pages:0}},
          {id:'p_hires',      nazwa:'Wysoka jakość 600 DPI', params:{dpi:600, color:'color', source:'flatbed', pages:1}},
          {id:'p_duplex',     nazwa:'Duplex ADF (dwustronnie)', params:{dpi:300, color:'color', source:'duplex', pages:0}},
        ];
      }
      return s;
    } catch(e){ return Object.assign({}, DEFAULT_SETTINGS); }
  }
  function saveSettings(s){
    try { localStorage.setItem(SETTINGS_KEY, JSON.stringify(s)); }
    catch(e){ window.__danacoUsterka && window.__danacoUsterka(e, 'hub-skaner.js:53'); }
  }
  window.skanerSetSetting = function(key, value){
    SK_STATE.settings = SK_STATE.settings || loadSettings();
    SK_STATE.settings[key] = value;
    saveSettings(SK_STATE.settings);
  };

  // ─── Język OCR — popularne presety + wszystkie zainstalowane ─
  const OCR_LANG_PRESETS = [
    ['pol+eng', 'PL + EN (domyślne)'],
    ['pol',     'Tylko polski'],
    ['eng',     'Tylko angielski'],
    ['deu',     'Tylko niemiecki'],
    ['pol+eng+deu', 'PL + EN + DE'],
    ['pol+eng+fra', 'PL + EN + FR'],
  ];
  function renderOcrLangOptions(){
    const current = (SK_STATE.settings && SK_STATE.settings.ocr_lang) || 'pol+eng';
    const installed = (SK_STATE.caps && SK_STATE.caps.tesseract_languages) || [];
    // Sprawdzaj które presety są możliwe (wymagane języki muszą być zainstalowane)
    const available = OCR_LANG_PRESETS.filter(([code]) =>
      code.split('+').every(l => installed.length === 0 || installed.includes(l))
    );
    const presetCodes = new Set(available.map(([c])=>c));
    let html = available.map(([code,lab])=>`<option value="${code}"${code===current?' selected':''}>${esc(lab)}</option>`).join('');
    // Dodaj „inny" jako separator + wszystkie pojedyncze języki
    if(installed.length){
      html += '<option disabled>─── pojedyncze języki ───</option>';
      html += installed.filter(l => l.length === 3 && !presetCodes.has(l)).slice(0, 30)
        .map(l => `<option value="${l}"${l===current?' selected':''}>${esc(l)}</option>`).join('');
    }
    return html;
  }

  // ─── Filtrowanie listy uploadów ────────────────────────────
  function applyFilters(uploads){
    const f = SK_STATE.listFilter;
    const q = (f.query || '').toLowerCase().trim();
    return uploads.filter(u=>{
      const m = u.metadane || {};
      if(f.status !== 'all' && u.ocr_status !== f.status) return false;
      if(f.assigned === 'yes' && !u.przypisanie) return false;
      if(f.assigned === 'no' && u.przypisanie) return false;
      if(f.kategoria !== 'all' && m.kategoria !== f.kategoria) return false;
      if(q){
        const hay = [u.oryg_nazwa, m.nazwa_robocza, m.organ, m.sygnatura, m.opis, u.ocr_text, u.id]
          .filter(Boolean).join(' ').toLowerCase();
        if(!hay.includes(q)) return false;
      }
      return true;
    });
  }
  window.skanerSetFilter = function(key, value){
    SK_STATE.listFilter[key] = value;
    skanerDraw();
  };
  window.skanerClearFilters = function(){
    SK_STATE.listFilter = { query:'', status:'all', assigned:'all', kategoria:'all' };
    skanerDraw();
  };

  // ─── Słowniki etykiet (polskie nazwy widoczne, wartości techniczne pod spodem) ─
  const KATEGORIE_OPTS = [
    ['wlasne',  'Własne (pisma operatora)'],
    ['przeciw', 'Strona przeciwna'],
    ['sad',     'Sąd / postanowienia'],
    ['protok',  'Protokoły'],
    ['bieg',    'Biegli / opinie'],
    ['inne',    'Inne'],
  ];
  const KATEGORIA_LABEL = Object.fromEntries(KATEGORIE_OPTS);
  function katLabel(k){ return KATEGORIA_LABEL[k] || k; }

  // ─── Stan modułu ──────────────────────────────────────────
  let SK_STATE = {
    caps: null,
    uploads: [],
    selected: null,        // upload aktualnie wybrany (cały obiekt)
    selectedIds: new Set(),  // zaznaczone do łączenia
    devices: null,         // {success, devices: [...]}
    scanning: false,       // czy trwa skanowanie
    scanParams: {          // domyślne parametry skanowania
      device_id: '',
      dpi: 300,
      color: 'color',
      source: 'flatbed',
      output: 'pdf',       // pdf|docx|jpg|png|tiff|bmp - format docelowy
      pages: 0,
      brightness: 0,
      contrast: 0,
    },
    activeProfileId: '',   // ID aktualnie wybranego profilu (do dropdownu)
    stageSession: null,    // {session_id, pages: [{n, thumb_url, path}], files: [{nazwa, format, pages, sprawa_id, notatka}]}
    // Filtry listy uploadów (zapamiętane podczas sesji)
    listFilter: {
      query: '',           // tekstowy filter (nazwa, organ, sygnatura, opis)
      status: 'all',       // all | done | pending | manual_required | failed
      assigned: 'all',     // all | yes | no
      kategoria: 'all',    // all | wlasne | przeciw | sad | ...
    },
    // Ustawienia użytkownika (zapisane w localStorage)
    settings: null,
    // Postęp skanowania (poll status)
    scanProgress: null,    // {current, total, message}
  };

  // ─── API klient ────────────────────────────────────────────
  async function apiGet(path){
    const r = await fetch(API + path, {cache:'no-store'});
    if(!r.ok) throw new Error('HTTP '+r.status);
    return await r.json();
  }
  async function apiPost(path, body){
    const r = await fetch(API + path, {method:'POST', headers:{'Content-Type':'application/json'}, body: JSON.stringify(body||{})});
    if(!r.ok){ const e = await r.json().catch(()=>({error:'HTTP '+r.status})); throw new Error(e.error||'HTTP '+r.status); }
    return await r.json();
  }
  async function apiDelete(path){
    const r = await fetch(API + path, {method:'DELETE'});
    if(!r.ok) throw new Error('HTTP '+r.status);
    return await r.json();
  }
  async function apiUpload(file){
    const r = await fetch(API + '/api/skaner/upload', {
      method:'POST',
      headers:{
        'X-Filename': encodeURIComponent(file.name),
        'Content-Type': file.type || 'application/octet-stream',
      },
      body: file,
    });
    if(!r.ok){ const e = await r.json().catch(()=>({error:'HTTP '+r.status})); throw new Error(e.error||'HTTP '+r.status); }
    return await r.json();
  }

  // ─── Główny render sekcji ─────────────────────────────────
  window.skanerRender = async function(){
    const target = document.getElementById('skaner-content') || document.getElementById('skaner');
    if(!target) return;
    // Lazy load capabilities + uploads
    if(!SK_STATE.caps){
      try { SK_STATE.caps = await apiGet('/api/skaner/capabilities'); }
      catch(e){ SK_STATE.caps = {hints:[]}; }
    }
    if(!SK_STATE.devices && SK_STATE.caps && SK_STATE.caps.wia_available){
      try { SK_STATE.devices = await apiGet('/api/skaner/devices'); }
      catch(e){ SK_STATE.devices = {success:false, error:e.message, devices:[]}; }
      // Auto-wybierz pierwsze urządzenie jeśli żadne nie wybrane
      const devs = (SK_STATE.devices && SK_STATE.devices.devices) || [];
      if(devs.length && !SK_STATE.scanParams.device_id){
        SK_STATE.scanParams.device_id = devs[0].DeviceID;
      }
    }
    try { SK_STATE.uploads = (await apiGet('/api/skaner/uploads')).uploads || []; }
    catch(e){ SK_STATE.uploads = []; }
    skanerDraw();
  };

  window.skanerRefreshDevices = async function(){
    SK_STATE.devices = null;
    SK_STATE.scanParams.device_id = '';
    toast('Wyszukiwanie urządzeń...','ok');
    try {
      SK_STATE.devices = await apiGet('/api/skaner/devices');
      const devs = (SK_STATE.devices && SK_STATE.devices.devices) || [];
      if(devs.length && !SK_STATE.scanParams.device_id){
        SK_STATE.scanParams.device_id = devs[0].DeviceID;
      }
      toast(`Wykryto ${devs.length} urządzeń`,'ok');
    } catch(e){ toast('Błąd wyszukiwania: '+e.message,'warn'); }
    skanerDraw();
  };

  function skanerDraw(){
    const target = document.getElementById('skaner-content') || document.getElementById('skaner');
    if(!target) return;
    target.innerHTML = `
      <div class="section-label">Skaner OCR · Repozytorium dokumentów</div>

      <!-- ── Pasek capabilities ── -->
      ${renderCapabilitiesBar()}

      <!-- ── PANEL SKANOWANIA (WIA) ── -->
      ${renderScannerPanel()}

      <!-- ── Drop zone ── -->
      <div id="sk-dropzone" class="sk-dropzone">
        <div class="sk-dropzone-icon"><svg viewBox="0 0 24 24" width="32" height="32" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="17 8 12 3 7 8"/><line x1="12" y1="3" x2="12" y2="15"/></svg></div>
        <div class="sk-dropzone-title">Upuść dokumenty tutaj lub kliknij aby wybrać</div>
        <div class="sk-dropzone-sub">PDF · JPG · PNG · TIFF · BMP — wiele plików na raz</div>
        <input type="file" id="sk-file-input" multiple accept=".pdf,.jpg,.jpeg,.png,.tif,.tiff,.bmp,.webp" style="display:none">
      </div>

      <!-- ── Pasek narzędzi ogólnych ── -->
      <div class="sk-toolbar" id="sk-toolbar">
        <span style="font:500 var(--dn-fs-sm) system-ui;color:var(--text-3)"><strong style="color:var(--text-2);font-weight:600">${SK_STATE.uploads.length}</strong> dokumentów w repozytorium skanera</span>
        <span id="sk-selected-count" style="font:500 var(--dn-fs-sm) system-ui;color:var(--gold-dark);margin-left:18px"></span>
        <label class="sk-toolbar-toggle" title="Po każdym uploadzie / skanie automatycznie uruchom OCR w tle">
          <input type="checkbox" ${SK_STATE.settings && SK_STATE.settings.auto_ocr_on_upload ? 'checked' : ''} onchange="skanerToggleAutoOCR(this.checked)">
          <span>Auto-OCR po uploadzie</span>
        </label>
        <span style="flex:1"></span>
        <button class="btn ghost" onclick="skanerOpenAuditLog()" title="Historia operacji skanera" style="display:inline-flex;align-items:center;gap:5px"><svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/><line x1="16" y1="13" x2="8" y2="13"/><line x1="16" y1="17" x2="8" y2="17"/><polyline points="10 9 9 9 8 9"/></svg>Log</button>
        <button class="btn ghost" onclick="skanerOpenHotfolder()" title="Auto-import plików z folderu Windows" style="display:inline-flex;align-items:center;gap:5px"><svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M22 19a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5l2 3h9a2 2 0 0 1 2 2z"/></svg>Hot-folder</button>
        <a class="btn ghost" href="/api/skaner/registry.docx" target="_blank" title="Pobierz rejestr wszystkich uploadów jako DOCX" style="display:inline-flex;align-items:center;gap:5px"><svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/></svg>Rejestr DOCX</a>
        <button class="btn ghost" onclick="skanerBulkMetaEdit()" ${SK_STATE.selectedIds.size===0?'disabled':''} title="Edytuj metadane dla zaznaczonych dokumentów naraz">✎ Edytuj zbiorowo</button>
        <button class="btn ghost" onclick="skanerMergeSelected()">Połącz zaznaczone PDF</button>
        <button class="btn ghost" onclick="skanerRefresh()">↻ Odśwież</button>
      </div>

      <!-- ── Layout: lista + szczegóły. Nagłówki w stylu .sk-scanner-h (system-ui bold) ── -->
      <div class="sk-layout">
        <div class="sk-list" id="sk-list">
          <div class="sk-scanner-h sk-card-h">
            <div><strong>Dokumenty w repo</strong> · <span class="sk-card-h-sub">${SK_STATE.uploads.length} plików · klik = otwórz szczegóły</span></div>
          </div>
          <div class="sk-list-body" id="sk-list-body">${renderList()}</div>
        </div>
        <div class="sk-detail" id="sk-detail">
          <div class="sk-scanner-h sk-card-h">
            <div><strong>Szczegóły dokumentu</strong>${SK_STATE.selected ? ' · <span class="sk-card-h-sub">'+esc((SK_STATE.selected.metadane&&SK_STATE.selected.metadane.nazwa_robocza)||SK_STATE.selected.oryg_nazwa||'')+'</span>' : ' · <span class="sk-card-h-sub">wybierz dokument z listy</span>'}</div>
          </div>
          <div class="sk-detail-body" id="sk-detail-body">${renderDetail()}</div>
        </div>
      </div>
    `;
    bindEvents();
    updateSelectedCount();
  }

  function renderCapabilitiesBar(){
    const c = SK_STATE.caps || {};
    const groups = [
      {label:'Sprzęt', items:[
        {lab:'WIA (skaner fizyczny)', on:!!c.wia_available},
      ]},
      {label:'OCR', items:[
        {lab:'pdfplumber (text-PDF)', on:!!c.pdfplumber},
        {lab:'Tesseract (skan obrazu)', on:!!c.tesseract_cli && !!c.pytesseract},
      ]},
      {label:'Manipulacja PDF', items:[
        {lab:'pypdf (obrót, podział, łączenie)', on:!!c.pypdf},
        {lab:'Pillow (konwersja obrazów)', on:!!c.pillow},
      ]},
      {label:'Eksport', items:[
        {lab:'DOCX generator', on:!!c.docx_minimal},
      ]},
    ];
    const groupsHtml = groups.map(g => `
      <div class="sk-caps-group">
        <div class="sk-caps-group-lab">${esc(g.label)}</div>
        <div class="sk-caps-group-items">
          ${g.items.map(i=>`<span class="sk-caps-item"><span class="sk-caps-dot" style="background:${i.on?'var(--green)':'var(--red)'}"></span>${esc(i.lab)}</span>`).join('')}
        </div>
      </div>
    `).join('');
    const hints = (c.hints||[]).map(h=>`<div class="sk-hint">• <strong>${esc(h.opis)}</strong>: <code>${esc(h.komenda)}</code></div>`).join('');
    return `
      <div class="sk-caps-bar">
        <div class="sk-caps-grid">${groupsHtml}</div>
        ${hints ? `<details class="sk-caps-hints"><summary>▾ Brakujące funkcje — instrukcja instalacji</summary><div class="sk-caps-hints-body">${hints}</div></details>` : ''}
      </div>
    `;
  }

  // ═════════════════════════════════════════════════════════════
  //  PANEL SKANOWANIA — WIA (Windows Image Acquisition)
  // ═════════════════════════════════════════════════════════════
  function renderScannerPanel(){
    const wiaOn = SK_STATE.caps && SK_STATE.caps.wia_available;
    if(!wiaOn){
      // UX dla pracy w chmurze: serwer (Linux) fizycznie nie ma dostępu do skanera
      // USB operatora — to oczekiwane, nie awaria. Przyciski skanowania są ukryte
      // (panel skanowania nie renderuje się), pokazujemy czytelną alternatywę.
      return `<div class="sk-scanner-panel disabled">
        <div class="sk-scanner-h">Skanowanie ze sprzętu</div>
        <div class="tekst-ciagly" style="padding:14px 16px;color:var(--text-2);font:400 var(--dn-fs-base)/1.6 system-ui">
          <div style="font:600 var(--dn-fs-base) system-ui;margin-bottom:6px">Skaner fizyczny niedostępny w tej instalacji — to normalne w chmurze</div>
          Skanowanie sprzętowe (WIA) działa wyłącznie przy <strong>lokalnym uruchomieniu Danaco HUB na komputerze Windows</strong>
          z podłączonym skanerem. Serwer w chmurze nie ma fizycznego dostępu do Twojego urządzenia.
          <div style="margin-top:8px;font:600 var(--dn-fs-sm) system-ui;color:var(--text-2)">Jak wgrać dokumenty zamiast tego:</div>
          <ul style="margin:6px 0 0 18px;padding:0">
            <li>przeciągnij pliki (PDF/JPG/PNG…) do strefy <strong>„Upuść dokumenty tutaj"</strong> poniżej,</li>
            <li>użyj <strong>Importu masowego</strong> / uploadu w sekcji Dokumenty sprawy,</li>
            <li>z telefonu: zeskanuj aparatem (np. aplikacją skanującą do PDF) i wgraj przez tę stronę — HUB działa też w przeglądarce mobilnej.</li>
          </ul>
          <div style="margin-top:8px;color:var(--text-3);font:400 var(--dn-fs-sm)/1.5 system-ui">OCR i obróbka PDF działają normalnie dla wgranych plików.</div>
        </div>
      </div>`;
    }
    const devices = (SK_STATE.devices && SK_STATE.devices.devices) || [];
    const devError = SK_STATE.devices && !SK_STATE.devices.success ? SK_STATE.devices.error : '';
    const p = SK_STATE.scanParams;
    const selectedDev = devices.find(d => d.DeviceID === p.device_id);

    const deviceOpts = devices.length
      ? devices.map(d=>`<option value="${esc(d.DeviceID)}"${d.DeviceID===p.device_id?' selected':''}>${esc(d.Name||d.DeviceID)}${d.Manufacturer?' ('+esc(d.Manufacturer)+')':''}</option>`).join('')
      : '<option value="">Brak wykrytych skanerów</option>';

    const sources = [
      {k:'flatbed', lab:'Szyba (Flatbed)', avail:!selectedDev||selectedDev.HasFlatbed},
      {k:'feeder',  lab:'Podajnik ADF (jednostronnie)', avail:!selectedDev||selectedDev.HasADF},
      {k:'duplex',  lab:'Podajnik ADF (dwustronnie / duplex)', avail:!selectedDev||selectedDev.HasADF},
    ];
    const sourceOpts = sources.map(s=>`<option value="${s.k}"${s.k===p.source?' selected':''}${!s.avail?' disabled':''}>${esc(s.lab)}${!s.avail?' — niedostępne':''}</option>`).join('');

    const profiles = (SK_STATE.settings && SK_STATE.settings.scan_profiles) || [];
    const activeId = SK_STATE.activeProfileId || '';
    const profileOpts = profiles.map(pr=>`<option value="${esc(pr.id)}"${pr.id===activeId?' selected':''}>${esc(pr.nazwa)} (${pr.params.dpi}DPI, ${pr.params.color}, ${pr.params.source})</option>`).join('');

    return `
    <div class="sk-scanner-panel">
      <div class="sk-scanner-h">
        <div><strong>Skanowanie ze sprzętu</strong> · WIA (Windows Image Acquisition)</div>
        <button class="btn ghost sm" onclick="skanerRefreshDevices()">↻ Wykryj urządzenia</button>
      </div>
      ${devError ? `<div style="padding:10px 14px;background:rgba(160,64,64,0.10);border-left:3px solid var(--red);border-radius:0 var(--dn-r-xs) var(--dn-r-xs) 0;font:400 var(--dn-fs-sm)/1.5 system-ui;color:var(--text-2)">${esc(devError)}</div>` : ''}
      <!-- Profile skanowania -->
      <div style="display:flex;gap:8px;align-items:center;padding:10px 12px;background:var(--surface);border-radius:var(--dn-r-xs);margin-bottom:14px">
        <span style="font:600 var(--dn-fs-xs) system-ui;color:var(--text-3);text-transform:uppercase;letter-spacing:0.06em">Profil:</span>
        <select id="sk-scan-profile" onchange="skanerApplyProfile(this.value)" style="flex:1;padding:6px 10px;border:1px solid var(--border);border-radius:var(--dn-r-xs);font:500 var(--dn-fs-sm) system-ui;background:var(--card);color:var(--text);font-family:inherit;cursor:pointer">
          <option value=""${!activeId?' selected':''}>— wybierz profil aby załadować parametry —</option>
          ${profileOpts}
        </select>
        <button class="btn ghost sm" onclick="skanerSaveProfile()" title="Zapisz aktualne parametry jako nowy profil">Zapisz jako profil</button>
        <button class="btn ghost sm" onclick="skanerManageProfiles()" title="Zarządzaj profilami">Zarządzaj</button>
      </div>
      <div class="sk-scan-grid">
        <label class="sk-scan-fld" style="grid-column:span 3">
          <span>Skaner / urządzenie</span>
          <select id="sk-scan-device" onchange="skanerSetScanParam('device_id', this.value)">${deviceOpts}</select>
        </label>
        <label class="sk-scan-fld">
          <span>Źródło</span>
          <select id="sk-scan-source" onchange="skanerSetScanParam('source', this.value)">${sourceOpts}</select>
        </label>
        <label class="sk-scan-fld">
          <span>Rozdzielczość (DPI)</span>
          <select onchange="skanerSetScanParam('dpi', parseInt(this.value))">
            ${[100,150,200,300,400,600].map(d=>`<option value="${d}"${d===p.dpi?' selected':''}>${d} DPI${d===300?' — zalecane':''}${d>=400?' — wysoka jakość':''}</option>`).join('')}
          </select>
        </label>
        <label class="sk-scan-fld">
          <span>Tryb kolorów</span>
          <select onchange="skanerSetScanParam('color', this.value)">
            <option value="color"${p.color==='color'?' selected':''}>RGB (kolor)</option>
            <option value="gray"${p.color==='gray'?' selected':''}>Skala szarości</option>
            <option value="bw"${p.color==='bw'?' selected':''}>Czarno-biały (BW)</option>
          </select>
        </label>
        <label class="sk-scan-fld">
          <span>Liczba stron (ADF, 0=wszystkie)</span>
          <input type="number" min="0" max="200" value="${p.pages}" onchange="skanerSetScanParam('pages', parseInt(this.value)||0)">
        </label>
        <label class="sk-scan-fld">
          <span>Jasność <span class="sk-scan-range-val">${p.brightness/10>0?'+':''}${p.brightness/10}</span></span>
          <input type="range" min="-100" max="100" step="10" value="${p.brightness/10}" onchange="skanerSetScanParam('brightness', parseInt(this.value)*10)">
        </label>
        <label class="sk-scan-fld">
          <span>Kontrast <span class="sk-scan-range-val">${p.contrast/10>0?'+':''}${p.contrast/10}</span></span>
          <input type="range" min="-100" max="100" step="10" value="${p.contrast/10}" onchange="skanerSetScanParam('contrast', parseInt(this.value)*10)">
        </label>
      </div>
      <div class="sk-scan-info" style="padding:10px 14px;background:var(--gold-ghost);border-radius:var(--dn-r-xs);margin-bottom:12px;font:400 var(--dn-fs-sm)/1.5 system-ui;color:var(--text-2)">
        ℹ Po zeskanowaniu otworzy się <strong>okno podglądu</strong> — zobaczysz miniatury wszystkich stron, możesz usuwać puste, zmieniać kolejność i <strong>podzielić skan na wiele plików</strong> (każdy z własną nazwą, formatem PDF/DOCX/JPG, notatką i sprawą).
      </div>
      <div style="display:flex;gap:8px;align-items:center;margin-bottom:10px;padding:10px 12px;background:rgba(212,175,55,.08);border-radius:var(--dn-r-xs);border:1px solid rgba(212,175,55,.25)">
        <span style="font:600 var(--dn-fs-sm) system-ui;color:var(--text-2);min-width:130px">HP eSCL (zalecane)</span>
        <input type="text" id="sk-escl-ip" placeholder="np. 169.254.73.95" value="${SK_STATE.eclIp||localStorage.getItem('danaco_escl_ip')||''}" style="flex:1;padding:5px 8px;font:var(--dn-fs-base) ui-monospace,monospace;border:1px solid var(--line);border-radius:var(--dn-r-xs);background:var(--card-bg)" onchange="skanerSetEsclIp(this.value)">
        <button class="btn ghost" onclick="skanerEsclCheck()" style="font-size:var(--dn-fs-sm)">Sprawdź</button>
        <span id="sk-escl-status" style="font:400 var(--dn-fs-xs) system-ui;color:var(--text-3);min-width:200px"></span>
      </div>
      <div class="sk-scan-actions">
        <button class="btn gold" id="sk-scan-btn" onclick="skanerScanAuto()" ${SK_STATE.scanning?'disabled':''}>
          ${SK_STATE.scanning ? 'Skanowanie w toku...' : 'Skanuj teraz'}
        </button>
        <button class="btn ghost" onclick="skanerScanDialog()" ${SK_STATE.scanning?'disabled':''} title="Natywny dialog Windows WIA — fallback gdy IP eSCL niedostępne">
          ⊞ Skanuj przez dialog Windows
        </button>
        <span id="sk-scan-status" style="font:400 var(--dn-fs-sm) system-ui;color:var(--text-3);margin-left:14px"></span>
      </div>
    </div>`;
  }

  window.skanerSetScanParam = function(key, value){
    SK_STATE.scanParams[key] = value;
    // Gdy user ręcznie zmienia parametr skanowania (nie device_id), profil przestaje pasować
    if(key !== 'device_id'){
      SK_STATE.activeProfileId = '';
    }
    // Aktualizuj live wskazania jasności/kontrastu
    if(key === 'brightness' || key === 'contrast'){
      skanerDraw();
    } else if(SK_STATE.activeProfileId === '' && key !== 'device_id'){
      // Re-render żeby dropdown profilu pokazał placeholder
      const dd = document.getElementById('sk-scan-profile');
      if(dd) dd.value = '';
    }
  };

  // ─── eSCL: IP, sprawdzenie, status ─────────────────────────────
  window.skanerSetEsclIp = function(value){
    const ip = (value||'').trim();
    SK_STATE.eclIp = ip;
    if(ip){
      localStorage.setItem('danaco_escl_ip', ip);
    } else {
      localStorage.removeItem('danaco_escl_ip');
    }
    const sp = document.getElementById('sk-escl-status');
    if(sp) sp.textContent = '';
  };

  window.skanerEsclCheck = async function(){
    const ip = (SK_STATE.eclIp || localStorage.getItem('danaco_escl_ip') || '').trim();
    const sp = document.getElementById('sk-escl-status');
    if(!ip){
      if(sp) sp.textContent = 'Wpisz IP skanera';
      return;
    }
    if(sp){ sp.textContent = 'sprawdzam...'; sp.style.color = 'var(--text-3)'; }
    try {
      const r = await fetch(API + '/api/skaner/escl-check', {
        method:'POST', headers:{'Content-Type':'application/json'},
        body: JSON.stringify({ip})
      });
      const data = await r.json();
      if(data.success){
        const features = [
          data.has_duplex ? 'Duplex' : (data.has_adf ? 'ADF' : 'Platen'),
          (data.supported_colors||[]).includes('RGB24') ? 'Color' : null,
        ].filter(Boolean).join(', ');
        if(sp){
          sp.style.color = 'var(--success, #2d8a3e)';
          sp.textContent = `✓ ${data.model} • ${features}`;
        }
        SK_STATE.esclReady = true;
      } else {
        if(sp){
          sp.style.color = 'var(--warn, #c00)';
          sp.textContent = '✗ ' + (data.error || 'Brak odpowiedzi');
        }
        SK_STATE.esclReady = false;
      }
    } catch(e){
      if(sp){
        sp.style.color = 'var(--warn, #c00)';
        sp.textContent = '✗ ' + e.message;
      }
      SK_STATE.esclReady = false;
    }
  };

  // Auto-wybór: jeśli IP eSCL skonfigurowane → użyj eSCL (HP REST API).
  // W przeciwnym razie fallback do WIA (skaner_device.py / PowerShell).
  window.skanerScanAuto = async function(){
    const ip = (SK_STATE.eclIp || localStorage.getItem('danaco_escl_ip') || '').trim();
    if(ip){
      return window.skanerScanEscl();
    }
    return window.skanerScan();
  };

  window.skanerScanEscl = async function(){
    const ip = (SK_STATE.eclIp || localStorage.getItem('danaco_escl_ip') || '').trim();
    if(!ip){ toast('Wpisz IP skanera HP w polu eSCL','warn'); return; }
    const p = SK_STATE.scanParams;
    SK_STATE.scanning = true;
    skanerDraw();
    const status = document.getElementById('sk-scan-status');
    if(status) status.textContent = 'eSCL → '+ip+' (rozgrzewanie skanera + skan ADF)...';
    try {
      const r = await fetch(API + '/api/skaner/scan-escl', {
        method:'POST', headers:{'Content-Type':'application/json'},
        body: JSON.stringify({
          ip,
          dpi: p.dpi || 300,
          color: p.color || 'gray',
          source: p.source || 'duplex',
          content_type: 'Text',
          timeout: 180,
        })
      });
      const data = await r.json();
      if(!r.ok || !data.success){
        toast('Błąd eSCL: '+(data.error||'?'),'warn');
        return;
      }
      toast(`Zeskanowano ${data.total_pages} stron (HP eSCL) — otwieram podgląd`,'ok');
      SK_STATE.stageSession = data;
      stageOpenModal();
    } catch(e){
      toast('Błąd: '+e.message,'warn');
    } finally {
      SK_STATE.scanning = false;
      skanerDraw();
    }
  };

  // Stary skan WIA — fallback gdy IP eSCL niedostępne
  window.skanerScan = async function(){
    const p = SK_STATE.scanParams;
    if(!p.device_id){ toast('Wybierz urządzenie skanujące','warn'); return; }
    SK_STATE.scanning = true;
    skanerDraw();
    const status = document.getElementById('sk-scan-status');
    if(status) status.textContent = 'Komunikacja z urządzeniem WIA... (może potrwać 10–60s na stronę)';
    try {
      const r = await fetch(API + '/api/skaner/scan', {
        method:'POST', headers:{'Content-Type':'application/json'},
        body: JSON.stringify(p)
      });
      const data = await r.json();
      if(!r.ok || !data.success){
        toast('Błąd skanowania WIA: '+(data.error||'?'),'warn');
        return;
      }
      toast(`Zeskanowano ${data.total_pages} stron — otwieram podgląd`,'ok');
      SK_STATE.stageSession = data;
      stageOpenModal();
    } catch(e){
      toast('Błąd: '+e.message,'warn');
    } finally {
      SK_STATE.scanning = false;
      skanerDraw();
    }
  };

  window.skanerScanDialog = async function(){
    SK_STATE.scanning = true;
    skanerDraw();
    try {
      const r = await fetch(API + '/api/skaner/scan-dialog', {method:'POST'});
      const data = await r.json();
      if(data.cancelled){
        toast('Skanowanie anulowane','warn');
        return;
      }
      if(!r.ok || !data.success){
        toast('Błąd dialogu: '+(data.error||'?'),'warn');
        return;
      }
      toast(`Zeskanowano i zaimportowano ${data.imported.length} stron`,'ok');
      await skanerRender();
      if(data.first_upload_id) await skanerSelect(data.first_upload_id);
    } catch(e){
      toast('Błąd: '+e.message,'warn');
    } finally {
      SK_STATE.scanning = false;
      skanerDraw();
    }
  };

  function renderListFilterBar(total, filteredCount){
    const f = SK_STATE.listFilter;
    const hasFilters = f.query || f.status!=='all' || f.assigned!=='all' || f.kategoria!=='all';
    return `
      <div class="sk-list-filters">
        <div class="sk-list-search-wrap">
          <span class="sk-list-search-icon"></span>
          <input class="sk-list-search" id="sk-list-search" placeholder="Szukaj: nazwa, organ, sygnatura, treść OCR..." value="${esc(f.query)}" autocomplete="off">
        </div>
        <div class="sk-list-chips">
          <select onchange="skanerSetFilter('status', this.value)">
            <option value="all"${f.status==='all'?' selected':''}>Status OCR: wszystkie</option>
            <option value="done"${f.status==='done'?' selected':''}>✓ OCR gotowy</option>
            <option value="pending"${f.status==='pending'?' selected':''}>oczekuje</option>
            <option value="manual_required"${f.status==='manual_required'?' selected':''}>✎ wklej ręcznie</option>
            <option value="failed"${f.status==='failed'?' selected':''}>✗ błąd OCR</option>
          </select>
          <select onchange="skanerSetFilter('assigned', this.value)">
            <option value="all"${f.assigned==='all'?' selected':''}>Sprawa: wszystkie</option>
            <option value="no"${f.assigned==='no'?' selected':''}>nieprzypisane</option>
            <option value="yes"${f.assigned==='yes'?' selected':''}>przypisane</option>
          </select>
          <select onchange="skanerSetFilter('kategoria', this.value)">
            <option value="all"${f.kategoria==='all'?' selected':''}>Kategoria: wszystkie</option>
            ${KATEGORIE_OPTS.map(([k,lab])=>`<option value="${k}"${f.kategoria===k?' selected':''}>${esc(lab)}</option>`).join('')}
          </select>
          ${hasFilters ? `<button class="sk-chip-clear" onclick="skanerClearFilters()" title="Wyczyść filtry">✕</button>` : ''}
        </div>
        <div class="sk-list-stats">
          ${filteredCount === total
            ? `<strong>${total}</strong> dokumentów`
            : `<strong>${filteredCount}</strong> z <strong>${total}</strong>`}
          ${SK_STATE.selectedIds.size ? ` · <span style="color:var(--gold-dark)">${SK_STATE.selectedIds.size} zaznaczonych</span> · <a href="#" onclick="skanerBulkDelete();return false" style="color:var(--red)">usuń zaznaczone</a>` : ''}
        </div>
      </div>
    `;
  }

  function renderList(){
    if(!SK_STATE.uploads.length){
      return `<div class="sk-empty-state">
        <div class="sk-empty-icon"></div>
        <div class="sk-empty-title">Repozytorium puste</div>
        <div class="sk-empty-desc">Wrzuć dokumenty do strefy powyżej (PDF · JPG · PNG · TIFF) lub uruchom <strong>Skanuj teraz</strong>. Plik trafi tutaj, gotowy do OCR, opisania i przypisania do sprawy.</div>
      </div>`;
    }
    const filtered = applyFilters(SK_STATE.uploads);
    const filterBar = renderListFilterBar(SK_STATE.uploads.length, filtered.length);
    if(!filtered.length){
      return filterBar + `<div class="sk-empty-state" style="padding:30px 20px">
        <div class="sk-empty-icon" style="font-size:var(--dn-fs-3xl)"></div>
        <div class="sk-empty-title">Brak wyników</div>
        <div class="sk-empty-desc">Żaden dokument nie pasuje do filtrów. <a href="#" onclick="skanerClearFilters();return false" style="color:var(--gold-dark)">Wyczyść filtry</a></div>
      </div>`;
    }
    return filterBar + filtered.slice().reverse().map(u=>{
      const m = u.metadane || {};
      const ocrCol = u.ocr_status==='done'?'var(--green)':u.ocr_status==='manual_required'?'var(--amber)':u.ocr_status==='failed'?'var(--red)':'var(--text-3)';
      const ocrLab = {done:'OCR ✓', pending:'oczekuje', manual_required:'wklej ręcznie', failed:'błąd'}[u.ocr_status] || u.ocr_status;
      const assigned = u.przypisanie ? `<div style="font:500 var(--dn-fs-xs) system-ui;color:var(--green);margin-top:4px">przypisany do sprawy: ${esc(u.przypisanie.folder||u.przypisanie.sprawa_id)}</div>` : '';
      const isSelected = SK_STATE.selected && SK_STATE.selected.id === u.id;
      const isChecked = SK_STATE.selectedIds.has(u.id);
      return `<div class="sk-card${isSelected?' selected':''}" data-uid="${esc(u.id)}">
        <label class="sk-check" onclick="event.stopPropagation()">
          <input type="checkbox" ${isChecked?'checked':''} onchange="skanerToggleSelect('${jsA(u.id)}', this.checked)">
        </label>
        <div class="sk-card-body" onclick="skanerSelect('${jsA(u.id)}')">
          <div class="sk-card-icon">${u.ext==='.pdf'?'<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/><line x1="16" y1="13" x2="8" y2="13"/><line x1="16" y1="17" x2="8" y2="17"/></svg>':'<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="3" width="18" height="18" rx="2"/><circle cx="8.5" cy="8.5" r="1.5"/><polyline points="21 15 16 10 5 21"/></svg>'}</div>
          <div class="sk-card-info">
            <div class="sk-card-name">${esc(m.nazwa_robocza || u.oryg_nazwa)}</div>
            <div class="sk-card-meta">
              <span class="mono" style="color:var(--text-3)">${esc(u.id)}</span> ·
              <span>${fmtKB(u.rozmiar_kb)}</span> ·
              <span>${esc(u.ext)}</span> ·
              <span style="color:${ocrCol};font-weight:600">${esc(ocrLab)}</span>
            </div>
            ${m.kategoria ? `<div style="font:400 var(--dn-fs-xs) system-ui;color:var(--text-3);margin-top:2px">${esc(katLabel(m.kategoria))} ${m.organ?'· '+esc(m.organ):''} ${m.data_dokumentu?'· '+esc(m.data_dokumentu):''}</div>` : ''}
            ${assigned}
          </div>
        </div>
      </div>`;
    }).join('');
  }

  function renderDetail(){
    if(!SK_STATE.selected){
      return '<div class="sk-empty">Wybierz dokument z listy żeby zobaczyć szczegóły, uruchomić OCR, edytować metadane i przypisać do sprawy.</div>';
    }
    const u = SK_STATE.selected;
    const m = u.metadane || {};
    const isPdf = u.ext === '.pdf';
    const canRotate = SK_STATE.caps && SK_STATE.caps.pypdf && isPdf;
    const canOCR = (SK_STATE.caps && SK_STATE.caps.pdfplumber && isPdf) ||
                   (SK_STATE.caps && SK_STATE.caps.tesseract_cli && SK_STATE.caps.pytesseract);
    return `
      <!-- ── Nagłówek z akcjami ── -->
      <div class="sk-detail-h">
        <div>
          <h3 style="margin:0;font:500 var(--dn-fs-lg)/1.3 'Cormorant Garamond',Georgia,serif">${esc(m.nazwa_robocza || u.oryg_nazwa)}</h3>
          <div style="font:400 var(--dn-fs-sm) system-ui;color:var(--text-3);margin-top:2px">${esc(u.id)} · ${fmtKB(u.rozmiar_kb)} · ${esc(u.ext)} · ${u.pages?u.pages+' stron':''}</div>
        </div>
        <button class="btn ghost sk-btn-danger" onclick="skanerDeleteSelected()" style="display:inline-flex;align-items:center;gap:6px"><svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="3 6 5 6 21 6"/><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2"/></svg>Usuń z repo</button>
      </div>

      <!-- ── Podgląd pliku ── -->
      <div class="sk-preview">
        ${isPdf
          ? `<object data="/api/skaner/upload/${encodeURIComponent(u.id)}/file" type="application/pdf" style="width:100%;height:520px;border:1px solid var(--border);border-radius:var(--dn-r-sm)"><a href="/api/skaner/upload/${encodeURIComponent(u.id)}/file" target="_blank">Otwórz PDF w nowej karcie</a></object>`
          : `<img src="/api/skaner/upload/${encodeURIComponent(u.id)}/file" style="max-width:100%;max-height:520px;border:1px solid var(--border);border-radius:var(--dn-r-sm);display:block;margin:0 auto">`
        }
      </div>

      <!-- ── Pasek narzędzi: OCR + Edycja PDF + Eksport ── -->
      <div class="sk-tools">
        <div class="sk-tools-group">
          <span class="sk-tools-lab">OCR:</span>
          <button class="btn ghost" onclick="skanerOCR()" ${!canOCR?'disabled title="Brak Tesseract i nie PDF — wklej tekst ręcznie poniżej"':''}>Uruchom OCR</button>
          <select id="sk-ocr-lang" onchange="skanerSetSetting('ocr_lang', this.value)" title="Język(i) OCR — można wybrać kombinację" style="padding:7px 12px;border:1px solid var(--border);border-radius:var(--dn-r-xs);font:500 var(--dn-fs-sm) system-ui;background:var(--card);color:var(--text);font-family:inherit;cursor:pointer">
            ${renderOcrLangOptions()}
          </select>
        </div>
        ${isPdf ? `
          <div class="sk-tools-group">
            <span class="sk-tools-lab">Edycja PDF:</span>
            <button class="btn ghost" onclick="skanerRotate(90)" ${!canRotate?'disabled title="Wymaga: pip install pypdf"':''}>↻ +90°</button>
            <button class="btn ghost" onclick="skanerRotate(-90)" ${!canRotate?'disabled':''}>↺ −90°</button>
            <button class="btn ghost" onclick="skanerRotate(180)" ${!canRotate?'disabled':''}>⟲ 180°</button>
            <button class="btn ghost" onclick="skanerRemovePagesPrompt()" ${!canRotate?'disabled title="Wymaga: pip install pypdf"':''}>Usuń strony…</button>
          </div>
        ` : ''}
        <div class="sk-tools-group">
          <span class="sk-tools-lab">Eksport:</span>
          <a class="btn gold" href="/api/skaner/upload/${encodeURIComponent(u.id)}/export.pdf" target="_blank" title="Zapisz dokument jako PDF (obraz → PDF, PDF → kopia)">PDF</a>
          <a class="btn ghost" href="/api/skaner/upload/${encodeURIComponent(u.id)}/export.pdf?cover=1" target="_blank" title="PDF z dodatkową stroną tytułową: metadane + opis + nagłówek OCR">PDF + metadane</a>
          <a class="btn ghost" href="/api/skaner/upload/${encodeURIComponent(u.id)}/export.pdf?searchable=1" target="_blank" title="PDF z osadzoną warstwą tekstową OCR — możesz wyszukiwać Ctrl+F w treści">PDF searchable</a>
          <a class="btn ghost" href="/api/skaner/upload/${encodeURIComponent(u.id)}/export.docx" target="_blank">DOCX</a>
          <a class="btn ghost" href="/api/skaner/upload/${encodeURIComponent(u.id)}/export.md" target="_blank">Markdown</a>
          <a class="btn ghost" href="/api/skaner/upload/${encodeURIComponent(u.id)}/export.zip" target="_blank" title="Paczka ZIP: oryginał + OCR.txt + metadane.json + DOCX + MD + README">ZIP (paczka)</a>
        </div>
      </div>

      <!-- ── Metadane dokumentu ── -->
      <div class="sk-fields">
        <h4 class="sk-fields-h">Metadane dokumentu</h4>
        <div class="sk-fields-grid">
          <label><span>Nazwa robocza</span><input id="sk-meta-nazwa" value="${esc(m.nazwa_robocza||'')}" placeholder="np. Postanowienie sądu 2026-05-20"></label>
          <label><span>Kategoria</span>
            <select id="sk-meta-kategoria">
              ${KATEGORIE_OPTS.map(([k,lab])=>`<option value="${k}"${(m.kategoria||'wlasne')===k?' selected':''}>${esc(lab)}</option>`).join('')}
            </select>
          </label>
          <label><span>Organ / nadawca</span><input id="sk-meta-organ" value="${esc(m.organ||'')}" placeholder="np. SR Cieszyn, II Wydział Karny"></label>
          <label><span>Data dokumentu</span><input id="sk-meta-data" type="date" value="${esc(m.data_dokumentu||'')}"></label>
          <label><span>Sygnatura na piśmie</span><input id="sk-meta-sygnatura" value="${esc(m.sygnatura||'')}" placeholder="np. II K 1329/25"></label>
          <label style="grid-column:span 2"><span>Opis / notatka operatora</span><textarea id="sk-meta-opis" rows="2" placeholder="krótka notatka co to za pismo, dlaczego ważne">${esc(m.opis||'')}</textarea></label>
        </div>
        <!-- Checkbox kluczowy + Zapisz w osobnym pasku, z lepszą prezentacją -->
        <div class="sk-fields-foot">
          <label class="sk-kluczowy-toggle">
            <input id="sk-meta-kluczowy" type="checkbox"${m.kluczowy?' checked':''}>
            <span>★ Oznacz jako kluczowy dokument</span>
          </label>
          <button class="btn gold" onclick="skanerSaveMeta()">Zapisz metadane</button>
        </div>
      </div>

      <!-- ── Tekst OCR (edytowalny) ── -->
      <div class="sk-fields">
        <h4 class="sk-fields-h">
          <span>Treść po OCR</span>
          <span class="sk-fields-sub">metoda: ${esc(u.ocr_method||'brak')} · stron: ${u.ocr_pages||'—'}</span>
        </h4>
        <textarea id="sk-ocr-text" rows="14" class="sk-ocr-textarea" placeholder="Kliknij Uruchom OCR powyżej — tekst pojawi się tu. Możesz też wkleić tekst ręcznie (np. po przepuszczeniu obrazu przez Claude.ai vision).">${esc(u.ocr_text||'')}</textarea>
        <div class="sk-fields-foot">
          <div class="sk-tools-group">
            <button class="btn ghost" onclick="skanerCopyClaudePrompt()" style="display:inline-flex;align-items:center;gap:5px"><svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><line x1="22" y1="2" x2="11" y2="13"/><polygon points="22 2 15 22 11 13 2 9 22 2"/></svg>Skopiuj prompt dla Claude.ai</button>
            <button class="btn ghost" onclick="skanerImportClaudeResult()" style="display:inline-flex;align-items:center;gap:5px"><svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="8 17 12 21 16 17"/><line x1="12" y1="12" x2="12" y2="21"/><path d="M20.88 18.09A5 5 0 0 0 18 9h-1.26A8 8 0 1 0 3 16.29"/></svg>Importuj wynik z Claude</button>
            <button class="btn ghost" onclick="skanerCopyText()" style="display:inline-flex;align-items:center;gap:5px"><svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="9" y="2" width="6" height="4" rx="1"/><path d="M17 4h2a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h2"/></svg>Sam tekst</button>
          </div>
          <button class="btn gold" onclick="skanerSaveText()" style="display:inline-flex;align-items:center;gap:6px"><svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M19 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11l5 5v11a2 2 0 0 1-2 2z"/><polyline points="17 21 17 13 7 13 7 21"/><polyline points="7 3 7 8 15 8"/></svg>Zapisz wklejony tekst</button>
        </div>
      </div>

      <!-- ── Akcje końcowe ── -->
      <div class="sk-fields">
        <h4 class="sk-fields-h">Co dalej z tym dokumentem?</h4>
        ${u.przypisanie
          ? `<div class="sk-assigned-banner">✓ Dokument przypisany do sprawy: <strong>${esc(u.przypisanie.folder)}</strong> jako <span class="mono">${esc(u.przypisanie.dokument_id)}</span> (${fmtDate(u.przypisanie.data)})</div>`
          : `
            <div class="sk-actions-row">
              <div class="sk-actions-primary">
                <span class="sk-tools-lab">Przypisz do sprawy:</span>
                <button class="btn gold" onclick="skanerAssignToCase()">Istniejąca sprawa</button>
                <button class="btn gold" onclick="skanerCreateNewCase()">Nowa sprawa</button>
              </div>
              <div class="sk-actions-secondary">
                <span class="sk-tools-lab">Dorzuć do sprawy:</span>
                <button class="btn ghost" onclick="skanerAddTerminFromDoc()">Termin (kalkulator)</button>
                <button class="btn ghost" onclick="skanerAddDziennikFromDoc()">Wpis dziennika</button>
                <button class="btn ghost" onclick="skanerAddTodoFromDoc()">✓ Zadanie</button>
              </div>
            </div>
          `}
      </div>
    `;
  }

  // ─── Bindings + reakcje ────────────────────────────────────
  function bindEvents(){
    const dz = document.getElementById('sk-dropzone');
    const fi = document.getElementById('sk-file-input');
    if(dz && fi){
      dz.addEventListener('click', ()=>fi.click());
      fi.addEventListener('change', e=>handleFiles(e.target.files));
      dz.addEventListener('dragover', e=>{ e.preventDefault(); dz.classList.add('dragover'); });
      dz.addEventListener('dragleave', ()=>dz.classList.remove('dragover'));
      dz.addEventListener('drop', e=>{
        e.preventDefault(); dz.classList.remove('dragover');
        if(e.dataTransfer && e.dataTransfer.files) handleFiles(e.dataTransfer.files);
      });
    }
    // Live search w liście (debounce 200ms)
    const search = document.getElementById('sk-list-search');
    if(search){
      let timer = null;
      search.addEventListener('input', e=>{
        clearTimeout(timer);
        const val = e.target.value;
        timer = setTimeout(()=>{
          SK_STATE.listFilter.query = val;
          // Re-render tylko listy (zachowaj focus na inputcie)
          const body = document.getElementById('sk-list-body');
          if(body){ body.innerHTML = renderList(); /* re-bind tej samej akcji */ const newSearch = document.getElementById('sk-list-search'); if(newSearch){ newSearch.focus(); newSearch.setSelectionRange(val.length, val.length); } }
        }, 200);
      });
    }
  }

  window.skanerBulkMetaEdit = function(){
    const ids = Array.from(SK_STATE.selectedIds);
    if(!ids.length){ toast('Najpierw zaznacz dokumenty (checkbox w karcie)','warn'); return; }
    let m = document.getElementById('sk-bulk-meta-modal');
    if(m) m.remove();
    m = document.createElement('div');
    m.id = 'sk-bulk-meta-modal';
    m.className = 'sk-stage-overlay';
    m.innerHTML = `
      <div class="sk-stage-card" style="max-width:560px">
        <div class="sk-stage-h">
          <div>
            <h2>Edytuj metadane dla ${ids.length} dokumentów</h2>
            <div style="font:400 var(--dn-fs-sm) system-ui;color:var(--text-3);margin-top:3px">Zmiany dotyczą tylko zaznaczonych pól (puste = bez zmian)</div>
          </div>
          <button class="crm-modal-x" onclick="document.getElementById('sk-bulk-meta-modal').remove()">✕</button>
        </div>
        <div class="sk-stage-body">
          <div class="sk-fields-grid" style="display:grid;grid-template-columns:1fr;gap:14px">
            <label>
              <span style="font:600 var(--dn-fs-xs) system-ui;color:var(--text-3);text-transform:uppercase;letter-spacing:0.06em">Kategoria (zmienia wszystkim)</span>
              <select id="bm-kategoria" style="width:100%;padding:9px 12px;border:1px solid var(--border);border-radius:var(--dn-r-xs);font:400 var(--dn-fs-base) system-ui">
                <option value="">— bez zmian —</option>
                ${KATEGORIE_OPTS.map(([k,lab])=>`<option value="${k}">${esc(lab)}</option>`).join('')}
              </select>
            </label>
            <label>
              <span style="font:600 var(--dn-fs-xs) system-ui;color:var(--text-3);text-transform:uppercase;letter-spacing:0.06em">Organ / nadawca</span>
              <input id="bm-organ" placeholder="np. SR Cieszyn (puste = bez zmian)" style="width:100%;padding:9px 12px;border:1px solid var(--border);border-radius:var(--dn-r-xs);font:400 var(--dn-fs-base) system-ui">
            </label>
            <label>
              <span style="font:600 var(--dn-fs-xs) system-ui;color:var(--text-3);text-transform:uppercase;letter-spacing:0.06em">Sygnatura</span>
              <input id="bm-sygnatura" placeholder="np. II K 1329/25 (puste = bez zmian)" style="width:100%;padding:9px 12px;border:1px solid var(--border);border-radius:var(--dn-r-xs);font:400 var(--dn-fs-base) system-ui">
            </label>
            <label>
              <span style="font:600 var(--dn-fs-xs) system-ui;color:var(--text-3);text-transform:uppercase;letter-spacing:0.06em">Data dokumentu</span>
              <input id="bm-data" type="date" style="width:100%;padding:9px 12px;border:1px solid var(--border);border-radius:var(--dn-r-xs);font:400 var(--dn-fs-base) system-ui">
            </label>
            <label class="sk-modal-checkbox" style="margin-top:6px">
              <input type="checkbox" id="bm-kluczowy">
              <span>★ Oznacz wszystkie jako kluczowe</span>
            </label>
          </div>
        </div>
        <div class="sk-stage-foot">
          <button class="btn ghost" onclick="document.getElementById('sk-bulk-meta-modal').remove()">Anuluj</button>
          <button class="btn gold" id="bm-go">Zastosuj dla ${ids.length} dokumentów</button>
        </div>
      </div>`;
    document.body.appendChild(m);
    document.getElementById('bm-go').onclick = async ()=>{
      const patch = {};
      const k = document.getElementById('bm-kategoria').value;
      const o = document.getElementById('bm-organ').value.trim();
      const s = document.getElementById('bm-sygnatura').value.trim();
      const d = document.getElementById('bm-data').value;
      const kl = document.getElementById('bm-kluczowy').checked;
      if(k) patch['metadane.kategoria'] = k;
      if(o) patch['metadane.organ'] = o;
      if(s) patch['metadane.sygnatura'] = s;
      if(d) patch['metadane.data_dokumentu'] = d;
      if(kl) patch['metadane.kluczowy'] = true;
      if(Object.keys(patch).length === 0){ toast('Nie wybrano żadnej zmiany','warn'); return; }
      let ok = 0;
      for(const uid of ids){
        try { await apiPost('/api/skaner/upload/'+encodeURIComponent(uid)+'/meta', patch); ok++; } catch(e){ window.__danacoUsterka && window.__danacoUsterka(e, 'hub-skaner.js:910'); }
      }
      toast(`Zaktualizowano ${ok}/${ids.length} dokumentów`,'ok');
      m.remove();
      SK_STATE.selectedIds.clear();
      await skanerRender();
    };
  };

  window.skanerApplyProfile = function(profileId){
    if(!profileId){
      // Wybrano placeholder ("wybierz profil") — wyczyść aktywny profil ale nie zmieniaj parametrów
      SK_STATE.activeProfileId = '';
      return;
    }
    const profiles = (SK_STATE.settings && SK_STATE.settings.scan_profiles) || [];
    const profile = profiles.find(p => p.id === profileId);
    if(!profile){ toast('Profil nie znaleziony','warn'); return; }
    Object.assign(SK_STATE.scanParams, profile.params);
    SK_STATE.activeProfileId = profileId;
    skanerDraw();
    toast(`Zastosowano profil: ${profile.nazwa}`,'ok');
  };

  window.skanerSaveProfile = function(){
    const nazwa = prompt('Nazwa nowego profilu skanowania:', 'Mój profil');
    if(!nazwa) return;
    SK_STATE.settings = SK_STATE.settings || loadSettings();
    const profiles = SK_STATE.settings.scan_profiles || [];
    const p = SK_STATE.scanParams;
    profiles.push({
      id: 'p_'+Date.now(),
      nazwa: nazwa.trim(),
      params: {
        dpi: p.dpi, color: p.color, source: p.source, pages: p.pages,
        brightness: p.brightness, contrast: p.contrast,
      },
    });
    SK_STATE.settings.scan_profiles = profiles;
    saveSettings(SK_STATE.settings);
    toast(`Profil "${nazwa}" zapisany`,'ok');
    skanerDraw();
  };

  window.skanerManageProfiles = function(){
    const profiles = (SK_STATE.settings && SK_STATE.settings.scan_profiles) || [];
    let m = document.getElementById('sk-profiles-modal');
    if(m) m.remove();
    m = document.createElement('div');
    m.id = 'sk-profiles-modal';
    m.className = 'sk-stage-overlay';
    m.innerHTML = `
      <div class="sk-stage-card" style="max-width:640px">
        <div class="sk-stage-h">
          <div>
            <h2>Zarządzaj profilami skanowania</h2>
            <div style="font:400 var(--dn-fs-sm) system-ui;color:var(--text-3);margin-top:3px">${profiles.length} profili zdefiniowanych</div>
          </div>
          <button class="crm-modal-x" onclick="document.getElementById('sk-profiles-modal').remove()">✕</button>
        </div>
        <div class="sk-stage-body">
          ${profiles.length ? profiles.map(pr=>`
            <div style="display:flex;align-items:center;gap:10px;padding:10px 14px;background:var(--card);border:1px solid var(--border);border-radius:var(--dn-r-sm);margin-bottom:8px">
              <div style="flex:1">
                <div style="font:600 var(--dn-fs-base) system-ui;color:var(--text)">${esc(pr.nazwa)}</div>
                <div style="font:400 var(--dn-fs-sm) system-ui;color:var(--text-3);margin-top:2px;font-family:'JetBrains Mono',Consolas,monospace">${pr.params.dpi} DPI · ${pr.params.color} · ${pr.params.source} · ${pr.params.pages||'∞'} stron</div>
              </div>
              <button class="btn ghost sm" onclick="skanerDeleteProfile('${jsA(pr.id)}')" style="color:var(--red)">Usuń</button>
            </div>
          `).join('') : '<div class="crm-empty">Brak profili. Dodaj nowy klikając "Zapisz jako profil" w panelu skanowania.</div>'}
        </div>
        <div class="sk-stage-foot">
          <button class="btn gold" onclick="document.getElementById('sk-profiles-modal').remove()">Zamknij</button>
        </div>
      </div>`;
    document.body.appendChild(m);
  };

  window.skanerDeleteProfile = function(profileId){
    if(!confirm('Usunąć ten profil?')) return;
    SK_STATE.settings = SK_STATE.settings || loadSettings();
    SK_STATE.settings.scan_profiles = (SK_STATE.settings.scan_profiles || []).filter(p => p.id !== profileId);
    saveSettings(SK_STATE.settings);
    skanerManageProfiles(); // re-render modal
    skanerDraw();
    toast('Profil usunięty','ok');
  };

  window.skanerOpenHotfolder = async function(){
    let status = {enabled:false, path:'', interval_sec:10, seen_count:0, last_imported:[], errors:[]};
    try { status = await apiGet('/api/skaner/hotfolder/status'); } catch(e){ window.__danacoUsterka && window.__danacoUsterka(e, 'hub-skaner.js:1000'); }
    let m = document.getElementById('sk-hotfolder-modal');
    if(m) m.remove();
    m = document.createElement('div');
    m.id = 'sk-hotfolder-modal';
    m.className = 'sk-stage-overlay';
    m.innerHTML = `
      <div class="sk-stage-card" style="max-width:680px">
        <div class="sk-stage-h">
          <div>
            <h2>Hot-folder watch · auto-import z folderu Windows</h2>
            <div style="font:400 var(--dn-fs-sm) system-ui;color:var(--text-3);margin-top:3px">Wskaż folder (np. ze skanera sieciowego). Aplikacja sprawdza go co N sekund i automatycznie importuje nowe pliki (PDF/JPG/PNG/TIFF/BMP/WEBP).</div>
          </div>
          <button class="crm-modal-x" onclick="document.getElementById('sk-hotfolder-modal').remove()">✕</button>
        </div>
        <div class="sk-stage-body">
          ${status.enabled ? `
            <div style="padding:12px 16px;background:rgba(74,122,96,0.10);border-left:3px solid var(--green);border-radius:0 var(--dn-r-xs) var(--dn-r-xs) 0;margin-bottom:14px">
              <strong style="color:var(--green)">● Watch aktywny</strong> · folder: <span class="mono">${esc(status.path)}</span> · co ${status.interval_sec}s
              <div style="font:400 var(--dn-fs-sm) system-ui;color:var(--text-3);margin-top:4px">Pliki zobaczone wcześniej: ${status.seen_count} · ${status.last_imported.length} zaimportowanych w tej sesji</div>
            </div>
          ` : `<div style="padding:12px 16px;background:var(--surface);border-radius:var(--dn-r-xs);margin-bottom:14px;color:var(--text-3);font:400 var(--dn-fs-base) system-ui">⊗ Watch wyłączony</div>`}
          <label class="crm-field" style="display:block;margin-bottom:12px">
            <span style="font:600 var(--dn-fs-xs) system-ui;color:var(--text-3);text-transform:uppercase;letter-spacing:0.06em">Ścieżka do folderu (Windows)</span>
            <input id="hf-path" placeholder="np. C:\\Users\\Użytkownik\\OneDrive\\Skany" value="${esc(status.path||'')}" style="width:100%;padding:9px 12px;border:1px solid var(--border);border-radius:var(--dn-r-xs);font:400 var(--dn-fs-base) 'JetBrains Mono',Consolas,monospace">
          </label>
          <label class="crm-field" style="display:block;margin-bottom:12px">
            <span style="font:600 var(--dn-fs-xs) system-ui;color:var(--text-3);text-transform:uppercase;letter-spacing:0.06em">Częstotliwość sprawdzania (sekundy)</span>
            <input id="hf-interval" type="number" min="3" max="600" value="${status.interval_sec||10}" style="width:120px;padding:9px 12px;border:1px solid var(--border);border-radius:var(--dn-r-xs);font:400 var(--dn-fs-base) system-ui">
          </label>
          <label class="crm-field" style="display:block;margin-bottom:12px">
            <span style="font:600 var(--dn-fs-xs) system-ui;color:var(--text-3);text-transform:uppercase;letter-spacing:0.06em">Auto-przypisanie do sprawy (opcjonalne)</span>
            <select id="hf-auto-case" style="width:100%;padding:9px 12px;border:1px solid var(--border);border-radius:var(--dn-r-xs);font:400 var(--dn-fs-base) system-ui;background:var(--card);font-family:inherit">
              <option value="">— bez auto-przypisania (każdy plik trafi do repo) —</option>
              ${(window.__VAULT_BY_FOLDER ? Object.values(window.__VAULT_BY_FOLDER) : []).map(c=>{
                const sygn = c.sygnatura && c.sygnatura.indexOf('uzupe')<0 ? c.sygnatura+' — ' : '';
                return `<option value="${esc(c.id||c.folder)}">${esc(sygn+(c.klient||c.folder||'').slice(0,50))}</option>`;
              }).join('')}
            </select>
          </label>
          <label class="sk-modal-checkbox" style="margin-bottom:8px">
            <input type="checkbox" id="hf-auto-ocr" ${status.auto_ocr?'checked':''}>
            <span>Auto-OCR po imporcie (Tesseract pol+eng)</span>
          </label>
          ${status.last_imported.length ? `
            <div style="margin-top:16px;padding-top:14px;border-top:1px solid var(--border-subtle)">
              <h4 style="font:500 var(--dn-fs-base) system-ui;margin-bottom:8px">Ostatnie auto-importy (${status.last_imported.length})</h4>
              <div style="max-height:200px;overflow-y:auto;background:var(--surface);border-radius:var(--dn-r-xs);padding:8px">
                ${status.last_imported.slice().reverse().map(it=>`<div style="font:400 var(--dn-fs-sm)/1.6 system-ui;padding:4px 8px;border-bottom:1px solid var(--border-subtle)"><span class="mono" style="color:var(--text-3)">${esc((it.time||'').replace('T',' ').slice(0,16))}</span> · ${esc(it.name)} <span class="mono" style="color:var(--gold-dark)">${esc(it.upload_id||'')}</span></div>`).join('')}
              </div>
            </div>
          `:''}
          ${status.errors && status.errors.length ? `
            <div style="margin-top:14px;padding:10px 14px;background:rgba(160,64,64,0.08);border-radius:var(--dn-r-xs)">
              <strong style="color:var(--red);font:600 var(--dn-fs-sm) system-ui">Ostatnie błędy:</strong>
              ${status.errors.map(e=>`<div style="font:400 var(--dn-fs-xs) system-ui;color:var(--text-2);margin-top:4px">${esc(e.name)}: ${esc(e.error)}</div>`).join('')}
            </div>
          `:''}
        </div>
        <div class="sk-stage-foot">
          ${status.enabled
            ? `<button class="btn ghost" onclick="document.getElementById('sk-hotfolder-modal').remove()">Zamknij</button>
               <button class="btn ghost" style="color:var(--red)" id="hf-stop">⊗ Zatrzymaj watch</button>`
            : `<button class="btn ghost" onclick="document.getElementById('sk-hotfolder-modal').remove()">Anuluj</button>
               <button class="btn gold" id="hf-start">Uruchom watch</button>`}
        </div>
      </div>`;
    document.body.appendChild(m);
    const startBtn = document.getElementById('hf-start');
    const stopBtn = document.getElementById('hf-stop');
    if(startBtn){
      startBtn.onclick = async ()=>{
        const path = document.getElementById('hf-path').value.trim();
        const interval = parseInt(document.getElementById('hf-interval').value) || 10;
        const autoCaseEl = document.getElementById('hf-auto-case');
        const autoCase = autoCaseEl ? autoCaseEl.value : '';
        const autoOcrEl = document.getElementById('hf-auto-ocr');
        const autoOcr = autoOcrEl ? autoOcrEl.checked : false;
        if(!path){ toast('Podaj ścieżkę do folderu','warn'); return; }
        try {
          const r = await apiPost('/api/skaner/hotfolder/start', {
            path, interval_sec: interval,
            auto_assign_case_id: autoCase,
            auto_ocr: autoOcr,
          });
          const extras = [];
          if(autoCase) extras.push('auto-przypisanie ✓');
          if(autoOcr) extras.push('auto-OCR ✓');
          toast(`Hot-folder uruchomiony (${r.baseline_files} pominiętych)${extras.length?' · '+extras.join(' · '):''}`,'ok');
          m.remove();
        } catch(e){ toast('Błąd: '+e.message,'warn'); }
      };
    }
    if(stopBtn){
      stopBtn.onclick = async ()=>{
        await apiPost('/api/skaner/hotfolder/stop', {});
        toast('Hot-folder zatrzymany','ok');
        m.remove();
      };
    }
  };

  window.skanerOpenAuditLog = async function(){
    let log = [];
    try {
      const r = await apiGet('/api/audit-log');
      log = (r.log || []).filter(e => (e.action || '').startsWith('skaner_'));
    } catch(e){ window.__danacoUsterka && window.__danacoUsterka(e, 'hub-skaner.js:1107'); }
    let m = document.getElementById('sk-audit-modal');
    if(m) m.remove();
    m = document.createElement('div');
    m.id = 'sk-audit-modal';
    m.className = 'sk-stage-overlay';
    m.innerHTML = `
      <div class="sk-stage-card" style="max-width:780px">
        <div class="sk-stage-h">
          <div>
            <h2>Log operacji skanera</h2>
            <div style="font:400 var(--dn-fs-sm) system-ui;color:var(--text-3);margin-top:3px">${log.length} wpisów · źródło: _audit.log</div>
          </div>
          <button class="crm-modal-x" onclick="document.getElementById('sk-audit-modal').remove()">✕</button>
        </div>
        <div class="sk-stage-body">
          ${log.length ? `
            <table class="crm-table" style="width:100%;font:400 var(--dn-fs-sm) 'JetBrains Mono',Consolas,monospace">
              <thead><tr><th>Czas</th><th>Akcja</th><th>Szczegóły</th></tr></thead>
              <tbody>
                ${log.slice().reverse().slice(0, 100).map(e=>`
                  <tr>
                    <td style="white-space:nowrap;color:var(--text-3)">${esc((e.ts||'').replace('T',' ').slice(0,19))}</td>
                    <td style="color:var(--gold-dark)">${esc(e.action)}</td>
                    <td>${esc(e.detail||'')}</td>
                  </tr>
                `).join('')}
              </tbody>
            </table>
          `:'<div class="crm-empty">Brak operacji w logu.</div>'}
        </div>
        <div class="sk-stage-foot">
          <button class="btn gold" onclick="document.getElementById('sk-audit-modal').remove()">Zamknij</button>
        </div>
      </div>`;
    document.body.appendChild(m);
  };

  window.skanerToggleAutoOCR = function(checked){
    SK_STATE.settings = SK_STATE.settings || loadSettings();
    SK_STATE.settings.auto_ocr_on_upload = !!checked;
    saveSettings(SK_STATE.settings);
    toast(checked ? 'Auto-OCR włączone — każdy upload wywoła Tesseract' : 'Auto-OCR wyłączone', 'ok');
  };

  window.skanerBulkDelete = async function(){
    const ids = Array.from(SK_STATE.selectedIds);
    if(!ids.length){ toast('Brak zaznaczonych dokumentów','warn'); return; }
    if(!confirm(`Usunąć ${ids.length} zaznaczonych dokumentów z repo?\n(NIE usuwa plików już przypisanych do spraw — tylko z repo skanera)`)) return;
    let ok = 0, fail = 0;
    for(const uid of ids){
      try {
        const r = await fetch('/api/skaner/upload/'+encodeURIComponent(uid), {method:'DELETE'});
        if(r.ok) ok++; else fail++;
      } catch(e){ fail++; }
    }
    SK_STATE.selectedIds.clear();
    SK_STATE.selected = null;
    await skanerRender();
    toast(`Usunięto ${ok} dokumentów${fail?', '+fail+' błędów':''}`, fail?'warn':'ok');
  };

  async function handleFiles(filesIn){
    const files = Array.from(filesIn || []);
    if(!files.length) return;
    toast(`Wgrywam ${files.length} plik(ów)...`, 'ok');
    const uploadedIds = [];
    for(const f of files){
      try {
        const r = await apiUpload(f);
        if(r.upload){
          SK_STATE.uploads.push(r.upload);
          uploadedIds.push(r.upload.id);
        }
      } catch(e){
        toast(`Błąd uploadu ${f.name}: ${e.message}`, 'warn');
      }
    }
    skanerDraw();
    toast('Upload zakończony', 'ok');
    // Auto-OCR jeśli włączone w ustawieniach
    if(SK_STATE.settings && SK_STATE.settings.auto_ocr_on_upload && uploadedIds.length){
      const lang = SK_STATE.settings.ocr_lang || 'pol+eng';
      toast(`Auto-OCR uruchomione dla ${uploadedIds.length} plików (${lang})...`, 'ok');
      // Asynchronicznie — nie blokujemy UI
      (async()=>{
        let done = 0;
        for(const uid of uploadedIds){
          try {
            await apiPost('/api/skaner/upload/'+encodeURIComponent(uid)+'/ocr', {lang});
            done++;
          } catch(e){ window.__danacoUsterka && window.__danacoUsterka(e, 'hub-skaner.js:1198'); }
        }
        toast(`Auto-OCR: ${done}/${uploadedIds.length} plików rozpoznane`, 'ok');
        // Odśwież listę żeby zobaczyć nowy status
        try { SK_STATE.uploads = (await apiGet('/api/skaner/uploads')).uploads || []; skanerDraw(); } catch(e){ window.__danacoUsterka && window.__danacoUsterka(e, 'hub-skaner.js:1202'); }
      })();
    }
  }

  window.skanerRefresh = async function(){ await skanerRender(); toast('Odświeżono','ok'); };

  window.skanerSelect = async function(uid){
    // Pobierz pełne dane uploadu (z liczbą stron PDF itp.)
    try {
      const u = await apiGet('/api/skaner/upload/' + encodeURIComponent(uid));
      SK_STATE.selected = u;
      skanerDraw();
    } catch(e){ toast('Nie udało się wczytać dokumentu','warn'); }
  };

  window.skanerToggleSelect = function(uid, checked){
    if(checked) SK_STATE.selectedIds.add(uid);
    else SK_STATE.selectedIds.delete(uid);
    updateSelectedCount();
  };

  function updateSelectedCount(){
    const el = document.getElementById('sk-selected-count');
    if(!el) return;
    const n = SK_STATE.selectedIds.size;
    el.textContent = n ? `zaznaczone: ${n}` : '';
  }

  window.skanerDeleteSelected = async function(){
    if(!SK_STATE.selected) return;
    if(!confirm('Usunąć dokument '+SK_STATE.selected.oryg_nazwa+' z repo? (nie usuwa go z folderu sprawy jeśli był już przypisany)')) return;
    try {
      await apiDelete('/api/skaner/upload/' + encodeURIComponent(SK_STATE.selected.id));
      SK_STATE.selectedIds.delete(SK_STATE.selected.id);
      SK_STATE.selected = null;
      await skanerRender();
      toast('Dokument usunięty z repo','ok');
    } catch(e){ toast('Błąd: '+e.message,'warn'); }
  };

  window.skanerOCR = async function(){
    if(!SK_STATE.selected){
      toast('Najpierw wybierz dokument z listy','warn');
      console.warn('[skaner OCR] SK_STATE.selected jest null');
      return;
    }
    const uid = SK_STATE.selected.id;
    const lang = (SK_STATE.settings && SK_STATE.settings.ocr_lang) || 'pol+eng';
    console.debug('[skaner OCR] start', {uid, lang, nazwa: SK_STATE.selected.oryg_nazwa});
    toast(`Uruchamiam OCR (${lang})... to może potrwać kilka-kilkadziesiąt sekund`,'ok');
    try {
      const r = await apiPost('/api/skaner/upload/'+encodeURIComponent(uid)+'/ocr', {lang});
      console.debug('[skaner OCR] response:', r);
      if(r.success){
        const txtLen = (r.text||'').length;
        toast(`OCR OK: ${r.method}, ${r.pages||'?'} stron, ${txtLen} znaków`,'ok');
        if(txtLen === 0){
          toast('OCR uruchomił się ale nie znalazł tekstu (możliwy szum / pusty obraz)','warn');
        }
      } else {
        const err = r.error || 'brak komunikatu';
        console.error('[skaner OCR] failed:', err);
        toast('OCR nieudany: '+err+' — możesz wkleić tekst ręcznie w polu poniżej','warn');
      }
      // Wymuszone pobranie świeżych danych i re-render
      await skanerSelect(uid);
      // Dodatkowo: jawnie ustaw textarea (gdyby renderDetail nie podchwycił)
      setTimeout(() => {
        const ta = document.getElementById('sk-ocr-text');
        if(ta && SK_STATE.selected && SK_STATE.selected.ocr_text){
          ta.value = SK_STATE.selected.ocr_text;
        }
      }, 100);
    } catch(e){
      console.error('[skaner OCR] exception:', e);
      toast('Błąd OCR: '+e.message,'warn');
    }
  };

  window.skanerSaveMeta = async function(){
    if(!SK_STATE.selected) return;
    const patch = {
      'metadane.nazwa_robocza': document.getElementById('sk-meta-nazwa').value,
      'metadane.kategoria':    document.getElementById('sk-meta-kategoria').value,
      'metadane.organ':        document.getElementById('sk-meta-organ').value,
      'metadane.data_dokumentu': document.getElementById('sk-meta-data').value,
      'metadane.sygnatura':    document.getElementById('sk-meta-sygnatura').value,
      'metadane.kluczowy':     document.getElementById('sk-meta-kluczowy').checked,
      'metadane.opis':         document.getElementById('sk-meta-opis').value,
    };
    try {
      await apiPost('/api/skaner/upload/'+encodeURIComponent(SK_STATE.selected.id)+'/meta', patch);
      toast('Metadane zapisane','ok');
      await skanerSelect(SK_STATE.selected.id);
    } catch(e){ toast('Błąd: '+e.message,'warn'); }
  };

  window.skanerSaveText = async function(){
    if(!SK_STATE.selected) return;
    const text = document.getElementById('sk-ocr-text').value;
    if(!text.trim()){ toast('Pusty tekst','warn'); return; }
    try {
      await apiPost('/api/skaner/upload/'+encodeURIComponent(SK_STATE.selected.id)+'/manual-text', {text});
      toast('Tekst zapisany','ok');
      await skanerSelect(SK_STATE.selected.id);
    } catch(e){ toast('Błąd: '+e.message,'warn'); }
  };

  window.skanerCopyText = async function(){
    const t = document.getElementById('sk-ocr-text');
    if(!t || !t.value){ toast('Brak tekstu','warn'); return; }
    try { await navigator.clipboard.writeText(t.value); toast('Skopiowano tekst','ok'); }
    catch(e){ toast('Nie udało się skopiować','warn'); }
  };

  window.skanerCopyClaudePrompt = async function(){
    if(!SK_STATE.selected) return;
    try {
      const r = await fetch('/api/skaner/upload/'+encodeURIComponent(SK_STATE.selected.id)+'/claude-prompt');
      const txt = await r.text();
      await navigator.clipboard.writeText(txt);
      toast('Prompt skopiowany — wklej w Claude.ai. Po odpowiedzi użyj Importuj wynik','ok');
      // Loguj sesję per upload (audit trail nawet gdy upload jeszcze nieprzypisany do sprawy)
      try {
        const u = SK_STATE.selected;
        const sesje = (u.sesje_claude || []).slice();
        sesje.push({
          id: 'SC-'+Date.now(),
          data: nowISO(),
          status: 'prompt_skopiowany',
          dlugosc_promptu: txt.length,
          ma_kontekst_sprawy: txt.includes('## KONTEKST SPRAWY'),
        });
        await apiPost('/api/skaner/upload/'+encodeURIComponent(u.id)+'/meta', {sesje_claude: sesje});
      } catch(e){ window.__danacoUsterka && window.__danacoUsterka(e, 'hub-skaner.js:1337'); }
    } catch(e){ toast('Nie udało się przygotować promptu: '+e.message,'warn'); }
  };

  // ─── Parser markdown odpowiedzi Claude (dla skanera) ───────
  function parseClaudeResponseForScan(text){
    const sections = {};
    const lines = (text||'').split(/\r?\n/);
    let cur = null;
    let buf = [];
    for(const ln of lines){
      const m = /^##\s+([A-Z_][A-Z0-9_]*)\s*$/.exec(ln.trim());
      if(m){
        if(cur){ sections[cur] = buf.join('\n').trim(); }
        cur = m[1];
        buf = [];
      } else if(cur){
        buf.push(ln);
      }
    }
    if(cur){ sections[cur] = buf.join('\n').trim(); }
    return sections;
  }
  function parseListLines(text){
    return (text||'').split('\n')
      .map(s=>s.replace(/^[\s]*[-*]\s+/, '').trim())
      .filter(s=>s && !/^#/.test(s));
  }

  // Wyciąga wartość z linii typu "Rodzaj pisma: X" lub "- Rodzaj pisma: X" lub "**Rodzaj pisma:** X"
  function extractField(text, fieldName){
    const re = new RegExp('(?:^|\\n)\\s*[-*]?\\s*\\*?\\*?'+fieldName+'\\s*:?\\*?\\*?\\s*([^\\n]+)', 'i');
    const m = re.exec(text || '');
    return m ? m[1].trim().replace(/^\*+|\*+$/g, '').trim() : '';
  }

  window.skanerImportClaudeResult = function(){
    if(!SK_STATE.selected){ toast('Wybierz dokument','warn'); return; }
    const u = SK_STATE.selected;
    let m = document.getElementById('sk-import-claude-modal');
    if(m) m.remove();
    m = document.createElement('div');
    m.id = 'sk-import-claude-modal';
    m.className = 'sk-stage-overlay';
    m.innerHTML = `
      <div class="sk-stage-card" style="max-width:880px;max-height:92vh;display:flex;flex-direction:column">
        <div class="sk-stage-h">
          <div>
            <h2>Importuj wynik analizy z Claude.ai</h2>
            <div style="font:400 var(--dn-fs-sm) system-ui;color:var(--text-3);margin-top:3px">Wklej całą odpowiedź Claude (markdown z sekcjami <code style="background:var(--gold-ghost);padding:1px 6px;border-radius:var(--dn-r-xs)">## NAZWA_SEKCJI</code>). Aplikacja sparsuje sekcje i:
            </div>
            <ul style="font:400 var(--dn-fs-sm)/1.6 system-ui;color:var(--text-3);margin:6px 0 0 0;padding-left:22px">
              <li><code>## KLASYFIKACJA</code> → meta dokumentu (kategoria, organ, sygnatura, data)</li>
              <li><code>## STRESZCZENIE</code> → opis dokumentu</li>
              ${u.przypisanie ? `
                <li><code>## WYWOLANE_TERMINY</code> → terminy sprawy <strong style="color:var(--green)">(przypisany do ${esc(u.przypisanie.folder||'sprawy')})</strong></li>
                <li><code>## WPIS_DO_DZIENNIKA</code> → wpis w dzienniku sprawy</li>
                <li><code>## REKOMENDOWANE_DZIALANIA</code> → zadania (todo) sprawy</li>
                <li><code>## RYZYKA</code>, <code>## ORZECZNICTWO</code> → dorzucone do sprawy</li>
              ` : `
                <li style="color:var(--amber)">Sekcje <code>## WYWOLANE_TERMINY</code>, <code>## WPIS_DO_DZIENNIKA</code>, <code>## REKOMENDOWANE_DZIALANIA</code> wymagają przypisania do sprawy — najpierw przypisz dokument, potem importuj wynik</li>
              `}
            </ul>
          </div>
          <button class="crm-modal-x" onclick="document.getElementById('sk-import-claude-modal').remove()">✕</button>
        </div>
        <div class="sk-stage-body" style="flex:1;overflow:auto">
          <textarea id="sk-imp-claude-text" rows="14"
            style="width:100%;font:400 var(--dn-fs-base)/1.55 'JetBrains Mono',Consolas,monospace;padding:12px;border:1px solid var(--border);border-radius:var(--dn-r-sm);background:var(--card);color:var(--text);resize:vertical"
            placeholder="## KLASYFIKACJA&#10;- Rodzaj pisma: Postanowienie sądu&#10;- Nadawca: Sąd Rejonowy Cieszyn, II Wydział Karny&#10;- Sygnatura: II K 1329/25&#10;- Data sporządzenia: 2026-05-18&#10;&#10;## STRESZCZENIE&#10;Sąd przedłuża termin do złożenia apelacji do dnia 27.05.2026...&#10;&#10;## WYWOLANE_TERMINY&#10;- 2026-05-27 | apelacja | Termin do złożenia apelacji (KPK art. 445 § 1)&#10;..."></textarea>
          <div style="display:flex;gap:8px;margin-top:10px;flex-wrap:wrap">
            <button class="btn ghost" id="sk-imp-paste">Wklej ze schowka</button>
            <button class="btn ghost" id="sk-imp-parse">Parsuj i pokaż podgląd</button>
            <span id="sk-imp-status" style="margin-left:12px;font:400 var(--dn-fs-sm) system-ui;color:var(--text-3);flex:1"></span>
          </div>
          <div id="sk-imp-preview" style="margin-top:14px"></div>
        </div>
        <div class="sk-stage-foot">
          <button class="btn ghost" onclick="document.getElementById('sk-import-claude-modal').remove()">Anuluj</button>
          <button class="btn gold" id="sk-imp-apply" disabled>Zastosuj zmiany</button>
        </div>
      </div>`;
    document.body.appendChild(m);

    let parsed = null;

    document.getElementById('sk-imp-paste').onclick = async ()=>{
      try {
        const t = await navigator.clipboard.readText();
        document.getElementById('sk-imp-claude-text').value = t;
        document.getElementById('sk-imp-status').textContent = `Wklejono ${t.length} znaków`;
      } catch(e){ toast('Brak dostępu do schowka — wklej ręcznie (Ctrl+V)','warn'); }
    };

    document.getElementById('sk-imp-parse').onclick = ()=>{
      const txt = document.getElementById('sk-imp-claude-text').value;
      parsed = parseClaudeResponseForScan(txt);
      const sectionCount = Object.keys(parsed).length;
      document.getElementById('sk-imp-status').textContent = `Znaleziono ${sectionCount} sekcji: ${Object.keys(parsed).join(', ')}`;
      // Preview
      const preview = document.getElementById('sk-imp-preview');
      if(!sectionCount){
        preview.innerHTML = '<div class="crm-empty">Nie wykryto żadnej sekcji <code>## NAZWA</code>. Sprawdź format odpowiedzi.</div>';
        document.getElementById('sk-imp-apply').disabled = true;
        return;
      }
      preview.innerHTML = Object.entries(parsed).map(([name, body])=>{
        const lines = body.split('\n').slice(0, 5).join('\n');
        const more = body.split('\n').length > 5 ? `\n... (${body.split('\n').length-5} więcej linii)` : '';
        return `<div class="imp-sec"><div class="imp-sec-h">## ${esc(name)}</div><pre class="imp-sec-body">${esc(lines+more)}</pre></div>`;
      }).join('');
      document.getElementById('sk-imp-apply').disabled = false;
    };

    document.getElementById('sk-imp-apply').onclick = async ()=>{
      if(!parsed){ toast('Najpierw kliknij "Parsuj"','warn'); return; }
      const applied = [];
      const upload = SK_STATE.selected;
      const metaPatch = {};

      // 1. KLASYFIKACJA → metadane dokumentu
      if(parsed.KLASYFIKACJA){
        const cls = parsed.KLASYFIKACJA;
        const rodzaj = extractField(cls, 'Rodzaj pisma') || extractField(cls, 'Rodzaj');
        const nadawca = extractField(cls, 'Nadawca');
        const sygn = extractField(cls, 'Sygnatura');
        const dataDok = extractField(cls, 'Data sporządzenia') || extractField(cls, 'Data dokumentu') || extractField(cls, 'Data');
        // Mapowanie nadawcy → kategoria
        const nadawcaLower = (nadawca || '').toLowerCase();
        let kat = '';
        if(/s[aą]d/.test(nadawcaLower)) kat = 'sad';
        else if(/biegł/.test(nadawcaLower)) kat = 'bieg';
        else if(/przeciw|strona/.test(nadawcaLower)) kat = 'przeciw';
        else if(/protok/.test((rodzaj || '').toLowerCase())) kat = 'protok';
        if(kat) metaPatch['metadane.kategoria'] = kat;
        if(nadawca) metaPatch['metadane.organ'] = nadawca;
        if(sygn) metaPatch['metadane.sygnatura'] = sygn;
        if(dataDok && /\d{4}-\d{2}-\d{2}/.test(dataDok)){
          const dm = /(\d{4}-\d{2}-\d{2})/.exec(dataDok);
          if(dm) metaPatch['metadane.data_dokumentu'] = dm[1];
        }
        if(rodzaj){ metaPatch['metadane.nazwa_robocza'] = rodzaj + (sygn ? ' · '+sygn : '') + (dataDok ? ' · '+(dataDok.match(/\d{4}-\d{2}-\d{2}/)||[''])[0]:''); }
        applied.push('klasyfikacja → meta dokumentu');
      }

      // 2. STRESZCZENIE → opis
      if(parsed.STRESZCZENIE){
        metaPatch['metadane.opis'] = parsed.STRESZCZENIE;
        applied.push('streszczenie → opis dokumentu');
      }

      // Zastosuj meta dokumentu
      if(Object.keys(metaPatch).length){
        try { await apiPost('/api/skaner/upload/'+encodeURIComponent(upload.id)+'/meta', metaPatch); }
        catch(e){ toast('Błąd aktualizacji meta: '+e.message,'warn'); }
      }

      // 3. Jeśli dokument przypisany do sprawy — uzupełnij sprawę
      const caseId = upload.przypisanie && upload.przypisanie.sprawa_id;
      if(caseId){
        // 3a. WYWOLANE_TERMINY → terminy sprawy
        if(parsed.WYWOLANE_TERMINY){
          const lines = parseListLines(parsed.WYWOLANE_TERMINY);
          let cnt = 0;
          for(const line of lines){
            const parts = line.split('|').map(s=>s.trim());
            const entry = { data: parts[0]||'', rodzaj: parts[1]||'inne', opis: parts[2]||line };
            if(entry.data && /\d{4}-\d{2}-\d{2}/.test(entry.data)){
              try { await apiPost('/api/case/'+encodeURIComponent(caseId)+'/append/terminy', entry); cnt++; } catch(e){ window.__danacoUsterka && window.__danacoUsterka(e, 'hub-skaner.js:1505'); }
            }
          }
          if(cnt) applied.push(`terminy sprawy (${cnt})`);
        }
        // 3b. WPIS_DO_DZIENNIKA → dziennik sprawy
        if(parsed.WPIS_DO_DZIENNIKA){
          const lines = parseListLines(parsed.WPIS_DO_DZIENNIKA);
          let cnt = 0;
          for(const line of lines){
            const parts = line.split('|').map(s=>s.trim());
            const entry = { data: parts[0]||todayISO(), typ: parts[1]||'inne', opis: parts[2]||line, dokument_id: upload.przypisanie.dokument_id || '' };
            try { await apiPost('/api/case/'+encodeURIComponent(caseId)+'/append/dziennik', entry); cnt++; } catch(e){ window.__danacoUsterka && window.__danacoUsterka(e, 'hub-skaner.js:1517'); }
          }
          if(cnt) applied.push(`dziennik sprawy (${cnt})`);
        }
        // 3c. REKOMENDOWANE_DZIALANIA → todo
        if(parsed.REKOMENDOWANE_DZIALANIA){
          const lines = parseListLines(parsed.REKOMENDOWANE_DZIALANIA);
          let cnt = 0;
          for(const line of lines){
            // Próba wyciągnięcia deadline (YYYY-MM-DD) i priorytetu
            const dm = /(\d{4}-\d{2}-\d{2})/.exec(line);
            // \w nie pasuje do polskich znaków (ł, ś, ż) — używamy własnej klasy znaków
            const prioMatch = /(?:priorytet|prio)[:\s]+([a-ząęłńóśźż]+)/i.exec(line);
            let prio = prioMatch ? prioMatch[1].toLowerCase() : 'sredni';
            // Normalizacja: "średni" → "sredni" (bez polskich znaków w wartości)
            prio = prio.replace('ś', 's').replace('ż', 'z').replace('ł', 'l').replace('ó', 'o');
            // Mapowanie polskich → kanonicznych wartości
            if(prio.startsWith('wys')) prio = 'wysoki';
            else if(prio.startsWith('sre') || prio.startsWith('sr')) prio = 'sredni';
            else if(prio.startsWith('nis')) prio = 'niski';
            else prio = 'sredni';
            const entry = {
              tresc: line
                .replace(/\([^)]*deadline[^)]*\)/i, '')
                .replace(/\(\s*priorytet[:\s][^)]+\)/i, '')
                .replace(/(\d{4}-\d{2}-\d{2})/, '')
                .replace(/priorytet[:\s]+[a-ząęłńóśźż]+/i, '')
                .replace(/,\s*$/, '').trim(),
              deadline: dm ? dm[1] : '',
              priorytet: prio,
              zakonczone: false,
            };
            try { await apiPost('/api/case/'+encodeURIComponent(caseId)+'/append/todo', entry); cnt++; } catch(e){ window.__danacoUsterka && window.__danacoUsterka(e, 'hub-skaner.js:1549'); }
          }
          if(cnt) applied.push(`zadania sprawy (${cnt})`);
        }
        // 3d. RYZYKA → ryzyka sprawy
        if(parsed.RYZYKA){
          const lines = parseListLines(parsed.RYZYKA);
          let cnt = 0;
          for(const line of lines){
            const lm = /\[poziom:\s*(\w+)\]\s*(.*)/i.exec(line);
            const entry = { poziom: lm ? lm[1].toLowerCase() : 'średnie', opis: lm ? lm[2] : line };
            try { await apiPost('/api/case/'+encodeURIComponent(caseId)+'/append/ryzyka', entry); cnt++; } catch(e){ window.__danacoUsterka && window.__danacoUsterka(e, 'hub-skaner.js:1560'); }
          }
          if(cnt) applied.push(`ryzyka sprawy (${cnt})`);
        }
        // 3e. ORZECZNICTWO → orzecznictwo sprawy
        if(parsed.ORZECZNICTWO){
          const lines = parseListLines(parsed.ORZECZNICTWO);
          let cnt = 0;
          for(const line of lines){
            const parts = line.split('|').map(s=>s.trim());
            const entry = { sygnatura: parts[0]||'', sad: parts[1]||'', data: parts[2]||'', teza: parts[3]||parts[1]||'' };
            try { await apiPost('/api/case/'+encodeURIComponent(caseId)+'/append/orzecznictwo', entry); cnt++; } catch(e){ window.__danacoUsterka && window.__danacoUsterka(e, 'hub-skaner.js:1571'); }
          }
          if(cnt) applied.push(`orzecznictwo sprawy (${cnt})`);
        }
        // 3f. Log sesji Claude w sprawie
        try {
          await apiPost('/api/case/'+encodeURIComponent(caseId)+'/append/sesje_claude', {
            data: nowISO(), status: 'zaimportowano',
            zrodlo: 'skaner_upload', upload_id: upload.id,
            sekcje_zaimportowane: applied,
          });
        } catch(e){ window.__danacoUsterka && window.__danacoUsterka(e, 'hub-skaner.js:1582'); }
      }

      // Log sesji per upload (zawsze, niezależnie od przypisania do sprawy)
      try {
        const sesje = (upload.sesje_claude || []).slice();
        sesje.push({
          id: 'SC-'+Date.now(),
          data: nowISO(),
          status: 'wynik_zaimportowany',
          sekcje_zaimportowane: applied,
          sekcji_w_odpowiedzi: Object.keys(parsed).length,
          przekazane_do_sprawy: !!caseId,
          case_id: caseId || '',
        });
        // Złącz z meta uploadu (sesje_claude to ścieżka w metadane?)
        // Tutaj sesje_claude jest top-level (równolegle do metadane) — używamy /meta endpoint
        await apiPost('/api/skaner/upload/'+encodeURIComponent(upload.id)+'/meta', {sesje_claude: sesje});
      } catch(e){ window.__danacoUsterka && window.__danacoUsterka(e, 'hub-skaner.js:1600'); }

      // Toast + odśwież
      toast(`Zaimportowano: ${applied.join(', ') || '(brak akcji — sprawdź sekcje)'}`,'ok');
      m.remove();
      await skanerSelect(upload.id);
    };
  };

  window.skanerRotate = async function(deg){
    if(!SK_STATE.selected) return;
    try {
      const r = await apiPost('/api/skaner/upload/'+encodeURIComponent(SK_STATE.selected.id)+'/rotate', {degrees: deg});
      toast(`Obrócono ${deg}°`,'ok');
      // Force reload PDF preview (cache-bust przez timestamp)
      await skanerSelect(SK_STATE.selected.id);
    } catch(e){ toast('Błąd obrotu: '+e.message,'warn'); }
  };

  window.skanerRemovePagesPrompt = async function(){
    if(!SK_STATE.selected) return;
    const total = SK_STATE.selected.pages || 0;
    const input = prompt(`Podaj numery stron do usunięcia (1-${total}), oddzielone przecinkami (np. "1,3,5"):`);
    if(!input) return;
    const pages = input.split(',').map(s=>parseInt(s.trim(),10)-1).filter(n=>!isNaN(n) && n>=0);
    if(!pages.length) return;
    try {
      const r = await apiPost('/api/skaner/upload/'+encodeURIComponent(SK_STATE.selected.id)+'/remove-pages', {pages});
      toast(`Usunięto ${pages.length} stron, zostało ${r.pages_after}`,'ok');
      await skanerSelect(SK_STATE.selected.id);
    } catch(e){ toast('Błąd: '+e.message,'warn'); }
  };

  window.skanerMergeSelected = async function(){
    const ids = Array.from(SK_STATE.selectedIds);
    if(ids.length < 2){ toast('Zaznacz ≥2 pliki PDF do połączenia','warn'); return; }
    const name = prompt('Nazwa pliku wynikowego:', 'merged_'+todayISO()+'.pdf');
    if(!name) return;
    try {
      const r = await apiPost('/api/skaner/merge', {upload_ids: ids, output_name: name});
      toast(`Połączono ${ids.length} plików w nowy plik ${r.pages} stron`,'ok');
      SK_STATE.selectedIds.clear();
      await skanerRender();
      if(r.new_upload_id) await skanerSelect(r.new_upload_id);
    } catch(e){ toast('Błąd: '+e.message,'warn'); }
  };

  // ═════════════════════════════════════════════════════════════
  //  PRZYPISANIE DO SPRAWY (modal z listą)
  // ═════════════════════════════════════════════════════════════
  window.skanerAssignToCase = async function(){
    if(!SK_STATE.selected) return;
    const cases = window.__VAULT_BY_FOLDER ? Object.values(window.__VAULT_BY_FOLDER) : [];
    if(!cases.length){ toast('Brak spraw w vault','warn'); return; }
    let m = document.getElementById('sk-assign-modal');
    if(m) m.remove();
    m = document.createElement('div');
    m.id = 'sk-assign-modal';
    m.className = 'sk-stage-overlay';
    const srcExt = (SK_STATE.selected.ext || '').toLowerCase();
    const isPdfAlready = srcExt === '.pdf';
    const isImage = ['.jpg','.jpeg','.png','.tif','.tiff','.bmp','.webp'].includes(srcExt);

    // Stan modalu: aktualnie wybrana sprawa
    let selectedCaseId = '';

    function renderCaseList(query){
      const q = (query||'').toLowerCase().trim();
      const filtered = !q ? cases : cases.filter(c=>{
        const hay = [c.sygnatura, c.klient, c.folder, c.sad, c.organ, c.rodzaj].join(' ').toLowerCase();
        return hay.includes(q);
      });
      if(!filtered.length){
        return '<div class="sk-case-empty">Brak wyników dla "<strong>'+esc(q)+'</strong>"</div>';
      }
      return filtered.map(c=>{
        const cid = c.id || c.folder;
        const sygn = c.sygnatura && c.sygnatura.indexOf('uzupe')<0 ? c.sygnatura : '(brak sygnatury)';
        const klient = c.klient || c.folder || '—';
        const rodzaj = (c.rodzaj || '').split('·').pop().trim();
        const isSelected = cid === selectedCaseId;
        return `<button class="sk-case-row${isSelected?' selected':''}" data-cid="${esc(cid)}" type="button">
          <div class="sk-case-row-main">
            <div class="sk-case-row-sygn">${esc(sygn)}</div>
            <div class="sk-case-row-klient">${esc(klient)}</div>
          </div>
          ${rodzaj ? `<div class="sk-case-row-rodzaj">${esc(rodzaj)}</div>` : ''}
          ${isSelected ? '<div class="sk-case-row-check">✓</div>' : ''}
        </button>`;
      }).join('');
    }

    function rebindCaseRows(){
      const m2 = document.getElementById('sk-assign-modal');
      if(!m2) return;
      m2.querySelectorAll('.sk-case-row').forEach(btn=>{
        btn.onclick = ()=>{
          selectedCaseId = btn.dataset.cid;
          updateList();
          updateApplyButton();
        };
      });
    }
    function updateList(){
      const list = document.getElementById('sk-assign-list');
      const inp = document.getElementById('sk-assign-search');
      if(!list) return;
      list.innerHTML = renderCaseList(inp ? inp.value : '');
      rebindCaseRows();
    }
    function updateApplyButton(){
      const btn = document.getElementById('sk-assign-go');
      if(!btn) return;
      btn.disabled = !selectedCaseId;
      if(selectedCaseId){
        const c = cases.find(x => (x.id||x.folder) === selectedCaseId);
        const lab = c ? ((c.sygnatura && c.sygnatura.indexOf('uzupe')<0 ? c.sygnatura+' — ' : '') + (c.klient||'').slice(0,40)) : '';
        btn.textContent = '✓ Przypisz do: '+lab;
      } else {
        btn.textContent = 'Przypisz do sprawy';
      }
    }

    m.innerHTML = `
      <div class="sk-stage-card" style="max-width:680px">
        <div class="sk-stage-h">
          <div>
            <h2>Przypisz dokument do sprawy</h2>
            <div style="font:400 var(--dn-fs-sm) system-ui;color:var(--text-3);margin-top:3px">Wybierz docelową sprawę z listy. Plik zostanie skopiowany do folderu sprawy i dopisany do akt.</div>
          </div>
          <button class="crm-modal-x" onclick="document.getElementById('sk-assign-modal').remove()">✕</button>
        </div>
        <div class="sk-stage-body">
          <!-- Wyszukiwarka -->
          <div class="sk-assign-search-wrap">
            <span class="sk-assign-search-icon"></span>
            <input id="sk-assign-search" class="sk-assign-search" placeholder="Szukaj: sygnatura, klient, sąd, rodzaj sprawy…" autocomplete="off">
            <span class="sk-assign-count" id="sk-assign-count">${cases.length} spraw</span>
          </div>

          <!-- Lista spraw -->
          <div class="sk-case-list" id="sk-assign-list">${renderCaseList('')}</div>

          <!-- Opcje zapisu -->
          <div class="sk-fields" style="margin:18px 0 0;padding:16px 20px">
            <h4 class="sk-fields-h" style="margin-bottom:12px">Opcje zapisu</h4>
            <div class="sk-fields-grid">
              <label>
                <span>Nazwa pliku w folderze sprawy</span>
                <input id="sk-assign-rename" value="${esc(SK_STATE.selected.oryg_nazwa)}">
              </label>
              <label>
                <span>Format docelowy</span>
                <select id="sk-assign-format">
                  <option value="">Zachowaj oryginał (${esc(srcExt||'bez zmian')})</option>
                  ${isImage ? '<option value="pdf">Konwertuj na PDF</option>' : ''}
                  ${(isImage || isPdfAlready) ? '<option value="pdf_cover">PDF + strona tytułowa (metadane, OCR)</option>' : ''}
                </select>
              </label>
            </div>
            <div class="sk-fields-foot" style="padding-top:12px;margin-top:12px">
              <label class="sk-modal-checkbox">
                <input type="checkbox" id="sk-assign-keep">
                <span>Zachowaj kopię w repo skanera (poza przeniesieniem do sprawy)</span>
              </label>
            </div>
          </div>
        </div>
        <div class="sk-stage-foot">
          <button class="btn ghost" onclick="document.getElementById('sk-assign-modal').remove()">Anuluj</button>
          <button class="btn gold" id="sk-assign-go" disabled>Przypisz do sprawy</button>
        </div>
      </div>`;
    document.body.appendChild(m);

    // Bindings
    const search = document.getElementById('sk-assign-search');
    if(search){
      search.oninput = ()=>{
        updateList();
        const cnt = document.getElementById('sk-assign-count');
        if(cnt){
          const q = search.value.toLowerCase().trim();
          const n = q ? cases.filter(c=>[c.sygnatura,c.klient,c.folder,c.sad,c.organ,c.rodzaj].join(' ').toLowerCase().includes(q)).length : cases.length;
          cnt.textContent = n+' z '+cases.length;
        }
      };
      search.onkeydown = (ev)=>{
        if(ev.key === 'Enter'){
          const first = document.querySelector('#sk-assign-list .sk-case-row');
          if(first) first.click();
        } else if(ev.key === 'Escape'){
          document.getElementById('sk-assign-modal').remove();
        }
      };
      setTimeout(()=>search.focus(), 50);
    }
    rebindCaseRows();
    updateApplyButton();

    document.getElementById('sk-assign-go').onclick = async ()=>{
      if(!selectedCaseId){ toast('Wybierz sprawę z listy','warn'); return; }
      const rename = document.getElementById('sk-assign-rename').value;
      const keep = document.getElementById('sk-assign-keep').checked;
      const fmt = document.getElementById('sk-assign-format').value;
      try {
        const r = await apiPost('/api/skaner/upload/'+encodeURIComponent(SK_STATE.selected.id)+'/assign',
          {case_id: selectedCaseId, override_filename: rename, keep_in_repo: keep, convert_to: fmt});
        toast(`Przypisano jako ${r.dokument_id} w sprawie ${r.folder}`,'ok');
        m.remove();
        if(typeof window.__loadVaultFromServer === 'function'){
          const v = await window.__loadVaultFromServer();
          if(v && Array.isArray(v.cases)){
            const map = {};
            v.cases.forEach(c=>{ map[c.folder]=c; });
            window.__VAULT_BY_FOLDER = map;
          }
        }
        await skanerRender();
        SK_STATE.selected = null;
        skanerDraw();
      } catch(e){ toast('Błąd: '+e.message,'warn'); }
    };
  };

  window.skanerCreateNewCase = async function(){
    if(!SK_STATE.selected) return;
    const m = SK_STATE.selected.metadane || {};
    let modal = document.getElementById('sk-newcase-modal');
    if(modal) modal.remove();
    modal = document.createElement('div');
    modal.id = 'sk-newcase-modal';
    modal.style.cssText = 'position:fixed;inset:0;background:rgba(0,0,0,0.45);z-index:calc(var(--dn-warstwa-okno) + 9);display:flex;align-items:center;justify-content:center;padding:20px';
    modal.innerHTML = `
      <div class="crm-modal-card" style="max-width:560px">
        <div class="crm-modal-h"><h3>Utwórz nową sprawę z tego dokumentu</h3><button class="crm-modal-x" onclick="document.getElementById('sk-newcase-modal').remove()">✕</button></div>
        <div class="crm-modal-body">
          <div style="margin-bottom:12px;padding:10px 14px;background:var(--gold-ghost);border-radius:var(--dn-r-xs);font:400 var(--dn-fs-sm)/1.6 system-ui">Utworzy nowy folder w „Katalog spraw procesowych" i przeniesie tam plik. Nazwa folderu: <span class="mono">&lt;Strona&gt; - &lt;Sygnatura&gt; - &lt;Rodzaj&gt;</span></div>
          <label class="crm-field"><span>Strona / klient sprawy *</span><input id="sk-nc-klient" placeholder="np. Dariusz Naharnowicz" value=""></label>
          <label class="crm-field"><span>Sygnatura (jeśli nadana)</span><input id="sk-nc-sygnatura" value="${esc(m.sygnatura||'')}"></label>
          <label class="crm-field"><span>Sąd / organ</span><input id="sk-nc-sad" value="${esc(m.organ||'')}"></label>
          <label class="crm-field"><span>Rodzaj sprawy</span><input id="sk-nc-rodzaj" placeholder="np. Pozew o zapłatę"></label>
        </div>
        <div class="crm-modal-foot">
          <button class="btn ghost" onclick="document.getElementById('sk-newcase-modal').remove()">Anuluj</button>
          <button class="btn gold" id="sk-nc-go">Utwórz sprawę</button>
        </div>
      </div>`;
    document.body.appendChild(modal);
    document.getElementById('sk-nc-go').onclick = async ()=>{
      const klient = document.getElementById('sk-nc-klient').value.trim();
      if(!klient){ toast('Podaj nazwę strony','warn'); return; }
      const sygn = document.getElementById('sk-nc-sygnatura').value;
      const sad = document.getElementById('sk-nc-sad').value;
      const rodzaj = document.getElementById('sk-nc-rodzaj').value;
      try {
        const r = await apiPost('/api/skaner/upload/'+encodeURIComponent(SK_STATE.selected.id)+'/create-case',
          {klient, sygnatura: sygn, sad, rodzaj});
        toast(`Utworzono sprawę: ${r.folder} (${r.dokument_id})`,'ok');
        modal.remove();
        // Trigger reindex w tle żeby vault się odświeżył
        try { await fetch('/api/reindex',{method:'POST'}); } catch(e){ window.__danacoUsterka && window.__danacoUsterka(e, 'hub-skaner.js:1861'); }
        if(typeof window.__loadVaultFromServer === 'function'){
          const v = await window.__loadVaultFromServer();
          if(v && Array.isArray(v.cases)){
            const map = {};
            v.cases.forEach(c=>{ map[c.folder]=c; });
            window.__VAULT_BY_FOLDER = map;
          }
        }
        await skanerRender();
        SK_STATE.selected = null;
        skanerDraw();
      } catch(e){ toast('Błąd: '+e.message,'warn'); }
    };
  };

  // ═════════════════════════════════════════════════════════════
  //  AKCJE POMOCNICZE — termin / dziennik / todo z poziomu skanera
  // ═════════════════════════════════════════════════════════════
  function _resolveAssignedCase(){
    if(!SK_STATE.selected) return null;
    const a = SK_STATE.selected.przypisanie;
    if(!a){ toast('Najpierw przypisz dokument do sprawy','warn'); return null; }
    return a.sprawa_id;
  }

  window.skanerAddTerminFromDoc = function(){
    const cid = _resolveAssignedCase();
    if(!cid) return;
    // Wymuś aktywną sprawę i otwórz kalkulator
    if(typeof window.openCase === 'function') window.openCase(cid);
    setTimeout(()=>{
      if(typeof window.openKalkulatorTerminow === 'function') window.openKalkulatorTerminow();
    }, 200);
  };

  window.skanerAddDziennikFromDoc = async function(){
    const cid = _resolveAssignedCase();
    if(!cid) return;
    const m = SK_STATE.selected.metadane || {};
    const entry = {
      data: m.data_dokumentu || todayISO(),
      typ: m.kategoria === 'sad' ? 'pismo_odebrane' : 'inne',
      opis: 'Wczytano: ' + (m.nazwa_robocza || SK_STATE.selected.oryg_nazwa),
      dokument_id: SK_STATE.selected.przypisanie.dokument_id || '',
    };
    try {
      await apiPost('/api/case/'+encodeURIComponent(cid)+'/append/dziennik', entry);
      toast('Dodano wpis w dzienniku sprawy','ok');
    } catch(e){ toast('Błąd: '+e.message,'warn'); }
  };

  window.skanerAddTodoFromDoc = function(){
    const cid = _resolveAssignedCase();
    if(!cid) return;
    if(typeof window.openCase === 'function') window.openCase(cid);
    setTimeout(()=>{
      if(typeof window.crmAddTodo === 'function') window.crmAddTodo();
    }, 200);
  };

  // ═════════════════════════════════════════════════════════════
  //  STAGING MODAL — podgląd skanu, podział na pliki, edycja
  // ═════════════════════════════════════════════════════════════
  function stageOpenModal(){
    if(!SK_STATE.stageSession) return;
    // Inicjalizuj domyślny plik obejmujący wszystkie strony
    const allPages = SK_STATE.stageSession.pages.map(p=>p.n);
    SK_STATE.stageFiles = [{
      id: 'F-'+Date.now(),
      nazwa: 'skan_'+new Date().toISOString().slice(0,10),
      format: 'pdf',
      pages: allPages,
      sprawa_id: '',
      notatka: '',
      kategoria: 'wlasne',
    }];
    SK_STATE.stageDeletedPages = new Set();
    stageDraw();
  }

  function stageDraw(){
    let m = document.getElementById('sk-stage-modal');
    if(!m){
      m = document.createElement('div');
      m.id = 'sk-stage-modal';
      m.className = 'sk-stage-overlay';
      document.body.appendChild(m);
    }
    const ses = SK_STATE.stageSession;
    if(!ses){ m.remove(); return; }
    const cases = window.__VAULT_BY_FOLDER ? Object.values(window.__VAULT_BY_FOLDER) : [];
    const totalPages = ses.pages.length;
    const usedPages = new Set();
    SK_STATE.stageFiles.forEach(f => f.pages.forEach(p => usedPages.add(p)));
    const unassignedPages = ses.pages.filter(p => !usedPages.has(p.n) && !SK_STATE.stageDeletedPages.has(p.n));
    const deletedCount = SK_STATE.stageDeletedPages.size;

    m.innerHTML = `
      <div class="sk-stage-card">
        <div class="sk-stage-h">
          <div>
            <h2>Podgląd skanu · ${totalPages} stron</h2>
            <div style="font:400 var(--dn-fs-sm) system-ui;color:var(--text-3);margin-top:3px">
              ${SK_STATE.stageFiles.length} plik(ów) zdefiniowanych · ${unassignedPages.length} stron bez przypisania · ${deletedCount} usuniętych
            </div>
          </div>
          <button class="crm-modal-x" onclick="stageCancel()" title="Zamknij i odrzuć skan">✕</button>
        </div>

        <div class="sk-stage-body">
          <!-- Pasek narzędzi miniatur -->
          <div class="sk-stage-toolbar">
            <strong style="font:600 var(--dn-fs-base) system-ui">Miniatury stron</strong>
            <span style="margin-left:14px;font:400 var(--dn-fs-sm)/1.4 system-ui;color:var(--text-3)">Klik = zaznacz · podgląd · OCR · ↻ obrót · ⊘ usuń</span>
            <span style="flex:1"></span>
            ${(SK_STATE.stageSession.blank_pages||[]).length ? `<button class="btn ghost" onclick="stageDeleteAllBlanks()" title="Wykryto ${SK_STATE.stageSession.blank_pages.length} pustych stron — oznacz je do usunięcia">Wyklucz puste (${SK_STATE.stageSession.blank_pages.length})</button>` : ''}
            <button class="btn ghost" onclick="stageSelectAll()">Zaznacz wszystkie</button>
            <button class="btn ghost" onclick="stageRestoreDeleted()">↻ Przywróć usunięte</button>
          </div>

          <!-- Grid miniatur -->
          <div class="sk-thumbs-grid">
            ${ses.pages.map(p => renderThumb(p, usedPages)).join('')}
          </div>

          <!-- Definicja plików -->
          <div class="sk-files-section">
            <div class="sk-files-h">
              <strong style="font:500 var(--dn-fs-base) system-ui">Pliki do zapisania (${SK_STATE.stageFiles.length})</strong>
              <button class="btn gold sm" onclick="stageAddFile()">+ Nowy plik (z zaznaczonych stron)</button>
            </div>
            <div class="sk-files-list">
              ${SK_STATE.stageFiles.map((f,i) => renderStageFile(f, i, cases)).join('')}
              ${SK_STATE.stageFiles.length === 0 ? '<div class="crm-empty">Brak plików. Zaznacz strony i kliknij "+ Nowy plik".</div>' : ''}
            </div>
          </div>
        </div>

        <div class="sk-stage-foot">
          <button class="btn ghost" onclick="stageCancel()">Anuluj (odrzuć skan)</button>
          <button class="btn gold" onclick="stageSaveAll()" ${!SK_STATE.stageFiles.length ? 'disabled' : ''}>
            Zapisz wszystkie pliki (${SK_STATE.stageFiles.length})
          </button>
        </div>
      </div>
    `;
  }

  function renderThumb(p, usedPages){
    const isDeleted = SK_STATE.stageDeletedPages.has(p.n);
    const isUsed = usedPages.has(p.n);
    const isSelected = (SK_STATE.stageSelectedThumbs||new Set()).has(p.n);
    const isBlank = !!p.blank_detected;
    const cls = ['sk-thumb'];
    if(isDeleted) cls.push('deleted');
    if(isUsed) cls.push('used');
    if(isSelected) cls.push('selected');
    if(isBlank) cls.push('blank');
    const sid = SK_STATE.stageSession.session_id;
    const cacheBust = SK_STATE.stageThumbVersion ? `?v=${SK_STATE.stageThumbVersion[p.n]||0}` : '';
    const thumbUrl = p.thumb ? `/api/skaner/stage/${encodeURIComponent(sid)}/page/${encodeURIComponent(p.thumb)}${cacheBust}` : '';
    return `
      <div class="${cls.join(' ')}" onclick="stageToggleThumb(${p.n})" draggable="true"
           ondragstart="stageDragStart(event, ${p.n})"
           ondragover="stageDragOver(event)"
           ondragleave="stageDragLeave(event)"
           ondrop="stageDrop(event, ${p.n})"
           ondragend="stageDragEnd(event)">
        <div class="sk-thumb-num">${p.n}</div>
        ${thumbUrl ? `<img src="${thumbUrl}" alt="strona ${p.n}" draggable="false">` : '<div class="sk-thumb-noimg">?</div>'}
        <div class="sk-thumb-actions">
          <button title="Podgląd pełny" onclick="event.stopPropagation();stagePreviewPage(${p.n})"><svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="11" cy="11" r="8"/><line x1="21" y1="21" x2="16.65" y2="16.65"/></svg></button>
          <button title="OCR podgląd" onclick="event.stopPropagation();stageOCRPage(${p.n})"><svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/><line x1="16" y1="13" x2="8" y2="13"/><line x1="16" y1="17" x2="8" y2="17"/></svg></button>
          <button title="Obróć -90°" onclick="event.stopPropagation();stageRotatePage(${p.n}, -90)">↺</button>
          <button title="Obróć +90°" onclick="event.stopPropagation();stageRotatePage(${p.n}, 90)">↻</button>
          <button title="${isDeleted?'Przywróć':'Usuń (oznacz)'}" onclick="event.stopPropagation();stageDeletePage(${p.n})">${isDeleted?'↻':'⊘'}</button>
        </div>
        ${isUsed && !isDeleted ? '<div class="sk-thumb-badge sk-thumb-badge-ok">✓</div>' : ''}
        ${isBlank && !isDeleted ? '<div class="sk-thumb-badge sk-thumb-badge-blank" title="Wykryto jako pusta strona">pusta</div>' : ''}
      </div>
    `;
  }

  // ─── Drag&drop reorder stron w stagingu ─────────────────────
  window.stageDragStart = function(ev, n){
    SK_STATE.stageDragFrom = n;
    ev.dataTransfer.effectAllowed = 'move';
    ev.dataTransfer.setData('text/plain', String(n));
    ev.target.style.opacity = '0.5';
  };
  window.stageDragOver = function(ev){
    ev.preventDefault();
    ev.dataTransfer.dropEffect = 'move';
    ev.currentTarget.classList.add('drag-over');
  };
  window.stageDragLeave = function(ev){
    ev.currentTarget.classList.remove('drag-over');
  };
  window.stageDrop = function(ev, n){
    ev.preventDefault();
    ev.currentTarget.classList.remove('drag-over');
    const fromN = SK_STATE.stageDragFrom;
    if(!fromN || fromN === n) return;
    // Przenieś stronę fromN przed/za n (zależnie od pozycji)
    const pages = SK_STATE.stageSession.pages;
    const fromIdx = pages.findIndex(p => p.n === fromN);
    const toIdx = pages.findIndex(p => p.n === n);
    if(fromIdx < 0 || toIdx < 0) return;
    const [moved] = pages.splice(fromIdx, 1);
    pages.splice(toIdx, 0, moved);
    SK_STATE.stageDragFrom = null;
    stageDraw();
    toast(`Strona ${fromN} przeniesiona`, 'ok');
  };
  window.stageDragEnd = function(ev){
    ev.target.style.opacity = '';
    document.querySelectorAll('.sk-thumb.drag-over').forEach(t => t.classList.remove('drag-over'));
    SK_STATE.stageDragFrom = null;
  };

  // Stan cache-bust dla miniatur (po obrocie strony)
  if(!SK_STATE.stageThumbVersion) SK_STATE.stageThumbVersion = {};

  function renderStageFile(f, idx, cases){
    const allPages = SK_STATE.stageSession.pages.map(p=>p.n).filter(n=>!SK_STATE.stageDeletedPages.has(n));
    return `
      <div class="sk-file-card">
        <div class="sk-file-h">
          <input type="text" value="${esc(f.nazwa)}" placeholder="nazwa pliku"
                 onchange="stageUpdateFile(${idx}, 'nazwa', this.value)" class="sk-file-name">
          <button class="nc-del" onclick="stageRemoveFile(${idx})" title="Usuń ten plik z listy">×</button>
        </div>
        <div class="sk-file-grid">
          <label>
            <span>Format</span>
            <select onchange="stageUpdateFile(${idx}, 'format', this.value)">
              <option value="pdf"${f.format==='pdf'?' selected':''}>PDF (wielostronicowy)</option>
              <option value="docx"${f.format==='docx'?' selected':''}>DOCX (z notatką + miejsce na OCR)</option>
              <option value="jpg"${f.format==='jpg'?' selected':''}>JPG</option>
              <option value="png"${f.format==='png'?' selected':''}>PNG</option>
              <option value="tiff"${f.format==='tiff'?' selected':''}>TIFF (multi-page)</option>
            </select>
          </label>
          <label>
            <span>Kategoria</span>
            <select onchange="stageUpdateFile(${idx}, 'kategoria', this.value)">
              ${KATEGORIE_OPTS.map(([k,lab])=>`<option value="${k}"${f.kategoria===k?' selected':''}>${esc(lab)}</option>`).join('')}
            </select>
          </label>
          <label style="grid-column:span 2">
            <span>Przypisz do sprawy (opcjonalnie)</span>
            <select onchange="stageUpdateFile(${idx}, 'sprawa_id', this.value)">
              <option value="">— zostaw w repo skanera —</option>
              ${cases.map(c=>{
                const sygn = c.sygnatura && c.sygnatura.indexOf('uzupe')<0 ? c.sygnatura+' — ' : '';
                return `<option value="${esc(c.id||c.folder)}"${f.sprawa_id===(c.id||c.folder)?' selected':''}>${esc(sygn+(c.klient||c.folder||'').slice(0,50))}</option>`;
              }).join('')}
            </select>
          </label>
          <label style="grid-column:span 2">
            <span>Notatka / opis</span>
            <textarea rows="2" onchange="stageUpdateFile(${idx}, 'notatka', this.value)" placeholder="np. doręczenie postanowienia 2026-05-20">${esc(f.notatka)}</textarea>
          </label>
        </div>
        <div class="sk-file-pages">
          <strong style="font:500 var(--dn-fs-xs) system-ui;color:var(--text-3);text-transform:uppercase;letter-spacing:0.04em">Strony w tym pliku (${f.pages.length}):</strong>
          <div class="sk-file-pages-list">
            ${f.pages.length
              ? f.pages.map(pn=>`<span class="sk-page-chip">${pn} <button onclick="stageRemovePageFromFile(${idx}, ${pn})" title="Usuń z tego pliku">×</button></span>`).join('')
              : '<span style="color:var(--text-4);font:400 var(--dn-fs-sm) system-ui">Zaznacz strony w miniaturach i kliknij "+ Dodaj zaznaczone do tego pliku"</span>'
            }
          </div>
          <div style="margin-top:6px">
            <button class="btn ghost sm" onclick="stageAddSelectedToFile(${idx})">+ Dodaj zaznaczone strony</button>
            <button class="btn ghost sm" onclick="stageClearFilePages(${idx})">Wyczyść strony</button>
          </div>
        </div>
      </div>
    `;
  }

  // Stan zaznaczeń miniatur (Set numerów stron)
  if(!SK_STATE.stageSelectedThumbs) SK_STATE.stageSelectedThumbs = new Set();

  window.stageToggleThumb = function(n){
    if(SK_STATE.stageDeletedPages.has(n)) return;
    if(SK_STATE.stageSelectedThumbs.has(n)) SK_STATE.stageSelectedThumbs.delete(n);
    else SK_STATE.stageSelectedThumbs.add(n);
    stageDraw();
  };

  window.stageSelectAll = function(){
    SK_STATE.stageSession.pages.forEach(p=>{
      if(!SK_STATE.stageDeletedPages.has(p.n)) SK_STATE.stageSelectedThumbs.add(p.n);
    });
    stageDraw();
  };

  window.stageDeletePage = function(n){
    if(SK_STATE.stageDeletedPages.has(n)){
      SK_STATE.stageDeletedPages.delete(n);
    } else {
      SK_STATE.stageDeletedPages.add(n);
      // Usuń z wszystkich plików
      SK_STATE.stageFiles.forEach(f => { f.pages = f.pages.filter(p=>p!==n); });
      SK_STATE.stageSelectedThumbs.delete(n);
    }
    stageDraw();
  };

  window.stageRestoreDeleted = function(){
    SK_STATE.stageDeletedPages.clear();
    stageDraw();
  };

  window.stageMovePage = function(n, dir){
    const pages = SK_STATE.stageSession.pages;
    const idx = pages.findIndex(p=>p.n===n);
    if(idx<0) return;
    const newIdx = idx + dir;
    if(newIdx<0 || newIdx>=pages.length) return;
    // Swap (reorganizacja kolejności wyświetlania — n numery zostają jako etykiety)
    [pages[idx], pages[newIdx]] = [pages[newIdx], pages[idx]];
    stageDraw();
  };

  window.stagePreviewPage = function(n){
    const p = SK_STATE.stageSession.pages.find(x=>x.n===n);
    if(!p) return;
    const sid = SK_STATE.stageSession.session_id;
    const url = `/api/skaner/stage/${encodeURIComponent(sid)}/page/${encodeURIComponent(p.filename)}`;
    window.open(url, '_blank');
  };

  window.stageRotatePage = async function(n, deg){
    const p = SK_STATE.stageSession.pages.find(x=>x.n===n);
    if(!p) return;
    const sid = SK_STATE.stageSession.session_id;
    try {
      const r = await fetch(`/api/skaner/stage/${encodeURIComponent(sid)}/page/${encodeURIComponent(p.filename)}/rotate`, {
        method:'POST', headers:{'Content-Type':'application/json'},
        body: JSON.stringify({degrees: deg})
      });
      const data = await r.json();
      if(!r.ok || !data.success){ toast('Obrót nieudany: '+(data.error||'?'),'warn'); return; }
      // Cache-bust miniatury (force reload)
      SK_STATE.stageThumbVersion[n] = (SK_STATE.stageThumbVersion[n]||0) + 1;
      stageDraw();
    } catch(e){ toast('Błąd: '+e.message,'warn'); }
  };

  window.stageOCRPage = async function(n){
    const p = SK_STATE.stageSession.pages.find(x=>x.n===n);
    if(!p){ console.warn('[stage OCR] brak strony', n); return; }
    const sid = SK_STATE.stageSession.session_id;
    console.debug('[stage OCR] start', {n, sid, filename: p.filename});
    toast(`OCR strony ${n}... to może potrwać 5-30 sek`,'ok');
    try {
      const r = await fetch(`/api/skaner/stage/${encodeURIComponent(sid)}/page/${encodeURIComponent(p.filename)}/ocr`, {
        method:'POST', headers:{'Content-Type':'application/json'},
        body: JSON.stringify({lang: 'pol+eng'})
      });
      const data = await r.json().catch(e => ({success:false, error:'JSON parse: '+e.message}));
      console.debug('[stage OCR] response:', {ok: r.ok, status: r.status, data});
      if(!r.ok){
        toast('OCR HTTP '+r.status+': '+(data.error||'?'),'warn');
        return;
      }
      if(!data.success){
        toast('OCR nieudany: '+(data.error||'?'),'warn');
        return;
      }
      const txt = data.text || '';
      console.debug('[stage OCR] tekst length:', txt.length);
      if(txt.length === 0){
        toast(`OCR strony ${n} uruchomił się, ale NIE znalazł żadnego tekstu (możliwy pusty/szumowy skan)`,'warn');
      } else {
        toast(`OCR strony ${n} OK: ${txt.length} znaków`,'ok');
      }
      // Zawsze pokazuj modal (nawet z pustym wynikiem) — user wie że OCR działał
      stageShowOCRPreview(n, txt);
    } catch(e){
      console.error('[stage OCR] exception:', e);
      toast('Błąd OCR: '+e.message,'warn');
    }
  };

  function stageShowOCRPreview(n, text){
    let m = document.getElementById('sk-ocr-preview-modal');
    if(m) m.remove();
    m = document.createElement('div');
    m.id = 'sk-ocr-preview-modal';
    m.style.cssText = 'position:fixed;inset:0;background:rgba(0,0,0,0.55);z-index:calc(var(--dn-warstwa-dymek) + 2);display:flex;align-items:center;justify-content:center;padding:20px';
    m.onclick = (ev)=>{ if(ev.target===m) m.remove(); };
    m.innerHTML = `
      <div class="crm-modal-card" style="max-width:780px;max-height:80vh;display:flex;flex-direction:column">
        <div class="crm-modal-h">
          <h3>OCR podgląd — strona ${n}</h3>
          <button class="crm-modal-x" onclick="document.getElementById('sk-ocr-preview-modal').remove()">✕</button>
        </div>
        <div class="crm-modal-body" style="flex:1;overflow-y:auto">
          <textarea readonly style="width:100%;height:55vh;font:400 var(--dn-fs-base)/1.55 'JetBrains Mono',monospace;padding:14px;border:1px solid var(--border);border-radius:var(--dn-r-sm);background:var(--surface);color:var(--text)">${esc(text||'(brak rozpoznanego tekstu)')}</textarea>
        </div>
        <div class="crm-modal-foot">
          <button class="btn ghost" onclick="navigator.clipboard.writeText(${JSON.stringify(text||'')}).then(()=>window.toast?window.toast('Skopiowano','ok'):0)">Kopiuj tekst</button>
          <button class="btn gold" onclick="document.getElementById('sk-ocr-preview-modal').remove()">Zamknij</button>
        </div>
      </div>
    `;
    document.body.appendChild(m);
  }

  window.stageDeleteAllBlanks = function(){
    const blanks = SK_STATE.stageSession.pages.filter(p=>p.blank_detected).map(p=>p.n);
    if(!blanks.length){ toast('Nie wykryto pustych stron','ok'); return; }
    blanks.forEach(n=>{
      SK_STATE.stageDeletedPages.add(n);
      SK_STATE.stageFiles.forEach(f => { f.pages = f.pages.filter(p=>p!==n); });
    });
    toast(`Oznaczono ${blanks.length} pustych stron jako usunięte (można cofnąć ↻ Przywróć)`,'ok');
    stageDraw();
  };

  window.stageAddFile = function(){
    const sel = Array.from(SK_STATE.stageSelectedThumbs);
    const pages = sel.length ? sel : [];
    const n = SK_STATE.stageFiles.length + 1;
    SK_STATE.stageFiles.push({
      id: 'F-'+Date.now(),
      nazwa: 'skan_'+new Date().toISOString().slice(0,10)+'_'+n,
      format: 'pdf',
      pages: pages,
      sprawa_id: '',
      notatka: '',
      kategoria: 'wlasne',
    });
    SK_STATE.stageSelectedThumbs.clear();
    stageDraw();
  };

  window.stageRemoveFile = function(idx){
    SK_STATE.stageFiles.splice(idx, 1);
    stageDraw();
  };

  window.stageUpdateFile = function(idx, key, value){
    if(SK_STATE.stageFiles[idx]){
      SK_STATE.stageFiles[idx][key] = value;
    }
  };

  window.stageAddSelectedToFile = function(idx){
    const sel = Array.from(SK_STATE.stageSelectedThumbs);
    if(!sel.length){ toast('Najpierw zaznacz strony w miniaturach','warn'); return; }
    const f = SK_STATE.stageFiles[idx];
    if(!f) return;
    sel.forEach(n=>{ if(!f.pages.includes(n)) f.pages.push(n); });
    f.pages.sort((a,b)=>a-b);
    SK_STATE.stageSelectedThumbs.clear();
    stageDraw();
  };

  window.stageClearFilePages = function(idx){
    if(SK_STATE.stageFiles[idx]) SK_STATE.stageFiles[idx].pages = [];
    stageDraw();
  };

  window.stageRemovePageFromFile = function(idx, n){
    const f = SK_STATE.stageFiles[idx];
    if(!f) return;
    f.pages = f.pages.filter(p=>p!==n);
    stageDraw();
  };

  window.stageCancel = async function(){
    if(!SK_STATE.stageSession) return;
    if(!confirm('Odrzucić zeskanowane strony? Pliki tymczasowe zostaną skasowane.')) return;
    const sid = SK_STATE.stageSession.session_id;
    try { await fetch('/api/skaner/stage/'+encodeURIComponent(sid), {method:'DELETE'}); } catch(e){ window.__danacoUsterka && window.__danacoUsterka(e, 'hub-skaner.js:2340'); }
    SK_STATE.stageSession = null;
    SK_STATE.stageFiles = [];
    SK_STATE.stageSelectedThumbs.clear();
    SK_STATE.stageDeletedPages.clear();
    const m = document.getElementById('sk-stage-modal');
    if(m) m.remove();
    toast('Anulowano','warn');
  };

  window.stageSaveAll = async function(){
    if(!SK_STATE.stageFiles.length){ toast('Brak plików','warn'); return; }
    // Walidacja
    const empty = SK_STATE.stageFiles.find(f => !f.pages.length);
    if(empty){ toast('Plik "'+empty.nazwa+'" nie ma przypisanych stron','warn'); return; }
    const sid = SK_STATE.stageSession.session_id;
    toast(`Zapisuję ${SK_STATE.stageFiles.length} plików...`,'ok');
    try {
      const r = await fetch('/api/skaner/stage/'+encodeURIComponent(sid)+'/save', {
        method:'POST', headers:{'Content-Type':'application/json'},
        body: JSON.stringify({groups: SK_STATE.stageFiles})
      });
      const data = await r.json();
      if(!r.ok || !data.success){
        toast('Błąd zapisu: '+(data.error||'?'),'warn');
        return;
      }
      const att = (data.attached_to_cases||[]).length;
      toast(`Zapisano ${data.created.length} plików${att?', przypisano '+att+' do spraw':''}`,'ok');
      SK_STATE.stageSession = null;
      SK_STATE.stageFiles = [];
      SK_STATE.stageSelectedThumbs.clear();
      SK_STATE.stageDeletedPages.clear();
      const m = document.getElementById('sk-stage-modal');
      if(m) m.remove();
      // Reload vault jeśli były przypisania
      if(att && typeof window.__loadVaultFromServer === 'function'){
        const v = await window.__loadVaultFromServer();
        if(v && Array.isArray(v.cases)){
          const map = {};
          v.cases.forEach(c=>{ map[c.folder]=c; });
          window.__VAULT_BY_FOLDER = map;
        }
      }
      await skanerRender();
      // Otwórz pierwszy zapisany plik w detail panelu
      if(data.created.length && data.created[0].upload_id){
        await skanerSelect(data.created[0].upload_id);
      }
    } catch(e){
      toast('Błąd: '+e.message,'warn');
    }
  };

  // ═════════════════════════════════════════════════════════════
  //  STYLE
  // ═════════════════════════════════════════════════════════════
  function injectStyles(){
    if(document.getElementById('sk-styles')) return;
    const s = document.createElement('style');
    s.id = 'sk-styles';
    s.textContent = `
      .sk-scanner-panel{background:linear-gradient(180deg,var(--card),var(--surface));border:1px solid var(--gold);border-radius:var(--dn-r-md);padding:18px 20px;margin-bottom:16px;box-shadow:0 2px 12px rgba(181,161,124,0.10)}
      .sk-scanner-panel.disabled{border-color:var(--border);background:var(--surface);box-shadow:none}
      .sk-scanner-h{display:flex;justify-content:space-between;align-items:center;margin-bottom:14px;font:500 var(--dn-fs-base) system-ui;color:var(--text)}
      .sk-scan-grid{display:grid;grid-template-columns:repeat(3,1fr);gap:10px 14px;margin-bottom:14px}
      @media(max-width:900px){.sk-scan-grid{grid-template-columns:repeat(2,1fr)}}
      @media(max-width:600px){.sk-scan-grid{grid-template-columns:1fr}}
      .sk-scan-fld{display:flex;flex-direction:column;gap:3px}
      .sk-scan-fld > span:first-child{font:500 var(--dn-fs-xs)/1.4 system-ui;color:var(--text-3);text-transform:uppercase;letter-spacing:0.05em}
      .sk-scan-fld select, .sk-scan-fld input[type="number"]{padding:6px 10px;border:1px solid var(--border);border-radius:var(--dn-r-xs);font:400 var(--dn-fs-base) system-ui;background:var(--card);color:var(--text);font-family:inherit}
      .sk-scan-fld input[type="range"]{width:100%;accent-color:var(--gold)}
      .sk-scan-fld > span:first-child{display:flex;align-items:center;justify-content:space-between;gap:8px}
      .sk-scan-range-val{font:600 var(--dn-fs-sm) 'JetBrains Mono',Consolas,monospace;color:var(--gold-dark);background:var(--gold-ghost);padding:1px 8px;border-radius:var(--dn-r-md);letter-spacing:0;text-transform:none}
      .sk-scan-val{font:500 var(--dn-fs-xs) 'JetBrains Mono',monospace;color:var(--gold-dark);text-align:right;margin-top:-2px}
      .sk-scan-check{flex-direction:row !important;align-items:center;gap:8px;grid-column:span 3;cursor:pointer;margin-top:4px}
      @media(max-width:900px){.sk-scan-check{grid-column:span 2}}
      @media(max-width:600px){.sk-scan-check{grid-column:span 1}}
      .sk-scan-check span{text-transform:none !important;letter-spacing:0 !important;font:500 var(--dn-fs-base) system-ui !important;color:var(--text) !important}
      .sk-scan-actions{display:flex;gap:10px;align-items:center;padding-top:14px;border-top:1px solid var(--border-subtle);flex-wrap:wrap}

      .sk-caps-bar{padding:14px 18px;background:var(--surface);border:1px solid var(--border);border-radius:var(--dn-r-md);margin-bottom:18px}
      .sk-caps-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(220px,1fr));gap:14px 22px}
      .sk-caps-group-lab{font:700 var(--dn-fs-xs)/1.4 system-ui;color:var(--gold-dark);text-transform:uppercase;letter-spacing:0.1em;margin-bottom:6px;padding-bottom:4px;border-bottom:1px dashed var(--border-subtle)}
      .sk-caps-group-items{display:flex;flex-direction:column;gap:5px}
      .sk-caps-item{display:flex;align-items:center;gap:8px;font:500 var(--dn-fs-sm) system-ui;color:var(--text-2)}
      .sk-caps-dot{display:inline-block;width:9px;height:9px;border-radius:50%;flex-shrink:0;box-shadow:0 0 0 2px var(--card)}
      .sk-caps-hints{margin-top:12px;padding-top:12px;border-top:1px solid var(--border-subtle)}
      .sk-caps-hints summary{cursor:pointer;font:600 var(--dn-fs-sm) system-ui;color:var(--gold-dark);user-select:none}
      .sk-caps-hints-body{margin-top:10px;padding:12px 16px;background:var(--card);border:1px solid var(--border-subtle);border-radius:var(--dn-r-sm);font:400 var(--dn-fs-sm)/1.6 system-ui;color:var(--text-2)}
      .sk-hint{margin:3px 0}
      .sk-hint code{background:var(--gold-ghost);padding:2px 8px;border-radius:var(--dn-r-xs);font:500 var(--dn-fs-xs) 'JetBrains Mono',Consolas,monospace;color:var(--gold-dark)}

      .sk-dropzone{border:2px dashed var(--gold);border-radius:var(--dn-r-md);padding:36px 24px;text-align:center;cursor:pointer;transition: background-color 0.2s, border-color 0.2s, color 0.2s, box-shadow 0.2s, opacity 0.2s, transform 0.2s, filter 0.2s;background:var(--card);margin-bottom:14px}
      .sk-dropzone:hover, .sk-dropzone.dragover{background:var(--gold-ghost);border-color:var(--gold-dark);transform:scale(1.005)}
      .sk-dropzone-icon{font-size:var(--dn-fs-3xl);color:var(--gold-dark);margin-bottom:8px}
      .sk-dropzone-title{font:500 var(--dn-fs-md)/1.4 system-ui;color:var(--text);margin-bottom:4px}
      .sk-dropzone-sub{font:400 var(--dn-fs-sm) system-ui;color:var(--text-3)}

      .sk-toolbar{display:flex;align-items:center;gap:10px;padding:14px 18px;background:var(--card);border:1px solid var(--border);border-radius:var(--dn-r-md);margin-bottom:18px;flex-wrap:wrap}
      .sk-toolbar-toggle{display:inline-flex;align-items:center;gap:6px;padding:4px 12px;background:var(--surface);border:1px solid var(--border-subtle);border-radius:var(--dn-r-lg);cursor:pointer;font:500 var(--dn-fs-sm) system-ui;color:var(--text-2);margin-left:6px}
      .sk-toolbar-toggle input{cursor:pointer;accent-color:var(--gold-dark)}
      .sk-toolbar-toggle:has(input:checked){background:var(--gold-ghost);border-color:var(--gold);color:var(--gold-dark)}
      .sk-btn-danger{color:var(--red) !important;border-color:rgba(160,64,64,0.30) !important}
      .sk-btn-danger:hover{border-color:var(--red) !important;background:rgba(160,64,64,0.05) !important;color:var(--red) !important}

      .sk-layout{display:grid;grid-template-columns:360px 1fr;gap:16px;align-items:stretch}
      @media(max-width:1100px){.sk-layout{grid-template-columns:1fr}}

      /* Nagłówki kart — IDENTYCZNY styl jak .sk-scanner-h (system-ui bold, czarny),
         żeby cała sekcja była spójna z "Skanowanie ze sprzętu". Bez border-bottom
         — separator wizualny daje padding samego nagłówka. */
      .sk-card-h{margin:0 !important;padding:16px 18px;border-bottom:none !important}
      .sk-card-h-sub{font-weight:400;color:var(--text-3);font-size:var(--dn-fs-base)}

      .sk-list{background:var(--card);border:1px solid var(--border);border-radius:var(--dn-r-md);max-height:880px;display:flex;flex-direction:column;overflow:hidden}
      .sk-list-body{padding:8px;overflow-y:auto;flex:1}

      /* Filter bar w liście */
      .sk-list-filters{padding:10px 12px;background:var(--surface);border-bottom:1px solid var(--border-subtle);display:flex;flex-direction:column;gap:8px}
      .sk-list-search-wrap{position:relative}
      .sk-list-search-icon{position:absolute;left:10px;top:50%;transform:translateY(-50%);font-size:var(--dn-fs-sm);color:var(--text-3);pointer-events:none}
      .sk-list-search{width:100%;padding:7px 10px 7px 30px;border:1px solid var(--border);border-radius:var(--dn-r-xs);font:400 var(--dn-fs-base) system-ui;color:var(--text);background:var(--card);font-family:inherit}
      .sk-list-search:focus{outline:none;border-color:var(--gold);box-shadow:0 0 0 2px var(--gold-ghost)}
      .sk-list-chips{display:flex;flex-wrap:wrap;gap:4px;align-items:center}
      .sk-list-chips select{padding:4px 8px;border:1px solid var(--border);border-radius:var(--dn-r-lg);font:500 var(--dn-fs-xs) system-ui;background:var(--card);color:var(--text-2);font-family:inherit;cursor:pointer;flex:1;min-width:90px}
      .sk-list-chips select:focus{outline:none;border-color:var(--gold)}
      .sk-chip-clear{background:none;border:1px solid var(--border);border-radius:50%;width:22px;height:22px;font-size:var(--dn-fs-xs);color:var(--text-3);cursor:pointer;display:flex;align-items:center;justify-content:center;padding:0;flex-shrink:0}
      .sk-chip-clear:hover{border-color:var(--red);color:var(--red)}
      .sk-list-stats{font:400 var(--dn-fs-xs) system-ui;color:var(--text-3)}

      /* Empty state */
      .sk-empty-state{padding:48px 24px;text-align:center}
      .sk-empty-icon{font-size:var(--dn-fs-display);margin-bottom:14px;opacity:0.6}
      .sk-empty-title{font:500 var(--dn-fs-lg)/1.3 'Cormorant Garamond',Georgia,serif;color:var(--text);margin-bottom:8px}
      .sk-empty-desc{font:400 var(--dn-fs-base)/1.6 system-ui;color:var(--text-3);max-width:280px;margin:0 auto}
      .sk-card{display:flex;gap:6px;padding:8px;margin-bottom:4px;border:1px solid transparent;border-radius:var(--dn-r-xs);cursor:pointer;transition: background-color 0.15s, border-color 0.15s, color 0.15s, box-shadow 0.15s, opacity 0.15s, transform 0.15s, filter 0.15s}
      .sk-card:hover{background:var(--hover)}
      .sk-card.selected{background:var(--gold-ghost);border-color:var(--gold)}
      .sk-card-body{display:flex;gap:10px;flex:1;min-width:0}
      .sk-card-icon{flex-shrink:0;color:var(--gold-dark,#7a5c1e);display:flex;align-items:center}
      .sk-card-info{flex:1;min-width:0}
      .sk-card-name{font:500 var(--dn-fs-base)/1.3 system-ui;color:var(--text);overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
      .sk-card-meta{font:400 var(--dn-fs-xs) system-ui;color:var(--text-3);margin-top:2px}
      .sk-check input{cursor:pointer}

      .sk-detail{background:var(--card);border:1px solid var(--border);border-radius:var(--dn-r-md);overflow:hidden;display:flex;flex-direction:column}
      .sk-detail-body{padding:24px;overflow-y:auto;flex:1}
      .sk-detail-h{display:flex;justify-content:space-between;align-items:flex-start;gap:14px;margin-bottom:18px}
      .sk-preview{margin-bottom:18px}

      /* Pasek narzędzi — 2 grupy: Akcje + Eksport */
      .sk-tools{display:flex;flex-wrap:wrap;gap:18px;padding:14px 18px;background:var(--surface);border:1px solid var(--border-subtle);border-radius:var(--dn-r-md);margin-bottom:20px;align-items:center;justify-content:space-between}
      .sk-tools-group{display:flex;flex-wrap:wrap;gap:8px;align-items:center}
      .sk-tools-lab{font:600 var(--dn-fs-xs)/1.4 system-ui;color:var(--text-3);text-transform:uppercase;letter-spacing:0.08em;margin-right:4px}

      /* Sekcje formularzowe */
      .sk-fields{margin-bottom:18px;padding:18px 22px;background:var(--card);border:1px solid var(--border);border-radius:var(--dn-r-md);box-shadow:var(--sh-1,0 1px 2px rgba(0,0,0,0.03))}
      .sk-fields-h{display:flex;align-items:center;justify-content:space-between;gap:12px;font:500 var(--dn-fs-lg)/1.3 'Cormorant Garamond',Georgia,serif;color:var(--text);margin:0 0 14px;padding-bottom:10px;border-bottom:1px solid var(--border-subtle)}
      .sk-fields-h .sk-fields-sub{font:400 var(--dn-fs-sm) system-ui;color:var(--text-3);font-weight:400;text-transform:none;letter-spacing:0}
      .sk-fields-grid{display:grid;grid-template-columns:repeat(2,1fr);gap:14px 18px}
      @media(max-width:700px){.sk-fields-grid{grid-template-columns:1fr}}
      .sk-fields-grid label{display:flex;flex-direction:column;gap:4px;font-size:var(--dn-fs-base);color:var(--text-2);min-width:0}
      .sk-fields-grid label > span{font:600 var(--dn-fs-xs)/1.4 system-ui;color:var(--text-3);text-transform:uppercase;letter-spacing:0.06em}
      .sk-fields-grid input, .sk-fields-grid select, .sk-fields-grid textarea{width:100%;padding:9px 12px;border:1px solid var(--border);border-radius:var(--dn-r-xs);font:400 var(--dn-fs-base)/1.4 system-ui;color:var(--text);background:var(--card);font-family:inherit;transition:border-color 0.15s,box-shadow 0.15s}
      .sk-fields-grid input:focus, .sk-fields-grid select:focus, .sk-fields-grid textarea:focus{outline:none;border-color:var(--gold);box-shadow:0 0 0 3px var(--gold-ghost)}
      .sk-fields textarea{padding:10px 14px;border:1px solid var(--border);border-radius:var(--dn-r-xs);font-family:inherit;color:var(--text);background:var(--card);transition:border-color 0.15s,box-shadow 0.15s}
      .sk-fields textarea:focus{outline:none;border-color:var(--gold);box-shadow:0 0 0 3px var(--gold-ghost)}
      .sk-ocr-textarea{width:100%;font:400 var(--dn-fs-base)/1.55 'JetBrains Mono',Consolas,monospace !important}

      /* Stopka sekcji — checkbox po lewej, primary button po prawej */
      .sk-fields-foot{display:flex;align-items:center;justify-content:space-between;gap:14px;margin-top:14px;padding-top:14px;border-top:1px dashed var(--border-subtle);flex-wrap:wrap}

      /* Toggle "Kluczowy dokument" — wyróżniony, jak inne premium toggles */
      .sk-kluczowy-toggle{display:inline-flex;align-items:center;gap:10px;padding:9px 18px;background:var(--gold-ghost);border:1.5px solid var(--gold);border-radius:var(--dn-r-sm);cursor:pointer;font:500 var(--dn-fs-base) system-ui;color:var(--gold-dark);transition: background-color 0.15s, border-color 0.15s, color 0.15s, box-shadow 0.15s, opacity 0.15s, transform 0.15s, filter 0.15s}
      .sk-kluczowy-toggle:hover{background:var(--card);box-shadow:0 2px 8px rgba(150,118,42,0.18)}
      .sk-kluczowy-toggle input{width:16px;height:16px;cursor:pointer;accent-color:var(--gold-dark)}
      .sk-kluczowy-toggle:has(input:checked){background:var(--gold);border-color:var(--gold-dark);color:var(--text-inv);box-shadow:0 2px 12px rgba(150,118,42,0.30)}
      .sk-kluczowy-toggle:has(input:checked) span{color:var(--text-inv);font-weight:700}

      /* Akcje końcowe — dwa rzędy, każdy z etykietą + listą przycisków */
      .sk-actions-row{display:flex;flex-direction:column;gap:14px}
      .sk-actions-primary{display:flex;flex-wrap:wrap;gap:10px;align-items:center}
      .sk-actions-secondary{display:flex;flex-wrap:wrap;gap:10px;align-items:center;padding-top:14px;border-top:1px dashed var(--border-subtle)}
      .sk-actions-primary .sk-tools-lab,
      .sk-actions-secondary .sk-tools-lab{min-width:130px}

      .sk-assigned-banner{padding:10px 14px;background:rgba(74,122,96,0.10);border:1px solid var(--green);border-radius:var(--dn-r-xs);font:400 var(--dn-fs-base)/1.5 system-ui;color:var(--text)}

      .sk-empty{padding:40px 24px;text-align:center;color:var(--text-4);font:400 var(--dn-fs-base)/1.6 system-ui}

      /* ── Modal "Przypisz do sprawy" — custom design ── */
      .sk-assign-search-wrap{position:relative;margin-bottom:12px}
      .sk-assign-search-icon{position:absolute;left:14px;top:50%;transform:translateY(-50%);font-size:var(--dn-fs-base);color:var(--text-3);pointer-events:none}
      .sk-assign-search{width:100%;padding:11px 90px 11px 38px;border:1.5px solid var(--border);border-radius:var(--dn-r-sm);font:500 var(--dn-fs-base)/1.4 system-ui;color:var(--text);background:var(--card);transition:border-color 0.15s,box-shadow 0.15s}
      .sk-assign-search:focus{outline:none;border-color:var(--gold);box-shadow:0 0 0 3px var(--gold-ghost)}
      .sk-assign-count{position:absolute;right:14px;top:50%;transform:translateY(-50%);font:500 var(--dn-fs-xs) 'JetBrains Mono',Consolas,monospace;color:var(--text-3);background:var(--surface);padding:2px 8px;border-radius:var(--dn-r-md);pointer-events:none}

      .sk-case-list{max-height:340px;overflow-y:auto;border:1px solid var(--border);border-radius:var(--dn-r-sm);background:var(--card);padding:4px}
      .sk-case-row{display:flex;align-items:center;gap:12px;width:100%;padding:10px 14px;background:none;border:none;border-radius:var(--dn-r-xs);cursor:pointer;text-align:left;transition:background 0.12s,box-shadow 0.12s;border-bottom:1px solid var(--border-subtle);font-family:inherit}
      .sk-case-row:last-child{border-bottom:none}
      .sk-case-row:hover{background:var(--gold-ghost)}
      .sk-case-row.selected{background:var(--gold-ghost);box-shadow:inset 3px 0 0 var(--gold-dark);font-weight:600}
      .sk-case-row-main{flex:1;min-width:0}
      .sk-case-row-sygn{font:600 var(--dn-fs-base)/1.3 'JetBrains Mono',Consolas,monospace;color:var(--text);overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
      .sk-case-row-klient{font:400 var(--dn-fs-sm)/1.3 system-ui;color:var(--text-2);margin-top:2px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
      .sk-case-row-rodzaj{font:400 var(--dn-fs-xs) system-ui;color:var(--text-3);background:var(--surface);padding:3px 8px;border-radius:var(--dn-r-md);white-space:nowrap;max-width:160px;overflow:hidden;text-overflow:ellipsis}
      .sk-case-row.selected .sk-case-row-rodzaj{background:var(--card)}
      .sk-case-row-check{font:700 var(--dn-fs-lg)/1 system-ui;color:var(--gold-dark);width:20px;text-align:center;flex-shrink:0}
      .sk-case-empty{padding:30px 20px;text-align:center;color:var(--text-4);font:400 var(--dn-fs-base) system-ui}

      /* Lepszy checkbox dla modali */
      .sk-modal-checkbox{display:inline-flex;align-items:center;gap:10px;cursor:pointer;font:500 var(--dn-fs-base) system-ui;color:var(--text)}
      .sk-modal-checkbox input{width:18px;height:18px;cursor:pointer;accent-color:var(--gold-dark);flex-shrink:0}
      .sk-modal-checkbox span{user-select:none}

      /* ── STAGING MODAL ── */
      .sk-stage-overlay{position:fixed;inset:0;background:rgba(12,31,20,0.55);backdrop-filter:blur(2px);z-index:calc(var(--dn-warstwa-okno) + 9);display:flex;align-items:center;justify-content:center;padding:18px}
      .sk-stage-card{background:var(--card);border:1px solid var(--border);border-radius:var(--dn-r-lg);width:100%;max-width:1300px;max-height:95vh;display:flex;flex-direction:column;box-shadow:0 12px 50px rgba(0,0,0,0.25)}
      .sk-stage-h{display:flex;justify-content:space-between;align-items:flex-start;padding:18px 24px;border-bottom:1px solid var(--border)}
      .sk-stage-h h2{font:500 var(--dn-fs-xl)/1.2 'Cormorant Garamond',Georgia,serif;color:var(--text);margin:0}
      .sk-stage-body{flex:1;overflow-y:auto;padding:18px 24px;display:flex;flex-direction:column;gap:18px}
      .sk-stage-toolbar{display:flex;align-items:center;gap:8px;padding:10px 14px;background:var(--surface);border-radius:var(--dn-r-sm)}
      .sk-thumbs-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(160px,1fr));gap:12px;padding:8px 0}
      .sk-thumb{position:relative;background:var(--card);border:2px solid var(--border);border-radius:var(--dn-r-sm);padding:6px;cursor:pointer;transition: background-color 0.15s, border-color 0.15s, color 0.15s, box-shadow 0.15s, opacity 0.15s, transform 0.15s, filter 0.15s;text-align:center;min-height:220px;display:flex;flex-direction:column;align-items:center;justify-content:flex-start}
      .sk-thumb:hover{border-color:var(--gold)}
      .sk-thumb.selected{border-color:var(--gold-dark);background:var(--gold-ghost);box-shadow:0 0 0 2px var(--gold)}
      .sk-thumb.used{background:rgba(74,122,96,0.06)}
      .sk-thumb.deleted{opacity:0.35;background:rgba(160,64,64,0.06);border-style:dashed;border-color:var(--red)}
      .sk-thumb.blank{background:rgba(138,104,32,0.05);border-style:dotted;border-color:var(--amber)}
      .sk-thumb-badge-blank{background:var(--amber) !important;font-size:var(--dn-fs-xs) !important;padding:1px 6px !important}
      .sk-thumb.drag-over{background:var(--gold);border-color:var(--gold-dark);transform:scale(1.04);box-shadow:0 4px 16px rgba(150,118,42,0.40)}
      .sk-thumb[draggable="true"]{cursor:grab}
      .sk-thumb[draggable="true"]:active{cursor:grabbing}
      .sk-thumb img{max-width:100%;max-height:160px;display:block;margin:auto;border:1px solid var(--border-subtle)}
      .sk-thumb-num{position:absolute;top:4px;left:4px;background:var(--text);color:var(--text-inv);font:600 var(--dn-fs-xs) 'JetBrains Mono',monospace;padding:2px 7px;border-radius:var(--dn-r-md)}
      .sk-thumb-badge{position:absolute;top:4px;right:4px;background:var(--green);color:#fff;font:600 var(--dn-fs-xs) system-ui;padding:2px 7px;border-radius:var(--dn-r-md)}
      .sk-thumb-noimg{width:100%;height:120px;display:flex;align-items:center;justify-content:center;color:var(--text-4);font-size:var(--dn-fs-2xl)}
      .sk-thumb-actions{position:absolute;bottom:0;left:0;right:0;display:flex;gap:2px;padding:4px;background:rgba(255,255,255,0.95);border-top:1px solid var(--border-subtle);opacity:0;transition:opacity 0.15s;border-radius:0 0 var(--dn-r-xs) var(--dn-r-xs);justify-content:center}
      .sk-thumb:hover .sk-thumb-actions{opacity:1}
      .sk-thumb-actions button{background:var(--card);border:1px solid var(--border);border-radius:var(--dn-r-xs);cursor:pointer;font-size:var(--dn-fs-xs);padding:2px 6px;color:var(--text-2)}
      .sk-thumb-actions button:hover{background:var(--gold-ghost);color:var(--gold-dark)}

      .sk-files-section{background:var(--surface);border:1px solid var(--border);border-radius:var(--dn-r-sm);padding:14px 16px}
      .sk-files-h{display:flex;justify-content:space-between;align-items:center;margin-bottom:14px;padding-bottom:10px;border-bottom:1px solid var(--border-subtle)}
      .sk-files-list{display:flex;flex-direction:column;gap:12px}
      .sk-file-card{background:var(--card);border:1px solid var(--border);border-radius:var(--dn-r-sm);padding:14px 16px}
      .sk-file-h{display:flex;gap:8px;margin-bottom:10px;align-items:center}
      .sk-file-name{flex:1;padding:8px 12px;border:1px solid var(--border);border-radius:var(--dn-r-xs);font:500 var(--dn-fs-base) system-ui;background:var(--surface);color:var(--text)}
      .sk-file-grid{display:grid;grid-template-columns:repeat(2,1fr);gap:8px 12px;margin-bottom:10px}
      @media(max-width:600px){.sk-file-grid{grid-template-columns:1fr}}
      .sk-file-grid label{display:flex;flex-direction:column;gap:3px;font-size:var(--dn-fs-sm)}
      .sk-file-grid label > span{font:500 var(--dn-fs-xs)/1.4 system-ui;color:var(--text-3);text-transform:uppercase;letter-spacing:0.04em}
      .sk-file-grid input, .sk-file-grid select, .sk-file-grid textarea{padding:6px 10px;border:1px solid var(--border);border-radius:var(--dn-r-xs);font:400 var(--dn-fs-base) system-ui;background:var(--card);color:var(--text);font-family:inherit;width:100%}
      .sk-file-pages{margin-top:10px;padding-top:10px;border-top:1px dashed var(--border-subtle)}
      .sk-file-pages-list{display:flex;flex-wrap:wrap;gap:5px;margin-top:6px}
      .sk-page-chip{display:inline-flex;align-items:center;gap:4px;background:var(--gold-ghost);border:1px solid var(--gold);border-radius:var(--dn-r-lg);padding:2px 4px 2px 10px;font:500 var(--dn-fs-sm) 'JetBrains Mono',monospace;color:var(--gold-dark)}
      .sk-page-chip button{background:none;border:none;cursor:pointer;color:var(--gold-dark);font-size:var(--dn-fs-base);line-height:1;padding:0 4px}
      .sk-page-chip button:hover{color:var(--red)}

      .sk-stage-foot{display:flex;justify-content:flex-end;gap:10px;padding:14px 24px;border-top:1px solid var(--border);background:var(--surface)}
    `;
    document.head.appendChild(s);
  }

  // ═════════════════════════════════════════════════════════════
  //  Hook do routera
  // ═════════════════════════════════════════════════════════════
  function hookRouter(){
    if(typeof window.goTab !== 'function'){ setTimeout(hookRouter, 300); return; }
    if(window.goTab.__skanerHooked) return;
    const _g = window.goTab;
    window.goTab = function(t){
      const r = _g.apply(this, arguments);
      if(t==='skaner') skanerRender();
      return r;
    };
    window.goTab.__skanerHooked = true;
  }

  function boot(){
    SK_STATE.settings = loadSettings();
    injectStyles();
    hookRouter();
    // Jeśli skaner jest aktualną sekcją — render od razu
    setTimeout(()=>{
      const sec = document.getElementById('skaner');
      if(sec && sec.classList.contains('active')) skanerRender();
    }, 400);
    console.debug('[DANACO SKANER] gotowy · OCR lang:', SK_STATE.settings.ocr_lang);
  }
  if(document.readyState==='loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
})();
