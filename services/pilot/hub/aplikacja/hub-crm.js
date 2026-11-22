// Copyright (c) 2026 Danaco Official | Danaco Holding Group Sp. z o.o. All rights reserved.
// Use is subject to license terms: see the LICENSE file or https://www.danaco-group.pl
// https://github.com/DanacoOfficial | support@danaco-group.pl
/* ═════════════════════════════════════════════════════════════
   DANACO HUB — Warstwa CRM + Most do Claude.ai (Wariant A)
   ─────────────────────────────────────────────────────────────
   Funkcje:
   - Renderowanie zakładki "Karta sprawy" (kartoteka klienta, finanse,
     kontakt, korespondencja, terminy)
   - "Eksportuj kontekst do Claude" — buduje strukturyzowany prompt
     z danymi sprawy + listą dokumentów + instrukcjami protokołu
     odpowiedzi → kopiuje do schowka
   - "Importuj wynik z Claude" — modal z parserem markdown który
     mapuje sekcje (## STAN_FAKTYCZNY, ## ZARZUTY, ## STRATEGIA,
     ## PISMO, ## TERMINY, ## RYZYKA) na pola vault.json
   - Wykorzystuje endpointy serwera:
     POST /api/case/{id}/merge          — deep-merge pól CRM
     POST /api/case/{id}/append/{field} — dopisz wpis (zarzut, kontakt,
                                          finanse, pismo, sesja_claude...)
   ═════════════════════════════════════════════════════════════ */
