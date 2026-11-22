// Copyright (c) 2026 Danaco Official | Danaco Holding Group Sp. z o.o. All rights reserved.
// Use is subject to license terms: see the LICENSE file or https://www.danaco-group.pl
// https://github.com/DanacoOfficial | support@danaco-group.pl
/* ═════════════════════════════════════════════════════════════
   DANACO HUB — Pulpit operacyjny · REDESIGN (handoff "design_handoff_redesign_css")
   ─────────────────────────────────────────────────────────────
   Wariant podglądowy. Ładowany WYŁĄCZNIE przez DanacoHub.redesign.html
   zamiast hub-pulpit.js. Oryginał (hub-pulpit.js, DanacoHub.html) nietknięty.

   Wierne odwzorowanie referencji (pulpit-data.js + pulpit-claude.js):
   hero (4 akcje + chip CRS + KPI z paskami) · "Wymaga reakcji"
   (terminy ≤3 dni + zadania po terminie) · Terminy (segment + podnagłówki) ·
   Zadania (checkbox) · Przegląd 3-kol (czynności/notatki/pisma) ·
   Danaco Core CRS (kanban + ostatnio zlecone + wydajność).

   DANE: realny vault (getCases / __zbierzWszystkieTerminy / __isArchivedCase /
   settings) + kolejki MCP (/api/inbox-mcp + /api/outbox-mcp) dla sekcji CRS.
   ═════════════════════════════════════════════════════════════ */
