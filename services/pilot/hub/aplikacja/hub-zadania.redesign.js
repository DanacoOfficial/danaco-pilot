// Copyright (c) 2026 Danaco Official | Danaco Holding Group Sp. z o.o. All rights reserved.
// Use is subject to license terms: see the LICENSE file or https://www.danaco-group.pl
// https://github.com/DanacoOfficial | support@danaco-group.pl
/* ════════════════════════════════════════════════════════════════
   hub-zadania.redesign.js — sekcja #zadania  (CRS / Zadania)
   ----------------------------------------------------------------
   Agregat „do zrobienia" ze WSZYSTKICH spraw:
     • zadania + zarządzenia  (todo / zarzadzenia / localStorage)
     • nadchodzące terminy procesowe
     • pisma (robocze / w toku)
   Źródło danych: window.__pulpitData  (eksport z hub-pulpit.redesign.js).
   Render wyzwalany przez goTab('zadania') — moduł owija globalne goTab.
   ════════════════════════════════════════════════════════════════ */
(function () {
  'use strict';

  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, m => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[m])); }
  function dni(d) { if (!d) return null; const t = window.__locD(d); if (isNaN(t)) return null; const now = new Date(); now.setHours(0, 0, 0, 0); t.setHours(0, 0, 0, 0); return Math.round((t - now) / 86400000); }
  function chipTxt(d) { return d == null ? 'bez terminu' : d < 0 ? (Math.abs(d) === 1 ? '1 dzień po' : Math.abs(d) + ' dni po') : d === 0 ? 'DZIŚ' : d === 1 ? 'jutro' : 'za ' + d + ' dni'; }
  function chipCls(d) { return d == null ? 'far' : d < 0 ? 'past' : d <= 3 ? 'crit' : d <= 7 ? 'soon' : 'far'; }
  function prioDot(p) { return p === 'wysoki' ? 'var(--red)' : p === 'sredni' ? 'var(--amber)' : 'var(--text-4)'; }
  function openC(id) { if (id && typeof window.openCase === 'function') { try { window.openCase(id); } catch (e) { console.warn('[zadania] openCase', e); } } }

  function injectCss() {
    if (document.getElementById('zadania-redesign-css')) return;
    const s = document.createElement('style'); s.id = 'zadania-redesign-css';
    s.textContent = `
      #zadania .zd-kpis{display:grid;grid-template-columns:repeat(auto-fit,minmax(170px,1fr));gap:14px;margin:0 0 24px}
      #zadania .zd-kpi{background:var(--card);border:1px solid var(--border-subtle);border-left:3px solid var(--gold);border-radius:var(--dn-r-lg);padding:16px 20px}
      #zadania .zd-kpi .n{font:600 var(--dn-fs-2xl) var(--ff-s,inherit);color:var(--text);line-height:1}
      #zadania .zd-kpi .l{font:500 var(--dn-fs-xs) var(--ff,inherit);text-transform:uppercase;letter-spacing:.06em;color:var(--text-3);margin-top:7px}
      #zadania .zd-cols{display:grid;grid-template-columns:1fr 1fr;gap:18px;align-items:stretch}
      @media(max-width:1100px){#zadania .zd-cols{grid-template-columns:1fr}}
      #zadania .zd-card{background:var(--card);border:1px solid var(--border-subtle);border-radius:var(--dn-r-lg);overflow:hidden}
      #zadania .zd-card.full{grid-column:1 / -1}
      #zadania .zd-chead{display:flex;align-items:center;gap:10px;padding:15px 20px;border-bottom:1px solid var(--border-subtle)}
      #zadania .zd-chead .t{font:600 var(--dn-fs-base) var(--ff,inherit);color:var(--text)}
      #zadania .zd-chead .c{font:600 var(--dn-fs-xs) var(--ff,inherit);color:var(--gold-dark);background:var(--gold-ghost);border-radius:var(--dn-r-xl);padding:2px 9px;margin-left:auto}
      #zadania .zd-body{padding:4px 0;max-height:460px;overflow:auto}
      #zadania .zd-item{display:grid;grid-template-columns:auto 1fr auto;gap:14px;align-items:center;padding:11px 20px;cursor:pointer;transition:background .12s;border-bottom:1px solid var(--border-subtle)}
      #zadania .zd-item:last-child{border-bottom:none}
      #zadania .zd-item:hover{background:var(--surface)}
      #zadania .zd-dot{width:9px;height:9px;border-radius:50%;flex-shrink:0}
      #zadania .zd-main{min-width:0}
      #zadania .zd-tt{font:500 var(--dn-fs-base)/1.4 var(--ff,inherit);color:var(--text);overflow:hidden;text-overflow:ellipsis;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical}
      #zadania .zd-sub{font:400 var(--dn-fs-sm) var(--ff,inherit);color:var(--text-3);margin-top:3px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
      #zadania .zd-rt{display:flex;flex-direction:row;align-items:center;gap:8px;flex-shrink:0}
      #zadania .zd-addbar{display:flex;gap:10px;flex-wrap:wrap;align-items:center;background:var(--card);border:1px solid var(--border-subtle);border-radius:var(--dn-r-lg);padding:14px 16px;margin:0 0 18px}
      #zadania .zd-inp{font:400 var(--dn-fs-base) var(--ff,inherit);color:var(--text);background:var(--surface);border:1px solid var(--border);border-radius:var(--dn-r-sm);padding:9px 12px;outline:none}
      #zadania .zd-inp:focus{border-color:var(--gold)}
      #zadania .zd-inp-grow{flex:1;min-width:200px}
      #zadania .zd-add{font:600 var(--dn-fs-sm) var(--ff,inherit);color:#fff;background:linear-gradient(135deg,var(--gold),var(--gold-dark));border:none;border-radius:var(--dn-r-sm);padding:10px 16px;cursor:pointer;transition: background-color .15s, border-color .15s, color .15s, box-shadow .15s, opacity .15s, transform .15s, filter .15s;white-space:nowrap}
      #zadania .zd-add:hover{transform:translateY(-1px);box-shadow:var(--sh-2)}
      #zadania .zd-acts{display:flex;gap:4px}
      #zadania .zd-act{width:26px;height:26px;border-radius:var(--dn-r-sm);border:1px solid var(--border);background:var(--card);color:var(--text-3);font-size:var(--dn-fs-sm);cursor:pointer;display:inline-flex;align-items:center;justify-content:center;transition: background-color .12s, border-color .12s, color .12s, box-shadow .12s, opacity .12s, transform .12s, filter .12s}
      #zadania .zd-act:hover{border-color:var(--gold);color:var(--text)}
      #zadania .zd-act.del:hover{border-color:var(--red);color:var(--red)}
      #zadania .zd-item.done .zd-tt{text-decoration:line-through;color:var(--text-3)}
      #zadania .zd-chip{font:600 var(--dn-fs-xs) var(--ff,inherit);padding:4px 10px;border-radius:var(--dn-r-xl);white-space:nowrap;background:var(--surface);color:var(--text-3)}
      #zadania .zd-chip.crit{background:var(--dn-blad-bg);color:var(--dn-blad-fg)} #zadania .zd-chip.soon{background:var(--dn-ostrz-bg);color:var(--dn-ostrz-fg)} #zadania .zd-chip.past{background:var(--dn-blad-bg);color:var(--dn-blad-fg)}
      #zadania .zd-godz{font:600 var(--dn-fs-sm) var(--ff-m,inherit);color:var(--text-2)}
      #zadania .zd-empty{padding:30px 20px;text-align:center;color:var(--text-4);font:400 var(--dn-fs-base) var(--ff,inherit)}
    `;
    document.head.appendChild(s);
  }

  // jeden wiersz; klik obsłużony przez delegację (data-case)
  function row(dot, tytul, sub, rt, caseId) {
    return '<div class="zd-item" data-case="' + esc(caseId || '') + '">'
      + '<span class="zd-dot" style="background:' + dot + '"></span>'
      + '<div class="zd-main"><div class="zd-tt">' + esc(tytul || '—') + '</div>' + (sub ? '<div class="zd-sub">' + sub + '</div>' : '') + '</div>'
      + '<div class="zd-rt">' + (rt || '') + '</div>'
      + '</div>';
  }

  function render() {
    const sec = document.getElementById('zadania');
    if (!sec) return;
    injectCss();
    const D = window.__pulpitData || {};
    let zadania = [], terminy = [], pisma = [];
    try { zadania = (D.zadania && D.zadania()) || []; } catch (e) { console.warn('[zadania] zadania()', e); }
    try { terminy = (D.terminy && D.terminy()) || []; } catch (e) { console.warn('[zadania] terminy()', e); }
    try { pisma = (D.pisma && D.pisma()) || []; } catch (e) { console.warn('[zadania] pisma()', e); }

    // sortowania
    zadania = zadania.slice().sort((a, b) => { const da = dni(a.deadline), db = dni(b.deadline); if (da == null && db == null) return 0; if (da == null) return 1; if (db == null) return -1; return da - db; });
    const allTerm = terminy.filter(t => t.d != null);
    // pokazuj nadchodzące + niedawno zaległe (do 14 dni wstecz); pomijamy archiwalne sprzed >14 dni
    const term = allTerm.filter(t => t.d >= -14).sort((a, b) => a.d - b.d);
    const term7 = term.filter(t => t.d >= 0 && t.d <= 7).length;
    const pismaRob = pisma.filter(p => !/wysłan|wyslan|złożon|zlozon|gotow|final/i.test(p.status || ''));

    // ── ŹRÓDŁA ZADAŃ ──
    const userT = readUserTasks();                                  // localStorage — pełny CRUD
    const userKeys = new Set(userT.map(z => (z.tytul || '') + '|' + (z.caseId || '')));
    const caseT = collectCaseTasks().filter(z => !userKeys.has((z.tytul || '') + '|' + (z.case_id || ''))); // vault — read-only
    const zadCount = userT.length + caseT.length;
    const zadBody = (userT.map(z => taskRow(z, true)).join('') + caseT.map(z => taskRow(z, false)).join(''))
      || '<div class="zd-empty">Brak zadań. Dodaj pierwsze powyżej.</div>';

    // ── terminy procesowe ──
    const termHtml = term.length
      ? term.map(t => {
        const sub = [esc(t.sygn || ''), esc(t.sad || t.klient || '')].filter(Boolean).join(' · ');
        const rt = '<span class="zd-chip ' + chipCls(t.d) + '">' + chipTxt(t.d) + '</span>';
        return row(t.d <= 3 ? 'var(--red)' : t.d <= 7 ? 'var(--amber)' : 'var(--gold)', t.opis || 'Termin', sub, rt, t.case_id);
      }).join('')
      : '<div class="zd-empty">Brak nadchodzących terminów</div>';
    const pisHtml = pisma.length
      ? pisma.slice(0, 24).map(p => row('var(--steel,#4A7090)', p.tytul, esc(p.sygn || '') + (p.status ? ' · ' + esc(p.status) : ''), p.data ? '<span class="zd-sub">' + esc(p.data) + '</span>' : '', p.case_id)).join('')
      : '<div class="zd-empty">Brak pism w sprawach</div>';

    sec.innerHTML = `
      <div class="sec-head">
        <div class="sec-head-main">
          <div class="section-label">CRS / Zadania</div>
          <h2 class="sec-title">Zadania</h2>
          <p class="sec-desc">Zarządzaj zadaniami i zarządzeniami ze wszystkich spraw — dodawaj, oznaczaj jako wykonane i usuwaj. Po prawej: nadchodzące terminy procesowe. Kliknij pozycję powiązaną ze sprawą, aby ją otworzyć.</p>
        </div>
      </div>
      <div class="zd-addbar">
        <input id="zd-new-tytul" class="zd-inp zd-inp-grow" placeholder="Nowe zadanie / zarządzenie…" autocomplete="off">
        <select id="zd-new-case" class="zd-inp" aria-label="Sprawa nowego zadania"></select>
        <input id="zd-new-date" type="date" class="zd-inp" title="Termin (opcjonalnie)">
        <select id="zd-new-prio" class="zd-inp" aria-label="Priorytet nowego zadania"><option value="sredni">Priorytet: średni</option><option value="wysoki">Priorytet: wysoki</option><option value="niski">Priorytet: niski</option></select>
        <button class="zd-add" id="zd-add">+ Dodaj zadanie</button>
      </div>
      <div class="zd-cols">
        <div class="zd-card">
          <div class="zd-chead"><span class="t">Zadania i zarządzenia</span><span class="c">${zadCount}</span></div>
          <div class="zd-body">${zadBody}</div>
        </div>
        <div class="zd-card">
          <div class="zd-chead"><span class="t">Terminy procesowe</span><span class="c">${term.length}</span></div>
          <div class="zd-body">${termHtml}</div>
        </div>
        ${pisma.length ? `<div class="zd-card full">
          <div class="zd-chead"><span class="t">Pisma w sprawach</span><span class="c">${pisma.length}</span></div>
          <div class="zd-body">${pisHtml}</div>
        </div>` : ''}
      </div>`;

    // formularz dodawania
    fillCaseSelect();
    const addBtn = document.getElementById('zd-add'); if (addBtn) addBtn.addEventListener('click', addTask);
    const tEl = document.getElementById('zd-new-tytul'); if (tEl) tEl.addEventListener('keydown', e => { if (e.key === 'Enter') addTask(); });
    // akcje zadań użytkownika (wykonaj / usuń)
    sec.querySelectorAll('.zd-item[data-task]').forEach(el => {
      const id = el.getAttribute('data-task');
      el.querySelectorAll('.zd-act').forEach(b => b.addEventListener('click', ev => {
        ev.stopPropagation();
        const a = b.getAttribute('data-act');
        if (a === 'del') delTask(id); else if (a === 'done') toggleTask(id);
      }));
    });
    // klik wiersza powiązanego ze sprawą → otwórz sprawę
    sec.querySelectorAll('.zd-item[data-case]').forEach(el => {
      el.addEventListener('click', () => { const id = el.getAttribute('data-case'); if (id) openC(id); });
    });
  }

  function taskRow(z, isUser) {
    const d = dni(z.deadline);
    const done = !!z.zakonczone || z.status === 'wykonane';
    const sygn = isUser ? (z.caseId ? ((window.__caseNameById && window.__caseNameById(z.caseId)) || z.caseId) : 'ogólne') : (z.sygn || '');
    const caseId = isUser ? (z.caseId || '') : (z.case_id || '');
    const acts = isUser
      ? '<div class="zd-acts"><button class="zd-act" data-act="done" title="' + (done ? 'Przywróć' : 'Oznacz wykonane') + '">' + (done ? '↺' : '✓') + '</button><button class="zd-act del" data-act="del" title="Usuń"><svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="3 6 5 6 21 6"/><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2"/></svg></button></div>'
      : '';
    return '<div class="zd-item' + (done ? ' done' : '') + '"' + (isUser ? ' data-task="' + esc(z.id) + '"' : '') + (caseId ? ' data-case="' + esc(caseId) + '"' : '') + '>'
      + '<span class="zd-dot" style="background:' + prioDot(z.prio) + '"></span>'
      + '<div class="zd-main"><div class="zd-tt">' + esc(z.tytul || '—') + '</div><div class="zd-sub">' + esc(sygn) + '</div></div>'
      + '<div class="zd-rt"><span class="zd-chip ' + chipCls(d) + '">' + chipTxt(d) + '</span>' + acts + '</div>'
      + '</div>';
  }
  function readUserTasks() { try { return JSON.parse(localStorage.getItem('danaco_zarzadzenia') || '[]').filter(z => z && z.status !== 'archiwum'); } catch (e) { return []; } }
  function writeUserTasks(arr) { try { localStorage.setItem('danaco_zarzadzenia', JSON.stringify(arr)); } catch(e){ window.__danacoUsterka && window.__danacoUsterka(e, 'hub-zadania.redesign.js:175'); } }
  function collectCaseTasks() {
    const out = [];
    const akt = z => z && !z.zakonczone && z.status !== 'archiwum' && z.status !== 'zakonczone' && z.status !== 'wykonane';
    try {
      (window.__caseList ? window.__caseList() : []).forEach(c => {
        (c.todo || []).forEach(t => { if (akt(t)) out.push({ tytul: t.tytul || (t.tresc || '').slice(0, 90), case_id: c.id || c.folder, sygn: c.sygnatura, deadline: t.deadline || t.data || '', prio: normPrio(t.priorytet) }); });
        (c.zarzadzenia || []).forEach(z => { if (akt(z)) out.push({ tytul: z.tytul || (z.tresc || '').slice(0, 90), case_id: c.id || c.folder, sygn: c.sygnatura, deadline: z.deadline || z.data || '', prio: normPrio(z.priorytet) }); });
      });
    } catch (e) { console.warn('[zadania] caseTasks', e); }
    return out;
  }
  function normPrio(p) { const s = String(p || '').toLowerCase(); if (/wysok|crit|high/.test(s)) return 'wysoki'; if (/sredn|śred|med/.test(s)) return 'sredni'; return 'niski'; }
  function fillCaseSelect() {
    const sel = document.getElementById('zd-new-case'); if (!sel) return;
    let html = '<option value="">— ogólne (bez sprawy) —</option>';
    try { (window.__caseList ? window.__caseList() : []).forEach(c => { html += '<option value="' + esc(c.id || c.folder) + '">' + esc(c.sygnatura || c.folder) + '</option>'; }); } catch(e){ window.__danacoUsterka && window.__danacoUsterka(e, 'hub-zadania.redesign.js:191'); }
    sel.innerHTML = html;
  }
  function addTask() {
    const tEl = document.getElementById('zd-new-tytul'); if (!tEl || !tEl.value.trim()) { if (tEl) tEl.focus(); return; }
    const cEl = document.getElementById('zd-new-case'), dEl = document.getElementById('zd-new-date'), pEl = document.getElementById('zd-new-prio');
    let arr; try { arr = JSON.parse(localStorage.getItem('danaco_zarzadzenia') || '[]'); } catch (e) { arr = []; }
    arr.push({ id: 'Z' + Date.now(), tytul: tEl.value.trim(), caseId: cEl ? cEl.value : '', deadline: dEl ? dEl.value : '', prio: pEl ? pEl.value : 'sredni', status: 'pending', data: new Date().toISOString().slice(0, 10) });
    writeUserTasks(arr);
    if (window.toast) window.toast('Zadanie dodane', 'ok');
    try { if (window.__odswiezCounters) window.__odswiezCounters(); } catch(e){ window.__danacoUsterka && window.__danacoUsterka(e, 'hub-zadania.redesign.js:201'); }
    render();
  }
  function delTask(id) {
    if (!confirm('Usunąć to zadanie?')) return;
    let arr; try { arr = JSON.parse(localStorage.getItem('danaco_zarzadzenia') || '[]'); } catch (e) { arr = []; }
    writeUserTasks(arr.filter(z => z.id !== id));
    if (window.toast) window.toast('Zadanie usunięte', 'ok');
    render();
  }
  function toggleTask(id) {
    let arr; try { arr = JSON.parse(localStorage.getItem('danaco_zarzadzenia') || '[]'); } catch (e) { arr = []; }
    const z = arr.find(x => x.id === id); if (z) { z.zakonczone = !z.zakonczone; z.status = z.zakonczone ? 'wykonane' : 'pending'; }
    writeUserTasks(arr); render();
  }

  // ── wyzwalanie renderu: owijamy globalne goTab ──
  function hook() {
    const prev = window.goTab;
    window.goTab = function (t) {
      if (typeof prev === 'function') prev(t);
      if (t === 'zadania') { try { render(); } catch (e) { console.warn('[zadania] render', e); } }
    };
    window.renderZadania = render;
    // jeśli #zadania już aktywne przy starcie
    if (window.CURRENT_TAB === 'zadania') { try { render(); } catch(e){ window.__danacoUsterka && window.__danacoUsterka(e, 'hub-zadania.redesign.js:226'); } }
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', hook);
  else hook();
})();
