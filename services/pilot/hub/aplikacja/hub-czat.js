// Copyright (c) 2026 Danaco Official | Danaco Holding Group Sp. z o.o. All rights reserved.
// Use is subject to license terms: see the LICENSE file or https://www.danaco-group.pl
// https://github.com/DanacoOfficial | support@danaco-group.pl
/* ═════════════════════════════════════════════════════════════
   DANACO HUB — Danaco Harvey · czat na żywo (N9) · v2.1 „Platinum Premium"
   ─────────────────────────────────────────────────────────────
   • Belka boczna z PRAWEJ (#dcz-panel, flex-dziecko .app — pulpit
     się zwęża), dymek szybkiego pytania (#dcz-pop), awatar (#dcz-fab).
   • v3 „rdzeń": szyna nawigacji po wypowiedziach Harveya (.dcz-msg.ai,
     skok block:'start' + licznik pozycji), etykiety „Harvey" (nazwa
     modelu w tooltipie meta), pasek akcji dymka operatora (Kopiuj /
     Cofnij wysłanie / Usuń), kasowanie wiadomości z widoku wątku,
     WSTRZYMAJ/WZNÓW biegu (POST /api/czat-live/pauza|wznow, wskaźnik
     „Harvey wstrzymany"), „Pobierz wszystkie" przy ≥2 plikach od modelu.
   • WSZEDZIE (pkt 5): czat na każdej podstronie — tryb gościnny poza
     shellem Huba (montaż fixed do body na /eadmin i /poczta, gospodarz
     odsuwany margin-right przy otwartym panelu, FAB nad kompozytorem
     Danaco Pilota), guard iframe (rodzic z panelem ⇒ bez drugiego montażu),
     mosty Studio ukrywane bez edytora, Esc przechwytywany przed skrótami
     gospodarza, synchronizacja stanu rozmów między oknami (storage).
   • v2.1 „Danaco Harvey": ikony SVG interfejsu (standard Danaco jak
     IC() w hub-casebody.redesign.js — bez emotikonów w UI), sekcja
     ustawień „Dyktowanie" (auto-interpunkcja, podział na zdania, filtr
     wtrąceń, tryb ciągły, podgląd na żywo, auto-wysyłka), szyna szybkiej
     nawigacji wątku (góra/wymiany/dół) + pastylka „nowa odpowiedź",
     nazwa czatu: Danaco Harvey.
   • v2: wielorozmowy (localStorage danaco_czat_live_v2 z migracją v1),
     kolejka wiadomości w trakcie pracy modelu, STOP biegu (id_biegu +
     POST /api/czat-live/stop), załączniki (POST /api/czat-live/plik),
     skille (GET /api/czat-live/skille), wprowadzanie głosowe
     (Web Speech API, pl-PL), ustawienia czatu (zebatka: czcionka, model
     i tryb domyślny, kontekst sprawy, koszt wymiany, eksport .md),
     menu funkcji (hamburger), przełącznik rozmów w nagłówku.
   • Zachowane z v1: tryby pamięci (incognito/sesja/sprawa/system, pole `pamiec`,
     twarde egzekwowanie po stronie backendu), kontekst sprawy
     (pole `sprawa` + blok kontekstu), przypomnienia na żywo
     (window.__danacoCzatPrzypomnienie + akcje 'emergency' + puls
     awatara), adnotacja „zapisano do pamięci", formatter **…**,
     wspólny wątek dymka i belki (zawsze AKTYWNA rozmowa).
   • Backend: hub_czat.py przez trasy _ROUTES_NOWE serwer_hub.py.
   • STUDIO: bloki sterujące [STUDIO-WSTAW/ZASTAP/
     FRAGMENT] z odpowiedzi modelu (parser hub-studio-parser.js, karta
     potwierdzenia + Cofnij przez migawki edytora, zgoda Operatora
     „Pozwól Harveyowi pisać w Studio" DOMYŚLNIE WYŁĄCZONA); cytowanie:
     zaznaczenie dymka → pływający przycisk „Cytuj", linie „> …"
     renderowane jako blok cytowany; mostek __DANACO_HARVEY__.
     wyslijDoCzatu/cytatDoPola dla menu zaznaczenia w hub-edytor.js.
   Estetyka: tokeny Platinum Premium (--card, --gold, --forest…).
   ═════════════════════════════════════════════════════════════ */

/* ═════════════════════════════════════════════════════════════
   MOST — parser bloku sterującego [URUCHOM-SILNIK]
   ─────────────────────────────────────────────────────────────
   Parser wyprowadzony do modułu: zrodlo/most-parser.js, testy
   w testy/most-parser.test.js. Tutaj woła się go przez
   window.DanacoMostParser (patrz wykonajBieg) — nazwę nadaje
   wspólny wynik budowy assets/zbudowane/parsery.js, ładowany
   w obu powłokach przed tym plikiem.
   ═════════════════════════════════════════════════════════════ */

/* Reszta pliku (dwa IIFE — panel czatu + okna decyzyjne) jest kodem
   przeglądarkowym (window/document). Guard `typeof window === 'undefined'`
   na starcie każdego IIFE pozwala require('./hub-czat.js') w node (test
   parsera) bez wykonywania logiki DOM. */
