// Copyright (c) 2026 Danaco Official | Danaco Holding Group Sp. z o.o. All rights reserved.
// Use is subject to license terms: see the LICENSE file or https://www.danaco-group.pl
// https://github.com/DanacoOfficial | support@danaco-group.pl
/* ═════════════════════════════════════════════════════════════
   DANACO HUB — Bootstrap LIVE v3 (Danaco HUB · Katalog spraw)
   ═════════════════════════════════════════════════════════════ */

function __cleanField(v){
  if(!v) return null;
  const s = String(v).trim();
  if(s.length < 5) return null;
  if(!/[A-ZŚŁŻĆŃÓ]/.test(s)) return null;
  return s;
}

function __danacoBanner(text, color, autoHide){
  let el = document.getElementById('__danaco_banner');
  if(!el){
    el = document.createElement('div');
    el.id = '__danaco_banner';
    el.style.cssText = 'position:fixed;top:0;left:0;right:0;z-index:calc(var(--dn-warstwa-powiadomienie) + 4);padding:10px 18px;font:600 var(--dn-fs-base)/1.4 system-ui,sans-serif;text-align:center;border-bottom:2px solid #000';
    document.body.appendChild(el);
  }
  el.textContent = text;
  el.style.background = color || '#FFE066';
  el.style.color = 'var(--text)';
  if(autoHide){ setTimeout(()=>{ const b=document.getElementById('__danaco_banner'); if(b) b.remove(); }, autoHide); }
}

function __placeholderHTML(sectionLabel, caseName){
  return `
    <div class="section-label">${sectionLabel}</div>
    <div style="background:var(--gold-ghost);border:1px solid var(--border);border-radius:var(--dn-r-sm);padding:48px 32px;margin:24px 0;text-align:center">
      <div style="font:600 var(--dn-fs-base)/1.4 system-ui,sans-serif;color:var(--gold-dark);margin-bottom:8px;letter-spacing:0.04em;text-transform:uppercase">Brak danych w tej sekcji</div>
      <div style="font:500 var(--dn-fs-xl)/1.4 'Cormorant Garamond',Georgia,serif;color:var(--text);margin-bottom:14px">Sprawa: <em>${caseName||'—'}</em></div>
      <div style="font:400 var(--dn-fs-base)/1.6 system-ui,sans-serif;color:var(--text-2);max-width:540px;margin:0 auto">Sekcja <strong>${sectionLabel}</strong> wypełni się po rozmowie z Claude.ai i imporcie wyniku do aplikacji.</div>
      <div style="font:400 var(--dn-fs-base)/1.6 system-ui,sans-serif;color:var(--text-3);margin-top:18px">W nagłówku sprawy kliknij <strong style="color:var(--gold-dark)">Eksportuj kontekst do Claude.ai</strong>, porozmawiaj o sprawie, potem wklej odpowiedź przez <strong style="color:var(--gold-dark)">Importuj wynik z Claude</strong>.</div>
    </div>`;
}

const __CASE_SECTIONS = [
  ['mapa','Mapa sprawy'],['karta','Karta sprawy'],['etapy','Etapy procesowe'],
  ['powiazania','Powiązania krossdok'],['analiza','Analiza prawna'],['strategia','Strategia A/B/C'],
  ['orzecznictwo','Orzecznictwo'],['pismo','Pismo Studio'],['memorandum','Dossier sprawy'],
  ['audyt','Audyt Gate 0-6'],['historia','Historia procesowa']
];

// ZDEPRECJONOWANE od konsolidacji 8 sub-zakładek Analizy + cleanup demo (#23-#24).
// Funkcja przestała być wywoływana — dedykowane renderery z hub-protokol.js
// (crmRenderMapa, crmRenderKarta, crmRenderAnaliza) odpowiadają za sekcje per-sprawa.
// Pozostałe sekcje (etapy/powiazania/strategia/orzecznictwo/pismo/memorandum/audyt/historia)
// mają w HTML wbudowane empty-states z opisem i przyciskami "Uruchom Agent-X".
//
// HISTORIA: funkcja nadpisywała `innerHTML` każdej sekcji w `__CASE_SECTIONS`,
// kasując strukturyzowane sub-zakładki #analiza, dynamiczne kontenery #mapa-dynamic-container
// i przyciski "Uruchom Claude". W konsekwencji user widział tylko generyczny placeholder
// "Brak danych w tej sekcji" zamiast konsolidacji 8 szablonów.
function __replaceCaseSections(/* caseObj */){
  // No-op. Pozostawione w pliku dla kompatybilności wstecznej (jeśli inny moduł
  // by ją gdzieś wywołał — nie krashujemy).
  return;
}

function __clearPulpitSprawy(caseObj){
  const vc = caseObj && window.__VAULT_BY_FOLDER ? window.__VAULT_BY_FOLDER[caseObj.folder] : null;
  const terminy = (vc && vc.terminy) || [];
  const todos = (vc && vc.todo) || [];
  const dziennik = (vc && vc.dziennik) || [];
  const today = new Date(); today.setHours(0,0,0,0);

  // ── Pipeline → zastąpione realnymi danymi sprawy ──
  const pipe=document.getElementById('ps-pipeline');
  if(pipe){
    const ostatnie = dziennik.slice().sort((a,b)=>(b.data||'').localeCompare(a.data||'')).slice(0,5);
    if(ostatnie.length){
      const TYPY = {
        'pismo_wyslane':'Pismo wysłane','pismo_odebrane':'Doręczenie','rozprawa':'Rozprawa',
        'wokanda_zmiana':'Zmiana wokandy','oplata':'Opłata','wniosek':'Wniosek',
        'wyrok':'Wyrok / postanowienie','apelacja_termin':'Uzasadnienie (start terminu)',
        'konsultacja':'Konsultacja Claude','notatka':'Notatka','inne':'· Inne'
      };
      pipe.innerHTML = '<div style="padding:4px 0">' +
        ostatnie.map(d=>`<div style="display:flex;gap:12px;padding:8px 4px;border-bottom:1px solid var(--border-subtle)"><span style="font:500 var(--dn-fs-sm) JetBrains Mono,monospace;color:var(--text-3);white-space:nowrap">${d.data||'—'}</span><span style="font:500 var(--dn-fs-sm) system-ui;color:var(--gold-dark);min-width:140px">${TYPY[d.typ]||d.typ||'—'}</span><span style="font:400 var(--dn-fs-base) system-ui;color:var(--text)">${(d.opis||'').replace(/[<>&]/g,'')}</span></div>`).join('') +
        '</div>';
    } else {
      pipe.innerHTML='<div style="padding:20px;text-align:center;color:var(--text-4);font:400 var(--dn-fs-base)/1.6 system-ui">Brak wpisów w dzienniku.<br><a onclick="goTab(\'dziennik\');return false" href="#" style="color:var(--gold-dark);font-weight:600">Otwórz dziennik czynności</a></div>';
    }
  }

  // ── Zarządzenia → SKIP ──
  // Renderowanie ps-zarz przeniesione do DanacoHub.html (renderPsZarz IIFE, linia ~4650)
  // z formatowaniem multi-line (white-space:pre-wrap), prefixami priorytetu, meta.
  // Tutaj wcześniej był surowy render todo[] bez \n — zlepiał całą treść w jeden akapit.

  // ── Ostatnio dodane dokumenty → 5 najnowszych z vault.cases[].dokumenty ──
  const docsList = document.getElementById('ps-docs-list');
  if(docsList){
    const dokumenty = (vc && vc.dokumenty) || [];
    const ostatnieDoc = dokumenty.slice().sort((a,b)=>(b.data_modyfikacji||'').localeCompare(a.data_modyfikacji||'')).slice(0,5);
    if(ostatnieDoc.length){
      docsList.innerHTML = ostatnieDoc.map(d=>{
        const ext = (d.ext||'').replace('.','').toUpperCase().slice(0,4);
        const size = d.rozmiar_kb ? (d.rozmiar_kb > 1024 ? (d.rozmiar_kb/1024).toFixed(1)+' MB' : Math.round(d.rozmiar_kb)+' KB') : '';
        return `<div style="display:flex;gap:10px;padding:8px 0;border-bottom:1px solid var(--border-subtle);align-items:center">
          <span style="font:600 var(--dn-fs-xs) JetBrains Mono,monospace;color:var(--gold-dark);background:var(--gold-ghost);padding:3px 6px;border-radius:var(--dn-r-xs);min-width:36px;text-align:center">${(ext||'DOC').replace(/[<>&]/g,'')}</span>
          <span style="flex:1;font:500 var(--dn-fs-sm)/1.4 system-ui;color:var(--text);overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${(d.nazwa||'').replace(/[<>&]/g,'')}</span>
          <span style="font:400 var(--dn-fs-xs) system-ui;color:var(--text-3);white-space:nowrap">${(d.data_modyfikacji||'').slice(0,10)} · ${size}</span>
        </div>`;
      }).join('');
    } else {
      docsList.innerHTML='<div style="padding:20px;text-align:center;color:var(--text-4);font:400 var(--dn-fs-base)/1.6 system-ui">Brak dokumentów w aktach.<br><a onclick="switchCaseTab(\'akta\');return false" href="#" style="color:var(--gold-dark);font-weight:600">Otwórz akta sprawy</a></div>';
    }
  }

  // ── Notatki sprawy → 5 najnowszych z vault.cases[].notatki_sprawy ──
  const ntList = document.getElementById('ps-notatki');
  if(ntList){
    const ntk = (vc && (vc.notatki_sprawy || vc.notatki)) || [];
    const ost = ntk.slice().sort((a,b)=>(b.data||'').localeCompare(a.data||'')).slice(0,5);
    if(ost.length){
      ntList.innerHTML = ost.map(n=>{
        const tresc = (typeof n.tresc === 'string' ? n.tresc : (n.tresc||'')).slice(0,160);
        return `<div style="padding:10px 0;border-bottom:1px solid var(--border-subtle)">
          ${n.tytul ? '<div style="font:600 var(--dn-fs-sm) system-ui;color:var(--text);margin-bottom:3px">'+(n.tytul||'').replace(/[<>&]/g,'')+'</div>' : ''}
          <div style="font:400 var(--dn-fs-sm)/1.5 system-ui;color:var(--text-2)">${(tresc||'').replace(/[<>&]/g,'')}${(typeof n.tresc === 'string' && n.tresc.length > 160) ? '…' : ''}</div>
          <div style="font:400 var(--dn-fs-xs) system-ui;color:var(--text-4);margin-top:3px">${(n.data||'').replace('T',' ').slice(0,16)}</div>
        </div>`;
      }).join('');
    } else {
      ntList.innerHTML='<div style="padding:20px;text-align:center;color:var(--text-4);font:400 var(--dn-fs-base)/1.6 system-ui">Brak notatek dla tej sprawy.<br><a onclick="switchCaseTab(\'notatki-sprawy\');return false" href="#" style="color:var(--gold-dark);font-weight:600">✎ Dodaj notatkę</a></div>';
    }
  }

  // ── Najpilniejsze terminy → z tablicy terminy ──
  const ter=document.getElementById('ps-terms');
  if(ter){
    const przyszle = terminy.filter(t=>{ const d=new Date(t.data||'9999'); return d>=today; })
                            .sort((a,b)=>(a.data||'').localeCompare(b.data||''))
                            .slice(0,5);
    if(przyszle.length){
      ter.innerHTML = przyszle.map(t=>{
        const dni = Math.round((new Date(String(t.data).slice(0,10).replace(/-/g,'/'))-today)/86400000);
        const col = dni<=3?'var(--red)':dni<=7?'var(--red)':dni<=30?'var(--amber)':'var(--text-3)';
        return `<div style="padding:8px 0;border-bottom:1px solid var(--border-subtle)"><div style="font:500 var(--dn-fs-base) system-ui;color:var(--text)">${(t.opis||t.rodzaj||'termin').replace(/[<>&]/g,'')}</div><div style="font:400 var(--dn-fs-xs) system-ui;color:${col};margin-top:2px">${t.data} · ${dni} dni</div></div>`;
      }).join('');
    } else {
      ter.innerHTML='<div style="padding:20px;text-align:center;color:var(--text-4);font:400 var(--dn-fs-base)/1.6 system-ui">Brak terminów dla tej sprawy.<br><a onclick="if(typeof goTab===\'function\')goTab(\'terminy\');return false" href="#" style="color:var(--gold-dark);font-weight:600">Otwórz kalkulator terminów</a></div>';
    }
  }

  // ── KPI: termin krytyczny ──
  const kpiTerm=document.getElementById('ps-term');
  const kpiTermSub=document.getElementById('ps-term-sub');
  const nast = terminy.filter(t=>{ const d=new Date(t.data||'9999'); return d>=today; })
                      .sort((a,b)=>(a.data||'').localeCompare(b.data||''))[0];
  if(nast){
    const dni = Math.round((new Date(String(nast.data).slice(0,10).replace(/-/g,'/'))-today)/86400000);
    if(kpiTerm) kpiTerm.textContent = dni+'d';
    if(kpiTermSub){
      kpiTermSub.textContent = (nast.opis||nast.rodzaj||'termin')+' · '+nast.data;
      kpiTermSub.className = 'kpi-sub '+(dni<=3?'red':dni<=7?'amber':dni<=30?'amber':'green');
    }
  } else {
    if(kpiTerm) kpiTerm.textContent='—';
    if(kpiTermSub){ kpiTermSub.textContent='brak terminów'; kpiTermSub.className='kpi-sub'; }
  }

  // ── KPI: gotowość (otwarte zadania / wszystkie zadania) ──
  const kpiReady=document.getElementById('ps-ready');
  const kpiReadySub=document.getElementById('ps-ready-sub');
  if(todos.length){
    const done = todos.filter(t=>t.zakonczone).length;
    const pct = Math.round(done/todos.length*100);
    if(kpiReady) kpiReady.innerHTML = pct+'<span class="pct">%</span>';
    if(kpiReadySub){
      kpiReadySub.textContent = done+'/'+todos.length+' zadań zrobionych';
      kpiReadySub.className = 'kpi-sub '+(pct>=80?'green':pct>=50?'amber':'red');
    }
  } else {
    if(kpiReady) kpiReady.innerHTML='—';
    if(kpiReadySub){ kpiReadySub.textContent='brak zadań w sprawie'; kpiReadySub.className='kpi-sub'; }
  }

  // ── KPI: etap procesowy → realna wartość bez fałszywego "7 etapów" ──
  const kpiStage=document.getElementById('ps-stage');
  if(kpiStage){
    const etap = (caseObj && caseObj.etap) || '—';
    kpiStage.textContent = etap;
    // Wyczyść też subtitle "/ 7 etapów" jeśli istnieje obok
    const stageSub = kpiStage.nextElementSibling;
    if(stageSub && /\/\s*7\s*etap/.test(stageSub.textContent||'')){
      const ck = caseObj && caseObj.rezim ? caseObj.rezim : '';
      stageSub.textContent = ck ? 'reżim '+ck : '';
    }
  }
}

function __clearPulpitKancelarii(){
  // Banner "Pan Paragraf" — podmień na neutralny lub ukryj
  const banner = document.getElementById('pulpit-banner');
  if(banner) banner.style.display = 'none';
  // Panel "Pilne" — zbuduj z realnych spraw (lub komunikat)
  const urg = document.getElementById('pulpit-urgency');
  if(urg){
    if(typeof CASES !== 'undefined' && CASES.length){
      urg.innerHTML = '<div style="padding:18px;text-align:center;color:var(--text-4);font:400 var(--dn-fs-base)/1.6 system-ui">Brak ustalonych terminów krytycznych.<br><span style="font-size:var(--dn-fs-sm)">Terminy pojawią się po analizie spraw (Etap pipeline).</span></div>';
    } else {
      urg.innerHTML = '<div style="padding:18px;text-align:center;color:var(--text-4);font:400 var(--dn-fs-base)/1.6 system-ui">Brak pilnych pozycji.</div>';
    }
  }
  // Terminarz globalny
  const tl = document.getElementById('terminy-list');
  if(tl) tl.innerHTML = '<div style="padding:24px;text-align:center;color:var(--text-4);font:400 var(--dn-fs-base)/1.6 system-ui">Brak zarejestrowanych terminów.<br><span style="font-size:var(--dn-fs-sm)">Terminy zostaną dodane po analizie akt poszczególnych spraw.</span></div>';
}