(function () {
  'use strict';

  const API = window.__DANACO_API_BASE__ || location.origin;
  /* Wartość idąca do ŁAŃCUCHA JAVASCRIPT wewnątrz atrybutu zdarzenia.
     Zamiana na encje tego nie zabezpiecza: przeglądarka rozkodowuje
     encje, zanim JavaScript zobaczy łańcuch, więc apostrof w danych
     zamyka literał. Patrz zrodlo/wartosci-html.js. */
  const jsA = (wartosc) => (typeof window.__danacoWLancuchuJs === 'function')
    ? window.__danacoWLancuchuJs(wartosc) : esc(wartosc);
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c])); }

  const MIES = ['sty', 'lut', 'mar', 'kwi', 'maj', 'cze', 'lip', 'sie', 'wrz', 'paź', 'lis', 'gru'];
  const MIES_PELNE = ['stycznia', 'lutego', 'marca', 'kwietnia', 'maja', 'czerwca', 'lipca', 'sierpnia', 'września', 'października', 'listopada', 'grudnia'];
  const MIES_MIAN = ['Styczeń', 'Luty', 'Marzec', 'Kwiecień', 'Maj', 'Czerwiec', 'Lipiec', 'Sierpień', 'Wrzesień', 'Październik', 'Listopad', 'Grudzień'];
  const DNI_TYG = ['niedziela', 'poniedziałek', 'wtorek', 'środa', 'czwartek', 'piątek', 'sobota'];
  function todayDate() { const d = new Date(); d.setHours(0, 0, 0, 0); return d; }
  function dni(iso) { if (!iso) return null; if (!window.__locD) return null; try { return Math.ceil((window.__locD(iso) - todayDate()) / 86400000); } catch (e) { return null; } }
  function fmt(iso) { if (!iso) return '—'; try { const d = new Date(iso); return d.getDate() + ' ' + MIES[d.getMonth()] + ' ' + d.getFullYear(); } catch (e) { return iso; } }
  function capitalize(s) { return s ? s[0].toUpperCase() + s.slice(1) : s; }

  const IC = {
    clock: '<circle cx="12" cy="12" r="9"/><polyline points="12 7 12 12 15 14"/>',
    check: '<polyline points="9 11 12 14 22 4"/><path d="M21 12v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11"/>',
    activity: '<polyline points="22 12 18 12 15 21 9 3 6 12 2 12"/>',
    edit: '<path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4 12.5-12.5z"/>',
    file: '<path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/><line x1="16" y1="13" x2="8" y2="13"/><line x1="16" y1="17" x2="8" y2="17"/>',
    alert: '<path d="M10.29 3.86 1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z"/><line x1="12" y1="9" x2="12" y2="13"/><line x1="12" y1="17" x2="12.01" y2="17"/>',
    scale: '<path d="M12 4v16"/><path d="M8 20h8"/><path d="M5 7h14"/><path d="M5 7l-2.6 6a2.6 2.6 0 0 0 5.2 0z"/><path d="M19 7l-2.6 6a2.6 2.6 0 0 0 5.2 0z"/><circle cx="12" cy="4" r="1"/>',
    users: '<path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M23 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/>',
    inbox: '<polyline points="22 12 16 12 14 15 10 15 8 12 2 12"/><path d="M5.45 5.11 2 12v6a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2v-6l-3.45-6.89A2 2 0 0 0 16.76 4H7.24a2 2 0 0 0-1.79 1.11z"/>',
    send: '<line x1="22" y1="2" x2="11" y2="13"/><polygon points="22 2 15 22 11 13 2 9 22 2"/>',
    card: '<rect x="1" y="4" width="22" height="16" rx="2"/><line x1="1" y1="10" x2="23" y2="10"/>',
    award: '<circle cx="12" cy="8" r="6"/><path d="M15.5 13 17 22l-5-3-5 3 1.5-9"/>',
    msg: '<path d="M21 11.5a8.38 8.38 0 0 1-.9 3.8 8.5 8.5 0 0 1-7.6 4.7 8.38 8.38 0 0 1-3.8-.9L3 21l1.9-5.7a8.38 8.38 0 0 1-.9-3.8 8.5 8.5 0 0 1 4.7-7.6 8.38 8.38 0 0 1 3.8-.9h.5a8.48 8.48 0 0 1 8 8v.5z"/>',
    search: '<circle cx="11" cy="11" r="8"/><line x1="21" y1="21" x2="16.65" y2="16.65"/>',
    sparkles: '<path d="M12 3l1.9 5.1L19 10l-5.1 1.9L12 17l-1.9-5.1L5 10l5.1-1.9z"/><path d="M19 15l.8 2.2L22 18l-2.2.8L19 21l-.8-2.2L16 18l2.2-.8z"/>',
    plus: '<line x1="12" y1="5" x2="12" y2="19"/><line x1="5" y1="12" x2="19" y2="12"/>'
  };
  function ic(name) { return '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round">' + (IC[name] || IC.activity) + '</svg>'; }

  /* ═══════════ DANE (realny vault) ═══════════ */
  function getCases() {
    if (window.__VAULT_BY_FOLDER) return Object.values(window.__VAULT_BY_FOLDER);
    try { if (typeof CASES !== 'undefined') return CASES; } catch(e){ window.__danacoUsterka && window.__danacoUsterka(e, 'hub-pulpit.redesign.js:54'); }
    return [];
  }
  function getSettings() { try { return window.__DANACO_SETTINGS || {}; } catch (e) { return {}; } }
  function caseById() { const m = {}; getCases().forEach(c => { m[c.id || c.folder] = c; m[c.folder] = c; }); return m; }
  function _isArch(c) {
    if (typeof window.__isArchivedCase === 'function') return window.__isArchivedCase(c);
    if (c && (c._archived === false || c.archived === false)) return false;
    if (c && (c._archived === true || c.archived === true)) return true;
    const e = String((c && c.etap) || '').toLowerCase();
    if (/(nadzwyczajn|kasacj|wznowieni|skardze konst|skarga konst)/.test(e)) return false;
    return /(zakończ|prawomocn|umorz|archiwum)/.test(e);
  }

  // terminy — single source of truth (jak produkcja); wzbogacone o sąd
  function zbierzTerminy() {
    const by = caseById();
    let out = [];
    if (typeof window.__zbierzWszystkieTerminy === 'function') {
      out = window.__zbierzWszystkieTerminy().map(t => {
        const c = by[t.caseId] || by[t._vaultCase] || {};
        return { data: t.date, opis: t.nazwa, typ: normTyp(t.type), sygn: c.sygnatura || '', klient: c.klient || '', sad: c.sad || c.sad_nazwa || '', case_id: t.caseId || (c.id || c.folder || ''), godz: parseGodz(t.date, t.godzina) };
      });
    } else {
      for (const c of getCases()) for (const t of (c.terminy || [])) out.push({ data: t.data, opis: t.nazwa || t.opis, typ: normTyp(t.typ || t.rodzaj), sygn: c.sygnatura, klient: c.klient, sad: c.sad || '', case_id: c.id || c.folder, godz: parseGodz(t.data, t.godzina) });
    }
    return out.map(t => ({ ...t, d: dni(t.data) })).filter(t => t.d !== null);
  }
  function normTyp(t) { const s = String(t || '').toLowerCase(); if (/rozpraw/.test(s)) return 'rozprawa'; if (/posiedz/.test(s)) return 'posiedzenie'; if (/doręcz|dorecz/.test(s)) return 'doreczenie'; return 'termin'; }
  function parseGodz(date, godzina) { if (godzina) return String(godzina).slice(0, 5); try { const d = new Date(date); if (d.getHours() || d.getMinutes()) return String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0'); } catch(e){ window.__danacoUsterka && window.__danacoUsterka(e, 'hub-pulpit.redesign.js:83'); } return ''; }

  // zadania / zarządzenia (todo + zarzadzenia + localStorage), aktywne
  function zbierzZadania() {
    const items = [];
    const aktywne = z => z && z.status !== 'archiwum' && z.status !== 'zakonczone' && z.status !== 'wykonane' && !z.zakonczone;
    for (const c of getCases()) {
      for (const t of (c.todo || [])) if (aktywne(t)) items.push({ case_id: c.id || c.folder, sygn: c.sygnatura, tytul: t.tytul || (t.tresc || '').slice(0, 90), deadline: t.deadline || t.data || '', prio: normPrio(t.priorytet) });
      for (const z of (c.zarzadzenia || [])) if (aktywne(z)) items.push({ case_id: c.id || c.folder, sygn: c.sygnatura, tytul: z.tytul || (z.tresc || '').slice(0, 90), deadline: z.deadline || z.data || '', prio: normPrio(z.priorytet) });
    }
    try { const arr = JSON.parse(localStorage.getItem('danaco_zarzadzenia') || '[]'); for (const z of arr) if (aktywne(z)) items.push({ case_id: z.caseId || '', sygn: (typeof __caseNameById === 'function' ? __caseNameById(z.caseId) : '') || 'ogólne', tytul: z.tytul || (z.tresc || '').slice(0, 90), deadline: z.deadline || z.data || '', prio: normPrio(z.prio || z.priorytet) }); } catch(e){ window.__danacoUsterka && window.__danacoUsterka(e, 'hub-pulpit.redesign.js:93'); }
    return items;
  }
  function normPrio(p) { const s = String(p || '').toLowerCase(); if (/wysok|crit|high/.test(s)) return 'wysoki'; if (/sredn|śred|med/.test(s)) return 'sredni'; return 'niski'; }

  function zbierzPisma() {
    const out = [];
    for (const c of getCases()) for (const p of (c.pisma || [])) out.push({ sygn: c.sygnatura, tytul: p.tytul || 'Pismo', status: p.status || 'draft', data: p.data || '', case_id: c.id || c.folder });
    return out.sort((a, b) => (b.data || '').localeCompare(a.data || ''));
  }
  function zbierzDziennik() {
    const out = [];
    for (const c of getCases()) for (const d of (c.dziennik || [])) out.push({ typ: d.typ, sygn: c.sygnatura, opis: d.opis || '', data: d.data || '' });
    return out.sort((a, b) => (b.data || '').localeCompare(a.data || ''));
  }
  function zbierzNotatki() {
    const items = [];
    for (const c of getCases()) {
      const arr = c.notatki;
      if (Array.isArray(arr)) for (const n of arr) items.push({ sygn: c.sygnatura, tresc: n.tresc || n.text || '', data: n.data || '' });
      else if (typeof arr === 'string' && arr.trim()) items.push({ sygn: c.sygnatura, tresc: arr, data: '' });
    }
    try { const g = JSON.parse(localStorage.getItem('danaco_notatki') || '[]'); for (const n of g) items.push({ sygn: (typeof __caseNameById === 'function' ? __caseNameById(n.caseId) : '') || 'ogólne', tresc: n.tresc || '', data: n.data || '' }); } catch(e){ window.__danacoUsterka && window.__danacoUsterka(e, 'hub-pulpit.redesign.js:115'); }
    return items.filter(n => (n.tresc || '').trim()).sort((a, b) => (b.data || '').localeCompare(a.data || ''));
  }

  // Eksport agregatorów danych dla zewnętrznych sekcji (np. #zadania — hub-zadania.redesign.js).
  // Domykają się na lokalne zależności (getCases/caseById/__zbierzWszystkieTerminy), więc działają z zewnątrz.
  window.__pulpitData = {
    zadania: zbierzZadania,   // todo + zarządzenia (ze spraw + localStorage), aktywne
    terminy: zbierzTerminy,   // single source of truth + sąd
    pisma: zbierzPisma,
    dziennik: zbierzDziennik,
    notatki: zbierzNotatki
  };

  /* ═══════════ CHIPY ═══════════ */
  function chipKlasa(d) { return d == null ? 'far' : d < 0 ? 'past' : d <= 3 ? 'crit' : d <= 7 ? 'soon' : 'far'; }
  function chipTekst(d) { return d == null ? '—' : d < 0 ? (Math.abs(d) === 1 ? '1 dzień po' : Math.abs(d) + ' dni po') : d === 0 ? 'DZIŚ' : d === 1 ? 'jutro' : 'za ' + d + ' dni'; }
  function prioColor(p) { return p === 'wysoki' ? 'var(--red)' : p === 'sredni' ? 'var(--amber)' : 'var(--text-4)'; }
  const TYP_TERM = { rozprawa: { icon: 'scale' }, termin: { icon: 'clock' }, posiedzenie: { icon: 'users' }, doreczenie: { icon: 'inbox' } };
  const TYP_DZ = { pismo_wyslane: { icon: 'send', lbl: 'Pismo wysłane' }, pismo_odebrane: { icon: 'inbox', lbl: 'Doręczenie' }, rozprawa: { icon: 'scale', lbl: 'Rozprawa' }, wokanda_zmiana: { icon: 'clock', lbl: 'Zmiana wokandy' }, oplata: { icon: 'card', lbl: 'Opłata' }, wniosek: { icon: 'file', lbl: 'Wniosek' }, wyrok: { icon: 'award', lbl: 'Wyrok' }, apelacja_termin: { icon: 'clock', lbl: 'Start terminu' }, konsultacja: { icon: 'msg', lbl: 'Konsultacja' }, notatka: { icon: 'edit', lbl: 'Notatka' }, inne: { icon: 'activity', lbl: 'Inne' } };

  /* ═══════════ SZKIELET (raz) ═══════════ */
  function buildShell() {
    const sec = document.getElementById('pulpit');
    if (!sec || document.getElementById('pul-redesign-root')) return;
    sec.innerHTML = `
    <div id="pul-redesign-root">
      <div class="sec-head pulpit-banner-xl">
        <div class="sec-head-main">
          <h2 class="sec-title" id="pulpit-greeting">Witaj na pulpicie</h2>
              <p class="sec-desc" id="pulpit-subtitle">Ładowanie stanu kancelarii…</p>
              <div class="pul-hero-actions">
                <button class="pul-qa primary" onclick="(document.getElementById('new-case-btn')||{click:()=>0}).click()">${ic('plus')}Nowa sprawa</button>
                <button class="pul-qa" onclick="goTab('edytor-pism')">${ic('edit')}Nowe pismo</button>
                <button class="pul-qa" onclick="goTab('terminy')">${ic('clock')}Terminarz</button>
              </div>
        </div>
      </div>

      <div class="pul-kpi-row" id="pulpit-kpi"></div>

      <div id="pulpit-critical-alert"></div>

      <div class="zone-label">Plan pracy</div>
      <div class="pul-row-1">
        <div class="card pul-fixed">
          <div class="card-head">
            <div class="card-title"><span class="ct-ic">${ic('clock')}</span>Najbliższe terminy procesowe <span class="ct-cnt" id="pul-terminy-count">0</span></div>
            <div class="pul-seg" id="pul-term-seg">
              <button class="pul-seg-btn" data-z="0">Dziś</button>
              <button class="pul-seg-btn active" data-z="7">7 dni</button>
              <button class="pul-seg-btn" data-z="14">14 dni</button>
              <button class="pul-seg-btn" data-z="30">30 dni</button>
            </div>
          </div>
          <div class="card-body" id="pulpit-terminy-list"><div class="pul-empty">Ładowanie…</div></div>
        </div>
        <div class="card pul-fixed">
          <div class="card-head"><div class="card-title"><span class="ct-ic">${ic('edit')}</span>Notatki</div><button class="card-action" onclick="goTab('notatki')">Wszystkie →</button></div>
          <div class="card-body" id="pulpit-recent-notatki"><div class="pul-empty">Ładowanie…</div></div>
        </div>
        <div class="card pul-fixed">
          <div class="card-head">
            <div class="card-title"><span class="ct-ic">${ic('check')}</span>Zadania <span class="ct-cnt" id="pul-zadania-count">0</span></div>
            <button class="card-action" onclick="goTab('zarzadzenia')">Wszystkie →</button>
          </div>
          <div class="card-body" id="pulpit-zadania-list"><div class="pul-empty">Ładowanie…</div></div>
        </div>
      </div>

      <div class="zone-label">Przegląd kancelarii</div>
      <div class="pul-row-3">
        <div class="card pul-fixed">
          <div class="card-head"><div class="card-title"><span class="ct-ic">${ic('activity')}</span>Ostatnie czynności</div><button class="card-action" onclick="goTab('dziennik')">Dziennik →</button></div>
          <div class="card-body" id="pulpit-recent-dziennik"><div class="pul-empty">Ładowanie…</div></div>
        </div>
        <div class="card pul-fixed">
          <div class="card-head"><div class="card-title"><span class="ct-ic">${ic('activity')}</span>Ostatnie aktywności w sprawie</div><button class="card-action" onclick="goTab('sprawy')">Sprawy →</button></div>
          <div class="card-body" id="pulpit-recent-aktywnosci"><div class="pul-empty">Ładowanie…</div></div>
        </div>
        <div class="card pul-fixed">
          <div class="card-head"><div class="card-title"><span class="ct-ic">${ic('file')}</span>Pisma procesowe</div><button class="card-action" onclick="goTab('pisma-robocze')">Wszystkie →</button></div>
          <div class="card-body" id="pulpit-recent-pisma-v"><div class="pul-empty">Ładowanie…</div></div>
        </div>
      </div>


      <div style="display:none">
        <div id="pulpit-recent-cases"></div><div id="pulpit-recent-pisma"></div><div id="pulpit-recent-zarzadzenia"></div>
        <div id="kpi-cases-num"></div><div id="kpi-cases-sub"></div><div id="kpi-terms-num"></div><div id="kpi-terms-sub"></div>
        <div id="kpi-docs-num"></div><div id="kpi-docs-sub"></div><div id="kpi-ready-num"></div><div id="kpi-ready-sub"></div>
        <!-- KOMPAT: elementy używane przez setActiveCase()/openCase() — bez nich klik w sprawę wywala null.querySelector -->
        <div id="pulpit-banner" class="banner">
          <div class="banner-ic" aria-hidden="true"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 0 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 0 1-2.83-2.83l.06-.06A1.65 1.65 0 0 0 4.68 15a1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 0 1 2.83-2.83l.06.06A1.65 1.65 0 0 0 9 4.68a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 0 1 2.83 2.83l-.06.06A1.65 1.65 0 0 0 19.4 9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z"/></svg></div>
          <div class="banner-body">
            <div class="banner-head"><div class="banner-title">Sprawa</div><div class="banner-tag">W toku</div></div>
            <div id="pulpit-banner-text" class="banner-text"></div>
          </div>
        </div>
        <div id="alert-board"></div>
        <table><tbody id="pulpit-cases-tbody"></tbody></table>
        <div id="pulpit-urgency"></div>
      </div>
    </div>`;

    const seg = document.getElementById('pul-term-seg');
    if (seg) seg.querySelectorAll('.pul-seg-btn').forEach(b => b.addEventListener('click', () => {
      seg.querySelectorAll('.pul-seg-btn').forEach(x => x.classList.remove('active'));
      b.classList.add('active'); _zakres = parseInt(b.dataset.z, 10); renderTerminy();
    }));
  }
  let _zakres = 7;

  /* ═══════════ HERO ═══════════ */
  function renderHero() {
    const g = document.getElementById('pulpit-greeting'); if (!g) return;
    const s = getSettings(); const op = s.operator || {};
    const imie = op.imie || 'Operator'; const tyt = op.tytul_zawodowy || op.tytul || '';
    const imiePierwsze = imie.split(/\s+/)[0];
    const t = new Date(); const h = t.getHours();
    const pora = h < 6 ? 'Dobranoc' : h < 12 ? 'Dzień dobry' : h < 18 ? 'Miło Cię widzieć' : 'Dobry wieczór';
    const term = zbierzTerminy();
    const zad = zbierzZadania();
    const dzisTerm = term.filter(x => x.d === 0);
    const dzisTxt = dzisTerm.length ? `${dzisTerm.length} ${dzisTerm.length === 1 ? 'termin' : dzisTerm.length < 5 ? 'terminy' : 'terminów'}${dzisTerm[0].typ === 'rozprawa' || dzisTerm[0].godz ? ` (m.in. ${dzisTerm[0].typ === 'rozprawa' ? 'rozprawę' : 'termin'}${dzisTerm[0].godz ? ' ' + dzisTerm[0].godz : ''})` : ''}` : 'brak terminów';
    g.innerHTML = `${pora}, ${esc(imiePierwsze)}`;
    const sub = document.getElementById('pulpit-subtitle');
    if (sub) sub.innerHTML = `Jest ${DNI_TYG[t.getDay()]}, ${t.getDate()} ${MIES_PELNE[t.getMonth()]} ${t.getFullYear()}. Masz dziś <strong>${dzisTxt}</strong> i jeszcze <strong>${zad.length}</strong> ${zad.length === 1 ? 'rzecz' : 'rzeczy'} do ogarnięcia — zacznijmy od najpilniejszych.`;
    setText('pulpit-day-num', t.getDate());
    setText('pulpit-month', MIES_MIAN[t.getMonth()] + ' ' + t.getFullYear());
    setText('pulpit-dow', capitalize(DNI_TYG[t.getDay()]));
  }
  function setText(id, v) { const e = document.getElementById(id); if (e) e.textContent = v; }

  /* ═══════════ KPI ═══════════ */
  const KPI_IC = {
    terminy: `<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="9"/><polyline points="12 7 12 12 15 14"/></svg>`,
    sprawy: `<svg viewBox="0 0 24 24"><path d="M22 19a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5l2 3h9a2 2 0 0 1 2 2z"/></svg>`,
    zarzadzenia: `<svg viewBox="0 0 24 24"><polyline points="9 11 12 14 22 4"/><path d="M21 12v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11"/></svg>`,
    pisma: `<svg viewBox="0 0 24 24"><path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"/><path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"/></svg>`
  };
  async function renderKpi() {
    const cases = getCases();
    const baza = cases.length;
    const toku = cases.filter(c => !_isArch(c)).length;
    const arch = baza - toku;
    const term = zbierzTerminy();
    const t7 = term.filter(x => x.d >= 0 && x.d <= 7).length;
    const tk = term.filter(x => x.d >= 0 && x.d <= 3).length;
    const t30 = term.filter(x => x.d >= 0 && x.d <= 30).length;
    const tPo = term.filter(x => x.d < 0).length;
    const tPrzysz = term.filter(x => x.d >= 0).length;
    const zad = zbierzZadania();
    const zadPo = zad.filter(z => z.deadline && dni(z.deadline) < 0).length;
    const zadWys = zad.filter(z => !z.done).length;
    const pisma = zbierzPisma();
    const pismaTok = pisma.filter(p => p.status !== 'zlozone').length;
    const pismaGot = pisma.filter(p => p.status === 'gotowe').length;
    const pismaZloz = pisma.filter(p => p.status === 'zlozone').length;
    const cards = [
      {
        // Wielkością główną jest liczba, która wymaga działania. Etykieta
        // nazywa okno tej liczby, a podpis wymienia pozostałe okna — żeby
        // żadna z czterech liczb terminów nie stała bez zakresu (I-15b).
        tab: 'terminy', acc: 'red',
        lbl: tPo ? 'Terminy po terminie' : 'Terminy · 7 dni',
        val: tPo || t7,
        icon: KPI_IC.terminy, iconCol: 'var(--red)',
        sub: tPo
          ? `${t7} w ciągu 7 dni · ${tPrzysz} przyszłych`
          : (tk ? `${tk} krytyczne (≤3 dni) · ${tPrzysz} przyszłych`
                : `${t30} w ciągu 30 dni · ${tPrzysz} przyszłych`),
        subCls: (tPo || tk) ? 'red' : ''
      },
      {
        tab: 'sprawy', acc: 'gold', lbl: 'Sprawy w toku', val: toku, icon: KPI_IC.sprawy, iconCol: 'var(--gold-dark)',
        sub: `z ${baza} w bazie · ${arch} archiwalnych`, subCls: ''
      },
      {
        tab: 'zarzadzenia', acc: 'amber', lbl: 'Zadania otwarte', val: zadWys, icon: KPI_IC.zarzadzenia, iconCol: 'var(--amber)',
        sub: zadPo ? `${zadPo} po terminie!` : 'Wszystkie w terminie', subCls: zadPo ? 'amber' : 'green'
      },
      {
        tab: 'pisma-robocze', acc: 'green', lbl: 'Pisma w toku', val: pismaTok, icon: KPI_IC.pisma, iconCol: 'var(--green)',
        sub: pismaGot ? `${pismaGot} gotowe do złożenia` : `${pismaZloz} złożonych`, subCls: pismaGot ? 'green' : ''
      }
    ];
    const wrap = document.getElementById('pulpit-kpi'); if (!wrap) return;
    wrap.innerHTML = cards.map(c => `
      <button class="kpi pul-kpi kpi-acc-${c.acc}" data-tab="${c.tab}">
        <div class="kpi-header">
          <div class="kpi-ic-wrap" style="color:${c.iconCol}">${c.icon}</div>
          <div class="kpi-label">${c.lbl}</div>
        </div>
        <div class="kpi-value">${c.val}</div>
        <div class="kpi-sub ${c.subCls}">${c.sub}</div>
      </button>`).join('');
    wrap.querySelectorAll('.pul-kpi').forEach(el => el.addEventListener('click', () => window.goTab && window.goTab(el.dataset.tab)));
  }

  /* ═══════════ WYMAGA REAKCJI ═══════════ */
  function renderCritical() {
    const box = document.getElementById('pulpit-critical-alert'); if (!box) return;
    const kTerm = zbierzTerminy().filter(x => x.d >= 0 && x.d <= 3).map(x => ({ kind: 'termin', ...x }));
    const kZad = zbierzZadania().filter(x => x.deadline && dni(x.deadline) < 0).map(x => ({ kind: 'zadanie', ...x, d: dni(x.deadline) }));
    const all = kTerm.concat(kZad).sort((a, b) => a.d - b.d);
    if (!all.length) { box.style.display = 'none'; box.innerHTML = ''; return; }
    box.style.display = '';
    box.innerHTML = `
      <div class="pul-alert">
        <div class="pul-alert-main">
          <div class="pul-alert-head">
            <div class="pul-alert-title"><span class="pul-alert-ic">${ic('alert')}</span> Wymaga reakcji — ${all.length} ${all.length === 1 ? 'pozycja' : all.length < 5 ? 'pozycje' : 'pozycji'}</div>
            <div class="pul-alert-tag">Priorytet dnia</div>
          </div>
          <div class="pul-alert-list">
            ${all.map(it => {
      const isTerm = it.kind === 'termin';
      return `<div class="pul-alert-item" onclick="openCase&&openCase('${jsA(it.case_id || '')}')">
                <div class="pul-ai-when"><span class="pul-chip ${isTerm ? chipKlasa(it.d) : 'past'}">${chipTekst(it.d)}</span></div>
                <div class="pul-ai-sygn" title="${esc(it.sygn || '')}">${esc(it.sygn || '—')}</div>
                <div class="pul-ai-opis">${ic(isTerm ? (TYP_TERM[it.typ] ? TYP_TERM[it.typ].icon : 'clock') : 'check')}<span class="t">${esc(it.opis || it.tytul)}${isTerm && it.godz ? ' · ' + it.godz : ''}</span></div>
                <div class="pul-ai-meta">${esc(isTerm ? (it.klient || '') : 'zadanie po terminie')}</div>
                <button class="pul-ai-go">Otwórz →</button>
              </div>`;
    }).join('')}
          </div>
        </div>
      </div>`;
  }

  /* ═══════════ TERMINY ═══════════ */
  function renderTerminy() {
    const target = document.getElementById('pulpit-terminy-list'); if (!target) return;
    const z = _zakres;
    const lista = zbierzTerminy().filter(x => z === 0 ? x.d === 0 : (x.d >= 0 && x.d <= z)).sort((a, b) => a.d - b.d);
    setText('pul-terminy-count', lista.length);
    if (!lista.length) { target.innerHTML = `<div class="pul-empty">Brak terminów w tym zakresie. <a href="#" onclick="goTab('terminy');return false">Otwórz terminarz →</a></div>`; return; }
    const grupy = [
      { lbl: 'Dziś', f: d => d === 0 }, { lbl: 'W tym tygodniu', f: d => d >= 1 && d <= 7 },
      { lbl: 'W ciągu 2 tygodni', f: d => d >= 8 && d <= 14 }, { lbl: 'Później', f: d => d >= 15 }
    ];
    const rowHtml = t => {
      const tt = TYP_TERM[t.typ] || TYP_TERM.termin;
      const sub = [t.sygn ? `<span class="mono">${esc(t.sygn)}</span>` : '', esc(t.klient || ''), esc(t.sad || '')].filter(Boolean).join(' · ');
      return `<div class="pul-row lnk" onclick="openCase&&openCase('${jsA(t.case_id || '')}')">
        <div class="pul-tic ${t.typ}">${ic(tt.icon)}</div>
        <div class="pul-row-body">
          <div class="pul-row-title">${esc(t.opis || 'termin')}${t.godz ? `<span class="pul-godz">${t.godz}</span>` : ''}</div>
          <div class="pul-row-sub">${sub}</div>
        </div>
        <div class="pul-row-end"><span class="pul-chip ${chipKlasa(t.d)}">${chipTekst(t.d)}</span><span class="pul-row-date">${fmt(t.data)}</span></div>
      </div>`;
    };
    const active = grupy.map(g => ({ lbl: g.lbl, items: lista.filter(t => g.f(t.d)) })).filter(g => g.items.length);
    const useHeaders = active.length > 1;
    target.innerHTML = active.map(g => (useHeaders ? `<div class="pul-subhead">${g.lbl} · ${g.items.length}</div>` : '') + g.items.map(rowHtml).join('')).join('');
  }

  /* ═══════════ ZADANIA (checkbox, odhaczanie wizualne — podgląd) ═══════════ */
  let _zadDone = {};
  function renderZadania() {
    const target = document.getElementById('pulpit-zadania-list'); if (!target) return;
    const live = zbierzZadania().filter(z => !_zadDone[z.case_id + '|' + z.tytul]).sort((a, b) => (a.deadline || '9').localeCompare(b.deadline || '9'));
    setText('pul-zadania-count', live.length);
    if (!live.length) { target.innerHTML = `<div class="pul-empty">Brak otwartych zadań. <a href="#" onclick="goTab('zarzadzenia');return false">Dodaj zarządzenie →</a></div>`; return; }
    target.innerHTML = live.map(z => {
      const d = z.deadline ? dni(z.deadline) : null;
      return `<div class="pul-row pul-row-zad" data-key="${esc(z.case_id + '|' + z.tytul)}">
        <button class="pul-check" aria-label="Odhacz (podgląd)"></button>
        <div class="pul-row-body" onclick="openCase&&openCase('${jsA(z.case_id || '')}')">
          <div class="pul-row-title"><span class="pul-prio" style="background:${prioColor(z.prio)}"></span>${esc(z.tytul)}</div>
          <div class="pul-row-sub"><span class="mono">${esc(z.sygn || 'ogólne')}</span></div>
        </div>
        <div class="pul-row-end"><span class="pul-chip ${chipKlasa(d)}">${chipTekst(d)}</span><span class="pul-row-date">${z.deadline ? fmt(z.deadline) : '—'}</span></div>
      </div>`;
    }).join('');
    target.querySelectorAll('.pul-row-zad .pul-check').forEach(btn => btn.addEventListener('click', e => {
      e.stopPropagation(); const row = btn.closest('.pul-row-zad'); row.classList.add('done');
      setTimeout(() => { _zadDone[row.dataset.key] = true; renderZadania(); renderKpi(); renderCritical(); if (window.__pulToast) window.__pulToast('Odhaczone w podglądzie ✓'); }, 420);
    }));
  }

  /* ═══════════ DZIENNIK ═══════════ */
  function renderDziennik() {
    const target = document.getElementById('pulpit-recent-dziennik'); if (!target) return;
    const wpisy = zbierzDziennik().slice(0, 8);
    if (!wpisy.length) { target.innerHTML = `<div class="pul-empty">Brak wpisów w dziennikach spraw.</div>`; return; }
    target.innerHTML = wpisy.map(d => {
      const dd = dni(d.data); const rel = dd === 0 ? 'dziś' : dd === -1 ? 'wczoraj' : (dd == null ? '—' : Math.abs(dd) + ' dni temu');
      const meta = TYP_DZ[d.typ] || { icon: 'activity', lbl: d.typ || '—' };
      return `<div class="pul-tl-row">
        <div class="pul-tl-ic">${ic(meta.icon)}</div>
        <div class="pul-tl-body"><div class="pul-row-title">${esc(meta.lbl)}</div><div class="pul-row-sub"><span class="mono">${esc(d.sygn || '—')}</span> · ${esc((d.opis || '').slice(0, 70))}</div></div>
        <div class="pul-tl-when">${rel}</div>
      </div>`;
    }).join('');
  }

  /* ═══════════ OSTATNIE AKTYWNOŚCI W SPRAWIE (rollup per sprawa) ═══════════ */
  function renderAktywnosciWSprawie() {
    const target = document.getElementById('pulpit-recent-aktywnosci'); if (!target) return;
    const dz = zbierzDziennik(); // posortowane malejąco po dacie
    const byCase = new Map();
    for (const d of dz) { const key = d.sygn || '—'; if (!byCase.has(key)) byCase.set(key, d); } // pierwszy = najnowszy
    const items = Array.from(byCase.values()).slice(0, 8);
    if (!items.length) { target.innerHTML = `<div class="pul-empty">Brak aktywności w sprawach.</div>`; return; }
    target.innerHTML = items.map(d => {
      const dd = dni(d.data); const rel = dd === 0 ? 'dziś' : dd === -1 ? 'wczoraj' : (dd == null ? '—' : Math.abs(dd) + ' dni temu');
      const meta = TYP_DZ[d.typ] || { icon: 'activity', lbl: d.typ || '—' };
      return `<div class="pul-tl-row">
        <div class="pul-tl-ic">${ic(meta.icon)}</div>
        <div class="pul-tl-body"><div class="pul-row-title"><span class="mono">${esc(d.sygn || '—')}</span></div><div class="pul-row-sub">${esc(meta.lbl)} · ${esc((d.opis || '').slice(0, 60))}</div></div>
        <div class="pul-tl-when">${rel}</div>
      </div>`;
    }).join('');
  }

  /* ═══════════ NOTATKI ═══════════ */
  function renderNotatki() {
    const target = document.getElementById('pulpit-recent-notatki'); if (!target) return;
    const items = zbierzNotatki().slice(0, 6);
    if (!items.length) { target.innerHTML = `<div class="pul-empty">Brak notatek. <a href="#" onclick="goTab('notatki');return false">Dodaj notatkę →</a></div>`; return; }
    target.innerHTML = items.map(n => `
      <div class="pul-row pul-row-note lnk">
        <div class="pul-row-body">
          <div class="pul-note-tresc">${esc(n.tresc)}</div>
          <div class="pul-row-sub"><span class="mono">${esc(n.sygn || 'ogólne')}</span>${n.data ? ' · ' + fmt(n.data) : ''}</div>
        </div>
      </div>`).join('');
  }

  /* ═══════════ PISMA ═══════════ */
  const STAT_PISMA = { gotowe: { lbl: 'gotowe', col: 'var(--gold-dark)' }, draft_claude: { lbl: 'draft', col: 'var(--amber)' }, draft: { lbl: 'draft', col: 'var(--text-3)' }, zlozone: { lbl: 'złożone', col: 'var(--green)' } };
  function renderPisma() {
    const target = document.getElementById('pulpit-recent-pisma-v'); if (!target) return;
    const pisma = zbierzPisma().slice(0, 8);
    if (!pisma.length) { target.innerHTML = `<div class="pul-empty">Brak pism w bazie. <a href="#" onclick="goTab('edytor-pism');return false">Edytor pism →</a></div>`; return; }
    target.innerHTML = pisma.map(p => {
      const s = STAT_PISMA[p.status] || { lbl: p.status, col: 'var(--text-3)' };
      return `<div class="pul-row pul-row-pismo lnk" onclick="openCase&&openCase('${jsA(p.case_id || '')}')">
        <div class="pul-row-body"><div class="pul-row-title">${esc(p.tytul)}</div><div class="pul-row-sub"><span class="mono">${esc(p.sygn || '—')}</span>${p.data ? ' · ' + fmt(p.data) : ''}</div></div>
        <div class="pul-row-end"><span class="pul-status" style="color:${s.col};border-color:${s.col}">${esc(s.lbl)}</span></div>
      </div>`;
    }).join('');
  }

  /* ═══════════ CRS — z kolejek MCP (/api/inbox-mcp + /api/outbox-mcp) ═══════════ */
  const PRESET_META = {
    analiza_pelna: { lbl: 'Pełna analiza', icon: 'activity' },
    karta: { lbl: 'Karta kontrolna', icon: 'check' },
    dossier: { lbl: 'Dossier', icon: 'file' },
    ewidencja: { lbl: 'Ewidencja', icon: 'search' },
    metadane: { lbl: 'Metadane', icon: 'search' },
    opis_pulpit: { lbl: 'Opis na pulpit', icon: 'activity' },
    streszczenia: { lbl: 'Streszczenia', icon: 'file' },
    terminarz: { lbl: 'Terminarz', icon: 'clock' },
    terminy: { lbl: 'Terminy', icon: 'clock' },
    kalendarz: { lbl: 'Kalendarz', icon: 'clock' },
    mapa: { lbl: 'Mapa sprawy', icon: 'file' },
    ekstrakcja: { lbl: 'Ekstrakcja', icon: 'search' },
    pismo: { lbl: 'Pismo', icon: 'edit' },
    analiza: { lbl: 'Analiza prawna', icon: 'activity' },
  };
  function presetMeta(p) { const k = String(p || '').toLowerCase(); for (const key in PRESET_META) if (k.indexOf(key) >= 0) return PRESET_META[key]; return { lbl: p || 'Zadanie', icon: 'msg' }; }
  function shortSygn(s) { return String(s || '').split('(')[0].trim(); }
  function relTime(iso) { if (!iso) return ''; const ms = Date.now() - new Date(iso).getTime(); if (ms < 0) return ''; const min = Math.floor(ms / 60000); if (min < 1) return 'przed chwilą'; if (min < 60) return min + ' min temu'; const hr = Math.floor(min / 60); if (hr < 24) return hr + ' godz. temu'; const d = Math.floor(hr / 24); return d === 1 ? 'wczoraj' : d + ' dni temu'; }

  async function fetchJSON(url) { try { const r = await fetch(API + url, { cache: 'no-store' }); if (r.ok) return await r.json(); } catch(e){ window.__danacoUsterka && window.__danacoUsterka(e, 'hub-pulpit.redesign.js:471'); } return null; }

  async function renderCRS() {
    const outbox = (await fetchJSON('/api/outbox-mcp')) || { items: [] };
    const inbox = (await fetchJSON('/api/inbox-mcp')) || { items: [] };
    // Listę zleceń budujemy z INBOXU — to on niesie metadane (preset, sygnatura,
    // status). Outbox ma tylko etap+wynik (bez sygnatury) → dawał placeholder
    // "Zadanie". Wynik (zakończono/werdykt) dołączamy z outboxu po id zlecenia.
    const obById = {}; (outbox.items || []).forEach(o => { const k = o.id || o.job_id || o.nazwa; if (k) obById[k] = o; });
    let jobs = (inbox.items || []).map(it => joinJob(it, obById[it.id || it.job_id] || it));
    jobs.sort((a, b) => (b.ts || '').localeCompare(a.ts || ''));
    jobs = jobs.slice(0, 50);   // ostatnie zlecenia (zabezpieczenie przed historycznym narostem)
    const backlog = (inbox.items || []).filter(it => /^(NOWE|PRZETWARZANE)$/i.test(String(it.status || ''))).length;

    renderKanban(jobs);
    renderTasks(jobs);
    renderStats(jobs, backlog);
  }

  // Chip „CRS połączony" — REALNY status silnika z /api/engine/status.
  // Pokazujemy TYLKO gdy silnik faktycznie dostępny; offline = chip ukryty
  // (żeby nie było martwego/nieprawdziwego pola).
  async function renderEngineStatus() {
    const chip = document.getElementById('crs-status-chip'); if (!chip) return;
    let st = null;
    try { const r = await fetch(API + '/api/engine/status', { cache: 'no-store' }); if (r.ok) st = await r.json(); } catch(e){ window.__danacoUsterka && window.__danacoUsterka(e, 'hub-pulpit.redesign.js:496'); }
    if (st && st.available) {
      chip.style.display = '';
      setText('crs-status-state', 'połączony');
      const dot = chip.querySelector('.crs-dot'); if (dot) dot.style.background = 'var(--green)';
    } else {
      chip.style.display = 'none';
    }
  }
  function joinJob(src, ob) {
    const status = String((ob && ob.status) || '').toUpperCase();
    let col = 'progress';
    if (status === 'GOTOWE' || status === 'OK' || status === 'WYKONANE') col = 'done';
    else if (status === 'DO_PRZEGLADU' || status === 'PRZEGLAD') col = 'review';
    else if (status === 'DO_AKCEPTACJI' || status === 'AKCEPTACJA') col = 'accept';
    else if (status === 'BLAD' || status === 'ERROR') col = 'review';
    const preset = src.preset || src.etap || (ob && ob.etap) || '';
    const pm = presetMeta(preset);
    return { id: src.id || src.job_id, caseRef: src.case_folder || src.case_id || src.sygnatura || '', stRaw: status, sygn: shortSygn(src.sygnatura) || shortSygn(src.case_folder) || '—', preset, lbl: pm.lbl, icon: pm.icon, col, ts: (ob && ob.zakonczono) || src.utworzono || src.zlecono || '' };
  }
  const COLS = [['done', 'Wykonane', 'var(--green)'], ['progress', 'W toku', 'var(--steel)'], ['review', 'Do przeglądu', 'var(--amber)'], ['accept', 'Do akceptacji', 'var(--gold-dark)']];
  const ST_LBL = { done: 'wykonane', progress: 'w toku', review: 'do przeglądu', accept: 'do akceptacji' };
  function renderKanban(jobs) {
    const el = document.getElementById('pul-crs-kanban'); if (!el) return;
    if (!jobs.length) { el.innerHTML = `<div class="pul-empty">Brak zadań w kolejce CRS. <a href="#" onclick="window.__crsAssist&&window.__crsAssist();return false">Zleć zadanie →</a></div>`; setText('crs-kanban-count', 0); return; }
    el.innerHTML = `<div class="crs-kanban">${COLS.map(([k, lbl, col]) => {
      const items = jobs.filter(j => j.col === k);
      return `<div class="crs-col">
        <div class="crs-col-h"><span class="crs-col-dot" style="background:${col}"></span>${lbl}<span class="n">${items.length}</span></div>
        ${items.length ? items.slice(0, 8).map(t => `<div class="crs-tk" style="cursor:pointer" data-cref="${esc(t.caseRef)}" onclick="this.dataset.cref&&window.openCase&&openCase(this.dataset.cref)" title="Otwórz sprawę: ${esc(t.sygn)}"><div class="crs-tk-t">${esc(t.lbl)} — ${esc(t.sygn)}</div><div class="crs-tk-m"><span class="crs-tk-sygn">${esc(t.sygn)}</span><span class="crs-tk-typ">${t.stRaw === 'BLAD' ? '⚠ błąd' : esc(t.lbl)}</span></div></div>`).join('') + (items.length > 8 ? `<div class="crs-col-empty">+${items.length - 8} więcej</div>` : '') : '<div class="crs-col-empty">—</div>'}
      </div>`;
    }).join('')}</div>`;
    setText('crs-kanban-count', jobs.length);
  }
  function renderTasks(jobs) {
    const el = document.getElementById('pul-crs-tasks'); if (!el) return;
    if (!jobs.length) { el.innerHTML = `<div class="pul-empty">Brak historii zleceń CRS.</div>`; setText('crs-tasks-count', 0); return; }
    el.innerHTML = jobs.slice(0, 12).map(t => `<div class="crs-row" style="cursor:pointer" data-cref="${esc(t.caseRef)}" onclick="this.dataset.cref&&window.openCase&&openCase(this.dataset.cref)" title="Otwórz sprawę: ${esc(t.sygn)}">
      <div class="crs-ric">${ic(t.icon)}</div>
      <div class="crs-rb"><div class="crs-rt">${esc(t.lbl)} — ${esc(t.sygn)}</div><div class="crs-rs"><span class="mono">${esc(t.sygn)}</span> · ${esc(t.lbl)}</div></div>
      <div class="crs-re"><span class="crs-st ${t.col}">${t.stRaw === 'BLAD' ? 'błąd' : ST_LBL[t.col]}</span><span class="crs-when">${esc(relTime(t.ts))}</span></div>
    </div>`).join('');
    setText('crs-tasks-count', jobs.length);
  }
  function renderStats(jobs, backlog) {
    const el = document.getElementById('pul-crs-stats'); if (!el) return;
    const react = jobs.filter(j => j.col === 'review' || j.col === 'accept').length;
    const last = jobs.length ? relTime(jobs[0].ts) : '—';
    const rows = [
      ['check', 'Zakończone zlecenia', String(jobs.length), ''],
      ['award', 'Wymaga reakcji', String(react), ''],
      ['clock', 'Ostatnie', last || '—', ''],
      ['msg', 'W kolejce (backlog)', String(backlog || 0), '']
    ];
    el.innerHTML = rows.map(([i, l, v, u]) => `<div class="crs-stat">
      <div class="crs-stat-ic">${ic(i)}</div>
      <div class="crs-stat-b"><div class="crs-stat-l">${esc(l)}</div></div>
      <div class="crs-stat-v">${esc(v)}${u ? ` <span class="u">${esc(u)}</span>` : ''}</div>
    </div>`).join('');
  }
  // Asystent CRS / „Zleć zadanie Claude" — realny modal zleceń (openZleceniaModal z hub-sprawa-akcje.js);
  // fallback: widok silnika.
  window.__crsAssist = function () {
    // „Zleć zadanie" = ZLECENIE zadania silnikowi AI (prompt do Claude), NIE podgląd kolejki.
    // Aktywna sprawa → modal zlecenia (pełna synteza); brak sprawy → sekcja szablonów (wybór zadania).
    if (window.CURRENT_CASE && window.openSzablonModal) { openSzablonModal('pelna_synteza'); return; }
    if (window.toast) window.toast('Wybierz sprawę, dla której zlecić zadanie silnikowi AI', 'info');
    if (window.goTab) goTab('szablony');
  };

  /* toast */
  window.__pulToast = window.__pulToast || function (msg) {
    let t = document.getElementById('pul-toast');
    if (!t) { t = document.createElement('div'); t.id = 'pul-toast'; t.className = 'pul-toast'; document.body.appendChild(t); }
    t.textContent = msg; t.classList.add('show'); clearTimeout(t._t); t._t = setTimeout(() => t.classList.remove('show'), 2200);
  };

  /* ═══════════ CSS (z referencji handoffu; zakres #pulpit) ═══════════ */
  function injectStyles() {
    if (document.getElementById('pulpit-redesign-styles')) return;
    const s = document.createElement('style'); s.id = 'pulpit-redesign-styles';
    s.textContent = `
      #pulpit .pulpit-banner-xl{background:linear-gradient(135deg,var(--card) 0%,var(--gold-ghost) 100%)}
      #pulpit .row{display:flex}#pulpit .between{justify-content:space-between}
      #pulpit .pul-hero-actions{display:flex;gap:10px;margin-top:20px;flex-wrap:wrap}
      #pulpit .pul-qa{display:inline-flex;align-items:center;gap:8px;padding:10px 15px;border-radius:var(--dn-r-md);font:600 var(--dn-fs-sm) var(--ff);border:1px solid var(--border);background:var(--card);color:var(--text-2);transition: background-color .15s var(--ease), border-color .15s var(--ease), color .15s var(--ease), box-shadow .15s var(--ease), opacity .15s var(--ease), transform .15s var(--ease), filter .15s var(--ease)}
      #pulpit .pul-qa svg{width:15px;height:15px;flex-shrink:0}
      #pulpit .pul-qa:hover{border-color:var(--gold);color:var(--text);box-shadow:var(--sh-2);transform:translateY(-1px)}
      #pulpit .pul-qa.primary{background:linear-gradient(135deg,var(--gold),var(--gold-dark));color:#fff;border-color:var(--gold-dark);box-shadow:0 2px 8px rgba(150,118,42,0.25)}
      #pulpit .pul-qa.primary svg{stroke:#fff}
      #pulpit .crs-status{display:inline-flex;align-items:center;gap:8px;font:600 var(--dn-fs-sm) var(--ff);color:var(--text-2);background:var(--card);border:1px solid var(--border);border-radius:var(--dn-r-md);padding:9px 14px;box-shadow:var(--sh-1)}
      #pulpit .crs-dot{width:8px;height:8px;border-radius:50%;background:var(--green);animation:crsPulse 2.2s infinite}
      @keyframes crsPulse{0%{box-shadow:0 0 0 0 rgba(74,122,96,0.45)}70%{box-shadow:0 0 0 7px rgba(74,122,96,0)}100%{box-shadow:0 0 0 0 rgba(74,122,96,0)}}
      #pulpit .crs-q{font:600 var(--dn-fs-xs) var(--ff);color:var(--gold-dark);background:var(--gold-ghost);padding:2px 8px;border-radius:var(--dn-r-xl);margin-left:2px}

      /* KPI karty */
      #pulpit .pul-kpi-row{display:grid;grid-template-columns:repeat(4,1fr);gap:16px;margin:0 0 18px}
      #pulpit .pul-kpi-row .pul-kpi{position:relative;display:flex;flex-direction:column;align-items:flex-start;text-align:left;width:100%;background:var(--card);border:1px solid var(--border);border-top-width:3px;border-radius:var(--dn-r-lg);box-shadow:var(--sh-1);padding:20px 22px 18px;cursor:pointer;transition:box-shadow .16s var(--ease),transform .16s var(--ease)}
      #pulpit .pul-kpi-row .pul-kpi:hover{box-shadow:0 6px 20px rgba(0,0,0,.10);transform:translateY(-2px)}
      #pulpit .pul-kpi-row .kpi-header{display:flex;align-items:center;gap:10px;margin-bottom:16px;width:100%}
      #pulpit .pul-kpi-row .kpi-ic-wrap{width:34px;height:34px;border-radius:var(--dn-r-sm);display:flex;align-items:center;justify-content:center;flex-shrink:0}
      #pulpit .pul-kpi-row .kpi-ic-wrap svg{width:17px;height:17px;fill:none;stroke:currentColor;stroke-width:1.7;stroke-linecap:round;stroke-linejoin:round}
      #pulpit .pul-kpi-row .kpi-label{font-size:var(--dn-fs-xs);font-weight:600;color:var(--text-3);text-transform:uppercase;letter-spacing:1.3px;line-height:1.3}
      #pulpit .pul-kpi-row .kpi-value{font-size:var(--dn-fs-display);font-weight:600;color:var(--text);letter-spacing:-2px;line-height:1;margin-bottom:6px;font-variant-numeric:tabular-nums}
      #pulpit .pul-kpi-row .kpi-sub{font-size:var(--dn-fs-sm);color:var(--text-4);font-weight:400}
      #pulpit .pul-kpi-row .kpi-sub.red{color:var(--red);font-weight:500}#pulpit .pul-kpi-row .kpi-sub.green{color:var(--green);font-weight:500}#pulpit .pul-kpi-row .kpi-sub.amber{color:var(--amber);font-weight:500}
      #pulpit .pul-kpi-row .kpi-acc-red{border-top-color:var(--red)}
      #pulpit .pul-kpi-row .kpi-acc-red .kpi-ic-wrap{background:rgba(160,64,64,.10)}
      #pulpit .pul-kpi-row .kpi-acc-gold{border-top-color:var(--gold)}
      #pulpit .pul-kpi-row .kpi-acc-gold .kpi-ic-wrap{background:rgba(170,135,72,.10)}
      #pulpit .pul-kpi-row .kpi-acc-amber{border-top-color:var(--amber)}
      #pulpit .pul-kpi-row .kpi-acc-amber .kpi-ic-wrap{background:rgba(138,104,32,.10)}
      #pulpit .pul-kpi-row .kpi-acc-green{border-top-color:var(--green)}
      #pulpit .pul-kpi-row .kpi-acc-green .kpi-ic-wrap{background:rgba(74,122,96,.10)}
      @media(max-width:1180px){#pulpit .pul-kpi-row{grid-template-columns:repeat(2,1fr)}}
      @media(max-width:680px){#pulpit .pul-kpi-row{grid-template-columns:1fr}}

      #pulpit .pul-alert{display:flex;background:linear-gradient(180deg,rgba(160,64,64,.045),var(--card));border:1px solid var(--border-subtle);border-radius:var(--dn-r-lg);overflow:hidden;margin-bottom:6px;box-shadow:var(--sh-1)}
      #pulpit .pul-alert-main{flex:1;padding:16px 22px;min-width:0}
      #pulpit .pul-alert-head{display:flex;align-items:center;justify-content:space-between;gap:10px;margin-bottom:12px}
      #pulpit .pul-alert-title{font:600 var(--dn-fs-md)/1.2 var(--ff);color:var(--red);display:flex;align-items:center;gap:9px}
      #pulpit .pul-alert-ic{display:inline-flex}#pulpit .pul-alert-ic svg{width:18px;height:18px;stroke:var(--red)}
      #pulpit .pul-alert-tag{font:600 var(--dn-fs-xs)/1.4 var(--ff);text-transform:uppercase;letter-spacing:.1em;color:var(--red);padding:3px 11px;background:rgba(160,64,64,.10);border-radius:var(--dn-r-xl)}
      #pulpit .pul-alert-list{display:flex;flex-direction:column;gap:6px}
      #pulpit .pul-alert-item{display:grid;grid-template-columns:96px minmax(300px,340px) 1fr 150px auto;gap:14px;align-items:center;padding:10px 12px;background:var(--surface);border-radius:var(--dn-r-sm);border:1px solid transparent;transition: background-color .15s, border-color .15s, color .15s, box-shadow .15s, opacity .15s, transform .15s, filter .15s;cursor:pointer}
      #pulpit .pul-alert-item:hover{background:var(--card);border-color:var(--border-subtle);box-shadow:var(--sh-2)}
      #pulpit .pul-ai-sygn{font:600 var(--dn-fs-sm)/1.2 var(--ff);color:var(--text);font-variant-numeric:tabular-nums;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
      #pulpit .pul-ai-opis{font:500 var(--dn-fs-base)/1.4 var(--ff);color:var(--text-2);display:flex;align-items:center;gap:8px;min-width:0}
      #pulpit .pul-ai-opis svg{width:15px;height:15px;stroke:var(--text-3);flex-shrink:0}
      #pulpit .pul-ai-opis .t{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
      #pulpit .pul-ai-meta{font:400 var(--dn-fs-sm)/1.3 var(--ff);color:var(--text-4);overflow:hidden;text-overflow:ellipsis;white-space:nowrap;text-align:right}
      #pulpit .pul-ai-go{font:600 var(--dn-fs-sm)/1 var(--ff);color:var(--gold-dark);padding:7px 12px;border-radius:var(--dn-r-sm);border:1px solid transparent;white-space:nowrap;transition: background-color .15s, border-color .15s, color .15s, box-shadow .15s, opacity .15s, transform .15s, filter .15s}
      #pulpit .pul-ai-go:hover{background:var(--gold-ghost);border-color:rgba(150,118,42,.25)}

      #pulpit .pul-chip{font:600 var(--dn-fs-xs)/1 var(--ff);padding:5px 9px;border-radius:var(--dn-r-xs);white-space:nowrap;font-variant-numeric:tabular-nums}
      #pulpit .pul-chip.crit{background:rgba(160,64,64,.12);color:var(--red)}
      #pulpit .pul-chip.past{background:rgba(160,64,64,.16);color:var(--red);border:1px dashed rgba(160,64,64,.4)}
      #pulpit .pul-chip.soon{background:rgba(138,104,32,.12);color:var(--amber)}
      #pulpit .pul-chip.far{background:var(--surface);color:var(--text-3)}

      #pulpit .zone-label{display:flex;align-items:center;gap:12px;margin:26px 2px 14px;font:600 var(--dn-fs-xs)/1 var(--ff);text-transform:uppercase;letter-spacing:2px;color:var(--text-4)}
      #pulpit .zone-label::after{content:'';flex:1;height:1px;background:linear-gradient(90deg,var(--border),transparent)}
      #pulpit .pul-row-1{display:grid;grid-template-columns:repeat(3,1fr);gap:18px;margin-bottom:18px;align-items:stretch}
      #pulpit .pul-row-3{display:grid;grid-template-columns:repeat(3,1fr);gap:18px;margin-bottom:18px;align-items:stretch}
      @media(max-width:1180px){#pulpit .pul-row-1,#pulpit .pul-row-3{grid-template-columns:1fr}}
      #pulpit .pul-fixed{display:flex;flex-direction:column;min-height:160px;max-height:520px}
      #pulpit .pul-row-3 .pul-fixed{max-height:440px}
      #pulpit .pul-fixed .card-body{flex:1;overflow-y:auto;min-height:0;padding:6px 0}
      #pulpit .pul-fixed .card-body::-webkit-scrollbar{width:6px}#pulpit .pul-fixed .card-body::-webkit-scrollbar-thumb{background:rgba(0,0,0,.1);border-radius:var(--dn-r-xl)}
      @media(max-width:1180px){#pulpit .pul-fixed,#pulpit .pul-row-3 .pul-fixed{height:auto;max-height:404px}}
      #pulpit .pul-subhead{padding:11px 22px 7px;font:600 var(--dn-fs-xs)/1 var(--ff);text-transform:uppercase;letter-spacing:1.5px;color:var(--text-4);background:var(--card);position:sticky;top:0;z-index:calc(var(--dn-warstwa-tresc) + 1)}
      #pulpit .pul-subhead:not(:first-child){border-top:1px solid var(--border-subtle);margin-top:2px}

      #pulpit .card{background:var(--card);border-radius:var(--dn-r-lg);box-shadow:var(--sh-1);overflow:hidden;border:1px solid var(--border-subtle)}
      #pulpit .card-head{display:flex;justify-content:space-between;align-items:center;padding:16px 22px;border-bottom:1px solid var(--border-subtle);gap:12px}
      #pulpit .card-title{font:600 var(--dn-fs-base)/1.3 var(--ff);color:var(--text);display:flex;align-items:center;gap:8px}
      #pulpit .card-title .ct-ic svg{width:15px;height:15px}
      #pulpit .card-title .ct-cnt{font:700 var(--dn-fs-xs)/1 var(--ff);color:var(--gold-dark);background:var(--gold-ghost);padding:3px 8px;border-radius:var(--dn-r-xl);font-variant-numeric:tabular-nums}
      #pulpit .card-action{font:500 var(--dn-fs-sm)/1.2 var(--ff);color:var(--gold-dark);padding:6px 10px;border-radius:var(--dn-r-sm);border:1px solid transparent;transition: background-color .15s, border-color .15s, color .15s, box-shadow .15s, opacity .15s, transform .15s, filter .15s}
      #pulpit .card-action:hover{background:var(--gold-ghost);border-color:rgba(150,118,42,.22)}

      #pulpit .pul-seg{display:inline-flex;gap:2px;background:var(--surface);border:1px solid var(--border);border-radius:var(--dn-r-sm);padding:2px}
      #pulpit .pul-seg-btn{padding:5px 11px;font:500 var(--dn-fs-sm)/1.2 var(--ff);color:var(--text-3);border-radius:var(--dn-r-xs);transition: background-color .12s, border-color .12s, color .12s, box-shadow .12s, opacity .12s, transform .12s, filter .12s}
      #pulpit .pul-seg-btn:hover{color:var(--text-2)}
      #pulpit .pul-seg-btn.active{background:var(--card);color:var(--gold-dark);font-weight:600;box-shadow:0 1px 2px rgba(0,0,0,.06)}

      #pulpit .pul-row{display:flex;align-items:center;gap:14px;padding:13px 22px;border-bottom:1px solid var(--border-subtle);cursor:pointer;transition:background .12s;position:relative}
      #pulpit .pul-row:last-child{border-bottom:none}#pulpit .pul-row:hover{background:var(--hover)}
      #pulpit .pul-row.lnk::before{content:'';position:absolute;left:0;top:9px;bottom:9px;width:0;background:var(--gold);border-radius:0 var(--dn-r-xs) var(--dn-r-xs) 0;transition:width .15s}
      #pulpit .pul-row.lnk:hover::before{width:3px}
      #pulpit .pul-row-body{flex:1;min-width:0}
      #pulpit .pul-row-title{font:500 var(--dn-fs-base)/1.4 var(--ff);color:var(--text);overflow:hidden;text-overflow:ellipsis;white-space:nowrap;display:flex;align-items:center;gap:8px}
      #pulpit .pul-row-sub{font:400 var(--dn-fs-sm)/1.4 var(--ff);color:var(--text-3);margin-top:3px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
      #pulpit .pul-row-sub .mono{color:var(--text-2);font-weight:600;font-variant-numeric:tabular-nums}
      #pulpit .pul-row-end{display:flex;flex-direction:column;align-items:flex-end;gap:4px;flex-shrink:0}
      #pulpit .pul-row-date{font:400 var(--dn-fs-xs)/1.2 var(--ff);color:var(--text-4);font-variant-numeric:tabular-nums}
      #pulpit .pul-godz{font:600 var(--dn-fs-xs)/1 var(--ff);color:var(--gold-dark);background:var(--gold-ghost);padding:3px 7px;border-radius:var(--dn-r-xs)}
      #pulpit .pul-tic{width:34px;height:34px;border-radius:var(--dn-r-sm);display:flex;align-items:center;justify-content:center;flex-shrink:0;background:var(--surface);border:1px solid var(--border-subtle)}
      #pulpit .pul-tic svg{width:17px;height:17px;stroke:var(--text-3)}
      #pulpit .pul-tic.rozprawa{background:rgba(74,112,144,.10);border-color:rgba(74,112,144,.25)}#pulpit .pul-tic.rozprawa svg{stroke:var(--steel)}
      #pulpit .pul-tic.termin{background:rgba(138,104,32,.10);border-color:rgba(138,104,32,.22)}#pulpit .pul-tic.termin svg{stroke:var(--amber)}
      #pulpit .pul-tic.posiedzenie{background:rgba(74,122,96,.10);border-color:rgba(74,122,96,.22)}#pulpit .pul-tic.posiedzenie svg{stroke:var(--green)}
      #pulpit .pul-tic.doreczenie svg{stroke:var(--text-3)}
      #pulpit .pul-empty{padding:34px 22px;text-align:center;font:400 var(--dn-fs-base)/1.5 var(--ff);color:var(--text-4)}
      #pulpit .pul-empty a{color:var(--gold-dark);font-weight:600}

      #pulpit .pul-check{width:20px;height:20px;border-radius:var(--dn-r-xs);border:2px solid var(--plat-300);background:var(--card);flex-shrink:0;transition: background-color .15s, border-color .15s, color .15s, box-shadow .15s, opacity .15s, transform .15s, filter .15s;position:relative}
      #pulpit .pul-check:hover{border-color:var(--green)}
      #pulpit .pul-check::after{content:'';position:absolute;left:5px;top:1px;width:5px;height:10px;border:solid var(--green);border-width:0 2px 2px 0;transform:rotate(45deg) scale(0);transition:transform .15s}
      #pulpit .pul-row-zad.done .pul-check{background:var(--green);border-color:var(--green)}
      #pulpit .pul-row-zad.done .pul-check::after{border-color:#fff;transform:rotate(45deg) scale(1)}
      #pulpit .pul-row-zad.done{opacity:0;transform:translateX(12px);transition:opacity .4s,transform .4s}
      #pulpit .pul-row-zad.done .pul-row-title{text-decoration:line-through;color:var(--text-4)}
      #pulpit .pul-prio{width:7px;height:7px;border-radius:50%;flex-shrink:0}

      #pulpit .pul-tl-row{display:flex;gap:14px;padding:12px 22px;position:relative;align-items:center}
      #pulpit .pul-tl-row:hover{background:var(--hover)}
      #pulpit .pul-tl-ic{width:30px;height:30px;border-radius:var(--dn-r-sm);background:var(--surface);border:1px solid var(--border-subtle);display:flex;align-items:center;justify-content:center;flex-shrink:0}
      #pulpit .pul-tl-ic svg{width:15px;height:15px;stroke:var(--text-3)}
      #pulpit .pul-tl-body{flex:1;min-width:0}
      #pulpit .pul-tl-when{font:400 var(--dn-fs-xs)/1.2 var(--ff);color:var(--text-4);flex-shrink:0;white-space:nowrap;font-variant-numeric:tabular-nums}

      #pulpit .pul-note-tresc{font:400 var(--dn-fs-base)/1.55 var(--ff);color:var(--text-2);display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden;margin-bottom:4px}
      #pulpit .pul-status{font:600 var(--dn-fs-xs)/1 var(--ff);text-transform:uppercase;letter-spacing:.06em;padding:4px 9px;border:1px solid;border-radius:var(--dn-r-xl)}

      /* CRS kanban */
      #pulpit .crs-kanban{display:grid;grid-template-columns:repeat(4,1fr);gap:14px}
      @media(max-width:1180px){#pulpit .crs-kanban{grid-template-columns:repeat(2,1fr)}}
      @media(max-width:680px){#pulpit .crs-kanban{grid-template-columns:1fr}}
      #pulpit .crs-col{background:var(--surface);border:1px solid var(--border-subtle);border-radius:var(--dn-r-md);padding:12px;display:flex;flex-direction:column;gap:9px;min-height:150px}
      #pulpit .crs-col-h{display:flex;align-items:center;gap:8px;font:600 var(--dn-fs-xs) var(--ff);text-transform:uppercase;letter-spacing:.08em;color:var(--text-3);padding:2px 4px 9px;border-bottom:1px solid var(--border-subtle)}
      #pulpit .crs-col-dot{width:8px;height:8px;border-radius:50%;flex-shrink:0}
      #pulpit .crs-col-h .n{margin-left:auto;font:700 var(--dn-fs-xs) var(--ff);color:var(--text-2);background:var(--card);padding:2px 8px;border-radius:var(--dn-r-xl);font-variant-numeric:tabular-nums}
      #pulpit .crs-tk{background:var(--card);border:1px solid var(--border-subtle);border-radius:var(--dn-r-sm);padding:11px 12px;box-shadow:var(--sh-1);cursor:pointer;transition: background-color .14s var(--ease), border-color .14s var(--ease), color .14s var(--ease), box-shadow .14s var(--ease), opacity .14s var(--ease), transform .14s var(--ease), filter .14s var(--ease)}
      #pulpit .crs-tk:hover{box-shadow:var(--bshadow-lift,0 4px 16px rgba(0,0,0,.07));transform:translateY(-1px)}
      #pulpit .crs-tk-t{font:600 var(--dn-fs-sm)/1.4 var(--ff);color:var(--text)}
      #pulpit .crs-tk-m{display:flex;align-items:center;gap:8px;margin-top:8px}
      #pulpit .crs-tk-sygn{font:600 var(--dn-fs-xs) var(--ff-m);color:var(--gold-dark)}
      #pulpit .crs-tk-typ{font:600 var(--dn-fs-xs) var(--ff);text-transform:uppercase;letter-spacing:.05em;color:var(--text-4);margin-left:auto;background:var(--surface);padding:2px 7px;border-radius:var(--dn-r-xs)}
      #pulpit .crs-col-empty{font:400 var(--dn-fs-sm) var(--ff);color:var(--text-4);text-align:center;padding:14px 4px}
      #pulpit .crs-row{display:flex;align-items:center;gap:13px;padding:12px 22px;border-bottom:1px solid var(--border-subtle);cursor:pointer;transition:background .12s}
      #pulpit .crs-row:last-child{border-bottom:none}#pulpit .crs-row:hover{background:var(--hover)}
      #pulpit .crs-ric{width:34px;height:34px;border-radius:var(--dn-r-sm);background:var(--surface);border:1px solid var(--border-subtle);display:flex;align-items:center;justify-content:center;flex-shrink:0}
      #pulpit .crs-ric svg{width:16px;height:16px;stroke:var(--gold-dark)}
      #pulpit .crs-rb{flex:1;min-width:0}
      #pulpit .crs-rt{font:500 var(--dn-fs-base)/1.4 var(--ff);color:var(--text);overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
      #pulpit .crs-rs{font:400 var(--dn-fs-sm) var(--ff);color:var(--text-3);margin-top:3px}
      #pulpit .crs-rs .mono{font-family:var(--ff-m);font-weight:600;color:var(--text-2)}
      #pulpit .crs-re{display:flex;flex-direction:column;align-items:flex-end;gap:5px;flex-shrink:0}
      #pulpit .crs-st{font:600 var(--dn-fs-xs) var(--ff);text-transform:uppercase;letter-spacing:.03em;padding:4px 9px;border-radius:var(--dn-r-xl);white-space:nowrap}
      #pulpit .crs-st.done{background:rgba(74,122,96,.12);color:var(--green)}
      #pulpit .crs-st.progress{background:rgba(74,112,144,.12);color:var(--steel)}
      #pulpit .crs-st.review{background:rgba(138,104,32,.12);color:var(--amber)}
      #pulpit .crs-st.accept{background:var(--gold-ghost);color:var(--gold-dark)}
      #pulpit .crs-when{font:400 var(--dn-fs-xs) var(--ff);color:var(--text-4);font-variant-numeric:tabular-nums}
      #pulpit .crs-stat{display:flex;align-items:center;gap:13px;padding:12px 22px;border-bottom:1px solid var(--border-subtle)}
      #pulpit .crs-stat:last-child{border-bottom:none}
      #pulpit .crs-stat-ic{width:34px;height:34px;border-radius:var(--dn-r-sm);background:var(--gold-ghost);display:flex;align-items:center;justify-content:center;flex-shrink:0}
      #pulpit .crs-stat-ic svg{width:16px;height:16px;stroke:var(--gold-dark)}
      #pulpit .crs-stat-b{flex:1}
      #pulpit .crs-stat-l{font:400 var(--dn-fs-sm) var(--ff);color:var(--text-3)}
      #pulpit .crs-stat-v{font:700 var(--dn-fs-lg) var(--ff);color:var(--text);font-variant-numeric:tabular-nums}
      #pulpit .crs-stat-v .u{font:500 var(--dn-fs-xs) var(--ff);color:var(--text-4)}

      .pul-toast{position:fixed;bottom:26px;left:50%;transform:translateX(-50%) translateY(20px);background:var(--text);color:var(--bg);font:600 var(--dn-fs-base)/1.3 var(--ff);padding:12px 22px;border-radius:var(--dn-r-md);box-shadow:0 8px 28px rgba(0,0,0,.22);z-index:calc(var(--dn-warstwa-okno) + 9);opacity:0;pointer-events:none;transition:opacity .25s,transform .25s}
      .pul-toast.show{opacity:1;transform:translateX(-50%) translateY(0)}
      html[data-theme="dark"] #pulpit .ct-cnt,html[data-theme="dark"] #pulpit .pul-godz{background:rgba(196,174,132,.22);color:var(--gold-dark)}
      html[data-theme="dark"] #pulpit .pul-chip.far{background:rgba(255,255,255,.06);color:var(--text-2)}
      html[data-theme="dark"] #pulpit .crs-tk-typ,html[data-theme="dark"] #pulpit .crs-col-h .n{background:rgba(255,255,255,.06)}
    `;
    document.head.appendChild(s);
  }

  /* ═══════════ ORKIESTRACJA ═══════════ */
  async function loadSettingsIfNeeded() { if (window.__DANACO_SETTINGS) return; try { const r = await fetch(API + '/api/settings', { cache: 'no-store' }); if (r.ok) window.__DANACO_SETTINGS = await r.json(); } catch(e){ window.__danacoUsterka && window.__danacoUsterka(e, 'hub-pulpit.redesign.js:750'); } }

  window.renderPulpitDashboard = async function () {
    await loadSettingsIfNeeded();
    buildShell();
    renderHero(); renderKpi(); renderCritical(); renderTerminy(); renderZadania();
    renderDziennik(); renderAktywnosciWSprawie(); renderNotatki(); renderPisma(); renderCRS(); renderEngineStatus();
  };

  function hookRouter() {
    if (typeof window.goTab !== 'function') { setTimeout(hookRouter, 300); return; }
    if (window.goTab.__pulpitHooked) return;
    const _g = window.goTab;
    window.goTab = function (t) { const r = _g.apply(this, arguments); try { if (t === 'pulpit') renderPulpitDashboard(); } catch (e) { console.warn('[pulpit-redesign]', e); } return r; };
    window.goTab.__pulpitHooked = true;
  }

  function boot() {
    injectStyles(); hookRouter();
    let n = 0;
    const tick = setInterval(() => { n++; if (n > 30) { clearInterval(tick); return; } if (window.__VAULT_BY_FOLDER && document.getElementById('pulpit')) { clearInterval(tick); renderPulpitDashboard(); } }, 500);
    setInterval(() => { const sec = document.getElementById('pulpit'); if (sec && sec.classList.contains('active')) { try { renderPulpitDashboard(); } catch(e){ window.__danacoUsterka && window.__danacoUsterka(e, 'hub-pulpit.redesign.js:771'); } } }, 60000);
    console.debug('[DANACO Pulpit · REDESIGN v2 wg referencji] gotowy');
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
})();

/* ══════════════════════════════════════════════════════════════════════
   N8 — PANEL DANACO CHAT (Dok.2 §6.3)
   ----------------------------------------------------------------------
   Konsument strumienia SSE /czat/stream/<user_id> (Dok.2 §7.1, H-5: SSE).
   Pięć typów wiadomości operatora (Dok.2 §6.3):
     A pytanie · B korekta danych · C korekta pisma · D zlecenie etapu ·
     E zastrzeżenie (reanaliza zakresowa, GUARD_SEKCJI dla terminy/akta).
   Wskaźnik budżetu pipeline (C-5: limit liczony z czas_aktywny_ms; pauza nie
   zżera budżetu). Stan pipeline (●WZNOWIONE / CZEKA_NA_DANE / W_TOKU).
   Wysyłka idzie przez most plikowy: POST /api/inbox (K6 — jeden kanał), preset
   'czat' z parametrami {typ, tresc, scope}. Brak endpointu SSE serwera = panel
   degraduje się łagodnie (status „łącze nieaktywne", historia z vault.czat_historia,
   wysyłka nadal działa). Zero wpływu na pozostałe renderery pulpitu.
   ══════════════════════════════════════════════════════════════════════ */
(function () {
  'use strict';
  const API = window.__DANACO_API_BASE__ || location.origin;
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])); }

  // Typy wiadomości operatora (Dok.2 §6.3). 'scope' steruje reanalizą zakresową (C-3).
  const TYPY = [
    { id: 'A', label: 'Pytanie',       hint: 'Pytanie do silnika (bez zmiany sekcji).' },
    { id: 'B', label: 'Korekta danych', hint: 'Korekta sekcji pisalnej (R-5 lock wersji).' },
    { id: 'C', label: 'Korekta pisma',  hint: 'Zmiana artefaktu / pisma.' },
    { id: 'D', label: 'Zlecenie etapu', hint: 'Uruchom etap analizy (preset).' },
    { id: 'E', label: 'Zastrzeżenie',   hint: 'Reanaliza zakresowa — GUARD_SEKCJI chroni terminy/akta.' },
  ];

  let _es = null;            // EventSource
  let _userId = 'operator';
  let _stanPipeline = '';    // WZNOWIONE / CZEKA_NA_DANE / W_TOKU / —
  let _budzet = null;        // {czas_aktywny_ms, limit_ms, pauza}
  let _typAktywny = 'A';
  let _otwarty = false;
  let _wiadomosci = [];      // bufor wyświetlanych (z SSE + vault.czat_historia)
  let _laczeOk = false;

  function userId() {
    try {
      const s = window.__DANACO_SETTINGS || {};
      const op = s.operator || {};
      return op.user_id || op.login || op.imie || 'operator';
    } catch (e) { return 'operator'; }
  }

  function injectStyles() {
    if (document.getElementById('danaco-chat-css')) return;
    const s = document.createElement('style'); s.id = 'danaco-chat-css';
    s.textContent = `
      #danaco-chat-dock{position:fixed;right:0;top:64px;bottom:0;width:380px;max-width:92vw;z-index:calc(var(--dn-warstwa-dymek) + 2);
        display:flex;flex-direction:column;background:var(--card);border-left:1px solid var(--border);
        box-shadow:-8px 0 28px rgba(0,0,0,.10);transform:translateX(100%);transition:transform .22s var(--ease,ease)}
      #danaco-chat-dock.open{transform:translateX(0)}
      #danaco-chat-tab{position:fixed;right:0;top:50%;transform:translateY(-50%);z-index:calc(var(--dn-warstwa-dymek) + 1);
        background:linear-gradient(135deg,var(--forest-2,#1a4d2e),#0c1f14);color:#fff;border:none;cursor:pointer;
        writing-mode:vertical-rl;padding:16px 9px;border-radius:var(--dn-r-md) 0 0 var(--dn-r-md);font:600 var(--dn-fs-sm) var(--ff);letter-spacing:.04em;
        box-shadow:-4px 0 16px rgba(0,0,0,.18)}
      #danaco-chat-tab:hover{padding-right:13px}
      #dc-head{display:flex;align-items:center;gap:10px;padding:14px 16px;border-bottom:1px solid var(--border-subtle)}
      #dc-head .dc-t{font:600 var(--dn-fs-base) var(--ff);color:var(--text);flex:1}
      #dc-head .dc-x{background:none;border:none;cursor:pointer;color:var(--text-3);font-size:var(--dn-fs-lg);line-height:1;padding:4px}
      #dc-state{display:flex;align-items:center;gap:8px;padding:9px 16px;border-bottom:1px solid var(--border-subtle);
        font:500 var(--dn-fs-sm) var(--ff);color:var(--text-3);flex-wrap:wrap}
      #dc-state .dc-dot{width:8px;height:8px;border-radius:50%;background:var(--text-ghost,#b9b4a8)}
      #dc-state.live .dc-dot{background:var(--green);animation:dcPulse 2.2s infinite}
      @keyframes dcPulse{0%{box-shadow:0 0 0 0 rgba(74,122,96,.45)}70%{box-shadow:0 0 0 6px rgba(74,122,96,0)}100%{box-shadow:0 0 0 0 rgba(74,122,96,0)}}
      #dc-budget{margin-left:auto;display:flex;align-items:center;gap:6px;font-variant-numeric:tabular-nums}
      #dc-budget .dc-bars{display:inline-flex;gap:2px}
      #dc-budget .dc-bars i{width:5px;height:11px;border-radius:var(--dn-r-xs);background:var(--border)}
      #dc-budget .dc-bars i.on{background:var(--gold-dark)}
      #dc-budget .dc-bars i.warn{background:var(--amber)}
      #dc-budget .dc-bars i.crit{background:var(--red)}
      #dc-msgs{flex:1;overflow:auto;padding:14px 16px;display:flex;flex-direction:column;gap:10px}
      #dc-msgs .dc-m{max-width:88%;padding:9px 12px;border-radius:var(--dn-r-md);font:400 var(--dn-fs-base)/1.5 var(--ff);white-space:pre-wrap;word-wrap:break-word}
      #dc-msgs .dc-m.op{align-self:flex-end;background:var(--gold-ghost);color:var(--text);border:1px solid rgba(150,118,42,.18)}
      #dc-msgs .dc-m.ai{align-self:flex-start;background:var(--surface);color:var(--text-2);border:1px solid var(--border-subtle)}
      #dc-msgs .dc-m.sys{align-self:center;background:none;color:var(--text-4);font:400 var(--dn-fs-sm) var(--ff);text-align:center;max-width:100%}
      #dc-msgs .dc-m .dc-typ{font:700 var(--dn-fs-xs) var(--ff);text-transform:uppercase;letter-spacing:.06em;color:var(--gold-dark);margin-bottom:3px}
      #dc-msgs .dc-m .dc-w{font:400 var(--dn-fs-xs) var(--ff);color:var(--text-4);margin-top:4px}
      #dc-empty{margin:auto;text-align:center;color:var(--text-4);font:400 var(--dn-fs-base)/1.6 var(--ff);padding:20px}
      #dc-types{display:flex;flex-wrap:wrap;gap:5px;padding:9px 16px 0}
      #dc-types .dc-typ-btn{font:600 var(--dn-fs-xs) var(--ff);padding:5px 10px;border-radius:var(--dn-r-sm);border:1px solid var(--border);
        background:var(--surface);color:var(--text-3);cursor:pointer;transition: background-color .12s, border-color .12s, color .12s, box-shadow .12s, opacity .12s, transform .12s, filter .12s}
      #dc-types .dc-typ-btn.active{background:var(--forest-2,#1a4d2e);color:#fff;border-color:var(--forest-2,#1a4d2e)}
      #dc-hint{padding:5px 16px 0;font:400 var(--dn-fs-xs) var(--ff);color:var(--text-4);min-height:16px}
      #dc-compose{padding:10px 16px 16px;display:flex;gap:8px;align-items:flex-end}
      #dc-input{flex:1;resize:none;min-height:40px;max-height:120px;padding:10px 12px;border:1px solid var(--border);
        border-radius:var(--dn-r-md);font:400 var(--dn-fs-base)/1.5 var(--ff);background:var(--surface);color:var(--text);outline:none}
      #dc-send{flex-shrink:0;width:40px;height:40px;border-radius:var(--dn-r-md);border:none;cursor:pointer;
        background:var(--gold,#aa8748);color:#fff;display:flex;align-items:center;justify-content:center}
      #dc-send:disabled{opacity:.5;cursor:not-allowed}
      @media(max-width:680px){#danaco-chat-dock{width:100vw;top:0}}
    `;
    document.head.appendChild(s);
  }

  function ensureDock() {
    if (document.getElementById('danaco-chat-dock')) return;
    injectStyles();
    const tab = document.createElement('button');
    tab.id = 'danaco-chat-tab';
    tab.textContent = '✦ Danaco Chat';
    tab.onclick = () => toggle(true);
    document.body.appendChild(tab);

    const dock = document.createElement('div');
    dock.id = 'danaco-chat-dock';
    dock.innerHTML =
      '<div id="dc-head"><span class="dc-t">Danaco Chat</span>' +
      '<button class="dc-x" title="Zamknij">×</button></div>' +
      '<div id="dc-state"><span class="dc-dot"></span><span id="dc-state-txt">łącze nieaktywne</span>' +
      '<span id="dc-budget"></span></div>' +
      '<div id="dc-msgs"></div>' +
      '<div id="dc-types"></div>' +
      '<div id="dc-hint"></div>' +
      '<div id="dc-compose"><textarea id="dc-input" placeholder="Napisz do Danaco Chat…"></textarea>' +
      '<button id="dc-send" title="Wyślij"><svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><line x1="22" y1="2" x2="11" y2="13"/><polygon points="22 2 15 22 11 13 2 9 22 2"/></svg></button></div>';
    document.body.appendChild(dock);

    dock.querySelector('.dc-x').onclick = () => toggle(false);

    // Przyciski typów A–E.
    const types = document.getElementById('dc-types');
    types.innerHTML = TYPY.map(t =>
      '<button class="dc-typ-btn' + (t.id === _typAktywny ? ' active' : '') + '" data-typ="' + t.id + '" title="' + esc(t.hint) + '">' +
      t.id + ' · ' + esc(t.label) + '</button>').join('');
    types.querySelectorAll('.dc-typ-btn').forEach(b => b.onclick = () => {
      _typAktywny = b.dataset.typ;
      types.querySelectorAll('.dc-typ-btn').forEach(x => x.classList.toggle('active', x === b));
      const t = TYPY.find(x => x.id === _typAktywny);
      document.getElementById('dc-hint').textContent = t ? t.hint : '';
    });
    const t0 = TYPY.find(x => x.id === _typAktywny);
    document.getElementById('dc-hint').textContent = t0 ? t0.hint : '';

    const inp = document.getElementById('dc-input');
    const send = document.getElementById('dc-send');
    send.onclick = wyslij;
    inp.addEventListener('keydown', e => { if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); wyslij(); } });
  }

  function toggle(open) {
    ensureDock();
    _otwarty = (open != null) ? open : !_otwarty;
    document.getElementById('danaco-chat-dock').classList.toggle('open', _otwarty);
    document.getElementById('danaco-chat-tab').style.display = _otwarty ? 'none' : '';
    if (_otwarty) { wczytajHistorie(); polaczSSE(); render(); }
  }

  // Historia z vault.czat_historia (fallback / stan początkowy zanim SSE dośle live).
  function wczytajHistorie() {
    try {
      const c = window.CURRENT_CASE;
      const vc = (c && (window.__VAULT_BY_FOLDER || {})[c.folder]) || {};
      const h = Array.isArray(vc.czat_historia) ? vc.czat_historia : [];
      _wiadomosci = h.map(m => ({
        rola: (m.rola || m.autor || (m.typ ? 'op' : 'ai')) === 'operator' ? 'op' : (m.rola === 'operator' ? 'op' : (m.autor === 'claude' ? 'ai' : (m.rola || 'ai'))),
        typ: m.typ || '', tresc: m.tresc || m.text || '', ts: m.ts || m.data || ''
      }));
      // stan pipeline z meta
      const meta = vc.meta || {};
      if (meta.stan) _stanPipeline = meta.stan;
    } catch(e){ window.__danacoUsterka && window.__danacoUsterka(e, 'hub-pulpit.redesign.js:940'); }
  }

  function polaczSSE() {
    if (_es) return;
    if (typeof window.EventSource !== 'function') { _laczeOk = false; render(); return; }
    _userId = userId();
    try {
      _es = new EventSource(API + '/czat/stream/' + encodeURIComponent(_userId));
    } catch (e) { _laczeOk = false; render(); return; }
    _es.onopen = () => { _laczeOk = true; render(); };
    _es.onerror = () => {
      // Brak endpointu / zerwane łącze — degraduj, NIE spamuj reconnectów w pętli.
      _laczeOk = false; render();
      if (_es) { try { _es.close(); } catch(e){ window.__danacoUsterka && window.__danacoUsterka(e, 'hub-pulpit.redesign.js:954'); } _es = null; }
    };
    // Zdarzenia nazwane (jeśli serwer je emituje) + domyślny onmessage.
    // ETAP 3 (scalenie SSE): jedno połączenie SSE na stronę. Każde zdarzenie
    // nazwane re-emitujemy ADDYTYWNIE jako window CustomEvent 'danaco-sse:<nazwa>'
    // (wewnętrzny bus zdarzeń) — inne moduły (np. pasek reanalizy Typ E w
    // hub-protokol.js) nasłuchują busa zamiast otwierać własny EventSource.
    // Istniejąca logika renderu (obsluzZdarzenie) pozostaje bez zmian.
    function reEmituj(nazwa, raw) {
      let d = raw; try { d = JSON.parse(raw); } catch(e){ window.__danacoUsterka && window.__danacoUsterka(e, 'hub-pulpit.redesign.js:963'); }
      try { window.dispatchEvent(new CustomEvent('danaco-sse:' + nazwa, { detail: d })); } catch(e){ window.__danacoUsterka && window.__danacoUsterka(e, 'hub-pulpit.redesign.js:964'); }
    }
    _es.onmessage = (ev) => { reEmituj('message', ev.data); obsluzZdarzenie('message', ev.data); };
    ['wiadomosc', 'stan', 'budzet', 'reanaliza', 'gate'].forEach(nazwa => {
      try { _es.addEventListener(nazwa, ev => { reEmituj(nazwa, ev.data); obsluzZdarzenie(nazwa, ev.data); }); } catch(e){ window.__danacoUsterka && window.__danacoUsterka(e, 'hub-pulpit.redesign.js:968'); }
    });
  }

  function obsluzZdarzenie(nazwa, raw) {
    let d = raw; try { d = JSON.parse(raw); } catch(e){ window.__danacoUsterka && window.__danacoUsterka(e, 'hub-pulpit.redesign.js:973'); }
    if (nazwa === 'budzet' || (d && d.limit_ms != null)) { _budzet = d; render(); return; }
    if (nazwa === 'stan' || (d && d.stan)) { _stanPipeline = (d && (d.stan || d)) || _stanPipeline; render(); return; }
    // wiadomość czatu
    const m = (d && typeof d === 'object') ? d : { tresc: String(raw || '') };
    _wiadomosci.push({
      rola: (m.rola === 'operator' || m.autor === 'operator') ? 'op' : (m.rola === 'system' ? 'sys' : 'ai'),
      typ: m.typ || '', tresc: m.tresc || m.text || '', ts: m.ts || ''
    });
    render();
  }

  async function wyslij() {
    const inp = document.getElementById('dc-input');
    const tresc = (inp.value || '').trim();
    if (!tresc) return;
    const c = window.CURRENT_CASE;
    const case_folder = (c && c.folder) || '';
    const sygnatura = (c && c.sygnatura) || '';
    // Optymistyczne echo operatora.
    _wiadomosci.push({ rola: 'op', typ: _typAktywny, tresc, ts: new Date().toISOString() });
    inp.value = ''; render();
    const send = document.getElementById('dc-send'); if (send) send.disabled = true;
    try {
      // K6: jeden kanał — most plikowy. Preset 'czat' niesie typ + treść + zakres.
      const r = await fetch(API + '/api/inbox', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          case_folder, sygnatura, preset: 'czat',
          parametry: { typ: _typAktywny, tresc, user_id: userId(),
                       scope: (_typAktywny === 'E') ? 'strategia' : undefined }
        })
      });
      if (!r.ok) throw new Error('HTTP ' + r.status);
      _wiadomosci.push({ rola: 'sys', typ: '', tresc: 'Zlecenie czatu przyjęte — Danaco Chat odpowie, gdy silnik wykona analizę.', ts: '' });
    } catch (e) {
      _wiadomosci.push({ rola: 'sys', typ: '', tresc: '⚠ Nie udało się wysłać: ' + (e.message || e), ts: '' });
    } finally {
      if (send) send.disabled = false;
      render();
    }
  }

  function budzetHtml() {
    if (!_budzet || !_budzet.limit_ms) return '';
    const akt = _budzet.czas_aktywny_ms || 0;
    const lim = _budzet.limit_ms;
    const frac = Math.max(0, Math.min(1, akt / lim));
    const on = Math.round(frac * 5);
    const kl = frac > 0.85 ? 'crit' : frac > 0.6 ? 'warn' : '';
    let bars = '';
    for (let i = 0; i < 5; i++) bars += '<i class="' + (i < on ? ('on ' + kl) : '') + '"></i>';
    const restMin = Math.max(0, Math.round((lim - akt) / 60000));
    return '<span class="dc-bars">' + bars + '</span><span>' + restMin + ' min' +
      (_budzet.pauza ? ' (pauza)' : '') + '</span>';
  }

  function render() {
    if (!document.getElementById('danaco-chat-dock')) return;
    const st = document.getElementById('dc-state');
    const stTxt = document.getElementById('dc-state-txt');
    const bud = document.getElementById('dc-budget');
    st.classList.toggle('live', _laczeOk);
    const stanLbl = _stanPipeline ? ('● ' + _stanPipeline) : (_laczeOk ? '● aktywny' : 'łącze nieaktywne');
    stTxt.textContent = stanLbl;
    bud.innerHTML = budzetHtml();

    const box = document.getElementById('dc-msgs');
    if (!_wiadomosci.length) {
      box.innerHTML = '<div id="dc-empty">Brak wiadomości w tej sprawie.<br>Zadaj pytanie albo zleć etap (typy A–E poniżej).</div>';
      return;
    }
    box.innerHTML = _wiadomosci.map(m => {
      const klasa = m.rola === 'op' ? 'op' : (m.rola === 'sys' ? 'sys' : 'ai');
      const typ = (m.typ && m.rola === 'op') ? '<div class="dc-typ">' + esc(m.typ) + ' · ' + esc((TYPY.find(t => t.id === m.typ) || {}).label || '') + '</div>' : '';
      const w = m.ts ? '<div class="dc-w">' + esc(String(m.ts).replace('T', ' ').slice(0, 16)) + '</div>' : '';
      return '<div class="dc-m ' + klasa + '">' + typ + esc(m.tresc) + w + '</div>';
    }).join('');
    box.scrollTop = box.scrollHeight;
  }

  // Wezwanie z sekcji „Czat" pulpitu 17 sekcji (N7 CTA) — otwórz dok i sfokusuj.
  window.__danacoChatFocus = function () { toggle(true); try { document.getElementById('dc-input').focus(); } catch(e){ window.__danacoUsterka && window.__danacoUsterka(e, 'hub-pulpit.redesign.js:1055'); } };
  window.__danacoChatBoot = function () { ensureDock(); };

  function boot() {
    // Dok wyłączony 15.09.2026: wysyłał zlecenia do skrzynki (/api/inbox), czyli
    // pracę modelu w tle, którą Właściciel wyłączył, i odpowiadał błędem 400.
    // Rozmowa o sprawie idzie oknem czatu Harveya. Przywrócenie: usuń ten return.
    if (!window.__DANACO_DOK_CZATU_PULPITU) return;
    // Pokaż zakładkę tylko na pulpicie sprawy (kontekst sprawy potrzebny dla czatu).
    function hook() {
      if (typeof window.goTab !== 'function') { setTimeout(hook, 300); return; }
      if (window.goTab.__chatHooked) return;
      const _g = window.goTab;
      window.goTab = function (t) {
        const r = _g.apply(this, arguments);
        try {
          const tab = document.getElementById('danaco-chat-tab');
          if (t === 'pulpit-sprawy') { ensureDock(); if (tab && !_otwarty) tab.style.display = ''; }
          else { if (tab) tab.style.display = 'none'; if (_otwarty) toggle(false); }
        } catch(e){ window.__danacoUsterka && window.__danacoUsterka(e, 'hub-pulpit.redesign.js:1070'); }
        return r;
      };
      window.goTab.__chatHooked = true;
    }
    hook();
    console.debug('[DANACO Chat · SSE /czat/stream (N8)] gotowy');
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
})();
/* ══════════════════════════════════════════════════════════════════════
   ETAP 7 — KARTA „PAMIĘĆ SYSTEMU" (pulpit główny)
   ----------------------------------------------------------------------
   Addytywny moduł: własny kontener (#pul-pamiec-wrap) doklejany na końcu
   #pul-redesign-root, własny render wywoływany PO istniejącym
   renderPulpitDashboard (owinięcie). Źródła: GET /api/pamiec/system —
   katalog pamięci tworzy równolegle inny moduł, więc pusty stan jest
   normalny. Zero ingerencji w istniejące renderery pulpitu.
   ══════════════════════════════════════════════════════════════════════ */
