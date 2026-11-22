// Copyright (c) 2026 Danaco Official | Danaco Holding Group Sp. z o.o. All rights reserved.
// Use is subject to license terms: see the LICENSE file or https://www.danaco-group.pl
// https://github.com/DanacoOfficial | support@danaco-group.pl
/* ═══════════════════════════════════════════════════════════════
   DANACO HUB — Sekcja „Pozostałe ustawienia" (#pozostale)
   Bezpieczeństwo, kopie zapasowe, integralność, kosz, statystyki,
   cache, autentykacja Windows Hello.
   ═══════════════════════════════════════════════════════════════ */
(function(){
  'use strict';
  const API = window.__DANACO_API_BASE__ || location.origin;

  /* Wartość idąca do ŁAŃCUCHA JAVASCRIPT wewnątrz atrybutu zdarzenia.
     Zamiana na encje tego nie zabezpiecza: przeglądarka rozkodowuje
     encje, zanim JavaScript zobaczy łańcuch, więc apostrof w danych
     zamyka literał. Patrz zrodlo/wartosci-html.js. */
  const jsA = (wartosc) => (typeof window.__danacoWLancuchuJs === 'function')
    ? window.__danacoWLancuchuJs(wartosc) : esc(wartosc);
  function esc(s){
    return String(s==null?'':s).replace(/[&<>"]/g, c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));
  }
  function toast(msg, kind){
    if(typeof window.toast === 'function'){ window.toast(msg, kind||'ok'); return; }
    console.debug('[pozostale]', kind||'info', msg);
  }
  async function api(method, url, body){
    const opts = {method, cache:'no-store'};
    if(body !== undefined){
      opts.headers = {'Content-Type': 'application/json'};
      opts.body = JSON.stringify(body);
    }
    const r = await fetch(API + url, opts);
    if(!r.ok){
      const t = await r.text().catch(()=>'?');
      throw new Error('HTTP '+r.status+': '+t.slice(0,300));
    }
    return await r.json();
  }
  function fmtDate(iso){
    return window.__danacoData.sformatujZCzasem(iso, {dateStyle:'short', timeStyle:'short'});
  }
  function fmtMB(mb){ return (mb||0).toFixed(1) + ' MB'; }

  // ─── STAN ──────────────────────────────────────────────────────
  const STATE = {
    stats: null,
    backupy: [],
    integralnosc: null,
    kosz: [],
    auth: null,
  };

  // ─── RENDER GŁÓWNY ─────────────────────────────────────────────
  window.renderPozostale = async function(){
    const host = document.getElementById('pozostale-container');
    if(!host) return;
    host.innerHTML = `
      <div class="poz-grid">
        <div class="poz-card" id="poz-stats">
          <div class="poz-card-head"><span class="poz-ic"><svg viewBox="0 0 24 24"><line x1="18" y1="20" x2="18" y2="10"/><line x1="12" y1="20" x2="12" y2="4"/><line x1="6" y1="20" x2="6" y2="14"/><line x1="2" y1="20" x2="22" y2="20"/></svg></span><h3>Statystyki bazy</h3></div>
          <div class="poz-card-body"><div class="poz-loading">Ładowanie…</div></div>
        </div>
        <div class="poz-card" id="poz-backupy">
          <div class="poz-card-head"><span class="poz-ic"><svg viewBox="0 0 24 24"><path d="M19 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11l5 5v11a2 2 0 0 1-2 2z"/><polyline points="17 21 17 13 7 13 7 21"/><polyline points="7 3 7 8 15 8"/></svg></span><h3>Kopie zapasowe</h3></div>
          <div class="poz-card-body"><div class="poz-loading">Ładowanie…</div></div>
        </div>
        <div class="poz-card" id="poz-integ">
          <div class="poz-card-head"><span class="poz-ic"><svg viewBox="0 0 24 24"><circle cx="11" cy="11" r="8"/><line x1="21" y1="21" x2="16.65" y2="16.65"/></svg></span><h3>Audyt spójności</h3></div>
          <div class="poz-card-body"><div class="poz-loading">Ładowanie…</div></div>
        </div>
        <div class="poz-card" id="poz-archiwum">
          <div class="poz-card-head"><span class="poz-ic"><svg viewBox="0 0 24 24"><polyline points="21 8 21 21 3 21 3 8"/><rect x="1" y="3" width="22" height="5"/><line x1="10" y1="12" x2="14" y2="12"/></svg></span><h3>Archiwum / Import</h3></div>
          <div class="poz-card-body">
            <div class="poz-card-desc">Pełny eksport kancelarii do ZIP lub import z innego komputera.</div>
            <div class="poz-actions">
              <a class="btn gold sm" href="${API}/api/archiwum-zip" target="_blank" data-tip="Pobierz cały vault + sprawy + LEX + szablony jako jeden ZIP">Pobierz archiwum ZIP</a>
              <a class="btn ghost sm" href="${API}/api/archiwum-zip?include_backups=1" target="_blank" data-tip="Z dołączonymi backupami (większy plik)">+ Backupy</a>
              <button class="btn ghost sm" onclick="window.pozImportVault()" data-tip="Wgraj vault.json z pliku">Importuj vault.json</button>
              <button class="btn ghost sm" onclick="window.pozExportVault()" data-tip="Pobierz sam vault.json (bez plików)">Eksportuj vault.json</button>
            </div>
          </div>
        </div>
        <div class="poz-card" id="poz-kosz">
          <div class="poz-card-head"><span class="poz-ic"><svg viewBox="0 0 24 24"><polyline points="3 6 5 6 21 6"/><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2"/></svg></span><h3>Kosz</h3></div>
          <div class="poz-card-body"><div class="poz-loading">Ładowanie…</div></div>
        </div>
        <div class="poz-card" id="poz-cache">
          <div class="poz-card-head"><span class="poz-ic"><svg viewBox="0 0 24 24"><polyline points="1 4 1 10 7 10"/><path d="M3.51 15a9 9 0 1 0 .49-3"/></svg></span><h3>Cache i pliki tymczasowe</h3></div>
          <div class="poz-card-body"><div class="poz-loading">Ładowanie…</div></div>
        </div>
        <div class="poz-card" id="poz-auth">
          <div class="poz-card-head"><span class="poz-ic"><svg viewBox="0 0 24 24"><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/></svg></span><h3>Autentykacja (Windows Hello)</h3></div>
          <div class="poz-card-body"><div class="poz-loading">Ładowanie…</div></div>
        </div>
        <div class="poz-card" id="poz-powiadom">
          <div class="poz-card-head"><span class="poz-ic"><svg viewBox="0 0 24 24"><path d="M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9"/><path d="M13.73 21a2 2 0 0 1-3.46 0"/></svg></span><h3>Powiadomienia</h3></div>
          <div class="poz-card-body"><div class="poz-loading">Ładowanie…</div></div>
        </div>
        <div class="poz-card" id="poz-audit">
          <div class="poz-card-head"><span class="poz-ic"><svg viewBox="0 0 24 24"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/><line x1="16" y1="13" x2="8" y2="13"/><line x1="16" y1="17" x2="8" y2="17"/><polyline points="10 9 9 9 8 9"/></svg></span><h3>Dziennik audytowy</h3></div>
          <div class="poz-card-body">
            <div class="poz-card-desc">Pełna historia akcji w aplikacji: zapisy szablonów, uploady, generacje artefaktów, oznaczenia jako kluczowe, eksporty.</div>
            <div class="poz-actions">
              <button class="btn ghost sm" onclick="window.settingsPokazAuditLog && window.settingsPokazAuditLog()">Pokaż dziennik (_audit.log)</button>
            </div>
          </div>
        </div>
      </div>
    `;
    injectStyles();
    // Załaduj dane do wszystkich kart równolegle
    Promise.all([
      loadStats(),
      loadBackupy(),
      loadIntegralnosc(),
      loadKosz(),
      loadCache(),
      loadAuth(),
      loadPowiadomienia(),
    ]).catch(e => console.warn('[pozostale]', e));
  };

  // ─── KARTA 1: Statystyki ───────────────────────────────────────
  async function loadStats(){
    const body = document.querySelector('#poz-stats .poz-card-body');
    if(!body) return;
    try {
      const s = await api('GET', '/api/statystyki');
      STATE.stats = s;
      const v = s.vault || {};
      const sd = s.sprawy_dir || {};
      const lx = s.lex || {};
      const bk = s.backups || {};
      body.innerHTML = `
        <table class="poz-stats-tbl">
          <tr><td>Sprawy</td><td><strong>${v.sprawy ?? '—'}</strong></td></tr>
          <tr><td>Dokumenty</td><td><strong>${v.dokumenty_total ?? '—'}</strong></td></tr>
          <tr><td>Artefakty Claude</td><td><strong>${v.artefakty_total ?? '—'}</strong></td></tr>
          <tr><td>Materiały LEX</td><td><strong>${lx.liczba_materialow ?? '—'}</strong></td></tr>
          <tr><td>Terminy</td><td><strong>${v.terminy_total ?? '—'}</strong></td></tr>
          <tr><td>Zarządzenia</td><td><strong>${v.zarzadzenia_total ?? '—'}</strong></td></tr>
          <tr><td>✎ Notatki</td><td><strong>${v.notatki_total ?? '—'}</strong></td></tr>
          <tr><td colspan="2" class="poz-divider"></td></tr>
          <tr><td>Rozmiar vault.json</td><td><strong>${(v.rozmiar_kb||0).toFixed(0)} KB</strong></td></tr>
          <tr><td>Katalog spraw</td><td><strong>${fmtMB(sd.rozmiar_mb)}</strong> (${sd.liczba_plikow||0} plików)</td></tr>
          <tr><td>_lex/</td><td><strong>${fmtMB(lx.rozmiar_mb)}</strong> (${lx.liczba_plikow||0} plików)</td></tr>
          <tr><td>_backups/</td><td><strong>${fmtMB(bk.rozmiar_mb)}</strong> (${bk.liczba_backupow||0} backupów)</td></tr>
          <tr><td colspan="2" class="poz-divider"></td></tr>
          <tr><td>Razem na dysku</td><td><strong style="color:var(--gold-dark)">${fmtMB(s.total_disk_mb)}</strong></td></tr>
        </table>
      `;
    } catch(e){
      body.innerHTML = '<div class="poz-error">Błąd: '+esc(e.message)+'</div>';
    }
  }

  // ─── KARTA 2: Backupy + restore + rotacja ──────────────────────
  async function loadBackupy(){
    const body = document.querySelector('#poz-backupy .poz-card-body');
    if(!body) return;
    try {
      const r = await api('GET', '/api/backupy');
      STATE.backupy = r.backupy || [];
      const top = STATE.backupy.slice(0, 5);
      body.innerHTML = `
        <div class="poz-card-desc">Backupy vault.json tworzone automatycznie przy każdej zmianie. Łącznie: <strong>${r.liczba}</strong>.</div>
        ${top.length ? `
          <table class="poz-backup-tbl">
            <thead><tr><th>Data</th><th>Sprawy</th><th>Rozmiar</th><th></th></tr></thead>
            <tbody>
              ${top.map(b => `
                <tr>
                  <td class="mono">${esc(fmtDate(b.mtime_iso))}</td>
                  <td>${b.liczba_spraw ?? '?'}</td>
                  <td>${b.rozmiar_kb.toFixed(0)} KB</td>
                  <td><button class="btn ghost sm" onclick="window.pozRestore('${jsA(b.plik)}')" data-tip="Przywróć stan z tego backupu (utworzy safety snapshot obecnego)">Przywróć</button></td>
                </tr>`).join('')}
            </tbody>
          </table>
          ${STATE.backupy.length > 5 ? `<div style="margin-top:6px"><button class="poz-link" onclick="window.pozShowAllBackups()">+ Pokaż wszystkie (${STATE.backupy.length})</button></div>` : ''}
        ` : '<div class="poz-empty">Brak backupów.</div>'}
        <div class="poz-actions" style="margin-top:14px">
          <button class="btn gold sm" onclick="window.pozZapiszBackup()" data-tip="Wymuś utworzenie backupu teraz">Zapisz backup teraz</button>
          <button class="btn ghost sm" onclick="window.pozRotacjaBackup()" data-tip="Usuń stare backupy zgodnie z polityką retencji (zachowuje 24h: wszystkie / 7d: 1/h / 30d: 1/d / 365d: 1/tyg / starsze: 1/mc)">Auto-rotacja</button>
        </div>
      `;
    } catch(e){
      body.innerHTML = '<div class="poz-error">Błąd: '+esc(e.message)+'</div>';
    }
  }

  window.pozShowAllBackups = function(){
    const all = STATE.backupy;
    if(!all.length){ toast('Brak backupów','warn'); return; }
    const rows = all.map(b => `<tr>
      <td class="mono">${esc(fmtDate(b.mtime_iso))}</td>
      <td>${b.liczba_spraw ?? '?'}</td>
      <td>${b.rozmiar_kb.toFixed(0)} KB</td>
      <td><button class="btn ghost sm" onclick="window.pozRestore('${jsA(b.plik)}')"><svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="1 4 1 10 7 10"/><path d="M3.51 15a9 9 0 1 0 .49-3.37"/></svg></button></td>
    </tr>`).join('');
    openModal(`Wszystkie backupy (${all.length})`, `
      <div style="max-height:60vh;overflow:auto">
        <table class="poz-backup-tbl"><thead><tr><th>Data</th><th>Sprawy</th><th>Rozmiar</th><th></th></tr></thead><tbody>${rows}</tbody></table>
      </div>
    `);
  };

  window.pozRestore = async function(plik){
    if(!confirm(`Przywrócić vault z backupu:\n${plik}\n\nObecny stan zostanie zapisany jako "PRE_RESTORE" (możesz cofnąć). Operacja wpłynie na WSZYSTKIE sprawy.`)) return;
    try {
      const r = await api('POST', '/api/backupy/restore', {plik});
      toast(`✓ Przywrócono ${r.liczba_spraw_przywroconych} spraw z backupu. Safety snapshot: ${r.safety_snapshot}`, 'ok');
      setTimeout(() => location.reload(), 1500);
    } catch(e){ toast('Błąd przywracania: '+e.message, 'warn'); }
  };

  window.pozZapiszBackup = async function(){
    try {
      // Wymuś backup przez API reindex (które robi backup przy starcie)
      // Lub przez prosty POST który robi backup - tu używamy istniejącego mechanizmu vault save
      if(typeof window.settingsZapiszBackup === 'function'){
        window.settingsZapiszBackup();
      } else {
        // Fallback: użyj endpointu /api/vault (POST z aktualnym vault = wymusi backup)
        toast('Ręczny backup nie jest jeszcze dostępny — automat działa przy każdej zmianie','info');
      }
      setTimeout(loadBackupy, 800);
    } catch(e){ toast('Błąd: '+e.message, 'warn'); }
  };

  window.pozRotacjaBackup = async function(){
    if(!confirm('Wykonać rotację backupów?\n\nPolityka:\n• <24h: zachowaj WSZYSTKIE\n• <7 dni: 1 na godzinę\n• <30 dni: 1 dziennie\n• <365 dni: 1 tygodniowo\n• >1 rok: 1 miesięcznie\n\nPliki "PRE_RESTORE" i "PRE_AUTOFIX" zachowane.')) return;
    try {
      const r = await api('POST', '/api/backupy/rotacja', {});
      toast(`✓ Usunięto ${r.removed}, zachowano ${r.kept} backupów`, 'ok');
      loadBackupy();
      loadStats();
    } catch(e){ toast('Błąd rotacji: '+e.message, 'warn'); }
  };

  // ─── KARTA 3: Integralność ─────────────────────────────────────
  async function loadIntegralnosc(){
    const body = document.querySelector('#poz-integ .poz-card-body');
    if(!body) return;
    try {
      const r = await api('GET', '/api/integralnosc/skan');
      STATE.integralnosc = r;
      const s = r.summary || {};
      const totalProblems = s.total_problems || 0;
      const statusBadge = totalProblems === 0
        ? '<span class="poz-status-ok">✓ Wszystko OK</span>'
        : '<span class="poz-status-bad">⚠ '+totalProblems+' problemów</span>';
      body.innerHTML = `
        <div class="poz-card-desc">Wykrywa problemy: broken refs, sieroty, broken links, orphan LEX cases.</div>
        <div class="poz-integ-status">${statusBadge}</div>
        ${totalProblems > 0 ? `
          <table class="poz-integ-tbl">
            <tr><td>Broken doc refs (vault → brak pliku)</td><td>${s.broken_doc_refs_count}</td></tr>
            <tr><td>Orphan files (plik bez wpisu)</td><td>${s.orphan_files_count}</td></tr>
            <tr><td>Broken links (powiązania)</td><td>${s.broken_links_count}</td></tr>
            <tr><td>Orphan LEX cases</td><td>${s.orphan_lex_cases_count}</td></tr>
            <tr><td>LEX bez pliku</td><td>${s.lex_missing_files_count}</td></tr>
            <tr><td>Broken artefakt refs</td><td>${s.broken_artefakt_refs_count}</td></tr>
          </table>
          <div class="poz-actions" style="margin-top:10px">
            <button class="btn gold sm" onclick="window.pozShowIntegProblems()">Zobacz szczegóły</button>
            <button class="btn ghost sm" onclick="window.pozAutofix()" data-tip="Auto-napraw bezpieczne problemy: usuń broken refs/links/orphan LEX cases">Auto-napraw</button>
          </div>
        ` : `
          <div class="poz-actions" style="margin-top:14px">
            <button class="btn ghost sm" onclick="loadIntegralnosc()" data-tip="Wykonaj ponowny skan">Skanuj ponownie</button>
          </div>
        `}
      `;
    } catch(e){
      body.innerHTML = '<div class="poz-error">Błąd: '+esc(e.message)+'</div>';
    }
  }
  // Eksport na window — przycisk „Skanuj ponownie" (264) ma onclick="loadIntegralnosc()" w globalnym scope.
  window.loadIntegralnosc = loadIntegralnosc;

  window.pozShowIntegProblems = function(){
    const r = STATE.integralnosc; if(!r) return;
    function block(title, items, fmt){
      if(!items.length) return '';
      return `<h4 style="margin:14px 0 6px;font:600 var(--dn-fs-base) system-ui">${esc(title)} (${items.length})</h4>
        <ul style="font:400 var(--dn-fs-sm) system-ui;color:var(--text-2);padding-left:20px;max-height:200px;overflow:auto">
          ${items.slice(0,30).map(it => `<li>${fmt(it)}</li>`).join('')}
          ${items.length>30 ? `<li style="color:var(--text-4)">+${items.length-30} więcej…</li>` : ''}
        </ul>`;
    }
    openModal('Szczegóły problemów spójności', `
      <div style="max-height:60vh;overflow:auto;padding:6px">
        ${block('Broken doc refs', r.broken_doc_refs || [], p => `<strong>${esc(p.doc_id)}</strong> (${esc(p.case_sygnatura||p.case_folder)}) — plik <code>${esc(p.sciezka_wzgledna)}</code> nie istnieje`)}
        ${block('Orphan files', r.orphan_files || [], p => p.typ === 'caly_folder_sprawy'
          ? `Cała sprawa <strong>${esc(p.folder)}</strong> bez wpisu w vault — ${p.liczba_plikow} plików, ${p.rozmiar_mb} MB`
          : `Plik <code>${esc(p.plik)}</code> w sprawie <strong>${esc(p.case_folder)}</strong> bez wpisu — ${p.rozmiar_kb} KB`)}
        ${block('Broken links', r.broken_links || [], p => `${esc(p.src_doc_id)} → <code>${esc(p.broken_target_id)}</code> (${esc(p.typ_powiazania)}) w sprawie ${esc(p.case_folder)}`)}
        ${block('Orphan LEX cases', r.orphan_lex_cases || [], p => `LEX <strong>${esc(p.lex_nazwa)}</strong> przypisany do nieistniejącej sprawy <code>${esc(p.broken_case_folder)}</code>`)}
        ${block('LEX bez pliku', r.lex_missing_files || [], p => `<strong>${esc(p.lex_nazwa)}</strong> — plik <code>${esc(p.filename)}</code> nie istnieje`)}
        ${block('Broken artefakt refs', r.broken_artefakt_refs || [], p => `Artefakt ${esc(p.artefakt_id)} (${esc(p.agent)}) v${esc(String(p.wersja))} — brak ${esc(p.plik_typ)}: <code>${esc(p.sciezka)}</code>`)}
      </div>
    `);
  };

  window.pozAutofix = async function(){
    if(!confirm('Wykonać auto-naprawę?\n\nUsunie:\n• Broken doc refs (wpisy w vault bez plików)\n• Broken links (odniesienia do usuniętych docs)\n• Orphan LEX cases (przypisania do usuniętych spraw)\n• Broken artefakt refs (artefakty bez plików)\n\nNIE rusza orphan files i lex_missing_files (wymagają decyzji).\n\nBackup vault tworzony przed naprawą.')) return;
    try {
      const r = await api('POST', '/api/integralnosc/napraw', {
        fixes: ['remove_broken_doc_refs', 'remove_broken_links', 'remove_orphan_lex_cases', 'remove_broken_artefakt_refs']
      });
      toast(`✓ Naprawiono ${r.fixed} problemów`, 'ok');
      loadIntegralnosc();
      loadStats();
    } catch(e){ toast('Błąd auto-napraw: '+e.message, 'warn'); }
  };

  // ─── KARTA 5: Kosz ─────────────────────────────────────────────
  async function loadKosz(){
    const body = document.querySelector('#poz-kosz .poz-card-body');
    if(!body) return;
    try {
      const r = await api('GET', '/api/kosz');
      STATE.kosz = r.items || [];
      body.innerHTML = `
        <div class="poz-card-desc">Soft-delete: usunięte sprawy/dokumenty czekają 30 dni przed permanentnym usunięciem.</div>
        ${STATE.kosz.length === 0
          ? '<div class="poz-empty">Kosz jest pusty.</div>'
          : `<table class="poz-kosz-tbl">
              <thead><tr><th>Typ</th><th>Nazwa</th><th>Usunięto</th><th></th></tr></thead>
              <tbody>
                ${STATE.kosz.slice(0,10).map(k => `<tr>
                  <td>${k.typ === 'sprawa' ? '' : ''} ${esc(k.typ)}</td>
                  <td>${esc(k.nazwa)}</td>
                  <td class="mono">${esc(fmtDate(k.deleted_at))}</td>
                  <td>
                    <button class="btn ghost sm" onclick="window.pozKoszRestore('${jsA(k.typ)}','${jsA(k.case_folder)}','${jsA(k.id||'')}')" data-tip="Przywróć">↩</button>
                    <button class="btn ghost sm poz-danger" onclick="window.pozKoszPurge('${jsA(k.typ)}','${jsA(k.case_folder)}','${jsA(k.id||'')}','${jsA(k.nazwa)}')" data-tip="Usuń permanentnie"><svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="3 6 5 6 21 6"/><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2"/></svg></button>
                  </td>
                </tr>`).join('')}
              </tbody>
            </table>
            ${STATE.kosz.length > 10 ? `<div class="poz-link" onclick="window.pozShowAllKosz()">+ Pokaż wszystkie (${STATE.kosz.length})</div>` : ''}
          `}
      `;
    } catch(e){
      body.innerHTML = '<div class="poz-error">Błąd: '+esc(e.message)+'</div>';
    }
  }

  window.pozKoszRestore = async function(typ, case_folder, id){
    try {
      await api('POST', '/api/kosz/restore', {typ, case_folder, id: id || undefined});
      toast('Przywrócono','ok');
      loadKosz();
      if(typeof window.reloadVault === 'function') await window.reloadVault();
    } catch(e){ toast('Błąd: '+e.message, 'warn'); }
  };

  window.pozKoszPurge = async function(typ, case_folder, id, nazwa){
    if(!confirm(`PERMANENTNIE usunąć:\n${typ}: ${nazwa}\n\nOperacja NIEODWRACALNA — pliki zostaną skasowane z dysku.`)) return;
    if(!confirm('Na pewno? To ostatnia szansa cofnięcia.')) return;
    try {
      const r = await api('POST', '/api/kosz/purge', {typ, case_folder, id: id || undefined});
      toast(`✓ Permanentnie usunięto (${r.files_removed} plików)`, 'ok');
      loadKosz();
      loadStats();
    } catch(e){ toast('Błąd: '+e.message, 'warn'); }
  };

  // Modal „Pokaż wszystkie" dla kosza (karta render pokazuje tylko 10) — link onclick="window.pozShowAllKosz()" (334).
  window.pozShowAllKosz = function(){
    const all = STATE.kosz || [];
    if(!all.length){ toast('Kosz jest pusty','info'); return; }
    const rows = all.map(k => `<tr>
      <td>${k.typ === 'sprawa' ? '' : ''} ${esc(k.typ)}</td>
      <td>${esc(k.nazwa)}</td>
      <td class="mono">${esc(fmtDate(k.deleted_at))}</td>
      <td>
        <button class="btn ghost sm" onclick="window.pozKoszRestore('${jsA(k.typ)}','${jsA(k.case_folder)}','${jsA(k.id||'')}')" data-tip="Przywróć">↩</button>
        <button class="btn ghost sm poz-danger" onclick="window.pozKoszPurge('${jsA(k.typ)}','${jsA(k.case_folder)}','${jsA(k.id||'')}','${jsA(k.nazwa)}')" data-tip="Usuń permanentnie"><svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="3 6 5 6 21 6"/><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2"/></svg></button>
      </td>
    </tr>`).join('');
    openModal(`Kosz — wszystkie elementy (${all.length})`, `
      <div style="max-height:60vh;overflow:auto">
        <table class="poz-kosz-tbl"><thead><tr><th>Typ</th><th>Nazwa</th><th>Usunięto</th><th></th></tr></thead><tbody>${rows}</tbody></table>
      </div>
    `);
  };

  // ─── KARTA 6: Cache ────────────────────────────────────────────
  async function loadCache(){
    const body = document.querySelector('#poz-cache .poz-card-body');
    if(!body) return;
    const cache = (STATE.stats && STATE.stats.cache) || {};
    body.innerHTML = `
      <div class="poz-card-desc">Folder tymczasowy skanera/OCR. Można bezpiecznie wyczyścić.</div>
      <table class="poz-stats-tbl">
        <tr><td>${esc(cache.sciezka || '%TEMP%/DanacoHub_skaner/')}</td><td></td></tr>
        <tr><td>Liczba plików</td><td><strong>${cache.liczba_plikow || 0}</strong></td></tr>
        <tr><td>Zajęte miejsce</td><td><strong>${fmtMB(cache.rozmiar_mb || 0)}</strong></td></tr>
      </table>
      <div class="poz-actions" style="margin-top:10px">
        <button class="btn gold sm" onclick="window.pozCleanCache()" ${(cache.rozmiar_mb||0) < 0.01 ? 'disabled' : ''}>Wyczyść cache</button>
      </div>
    `;
  }

  window.pozCleanCache = async function(){
    if(!confirm('Wyczyścić pliki tymczasowe?\n\nUsuwa pliki z %TEMP%/DanacoHub_skaner/ (PowerShell debug logs, pliki staging, miniatury). Nie wpływa na sprawy.')) return;
    try {
      const r = await api('POST', '/api/cache/wyczysc', {});
      toast(`✓ Usunięto ${r.removed} plików, zwolniono ${r.freed_mb} MB`, 'ok');
      await loadStats();
      loadCache();
    } catch(e){ toast('Błąd: '+e.message, 'warn'); }
  };

  // ─── KARTA 7: Windows Hello przez WebAuthn ─────────────────────
  // Używamy WebAuthn (W3C standard) — przeglądarka NATIVE wywołuje Windows Hello prompt
  // (face IR / fingerprint / PIN). To jedyna droga która DZIAŁA dla unpackaged aplikacji
  // (Python proces NIE MA package identity wymaganej przez UserConsentVerifier).
  async function loadAuth(){
    const body = document.querySelector('#poz-auth .poz-card-body');
    if(!body) return;
    try {
      const [authStatus, waStatus] = await Promise.all([
        api('GET', '/api/auth/status'),
        api('GET', '/api/auth/webauthn/status'),
      ]);
      STATE.auth = authStatus;
      const lockEnabled = !!authStatus.lock_enabled;
      const supported = !!(window.PublicKeyCredential && navigator.credentials);
      const credList = waStatus.credentials || [];

      body.innerHTML = `
        <div class="poz-card-desc">Biometryczna autentykacja (face IR / fingerprint / PIN) przez <strong>WebAuthn</strong> — przeglądarka wywołuje natywny Windows Hello prompt. Chroni dane klientów (tajemnica adwokacka, art. 6 ust. 1 PoA).</div>
        <div style="margin:10px 0;padding:8px 12px;background:${supported?'rgba(74,122,96,0.10)':'rgba(160,64,64,0.10)'};border-left:3px solid ${supported?'var(--green)':'var(--red)'};border-radius:var(--dn-r-xs);font:400 var(--dn-fs-sm)/1.5 system-ui;color:${supported?'var(--green)':'var(--red)'}">
          ${supported ? '✓ Przeglądarka wspiera WebAuthn' : '✗ Przeglądarka nie wspiera WebAuthn (wymaga Chrome/Edge/Firefox)'}
        </div>

        ${credList.length === 0 ? `
          <div class="poz-empty" style="margin:10px 0">Brak zarejestrowanych credentials Windows Hello.</div>
          <div class="poz-actions">
            <button class="btn gold sm" onclick="window.pozRegisterHello()" ${!supported?'disabled':''} data-tip="Jednorazowy setup: pokaże prompt Windows Hello i zapisze klucz publiczny">Zarejestruj Windows Hello</button>
          </div>
        ` : `
          <div style="margin:10px 0">
            <div style="font:600 var(--dn-fs-xs) Inter,system-ui;color:var(--text-3);text-transform:uppercase;letter-spacing:0.04em;margin-bottom:6px">Zarejestrowane (${credList.length}):</div>
            <table style="width:100%;font:400 var(--dn-fs-sm) system-ui;border-collapse:collapse">
              ${credList.map(c => `
                <tr style="border-bottom:1px dashed var(--border-subtle)">
                  <td style="padding:5px 0"><strong>${esc(c.label)}</strong> <span class="mono" style="font-size:var(--dn-fs-xs);color:var(--text-4)">${esc(c.credential_id_short)}</span></td>
                  <td style="padding:5px 0;text-align:right;color:var(--text-3);font-size:var(--dn-fs-xs)">${esc(fmtDate(c.registered_at))}</td>
                  <td style="padding:5px 0;text-align:right">
                    <button class="btn ghost sm poz-danger" onclick="window.pozDeleteHelloCred('${jsA(c.credential_id_short)}', '${jsA(c.label)}')"><svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="3 6 5 6 21 6"/><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2"/></svg></button>
                  </td>
                </tr>`).join('')}
            </table>
          </div>
          <div class="field" style="margin:12px 0">
            <label style="display:flex;gap:8px;align-items:center;cursor:pointer">
              <input type="checkbox" id="poz-lock-toggle" ${lockEnabled?'checked':''} onchange="window.pozToggleLock(this.checked)">
              <span>Blokuj aplikację po <strong>${authStatus.session_ttl_min} min</strong> bezczynności</span>
            </label>
          </div>
          <div class="poz-actions">
            <button class="btn gold sm" onclick="window.pozTestHello()" ${!supported?'disabled':''} data-tip="Pokaże prompt Windows Hello i zweryfikuje signature">Testuj Windows Hello</button>
            <button class="btn ghost sm" onclick="window.pozRegisterHello()" ${!supported?'disabled':''} data-tip="Dodaj kolejny credential (np. drugi komputer)">+ Dodaj credential</button>
            ${lockEnabled ? '<button class="btn ghost sm" onclick="window.pozLockNow()">Zablokuj teraz</button>' : ''}
          </div>
        `}

        <!-- ─── PIN ZAPASOWY ─── -->
        <div style="margin-top:14px;padding-top:14px;border-top:1px dashed var(--border-subtle)">
          <div style="font:600 var(--dn-fs-xs) Inter,system-ui;color:var(--text-3);text-transform:uppercase;letter-spacing:0.04em;margin-bottom:6px">PIN zapasowy (fallback)</div>
          ${waStatus.pin_set ? `
            <div style="font:400 var(--dn-fs-sm)/1.5 system-ui;color:var(--text-2);margin-bottom:6px">
              ✓ PIN ustawiony${waStatus.pin_set_at?' · '+esc(fmtDate(waStatus.pin_set_at)):''}${waStatus.pin_last_used?' · ostatnio użyty: '+esc(fmtDate(waStatus.pin_last_used)):''}
            </div>
            <div class="poz-actions">
              <button class="btn ghost sm" onclick="window.pozChangePin()">Zmień PIN</button>
              <button class="btn ghost sm poz-danger" onclick="window.pozDeletePin()"><svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" style="vertical-align:-2px;margin-right:4px"><polyline points="3 6 5 6 21 6"/><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2"/></svg>Usuń PIN</button>
            </div>
          ` : `
            <div style="font:400 var(--dn-fs-sm)/1.5 system-ui;color:var(--text-2);margin-bottom:8px">
              Gdy Windows Hello nie działa (np. inny komputer bez Hello / awaria kamery) — PIN umożliwia odblokowanie. Min 4 znaki.
            </div>
            <div class="poz-actions">
              <button class="btn gold sm" onclick="window.pozSetPin()">+ Ustaw PIN zapasowy</button>
            </div>
          `}
        </div>

        <div style="margin-top:12px;font:400 var(--dn-fs-sm)/1.5 system-ui;color:var(--text-3)">
          ℹ Wymaga Windows 10/11 z włączonym Hello (Settings → Sign-in options) + przeglądarka Chrome/Edge/Firefox.<br>
          Jeśli brak kamery IR / czytnika linii papilarnych — system zaproponuje PIN systemowy lub użyj PIN-u zapasowego (powyżej).
        </div>
      `;
    } catch(e){
      body.innerHTML = '<div class="poz-error">Błąd: '+esc(e.message)+'</div>';
    }
  }

  // base64url ↔ ArrayBuffer dla WebAuthn — zrodlo/base64.js (jedna kopia
  // zamiast dwóch identycznych, tu i w hub-lockscreen.js; z testami).
  function __b64(){
    const m = window.__danacoBase64;
    if(!m) throw new Error('Brak window.__danacoBase64 — podstawa (assets/zbudowane/podstawa.js) nie wstała.');
    return m;
  }
  function b64urlToBuf(b64u){ return __b64().base64urlNaBufor(b64u); }
  function bufToB64url(buf){ return __b64().buforNaBase64url(buf); }

  window.pozRegisterHello = async function(){
    if(!window.PublicKeyCredential){ toast('Przeglądarka nie wspiera WebAuthn','warn'); return; }
    const label = prompt('Nazwa tego urządzenia (np. „Laptop kancelarii"):', 'Windows Hello');
    if(!label) return;
    try {
      toast('Otwieram setup Windows Hello — spójrz w kamerę lub użyj czytnika…','info');
      // 1. Pobierz opcje
      const beginRes = await api('POST', '/api/auth/webauthn/register/begin', {user_name: 'Operator'});
      const opts = beginRes.options;
      // 2. Konwersja base64url → ArrayBuffer wymagana przez navigator.credentials API
      opts.challenge = b64urlToBuf(opts.challenge);
      opts.user.id = b64urlToBuf(opts.user.id);
      if(opts.excludeCredentials){
        opts.excludeCredentials = opts.excludeCredentials.map(c => ({...c, id: b64urlToBuf(c.id)}));
      }
      // 3. Pokaż Hello prompt
      const cred = await navigator.credentials.create({publicKey: opts});
      // 4. Serializuj credential → base64url
      const credJson = {
        id: cred.id,
        rawId: bufToB64url(cred.rawId),
        type: cred.type,
        response: {
          attestationObject: bufToB64url(cred.response.attestationObject),
          clientDataJSON: bufToB64url(cred.response.clientDataJSON),
        },
        clientExtensionResults: cred.getClientExtensionResults ? cred.getClientExtensionResults() : {},
      };
      // 5. Wyślij do backendu do weryfikacji
      const completeRes = await api('POST', '/api/auth/webauthn/register/complete', {
        credential: credJson, label
      });
      toast(`✓ Zarejestrowano „${label}" — Windows Hello jest skonfigurowany! (${completeRes.liczba_credentials} credentials)`,'ok');
      loadAuth();
    } catch(e){
      if(e.name === 'NotAllowedError'){
        toast('Anulowano lub Hello niedostępne — sprawdź ustawienia Windows','warn');
      } else if(e.name === 'NotSupportedError'){
        toast('Urządzenie nie wspiera wymaganych funkcji (face IR / fingerprint)','warn');
      } else {
        toast('Błąd rejestracji: '+(e.message||e.name), 'warn');
      }
    }
  };

  window.pozTestHello = async function(){
    if(!window.PublicKeyCredential){ toast('Przeglądarka nie wspiera WebAuthn','warn'); return; }
    try {
      toast('Pokazuję prompt Windows Hello — spójrz w kamerę lub użyj czytnika…','info');
      const beginRes = await api('POST', '/api/auth/webauthn/auth/begin', {});
      const opts = beginRes.options;
      opts.challenge = b64urlToBuf(opts.challenge);
      if(opts.allowCredentials){
        opts.allowCredentials = opts.allowCredentials.map(c => ({...c, id: b64urlToBuf(c.id)}));
      }
      const cred = await navigator.credentials.get({publicKey: opts});
      const credJson = {
        id: cred.id,
        rawId: bufToB64url(cred.rawId),
        type: cred.type,
        response: {
          authenticatorData: bufToB64url(cred.response.authenticatorData),
          clientDataJSON: bufToB64url(cred.response.clientDataJSON),
          signature: bufToB64url(cred.response.signature),
          userHandle: cred.response.userHandle ? bufToB64url(cred.response.userHandle) : null,
        },
        clientExtensionResults: cred.getClientExtensionResults ? cred.getClientExtensionResults() : {},
      };
      const r = await api('POST', '/api/auth/webauthn/auth/complete', {credential: credJson});
      if(r.verified){
        const uvBadge = r.user_verified ? 'UV (biometria/PIN)' : 'tylko presence';
        toast(`✓ Windows Hello zweryfikował! ${uvBadge}. Token: ${r.token.slice(0,12)}…`,'ok');
        try { localStorage.setItem('danaco_auth_token', r.token); } catch(_){ window.__danacoUsterka && window.__danacoUsterka(_, 'hub-pozostale.js:586'); }
        loadAuth();
      } else {
        toast('Niezweryfikowano','warn');
      }
    } catch(e){
      if(e.name === 'NotAllowedError'){
        toast('✗ Anulowano lub odmowa (timeout 60s)','warn');
      } else {
        toast('Błąd: '+(e.message||e.name),'warn');
      }
    }
  };

  // ─── PIN zapasowy ──────────────────────────────────────────────
  window.pozSetPin = async function(){
    const pin = prompt('Wpisz NOWY PIN zapasowy (min 4 znaki, max 32):');
    if(!pin) return;
    if(pin.length < 4){ toast('PIN za krótki (min 4 znaki)','warn'); return; }
    const pin2 = prompt('Powtórz PIN dla potwierdzenia:');
    if(pin2 !== pin){ toast('PIN-y się różnią — anulowano','warn'); return; }
    try {
      // Wyślij z X-Auth-Token jeśli mamy (dla zmiany — wymaga autoryzacji)
      let token = '';
      try { token = localStorage.getItem('danaco_auth_token') || ''; } catch(e){ window.__danacoUsterka && window.__danacoUsterka(e, 'hub-pozostale.js:610'); }
      const headers = {'Content-Type':'application/json'};
      if(token) headers['X-Auth-Token'] = token;
      const r = await fetch(API + '/api/auth/pin/set', {
        method:'POST', headers, body: JSON.stringify({pin}),
      });
      const data = await r.json();
      if(r.ok){
        toast('✓ PIN zapisany — możesz teraz odblokowywać aplikację PIN-em','ok');
        loadAuth();
      } else {
        throw new Error(data.error || ('HTTP '+r.status));
      }
    } catch(e){ toast('Błąd zapisu PIN: '+e.message, 'warn'); }
  };

  window.pozChangePin = async function(){
    const currentPin = prompt('Wpisz OBECNY PIN (lub anuluj jeśli jesteś już zalogowany):');
    // currentPin może być pusty jeśli mamy aktywny token — backend i tak sprawdzi
    const newPin = prompt('Wpisz NOWY PIN (min 4 znaki):');
    if(!newPin) return;
    if(newPin.length < 4){ toast('PIN za krótki','warn'); return; }
    const newPin2 = prompt('Powtórz nowy PIN:');
    if(newPin2 !== newPin){ toast('PIN-y się różnią','warn'); return; }
    try {
      let token = '';
      try { token = localStorage.getItem('danaco_auth_token') || ''; } catch(e){ window.__danacoUsterka && window.__danacoUsterka(e, 'hub-pozostale.js:636'); }
      const headers = {'Content-Type':'application/json'};
      if(token) headers['X-Auth-Token'] = token;
      const body = {pin: newPin};
      if(currentPin) body.current_pin = currentPin;
      const r = await fetch(API + '/api/auth/pin/set', {
        method:'POST', headers, body: JSON.stringify(body),
      });
      const data = await r.json();
      if(r.ok){
        toast('✓ PIN zmieniony','ok');
        loadAuth();
      } else {
        throw new Error(data.error || ('HTTP '+r.status));
      }
    } catch(e){ toast('Błąd zmiany PIN: '+e.message,'warn'); }
  };

  window.pozDeletePin = async function(){
    if(!confirm('Usunąć PIN zapasowy?\n\nPo usunięciu nie będzie można odblokować aplikacji PIN-em — tylko przez Windows Hello.\n\nUWAGA: Jeśli Hello padnie i nie masz PIN-u, możesz utknąć z zablokowaną aplikacją (chyba że masz dostęp do settings.json na dysku).')) return;
    try {
      let token = '';
      try { token = localStorage.getItem('danaco_auth_token') || ''; } catch(e){ window.__danacoUsterka && window.__danacoUsterka(e, 'hub-pozostale.js:658'); }
      if(!token){ toast('Wymaga zalogowania — najpierw odblokuj przez Hello/PIN','warn'); return; }
      const r = await fetch(API + '/api/auth/pin/usun', {
        method:'POST', headers:{'Content-Type':'application/json','X-Auth-Token':token},
      });
      const data = await r.json();
      if(r.ok){
        toast('✓ PIN usunięty','ok');
        loadAuth();
      } else {
        throw new Error(data.error || ('HTTP '+r.status));
      }
    } catch(e){ toast('Błąd: '+e.message,'warn'); }
  };

  window.pozDeleteHelloCred = async function(credIdShort, label){
    if(!confirm(`Usunąć credential „${label}" (${credIdShort})?\n\nPo usunięciu nie będzie można nim się zalogować. Jeśli to jedyny credential, lock screen przestanie działać.`)) return;
    try {
      await api('POST', '/api/auth/webauthn/usun', {credential_id_prefix: credIdShort});
      toast('Usunięto credential','ok');
      loadAuth();
    } catch(e){ toast('Błąd: '+e.message,'warn'); }
  };

  window.pozToggleLock = async function(enabled){
    if(typeof window.apiSaveSettings === 'function'){
      try {
        await window.apiSaveSettings({lock_screen: {enabled}});
        toast(enabled ? '✓ Lock screen WŁĄCZONY — Windows Hello będzie wymagane' : '✓ Lock screen wyłączony','ok');
      } catch(e){ toast('Błąd zapisu: '+e.message, 'warn'); }
    } else {
      // Fallback: bezpośredni POST do /api/settings
      try {
        await api('POST', '/api/settings', {lock_screen: {enabled}});
        toast(enabled ? '✓ Lock screen WŁĄCZONY' : '✓ Lock screen wyłączony','ok');
      } catch(e){ toast('Błąd: '+e.message, 'warn'); }
    }
  };

  window.pozLockNow = function(){
    // Wymuś lock przez wyczyszczenie tokenu i przekierowanie na lock screen
    try { localStorage.removeItem('danaco_auth_token'); } catch(e){ window.__danacoUsterka && window.__danacoUsterka(e, 'hub-pozostale.js:699'); }
    location.reload();
  };

  // ─── KARTA 8: Powiadomienia ────────────────────────────────────
  async function loadPowiadomienia(){
    const body = document.querySelector('#poz-powiadom .poz-card-body');
    if(!body) return;
    const supported = 'Notification' in window;
    const perm = supported ? Notification.permission : 'unsupported';
    body.innerHTML = `
      <div class="poz-card-desc">Powiadomienia systemowe (desktop) dla terminów i zadań.</div>
      <div style="margin:10px 0;font:400 var(--dn-fs-base) system-ui">
        Status powiadomień: <strong>${perm}</strong>
        ${perm === 'granted' ? '<span style="color:var(--green)">✓ Włączone</span>' :
          perm === 'denied' ? '<span style="color:var(--red)">✗ Zablokowane (zmień w ustawieniach przeglądarki)</span>' :
          perm === 'default' ? '<span style="color:var(--amber)">⚠ Nie zezwolone</span>' :
          '<span>—</span>'}
      </div>
      <div class="poz-actions">
        ${perm === 'default' ? '<button class="btn gold sm" onclick="window.pozReqNotifPerm()">Włącz powiadomienia</button>' : ''}
        ${perm === 'granted' ? '<button class="btn ghost sm" onclick="window.pozTestNotif()">Test powiadomienia</button>' : ''}
      </div>
      <div style="margin-top:12px">
        <label class="poz-thresh">Progi alarmów (terminy):</label>
        <div class="poz-thresh-row">
          <label><input type="checkbox" id="poz-alarm-3d" checked> ⚠ &lt;3 dni</label>
          <label><input type="checkbox" id="poz-alarm-7d" checked> &lt;7 dni</label>
          <label><input type="checkbox" id="poz-alarm-24h" checked> &lt;24h</label>
        </div>
      </div>
    `;
  }

  window.pozReqNotifPerm = async function(){
    try {
      const r = await Notification.requestPermission();
      toast(r === 'granted' ? '✓ Powiadomienia włączone' : '✗ Odmowa: '+r, r === 'granted' ? 'ok' : 'warn');
      loadPowiadomienia();
    } catch(e){ toast('Błąd: '+e.message, 'warn'); }
  };

  window.pozTestNotif = function(){
    try {
      new Notification('Danaco HUB — test', {
        body: 'To powiadomienie testowe. Aplikacja może powiadamiać o nadchodzących terminach i przypomnieniach.',
        icon: '/favicon.ico',
        tag: 'danaco-test',
      });
      toast('Powiadomienie wysłane','ok');
    } catch(e){ toast('Błąd: '+e.message, 'warn'); }
  };

  // ─── IMPORT / EKSPORT VAULT.JSON ───────────────────────────────
  window.pozImportVault = function(){
    if(!confirm('Wgranie vault.json NADPISZE obecną bazę spraw!\n\nObecny stan zostanie zapisany jako "PRE_IMPORT" backup (możesz cofnąć).\n\nKontynuować?')) return;
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = '.json,application/json';
    input.onchange = async () => {
      const f = input.files[0]; if(!f) return;
      try {
        const text = await f.text();
        const data = JSON.parse(text);
        if(!data.cases || !Array.isArray(data.cases)){
          toast('Niepoprawny vault.json — brak klucza "cases"','warn'); return;
        }
        const r = await api('POST', '/api/vault/import', data);
        toast(`✓ Zaimportowano ${r.cases_imported} spraw`, 'ok');
        setTimeout(() => location.reload(), 1500);
      } catch(e){ toast('Błąd importu: '+e.message, 'warn'); }
    };
    input.click();
  };

  window.pozExportVault = async function(){
    try {
      const r = await fetch(API + '/vault.json', {cache:'no-store'});
      if(!r.ok) throw new Error('HTTP '+r.status);
      const blob = await r.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = 'vault_' + new Date().toISOString().slice(0,19).replace(/[:T]/g,'-') + '.json';
      document.body.appendChild(a); a.click();
      setTimeout(() => { URL.revokeObjectURL(url); a.remove(); }, 100);
      toast('✓ vault.json pobrany','ok');
    } catch(e){ toast('Błąd: '+e.message, 'warn'); }
  };

  // ─── MODAL HELPER ──────────────────────────────────────────────
  function openModal(title, html){
    const existing = document.getElementById('poz-modal');
    if(existing) existing.remove();
    const m = document.createElement('div');
    m.id = 'poz-modal';
    m.style.cssText = 'position:fixed;inset:0;background:rgba(12,31,20,0.45);z-index:var(--dn-warstwa-dymek);display:flex;align-items:center;justify-content:center;padding:24px';
    m.onclick = (e) => { if(e.target === m) m.remove(); };
    m.innerHTML = `
      <div style="background:var(--card);border-radius:var(--dn-r-md);max-width:760px;width:100%;max-height:85vh;display:flex;flex-direction:column;box-shadow:0 12px 36px rgba(0,0,0,0.2)">
        <div style="padding:16px 22px;border-bottom:1px solid var(--border-subtle);display:flex;justify-content:space-between;align-items:center">
          <h3 style="margin:0;font:500 var(--dn-fs-lg) 'Cormorant Garamond',Georgia,serif">${esc(title)}</h3>
          <button onclick="document.getElementById('poz-modal').remove()" style="background:transparent;border:none;font-size:var(--dn-fs-xl);cursor:pointer;color:var(--text-3)">✕</button>
        </div>
        <div style="padding:18px 22px;overflow:auto;flex:1">${html}</div>
      </div>`;
    document.body.appendChild(m);
  }

  // ─── STYLES ────────────────────────────────────────────────────
  function injectStyles(){
    if(document.getElementById('poz-styles')) return;
    const s = document.createElement('style');
    s.id = 'poz-styles';
    s.textContent = `
      .poz-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(380px,1fr));gap:16px;margin-top:12px;align-items:stretch}
      .poz-card{background:var(--card);border:1px solid var(--border);border-radius:var(--dn-r-md);overflow:hidden;display:flex;flex-direction:column}
      .poz-card-head{display:flex;align-items:center;gap:10px;padding:12px 18px;background:var(--gold-ghost);border-bottom:1px solid var(--border);font:600 var(--dn-fs-base) Inter,system-ui;color:var(--text)}
      .poz-ic{display:inline-flex;align-items:center;justify-content:center;width:22px;height:22px;flex-shrink:0;color:var(--gold-dark)}.poz-ic svg{width:16px;height:16px;stroke:currentColor;fill:none;stroke-width:1.7;stroke-linecap:round;stroke-linejoin:round}
      .poz-card-head h3{margin:0;font:600 var(--dn-fs-base) Inter,system-ui;color:var(--text)}
      .poz-card-body{padding:14px 18px;font:400 var(--dn-fs-base)/1.55 Inter,system-ui;color:var(--text);flex:1}
      .poz-card-desc{color:var(--text-3);font-size:var(--dn-fs-sm);line-height:1.5;margin-bottom:10px}
      .poz-actions{display:flex;gap:6px;flex-wrap:wrap;margin-top:6px}
      .poz-actions .btn{font-size:var(--dn-fs-sm)}
      .poz-loading{padding:18px;text-align:center;color:var(--text-4);font-style:italic}
      .poz-empty{padding:14px;text-align:center;color:var(--text-4);font-size:var(--dn-fs-sm);background:var(--surface);border-radius:var(--dn-r-xs)}
      .poz-error{padding:14px;background:rgba(160,64,64,0.08);border-left:3px solid var(--red);color:var(--red);border-radius:var(--dn-r-xs);font-size:var(--dn-fs-sm)}
      .poz-stats-tbl,.poz-backup-tbl,.poz-integ-tbl,.poz-kosz-tbl{width:100%;border-collapse:collapse;font-size:var(--dn-fs-sm)}
      .poz-stats-tbl td{padding:4px 8px;border-bottom:1px dashed var(--border-subtle)}
      .poz-stats-tbl td:last-child{text-align:right;font-weight:500;font-family:'JetBrains Mono',monospace}
      .poz-stats-tbl .poz-divider{border-bottom:1px solid var(--border)}
      .poz-backup-tbl th,.poz-integ-tbl td,.poz-kosz-tbl th{padding:5px 8px;text-align:left;font-weight:600;color:var(--text-3);border-bottom:1px solid var(--border-subtle);font-size:var(--dn-fs-xs);text-transform:uppercase;letter-spacing:0.04em}
      .poz-backup-tbl td,.poz-kosz-tbl td{padding:6px 8px;border-bottom:1px solid var(--border-subtle)}
      .poz-backup-tbl tbody tr:hover,.poz-kosz-tbl tbody tr:hover{background:var(--gold-ghost)}
      .poz-integ-tbl tr td:last-child{text-align:right;font-family:'JetBrains Mono',monospace;font-weight:700}
      .poz-status-ok{display:inline-block;padding:6px 12px;background:rgba(74,122,96,0.12);color:var(--green);border-radius:var(--dn-r-xl);font:600 var(--dn-fs-sm) system-ui}
      .poz-status-bad{display:inline-block;padding:6px 12px;background:rgba(160,64,64,0.12);color:var(--red);border-radius:var(--dn-r-xl);font:600 var(--dn-fs-sm) system-ui}
      .poz-integ-status{margin:10px 0;text-align:center}
      .poz-link{color:var(--gold-dark);cursor:pointer;font:500 var(--dn-fs-sm) Inter,system-ui;text-decoration:underline;margin-top:6px;display:inline-block;background:none;border:none;padding:0}
      .poz-link:hover{color:var(--gold)}
      .poz-thresh{display:block;font:600 var(--dn-fs-xs) Inter,system-ui;color:var(--text-3);text-transform:uppercase;letter-spacing:0.04em;margin-bottom:6px}
      .poz-thresh-row{display:flex;gap:14px;flex-wrap:wrap;font-size:var(--dn-fs-sm)}
      .poz-thresh-row label{cursor:pointer;display:flex;gap:5px;align-items:center}
      .btn.poz-danger:hover{background:rgba(160,64,64,0.10);color:var(--red);border-color:rgba(160,64,64,0.30)}
      button[disabled]{opacity:0.5;cursor:not-allowed}
      .mono{font-family:'JetBrains Mono',monospace;font-size:var(--dn-fs-sm)}
    `;
    document.head.appendChild(s);
  }

  // ─── HOOK: render po wejściu w sekcję ──────────────────────────
  function hookGoTab(){
    if(typeof window.goTab !== 'function'){ setTimeout(hookGoTab, 300); return; }
    if(window.goTab.__pozHooked) return;
    const _g = window.goTab;
    window.goTab = function(t){
      const r = _g.apply(this, arguments);
      try {
        if(t === 'pozostale'){
          setTimeout(window.renderPozostale, 100);
        }
      } catch(e){ console.warn('[poz] goTab', e); }
      return r;
    };
    window.goTab.__pozHooked = true;
  }
  if(document.readyState === 'loading'){
    document.addEventListener('DOMContentLoaded', hookGoTab);
  } else {
    hookGoTab();
  }
  // Jeśli już jesteśmy w sekcji (np. po F5)
  if(document.getElementById('pozostale-container')){
    setTimeout(() => {
      const sec = document.getElementById('pozostale');
      if(sec && sec.classList.contains('active')) window.renderPozostale();
    }, 500);
  }
  // Self-healing fallback: hook goTab bywa nadpisywany przez inne moduły (kolejność owijania),
  // przez co renderPozostale się nie odpala i sekcja wisi na „Ładowanie…". Strażnik renderuje,
  // gdy sekcja jest aktywna a kontener wciąż pokazuje placeholder ładowania. Tani (działa tylko wtedy).
  setInterval(function(){
    try {
      const sec = document.getElementById('pozostale');
      const c = document.getElementById('pozostale-container');
      if(sec && sec.classList.contains('active') && c && /Ładowanie panelu/.test(c.textContent)){
        window.renderPozostale();
      }
    } catch(e){ window.__danacoUsterka && window.__danacoUsterka(e, 'hub-pozostale.js:887'); }
  }, 1200);
})();