function __sanitizeGlobalMock(){
  try {
    const ac = (typeof CURRENT_CASE!=='undefined' && CURRENT_CASE) ? CURRENT_CASE : (typeof CASES!=='undefined'&&CASES.length?CASES[0]:null);
    const nDocs = (typeof DOCS!=='undefined') ? DOCS.length : 0;

    // ── AKTA: nagłówek + meta ──
    const aktaSub = document.getElementById('akta-case-sub');
    if(aktaSub) aktaSub.textContent = nDocs + ' dokumentów w aktach · analiza OCR niewykonana';
    const aktaMeta = document.querySelector('#akta .case-meta');
    if(aktaMeta) aktaMeta.innerHTML =
      '<div><dt>Dokumentów</dt><dd>'+nDocs+'</dd></div>'+
      '<div><dt>Analiza OCR</dt><dd>—</dd></div>'+
      '<div><dt>Ostatnia akt.</dt><dd>'+((ac&&ac.ostatnia_czynnosc)||'—')+'</dd></div>'+
      '<div><dt>Status</dt><dd>nieanalizowane</dd></div>';

    // ── ZARZĄDZENIA (Przybornik): usuń statyczne mock Z-01..Z-04 ──
    document.querySelectorAll('#notatki .note.zarz, #notatki .note.crit').forEach(n=>n.remove());

    // ── ANALITYKA ──
    const an = document.getElementById('analityka');
    if(an && typeof CASES!=='undefined'){
      // Rozkład wg reżimu — przelicz z realnych spraw
      const rez = {};
      CASES.forEach(c=>{ const k=(c.rezim||'—'); rez[k]=(rez[k]||0)+1; });
      // Znajdź kontener "Rozkład wg reżimu" i podmień listę pod nim
      an.querySelectorAll('.an-card-title, .card-title').forEach(t=>{
        const txt=(t.textContent||'').toLowerCase();
        const card = t.closest('.an-card, .card') || t.parentElement && t.parentElement.parentElement;
        if(!card) return;
        if(txt.includes('rozkład')){
          const total=CASES.length||1;
          const rows=Object.entries(rez).sort((a,b)=>b[1]-a[1]).map(([k,v])=>
            '<div class="row between" style="padding:8px 0;border-bottom:1px solid var(--border-subtle,var(--border-subtle))"><span style="font-size:var(--dn-fs-base);color:var(--text-2,var(--text-2))">'+k+'</span><span style="font:600 var(--dn-fs-base) JetBrains Mono,monospace;color:var(--text,var(--text))">'+v+' ('+Math.round(v/total*100)+'%)</span></div>'
          ).join('');
          const body=card.querySelector('.an-card-body, .card-body') || card;
          // zachowaj nagłówek, podmień tylko wiersze
          const head=card.querySelector('.an-card-h, .card-head');
          card.innerHTML='';
          if(head) card.appendChild(head);
          const d=document.createElement('div'); d.innerHTML=rows; card.appendChild(d);
        } else if(txt.includes('ostatnie czynno') || txt.includes('obciążenie') || txt.includes('obciazenie')){
          const body=card.querySelector('.an-card-body, .card-body');
          const target=body||card;
          // zostaw nagłówek jeśli card-head istnieje
          const head=card.querySelector('.an-card-h, .card-head');
          card.innerHTML='';
          if(head) card.appendChild(head);
          const ph=document.createElement('div');
          ph.style.cssText='padding:24px;text-align:center;color:var(--text-4);font:400 var(--dn-fs-sm)/1.6 system-ui';
          ph.textContent='Dane pojawią się po analizie spraw.';
          card.appendChild(ph);
        }
      });
      // Nowo dodane dokumenty — wyczyść jeśli ma mock
      an.querySelectorAll('*').forEach(el=>{
        if(el.children.length===0 && /D-18|Doręczenie wyroku|II K 1329/.test(el.textContent||'')){
          // ostrożnie: tylko liść z mock
        }
      });
    }

    // ── Usuń info-banner "dane sprawy II K 1329/24 (demo)" (scope-banner dynamic) ──
    document.querySelectorAll('.scope-banner.dynamic').forEach(b=>{
      if(/II K 1329|demo/.test(b.textContent||'')) b.remove();
    });

    // ── FAKTY: mock KPI "Materiał operacyjny" ──
    const faktyMeta = document.querySelector('#fakty .case-meta');
    if(faktyMeta) faktyMeta.innerHTML =
      '<div><dt>Fakty bezsporne</dt><dd>0</dd></div>'+
      '<div><dt>Twierdzenia sporne</dt><dd>0</dd></div>'+
      '<div><dt>Okoliczności</dt><dd>0</dd></div>'+
      '<div><dt>Status</dt><dd>nieanalizowane</dd></div>';

    // ── ANALITYKA: górne KPI + nowo dodane ──
    const anDocs = document.getElementById('an-docs');
    if(anDocs){ anDocs.textContent = nDocs; const sub=anDocs.nextElementSibling; if(sub) sub.textContent='w aktach'; }
    const anPisma = document.getElementById('an-pisma');
    if(anPisma){ anPisma.textContent='0'; }
    const anSkut = document.getElementById('an-skutecznosc');
    if(anSkut){ anSkut.innerHTML='—'; }
    // KPI bez id: "Pism wytworzonych" i "Skuteczność" — podmień przez etykietę
    const anRoot = document.getElementById('analityka');
    if(anRoot){
      anRoot.querySelectorAll('.kpi').forEach(kpi=>{
        const lab=(kpi.querySelector('.kpi-label')||{}).textContent||'';
        const val=kpi.querySelector('.kpi-value');
        const sub=kpi.querySelector('.kpi-sub');
        if(/pism wytworzonych/i.test(lab)){ if(val) val.textContent='0'; if(sub) sub.textContent='brak analizy'; }
        else if(/skuteczno/i.test(lab)){ if(val) val.innerHTML='—'; if(sub){ sub.textContent='—'; sub.className='kpi-sub'; } }
      });
    }
    // "Nowo dodane dokumenty" — podmień na realne z aktualnej sprawy
    const an2 = document.getElementById('analityka');
    if(an2){
      an2.querySelectorAll('.card-title, .an-card-title').forEach(t=>{
        if(/nowo dodane/i.test(t.textContent||'')){
          const card = t.closest('.card, .an-card') || t.parentElement.parentElement;
          if(!card) return;
          const head = card.querySelector('.card-head, .an-card-h');
          card.innerHTML='';
          if(head) card.appendChild(head);
          const list = (typeof DOCS!=='undefined'?DOCS.slice(0,5):[]).map(d=>
            '<div class="an-list-item" style="display:flex;justify-content:space-between;padding:8px 0;border-bottom:1px solid var(--border-subtle)"><span class="l" style="font-size:var(--dn-fs-base);color:var(--text)">'+(d.nazwa||'—').slice(0,48)+'</span><span class="v" style="font:500 var(--dn-fs-sm) JetBrains Mono,monospace;color:var(--text-3)">'+(d.data||'—')+'</span></div>'
          ).join('');
          const d=document.createElement('div');
          d.innerHTML = list || '<div style="padding:20px;text-align:center;color:var(--text-4);font:400 var(--dn-fs-sm) system-ui">Brak dokumentów.</div>';
          card.appendChild(d);
        }
      });
    }
  } catch(e){ console.warn('[DANACO] sanitize mock:', e); }
}

function __updateCounters(){
  const n = (typeof CASES!=='undefined') ? CASES.length : 0;
  // Sprawy — globalna liczba aktywnych spraw z vault.
  const sbCases=document.getElementById('sb-cnt-cases'); if(sbCases) sbCases.textContent=n;
  // Wokanda (N5) — liczba spraw AKTYWNYCH (bez archiwalnych), spójna z domyślnym filtrem portfela.
  const sbWok=document.getElementById('sb-cnt-wokanda');
  if(sbWok){
    let aktywne = n;
    try {
      if(typeof CASES!=='undefined' && typeof window.__isArchivedCase==='function'){
        aktywne = CASES.filter(c=>!window.__isArchivedCase(c)).length;
      }
    } catch(e){ window.__danacoUsterka && window.__danacoUsterka(e, 'hub-nav.js:339'); }
    sbWok.textContent = aktywne;
  }
  const anCases=document.getElementById('an-cases'); if(anCases) anCases.textContent=n;
  // Pozostałe badge'y (Terminarz, Dokumenty, Kalendarz, Zarządzenia, Notatki, Szablony)
  // przelicza zunifikowana funkcja __odswiezCounters w hub-edytor.js — wywołujemy ją tutaj,
  // by sidebar był spójny po każdym setActiveCase / bootstrap.
  try { if(typeof window.__odswiezCounters === 'function') window.__odswiezCounters(); } catch(e){ window.__danacoUsterka && window.__danacoUsterka(e, 'hub-nav.js:346'); }
  // Licznik "X aktywnych spraw" w toolbarze Sprawy
  document.querySelectorAll('.cases-count .num').forEach(el=>{ el.textContent=n; });
  // Baner kalendarza "X spraw aktywnych"
  document.querySelectorAll('.banner-tag').forEach(el=>{
    if(/spraw[ay]? aktywn/i.test(el.textContent||'')) el.textContent = n + ' spraw aktywnych';
  });
  // Dropdown skanera #scan-assign-case — przebuduj z realnych spraw
  const scanSel = document.getElementById('scan-assign-case');
  if(scanSel && typeof CASES!=='undefined'){
    const cur = scanSel.value;
    scanSel.innerHTML = '<option value="">Przypisz do sprawy...</option>' +
      CASES.map(c=>'<option value="'+c.id+'">'+(c.sygnatura&&c.sygnatura.indexOf('uzupe')<0?c.sygnatura+' — ':'')+(c.klient||c.folder||'').slice(0,40)+'</option>').join('');
    if(cur) scanSel.value=cur;
  }
}

(async function(){
  if(typeof window.__DANACO_API_MODE__==='undefined'){ __danacoBanner('✗ hub-api.js nie załadował się.','#FFB3B3'); return; }
  if(!window.__DANACO_API_MODE__){ __danacoBanner('✗ Brak połączenia z serwerem Danaco Hub.','#FFB3B3'); return; }
  if(typeof CASES==='undefined'||typeof DOCS==='undefined'){ __danacoBanner('✗ CASES/DOCS nie zdefiniowane.','#FFB3B3'); return; }

  let vault;
  try { const r=await fetch('/vault.json?v='+Date.now(),{cache:'no-store'}); if(!r.ok){ __danacoBanner('✗ vault.json HTTP '+r.status,'#FFB3B3'); return; } vault=await r.json(); }
  catch(e){ __danacoBanner('✗ Błąd pobierania vault.json: '+e.message,'#FFB3B3'); return; }
  if(!vault||!Array.isArray(vault.cases)||!vault.cases.length){ __danacoBanner('⚠ vault.json: 0 spraw','#FFD699'); return; }

  const VAULT_BY_FOLDER={};
  vault.cases.forEach(vc=>{ VAULT_BY_FOLDER[vc.folder]=vc; });
  window.__VAULT_BY_FOLDER=VAULT_BY_FOLDER;

  function mapDoc(vd, vc){
    const parts=(vd.sciezka_wzgledna||'').split('/').map(encodeURIComponent);
    const rel=encodeURIComponent(vc.folder)+'/'+parts.join('/');
    return { id:vd.id, case_id:vc.folder, nazwa:vd.nazwa, ext:vd.ext, ic:(vd.ext||'').replace('.','').slice(0,2).toUpperCase()||'DK', rozmiar_kb:vd.rozmiar_kb, data:vd.data_modyfikacji, karty:vd.karty||'k. —', org:vd.org||'—', cat:vd.cat||'wlasne', url:'/pliki/'+rel, sciezka_wzgledna:vd.sciezka_wzgledna, streszczenie: vd.streszczenie || '', uwaga: vd.uwaga || '', kluczowy: !!vd.kluczowy, zrodlo: vd.zrodlo || '', ocr_text: vd.ocr_text || '', ocr_method: vd.ocr_method || '', _skaner_upload_id: vd._skaner_upload_id || '' };
  }
  function mapCase(vc){
    return {
      id: vc.id || vc.folder,
      folder: vc.folder,
      klient: vc.klient || '—',
      sygnatura: vc.sygnatura || '— do uzupełnienia',
      sad: __cleanField(vc.sad) || __cleanField(vc.organ) || '— do uzupełnienia',
      organ: __cleanField(vc.organ) || null,
      rodzaj: vc.rodzaj || 'Inna',
      rezim: vc.rezim || '—',
      rola: vc.rola || 'pełnomocnik',
      strona: (vc.klient || '—') + ' (' + (vc.rola || 'strona') + ')',
      strona_przeciw: vc.strona_przeciw || __cleanField(vc.organ) || '— nieustalony',
      utworzono: vc.utworzono || vc.ostatnia_czynnosc || '—',
      ostatnia_czynnosc: vc.ostatnia_czynnosc || '—',
      // Data wniesienia sprawy (z pierwszego dokumentu rozpoczynającego sprawę).
      // KLUCZOWE: pole musi być TUTAJ przekopiowane z vault — bez tego edycja w modalu
      // zapisuje się do vault.json, ale CASES[] po reload nie ma tego pola → CURRENT_CASE.data_poczatkowa
      // jest undefined → renderCaseViewHeader pokazuje „—".
      data_poczatkowa: vc.data_poczatkowa || '',
      // Termin krytyczny + jego metadane (jeśli ustawione w modalu edycji).
      // BLOK: dynamiczne liczenie dni — wcześniej termin_dni było hardcoded 999, przez co
      // nagłówek sprawy pokazywał „999 dni (data)" nawet gdy data była realna.
      // Teraz: gdy termin jest sentinelem '2099-12-31' (do ustalenia) → termin_dni=null
      // (renderer pomija "X dni" i pokazuje tylko etykietę). W innym przypadku — realne dni.
      ...(function(){
        const t = vc.termin || '2099-12-31';
        const isSentinel = (t === '2099-12-31');
        let dni = null, kat = 'far';
        if(!isSentinel && /^\d{4}-\d{2}-\d{2}$/.test(t)){
          // Liczymy dni między LOKALNYMI północami. KRYTYCZNE: new Date('2026-06-17')
          // parsuje jako UTC-północ, a `today` to lokalna północ — różnica strefy
          // (+1/+2h) dawała Math.ceil = +1 dzień (dziś pokazywało „jutro / 1 dni").
          // Parsujemy datę terminu jako lokalną północ → spójnie z `today`.
          const today = new Date(); today.setHours(0,0,0,0);
          const _p = t.split('-');
          const td = new Date(+_p[0], (+_p[1]) - 1, +_p[2]);
          if(!isNaN(td.getTime())){
            dni = Math.round((td - today) / 86400000);
            kat = dni < 0 ? 'past' : dni <= 7 ? 'soon' : dni <= 30 ? 'med' : 'far';
          }
        }
        return { termin: t, termin_label: vc.termin_label || 'do ustalenia', termin_dni: dni, termin_kategoria: kat };
      })(),
      status: 'active',
      statusLabel: vc.etap || vc.rezim || 'w toku',
      wps: vc.wps || 'n/d',
      etap: vc.etap || '— nieanalizowane',
      liczba_dokumentow: vc.liczba_dokumentow || 0,
      // KLUCZOWE: ręczny override archiwum z vault MUSI przejść do CASES —
      // bez tego __isArchivedCase nie widzi odznaczenia operatora i wraca
      // do heurystyki po etapie ("prawomocn" → ARCHIWUM mimo odznaczenia).
      _archived: (typeof vc._archived === 'boolean') ? vc._archived : undefined,
      archived:  (typeof vc.archived  === 'boolean') ? vc.archived  : undefined,
      // Doręczenia przez Portal Informacyjny + gwiazdka priorytetu (toggle na banerze)
      portal_doreczenia: vc.portal_doreczenia === true,
      _priority: vc._priority === true,
      ewidencja: vc.ewidencja || null,
      podtytul: vc.podtytul || '',
      sprawa_dane: vc.sprawa_dane || null,
      // KLUCZOWE (jak data_poczatkowa wyżej): pola strukturalne ustalane przez
      // ekstrakcję 'ewidencja'/'metadane' MUSZĄ przejść z vault do CASES — inaczej
      // baner (ewOf czyta c.reprezentacja/c.prowadzacy/c.przedmiot) pokazuje „—"
      // mimo że vault.json ma wartości.
      reprezentacja: vc.reprezentacja || '',
      reprezentacja_przeciw: vc.reprezentacja_przeciw || '',
      prowadzacy: vc.prowadzacy || '',
      przedmiot: vc.przedmiot || '',
      termin_posiedzenia: vc.termin_posiedzenia || '',
      termin_posiedzenia_label: vc.termin_posiedzenia_label || '',
      _vault_raw: vc,
    };
  }

  CASES.length=0;
  vault.cases.forEach(vc=>CASES.push(mapCase(vc)));
  window.mapCase = mapCase; // dla hub-autorefresh.js (odświeżenie CASES bez reloadu)

  // Wyczyść mock treści dokumentów (DOC_PELNE — klucze D-01..D-18 kolidują z realnymi id)
  try { if(typeof window.DOC_PELNE !== 'undefined'){ Object.keys(window.DOC_PELNE).forEach(k=>delete window.DOC_PELNE[k]); } } catch(e){ window.__danacoUsterka && window.__danacoUsterka(e, 'hub-nav.js:461'); }

  // Override openViewer — dodaj link do oryginalnego pliku z dysku zamiast mock treści
  if(typeof window.openViewer === 'function'){
    const _origOV = window.openViewer;
    window.openViewer = function(id){
      const r = _origOV.call(this, id);
      try {
        const d = (typeof DOCS!=='undefined') ? DOCS.find(x=>x.id===id) : null;
        const body = document.getElementById('viewer-body');
        if(d && d.url && body){
          // Usuń placeholder "[Pełna treść w archiwum...]" jeśli jest
          const old = body.querySelector('.__danaco_orig_link');
          if(old) old.remove();
          const sec = document.createElement('div');
          sec.className = 'viewer-section __danaco_orig_link';
          sec.innerHTML = '<div class="viewer-sh">Dokument źródłowy</div>'+
            '<div class="viewer-content" style="display:flex;align-items:center;gap:12px">'+
            '<a href="'+d.url+'" target="_blank" rel="noopener" style="display:inline-flex;align-items:center;gap:8px;padding:10px 18px;background:var(--forest-2,#1A4D2E);color:var(--text-inv,#fff);border-radius:var(--dn-r-sm);text-decoration:none;font:600 var(--dn-fs-base) system-ui"><svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/></svg> Otwórz oryginał ('+(d.ext||'plik')+')</a>'+
            '<span style="font:400 var(--dn-fs-sm) system-ui;color:var(--text-3)">'+(d.nazwa||'')+'</span>'+
            '</div>';
          body.insertBefore(sec, body.firstChild);
        }
      } catch(e){ console.warn('[DANACO] openViewer override:', e); }
      return r;
    };
  }

  function loadCaseData(caseObj){
    if(!caseObj||!caseObj.folder) return;
    const vc=VAULT_BY_FOLDER[caseObj.folder]; if(!vc) return;
    if(typeof DOCS!=='undefined'){ DOCS.length=0; (vc.dokumenty||[]).forEach(vd=>DOCS.push(mapDoc(vd,vc))); }
    if(typeof FAKTY!=='undefined') FAKTY.length=0;
    if(typeof TWIER!=='undefined') TWIER.length=0;
    if(typeof OKOL!=='undefined') OKOL.length=0;
    if(typeof GATES!=='undefined') GATES.length=0;
    if(typeof ALERTS!=='undefined') ALERTS.length=0;
    if(typeof EVENTS!=='undefined') EVENTS.length=0;
    __replaceCaseSections(caseObj);
    __clearPulpitSprawy(caseObj);
  }

  if(typeof window.renderPulpitSprawy==='function'){
    const _origPS=window.renderPulpitSprawy;
    window.renderPulpitSprawy=function(){
      const r=_origPS.apply(this,arguments);
      try { __clearPulpitSprawy((typeof CURRENT_CASE!=='undefined')?CURRENT_CASE:null); } catch(e){ window.__danacoUsterka && window.__danacoUsterka(e, 'hub-nav.js:507'); }
      return r;
    };
  }

  if(typeof window.initCaseDropdown==='function'){
    window.initCaseDropdown=function(){
      const dd=document.getElementById('case-dropdown');
      if(!dd || typeof CASES==='undefined') return;
      dd.innerHTML='<option value="">— wybierz sprawę —</option>' + CASES.map(c=>{
        const sygn=(c.sygnatura && c.sygnatura.indexOf('uzupe')<0)?c.sygnatura+' — ':'';
        return '<option value="'+c.id+'">'+sygn+(c.klient||c.folder||'').slice(0,45)+'</option>';
      }).join('');
      // onchange (property — bez duplikatów); wybór sprawy → wejście w jej widok
      dd.onchange=function(e){
        const id=e.target.value;
        if(!id) return;
        if(typeof openCase==='function') openCase(id);
        else if(typeof setActiveCase==='function') setActiveCase(id);
      };
      // Na starcie (poza widokiem sprawy) — pusty wybór; w widoku sprawy — aktualna
      if(typeof IN_CASE_VIEW!=='undefined' && IN_CASE_VIEW && CURRENT_CASE && CURRENT_CASE.id) dd.value=CURRENT_CASE.id;
      else dd.value='';
    };
  }

  if(typeof window.renderAkta==='function'){
    const _origRA=window.renderAkta;
    window.renderAkta=function(){ const r=_origRA.apply(this,arguments);
      try{
        const asu=document.getElementById('akta-case-sub');
        if(asu){ const n=(typeof DOCS!=='undefined'?DOCS.length:0); asu.textContent=n+' dokumentów w aktach · analiza OCR niewykonana'; }
        __sanitizeGlobalMock();
      }catch(e){ window.__danacoUsterka && window.__danacoUsterka(e, 'hub-nav.js:540'); } return r; };
  }
  if(typeof window.renderFakty==='function'){
    const _origRF=window.renderFakty;
    window.renderFakty=function(){ const r=_origRF.apply(this,arguments); try{ __sanitizeGlobalMock(); }catch(e){ window.__danacoUsterka && window.__danacoUsterka(e, 'hub-nav.js:544'); } return r; };
  }

  if(typeof window.renderPulpit==='function'){
    const _origRP=window.renderPulpit;
    window.renderPulpit=function(){ const r=_origRP.apply(this,arguments); try{ __clearPulpitKancelarii(); }catch(e){ window.__danacoUsterka && window.__danacoUsterka(e, 'hub-nav.js:549'); } return r; };
  }
  if(typeof window.renderTerminy==='function'){
    const _origRT=window.renderTerminy;
    window.renderTerminy=function(){ const r=_origRT.apply(this,arguments); try{ if(typeof renderTerminyLive==='function'){ renderTerminyLive(); } else { const tl=document.getElementById('terminy-list'); if(tl) tl.innerHTML='<div style="padding:24px;text-align:center;color:var(--text-4);font:400 var(--dn-fs-base)/1.6 system-ui">Brak zarejestrowanych terminów.</div>'; } }catch(e){ window.__danacoUsterka && window.__danacoUsterka(e, 'hub-nav.js:553'); } return r; };
  }

  if(typeof window.setActiveCase==='function'){
    const _orig=window.setActiveCase;
    window.setActiveCase=function(id){
      const c=CASES.find(x=>x.id===id||x.folder===id);
      if(c) loadCaseData(c);
      const r=_orig.call(this,id);
      try{ if(typeof renderAkta==='function') renderAkta(); }catch(e){ window.__danacoUsterka && window.__danacoUsterka(e, 'hub-nav.js:562'); }
      try{ if(typeof renderFakty==='function') renderFakty(); }catch(e){ window.__danacoUsterka && window.__danacoUsterka(e, 'hub-nav.js:563'); }
      try{ if(typeof renderGates==='function') renderGates(); }catch(e){ window.__danacoUsterka && window.__danacoUsterka(e, 'hub-nav.js:564'); }
      try{ if(typeof renderTerminy==='function') renderTerminy(); }catch(e){ window.__danacoUsterka && window.__danacoUsterka(e, 'hub-nav.js:565'); }
      try{ if(typeof renderCalendar==='function') renderCalendar(); }catch(e){ window.__danacoUsterka && window.__danacoUsterka(e, 'hub-nav.js:566'); }
      try{ if(typeof renderAlertBoard==='function') renderAlertBoard(); }catch(e){ window.__danacoUsterka && window.__danacoUsterka(e, 'hub-nav.js:567'); }
      try{ if(typeof renderPulpit==='function') renderPulpit(); }catch(e){ window.__danacoUsterka && window.__danacoUsterka(e, 'hub-nav.js:568'); }
      try{ if(typeof renderPulpitSprawy==='function') renderPulpitSprawy(); }catch(e){ window.__danacoUsterka && window.__danacoUsterka(e, 'hub-nav.js:569'); }
      __updateCounters();
      setTimeout(()=>{ try{ __clearPulpitSprawy(c); }catch(e){ window.__danacoUsterka && window.__danacoUsterka(e, 'hub-nav.js:571'); } }, 50);
      return r;
    };
  }

  if(CASES.length){
    if(typeof CURRENT_CASE!=='undefined'){ try{ Object.assign(CURRENT_CASE, CASES[0]); }catch(e){ window.__danacoUsterka && window.__danacoUsterka(e, 'hub-nav.js:577'); } }
    loadCaseData(CASES[0]);
  }

  try{ if(typeof initCaseDropdown==='function') initCaseDropdown(); }catch(e){ window.__danacoUsterka && window.__danacoUsterka(e, 'hub-nav.js:581'); }
  try{ if(typeof renderCases==='function') renderCases(); }catch(e){ window.__danacoUsterka && window.__danacoUsterka(e, 'hub-nav.js:582'); }
  try{ if(typeof renderAlertBoard==='function') renderAlertBoard(); }catch(e){ window.__danacoUsterka && window.__danacoUsterka(e, 'hub-nav.js:583'); }
  try{ if(typeof renderPulpit==='function') renderPulpit(); }catch(e){ window.__danacoUsterka && window.__danacoUsterka(e, 'hub-nav.js:584'); }
  try{ if(typeof renderTerminy==='function') renderTerminy(); }catch(e){ window.__danacoUsterka && window.__danacoUsterka(e, 'hub-nav.js:585'); }
  try{ if(typeof renderAkta==='function') renderAkta(); }catch(e){ window.__danacoUsterka && window.__danacoUsterka(e, 'hub-nav.js:586'); }
  try{ if(typeof renderFakty==='function') renderFakty(); }catch(e){ window.__danacoUsterka && window.__danacoUsterka(e, 'hub-nav.js:587'); }
  try{ if(typeof renderGates==='function') renderGates(); }catch(e){ window.__danacoUsterka && window.__danacoUsterka(e, 'hub-nav.js:588'); }
  try{ if(typeof renderCalendar==='function') renderCalendar(); }catch(e){ window.__danacoUsterka && window.__danacoUsterka(e, 'hub-nav.js:589'); }
  // Start na Pulpicie kancelarii — bez wymuszania aktywnej sprawy (belka neutralna)
  try{ const dd0=document.getElementById('case-dropdown'); if(dd0) dd0.value=''; }catch(e){ window.__danacoUsterka && window.__danacoUsterka(e, 'hub-nav.js:591'); }
  __updateCounters();
  try{ if(window.__renderSidebarCases) __renderSidebarCases(); }catch(e){ window.__danacoUsterka && window.__danacoUsterka(e, 'hub-nav.js:593'); }
  try{ __clearPulpitKancelarii(); }catch(e){ window.__danacoUsterka && window.__danacoUsterka(e, 'hub-nav.js:594'); }
  try{ __sanitizeGlobalMock(); }catch(e){ window.__danacoUsterka && window.__danacoUsterka(e, 'hub-nav.js:595'); }

  const totalDocs=vault.cases.reduce((s,v)=>s+(v.dokumenty||[]).length,0);
  // Zielony baner „✓ LIVE · N spraw…" usunięty na życzenie operatora (czysto
  // kosmetyczny komunikat po zalogowaniu; banery błędów/ostrzeżeń zostają).
  console.debug('[DANACO] LIVE v3 ·', CASES.length, 'spraw,', totalDocs, 'docs');
})();