(function(){
  'use strict';
  if(typeof window === 'undefined') return;
  if(window.__DANACO_CZAT_LIVE__) return;
  // WSZEDZIE — guard iframe: dokument osadzony w ramce tego samego origin,
  // którego rodzic MA już panel Harveya (np. /eadmin jako overlay w Hubie
  // przez eadmin-link.js), nie montuje drugiego panelu. Rodzic z innego
  // origin rzuca wyjątkiem — wtedy montaż normalny (standalone).
  try {
    if(window.parent && window.parent !== window
       && window.parent.__DANACO_CZAT_LIVE__) return;
  } catch(_){ /* cross-origin — traktuj jak okno samodzielne */ }
  window.__DANACO_CZAT_LIVE__ = true;

  // WSZEDZIE — rozpoznanie gospodarza: shell SPA Huba jako jedyny ładuje
  // /hub-core.js (poczta_app.html też ma element .app, więc sama jego
  // obecność nie wystarcza). Poza shellem działa TRYB GOŚCINNY: panel
  // montowany do <body> jako fixed przy prawej krawędzi, mosty Studio
  // ukrywane, Esc przechwytywany przed skrótami aplikacji-gospodarza.
  const HUB_SHELL = !!document.querySelector('script[src^="/hub-core.js"]');
  const GOSC = !HUB_SHELL;

  const KEY_V1 = 'danaco_czat_live_v1';
  const KEY_V2 = 'danaco_czat_live_v2';
  const KEY_UST = 'danaco_czat_ustawienia_v1';
  const KEY_PRZYP = 'danaco_czat_przypomnienia_v1';
  const KEY_SCHOWEK = 'danaco_czat_schowek_v1';   // N3: pineski (przypięte treści)
  const KEY_BIEG_TRWA = 'danaco_czat_bieg_trwa_v1';   // POWRÓT PO F5: {id_rozmowy: {id_biegu, od}}
  const KEY_MOST_BEZ_PYT = 'danaco_czat_most_bez_pytania_v1';  // MOST: „już nie pytaj" per rozmowa
  const LIMIT_WATKU = 400;              // maks. dymków w localStorage / rozmowę
  const LIMIT_PLIKU_B = 25 * 1024 * 1024;
  // Rozszerzenia dopuszczone do wgrania (spinacz). Musi być spójne z backendem
  // hub_czat.ROZSZERZENIA_ZALACZNIKOW. Szeroki zestaw: dokumenty, kod, dane,
  // obrazy — Operator dostarcza modelowi dowolny materiał roboczy.
  const ROZSZERZENIA = ['pdf','docx','doc','txt','md','rtf','odt','html','htm',
    'json','xml','yaml','yml','csv','tsv','log','ini','toml','py','js','ts',
    'css','sql','sh','png','jpg','jpeg','gif','webp','svg','xlsx','xls','pptx'];

  const MODELE = [
    ['', 'Domyślny'], ['haiku', 'Haiku 4.5'], ['sonnet', 'Sonnet 5'],
    ['opus', 'Opus 5'], ['fable', 'Fable 5'],
  ];
  function etykietaModelu(v){
    const m = MODELE.filter(p => p[0] === v)[0];
    return m ? m[1] : 'Domyślny';
  }

  const TRYBY_PAMIECI = [   // [id, ikona SVG (rejestr IKONY), etykieta, opis]
    ['incognito','okulary','Incognito','Incognito — żadnych zapisów plikowych; rozmowa nie zostawia śladu w pamięci.'],
    ['sesja','klepsydra','Sesja','Sesja — ciągłość tylko w bieżącej sesji rozmowy; bez trwałych zapisów.'],
    ['sprawa','teczka','Sprawa','Sprawa — zapis pamięci wyłącznie w katalogu otwartej sprawy (_pamiec).'],
    ['system','glob','System','System — zapis w pamięci systemowej Danaco oraz w katalogach spraw.'],
    ['rozszerzony','warstwy','Rozszerzony','Rozszerzony — tryb roboczy Właściciela: zapis w sprawach, pamięci systemowej i obszarze roboczym „robocze/"; bez powłoki, sekretów i konfiguracji (blokada techniczna).'],
    ['serwisowy','klucz','Serwisowy','Tryb serwisowy — naprawy aplikacji Hub; zapis do aplikacja/ i konfiguracja/, powłoka ograniczona (restart/status usług danaco-hub i git); sekrety niedostępne.'],
  ];
  const ID_TRYBOW = TRYBY_PAMIECI.map(t => t[0]);
  const WTRACENIA_DOMYSLNE = 'yyy, eee, hmm, mmm, aaa, no więc, znaczy się, że tak powiem';

  // ── ustawienia czatu (zebatka, localStorage) ──
  function wczytajUstawienia(){
    const dom = { czcionka:'M', model_domyslny:'', tryb_domyslny:'sesja',
                  kontekst:true, pokaz_koszt:false,
                  studio_zapis:false,   // STUDIO: zgoda „Harvey pisze w Studio" (per przeglądarka)
                  dyk_interpunkcja:true, dyk_zdania:true, dyk_wtracenia:true,
                  dyk_wtracenia_lista:WTRACENIA_DOMYSLNE, dyk_ciagly:true,
                  dyk_podglad:true, dyk_autowyslij:false };
    try {
      const u = JSON.parse(localStorage.getItem(KEY_UST) || '{}');
      return {
        czcionka: ['S','M','L'].indexOf(u.czcionka) >= 0 ? u.czcionka : dom.czcionka,
        model_domyslny: typeof u.model_domyslny === 'string' ? u.model_domyslny : '',
        tryb_domyslny: ID_TRYBOW.indexOf(u.tryb_domyslny) >= 0 ? u.tryb_domyslny : dom.tryb_domyslny,
        kontekst: u.kontekst !== false,
        pokaz_koszt: u.pokaz_koszt === true,
        studio_zapis: u.studio_zapis === true,   // DOMYŚLNIE WYŁĄCZONE
        dyk_interpunkcja: u.dyk_interpunkcja !== false,
        dyk_zdania: u.dyk_zdania !== false,
        dyk_wtracenia: u.dyk_wtracenia !== false,
        dyk_wtracenia_lista: typeof u.dyk_wtracenia_lista === 'string'
          ? u.dyk_wtracenia_lista : WTRACENIA_DOMYSLNE,
        dyk_ciagly: u.dyk_ciagly !== false,
        dyk_podglad: u.dyk_podglad !== false,
        dyk_autowyslij: u.dyk_autowyslij === true,
      };
    } catch(_){ return dom; }
  }
  let ustawienia = wczytajUstawienia();
  function zapiszUstawienia(){
    try { localStorage.setItem(KEY_UST, JSON.stringify(ustawienia)); } catch(_){ window.__danacoUsterka && window.__danacoUsterka(_, 'hub-czat.js:251'); }
  }

  // ── stan wielorozmowy (v2 + migracja v1) ──
  function uid(){
    return 'r' + Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
  }
  function agenciAnalizy(){
    try {
      const ins = window.__danacoInstrukcja;
      const baza = ins && ins.METODOLOGIA_AGENTOW;
      return baza ? Object.keys(baza).map(k => [k, baza[k] || {}]) : [];
    } catch(_){ return []; }
  }
  function blokAgenta(klucz){
    const wpis = agenciAnalizy().filter(x => x[0] === klucz)[0];
    if(!wpis) return '';
    const m = wpis[1];
    const lista = (tyt, xs) => (Array.isArray(xs) && xs.length) ? '\n' + tyt + ':\n- ' + xs.join('\n- ') : '';
    return '\n\n[AGENT ANALIZY: ' + klucz + (m.lac ? ' — ' + m.lac : '') + ']'
      + (m.misja ? '\nMisja: ' + m.misja : '')
      + lista('Metodologia', m.metodologia)
      + lista('Wywołania (opis metody)', m.wywolania)
      + lista('Progi', m.progi_specyficzne)
      + lista('Samokontrola', m.samokontrola)
      + '\nOperator rozmawia w tej rozmowie z tym agentem: pracuj według jego misji i metodologii, w tym oknie, '
      + 'etapami, z planem i zgodą Operatora. Nazwy modułów i metod z „Wywołań” i „Metodologii” (np. DanacoLex.*, '
      + 'waliduj_pokrycie_lex, selektor_armaty_glownej.py) to opis metody z dawnej wersji systemu — mapuj je bez '
      + 'komentarza na narzędzia dostępne w rozmowie (lex_artykul, lex_orzecznictwo, lex_komentarz, lex_szukaj, '
      + 'akta_*, Read, dokument_tekst dla DOCX/DOC/RTF z akt, agenci i umiejętności wtyczki). Progi liczbowe to cel: nie dopełniaj ich fikcją — podaj '
      + 'faktyczny wynik narzędzi i zaznacz, jeśli jest poniżej progu.'
      + '\n[/AGENT ANALIZY]';
  }
  function czystaRozmowa(nazwa){
    return { id: uid(), nazwa: nazwa || 'Rozmowa 1', sesja: '', watek: [],
             model: ustawienia.model_domyslny || '',
             pamiec: ustawienia.tryb_domyslny || 'sesja',
             typ: 'harvey',     // FAZA B: typ karty (harvey|eadmin) — konsola
             wspolna_z: '' };   // SESJE: id rozmowy źródłowej (odgałęzienie)
  }
  function normalizujRozmowe(r, i){
    return {
      id: (typeof r.id === 'string' && r.id) ? r.id : uid(),
      nazwa: (typeof r.nazwa === 'string' && r.nazwa.trim()) ? r.nazwa : ('Rozmowa ' + (i + 1)),
      sesja: typeof r.sesja === 'string' ? r.sesja : '',
      watek: Array.isArray(r.watek) ? r.watek : [],
      model: typeof r.model === 'string' ? r.model : '',
      pamiec: ID_TRYBOW.indexOf(r.pamiec) >= 0 ? r.pamiec : 'sesja',
      typ: r.typ === 'eadmin' ? 'eadmin' : 'harvey',   // FAZA B: routing karty
      wspolna_z: typeof r.wspolna_z === 'string' ? r.wspolna_z : '',
      agent: (typeof r.agent === 'string' && /^[a-z0-9-]{1,60}$/.test(r.agent)) ? r.agent : '',
      sprawa: (typeof r.sprawa === 'string') ? r.sprawa.slice(0, 200) : '',
      zm: Number.isFinite(r.zm) ? r.zm : 0,   // SYNCHRONIZACJA: czas zmiany (ms) do scalania urządzeń
    };
  }
  function wczytajStan(){
    try {
      const v2 = JSON.parse(localStorage.getItem(KEY_V2) || 'null');
      if(v2 && Array.isArray(v2.rozmowy) && v2.rozmowy.length){
        const rozmowy = v2.rozmowy.map(normalizujRozmowe);
        const akt = rozmowy.some(r => r.id === v2.aktywna_id)
          ? v2.aktywna_id : rozmowy[0].id;
        return { rozmowy: rozmowy, aktywna_id: akt };
      }
    } catch(_){ window.__danacoUsterka && window.__danacoUsterka(_, 'hub-czat.js:286'); }
    // migracja v1 → pierwsza rozmowa „Rozmowa 1"
    const r1 = czystaRozmowa('Rozmowa 1');
    try {
      const s = JSON.parse(localStorage.getItem(KEY_V1) || 'null');
      if(s && typeof s === 'object'){
        r1.sesja = typeof s.sesja === 'string' ? s.sesja : '';
        r1.watek = Array.isArray(s.watek) ? s.watek : [];
        r1.model = typeof s.model === 'string' ? s.model : '';
        if(ID_TRYBOW.indexOf(s.pamiec) >= 0) r1.pamiec = s.pamiec;
        if(typeof s.kontekst === 'boolean' && !localStorage.getItem(KEY_UST)){
          ustawienia.kontekst = s.kontekst; zapiszUstawienia();
        }
      }
    } catch(_){ window.__danacoUsterka && window.__danacoUsterka(_, 'hub-czat.js:300'); }
    return { rozmowy: [r1], aktywna_id: r1.id };
  }
  let stan = wczytajStan();
  function zapisz(){
    try {
      stan.rozmowy.forEach(r => {
        if(r.watek.length > LIMIT_WATKU) r.watek = r.watek.slice(-LIMIT_WATKU);
      });
      localStorage.setItem(KEY_V2, JSON.stringify(stan));
    } catch(_){ window.__danacoUsterka && window.__danacoUsterka(_, 'hub-czat.js:310'); }
    // SYNCHRONIZACJA: wysyłka zmian na serwer po krótkiej zwłoce (przed inicjalizacją bloku — pomijana)
    try { synchronizujPozniej(); } catch(_){ /* blok synchronizacji jeszcze niezainicjalizowany */ }
  }
  function aktywna(){
    let r = stan.rozmowy.filter(x => x.id === stan.aktywna_id)[0];
    if(!r){
      if(!stan.rozmowy.length) stan.rozmowy.push(czystaRozmowa('Rozmowa 1'));
      r = stan.rozmowy[0]; stan.aktywna_id = r.id;
    }
    return r;
  }

  // stan biegów (runtime, per rozmowa): kolejka i STOP działają niezależnie
  const biegi = {};
  function bieg(idRozmowy){
    if(!biegi[idRozmowy])
      biegi[idRozmowy] = { zajety:false, id_biegu:null, wstrzymany:false };
    return biegi[idRozmowy];
  }

  // MOST: strumienie SSE biegów silnika (job_id →
  // EventSource). Runtime WYŁĄCZNIE — NIE persystowane (nie da się
  // zserializować obiektu EventSource); po odświeżeniu strony wznawiane od
  // zapamiętanego offsetu (m.silnik.offset, ten zapisany w localStorage).
  const silnikStrumienie = {};
  // MOST: „już nie pytaj w tej rozmowie" — per rozmowa, localStorage (mapa
  // id_rozmowy → true). Ustawiane checkboxem na karcie potwierdzenia.
  function mostBezPytaniaMapa(){
    try { const m = JSON.parse(localStorage.getItem(KEY_MOST_BEZ_PYT) || '{}');
      return (m && typeof m === 'object') ? m : {}; } catch(_){ return {}; }
  }
  function mostBezPytania(idRozmowy){ return !!mostBezPytaniaMapa()[idRozmowy]; }
  function ustawMostBezPytania(idRozmowy, wartosc){
    const mapa = mostBezPytaniaMapa();
    if(wartosc) mapa[idRozmowy] = true; else delete mapa[idRozmowy];
    try { localStorage.setItem(KEY_MOST_BEZ_PYT, JSON.stringify(mapa)); } catch(_){ window.__danacoUsterka && window.__danacoUsterka(_, 'hub-czat.js:344'); }
  }

  // SESJE: nieprzeczytane odpowiedzi — bieg zakończył się w NIEaktywnej
  // rozmowie (runtime; plakietka na karcie konsoli, czyszczona przy wejściu)
  const nieprzeczytane = {};

  // SESJE: subskrybenci zmian stanu rozmów (konsola kart — hub-konsola.js);
  // rodzaj ∈ aktywna | nowa | wspolna | rename | usun | bieg
  const sluchaczeZmian = [];
  function powiadom(rodzaj, id){
    sluchaczeZmian.forEach(cb => { try { cb({ rodzaj, id }); } catch(_){ window.__danacoUsterka && window.__danacoUsterka(_, 'hub-czat.js:355'); } });
  }

  // załączniki oczekujące (dokładane do najbliższej wysyłanej wiadomości)
  let zalacznikiOczekujace = [];   // {sciezka, nazwa}

  // ── N3: schowek z pineskami (przypięte treści, localStorage) ──
  function schowekWczytaj(){
    try {
      const a = JSON.parse(localStorage.getItem(KEY_SCHOWEK) || '[]');
      return Array.isArray(a) ? a.filter(x => x && typeof x.t === 'string') : [];
    } catch(_){ return []; }
  }
  let schowek = schowekWczytaj();
  function schowekZapisz(){
    try { localStorage.setItem(KEY_SCHOWEK, JSON.stringify(schowek.slice(0, 200))); } catch(_){ window.__danacoUsterka && window.__danacoUsterka(_, 'hub-czat.js:370'); }
  }
  function schowekDodaj(tekst, zrodlo){
    const t = String(tekst || '').trim();
    if(!t) return false;
    // bez duplikatów pod rząd
    if(schowek.length && schowek[0].t === t) return false;
    schowek.unshift({ id: 'p' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6),
                      t: t, ts: Date.now(), zrodlo: zrodlo || '' });
    schowekZapisz();
    return true;
  }
  function schowekOdepnij(id){
    schowek = schowek.filter(x => x.id !== id);
    schowekZapisz();
  }

  function biezacaSprawa(){
    try {
      const cc = window.CURRENT_CASE;
      if(window.__inCaseView === true && cc && cc.id){
        return { id: cc.id, sygnatura: cc.sygnatura || cc.folder || cc.id };
      }
    } catch(_){ window.__danacoUsterka && window.__danacoUsterka(_, 'hub-czat.js:393'); }
    return null;
  }
  function trybEfektywny(){
    // fallback wizualny: „sprawa" bez otwartej sprawy działa jak „sesja"
    const r = aktywna();
    if(r.pamiec === 'sprawa' && !biezacaSprawa()) return 'sesja';
    return r.pamiec;
  }

  // ── FAZA B: „Harvey widzi to, co Operator" ─────────────────────────────
  // Bez kopiuj-wklej i bez zrzutów: przy KAŻDEJ wysyłce dokleja do wiadomości
  // zwięzły blok „bieżący widok Hub" (aktywna sekcja/route + otwarta sprawa +
  // kluczowe widoczne pola: tytuł strony, breadcrumb, zakładka sprawy).
  // Blok trafia TYLKO do modelu (wiadomość wysyłana), nie do widocznego dymka.
  function _tekstEl(id){
    const e = document.getElementById(id);
    return e ? String(e.textContent || '').trim().replace(/\s+/g, ' ') : '';
  }
  function widokHubKontekst(){
    try {
      const lin = [];
      const crumb = _tekstEl('page-crumb');
      const tytul = _tekstEl('page-title');
      if(crumb) lin.push('Nawigacja (breadcrumb): ' + crumb.slice(0, 200));
      if(tytul) lin.push('Tytuł widoku: ' + tytul.slice(0, 160));
      const cc = window.CURRENT_CASE;
      if(window.__inCaseView === true && cc && cc.id){
        const syg = cc.sygnatura || cc.folder || cc.id;
        lin.push('Otwarta sprawa: ' + syg
          + (cc.klient ? ' — klient: ' + cc.klient : '')
          + (cc.rodzaj ? ' — rodzaj: ' + cc.rodzaj : ''));
        const cv = document.querySelector('.cv-tab.active[data-tabid]');
        if(cv){
          const et = String(cv.textContent || '').trim().replace(/\s+/g, ' ');
          if(et) lin.push('Otwarta zakładka sprawy: ' + et);
        }
      }
      // WSZEDZIE: obcy dokument bez breadcrumbów/tytułu Huba (np. /eadmin) —
      // przekaż to, co dostępne: tytuł okna aplikacji-gospodarza.
      if(!lin.length && GOSC && document.title)
        lin.push('Okno aplikacji: ' + String(document.title).slice(0, 160));
      if(!lin.length) return '';
      return '\n\n[KONTEKST WIDOKU HUB — to, co Właściciel widzi teraz na ekranie '
        + 'aplikacji; wykorzystaj jako tło do trafniejszej odpowiedzi, nie '
        + 'traktuj jako osobnego polecenia]\n- ' + lin.join('\n- ');
    } catch(_){ return ''; }
  }

  // ── style ──
  const css = document.createElement('style');
  css.textContent = `
  /* belka boczna — flex-dziecko .app: pulpit się zwęża, nie jest zasłaniany */
  #dcz-panel{width:0;flex-shrink:0;overflow:hidden;background:var(--card,#fff);
    border-left:1px solid var(--border,#E8E6E2);display:flex;flex-direction:column;
    transition:width .28s var(--ease,cubic-bezier(.4,0,.2,1));position:sticky;top:0;
    height:100vh;z-index:calc(var(--dn-warstwa-przyklejone) + 6)}
  #dcz-panel.open{width:460px;box-shadow:-2px 0 16px rgba(0,0,0,.03)}
  @media (max-width:1100px){ #dcz-panel.open{width:390px} }

  /* WSZEDZIE — tryb gościnny (dokument poza shellem Huba: /eadmin, /poczta):
     body nie jest flex-kontenerem, więc sticky flex-dziecko nie zadziała —
     panel wisi jako fixed przy prawej krawędzi, nad treścią gospodarza. */
  body.dcz-goscinny #dcz-panel{position:fixed;top:0;right:0;height:100vh;
    z-index:calc(var(--dn-warstwa-nakladka) + 1);border-left:1px solid var(--border,#E8E6E2)}
  body.dcz-goscinny #dcz-panel.open{box-shadow:-8px 0 28px rgba(0,0,0,.12)}
  /* gospodarz robi miejsce: przy otwartym panelu treść aplikacji odsuwa się
     od prawej o szerokość panelu (Danaco Pilot .ea-app, poczta .app) — panel nie
     zasłania kompozytora Danaco Pilota ani listy/podglądu poczty. */
  body.dcz-goscinny .ea-app, body.dcz-goscinny .app{
    transition:margin-right .28s var(--ease,cubic-bezier(.4,0,.2,1))}
  body.dcz-goscinny.dcz-belka-otwarta .ea-app,
  body.dcz-goscinny.dcz-belka-otwarta .app{margin-right:460px}
  @media (max-width:1100px){
    body.dcz-goscinny.dcz-belka-otwarta .ea-app,
    body.dcz-goscinny.dcz-belka-otwarta .app{margin-right:390px} }
  /* Danaco Pilot: awatar FAB i dymek szybkiego pytania NAD kompozytorem
     (kompozytor Danaco Pilota zajmuje ~156px od dołu — FAB go nie zasłania). */
  body.dcz-gosc-eadmin #dcz-fab{bottom:172px}
  body.dcz-gosc-eadmin #dcz-pop{bottom:238px;max-height:calc(100vh - 280px)}

  .dcz-head{display:flex;align-items:center;gap:8px;padding:13px 14px;
    border-bottom:1px solid var(--border-subtle,#EDEDEB);min-width:390px}
  .dcz-tytul{font-family:var(--ff-s,'Cormorant Garamond',serif);font-size:var(--dn-fs-xl);
    font-weight:600;color:var(--text,#1A1A24);white-space:nowrap}
  .dcz-dot{width:8px;height:8px;border-radius:var(--dp-r-kolo);background:var(--plat-300,#D0D0D6);flex-shrink:0}
  .dcz-dot.ok{background:var(--green,#4A7A60)}
  .dcz-dot.err{background:var(--red,#A04040)}
  .dcz-head-spacer{flex:1}
  .dcz-ikona{border:none;background:none;cursor:pointer;color:var(--text-3,#6E6E7A);
    font-size:var(--dn-fs-md);padding:5px 8px;border-radius:var(--dp-r-mikro);line-height:1;transition: background-color .15s, border-color .15s, color .15s, box-shadow .15s, opacity .15s, transform .15s, filter .15s}
  .dcz-ikona:hover{background:var(--gold-ghost,#F7F5F0);color:var(--gold-dark,#8A7A58)}

  /* przełącznik rozmów w nagłówku */
  .dcz-rozmowa-pill{display:flex;align-items:center;gap:6px;max-width:150px;
    border:1px solid var(--border,#E8E6E2);background:var(--gold-ghost,#F7F5F0);
    color:var(--text-2,#4A4A56);font:600 var(--dn-fs-sm) var(--ff,'Inter',sans-serif);
    border-radius:var(--dp-r-lg);padding:5px 11px;cursor:pointer;transition: background-color .15s, border-color .15s, color .15s, box-shadow .15s, opacity .15s, transform .15s, filter .15s}
  .dcz-rozmowa-pill:hover{border-color:var(--gold,#B5A17C);color:var(--gold-dark,#8A7A58)}
  .dcz-rozmowa-pill .nz{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
  .dcz-rozmowa-pill .strz{font-size:var(--dn-fs-xs);color:var(--gold-dark,#8A7A58)}

  /* GÓRNY pasek czatu — eleganckie kontrolki Danaco */
  .dcz-pasek{display:flex;align-items:center;gap:8px;padding:9px 14px;
    border-bottom:1px solid var(--border-subtle,#EDEDEB);min-width:390px;
    flex-wrap:wrap;background:linear-gradient(180deg,var(--gold-ghost,#F7F5F0) 0%,var(--card,#FFF) 100%)}
  .dcz-model-pill{display:flex;align-items:center;gap:7px;
    border:1px solid var(--border,#E8E6E2);background:var(--card,#FFF);
    color:var(--text-2,#4A4A56);font:600 var(--dn-fs-sm) var(--ff,'Inter',sans-serif);
    border-radius:var(--dp-r-lg);padding:5px 12px;cursor:pointer;transition: background-color .15s, border-color .15s, color .15s, box-shadow .15s, opacity .15s, transform .15s, filter .15s;
    box-shadow:0 1px 2px rgba(0,0,0,.02)}
  .dcz-model-pill:hover{border-color:var(--gold,#B5A17C);color:var(--gold-dark,#8A7A58)}
  .dcz-model-pill .ik{font-size:var(--dn-fs-xs);color:var(--gold-dark,#8A7A58)}
  .dcz-model-pill .strz{font-size:var(--dn-fs-xs);color:var(--gold-dark,#8A7A58)}
  .dcz-model-pill .wart{font-family:var(--ff-m,'JetBrains Mono',monospace);font-size:var(--dn-fs-xs)}

  .dcz-tryby{display:flex;align-items:center;gap:2px;padding:2px;
    border:1px solid var(--border,#E8E6E2);border-radius:var(--dp-r-lg);
    background:var(--surface,#F3F3F1);box-shadow:inset 0 1px 2px rgba(0,0,0,.02)}
  .dcz-tryb{border:1px solid transparent;background:none;cursor:pointer;
    padding:3px 8px;border-radius:var(--dp-r-karta);font:600 var(--dn-fs-sm) var(--ff,'Inter',sans-serif);
    color:var(--text-3,#6E6E7A);line-height:1.4;white-space:nowrap;
    display:flex;align-items:center;gap:5px;transition: background-color .15s, border-color .15s, color .15s, box-shadow .15s, opacity .15s, transform .15s, filter .15s}
  .dcz-tryb:hover{background:var(--gold-ghost,#F7F5F0);color:var(--gold-dark,#8A7A58)}
  .dcz-tryb.aktywny{background:var(--gold,#B5A17C);border-color:var(--gold-dark,#8A7A58);
    color:var(--forest,#0C1F14);box-shadow:0 1px 3px rgba(138,122,88,.28)}
  .dcz-tryb.fallback{opacity:.55}
  .dcz-tryb .et{display:none}
  .dcz-tryb.aktywny .et{display:inline}

  .dcz-syg{font-family:var(--ff-m,'JetBrains Mono',monospace);font-size:var(--dn-fs-xs);
    color:var(--gold-dark,#8A7A58);background:var(--gold-ghost,#F7F5F0);
    border:1px solid var(--border,#E8E6E2);
    padding:3px 9px;border-radius:var(--dp-r-karta);max-width:170px;overflow:hidden;
    text-overflow:ellipsis;white-space:nowrap}

  .dcz-lista{position:relative;flex:1;overflow-y:auto;padding:16px 16px 8px;display:flex;
    flex-direction:column;gap:10px;min-width:390px;scroll-behavior:smooth}
  .dcz-lista::-webkit-scrollbar{width:5px}
  .dcz-lista::-webkit-scrollbar-thumb{background:rgba(150,118,42,.22);border-radius:var(--dp-r-mikro)}
  .dcz-lista.dcz-f-S .dcz-msg{font-size:var(--dn-fs-base)}
  .dcz-lista.dcz-f-M .dcz-msg{font-size:var(--dn-fs-base)}
  .dcz-lista.dcz-f-L .dcz-msg{font-size:var(--dn-fs-md)}

  /* dymki: każde pytanie i odpowiedź to osobny dymek, jeden pod drugim */
  .dcz-msg{max-width:88%;padding:10px 13px;border-radius:var(--dp-r-karta);
    font:400 var(--dn-fs-base)/1.55 var(--ff,'Inter',sans-serif);white-space:pre-wrap;
    word-wrap:break-word;overflow-wrap:anywhere}
  .dcz-msg.op{align-self:flex-end;background:var(--forest,#0C1F14);color:#fff;
    border-bottom-right-radius:var(--dn-r-xs)}
  .dcz-msg.op.kolejka{opacity:.62;border:1px dashed var(--gold,#B5A17C)}
  .dcz-msg.ai{align-self:flex-start;background:var(--surface,#F3F3F1);
    color:var(--text,#1A1A24);border:1px solid var(--border-subtle,#EDEDEB);
    border-bottom-left-radius:var(--dn-r-xs)}
  .dcz-msg.blad{align-self:flex-start;background:#FBF1F1;color:var(--red,#A04040);
    border:1px solid #EFD9D9;border-bottom-left-radius:var(--dn-r-xs)}
  .dcz-msg.neutralny{align-self:flex-start;background:var(--gold-ghost,#F7F5F0);
    color:var(--text-3,#6E6E7A);border:1px dashed var(--gold,#B5A17C);
    border-bottom-left-radius:var(--dn-r-xs);font-style:italic}
  .dcz-meta{font:400 var(--dn-fs-xs) var(--ff,'Inter',sans-serif);color:var(--text-4,#9A9AA2);
    margin-top:-4px;padding:0 4px}
  .dcz-meta.op{align-self:flex-end}
  .dcz-meta.ai{align-self:flex-start}
  .dcz-meta .koszt{font-family:var(--ff-m,'JetBrains Mono',monospace);
    color:var(--gold-dark,#8A7A58)}
  .dcz-meta .wkolejce{color:var(--gold-dark,#8A7A58);font-weight:600}

  .dcz-chip{display:inline-flex;align-items:center;gap:5px;
    font:500 var(--dn-fs-xs) var(--ff-m,'JetBrains Mono',monospace);
    color:var(--gold-dark,#8A7A58);background:var(--gold-ghost,#F7F5F0);
    border:1px solid var(--border,#E8E6E2);border-radius:var(--dp-r-kontrolka);padding:2px 8px;
    max-width:230px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
  .dcz-chipy-msg{align-self:flex-end;display:flex;gap:5px;flex-wrap:wrap;margin-top:-4px}
  .dcz-chipy-msg.ai{align-self:flex-start}
  a.dcz-chip-plik{text-decoration:none;cursor:pointer}
  a.dcz-chip-plik:hover{border-color:var(--gold,#B5A17C);
    background:var(--gold,#B5A17C);color:var(--forest,#0C1F14)}
  button.dcz-chip-hurt{cursor:pointer}
  button.dcz-chip-hurt:hover{border-color:var(--gold,#B5A17C);
    background:var(--gold,#B5A17C);color:var(--forest,#0C1F14)}

  .dcz-mysli{align-self:flex-start;display:flex;gap:4px;padding:12px 15px}
  .dcz-mysli i{width:6px;height:6px;border-radius:var(--dp-r-kolo);background:var(--gold,#B5A17C);
    animation:dczPulse 1.2s infinite ease-in-out}
  .dcz-mysli i:nth-child(2){animation-delay:.18s}
  .dcz-mysli i:nth-child(3){animation-delay:.36s}
  @keyframes dczPulse{0%,80%,100%{opacity:.25;transform:scale(.8)}40%{opacity:1;transform:scale(1)}}

  .dcz-puste{color:var(--text-4,#9A9AA2);font:400 var(--dn-fs-base) var(--ff,'Inter',sans-serif);
    text-align:center;margin:auto;padding:24px;line-height:1.7}
  .dcz-puste b{font-family:var(--ff-s,'Cormorant Garamond',serif);font-size:var(--dn-fs-lg);
    color:var(--text-2,#4A4A56);display:block;margin-bottom:4px;font-weight:600}

  /* kompozytor v2: pełna szerokość, ~3 linie startowo, auto-rośnięcie */
  .dcz-komp{display:flex;flex-direction:column;gap:7px;padding:11px 14px 13px;
    border-top:1px solid var(--border-subtle,#EDEDEB);min-width:390px;
    background:var(--card,#FFF)}
  .dcz-komp-chipy{display:flex;gap:5px;flex-wrap:wrap}
  .dcz-komp-chipy:empty{display:none}
  .dcz-komp-chipy .dcz-chip button{border:none;background:none;cursor:pointer;
    color:var(--text-3,#6E6E7A);font-size:var(--dn-fs-xs);padding:0;line-height:1}
  .dcz-komp-chipy .dcz-chip button:hover{color:var(--red,#A04040)}
  .dcz-komp textarea{width:100%;box-sizing:border-box;resize:none;
    border:1px solid var(--border,#E8E6E2);
    border-radius:var(--dp-r-karta);padding:11px 13px;font:400 var(--dn-fs-base)/1.55 var(--ff,'Inter',sans-serif);
    color:var(--text,#1A1A24);background:var(--card,#fff);outline:none;
    min-height:74px;transition:border-color .15s,box-shadow .15s}
  .dcz-komp textarea:focus{border-color:var(--gold,#B5A17C);
    box-shadow:0 0 0 3px rgba(181,161,124,.12)}
  .dcz-komp-pasek{display:flex;align-items:center;gap:6px}
  .dcz-komp.dcz-upusc{outline:2px dashed var(--gold,#B5A17C);outline-offset:-2px}
  .dcz-agent-wybor{max-width:150px;border:1px solid var(--border,#E8E6E2);background:var(--card,#FFF);
    border-radius:var(--dp-r-kontrolka);font:500 var(--dn-fs-xs) var(--ff,'Inter',sans-serif);
    color:var(--text-2,#4A4A52);padding:3px 4px;cursor:pointer}
  .dcz-agent-wybor.aktywny{border-color:var(--gold,#B5A17C);color:var(--gold-dark,#8A7A58);font-weight:600}
  .dcz-nrz{border:1px solid var(--border,#E8E6E2);background:var(--card,#FFF);
    color:var(--text-3,#6E6E7A);font-size:var(--dn-fs-base);border-radius:var(--dp-r-kontrolka);
    width:34px;height:32px;cursor:pointer;line-height:1;transition: background-color .15s, border-color .15s, color .15s, box-shadow .15s, opacity .15s, transform .15s, filter .15s;
    display:flex;align-items:center;justify-content:center;position:relative}
  .dcz-nrz:hover{border-color:var(--gold,#B5A17C);color:var(--gold-dark,#8A7A58);
    background:var(--gold-ghost,#F7F5F0)}
  .dcz-nrz.nagrywa{border-color:var(--red,#A04040);color:var(--red,#A04040);
    background:#FBF1F1}
  .dcz-nrz.nagrywa::after{content:'';position:absolute;top:3px;right:3px;
    width:7px;height:7px;border-radius:var(--dp-r-kolo);background:var(--red,#A04040);
    animation:dczRec 1s infinite ease-in-out}
  @keyframes dczRec{0%,100%{opacity:1;transform:scale(1)}50%{opacity:.25;transform:scale(.7)}}
  .dcz-komp-spacer{flex:1}
  .dcz-wskaz{font:500 var(--dn-fs-xs) var(--ff,'Inter',sans-serif);color:var(--text-4,#9A9AA2);
    white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
  .dcz-wskaz.nagrywa{color:var(--red,#A04040);font-weight:600}
  .dcz-wyslij{border:none;border-radius:var(--dp-r-kontrolka);background:var(--forest,#0C1F14);
    color:var(--gold-light,#E0D0A8);font:600 var(--dn-fs-base) var(--ff,'Inter',sans-serif);
    padding:8px 18px;cursor:pointer;transition:background .15s;height:32px}
  .dcz-wyslij:hover{background:var(--forest-2,#1A4D2E)}
  .dcz-wyslij:disabled{opacity:.45;cursor:default}
  .dcz-wyslij.stop{background:#7A2E2E;color:#F2E2E2}
  .dcz-wyslij.stop:hover{background:var(--red,#A04040)}
  .dcz-wyslij.pauza{display:inline-flex;align-items:center;gap:5px;
    background:var(--card,#FFF);color:var(--text-3,#6E6E7A);
    border:1px solid var(--border,#E8E6E2)}
  .dcz-wyslij.pauza:hover{border-color:var(--gold,#B5A17C);
    color:var(--gold-dark,#8A7A58);background:var(--gold-ghost,#F7F5F0)}

  /* awatar + pastylka szybkiego pytania */
  #dcz-fab{position:fixed;right:22px;bottom:22px;z-index:var(--dn-warstwa-okno);display:flex;
    align-items:center;gap:10px;flex-direction:row-reverse}
  #dcz-avatar{width:54px;height:54px;border-radius:var(--dp-r-kolo);cursor:pointer;border:2px solid var(--gold,#B5A17C);
    background:radial-gradient(circle at 32% 28%,#1A4D2E 0%,#0C1F14 70%);
    color:var(--gold-light,#E0D0A8);font-family:var(--ff-s,'Cormorant Garamond',serif);
    font-size:var(--dn-fs-2xl);font-weight:600;display:flex;align-items:center;justify-content:center;
    box-shadow:var(--sh-3,0 8px 24px rgba(0,0,0,.06)),0 0 0 4px rgba(181,161,124,.12);
    position:relative;transition:transform .15s}
  #dcz-avatar:hover{transform:scale(1.06)}
  #dcz-avatar.dcz-puls{animation:dczAvatarPuls 1.1s ease-in-out 4}
  @keyframes dczAvatarPuls{0%,100%{box-shadow:0 8px 24px rgba(0,0,0,.06),0 0 0 4px rgba(181,161,124,.12)}
    50%{box-shadow:0 8px 24px rgba(0,0,0,.10),0 0 0 10px rgba(181,161,124,.28)}}
  .dcz-akcje{align-self:flex-start;display:flex;gap:8px;margin-top:-4px;flex-wrap:wrap}
  .dcz-akcje button{border:1px solid var(--gold,#B5A17C);background:var(--gold-ghost,#F7F5F0);
    color:var(--gold-dark,#8A7A58);font:600 var(--dn-fs-sm) var(--ff,'Inter',sans-serif);
    border-radius:var(--dp-r-kontrolka);padding:6px 13px;cursor:pointer;transition: background-color .15s, border-color .15s, color .15s, box-shadow .15s, opacity .15s, transform .15s, filter .15s}
  .dcz-akcje button:hover:not(:disabled){background:var(--gold,#B5A17C);color:#fff}
  .dcz-akcje button:disabled{opacity:.6;cursor:default}
  #dcz-avatar .dot{position:absolute;right:1px;bottom:2px;width:11px;height:11px;
    border-radius:var(--dp-r-kolo);background:var(--plat-300,#D0D0D6);border:2px solid #fff}
  #dcz-avatar .dot.ok{background:var(--green,#4A7A60)}
  #dcz-szybkie{border:1px solid var(--border,#E8E6E2);background:var(--card,#fff);
    color:var(--text-2,#4A4A56);font:600 var(--dn-fs-sm) var(--ff,'Inter',sans-serif);
    border-radius:var(--dp-r-okno);padding:8px 14px;cursor:pointer;box-shadow:var(--sh-2,0 2px 8px rgba(0,0,0,.04));
    white-space:nowrap;transition: background-color .15s, border-color .15s, color .15s, box-shadow .15s, opacity .15s, transform .15s, filter .15s}
  #dcz-szybkie:hover{border-color:var(--gold,#B5A17C);color:var(--gold-dark,#8A7A58)}

  body.dcz-belka-otwarta #dcz-fab{display:none}

  /* duży dymek szybkiego pytania */
  #dcz-pop{position:fixed;right:22px;bottom:88px;z-index:calc(var(--dn-warstwa-nakladka) + 2);width:430px;
    max-height:calc(100vh - 130px);background:var(--card,#fff);
    border:1px solid var(--border,#E8E6E2);border-radius:var(--dp-r-lg);
    box-shadow:var(--sh-3,0 8px 24px rgba(0,0,0,.06)),0 16px 48px rgba(0,0,0,.10);
    display:none;flex-direction:column;overflow:hidden}
  #dcz-pop.open{display:flex}
  #dcz-pop .dcz-head,#dcz-pop .dcz-lista,#dcz-pop .dcz-komp,#dcz-pop .dcz-pasek{min-width:0}
  #dcz-pop .dcz-lista{padding:14px 14px 6px;max-height:48vh}
  @media (max-width:520px){ #dcz-pop{width:calc(100vw - 32px)} }

  /* menu pływające i popovery (zebatka / hamburger / model / rozmowy) */
  .dcz-menu{position:fixed;z-index:calc(var(--dn-warstwa-okno) + 1);min-width:210px;max-width:330px;
    background:var(--card,#fff);border:1px solid var(--border,#E8E6E2);
    border-radius:var(--dp-r-karta);box-shadow:0 12px 36px rgba(0,0,0,.14);overflow:hidden;
    padding:6px}
  .dcz-menu-tytul{font-family:var(--ff-s,'Cormorant Garamond',serif);font-size:var(--dn-fs-md);
    font-weight:600;color:var(--text,#1A1A24);padding:7px 10px 5px;
    border-bottom:1px solid var(--border-subtle,#EDEDEB);margin-bottom:5px;
    display:flex;align-items:center;gap:8px}
  .dcz-menu-poz{display:flex;align-items:center;gap:9px;width:100%;border:none;
    background:none;cursor:pointer;text-align:left;border-radius:var(--dp-r-kontrolka);
    padding:8px 10px;font:500 var(--dn-fs-sm) var(--ff,'Inter',sans-serif);
    color:var(--text-2,#4A4A56);transition:background .12s}
  .dcz-menu-poz:hover{background:var(--gold-ghost,#F7F5F0);color:var(--gold-dark,#8A7A58)}
  .dcz-menu-poz .ik{width:18px;text-align:center;flex-shrink:0}
  .dcz-menu-poz .znk{margin-left:auto;color:var(--gold-dark,#8A7A58);font-size:var(--dn-fs-xs)}
  .dcz-menu-poz.aktywna{background:var(--gold-ghost,#F7F5F0);color:var(--gold-dark,#8A7A58);font-weight:600}
  .dcz-menu-sep{height:1px;background:var(--border-subtle,#EDEDEB);margin:5px 4px}
  .dcz-menu-nota{font:400 var(--dn-fs-xs) var(--ff,'Inter',sans-serif);color:var(--text-4,#9A9AA2);
    padding:4px 10px 6px;line-height:1.5}

  .dcz-ust-sekcja{padding:6px 10px 2px;font:700 var(--dn-fs-xs) var(--ff,'Inter',sans-serif);
    letter-spacing:.08em;text-transform:uppercase;color:var(--text-4,#9A9AA2)}
  .dcz-ust-rzad{display:flex;align-items:center;gap:8px;padding:5px 10px}
  .dcz-ust-rzad .op{font:500 var(--dn-fs-sm) var(--ff,'Inter',sans-serif);color:var(--text-2,#4A4A56);flex:1}
  .dcz-pigulki{display:flex;gap:3px;padding:2px;border:1px solid var(--border,#E8E6E2);
    border-radius:var(--dp-r-karta);background:var(--surface,#F3F3F1)}
  .dcz-pigulka{border:none;background:none;cursor:pointer;border-radius:var(--dp-r-kontrolka);
    padding:3px 9px;font:600 var(--dn-fs-xs) var(--ff,'Inter',sans-serif);
    color:var(--text-3,#6E6E7A);transition: background-color .12s, border-color .12s, color .12s, box-shadow .12s, opacity .12s, transform .12s, filter .12s;white-space:nowrap}
  .dcz-pigulka:hover{color:var(--gold-dark,#8A7A58)}
  .dcz-pigulka.aktywna{background:var(--gold,#B5A17C);color:var(--forest,#0C1F14)}
  .dcz-prz{position:relative;width:34px;height:19px;border-radius:var(--dp-r-kontrolka);
    background:var(--plat-300,#D0D0D6);border:none;cursor:pointer;transition:background .15s;flex-shrink:0}
  .dcz-prz::after{content:'';position:absolute;top:2px;left:2px;width:15px;height:15px;
    border-radius:var(--dp-r-kolo);background:#fff;transition:left .15s;box-shadow:0 1px 3px rgba(0,0,0,.2)}
  .dcz-prz.wl{background:var(--gold,#B5A17C)}
  .dcz-prz.wl::after{left:17px}

  .dcz-szukaj{width:calc(100% - 20px);margin:4px 10px 6px;box-sizing:border-box;
    border:1px solid var(--border,#E8E6E2);border-radius:var(--dp-r-kontrolka);padding:6px 10px;
    font:400 var(--dn-fs-sm) var(--ff,'Inter',sans-serif);color:var(--text,#1A1A24);outline:none}
  .dcz-szukaj:focus{border-color:var(--gold,#B5A17C)}
  .dcz-skille-lista{max-height:300px;overflow-y:auto}
  .dcz-skill{display:block;width:100%;border:none;background:none;cursor:pointer;
    text-align:left;border-radius:var(--dp-r-kontrolka);padding:7px 10px;transition:background .12s}
  .dcz-skill:hover{background:var(--gold-ghost,#F7F5F0)}
  .dcz-skill .nz{font-family:var(--ff-m,'JetBrains Mono',monospace);font-size:var(--dn-fs-sm);
    color:var(--gold-dark,#8A7A58);font-weight:700}
  .dcz-skill .zr{font:500 var(--dn-fs-xs) var(--ff,'Inter',sans-serif);color:var(--text-4,#9A9AA2);
    border:1px solid var(--border-subtle,#EDEDEB);border-radius:var(--dp-r-mikro);padding:1px 5px;margin-left:6px}
  .dcz-skill .op{display:block;font:400 var(--dn-fs-xs) var(--ff,'Inter',sans-serif);
    color:var(--text-3,#6E6E7A);margin-top:2px;line-height:1.45}

  .dcz-rozmowa-rzad{display:flex;align-items:center;gap:4px}
  .dcz-rozmowa-rzad .dcz-menu-poz{flex:1;min-width:0}
  .dcz-rozmowa-rzad .dcz-menu-poz .nz{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
  .dcz-rozmowa-nrz{border:none;background:none;cursor:pointer;font-size:var(--dn-fs-sm);
    color:var(--text-4,#9A9AA2);padding:4px 5px;border-radius:var(--dp-r-mikro);flex-shrink:0}
  .dcz-rozmowa-nrz:hover{background:var(--gold-ghost,#F7F5F0);color:var(--gold-dark,#8A7A58)}
  .dcz-rozmowa-nrz.usun:hover{color:var(--red,#A04040);background:#FBF1F1}

  .dcz-zapis{align-self:flex-start;font:500 var(--dn-fs-xs) var(--ff,'Inter',sans-serif);
    color:var(--gold-dark,#8A7A58);background:var(--gold-ghost,#F7F5F0);
    border-radius:var(--dp-r-mikro);padding:2px 8px}

  /* ikony SVG interfejsu (standard Danaco: stroke currentColor, 1.7) */
  .dcz-ik{display:inline-flex;width:17px;height:17px;flex-shrink:0;
    vertical-align:-3px;color:inherit}
  .dcz-ik svg{width:100%;height:100%}
  .dcz-ik.s14{width:14px;height:14px;vertical-align:-2px}
  .dcz-ik.s12{width:12px;height:12px;vertical-align:-2px}
  .dcz-ik.s10{width:10px;height:10px;vertical-align:-1px}
  .dcz-ikona .dcz-ik{width:16px;height:16px}
  .dcz-meta .dcz-ik,.dcz-zapis .dcz-ik,.dcz-wskaz .dcz-ik{margin-right:3px}
  .dcz-chip .dcz-ik{margin-right:2px}
  .dcz-wskaz.nagrywa .dcz-ik{color:var(--red,#A04040)}
  .dcz-tytul .lx,.dcz-puste b .lx{color:var(--gold-dark,#8A7A58)}
  .dcz-wyslij{display:inline-flex;align-items:center;justify-content:center;gap:6px}
  .dcz-menu{max-height:calc(100vh - 20px);overflow-y:auto}
  .dcz-ust-ta{width:calc(100% - 20px);margin:2px 10px 4px;box-sizing:border-box;
    border:1px solid var(--border,#E8E6E2);border-radius:var(--dp-r-kontrolka);padding:6px 10px;
    font:400 var(--dn-fs-sm)/1.5 var(--ff,'Inter',sans-serif);color:var(--text,#1A1A24);
    outline:none;resize:vertical;min-height:40px;background:var(--card,#fff)}
  .dcz-ust-ta:focus{border-color:var(--gold,#B5A17C)}

  /* szybka nawigacja wątku — szyna sekcyjna przy prawej krawędzi */
  .dcz-szyna{position:sticky;top:6px;align-self:flex-end;height:0;
    overflow:visible;z-index:calc(var(--dn-warstwa-przyklejone) + 1)}
  .dcz-szyna-in{display:flex;flex-direction:column;gap:1px;padding:3px;
    background:var(--card,#fff);border:1px solid var(--border,#E8E6E2);
    border-radius:var(--dp-r-kontrolka);box-shadow:0 4px 14px rgba(0,0,0,.08);
    opacity:.35;transition:opacity .18s}
  .dcz-szyna:hover .dcz-szyna-in{opacity:1}
  .dcz-szyna-in button{border:none;background:none;cursor:pointer;
    color:var(--text-3,#6E6E7A);width:24px;height:22px;border-radius:var(--dp-r-mikro);
    display:flex;align-items:center;justify-content:center;padding:0;
    transition: background-color .12s, border-color .12s, color .12s, box-shadow .12s, opacity .12s, transform .12s, filter .12s}
  .dcz-szyna-in button:hover{background:var(--gold-ghost,#F7F5F0);
    color:var(--gold-dark,#8A7A58)}
  .dcz-msg.dcz-glow{box-shadow:0 0 0 3px rgba(181,161,124,.5);
    transition:box-shadow .35s}
  .dcz-szyna-poz{position:absolute;top:36px;right:32px;display:none;
    background:var(--card,#fff);border:1px solid var(--border,#E8E6E2);
    border-radius:var(--dp-r-kontrolka);padding:2px 7px;white-space:nowrap;
    font:600 var(--dn-fs-xs) var(--ff-m,'JetBrains Mono',monospace);
    color:var(--gold-dark,#8A7A58);box-shadow:0 4px 14px rgba(0,0,0,.08)}
  .dcz-szyna-poz.widoczna{display:block}

  /* pastylka „nowa odpowiedź" nad kompozytorem */
  .dcz-nowa{position:sticky;bottom:6px;align-self:center;display:none;
    align-items:center;gap:6px;border:1px solid var(--gold,#B5A17C);
    background:var(--card,#fff);color:var(--gold-dark,#8A7A58);
    font:600 var(--dn-fs-sm) var(--ff,'Inter',sans-serif);border-radius:var(--dp-r-lg);
    padding:6px 13px;cursor:pointer;box-shadow:0 6px 18px rgba(0,0,0,.14);
    z-index:calc(var(--dn-warstwa-przyklejone) + 1);transition: background-color .15s, border-color .15s, color .15s, box-shadow .15s, opacity .15s, transform .15s, filter .15s}
  .dcz-nowa.widoczna{display:inline-flex}
  .dcz-nowa:hover{background:var(--gold-ghost,#F7F5F0)}

  /* N2 — pasek akcji pod odpowiedzią modelu (odsłaniany na hover) */
  .dcz-ai-wrap{align-self:flex-start;max-width:88%;display:flex;
    flex-direction:column;gap:3px}
  .dcz-ai-wrap .dcz-msg{max-width:100%}
  .dcz-msg-akcje{display:flex;gap:3px;padding:0 2px;opacity:0;
    transform:translateY(-2px);pointer-events:none;transition:opacity .14s,transform .14s}
  .dcz-ai-wrap:hover .dcz-msg-akcje,.dcz-ai-wrap:focus-within .dcz-msg-akcje{
    opacity:1;transform:none;pointer-events:auto}
  .dcz-akcja-btn{border:1px solid var(--border,#E8E6E2);background:var(--card,#FFF);
    color:var(--text-3,#6E6E7A);border-radius:var(--dp-r-kontrolka);width:28px;height:26px;cursor:pointer;
    display:flex;align-items:center;justify-content:center;padding:0;transition: background-color .13s, border-color .13s, color .13s, box-shadow .13s, opacity .13s, transform .13s, filter .13s}
  .dcz-akcja-btn:hover{border-color:var(--gold,#B5A17C);color:var(--gold-dark,#8A7A58);
    background:var(--gold-ghost,#F7F5F0)}
  .dcz-akcja-btn.zrobione{border-color:var(--green,#4A7A60);color:var(--green,#4A7A60);
    background:rgba(74,122,96,.08)}
  /* pasek akcji dymka operatora (hover, lustrzany do .dcz-ai-wrap) */
  .dcz-op-wrap{align-self:flex-end;max-width:88%;display:flex;
    flex-direction:column;gap:3px;align-items:flex-end}
  .dcz-op-wrap .dcz-msg{max-width:100%}
  .dcz-op-wrap:hover .dcz-msg-akcje,.dcz-op-wrap:focus-within .dcz-msg-akcje{
    opacity:1;transform:none;pointer-events:auto}

  /* N5 — „Harvey pisze…" */
  .dcz-mysli{align-items:center;gap:8px}
  .dcz-mysli .dcz-ik{color:var(--gold-dark,#8A7A58)}
  .dcz-kropki{display:inline-flex;gap:4px}
  .dcz-pisze-et{font:500 var(--dn-fs-sm) var(--ff,'Inter',sans-serif);color:var(--text-4,#9A9AA2);
    letter-spacing:.01em}
  .dcz-pisze-et .lx{color:var(--gold-dark,#8A7A58);font-weight:600}
  .dcz-mysli.wstrzymana i{animation:none;opacity:.35}

  /* N4 — usunięcie wiadomości z kolejki */
  .dcz-kolejka-usun{display:inline-flex;align-items:center;gap:3px;border:none;
    background:none;cursor:pointer;color:var(--text-4,#9A9AA2);
    font:600 var(--dn-fs-xs) var(--ff,'Inter',sans-serif);padding:1px 5px;border-radius:var(--dp-r-mikro);
    transition: background-color .13s, border-color .13s, color .13s, box-shadow .13s, opacity .13s, transform .13s, filter .13s}
  .dcz-kolejka-usun:hover{color:var(--red,#A04040);background:#FBF1F1}

  /* N3 — schowek z pineskami */
  .dcz-schowek-lista{max-height:340px;overflow-y:auto;display:flex;
    flex-direction:column;gap:6px;padding:2px}
  .dcz-pineska{border:1px solid var(--border,#E8E6E2);border-radius:var(--dp-r-kontrolka);
    background:var(--surface,#F3F3F1);padding:7px 9px}
  .dcz-pineska-gora{display:flex;align-items:center;gap:6px;margin-bottom:4px}
  .dcz-pineska-gora .zr{flex:1;font:600 var(--dn-fs-xs) var(--ff,'Inter',sans-serif);
    color:var(--text-4,#9A9AA2);letter-spacing:.03em;text-transform:uppercase;
    overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
  .dcz-pineska-nrz{display:flex;gap:2px;flex-shrink:0}
  .dcz-pineska-nrz button{border:none;background:none;cursor:pointer;
    color:var(--text-3,#6E6E7A);padding:3px 4px;border-radius:var(--dp-r-mikro);
    display:flex;align-items:center;transition: background-color .12s, border-color .12s, color .12s, box-shadow .12s, opacity .12s, transform .12s, filter .12s}
  .dcz-pineska-nrz button:hover{background:var(--gold-ghost,#F7F5F0);color:var(--gold-dark,#8A7A58)}
  .dcz-pineska-nrz button.usun:hover{color:var(--red,#A04040);background:#FBF1F1}
  .dcz-pineska-tresc{font:400 var(--dn-fs-sm)/1.5 var(--ff,'Inter',sans-serif);color:var(--text-2,#4A4A56);
    white-space:pre-wrap;overflow:hidden;cursor:pointer;max-height:44px;
    -webkit-mask-image:linear-gradient(180deg,#000 60%,transparent);position:relative}
  .dcz-pineska-tresc.rozwin{max-height:none;-webkit-mask-image:none}

  /* N6 — modal Platinum (dialog z wyborem) */
  .dcz-modal-overlay{position:fixed;inset:0;z-index:calc(var(--dn-warstwa-okno) + 3);background:rgba(12,31,20,.28);
    backdrop-filter:blur(2px);display:flex;align-items:center;justify-content:center;
    padding:20px;animation:dczFade .16s ease}
  @keyframes dczFade{from{opacity:0}to{opacity:1}}
  .dcz-modal{width:100%;max-width:420px;background:var(--card,#fff);
    border:1px solid var(--border,#E8E6E2);border-radius:var(--dp-r-lg);
    box-shadow:0 24px 64px rgba(0,0,0,.22);padding:20px 22px 18px}
  .dcz-modal-tytul{font-family:var(--ff-s,'Cormorant Garamond',serif);font-size:var(--dn-fs-xl);
    font-weight:600;color:var(--text,#1A1A24);margin-bottom:8px}
  .dcz-modal-tekst{font:400 var(--dn-fs-base)/1.6 var(--ff,'Inter',sans-serif);
    color:var(--text-2,#4A4A56);margin-bottom:18px}
  .dcz-modal-akcje{display:flex;flex-wrap:wrap;gap:8px;justify-content:flex-end}
  .dcz-modal-btn{display:inline-flex;align-items:center;gap:6px;border-radius:var(--dp-r-kontrolka);
    border:1px solid var(--border,#E8E6E2);background:var(--card,#fff);cursor:pointer;
    color:var(--text-2,#4A4A56);font:600 var(--dn-fs-sm) var(--ff,'Inter',sans-serif);
    padding:9px 15px;transition: background-color .14s, border-color .14s, color .14s, box-shadow .14s, opacity .14s, transform .14s, filter .14s}
  .dcz-modal-btn:hover{border-color:var(--gold,#B5A17C);color:var(--gold-dark,#8A7A58);
    background:var(--gold-ghost,#F7F5F0)}
  .dcz-modal-btn.sekundarny{color:var(--text-3,#6E6E7A)}
  .dcz-modal-btn.zapisz{background:var(--forest,#0C1F14);border-color:var(--forest,#0C1F14);
    color:var(--gold-light,#E0D0A8)}
  .dcz-modal-btn.zapisz:hover{background:var(--forest-2,#1A4D2E);color:#fff}
  .dcz-modal-btn.usun{color:var(--red,#A04040);border-color:#EFD9D9}
  .dcz-modal-btn.usun:hover{background:#FBF1F1;border-color:var(--red,#A04040);color:var(--red,#A04040)}

  /* STUDIO — karta potwierdzenia zapisu do dokumentu */
  .dcz-studio-karta{align-self:flex-start;max-width:88%;background:var(--card,#fff);
    border:1px solid var(--gold,#B5A17C);border-left-width:3px;border-radius:var(--dp-r-karta);
    border-bottom-left-radius:var(--dn-r-xs);padding:10px 13px;display:flex;flex-direction:column;gap:6px}
  .dcz-studio-karta.blad{border-color:var(--red,#A04040);background:#FBF1F1}
  .dcz-studio-karta .naglowek{display:flex;align-items:center;gap:7px;
    font:600 var(--dn-fs-sm)/1.4 var(--ff,'Inter',sans-serif);color:var(--gold-dark,#8A7A58)}
  .dcz-studio-karta.blad .naglowek{color:var(--red,#A04040)}
  .dcz-studio-karta .podglad{font:400 var(--dn-fs-sm)/1.5 var(--ff,'Inter',sans-serif);
    color:var(--text-3,#6E6E7A);white-space:pre-wrap;max-height:60px;overflow:hidden;
    -webkit-mask-image:linear-gradient(180deg,#000 55%,transparent)}
  .dcz-studio-karta .info{font:400 var(--dn-fs-sm)/1.5 var(--ff,'Inter',sans-serif);
    color:var(--text-2,#4A4A56)}
  .dcz-studio-karta .akcje{display:flex;flex-wrap:wrap;gap:6px}
  .dcz-studio-karta .akcje button{display:inline-flex;align-items:center;gap:5px;
    border:1px solid var(--border,#E8E6E2);background:var(--card,#fff);cursor:pointer;
    border-radius:var(--dp-r-kontrolka);padding:5px 10px;font:600 var(--dn-fs-sm) var(--ff,'Inter',sans-serif);
    color:var(--text-2,#4A4A56);transition: background-color .14s, border-color .14s, color .14s, box-shadow .14s, opacity .14s, transform .14s, filter .14s}
  .dcz-studio-karta .akcje button:hover{border-color:var(--gold,#B5A17C);
    color:var(--gold-dark,#8A7A58);background:var(--gold-ghost,#F7F5F0)}

  /* MOST — karta potwierdzenia [URUCHOM-SILNIK] i blok
     postępu biegu silnika; sama stylistyka co karta Studio (Platinum
     Premium), akcent leśny zamiast złotego — odróżnia „procedurę" od
     „dokumentu" na pierwszy rzut oka. */
  .dcz-studio-karta.most{border-color:var(--forest-2,#1A4D2E)}
  .dcz-studio-karta.most .naglowek{color:var(--forest-2,#1A4D2E)}
  .dcz-studio-karta.most.blad{border-color:var(--red,#A04040);background:#FBF1F1}
  .dcz-studio-karta.most.blad .naglowek{color:var(--red,#A04040)}
  .dcz-most-chk{display:flex;align-items:center;gap:6px;cursor:pointer;user-select:none;
    font:400 var(--dn-fs-sm) var(--ff,'Inter',sans-serif);color:var(--text-3,#6E6E7A)}
  .dcz-most-chk input{accent-color:var(--forest-2,#1A4D2E)}
  /* blok postępu — <details>/<summary> natywne (bez JS do zwijania) */
  details.dcz-studio-karta.silnik{padding:10px 13px}
  details.dcz-studio-karta.silnik summary{cursor:pointer;list-style:none;
    display:flex;align-items:center;gap:7px;font:600 var(--dn-fs-sm)/1.4 var(--ff,'Inter',sans-serif);
    color:var(--forest-2,#1A4D2E)}
  details.dcz-studio-karta.silnik summary::-webkit-details-marker{display:none}
  details.dcz-studio-karta.silnik[open] summary{margin-bottom:8px}
  details.dcz-studio-karta.silnik.blad summary{color:var(--red,#A04040)}
  .dcz-silnik-kropki{display:inline-flex;gap:4px;margin-left:2px}
  .dcz-silnik-kropki i{width:5px;height:5px;border-radius:var(--dp-r-kolo);
    background:var(--forest-2,#1A4D2E);animation:dczPulse 1.2s infinite ease-in-out}
  .dcz-silnik-kropki i:nth-child(2){animation-delay:.18s}
  .dcz-silnik-kropki i:nth-child(3){animation-delay:.36s}
  .dcz-silnik-kroki{display:flex;flex-direction:column;gap:6px;max-height:280px;
    overflow-y:auto}
  .dcz-silnik-krok{font:400 var(--dn-fs-sm)/1.5 var(--ff,'Inter',sans-serif);
    color:var(--text-2,#4A4A56);white-space:pre-wrap}
  .dcz-silnik-krok.init{color:var(--text-3,#6E6E7A);font-style:italic}
  .dcz-silnik-krok.myslenie{color:var(--text-4,#9A9AA2);font-style:italic}
  .dcz-silnik-krok.etap{font-weight:600;color:var(--gold-dark,#8A7A58);
    text-transform:uppercase;font-size:var(--dn-fs-xs);letter-spacing:.03em}
  .dcz-chip-narzedzie{margin:1px 4px 1px 0}
  .dcz-chip-narzedzie.blad{border-color:var(--red,#A04040);color:var(--red,#A04040)}

  /* CYTATY — blok cytowany w dymku (linie „> …") */
  .dcz-msg .dcz-cytat{border-left:3px solid var(--gold,#B5A17C);
    background:rgba(181,161,124,.10);padding:5px 10px;margin:3px 0;
    border-radius:0 var(--dp-r-kontrolka) var(--dp-r-kontrolka) 0;color:inherit;opacity:.94}
  .dcz-msg.op .dcz-cytat{border-left-color:var(--gold-light,#E0D0A8);
    background:rgba(255,255,255,.10)}

  /* PODGLĄD NA ŻYWO — co model robi w trakcie wymiany (tekst, narzędzia, wyniki) */
  .dcz-podglad{align-self:stretch;margin:4px 0 2px;padding:6px 10px;border-left:3px solid var(--gold,#B5A17C);
    font:400 var(--dn-fs-sm) var(--ff,'Inter',sans-serif);color:var(--text-3,#6B6B73);
    max-height:min(45vh,420px);overflow-y:auto;display:flex;flex-direction:column;gap:3px;
    /* w kolumnie flex .dcz-lista panel z overflow ściskał się do jednej linii przy długiej rozmowie */
    flex-shrink:0}
  .dcz-podglad .pz-tekst{color:var(--text,#2A2A2E);white-space:pre-wrap}
  .dcz-podglad .pz-mysl{font-style:italic;white-space:pre-wrap}
  .dcz-podglad .pz-narz{font:500 var(--dn-fs-xs) var(--ff-m,'JetBrains Mono',monospace);color:var(--gold-dark,#8A7A58);
    overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
  .dcz-podglad .pz-wynik{font:400 var(--dn-fs-xs) var(--ff-m,'JetBrains Mono',monospace);
    overflow:hidden;text-overflow:ellipsis;white-space:nowrap;padding-left:12px}
  .dcz-podglad .pz-wynik.blad{color:var(--red,#A04040)}
  details.dcz-przebieg{align-self:flex-start;margin:0 0 4px;font:400 var(--dn-fs-xs) var(--ff,'Inter',sans-serif);
    color:var(--text-4,#9A9AA2);max-width:100%}
  details.dcz-przebieg summary{cursor:pointer}
  details.dcz-przebieg .dcz-podglad{max-height:360px}
  /* PODGLĄD JAK CZAT — przebieg trwającej wymiany, rozwinięty */
  .dcz-nz-mysl{align-self:stretch;margin:2px 0;padding:6px 10px;border-left:3px solid var(--plat-300,#D0D0D6);
    font:italic 400 var(--dn-fs-sm)/1.5 var(--ff,'Inter',sans-serif);color:var(--text-3,#6B6B73);white-space:pre-wrap;
    overflow-wrap:anywhere;flex-shrink:0}
  .dcz-nz-narz{align-self:stretch;margin:2px 0;padding:5px 10px;border-left:3px solid var(--gold,#B5A17C);
    background:var(--gold-ghost,#F7F5F0);border-radius:var(--dp-r-mikro);flex-shrink:0}
  .dcz-nz-narz-gl{font:600 var(--dn-fs-sm) var(--ff,'Inter',sans-serif);color:var(--gold-dark,#8A7A58)}
  .dcz-nz-we{margin-top:2px;font:400 var(--dn-fs-xs)/1.45 var(--ff-m,'JetBrains Mono',monospace);color:var(--text-3,#6B6B73);
    white-space:pre-wrap;overflow-wrap:anywhere;max-height:9em;overflow-y:auto}
  .dcz-nz-wynik{align-self:stretch;margin:0 0 4px 14px;padding:4px 10px;border-left:2px solid var(--plat-300,#D0D0D6);
    font:400 var(--dn-fs-xs)/1.45 var(--ff-m,'JetBrains Mono',monospace);color:var(--text-2,#4A4A52);
    white-space:pre-wrap;overflow-wrap:anywhere;max-height:16em;overflow-y:auto;flex-shrink:0}
  .dcz-nz-wynik.blad{color:var(--red,#A04040);border-left-color:var(--red,#A04040)}
  .dcz-nz-podagent{align-self:stretch;margin:2px 0 6px 18px;padding:4px 0 4px 10px;border-left:2px dashed var(--gold,#B5A17C);
    display:flex;flex-direction:column;gap:3px;flex-shrink:0}
  .dcz-nz-podagent-et{font:600 var(--dn-fs-xs) var(--ff,'Inter',sans-serif);color:var(--text-4,#9A9AA2);
    text-transform:uppercase;letter-spacing:.04em}
  .dcz-nz-tekst{font:400 var(--dn-fs-sm)/1.5 var(--ff,'Inter',sans-serif);color:var(--text,#2A2A2E);white-space:pre-wrap;
    overflow-wrap:anywhere}
  .dcz-nz-pisze::after{content:'▍';margin-left:2px;color:var(--gold-dark,#8A7A58);animation:dczPulse 1s infinite}

  /* TABELE — tabela Markdown w dymku (wyniki analiz) */
  .dcz-msg .dcz-tabela-opak{overflow-x:auto;margin:6px 0;max-width:100%}
  .dcz-msg .dcz-tabela{border-collapse:collapse;font-size:var(--dn-fs-sm);white-space:normal}
  .dcz-msg .dcz-tabela th,.dcz-msg .dcz-tabela td{border:1px solid var(--border);
    padding:3px 7px;text-align:left;vertical-align:top}
  .dcz-msg .dcz-tabela th{font-weight:600}

  /* CYTATY — pływający przycisk „Cytuj" nad zaznaczeniem w wątku */
  .dcz-cytuj-btn{position:fixed;z-index:calc(var(--dn-warstwa-okno) + 4);display:flex;align-items:center;gap:5px;
    border:1px solid var(--gold,#B5A17C);background:var(--card,#fff);cursor:pointer;
    border-radius:var(--dp-r-kontrolka);padding:5px 11px;font:600 var(--dn-fs-sm) var(--ff,'Inter',sans-serif);
    color:var(--gold-dark,#8A7A58);box-shadow:0 6px 22px rgba(0,0,0,.16);
    transition:background .12s}
  .dcz-cytuj-btn:hover{background:var(--gold-ghost,#F7F5F0)}
  `;
  document.head.appendChild(css);

  // ── DOM ──
  function el(tag, cls, txt){
    const n = document.createElement(tag);
    if(cls) n.className = cls;
    if(txt !== undefined) n.textContent = txt;
    return n;
  }
  // MOST — parsowanie danych zdarzeń SSE (wzorzec eaStrumien w hub-konsola.js)
  function safeJson(s){ try { return JSON.parse(s); } catch(_){ return {}; } }

  // ── ikony interfejsu — inline SVG w standardzie Danaco Hub
  //    (stroke: currentColor, grubość 1.7, zaokrąglone końcówki — jak IC()
  //    w hub-casebody.redesign.js; rejestry modułów nie są współdzielone,
  //    stąd własny komplet w identycznej stylistyce) ──
  const IKONY = {
    okulary:'<circle cx="6" cy="15" r="3.4"/><circle cx="18" cy="15" r="3.4"/><path d="M9.4 15h5.2"/><path d="M2.6 15 4.4 7.6A2 2 0 0 1 6.3 6H7"/><path d="M21.4 15 19.6 7.6A2 2 0 0 0 17.7 6H17"/>',
    klepsydra:'<path d="M6 2h12"/><path d="M6 22h12"/><path d="M8 2v3.5a4 4 0 0 0 1.7 3.2L12 10.5l2.3-1.8A4 4 0 0 0 16 5.5V2"/><path d="M8 22v-3.5a4 4 0 0 1 1.7-3.2L12 13.5l2.3 1.8a4 4 0 0 1 1.7 3.2V22"/>',
    teczka:'<path d="M22 19a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5l2 3h9a2 2 0 0 1 2 2z"/>',
    glob:'<circle cx="12" cy="12" r="9"/><path d="M3 12h18"/><path d="M12 3a13.5 13.5 0 0 1 0 18"/><path d="M12 3a13.5 13.5 0 0 0 0 18"/>',
    warstwy:'<path d="M12 2 2 7l10 5 10-5-10-5z"/><path d="M2 12l10 5 10-5"/><path d="M2 17l10 5 10-5"/>',
    koperta:'<rect x="3" y="5" width="18" height="14" rx="2"/><path d="m3 7 9 6 9-6"/>',
    skaner:'<rect x="3" y="8" width="18" height="9" rx="1.5"/><path d="M6 8V5h12v3"/><path d="M8 21h8"/><path d="M12 17v4"/>',
    spinacz:'<path d="M21.44 11.05l-9.19 9.19a6 6 0 0 1-8.49-8.49l9.19-9.19a4 4 0 0 1 5.66 5.66l-9.2 9.19a2 2 0 0 1-2.83-2.83l8.49-8.48"/>',
    mikrofon:'<path d="M12 1a3 3 0 0 0-3 3v8a3 3 0 0 0 6 0V4a3 3 0 0 0-3-3z"/><path d="M19 10v2a7 7 0 0 1-14 0v-2"/><line x1="12" y1="19" x2="12" y2="23"/><line x1="8" y1="23" x2="16" y2="23"/>',
    stop:'<rect x="6" y="6" width="12" height="12" rx="1.5"/>',
    pauza:'<rect x="7" y="5" width="3.5" height="14" rx="1"/><rect x="13.5" y="5" width="3.5" height="14" rx="1"/>',
    wznow:'<polygon points="8 5 19 12 8 19 8 5"/>',
    cofnij:'<polyline points="9 14 4 9 9 4"/><path d="M20 20v-7a4 4 0 0 0-4-4H4"/>',
    zebatka:'<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z"/>',
    menu:'<line x1="4" y1="7" x2="20" y2="7"/><line x1="4" y1="12" x2="20" y2="12"/><line x1="4" y1="17" x2="20" y2="17"/>',
    dzwonek:'<path d="M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9"/><path d="M13.73 21a2 2 0 0 1-3.46 0"/>',
    zapis:'<path d="M19 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11l5 5v11a2 2 0 0 1-2 2z"/><polyline points="17 21 17 13 7 13 7 21"/><polyline points="7 3 7 8 15 8"/>',
    olowek:'<path d="M12 20h9"/><path d="M16.5 3.5a2.12 2.12 0 0 1 3 3L7 19l-4 1 1-4 12.5-12.5z"/>',
    kosz:'<polyline points="3 6 5 6 21 6"/><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/>',
    plus:'<line x1="12" y1="5" x2="12" y2="19"/><line x1="5" y1="12" x2="19" y2="12"/>',
    rozwin:'<polyline points="15 3 21 3 21 9"/><polyline points="9 21 3 21 3 15"/><line x1="21" y1="3" x2="14" y2="10"/><line x1="3" y1="21" x2="10" y2="14"/>',
    zamknij:'<line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/>',
    odswiez:'<polyline points="1 4 1 10 7 10"/><path d="M3.51 15a9 9 0 1 0 2.13-9.36L1 10"/>',
    pobierz:'<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" y1="15" x2="12" y2="3"/>',
    blyskawica:'<polygon points="13 2 3 14 12 14 11 22 21 10 12 10 13 2"/>',
    rozmowy:'<path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/>',
    model:'<path d="M12 3l1.9 5.1L19 10l-5.1 1.9L12 17l-1.9-5.1L5 10l5.1-1.9z"/><path d="M19 15l.8 2.2L22 18l-2.2.8L19 21l-.8-2.2L16 18l2.2-.8z"/>',
    ptaszek:'<polyline points="20 6 9 17 4 12"/>',
    szewron:'<polyline points="6 9 12 15 18 9"/>',
    kropka:'<circle cx="12" cy="12" r="5" fill="currentColor" stroke="none"/>',
    kolko:'<circle cx="12" cy="12" r="5"/>',
    gora:'<line x1="12" y1="20" x2="12" y2="8"/><polyline points="5 15 12 8 19 15"/><line x1="5" y1="4" x2="19" y2="4"/>',
    dol:'<line x1="12" y1="4" x2="12" y2="16"/><polyline points="5 9 12 16 19 9"/><line x1="5" y1="20" x2="19" y2="20"/>',
    wstecz:'<polyline points="17 17 12 12 7 17"/><polyline points="17 10 12 5 7 10"/>',
    dalej:'<polyline points="7 7 12 12 17 7"/><polyline points="7 14 12 19 17 14"/>',
    strzalka_dol:'<line x1="12" y1="5" x2="12" y2="19"/><polyline points="19 12 12 19 5 12"/>',
    pinezka:'<line x1="12" y1="17" x2="12" y2="22"/><path d="M9 3h6l-1 6 2.5 2.5V13H7.5v-1.5L10 9 9 3z"/>',
    kopiuj:'<rect x="9" y="9" width="11" height="11" rx="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/>',
    powtorz:'<polyline points="23 4 23 10 17 10"/><polyline points="1 20 1 14 7 14"/><path d="M3.51 9a9 9 0 0 1 14.85-3.36L23 10"/><path d="M1 14l4.64 4.36A9 9 0 0 0 20.49 15"/>',
    odepnij:'<line x1="2" y1="2" x2="22" y2="22"/><path d="M9 3h6l-1 6 2.5 2.5V13H12"/><line x1="12" y1="17" x2="12" y2="22"/>',
    zakoncz:'<path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"/><polyline points="16 17 21 12 16 7"/><line x1="21" y1="12" x2="9" y2="12"/>',
    pioro:'<path d="M12 19l7-7 3 3-7 7-3-3z"/><path d="M18 13l-1.5-7.5L2 2l3.5 14.5L13 18l5-5z"/><path d="M2 2l7.586 7.586"/><circle cx="11" cy="11" r="2"/>',
    galaz:'<line x1="6" y1="3" x2="6" y2="15"/><circle cx="18" cy="6" r="3"/><circle cx="6" cy="18" r="3"/><path d="M18 9a9 9 0 0 1-9 9"/>',
    klucz:'<path d="M14.7 6.3a1 1 0 0 0 0 1.4l1.6 1.6a1 1 0 0 0 1.4 0l3.77-3.77a6 6 0 0 1-7.94 7.94l-6.91 6.91a2.12 2.12 0 0 1-3-3l6.91-6.91a6 6 0 0 1 7.94-7.94l-3.76 3.76z"/>',
  };
  function ik(nazwa, cls){
    const sp = el('span', 'dcz-ik' + (cls ? ' ' + cls : ''));
    sp.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" '
      + 'stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" '
      + 'aria-hidden="true">' + (IKONY[nazwa] || '') + '</svg>';
    return sp;
  }
  function ikSpan(nazwa){
    const sp = el('span', 'ik');
    sp.appendChild(ik(nazwa, 's12'));
    return sp;
  }
  function tytulMenu(nazwa, tekst){
    const t = el('div', 'dcz-menu-tytul');
    if(nazwa) t.appendChild(ik(nazwa, 's14'));
    t.appendChild(document.createTextNode(tekst));
    return t;
  }

  // ── menu pływające (jedno naraz) ──
  let menuOtwarte = null;
  function zamknijMenu(){
    if(menuOtwarte){ menuOtwarte.remove(); menuOtwarte = null; }
  }
  function otworzMenu(kotwica, zbuduj){
    zamknijMenu();
    const m = el('div', 'dcz-menu');
    zbuduj(m);
    document.body.appendChild(m);
    const r = kotwica.getBoundingClientRect();
    const mw = Math.min(m.offsetWidth || 240, window.innerWidth - 16);
    let x = Math.min(r.left, window.innerWidth - mw - 8);
    let y = r.bottom + 6;
    const mh = m.offsetHeight || 200;
    if(y + mh > window.innerHeight - 8) y = Math.max(8, r.top - mh - 6);
    m.style.left = Math.max(8, x) + 'px';
    m.style.top = y + 'px';
    menuOtwarte = m;
    return m;
  }
  document.addEventListener('click', (e) => {
    if(menuOtwarte && !menuOtwarte.contains(e.target)) zamknijMenu();
  }, true);

  // ── panel boczny (Hub: flex-dziecko .app; tryb gościnny: fixed w body) ──
  const panel = el('div'); panel.id = 'dcz-panel';
  panel.setAttribute('role', 'dialog');
  panel.setAttribute('aria-label', 'Danaco Harvey — rozmowa');
  panel.setAttribute('tabindex', '-1');
  // Poza powłoką Huba belka jest nakładką na pełną wysokość okna i przykrywa
  // aplikację gospodarza — wtedy i tylko wtedy jest oknem modalnym.
  if(GOSC) panel.setAttribute('aria-modal', 'true');
  const app = GOSC ? document.body
    : (document.querySelector('.app') || document.body);
  app.appendChild(panel);
  if(GOSC){
    document.body.classList.add('dcz-goscinny');
    // gospodarz Danaco Pilot (eadmin.html) — FAB przesunięty nad kompozytor
    if(document.querySelector('.ea-app'))
      document.body.classList.add('dcz-gosc-eadmin');
  }

  const pHead = el('div', 'dcz-head');
  const pDot = el('span', 'dcz-dot');
  pHead.appendChild(pDot);
  const pTytul = el('span', 'dcz-tytul');
  pTytul.appendChild(document.createTextNode('Danaco '));
  pTytul.appendChild(el('span', 'lx', 'Harvey'));
  pHead.appendChild(pTytul);
  const pillRozmowa = el('button', 'dcz-rozmowa-pill');
  pillRozmowa.type = 'button';
  pillRozmowa.title = 'Rozmowy — przełącz, zmień nazwę, nowa rozmowa';
  const pillRozmowaNz = el('span', 'nz');
  pillRozmowa.appendChild(pillRozmowaNz);
  pillRozmowa.appendChild(ik('szewron', 's10 strz'));
  pHead.appendChild(pillRozmowa);
  pHead.appendChild(el('div', 'dcz-head-spacer'));
  const btnSchowek = el('button', 'dcz-ikona'); btnSchowek.appendChild(ik('pinezka')); btnSchowek.title = 'Schowek (pineski)';
  const btnFunkcje = el('button', 'dcz-ikona'); btnFunkcje.appendChild(ik('menu')); btnFunkcje.title = 'Funkcje';
  const btnUstaw = el('button', 'dcz-ikona'); btnUstaw.appendChild(ik('zebatka')); btnUstaw.title = 'Ustawienia czatu';
  const btnZamk = el('button', 'dcz-ikona'); btnZamk.appendChild(ik('zamknij')); btnZamk.title = 'Zamknij (Esc)';
  pHead.appendChild(btnSchowek); pHead.appendChild(btnFunkcje); pHead.appendChild(btnUstaw); pHead.appendChild(btnZamk);
  panel.appendChild(pHead);

  // górny pasek — pastylka modelu + tryby pamięci + sygnatura sprawy
  const przelaczniki = [];
  function zbudujPrzelacznik(){
    const grupa = el('div', 'dcz-tryby');
    TRYBY_PAMIECI.forEach(([id, ikona, etykieta, opis]) => {
      const b = el('button', 'dcz-tryb');
      b.type = 'button';
      b.dataset.tryb = id;
      b.appendChild(ik(ikona, 's14'));
      b.appendChild(el('span', 'et', etykieta));
      b.title = opis;
      b.addEventListener('click', () => {
        aktywna().pamiec = id; zapisz(); odswiezTryby();
      });
      grupa.appendChild(b);
    });
    przelaczniki.push(grupa);
    return grupa;
  }
  function odswiezTryby(){
    const efekt = trybEfektywny();
    const wybrany = aktywna().pamiec;
    const brakSprawy = !biezacaSprawa();
    przelaczniki.forEach(grupa => {
      Array.prototype.forEach.call(grupa.querySelectorAll('.dcz-tryb'), b => {
        const id = b.dataset.tryb;
        const def = TRYBY_PAMIECI.filter(t => t[0] === id)[0];
        b.classList.toggle('aktywny', id === efekt);
        b.classList.toggle('fallback',
          id === 'sprawa' && wybrany === 'sprawa' && efekt === 'sesja');
        b.title = (id === 'sprawa' && brakSprawy)
          ? 'Sprawa — otwórz sprawę, aby zapisywać jej pamięć (teraz działa tryb „sesja").'
          : def[3];
      });
    });
  }

  const pasek = el('div', 'dcz-pasek');
  const pillModel = el('button', 'dcz-model-pill');
  pillModel.type = 'button';
  pillModel.title = 'Model tej rozmowy';
  const pillModelIk = el('span', 'ik');
  pillModelIk.appendChild(ik('model', 's12'));
  pillModel.appendChild(pillModelIk);
  const pillModelWart = el('span', 'wart');
  pillModel.appendChild(pillModelWart);
  pillModel.appendChild(ik('szewron', 's10 strz'));
  pasek.appendChild(pillModel);
  pasek.appendChild(zbudujPrzelacznik());
  const sygBadge = el('span', 'dcz-syg'); sygBadge.style.display = 'none';
  // ROZMOWY SPRAW (15.09.2026): klik w znacznik sprawy przełącza na rozmowę
  // przypisaną do tej sprawy (tworzy ją przy pierwszym użyciu).
  sygBadge.setAttribute('role', 'button');
  sygBadge.tabIndex = 0;
  sygBadge.style.cursor = 'pointer';
  sygBadge.addEventListener('click', () => { const sp = biezacaSprawa(); if(sp) rozmowaSprawy(sp); });
  sygBadge.addEventListener('keydown', (e) => {
    if(e.key === 'Enter' || e.key === ' '){ e.preventDefault(); const sp = biezacaSprawa(); if(sp) rozmowaSprawy(sp); }
  });
  pasek.appendChild(sygBadge);
  panel.appendChild(pasek);

  function odswiezModel(){
    pillModelWart.textContent = etykietaModelu(aktywna().model);
  }
  pillModel.addEventListener('click', (e) => {
    e.stopPropagation();
    otworzMenu(pillModel, (m) => {
      m.appendChild(el('div', 'dcz-menu-tytul', 'Model rozmowy'));
      MODELE.forEach(([v, t]) => {
        const p = el('button', 'dcz-menu-poz');
        p.type = 'button';
        p.appendChild(ikSpan('model'));
        p.appendChild(el('span', '', t));
        if(aktywna().model === v){
          p.classList.add('aktywna');
          const znk = el('span', 'znk');
          znk.appendChild(ik('ptaszek', 's12'));
          p.appendChild(znk);
        }
        p.addEventListener('click', () => {
          aktywna().model = v; zapisz(); odswiezModel(); zamknijMenu();
        });
        m.appendChild(p);
      });
    });
  });

  function odswiezRozmowaPill(){
    pillRozmowaNz.textContent = aktywna().nazwa;
  }

  const pLista = el('div', 'dcz-lista');
  // Obszar żywy: czytnik ekranu ogłasza dopisane wiadomości. `polite` — bo
  // odpowiedź modelu przychodzi strumieniem i `assertive` przerywałby ją
  // przy każdym fragmencie. Obszar przewija się, więc ma własny przystanek
  // Tab i nazwę (axe: scrollable-region-focusable).
  pLista.setAttribute('role', 'log');
  pLista.setAttribute('aria-live', 'polite');
  pLista.setAttribute('aria-relevant', 'additions text');
  pLista.setAttribute('aria-label', 'Przebieg rozmowy z Harveyem');
  pLista.setAttribute('tabindex', '0');
  panel.appendChild(pLista);

  // ── dymek szybkiego pytania (zawsze AKTYWNA rozmowa) ──
  const pop = el('div'); pop.id = 'dcz-pop';
  pop.setAttribute('role', 'dialog');
  pop.setAttribute('aria-modal', 'true');
  pop.setAttribute('aria-label', 'Harvey — szybkie pytanie');
  pop.setAttribute('tabindex', '-1');
  const qHead = el('div', 'dcz-head');
  const qDot = el('span', 'dcz-dot');
  qHead.appendChild(qDot);
  const qTytul = el('span', 'dcz-tytul');
  qTytul.appendChild(document.createTextNode('Danaco '));
  qTytul.appendChild(el('span', 'lx', 'Harvey'));
  qHead.appendChild(qTytul);
  qHead.appendChild(el('div', 'dcz-head-spacer'));
  const btnRozwin = el('button', 'dcz-ikona'); btnRozwin.appendChild(ik('rozwin')); btnRozwin.title = 'Otwórz pełne okno czatu';
  const btnZamkQ = el('button', 'dcz-ikona'); btnZamkQ.appendChild(ik('zamknij')); btnZamkQ.title = 'Zamknij';
  qHead.appendChild(btnRozwin); qHead.appendChild(btnZamkQ);
  pop.appendChild(qHead);
  const qPasek = el('div', 'dcz-pasek');
  qPasek.appendChild(zbudujPrzelacznik());
  pop.appendChild(qPasek);
  const qLista = el('div', 'dcz-lista');
  qLista.setAttribute('role', 'log');
  qLista.setAttribute('aria-live', 'polite');
  qLista.setAttribute('aria-relevant', 'additions text');
  qLista.setAttribute('aria-label', 'Przebieg szybkiego pytania');
  qLista.setAttribute('tabindex', '0');
  pop.appendChild(qLista);

  // ── kompozytor (wspólna fabryka dla belki i dymka) ──
  const kompozytory = [];
  const WSPARCIE_MOWY = !!(window.SpeechRecognition || window.webkitSpeechRecognition);
  function autoRosnij(ta, kontener){
    ta.style.height = 'auto';
    const maks = Math.max(120, Math.round((kontener.clientHeight || 640) * 0.4));
    ta.style.height = Math.min(ta.scrollHeight, maks) + 'px';
  }
  function zbudujKompozytor(kontener){
    const k = el('div', 'dcz-komp');
    const chipy = el('div', 'dcz-komp-chipy');
    const ta = document.createElement('textarea');
    ta.rows = 3;
    ta.placeholder = 'Napisz do Harveya… (Enter — wyślij, Shift+Enter — nowa linia)';
    ta.setAttribute('aria-label', 'Wiadomość do Harveya');
    const pasekK = el('div', 'dcz-komp-pasek');
    const inputPlik = document.createElement('input');
    inputPlik.type = 'file';
    inputPlik.setAttribute('aria-label', 'Załącznik do wiadomości');
    inputPlik.accept = ROZSZERZENIA.map(r => '.' + r).join(',');
    inputPlik.multiple = true;
    inputPlik.style.display = 'none';
    const btnPlik = el('button', 'dcz-nrz');
    btnPlik.appendChild(ik('spinacz'));
    btnPlik.type = 'button';
    btnPlik.title = 'Załącz plik (pdf, docx, txt, md, png, jpg · do 25 MB)';
    btnPlik.addEventListener('click', () => inputPlik.click());
    inputPlik.addEventListener('change', () => {
      if(inputPlik.files && inputPlik.files.length) Array.from(inputPlik.files).forEach(f => wgrajPlik(f));
      inputPlik.value = '';
    });
    let btnMowa = null;
    if(WSPARCIE_MOWY){
      btnMowa = el('button', 'dcz-nrz');
      btnMowa.appendChild(ik('mikrofon'));
      btnMowa.type = 'button';
      btnMowa.title = 'Wprowadzanie głosowe (pl-PL) — mowa dopisywana do pola; opcje w Ustawieniach → Dyktowanie';
      btnMowa.addEventListener('click', () => przelaczDyktowanie(kp));
    }
    const wskaz = el('span', 'dcz-wskaz', '');
    // WSTRZYMAJ/WZNÓW — widoczny tylko w trakcie biegu, obok „Stop"
    const btnPauza = el('button', 'dcz-wyslij pauza');
    btnPauza.type = 'button';
    btnPauza.style.display = 'none';
    btnPauza.addEventListener('click', () => przelaczPauze());
    const btn = el('button', 'dcz-wyslij', 'Wyślij');
    btn.type = 'button';
    ta.addEventListener('input', () => autoRosnij(ta, kontener));
    // WKLEJANIE I PRZECIĄGANIE PLIKÓW (15.09.2026): pliki ze schowka (np. zrzut
    // ekranu) i upuszczone na pole wiadomości idą tą samą drogą co spinacz.
    ta.addEventListener('paste', (e) => {
      const pliki = e.clipboardData && e.clipboardData.files ? Array.from(e.clipboardData.files) : [];
      if(!pliki.length) return;
      e.preventDefault();
      pliki.forEach(f => wgrajPlik(f));
    });
    k.addEventListener('dragover', (e) => {
      if(e.dataTransfer && Array.from(e.dataTransfer.types || []).indexOf('Files') >= 0){
        e.preventDefault(); k.classList.add('dcz-upusc');
      }
    });
    k.addEventListener('dragleave', () => k.classList.remove('dcz-upusc'));
    k.addEventListener('drop', (e) => {
      k.classList.remove('dcz-upusc');
      const pliki = e.dataTransfer && e.dataTransfer.files ? Array.from(e.dataTransfer.files) : [];
      if(!pliki.length) return;
      e.preventDefault();
      pliki.forEach(f => wgrajPlik(f));
    });
    ta.addEventListener('keydown', (e) => {
      if(e.key === 'Enter' && !e.shiftKey){ e.preventDefault(); wyslijZPola(kp); }
    });
    btn.addEventListener('click', () => {
      if(bieg(aktywna().id).zajety) zatrzymaj();
      else wyslijZPola(kp);
    });
    // ROZMOWA Z AGENTEM (15.09.2026): wybór jednego z agentów analizy dla bieżącej
    // rozmowy; każda wiadomość idzie z blokiem metodologii wybranego agenta.
    let wyborAgenta = null;
    if(agenciAnalizy().length){
      wyborAgenta = document.createElement('select');
      wyborAgenta.className = 'dcz-agent-wybor';
      wyborAgenta.setAttribute('aria-label', 'Agent analizy dla tej rozmowy');
      const o0 = document.createElement('option'); o0.value = ''; o0.textContent = 'Harvey (bez agenta)';
      wyborAgenta.appendChild(o0);
      agenciAnalizy().forEach(([klucz, meta]) => {
        const o = document.createElement('option');
        o.value = klucz; o.textContent = klucz + (meta.lac ? ' · ' + meta.lac : '');
        o.title = meta.misja || '';
        wyborAgenta.appendChild(o);
      });
      wyborAgenta.addEventListener('change', () => {
        const r = aktywna();
        r.agent = wyborAgenta.value || '';
        zapisz(); odswiezKompozytory();
      });
    }
    pasekK.appendChild(btnPlik);
    if(btnMowa) pasekK.appendChild(btnMowa);
    if(wyborAgenta) pasekK.appendChild(wyborAgenta);
    // WSZEDZIE: most Studio tylko tam, gdzie żyje edytor (shell Huba —
    // hub-edytor.js ładuje się przed hub-czat.js); w obcym dokumencie
    // (/eadmin, /poczta) przycisk ukryty. Poczta i skaner zostają — ich
    // API (/api/poczta/*, /api/skaner/*) jest wspólne dla całego origin.
    if(typeof window.edytorStudioOdczyt === 'function'){
      const btnStudio = el('button', 'dcz-nrz');
      btnStudio.appendChild(ik('pioro'));
      btnStudio.type = 'button';
      btnStudio.title = 'Wczytaj bieżącą treść dokumentu z Danaco Studio do pola wiadomości';
      btnStudio.addEventListener('click', () => wczytajZeStudio(kp));
      pasekK.appendChild(btnStudio);
    }
    const btnPoczta = el('button', 'dcz-nrz');
    btnPoczta.appendChild(ik('koperta'));
    btnPoczta.type = 'button';
    btnPoczta.title = 'Wczytaj skrzynkę odbiorczą (Poczta Danaco) do pola wiadomości';
    btnPoczta.addEventListener('click', () => wczytajPoczteDoKontekstu(kp, btnPoczta));
    pasekK.appendChild(btnPoczta);
    const btnSkaner = el('button', 'dcz-nrz');
    btnSkaner.appendChild(ik('skaner'));
    btnSkaner.type = 'button';
    btnSkaner.title = 'Wczytaj status skanera i listę zeskanowanych dokumentów (Skaner Danaco) do pola wiadomości';
    btnSkaner.addEventListener('click', () => wczytajSkanerDoKontekstu(kp, btnSkaner));
    pasekK.appendChild(btnSkaner);
    pasekK.appendChild(wskaz);
    pasekK.appendChild(el('span', 'dcz-komp-spacer'));
    pasekK.appendChild(btnPauza);
    pasekK.appendChild(btn);
    k.appendChild(chipy); k.appendChild(ta); k.appendChild(pasekK);
    k.appendChild(inputPlik);
    // Udostępnianie katalogu Operatora — wspólny moduł czat-udostepnienia.js
    // (przycisk obok spinacza + plakietka nad polem wiadomości)
    if(window.DanacoUdostepnienia)
      window.DanacoUdostepnienia.zamontuj({ typ:'czat', pasek: pasekK,
        gniazdo: k, przed:'.dcz-wskaz', idRozmowy: () => aktywna().id });
    const kp = { k, ta, btn, btnPauza, btnMowa, chipy, wskaz, kontener, wyborAgenta };
    kompozytory.push(kp);
    return k;
  }
  function wyslijZPola(kp){
    const t = kp.ta.value.trim();
    if(!t && !zalacznikiOczekujace.length) return;
    kp.ta.value = '';
    autoRosnij(kp.ta, kp.kontener);
    wyslij(t || 'Zapoznaj się z załącznikiem.');
  }
  function odswiezKompozytory(){
    const b = bieg(aktywna().id);
    const zajety = b.zajety;
    const agentRozmowy = aktywna().agent || '';
    kompozytory.forEach(kp => {
      if(kp.wyborAgenta){
        kp.wyborAgenta.value = agentRozmowy;
        kp.wyborAgenta.classList.toggle('aktywny', !!agentRozmowy);
        const ma = agentRozmowy ? agenciAnalizy().filter(x => x[0] === agentRozmowy)[0] : null;
        kp.wyborAgenta.title = ma ? ('Rozmowa z agentem ' + agentRozmowy + ': ' + (ma[1].misja || ''))
                                  : 'Wybierz agenta analizy, z którym chcesz rozmawiać w tej rozmowie';
      }
      kp.btn.textContent = '';
      if(zajety){
        kp.btn.appendChild(ik('stop', 's12'));
        kp.btn.appendChild(document.createTextNode('Stop'));
      } else {
        kp.btn.appendChild(document.createTextNode('Wyślij'));
      }
      kp.btn.classList.toggle('stop', zajety);
      kp.btn.title = zajety
        ? 'Przerwij bieżącą wymianę (wiadomości napisane teraz trafią do kolejki)'
        : 'Wyślij (Enter)';
      // WSTRZYMAJ ↔ WZNÓW obok „Stop" (tylko w trakcie biegu)
      kp.btnPauza.style.display = zajety ? '' : 'none';
      if(zajety){
        kp.btnPauza.textContent = '';
        kp.btnPauza.appendChild(ik(b.wstrzymany ? 'wznow' : 'pauza', 's12'));
        kp.btnPauza.appendChild(document.createTextNode(
          b.wstrzymany ? 'Wznów' : 'Wstrzymaj'));
        kp.btnPauza.title = b.wstrzymany
          ? 'Wznów wstrzymany bieg — proces modelu pracuje dalej'
          : 'Wstrzymaj bieg modelu (proces zamrożony do wznowienia; '
            + 'czas pauzy nie zjada limitu czasu wymiany)';
      }
      if(!kp.wskaz.classList.contains('nagrywa'))
        kp.wskaz.textContent = zajety
          ? (b.wstrzymany ? 'model wstrzymany — Wznów, aby kontynuować'
                          : 'model pracuje — wiadomości trafią do kolejki')
          : '';
    });
  }
  function odswiezChipy(){
    kompozytory.forEach(kp => {
      kp.chipy.textContent = '';
      zalacznikiOczekujace.forEach((z, i) => {
        const c = el('span', 'dcz-chip');
        c.appendChild(ik('spinacz', 's12'));
        c.appendChild(document.createTextNode(z.nazwa + ' '));
        const x = el('button', '');
        x.appendChild(ik('zamknij', 's10'));
        x.type = 'button'; x.title = 'Usuń załącznik z wysyłki';
        x.addEventListener('click', () => {
          zalacznikiOczekujace.splice(i, 1); odswiezChipy();
        });
        c.appendChild(x);
        kp.chipy.appendChild(c);
      });
    });
  }

  panel.appendChild(zbudujKompozytor(panel));
  pop.appendChild(zbudujKompozytor(pop));
  document.body.appendChild(pop);

  // awatar + pastylka
  const fab = el('div'); fab.id = 'dcz-fab';
  const avatar = el('button'); avatar.id = 'dcz-avatar'; avatar.title = 'Danaco Harvey — otwórz czat';
  // Bez jawnej nazwy czytnik składał ją z treści tekstowej awatara i sąsiada
  // („DSzybkie pytanie"). Nazwa mówi, co przycisk robi.
  avatar.setAttribute('aria-label', 'Danaco Harvey — otwórz rozmowę');
  avatar.setAttribute('aria-expanded', 'false');
  avatar.setAttribute('aria-controls', 'dcz-panel');
  avatar.appendChild(document.createTextNode('D'));
  const avDot = el('span', 'dot'); avatar.appendChild(avDot);
  const btnSzybkie = el('button'); btnSzybkie.id = 'dcz-szybkie';
  btnSzybkie.textContent = 'Szybkie pytanie';
  btnSzybkie.setAttribute('aria-label', 'Harvey — zadaj szybkie pytanie');
  btnSzybkie.setAttribute('aria-expanded', 'false');
  btnSzybkie.setAttribute('aria-controls', 'dcz-pop');
  fab.appendChild(avatar); fab.appendChild(btnSzybkie);
  document.body.appendChild(fab);

  // ── CYTATY: cytowanie zaznaczenia wiadomości wątku ──────────────────────
  //    Zaznaczenie fragmentu DOWOLNEGO dymka (operatora lub Harveya) pokazuje
  //    pływający przycisk „Cytuj" — klik wstawia do pola kompozytora blok
  //    `> [cytat z wiadomości #<nr> — <kto>]:` + linie `> …`. Działa na
  //    każdej powierzchni (panel + pop-out), niezależnie od zgody Studio.
  function zbudujCytat(naglowek, tekst){
    const linie = String(tekst == null ? '' : tekst).replace(/\r\n?/g, '\n').split('\n');
    return '> ' + naglowek + ':\n' + linie.map(l => '> ' + l).join('\n');
  }
  function wstawCytatDoPola(kp, cytat){
    if(!kp || !kp.ta) return;
    const ta = kp.ta;
    let sep = '';
    if(ta.value) sep = /\n\n$/.test(ta.value) ? '' : (/\n$/.test(ta.value) ? '\n' : '\n\n');
    ta.value += sep + cytat + '\n\n';   // pusta linia, kursor pod cytatem
    try { autoRosnij(ta, kp.kontener); } catch(_){ window.__danacoUsterka && window.__danacoUsterka(_, 'hub-czat.js:1409'); }
    ta.focus();
    ta.selectionStart = ta.selectionEnd = ta.value.length;
  }
  const cytujBtn = el('button', 'dcz-cytuj-btn');
  cytujBtn.type = 'button';
  cytujBtn.title = 'Wstaw zaznaczony fragment jako cytat do pola wiadomości';
  cytujBtn.appendChild(ik('rozmowy', 's12'));
  cytujBtn.appendChild(document.createTextNode('Cytuj'));
  cytujBtn.style.display = 'none';
  document.body.appendChild(cytujBtn);
  let cytatZrodlo = null;   // { tekst, nr, kto, ktoryKp }
  function ukryjCytuj(){ cytujBtn.style.display = 'none'; cytatZrodlo = null; }
  function pokazCytujDlaZaznaczenia(lista, ktoryKp){
    const sel = window.getSelection();
    if(!sel || sel.isCollapsed || !sel.rangeCount){ ukryjCytuj(); return; }
    const tekst = sel.toString();
    if(!tekst.trim()){ ukryjCytuj(); return; }
    const doEl = (n) => n && (n.nodeType === 1 ? n : n.parentElement);
    const mA = doEl(sel.anchorNode), mF = doEl(sel.focusNode);
    const dymekA = mA && mA.closest ? mA.closest('.dcz-msg') : null;
    const dymekF = mF && mF.closest ? mF.closest('.dcz-msg') : null;
    // cytat tylko z JEDNEJ wiadomości tej listy (jednoznaczny nagłówek)
    if(!dymekA || dymekA !== dymekF || !lista.contains(dymekA)){ ukryjCytuj(); return; }
    const rect = sel.getRangeAt(0).getBoundingClientRect();
    if(!rect || (!rect.width && !rect.height)){ ukryjCytuj(); return; }
    cytatZrodlo = {
      tekst,
      nr: dymekA.getAttribute('data-msg-idx') || '?',
      kto: dymekA.classList.contains('op') ? 'właściciel' : 'Harvey',
      ktoryKp,
    };
    cytujBtn.style.display = 'flex';
    const bw = cytujBtn.offsetWidth || 76, bh = cytujBtn.offsetHeight || 28;
    let x = rect.left + rect.width / 2 - bw / 2;
    x = Math.max(8, Math.min(x, window.innerWidth - bw - 8));
    let y = rect.top - bh - 8;
    if(y < 8) y = rect.bottom + 8;
    cytujBtn.style.left = x + 'px';
    cytujBtn.style.top = y + 'px';
  }
  cytujBtn.addEventListener('mousedown', (e) => e.preventDefault());   // nie gub zaznaczenia
  cytujBtn.addEventListener('click', () => {
    if(!cytatZrodlo) return;
    const kp = kompozytory[cytatZrodlo.ktoryKp] || kompozytory[0];
    wstawCytatDoPola(kp, zbudujCytat(
      '[cytat z wiadomości #' + cytatZrodlo.nr + ' — ' + cytatZrodlo.kto + ']',
      cytatZrodlo.tekst));
    ukryjCytuj();
    try { window.getSelection().removeAllRanges(); } catch(_){ window.__danacoUsterka && window.__danacoUsterka(_, 'hub-czat.js:1458'); }
  });
  [[pLista, 0], [qLista, 1]].forEach(([lista, ktoryKp]) => {
    lista.addEventListener('mouseup', () =>
      setTimeout(() => pokazCytujDlaZaznaczenia(lista, ktoryKp), 0));
    lista.addEventListener('scroll', ukryjCytuj);
  });
  document.addEventListener('selectionchange', () => {
    if(cytujBtn.style.display === 'none') return;
    const sel = window.getSelection();
    if(!sel || sel.isCollapsed) ukryjCytuj();
  });

  // ── renderowanie wątku (obie listy z aktywnej rozmowy) ──
  function dymek(m){
    let cls = 'dcz-msg ';
    if(m.r === 'op') cls += 'op' + (m.kolejka ? ' kolejka' : '');
    else if(m.neutralny) cls += 'neutralny';
    else if(m.blad) cls += 'blad';
    else cls += 'ai';
    const d = el('div', cls);
    renderujTrescDymka(d, String(m.t));
    return d;
  }
  // bezpieczny mini-format: **pogrubienie** → <strong> (DOM, bez innerHTML)
  function formatujDo(cel, tekst){
    String(tekst).split(/\*\*(.+?)\*\*/g).forEach((czesc, i) => {
      if(!czesc) return;
      if(i % 2){ const b = document.createElement('strong'); b.textContent = czesc; cel.appendChild(b); }
      else cel.appendChild(document.createTextNode(czesc));
    });
  }
  // CYTATY: linie „> …" → blok cytowany (belka z lewej);
  // wiele cytatów w jednej wiadomości dozwolone; reszta tekstu bez zmian.
  // Wyłącznie DOM (formatujDo + textContent) — nigdy innerHTML z treści.
  // TABELE: tabela Markdown („| a | b |" i wiersz „|---|---|") → <table>;
  // komórki przez formatujDo (DOM + textContent), nigdy innerHTML z treści.
  const RE_SEP_TABELI = /^\s*\|?\s*:?-{3,}:?\s*(\|\s*:?-{3,}:?\s*)*\|?\s*$/;
  function komorkiTabeli(linia){
    let t = linia.trim();
    if(t.startsWith('|')) t = t.slice(1);
    if(t.endsWith('|')) t = t.slice(0, -1);
    return t.split('|').map(k => k.trim());
  }
  function renderujTrescDymka(d, tekst){
    const linie = String(tekst).split('\n');
    let zwykle = [];
    let poTabeli = false;
    const zrzucZwykle = (przedTabela) => {
      let s = zwykle.join('\n'); zwykle = [];
      if(poTabeli) s = s.replace(/^\n+/, '');
      if(przedTabela) s = s.replace(/\n+$/, '');
      if(s) renderujTekstZCytatami(d, s);
    };
    for(let i = 0; i < linie.length; i++){
      const naglowek = linie[i];
      const sep = linie[i + 1];
      if(naglowek.includes('|') && sep !== undefined && sep.includes('|') && RE_SEP_TABELI.test(sep)){
        zrzucZwykle(true);
        const tab = el('table', 'dcz-tabela');
        const thead = document.createElement('thead');
        const trn = document.createElement('tr');
        komorkiTabeli(naglowek).forEach(k => { const th = document.createElement('th'); formatujDo(th, k); trn.appendChild(th); });
        thead.appendChild(trn); tab.appendChild(thead);
        const tbody = document.createElement('tbody');
        let j = i + 2;
        while(j < linie.length && linie[j].trim() !== '' && linie[j].includes('|')){
          const tr = document.createElement('tr');
          komorkiTabeli(linie[j]).forEach(k => { const td = document.createElement('td'); formatujDo(td, k); tr.appendChild(td); });
          tbody.appendChild(tr); j++;
        }
        tab.appendChild(tbody);
        const opak = el('div', 'dcz-tabela-opak');
        opak.appendChild(tab); d.appendChild(opak);
        poTabeli = true;
        i = j - 1;
      } else {
        zwykle.push(naglowek);
      }
    }
    zrzucZwykle(false);
  }
  function renderujTekstZCytatami(d, tekst){
    const linie = tekst.split('\n');
    let bufor = [];            // zwykłe linie do najbliższego cytatu
    let cytatLinie = null;     // linie bieżącego bloku cytatu (bez prefiksu)
    let poCytacie = false;
    const zrzucBufor = (przedCytatem) => {
      let t = bufor.join('\n'); bufor = [];
      if(poCytacie) t = t.replace(/^\n+/, '');       // blok już łamie linię
      if(przedCytatem) t = t.replace(/\n+$/, '');
      if(t) formatujDo(d, t);
    };
    const zrzucCytat = () => {
      if(!cytatLinie) return;
      const c = el('div', 'dcz-cytat');
      formatujDo(c, cytatLinie.join('\n'));
      d.appendChild(c);
      cytatLinie = null;
      poCytacie = true;
    };
    linie.forEach(linia => {
      const mc = /^>( ?)(.*)$/.exec(linia);
      if(mc){
        if(!cytatLinie){ zrzucBufor(true); cytatLinie = []; }
        cytatLinie.push(mc[2]);
      } else {
        zrzucCytat();
        bufor.push(linia);
      }
    });
    zrzucCytat();
    zrzucBufor(false);
  }
  function meta(m){
    const kiedy = m.ts ? window.__danacoData.sformatujGodzine(m.ts, {hour:'2-digit', minute:'2-digit'}) : '';
    const kto = m.r === 'op' ? 'właściciel'
      : (m.nota ? 'nota'
      : (m.model === 'przypomnienie' ? 'przypomnienie na żywo' : ('Harvey' + (m.agent ? ' · ' + m.agent : ''))));
    const d = el('div', 'dcz-meta ' + (m.r === 'op' ? 'op' : 'ai'));
    if(m.r !== 'op' && m.model === 'przypomnienie') d.appendChild(ik('dzwonek', 's10'));
    // nazwa modelu nie zaśmieca etykiety — informacja w tooltipie
    if(m.r !== 'op' && m.model && m.model !== 'przypomnienie')
      d.title = 'model: ' + etykietaModelu(m.model);
    d.appendChild(document.createTextNode(kto + (kiedy ? ' · ' + kiedy : '')));
    if(m.r === 'op' && m.kolejka){
      d.appendChild(document.createTextNode(' · '));
      const wk = el('span', 'wkolejce', 'w kolejce ');
      wk.appendChild(ik('klepsydra', 's10'));
      d.appendChild(wk);
      // N4: wycofanie wiadomości z kolejki przed doręczeniem
      const usun = el('button', 'dcz-kolejka-usun');
      usun.type = 'button';
      usun.title = 'Usuń z kolejki — wycofaj tę wiadomość, zanim zostanie doręczona';
      usun.appendChild(ik('zamknij', 's10'));
      usun.appendChild(document.createTextNode('usuń'));
      usun.addEventListener('click', (e) => { e.stopPropagation(); usunZKolejki(m); });
      d.appendChild(document.createTextNode(' '));
      d.appendChild(usun);
    }
    if(m.r !== 'op' && ustawienia.pokaz_koszt && typeof m.koszt === 'number'){
      d.appendChild(document.createTextNode(' · '));
      d.appendChild(el('span', 'koszt', m.koszt.toFixed(4) + ' $'));
    }
    return d;
  }
  // ── N2: paski akcji pod dymkami (odsłaniane na hover) ──
  const TYTUL_USUN = 'Usuń wiadomość z widoku wątku — treść pozostaje '
    + 'w pamięci sesji modelu';
  function akcjaBtn(bar, ikona, tytul, fn){
    const b = el('button', 'dcz-akcja-btn');
    b.type = 'button'; b.title = tytul;
    b.appendChild(ik(ikona, 's12'));
    b.addEventListener('click', (e) => { e.stopPropagation(); fn(b); });
    bar.appendChild(b);
  }
  function paskAkcjiAI(m){
    const bar = el('div', 'dcz-msg-akcje');
    const mk = (ikona, tytul, fn) => akcjaBtn(bar, ikona, tytul, fn);
    mk('kopiuj', 'Kopiuj całą treść do schowka systemowego',
       (b) => kopiujDoSchowka(m.t).then(ok => migniecie(b, ok ? 'Skopiowano' : 'Nie udało się')));
    mk('powtorz', 'Powtórz — ponów zapytanie i uzyskaj nową odpowiedź',
       () => powtorz(m));
    mk('pinezka', 'Zapisz do schowka (pineski)',
       (b) => { if(schowekDodaj(m.t, 'Harvey')) migniecie(b, 'Przypięto do schowka'); });
    // PRZEKAZANIE MIĘDZY AGENTAMI (15.09.2026): wynik tej odpowiedzi trafia jako
    // polecenie do pola wiadomości, a rozmowa przełącza się na wybranego agenta.
    // Operator widzi i poprawia treść przekazania, zanim ją wyśle.
    if(agenciAnalizy().length){
      mk('model', 'Przekaż wynik tej odpowiedzi innemu agentowi analizy (polecenie do sprawdzenia i wysłania)',
         (b) => przekazAgentowi(m, b));
    }
    // WSZEDZIE: mosty Studio ukryte w dokumencie bez edytora (jak przycisk
    // kompozytora) — sprawdzane przy każdym renderze paska.
    if(typeof window.edytorStudioOdczyt === 'function'){
      mk('pioro', 'Wstaw treść tej odpowiedzi do dokumentu w Danaco Studio (w miejscu kursora)',
         (b) => wstawDoStudio(m, b));
      mk('olowek', 'Zastąp całą treść dokumentu w Danaco Studio tą odpowiedzią',
         (b) => zastapWStudio(m, b));
    }
    mk('koperta', 'Zapisz tę odpowiedź jako szkic w Poczcie Danaco (wysyłka pozostaje decyzją Właściciela)',
       (b) => zapiszSzkicPoczta(m, b));
    mk('kosz', TYTUL_USUN, () => usunWiadomosc(m));
    return bar;
  }
  function przekazAgentowi(m, kotwica){
    otworzMenu(kotwica, (menu) => {
      menu.style.minWidth = '280px';
      menu.appendChild(tytulMenu('model', 'Przekaż wynik agentowi'));
      agenciAnalizy().forEach(([klucz, meta]) => {
        const poz = el('button', 'dcz-menu-poz');
        poz.type = 'button';
        poz.title = meta.misja || '';
        poz.appendChild(el('span', '', klucz + (meta.lac ? ' · ' + meta.lac : '')));
        poz.addEventListener('click', () => {
          zamknijMenu();
          const r = aktywna();
          const od = m.agent || 'Harvey';
          r.agent = klucz;
          zapisz(); odswiezKompozytory();
          const kp = kompozytorWidoczny();
          if(!kp) return;
          const cytat = String(m.t || '').split('\n').map(l => '> ' + l).join('\n');
          kp.ta.value = 'Przekazuję wynik od: ' + od + '. Przejmij go jako ' + klucz
            + ', oceń według swojej metodologii i zaproponuj plan dalszej pracy (poczekaj na moją akceptację).\n\n'
            + cytat;
          autoRosnij(kp.ta, kp.kontener);
          kp.ta.focus();
          migniecie(kotwica, 'Przygotowano przekazanie do ' + klucz);
        });
        menu.appendChild(poz);
      });
    });
  }
  // pasek akcji dymka operatora: Kopiuj + Cofnij wysłanie (warunkowo) + Usuń
  function paskAkcjiOp(m){
    const bar = el('div', 'dcz-msg-akcje');
    akcjaBtn(bar, 'kopiuj', 'Kopiuj całą treść do schowka systemowego',
      (b) => kopiujDoSchowka(m.t).then(ok => migniecie(b, ok ? 'Skopiowano' : 'Nie udało się')));
    // EDYCJA (15.09.2026): treść wiadomości wraca do pola do poprawki i ponownej
    // wysyłki; poprzednia wymiana zostaje w wątku (model pamięta ją w sesji).
    akcjaBtn(bar, 'olowek', 'Edytuj i wyślij ponownie — wstaw treść tej wiadomości do pola wiadomości',
      (b) => {
        const kp = kompozytorWidoczny();
        if(!kp) return;
        kp.ta.value = String(m.t || '');
        autoRosnij(kp.ta, kp.kontener);
        kp.ta.focus();
        migniecie(b, 'Treść w polu wiadomości');
      });
    if(mozliweCofniecie(m))
      akcjaBtn(bar, 'cofnij', 'Cofnij wysłanie — zatrzymaj doręczanie tej '
        + 'wiadomości i przywróć jej treść do pola kompozytora',
        () => cofnijWyslanie(m));
    akcjaBtn(bar, 'kosz', TYTUL_USUN, () => usunWiadomosc(m));
    return bar;
  }
  // minimalny pasek (dymki neutralne / błędy / przypomnienia): samo Usuń
  function paskAkcjiMin(m){
    const bar = el('div', 'dcz-msg-akcje');
    akcjaBtn(bar, 'kosz', TYTUL_USUN, () => usunWiadomosc(m));
    return bar;
  }

  // ── szybka nawigacja wątku: szyna sekcyjna + pastylka „nowa odpowiedź" ──
  //    sekcja = wypowiedź Harveya (dymek .dcz-msg.ai); skok ustawia początek
  //    dymka przy górnej krawędzi widoku (block:'start') + podświetlenie
  const stanyList = new Map();   // lista → { szyna, pill, poz, rozmowa, dlugosc }
  function podswietl(d){
    d.classList.add('dcz-glow');
    setTimeout(() => d.classList.remove('dcz-glow'), 1000);
  }
  function wypowiedziAI(lista){
    return Array.prototype.slice.call(lista.querySelectorAll('.dcz-msg.ai'));
  }
  function pozycjaNaLiscie(lista, d){
    // pozycja dymka w treści listy niezależna od offsetParent (dymki AI
    // siedzą w .dcz-ai-wrap, operatora w .dcz-op-wrap)
    return d.getBoundingClientRect().top
      - lista.getBoundingClientRect().top + lista.scrollTop;
  }
  function idzDoDymka(lista, d){
    d.scrollIntoView({ behavior: 'smooth', block: 'start' });
    podswietl(d);
  }
  function pokazPozycje(lista, i, n){
    // drobna etykieta „3/7" przy szynie po skoku (znika sama)
    const sl = stanyList.get(lista);
    if(!sl || !sl.poz) return;
    sl.poz.textContent = (i + 1) + '/' + n;
    sl.poz.classList.add('widoczna');
    clearTimeout(sl.pozTimer);
    sl.pozTimer = setTimeout(() => sl.poz.classList.remove('widoczna'), 1600);
  }
  function naGore(lista){ lista.scrollTo({ top: 0, behavior: 'smooth' }); }
  function naDol(lista){ lista.scrollTo({ top: lista.scrollHeight, behavior: 'smooth' }); }
  function poprzedniaWypowiedz(lista){
    const ms = wypowiedziAI(lista);
    for(let i = ms.length - 1; i >= 0; i--){
      if(pozycjaNaLiscie(lista, ms[i]) < lista.scrollTop - 6){
        idzDoDymka(lista, ms[i]); pokazPozycje(lista, i, ms.length); return;
      }
    }
    naGore(lista);
  }
  function nastepnaWypowiedz(lista){
    const ms = wypowiedziAI(lista);
    for(let i = 0; i < ms.length; i++){
      if(pozycjaNaLiscie(lista, ms[i]) > lista.scrollTop + 6){
        idzDoDymka(lista, ms[i]); pokazPozycje(lista, i, ms.length); return;
      }
    }
    naDol(lista);
  }
  function przyDole(lista){
    return lista.scrollTop + lista.clientHeight >= lista.scrollHeight - 48;
  }
  function stanListy(lista){
    let sl = stanyList.get(lista);
    if(sl) return sl;
    const szyna = el('div', 'dcz-szyna');
    const wnetrze = el('div', 'dcz-szyna-in');
    [['gora', 'Na górę wątku', naGore],
     ['wstecz', 'Poprzednia wypowiedź Harveya', poprzedniaWypowiedz],
     ['dalej', 'Następna wypowiedź Harveya', nastepnaWypowiedz],
     ['dol', 'Na dół wątku', naDol]].forEach(([n, tt, fn]) => {
      const b = el('button');
      b.type = 'button'; b.title = tt;
      b.appendChild(ik(n, 's12'));
      b.addEventListener('click', () => fn(lista));
      wnetrze.appendChild(b);
    });
    szyna.appendChild(wnetrze);
    const poz = el('span', 'dcz-szyna-poz');   // licznik „3/7" po skoku
    szyna.appendChild(poz);
    const pill = el('button', 'dcz-nowa');
    pill.type = 'button';
    pill.title = 'Nowa odpowiedź poniżej — zjedź na dół';
    pill.appendChild(ik('strzalka_dol', 's12'));
    pill.appendChild(document.createTextNode('nowa odpowiedź'));
    pill.addEventListener('click', () => {
      pill.classList.remove('widoczna');
      naDol(lista);
    });
    lista.addEventListener('scroll', () => {
      if(przyDole(lista)) pill.classList.remove('widoczna');
    });
    sl = { szyna, pill, poz, pozTimer: 0, rozmowa: null, dlugosc: 0 };
    stanyList.set(lista, sl);
    return sl;
  }

  // adnotacja „zapisano do pamięci" + chipy pobrania plików OD modelu —
  // wspólne dla zwykłego dymka odpowiedzi i karty Studio
  // PODGLĄD NA ŻYWO: zdarzenia z GET /api/czat-live/podglad/<id_biegu>.
  // Wyłącznie DOM + textContent (treść od modelu i z narzędzi to dane).
  function nazwaNarzedziaCzytelna(n){
    const m = /^mcp__(.+?)__(.+)$/.exec(String(n || ''));
    return m ? m[2] + ' · ' + m[1] : String(n || '?');
  }
  function panelPodgladu(zdarzenia){
    const pan = el('div', 'dcz-podglad');
    (zdarzenia || []).forEach(z => {
      if(z.t === 'tekst') pan.appendChild(el('div', 'pz-tekst', z.v));
      else if(z.t === 'mysl') pan.appendChild(el('div', 'pz-mysl', 'myśli: ' + z.v));
      else if(z.t === 'narzedzie') pan.appendChild(el('div', 'pz-narz', '⚙ ' + nazwaNarzedziaCzytelna(z.nazwa) + ' ' + (z.we || '')));
      else if(z.t === 'wynik') pan.appendChild(el('div', 'pz-wynik' + (z.blad ? ' blad' : ''), (z.blad ? '↳ błąd: ' : '↳ ') + (z.v || '')));
      else if(z.t === 'start') pan.appendChild(el('div', 'pz-wynik', 'start: ' + (z.model || '') + (z.mcp && z.mcp.length ? ' · ' + z.mcp.join(', ') : '')));
    });
    return pan;
  }
  // PODGLĄD JAK CZAT: cały przebieg trwającej wymiany, rozwinięty i czytelny — tekst Harveya w dymku
  // odpowiedzi (ten sam format co gotowa odpowiedź), myśli, każde narzędzie z parametrami i wynikiem,
  // zdarzenia podagentów wcięte pod wywołaniem agenta, a na końcu tekst pisany właśnie teraz (szkic).
  // Wyłącznie DOM + textContent: treść od modelu i z narzędzi to dane.
  function wpisNarzedzia(z){
    const w = el('div', 'dcz-nz-narz');
    const gl = el('div', 'dcz-nz-narz-gl');
    gl.appendChild(document.createTextNode('⚙ ' + nazwaNarzedziaCzytelna(z.nazwa)));
    w.appendChild(gl);
    if(z.we && z.we !== '{}') w.appendChild(el('div', 'dcz-nz-we', z.we));
    return w;
  }
  function wpisWyniku(z){
    return el('div', 'dcz-nz-wynik' + (z.blad ? ' blad' : ''), (z.blad ? '↳ błąd: ' : '↳ ') + (z.v || '(pusty wynik)'));
  }
  function podgladJakCzat(lista, zdarzenia, b){
    let tekst = [];
    let podagent = null;     // kontener zdarzeń bieżącego podagenta (wcięty)
    const doceluj = (z) => {
      if(z.pod){
        if(!podagent || podagent.dataset.rodzic !== String(z.rodzic || '')){
          podagent = el('div', 'dcz-nz-podagent');
          podagent.dataset.rodzic = String(z.rodzic || '');
          podagent.appendChild(el('div', 'dcz-nz-podagent-et', 'podagent'));
          lista.appendChild(podagent);
        }
        return podagent;
      }
      podagent = null;
      return lista;
    };
    const zrzucTekst = () => {
      const s = tekst.join('\n\n').trim(); tekst = [];
      if(!s) return;
      const d = el('div', 'dcz-msg ai dcz-msg-na-zywo');
      renderujTrescDymka(d, s);
      const wrap = el('div', 'dcz-ai-wrap');
      wrap.appendChild(d);
      lista.appendChild(wrap);
    };
    zdarzenia.forEach(z => {
      if(z.t === 'start') return;
      if(z.t === 'tekst' && !z.pod){ tekst.push(z.v || ''); return; }
      zrzucTekst();
      const cel = doceluj(z);
      if(z.t === 'tekst') cel.appendChild(el('div', 'dcz-nz-tekst', z.v || ''));
      else if(z.t === 'mysl') cel.appendChild(el('div', 'dcz-nz-mysl', z.v || ''));
      else if(z.t === 'narzedzie') cel.appendChild(wpisNarzedzia(z));
      else if(z.t === 'wynik') cel.appendChild(wpisWyniku(z));
    });
    zrzucTekst();
    const szkic = (b && b.szkic) || {};
    if(szkic.mysl) lista.appendChild(el('div', 'dcz-nz-mysl dcz-nz-pisze', szkic.mysl));
    if(szkic.tekst){
      const d = el('div', 'dcz-msg ai dcz-msg-na-zywo dcz-nz-pisze');
      renderujTrescDymka(d, szkic.tekst);
      const wrap = el('div', 'dcz-ai-wrap');
      wrap.appendChild(d);
      lista.appendChild(wrap);
    }
  }
  function dorenderujPrzebieg(lista, m){
    if(m.r === 'op' || !Array.isArray(m.przebieg) || !m.przebieg.length) return;
    const narz = m.przebieg.filter(z => z.t === 'narzedzie').length;
    const det = document.createElement('details');
    det.className = 'dcz-przebieg';
    const sum = document.createElement('summary');
    sum.textContent = 'Przebieg pracy: ' + m.przebieg.length + ' zdarzeń, narzędzia: ' + narz;
    det.appendChild(sum);
    det.appendChild(panelPodgladu(m.przebieg));
    lista.appendChild(det);
  }
  function dorenderujZapisIPliki(lista, m){
    if(m.r === 'op') return;
    if(m.zapis){
      const zp = el('div', 'dcz-zapis');
      zp.appendChild(ik('zapis', 's10'));
      zp.appendChild(document.createTextNode(
        'zapisano do pamięci: ' + m.zapis + ' plik(ów)'));
      lista.appendChild(zp);
    }
    // FAZA B: pliki wygenerowane/zmienione przez model → chipy pobrania
    if(Array.isArray(m.pliki) && m.pliki.length){
      const rz = el('div', 'dcz-chipy-msg ai');
      m.pliki.forEach(p => {
        const nazwa = String(p).split('/').pop() || 'plik';
        const a = document.createElement('a');
        a.className = 'dcz-chip dcz-chip-plik';
        a.href = '/api/czat-live/pobierz?p=' + encodeURIComponent(p);
        a.target = '_blank'; a.rel = 'noopener';
        a.setAttribute('download', nazwa);
        a.title = 'Pobierz / podgląd pliku zapisanego przez model: ' + p;
        a.appendChild(ik('pobierz', 's12'));
        a.appendChild(document.createTextNode(nazwa));
        rz.appendChild(a);
      });
      if(m.pliki.length >= 2){
        // komplet jednym kliknięciem: sekwencyjne kliknięcia programowe
        // istniejących linków pobrania (odstęp, żeby przeglądarka nie
        // blokowała wielu pobrań naraz)
        const wsz = el('button', 'dcz-chip dcz-chip-plik dcz-chip-hurt');
        wsz.type = 'button';
        wsz.title = 'Pobierz wszystkie pliki z tej odpowiedzi ('
          + m.pliki.length + ') — pobrania uruchamiane kolejno';
        wsz.appendChild(ik('pobierz', 's12'));
        wsz.appendChild(document.createTextNode('Pobierz wszystkie'));
        wsz.addEventListener('click', () => {
          Array.prototype.slice.call(rz.querySelectorAll('a.dcz-chip-plik'))
            .forEach((a, i) => setTimeout(() => a.click(), i * 400));
        });
        rz.appendChild(wsz);
      }
      lista.appendChild(rz);
    }
  }

  function renderuj(){
    const r = aktywna();
    const zajety = bieg(r.id).zajety;
    [pLista, qLista].forEach(lista => {
      const sl = stanListy(lista);
      const bylPrzyDole = przyDole(lista);
      const poprzedniTop = lista.scrollTop;
      const taSamaRozmowa = sl.rozmowa === r.id;
      lista.className = 'dcz-lista dcz-f-' + ustawienia.czcionka;
      lista.textContent = '';
      if(!r.watek.length){
        sl.rozmowa = r.id; sl.dlugosc = 0;
        sl.pill.classList.remove('widoczna');
        const p = el('div', 'dcz-puste');
        const b0 = el('b');
        b0.appendChild(document.createTextNode('Danaco '));
        b0.appendChild(el('span', 'lx', 'Harvey'));
        p.appendChild(b0);
        p.appendChild(document.createTextNode(
          'Zadaj pytanie — Harvey zna kontekst otwartej sprawy i może czytać jej akta. ' +
          'Rozmowa jest wspólna dla dymka i belki bocznej.'));
        lista.appendChild(p);
        return;
      }
      lista.appendChild(sl.szyna);
      r.watek.forEach((m, idx) => {
        // MOST: blok [URUCHOM-SILNIK] → karta
        // potwierdzenia, NIE zwykły dymek (jak STUDIO niżej).
        if(m.silnikPropozycja){
          const wrapM = el('div', 'dcz-ai-wrap');
          wrapM.appendChild(kartaSilnikPropozycja(r, m));
          wrapM.appendChild(paskAkcjiMin(m));
          lista.appendChild(wrapM);
          lista.appendChild(meta(m));
          dorenderujZapisIPliki(lista, m);
          return;
        }
        // MOST — blok postępu biegu silnika (strumień SSE na żywo, zwijalny)
        if(m.silnik){
          const wrapMS = el('div', 'dcz-ai-wrap');
          wrapMS.appendChild(kartaSilnikPostep(r, m));
          wrapMS.appendChild(paskAkcjiMin(m));
          lista.appendChild(wrapMS);
          lista.appendChild(meta(m));
          dorenderujZapisIPliki(lista, m);
          return;
        }
        // STUDIO: blok sterujący → karta potwierdzenia,
        // NIE zwykły dymek treści (treść bloku nie renderuje się jako
        // odpowiedź; tekst poza blokami idzie osobnym dymkiem).
        if(m.studio){
          const wrapS = el('div', 'dcz-ai-wrap');
          wrapS.appendChild(kartaStudio(m));
          wrapS.appendChild(paskAkcjiMin(m));
          lista.appendChild(wrapS);
          lista.appendChild(meta(m));
          dorenderujZapisIPliki(lista, m);   // meta wymiany może być na karcie
          return;
        }
        const d = dymek(m);
        // CYTATY: stabilny numer wiadomości w wątku
        d.setAttribute('data-msg-idx', String(idx + 1));
        // N2: pasek akcji na hover — pełny dla odpowiedzi modelu, operatorski
        // (Kopiuj / Cofnij wysłanie / Usuń) dla dymków właściciela, samo Usuń
        // dla stanów neutralnych, błędów i przypomnień.
        const wrap = el('div', m.r === 'op' ? 'dcz-op-wrap' : 'dcz-ai-wrap');
        wrap.appendChild(d);
        if(m.r === 'op') wrap.appendChild(paskAkcjiOp(m));
        else if(!m.neutralny && !m.blad && m.model !== 'przypomnienie')
          wrap.appendChild(paskAkcjiAI(m));
        else wrap.appendChild(paskAkcjiMin(m));
        lista.appendChild(wrap);
        if(Array.isArray(m.zalaczniki) && m.zalaczniki.length){
          const rz = el('div', 'dcz-chipy-msg' + (m.r === 'op' ? '' : ' ai'));
          m.zalaczniki.forEach(nz => {
            const ch = el('span', 'dcz-chip');
            ch.appendChild(ik('spinacz', 's12'));
            ch.appendChild(document.createTextNode(nz));
            rz.appendChild(ch);
          });
          lista.appendChild(rz);
        }
        if(m.r === 'ai' && Array.isArray(m.akcje) && m.akcje.length){
          const rzad = el('div', 'dcz-akcje');
          m.akcje.forEach(a => {
            const b = el('button', '', a.etykieta);
            if(m.akcja_wykonana){
              b.appendChild(document.createTextNode(' '));
              b.appendChild(ik('ptaszek', 's12'));
            }
            b.disabled = !!m.akcja_wykonana;
            b.addEventListener('click', () => wykonajAkcje(a.polecenie, m, b));
            rzad.appendChild(b);
          });
          lista.appendChild(rzad);
        }
        lista.appendChild(meta(m));
        dorenderujPrzebieg(lista, m);
        dorenderujZapisIPliki(lista, m);
      });
      if(zajety){
        // PODGLĄD JAK CZAT: treść pisana przez Harveya w zwykłych dymkach odpowiedzi,
        // kroki pracy (narzędzia, wyniki) zwinięte między nimi; „pisze…” na dole.
        const pz = bieg(r.id).podglad;
        if(Array.isArray(pz) && pz.length) podgladJakCzat(lista, pz, bieg(r.id));
        // N5: „Harvey pisze…" obok animowanych kropek (ikona, nie emoji);
        // przy pauzie „Harvey wstrzymany" i kropki bez animacji
        const wstrzymany = bieg(r.id).wstrzymany;
        const t = el('div', 'dcz-mysli' + (wstrzymany ? ' wstrzymana' : ''));
        t.appendChild(ik('pioro', 's12'));
        const kropki = el('span', 'dcz-kropki');
        kropki.appendChild(el('i')); kropki.appendChild(el('i')); kropki.appendChild(el('i'));
        t.appendChild(kropki);
        const et = el('span', 'dcz-pisze-et');
        et.appendChild(el('span', 'lx', 'Harvey'));
        et.appendChild(document.createTextNode(wstrzymany ? ' wstrzymany' : ' pisze…'));
        t.appendChild(et);
        lista.appendChild(t);
      }
      lista.appendChild(sl.pill);
      const nowaWiadomosc = taSamaRozmowa && r.watek.length > sl.dlugosc;
      const ostatnia = r.watek[r.watek.length - 1];
      sl.rozmowa = r.id; sl.dlugosc = r.watek.length;
      // auto-scroll na dół tylko gdy operator był na dole (albo zmiana
      // rozmowy / własna wiadomość); inaczej pastylka „nowa odpowiedź"
      const autoDol = !taSamaRozmowa || bylPrzyDole
        || (nowaWiadomosc && ostatnia && ostatnia.r === 'op' && !ostatnia.kolejka);
      lista.style.scrollBehavior = 'auto';
      if(autoDol){
        lista.scrollTop = lista.scrollHeight;
        sl.pill.classList.remove('widoczna');
      } else {
        lista.scrollTop = poprzedniTop;
        if(nowaWiadomosc && ostatnia && ostatnia.r !== 'op')
          sl.pill.classList.add('widoczna');
      }
      lista.style.scrollBehavior = '';
      sl.szyna.style.display =
        (lista.scrollHeight > lista.clientHeight * 2) ? '' : 'none';
    });
    odswiezRozmowaPill();
    odswiezModel();
  }

  function odswiezKontekst(){
    const sp = biezacaSprawa();
    if(sp && ustawienia.kontekst){
      const naSprawie = aktywna().sprawa === sp.id;
      sygBadge.textContent = (naSprawie ? '● ' : '') + sp.sygnatura;
      sygBadge.style.display = '';
      sygBadge.title = naSprawie
        ? 'Rozmowa przypisana do tej sprawy — Harvey otrzymuje jej kontekst'
        : 'Harvey otrzymuje kontekst tej sprawy · kliknij, aby przejść do rozmowy przypisanej do tej sprawy';
    } else {
      sygBadge.style.display = 'none';
    }
  }
  setInterval(() => { odswiezKontekst(); odswiezTryby(); }, 1500);

  // ── łączność ──
  let statusSprawdzony = false;
  async function sprawdzStatus(){
    if(statusSprawdzony) return;
    statusSprawdzony = true;
    try {
      const r = await fetch('/api/czat-live/status');
      const j = await r.json();
      const ok = !!(j && j.ok);
      [pDot, qDot, avDot].forEach(d => d.classList.toggle('ok', ok));
      if(!ok) [pDot, qDot].forEach(d => d.classList.add('err'));
      pDot.title = qDot.title = ok
        ? ('Połączono · ' + (j.wersja || '') + (j.konto ? ' · ' + j.konto : ''))
        : ('Brak łączności: ' + (j.blad || ''));
    } catch(_){
      [pDot, qDot].forEach(d => d.classList.add('err'));
      statusSprawdzony = false;
    }
  }

  // ── wysyłka + kolejka + STOP (per rozmowa) ──
  function wyslij(tekst){
    const r = aktywna();
    const b = bieg(r.id);
    const zal = zalacznikiOczekujace.splice(0);
    odswiezChipy();
    let pelny = tekst;
    if(zal.length)
      pelny += '\n\n' + zal.map(z => '[ZAŁĄCZNIK: ' + z.sciezka + ']').join('\n');
    const msg = { r:'op', t: pelny, ts: Date.now() };
    if(zal.length) msg.zalaczniki = zal.map(z => z.nazwa);
    if(b.zajety) msg.kolejka = true;   // doręczenie po zwolnieniu kanału
    r.watek.push(msg);
    zapisz(); renderuj();
    if(!b.zajety) wykonajBieg(r, pelny);
  }

  async function wykonajBieg(r, tekstDoModelu){
    const b = bieg(r.id);
    b.zajety = true;
    b.wstrzymany = false;
    b.id_biegu = (r.id + '-' + Date.now().toString(36) + '-'
      + Math.random().toString(36).slice(2, 8)).replace(/[^A-Za-z0-9_\-.]/g, '');
    odswiezKompozytory(); renderuj();
    // FAZA B: doklej „bieżący widok Hub" do wiadomości wysyłanej do modelu
    // (gdy kontekst włączony) — widoczny dymek pozostaje czysty.
    let wiadDoModelu = tekstDoModelu;
    if(r.agent) wiadDoModelu += blokAgenta(r.agent);
    if(ustawienia.kontekst){
      const wk = widokHubKontekst();
      if(wk) wiadDoModelu += wk;
    }
    // HAK (hub-czat-ustawienia.js): skille aktywowane dla tej rozmowy —
    // jedna linia wskazówki, analogicznie do doklejki kontekstu widoku.
    if(window.__DANACO_CZAT_USTAWIENIA__){
      try {
        const sk = window.__DANACO_CZAT_USTAWIENIA__.aktywneSkille(r.id);
        if(sk && sk.length)
          wiadDoModelu += '\n\n[AKTYWNE SKILLE: ' + sk.join(', ')
            + ' — użyj gdy adekwatne]';
      } catch(_){ window.__danacoUsterka && window.__danacoUsterka(_, 'hub-czat.js:1952'); }
    }
    // STUDIO: nota o kanale zapisu — TYLKO gdy zgoda
    // Operatora włączona I Studio otwarte (model wie, że może pisać).
    if(ustawienia.studio_zapis && studioObecny()){
      let tytulDok = '';
      try {
        const d0 = window.edytorStudioOdczyt();
        if(d0 && d0.ok) tytulDok = (d0.tytul || '').trim();
      } catch(_){ window.__danacoUsterka && window.__danacoUsterka(_, 'hub-czat.js:1961'); }
      wiadDoModelu += '\n\n[KANAŁ STUDIO AKTYWNY: możesz pisać do dokumentu '
        + 'blokami [STUDIO-WSTAW]…[/STUDIO-WSTAW] albo '
        + '[STUDIO-ZASTAP]…[/STUDIO-ZASTAP]; dokument otwarty: '
        + (tytulDok || 'bez tytułu') + ']';
    }
    const cialo = { wiadomosc: wiadDoModelu, sesja: r.sesja, model: r.model,
                    pamiec: trybEfektywny(), id_biegu: b.id_biegu };
    const sp = biezacaSprawa();
    if(sp && ustawienia.kontekst) cialo.sprawa = sp.id;
    // udostępniony katalog: sync Operator→serwer + znacznik w żądaniu
    if(window.DanacoUdostepnienia)
      await window.DanacoUdostepnienia.przedWyslaniem('czat', r.id, cialo);
    let odp;
    biegTrwaZapisz(r.id, b.id_biegu);
    b.podglad = [];
    let podgladOd = 0, podgladAktywny = true;
    const idPodgladu = b.id_biegu;
    const odpytajPodglad = async () => {
      if(!podgladAktywny) return;
      try {
        const rp = await fetch('/api/czat-live/podglad/' + encodeURIComponent(idPodgladu) + '?od=' + podgladOd,
                               { cache: 'no-store' });
        const jp = await rp.json();
        if(podgladAktywny && jp && jp.ok){
          // szkic: tekst i myśl pisane właśnie przez Harveya (rośnie między zdarzeniami)
          const szkic = jp.szkic || {};
          const zmianaSzkicu = (szkic.tekst || '') !== ((b.szkic || {}).tekst || '')
                            || (szkic.mysl || '') !== ((b.szkic || {}).mysl || '');
          b.szkic = szkic;
          const nowe = Array.isArray(jp.zdarzenia) && jp.zdarzenia.length;
          if(nowe){
            b.podglad = b.podglad.concat(jp.zdarzenia).slice(-3000);
            podgladOd = jp.nastepny;
          }
          if((nowe || zmianaSzkicu) && r.id === stan.aktywna_id) renderuj();
        }
      } catch(_){ window.__danacoUsterka && window.__danacoUsterka(_, 'hub-czat.js:podglad'); }
      if(podgladAktywny) setTimeout(odpytajPodglad, 800);
    };
    setTimeout(odpytajPodglad, 700);
    try {
      const ctrl = new AbortController();
      const tm = setTimeout(() => ctrl.abort(), 3660000);
      const rq = await fetch('/api/czat-live', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(cialo),
        signal: ctrl.signal,
      });
      clearTimeout(tm);
      odp = await rq.json();
    } catch(e){
      odp = { ok:false, blad: (e && e.name === 'AbortError')
        ? 'Przekroczono czas oczekiwania na odpowiedź.'
        : 'Błąd połączenia z serwerem Hub.' };
    }
    podgladAktywny = false;
    // Karta zamykana/odświeżana w trakcie: fetch przerwany przez przeglądarkę —
    // wpis zostaje, odbiór po ponownym wczytaniu. Odpowiedź dotarła — kasujemy.
    if(!(odp && odp.blad === 'Błąd połączenia z serwerem Hub.')) biegTrwaUsun(r.id);
    // zapis w historii rozmowy (localStorage) — przycięty, żeby nie puchła
    const przebiegWymiany = (b.podglad || []).slice(-80).map(z => Object.assign({}, z, {
      v: (z.v != null) ? String(z.v).slice(0, 300) : z.v,
      we: (z.we != null) ? String(z.we).slice(0, 200) : z.we }));
    b.podglad = [];
    b.szkic = null;
    b.zajety = false;
    b.id_biegu = null;
    b.wstrzymany = false;
    if(odp && odp.ok){
      if(odp.sesja) r.sesja = odp.sesja;
      const plikiZmienione = Array.isArray(odp.pliki_pamieci_zmienione)
        ? odp.pliki_pamieci_zmienione.slice(0, 12) : [];
      const zapisanych = plikiZmienione.length;
      // meta wymiany (koszt/zapis/pliki) — tylko na PIERWSZYM dymku odpowiedzi
      const metaWymiany = {
        ts: Date.now(), model: odp.model, agent: r.agent || undefined,
        przebieg: przebiegWymiany.length ? przebiegWymiany : undefined,
        koszt: (typeof odp.koszt_usd === 'number') ? odp.koszt_usd : undefined,
        zapis: zapisanych || undefined,
        pliki: zapisanych ? plikiZmienione : undefined,
      };
      // MOST: blok [URUCHOM-SILNIK] — sprawdzany PRZED
      // STUDIO (wyzwalacz sterujący wyższego rzędu); parsujemy WYŁĄCZNIE
      // odpowiedź modelu. Reszta tekstu (bez bloku) idzie dalej do parsera
      // STUDIO — oba wyzwalacze mogą współistnieć w jednej odpowiedzi.
      let wynikM = null;
      try {
        if(window.DanacoMostParser && odp.odpowiedz)
          wynikM = window.DanacoMostParser.parsuj(odp.odpowiedz);
      } catch(_){ wynikM = null; }
      const tekstPoMoscie = (wynikM && wynikM.bloki.length) ? wynikM.tekst : odp.odpowiedz;

      // STUDIO: bloki sterujące [STUDIO-*] — parser czystej
      // funkcji (hub-studio-parser.js); parsujemy WYŁĄCZNIE odpowiedź modelu.
      let wynikP = null;
      try {
        if(window.DanacoStudioParser && tekstPoMoscie)
          wynikP = window.DanacoStudioParser.parsuj(tekstPoMoscie);
      } catch(_){ wynikP = null; }

      let pierwszy = true;
      const nastepnaMeta = () => (pierwszy ? (pierwszy = false, metaWymiany)
        : { ts: Date.now(), model: odp.model });

      // tekst zwykły: po STUDIO (jeśli są bloki), po MOST (jeśli tylko on),
      // albo cała odpowiedź (brak obu wyzwalaczy — zachowanie jak dotąd)
      let tekstDoWyswietlenia;
      if(wynikP && wynikP.bloki.length) tekstDoWyswietlenia = wynikP.tekst;
      else if(wynikM && wynikM.bloki.length) tekstDoWyswietlenia = tekstPoMoscie;
      else tekstDoWyswietlenia = odp.odpowiedz || '(pusta odpowiedź)';
      if(tekstDoWyswietlenia && tekstDoWyswietlenia.trim())
        r.watek.push(Object.assign({ r:'ai', t: tekstDoWyswietlenia }, nastepnaMeta()));

      if(wynikP && wynikP.bloki.length){
        wynikP.bloki.forEach(bl => {
          const mS = Object.assign(
            { r:'ai', t: bl.tresc,
              studio: { rodzaj: bl.rodzaj, id: bl.id || '', tresc: bl.tresc,
                        stan: '', info: '', migawka: '', znakow: 0 } },
            nastepnaMeta());
          wykonajBlokStudio(mS, false);
          r.watek.push(mS);
        });
      }
      if(wynikM && wynikM.bloki.length){
        wynikM.bloki.forEach(bl => {
          const metaBloku = nastepnaMeta();
          if(mostBezPytania(r.id)){
            // AUTO z 1 potwierdzeniem: zgoda już dana wcześniej w tej rozmowie
            uruchomProcedure(r, bl, metaBloku);
          } else {
            r.watek.push(Object.assign(
              { r:'ai', t: bl.uzasadnienie,
                silnikPropozycja: { linia: bl.linia, sprawa: bl.sprawa,
                                     zakres: bl.zakres, uzasadnienie: bl.uzasadnienie,
                                     stan: 'oczekuje', info: '' } },
              metaBloku));
          }
        });
      }
    } else if(odp && odp.przerwano){
      // stan neutralny (decyzja operatora), nie błąd
      r.watek.push({ r:'ai', t: 'Przerwano przez właściciela.',
                     ts: Date.now(), neutralny: true });
    } else {
      r.watek.push({ r:'ai', t: 'Błąd: ' + ((odp && (odp.blad || odp.error || odp.odpowiedz))
                     || 'serwer nie podał przyczyny (sprawdź dziennik [CZAT-BIEG])'),
                     ts: Date.now(), blad: true });
    }
    // SESJE: bieg zakończony w NIEaktywnej rozmowie → plakietka na karcie
    if(r.id !== stan.aktywna_id) nieprzeczytane[r.id] = true;
    zapisz(); renderuj(); odswiezKompozytory();
    powiadom('bieg', r.id);
    // synchronizacja zwrotna udostępnionego katalogu (RW) po odpowiedzi
    if(window.DanacoUdostepnienia)
      window.DanacoUdostepnienia.poOdpowiedzi('czat', r.id);
    dostarczKolejke(r);
    // WSZEDZIE: odłożona synchronizacja stanu z innego okna (po biegu)
    przeladujStanZInnegoOkna();
  }

  // Kolejka: `claude -p` to pojedynczy przebieg, więc wiadomości wysłane
  // w trakcie pracy modelu doręczamy NATYCHMIAST po zwolnieniu kanału,
  // następnym wywołaniem w tej samej sesji (--resume). Kilka wiadomości —
  // połączone w jedną, w kolejności, z oznaczeniem.
  function dostarczKolejke(r){
    const zaleg = r.watek.filter(m => m.r === 'op' && m.kolejka);
    if(!zaleg.length) return;
    zaleg.forEach(m => { delete m.kolejka; });   // meta wraca do zwykłej
    let tekst;
    if(zaleg.length === 1) tekst = zaleg[0].t;
    else tekst = '[KOLEJKA — Właściciel wysłał ' + zaleg.length
      + ' wiadomości w trakcie poprzedniej wymiany; odnieś się do nich w podanej kolejności:]\n\n'
      + zaleg.map((m, i) => '(' + (i + 1) + ') ' + m.t).join('\n\n');
    zapisz(); renderuj();
    wykonajBieg(r, tekst);
  }

  // ── N2: kopiowanie do schowka systemowego (z fallbackiem) ──
  function kopiujDoSchowka(tekst){
    const t = String(tekst == null ? '' : tekst);
    if(navigator.clipboard && navigator.clipboard.writeText){
      return navigator.clipboard.writeText(t).then(() => true, () => _kopiujFallback(t));
    }
    return Promise.resolve(_kopiujFallback(t));
  }
  function _kopiujFallback(t){
    try {
      const ta = document.createElement('textarea');
      ta.value = t; ta.style.position = 'fixed'; ta.style.opacity = '0';
      document.body.appendChild(ta); ta.select();
      const ok = document.execCommand('copy');
      ta.remove(); return ok;
    } catch(_){ return false; }
  }
  function migniecie(przycisk, tekst){
    if(!przycisk) return;
    const stary = przycisk.getAttribute('title') || '';
    przycisk.classList.add('zrobione');
    przycisk.setAttribute('title', tekst || 'Gotowe');
    setTimeout(() => { przycisk.classList.remove('zrobione');
      przycisk.setAttribute('title', stary); }, 1200);
  }

  // ── MOSTY DANACO (Harvey capability): Studio / Poczta / Skaner ──────────
  //    Operacje inicjuje OPERATOR przyciskiem; dane wczytywane są do pola
  //    wiadomości (Operator widzi i akceptuje przed wysyłką). Model nie ma
  //    powłoki ani sieci — to bezpieczny most obsługiwany ręcznie.
  function dopiszDoPola(kp, tekst){
    if(!kp || !kp.ta) return;
    const sep = (kp.ta.value && !/\n$/.test(kp.ta.value)) ? '\n\n' : '';
    kp.ta.value += sep + tekst;
    try { autoRosnij(kp.ta, kp.kontener); } catch(_){ window.__danacoUsterka && window.__danacoUsterka(_, 'hub-czat.js:2136'); }
    kp.ta.focus();
  }
  function studioObecny(){
    try { return !!(window.edytorStudioObecny && window.edytorStudioObecny()); }
    catch(_){ return false; }
  }
  function wczytajZeStudio(kp){
    if(!studioObecny()){
      alert('Danaco Studio nie jest teraz otwarte. Otwórz sekcję „Studio / Edytor pism”, aby wczytać dokument.');
      return;
    }
    let d;
    try { d = window.edytorStudioOdczyt(); } catch(e){ d = { ok:false, blad:String(e) }; }
    if(!d || !d.ok){ alert('Nie udało się odczytać dokumentu Studio: ' + ((d && d.blad) || 'nieznany błąd')); return; }
    const tekst = (d.tekst || '').trim();
    if(!tekst){ alert('Dokument w Studio jest pusty.'); return; }
    const tyt = d.tytul ? (' „' + d.tytul + '”') : '';
    const spr = d.caseId ? (' [sprawa: ' + d.caseId + ']') : '';
    dopiszDoPola(kp, '[DANACO STUDIO — bieżąca treść dokumentu' + tyt + spr + ':]\n' + tekst + '\n[/STUDIO]');
  }
  function wstawDoStudio(m, b){
    if(!studioObecny()){ migniecie(b, 'Otwórz Studio'); alert('Danaco Studio nie jest otwarte — otwórz edytor pism i ustaw kursor w dokumencie.'); return; }
    let r;
    try { r = window.edytorStudioWstaw(m.t || ''); } catch(e){ r = { ok:false, blad:String(e) }; }
    if(r && r.ok) migniecie(b, 'Wstawiono do Studio');
    else alert('Nie udało się wstawić do Studio: ' + ((r && r.blad) || 'nieznany błąd'));
  }
  function zastapWStudio(m, b){
    if(!studioObecny()){ migniecie(b, 'Otwórz Studio'); alert('Danaco Studio nie jest otwarte — otwórz edytor pism.'); return; }
    if(!confirm('Zastąpić CAŁĄ dotychczasową treść dokumentu w Danaco Studio tą odpowiedzią? Operacji nie można cofnąć poza autozapisem edytora.')) return;
    let r;
    try { r = window.edytorStudioZastap(m.t || ''); } catch(e){ r = { ok:false, blad:String(e) }; }
    if(r && r.ok) migniecie(b, 'Zastąpiono w Studio');
    else alert('Nie udało się zastąpić treści Studio: ' + ((r && r.blad) || 'nieznany błąd'));
  }

  // ── STUDIO: wykonanie bloków sterujących z odpowiedzi ───────────────────
  //    Bloki parsuje hub-studio-parser.js WYŁĄCZNIE z odpowiedzi modelu
  //    (wykonajBieg) — nigdy z wiadomości operatora ani przypomnień.
  //    Treść trafia do edytora przez istniejące API tekstowe edytorStudio*
  //    (escape po stronie edytora) — nigdy innerHTML z treści modelu.
  const ETYKIETY_BLOKOW = {
    wstaw:   ['wstawiono w miejscu kursora', 'Wstaw w Studio'],
    zastap:  ['zastąpiono cały dokument',    'Zastąp w Studio'],
    fragment:['podmieniono fragment',        'Podmień fragment w Studio'],
  };
  // stan karty: 'wykonano' | 'cofnieto' | 'reczny' (zgoda OFF / Studio
  // zamknięte / powierzchnia bez edytora) | 'blad' (fragment nie istnieje)
  function wykonajBlokStudio(m, reczne){
    const s = m.studio;
    s.znakow = (s.tresc || '').length;
    if(typeof window.edytorStudioWstaw !== 'function'){
      s.stan = 'reczny';
      s.info = 'Danaco Studio nie jest dostępne w tym oknie — otwórz pismo w oknie Huba.';
      return false;
    }
    if(!reczne && !ustawienia.studio_zapis){
      s.stan = 'reczny'; s.info = '';           // zgoda OFF ⇒ jak dziś: przyciski
      return false;
    }
    if(!studioObecny()){
      s.stan = 'reczny';
      s.info = 'Studio nie jest otwarte — otwórz pismo i użyj przycisku.';
      return false;
    }
    // ODWRACALNOŚĆ: migawka pełnej treści PRZED każdym wykonaniem bloku
    let mg = null;
    try {
      if(window.edytorStudioMigawka) mg = window.edytorStudioMigawka('Harvey: ' + s.rodzaj);
    } catch(_){ mg = null; }
    let w;
    try {
      if(s.rodzaj === 'wstaw') w = window.edytorStudioWstaw(s.tresc);
      else if(s.rodzaj === 'zastap') w = window.edytorStudioZastap(s.tresc);
      else if(s.rodzaj === 'fragment')
        w = (typeof window.edytorStudioZastapFragment === 'function')
          ? window.edytorStudioZastapFragment(s.id, s.tresc)
          : { ok:false, blad:'Ta wersja Studio nie obsługuje fragmentów.' };
      else w = { ok:false, blad:'Nieznany rodzaj bloku: ' + s.rodzaj };
    } catch(e){ w = { ok:false, blad:String(e) }; }
    if(w && w.ok){
      s.stan = 'wykonano';
      s.migawka = (mg && mg.ok) ? mg.id : '';
      s.info = '';
      return true;
    }
    if(w && w.fragment_brak){
      s.stan = 'blad';
      s.info = 'Fragment o id „' + (s.id || '?') + '” nie istnieje w dokumencie.';
      return false;
    }
    s.stan = 'reczny';
    s.info = 'Nie udało się zapisać: ' + ((w && w.blad) || 'nieznany błąd');
    return false;
  }
  function wykonajBlokRecznie(m, b){
    if(!studioObecny()){
      migniecie(b, 'Otwórz Studio');
      alert('Danaco Studio nie jest otwarte — otwórz edytor pism.');
      return;
    }
    if(m.studio.rodzaj === 'zastap'
       && !confirm('Zastąpić CAŁĄ dotychczasową treść dokumentu w Danaco Studio '
         + 'treścią przygotowaną przez Harveya?')) return;
    wykonajBlokStudio(m, true);
    zapisz(); renderuj();
  }
  function cofnijBlokStudio(m){
    const s = m.studio;
    if(!s.migawka) return;
    let w;
    try {
      w = (typeof window.edytorStudioPrzywroc === 'function')
        ? window.edytorStudioPrzywroc(s.migawka)
        : { ok:false, blad:'Ta wersja Studio nie obsługuje migawek.' };
    } catch(e){ w = { ok:false, blad:String(e) }; }
    if(w && w.ok){ s.stan = 'cofnieto'; s.migawka = ''; zapisz(); renderuj(); }
    else alert('Nie udało się cofnąć: ' + ((w && w.blad) || 'nieznany błąd'));
  }
  function kartaStudio(m){
    const s = m.studio;
    const k = el('div', 'dcz-studio-karta' + (s.stan === 'blad' ? ' blad' : ''));
    const [zrobione, recznyPrzycisk] = ETYKIETY_BLOKOW[s.rodzaj] || [s.rodzaj, 'Wykonaj w Studio'];
    const naglowek = el('div', 'naglowek');
    naglowek.appendChild(ik('pioro', 's12'));
    let tytul;
    if(s.stan === 'wykonano')
      tytul = 'Zapisano do Studio (' + zrobione + '), ' + s.znakow + ' znaków';
    else if(s.stan === 'cofnieto')
      tytul = 'Cofnięto zapis do Studio (' + zrobione + ')';
    else if(s.stan === 'blad')
      tytul = 'Nie zapisano do Studio';
    else
      tytul = 'Harvey przygotował treść do Studio (' + s.znakow + ' znaków)';
    naglowek.appendChild(document.createTextNode(tytul));
    k.appendChild(naglowek);
    const skrot = (s.tresc || '').slice(0, 260);
    if(skrot) k.appendChild(el('div', 'podglad', skrot));
    if(s.info) k.appendChild(el('div', 'info', s.info));
    const akcje = el('div', 'akcje');
    if(s.stan === 'wykonano' && s.migawka){
      let migawkaJest = true;
      try {
        if(typeof window.edytorStudioMigawkaJest === 'function')
          migawkaJest = window.edytorStudioMigawkaJest(s.migawka);
      } catch(_){ window.__danacoUsterka && window.__danacoUsterka(_, 'hub-czat.js:2282'); }
      if(migawkaJest){
        const bC = el('button');
        bC.type = 'button';
        bC.title = 'Przywróć treść dokumentu sprzed TEJ operacji (migawka edytora)';
        bC.appendChild(ik('cofnij', 's12'));
        bC.appendChild(document.createTextNode('Cofnij'));
        bC.addEventListener('click', () => cofnijBlokStudio(m));
        akcje.appendChild(bC);
      }
    }
    if(s.stan === 'reczny' && typeof window.edytorStudioWstaw === 'function'){
      const bW = el('button');
      bW.type = 'button';
      bW.title = 'Wykonaj tę operację w Danaco Studio (decyzja Operatora)';
      bW.appendChild(ik(s.rodzaj === 'zastap' ? 'olowek' : 'pioro', 's12'));
      bW.appendChild(document.createTextNode(recznyPrzycisk));
      bW.addEventListener('click', (e) => wykonajBlokRecznie(m, e.currentTarget));
      akcje.appendChild(bW);
    }
    const bK = el('button');
    bK.type = 'button';
    bK.title = 'Kopiuj treść przygotowaną przez Harveya do schowka systemowego';
    bK.appendChild(ik('kopiuj', 's12'));
    bK.appendChild(document.createTextNode('Kopiuj treść'));
    bK.addEventListener('click', (e) => {
      const b = e.currentTarget;
      kopiujDoSchowka(s.tresc).then(ok2 => migniecie(b, ok2 ? 'Skopiowano' : 'Nie udało się'));
    });
    akcje.appendChild(bK);
    if(akcje.childNodes.length) k.appendChild(akcje);
    return k;
  }

  // ── MOST — wyzwalacz [URUCHOM-SILNIK]: karta
  //    potwierdzenia, blok postępu strumieniowany na żywo i wynik ─────────
  //    Wzorzec kart identyczny z STUDIO (kartaStudio powyżej); wykonanie
  //    (POST /api/czat-live/uruchom-silnik + SSE /api/most/strumien) NIGDY
  //    z wiadomości operatora ani przypomnień — wyłącznie z odpowiedzi
  //    modelu (patrz wykonajBieg, parser DanacoMostParser).
  function kartaSilnikPropozycja(r, m){
    const s = m.silnikPropozycja;
    const k = el('div', 'dcz-studio-karta most' + (s.stan === 'blad' ? ' blad' : ''));
    const naglowek = el('div', 'naglowek');
    naglowek.appendChild(ik('blyskawica', 's12'));
    let tytul;
    if(s.stan === 'uruchamianie' || s.stan === 'uruchomiono') tytul = 'Procedura uruchomiona';
    else if(s.stan === 'odrzucono') tytul = 'Nie uruchomiono procedury';
    else tytul = 'Harvey proponuje uruchomić pełną procedurę';
    naglowek.appendChild(document.createTextNode(tytul));
    k.appendChild(naglowek);
    const opis = el('div', 'info');
    formatujDo(opis, 'Zakres: ' + s.zakres);
    k.appendChild(opis);
    if(s.uzasadnienie){
      const uz = el('div', 'info');
      formatujDo(uz, s.uzasadnienie);
      k.appendChild(uz);
    }
    if(s.info) k.appendChild(el('div', 'info', s.info));
    if(s.stan === 'oczekuje'){
      const chkWrap = el('label', 'dcz-most-chk');
      const chk = document.createElement('input');
      chk.type = 'checkbox';
      chk.checked = mostBezPytania(r.id);
      chkWrap.appendChild(chk);
      chkWrap.appendChild(document.createTextNode('już nie pytaj w tej rozmowie'));
      k.appendChild(chkWrap);
      const akcje = el('div', 'akcje');
      const bU = el('button');
      bU.type = 'button';
      bU.appendChild(ik('blyskawica', 's12'));
      bU.appendChild(document.createTextNode('Uruchom procedurę'));
      bU.addEventListener('click', (e) => {
        e.currentTarget.disabled = true;
        potwierdzUruchomSilnika(r, m, chk.checked);
      });
      akcje.appendChild(bU);
      const bN = el('button');
      bN.type = 'button';
      bN.appendChild(ik('zamknij', 's12'));
      bN.appendChild(document.createTextNode('Nie teraz'));
      bN.addEventListener('click', () => { s.stan = 'odrzucono'; zapisz(); renderuj(); });
      akcje.appendChild(bN);
      k.appendChild(akcje);
    } else if(s.stan === 'uruchamianie'){
      k.appendChild(el('div', 'info', 'Wysyłanie zlecenia do silnika…'));
    }
    return k;
  }
  function potwierdzUruchomSilnika(r, m, bezPytania){
    if(bezPytania) ustawMostBezPytania(r.id, true);
    uruchomProcedure(r, m.silnikPropozycja, null, m);
  }
  // AUTO z 1 potwierdzeniem: gdy „już nie pytaj" ustawione
  // dla rozmowy, wykonajBieg woła to wprost, bez karty potwierdzenia.
  async function uruchomProcedure(r, bl, metaObj, propozycjaMsg){
    if(propozycjaMsg){
      propozycjaMsg.silnikPropozycja.stan = 'uruchamianie';
      propozycjaMsg.silnikPropozycja.info = '';
      zapisz(); if(r.id === stan.aktywna_id) renderuj();
    }
    // backend (hub_czat.obsluz_uruchom_silnik) odrzuca pustą tresc (400) —
    // zakres jest zawsze niepusty (parser wymaga go), więc bezpieczny fallback
    const cialo = { id_rozmowy: r.id, linia: bl.linia, sprawa: bl.sprawa,
                     zakres: bl.zakres, tresc: bl.uzasadnienie || bl.zakres };
    if(bl.sprawa === 'biezaca'){
      const sp = biezacaSprawa();
      if(sp){ cialo.case_folder = sp.id; if(sp.sygnatura) cialo.sygnatura = sp.sygnatura; }
    }
    let odp;
    try {
      const rq = await fetch('/api/czat-live/uruchom-silnik', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(cialo)
      });
      odp = await rq.json();
    } catch(e){ odp = { ok:false, blad: 'Błąd połączenia z serwerem Hub.' }; }
    if(!odp || !odp.ok || !odp.job_id){
      const komunikat = 'Nie udało się uruchomić procedury: '
        + ((odp && (odp.blad || odp.error)) || 'nieznany błąd');
      if(propozycjaMsg){
        propozycjaMsg.silnikPropozycja.stan = 'oczekuje';
        propozycjaMsg.silnikPropozycja.info = komunikat;
      } else {
        r.watek.push(Object.assign({ r:'ai', t: komunikat, blad:true },
          metaObj || { ts: Date.now(), model: r.model }));
      }
      zapisz(); if(r.id === stan.aktywna_id) renderuj();
      return;
    }
    if(propozycjaMsg) propozycjaMsg.silnikPropozycja.stan = 'uruchomiono';
    const mS = Object.assign(
      { r:'ai', t: '',
        silnik: { job_id: odp.job_id, offset: 0, trwa: true, laczenie: true,
                  zakonczono: false, blad: '', kroki: [] } },
      metaObj || { ts: Date.now(), model: r.model });
    r.watek.push(mS);
    if(r.id !== stan.aktywna_id) nieprzeczytane[r.id] = true;
    zapisz(); if(r.id === stan.aktywna_id) renderuj();
    powiadom('bieg', r.id);
    otworzStrumienSilnika(r, mS);
  }
  function zamknijStrumienSilnika(jobId){
    const zr = silnikStrumienie[jobId];
    if(zr){ try { zr.close(); } catch(_){ window.__danacoUsterka && window.__danacoUsterka(_, 'hub-czat.js:2427'); } delete silnikStrumienie[jobId]; }
  }
  // scala kolejne zdarzenia tego samego typu (text/myslenie) w jeden akapit —
  // wzorzec eaStrumien (wpisModelu.tekst konkatenowany), zamiast osobnego
  // wiersza na każdy fragment strumienia.
  function _dodajKrokTekst(s, typ, tekst){
    const ost = s.kroki[s.kroki.length - 1];
    if(ost && ost.typ === typ) ost.tekst = (ost.tekst ? ost.tekst + '\n\n' : '') + tekst;
    else s.kroki.push({ typ: typ, tekst: tekst });
  }
  function otworzStrumienSilnika(r, m){
    const s = m.silnik;
    if(!s || !s.job_id || silnikStrumienie[s.job_id]) return;
    let zr;
    try {
      zr = new EventSource('/api/most/strumien/' + encodeURIComponent(s.job_id)
        + '?od=' + (s.offset || 0));
    } catch(e){
      s.laczenie = false; s.trwa = false;
      s.blad = 'Nie udało się otworzyć strumienia.';
      zapisz(); if(r.id === stan.aktywna_id) renderuj();
      return;
    }
    silnikStrumienie[s.job_id] = zr;
    const odswiezJesliWidoczna = () => { zapisz(); if(r.id === stan.aktywna_id) renderuj(); };
    // Połączenie otwarte — pokaż „prowadzi procedurę…" zamiast „Łączenie…".
    // Istotne w trybie bez strumienia (flaga OFF): nie przychodzą wtedy żadne
    // zdarzenia danych aż do „koniec", więc bez tego etykieta tkwiłaby w „Łączenie".
    zr.onopen = () => { if(s.laczenie){ s.laczenie = false; odswiezJesliWidoczna(); } };
    // Linia .jsonl (i więc `data:` SSE, bo serwer_hub
    // przesyła linię 1:1) to KOPERTA {typ, t, dane:{...}} — producent
    // (obserwator_zlecen._dopisz_zdarzenie_strumienia) zapisuje pola
    // zdarzenia pod `dane`, nie na najwyższym poziomie. Wyjątek: zdarzenie
    // `koniec` w ścieżce degradacji (_degraduj_do_wyniku) bywa PŁASKIE — ale
    // koniec i tak nie czyta pól ze strumienia (osobny GET /api/most/wynik).
    const _dane = (e) => {
      const d = safeJson(e.data);
      return (d && typeof d === 'object' && d.dane && typeof d.dane === 'object')
        ? d.dane : (d || {});
    };
    zr.addEventListener('init', (e) => {
      s.offset++; s.laczenie = false;
      const d = _dane(e);
      if(d.model){ m.model = d.model; }
      s.kroki.push({ typ:'init', model: d.model });
      odswiezJesliWidoczna();
    });
    zr.addEventListener('text', (e) => {
      s.offset++; s.laczenie = false;
      const d = _dane(e);
      _dodajKrokTekst(s, 'text', d.tekst || d.tresc || '');
      odswiezJesliWidoczna();
    });
    zr.addEventListener('myslenie', (e) => {
      s.offset++; s.laczenie = false;
      const d = _dane(e);
      _dodajKrokTekst(s, 'myslenie', d.tekst || d.tresc || '');
      odswiezJesliWidoczna();
    });
    zr.addEventListener('narzedzie', (e) => {
      s.offset++; s.laczenie = false;
      const d = _dane(e);
      s.kroki.push({ typ:'narzedzie', nazwa: d.nazwa || d.narzedzie || '?', wynikBlad: null });
      odswiezJesliWidoczna();
    });
    zr.addEventListener('wynik_narzedzia', (e) => {
      s.offset++; s.laczenie = false;
      const d = _dane(e);
      for(let i = s.kroki.length - 1; i >= 0; i--){
        if(s.kroki[i].typ === 'narzedzie' && s.kroki[i].wynikBlad === null){
          s.kroki[i].wynikBlad = !!d.blad; break;
        }
      }
      odswiezJesliWidoczna();
    });
    zr.addEventListener('etap', (e) => {
      s.offset++; s.laczenie = false;
      const d = _dane(e);
      s.kroki.push({ typ:'etap', opis: d.opis || d.etykieta || d.tekst || '' });
      odswiezJesliWidoczna();
    });
    zr.addEventListener('koniec', () => {
      s.offset++; s.laczenie = false; s.trwa = false; s.zakonczono = true;
      zamknijStrumienSilnika(s.job_id);
      odswiezJesliWidoczna();
      pobierzWynikSilnika(r, m);
    });
    zr.onerror = () => {
      if(zr.readyState === 2 && s.trwa){
        zamknijStrumienSilnika(s.job_id);
        s.trwa = false; s.laczenie = false;
        s.blad = 'Strumień zdarzeń przerwany — Harvey może nadal pracować w tle.';
        odswiezJesliWidoczna();
      }
    };
  }
  function wznowStrumienSilnika(r, m){
    m.silnik.blad = ''; m.silnik.trwa = true; m.silnik.laczenie = true;
    zapisz(); renderuj();
    otworzStrumienSilnika(r, m);
  }
  // GET /api/most/wynik/<job_id> po zdarzeniu `koniec` — dymek podsumowania
  // (pole `wynik`, proza) + chipy plików (m.pliki,
  // ten sam mechanizm pobierania co pliki generowane przez zwykłą odpowiedź).
  async function pobierzWynikSilnika(r, m){
    const s = m.silnik;
    let dane = null;
    try {
      const rq = await fetch('/api/most/wynik/' + encodeURIComponent(s.job_id));
      dane = await rq.json();
    } catch(_){ dane = null; }
    const ENUM = ['WYKONANE', 'OCZEKUJE-NA-OPERATORA', 'NIEPOWODZENIE'];
    let tekst, blad = false;
    if(dane && typeof dane.wynik === 'string' && dane.wynik && ENUM.indexOf(dane.wynik) < 0){
      tekst = dane.wynik;   // proza przygotowana przez skill most-hub (zrodlo=czat)
    } else if(dane && dane.wynik === 'OCZEKUJE-NA-OPERATORA'){
      tekst = 'Procedura oczekuje na decyzję Operatora — zobacz okno decyzyjne w tej rozmowie.';
    } else if(dane && dane.wynik === 'NIEPOWODZENIE'){
      tekst = 'Procedura zakończona niepowodzeniem' + (dane.przyczyna ? ': ' + dane.przyczyna : '.');
      blad = true;
    } else if(dane && dane.status === 'BLAD'){
      tekst = 'Błąd procedury' + (dane.przyczyna ? ': ' + dane.przyczyna : '.');
      blad = true;
    } else if(dane){
      tekst = 'Procedura zakończona.';
    } else {
      tekst = 'Nie udało się pobrać wyniku procedury.';
      blad = true;
    }
    const mW = { r:'ai', t: tekst, ts: Date.now(), model: r.model };
    if(blad) mW.blad = true;
    // serwer_hub._most_znormalizuj_pliki zwraca `pliki`
    // jako listę {nazwa, sciezka, url} (nie surowe ścieżki) — wyciągamy
    // sciezka, żeby dopasować do ISTNIEJĄCEGO mechanizmu chipów
    // (dorenderujZapisIPliki buduje /api/czat-live/pobierz?p=<sciezka> sam;
    // string wprost dozwolony też, dla odporności na przyszłe zmiany kształtu).
    if(dane && Array.isArray(dane.pliki) && dane.pliki.length){
      const sciezki = dane.pliki.map(p => {
        if(p && typeof p === 'object') return String(p.sciezka || p.plik || p.path || '');
        return String(p || '');
      }).filter(Boolean);
      if(sciezki.length) mW.pliki = sciezki.slice(0, 12);
    }
    r.watek.push(mW);
    if(r.id !== stan.aktywna_id) nieprzeczytane[r.id] = true;
    zapisz(); if(r.id === stan.aktywna_id) renderuj();
    powiadom('bieg', r.id);
  }
  function kartaSilnikPostep(r, m){
    const s = m.silnik;
    const det = document.createElement('details');
    det.className = 'dcz-studio-karta most silnik' + (s.blad ? ' blad' : '');
    det.open = !s.zakonczono;
    const sum = document.createElement('summary');
    sum.appendChild(ik(s.zakonczono ? 'ptaszek' : 'blyskawica', 's12'));
    let etyk;
    if(s.laczenie) etyk = 'Łączenie z procedurą…';
    else if(s.blad) etyk = 'Strumień przerwany';
    else if(s.zakonczono) etyk = 'Harvey zakończył procedurę';
    else etyk = 'Harvey prowadzi procedurę…';
    sum.appendChild(document.createTextNode(etyk));
    if(!s.zakonczono && !s.blad){
      const kropki = el('span', 'dcz-silnik-kropki');
      kropki.appendChild(el('i')); kropki.appendChild(el('i')); kropki.appendChild(el('i'));
      sum.appendChild(kropki);
    }
    det.appendChild(sum);
    const cialo = el('div', 'dcz-silnik-kroki');
    s.kroki.forEach(krok => cialo.appendChild(wierszKroku(krok)));
    det.appendChild(cialo);
    if(s.blad){
      det.appendChild(el('div', 'info', s.blad));
      const bW = el('button');
      bW.type = 'button';
      bW.appendChild(ik('odswiez', 's12'));
      bW.appendChild(document.createTextNode('Wznów strumień'));
      bW.addEventListener('click', () => wznowStrumienSilnika(r, m));
      det.appendChild(bW);
    }
    return det;
  }
  function wierszKroku(krok){
    if(krok.typ === 'init'){
      return el('div', 'dcz-silnik-krok init', 'Start procedury'
        + (krok.model ? ' — model: ' + etykietaModelu(krok.model) : ''));
    }
    if(krok.typ === 'narzedzie'){
      const w = el('span', 'dcz-chip dcz-chip-narzedzie' + (krok.wynikBlad ? ' blad' : ''));
      w.appendChild(ik('zebatka', 's10'));
      w.appendChild(document.createTextNode('użył: ' + krok.nazwa));
      return w;
    }
    if(krok.typ === 'etap'){
      return el('div', 'dcz-silnik-krok etap', krok.opis || 'etap');
    }
    const w = el('div', 'dcz-silnik-krok' + (krok.typ === 'myslenie' ? ' myslenie' : ''));
    formatujDo(w, krok.tekst || '');
    return w;
  }

  async function wybierzKontoPoczty(){
    const rq = await fetch('/api/poczta/accounts');
    if(!rq.ok) throw new Error('HTTP ' + rq.status);
    const dane = await rq.json();
    const konta = (dane && dane.accounts) || [];
    if(!konta.length) return null;
    if(konta.length === 1) return konta[0];
    const opis = konta.map((k, i) => (i + 1) + '. ' + (k.email || k.id || ('konto ' + (i + 1)))).join('\n');
    const wyb = prompt('Wybierz konto poczty (numer):\n' + opis, '1');
    if(wyb === null) return undefined;
    const idx = parseInt(wyb, 10) - 1;
    return (idx >= 0 && idx < konta.length) ? konta[idx] : konta[0];
  }
  async function wczytajPoczteDoKontekstu(kp, b){
    try {
      const konto = await wybierzKontoPoczty();
      if(konto === undefined) return;
      if(!konto){ alert('Brak skonfigurowanych kont poczty w Danaco.'); return; }
      const acct = encodeURIComponent(konto.id || konto.email || '');
      const rq = await fetch('/api/poczta/messages?acct=' + acct + '&folder=INBOX&limit=15&offset=0');
      if(!rq.ok){ alert('Poczta: HTTP ' + rq.status); return; }
      const dane = await rq.json();
      const msgs = (dane && dane.messages) || [];
      if(!msgs.length){ alert('Skrzynka INBOX jest pusta lub niedostępna.'); return; }
      const linie = msgs.map((mm, i) => {
        const nieprz = (Array.isArray(mm.flags) && mm.flags.indexOf('\\Seen') < 0) ? ' [nieprzeczytana]' : '';
        return (i + 1) + '. ' + (mm.date || '—') + ' | ' + (mm.from || '—') + ' | '
          + (mm.subject || '(bez tematu)') + (mm.has_attachments ? ' [zał.]' : '') + nieprz
          + '  (uid: ' + (mm.uid || '?') + ')';
      });
      const tekst = '[DANACO POCZTA — skrzynka INBOX konta ' + (konto.email || konto.id)
        + ', ostatnie ' + msgs.length + ' z ' + (dane.total != null ? dane.total : msgs.length)
        + ' wiadomości (nagłówki):]\n' + linie.join('\n') + '\n[/POCZTA]';
      dopiszDoPola(kp, tekst);
      migniecie(b, 'Wczytano skrzynkę');
    } catch(e){ alert('Błąd wczytywania poczty: ' + ((e && e.message) || e)); }
  }
  async function zapiszSzkicPoczta(m, b){
    try {
      const konto = await wybierzKontoPoczty();
      if(konto === undefined) return;
      if(!konto){ alert('Brak skonfigurowanych kont poczty w Danaco.'); return; }
      const temat = prompt('Temat szkicu:', 'Szkic Harvey — ' + new Date().toLocaleDateString('pl-PL'));
      if(temat === null) return;
      const odb = prompt('Odbiorca (opcjonalnie, można zostawić puste):', '');
      if(odb === null) return;
      const payload = { acct: konto.id || konto.email, subject: temat || '(bez tematu)',
                        to: odb ? [odb] : [], body_text: m.t || '' };
      const rq = await fetch('/api/poczta/draft', { method:'POST',
        headers:{ 'Content-Type':'application/json' }, body: JSON.stringify(payload) });
      const wynik = await rq.json().catch(() => ({}));
      if(rq.ok && wynik && wynik.ok){ migniecie(b, 'Zapisano szkic (' + (wynik.folder || 'Drafts') + ')'); }
      else alert('Nie udało się zapisać szkicu: ' + ((wynik && wynik.error) || ('HTTP ' + rq.status)));
    } catch(e){ alert('Błąd zapisu szkicu: ' + ((e && e.message) || e)); }
  }
  async function wczytajSkanerDoKontekstu(kp, b){
    try {
      let statusTekst = '';
      try {
        const rc = await fetch('/api/skaner/capabilities');
        if(rc.ok){
          const caps = await rc.json();
          const met = [];
          if(caps.wia_available) met.push('WIA');
          if(caps.escl_available || caps.escl) met.push('eSCL');
          if(caps.sane_available || caps.sane || caps.scanimage) met.push('SANE');
          statusTekst = met.length ? ('dostępne metody skanowania: ' + met.join(', ') + '; ') : '';
        }
      } catch(_){ window.__danacoUsterka && window.__danacoUsterka(_, 'hub-czat.js:2695'); }
      const ru = await fetch('/api/skaner/uploads');
      if(!ru.ok){ alert('Skaner: HTTP ' + ru.status); return; }
      const dane = await ru.json();
      const ups = (dane && dane.uploads) || [];
      const linie = ups.slice(0, 20).map((u, i) => {
        const nazwa = (u.metadane && u.metadane.nazwa_robocza) || u.oryg_nazwa || u.id;
        const ocr = u.ocr_status ? (' [OCR: ' + u.ocr_status + ']') : '';
        const kat = (u.metadane && u.metadane.kategoria) ? (' [' + u.metadane.kategoria + ']') : '';
        return (i + 1) + '. ' + (u.id || '?') + ' — ' + nazwa + ' (' + (u.ext || '') + ', '
          + (u.rozmiar_kb != null ? u.rozmiar_kb + ' kB' : '?') + ')' + kat + ocr;
      });
      const naglowek = '[DANACO SKANER — ' + statusTekst + 'zeskanowanych/wgranych dokumentów: '
        + ups.length + (ups.length > 20 ? ' (pokazano 20)' : '') + ':]';
      const tekst = naglowek + (linie.length ? '\n' + linie.join('\n') : '\n(brak dokumentów)') + '\n[/SKANER]';
      dopiszDoPola(kp, tekst);
      migniecie(b, 'Wczytano skaner');
    } catch(e){ alert('Błąd wczytywania skanera: ' + ((e && e.message) || e)); }
  }

  // ── N2: „Powtórz" — ponów zapytanie, które dało tę odpowiedź (nowa odpowiedź) ──
  function powtorz(m){
    const r = aktywna();
    if(bieg(r.id).zajety) return;
    const idx = r.watek.indexOf(m);
    if(idx < 0) return;
    let prompt = null;
    for(let i = idx - 1; i >= 0; i--){
      if(r.watek[i].r === 'op'){ prompt = r.watek[i].t; break; }
    }
    if(!prompt) return;
    wykonajBieg(r, prompt);   // nowa odpowiedź; pytanie już jest w wątku
  }

  // ── N4: usunięcie wiadomości „w kolejce" przed doręczeniem ──
  function usunZKolejki(m){
    const r = aktywna();
    if(!m || !m.kolejka) return;             // tylko realnie zakolejkowane
    const i = r.watek.indexOf(m);
    if(i < 0) return;
    r.watek.splice(i, 1);
    zapisz(); renderuj();
  }

  // ── kasowanie pojedynczej wiadomości z widoku wątku ──
  //    Usuwa dymek z lokalnego zapisu rozmowy (localStorage) — NIE usuwa
  //    treści z pamięci sesji modelu (sesja CLI --resume zna pełny przebieg).
  function usunWiadomosc(m){
    const r = aktywna();
    const i = r.watek.indexOf(m);
    if(i < 0) return;
    if(!confirm('Usunąć tę wiadomość z widoku wątku?\n\n'
      + 'Usunięcie dotyczy tylko okna rozmowy — treść pozostaje w pamięci '
      + 'sesji modelu (Harvey nadal zna tę wymianę).')) return;
    // MOST: usunięcie karty postępu zamyka też ewentualny otwarty strumień
    if(m.silnik && m.silnik.job_id) zamknijStrumienSilnika(m.silnik.job_id);
    r.watek.splice(i, 1);
    zapisz(); renderuj();
  }

  // ── cofnięcie wysłania (dymek operatora) ──
  //    w kolejce → istniejące usunięcie z kolejki; bieg trwa → STOP biegu
  //    i zdjęcie dymka z wątku; po zakończonym biegu cofnięcie niemożliwe
  //    (paskAkcjiOp nie pokazuje wtedy przycisku). Treść wraca do pola
  //    kompozytora widocznej powierzchni (panel albo pop-out).
  function mozliweCofniecie(m){
    if(m.r !== 'op') return false;
    if(m.kolejka) return true;
    const r = aktywna();
    if(!bieg(r.id).zajety) return false;
    const idx = r.watek.indexOf(m);
    if(idx < 0) return false;
    for(let i = idx + 1; i < r.watek.length; i++)
      if(r.watek[i].r !== 'op') return false;  // jest już odpowiedź — za późno
    return true;
  }
  function kompozytorWidoczny(){
    return kompozytory.filter(kp => kp.kontener.classList.contains('open'))[0]
      || kompozytory[0];
  }
  async function cofnijWyslanie(m){
    const r = aktywna();
    const b = bieg(r.id);
    const tekst = String(m.t || '');
    if(m.kolejka){
      usunZKolejki(m);
    } else if(b.zajety){
      await zatrzymaj();       // dymek „przerwano" dodaje wykonajBieg po powrocie
      const i = r.watek.indexOf(m);
      if(i >= 0){ r.watek.splice(i, 1); zapisz(); renderuj(); }
    } else {
      return;                  // bieg zakończony — nie ma czego cofać
    }
    dopiszDoPola(kompozytorWidoczny(), tekst);
  }

  async function zatrzymaj(){
    const r = aktywna();
    const b = bieg(r.id);
    if(!b.zajety || !b.id_biegu) return;
    try {
      await fetch('/api/czat-live/stop', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id_biegu: b.id_biegu }),
      });
      // dymek „przerwano" dodaje wykonajBieg po powrocie głównego żądania
    } catch(_){ window.__danacoUsterka && window.__danacoUsterka(_, 'hub-czat.js:2802'); }
  }

  // ── WSTRZYMAJ / WZNÓW bieżącego biegu (SIGSTOP/SIGCONT po stronie serwera;
  //    czas pauzy wydłuża skuteczny limit czasu wymiany — patrz hub_czat.py) ──
  async function przelaczPauze(){
    const r = aktywna();
    const b = bieg(r.id);
    if(!b.zajety || !b.id_biegu) return;
    const url = b.wstrzymany ? '/api/czat-live/wznow' : '/api/czat-live/pauza';
    let j;
    try {
      const rq = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id_biegu: b.id_biegu }),
      });
      j = await rq.json();
    } catch(_){ j = null; }
    if(j && j.ok){
      b.wstrzymany = !!j.wstrzymany;
      renderuj(); odswiezKompozytory();
    }
  }

  // ── załączniki (POST /api/czat-live/plik) ──
  async function wgrajPlik(plik){
    const rozsz = (plik.name.split('.').pop() || '').toLowerCase();
    if(ROZSZERZENIA.indexOf(rozsz) < 0){
      alert('Niedozwolony typ pliku. Dozwolone: ' + ROZSZERZENIA.join(', ') + '.');
      return;
    }
    if(plik.size > LIMIT_PLIKU_B){
      alert('Plik przekracza limit 25 MB.');
      return;
    }
    let b64;
    try {
      b64 = await new Promise((res, rej) => {
        const fr = new FileReader();
        fr.onload = () => res(String(fr.result).split(',')[1] || '');
        fr.onerror = () => rej(fr.error);
        fr.readAsDataURL(plik);
      });
    } catch(_){ alert('Nie udało się odczytać pliku.'); return; }
    const cialo = { nazwa: plik.name, content_base64: b64 };
    const sp = biezacaSprawa();
    if(sp && ustawienia.kontekst) cialo.sprawa = sp.id;
    let j;
    try {
      const rq = await fetch('/api/czat-live/plik', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(cialo),
      });
      j = await rq.json();
    } catch(_){ j = null; }
    if(j && j.ok && j.sciezka){
      zalacznikiOczekujace.push({ sciezka: j.sciezka, nazwa: j.nazwa || plik.name });
      odswiezChipy();
    } else {
      alert('Załącznik: ' + ((j && j.blad) || 'błąd przesyłania.'));
    }
  }

  // ── wprowadzanie głosowe (Web Speech API, pl-PL) ──
  //    Ustawienia sekcji „Dyktowanie" (zebatka): auto-interpunkcja, podział na
  //    zdania, filtr wtrąceń, tryb ciągły, podgląd na żywo (interim —
  //    Web Speech API nie ma regulacji tempa; „szybkość" = responsywność
  //    podglądu), auto-wysyłka po zakończeniu.
  let rozpoznawanie = null;      // aktywna instancja
  let dyktowanyKp = null;        // kompozytor docelowy
  let bazaDyktowania = '';
  let finalDyktowania = '';
  /* Obróbka frazy z rozpoznawania mowy wyprowadzona do modułu:
     zrodlo/dyktowanie.js, testy w testy/dyktowanie.test.js. Ustawienia
     wchodzą tam parametrem, więc funkcja jest czysta. */
  const przetworzFraze = (surowa) =>
    (typeof window.__danacoPrzetworzFraze === 'function')
      ? window.__danacoPrzetworzFraze(surowa, ustawienia)
      : String(surowa == null ? '' : surowa).trim();
  function przelaczDyktowanie(kp){
    if(rozpoznawanie){ try { rozpoznawanie.stop(); } catch(_){ window.__danacoUsterka && window.__danacoUsterka(_, 'hub-czat.js:2902'); } return; }
    const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
    if(!SR) return;
    const rec = new SR();
    rec.lang = 'pl-PL';
    rec.interimResults = ustawienia.dyk_podglad;   // podgląd na żywo (responsywność)
    rec.continuous = ustawienia.dyk_ciagly;        // tryb ciągły / pojedyncza fraza
    dyktowanyKp = kp;
    bazaDyktowania = kp.ta.value ? (kp.ta.value.replace(/\s+$/, '') + ' ') : '';
    finalDyktowania = '';
    rec.onresult = (e) => {
      let wtracenie = '';
      for(let i = e.resultIndex; i < e.results.length; i++){
        const t = e.results[i][0].transcript;
        if(e.results[i].isFinal){
          // podział na zdania: każdy finalny wynik jako osobne zdanie;
          // wyłączony = surowa sklejka (bez interpunkcji i wielkich liter)
          const f = przetworzFraze(t);
          if(f) finalDyktowania += (finalDyktowania ? ' ' : '') + f;
        } else wtracenie += t;
      }
      if(dyktowanyKp){
        dyktowanyKp.ta.value = bazaDyktowania + finalDyktowania
          + (wtracenie ? (finalDyktowania ? ' ' : '') + wtracenie : '');
        autoRosnij(dyktowanyKp.ta, dyktowanyKp.kontener);
      }
    };
    rec.onerror = () => { try { rec.stop(); } catch(_){ window.__danacoUsterka && window.__danacoUsterka(_, 'hub-czat.js:2929'); } };
    rec.onend = () => {
      rozpoznawanie = null;
      const kpOstatni = dyktowanyKp;
      if(kpOstatni){
        kpOstatni.btnMowa && kpOstatni.btnMowa.classList.remove('nagrywa');
        kpOstatni.wskaz.classList.remove('nagrywa');
        kpOstatni.wskaz.textContent = '';
        kpOstatni.ta.focus();
      }
      dyktowanyKp = null;
      odswiezKompozytory();
      if(kpOstatni && ustawienia.dyk_autowyslij && finalDyktowania
         && kpOstatni.ta.value.trim()) wyslijZPola(kpOstatni);
    };
    try { rec.start(); } catch(_){ return; }
    rozpoznawanie = rec;
    kp.btnMowa && kp.btnMowa.classList.add('nagrywa');
    kp.wskaz.classList.add('nagrywa');
    kp.wskaz.textContent = '';
    kp.wskaz.appendChild(ik('kropka', 's10'));
    kp.wskaz.appendChild(document.createTextNode(
      'nagrywanie… (kliknij mikrofon, by zakończyć)'));
  }

  // ── skille (GET /api/czat-live/skille) ──
  let skilleCache = null;
  async function pobierzSkille(){
    if(skilleCache) return skilleCache;
    try {
      const r = await fetch('/api/czat-live/skille');
      const j = await r.json();
      if(j && j.ok && Array.isArray(j.skille)){ skilleCache = j.skille; return skilleCache; }
    } catch(_){ window.__danacoUsterka && window.__danacoUsterka(_, 'hub-czat.js:2962'); }
    return null;
  }
  function wstawSkilla(nazwa){
    const kp = pop.classList.contains('open') ? kompozytory[1] : kompozytory[0];
    const przed = kp.ta.value.replace(/\s+$/, '');
    kp.ta.value = (przed ? przed + '\n' : '') + '/' + nazwa + ' ';
    autoRosnij(kp.ta, kp.kontener);
    kp.ta.focus();
    kp.ta.selectionStart = kp.ta.selectionEnd = kp.ta.value.length;
  }
  function menuSkilli(kotwica){
    otworzMenu(kotwica, (m) => {
      m.style.minWidth = '300px';
      m.appendChild(tytulMenu('blyskawica', 'Skille'));
      const szukaj = document.createElement('input');
      szukaj.type = 'text'; szukaj.className = 'dcz-szukaj';
      szukaj.placeholder = 'Szukaj skilla…';
      m.appendChild(szukaj);
      const lista = el('div', 'dcz-skille-lista');
      m.appendChild(lista);
      const nota = el('div', 'dcz-menu-nota',
        'Wybór wstawia do pola wywołanie /nazwa-skilla — dopisz argumenty i wyślij.');
      m.appendChild(nota);
      let wszystkie = [];
      function pokaz(filtr){
        lista.textContent = '';
        const f = (filtr || '').toLowerCase();
        const pasujace = wszystkie.filter(s =>
          !f || s.nazwa.toLowerCase().indexOf(f) >= 0
             || (s.opis || '').toLowerCase().indexOf(f) >= 0);
        if(!pasujace.length){
          lista.appendChild(el('div', 'dcz-menu-nota',
            wszystkie.length ? 'Brak skilli pasujących do wyszukiwania.' : 'Ładowanie…'));
          return;
        }
        pasujace.forEach(s => {
          const b = el('button', 'dcz-skill');
          b.type = 'button';
          const nz = el('span', 'nz', '/' + s.nazwa);
          b.appendChild(nz);
          if(s.zrodlo && s.zrodlo !== 'lokalny') b.appendChild(el('span', 'zr', s.zrodlo));
          if(s.opis) b.appendChild(el('span', 'op', s.opis));
          b.addEventListener('click', () => { wstawSkilla(s.nazwa); zamknijMenu(); });
          lista.appendChild(b);
        });
      }
      pokaz('');
      pobierzSkille().then(sk => {
        if(sk){ wszystkie = sk; pokaz(szukaj.value); }
        else {
          lista.textContent = '';
          lista.appendChild(el('div', 'dcz-menu-nota', 'Nie udało się pobrać listy skilli.'));
        }
      });
      szukaj.addEventListener('input', () => pokaz(szukaj.value));
      setTimeout(() => szukaj.focus(), 50);
    });
  }

  // ── rozmowy (przełącznik, nowa, zmiana nazwy, usunięcie) ──
  function przelaczRozmowe(id){
    if(stan.aktywna_id === id) return;
    stan.aktywna_id = id;
    delete nieprzeczytane[id];   // wejście do rozmowy = odpowiedź przeczytana
    zapisz(); renderuj(); odswiezTryby(); odswiezKompozytory();
    powiadom('aktywna', id);
  }
  function rozmowaSprawy(sp){
    let r = stan.rozmowy.filter(x => x.sprawa === sp.id && x.typ !== 'eadmin')[0];
    if(!r){
      r = czystaRozmowa(('Sprawa ' + (sp.sygnatura || sp.id)).slice(0, 60));
      r.sprawa = sp.id;
      r.pamiec = 'sprawa';
      r.watek.push({ r: 'ai', neutralny: true, nota: true, ts: Date.now(),
        t: 'Rozmowa przypisana do sprawy ' + (sp.sygnatura || sp.id) + '. Harvey dostaje kontekst tej sprawy, '
          + 'a pamięć rozmowy zapisuje się w aktach sprawy (tryb „sprawa”). Możesz wybrać agenta analizy w pasku pola wiadomości.' });
      stan.rozmowy.push(r);
    }
    przelaczRozmowe(r.id);
    otworzPanel();
    return r;
  }
  function nowaRozmowa(){
    const n = czystaRozmowa('Rozmowa ' + (stan.rozmowy.length + 1));
    stan.rozmowy.push(n);
    stan.aktywna_id = n.id;
    zapisz(); renderuj(); odswiezTryby(); odswiezKompozytory();
    powiadom('nowa', n.id);
  }
  // SESJE: rozmowa WSPÓLNA — odgałęzienie z pełną pamięcią źródła. Kopiuje
  // id sesji CLI (--resume), model i tryb pamięci rozmowy źródłowej; wątek
  // startuje pusty (z notą). SEMANTYKA ROZWIDLENIA: pierwsza wymiana biegnie
  // z kontekstem źródła, ale CLI zwróci tej rozmowie WŁASNE id sesji —
  // od tego momentu konteksty źródła i odgałęzienia biegną osobno.
  function nowaRozmowaWspolna(idZrodla){
    const z = stan.rozmowy.filter(x => x.id === idZrodla)[0];
    if(!z){ nowaRozmowa(); return stan.aktywna_id; }
    const n = czystaRozmowa(('Wspólna: ' + z.nazwa).slice(0, 60));
    n.sesja = z.sesja;
    n.model = z.model;
    n.pamiec = z.pamiec;
    n.wspolna_z = z.id;
    n.watek.push({ r: 'ai', neutralny: true, nota: true, ts: Date.now(),
      t: 'Rozmowa wspólna — kontynuuje kontekst sesji «' + z.nazwa + '». '
        + (z.sesja
          ? 'Pierwsza wymiana startuje z pełną pamięcią źródła; wraz z nią '
            + 'CLI nada tej rozmowie własne id sesji (rozwidlenie) i od tego '
            + 'momentu konteksty obu rozmów biegną osobno.'
          : 'Źródło nie ma jeszcze sesji CLI, więc ta rozmowa zaczyna od '
            + 'czystego kontekstu.') });
    stan.rozmowy.push(n);
    stan.aktywna_id = n.id;
    zapisz(); renderuj(); odswiezTryby(); odswiezKompozytory();
    powiadom('wspolna', n.id);
    return n.id;
  }
  function tekstDoSzukania(s){
    return String(s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/ł/g, 'l');
  }
  function menuRozmow(kotwica){
    otworzMenu(kotwica, (m) => {
      m.style.minWidth = '250px';
      m.appendChild(tytulMenu('rozmowy', 'Rozmowy'));
      // WYSZUKIWANIE ROZMÓW (15.09.2026): z synchronizacją urządzeń lista rośnie —
      // filtr po nazwie i treści wątku, bez rozróżniania wielkości liter i polskich znaków.
      const rzedyRozmow = [];
      let szukajRozmow = null;
      if(stan.rozmowy.length > 5){
        szukajRozmow = document.createElement('input');
        szukajRozmow.type = 'search';
        szukajRozmow.className = 'dcz-szukaj';
        szukajRozmow.placeholder = 'Szukaj rozmowy (nazwa lub treść)…';
        szukajRozmow.setAttribute('aria-label', 'Szukaj rozmowy');
        m.appendChild(szukajRozmow);
      }
      stan.rozmowy.forEach(r => {
        const rzad = el('div', 'dcz-rozmowa-rzad');
        const p = el('button', 'dcz-menu-poz');
        p.type = 'button';
        p.appendChild(ikSpan(r.id === stan.aktywna_id ? 'kropka' : 'kolko'));
        const nz = el('span', 'nz', r.nazwa);
        p.appendChild(nz);
        if(r.wspolna_z){
          // SESJE: znaczek odgałęzienia (tooltip z nazwą rozmowy źródłowej)
          const zr = stan.rozmowy.filter(x => x.id === r.wspolna_z)[0];
          const g = ikSpan('galaz');
          g.title = 'Rozmowa wspólna — odgałęzienie z: '
            + (zr ? zr.nazwa : '(rozmowa źródłowa usunięta)');
          p.appendChild(g);
        }
        if(bieg(r.id).zajety) p.appendChild(el('span', 'znk', '…pracuje'));
        if(r.id === stan.aktywna_id) p.classList.add('aktywna');
        p.addEventListener('click', () => { przelaczRozmowe(r.id); zamknijMenu(); });
        rzad.appendChild(p);
        const zn = el('button', 'dcz-rozmowa-nrz');
        zn.appendChild(ik('olowek', 's12'));
        zn.type = 'button'; zn.title = 'Zmień nazwę';
        zn.addEventListener('click', (e) => {
          e.stopPropagation();
          const nowa = prompt('Nazwa rozmowy:', r.nazwa);
          if(nowa && nowa.trim()){
            r.nazwa = nowa.trim().slice(0, 60); zapisz(); renderuj();
            powiadom('rename', r.id);
          }
          zamknijMenu();
        });
        rzad.appendChild(zn);
        const us = el('button', 'dcz-rozmowa-nrz usun');
        us.appendChild(ik('kosz', 's12'));
        us.type = 'button'; us.title = 'Usuń rozmowę';
        us.addEventListener('click', (e) => {
          e.stopPropagation();
          if(!confirm('Usunąć rozmowę „' + r.nazwa + '"? Wątek zostanie skasowany.')) return;
          stan.rozmowy = stan.rozmowy.filter(x => x.id !== r.id);
          delete biegi[r.id];
          delete nieprzeczytane[r.id];
          if(!stan.rozmowy.length) stan.rozmowy.push(czystaRozmowa('Rozmowa 1'));
          if(stan.aktywna_id === r.id) stan.aktywna_id = stan.rozmowy[0].id;
          zapisz(); renderuj(); odswiezTryby(); odswiezKompozytory();
          powiadom('usun', r.id);
          zamknijMenu();
        });
        rzad.appendChild(us);
        m.appendChild(rzad);
        if(szukajRozmow){
          rzedyRozmow.push({ rzad: rzad, tekst: tekstDoSzukania(r.nazwa + ' '
            + r.watek.map(x => (x && typeof x.t === 'string') ? x.t : '').join(' ')) });
        }
      });
      if(szukajRozmow){
        szukajRozmow.addEventListener('input', () => {
          const f = tekstDoSzukania(szukajRozmow.value.trim());
          rzedyRozmow.forEach(o => { o.rzad.style.display = (!f || o.tekst.indexOf(f) >= 0) ? '' : 'none'; });
        });
        setTimeout(() => { try { szukajRozmow.focus(); } catch(_){ /* menu zamknięte */ } }, 0);
      }
      m.appendChild(el('div', 'dcz-menu-sep'));
      const nowy = el('button', 'dcz-menu-poz');
      nowy.type = 'button';
      nowy.appendChild(ikSpan('plus'));
      nowy.appendChild(el('span', '', 'Nowa rozmowa'));
      nowy.addEventListener('click', () => { nowaRozmowa(); zamknijMenu(); });
      m.appendChild(nowy);
      m.appendChild(el('div', 'dcz-menu-nota',
        'Każda rozmowa ma własną sesję CLI, model i tryb pamięci.'));
    });
  }
  pillRozmowa.addEventListener('click', (e) => { e.stopPropagation(); menuRozmow(pillRozmowa); });

  // ── eksport rozmowy do .md (pobranie z przeglądarki) ──
  function eksportujMd(){
    const r = aktywna();
    const linie = ['# Danaco Harvey — rozmowa: ' + r.nazwa, '',
      '_Eksport: ' + new Date().toLocaleString('pl-PL')
      + (r.model ? ' · model: ' + etykietaModelu(r.model) : '')
      + ' · tryb pamięci: ' + r.pamiec + '_', ''];
    r.watek.forEach(m => {
      const kiedy = m.ts ? window.__danacoData.sformatujZCzasem(m.ts) : '';
      const kto = m.r === 'op' ? 'Właściciel'
        : (m.model === 'przypomnienie' ? 'Przypomnienie na żywo'
        : ('Harvey' + (m.model ? ' · ' + m.model : '')));
      linie.push('## ' + kto + (kiedy ? ' — ' + kiedy : ''), '', String(m.t), '');
      if(Array.isArray(m.zalaczniki) && m.zalaczniki.length)
        linie.push('_Załączniki: ' + m.zalaczniki.join(', ') + '_', '');
    });
    const znacznik = new Date().toISOString().slice(0, 16).replace(/[:T]/g, '-');
    const slug = (r.nazwa || 'rozmowa').toLowerCase()
      .replace(/[^a-z0-9ąćęłńóśźż]+/gi, '-').replace(/^-+|-+$/g, '') || 'rozmowa';
    const blob = new Blob([linie.join('\n')], { type: 'text/markdown;charset=utf-8' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = 'danaco-harvey-' + slug + '-' + znacznik + '.md';
    document.body.appendChild(a);
    a.click();
    setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 500);
  }

  // ── N3: Schowek (pineski) — menu z przypiętymi treściami ──
  function menuSchowek(kotwica){
    otworzMenu(kotwica, (m) => {
      m.style.minWidth = '330px';
      m.appendChild(tytulMenu('pinezka', 'Schowek'));
      if(!schowek.length){
        m.appendChild(el('div', 'dcz-menu-nota',
          'Schowek jest pusty. Pod odpowiedzią Harveya kliknij „Zapisz do schowka", '
          + 'aby przypiąć tu jej treść.'));
        return;
      }
      const lista = el('div', 'dcz-schowek-lista');
      m.appendChild(lista);
      schowek.forEach(w => {
        const poz = el('div', 'dcz-pineska');
        const gora = el('div', 'dcz-pineska-gora');
        const kiedy = w.ts ? window.__danacoData.sformatujZCzasem(w.ts, {day:'2-digit', month:'2-digit', hour:'2-digit', minute:'2-digit'}) : '';
        gora.appendChild(el('span', 'zr',
          (w.zrodlo || 'przypięte') + (kiedy ? ' · ' + kiedy : '')));
        const nrz = el('div', 'dcz-pineska-nrz');
        const bk = el('button'); bk.type = 'button';
        bk.title = 'Kopiuj do schowka systemowego';
        bk.appendChild(ik('kopiuj', 's12'));
        bk.addEventListener('click', (e) => { e.stopPropagation();
          kopiujDoSchowka(w.t).then(ok => migniecie(bk, ok ? 'Skopiowano' : 'Błąd')); });
        const bo = el('button', 'usun'); bo.type = 'button';
        bo.title = 'Odepnij ze schowka';
        bo.appendChild(ik('odepnij', 's12'));
        bo.addEventListener('click', (e) => { e.stopPropagation();
          schowekOdepnij(w.id); menuSchowek(kotwica); });
        nrz.appendChild(bk); nrz.appendChild(bo);
        gora.appendChild(nrz);
        poz.appendChild(gora);
        const tresc = el('div', 'dcz-pineska-tresc', w.t);
        tresc.title = 'Kliknij, aby rozwinąć / zwinąć podgląd';
        tresc.addEventListener('click', () => tresc.classList.toggle('rozwin'));
        poz.appendChild(tresc);
        lista.appendChild(poz);
      });
      m.appendChild(el('div', 'dcz-menu-nota',
        'Treści przypięte lokalnie w tej przeglądarce (localStorage).'));
    });
  }
  btnSchowek.addEventListener('click', (e) => { e.stopPropagation(); menuSchowek(btnSchowek); });

  // ── N6: modal Platinum (dialog z wyborem) ──
  function pokazDialog(opcje){
    zamknijMenu();
    const overlay = el('div', 'dcz-modal-overlay');
    const karta = el('div', 'dcz-modal');
    karta.appendChild(el('div', 'dcz-modal-tytul', opcje.tytul || ''));
    if(opcje.tekst) karta.appendChild(el('div', 'dcz-modal-tekst', opcje.tekst));
    const akcje = el('div', 'dcz-modal-akcje');
    function zamknij(){ overlay.remove(); document.removeEventListener('keydown', onKey, true); }
    function onKey(e){ if(e.key === 'Escape'){ e.stopPropagation(); zamknij(); } }
    (opcje.przyciski || []).forEach(p => {
      const b = el('button', 'dcz-modal-btn' + (p.klasa ? ' ' + p.klasa : ''));
      b.type = 'button';
      if(p.ikona) b.appendChild(ik(p.ikona, 's12'));
      b.appendChild(document.createTextNode(p.etykieta));
      b.addEventListener('click', () => { zamknij(); if(p.fn) p.fn(); });
      akcje.appendChild(b);
    });
    karta.appendChild(akcje);
    overlay.appendChild(karta);
    overlay.addEventListener('click', (e) => { if(e.target === overlay) zamknij(); });
    document.addEventListener('keydown', onKey, true);
    document.body.appendChild(overlay);
  }

  // ── N6: zakończenie rozmowy z wyborem (zapisać historię czy usunąć) ──
  function zakonczRozmowe(){
    const r = aktywna();
    function zakoncz(){ r.watek = []; r.sesja = ''; zapisz(); renderuj(); odswiezKompozytory(); }
    pokazDialog({
      tytul: 'Zakończyć rozmowę „' + r.nazwa + '"?',
      tekst: 'Zapisać historię tej rozmowy do pliku, czy usunąć ją bez śladu? '
        + 'W obu przypadkach wątek i sesja CLI zostaną wyczyszczone.',
      przyciski: [
        { etykieta: 'Anuluj', klasa: 'sekundarny' },
        { etykieta: 'Usuń', ikona: 'kosz', klasa: 'usun', fn: zakoncz },
        { etykieta: 'Zapisz historię', ikona: 'pobierz', klasa: 'zapisz', fn: () => {
            if(r.watek.length) eksportujMd();
            zakoncz();
          } },
      ]
    });
  }

  // ── Ustawienia czatu (zebatka) ──
  function pigulki(opcje, aktualna, ustaw){
    const g = el('div', 'dcz-pigulki');
    opcje.forEach(([v, t, ikonaNazwa]) => {
      const b = el('button', 'dcz-pigulka' + (v === aktualna ? ' aktywna' : ''));
      b.type = 'button';
      if(ikonaNazwa){ b.appendChild(ik(ikonaNazwa, 's12')); b.title = t; }
      else b.textContent = t;
      b.addEventListener('click', () => {
        ustaw(v);
        Array.prototype.forEach.call(g.children, x => x.classList.remove('aktywna'));
        b.classList.add('aktywna');
      });
      g.appendChild(b);
    });
    return g;
  }
  function przelacznik(wartosc, ustaw){
    const b = el('button', 'dcz-prz' + (wartosc ? ' wl' : ''));
    b.type = 'button';
    b.addEventListener('click', () => {
      const nowa = !b.classList.contains('wl');
      b.classList.toggle('wl', nowa);
      ustaw(nowa);
    });
    return b;
  }
  function menuUstawien(kotwica){
    otworzMenu(kotwica, (m) => {
      m.style.minWidth = '292px';
      m.appendChild(tytulMenu('zebatka', 'Ustawienia czatu'));

      // HAK (hub-czat-ustawienia.js): pełnoekranowy panel konfiguracji —
      // jedyna ingerencja modułu ustawień w to menu.
      if(window.__DANACO_CZAT_USTAWIENIA__){
        const pelna = el('button', 'dcz-menu-poz');
        pelna.type = 'button';
        pelna.appendChild(ikSpan('zebatka'));
        pelna.appendChild(el('span', '', 'Pełna konfiguracja…'));
        pelna.addEventListener('click', () => {
          zamknijMenu();
          window.__DANACO_CZAT_USTAWIENIA__.otworz();
        });
        m.appendChild(pelna);
        m.appendChild(el('div', 'dcz-menu-sep'));
      }

      m.appendChild(el('div', 'dcz-ust-sekcja', 'Wygląd'));
      let rz = el('div', 'dcz-ust-rzad');
      rz.appendChild(el('span', 'op', 'Rozmiar czcionki wątku'));
      rz.appendChild(pigulki([['S','S'],['M','M'],['L','L']], ustawienia.czcionka,
        v => { ustawienia.czcionka = v; zapiszUstawienia(); renderuj(); }));
      m.appendChild(rz);

      m.appendChild(el('div', 'dcz-ust-sekcja', 'Domyślne dla nowych rozmów'));
      rz = el('div', 'dcz-ust-rzad');
      rz.appendChild(el('span', 'op', 'Model'));
      rz.appendChild(pigulki(MODELE.map(p => [p[0], p[0] ? p[1].split(' ')[0] : 'auto']),
        ustawienia.model_domyslny,
        v => { ustawienia.model_domyslny = v; zapiszUstawienia(); }));
      m.appendChild(rz);
      rz = el('div', 'dcz-ust-rzad');
      rz.appendChild(el('span', 'op', 'Tryb pamięci'));
      rz.appendChild(pigulki(TRYBY_PAMIECI.map(t => [t[0], t[2], t[1]]),
        ustawienia.tryb_domyslny,
        v => { ustawienia.tryb_domyslny = v; zapiszUstawienia(); }));
      m.appendChild(rz);

      m.appendChild(el('div', 'dcz-ust-sekcja', 'Zachowanie'));
      rz = el('div', 'dcz-ust-rzad');
      rz.appendChild(el('span', 'op', 'Kontekst sprawy w wysyłce'));
      rz.appendChild(przelacznik(ustawienia.kontekst,
        v => { ustawienia.kontekst = v; zapiszUstawienia(); odswiezKontekst(); }));
      m.appendChild(rz);
      rz = el('div', 'dcz-ust-rzad');
      rz.appendChild(el('span', 'op', 'Pokazuj koszt wymiany'));
      rz.appendChild(przelacznik(ustawienia.pokaz_koszt,
        v => { ustawienia.pokaz_koszt = v; zapiszUstawienia(); renderuj(); }));
      m.appendChild(rz);
      // STUDIO: zgoda na bezpośredni zapis modelu do Studio
      // (DOMYŚLNIE WYŁĄCZONA; per przeglądarka, nie per rozmowa). Pokazujemy
      // tylko tam, gdzie żyje edytor — jak mosty Studio.
      if(typeof window.edytorStudioOdczyt === 'function'){
        rz = el('div', 'dcz-ust-rzad');
        const etZg = el('span', 'op', 'Pozwól Harveyowi pisać w Studio');
        etZg.title = 'Włączone: bloki [STUDIO-…] z odpowiedzi modelu wykonują się '
          + 'same (wstaw / zastąp / fragment) z migawką do cofnięcia. '
          + 'Wyłączone: karta z przyciskiem ręcznym — jak dotychczas.';
        rz.appendChild(etZg);
        rz.appendChild(przelacznik(ustawienia.studio_zapis,
          v => { ustawienia.studio_zapis = v; zapiszUstawienia(); }));
        m.appendChild(rz);
      }

      m.appendChild(el('div', 'dcz-ust-sekcja', 'Dyktowanie'));
      [
        ['Auto-interpunkcja (kropki, „?", wielka litera)', 'dyk_interpunkcja'],
        ['Podział na zdania (fraza = osobne zdanie)', 'dyk_zdania'],
        ['Pomijanie wtrąceń (lista poniżej)', 'dyk_wtracenia'],
        ['Tryb ciągły (do ręcznego zatrzymania)', 'dyk_ciagly'],
        ['Podgląd na żywo (szybkość: tekst już w trakcie mówienia)', 'dyk_podglad'],
        ['Auto-wysyłka po zakończeniu dyktowania', 'dyk_autowyslij'],
      ].forEach(([et, klucz]) => {
        rz = el('div', 'dcz-ust-rzad');
        rz.appendChild(el('span', 'op', et));
        rz.appendChild(przelacznik(ustawienia[klucz],
          v => { ustawienia[klucz] = v; zapiszUstawienia(); }));
        m.appendChild(rz);
      });
      const taWtracenia = document.createElement('textarea');
      taWtracenia.className = 'dcz-ust-ta';
      taWtracenia.rows = 2;
      taWtracenia.placeholder = 'wtrącenia rozdzielane przecinkami';
      taWtracenia.title = 'Słowa-wypełniacze usuwane z dyktowanego tekstu (rozdzielaj przecinkami)';
      taWtracenia.value = ustawienia.dyk_wtracenia_lista;
      taWtracenia.addEventListener('input', () => {
        ustawienia.dyk_wtracenia_lista = taWtracenia.value; zapiszUstawienia();
      });
      m.appendChild(taWtracenia);
      m.appendChild(el('div', 'dcz-menu-nota',
        'Web Speech API nie pozwala regulować tempa rozpoznawania — „szybkość" '
        + 'dyktowania to responsywność podglądu (wyniki tymczasowe wł/wył). '
        + 'Zmiany działają od następnego uruchomienia mikrofonu.'));

      m.appendChild(el('div', 'dcz-menu-sep'));
      const eks = el('button', 'dcz-menu-poz');
      eks.type = 'button';
      eks.appendChild(ikSpan('pobierz'));
      eks.appendChild(el('span', '', 'Eksportuj rozmowę do pliku .md'));
      eks.addEventListener('click', () => { eksportujMd(); zamknijMenu(); });
      m.appendChild(eks);
      const czysc = el('button', 'dcz-menu-poz');
      czysc.type = 'button';
      czysc.appendChild(ikSpan('odswiez'));
      czysc.appendChild(el('span', '', 'Wyczyść wątek bieżącej rozmowy'));
      czysc.addEventListener('click', () => {
        const r = aktywna();
        if(!confirm('Wyczyścić wątek rozmowy „' + r.nazwa + '"? Sesja CLI i dymki zostaną skasowane.')) return;
        r.watek = []; r.sesja = '';
        zapisz(); renderuj();
        zamknijMenu();
      });
      m.appendChild(czysc);
    });
  }
  btnUstaw.addEventListener('click', (e) => { e.stopPropagation(); menuUstawien(btnUstaw); });

  // ── Funkcje (hamburger) ──
  function menuFunkcji(kotwica){
    otworzMenu(kotwica, (m) => {
      m.appendChild(tytulMenu('menu', 'Funkcje'));
      const poz = [
        ['spinacz', 'Załącz plik', () => { zamknijMenu(); kompozytory[0].k.querySelector('input[type=file]').click(); }],
      ];
      if(WSPARCIE_MOWY)
        poz.push(['mikrofon', 'Wprowadzanie głosowe', () => { zamknijMenu(); przelaczDyktowanie(kompozytory[0]); }]);
      poz.push(['blyskawica', 'Skille…', () => { menuSkilli(kotwica); }]);
      poz.push(['pinezka', 'Schowek (pineski)…', () => { menuSchowek(kotwica); }]);
      poz.push(['rozmowy', 'Rozmowy (sesje)…', () => { menuRozmow(kotwica); }]);
      poz.push(['zakoncz', 'Zakończ rozmowę…', () => { zamknijMenu(); zakonczRozmowe(); }]);
      poz.forEach(([ikonaNazwa, et, fn]) => {
        const b = el('button', 'dcz-menu-poz');
        b.type = 'button';
        b.appendChild(ikSpan(ikonaNazwa));
        b.appendChild(el('span', '', et));
        b.addEventListener('click', (ev) => { ev.stopPropagation(); fn(); });
        m.appendChild(b);
      });
    });
  }
  btnFunkcje.addEventListener('click', (e) => { e.stopPropagation(); menuFunkcji(btnFunkcje); });

  // ── otwieranie / zamykanie ──
  // Element, na który fokus ma wrócić po zamknięciu okna. Bez tego po
  // zamknięciu rozmowy fokus lądował na początku dokumentu.
  let wywolujacy = null;

  function ogniskowalneW(okno){
    return Array.from(okno.querySelectorAll(
      'a[href], button, input, select, textarea, [tabindex]:not([tabindex="-1"])'))
      .filter(el => !el.disabled && el.offsetParent !== null);
  }

  // Pułapka fokusa dla okna modalnego: Tab krąży wewnątrz zamiast wychodzić
  // na treść pod spodem. Zwraca funkcję zdejmującą nasłuch.
  function zalozPulapke(okno){
    function naKlawisz(e){
      if(e.key !== 'Tab') return;
      const lista = ogniskowalneW(okno);
      if(!lista.length) return;
      const pierwszy = lista[0], ostatni = lista[lista.length - 1];
      if(e.shiftKey && document.activeElement === pierwszy){
        e.preventDefault(); ostatni.focus();
      } else if(!e.shiftKey && document.activeElement === ostatni){
        e.preventDefault(); pierwszy.focus();
      }
    }
    okno.addEventListener('keydown', naKlawisz);
    return () => okno.removeEventListener('keydown', naKlawisz);
  }

  let zdejmijPulapkePanelu = null;
  let zdejmijPulapkeDymka = null;

  function otworzPanel(){
    wywolujacy = document.activeElement;
    pop.classList.remove('open');
    btnSzybkie.setAttribute('aria-expanded', 'false');
    panel.classList.add('open');
    avatar.setAttribute('aria-expanded', 'true');
    document.body.classList.add('dcz-belka-otwarta');
    if(GOSC && !zdejmijPulapkePanelu) zdejmijPulapkePanelu = zalozPulapke(panel);
    sprawdzStatus(); odswiezKontekst(); renderuj(); odswiezKompozytory();
    const ta = kompozytory[0].ta; setTimeout(() => ta.focus(), 250);
  }
  function otworzDymek(){
    wywolujacy = document.activeElement;
    panel.classList.remove('open');
    avatar.setAttribute('aria-expanded', 'false');
    document.body.classList.remove('dcz-belka-otwarta');
    pop.classList.add('open');
    btnSzybkie.setAttribute('aria-expanded', 'true');
    if(!zdejmijPulapkeDymka) zdejmijPulapkeDymka = zalozPulapke(pop);
    sprawdzStatus(); odswiezKontekst(); renderuj(); odswiezKompozytory();
    const ta = kompozytory[1].ta; setTimeout(() => ta.focus(), 80);
  }
  function zamknijDymek(){
    pop.classList.remove('open');
    btnSzybkie.setAttribute('aria-expanded', 'false');
    if(zdejmijPulapkeDymka){ zdejmijPulapkeDymka(); zdejmijPulapkeDymka = null; }
    if(wywolujacy && document.contains(wywolujacy)) wywolujacy.focus();
  }
  avatar.addEventListener('click', () => {
    if(panel.classList.contains('open')) zamknijPanel();
    else otworzPanel();
  });
  btnSzybkie.addEventListener('click', () => {
    if(pop.classList.contains('open')) zamknijDymek();
    else otworzDymek();
  });
  btnRozwin.addEventListener('click', otworzPanel);
  btnZamkQ.addEventListener('click', zamknijDymek);
  function zamknijPanel(){
    panel.classList.remove('open');
    avatar.setAttribute('aria-expanded', 'false');
    document.body.classList.remove('dcz-belka-otwarta');
    if(zdejmijPulapkePanelu){ zdejmijPulapkePanelu(); zdejmijPulapkePanelu = null; }
    if(wywolujacy && document.contains(wywolujacy)) wywolujacy.focus();
  }
  btnZamk.addEventListener('click', zamknijPanel);
  if(GOSC){
    // WSZEDZIE — tryb gościnny: dopóki otwarte jest UI czatu, Esc zamyka
    // TYLKO elementy czatu (capture + stopPropagation), żeby nie ruszać
    // modali/popoverów aplikacji-gospodarza (Danaco Pilot, poczta). Gdy nic
    // z czatu nie jest otwarte, zdarzenie biegnie normalną kolejnością.
    document.addEventListener('keydown', (e) => {
      if(e.key !== 'Escape') return;
      // modal czatu (pokazDialog) sam obsługuje Esc własnym capture —
      // zarejestrowanym później, więc przepuszczamy
      if(document.querySelector('.dcz-modal-overlay')) return;
      if(menuOtwarte){
        e.preventDefault(); e.stopPropagation(); zamknijMenu(); return;
      }
      if(pop.classList.contains('open')){
        e.preventDefault(); e.stopPropagation();
        zamknijDymek(); return;
      }
      if(panel.classList.contains('open')){
        e.preventDefault(); e.stopPropagation(); zamknijPanel();
      }
    }, true);
  } else {
    document.addEventListener('keydown', (e) => {
      if(e.key === 'Escape'){
        if(menuOtwarte){ zamknijMenu(); return; }
        if(pop.classList.contains('open')){ zamknijDymek(); return; }
        zamknijPanel();
      }
    });
  }

  // ── PRZYPOMNIENIA NA ŻYWO (zamiast wyskakujących banerów) ──────────────
  // Aplikacja przekazuje dane przypomnienia (window.__danacoCzatPrzypomnienie),
  // model formułuje treść (haiku, tryb incognito — bez zapisu pamięci),
  // a komunikat pojawia się jako dymek asystenta w AKTYWNEJ rozmowie
  // z ewentualnymi przyciskami akcji.
  function _przypMapa(){ try { return JSON.parse(localStorage.getItem(KEY_PRZYP) || '{}'); } catch(_){ return {}; } }

  async function wykonajAkcje(polecenie, m, przycisk){
    if(polecenie === 'emergency'){
      przycisk.disabled = true;
      try {
        const r = await fetch('/api/settings', { method:'POST',
          headers:{'Content-Type':'application/json'},
          body: JSON.stringify({ crs: { tryb_pracy: 'EMERGENCY' } }) });
        if(r.ok){
          const j = await r.json();
          window.__DANACO_SETTINGS = j.settings;
          m.akcja_wykonana = true; zapisz(); renderuj();
          return;
        }
      } catch(_){ window.__danacoUsterka && window.__danacoUsterka(_, 'hub-czat.js:3550'); }
      przycisk.disabled = false;
    }
  }

  // ZLECENIE → ROZMOWA (15.09.2026): przyciski „Zleć analizę”, agentów i presetów
  // nie wysyłają już pracy w tle; przygotowują polecenie w polu wiadomości.
  // Operator czyta, poprawia i sam wysyła — model zaczyna od planu (instrukcja czatu §5).
  window.__danacoCzatPrzygotuj = function(tekst){
    try {
      const spZ = biezacaSprawa();
      if(spZ) rozmowaSprawy(spZ);
      otworzPanel();
      const kp = kompozytory.filter(x => x.kontener === panel)[0] || kompozytorWidoczny();
      if(!kp) return false;
      const obecny = kp.ta.value.trim();
      kp.ta.value = (obecny ? obecny + '\n\n' : '') + String(tekst || '');
      autoRosnij(kp.ta, kp.kontener);
      kp.ta.focus();
      kp.ta.setSelectionRange(kp.ta.value.length, kp.ta.value.length);
      return true;
    } catch(e){ window.__danacoUsterka && window.__danacoUsterka(e, 'hub-czat.js:przygotuj'); return false; }
  };

  window.__danacoCzatPrzypomnienie = async function(dane){
    try {
      dane = dane || {};
      const klucz = String(dane.klucz || JSON.stringify(dane).slice(0, 120));
      const mapa = _przypMapa();
      const teraz = Date.now();
      if(mapa[klucz] && (teraz - mapa[klucz]) < 12 * 3600 * 1000) return;  // bez powtórek < 12 h
      mapa[klucz] = teraz;
      const kl = Object.keys(mapa);
      if(kl.length > 50) kl.sort((a, b) => mapa[a] - mapa[b]).slice(0, kl.length - 50)
        .forEach(k => delete mapa[k]);
      try { localStorage.setItem(KEY_PRZYP, JSON.stringify(mapa)); } catch(_){ window.__danacoUsterka && window.__danacoUsterka(_, 'hub-czat.js:3566'); }

      // Decyzja Operatora 15.09.2026: żaden model nie pracuje bez jego wiedzy —
      // przypomnienie składane z szablonu (dane.awaryjny), bez wywołania modelu.
      let tekst = null;
      if(!tekst) tekst = dane.awaryjny || 'Przypomnienie: sprawdź najbliższe terminy w aplikacji.';

      aktywna().watek.push({ r: 'ai', t: tekst, ts: Date.now(), model: 'przypomnienie',
                             akcje: Array.isArray(dane.akcje) ? dane.akcje : [] });
      zapisz(); renderuj();
      if(!panel.classList.contains('open') && !pop.classList.contains('open')) otworzDymek();
      avatar.classList.add('dcz-puls');
      setTimeout(() => avatar.classList.remove('dcz-puls'), 6000);
    } catch(e){ console.warn('[czat przypomnienie]', e); }
  };

  // POWRÓT PO F5: wymiana trwająca w chwili odświeżenia strony biegnie dalej
  // na serwerze; tu wracamy do jej podglądu i odbieramy odpowiedź z bufora.
  function biegTrwaCzytaj(){
    try { return JSON.parse(localStorage.getItem(KEY_BIEG_TRWA) || '{}') || {}; }
    catch(_){ return {}; }
  }
  function biegTrwaZapisz(idRozmowy, idBiegu){
    try { const m = biegTrwaCzytaj(); m[idRozmowy] = { id_biegu: idBiegu, ts: Date.now() };
          localStorage.setItem(KEY_BIEG_TRWA, JSON.stringify(m)); }
    catch(_){ window.__danacoUsterka && window.__danacoUsterka(_, 'hub-czat.js:biegTrwaZapisz'); }
  }
  function biegTrwaUsun(idRozmowy){
    try { const m = biegTrwaCzytaj(); delete m[idRozmowy];
          localStorage.setItem(KEY_BIEG_TRWA, JSON.stringify(m)); }
    catch(_){ window.__danacoUsterka && window.__danacoUsterka(_, 'hub-czat.js:biegTrwaUsun'); }
  }
  function wznowOdbiorBiegow(){
    const m = biegTrwaCzytaj();
    Object.keys(m).forEach(idRozmowy => {
      const wpis = m[idRozmowy];
      const r = stan.rozmowy.filter(x => x.id === idRozmowy)[0];
      if(!r || !wpis || !wpis.id_biegu || (Date.now() - (wpis.ts || 0)) > 3 * 3600 * 1000){
        biegTrwaUsun(idRozmowy); return;
      }
      const b = bieg(r.id);
      b.zajety = true; b.id_biegu = wpis.id_biegu; b.podglad = [];
      let od = 0;
      const krok = async () => {
        let jp = null;
        try {
          const rp = await fetch('/api/czat-live/podglad/' + encodeURIComponent(wpis.id_biegu) + '?od=' + od,
                                 { cache: 'no-store' });
          jp = await rp.json();
        } catch(_){ jp = null; }
        if(jp && jp.ok && jp.znany === false){
          // serwer nie zna biegu (restart usługi albo bieg dawno zamknięty)
          b.zajety = false; b.id_biegu = null; b.podglad = [];
          biegTrwaUsun(r.id);
          r.watek.push({ r:'ai', t: 'Odpowiedź na wiadomość wysłaną przed odświeżeniem strony nie jest już dostępna (serwer nie zna tej wymiany). Wyślij ją ponownie.', ts: Date.now(), blad: true });
          zapisz(); renderuj(); odswiezKompozytory(); return;
        }
        if(jp && jp.ok){
          b.szkic = jp.szkic || null;
          if(Array.isArray(jp.zdarzenia) && jp.zdarzenia.length){
            b.podglad = b.podglad.concat(jp.zdarzenia).slice(-3000); od = jp.nastepny;
          }
          if(jp.koniec){
            const w = jp.wynik;
            const przebieg = (b.podglad || []).slice(-80).map(z => Object.assign({}, z, {
              v: (z.v != null) ? String(z.v).slice(0, 300) : z.v,
              we: (z.we != null) ? String(z.we).slice(0, 200) : z.we }));
            b.zajety = false; b.id_biegu = null; b.podglad = [];
            biegTrwaUsun(r.id);
            if(w && w.ok){
              if(w.sesja) r.sesja = w.sesja;
              r.watek.push({ r:'ai', t: w.odpowiedz || '', ts: Date.now(), model: w.model,
                             koszt: (typeof w.koszt_usd === 'number') ? w.koszt_usd : undefined,
                             przebieg: przebieg.length ? przebieg : undefined, odebranaPoOdswiezeniu: true });
            } else {
              r.watek.push({ r:'ai', t: 'Błąd: ' + ((w && (w.blad || w.odpowiedz)) || 'wymiana zakończona bez odpowiedzi (np. przerwana)'),
                             ts: Date.now(), blad: true });
            }
            zapisz(); renderuj(); odswiezKompozytory();
            powiadom('bieg', r.id);
            return;
          }
        }
        renderuj(); odswiezKompozytory();
        setTimeout(krok, 1500);
      };
      renderuj(); odswiezKompozytory();
      setTimeout(krok, 300);
    });
  }

  zapisz();               // utrwal ewentualną migrację v1 → v2
  renderuj();
  odswiezKontekst();
  odswiezTryby();
  odswiezKompozytory();
  wznowOdbiorBiegow();

  // MOST: reconnect strumieni silnika po odświeżeniu
  // strony — bieg mógł trwać dalej po stronie obserwatora (proces
  // niezależny od tej karty przeglądarki). Wznawiamy SSE od zapamiętanego
  // offsetu dla KAŻDEJ rozmowy — procedura pracuje w tle niezależnie od
  // tego, która rozmowa jest aktywna (jak biegi czatu/kolejka).
  stan.rozmowy.forEach(rz => {
    rz.watek.forEach(mz => {
      if(mz.silnik && mz.silnik.trwa && mz.silnik.job_id){
        mz.silnik.laczenie = true;
        otworzStrumienSilnika(rz, mz);
      }
    });
  });

  // ── FAZA B: mostek dla konsoli kart (hub-konsola.js) ───────────────────
  // Karty Harveya = izolowane rozmowy (własna sesja CLI, model, tryb pamięci,
  // wątek). Konsola steruje nimi wyłącznie przez ten mostek — bez dostępu do
  // wewnętrznego stanu; zero zmian w mechanizmach czatu.
  window.__DANACO_HARVEY__ = {
    lista(){
      return stan.rozmowy.map(r => ({
        id: r.id, nazwa: r.nazwa, zajety: !!bieg(r.id).zajety,
        wstrzymany: !!bieg(r.id).wstrzymany,
        nowe: !!nieprzeczytane[r.id],          // nieprzeczytana odpowiedź
        wspolna_z: r.wspolna_z || '' }));      // odgałęzienie (id źródła)
    },
    aktywnaId(){ return stan.aktywna_id; },
    przelacz(id){ przelaczRozmowe(id); },
    nowa(){ nowaRozmowa(); return stan.aktywna_id; },
    // SESJE: rozmowa wspólna — odgałęzienie z pełną pamięcią źródła
    // (kopiuje sesję CLI, model, tryb pamięci; rozwidlenie po 1. wymianie)
    nowaWspolna(idZrodla){ return nowaRozmowaWspolna(idZrodla); },
    // SESJE: subskrypcja zmian rozmów — {rodzaj, id};
    // rodzaj ∈ aktywna | nowa | wspolna | rename | usun | bieg
    onZmiana(cb){ if(typeof cb === 'function') sluchaczeZmian.push(cb); },
    rename(id, nazwa){
      const r = stan.rozmowy.filter(x => x.id === id)[0];
      if(r && nazwa && String(nazwa).trim()){
        r.nazwa = String(nazwa).trim().slice(0, 60); zapisz(); renderuj();
        powiadom('rename', id);
      }
    },
    usun(id){
      if(!stan.rozmowy.some(x => x.id === id)) return;
      stan.rozmowy = stan.rozmowy.filter(x => x.id !== id);
      delete biegi[id];
      delete nieprzeczytane[id];
      if(!stan.rozmowy.length) stan.rozmowy.push(czystaRozmowa('Rozmowa 1'));
      if(stan.aktywna_id === id) stan.aktywna_id = stan.rozmowy[0].id;
      zapisz(); renderuj(); odswiezTryby(); odswiezKompozytory();
      powiadom('usun', id);
    },
    liczba(){ return stan.rozmowy.length; },
    otworzPanel(){ otworzPanel(); },
    zamknijPanel(){ zamknijPanel(); },
    panelOtwarty(){ return panel.classList.contains('open'); },
    aktywnaPusta(){ return !aktywna().watek.length; },
    // STUDIO: mostek dla hub-edytor.js.
    // wyslijDoCzatu — istniejąca ścieżka wysyłki (wyslij()): polecenie
    // fragmentu idzie AUTOMATYCZNIE do aktywnej rozmowy; panel otwierany.
    wyslijDoCzatu(tekst){
      const t = String(tekst == null ? '' : tekst).trim();
      if(!t) return;
      if(!panel.classList.contains('open') && !pop.classList.contains('open'))
        otworzPanel();
      wyslij(t);
    },
    // cytatDoPola — cytat ze Studio do POLA wiadomości (bez wysyłki):
    // panel się otwiera, pole dostaje focus, kursor pod cytatem.
    cytatDoPola(naglowek, tekst){
      let kp;
      if(pop.classList.contains('open')) kp = kompozytory[1];
      else {
        if(!panel.classList.contains('open')) otworzPanel();
        kp = kompozytory[0];
      }
      wstawCytatDoPola(kp, zbudujCytat(String(naglowek || '[cytat]'), tekst));
    },
    studioZgoda(){ return !!ustawienia.studio_zapis; },
  };

  // ── WSZEDZIE: spójność wielu okien (Hub + /poczta + /eadmin) ───────────
  // Stan rozmów (danaco_czat_live_v2) jest wspólny dla całego origin.
  // Zdarzenie `storage` przychodzi, gdy INNE okno zapisało stan: jeżeli tu
  // nie trwa żaden bieg — przeładowujemy stan i przerysowujemy (aktywna
  // rozmowa zostaje lokalna, o ile nadal istnieje — okna nie wyrywają sobie
  // nawzajem widoku); jeżeli bieg trwa — scalenie czeka do jego końca
  // (wykonajBieg woła przeladujStanZInnegoOkna po powrocie odpowiedzi).
  // POZOSTAŁE RYZYKO: dwa RÓWNOCZESNE biegi w dwóch oknach — każde okno po
  // swoim biegu wykonuje zapisz() całego stanu, więc ostatni zapis wygrywa
  // (wątek z wcześniejszego okna może zostać nadpisany).
  let syncOczekuje = false;
  function zadenBiegNieTrwa(){
    return !Object.keys(biegi).some(id => biegi[id] && biegi[id].zajety);
  }
  function przeladujStanZInnegoOkna(){
    if(!syncOczekuje || !zadenBiegNieTrwa()) return;
    syncOczekuje = false;
    const lokalnaAktywna = stan.aktywna_id;
    stan = wczytajStan();
    if(stan.rozmowy.some(r => r.id === lokalnaAktywna))
      stan.aktywna_id = lokalnaAktywna;
    renderuj(); odswiezTryby(); odswiezKompozytory();
    powiadom('sync', stan.aktywna_id);   // konsola kart odświeży pasek
  }
  // ── SYNCHRONIZACJA ROZMÓW MIĘDZY URZĄDZENIAMI (15.09.2026) ──
  // Lista rozmów i wątki mają kopię na serwerze Huba (/api/czat-live/rozmowy),
  // więc rozmowa zaczęta na komputerze jest też na telefonie. Scalanie per
  // rozmowa: nowszy znacznik `zm` wygrywa; usunięcie wysyłamy jako nagrobek.
  // Rozmowy z biegiem w toku nie są podmieniane; wybór aktywnej rozmowy
  // zostaje w tym oknie (inne urządzenie go nie przełącza).
  // Zmiany wykrywamy odciskiem treści (bez `zm`), więc nie trzeba znakować
  // każdego miejsca, które modyfikuje stan — wystarcza zapisz().
  const KEY_SYNC = 'danaco_czat_sync_v1';
  const SYNC_ZWLOKA_MS = 2500;
  const SYNC_CO_MS = 60000;
  let syncTimer = 0, syncWToku = false, syncPonownie = false;
  function odciskRozmowy(r){
    const s = JSON.stringify(r, (k, v) => (k === 'zm' ? undefined : v));
    let h = 2166136261;
    for(let i = 0; i < s.length; i++){ h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); }
    return (h >>> 0).toString(36) + ':' + s.length;
  }
  // Pusta rozmowa domyślna („Rozmowa N” bez wątku, sesji, sprawy i agenta) zostaje lokalna —
  // inaczej każde nowe urządzenie dokładałoby wszystkim swoją pustą „Rozmowę 1”.
  function rozmowaPusta(r){
    return !(r.watek && r.watek.length) && !r.sesja && !r.sprawa && !r.agent && !r.wspolna_z
      && /^Rozmowa \d+$/.test(r.nazwa || '');
  }
  function syncStanWczytaj(){
    try {
      const s = JSON.parse(localStorage.getItem(KEY_SYNC) || '{}') || {};
      return { odciski: (s.odciski && typeof s.odciski === 'object') ? s.odciski : {},
               licznik: Number.isFinite(s.licznik) ? s.licznik : 0 };
    } catch(_){ return { odciski: {}, licznik: 0 }; }
  }
  function syncStanZapisz(s){
    try { localStorage.setItem(KEY_SYNC, JSON.stringify(s)); } catch(_){ window.__danacoUsterka && window.__danacoUsterka(_, 'hub-czat.js:sync-stan'); }
  }
  function synchronizujPozniej(){
    clearTimeout(syncTimer);
    syncTimer = setTimeout(synchronizuj, SYNC_ZWLOKA_MS);
  }
  async function synchronizuj(){
    if(syncWToku){ syncPonownie = true; return; }
    syncWToku = true;
    try {
      const s = syncStanWczytaj();
      const teraz = Date.now();
      const obecne = {};
      const zmienione = [];
      stan.rozmowy.forEach(r => {
        if(rozmowaPusta(r) && !s.odciski[r.id]) return;   // nigdy niewysłana pusta — bez synchronizacji
        const o = odciskRozmowy(r);
        obecne[r.id] = true;
        if(s.odciski[r.id] !== o){
          r.zm = Math.max(teraz, (r.zm || 0) + 1);
          zmienione.push(r);
        }
      });
      const usuniete = Object.keys(s.odciski).filter(id => !obecne[id]).map(id => ({ id: id, ts: teraz }));
      if(usuniete.length > 3 && usuniete.length * 2 >= Object.keys(s.odciski).length){
        // Straż: tyle usunięć naraz wygląda na utratę lokalnego stanu, nie na decyzję Operatora —
        // bez kasowania na serwerze; pełne pobranie przywróci rozmowy z serwera.
        usuniete.length = 0;
        s.licznik = 0;
      }
      const rq = await fetch('/api/czat-live/rozmowy', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ od: s.licznik, zmienione: zmienione, usuniete: usuniete })
      });
      if(!rq.ok) return;                      // brak logowania / serwer bez synchronizacji — lokalnie jak dotąd
      const odp = await rq.json();
      if(!odp || !odp.ok) return;
      if((Number(odp.licznik) || 0) < s.licznik){
        // serwer ma starszy stan niż znany temu urządzeniu (np. odtworzony z kopii) — pełna synchronizacja od zera
        syncStanZapisz({ odciski: {}, licznik: 0 });
        syncPonownie = true;
        return;
      }
      if(zmienione.length){
        try { localStorage.setItem(KEY_V2, JSON.stringify(stan)); } catch(_){ /* zm zapisze kolejny zapisz() */ }
      }
      const odebrane = {};
      (odp.rozmowy || []).forEach(r => { if(r && r.id) odebrane[r.id] = true; });
      const zmianaWidoku = scalZSerwera(odp.rozmowy || [], odp.nagrobki || []);
      const noweOdciski = {};
      stan.rozmowy.forEach(r => { if(!(rozmowaPusta(r) && !s.odciski[r.id] && !odebrane[r.id])) noweOdciski[r.id] = odciskRozmowy(r); });
      // rozmowy odrzucone przez serwer (np. za duże) zostają „brudne” i wrócą przy kolejnej próbie
      (odp.bledy || []).forEach(b => {
        const id = String(b).split(':')[0];
        if(noweOdciski[id]) delete noweOdciski[id];
      });
      syncStanZapisz({ odciski: noweOdciski, licznik: Number(odp.licznik) || s.licznik });
      if(zmianaWidoku){
        try { localStorage.setItem(KEY_V2, JSON.stringify(stan)); } catch(_){ window.__danacoUsterka && window.__danacoUsterka(_, 'hub-czat.js:sync-zapis'); }
        if(zadenBiegNieTrwa()){ renderuj(); odswiezTryby(); odswiezKompozytory(); powiadom('sync', stan.aktywna_id); }
        else { syncOczekuje = true; }        // przerysowanie po zakończeniu biegu
      }
    } catch(_){
      /* sieć albo serwer niedostępny — spróbujemy przy kolejnym zapisie lub cyklu */
    } finally {
      syncWToku = false;
      if(syncPonownie){ syncPonownie = false; synchronizujPozniej(); }
    }
  }
  function scalZSerwera(rozmowySerwera, nagrobki){
    let zmiana = false;
    const wgId = {};
    stan.rozmowy.forEach((r, i) => { wgId[r.id] = i; });
    rozmowySerwera.forEach(sr => {
      if(!sr || typeof sr.id !== 'string') return;
      const zm = Number(sr.zm) || 0;
      const i = wgId[sr.id];
      if(i === undefined){
        const nowa = normalizujRozmowe(sr, stan.rozmowy.length);
        nowa.zm = zm;
        stan.rozmowy.push(nowa);
        wgId[nowa.id] = stan.rozmowy.length - 1;
        zmiana = true;
        return;
      }
      const lok = stan.rozmowy[i];
      if(zm <= (lok.zm || 0) || (biegi[lok.id] && biegi[lok.id].zajety)) return;
      const nowa = normalizujRozmowe(sr, i);
      nowa.zm = zm;
      stan.rozmowy[i] = nowa;
      zmiana = true;
    });
    (nagrobki || []).forEach(n => {
      if(!n || typeof n.id !== 'string') return;
      const r = stan.rozmowy.filter(x => x.id === n.id)[0];
      if(!r || (r.zm || 0) > (Number(n.ts) || 0) || (biegi[r.id] && biegi[r.id].zajety)) return;
      stan.rozmowy = stan.rozmowy.filter(x => x.id !== n.id);
      zmiana = true;
    });
    if(zmiana){
      if(!stan.rozmowy.length) stan.rozmowy.push(czystaRozmowa('Rozmowa 1'));
      if(!stan.rozmowy.some(r => r.id === stan.aktywna_id)) stan.aktywna_id = stan.rozmowy[0].id;
    }
    return zmiana;
  }
  setTimeout(synchronizuj, 1500);
  setInterval(() => { if(!document.hidden) synchronizuj(); }, SYNC_CO_MS);
  document.addEventListener('visibilitychange', () => { if(!document.hidden) synchronizujPozniej(); });
  window.addEventListener('storage', (e) => {
    if(e.key !== KEY_V2 || e.newValue === null) return;
    syncOczekuje = true;
    przeladujStanZInnegoOkna();
  });

})();

