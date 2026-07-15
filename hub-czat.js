/* ═════════════════════════════════════════════════════════════
   DANACO HUB — Danaco Harvey · czat na żywo (N9) · v2.1 „Platinum Premium"
   ─────────────────────────────────────────────────────────────
   • Belka boczna z PRAWEJ (#dcz-panel, flex-dziecko .app — pulpit
     się zwęża), dymek szybkiego pytania (#dcz-pop), awatar (#dcz-fab).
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
     (Web Speech API, pl-PL), ustawienia czatu (⚙: czcionka, model
     i tryb domyślny, kontekst sprawy, koszt wymiany, eksport .md),
     menu funkcji (☰), przełącznik rozmów w nagłówku.
   • Zachowane z v1: tryby pamięci 🕶/⏳/📁/🌐 (pole `pamiec`,
     twarde egzekwowanie po stronie backendu), kontekst sprawy
     (pole `sprawa` + blok kontekstu), przypomnienia na żywo
     (window.__danacoCzatPrzypomnienie + akcje 'emergency' + puls
     awatara), adnotacja „zapisano do pamięci", formatter **…**,
     wspólny wątek dymka i belki (zawsze AKTYWNA rozmowa).
   • Backend: hub_czat.py przez trasy _ROUTES_NOWE serwer_hub.py.
   Estetyka: tokeny Platinum Premium (--card, --gold, --forest…).
   ═════════════════════════════════════════════════════════════ */