/* ═══════════ SIDEBAR v2 — interakcje ═══════════ */
window.__toggleSec = function(name){
  const sec = document.querySelector('.sb-sec[data-sec="'+name+'"]');
  if(sec) sec.classList.toggle('collapsed');
};
window.__toggleCases = function(ev){
  if(ev){ ev.stopPropagation(); ev.preventDefault(); }
  const list = document.getElementById('sb-cases-list');
  if(!list) return;
  const przelacznik = document.querySelector('.sb-haschild');
  // Lazy render — wypełnij listę przy każdym otwarciu (CASES są wtedy gotowe)
  if(!list.classList.contains('open') && window.__renderSidebarCases) window.__renderSidebarCases();
  list.classList.toggle('open');
  const otwarta = list.classList.contains('open');
  if(przelacznik){
    przelacznik.classList.toggle('sb-active-cases', otwarta);
    przelacznik.setAttribute('aria-expanded', String(otwarta));
    przelacznik.setAttribute('aria-controls', 'sb-cases-list');
  }
};
// ── Helper: czy sprawa jest zakończona / w archiwum ──
// Hierarchia:
//   1) explicit override `_archived: false` / `archived: false` → zawsze NIE (np. nadzwyczajne środki)
//   2) explicit override `_archived: true`  / `archived: true`  → zawsze TAK
//   3) explicit status (closed/archived/archiwum/zakończona)    → TAK
//   4) etap zawiera słowa indykujące aktywność post-prawomocną/proceduralną → NIE
//      („nadzwyczajn", „kasacj", „wznowieni", „skardze konst", „otwarty termin",
//       „zwrot pozwu", „termin do zaskarżenia", „nieprawomocn")
//   5) etap zawiera „zakończ"/"prawomocn"/"umorz"/"archiwum"     → TAK (heurystyka)
window.__isArchivedCase = function(c){
  if(!c) return false;
  // (1)(2) Explicit override — najwyższy priorytet (ręczne ustawienie operatora).
  //        Flaga może siedzieć bezpośrednio na obiekcie albo w surowym vault (_vault_raw),
  //        bo niektóre mapowania (CASES, sidebar) nie przepisują pól podkreślnikowych.
  const raw = c._vault_raw || {};
  const arch = (typeof c._archived === 'boolean') ? c._archived
             : (typeof c.archived  === 'boolean') ? c.archived
             : (typeof raw._archived === 'boolean') ? raw._archived
             : (typeof raw.archived  === 'boolean') ? raw.archived
             : undefined;
  if(arch === false) return false;
  if(arch === true)  return true;
  // (3) Explicit status
  const s = String(c.status||'').toLowerCase();
  if(s === 'closed' || s === 'archived' || s === 'archiwum' || s === 'zakonczona' || s === 'zakończona') return true;
  const e = String(c.etap||'').toLowerCase();
  // (4) Wzorce wskazujące na AKTYWNĄ sprawę mimo słów typu „prawomocn":
  //   • „nieprawomocn" — wyrok jeszcze nie jest prawomocny → trwa termin zaskarżenia
  //   • „otwarty termin", „termin do zaskarżenia", „termin do wniesienia"
  //   • „zwrot pozwu" (zarządzenie o zwrocie — można zaskarżyć)
  //   • Nadzwyczajne środki: „nadzwyczajn", „kasacj", „wznowieni", „skardze/skarga konst"
  if(/(nieprawomocn|otwarty termin|termin do zaskarżen|termin do wniesien|zwrot pozwu|nadzwyczajn|kasacj|wznowieni|skardze konst|skarga konst)/.test(e)) return false;
  // (5) Heurystyka kończąca: "zakończ"/"prawomocn"/"umorz"/"archiwum"
  return /(zakończ|prawomocn|umorz|archiwum)/.test(e);
};

