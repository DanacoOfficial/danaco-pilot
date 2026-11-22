// Copyright (c) 2026 Danaco Official | Danaco Holding Group Sp. z o.o. All rights reserved.
// Use is subject to license terms: see the LICENSE file or https://www.danaco-group.pl
// https://github.com/DanacoOfficial | support@danaco-group.pl
/* ════════════════════════════════════════════════════════════════
   hub-terminarz.redesign.js — sekcja #terminy (Praca / Terminarz)
   ----------------------------------------------------------------
   Re-skin na układ referencyjny (.trm-grid: lista grupowana wg pilności
   + sidebar ze statystykami) PRZY ZACHOWANIU pełnej funkcjonalności:
     • formularz „Dodaj termin"  (addTermin / __termRenderDocsPicker)
     • kalkulator terminów        (liczTermin / kalk-*)
     • kalendarz miesięczny       (renderKalendarzLive / renderCalendar / calNav / addEvent)
     • CRUD: editTermin / delTermin / toggleTerminDone / unhideTermin
   Dane: window.__zbierzWszystkieTerminy()  (lokalne + vault, na żywo).
   Override: window.renderTerminyLive — wołane przez natywne hooki goTab
   (hub-nav.js) oraz przez add/edit/delete. buildSection() jest idempotentne.
   ════════════════════════════════════════════════════════════════ */