(function () {
  'use strict';
  const API = window.__DANACO_API_BASE__ || location.origin;
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  function wzgledny(iso, epoch) {
    let t = null;
    if (typeof epoch === 'number' && epoch > 0) t = epoch * 1000;
    else if (iso) { const d = new Date(iso); if (!isNaN(d)) t = d.getTime(); }
    if (t == null) return '—';
    const ms = Date.now() - t; if (ms < 60000) return 'przed chwilą';
    const min = Math.floor(ms / 60000); if (min < 60) return min + ' min temu';
    const h = Math.floor(min / 60); if (h < 24) return h + ' godz. temu';
    const d = Math.floor(h / 24); return d === 1 ? 'wczoraj' : d + ' dni temu';
  }
  function injectStyles() {
    if (document.getElementById('danaco-pamiec-css')) return;
    const s = document.createElement('style'); s.id = 'danaco-pamiec-css';
    s.textContent = `
      .pam-row{display:flex;justify-content:space-between;gap:12px;padding:9px 22px;border-bottom:1px solid var(--border,#E5E1D8);font:400 var(--dn-fs-base)/1.45 var(--ff,Inter,system-ui)}
      .pam-row:last-of-type{border-bottom:0}
      .pam-tyt{color:var(--text);font-weight:500;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
      .pam-kiedy{color:var(--text-3);white-space:nowrap;font-size:var(--dn-fs-sm)}
      .pam-sub{padding:10px 22px 4px;font:600 var(--dn-fs-xs)/1 var(--ff,Inter,system-ui);letter-spacing:.09em;text-transform:uppercase;color:var(--gold-dark,#8A7A58);border-top:1px solid var(--border,#E5E1D8)}
      .pam-dz{display:flex;gap:10px;align-items:baseline;padding:6px 22px;font:400 var(--dn-fs-sm)/1.4 var(--ff-m,'JetBrains Mono',monospace);color:var(--text-2);flex-wrap:wrap}
      .pam-dz .m{color:var(--gold-dark,#8A7A58);font-weight:600}
      .pam-dz .t{color:var(--text-3)}
      .pam-pusty{padding:20px 22px;color:var(--text-3);font:400 var(--dn-fs-base)/1.5 var(--ff,Inter,system-ui);text-align:center}
    `;
    document.head.appendChild(s);
  }
  function wierszDziennika(d) {
    const n = Array.isArray(d.pliki_pamieci_zmienione) ? d.pliki_pamieci_zmienione.length : 0;
    const zapis = n ? ('zapisano ' + n + ' pl.') : 'bez zapisu';
    return `<div class="pam-dz"><span class="t">${esc(wzgledny(d.czas))}</span><span>${esc(d.tryb || '—')}</span><span class="m">${esc(d.model || '—')}</span><span class="t">${esc(zapis)}</span></div>`;
  }
  async function renderPamiecSystem() {
    const root = document.getElementById('pul-redesign-root');
    if (!root) return;
    injectStyles();
    let host = document.getElementById('pul-pamiec-wrap');
    if (!host) {
      host = document.createElement('div');
      host.id = 'pul-pamiec-wrap';
      host.innerHTML = '<div class="zone-label">Pamięć modeli</div>'
        + '<div class="card"><div class="card-head"><div class="card-title">Pamięć systemu <span class="ct-cnt" id="pam-sys-cnt">0</span></div></div>'
        + '<div class="card-body" style="padding:0" id="pam-sys-body"><div class="pam-pusty">Ładowanie…</div></div></div>';
      root.appendChild(host);
    }
    let dane = null;
    try { const r = await fetch(API + '/api/pamiec/system', { cache: 'no-store' }); if (r.ok) dane = await r.json(); } catch(e){ window.__danacoUsterka && window.__danacoUsterka(e, 'hub-pulpit.redesign.js:1139'); }
    const body = document.getElementById('pam-sys-body');
    if (!body) return;
    const wpisy = (dane && dane.wpisy) || [];
    const dziennik = (dane && dane.dziennik) || [];
    const cnt = document.getElementById('pam-sys-cnt'); if (cnt) cnt.textContent = wpisy.length;
    let h = '';
    if (!wpisy.length) h += '<div class="pam-pusty">Pamięć systemowa pusta — modele nie zapisały jeszcze żadnych faktów</div>';
    else h += wpisy.slice(0, 5).map(w => `<div class="pam-row" title="${esc(w.zajawka)}"><span class="pam-tyt">${esc(w.tytul)}</span><span class="pam-kiedy">${esc(wzgledny(w.mtime_iso, w.mtime))}</span></div>`).join('');
    h += '<div class="pam-sub">Ostatnie interakcje</div>';
    if (!dziennik.length) h += '<div class="pam-pusty" style="padding:12px 22px">Brak wpisów w dzienniku interakcji</div>';
    else h += dziennik.slice(0, 6).map(wierszDziennika).join('');
    body.innerHTML = h;
  }
  window.__renderPamiecSystem = renderPamiecSystem;
  (function hook() {
    if (typeof window.renderPulpitDashboard !== 'function') { setTimeout(hook, 300); return; }
    if (window.renderPulpitDashboard.__pamiecHooked) return;
    const _orig = window.renderPulpitDashboard;
    window.renderPulpitDashboard = async function () {
      let r; try { r = await _orig.apply(this, arguments); } catch (e) { console.warn('[pamiec-system] orig', e); }
      try { await renderPamiecSystem(); } catch (e) { console.warn('[pamiec-system]', e); }
      return r;
    };
    window.renderPulpitDashboard.__pamiecHooked = true;
    try { if (document.getElementById('pul-redesign-root')) renderPamiecSystem(); } catch(e){ window.__danacoUsterka && window.__danacoUsterka(e, 'hub-pulpit.redesign.js:1164'); }
  })();
  console.debug('[DANACO Pamięć systemu · ETAP 7] gotowy');
})();
/* ══════════════════════════════════════════════════════════════════════
   FAZA A — WIDŻET „SPRAWY CZEKAJĄCE NA TWOJĄ DECYZJĘ" (pulpit główny)
   ----------------------------------------------------------------------
   Addytywny moduł: własny kontener (#pul-decyzje-wrap) doklejany na górze
   #pul-redesign-root (pod pasem KPI), własny render owijający istniejący
   renderPulpitDashboard + osobny odpyt co 15 s. Źródło: GET /api/okna-decyzyjne
   (rejestr okien obserwatora). Skok „Rozstrzygnij →" otwiera belkę czatu
   Harveya na karcie okna. Pusty stan = kontener ukryty. Zero ingerencji
   w istniejące renderery pulpitu.
   ══════════════════════════════════════════════════════════════════════ */