/* ══════════════════════════════════════════════════════════════════════
   FAZA A — OKNA DECYZYJNE SENIOR PARTNERA (Harvey) w wątku czatu
   ----------------------------------------------------------------------
   Moduł ADDYTYWNY: własny kontener (#dcz-okna-host) doklejany do panelu
   czatu NAD listą wiadomości (przeżywa przerysowania listy — renderuj()
   czyści tylko .dcz-lista). Źródło: GET /api/okna-decyzyjne (rejestr okien
   obserwatora). Odpowiedź Operatora → POST /api/okna-decyzyjne/<id>/odpowiedz
   → obserwator wznawia bieg (--resume) w tej samej sesji. Zero ingerencji
   w mechanizmy czatu (tryby pamięci, kontekst sprawy, przypomnienia,
   kolejka+stop, załączniki, skille, wielorozmowy).
   ══════════════════════════════════════════════════════════════════════ */
(function () {
  'use strict';
  if (typeof window === 'undefined') return;
  if (window.__DANACO_OKNA_DECYZYJNE__) return;
  // WSZEDZIE — guard iframe jak w silniku czatu: rodzic tego samego origin
  // z panelem Harveya obsługuje okna decyzyjne u siebie (bez dublowania
  // hostów i odpytywania /api/okna-decyzyjne z ramki overlay).
  try {
    if (window.parent && window.parent !== window
        && window.parent.__DANACO_CZAT_LIVE__) return;
  } catch (_) { /* cross-origin — okno samodzielne */ }
  window.__DANACO_OKNA_DECYZYJNE__ = true;

  function injectCss() {
    if (document.getElementById('dcz-okna-css')) return;
    const s = document.createElement('style'); s.id = 'dcz-okna-css';
    s.textContent = `
      .dcz-okna-host{display:flex;flex-direction:column;gap:10px;padding:12px 18px 4px}
      .dcz-okna-host:empty{display:none;padding:0}
      .dcz-okno{border:1.5px solid var(--gold-dark,#8A7A58);border-radius:var(--dp-r-karta);
        background:linear-gradient(180deg,rgba(138,122,88,.08),rgba(138,122,88,.02));
        box-shadow:0 1px 6px rgba(138,122,88,.10);padding:12px 14px}
      .dcz-okno-tag{display:flex;align-items:center;gap:7px;font:700 var(--dn-fs-xs)/1 var(--ff,Inter,system-ui);
        letter-spacing:.08em;text-transform:uppercase;color:var(--gold-dark,#8A7A58);margin-bottom:7px}
      .dcz-okno-tag .syg{color:var(--text-2,#555);font-weight:600;letter-spacing:.02em;text-transform:none}
      .dcz-okno-pyt{font:400 var(--dn-fs-base)/1.5 var(--ff,Inter,system-ui);color:var(--text,#222);
        white-space:pre-wrap;margin-bottom:9px}
      .dcz-okno-opcje{display:flex;flex-wrap:wrap;gap:7px;margin-bottom:9px}
      .dcz-okno-opcja{border:1px solid var(--gold-dark,#8A7A58);background:transparent;
        color:var(--gold-dark,#8A7A58);border-radius:var(--dp-r-lg);padding:5px 13px;
        font:600 var(--dn-fs-sm) var(--ff,Inter,system-ui);cursor:pointer}
      .dcz-okno-opcja:hover{background:var(--gold-dark,#8A7A58);color:#fff}
      .dcz-okno-txt{width:100%;box-sizing:border-box;resize:vertical;min-height:44px;
        border:1px solid var(--border,#E5E1D8);border-radius:var(--dp-r-kontrolka);padding:8px 10px;
        font:400 var(--dn-fs-base) var(--ff,Inter,system-ui);color:var(--text,#222);background:var(--bg-1,#fff)}
      .dcz-okno-akcje{display:flex;justify-content:flex-end;margin-top:8px}
      .dcz-okno-wyslij{background:var(--gold-dark,#8A7A58);color:#fff;border:0;border-radius:var(--dp-r-kontrolka);
        padding:7px 16px;font:600 var(--dn-fs-sm) var(--ff,Inter,system-ui);cursor:pointer}
      .dcz-okno-wyslij:disabled{opacity:.5;cursor:default}
      .dcz-okno-status{margin-top:7px;font:500 var(--dn-fs-sm) var(--ff,Inter,system-ui);color:var(--gold-dark,#8A7A58)}
      .dcz-okno-ik{display:inline-flex;align-items:center;vertical-align:-1px;margin-right:3px}
      .dcz-okno-most{color:var(--forest-2,#1A4D2E);font-weight:700}
    `;
    document.head.appendChild(s);
  }

  const API = window.__DANACO_API_BASE__ || '';
  let okna = [];
  let biezaceHostyPusto = true;

  // MOST: okna z id_rozmowy pokazują się TYLKO przy
  // właściwym wątku (aktywna rozmowa == id_rozmowy); okna bez id_rozmowy
  // (istniejące, powiązane ze sprawą, nie z konkretną rozmową czatu)
  // zachowują się jak dotąd — globalnie, w każdej rozmowie. Mostek
  // __DANACO_HARVEY__ jest ustawiany w tym samym pliku, PRZED tym IIFE
  // (kolejność wykonania w skrypcie) — sprawdzenie defensywne na wypadek
  // przyszłych zmian kolejności ładowania.
  function idAktywnejRozmowy() {
    try { return window.__DANACO_HARVEY__ ? window.__DANACO_HARVEY__.aktywnaId() : null; }
    catch (_) { return null; }
  }

  function hostDla(panelSel, listaSel) {
    const panel = document.querySelector(panelSel);
    if (!panel) return null;
    let host = panel.querySelector('.dcz-okna-host');
    if (!host) {
      host = document.createElement('div');
      host.className = 'dcz-okna-host';
      const lista = panel.querySelector(listaSel);
      if (lista && lista.parentNode === panel) panel.insertBefore(host, lista);
      else panel.appendChild(host);
    }
    return host;
  }

  function budujKarte(o) {
    const k = document.createElement('div');
    k.className = 'dcz-okno';
    k.dataset.id = o.id;
    const tag = document.createElement('div');
    tag.className = 'dcz-okno-tag';
    const romb = document.createElement('span');
    romb.className = 'dcz-okno-ik';
    romb.innerHTML = '<svg viewBox="0 0 24 24" width="11" height="11" fill="currentColor" '
      + 'aria-hidden="true"><path d="M12 2l10 10-10 10L2 12z"/></svg>';
    tag.appendChild(romb);
    tag.appendChild(document.createTextNode(' Okno decyzyjne'));
    const syg = document.createElement('span');
    syg.className = 'syg';
    syg.textContent = o.rozmowa || (o.sygnatura ? ('sprawa ' + o.sygnatura) : ('zlecenie ' + o.id));
    tag.appendChild(document.createTextNode(' — '));
    tag.appendChild(syg);
    // MOST: oznaczenie okna powiązanego z konkretną rozmową czatu —
    // czysto wizualne, mechanizm poll/render niezmieniony.
    if (o.id_rozmowy) {
      const most = document.createElement('span');
      most.className = 'dcz-okno-most';
      most.title = 'Okno decyzyjne powiązane z tą rozmową (procedura silnika)';
      most.textContent = ' · most';
      tag.appendChild(most);
    }
    k.appendChild(tag);
    const pyt = document.createElement('div');
    pyt.className = 'dcz-okno-pyt';
    pyt.textContent = o.pytanie || 'Senior Partner oczekuje decyzji Właściciela.';
    k.appendChild(pyt);

    const status = document.createElement('div');
    status.className = 'dcz-okno-status';
    const txt = document.createElement('textarea');
    txt.className = 'dcz-okno-txt';
    txt.placeholder = 'Twoja decyzja albo jej uzasadnienie…';

    function wyslij(decyzja, przyciski) {
      decyzja = (decyzja || '').trim();
      if (!decyzja) { txt.focus(); return; }
      (przyciski || []).forEach(b => b.disabled = true);
      status.textContent = 'Przekazuję decyzję Harveyowi…';
      fetch(API + '/api/okna-decyzyjne/' + encodeURIComponent(o.id) + '/odpowiedz', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ decyzja: decyzja })
      }).then(r => r.json().catch(() => ({}))).then(j => {
        if (j && j.ok) {
          status.textContent = '';
          const ptak = document.createElement('span');
          ptak.className = 'dcz-okno-ik';
          ptak.innerHTML = '<svg viewBox="0 0 24 24" width="12" height="12" fill="none" '
            + 'stroke="currentColor" stroke-width="2.2" stroke-linecap="round" '
            + 'stroke-linejoin="round" aria-hidden="true"><polyline points="20 6 9 17 4 12"/></svg>';
          status.appendChild(ptak);
          status.appendChild(document.createTextNode(
            ' Decyzja przyjęta — Senior Partner wznawia postępowanie (sesja ciągła).'));
          setTimeout(odswiez, 1400);
        } else {
          status.textContent = 'Nie udało się przekazać decyzji: ' + ((j && (j.error || j.blad)) || 'błąd');
          (przyciski || []).forEach(b => b.disabled = false);
        }
      }).catch(() => {
        status.textContent = 'Błąd połączenia z serwerem Hub.';
        (przyciski || []).forEach(b => b.disabled = false);
      });
    }

    if (Array.isArray(o.opcje) && o.opcje.length) {
      const wr = document.createElement('div');
      wr.className = 'dcz-okno-opcje';
      const wszystkie = [];
      o.opcje.forEach(op => {
        const b = document.createElement('button');
        b.type = 'button'; b.className = 'dcz-okno-opcja'; b.textContent = op;
        b.addEventListener('click', () => wyslij(op, wszystkie));
        wr.appendChild(b); wszystkie.push(b);
      });
      k.appendChild(wr);
    }
    k.appendChild(txt);
    const akcje = document.createElement('div');
    akcje.className = 'dcz-okno-akcje';
    const wys = document.createElement('button');
    wys.type = 'button'; wys.className = 'dcz-okno-wyslij';
    wys.textContent = 'Odpowiedz i wznów';
    wys.addEventListener('click', () => wyslij(txt.value, [wys]));
    akcje.appendChild(wys);
    k.appendChild(akcje);
    k.appendChild(status);
    return k;
  }

  function rysuj() {
    injectCss();
    // MOST: okno z id_rozmowy widoczne TYLKO gdy ta rozmowa jest
    // aktywna; bez id_rozmowy — globalne, jak dotychczas (filtr, nie
    // przebudowa: `okna` (dane z poll) i mechanizm renderu bez zmian).
    const aktId = idAktywnejRozmowy();
    const widoczne = okna.filter(o => !o.id_rozmowy || o.id_rozmowy === aktId);
    [['#dcz-panel', '.dcz-lista'], ['#dcz-pop', '.dcz-lista']].forEach(([ps, ls]) => {
      const host = hostDla(ps, ls);
      if (!host) return;
      host.textContent = '';
      widoczne.forEach(o => host.appendChild(budujKarte(o)));
    });
    // Puls awatara, gdy pojawi się nowe okno (delikatna sygnalizacja).
    const av = document.getElementById('dcz-avatar');
    if (av) av.classList.toggle('dcz-okno-pulse', widoczne.length > 0);
  }

  async function odswiez() {
    try {
      const r = await fetch(API + '/api/okna-decyzyjne', { cache: 'no-store' });
      if (!r.ok) return;
      const j = await r.json();
      okna = (j && Array.isArray(j.okna)) ? j.okna : [];
    } catch (_) { return; }
    rysuj();
  }

  // Skok z pulpitu: otwórz belkę czatu i podświetl okno decyzyjne sprawy.
  window.__danacoOtworzOknaDecyzyjne = function (id) {
    const av = document.getElementById('dcz-avatar');
    const panel = document.getElementById('dcz-panel');
    if (av && panel && !panel.classList.contains('open')) av.click();
    odswiez().then(() => {
      if (!id) return;
      const k = document.querySelector('.dcz-okno[data-id="' + (window.CSS && CSS.escape ? CSS.escape(id) : id) + '"]');
      if (k) { k.scrollIntoView({ behavior: 'smooth', block: 'center' });
        k.style.transition = 'box-shadow .3s'; k.style.boxShadow = '0 0 0 3px rgba(138,122,88,.5)';
        setTimeout(() => { k.style.boxShadow = ''; }, 1400); }
    });
  };

  function boot() {
    odswiez();
    setInterval(odswiez, 6000);
    document.addEventListener('visibilitychange', () => { if (!document.hidden) odswiez(); });
    // MOST: przełączenie rozmowy zmienia, które okna są widoczne —
    // przerysuj natychmiast (bez czekania na kolejny poll co 6 s); dane
    // `okna` już są, tylko filtr się zmienia, więc rysuj(), nie odswiez().
    if (window.__DANACO_HARVEY__ && typeof window.__DANACO_HARVEY__.onZmiana === 'function')
      window.__DANACO_HARVEY__.onZmiana(() => rysuj());
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else setTimeout(boot, 400);
})();