(function () {
  'use strict';

  const STATE = { viewMode: 'pending' };  // pending | archived | all | hidden

  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, m => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[m])); }
  function dni(d) { if (!d) return null; const t = window.__locD(d); if (isNaN(t)) return null; const now = new Date(); now.setHours(0, 0, 0, 0); t.setHours(0, 0, 0, 0); return Math.round((t - now) / 86400000); }
  function chipCls(d) { return d == null ? 'far' : d < 0 ? 'past' : d <= 3 ? 'crit' : d <= 7 ? 'soon' : 'far'; }
  function chipTxt(d) { return d == null ? 'bez daty' : d < 0 ? (Math.abs(d) === 1 ? '1 dzień po' : Math.abs(d) + ' dni po') : d === 0 ? 'DZIŚ' : d === 1 ? 'jutro' : 'za ' + d + ' dni'; }
  function godzOf(t) { const g = t.godzina || t.godz || ''; return /^\d{1,2}:\d{2}/.test(String(g)) ? String(g).slice(0, 5) : ''; }

  // mapa typów → klasa ikony + SVG (rozszerza 3 warianty referencji o opl/doreczenie/przypomnienie)
  const IC = {
    scale: '<svg viewBox="0 0 24 24"><path d="M12 3v18"/><path d="M5 7h14"/><path d="M5 7l-3 6h6l-3-6z"/><path d="M19 7l-3 6h6l-3-6z"/><path d="M8 21h8"/></svg>',
    clock: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="9"/><polyline points="12 7 12 12 15 14"/></svg>',
    coin: '<svg viewBox="0 0 24 24"><rect x="3" y="6" width="18" height="12" rx="2"/><circle cx="12" cy="12" r="2.5"/><path d="M6 9v6M18 9v6"/></svg>',
    inbox: '<svg viewBox="0 0 24 24"><path d="M22 12h-6l-2 3h-4l-2-3H2"/><path d="M5.5 5.1 2 12v6a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2v-6l-3.5-6.9A2 2 0 0 0 16.8 4H7.2a2 2 0 0 0-1.7 1.1z"/></svg>',
    bell: '<svg viewBox="0 0 24 24"><path d="M18 8a6 6 0 0 0-12 0c0 7-3 9-3 9h18s-3-2-3-9"/><path d="M13.7 21a2 2 0 0 1-3.4 0"/></svg>',
  };
  const TM = {
    rozprawa: { cls: 'rozprawa', icon: IC.scale, lbl: 'Rozprawa' },
    termin: { cls: 'termin', icon: IC.clock, lbl: 'Termin pisma' },
    opl: { cls: 'opl', icon: IC.coin, lbl: 'Opłata' },
    doreczenie: { cls: 'doreczenie', icon: IC.inbox, lbl: 'Doręczenie' },
    notatka: { cls: 'przypomnienie', icon: IC.bell, lbl: 'Przypomnienie' },
    przypomnienie: { cls: 'przypomnienie', icon: IC.bell, lbl: 'Przypomnienie' },
  };
  function typMeta(type) { return TM[type] || TM.termin; }

  function caseMap() {
    const m = {};
    try { (window.__caseList ? window.__caseList() : []).forEach(c => { if (c.id) m[c.id] = c; if (c.folder) m[c.folder] = c; }); } catch(e){ window.__danacoUsterka && window.__danacoUsterka(e, 'hub-terminarz.redesign.js:45'); }
    return m;
  }

  /* ───────────────────────── CSS (raz) ───────────────────────── */
  function injectStyles() {
    if (document.getElementById('terminarz-redesign-css')) return;
    const s = document.createElement('style'); s.id = 'terminarz-redesign-css';
    s.textContent = `
      #terminy .trm-grid{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1.15fr);gap:18px;align-items:stretch;margin-top:20px}
      @media(max-width:1180px){#terminy .trm-grid{grid-template-columns:1fr}}
      #terminy .trm-left,#terminy .trm-right{display:flex;flex-direction:column;gap:18px;min-width:0}
      #terminy .trm-left > .card:last-child,#terminy .trm-right > .card:last-child{flex:1 1 auto}
      #terminy .trm-form-h{font:600 var(--dn-fs-base) var(--ff);color:var(--text);margin-bottom:14px;display:flex;align-items:center;gap:8px}
      #terminy .trm-form-h .ct-ic svg{width:16px;height:16px}
      #terminy .trm-form-grid{display:flex;flex-direction:column;gap:12px}
      #terminy .trm-cal-card{padding:14px 16px}
      #terminy .trm-cal-card .cal-toolbar{margin-bottom:8px}
      #terminy .trm-list-head{display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:10px}
      #terminy .card-title .ct-ic svg{width:15px;height:15px}
      #terminy .card-title .ct-cnt{font:700 var(--dn-fs-xs)/1 var(--ff);color:var(--gold-dark);background:var(--gold-ghost);padding:3px 8px;border-radius:var(--dn-r-xl);font-variant-numeric:tabular-nums}
      #terminy .term-view-switch{display:inline-flex;gap:2px;background:var(--surface);border:1px solid var(--border-subtle);border-radius:var(--dn-r-sm);padding:3px}
      #terminy .term-view-btn{font:600 var(--dn-fs-sm) var(--ff);color:var(--text-3);background:transparent;border:none;padding:6px 12px;border-radius:var(--dn-r-sm);cursor:pointer;transition: background-color .14s, border-color .14s, color .14s, box-shadow .14s, opacity .14s, transform .14s, filter .14s}
      #terminy .term-view-btn:hover{color:var(--text)}
      #terminy .term-view-btn.active{background:var(--card);color:var(--gold-dark);box-shadow:var(--sh-1)}
      #terminy .trm-body{padding:6px 0;max-height:620px;overflow:auto}
      #terminy .pul-subhead{padding:11px 22px 7px;font:600 var(--dn-fs-xs)/1 var(--ff);text-transform:uppercase;letter-spacing:1.5px;color:var(--text-4);background:var(--card);position:sticky;top:0;z-index:calc(var(--dn-warstwa-tresc) + 1)}
      #terminy .pul-subhead:not(:first-child){border-top:1px solid var(--border-subtle);margin-top:2px}
      #terminy .pul-subhead .sh-cnt{color:var(--gold-dark)}
      #terminy .pul-row{display:flex;align-items:center;gap:14px;padding:13px 22px;border-bottom:1px solid var(--border-subtle);cursor:pointer;transition:background .12s;position:relative}
      #terminy .pul-row:last-child{border-bottom:none}
      #terminy .pul-row:hover{background:var(--hover)}
      #terminy .pul-row.lnk::before{content:'';position:absolute;left:0;top:9px;bottom:9px;width:0;background:var(--gold);border-radius:0 var(--dn-r-xs) var(--dn-r-xs) 0;transition:width .15s}
      #terminy .pul-row.lnk:hover::before{width:3px}
      #terminy .pul-row.done .pul-row-title{text-decoration:line-through;color:var(--text-3)}
      #terminy .pul-tic{width:34px;height:34px;border-radius:var(--dn-r-sm);display:flex;align-items:center;justify-content:center;flex-shrink:0;background:var(--surface);border:1px solid var(--border-subtle)}
      #terminy .pul-tic svg{width:17px;height:17px;fill:none;stroke:var(--text-3);stroke-width:1.65;stroke-linecap:round;stroke-linejoin:round}
      #terminy .pul-tic.rozprawa{background:rgba(74,112,144,.10);border-color:rgba(74,112,144,.25)} #terminy .pul-tic.rozprawa svg{stroke:var(--steel)}
      #terminy .pul-tic.termin{background:rgba(160,64,64,.08);border-color:rgba(160,64,64,.22)} #terminy .pul-tic.termin svg{stroke:var(--red)}
      #terminy .pul-tic.opl{background:rgba(138,104,32,.10);border-color:rgba(138,104,32,.22)} #terminy .pul-tic.opl svg{stroke:var(--amber)}
      #terminy .pul-tic.doreczenie{background:var(--gold-ghost);border-color:rgba(150,118,42,.22)} #terminy .pul-tic.doreczenie svg{stroke:var(--gold-dark)}
      #terminy .pul-tic.przypomnienie{background:rgba(74,122,96,.10);border-color:rgba(74,122,96,.22)} #terminy .pul-tic.przypomnienie svg{stroke:var(--green)}
      #terminy .pul-row-body{flex:1;min-width:0}
      #terminy .pul-row-title{font:500 var(--dn-fs-base)/1.4 var(--ff);color:var(--text);overflow:hidden;text-overflow:ellipsis;white-space:nowrap;display:flex;align-items:center;gap:8px}
      #terminy .pul-row-sub{font:400 var(--dn-fs-sm)/1.4 var(--ff);color:var(--text-3);margin-top:3px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
      #terminy .pul-row-sub .mono{color:var(--text-2);font-weight:600;font-variant-numeric:tabular-nums;font-family:var(--ff-m)}
      #terminy .pul-godz{font:600 var(--dn-fs-xs)/1 var(--ff);color:var(--gold-dark);background:var(--gold-ghost);padding:3px 7px;border-radius:var(--dn-r-xs);font-variant-numeric:tabular-nums}
      #terminy .pul-row-end{display:flex;align-items:center;gap:8px;flex-shrink:0}
      #terminy .pul-chip{font:600 var(--dn-fs-xs)/1 var(--ff);padding:5px 9px;border-radius:var(--dn-r-xs);white-space:nowrap;font-variant-numeric:tabular-nums}
      #terminy .pul-chip.crit{background:rgba(160,64,64,.12);color:var(--red)}
      #terminy .pul-chip.past{background:rgba(160,64,64,.16);color:var(--red);border:1px dashed rgba(160,64,64,.4)}
      #terminy .pul-chip.soon{background:rgba(138,104,32,.12);color:var(--amber)}
      #terminy .pul-chip.far{background:var(--surface);color:var(--text-3)}
      #terminy .trm-acts{display:flex;gap:4px;opacity:0;transition:opacity .14s}
      #terminy .pul-row:hover .trm-acts{opacity:1}
      #terminy .trm-act{width:26px;height:26px;border-radius:var(--dn-r-sm);border:1px solid var(--border);background:var(--card);color:var(--text-3);font-size:var(--dn-fs-sm);display:flex;align-items:center;justify-content:center;cursor:pointer;transition: background-color .12s, border-color .12s, color .12s, box-shadow .12s, opacity .12s, transform .12s, filter .12s}
      #terminy .trm-act:hover{border-color:var(--gold);color:var(--text)}
      #terminy .trm-act.del:hover{border-color:var(--red);color:var(--red)}
      #terminy .trm-empty{padding:34px 22px;text-align:center;color:var(--text-4);font:400 var(--dn-fs-base) var(--ff)}
      #terminy .trm-next{background:linear-gradient(135deg,var(--card),var(--gold-ghost));border-left:3px solid var(--gold)}
      #terminy .trm-next-lbl{font:600 var(--dn-fs-xs) var(--ff);text-transform:uppercase;letter-spacing:1.4px;color:var(--text-4);margin-bottom:10px}
      #terminy .trm-next-chip{display:flex;gap:8px;align-items:center;margin-bottom:11px}
      #terminy .trm-next-opis{font:600 var(--dn-fs-md)/1.3 var(--ff);color:var(--text);margin-bottom:5px}
      #terminy .trm-next-sub{font:400 var(--dn-fs-sm) var(--ff);color:var(--text-3)}
      #terminy .trm-next-sub .mono2{font-weight:600;color:var(--text-2);font-variant-numeric:tabular-nums;font-family:var(--ff-m)}
      #terminy .legend-row{display:flex;align-items:center;gap:11px;padding:11px 22px;border-bottom:1px solid var(--border-subtle);font:400 var(--dn-fs-base) var(--ff);color:var(--text-2)}
      #terminy .legend-row:last-child{border-bottom:none}
      #terminy .legend-dot{width:10px;height:10px;border-radius:50%;flex-shrink:0}
      #terminy .legend-row .n{margin-left:auto;font-weight:700;color:var(--text);font-variant-numeric:tabular-nums}
      /* dark-mode korekty dla wartości na sztywno */
      html[data-theme="dark"] #terminy .pul-chip.far{background:rgba(255,255,255,.06);color:var(--text-2)}
      html[data-theme="dark"] #terminy .pul-godz{background:rgba(196,174,132,.20);color:var(--gold-dark)}
      html[data-theme="dark"] #terminy .trm-act{background:rgba(255,255,255,.04)}
    `;
    document.head.appendChild(s);
  }

  /* ───────────────── SZKIELET sekcji (idempotentny) ───────────────── */
  // Zwraca true gdy faktycznie przebudował (wtedy caller dopełnia kalendarz).
  function buildSection() {
    const sec = document.getElementById('terminy');
    if (!sec) return false;
    if (document.getElementById('trm-redesign-root')) return false;  // już zbudowane
    injectStyles();
    sec.innerHTML = `
      <div id="trm-redesign-root">
      <div class="sec-head"><div class="sec-head-main">
        <div class="section-label">CRS / Terminarz</div>
        <h2 class="sec-title">Terminarz procesowy</h2>
        <p class="sec-desc">Po lewej — najbliższe terminy procesowe ze wszystkich spraw (rozprawy, terminy pisemne, opłaty, przypomnienia) wraz z dodawaniem wydarzeń. Po prawej — pełny kalendarz miesięczny. Dane łączą terminy zarejestrowane ręcznie z zaindeksowanymi z akt.</p>
      </div></div>

      <div class="trm-grid">
        <!-- LEWA: formularz dodawania + lista najbliższych terminów -->
        <div class="trm-left">
          <div class="card"><div class="card-body" style="padding:20px 22px">
            <div class="trm-form-h"><span class="ct-ic">${IC.clock}</span>Dodaj termin / wydarzenie</div>
            <div class="trm-form-grid">
              <div><label class="fld-label">Nazwa terminu</label><input id="term-name" class="fld-input" placeholder="np. Rozprawa, Termin apelacji…"></div>
              <div style="display:flex;gap:12px;flex-wrap:wrap">
                <div style="flex:1;min-width:120px"><label class="fld-label">Data</label><input id="term-date" type="date" class="fld-input"></div>
                <div style="flex:1;min-width:120px"><label class="fld-label">Typ</label><select id="term-type" class="fld-select"><option value="rozprawa">Rozprawa</option><option value="termin">Termin pisma</option><option value="opl">Opłata</option><option value="przypomnienie">Przypomnienie</option></select></div>
              </div>
              <div><label class="fld-label">Sprawa</label><select id="term-case" class="fld-select" onchange="__termRenderDocsPicker()"></select></div>
              <button class="btn gold" onclick="addTermin()" style="align-self:flex-start">＋ Dodaj termin</button>
            </div>
            <div id="term-docs-picker" style="margin-top:14px;display:none">
              <label class="fld-label">Powiąż z dokumentami źródłowymi <span style="color:var(--text-3);font-weight:400">(opcjonalnie)</span></label>
              <div id="term-docs-picker-list" style="display:flex;flex-wrap:wrap;gap:6px;max-height:140px;overflow-y:auto;padding:8px;border:1px solid var(--border);border-radius:var(--dn-r-sm);background:var(--surface)"></div>
            </div>
          </div></div>

          <div class="card">
            <div class="card-head trm-list-head">
              <div class="card-title"><span class="ct-ic">${IC.clock}</span>Najbliższe terminy <span class="ct-cnt" id="trm-total">0</span></div>
              <div class="term-view-switch" id="term-view-switch">
                <button class="term-view-btn active" data-mode="pending" title="Aktywne (do zrobienia)">Aktywne</button>
                <button class="term-view-btn" data-mode="archived" title="Wykonane / archiwalne">Archiwalne</button>
                <button class="term-view-btn" data-mode="all" title="Wszystkie">Wszystkie</button>
                <button class="term-view-btn" data-mode="hidden" title="Ukryte — przywróć ↻">Ukryte</button>
              </div>
            </div>
            <div class="trm-body"><div id="terminy-list"></div></div>
          </div>
        </div>

        <!-- PRAWA: kalendarz miesięczny -->
        <div class="trm-right">
          <div class="card trm-cal-card">
            <div class="cal-toolbar">
              <div class="cal-nav">
                <button class="cal-nav-btn" onclick="calNav(-1)" title="Poprzedni miesiąc"><svg viewBox="0 0 24 24"><polyline points="15 18 9 12 15 6"/></svg></button>
                <div class="cal-title" id="cal-title">—</div>
                <button class="cal-nav-btn" onclick="calNav(1)" title="Następny miesiąc"><svg viewBox="0 0 24 24"><polyline points="9 18 15 12 9 6"/></svg></button>
                <button class="btn ghost sm" onclick="calToday()" style="margin-left:14px">Dzisiaj</button>
              </div>
              <div class="cal-filters">
                <button class="cal-filter active" data-cf="all">Wszystkie</button>
                <button class="cal-filter" data-cf="rozprawa">Rozprawy</button>
                <button class="cal-filter" data-cf="termin">Terminy pism</button>
                <button class="cal-filter" data-cf="opl">Opłaty</button>
                <button class="cal-filter" data-cf="notatka">Przypomnienia</button>
                <button class="btn gold sm" style="margin-left:14px" onclick="addEvent()">+ Dodaj wydarzenie</button>
              </div>
            </div>
            <div class="cal-grid" id="cal-grid"></div>
            <div class="cal-legend">
              <div class="cal-legend-item"><div class="cal-legend-dot" style="background:rgba(74,112,144,0.10);border-left:3px solid var(--steel)"></div>Rozprawa sądowa</div>
              <div class="cal-legend-item"><div class="cal-legend-dot" style="background:rgba(160,64,64,0.08);border-left:3px solid var(--red)"></div>Termin pisma / krytyczny</div>
              <div class="cal-legend-item"><div class="cal-legend-dot" style="background:rgba(138,104,32,0.10);border-left:3px solid var(--amber)"></div>Termin opłaty</div>
              <div class="cal-legend-item"><div class="cal-legend-dot" style="background:rgba(74,122,96,0.10);border-left:3px solid var(--green)"></div>Przypomnienie / notatka</div>
              <div class="cal-legend-item"><div class="cal-legend-dot" style="background:var(--surface);border-left:3px solid var(--plat-300)"></div>Święto państwowe</div>
            </div>
          </div>
        </div>
      </div>
      </div>`;

    // re-bind: filtry kalendarza (natywne listenery zniknęły przy przebudowie)
    sec.querySelectorAll('.cal-filter').forEach(b => b.addEventListener('click', () => {
      sec.querySelectorAll('.cal-filter').forEach(x => x.classList.remove('active'));
      b.classList.add('active');
      try { window.CAL_FILTER = b.dataset.cf; } catch(e){ window.__danacoUsterka && window.__danacoUsterka(e, 'hub-terminarz.redesign.js:207'); }
      if (typeof window.renderCalendar === 'function') window.renderCalendar();
    }));
    // re-bind: przełącznik widoku listy
    sec.querySelectorAll('.term-view-btn').forEach(b => b.addEventListener('click', () => {
      STATE.viewMode = b.dataset.mode;
      sec.querySelectorAll('.term-view-btn').forEach(x => x.classList.toggle('active', x === b));
      renderList();
    }));
    // wypełnij dropdown spraw (jak natywny renderTerminyLive)
    try { if (typeof window.__fillSelect === 'function') window.__fillSelect('term-case', 'case'); } catch(e){ window.__danacoUsterka && window.__danacoUsterka(e, 'hub-terminarz.redesign.js:217'); }
    return true;
  }

  /* ───────────────── render LISTY + sidebar (na żywo) ───────────────── */
  function renderList() {
    const host = document.getElementById('terminy-list');
    if (!host) return;
    const CM = caseMap();
    let all = [];
    try { all = (window.__zbierzWszystkieTerminy ? window.__zbierzWszystkieTerminy() : []) || []; } catch (e) { console.warn('[terminarz] zbierz', e); }

    const mode = STATE.viewMode;
    let items = all.filter(t => {
      if (mode === 'hidden') return t._hidden;
      if (t._hidden) return false;
      const done = t.status === 'done';
      if (mode === 'pending') return !done;
      if (mode === 'archived') return done;
      return true;
    }).map(t => {
      const cid = t.caseId || t._vaultCase || '';
      const c = CM[cid];
      return { ...t, _dni: dni(t.date), _sygn: (c && c.sygnatura) || '', _klient: (c && (c.klient || c.strona)) || '', _cid: cid };
    });
    items.sort((a, b) => (a._dni == null ? 99999 : a._dni) - (b._dni == null ? 99999 : b._dni));

    document.getElementById('trm-total').textContent = items.length;

    if (!items.length) {
      host.innerHTML = '<div class="trm-empty">' + (mode === 'hidden' ? 'Brak ukrytych terminów' : mode === 'archived' ? 'Brak wykonanych terminów' : 'Brak terminów do wyświetlenia') + '</div>';
      renderSidebar([]);
      return;
    }

    const groups = [
      { lbl: 'Po terminie', test: t => t._dni != null && t._dni < 0 },
      { lbl: 'Dziś', test: t => t._dni === 0 },
      { lbl: 'W tym tygodniu', test: t => t._dni >= 1 && t._dni <= 7 },
      { lbl: 'W ciągu 2 tygodni', test: t => t._dni >= 8 && t._dni <= 14 },
      { lbl: 'Później', test: t => t._dni != null && t._dni >= 15 },
      { lbl: 'Bez daty', test: t => t._dni == null },
    ];
    let html = '';
    for (const g of groups) {
      const gi = items.filter(g.test);
      if (!gi.length) continue;
      html += '<div class="pul-subhead">' + g.lbl + ' <span class="sh-cnt">· ' + gi.length + '</span></div>';
      html += gi.map(rowHtml).join('');
    }
    host.innerHTML = html;

    // bind interakcji
    host.querySelectorAll('.pul-row').forEach(el => {
      const id = el.getAttribute('data-id'); const cid = el.getAttribute('data-case'); const src = el.getAttribute('data-src');
      el.addEventListener('click', ev => {
        if (ev.target.closest('.trm-act')) return;  // akcje obsługiwane osobno
        if (src === 'vault' && cid && window.openCase) { window.openCase(cid); return; }
        if (window.editTermin) window.editTermin(id);
      });
      el.querySelectorAll('.trm-act').forEach(btn => btn.addEventListener('click', ev => {
        ev.stopPropagation();
        const act = btn.getAttribute('data-act');
        if (act === 'done' && window.toggleTerminDone) window.toggleTerminDone(id);
        else if (act === 'edit' && window.editTermin) window.editTermin(id);
        else if (act === 'del' && window.delTermin) window.delTermin(id);
        else if (act === 'unhide' && window.unhideTermin) window.unhideTermin(id);
      }));
    });

    renderSidebar(items);
  }

  function rowHtml(t) {
    const tm = typMeta(t.type);
    const g = godzOf(t);
    const sub = [t._sygn ? '<span class="mono">' + esc(t._sygn) + '</span>' : '', esc(t._klient || tm.lbl)].filter(Boolean).join(' · ');
    const done = t.status === 'done';
    const acts = STATE.viewMode === 'hidden'
      ? '<button class="trm-act" data-act="unhide" title="Przywróć">↻</button>'
      : '<button class="trm-act" data-act="done" title="' + (done ? 'Oznacz jako aktywne' : 'Oznacz jako wykonane') + '">' + (done ? '↺' : '✓') + '</button>'
        + (t._src !== 'vault' ? '<button class="trm-act" data-act="edit" title="Edytuj">✎</button>' : '')
        + '<button class="trm-act del" data-act="del" title="' + (t._src === 'vault' ? 'Ukryj' : 'Usuń') + '"><svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="3 6 5 6 21 6"/><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2"/></svg></button>';
    return '<div class="pul-row pul-row-term lnk' + (done ? ' done' : '') + '" data-id="' + esc(t.id) + '" data-case="' + esc(t._cid) + '" data-src="' + esc(t._src || '') + '">'
      + '<div class="pul-tic ' + tm.cls + '">' + tm.icon + '</div>'
      + '<div class="pul-row-body">'
      + '<div class="pul-row-title">' + esc(t.nazwa || tm.lbl) + (g ? '<span class="pul-godz">' + g + '</span>' : '') + '</div>'
      + '<div class="pul-row-sub">' + (sub || '—') + '</div>'
      + '</div>'
      + '<div class="pul-row-end"><span class="pul-chip ' + chipCls(t._dni) + '">' + chipTxt(t._dni) + '</span>'
      + '<div class="trm-acts">' + acts + '</div></div>'
      + '</div>';
  }

  function renderSidebar(items) {
    // Najbliższy termin: najmniejsze _dni >= 0; gdy brak → najbliższy zaległy
    const card = document.getElementById('trm-next-card');
    const body = document.getElementById('trm-next-body');
    const upcoming = items.filter(t => t._dni != null && t._dni >= 0);
    const next = upcoming[0] || items.find(t => t._dni != null) || null;
    if (next && card && body) {
      const g = godzOf(next);
      card.style.display = '';
      body.innerHTML = '<div class="trm-next-chip"><span class="pul-chip ' + chipCls(next._dni) + '">' + chipTxt(next._dni) + '</span>' + (g ? '<span class="pul-godz">' + g + '</span>' : '') + '</div>'
        + '<div class="trm-next-opis">' + esc(next.nazwa || typMeta(next.type).lbl) + '</div>'
        + '<div class="trm-next-sub">' + (next._sygn ? '<span class="mono2">' + esc(next._sygn) + '</span> · ' : '') + esc(next._klient || '') + '</div>';
    } else if (card) { card.style.display = 'none'; }

    // Rozkład typów
    const cnt = { rozprawa: 0, termin: 0, opl: 0, doreczenie: 0, przypomnienie: 0 };
    items.forEach(t => { const cls = typMeta(t.type).cls; cnt[cls] = (cnt[cls] || 0) + 1; });
    const types = document.getElementById('trm-types');
    if (types) types.innerHTML =
      legendRow('var(--steel)', 'Rozprawy', cnt.rozprawa)
      + legendRow('var(--red)', 'Terminy pisemne', cnt.termin)
      + legendRow('var(--amber)', 'Opłaty', cnt.opl)
      + legendRow('var(--gold-dark)', 'Doręczenia', cnt.doreczenie)
      + legendRow('var(--green)', 'Przypomnienia', cnt.przypomnienie);

    // Pilność
    const u = { crit: 0, soon: 0, far: 0, past: 0 };
    items.forEach(t => { u[chipCls(t._dni)] = (u[chipCls(t._dni)] || 0) + 1; });
    const urg = document.getElementById('trm-urgency');
    if (urg) urg.innerHTML =
      legendChip('past', 'Po terminie', u.past)
      + legendChip('crit', '≤3 dni', u.crit)
      + legendChip('soon', 'do 7 dni', u.soon)
      + legendChip('far', 'dalej', u.far);
  }
  function legendRow(color, label, n) { return '<div class="legend-row"><span class="legend-dot" style="background:' + color + '"></span>' + label + '<span class="n">' + n + '</span></div>'; }
  function legendChip(cls, label, n) { return '<div class="legend-row"><span class="pul-chip ' + cls + '">' + label + '</span><span class="n">' + n + '</span></div>'; }

  /* ───────────────── OVERRIDE + boot ───────────────── */
  function renderTerminarz() {
    const built = buildSection();
    renderList();
    if (built && typeof window.renderKalendarzLive === 'function') { try { window.renderKalendarzLive(); if (typeof window.calToday === 'function') window.calToday(); } catch(e){ window.__danacoUsterka && window.__danacoUsterka(e, 'hub-terminarz.redesign.js:353'); } }
  }

  function boot() {
    // Przejmij główny render listy — natywne hooki goTab/add/edit wołają window.renderTerminyLive
    window.renderTerminyLive = renderTerminarz;
    window.renderTerminarz = renderTerminarz;
    // jeśli sekcja już aktywna (powrót) — zbuduj od razu
    if (document.getElementById('terminy') && document.getElementById('terminy').classList.contains('active')) {
      try { renderTerminarz(); } catch(e){ window.__danacoUsterka && window.__danacoUsterka(e, 'hub-terminarz.redesign.js:362'); }
    }
    console.debug('[DANACO Terminarz · REDESIGN] gotowy');
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
})();
