// Copyright (c) 2026 Danaco Official | Danaco Holding Group Sp. z o.o. All rights reserved.
// Use is subject to license terms: see the LICENSE file or https://www.danaco-group.pl
// https://github.com/DanacoOfficial | support@danaco-group.pl
/* ════════════════════════════════════════════════════════════════
   hub-casebody.redesign.js — zakładka „Pulpit sprawy" (widok sprawy)
   ----------------------------------------------------------------
   Odwzorowanie referencyjnego układu `sprawa-grid` z ŻYWYMI danymi:
     LEWA : Aktualny stan sprawy (mount renderStanSprawy) → Przebieg sprawy → Kluczowe ustalenia
     PRAWA: Najbliższe terminy → Szybkie akcje → Zarządzenia → Przypomnienia → Notatki
   Wypełnia kontenery dodane w #ps-layout (DanacoHub.redesign.html).
   Render wyzwalany przez owinięcie window.renderPulpitSprawy.
   ════════════════════════════════════════════════════════════════ */
(function () {
  'use strict';

  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, m => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[m])); }
  function dniOf(d) { if (!d) return null; if (!window.__locD) return null; const t = window.__locD(d); if (isNaN(t)) return null; const now = new Date(); now.setHours(0, 0, 0, 0); t.setHours(0, 0, 0, 0); return Math.round((t - now) / 86400000); }
  function chipTxt(d) { return d == null ? '—' : d < 0 ? (Math.abs(d) === 1 ? '1 dzień po' : Math.abs(d) + ' dni po') : d === 0 ? 'DZIŚ' : d === 1 ? 'jutro' : 'za ' + d + ' dni'; }
  function chipCls(d) { return d == null ? 'far' : d < 0 ? 'past' : d <= 3 ? 'crit' : d <= 7 ? 'soon' : 'far'; }
  function godzOf(t) { const g = t.godzina || t.godz || ''; return /^\d{1,2}:\d{2}/.test(String(g)) ? String(g).slice(0, 5) : ''; }

  const IC = {
    activity: '<svg viewBox="0 0 24 24"><polyline points="22 12 18 12 15 21 9 3 6 12 2 12"/></svg>',
    file: '<svg viewBox="0 0 24 24"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/></svg>',
    clock: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="9"/><polyline points="12 7 12 12 15 14"/></svg>',
    check: '<svg viewBox="0 0 24 24"><polyline points="20 6 9 17 4 12"/></svg>',
    alert: '<svg viewBox="0 0 24 24"><path d="M10.29 3.86 1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z"/><line x1="12" y1="9" x2="12" y2="13"/><line x1="12" y1="17" x2="12.01" y2="17"/></svg>',
    edit: '<svg viewBox="0 0 24 24"><path d="M12 20h9"/><path d="M16.5 3.5a2.12 2.12 0 0 1 3 3L7 19l-4 1 1-4 12.5-12.5z"/></svg>',
    send: '<svg viewBox="0 0 24 24"><line x1="22" y1="2" x2="11" y2="13"/><polygon points="22 2 15 22 11 13 2 9 22 2"/></svg>',
    scale: '<svg viewBox="0 0 24 24"><path d="M12 3v18"/><path d="M5 7h14"/><path d="M5 7l-3 6h6l-3-6z"/><path d="M19 7l-3 6h6l-3-6z"/><path d="M8 21h8"/></svg>',
    sparkles: '<svg viewBox="0 0 24 24"><path d="M12 3l1.9 5.1L19 10l-5.1 1.9L12 17l-1.9-5.1L5 10l5.1-1.9z"/><path d="M19 15l.8 2.2L22 18l-2.2.8L19 21l-.8-2.2L16 18l2.2-.8z"/></svg>',
  };

  /* ───────────────────────── CSS ───────────────────────── */
  function injectStyles() {
    if (document.getElementById('casebody-redesign-css')) return;
    const s = document.createElement('style'); s.id = 'casebody-redesign-css';
    s.textContent = `
      #pulpit-sprawy .sprawa-grid{display:grid;grid-template-columns:repeat(4,1fr);gap:18px;align-items:stretch}
      @media(max-width:1600px){#pulpit-sprawy .sprawa-grid{grid-template-columns:repeat(4,1fr)}}
      @media(max-width:1280px){#pulpit-sprawy .sprawa-grid{grid-template-columns:1fr 1fr}}
      @media(max-width:820px){#pulpit-sprawy .sprawa-grid{grid-template-columns:1fr;align-items:start}}
      #pulpit-sprawy .ps-col{display:flex;flex-direction:column;gap:18px;min-width:0}
      /* Równy dół: ostatnia karta każdej kolumny rozciąga się, aż wszystkie kolumny kończą się na tej samej linii. */
      #pulpit-sprawy .ps-col > .card:last-child{flex:1 1 auto;display:flex;flex-direction:column}
      #pulpit-sprawy .ps-col > .card:last-child > .card-body{flex:1 1 auto}
      #pulpit-sprawy .card{background:var(--card);border:1px solid var(--border-subtle);border-radius:var(--dn-r-lg);box-shadow:var(--sh-1);overflow:hidden}
      #pulpit-sprawy .card-head{display:flex;justify-content:space-between;align-items:center;gap:8px;padding:16px 22px;border-bottom:1px solid var(--border-subtle);flex-wrap:wrap}
      #pulpit-sprawy .card-title{font:600 var(--dn-fs-base)/1.3 var(--ff);color:var(--text);display:flex;align-items:center;gap:8px}
      #pulpit-sprawy .card-title .ct-ic svg{width:15px;height:15px}
      #pulpit-sprawy .card-title .ct-cnt{font:700 var(--dn-fs-xs)/1 var(--ff);color:var(--gold-dark);background:var(--gold-ghost);padding:3px 8px;border-radius:var(--dn-r-xl);font-variant-numeric:tabular-nums}
      #pulpit-sprawy .card-action{font:500 var(--dn-fs-sm)/1.2 var(--ff);color:var(--gold-dark);padding:6px 10px;border-radius:var(--dn-r-sm);border:1px solid transparent;background:none;cursor:pointer;transition: background-color .15s, border-color .15s, color .15s, box-shadow .15s, opacity .15s, transform .15s, filter .15s}
      #pulpit-sprawy .card-action:hover{background:var(--gold-ghost)}
      #pulpit-sprawy .card-body{padding:6px 0}
      /* Aktualny stan — restyle strefy montowanej przez renderStanSprawy */
      #pulpit-sprawy #ps-stan-col .stan-sprawy-zone{border-radius:var(--dn-r-lg) !important;border:1px solid var(--border-subtle) !important;box-shadow:var(--sh-1)}
      /* Przebieg sprawy (timeline) */
      #pulpit-sprawy .etap-step{display:flex;gap:14px;padding:14px 22px;border-bottom:1px solid var(--border-subtle);position:relative}
      #pulpit-sprawy .etap-step:last-child{border-bottom:none}
      #pulpit-sprawy .etap-step:not(:last-child)::before{content:'';position:absolute;left:34px;top:42px;bottom:-2px;width:1.5px;background:var(--border)}
      #pulpit-sprawy .etap-node{width:26px;height:26px;border-radius:50%;flex-shrink:0;display:flex;align-items:center;justify-content:center;border:2px solid var(--border);background:var(--card);z-index:var(--dn-warstwa-tresc)}
      #pulpit-sprawy .etap-step.done .etap-node{background:var(--green);border-color:var(--green)}
      #pulpit-sprawy .etap-step.act .etap-node{background:var(--gold);border-color:var(--gold);box-shadow:0 0 0 4px var(--gold-ghost)}
      #pulpit-sprawy .etap-node svg{width:13px;height:13px;stroke:#fff;fill:none;stroke-width:2.6;stroke-linecap:round;stroke-linejoin:round}
      #pulpit-sprawy .etap-step.future .etap-node{opacity:.5}
      #pulpit-sprawy .etap-info{flex:1;min-width:0}
      #pulpit-sprawy .etap-nm{font:600 var(--dn-fs-base) var(--ff);color:var(--text)}
      #pulpit-sprawy .etap-step.future .etap-nm{color:var(--text-4);font-weight:500}
      #pulpit-sprawy .etap-dt{font:400 var(--dn-fs-sm) var(--ff);color:var(--text-4);margin-top:2px}
      /* Kluczowe ustalenia */
      #pulpit-sprawy .fact-row{display:flex;gap:12px;padding:12px 22px;border-bottom:1px solid var(--border-subtle);font:400 var(--dn-fs-base)/1.5 var(--ff);color:var(--text-2)}
      #pulpit-sprawy .fact-row:last-child{border-bottom:none}
      #pulpit-sprawy .fact-row .fk{color:var(--text-4);min-width:130px;flex-shrink:0}
      #pulpit-sprawy .fact-row .fv{color:var(--text);font-weight:500}
      /* Najbliższe terminy — wiersze */
      #pulpit-sprawy .pul-row{display:flex;align-items:center;gap:14px;padding:13px 22px;border-bottom:1px solid var(--border-subtle)}
      #pulpit-sprawy .pul-row:last-child{border-bottom:none}
      #pulpit-sprawy .pul-tic{width:34px;height:34px;border-radius:var(--dn-r-sm);display:flex;align-items:center;justify-content:center;flex-shrink:0;background:rgba(160,64,64,.08);border:1px solid rgba(160,64,64,.22)}
      #pulpit-sprawy .pul-tic svg{width:17px;height:17px;fill:none;stroke:var(--red);stroke-width:1.65;stroke-linecap:round;stroke-linejoin:round}
      #pulpit-sprawy .pul-row-body{flex:1;min-width:0}
      #pulpit-sprawy .pul-row-title{font:500 var(--dn-fs-base)/1.4 var(--ff);color:var(--text);overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
      #pulpit-sprawy .pul-row-sub{font:400 var(--dn-fs-sm)/1.4 var(--ff);color:var(--text-3);margin-top:3px}
      #pulpit-sprawy .pul-row-sub .mono{font-family:var(--ff-m);font-weight:600;color:var(--text-2)}
      #pulpit-sprawy .pul-row-end{flex-shrink:0}
      #pulpit-sprawy .pul-chip{font:600 var(--dn-fs-xs)/1 var(--ff);padding:5px 9px;border-radius:var(--dn-r-xs);white-space:nowrap;font-variant-numeric:tabular-nums}
      #pulpit-sprawy .pul-chip.crit{background:rgba(160,64,64,.12);color:var(--red)}
      #pulpit-sprawy .pul-chip.past{background:rgba(160,64,64,.16);color:var(--red);border:1px dashed rgba(160,64,64,.4)}
      #pulpit-sprawy .pul-chip.soon{background:rgba(138,104,32,.12);color:var(--amber)}
      #pulpit-sprawy .pul-chip.far{background:var(--surface);color:var(--text-3)}
      #pulpit-sprawy .pul-godz{font:600 var(--dn-fs-xs)/1 var(--ff);color:var(--gold-dark);background:var(--gold-ghost);padding:3px 7px;border-radius:var(--dn-r-xs);margin-left:6px}
      /* Szybkie akcje */
      #pulpit-sprawy .qa-btn{display:flex;align-items:center;gap:9px;text-align:left;font:500 var(--dn-fs-base) var(--ff);color:var(--text-2);background:var(--surface);border:1px solid var(--border);padding:11px 14px;border-radius:var(--dn-r-sm);transition: background-color .15s, border-color .15s, color .15s, box-shadow .15s, opacity .15s, transform .15s, filter .15s;cursor:pointer;width:100%}
      #pulpit-sprawy .qa-btn .qa-arr{margin-left:auto;color:var(--text-4)}
      #pulpit-sprawy .qa-btn svg{width:15px;height:15px;fill:none;stroke:currentColor;stroke-width:1.7;stroke-linecap:round;stroke-linejoin:round;flex-shrink:0}
      #pulpit-sprawy .qa-btn-ai svg{stroke:var(--gold-dark);fill:var(--gold-ghost)}
      #pulpit-sprawy .qa-btn:hover{border-color:var(--gold);color:var(--text);background:var(--card)}
      /* Zarządzenia / Notatki — pozycje */
      #pulpit-sprawy .csn-item{padding:13px 18px;border-bottom:1px solid var(--border-subtle)}
      #pulpit-sprawy .csn-item:last-child{border-bottom:none}
      #pulpit-sprawy .csn-tresc{font:400 var(--dn-fs-base)/1.55 var(--ff);color:var(--text-2);white-space:pre-wrap;word-wrap:break-word}
      #pulpit-sprawy .csn-meta{font:400 var(--dn-fs-xs) var(--ff);color:var(--text-4);margin-top:5px}
      #pulpit-sprawy .csn-meta .mono{font-family:var(--ff-m);font-weight:600;color:var(--text-3)}
      #pulpit-sprawy .csn-add{margin:14px 16px;display:flex;align-items:center;justify-content:center;gap:8px;padding:11px;border:1px dashed var(--border);border-radius:var(--dn-r-md);background:var(--surface);font:600 var(--dn-fs-sm) var(--ff);color:var(--text-3);transition: background-color .14s, border-color .14s, color .14s, box-shadow .14s, opacity .14s, transform .14s, filter .14s;cursor:pointer;width:calc(100% - 32px)}
      #pulpit-sprawy .csn-add svg{width:14px;height:14px;stroke:currentColor;fill:none;stroke-width:1.8}
      #pulpit-sprawy .csn-add:hover{border-color:var(--gold);color:var(--gold-dark);background:var(--gold-ghost)}
      /* Przypomnienia */
      #pulpit-sprawy .rem-item{display:flex;align-items:center;gap:12px;padding:13px 18px;border-bottom:1px solid var(--border-subtle)}
      #pulpit-sprawy .rem-item:last-child{border-bottom:none}
      #pulpit-sprawy .rem-ic{width:30px;height:30px;border-radius:var(--dn-r-sm);background:rgba(138,104,32,0.10);display:flex;align-items:center;justify-content:center;flex-shrink:0}
      #pulpit-sprawy .rem-ic svg{width:15px;height:15px;stroke:var(--amber);fill:none;stroke-width:1.8}
      #pulpit-sprawy .rem-b{flex:1;min-width:0}
      #pulpit-sprawy .rem-t{font:500 var(--dn-fs-sm) var(--ff);color:var(--text)}
      #pulpit-sprawy .rem-w{font:400 var(--dn-fs-xs) var(--ff);color:var(--text-4);margin-top:2px}
      #pulpit-sprawy .mini-empty{padding:22px 18px;text-align:center;font:400 var(--dn-fs-sm) var(--ff);color:var(--text-4)}
      /* Mapa dowodowa */
      #pulpit-sprawy .dow-row{display:flex;gap:12px;padding:12px 22px;border-bottom:1px solid var(--border-subtle);font:400 var(--dn-fs-base)/1.5 var(--ff)}
      #pulpit-sprawy .dow-row:last-child{border-bottom:none}
      #pulpit-sprawy .dow-ic{width:28px;height:28px;border-radius:var(--dn-r-sm);background:rgba(45,106,79,.1);display:flex;align-items:center;justify-content:center;flex-shrink:0}
      #pulpit-sprawy .dow-ic svg{width:14px;height:14px;stroke:var(--green,#2d6a4f);fill:none;stroke-width:1.8}
      #pulpit-sprawy .dow-body{flex:1;min-width:0}
      #pulpit-sprawy .dow-tytul{font:600 var(--dn-fs-base)/1.3 var(--ff);color:var(--text);overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
      #pulpit-sprawy .dow-wykazuje{font:400 var(--dn-fs-sm)/1.4 var(--ff);color:var(--text-3);margin-top:2px}
      #pulpit-sprawy .dow-znaczenie{font:500 var(--dn-fs-xs) var(--ff);margin-top:3px}
      #pulpit-sprawy .dow-badge{font:600 var(--dn-fs-xs) var(--ff);padding:2px 7px;border-radius:var(--dn-r-xs);text-transform:uppercase;letter-spacing:.04em}
      #pulpit-sprawy .dow-badge.kl{background:rgba(45,106,79,.12);color:var(--green,#2d6a4f)}
      #pulpit-sprawy .dow-badge.uz{background:rgba(160,64,64,.1);color:var(--red,#a04040)}
      #pulpit-sprawy .dow-badge.ok{background:rgba(74,122,96,.1);color:var(--green,#2d6a4f)}
      #pulpit-sprawy .dow-badge.br{background:rgba(138,104,32,.12);color:var(--amber,#8a6820)}
      /* Strategia i argumentacja */
      #pulpit-sprawy .str-row{padding:13px 22px;border-bottom:1px solid var(--border-subtle)}
      #pulpit-sprawy .str-row:last-child{border-bottom:none}
      #pulpit-sprawy .str-label{font:700 var(--dn-fs-xs)/1 var(--ff);text-transform:uppercase;letter-spacing:.08em;color:var(--text-4);margin-bottom:6px}
      #pulpit-sprawy .str-val{font:400 var(--dn-fs-base)/1.55 var(--ff);color:var(--text-2);white-space:pre-wrap;word-wrap:break-word}
      #pulpit-sprawy .str-pill{display:inline-block;font:600 var(--dn-fs-xs) var(--ff);padding:2px 8px;border-radius:var(--dn-r-xs);margin:0 2px 0 0;vertical-align:middle}
      #pulpit-sprawy .str-pill-my{background:rgba(45,106,79,.12);color:var(--green,#2d6a4f)}
      #pulpit-sprawy .str-pill-prz{background:rgba(160,64,64,.1);color:var(--red,#a04040)}
      #pulpit-sprawy .str-pill-sad{background:rgba(74,112,144,.12);color:var(--steel,#4a7090)}
      /* Terminy rozpraw */
      #pulpit-sprawy .roz-row{display:flex;align-items:center;gap:12px;padding:12px 22px;border-bottom:1px solid var(--border-subtle)}
      #pulpit-sprawy .roz-row:last-child{border-bottom:none}
      #pulpit-sprawy .roz-ic{width:32px;height:32px;border-radius:var(--dn-r-sm);display:flex;align-items:center;justify-content:center;flex-shrink:0}
      #pulpit-sprawy .roz-ic.past svg{stroke:var(--green,#2d6a4f)}
      #pulpit-sprawy .roz-ic.past{background:rgba(45,106,79,.1)}
      #pulpit-sprawy .roz-ic.cancel{background:rgba(160,64,64,.08)}
      #pulpit-sprawy .roz-ic.cancel svg{stroke:var(--red,#a04040)}
      #pulpit-sprawy .roz-ic.move{background:rgba(138,104,32,.1)}
      #pulpit-sprawy .roz-ic.move svg{stroke:var(--amber,#8a6820)}
      #pulpit-sprawy .roz-ic.future{background:rgba(74,112,144,.1)}
      #pulpit-sprawy .roz-ic.future svg{stroke:var(--steel,#4a7090)}
      #pulpit-sprawy .roz-ic svg{width:15px;height:15px;fill:none;stroke-width:1.8;stroke-linecap:round;stroke-linejoin:round}
      #pulpit-sprawy .roz-body{flex:1;min-width:0}
      #pulpit-sprawy .roz-opis{font:500 var(--dn-fs-base)/1.3 var(--ff);color:var(--text)}
      #pulpit-sprawy .roz-meta{font:400 var(--dn-fs-sm) var(--ff);color:var(--text-4);margin-top:2px}
      #pulpit-sprawy .roz-chip{font:700 var(--dn-fs-xs)/1 var(--ff);padding:3px 8px;border-radius:var(--dn-r-xs);white-space:nowrap;text-transform:uppercase;letter-spacing:.05em}
      #pulpit-sprawy .roz-chip.odbyla{background:rgba(45,106,79,.12);color:var(--green,#2d6a4f)}
      #pulpit-sprawy .roz-chip.odwolana{background:rgba(160,64,64,.1);color:var(--red,#a04040)}
      #pulpit-sprawy .roz-chip.przelozona{background:rgba(138,104,32,.12);color:var(--amber,#8a6820)}
      #pulpit-sprawy .roz-chip.planowana{background:rgba(74,112,144,.1);color:var(--steel,#4a7090)}
      /* Ryzyko i Prognoza */
      #pulpit-sprawy .ryz-row{padding:13px 22px;border-bottom:1px solid var(--border-subtle)}
      #pulpit-sprawy .ryz-row:last-child{border-bottom:none}
      #pulpit-sprawy .ryz-label{font:700 var(--dn-fs-xs)/1 var(--ff);text-transform:uppercase;letter-spacing:.08em;color:var(--text-4);margin-bottom:5px}
      #pulpit-sprawy .ryz-val{font:400 var(--dn-fs-base)/1.5 var(--ff);color:var(--text-2)}
      #pulpit-sprawy .ryz-badge{font:600 var(--dn-fs-xs)/1 var(--ff);padding:3px 10px;border-radius:var(--dn-r-xs);white-space:nowrap}
      #pulpit-sprawy .ryz-badge.wy{background:rgba(160,64,64,.12);color:var(--red,#a04040)}
      #pulpit-sprawy .ryz-badge.sr{background:rgba(138,104,32,.12);color:var(--amber,#8a6820)}
      #pulpit-sprawy .ryz-badge.ni{background:rgba(45,106,79,.12);color:var(--green,#2d6a4f)}
      #pulpit-sprawy .ryz-meter{height:5px;border-radius:var(--dn-r-xs);background:var(--border);margin-top:7px;overflow:hidden}
      #pulpit-sprawy .ryz-meter-bar{height:100%;border-radius:var(--dn-r-xs);transition:width .4s}
      /* Sprawy powiązane */
      #pulpit-sprawy .pow-row{display:flex;align-items:center;gap:12px;padding:11px 22px;border-bottom:1px solid var(--border-subtle);cursor:pointer}
      #pulpit-sprawy .pow-row:last-child{border-bottom:none}
      #pulpit-sprawy .pow-row:hover{background:var(--surface)}
      #pulpit-sprawy .pow-sygn{font:700 var(--dn-fs-sm)/1 var(--ff);color:var(--gold-dark)}
      #pulpit-sprawy .pow-meta{font:400 var(--dn-fs-sm)/1.4 var(--ff);color:var(--text-3);margin-top:2px}
      #pulpit-sprawy .pow-rel{font:500 var(--dn-fs-xs) var(--ff);padding:2px 7px;border-radius:var(--dn-r-xs);background:var(--surface);border:1px solid var(--border-subtle);color:var(--text-4);white-space:nowrap;flex-shrink:0}
    `;
    document.head.appendChild(s);
  }

  /* ───────────────────────── dane ───────────────────────── */
  function vaultOf(c) { try { return (window.__VAULT_BY_FOLDER || {})[c.folder] || c._vault_raw || {}; } catch (e) { return c._vault_raw || {}; } }
  function ewOf(c) { try { return c.ewidencja || (c._vault_raw && c._vault_raw.ewidencja) || {}; } catch (e) { return {}; } }

  function caseTerminy(c) {
    let out = [];
    try {
      if (typeof window.__zbierzWszystkieTerminy === 'function') {
        out = window.__zbierzWszystkieTerminy()
          .filter(t => (t.caseId && (t.caseId === c.id || t.caseId === c.folder)) || (t._vaultCase && t._vaultCase === c.folder))
          .map(t => ({ opis: t.nazwa || t.opis || 'Termin', date: t.date || t.data, godz: godzOf(t), dni: dniOf(t.date || t.data), typ: t.type || t.typ || 'termin' }));
      }
    } catch (e) { console.warn('[casebody] terminy', e); }
    return out.filter(t => t.dni != null).sort((a, b) => a.dni - b.dni);
  }

  function aktywne(z) { return z && !z.zakonczone && z.status !== 'archiwum' && z.status !== 'zakonczone' && z.status !== 'wykonane'; }

  function etapStep(st, nm, dt) {
    const node = st === 'done' ? '<div class="etap-node">' + IC.check + '</div>' : '<div class="etap-node"></div>';
    return '<div class="etap-step ' + st + '">' + node + '<div class="etap-info"><div class="etap-nm">' + esc(nm) + '</div><div class="etap-dt">' + esc(dt) + '</div></div></div>';
  }

  function fmtDate(d) { return d ? window.__danacoData.sformatuj(d) : ''; }

  function _rozprawaStatus(t) {
    const s = String(t.status || t.stan || '').toLowerCase();
    if (/odbyl|zakonczon|przeprowadzon/i.test(s)) return 'odbyla';
    if (/odwolan|uchylo|cofni/i.test(s)) return 'odwolana';
    if (/przelo[zż]/i.test(s)) return 'przelozona';
    return null;
  }
  function _statusIcon(st) {
    const P = {
      odbyla:    '<polyline points="20 6 9 17 4 12"/>',
      odwolana:  '<line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/>',
      przelozona:'<polyline points="9 18 3 12 9 6"/><polyline points="21 18 15 12 21 6"/>',
      planowana: '<circle cx="12" cy="12" r="9"/><polyline points="12 7 12 12 15 14"/>',
    };
    return '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">' + (P[st] || P.planowana) + '</svg>';
  }
  function _dowBadgeCls(z) {
    const s = String(z || '').toLowerCase();
    return /kluczow|krytyczn/.test(s) ? 'kl' : /uzupelni|brakuj|brak/.test(s) ? 'uz' : /watpliw|s[lł]ab/.test(s) ? 'br' : 'ok';
  }

  /* ── Ocena ryzyka pochodna z vc.ryzyka[] (Agent-0/4) — zwraca STRING, nie obiekt.
        Wybiera najwyższy poziom (WYSOKIE>ŚREDNIE>NISKIE) + krótki opis pierwszego
        ryzyka tego poziomu. Etykieta zgodna z riskStyle (/WYSOK|SREDNI|NISKI/). ── */
  function ryzykoZRyzyk(ryzyka) {
    if (!Array.isArray(ryzyka) || !ryzyka.length) return '';
    const rank = (p) => { const s = String(p || '').toLowerCase(); return /wysok/.test(s) ? 3 : (/średni|sredni/.test(s) ? 2 : (/nisk/.test(s) ? 1 : 0)); };
    let best = null, bestR = -1;
    ryzyka.forEach(r => { const rr = rank(r && r.poziom); if (rr > bestR) { bestR = rr; best = r; } });
    if (!best) return '';
    const etykieta = bestR === 3 ? 'WYSOKIE' : bestR === 2 ? 'ŚREDNIE' : bestR === 1 ? 'NISKIE' : String(best.poziom || '').toUpperCase();
    const opis = String((best.opis || best.tytul || '') + '').trim();
    return etykieta + (opis ? ' — ' + opis : '') + ' (z analizy)';
  }

  /* ── Status dowodów pochodny z vc.karta_kompletnosc (Agent-1) + vc.braki_akt[] —
        zwraca STRING „Kompletność XX% — braki: …", nie obiekt. ── */
  function statusDowZKarty(vc) {
    const kk = (vc && vc.karta_kompletnosc) || {};
    const braki = (vc && Array.isArray(vc.braki_akt)) ? vc.braki_akt : (Array.isArray(kk.braki) ? kk.braki : []);
    const wym = Array.isArray(kk.wymagane) ? kk.wymagane : [];
    const pos = Array.isArray(kk.posiadane) ? kk.posiadane : [];
    const hasPct = (typeof kk.procent === 'number');
    // Substancja, a NIE samo istnienie liczby. Domyślny scaffold karty
    // (index_sprawy: {procent:0, status:'pending', wymagane:[], posiadane:[], braki:[]})
    // ma procent===0 jako wartość INICJALNĄ, nie ustalenie z analizy akt — emitowanie
    // „Kompletność 0% (z analizy)" z pustego scaffoldu jest atrapą podaną jako fakt.
    // Liczbie procenta ufamy tylko, gdy stoi za nią substancja (pozycje wymagane/
    // posiadane/braki) ALBO status karty wyszedł poza 'pending'/'' (analiza realnie
    // wypełniła kartę). Inaczej — brak wiersza (UI pokaże „—"), nie zmyślone 0%.
    const status = String((kk && kk.status) || '').trim().toLowerCase();
    const statusUstalony = !!status && status !== 'pending';
    const maSubstancje = wym.length > 0 || pos.length > 0 || braki.length > 0 || statusUstalony;
    if (!maSubstancje) return '';
    const pct = hasPct ? kk.procent : (wym.length ? Math.round(100 * pos.length / wym.length) : 0);
    const brakiTxt = braki.slice(0, 3)
      .map(b => (typeof b === 'string' ? b : (b && (b.label || b.opis || b.nazwa)) || ''))
      .filter(Boolean).join(', ');
    return 'Kompletność ' + pct + '%' + (brakiTxt ? ' — braki: ' + brakiTxt : '') + ' (z analizy)';
  }

  /* ─────── copy-prompt modal ─────── */
  function showPromptModal(title, prompt, onPaste) {
    const old = document.getElementById('cb-prompt-modal'); if (old) old.remove();
    const m = document.createElement('div');
    m.id = 'cb-prompt-modal';
    m.style.cssText = 'position:fixed;inset:0;background:rgba(0,0,0,.55);z-index:calc(var(--dn-warstwa-powiadomienie) + 6);display:flex;align-items:center;justify-content:center;padding:20px';
    const hasPaste = typeof onPaste === 'function';
    m.innerHTML = `<div style="background:var(--card);border-radius:var(--dn-r-lg);box-shadow:0 24px 64px rgba(0,0,0,.35);max-width:720px;width:100%;max-height:90vh;display:flex;flex-direction:column;overflow:hidden">
      <div style="padding:20px 24px 0">
        <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:14px;gap:12px">
          <div style="font:700 var(--dn-fs-md)/1.3 var(--ff);color:var(--text)">${esc(title)} — Claude Desktop</div>
          <button id="cb-prompt-x" title="Zamknij (Esc)" style="width:34px;height:34px;flex-shrink:0;border:1px solid var(--border);background:var(--surface);border-radius:var(--dn-r-sm);cursor:pointer;font-size:var(--dn-fs-md);color:var(--text-2);line-height:1">✕</button>
        </div>
        <div style="display:flex;gap:0;border-bottom:1px solid var(--border)">
          <button id="cb-t1" style="padding:9px 18px;font:600 var(--dn-fs-base) system-ui;border:none;border-bottom:3px solid var(--gold,#aa8748);color:var(--gold-dark,#8a6a33);background:transparent;cursor:pointer">1 · Kopiuj prompt</button>
          ${hasPaste ? '<button id="cb-t2" style="padding:9px 18px;font:600 var(--dn-fs-base) system-ui;border:none;border-bottom:3px solid transparent;color:var(--text-3);background:transparent;cursor:pointer">2 · Wklej wynik</button>' : ''}
        </div>
      </div>
      <div style="overflow-y:auto;flex:1;padding:18px 24px">
        <div id="cb-p1">
          <div style="font:400 var(--dn-fs-sm)/1.5 system-ui;color:var(--text-3);margin-bottom:8px">Skopiuj prompt do Claude Desktop (z podłączonym MCP danaco-core):</div>
          <textarea id="cb-prompt-txt" readonly style="width:100%;height:260px;padding:12px;border:1px solid var(--border);border-radius:var(--dn-r-sm);font:400 var(--dn-fs-sm)/1.6 'JetBrains Mono',monospace;resize:vertical;background:var(--surface);color:var(--text);box-sizing:border-box">${esc(prompt)}</textarea>
          <div style="display:flex;justify-content:flex-end;margin-top:10px">
            <button id="cb-cp-btn" style="background:linear-gradient(135deg,#1a4d2e,#0c1f14);color:#fff;border:none;border-radius:var(--dn-r-sm);padding:10px 22px;cursor:pointer;font:600 var(--dn-fs-base) system-ui">Kopiuj prompt</button>
          </div>
        </div>
        ${hasPaste ? `<div id="cb-p2" style="display:none">
          <div style="font:400 var(--dn-fs-sm)/1.5 system-ui;color:var(--text-3);margin-bottom:8px">Wklej odpowiedź z Claude Desktop (zostanie zapisana do akt):</div>
          <textarea id="cb-paste-txt" placeholder="Wklej tutaj odpowiedź Claude Desktop..." style="width:100%;height:260px;padding:12px;border:1px solid var(--border);border-radius:var(--dn-r-sm);font:400 var(--dn-fs-sm)/1.6 system-ui;resize:vertical;background:var(--surface);color:var(--text);box-sizing:border-box"></textarea>
          <div style="display:flex;justify-content:flex-end;gap:10px;margin-top:10px">
            <button id="cb-anuluj" style="background:none;border:1px solid var(--border);border-radius:var(--dn-r-sm);padding:10px 18px;cursor:pointer;font:600 var(--dn-fs-base) system-ui;color:var(--text-2)">Anuluj</button>
            <button id="cb-zapisz" style="background:var(--gold,#aa8748);color:#fff;border:none;border-radius:var(--dn-r-sm);padding:10px 22px;cursor:pointer;font:600 var(--dn-fs-base) system-ui">Zapisz i zamknij</button>
          </div>
        </div>` : ''}
      </div>
    </div>`;
    document.body.appendChild(m);
    function _closeModal(){ m.remove(); document.removeEventListener('keydown', _onKey); }
    function _onKey(ev){ if(ev.key === 'Escape') _closeModal(); }
    m.addEventListener('click', e => { if (e.target === m) _closeModal(); });
    document.addEventListener('keydown', _onKey);
    const _x = document.getElementById('cb-prompt-x'); if(_x) _x.onclick = _closeModal;
    document.getElementById('cb-cp-btn').onclick = () => {
      const ta = document.getElementById('cb-prompt-txt'); ta.select();
      try { navigator.clipboard.writeText(ta.value); } catch(e) { document.execCommand('copy'); }
      const b = document.getElementById('cb-cp-btn'); if(b){ b.textContent='✓ Skopiowano!'; setTimeout(()=>{ b.textContent='Kopiuj prompt'; },2000); }
    };
    if (hasPaste) {
      const t1 = document.getElementById('cb-t1'), t2 = document.getElementById('cb-t2');
      const p1 = document.getElementById('cb-p1'), p2 = document.getElementById('cb-p2');
      t1.onclick = () => { t1.style.borderBottomColor='var(--gold,#aa8748)'; t1.style.color='var(--gold-dark,#8a6a33)'; t2.style.borderBottomColor='transparent'; t2.style.color='var(--text-3)'; p1.style.display=''; p2.style.display='none'; };
      t2.onclick = () => { t2.style.borderBottomColor='var(--gold,#aa8748)'; t2.style.color='var(--gold-dark,#8a6a33)'; t1.style.borderBottomColor='transparent'; t1.style.color='var(--text-3)'; p2.style.display=''; p1.style.display='none'; };
      document.getElementById('cb-anuluj').onclick = () => m.remove();
      document.getElementById('cb-zapisz').onclick = async () => {
        const txt = (document.getElementById('cb-paste-txt')||{}).value||'';
        if(!txt.trim()){ alert('Wklej wynik Claude przed zapisem.'); return; }
        try { await onPaste(txt); m.remove(); } catch(e) { alert('Błąd zapisu: ' + (e.message||e)); }
      };
    }
  }

  function injectClaudeBtn(bodyId, btnId, label, onClick) {
    const body = document.getElementById(bodyId);
    if(!body || document.getElementById(btnId)) return;
    const card = body.closest('.card'); if(!card) return;
    const head = card.querySelector('.card-head'); if(!head) return;
    const btn = document.createElement('button');
    btn.id = btnId; btn.className = 'card-action';
    btn.style.cssText = 'display:inline-flex;align-items:center;gap:5px;white-space:nowrap';
    btn.innerHTML = '<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3l1.9 5.1L19 10l-5.1 1.9L12 17l-1.9-5.1L5 10l5.1-1.9z"/><path d="M19 15l.8 2.2L22 18l-2.2.8L19 21l-.8-2.2L16 18l2.2-.8z"/></svg>' + label;
    btn.onclick = onClick;
    head.appendChild(btn);
  }

  function buildUstPrompt(c, vc, ew) {
    const sygn = c.sygnatura || c.folder || '';
    const rodzaj = c.rodzaj || '';
    const etap = c.etap || '';
    const klient = c.klient || '';
    const przeciwnik = c.przeciwnik || '';
    const rezim = c.rezim || (ew.rezim && ew.rezim[0] && ew.rezim[0].wartosc) || '';
    const wps = c.wps && c.wps !== '—' ? c.wps : '';
    return `Jesteś asystentem prawnym w systemie Danaco HUB.
Sprawa: ${sygn}${rodzaj?' | '+rodzaj:''}${etap?' | Etap: '+etap:''}
Strony: ${klient}${przeciwnik?' vs '+przeciwnik:''}${rezim?' | Reżim: '+rezim:''}${wps?' | WPS: '+wps:''}

Zadanie: Wypełnij sekcję „Kluczowe ustalenia" dla tej sprawy.
ODCZYT AKT: hub_akta_lista(case_folder="${c.folder||sygn}") → dla każdego pliku z listy: tools_pdf_tekst(sciezka="[pełna ścieżka z listy]") — czytaj CAŁĄ treść.

Zwróć odpowiedź WYŁĄCZNIE w tym formacie (etykiety niezmienione):

## PRZEDMIOT_SPORU
[1–3 zdania: o co toczy się spór, żądanie, kwota/interes prawny]

## PODSTAWA_PRAWNA
[kluczowe przepisy: art. X § Y ustawy Z (Dz.U. …), orzecznictwo SN/SA/NSA]

## ROLA_KLIENTA
[rola procesowa + imię/firma + cel prawny: np. „Powód (Jan Kowalski) — żąda zasądzenia 50 000 zł"]

## STATUS_DOWODOW
[co jest w aktach, co wymaga uzupełnienia, kluczowe luki dowodowe]

## OCENA_RYZYKA
NISKIE / ŚREDNIE / WYSOKIE — [uzasadnienie, główne ryzyka procesowe]`;
  }

  async function handleUstPaste(txt) {
    const c = window.CURRENT_CASE; if(!c) return;
    const sections = {};
    const parts = txt.split(/\n##\s+/);
    parts.forEach(block => {
      const nl = block.indexOf('\n');
      if(nl < 0) return;
      const key = block.slice(0, nl).trim().replace(/\s+/g,'_').toUpperCase();
      const val = block.slice(nl+1).trim();
      if(key && val) sections[key] = val;
    });
    const sd = {};
    if(sections['PRZEDMIOT_SPORU']) sd.przedmiot = sections['PRZEDMIOT_SPORU'];
    if(sections['PODSTAWA_PRAWNA']) sd.podstawa_prawna = sections['PODSTAWA_PRAWNA'];
    if(sections['ROLA_KLIENTA']) sd.rola_klienta = sections['ROLA_KLIENTA'];
    if(sections['STATUS_DOWODOW']) sd.status_dowodow = sections['STATUS_DOWODOW'];
    if(sections['OCENA_RYZYKA']) sd.ocena_ryzyka = sections['OCENA_RYZYKA'];
    if(!Object.keys(sd).length) throw new Error('Nie znaleziono sekcji ## KLUCZ w odpowiedzi Claude. Sprawdź format.');
    if(window.apiMerge) await window.apiMerge(c.id, {sprawa_dane: sd});
    if(window.reloadVault) await window.reloadVault();
    renderCaseBody();
    if(window.toast) window.toast('Kluczowe ustalenia zapisane', 'ok');
  }

  function buildPrzebiègPrompt(c) {
    const sygn = c.sygnatura || c.folder || '';
    const rodzaj = c.rodzaj || '';
    const etap = c.etap || '';
    return `Jesteś asystentem prawnym w systemie Danaco HUB.
Sprawa: ${sygn}${rodzaj?' | '+rodzaj:''}${etap?' | Etap: '+etap:''}

Zadanie: Odtwórz chronologiczny przebieg postępowania — tylko etapy POTWIERDZONE w aktach oraz planowane.
ODCZYT AKT: hub_akta_lista(case_folder="${c.folder||sygn}") → dla każdego pliku z listy: tools_pdf_tekst(sciezka="[pełna ścieżka z listy]").

Zwróć listę etapów (max. 8) WYŁĄCZNIE w tym formacie:

## ETAP | YYYY-MM-DD lub BRAK | Nazwa etapu | DONE
Opis: [co się wydarzyło, pinpoint D-XX]

## ETAP | YYYY-MM-DD lub BRAK | Nazwa etapu | ACT
Opis: [aktualny etap — dokładnie jeden oznaczony ACT]

## ETAP | BRAK | Nazwa etapu | FUTURE
Opis: [planowany krok]

Statusy: DONE = zrealizowany | ACT = aktualny (tylko jeden) | FUTURE = przyszły
Przykład: ## ETAP | 2024-03-15 | Wniesienie pozwu | DONE`;
  }

  async function handlePrzebiègPaste(txt) {
    const c = window.CURRENT_CASE; if(!c) return;
    const steps = [];
    txt.split('\n').forEach(line => {
      const m = line.match(/^##\s*ETAP\s*\|\s*([\d-]+|BRAK)\s*\|\s*(.+?)\s*\|\s*(DONE|ACT|FUTURE)\s*$/i);
      if(m) steps.push({data: m[1].toUpperCase()==='BRAK'?'':m[1].trim(), nazwa: m[2].trim(), status: m[3].toUpperCase()});
    });
    if(!steps.length) throw new Error('Nie znaleziono etapów ## ETAP | … Sprawdź format odpowiedzi Claude.');
    await window.apiMerge(c.id, {sprawa_dane: {przebieg: steps}});
    await window.reloadVault();
    renderCaseBody();
    if(window.toast) window.toast('Przebieg sprawy zapisany', 'ok');
  }

  /* ── Wspólny nagłówek promptu dla danej sprawy ── */
  function _promptHead(c) {
    const sygn = c.sygnatura || c.folder || '';
    const rodzaj = c.rodzaj || '';
    const etap = c.etap || '';
    const folder = c.folder || sygn;
    return `Jesteś asystentem prawnym w systemie Danaco HUB.\nSprawa: ${sygn}${rodzaj?' | '+rodzaj:''}${etap?' | Etap: '+etap:''}\nFolder: ${folder}\n\nODCZYT AKT: hub_akta_lista(case_folder="${folder}") → dla każdego pliku z listy: tools_pdf_tekst(sciezka="[pełna ścieżka z listy]") — czytaj CAŁĄ treść dokumentu.`;
  }
  function _today() { try { return new Date().toISOString().slice(0,10); } catch(e){ return ''; } }

  /* ── UNIFIED: jeden prompt dla wszystkich sekcji sprawy jednocześnie ── */
  function buildUnifiedPrompt(c, vc, ew) {
    const sygn = c.sygnatura || c.folder || '';
    const rodzaj = c.rodzaj || '';
    const etap = c.etap || '';
    const klient = c.klient || '';
    const przeciwnik = c.przeciwnik || '';
    const rezim = c.rezim || (ew.rezim && ew.rezim[0] && ew.rezim[0].wartosc) || '';
    const wps = c.wps && c.wps !== '—' ? c.wps : '';
    const folder = c.folder || sygn;
    return `Jesteś asystentem prawnym w kancelarii. Masz dostęp do MCP danaco-core.

SPRAWA: ${sygn}${rodzaj?' | '+rodzaj:''}${etap?' | Etap: '+etap:''}
Strony: ${klient}${przeciwnik?' vs '+przeciwnik:''}${rezim?' | Reżim: '+rezim:''}${wps?' | WPS: '+wps:''}
Folder MCP: ${folder}

━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
KROK 1 — ODCZYT AKT (obowiązkowy)
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
1. hub_akta_lista(case_folder="${folder}") — pobierz listę dokumentów
2. Dla każdego pliku PDF z listy: tools_pdf_tekst(sciezka="[pełna ścieżka z listy]")
   ► Przeczytaj KAŻDY dokument — nie pomijaj żadnego.

━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
KROK 2 — ZAPIS BEZPOŚREDNI przez MCP (wykonaj teraz)
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
Po odczytaniu akt wywołaj hub_metadane_zapisz z danymi ustalonymi z akt:

hub_metadane_zapisz(
  case_folder="${folder}",
  metadane={
    "sygnatura": "[sygnatura z akt np. II Kp 204/26]",
    "klient": "[imię i nazwisko lub firma naszej strony]",
    "rola": "[powód / pozwany / oskarżyciel posiłkowy / pokrzywdzony / wnioskodawca / uczestnik / obwiniony]",
    "strona_przeciw": "[strona przeciwna]",
    "reprezentacja": "[pełnomocnik NASZEJ strony np. adw. Jan Kowalski z urzędu — lub pomiń]",
    "reprezentacja_przeciw": "[pełnomocnik strony przeciwnej — lub pomiń]",
    "sad": "[sąd/organ + wydział np. Sąd Rejonowy w Cieszynie II Wydział Karny]",
    "prowadzacy": "[SSR/SSO/asesor — imię i nazwisko]",
    "rodzaj": "[krótki typ sprawy]",
    "przedmiot": "[rzeczywisty przedmiot postępowania — nie 'Inna']",
    "wps": "[kwota w zł np. 5 000,00 zł — lub pomiń]",
    "data_poczatkowa": "[YYYY-MM-DD data wniesienia — lub pomiń]",
    "etap": "[aktualny etap procesowy]",
    "termin_posiedzenia": "[YYYY-MM-DD najbliższej rozprawy/posiedzenia — lub pomiń]",
    "termin_posiedzenia_label": "[opis np. rozprawa godz. 10:00 sala 56]",
    "sprawa_dane": {
      "podstawa_prawna": "[kluczowe przepisy: art. X ustawy Y, orzecznictwo SN/SA]",
      "ocena_ryzyka": "[NISKIE/ŚREDNIE/WYSOKIE — uzasadnienie]",
      "status_dowodow": "[co jest w aktach, czego brakuje]"
    }
  }
)
Pola nieustalone z akt — POMIŃ (nie wstawiaj pustych stringów).

━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
KROK 3 — TREŚĆ DO WKLEJENIA W HUBIE
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
Zwróć sekcje DOKŁADNIE w podanym formacie (nagłówki ## niezmienione):

## STAN_SPRAWY
[2–4 zdania: aktualny stan, ostatnie zdarzenia, co czeka na decyzję]

## ETAP | YYYY-MM-DD lub BRAK | Nazwa etapu | DONE
(jeden wiersz = jeden etap; DONE=zrealizowany, ACT=aktualny bieżący tylko jeden, FUTURE=planowany; max 8)
Przykład:
## ETAP | 2024-03-15 | Wniesienie pozwu | DONE
## ETAP | 2026-06-24 | Termin na uzasadnienie | ACT
## ETAP | BRAK | Wyrok I instancji | FUTURE

## TERMIN | YYYY-MM-DD | rodzaj | opis
(tylko daty DZIŚ lub przyszłe; rodzaj: rozprawa|posiedzenie|pismo|oplata|apelacja|zazalenie|skarga|inne)
Jeśli brak terminów: ## TERMIN | BRAK

## ZARZADZENIE | priorytet | YYYY-MM-DD lub BRAK
Tytuł: [co zrobić]
Treść: [jak i kiedy — szczegóły]
(priorytet: wysoki|sredni|niski; max 8 zarządzeń)

## PRZYPOMNIENIE | YYYY-MM-DD | treść
(max 6; daty przyszłe lub DZIŚ; jeśli brak: ## PRZYPOMNIENIE | BRAK)

## NOTATKA
[treść notatki — 1–4 zdania]
(max 5 notatek; każda zaczyna się od nowego ## NOTATKA)

ZASADY: daty YYYY-MM-DD; tylko dane z akt — nie zmyślaj; zachowaj DOKŁADNIE format nagłówków ##.`;
  }

  async function handleUnifiedPaste(txt) {
    const c = window.CURRENT_CASE; if(!c) return;
    const patch = {};
    const sd = {};

    const stanM = txt.match(/##\s*STAN_SPRAWY\s*\n([\s\S]*?)(?=\n##\s*[A-ZŚŹŻĆĄĘŁŃÓ_]|\n##\s*ETAP|\n##\s*TERMIN|\n##\s*ZARZ|\n##\s*PRZY|\n##\s*NOT|$)/i);
    if(stanM && stanM[1].trim()) sd.stan_sprawy = stanM[1].trim();

    const steps = [];
    txt.split('\n').forEach(line => {
      const m = line.match(/^##\s*ETAP\s*\|\s*([\d-]+|BRAK)\s*\|\s*(.+?)\s*\|\s*(DONE|ACT|FUTURE)\s*$/i);
      if(m) steps.push({ data: m[1].toUpperCase()==='BRAK'?'':m[1].trim(), nazwa: m[2].trim(), status: m[3].toUpperCase() });
    });
    if(steps.length) sd.przebieg = steps;

    const terminy = [];
    txt.split('\n').forEach(line => {
      const m = line.match(/^##\s*TERMIN\s*\|\s*([\d-]+)\s*\|\s*([^|]+?)\s*\|\s*(.+?)\s*$/i);
      if(m) terminy.push({ id: 't-'+c.folder+'-'+Date.now()+'-'+terminy.length, data: m[1].trim(), rodzaj: m[2].trim().toLowerCase(), opis: m[3].trim() });
    });
    if(terminy.length) {
      const keep = (vaultOf(c).terminy || []).filter(t => String(t.id || '').startsWith('D-deadline'));
      patch.terminy = keep.concat(terminy);
    }

    const zarz = [];
    txt.split(/\n(?=##\s*ZARZADZENIE)/i).forEach(block => {
      const h = block.match(/##\s*ZARZADZENIE\s*\|\s*([^|]+?)\s*\|\s*([\d-]+|BRAK)/i);
      if(!h) return;
      const tytul = (block.match(/Tytu[łl]\s*:\s*(.+)/i)||[])[1]||'';
      const tresc = (block.match(/Tre[śs][cć]\s*:\s*([\s\S]+?)(?=\n##|$)/i)||[])[1]||'';
      const prio = h[1].trim().toLowerCase();
      const deadline = h[2].toUpperCase()==='BRAK'?'':h[2].trim();
      if(tytul.trim()||tresc.trim()) zarz.push({ tytul: tytul.trim(), tresc: tresc.trim(), priorytet: prio, deadline, data: _today(), zrodlo: 'claude' });
    });
    if(zarz.length) { const ex = vaultOf(c).zarzadzenia||[]; patch.zarzadzenia = ex.concat(zarz); }

    const przyp = [];
    txt.split('\n').forEach(line => {
      const m = line.match(/^##\s*PRZYPOMNIENIE\s*\|\s*([\d-]+)\s*\|\s*(.+?)\s*$/i);
      if(m) przyp.push({ kiedy: m[1].trim(), tytul: m[2].trim(), zrodlo: 'claude' });
    });
    if(przyp.length) patch.przypomnienia = przyp;

    const noty = [];
    txt.split(/\n(?=##\s*NOTATKA)/i).forEach(block => {
      if(!/##\s*NOTATKA/i.test(block)) return;
      const tresc = block.replace(/##\s*NOTATKA\s*/i,'').trim();
      if(tresc) noty.push({ tresc, data: _today(), zrodlo: 'claude' });
    });
    if(noty.length) {
      const rawN = vaultOf(c).notatki_sprawy || vaultOf(c).notatki;
      let ex = Array.isArray(rawN) ? rawN : (typeof rawN==='string'&&rawN.trim() ? [{tresc:rawN,data:''}] : []);
      patch.notatki_sprawy = ex.concat(noty);
    }

    if(Object.keys(sd).length) patch.sprawa_dane = sd;
    if(!Object.keys(patch).length) throw new Error('Nie znaleziono żadnych sekcji. Sprawdź czy odpowiedź zawiera ## STAN_SPRAWY, ## ETAP |…, ## TERMIN |… itp.');

    await window.apiMerge(c.id, patch);
    await window.reloadVault();
    renderCaseBody();
    const saved = [];
    if(sd.stan_sprawy) saved.push('stan sprawy');
    if(sd.przebieg) saved.push('przebieg ('+sd.przebieg.length+' etapów)');
    if(patch.terminy) saved.push('terminy');
    if(patch.zarzadzenia) saved.push('zarządzenia');
    if(patch.przypomnienia) saved.push('przypomnienia');
    if(patch.notatki_sprawy) saved.push('notatki');
    if(window.toast) window.toast('Zapisano: '+saved.join(', '),'ok');
  }

  /* ── Najbliższe terminy ── */
  function buildTerminyPrompt(c) {
    return `${_promptHead(c)}\n\nZadanie: wypisz WSZYSTKIE nadchodzące terminy tej sprawy (od dziś włącznie): rozprawy, posiedzenia, terminy pism, opłaty, terminy zaskarżenia.\n\nZwróć WYŁĄCZNIE listę, każdy termin w osobnej linii:\n## TERMIN | YYYY-MM-DD | rodzaj | opis\n\nrodzaj = rozprawa|posiedzenie|pismo|oplata|apelacja|zazalenie|skarga|inne\nWpisuj tylko daty DZIŚ lub w przyszłości. Jeśli brak terminów — zwróć dokładnie: BRAK TERMINÓW\nPrzykład: ## TERMIN | 2026-09-15 | rozprawa | Rozprawa przed SO Katowice, sala 214`;
  }
  async function handleTerminyPaste(txt) {
    const c = window.CURRENT_CASE; if(!c) return;
    const terminy = [];
    txt.split('\n').forEach(line => {
      const m = line.match(/^##\s*TERMIN\s*\|\s*([\d-]+)\s*\|\s*([^|]+?)\s*\|\s*(.+?)\s*$/i);
      if(m) terminy.push({ id: 't-' + c.folder + '-' + Date.now() + '-' + terminy.length, data: m[1].trim(), rodzaj: m[2].trim().toLowerCase(), opis: m[3].trim() });
    });
    if(!terminy.length){
      if(/BRAK\s+TERMIN/i.test(txt)){ /* świadome wyczyszczenie terminów Claude */ }
      else throw new Error('Nie znaleziono wierszy ## TERMIN | … Sprawdź format odpowiedzi Claude.');
    }
    // Zachowaj terminy pochodzące z deadline'ów dokumentów (id 'D-deadline-…'), resztę zastąp.
    const keep = (vaultOf(c).terminy || []).filter(t => String(t.id || '').startsWith('D-deadline'));
    await window.apiMerge(c.id, { terminy: keep.concat(terminy) });
    await window.reloadVault();
    renderCaseBody();
    if(window.toast) window.toast(terminy.length ? ('Zapisano ' + terminy.length + ' terminów') : 'Terminy wyczyszczone', 'ok');
  }

  /* ── Zarządzenia (dopisywanie — additywne) ── */
  function buildZarzPrompt(c) {
    return `${_promptHead(c)}\n\nZadanie: zaproponuj zarządzenia (czynności do wykonania) dla tej sprawy na podstawie akt i aktualnego etapu — co należy zrobić, w jakiej kolejności i z jakim priorytetem.\n\nZwróć WYŁĄCZNIE listę bloków w tym formacie:\n## ZARZADZENIE | priorytet | YYYY-MM-DD lub BRAK\nTytuł: [krótki tytuł czynności]\nTreść: [co dokładnie zrobić, ewentualne pinpointy D-XX]\n\npriorytet = wysoki|sredni|niski   (trzeci człon = termin wykonania albo BRAK)\nMaks. 8 pozycji, od najpilniejszych.`;
  }
  async function handleZarzPaste(txt) {
    const c = window.CURRENT_CASE; if(!c) return;
    const items = [];
    txt.split(/\n(?=##\s*ZARZADZENIE)/i).forEach(block => {
      const h = block.match(/##\s*ZARZADZENIE\s*\|\s*([^|]+?)\s*\|\s*([\d-]+|BRAK)/i);
      if(!h) return;
      const tytul = (block.match(/Tytu[łl]\s*:\s*(.+)/i) || [])[1] || '';
      const tresc = (block.match(/Tre[śs][cć]\s*:\s*([\s\S]+?)(?=\n##|$)/i) || [])[1] || '';
      const prio = h[1].trim().toLowerCase();
      const deadline = h[2].toUpperCase() === 'BRAK' ? '' : h[2].trim();
      if(tytul.trim() || tresc.trim()) items.push({ tytul: tytul.trim(), tresc: tresc.trim(), priorytet: prio, deadline, data: _today(), zrodlo: 'claude' });
    });
    if(!items.length) throw new Error('Nie znaleziono bloków ## ZARZADZENIE | … Sprawdź format odpowiedzi Claude.');
    const existing = vaultOf(c).zarzadzenia || [];
    await window.apiMerge(c.id, { zarzadzenia: existing.concat(items) });
    await window.reloadVault();
    renderCaseBody();
    if(window.toast) window.toast('Dopisano ' + items.length + ' zarządzeń', 'ok');
  }

  /* ── Notatki (dopisywanie — additywne) ── */
  function buildNotatkiPrompt(c) {
    return `${_promptHead(c)}\n\nZadanie: przygotuj zwięzłe notatki robocze do tej sprawy — kluczowe obserwacje, ryzyka, rzeczy do zapamiętania, wątpliwości wymagające decyzji.\n\nZwróć WYŁĄCZNIE listę notatek w tym formacie (każda notatka jako osobny blok):\n## NOTATKA\n[treść notatki — 1–4 zdania]\n\nMaks. 6 notatek, konkretnie i merytorycznie.`;
  }
  async function handleNotatkiPaste(txt) {
    const c = window.CURRENT_CASE; if(!c) return;
    const noty = [];
    txt.split(/\n(?=##\s*NOTATKA)/i).forEach(block => {
      if(!/##\s*NOTATKA/i.test(block)) return;
      const tresc = block.replace(/##\s*NOTATKA\s*/i, '').trim();
      if(tresc) noty.push({ tresc, data: _today(), zrodlo: 'claude' });
    });
    if(!noty.length) throw new Error('Nie znaleziono bloków ## NOTATKA. Sprawdź format odpowiedzi Claude.');
    const rawN = vaultOf(c).notatki_sprawy || vaultOf(c).notatki;
    let existing = [];
    if(Array.isArray(rawN)) existing = rawN;
    else if(typeof rawN === 'string' && rawN.trim()) existing = [{ tresc: rawN, data: '' }];
    await window.apiMerge(c.id, { notatki_sprawy: existing.concat(noty) });
    await window.reloadVault();
    renderCaseBody();
    if(window.toast) window.toast('Dopisano ' + noty.length + ' notatek', 'ok');
  }

  /* ── Przypomnienia (snapshot — zastępowanie) ── */
  function buildPrzypPrompt(c) {
    return `${_promptHead(c)}\n\nZadanie: na podstawie akt i nadchodzących terminów ustal przypomnienia — co i KIEDY trzeba przygotować PRZED każdym terminem (np. „7 dni przed rozprawą — przygotować pismo", „3 dni przed — skompletować dowody").\n\nZwróć WYŁĄCZNIE listę, każde przypomnienie w osobnej linii:\n## PRZYPOMNIENIE | YYYY-MM-DD | treść\n\nData = dzień, w którym przypomnienie ma się pojawić (DZIŚ lub w przyszłości). Jeśli brak — zwróć dokładnie: BRAK PRZYPOMNIEŃ`;
  }
  async function handlePrzypPaste(txt) {
    const c = window.CURRENT_CASE; if(!c) return;
    const przyp = [];
    txt.split('\n').forEach(line => {
      const m = line.match(/^##\s*PRZYPOMNIENIE\s*\|\s*([\d-]+)\s*\|\s*(.+?)\s*$/i);
      if(m) przyp.push({ kiedy: m[1].trim(), tytul: m[2].trim(), zrodlo: 'claude' });
    });
    if(!przyp.length && !/BRAK\s+PRZYPOMNIE/i.test(txt)) throw new Error('Nie znaleziono wierszy ## PRZYPOMNIENIE | … Sprawdź format odpowiedzi Claude.');
    await window.apiMerge(c.id, { przypomnienia: przyp });
    await window.reloadVault();
    renderCaseBody();
    if(window.toast) window.toast(przyp.length ? ('Zapisano ' + przyp.length + ' przypomnień') : 'Przypomnienia wyczyszczone', 'ok');
  }

  /* ───────────────────────── render ───────────────────────── */
  function renderCaseBody() {
    const c = window.CURRENT_CASE;
    if (!c || !document.getElementById('ps-przebieg')) return;
    injectStyles();
    const vc = vaultOf(c), ew = ewOf(c), sd = vc.sprawa_dane || {};
    const isKPK = /KPK|KPW|karn/i.test(c.rezim || '') || /KPK|karn/i.test((ew.rezim || '') + '');
    const wps = c.wps && c.wps !== '—' ? c.wps : (ew.wartosc_sporu && ew.wartosc_sporu[0] && ew.wartosc_sporu[0].wartosc) || '';

    // ── Przebieg sprawy ──
    const dataWn = (ew.data_wniesienia && (ew.data_wniesienia[0] && ew.data_wniesienia[0].wartosc || ew.data_wniesienia)) || sd.data_wniesienia || '';
    const terminy = caseTerminy(c);
    const dzisTermin = terminy.find(t => t.dni === 0);
    let przeb = '';
    const _dzis = (function(){ try { return new Date().toISOString().slice(0,10); } catch(e){ return ''; } })();
    const _statusDaty = (d) => !d ? 'done' : (d < _dzis ? 'done' : (d === _dzis ? 'act' : 'future'));
    // Reprezentacja NASZEJ strony — sygnał „kto realnie wyznaczony" (spójny z banerem
    // REPREZENTACJA: pusty, gdy nikogo nie wyznaczono — np. wniosek o pełnomocnika
    // z urzędu wciąż nierozpoznany).
    const _rRaw = sd.reprezentacja
      || (ew.reprezentacja && (Array.isArray(ew.reprezentacja)
            ? (ew.reprezentacja[0] && (ew.reprezentacja[0].wartosc || ew.reprezentacja[0]))
            : ew.reprezentacja)) || '';
    const _repr = (_rRaw && typeof _rRaw === 'object') ? (_rRaw.wartosc || '') : String(_rRaw || '');
    const _maRepr = !!(_repr && _repr.trim() && _repr.trim() !== '—');
    const _dp = String(c.data_poczatkowa || vc.data_poczatkowa || dataWn || '').slice(0, 10);

    if (sd.przebieg && sd.przebieg.length) {
      // (1) Jawny przebieg z silnika, gdy istnieje.
      przeb = sd.przebieg.map(step => etapStep(
        (step.status || 'future').toLowerCase(),
        step.nazwa || '—',
        step.data ? fmtDate(step.data) : (step.status === 'ACT' ? 'aktualnie' : '—')
      )).join('');
    } else {
      // (2) REALNA chronologia z kalendarium [{data, zdarzenie, znaczenie}] — to, co
      // FAKTYCZNIE wydarzyło się w tej sprawie (Agent-1), a nie szablon „każdej sprawy".
      const _kal = (Array.isArray(vc.kalendarium) ? vc.kalendarium
                   : (Array.isArray(c.kalendarium) ? c.kalendarium : []))
        .map(k => ({ data: String((k && (k.data || k.date)) || '').slice(0, 10),
                     nazwa: (k && (k.zdarzenie || k.nazwa || k.tytul || k.opis)) || '' }))
        .filter(k => k.nazwa && !_jestOpsWewn(k.nazwa))  // oś PROCESOWA — bez not wewnętrznych
        .sort((a, b) => (a.data || '').localeCompare(b.data || ''));
      const _przyszle = terminy.filter(t => t.dni != null && t.dni > 0).slice(0, 3);
      if (_kal.length) {
        const _maStart = _kal.some(k => k.data && _dp && k.data === _dp);
        if (_dp && !_maStart) przeb += etapStep('done', isKPK ? 'Wszczęcie postępowania' : 'Wniesienie sprawy', fmtDate(_dp));
        _kal.forEach(k => { przeb += etapStep(_statusDaty(k.data), k.nazwa, k.data ? fmtDate(k.data) : '—'); });
        const _ost = _kal[_kal.length - 1];
        if (!(_ost && _ost.data === _dzis)) przeb += etapStep('act', esc(c.etap || 'Etap nieustalony'), 'aktualnie');
        _przyszle.forEach(t => przeb += etapStep('future', t.opis || 'Termin', t.date ? fmtDate(t.date) : '—'));
      } else {
        // (3) Minimalna PRAWDZIWA oś z metadanych — wyłącznie to, co realnie wiadomo DO DZIŚ.
        // Świadomie BEZ generycznego łuku „Zamknięcie przewodu / Wyrok" (to były atrapy
        // sugerujące przebieg, którego w sprawie nie ma).
        if (_dp) przeb += etapStep('done', isKPK ? 'Wpłynięcie / wszczęcie postępowania' : 'Wniesienie pozwu / wniosku', fmtDate(_dp));
        if (_maRepr) przeb += etapStep('done', isKPK ? 'Wyznaczenie obrońcy / pełnomocnika' : 'Ustanowienie pełnomocnika', esc(_repr.trim()));
        przeb += etapStep('act', dzisTermin ? (dzisTermin.opis || 'Termin — dziś') : esc(c.etap || 'Etap nieustalony'), 'aktualnie');
        _przyszle.forEach(t => przeb += etapStep('future', t.opis || 'Termin', t.date ? fmtDate(t.date) : '—'));
      }
    }
    setHtml('ps-przebieg', przeb);

    // ── Kluczowe ustalenia ──
    // TOŻSAMOŚĆ SPRAWY = AUTORYTATYWNY intake operatora (c.rola/c.opis_naglowka),
    // NIE analiza (sd.*). Analiza bywa zanieczyszczona danymi INNEJ sprawy
    // (np. zła rola powód↔pozwany, zła kwota) — intake operatora jest ground-truth.
    // Gdy analiza PRZECZY intake, pokazujemy intake + jawne OSTRZEŻENIE (operator
    // musi wiedzieć o kontaminacji — to sygnał błędu silnika, nie do schowania).
    const _rolaAut = (c.rola && String(c.rola).toLowerCase() !== 'pełnomocnik') ? String(c.rola).trim() : '';
    const _analizaRola = sd.rola_klienta ? String(sd.rola_klienta).trim() : '';
    const clientRole = _rolaAut || _analizaRola || (ew.strona && ew.strona[0] && ew.strona[0].rola) || '';
    const _rolaKonflikt = !!(_rolaAut && _analizaRola
      && _rolaAut.toLowerCase() !== _analizaRola.toLowerCase()
      && _analizaRola.toLowerCase().indexOf(_rolaAut.toLowerCase()) < 0);
    // Fallback do natywnych wyników analizy (LEX/armata) — wzorem ryzykoZRyzyk/
    // statusDowZKarty. przepisy_bazowe i armata_glowna.norma to REALNY wynik
    // analizy (nie generyczne metadane), więc wolno z nich wyprowadzić podstawę.
    const _podstNat = () => {
      const pb = Array.isArray(vc.przepisy_bazowe) ? vc.przepisy_bazowe : [];
      const norms = pb.map(p => typeof p === 'string' ? p : (p && (p.przepis || p.norma || p.artykul || p.tytul) || '')).filter(Boolean);
      if (norms.length) return norms.slice(0, 3).join('; ');
      const ag = vc.armata_glowna;
      return (ag && (ag.norma || ag.norma_prawna)) || '';
    };
    const podstawa = sd.podstawa_prawna || (ew.podstawy_prawne && ew.podstawy_prawne[0] && (ew.podstawy_prawne[0].wartosc || ew.podstawy_prawne[0])) || _podstNat() || '';
    const statusDow = sd.status_dowodow || statusDowZKarty(vc) || '';
    const ryzyko = sd.ocena_ryzyka || ryzykoZRyzyk(vc.ryzyka) || '';
    // Przedmiot: AUTORYTATYWNY opis nagłówka operatora (c.opis_naglowka) PIERWSZY;
    // analiza (sd.przedmiot) tylko gdy operator nie podał; generyczny rodzaj na końcu.
    const _rodzajZnany = c.rodzaj && String(c.rodzaj).trim() && !/^inna$/i.test(String(c.rodzaj).trim());
    const _opisAut = (c.opis_naglowka && String(c.opis_naglowka).trim()) || '';
    const przedmiot = _opisAut || sd.przedmiot || (_rodzajZnany ? (c.rodzaj + (wps ? ' — ' + wps : '')) : '');
    // Konflikt kwoty: jeśli analiza wpisała w przedmiot inną kwotę niż WPS sprawy.
    const _wpsCyfry = String(c.wps || '').replace(/[^0-9]/g, '').slice(0, 6);
    const _sdPrzedmiotKwota = (String(sd.przedmiot || '').match(/([0-9][0-9 ]{2,}[.,][0-9]{2})/) || [])[1] || '';
    const _przedmiotKonflikt = !!(_opisAut && sd.przedmiot && _wpsCyfry
      && _sdPrzedmiotKwota && _sdPrzedmiotKwota.replace(/[^0-9]/g, '').slice(0, 6) !== _wpsCyfry);
    const riskStyle = /WYSOK/i.test(ryzyko) ? 'color:var(--red,#a04040);font-weight:600' : /SREDNI|ŚRED/i.test(ryzyko) ? 'color:var(--amber,#8a6820);font-weight:600' : /NISKI|NISKIE/i.test(ryzyko) ? 'color:var(--green,#2d6a4f);font-weight:600' : '';
    const fact = (k, v, style) => '<div class="fact-row"><span class="fk">' + k + '</span><span class="fv"' + (style ? ' style="' + style + '"' : '') + '>' + (v ? esc(String(v)) : '<span style="color:var(--text-4);font-weight:400">—</span>') + '</span></div>';
    const _ostrzKontaminacja = (_rolaKonflikt || _przedmiotKonflikt)
      ? '<div class="fact-row" style="background:#fbeaea;border-left:3px solid #a04040;padding:6px 10px;margin-bottom:6px">'
        + '<span class="fk" style="color:#a04040;font-weight:600">⚠ Kontaminacja</span>'
        + '<span class="fv" style="color:#a04040">Analiza podała tożsamość niezgodną z danymi sprawy'
        + (_rolaKonflikt ? ' (rola: „' + esc(_analizaRola) + '" vs „' + esc(_rolaAut) + '")' : '')
        + (_przedmiotKonflikt ? ' (kwota w przedmiocie ≠ WPS sprawy)' : '')
        + ' — pokazuję dane operatora; zweryfikuj analizę.</span></div>'
      : '';
    setHtml('ps-ustalenia',
      _ostrzKontaminacja +
      fact('Przedmiot', przedmiot) +
      fact('Podstawa prawna', podstawa) +
      fact('Rola klienta', clientRole ? (clientRole + (c.klient && !clientRole.includes(c.klient) ? ' (' + c.klient + ')' : '')) : '') +
      fact('Status dowodów', statusDow) +
      fact('Ocena ryzyka', ryzyko, riskStyle)
    );

    // ── Najbliższe terminy ──
    const upcoming = terminy.filter(t => t.dni >= 0);
    setHtml('ps-najbl-terminy', upcoming.length
      ? upcoming.slice(0, 6).map(t =>
        '<div class="pul-row"><div class="pul-tic">' + IC.clock + '</div>' +
        '<div class="pul-row-body"><div class="pul-row-title">' + esc(t.opis) + (t.godz ? '<span class="pul-godz">' + t.godz + '</span>' : '') + '</div>' +
        '<div class="pul-row-sub"><span class="mono">' + esc(c.sygnatura || '') + '</span></div></div>' +
        '<div class="pul-row-end"><span class="pul-chip ' + chipCls(t.dni) + '">' + chipTxt(t.dni) + '</span></div></div>'
      ).join('')
      : '<div class="mini-empty">Brak nadchodzących terminów w tej sprawie.</div>');

    // ── Szybkie akcje ── (icon dodaje sygnał „prompt AI" zamiast słowa „Claude")
    const QA = [
      ['Nowe pismo procesowe', "switchCaseTab('pisma-sprawy')"],
      ['Dodaj termin', "goTab('terminy')"],
      ['Zleć analizę', "window.openSzablonModal?openSzablonModal('pelna_synteza'):(window.__crsAssist&&__crsAssist())", IC.sparkles],
      ['Dodaj zarządzenie', "switchCaseTab('todo-sprawy')"],
      ['Otwórz akta', "switchCaseTab('akta')"],
      ['Dodaj notatkę', "switchCaseTab('notatki-sprawy')"],
    ];
    setHtml('ps-szybkie', QA.map(([a, on, ic]) => '<button class="qa-btn' + (ic ? ' qa-btn-ai' : '') + '" onclick="' + on + '">' + (ic || '') + '<span>' + a + '</span><span class="qa-arr">→</span></button>').join(''));

    // ── Zarządzenia (NARASTAJĄCO: wykonane/nieaktualne ZOSTAJĄ, ale skreślone graficznie) ──
    const zarz = [].concat(vc.zarzadzenia || [], vc.todo || []);
    setHtml('ps-zarz', zarz.length
      ? zarz.slice(0, 8).map(z => {
        const done = !aktywne(z);
        const tytul = z.tytul || (z.tresc || '').split('\n')[0].slice(0, 120) || 'Zarządzenie';
        const prio = z.priorytet ? ' · priorytet ' + esc(z.priorytet) : '';
        const stl = done ? ' style="text-decoration:line-through;opacity:.55"' : '';
        return '<div class="csn-item"><div class="csn-tresc"' + stl + '>' + esc(tytul) + '</div><div class="csn-meta"><span class="mono">' + esc(c.sygnatura || '') + '</span>' + prio + (done ? ' · <span style="font-style:italic;color:var(--text-4)">wykonane</span>' : '') + '</div></div>';
      }).join('')
      : '<div class="mini-empty">Brak zarządzeń w tej sprawie.</div>');

    // ── Przypomnienia (preferuj vc.przypomnienia od Claude; fallback: deadline'y zarządzeń) ──
    let przyp;
    if (Array.isArray(vc.przypomnienia) && vc.przypomnienia.length) {
      przyp = vc.przypomnienia.map(r => ({ t: r.tytul || r.tresc || 'Przypomnienie', w: r.kiedy || r.data || '' })).slice(0, 6);
    } else {
      przyp = zarz.filter(z => z.przypomnienie || z.deadline)
        .map(z => ({ t: z.tytul || (z.tresc || '').split('\n')[0].slice(0, 80) || 'Przypomnienie', w: z.przypomnienie || z.deadline }))
        .slice(0, 4);
    }
    const cnt = document.getElementById('ps-przyp-cnt'); if (cnt) cnt.textContent = przyp.length;
    setHtml('ps-przypomnienia', przyp.length
      ? przyp.map(r => '<div class="rem-item"><div class="rem-ic">' + IC.clock + '</div><div class="rem-b"><div class="rem-t">' + esc(r.t) + '</div><div class="rem-w">' + esc(fmtDate(r.w) || r.w) + '</div></div></div>').join('')
      : '<div class="mini-empty">Brak przypomnień.</div>');

    // ── Notatki (re-render w stylu csn-item) ──
    let noty = [];
    const rawN = vc.notatki_sprawy || vc.notatki;
    // NARASTAJĄCO: notatki nieaktualne/załatwione ZOSTAJĄ, ale skreślone graficznie.
    const _noteDone = n => !!(n && (n.nieaktualne || n.zalatwione || n.zrobione
      || /nieaktualn|za[lł]atwi|wykonan|zamkni/i.test(String(n.status || ''))));
    if (Array.isArray(rawN)) noty = rawN.map(n => ({ tresc: n.tresc || n.text || '', data: n.data || '', done: _noteDone(n) }));
    else if (typeof rawN === 'string' && rawN.trim()) noty = [{ tresc: rawN, data: '', done: false }];
    noty = noty.filter(n => (n.tresc || '').trim());
    setHtml('ps-notatki',
      (noty.length
        ? noty.slice(0, 6).map(n => '<div class="csn-item"><div class="csn-tresc"' + (n.done ? ' style="text-decoration:line-through;opacity:.55"' : '') + '>' + esc(n.tresc) + '</div><div class="csn-meta"><span class="mono">' + esc(c.sygnatura || '') + '</span>' + (n.data ? ' · ' + esc(fmtDate(n.data) || n.data) : '') + (n.done ? ' · <span style="font-style:italic;color:var(--text-4)">załatwione</span>' : '') + '</div></div>').join('')
        : '<div class="mini-empty">Brak notatek dla tej sprawy.</div>')
      + '<button class="csn-add" onclick="switchCaseTab(\'notatki-sprawy\')">' + IC.edit + ' Dodaj notatkę</button>'
    );

    // ── Mapa dowodowa (NARASTAJĄCA — merytoryczna) ──
    const dowody = [].concat(vc.dowody || [], vc.mapa_dowodowa || []);
    const _ikDoc = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/></svg>';
    setHtml('ps-mapa-dowodowa', dowody.length
      ? dowody.slice(0, 6).map(function(d) {
          const tyt = d.dowod || d.tytul || d.nazwa || String(d).slice(0, 80) || 'Dowód';
          const wyk = d.co_wykazuje || d.wykazuje || d.opis || '';
          const zn  = d.znaczenie || d.status || d.rola || '';
          return '<div class="dow-row"><div class="dow-ic">' + _ikDoc + '</div>'
            + '<div class="dow-body"><div class="dow-tytul">' + esc(tyt) + '</div>'
            + (wyk ? '<div class="dow-wykazuje">→ ' + esc(wyk.slice(0, 100)) + '</div>' : '')
            + (zn ? '<div class="dow-znaczenie"><span class="dow-badge ' + _dowBadgeCls(zn) + '">' + esc(zn.slice(0, 30)) + '</span></div>' : '')
            + '</div></div>';
        }).join('')
      : '<div class="mini-empty">Brak mapy dowodowej. Zleć analizę akt.</div>');

    // ── Strategia i argumentacja (AKTUALIZOWANA) ──
    const _synStr = vc.synteza_strategiczna;
    const _armStr = vc.armata_glowna;
    const _konStr = vc.kontrargumenty;
    const _pvpArr = Array.isArray(vc.warianty_pvp) ? vc.warianty_pvp : [];
    let strHtml = '';
    const _strTxt = function(v) { return typeof v === 'string' ? v : (v && (v.teza || v.tresc || v.opis || v.norma || v.norma_prawna) || ''); };
    const _stTxt = _synStr ? _strTxt(_synStr) : _strTxt(_armStr);
    if (_stTxt) strHtml += '<div class="str-row"><div class="str-label">Nasza linia</div><div class="str-val">' + esc(String(_stTxt).slice(0, 350)) + '</div></div>';
    if (_konStr) {
      const kArr = Array.isArray(_konStr) ? _konStr : [_konStr];
      const kTxt = kArr.map(function(k){ return typeof k === 'string' ? k : (k && (k.teza || k.opis || k.argument || k.zarzut) || ''); }).filter(Boolean).slice(0, 3).join(' \xB7 ');
      if (kTxt) strHtml += '<div class="str-row"><div class="str-label"><span class="str-pill str-pill-prz">Przeciwnik</span></div><div class="str-val">' + esc(kTxt.slice(0, 350)) + '</div></div>';
    }
    if (_pvpArr.length) {
      const pvpSad = _pvpArr.find(function(p){ return p && /s[aą]d|wynik|s[eę]dzi|stanowisk/i.test(String(p.label || p.opis || p.wariant || '')); });
      const pvpTxt = pvpSad ? _strTxt(pvpSad) || (pvpSad.opis || pvpSad.wariant || '') : '';
      if (pvpTxt) strHtml += '<div class="str-row"><div class="str-label"><span class="str-pill str-pill-sad">Sąd</span></div><div class="str-val">' + esc(String(pvpTxt).slice(0, 350)) + '</div></div>';
    }
    setHtml('ps-strategia', strHtml || '<div class="mini-empty">Brak analizy strategicznej.</div>');

    // ── Terminy rozpraw (historyczne + przyszłe, NARASTAJĄCE ze statusem graficznym) ──
    const _allT = Array.isArray(vc.terminy) ? vc.terminy : [];
    const _rozpr = _allT.filter(function(t){ return /rozprawa|posiedzenie/i.test(String(t.rodzaj || t.typ || '')) || t.typ_sad; })
      .sort(function(a, b){ return (b.data || '').localeCompare(a.data || ''); });
    const _dzR = (function(){ try { return new Date().toISOString().slice(0, 10); } catch(e){ return ''; } })();
    const _chipMap = { odbyla: 'Odbyła się', odwolana: 'Odwołana', przelozona: 'Przełożona', planowana: 'Planowana' };
    setHtml('ps-terminy-rozpraw', _rozpr.length
      ? _rozpr.slice(0, 8).map(function(t) {
          const dat = t.data || t.date || '';
          const st = _rozprawaStatus(t) || (dat && dat < _dzR ? 'odbyla' : 'planowana');
          const icCls = st === 'odbyla' ? 'past' : st === 'odwolana' ? 'cancel' : st === 'przelozona' ? 'move' : 'future';
          return '<div class="roz-row"><div class="roz-ic ' + icCls + '">' + _statusIcon(st) + '</div>'
            + '<div class="roz-body"><div class="roz-opis">' + esc(t.opis || t.nazwa || 'Rozprawa') + '</div>'
            + '<div class="roz-meta">' + esc(dat ? fmtDate(dat) : '—') + (t.godzina ? ' \xB7 ' + esc(String(t.godzina).slice(0, 5)) : '') + '</div></div>'
            + '<span class="roz-chip ' + st + '">' + (_chipMap[st] || st) + '</span></div>';
        }).join('')
      : '<div class="mini-empty">Brak termin\xF3w rozpraw.</div>');

    // ── Ryzyko i Prognoza (AKTUALIZOWANE) ──
    const _ryz = Array.isArray(vc.ryzyka) ? vc.ryzyka : [];
    const _sc  = vc.scoring || {};
    const _pW  = typeof _sc.p_wygranej === 'number' ? Math.round(_sc.p_wygranej * 100) : null;
    const _rankR = function(p){ const s = String(p || '').toLowerCase(); return /wysok/.test(s) ? 3 : /[śs]redn/.test(s) ? 2 : /nisk/.test(s) ? 1 : 0; };
    let ryzHtml = '';
    [..._ryz].sort(function(a, b){ return _rankR(b && b.poziom) - _rankR(a && a.poziom); }).slice(0, 3).forEach(function(r) {
      const poz = String(r.poziom || '').toUpperCase();
      const bcls = /WYSOK/.test(poz) ? 'wy' : /[ŚS]REDN/.test(poz) ? 'sr' : 'ni';
      ryzHtml += '<div class="ryz-row"><div class="ryz-label"><span class="ryz-badge ' + bcls + '">' + esc(poz || 'Ryzyko') + '</span></div>'
        + '<div class="ryz-val">' + esc(String(r.opis || r.tytul || '').slice(0, 200)) + '</div></div>';
    });
    if (_pW !== null) {
      const barClr = _pW >= 65 ? 'var(--green,#2d6a4f)' : _pW >= 40 ? 'var(--amber,#8a6820)' : 'var(--red,#a04040)';
      ryzHtml += '<div class="ryz-row"><div class="ryz-label">Prognoza wygranej</div>'
        + '<div class="ryz-val"><b>' + _pW + '%</b>' + (_sc.metoda ? ' \xB7 ' + esc(String(_sc.metoda).slice(0, 50)) : '') + '</div>'
        + '<div class="ryz-meter"><div class="ryz-meter-bar" style="width:' + _pW + '%;background:' + barClr + '"></div></div></div>';
    }
    setHtml('ps-ryzyko-prognoza', ryzHtml || '<div class="mini-empty">Brak analizy ryzyka i prognozy.</div>');

    // ── Sprawy powiązane (warunkowo — tylko gdy istnieją) ──
    const _powArr = [].concat(vc.sprawy_powiazane || [], c.sprawy_powiazane || []);
    const _powCard = document.getElementById('ps-sprawy-pow-card');
    if (_powCard) {
      if (_powArr.length) {
        _powCard.style.display = '';
        setHtml('ps-sprawy-pow', _powArr.slice(0, 5).map(function(sp) {
          const sygn = sp.sygnatura || sp.id || sp.folder || String(sp).slice(0, 30);
          const rel  = sp.relacja || sp.typ || sp.powiazanie || '';
          const op   = sp.opis || sp.sprawa || '';
          // Sygnatura idzie do łańcucha JavaScript w atrybucie — patrz
          // zrodlo/wartosci-html.js; zamiana na encje tego nie domyka.
          const sygnJs = (typeof window.__danacoWLancuchuJs === 'function')
            ? window.__danacoWLancuchuJs(sygn) : esc(sygn);
          return '<div class="pow-row" onclick="window.openCase&&openCase(\'' + sygnJs + '\')">'
            + '<div style="flex:1;min-width:0"><div class="pow-sygn">' + esc(sygn) + '</div>'
            + (op ? '<div class="pow-meta">' + esc(op.slice(0, 70)) + '</div>' : '') + '</div>'
            + (rel ? '<span class="pow-rel">' + esc(rel) + '</span>' : '') + '</div>';
        }).join(''));
      } else {
        _powCard.style.display = 'none';
      }
    }
  }
  function setHtml(id, v) { const el = document.getElementById(id); if (el) el.innerHTML = v; }

  /* ── Quick-add modal helper ── */
  function _quickAddModal(title, fields, onSubmit) {
    const existing = document.getElementById('__qam'); if (existing) existing.remove();
    const ov = document.createElement('div');
    ov.id = '__qam';
    ov.style.cssText = 'position:fixed;inset:0;background:rgba(0,0,0,0.45);z-index:calc(var(--dn-warstwa-dymek) + 4);display:flex;align-items:center;justify-content:center;padding:20px';
    const box = document.createElement('div');
    box.style.cssText = 'background:var(--card,#fff);border-radius:var(--dn-r-lg);padding:28px 32px;width:100%;max-width:440px;box-shadow:0 20px 60px rgba(0,0,0,0.18);border:1px solid var(--border-subtle,#eee)';
    let html = '<div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:22px"><div style="font:600 var(--dn-fs-lg) var(--ff,system-ui);color:var(--text,#1a1a24)">'+title+'</div><button id="__qam-x" style="background:none;border:none;font-size:var(--dn-fs-xl);line-height:1;color:var(--text-4,#9a9aa2);cursor:pointer;padding:2px 6px">×</button></div>';
    fields.forEach(function(f) {
      html += '<div style="margin-bottom:16px"><label style="display:block;font:600 var(--dn-fs-xs) var(--ff,system-ui);color:var(--text-3,#6e6e7a);text-transform:uppercase;letter-spacing:0.08em;margin-bottom:6px">'+f.label+(f.required?' *':'')+'</label>';
      const st = 'width:100%;padding:9px 12px;border:1px solid var(--border,#e8e6e2);border-radius:var(--dn-r-sm);font:400 var(--dn-fs-base) var(--ff,system-ui);color:var(--text,#1a1a24);background:var(--surface,#f3f3f1);outline:none';
      if (f.type==='select') {
        html += '<select id="__qam-'+f.key+'" style="'+st+';">';
        (f.opts||[]).forEach(function(o){ html += '<option value="'+o+'">'+o+'</option>'; });
        html += '</select>';
      } else if (f.type==='textarea') {
        html += '<textarea id="__qam-'+f.key+'" rows="3" style="'+st+';resize:vertical" placeholder="'+(f.placeholder||'')+'"></textarea>';
      } else {
        html += '<input id="__qam-'+f.key+'" type="'+(f.type||'text')+'" style="'+st+'" placeholder="'+(f.placeholder||'')+'">';
      }
      html += '</div>';
    });
    html += '<div style="display:flex;gap:10px;margin-top:24px;justify-content:flex-end"><button id="__qam-cancel" style="padding:9px 18px;border:1px solid var(--border,#e8e6e2);border-radius:var(--dn-r-sm);background:none;font:500 var(--dn-fs-base) var(--ff,system-ui);color:var(--text-2,#4a4a56);cursor:pointer">Anuluj</button><button id="__qam-ok" style="padding:9px 18px;border:none;border-radius:var(--dn-r-sm);background:var(--forest-2,#1a4d2e);font:600 var(--dn-fs-base) var(--ff,system-ui);color:#fff;cursor:pointer">Dodaj</button></div>';
    box.innerHTML = html;
    ov.appendChild(box);
    document.body.appendChild(ov);
    const close = function(){ ov.remove(); };
    document.getElementById('__qam-x').onclick = close;
    document.getElementById('__qam-cancel').onclick = close;
    ov.addEventListener('mousedown', function(e){ if (e.target===ov) close(); });
    setTimeout(function(){ const f = box.querySelector('input,textarea,select'); if(f) f.focus(); }, 50);
    document.getElementById('__qam-ok').onclick = async function() {
      const data = {}; let valid = true;
      fields.forEach(function(f) {
        const el = document.getElementById('__qam-'+f.key);
        const v = el ? (el.value||'').trim() : '';
        if (f.required && !v) { if(el) el.style.borderColor='var(--red,#a04040)'; valid = false; return; }
        data[f.key] = v;
      });
      if (!valid) return;
      const btn = document.getElementById('__qam-ok');
      if(btn){ btn.disabled = true; btn.textContent = '…'; }
      try { await onSubmit(data); close(); }
      catch(e) { if(btn){ btn.disabled = false; btn.textContent = 'Dodaj'; } if(window.toast) window.toast('Błąd: '+(e.message||e),'warn'); }
    };
  }

  /* ───────────────────────── hook ───────────────────────── */
  function boot() {
    injectStyles();
    function wrap() {
      if (typeof window.renderPulpitSprawy !== 'function') { setTimeout(wrap, 250); return; }
      if (window.renderPulpitSprawy.__caseBodyWrapped) return;
      const _orig = window.renderPulpitSprawy;
      window.renderPulpitSprawy = function () {
        let r; try { r = _orig.apply(this, arguments); } catch (e) { console.warn('[casebody] orig', e); }
        try { renderCaseBody(); } catch (e) { console.warn('[casebody] render', e); }
        return r;
      };
      window.renderPulpitSprawy.__caseBodyWrapped = true;
    }
    wrap();
    window.renderCaseBody = renderCaseBody;
    window.__showClaudePromptModal = showPromptModal;
    window.__dodajTermin = function() {
      const c = window.CURRENT_CASE; if(!c){ if(window.toast) window.toast('Otwórz sprawę','warn'); return; }
      _quickAddModal('Dodaj termin procesowy', [
        {key:'data', label:'Data', type:'date', required:true},
        {key:'rodzaj', label:'Rodzaj', type:'select', opts:['rozprawa','posiedzenie','pismo','oplata','apelacja','zazalenie','skarga','inne']},
        {key:'opis', label:'Opis', type:'text', required:true, placeholder:'np. Rozprawa przed SR Kraków, sala 14'}
      ], async function(d) {
        const arr = (vaultOf(c).terminy||[]).concat([{id:'t-'+c.folder+'-'+Date.now(),data:d.data,rodzaj:d.rodzaj||'inne',opis:d.opis}]);
        await window.apiMerge(c.id,{terminy:arr}); await window.reloadVault(); renderCaseBody();
        if(window.toast) window.toast('Termin dodany','ok');
      });
    };
    window.__dodajZarz = function() {
      const c = window.CURRENT_CASE; if(!c){ if(window.toast) window.toast('Otwórz sprawę','warn'); return; }
      _quickAddModal('Dodaj zarządzenie', [
        {key:'tytul', label:'Tytuł', type:'text', required:true, placeholder:'Co należy zrobić'},
        {key:'priorytet', label:'Priorytet', type:'select', opts:['wysoki','sredni','niski']},
        {key:'deadline', label:'Termin (opcjonalnie)', type:'date'}
      ], async function(d) {
        const arr = (vaultOf(c).zarzadzenia||[]).concat([{tytul:d.tytul,priorytet:d.priorytet||'sredni',deadline:d.deadline||'',data:_today(),zrodlo:'operator'}]);
        await window.apiMerge(c.id,{zarzadzenia:arr}); await window.reloadVault(); renderCaseBody();
        if(window.toast) window.toast('Zarządzenie dodane','ok');
      });
    };
    window.__dodajNotatka = function() {
      const c = window.CURRENT_CASE; if(!c){ if(window.toast) window.toast('Otwórz sprawę','warn'); return; }
      _quickAddModal('Dodaj notatkę', [
        {key:'tresc', label:'Treść notatki', type:'textarea', required:true, placeholder:'Wpisz notatkę…'}
      ], async function(d) {
        const rawN = vaultOf(c).notatki_sprawy || vaultOf(c).notatki;
        const arr = (Array.isArray(rawN)?rawN:(typeof rawN==='string'&&rawN.trim()?[{tresc:rawN,data:''}]:[])).concat([{tresc:d.tresc,data:_today(),zrodlo:'operator'}]);
        await window.apiMerge(c.id,{notatki_sprawy:arr}); await window.reloadVault(); renderCaseBody();
        if(window.toast) window.toast('Notatka dodana','ok');
      });
    };
    window.__dodajPrzyp = function() {
      const c = window.CURRENT_CASE; if(!c){ if(window.toast) window.toast('Otwórz sprawę','warn'); return; }
      _quickAddModal('Dodaj przypomnienie', [
        {key:'kiedy', label:'Data przypomnienia', type:'date', required:true},
        {key:'tytul', label:'Treść', type:'text', required:true, placeholder:'np. Przygotować pismo przed rozprawą'}
      ], async function(d) {
        const arr = (vaultOf(c).przypomnienia||[]).concat([{kiedy:d.kiedy,tytul:d.tytul,zrodlo:'operator'}]);
        await window.apiMerge(c.id,{przypomnienia:arr}); await window.reloadVault(); renderCaseBody();
        if(window.toast) window.toast('Przypomnienie dodane','ok');
      });
    };
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
})();

/* ══════════════════════════════════════════════════════════════════════
   N7 — PULPIT 17 SEKCJI vault 2.2 (Dok.2 §6.2 wireframe, MASTER §6.3)
   ----------------------------------------------------------------------
   Render WSZYSTKICH 16 sekcji merytorycznych vault 2.2 (+ meta jako baner
   wersji) w trzech stanach każda (Dok.2 §7.3):
     • WYPEŁNIONA      — sekcja ma dane → karta z podglądem.
     • W TOKU          — brak danych, ale jest zlecenie w kolejce (push jeszcze
                          nie przyszedł) → spinner ▰▰▱.
     • DO UZUPEŁNIENIA — meta.sekcje_status[<sekcja>].wymaga_uzupelnienia===true
                          → szara karta + JEDEN CTA (Dok.2 §7.1).
   Światła terminów (Dok.2 §6.1): dni_pozostalo ≤3 czerwony / ≤7 żółty /
     >7 zielony / wymaga_uzupelnienia szary.
   ADDYTYWNE: NIE rusza istniejących paneli (renderStanSprawy / ps-przebieg /
   ps-ustalenia / ps-najbl-terminy / Zarządzenia / Notatki). Montuje się w
   osobnym kontenerze #ps-vault22 (DanacoHub.redesign.html). Render wyzwalany
   przez owinięcie window.renderCaseBody.
   ══════════════════════════════════════════════════════════════════════ */
(function () {
  'use strict';
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, m => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[m])); }
  function dniOf(d) { if (!d) return null; if (!window.__locD) return null; const t = window.__locD(d); if (isNaN(t)) return null; const now = new Date(); now.setHours(0, 0, 0, 0); t.setHours(0, 0, 0, 0); return Math.round((t - now) / 86400000); }
  function fmtDate(d) { return d ? window.__danacoData.sformatuj(d) : ''; }

  /* ── Czy wartość niesie REALNĄ treść (rekurencyjnie; lustro _ma_tresc
        z index_sprawy.py). Pusty scaffold {tytul:'',norma:''}, [], {} = brak.
        Współdzielone przez maDane (badge) i podgladSekcji (treść karty) — inaczej
        karta uznawała pustą sekcję 2.2 za „obecną" (!=null) i nie sięgała do
        pól płaskich (sek.flat = natywne klucze silnika), pokazując „—" mimo
        danych w kalendarium/armata_glowna/ryzyka/przepisy_bazowe itd. ── */
  function niepuste(v) {
    if (v == null) return false;
    if (typeof v === 'string') {
      const s = v.trim();
      return s !== '' && s !== 'pending' && s !== '—' && s !== '— do uzupełnienia';
    }
    if (typeof v === 'number' || typeof v === 'boolean') return true;
    if (Array.isArray(v)) return v.some(niepuste);
    if (typeof v === 'object') {
      for (const k in v) {
        if (!Object.prototype.hasOwnProperty.call(v, k)) continue;
        if (k === 'status' || k.charAt(0) === '_') continue;
        if (niepuste(v[k])) return true;
      }
      return false;
    }
    return true;
  }

  /* ── Klasyfikator: czy wpis osi to nota WEWNĘTRZNA (orkiestracja/analiza),
        a nie zdarzenie PROCESOWE. Okno Chronologia/Przebieg = oś PROCESOWA
        (sądowa); noty „re-analiza/regeneracja/prognoza 0,xx" należą do Historii
        (log zmian), nie do osi sprawy. Wzorzec WĄSKI — realne zdarzenia
        procesowe (wniesienie/wyrok/doręczenie/rozprawa/apelacja) nie pasują. ── */
  function _jestOpsWewn(txt) {
    return /re-?analiz|regeneracj|prognoza\s*0[.,]\d|orkiestr|sterowanie wewn/i.test(String(txt || ''));
  }

  /* ── Artefakty: NAJNOWSZA wersja per typ. Lista vault.artefakty kumuluje
        wszystkie wersje (analiza_v2..v13) ORAZ martwe rekordy ze starej nazwy
        folderu (po migracji sygnaturowej) — przez co panel pokazywał pierwsze 4
        (czyli martwe/stare) i memorandum wyglądało na „nieutworzone". Bierzemy
        rekord o NAJWYŻSZYM numerze wersji (z nazwy pliku _vN lub pola wersja). ── */
  function _artefaktyAktualne(arr) {
    if (!Array.isArray(arr)) return [];
    const wer = a => {
      const s = String((a && (a.sciezka || a.path)) || '');
      const m = s.match(/_v(\d+)\b/i); if (m) return parseInt(m[1], 10);
      const w = a && a.wersja; return (typeof w === 'number') ? w : (parseInt(w, 10) || 0);
    };
    const best = new Map();
    for (const a of arr) {
      if (!a || typeof a !== 'object') continue;
      const t = a.typ || a.artefakt_id || a.nazwa || 'artefakt';
      const cur = best.get(t);
      if (!cur || wer(a) >= wer(cur)) best.set(t, a);
    }
    return [...best.values()];
  }

  /* ── Światło terminu wg progów Dok.2 §6.1 ── */
  function swiatloKlasa(d, szary) {
    if (szary || d == null) return 'v22-light-gray';
    if (d <= 3) return 'v22-light-red';
    if (d <= 7) return 'v22-light-amber';
    return 'v22-light-green';
  }

  /* ── Definicja 16 sekcji merytorycznych vault 2.2 (kolejność = MASTER §6.3).
        label — nagłówek karty; cta — pojedyncze wezwanie w stanie placeholder
        (Dok.2 §7.1); flat — pola płaskie POLA_SYNC zasilające sekcję, gdy sekcja
        nie istnieje wprost (lustro POLA_SYNC_DO_SEKCJI_2_2 z skrzynka.py). ── */
  const SEK_2_2 = [
    { key: 'ewidencja',           label: 'Ewidencja',   ic: 'file',  cta: 'Uzupełnij strony i WPS',          flat: ['opis_pulpit'] },
    { key: 'terminy',             label: 'Terminy',     ic: 'clock', cta: 'Zarejestruj termin',              flat: ['terminy'], terminy: true },
    { key: 'chronologia',         label: 'Chronologia', ic: 'activity', cta: 'Odtwórz oś czasu',             flat: ['kalendarium'] },
    { key: 'akta',                label: 'Akta',        ic: 'file',  cta: 'Wczytaj akta',                    flat: ['streszczenia'] },
    { key: 'briefing',            label: 'Briefing',    ic: 'sparkles', cta: 'Zleć strategię',          flat: ['armata_glowna', 'armata_zapasowa', 'synteza_strategiczna', 'subsumpcja_kotwice', 'kandydaci_armaty', 'warianty_pvp'] },
    { key: 'lex',                 label: 'LEX',         ic: 'scale', cta: 'Zleć analizę prawną',        flat: ['linie_orzecznicze', 'przepisy_bazowe', 'orzecznictwo', 'lex_trace'] },
    { key: 'dowody',              label: 'Dowody',      ic: 'check', cta: 'Mapa dowodowa do uzupełnienia',   flat: ['dowody'] },
    { key: 'ryzyko',              label: 'Ryzyko',      ic: 'alert', cta: 'Zleć macierz ryzyk',         flat: ['ryzyka', 'kontrargumenty'] },
    { key: 'prognoza_scenariusze', label: 'Prognoza',   ic: 'activity', cta: 'Zleć prognozę',           flat: ['scoring'] },
    { key: 'ugoda',               label: 'Ugoda',       ic: 'scale', cta: 'Zleć widełki ugodowe',       flat: [] },
    { key: 'koszty',              label: 'Koszty',      ic: 'file',  cta: 'Kosztorys do uzupełnienia',       flat: [] },
    { key: 'watki',               label: 'Wątki',       ic: 'activity', cta: 'Brak wątków wpadkowych',        flat: [] },
    { key: 'artefakty',           label: 'Artefakty',   ic: 'file',  cta: 'Brak pism',                       flat: ['artefakty'] },
    { key: 'czat_historia',       label: 'Czat',        ic: 'sparkles', cta: 'Rozpocznij rozmowę z Danaco Chat', flat: [] },
    { key: 'notatki_operatora',   label: 'Notatki',     ic: 'edit',  cta: 'Dodaj notatkę',                   flat: ['notatki_sprawy'] },
  ];

  function vaultOf(c) { try { return (window.__VAULT_BY_FOLDER || {})[c.folder] || c._vault_raw || {}; } catch (e) { return c._vault_raw || {}; } }

  /* ── Czy w kolejce MCP jest zlecenie dla tej sprawy (stan „w toku")? ── */
  let _v22Pending = false;
  async function odswiezPending(c) {
    try {
      const API = window.__DANACO_API_BASE__ || location.origin;
      const r = await fetch(API + '/api/inbox-mcp', { cache: 'no-store' });
      if (!r.ok) return;
      const d = await r.json();
      const ref = c && (c.folder || c.id || c.sygnatura);
      _v22Pending = (d.items || []).some(it =>
        /^(NOWE|PRZETWARZANE)$/i.test(String(it.status || '')) &&
        (!ref || it.case_folder === ref || it.case_id === ref || it.sygnatura === c.sygnatura));
      const root = document.getElementById('ps-vault22');
      if (root && window.CURRENT_CASE) renderVault22();
    } catch (e) { /* cicho — pending to tylko sygnał „w toku", nie krytyczne */ }
  }

  /* ── Czy sekcja jest zasilona danymi? (sekcja wprost LUB płaskie pola POLA_SYNC) ── */
  function maDane(vc, sek) {
    // REKURENCYJNE sprawdzenie TREŚCI (lustro _ma_tresc z index_sprawy.py;
    // wspólny helper `niepuste` u góry modułu) — scaffold {tytul:'',norma:''}
    // nie jest „danymi". (W-formularze-6 — warstwa render HUB.)
    if (niepuste(vc[sek.key])) return true;
    return (sek.flat || []).some(p => niepuste(vc[p]));
  }

  /* ── Flaga wymaga_uzupelnienia: PREFERUJ kanon backendu
        (meta.sekcje_status[sek].wymaga_uzupelnienia — zapisuje stempel_2_2),
        FALLBACK: policz z obecności danych. ── */
  function wymagaUzup(vc, sek) {
    const ss = (vc.meta && vc.meta.sekcje_status) || {};
    const rec = ss[sek.key];
    if (rec && typeof rec.wymaga_uzupelnienia === 'boolean') return rec.wymaga_uzupelnienia;
    return !maDane(vc, sek);
  }

  /* ── Krótki podgląd treści sekcji wypełnionej (różny per typ) ── */
  function podgladSekcji(vc, sek) {
    // Źródło treści: sekcja 2.2 wprost GDY niesie treść, inaczej fallback do
    // pól płaskich (sek.flat = natywne klucze silnika). Test przez `niepuste`,
    // nie `!=null` — pusta sekcja {}/[] jest != null i blokowała fallback,
    // przez co karta pokazywała „—" mimo danych w kalendarium/armata_glowna/itd.
    const v = niepuste(vc[sek.key]) ? vc[sek.key]
      : (sek.flat || []).map(p => vc[p]).find(x => niepuste(x));

    if (sek.key === 'chronologia' && Array.isArray(v)) {
      // Panel Chronologia = oś PROCESOWA — odfiltruj noty wewnętrzne (Historia).
      const proc = v.filter(x => !_jestOpsWewn(x && (x.zdarzenie || x.nazwa || x.opis || x.tytul) || x));
      if (!proc.length) return '<div class="v22-muted">—</div>';
      return proc.slice(0, 4).map(x => '<div class="v22-li">• ' + esc(
        (x && (x.zdarzenie || x.opis || x.nazwa || x.tytul)) || String(x)).slice(0, 110) + '</div>').join('');
    }
    if (sek.key === 'terminy') {
      const arr = Array.isArray(vc.terminy) ? vc.terminy : [];
      const rows = arr.map(t => ({ opis: t.nazwa || t.opis || 'Termin', d: dniOf(t.data || t.date) }))
        .filter(t => t.d != null).sort((a, b) => a.d - b.d).slice(0, 4);
      if (!rows.length) return '<div class="v22-muted">Termin zarejestrowany (bez aktywnej daty).</div>';
      return rows.map(t => {
        const txt = t.d < 0 ? Math.abs(t.d) + ' dni po' : t.d === 0 ? 'DZIŚ' : 'za ' + t.d + ' dni';
        return '<div class="v22-term"><span class="v22-light ' + swiatloKlasa(t.d, false) + '"></span>' +
          '<span class="v22-term-opis">' + esc(t.opis) + '</span><span class="v22-term-d">' + txt + '</span></div>';
      }).join('');
    }
    if (sek.key === 'artefakty') {
      const arr = _artefaktyAktualne(v);   // najnowsza wersja per typ (bez martwych/duplikatów)
      if (!arr.length) return '<div class="v22-muted">—</div>';
      return arr.slice(0, 6).map(a =>
        '<div class="v22-li">📄 ' + esc(a.typ || a.artefakt_id || a.nazwa || 'artefakt') +
        (a.werdykt_gate ? ' <span class="v22-tag">' + esc(a.werdykt_gate) + '</span>' : '') + '</div>').join('');
    }
    if (sek.key === 'ewidencja' && v && typeof v === 'object' && !Array.isArray(v)) {
      // Czytelny baner zamiast surowego JSON (sygnatury/strona/organy/przedmioty).
      const pole = (a) => Array.isArray(a) && a[0] ? (a[0].nazwa || a[0].wartosc || a[0].organ || '')
        : (a && typeof a === 'object' ? (a.nazwa || a.wartosc || a.organ || '') : (a || ''));
      const L = [];
      const pow = pole(v.strona), poz = pole(v.strona_przeciwna), org = pole(v.organy), prz = pole(v.przedmioty);
      if (pow) L.push('<div class="v22-li"><span class="v22-k">Powód:</span> ' + esc(pow) + '</div>');
      if (poz) L.push('<div class="v22-li"><span class="v22-k">Strona przeciwna:</span> ' + esc(poz) + '</div>');
      if (org) L.push('<div class="v22-li"><span class="v22-k">Organ:</span> ' + esc(String(org).slice(0, 80)) + '</div>');
      if (prz) L.push('<div class="v22-li"><span class="v22-k">Przedmiot:</span> ' + esc(String(prz).slice(0, 90)) + '</div>');
      if (L.length) return L.join('');
    }
    if (sek.key === 'prognoza_scenariusze' && v && typeof v === 'object') {
      // Czytelnie: szanse wygranej + metoda; bez technicznych pól (źródła/prowenancja/rozkład).
      const sc = (v.p_wygranej != null) ? v : (v.scoring || {});
      const p = sc.p_wygranej;
      const L = [];
      if (typeof p === 'number') L.push('<div class="v22-li"><span class="v22-k">Szanse wygranej:</span> <b>' + Math.round(p * 100) + '%</b></div>');
      if (sc.metoda) L.push('<div class="v22-li"><span class="v22-k">Metoda:</span> ' + esc(String(sc.metoda).slice(0, 70)) + '</div>');
      if (L.length) return L.join('');
    }
    if (Array.isArray(v)) {
      if (!v.length) return '<div class="v22-muted">—</div>';
      return v.slice(0, 4).map(x => '<div class="v22-li">• ' + esc(
        typeof x === 'string' ? x : (x.tytul || x.opis || x.nazwa || x.tresc
          || x.zdarzenie || x.norma || x.teza || x.przepis || x.sygnatura
          || x.ryzyko || x.tytul_linii || JSON.stringify(x).slice(0, 80))
      ).slice(0, 110) + '</div>').join('');
    }
    if (v && typeof v === 'object') {
      const keys = Object.keys(v).filter(k => v[k] != null && v[k] !== '').slice(0, 5);
      if (!keys.length) return '<div class="v22-muted">—</div>';
      return keys.map(k => '<div class="v22-li"><span class="v22-k">' + esc(k) + ':</span> ' +
        esc(String(typeof v[k] === 'object' ? JSON.stringify(v[k]) : v[k]).slice(0, 90)) + '</div>').join('');
    }
    if (v != null && v !== '') return '<div class="v22-li">' + esc(String(v).slice(0, 220)) + '</div>';
    return '<div class="v22-muted">—</div>';
  }

  /* ── CTA placeholderów → akcja (zlecenie do mostu / zakładka) ── */
  function ctaAkcja(sek) {
    const presety = {
      briefing: "window.openSzablonModal?openSzablonModal('pelna_synteza'):0",
      lex: "window.openSzablonModal?openSzablonModal('analiza_prawna'):0",
      ryzyko: "window.openSzablonModal?openSzablonModal('analiza_prawna'):0",
      prognoza_scenariusze: "window.openSzablonModal?openSzablonModal('pelna_synteza'):0",
      ugoda: "window.openSzablonModal?openSzablonModal('pelna_synteza'):0",
      ewidencja: "window.openMetadaneClaude&&openMetadaneClaude()",
      akta: "switchCaseTab('akta')",
      chronologia: "switchCaseTab('akta')",
      terminy: "window.__dodajTermin&&__dodajTermin()",
      koszty: "window.openSzablonModal?openSzablonModal('pelna_synteza'):0",
      watki: "switchCaseTab('akta')",
      dowody: "window.openSzablonModal?openSzablonModal('analiza_prawna'):0",
      artefakty: "switchCaseTab('pisma-sprawy')",
      czat_historia: "window.__danacoChatFocus&&__danacoChatFocus()",
      notatki_operatora: "window.__dodajNotatka&&__dodajNotatka()",
    };
    return presety[sek.key] || "0";
  }

  function IC(name) {
    const P = {
      file: '<path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/>',
      clock: '<circle cx="12" cy="12" r="9"/><polyline points="12 7 12 12 15 14"/>',
      activity: '<polyline points="22 12 18 12 15 21 9 3 6 12 2 12"/>',
      check: '<polyline points="20 6 9 17 4 12"/>',
      alert: '<path d="M10.29 3.86 1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z"/><line x1="12" y1="9" x2="12" y2="13"/><line x1="12" y1="17" x2="12.01" y2="17"/>',
      scale: '<path d="M12 3v18"/><path d="M5 7h14"/><path d="M5 7l-3 6h6l-3-6z"/><path d="M19 7l-3 6h6l-3-6z"/>',
      sparkles: '<path d="M12 3l1.9 5.1L19 10l-5.1 1.9L12 17l-1.9-5.1L5 10l5.1-1.9z"/>',
      edit: '<path d="M12 20h9"/><path d="M16.5 3.5a2.12 2.12 0 0 1 3 3L7 19l-4 1 1-4 12.5-12.5z"/>',
    };
    return '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round">' + (P[name] || P.activity) + '</svg>';
  }

  function injectStyles() {
    if (document.getElementById('v22-css')) return;
    const s = document.createElement('style'); s.id = 'v22-css';
    s.textContent = `
      #ps-vault22{margin-top:22px}
      #ps-vault22 .v22-head{display:flex;align-items:center;gap:12px;margin:0 2px 14px;font:600 var(--dn-fs-xs)/1 var(--ff);text-transform:uppercase;letter-spacing:2px;color:var(--text-4)}
      #ps-vault22 .v22-head::after{content:'';flex:1;height:1px;background:linear-gradient(90deg,var(--border),transparent)}
      #ps-vault22 .v22-meta{font:500 var(--dn-fs-xs) var(--ff);color:var(--text-3);background:var(--gold-ghost);border:1px solid var(--border-subtle);border-radius:var(--dn-r-xl);padding:3px 10px;text-transform:none;letter-spacing:0}
      #ps-vault22 .v22-grid{display:grid;grid-template-columns:repeat(4,1fr);gap:14px}
      @media(max-width:1280px){#ps-vault22 .v22-grid{grid-template-columns:repeat(2,1fr)}}
      @media(max-width:680px){#ps-vault22 .v22-grid{grid-template-columns:1fr}}
      #ps-vault22 .v22-card{background:var(--card);border:1px solid var(--border-subtle);border-radius:var(--dn-r-md);box-shadow:var(--sh-1);overflow:hidden;display:flex;flex-direction:column;min-height:120px}
      #ps-vault22 .v22-card.ghost{background:var(--surface);border-style:dashed;box-shadow:none}
      #ps-vault22 .v22-card-h{display:flex;align-items:center;gap:8px;padding:11px 14px;border-bottom:1px solid var(--border-subtle)}
      #ps-vault22 .v22-card.ghost .v22-card-h{border-bottom-color:transparent}
      #ps-vault22 .v22-card-h svg{width:15px;height:15px;stroke:var(--text-3);flex-shrink:0}
      #ps-vault22 .v22-card.full .v22-card-h svg{stroke:var(--gold-dark)}
      #ps-vault22 .v22-title{font:600 var(--dn-fs-sm) var(--ff);color:var(--text);flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
      #ps-vault22 .v22-state{font:600 var(--dn-fs-xs) var(--ff);text-transform:uppercase;letter-spacing:.06em;padding:3px 7px;border-radius:var(--dn-r-xl);white-space:nowrap}
      #ps-vault22 .v22-state.s-full{background:rgba(74,122,96,.12);color:var(--green)}
      #ps-vault22 .v22-state.s-prog{background:rgba(74,112,144,.12);color:var(--steel)}
      #ps-vault22 .v22-state.s-ghost{background:rgba(0,0,0,.05);color:var(--text-4)}
      #ps-vault22 .v22-body{flex:1;padding:11px 14px;font:400 var(--dn-fs-sm)/1.5 var(--ff);color:var(--text-2);overflow:auto;max-height:180px}
      #ps-vault22 .v22-li{margin:2px 0;overflow:hidden;text-overflow:ellipsis}
      #ps-vault22 .v22-li .v22-k{color:var(--text-4);font-weight:500}
      #ps-vault22 .v22-muted{color:var(--text-4)}
      #ps-vault22 .v22-tag{font:600 var(--dn-fs-xs) var(--ff);background:var(--gold-ghost);color:var(--gold-dark);padding:1px 6px;border-radius:var(--dn-r-xs)}
      #ps-vault22 .v22-term{display:flex;align-items:center;gap:8px;margin:4px 0}
      #ps-vault22 .v22-term-opis{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
      #ps-vault22 .v22-term-d{font:600 var(--dn-fs-xs) var(--ff);color:var(--text-3);font-variant-numeric:tabular-nums;white-space:nowrap}
      #ps-vault22 .v22-light{width:9px;height:9px;border-radius:50%;flex-shrink:0}
      #ps-vault22 .v22-light-red{background:var(--error,#C03030)}
      #ps-vault22 .v22-light-amber{background:var(--warning,#7A5F1F)}
      #ps-vault22 .v22-light-green{background:var(--success,#2D6B4E)}
      #ps-vault22 .v22-light-gray{background:var(--text-ghost,#b9b4a8)}
      #ps-vault22 .v22-ph{flex:1;display:flex;flex-direction:column;align-items:flex-start;justify-content:center;gap:10px;padding:14px;color:var(--text-4)}
      #ps-vault22 .v22-ph-txt{font:400 var(--dn-fs-sm)/1.45 var(--ff)}
      #ps-vault22 .v22-cta{font:600 var(--dn-fs-sm) var(--ff);color:var(--gold-dark);background:var(--gold-ghost);border:1px solid rgba(150,118,42,.22);border-radius:var(--dn-r-sm);padding:7px 13px;cursor:pointer;transition: background-color .14s, border-color .14s, color .14s, box-shadow .14s, opacity .14s, transform .14s, filter .14s}
      #ps-vault22 .v22-cta:hover{background:var(--card);border-color:var(--gold)}
      #ps-vault22 .v22-prog{display:flex;align-items:center;gap:9px;padding:16px 14px;color:var(--steel);font:500 var(--dn-fs-sm) var(--ff)}
      #ps-vault22 .v22-bars{display:inline-flex;gap:3px}
      #ps-vault22 .v22-bars i{width:6px;height:14px;border-radius:var(--dn-r-xs);background:rgba(74,112,144,.25);animation:v22pulse 1.1s infinite}
      #ps-vault22 .v22-bars i:nth-child(2){animation-delay:.18s}
      #ps-vault22 .v22-bars i:nth-child(3){animation-delay:.36s}
      @keyframes v22pulse{0%,100%{background:rgba(74,112,144,.22)}50%{background:var(--steel)}}
    `;
    document.head.appendChild(s);
  }

  function renderVault22() {
    const c = window.CURRENT_CASE;
    const root = document.getElementById('ps-vault22');
    if (!c || !root) return;
    injectStyles();
    const vc = vaultOf(c);
    const meta = vc.meta || {};
    const ver = (typeof meta.wersja !== 'undefined') ? (' · wersja ' + meta.wersja) : '';
    const stan = meta.stan ? (' · ' + esc(meta.stan)) : '';
    const schema = meta.schema_wersja || (vc.api_version === '4' ? '2.2' : '');

    const cards = SEK_2_2.map(sek => {
      const ghost = wymagaUzup(vc, sek);
      const dane = maDane(vc, sek);
      // Stan: WYPEŁNIONA (dane) → W TOKU (placeholder + zlecenie w kolejce) → DO UZUPEŁNIENIA.
      let stanKl, stanLbl, body, klasa;
      if (dane && !ghost) {
        klasa = 'full'; stanKl = 's-full'; stanLbl = 'wypełniona';
        body = '<div class="v22-body">' + podgladSekcji(vc, sek) + '</div>';
      } else if (_v22Pending) {
        klasa = 'prog'; stanKl = 's-prog'; stanLbl = 'w toku';
        body = '<div class="v22-prog"><span class="v22-bars"><i></i><i></i><i></i></span>Analiza w toku — czeka na wynik silnika…</div>';
      } else {
        klasa = 'ghost'; stanKl = 's-ghost'; stanLbl = 'do uzupełnienia';
        body = '<div class="v22-ph"><div class="v22-ph-txt">' + esc(sek.cta) + '</div>' +
          '<button class="v22-cta" onclick="' + ctaAkcja(sek) + '">' + esc(sek.cta) + ' →</button></div>';
      }
      return '<div class="v22-card ' + klasa + '">' +
        '<div class="v22-card-h">' + IC(sek.ic) +
        '<span class="v22-title">' + esc(sek.label) + '</span>' +
        '<span class="v22-state ' + stanKl + '">' + stanLbl + '</span></div>' +
        body + '</div>';
    }).join('');

    root.innerHTML =
      '<div class="v22-head">Sekcje sprawy (vault ' + (schema || '2.2') + ')' +
      (schema ? '<span class="v22-meta">schema ' + esc(schema) + ver + stan + '</span>' : '') +
      '</div><div class="v22-grid">' + cards + '</div>';
  }
  window.renderVault22 = renderVault22;

  function boot() {
    function wrap() {
      if (typeof window.renderCaseBody !== 'function') { setTimeout(wrap, 250); return; }
      if (window.renderCaseBody.__v22Wrapped) return;
      const _orig = window.renderCaseBody;
      window.renderCaseBody = function () {
        let r; try { r = _orig.apply(this, arguments); } catch (e) { console.warn('[v22] orig', e); }
        try { renderVault22(); } catch (e) { console.warn('[v22] render', e); }
        try { if (window.CURRENT_CASE) odswiezPending(window.CURRENT_CASE); } catch(e){ window.__danacoUsterka && window.__danacoUsterka(e, 'hub-casebody.redesign.js:1441'); }
        return r;
      };
      window.renderCaseBody.__v22Wrapped = true;
    }
    wrap();
    // Odśwież „w toku" gdy kolejka się zmienia (lekki poller, tylko przy otwartej sprawie).
    setInterval(() => { try { const s = document.getElementById('pulpit-sprawy'); if (s && s.classList.contains('active') && window.CURRENT_CASE) odswiezPending(window.CURRENT_CASE); } catch(e){ window.__danacoUsterka && window.__danacoUsterka(e, 'hub-casebody.redesign.js:1448'); } }, 20000);
    console.debug('[DANACO Pulpit sprawy · 17 sekcji vault 2.2 (N7)] gotowy');
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
})();
/* ══════════════════════════════════════════════════════════════════════
   ETAP 7 — KARTA „PAMIĘĆ SPRAWY" (pulpit sprawy)
   ----------------------------------------------------------------------
   Addytywny moduł: własny kontener (#ps-pamiec-wrap) wpinany ZA #ps-vault22,
   własna funkcja renderująca wywoływana PO istniejącym renderPulpitSprawy
   (dodatkowe owinięcie — nie przebudowujemy istniejących sekcji).
   Źródło: GET /api/pamiec/sprawa/<folder bieżącej sprawy> — katalog _pamiec
   tworzy równolegle inny moduł, więc pusty stan jest normalny.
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
    if (document.getElementById('danaco-pamiec-sprawy-css')) return;
    const s = document.createElement('style'); s.id = 'danaco-pamiec-sprawy-css';
    s.textContent = `
      .pams-row{display:flex;justify-content:space-between;gap:12px;padding:9px 22px;border-bottom:1px solid var(--border,#E5E1D8);font:400 var(--dn-fs-base)/1.45 var(--ff,Inter,system-ui)}
      .pams-row:last-of-type{border-bottom:0}
      .pams-tyt{color:var(--text);font-weight:500;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
      .pams-kiedy{color:var(--text-3);white-space:nowrap;font-size:var(--dn-fs-sm)}
      .pams-sub{padding:10px 22px 4px;font:600 var(--dn-fs-xs)/1 var(--ff,Inter,system-ui);letter-spacing:.09em;text-transform:uppercase;color:var(--gold-dark,#8A7A58);border-top:1px solid var(--border,#E5E1D8)}
      .pams-dz{display:flex;gap:10px;align-items:baseline;padding:6px 22px;font:400 var(--dn-fs-sm)/1.4 var(--ff-m,'JetBrains Mono',monospace);color:var(--text-2);flex-wrap:wrap}
      .pams-dz .m{color:var(--gold-dark,#8A7A58);font-weight:600}
      .pams-dz .t{color:var(--text-3)}
      .pams-pusty{padding:20px 22px;color:var(--text-3);font:400 var(--dn-fs-base)/1.5 var(--ff,Inter,system-ui);text-align:center}
    `;
    document.head.appendChild(s);
  }
  async function renderPamiecSprawy() {
    const c = window.CURRENT_CASE;
    const kotwica = document.getElementById('ps-vault22');
    if (!kotwica) return;
    injectStyles();
    let host = document.getElementById('ps-pamiec-wrap');
    if (!host) {
      host = document.createElement('div');
      host.id = 'ps-pamiec-wrap';
      host.style.marginTop = '18px';
      host.innerHTML = '<div class="card"><div class="card-head"><div class="card-title">Pamięć sprawy <span class="ct-cnt" id="ps-pamiec-cnt">0</span></div></div>'
        + '<div class="card-body" style="padding:0" id="ps-pamiec-body"><div class="pams-pusty">Ładowanie…</div></div></div>';
      kotwica.insertAdjacentElement('afterend', host);
    }
    const body = document.getElementById('ps-pamiec-body');
    const cnt = document.getElementById('ps-pamiec-cnt');
    if (!body) return;
    const folder = c && c.folder;
    if (!folder) { if (cnt) cnt.textContent = '0'; body.innerHTML = '<div class="pams-pusty">Brak kontekstu sprawy</div>'; return; }
    let dane = null;
    try { const r = await fetch(API + '/api/pamiec/sprawa/' + encodeURIComponent(folder), { cache: 'no-store' }); if (r.ok) dane = await r.json(); } catch(e){ window.__danacoUsterka && window.__danacoUsterka(e, 'hub-casebody.redesign.js:1513'); }
    const wpisy = (dane && dane.wpisy) || [];
    const dziennik = (dane && dane.dziennik) || [];
    if (cnt) cnt.textContent = wpisy.length;
    let h = '';
    if (!wpisy.length) h += '<div class="pams-pusty">Pamięć sprawy pusta — modele nie zapisały jeszcze żadnych faktów</div>';
    else h += wpisy.slice(0, 5).map(w => `<div class="pams-row" title="${esc(w.zajawka)}"><span class="pams-tyt">${esc(w.tytul)}</span><span class="pams-kiedy">${esc(wzgledny(w.mtime_iso, w.mtime))}</span></div>`).join('');
    h += '<div class="pams-sub">Ostatnie interakcje w sprawie</div>';
    if (!dziennik.length) h += '<div class="pams-pusty" style="padding:12px 22px">Brak wpisów w dzienniku interakcji sprawy</div>';
    else h += dziennik.slice(0, 6).map(d => {
      const n = Array.isArray(d.pliki_pamieci_zmienione) ? d.pliki_pamieci_zmienione.length : 0;
      const zapis = n ? ('zapisano ' + n + ' pl.') : 'bez zapisu';
      return `<div class="pams-dz"><span class="t">${esc(wzgledny(d.czas))}</span><span>${esc(d.tryb || '—')}</span><span class="m">${esc(d.model || '—')}</span><span class="t">${esc(zapis)}</span></div>`;
    }).join('');
    body.innerHTML = h;
  }
  window.__renderPamiecSprawy = renderPamiecSprawy;
  (function hook() {
    if (typeof window.renderPulpitSprawy !== 'function') { setTimeout(hook, 300); return; }
    if (window.renderPulpitSprawy.__pamiecSprawyWrapped) return;
    const _orig = window.renderPulpitSprawy;
    window.renderPulpitSprawy = function () {
      let r; try { r = _orig.apply(this, arguments); } catch (e) { console.warn('[pamiec-sprawy] orig', e); }
      try { renderPamiecSprawy(); } catch (e) { console.warn('[pamiec-sprawy]', e); }
      return r;
    };
    window.renderPulpitSprawy.__pamiecSprawyWrapped = true;
  })();
  console.debug('[DANACO Pamięć sprawy · ETAP 7] gotowy');
})();