window.__renderSidebarCases = function(){
  const list = document.getElementById('sb-cases-list');
  if(!list) return;
  // Odporny dostęp do CASES (globalna z inline script)
  let arr = [];
  try { if(typeof CASES!=='undefined' && Array.isArray(CASES)) arr = CASES; } catch(e){ window.__danacoUsterka && window.__danacoUsterka(e, 'hub-nav.js:665'); }
  if(!arr.length && window.__VAULT_BY_FOLDER){
    arr = Object.values(window.__VAULT_BY_FOLDER).map(function(vc){
      return {id:vc.id||vc.folder, sygnatura:vc.sygnatura, klient:vc.klient, strona_przeciw:vc.strona_przeciw, folder:vc.folder, rodzaj:vc.rodzaj, etap:vc.etap, status:vc.status, _archived:vc._archived, archived:vc.archived, _vault_raw:vc};
    });
  }
  if(!arr.length){
    list.innerHTML = '<div style="padding:12px 10px;font-size:var(--dn-fs-xs);color:var(--text-4)">Lista spraw się ładuje…</div>';
    return;
  }
  // Partycja: aktywne vs archiwum; priorytetowe (★) na górze listy aktywnych
  const __sbPrio = c => ((c._priority !== undefined ? c._priority : (c._vault_raw||{})._priority) === true);
  const __sbPI   = c => ((c.portal_doreczenia !== undefined ? c.portal_doreczenia : (c._vault_raw||{}).portal_doreczenia) === true);
  const active  = arr.filter(c => !window.__isArchivedCase(c)).sort((a,b)=>(__sbPrio(b)?1:0)-(__sbPrio(a)?1:0));
  const archive = arr.filter(c =>  window.__isArchivedCase(c));

  function renderItem(c, isArch){
    const hasSygn = c.sygnatura && String(c.sygnatura).indexOf('uzupe')<0;
    const prioStar = __sbPrio(c) ? '<span style="color:var(--gold,#aa8748);margin-right:4px">★</span>' : '';
    const piIco = __sbPI(c) ? ' <span title="Doręczenia przez Portal Informacyjny" style="font-size:var(--dn-fs-xs)">PI</span>' : '';
    const top = (hasSygn ? c.sygnatura : (c.klient||c.folder||'—'));
    const strPrzeciw = (c.strona_przeciw && !/nieustalony/i.test(c.strona_przeciw)) ? c.strona_przeciw : '';
    const bot = hasSygn ? strPrzeciw : ((c.rodzaj||'').split('·')[0].trim());
    const safeId = String(c.id).replace(/'/g,"\\'");
    const titleAttr = String(c.klient||c.folder||'').replace(/"/g,'');
    // Wyciszony styl dla archiwum: opacity + szare kolory + chip "✓"
    const baseColor = isArch ? 'var(--text-3,#888)' : 'var(--text)';
    const subColor  = isArch ? 'var(--text-4,#aaa)' : 'var(--text-4)';
    const opacity   = isArch ? '0.7' : '1';
    const archChip  = isArch ? '<span style="display:inline-block;font:600 var(--dn-fs-xs) JetBrains Mono,monospace;color:var(--gold-dark,#aa8748);background:var(--gold-ghost,#f7f0e0);padding:1px 6px;border-radius:var(--dn-r-xs);margin-right:6px;vertical-align:middle;letter-spacing:.5px">ARCH</span>' : '';
    return '<button class="sb-case-item" style="display:block;width:100%;text-align:left;padding:8px 12px;margin:1px 0;background:none;border:none;border-radius:var(--dn-r-sm);cursor:pointer;overflow:hidden;opacity:'+opacity+'" onclick="openCase(\''+safeId+'\')" title="'+titleAttr+'" onmouseover="this.style.background=\'var(--gold-ghost)\';this.style.opacity=\'1\'" onmouseout="this.style.background=\'none\';this.style.opacity=\''+opacity+'\'">'
      +'<span style="display:block;font-size:var(--dn-fs-sm);font-weight:600;color:'+baseColor+';white-space:nowrap;overflow:hidden;text-overflow:ellipsis;line-height:1.4">'+archChip+prioStar+top+piIco+'</span>'
      +(bot ? '<span style="display:block;font-size:var(--dn-fs-xs);font-weight:400;color:'+subColor+';white-space:nowrap;overflow:hidden;text-overflow:ellipsis;line-height:1.35;margin-top:1px">'+bot+'</span>' : '')
      +'</button>';
  }

  const htmlActive = active.map(c => renderItem(c, false)).join('');
  const htmlArch   = archive.length
    ? '<div style="padding:14px 12px 6px 12px;font:600 var(--dn-fs-xs) system-ui;color:var(--text-4,#aaa);letter-spacing:1.2px;text-transform:uppercase;border-top:1px solid var(--border-subtle);margin-top:8px">Archiwum · '+archive.length+'</div>'
      + archive.map(c => renderItem(c, true)).join('')
    : '';
  list.innerHTML = htmlActive + htmlArch;
  console.debug('[DANACO] sidebar cases rendered:', active.length, '+ archive:', archive.length);
};

/* Avatar upload + odtworzenie zapisanego */
(function(){
  function initAva(){
    const inp = document.getElementById('sb-ava-upload');
    if(!inp) { setTimeout(initAva, 300); return; }
    inp.addEventListener('change', function(e){
      const f = e.target.files && e.target.files[0];
      if(!f) return;
      const rd = new FileReader();
      rd.onload = function(ev){
        const ava = document.getElementById('sb-ava');
        if(ava) ava.innerHTML = '<img src="'+ev.target.result+'" alt="avatar">';
        try { localStorage.setItem('danaco_avatar', ev.target.result); } catch(_){ window.__danacoUsterka && window.__danacoUsterka(_, 'hub-nav.js:722'); }
      };
      rd.readAsDataURL(f);
    });
    try {
      const saved = localStorage.getItem('danaco_avatar');
      if(saved){ const ava=document.getElementById('sb-ava'); if(ava) ava.innerHTML='<img src="'+saved+'" alt="avatar">'; }
    } catch(_){ window.__danacoUsterka && window.__danacoUsterka(_, 'hub-nav.js:729'); }
  }
  initAva();
})();

/* Router: nowe taby — rozszerz titleMap + przekierowanie zarzadzenia→notatki */
(function(){
  function patchRouter(){
    if(typeof titleMap === 'undefined'){ setTimeout(patchRouter, 200); return; }
    Object.assign(titleMap, {
      zarzadzenia:['Zarządzenia','Danaco Core / Praca'],
      'materialy-pom':['Materiały pomocnicze','Danaco Core / Biblioteka'],
      'wzory-pism':['Wzory pism','Danaco Core / Biblioteka'],
      'pisma-robocze':['Pisma robocze','Danaco Core / Biblioteka'],
      ustawienia:['Ustawienia aplikacji','Danaco Core / Narzędzia'],
      notatki:['Notatki','Danaco Core / Praca'],
      akta:['Dokumenty','Danaco Core / Dokumenty']
    });
    // Override goTab: zarzadzenia → sekcja notatki (zawiera zarządzenia)
    if(typeof window.goTab === 'function'){
      const _origGoTab = window.goTab;
      window.goTab = function(t){
        let target = t;
        // zarzadzenia ma własną sekcję
        const r = _origGoTab.call(this, target);
        // aktywny stan przycisku po data-tab (także dla pozycji w sekcjach)
        document.querySelectorAll('.sb-link').forEach(x=>x.classList.toggle('active', x.dataset.tab===t));
        // tytuł dla zarzadzenia
        if(t==='zarzadzenia'){ const pt=document.getElementById('page-title'); if(pt) pt.textContent='Zarządzenia'; }
        // Sprawy: zawsze odśwież listę przy nawigacji — eliminuje stan "0 aktywnych" gdy CASES załadowane
        if(t==='sprawy'){
          setTimeout(function(){
            try{
              if(typeof CASES!=='undefined' && CASES.length && typeof renderCases==='function'){
                renderCases();
              } else if(typeof window.__danacoForceReload==='function'){
                window.__danacoForceReload('sprawy-tab');
              } else if(typeof window.__danacoReload==='function'){
                window.__danacoReload('sprawy-tab');
              }
            }catch(e){ window.__danacoUsterka && window.__danacoUsterka(e, 'hub-nav.js:769'); }
          }, 0);
        }
        return r;
      };
    }
  }
  patchRouter();
})();


/* Render listy spraw w sidebarze — retry aż dane gotowe (niezależnie od toggle) */
(function __ensureSidebarCases(){
  try {
    const list = document.getElementById('sb-cases-list');
    let n = 0;
    try { if(typeof CASES!=='undefined' && CASES.length) n = CASES.length; } catch(e){ window.__danacoUsterka && window.__danacoUsterka(e, 'hub-nav.js:785'); }
    if(!n && window.__VAULT_BY_FOLDER) n = Object.keys(window.__VAULT_BY_FOLDER).length;
    if(list && n && window.__renderSidebarCases){
      window.__renderSidebarCases();
      return; // gotowe
    }
  } catch(e){ console.warn('[DANACO] ensureSidebarCases:', e); }
  setTimeout(__ensureSidebarCases, 500);
})();

/* ═══ THEME TOGGLE (jasny/ciemny) ═══ */
window.__toggleTheme = function(){
  const cur = document.documentElement.getAttribute('data-theme');
  const next = cur === 'dark' ? 'light' : 'dark';
  __applyTheme(next);
  try { localStorage.setItem('danaco_theme', next); } catch(e){ window.__danacoUsterka && window.__danacoUsterka(e, 'hub-nav.js:800'); }
};
function __applyTheme(t){
  if(t === 'dark') document.documentElement.setAttribute('data-theme','dark');
  else document.documentElement.setAttribute('data-theme','light'); // jawny motyw jasny — tokeny --dn-* nie mogą spaść na prefers-color-scheme
  // Przełącznik nazywa DZIAŁANIE, nie stan: „Tryb jasny" przy włączonym trybie
  // jasnym nie mówiło, co się stanie po kliknięciu (ustalenie D-12 audytu).
  const dzialanie = (t === 'dark') ? 'Włącz tryb jasny' : 'Włącz tryb ciemny';
  const txt = document.getElementById('tt-text');
  if(txt) txt.textContent = dzialanie;
  document.querySelectorAll('.theme-toggle, #theme-btn').forEach(el => {
    el.setAttribute('title', dzialanie);
    el.setAttribute('aria-label', dzialanie);
    el.setAttribute('aria-pressed', String(t === 'dark'));
  });
}
(function initTheme(){
  let saved = 'light';
  try { saved = localStorage.getItem('danaco_theme') || 'light'; } catch(e){ window.__danacoUsterka && window.__danacoUsterka(e, 'hub-nav.js:818'); }
  __applyTheme(saved);
})();

/* ═══ NOTATKI + ZARZĄDZENIA (CRUD + przypisanie do sprawy) ═══ */
function __caseList(){
  try { if(typeof CASES!=='undefined' && CASES.length) return CASES; } catch(e){ window.__danacoUsterka && window.__danacoUsterka(e, 'hub-nav.js:824'); }
  if(window.__VAULT_BY_FOLDER) return Object.values(window.__VAULT_BY_FOLDER).map(v=>({id:v.id||v.folder,sygnatura:v.sygnatura,klient:v.klient,folder:v.folder}));
  return [];
}
function __caseLabel(c){
  const s=(c.sygnatura && String(c.sygnatura).indexOf('uzupe')<0)?c.sygnatura:'';
  return (s? s+' — ':'') + (c.klient||c.folder||'—');
}
function __fillCaseSelects(){
  const cs=__caseList();
  const opts='<option value="">— sprawa ogólna —</option>'+cs.map(c=>'<option value="'+c.id+'">'+__caseLabel(c)+'</option>').join('');
  const fopts='<option value="">Wszystkie sprawy</option>'+cs.map(c=>'<option value="'+c.id+'">'+__caseLabel(c)+'</option>').join('');
  ['not-case','zar-case'].forEach(id=>{const el=document.getElementById(id);if(el)el.innerHTML=opts;});
  ['not-filter','zar-filter'].forEach(id=>{const el=document.getElementById(id);if(el){const v=el.value;el.innerHTML=fopts;el.value=v;}});
}
function __caseNameById(id){ if(!id) return ''; const c=__caseList().find(x=>String(x.id)===String(id)); return c?__caseLabel(c):''; }
window.__caseList = __caseList;
window.__caseNameById = __caseNameById;
function __lsGet(k){ try{ return JSON.parse(localStorage.getItem(k)||'[]'); }catch(e){ return []; } }
function __lsSet(k,v){ try{ localStorage.setItem(k,JSON.stringify(v)); }catch(e){ window.__danacoUsterka && window.__danacoUsterka(e, 'hub-nav.js:843'); } }

// NOTATKI
window.addNotatka=function(){
  const inp=document.getElementById('not-input'); const cs=document.getElementById('not-case');
  if(!inp||!inp.value.trim()){ if(typeof toast==='function')toast('Wpisz treść notatki','warn'); return; }
  const arr=__lsGet('danaco_notatki');
  arr.unshift({id:'N'+Date.now(),tresc:inp.value.trim(),caseId:cs?cs.value:'',data:new Date().toISOString().slice(0,10)});
  __lsSet('danaco_notatki',arr); inp.value='';
  renderNotatki(); try { if(typeof window.__odswiezCounters === 'function') window.__odswiezCounters(); } catch(e){ window.__danacoUsterka && window.__danacoUsterka(e, 'hub-nav.js:852'); }
  if(typeof toast==='function')toast('Notatka dodana','ok');
};
window.delNotatka=function(id){ __lsSet('danaco_notatki',__lsGet('danaco_notatki').filter(n=>n.id!==id)); renderNotatki(); try { if(typeof window.__odswiezCounters === 'function') window.__odswiezCounters(); } catch(e){ window.__danacoUsterka && window.__danacoUsterka(e, 'hub-nav.js:855'); } };
window.renderNotatki=function(){
  const list=document.getElementById('not-list'); if(!list) return;
  __fillCaseSelects();
  const filter=(document.getElementById('not-filter')||{}).value||'';
  let arr=__lsGet('danaco_notatki'); if(filter) arr=arr.filter(n=>String(n.caseId)===String(filter));
  const cnt=document.getElementById('not-count'); if(cnt) cnt.textContent=arr.length;
  if(!arr.length){ list.innerHTML='<div class="note-empty">Brak notatek. Dodaj pierwszą powyżej.</div>'; return; }
  list.innerHTML=arr.map(n=>{
    const cn=__caseNameById(n.caseId);
    return '<div class="note-card"><div class="nc-head"><span class="nc-case">'+(cn||'Ogólna')+'</span><div class="row" style="gap:8px;align-items:center"><span class="nc-date">'+n.data+'</span><button class="nc-del" onclick="delNotatka(\''+n.id+'\')" title="Usuń">×</button></div></div><div class="nc-body">'+n.tresc.replace(/</g,'&lt;')+'</div></div>';
  }).join('');
};

// ZARZĄDZENIA
window.addZarz=function(){
  const t=document.getElementById('zar-title'), inp=document.getElementById('zar-input'), cs=document.getElementById('zar-case'), pr=document.getElementById('zar-prio');
  if(!t||!t.value.trim()){ if(typeof toast==='function')toast('Wpisz tytuł zarządzenia','warn'); return; }
  const arr=__lsGet('danaco_zarzadzenia');
  arr.unshift({id:'Z'+Date.now(),tytul:t.value.trim(),tresc:inp?inp.value.trim():'',caseId:cs?cs.value:'',prio:pr?pr.value:'norm',data:new Date().toISOString().slice(0,10)});
  __lsSet('danaco_zarzadzenia',arr); t.value=''; if(inp)inp.value='';
  renderZarz(); try { if(typeof window.__odswiezCounters === 'function') window.__odswiezCounters(); } catch(e){ window.__danacoUsterka && window.__danacoUsterka(e, 'hub-nav.js:876'); }
  if(typeof toast==='function')toast('Zarządzenie dodane','ok');
};
window.delZarz=function(id){ __lsSet('danaco_zarzadzenia',__lsGet('danaco_zarzadzenia').filter(z=>z.id!==id)); renderZarz(); try { if(typeof window.__odswiezCounters === 'function') window.__odswiezCounters(); } catch(e){ window.__danacoUsterka && window.__danacoUsterka(e, 'hub-nav.js:879'); } };

// ── Akcje na zarządzeniach SPRAWY (vault) z listy globalnej — przez /api/case/{id}/merge,
//    namierzając sprawę po caseFolder (NIE po CURRENT_CASE). Backend gotowy (deep_merge zastępuje tablice). ──
async function __zarzApiMerge(caseFolder, patch){
  const vc = (window.__VAULT_BY_FOLDER||{})[caseFolder];
  const id = (vc && (vc.id || vc.folder)) || caseFolder;
  try {
    const r = await fetch('/api/case/'+encodeURIComponent(id)+'/merge', {method:'POST', headers:{'Content-Type':'application/json'}, body: JSON.stringify(patch)});
    return r.ok;
  } catch(e){ console.warn('[zarz] merge', e); return false; }
}
async function __zarzReloadVault(){
  try { const r = await fetch('/vault.json?v='+Date.now(), {cache:'no-store'}); if(!r.ok) return; const v = await r.json(); const M={}; (v.cases||[]).forEach(vc=>{ M[vc.folder]=vc; }); window.__VAULT_BY_FOLDER = M; } catch(e){ window.__danacoUsterka && window.__danacoUsterka(e, 'hub-nav.js:892'); }
}
window.zarzToggleVault = async function(caseFolder, arrName, id, checked){
  const vc = (window.__VAULT_BY_FOLDER||{})[caseFolder]; if(!vc) return;
  const arr = (vc[arrName]||[]).map(z => z.id===id ? Object.assign({}, z, {zakonczone: !!checked, status: checked?'wykonane':'pending', data_wykonania: checked ? new Date().toISOString().slice(0,10) : ''}) : z);
  if(await __zarzApiMerge(caseFolder, {[arrName]: arr})){ await __zarzReloadVault(); renderZarz(); try{ window.__odswiezCounters && window.__odswiezCounters(); }catch(e){ window.__danacoUsterka && window.__danacoUsterka(e, 'hub-nav.js:897'); } if(typeof toast==='function') toast(checked?'Oznaczono jako wykonane':'Przywrócono','ok'); }
  else if(typeof toast==='function') toast('Błąd zapisu zarządzenia','warn');
};
window.zarzDelVault = async function(caseFolder, arrName, id){
  if(!confirm('Usunąć to zarządzenie ze sprawy? Tej operacji nie da się cofnąć.')) return;
  const vc = (window.__VAULT_BY_FOLDER||{})[caseFolder]; if(!vc) return;
  const arr = (vc[arrName]||[]).filter(z => z.id!==id);
  if(await __zarzApiMerge(caseFolder, {[arrName]: arr})){ await __zarzReloadVault(); renderZarz(); try{ window.__odswiezCounters && window.__odswiezCounters(); }catch(e){ window.__danacoUsterka && window.__danacoUsterka(e, 'hub-nav.js:904'); } if(typeof toast==='function') toast('Usunięto zarządzenie','ok'); }
  else if(typeof toast==='function') toast('Błąd zapisu zarządzenia','warn');
};
window.zarzEditVault = async function(caseFolder, arrName, id){
  const vc = (window.__VAULT_BY_FOLDER||{})[caseFolder]; if(!vc) return;
  const z = (vc[arrName]||[]).find(x => x.id===id); if(!z) return;
  const nowy = prompt('Treść / tytuł zarządzenia:', z.tytul || z.tresc || ''); if(nowy===null) return;
  const arr = (vc[arrName]||[]).map(x => x.id===id ? Object.assign({}, x, {tytul: nowy.trim()}) : x);
  if(await __zarzApiMerge(caseFolder, {[arrName]: arr})){ await __zarzReloadVault(); renderZarz(); if(typeof toast==='function') toast('Zaktualizowano','ok'); }
  else if(typeof toast==='function') toast('Błąd zapisu zarządzenia','warn');
};
window.renderZarz=function(){
  const list=document.getElementById('zar-list'); if(!list) return;
  __fillCaseSelects();
  const filter=(document.getElementById('zar-filter')||{}).value||'';
  /* Kanon: zrodlo/wartosci-html.js. Ta definicja zamieniała tylko `< > &`,
     więc cudzysłów w danych wychodził z atrybutu w cudzysłowie. */
  const esc = s => (typeof window.__danacoWTekscie === 'function')
    ? window.__danacoWTekscie(s)
    : String(s==null?'':s).replace(/[<>&]/g, m=>({'<':'&lt;','>':'&gt;','&':'&amp;'}[m]));
  const aktywne = z => z && !z.zakonczone && z.status !== 'archiwum' && z.status !== 'zakonczone' && z.status !== 'wykonane';

  // Normalizacja priorytetu z różnych źródeł na: 'crit' | 'high' | 'norm'
  const normPrio = p => {
    const v = String(p||'').toLowerCase();
    if(v.startsWith('kryt') || v==='crit') return 'crit';
    if(v==='wysoki' || v==='wysokie' || v==='high') return 'high';
    return 'norm';
  };

  // ── Zbierz z 3 źródeł do jednolitego formatu ──
  const items = [];
  // (1) vault.cases[].zarzadzenia + .todo
  try {
    const cases = __caseList() || [];
    cases.forEach(c => {
      const vc = (window.__VAULT_BY_FOLDER||{})[c.folder]; if(!vc) return;
      const harvest = (arr, srcKind) => {
        (arr||[]).forEach(z => {
          if(!aktywne(z)) return;
          items.push({
            _src: 'vault', _kind: srcKind,
            arrName: srcKind === 'todo' ? 'todo' : 'zarzadzenia',
            id: z.id || (srcKind+'-'+(c.id||c.folder)),
            caseId: c.id || c.folder,
            caseFolder: c.folder,
            tytul: z.tytul || (z.tresc||'').split('\n')[0].slice(0,100) || 'Zarządzenie',
            tresc: z.tresc || '',
            prio: normPrio(z.priorytet),
            data: z.data || z.data_utworzenia || '',
            deadline: z.deadline || ''
          });
        });
      };
      harvest(vc.zarzadzenia, 'zarzadzenie');
      harvest(vc.todo, 'todo');
    });
  } catch(e){ console.warn('[renderZarz] vault:', e); }
  // (2) localStorage.danaco_zarzadzenia
  try {
    __lsGet('danaco_zarzadzenia').forEach(z => {
      if(!aktywne(z)) return;
      items.push({
        _src: 'local', _kind: 'local',
        id: z.id, caseId: z.caseId || '', caseFolder: '',
        tytul: z.tytul || '', tresc: z.tresc || '',
        prio: normPrio(z.prio || z.priorytet),
        data: z.data || '', deadline: z.deadline || ''
      });
    });
  } catch(e){ window.__danacoUsterka && window.__danacoUsterka(e, 'hub-nav.js:970'); }

  // Filtr po sprawie (caseId)
  let arr = filter ? items.filter(z => String(z.caseId)===String(filter)) : items;

  // Sort: krytyczne → wysokie → reszta, w obrębie priorytetu po deadline/dacie
  const prioRank = {crit:0, high:1, norm:2};
  arr.sort((a,b)=>{
    const pr = (prioRank[a.prio]??2) - (prioRank[b.prio]??2);
    if(pr) return pr;
    return (a.deadline||a.data||'9999').localeCompare(b.deadline||b.data||'9999');
  });

  const cnt=document.getElementById('zar-count'); if(cnt) cnt.textContent=arr.length;
  if(!arr.length){ list.innerHTML='<div class="note-empty">Brak zarządzeń. Dodaj pierwsze powyżej lub uruchom analizę sprawy (Danaco Orchestrator · Advocatus principalis).</div>'; return; }

  list.innerHTML=arr.map(z=>{
    const cn=__caseNameById(z.caseId);
    const pc=z.prio==='crit'?'prio-crit':z.prio==='high'?'prio-high':'';
    const pl=z.prio==='crit'?'<span style="color:var(--red);font-weight:600;font-size:var(--dn-fs-xs);text-transform:uppercase;letter-spacing:0.05em">● Krytyczny</span>':z.prio==='high'?'<span style="color:var(--amber);font-weight:600;font-size:var(--dn-fs-xs);text-transform:uppercase;letter-spacing:0.05em">● Wysoki</span>':'';
    // Badge źródła: vault = z akt (silnik/sprawa), local = ręczne
    const srcBadge = z._src==='vault'
      ? '<span style="color:var(--gold-dark);font-weight:600;font-size:var(--dn-fs-xs);letter-spacing:0.05em;text-transform:uppercase" title="Zarządzenie ze sprawy (vault) — '+(z._kind==='todo'?'silnik/zadanie':'ręczne w sprawie')+'">SPRAWA</span>'
      : '';
    // Akcje: local → usuń (localStorage); vault → checkbox wykonane + ✎ edytuj + usuń + ↗ otwórz (przez /merge)
    const safeCaseId = String(z.caseId||'').replace(/'/g,"\\'");
    const aq = v => JSON.stringify(String(v==null?'':v)).replace(/"/g,'&quot;');  // arg do onclick, bezpieczny dla spacji/polskich znaków
    let actBtn;
    if(z._src==='local'){
      // Wartość idzie do ŁAŃCUCHA JAVASCRIPT wewnątrz atrybutu, a nie do
      // treści — zamiana na encje jej nie zabezpiecza (przeglądarka
      // rozkodowuje je, zanim JavaScript zobaczy łańcuch). Patrz
      // zrodlo/wartosci-html.js.
      const idJs = (typeof window.__danacoWLancuchuJs === 'function')
        ? window.__danacoWLancuchuJs(z.id) : esc(z.id);
      actBtn = '<button class="nc-del" onclick="delZarz(\''+idJs+'\')" title="Usuń">×</button>';
    } else {
      const openArr = z.caseId ? '<button class="nc-del" onclick="openCase(\''+safeCaseId+'\')" title="Otwórz sprawę" style="color:var(--gold-dark)">↗</button>' : '';
      // id zastępcze (brak realnego id) — akcje mutujące zawiodłyby; zostaw tylko otwórz sprawę
      const fallbackId = !z.id || /^(zarzadzenie|todo)-/.test(String(z.id));
      if(fallbackId){ actBtn = openArr; }
      else {
        const a = aq(z.caseFolder)+','+aq(z.arrName||'zarzadzenia')+','+aq(z.id);
        actBtn = '<input type="checkbox" onchange="zarzToggleVault('+a+',this.checked)" title="Oznacz jako wykonane" style="cursor:pointer;width:15px;height:15px;vertical-align:middle">'
          + '<button class="nc-del" onclick="zarzEditVault('+a+')" title="Edytuj treść">✎</button>'
          + '<button class="nc-del" onclick="zarzDelVault('+a+')" title="Usuń ze sprawy"><svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="3 6 5 6 21 6"/><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2"/></svg></button>'
          + openArr;
      }
    }
    const deadlineLine = z.deadline ? '<div style="font:400 var(--dn-fs-xs) system-ui;color:var(--text-3);margin-top:4px">Termin: '+esc(z.deadline)+'</div>' : '';
    return '<div class="note-card '+pc+'"><div class="nc-head"><div class="row" style="gap:8px;align-items:center"><span class="nc-case">'+(cn||'Ogólne')+'</span>'+pl+' '+srcBadge+'</div><div class="row" style="gap:8px;align-items:center"><span class="nc-date">'+esc(z.data||'')+'</span>'+actBtn+'</div></div><div class="nc-title">'+esc(z.tytul)+'</div>'+(z.tresc?'<div class="nc-body" style="white-space:pre-wrap">'+esc(z.tresc)+'</div>':'')+deadlineLine+'</div>';
  }).join('');
};

// Hook do routera — render przy wejściu w sekcję
(function(){
  function patchNav(){
    if(typeof window.goTab!=='function'){ setTimeout(patchNav,200); return; }
    if(window.goTab.__navTabHooked) return;
    const _g=window.goTab;
    window.goTab=function(t){
      const r=_g.apply(this,arguments);
      try{
        if(t==='notatki') renderNotatki();
        if(t==='zarzadzenia') renderZarz();
        // N5 Wokanda — defensywny hook renderu (właściwy render w hub-crm.js; tu
        // zapasowo gdy hub-crm załadował się przed routerem). Idempotentne.
        if(t==='wokanda' && typeof window.renderWokanda==='function') window.renderWokanda();
      }catch(e){ window.__danacoUsterka && window.__danacoUsterka(e, 'hub-nav.js:1032'); }
      return r;
    };
    window.goTab.__navTabHooked = true;
  }
  patchNav();
  // Render startowy gdy dane gotowe
  (function ready(){ if(__caseList().length){ try{renderNotatki();renderZarz();}catch(e){ window.__danacoUsterka && window.__danacoUsterka(e, 'hub-nav.js:1039'); } } else setTimeout(ready,500); })();
})();

/* ═══ PISMA ROBOCZE (CRUD + edytor) ═══ */
let __curPismo=null;
window.newPismo=function(){
  const t=document.getElementById('pr-title'), r=document.getElementById('pr-rodzaj'), cs=document.getElementById('pr-case');
  if(!t||!t.value.trim()){ if(typeof toast==='function')toast('Wpisz tytuł pisma','warn'); return; }
  const arr=__lsGet('danaco_pisma');
  const obj={id:'P'+Date.now(),tytul:t.value.trim(),rodzaj:r?r.value:'Inne',caseId:cs?cs.value:'',status:'szkic',tresc:'<h2>'+t.value.trim()+'</h2><p></p>',data:new Date().toISOString().slice(0,10)};
  arr.unshift(obj); __lsSet('danaco_pisma',arr); t.value='';
  renderPisma(); editPismo(obj.id);
};
window.editPismo=function(id){
  const arr=__lsGet('danaco_pisma'); const o=arr.find(x=>x.id===id); if(!o) return;
  __curPismo=id;
  document.getElementById('pr-ed-title').textContent=o.tytul;
  document.getElementById('pr-ed-meta').textContent=o.rodzaj+' · '+(__caseNameById(o.caseId)||'sprawa ogólna')+' · '+o.status;
  document.getElementById('pr-editor').innerHTML=o.tresc||'';
  document.getElementById('pr-editor-wrap').style.display='block';
  document.getElementById('pr-editor-wrap').scrollIntoView({behavior:'smooth'});
};
window.savePismo=function(){
  if(!__curPismo) return; const arr=__lsGet('danaco_pisma'); const o=arr.find(x=>x.id===__curPismo); if(!o) return;
  o.tresc=document.getElementById('pr-editor').innerHTML; o.status='w toku'; o.data=new Date().toISOString().slice(0,10);
  __lsSet('danaco_pisma',arr); renderPisma(); if(typeof toast==='function')toast('Pismo zapisane','ok');
};
window.closePismoEditor=function(){ document.getElementById('pr-editor-wrap').style.display='none'; __curPismo=null; };
window.delPismo=function(id){ __lsSet('danaco_pisma',__lsGet('danaco_pisma').filter(x=>x.id!==id)); renderPisma(); };
window.renderPisma=function(){
  const list=document.getElementById('pr-list'); if(!list) return;
  __fillSelect('pr-case','case'); __fillSelect('pr-filter','filter');
  const f=(document.getElementById('pr-filter')||{}).value||'';
  let arr=__lsGet('danaco_pisma'); if(f) arr=arr.filter(x=>String(x.caseId)===String(f));
  const cnt=document.getElementById('pr-count'); if(cnt)cnt.textContent=arr.length;
  if(!arr.length){ list.innerHTML='<div class="note-empty">Brak pism roboczych. Utwórz pierwsze powyżej.</div>'; return; }
  list.innerHTML=arr.map(o=>{
    const cn=__caseNameById(o.caseId);
    const stc=o.status==='gotowe'?'var(--green)':o.status==='w toku'?'var(--amber)':'var(--text-4)';
    return '<div class="note-card"><div class="nc-head"><div class="row" style="gap:8px;align-items:center"><span class="nc-case">'+(cn||'Ogólne')+'</span><span style="font-size:var(--dn-fs-xs);color:'+stc+';font-weight:600;text-transform:uppercase;letter-spacing:0.04em">● '+o.status+'</span></div><div class="row" style="gap:8px;align-items:center"><span class="nc-date">'+o.data+'</span><button class="nc-del" onclick="delPismo(\''+o.id+'\')" title="Usuń">×</button></div></div><div class="nc-title">'+o.tytul.replace(/</g,'&lt;')+' <span style="font-weight:400;color:var(--text-4);font-size:var(--dn-fs-sm)">· '+o.rodzaj+'</span></div><div style="margin-top:8px"><button class="btn ghost sm" onclick="editPismo(\''+o.id+'\')">✎ Edytuj</button></div></div>';
  }).join('');
};

/* ═══ WZORY PISM (CRUD + upload + użyj) ═══ */
let __curWzor=null;
window.addWzorText=function(){
  const n=document.getElementById('wz-name'), k=document.getElementById('wz-kat');
  if(!n||!n.value.trim()){ if(typeof toast==='function')toast('Podaj nazwę wzoru','warn'); return; }
  const arr=__lsGet('danaco_wzory');
  const obj={id:'W'+Date.now(),nazwa:n.value.trim(),kategoria:k?k.value:'Inne',ext:'html',tresc:'<h2>'+n.value.trim()+'</h2><p>[treść wzoru — wypełnij placeholdery]</p>',fileName:''};
  arr.unshift(obj); __lsSet('danaco_wzory',arr); n.value='';
  renderWzory(); editWzor(obj.id);
};
window.uploadWzor=function(ev){
  const f=ev.target.files&&ev.target.files[0]; if(!f) return;
  const k=document.getElementById('wz-kat');
  const ext=(f.name.split('.').pop()||'').toLowerCase();
  const arr=__lsGet('danaco_wzory');
  const obj={id:'W'+Date.now(),nazwa:f.name.replace(/\.[^.]+$/,''),kategoria:k?k.value:'Inne',ext:ext,tresc:'',fileName:f.name,rozmiar:Math.round(f.size/1024)};
  // Dla txt/html — wczytaj treść; dla docx/pdf — tylko referencja
  if(ext==='txt'||ext==='html'){
    const rd=new FileReader(); rd.onload=function(e){ obj.tresc=ext==='txt'?'<pre>'+e.target.result.replace(/</g,'&lt;')+'</pre>':e.target.result; arr.unshift(obj); __lsSet('danaco_wzory',arr); renderWzory(); if(typeof toast==='function')toast('Wzór wgrany: '+f.name,'ok'); };
    rd.readAsText(f);
  } else {
    arr.unshift(obj); __lsSet('danaco_wzory',arr); renderWzory(); if(typeof toast==='function')toast('Wzór wgrany (referencja): '+f.name,'ok');
  }
  ev.target.value='';
};
window.editWzor=function(id){
  const o=__lsGet('danaco_wzory').find(x=>x.id===id); if(!o) return; __curWzor=id;
  document.getElementById('wz-ed-title').textContent=o.nazwa;
  document.getElementById('wz-editor').innerHTML=o.tresc||'<p>(plik '+(o.fileName||'')+' — treść niedostępna do edycji w przeglądarce)</p>';
  document.getElementById('wz-editor-wrap').style.display='block';
  document.getElementById('wz-editor-wrap').scrollIntoView({behavior:'smooth'});
};
window.saveWzor=function(){
  if(!__curWzor) return; const arr=__lsGet('danaco_wzory'); const o=arr.find(x=>x.id===__curWzor); if(!o) return;
  o.tresc=document.getElementById('wz-editor').innerHTML; __lsSet('danaco_wzory',arr); renderWzory(); if(typeof toast==='function')toast('Wzór zapisany','ok');
};
window.closeWzorEditor=function(){ document.getElementById('wz-editor-wrap').style.display='none'; __curWzor=null; };
window.delWzor=function(id){ __lsSet('danaco_wzory',__lsGet('danaco_wzory').filter(x=>x.id!==id)); renderWzory(); };
window.uzyjWzor=function(id){
  const o=__lsGet('danaco_wzory').find(x=>x.id===id); if(!o) return;
  if(!o.tresc){ if(typeof toast==='function')toast('Ten wzór to plik źródłowy — brak treści do edycji','warn'); return; }
  const arr=__lsGet('danaco_pisma');
  const np={id:'P'+Date.now(),tytul:o.nazwa+' (z wzoru)',rodzaj:'Inne',caseId:'',status:'szkic',tresc:o.tresc,data:new Date().toISOString().slice(0,10)};
  arr.unshift(np); __lsSet('danaco_pisma',arr);
  if(typeof goTab==='function') goTab('pisma-robocze');
  setTimeout(()=>{ renderPisma(); editPismo(np.id); },100);
  if(typeof toast==='function')toast('Utworzono pismo robocze z wzoru','ok');
};
window.renderWzory=function(){
  const list=document.getElementById('wz-list'); if(!list) return;
  const f=(document.getElementById('wz-filter')||{}).value||'';
  let arr=__lsGet('danaco_wzory'); if(f) arr=arr.filter(x=>x.kategoria===f);
  const cnt=document.getElementById('wz-count'); if(cnt)cnt.textContent=arr.length;
  if(!arr.length){ list.innerHTML='<div class="note-empty">Brak wzorów. Wgraj plik lub utwórz wzór tekstowy.</div>'; return; }
  list.innerHTML=arr.map(o=>{
    const fileBadge=o.fileName?'<span class="nc-date">'+o.fileName+(o.rozmiar?' · '+o.rozmiar+' KB':'')+'</span>':'';
    const canUse=o.tresc?'<button class="btn gold sm" onclick="uzyjWzor(\''+o.id+'\')">Użyj wzoru →</button>':'';
    const canEdit=o.tresc?'<button class="btn ghost sm" onclick="editWzor(\''+o.id+'\')">✎ Edytuj</button>':'';
    return '<div class="note-card"><div class="nc-head"><div class="row" style="gap:8px;align-items:center"><span class="nc-case">'+o.kategoria+'</span>'+fileBadge+'</div><button class="nc-del" onclick="delWzor(\''+o.id+'\')" title="Usuń">×</button></div><div class="nc-title">'+o.nazwa.replace(/</g,'&lt;')+' <span style="font-weight:400;color:var(--text-4);font-size:var(--dn-fs-xs)">· '+o.ext.toUpperCase()+'</span></div><div class="row" style="gap:8px;margin-top:8px">'+canUse+canEdit+'</div></div>';
  }).join('');
};

/* helper select fill (case lub filter) */
function __fillSelect(id, kind){
  const el=document.getElementById(id); if(!el) return;
  const cs=__caseList(); const v=el.value;
  if(kind==='filter') el.innerHTML='<option value="">Wszystkie sprawy</option>'+cs.map(c=>'<option value="'+c.id+'">'+__caseLabel(c)+'</option>').join('');
  else el.innerHTML='<option value="">— sprawa ogólna —</option>'+cs.map(c=>'<option value="'+c.id+'">'+__caseLabel(c)+'</option>').join('');
  el.value=v;
}

/* ═══ USTAWIENIA ═══ */
window.saveSettings=function(){
  const s={name:val('set-name'),title:val('set-title'),firm:val('set-firm'),city:val('set-city'),edor:val('set-edor')};
  __lsSet('danaco_settings',[s]);
  // Aktualizuj sidebar
  const un=document.querySelector('.sb-user-name'); if(un&&s.name) un.textContent=s.name;
  if(typeof toast==='function')toast('Ustawienia zapisane','ok');
  function val(id){const e=document.getElementById(id);return e?e.value.trim():'';}
};
window.loadSettings=function(){
  const a=__lsGet('danaco_settings'); if(!a.length) return; const s=a[0];
  const set=(id,v)=>{const e=document.getElementById(id);if(e&&v)e.value=v;};
  set('set-name',s.name);set('set-title',s.title);set('set-firm',s.firm);set('set-city',s.city);set('set-edor',s.edor);
  const un=document.querySelector('.sb-user-name'); if(un&&s.name) un.textContent=s.name;
};
window.reindexVault=function(){
  if(!window.__DANACO_API_MODE__){ if(typeof toast==='function')toast('Reindeks działa tylko w trybie LIVE','warn'); return; }
  if(typeof toast==='function')toast('Przeindeksowuję katalog spraw…','ok');
  fetch('/api/reindex',{method:'POST'}).then(r=>r.json()).then(d=>{
    if(typeof toast==='function')toast('Przeindeksowano: '+(d.liczba_spraw||'?')+' spraw','ok');
    // Automatyczny pełny refresh danych i widoków — bez ręcznego F5.
    if(typeof window.__danacoForceReload==='function') window.__danacoForceReload('po-reindeksie');
  }).catch(()=>{ if(typeof toast==='function')toast('Błąd reindeksu','warn'); });
};
window.exportLocalData=function(){
  const data={notatki:__lsGet('danaco_notatki'),zarzadzenia:__lsGet('danaco_zarzadzenia'),pisma:__lsGet('danaco_pisma'),wzory:__lsGet('danaco_wzory'),settings:__lsGet('danaco_settings'),exported:new Date().toISOString()};
  const blob=new Blob([JSON.stringify(data,null,2)],{type:'application/json'});
  const a=document.createElement('a');a.href=URL.createObjectURL(blob);a.download='danaco_dane_robocze.json';document.body.appendChild(a);a.click();document.body.removeChild(a);URL.revokeObjectURL(a.href);
  if(typeof toast==='function')toast('Eksport danych roboczych','ok');
};

/* Hook render przy wejściu w sekcje */
(function(){
  function patch2(){
    if(typeof window.goTab!=='function'){ setTimeout(patch2,200); return; }
    const _g=window.goTab;
    window.goTab=function(t){
      const r=_g.apply(this,arguments);
      try{
        if(t==='pisma-robocze') renderPisma();
        if(t==='wzory-pism') renderWzory();
        if(t==='ustawienia' || t==='konfiguracja-prompt' || t==='pozostale') loadSettings();
      }catch(e){ window.__danacoUsterka && window.__danacoUsterka(e, 'hub-nav.js:1195'); }
      return r;
    };
  }
  patch2();
  (function ready2(){ if(__caseList().length){ try{ if(window.loadSettings)loadSettings(); }catch(e){ window.__danacoUsterka && window.__danacoUsterka(e, 'hub-nav.js:1200'); } } else setTimeout(ready2,600); })();
})();

/* ═══ TERMINARZ (CRUD + przypisanie do sprawy + powiązanie z dokumentami) ═══ */

/* Stan widoku Terminarza — wspólny dla KPI, listy i przełącznika.
   - viewMode: 'pending' (domyślnie) / 'archived' / 'all'
   - bucket: 'all' (domyślnie) / 'crit3' (≤3 dni) / 'soon7' (≤7) / 'next30' (≤30)
     gdy KPI klika kafelek — zawęża listę do bucketu. */
window.__termView = window.__termView || { viewMode: 'pending', bucket: 'all' };

// Ikona + kolor + etykieta typu terminu (rozprawa/termin/opl/notatka/przypomnienie)
window.__termTypInfo = function(type){
  const _ic = {
    rozprawa:      '<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3v18"/><path d="M5 7h14"/><path d="M5 7l-3 6h6l-3-6z"/><path d="M19 7l-3 6h6l-3-6z"/><path d="M8 21h8"/></svg>',
    termin:        '<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="9"/><polyline points="12 7 12 12 15 14"/></svg>',
    opl:           '<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="6" width="18" height="12" rx="2"/><circle cx="12" cy="12" r="2.5"/><path d="M6 9v6M18 9v6"/></svg>',
    doreczenie:    '<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M22 12h-6l-2 3h-4l-2-3H2"/><path d="M5.5 5.1 2 12v6a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2v-6l-3.5-6.9A2 2 0 0 0 16.8 4H7.2a2 2 0 0 0-1.7 1.1z"/></svg>',
    notatka:       '<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M18 8a6 6 0 0 0-12 0c0 7-3 9-3 9h18s-3-2-3-9"/><path d="M13.7 21a2 2 0 0 1-3.4 0"/></svg>',
    przypomnienie: '<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M18 8a6 6 0 0 0-12 0c0 7-3 9-3 9h18s-3-2-3-9"/><path d="M13.7 21a2 2 0 0 1-3.4 0"/></svg>',
    dot:           '<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="3"/></svg>',
  };
  const m = {
    rozprawa:      { ic:_ic.rozprawa,      col:'var(--steel)',    lbl:'Rozprawa' },
    termin:        { ic:_ic.termin,        col:'var(--red)',      lbl:'Termin pisma' },
    opl:           { ic:_ic.opl,          col:'var(--amber)',    lbl:'Opłata' },
    doreczenie:    { ic:_ic.doreczenie,    col:'var(--gold-dark)',lbl:'Doręczenie' },
    notatka:       { ic:_ic.notatka,      col:'var(--green)',    lbl:'Przypomnienie' },
    przypomnienie: { ic:_ic.przypomnienie, col:'var(--green)',    lbl:'Przypomnienie' },
  };
  return m[type] || { ic:_ic.dot, col:'var(--text-3)', lbl: type||'termin' };
};

/* Renderuje pole „Powiąż z dokumentami" pod formularzem dodawania terminu.
   Pokazuje checkboxy dokumentów wybranej sprawy (z vault.cases[].dokumenty).
   Aktywne tylko gdy wybrana jest sprawa. */
window.__termRenderDocsPicker = function(){
  const wrap = document.getElementById('term-docs-picker');
  const list = document.getElementById('term-docs-picker-list');
  const caseSel = document.getElementById('term-case');
  if(!wrap || !list || !caseSel) return;
  const caseId = caseSel.value || '';
  if(!caseId){ wrap.style.display='none'; list.innerHTML=''; return; }
  const cases = __caseList() || [];
  const c = cases.find(x => x.id === caseId || x.folder === caseId);
  if(!c){ wrap.style.display='none'; list.innerHTML=''; return; }
  const vc = (window.__VAULT_BY_FOLDER || {})[c.folder] || {};
  const docs = vc.dokumenty || [];
  if(!docs.length){
    wrap.style.display='block';
    list.innerHTML='<div style="padding:8px;color:var(--text-4);font:400 var(--dn-fs-sm)/1.4 system-ui">Brak dokumentów w aktach tej sprawy.</div>';
    return;
  }
  wrap.style.display='block';
  list.innerHTML = docs.map(d => {
    const lbl = (d.nazwa||'').slice(0,42) + ((d.nazwa||'').length>42?'…':'');
    return `<label class="term-doc-chip" style="display:inline-flex;align-items:center;gap:6px;padding:4px 10px;background:var(--card);border:1px solid var(--border);border-radius:var(--dn-r-xs);cursor:pointer;font:400 var(--dn-fs-sm) 'Inter',system-ui;color:var(--text-2)">
      <input type="checkbox" class="term-doc-cb" value="${d.id}" style="margin:0">
      <span style="font-weight:600;font-family:'JetBrains Mono',monospace;color:var(--gold-dark)">${d.id}</span>
      <span>${lbl.replace(/</g,'&lt;')}</span>
    </label>`;
  }).join('');
};

window.addTermin=function(){
  const n=document.getElementById('term-name'), d=document.getElementById('term-date'), t=document.getElementById('term-type'), c=document.getElementById('term-case');
  if(!n||!n.value.trim()||!d||!d.value){ if(typeof toast==='function')toast('Podaj nazwę i datę terminu','warn'); return; }
  const dokumenty = Array.from(document.querySelectorAll('#term-docs-picker-list input.term-doc-cb:checked')).map(cb => cb.value);
  const arr=__lsGet('danaco_terminy');
  arr.push({
    id:'T'+Date.now(), nazwa:n.value.trim(), date:d.value,
    type:t?t.value:'termin', caseId:c?c.value:'',
    dokumenty: dokumenty,
    status: 'pending'   // 'pending' | 'done' (status nie jest filtrowany jako vault flag — tylko local)
  });
  __lsSet('danaco_terminy',arr);
  n.value=''; d.value='';
  // Odznacz checkboxy + ukryj picker
  document.querySelectorAll('#term-docs-picker-list input.term-doc-cb').forEach(cb => cb.checked=false);
  const wrap = document.getElementById('term-docs-picker'); if(wrap) wrap.style.display='none';
  renderTerminyLive(); if(typeof renderKalendarzLive==='function')renderKalendarzLive();
  try { if(typeof window.__odswiezCounters === 'function') window.__odswiezCounters(); } catch(e){ window.__danacoUsterka && window.__danacoUsterka(e, 'hub-nav.js:1281'); }
  if(typeof toast==='function')toast(dokumenty.length ? `Termin dodany (powiązany z ${dokumenty.length} dok.)` : 'Termin dodany', 'ok');
};
/* ── Local-storage Sets dla terminów vault (poza danaco_terminy[]) ──
   Vault.terminy są technically read-only (pochodzą z akt/zarządzeń), ale operator
   musi móc je oznaczać jako wykonane i ukrywać. Trzymamy ich ID w localStorage:
     - danaco_term_done   = lista ID oznaczonych jako wykonane
     - danaco_term_hidden = lista ID „ukrytych" (soft delete; przywracalne) */
window.__termDoneSet = function(){
  try { return new Set(JSON.parse(localStorage.getItem('danaco_term_done')||'[]')); }
  catch(_) { return new Set(); }
};
window.__termDoneSave = function(s){ try { localStorage.setItem('danaco_term_done', JSON.stringify([...s])); } catch(_){ window.__danacoUsterka && window.__danacoUsterka(_, 'hub-nav.js:1293'); } };
window.__termHiddenSet = function(){
  try { return new Set(JSON.parse(localStorage.getItem('danaco_term_hidden')||'[]')); }
  catch(_) { return new Set(); }
};
window.__termHiddenSave = function(s){ try { localStorage.setItem('danaco_term_hidden', JSON.stringify([...s])); } catch(_){ window.__danacoUsterka && window.__danacoUsterka(_, 'hub-nav.js:1298'); } };

/* Usuwanie terminu — local: hard delete z danaco_terminy; vault: soft hide. */
window.delTermin = function(id){
  // Local?
  const arr = __lsGet('danaco_terminy');
  const lt = arr.find(x => x.id === id);
  if(lt){
    if(!confirm('Usunąć termin „'+(lt.nazwa||'(bez nazwy)')+'"? (operacja nieodwracalna)')) return;
    __lsSet('danaco_terminy', arr.filter(x => x.id !== id));
    if(typeof toast==='function') toast('Termin usunięty','ok');
  } else {
    // Vault → soft hide
    if(!confirm('Ukryć ten termin z listy?\n\nPochodzi z akt sprawy (vault). Można go przywrócić w trybie widoku „Ukryte".')) return;
    const hid = window.__termHiddenSet();
    hid.add(id);
    window.__termHiddenSave(hid);
    if(typeof toast==='function') toast('Termin ukryty (przywracalny)','ok');
  }
  renderTerminyLive();
  if(typeof renderKalendarzLive==='function') renderKalendarzLive();
  try { if(typeof window.__odswiezCounters === 'function') window.__odswiezCounters(); } catch(e){ window.__danacoUsterka && window.__danacoUsterka(e, 'hub-nav.js:1319'); }
};

/* Przywróć ukryty termin vault */
window.unhideTermin = function(id){
  const hid = window.__termHiddenSet();
  hid.delete(id);
  window.__termHiddenSave(hid);
  renderTerminyLive();
  if(typeof renderKalendarzLive==='function') renderKalendarzLive();
  if(typeof toast==='function') toast('Termin przywrócony','ok');
};

/* Przełącznik statusu pending ↔ done — działa dla obu źródeł:
     - local: zmiana t.status w danaco_terminy[]
     - vault: dodanie/usunięcie ID z danaco_term_done */
window.toggleTerminDone = function(id){
  const arr = __lsGet('danaco_terminy');
  const lt = arr.find(x => x.id === id);
  if(lt){
    lt.status = (lt.status === 'done') ? 'pending' : 'done';
    if(lt.status === 'done') lt.done_at = new Date().toISOString();
    else delete lt.done_at;
    __lsSet('danaco_terminy', arr);
    if(typeof toast==='function') toast(lt.status==='done' ? '✓ Termin wykonany' : 'Termin przywrócony', 'ok');
  } else {
    const done = window.__termDoneSet();
    if(done.has(id)){ done.delete(id); if(typeof toast==='function') toast('Termin przywrócony','ok'); }
    else            { done.add(id);    if(typeof toast==='function') toast('✓ Termin wykonany','ok'); }
    window.__termDoneSave(done);
  }
  renderTerminyLive();
  if(typeof renderKalendarzLive==='function') renderKalendarzLive();
  try { if(typeof window.__odswiezCounters === 'function') window.__odswiezCounters(); } catch(e){ window.__danacoUsterka && window.__danacoUsterka(e, 'hub-nav.js:1352'); }
};

/* Pełna edycja terminu lokalnego: nazwa / data / typ / sprawa / dokumenty.
   Vault.terminy są read-only z UI. */
window.editTermin = function(id){
  const arr = __lsGet('danaco_terminy');
  const t = arr.find(x => x.id === id);
  if(!t){ if(typeof toast==='function') toast('Termin nie znaleziony','warn'); return; }
  const cases = __caseList() || [];
  const caseOpts = ['<option value="">— bez przypisania —</option>'].concat(
    cases.map(c => {
      const lbl = (c.sygnatura && c.sygnatura.indexOf('uzupe')<0 ? c.sygnatura + ' · ' : '') + (c.klient || c.folder);
      const sel = (c.id === t.caseId || c.folder === t.caseId) ? 'selected' : '';
      return `<option value="${c.id}" ${sel}>${(lbl||'').slice(0,55).replace(/</g,'&lt;')}</option>`;
    })
  ).join('');
  const typOpts = [
    ['rozprawa','Rozprawa'],['termin','Termin pisma'],['opl','Opłata'],
    ['doreczenie','Doręczenie'],['przypomnienie','Przypomnienie']
  ].map(([v,l]) => `<option value="${v}" ${t.type===v?'selected':''}>${l}</option>`).join('');

  // Lista dokumentów aktualnie przypisanej sprawy (do checkboxów)
  let docsHtml = '<div style="padding:10px;color:var(--text-4);font:400 var(--dn-fs-sm) system-ui;text-align:center">Wybierz sprawę żeby zobaczyć jej dokumenty.</div>';
  if(t.caseId){
    const c = cases.find(x => x.id === t.caseId || x.folder === t.caseId);
    if(c){
      const vc = (window.__VAULT_BY_FOLDER||{})[c.folder] || {};
      const sel = new Set(t.dokumenty || []);
      const docs = vc.dokumenty || [];
      if(docs.length){
        docsHtml = docs.map(d => {
          const lbl = (d.nazwa||'').slice(0,55);
          const checked = sel.has(d.id) ? 'checked' : '';
          return `<label class="term-edit-doc-row" style="display:flex;gap:10px;align-items:center;padding:6px 10px;cursor:pointer;border-radius:var(--dn-r-xs);font:400 var(--dn-fs-sm) 'Inter',system-ui"><input type="checkbox" class="term-edit-doc-cb" value="${d.id}" ${checked}><span style="font:600 var(--dn-fs-xs) 'JetBrains Mono',monospace;color:var(--gold-dark);min-width:48px">${d.id}</span><span>${lbl.replace(/</g,'&lt;')}</span></label>`;
        }).join('');
      } else {
        docsHtml = '<div style="padding:10px;color:var(--text-4);font:400 var(--dn-fs-sm) system-ui;text-align:center">Brak dokumentów w aktach.</div>';
      }
    }
  }

  const html = `<div id="__term-edit-modal" style="position:fixed;inset:0;background:rgba(12,31,20,0.45);z-index:calc(var(--dn-warstwa-dymek) + 4);display:flex;align-items:center;justify-content:center;padding:24px" onclick="if(event.target===this){document.getElementById('__term-edit-modal').remove()}">
    <div style="background:var(--card);border-radius:var(--dn-r-lg);max-width:680px;width:100%;box-shadow:0 20px 60px rgba(0,0,0,0.30);overflow:hidden">
      <div style="display:flex;justify-content:space-between;align-items:center;padding:18px 22px;border-bottom:1px solid var(--border-subtle)">
        <h3 style="font:500 var(--dn-fs-lg) 'Cormorant Garamond',Georgia,serif;color:var(--text);margin:0">✎ Edycja terminu</h3>
        <button onclick="document.getElementById('__term-edit-modal').remove()" style="background:transparent;border:none;font-size:var(--dn-fs-lg);cursor:pointer;color:var(--text-3);width:32px;height:32px;border-radius:var(--dn-r-xs)">✕</button>
      </div>
      <div style="padding:18px 22px;display:flex;flex-direction:column;gap:12px">
        <div style="display:grid;grid-template-columns:2fr 1fr 1fr;gap:10px">
          <div><label class="fld-label">Nazwa</label><input id="__te-name" class="fld-input" value="${(t.nazwa||'').replace(/"/g,'&quot;')}"></div>
          <div><label class="fld-label">Data</label><input id="__te-date" type="date" class="fld-input" value="${t.date||''}"></div>
          <div><label class="fld-label">Typ</label><select id="__te-type" class="fld-select">${typOpts}</select></div>
        </div>
        <div><label class="fld-label">Sprawa</label><select id="__te-case" class="fld-select">${caseOpts}</select></div>
        <div>
          <label class="fld-label">Powiązane dokumenty (z aktualnej sprawy)</label>
          <div id="__te-docs-list" style="max-height:200px;overflow-y:auto;padding:6px;border:1px solid var(--border);border-radius:var(--dn-r-sm);background:var(--surface)">${docsHtml}</div>
        </div>
      </div>
      <div style="display:flex;gap:8px;padding:14px 22px;justify-content:flex-end;background:var(--surface);border-top:1px solid var(--border-subtle)">
        <button class="btn ghost sm" onclick="document.getElementById('__term-edit-modal').remove()">Anuluj</button>
        <button class="btn gold sm" onclick="window.__saveTermEdit('${t.id}')" style="display:inline-flex;align-items:center;gap:6px"><svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M19 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11l5 5v11a2 2 0 0 1-2 2z"/><polyline points="17 21 17 13 7 13 7 21"/><polyline points="7 3 7 8 15 8"/></svg>Zapisz</button>
      </div>
    </div>
  </div>`;
  document.body.insertAdjacentHTML('beforeend', html);

  // Bind: zmiana sprawy → przerenderuj listę dokumentów
  document.getElementById('__te-case').addEventListener('change', ev => {
    const caseId = ev.target.value || '';
    const c = cases.find(x => x.id === caseId || x.folder === caseId);
    const list = document.getElementById('__te-docs-list');
    if(!c){ list.innerHTML = '<div style="padding:10px;color:var(--text-4);font:400 var(--dn-fs-sm) system-ui;text-align:center">Brak sprawy / brak przypisania.</div>'; return; }
    const vc = (window.__VAULT_BY_FOLDER||{})[c.folder] || {};
    const docs = vc.dokumenty || [];
    if(!docs.length){
      list.innerHTML = '<div style="padding:10px;color:var(--text-4);font:400 var(--dn-fs-sm) system-ui;text-align:center">Brak dokumentów w aktach.</div>';
      return;
    }
    list.innerHTML = docs.map(d => {
      const lbl = (d.nazwa||'').slice(0,55);
      return `<label class="term-edit-doc-row" style="display:flex;gap:10px;align-items:center;padding:6px 10px;cursor:pointer;border-radius:var(--dn-r-xs);font:400 var(--dn-fs-sm) 'Inter',system-ui"><input type="checkbox" class="term-edit-doc-cb" value="${d.id}"><span style="font:600 var(--dn-fs-xs) 'JetBrains Mono',monospace;color:var(--gold-dark);min-width:48px">${d.id}</span><span>${lbl.replace(/</g,'&lt;')}</span></label>`;
    }).join('');
  });
};

window.__saveTermEdit = function(id){
  const m = document.getElementById('__term-edit-modal');
  if(!m) return;
  const nazwa = (document.getElementById('__te-name').value || '').trim();
  const date = document.getElementById('__te-date').value || '';
  const type = document.getElementById('__te-type').value || 'termin';
  const caseId = document.getElementById('__te-case').value || '';
  const docs = Array.from(m.querySelectorAll('input.term-edit-doc-cb:checked')).map(cb => cb.value);
  if(!nazwa || !date){ if(typeof toast==='function') toast('Podaj nazwę i datę','warn'); return; }
  const arr = __lsGet('danaco_terminy');
  const idx = arr.findIndex(x => x.id === id);
  if(idx < 0) return;
  arr[idx].nazwa = nazwa;
  arr[idx].date = date;
  arr[idx].type = type;
  arr[idx].caseId = caseId;
  arr[idx].dokumenty = docs;
  __lsSet('danaco_terminy', arr);
  m.remove();
  renderTerminyLive();
  if(typeof renderKalendarzLive==='function') renderKalendarzLive();
  try { if(typeof window.__odswiezCounters === 'function') window.__odswiezCounters(); } catch(e){ window.__danacoUsterka && window.__danacoUsterka(e, 'hub-nav.js:1460'); }
  if(typeof toast==='function') toast('Termin zaktualizowany','ok');
};

/* Edycja powiązań dla istniejącego terminu lokalnego — modal z multi-select dokumentów sprawy.
   Vault.terminy są read-only z UI (komunikat). */
window.editTerminDokumenty = function(id){
  const arr = __lsGet('danaco_terminy');
  const t = arr.find(x => x.id === id);
  if(!t){ if(typeof toast==='function') toast('Termin nie znaleziony','warn'); return; }
  if(!t.caseId){ if(typeof toast==='function') toast('Termin nie ma przypisanej sprawy — nie ma do czego linkować dokumentów','warn'); return; }
  const cases = __caseList() || [];
  const c = cases.find(x => x.id === t.caseId || x.folder === t.caseId);
  if(!c){ if(typeof toast==='function') toast('Sprawa nie znaleziona','warn'); return; }
  const vc = (window.__VAULT_BY_FOLDER || {})[c.folder] || {};
  const docs = vc.dokumenty || [];
  const selected = new Set(t.dokumenty || []);
  const rows = docs.map(d => {
    const lbl = (d.nazwa||'').slice(0,60);
    const checked = selected.has(d.id) ? 'checked' : '';
    return `<label class="term-edit-row" style="display:flex;gap:10px;align-items:center;padding:8px 10px;cursor:pointer;border-radius:var(--dn-r-xs)"><input type="checkbox" class="term-edit-cb" value="${d.id}" ${checked}><span style="font:600 var(--dn-fs-xs) 'JetBrains Mono',monospace;color:var(--gold-dark);min-width:50px">${d.id}</span><span style="font:400 var(--dn-fs-base) 'Inter',system-ui;color:var(--text-2)">${lbl.replace(/</g,'&lt;')}</span></label>`;
  }).join('') || '<div style="padding:14px;color:var(--text-4);text-align:center">Brak dokumentów w aktach tej sprawy.</div>';
  const html = `<div id="__term-edit-modal" style="position:fixed;inset:0;background:rgba(12,31,20,0.45);z-index:calc(var(--dn-warstwa-dymek) + 4);display:flex;align-items:center;justify-content:center;padding:24px" onclick="if(event.target===this){document.getElementById('__term-edit-modal').remove()}">
    <div style="background:var(--card);border-radius:var(--dn-r-lg);max-width:600px;width:100%;box-shadow:0 20px 60px rgba(0,0,0,0.30);overflow:hidden">
      <div style="display:flex;justify-content:space-between;align-items:center;padding:18px 22px;border-bottom:1px solid var(--border-subtle)">
        <h3 style="font:500 var(--dn-fs-lg) 'Cormorant Garamond',Georgia,serif;color:var(--text);margin:0">Powiązanie z dokumentami</h3>
        <button onclick="document.getElementById('__term-edit-modal').remove()" style="background:transparent;border:none;font-size:var(--dn-fs-lg);cursor:pointer;color:var(--text-3);width:32px;height:32px;border-radius:var(--dn-r-xs)">✕</button>
      </div>
      <div style="padding:8px 22px;font:400 var(--dn-fs-sm) 'Inter',system-ui;color:var(--text-3);background:var(--surface);border-bottom:1px solid var(--border-subtle)">${(t.nazwa||'').replace(/</g,'&lt;')} · ${t.date} · ${(c.sygnatura||c.klient||c.folder).slice(0,60)}</div>
      <div style="padding:14px 22px;max-height:50vh;overflow-y:auto">${rows}</div>
      <div style="display:flex;gap:8px;padding:14px 22px;justify-content:flex-end;background:var(--surface);border-top:1px solid var(--border-subtle)">
        <button class="btn ghost sm" onclick="document.getElementById('__term-edit-modal').remove()">Anuluj</button>
        <button class="btn gold sm" onclick="window.__saveTermDoc('${t.id}')" style="display:inline-flex;align-items:center;gap:6px"><svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M19 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11l5 5v11a2 2 0 0 1-2 2z"/><polyline points="17 21 17 13 7 13 7 21"/><polyline points="7 3 7 8 15 8"/></svg>Zapisz</button>
      </div>
    </div>
  </div>`;
  document.body.insertAdjacentHTML('beforeend', html);
};
window.__saveTermDoc = function(id){
  const picked = Array.from(document.querySelectorAll('#__term-edit-modal .term-edit-cb:checked')).map(cb => cb.value);
  const arr = __lsGet('danaco_terminy');
  const idx = arr.findIndex(x => x.id === id);
  if(idx < 0) return;
  arr[idx].dokumenty = picked;
  __lsSet('danaco_terminy', arr);
  const m = document.getElementById('__term-edit-modal'); if(m) m.remove();
  renderTerminyLive();
  if(typeof toast==='function') toast(picked.length ? `Powiązano z ${picked.length} dok.` : 'Usunięto powiązania', 'ok');
};
/* Scala terminy: localStorage.danaco_terminy + vault.cases[].terminy.
   Zwraca jednolity format: {id,date,nazwa,type,caseId,_src,_vaultCase}
   _src ∈ {'local','vault'} — by widok rozróżniał usuwalność (vault read-only z UI). */
window.__zbierzWszystkieTerminy=function(){
  const today=new Date().toISOString().slice(0,10);
  const out=[];
  // (1) localStorage — ręcznie dodane
  try {
    __lsGet('danaco_terminy').forEach(t=>{
      if(!t || !t.date) return;
      out.push({
        id: t.id, date: t.date, nazwa: t.nazwa||'(termin)',
        type: t.type||'termin', caseId: t.caseId||'',
        dokumenty: Array.isArray(t.dokumenty) ? t.dokumenty : [],
        status: t.status || 'pending',
        done_at: t.done_at || '',
        _src:'local'
      });
    });
  } catch(e){ window.__danacoUsterka && window.__danacoUsterka(e, 'hub-nav.js:1528'); }
  // (2) vault.cases[].terminy — zaindeksowane z akt
  // (2b) vault.cases[].todo[]  — deadline + przypomnienie (zarządzenia wewnętrzne z silnika)
  // (2c) vault.cases[].zarzadzenia[] — deadline + przypomnienie (zarządzenia ręczne operatora)
  // (2d) vault.cases[].termin — top-level „najbliższy termin" sprawy (z modalu edycji)
  // Wszystkie te źródła muszą trafić do terminarza/kalendarza — wcześniej były ignorowane,
  // przez co ustawione „Termin: 2026-06-10" w zarządzeniu nie pojawiało się w kalendarzu.
  try {
    const cases=__caseList()||[];
    const kindToType={rozprawa:'rozprawa', oplata:'opl', doreczenie:'termin', termin:'termin', przypomnienie:'notatka'};
    const isoRx = /^\d{4}-\d{2}-\d{2}$/;
    const aktywne = z => z && !z.zakonczone && z.status !== 'archiwum' && z.status !== 'zakonczone' && z.status !== 'wykonane';
    cases.forEach(c=>{
      const vc=(window.__VAULT_BY_FOLDER||{})[c.folder]; if(!vc) return;
      // (2a) terminy proceduralne
      (vc.terminy||[]).forEach(t=>{
        if(!t || !t.data) return;
        if(!isoRx.test(String(t.data))) return;
        const nazwa = t.label || t.opis || t.rodzaj || 'Termin proceduralny';
        out.push({
          id: t.id || ('V_'+c.folder+'_'+t.data+'_'+(nazwa||'').slice(0,20)),
          date: t.data,
          nazwa: nazwa,
          type: kindToType[t.kind||'termin']||'termin',
          caseId: c.id,
          dokumenty: Array.isArray(t.dokumenty) ? t.dokumenty : [],
          status: 'pending',
          done_at: '',
          _src: 'vault',
          _vaultCase: c.folder
        });
      });
      // (2b+2c) deadline + przypomnienie z todo[] i zarzadzenia[]
      const dodajZeZrodla = (arr, srcKind) => {
        (arr||[]).forEach(z => {
          if(!aktywne(z)) return;
          const tytulBase = (z.tytul || (z.tresc||'').split('\n')[0] || srcKind).toString().slice(0,80);
          // deadline → typ "termin"
          if(z.deadline && isoRx.test(String(z.deadline))){
            out.push({
              id: 'V_'+c.folder+'_'+srcKind+'_'+z.id+'_dl',
              date: z.deadline,
              nazwa: '' + tytulBase,
              type: 'termin',
              caseId: c.id,
              dokumenty: [],
              status: 'pending',
              done_at: '',
              _src: 'vault',
              _vaultCase: c.folder,
              _zrodlo: srcKind
            });
          }
          // przypomnienie → typ "notatka" (oddzielne wydarzenie, nawet jeśli == deadline)
          if(z.przypomnienie && isoRx.test(String(z.przypomnienie)) && z.przypomnienie !== z.deadline){
            out.push({
              id: 'V_'+c.folder+'_'+srcKind+'_'+z.id+'_p',
              date: z.przypomnienie,
              nazwa: tytulBase,
              type: 'notatka',
              caseId: c.id,
              dokumenty: [],
              status: 'pending',
              done_at: '',
              _src: 'vault',
              _vaultCase: c.folder,
              _zrodlo: srcKind
            });
          }
        });
      };
      dodajZeZrodla(vc.todo,         'todo');
      dodajZeZrodla(vc.zarzadzenia,  'zarzadzenie');
      // (2c2) przypomnienia z Pulpitu (vc.przypomnienia[], kształt {kiedy,tytul}) — sierota wobec terminarza/kalendarza
      (vc.przypomnienia||[]).forEach(p=>{
        const d = String(p.kiedy || p.data || '');
        if(!isoRx.test(d)) return;
        const nazwa = (p.tytul || p.tresc || 'Przypomnienie').toString().slice(0,120);
        out.push({
          id: 'V_'+c.folder+'_przyp_'+d+'_'+nazwa.slice(0,20),
          date: d,
          nazwa: nazwa,
          type: 'notatka',
          caseId: c.id,
          dokumenty: [],
          status: 'pending',
          done_at: '',
          _src: 'vault',
          _vaultCase: c.folder,
          _zrodlo: 'przypomnienie'
        });
      });
      // (2d) top-level vc.termin (najbliższy termin sprawy z modalu edycji)
      if(vc.termin && isoRx.test(String(vc.termin)) && vc.termin !== '2099-12-31'){
        out.push({
          id: 'V_'+c.folder+'_caseTermin',
          date: vc.termin,
          nazwa: vc.termin_label || 'Najbliższy termin sprawy',
          type: 'termin',
          caseId: c.id,
          dokumenty: [],
          status: 'pending',
          done_at: '',
          _src: 'vault',
          _vaultCase: c.folder,
          _zrodlo: 'case_termin'
        });
      }
    });
  } catch(e){ console.warn('[DANACO] __zbierzWszystkieTerminy vault:',e); }
  // deduplikacja po (date, nazwa, caseId)
  const seen=new Set(); const dedup=[];
  out.forEach(t=>{ const k=t.date+'|'+(t.nazwa||'').slice(0,60)+'|'+(t.caseId||''); if(!seen.has(k)){ seen.add(k); dedup.push(t); } });
  // Aplikuj overrides z localStorage: done/hidden dla terminów vault.
  // Local terminy mają już własny .status; vault terminy nie — overlay przez Set.
  try {
    const doneSet   = (typeof window.__termDoneSet   === 'function') ? window.__termDoneSet()   : new Set();
    const hiddenSet = (typeof window.__termHiddenSet === 'function') ? window.__termHiddenSet() : new Set();
    return dedup.map(t => {
      const overlayDone = doneSet.has(t.id);
      const overlayHidden = hiddenSet.has(t.id);
      return Object.assign({}, t, {
        status: overlayDone ? 'done' : t.status,
        _hidden: overlayHidden
      });
    });
  } catch(_){ return dedup; }
};

// Helper — odwrotny indeks: dla danego (case_folder, doc_id) zwraca listę powiązanych terminów.
// Używany przez hub-docs.js do pokazania badge'a „N termin(y)" przy dokumencie.
window.__terminyDlaDokumentu = function(caseFolder, docId){
  if(!caseFolder || !docId) return [];
  try {
    const all = window.__zbierzWszystkieTerminy ? window.__zbierzWszystkieTerminy() : [];
    return all.filter(t => {
      // Match po caseFolder: dla vault porównaj _vaultCase, dla local — caseId może być folderem lub id
      const tFolder = t._vaultCase || t.caseId;
      if(tFolder !== caseFolder && t.caseId !== caseFolder) return false;
      return (t.dokumenty||[]).includes(docId);
    });
  } catch(e){ return []; }
};

// Helper — znajdź metadane dokumentu (nazwa, ext) po (caseFolder, docId) w vault.
window.__lookupDoc = function(caseFolder, docId){
  if(!caseFolder || !docId) return null;
  const vc = (window.__VAULT_BY_FOLDER || {})[caseFolder]; if(!vc) return null;
  return (vc.dokumenty||[]).find(d => d.id === docId) || null;
};

/* Render KPI pilności (3 kafelki) — klik filtruje listę po bucket. */
window.renderTerminyKPI = function(){
  const bar = document.getElementById('term-kpi-bar'); if(!bar) return;
  const today = new Date().toISOString().slice(0,10);
  const all = __zbierzWszystkieTerminy().filter(t => t.status !== 'done' && t.date >= today);
  let crit3=0, soon7=0, next30=0;
  const __t0 = new Date(); __t0.setHours(0,0,0,0);  // lokalna północ
  all.forEach(t => {
    const dni = Math.round((new Date(String(t.date).slice(0,10).replace(/-/g,'/')) - __t0) / 86400000);
    if(dni <= 3) crit3++;
    else if(dni <= 7) soon7++;
    else if(dni <= 30) next30++;
  });
  const view = window.__termView || { bucket:'all' };
  const card = (id, label, n, sub, color) => {
    const active = view.bucket === id ? ' term-kpi-card-active' : '';
    return `<button class="term-kpi-card${active}" data-bucket="${id}" style="--accent:${color}">
      <div class="term-kpi-card-lbl">${label}</div>
      <div class="term-kpi-card-val">${n}</div>
      <div class="term-kpi-card-sub">${sub}</div>
    </button>`;
  };
  bar.innerHTML = `
    ${card('all',    'Wszystkie nadchodzące', all.length, 'aktywne (≤ wszystkie dni)', 'var(--text-2)')}
    ${card('crit3',  'KRYTYCZNE',             crit3,      '≤ 3 dni',                   'var(--red)')}
    ${card('soon7',  'Nadchodzące',           soon7,      '4–7 dni',                   'var(--amber)')}
    ${card('next30', 'W tym miesiącu',        next30,     '8–30 dni',                  'var(--steel)')}
  `;
  bar.querySelectorAll('.term-kpi-card').forEach(el => {
    el.addEventListener('click', () => {
      window.__termView.bucket = el.dataset.bucket;
      renderTerminyKPI();
      renderTerminyLive();
    });
  });
};

window.renderTerminyLive=function(){
  const list=document.getElementById('terminy-list'); if(!list) return;
  __fillSelect('term-case','case');
  const view = window.__termView || { viewMode:'pending', bucket:'all' };
  // Toolbar przełącznika — synchronizacja stanu .active
  document.querySelectorAll('#term-view-switch .term-view-btn').forEach(b => {
    b.classList.toggle('active', b.dataset.mode === view.viewMode);
    if(!b.__bound){
      b.__bound = true;
      b.addEventListener('click', () => {
        window.__termView.viewMode = b.dataset.mode;
        renderTerminyKPI();
        renderTerminyLive();
      });
    }
  });

  // KPI bar render
  renderTerminyKPI();

  const today = new Date().toISOString().slice(0,10);
  let arr = __zbierzWszystkieTerminy();

  // Filtr widoku: aktywne (pending) / archiwalne (done lub przeszłe) / wszystkie / ukryte
  if(view.viewMode === 'pending'){
    arr = arr.filter(t => !t._hidden && t.status !== 'done' && t.date >= today);
  } else if(view.viewMode === 'archived'){
    arr = arr.filter(t => !t._hidden && (t.status === 'done' || t.date < today));
  } else if(view.viewMode === 'hidden'){
    arr = arr.filter(t => t._hidden);
  } else { // 'all'
    arr = arr.filter(t => !t._hidden);
  }
  // Bucket filtr: ≤3 / ≤7 / ≤30 / all (dotyczy tylko aktywnych — archived/hidden ignorują)
  if(view.bucket !== 'all' && view.viewMode !== 'archived' && view.viewMode !== 'hidden'){
    arr = arr.filter(t => {
      const dni = Math.ceil((window.__locD(t.date) - new Date()) / 86400000);
      if(view.bucket === 'crit3')  return dni <= 3 && dni >= 0;
      if(view.bucket === 'soon7')  return dni >= 4 && dni <= 7;
      if(view.bucket === 'next30') return dni >= 8 && dni <= 30;
      return true;
    });
  }

  arr.sort((a,b) => a.date.localeCompare(b.date));

  if(!arr.length){
    const msg = view.viewMode === 'hidden'
      ? 'Brak ukrytych terminów. Tu trafiają vault-terminy oznaczone przyciskiem × (przywracalne).'
      : view.viewMode === 'archived'
        ? 'Brak archiwalnych terminów. Tu pojawią się terminy oznaczone jako „wykonane" i te z przeszłą datą.'
        : view.bucket !== 'all'
          ? `Brak terminów w wybranym zakresie (${view.bucket==='crit3'?'≤3 dni':view.bucket==='soon7'?'4–7 dni':'8–30 dni'}). Kliknij „Wszystkie" w KPI by zobaczyć całość.`
          : 'Brak nadchodzących terminów. Dodaj termin powyżej lub uruchom analizę spraw — terminy z akt pojawią się tu automatycznie.';
    list.innerHTML = `<div class="note-empty">${msg}</div>`;
    return;
  }

  list.innerHTML = arr.map(t => {
    const dni = Math.ceil((window.__locD(t.date) - new Date()) / 86400000);
    const isDone = t.status === 'done';
    const isPast = !isDone && t.date < today;
    // Klasy kolorystyczne: status wykonano > przeszły > pilność
    const cls = isDone ? 'done' : isPast ? 'past' : (dni<=3?'high crit3' : dni<=7?'high' : dni<=30?'med' : 'low');
    const tc = isDone ? 'norm' : (dni<=7?'crit' : dni<=30?'amber' : 'norm');
    const cn = __caseNameById(t.caseId);
    const ti = __termTypInfo(t.type);

    // Powiązane dokumenty (chipy)
    const caseFolder = t._vaultCase || t.caseId;
    const docs = (t.dokumenty||[]).map(docId => {
      const d = __lookupDoc(caseFolder, docId);
      if(!d){
        return `<span class="term-doc-chip-r" style="background:rgba(0,0,0,0.04);color:var(--text-4);padding:2px 8px;border-radius:var(--dn-r-xl);font:600 var(--dn-fs-xs) 'JetBrains Mono',monospace" title="Dokument ${docId} nie znaleziony">${docId}</span>`;
      }
      const rel = (d.sciezka_wzgledna||'').split('/').map(encodeURIComponent).join('/');
      const url = '/pliki/' + encodeURIComponent(caseFolder) + '/' + rel;
      const lbl = (d.nazwa||'').slice(0,28);
      return `<a class="term-doc-chip-r" href="${url}" target="_blank" rel="noopener" style="display:inline-flex;align-items:center;gap:5px;background:var(--gold-ghost);color:var(--gold-dark);padding:2px 9px;border-radius:var(--dn-r-xl);font:500 var(--dn-fs-xs) 'Inter',system-ui;text-decoration:none;border:1px solid var(--gold)" title="${(d.nazwa||'').replace(/"/g,'&quot;')} — kliknij aby otworzyć"><span style="font-family:'JetBrains Mono',monospace;font-weight:700">${docId}</span><span>${lbl.replace(/</g,'&lt;')}${(d.nazwa||'').length>28?'…':''}</span></a>`;
    }).join(' ');
    const docsLine = docs ? `<div class="urgency-docs" style="display:flex;flex-wrap:wrap;gap:5px;margin-top:6px;align-items:center"><span style="font:500 var(--dn-fs-xs) 'Inter',system-ui;color:var(--text-3);text-transform:uppercase;letter-spacing:0.08em">powiązane:</span> ${docs}</div>` : '';

    const srcBadge = t._src==='vault'
      ? '<span style="color:var(--gold-dark);font-weight:600;font-size:var(--dn-fs-xs);letter-spacing:0.06em;text-transform:uppercase" title="Termin zaindeksowany z akt sprawy">AKTA</span>'
      : '';
    const doneBadge = isDone
      ? '<span style="color:var(--green);font-weight:700;font-size:var(--dn-fs-xs);letter-spacing:0.06em;text-transform:uppercase">✓ wykonany</span>'
      : isPast ? '<span style="color:var(--text-4);font-weight:600;font-size:var(--dn-fs-xs);letter-spacing:0.06em;text-transform:uppercase">⊘ przeszły</span>' : '';

    // Checkbox status — działa dla obu źródeł (local przez status, vault przez localStorage Set)
    const doneCb = `<label class="term-row-done" title="${isDone?'Oznacz jako nie-wykonane':'Oznacz jako wykonane'}"><input type="checkbox" ${isDone?'checked':''} onclick="event.stopPropagation();toggleTerminDone('${t.id}')"></label>`;

    // Akcje per-wiersz: edycja inline tylko dla local; vault → przycisk „otwórz sprawę"
    const safeCaseId = String(t.caseId || '').replace(/'/g, "\\'");
    const editBtn = t._src==='local'
      ? `<button class="nc-del" onclick="editTermin('${t.id}')" title="Edytuj termin (nazwa/data/typ/sprawa/dokumenty)" style="background:transparent;color:var(--gold-dark)">✎</button>`
      : (t.caseId ? `<button class="nc-del" onclick="openCase('${safeCaseId}')" title="Otwórz sprawę — termin pochodzi z akt, edytuj w macierzystej sekcji" style="background:transparent;color:var(--gold-dark)">↗</button>` : '');
    const linkBtn = t._src==='local'
      ? `<button class="nc-del" onclick="editTerminDokumenty('${t.id}')" title="Edytuj powiązane dokumenty" style="background:transparent;color:var(--gold-dark)"><svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71"/><path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71"/></svg></button>`
      : '';
    // Delete/hide — działa dla obu (local: hard delete, vault: soft hide z przywracaniem)
    const isHidden = view.viewMode === 'hidden';
    const delBtn = isHidden
      ? `<button class="nc-del" onclick="unhideTermin('${t.id}')" title="Przywróć (cofnij ukrycie)" style="background:transparent;color:var(--green)">↻</button>`
      : `<button class="nc-del" onclick="delTermin('${t.id}')" title="${t._src==='local'?'Usuń termin':'Ukryj z listy (przywracalne)'}">×</button>`;

    // Pasek lewy: kolor typu (priorytet) gdy pending; pilność (czerwień) gdy ≤3 dni
    const barStyle = isDone ? '' : `background:${ti.col}`;
    const titleStyle = isDone ? 'text-decoration:line-through;opacity:0.6' : '';

    return `<div class="urgency-row ${cls}">
      ${doneCb}
      <div class="urgency-bar ${cls}" style="${barStyle}"></div>
      <div class="urgency-body">
        <div class="urgency-title" style="${titleStyle}"><span class="term-typ-ic" style="color:${ti.col}">${ti.ic}</span> ${String(t.nazwa).replace(/</g,'&lt;')}</div>
        <div class="urgency-meta">${new Date(t.date).toLocaleDateString("pl-PL")} · <span style="color:${ti.col};font-weight:600">${ti.lbl}</span>${cn?' · '+cn:''} ${srcBadge} ${doneBadge}</div>
        ${docsLine}
      </div>
      <div class="row" style="gap:4px;align-items:center">
        <span class="urgency-time ${tc}">${isDone ? '—' : (dni>=0?dni+' dni':Math.abs(dni)+' dni temu')}</span>
        ${editBtn}${linkBtn}${delBtn}
      </div>
    </div>`;
  }).join('');
};
(function(){
  function patch3(){ if(typeof window.goTab!=='function'){ setTimeout(patch3,200); return; }
    const _g=window.goTab; window.goTab=function(t){ const r=_g.apply(this,arguments); try{ if(t==='terminy') renderTerminyLive(); }catch(e){ window.__danacoUsterka && window.__danacoUsterka(e, 'hub-nav.js:1843'); } return r; }; }
  patch3();
  (function r(){ if(__caseList().length){ try{ renderTerminyLive(); if(typeof window.__odswiezCounters === 'function') window.__odswiezCounters(); }catch(e){ window.__danacoUsterka && window.__danacoUsterka(e, 'hub-nav.js:1845'); } } else setTimeout(r,600); })();
})();

/* ═══ MATERIAŁY POMOCNICZE ═══ */
let __curMat=null;
window.addMatText=function(){
  const n=document.getElementById('mp-name'),k=document.getElementById('mp-kat');
  if(!n||!n.value.trim()){ if(typeof toast==='function')toast('Podaj nazwę materiału','warn'); return; }
  const arr=__lsGet('danaco_materialy');
  const o={id:'M'+Date.now(),nazwa:n.value.trim(),kat:k?k.value:'Inne',tresc:'<h3>'+n.value.trim()+'</h3><p>[treść materiału]</p>',ext:'html',fileName:''};
  arr.unshift(o);__lsSet('danaco_materialy',arr);n.value='';renderMat();editMat(o.id);
};
window.uploadMat=function(ev){
  const f=ev.target.files&&ev.target.files[0]; if(!f) return;
  const k=document.getElementById('mp-kat'); const ext=(f.name.split('.').pop()||'').toLowerCase();
  const arr=__lsGet('danaco_materialy');
  const o={id:'M'+Date.now(),nazwa:f.name.replace(/\.[^.]+$/,''),kat:k?k.value:'Inne',ext:ext,tresc:'',fileName:f.name,rozmiar:Math.round(f.size/1024)};
  if(ext==='txt'||ext==='html'){ const rd=new FileReader();rd.onload=e=>{o.tresc=ext==='txt'?'<pre>'+e.target.result.replace(/</g,'&lt;')+'</pre>':e.target.result;arr.unshift(o);__lsSet('danaco_materialy',arr);renderMat();if(typeof toast==='function')toast('Materiał wgrany','ok');};rd.readAsText(f);}
  else { arr.unshift(o);__lsSet('danaco_materialy',arr);renderMat();if(typeof toast==='function')toast('Materiał wgrany (referencja)','ok'); }
  ev.target.value='';
};
window.editMat=function(id){const o=__lsGet('danaco_materialy').find(x=>x.id===id);if(!o)return;__curMat=id;document.getElementById('mp-ed-title').textContent=o.nazwa;document.getElementById('mp-editor').innerHTML=o.tresc||'<p>(plik '+(o.fileName||'')+')</p>';document.getElementById('mp-editor-wrap').style.display='block';document.getElementById('mp-editor-wrap').scrollIntoView({behavior:'smooth'});};
window.saveMat=function(){if(!__curMat)return;const arr=__lsGet('danaco_materialy');const o=arr.find(x=>x.id===__curMat);if(!o)return;o.tresc=document.getElementById('mp-editor').innerHTML;__lsSet('danaco_materialy',arr);renderMat();if(typeof toast==='function')toast('Materiał zapisany','ok');};
window.closeMatEditor=function(){document.getElementById('mp-editor-wrap').style.display='none';__curMat=null;};
window.delMat=function(id){__lsSet('danaco_materialy',__lsGet('danaco_materialy').filter(x=>x.id!==id));renderMat();};
window.renderMat=function(){
  const list=document.getElementById('mp-list');if(!list)return;
  const f=(document.getElementById('mp-filter')||{}).value||'';
  let arr=__lsGet('danaco_materialy');if(f)arr=arr.filter(x=>x.kat===f);
  const cnt=document.getElementById('mp-count');if(cnt)cnt.textContent=arr.length;
  if(!arr.length){list.innerHTML='<div class="note-empty">Brak materiałów. Wgraj plik lub utwórz notatkę.</div>';return;}
  list.innerHTML=arr.map(o=>{const fb=o.fileName?'<span class="nc-date">'+o.fileName+(o.rozmiar?' · '+o.rozmiar+' KB':'')+'</span>':'';const ed=o.tresc?'<button class="btn ghost sm" onclick="editMat(\''+o.id+'\')">✎ Edytuj</button>':'';return '<div class="note-card"><div class="nc-head"><div class="row" style="gap:8px;align-items:center"><span class="nc-case">'+o.kat+'</span>'+fb+'</div><button class="nc-del" onclick="delMat(\''+o.id+'\')">×</button></div><div class="nc-title">'+o.nazwa.replace(/</g,'&lt;')+'</div><div class="row" style="margin-top:8px">'+ed+'</div></div>';}).join('');
};
(function(){function pm(){if(typeof window.goTab!=='function'){setTimeout(pm,200);return;}const _g=window.goTab;window.goTab=function(t){const r=_g.apply(this,arguments);try{if(t==='materialy-pom')renderMat();}catch(e){ window.__danacoUsterka && window.__danacoUsterka(e, 'hub-nav.js:1878'); }return r;};}pm();})();

/* ═══════════ ANALITYKA KANCELARII — render z realnych danych ═══════════ */
(function(){
  /* Kanon: zrodlo/wartosci-html.js — patrz uwaga przy pierwszej definicji. */
  function esc(x){
    if(typeof window.__danacoWTekscie === 'function') return window.__danacoWTekscie(x);
    return String(x==null?'':x).replace(/[&<>]/g,function(c){return{'&':'&amp;','<':'&lt;','>':'&gt;'}[c];});
  }
  function grp(arr,keyFn){const m={};arr.forEach(function(x){var k=keyFn(x)||'—';m[k]=(m[k]||0)+1;});return m;}
  function sortPairs(m){return Object.keys(m).map(function(k){return[k,m[k]];}).sort(function(a,b){return b[1]-a[1];});}
  function distCard(title,sub,pairs,total){
    var rows=pairs.length?pairs.map(function(p){
      var pct=total?Math.round(p[1]/total*100):0;
      return '<div class="an-list-item"><span class="l">'+esc(p[0])+'</span><span class="v">'+p[1]+' ('+pct+'%)</span></div>';
    }).join(''):'<div class="an-list-item"><span class="l" style="color:var(--text-4)">Brak danych</span><span class="v">0</span></div>';
    return '<div class="an-card"><div class="an-card-h"><div class="an-card-title">'+title+'</div><div class="an-card-sub">'+sub+'</div></div><div class="an-list">'+rows+'</div></div>';
  }
  function barsCard(title,rows){
    var body=rows.length?rows.map(function(r){
      var cls=r.pct>=75?'over':(r.pct<40?'under':'');
      return '<div class="bars-row" style="grid-template-columns:160px 1fr 60px"><div class="bars-label">'+esc(r.label)+'</div><div class="bars-track"><div class="bars-fill '+cls+'" style="width:'+r.pct+'%"></div></div><div class="bars-value"><strong>'+r.val+'</strong></div></div>';
    }).join(''):'<div style="padding:16px;color:var(--text-4);font:400 var(--dn-fs-base) system-ui">Brak danych.</div>';
    return '<div class="card"><div class="card-head"><div class="card-title">'+title+'</div></div><div class="card-body"><div class="bars-wrap" style="padding:0;border:none;box-shadow:none;background:transparent">'+body+'</div></div></div>';
  }
  function listCard(title,items){
    var body=items.length?items.map(function(it){
      return '<div class="an-list-item"><span class="l">'+esc(it.l)+'</span><span class="v">'+esc(it.v)+'</span></div>';
    }).join(''):'<div class="an-list-item"><span class="l" style="color:var(--text-4)">Brak nadchodzących terminów</span><span class="v">—</span></div>';
    return '<div class="card"><div class="card-head"><div class="card-title">'+title+'</div></div><div class="card-body"><div class="an-list">'+body+'</div></div></div>';
  }
  function kpi(label,val,sub,cls){return '<div class="kpi"><div class="kpi-label">'+label+'</div><div class="kpi-value">'+val+'</div>'+(sub?'<div class="kpi-sub '+(cls||'')+'">'+sub+'</div>':'')+'</div>';}

  window.renderAnalityka=function(){
    if(!document.getElementById('an-kpi'))return;
    var cases=(typeof __caseList==='function')?__caseList():[];
    var docs=(typeof DOCS!=='undefined')?DOCS:[];
    var terminy=__lsGet('danaco_terminy'), pisma=__lsGet('danaco_pisma'),
        notatki=__lsGet('danaco_notatki'), zarz=__lsGet('danaco_zarzadzenia');
    var total=cases.length;

    // KPI: terminy w ciągu 30 dni
    var today=new Date(); today.setHours(0,0,0,0);
    var in30=new Date(today.getTime()+30*864e5);
    var term30=terminy.filter(function(t){var d=new Date(t.date);return d>=today&&d<=in30;});
    document.getElementById('an-kpi').innerHTML=
      kpi('Sprawy ogółem',total,'w bazie')+
      kpi('Dokumenty',docs.length,(notatki.length+zarz.length)+' notatek/zarządzeń')+
      kpi('Terminy · 30 dni',term30.length,terminy.length+' łącznie',term30.length?'amber':'')+
      kpi('Pisma robocze',pisma.length,'w toku');

    // GRID 1: rozkłady
    var byRezim=sortPairs(grp(cases,function(c){return c.rezim&&c.rezim!=='—'?c.rezim:'(nieokreślony)';}));
    var byEtap=sortPairs(grp(cases,function(c){return c.etap&&c.etap!=='—'?c.etap:'(nieokreślony)';})).slice(0,7);
    var byKlient=sortPairs(grp(cases,function(c){return c.klient&&c.klient!=='—'?c.klient:(c.folder||'—');})).slice(0,7);
    document.getElementById('an-grid-1').innerHTML=
      distCard('Rozkład wg reżimu','wszystkie sprawy',byRezim,total)+
      distCard('Rozkład wg etapu','najczęstsze',byEtap,total)+
      distCard('Najwięksi klienci','wg liczby spraw',byKlient,total);

    // GRID 2: dokumenty wg sprawy + nadchodzące terminy
    var docByCase={};
    docs.forEach(function(d){var k=d.case_id||'—';docByCase[k]=(docByCase[k]||0)+1;});
    var maxDocs=Math.max(1,...Object.values(docByCase).concat([1]));
    var docRows=sortPairs(docByCase).slice(0,8).map(function(p){
      var c=cases.find(function(x){return String(x.folder)===String(p[0])||String(x.id)===String(p[0]);});
      var label=c?__caseLabel(c):p[0];
      return {label:String(label).slice(0,28),val:p[1],pct:Math.round(p[1]/maxDocs*100)};
    });
    var termItems=term30.slice().sort(function(a,b){return a.date.localeCompare(b.date);}).slice(0,8).map(function(t){
      var nm=__caseNameById(t.caseId); var d=new Date(t.date);
      var dd=String(d.getDate()).padStart(2,'0')+'.'+String(d.getMonth()+1).padStart(2,'0');
      return {l:(t.nazwa||'termin')+(nm?' · '+nm.slice(0,24):''),v:dd};
    });
    document.getElementById('an-grid-2').innerHTML=
      barsCard('Dokumenty wg sprawy',docRows)+
      listCard('Nadchodzące terminy · 30 dni',termItems);
  };

  function hook(){ if(typeof window.goTab!=='function'){setTimeout(hook,200);return;}
    var _g=window.goTab; window.goTab=function(t){var r=_g.apply(this,arguments);try{if(t==='analityka')renderAnalityka();}catch(e){ window.__danacoUsterka && window.__danacoUsterka(e, 'hub-nav.js:1954'); }return r;}; }
  hook();
  (function r(){ try{ if((typeof __caseList==='function')&&__caseList().length){ renderAnalityka(); return; } }catch(e){ window.__danacoUsterka && window.__danacoUsterka(e, 'hub-nav.js:1956'); } setTimeout(r,600); })();
})();


/* ═══ KALENDARZ ↔ TERMINARZ — most: terminy z Terminarza widoczne w Kalendarzu ═══ */
/* Naprawa audytu: renderKalendarzLive było wywoływane (addTermin/delTermin), ale niezdefiniowane. */
window.renderKalendarzLive = function(){
  try{
    if(typeof EVENTS==='undefined' || typeof renderCalendar!=='function') return;
    // Usuń poprzednio wstrzyknięte (zostawiamy tylko 'swieto' i rzeczy bez _src='terminarz'/'vault')
    for(var i=EVENTS.length-1;i>=0;i--){
      var s=EVENTS[i] && EVENTS[i]._src;
      if(s==='terminarz' || s==='vault') EVENTS.splice(i,1);
    }
    var all = (typeof window.__zbierzWszystkieTerminy==='function') ? window.__zbierzWszystkieTerminy() : [];
    all.forEach(function(t){
      EVENTS.push({
        date: t.date,
        type: t.type || 'termin',
        title: t.nazwa,
        sygn: __caseNameById(t.caseId) || '',
        _src: t._src==='vault' ? 'vault' : 'terminarz',
        _caseId: t.caseId || ''
      });
    });
    renderCalendar();
  }catch(e){ console.warn('[DANACO] renderKalendarzLive:',e); }
};
(function(){
  function pk(){ if(typeof window.goTab!=='function'){ setTimeout(pk,200); return; }
    var _g=window.goTab; window.goTab=function(t){ var r=_g.apply(this,arguments); try{ if(t==='terminy') renderKalendarzLive(); }catch(e){ window.__danacoUsterka && window.__danacoUsterka(e, 'hub-nav.js:1986'); } return r; }; }
  pk();
  (function r(){ if(__caseList().length){ try{ renderKalendarzLive(); }catch(e){ window.__danacoUsterka && window.__danacoUsterka(e, 'hub-nav.js:1988'); } } else setTimeout(r,700); })();
})();