(function(){
  'use strict';

  const API = window.__DANACO_API_BASE__ || location.origin;
  const LIVE = window.__DANACO_API_MODE__;

  // ─── Helpery ───────────────────────────────────────────────────
  /* Wartość idąca do ŁAŃCUCHA JAVASCRIPT wewnątrz atrybutu zdarzenia.
     Zamiana na encje tego nie zabezpiecza: przeglądarka rozkodowuje
     encje, zanim JavaScript zobaczy łańcuch, więc apostrof w danych
     zamyka literał. Patrz zrodlo/wartosci-html.js. */
  const jsA = (wartosc) => (typeof window.__danacoWLancuchuJs === 'function')
    ? window.__danacoWLancuchuJs(wartosc) : esc(wartosc);
  function esc(s){ return String(s==null?'':s).replace(/[&<>"]/g, c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c])); }
  function fmtPLN(n){ const v=Number(n)||0; return v.toLocaleString('pl-PL',{minimumFractionDigits:2, maximumFractionDigits:2})+' zł'; }
  function todayISO(){ return new Date().toISOString().slice(0,10); }
  function nowISO(){ return new Date().toISOString(); }

  function toast(msg, kind){
    if(typeof window.toast === 'function'){ window.toast(msg, kind||'ok'); return; }
    console.debug('[DANACO]', kind||'info', msg);
  }

  async function apiMerge(caseId, patch){
    if(!LIVE){ toast('Tryb DEMO — zmiana nie zapisana','warn'); return false; }
    const r = await fetch(API + '/api/case/' + encodeURIComponent(caseId) + '/merge', {
      method:'POST', headers:{'Content-Type':'application/json'},
      body: JSON.stringify(patch)
    });
    if(!r.ok){ toast('Błąd zapisu: HTTP '+r.status,'warn'); return false; }
    return await r.json();
  }

  async function apiAppend(caseId, field, entry){
    if(!LIVE){ toast('Tryb DEMO — zmiana nie zapisana','warn'); return false; }
    const r = await fetch(API + '/api/case/' + encodeURIComponent(caseId) + '/append/' + field, {
      method:'POST', headers:{'Content-Type':'application/json'},
      body: JSON.stringify(entry)
    });
    if(!r.ok){ toast('Błąd dopisania ('+field+'): HTTP '+r.status,'warn'); return false; }
    return await r.json();
  }

  function getCurrentCase(){
    if(typeof CURRENT_CASE !== 'undefined' && CURRENT_CASE) return CURRENT_CASE;
    if(typeof CASES !== 'undefined' && CASES.length) return CASES[0];
    return null;
  }

  function getCurrentVaultCase(){
    const c = getCurrentCase();
    if(!c || !window.__VAULT_BY_FOLDER) return null;
    return window.__VAULT_BY_FOLDER[c.folder] || null;
  }

  async function reloadVault(){
    if(!LIVE) return;
    try{
      const r = await fetch('/vault.json?v='+Date.now(), {cache:'no-store'});
      if(!r.ok) return;
      const vault = await r.json();
      const VAULT_BY_FOLDER={};
      (vault.cases||[]).forEach(vc=>{ VAULT_BY_FOLDER[vc.folder]=vc; });
      window.__VAULT_BY_FOLDER = VAULT_BY_FOLDER;
    }catch(e){ console.warn('[CRM] reload vault failed', e); }
  }

  // ═════════════════════════════════════════════════════════════
  //  KARTA SPRAWY — formularz CRM
  // ═════════════════════════════════════════════════════════════
  // ZDEPRECJONOWANE (#41): Stary render formularza CRM (Wypełnienie sprawy 7/12 sekcji,
  // Strona / uczestnik, Dane procesowe) wycofany — sekcja #karta pokazuje TYLKO
  // listę plików DOCX (jak Akta) przez crmRenderArtefactList('karta').
  // Edycja metadanych sprawy — dostępna w nagłówku przyciskiem „✎ Edytuj dane sprawy".
  window.renderKartaSprawy = function(){
    // Przekierowanie do nowego renderera listy plików
    if(typeof window.crmRenderArtefactList === 'function'){
      try { window.crmRenderArtefactList('karta'); } catch(e){ console.warn('[karta]', e); }
    }
    return;
  };
  // Stary kod zachowany jako _legacyRenderKartaSprawy (nieaktywny)
  window._legacyRenderKartaSprawy = function(){
    const target = document.getElementById('karta');
    if(!target) return;
    const c = getCurrentCase();
    const vc = getCurrentVaultCase();
    if(!c){
      target.innerHTML = '<div class="section-label">Karta sprawy</div><div style="padding:40px;text-align:center;color:var(--text-4)">Wybierz sprawę z listy.</div>';
      return;
    }
    const kd = (vc && vc.klient_dane) || {};
    const sd = (vc && vc.sprawa_dane) || {};
    const fp = (vc && vc.finanse_podsumowanie) || {};
    const kontakty = (vc && vc.kontakt) || [];
    const koresp = (vc && vc.korespondencja) || [];
    const finanse = (vc && vc.finanse) || [];
    const terminy = (vc && vc.terminy) || [];

    // Diagnostyka — które sekcje zawierają dane (zielone), które puste (szare)
    const sekcje = [
      ['stan_faktyczny','Stan faktyczny', (vc&&vc.stan_faktyczny||[]).length],
      ['zarzuty','Zarzuty', (vc&&vc.zarzuty||[]).length],
      ['dowody','Dowody', (vc&&vc.dowody||[]).length],
      ['strategia','Strategia', (vc&&vc.strategia||[]).length],
      ['ryzyka','Ryzyka', (vc&&vc.ryzyka||[]).length],
      ['terminy','Terminy', (vc&&vc.terminy||[]).length],
      ['orzecznictwo','Orzecznictwo', (vc&&vc.orzecznictwo||[]).length],
      ['pisma','Pisma', (vc&&vc.pisma||[]).length],
      ['dziennik','Dziennik', (vc&&vc.dziennik||[]).length],
      ['todo','Zadania', (vc&&vc.todo||[]).length],
      ['notatki_sprawy','Notatki', (vc&&vc.notatki_sprawy||[]).length],
      ['sesje_claude','Sesje Claude', (vc&&vc.sesje_claude||[]).length],
    ];
    const wypelnione = sekcje.filter(s=>s[2]>0).length;
    const procent = Math.round(wypelnione/sekcje.length*100);

    target.innerHTML = `
      <div class="section-label">Karta sprawy</div>

      <!-- ──────── DIAGNOSTYKA WYPEŁNIENIA — co jest, czego nie ma ──────── -->
      <div class="crm-card" style="background:linear-gradient(135deg,var(--gold-ghost),var(--card));padding:14px 18px">
        <div style="display:flex;align-items:center;justify-content:space-between;margin-bottom:10px">
          <div>
            <div style="font:600 var(--dn-fs-xs)/1.4 system-ui;color:var(--gold-dark);text-transform:uppercase;letter-spacing:0.04em">Wypełnienie sprawy</div>
            <div style="font:500 var(--dn-fs-lg)/1.2 system-ui;color:var(--text);margin-top:2px">${wypelnione} z ${sekcje.length} sekcji · ${procent}%</div>
          </div>
          <div style="display:flex;gap:6px">
            <button class="btn gold sm" onclick="openEksportModal()" style="display:inline-flex;align-items:center;gap:5px"><svg viewBox="0 0 24 24" width="12" height="12" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><line x1="22" y1="2" x2="11" y2="13"/><polygon points="22 2 15 22 11 13 2 9 22 2"/></svg>Eksportuj do Claude</button>
            <button class="btn ghost sm" onclick="openImportModal()" style="display:inline-flex;align-items:center;gap:5px"><svg viewBox="0 0 24 24" width="12" height="12" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" y1="15" x2="12" y2="3"/></svg>Importuj wynik</button>
          </div>
        </div>
        <div style="display:flex;flex-wrap:wrap;gap:6px">
          ${sekcje.map(([k,lab,n])=>{
            const filled = n>0;
            const col = filled ? 'var(--green,#4a7a60)' : 'var(--text-4)';
            const bg = filled ? 'rgba(74,122,96,0.12)' : 'var(--surface)';
            return `<span style="display:inline-flex;align-items:center;gap:4px;padding:3px 9px;background:${bg};border-radius:var(--dn-r-xl);font:500 var(--dn-fs-xs)/1.4 system-ui;color:${col}">${filled?'✓':'○'} ${lab}${filled?' · '+n:''}</span>`;
          }).join('')}
        </div>
      </div>

      <!-- ──────── STRONA / UCZESTNIK postępowania ──────── -->
      <div class="crm-card">
        <div class="crm-card-h">
          <h3>Strona / uczestnik postępowania</h3>
          <button class="btn ghost sm" onclick="crmEdit('strona')">✎ Edytuj</button>
        </div>
        <div style="margin-bottom:10px;font:400 var(--dn-fs-sm)/1.5 system-ui;color:var(--text-3);font-style:italic">Dane występującej w sprawie strony (Ty albo osoba, dla której prowadzisz sprawę). Używane do nagłówków pism procesowych — komparycja generowana automatycznie do DOCX.</div>
        <div class="crm-grid">
          <div><dt>Typ</dt><dd>${esc(kd.typ==='firma'?'Firma':'Osoba fizyczna')}</dd></div>
          <div><dt>${kd.typ==='firma'?'Nazwa firmy':'Imię i nazwisko'}</dt>
               <dd class="bold">${esc(kd.typ==='firma' ? (kd.firma||'—') : ((kd.imie||'')+' '+(kd.nazwisko||c.klient||'')).trim() || '—')}</dd></div>
          <div><dt>${kd.typ==='firma'?'NIP':'PESEL'}</dt><dd class="mono">${esc(kd.typ==='firma'?(kd.nip||'—'):(kd.pesel||'—'))}</dd></div>
          ${kd.typ==='firma'?'<div><dt>KRS</dt><dd class="mono">'+esc(kd.krs||'—')+'</dd></div>':''}
          <div style="grid-column:span 2"><dt>Adres do doręczeń</dt><dd>${esc([kd.adres,(kd.kod_pocztowy||'')+' '+(kd.miasto||'')].filter(x=>x&&x.trim()).join(', ')||'—')}</dd></div>
          <div><dt>e-Doręczenia (ADE)</dt><dd class="mono">${esc(kd.edoreczenia||'—')}</dd></div>
        </div>
        ${kd.notatka?'<div class="crm-note">'+esc(kd.notatka)+'</div>':''}
      </div>

      <!-- ──────── SPRAWA — dane procesowe ──────── -->
      <div class="crm-card">
        <div class="crm-card-h">
          <h3>Dane procesowe</h3>
          <button class="btn ghost sm" onclick="crmEdit('sprawa')">✎ Edytuj</button>
        </div>
        <div class="crm-grid">
          <div><dt>Sygnatura</dt><dd class="mono bold">${esc(c.sygnatura||'—')}</dd></div>
          <div><dt>Sąd / Organ</dt><dd>${esc(c.sad||c.organ||'—')}</dd></div>
          <div><dt>Wydział</dt><dd>${esc(sd.wydzial||'—')}</dd></div>
          <div><dt>Sędzia / referent</dt><dd>${esc(sd.sedzia||'—')}</dd></div>
          <div><dt>Rodzaj</dt><dd>${esc(c.rodzaj||'—')}</dd></div>
          <div><dt>Reżim</dt><dd class="mono">${esc(c.rezim||'—')}</dd></div>
          <div><dt>Rola w sprawie</dt><dd>${esc(c.rola||'—')}</dd></div>
          <div><dt>Strona przeciwna</dt><dd>${esc(c.strona_przeciw||'—')}</dd></div>
          <div><dt>Pełnomocnik przeciw.</dt><dd>${esc(sd.pelnomocnik_przeciw||'—')}</dd></div>
          <div><dt>WPS</dt><dd class="mono">${esc(sd.wps||'n/d')}</dd></div>
          <div><dt>Etap</dt><dd class="bold">${esc(c.etap||'—')}</dd></div>
          <div><dt>Status</dt><dd>${esc(sd.status_sprawy||'aktywna')}</dd></div>
          <div><dt>Wszczęcie</dt><dd class="mono">${esc(sd.data_wszczecia||'—')}</dd></div>
          <div><dt>Zakończenie</dt><dd class="mono">${esc(sd.data_zakonczenia||'—')}</dd></div>
        </div>
        ${sd.rezultat?'<div class="crm-note"><strong>Rezultat:</strong> '+esc(sd.rezultat)+'</div>':''}
      </div>

      <!-- ──────── KARTA KOMPLETNOŚCI AKT (Agent-1 danaco-core-crs) ──────── -->
      ${(function(){
        const kk = (vc && vc.karta_kompletnosc) || {};
        const braki = (vc && Array.isArray(vc.braki_akt)) ? vc.braki_akt : [];
        const wym = Array.isArray(kk.wymagane) ? kk.wymagane : [];
        const pos = Array.isArray(kk.posiadane) ? kk.posiadane : [];
        const pct = (typeof kk.procent === 'number') ? kk.procent
                  : (wym.length ? Math.round(100*pos.length/wym.length) : 0);
        const stCls = pct>=80?'green':pct>=50?'amber':'red';
        const hasData = wym.length || pos.length || braki.length || (vc && vc.rekomendacja_akt);
        return '<div class="crm-card">'+
          '<div class="crm-card-h">'+
            '<h3>Kompletność akt <span style="font-size:var(--dn-fs-xs);color:var(--text-4);font-weight:500;margin-left:8px">Danaco Diagnostic · Inventarium causae</span></h3>'+
            '<span class="tag '+(stCls==='green'?'tag-active':stCls==='amber'?'tag-waiting':'tag-urgent')+'">'+pct+'%</span>'+
          '</div>'+
          (hasData ? (
            '<div style="height:6px;background:var(--bg-2,#222);border-radius:var(--dn-r-xs);overflow:hidden;margin-bottom:14px"><div style="height:100%;width:'+pct+'%;background:linear-gradient(90deg,var(--gold,#aa8748),var(--green,#4a7a60));transition:width .4s"></div></div>'+
            '<div class="crm-grid" style="grid-template-columns:1fr 1fr;gap:14px">'+
              '<div><dt>Wymagane do pisma (' + wym.length + ')</dt>'+
                '<dd>'+(wym.length ? '<ul style="margin:4px 0 0;padding-left:18px;font-size:var(--dn-fs-sm);line-height:1.5">'+wym.slice(0,8).map(x=>'<li>'+esc(typeof x==='string'?x:(x.label||x.opis||JSON.stringify(x)))+'</li>').join('')+'</ul>' : '—')+'</dd></div>'+
              '<div><dt>Posiadane w aktach (' + pos.length + ')</dt>'+
                '<dd>'+(pos.length ? '<ul style="margin:4px 0 0;padding-left:18px;font-size:var(--dn-fs-sm);line-height:1.5">'+pos.slice(0,8).map(x=>'<li>'+esc(typeof x==='string'?x:(x.label||x.opis||JSON.stringify(x)))+'</li>').join('')+'</ul>' : '—')+'</dd></div>'+
            '</div>'+
            (braki.length ? '<div class="crm-note" style="margin-top:12px;background:rgba(160,64,64,0.08);border-left:3px solid var(--red,#a04040)"><strong>Braki akt ('+braki.length+'):</strong><ul style="margin:4px 0 0;padding-left:18px;font-size:var(--dn-fs-sm)">'+braki.slice(0,10).map(b=>'<li>'+esc(typeof b==='string'?b:(b.label||b.opis||JSON.stringify(b)))+'</li>').join('')+'</ul></div>' : '')+
            ((vc && vc.rekomendacja_akt) ? '<div class="crm-note" style="margin-top:8px"><strong>Rekomendacja:</strong> '+esc(vc.rekomendacja_akt)+'</div>' : '')
          ) : (
            '<div class="crm-empty">Brak analizy kompletności akt. Uruchom <strong>Danaco Gate · Custos qualitatis — Karta kompletności</strong> w sekcji <em>Analiza prawna</em> → import odpowiedzi z Claude.ai zaktualizuje tę kartę automatycznie.</div>'
          ))+
        '</div>';
      })()}

      <!-- ──────── KORESPONDENCJA przychodząca/wychodząca ──────── -->
      <div class="crm-card">
        <div class="crm-card-h">
          <h3>Korespondencja</h3>
          <button class="btn gold sm" onclick="crmAddKoresp()">+ Pismo</button>
        </div>
        ${koresp.length ? renderListaKoresp(koresp) : '<div class="crm-empty">Brak zarejestrowanej korespondencji.</div>'}
      </div>

      <!-- ──────── TERMINY procesowe ──────── -->
      <div class="crm-card">
        <div class="crm-card-h">
          <h3>Terminy procesowe</h3>
          <button class="btn gold sm" onclick="crmAddTermin()">+ Termin</button>
        </div>
        ${terminy.length ? renderListaTerminy(terminy) : '<div class="crm-empty">Brak terminów. Dodaj rozprawę, termin pisma lub opłatę.</div>'}
      </div>
    `;
  };

  function renderListaKoresp(arr){
    return '<table class="crm-table"><thead><tr><th>Data</th><th>Kierunek</th><th>Nadawca/Adresat</th><th>Temat</th><th>Kategoria</th><th></th></tr></thead><tbody>'
      + arr.slice().reverse().map(k=>{
        const dir = k.kierunek==='przych' ? '◄ przychodząca' : '► wychodząca';
        return `<tr>
          <td class="mono">${esc(k.data||'—')}</td>
          <td>${dir}</td>
          <td>${esc(k.podmiot||'—')}</td>
          <td>${esc(k.temat||'')}</td>
          <td>${esc(k.kategoria||'—')}</td>
          <td><button class="nc-del" onclick="crmDelEntry('korespondencja','${jsA(k.id)}')">×</button></td>
        </tr>`;
      }).join('') + '</tbody></table>';
  }

  function renderListaTerminy(arr){
    const today = new Date(); today.setHours(0,0,0,0);
    return '<table class="crm-table"><thead><tr><th>Data</th><th>Rodzaj</th><th>Opis</th><th>Dni</th><th></th></tr></thead><tbody>'
      + arr.slice().sort((a,b)=>(a.data||'').localeCompare(b.data||'')).map(t=>{
        const dni = t.data ? Math.ceil((window.__locD(t.data)-today)/86400000) : null;
        const col = dni===null?'var(--text-3)':dni<0?'var(--red)':dni<=7?'var(--red)':dni<=30?'var(--amber)':'var(--text-3)';
        return `<tr>
          <td class="mono">${esc(t.data||'—')}</td>
          <td>${esc(t.rodzaj||t.typ||'—')}</td>
          <td>${esc(t.opis||t.label||'')}</td>
          <td style="color:${col};font-weight:600">${dni===null?'—':dni<0?'+'+Math.abs(dni)+' po':dni+' dni'}</td>
          <td><button class="nc-del" onclick="crmDelEntry('terminy','${jsA(t.id)}')">×</button></td>
        </tr>`;
      }).join('') + '</tbody></table>';
  }

  // ═════════════════════════════════════════════════════════════
  //  Edycja kartoteki (formularz w modal'u)
  // ═════════════════════════════════════════════════════════════
  window.crmEdit = function(scope){
    const c = getCurrentCase(); const vc = getCurrentVaultCase();
    if(!c){ toast('Wybierz sprawę','warn'); return; }
    let title='', fields=[];
    const kd = (vc && vc.klient_dane) || {};
    const sd = (vc && vc.sprawa_dane) || {};
    if(scope==='strona' || scope==='klient' /* alias dla kompatybilności */){
      title = 'Strona / uczestnik postępowania';
      fields = [
        {k:'klient_dane.typ',label:'Typ',type:'select',opts:[['osoba','Osoba fizyczna'],['firma','Firma']],val:kd.typ||'osoba'},
        {k:'klient_dane.imie',label:'Imię',val:kd.imie||''},
        {k:'klient_dane.nazwisko',label:'Nazwisko',val:kd.nazwisko||''},
        {k:'klient_dane.firma',label:'Nazwa firmy',val:kd.firma||''},
        {k:'klient_dane.pesel',label:'PESEL',val:kd.pesel||''},
        {k:'klient_dane.nip',label:'NIP',val:kd.nip||''},
        {k:'klient_dane.krs',label:'KRS',val:kd.krs||''},
        {k:'klient_dane.adres',label:'Adres (ulica, nr)',val:kd.adres||''},
        {k:'klient_dane.kod_pocztowy',label:'Kod pocztowy',val:kd.kod_pocztowy||''},
        {k:'klient_dane.miasto',label:'Miasto',val:kd.miasto||''},
        {k:'klient_dane.edoreczenia',label:'e-Doręczenia (ADE)',val:kd.edoreczenia||''},
        {k:'klient_dane.notatka',label:'Notatka',type:'textarea',val:kd.notatka||''},
      ];
    } else if(scope==='sprawa'){
      title = 'Dane procesowe sprawy';
      fields = [
        {k:'sygnatura',label:'Sygnatura',val:c.sygnatura||''},
        {k:'sad',label:'Sąd / Organ',val:c.sad||''},
        {k:'sprawa_dane.wydzial',label:'Wydział',val:sd.wydzial||''},
        {k:'sprawa_dane.sedzia',label:'Sędzia / referent',val:sd.sedzia||''},
        {k:'strona_przeciw',label:'Strona przeciwna',val:c.strona_przeciw||''},
        {k:'sprawa_dane.pelnomocnik_przeciw',label:'Pełnomocnik przeciwnika',val:sd.pelnomocnik_przeciw||''},
        {k:'sprawa_dane.wps',label:'WPS (wartość przedmiotu sporu)',val:sd.wps||''},
        {k:'etap',label:'Etap',val:c.etap||''},
        {k:'sprawa_dane.status_sprawy',label:'Status',type:'select',opts:[['aktywna','aktywna'],['zawieszona','zawieszona'],['zakonczona','zakończona'],['archiwum','archiwum']],val:sd.status_sprawy||'aktywna'},
        {k:'sprawa_dane.data_wszczecia',label:'Data wszczęcia (YYYY-MM-DD)',val:sd.data_wszczecia||''},
        {k:'sprawa_dane.data_zakonczenia',label:'Data zakończenia (YYYY-MM-DD)',val:sd.data_zakonczenia||''},
        {k:'sprawa_dane.rezultat',label:'Rezultat',type:'textarea',val:sd.rezultat||''},
      ];
    } else { return; }
    openCrmEditModal(title, fields, c.id);
  };

  function openCrmEditModal(title, fields, caseId){
    let m = document.getElementById('crm-edit-modal');
    if(!m){
      m = document.createElement('div');
      m.id = 'crm-edit-modal';
      m.style.cssText = 'position:fixed;inset:0;background:rgba(0,0,0,0.45);z-index:calc(var(--dn-warstwa-okno) + 9);display:flex;align-items:center;justify-content:center;padding:20px';
      document.body.appendChild(m);
    }
    const inner = fields.map(f=>{
      if(f.type==='select'){
        return `<label class="crm-field"><span>${esc(f.label)}</span><select data-k="${esc(f.k)}">${f.opts.map(o=>`<option value="${esc(o[0])}"${o[0]===f.val?' selected':''}>${esc(o[1])}</option>`).join('')}</select></label>`;
      }
      if(f.type==='textarea'){
        return `<label class="crm-field"><span>${esc(f.label)}</span><textarea data-k="${esc(f.k)}" rows="3">${esc(f.val)}</textarea></label>`;
      }
      if(f.type==='number'){
        return `<label class="crm-field"><span>${esc(f.label)}</span><input data-k="${esc(f.k)}" type="number" step="0.01" value="${esc(f.val)}"></label>`;
      }
      return `<label class="crm-field"><span>${esc(f.label)}</span><input data-k="${esc(f.k)}" type="text" value="${esc(f.val)}"></label>`;
    }).join('');
    m.innerHTML = `
      <div class="crm-modal-card">
        <div class="crm-modal-h">
          <h3>${esc(title)}</h3>
          <button class="crm-modal-x" onclick="document.getElementById('crm-edit-modal').remove()">✕</button>
        </div>
        <div class="crm-modal-body">${inner}</div>
        <div class="crm-modal-foot">
          <button class="btn ghost" onclick="document.getElementById('crm-edit-modal').remove()">Anuluj</button>
          <button class="btn gold" id="crm-modal-save">Zapisz</button>
        </div>
      </div>`;
    m.style.display = 'flex';
    document.getElementById('crm-modal-save').onclick = async ()=>{
      const patch = {};
      m.querySelectorAll('[data-k]').forEach(el=>{
        const path = el.getAttribute('data-k').split('.');
        let v = el.value;
        if(el.type==='number') v = Number(v)||0;
        let cur = patch;
        for(let i=0;i<path.length-1;i++){
          cur[path[i]] = cur[path[i]] || {};
          cur = cur[path[i]];
        }
        cur[path[path.length-1]] = v;
      });
      const ok = await apiMerge(caseId, patch);
      if(ok){
        toast('Zapisano','ok');
        m.remove();
        await reloadVault();
        renderKartaSprawy();
      }
    };
  }

  // ─── Dodawanie wpisów (korespondencja, termin) ─
  window.crmAddKoresp = function(){
    const c = getCurrentCase(); if(!c) return;
    openCrmEditModal('Nowa korespondencja procesowa', [
      {k:'data',label:'Data',val:todayISO()},
      {k:'kierunek',label:'Kierunek',type:'select',opts:[['przych','◄ przychodząca'],['wych','► wychodząca']],val:'przych'},
      {k:'podmiot',label:'Nadawca / Adresat (np. SR Cieszyn, PR Cieszyn, M. Kowalski)',val:''},
      {k:'temat',label:'Temat / o czym',val:''},
      {k:'kategoria',label:'Kategoria',type:'select',opts:[['sad','sąd'],['strona','strona przeciwna'],['organ','organ administracji'],['biegly','biegły'],['inne','inne']],val:'sad'},
      {k:'sposob',label:'Sposób doręczenia',type:'select',opts:[['edor','e-Doręczenia'],['epuap','ePUAP'],['poczta','poczta tradycyjna'],['osobiscie','osobiście / biuro podawcze'],['kurier','kurier'],['email','email'],['inne','inne']],val:'edor'},
      {k:'data_doreczenia',label:'Data odebrania/doręczenia (jeśli inna niż wysyłki)',val:''},
    ], c.id);
    document.getElementById('crm-modal-save').onclick = async ()=>{
      const entry = collectFlat();
      const r = await apiAppend(c.id, 'korespondencja', entry);
      if(r){ toast('Korespondencja dodana','ok'); document.getElementById('crm-edit-modal').remove(); await reloadVault(); renderKartaSprawy(); }
    };
  };

  window.crmAddTermin = function(){
    const c = getCurrentCase(); if(!c) return;
    openCrmEditModal('Nowy termin procesowy', [
      {k:'data',label:'Data (YYYY-MM-DD)',val:todayISO()},
      {k:'rodzaj',label:'Rodzaj',type:'select',opts:[['rozprawa','rozprawa'],['pismo','termin pisma'],['oplata','opłata'],['apelacja','apelacja'],['zazalenie','zażalenie'],['skarga','skarga'],['inne','inne']],val:'rozprawa'},
      {k:'opis',label:'Opis',val:''},
      {k:'godzina',label:'Godzina (HH:MM, opcjonalnie)',val:''},
    ], c.id);
    document.getElementById('crm-modal-save').onclick = async ()=>{
      const entry = collectFlat();
      const r = await apiAppend(c.id, 'terminy', entry);
      if(r){ toast('Termin dodany','ok'); document.getElementById('crm-edit-modal').remove(); await reloadVault(); renderKartaSprawy(); }
    };
  };

  // ─── Helper do zbierania pól z modal'u (flat, bez dot-paths) ──
  function collectFlat(){
    const m = document.getElementById('crm-edit-modal');
    if(!m) return {};
    const obj = {};
    m.querySelectorAll('[data-k]').forEach(el=>{
      const k = el.getAttribute('data-k');
      obj[k] = el.value;
    });
    return obj;
  }

  // ─── Kasowanie wpisu z tablicy ──────────────────────────────
  window.crmDelEntry = async function(field, entryId){
    if(!confirm('Usunąć wpis '+entryId+'?')) return;
    const c = getCurrentCase(); if(!c) return;
    const vc = getCurrentVaultCase(); if(!vc) return;
    const arr = (vc[field]||[]).filter(x=>x.id!==entryId);
    const patch = {}; patch[field] = arr;
    // arr w deep_merge zastępuje całą tablicę
    const ok = await apiMerge(c.id, patch);
    if(ok){ toast('Wpis usunięty','ok'); await reloadVault(); renderKartaSprawy(); }
  };

  // ═════════════════════════════════════════════════════════════
  //  EKSPORT KONTEKSTU DO CLAUDE.AI
  // ═════════════════════════════════════════════════════════════
  const EKSPORT_PRESETY = {
    'pelny':       'Pełny kontekst sprawy (dla pierwszej rozmowy)',
    'strategia':   'Do dyskusji o strategii (A/B/C, ryzyka, rekomendacja)',
    'pismo':       'Do napisania pisma procesowego',
    'analiza':     'Do analizy stanu faktycznego i zarzutów',
    'ryzyko':      'Do oceny ryzyka procesowego',
    'klient':      'Do rozmowy z klientem (memorandum)',
  };

  window.openEksportModal = function(){
    // Ujednolicenie systemów presetów (Task 4 instrukcji):
    // jeśli dostępny pełny system 17-presetowy z hub-protokol.js → użyj go.
    // Stary modal z 4 presetami (pelny/strategia/pismo/analiza) zostaje jako fallback
    // tylko gdy hub-protokol.js nie wczytał się jeszcze.
    if(typeof window.openProtokolExport === 'function'){
      return window.openProtokolExport();
    }
    const c = getCurrentCase();
    if(!c){ toast('Wybierz sprawę','warn'); return; }
    let m = document.getElementById('crm-export-modal');
    if(!m){
      m = document.createElement('div');
      m.id = 'crm-export-modal';
      m.style.cssText = 'position:fixed;inset:0;background:rgba(0,0,0,0.45);z-index:calc(var(--dn-warstwa-okno) + 9);display:flex;align-items:center;justify-content:center;padding:20px';
      document.body.appendChild(m);
    }
    const opts = Object.entries(EKSPORT_PRESETY).map(([k,v])=>`<option value="${k}">${esc(v)}</option>`).join('');
    m.innerHTML = `
      <div class="crm-modal-card" style="max-width:780px">
        <div class="crm-modal-h">
          <h3>Eksportuj kontekst sprawy do Claude.ai</h3>
          <button class="crm-modal-x" onclick="document.getElementById('crm-export-modal').remove()">✕</button>
        </div>
        <div class="crm-modal-body">
          <label class="crm-field">
            <span>Preset</span>
            <select id="exp-preset">${opts}</select>
          </label>
          <label class="crm-field">
            <span>Dodatkowe instrukcje (opcjonalnie)</span>
            <textarea id="exp-extra" rows="3" placeholder="np. Skup się na ataku zarzutu wiarygodności świadka X..."></textarea>
          </label>
          <div style="margin:14px 0;padding:12px;background:var(--gold-ghost);border-radius:var(--dn-r-xs);font:400 var(--dn-fs-sm)/1.5 system-ui">
            <strong>Protokół:</strong> Claude zostanie poinstruowany, żeby odpowiedział w formacie markdown z sekcjami <code>## STAN_FAKTYCZNY</code>, <code>## ZARZUTY</code>, <code>## STRATEGIA</code> itp. Później wklejasz odpowiedź w <em>Importuj wynik</em>.
          </div>
          <label class="crm-field">
            <span>Podgląd promptu</span>
            <textarea id="exp-preview" rows="14" style="font-family:'JetBrains Mono',monospace;font-size:var(--dn-fs-sm)"></textarea>
          </label>
        </div>
        <div class="crm-modal-foot" style="gap:8px;flex-wrap:wrap">
          <button class="btn ghost" onclick="document.getElementById('crm-export-modal').remove()">Zamknij</button>
          <button class="btn ghost" id="exp-copy" style="display:inline-flex;align-items:center;gap:5px"><svg viewBox="0 0 24 24" width="12" height="12" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="9" y="9" width="13" height="13" rx="2" ry="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/></svg>Tylko skopiuj</button>
          <button class="btn gold" id="exp-copy-open" style="display:inline-flex;align-items:center;gap:5px"><svg viewBox="0 0 24 24" width="12" height="12" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="9" y="9" width="13" height="13" rx="2" ry="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/></svg>Skopiuj + otwórz Claude.ai w nowej karcie</button>
        </div>
      </div>`;
    m.style.display = 'flex';
    function refresh(){
      const preset = document.getElementById('exp-preset').value;
      const extra = document.getElementById('exp-extra').value;
      document.getElementById('exp-preview').value = buildPrompt(c, preset, extra);
    }
    document.getElementById('exp-preset').onchange = refresh;
    document.getElementById('exp-extra').oninput = refresh;
    refresh();
    async function copyToClipboard(txt){
      try {
        await navigator.clipboard.writeText(txt);
        return true;
      } catch(e){
        // Fallback dla niektórych przeglądarek
        const ta = document.getElementById('exp-preview');
        ta.select(); ta.setSelectionRange(0, txt.length);
        try { document.execCommand('copy'); return true; } catch(_){ return false; }
      }
    }
    async function logExportSesja(){
      try {
        await apiAppend(c.id, 'sesje_claude', {
          data: nowISO(),
          preset: preset_pretty(document.getElementById('exp-preset').value),
          status: 'wyslano',
          dodatkowe_instrukcje: document.getElementById('exp-extra').value || '',
          prompt_hash: hashStr(document.getElementById('exp-preview').value),
        });
      } catch(_){ window.__danacoUsterka && window.__danacoUsterka(_, 'hub-crm.js:527'); }
    }
    document.getElementById('exp-copy').onclick = async ()=>{
      const txt = document.getElementById('exp-preview').value;
      const ok = await copyToClipboard(txt);
      if(ok){
        toast('Skopiowano '+txt.length+' znaków — wklej w Claude.ai (Ctrl+V)','ok');
        await logExportSesja();
      } else {
        toast('Skopiuj ręcznie z pola podglądu (Ctrl+A → Ctrl+C)','warn');
      }
    };
    document.getElementById('exp-copy-open').onclick = async ()=>{
      const txt = document.getElementById('exp-preview').value;
      const ok = await copyToClipboard(txt);
      await logExportSesja();
      // Otwórz Claude.ai w nowej karcie
      window.open('https://claude.ai/new', '_blank', 'noopener');
      if(ok){
        toast('Skopiowano + otwieram Claude.ai. Wklej Ctrl+V w nowej karcie.','ok');
      } else {
        toast('Otwieram Claude.ai — skopiuj prompt ręcznie z podglądu.','warn');
      }
    };
  };

  function preset_pretty(k){ return EKSPORT_PRESETY[k] || k; }

  function hashStr(s){
    let h = 0;
    for(let i=0;i<s.length;i++){ h = ((h<<5)-h+s.charCodeAt(i))|0; }
    return 'h'+(h>>>0).toString(16);
  }

  function buildPrompt(c, preset, extra){
    const vc = getCurrentVaultCase();
    const kd = (vc && vc.klient_dane) || {};
    const sd = (vc && vc.sprawa_dane) || {};
    const docs = (vc && vc.dokumenty) || [];
    const sf = (vc && vc.stan_faktyczny) || [];
    const zar = (vc && vc.zarzuty) || [];
    const dow = (vc && vc.dowody) || [];

    const sek_protokol = preset==='strategia'
      ? '## STRATEGIA, ## RYZYKA, ## REKOMENDACJA'
      : preset==='pismo'
      ? '## PISMO_KOMPARYCJA, ## PISMO_PETITUM, ## PISMO_ZARZUTY, ## PISMO_UZASADNIENIE, ## PISMO_WNIOSKI_DOWODOWE, ## ORZECZNICTWO'
      : preset==='analiza'
      ? '## STAN_FAKTYCZNY, ## ZARZUTY, ## DOWODY, ## STANOWISKA_STRON'
      : preset==='ryzyko'
      ? '## RYZYKA, ## SCENARIUSZE, ## REKOMENDACJA'
      : preset==='klient'
      ? '## MEMORANDUM_TRESC, ## REKOMENDACJA, ## DALSZE_KROKI'
      : '## STAN_FAKTYCZNY, ## ZARZUTY, ## DOWODY, ## STRATEGIA, ## RYZYKA, ## REKOMENDACJA, ## TERMINY';

    const naglowek = `# KONTEKST SPRAWY — ${c.sygnatura || c.folder}\n\n`;
    const wstep = `**Sygnatura:** ${c.sygnatura||'—'}\n**Sąd / Organ:** ${c.sad||c.organ||'—'}\n**Wydział:** ${sd.wydzial||'—'}  ·  **Sędzia:** ${sd.sedzia||'—'}\n**Rodzaj:** ${c.rodzaj||'—'} (${c.rezim||'—'})\n**Rola klienta:** ${c.rola||'—'}\n**Strona przeciwna:** ${c.strona_przeciw||'—'}\n**WPS:** ${sd.wps||'n/d'}\n**Etap:** ${c.etap||'—'}\n\n`;

    const klient_blok = `## KLIENT\n- Imię/firma: ${(kd.typ==='firma'?kd.firma:((kd.imie||'')+' '+(kd.nazwisko||c.klient||''))).trim() || c.klient || '—'}\n- ${kd.typ==='firma'?'NIP':'PESEL'}: ${kd.typ==='firma'?(kd.nip||'—'):(kd.pesel||'—')}\n- Adres: ${[kd.adres,kd.kod_pocztowy,kd.miasto].filter(x=>x&&x.trim()).join(', ')||'—'}\n\n`;

    const dokumenty_blok = docs.length
      ? `## DOKUMENTY W AKTACH (${docs.length})\n` + docs.map(d=>`- **${d.id}** [${d.cat}] ${d.nazwa} (${d.data_modyfikacji||'—'}, ${d.rozmiar_kb||0} KB)`).join('\n') + '\n\n'
      : '## DOKUMENTY W AKTACH\n(brak)\n\n';

    const sf_blok = sf.length
      ? `## DOTYCHCZASOWY STAN FAKTYCZNY\n` + sf.map(x=>`- ${x.data||'—'} | ${x.fakt||x.t||''} ${x.pinpoint?'('+x.pinpoint+')':''}`).join('\n') + '\n\n'
      : '';

    const zar_blok = zar.length
      ? `## DOTYCHCZASOWE ZARZUTY\n` + zar.map(z=>`- ${z.nr||'?'}. ${z.podstawa||''} — ${z.tresc||''}`).join('\n') + '\n\n'
      : '';

    const dow_blok = dow.length
      ? `## DOWODY KLUCZOWE\n` + dow.map(d=>`- ${d.id||'?'} | ${d.nazwa||''} — ${d.rola||''}`).join('\n') + '\n\n'
      : '';

    const dod = (extra||'').trim()
      ? `## DODATKOWE INSTRUKCJE OPERATORA\n${extra.trim()}\n\n`
      : '';

    const cel = `## CEL TEJ ROZMOWY\n${preset_pretty(preset)}\n\n`;

    const protokol = `---

## PROTOKÓŁ ODPOWIEDZI (OBOWIĄZKOWY)

**WAŻNE — zwróć odpowiedź jako ARTYFAKT (panel boczny w Claude.ai):**

1. Utwórz **artefakt typu \`text/markdown\`** o nazwie pliku w formacie:
   \`danaco_<sygnatura_bez_spacji>_<typ>_<YYYY-MM-DD>.md\`
   (przykład: \`danaco_II_K_1329_25_analiza_2026-05-21.md\`)
2. Cała odpowiedź merytoryczna ma być **w tym artefakcie** — żebym mógł go pobrać jednym klikiem (ikona w panelu artefaktu).
3. Po pobraniu plik trafi do mojego folderu Pobrane, a aplikacja kancelaryjna wykryje go automatycznie i zaproponuje import jednym klikiem (bez kopiowania i wklejania).

**Wewnątrz artefaktu — struktura markdown:**

Każda sekcja merytoryczna musi być w bloku zaczynającym się od nagłówka \`## NAZWA_SEKCJI\` (wielkimi literami, podkreślenia zamiast spacji). Aplikacja sparsuje te sekcje automatycznie i wpisze treść do odpowiednich pól sprawy.

**Oczekiwane sekcje:** ${sek_protokol}

**Formaty wewnątrz sekcji (preferowane — z pipe'ami |):**

- \`## STAN_FAKTYCZNY\` — \`- YYYY-MM-DD | opis faktu | D-XX k.NN\`
- \`## ZARZUTY\` — \`1. **Podstawa prawna** — treść zarzutu | dowód: D-XX | linia: sygnatura SN\`
- \`## DOWODY\` — \`- D-XX | nazwa | rola dowodowa\`
- \`## STRATEGIA\` — \`### Wariant A (p=XX%)\` + cel + kroki + ryzyka
- \`## RYZYKA\` — \`- [poziom: wysokie|średnie|niskie] opis ryzyka\`
- \`## TERMINY\` — \`- YYYY-MM-DD | rodzaj | opis\`
- \`## REKOMENDACJA\` — krótki akapit (max 5 zdań)
- \`## ORZECZNICTWO\` — \`- SYGNATURA | sąd | data | teza\`
- \`## PISMO_KOMPARYCJA / PISMO_PETITUM / PISMO_ZARZUTY / PISMO_UZASADNIENIE\` — treść do wklejenia

Parser jest **tolerancyjny** — akceptuje też naturalny markdown z myślnikami (— – -) i polskie nazwy bez podkreśleń (\`## Stan faktyczny\` zadziała tak samo jak \`## STAN_FAKTYCZNY\`). Ale forma z pipe'ami jest najbardziej niezawodna.

**KONKRETNY PRZYKŁAD jak powinna wyglądać dobra odpowiedź:**

\`\`\`markdown
## STAN_FAKTYCZNY
- 2024-08-12 | Klient zawarł umowę nr 14/2024 z ABC sp. z o.o. na dostawę 30 jednostek | D-07 k.15
- 2024-08-14 | mBank wystawił zaświadczenie o linii kredytowej 500 tys. zł | D-11 k.318
- 2024-08-16 | Shenzhen Trading wycofał ofertę handlową | D-10 k.140

## ZARZUTY
1. **Obraza art. 410 KPK** — pominięcie w uzasadnieniu zaświadczenia mBank z 14.08.2024 | dowód: D-11 | linia: III KK 220/05
2. **Obraza art. 201 KPK** — oddalenie wniosku o uzupełnienie opinii biegłego | dowód: D-14 | linia: II KK 88/19

## DOWODY
- D-11 | Zaświadczenie mBank o linii kredytowej PLN 500.000 | dowód centralny obrony — pominięty w wyroku
- D-10 | Korespondencja klient ↔ Shenzhen Trading | sekwencja czasowa istnienia oferty w dacie umowy

## STRATEGIA
### Wariant A (p=65%)
Cel: uchylenie wyroku i uniewinnienie
Kroki:
- Zarzut nr 1 (art. 410 + 7 KPK) — pominięcie D-11
- Zarzut nr 2 (art. 201 KPK) — wadliwa opinia biegłego
- Wniosek dowodowy o uzupełnienie

### Wariant B (p=25%)
Cel: ...

## RYZYKA
- [poziom: wysokie] Sąd II instancji może utrzymać wyrok jeśli uzna pominięcie D-11 za nieistotne
- [poziom: średnie] Termin apelacji 14 dni — ryzyko opłaty po terminie

## TERMINY
- 2026-05-26 | apelacja | termin nieprzekraczalny 14 dni od doręczenia

## REKOMENDACJA
Wnieść apelację w wariancie A. Centralnym zarzutem jest obraza art. 410 KPK przez pominięcie D-11 w uzasadnieniu — to dowód centralny obrony, którego pominięcie ma wpływ na treść wyroku.
\`\`\`

**Wskazówki dla Ciebie:**
- Używaj \`## H2\` dla głównych sekcji, \`### H3\` tylko dla wariantów STRATEGIA
- Każdy fakt z pinpointem D-XX lub k.NN jeśli możliwe
- Nie pisz prozy w sekcjach listowych — tylko punkty (-)`;

    // Dolejka domyślnego szablonu (jeśli ustawiono w Ustawieniach + wybrano domyślny w Szablony)
    let szablonBlok = '';
    try {
      const sz = (typeof window.__getSzablonDolaczany === 'function') ? window.__getSzablonDolaczany() : '';
      if(sz && sz.trim()){
        // Strip front-matter
        const stripped = sz.replace(/^---[\s\S]*?---\s*/m, '').trim();
        szablonBlok = `\n\n---\n\n## SZABLON STRUKTURY ODPOWIEDZI (OBLIGATORYJNY)\n\nGenerując odpowiedź, **trzymaj się tej struktury 1:1** — sekcje, nazwy nagłówków, formaty wewnątrz sekcji muszą być identyczne. Aplikacja parsuje tę strukturę automatycznie.\n\n\`\`\`markdown\n${stripped}\n\`\`\`\n`;
      }
    } catch(e){ window.__danacoUsterka && window.__danacoUsterka(e, 'hub-crm.js:693'); }

    return naglowek + wstep + klient_blok + dokumenty_blok + sf_blok + zar_blok + dow_blok + dod + cel + protokol + szablonBlok;
  }

  // ═════════════════════════════════════════════════════════════
  //  IMPORT WYNIKU Z CLAUDE.AI
  // ═════════════════════════════════════════════════════════════
  window.openImportModal = function(){
    const c = getCurrentCase();
    if(!c){ toast('Wybierz sprawę','warn'); return; }
    // Defensive: zawsze świeży modal (zapobiega "display:none" pozostawionym)
    const old = document.getElementById('crm-import-modal');
    if(old) old.remove();
    const m = document.createElement('div');
    m.id = 'crm-import-modal';
    m.style.cssText = 'position:fixed;inset:0;background:rgba(0,0,0,0.55);z-index:calc(var(--dn-warstwa-powiadomienie) + 5);display:flex;align-items:center;justify-content:center;padding:20px';
    document.body.appendChild(m);
    m.innerHTML = `
      <div class="crm-modal-card" style="max-width:980px;width:100%;max-height:92vh;display:flex;flex-direction:column">
        <div class="crm-modal-h">
          <h3 style="display:flex;align-items:center;gap:8px"><svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" y1="15" x2="12" y2="3"/></svg>Wklej odpowiedź Claude — sprawa: ${esc(c.sygnatura||c.folder)}</h3>
          <button class="crm-modal-x" onclick="document.getElementById('crm-import-modal').remove()">✕</button>
        </div>
        <div class="crm-modal-body" style="flex:1;overflow:auto">
          <div style="padding:12px 16px;background:rgba(74,122,96,0.10);border-left:3px solid var(--green,#4a7a60);border-radius:var(--dn-r-xs);margin-bottom:14px;font:400 var(--dn-fs-base)/1.5 system-ui">
            <strong>Jak to działa:</strong> wklej (Ctrl+V) <strong>całość</strong> tego co Claude napisał — z dowolnym formatowaniem, z prologiem, z różnymi nazwami sekcji.
            Heurystyczny parser sam wykryje co jest co (Stan faktyczny / Kalendarium / Zarzuty / Orzecznictwo / Brief itd.) i zaproponuje import.
            Nie musisz pobierać pliku .md — wystarczy schowek.
          </div>
          <label class="crm-field">
            <span>Treść odpowiedzi Claude (Ctrl+V w pole)</span>
            <textarea id="imp-input" rows="14" autofocus style="font-family:'JetBrains Mono',monospace;font-size:var(--dn-fs-sm);line-height:1.5" placeholder="Wklej tutaj odpowiedź Claude... (Ctrl+V)&#10;&#10;Parser rozumie różne formaty:&#10;## STAN_FAKTYCZNY     /  ## Stan faktyczny&#10;### Kalendarium       /  **KALENDARIUM:**&#10;1. Identyfikacja      /  IDENTYFIKACJA STRON"></textarea>
          </label>
          <div class="row" style="gap:8px;margin:10px 0;flex-wrap:wrap;align-items:center">
            <button class="btn ghost sm" id="imp-paste" style="display:inline-flex;align-items:center;gap:5px"><svg viewBox="0 0 24 24" width="12" height="12" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M16 4h2a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h2"/><rect x="8" y="2" width="8" height="4" rx="1" ry="1"/></svg>Wklej ze schowka</button>
            <button class="btn ghost sm" id="imp-parse" style="display:inline-flex;align-items:center;gap:5px"><svg viewBox="0 0 24 24" width="12" height="12" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="11" cy="11" r="8"/><line x1="21" y1="21" x2="16.65" y2="16.65"/></svg>Sparsuj</button>
            <span id="imp-status" style="margin-left:auto;font:500 var(--dn-fs-base) system-ui;color:var(--text-3)"></span>
          </div>
          <div id="imp-preview"></div>
        </div>
        <div class="crm-modal-foot" style="gap:8px;flex-wrap:wrap">
          <button class="btn ghost" onclick="document.getElementById('crm-import-modal').remove()">Anuluj</button>
          <button class="btn gold" id="imp-apply" disabled>✓ Zaimportuj wszystko (przycisk pojawi się po sparsowaniu)</button>
        </div>
      </div>`;

    // Auto-paste przy otwieraniu (jeśli mamy uprawnienia do schowka — Chrome)
    setTimeout(async ()=>{
      try {
        const txt = await navigator.clipboard.readText();
        if(txt && txt.length > 200){  // tylko jeśli wygląda jak realna odpowiedź
          if(confirm('Wykryłem '+txt.length+' znaków w schowku — wstawić jako odpowiedź Claude?')){
            document.getElementById('imp-input').value = txt;
            document.getElementById('imp-parse').click();
          }
        }
      } catch(_){ window.__danacoUsterka && window.__danacoUsterka(_, 'hub-crm.js:750'); }
    }, 200);

    // Auto-parse po wklejeniu w textarea
    document.getElementById('imp-input').addEventListener('paste', () => {
      setTimeout(()=>document.getElementById('imp-parse').click(), 50);
    });
    m.style.display = 'flex';
    let parsed = null;
    document.getElementById('imp-paste').onclick = async ()=>{
      try {
        const txt = await navigator.clipboard.readText();
        document.getElementById('imp-input').value = txt;
        document.getElementById('imp-status').textContent = 'Wklejono '+txt.length+' znaków';
      } catch(e){ toast('Brak dostępu do schowka — wklej ręcznie (Ctrl+V)','warn'); }
    };
    document.getElementById('imp-parse').onclick = ()=>{
      const txt = document.getElementById('imp-input').value;
      if(!txt.trim()){
        document.getElementById('imp-status').textContent = 'Wklej najpierw odpowiedź Claude';
        document.getElementById('imp-apply').disabled = true;
        return;
      }
      parsed = parseClaudeResponse(txt);
      renderImpPreview(parsed);
      const cnt = Object.keys(parsed.sections).length;
      const btn = document.getElementById('imp-apply');
      if(cnt > 0){
        document.getElementById('imp-status').innerHTML = `<span style="color:var(--green,#4a7a60);font-weight:700">✓ ${cnt} ${cnt===1?'sekcja':'sekcji'} gotowych do importu</span>`;
        btn.textContent = `✓ Zaimportuj ${cnt} ${cnt===1?'sekcję':'sekcji'} do sprawy`;
        btn.disabled = false;
      } else if(txt.trim().length > 50){
        // FALLBACK — Claude nie użył protokołu, ale tekst jest — pozwól zachować jako notatkę
        document.getElementById('imp-status').innerHTML = `<span style="color:var(--amber,#8a6820);font-weight:700">⚠ Claude nie użył protokołu — mogę zachować jako notatkę</span>`;
        btn.innerHTML = '<svg viewBox="0 0 24 24" width="12" height="12" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" style="margin-right:4px;vertical-align:-1px"><path d="M19 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11l5 5v11a2 2 0 0 1-2 2z"/><polyline points="17 21 17 13 7 13 7 21"/><polyline points="7 3 7 8 15 8"/></svg>Zachowaj jako notatkę sprawy';
        btn.disabled = false;
      } else {
        document.getElementById('imp-status').innerHTML = `<span style="color:var(--red,#a04040);font-weight:700">⚠ Brak treści do importu</span>`;
        btn.textContent = 'Brak danych do importu';
        btn.disabled = true;
      }
    };
    document.getElementById('imp-apply').onclick = async ()=>{
      if(!parsed){ toast('Najpierw sparsuj odpowiedź','warn'); return; }
      const rawMd = document.getElementById('imp-txt')?.value || '';
      const r = await applyParsedToCase(c.id, parsed, rawMd);
      if(r){
        toast(`Zaimportowano: ${r.applied.join(', ')}`,'ok');
        document.getElementById('crm-import-modal').remove();
        await reloadVault();
        renderKartaSprawy();
        // Odśwież także zakładki w widoku sprawy
        try { if(typeof window.__replaceCaseSections === 'function') window.__replaceCaseSections(c); } catch(e){ window.__danacoUsterka && window.__danacoUsterka(e, 'hub-crm.js:802'); }
      }
    };
  };

  function renderImpPreview(parsed){
    const target = document.getElementById('imp-preview');
    if(!target) return;
    const entries = Object.entries(parsed.sections);
    if(!entries.length){
      target.innerHTML = `
        <div style="padding:20px;background:rgba(160,64,64,0.08);border-left:3px solid var(--red,#a04040);border-radius:var(--dn-r-xs)">
          <div style="font:700 var(--dn-fs-base) system-ui;color:var(--red,#a04040);margin-bottom:6px">⚠ Parser nie znalazł nazwanych sekcji</div>
          <div style="font:400 var(--dn-fs-sm)/1.6 system-ui;color:var(--text-2)">
            Heurystyka próbuje wykrywać nagłówki w różnych formach (## NAZWA, ### Nazwa, **NAZWA:**, "STAN FAKTYCZNY:", "1. Stan faktyczny"), ale nic nie wykryła.<br><br>
            <strong>Co zrobić?</strong>
            <ul style="margin:6px 0;padding-left:18px">
              <li>Sprawdź czy wkleiłeś treść (nie pusta);</li>
              <li>Poproś Claude'a o sformatowanie: <em>"Zwróć odpowiedź z nagłówkami w formacie ## STAN_FAKTYCZNY, ## ZARZUTY itd."</em></li>
              <li>Lub: skopiuj fragmenty ręcznie do <em>Notatki</em> sprawy.</li>
            </ul>
          </div>
        </div>`;
      return;
    }
    // Statystyki dla każdej sekcji
    const stats = entries.map(([name, body])=>{
      const lineCount = body.split('\n').filter(l=>l.trim()).length;
      const dates = (body.match(/\b\d{4}-\d{2}-\d{2}\b|\b\d{1,2}[.\/]\d{1,2}[.\/]\d{2,4}\b/g)||[]).length;
      const arts  = (body.match(/\bart\.\s*\d+/gi)||[]).length;
      const sygn  = (body.match(/\b[IVX]+\s+[A-Z]{1,3}\s+\d+\/\d{2,4}\b|\b\d{1,3}\s*-\s*\d\.Ds\.\d+\.\d{4}\b/g)||[]).length;
      const dxx   = (body.match(/\bD-\d{2}\b/g)||[]).length;
      const lists = (body.match(/^\s*[-*•]\s+/gm)||[]).length;
      const preview = body.split('\n').slice(0,4).join('\n');
      const more = body.split('\n').length > 4 ? `\n_... (+${body.split('\n').length-4} linii)_` : '';
      const badges = [];
      if(dates) badges.push(`<span style="background:rgba(74,122,96,0.15);color:var(--green,#4a7a60);padding:2px 6px;border-radius:var(--dn-r-xs);font:600 var(--dn-fs-xs) system-ui">${dates} dat</span>`);
      if(arts) badges.push(`<span style="background:rgba(170,135,72,0.15);color:var(--gold-dark,#8a6820);padding:2px 6px;border-radius:var(--dn-r-xs);font:600 var(--dn-fs-xs) system-ui">${arts} art.</span>`);
      if(sygn) badges.push(`<span style="background:rgba(106,74,138,0.15);color:var(--purple,#6A4A8A);padding:2px 6px;border-radius:var(--dn-r-xs);font:600 var(--dn-fs-xs) system-ui">${sygn} sygn.</span>`);
      if(dxx) badges.push(`<span style="background:rgba(74,106,138,0.15);color:var(--blue,#4A6A8A);padding:2px 6px;border-radius:var(--dn-r-xs);font:600 var(--dn-fs-xs) system-ui">${dxx} D-XX</span>`);
      if(lists) badges.push(`<span style="background:rgba(160,160,160,0.15);color:var(--text-3);padding:2px 6px;border-radius:var(--dn-r-xs);font:600 var(--dn-fs-xs) system-ui">${lists} pozycji listy</span>`);
      return `
        <div style="margin:10px 0;padding:12px 14px;background:var(--card);border:1px solid var(--border-subtle);border-radius:var(--dn-r-sm)">
          <div style="display:flex;justify-content:space-between;gap:8px;align-items:center;margin-bottom:6px">
            <div style="font:700 var(--dn-fs-base) var(--ff-m);color:var(--gold-dark,#8a6820)">## ${esc(name)}</div>
            <div style="display:flex;gap:4px;flex-wrap:wrap">${badges.join('')}</div>
          </div>
          <pre style="font:400 var(--dn-fs-xs)/1.5 'JetBrains Mono',monospace;padding:8px;background:var(--surface);border-radius:var(--dn-r-xs);max-height:140px;overflow:auto;margin:0;white-space:pre-wrap">${esc(preview)}${esc(more)}</pre>
        </div>`;
    }).join('');
    target.innerHTML = `
      <div style="padding:12px 16px;background:rgba(74,122,96,0.12);border:1px solid var(--green,#4a7a60);border-radius:var(--dn-r-xs);margin-bottom:14px">
        <div style="font:700 var(--dn-fs-base) system-ui;color:var(--green,#4a7a60)">✓ Znaleziono ${entries.length} ${entries.length===1?'sekcję':'sekcji'} do zaimportowania</div>
        <div style="font:400 var(--dn-fs-xs) system-ui;color:var(--text-3);margin-top:2px">Po imporcie zaktualizują się odpowiednie pola w vault.json i sekcje aplikacji.</div>
      </div>
      ${stats}`;
  }

  // ─── Parser markdown odpowiedzi Claude ──────────────────────
  // ═════════════════════════════════════════════════════════════
  //  HEURYSTYCZNY PARSER ODPOWIEDZI CLAUDE
  // ═════════════════════════════════════════════════════════════
  // Stary parser wymagał DOKŁADNIE `## NAZWA_UPPERCASE_WITH_UNDERSCORE`.
  // W praktyce Claude pisze różnie: "## Stan faktyczny", "### STAN_FAKTYCZNY",
  // "**STAN FAKTYCZNY:**", "STAN FAKTYCZNY", "1. Stan faktyczny" itd.
  // To powodowało 0 zaimportowanych odpowiedzi mimo wielu sesji wysłanych.
  //
  // Nowy parser jest tolerancyjny:
  //  - Dowolny poziom nagłówka markdown (#, ##, ###, ####)
  //  - Pogrubienie jako nagłówek: **NAZWA** / **NAZWA:**
  //  - Sama linia uppercase: "STAN FAKTYCZNY" / "STAN FAKTYCZNY:"
  //  - Numerowane: "1. Stan faktyczny" / "1) Stan faktyczny"
  //  - Polskie znaki, spacje, łączniki → normalizowane do UPPERCASE_UNDERSCORE
  //  - Niezależnie od kolejności i ilości sekcji
  function parseClaudeResponse(text){
    const sections = {};
    const aliases = {};  // mapa norm_nazwy → kanoniczna nazwa
    const lines = (text||'').split(/\r?\n/);

    // Słownik aliasów — różne formy → kanoniczna nazwa
    // (kanoniczne nazwy to te, na które aplikacja mapuje do pól vault)
    const ALIASES = {
      // Agent-1 Mapa sprawy
      'STAN_FAKTYCZNY': ['stan faktyczny','fakty','ustalenia faktyczne','stan_faktyczny'],
      'IDENTYFIKACJA': ['identyfikacja','identyfikacja stron','strony i przedmiot'],
      'KALENDARIUM':   ['kalendarium','chronologia','timeline','daty'],
      'ENTITY_TRACKING':['entity tracking','osoby i podmioty','strony','podmioty','entity_tracking'],
      'TIMELINE_AS_PROOF':['timeline as proof','os czasu jako dowod','chronologia dowodowa','timeline_as_proof'],
      // Agent-1 Karta
      'KARTA_KOMPLETNOSC':['karta kompletnosc','karta kompletności','kompletnosc akt','kompletność akt','checklist akt','karta_kompletnosc'],
      'BRAKI_AKT':['braki akt','braki','co brakuje','braki_akt'],
      'DOWODY_ZABEZPIECZONE':['dowody zabezpieczone','dowody_zabezpieczone'],
      'PISMA_W_DRODZE':['pisma w drodze','oczekiwane doreczenia','pisma_w_drodze'],
      'REKOMENDACJA_AKT':['rekomendacja akt','rekomendacja_akt','rekomendacja'],
      // Agent-2 Dekonstrukcja
      'SPRZECZNOSCI_INTER_DICTA':['sprzecznosci inter dicta','sprzeczności inter dicta','wewnetrzne sprzecznosci'],
      'ROZNICE_WERSJI':['roznice wersji','różnice wersji'],
      'PRZEMILCZENIA':['przemilczenia','co pominieto','co pominięto'],
      'WYTRYCHY_PROCEDURALNE':['wytrychy proceduralne'],
      'BLEDY_SADU':['bledy sadu','błędy sądu'],
      'NIEADEKWATNOSC_DOWODOW':['nieadekwatnosc dowodow','nieadekwatność dowodów'],
      // Agent-3 LEX
      'PRZEPISY_BAZOWE':['przepisy bazowe','przepisy','podstawy prawne','przepisy_bazowe'],
      'ORZECZNICTWO':['orzecznictwo','tezy sn','tezy sa','wyroki','orzeczenia'],
      'KOMENTARZE':['komentarze','komentarze doktrynalne','doktryna'],
      'LINIE_ORZECZNICZE':['linie orzecznicze','linia orzecznicza','linie_orzecznicze'],
      'LEX_TRACE':['lex trace','lex_trace','slad lex','ślad lex','wywolania lex'],
      // Agent-4 Subsumpcja klasyczna
      'SUBSUMPCJA_KOTWICE':['subsumpcja kotwice','kotwice','kotwice 5-elementowe','subsumpcja_kotwice'],
      'WARIANT_A':['wariant a'],
      'WARIANT_B':['wariant b'],
      'WARIANT_C':['wariant c'],
      'KANDYDACI_ARMATY':['kandydaci armaty','kandydaci na armate','kandydaci_armaty'],
      // Agent-5 Kreatywna
      'LEX_SPECIALIS_UKRYTA':['lex specialis ukryta','lex specialis'],
      'KLAUZULE_GENERALNE':['klauzule generalne','zasady wspolzycia spolecznego','zasady współżycia społecznego'],
      'SYNTEZA_MIEDZYGALEZIOWA':['synteza miedzygaleziowa','synteza międzygałęziowa'],
      'WYKLADNIA_KONSTYTUCYJNA':['wykladnia konstytucyjna','wykładnia konstytucyjna'],
      'WYKLADNIA_KONWENCYJNA':['wykladnia konwencyjna','wykładnia konwencyjna','ekpcz','etpcz','konwencja'],
      'ARGUMENT_Z_ZASAD':['argument z zasad','argumenty z zasad'],
      // Agent-6 Contra
      'ATAK_NA_FAKTY':['atak na fakty'],
      'ATAK_NA_DOWODY':['atak na dowody'],
      'ATAK_NA_NORME':['atak na norme','atak na normę','atak normatywny'],
      'ATAK_NA_WYKLADNIE':['atak na wykladnie','atak na wykładnię'],
      'ATAK_PROCEDURALNY':['atak proceduralny'],
      'PLAN_OBRONY':['plan obrony','obrona'],
      // Agent-0 Orchestrator
      'SYNTEZA_STRATEGICZNA':['synteza strategiczna','synteza','strategia glowna','strategia główna'],
      'ARMATA_GLOWNA':['armata glowna','armata główna','glowna armata','armata'],
      'ARMATA_ZAPASOWA':['armata zapasowa','zapasowa armata'],
      'RYZYKA_KONCOWE':['ryzyka koncowe','ryzyka końcowe','ryzyka'],
      'DECYZJA_OPERATORA':['decyzja operatora','do akceptacji','punkt kontrolny'],
      // Agent-7 Brief
      'BRIEF_TYTUL':['tytul','tytuł','typ pisma','brief tytul'],
      'BRIEF_PETITUM':['petitum','żądania','zadania pisma'],
      'BRIEF_ZARZUTY':['zarzuty','osnowa zarzutow','osnowa zarzutów'],
      'BRIEF_PODSTAWY':['podstawy','podstawy prawne','sygn armaty'],
      'BRIEF_STAN_FAKTYCZNY':['stan faktyczny briefu','brief stan faktyczny'],
      'BRIEF_ARGUMENTACJA':['argumentacja','most argumentacyjny','uzasadnienie'],
      'BRIEF_DOWODY':['dowody do powolania','dowody do powołania','dowody briefu'],
      'BRIEF_WNIOSKI':['wnioski','wnioski dowodowe'],
      'BRIEF_ZALACZNIKI':['zalaczniki','załączniki'],
      'BRIEF_KOSZTY':['koszty','oplata','opłata sądowa'],
      'BRIEF_RYZYKO':['ryzyko','ryzyko pisma'],
      // Agent-9 Audyt
      'GATE_0':['gate 0','gate 0 zgodnosc rezimowa','bramka 0'],
      'GATE_1':['gate 1','dopuszczalnosc srodka','bramka 1'],
      'GATE_2':['gate 2','pokrycie dowodowe','bramka 2'],
      'GATE_3':['gate 3','prawo i autorytet','bramka 3'],
      'GATE_4':['gate 4','formalia','bramka 4'],
      'GATE_5':['gate 5','zarzuty zaskarzeniowe','bramka 5'],
      'GATE_6':['gate 6','danacostyl','bramka 6'],
      'KONKLUZJA_AUDYTU':['konkluzja audytu','konkluzja','werdykt'],
      // Strategia/koszty/mowa/egzekucja
      'STRATEGIA':['strategia','plan strategiczny'],
      'KOSZTORYS':['kosztorys','kalkulacja kosztów','razem koszty'],
      'NOTATKI':['notatki','uwagi','komentarz'],
    };

    // Buduj reverse map: znormalizowana_nazwa → kanoniczna
    const REV = {};
    function normalize(s){
      return s.toLowerCase()
              .replace(/[ąa]/g,'a').replace(/[ćc]/g,'c').replace(/[ęe]/g,'e')
              .replace(/[łl]/g,'l').replace(/[ńn]/g,'n').replace(/[óo]/g,'o')
              .replace(/[śs]/g,'s').replace(/[źż]/g,'z')
              .replace(/[^a-z0-9 _]/g,' ')
              .replace(/\s+/g,' ')
              .trim();
    }
    for(const [canon, list] of Object.entries(ALIASES)){
      REV[normalize(canon).replace(/ /g,'_')] = canon;
      REV[normalize(canon)] = canon;
      list.forEach(a => { REV[normalize(a)] = canon; });
    }

    // Prefixy do usunięcia z nagłówka przed szukaniem aliasu
    // ("dotychczasowy stan faktyczny" → "stan faktyczny", "obecne terminy" → "terminy")
    const HEADER_FILLERS = [
      'dotychczasowy','dotychczasowa','dotychczasowe',
      'obecny','obecna','obecne',
      'aktualny','aktualna','aktualne',
      'najnowszy','najnowsza','najnowsze',
      'najpilniejsze','najwazniejsze','najwazniejszy','najwazniejsza',
      'wszystkie','wszelkie','glowne','glowna','glowny',
      'kluczowe','kluczowa','kluczowy',
      'ostatnie','ostatnia','ostatni',
      'pelna','pelne','pelny','pelnia',
      'krotka','krotki','krotkie',
      'wstepna','wstepne','wstepny',
      'koncowa','koncowe','koncowy',
      'wymagane','wymagana','wymagany',
    ];
    function stripFillers(n){
      let s = n;
      let changed = true;
      while(changed){
        changed = false;
        for(const f of HEADER_FILLERS){
          if(s === f) { return s; }  // nie wycinaj jak to całe słowo
          if(s.startsWith(f + ' ')){ s = s.slice(f.length+1); changed = true; break; }
        }
      }
      // Usuń też trailing "(N)" lub liczbę w nawiasie
      s = s.replace(/\s*\(\s*\d+\s*\)\s*$/,'').trim();
      return s;
    }

    // Lookup z partial-match: jeśli normalize'd nazwa zaczyna się od aliasu
    // ALBO alias jest zawarty jako pierwsze słowa nazwy — dopasuj.
    // Przykłady: "zarzuty apelacyjne" → ZARZUTY, "stan faktyczny sprawy" → STAN_FAKTYCZNY
    function lookupCanon(n){
      if(REV[n]) return REV[n];
      const u = n.replace(/ /g,'_');
      if(REV[u]) return REV[u];
      // Spróbuj po usunięciu prefiksów-wypełniaczy
      const stripped = stripFillers(n);
      if(stripped !== n){
        if(REV[stripped]) return REV[stripped];
        if(REV[stripped.replace(/ /g,'_')]) return REV[stripped.replace(/ /g,'_')];
      }
      // Partial: sprawdzamy każdy alias czy jest prefixem (po stripie)
      const candidates = [];
      const haystacks = [n, stripped];
      for(const h of haystacks){
        for(const key of Object.keys(REV)){
          if(key.length < 4) continue; // pomiń bardzo krótkie żeby uniknąć fałszywych dopasowań
          // dopasuj jeśli alias jest pierwszym słowem/słowami nagłówka
          if(h === key || h.startsWith(key + ' ') || h.startsWith(key + '_')){
            candidates.push({key, canon: REV[key], len: key.length});
          }
        }
        if(candidates.length) break;  // jeśli n złapane — nie próbuj stripped
      }
      // Jeszcze jeden poziom: "contains" — alias gdzieś w środku nazwy (jako całe słowa)
      // np. "Podstawy prawne zarzutu" → ZARZUTY (bo "zarzut" jest częścią "zarzutu")
      // To słabsze dopasowanie, używamy tylko gdy starts-with nic nie złapało
      if(!candidates.length){
        for(const key of Object.keys(REV)){
          if(key.length < 5) continue;
          const re = new RegExp('\\b' + key.replace(/_/g,'[ _]') + '\\b');
          if(re.test(n) || re.test(stripped)){
            candidates.push({key, canon: REV[key], len: key.length, weak: true});
          }
        }
      }
      if(candidates.length){
        // Wybierz najdłuższy match (najbardziej specyficzny)
        candidates.sort((a,b)=>b.len-a.len);
        return candidates[0].canon;
      }
      return null;
    }

    // Wykryj nagłówek z dowolnej formy
    function detectHeader(line){
      const t = line.trim();
      if(!t) return null;
      // ## NAZWA / ### NAZWA / # NAZWA
      let m = /^#{1,4}\s+(.+?)\s*:?\s*$/.exec(t);
      if(m){
        const name = m[1].replace(/[*`]+/g,'').trim();
        const n = normalize(name);
        const canon = lookupCanon(n);
        if(canon) return canon;
        // Może to być inny nagłówek (Claude swobodny) — wciąż go zachowaj jako sekcję
        // dla operatora ale UPPER_UNDERSCORE
        if(/^[a-z0-9 _-]{3,60}$/.test(n)) return n.toUpperCase().replace(/ /g,'_');
      }
      // **NAZWA:** / **NAZWA**
      m = /^\*{2}\s*([^*]+?)\s*:?\s*\*{2}\s*:?\s*$/.exec(t);
      if(m){
        const name = m[1].trim();
        const n = normalize(name);
        const canon = lookupCanon(n);
        if(canon) return canon;
        if(/^[a-z0-9 _-]{3,60}$/.test(n)) return n.toUpperCase().replace(/ /g,'_');
      }
      // CAPITALIZED LINE z dwukropkiem lub bez (min 2 słowa lub 1 dłuższe niż 4 znaki)
      m = /^([A-ZĄĆĘŁŃÓŚŹŻ][A-ZĄĆĘŁŃÓŚŹŻ0-9 _-]{4,60})\s*:?\s*$/.exec(t);
      if(m){
        const name = m[1].trim();
        const n = normalize(name);
        const canon = lookupCanon(n);
        if(canon) return canon;
        if(/^[a-z0-9 _-]{3,60}$/.test(n)) return n.toUpperCase().replace(/ /g,'_');
      }
      // "1. Nagłówek" / "1) Nagłówek"
      m = /^\d+[.)]\s+([A-ZĄĆĘŁŃÓŚŹŻ][^:.]{4,60})\s*:?\s*$/.exec(t);
      if(m){
        const n = normalize(m[1]);
        const canon = lookupCanon(n);
        if(canon) return canon;
      }
      return null;
    }

    let curName = null;
    let curBuf = [];
    for(const ln of lines){
      const hdr = detectHeader(ln);
      if(hdr){
        if(curName){
          const prev = sections[curName] || '';
          const newText = curBuf.join('\n').trim();
          sections[curName] = prev ? (prev + '\n\n' + newText) : newText;
        }
        curName = hdr;
        curBuf = [];
      } else if(curName){
        curBuf.push(ln);
      }
    }
    if(curName){
      const prev = sections[curName] || '';
      const newText = curBuf.join('\n').trim();
      sections[curName] = prev ? (prev + '\n\n' + newText) : newText;
    }

    // Usuń puste sekcje
    Object.keys(sections).forEach(k => { if(!sections[k]) delete sections[k]; });

    return { sections, _rawText: text || '' };
  }

  // Eksport do drag&drop i innych miejsc
  try { window.parseClaudeResponse = parseClaudeResponse; } catch(_){ window.__danacoUsterka && window.__danacoUsterka(_, 'hub-crm.js:1129'); }

  // ─── Zastosowanie sparsowanych sekcji do sprawy ─────────────
  // Trzeci argument rawMd (opcjonalny) — surowa odpowiedź Claude, używana do auto-zapisu artefaktu (FAZA 17).
  async function applyParsedToCase(caseId, parsed, rawMd){
    const applied = [];
    const merge = {};
    const appends = []; // [{field, entry}]

    // ─── Heurystyczne split'owanie linii ────────────────────────
    // Claude w czacie używa różnych separatorów: '|', ' — ', ' – ', ' - ', ': ', ' ('
    function smartSplit(line){
      // Próbuj najpierw pipe (sztywny protokół), potem em-dash, en-dash, hyphen, colon
      if(line.indexOf('|') !== -1){
        return line.split('|').map(s=>s.trim());
      }
      // Wyciągnij ewentualną datę z początku jako pierwszy element
      const dateMatch = /^(\d{4}-\d{2}-\d{2}|\d{2}[\.\/]\d{2}[\.\/]\d{2,4})\s*(?:[—–\-:]|\s)\s*(.*)$/.exec(line.trim());
      if(dateMatch){
        const rest = dateMatch[2];
        // Spróbuj wyciągnąć pinpoint (D-XX lub k.XX) z końca
        const pinMatch = /(.*?)(?:\s+|^)((?:D-\d+|k\.\s*\d+[\-\d]*)(?:\s*,?\s*(?:D-\d+|k\.\s*\d+[\-\d]*))*)$/.exec(rest);
        if(pinMatch){
          return [dateMatch[1], pinMatch[1].trim(), pinMatch[2].trim()];
        }
        return [dateMatch[1], rest.trim(), ''];
      }
      // Bez daty — spróbuj em-dash jako separator
      const dashSplit = line.split(/\s+[—–]\s+/);
      if(dashSplit.length >= 2){
        return dashSplit.map(s=>s.trim());
      }
      return [line.trim()];
    }

    function extractDate(s){
      const m = /(\d{4}-\d{2}-\d{2}|\d{1,2}[\.\/]\d{1,2}[\.\/]\d{2,4})/.exec(s||'');
      return m ? m[1] : '';
    }
    function extractPinpoint(s){
      const m = /(D-\d+(?:\s*,\s*D-\d+)*|k\.\s*\d+[\-\d,\s]*)/.exec(s||'');
      return m ? m[0].trim() : '';
    }

    // STAN_FAKTYCZNY — akceptuje:
    //   "- 2024-08-12 | fakt | D-07"
    //   "- 12.08.2024 — Klient zawarł umowę"
    //   "- Klient zawarł umowę dnia 12.08.2024 (D-07)"
    //   "- bezsporny fakt"  (bez daty)
    if(parsed.sections.STAN_FAKTYCZNY){
      const arr = parseList(parsed.sections.STAN_FAKTYCZNY).map(line=>{
        const parts = smartSplit(line);
        if(parts.length >= 2){
          return { data: parts[0]||extractDate(line), fakt: parts[1]||line, pinpoint: parts[2]||extractPinpoint(line) };
        }
        // Tylko jedno pole — wydziel datę inline jeśli jest
        const d = extractDate(line);
        const p = extractPinpoint(line);
        const fakt = line.replace(d,'').replace(p,'').replace(/^\s*[—–\-:]\s*/,'').trim() || line;
        return { data: d, fakt: fakt, pinpoint: p };
      });
      if(arr.length){ merge.stan_faktyczny = arr; applied.push('stan_faktyczny ('+arr.length+')'); }
    }

    // ZARZUTY — akceptuje:
    //   "1. **Art. 23 KC** — naruszenie... | D-09 | III CK 220/05"
    //   "1. **Art. 23 KC** — naruszenie X (D-09)"
    //   "**Naruszenie art. 286 KK** przez to że..."
    //   "1) Brak rozważenia dowodu D-11"
    if(parsed.sections.ZARZUTY){
      const arr = parseList(parsed.sections.ZARZUTY).map((line,i)=>{
        const numMatch = /^([0-9]+)[.)]\s*(.*)$/.exec(line);
        const body = numMatch ? numMatch[2] : line;
        const parts = smartSplit(body);
        const podstawa = extractBold(parts[0]) || (parts.length>=2 ? parts[0] : '');
        let tresc = stripBold(parts[0]);
        if(parts.length>=2){ tresc = parts.slice(1).join(' — '); }
        return {
          nr: numMatch ? Number(numMatch[1]) : i+1,
          podstawa: podstawa,
          tresc: tresc || body,
          dowod: extractPinpoint(body),
          linia: ''
        };
      }).filter(z => z.tresc);
      if(arr.length){ merge.zarzuty = arr; applied.push('zarzuty ('+arr.length+')'); }
    }

    // DOWODY — akceptuje:
    //   "- D-11 | Zaświadczenie mBank | dowód braku zamiaru"
    //   "- D-11 — Zaświadczenie mBank o linii kredytowej"
    //   "- Zaświadczenie mBank (D-11) — kluczowy dowód"
    if(parsed.sections.DOWODY){
      const arr = parseList(parsed.sections.DOWODY).map(line=>{
        const parts = smartSplit(line);
        const id = parts[0] && /^D-\d/i.test(parts[0]) ? parts[0] : extractPinpoint(line);
        const nazwa = parts.length>=2 ? parts[1] : (parts[0]||line);
        const rola = parts.length>=3 ? parts.slice(2).join(' — ') : '';
        return { id: id||'', nazwa: nazwa.replace(/\*\*/g,'').trim(), rola: rola };
      }).filter(d => d.nazwa);
      if(arr.length){ merge.dowody = arr; applied.push('dowody ('+arr.length+')'); }
    }

    // STRATEGIA — bloki ### Wariant A/B/C
    if(parsed.sections.STRATEGIA){
      const arr = parseStrategia(parsed.sections.STRATEGIA);
      if(arr.length){ merge.strategia = arr; applied.push('strategia ('+arr.length+')'); }
    }

    // RYZYKA — lista "- [poziom: X] opis"
    if(parsed.sections.RYZYKA){
      const arr = parseList(parsed.sections.RYZYKA).map(line=>{
        const m = /\[poziom:\s*(\w+)\]\s*(.*)$/i.exec(line);
        return { poziom: m?m[1].toLowerCase():'średnie', opis: m?m[2]:line };
      });
      if(arr.length){ merge.ryzyka = arr; applied.push('ryzyka ('+arr.length+')'); }
    }

    // TERMINY — akceptuje:
    //   "- 2026-06-15 | rozprawa | I instancja"
    //   "- 2026-06-15 — rozprawa, I instancja"
    //   "- 15.06.2026 — termin apelacji"
    if(parsed.sections.TERMINY){
      const arr = parseList(parsed.sections.TERMINY).map(line=>{
        const parts = smartSplit(line);
        const data = parts[0] && extractDate(parts[0]) ? extractDate(parts[0]) : extractDate(line);
        const rodzaj = parts.length>=2 ? parts[1] : 'inne';
        const opis = parts.length>=3 ? parts.slice(2).join(' — ') : (parts[1]||line);
        return { data: data, rodzaj: rodzaj, opis: opis };
      }).filter(t => t.data || t.opis);
      arr.forEach(e=>appends.push({field:'terminy', entry:e}));
      if(arr.length) applied.push('terminy ('+arr.length+', append)');
    }

    // REKOMENDACJA — pojedynczy tekst
    if(parsed.sections.REKOMENDACJA){
      merge.rekomendacja = parsed.sections.REKOMENDACJA.trim();
      applied.push('rekomendacja');
    }

    // ORZECZNICTWO — akceptuje:
    //   "- III CK 220/05 | SN | 2005-09-14 | teza..."
    //   "- III CK 220/05 (SN, 2005-09-14) — teza..."
    //   "- Wyrok SN z 14.09.2005, III CK 220/05 — teza..."
    if(parsed.sections.ORZECZNICTWO){
      const arr = parseList(parsed.sections.ORZECZNICTWO).map(line=>{
        const parts = smartSplit(line);
        const sygnMatch = /([IVX]{1,4}\s+[A-Za-z]{1,4}(?:\/[A-Z]{2})?\s+\d+\/\d{2,4})/.exec(line);
        return {
          sygnatura: sygnMatch ? sygnMatch[1] : (parts[0]||''),
          sad: parts.length>=2 ? parts[1] : '',
          data: extractDate(line),
          teza: parts.length>=4 ? parts.slice(3).join(' — ') : (parts.length>=2 ? parts[parts.length-1] : line),
        };
      });
      if(arr.length){ merge.orzecznictwo = arr; applied.push('orzecznictwo ('+arr.length+')'); }
    }

    // PISMO_* — sklejka w jeden draft i append do `pisma`
    const pismoSections = Object.entries(parsed.sections).filter(([k])=>k.startsWith('PISMO_'));
    if(pismoSections.length){
      const tresc = pismoSections.map(([k,v])=>`## ${k.replace(/^PISMO_/,'')}\n\n${v}`).join('\n\n');
      const pismo = {
        data: todayISO(),
        wersja: 'v?',  // serwer dorzuci id auto
        status: 'draft_claude',
        zrodlo: 'claude.ai_import',
        tresc_md: tresc,
        sekcje: pismoSections.map(([k])=>k),
      };
      appends.push({field:'pisma', entry:pismo});
      applied.push('pismo (sekcje: '+pismoSections.length+')');
    }

    // MEMORANDUM_TRESC — append do pisma jako memo dla klienta
    if(parsed.sections.MEMORANDUM_TRESC){
      const memo = {
        data: todayISO(),
        typ: 'memorandum_klient',
        status: 'draft_claude',
        zrodlo: 'claude.ai_import',
        tresc_md: parsed.sections.MEMORANDUM_TRESC,
      };
      appends.push({field:'pisma', entry:memo});
      applied.push('memorandum_klient');
    }

    // ════════════════════════════════════════════════════════
    // ROZSZERZONE PARSOWANIE — sekcje agentów silnika danaco-core-crs
    // ════════════════════════════════════════════════════════
    const S = parsed.sections;
    const txt = (k) => S[k] ? S[k].trim() : '';
    const lst = (k) => S[k] ? parseList(S[k]) : [];

    // ── AGENT-0 ORCHESTRATOR ──
    if(txt('SYNTEZA_STRATEGICZNA')){ merge.synteza_strategiczna = txt('SYNTEZA_STRATEGICZNA'); applied.push('synteza_strategiczna'); }
    if(txt('ARMATA_GLOWNA')){
      merge.armata_glowna = { tresc: txt('ARMATA_GLOWNA'), data: todayISO() };
      applied.push('armata_glowna');
    }
    if(txt('ARMATA_ZAPASOWA')){ merge.armata_zapasowa = { tresc: txt('ARMATA_ZAPASOWA'), data: todayISO() }; applied.push('armata_zapasowa'); }
    if(txt('RYZYKA_KONCOWE')){
      const arr = lst('RYZYKA_KONCOWE').map(l=>{
        const m = /\[poziom:\s*(\w+)\]\s*(.*)$/i.exec(l);
        return { poziom: m?m[1].toLowerCase():'średnie', opis: m?m[2]:l, _source: 'agent-0' };
      });
      if(arr.length){ arr.forEach(e=>appends.push({field:'ryzyka', entry:e})); applied.push('ryzyka_koncowe ('+arr.length+')'); }
    }
    if(txt('DECYZJA_OPERATORA')){ merge.decyzja_operatora_pending = txt('DECYZJA_OPERATORA'); applied.push('decyzja_operatora'); }
    // Auto-detekcja rekomendacji rygoru z odpowiedzi Claude (sekcja RYGOR_REKOMENDOWANY lub w SYNTEZA_STRATEGICZNA)
    const rygorTxt = txt('RYGOR_REKOMENDOWANY') || txt('REZIM_PRACY') || '';
    if(rygorTxt){
      const m = /(liberalny|rygor|sciezka_sn|ścieżka_sn|sciezka sn|ścieżka sn)/i.exec(rygorTxt);
      if(m){
        const v = m[1].toLowerCase().replace(/[ścś]/g,'s').replace(' ','_');
        if(['liberalny','rygor','sciezka_sn'].includes(v)){
          merge.rygor_rekomendowany = v;
          applied.push('rygor_rekomendowany='+v);
        }
      }
    }

    // ── AGENT-1 MAPA SPRAWY ──
    if(txt('IDENTYFIKACJA')){
      // Identyfikacja zwykle to gotowy do skopiowania nagłówek — zapisujemy jako tekst
      merge.identyfikacja_sprawy = txt('IDENTYFIKACJA');
      applied.push('identyfikacja');
    }
    if(txt('KALENDARIUM')){
      const arr = lst('KALENDARIUM').map(l=>{
        const p = l.split('|').map(s=>s.trim());
        return { data: p[0]||'', opis: p[1]||l, zrodlo: p[2]||'' };
      });
      if(arr.length){ merge.kalendarium = arr; applied.push('kalendarium ('+arr.length+')'); }
    }
    if(txt('ENTITY_TRACKING')){
      const arr = lst('ENTITY_TRACKING').map(l=>{
        const p = l.split('|').map(s=>s.trim());
        return { podmiot: p[0]||l, rola: p[1]||'', kontekst: p[2]||'' };
      });
      if(arr.length){ merge.entity_tracking = arr; applied.push('entity_tracking ('+arr.length+')'); }
    }
    if(txt('TIMELINE_AS_PROOF')){ merge.timeline_as_proof = txt('TIMELINE_AS_PROOF'); applied.push('timeline_as_proof'); }

    // ── AGENT-1 KARTA KONTROLNA TECZKI ──
    if(txt('KARTA_KOMPLETNOSC')){
      const arr = lst('KARTA_KOMPLETNOSC').map(l=>{
        const p = l.split('|').map(s=>s.trim());
        return { id: p[0]||'', dokument: p[1]||l, status: p[2]||'?' };
      });
      if(arr.length){ merge.karta_kompletnosc = arr; applied.push('karta_kompletnosc ('+arr.length+')'); }
    }
    if(txt('BRAKI_AKT')){ merge.braki_akt = lst('BRAKI_AKT'); applied.push('braki_akt'); }
    if(txt('DOWODY_ZABEZPIECZONE')){ merge.dowody_zabezpieczone = lst('DOWODY_ZABEZPIECZONE'); applied.push('dowody_zabezpieczone'); }
    if(txt('PISMA_W_DRODZE')){ merge.pisma_w_drodze = lst('PISMA_W_DRODZE'); applied.push('pisma_w_drodze'); }
    if(txt('REKOMENDACJA_AKT')){ merge.rekomendacja_akt = txt('REKOMENDACJA_AKT'); applied.push('rekomendacja_akt'); }

    // ── AGENT-2 DEKONSTRUKCJA (6 wymiarów) ──
    const DEKON_KEYS = ['SPRZECZNOSCI_INTER_DICTA','ROZNICE_WERSJI','PRZEMILCZENIA','WYTRYCHY_PROCEDURALNE','BLEDY_SADU','NIEADEKWATNOSC_DOWODOW'];
    const dekon = {};
    let dekon_count = 0;
    DEKON_KEYS.forEach(k=>{
      if(txt(k)){ dekon[k.toLowerCase()] = lst(k); dekon_count += lst(k).length; }
    });
    if(Object.keys(dekon).length){
      merge.dekonstrukcja = Object.assign({}, dekon, { _meta: { liczba_znalezisk: dekon_count, data: todayISO() }});
      applied.push('dekonstrukcja ('+dekon_count+' znalezisk)');
    }

    // ── AGENT-3 NAWIGATOR LEX ──
    if(txt('PRZEPISY_BAZOWE')){
      const arr = lst('PRZEPISY_BAZOWE').map(l=>{
        const p = l.split('|').map(s=>s.trim());
        return { artykul: p[0]||l, brzmienie: p[1]||'', funkcja: p[2]||'' };
      });
      if(arr.length){ merge.przepisy_bazowe = arr; applied.push('przepisy_bazowe ('+arr.length+')'); }
    }
    if(txt('KOMENTARZE')){
      const arr = lst('KOMENTARZE').map(l=>{
        const p = l.split('|').map(s=>s.trim());
        return { tytul: p[0]||l, autor: p[1]||'', zrodlo: p[2]||'', fragment: p[3]||'' };
      });
      if(arr.length){ merge.komentarze_lex = arr; applied.push('komentarze_lex ('+arr.length+')'); }
    }
    if(txt('LINIE_ORZECZNICZE')){
      const arr = lst('LINIE_ORZECZNICZE').map(l=>{
        const p = l.split('|').map(s=>s.trim());
        return { nazwa: p[0]||l, sygnatura_zalozycielska: p[1]||'', podtrzymujace: p[2]||'' };
      });
      if(arr.length){ merge.linie_orzecznicze = arr; applied.push('linie_orzecznicze ('+arr.length+')'); }
    }
    if(txt('LEX_TRACE')){
      // Append do tablicy lex_trace
      appends.push({field:'lex_trace', entry:{ data: nowISO(), log: txt('LEX_TRACE'), _source: 'agent-3' }});
      applied.push('lex_trace');
    }

    // ── AGENT-4 SUBSUMPCJA KLASYCZNA ──
    if(txt('SUBSUMPCJA_KOTWICE')){
      merge.subsumpcja_kotwice = txt('SUBSUMPCJA_KOTWICE');
      applied.push('subsumpcja_kotwice');
    }
    // WARIANT_A/B/C parsujemy do strategia[]
    const warianty = [];
    ['WARIANT_A','WARIANT_B','WARIANT_C'].forEach(w=>{
      if(txt(w)){
        const m = /\(p\s*=\s*(\d+)%?\)/.exec(txt(w));
        const lines = lst(w);
        warianty.push({
          wariant: 'Wariant '+w.replace('WARIANT_',''),
          prawdopodobienstwo: m?m[1]+'%':'—',
          cel: txt(w).split('\n')[0].replace(/\(p\s*=\s*\d+%?\)/,'').trim(),
          kroki: lines,
        });
      }
    });
    if(warianty.length){ merge.strategia = warianty; applied.push('strategia ('+warianty.length+' wariantów)'); }
    if(txt('KANDYDACI_ARMATY')){ merge.kandydaci_armaty = lst('KANDYDACI_ARMATY'); applied.push('kandydaci_armaty'); }

    // ── AGENT-5 SUBSUMPCJA KREATYWNA (6 wymiarów) ──
    const KREAT_KEYS = ['LEX_SPECIALIS_UKRYTA','KLAUZULE_GENERALNE','SYNTEZA_MIEDZYGALEZIOWA','WYKLADNIA_KONSTYTUCYJNA','WYKLADNIA_KONWENCYJNA','ARGUMENT_Z_ZASAD'];
    const kreat = {};
    let kreat_count = 0;
    KREAT_KEYS.forEach(k=>{
      if(txt(k)){ kreat[k.toLowerCase()] = lst(k); kreat_count += lst(k).length; }
    });
    if(Object.keys(kreat).length){
      merge.subsumpcja_kreatywna = Object.assign({}, kreat, { _meta: { liczba_propozycji: kreat_count, data: todayISO() }});
      applied.push('subsumpcja_kreatywna ('+kreat_count+' propozycji)');
    }

    // ── AGENT-6 CONTRA (6 wymiarów ataku) ──
    const CONTRA_KEYS = ['ATAK_NA_FAKTY','ATAK_NA_DOWODY','ATAK_NA_NORME','ATAK_NA_NORMĘ','ATAK_NA_WYKLADNIE','ATAK_PROCEDURALNY','PLAN_OBRONY'];
    const contra = {};
    let contra_count = 0;
    CONTRA_KEYS.forEach(k=>{
      if(txt(k)){
        const key = k.toLowerCase().replace('atak_na_normę','atak_na_norme');
        contra[key] = lst(k);
        contra_count += lst(k).length;
      }
    });
    if(Object.keys(contra).length){
      merge.kontrargumenty = Object.assign({}, contra, { _meta: { liczba: contra_count, data: todayISO() }});
      applied.push('kontrargumenty ('+contra_count+')');
    }

    // ── AGENT-7 BRIEF PISMA (11 elementów) — czeka na akceptację operatora ──
    const BRIEF_KEYS = ['BRIEF_TYTUL','BRIEF_PETITUM','BRIEF_ZARZUTY','BRIEF_PODSTAWY','BRIEF_STAN_FAKTYCZNY','BRIEF_ARGUMENTACJA','BRIEF_DOWODY','BRIEF_WNIOSKI','BRIEF_ZALACZNIKI','BRIEF_KOSZTY','BRIEF_RYZYKO'];
    const brief = {};
    BRIEF_KEYS.forEach(k=>{
      if(txt(k)) brief[k.toLowerCase().replace('brief_','')] = txt(k);
    });
    if(Object.keys(brief).length){
      merge.brief_pisma = Object.assign({}, brief, {
        _status: 'awaiting_acceptance',
        _created_at: nowISO(),
        _data: todayISO(),
      });
      applied.push('brief_pisma (11 elementów - DO AKCEPTACJI)');
    }

    // ── AGENT-9 AUDYT GATE 0-6 ──
    const GATES = ['GATE_0','GATE_1','GATE_2','GATE_3','GATE_4','GATE_5','GATE_6'];
    const audyt = {};
    let pass_count = 0;
    GATES.forEach(g=>{
      if(txt(g)){
        const t = txt(g);
        const isPass = /\bPASS\b/i.test(t.slice(0, 100));  // PASS w pierwszych 100 znakach
        audyt[g.toLowerCase()] = { tresc: t, pass: isPass };
        if(isPass) pass_count++;
      }
    });
    if(Object.keys(audyt).length){
      audyt._meta = { pass_count: pass_count, total: GATES.length, data: todayISO() };
      if(txt('KONKLUZJA_AUDYTU')) audyt.konkluzja = txt('KONKLUZJA_AUDYTU');
      merge.audyt_gate = audyt;
      applied.push('audyt_gate ('+pass_count+'/'+GATES.length+' PASS)');
    }

    // ── DanacoStrategia ──
    const STRAT_KEYS = ['MAPA_DECYZYJNA','TIMELINE_KLIENTA','LISTA_PISM','KOSZTORYS','KAMIENIE_MILOWE'];
    const planStrat = {};
    STRAT_KEYS.forEach(k=>{
      if(txt(k)) planStrat[k.toLowerCase()] = (k==='LISTA_PISM'||k==='KAMIENIE_MILOWE') ? lst(k) : txt(k);
    });
    if(Object.keys(planStrat).length){
      merge.plan_dlugoterminowy = Object.assign({}, planStrat, { _data: todayISO() });
      applied.push('plan_dlugoterminowy');
    }

    // ── DanacoMowa ──
    const MOWA_KEYS = ['PLAN_PRZESLUCHANIA_WLASNY','PLAN_PRZESLUCHANIA_OBCY','ANTI_CROSS','MOWA_KONCOWA'];
    const mowa = {};
    MOWA_KEYS.forEach(k=>{ if(txt(k)) mowa[k.toLowerCase()] = txt(k); });
    if(Object.keys(mowa).length){
      merge.mowa_przesluchania = Object.assign({}, mowa, { _data: todayISO() });
      applied.push('mowa_przesluchania');
    }

    // ── DanacoEgzekucja ──
    const EGZ_KEYS = ['WNIOSEK_KLAUZULA','WNIOSEK_EGZEKUCYJNY','SPOSOBY_EGZEKUCJI','SKARGA_767','KOSZTY_KOMORNICZE'];
    const egz = {};
    EGZ_KEYS.forEach(k=>{ if(txt(k)) egz[k.toLowerCase()] = txt(k); });
    if(Object.keys(egz).length){
      merge.egzekucja = Object.assign({}, egz, { _data: todayISO() });
      applied.push('egzekucja');
    }

    // ── DanacoKoszty ──
    const KOSZT_KEYS = ['OPLATA_SADOWA','TAKSA_ADWOKACKA','KOSZTY_BIEGLYCH','OPLATY_KANCELARYJNE','RAZEM_KOSZTY'];
    const kalk = {};
    KOSZT_KEYS.forEach(k=>{ if(txt(k)) kalk[k.toLowerCase()] = txt(k); });
    if(Object.keys(kalk).length){
      merge.kalkulator_kosztow = Object.assign({}, kalk, { _data: todayISO() });
      applied.push('kalkulator_kosztow');
    }

    // ── DanacoZarzuty (apelacja/skarga) ──
    if(txt('ZARZUTY_MATERIALNE') || txt('ZARZUTY_PROCESOWE')){
      const zarz_mat = lst('ZARZUTY_MATERIALNE').map((l,i)=>({nr: 'M'+(i+1), typ:'materialny', tresc: l}));
      const zarz_proc = lst('ZARZUTY_PROCESOWE').map((l,i)=>({nr: 'P'+(i+1), typ:'procesowy', tresc: l}));
      if(zarz_mat.length || zarz_proc.length){
        merge.zarzuty_zaskarzenia = { materialne: zarz_mat, procesowe: zarz_proc, _data: todayISO() };
        applied.push('zarzuty_zaskarzenia ('+(zarz_mat.length+zarz_proc.length)+')');
      }
    }
    if(txt('HIERARCHIA_ZARZUTOW')){ merge.hierarchia_zarzutow = txt('HIERARCHIA_ZARZUTOW'); applied.push('hierarchia_zarzutow'); }
    if(txt('GRANICE_ZASKARZENIA')){ merge.granice_zaskarzenia = txt('GRANICE_ZASKARZENIA'); applied.push('granice_zaskarzenia'); }

    // ── Aktualizacja agent_status ──
    // Wykryj który agent się uruchomił na podstawie sekcji
    const AGENT_DETECTION = {
      'agent_0_orchestrator': ['SYNTEZA_STRATEGICZNA','ARMATA_GLOWNA'],
      'agent_1_mapa': ['STAN_FAKTYCZNY','KALENDARIUM','ENTITY_TRACKING'],
      'agent_1_karta': ['KARTA_KOMPLETNOSC','BRAKI_AKT'],
      'agent_2_dekonstrukcja': DEKON_KEYS,
      'agent_3_lex': ['PRZEPISY_BAZOWE','LEX_TRACE','LINIE_ORZECZNICZE'],
      'agent_4_subsumpcja_klasyczna': ['SUBSUMPCJA_KOTWICE','WARIANT_A'],
      'agent_5_subsumpcja_kreatywna': KREAT_KEYS,
      'agent_6_contra': CONTRA_KEYS,
      'agent_7_brief': BRIEF_KEYS,
      'agent_8_redaktor': ['PISMO_KOMPARYCJA','PISMO_PETITUM','PISMO_ZARZUTY','PISMO_UZASADNIENIE'],
      'agent_9_audyt': GATES,
      'danaco_strategia': STRAT_KEYS,
      'danaco_mowa': MOWA_KEYS,
      'danaco_egzekucja': EGZ_KEYS,
      'danaco_koszty': KOSZT_KEYS,
      'danaco_zarzuty': ['ZARZUTY_MATERIALNE','ZARZUTY_PROCESOWE','HIERARCHIA_ZARZUTOW'],
    };
    const detectedAgents = [];
    Object.entries(AGENT_DETECTION).forEach(([agent, keys])=>{
      if(keys.some(k => S[k])){
        detectedAgents.push(agent);
      }
    });
    if(detectedAgents.length){
      // Merge agent_status (nie nadpisuj — dodawaj/aktualizuj per agent)
      const agentStatusUpdate = {};
      detectedAgents.forEach(a => {
        // Status z REALNEJ kompletności, nie z samej obecności nagłówka: 'completed'
        // dopiero gdy wykryto WSZYSTKIE oczekiwane sekcje agenta; inaczej 'in_progress'
        // z licznikiem. Eliminuje fałszywe „✓ gotowe" przy zalążku (audyt pulpit).
        const _ks = AGENT_DETECTION[a] || [];
        const _have = _ks.filter(k=>S[k]).length;
        const _kompletny = _ks.length > 0 && _have === _ks.length;
        agentStatusUpdate[a] = {
          status: _kompletny ? 'completed' : 'in_progress',
          kompletny: _kompletny,
          kompletnosc: _have + '/' + _ks.length,
          last_run: nowISO(),
          sections: _ks.filter(k=>S[k])
        };
      });
      merge.agent_status = agentStatusUpdate;
      applied.push('agent_status (' + detectedAgents.join(', ') + ')');
    }

    // FALLBACK SAVE-AS-NOTE — gdy parser NIC znaczącego nie wyciągnął,
    // ale w schowku był jakiś tekst od Claude — zapisz całość jako notatkę,
    // żeby nic nie zginęło. Lepsze "zachowane jako notatka" niż "kliknąłem
    // i nic się nie stało".
    const merytoryczne = applied.filter(a => a !== 'sesje_claude').length;
    if(merytoryczne === 0 && parsed._rawText){
      const txt = parsed._rawText.trim();
      if(txt.length > 50){
        appends.push({field:'notatki_sprawy', entry:{
          data: nowISO(),
          tytul: 'Niedoparsowana odpowiedź z Claude.ai',
          tresc: txt,
          _zrodlo: 'claude.ai_fallback',
          _sekcje_wykryte: Object.keys(parsed.sections),
        }});
        applied.push('notatki_sprawy (fallback — cała odpowiedź zachowana)');
      }
    }

    // Sesja Claude — append zawsze (audit trail)
    appends.push({field:'sesje_claude', entry:{
      data: nowISO(),
      status: 'zaimportowano',
      sekcje_zaimportowane: applied,
      agenci_wykryci: detectedAgents,
      surowy_tekst_hash: hashStr(JSON.stringify(parsed)),
    }});

    // Wyślij merge + appends
    if(Object.keys(merge).length){
      const r = await apiMerge(caseId, merge);
      if(!r) return null;
    }
    for(const a of appends){
      await apiAppend(caseId, a.field, a.entry);
    }

    // ── FAZA 17: auto-zapis artefaktu Claude do _claude/<agent>/v_N_TS.{md,json,docx} ──
    // Wykrywamy agent na podstawie detectedAgents (już zbierane wyżej w funkcji).
    // Jeśli wykryliśmy konkretny preset → zapisujemy artefakt z surowym MD (jeśli przekazane).
    if(rawMd && rawMd.trim() && typeof window.__crsZapiszArtefaktPoImporcie === 'function'){
      try {
        // Mapuj wykryte agenty (np. ['agent-1', 'agent-4']) na klucze presetów (np. 'agent-1-mapa', 'agent-4-subsumpcja-klasyczna')
        const agentToPreset = {
          'agent-0':'agent-0-orchestrator', 'agent-1':'agent-1-mapa',
          'agent-2':'agent-2-dekonstrukcja', 'agent-3':'agent-3-lex',
          'agent-4':'agent-4-subsumpcja-klasyczna', 'agent-5':'agent-5-subsumpcja-kreatywna',
          'agent-6':'agent-6-contra', 'agent-7':'agent-7-brief',
          'agent-8':'agent-8-redaktor', 'agent-9':'agent-9-audyt',
        };
        // Spróbuj wziąć z window.__ACTIVE_PRESET_KEY (ustawione przez openProtokolExport) — najdokładniejsze
        let presetKey = window.__ACTIVE_LAST_EXPORT_PRESET || null;
        if(!presetKey && Array.isArray(detectedAgents) && detectedAgents.length){
          presetKey = agentToPreset[detectedAgents[0]] || null;
        }
        if(presetKey){
          // Wywołanie asynchroniczne — nie czekamy (nie blokuje importu)
          window.__crsZapiszArtefaktPoImporcie(presetKey, rawMd).catch(e => console.warn('[crs artefakt save]', e));
        }
      } catch(e){ console.warn('[crs artefakt hook]', e); }
    }

    return { applied };
  }
  // Ekspozycja dla hub-protokol.js (upload artefaktu DOCX → import sekcji do vault)
  try { window.__crsApplyParsedToCase = applyParsedToCase; } catch(_){ window.__danacoUsterka && window.__danacoUsterka(_, 'hub-crm.js:1673'); }

  function parseList(text){
    return (text||'').split('\n')
      .map(s=>s.replace(/^[\s]*[-*]\s+/, '').trim())
      .filter(s=>s && !/^#/.test(s));
  }
  function extractBold(s){ const m=/\*\*([^*]+)\*\*/.exec(s||''); return m?m[1]:''; }
  function stripBold(s){ return (s||'').replace(/\*\*([^*]+)\*\*\s*[—\-:]?\s*/, '').trim(); }

  function parseStrategia(text){
    const arr = [];
    const lines = text.split('\n');
    let cur = null;
    for(const ln of lines){
      const m = /^###\s+Wariant\s+([A-Z])(?:\s*\(p\s*=\s*(\d+)%?\))?/i.exec(ln.trim());
      if(m){
        if(cur) arr.push(cur);
        cur = { wariant: 'Wariant '+m[1].toUpperCase(), prawdopodobienstwo: m[2]?m[2]+'%':'—', cel:'', kroki:[], ryzyka:[] };
      } else if(cur){
        const ll = ln.trim();
        if(/^cel:/i.test(ll)) cur.cel = ll.replace(/^cel:\s*/i,'');
        else if(/^kroki:/i.test(ll)) { /* nagłówek */ }
        else if(/^ryzyka:/i.test(ll)) { /* nagłówek */ }
        else if(/^[-*]\s+/.test(ll)) {
          const content = ll.replace(/^[-*]\s+/,'');
          // Heurystyka: jeśli powyżej był nagłówek "ryzyka:", trafia do ryzyk
          cur.kroki.push(content);
        } else if(ll && !cur.cel) {
          cur.cel = ll;
        }
      }
    }
    if(cur) arr.push(cur);
    return arr;
  }

  // ═════════════════════════════════════════════════════════════
  //  STYLE CSS (wstrzyknięte raz)
  // ═════════════════════════════════════════════════════════════
  function injectStyles(){
    if(document.getElementById('crm-styles')) return;
    const s = document.createElement('style');
    s.id = 'crm-styles';
    s.textContent = `
      .crm-card{background:var(--card);border:1px solid var(--border);border-radius:var(--dn-r-md);padding:20px 24px;margin:16px 0;box-shadow:var(--sh-1)}
      .crm-card-h{display:flex;align-items:center;justify-content:space-between;margin-bottom:14px;padding-bottom:10px;border-bottom:1px solid var(--border-subtle)}
      .crm-card-h h3{font:500 var(--dn-fs-lg)/1.3 'Cormorant Garamond',Georgia,serif;color:var(--text);margin:0}
      .crm-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(240px,1fr));gap:14px 24px}
      .crm-grid > div{display:flex;flex-direction:column;gap:3px;min-width:0}
      .crm-grid dt{font:500 var(--dn-fs-xs)/1.4 system-ui;color:var(--text-3);text-transform:uppercase;letter-spacing:0.04em;margin:0}
      .crm-grid dd{font:400 var(--dn-fs-base)/1.5 system-ui;color:var(--text);margin:0;word-break:break-word}
      .crm-grid dd.bold{font-weight:600}
      .crm-grid dd.mono{font-family:'JetBrains Mono',monospace;font-size:var(--dn-fs-sm)}
      .crm-note{margin-top:14px;padding:10px 14px;background:var(--gold-ghost);border-left:3px solid var(--gold);border-radius:0 var(--dn-r-xs) var(--dn-r-xs) 0;font:400 var(--dn-fs-base)/1.6 system-ui;color:var(--text)}
      .crm-empty{padding:24px;text-align:center;color:var(--text-4);font:400 var(--dn-fs-base)/1.5 system-ui}
      .crm-table{width:100%;border-collapse:collapse;margin-top:8px;font-size:var(--dn-fs-base)}
      .crm-table th{text-align:left;padding:8px 10px;border-bottom:1px solid var(--border);color:var(--text-3);font:500 var(--dn-fs-xs)/1.4 system-ui;text-transform:uppercase;letter-spacing:0.04em}
      .crm-table td{padding:8px 10px;border-bottom:1px solid var(--border-subtle);color:var(--text);vertical-align:top}
      .crm-table td.mono{font-family:'JetBrains Mono',monospace;font-size:var(--dn-fs-sm);color:var(--text-2)}
      .crm-fin-summary{display:grid;grid-template-columns:repeat(auto-fit,minmax(150px,1fr));gap:10px;margin-bottom:14px}
      .fin-kpi{padding:10px 14px;background:var(--gold-ghost);border-radius:var(--dn-r-xs)}
      .fin-lab{font:500 var(--dn-fs-xs)/1.4 system-ui;color:var(--gold-dark);text-transform:uppercase;letter-spacing:0.04em;margin-bottom:4px}
      .fin-val{font:600 var(--dn-fs-lg)/1.2 'JetBrains Mono',monospace;color:var(--text)}
      .crm-modal-card{background:var(--card);border:1px solid var(--border);border-radius:var(--dn-r-md);width:100%;max-width:640px;max-height:90vh;display:flex;flex-direction:column;box-shadow:var(--sh-3)}
      .crm-modal-h{display:flex;align-items:center;justify-content:space-between;padding:18px 24px;border-bottom:1px solid var(--border)}
      .crm-modal-h h3{font:500 var(--dn-fs-lg)/1.3 'Cormorant Garamond',Georgia,serif;color:var(--text);margin:0}
      .crm-modal-x{font-size:var(--dn-fs-xl);background:none;border:none;cursor:pointer;color:var(--text-3);padding:4px 10px;border-radius:var(--dn-r-xs)}
      .crm-modal-x:hover{background:var(--hover);color:var(--text)}
      .crm-modal-body{padding:18px 24px;overflow-y:auto;flex:1}
      .crm-modal-foot{padding:14px 24px;border-top:1px solid var(--border);display:flex;justify-content:flex-end;gap:10px;background:var(--surface)}
      .crm-field{display:block;margin-bottom:14px}
      .crm-field > span{display:block;font:500 var(--dn-fs-sm)/1.4 system-ui;color:var(--text-2);margin-bottom:4px}
      .crm-field input, .crm-field select, .crm-field textarea{width:100%;padding:8px 12px;border:1px solid var(--border);border-radius:var(--dn-r-xs);font:400 var(--dn-fs-base)/1.5 system-ui;color:var(--text);background:var(--card);font-family:inherit}
      .crm-field input:focus, .crm-field select:focus, .crm-field textarea:focus{outline:none;border-color:var(--gold);box-shadow:0 0 0 3px var(--gold-ghost)}
      .crm-field textarea{font-family:inherit;resize:vertical}
      .imp-sec{margin:10px 0;border:1px solid var(--border);border-radius:var(--dn-r-xs);overflow:hidden}
      .imp-sec-h{padding:8px 14px;background:var(--gold-ghost);font:600 var(--dn-fs-sm)/1.4 'JetBrains Mono',monospace;color:var(--gold-dark);border-bottom:1px solid var(--border)}
      .imp-sec-body{padding:10px 14px;margin:0;font:400 var(--dn-fs-sm)/1.5 'JetBrains Mono',monospace;color:var(--text);white-space:pre-wrap;max-height:160px;overflow-y:auto;background:var(--surface)}
    `;
    document.head.appendChild(s);
  }

  // ═════════════════════════════════════════════════════════════
  //  Wstrzyknięcie przycisków Eksport / Import w widok sprawy
  // ═════════════════════════════════════════════════════════════
  // ═════════════════════════════════════════════════════════════
  //  ensureClaudeBridge — ZDEPRECJONOWANE (konsolidacja 5 szablonów #32-#35)
  //  Wcześniej wstrzykiwał pasek pod nagłówkiem sprawy z 7 przyciskami:
  //    Wywołaj silnik · Wklej odpowiedź · Karta sprawy
  //    + kontekstowo: DanacoKoszty, Agent-0, DanacoZarzuty/Mowa/Egzekucja
  //  Po konsolidacji nagłówek sprawy MA WYŁĄCZNIE 5 przycisków szablonów Claude
  //  (Mapa / Karta / Analiza / Dossier / Pismo). Pasek mostu — usunięty.
  //  Funkcja zostaje (no-op) dla wszystkich pozostałych miejsc które ją wywołują.
  let ensureClaudeBridge = function(){
    // No-op. Zachowane dla kompatybilności wstecznej — czyści ewentualny
    // pozostały claude-bridge wstawiony przez starszy bundle z cache.
    try {
      const hdr = document.getElementById('cv-hdr');
      if(hdr){
        const old = hdr.querySelector('.claude-bridge');
        if(old) old.remove();
      }
    } catch(e){ window.__danacoUsterka && window.__danacoUsterka(e, 'hub-crm.js:1776'); }
  }

  // ═════════════════════════════════════════════════════════════
  //  Hook do nawigacji — re-render Karty sprawy przy wejściu
  // ═════════════════════════════════════════════════════════════
  function hookRouter(){
    if(typeof window.goTab !== 'function'){ setTimeout(hookRouter, 200); return; }
    const _g = window.goTab;
    window.goTab = function(t){
      const r = _g.apply(this, arguments);
      try {
        if(t==='karta' || t==='pulpit-sprawy') renderKartaSprawy();
        ensureClaudeBridge();
      } catch(e){ console.warn('[CRM] router hook', e); }
      return r;
    };
    // Hook na switchCaseTab — przełączanie zakładek w widoku sprawy
    // używa innej funkcji niż goTab, więc trzeba osobno
    function hookSwitchTab(){
      if(typeof window.switchCaseTab !== 'function'){ setTimeout(hookSwitchTab, 200); return; }
      if(window.switchCaseTab.__crmHooked) return;
      const _s = window.switchCaseTab;
      window.switchCaseTab = function(tabId){
        const r = _s.apply(this, arguments);
        try {
          if(tabId==='karta' || tabId==='pulpit-sprawy') renderKartaSprawy();
          ensureClaudeBridge();
        } catch(e){ console.warn('[CRM] switchCaseTab hook', e); }
        return r;
      };
      window.switchCaseTab.__crmHooked = true;
    }
    hookSwitchTab();
  }

  // ═════════════════════════════════════════════════════════════
  //  Boot
  // ═════════════════════════════════════════════════════════════
  function boot(){
    injectStyles();
    hookRouter();
    // Render gdy dane gotowe + co interwał (na wypadek setActiveCase)
    let n=0;
    const t = setInterval(()=>{
      n++;
      if(n>40){ clearInterval(t); return; }
      if(typeof CURRENT_CASE!=='undefined' && window.__VAULT_BY_FOLDER){
        ensureClaudeBridge();
        if(document.getElementById('karta') && document.getElementById('karta').children.length<2){
          renderKartaSprawy();
        }
      }
    }, 500);
    // Hook setActiveCase, żeby przeładować Kartę sprawy
    const ttl = setInterval(()=>{
      if(typeof window.setActiveCase==='function' && !window.setActiveCase.__crmHooked){
        const _orig = window.setActiveCase;
        window.setActiveCase = function(id){
          const r = _orig.apply(this, arguments);
          try { setTimeout(()=>{ ensureClaudeBridge(); renderKartaSprawy(); }, 80); } catch(e){ window.__danacoUsterka && window.__danacoUsterka(e, 'hub-crm.js:1836'); }
          return r;
        };
        window.setActiveCase.__crmHooked = true;
        clearInterval(ttl);
      }
    }, 300);
    console.debug('[DANACO CRM] gotowy · most do Claude.ai aktywny');
  }
  if(document.readyState==='loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();

  // ═════════════════════════════════════════════════════════════
  //  PISMA — lista wersji + przycisk DOCX
  // ═════════════════════════════════════════════════════════════
  window.crmRenderPisma = function(){
    const target = document.getElementById('pisma-sprawy-list');
    if(!target) return;
    const c = getCurrentCase(); const vc = getCurrentVaultCase();
    if(!c || !vc){ target.innerHTML='<div class="crm-empty">Wybierz sprawę.</div>'; return; }
    const pisma = vc.pisma || [];
    const brief = vc.brief_pisma || {};
    const audyt = Array.isArray(vc.audyt_log) ? vc.audyt_log : [];
    const briefAwaits = brief._status === 'awaiting_acceptance';
    const briefAccepted = brief._status === 'accepted';

    // ── Pasek workflow Agent-7 → 8 → 9 ──
    const workflowBar =
      '<div class="row" style="gap:8px;margin-bottom:14px;flex-wrap:wrap;padding:12px;background:var(--surface,#1a1a1a);border:1px solid var(--border-subtle);border-radius:var(--dn-r-sm)">'+
        '<div style="flex:1;min-width:240px"><div style="font:700 var(--dn-fs-xs) system-ui;letter-spacing:1px;color:var(--text-4);text-transform:uppercase">Workflow pism · danaco-core-crs 7.0</div>'+
          '<div style="font:400 var(--dn-fs-sm)/1.5 system-ui;color:var(--text-3);margin-top:2px">Danaco Studio · Konspektor (Redactor brevis) → AKCEPTACJA OPERATORA → Danaco Studio · Redaktor (Redactor plenus) → Danaco Gate · Audyt 0-9 (Custos qualitatis)</div></div>'+
        '<button class="btn gold sm" onclick="openProtokolExport(\'agent-7-brief\')" style="display:inline-flex;align-items:center;gap:5px"><svg viewBox="0 0 24 24" width="12" height="12" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M12 20h9"/><path d="M16.5 3.5a2.121 2.121 0 0 1 3 3L7 19l-4 1 1-4L16.5 3.5z"/></svg>Danaco Studio · Brief pisma</button>'+
        '<button class="btn ghost sm" '+(briefAccepted?'':'disabled style="opacity:0.4;cursor:not-allowed"')+' onclick="openProtokolExport(\'agent-8-redaktor\')" title="'+(briefAccepted?'Generuj właściwy tekst pisma':'Najpierw zaakceptuj brief Danaco Studio (Redactor brevis)')+'" style="display:inline-flex;align-items:center;gap:5px"><svg viewBox="0 0 24 24" width="12" height="12" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"/><path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"/></svg>Danaco Styl · Redaktor</button>'+
        '<button class="btn ghost sm" '+(pisma.length?'':'disabled style="opacity:0.4;cursor:not-allowed"')+' onclick="openProtokolExport(\'agent-9-audyt\')" title="'+(pisma.length?'Audit Gate 0-6 dla najnowszego pisma':'Najpierw wygeneruj pismo (Danaco Styl · Redactor plenus)')+'" style="display:inline-flex;align-items:center;gap:5px"><svg viewBox="0 0 24 24" width="12" height="12" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M12 2L2 7l10 5 10-5-10-5z"/><path d="M2 17l10 5 10-5"/><path d="M2 12l10 5 10-5"/></svg>Danaco Gate · Audyt</button>'+
        '<button class="btn ghost sm" onclick="crmDownloadDossier()" style="display:inline-flex;align-items:center;gap:5px"><svg viewBox="0 0 24 24" width="12" height="12" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/></svg>Dossier sprawy (DOCX)</button>'+
      '</div>';

    // ── Sekcja Brief Agent-7 + Akceptacja Operatora ──
    let briefSection = '';
    const briefHasContent = brief && Object.keys(brief).filter(k=>!k.startsWith('_')).some(k=>{
      const v = brief[k]; return v && (Array.isArray(v)?v.length:(''+v).trim());
    });
    if(briefHasContent || briefAwaits || briefAccepted){
      // 11 elementów briefu — akceptujemy dwie konwencje nazw (legacy parser krótkie, schemat długie)
      const BRIEF_FIELDS = [
        [['tytul','typ_pisma'],                       'Tytuł / typ pisma'],
        [['oznaczenie_stron','strony'],               'Oznaczenie stron'],
        [['petitum'],                                  'Petitum'],
        [['zarzuty','osnowa_zarzutow'],               'Osnowa zarzutów'],
        [['podstawy','sygn_armaty'],                  'Podstawy prawne / armata'],
        [['stan_faktyczny'],                           'Stan faktyczny'],
        [['argumentacja','most_argumentacyjny'],      'Most argumentacyjny (TEZA→NORMA→AUTORYTET→SKUTEK)'],
        [['dowody','dowody_do_powolania'],            'Dowody do powołania'],
        [['wnioski','wnioski_dowodowe'],              'Wnioski dowodowe'],
        [['koszty','koszty_oplata'],                  'Koszty / opłata'],
        [['zalaczniki'],                               'Załączniki'],
        [['ryzyko','rygor_pisma'],                    'Ryzyko / rygor pisma'],
      ];
      const stColor = briefAwaits ? 'var(--red,#a04040)'
                     : briefAccepted ? 'var(--green,#4a7a60)'
                     : 'var(--text-3)';
      const stLabel = briefAwaits ? 'OCZEKUJE AKCEPTACJI OPERATORA'
                     : briefAccepted ? 'ZAAKCEPTOWANO · '+(brief.data_akceptacji||'?')
                     : 'wersja robocza';
      const renderField = (keys, lab) => {
        // Wybierz pierwsze niepuste pole z listy aliasów
        let v = null;
        for(const k of keys){ if(brief[k]!=null && brief[k]!=='' && !(Array.isArray(brief[k])&&!brief[k].length)){ v = brief[k]; break; } }
        if(v==null) return '';
        const body = Array.isArray(v)
          ? '<ul style="margin:4px 0;padding-left:20px;font:400 var(--dn-fs-sm)/1.6 system-ui">'+v.map(x=>'<li>'+esc(typeof x==='string'?x:(x.opis||JSON.stringify(x)))+'</li>').join('')+'</ul>'
          : '<div style="font:400 var(--dn-fs-base)/1.6 system-ui;white-space:pre-wrap">'+esc(v)+'</div>';
        return '<div style="padding:10px 0;border-bottom:1px solid var(--border-subtle)"><div style="font:700 var(--dn-fs-xs) system-ui;letter-spacing:1px;text-transform:uppercase;color:var(--text-4);margin-bottom:4px">'+esc(lab)+'</div>'+body+'</div>';
      };
      briefSection =
        '<div class="crm-card" style="margin-bottom:14px;border-left:3px solid '+(briefAwaits?'var(--red,#a04040)':briefAccepted?'var(--green,#4a7a60)':'var(--gold,#aa8748)')+'">'+
          '<div class="crm-card-h">'+
            '<h3>Brief pisma <span style="font-size:var(--dn-fs-xs);color:var(--gold-dark);font-weight:500;margin-left:8px">Danaco Studio · Redactor brevis</span> <span style="font-size:var(--dn-fs-xs);color:var(--text-4);font-weight:500;margin-left:8px">11 elementów</span></h3>'+
            '<span style="color:'+stColor+';font-size:var(--dn-fs-xs);font-weight:700;text-transform:uppercase">● '+stLabel+'</span>'+
          '</div>'+
          BRIEF_FIELDS.map(f=>renderField(f[0],f[1])).join('')+
          (briefAwaits ?
            '<div style="margin-top:14px;padding:14px;background:rgba(160,64,64,0.08);border-radius:var(--dn-r-xs);border:1px dashed var(--red,#a04040)">'+
              '<div style="font:700 var(--dn-fs-sm) system-ui;color:var(--red,#a04040);text-transform:uppercase;letter-spacing:1px;margin-bottom:8px">⚠ Punkt kontrolny operatora</div>'+
              '<div style="font:400 var(--dn-fs-base)/1.5 system-ui;margin-bottom:10px">Brief wygenerowany przez Danaco Studio (Redactor brevis). Przed uruchomieniem Danaco Styl (Redactor plenus) MUSISZ zaakceptować ten brief lub odesłać do poprawki. Bez akceptacji Danaco Styl nie startuje.</div>'+
              '<div class="row" style="gap:8px">'+
                '<button class="btn gold" onclick="crmAcceptBrief()">✓ Zaakceptuj brief i odblokuj Danaco Styl</button>'+
                '<button class="btn ghost" onclick="crmRejectBrief()">↺ Odeślij do poprawki (Danaco Studio v2)</button>'+
              '</div>'+
            '</div>'
          : briefAccepted ? (brief.uwagi_operatora?'<div class="crm-note" style="margin-top:10px"><strong>Uwagi operatora:</strong> '+esc(brief.uwagi_operatora)+'</div>':'') : '')+
        '</div>';
    }

    // ── Lista pism z audytem Gate 0-6 per pismo ──
    let pismaSection = '';
    if(pisma.length){
      pismaSection = pisma.slice().reverse().map(p=>{
        const stCol = p.status==='zlozone'?'var(--green)':p.status==='draft_claude'?'var(--amber)':'var(--text-3)';
        const tytul = esc(p.tytul || (p.typ==='dossier'?'Dossier sprawy':'Pismo procesowe'));
        const meta = [p.data, p.zrodlo, p.wersja].filter(Boolean).map(esc).join(' · ');
        // Audyt dla tego pisma
        const aud = audyt.find(a => a.pismo_id===p.id) || null;
        let audytBox = '';
        if(aud){
          const gates = ['gate_0','gate_1','gate_2','gate_3','gate_4','gate_5','gate_6'];
          const gateLabels = {
            gate_0:'G-0 Komparycja & adres',
            gate_1:'G-1 Petitum spójne z osnową',
            gate_2:'G-2 Subsumpcja 5-el / kotwica',
            gate_3:'G-3 LEX_TRACE spełnia progi',
            gate_4:'G-4 Most argumentacyjny',
            gate_5:'G-5 Wnioski dowodowe',
            gate_6:'G-6 Koszty i opłata',
          };
          const passCount = gates.filter(g => /pass|ok|zalicz/i.test((aud[g]||'')+'')).length;
          const konkluzja = aud.konkluzja || aud.PASS || aud.status || '';
          const overallPass = /^PASS|^ZALICZ/i.test(konkluzja+'') || passCount===7;
          audytBox =
            '<div style="margin-top:10px;padding:10px;background:var(--surface);border-radius:var(--dn-r-xs);border:1px solid var(--border-subtle)">'+
              '<div class="row between" style="margin-bottom:6px"><div style="font:700 var(--dn-fs-xs) system-ui;letter-spacing:1px;text-transform:uppercase;color:'+(overallPass?'var(--green)':'var(--red)')+'">Audyt Danaco Gate · Custos qualitatis · '+(overallPass?'PASS':'FAIL')+' · '+passCount+'/7 bramek</div><div style="font:400 var(--dn-fs-xs) system-ui;color:var(--text-3)">'+esc(aud.data||'')+'</div></div>'+
              '<div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(180px,1fr));gap:6px">'+
                gates.map(g=>{
                  const val = (aud[g]||'').toString();
                  const ok = /pass|ok|zalicz/i.test(val);
                  const fail = /fail|nie zalicz|odrzu/i.test(val);
                  const col = ok?'var(--green,#4a7a60)':fail?'var(--red,#a04040)':'var(--text-4)';
                  const ic = ok?'✓':fail?'✗':'·';
                  return '<div style="font:400 var(--dn-fs-xs)/1.4 system-ui;display:flex;gap:6px;align-items:flex-start"><span style="color:'+col+';font-weight:700">'+ic+'</span><span style="flex:1"><strong>'+esc(gateLabels[g])+':</strong> <span style="color:var(--text-3)">'+esc(val||'—')+'</span></span></div>';
                }).join('')+
              '</div>'+
              (konkluzja?'<div style="margin-top:8px;padding:8px;background:var(--bg-1,#0e0e0e);border-radius:var(--dn-r-xs);font:400 var(--dn-fs-sm)/1.5 system-ui;font-style:italic">'+esc(konkluzja)+'</div>':'')+
            '</div>';
        }
        return `<div class="crm-card" style="margin:10px 0">
          <div class="crm-card-h">
            <div>
              <h3 style="font-size:var(--dn-fs-md)">${tytul}</h3>
              <div style="font:400 var(--dn-fs-sm) system-ui;color:var(--text-3);margin-top:4px">${meta}</div>
            </div>
            <div class="row" style="gap:6px;align-items:center">
              <span style="color:${stCol};font-size:var(--dn-fs-xs);font-weight:600;text-transform:uppercase">● ${esc(p.status||'draft')}</span>
              <a class="btn gold sm" href="/api/case/${encodeURIComponent(c.id)}/pismo/${encodeURIComponent(p.id)}/docx" target="_blank" rel="noopener" style="display:inline-flex;align-items:center;gap:4px"><svg viewBox="0 0 24 24" width="11" height="11" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/></svg>DOCX</a>
              <a class="btn ghost sm" href="/api/case/${encodeURIComponent(c.id)}/pismo/${encodeURIComponent(p.id)}/docx_raw" target="_blank" rel="noopener">DOCX raw</a>
              <button class="nc-del" onclick="crmDelPismo('${jsA(p.id)}')">×</button>
            </div>
          </div>
          ${audytBox}
          ${p.tresc_md ? '<details style="margin-top:8px"><summary style="cursor:pointer;color:var(--text-3);font:500 var(--dn-fs-sm) system-ui">Podgląd treści (markdown)</summary><pre style="font:400 var(--dn-fs-sm) JetBrains Mono,monospace;padding:12px;background:var(--surface);border-radius:var(--dn-r-xs);max-height:280px;overflow:auto;white-space:pre-wrap">'+esc(p.tresc_md)+'</pre></details>' : ''}
        </div>`;
      }).join('');
    } else {
      pismaSection = '<div class="crm-empty">Brak pism dla tej sprawy. Wygeneruj brief Danaco Studio (Redactor brevis) → zaakceptuj → uruchom Danaco Styl (Redactor plenus). Pismo trafi tu automatycznie.</div>';
    }

    target.innerHTML = workflowBar + briefSection + pismaSection;
  };

  // ─── Punkt kontrolny operatora: akceptacja briefu Agent-7 ───
  window.crmAcceptBrief = async function(){
    const c = getCurrentCase(); const vc = getCurrentVaultCase();
    if(!c || !vc) return;
    const brief = vc.brief_pisma || {};
    if(brief._status !== 'awaiting_acceptance'){ toast('Brief nie oczekuje akceptacji','warn'); return; }
    const uwagi = prompt('Uwagi operatora (opcjonalnie — np. zawężenie petitum):', '') || '';
    const data = new Date().toISOString();
    const merged = Object.assign({}, brief, { _status:'accepted', data_akceptacji: data, uwagi_operatora: uwagi });
    const r = await apiMerge(c.id, { brief_pisma: merged });
    if(r){
      // Dodaj wpis do dziennika
      await apiAppend(c.id, 'dziennik', { data, akcja:'Akceptacja briefu Agent-7 (Punkt kontrolny)', kto:'operator', uwagi });
      toast('Brief zaakceptowany — Agent-8 odblokowany','ok');
      // DanacoMost — wznowienie: zlecenie pisma do skrzynki (Claude wykona draft → audit)
      try {
        const rj = await fetch('/api/inbox', {
          method:'POST', headers:{'Content-Type':'application/json'},
          body: JSON.stringify({ case_folder: vc.folder, sygnatura: vc.sygnatura || c.sygnatura || '',
                                 preset:'akcept_brief', punkt_kontrolny:true })
        });
        const dj = await rj.json();
        if(dj && dj.ok) toast('Zlecenie „akcept_brief" w skrzynce — powiedz Claude: „obsłuż skrzynkę HUB"','ok');
      } catch(_){ window.__danacoUsterka && window.__danacoUsterka(_, 'hub-crm.js:2017'); }
      await reloadVault(); crmRenderPisma();
    }
  };
  window.crmRejectBrief = async function(){
    const c = getCurrentCase(); const vc = getCurrentVaultCase();
    if(!c || !vc) return;
    const brief = vc.brief_pisma || {};
    if(brief._status !== 'awaiting_acceptance'){ toast('Brief nie oczekuje akceptacji','warn'); return; }
    const powod = prompt('Powód odrzucenia (przekażemy do Agent-7 v2):', '');
    if(!powod) return;
    const data = new Date().toISOString();
    const merged = Object.assign({}, brief, { _status:'rejected', data_odrzucenia: data, uwagi_operatora: powod });
    const r = await apiMerge(c.id, { brief_pisma: merged });
    if(r){
      await apiAppend(c.id, 'dziennik', { data, akcja:'Brief Agent-7 odrzucony — do poprawki', kto:'operator', uwagi: powod });
      toast('Brief odrzucony — uruchom ponownie Agent-7','warn');
      await reloadVault(); crmRenderPisma();
    }
  };

  window.crmDelPismo = async function(pid){
    const c = getCurrentCase(); const vc = getCurrentVaultCase();
    if(!c || !vc) return;
    if(!confirm('Usunąć pismo '+pid+'?')) return;
    const arr = (vc.pisma||[]).filter(p=>p.id!==pid);
    const r = await apiMerge(c.id, {pisma: arr});
    if(r){ toast('Usunięto','ok'); await reloadVault(); crmRenderPisma(); }
  };

  // Dossier sprawy — DOCX dla siebie (do druku przed rozprawą / przeglądu)
  // Endpoint /memorandum/docx zostawiony pod spodem, ale zmieniona etykieta/przeznaczenie
  window.crmDownloadDossier = function(){
    const c = getCurrentCase();
    if(!c){ toast('Wybierz sprawę','warn'); return; }
    window.open('/api/case/' + encodeURIComponent(c.id) + '/memorandum/docx', '_blank');
    toast('Pobieram dossier sprawy...','ok');
  };

  // ═════════════════════════════════════════════════════════════
  //  SESJE CLAUDE — audit trail rozmów per sprawa
  // ═════════════════════════════════════════════════════════════
  window.crmRenderSesje = function(){
    const target = document.getElementById('sesje-claude-list');
    if(!target) return;
    const c = getCurrentCase(); const vc = getCurrentVaultCase();
    if(!c || !vc){ target.innerHTML='<div class="crm-empty">Wybierz sprawę.</div>'; return; }
    const sesje = (vc.sesje_claude||[]).slice().reverse();
    if(!sesje.length){
      target.innerHTML='<div class="crm-empty">Brak rozmów z Claude.ai dla tej sprawy. Użyj <em>Eksportuj kontekst do Claude.ai</em> żeby rozpocząć.</div>';
      return;
    }
    target.innerHTML = sesje.map(s=>{
      const stCol = s.status==='zaimportowano'?'var(--green)':s.status==='wyslano'?'var(--amber)':'var(--text-3)';
      const dt = (s.data||'').replace('T',' ').slice(0,16);
      const sek = (s.sekcje_zaimportowane||[]).map(esc).join(', ');
      const preset = s.preset ? '<div style="margin-top:4px;color:var(--gold-dark);font:500 var(--dn-fs-sm) system-ui">Preset: '+esc(s.preset)+'</div>' : '';
      const instr = s.dodatkowe_instrukcje ? '<div class="crm-note" style="font:400 var(--dn-fs-sm) system-ui">Instrukcje: '+esc(s.dodatkowe_instrukcje)+'</div>' : '';
      const importBody = sek ? '<div style="margin-top:6px;font:400 var(--dn-fs-sm) system-ui">Zaimportowane sekcje: <strong>'+sek+'</strong></div>' : '';
      return `<div class="crm-card" style="margin:10px 0">
        <div class="crm-card-h">
          <div>
            <h3 style="font-size:var(--dn-fs-base);font-family:'JetBrains Mono',monospace">${esc(dt)} · ${esc(s.id||'')}</h3>
            ${preset}
          </div>
          <span style="color:${stCol};font-size:var(--dn-fs-xs);font-weight:600;text-transform:uppercase">● ${esc(s.status||'?')}</span>
        </div>
        ${instr}
        ${importBody}
      </div>`;
    }).join('');
  };

  // ═════════════════════════════════════════════════════════════
  //  Rozszerzenie hooka router'a o nowe sekcje
  // ═════════════════════════════════════════════════════════════
  (function extendHook(){
    if(typeof window.goTab !== 'function'){ setTimeout(extendHook, 300); return; }
    if(window.goTab.__crmExtHooked) return;
    const _g = window.goTab;
    window.goTab = function(t){
      const r = _g.apply(this, arguments);
      try {
        if(t==='pisma-sprawy') crmRenderPisma();
        if(t==='sesje-claude') crmRenderSesje();
        if(t==='dziennik') crmRenderDziennik();
        if(t==='todo-sprawy') crmRenderTodo();
      } catch(e){ console.warn('[CRM] ext hook', e); }
      return r;
    };
    window.goTab.__crmExtHooked = true;

    if(typeof window.switchCaseTab === 'function' && !window.switchCaseTab.__crmExtHooked){
      const _s = window.switchCaseTab;
      window.switchCaseTab = function(tabId){
        const r = _s.apply(this, arguments);
        try {
          if(tabId==='pisma-sprawy' || tabId==='pisma') crmRenderPisma();
          if(tabId==='sesje-claude') crmRenderSesje();
          if(tabId==='dziennik') crmRenderDziennik();
          if(tabId==='todo-sprawy') crmRenderTodo();
        } catch(e){ console.warn('[CRM] ext switchCaseTab', e); }
        return r;
      };
      window.switchCaseTab.__crmExtHooked = true;
    }
  })();

  // ═════════════════════════════════════════════════════════════
  //  DZIENNIK CZYNNOŚCI PROCESOWYCH — chronologia akcji w sprawie
  //  (co/kiedy zrobiłem: złożyłem pismo, odebrałem doręczenie,
  //  byłem na rozprawie, zapłaciłem opłatę itd.)
  // ═════════════════════════════════════════════════════════════
  const DZIENNIK_TYPY = [
    ['pismo_wyslane',    'Pismo wysłane'],
    ['pismo_odebrane',   'Pismo odebrane (doręczenie)'],
    ['rozprawa',         'Rozprawa / posiedzenie'],
    ['wokanda_zmiana',   'Zmiana wokandy'],
    ['oplata',           'Opłata sądowa wniesiona'],
    ['wniosek',          'Wniosek złożony'],
    ['wyrok',            'Wyrok / postanowienie ogłoszone'],
    ['apelacja_termin',  'Otrzymane uzasadnienie (start terminu)'],
    ['konsultacja',      'Konsultacja / dyskusja z Claude'],
    ['notatka',          'Notatka procesowa'],
    ['inne',             'Inne'],
  ];

  window.crmRenderDziennik = function(){
    const target = document.getElementById('dziennik-list');
    if(!target) return;
    const c = getCurrentCase(); const vc = getCurrentVaultCase();
    if(!c){ target.innerHTML='<div class="crm-empty">Wybierz sprawę.</div>'; return; }
    const dz = (vc && vc.dziennik) || [];
    const sorted = dz.slice().sort((a,b)=>(b.data||'').localeCompare(a.data||''));
    target.innerHTML = `
      <div class="row" style="gap:8px;margin-bottom:14px">
        <button class="btn gold sm" onclick="crmAddDziennik()">+ Wpis w dzienniku</button>
        <span style="margin-left:auto;color:var(--text-3);font:400 var(--dn-fs-sm) system-ui">${dz.length} pozycji</span>
      </div>
      ${sorted.length ? renderDziennikTable(sorted) : '<div class="crm-empty">Brak wpisów. Pierwszy: kliknij <em>+ Wpis w dzienniku</em>. Każdy import wyniku z Claude także auto-loguje się tu.</div>'}
    `;
  };

  function renderDziennikTable(arr){
    const TYPY = Object.fromEntries(DZIENNIK_TYPY);
    return '<table class="crm-table"><thead><tr><th style="width:110px">Data</th><th style="width:220px">Czynność</th><th>Opis</th><th style="width:120px">Dokument</th><th></th></tr></thead><tbody>'
      + arr.map(d=>{
        const lab = TYPY[d.typ] || (d.typ || '—');
        const docRef = d.dokument_id ? `<a href="#" onclick="window.scrollTo(0,0);return false" style="font:500 var(--dn-fs-sm) JetBrains Mono,monospace;color:var(--gold-dark)">${esc(d.dokument_id)}</a>` : '—';
        return `<tr>
          <td class="mono">${esc(d.data||'—')}</td>
          <td>${esc(lab)}</td>
          <td>${esc(d.opis||'')}</td>
          <td>${docRef}</td>
          <td><button class="nc-del" onclick="crmDelEntry('dziennik','${jsA(d.id)}')">×</button></td>
        </tr>`;
      }).join('') + '</tbody></table>';
  }

  window.crmAddDziennik = function(){
    const c = getCurrentCase(); if(!c) return;
    openCrmEditModal('Wpis w dzienniku procesowym', [
      {k:'data', label:'Data zdarzenia (YYYY-MM-DD)', val: todayISO()},
      {k:'typ',  label:'Rodzaj czynności', type:'select', opts: DZIENNIK_TYPY, val: 'pismo_wyslane'},
      {k:'opis', label:'Opis (co konkretnie zrobiłem / co się stało)', type:'textarea', val:''},
      {k:'dokument_id', label:'Powiązany dokument D-XX (opcjonalnie)', val:''},
    ], c.id);
    document.getElementById('crm-modal-save').onclick = async ()=>{
      const entry = collectFlat();
      const r = await apiAppend(c.id, 'dziennik', entry);
      if(r){ toast('Wpis dziennika dodany','ok'); document.getElementById('crm-edit-modal').remove(); await reloadVault(); crmRenderDziennik(); }
    };
  };

  // ═════════════════════════════════════════════════════════════
  //  ZARZĄDZENIA PER SPRAWA — inline formularz + lista z edycją,
  //  usuwaniem, ustawianiem powiadomień (deadline + przypomnienie).
  //
  //  Schemat vault.cases[].todo[i]:
  //    { id, tytul, tresc, deadline (ISO date), priorytet (niski|sredni|wysoki),
  //      przypomnienie (ISO date — kiedy alert), zakonczone (bool),
  //      data_wykonania, data_utworzenia }
  // ═════════════════════════════════════════════════════════════
  window.crmRenderTodo = function(){
    const target = document.getElementById('todo-sprawy-list');
    if(!target) return;
    const c = getCurrentCase(); const vc = getCurrentVaultCase();

    // Widok globalny (bez aktywnej sprawy) — read-only lista wszystkich
    if(!c || !vc){
      const all = window.__VAULT_BY_FOLDER ? Object.values(window.__VAULT_BY_FOLDER) : [];
      const today = new Date(); today.setHours(0,0,0,0);
      const wszystkie = [];
      for(const cc of all){
        for(const t of (cc.todo || [])){
          wszystkie.push(Object.assign({}, t, {_sygnatura: cc.sygnatura, _caseId: cc.id || cc.folder}));
        }
      }
      wszystkie.sort((a,b)=>{
        if((a.zakonczone||false) !== (b.zakonczone||false)) return a.zakonczone?1:-1;
        const da = a.deadline || '9999';
        const db = b.deadline || '9999';
        return da.localeCompare(db);
      });
      const otw = wszystkie.filter(t=>!t.zakonczone).length;
      if(!wszystkie.length){
        target.innerHTML = '<div class="crm-empty">Brak zarządzeń w żadnej ze spraw. Wejdź w sprawę i dodaj zarządzenie.</div>';
        return;
      }
      target.innerHTML = `
        <div class="row between" style="margin-bottom:14px">
          <div style="font:500 var(--dn-fs-base) system-ui;color:var(--text-2)">Wszystkie zarządzenia ze wszystkich spraw (widok globalny)</div>
          <div style="color:var(--text-3);font:400 var(--dn-fs-sm) system-ui">${otw} otwartych · ${wszystkie.length-otw} wykonanych</div>
        </div>
        <table class="crm-table"><thead><tr><th style="width:36px"></th><th style="width:110px">Termin</th><th style="width:120px">Sygnatura</th><th>Treść</th><th style="width:80px">Dni</th></tr></thead><tbody>` +
        wszystkie.slice(0, 100).map(t=>{
          const dni = t.deadline ? Math.ceil((window.__locD(t.deadline) - today)/86400000) : null;
          const dCol = t.zakonczone ? 'var(--text-4)' : dni===null?'var(--text-3)':dni<0?'var(--red)':dni<=3?'var(--red)':dni<=7?'var(--amber)':'var(--text-3)';
          const line = t.zakonczone ? 'text-decoration:line-through;opacity:0.55' : '';
          return `<tr style="${line};cursor:pointer" onclick="openCase('${jsA(t._caseId)}')">
            <td><input type="checkbox" ${t.zakonczone?'checked':''} disabled></td>
            <td class="mono">${esc(t.deadline||'—')}</td>
            <td class="mono" style="font-size:var(--dn-fs-xs)">${esc(t._sygnatura||'—')}</td>
            <td>${esc(t.tytul || t.tresc || '')}</td>
            <td style="color:${dCol};font-weight:600">${dni===null?'—':dni<0?'+'+Math.abs(dni)+' po':dni===0?'dziś':dni+' dni'}</td>
          </tr>`;
        }).join('') + '</tbody></table>';
      return;
    }

    // Per-sprawa: inline formularz + lista
    const todos = (vc && vc.todo) || [];
    const today = new Date(); today.setHours(0,0,0,0);
    const sorted = todos.slice().sort((a,b)=>{
      if((a.zakonczone||false) !== (b.zakonczone||false)) return a.zakonczone?1:-1;
      const da = a.deadline || '9999';
      const db = b.deadline || '9999';
      if(da !== db) return da.localeCompare(db);
      const pr = {wysoki:0, sredni:1, niski:2};
      return (pr[a.priorytet]||1) - (pr[b.priorytet]||1);
    });
    const otw = sorted.filter(t=>!t.zakonczone).length;

    target.innerHTML = `
      <div class="crm-zarz-form" id="crm-zarz-form-${esc(c.id)}">
        <div class="crm-zarz-form-h">
          <span class="crm-zarz-form-h-ic">+</span>
          <span>Nowe zarządzenie</span>
        </div>
        <div class="row" style="gap:10px;flex-wrap:wrap;align-items:flex-end">
          <div style="flex:1;min-width:240px">
            <label class="fld-label">Tytuł zarządzenia</label>
            <input id="crm-zarz-tytul" class="fld-input" placeholder="np. Złożyć apelację" autocomplete="off">
          </div>
          <div style="min-width:130px">
            <label class="fld-label">Termin</label>
            <input id="crm-zarz-deadline" class="fld-input" type="date">
          </div>
          <div style="min-width:130px">
            <label class="fld-label">Priorytet</label>
            <select id="crm-zarz-priorytet" class="fld-select">
              <option value="niski">Niski</option>
              <option value="sredni" selected>Średni</option>
              <option value="wysoki">Wysoki</option>
            </select>
          </div>
          <div style="min-width:140px">
            <label class="fld-label">Przypomnij (data)</label>
            <input id="crm-zarz-przypomnienie" class="fld-input" type="date" title="Data przypomnienia — pojawi się alert na pulpicie">
          </div>
        </div>
        <div style="margin-top:10px">
          <label class="fld-label">Treść / dyspozycja (opcjonalnie)</label>
          <textarea id="crm-zarz-tresc" class="fld-textarea" style="min-height:64px;resize:vertical" placeholder="Szczegóły zarządzenia, podstawa prawna, działanie do wykonania…"></textarea>
        </div>
        <div class="row" style="justify-content:flex-end;margin-top:10px;gap:8px">
          <button class="btn ghost sm" onclick="crmZarzReset()">Wyczyść</button>
          <button class="btn gold sm" onclick="crmZarzSave()">+ Dodaj zarządzenie</button>
        </div>
      </div>

      <div class="row" style="margin:18px 0 10px;align-items:center">
        <div style="font:600 var(--dn-fs-base) system-ui;color:var(--text-2)">Zarządzenia (${sorted.length})</div>
        <span style="margin-left:auto;color:var(--text-3);font:400 var(--dn-fs-sm) system-ui">${otw} otwartych · ${sorted.length-otw} wykonanych</span>
      </div>
      ${sorted.length ? renderTodoTable(sorted, today) : '<div class="crm-empty" style="padding:24px;text-align:center;color:var(--text-4);background:var(--card);border:1px dashed var(--border);border-radius:var(--dn-r-md)">Brak zarządzeń — dodaj pierwsze wypełniając formularz powyżej.</div>'}
    `;
    injectZarzStyles();
  };

  function renderTodoTable(arr, today){
    return '<table class="crm-table crm-zarz-table"><thead><tr><th style="width:36px"></th><th style="width:110px">Termin</th><th style="width:110px">Przypomn.</th><th style="width:90px">Priorytet</th><th>Treść</th><th style="width:80px">Dni</th><th style="width:80px"></th></tr></thead><tbody>'
      + arr.map(t=>{
        const dni = t.deadline ? Math.ceil((window.__locD(t.deadline) - today)/86400000) : null;
        const dCol = t.zakonczone ? 'var(--text-4)' : dni===null?'var(--text-3)':dni<0?'var(--red)':dni<=3?'var(--red)':dni<=7?'var(--amber)':'var(--text-3)';
        const prCol = t.priorytet==='wysoki'?'var(--red)':t.priorytet==='sredni'?'var(--amber)':'var(--text-3)';
        const lineThrough = t.zakonczone ? 'text-decoration:line-through;opacity:0.55' : '';
        const tytul = t.tytul || (t.tresc||'').slice(0,80);
        const trescDodatkowa = t.tytul && t.tresc ? `<div style="font:400 var(--dn-fs-sm)/1.45 system-ui;color:var(--text-3);margin-top:3px">${esc(t.tresc)}</div>` : '';
        const przypBadge = t.przypomnienie ? `<span class="mono" style="display:inline-flex;align-items:center;gap:3px;font-size:var(--dn-fs-xs);color:var(--gold-dark)" title="Przypomnienie na ${esc(t.przypomnienie)}"><svg viewBox="0 0 24 24" width="10" height="10" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9"/><path d="M13.73 21a2 2 0 0 1-3.46 0"/></svg>${esc(t.przypomnienie)}</span>` : '<span style="color:var(--text-4);font-size:var(--dn-fs-xs)">—</span>';
        return `<tr style="${lineThrough}">
          <td><input type="checkbox" ${t.zakonczone?'checked':''} onchange="crmToggleTodo('${jsA(t.id)}', this.checked)" title="Oznacz jako wykonane"></td>
          <td class="mono">${esc(t.deadline||'—')}</td>
          <td>${przypBadge}</td>
          <td><span style="color:${prCol};font-size:var(--dn-fs-xs);font-weight:600;text-transform:uppercase">● ${esc(t.priorytet||'sredni')}</span></td>
          <td><div style="font:500 var(--dn-fs-base)/1.4 system-ui">${esc(tytul)}</div>${trescDodatkowa}</td>
          <td style="color:${dCol};font-weight:600">${dni===null?'—':dni<0?'+'+Math.abs(dni)+' po':dni===0?'dziś':dni+' dni'}</td>
          <td>
            <button class="crm-zarz-act" onclick="crmEditTodo('${jsA(t.id)}')" title="Edytuj">✎</button>
            <button class="crm-zarz-act crm-zarz-act-danger" onclick="crmDelTodo('${jsA(t.id)}')" title="Usuń"><svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="3 6 5 6 21 6"/><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2"/></svg></button>
          </td>
        </tr>`;
      }).join('') + '</tbody></table>';
  }

  // Inline save z formularza — domyślny stan (nowy)
  window.__zarzEditId = null;
  window.crmZarzReset = function(){
    window.__zarzEditId = null;
    const t = document.getElementById('crm-zarz-tytul'); if(t) t.value = '';
    const tr = document.getElementById('crm-zarz-tresc'); if(tr) tr.value = '';
    const dl = document.getElementById('crm-zarz-deadline'); if(dl) dl.value = '';
    const pr = document.getElementById('crm-zarz-priorytet'); if(pr) pr.value = 'sredni';
    const ph = document.getElementById('crm-zarz-przypomnienie'); if(ph) ph.value = '';
    const head = document.querySelector('.crm-zarz-form-h span:last-child');
    if(head) head.textContent = 'Nowe zarządzenie';
    const btn = document.querySelector('.crm-zarz-form .btn.gold');
    if(btn) btn.textContent = '+ Dodaj zarządzenie';
  };
  window.crmZarzSave = async function(){
    const c = getCurrentCase(); const vc = getCurrentVaultCase();
    if(!c || !vc){ toast('Wybierz sprawę','warn'); return; }
    const tytul = (document.getElementById('crm-zarz-tytul')?.value || '').trim();
    const tresc = (document.getElementById('crm-zarz-tresc')?.value || '').trim();
    const deadline = document.getElementById('crm-zarz-deadline')?.value || '';
    const priorytet = document.getElementById('crm-zarz-priorytet')?.value || 'sredni';
    const przypomnienie = document.getElementById('crm-zarz-przypomnienie')?.value || '';
    if(!tytul && !tresc){ toast('Wpisz tytuł lub treść zarządzenia','warn'); return; }
    if(window.__zarzEditId){
      // Edycja istniejącego
      const arr = (vc.todo||[]).map(t => t.id === window.__zarzEditId
        ? Object.assign({}, t, {tytul, tresc, deadline, priorytet, przypomnienie, data_modyfikacji: todayISO()})
        : t);
      const r = await apiMerge(c.id, {todo: arr});
      if(r){ toast('Zarządzenie zaktualizowane','ok'); window.__zarzEditId = null; await reloadVault(); crmRenderTodo(); }
    } else {
      // Dodanie nowego
      const r = await apiAppend(c.id, 'todo', {
        tytul, tresc, deadline, priorytet, przypomnienie,
        zakonczone: false, data_utworzenia: todayISO(),
      });
      if(r){ toast('Zarządzenie dodane','ok'); await reloadVault(); crmRenderTodo(); }
    }
  };
  window.crmEditTodo = function(id){
    const vc = getCurrentVaultCase(); if(!vc) return;
    const t = (vc.todo||[]).find(x => x.id === id); if(!t) return;
    window.__zarzEditId = id;
    const tt = document.getElementById('crm-zarz-tytul'); if(tt) tt.value = t.tytul || '';
    const tr = document.getElementById('crm-zarz-tresc'); if(tr) tr.value = t.tresc || '';
    const dl = document.getElementById('crm-zarz-deadline'); if(dl) dl.value = t.deadline || '';
    const pr = document.getElementById('crm-zarz-priorytet'); if(pr) pr.value = t.priorytet || 'sredni';
    const ph = document.getElementById('crm-zarz-przypomnienie'); if(ph) ph.value = t.przypomnienie || '';
    const head = document.querySelector('.crm-zarz-form-h span:last-child');
    if(head) head.textContent = 'Edycja zarządzenia';
    const btn = document.querySelector('.crm-zarz-form .btn.gold');
    if(btn) btn.innerHTML = '<svg viewBox="0 0 24 24" width="12" height="12" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" style="margin-right:4px;vertical-align:-1px"><path d="M19 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11l5 5v11a2 2 0 0 1-2 2z"/><polyline points="17 21 17 13 7 13 7 21"/><polyline points="7 3 7 8 15 8"/></svg>Zapisz zmiany';
    // Scroll do formularza
    const form = document.querySelector('.crm-zarz-form');
    if(form) form.scrollIntoView({behavior:'smooth', block:'start'});
    if(tt) tt.focus();
  };
  window.crmDelTodo = async function(id){
    if(!confirm('Usunąć to zarządzenie?')) return;
    const c = getCurrentCase(); const vc = getCurrentVaultCase();
    if(!c || !vc) return;
    const arr = (vc.todo||[]).filter(t => t.id !== id);
    const r = await apiMerge(c.id, {todo: arr});
    if(r){ toast('Usunięto','ok'); await reloadVault(); crmRenderTodo(); }
  };
  // Stary modal — legacy fallback (nieużywany po nowym UI, ale zachowany dla kompat.)
  window.crmAddTodo = function(){
    const tt = document.getElementById('crm-zarz-tytul');
    if(tt){ tt.focus(); tt.scrollIntoView({behavior:'smooth', block:'center'}); }
  };

  window.crmToggleTodo = async function(id, checked){
    const c = getCurrentCase(); const vc = getCurrentVaultCase();
    if(!c || !vc) return;
    const arr = (vc.todo||[]).map(t => t.id===id ? Object.assign({}, t, {zakonczone:checked, data_wykonania: checked? todayISO() : ''}) : t);
    const r = await apiMerge(c.id, {todo: arr});
    if(r){ await reloadVault(); crmRenderTodo(); }
  };

  // ─── Style dla nowego UI zarządzeń ────────────────────────────
  function injectZarzStyles(){
    if(document.getElementById('crm-zarz-styles')) return;
    const s = document.createElement('style');
    s.id = 'crm-zarz-styles';
    s.textContent = `
      .crm-zarz-form{
        background:var(--card); border:1px solid var(--border);
        border-radius:var(--dn-r-md); padding:16px 18px; margin-bottom:8px;
      }
      .crm-zarz-form-h{
        display:flex; align-items:center; gap:8px; margin-bottom:12px;
        font:600 var(--dn-fs-base) 'Inter',system-ui; color:var(--gold-dark);
        text-transform:uppercase; letter-spacing:0.08em;
      }
      .crm-zarz-form-h-ic{
        display:inline-flex; align-items:center; justify-content:center;
        width:22px; height:22px; border-radius:var(--dn-r-xs);
        background:var(--gold); color:#fff; font:700 var(--dn-fs-base) monospace;
      }
      .crm-zarz-table tr:hover{background:var(--hover)}
      .crm-zarz-act{
        background:transparent; border:1px solid transparent; border-radius:var(--dn-r-xs);
        width:28px; height:28px; font-size:var(--dn-fs-base); cursor:pointer;
        color:var(--text-2); transition: background-color 0.12s, border-color 0.12s, color 0.12s, box-shadow 0.12s, opacity 0.12s, transform 0.12s, filter 0.12s;
        display:inline-flex; align-items:center; justify-content:center;
      }
      .crm-zarz-act:hover{background:var(--hover); border-color:var(--border)}
      .crm-zarz-act-danger:hover{background:rgba(160,64,64,0.08); border-color:rgba(160,64,64,0.30); color:var(--red)}
    `;
    document.head.appendChild(s);
  }

  // ═════════════════════════════════════════════════════════════
  //  KALKULATOR TERMINÓW PROCESOWYCH (z świętami + sob/nd)
  // ═════════════════════════════════════════════════════════════
  // Świeta państwowe RP — automatycznie generowane (część stałych dat,
  // część obliczanych algorytmicznie: Wielkanoc + Boże Ciało).
  function obliczWielkanoc(rok){
    // Algorytm Gaussa
    const a = rok % 19;
    const b = Math.floor(rok / 100);
    const c = rok % 100;
    const d = Math.floor(b / 4);
    const e = b % 4;
    const f = Math.floor((b+8)/25);
    const g = Math.floor((b-f+1)/3);
    const h = (19*a + b - d - g + 15) % 30;
    const i = Math.floor(c / 4);
    const k = c % 4;
    const L = (32 + 2*e + 2*i - h - k) % 7;
    const m = Math.floor((a + 11*h + 22*L) / 451);
    const mc = Math.floor((h + L - 7*m + 114) / 31);
    const dz = ((h + L - 7*m + 114) % 31) + 1;
    return new Date(rok, mc-1, dz);
  }
  function swietaPL(rok){
    const w = obliczWielkanoc(rok);
    const pNiedzielny = new Date(w); pNiedzielny.setDate(w.getDate()+1);
    const bozeCialo = new Date(w); bozeCialo.setDate(w.getDate()+60);
    function iso(d){ return d.toISOString().slice(0,10); }
    return new Set([
      `${rok}-01-01`,            // Nowy Rok
      `${rok}-01-06`,            // Trzech Króli
      iso(w),                    // Wielkanoc (niedz.)
      iso(pNiedzielny),          // Poniedziałek Wielkanocny
      `${rok}-05-01`,            // Święto Pracy
      `${rok}-05-03`,            // Święto Konstytucji
      iso(bozeCialo),            // Boże Ciało
      `${rok}-08-15`,            // Wniebowzięcie
      `${rok}-11-01`,            // Wszystkich Świętych
      `${rok}-11-11`,            // Niepodległości
      `${rok}-12-25`,            // Boże Narodzenie I
      `${rok}-12-26`,            // Boże Narodzenie II
    ]);
  }
  function jestDniemUstawowoWolnym(date){
    const dow = date.getDay();
    if(dow === 0 || dow === 6) return true; // sob/nd
    const rok = date.getFullYear();
    const iso = date.toISOString().slice(0,10);
    return swietaPL(rok).has(iso);
  }
  // KPC art. 165 § 1: jeżeli koniec terminu przypada na dzień ustawowo wolny,
  // termin przesuwa się na następny dzień roboczy. Analogicznie KPK i PPSA.
  function dodajDniIPrzesun(start, dni){
    const d = new Date(start);
    d.setDate(d.getDate() + dni);
    while(jestDniemUstawowoWolnym(d)){
      d.setDate(d.getDate() + 1);
    }
    return d;
  }

  // Typowe terminy procesowe
  const TERMINY_PRESET = [
    {k:'apelacja_kpk',     dni:14, lab:'Apelacja KPK (art. 445 § 1)'},
    {k:'apelacja_kpc',     dni:14, lab:'Apelacja KPC (art. 369 § 1)'},
    {k:'zazalenie_kpk',    dni:7,  lab:'Zażalenie KPK (art. 460)'},
    {k:'zazalenie_kpc',    dni:7,  lab:'Zażalenie KPC (art. 394 § 2)'},
    {k:'sprzeciw_nakaz',   dni:14, lab:'Sprzeciw od nakazu zapłaty (art. 480^1 KPC)'},
    {k:'odpowiedz_pozew',  dni:14, lab:'Odpowiedź na pozew (typowo wezwanie sądu)'},
    {k:'skarga_wsa',       dni:30, lab:'Skarga do WSA (art. 53 § 1 PPSA)'},
    {k:'skarga_nsa',       dni:30, lab:'Skarga kasacyjna NSA (art. 177 PPSA)'},
    {k:'skarga_kas_kpc',   dni:60, lab:'Skarga kasacyjna KPC (art. 398^5)'},
    {k:'oplata_uksc',      dni:7,  lab:'Opłata po wezwaniu (UKSC art. 130 § 1)'},
    {k:'wniosek_uzas',     dni:7,  lab:'Wniosek o uzasadnienie (KPC art. 328 § 1)'},
    {k:'sprzeciw_wyrok_zaoczny', dni:14, lab:'Sprzeciw od wyroku zaocznego (KPC art. 344)'},
  ];

  window.openKalkulatorTerminow = function(){
    const c = getCurrentCase();
    let m = document.getElementById('crm-term-modal');
    if(!m){
      m = document.createElement('div');
      m.id = 'crm-term-modal';
      m.style.cssText = 'position:fixed;inset:0;background:rgba(0,0,0,0.45);z-index:calc(var(--dn-warstwa-okno) + 9);display:flex;align-items:center;justify-content:center;padding:20px';
      document.body.appendChild(m);
    }
    const presety = TERMINY_PRESET.map(t=>`<option value="${t.k}" data-dni="${t.dni}">${esc(t.lab)} (+${t.dni} dni)</option>`).join('');
    m.innerHTML = `
      <div class="crm-modal-card" style="max-width:580px">
        <div class="crm-modal-h">
          <h3>Kalkulator terminów procesowych</h3>
          <button class="crm-modal-x" onclick="document.getElementById('crm-term-modal').remove()">✕</button>
        </div>
        <div class="crm-modal-body">
          <div style="margin-bottom:14px;padding:10px 14px;background:var(--gold-ghost);border-radius:var(--dn-r-xs);font:400 var(--dn-fs-sm)/1.5 system-ui">
            Termin liczony zgodnie z art. 165 § 1 KPC / art. 122 § 5 KPK / art. 83 PPSA — jeśli koniec wypada w dzień ustawowo wolny (sob/nd/święto), przesuwa się na pierwszy dzień roboczy.
          </div>
          <label class="crm-field">
            <span>Data zdarzenia (doręczenia, ogłoszenia)</span>
            <input id="ter-data" type="date" value="${todayISO()}">
          </label>
          <label class="crm-field">
            <span>Typowy termin procesowy</span>
            <select id="ter-preset">${presety}</select>
          </label>
          <label class="crm-field">
            <span>lub liczba dni (nadpisuje preset)</span>
            <input id="ter-dni" type="number" min="1" max="365" value="">
          </label>
          <div id="ter-wynik" style="margin-top:14px;padding:14px;background:var(--card);border:1px solid var(--gold);border-radius:var(--dn-r-sm);font:400 var(--dn-fs-base)/1.6 system-ui">Wpisz datę i wybierz termin →</div>
        </div>
        <div class="crm-modal-foot">
          <button class="btn ghost" onclick="document.getElementById('crm-term-modal').remove()">Zamknij</button>
          <button class="btn gold" id="ter-add-todo" ${c?'':'disabled'}>+ Dodaj jako zadanie do sprawy</button>
        </div>
      </div>`;
    m.style.display = 'flex';
    function policz(){
      const dStr = document.getElementById('ter-data').value;
      if(!dStr) return;
      const preset = document.getElementById('ter-preset');
      const dniInput = document.getElementById('ter-dni').value;
      const dni = dniInput ? Number(dniInput) : Number(preset.selectedOptions[0].dataset.dni);
      const startD = new Date(dStr);
      const koniec = dodajDniIPrzesun(startD, dni);
      const isoK = koniec.toISOString().slice(0,10);
      const dniRob = jestDniemUstawowoWolnym(new Date(startD.getTime()+dni*86400000));
      const przesun = dniRob ? ' (przesunięty z dnia wolnego)' : '';
      const labPreset = preset.selectedOptions[0].textContent;
      document.getElementById('ter-wynik').innerHTML = `
        <div style="font:600 var(--dn-fs-lg)/1.4 'JetBrains Mono',monospace;color:var(--gold-dark)">${isoK}${przesun}</div>
        <div style="margin-top:6px;font:400 var(--dn-fs-base)/1.5 system-ui;color:var(--text-2)">${labPreset}</div>
        <div style="margin-top:4px;font:400 var(--dn-fs-sm) system-ui;color:var(--text-3)">Start: ${dStr} · +${dni} dni kalendarzowych</div>`;
      m.dataset.deadline = isoK;
      m.dataset.label = labPreset.replace(/\s*\(\+\d+\s+dni\)\s*$/,'');
    }
    document.getElementById('ter-data').oninput = policz;
    document.getElementById('ter-preset').onchange = policz;
    document.getElementById('ter-dni').oninput = policz;
    policz();
    document.getElementById('ter-add-todo').onclick = async ()=>{
      const cur = getCurrentCase();
      if(!cur){ toast('Brak aktywnej sprawy','warn'); return; }
      const entry = {
        tresc: m.dataset.label || 'Termin procesowy',
        deadline: m.dataset.deadline,
        priorytet: 'wysoki',
        zakonczone: false,
      };
      const r = await apiAppend(cur.id, 'todo', entry);
      if(r){ toast('Dodano do listy zadań sprawy','ok'); m.remove(); await reloadVault(); crmRenderTodo(); }
    };
  };

  // ═════════════════════════════════════════════════════════════
  //  WYKRYWACZ KONFLIKTÓW TERMINÓW — 2+ rozpraw tego samego dnia
  // ═════════════════════════════════════════════════════════════
  window.crmSprawdzKonflikty = function(){
    const all = window.__VAULT_BY_FOLDER ? Object.values(window.__VAULT_BY_FOLDER) : [];
    const events = [];
    for(const vc of all){
      for(const t of (vc.terminy || [])){
        if(!t.data) continue;
        const r = (t.rodzaj || t.typ || '').toLowerCase();
        if(r === 'rozprawa' || r === 'posiedzenie'){
          events.push({data: t.data, sygnatura: vc.sygnatura, id: vc.id, opis: t.opis || t.label || ''});
        }
      }
    }
    const byDay = {};
    for(const e of events){
      (byDay[e.data] = byDay[e.data] || []).push(e);
    }
    const konflikty = Object.entries(byDay).filter(([d, list]) => list.length >= 2);
    if(!konflikty.length){
      toast('Brak konfliktów terminów — żadnych dwóch rozpraw tego samego dnia','ok');
      return;
    }
    let html = '<div style="padding:20px;max-width:640px"><h3 style="margin-bottom:14px;color:var(--red)">⚠ Konflikty terminów</h3>';
    for(const [d, list] of konflikty){
      html += `<div class="crm-card" style="margin:10px 0"><div class="crm-card-h"><h3>${esc(d)}</h3><span style="color:var(--red);font-weight:600">${list.length} rozpraw</span></div>`;
      html += list.map(e=>`<div style="padding:6px 10px;border-bottom:1px solid var(--border-subtle)"><a onclick="openCase('${jsA(e.id)}');return false" href="#" style="color:var(--gold-dark);font-weight:600">${esc(e.sygnatura)}</a> — ${esc(e.opis)}</div>`).join('');
      html += '</div>';
    }
    html += '</div>';
    let m = document.getElementById('crm-konflikt-modal');
    if(!m){
      m = document.createElement('div');
      m.id = 'crm-konflikt-modal';
      m.style.cssText = 'position:fixed;inset:0;background:rgba(0,0,0,0.45);z-index:calc(var(--dn-warstwa-okno) + 9);display:flex;align-items:center;justify-content:center;padding:20px';
      m.onclick = (ev)=>{ if(ev.target===m) m.remove(); };
      document.body.appendChild(m);
    }
    m.innerHTML = `<div class="crm-modal-card" style="max-width:680px">${html}<div class="crm-modal-foot"><button class="btn gold" onclick="document.getElementById('crm-konflikt-modal').remove()">OK</button></div></div>`;
    m.style.display = 'flex';
  };

  // ═════════════════════════════════════════════════════════════
  //  QUICK-JUMP SPRAWĄ (Ctrl+K)
  // ═════════════════════════════════════════════════════════════
  function openQuickJump(){
    const all = window.__VAULT_BY_FOLDER ? Object.values(window.__VAULT_BY_FOLDER) : [];
    let m = document.getElementById('crm-jump');
    if(m) m.remove();
    m = document.createElement('div');
    m.id = 'crm-jump';
    m.style.cssText = 'position:fixed;inset:0;background:rgba(0,0,0,0.30);z-index:calc(var(--dn-warstwa-dymek) + 2);display:flex;align-items:flex-start;justify-content:center;padding-top:80px';
    m.onclick = (ev)=>{ if(ev.target===m) m.remove(); };
    m.innerHTML = `
      <div style="background:var(--card);border:1px solid var(--border);border-radius:var(--dn-r-md);width:100%;max-width:640px;box-shadow:var(--sh-3)">
        <input id="jump-input" type="text" placeholder="Szukaj sprawy: sygnatura, strona, sąd..." style="width:100%;padding:14px 18px;border:none;border-bottom:1px solid var(--border);background:transparent;font:500 var(--dn-fs-lg) system-ui;color:var(--text);outline:none">
        <div id="jump-list" style="max-height:50vh;overflow-y:auto"></div>
      </div>`;
    document.body.appendChild(m);
    const inp = document.getElementById('jump-input');
    const list = document.getElementById('jump-list');
    function render(q){
      q = (q||'').toLowerCase().trim();
      const filtered = !q ? all.slice(0,20) : all.filter(vc=>{
        const hay = [vc.sygnatura, vc.klient, vc.folder, vc.sad, vc.organ, vc.strona_przeciw].join(' ').toLowerCase();
        return hay.includes(q);
      }).slice(0,30);
      list.innerHTML = filtered.map((vc, i)=>{
        const sygn = vc.sygnatura && vc.sygnatura.indexOf('uzupe')<0 ? vc.sygnatura : '(brak sygnatury)';
        const id = vc.id || vc.folder;
        return `<button class="jump-item" data-id="${esc(id)}" data-idx="${i}" style="display:block;width:100%;text-align:left;padding:10px 18px;background:none;border:none;border-bottom:1px solid var(--border-subtle);cursor:pointer">
          <div style="font:600 var(--dn-fs-base) JetBrains Mono,monospace;color:var(--text)">${esc(sygn)}</div>
          <div style="font:400 var(--dn-fs-sm) system-ui;color:var(--text-3);margin-top:2px">${esc(vc.klient||'—')} · ${esc(vc.rodzaj||'—')}</div>
        </button>`;
      }).join('') || '<div style="padding:20px;text-align:center;color:var(--text-4)">Brak wyników</div>';
      list.querySelectorAll('.jump-item').forEach(btn=>{
        btn.onmouseover = ()=>{ btn.style.background='var(--gold-ghost)'; };
        btn.onmouseout = ()=>{ btn.style.background='none'; };
        btn.onclick = ()=>{ const id=btn.dataset.id; m.remove(); if(typeof openCase==='function') openCase(id); };
      });
    }
    inp.oninput = ()=>render(inp.value);
    inp.onkeydown = (ev)=>{
      if(ev.key==='Escape'){ m.remove(); }
      else if(ev.key==='Enter'){
        const first = list.querySelector('.jump-item');
        if(first) first.click();
      }
    };
    setTimeout(()=>inp.focus(), 50);
    render('');
  }
  document.addEventListener('keydown', (ev)=>{
    if((ev.ctrlKey || ev.metaKey) && ev.key.toLowerCase()==='k'){
      ev.preventDefault();
      openQuickJump();
    }
  });

  // Drugie nadpisanie ensureClaudeBridge — wcześniej dodawało dolny pasek
  // narzędzi (Artefakty Claude z Pobrane, Kalkulator terminów, Konflikty,
  // Dziennik, Zadania). Po konsolidacji 5 szablonów w nagłówku usuwamy też ten pasek.
  // Funkcje (Kalkulator, Konflikty, Dziennik, Zadania) pozostają dostępne
  // z poziomu odpowiednich zakładek sprawy.
  const _origEnsureBridge = ensureClaudeBridge;
  ensureClaudeBridge = function(){
    _origEnsureBridge();
    // Tak samo jak _origEnsureBridge — pokazujemy TYLKO w widoku sprawy
    try { if(typeof IN_CASE_VIEW === 'undefined' || !IN_CASE_VIEW) return; } catch(e){ return; }
    const hdr = document.getElementById('cv-hdr');
    if(!hdr) return;
    // Usuń ewentualne pozostałe paski z bundle cache (kompatybilność wsteczna)
    hdr.querySelectorAll('.tools-bar-extra, .term-kalk-btn').forEach(el => {
      try { el.remove(); } catch(_){ window.__danacoUsterka && window.__danacoUsterka(_, 'hub-crm.js:2712'); }
    });
    // No-op — nie dodajemy nowego paska. Nagłówek sprawy ma już 5 przycisków szablonów (renderCaseViewHeader).
  };

  // ═════════════════════════════════════════════════════════════
  //  TOGGLE ★ KLUCZOWY — dla dokumentów w sprawie
  //  Klika gwiazdkę przy dokumencie → patch do vault.cases[].dokumenty[].kluczowy
  // ═════════════════════════════════════════════════════════════
  window.crmToggleKluczowy = async function(docId, ev){
    if(ev){ ev.stopPropagation(); ev.preventDefault(); }
    const c = getCurrentCase(); const vc = getCurrentVaultCase();
    if(!c || !vc){ toast('Wybierz sprawę','warn'); return; }
    const docs = (vc.dokumenty||[]).map(d => d.id===docId ? Object.assign({}, d, {kluczowy: !d.kluczowy}) : d);
    const r = await apiMerge(c.id, {dokumenty: docs});
    if(r){
      // Zaktualizuj też lokalny DOCS (działa w pamięci frontendu)
      try {
        if(typeof DOCS !== 'undefined'){
          const d = DOCS.find(x=>x.id===docId);
          if(d) d.kluczowy = !d.kluczowy;
        }
      } catch(e){ window.__danacoUsterka && window.__danacoUsterka(e, 'hub-crm.js:2734'); }
      await reloadVault();
      try { if(typeof renderAkta === 'function') renderAkta(); } catch(e){ window.__danacoUsterka && window.__danacoUsterka(e, 'hub-crm.js:2736'); }
      toast('Oznaczenie zapisane','ok');
    }
  };

  // Dorzucam gwiazdkę do renderAkta przez post-process MutationObserver
  // (alternatywnie można było nadpisać renderAkta — ale to mniej inwazyjne)
  (function attachStarToggle(){
    function inject(){
      const container = document.getElementById('doc-list-container');
      if(!container) return;
      container.querySelectorAll('.doc-item').forEach(item=>{
        if(item.querySelector('.doc-star')) return;
        const onclick = item.getAttribute('onclick') || '';
        const m = /openViewer\('([^']+)'\)/.exec(onclick);
        if(!m) return;
        const docId = m[1];
        const isKluczowy = !!(typeof DOCS !== 'undefined' && DOCS.find(d=>d.id===docId && d.kluczowy));
        const star = document.createElement('button');
        star.className = 'doc-star';
        star.title = isKluczowy ? 'Odznacz jako kluczowy' : 'Oznacz jako kluczowy ★';
        star.innerHTML = isKluczowy ? '★' : '☆';
        star.style.cssText = 'position:absolute;top:10px;right:14px;background:none;border:none;cursor:pointer;font-size:var(--dn-fs-xl);line-height:1;color:'+(isKluczowy?'var(--gold-dark)':'var(--text-4)')+';padding:4px 6px;border-radius:var(--dn-r-xs);z-index:calc(var(--dn-warstwa-tresc) + 4)';
        star.onmouseover = ()=>{ star.style.background='var(--gold-ghost)'; };
        star.onmouseout = ()=>{ star.style.background='none'; };
        star.onclick = (ev)=>crmToggleKluczowy(docId, ev);
        // Pozycjonowanie — kontener musi być relative
        if(getComputedStyle(item).position === 'static') item.style.position = 'relative';
        item.appendChild(star);
      });
    }
    // Hook na renderAkta
    function hookAkta(){
      if(typeof window.renderAkta !== 'function'){ setTimeout(hookAkta, 300); return; }
      if(window.renderAkta.__crmStarHooked) return;
      const _orig = window.renderAkta;
      window.renderAkta = function(){
        const r = _orig.apply(this, arguments);
        try { setTimeout(inject, 40); } catch(e){ window.__danacoUsterka && window.__danacoUsterka(e, 'hub-crm.js:2774'); }
        return r;
      };
      window.renderAkta.__crmStarHooked = true;
      setTimeout(inject, 100);
    }
    hookAkta();
  })();

  // Eksport na window — pozwala hub-protokol.js / hub-watki.js wywołać ensureClaudeBridge
  // po każdym renderCaseViewHeader (który nadpisuje cv-hdr.innerHTML kasując pasek).
  try { window.ensureClaudeBridge = ensureClaudeBridge; } catch(e){ window.__danacoUsterka && window.__danacoUsterka(e, 'hub-crm.js:2785'); }

  // ═════════════════════════════════════════════════════════════
  //  OUTBOX — auto-detekcja artefaktów Claude w folderze Pobrane
  // ═════════════════════════════════════════════════════════════
  // Serwer skanuje OUTBOX_DIR (domyślnie ~/Downloads / "Pobrane") za plikami
  // .md/.markdown/.txt/.json. UI cyklicznie odpytuje i pokazuje "nowe artefakty"
  // jako pasek w nagłówku sprawy. Klik → modal z listą → import.
  //
  // Stan: localStorage('danaco_outbox_seen') = epoch ostatniego "widzianego" pliku.
  // "Nowe" = wszystkie z mtime > seen.

  function getOutboxSeen(){
    try { return Number(localStorage.getItem('danaco_outbox_seen')) || 0; } catch(_){ return 0; }
  }
  function setOutboxSeen(epoch){
    try { localStorage.setItem('danaco_outbox_seen', String(epoch)); } catch(_){ window.__danacoUsterka && window.__danacoUsterka(_, 'hub-crm.js:2801'); }
  }

  async function fetchOutboxList(){
    try {
      const r = await fetch(API + '/api/outbox/list', {cache:'no-store'});
      if(!r.ok) return null;
      return await r.json();
    } catch(e){ return null; }
  }

  async function fetchOutboxFile(name){
    try {
      const r = await fetch(API + '/api/outbox/read?file=' + encodeURIComponent(name), {cache:'no-store'});
      if(!r.ok){ toast('Błąd odczytu '+name+': HTTP '+r.status,'warn'); return null; }
      return await r.json();
    } catch(e){ toast('Błąd: '+e.message,'warn'); return null; }
  }

  // Pasek "N nowych artefaktów Claude" w nagłówku sprawy.
  // Pokazujemy go TYLKO w widoku konkretnej sprawy (IN_CASE_VIEW===true).
  // Poza widokiem sprawy badge zaśmiecał #cv-hdr i tworzył pusty pasek nad każdą globalną sekcją.
  async function refreshOutboxBadge(){
    if(!LIVE) return;
    const hdr = document.getElementById('cv-hdr');
    if(!hdr) return;
    // Poza widokiem sprawy — usuń badge z DOM, żeby cv-hdr pozostał pusty (display:none przez :empty).
    if(typeof window.IN_CASE_VIEW === 'undefined' || !window.IN_CASE_VIEW){
      const old = document.getElementById('outbox-badge');
      if(old) old.remove();
      return;
    }
    const data = await fetchOutboxList();
    if(!data || !data.files) return;
    const seen = getOutboxSeen();
    // "Świeże" = wszystko, czego nie widzieliśmy (mtime > seen) ORAZ co wygląda jak artefakt Claude
    const fresh = data.files.filter(f => f.mtime_epoch > seen);
    const claudeHints = fresh.filter(f => f.hint_claude || /^(danaco|sprawa|analiza|strategia|brief|audyt|compas|ratio|pismo)/i.test(f.name));

    let badge = document.getElementById('outbox-badge');
    if(!badge){
      badge = document.createElement('div');
      badge.id = 'outbox-badge';
      badge.style.cssText = 'margin-top:8px;padding:10px 14px;background:linear-gradient(135deg,rgba(74,122,96,0.16),rgba(74,122,96,0.04));border:1px solid rgba(74,122,96,0.35);border-radius:var(--dn-r-sm);cursor:pointer;display:none;align-items:center;gap:10px;font:500 var(--dn-fs-base)/1.4 system-ui;color:var(--text)';
      badge.onclick = openOutboxModal;
      hdr.appendChild(badge);
    }
    if(claudeHints.length){
      badge.style.display = 'flex';
      const last = claudeHints[0];
      const dt = last.mtime ? last.mtime.slice(0,16).replace('T',' ') : '';
      badge.innerHTML = `
        <span style="display:inline-flex;align-items:center;color:var(--green,#4a7a60)"><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" y1="15" x2="12" y2="3"/></svg></span>
        <div style="flex:1">
          <div style="font-weight:700;color:var(--green,#4a7a60)">${claudeHints.length} ${claudeHints.length===1?'nowy artefakt':'nowych artefaktów'} z Claude.ai</div>
          <div style="font:400 var(--dn-fs-xs) system-ui;color:var(--text-3);margin-top:2px">Ostatni: <code>${esc(last.name)}</code> · ${esc(dt)}</div>
        </div>
        <span class="btn gold sm" style="pointer-events:none">Pokaż i zaimportuj →</span>`;
    } else if(fresh.length){
      // Są nowe pliki, ale żaden nie wygląda na artefakt Claude — pokaż dyskretnie
      badge.style.display = 'flex';
      badge.style.background = 'rgba(150,150,150,0.05)';
      badge.style.borderColor = 'var(--border)';
      badge.innerHTML = `
        <span style="display:inline-flex;align-items:center;color:var(--text-3)"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M22 19a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5l2 3h9a2 2 0 0 1 2 2z"/></svg></span>
        <div style="flex:1;font:400 var(--dn-fs-sm) system-ui;color:var(--text-3)">${fresh.length} nowych plików w Pobrane (możesz przejrzeć — kliknij)</div>
        <span class="btn ghost sm" style="pointer-events:none">Pokaż listę</span>`;
    } else {
      badge.style.display = 'none';
    }
  }

  // Modal listy artefaktów
  function openOutboxModal(){
    const c = getCurrentCase();
    if(!c){ toast('Wybierz najpierw sprawę','warn'); return; }
    fetchOutboxList().then(data => {
      if(!data){ toast('Nie można pobrać listy plików','warn'); return; }
      let m = document.getElementById('crm-outbox-modal');
      if(m) m.remove();
      m = document.createElement('div');
      m.id = 'crm-outbox-modal';
      m.style.cssText = 'position:fixed;inset:0;background:rgba(0,0,0,0.55);z-index:calc(var(--dn-warstwa-powiadomienie) + 5);display:flex;align-items:center;justify-content:center;padding:20px';
      document.body.appendChild(m);
      const files = data.files || [];
      const seen = getOutboxSeen();
      const rows = files.map(f => {
        const isFresh = f.mtime_epoch > seen;
        const isClaude = f.hint_claude || /^(danaco|sprawa|analiza|strategia|brief|audyt|compas|ratio|pismo)/i.test(f.name);
        const freshMark = isFresh ? '<span style="color:var(--green,#4a7a60);font-weight:700">● NOWY</span>' : '';
        const claudeMark = isClaude ? '<span style="font-size:var(--dn-fs-xs);color:var(--gold-dark);font-weight:600;text-transform:uppercase;letter-spacing:0.04em">Claude</span>' : '';
        const dt = (f.mtime||'').slice(0,16).replace('T',' ');
        return `<div style="padding:12px 14px;border-bottom:1px solid var(--border-subtle);display:flex;gap:12px;align-items:flex-start">
          <div style="flex:1;min-width:0">
            <div style="display:flex;gap:8px;align-items:center;margin-bottom:4px">
              <code style="font:500 var(--dn-fs-base) JetBrains Mono,monospace;color:var(--text)">${esc(f.name)}</code>
              ${freshMark}
              ${claudeMark}
            </div>
            <div style="font:400 var(--dn-fs-xs) system-ui;color:var(--text-3)">${esc(dt)} · ${esc(String(f.size_kb))} KB · ${esc(f.ext)}</div>
            ${f.preview ? '<div style="margin-top:6px;padding:8px;background:var(--surface,#f7f5f0);border-radius:var(--dn-r-xs);font:400 var(--dn-fs-xs) JetBrains Mono,monospace;color:var(--text-2);white-space:pre-wrap;max-height:60px;overflow:hidden">'+esc(f.preview.slice(0,200))+(f.preview.length>200?'…':'')+'</div>' : ''}
          </div>
          <button class="btn gold sm" onclick="crmImportOutboxFile('${jsA(f.name)}')" style="display:inline-flex;align-items:center;gap:4px"><svg viewBox="0 0 24 24" width="12" height="12" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" y1="15" x2="12" y2="3"/></svg>Importuj do sprawy</button>
        </div>`;
      }).join('');
      m.innerHTML = `
        <div class="crm-modal-card" style="max-width:920px;width:100%;max-height:92vh;display:flex;flex-direction:column">
          <div class="crm-modal-h">
            <h3>Artefakty Claude z folderu Pobrane</h3>
            <button class="crm-modal-x" onclick="document.getElementById('crm-outbox-modal').remove()">✕</button>
          </div>
          <div class="crm-modal-body" style="flex:1;overflow:auto">
            <div style="padding:10px 14px;background:rgba(74,122,96,0.10);border-left:3px solid var(--green,#4a7a60);border-radius:var(--dn-r-xs);margin-bottom:14px;font:400 var(--dn-fs-base)/1.5 system-ui">
              <strong>Jak to działa:</strong> w Claude.ai poproś o odpowiedź jako <strong>artefakt typu markdown</strong>.
              Po wygenerowaniu kliknij przycisk pobierania w panelu artefaktu Claude (zazwyczaj ikona ).
              Plik trafi do <code>${esc(data.dir||'')}</code>. Tu pojawi się w sekundę.
              <br><br>Kliknij <strong>„Importuj do sprawy"</strong> przy konkretnym pliku — zostanie sparsowany i wpisany do aktualnie wybranej sprawy <code>${esc(c.sygnatura||c.folder)}</code>.
            </div>
            <div style="display:flex;gap:10px;margin-bottom:12px;align-items:center;flex-wrap:wrap">
              <button class="btn ghost sm" onclick="document.getElementById('crm-outbox-modal').remove();openOutboxModal()" style="display:inline-flex;align-items:center;gap:4px"><svg viewBox="0 0 24 24" width="12" height="12" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="23 4 23 10 17 10"/><polyline points="1 20 1 14 7 14"/><path d="M3.51 9a9 9 0 0 1 14.85-3.36L23 10M1 14l4.64 4.36A9 9 0 0 0 20.49 15"/></svg>Odśwież listę</button>
              <input type="file" id="crm-file-picker" accept=".md,.markdown,.txt,.json" style="display:none">
              <button class="btn ghost sm" onclick="document.getElementById('crm-file-picker').click()">Wybierz plik z dysku</button>
              <button class="btn ghost sm" onclick="crmMarkOutboxSeen()">✓ Oznacz wszystkie jako widziane</button>
              <span style="margin-left:auto;font:400 var(--dn-fs-sm) system-ui;color:var(--text-3)">${files.length} ${files.length===1?'plik':'plików'} w folderze</span>
            </div>
            ${files.length ? rows : '<div class="crm-empty">Brak plików .md/.txt/.json w folderze <code>'+esc(data.dir||'')+'</code></div>'}
          </div>
          <div class="crm-modal-foot">
            <button class="btn ghost" onclick="document.getElementById('crm-outbox-modal').remove()">Zamknij</button>
          </div>
        </div>`;
      m.style.display = 'flex';
      // File picker handler (alternatywny tryb)
      const picker = document.getElementById('crm-file-picker');
      if(picker){
        picker.onchange = async (ev) => {
          const f = ev.target.files && ev.target.files[0];
          if(!f) return;
          const text = await f.text();
          const parsed = parseClaudeResponse(text);
          const cnt = Object.keys(parsed.sections).length;
          if(cnt === 0){
            // Fallback save-as-note też tu działa
            if(confirm('Plik nie zawiera rozpoznawalnych sekcji. Zapisać jako notatkę sprawy?')){
              await applyParsedToCase(c.id, parsed, text);
              toast('Zapisano jako notatkę','ok');
              await reloadVault(); renderKartaSprawy();
              m.remove();
            }
            return;
          }
          if(confirm(`Wykryto ${cnt} sekcji w pliku ${f.name}. Zaimportować do sprawy ${c.sygnatura||c.folder}?`)){
            await applyParsedToCase(c.id, parsed, text);
            toast(`Zaimportowano ${cnt} sekcji z ${f.name}`,'ok');
            await reloadVault(); renderKartaSprawy();
            m.remove();
          }
        };
      }
    });
  }

  window.crmImportOutboxFile = async function(filename){
    const c = getCurrentCase();
    if(!c){ toast('Wybierz sprawę','warn'); return; }
    const data = await fetchOutboxFile(filename);
    if(!data || !data.content){ toast('Nie można odczytać pliku','warn'); return; }
    const parsed = parseClaudeResponse(data.content);
    const cnt = Object.keys(parsed.sections).length;
    if(cnt === 0){
      if(!confirm('Plik nie zawiera rozpoznawalnych sekcji ## NAZWA. Zapisać całość jako notatkę sprawy?')) return;
    } else {
      if(!confirm(`Wykryto ${cnt} sekcji w ${filename}. Zaimportować do sprawy ${c.sygnatura||c.folder}?`)) return;
    }
    const r = await applyParsedToCase(c.id, parsed, data.content);
    if(r){
      toast(`✓ Zaimportowano: ${r.applied.join(', ')}`,'ok');
      // Oznacz plik jako widziany
      const list = await fetchOutboxList();
      if(list && list.files){
        const f = list.files.find(x => x.name === filename);
        if(f) setOutboxSeen(f.mtime_epoch);
      }
      const m = document.getElementById('crm-outbox-modal');
      if(m) m.remove();
      await reloadVault();
      renderKartaSprawy();
      refreshOutboxBadge();
    }
  };

  window.crmMarkOutboxSeen = async function(){
    const data = await fetchOutboxList();
    if(data && data.files && data.files.length){
      setOutboxSeen(data.files[0].mtime_epoch);  // najnowszy
      toast('Oznaczono jako widziane','ok');
      refreshOutboxBadge();
      const m = document.getElementById('crm-outbox-modal');
      if(m) m.remove();
    }
  };

  // Auto-polling co 20s gdy LIVE i widoczna karta sprawy
  if(LIVE){
    setInterval(refreshOutboxBadge, 20000);
    // Pierwszy fetch po 2s (żeby załadowała się reszta UI)
    setTimeout(refreshOutboxBadge, 2000);
    // Odśwież badge po każdym wejściu w sprawę
    document.addEventListener('click', (e)=>{
      const t = e.target && e.target.closest && e.target.closest('[onclick*="openCase"]');
      if(t) setTimeout(refreshOutboxBadge, 500);
    });
  }
  try {
    window.openOutboxModal = openOutboxModal;
    window.refreshOutboxBadge = refreshOutboxBadge;
  } catch(_){ window.__danacoUsterka && window.__danacoUsterka(_, 'hub-crm.js:3017'); }

  // ═════════════════════════════════════════════════════════════
  //  DRAG & DROP — import pliku .md z odpowiedzią Claude.ai
  // ═════════════════════════════════════════════════════════════
  // Globalny overlay pokazujący się gdy użytkownik przeciąga plik .md/.txt nad aplikacją.
  // Po upuszczeniu plik trafia do parsera applyParsedToCase i automatycznie aktualizuje vault.
  (function initDragDropMD(){
    let dragDepth = 0;
    let overlay = null;

    function ensureOverlay(){
      if(overlay) return overlay;
      overlay = document.createElement('div');
      overlay.id = 'md-drop-overlay';
      overlay.style.cssText = 'position:fixed;inset:0;z-index:calc(var(--dn-warstwa-powiadomienie) + 4);background:rgba(13,13,13,0.88);display:none;align-items:center;justify-content:center;pointer-events:none;backdrop-filter:blur(4px)';
      overlay.innerHTML = `
        <div style="border:3px dashed var(--gold,#aa8748);border-radius:var(--dn-r-lg);padding:60px 80px;background:rgba(170,135,72,0.08);text-align:center;max-width:560px">
          <div style="margin-bottom:18px;line-height:1;display:flex;justify-content:center"><svg viewBox="0 0 24 24" width="56" height="56" fill="none" stroke="var(--gold,#aa8748)" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" y1="15" x2="12" y2="3"/></svg></div>
          <div style="font:700 var(--dn-fs-xl)/1.3 var(--ff-s,Georgia);color:var(--gold,#aa8748);margin-bottom:10px">Upuść plik .md tutaj</div>
          <div style="font:400 var(--dn-fs-base)/1.6 system-ui;color:var(--text-2)">Odpowiedź z Claude.ai zostanie automatycznie sparsowana i wpisana do vault aktualnej sprawy.</div>
          <div style="font:400 var(--dn-fs-sm) system-ui;color:var(--text-4);margin-top:14px">Akceptowane formaty: <code>.md</code> · <code>.txt</code> · <code>.markdown</code></div>
        </div>`;
      document.body.appendChild(overlay);
      return overlay;
    }

    function showOverlay(){
      ensureOverlay().style.display = 'flex';
    }
    function hideOverlay(){
      if(overlay) overlay.style.display = 'none';
      dragDepth = 0;
    }
    // ESCAPE + auto-hide fail-safe: jeśli overlay się "zaklinuje" (dragenter bez dragleave —
    // częsty bug przeglądarek), Escape go zamknie. Auto-hide po 5s bezczynności od ostatniego
    // dragover. Defensive bo overlay (mimo pointer-events:none) zaklinowany blokuje user'a wizualnie.
    let lastDragOver = 0;
    setInterval(()=>{
      if(overlay && overlay.style.display === 'flex' && lastDragOver && (Date.now()-lastDragOver) > 5000){
        hideOverlay();
      }
    }, 1000);
    document.addEventListener('keydown', (e)=>{
      if(e.key==='Escape' && overlay && overlay.style.display === 'flex') hideOverlay();
    });

    function hasFiles(e){
      if(!e.dataTransfer) return false;
      const types = Array.from(e.dataTransfer.types||[]);
      return types.includes('Files');
    }

    window.addEventListener('dragenter', (e)=>{
      if(!hasFiles(e)) return;
      e.preventDefault();
      dragDepth++;
      if(dragDepth===1) showOverlay();
    }, true);

    window.addEventListener('dragover', (e)=>{
      if(!hasFiles(e)) return;
      e.preventDefault();
      e.dataTransfer.dropEffect = 'copy';
      lastDragOver = Date.now();
    }, true);

    window.addEventListener('dragleave', (e)=>{
      if(!hasFiles(e)) return;
      dragDepth = Math.max(0, dragDepth-1);
      if(dragDepth===0) hideOverlay();
    }, true);

    window.addEventListener('drop', async (e)=>{
      if(!hasFiles(e)) return;
      e.preventDefault();
      hideOverlay();
      const files = Array.from(e.dataTransfer.files||[]);
      const md = files.find(f=>/\.(md|markdown|txt)$/i.test(f.name));
      if(!md){
        toast('Plik musi być .md / .markdown / .txt','warn');
        return;
      }
      const c = getCurrentCase();
      if(!c){
        toast('Wybierz najpierw sprawę (przed importem)','warn');
        return;
      }
      try {
        const text = await md.text();
        const parsed = parseClaudeResponse(text);
        const cnt = Object.keys(parsed.sections||{}).length;
        if(cnt===0){
          toast('Plik nie zawiera sekcji `## NAZWA` — sprawdź format odpowiedzi Claude','warn');
          return;
        }
        // Otwórz modal importu z wstrzykniętym tekstem (operator może podejrzeć przed zatwierdzeniem)
        window.openImportModal();
        setTimeout(()=>{
          const ta = document.getElementById('imp-input');
          if(ta){
            ta.value = text;
            document.getElementById('imp-status').textContent = 'Wczytano '+md.name+' ('+text.length+' znaków)';
            // Automatycznie parsuj — gotowe do akceptacji
            document.getElementById('imp-parse').click();
          }
        }, 100);
        toast('Wczytano '+md.name+' · '+cnt+' sekcji do importu','ok');
      } catch(err){
        toast('Błąd odczytu pliku: '+err.message,'warn');
      }
    }, true);
  })();

  // ═════════════════════════════════════════════════════════════
  //  MODUŁ POWIADOMIEŃ — przypomnienia z todo + notatki_sprawy
  //
  //  Skanuje vault.cases[].todo[*].przypomnienie oraz
  //  vault.cases[].notatki_sprawy[*].przypomnienie. Pokazuje:
  //  1. Toast przy starcie aplikacji (z linkiem do sprawy)
  //  2. Liczbę aktywnych przypomnień obok ikony „Pulpit" w sidebarze (CSS dymek)
  //
  //  Reguła: przypomnienie aktywne jeśli przypomnienie <= dziś i (todo: niezakończone).
  //  Zapamiętujemy ostatnio pokazane w localStorage żeby nie spamować.
  // ═════════════════════════════════════════════════════════════
  function zbierzAktywnePowiadomienia(){
    const all = window.__VAULT_BY_FOLDER ? Object.values(window.__VAULT_BY_FOLDER) : [];
    const dzis = todayISO();
    const aktywne = [];
    for(const cc of all){
      const sygn = cc.sygnatura || cc.folder || '?';
      const caseId = cc.id || cc.folder;
      for(const t of (cc.todo || [])){
        if(t.zakonczone) continue;
        if(t.przypomnienie && t.przypomnienie <= dzis){
          aktywne.push({
            typ: 'zarzadzenie',
            tytul: t.tytul || (t.tresc||'(brak treści)').slice(0,60),
            sygn, caseId,
            data: t.przypomnienie,
            deadline: t.deadline || '',
            id: t.id,
          });
        }
      }
      for(const n of (cc.notatki_sprawy || [])){
        if(n.przypomnienie && n.przypomnienie <= dzis){
          aktywne.push({
            typ: 'notatka',
            tytul: n.tytul || (n.tresc||'(brak treści)').slice(0,60),
            sygn, caseId,
            data: n.przypomnienie,
            id: n.id,
          });
        }
      }
    }
    return aktywne;
  }

  window.crmSkanujPowiadomienia = function(){
    const aktywne = zbierzAktywnePowiadomienia();
    // Dymek liczby — może go zaktualizować inny moduł, ale my piszemy do dedykowanego DOM
    let bell = document.getElementById('crm-bell-badge');
    if(!bell){
      bell = document.createElement('div');
      bell.id = 'crm-bell-badge';
      bell.style.cssText = 'position:fixed;bottom:18px;right:18px;z-index:calc(var(--dn-warstwa-okno) + 8);display:flex;align-items:center;gap:10px;padding:10px 16px;background:var(--card);border:1px solid var(--gold-dark);border-radius:var(--dn-r-xl);box-shadow:0 4px 16px rgba(0,0,0,0.12);cursor:pointer;font:500 var(--dn-fs-base) Inter,system-ui;color:var(--text);transition: background-color 0.2s, border-color 0.2s, color 0.2s, box-shadow 0.2s, opacity 0.2s, transform 0.2s, filter 0.2s';
      bell.onclick = () => crmPokazPowiadomienia();
      bell.onmouseover = () => { bell.style.transform = 'translateY(-2px)'; bell.style.boxShadow = '0 8px 24px rgba(170,135,72,0.30)'; };
      bell.onmouseout = () => { bell.style.transform = ''; bell.style.boxShadow = '0 4px 16px rgba(0,0,0,0.12)'; };
      document.body.appendChild(bell);
    }
    if(!aktywne.length){
      bell.style.display = 'none';
      return;
    }
    bell.style.display = 'flex';
    bell.innerHTML = `<svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" style="margin-right:4px;vertical-align:-2px"><path d="M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9"/><path d="M13.73 21a2 2 0 0 1-3.46 0"/></svg><strong>${aktywne.length}</strong> ${aktywne.length===1?'przypomnienie':'przypomnień'}`;
    // Toast tylko raz na dzień
    const lastKey = 'danaco_pow_last_toast';
    const last = localStorage.getItem(lastKey);
    if(last !== todayISO()){
      toast(`Aktywnych przypomnień: ${aktywne.length} — kliknij dymek w prawym dolnym rogu`, 'warn');
      try { localStorage.setItem(lastKey, todayISO()); } catch(e){ window.__danacoUsterka && window.__danacoUsterka(e, 'hub-crm.js:3201'); }
    }
  };

  window.crmPokazPowiadomienia = function(){
    const aktywne = zbierzAktywnePowiadomienia();
    const existing = document.getElementById('crm-pow-modal');
    if(existing) existing.remove();
    const m = document.createElement('div');
    m.id = 'crm-pow-modal';
    m.style.cssText = 'position:fixed;inset:0;background:rgba(12,31,20,0.45);z-index:var(--dn-warstwa-dymek);display:flex;align-items:center;justify-content:center;padding:24px';
    m.onclick = (ev) => { if(ev.target === m) m.remove(); };
    m.innerHTML = `
      <div style="background:var(--card);border-radius:var(--dn-r-lg);max-width:680px;width:100%;max-height:80vh;overflow:hidden;display:flex;flex-direction:column">
        <div style="padding:18px 22px;border-bottom:1px solid var(--border-subtle);display:flex;justify-content:space-between;align-items:center">
          <h3 style="margin:0;font:500 var(--dn-fs-lg) 'Cormorant Garamond',Georgia,serif;display:flex;align-items:center;gap:8px"><svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9"/><path d="M13.73 21a2 2 0 0 1-3.46 0"/></svg>Aktywne przypomnienia (${aktywne.length})</h3>
          <button onclick="document.getElementById('crm-pow-modal').remove()" style="background:transparent;border:none;font-size:var(--dn-fs-xl);cursor:pointer;color:var(--text-3);width:32px;height:32px;border-radius:var(--dn-r-xs)">✕</button>
        </div>
        <div style="overflow-y:auto;padding:14px 22px;flex:1">
          ${aktywne.length ? aktywne.map(a => `
            <div style="padding:12px 14px;border:1px solid var(--border);border-radius:var(--dn-r-sm);margin-bottom:10px;cursor:pointer;transition: background-color 0.15s, border-color 0.15s, color 0.15s, box-shadow 0.15s, opacity 0.15s, transform 0.15s, filter 0.15s" onmouseover="this.style.background='var(--hover)';this.style.borderColor='var(--gold)'" onmouseout="this.style.background='';this.style.borderColor='var(--border)'" onclick="document.getElementById('crm-pow-modal').remove();if(typeof openCase==='function')openCase('${jsA(a.caseId)}');setTimeout(()=>switchCaseTab('${a.typ==='zarzadzenie'?'todo-sprawy':'notatki-sprawy'}'),300)">
              <div style="display:flex;align-items:center;gap:10px;margin-bottom:6px">
                <span style="font-size:var(--dn-fs-lg)">${a.typ==='zarzadzenie'?'':'✎'}</span>
                <strong style="flex:1">${esc(a.tytul)}</strong>
                <span class="mono" style="display:inline-flex;align-items:center;gap:3px;font-size:var(--dn-fs-xs);color:var(--gold-dark)"><svg viewBox="0 0 24 24" width="10" height="10" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9"/><path d="M13.73 21a2 2 0 0 1-3.46 0"/></svg>${esc(a.data)}</span>
              </div>
              <div style="font:400 var(--dn-fs-sm) system-ui;color:var(--text-3)">
                ${a.typ==='zarzadzenie'?'Zarządzenie':'Notatka'} · sprawa <strong>${esc(a.sygn)}</strong>${a.deadline?' · termin '+esc(a.deadline):''}
              </div>
            </div>
          `).join('') : '<div style="padding:32px;text-align:center;color:var(--text-4)">Brak aktywnych przypomnień.</div>'}
        </div>
        <div style="padding:12px 22px;background:var(--surface);border-top:1px solid var(--border-subtle);text-align:right">
          <button onclick="document.getElementById('crm-pow-modal').remove()" class="btn ghost sm">Zamknij</button>
        </div>
      </div>`;
    document.body.appendChild(m);
  };

  // Eksport globalny — wymagany przez hub-casebody.redesign.js, hub-case-sections.js, hub-sprawa-akcje.js
  window.apiMerge = apiMerge;
  window.reloadVault = reloadVault;

  // Hook po reload vault— automatycznie odśwież dymek
  (function hookSkanPowiadomien(){
    let n = 0;
    const tick = setInterval(() => {
      n++;
      if(n > 30){ clearInterval(tick); return; }
      if(window.__VAULT_BY_FOLDER){
        clearInterval(tick);
        try { window.crmSkanujPowiadomienia(); } catch(e){ console.warn('[crm] skan pow', e); }
      }
    }, 600);
  })();

})();

/* ══════════════════════════════════════════════════════════════════════
   N5 · DANACO WOKANDA — widok portfelowy (Dok.2 §6.4 / MASTER §5 N5).
   ─────────────────────────────────────────────────────────────────────
   Jedna tabela spraw: Sygnatura | Strony | Etap | Najbliższy termin |
   Sygnał 🔴🟡🟢 | Stagnacja ⏳. Sort po dni_pozostalo (rosnąco), filtr
   aktywne. Klik wiersza → pulpit sprawy (openCase → pulpit-sprawy).
   Stagnacja = brak terminu + brak czynności > 30 dni (NP-1, próg 30 dni).
   Światła wg progów Dok.2 §6.1: dni ≤3 czerwony / ≤7 żółty / >7 zielony /
   brak terminu szary (⚪).
   ŹRÓDŁO DANYCH: GET /api/wokanda (autorytatywne, gdy serwer udostępnia —
   pole `dni_pozostalo`/`stagnacja` z `wokanda_zbierz`); gdy endpoint nie
   istnieje (404) — degraduje się łagodnie do realnego vault (CASES +
   __VAULT_BY_FOLDER), licząc to samo po stronie klienta. Zero mocków.
   ADDYTYWNE: osobny IIFE, nie rusza warstwy CRM ani innych rendererów.
   ══════════════════════════════════════════════════════════════════════ */
(function () {
  'use strict';
  const API = window.__DANACO_API_BASE__ || location.origin;
  const STAGNACJA_PROG = 30;   // NP-1 — próg dni bez czynności
  function esc(s){ return String(s==null?'':s).replace(/[&<>"']/g, c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c])); }

  // Filtr/sort — stan widoku (utrzymany między re-renderami w obrębie sesji).
  let _filtrAktywne = true;
  let _sortKier = 1;           // 1 rosnąco po dni_pozostalo (Dok.2 §6.4)

  /* ── dni między dziś (lokalna północ) a datą ISO ── */
  function dniDo(iso){ return window.__danacoData.dniDo(iso); }
  function fmtDate(iso){ return window.__danacoData.sformatuj(iso); }

  /* ── światło wg dni (Dok.2 §6.1) ── */
  function swiatlo(dni){
    if(dni == null) return { kol:'gray',  glyf:'⚪', cls:'wk-sig-gray'  };
    if(dni <= 3)    return { kol:'red',   glyf:'🔴', cls:'wk-sig-red'   };
    if(dni <= 7)    return { kol:'amber', glyf:'🟡', cls:'wk-sig-amber' };
    return            { kol:'green', glyf:'🟢', cls:'wk-sig-green' };
  }

  /* ── Czy sprawa archiwalna / nieaktywna (filtr „aktywne") ── */
  function archiwalna(c){
    try { if(typeof window.__isArchivedCase === 'function') return window.__isArchivedCase(c); } catch(e){ window.__danacoUsterka && window.__danacoUsterka(e, 'hub-crm.js:3307'); }
    const st = ((c && c._vault_raw && c._vault_raw.sprawa_dane && c._vault_raw.sprawa_dane.status_sprawy) || '').toLowerCase();
    return /archiw|zakon|zakoń/.test(st);
  }

  /* ── Data ostatniej czynności sprawy (z vault) — dla NP-1 stagnacja ── */
  function ostatniaCzynnoscISO(c){
    const vc = (c && c._vault_raw) || ((window.__VAULT_BY_FOLDER||{})[c && c.folder]) || {};
    const kandydaci = [];
    const push = d => { if(d && /^\d{4}-\d{2}-\d{2}/.test(String(d))) kandydaci.push(String(d).slice(0,10)); };
    push(vc.ostatnia_czynnosc); push(c && c.ostatnia_czynnosc);
    // chronologia / kalendarium — najświeższa pozycja z przeszłości
    const osie = [].concat(Array.isArray(vc.chronologia)?vc.chronologia:[], Array.isArray(vc.kalendarium)?vc.kalendarium:[]);
    osie.forEach(z => push(z && (z.data || z.date)));
    // data ostatniego syncu (meta) — czynność systemowa
    try { if(vc.meta && vc.meta.data_ostatniego_syncu) push(String(vc.meta.data_ostatniego_syncu).slice(0,10)); } catch(e){ window.__danacoUsterka && window.__danacoUsterka(e, 'hub-crm.js:3322'); }
    if(!kandydaci.length) return null;
    kandydaci.sort();                 // ISO sort → ostatni = najświeższy
    return kandydaci[kandydaci.length-1];
  }

  /* ── Najbliższy nadchodzący termin sprawy {iso, dni, label} ── */
  function najblizszyTermin(c){
    const vc = (c && c._vault_raw) || ((window.__VAULT_BY_FOLDER||{})[c && c.folder]) || {};
    let best = null;
    const rozwaz = (iso, label, swiatloPole, dniPole) => {
      if(!iso || !/^\d{4}-\d{2}-\d{2}/.test(String(iso))) return;
      const isoD = String(iso).slice(0,10);
      let d = (dniPole != null && !isNaN(dniPole)) ? Number(dniPole) : dniDo(isoD);
      if(d == null || d < 0) return;   // tylko nadchodzące
      if(!best || d < best.dni) best = { iso:isoD, dni:d, label:label||'', swiatlo:swiatloPole||null };
    };
    // (1) vault.terminy[] 2.2 — z polami dni_pozostalo / swiatlo gdy dostępne
    (Array.isArray(vc.terminy)?vc.terminy:[]).forEach(t => {
      if(!t) return;
      rozwaz(t.data || t.date, t.label || t.opis || t.rodzaj || 'Termin', t.swiatlo, t.dni_pozostalo);
    });
    // (2) top-level termin sprawy (modal edycji) — sentinel 2099 = brak
    if(c && c.termin && c.termin !== '2099-12-31') rozwaz(c.termin, c.termin_label || '', null, c.termin_dni);
    return best;
  }

  /* ── Zbuduj wiersze portfela z realnego vault (fallback gdy brak /api/wokanda) ── */
  function zbierzZVault(){
    let lista = [];
    try { if(typeof CASES !== 'undefined' && CASES.length) lista = CASES.slice(); } catch(e){ window.__danacoUsterka && window.__danacoUsterka(e, 'hub-crm.js:3352'); }
    if(!lista.length && window.__VAULT_BY_FOLDER){
      lista = Object.values(window.__VAULT_BY_FOLDER).map(vc => ({
        id: vc.id || vc.folder, folder: vc.folder, sygnatura: vc.sygnatura,
        klient: vc.klient, strona_przeciw: vc.strona_przeciw, etap: vc.etap,
        termin: vc.termin, termin_label: vc.termin_label, ostatnia_czynnosc: vc.ostatnia_czynnosc,
        _vault_raw: vc
      }));
    }
    return lista.map(c => {
      const term = najblizszyTermin(c);
      const dni = term ? term.dni : null;
      // NP-1: stagnacja = brak terminu nadchodzącego + brak czynności > prog dni
      let stagnacja = null;
      if(!term){
        const ost = ostatniaCzynnoscISO(c);
        const dOst = ost ? dniDo(ost) : null;     // ujemne = w przeszłości
        const odDni = (dOst != null) ? Math.abs(dOst) : null;
        if(odDni == null || odDni > STAGNACJA_PROG) stagnacja = odDni;  // brak czynności w ogóle → też stagnacja
      }
      const przeciw = c.strona_przeciw && !/nieustalon|^—/.test(c.strona_przeciw) ? c.strona_przeciw : '';
      return {
        case_id: c.id || c.folder, folder: c.folder,
        sygnatura: (c.sygnatura && c.sygnatura.indexOf('uzupe') < 0) ? c.sygnatura : (c.sygnatura || '—'),
        strony: (c.klient || '—') + (przeciw ? ' / ' + przeciw : ''),
        etap: c.etap && c.etap.indexOf('nieanal') < 0 ? c.etap : (c.etap || '—'),
        termin_iso: term ? term.iso : null,
        termin_label: term ? term.label : (c.termin_label || ''),
        dni_pozostalo: dni,
        stagnacja_dni: stagnacja,
        _arch: archiwalna(c)
      };
    });
  }

  /* ── Normalizacja wierszy z GET /api/wokanda (autorytatywne) ── */
  function znormalizujApi(items){
    return (Array.isArray(items)?items:[]).map(r => {
      const dni = (r.dni_pozostalo != null && !isNaN(r.dni_pozostalo)) ? Number(r.dni_pozostalo) : dniDo(r.termin_iso || r.najblizszy_termin || r.termin);
      let stagn = null;
      if(r.stagnacja != null && r.stagnacja !== false){
        stagn = (typeof r.stagnacja === 'number') ? r.stagnacja : (r.stagnacja_dni != null ? Number(r.stagnacja_dni) : true);
      }
      const klient = r.strony || r.klient || '—';
      const przeciw = r.strona_przeciw && !/nieustalon/.test(String(r.strona_przeciw)) ? r.strona_przeciw : '';
      return {
        case_id: r.case_id || r.id || r.folder, folder: r.folder || r.case_id,
        sygnatura: r.sygnatura || '—',
        strony: r.strony || (klient + (przeciw ? ' / ' + przeciw : '')),
        etap: r.etap || '—',
        termin_iso: r.termin_iso || r.najblizszy_termin || (r.termin && r.termin !== '2099-12-31' ? r.termin : null),
        termin_label: r.termin_label || '',
        dni_pozostalo: (dni != null && dni >= 0) ? dni : (dni != null ? dni : null),
        stagnacja_dni: stagn,
        _arch: (r.archiwalna === true) || /archiw|zakon/.test(String(r.status||'').toLowerCase())
      };
    });
  }

  function sortuj(rows){
    const r = rows.slice();
    r.sort((a,b) => {
      // brak terminu (null) na koniec niezależnie od kierunku
      const da = a.dni_pozostalo, db = b.dni_pozostalo;
      if(da == null && db == null) return 0;
      if(da == null) return 1;
      if(db == null) return -1;
      return (da - db) * _sortKier;
    });
    return r;
  }

  function injectCss(){
    if(document.getElementById('wokanda-css')) return;
    const s = document.createElement('style'); s.id = 'wokanda-css';
    s.textContent = `
      #wokanda-root .wk-toolbar{display:flex;align-items:center;gap:14px;flex-wrap:wrap;margin-bottom:16px;
        padding:12px 18px;background:var(--card);border:1px solid var(--border);border-radius:var(--dn-r-md);box-shadow:var(--sh-1)}
      #wokanda-root .wk-count{font:600 var(--dn-fs-base) var(--ff,Inter,system-ui);color:var(--text)}
      #wokanda-root .wk-count .num{color:var(--gold-dark);font-weight:700}
      #wokanda-root .wk-tgrp{display:flex;align-items:center;gap:8px;font:500 var(--dn-fs-sm) var(--ff,Inter,system-ui);color:var(--text-3)}
      #wokanda-root .wk-tgrp button{font:600 var(--dn-fs-sm) var(--ff,Inter,system-ui);padding:6px 12px;border-radius:var(--dn-r-sm);
        border:1px solid var(--border);background:var(--surface);color:var(--text-3);cursor:pointer;transition: background-color .12s, border-color .12s, color .12s, box-shadow .12s, opacity .12s, transform .12s, filter .12s}
      #wokanda-root .wk-tgrp button.active{background:var(--forest-2,#1a4d2e);color:#fff;border-color:var(--forest-2,#1a4d2e)}
      #wokanda-root .wk-src{margin-left:auto;font:400 var(--dn-fs-xs) var(--ff,Inter,system-ui);color:var(--text-4)}
      #wokanda-root .wk-tablewrap{background:var(--card);border:1px solid var(--border);border-radius:var(--dn-r-md);box-shadow:var(--sh-1);overflow:hidden}
      #wokanda-root table.wk-tab{width:100%;border-collapse:collapse;font:400 var(--dn-fs-base) var(--ff,Inter,system-ui)}
      #wokanda-root table.wk-tab thead th{text-align:left;font:600 var(--dn-fs-xs) var(--ff,Inter,system-ui);letter-spacing:.04em;
        text-transform:uppercase;color:var(--text-3);padding:12px 16px;border-bottom:1px solid var(--border);background:var(--surface);white-space:nowrap}
      #wokanda-root table.wk-tab thead th.wk-sortable{cursor:pointer;user-select:none}
      #wokanda-root table.wk-tab thead th .wk-arrow{margin-left:4px;color:var(--gold-dark)}
      #wokanda-root table.wk-tab tbody td{padding:13px 16px;border-bottom:1px solid var(--border-subtle);color:var(--text-2);vertical-align:middle}
      #wokanda-root table.wk-tab tbody tr{cursor:pointer;transition:background .12s}
      #wokanda-root table.wk-tab tbody tr:hover{background:var(--hover,rgba(150,118,42,.06))}
      #wokanda-root table.wk-tab tbody tr:last-child td{border-bottom:none}
      #wokanda-root .wk-sygn{font:600 var(--dn-fs-base) var(--ff,Inter,system-ui);color:var(--text)}
      #wokanda-root .wk-etap{font-size:var(--dn-fs-sm);color:var(--text-3)}
      #wokanda-root .wk-term-dni{font-size:var(--dn-fs-xs);color:var(--text-4);margin-left:6px}
      #wokanda-root .wk-sig{display:inline-flex;align-items:center;gap:6px;font-weight:600;font-size:var(--dn-fs-sm)}
      #wokanda-root .wk-sig .dot{width:11px;height:11px;border-radius:50%;display:inline-block}
      #wokanda-root .wk-sig-red   .dot{background:var(--red,#C03030)}
      #wokanda-root .wk-sig-amber .dot{background:var(--amber,#C9A227)}
      #wokanda-root .wk-sig-green .dot{background:var(--green,#2D6B4E)}
      #wokanda-root .wk-sig-gray  .dot{background:var(--text-ghost,#b9b4a8)}
      #wokanda-root .wk-stag{display:inline-flex;align-items:center;gap:5px;font:600 var(--dn-fs-sm) var(--ff,Inter,system-ui);
        color:var(--gold-dark);background:var(--gold-ghost,rgba(150,118,42,.08));padding:3px 9px;border-radius:var(--dn-r-xl)}
      #wokanda-root .wk-empty{padding:48px 24px;text-align:center;color:var(--text-4);font:400 var(--dn-fs-base) var(--ff,Inter,system-ui)}
    `;
    document.head.appendChild(s);
  }

  function rysuj(rows, zrodlo){
    const host = document.getElementById('wokanda-root');
    if(!host) return;
    injectCss();
    let widoczne = rows.filter(r => !_filtrAktywne || !r._arch);
    const total = widoczne.length;
    widoczne = sortuj(widoczne);
    const arrow = _sortKier === 1 ? '▲' : '▼';
    const wiersze = widoczne.map(r => {
      const sg = swiatlo(r.dni_pozostalo);
      // Sama liczba w kolumnie „najbliższy termin" nie mówi, czy termin jest
      // przed nami, czy minął — „-177" czytało się jako usterkę (K-09).
      const dniTxt = (r.dni_pozostalo != null) ? window.__danacoData.opisDni(r.dni_pozostalo) : '';
      const termTxt = r.termin_iso ? (fmtDate(r.termin_iso) + (dniTxt ? '<span class="wk-term-dni">(' + esc(dniTxt) + ')</span>' : '')) : '—';
      const stag = (r.stagnacja_dni === true) ? '<span class="wk-stag">⏳ stagnacja</span>'
                 : (r.stagnacja_dni != null) ? '<span class="wk-stag" title="Brak terminu i brak czynności (NP-1, próg ' + STAGNACJA_PROG + ' dni)">⏳ ' + esc(String(r.stagnacja_dni)) + ' dni</span>'
                 : '—';
      const ref = esc(r.case_id || r.folder || '');
      return '<tr data-cref="' + ref + '" title="Otwórz pulpit sprawy: ' + esc(r.sygnatura) + '">' +
        '<td><span class="wk-sygn">' + esc(r.sygnatura) + '</span></td>' +
        '<td>' + esc(r.strony) + '</td>' +
        '<td><span class="wk-etap">' + esc(r.etap) + '</span></td>' +
        '<td>' + termTxt + '</td>' +
        '<td><span class="wk-sig ' + sg.cls + '"><span class="dot"></span>' + sg.glyf + '</span></td>' +
        '<td>' + stag + '</td>' +
      '</tr>';
    }).join('');

    host.innerHTML =
      '<div class="wk-toolbar">' +
        '<div class="wk-count"><span class="num">' + total + '</span> ' + (total === 1 ? 'sprawa' : 'spraw') + (_filtrAktywne ? ' aktywnych' : '') + '</div>' +
        '<div class="wk-tgrp"><span>Filtr:</span>' +
          '<button data-f="akt" class="' + (_filtrAktywne ? 'active' : '') + '">aktywne</button>' +
          '<button data-f="all" class="' + (!_filtrAktywne ? 'active' : '') + '">wszystkie</button>' +
        '</div>' +
        '<div class="wk-tgrp"><span>Sort:</span>' +
          '<button data-s="dni" class="active">dni_pozostalo ' + arrow + '</button>' +
        '</div>' +
        '<span class="wk-src">źródło: ' + esc(zrodlo) + '</span>' +
      '</div>' +
      '<div class="wk-tablewrap">' +
        '<table class="wk-tab"><thead><tr>' +
          '<th>Sygnatura</th><th>Strony</th><th>Etap</th><th>Najbliższy termin</th>' +
          '<th>Sygnał</th><th class="wk-sortable" data-s="dni">Stagnacja</th>' +
        '</tr></thead><tbody>' +
          (wiersze || '<tr><td colspan="6" class="wk-empty">Brak spraw do wyświetlenia.</td></tr>') +
        '</tbody></table>' +
      '</div>';

    // Klik wiersza → pulpit sprawy. openCase() rozwiązuje sprawę po CASES.id,
    // więc gdy ref to folder (np. z /api/wokanda) — zamień na id z CASES.
    host.querySelectorAll('tbody tr[data-cref]').forEach(tr => {
      tr.addEventListener('click', () => {
        let ref = tr.getAttribute('data-cref');
        if(!ref) return;
        try {
          if(typeof CASES !== 'undefined' && !CASES.some(c => c.id === ref)){
            const byFolder = CASES.find(c => c.folder === ref);
            if(byFolder) ref = byFolder.id;
          }
        } catch(e){ window.__danacoUsterka && window.__danacoUsterka(e, 'hub-crm.js:3521'); }
        if(typeof window.openCase === 'function') window.openCase(ref);
        else if(typeof window.goTab === 'function') window.goTab('pulpit-sprawy');
      });
    });
    // Filtr / sort — przyciski
    host.querySelectorAll('.wk-tgrp button[data-f]').forEach(b => b.addEventListener('click', () => {
      _filtrAktywne = (b.getAttribute('data-f') === 'akt');
      window.renderWokanda();
    }));
    host.querySelectorAll('[data-s="dni"]').forEach(b => b.addEventListener('click', () => {
      _sortKier = -_sortKier;
      window.renderWokanda();
    }));
  }

  /* ── Render główny — fetch /api/wokanda, fallback vault ── */
  window.renderWokanda = async function(){
    const host = document.getElementById('wokanda-root');
    if(!host) return;
    if(!host.innerHTML.trim()) host.innerHTML = '<div class="wk-empty">Ładowanie portfela…</div>';
    let rows = null, zrodlo = 'vault (lokalnie)';
    try {
      const r = await fetch(API + '/api/wokanda', { cache: 'no-store' });
      if(r.ok){
        const j = await r.json();
        const items = Array.isArray(j) ? j : (j.sprawy || j.items || j.wokanda || j.rows || null);
        if(Array.isArray(items)){ rows = znormalizujApi(items); zrodlo = '/api/wokanda'; }
      }
    } catch(e){ /* endpoint nieobecny — degraduj do vault */ }
    if(!rows) rows = zbierzZVault();
    rysuj(rows, zrodlo);
  };

  // Hook routera: render przy wejściu w zakładkę „wokanda" (idempotentnie).
  (function hookRouter(){
    if(typeof window.goTab !== 'function'){ setTimeout(hookRouter, 300); return; }
    if(window.goTab.__wokandaHooked) return;
    const _g = window.goTab;
    window.goTab = function(t){
      const r = _g.apply(this, arguments);
      try { if(t === 'wokanda' && typeof window.renderWokanda === 'function') window.renderWokanda(); } catch(e){ console.warn('[wokanda] render', e); }
      return r;
    };
    window.goTab.__wokandaHooked = true;
  })();
})();
