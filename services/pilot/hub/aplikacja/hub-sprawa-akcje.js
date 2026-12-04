// Copyright (c) 2026 Danaco Official | Danaco Holding Group Sp. z o.o. All rights reserved.
// Use is subject to license terms: see the LICENSE file or https://www.danaco-group.pl
// https://github.com/DanacoOfficial | support@danaco-group.pl
/* ═════════════════════════════════════════════════════════════
   DANACO HUB — Akcje spraw + monitor zleceń Claude
   1. toggleCasePortal()   — doręczenia przez Portal Informacyjny (baner)
   2. toggleCasePriority() — gwiazdka priorytetu (baner / karta listy)
   3. deleteCaseHub()      — usuwanie sprawy (vault + folder → _usuniete)
   4. openZleceniaModal()  — co poszło do Claude (inbox/outbox MCP)
   5. pobierzZalegle()     — hurtowy ZIP zaległych wyników Claude
   ═════════════════════════════════════════════════════════════ */
(function(){
  const API = (typeof window.__DANACO_API_BASE__ === 'string') ? window.__DANACO_API_BASE__ : '';
  const esc = s => String(s==null?'':s).replace(/[&<>"]/g, c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));
  const toast = (m,k) => (typeof window.toast==='function') ? window.toast(m,k||'ok') : console.debug('[akcje]',m);

  function getCase(id){
    let c = null;
    try {
      if(id && typeof CASES !== 'undefined') c = CASES.find(x => x.id === id || x.folder === id) || null;
      if(!c && typeof CURRENT_CASE !== 'undefined') c = CURRENT_CASE;
    } catch(e){ window.__danacoUsterka && window.__danacoUsterka(e, 'hub-sprawa-akcje.js:19'); }
    return c;
  }

  async function patchCase(c, patch){
    const r = await fetch(API + '/api/case/' + encodeURIComponent(c.id || c.folder) + '/merge', {
      method:'POST', headers:{'Content-Type':'application/json'}, body: JSON.stringify(patch)
    });
    if(!r.ok) throw new Error('HTTP ' + r.status);
    // Serwer zwraca pełny zaktualizowany obiekt sprawy — to jest źródło prawdy.
    // Aktualizujemy nim stan lokalny zamiast zgadywać efekt merge po stronie klienta.
    let srv = null;
    try { const j = await r.json(); srv = j && j.case; } catch(e){ window.__danacoUsterka && window.__danacoUsterka(e, 'hub-sprawa-akcje.js:31'); }
    const src = srv || patch;
    Object.assign(c, src);
    if(c._vault_raw) Object.assign(c._vault_raw, src);
    try { if(typeof CURRENT_CASE!=='undefined' && CURRENT_CASE && (CURRENT_CASE.id===c.id)) Object.assign(CURRENT_CASE, src); } catch(e){ window.__danacoUsterka && window.__danacoUsterka(e, 'hub-sprawa-akcje.js:35'); }
    rerender();
    // Pełny cykl (vault → wszystkie renderery) dociera ~250 ms później przez
    // hook fetch w hub-autorefresh.js; rerender() wyżej daje natychmiastowy efekt.
  }

  function rerender(){
    try { if(typeof renderCaseViewHeader === 'function' && document.getElementById('cv-hdr') && document.getElementById('cv-hdr').innerHTML) renderCaseViewHeader(); } catch(e){ window.__danacoUsterka && window.__danacoUsterka(e, 'hub-sprawa-akcje.js:42'); }
    try { if(typeof renderCases === 'function') renderCases(); } catch(e){ window.__danacoUsterka && window.__danacoUsterka(e, 'hub-sprawa-akcje.js:43'); }
    try { if(typeof window.__renderSidebarCases === 'function') window.__renderSidebarCases(); } catch(e){ window.__danacoUsterka && window.__danacoUsterka(e, 'hub-sprawa-akcje.js:44'); }
    try { if(typeof window.__odswiezCounters === 'function') window.__odswiezCounters(); } catch(e){ window.__danacoUsterka && window.__danacoUsterka(e, 'hub-sprawa-akcje.js:45'); }
    try { if(typeof renderPulpitSprawy === 'function') renderPulpitSprawy(); } catch(e){ window.__danacoUsterka && window.__danacoUsterka(e, 'hub-sprawa-akcje.js:46'); }
    try { if(typeof renderBanner === 'function') renderBanner(); } catch(e){ window.__danacoUsterka && window.__danacoUsterka(e, 'hub-sprawa-akcje.js:47'); }
  }

  // ── 1. Portal Informacyjny ──────────────────────────────────
  window.toggleCasePortal = async function(id){
    const c = getCase(id);
    if(!c){ toast('Brak aktywnej sprawy','warn'); return; }
    const nowy = !((c.portal_doreczenia !== undefined ? c.portal_doreczenia : (c._vault_raw||{}).portal_doreczenia) === true);
    try {
      await patchCase(c, {portal_doreczenia: nowy});
      toast(nowy ? 'Doręczenia przez Portal Informacyjny: AKTYWNE' : 'Doręczenia przez Portal Informacyjny: wyłączone', 'ok');
    } catch(e){ toast('Błąd zapisu: '+e.message,'warn'); }
  };

  // ── 2. Gwiazdka priorytetu ──────────────────────────────────
  window.toggleCasePriority = async function(id){
    const c = getCase(id);
    if(!c){ toast('Brak aktywnej sprawy','warn'); return; }
    const nowy = !((c._priority !== undefined ? c._priority : (c._vault_raw||{})._priority) === true);
    try {
      await patchCase(c, {_priority: nowy});
      toast(nowy ? '★ Sprawa oznaczona jako priorytetowa' : '☆ Priorytet zdjęty', 'ok');
    } catch(e){ toast('Błąd zapisu: '+e.message,'warn'); }
  };

  // ── 3. Usuwanie sprawy ──────────────────────────────────────
  window.deleteCaseHub = async function(id){
    const c = getCase(id);
    if(!c){ toast('Brak aktywnej sprawy','warn'); return; }
    const label = c.sygnatura || c.klient || c.folder || c.id;
    if(!confirm('Usunąć sprawę „' + label + '" z aplikacji?\n\n' +
                '• wpis zniknie z rejestru (vault ma backup)\n' +
                '• folder akt zostanie przeniesiony do _usuniete (nic nie ginie z dysku)\n\n' +
                'Kontynuować?')) return;
    try {
      const r = await fetch(API + '/api/case/' + encodeURIComponent(c.id || c.folder), {method:'DELETE'});
      if(!r.ok){ toast('Błąd usuwania: HTTP '+r.status,'warn'); return; }
      toast('Sprawa usunięta. Folder akt w _usuniete.','ok');
      setTimeout(()=>location.reload(), 900);
    } catch(e){ toast('Błąd: '+e.message,'warn'); }
  };

  // ── 4. Monitor zleceń Claude ────────────────────────────────
  const STATUS_KOLOR = {
    'NOWE':'var(--amber,#8A6820)', 'PRZETWARZANE':'var(--steel,#4A7090)', 'CZEKA_NA_OPERATORA':'var(--red,#A04040)',
    'GOTOWE':'var(--green,#4A7A60)', 'OK':'var(--green,#4A7A60)', 'BLAD':'var(--red,#A04040)'
  };
  const STATUS_LABEL = {
    'NOWE':'w kolejce', 'PRZETWARZANE':'w toku', 'CZEKA_NA_OPERATORA':'czeka na Ciebie',
    'GOTOWE':'✓ gotowe', 'OK':'✓ gotowe', 'BLAD':'✗ błąd'
  };

  window.openZleceniaModal = async function(){
    let m = document.getElementById('zlecenia-modal');
    if(m) m.remove();
    m = document.createElement('div');
    m.id = 'zlecenia-modal';
    m.style.cssText = 'position:fixed;inset:0;background:rgba(0,0,0,0.55);z-index:calc(var(--dn-warstwa-powiadomienie) + 5);display:flex;align-items:center;justify-content:center;padding:20px';
    m.onclick = e => { if(e.target===m) m.remove(); };
    m.innerHTML = '<div style="background:var(--card,#fff);border-radius:var(--dn-r-lg);max-width:980px;width:100%;max-height:90vh;display:flex;flex-direction:column;box-shadow:0 20px 60px rgba(0,0,0,0.3);overflow:hidden">'
      + '<div style="display:flex;justify-content:space-between;align-items:center;padding:18px 22px;border-bottom:1px solid var(--border-subtle,#eee)">'
      + '<h3 style="margin:0;font:500 var(--dn-fs-lg) Cormorant Garamond,Georgia,serif;display:flex;align-items:center;gap:8px"><svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="3"/><line x1="12" y1="2" x2="12" y2="4"/><line x1="12" y1="20" x2="12" y2="22"/><line x1="2" y1="12" x2="4" y2="12"/><line x1="20" y1="12" x2="22" y2="12"/><line x1="4.93" y1="4.93" x2="6.34" y2="6.34"/><line x1="17.66" y1="17.66" x2="19.07" y2="19.07"/><line x1="4.93" y1="19.07" x2="6.34" y2="17.66"/><line x1="17.66" y1="6.34" x2="19.07" y2="4.93"/></svg>Zlecenia do Claude</h3>'
      + '<div style="display:flex;gap:8px;align-items:center">'
      + '<button class="btn gold sm" id="zl-pobierz" style="font:600 var(--dn-fs-sm) system-ui"><svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" y1="15" x2="12" y2="3"/></svg>Pobierz zaległe wyniki</button>'
      + '<button onclick="document.getElementById(\'zlecenia-modal\').remove()" style="background:none;border:none;font-size:var(--dn-fs-lg);cursor:pointer;color:var(--text-3)">✕</button>'
      + '</div></div>'
      + '<div id="zl-body" style="flex:1;overflow-y:auto;padding:16px 22px;font:400 var(--dn-fs-base) system-ui">Ładowanie…</div></div>';
    document.body.appendChild(m);
    document.getElementById('zl-pobierz').onclick = window.pobierzZalegle;

    try {
      const [ri, ro, rz] = await Promise.all([
        fetch(API+'/api/inbox-mcp',{cache:'no-store'}),
        fetch(API+'/api/outbox-mcp',{cache:'no-store'}),
        fetch(API+'/api/zalegle-info',{cache:'no-store'}),
      ]);
      const inbox  = ri.ok ? (await ri.json()).items || [] : [];
      const outbox = ro.ok ? (await ro.json()).items || [] : [];
      const zal    = rz.ok ? await rz.json() : {liczba:0};

      const btn = document.getElementById('zl-pobierz');
      if(btn) btn.innerHTML = '<svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" y1="15" x2="12" y2="3"/></svg>Pobierz zaległe wyniki (' + (zal.liczba||0) + ')';

      // Mapa odpowiedzi po job id (outbox odnosi się do inbox-job)
      const outById = {};
      outbox.forEach(o => { const k = o.job_id || o.id; if(k) outById[k] = o; });

      const wiersze = inbox
        .slice()
        .sort((a,b)=>String(b.utworzono||'').localeCompare(String(a.utworzono||'')))
        .map(j => {
          const odp = outById[j.id];
          const st = (odp && (odp.status||'').toUpperCase()) || (j.status||'NOWE').toUpperCase();
          const kolor = STATUS_KOLOR[st] || 'var(--text-3)';
          const label = STATUS_LABEL[st] || st;
          const kiedy = String(j.utworzono||'').replace('T',' ').slice(0,16);
          return '<tr style="border-bottom:1px solid var(--border-subtle,#eee)">'
            + '<td style="padding:7px 10px;white-space:nowrap;font-variant-numeric:tabular-nums;color:var(--text-3)">'+esc(kiedy)+'</td>'
            + '<td style="padding:7px 10px;max-width:260px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap" title="'+esc(j.case_folder||'')+'">'+esc(j.sygnatura || j.case_folder || '—')+'</td>'
            + '<td style="padding:7px 10px"><code style="background:var(--gold-ghost,#f6efe0);padding:1px 6px;border-radius:var(--dn-r-xs);font:500 var(--dn-fs-sm) monospace">'+esc(j.preset||'?')+'</code></td>'
            + '<td style="padding:7px 10px;font-weight:600;color:'+kolor+'">'+esc(label)+'</td>'
            + '</tr>';
        }).join('');

      const aktywne = inbox.filter(j => ['NOWE','PRZETWARZANE','CZEKA_NA_OPERATORA'].includes((j.status||'').toUpperCase())).length;

      document.getElementById('zl-body').innerHTML =
        '<div style="margin-bottom:12px;padding:10px 14px;background:var(--gold-ghost,#f7f0e0);border-radius:var(--dn-r-sm);font:500 var(--dn-fs-sm) system-ui;color:var(--text-2)">'
        + 'W kolejce / w toku: <strong>' + aktywne + '</strong> · wszystkich zleceń (7 dni): <strong>' + inbox.length + '</strong> · zaległych plików wynikowych do pobrania: <strong>' + (zal.liczba||0) + '</strong>'
        + '<div style="font:400 var(--dn-fs-xs) system-ui;color:var(--text-3);margin-top:4px">Zanim zlecisz coś ponownie — sprawdź, czy nie wisi już w kolejce poniżej. Domknięte zlecenia starsze niż 7 dni trafiają do archiwum skrzynki.</div></div>'
        + (wiersze
          ? '<table style="width:100%;border-collapse:collapse;font:400 var(--dn-fs-base) system-ui"><thead><tr style="text-align:left;color:var(--text-3);font:600 var(--dn-fs-xs) system-ui;text-transform:uppercase;letter-spacing:.5px">'
            + '<th style="padding:7px 10px">Kiedy</th><th style="padding:7px 10px">Sprawa</th><th style="padding:7px 10px">Zlecenie</th><th style="padding:7px 10px">Status</th></tr></thead><tbody>'
            + wiersze + '</tbody></table>'
          : '<div style="padding:30px;text-align:center;color:var(--text-3)">Skrzynka pusta — żadne zlecenie nie czeka.</div>');
    } catch(e){
      document.getElementById('zl-body').innerHTML = '<div style="color:var(--red,#a04040)">Błąd: '+esc(e.message)+'</div>';
    }
  };

  // ── 5. Hurtowe pobranie zaległych wyników ───────────────────
  window.pobierzZalegle = async function(){
    try {
      const r = await fetch(API+'/api/zalegle-info',{cache:'no-store'});
      const info = r.ok ? await r.json() : {liczba:0};
      if(!info.liczba){ toast('Brak zaległych wyników — wszystko już pobrane.','ok'); return; }
      toast('Pobieram '+info.liczba+' plików (ZIP)…','ok');
      // Nawigacja do endpointu = pobranie pliku; marker aktualizuje się po stronie serwera
      const a = document.createElement('a');
      a.href = API + '/api/zalegle-zip';
      a.download = '';
      document.body.appendChild(a); a.click(); a.remove();
      // Odśwież licznik na przycisku po chwili
      setTimeout(async ()=>{
        const b = document.getElementById('zl-pobierz');
        if(b){ try { const x = await (await fetch(API+'/api/zalegle-info',{cache:'no-store'})).json(); b.innerHTML='<svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" y1="15" x2="12" y2="3"/></svg>Pobierz zaległe wyniki ('+(x.liczba||0)+')'; } catch(e){ window.__danacoUsterka && window.__danacoUsterka(e, 'hub-sprawa-akcje.js:182'); } }
        odswiezBadge();
      }, 3000);
    } catch(e){ toast('Błąd: '+e.message,'warn'); }
  };

  // ════════════════════════════════════════════════════════════
  //  EWIDENCJA SPRAWY — wielowartościowa (vault: case.ewidencja)
  //  Każda pozycja to LISTA (sprawy równoległe: 2-3 sygnatury,
  //  organy, przedmioty, terminy). Fallback: stare pola pojedyncze.
  // ════════════════════════════════════════════════════════════
  const EW_SCHEMA = [
    {k:'sygnatury',         label:'Sygnatura',         pola:[{p:'wartosc',     ph:'np. II Kp 204/26'}]},
    {k:'strona',            label:'Strona',            pola:[{p:'nazwa',       ph:'imię i nazwisko / firma',                    naglowek:'Nazwa'},
                                                             {p:'rola',        ph:'np. pokrzywdzony',                           naglowek:'Rola procesowa'},
                                                             {p:'reprezentacja',ph:'np. adw. Jan Kowalski, z urzędu',           naglowek:'Reprezentacja'}]},
    {k:'strona_przeciwna',  label:'Strona przeciwna',  pola:[{p:'nazwa',       ph:'imię i nazwisko / firma',                    naglowek:'Nazwa'},
                                                             {p:'rola',        ph:'np. sprawca, pozwany',                       naglowek:'Rola procesowa'},
                                                             {p:'reprezentacja',ph:'np. adw. Anna Nowak',                       naglowek:'Reprezentacja'}]},
    {k:'organy',            label:'Organ',             pola:[{p:'organ',       ph:'sąd / prokuratura / organ',                  naglowek:'Organ'},
                                                             {p:'prowadzacy',  ph:'np. SSR Jan Nowak',                          naglowek:'Prowadzący'}]},
    {k:'przedmioty',        label:'Przedmiot',         pola:[{p:'wartosc',     ph:'przedmiot postępowania'}]},
    {k:'wartosc_sporu',     label:'Wartość sporu',     pola:[{p:'wartosc',     ph:'np. 20 454,00 zł'}]},
    {k:'data_wniesienia',   label:'Data wniesienia',   pola:[{p:'wartosc',     ph:'RRRR-MM-DD', typ:'date'}]},
    {k:'data_zakonczenia',  label:'Data zakończenia',  pola:[{p:'wartosc',     ph:'RRRR-MM-DD', typ:'date'}]},
    {k:'terminy_procesowe', label:'Termin procesowy',  pola:[{p:'data',        ph:'RRRR-MM-DD', typ:'date',                     naglowek:'Data'},
                                                             {p:'opis',        ph:'czego dotyczy termin',                       naglowek:'Opis'}]},
    {k:'terminy_posiedzen', label:'Termin posiedzenia',pola:[{p:'data',        ph:'RRRR-MM-DD', typ:'date',                     naglowek:'Data'},
                                                             {p:'opis',        ph:'np. godz. 13:30 sala 56',                    naglowek:'Opis'}]},
  ];

  // Wyłuskanie pól strukturalnych z pól zbiorczych — gdy ekstrakcja Claude
  // wstawiła reprezentację w `klient`, sędziego/referenta w `sad`, a dedykowane
  // pola zostały puste. Best-effort dla formatów polskich akt; tylko uzupełnia.
  function _derReprez(klient){
    const s = String(klient || '');
    const m = s.match(/\(\s*reprezentowan[ya]?\s+przez\s+([^)]+?)\s*\)/i)
           || s.match(/reprezentowan[ya]?\s+przez\s+(.+?)\s*$/i)
           || s.match(/\(\s*((?:adw\.|r\.?\s*pr\.?|radc[aey][^)]*|aplikant[^)]*)\s+[^)]+?)\s*\)/i);
    return m ? m[1].replace(/\s+/g, ' ').trim() : '';
  }
  function _derProwadzacy(sad){
    const m = String(sad || '').match(/\b(SSR|SSO|SSA|SSN|SR|sędzia|asesor|referent)\s+([A-ZŁŚŻŹĆŃÓĄĘ][\wąćęłńóśźżĄĆĘŁŃÓŚŹŻ-]+(?:\s+[A-ZŁŚŻŹĆŃÓĄĘ][\wąćęłńóśźż-]+){1,2})/);
    return m ? (m[1] + ' ' + m[2]).replace(/\s+/g, ' ').trim() : '';
  }
  // Skrót nazwy strony: ucina opisowy ogon (siedziba, „reprezentowana przez",
  // „dawniej", rola po myślniku) — dla baneru/podtytułu, bez gubienia rdzenia.
  function _krotkaNazwa(s){
    const n = String(s || '').split(/\s*[,(]|\s+z\s+siedzib|\s+reprezentowan|\s+–\s|\s+-\s+(?=[a-ząćęłńóśźż])/i)[0];
    return n.replace(/\s+/g, ' ').trim();
  }
  // Efektywna ewidencja: case.ewidencja + fallbacki ze starych pól pojedynczych
  function ewOf(c){
    const vr = c._vault_raw || {};
    const ew = JSON.parse(JSON.stringify(c.ewidencja || vr.ewidencja || {}));
    const ma = k => Array.isArray(ew[k]) && ew[k].length;
    if(!ma('sygnatury') && c.sygnatura && String(c.sygnatura).indexOf('uzupe')<0) ew.sygnatury = [{wartosc:c.sygnatura}];
    if(!ma('strona') && c.klient) ew.strona = [{nazwa:_krotkaNazwa(c.klient), rola:c.rola||'', reprezentacja:c.reprezentacja || _derReprez(c.klient)}];
    if(!ma('strona_przeciwna') && c.strona_przeciw && !/nieustalony/i.test(c.strona_przeciw)) ew.strona_przeciwna = [{nazwa:_krotkaNazwa(c.strona_przeciw), rola:'', reprezentacja:c.reprezentacja_przeciw || _derReprez(c.strona_przeciw)}];
    if(!ma('organy') && c.sad && String(c.sad).indexOf('uzupe')<0) ew.organy = [{organ:c.sad, prowadzacy:c.prowadzacy || (c.sprawa_dane||{}).sedzia || _derProwadzacy(c.sad)}];
    if(!ma('przedmioty')){ const pr = (c.rodzaj && c.rodzaj!=='Inna') ? c.rodzaj : (c.opis_naglowka || c.przedmiot || ''); if(pr) ew.przedmioty = [{wartosc:pr}]; }
    if(!ma('wartosc_sporu') && c.wps && c.wps!=='n/d') ew.wartosc_sporu = [{wartosc:c.wps}];
    if(!ma('data_wniesienia') && c.data_poczatkowa) ew.data_wniesienia = [{wartosc:c.data_poczatkowa}];
    if(!ma('terminy_procesowe') && c.termin && c.termin!=='2099-12-31') ew.terminy_procesowe = [{data:c.termin, opis:c.termin_label||''}];
    if(!ma('terminy_posiedzen') && c.termin && c.termin!=='2099-12-31' && /posiedzeni|rozpraw/i.test(c.termin_label||'')) ew.terminy_posiedzen = [{data:c.termin, opis:c.termin_label||''}];
    // ── NORMALIZACJA finalnej ewidencji ─ działa TAKŻE gdy ewidencja jest już
    // wypełniona, ale opisowo (nazwa = długi zlepek; reprezentacja/prowadzący puste).
    // Wyłuskuje reprezentację (z nazwy LUB pola płaskiego) i skraca nazwy stron.
    const _derRepZ = (...xs) => { for(const x of xs){ const r = _derReprez(x); if(r) return r; } return ''; };
    (ew.strona || []).forEach(s => { if(!s) return; if(!s.reprezentacja) s.reprezentacja = _derRepZ(s.nazwa, c.klient); s.nazwa = _krotkaNazwa(s.nazwa); });
    (ew.strona_przeciwna || []).forEach(s => { if(!s) return; if(!s.reprezentacja) s.reprezentacja = _derRepZ(s.nazwa, c.strona_przeciw); s.nazwa = _krotkaNazwa(s.nazwa); });
    (ew.organy || []).forEach(o => { if(!o) return; if(!o.prowadzacy) o.prowadzacy = (c.sprawa_dane||{}).sedzia || _derProwadzacy(o.organ) || _derProwadzacy(c.sad); });
    return ew;
  }

  function dniDo(dataISO){
    if(!/^\d{4}-\d{2}-\d{2}/.test(dataISO||'')) return null;
    const t = new Date(); t.setHours(0,0,0,0);
    // LOKALNA północ obu dat. new Date('YYYY-MM-DD') parsuje jako UTC-północ →
    // różnica strefy dawała +1 dzień (dziś→„jutro"). Parsuj jako lokalną północ.
    const p = dataISO.slice(0,10).split('-');
    const target = new Date(+p[0], (+p[1])-1, +p[2]);
    return Math.round((target - t)/86400000);
  }

  // Renderer siatki ewidencyjnej dla banera sprawy (wołany z renderCaseViewHeader)
  window.renderEwidencjaMeta = function(c){
    const ew = ewOf(c);
    const cell = (label, htmlList) =>
      '<div class="cv-meta-item"><dt>'+esc(label)+'</dt>'
      + (htmlList.length ? htmlList.join('') : '<dd style="color:var(--text-4)">—</dd>')
      + '</div>';
    const sub = t => t ? '<div style="font:400 var(--dn-fs-sm) system-ui;color:var(--text-3);margin-top:1px">'+t+'</div>' : '';
    const wpis = inner => '<dd style="margin-bottom:7px">'+inner+'</dd>';

    const terminHtml = t => {
      const dni = dniDo(t.data);
      const kolor = (dni!==null && dni<=7) ? 'var(--red,#a04040)' : (dni!==null && dni<=30) ? 'var(--amber,#8a6820)' : 'var(--text-2)';
      const dopisek = (dni===null) ? '' : (dni<0 ? ' · minął' : ' · '+dni+' dni');
      return wpis('<span style="color:'+kolor+';font-weight:600">'+esc(t.data||'')+dopisek+'</span>'+sub(esc(t.opis||'')));
    };

    // ── Kolumny PAR (góra/dół) — porządek ewidencyjny operatora ──
    //   1. Sygnatura            |  —
    //   2. Strona (rola)        |  Reprezentacja
    //   3. Strona przeciwna     |  Reprezentacja
    //   4. Organ                |  Prowadzący
    //   5. Przedmiot            |  Wartość sporu
    //   6. Data wniesienia      |  Data zakończenia
    //   7. Termin procesowy     |  Termin posiedzenia
    const strona = (lista) => (lista||[]).map(s =>
      wpis('<span style="font-weight:600;color:var(--text)">'+esc(s.nazwa||'—')+'</span>'+(s.rola?' <span style="color:var(--text-3)">('+esc(s.rola)+')</span>':'')));
    const reprez = (lista) => (lista||[]).filter(s=>s.reprezentacja).map(s => wpis(esc(s.reprezentacja)));
    const prosta = (lista, bold) => (lista||[]).map(x =>
      wpis(bold ? '<span style="font-weight:600;color:var(--text)">'+esc(x.wartosc||x)+'</span>' : esc(x.wartosc||x)));

    // Jawne pozycjonowanie w siatce 7×2: górny i dolny szereg mają WSPÓLNE
    // linie wierszy (etykiety REPREZENTACJA/PROWADZĄCY/... zawsze równo),
    // niezależnie od wysokości treści w komórkach powyżej.
    const at = (col, row, inner) =>
      inner.replace('<div class="cv-meta-item">',
        '<div class="cv-meta-item" style="grid-column:'+col+';grid-row:'+row+';min-width:0">');

    const gora = [
      cell('Sygnatura', prosta(ew.sygnatury, true)),
      cell('Strona (rola procesowa)', strona(ew.strona)),
      cell('Strona przeciwna (rola procesowa)', strona(ew.strona_przeciwna)),
      cell('Organ', (ew.organy||[]).map(o => wpis(esc(o.organ||'—')))),
      cell('Przedmiot', prosta(ew.przedmioty)),
      cell('Data wniesienia', prosta(ew.data_wniesienia)),
      cell('Termin procesowy', (ew.terminy_procesowe||[]).map(terminHtml)),
    ];
    const dol = [
      '',  // pod sygnaturą pusto
      cell('Reprezentacja', reprez(ew.strona)),
      cell('Reprezentacja', reprez(ew.strona_przeciwna)),
      cell('Prowadzący', (ew.organy||[]).filter(o=>o.prowadzacy).map(o => wpis(esc(o.prowadzacy)))),
      cell('Wartość sporu', prosta(ew.wartosc_sporu)),
      cell('Data zakończenia', prosta(ew.data_zakonczenia)),
      cell('Termin posiedzenia', (ew.terminy_posiedzen||[]).map(terminHtml)),
    ];
    const cells = [];
    gora.forEach((h,i) => cells.push(at(i+1, 1, h)));
    dol.forEach((h,i) => { if(h) cells.push(at(i+1, 2, h)); });

    return '<dl class="cv-meta cv-meta-pary">' + cells.join('') + '</dl>';
  };

  // ── Podtytuł banera sprawy ──────────────────────────────────
  // Ręczny override (case.podtytul) albo automat: Przedmiot · strona przeciwna.
  // Bez własnego nazwiska operatora i bez dublowania ról.
  window.danacoSubtytul = function(c){
    const vr = c._vault_raw || {};
    const reczny = c.podtytul || vr.podtytul;
    if(reczny && String(reczny).trim()) return esc(String(reczny).trim());
    const ew = ewOf(c);
    const przedmiot = (ew.przedmioty && ew.przedmioty[0] && (ew.przedmioty[0].wartosc || ew.przedmioty[0]))
      || (c.rodzaj && c.rodzaj !== 'Inna' ? c.rodzaj : '');
    const sp = (ew.strona_przeciwna && ew.strona_przeciwna[0]) || null;
    const przeciwnik = sp ? (sp.nazwa || '') + (sp.rola ? ' ('+sp.rola+')' : '') : '';
    const czesci = [];
    if(przedmiot) czesci.push(esc(przedmiot));
    if(przeciwnik) czesci.push('przeciwko: ' + esc(przeciwnik));
    return czesci.join(' · ') || '&nbsp;';
  };

  // Modal edycji ewidencji — każda kategoria z [+ Dodaj] (rozbudowa w dół)
  /* ════════ Metadane z akt — kopiuj prompt → pełna EWIDENCJA banera ════════ */
  window.__metadaneKopiuj = function(){
    var c = (typeof getCurrentCase==='function' ? getCurrentCase() : window.CURRENT_CASE);
    if(!c){ if(window.toast) window.toast('Wybierz sprawę.','warn'); return; }
    var sygn = c.sygnatura || c.folder || '';
    var rodzaj = c.rodzaj || '';
    var folder = c.folder || sygn;
    var L = [
      'Jesteś asystentem prawnym w systemie Danaco HUB.',
      'Sprawa: '+sygn+(rodzaj?' | '+rodzaj:'')+' | Folder MCP: '+folder,
      '',
      'ODCZYT AKT: hub_akta_lista(case_folder="'+folder+'") → dla każdego pliku PDF z listy: tools_pdf_tekst(sciezka="[pełna ścieżka z listy]") — czytaj CAŁĄ treść, nie wnioskuj z nazw plików.',
      '',
      'Zadanie: ustal PEŁNE metadane ewidencyjne do banera sprawy (wszystkie pola). Zwróć WYŁĄCZNIE jeden obiekt JSON w bloku ```json``` o DOKŁADNIE tych kluczach. Każdy klucz to TABLICA wpisów; jeśli czegoś nie ma w aktach — daj pustą tablicę []. Możesz podać wiele wpisów (np. kilka terminów).',
      '',
      '```json',
      '{',
      '  "sygnatury": [{"wartosc": "np. II Kp 204/26"}],',
      '  "strona": [{"nazwa": "klient — imię i nazwisko / firma", "rola": "powód|pozwany|oskarżyciel posiłkowy|pokrzywdzony|wnioskodawca|uczestnik|obwiniony|skarżący", "reprezentacja": "np. adw. Jan Kowalski (z urzędu) — lub puste"}],',
      '  "strona_przeciwna": [{"nazwa": "strona przeciwna", "rola": "rola procesowa", "reprezentacja": "pełnomocnik/obrońca lub puste"}],',
      '  "organy": [{"organ": "sąd/organ + wydział (np. Sąd Rejonowy w Cieszynie, II Wydział Karny)", "prowadzacy": "sędzia/referent (np. SSR Jan Nowak / asesor sądowy ...)"}],',
      '  "przedmioty": [{"wartosc": "zwięzły przedmiot sprawy"}],',
      '  "data_wniesienia": [{"wartosc": "YYYY-MM-DD"}],',
      '  "terminy_procesowe": [{"data": "YYYY-MM-DD", "opis": "np. termin na zażalenie / odpowiedź / pismo"}],',
      '  "wartosc_sporu": [{"wartosc": "np. 5 000,00 zł"}],',
      '  "data_zakonczenia": [{"wartosc": "YYYY-MM-DD — lub pusta tablica jeśli w toku"}],',
      '  "terminy_posiedzen": [{"data": "YYYY-MM-DD", "opis": "np. posiedzenie/rozprawa — sala, godz., sędzia"}]',
      '}',
      '```',
      '',
      'Zasady: daty w formacie YYYY-MM-DD; kwoty z walutą i separatorem; NIE zmyślaj — czego nie ma w aktach, pozostaw pustą tablicę []. Żadnego tekstu przed ani po bloku ```json```.'
    ];
    var prompt = L.join('\n');
    var onPaste = async function(txt){
      var raw = String(txt||'').trim();
      var fence = raw.match(/```(?:json)?\s*([\s\S]*?)```/i);
      if(fence) raw = fence[1].trim();
      var obj;
      try { obj = JSON.parse(raw); } catch(e){ throw new Error('Nie udało się odczytać JSON. Wklej cały blok ```json … ``` z odpowiedzi Claude.'); }
      var KEYS = ['sygnatury','strona','strona_przeciwna','organy','przedmioty','data_wniesienia','terminy_procesowe','wartosc_sporu','data_zakonczenia','terminy_posiedzen'];
      var ew = {};
      KEYS.forEach(function(k){ if(Array.isArray(obj[k])) ew[k] = obj[k]; });
      if(!Object.keys(ew).length) throw new Error('JSON nie zawiera rozpoznanych pól ewidencji (sygnatury/strona/organy/…). Sprawdź format.');
      var ok = await window.apiMerge(c.id, { ewidencja: ew });
      if(ok === false) throw new Error('Zapis nieudany.');
      if(window.reloadVault) await window.reloadVault();
      try {
        if(typeof renderCaseViewHeader==='function') renderCaseViewHeader();
        if(typeof window.openCase==="function") window.openCase(c.id);
      } catch(e){ window.__danacoUsterka && window.__danacoUsterka(e, 'hub-sprawa-akcje.js:398'); }
      if(window.toast) window.toast('Ewidencja zapisana — baner zaktualizowany','ok');
    };
    if(typeof window.__showClaudePromptModal === 'function') window.__showClaudePromptModal('Metadane z akt — pełna ewidencja banera', prompt, onPaste);
    else if(window.toast) window.toast('Modal promptu niedostępny — odśwież stronę.','warn');
  };

  window.openEwidencjaModal = function(){
    const c = getCase();
    if(!c){ toast('Brak aktywnej sprawy','warn'); return; }
    const ew = ewOf(c);
    let m = document.getElementById('ewidencja-modal');
    if(m) m.remove();
    m = document.createElement('div');
    m.id = 'ewidencja-modal';
    m.style.cssText = 'position:fixed;inset:0;background:rgba(0,0,0,0.55);z-index:calc(var(--dn-warstwa-powiadomienie) + 5);display:flex;align-items:center;justify-content:center;padding:20px';
    m.onclick = e => { if(e.target===m) m.remove(); };

    // Układ wiersza: stała siatka kolumn per kategoria (równe pola w pionie),
    // daty mają węższą kolumnę; ostatnia wąska kolumna = przycisk usuwania.
    const gridFor = kat => kat.pola.map(p => p.typ==='date' ? '150px' : 'minmax(0,1fr)').join(' ') + ' 26px';

    const wierszHtml = (kat, wpis) => {
      const inputs = kat.pola.map(p =>
        '<input type="'+(p.typ||'text')+'" data-p="'+p.p+'" placeholder="'+esc(p.ph)+'" value="'+esc((wpis&&wpis[p.p])||(kat.pola.length===1&&typeof wpis==='string'?wpis:'' )||'')+'" '
        + 'style="width:100%;box-sizing:border-box;padding:7px 10px;border:1px solid var(--border,#ddd);border-radius:var(--dn-r-xs);font:400 var(--dn-fs-base) system-ui;background:var(--surface,#fafafa);color:var(--text,#222)">'
      ).join('');
      return '<div class="ew-row" style="display:grid;grid-template-columns:'+gridFor(kat)+';gap:8px;margin-bottom:6px;align-items:center">'+inputs
        + '<button onclick="this.parentElement.remove()" title="Usuń pozycję" style="background:none;border:none;color:var(--red,#a04040);cursor:pointer;font-size:var(--dn-fs-md);padding:0;line-height:1">✕</button></div>';
    };

    // Nagłówki kolumn kategorii (etykiety pól) — w tej samej siatce co wiersze,
    // żeby wszystko trzymało pion (to one „prowadzą" układ, nie placeholdery).
    const naglowkiKolumn = kat => kat.pola.length < 2 ? '' :
      '<div style="display:grid;grid-template-columns:'+gridFor(kat)+';gap:8px;margin-bottom:3px">'
      + kat.pola.map(p => '<span style="font:600 var(--dn-fs-xs) system-ui;color:var(--text-4);text-transform:uppercase;letter-spacing:.6px;padding-left:2px">'+esc(p.naglowek||p.ph.split('(')[0])+'</span>').join('')
      + '<span></span></div>';

    const sekcje = EW_SCHEMA.map(kat => {
      const wpisy = (ew[kat.k]||[]);
      return '<div class="ew-kat" data-k="'+kat.k+'" style="margin-bottom:18px;padding:12px 14px;background:var(--surface,#fafafa);border:1px solid var(--border-subtle,#eee);border-radius:var(--dn-r-sm)">'
        + '<div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:8px">'
        + '<span style="font:700 var(--dn-fs-xs) system-ui;color:var(--gold-dark,#8a6a33);text-transform:uppercase;letter-spacing:1px">'+esc(kat.label)+'</span>'
        + '<button class="ew-add" data-k="'+kat.k+'" style="background:var(--gold-ghost,#f6efe0);border:1px solid var(--gold,#aa8748);color:var(--gold-dark,#8a6a33);border-radius:var(--dn-r-xs);padding:2px 10px;cursor:pointer;font:600 var(--dn-fs-xs) system-ui">+ Dodaj</button></div>'
        + naglowkiKolumn(kat)
        + '<div class="ew-rows">'+ wpisy.map(w => wierszHtml(kat, w)).join('') +'</div>'
        + '</div>';
    }).join('');

    m.innerHTML = '<div style="background:var(--card,#fff);border-radius:var(--dn-r-lg);max-width:960px;width:100%;max-height:92vh;display:flex;flex-direction:column;box-shadow:0 20px 60px rgba(0,0,0,0.3);overflow:hidden">'
      + '<div style="display:flex;justify-content:space-between;align-items:center;padding:18px 22px;border-bottom:1px solid var(--border-subtle,#eee)">'
      + '<h3 style="margin:0;font:500 var(--dn-fs-lg) Cormorant Garamond,Georgia,serif;display:flex;align-items:center;gap:8px"><svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="9" y="2" width="6" height="4" rx="1"/><path d="M17 4h2a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h2"/><line x1="9" y1="12" x2="15" y2="12"/><line x1="9" y1="16" x2="13" y2="16"/></svg>Ewidencja sprawy</h3>'
      + '<button onclick="document.getElementById(\'ewidencja-modal\').remove()" style="background:none;border:none;font-size:var(--dn-fs-lg);cursor:pointer;color:var(--text-3)">✕</button></div>'
      + '<div style="flex:1;overflow-y:auto;padding:18px 22px" id="ew-body">'
      + '<div style="font:400 var(--dn-fs-sm) system-ui;color:var(--text-3);margin-bottom:14px">Każdą pozycję możesz rozbudować w dół — kolejne sygnatury, organy, przedmioty i terminy równoległych postępowań (I instancja, II instancja, prokuratura, posiedzenie skargowe itd.).</div>'
      + '<div style="margin-bottom:18px;padding:12px 14px;background:var(--gold-ghost,#f6efe0);border:1px solid var(--gold,#aa8748);border-radius:var(--dn-r-sm)">'
      + '<div style="font:700 var(--dn-fs-xs) system-ui;color:var(--gold-dark,#8a6a33);text-transform:uppercase;letter-spacing:1px;margin-bottom:6px">Podtytuł banera</div>'
      + '<input id="ew-podtytul" type="text" value="'+esc(c.podtytul || (c._vault_raw||{}).podtytul || '')+'" placeholder="puste = automat: Przedmiot · przeciwko: strona przeciwna" style="width:100%;box-sizing:border-box;padding:7px 10px;border:1px solid var(--border,#ddd);border-radius:var(--dn-r-xs);font:400 var(--dn-fs-base) system-ui;background:var(--card,#fff);color:var(--text,#222)">'
      + '<div style="font:400 var(--dn-fs-xs) system-ui;color:var(--text-3);margin-top:4px">Linia pod sygnaturą w banerze sprawy. Zostaw puste, aby budowała się automatycznie z Przedmiotu i Strony przeciwnej.</div></div>'
      + sekcje + '</div>'
      + '<div style="flex:0 0 auto;display:flex;gap:8px;justify-content:flex-end;padding:14px 22px;border-top:1px solid var(--border-subtle,#eee);background:var(--surface,#fafafa)">'
      + '<button class="btn ghost" onclick="document.getElementById(\'ewidencja-modal\').remove()">Anuluj</button>'
      + '<button class="btn gold" id="ew-save" style="display:inline-flex;align-items:center;gap:6px"><svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M19 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11l5 5v11a2 2 0 0 1-2 2z"/><polyline points="17 21 17 13 7 13 7 21"/><polyline points="7 3 7 8 15 8"/></svg>Zapisz ewidencję</button></div></div>';
    document.body.appendChild(m);

    // [+ Dodaj] — dopisz pusty wiersz kategorii
    m.querySelectorAll('.ew-add').forEach(b => {
      b.onclick = () => {
        const kat = EW_SCHEMA.find(x => x.k === b.dataset.k);
        const rows = m.querySelector('.ew-kat[data-k="'+kat.k+'"] .ew-rows');
        rows.insertAdjacentHTML('beforeend', wierszHtml(kat, null));
      };
    });

    document.getElementById('ew-save').onclick = async () => {
      const wynik = {};
      EW_SCHEMA.forEach(kat => {
        const rows = m.querySelectorAll('.ew-kat[data-k="'+kat.k+'"] .ew-row');
        const lista = [];
        rows.forEach(r => {
          const obj = {};
          let cokolwiek = false;
          r.querySelectorAll('input').forEach(i => {
            obj[i.dataset.p] = i.value.trim();
            if(i.value.trim()) cokolwiek = true;
          });
          if(cokolwiek) lista.push(obj);
        });
        wynik[kat.k] = lista;
      });
      try {
        const podtytulInp = document.getElementById('ew-podtytul');
        await patchCase(c, {ewidencja: wynik, podtytul: podtytulInp ? podtytulInp.value.trim() : (c.podtytul||'')});
        // Zsynchronizuj też stare pola pojedyncze (kompatybilność z listami/sidebar)
        const legacy = {};
        if(wynik.sygnatury[0]) legacy.sygnatura = wynik.sygnatury.map(s=>s.wartosc).filter(Boolean).join(' · ');
        if(wynik.strona[0]) legacy.klient = wynik.strona[0].nazwa || '';
        if(wynik.strona_przeciwna[0]) legacy.strona_przeciw = wynik.strona_przeciwna[0].nazwa || '';
        if(wynik.organy[0]) legacy.sad = wynik.organy[0].organ || '';
        if(wynik.wartosc_sporu[0]) legacy.wps = wynik.wartosc_sporu[0].wartosc || '';
        if(wynik.data_wniesienia[0]) legacy.data_poczatkowa = wynik.data_wniesienia[0].wartosc || '';
        if(Object.keys(legacy).length) await patchCase(c, legacy);
        toast('Ewidencja zapisana','ok');
        document.getElementById('ewidencja-modal').remove();
      } catch(e){ toast('Błąd zapisu: '+e.message,'warn'); }
    };
  };

  // ── Przycisk w topbarze + badge liczby aktywnych zleceń ─────
  async function odswiezBadge(){
    try {
      const r = await fetch(API+'/api/inbox-mcp',{cache:'no-store'});
      if(!r.ok) return;
      const items = (await r.json()).items || [];
      const aktywne = items.filter(j => ['NOWE','PRZETWARZANE','CZEKA_NA_OPERATORA'].includes((j.status||'').toUpperCase())).length;
      const b = document.getElementById('zlecenia-badge');
      if(b){ b.textContent = aktywne; b.style.display = aktywne ? 'block' : 'none'; }
    } catch(e){ window.__danacoUsterka && window.__danacoUsterka(e, 'hub-sprawa-akcje.js:515'); }
  }

  function wstawPrzycisk(){
    // Przycisk #zlecenia-btn jest wbudowany w pasek tytułowy DanacoHub.html
    // (ikona skrzynki obok dzwonka). Tutaj tylko: sprzątanie starego pływającego
    // przycisku + uruchomienie odświeżania badge'a z liczbą zleceń w toku.
    const stary = document.getElementById('zlecenia-topbtn');
    if(stary) stary.remove();
    odswiezBadge();
    setInterval(odswiezBadge, 60000);
  }

  if(document.readyState === 'loading') document.addEventListener('DOMContentLoaded', ()=>setTimeout(wstawPrzycisk, 800));
  else setTimeout(wstawPrzycisk, 800);

  console.debug('[DANACO sprawa-akcje] gotowy (portal / priorytet / usuwanie / zlecenia / zaległe)');
})();