(function () {
  'use strict';
  if (window.__DANACO_PULPIT_DECYZJE__) return;
  window.__DANACO_PULPIT_DECYZJE__ = true;
  const API = window.__DANACO_API_BASE__ || location.origin;
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  function injectStyles() {
    if (document.getElementById('danaco-decyzje-css')) return;
    const s = document.createElement('style'); s.id = 'danaco-decyzje-css';
    s.textContent = `
      #pul-decyzje-wrap .card{border:1.5px solid var(--gold-dark,#8A7A58);
        box-shadow:0 1px 8px rgba(138,122,88,.12)}
      #pul-decyzje-wrap .card-title{color:var(--gold-dark,#8A7A58)}
      .dec-row{display:flex;align-items:center;gap:12px;padding:11px 22px;
        border-bottom:1px solid var(--border,#E5E1D8);font:400 var(--dn-fs-base)/1.45 var(--ff,Inter,system-ui)}
      .dec-row:last-of-type{border-bottom:0}
      .dec-main{min-width:0;flex:1}
      .dec-syg{color:var(--text,#222);font-weight:600;margin-bottom:2px;
        overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
      .dec-pyt{color:var(--text-3,#777);font-size:var(--dn-fs-sm);overflow:hidden;
        text-overflow:ellipsis;white-space:nowrap}
      .dec-btn{flex:none;background:var(--gold-dark,#8A7A58);color:#fff;border:0;
        border-radius:var(--dn-r-sm);padding:7px 14px;font:600 var(--dn-fs-sm) var(--ff,Inter,system-ui);cursor:pointer}
      .dec-btn:hover{filter:brightness(1.08)}
      .dec-cyk{flex:none;font:600 var(--dn-fs-xs) var(--ff,Inter,system-ui);color:var(--gold-dark,#8A7A58);
        border:1px solid var(--gold-dark,#8A7A58);border-radius:var(--dn-r-md);padding:2px 8px}
    `;
    document.head.appendChild(s);
  }

  function skok(id) {
    if (typeof window.__danacoOtworzOknaDecyzyjne === 'function') { window.__danacoOtworzOknaDecyzyjne(id); return; }
    const av = document.getElementById('dcz-avatar'); if (av) av.click();
  }

  async function renderDecyzje() {
    const root = document.getElementById('pul-redesign-root');
    if (!root) return;
    injectStyles();
    let host = document.getElementById('pul-decyzje-wrap');
    if (!host) {
      host = document.createElement('div');
      host.id = 'pul-decyzje-wrap';
      host.style.display = 'none';
      host.innerHTML = '<div class="zone-label">Wymaga Twojej decyzji</div>'
        + '<div class="card"><div class="card-head"><div class="card-title">'
        + 'Sprawy czekające na Twoją decyzję <span class="ct-cnt" id="dec-cnt">0</span></div></div>'
        + '<div class="card-body" style="padding:0" id="dec-body"></div></div>';
      // Wstaw pod pasem KPI (nad „Plan pracy"), a gdy go brak — na górze root.
      const kpi = document.getElementById('pulpit-critical-alert') || document.getElementById('pulpit-kpi');
      if (kpi && kpi.parentNode === root) root.insertBefore(host, kpi.nextSibling);
      else root.insertBefore(host, root.firstChild);
    }
    let okna = [];
    try {
      const r = await fetch(API + '/api/okna-decyzyjne', { cache: 'no-store' });
      if (r.ok) { const j = await r.json(); okna = (j && Array.isArray(j.okna)) ? j.okna : []; }
    } catch (e) { return; }
    const cnt = document.getElementById('dec-cnt'); if (cnt) cnt.textContent = okna.length;
    host.style.display = okna.length ? '' : 'none';
    const body = document.getElementById('dec-body'); if (!body) return;
    if (!okna.length) { body.innerHTML = ''; return; }
    body.innerHTML = okna.map(o => {
      const tytul = esc(o.rozmowa || (o.sygnatura ? ('sprawa ' + o.sygnatura) : ('zlecenie ' + o.id)));
      const cyk = (o.cykli && o.cykli > 1) ? `<span class="dec-cyk">runda ${esc(o.cykli)}</span>` : '';
      return `<div class="dec-row"><div class="dec-main"><div class="dec-syg">${tytul}</div>`
        + `<div class="dec-pyt">${esc(o.pytanie || 'Senior Partner oczekuje decyzji Operatora.')}</div></div>`
        + cyk + `<button class="dec-btn" data-id="${esc(o.id)}">Rozstrzygnij →</button></div>`;
    }).join('');
    body.querySelectorAll('.dec-btn').forEach(b => b.addEventListener('click', () => skok(b.dataset.id)));
  }
  window.__renderPulpitDecyzje = renderDecyzje;

  (function hook() {
    if (typeof window.renderPulpitDashboard !== 'function') { setTimeout(hook, 300); return; }
    if (window.renderPulpitDashboard.__decyzjeHooked) return;
    const _orig = window.renderPulpitDashboard;
    window.renderPulpitDashboard = async function () {
      let r; try { r = await _orig.apply(this, arguments); } catch (e) { console.warn('[decyzje] orig', e); }
      try { await renderDecyzje(); } catch (e) { console.warn('[decyzje]', e); }
      return r;
    };
    window.renderPulpitDashboard.__decyzjeHooked = true;
    try { if (document.getElementById('pul-redesign-root')) renderDecyzje(); } catch(e){ window.__danacoUsterka && window.__danacoUsterka(e, 'hub-pulpit.redesign.js:1262'); }
  })();
  // Niezależny odpyt (decyzje mogą wpaść bez przerysowania pulpitu).
  setInterval(() => { const sec = document.getElementById('pulpit');
    if (document.getElementById('pul-redesign-root') && (!sec || sec.classList.contains('active'))) {
      try { renderDecyzje(); } catch(e){ window.__danacoUsterka && window.__danacoUsterka(e, 'hub-pulpit.redesign.js:1267'); } } }, 15000);
  console.debug('[DANACO Harvey — okna decyzyjne · pulpit] gotowy');
})();