(function(){
  'use strict';
  if(window.__DANACO_CZAT_LIVE__) return;
  window.__DANACO_CZAT_LIVE__ = true;

  const KEY_V1 = 'danaco_czat_live_v1';
  const KEY_V2 = 'danaco_czat_live_v2';
  const KEY_UST = 'danaco_czat_ustawienia_v1';
  const KEY_PRZYP = 'danaco_czat_przypomnienia_v1';
  const LIMIT_WATKU = 400;              // maks. dymków w localStorage / rozmowę
  const LIMIT_PLIKU_B = 25 * 1024 * 1024;
  const ROZSZERZENIA = ['pdf','docx','txt','md','png','jpg','jpeg'];

  const MODELE = [
    ['', 'Domyślny'], ['haiku', 'Haiku 4.5'], ['sonnet', 'Sonnet 5'],
    ['opus', 'Opus 4.8'], ['fable', 'Fable 5'],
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
  ];
  const ID_TRYBOW = TRYBY_PAMIECI.map(t => t[0]);
  const WTRACENIA_DOMYSLNE = 'yyy, eee, hmm, mmm, aaa, no więc, znaczy się, że tak powiem';

  // ── ustawienia czatu (⚙, localStorage) ──
  function wczytajUstawienia(){
    const dom = { czcionka:'M', model_domyslny:'', tryb_domyslny:'sesja',
                  kontekst:true, pokaz_koszt:false,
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
    try { localStorage.setItem(KEY_UST, JSON.stringify(ustawienia)); } catch(_){}
  }

  // ── stan wielorozmowy (v2 + migracja v1) ──
  function uid(){
    return 'r' + Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
  }
  function czystaRozmowa(nazwa){
    return { id: uid(), nazwa: nazwa || 'Rozmowa 1', sesja: '', watek: [],
             model: ustawienia.model_domyslny || '',
             pamiec: ustawienia.tryb_domyslny || 'sesja' };
  }
  function normalizujRozmowe(r, i){
    return {
      id: (typeof r.id === 'string' && r.id) ? r.id : uid(),
      nazwa: (typeof r.nazwa === 'string' && r.nazwa.trim()) ? r.nazwa : ('Rozmowa ' + (i + 1)),
      sesja: typeof r.sesja === 'string' ? r.sesja : '',
      watek: Array.isArray(r.watek) ? r.watek : [],
      model: typeof r.model === 'string' ? r.model : '',
      pamiec: ID_TRYBOW.indexOf(r.pamiec) >= 0 ? r.pamiec : 'sesja',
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
    } catch(_){}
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
    } catch(_){}
    return { rozmowy: [r1], aktywna_id: r1.id };
  }
  let stan = wczytajStan();
  function zapisz(){
    try {
      stan.rozmowy.forEach(r => {
        if(r.watek.length > LIMIT_WATKU) r.watek = r.watek.slice(-LIMIT_WATKU);
      });
      localStorage.setItem(KEY_V2, JSON.stringify(stan));
    } catch(_){}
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
    if(!biegi[idRozmowy]) biegi[idRozmowy] = { zajety:false, id_biegu:null };
    return biegi[idRozmowy];
  }

  // załączniki oczekujące (dokładane do najbliższej wysyłanej wiadomości)
  let zalacznikiOczekujace = [];   // {sciezka, nazwa}

  function biezacaSprawa(){
    try {
      const cc = window.CURRENT_CASE;
      if(window.__inCaseView === true && cc && cc.id){
        return { id: cc.id, sygnatura: cc.sygnatura || cc.folder || cc.id };
      }
    } catch(_){}
    return null;
  }
  function trybEfektywny(){
    // fallback wizualny: „sprawa" bez otwartej sprawy działa jak „sesja"
    const r = aktywna();
    if(r.pamiec === 'sprawa' && !biezacaSprawa()) return 'sesja';
    return r.pamiec;
  }

  // ── style ──
  const css = document.createElement('style');
  css.textContent = `
  /* belka boczna — flex-dziecko .app: pulpit się zwęża, nie jest zasłaniany */
  #dcz-panel{width:0;flex-shrink:0;overflow:hidden;background:var(--card,#fff);
    border-left:1px solid var(--border,#E8E6E2);display:flex;flex-direction:column;
    transition:width .28s var(--ease,cubic-bezier(.4,0,.2,1));position:sticky;top:0;
    height:100vh;z-index:60}
  #dcz-panel.open{width:460px;box-shadow:-2px 0 16px rgba(0,0,0,.03)}
  @media (max-width:1100px){ #dcz-panel.open{width:390px} }

  .dcz-head{display:flex;align-items:center;gap:8px;padding:13px 14px;
    border-bottom:1px solid var(--border-subtle,#EDEDEB);min-width:390px}
  .dcz-tytul{font-family:var(--ff-s,'Cormorant Garamond',serif);font-size:19px;
    font-weight:600;color:var(--text,#1A1A24);white-space:nowrap}
  .dcz-dot{width:8px;height:8px;border-radius:50%;background:var(--plat-300,#D0D0D6);flex-shrink:0}
  .dcz-dot.ok{background:var(--green,#4A7A60)}
  .dcz-dot.err{background:var(--red,#A04040)}
  .dcz-head-spacer{flex:1}
  .dcz-ikona{border:none;background:none;cursor:pointer;color:var(--text-3,#6E6E7A);
    font-size:15px;padding:5px 8px;border-radius:7px;line-height:1;transition:all .15s}
  .dcz-ikona:hover{background:var(--gold-ghost,#F7F5F0);color:var(--gold-dark,#8A7A58)}

  /* przełącznik rozmów w nagłówku */
  .dcz-rozmowa-pill{display:flex;align-items:center;gap:6px;max-width:150px;
    border:1px solid var(--border,#E8E6E2);background:var(--gold-ghost,#F7F5F0);
    color:var(--text-2,#4A4A56);font:600 12px var(--ff,'Inter',sans-serif);
    border-radius:16px;padding:5px 11px;cursor:pointer;transition:all .15s}
  .dcz-rozmowa-pill:hover{border-color:var(--gold,#B5A17C);color:var(--gold-dark,#8A7A58)}
  .dcz-rozmowa-pill .nz{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
  .dcz-rozmowa-pill .strz{font-size:9px;color:var(--gold-dark,#8A7A58)}

  /* GÓRNY pasek czatu — eleganckie kontrolki Danaco */
  .dcz-pasek{display:flex;align-items:center;gap:8px;padding:9px 14px;
    border-bottom:1px solid var(--border-subtle,#EDEDEB);min-width:390px;
    flex-wrap:wrap;background:linear-gradient(180deg,var(--gold-ghost,#F7F5F0) 0%,var(--card,#FFF) 100%)}
  .dcz-model-pill{display:flex;align-items:center;gap:7px;
    border:1px solid var(--border,#E8E6E2);background:var(--card,#FFF);
    color:var(--text-2,#4A4A56);font:600 12px var(--ff,'Inter',sans-serif);
    border-radius:16px;padding:5px 12px;cursor:pointer;transition:all .15s;
    box-shadow:0 1px 2px rgba(0,0,0,.02)}
  .dcz-model-pill:hover{border-color:var(--gold,#B5A17C);color:var(--gold-dark,#8A7A58)}
  .dcz-model-pill .ik{font-size:11px;color:var(--gold-dark,#8A7A58)}
  .dcz-model-pill .strz{font-size:9px;color:var(--gold-dark,#8A7A58)}
  .dcz-model-pill .wart{font-family:var(--ff-m,'JetBrains Mono',monospace);font-size:11px}

  .dcz-tryby{display:flex;align-items:center;gap:2px;padding:2px;
    border:1px solid var(--border,#E8E6E2);border-radius:16px;
    background:var(--surface,#F3F3F1);box-shadow:inset 0 1px 2px rgba(0,0,0,.02)}
  .dcz-tryb{border:1px solid transparent;background:none;cursor:pointer;
    padding:3px 8px;border-radius:13px;font:600 11.5px var(--ff,'Inter',sans-serif);
    color:var(--text-3,#6E6E7A);line-height:1.4;white-space:nowrap;
    display:flex;align-items:center;gap:5px;transition:all .15s}
  .dcz-tryb:hover{background:var(--gold-ghost,#F7F5F0);color:var(--gold-dark,#8A7A58)}
  .dcz-tryb.aktywny{background:var(--gold,#B5A17C);border-color:var(--gold-dark,#8A7A58);
    color:var(--forest,#0C1F14);box-shadow:0 1px 3px rgba(138,122,88,.28)}
  .dcz-tryb.fallback{opacity:.55}
  .dcz-tryb .et{display:none}
  .dcz-tryb.aktywny .et{display:inline}

  .dcz-syg{font-family:var(--ff-m,'JetBrains Mono',monospace);font-size:11px;
    color:var(--gold-dark,#8A7A58);background:var(--gold-ghost,#F7F5F0);
    border:1px solid var(--border,#E8E6E2);
    padding:3px 9px;border-radius:12px;max-width:170px;overflow:hidden;
    text-overflow:ellipsis;white-space:nowrap}

  .dcz-lista{position:relative;flex:1;overflow-y:auto;padding:16px 16px 8px;display:flex;
    flex-direction:column;gap:10px;min-width:390px;scroll-behavior:smooth}
  .dcz-lista::-webkit-scrollbar{width:5px}
  .dcz-lista::-webkit-scrollbar-thumb{background:rgba(150,118,42,.22);border-radius:3px}
  .dcz-lista.dcz-f-S .dcz-msg{font-size:12.5px}
  .dcz-lista.dcz-f-M .dcz-msg{font-size:13.5px}
  .dcz-lista.dcz-f-L .dcz-msg{font-size:15px}

  /* dymki: każde pytanie i odpowiedź to osobny dymek, jeden pod drugim */
  .dcz-msg{max-width:88%;padding:10px 13px;border-radius:13px;
    font:400 13.5px/1.55 var(--ff,'Inter',sans-serif);white-space:pre-wrap;
    word-wrap:break-word;overflow-wrap:anywhere}
  .dcz-msg.op{align-self:flex-end;background:var(--forest,#0C1F14);color:#fff;
    border-bottom-right-radius:4px}
  .dcz-msg.op.kolejka{opacity:.62;border:1px dashed var(--gold,#B5A17C)}
  .dcz-msg.ai{align-self:flex-start;background:var(--surface,#F3F3F1);
    color:var(--text,#1A1A24);border:1px solid var(--border-subtle,#EDEDEB);
    border-bottom-left-radius:4px}
  .dcz-msg.blad{align-self:flex-start;background:#FBF1F1;color:var(--red,#A04040);
    border:1px solid #EFD9D9;border-bottom-left-radius:4px}
  .dcz-msg.neutralny{align-self:flex-start;background:var(--gold-ghost,#F7F5F0);
    color:var(--text-3,#6E6E7A);border:1px dashed var(--gold,#B5A17C);
    border-bottom-left-radius:4px;font-style:italic}
  .dcz-meta{font:400 10.5px var(--ff,'Inter',sans-serif);color:var(--text-4,#9A9AA2);
    margin-top:-4px;padding:0 4px}
  .dcz-meta.op{align-self:flex-end}
  .dcz-meta.ai{align-self:flex-start}
  .dcz-meta .koszt{font-family:var(--ff-m,'JetBrains Mono',monospace);
    color:var(--gold-dark,#8A7A58)}
  .dcz-meta .wkolejce{color:var(--gold-dark,#8A7A58);font-weight:600}

  .dcz-chip{display:inline-flex;align-items:center;gap:5px;
    font:500 10.5px var(--ff-m,'JetBrains Mono',monospace);
    color:var(--gold-dark,#8A7A58);background:var(--gold-ghost,#F7F5F0);
    border:1px solid var(--border,#E8E6E2);border-radius:9px;padding:2px 8px;
    max-width:230px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
  .dcz-chipy-msg{align-self:flex-end;display:flex;gap:5px;flex-wrap:wrap;margin-top:-4px}
  .dcz-chipy-msg.ai{align-self:flex-start}

  .dcz-mysli{align-self:flex-start;display:flex;gap:4px;padding:12px 15px}
  .dcz-mysli i{width:6px;height:6px;border-radius:50%;background:var(--gold,#B5A17C);
    animation:dczPulse 1.2s infinite ease-in-out}
  .dcz-mysli i:nth-child(2){animation-delay:.18s}
  .dcz-mysli i:nth-child(3){animation-delay:.36s}
  @keyframes dczPulse{0%,80%,100%{opacity:.25;transform:scale(.8)}40%{opacity:1;transform:scale(1)}}

  .dcz-puste{color:var(--text-4,#9A9AA2);font:400 13px var(--ff,'Inter',sans-serif);
    text-align:center;margin:auto;padding:24px;line-height:1.7}
  .dcz-puste b{font-family:var(--ff-s,'Cormorant Garamond',serif);font-size:17px;
    color:var(--text-2,#4A4A56);display:block;margin-bottom:4px;font-weight:600}

  /* kompozytor v2: pełna szerokość, ~3 linie startowo, auto-rośnięcie */
  .dcz-komp{display:flex;flex-direction:column;gap:7px;padding:11px 14px 13px;
    border-top:1px solid var(--border-subtle,#EDEDEB);min-width:390px;
    background:var(--card,#FFF)}
  .dcz-komp-chipy{display:flex;gap:5px;flex-wrap:wrap}
  .dcz-komp-chipy:empty{display:none}
  .dcz-komp-chipy .dcz-chip button{border:none;background:none;cursor:pointer;
    color:var(--text-3,#6E6E7A);font-size:11px;padding:0;line-height:1}
  .dcz-komp-chipy .dcz-chip button:hover{color:var(--red,#A04040)}
  .dcz-komp textarea{width:100%;box-sizing:border-box;resize:none;
    border:1px solid var(--border,#E8E6E2);
    border-radius:12px;padding:11px 13px;font:400 14px/1.55 var(--ff,'Inter',sans-serif);
    color:var(--text,#1A1A24);background:var(--card,#fff);outline:none;
    min-height:74px;transition:border-color .15s,box-shadow .15s}
  .dcz-komp textarea:focus{border-color:var(--gold,#B5A17C);
    box-shadow:0 0 0 3px rgba(181,161,124,.12)}
  .dcz-komp-pasek{display:flex;align-items:center;gap:6px}
  .dcz-nrz{border:1px solid var(--border,#E8E6E2);background:var(--card,#FFF);
    color:var(--text-3,#6E6E7A);font-size:14px;border-radius:9px;
    width:34px;height:32px;cursor:pointer;line-height:1;transition:all .15s;
    display:flex;align-items:center;justify-content:center;position:relative}
  .dcz-nrz:hover{border-color:var(--gold,#B5A17C);color:var(--gold-dark,#8A7A58);
    background:var(--gold-ghost,#F7F5F0)}
  .dcz-nrz.nagrywa{border-color:var(--red,#A04040);color:var(--red,#A04040);
    background:#FBF1F1}
  .dcz-nrz.nagrywa::after{content:'';position:absolute;top:3px;right:3px;
    width:7px;height:7px;border-radius:50%;background:var(--red,#A04040);
    animation:dczRec 1s infinite ease-in-out}
  @keyframes dczRec{0%,100%{opacity:1;transform:scale(1)}50%{opacity:.25;transform:scale(.7)}}
  .dcz-komp-spacer{flex:1}
  .dcz-wskaz{font:500 10.5px var(--ff,'Inter',sans-serif);color:var(--text-4,#9A9AA2);
    white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
  .dcz-wskaz.nagrywa{color:var(--red,#A04040);font-weight:600}
  .dcz-wyslij{border:none;border-radius:10px;background:var(--forest,#0C1F14);
    color:var(--gold-light,#E0D0A8);font:600 13px var(--ff,'Inter',sans-serif);
    padding:8px 18px;cursor:pointer;transition:background .15s;height:32px}
  .dcz-wyslij:hover{background:var(--forest-2,#1A4D2E)}
  .dcz-wyslij:disabled{opacity:.45;cursor:default}
  .dcz-wyslij.stop{background:#7A2E2E;color:#F2E2E2}
  .dcz-wyslij.stop:hover{background:var(--red,#A04040)}

  /* awatar + pastylka szybkiego pytania */
  #dcz-fab{position:fixed;right:22px;bottom:22px;z-index:2600;display:flex;
    align-items:center;gap:10px;flex-direction:row-reverse}
  #dcz-avatar{width:54px;height:54px;border-radius:50%;cursor:pointer;border:2px solid var(--gold,#B5A17C);
    background:radial-gradient(circle at 32% 28%,#1A4D2E 0%,#0C1F14 70%);
    color:var(--gold-light,#E0D0A8);font-family:var(--ff-s,'Cormorant Garamond',serif);
    font-size:26px;font-weight:600;display:flex;align-items:center;justify-content:center;
    box-shadow:var(--sh-3,0 8px 24px rgba(0,0,0,.06)),0 0 0 4px rgba(181,161,124,.12);
    position:relative;transition:transform .15s}
  #dcz-avatar:hover{transform:scale(1.06)}
  #dcz-avatar.dcz-puls{animation:dczAvatarPuls 1.1s ease-in-out 4}
  @keyframes dczAvatarPuls{0%,100%{box-shadow:0 8px 24px rgba(0,0,0,.06),0 0 0 4px rgba(181,161,124,.12)}
    50%{box-shadow:0 8px 24px rgba(0,0,0,.10),0 0 0 10px rgba(181,161,124,.28)}}
  .dcz-akcje{align-self:flex-start;display:flex;gap:8px;margin-top:-4px;flex-wrap:wrap}
  .dcz-akcje button{border:1px solid var(--gold,#B5A17C);background:var(--gold-ghost,#F7F5F0);
    color:var(--gold-dark,#8A7A58);font:600 12px var(--ff,'Inter',sans-serif);
    border-radius:8px;padding:6px 13px;cursor:pointer;transition:all .15s}
  .dcz-akcje button:hover:not(:disabled){background:var(--gold,#B5A17C);color:#fff}
  .dcz-akcje button:disabled{opacity:.6;cursor:default}
  #dcz-avatar .dot{position:absolute;right:1px;bottom:2px;width:11px;height:11px;
    border-radius:50%;background:var(--plat-300,#D0D0D6);border:2px solid #fff}
  #dcz-avatar .dot.ok{background:var(--green,#4A7A60)}
  #dcz-szybkie{border:1px solid var(--border,#E8E6E2);background:var(--card,#fff);
    color:var(--text-2,#4A4A56);font:600 12px var(--ff,'Inter',sans-serif);
    border-radius:20px;padding:8px 14px;cursor:pointer;box-shadow:var(--sh-2,0 2px 8px rgba(0,0,0,.04));
    white-space:nowrap;transition:all .15s}
  #dcz-szybkie:hover{border-color:var(--gold,#B5A17C);color:var(--gold-dark,#8A7A58)}

  body.dcz-belka-otwarta #dcz-fab{display:none}

  /* duży dymek szybkiego pytania */
  #dcz-pop{position:fixed;right:22px;bottom:88px;z-index:1190;width:430px;
    max-height:calc(100vh - 130px);background:var(--card,#fff);
    border:1px solid var(--border,#E8E6E2);border-radius:16px;
    box-shadow:var(--sh-3,0 8px 24px rgba(0,0,0,.06)),0 16px 48px rgba(0,0,0,.10);
    display:none;flex-direction:column;overflow:hidden}
  #dcz-pop.open{display:flex}
  #dcz-pop .dcz-head,#dcz-pop .dcz-lista,#dcz-pop .dcz-komp,#dcz-pop .dcz-pasek{min-width:0}
  #dcz-pop .dcz-lista{padding:14px 14px 6px;max-height:48vh}
  @media (max-width:520px){ #dcz-pop{width:calc(100vw - 32px)} }

  /* menu pływające i popovery (⚙ / ☰ / model / rozmowy) */
  .dcz-menu{position:fixed;z-index:3200;min-width:210px;max-width:330px;
    background:var(--card,#fff);border:1px solid var(--border,#E8E6E2);
    border-radius:12px;box-shadow:0 12px 36px rgba(0,0,0,.14);overflow:hidden;
    padding:6px}
  .dcz-menu-tytul{font-family:var(--ff-s,'Cormorant Garamond',serif);font-size:15px;
    font-weight:600;color:var(--text,#1A1A24);padding:7px 10px 5px;
    border-bottom:1px solid var(--border-subtle,#EDEDEB);margin-bottom:5px;
    display:flex;align-items:center;gap:8px}
  .dcz-menu-poz{display:flex;align-items:center;gap:9px;width:100%;border:none;
    background:none;cursor:pointer;text-align:left;border-radius:8px;
    padding:8px 10px;font:500 12.5px var(--ff,'Inter',sans-serif);
    color:var(--text-2,#4A4A56);transition:background .12s}
  .dcz-menu-poz:hover{background:var(--gold-ghost,#F7F5F0);color:var(--gold-dark,#8A7A58)}
  .dcz-menu-poz .ik{width:18px;text-align:center;flex-shrink:0}
  .dcz-menu-poz .znk{margin-left:auto;color:var(--gold-dark,#8A7A58);font-size:11px}
  .dcz-menu-poz.aktywna{background:var(--gold-ghost,#F7F5F0);color:var(--gold-dark,#8A7A58);font-weight:600}
  .dcz-menu-sep{height:1px;background:var(--border-subtle,#EDEDEB);margin:5px 4px}
  .dcz-menu-nota{font:400 10.5px var(--ff,'Inter',sans-serif);color:var(--text-4,#9A9AA2);
    padding:4px 10px 6px;line-height:1.5}

  .dcz-ust-sekcja{padding:6px 10px 2px;font:700 10px var(--ff,'Inter',sans-serif);
    letter-spacing:.08em;text-transform:uppercase;color:var(--text-4,#9A9AA2)}
  .dcz-ust-rzad{display:flex;align-items:center;gap:8px;padding:5px 10px}
  .dcz-ust-rzad .op{font:500 12px var(--ff,'Inter',sans-serif);color:var(--text-2,#4A4A56);flex:1}
  .dcz-pigulki{display:flex;gap:3px;padding:2px;border:1px solid var(--border,#E8E6E2);
    border-radius:12px;background:var(--surface,#F3F3F1)}
  .dcz-pigulka{border:none;background:none;cursor:pointer;border-radius:10px;
    padding:3px 9px;font:600 11px var(--ff,'Inter',sans-serif);
    color:var(--text-3,#6E6E7A);transition:all .12s;white-space:nowrap}
  .dcz-pigulka:hover{color:var(--gold-dark,#8A7A58)}
  .dcz-pigulka.aktywna{background:var(--gold,#B5A17C);color:var(--forest,#0C1F14)}
  .dcz-prz{position:relative;width:34px;height:19px;border-radius:10px;
    background:var(--plat-300,#D0D0D6);border:none;cursor:pointer;transition:background .15s;flex-shrink:0}
  .dcz-prz::after{content:'';position:absolute;top:2px;left:2px;width:15px;height:15px;
    border-radius:50%;background:#fff;transition:left .15s;box-shadow:0 1px 3px rgba(0,0,0,.2)}
  .dcz-prz.wl{background:var(--gold,#B5A17C)}
  .dcz-prz.wl::after{left:17px}

  .dcz-szukaj{width:calc(100% - 20px);margin:4px 10px 6px;box-sizing:border-box;
    border:1px solid var(--border,#E8E6E2);border-radius:9px;padding:6px 10px;
    font:400 12px var(--ff,'Inter',sans-serif);color:var(--text,#1A1A24);outline:none}
  .dcz-szukaj:focus{border-color:var(--gold,#B5A17C)}
  .dcz-skille-lista{max-height:300px;overflow-y:auto}
  .dcz-skill{display:block;width:100%;border:none;background:none;cursor:pointer;
    text-align:left;border-radius:8px;padding:7px 10px;transition:background .12s}
  .dcz-skill:hover{background:var(--gold-ghost,#F7F5F0)}
  .dcz-skill .nz{font-family:var(--ff-m,'JetBrains Mono',monospace);font-size:11.5px;
    color:var(--gold-dark,#8A7A58);font-weight:700}
  .dcz-skill .zr{font:500 9.5px var(--ff,'Inter',sans-serif);color:var(--text-4,#9A9AA2);
    border:1px solid var(--border-subtle,#EDEDEB);border-radius:6px;padding:1px 5px;margin-left:6px}
  .dcz-skill .op{display:block;font:400 11px var(--ff,'Inter',sans-serif);
    color:var(--text-3,#6E6E7A);margin-top:2px;line-height:1.45}

  .dcz-rozmowa-rzad{display:flex;align-items:center;gap:4px}
  .dcz-rozmowa-rzad .dcz-menu-poz{flex:1;min-width:0}
  .dcz-rozmowa-rzad .dcz-menu-poz .nz{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
  .dcz-rozmowa-nrz{border:none;background:none;cursor:pointer;font-size:12px;
    color:var(--text-4,#9A9AA2);padding:4px 5px;border-radius:6px;flex-shrink:0}
  .dcz-rozmowa-nrz:hover{background:var(--gold-ghost,#F7F5F0);color:var(--gold-dark,#8A7A58)}
  .dcz-rozmowa-nrz.usun:hover{color:var(--red,#A04040);background:#FBF1F1}

  .dcz-zapis{align-self:flex-start;font:500 10.5px var(--ff,'Inter',sans-serif);
    color:var(--gold-dark,#8A7A58);background:var(--gold-ghost,#F7F5F0);
    border-radius:6px;padding:2px 8px}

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
    border:1px solid var(--border,#E8E6E2);border-radius:9px;padding:6px 10px;
    font:400 11.5px/1.5 var(--ff,'Inter',sans-serif);color:var(--text,#1A1A24);
    outline:none;resize:vertical;min-height:40px;background:var(--card,#fff)}
  .dcz-ust-ta:focus{border-color:var(--gold,#B5A17C)}

  /* szybka nawigacja wątku — szyna sekcyjna przy prawej krawędzi */
  .dcz-szyna{position:sticky;top:6px;align-self:flex-end;height:0;
    overflow:visible;z-index:7}
  .dcz-szyna-in{display:flex;flex-direction:column;gap:1px;padding:3px;
    background:var(--card,#fff);border:1px solid var(--border,#E8E6E2);
    border-radius:10px;box-shadow:0 4px 14px rgba(0,0,0,.08);
    opacity:.35;transition:opacity .18s}
  .dcz-szyna:hover .dcz-szyna-in{opacity:1}
  .dcz-szyna-in button{border:none;background:none;cursor:pointer;
    color:var(--text-3,#6E6E7A);width:24px;height:22px;border-radius:6px;
    display:flex;align-items:center;justify-content:center;padding:0;
    transition:all .12s}
  .dcz-szyna-in button:hover{background:var(--gold-ghost,#F7F5F0);
    color:var(--gold-dark,#8A7A58)}
  .dcz-msg.dcz-glow{box-shadow:0 0 0 3px rgba(181,161,124,.5);
    transition:box-shadow .35s}

  /* pastylka „nowa odpowiedź" nad kompozytorem */
  .dcz-nowa{position:sticky;bottom:6px;align-self:center;display:none;
    align-items:center;gap:6px;border:1px solid var(--gold,#B5A17C);
    background:var(--card,#fff);color:var(--gold-dark,#8A7A58);
    font:600 11.5px var(--ff,'Inter',sans-serif);border-radius:16px;
    padding:6px 13px;cursor:pointer;box-shadow:0 6px 18px rgba(0,0,0,.14);
    z-index:7;transition:all .15s}
  .dcz-nowa.widoczna{display:inline-flex}
  .dcz-nowa:hover{background:var(--gold-ghost,#F7F5F0)}
  `;
  document.head.appendChild(css);

  // ── DOM ──
  function el(tag, cls, txt){
    const n = document.createElement(tag);
    if(cls) n.className = cls;
    if(txt !== undefined) n.textContent = txt;
    return n;
  }

  // ── ikony interfejsu — inline SVG w standardzie Danaco Hub
  //    (stroke: currentColor, grubość 1.7, zaokrąglone końcówki — jak IC()
  //    w hub-casebody.redesign.js; rejestry modułów nie są współdzielone,
  //    stąd własny komplet w identycznej stylistyce) ──
  const IKONY = {
    okulary:'<circle cx="6" cy="15" r="3.4"/><circle cx="18" cy="15" r="3.4"/><path d="M9.4 15h5.2"/><path d="M2.6 15 4.4 7.6A2 2 0 0 1 6.3 6H7"/><path d="M21.4 15 19.6 7.6A2 2 0 0 0 17.7 6H17"/>',
    klepsydra:'<path d="M6 2h12"/><path d="M6 22h12"/><path d="M8 2v3.5a4 4 0 0 0 1.7 3.2L12 10.5l2.3-1.8A4 4 0 0 0 16 5.5V2"/><path d="M8 22v-3.5a4 4 0 0 1 1.7-3.2L12 13.5l2.3 1.8a4 4 0 0 1 1.7 3.2V22"/>',
    teczka:'<path d="M22 19a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5l2 3h9a2 2 0 0 1 2 2z"/>',
    glob:'<circle cx="12" cy="12" r="9"/><path d="M3 12h18"/><path d="M12 3a13.5 13.5 0 0 1 0 18"/><path d="M12 3a13.5 13.5 0 0 0 0 18"/>',
    spinacz:'<path d="M21.44 11.05l-9.19 9.19a6 6 0 0 1-8.49-8.49l9.19-9.19a4 4 0 0 1 5.66 5.66l-9.2 9.19a2 2 0 0 1-2.83-2.83l8.49-8.48"/>',
    mikrofon:'<path d="M12 1a3 3 0 0 0-3 3v8a3 3 0 0 0 6 0V4a3 3 0 0 0-3-3z"/><path d="M19 10v2a7 7 0 0 1-14 0v-2"/><line x1="12" y1="19" x2="12" y2="23"/><line x1="8" y1="23" x2="16" y2="23"/>',
    stop:'<rect x="6" y="6" width="12" height="12" rx="1.5"/>',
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

  // ── panel boczny (flex-dziecko .app) ──
  const panel = el('aside'); panel.id = 'dcz-panel';
  const app = document.querySelector('.app') || document.body;
  app.appendChild(panel);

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
  const btnFunkcje = el('button', 'dcz-ikona'); btnFunkcje.appendChild(ik('menu')); btnFunkcje.title = 'Funkcje';
  const btnUstaw = el('button', 'dcz-ikona'); btnUstaw.appendChild(ik('zebatka')); btnUstaw.title = 'Ustawienia czatu';
  const btnZamk = el('button', 'dcz-ikona'); btnZamk.appendChild(ik('zamknij')); btnZamk.title = 'Zamknij (Esc)';
  pHead.appendChild(btnFunkcje); pHead.appendChild(btnUstaw); pHead.appendChild(btnZamk);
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
  panel.appendChild(pLista);

  // ── dymek szybkiego pytania (zawsze AKTYWNA rozmowa) ──
  const pop = el('div'); pop.id = 'dcz-pop';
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
    ta.placeholder = 'Napisz do asystenta… (Enter — wyślij, Shift+Enter — nowa linia)';
    const pasekK = el('div', 'dcz-komp-pasek');
    const inputPlik = document.createElement('input');
    inputPlik.type = 'file';
    inputPlik.accept = ROZSZERZENIA.map(r => '.' + r).join(',');
    inputPlik.style.display = 'none';
    const btnPlik = el('button', 'dcz-nrz');
    btnPlik.appendChild(ik('spinacz'));
    btnPlik.type = 'button';
    btnPlik.title = 'Załącz plik (pdf, docx, txt, md, png, jpg · do 25 MB)';
    btnPlik.addEventListener('click', () => inputPlik.click());
    inputPlik.addEventListener('change', () => {
      if(inputPlik.files && inputPlik.files[0]) wgrajPlik(inputPlik.files[0]);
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
    const btn = el('button', 'dcz-wyslij', 'Wyślij');
    btn.type = 'button';
    ta.addEventListener('input', () => autoRosnij(ta, kontener));
    ta.addEventListener('keydown', (e) => {
      if(e.key === 'Enter' && !e.shiftKey){ e.preventDefault(); wyslijZPola(kp); }
    });
    btn.addEventListener('click', () => {
      if(bieg(aktywna().id).zajety) zatrzymaj();
      else wyslijZPola(kp);
    });
    pasekK.appendChild(btnPlik);
    if(btnMowa) pasekK.appendChild(btnMowa);
    pasekK.appendChild(wskaz);
    pasekK.appendChild(el('span', 'dcz-komp-spacer'));
    pasekK.appendChild(btn);
    k.appendChild(chipy); k.appendChild(ta); k.appendChild(pasekK);
    k.appendChild(inputPlik);
    const kp = { k, ta, btn, btnMowa, chipy, wskaz, kontener };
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
    const zajety = bieg(aktywna().id).zajety;
    kompozytory.forEach(kp => {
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
      if(!kp.wskaz.classList.contains('nagrywa'))
        kp.wskaz.textContent = zajety ? 'model pracuje — wiadomości trafią do kolejki' : '';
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
  avatar.appendChild(document.createTextNode('D'));
  const avDot = el('span', 'dot'); avatar.appendChild(avDot);
  const btnSzybkie = el('button'); btnSzybkie.id = 'dcz-szybkie';
  btnSzybkie.textContent = 'Szybkie pytanie';
  fab.appendChild(avatar); fab.appendChild(btnSzybkie);
  document.body.appendChild(fab);

  // ── renderowanie wątku (obie listy z aktywnej rozmowy) ──
  function dymek(m){
    let cls = 'dcz-msg ';
    if(m.r === 'op') cls += 'op' + (m.kolejka ? ' kolejka' : '');
    else if(m.neutralny) cls += 'neutralny';
    else if(m.blad) cls += 'blad';
    else cls += 'ai';
    const d = el('div', cls);
    // bezpieczny mini-format: **pogrubienie** → <strong> (DOM, bez innerHTML)
    String(m.t).split(/\*\*(.+?)\*\*/g).forEach((czesc, i) => {
      if(!czesc) return;
      if(i % 2){ const b = document.createElement('strong'); b.textContent = czesc; d.appendChild(b); }
      else d.appendChild(document.createTextNode(czesc));
    });
    return d;
  }
  function meta(m){
    const kiedy = m.ts ? new Date(m.ts).toLocaleTimeString('pl-PL', {hour:'2-digit', minute:'2-digit'}) : '';
    const kto = m.r === 'op' ? 'operator'
      : (m.model === 'przypomnienie' ? 'przypomnienie na żywo'
      : (m.model ? 'asystent · ' + m.model : 'asystent'));
    const d = el('div', 'dcz-meta ' + (m.r === 'op' ? 'op' : 'ai'));
    if(m.r !== 'op' && m.model === 'przypomnienie') d.appendChild(ik('dzwonek', 's10'));
    d.appendChild(document.createTextNode(kto + (kiedy ? ' · ' + kiedy : '')));
    if(m.r === 'op' && m.kolejka){
      d.appendChild(document.createTextNode(' · '));
      const wk = el('span', 'wkolejce', 'w kolejce ');
      wk.appendChild(ik('klepsydra', 's10'));
      d.appendChild(wk);
    }
    if(m.r !== 'op' && ustawienia.pokaz_koszt && typeof m.koszt === 'number'){
      d.appendChild(document.createTextNode(' · '));
      d.appendChild(el('span', 'koszt', m.koszt.toFixed(4) + ' $'));
    }
    return d;
  }
  // ── szybka nawigacja wątku: szyna sekcyjna + pastylka „nowa odpowiedź" ──
  //    sekcja = wymiana (dymek operatora otwiera wymianę pytanie+odpowiedź)
  const stanyList = new Map();   // lista → { szyna, pill, rozmowa, dlugosc }
  function podswietl(d){
    d.classList.add('dcz-glow');
    setTimeout(() => d.classList.remove('dcz-glow'), 1000);
  }
  function wymianyOp(lista){
    return Array.prototype.slice.call(lista.querySelectorAll('.dcz-msg.op'));
  }
  function idzDoDymka(lista, d){
    d.scrollIntoView({ behavior: 'smooth', block: 'start' });
    podswietl(d);
  }
  function naGore(lista){ lista.scrollTo({ top: 0, behavior: 'smooth' }); }
  function naDol(lista){ lista.scrollTo({ top: lista.scrollHeight, behavior: 'smooth' }); }
  function poprzedniaWymiana(lista){
    const ms = wymianyOp(lista);
    for(let i = ms.length - 1; i >= 0; i--){
      if(ms[i].offsetTop < lista.scrollTop - 6){ idzDoDymka(lista, ms[i]); return; }
    }
    naGore(lista);
  }
  function nastepnaWymiana(lista){
    const ms = wymianyOp(lista);
    for(let i = 0; i < ms.length; i++){
      if(ms[i].offsetTop > lista.scrollTop + 6){ idzDoDymka(lista, ms[i]); return; }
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
     ['wstecz', 'Poprzednia wymiana (pytanie operatora)', poprzedniaWymiana],
     ['dalej', 'Następna wymiana (pytanie operatora)', nastepnaWymiana],
     ['dol', 'Na dół wątku', naDol]].forEach(([n, tt, fn]) => {
      const b = el('button');
      b.type = 'button'; b.title = tt;
      b.appendChild(ik(n, 's12'));
      b.addEventListener('click', () => fn(lista));
      wnetrze.appendChild(b);
    });
    szyna.appendChild(wnetrze);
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
    sl = { szyna, pill, rozmowa: null, dlugosc: 0 };
    stanyList.set(lista, sl);
    return sl;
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
          'Zadaj pytanie — asystent zna kontekst otwartej sprawy i może czytać jej akta. ' +
          'Rozmowa jest wspólna dla dymka i belki bocznej.'));
        lista.appendChild(p);
        return;
      }
      lista.appendChild(sl.szyna);
      r.watek.forEach(m => {
        lista.appendChild(dymek(m));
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
            const b = el('button', '', m.akcja_wykonana ? (a.etykieta + ' ✓') : a.etykieta);
            b.disabled = !!m.akcja_wykonana;
            b.addEventListener('click', () => wykonajAkcje(a.polecenie, m, b));
            rzad.appendChild(b);
          });
          lista.appendChild(rzad);
        }
        lista.appendChild(meta(m));
        if(m.r !== 'op' && m.zapis){
          const zp = el('div', 'dcz-zapis');
          zp.appendChild(ik('zapis', 's10'));
          zp.appendChild(document.createTextNode(
            'zapisano do pamięci: ' + m.zapis + ' plik(ów)'));
          lista.appendChild(zp);
        }
      });
      if(zajety){
        const t = el('div', 'dcz-mysli');
        t.appendChild(el('i')); t.appendChild(el('i')); t.appendChild(el('i'));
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
      sygBadge.textContent = sp.sygnatura;
      sygBadge.style.display = '';
      sygBadge.title = 'Asystent otrzymuje kontekst tej sprawy';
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
    b.id_biegu = (r.id + '-' + Date.now().toString(36) + '-'
      + Math.random().toString(36).slice(2, 8)).replace(/[^A-Za-z0-9_\-.]/g, '');
    odswiezKompozytory(); renderuj();
    const cialo = { wiadomosc: tekstDoModelu, sesja: r.sesja, model: r.model,
                    pamiec: trybEfektywny(), id_biegu: b.id_biegu };
    const sp = biezacaSprawa();
    if(sp && ustawienia.kontekst) cialo.sprawa = sp.id;
    let odp;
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
    b.zajety = false;
    b.id_biegu = null;
    if(odp && odp.ok){
      if(odp.sesja) r.sesja = odp.sesja;
      const zapisanych = Array.isArray(odp.pliki_pamieci_zmienione)
        ? odp.pliki_pamieci_zmienione.length : 0;
      r.watek.push({ r:'ai', t: odp.odpowiedz || '(pusta odpowiedź)',
                     ts: Date.now(), model: odp.model,
                     koszt: (typeof odp.koszt_usd === 'number') ? odp.koszt_usd : undefined,
                     zapis: zapisanych || undefined });
    } else if(odp && odp.przerwano){
      // stan neutralny (decyzja operatora), nie błąd
      r.watek.push({ r:'ai', t: '⏹ przerwano przez operatora',
                     ts: Date.now(), neutralny: true });
    } else {
      r.watek.push({ r:'ai', t: 'Błąd: ' + ((odp && (odp.blad || odp.error)) || 'nieznany'),
                     ts: Date.now(), blad: true });
    }
    zapisz(); renderuj(); odswiezKompozytory();
    dostarczKolejke(r);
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
    else tekst = '[KOLEJKA — operator wysłał ' + zaleg.length
      + ' wiadomości w trakcie poprzedniej wymiany; odnieś się do nich w podanej kolejności:]\n\n'
      + zaleg.map((m, i) => '(' + (i + 1) + ') ' + m.t).join('\n\n');
    zapisz(); renderuj();
    wykonajBieg(r, tekst);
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
    } catch(_){}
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
  //    Ustawienia sekcji „Dyktowanie" (⚙): auto-interpunkcja, podział na
  //    zdania, filtr wtrąceń, tryb ciągły, podgląd na żywo (interim —
  //    Web Speech API nie ma regulacji tempa; „szybkość" = responsywność
  //    podglądu), auto-wysyłka po zakończeniu.
  const SLOWA_PYTAJACE = ['czy','kiedy','dlaczego','jak','gdzie','kto','co','ile'];
  let rozpoznawanie = null;      // aktywna instancja
  let dyktowanyKp = null;        // kompozytor docelowy
  let bazaDyktowania = '';
  let finalDyktowania = '';
  function filtrujWtracenia(t){
    // usuwanie po granicach słów, bez rozróżniania wielkości liter
    const slowa = String(ustawienia.dyk_wtracenia_lista || '')
      .split(',').map(w => w.trim()).filter(Boolean)
      .sort((a, b) => b.length - a.length);
    slowa.forEach(w => {
      const wz = w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      t = t.replace(new RegExp('(^|[\\s,;])' + wz + '(?=$|[\\s,;.!?…])', 'gi'), '$1');
    });
    return t.replace(/\s{2,}/g, ' ').replace(/\s+([,.;!?…])/g, '$1').trim();
  }
  function przetworzFraze(surowa){
    let t = String(surowa).trim();
    if(ustawienia.dyk_wtracenia) t = filtrujWtracenia(t);
    if(!t) return '';
    if(ustawienia.dyk_zdania || ustawienia.dyk_interpunkcja)
      t = t.charAt(0).toUpperCase() + t.slice(1);   // nowe zdanie od wielkiej litery
    if(ustawienia.dyk_interpunkcja && !/[.!?…:;]$/.test(t)){
      const pierwsze = (t.split(/\s+/)[0] || '').toLowerCase()
        .replace(/[^a-ząćęłńóśźż]/g, '');
      t += SLOWA_PYTAJACE.indexOf(pierwsze) >= 0 ? '?' : '.';
    }
    return t;
  }
  function przelaczDyktowanie(kp){
    if(rozpoznawanie){ try { rozpoznawanie.stop(); } catch(_){} return; }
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
    rec.onerror = () => { try { rec.stop(); } catch(_){} };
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
    } catch(_){}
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
    zapisz(); renderuj(); odswiezTryby(); odswiezKompozytory();
  }
  function nowaRozmowa(){
    const n = czystaRozmowa('Rozmowa ' + (stan.rozmowy.length + 1));
    stan.rozmowy.push(n);
    stan.aktywna_id = n.id;
    zapisz(); renderuj(); odswiezTryby(); odswiezKompozytory();
  }
  function menuRozmow(kotwica){
    otworzMenu(kotwica, (m) => {
      m.style.minWidth = '250px';
      m.appendChild(tytulMenu('rozmowy', 'Rozmowy'));
      stan.rozmowy.forEach(r => {
        const rzad = el('div', 'dcz-rozmowa-rzad');
        const p = el('button', 'dcz-menu-poz');
        p.type = 'button';
        p.appendChild(ikSpan(r.id === stan.aktywna_id ? 'kropka' : 'kolko'));
        const nz = el('span', 'nz', r.nazwa);
        p.appendChild(nz);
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
          if(nowa && nowa.trim()){ r.nazwa = nowa.trim().slice(0, 60); zapisz(); renderuj(); }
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
          if(!stan.rozmowy.length) stan.rozmowy.push(czystaRozmowa('Rozmowa 1'));
          if(stan.aktywna_id === r.id) stan.aktywna_id = stan.rozmowy[0].id;
          zapisz(); renderuj(); odswiezTryby(); odswiezKompozytory();
          zamknijMenu();
        });
        rzad.appendChild(us);
        m.appendChild(rzad);
      });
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
      const kiedy = m.ts ? new Date(m.ts).toLocaleString('pl-PL') : '';
      const kto = m.r === 'op' ? 'Operator'
        : (m.model === 'przypomnienie' ? 'Przypomnienie na żywo'
        : ('Senior Partner' + (m.model ? ' · ' + m.model : '')));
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

  // ── ⚙ Ustawienia czatu ──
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

  // ── ☰ Funkcje ──
  function menuFunkcji(kotwica){
    otworzMenu(kotwica, (m) => {
      m.appendChild(tytulMenu('menu', 'Funkcje'));
      const poz = [
        ['spinacz', 'Załącz plik', () => { zamknijMenu(); kompozytory[0].k.querySelector('input[type=file]').click(); }],
      ];
      if(WSPARCIE_MOWY)
        poz.push(['mikrofon', 'Wprowadzanie głosowe', () => { zamknijMenu(); przelaczDyktowanie(kompozytory[0]); }]);
      poz.push(['blyskawica', 'Skille…', () => { menuSkilli(kotwica); }]);
      poz.push(['rozmowy', 'Rozmowy (sesje)…', () => { menuRozmow(kotwica); }]);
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
  function otworzPanel(){
    pop.classList.remove('open');
    panel.classList.add('open');
    document.body.classList.add('dcz-belka-otwarta');
    sprawdzStatus(); odswiezKontekst(); renderuj(); odswiezKompozytory();
    const ta = kompozytory[0].ta; setTimeout(() => ta.focus(), 250);
  }
  function otworzDymek(){
    panel.classList.remove('open');
    document.body.classList.remove('dcz-belka-otwarta');
    pop.classList.add('open');
    sprawdzStatus(); odswiezKontekst(); renderuj(); odswiezKompozytory();
    const ta = kompozytory[1].ta; setTimeout(() => ta.focus(), 80);
  }
  avatar.addEventListener('click', () => {
    if(panel.classList.contains('open')) zamknijPanel();
    else otworzPanel();
  });
  btnSzybkie.addEventListener('click', () => {
    if(pop.classList.contains('open')) pop.classList.remove('open');
    else otworzDymek();
  });
  btnRozwin.addEventListener('click', otworzPanel);
  btnZamkQ.addEventListener('click', () => pop.classList.remove('open'));
  function zamknijPanel(){ panel.classList.remove('open'); document.body.classList.remove('dcz-belka-otwarta'); }
  btnZamk.addEventListener('click', zamknijPanel);
  document.addEventListener('keydown', (e) => {
    if(e.key === 'Escape'){
      if(menuOtwarte){ zamknijMenu(); return; }
      zamknijPanel(); pop.classList.remove('open');
    }
  });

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
      } catch(_){}
      przycisk.disabled = false;
    }
  }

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
      try { localStorage.setItem(KEY_PRZYP, JSON.stringify(mapa)); } catch(_){}

      let tekst = null;
      try {
        const r = await fetch('/api/czat-live', { method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            wiadomosc: '[PRZYPOMNIENIE SYSTEMOWE] Sformułuj dla operatora zwięzłe '
              + '(2–3 zdania) przypomnienie po polsku: co, kiedy (data i godzina), '
              + 'sygnatura; bez wstępów i bez pytań. Dane: '
              + JSON.stringify(dane.dane || dane),
            sesja: '', model: 'haiku', pamiec: 'incognito'
          }) });
        const j = await r.json();
        if(j && j.ok && j.odpowiedz) tekst = j.odpowiedz;
      } catch(_){}
      if(!tekst) tekst = dane.awaryjny || 'Przypomnienie: sprawdź najbliższe terminy w aplikacji.';

      aktywna().watek.push({ r: 'ai', t: tekst, ts: Date.now(), model: 'przypomnienie',
                             akcje: Array.isArray(dane.akcje) ? dane.akcje : [] });
      zapisz(); renderuj();
      if(!panel.classList.contains('open') && !pop.classList.contains('open')) otworzDymek();
      avatar.classList.add('dcz-puls');
      setTimeout(() => avatar.classList.remove('dcz-puls'), 6000);
    } catch(e){ console.warn('[czat przypomnienie]', e); }
  };

  zapisz();               // utrwal ewentualną migrację v1 → v2
  renderuj();
  odswiezKontekst();
  odswiezTryby();
  odswiezKompozytory();
  console.log('[DANACO Harvey czat-live v2.1] gotowy — rozmów: ' + stan.rozmowy.length);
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
  if (window.__DANACO_OKNA_DECYZYJNE__) return;
  window.__DANACO_OKNA_DECYZYJNE__ = true;

  function injectCss() {
    if (document.getElementById('dcz-okna-css')) return;
    const s = document.createElement('style'); s.id = 'dcz-okna-css';
    s.textContent = `
      .dcz-okna-host{display:flex;flex-direction:column;gap:10px;padding:12px 18px 4px}
      .dcz-okna-host:empty{display:none;padding:0}
      .dcz-okno{border:1.5px solid var(--gold-dark,#8A7A58);border-radius:12px;
        background:linear-gradient(180deg,rgba(138,122,88,.08),rgba(138,122,88,.02));
        box-shadow:0 1px 6px rgba(138,122,88,.10);padding:12px 14px}
      .dcz-okno-tag{display:flex;align-items:center;gap:7px;font:700 10.5px/1 var(--ff,Inter,system-ui);
        letter-spacing:.08em;text-transform:uppercase;color:var(--gold-dark,#8A7A58);margin-bottom:7px}
      .dcz-okno-tag .syg{color:var(--text-2,#555);font-weight:600;letter-spacing:.02em;text-transform:none}
      .dcz-okno-pyt{font:400 13.5px/1.5 var(--ff,Inter,system-ui);color:var(--text,#222);
        white-space:pre-wrap;margin-bottom:9px}
      .dcz-okno-opcje{display:flex;flex-wrap:wrap;gap:7px;margin-bottom:9px}
      .dcz-okno-opcja{border:1px solid var(--gold-dark,#8A7A58);background:transparent;
        color:var(--gold-dark,#8A7A58);border-radius:16px;padding:5px 13px;
        font:600 12.5px var(--ff,Inter,system-ui);cursor:pointer}
      .dcz-okno-opcja:hover{background:var(--gold-dark,#8A7A58);color:#fff}
      .dcz-okno-txt{width:100%;box-sizing:border-box;resize:vertical;min-height:44px;
        border:1px solid var(--border,#E5E1D8);border-radius:8px;padding:8px 10px;
        font:400 13px var(--ff,Inter,system-ui);color:var(--text,#222);background:var(--bg-1,#fff)}
      .dcz-okno-akcje{display:flex;justify-content:flex-end;margin-top:8px}
      .dcz-okno-wyslij{background:var(--gold-dark,#8A7A58);color:#fff;border:0;border-radius:8px;
        padding:7px 16px;font:600 12.5px var(--ff,Inter,system-ui);cursor:pointer}
      .dcz-okno-wyslij:disabled{opacity:.5;cursor:default}
      .dcz-okno-status{margin-top:7px;font:500 12px var(--ff,Inter,system-ui);color:var(--gold-dark,#8A7A58)}
    `;
    document.head.appendChild(s);
  }

  const API = window.__DANACO_API_BASE__ || '';
  let okna = [];
  let biezaceHostyPusto = true;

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
    tag.appendChild(document.createTextNode('◆ Okno decyzyjne'));
    const syg = document.createElement('span');
    syg.className = 'syg';
    syg.textContent = o.rozmowa || (o.sygnatura ? ('sprawa ' + o.sygnatura) : ('zlecenie ' + o.id));
    tag.appendChild(document.createTextNode(' — '));
    tag.appendChild(syg);
    k.appendChild(tag);
    const pyt = document.createElement('div');
    pyt.className = 'dcz-okno-pyt';
    pyt.textContent = o.pytanie || 'Senior Partner oczekuje decyzji Operatora.';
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
          status.textContent = '✓ Decyzja przyjęta — Senior Partner wznawia postępowanie (sesja ciągła).';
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
    [['#dcz-panel', '.dcz-lista'], ['#dcz-pop', '.dcz-lista']].forEach(([ps, ls]) => {
      const host = hostDla(ps, ls);
      if (!host) return;
      host.textContent = '';
      okna.forEach(o => host.appendChild(budujKarte(o)));
    });
    // Puls awatara, gdy pojawi się nowe okno (delikatna sygnalizacja).
    const av = document.getElementById('dcz-avatar');
    if (av) av.classList.toggle('dcz-okno-pulse', okna.length > 0);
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
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else setTimeout(boot, 400);
  console.log('[DANACO Harvey — okna decyzyjne] gotowy');
})();
