
// ═══════════════════════ HELPERY ═══════════════════════
// Globalna funkcja escape — używana przez renderery sekcji per-sprawa
// (renderCaseViewHeader, openCaseEditModal, openSzablonModal).
function esc(s){
  return String(s==null?'':s).replace(/[&<>"]/g, c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));
}

// ═══════════════════════ DATA ═══════════════════════
const CASES = [
  {id:"II_K_1329-24",sygnatura:"II K 1329/24",sad:"SO Bielsko-Biała → SA Katowice",rodzaj:"Karna · oszustwo gospodarcze",strona:"Jan Kowalski (oskarżony)",strona_przeciw:"Prokuratura Rejonowa Cieszyn · ABC Sp. z o.o.",rola:"obrońca",utworzono:"2026-05-10",ostatnia_czynnosc:"2026-05-17",termin:"2026-05-26",termin_label:"Apelacja",termin_dni:8,termin_kategoria:"soon",status:"urgent",statusLabel:"Apelacja · 8 dni",wps:"287 500 zł",etap:"V · Apelacja"},
  {id:"I_C_247-25",sygnatura:"I C 247/25",sad:"SO Katowice · I Wydz. Cywilny",rodzaj:"Cywilna · pozew o zapłatę",strona:"Beta Sp. z o.o. (powód)",strona_przeciw:"DANACO Sp. z o.o. (pozwany)",rola:"pełnomocnik powoda",utworzono:"2025-11-04",ostatnia_czynnosc:"2026-05-12",termin:"2026-06-22",termin_label:"Rozprawa",termin_dni:35,termin_kategoria:"far",status:"active",statusLabel:"I instancja",wps:"150 000 zł",etap:"III · I instancja"},
  {id:"II_SA_Bk_89-26",sygnatura:"II SA/Bk 89/26",sad:"WSA Białystok",rodzaj:"Administracyjna · skarga WSA",strona:"Gamma Sp. z o.o. (skarżący)",strona_przeciw:"Naczelnik Urzędu Skarbowego",rola:"pełnomocnik skarżącego",utworzono:"2026-04-26",ostatnia_czynnosc:"2026-05-15",termin:"2026-06-02",termin_label:"Skarga WSA",termin_dni:15,termin_kategoria:"med",status:"waiting",statusLabel:"Wstępne · 15 dni",wps:"n/d",etap:"II · Wstępne"},
];
const DOCS=[
{id:"D-01",cat:"sad",ic:"PR",nazwa:"Postanowienie o przedstawieniu zarzutów",karty:"k. 12-14",data:"12.08.2024",org:"Prokuratura Rejonowa Cieszyn",kluczowy:false,streszczenie:"Prokuratura przedstawia zarzut z art. 286 § 1 KK w zw. z art. 294 § 1 KK — wyłudzenie 287.500 zł od ABC sp. z o.o.",uwaga:"Kluczowy element subiektywny — zamiar bezpośredni. Brak dowodu, że klient wiedział o braku możliwości w dacie umowy."},
{id:"D-02",cat:"przeciw",ic:"AO",nazwa:"Akt oskarżenia",karty:"k. 247-261",data:"04.11.2024",org:"Prokuratura Rejonowa Cieszyn",kluczowy:true,streszczenie:"Prokurator stawia zarzut z art. 286 § 1 KK w zw. z art. 294 § 1 KK. 7 świadków, 4 dokumenty księgowe, opinia biegłego.",uwaga:"Świadkowie 5 i 6 (kontrahenci klienta) potwierdzają regularność wcześniejszych kontraktów."},
{id:"D-03",cat:"przeciw",ic:"PR",nazwa:"Protokół przesłuchania — A. Nowak",karty:"k. 58-67",data:"18.09.2024",org:"świadek strony przeciwnej",kluczowy:true,streszczenie:"Zeznanie pierwsze (k. 62): „Zapewniał, że ma podpisaną umowę z dostawcą\". Drugie (k. 65): „Nie pamiętam dokładnie\".",uwaga:"★ NIEZGODNOŚĆ INTER DICTA — kluczowy materiał dekonstrukcyjny."},
{id:"D-04",cat:"wlasne",ic:"WY",nazwa:"Wyjaśnienia oskarżonego",karty:"k. 89-94",data:"22.09.2024",org:"klient",kluczowy:true,streszczenie:"Klient: w dacie umowy posiadał ofertę od Shenzhen Trading, wycofaną po podpisaniu z ABC z uwagi na zmianę cen surowca.",uwaga:"★ KLUCZOWE — potwierdzenie w D-10 (emaile) i D-11 (linia kredytowa)."},
{id:"D-05",cat:"bieg",ic:"OB",nazwa:"Opinia biegłego — dr A. Wiśniewski",karty:"k. 178-201",data:"15.10.2024",org:"biegły sądowy",kluczowy:true,streszczenie:"Biegły analizuje przepływy na koncie bieżącym. Wniosek: w dacie umowy spółka nie posiadała środków na realizację.",uwaga:"★ WADLIWA — biegły nie analizował linii kredytowej w mBanku. Wniosek o uzupełnienie oddalony (D-14)."},
{id:"D-06",cat:"sad",ic:"WY",nazwa:"Wyrok Sądu Okręgowego I instancji",karty:"k. 412-428",data:"22.04.2026",org:"SO Bielsko-Biała",kluczowy:true,streszczenie:"2 lata pozbawienia wolności z warunkowym zawieszeniem na 5 lat + obowiązek naprawienia szkody 287.500 zł.",uwaga:"★ ATAK ZARZUT I — uzasadnienie pomija analizę D-11 (k. 318) → naruszenie art. 410 + art. 7 KPK."},
{id:"D-07",cat:"wlasne",ic:"UM",nazwa:"Umowa nr 14/2024 z ABC sp. z o.o.",karty:"k. 15-22",data:"10.08.2024",org:"dokument umowny",kluczowy:false,streszczenie:"Umowa dostawy 30 jednostek towaru za 287.500 zł."},
{id:"D-08",cat:"wlasne",ic:"FV",nazwa:"Faktura VAT nr 187/2024",karty:"k. 23-24",data:"12.08.2024",org:"dokument księgowy",kluczowy:false,streszczenie:"Faktura sprzedażowa od klienta dla ABC sp. z o.o. na 287.500 zł brutto."},
{id:"D-09",cat:"wlasne",ic:"WB",nazwa:"Wyciąg bankowy klienta — sierpień 2024",karty:"k. 102-118",data:"30.08.2024",org:"dokument bankowy",kluczowy:false,streszczenie:"Saldo bieżące w sierpniu 2024. Wpływ od ABC 287.500 zł, przelewy wychodzące."},
{id:"D-10",cat:"wlasne",ic:"KE",nazwa:"Korespondencja email klient ↔ Shenzhen Trading",karty:"k. 130-145",data:"07-08.2024",org:"dokument korespondencyjny",kluczowy:true,streszczenie:"Sekwencja: oferta 25.07 → akceptacja 02.08 → wycofanie 16.08.2024 (po umowie z ABC).",uwaga:"★ KLUCZOWE — sekwencja czasowa udowadnia istnienie oferty w dacie umowy z ABC."},
{id:"D-11",cat:"wlasne",ic:"ZA",nazwa:"Zaświadczenie mBank o linii kredytowej PLN 500.000",karty:"k. 318-319",data:"14.08.2024",org:"bank",kluczowy:true,streszczenie:"Linia kredytowa odnawialna PLN 500.000, niewykorzystana, ważna do 31.12.2025.",uwaga:"★★★ DOWÓD CENTRALNY OBRONY — pominięte w uzasadnieniu wyroku I instancji."},
{id:"D-12",cat:"protok",ic:"PR",nazwa:"Protokół przesłuchania — P. Zalewski",karty:"k. 220-226",data:"16.06.2025",org:"świadek obrony",kluczowy:false,streszczenie:"Świadek potwierdza, że klient regularnie realizował wcześniejsze kontrakty (5 w 2023-2024)."},
{id:"D-13",cat:"protok",ic:"PR",nazwa:"Protokół przesłuchania — M. Lis",karty:"k. 227-234",data:"16.06.2025",org:"świadek",kluczowy:false,streszczenie:"Świadek (księgowa) opisuje stan finansowy, potwierdza wiedzę klienta o linii kredytowej.",uwaga:"⚠ KONFLIKT INTERESÓW — sprawdzić bazę klientów kancelarii (KEA § 22)."},
{id:"D-14",cat:"sad",ic:"PO",nazwa:"Postanowienie SO o oddaleniu wniosku dowodowego",karty:"k. 350-352",data:"16.06.2025",org:"SO Bielsko-Biała",kluczowy:true,streszczenie:"Sąd oddala wniosek obrony o uzupełnienie opinii biegłego.",uwaga:"★ ZARZUT II APELACJI — naruszenie art. 201 KPK."},
{id:"D-15",cat:"protok",ic:"PR",nazwa:"Protokół rozprawy 14.03.2025 — I rozprawa",karty:"k. 280-295",data:"14.03.2025",org:"SO Bielsko-Biała",kluczowy:false,streszczenie:"Wyjaśnienia oskarżonego. Przesłuchanie A. Nowak z odczytaniem zeznań z postępowania przygotowawczego."},
{id:"D-16",cat:"protok",ic:"PR",nazwa:"Protokół rozprawy 16.06.2025 — II rozprawa",karty:"k. 320-340",data:"16.06.2025",org:"SO Bielsko-Biała",kluczowy:false,streszczenie:"Przesłuchanie świadków obrony. Oddalenie wniosku dowodowego."},
{id:"D-17",cat:"protok",ic:"PR",nazwa:"Protokół rozprawy 22.04.2026 — wyrok",karty:"k. 405-411",data:"22.04.2026",org:"SO Bielsko-Biała",kluczowy:false,streszczenie:"Mowy końcowe. Ogłoszenie wyroku skazującego."},
{id:"D-18",cat:"sad",ic:"DO",nazwa:"Doręczenie wyroku z uzasadnieniem",karty:"k. 429",data:"12.05.2026",org:"SO Bielsko-Biała",kluczowy:true,streszczenie:"Wyrok z uzasadnieniem doręczony do kancelarii.",uwaga:"OD TEJ DATY BIEGNIE 14-DNIOWY TERMIN APELACJI — do 26.05.2026."},
];
// FAKTY/TWIER/OKOL — puste startowo. Wypełnia się przez Agent-1 (Mapa sprawy)
// i Agent-2 (Dekonstrukcja narracji) z importu odpowiedzi Claude do vault.cases[].
const FAKTY=[];
const TWIER=[];
const OKOL=[];
const GATES=[
{n:0,name:"Zgodność reżimowa",desc:"Reżim procesowy + dopuszczalność wg instancji",state:"pending",cls:""},
{n:1,name:"Dopuszczalność środka",desc:"Termin · legitymacja procesowa · granice zaskarżenia",state:"pending",cls:""},
{n:2,name:"Pokrycie dowodowe",desc:"Każda teza z pinpointem D-XX",state:"pending",cls:""},
{n:3,name:"LEX_TRACE",desc:"Progi rygoru: wywołania nawigatora LEX",state:"pending",cls:""},
{n:4,name:"Formalia + brief",desc:"11 elementów briefu zrealizowanych",state:"pending",cls:""},
{n:5,name:"Zarzuty",desc:"Fragment wyroku · format przepisów · wpływ na wynik",state:"pending",cls:""},
{n:6,name:"DanacoStyl",desc:"Mosty argumentacyjne · gęstość formuł · hedging",state:"pending",cls:""},
];
const TERM_DEF={apelacja_kpk:{dni:14,opis:"Apelacja karna — KPK art. 445 § 1"},zazalenie_kpk:{dni:7,opis:"Zażalenie karne — KPK art. 460"},apelacja_kpc:{dni:14,opis:"Apelacja cywilna — KPC art. 369 § 1"},zazalenie_kpc:{dni:7,opis:"Zażalenie cywilne — KPC art. 394 § 2"},skarga_kas_kpc:{dni:60,opis:"Skarga kasacyjna KPC"},skarga_wsa:{dni:30,opis:"Skarga do WSA — PPSA art. 53 § 1"},skarga_kas_nsa:{dni:30,opis:"Skarga kasacyjna NSA"},oplata_uksc:{dni:7,opis:"Opłata po wezwaniu — UKSC art. 130 § 1"}};
const SWIETA_2026=['2026-01-01','2026-01-06','2026-04-05','2026-04-06','2026-05-01','2026-05-03','2026-05-24','2026-06-04','2026-08-15','2026-11-01','2026-11-11','2026-12-25','2026-12-26'];
const PISMO_TEMPLATE='<h1>[Nazwa pisma]</h1><p style="text-align:right;font-size:13px"><em>[Miasto], dnia [data]</em></p><h2>A. Komparycja</h2><p><strong>[Sąd właściwy]</strong><br>[Wydział]</p><p><em>za pośrednictwem (jeśli dotyczy):</em><br><strong>[Sąd a quo]</strong></p><p><strong>Sygn. akt: [sygnatura]</strong></p><p><strong>[Rola strony]:</strong> [imię i nazwisko, adres]<br><strong>[Pełnomocnik]:</strong> [imię i nazwisko, adres]</p><h2>B. Tytuł</h2><p style="text-align:center;font-weight:600">[TYTUŁ PISMA PROCESOWEGO]</p><h2>F. Petitum</h2><div class="petitum">[Wnoszę o…]</div><h2>Zarzuty</h2><p><strong>1.</strong> [zarzut z formatem art. N § M Akt]</p><p><strong>2.</strong> [zarzut]</p><h2>Uzasadnienie</h2><p><em>[Pełne uzasadnienie z mostami TEZA→NORMA→AUTORYTET→SKUTEK. Każdy zarzut w odrębnym rozdziale.]</em></p><p style="margin-top:30px">Z poważaniem,<br><br>[podpis]</p>';

// ═══════════════════════ STATE ═══════════════════════
let CURRENT_TAB="pulpit", CURRENT_CASE=CASES[0], CURRENT_FILTER="all", SORT_BY="termin";
// Wystaw CURRENT_CASE na window (let na top-level NIE tworzy property na window).
// Hooki w hub-lex.js / hub-case-sections.js / hub-protokol.js czytają `window.CURRENT_CASE`
// żeby wiedzieć którą sprawę renderować — bez tego widzą `undefined`.
window.CURRENT_CASE = CURRENT_CASE;

// ═══ ACTIVE CASE SWITCHING ═══
function initCaseDropdown(){
  const dd=document.getElementById('case-dropdown');
  dd.innerHTML=CASES.map(c=>`<option value="${c.id}">${c.sygnatura} — ${c.rodzaj.split('·')[1]?c.rodzaj.split('·')[1].trim():c.rodzaj}</option>`).join('');
  dd.value=CURRENT_CASE.id;
  dd.addEventListener('change',e=>setActiveCase(e.target.value));
}
function setActiveCase(id){
  const c=CASES.find(x=>x.id===id);if(!c)return;
  CURRENT_CASE=c;
  // Sync z window — hooki w modułach (hub-lex.js itp.) czytają `window.CURRENT_CASE`
  window.CURRENT_CASE=c;
  // 1. case-pill class
  const pill=document.getElementById('case-pill');
  pill.className='case-pill'+(c.termin_kategoria==='soon'?' urgent':'');
  document.getElementById('case-dropdown').value=id;
  // 2. pulpit banner per case
  const banner=document.getElementById('pulpit-banner');
  const bannerTxt=document.getElementById('pulpit-banner-text');
  const ic=banner.querySelector('.banner-ic');
  const tag=banner.querySelector('.banner-tag');
  if(c.termin_kategoria==='soon'){
    banner.className='banner crit';tag.textContent='Krytyczny';
    bannerTxt.innerHTML=`Sprawa <strong>${c.sygnatura}</strong> — termin <strong>${c.termin_label}</strong> upływa za <strong>${c.termin_dni} dni</strong> (${new Date(c.termin).toLocaleDateString('pl-PL')}). Wymaga natychmiastowej pracy.`;
  } else if(c.termin_kategoria==='med'){
    banner.className='banner';tag.textContent='Uwaga';
    bannerTxt.innerHTML=`Sprawa <strong>${c.sygnatura}</strong> — najbliższy termin <strong>${c.termin_label}</strong> za <strong>${c.termin_dni} dni</strong> (${new Date(c.termin).toLocaleDateString('pl-PL')}).`;
  } else {
    banner.className='banner';tag.textContent='W toku';
    bannerTxt.innerHTML=`Sprawa <strong>${c.sygnatura}</strong> — postępowanie w fazie <strong>${c.etap}</strong>. Najbliższy termin: ${c.termin_label} za ${c.termin_dni} dni.`;
  }
  // 3. case-pill rozmiar — zmiana koloru dropdown
  // 4. akta header
  const at=document.getElementById('akta-case-title');
  const asu=document.getElementById('akta-case-sub');
  if(at) at.textContent=`${c.sygnatura} — akta sprawy`;
  // U-9 fix: usunięto sztywne fallbacki do II K 1329/24 (demo-fixture sprzed real-vault).
  // Dynamiczny opis akt zostanie wypełniony przez hub-docs.js (mountForCase) z REALNYCH danych.
  if(asu) asu.textContent = '';   // hub-docs.js wypełnia kontekstem realnej sprawy
  // 5. localStorage per sprawa (pismo + notatki)
  loadPismo();loadNotatki();
}
// U-9 fix: toggleScopeBanner usunięte — dotyczyło wyłącznie demo-sprawy II K 1329/24.
// Sekcje analityczne (Mapa/Karta/Analiza/Memorandum) i tak działają z realnych
// artefaktów z vault.cases[].artefakty[], więc banner „demo" był mylący.
function toggleScopeBanner(){ /* no-op (U-9) */ }

// ═══ ROUTER ═══
const titleMap={pulpit:["Centrum operacyjne","Danaco Core / Pulpit"],sprawy:["Sprawy","Danaco Core / Moje sprawy"],terminy:["Terminarz","Danaco Core / Terminy"],akta:["Dokumenty &amp; akta","Danaco Core / Dokumenty"],mapa:["Mapa sprawy","Danaco Core / Analiza"],karta:["Karta sprawy","Danaco Core / Sprawa"],etapy:["Etapy procesowe","Danaco Core / Analiza"],fakty:["Fakty &amp; twierdzenia","Danaco Core / Analiza"],powiazania:["Powiązania krossdok","Danaco Core / Analiza"],analiza:["Analiza prawna","Danaco Core / Analiza"],strategia:["Strategia A/B/C","Danaco Core / Analiza"],orzecznictwo:["Orzecznictwo","Danaco Core / Analiza"],pismo:["Pismo Studio","Danaco Core / Produkcja"],memorandum:["Dossier sprawy","Danaco Core / Produkcja"],audyt:["Audyt Gate 0-6","Danaco Core / Produkcja"],notatki:["Notatki &amp; zarządzenia","Danaco Core / Praca"],historia:["Historia procesowa","Danaco Core / Produkcja"]};
function goTab(t){
  CURRENT_TAB=t;
  document.querySelectorAll('.sb-link').forEach(x=>x.classList.toggle('active',x.dataset.tab===t));
  document.querySelectorAll('.section').forEach(s=>s.classList.toggle('active',s.id===t));
  let m=titleMap[t];
  // U-10 fix: fallback auto-generated z atrybutów DOM gdy ktoś doda data-tab bez wpisu w titleMap.
  // Czyta `data-title` z elementu sb-link (jeśli ustawiony), inaczej tekst .lb lub textContent linku.
  if(!m){
    const link = document.querySelector('.sb-link[data-tab="'+t+'"]');
    if(link){
      const customTitle = link.getAttribute('data-title');
      const lbEl = link.querySelector('.lb, .sb-lbl, .sb-text');
      const label = customTitle || (lbEl ? lbEl.textContent.trim() : link.textContent.trim());
      const crumb = link.getAttribute('data-crumb') || 'Danaco Core';
      m = [label, crumb];
      titleMap[t] = m;  // cache na przyszłość
    }
  }
  if(m){
    document.getElementById('page-title').innerHTML=m[0];
    document.getElementById('page-crumb').innerHTML=m[1];
  }
  window.scrollTo({top:0,behavior:'smooth'});
}
// Bind tylko linki z data-tab. Przyciski bez data-tab (np. „📧 Poczta" — window.open
// w nowej karcie) NIE mogą wołać goTab(undefined), bo to czyściło główny widok
// (żadna sekcja nie pasowała do id=undefined → biały ekran).
document.querySelectorAll('.sb-link').forEach(l=>{ if(l.dataset.tab) l.addEventListener('click',()=>goTab(l.dataset.tab)); });

// ═══ SPRAWY (sortowanie + render) ═══
function sortCases(arr){const a=[...arr];const cmp={termin:(x,y)=>x.termin_dni-y.termin_dni,czynnosc:(x,y)=>y.ostatnia_czynnosc.localeCompare(x.ostatnia_czynnosc),utworzenie:(x,y)=>y.utworzono.localeCompare(x.utworzono),sygnatura:(x,y)=>x.sygnatura.localeCompare(y.sygnatura),wartosc:(x,y)=>{const px=parseFloat(x.wps.replace(/\s|zł/g,''))||0,py=parseFloat(y.wps.replace(/\s|zł/g,''))||0;return py-px}};return a.sort(cmp[SORT_BY]||cmp.termin)}
window.__SPRAWY_FILTERS = window.__SPRAWY_FILTERS || {q:'',rezim:'',status:'',rodzaj:''};
function _filterCases(arr){
  const F = window.__SPRAWY_FILTERS;
  if(!F.q && !F.rezim && !F.status && !F.rodzaj) return arr;
  return arr.filter(c=>{
    if(F.q){
      const hay = [(c.sygnatura||''), (c.klient||c.strona||''), (c.sad||c.organ||''),
                   (c.strona_przeciw||''), (c.rodzaj||''), (c.folder||'')].join(' ').toLowerCase();
      if(!hay.includes(F.q)) return false;
    }
    if(F.rezim && c.rezim !== F.rezim) return false;
    if(F.status){
      const st = ((c._vault_raw && c._vault_raw.sprawa_dane && c._vault_raw.sprawa_dane.status_sprawy) || 'aktywna').toLowerCase();
      if(st !== F.status.toLowerCase()) return false;
    }
    if(F.rodzaj){
      const r = (c.rodzaj||'').toLowerCase();
      if(!r.includes(F.rodzaj.toLowerCase())) return false;
    }
    return true;
  });
}
function renderCases(){
  const filtered = _filterCases(CASES);
  const sorted=sortCases(filtered);
  // Update licznik + info filtra
  document.querySelectorAll('.cases-count .num').forEach(el=>el.textContent=filtered.length);
  const info = document.getElementById('spr-filter-info');
  if(info){
    const F = window.__SPRAWY_FILTERS;
    const N = (F.q?1:0)+(F.rezim?1:0)+(F.status?1:0)+(F.rodzaj?1:0);
    info.textContent = N ? `Filtry: ${N} aktywne · ${filtered.length}/${CASES.length} spraw` : '';
  }
  // Priorytetowe (★) zawsze na górze — w obrębie wybranego sortowania
  const __isPrio = c => ((c._priority !== undefined ? c._priority : (c._vault_raw||{})._priority) === true);
  const __isPI   = c => ((c.portal_doreczenia !== undefined ? c.portal_doreczenia : (c._vault_raw||{}).portal_doreczenia) === true);
  const prioSorted = sorted.slice().sort((a,b)=>(__isPrio(b)?1:0)-(__isPrio(a)?1:0));
  document.getElementById('cases-grid').innerHTML=(prioSorted.length?prioSorted:[]).map(c=>{
    const termCls=c.termin_kategoria==='soon'?'soon':c.termin_kategoria==='med'?'med':'';
    const cardCls=c.termin_kategoria==='soon'?'urgent':'';
    const utw=new Date(c.utworzono).toLocaleDateString('pl-PL',{day:'numeric',month:'long',year:'numeric'});
    const ost=new Date(c.ostatnia_czynnosc).toLocaleDateString('pl-PL',{day:'numeric',month:'long'});
    const term=new Date(c.termin).toLocaleDateString('pl-PL',{day:'numeric',month:'long',year:'numeric'});
    const prio = __isPrio(c);
    const starBtn = `<span onclick="event.stopPropagation();window.toggleCasePriority&&toggleCasePriority('${c.id}')" title="${prio?'Priorytet — kliknij aby odznaczyć':'Oznacz jako priorytetową'}" style="cursor:pointer;font-size:17px;line-height:1;margin-right:7px;color:${prio?'var(--gold,#aa8748)':'var(--plat-300,#ccc)'};vertical-align:-1px">${prio?'★':'☆'}</span>`;
    const piIco = __isPI(c) ? '<span title="Aktywne doręczenia przez Portal Informacyjny" style="font-size:12px;margin-left:8px;color:var(--green,#2e7d4f);font-weight:700">📨 PI</span>' : '';
    return `<div class="case-card ${cardCls}" onclick="openCase('${c.id}')"${prio?' style="border-color:var(--gold,#aa8748);box-shadow:0 0 0 1px var(--gold,#aa8748)"':''}>
      <div class="cc-main">
        <div class="cc-head"><div class="cc-sygn">${starBtn}${c.sygnatura}${piIco}</div><div class="cc-sad">${c.sad}</div></div>
        <div class="cc-sub"><strong>${c.strona}</strong> vs <strong>${c.strona_przeciw}</strong></div>
        <div class="cc-sub">${c.rodzaj} · ${c.rola}</div>
        <div class="cc-meta-row">
          <span>📅 utworzono ${utw}</span><span class="sep">·</span>
          <span>⚡ ostatnia czynność ${ost}</span><span class="sep">·</span>
          <span>💼 WPS ${c.wps}</span><span class="sep">·</span>
          <span>📍 ${c.etap}</span>
        </div>
      </div>
      <div class="cc-right">
        <div class="cc-term-label">${c.termin_label}</div>
        <div class="cc-term ${termCls}">${c.termin_dni}d</div>
        <div class="text-3" style="font-size:11px;font-variant-numeric:tabular-nums">${term}</div>
      </div>
    </div>`;
  }).join('') || '<div style="padding:40px;text-align:center;color:var(--text-4);background:var(--card);border:1px solid var(--border);border-radius:10px"><div style="font:500 14px Inter,system-ui">Brak spraw spełniających kryteria filtrowania</div><div style="font:400 12px Inter,system-ui;margin-top:6px">Zmień kryteria lub kliknij <em>✕ Wyczyść</em></div></div>';
}
function openCase(id){setActiveCase(id);goTab('pulpit')}
document.getElementById('sort-select').addEventListener('change',e=>{SORT_BY=e.target.value;renderCases()});

// ═══ FILTRY SPRAW — toggle paska + handlers ═══
window.toggleSprawyFilters = function(){
  const el = document.getElementById('sprawy-filtry');
  if(!el) return;
  const open = el.style.display !== 'none';
  el.style.display = open ? 'none' : 'flex';
  const btn = document.getElementById('btn-toggle-filtry');
  if(btn) btn.classList.toggle('active', !open);
  if(!open) setTimeout(()=>{ const q=document.getElementById('spr-filter-q'); if(q) q.focus(); }, 50);
};
window.applySprawyFilters = function(){
  const get = id => { const e=document.getElementById(id); return e ? e.value : ''; };
  window.__SPRAWY_FILTERS = {
    q: (get('spr-filter-q')||'').toLowerCase().trim(),
    rezim: get('spr-filter-rezim'),
    status: get('spr-filter-status'),
    rodzaj: get('spr-filter-rodzaj'),
  };
  if(typeof renderCases==='function') renderCases();
};
window.clearSprawyFilters = function(){
  ['spr-filter-q','spr-filter-rezim','spr-filter-status','spr-filter-rodzaj'].forEach(id=>{
    const e=document.getElementById(id); if(e) e.value='';
  });
  applySprawyFilters();
};

// ═══ PULPIT ═══
function renderPulpit(){
  // Dynamiczne KPI — liczone z aktualnego stanu
  const kCases=document.getElementById('kpi-cases-num');if(kCases)kCases.textContent=CASES.length;
  const today=new Date();const in14=new Date(today.getTime()+14*86400000);
  const terms=EVENTS.filter(e=>{const ed=new Date(e.date);return ed>=today&&ed<=in14&&(e.type==='termin'||e.type==='opl'||e.type==='rozprawa')});
  const critTerms=terms.filter(e=>e.type==='termin').length;
  const kTerms=document.getElementById('kpi-terms-num');if(kTerms)kTerms.textContent=terms.length;
  const kTermsSub=document.getElementById('kpi-terms-sub');if(kTermsSub)kTermsSub.textContent=critTerms+' krytyczne';
  const kDocs=document.getElementById('kpi-docs-num');if(kDocs)kDocs.textContent=DOCS.length;
  const kDocsSub=document.getElementById('kpi-docs-sub');if(kDocsSub){const kl=DOCS.filter(d=>d.kluczowy).length;kDocsSub.textContent=kl+' kluczowych'}
  // Gotowość procesowa — uproszczone: % faktów udowodnionych / wszystkich twierdzeń + 50% bazy
  const totalT=TWIER.length||1;const udowod=TWIER.filter(t=>t.status&&t.status.includes('udowod')).length;
  const ready=Math.round(50+(udowod/totalT)*50);
  const kReady=document.getElementById('kpi-ready-num');if(kReady)kReady.innerHTML=ready+'<span class="pct">%</span>';
  const kReadySub=document.getElementById('kpi-ready-sub');if(kReadySub){const cls=ready>=70?'green':ready>=50?'amber':'red';kReadySub.className='kpi-sub '+cls;kReadySub.textContent=ready>=80?'Powyżej normy':ready>=60?'W normie':'Wymaga uzupełnienia'}

  const sorted=sortCases(CASES);
  document.getElementById('pulpit-cases-tbody').innerHTML=sorted.map(c=>{
    const stCls=c.status==='urgent'?'tag-urgent':c.status==='active'?'tag-active':c.status==='waiting'?'tag-waiting':'tag-new';
    const dlCls=c.termin_kategoria==='soon'?'soon':c.termin_kategoria==='med'?'med':'far';
    return `<tr onclick="openCase('${c.id}')"><td><div class="cell-primary">${c.sygnatura}</div><div class="cell-secondary">${c.rodzaj.split('·')[0].trim()}</div></td><td><div class="cell-text">${c.strona.split('(')[0].trim()}</div></td><td><span class="tag ${stCls}">${c.statusLabel}</span></td><td><span class="cell-deadline ${dlCls}">za ${c.termin_dni} dni</span></td></tr>`;
  }).join('');
  document.getElementById('pulpit-urgency').innerHTML=[
    {p:'high',t:'Termin apelacji — II K 1329/24',m:'SA Katowice · obrońca',d:'8 dni',c:'crit'},
    {p:'high',t:'Audyt Gate 0–6 — wewn. termin',m:'II K 1329/24',d:'4 dni',c:'crit'},
    {p:'med',t:'Skarga WSA — II SA/Bk 89/26',m:'WSA Białystok · pełnomocnik',d:'15 dni',c:'norm'},
    {p:'low',t:'Rozprawa cywilna — I C 247/25',m:'SO Katowice',d:'35 dni',c:'norm'},
  ].map(u=>`<div class="urgency-row"><div class="urgency-bar ${u.p}"></div><div class="urgency-body"><div class="urgency-title">${u.t}</div><div class="urgency-meta">${u.m}</div></div><div class="urgency-time ${u.c}">${u.d}</div></div>`).join('');
}

// ═══ TERMINY ═══
function renderTerminy(){
  document.getElementById('terminy-list').innerHTML=[
    {n:'Termin apelacji · KPK 445 § 1',d:'14 dni od doręczenia · 12.05.2026',data:'26.05.2026',dni:'8 dni',crit:true},
    {n:'Audyt Gate 0–6 (wewn.)',d:'3 dni marginesu',data:'22.05.2026',dni:'4 dni',crit:false,warn:true},
    {n:'Skarga WSA · II SA/Bk 89/26',d:'30 dni od doręczenia decyzji',data:'02.06.2026',dni:'15 dni',crit:false,warn:true},
    {n:'Rozprawa cywilna · I C 247/25',d:'wyznaczona przez SO Katowice',data:'22.06.2026',dni:'35 dni',crit:false,warn:false},
  ].map(t=>{
    const cls=t.crit?'urgency-bar high':t.warn?'urgency-bar med':'urgency-bar low';
    const tc=t.crit?'crit':t.warn?'amber':'norm';
    return `<div class="urgency-row"><div class="${cls}"></div><div class="urgency-body"><div class="urgency-title">${t.n}</div><div class="urgency-meta">${t.d}</div></div><div style="text-align:right"><div class="urgency-time ${tc}">${t.data}</div><div class="text-3 f-tn">⌛ ${t.dni}</div></div></div>`;
  }).join('');
}
function liczTermin(){
  const cz=document.getElementById('kalk-czynnosc').value,dt=document.getElementById('kalk-data').value;
  if(!dt){alert('Wybierz datę');return}
  const def=TERM_DEF[cz];let d=new Date(dt);d.setHours(12,0,0,0);d.setDate(d.getDate()+def.dni);let przes=false;
  while(true){const dz=d.getDay(),iso=d.toISOString().slice(0,10);if(dz===0||dz===6||SWIETA_2026.includes(iso)){d.setDate(d.getDate()+1);przes=true}else break}
  const dni_do=Math.ceil((d-new Date())/86400000);
  document.getElementById('kalk-wynik').innerHTML=`<strong>Termin: ${d.toLocaleDateString('pl-PL',{day:'2-digit',month:'long',year:'numeric'})}</strong><br><span style="font-size:13px">${def.opis}</span><br><span style="font-size:13px">Do upływu: <strong>${dni_do} dni</strong></span>${przes?'<br><span style="font-size:12px;opacity:0.8">⚠ Przesunięty wg KC art. 115</span>':''}`;
  document.getElementById('kalk-wynik').style.display='block';
}

// ═══ AKTA ═══
function renderAkta(){
  const s=(document.getElementById('doc-search-input').value||'').toLowerCase();
  let list=DOCS;
  if(CURRENT_FILTER==='kluczowe')list=list.filter(d=>d.kluczowy);
  else if(CURRENT_FILTER!=='all')list=list.filter(d=>d.cat===CURRENT_FILTER);
  if(s)list=list.filter(d=>(d.nazwa+' '+d.karty+' '+(d.streszczenie||'')+' '+(d.uwaga||'')).toLowerCase().includes(s));
  const catMap={wlasne:['Własne','tag-done'],przeciw:['Strona przeciwna','tag-urgent'],sad:['Sąd','tag-waiting'],protok:['Protokół','tag-new'],bieg:['Biegły','tag-closed']};
  document.getElementById('doc-list-container').innerHTML=list.length?list.map(d=>{
    const cm=catMap[d.cat]||[d.cat,'tag-closed'];
    return `<div class="doc-item" onclick="openViewer('${d.id}')"><div class="doc-ic ${d.cat}">${d.id}</div><div class="doc-body"><div class="doc-row1"><div class="doc-name">${d.nazwa}</div><span class="tag ${cm[1]}">${cm[0]}</span></div><div class="doc-meta"><span class="mono">${d.karty}</span><span>${d.data}</span><span>${d.org}</span>${d.kluczowy?'<span style="color:var(--gold-dark);font-weight:600">★ kluczowy</span>':''}${d.zrodlo==='skaner'?'<span style="color:var(--gold-dark);font-weight:600" title="Dokument wprowadzony przez Skaner OCR">📥 skaner</span>':''}${d.ocr_text?'<span style="color:var(--green);font-weight:600" title="Dokument ma osadzony tekst OCR">🔍 OCR</span>':''}</div>${d.streszczenie?'<div class="doc-summary"><strong>Streszczenie:</strong> '+(window.danacoSumMdToHtml?window.danacoSumMdToHtml(d.streszczenie):d.streszczenie)+'</div>':''}${d.uwaga?'<div class="doc-note">'+d.uwaga+'</div>':''}</div></div>`;
  }).join(''):'<div class="banner"><div class="banner-body"><div class="banner-text">Brak dokumentów spełniających kryteria.</div></div></div>';
  document.getElementById('cnt-all').textContent=DOCS.length;
  ['wlasne','przeciw','sad','protok','bieg'].forEach(c=>{const e=document.getElementById('cnt-'+c);if(e)e.textContent=DOCS.filter(d=>d.cat===c).length});
  document.getElementById('cnt-kluczowe').textContent=DOCS.filter(d=>d.kluczowy).length;
  // Sidebar badge "Dokumenty" jest GLOBALNY (suma wszystkich spraw) — liczy go __odswiezCounters w hub-edytor.js.
  // Tutaj NIE nadpisujemy go DOCS.length (= liczba dokumentów wyłącznie bieżącej sprawy).
}
document.querySelectorAll('.doc-filter').forEach(b=>b.addEventListener('click',()=>{document.querySelectorAll('.doc-filter').forEach(x=>x.classList.remove('active'));b.classList.add('active');CURRENT_FILTER=b.dataset.cat;renderAkta()}));
document.getElementById('doc-search-input').addEventListener('input',renderAkta);

// ═══ VIEWER ═══
const DOC_PELNE={
};
// Powiązania doc → faktów (po pinpoint zawierającym id dokumentu)
function relatedFacts(docId){return FAKTY.filter(f=>f.p.includes(docId)).slice(0,6)}
function openViewer(id){
  const d=DOCS.find(x=>x.id===id);if(!d)return;
  document.getElementById('viewer-title').textContent=d.nazwa;
  document.getElementById('viewer-meta').innerHTML='<span class="mono">'+d.karty+'</span><span>'+d.data+'</span><span>'+d.org+'</span>'+(d.kluczowy?'<span style="color:var(--gold-dark);font-weight:600">★ kluczowy</span>':'')+(d.zrodlo==='skaner'?'<span style="color:var(--gold-dark);font-weight:600" title="Wprowadzony przez Skaner OCR">📥 skaner</span>':'')+(d.ocr_text?'<span style="color:var(--green);font-weight:600">🔍 OCR ('+(d.ocr_method||'tekst')+')</span>':'');
  let html='';
  if(d.streszczenie) html+='<div class="viewer-section"><div class="viewer-sh">Streszczenie</div><div class="viewer-content">'+(window.danacoSumMdToHtml?window.danacoSumMdToHtml(d.streszczenie):d.streszczenie)+'</div></div>';
  if(d.uwaga) html+='<div class="viewer-section"><div class="viewer-sh">Uwagi obronne ★</div><div class="viewer-content" style="background:var(--gold-ghost);border-left:3px solid var(--gold)">'+d.uwaga+'</div></div>';
  const pelna=DOC_PELNE[d.id];
  if(pelna) html+='<div class="viewer-section"><div class="viewer-sh">Pełna treść dokumentu</div><div class="viewer-content">'+pelna+'</div></div>';
  else html+='<div class="viewer-section"><div class="viewer-sh">Pełna treść</div><div class="viewer-content text-3">[Pełna treść w archiwum: <span class="mono">dokumenty/'+d.id+'_*.pdf</span>]</div></div>';
  const rel=relatedFacts(d.id);
  if(rel.length){
    html+='<div class="viewer-section"><div class="viewer-sh">Powiązane fakty &amp; twierdzenia</div>';
    html+=rel.map(f=>'<div style="padding:10px 14px;background:var(--surface);border-radius:8px;margin-bottom:6px;font-size:13px;line-height:1.55"><span class="mono" style="color:var(--gold-dark);font-weight:600;margin-right:8px">'+f.id+'</span>'+f.t+(f.ch.includes('★')?' <span style="color:var(--gold-dark);font-weight:600;font-size:11px">'+f.ch+'</span>':'')+'</div>').join('');
    html+='</div>';
  }
  // U-4 fix: usunięto placeholder „pinpoint" i „eksport fragmentu" (funkcje w przygotowaniu od miesięcy).
  // Cytuj w piśmie zostaje — działa przez window.cytujDoPisma.
  html+='<div class="viewer-section"><div class="viewer-sh">Akcje analityczne</div><div class="row wrap" style="gap:8px"><button class="btn ghost sm" onclick="cytujDoPisma(\''+d.id+'\')">⚖ Cytuj w piśmie</button></div></div>';
  document.getElementById('viewer-body').innerHTML=html;
  document.getElementById('viewer').classList.add('show');
  document.getElementById('viewer-bg').classList.add('show');
}
// ═══ SVG CHAIN GRAPHS ═══
const CHAIN_DATA={
  A:{
    title:'Łańcuch A · Naruszenie art. 410 + art. 7 KPK',
    nodes:[
      {id:'F-08',type:'fakt',title:'Klient miał linię kredytową',meta:'PLN 500 000 · niewykorzystana',x:30},
      {id:'D-11',type:'dowod',title:'Zaświadczenie mBank',meta:'14.08.2024 · k. 318',x:270},
      {id:'F-12',type:'fakt',title:'Wyrok pomija D-11',meta:'D-06 k. 422-426',x:510},
      {id:'★ ZARZUT I',type:'armata',title:'Naruszenie art. 410 KPK',meta:'autorytet: SN II KK 191/19',x:750},
    ],
  },
  B:{
    title:'Łańcuch B · Wadliwa opinia biegłego — art. 201 KPK',
    nodes:[
      {id:'D-05',type:'dowod',title:'Opinia dr. Wiśniewskiego',meta:'pomija D-11',x:30},
      {id:'F-10',type:'fakt',title:'Opinia jest niepełna',meta:'art. 201 KPK',x:270},
      {id:'D-14',type:'dowod',title:'Oddalenie wniosku obrony',meta:'16.06.2025 · k. 350',x:510},
      {id:'★ ZARZUT II',type:'armata',title:'Naruszenie art. 201 KPK',meta:'autorytet: SA Kat II AKa 78/24',x:750},
    ],
  },
  C:{
    title:'Łańcuch C · Atak na wiarygodność świadka',
    nodes:[
      {id:'D-03/A',type:'dowod',title:'Zeznanie pierwsze · k. 62',meta:'"zapewniał, że ma podpisaną"',x:30},
      {id:'D-03/B',type:'dowod',title:'Zeznanie drugie · k. 65',meta:'"nie pamiętam dokładnie"',x:270},
      {id:'F-09',type:'fakt',title:'Zmieniona wersja zeznań',meta:'rekonstrukcja, nie wspomnienie',x:510},
      {id:'★ T-06',type:'armata',title:'Świadek niewiarygodny',meta:'wzmocnienie zarzutu I',x:750},
    ],
  },
};
function svgChainHTML(chain){
  const NW=200,NH=88,NRX=10;
  const total=chain.nodes.length;
  let nodesSvg='';let linksSvg='';
  chain.nodes.forEach((n,i)=>{
    const x=n.x,y=40;
    const strong=n.type==='armata'?'strong':'';
    if(i<total-1){
      const nx=chain.nodes[i+1].x;
      const x1=x+NW,y1=y+NH/2,x2=nx,y2=y+NH/2;
      const cx1=x1+50,cx2=x2-50;
      linksSvg+=`<path class="chain-link ${strong}" d="M ${x1} ${y1} C ${cx1} ${y1}, ${cx2} ${y2}, ${x2-6} ${y2}"/>`;
      linksSvg+=`<polygon class="chain-link-arrow" points="${x2-6},${y2-4} ${x2},${y2} ${x2-6},${y2+4}"/>`;
    }
    const titleClipped=n.title.length>28?n.title.substr(0,26)+'…':n.title;
    const metaClipped=n.meta.length>32?n.meta.substr(0,30)+'…':n.meta;
    nodesSvg+=`<g class="chain-node" data-id="${n.id}">
      <rect class="chain-node-bg ${n.type}" x="${x}" y="${y}" width="${NW}" height="${NH}" rx="${NRX}"/>
      <text class="chain-id-text" x="${x+14}" y="${y+22}">${n.id}</text>
      <text class="chain-title-text" x="${x+14}" y="${y+44}">${titleClipped}</text>
      <text class="chain-meta-text" x="${x+14}" y="${y+64}">${metaClipped}</text>
    </g>`;
  });
  return `<svg class="chain-graph" viewBox="0 0 980 170" preserveAspectRatio="xMidYMid meet">
    ${linksSvg}${nodesSvg}
  </svg>`;
}
function renderChainGraphs(){
  ['A','B','C'].forEach(k=>{
    const el=document.getElementById('chain-'+k);
    if(el) el.innerHTML=svgChainHTML(CHAIN_DATA[k]);
  });
}

function cytujDoPisma(docId){
  const d=DOCS.find(x=>x.id===docId);if(!d)return;
  const cyt='<p><em>"[fragment z '+d.nazwa+', '+d.karty+']"</em> ('+d.id+', '+d.karty+').</p>';
  const ed=document.getElementById('pismo-edytor');
  ed.innerHTML+=cyt;
  savePismo();
  closeViewer();
  goTab('pismo');
}
function closeViewer(){document.getElementById('viewer').classList.remove('show');document.getElementById('viewer-bg').classList.remove('show')}
document.addEventListener('keydown',e=>{if(e.key==='Escape')closeViewer()});

// ═══ FAKTY / GATES ═══
function renderFakty(){
  document.getElementById('tbl-fakty').innerHTML=FAKTY.map(f=>'<tr><td><span class="mono">'+f.id+'</span></td><td><div class="cell-text">'+f.t+'</div></td><td><span class="mono cell-mono">'+f.p+'</span></td><td>'+(f.ch.includes('★')?'<span style="color:var(--gold-dark);font-weight:600;font-size:12px">'+f.ch+'</span>':'<span class="tag tag-active">'+f.ch+'</span>')+'</td><td style="text-align:right"><button class="crud-btn danger" onclick="event.stopPropagation();deleteFakt(\''+f.id+'\')" title="Usuń">✕</button></td></tr>').join('');
  document.getElementById('tbl-twier').innerHTML=TWIER.map(f=>'<tr><td><span class="mono">'+f.id+'</span></td><td><div class="cell-text">'+f.t+'</div></td><td><span class="tag '+(f.s&&f.s.includes('obrona')?'tag-active':'tag-urgent')+'">'+(f.s||'')+'</span></td><td><span class="tag '+(f.status&&f.status.includes('udowod')?'tag-done':'tag-waiting')+'">'+(f.status||'')+'</span></td><td style="text-align:right"><button class="crud-btn danger" onclick="event.stopPropagation();deleteTwier(\''+f.id+'\')" title="Usuń">✕</button></td></tr>').join('');
  document.getElementById('tbl-okol').innerHTML=OKOL.map(f=>'<tr><td><span class="mono">'+f.id+'</span></td><td><div class="cell-text">'+f.t+'</div></td><td class="cell-text" style="color:var(--text-3)">'+(f.funk||'')+'</td><td style="text-align:right"><button class="crud-btn danger" onclick="event.stopPropagation();deleteOkol(\''+f.id+'\')" title="Usuń">✕</button></td></tr>').join('');
}
function renderGates(){
  document.getElementById('gates-list').innerHTML=GATES.map(g=>'<div class="gate '+g.cls+'"><div class="gate-num">'+g.n+'</div><div class="gate-body"><div class="gate-name">Gate '+g.n+' — '+g.name+'</div><div class="gate-desc">'+g.desc+'</div></div><span class="tag '+(g.cls==='ok'?'tag-active':g.cls==='warn'?'tag-waiting':'tag-closed')+'">'+g.state+'</span></div>').join('');
}
function liczTermin(){
  const cz=document.getElementById('kalk-czynnosc').value,dt=document.getElementById('kalk-data').value;
  if(!dt){alert('Wybierz datę');return}
  const def=TERM_DEF[cz];let d=new Date(dt);d.setHours(12,0,0,0);d.setDate(d.getDate()+def.dni);let przes=false;
  while(true){const dz=d.getDay(),iso=d.toISOString().slice(0,10);if(dz===0||dz===6||SWIETA_2026.includes(iso)){d.setDate(d.getDate()+1);przes=true}else break}
  const dni_do=Math.ceil((d-new Date())/86400000);
  document.getElementById('kalk-wynik').innerHTML='<strong>Termin: '+d.toLocaleDateString('pl-PL',{day:'2-digit',month:'long',year:'numeric'})+'</strong><br><span style="font-size:13px">'+def.opis+'</span><br><span style="font-size:13px">Do upływu: <strong>'+dni_do+' dni</strong></span>'+(przes?'<br><span style="font-size:12px;opacity:0.8">⚠ Przesunięty wg KC art. 115</span>':'');
  document.getElementById('kalk-wynik').style.display='block';
}
const editor=document.getElementById('pismo-edytor'),wordCount=document.getElementById('word-count'),autosave=document.getElementById('autosave');
function updateWordCount(){if(!editor)return;const t=editor.innerText.trim();wordCount.textContent='Znaków: '+t.length+' · słów: '+(t.split(/\s+/).filter(Boolean).length)}
// ═══ WERSJONOWANIE PISM ═══
function pvKey(){return 'danaco_pisma_v_'+CURRENT_CASE.id}
function getDefaultVersions(){
  return [
    {key:'v1',name:'v1.0 — pierwszy szkic',date:'15.05.2026',note:'Komparycja, petitum, szkielet',content:PISMO_V1},
    {key:'v2',name:'v2.0 — uzasadnienia',date:'17.05.2026',note:'Pełne uzasadnienia, zarzuty I-IV',content:PISMO_V2_PREVIEW},
    {key:'v3',name:'v3.0 — bieżąca',date:new Date().toLocaleDateString('pl-PL'),note:'Wersja robocza — w edytorze',content:PISMO_TEMPLATE},
  ];
}
function loadVersions(){try{const s=localStorage.getItem(pvKey());if(s){const o=JSON.parse(s);if(o&&o.versions&&o.versions.length)return o}}catch(e){}return {versions:getDefaultVersions(),current:'v3'}}
function saveVersions(o){localStorage.setItem(pvKey(),JSON.stringify(o))}
let PV_STATE=null;
function savePismo(){
  if(!editor||!PV_STATE)return;
  const v=PV_STATE.versions.find(x=>x.key===PV_STATE.current);if(!v)return;
  v.content=editor.innerHTML;
  v.date=new Date().toLocaleDateString('pl-PL');
  saveVersions(PV_STATE);
  autosave.textContent='Zapisano '+v.key+': '+new Date().toLocaleTimeString('pl-PL');
  renderPismoVersions();
}
function loadPismo(){
  if(!editor)return;
  PV_STATE=loadVersions();
  const v=PV_STATE.versions.find(x=>x.key===PV_STATE.current)||PV_STATE.versions[PV_STATE.versions.length-1];
  PV_STATE.current=v.key;
  editor.innerHTML=v.content||PISMO_TEMPLATE;
  autosave.textContent='Aktywna wersja: '+v.key;
  updateWordCount();
  renderPismoVersions();
}
function switchVersion(key){
  if(!PV_STATE)return;
  // Najpierw zapisz aktualną wersję
  const cur=PV_STATE.versions.find(x=>x.key===PV_STATE.current);
  if(cur){cur.content=editor.innerHTML;cur.date=new Date().toLocaleDateString('pl-PL');saveVersions(PV_STATE)}
  // Następnie przełącz
  PV_STATE.current=key;
  const v=PV_STATE.versions.find(x=>x.key===key);if(!v)return;
  editor.innerHTML=v.content;
  saveVersions(PV_STATE);
  renderPismoVersions();
  updateWordCount();
  toast('Przełączono na '+v.key,'ok');
}
function addPismoVersion(){
  if(!PV_STATE)return;
  const n=PV_STATE.versions.length+1;
  const newV={key:'v'+n,name:'v'+n+'.0 — nowa',date:new Date().toLocaleDateString('pl-PL'),note:'Pusta wersja',content:'<h1>APELACJA</h1><p>[treść do napisania]</p>'};
  PV_STATE.versions.push(newV);
  switchVersion(newV.key);
  toast('Utworzono '+newV.key,'ok');
}
function duplicatePismoVersion(){
  if(!PV_STATE)return;
  const n=PV_STATE.versions.length+1;
  const newV={key:'v'+n,name:'v'+n+'.0 — duplikat',date:new Date().toLocaleDateString('pl-PL'),note:'Duplikat aktualnej wersji',content:editor.innerHTML};
  PV_STATE.versions.push(newV);
  PV_STATE.current=newV.key;
  saveVersions(PV_STATE);
  renderPismoVersions();
  toast('Zduplikowano jako '+newV.key,'ok');
}
function deletePismoVersion(key){
  if(!PV_STATE)return;
  if(PV_STATE.versions.length<=1){toast('Musi pozostać co najmniej jedna wersja','warn');return}
  if(!confirm('Usunąć wersję '+key+'? Tej operacji nie można cofnąć.'))return;
  const idx=PV_STATE.versions.findIndex(x=>x.key===key);if(idx<0)return;
  PV_STATE.versions.splice(idx,1);
  if(PV_STATE.current===key)PV_STATE.current=PV_STATE.versions[PV_STATE.versions.length-1].key;
  saveVersions(PV_STATE);
  loadPismo();
  toast('Usunięto wersję '+key,'ok');
}
function renamePismoVersion(key){
  if(!PV_STATE)return;
  const v=PV_STATE.versions.find(x=>x.key===key);if(!v)return;
  const newName=prompt('Nazwa wersji:',v.name);if(!newName)return;
  const newNote=prompt('Opis (krótka adnotacja):',v.note||'');
  v.name=newName;if(newNote!==null)v.note=newNote;
  saveVersions(PV_STATE);renderPismoVersions();toast('Zmieniono nazwę','ok');
}
function renderPismoVersions(){
  const el=document.getElementById('pismo-versions-list');if(!el||!PV_STATE)return;
  el.innerHTML=PV_STATE.versions.map(v=>{
    const active=v.key===PV_STATE.current;
    const num=v.key.replace('v','');
    return '<div class="pv-item'+(active?' active':'')+'" onclick="switchVersion(\''+v.key+'\')">'+
      '<div class="pv-num">'+num+'</div>'+
      '<div class="pv-body"><div class="pv-name">'+v.name+(active?' <span class="pv-tag">aktywna</span>':'')+'</div>'+
      '<div class="pv-meta">'+v.date+' · '+v.note+'</div></div>'+
      '<div class="pv-actions">'+
        '<button class="crud-btn" onclick="event.stopPropagation();renamePismoVersion(\''+v.key+'\')" title="Zmień nazwę">✎</button>'+
        '<button class="crud-btn danger" onclick="event.stopPropagation();deletePismoVersion(\''+v.key+'\')" title="Usuń">✕</button>'+
      '</div></div>';
  }).join('');
}
function insertPetitum(){document.execCommand('insertHTML',false,'<div class="petitum"><strong>Petitum:</strong> [treść]</div><p></p>')}
function insertCytat(){const s=prompt('Sygnatura:');if(!s)return;const t=prompt('Teza:');if(!t)return;document.execCommand('insertHTML',false,'<p><em>"'+t+'"</em> ('+s+')</p>')}
if(editor){editor.addEventListener('input',updateWordCount);setInterval(savePismo,30000)}
const ntx=document.getElementById('notatki-textarea'),nsv=document.getElementById('notatki-saved');
function loadNotatki(){if(!ntx)return;const k='danaco_notatki_'+CURRENT_CASE.id;ntx.value=localStorage.getItem(k)||'';const t=localStorage.getItem(k+'_t');nsv.textContent=t?'Ostatni zapis: '+new Date(t).toLocaleString('pl-PL'):'Nie zapisano'}
if(ntx)ntx.addEventListener('input',()=>{const k='danaco_notatki_'+CURRENT_CASE.id;localStorage.setItem(k,ntx.value);localStorage.setItem(k+'_t',new Date().toISOString());nsv.textContent='Zapisano: '+new Date().toLocaleTimeString('pl-PL');try{if(typeof window.__odswiezCounters==='function')window.__odswiezCounters()}catch(e){}});
document.addEventListener('keydown',e=>{if(e.ctrlKey&&e.key==='s'){e.preventDefault();savePismo()}});

// ═══ HEAT-MAP STRATEGII ═══
function renderHeatmap(){
  const cont=document.getElementById('heatmap-container');if(!cont)return;
  const W=480,H=360,M={t:30,r:30,b:60,l:80};
  const gx=(W-M.l-M.r)/5,gy=(H-M.t-M.b)/5;
  function cellColor(probIdx,costIdx){
    const r=(4-probIdx)+costIdx;const t=r/8;let R,G,B;
    if(t<0.5){const u=t*2;R=Math.round(74+(201-74)*u);G=Math.round(122+(168-122)*u);B=Math.round(96+(76-96)*u)}
    else{const u=(t-0.5)*2;R=Math.round(201+(160-201)*u);G=Math.round(168+(64-168)*u);B=Math.round(76+(64-76)*u)}
    return 'rgba('+R+','+G+','+B+','+(0.15+t*0.35)+')';
  }
  let cells='';
  for(let cy=0;cy<5;cy++){for(let cx=0;cx<5;cx++){
    const x=M.l+cx*gx,y=M.t+cy*gy;
    cells+='<rect class="heatmap-cell" x="'+x+'" y="'+y+'" width="'+gx+'" height="'+gy+'" fill="'+cellColor(cx,4-cy)+'"/>';
  }}
  const variants=[{l:'A',p:2,c:3,chosen:true},{l:'B',p:3,c:1},{l:'C',p:4,c:0}];
  let markers='';
  variants.forEach(v=>{
    const cx=M.l+(v.p+0.5)*gx,cy=M.t+(4-v.c+0.5)*gy;
    const fill=v.chosen?'var(--gold)':'var(--card)',stroke=v.chosen?'var(--gold-dark)':'var(--text-2)';
    const tcol=v.chosen?'var(--text-inv)':'var(--text)';
    markers+='<g><circle class="heatmap-marker" cx="'+cx+'" cy="'+cy+'" r="24" fill="'+fill+'" stroke="'+stroke+'"/><text class="heatmap-marker-label" x="'+cx+'" y="'+cy+'" fill="'+tcol+'">'+v.l+'</text></g>';
  });
  let axisX='',axisY='';
  ['B. niska','Niska','Średnia','Wysoka','B. wysoka'].forEach((l,i)=>{const x=M.l+(i+0.5)*gx;axisX+='<text class="heatmap-tick" x="'+x+'" y="'+(H-M.b+18)+'" text-anchor="middle">'+l+'</text>'});
  ['B. wysoki','Wysoki','Średni','Niski','B. niski'].forEach((l,i)=>{const y=M.t+(i+0.5)*gy;axisY+='<text class="heatmap-tick" x="'+(M.l-12)+'" y="'+(y+3)+'" text-anchor="end">'+l+'</text>'});
  cont.innerHTML='<svg class="heatmap-svg" viewBox="0 0 '+W+' '+H+'">'+cells+markers+axisX+axisY+'<text class="heatmap-axis-label" x="'+(M.l+(W-M.l-M.r)/2)+'" y="'+(H-10)+'" text-anchor="middle">Prawdopodobieństwo sukcesu →</text><text class="heatmap-axis-label" x="'+(-H/2)+'" y="20" transform="rotate(-90)" text-anchor="middle">↑ Koszt porażki</text></svg>';
}

// ═══ DIFF ═══
const PISMO_V1='<h1>[Tytuł pisma]</h1><h2>A. Komparycja</h2><p><strong>[sąd]</strong></p><p>Sygn. [sygnatura] · [strona, rola]</p><h2>F. Petitum</h2><p>[wnoszę o...]</p><h2>Zarzuty</h2><p>1. [...]</p><p>[do uzupełnienia]</p>';
const PISMO_V2_PREVIEW='<h1>APELACJA</h1><h2>A. Komparycja</h2><p><strong>SA Katowice</strong> · II Wydział Karny · al. W. Korfantego 117/119 · 40-156 Katowice</p><p><em>za pośrednictwem:</em> <strong>SO Bielsko-Biała</strong> · III Wydział Karny</p><p>Sygn. II K 1329/24 · Oskarżony: Jan Kowalski, zam. ul. Przykładowa 15/3, 43-400 Cieszyn · Obrońca: adw. Dariusz Naharnowicz</p><h2>F. Petitum</h2><p>Na podstawie art. 444 KPK, art. 425 § 1 i 2 KPK, art. 427 § 1 i 2 KPK <strong>zaskarżam w całości</strong> wyrok SO B-B z 22.04.2026 i wnoszę o:</p><p><strong>I.</strong> uchylenie wyroku w całości i uniewinnienie oskarżonego;</p><p><strong>II.</strong> ewentualnie — uchylenie wyroku i przekazanie do ponownego rozpoznania;</p><p><strong>III.</strong> zasądzenie kosztów obrony.</p><h2>Zarzuty</h2><p><strong>1.</strong> obrazę art. 410 KPK w zw. z art. 7 KPK przez pominięcie zaświadczenia mBanku z 14.08.2024 o linii kredytowej PLN 500.000;</p><p><strong>2.</strong> obrazę art. 201 KPK przez oddalenie wniosku obrony o uzupełnienie opinii biegłego;</p><p><strong>3.</strong> obrazę art. 5 § 2 KPK;</p><p><strong>4.</strong> błąd w ustaleniach faktycznych co do wiedzy o braku możliwości realizacji.</p>';
function diffMark(a,b){
  const splA=a.split(/(?=<(?:h1|h2|p)\b)/i),splB=b.split(/(?=<(?:h1|h2|p)\b)/i);
  const norm=s=>s.replace(/<[^>]+>/g,'').replace(/\s+/g,' ').trim().toLowerCase();
  const setA=new Set(splA.map(norm)),setB=new Set(splB.map(norm));
  let added=0,removed=0,kept=0;
  const outA=splA.map(p=>{const n=norm(p);if(!n)return p;if(!setB.has(n)){removed++;return '<span class="diff-rm">'+p+'</span>'}kept++;return p}).join('');
  const outB=splB.map(p=>{const n=norm(p);if(!n)return p;if(!setA.has(n)){added++;return '<span class="diff-add">'+p+'</span>'}return p}).join('');
  return {outA:outA,outB:outB,added:added,removed:removed,kept:kept};
}
function renderDiff(){
  const d=diffMark(PISMO_V1,PISMO_V2_PREVIEW);
  document.getElementById('diff-left').innerHTML=d.outA;
  document.getElementById('diff-right').innerHTML=d.outB;
  document.getElementById('diff-stat-add').textContent=d.added+' fragmentów';
  document.getElementById('diff-stat-rm').textContent=d.removed+' fragmentów';
  document.getElementById('diff-stat-keep').textContent=d.kept+' fragmentów';
}
function toggleDiffView(){
  const dv=document.getElementById('diff-view'),ev=document.getElementById('editor-view'),lbl=document.getElementById('diff-toggle-label');
  if(dv.style.display==='none'||!dv.style.display){dv.style.display='block';if(ev)ev.style.display='none';lbl.textContent='⊞ Wróć do edytora';renderDiff()}
  else{dv.style.display='none';if(ev)ev.style.display='';lbl.textContent='Porównaj wersje v1 ↔ v2'}
}

// ═══ DROP ZONE ═══
function classifyFile(name){
  const n=name.toLowerCase();
  if(/akt|oskarz|zarzut|prokur/.test(n))return{cat:'przeciw',label:'Strona przeciwna'};
  if(/wyrok|postanow|sad/.test(n))return{cat:'sad',label:'Sąd'};
  if(/biegl|opinia/.test(n))return{cat:'bieg',label:'Biegły'};
  if(/protok|rozpraw|przesluch/.test(n))return{cat:'protok',label:'Protokół'};
  return{cat:'wlasne',label:'Własne'};
}
function pinpointSuggest(){return 'D-'+String(DOCS.length+1).padStart(2,'0')}
function handleFiles(files){
  if(!files||!files.length)return;
  const r=document.getElementById('drop-result');
  const items=Array.from(files).slice(0,5).map(f=>{
    const c=classifyFile(f.name),pp=pinpointSuggest();
    return '<div style="padding:10px 12px;background:var(--card);border-radius:8px;margin-bottom:8px"><strong>'+f.name+'</strong> · '+(f.size/1024).toFixed(1)+' KB<div class="row-fields"><div><span>Kategoria</span><strong>'+c.label+'</strong></div><div><span>Pinpoint</span><strong class="mono">'+pp+'</strong></div></div></div>';
  }).join('');
  r.innerHTML='<strong>Wykryto '+files.length+' plik(ów):</strong>'+items+'<div style="margin-top:10px;font-size:11px;color:var(--text-4)">Demo: w wersji produkcyjnej silnik wykonuje OCR i wpisuje do mapy akt.</div>';
  r.classList.add('show');
}
function initDropZone(){
  const dz=document.getElementById('drop-zone');if(!dz)return;
  const fi=document.getElementById('drop-file-input');
  ['dragenter','dragover'].forEach(ev=>dz.addEventListener(ev,e=>{e.preventDefault();dz.classList.add('dragover')}));
  ['dragleave','drop'].forEach(ev=>dz.addEventListener(ev,e=>{e.preventDefault();dz.classList.remove('dragover')}));
  dz.addEventListener('drop',e=>handleFiles(e.dataTransfer.files));
  if(fi)fi.addEventListener('change',e=>handleFiles(e.target.files));
}

// ═══ ALERT BOARD (zarządzenia na pulpicie) ═══
const ALERTS=[
  {kind:'crit',icon:'⏱',eyebrow:'Termin · 8 dni',title:'Apelacja w II K 1329/24',sub:'Złożenie do 26.05.2026 w SO B-B. Draft v2 — 60% gotowe.',when:'26.05.2026',tab:'pismo'},
  {kind:'crit',icon:'⚠',eyebrow:'Konflikt — sprawdzić',title:'Świadek Maria Lis (k. 227)',sub:'Sprawdzić w bazie klientów kancelarii. KEA § 22.',when:'PILNE',tab:'notatki'},
  {kind:'gold',icon:'★',eyebrow:'Decyzja strategiczna',title:'Wariant A — uniewinnienie',sub:'Zaakceptowany przez klienta 12.05.2026. Argumenty w opracowaniu.',when:'aktywne',tab:'strategia'},
  {kind:'warn',icon:'🔍',eyebrow:'Wewn. termin',title:'Audyt Gate 0–6',sub:'Margines 3 dni przed terminem apelacji. Uruchomić do 22.05.',when:'22.05.2026',tab:'audyt'},
  {kind:'gold',icon:'💼',eyebrow:'Sprawa cywilna',title:'I C 247/25 — rozprawa za 35 dni',sub:'Beta Sp. z o.o. vs DANACO. WPS 150 000 zł.',when:'22.06.2026',tab:'sprawy'},
  {kind:'crit',icon:'📋',eyebrow:'Skarga WSA · 15 dni',title:'II SA/Bk 89/26',sub:'Termin skargi do WSA Białystok upływa 02.06.2026.',when:'02.06.2026',tab:'sprawy'},
];
function renderAlertBoard(){
  const el=document.getElementById('alert-board');if(!el)return;
  el.innerHTML=ALERTS.map(a=>'<div class="alert-card '+a.kind+'" onclick="goTab(\''+a.tab+'\')"><div class="alert-card-ic">'+a.icon+'</div><div class="alert-card-body"><div class="alert-card-eyebrow">'+a.eyebrow+'</div><div class="alert-card-title">'+a.title+'</div><div class="alert-card-sub">'+a.sub+'</div><div class="alert-card-foot"><span class="when '+(a.kind==='crit'?'soon':'')+'">'+a.when+'</span><span>→ otwórz</span></div></div></div>').join('');
}

// ═══ KALENDARZ ═══
// Inicjalnie tylko stałe święta państwowe. Realne terminy (vault.terminy + localStorage.danaco_terminy)
// są wstrzykiwane przez renderKalendarzLive() w hub-nav.js z polami _src='vault' / _src='terminarz'.
const EVENTS=[
  {date:'2026-01-01',type:'swieto',title:'Nowy Rok'},
  {date:'2026-01-06',type:'swieto',title:'Trzech Króli'},
  {date:'2026-04-05',type:'swieto',title:'Wielkanoc'},
  {date:'2026-04-06',type:'swieto',title:'Poniedziałek Wielkanocny'},
  {date:'2026-05-01',type:'swieto',title:'Święto Pracy'},
  {date:'2026-05-03',type:'swieto',title:'Konstytucji 3 Maja'},
  {date:'2026-05-24',type:'swieto',title:'Zielone Świątki'},
  {date:'2026-06-04',type:'swieto',title:'Boże Ciało'},
  {date:'2026-08-15',type:'swieto',title:'Wniebowzięcie NMP / Święto Wojska Polskiego'},
  {date:'2026-11-01',type:'swieto',title:'Wszystkich Świętych'},
  {date:'2026-11-11',type:'swieto',title:'Niepodległości'},
  {date:'2026-12-25',type:'swieto',title:'Boże Narodzenie'},
  {date:'2026-12-26',type:'swieto',title:'II dzień Świąt Bożego Narodzenia'},
];
let CAL_YEAR=2026,CAL_MONTH=4,CAL_FILTER='all';
function calNav(d){CAL_MONTH+=d;if(CAL_MONTH<0){CAL_MONTH=11;CAL_YEAR--}else if(CAL_MONTH>11){CAL_MONTH=0;CAL_YEAR++}renderCalendar()}
function calToday(){const t=new Date();CAL_YEAR=t.getFullYear();CAL_MONTH=t.getMonth();renderCalendar()}
function __calEscAttr(s){ return String(s==null?'':s).replace(/&/g,'&amp;').replace(/"/g,'&quot;').replace(/</g,'&lt;').replace(/>/g,'&gt;'); }
function __calEscText(s){ return String(s==null?'':s).replace(/</g,'&lt;').replace(/>/g,'&gt;'); }

/* Klik w pojedynczy event w kalendarzu. Akcja zależy od źródła (_src):
   - 'terminarz' (localStorage.danaco_terminy) → otwiera potwierdzenie usunięcia
   - 'vault' (vault.cases[].terminy) → otwiera sprawę
   - inne / mocki / święta → tylko tooltip (no-op)
   Przycisk × na evencie wywołuje to samo, ale od razu jako 'del'. */
window.calEventAction = function(idx, mode, ev){
  try {
    if(ev){ ev.stopPropagation(); ev.preventDefault(); }
    const e = EVENTS[idx]; if(!e) return;
    const src = e._src || '';
    if(src === 'terminarz'){
      const opis = (e.title || 'termin') + (e.sygn ? ' · ' + e.sygn : '');
      if(mode === 'del' || confirm('Usunąć termin z kalendarza?\n\n' + opis)){
        try {
          const arr = (typeof __lsGet === 'function') ? __lsGet('danaco_terminy') : JSON.parse(localStorage.getItem('danaco_terminy')||'[]');
          const next = arr.filter(t => !(t.date === e.date && (t.nazwa||'') === e.title));
          if(typeof __lsSet === 'function') __lsSet('danaco_terminy', next);
          else localStorage.setItem('danaco_terminy', JSON.stringify(next));
        } catch(err){}
        // odśwież widoki + sidebar
        try { if(typeof renderKalendarzLive === 'function') renderKalendarzLive(); else renderCalendar(); } catch(err){}
        try { if(typeof renderTerminyLive === 'function') renderTerminyLive(); } catch(err){}
        try { if(typeof window.__odswiezCounters === 'function') window.__odswiezCounters(); } catch(err){}
        if(typeof toast === 'function') toast('Termin usunięty','ok');
      }
      return;
    }
    if(src === 'vault'){
      if(typeof openCase === 'function' && e._caseId){ openCase(e._caseId); return; }
      if(typeof toast === 'function') toast('Termin zaindeksowany z akt — usuwany przez ponowny indeks','warn');
      return;
    }
    // święta / mocki — nic nie robimy
  } catch(err){ console.warn('[DANACO] calEventAction', err); }
};

function renderCalendar(){
  const grid=document.getElementById('cal-grid');if(!grid)return;
  const months=['styczeń','luty','marzec','kwiecień','maj','czerwiec','lipiec','sierpień','wrzesień','październik','listopad','grudzień'];
  document.getElementById('cal-title').textContent=months[CAL_MONTH]+' '+CAL_YEAR;
  const heads=['Pon','Wt','Śr','Czw','Pt','Sob','Ndz'];
  let html=heads.map(h=>'<div class="cal-head">'+h+'</div>').join('');
  const firstDay=new Date(CAL_YEAR,CAL_MONTH,1);
  let offset=firstDay.getDay()-1;if(offset<0)offset=6;
  const lastDay=new Date(CAL_YEAR,CAL_MONTH+1,0).getDate();
  const today=new Date();const todayISO=today.toISOString().slice(0,10);
  for(let i=0;i<42;i++){
    const dayN=i-offset+1;let d,outClass='';
    if(dayN<1){d=new Date(CAL_YEAR,CAL_MONTH,dayN);outClass=' out'}
    else if(dayN>lastDay){d=new Date(CAL_YEAR,CAL_MONTH,dayN);outClass=' out'}
    else d=new Date(CAL_YEAR,CAL_MONTH,dayN);
    const iso=d.toISOString().slice(0,10);
    const wk=d.getDay();const weekend=(wk===0||wk===6)?' weekend':'';
    const isToday=(iso===todayISO)?' today':'';
    let evs=EVENTS.filter(e=>e.date===iso);
    if(CAL_FILTER!=='all')evs=evs.filter(e=>e.type===CAL_FILTER);
    const visible=evs.slice(0,3);const overflow=evs.length-visible.length;
    const evHtml=visible.map(e=>{
      const idx = EVENTS.indexOf(e);
      const src = e._src || '';
      const removable = (src === 'terminarz');
      const tip = (e.sygn?e.sygn+' · ':'') + (e.title||'') + (removable ? ' — kliknij aby usunąć' : (src==='vault'?' — kliknij aby otworzyć sprawę':''));
      const del = removable
        ? '<button class="cal-event-del" onclick="calEventAction('+idx+',\'del\',event)" title="Usuń termin" aria-label="Usuń">×</button>'
        : '';
      return '<span class="cal-event '+e.type+'" title="'+__calEscAttr(tip)+'" onclick="calEventAction('+idx+',\'click\',event)"><span class="cal-event-txt">'+__calEscText(e.title||'')+'</span>'+del+'</span>';
    }).join('');
    const overflowHtml=overflow>0?'<span class="cal-day-overflow">+ '+overflow+' więcej</span>':'';
    html+='<div class="cal-day'+outClass+weekend+isToday+'" onclick="addEventOnDay(\''+iso+'\')"><div class="cal-day-num">'+d.getDate()+'</div>'+evHtml+overflowHtml+'</div>';
  }
  grid.innerHTML=html;
}
document.querySelectorAll('.cal-filter').forEach(b=>b.addEventListener('click',()=>{document.querySelectorAll('.cal-filter').forEach(x=>x.classList.remove('active'));b.classList.add('active');CAL_FILTER=b.dataset.cf;renderCalendar()}));

// ═══ PRINT / EXPORT ═══
function printSection(secId){
  const sec=document.getElementById(secId);if(!sec)return;
  document.querySelectorAll('.print-target').forEach(el=>el.classList.remove('print-target'));
  sec.classList.add('print-target');
  document.body.classList.add('printing-section');
  setTimeout(()=>{window.print();setTimeout(()=>{sec.classList.remove('print-target');document.body.classList.remove('printing-section')},500)},100);
}
function exportDocx(secId,filename){
  const sec=document.getElementById(secId);if(!sec){alert('Brak sekcji');return}
  const kk=sec.querySelector('.kk, .memo-doc');
  const content=kk?kk.outerHTML:sec.innerHTML;
  const styles='<style>body{font-family:"Cambria",Georgia,serif;font-size:11pt;line-height:1.6;color:#222}h1{font-family:"Cormorant Garamond",Georgia,serif;font-size:22pt;font-weight:500;text-align:center;margin-bottom:10pt}h2{font-family:"Cormorant Garamond",Georgia,serif;font-size:14pt;font-weight:500;border-bottom:1px solid #B5A17C;padding-bottom:3pt;margin:18pt 0 8pt}table{width:100%;border-collapse:collapse;font-size:10pt;margin-top:6pt}td{padding:6pt 9pt;border:1px solid #ccc}.lab{background:#f3f2ee;font-weight:600;width:34%}p{margin:0 0 8pt}</style>';
  const doc='<!DOCTYPE html><html xmlns:o="urn:schemas-microsoft-com:office:office" xmlns:w="urn:schemas-microsoft-com:office:word"><head><meta charset="utf-8"><title>'+filename+'</title>'+styles+'</head><body>'+content+'</body></html>';
  const blob=new Blob([doc],{type:'application/msword'});
  const a=document.createElement('a');a.href=URL.createObjectURL(blob);a.download=filename+'.doc';document.body.appendChild(a);a.click();document.body.removeChild(a);URL.revokeObjectURL(a.href);
  toast('Eksport DOCX zapisany: '+filename+'.doc','ok');
}

// ═══ TOAST ═══
function toast(msg,kind){
  const t=document.getElementById('toast');t.className='toast '+(kind||'')+' show';t.textContent=msg;
  setTimeout(()=>t.classList.remove('show'),2800);
}

// ═══ STORAGE ═══
const STORE_KEY='danaco_store_v1';
function loadStore(){try{return JSON.parse(localStorage.getItem(STORE_KEY))||{}}catch(e){return{}}}
function saveStore(){
  const s={cases:CASES,docs:DOCS,fakty:FAKTY,twier:TWIER,okol:OKOL,events:EVENTS,alerts:ALERTS};
  localStorage.setItem(STORE_KEY,JSON.stringify(s));
}
function hydrateFromStore(){
  const s=loadStore();
  if(s.cases&&s.cases.length){CASES.length=0;s.cases.forEach(c=>CASES.push(c))}
  if(s.docs&&s.docs.length){DOCS.length=0;s.docs.forEach(d=>DOCS.push(d))}
  if(s.fakty&&s.fakty.length){FAKTY.length=0;s.fakty.forEach(f=>FAKTY.push(f))}
  if(s.twier&&s.twier.length){TWIER.length=0;s.twier.forEach(t=>TWIER.push(t))}
  if(s.okol&&s.okol.length){OKOL.length=0;s.okol.forEach(o=>OKOL.push(o))}
  if(s.events&&s.events.length){EVENTS.length=0;s.events.forEach(e=>EVENTS.push(e))}
  if(s.alerts&&s.alerts.length){ALERTS.length=0;s.alerts.forEach(a=>ALERTS.push(a))}
}
function resetStore(){if(confirm('Przywrócić dane demo? Zmiany zostaną utracone.')){localStorage.removeItem(STORE_KEY);location.reload()}}

// ═══ MODAL ═══
let MODAL_CURRENT=null;
function openModal(title,schema,data,onSubmit){
  MODAL_CURRENT={schema:schema,onSubmit:onSubmit,data:data||{}};
  document.getElementById('modal-title').textContent=title;
  const body=document.getElementById('modal-body');
  body.innerHTML=schema.map(f=>{
    const v=MODAL_CURRENT.data[f.name]||'';const req=f.required?'<span class="modal-field-required">*</span>':'';
    if(f.type==='textarea')return '<div class="modal-field"><label class="modal-field-label">'+f.label+req+'</label><textarea name="'+f.name+'" placeholder="'+(f.placeholder||'')+'">'+v+'</textarea>'+(f.help?'<span class="modal-field-help">'+f.help+'</span>':'')+'</div>';
    if(f.type==='select')return '<div class="modal-field"><label class="modal-field-label">'+f.label+req+'</label><select name="'+f.name+'">'+f.options.map(o=>'<option value="'+o.v+'"'+(v===o.v?' selected':'')+'>'+o.l+'</option>').join('')+'</select></div>';
    return '<div class="modal-field"><label class="modal-field-label">'+f.label+req+'</label><input type="'+(f.type||'text')+'" name="'+f.name+'" value="'+v+'" placeholder="'+(f.placeholder||'')+'">'+(f.help?'<span class="modal-field-help">'+f.help+'</span>':'')+'</div>';
  }).join('');
  document.getElementById('modal').classList.add('show');
  document.getElementById('modal-bg').classList.add('show');
  setTimeout(()=>{const first=body.querySelector('input,textarea,select');if(first)first.focus()},100);
}
function closeModal(){document.getElementById('modal').classList.remove('show');document.getElementById('modal-bg').classList.remove('show');MODAL_CURRENT=null}
function submitModal(){
  if(!MODAL_CURRENT)return;
  const body=document.getElementById('modal-body');
  const data={};
  for(const f of MODAL_CURRENT.schema){
    const el=body.querySelector('[name="'+f.name+'"]');
    if(!el)continue;
    data[f.name]=el.value.trim();
    if(f.required&&!data[f.name]){toast('Pole "'+f.label+'" jest wymagane','warn');el.focus();return}
  }
  try{MODAL_CURRENT.onSubmit(data);closeModal();saveStore()}catch(e){toast('Błąd: '+e.message,'warn')}
}

const SCHEMAS={
  sprawa:[
    {name:'sygnatura',label:'Sygnatura',required:true,placeholder:'np. II K 1329/24'},
    {name:'rodzaj',label:'Rodzaj sprawy',required:true,placeholder:'Karna · oszustwo'},
    {name:'sad',label:'Sąd',required:true,placeholder:'np. SO Bielsko-Biała'},
    {name:'rola',label:'Rola kancelarii',type:'select',options:[{v:'obrońca',l:'obrońca'},{v:'pełnomocnik powoda',l:'pełnomocnik powoda'},{v:'pełnomocnik pozwanego',l:'pełnomocnik pozwanego'},{v:'pełnomocnik skarżącego',l:'pełnomocnik skarżącego'}]},
    {name:'strona',label:'Strona (klient)',required:true},
    {name:'strona_przeciw',label:'Strona przeciwna'},
    {name:'wps',label:'WPS / wartość'},
    {name:'termin',label:'Najbliższy termin',type:'date',required:true},
    {name:'termin_label',label:'Nazwa terminu'},
    {name:'etap',label:'Etap aktualny'},
  ],
  doc:[
    {name:'nazwa',label:'Nazwa',required:true},
    {name:'cat',label:'Kategoria',type:'select',required:true,options:[{v:'wlasne',l:'Własne'},{v:'przeciw',l:'Strona przeciwna'},{v:'sad',l:'Sąd'},{v:'protok',l:'Protokół'},{v:'bieg',l:'Biegły'}]},
    {name:'karty',label:'Karty akt',required:true},{name:'data',label:'Data',type:'date',required:true},{name:'org',label:'Wystawca'},
    {name:'streszczenie',label:'Streszczenie',type:'textarea'},{name:'uwaga',label:'Uwagi obronne',type:'textarea'},
    {name:'kluczowy',label:'Kluczowy ★',type:'select',options:[{v:'false',l:'Nie'},{v:'true',l:'Tak'}]},
  ],
  fakt:[{name:'t',label:'Treść',required:true,type:'textarea'},{name:'p',label:'Pinpoint',required:true},{name:'ch',label:'Charakter',type:'select',options:[{v:'bezsporny',l:'bezsporny'},{v:'sporny',l:'sporny'},{v:'★ KLUCZOWY',l:'★ KLUCZOWY'}]}],
  twier:[{name:'t',label:'Twierdzenie',required:true,type:'textarea'},{name:'s',label:'Strona',type:'select',options:[{v:'prokuratura',l:'prokuratura'},{v:'obrona',l:'obrona'},{v:'powód',l:'powód'},{v:'pozwany',l:'pozwany'}]},{name:'status',label:'Status',type:'select',options:[{v:'sporny',l:'sporny'},{v:'udowodnione',l:'udowodnione'},{v:'odparte',l:'odparte'}]},{name:'dowod',label:'Dowód'}],
  okol:[{name:'t',label:'Okoliczność',required:true,type:'textarea'},{name:'zr',label:'Źródło'},{name:'funk',label:'Funkcja',type:'textarea'}],
  orz:[{name:'sygn',label:'Sygnatura',required:true},{name:'org',label:'Sąd · data',required:true},{name:'teza',label:'Teza',required:true,type:'textarea'},{name:'wykorz',label:'Wykorzystanie'}],
  event:[{name:'date',label:'Data',type:'date',required:true},{name:'type',label:'Typ',type:'select',required:true,options:[{v:'rozprawa',l:'Rozprawa'},{v:'termin',l:'Termin pisma'},{v:'opl',l:'Opłata'},{v:'notatka',l:'Przypomnienie'}]},{name:'title',label:'Tytuł',required:true},{name:'sygn',label:'Sygnatura sprawy'}],
  alert:[{name:'kind',label:'Poziom',type:'select',required:true,options:[{v:'crit',l:'KRYTYCZNY'},{v:'warn',l:'UWAGA'},{v:'gold',l:'INFO'},{v:'ok',l:'OK'}]},{name:'icon',label:'Ikona',required:true},{name:'eyebrow',label:'Nagłówek',required:true},{name:'title',label:'Tytuł',required:true},{name:'sub',label:'Opis',type:'textarea',required:true},{name:'when',label:'Etykieta',required:true},{name:'tab',label:'Klik prowadzi do',type:'select',options:[{v:'pulpit',l:'Pulpit'},{v:'sprawy',l:'Sprawy'},{v:'terminy',l:'Terminarz'},{v:'akta',l:'Dokumenty'}]}],
};

// ═══ CRUD ═══
function rerenderAll(){renderAlertBoard();renderPulpit();renderCases();renderTerminy();renderAkta();renderFakty();renderGates();renderCalendar();initCaseDropdown();const d=document.getElementById('case-dropdown');if(d)d.value=CURRENT_CASE.id}
function addCase(){openModal('Nowa sprawa',SCHEMAS.sprawa,null,d=>{const id=d.sygnatura.replace(/[ \/]/g,'_').replace(/[^a-zA-Z0-9_-]/g,'');const today=new Date().toISOString().slice(0,10);const dni=Math.ceil((new Date(d.termin)-new Date())/86400000);CASES.push({id:id,sygnatura:d.sygnatura,sad:d.sad,rodzaj:d.rodzaj,strona:d.strona,strona_przeciw:d.strona_przeciw||'(brak)',rola:d.rola||'pełnomocnik',utworzono:today,ostatnia_czynnosc:today,termin:d.termin,termin_label:d.termin_label||'Termin',termin_dni:Math.max(0,dni),termin_kategoria:dni<=10?'soon':dni<=30?'med':'far',status:dni<=10?'urgent':'active',statusLabel:dni<=10?'Pilne · '+dni+' dni':'W toku',wps:d.wps||'n/d',etap:d.etap||'I · wstępny'});toast('Dodano sprawę','ok');rerenderAll()})}
function deleteCase(id){if(!confirm('Usunąć '+id+'?'))return;const i=CASES.findIndex(c=>c.id===id);if(i<0)return;CASES.splice(i,1);if(CURRENT_CASE.id===id&&CASES.length){CURRENT_CASE=CASES[0];window.CURRENT_CASE=CURRENT_CASE;}saveStore();rerenderAll();toast('Usunięto','ok')}
function addDoc(){openModal('Dodaj dokument',SCHEMAS.doc,null,d=>{DOCS.push({id:'D-'+String(DOCS.length+1).padStart(2,'0'),cat:d.cat,nazwa:d.nazwa,karty:d.karty,data:d.data,org:d.org||'(brak)',streszczenie:d.streszczenie||'',uwaga:d.uwaga||'',kluczowy:d.kluczowy==='true'});toast('Dodano dokument','ok');saveStore();renderAkta();renderPulpit()})}
function addFakt(){openModal('Dodaj fakt',SCHEMAS.fakt,null,d=>{FAKTY.push({id:'F-'+String(FAKTY.length+1).padStart(2,'0'),t:d.t,p:d.p,ch:d.ch||'bezsporny'});toast('Dodano fakt','ok');saveStore();renderFakty()})}
function addTwier(){openModal('Dodaj twierdzenie',SCHEMAS.twier,null,d=>{TWIER.push({id:'T-'+String(TWIER.length+1).padStart(2,'0'),t:d.t,s:d.s||'obrona',dowod:d.dowod||'',status:d.status||'sporny'});toast('Dodano','ok');saveStore();renderFakty()})}
function addOkol(){openModal('Dodaj okoliczność',SCHEMAS.okol,null,d=>{OKOL.push({id:'O-'+String(OKOL.length+1).padStart(2,'0'),t:d.t,zr:d.zr||'',funk:d.funk||''});toast('Dodano','ok');saveStore();renderFakty()})}
function deleteFakt(id){if(!confirm('Usunąć '+id+'?'))return;const i=FAKTY.findIndex(f=>f.id===id);if(i>=0){FAKTY.splice(i,1);saveStore();renderFakty();toast('Usunięto','ok')}}
function deleteTwier(id){if(!confirm('Usunąć '+id+'?'))return;const i=TWIER.findIndex(f=>f.id===id);if(i>=0){TWIER.splice(i,1);saveStore();renderFakty();toast('Usunięto','ok')}}
function deleteOkol(id){if(!confirm('Usunąć '+id+'?'))return;const i=OKOL.findIndex(f=>f.id===id);if(i>=0){OKOL.splice(i,1);saveStore();renderFakty();toast('Usunięto','ok')}}
function addEvent(){openModal('Nowe wydarzenie',SCHEMAS.event,null,d=>{EVENTS.push(d);toast('Dodano','ok');saveStore();renderCalendar();renderTerminy()})}
function addEventOnDay(iso){openModal('Wydarzenie · '+iso,SCHEMAS.event,{date:iso,sygn:CURRENT_CASE.sygnatura},d=>{EVENTS.push(d);toast('Dodano','ok');saveStore();renderCalendar();renderTerminy()})}
function addAlert(){openModal('Nowe zarządzenie',SCHEMAS.alert,null,d=>{ALERTS.push(d);toast('Dodano','ok');saveStore();renderAlertBoard()})}
const ORZ_USER=[];
function addOrz(){openModal('Dodaj orzeczenie',SCHEMAS.orz,null,d=>{ORZ_USER.push(d);toast('Dodano','ok');renderOrzUser()})}
function renderOrzUser(){const el=document.getElementById('orz-user-list');if(!el)return;if(!ORZ_USER.length){el.innerHTML='<div class="text-3 f-sm" style="padding:14px;background:var(--surface);border-radius:10px">Brak orzeczeń dodanych ręcznie.</div>';return}el.innerHTML=ORZ_USER.map((o,i)=>'<div class="orz-item crud-item"><div class="orz-row"><span class="orz-sygn">'+o.sygn+'</span><span class="orz-org">'+o.org+'</span></div><div class="orz-teza">"'+o.teza+'"</div>'+(o.wykorz?'<div class="orz-meta">'+o.wykorz+'</div>':'')+'<div class="crud-actions"><button class="crud-btn danger" onclick="ORZ_USER.splice('+i+',1);renderOrzUser();toast(\'Usunięto\',\'ok\')">✕</button></div></div>').join('')}
const Z_USER=[];
function addZ(){openModal('Nowe zarządzenie',[{name:'title',label:'Tytuł',required:true},{name:'body',label:'Treść',type:'textarea',required:true},{name:'crit',label:'Krytyczne?',type:'select',options:[{v:'no',l:'Nie'},{v:'yes',l:'Tak'}]}],null,d=>{Z_USER.push({title:d.title,body:d.body,crit:d.crit==='yes',date:new Date().toLocaleDateString('pl-PL')});toast('Dodano','ok');renderZUser()})}
function renderZUser(){const el=document.getElementById('z-user-list');if(!el)return;el.innerHTML=Z_USER.map((z,i)=>'<div class="note '+(z.crit?'crit':'zarz')+' crud-item"><div class="note-h"><div class="note-t">'+z.title+'</div><div class="note-d">'+z.date+'</div></div><div class="note-b">'+z.body+'</div><div class="crud-actions"><button class="crud-btn danger" onclick="Z_USER.splice('+i+',1);renderZUser();toast(\'Usunięto\',\'ok\')">✕</button></div></div>').join('')}

// ═══ VISUAL ANALYTICS ═══
function renderAudytDonut(){
  const el=document.getElementById('audyt-donut-wrap');if(!el)return;
  const total=GATES.length,pass=GATES.filter(g=>g.cls==='ok').length,warn=GATES.filter(g=>g.cls==='warn').length,pending=total-pass-warn;
  const pct=Math.round((pass/total)*100);const C=2*Math.PI*80;
  const offPass=C-(pass/total)*C,offWarn=C-((pass+warn)/total)*C;
  el.innerHTML='<svg class="donut-svg" viewBox="0 0 200 200"><circle class="donut-track" cx="100" cy="100" r="80"/><circle class="donut-arc pending" cx="100" cy="100" r="80" stroke-dasharray="'+C+'" stroke-dashoffset="0" transform="rotate(-90 100 100)"/><circle class="donut-arc warn" cx="100" cy="100" r="80" stroke-dasharray="'+C+'" stroke-dashoffset="'+offWarn+'" transform="rotate(-90 100 100)"/><circle class="donut-arc pass" cx="100" cy="100" r="80" stroke-dasharray="'+C+'" stroke-dashoffset="'+offPass+'" transform="rotate(-90 100 100)"/><text class="donut-center-num" x="100" y="96">'+pct+'%</text><text class="donut-center-lab" x="100" y="125">gotowości</text></svg><div class="donut-stats"><div class="donut-stat"><div class="donut-stat-dot pass"></div><div class="donut-stat-name">Bramki PASS</div><div class="donut-stat-num">'+pass+' / '+total+'</div></div><div class="donut-stat"><div class="donut-stat-dot warn"></div><div class="donut-stat-name">W toku</div><div class="donut-stat-num">'+warn+'</div></div><div class="donut-stat"><div class="donut-stat-dot pending"></div><div class="donut-stat-name">Pending</div><div class="donut-stat-num">'+pending+'</div></div></div>';
}
function renderRatioRadar(){
  const el=document.getElementById('ratio-radar-wrap');if(!el)return;
  const layers=[{l:'Rekonstrukcja faktów',v:113},{l:'Normy oczywiste',v:140},{l:'Normy nieoczywiste',v:167},{l:'Pinpoint dowodowy',v:100},{l:'Selekcja armaty',v:100},{l:'Advocatus diaboli',v:167},{l:'Macierz ryzyka',v:100}];
  const cx=200,cy=200,R=140,N=layers.length;const scale=v=>Math.min(v,200)/200;
  const pts=layers.map((_,i)=>{const a=-Math.PI/2+i*(2*Math.PI/N);return{x:cx+Math.cos(a)*R*scale(layers[i].v),y:cy+Math.sin(a)*R*scale(layers[i].v)}});
  let grid='';[0.25,0.5,0.75,1].forEach(r=>{const g=layers.map((_,i)=>{const a=-Math.PI/2+i*(2*Math.PI/N);return(cx+Math.cos(a)*R*r)+','+(cy+Math.sin(a)*R*r)}).join(' ');grid+='<polygon class="radar-grid-poly" points="'+g+'"/>'});
  let axes='';layers.forEach((_,i)=>{const a=-Math.PI/2+i*(2*Math.PI/N);axes+='<line class="radar-axis" x1="'+cx+'" y1="'+cy+'" x2="'+(cx+Math.cos(a)*R)+'" y2="'+(cy+Math.sin(a)*R)+'"/>'});
  const tgt=layers.map((_,i)=>{const a=-Math.PI/2+i*(2*Math.PI/N);return(cx+Math.cos(a)*R*0.5)+','+(cy+Math.sin(a)*R*0.5)}).join(' ');
  let dots='';pts.forEach(p=>{dots+='<circle class="radar-dot" cx="'+p.x+'" cy="'+p.y+'" r="5"/>'});
  let labels='';layers.forEach((L,i)=>{const a=-Math.PI/2+i*(2*Math.PI/N);labels+='<text class="radar-label" x="'+(cx+Math.cos(a)*(R+30))+'" y="'+(cy+Math.sin(a)*(R+22))+'">'+L.l+'</text>'});
  el.innerHTML='<svg class="radar-svg" viewBox="0 0 400 400">'+grid+axes+'<polygon class="radar-target" points="'+tgt+'"/><polygon class="radar-area" points="'+pts.map(p=>p.x+','+p.y).join(' ')+'"/>'+dots+labels+'</svg><div><div style="font-size:11px;color:var(--text-4);letter-spacing:2px;text-transform:uppercase;font-weight:700;margin-bottom:10px">7-warstwowa diagnostyka</div><div style="font-family:var(--ff-s);font-size:22px;font-weight:500;color:var(--text);margin-bottom:14px">Wszystkie warstwy spełnione</div><div style="display:flex;flex-direction:column;gap:8px">'+layers.map(L=>'<div style="display:flex;justify-content:space-between;padding:6px 12px;background:var(--surface);border-radius:7px;font-size:12px"><span style="color:var(--text-2);font-weight:500">'+L.l+'</span><span class="mono" style="color:var(--gold-dark);font-weight:700">'+L.v+'%</span></div>').join('')+'</div></div>';
}
function renderLexBars(){
  const el=document.getElementById('lex-bars-wrap');if(!el)return;
  const data=[{l:'pokaz_artykul',cur:7,target:5,max:12},{l:'wzmocnij',cur:14,target:10,max:24},{l:'znajdź linię',cur:4,target:3,max:8},{l:'pokaz_komentarz',cur:3,target:2,max:6}];
  el.innerHTML='<div style="font-size:11px;color:var(--text-4);letter-spacing:2px;text-transform:uppercase;font-weight:700;margin-bottom:8px">Wykorzystanie LEX vs progi rygor</div>'+data.map(d=>{const cls=d.cur>=d.target?'over':'under';return '<div class="bars-row"><div class="bars-label">'+d.l+'</div><div class="bars-track"><div class="bars-fill '+cls+'" style="width:'+(d.cur/d.max*100)+'%"></div><div class="bars-target" style="left:'+(d.target/d.max*100)+'%" data-tgt="próg '+d.target+'"></div></div><div class="bars-value"><strong>'+d.cur+'</strong><span class="sep">/</span><span>'+d.target+'</span> '+(d.cur>=d.target?'<span class="pass">✓ PASS</span>':'<span style="color:var(--red)">UNDER</span>')+'</div></div>'}).join('');
}

// ═══ CASE-VIEW ROUTER ═══
// Per-sprawa zakładki — pokazywane jako horizontal tabs nad treścią
// Zredukowana lista 11 zakładek per-case. Każda absorbuje kilka starych:
//  - mapa     := mapa + etapy
//  - akta     := dokumenty/akta + powiazania + watki + pisma_meta
//  - lex      := orzecznictwo + materialy LEX dla sprawy
//  - analiza  := analiza + fakty/twierdzenia + strategia + ryzyka
//  - pisma    := pisma-sprawy + pismo Studio (edytor)
//  - historia := dziennik + audyt + sesje_claude + backupy
// Kolejność zakładek per wytyczne operatora (Task #38):
//   1. Pulpit sprawy        — 5 boxów (terminy/dokumenty/czynności/zarządzenia/notatki)
//   2. Akta sprawy          — pliki akt z OCR + podgląd + edycja
//   3. Karta kontrolna      — szablon 02 (Agent-1) — 6 sekcji
//   4. Mapa sprawy          — szablon 01 (Agent-1) — 14 sekcji
//   5. Analiza prawna       — szablon 03 (Agenci 2-6+0) — 7 sekcji
//   6. Memorandum/Dossier   — szablon 04 — 10 sekcji
//   7. Materiały LEX        — pliki LEX dla sprawy
//   8. Pisma procesowe      — szablon 05 (Agent-7→8→9)
//   9. Zarządzenia          — TODO sprawy
//  10. Notatki              — notatki kancelaryjne
//  11. Historia             — log + terminarz
const CASE_TABS=[
  {id:'pulpit-sprawy',    label:'Pulpit sprawy',     num:'1'},
  {id:'akta',             label:'Akta sprawy',       num:'2',  sec:'akta-sprawy'},
  {id:'karta',            label:'Karta kontrolna',   num:'3'},
  {id:'mapa',             label:'Mapa sprawy',       num:'4'},
  {id:'analiza',          label:'Analiza prawna',    num:'5'},
  {id:'memorandum',       label:'Memorandum',        num:'6'},
  {id:'lex',              label:'Materiały LEX',     num:'7',  sec:'lex-sprawa'},
  {id:'pisma-sprawy',     label:'Pisma procesowe',   num:'8'},
  {id:'todo-sprawy',      label:'Zarządzenia',       num:'9'},
  {id:'notatki-sprawy',   label:'Notatki',           num:'10'},
  {id:'korespondencja',   label:'Korespondencja',    num:'11', sec:'korespondencja'},
  {id:'historia',         label:'Historia',          num:'12'},
];
const GLOBAL_TABS=['pulpit','sprawy','terminy','akta','notatki','zarzadzenia','biblioteka','materialy-pom','wzory-pism','pisma-robocze','edytor-pism','szablony','skaner','ustawienia','konfiguracja-prompt','pozostale'];
const PER_CASE_TABS=CASE_TABS.map(t=>t.sec||t.id);

let IN_CASE_VIEW=false;
window.__inCaseView = false;   // mirror dla skryptów zewn. (hub-route-persist) — `let` nie trafia na window

function exitCaseView(){
  IN_CASE_VIEW=false;
  window.__inCaseView = false;
  // Sam case-view-block zostaje widoczny (zawsze block), ale zerujemy jego zawartość
  // — pusty cv-hdr i cv-tabs nie zajmuje miejsca (są w nim tylko pusty <div>).
  const cvHdr = document.getElementById('cv-hdr');   if(cvHdr) cvHdr.innerHTML='';
  const cvTabs = document.getElementById('cv-tabs'); if(cvTabs) cvTabs.innerHTML='';
  // Schowaj cały blok widoku sprawy żeby pasek mostu Claude (z hub-crm.js)
  // nie miał gdzie się przyczepić — pojawi się ponownie przy enterCaseView()
  const block = document.getElementById('case-view-block'); if(block) block.style.display='none';
}
function renderCaseViewHeader(){
  const c=CURRENT_CASE;
  // GUARD (problem 1): brak aktywnej sprawy albo brak kontenera nagłówka → nie renderuj.
  if(!c || !document.getElementById('cv-hdr')) return;
  const stCls=c.status==='urgent'?'urgent':c.status==='active'?'active':'waiting';
  // Pigułka Rygor i wszystkie inne dropdowny usunięte z głównego boxu (per wytyczne #32).
  // Tytuł sprawy + metadane są edytowalne przez przycisk „✎ Edytuj dane sprawy".
  // Termin obsługujemy bezpiecznie (vault.cases bez termina = '—').
  // Termin: 3 stany
  //   (a) realna data + dni policzone   → "Apelacja · 14 dni (10.06.2026)"
  //   (b) realna data ale brak dni (np. po awarii liczenia) → "Apelacja · (10.06.2026)"
  //   (c) sentinel 2099-12-31 / brak    → tylko etykieta "do ustalenia"
  const _isSentinel = c.termin === '2099-12-31' || !c.termin;
  let termTxt;
  if(_isSentinel){
    termTxt = esc(c.termin_label || '—');
  } else if(c.termin_dni != null && c.termin_label){
    termTxt = esc(c.termin_label) + ' · ' + esc(String(c.termin_dni)) + ' dni (' + new Date(c.termin).toLocaleDateString('pl-PL') + ')';
  } else if(c.termin_label){
    termTxt = esc(c.termin_label) + ' (' + new Date(c.termin).toLocaleDateString('pl-PL') + ')';
  } else {
    termTxt = '—';
  }
  const _dni = c.termin_dni;
  const termCol = (c.termin_kategoria==='past' || (typeof _dni==='number' && _dni < 0)) ? 'var(--red)'
                : (c.termin_kategoria==='soon' || (typeof _dni==='number' && _dni <= 7)) ? 'var(--red)'
                : (c.termin_kategoria==='med'  || (typeof _dni==='number' && _dni <= 30)) ? 'var(--amber,#8a6820)'
                : 'var(--text)';
  // Tytuł nagłówka = SYGNATURA (klient pokazywany w subtitule i metadanych).
  // Pozwala odróżnić sprawy po sygnaturze, nawet gdy klientem jest sam operator.
  const tytul = esc(c.sygnatura || c.klient || c.folder || 'Sprawa');
  const sub_klient = c.klient ? ' · '+esc(c.klient) : '';
  // Badge „ARCHIWUM" — gdy sprawa wykryta jako zakończona (wyrok prawomocny / umorzenie / explicit status).
  // Detekcja zgodna z window.__isArchivedCase z hub-nav.js; fallback inline gdyby helper nieładowny.
  const _isArch = (typeof window.__isArchivedCase === 'function')
    ? window.__isArchivedCase(c)
    : (/(zakończ|prawomocn|umorz|archiwum)/i.test(c.etap||'') || ['closed','archived','archiwum'].includes(String(c.status||'').toLowerCase()));
  const archBadge = _isArch
    ? '<span style="font:700 11px JetBrains Mono,monospace;color:var(--gold-dark,#aa8748);background:var(--gold-ghost,#f7f0e0);border:1px solid var(--gold,#aa8748);padding:4px 10px;border-radius:5px;letter-spacing:1.5px;margin-right:6px">📦 ARCHIWUM</span>'
    : '';
  // ── Toggle: doręczenia przez Portal Informacyjny + gwiazdka priorytetu ──
  const _vr = c._vault_raw || {};
  const _pi   = (c.portal_doreczenia !== undefined ? c.portal_doreczenia : _vr.portal_doreczenia) === true;
  const _prio = (c._priority !== undefined ? c._priority : _vr._priority) === true;
  const piBtn = '<button id="cv-pi-btn" onclick="event.stopPropagation();window.toggleCasePortal&&toggleCasePortal()" data-tip="Doręczenia elektroniczne przez Portal Informacyjny — kliknij, aby przełączyć (podświetlona = aktywne)" style="font:700 11px JetBrains Mono,monospace;letter-spacing:1px;padding:4px 10px;border-radius:5px;cursor:pointer;margin-right:6px;'
    + (_pi
      ? 'color:#fff;background:var(--green,#2e7d4f);border:1px solid var(--green,#2e7d4f);box-shadow:0 0 0 2px rgba(46,125,79,0.18)'
      : 'color:var(--text-4,#999);background:transparent;border:1px dashed var(--border,#ccc);opacity:0.55')
    + '">📨 PORTAL INFORMACYJNY' + (_pi ? ' · AKTYWNE' : '') + '</button>';
  const prioBtn = '<button id="cv-prio-btn" onclick="event.stopPropagation();window.toggleCasePriority&&toggleCasePriority()" data-tip="Oznacz sprawę gwiazdką jako priorytetową — widoczna na liście spraw i w sidebarze" style="font:700 16px system-ui;line-height:1;padding:3px 9px;border-radius:5px;cursor:pointer;margin-right:6px;'
    + (_prio
      ? 'color:#fff;background:var(--gold,#aa8748);border:1px solid var(--gold,#aa8748);box-shadow:0 0 0 2px rgba(170,135,72,0.25)'
      : 'color:var(--text-4,#999);background:transparent;border:1px dashed var(--border,#ccc);opacity:0.55')
    + '">' + (_prio ? '★' : '☆') + '</button>';
  document.getElementById('cv-hdr').innerHTML=
    '<button class="cv-back" onclick="exitCaseView();goTab(\'sprawy\')">← Wszystkie sprawy</button>'+
    '<div class="cv-title-row">'+
      '<div class="cv-sygn"'+(_isArch?' style="color:var(--text-3,#777)"':'')+'>'+tytul+'</div>'+
      prioBtn+
      archBadge+
      piBtn+
      (c.statusLabel ? '<span class="cv-status '+stCls+'">'+esc(c.statusLabel)+'</span>' : '')+
      '<button class="btn ghost sm" onclick="openMetadaneClaude()" data-tip="Pobierz metadane sprawy z akt przez Claude.ai — kopiuje prompt + otwiera Claude, potem wkleisz zwrot JSON i aplikacja sama wypełni baner" style="margin-left:auto">🤖 Metadane z akt (Claude)</button>'+
      '<button class="btn ghost sm" onclick="window.openEwidencjaModal&&openEwidencjaModal()" data-tip="Edytuj ewidencję sprawy: dodawaj kolejne sygnatury, organy, przedmioty i terminy równoległych postępowań">＋ Ewidencja</button>'+
      '<button class="btn ghost sm" onclick="openCaseEditModal()" data-tip="Edytuj metadane sprawy: tytuł, strony, sąd, WPS, etap, termin">✎ Edytuj dane sprawy</button>'+
      '<button class="btn ghost sm" onclick="window.deleteCaseHub&&deleteCaseHub()" data-tip="Usuń sprawę z aplikacji — wpis znika z rejestru, folder akt trafia bezpiecznie do _usuniete (do odzyskania ręcznie)" style="color:var(--red,#a04040)">🗑 Usuń sprawę</button>'+
    '</div>'+
    // Podtytuł: ręczny override (podtytul z ewidencji) albo Przedmiot + strona przeciwna
    // — bez powtarzania własnego nazwiska i roli (hub-sprawa-akcje.js / danacoSubtytul)
    '<div class="cv-sub">'+(typeof window.danacoSubtytul==='function'
      ? window.danacoSubtytul(c)
      : esc(c.rodzaj||'')+(c.rola?' · '+esc(c.rola):'')+sub_klient)+'</div>'+
    // Ewidencja sprawy — wielowartościowa (hub-sprawa-akcje.js); fallback: stary układ
    (typeof window.renderEwidencjaMeta === 'function'
      ? window.renderEwidencjaMeta(c, {termCol: termCol, termTxt: termTxt})
      : '<dl class="cv-meta">'+
        '<div class="cv-meta-item"><dt>Strona (klient)</dt><dd class="bold">'+esc(c.klient||c.strona||'—')+'</dd></div>'+
        '<div class="cv-meta-item"><dt>Strona przeciwna</dt><dd>'+esc(c.strona_przeciw||'—')+'</dd></div>'+
        '<div class="cv-meta-item"><dt>Sąd</dt><dd>'+esc(c.sad||'—')+'</dd></div>'+
        '<div class="cv-meta-item"><dt>WPS / wartość</dt><dd>'+esc(c.wps||'—')+'</dd></div>'+
        '<div class="cv-meta-item"><dt>Data wniesienia</dt><dd>'+esc(c.data_poczatkowa||'—')+'</dd></div>'+
        '<div class="cv-meta-item"><dt>Etap</dt><dd class="bold">'+esc(c.etap||'—')+'</dd></div>'+
        '<div class="cv-meta-item"><dt>Najbliższy termin</dt><dd class="bold" style="color:'+termCol+'">'+termTxt+'</dd></div>'+
        '</dl>')+
    // Pasek przycisków Claude.ai — 5 szablonów + pełna synteza
    // Pełna synteza (Agent-0 Orchestrator) generuje wszystkie 5 artefaktów za jednym uruchomieniem
    '<div class="cv-claude-bar" style="display:flex;gap:8px;flex-wrap:wrap;margin-top:14px;padding-top:14px;border-top:1px dashed var(--border);align-items:center">'+
      '<button class="btn gold sm" onclick="openSzablonModal(\'mapa_sprawy\')" data-tip="Bootstrap akt + inwentaryzacja: 14 sekcji 1:1 z silnikiem (Agent-1). Plik: Mapa_sprawy_{sygn}_vN.docx">🗺 Mapa sprawy</button>'+
      '<button class="btn gold sm" onclick="openSzablonModal(\'karta_kontrolna\')" data-tip="Metadane + relacja dokument↔załącznik + 8 locków + 13 warunków konsolidacji + bramka do pisma (Agent-1). Plik: Karta_kontrolna_{sygn}_vN.docx">🗂 Karta kontrolna</button>'+
      '<button class="btn gold sm" onclick="openSzablonModal(\'analiza_prawna\')" data-tip="Kompleksowa analiza (agenci 2–6 + Orchestrator): 7 sekcji 1:1 z silnikiem. Plik: Analiza_prawna_{sygn}_vN.docx">⚖ Analiza prawna</button>'+
      '<button class="btn gold sm" onclick="openSzablonModal(\'memorandum_dossier\')" data-tip="Memorandum na rozprawę: 10 sekcji 1:1 z silnikiem. Syntetyzuje Mapę + Kartę + Analizę. Plik: Dossier_{sygn}_vN.docx">📋 Dossier sprawy</button>'+
      '<button class="btn gold sm" onclick="openSzablonModal(\'pismo_procesowe\')" data-tip="Pełne pismo procesowe (Agent-7 brief → Agent-8 pismo A–J → Agent-9 audyt). Format sądowy, bez brandingu. Plik: Pismo_{rodzaj}_{sygn}_vN.docx">✍ Pismo procesowe</button>'+
      '<span style="border-left:1px solid var(--border-subtle);height:24px;margin:0 4px"></span>'+
      '<button class="btn" onclick="openSzablonModal(\'pelna_synteza\')" data-tip="Pełna analiza: Agent-0 Orchestrator generuje WSZYSTKIE artefakty za jednym razem (Mapa+Karta+Analiza+Dossier). Sekcje aplikacji wypełniają się automatycznie po wgraniu wyniku." style="background:linear-gradient(135deg,#1A4D2E,#2D6A4F);color:#fff;border:none">🤖 Pełna analiza sprawy przez Claude</button>'+
    '</div>';
}
function renderCaseViewTabs(active){
  const host=document.getElementById('cv-tabs');
  if(!host) return; // GUARD (problem 1)
  // OPTYMALIZACJA (problem 3): pasek zakładek budujemy raz; potem tylko przełączamy .active
  // zamiast burzyć i odtwarzać DOM przy każdym przełączeniu zakładki.
  if(host.children.length === CASE_TABS.length){
    host.querySelectorAll('.cv-tab').forEach(x=>x.classList.toggle('active', x.getAttribute('data-tabid')===active));
    return;
  }
  host.innerHTML=CASE_TABS.map(t=>{
    return '<button class="cv-tab'+(active===t.id?' active':'')+'" data-tabid="'+t.id+'" onclick="switchCaseTab(\''+t.id+'\')"><span>'+t.label+'</span></button>';
  }).join('');
}
// Po zmianie vault (zapis/auto-sync) nagłówek sprawy może być nieaktualny —
// zresetuj znacznik, żeby najbliższy switchCaseTab przebudował cv-hdr.
window.addEventListener('danaco-vault-changed', function(){ window.__cvHdrCase = null; });

// ═══════════════════════════════════════════════════════════════
//  MODAL: Edycja metadanych sprawy
//  Pola edytowalne: klient (tytuł sprawy), strona_przeciw, sad, wps, etap,
//  najbliższy termin (data + label) — zapis przez POST /api/case/{id}/merge.
// ═══════════════════════════════════════════════════════════════
//  MODAL: Pobierz metadane sprawy z akt przez Claude.ai
//  1. Kopiuje prompt z szablony/metadane_sprawy.md do schowka
//  2. Otwiera claude.ai/new w nowej karcie
//  3. Operator wkleja akta w Claude, dostaje JSON, kopiuje JSON
//  4. Wraca do aplikacji, wkleja JSON w textarea
//  5. Klika „Wczytaj metadane" → JSON parsowany i merge do vault.cases
// ═══════════════════════════════════════════════════════════════
window.openMetadaneClaude = async function(){
  const c = CURRENT_CASE;
  if(!c){ if(window.toast) window.toast('Brak aktywnej sprawy','warn'); return; }

  // Pobierz prompt z szablonu (render z podstawieniem placeholderów jeśli są)
  let promptText = '';
  try {
    const r = await fetch('/api/szablony/metadane_sprawy/render?case_id=' + encodeURIComponent(c.id), {cache:'no-store'});
    if(r.ok){
      const j = await r.json();
      promptText = j.tresc_renderowana || j.tresc || j.rendered || j.content || '';
    }
  } catch(e){ console.warn('[meta-claude] fetch szablon', e); }

  if(!promptText){
    // Fallback — wbudowany prompt (gdyby endpoint zawiódł)
    promptText = `Na podstawie załączonych akt sprawy ustal metadane i zwróć WYŁĄCZNIE jeden obiekt JSON w bloku \`\`\`json\`\`\` o stałych kluczach:\n\n{\n  "sygnatura": null,\n  "strona_klient": null,\n  "rola_procesowa": null,\n  "strona_przeciwna": null,\n  "sad_wydzial": null,\n  "rezim_prawny": null,\n  "wps_wartosc": null,\n  "data_wniesienia": null,\n  "etap_sprawy": null,\n  "termin_najblizszy_data": null,\n  "termin_najblizszy_opis": null,\n  "naglowek_opis": null\n}\n\nDaty w formacie YYYY-MM-DD. Nieustalone wartości → null. Bez tekstu przed/po JSON.`;
  }

  // Kopiuj prompt do schowka
  try {
    await navigator.clipboard.writeText(promptText);
  } catch(e){
    const ta = document.createElement('textarea');
    ta.value = promptText; ta.style.position='fixed'; ta.style.left='-9999px';
    document.body.appendChild(ta); ta.select(); document.execCommand('copy'); document.body.removeChild(ta);
  }

  // (NIE otwieramy Claude.ai automatycznie — operator wklei prompt ręcznie w swojej rozmowie)

  // Otwórz modal z polem do wklejenia JSON-a
  let m = document.getElementById('meta-claude-modal');
  if(m) m.remove();
  m = document.createElement('div');
  m.id = 'meta-claude-modal';
  m.style.cssText = 'position:fixed;inset:0;background:rgba(0,0,0,0.50);z-index:10000;display:flex;align-items:center;justify-content:center;padding:20px';
  const escH = (s)=>String(s==null?'':s).replace(/[&<>"]/g,ch=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[ch]));
  m.innerHTML = `
    <div class="crm-modal-card" style="max-width:680px;width:100%;max-height:92vh;display:flex;flex-direction:column">
      <div class="crm-modal-h" style="flex:0 0 auto">
        <h3>🤖 Metadane z akt — Claude.ai</h3>
        <button class="crm-modal-x" onclick="document.getElementById('meta-claude-modal').remove()">✕</button>
      </div>
      <div class="crm-modal-body" style="flex:1;overflow-y:auto">
        <div style="padding:14px 16px;background:var(--gold-ghost);border-left:3px solid var(--gold);border-radius:6px;margin-bottom:14px;font:400 13px/1.6 system-ui;color:var(--text)">
          <strong>✓ Prompt skopiowany do schowka.</strong> Otwórz <strong>swoją</strong> rozmowę w Claude (osobne okno/karta) i wklej.<br>
          <span style="color:var(--text-2)">
            1. W swojej rozmowie z Claude załącz akta sprawy (drag&drop PDF/DOCX) — TO JEST KRYTYCZNE, bez tego Claude zmyśla<br>
            2. Wklej skopiowany prompt (Ctrl+V)<br>
            3. Otrzymaj odpowiedź JSON, skopiuj cały blok <code>json</code><br>
            4. Wróć tutaj i wklej JSON poniżej → kliknij „Wczytaj metadane"
          </span>
        </div>
        <label class="fld-label">JSON odpowiedzi z Claude (wklej cały blok <code>json</code>, parser sobie poradzi)</label>
        <textarea id="meta-claude-json" class="fld-input" style="min-height:240px;font:400 12.5px/1.5 'JetBrains Mono',Consolas,monospace;resize:vertical" placeholder='\`\`\`json&#10;{&#10;  "sygnatura": "I C 123/25",&#10;  "strona_klient": "...",&#10;  ...&#10;}&#10;\`\`\`'></textarea>
        <div id="meta-claude-status" style="margin-top:10px;font:400 12px/1.5 system-ui;color:var(--text-3);min-height:20px"></div>
        <div id="meta-claude-preview" style="margin-top:10px"></div>
      </div>
      <div class="crm-modal-foot" style="flex:0 0 auto;display:flex;gap:8px;justify-content:flex-end;padding:14px 22px;border-top:1px solid var(--border-subtle);background:var(--surface);flex-wrap:wrap">
        <button class="btn ghost sm" id="meta-claude-copy-again" data-tip="Kopiuje prompt do schowka jeszcze raz">📋 Kopiuj prompt</button>
        <button class="btn ghost sm" onclick="document.getElementById('meta-claude-modal').remove()">Anuluj</button>
        <button class="btn gold sm" id="meta-claude-apply" onclick="applyMetadaneJSON()">💾 Wczytaj metadane</button>
      </div>
    </div>`;
  document.body.appendChild(m);

  // Bind przyciski stopki — bez inline onclick (uniknięcie problemów z escape JSON w atrybucie)
  // Prompt zachowujemy w closure i odwołujemy się przez listener.
  const copyAgainBtn = document.getElementById('meta-claude-copy-again');
  if(copyAgainBtn) copyAgainBtn.addEventListener('click', async () => {
    try {
      await navigator.clipboard.writeText(promptText);
      if(typeof toast === 'function') toast('Prompt skopiowany ponownie', 'ok');
    } catch(e){
      const ta = document.createElement('textarea');
      ta.value = promptText; ta.style.position='fixed'; ta.style.left='-9999px';
      document.body.appendChild(ta); ta.select(); document.execCommand('copy'); document.body.removeChild(ta);
      if(typeof toast === 'function') toast('Prompt skopiowany (fallback)', 'ok');
    }
  });
  // Przycisk „Otwórz Claude.ai" zniesiony — operator otwiera Claude samodzielnie.

  // Auto-preview po wklejeniu
  const ta = document.getElementById('meta-claude-json');
  ta.addEventListener('input', () => {
    const parsed = parseMetadaneJSON(ta.value);
    const status = document.getElementById('meta-claude-status');
    const preview = document.getElementById('meta-claude-preview');
    if(!ta.value.trim()){ status.textContent = ''; preview.innerHTML = ''; return; }
    if(!parsed.ok){
      status.style.color = 'var(--red)';
      status.textContent = '✗ ' + parsed.error;
      preview.innerHTML = '';
      return;
    }
    status.style.color = 'var(--green)';
    status.textContent = '✓ JSON wykryty — ' + Object.keys(parsed.data).length + ' pól. Kliknij „Wczytaj metadane".';
    preview.innerHTML = renderMetaPreview(parsed.data);
  });
};

// Parsuje JSON odpowiedź Claude — toleruje bloki ```json...``` i okłady tekstem.
window.parseMetadaneJSON = function(text){
  if(!text || !text.trim()) return {ok:false, error:'Pusty wynik'};
  // Wyciągnij blok ```json ... ```
  let m = text.match(/```\s*json\s*\n([\s\S]*?)\n```/i);
  let raw = m ? m[1] : text;
  // Jeśli nadal nie czysty JSON, spróbuj wyciąć od pierwszego { do ostatniego }
  if(!raw.trim().startsWith('{')){
    const a = raw.indexOf('{');
    const b = raw.lastIndexOf('}');
    if(a >= 0 && b > a) raw = raw.slice(a, b + 1);
  }
  try {
    const obj = JSON.parse(raw);
    if(typeof obj !== 'object' || Array.isArray(obj)) return {ok:false, error:'JSON nie jest obiektem'};
    return {ok:true, data: obj};
  } catch(e){
    return {ok:false, error:'Niepoprawny JSON: ' + e.message.slice(0,120)};
  }
};

// Mapowanie kluczy z JSON Claude → pola vault.cases
window.__METADANE_KEY_MAP = {
  sygnatura:                 'sygnatura',
  strona_klient:             'klient',
  rola_procesowa:            'rola',
  strona_przeciwna:          'strona_przeciw',
  sad_wydzial:               'sad',
  rezim_prawny:              'rodzaj',
  wps_wartosc:               'wps',
  data_wniesienia:           'data_poczatkowa',
  etap_sprawy:               'etap',
  termin_najblizszy_data:    'termin',
  termin_najblizszy_opis:    'termin_label',
  naglowek_opis:             'opis_naglowka',
};

window.renderMetaPreview = function(data){
  const map = window.__METADANE_KEY_MAP;
  const escH = (s)=>String(s==null?'':s).replace(/[&<>"]/g,ch=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[ch]));
  const labels = {
    sygnatura:'Sygnatura', klient:'Klient', rola:'Rola', strona_przeciw:'Strona przeciwna',
    sad:'Sąd', rodzaj:'Reżim prawny', wps:'WPS', data_poczatkowa:'Data wniesienia',
    etap:'Etap', termin:'Termin (data)', termin_label:'Termin (opis)', opis_naglowka:'Opis nagłówka',
  };
  const rows = Object.keys(map).map(k => {
    const v = data[k];
    const lab = labels[map[k]] || map[k];
    const val = v == null || v === '' ? '<span style="color:var(--text-4);font-style:italic">— (nie ustalone)</span>' : escH(String(v));
    return `<div style="display:flex;gap:10px;padding:5px 0;border-bottom:1px dashed var(--border-subtle)">
      <div style="min-width:180px;color:var(--text-3);font:500 11.5px system-ui;text-transform:uppercase;letter-spacing:0.04em">${escH(lab)}</div>
      <div style="flex:1;font:400 13px system-ui;color:var(--text)">${val}</div>
    </div>`;
  }).join('');
  return `<div style="background:var(--card);border:1px solid var(--border);border-radius:8px;padding:14px 18px;margin-top:8px">
    <div style="font:600 11px system-ui;color:var(--gold-dark);text-transform:uppercase;letter-spacing:0.08em;margin-bottom:8px">Podgląd wartości do wczytania</div>
    ${rows}
  </div>`;
};

window.applyMetadaneJSON = async function(){
  const c = CURRENT_CASE;
  if(!c){ toast('Brak aktywnej sprawy','warn'); return; }
  const ta = document.getElementById('meta-claude-json');
  if(!ta) return;
  const parsed = parseMetadaneJSON(ta.value);
  if(!parsed.ok){ toast('Błąd parsowania: ' + parsed.error, 'warn'); return; }

  const map = window.__METADANE_KEY_MAP;
  const patch = {};
  for(const ck of Object.keys(map)){
    const v = parsed.data[ck];
    if(v == null || v === '') continue;   // null/brak — nie nadpisuj
    patch[map[ck]] = v;
  }
  // Specjalne pole: termin_label — gdy nie podano daty, ustawiamy etykietę „do ustalenia"
  if(!patch.termin && parsed.data.termin_najblizszy_opis){
    patch.termin_label = parsed.data.termin_najblizszy_opis;
  }
  if(!Object.keys(patch).length){ toast('JSON nie zawiera żadnych ustalonych pól','warn'); return; }

  try {
    const r = await fetch('/api/case/' + encodeURIComponent(c.id) + '/merge', {
      method:'POST', headers:{'Content-Type':'application/json'},
      body: JSON.stringify(patch),
    });
    if(!r.ok) throw new Error('HTTP ' + r.status);
    toast('✓ Metadane sprawy zaktualizowane (' + Object.keys(patch).length + ' pól)','ok');
    document.getElementById('meta-claude-modal').remove();
    // Odśwież vault i baner
    if(typeof reloadVault === 'function') await reloadVault();
    // Zaktualizuj CURRENT_CASE z nowych danych
    if(window.__VAULT_BY_FOLDER && window.__VAULT_BY_FOLDER[c.folder]){
      Object.assign(CURRENT_CASE, window.__VAULT_BY_FOLDER[c.folder]);
    }
    if(typeof renderCaseViewHeader === 'function') renderCaseViewHeader();
  } catch(e){
    toast('Błąd zapisu: ' + e.message, 'warn');
  }
};

window.openCaseEditModal = function(){
  const c = CURRENT_CASE;
  if(!c){ if(window.toast) window.toast('Brak aktywnej sprawy','warn'); return; }
  let m = document.getElementById('case-edit-modal');
  if(!m){
    m = document.createElement('div');
    m.id = 'case-edit-modal';
    m.style.cssText = 'position:fixed;inset:0;background:rgba(0,0,0,0.50);z-index:10000;display:flex;align-items:center;justify-content:center;padding:20px';
    document.body.appendChild(m);
  }
  const esc = (s)=>String(s==null?'':s).replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));
  m.innerHTML = `
    <div class="crm-modal-card" style="max-width:680px;width:100%;max-height:92vh;display:flex;flex-direction:column">
      <div class="crm-modal-h" style="flex:0 0 auto"><h3>✎ Edycja danych sprawy</h3>
        <button class="crm-modal-x" onclick="document.getElementById('case-edit-modal').remove()">✕</button>
      </div>
      <div class="crm-modal-body" style="flex:1 1 auto;overflow-y:auto">
        <label class="crm-field"><span>Tytuł / klient (strona, dla której prowadzisz sprawę)</span>
          <input id="ced-klient" type="text" value="${esc(c.klient||c.strona||'')}">
        </label>
        <label class="crm-field"><span>Strona przeciwna / organ</span>
          <input id="ced-przeciw" type="text" value="${esc(c.strona_przeciw||'')}">
        </label>
        <div style="display:grid;grid-template-columns:1fr 1fr;gap:12px">
          <label class="crm-field"><span>Sąd / Organ</span>
            <input id="ced-sad" type="text" value="${esc(c.sad||'')}">
          </label>
          <label class="crm-field"><span>Sygnatura</span>
            <input id="ced-sygn" type="text" value="${esc(c.sygnatura||'')}">
          </label>
        </div>
        <div style="display:grid;grid-template-columns:1fr 1fr;gap:12px">
          <label class="crm-field"><span>WPS / wartość przedmiotu sporu</span>
            <input id="ced-wps" type="text" value="${esc(c.wps||'')}">
          </label>
          <label class="crm-field"><span>Rola operatora</span>
            <select id="ced-rola">
              ${['—','powód','pozwany','wnioskodawca','uczestnik','obrońca','pełnomocnik powoda','pełnomocnik pozwanego','pełnomocnik skarżącego','oskarżyciel posiłkowy']
                .map(r=>`<option value="${esc(r==='—'?'':r)}" ${(c.rola||'')===r?'selected':''}>${esc(r)}</option>`).join('')}
            </select>
          </label>
        </div>
        <div style="display:grid;grid-template-columns:1fr 1fr;gap:12px">
          <label class="crm-field"><span>Etap procesowy</span>
            <input id="ced-etap" type="text" value="${esc(c.etap||'')}">
          </label>
          <label class="crm-field"><span>Reżim procesowy</span>
            <select id="ced-rezim">
              ${['—','KPC','KPK','KPA','PPSA','OP','KP'].map(r=>{
                const v = r==='—'?'':r;
                return `<option value="${esc(v)}" ${(c.rezim||'')===v?'selected':''}>${esc(r)}</option>`;
              }).join('')}
            </select>
          </label>
        </div>
        <div style="display:grid;grid-template-columns:1fr 1fr;gap:12px">
          <label class="crm-field"><span>Data wniesienia sprawy (z pierwszego dokumentu rozpoczynającego sprawę)</span>
            <input id="ced-data-pocz" type="date" value="${esc((c.data_poczatkowa||'').slice(0,10))}">
          </label>
          <div></div>
        </div>
        <div style="margin-top:14px;padding:12px 14px;background:var(--gold-ghost);border-radius:6px;border:1px solid var(--gold)">
          <div style="font:600 12px system-ui;color:var(--gold-dark);margin-bottom:8px">⏰ Najbliższy termin</div>
          <div style="display:grid;grid-template-columns:1fr 1fr;gap:12px">
            <label class="crm-field"><span>Data terminu</span>
              <input id="ced-term-data" type="date" value="${esc((c.termin||'').slice(0,10))}">
            </label>
            <label class="crm-field"><span>Opis terminu</span>
              <input id="ced-term-label" type="text" value="${esc(c.termin_label||'')}">
            </label>
          </div>
        </div>
        ${(function(){
          // Aktualny efektywny stan (z auto-detekcji lub explicit override) → służy jako początkowa wartość checkboxa
          const isArchNow = (typeof window.__isArchivedCase === 'function') ? window.__isArchivedCase(c) : (c._archived === true);
          const hasExplicit = (c._archived === true || c._archived === false);
          const stateLabel = hasExplicit
            ? (c._archived === true
                ? '<em style="color:var(--gold-dark)">Stan: ręcznie wymuszone ARCHIWUM</em>'
                : '<em style="color:var(--green)">Stan: ręcznie wymuszone AKTYWNA</em>')
            : (isArchNow
                ? '<em style="color:var(--gold-dark)">Stan: auto-detekcja → ARCHIWUM (na podstawie etapu)</em>'
                : '<em style="color:var(--text-3)">Stan: auto-detekcja → AKTYWNA</em>');
          return `<div style="margin-top:14px;padding:12px 14px;background:var(--surface);border-radius:6px;border:1px solid var(--border)">
          <div style="font:600 12px system-ui;color:var(--text-2);margin-bottom:8px">📦 Status archiwum</div>
          <label style="display:flex;align-items:flex-start;gap:10px;cursor:pointer">
            <input id="ced-archived" type="checkbox" ${isArchNow ? 'checked' : ''} data-initial="${isArchNow ? '1' : '0'}" data-has-explicit="${hasExplicit ? '1' : '0'}" onchange="this.dataset.touched='1'" style="margin-top:2px;cursor:pointer">
            <span style="font:400 13px/1.5 system-ui;color:var(--text)">
              <strong>Sprawa zakończona / w archiwum</strong>
              <div style="font:400 11px/1.5 system-ui;color:var(--text-3);margin-top:3px">
                Checkbox pokazuje aktualny efektywny stan. Zapisanie modalu utrwala ręczne ustawienie
                (nadpisuje auto-detekcję po etapie).<br>
                ${stateLabel}
              </div>
            </span>
          </label>
          ${hasExplicit ? `
          <button type="button" class="btn ghost sm" onclick="document.getElementById('ced-archived').dataset.clear='1';document.getElementById('ced-archived').checked=${isArchNow ? 'true' : 'false'};this.disabled=true;this.textContent='✓ Po zapisie wróci do auto-detekcji'" style="margin-top:8px;font:500 11px system-ui">↺ Skasuj ręczne ustawienie (wróć do auto-detekcji)</button>
          ` : ''}
        </div>`;
        })()}
      </div>
      <div class="crm-modal-foot" style="flex:0 0 auto;display:flex;gap:8px;justify-content:flex-end">
        <button class="btn ghost" onclick="document.getElementById('case-edit-modal').remove()">Anuluj</button>
        <button class="btn gold" id="ced-save">💾 Zapisz</button>
      </div>
    </div>`;

  document.getElementById('ced-save').onclick = async ()=>{
    const archCb = document.getElementById('ced-archived');
    const patch = {
      klient:         document.getElementById('ced-klient').value.trim(),
      strona:         document.getElementById('ced-klient').value.trim(), // alias dla starych UI
      strona_przeciw: document.getElementById('ced-przeciw').value.trim(),
      sad:            document.getElementById('ced-sad').value.trim(),
      sygnatura:      document.getElementById('ced-sygn').value.trim(),
      wps:            document.getElementById('ced-wps').value.trim(),
      rola:           document.getElementById('ced-rola').value,
      etap:           document.getElementById('ced-etap').value.trim(),
      rezim:          document.getElementById('ced-rezim').value,
      termin:         document.getElementById('ced-term-data').value || '',
      termin_label:   document.getElementById('ced-term-label').value.trim(),
      data_poczatkowa: document.getElementById('ced-data-pocz').value || '',
    };
    // Ręczne oznaczenie archiwum — zapisujemy TYLKO gdy operator faktycznie zmienił checkbox:
    //   • dataset.clear === '1' → reset do auto-detekcji (null)
    //   • dataset.touched === '1' → operator przełączył → zapisz explicit (true/false)
    //   • inaczej → NIE dodawaj do patcha (preserve istniejący stan)
    if(archCb){
      if(archCb.dataset.clear === '1'){
        patch._archived = null;
      } else if(archCb.dataset.touched === '1'){
        patch._archived = !!archCb.checked;
      }
      // gdy nietknięty i bez clear — pomijamy w patchu
    }
    try {
      const r = await fetch('/api/case/'+encodeURIComponent(c.id)+'/merge', {
        method:'POST', headers:{'Content-Type':'application/json'},
        body: JSON.stringify(patch),
      });
      if(!r.ok){
        const t = await r.text();
        if(window.toast) window.toast('Błąd zapisu: '+t, 'warn');
        return;
      }
      // Update lokalnego CURRENT_CASE
      Object.assign(c, patch);
      if(window.toast) window.toast('✓ Dane sprawy zaktualizowane', 'ok');
      document.getElementById('case-edit-modal').remove();
      // Re-render nagłówka
      try { renderCaseViewHeader(); } catch(_){}
      // Reload vault
      if(typeof window.__loadVaultFromServer === 'function'){
        await window.__loadVaultFromServer();
      }
    } catch(e){
      if(window.toast) window.toast('Błąd: '+e.message, 'warn');
    }
  };
};

// ═══════════════════════════════════════════════════════════════
//  MODAL: Wywołanie szablonu Claude.ai
//  - Wczytuje treść szablonu .md + renderuje z podstawieniami (z /api/szablony/{slug}/render)
//  - Pokazuje preview promptu
//  - Pozwala kopiować + otworzyć Claude.ai + wgrać DOCX/MD wynik jako nową wersję artefaktu
// ═══════════════════════════════════════════════════════════════
window.openSzablonModal = async function(slug){
  const c = CURRENT_CASE;
  if(!c){ if(window.toast) window.toast('Brak aktywnej sprawy','warn'); return; }
  let m = document.getElementById('szablon-modal');
  if(!m){
    m = document.createElement('div');
    m.id = 'szablon-modal';
    m.style.cssText = 'position:fixed;inset:0;background:rgba(0,0,0,0.55);z-index:100000;display:flex;align-items:center;justify-content:center;padding:20px';
    document.body.appendChild(m);
  }
  const esc = (s)=>String(s==null?'':s).replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));
  m.innerHTML = `<div class="crm-modal-card" style="max-width:920px;width:100%;max-height:92vh;display:flex;flex-direction:column">
    <div class="crm-modal-h" style="flex:0 0 auto"><h3>⏳ Generuję prompt…</h3>
      <button class="crm-modal-x" onclick="document.getElementById('szablon-modal').remove()">✕</button>
    </div>
    <div class="crm-modal-body" style="flex:1 1 auto;overflow-y:auto;display:flex;align-items:center;justify-content:center">
      <div style="color:var(--text-3);font:400 13px system-ui">Pobieram szablon i podstawiam metadane…</div>
    </div></div>`;

  // Wczytaj szablon (z renderowanymi podstawieniami)
  let data;
  try {
    const r = await fetch('/api/szablony/'+encodeURIComponent(slug)+'/render?case_id='+encodeURIComponent(c.id), {cache:'no-store'});
    if(!r.ok){
      const t = await r.text();
      m.innerHTML = `<div class="crm-modal-card"><div class="crm-modal-h"><h3>Błąd</h3><button class="crm-modal-x" onclick="document.getElementById('szablon-modal').remove()">✕</button></div><div class="crm-modal-body" style="padding:20px;color:var(--red)">Nie udało się wczytać szablonu „${esc(slug)}": ${esc(t)}</div></div>`;
      return;
    }
    data = await r.json();
  } catch(e){
    m.innerHTML = `<div class="crm-modal-card"><div class="crm-modal-h"><h3>Błąd</h3><button class="crm-modal-x" onclick="document.getElementById('szablon-modal').remove()">✕</button></div><div class="crm-modal-body" style="padding:20px;color:var(--red)">${esc(e.message)}</div></div>`;
    return;
  }
  const meta = data.meta || {};
  const kategoria = data.kategoria || meta.kategoria || 'inne';

  // Specjalne pola dla szablonu „pismo_procesowe" — operator dopowiada rodzaj pisma + instrukcję
  const isPismo = (slug === 'pismo_procesowe');
  const isDossier = (slug === 'memorandum_dossier');
  const extraFields = isPismo
    ? `<div style="background:var(--gold-ghost);border-radius:6px;padding:12px 14px;margin-bottom:12px">
        <div style="font:600 12px system-ui;color:var(--gold-dark);margin-bottom:8px">📝 Parametry pisma</div>
        <label class="crm-field"><span>Rodzaj pisma (Pozew / Apelacja / Zażalenie / Wniosek / Skarga / Pismo przygotowawcze)</span>
          <input id="sz-rodzaj-pisma" type="text" placeholder="np. Apelacja od wyroku z dnia X">
        </label>
        <label class="crm-field"><span>Instrukcja operatora — co uwzględnić w piśmie (kluczowe zarzuty, żądania, kontekst)</span>
          <textarea id="sz-instr" rows="4" placeholder="Wpisz konkretne wytyczne dla Claude — kluczowe argumenty, dowody na które należy się powołać, żądania petitum…"></textarea>
        </label>
        <label style="display:flex;gap:8px;align-items:center;font:400 13px system-ui;margin-top:8px;cursor:pointer">
          <input type="checkbox" id="sz-auto-brief"> <span>Pomiń ręczną akceptację Briefu (Agent-7 → Agent-8 bezprzerwy)</span>
        </label>
        <button class="btn ghost sm" onclick="window.__szablonReRender('${esc(slug)}')" style="margin-top:8px">🔄 Przerenderuj prompt z parametrami</button>
      </div>`
    : isDossier
    ? `<div style="background:var(--gold-ghost);border-radius:6px;padding:12px 14px;margin-bottom:12px">
        <div style="font:600 12px system-ui;color:var(--gold-dark);margin-bottom:8px">📋 Parametry dossier</div>
        <div style="display:grid;grid-template-columns:1fr 1fr;gap:10px">
          <label class="crm-field"><span>Termin rozprawy (data)</span>
            <input id="sz-termin" type="date">
          </label>
          <label class="crm-field"><span>Cel na rozprawie</span>
            <input id="sz-cel" type="text" placeholder="np. uchylenie wyroku">
          </label>
        </div>
        <button class="btn ghost sm" onclick="window.__szablonReRender('${esc(slug)}')" style="margin-top:8px">🔄 Przerenderuj prompt</button>
      </div>`
    : '';

  m.innerHTML = `<div class="crm-modal-card" style="max-width:920px;width:100%;max-height:92vh;display:flex;flex-direction:column">
    <div class="crm-modal-h" style="flex:0 0 auto;display:flex;justify-content:space-between;align-items:center">
      <div>
        <h3 style="margin:0">📤 ${esc(meta.nazwa || slug)}</h3>
        <div style="font:400 11px system-ui;color:var(--text-3);margin-top:2px">${esc(meta.skill || '/danaco-core-crs')} · Sprawa: ${esc(data.case_sygnatura || c.sygnatura || c.folder || '—')} · ${data.poprzednia_wersja ? `Poprz. v${esc(data.poprzednia_wersja)} → nowa v${esc(data.wersja_nastepna)}` : `Pierwsza wersja (v${esc(data.wersja_nastepna||'1')})`}</div>
      </div>
      <button class="crm-modal-x" onclick="document.getElementById('szablon-modal').remove()">✕</button>
    </div>
    <div class="crm-modal-body" style="flex:1 1 auto;overflow-y:auto;padding:18px 22px">
      ${meta.opis ? `<div style="padding:10px 14px;background:var(--card);border:1px solid var(--border);border-radius:6px;margin-bottom:12px;font:400 12px/1.5 system-ui;color:var(--text-2)"><strong style="color:var(--gold-dark)">Cel szablonu:</strong> ${esc(meta.opis)}</div>` : ''}
      ${extraFields}
      <label class="crm-field"><span>📄 Pełny prompt do Claude.ai (z podstawionymi metadanymi sprawy)</span>
        <textarea id="sz-prompt" rows="20" style="font-family:'JetBrains Mono',monospace;font-size:11px;line-height:1.5">${esc(data.tresc_renderowana||'')}</textarea>
      </label>
      <div style="font:400 11px system-ui;color:var(--text-3);margin-top:6px;display:flex;justify-content:space-between">
        <span>Długość: <strong id="sz-len">${(data.tresc_renderowana||'').length.toLocaleString('pl-PL')}</strong> zn.</span>
        <span>${data.rozmiar_kontekstu_poprz ? `Załączono kontekst poprzedniej wersji: ${data.rozmiar_kontekstu_poprz.toLocaleString('pl-PL')} zn.` : 'Brak poprzedniej wersji — pierwszy run'}</span>
      </div>
    </div>
    <div class="crm-modal-foot" style="flex:0 0 auto;gap:6px;flex-wrap:wrap">
      <button class="btn ghost" onclick="document.getElementById('szablon-modal').remove()">Zamknij</button>
      <button class="btn ghost" id="sz-copy" data-tip="Kopiuj cały prompt do schowka — wklej w swojej rozmowie Claude (Claude sam odczyta akta przez MCP danaco-core)">📋 Kopiuj prompt</button>
      <button class="btn gold" id="sz-upload" data-tip="Wgraj plik DOCX/MD który wygenerował Claude — zostanie zapisany jako wersja artefaktu w _claude/${esc(kategoria)}/">📥 Wgraj wynik (DOCX/MD)</button>
    </div>
  </div>`;

  document.getElementById('sz-copy').onclick = async ()=>{
    const txt = document.getElementById('sz-prompt').value;
    try {
      await navigator.clipboard.writeText(txt);
      if(window.toast) window.toast('Skopiowano '+txt.length.toLocaleString('pl-PL')+' znaków — wklej w Claude.ai (Ctrl+V)','ok');
    } catch(_){
      const ta = document.getElementById('sz-prompt');
      ta.select(); document.execCommand('copy');
      if(window.toast) window.toast('Skopiowano (fallback)','ok');
    }
  };
  // Przycisk „Otwórz Claude.ai" usunięty — operator otwiera Claude samodzielnie.
  document.getElementById('sz-upload').onclick = ()=>{
    // Mapowanie kategoria szablonu → agent_key dla artefakty.py
    const KAT_TO_AGENT = {
      'mapa':      'agent-1-mapa',
      'karta':     'agent-1-karta',
      'analiza':   'agent-3-lex',     // analiza_prawna obejmuje agentów 2-6+0; agent-3-lex jako klucz nadrzędny
      'dossier':   'agent-0-orchestrator',
      'pismo':     'agent-8-redaktor',
    };
    const agentKey = KAT_TO_AGENT[kategoria] || 'agent-0-orchestrator';
    document.getElementById('szablon-modal').remove();
    if(typeof window.__crsUploadArtefakt === 'function'){
      // Sekcja w UI per szablon-kategoria
      const sectionId = (kategoria==='mapa')?'mapa':(kategoria==='karta')?'karta':(kategoria==='analiza')?'analiza':null;
      window.__crsUploadArtefakt(sectionId || 'analiza', agentKey);
    } else {
      if(window.toast) window.toast('Funkcja uploadu nie załadowana — odśwież stronę','warn');
    }
  };
};

// Re-render promptu z dodatkowymi parametrami (rodzaj_pisma, instrukcja, termin_rozprawy itd.)
window.__szablonReRender = async function(slug){
  const c = CURRENT_CASE; if(!c) return;
  const params = new URLSearchParams({ case_id: c.id });
  const rodzaj = document.getElementById('sz-rodzaj-pisma');
  if(rodzaj && rodzaj.value.trim()) params.set('rodzaj_pisma', rodzaj.value.trim());
  const instr = document.getElementById('sz-instr');
  if(instr && instr.value.trim()) params.set('instrukcja_operatora', instr.value.trim());
  const autoBrief = document.getElementById('sz-auto-brief');
  if(autoBrief && autoBrief.checked) params.set('auto_brief', 'TAK');
  const termin = document.getElementById('sz-termin');
  if(termin && termin.value) params.set('termin_rozprawy', termin.value);
  const cel = document.getElementById('sz-cel');
  if(cel && cel.value.trim()) params.set('cel_na_rozprawie', cel.value.trim());
  try {
    const r = await fetch('/api/szablony/'+encodeURIComponent(slug)+'/render?'+params.toString(), {cache:'no-store'});
    if(!r.ok) return;
    const data = await r.json();
    const ta = document.getElementById('sz-prompt');
    const len = document.getElementById('sz-len');
    if(ta){ ta.value = data.tresc_renderowana || ''; }
    if(len){ len.textContent = (data.tresc_renderowana||'').length.toLocaleString('pl-PL'); }
    if(window.toast) window.toast('Prompt przerenderowany','ok');
  } catch(e){ console.warn('reRender', e); }
};
// ── Rygor silnika danaco-core-crs 7.0 ──
// Wartości: 'liberalny' | 'rygor' | 'sciezka_sn'
// Wpływa na: progi liczbowe LEX, surowość audytu Gate 0-6, wymagania kasacji
function toggleRygorMenu(e){
  if(e){ e.stopPropagation(); }
  const pill = document.getElementById('cv-rygor-pill');
  if(!pill) return;
  const wasOpen = pill.classList.contains('open');
  // Zamknij wszystkie otwarte menu (gdyby kiedyś było ich więcej)
  document.querySelectorAll('.cv-rygor-pill.open').forEach(p=>p.classList.remove('open'));
  if(!wasOpen){
    pill.classList.add('open');
    // Pozycja menu — fixed względem viewportu (ominięcie overflow:hidden rodzica)
    const menu = pill.querySelector('.cv-rygor-menu');
    if(menu){
      const r = pill.getBoundingClientRect();
      menu.style.top = (r.bottom + 6) + 'px';
      // Wyrównaj prawą krawędź menu do prawej krawędzi pigułki, ale nie wychodź poza viewport
      const menuW = 300;
      let left = r.right - menuW;
      if(left < 8) left = 8;  // 8px margines od lewej krawędzi okna
      const maxLeft = window.innerWidth - menuW - 8;
      if(left > maxLeft) left = maxLeft;
      menu.style.left = left + 'px';
      menu.style.right = 'auto';
    }
  }
}
// Click-outside zamyka menu
document.addEventListener('click', (e)=>{
  const pill = document.getElementById('cv-rygor-pill');
  if(!pill || !pill.classList.contains('open')) return;
  if(!pill.contains(e.target)) pill.classList.remove('open');
}, true);
// Escape zamyka menu
document.addEventListener('keydown', (e)=>{
  if(e.key==='Escape'){
    const pill = document.getElementById('cv-rygor-pill');
    if(pill) pill.classList.remove('open');
  }
});
// Scroll / resize — zamknij menu (uniknięcie odklejania od pigułki)
window.addEventListener('scroll', ()=>{
  const pill = document.getElementById('cv-rygor-pill');
  if(pill && pill.classList.contains('open')) pill.classList.remove('open');
}, true);
window.addEventListener('resize', ()=>{
  const pill = document.getElementById('cv-rygor-pill');
  if(pill && pill.classList.contains('open')) pill.classList.remove('open');
});

async function setCaseRygor(val){
  if(!CURRENT_CASE) return;
  if(!['liberalny','rygor','sciezka_sn'].includes(val)) return;
  CURRENT_CASE.rygor = val;
  // Re-render nagłówek aby pokazać nową wartość w pigułce
  try { if(IN_CASE_VIEW) renderCaseViewHeader(); } catch(_){}
  // Zapisz przez merge endpoint (deep_merge na serwerze)
  try{
    const r = await fetch('/api/case/'+encodeURIComponent(CURRENT_CASE.id)+'/merge',{
      method:'POST',
      headers:{'Content-Type':'application/json'},
      body: JSON.stringify({rygor: val})
    });
    if(!r.ok) console.warn('setCaseRygor: HTTP '+r.status);
  }catch(e){ console.warn('setCaseRygor:', e); }
  // Notyfikacja
  try{
    const label = {'liberalny':'Liberalny','rygor':'Rygor','sciezka_sn':'Ścieżka SN'}[val];
    if(window.toast) window.toast('Rygor silnika: '+label, 'ok');
  }catch(_){}
}
// ═══════════════════════════════════════════════════════════════
// ROUTER ZAKŁADEK SPRAWY — switchCaseTab(tabId)
// MAPA DLA PRZYSZŁEGO REFAKTORU (problem 5): ta funkcja jest OPAKOWYWANA
// (monkey-patch, łańcuch "woła oryginał + dorenderowuje swoje") przez moduły:
//   1. hub-crm.js           → hookSwitchTab()      (~l.1784, flaga __crmHooked)
//   2. hub-crm.js           → ext hook             (~l.2097, flaga __crmExtHooked)
//   3. hub-lex.js           → tryHook()            (~l.1657, flaga __lexCaseHooked)
//   4. hub-case-sections.js → hookSwitchCaseTab()  (~l.1271, flaga __caseSecHooked,
//        rejestr RENDERERS per zakładka — renderuje TYLKO żądaną zakładkę)
// Dodatkowo hub-autorefresh.js woła renderPulpitSprawy() bezpośrednio
// (_safeCall, ~l.103) po zmianie vault. Refaktor docelowy: jeden rejestr
// rendererów per zakładka (lazy mount + update-in-place) zamiast łańcucha hooków.
// ═══════════════════════════════════════════════════════════════
function switchCaseTab(tabId){
  let secId=tabId;const t=CASE_TABS.find(x=>x.id===tabId);if(t&&t.sec)secId=t.sec;
  document.querySelectorAll('.section').forEach(s=>s.classList.remove('active'));
  const sec=document.getElementById(secId);if(sec)sec.classList.add('active');
  document.querySelectorAll('.cv-tab').forEach(x=>{
    x.classList.toggle('active',x.getAttribute('data-tabid')===tabId);
  });
  // KLUCZOWE: każdy switchCaseTab GWARANTUJE pełny nagłówek sprawy + pasek zakładek.
  // OPTYMALIZACJA (problem 3): nagłówek przebudowujemy tylko przy ZMIANIE sprawy
  // (albo gdy jest pusty / vault się zmienił) — nie przy każdym kliknięciu zakładki.
  if(typeof CURRENT_CASE !== 'undefined' && CURRENT_CASE){
    IN_CASE_VIEW = true;
    window.__inCaseView = true;
    try {
      const hdr = document.getElementById('cv-hdr');
      const cid = CURRENT_CASE.id || CURRENT_CASE.folder;
      if(hdr && (window.__cvHdrCase !== cid || !hdr.firstChild)){
        renderCaseViewHeader();
        window.__cvHdrCase = cid;
      }
    } catch(e){ console.warn(e); }
    try { renderCaseViewTabs(tabId); } catch(e){ console.warn(e); }
  }
  if(tabId==='pulpit-sprawy'){
    renderPulpitSprawy();
    // Matryca pipeline CRS (10 agentów + moduły) — usunięta z pulpitu sprawy (#39).
    // Pełna matryca dostępna w Analiza prawna (8 sub-zakładek per agent).
  }
  if(tabId==='korespondencja'){
    renderKorespondencja();
  }
  window.scrollTo({top:0,behavior:'smooth'});
}

// ═══ KORESPONDENCJA per sprawa ═══
async function renderKorespondencja(){
  const host = document.getElementById('korespondencja-container'); if(!host) return;
  const cid = (window.CURRENT_CASE && window.CURRENT_CASE.id) || (typeof CURRENT_CASE!=='undefined' && CURRENT_CASE && CURRENT_CASE.id);
  if(!cid){host.innerHTML = '<div style="padding:20px;text-align:center;color:#888">Wybierz sprawę.</div>'; return}
  host.innerHTML = '<div style="padding:20px;text-align:center;color:#888">Ładuję…</div>';
  try{
    const r = await fetch('/api/poczta/link-sprawy?sprawa=' + encodeURIComponent(cid));
    if(!r.ok){
      // Pokaż REALNĄ przyczynę zamiast gołego "Nie można wczytać." + przycisk ponowienia.
      let det=''; try{ const ej=await r.json(); det=ej.error||''; }catch(_){}
      const why = r.status===401 ? 'Sesja wygasła — odśwież stronę i zaloguj się ponownie.'
                : r.status===500 ? ('Błąd modułu poczty na serwerze'+(det?': '+det:'')+'. Sprawdź konfigurację kont pocztowych (_poczta_konta.json).')
                : ('HTTP '+r.status+(det?' — '+det:''));
      host.innerHTML='<div style="padding:24px;text-align:center;color:var(--text-3,#888)">'
        +'<div style="font:600 14px system-ui;margin-bottom:6px">Nie można wczytać korespondencji</div>'
        +'<div style="font:400 12px/1.5 system-ui;margin-bottom:12px">'+why+'</div>'
        +'<button class="btn ghost sm" onclick="renderKorespondencja()">↻ Ponów</button></div>';
      return
    }
    const j = await r.json();
    const lista = j.emaile || [];
    if(!lista.length){
      host.innerHTML = `
        <div style="padding:30px;text-align:center;background:var(--card);border:1px dashed var(--border);border-radius:10px;color:var(--text-3)">
          <div style="font-size:32px;margin-bottom:10px">📭</div>
          <div style="font:600 14px system-ui;color:var(--text-2);margin-bottom:6px">Brak powiązanych e-maili</div>
          <div style="font:13px/1.5 system-ui;margin-bottom:14px">Powiązania powstają automatycznie (skan skrzynek po sygnaturze sprawy) lub ręcznie:
            otwórz <a href="/poczta" target="_blank" style="color:#aa8748">Danaco Poczta</a>, otwórz wiadomość i kliknij „📂 Do sprawy…".</div>
          <button class="btn gold sm" id="koresp-skan-btn" onclick="korespondencjaSkan()">🔄 Skanuj skrzynki i powiąż automatycznie</button>
        </div>`;
      return;
    }
    // Pobierz każdą wiadomość (lekko — tylko nagłówek)
    const fetched = [];
    for(const e of lista){
      try{
        const m = await fetch('/api/poczta/message?acct='+encodeURIComponent(e.acct_id)+'&folder='+encodeURIComponent(e.folder)+'&uid='+encodeURIComponent(e.uid)).then(r=>r.json());
        fetched.push({link: e, msg: m});
      }catch(_){}
    }
    host.innerHTML = `
      <div style="background:var(--card);border:1px solid var(--border);border-radius:10px;overflow:hidden">
        <table style="width:100%;border-collapse:collapse;font-size:13px">
          <thead><tr style="background:#faf6ef;border-bottom:2px solid #aa8748">
            <th style="padding:10px;text-align:left">Od</th>
            <th style="padding:10px;text-align:left">Temat</th>
            <th style="padding:10px;text-align:left;width:140px">Data</th>
            <th style="padding:10px;text-align:left;width:80px">Folder</th>
            <th style="padding:10px;width:60px"></th>
          </tr></thead>
          <tbody>
          ${fetched.map(f=>`
            <tr style="border-bottom:1px solid #f0e8db">
              <td style="padding:8px"><strong>${(f.msg.from||'').replace(/[<>]/g,c=>c==='<'?'&lt;':'&gt;')}</strong></td>
              <td style="padding:8px">${(f.msg.subject||'').replace(/[<>]/g,c=>c==='<'?'&lt;':'&gt;')||'<i>(brak tematu)</i>'}</td>
              <td style="padding:8px;font-size:12px;color:#666">${f.msg.date ? new Date(f.msg.date).toLocaleString('pl-PL') : ''}</td>
              <td style="padding:8px;font-size:12px;color:#aa8748">${f.link.folder}</td>
              <td style="padding:8px;text-align:center">
                <button class="btn ghost xs" onclick="window.open('/poczta?openMsg=${encodeURIComponent(f.link.acct_id)}::${encodeURIComponent(f.link.folder)}::${encodeURIComponent(f.link.uid)}','_blank')">↗ Otwórz</button>
              </td>
            </tr>
          `).join('')}
          </tbody>
        </table>
      </div>
      <div style="margin-top:14px;text-align:right;color:#888;font-size:12px">${fetched.length} powiązan${fetched.length===1?'a wiadomość':'ych wiadomości'} z tą sprawą.</div>
    `;
  }catch(e){host.innerHTML = '<div style="padding:20px;text-align:center;color:#c00">Błąd: '+e.message+'<br><button class="btn ghost sm" style="margin-top:10px" onclick="renderKorespondencja()">↻ Ponów</button></div>'}
}

// Indeksacja powiązań sprawa↔e-mail: POST /api/poczta/link-sprawy-skan
// (skan IMAP wszystkich kont — może potrwać kilkanaście sekund), potem re-render.
async function korespondencjaSkan(){
  const btn = document.getElementById('koresp-skan-btn');
  if(btn){ btn.disabled = true; btn.textContent = '⏳ Skanuję skrzynki… (do ~60 s)'; }
  try{
    const r = await fetch('/api/poczta/link-sprawy-skan', {method:'POST', headers:{'Content-Type':'application/json'}, body:'{}'});
    const j = await r.json().catch(()=>({}));
    if(!r.ok){ throw new Error(j.error || ('HTTP '+r.status)); }
    if(typeof toast==='function') toast(`✓ Skan zakończony: ${j.powiazano||0} nowych powiązań (sprawdzono ${j.sprawdzono||0} wiadomości)`, 'ok');
  }catch(e){
    if(typeof toast==='function') toast('Błąd skanu powiązań: '+e.message, 'warn');
  }
  renderKorespondencja();
}

function composeFromCase(){
  const cid = (window.CURRENT_CASE && window.CURRENT_CASE.id);
  const sig = (window.CURRENT_CASE && (window.CURRENT_CASE.sygnatura||window.CURRENT_CASE.id)) || '';
  // Otwórz pocztę z parametrem: tytuł powinien zawierać sygnaturę
  const url = '/poczta?compose=1&subject=' + encodeURIComponent('Sprawa ' + sig + ' — ') + '&sprawa_id=' + encodeURIComponent(cid||'');
  window.open(url, '_blank');
}

function enterCaseView(caseId,subTab){
  setActiveCase(caseId);
  IN_CASE_VIEW=true;
  window.__inCaseView = true;
  // Pokaż blok widoku sprawy (był ukryty przez exitCaseView)
  const block = document.getElementById('case-view-block'); if(block) block.style.display='';
  renderCaseViewHeader();
  renderCaseViewTabs(subTab||'pulpit-sprawy');
  // U-5 fix: nie tylko czyść active ze wszystkich linków, ale też reaktywuj „Sprawy"
  // w sidebarze, żeby było wiadomo gdzie operator się znajduje.
  document.querySelectorAll('.sb-link').forEach(x=>x.classList.remove('active'));
  const sprawyLink = document.querySelector('.sb-link[data-tab="sprawy"]');
  if(sprawyLink) sprawyLink.classList.add('active');
  switchCaseTab(subTab||'pulpit-sprawy');
  window.scrollTo({top:0,behavior:'smooth'});
}

function renderPulpitSprawy(){
  // GUARD (problem 1): sekcja pulpitu sprawy może nie istnieć w DOM (tryb minimalny,
  // sekcje dynamiczne, wywołanie z autorefresh poza widokiem sprawy) — wtedy NIC nie rób.
  // Każdy zapis do elementu idzie przez __setTxt/__setHtml (null-safe), bo pojedyncze
  // elementy ps-* mogą zniknąć niezależnie od ps-term i sypały TypeError: Cannot set
  // properties of null przy każdym przełączeniu zakładki.
  if(!document.getElementById('ps-term'))return;
  const c=CURRENT_CASE;
  if(!c) return;
  const __setTxt=(id,v)=>{const el=document.getElementById(id);if(el)el.textContent=v;};
  const __setHtml=(id,v)=>{const el=document.getElementById(id);if(el)el.innerHTML=v;};
  const __setCls=(id,v)=>{const el=document.getElementById(id);if(el)el.className=v;};

  // ── Banner punktu kontrolnego operatora (Agent-7 brief / rekomendacja rygoru) ──
  try {
    const banner = document.getElementById('ps-operator-banner');
    if(banner){
      let html = '';
      // 1) Brief Agent-7 czeka na akceptację
      if(c.brief_pisma && c.brief_pisma._status === 'awaiting_acceptance'){
        html += '<div style="padding:16px 20px;background:linear-gradient(90deg, rgba(160,64,64,0.12), rgba(160,64,64,0.05));border:1px solid var(--red,#a04040);border-left:4px solid var(--red,#a04040);border-radius:8px;display:flex;gap:16px;align-items:center">'+
          '<div style="font-size:32px;line-height:1">⚠</div>'+
          '<div style="flex:1">'+
            '<div style="font:700 12px system-ui;letter-spacing:1px;text-transform:uppercase;color:var(--red,#a04040);margin-bottom:4px">Punkt kontrolny operatora</div>'+
            '<div style="font:600 14px/1.4 system-ui;margin-bottom:2px">Brief pisma (Agent-7) oczekuje akceptacji</div>'+
            '<div style="font:400 12px/1.5 system-ui;color:var(--text-3)">Bez akceptacji Agent-8 (Redaktor) nie wystartuje. Przejdź do <em>Pisma procesowe</em> i zaakceptuj lub odeślij do poprawki.</div>'+
          '</div>'+
          '<button class="btn gold" onclick="switchCaseTab(\'pisma-sprawy\')">Sprawdź brief →</button>'+
        '</div>';
      }
      // 2) Rekomendacja zmiany rygoru
      const rygorAkt = c.rygor || 'rygor';
      if(c.rygor_rekomendowany && c.rygor_rekomendowany !== rygorAkt){
        const labels = {liberalny:'Liberalny', rygor:'Rygor', sciezka_sn:'Ścieżka SN'};
        html += '<div style="padding:14px 20px;background:rgba(170,135,72,0.08);border:1px solid rgba(170,135,72,0.30);border-left:4px solid var(--gold,#aa8748);border-radius:8px;margin-top:'+(html?'10px':'0')+';display:flex;gap:16px;align-items:center">'+
          '<div style="font-size:28px;line-height:1">💡</div>'+
          '<div style="flex:1">'+
            '<div style="font:700 11px system-ui;letter-spacing:1px;text-transform:uppercase;color:var(--gold-dark,#8a6820);margin-bottom:2px">Rekomendacja silnika</div>'+
            '<div style="font:500 13px/1.4 system-ui">Claude sugeruje przejść z rygoru <strong>'+(labels[rygorAkt]||rygorAkt)+'</strong> na <strong>'+(labels[c.rygor_rekomendowany]||c.rygor_rekomendowany)+'</strong></div>'+
          '</div>'+
          '<button class="btn ghost sm" onclick="setCaseRygor(\''+c.rygor_rekomendowany+'\')">Zastosuj</button>'+
        '</div>';
      }
      banner.innerHTML = html;
      banner.style.display = html ? '' : 'none';
    }
  } catch(e){ console.warn('operator banner:', e); }
  __setTxt('ps-term',c.termin_dni+'d');
  __setTxt('ps-term-sub',c.termin_label+' · '+new Date(c.termin).toLocaleDateString('pl-PL'));
  __setCls('ps-term-sub','kpi-sub '+(c.termin_kategoria==='soon'?'red':c.termin_kategoria==='med'?'amber':'green'));
  __setTxt('ps-docs',DOCS.length);
  const kl=DOCS.filter(d=>d.kluczowy).length;
  __setTxt('ps-docs-sub',kl+' kluczowych');
  const totalGates=GATES.length,passGates=GATES.filter(g=>g.cls==='ok').length;
  const ready=Math.round((passGates/totalGates)*100);
  __setHtml('ps-ready',ready+'<span class="pct">%</span>');
  __setTxt('ps-ready-sub',passGates+'/'+totalGates+' bramek PASS');
  __setCls('ps-ready-sub','kpi-sub '+(ready>=80?'green':ready>=50?'amber':'red'));
  __setTxt('ps-stage',c.etap);
  // ── Pipeline silnika danaco-core-crs 7.0 — bierze realny agent_status z vault.json ──
  // Mapowanie: klucz w agent_status → etykieta UI + krótki opis
  const PIPE_AGENTS = [
    {k:'agent_0_orchestrator', n:'Agent-0 · Orchestrator',         d:'synteza strategiczna + armata główna'},
    {k:'agent_1_mapa',         n:'Agent-1 · Mapa sprawy',           d:'identyfikacja + kalendarium + entity tracking'},
    {k:'agent_1_karta',        n:'Agent-1 · Karta kompletności',    d:'wymagane vs posiadane + braki akt'},
    {k:'agent_2_dekonstrukcja',n:'Agent-2 · Dekonstrukcja 6D',      d:'faktyczna/normatywna/dowodowa/argumentacyjna/taktyczna/aksjologiczna'},
    {k:'agent_3_lex',          n:'Agent-3 · LEX',                   d:'przepisy + komentarze + linie orzecznicze + LEX_TRACE'},
    {k:'agent_4_subsumpcja_klasyczna', n:'Agent-4 · Subsumpcja klasyczna', d:'kotwice 5-el + warianty PVP A/B/C'},
    {k:'agent_5_subsumpcja_kreatywna', n:'Agent-5 · Subsumpcja kreatywna', d:'analogia + ad absurdum + a fortiori + a contrario'},
    {k:'agent_6_contra',       n:'Agent-6 · Kontrargumenty',        d:'6 wymiarów ataku przeciwnika'},
    {k:'agent_7_brief',        n:'Agent-7 · Brief pisma',           d:'11 elementów — WYMAGA AKCEPTACJI OPERATORA'},
    {k:'agent_8_redaktor',     n:'Agent-8 · Redaktor',              d:'właściwy tekst pisma procesowego'},
    {k:'agent_9_audyt',        n:'Agent-9 · Audyt Gate 0-6',        d:'7-bramkowy audyt jakości'},
  ];
  const aStat = (c.agent_status || {});
  function _stClass(s){
    if(s==='completed'||s==='done') return {l:'PASS',c:'tag-active',ic:'✓'};
    if(s==='in_progress')           return {l:'w toku',c:'tag-waiting',ic:'⟳'};
    if(s==='awaiting_acceptance')   return {l:'AKCEPTACJA',c:'tag-urgent',ic:'!'};
    if(s==='failed')                return {l:'FAIL',c:'tag-urgent',ic:'✗'};
    return {l:'pending',c:'tag-closed',ic:'·'};
  }
  const pipeRows = PIPE_AGENTS.map(p=>{
    const a = aStat[p.k] || {};
    const s = a.status || 'pending';
    const st = _stClass(s);
    const lastRun = a.last_run ? new Date(a.last_run).toLocaleString('pl-PL') : '';
    return '<div class="row between" style="padding:10px 0;border-bottom:1px solid var(--border-subtle)">'+
             '<div style="flex:1;min-width:0">'+
               '<div class="row" style="gap:8px;align-items:center">'+
                 '<span class="tag '+st.c+'" title="'+st.l+'">'+st.ic+'</span>'+
                 '<span style="font-size:13px;color:var(--text-2);font-weight:600">'+p.n+'</span>'+
               '</div>'+
               '<div style="font-size:11px;color:var(--text-4);margin-top:3px;margin-left:36px">'+p.d+(lastRun?(' · '+lastRun):'')+'</div>'+
             '</div>'+
           '</div>';
  }).join('');
  // Pasek postępu (% completed)
  const total = PIPE_AGENTS.length;
  const done  = PIPE_AGENTS.filter(p => { const a = aStat[p.k]||{}; return a.status==='completed'||a.status==='done'; }).length;
  const pct   = total ? Math.round(100*done/total) : 0;
  const progressBar =
    '<div style="margin-bottom:12px">'+
      '<div class="row between" style="margin-bottom:6px"><span style="font-size:11px;color:var(--text-4);font-weight:700;letter-spacing:1px;text-transform:uppercase">Pipeline danaco-core-crs 7.0</span><span style="font-size:12px;color:var(--text-2);font-weight:600">'+done+'/'+total+' · '+pct+'%</span></div>'+
      '<div style="height:6px;background:var(--bg-2,#222);border-radius:3px;overflow:hidden"><div style="height:100%;width:'+pct+'%;background:linear-gradient(90deg,var(--gold,#aa8748),var(--green,#4a7a60));transition:width .4s"></div></div>'+
    '</div>';
  __setHtml('ps-pipeline', progressBar + pipeRows);
  // ── Zarządzenia sprawy: REALNE dane z vault ──
  // Źródła:
  //   • vc.zarzadzenia[] — ręcznie dodane przez operatora (zakładka Zarządzenia)
  //   • vc.todo[]        — zarządzenia wewnętrzne generowane przez silnik CRS (TD-xxx)
  // Ryzyka (vc.ryzyka[]) NIE są tu pokazywane — należą do Analizy prawnej.
  // Treść renderowana z zachowaniem łamań linii (white-space:pre-wrap) — full content.
  (function renderPsZarz(){
    const vc = (window.__VAULT_BY_FOLDER||{})[c.folder] || {};
    const aktywne = z => z && !z.zakonczone && z.status !== 'archiwum' && z.status !== 'zakonczone' && z.status !== 'wykonane';
    const items = [].concat(
      (vc.zarzadzenia||[]).filter(aktywne),
      (vc.todo||[]).filter(aktywne)
    );
    const tgt = document.getElementById('ps-zarz');
    if(!tgt) return;
    if(!items.length){
      tgt.innerHTML = '<div style="padding:24px 16px;text-align:center"><div style="font:600 13px system-ui;color:var(--text-3);margin-bottom:6px">Brak zarządzeń</div><div style="font:400 12px/1.5 system-ui;color:var(--text-4);margin-bottom:12px">Dodaj zarządzenie w zakładce <em>Zarządzenia</em> albo uruchom <em>Agent-0 Orchestrator</em>.</div><button class="btn ghost sm" onclick="switchCaseTab(\'zarzadzenia-sprawy\')">☑ Otwórz Zarządzenia</button></div>';
      return;
    }
    const esc = s => String(s==null?'':s).replace(/[<>&]/g, m=>({'<':'&lt;','>':'&gt;','&':'&amp;'}[m]));
    tgt.innerHTML = items.map((z, i) => {
      const prio = String(z.priorytet||'sredni').toLowerCase();
      const col = prio.startsWith('kryt') ? 'var(--red,#a04040)'
                : (prio === 'wysoki' || prio === 'wysokie') ? 'var(--amber,#8a6820)'
                : 'var(--gold-dark,#aa8748)';
      const idLabel = z.id || ('Z-' + String(i+1).padStart(2,'0'));
      const tytul = z.tytul || (z.tresc||'').split('\n')[0].slice(0,120) || 'Zarządzenie';
      const tresc = z.tresc && z.tresc !== tytul ? z.tresc : '';
      // Jeśli tresc zaczyna się tym samym co tytul (silnik często duplikuje pierwszą linię) — odetnij ją.
      let trescBody = tresc;
      if(trescBody && trescBody.startsWith(tytul)){
        trescBody = trescBody.slice(tytul.length).replace(/^\s*\n+/, '');
      }
      const meta = [];
      if(z.deadline) meta.push('Termin: ' + z.deadline);
      if(z.priorytet) meta.push('Priorytet: ' + z.priorytet);
      if(z.data_utworzenia || z.data) meta.push('Utworzono: ' + (z.data_utworzenia || z.data));
      return '<div style="border-left:3px solid ' + col + ';background:var(--surface,rgba(170,135,72,.04));border-radius:0 8px 8px 0;padding:14px 18px;margin:0 0 14px 0">' +
        '<div style="display:flex;align-items:baseline;gap:10px;margin-bottom:8px">' +
          '<span style="font:600 11px JetBrains Mono,monospace;color:' + col + ';white-space:nowrap">' + esc(idLabel) + '</span>' +
          '<div style="font:600 14px/1.4 system-ui;color:var(--text);flex:1">' + esc(tytul) + '</div>' +
        '</div>' +
        (trescBody ? '<div style="font:400 13px/1.65 system-ui;color:var(--text-2);white-space:pre-wrap;word-wrap:break-word;margin:4px 0 10px 0">' + esc(trescBody) + '</div>' : '') +
        (meta.length ? '<div style="font:400 11px system-ui;color:var(--text-4);border-top:1px solid var(--border-subtle);padding-top:8px;margin-top:6px">' + meta.map(esc).join(' · ') + '</div>' : '') +
      '</div>';
    }).join('');
  })();
  const sygn=c.sygnatura;const today=new Date();
  const sprTerms=EVENTS.filter(e=>e.sygn===sygn&&new Date(e.date)>=today).sort((a,b)=>a.date.localeCompare(b.date)).slice(0,5);
  __setHtml('ps-terms',sprTerms.length?sprTerms.map(e=>{const dni=Math.ceil((new Date(e.date)-today)/86400000);const cls=e.type==='termin'?'high':e.type==='opl'?'med':'low';const tc=dni<=10?'crit':'norm';return '<div class="urgency-row"><div class="urgency-bar '+cls+'"></div><div class="urgency-body"><div class="urgency-title">'+e.title+'</div><div class="urgency-meta">'+new Date(e.date).toLocaleDateString('pl-PL')+' · '+e.type+'</div></div><div class="urgency-time '+tc+'">'+dni+' dni</div></div>'}).join(''):'<div class="text-3 f-sm" style="padding:18px;text-align:center">Brak nadchodzących terminów dla tej sprawy.</div>');
  __setHtml('ps-docs-list',DOCS.slice(-5).reverse().map(d=>'<div class="row between" style="padding:8px 0;border-bottom:1px solid var(--border-subtle);cursor:pointer" onclick="openViewer(\''+d.id+'\')"><div><div style="font-size:13px;font-weight:600;color:var(--text)">'+d.nazwa+'</div><div class="text-3 f-tn">'+d.karty+' · '+d.data+'</div></div><span class="tag '+(d.cat==='wlasne'?'tag-active':d.cat==='przeciw'?'tag-urgent':'tag-waiting')+'">'+d.cat+'</span></div>').join(''));
  // ── Najpilniejsze akcje: REALNE z vault (todo + niezaimportowane sesje) ──
  (function renderPsActions(){
    const vc = (window.__VAULT_BY_FOLDER||{})[c.folder] || {};
    const todo = (vc.todo||[]).filter(t=>!t.zakonczone)
      .sort((a,b)=>(a.deadline||'9999').localeCompare(b.deadline||'9999')).slice(0,5);
    const sesje = vc.sesje_claude || [];
    const wysłano = sesje.filter(s=>/^(wyslano|pobrano)/.test(s.status||'')).length;
    const zaimport = sesje.filter(s=>s.status==='zaimportowano').length;
    const niezbalansowane = Math.max(0, wysłano - zaimport);
    const brief = vc.brief_pisma || {};
    const items = [];
    if(niezbalansowane > 0){
      items.push(`<li style="color:var(--red,#a04040);font-weight:600"><strong>${niezbalansowane}× zaimportuj odpowiedź Claude</strong> — przyciskiem "📥 Wklej odpowiedź" na pasku sprawy</li>`);
    }
    if(brief._status === 'awaiting_acceptance'){
      items.push('<li style="color:var(--red,#a04040);font-weight:600"><strong>Zaakceptuj brief Agent-7</strong> w sekcji <em>Pisma procesowe</em> — Agent-8 zablokowany do akceptacji</li>');
    }
    todo.forEach(t=>{
      const dd = t.deadline ? ' (do '+t.deadline+')' : '';
      items.push(`<li>${t.tresc||t.label||'zadanie'}${dd}</li>`);
    });
    if(!items.length){
      items.push('<li style="color:var(--text-3);font-style:italic">Brak otwartych zadań. Dodaj w sekcji <em>Zarządzenia</em> lub uruchom <em>Agent-0 Orchestrator</em>, by Claude zaproponował kolejne kroki.</li>');
    }
    __setHtml('ps-actions', items.join(''));
  })();
}

// ═══ DEMO SKANER ═══
let SCAN_PAGES=[];
function demoScan(){const n=SCAN_PAGES.length+1;SCAN_PAGES.push({id:'page-'+Date.now(),label:'Strona '+n,kind:'scan'});renderScanPages();toast('Dodano stronę '+n+' (symulacja — realny skan wymaga modułu skanera)','warn')}
function demoUpload(files){if(!files||!files.length)return;Array.from(files).forEach(f=>{SCAN_PAGES.push({id:'file-'+Date.now()+Math.random(),label:f.name,kind:'file'})});renderScanPages();toast('Wczytano '+files.length+' plik(ów)','ok')}
function demoOcr(){if(!SCAN_PAGES.length){toast('Brak stron','warn');return}SCAN_PAGES.forEach(p=>{p.ocr=true});renderScanPages();toast('OCR (symulacja) · '+SCAN_PAGES.length+' stron — realny OCR wymaga modułu Tesseract','warn')}
function renderScanPages(){const el=document.getElementById('scan-pages-container');if(!el)return;if(!SCAN_PAGES.length){el.innerHTML='<div class="text-3 f-sm" style="text-align:center;width:100%;padding:80px 20px">Brak zeskanowanych stron. Użyj <strong>Skanuj</strong> lub <strong>Wczytaj plik</strong>.</div>';return}el.innerHTML=SCAN_PAGES.map((p,i)=>'<div class="scan-page-thumb" onclick="this.classList.toggle(\'selected\')"><div class="scan-page-img">'+(i+1)+(p.ocr?' ⓿':'')+'</div><div class="scan-page-lab">'+(p.label.length>16?p.label.substr(0,14)+'…':p.label)+'</div></div>').join('')}
function demoAssignToCase(){const sel=document.getElementById('scan-assign-case');if(!sel||!sel.value){toast('Wybierz sprawę','warn');return}if(!SCAN_PAGES.length){toast('Brak stron','warn');return}const c=CASES.find(x=>x.id===sel.value);SCAN_PAGES.forEach(p=>{DOCS.push({id:'D-'+String(DOCS.length+1).padStart(2,'0'),cat:'wlasne',nazwa:p.label,karty:'k. NN',data:new Date().toISOString().slice(0,10),org:'Skaner',streszczenie:p.ocr?'OCR wykonany':'Bez OCR',uwaga:'',kluczowy:false})});toast('Przypisano '+SCAN_PAGES.length+' do sprawy '+c.sygnatura,'ok');SCAN_PAGES.length=0;renderScanPages();saveStore();renderAkta()}

Object.assign(titleMap,{
  biblioteka:["Biblioteka LEX","Danaco Core / Zasoby"],
  skaner:["Skaner &amp; OCR","Danaco Core / Zasoby"],
  'edytor-pism':["Edytor pism","Danaco Core / Narzędzia"],
  'szablony':["Szablony Claude","Danaco Core / Narzędzia"],
  'ustawienia':["Ustawienia ogólne","Danaco Core / Ustawienia"],
  'konfiguracja-prompt':["Konfiguracja prompt","Danaco Core / Ustawienia"],
  'pozostale':["Pozostałe ustawienia","Danaco Core / Ustawienia"],
  // ── 11 zakładek per-case ──
  'pulpit-sprawy':["Pulpit sprawy","Danaco Core / Sprawa"],
  'mapa':["Mapa sprawy","Danaco Core / Sprawa"],
  'karta':["Karta kontrolna","Danaco Core / Sprawa"],
  'akta-sprawy':["Akta sprawy","Danaco Core / Sprawa"],
  'lex-sprawa':["Materiały LEX","Danaco Core / Sprawa"],
  'analiza':["Analiza prawna","Danaco Core / Sprawa"],
  'todo-sprawy':["Zarządzenia","Danaco Core / Sprawa"],
  'notatki-sprawy':["Notatki","Danaco Core / Sprawa"],
  'terminarz-sprawy':["Terminarz","Danaco Core / Sprawa"],
  'pisma-sprawy':["Pisma procesowe","Danaco Core / Sprawa"],
  'korespondencja':["Korespondencja e-mail","Danaco Core / Sprawa"],
  'historia':["Historia sprawy","Danaco Core / Sprawa"],
});
const _origGoTab=goTab;
goTab=function(t){if(IN_CASE_VIEW&&GLOBAL_TABS.indexOf(t)>=0)exitCaseView();_origGoTab(t)};
openCase=function(id){enterCaseView(id,'pulpit-sprawy')};

// ═══ INIT ═══
hydrateFromStore();
initCaseDropdown();
renderAlertBoard();renderPulpit();renderCases();renderTerminy();renderAkta();renderFakty();renderGates();renderChainGraphs();renderHeatmap();renderAudytDonut();renderRatioRadar();renderLexBars();renderCalendar();renderOrzUser();renderZUser();initDropZone();loadPismo();loadNotatki();
toast('DanacoHub gotowy · '+CASES.length+' spraw aktywnych','ok');
