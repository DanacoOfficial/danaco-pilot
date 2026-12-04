// Copyright (c) 2026 Danaco Official | Danaco Holding Group Sp. z o.o. All rights reserved.
// Use is subject to license terms: see the LICENSE file or https://www.danaco-group.pl
// https://github.com/DanacoOfficial | support@danaco-group.pl
/* eadmin-kompozytor.js — pasek chipów kompozytora Danaco Pilota.
 *
 * Jedyne sterowanie środowiskiem rozmowy: chipy operują na stanie przez
 * window.EADMIN_HOOK (eadmin.js) i nasłuchują 'ea:stan-zmieniony'; wybór
 * środowiska pracy i wysiłku wystawia window.EAKompozytor.
 *
 * Odsyłacze §N: robocze/audyt-pilot/11-decyzje-kompozytor.md.
 */
(function () {
  'use strict';
  function el(id) { return document.getElementById(id); }
  function HOOK() { return window.EADMIN_HOOK || null; }

  // Wspólna kontrola odpowiedzi HTTP mieszka w eadmin.js
  // (window.EA.odpowiedzJSON): bez niej wygaśnięcie sesji
  // Huba kończy się błędem parsera zamiast prośby o
  // zalogowanie. eadmin.js ładowany jest przed tym plikiem,
  // więc alias jest gotowy przy starcie; gałąź zapasowa
  // obsługuje osadzenie kompozytora bez rdzenia (§2).
  function odpJSON(r) {
    if (window.EA && typeof window.EA.odpowiedzJSON === 'function') return window.EA.odpowiedzJSON(r);
    return r.json();
  }

  var KL_SROD = 'ea-srodowisko';
  var KL_EFFORT = 'ea-effort';
  var KL_MODEL = 'ea-model-wybor';
  /* Pamięci podręczne WSPÓLNE dla wszystkich wystąpień kompozytora — wykazy są
     globalne dla modułu, więc drugi panel nie powtarza tych samych zapytań. */
  var srodowiska = [];
  var bladOvh = null;
  var modelDomyslnyUst = '';        // model domyślny z ustawień Danaco Pilota
  var pobranoUstawienia = false;

  function wczytaj(kl) { try { return localStorage.getItem(kl) || ''; } catch (e) { return ''; } }
  function zapisz(kl, v) { try { localStorage.setItem(kl, v || ''); } catch(e){ window.__danacoUsterka && window.__danacoUsterka(e, 'eadmin-kompozytor.js:36'); } }

  function wybraneSrodowiska() {
    try {
      var w = JSON.parse(wczytaj(KL_SROD) || '[]');
      return Array.isArray(w) ? w : [];
    } catch (e) { return []; }
  }
  function zapiszWybrane(lista) { zapisz(KL_SROD, JSON.stringify(lista || [])); }

  /* Kompozytor nie jest singletonem: maszyneria chipów mieszka w fabryce
     `utworzKompozytor()`, a każde wywołanie jest związane z kartą (`opcje.id`
     = id_rozmowy, `null` = karta aktywna, rozstrzygane leniwie przy odczycie).
     Zasoby wspólne wszystkich wystąpień zostają na poziomie modułu (§3). */
  var glowny = null;               // wystąpienie panelu głównego (dla API niżej)

  /* Eksplorator katalogów jest jeden na całą stronę (okno modalne), więc jego
     stan zostaje na poziomie modułu — inaczej każdy panel zamykałby wyłącznie
     swój egzemplarz i dwa scrimy potrafiłyby się nałożyć. */
  var eksploratorEl = null;
  var eksploratorZwolnij = null;
  var eksploratorEsc = null;      // P2-30: nasluch Escape — zdejmowany w KAZDEJ sciezce zamkniecia

  window.EAKompozytor = {
    srodowiska: function () { return wybraneSrodowiska(); },
    // P1-18: rdzeń (eadmin.js) odsyła Operatora do chipu katalogu zamiast do
    // usuniętego panelu „Środowisko" i potrzebuje wskazać go WIZUALNIE.
    wskazChipKatalogu: function () { if (glowny) blysk(glowny.chipKat); },
    // P1-24: „[zmień]" ze stanu pustego karty otwiera menu uprawnień. Chip jest
    // przyciskiem z własnym nasłuchem, więc klik wystarczy — nie duplikujemy
    // logiki pozycjonowania menu.
    otworzUprawnienia: function () { if (glowny) glowny.chipUpr.click(); },
    // Osadzenie DRUGIEGO kompozytora (podwójny czat). Zwraca uchwyt z metodą
    // `zniszcz()` — panel duo woła ją przy zamknięciu, żeby zdjąć nasłuchy
    // i zegary razem z panelem.
    osadz: function (kontener, idKarty) {
      if (!kontener) return null;
      return utworzKompozytor({ kontener: kontener, id: idKarty || null });
    },
    // Panel duo woła to po otwarciu i zamknięciu, żeby chip adresata w pasku
    // głównym pojawił się / zniknął bez czekania na zmianę stanu karty.
    odswiezGlowny: function () { if (glowny) glowny.odswiez(); }
  };

  var EFFORTY = [
    ['', 'domyślny'], ['low', 'Niski'], ['medium', 'Średni'],
    ['high', 'Wysoki'], ['xhigh', 'Bardzo wysoki'], ['max', 'Ultra']
  ];
  var MODELE = [
    ['', 'domyślny'], ['fable', 'Fable 5'], ['claude-opus-5', 'Opus 5'], ['opus', 'Opus 4.8'],
    ['sonnet', 'Sonnet 5'], ['haiku', 'Haiku 4.5']
  ];
  var TRYBY_CLI = [
    ['', 'Manual', 'domyślny — narzędzia spoza reguł są odrzucane'],
    ['acceptEdits', 'Accept edits', 'automatyczna akceptacja edycji plików'],
    ['plan', 'Plan', 'tylko odczyt i plan — bez zmian w plikach'],
    ['auto', 'Auto', 'zgody rozstrzyga klasyfikator w tle'],
    ['bypassPermissions', 'Bypass permissions', 'bez pytań o zgody (pełna autonomia)']
  ];

 // style
  var css = document.createElement('style');
  css.textContent =
    '.ea-chipy{display:flex;align-items:center;gap:4px;flex-wrap:wrap;padding:6px 8px 2px;width:100%}' +
    '.ea-kompozytor-wnetrze textarea{min-height:40px!important;max-height:220px;' +
    ' font-size:var(--dp-fs-base);line-height:var(--dp-lh-bazowa)}' +
    '.ea-kompozytor-stopka{align-items:center;gap:6px}' +
    /* POPRAWKA UI 01.09: chipy stopki i przyciski paska narzędzi na jednej
       wysokości 32 px (--sm), promień jak przyciski; wysokość „Wyślij” (40 px)
       i grota ustala eadmin.html regułą o wyższej specyficzności. */
    '.ea-kompozytor-stopka .ea-chip{height:var(--dp-h-kontrolka-sm);padding:0 12px;' +
    ' font-size:var(--dp-fs-2xs);border-radius:var(--dp-r-sm,8px);align-items:center}' +
    '.ea-chip.ea-chip-model{max-width:270px}' +
    '.ea-kompozytor-stopka .prawa{display:flex;align-items:center;gap:8px}' +
    '.ea-kompozytor-stopka .prawa .ea-btn{height:32px;display:inline-flex;align-items:center}' +
    /* Strzałka jest jedyną informacją „to się rozwija”, a reguła o wyższej
       specyficzności schodziła w chipach kontekstowych do 8 px przy 60%
       krycia; rozmiar ustawia wspólna reguła niżej (§4). */
    /* Pas kompozytora bez własnej krawędzi i cienia: pole jest zadokowane pod
       kolumną rozmowy, a nagrywanie sygnalizuje obrys samego pola (§4). */
    '.ea-kompozytor{border-top:0;box-shadow:none}' +
    '.ea-kompozytor.nagrywa .ea-kompozytor-wnetrze{border-color:var(--dp-blad,#B23A34);' +
    ' box-shadow:0 0 0 3px var(--dp-blad-tlo,rgba(178,58,52,.15))}' +
    '.ea-chipy .odstep{flex:1}' +
    /* Pasek zostaje w układzie i jest tylko przezroczysty: `display:none` nie
       przyjmuje fokusu, więc pasek nie byłby osiągalny z klawiatury (§5). */
    /* Pasek Operatora i pasek modelu to jeden komponent w dwóch miejscach. */
    /* Odmiana cicha: bez obrysu i tła w spoczynku. */
    /* Decyzja Operatora 01.09: same ikony, etykieta w dymku. */
    '.ea-akcje-op{display:flex;gap:2px;justify-content:flex-end;margin-top:2px;' +
    ' opacity:0;transition:opacity .15s var(--ease,ease)}' +
    '.ea-akcja-op span{display:none}' +
    '.ea-wpis-operatora-otoczka:hover .ea-akcje-op,' +
    '.ea-wpis-operatora-otoczka:focus-within .ea-akcje-op{opacity:1}' +
    '.ea-akcja-op:focus-visible{outline:2px solid var(--dp-fokus);outline-offset:1px}' +
    '.ea-akcja-op{display:inline-flex;align-items:center;gap:4px;' +
    ' border:1px solid transparent;background:transparent;cursor:pointer;' +
    ' font-size:var(--dp-fs-2xs);font-weight:var(--dp-waga-srednia);color:var(--dp-tekst-2,var(--text-3));' +
    ' padding:0;width:28px;justify-content:center;border-radius:var(--dp-r-sm,8px);height:28px;line-height:1;' +
    /* Dwie reguły `:hover` stały tu jedna pod drugą, druga powtarzała połowę
       pierwszej — złączone w jedną i uzupełnione o przejście, żeby wzmocnienie
       po najechaniu nie było skokiem. */
    ' transition:border-color .15s var(--ease,ease),background-color .15s var(--ease,ease),color .15s var(--ease,ease)}' +
    '.ea-akcja-op:hover{border-color:transparent;background:var(--dp-powierzchnia-2,#F1F1F1);color:var(--text,#1A1A24)}' +
    /* Chipy nie czytały się jako kontrolki: cel wskaźnika ~19 px, rozmiar pisma
       poza skalą tokenów --dp-fs, chip kontekstowy bez obrysu i tła. Teraz skala
       tokenów, cel 26 px, obrys w spoczynku oraz stany najechania i otwartego
       menu (`aria-expanded`); fokus daje globalna reguła :focus-visible
       z eadmin.html (§6). */
    '.ea-chip{display:inline-flex;align-items:center;gap:5px;padding:0 10px;height:var(--dp-h-kontrolka-sm);border-radius:var(--dp-r-pigulka);' +
    ' border:1px solid var(--border,#E8E6E2);background:transparent;cursor:pointer;' +
    ' font-size:var(--dp-fs-xs);font-weight:var(--dp-waga-srednia);color:var(--text-2,#4A4A56);' +
    ' min-height:26px;max-width:210px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;' +
    /* Interlinia --dp-lh-naglowka (1,25), nie --dp-lh-bazowa (1,6): chip jest
       jednowierszowy i ma celowe `min-height:26px`. Przy 1,6 wiersz 12 px daje
       19,2 + 8 px dopełnienia = 27,2 px, więc minimum przestałoby decydować
       o wysokości chipa (§7). */
    ' line-height:var(--dp-lh-naglowka);transition:border-color .14s ease,background-color .14s ease,color .14s ease}' +
    '.ea-chip:hover{border-color:var(--gold,#B5A17C);background:var(--gold-ghost,#F7F5F0);color:var(--text,#1A1A24)}' +
    /* `text-overflow` na kontenerze elastycznym nic nie robi — skracanie siada
       na etykiecie, a ikona i strzałka nie kurczą się. */
    '.ea-chip>svg,.ea-chip .strzalka{flex:0 0 auto}' +
    '.ea-chip-tekst{min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}' +
    '.ea-chip b{font-weight:var(--dp-waga-mocna);color:inherit}' +
    '.ea-kompozytor-stopka .ea-chip{color:var(--text,#1A1A24)}' +
    '.ea-kompozytor-stopka .ea-spinacz svg,.ea-kompozytor-stopka .ea-mikrofon svg{color:var(--text-2,#4A4A56)}' +
    /* MIEJSCE 2: strzałka rozwijana — czytelna, w kolorze marki, obracana przy
       otwartym menu. Bez `flex-shrink:0` znikała pierwsza, gdy etykieta chipu
       dobijała do `max-width` i wchodziło wielokropkowanie. */
    '.ea-chip .strzalka{flex-shrink:0;margin-left:1px;line-height:1;opacity:.9;' +
    ' font-size:var(--dp-fs-2xs);color:var(--gold-dark,#8A7A58);' +
    ' transition:transform .15s ease}' +
    '.ea-chip[aria-expanded="true"] .strzalka{transform:rotate(180deg);opacity:1}' +
    '.ea-chip.uwaga{border-color:var(--gold,#B5A17C);color:var(--gold-dark,#8A7A58)}' +
    '.ea-chip.blysk{box-shadow:0 0 0 3px rgba(181,161,124,.35);transition:box-shadow .2s}' +
    '.ea-chip.kontekstowy{border-color:var(--border,#E8E6E2);background:var(--surface,#FAF9F7);' +
    ' color:var(--text,#1A1A24);font-weight:var(--dp-waga-mocna)}' +
    '.ea-chip.kontekstowy svg{color:var(--gold-dark,#8A7A58)}' +
    '.ea-chip.kontekstowy:hover{border-color:var(--gold,#B5A17C);background:var(--gold-ghost,#F7F5F0)}' +
    /* `.uwaga` stoi w arkuszu PRZED `.kontekstowy` i przy tej samej
       specyficzności (0-2-0) przegrywała kolejnością — chip adresata z
       niedomyślnym ustawieniem tracił złote wyróżnienie. Reguła łączona
       (0-3-0) rozstrzyga to jednoznacznie, niezależnie od kolejności. */
    '.ea-chip.kontekstowy.uwaga{border-color:var(--gold,#B5A17C);' +
    ' background:var(--gold-ghost,#F7F5F0);color:var(--gold-dark,#8A7A58)}' +
    /* Stan „menu tego chipu jest otwarte" — wspólny dla wszystkich wariantów.
       Specyficzność 0-2-0 jak `.kontekstowy`, ale reguła stoi PÓŹNIEJ, więc
       wygrywa kolejnością. */
    '.ea-chip[aria-expanded="true"]{border-color:var(--gold,#B5A17C);' +
    ' background:var(--gold-ghost,#F7F5F0);color:var(--gold-dark,#8A7A58)}' +
    /* Bez `max-width`: reguła `.ea-komp2 .ea-chip{max-width:150px}` stoi na
       końcu arkusza i przy równej specyficzności wygrałaby kolejnością. */
    /* „Dołącz” jest jedną z czterech ikon stopki, więc ma ich wygląd: 32×32,
       opis w `title`. Specyficzność 0-3-0 bije `.ea-kompozytor-stopka
       .ea-chip` (§8). */
    '.ea-kompozytor-stopka .ea-chip.ea-chip-dolacz{width:32px;height:32px;padding:0;justify-content:center;' +
    ' position:relative;overflow:visible;max-width:none;border-color:transparent;background:transparent;color:var(--text-3,#6E6E7A)}' +
    '.ea-kompozytor-stopka .ea-chip.ea-chip-dolacz:hover{border-color:transparent;background:var(--dp-powierzchnia-2,#F1F1F1);color:var(--text,#1A1A24)}' +
    '.ea-kompozytor-stopka .ea-chip.ea-chip-dolacz.uwaga,.ea-kompozytor-stopka .ea-chip.ea-chip-dolacz[aria-expanded="true"]{' +
    ' border-color:var(--gold,#B5A17C);color:var(--gold-dark,#8A7A58)}' +
    '.ea-chip-dolacz .etykieta,.ea-chip-dolacz .strzalka{display:none}' +
    '.ea-chip-dolacz .plus{display:inline-flex;line-height:0;color:inherit}' +
    '.ea-chip-dolacz .licznik{position:absolute;top:-5px;right:-5px}' +
    '.ea-chip-dolacz{gap:6px;font-weight:var(--dp-waga-mocna)}' +
    '.ea-chip-dolacz .plus{font-size:var(--dp-fs-base);line-height:1;font-weight:var(--dp-waga-mocna);' +
    ' color:inherit}' +   /* KROK 3 POPRAWKI: barwa jak sąsiednie ikony stopki; bursztyn tylko w stanie .uwaga */
    '.ea-chip-dolacz .etykieta{line-height:1}' +
    '.ea-chip-dolacz .licznik{display:inline-flex;align-items:center;justify-content:center;' +
    ' min-width:16px;height:16px;padding:0 4px;border-radius:var(--dp-r-pigulka);flex-shrink:0;' +
    ' background:var(--gold,#B5A17C);color:var(--forest,#12281C);' +
    ' font-size:var(--dp-fs-2xs);font-weight:var(--dp-waga-mocna);line-height:1}' +
    /* `display:inline-flex` wyżej zbiłoby domyślne [hidden]{display:none} z UA. */
    '.ea-chip-dolacz .licznik[hidden]{display:none}' +
    /* MIEJSCE 4 i 5: grot jest przyciskiem `.ea-btn` (ciemny), nie chipem, więc
       potrzebuje własnego stanu „menu otwarte" — reguła chipowa go nie łapie. */
    '.ea-grot[aria-expanded="true"]{border-color:var(--gold,#B5A17C);' +
    ' box-shadow:0 0 0 2px var(--gold-ghost,#F7F5F0)}' +
    '.ea-grot svg{transition:transform .15s ease}' +
    '.ea-grot[aria-expanded="true"] svg{transform:rotate(180deg)}' +
    '.ea-chip .znacznik-niedomyslny{width:6px;height:6px;border-radius:var(--dp-r-kolo);background:var(--gold-dark,#8A7A58);margin-left:2px;flex-shrink:0}' +
    /* KROK 3 PILOT, TYP 6 — MENU. Cień był mieszanką rgba(30,30,40,.18)
       ustawioną ręcznie; system ma trzy stopnie cienia i menu bierze
       najwyższy (--sh-3 → --dp-cien-3 po kroku 1), tak jak modal i popover
       modułu. Dzięki temu wszystkie trzy warstwy odrywają się od tła
       tak samo mocno, zamiast każda po swojemu. */
    '.ea-chip-menu{position:absolute;z-index:var(--dp-z-menu,200);min-width:240px;max-width:380px;max-height:380px;overflow:auto;' +
    ' background:var(--card,#FFFFFF);border:1px solid var(--border,#E8E6E2);border-radius:var(--dp-r-kontrolka);' +
    ' box-shadow:var(--sh-3);padding:5px;font-size:var(--dp-fs-xs)}' +
    '.ea-chip-menu .naglowek{padding:5px 9px;font-size:var(--dp-fs-2xs);text-transform:uppercase;letter-spacing:.06em;color:var(--text-4,#9A9AA2)}' +
    // P1-23 krok (3): pozycja menu jest od teraz <button role="menuitem">, więc
    // reguła musi zerować to, co przeglądarka daje przyciskowi z urzędu (tło,
    // ramkę, krój, szerokość dopasowaną do treści, wyśrodkowanie tekstu).
    '.ea-chip-menu .pozycja{display:flex;align-items:center;gap:8px;padding:6px 9px;border-radius:var(--dp-r-mikro);cursor:pointer;color:var(--text,#1A1A24);' +
    'width:100%;box-sizing:border-box;border:0;background:none;font:inherit;font-size:var(--dp-fs-xs);text-align:left;-webkit-appearance:none;appearance:none}' +
    '.ea-chip-menu .pozycja:hover{background:var(--gold-ghost,#F7F5F0)}' +
    '.ea-chip-menu .pozycja.nieaktywna{opacity:.45;cursor:not-allowed}' +
    '.ea-chip-menu .pozycja b{font-weight:var(--dp-waga-srednia)}' +
    '.ea-chip-menu .pozycja small{display:block;color:var(--text-4,#9A9AA2);font-size:var(--dp-fs-2xs)}' +
    '.ea-chip-menu .ptaszek{width:13px;text-align:center;color:var(--gold,#B5A17C)}' +
    '.ea-chip-menu .notka{padding:4px 9px 6px;font-size:var(--dp-fs-2xs);color:var(--gold-dark,#8A7A58);line-height:var(--dp-lh-naglowka)}' +
    /* MIEJSCE 4 i 5: przełącznik segmentowy paneli w menu ⋯ (makieta 04-ux.md).
       Cztery panele wykluczają się nawzajem, więc segment z widocznym stanem
       zastępuje cztery bezstanowe wiersze listy. `flex-wrap` na wypadek wąskiego
       menu w panelu duo. */
    '.ea-chip-menu .segment{display:flex;flex-wrap:wrap;gap:4px;padding:2px 9px 7px}' +
    '.ea-chip-menu .segment button{flex:1 1 auto;min-width:70px;cursor:pointer;' +
    ' border:1px solid var(--border,#E8E6E2);background:var(--surface,#FAF9F7);' +
    ' border-radius:var(--dp-r-kontrolka);padding:6px 8px;line-height:1;' +
    ' font:var(--dp-waga-mocna) var(--dp-fs-2xs)/var(--dp-lh-ciasna) var(--ff);color:var(--text-2,#4A4A56);' +
    ' -webkit-appearance:none;appearance:none;' +
    ' transition:border-color .14s ease,background-color .14s ease,color .14s ease}' +
    '.ea-chip-menu .segment button:hover:not(:disabled){border-color:var(--gold,#B5A17C);' +
    ' background:var(--gold-ghost,#F7F5F0);color:var(--gold-dark,#8A7A58)}' +
    /* Wybór w segmencie niósł się samą barwą: cztery panele wykluczają się,
       a włączony poznawało się wyłącznie po bursztynowym tle. `aria-pressed`
       obsługiwało czytnik ekranu, ale nie oko przy zaburzeniu widzenia barw,
       więc drugim nośnikiem jest ptaszek przed etykietą — ten sam znak co
       w chipie filtra Czynności (§9). */
    '.ea-chip-menu .segment button[aria-pressed="true"]{background:var(--dp-akcent);' +
    ' border-color:var(--dp-akcent-tekst);color:var(--dp-tekst-na-akcencie)}' +
    '.ea-chip-menu .segment button[aria-pressed="true"]::before{content:"\\2713";' +
    ' margin-right:4px;line-height:1}' +
    '.ea-chip-menu .segment button:disabled{opacity:.45;cursor:not-allowed}' +
    '.ea-chip-menu hr{border:0;border-top:1px solid var(--border-subtle,#EDEDEB);margin:4px 2px}' +
    '.ea-chip-menu .wiersz-input{display:flex;gap:5px;padding:5px 8px}' +
    '.ea-chip-menu .wiersz-input input{flex:1;min-width:0;font-size:var(--dp-fs-xs);padding:4px 7px;border-radius:var(--dp-r-mikro);' +
    ' border:1px solid var(--border,#E8E6E2);background:transparent;color:var(--text,#1A1A24)}' +
    '.ea-chip-menu .dodatkowy{display:flex;align-items:center;gap:6px;padding:3px 9px;font-size:var(--dp-fs-2xs)}' +
    '.ea-chip-menu .dodatkowy code{flex:1;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}' +
    '.ea-chip-menu .dodatkowy button{border:none;background:none;cursor:pointer;color:var(--red,#A04040);font-size:var(--dp-fs-sm);line-height:1}' +
    '.ea-chip-menu .drzewo{max-height:200px;overflow:auto;border-top:1px solid var(--border-subtle,#EDEDEB);margin-top:3px}' +
    '.ea-chip-menu .drzewo .ea-drzewo-naglowek{display:flex;align-items:center;gap:6px;padding:5px 8px;font-size:var(--dp-fs-2xs)}' +
    '.ea-chip-menu .drzewo .ea-drzewo-naglowek code{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}' +
    '.ea-chip-menu .drzewo .ea-drzewo-naglowek button{border:1px solid var(--border,#E8E6E2);background:none;' +
    ' border-radius:var(--dp-r-mikro);cursor:pointer;padding:2px 7px;display:inline-flex;align-items:center;gap:4px;font-size:var(--dp-fs-2xs);color:inherit}' +
    '.ea-chip-menu .drzewo .ea-wpis{display:flex;align-items:center;gap:7px;width:100%;text-align:left;' +
    ' border:none;background:none;cursor:pointer;padding:4px 10px;font-size:var(--dp-fs-2xs);color:var(--text,#1A1A24);border-radius:var(--dp-r-mikro)}' +
    '.ea-chip-menu .drzewo .ea-wpis:hover{background:var(--gold-ghost,#F7F5F0)}' +
    '.ea-chip-menu .drzewo .ea-wpis.plik{cursor:default;opacity:.62}' +
    '.ea-chip-menu .drzewo .ea-wpis .rozm{margin-left:auto;font-size:var(--dp-fs-2xs);color:var(--text-4,#9A9AA2)}' +

    /* Tryb omijający pytania o zgody wyglądał tak samo jak domyślny, bo klasy
       `zloty` nie było w żadnym arkuszu; przy `powloka:true` oznacza on konto
       ubuntu z sudo bez bramki, więc brak wyróżnienia był wadą zaufania.
       Reguły stoją po `.ea-chip.kontekstowy` i wygrywają kolejnością, wariant
       `:hover` musi być osobny (§10). */
    '.ea-chip.zloty{border-color:var(--dp-blad-fg,var(--red,#B23A34));' +
    ' color:var(--dp-blad-fg,var(--red,#B23A34));font-weight:var(--dp-waga-mocna)}' +
    '.ea-chip.zloty:hover{border-color:var(--dp-blad-fg,var(--red,#B23A34));' +
    ' color:var(--dp-blad-fg,var(--red,#B23A34));background:transparent}' +
    '.ea-chip.kontekstowy.zloty{border-color:var(--dp-blad-fg,var(--red,#B23A34))}' +

    /* P1-24: stan pusty karty wymienia ODZIEDZICZONE środowisko. */
    '.ea-pusty-srodowisko{font-size:var(--dp-fs-xs);line-height:var(--dp-lh-luzna);color:var(--text-3,#6E6E7A);' +
    ' background:var(--surface,#FAF9F7);border:1px solid var(--border,#E8E6E2);' +
    ' border-radius:var(--dp-r-kontrolka);padding:10px 14px;margin:0 0 10px;text-align:left}' +
    '.ea-pusty-srodowisko code{font-family:var(--ff-m);font-size:var(--dp-fs-2xs);word-break:break-all}' +
    '.ea-pusty-srodowisko b.ostrzega{color:var(--dp-blad-fg,var(--red,#B23A34))}' +
    '.ea-pusty-zmien{border:1px solid var(--border,#E8E6E2);background:none;cursor:pointer;' +
    ' border-radius:var(--dp-r-pigulka);padding:1px 9px;font:inherit;font-size:var(--dp-fs-2xs);color:var(--text-2,#4A4A56)}' +
    '.ea-pusty-zmien:hover{border-color:var(--gold,#B5A17C);color:var(--gold-dark,#8A7A58)}' +
    '.ea-pusty-ostrzezenie{font-size:var(--dp-fs-2xs);line-height:var(--dp-lh-bazowa);text-align:left;margin:0 0 10px;' +
    ' padding:9px 14px;border-radius:var(--dp-r-kontrolka);color:var(--dp-blad-fg,var(--red,#B23A34));' +
    ' border:1px solid var(--dp-blad-fg,var(--red,#B23A34))}' +
    '.ea-pusty-ostrzezenie code{font-family:var(--ff-m);font-size:var(--dp-fs-2xs)}' +

    /* P1-19: komunikat gałęzi jest wieloakapitowy — pigułka o promieniu 99px
       nadaje się do jednego zdania, nie do pięciu. */
    '.ea-wpis-info.dlugi{white-space:pre-wrap;text-align:left;border-radius:var(--dp-r-kontrolka);' +
    ' padding:9px 14px;font-weight:var(--dp-waga-srednia);line-height:var(--dp-lh-bazowa);max-width:min(620px,94%)}' +

    /* P1-20: wskaźnik kolejki bywa teraz JEDYNĄ drogą wysłania zaparkowanej
       wiadomości na wolnej karcie, więc musi wyglądać na klikalny. */
    '.ea-kolejka-wskaznik.klikalny{cursor:pointer;text-decoration:underline dotted;' +
    ' text-underline-offset:3px}' +
    '.ea-kolejka-wskaznik.klikalny:hover{color:var(--gold,#B5A17C)}' +

 /* P1-21: kropka biegu w pasku kart jest teraz przyciskiem „zatrzymaj"
       Przeglądarka daje <button> własne tło, ramkę, krój i wyrównanie — trzeba je
       wyzerować, żeby wyglądał identycznie jak dotychczasowy <span>. Na hover
       i fokusie urasta i pokazuje kwadrat stopu. */
    '.ea-karta button.kropka-sesji{border:0;padding:0;margin:0;font:inherit;' +
    ' -webkit-appearance:none;appearance:none;cursor:pointer;display:inline-flex;' +
    ' align-items:center;justify-content:center;flex-shrink:0;' +
    ' transition:width .12s var(--ease,ease),height .12s var(--ease,ease)}' +
    '.ea-karta button.kropka-sesji.bieg::after{content:"";display:none;width:5px;height:5px;' +
    ' border-radius:var(--dp-r-mikro);background:var(--text-inv,#fff)}' +
    '.ea-karta button.kropka-sesji.bieg:hover,.ea-karta button.kropka-sesji.bieg:focus-visible{' +
    ' width:15px!important;height:15px!important;' +
    ' background:var(--dp-blad-fg,var(--red,#B23A34))!important;' +
    ' box-shadow:0 0 0 2px rgba(178,58,52,.25)!important;animation:none!important;opacity:1!important}' +
    '.ea-karta button.kropka-sesji.bieg:hover::after,' +
    '.ea-karta button.kropka-sesji.bieg:focus-visible::after{display:block}' +

    /* Panel duo jest kolumną flex, a treść ma własne przewijanie i minimum
       wysokości 0 — to ona się kurczy, więc kompozytor wymaga `flex-shrink:0`,
       inaczej przy długiej rozmowie zostałby ściśnięty do zera. Panel bywa
       wąski (min. 380px), więc oba rzędy zawijają (§11). */
    '.ea-komp2{flex-shrink:0;padding:6px 10px 10px;background:var(--bg,#FFFFFF);' +
    ' border-top:1px solid var(--border,#E8E6E2)}' +
    '.ea-komp2-wnetrze{background:var(--card,#FFFFFF);border:1px solid var(--border,#E8E6E2);' +
    ' border-radius:var(--dp-r-karta);padding:6px 8px 8px}' +
    '.ea-komp2-wnetrze:focus-within{border-color:var(--gold,#B5A17C);' +
    ' box-shadow:0 0 0 3px var(--gold-ghost,#F7F5F0)}' +
    '.ea-komp2 .ea-chipy{padding:2px 0 4px}' +
    '.ea-komp2 textarea{width:100%;box-sizing:border-box;border:none;background:none;resize:none;' +
    ' font:inherit;font-size:var(--dp-fs-base);line-height:var(--dp-lh-bazowa);color:var(--text,#1A1A24);' +
    ' min-height:40px;max-height:180px;padding:2px 2px 4px;outline:none}' +
    '.ea-komp2 .ea-kompozytor-stopka{display:flex;align-items:center;gap:8px;' +
    ' margin-top:6px;flex-wrap:wrap}' +
    '.ea-komp2 .ea-kompozytor-stopka .prawa{margin-left:auto;display:flex;gap:6px;' +
    ' align-items:center;flex-wrap:wrap;justify-content:flex-end}' +
    '.ea-komp2 .ea-btn{height:30px;font-size:var(--dp-fs-2xs);padding:0 10px}' +
    '.ea-komp2 .ea-chip{max-width:150px}' +
    '.ea-komp2 .ea-chip.ea-chip-model{max-width:230px}' +   /* POPRAWKA UI 01.09: pełna etykieta „model · wysiłek” także w panelu duo */
    '.ea-komp2-kolejka.klikalny{cursor:pointer;text-decoration:underline dotted}' +
    '.ea-komp2.bez-karty .ea-komp2-wnetrze{opacity:.55}' +
    '.ea-komp2.bez-karty textarea{cursor:not-allowed}' +
    '.ea-komp2-kolejka{font-size:var(--dp-fs-2xs);color:var(--gold-dark,#8A7A58);font-weight:var(--dp-waga-mocna);' +
    ' padding:2px 2px 0}' +
    /* Wskaźnik biegu WŁASNY dla panelu — bieg drugiej karty nie ma nic
       wspólnego z paskiem stanu karty aktywnej i musi być widoczny tutaj. */
    '.ea-komp2-bieg{display:none;align-items:center;gap:6px;font-size:var(--dp-fs-2xs);' +
    ' color:var(--gold-dark,#8A7A58);font-weight:var(--dp-waga-mocna);padding:2px 2px 0}' +
    '.ea-komp2-bieg.trwa{display:flex}' +
    '.ea-komp2-bieg .pulsar{width:6px;height:6px;border-radius:var(--dp-r-kolo);' +
    ' background:var(--gold,#B5A17C);animation:eaKomp2Puls 1.1s infinite}' +
    '@keyframes eaKomp2Puls{0%,100%{opacity:1}50%{opacity:.3}}';
  document.head.appendChild(css);

 // menu (jedno naraz)
  var otwarteMenu = null;
  var kotwicaMenu = null;
  function zamknijMenu() {
    if (!otwarteMenu) return;
    // P1-23 krok (3): powrót fokusa na chip, z którego menu otwarto. Bez tego
    // fokus po zamknięciu menu lądował na <body> i Operator zaczynał Tabowanie
    // od początku dokumentu. Nie wyrywamy fokusa, jeśli zdążył trafić gdzie
    // indziej niż do zamykanego menu.
    var akt = document.activeElement;
    var wracamy = kotwicaMenu && (!akt || akt === document.body || otwarteMenu.contains(akt));
    otwarteMenu.remove(); otwarteMenu = null;
    // MIEJSCE 2: stan „rozwinięty" zdejmujemy ZAWSZE, także gdy kotwica zdążyła
    // wypaść z dokumentu — inaczej chip odbudowany w tym samym miejscu (panel
    // duo) zostałby z podświetleniem menu, którego już nie ma.
    if (kotwicaMenu) {
      try { kotwicaMenu.setAttribute('aria-expanded', 'false'); } catch(e){ window.__danacoUsterka && window.__danacoUsterka(e, 'eadmin-kompozytor.js:382'); }
    }
    if (wracamy && document.contains(kotwicaMenu)) {
      try { kotwicaMenu.focus(); } catch (e) { /* chip zniknął z DOM */ }
    }
    kotwicaMenu = null;
  }

  // P1-23 krok (3): opis semantyczny zbudowanego menu.
  function pozycjeMenu(m) {
    return Array.prototype.slice.call(
      m.querySelectorAll('[role="menuitem"],[role="menuitemcheckbox"]')
    ).filter(function (n) {
      return n.getAttribute('aria-disabled') !== 'true' && n.getClientRects().length;
    });
  }
  function opiszMenu(m) {
    // Menu z polem tekstowym (filtr skilli, dodanie katalogu dodatkowego) NIE może
    // dostać role="menu": czytnik ekranu przechodzi wtedy w tryb aplikacji i nie
    // wpuszcza znaków do pola. Takie okno jest opisane jako dialog.
    var maPole = !!m.querySelector('input, textarea');
    m.setAttribute('role', maPole ? 'dialog' : 'menu');
    m.setAttribute('aria-label', 'Ustawienia sesji');
    Array.prototype.forEach.call(m.children, function (n) {
      if (n.getAttribute('role')) return;
      if (n.tagName === 'HR') n.setAttribute('role', 'separator');
      else if (n.classList.contains('naglowek') || n.classList.contains('notka')) {
        n.setAttribute('role', 'presentation');
      } else if (n.querySelector('[role="menuitem"],[role="menuitemcheckbox"]')) {
        n.setAttribute('role', 'group');   // kontener listy (np. przefiltrowane skille)
      }
    });
  }
  function klawiszeMenu(e) {
    var m = otwarteMenu;
    if (!m) return;
    if (e.key === 'Tab') { e.preventDefault(); zamknijMenu(); return; }
    if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp'
        && e.key !== 'Home' && e.key !== 'End') return;
    var poz = pozycjeMenu(m);
    if (!poz.length) return;
    e.preventDefault();
    var i = poz.indexOf(document.activeElement);
    var cel;
    if (e.key === 'Home') cel = 0;
    else if (e.key === 'End') cel = poz.length - 1;
    else if (i < 0) cel = (e.key === 'ArrowDown' ? 0 : poz.length - 1);
    else cel = (i + (e.key === 'ArrowDown' ? 1 : -1) + poz.length) % poz.length;
    poz[cel].focus();
  }
  document.addEventListener('click', function (e) {
    if (otwarteMenu && !otwarteMenu.contains(e.target)) zamknijMenu();
  }, true);
  document.addEventListener('keydown', function (e) { if (e.key === 'Escape') zamknijMenu(); });

  function otworzMenu(kotwica, zbuduj) {
    zamknijMenu();
    var m = document.createElement('div');
    m.className = 'ea-chip-menu';
    m.addEventListener('keydown', klawiszeMenu);
    zbuduj(m);
    document.body.appendChild(m);
    opiszMenu(m);
    var r = kotwica.getBoundingClientRect();
    var wys = m.offsetHeight;
    m.style.left = Math.max(6, Math.min(r.left, window.innerWidth - m.offsetWidth - 8)) + 'px';
    m.style.top = (r.top - wys - 6 > 6 ? r.top - wys - 6 : r.bottom + 6) + 'px';
    otwarteMenu = m;
    kotwicaMenu = kotwica;
    // MIEJSCE 2: chip ma się ZACHOWYWAĆ jak kontrolka, nie tylko tak wyglądać.
    // aria-expanded jest jednocześnie zaczepem dla stylu (podświetlenie chipu
    // i obrót strzałki) i informacją dla czytnika ekranu.
    try { kotwica.setAttribute('aria-expanded', 'true'); } catch(e){ window.__danacoUsterka && window.__danacoUsterka(e, 'eadmin-kompozytor.js:454'); }
    // Fokus na pierwszej pozycji. Menu z własnym polem wyszukiwania samo ustawia
    // fokus na tym polu (setTimeout w budowie menu skilli) i wygrywa — to jest
    // zachowanie pożądane, bo w takim menu pierwszą czynnością jest pisanie.
    var poz = pozycjeMenu(m);
    if (poz.length) { try { poz[0].focus(); } catch (e) { /* menu zdjęte z DOM */ } }
  }

  function pozycja(m, opcje) {
    // P1-23 krok (3): pozycja menu była <div> — nieosiągalna z klawiatury i
    // niewidoczna dla czytnika ekranu (pomiar audytu: role="menuitem" — zero
    // wystąpień w całym module). Teraz przycisk z rolą menu.
    var d = document.createElement('button');
    d.type = 'button';
    d.tabIndex = -1;                       // fokusem w menu rządzą strzałki, nie Tab
    d.className = 'pozycja' + (opcje.nieaktywna ? ' nieaktywna' : '');
    // Pozycja z ptaszkiem to przełącznik (skille, narzędzia, tryb) — dla czytnika
    // ekranu to menuitemcheckbox, inaczej stan zaznaczenia nie jest w ogóle ogłaszany.
    if (typeof opcje.zaznaczona !== 'undefined') {
      d.setAttribute('role', 'menuitemcheckbox');
      d.setAttribute('aria-checked', opcje.zaznaczona ? 'true' : 'false');
    } else {
      d.setAttribute('role', 'menuitem');
    }
    // aria-disabled, a NIE atrybut `disabled`: pozycja nieaktywna ma pozostać
    // wyliczalna i czytelna (Operator ma wiedzieć, że opcja istnieje).
    if (opcje.nieaktywna) d.setAttribute('aria-disabled', 'true');
    var pt = document.createElement('span');
    pt.className = 'ptaszek';
    pt.textContent = opcje.zaznaczona ? '✓' : '';
    d.appendChild(pt);
    var tresc = document.createElement('span');
    tresc.style.flex = '1';
    var b = document.createElement('b');
    b.style.fontWeight = '500';
    b.textContent = opcje.tytul;
    tresc.appendChild(b);
    if (opcje.opis) {
      var sm = document.createElement('small');
      sm.textContent = opcje.opis;
      tresc.appendChild(sm);
    }
    d.appendChild(tresc);
    if (!opcje.nieaktywna && opcje.klik) {
      d.addEventListener('click', function () {
        if (!opcje.zostawMenu) zamknijMenu();
        opcje.klik();
      });
    }
    m.appendChild(d);
    return d;
  }
  function naglowek(m, t) {
    var n = document.createElement('div');
    n.className = 'naglowek'; n.textContent = t; m.appendChild(n);
  }
  function separator(m) { m.appendChild(document.createElement('hr')); }
  function notka(m, t) {
    var n = document.createElement('div');
    n.className = 'notka'; n.textContent = t; m.appendChild(n);
  }

 // chip fabryka
  function chip(ikona, budujMenu) {
    var b = document.createElement('button');
    b.type = 'button';
    b.className = 'ea-chip';
    // MIEJSCE 2: bez tej pary atrybutów chip był dla technologii wspomagających
    // zwykłym przyciskiem bez zapowiedzi menu, a dla arkusza — bez stanu
    // „otwarty". `aria-expanded` przestawia otworzMenu/zamknijMenu.
    b.setAttribute('aria-haspopup', 'menu');
    b.setAttribute('aria-expanded', 'false');
    b.innerHTML = ikona + '<b class="ea-chip-tekst"></b><span class="strzalka">▾</span>';
    b.addEventListener('click', function (e) {
      e.stopPropagation();
      otworzMenu(b, budujMenu);
    });
    return b;
  }
  function ustawTekst(c, t, title) {
    c.querySelector('.ea-chip-tekst').textContent = t;
    if (title) c.title = title;
  }
  function blysk(c) {
    c.classList.add('blysk');
    setTimeout(function () { c.classList.remove('blysk'); }, 1200);
  }

  var IK_SERWER = '<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="2" y="3" width="20" height="7" rx="2"/><rect x="2" y="14" width="20" height="7" rx="2"/><path d="M6 6.5h.01M6 17.5h.01"/></svg>';
  var IK_KATALOG = '<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/></svg>';
  var IK_TARCZA = '<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M12 2l8 4v6c0 5-3.5 8.5-8 10-4.5-1.5-8-5-8-10V6l8-4z"/></svg>';
  var IK_MODEL = '<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 3"/></svg>';

  var PUSTE_OKNO = { katalog: null, sesja: null,
    uprawnienia: { zapis: false, powloka: false, serwery_ssh: false, dodatkowe_katalogi: [] } };

  /* Fabryka kompozytora: jedno wywołanie = jeden komplet chipów i jedno pole,
     związane z jedną kartą. `opcje.id` to id_rozmowy karty (`null` = karta
     aktywna), a `opcje.kontener` decyduje, czy budujemy własną powłokę, czy
     podpinamy się pod powłokę z eadmin.html (§12). */
  function utworzKompozytor(opcje) {
    opcje = opcje || {};
    var ID_KARTY = opcje.id || null;
    var WTORNY = !!opcje.kontener;

    /* Fasada karty z eadmin.js. Świadomie pobierana PRZY KAŻDYM UŻYCIU, a nie
       zapamiętywana: dla ID_KARTY === null musi za każdym razem rozstrzygnąć,
       która karta jest teraz aktywna. */
    function KARTA() {
      var h = HOOK();
      if (!h || typeof h.karta !== 'function') return null;
      return h.karta(ID_KARTY);
    }
    /* Zapasowa ścieżka na wypadek starszego eadmin.js bez fasady `karta` —
       wtedy panel główny działa jak dotąd, a wtórny po prostu nie powstaje. */
    function stanOkna() {
      var k = KARTA();
      if (k) return k.okno();
      var h = HOOK();
      if (h && h.biezaceOkno) return h.biezaceOkno();
      return JSON.parse(JSON.stringify(PUSTE_OKNO));
    }

 // ŚRODOWISKO PRACY
    /* Wybór środowisk należy do KARTY tego panelu, nie do okna: w podwójnym
       czacie każdy panel ma własną listę. Starsza fasada `karta(id)` może tych
       metod nie znać — wtedy obowiązuje dawny wybór wspólny z localStorage. */
    function srodowiskaKarty() {
      var k = KARTA();
      if (k && typeof k.srodowiska === 'function') return k.srodowiska();
      return wybraneSrodowiska();
    }
    function zapiszSrodowiskaKarty(lista) {
      var k = KARTA();
      if (k && typeof k.ustawSrodowiska === 'function') { k.ustawSrodowiska(lista); return; }
      zapiszWybrane(lista);
    }
    var chipSrod = chip(IK_SERWER, function budowaMenuSrod(m) {
      naglowek(m, 'Środowiska pracy modelu (✓ = model ma dostęp)');
      var wyb = srodowiskaKarty();
      srodowiska.forEach(function (s) {
        var lokalne = s.id === 'danaco-system';
        pozycja(m, {
          tytul: s.nazwa + (s.wirtualne ? ' · wirtualne' : ''),
          opis: lokalne
            ? (s.opis || '') + ' — zawsze dostępne'
            : (s.opis || '') + (!s.dostepne && s.powod ? ' — ' + s.powod : ''),
          zaznaczona: lokalne || wyb.indexOf(s.id) >= 0,
          nieaktywna: !s.dostepne,
          zostawMenu: true,
          klik: function () {
            if (lokalne) return;                    // lokalne zawsze zaznaczone
            var i = wyb.indexOf(s.id);
            if (i >= 0) wyb.splice(i, 1); else wyb.push(s.id);
            zapiszSrodowiskaKarty(wyb);
            odswiezChipSrod();
            // Zmiana idzie do karty, ale drugi pasek chipów też czyta stan kart
            // — zdarzenie każe mu się przerysować.
            try {
              document.dispatchEvent(new CustomEvent('ea:stan-zmieniony',
                { detail: { plakietki: false, id: null } }));
            } catch (e2) { /* stare przeglądarki */ }
            otworzMenu(chipSrod, budowaMenuSrod);   // przerysuj fajki
          }
        });
      });
      if (bladOvh) { separator(m); notka(m, '⚠ ' + bladOvh); }
      separator(m);
      pozycja(m, {
        tytul: 'Odśwież listę maszyn z OVH',
        opis: 'pobiera maszyny z API OVH (chwilę trwa)',
        klik: function () { pobierzSrodowiska(true); }
      });
    });
    function odswiezChipSrod() {
      var wyb = srodowiskaKarty();
      if (srodowiska.length) {
        // wpisy, które zniknęły albo straciły dostępność — wypadają z wyboru
        var znane = {};
        srodowiska.forEach(function (s) { if (s.dostepne) znane[s.id] = s; });
        var czyste = wyb.filter(function (id) { return !!znane[id]; });
        if (czyste.length !== wyb.length) { wyb = czyste; zapiszSrodowiskaKarty(wyb); }
      }
      var etyk = 'danaco-system';
      if (wyb.length === 1) {
        etyk = 'danaco-system +1';
        srodowiska.forEach(function (s) { if (s.id === wyb[0]) etyk = s.nazwa; });
      } else if (wyb.length > 1) {
        etyk = 'danaco-system +' + wyb.length;
      }
      ustawTekst(chipSrod, etyk,
        'Środowiska z dostępem dla modelu (danaco-system zawsze + zaznaczone)');
      chipSrod.classList.toggle('uwaga', wyb.length > 0);
    }
    function pobierzSrodowiska(odswiez) {
      fetch('/api/eadmin/srodowiska' + (odswiez ? '?odswiez=1' : ''), { cache: 'no-store' })
        .then(odpJSON)
        .then(function (d) {
          if (d && d.ok) { srodowiska = d.srodowiska || []; bladOvh = d.blad_ovh || null; }
          odswiezChipSrod();
        })
        .catch(function () { odswiezChipSrod(); });
    }

 // KATALOG / PROJEKT: modalny eksplorator (jak Eksplorator Windows)
    // Stan eksploratora jest WSPÓLNY dla obu paneli (zmienne modułowe wyżej):
    // to okno modalne na całą stronę, więc otwarcie go z prawego panelu musi
    // zamknąć to otwarte z lewego, a nie postawić drugi scrim na pierwszym.
    function zamknijEksplorator() {
      // P1-23 krok (4): zwolnienie pułapki fokusu MUSI iść przed usunięciem okna —
      // zwalniacz oddaje fokus na chip, a robi to tylko wtedy, gdy fokus jest
      // jeszcze w oknie (po `remove()` byłby już na <body> i warunek by nie zadziałał).
      if (eksploratorZwolnij) { try { eksploratorZwolnij(); } catch(e){ window.__danacoUsterka && window.__danacoUsterka(e, 'eadmin-kompozytor.js:666'); } eksploratorZwolnij = null; }
      // P2-30: zdjecie nasluchu Escape nalezy do ZAMKNIECIA, nie do jednej z jego
      // przyczyn. Dawniej removeEventListener stal wewnatrz samego handlera Escape,
      // wiec zamkniecie przyciskiem albo klikiem w tlo zostawialo nasluch na stale.
      if (eksploratorEsc) { document.removeEventListener('keydown', eksploratorEsc); eksploratorEsc = null; }
      if (eksploratorEl) { eksploratorEl.remove(); eksploratorEl = null; }
    }
    function otworzEksplorator() {
      zamknijMenu(); zamknijEksplorator();
      var h = HOOK();
      var k = KARTA();
      var st = stanOkna();
      var wybrana = st.katalog || '/danaco-server/danaco-projects';

      var tlo = document.createElement('div');
      tlo.style.cssText = 'position:fixed;inset:0;z-index:var(--dp-z-scrim,300);background:rgba(20,22,30,.45);'
        + 'display:flex;align-items:center;justify-content:center';
      tlo.addEventListener('click', function (e) { if (e.target === tlo) zamknijEksplorator(); });
      var okno = document.createElement('div');
      okno.style.cssText = 'width:min(760px,94vw);height:min(540px,88vh);background:var(--card,#FFFFFF);'
        + 'border-radius:var(--dp-r-karta);box-shadow:0 18px 60px rgba(0,0,0,.35);display:flex;flex-direction:column;'
        + 'overflow:hidden;font-size:var(--dp-fs-sm);color:var(--text,#1A1A24)';
      // P1-23 krok (4): eksplorator katalogów to najczęściej otwierane okno modalne
      // modułu (wybór katalogu roboczego jest pierwszą czynnością każdej karty),
      // a nie miał ani roli, ani pułapki fokusu.
      okno.setAttribute('role', 'dialog');
      okno.setAttribute('aria-modal', 'true');
      okno.setAttribute('aria-labelledby', 'ea-eks-tytul');
      tlo.appendChild(okno);

      // pasek tytułu
      var naglowekEl = document.createElement('div');
      naglowekEl.style.cssText = 'display:flex;align-items:center;gap:10px;padding:10px 14px;'
        + 'border-bottom:1px solid var(--border-subtle,#EDEDEB);font-weight:var(--dp-waga-mocna)';
      naglowekEl.innerHTML = IK_KATALOG + '<span id="ea-eks-tytul">Wybierz katalog roboczy (projekt)</span>';
      var zamk = document.createElement('button');
      zamk.type = 'button';
      zamk.setAttribute('aria-label', 'Zamknij wybór katalogu');
      zamk.innerHTML = '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6.5 6.5 17.5 17.5"/><path d="M17.5 6.5 6.5 17.5"/></svg>';
      zamk.style.cssText = 'margin-left:auto;border:none;background:none;cursor:pointer;font-size:var(--dp-fs-base);color:var(--text-3,#6E6E7A)';
      zamk.addEventListener('click', zamknijEksplorator);
      naglowekEl.appendChild(zamk);
      okno.appendChild(naglowekEl);

      // pasek ścieżki (breadcrumb + pole)
      var pasek = document.createElement('div');
      pasek.style.cssText = 'display:flex;align-items:center;gap:6px;padding:8px 14px;'
        + 'border-bottom:1px solid var(--border-subtle,#EDEDEB)';
      var wGore = document.createElement('button');
      wGore.innerHTML = '↑';
      wGore.title = 'Katalog nadrzędny';
      wGore.style.cssText = 'border:1px solid var(--border,#E8E6E2);background:none;border-radius:var(--dp-r-mikro);'
        + 'cursor:pointer;padding:3px 10px;font-size:var(--dp-fs-sm)';
      var poleSciezki = document.createElement('input');
      poleSciezki.style.cssText = 'flex:1;min-width:0;font-family:var(--ff-m);font-size:var(--dp-fs-xs);'
        + 'padding:5px 9px;border:1px solid var(--border,#E8E6E2);border-radius:var(--dp-r-mikro);background:transparent;color:inherit';
      poleSciezki.spellcheck = false;
      pasek.appendChild(wGore); pasek.appendChild(poleSciezki);
      okno.appendChild(pasek);

      // korpus: skróty po lewej + lista folderów
      var korpus = document.createElement('div');
      korpus.style.cssText = 'flex:1;display:flex;min-height:0';
      var skroty = document.createElement('div');
      skroty.style.cssText = 'width:170px;flex-shrink:0;border-right:1px solid var(--border-subtle,#EDEDEB);'
        + 'padding:10px 6px;overflow:auto';
      var lista = document.createElement('div');
      lista.style.cssText = 'flex:1;overflow:auto;padding:6px';
      korpus.appendChild(skroty); korpus.appendChild(lista);
      okno.appendChild(korpus);

      // stopka
      var stopka = document.createElement('div');
      stopka.style.cssText = 'display:flex;align-items:center;gap:8px;padding:10px 14px;'
        + 'border-top:1px solid var(--border-subtle,#EDEDEB)';
      var wybranaEl = document.createElement('code');
      wybranaEl.style.cssText = 'flex:1;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-size:var(--dp-fs-xs)';
      var anuluj = document.createElement('button');
      anuluj.className = 'ea-btn ghost';
      anuluj.textContent = 'Anuluj';
      anuluj.addEventListener('click', zamknijEksplorator);
      var ustaw = document.createElement('button');
      ustaw.className = 'ea-btn';
      ustaw.textContent = 'Ustaw katalog';
      ustaw.addEventListener('click', function () {
        // Katalog ustawiamy na KARCIE TEGO panelu, nie na aktywnej — w podwójnym
        // czacie prawy panel obsługuje kartę, która na ekranie aktywna nie jest.
        if (k && poleSciezki.value.trim()) k.ustawKatalog(poleSciezki.value.trim());
        else if (h && poleSciezki.value.trim()) h.ustawKatalog(poleSciezki.value.trim());
        zamknijEksplorator();
      });
      stopka.appendChild(wybranaEl); stopka.appendChild(anuluj); stopka.appendChild(ustaw);
      okno.appendChild(stopka);

      var nadrzedny = null;
      function pokaz(sciezka) {
        poleSciezki.value = sciezka;
        wybranaEl.textContent = sciezka;
        lista.innerHTML = '<div style="padding:12px;color:var(--text-4,#9A9AA2)">Wczytywanie…</div>';
        fetch('/api/eadmin/drzewo?sciezka=' + encodeURIComponent(sciezka), { cache: 'no-store' })
          .then(odpJSON)
          .then(function (d) {
            if (!d.ok) {
              lista.innerHTML = '<div style="padding:12px;color:var(--red,#A04040)"></div>';
              lista.firstChild.textContent = d.blad || 'Błąd';
              return;
            }
            nadrzedny = d.nadrzedny || null;
            poleSciezki.value = d.sciezka;
            wybranaEl.textContent = d.sciezka;
            lista.innerHTML = '';
            var foldery = (d.pozycje || []).filter(function (x) { return x.typ === 'katalog'; });
            if (!foldery.length) {
              lista.innerHTML = '<div style="padding:12px;color:var(--text-4,#9A9AA2)">brak podkatalogów</div>';
            }
            foldery.forEach(function (poz) {
              var w = document.createElement('button');
              w.type = 'button';
              w.style.cssText = 'display:flex;align-items:center;gap:9px;width:100%;text-align:left;'
                + 'border:none;background:none;cursor:pointer;padding:7px 10px;border-radius:var(--dp-r-mikro);'
                + 'font-size:var(--dp-fs-xs);color:inherit';
              w.innerHTML = '<span style="color:var(--gold,#B5A17C)">' + IK_KATALOG + '</span>';
              var nz = document.createElement('span'); nz.textContent = poz.nazwa;
              w.appendChild(nz);
              w.addEventListener('mouseenter', function () { w.style.background = 'var(--gold-ghost,#F7F5F0)'; });
              w.addEventListener('mouseleave', function () { w.style.background = 'none'; });
              w.addEventListener('dblclick', function () {
                pokaz(d.sciezka.replace(/\/+$/, '') + '/' + poz.nazwa);
              });
              w.addEventListener('click', function () {
                var pelna = d.sciezka.replace(/\/+$/, '') + '/' + poz.nazwa;
                poleSciezki.value = pelna;
                wybranaEl.textContent = pelna;
              });
              lista.appendChild(w);
            });
            if (d.obciete) {
              var inf = document.createElement('div');
              inf.style.cssText = 'padding:8px 10px;color:var(--text-4,#9A9AA2);font-size:var(--dp-fs-2xs)';
              inf.textContent = '… lista obcięta (limit pozycji)';
              lista.appendChild(inf);
            }
          })
          .catch(function (e) {
            lista.innerHTML = '<div style="padding:12px;color:var(--red,#A04040)">Błąd sieci</div>';
          });
      }
      wGore.addEventListener('click', function () { if (nadrzedny) pokaz(nadrzedny); });
      poleSciezki.addEventListener('keydown', function (e) {
        if (e.key === 'Enter') pokaz(poleSciezki.value.trim());
      });
      if (eksploratorEsc) document.removeEventListener('keydown', eksploratorEsc);
      eksploratorEsc = function (e) { if (e.key === 'Escape') zamknijEksplorator(); };
      document.addEventListener('keydown', eksploratorEsc);

      // skróty (korzenie dozwolone + katalogi dodatkowe)
      function rysujSkroty() {
        skroty.innerHTML = '<div style="padding:2px 8px 6px;font-size:var(--dp-fs-2xs);text-transform:uppercase;'
          + 'letter-spacing:.06em;color:var(--text-4,#9A9AA2)">Szybki dostęp</div>';
        // `kd` zamiast dawnego `k` — `k` to w tym domknięciu fasada KARTY panelu.
        ((h && h.korzenie && h.korzenie()) || []).forEach(function (kd) {
          var b = document.createElement('button');
          b.type = 'button';
          b.style.cssText = 'display:block;width:100%;text-align:left;border:none;background:none;'
            + 'cursor:pointer;padding:6px 9px;border-radius:var(--dp-r-mikro);font-size:var(--dp-fs-xs);color:inherit;'
            + 'overflow:hidden;text-overflow:ellipsis;white-space:nowrap';
          b.textContent = kd;
          b.addEventListener('click', function () { pokaz(kd); });
          skroty.appendChild(b);
        });
        var st2 = stanOkna();
        var dod = (st2.uprawnienia && st2.uprawnienia.dodatkowe_katalogi) || [];
        var tyt = document.createElement('div');
        tyt.style.cssText = 'padding:10px 8px 6px;font-size:var(--dp-fs-2xs);text-transform:uppercase;'
          + 'letter-spacing:.06em;color:var(--text-4,#9A9AA2)';
        tyt.textContent = 'Katalogi dodatkowe';
        skroty.appendChild(tyt);
        dod.forEach(function (kd) {
          var wd = document.createElement('div');
          wd.style.cssText = 'display:flex;align-items:center;gap:4px;padding:2px 9px;font-size:var(--dp-fs-2xs)';
          var c = document.createElement('code');
          c.style.cssText = 'flex:1;overflow:hidden;text-overflow:ellipsis;white-space:nowrap';
          c.textContent = kd;
          var u = document.createElement('button');
          u.innerHTML = '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6.5 6.5 17.5 17.5"/><path d="M17.5 6.5 6.5 17.5"/></svg>';
          u.title = 'Usuń z katalogów dodatkowych';
          u.style.cssText = 'border:none;background:none;cursor:pointer;color:var(--red,#A04040)';
          u.addEventListener('click', function () {
            if (k) k.usunKatalogDodatkowy(kd);
            else if (h) h.usunKatalogDodatkowy(kd);
            rysujSkroty();
          });
          wd.appendChild(c); wd.appendChild(u);
          skroty.appendChild(wd);
        });
        var dodBtn = document.createElement('button');
        dodBtn.type = 'button';
        dodBtn.style.cssText = 'display:block;width:100%;text-align:left;border:none;background:none;'
          + 'cursor:pointer;padding:6px 9px;font-size:var(--dp-fs-2xs);color:var(--gold,#B5A17C)';
        dodBtn.textContent = '+ dodaj bieżącą ścieżkę';
        dodBtn.title = 'Dodaje ścieżkę z paska jako katalog dodatkowy (dostęp poza katalogiem roboczym)';
        dodBtn.addEventListener('click', function () {
          var s = poleSciezki.value.trim();
          if (!s) return;
          if (k) k.dodajKatalogDodatkowy(s);
          else if (h) h.dodajKatalogDodatkowy(s);
          rysujSkroty();
        });
        skroty.appendChild(dodBtn);
      }
      rysujSkroty();
      pokaz(wybrana);
      document.body.appendChild(tlo);
      eksploratorEl = tlo;
      // Pułapka fokusu z eadmin.js. Gdyby ten plik wczytał się bez eadmin.js,
      // eksplorator działa jak dotąd — bez pułapki, ale bez błędu.
      if (typeof window.eaPulapkaFokusu === 'function') {
        eksploratorZwolnij = window.eaPulapkaFokusu(okno, { wrocDo: chipKat, fokus: poleSciezki });
      }
    }
    var chipKat = document.createElement('button');
    chipKat.type = 'button';
    chipKat.className = 'ea-chip ea-chip-katalog';
    chipKat.innerHTML = IK_KATALOG + '<b class="ea-chip-tekst"></b><span class="strzalka">▾</span>';
    chipKat.addEventListener('click', function (e) {
      e.stopPropagation();
      otworzEksplorator();
    });

    function odswiezChipKat() {
      var st = stanOkna();
      var n = (st.uprawnienia && (st.uprawnienia.dodatkowe_katalogi || []).length) || 0;
      ustawTekst(chipKat, (st.katalog || 'Wybierz katalog…') + (n ? ' +' + n : ''),
        'Katalog/projekt udostępniony modelowi'
        + (n ? ' · katalogi dodatkowe: ' + n : ''));
      chipKat.classList.toggle('uwaga', !st.katalog);
    }

 // UPRAWNIENIA
    var budowaMenuUprawnienRef = function budowaMenuUprawnien(m) {
      var k = KARTA();
      var u = stanOkna().uprawnienia || {};
      naglowek(m, 'Tryb uprawnień (permission mode)');
      var tryb = u.tryb || '';
      TRYBY_CLI.forEach(function (t) {
        pozycja(m, { tytul: t[1], opis: t[2], zaznaczona: tryb === t[0],
          klik: function () { if (k) k.ustawTrybUprawnien(t[0]); } });
      });
      separator(m);
      naglowek(m, 'Twarde reguły Danaco (egzekwowane technicznie)');
      [['zapis', 'Zapis (RW)', 'Write/Edit w katalogu roboczym i dodatkowych'],
       ['powloka', 'Powłoka (Bash)', 'polecenia systemowe na danaco-system'],
       ['serwery_ssh', 'SSH do serwerów', 'danaco-data i pozostałe maszyny']
      ].forEach(function (w) {
        pozycja(m, { tytul: w[1], opis: w[2], zaznaczona: !!u[w[0]],
          klik: function () {
            if (!k) return;
            k.przelaczUprawnienie(w[0]);
            odswiezChipUpr();
            // Odbudowa zamiast zamkniecia: wybor jest wielokrotny, a notki pod
            // lista zaleza od stanu (Bash wl. => ostrzezenie), wiec musza sie odswiezyc.
            otworzMenu(chipUpr, budowaMenuUprawnienRef);
          } });
      });
      if (u.powloka) {
        separator(m);
        notka(m, 'Uwaga: powłoki nie da się ograniczyć ścieżkowo — Bash to pełne '
          + 'zaufanie w granicach konta ubuntu/sudo na danaco-system.');
        if (!u.serwery_ssh) {
          notka(m, 'Bash włączony, SSH wyłączone — zakaz połączeń ssh jest miękki '
            + '(instrukcją), nie technicznym odcięciem.');
        }
      }
    };
    var chipUpr = chip(IK_TARCZA, budowaMenuUprawnienRef);
    function odswiezChipUpr() {
      var u = stanOkna().uprawnienia || {};
      var etyk = 'Manual';
      TRYBY_CLI.forEach(function (t) { if ((u.tryb || '') === t[0]) etyk = t[1]; });
      // P1-24: na chipie tryb omijający zgody nazywa się „⚠ Bypass" — krócej niż
      // „Bypass permissions" (chip ma max-width 190px i ucinał etykietę) i ze
      // znakiem ostrzegawczym. W MENU zostaje pełna nazwa wraz z opisem, żeby
      // wybór pozostał jednoznaczny.
      if ((u.tryb || '') === 'bypassPermissions') etyk = '⚠ Bypass';
      var reguly = [u.zapis ? 'RW' : 'RO'];
      if (u.powloka) reguly.push('Bash');
      if (u.serwery_ssh) reguly.push('SSH');
      ustawTekst(chipUpr, etyk,
        'Tryb zgód CLI: ' + etyk + ' · reguły twarde: ' + reguly.join('+')
        + ' — obowiązuje od następnej wiadomości'
        + ((u.tryb || '') === 'bypassPermissions'
          ? '\nUWAGA: model wykona narzędzia BEZ pytania o zgodę.' : ''));
      chipUpr.classList.toggle('zloty', (u.tryb || '') === 'bypassPermissions');
    }

 // MODEL · WYSIŁEK
    function etykieta(lista, v, domyslna) {
      for (var i = 0; i < lista.length; i++) if (lista[i][0] === v) return lista[i][1];
      return v || domyslna;
    }
    // `modelDomyslnyUst` mieszka teraz na poziomie modułu (wspólne dla obu paneli),
    // więc drugi kompozytor korzysta z gotowej wartości zamiast pytać serwer raz jeszcze.
    if (!pobranoUstawienia) {
      pobranoUstawienia = true;
      fetch('/api/eadmin/ustawienia', { cache: 'no-store' })
        .then(odpJSON)
        .then(function (d) {
          if (d && d.ok) modelDomyslnyUst = (d.ustawienia || {}).model_domyslny || '';
          odswiezChipModel();
        }).catch(function () {});
    }
    function rozmowaModel() {
      var k = KARTA();
      return k ? k.model() : '';
    }
    /* POPRAWKA UI 01.09 (zgłoszenie Operatora ze zrzutu): model i wysiłek to
       jedna decyzja „czym i jak mocno liczyć”, więc jeden chip i jedno menu
       z dwiema sekcjami. Chip wysiłku (chipEffort) zostaje w kodzie jako
       nieużywany egzemplarz — jego logika (k.ustawEffort) jest wołana stąd. */
    var chipModel = chip(IK_MODEL, function (m) {
      var k = KARTA();
      var mv = rozmowaModel();
      var ev = rozmowaEffort();
      naglowek(m, 'Model tej karty');
      MODELE.forEach(function (w) {
        pozycja(m, { tytul: w[1] + (!w[0] && modelDomyslnyUst
            ? ' (' + etykieta(MODELE, modelDomyslnyUst, modelDomyslnyUst) + ')' : ''),
          zaznaczona: mv === w[0],
          klik: function () {
            if (k) k.ustawModel(w[0]);
            odswiezChipModel();
          } });
      });
      separator(m);
      naglowek(m, 'Wysiłek (effort) tej karty');
      EFFORTY.forEach(function (w) {
        pozycja(m, { tytul: w[1], zaznaczona: ev === w[0],
          klik: function () {
            if (k) k.ustawEffort(w[0]);
            odswiezChipModel();
          } });
      });
    });
    chipModel.classList.add('ea-chip-model');
    function odswiezChipModel() {
      var mv = rozmowaModel() || modelDomyslnyUst || 'fable';
      var ev = rozmowaEffort();
      var wys = ev ? etykieta(EFFORTY, ev, ev) : 'domyślny';
      wys = wys.charAt(0).toLowerCase() + wys.slice(1);
      ustawTekst(chipModel, etykieta(MODELE, mv, mv) + ' \u00b7 wysiłek ' + wys,
        'Model i poziom wysiłku (effort) biegów tej karty');
    }

    var IK_WYSILEK = '<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M13 2 4.5 13h6L11 22l8.5-11h-6z"/></svg>';
    function rozmowaEffort() {
      var k = KARTA();
      return k ? k.effort() : '';
    }
    var chipEffort = chip(IK_WYSILEK, function (m) {
      var k = KARTA();
      naglowek(m, 'Wysiłek (effort) tej karty');
      var ev = rozmowaEffort();
      EFFORTY.forEach(function (w) {
        pozycja(m, { tytul: w[1], zaznaczona: ev === w[0],
          klik: function () {
            if (k) k.ustawEffort(w[0]);
            odswiezChipEffort();
          } });
      });
    });
    function odswiezChipEffort() {
      var ev = rozmowaEffort();
      ustawTekst(chipEffort, ev ? etykieta(EFFORTY, ev, '') : 'Wysiłek: domyślny',
        'Poziom wysiłku (effort) biegów tej karty');
    }

 // SKILLE SESJI: wybór per karta (fajki + wyszukiwarka)
    var IK_SKILL = '<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M12 2 2 7l10 5 10-5-10-5z"/><path d="M2 17l10 5 10-5"/><path d="M2 12l10 5 10-5"/></svg>';
    var skilleWykaz = null;      // pamięć podręczna nazw z serwera
    function pobierzSkille(poTym) {
      fetch('/api/eadmin/skille-wykaz', { cache: 'no-store' })
        .then(odpJSON)
        .then(function (d) { if (d && d.ok) skilleWykaz = d.skille || []; poTym(); })
        .catch(function () { skilleWykaz = skilleWykaz || []; poTym(); });
    }
    var budowaMenuSkilliRef = function budowaMenuSkilli(m) {
      var k = KARTA();
      if (skilleWykaz === null) {
        naglowek(m, 'Skille sesji');
        notka(m, 'Wczytywanie wykazu…');
        pobierzSkille(function () { otworzMenu(chipPlus, budowaMenuSkilli); });
        return;
      }
      naglowek(m, 'Skille tej sesji (✓ = ładowany do biegu)');
      var wybrane = k ? k.skille().slice() : [];
      var filtrEl = document.createElement('div');
      filtrEl.className = 'wiersz-input';
      var inp = document.createElement('input');
      inp.placeholder = 'Szukaj wśród ' + skilleWykaz.length + ' skilli…';
      inp.addEventListener('click', function (e) { e.stopPropagation(); });
      filtrEl.appendChild(inp);
      m.appendChild(filtrEl);
      var listaEl = document.createElement('div');
      listaEl.style.cssText = 'max-height:220px;overflow:auto';
      m.appendChild(listaEl);
      function zapiszWybor() {
        if (k) k.ustawSkille(wybrane);
        odswiezChipPlus();
      }
      function rysuj() {
        listaEl.innerHTML = '';
        var fraza = (inp.value || '').toLowerCase();
        var pokazane = skilleWykaz.filter(function (n) {
          return !fraza || n.toLowerCase().indexOf(fraza) >= 0;
        });
        if (!pokazane.length) notka(listaEl, skilleWykaz.length
          ? 'nic nie pasuje do filtra' : 'brak wgranych skilli (panel Skille w „+")');
        pokazane.forEach(function (n) {
          pozycja(listaEl, {
            tytul: n,
            zaznaczona: wybrane.indexOf(n) >= 0,
            zostawMenu: true,
            klik: function () {
              var i = wybrane.indexOf(n);
              if (i >= 0) wybrane.splice(i, 1); else wybrane.push(n);
              zapiszWybor();
              rysuj();
            }
          });
        });
      }
      inp.addEventListener('input', rysuj);
      rysuj();
      separator(m);
      pozycja(m, { tytul: 'Zaznacz wszystkie', zostawMenu: true,
        klik: function () { wybrane = skilleWykaz.slice(); zapiszWybor(); rysuj(); } });
      pozycja(m, { tytul: 'Wyczyść (bieg bez skilli)', zostawMenu: true,
        klik: function () { wybrane = []; zapiszWybor(); rysuj(); } });
      setTimeout(function () { inp.focus(); }, 30);
    };
    /* Chipy Skille / Narzędzia / Konektory nigdy nie trafiały do DOM, więc ginął
       sygnał „ta karta ma niedomyślne ustawienia”; same menu pozostają
       osiągalne z menu „+”. Zamiast dokładać trzy chipy do ciasnego paska
       sygnał niesie chip „+”: złota obwódka i tytuł z licznikami (§13). */

 // NARZĘDZIA SESJI: przełączniki per karta (deny gołej nazwy)
    var IK_KLUCZ = '<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M14.7 6.3a5 5 0 1 0-6 6L3 18v3h3l5.7-5.7a5 5 0 0 0 6-6l-3 3-3-1-1-3 3-3z"/></svg>';
    var NARZEDZIA_GRUPY = [
      ['Sieć', [['WebSearch', 'szukanie w sieci'], ['WebFetch', 'pobieranie stron']]],
      ['Orkiestracja', [['Agent', 'subagenci'], ['Workflow', 'orkiestracja wieloagentowa (pipeline/parallel)'],
        ['SendMessage', 'wiadomości do agentów'], ['Skill', 'wywoływanie skilli'],
        ['ToolSearch', 'doładowanie narzędzi odroczonych']]],
      ['Zadania i harmonogram', [['TaskCreate', 'lista zadań — tworzenie'], ['TaskUpdate', 'lista zadań — aktualizacja'],
        ['TaskList', 'lista zadań — przegląd'], ['TaskGet', 'lista zadań — szczegóły'],
        ['TaskOutput', 'wynik zadania w tle'], ['TaskStop', 'zatrzymanie zadania w tle'],
        ['CronCreate', 'harmonogram (schedule) — dodanie'], ['CronDelete', 'harmonogram — usunięcie'],
        ['CronList', 'harmonogram — lista'], ['ScheduleWakeup', 'samobudzenie /loop'],
        ['Monitor', 'obserwowanie warunku/logów']]],
      ['Inne', [['EnterWorktree', 'worktree — wejście'], ['ExitWorktree', 'worktree — wyjście'],
        ['NotebookEdit', 'edycja notebooków Jupyter'], ['ReportFindings', 'raport code-review'],
        ['PushNotification', 'powiadomienia push'], ['RemoteTrigger', 'wyzwalacze claude.ai'],
        ['DesignSync', 'projekty claude.ai/design']]]
    ];
    var budowaMenuNarzedziRef = function budowaMenuNarzedzi(m) {
      var k = KARTA();
      var wyl = k ? k.narzedziaWylaczone().slice() : [];
      naglowek(m, 'Narzędzia tej sesji (✓ = dostępne dla modelu)');
      function zapiszN() {
        if (k) k.ustawNarzedziaWylaczone(wyl);
        odswiezChipPlus();
      }
      var listaEl = document.createElement('div');
      listaEl.style.cssText = 'max-height:260px;overflow:auto';
      m.appendChild(listaEl);
      function rysuj() {
        listaEl.innerHTML = '';
        NARZEDZIA_GRUPY.forEach(function (g) {
          naglowek(listaEl, g[0]);
          g[1].forEach(function (w) {
            pozycja(listaEl, { tytul: w[0], opis: w[1],
              zaznaczona: wyl.indexOf(w[0]) < 0, zostawMenu: true,
              klik: function () {
                var i = wyl.indexOf(w[0]);
                if (i >= 0) wyl.splice(i, 1); else wyl.push(w[0]);
                zapiszN(); rysuj();
              } });
          });
        });
      }
      rysuj();
      separator(m);
      pozycja(m, { tytul: 'Włącz wszystkie', zostawMenu: true,
        klik: function () { wyl = []; zapiszN(); rysuj(); } });
      notka(m, 'Twarde narzędzia plikowo-systemowe (Read/Write/Edit/Bash) '
        + 'steruje chip Uprawnienia. Wyłączone znikają z kontekstu modelu.');
    };

 // KONEKTORY (serwery MCP) per sesja
    var IK_WTYK = '<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M9 7V2M15 7V2M6 7h12v4a6 6 0 0 1-12 0V7z"/><path d="M12 17v5"/></svg>';
    var konektoryWykaz = null;
    function pobierzKonektory(poTym) {
      fetch('/api/eadmin/konektory-wykaz', { cache: 'no-store' })
        .then(odpJSON)
        .then(function (d) { if (d && d.ok) konektoryWykaz = d.konektory || []; poTym(); })
        .catch(function () { konektoryWykaz = konektoryWykaz || []; poTym(); });
    }
    var budowaMenuKonektorowRef = function budowaMenuKonektorow(m) {
      var k = KARTA();
      if (konektoryWykaz === null) {
        naglowek(m, 'Konektory'); notka(m, 'Wczytywanie…');
        pobierzKonektory(function () { otworzMenu(chipPlus, budowaMenuKonektorow); });
        return;
      }
      naglowek(m, 'Konektory MCP tej sesji (✓ = podłączony)');
      if (!konektoryWykaz.length) {
        // MIEJSCE 4: komunikat wskazywał ZŁE menu (P1-5 audytu) — „Konfiguracja
        // i instrukcje" mieszka w ⋯, nigdy nie było jej w „+".
        notka(m, 'Brak zdefiniowanych konektorów — dodaj serwery w Konfiguracji '
          + '(plik mcp-eadmin.json, menu „⋯" → Konfiguracja i instrukcje).');
        return;
      }
      var wyl = k ? k.konektoryWylaczone().slice() : [];
      function zapiszK() {
        if (k) k.ustawKonektoryWylaczone(wyl);
        odswiezChipPlus();
      }
      konektoryWykaz.forEach(function (n) {
        pozycja(m, { tytul: n, zaznaczona: wyl.indexOf(n) < 0, zostawMenu: true,
          klik: function () {
            var i = wyl.indexOf(n);
            if (i >= 0) wyl.splice(i, 1); else wyl.push(n);
            zapiszK();
            otworzMenu(chipPlus, budowaMenuKonektorow);
          } });
      });
    };

 // ⋯ — dalsze ustawienia i funkcje okna czatu
    var kropki = document.createElement('button');
    kropki.type = 'button';
    kropki.className = 'ea-chip';
    kropki.setAttribute('aria-haspopup', 'menu');
    kropki.setAttribute('aria-expanded', 'false');
    kropki.innerHTML = '<b style="letter-spacing:2px;font-size:var(--dp-fs-base);line-height:1">⋯</b>';
    kropki.title = 'Ustawienia i funkcje okna czatu';
    function stanNiedomyslny() {
      var k = KARTA();
      if (!k) return {skille: 0, narzedzia: 0, konektory: 0, jakikolwiek: false};
      var sk = k.skille().length;
      var nw = k.narzedziaWylaczone().length;
      var kw = k.konektoryWylaczone().length;
      return {skille: sk, narzedzia: nw, konektory: kw,
              jakikolwiek: !!(sk || nw || kw)};
    }
    function odswiezKropki() {
      var st = stanNiedomyslny();
      var znak = kropki.querySelector('.znacznik-niedomyslny');
      if (st.jakikolwiek && !znak) {
        znak = document.createElement('span');
        znak.className = 'znacznik-niedomyslny';
        kropki.appendChild(znak);
      } else if (!st.jakikolwiek && znak) {
        znak.remove();
      }
      kropki.title = st.jakikolwiek
        ? ('Ustawienia okna czatu — sesja ma niedomyślne: '
           + [st.skille ? 'skille ' + st.skille : '',
              st.narzedzia ? 'wyłączone narzędzia ' + st.narzedzia : '',
              st.konektory ? 'odpięte konektory ' + st.konektory : '']
             .filter(Boolean).join(' · '))
        : 'Ustawienia i funkcje okna czatu';
    }
    /* Menu ⋯ zbiera ustawienia i narzędzia okna w trzech rozłącznych rolach.
       Wypadły z niego: magazyn skilli i pluginów (należy do „+”), „Nowa karta”
       (cztery wejścia) oraz tryb widoku transkryptu (zostaje w grocie).
       Cztery pozycje paneli zastąpił przełącznik segmentowy ze stanem (§14). */
    kropki.addEventListener('click', function (e) {
      e.stopPropagation();
      otworzMenu(kropki, function (m) {
        naglowek(m, 'Ustawienia okna');
        pozycja(m, { tytul: 'Konfiguracja i instrukcje',
          opis: 'system prompt, kontraktowa, tożsamość, harness, konektory, subagenci',
          nieaktywna: !(window.EAKonfiguracja && window.EAKonfiguracja.otworz),
          klik: function () { window.EAKonfiguracja.otworz(); } });
        [['Ustawienia', 'ea-otworz-ustawienia', 'model domyślny, uprawnienia, katalog startowy'],
         ['Pamięć', 'ea-otworz-pamiec', 'notatki Danaco Pilota — przegląd, edycja, kosz'],
         ['Dziennik', 'ea-otworz-dziennik', 'historia czynności i zużycia'],
         ['Biblioteka skryptów', 'ea-otworz-biblioteka', 'zapisane polecenia do ponownego uruchomienia'],
         ['Schowek', 'ea-otworz-schowek', 'przypięte odpowiedzi modelu']
        ].forEach(function (w) {
          var cel = el(w[1]);
          pozycja(m, { tytul: w[0], opis: w[2], nieaktywna: !cel,
            klik: function () { if (cel) cel.click(); } });
        });
        separator(m);
        naglowek(m, 'Narzędzia okna');
        pozycja(m, { tytul: 'Podwójny czat (dwa modele obok siebie)',
          opis: 'drugi blok rozmowy — własne pole i własne ustawienia',
          zaznaczona: duoWlaczone(),
          nieaktywna: !(window.EADuo && window.EADuo.przelacz),
          klik: function () { window.EADuo.przelacz(); } });
        // P2-44: terminal mial dotad JEDNO wejscie — chowana zakladke railu.
        pozycja(m, { tytul: 'Terminal (powłoka danaco-system)',
          opis: 'otwiera się w nakładce, bez opuszczania okna Huba',
          nieaktywna: !(window.EATERMLINK && window.EATERMLINK.otworz),
          klik: function () { window.EATERMLINK.otworz(); } });
        separator(m);
        segmentPaneli(m);
      });
    });

    /* Panele railu wykluczają się wzajemnie (jeden `stan.rail`), a lista pozycji
       menu nie umiała tego pokazać — segment pokazuje stan przez `aria-pressed`.
       Stan czytamy z EAMOST, a przełączamy przez `przelaczRail`, czyli tą samą
       ścieżką co przyciski nagłówka i zakładki railu (§15). */
    function segmentPaneli(m) {
      naglowek(m, 'Panele');
      var stanRail = {};
      try {
        if (window.EAMOST && window.EAMOST.panele) stanRail = window.EAMOST.panele.stan() || {};
      } catch (_) { stanRail = {}; }
      var rzad = document.createElement('div');
      rzad.className = 'segment';
      [['czynnosci', 'Czynności', 'ea-toggle-czynnosci'],
       ['zadania', 'Zadania', 'ea-toggle-zadania'],
       ['pliki', 'Pliki', 'ea-toggle-pliki']
      ].forEach(function (p) {
        var b = document.createElement('button');
        b.type = 'button';
        b.tabIndex = -1;
        b.setAttribute('role', 'menuitemcheckbox');
        var wl = !!stanRail.railOtwarty && stanRail.rail === p[0];
        b.setAttribute('aria-checked', wl ? 'true' : 'false');
        b.setAttribute('aria-pressed', wl ? 'true' : 'false');
        b.textContent = p[1];
        var cel = el(p[2]);
        var mozna = !!(window.EAMOST && window.EAMOST.panele
          && window.EAMOST.panele.przelaczRail) || !!cel;
        if (!mozna) { b.disabled = true; b.setAttribute('aria-disabled', 'true'); }
        else {
          b.addEventListener('click', function () {
            zamknijMenu();
            if (window.EAMOST && window.EAMOST.panele && window.EAMOST.panele.przelaczRail) {
              window.EAMOST.panele.przelaczRail(p[0]);
            } else if (cel) { cel.click(); }
          });
        }
        rzad.appendChild(b);
      });
      // Tablice mają własną nakładkę (position:fixed), nie należą do railu.
      var tabl = el('ea-tablice-panel');
      var bT = document.createElement('button');
      bT.type = 'button';
      bT.tabIndex = -1;
      bT.setAttribute('role', 'menuitemcheckbox');
      var tablWidoczne = !!tabl && tabl.style.display !== 'none';
      bT.setAttribute('aria-checked', tablWidoczne ? 'true' : 'false');
      bT.setAttribute('aria-pressed', tablWidoczne ? 'true' : 'false');
      bT.textContent = 'Tablice';
      if (!tabl) { bT.disabled = true; bT.setAttribute('aria-disabled', 'true'); }
      else {
        bT.addEventListener('click', function () {
          zamknijMenu();
          // P2-45: scrollIntoView na elemencie position:fixed to zawsze no-op —
          // przełączenie widoczności jest jedyną sensowną akcją.
          tabl.style.display = tablWidoczne ? 'none' : '';
        });
      }
      rzad.appendChild(bT);
      m.appendChild(rzad);
    }

    /* P2-39: JEDNA definicja trybow widoku transkryptu i JEDNO miejsce, ktore je
       renderuje. Dotad ta sama lista stala w tym pliku dwa razy — jako TRYBY_OPIS
       (z opisami) i TRYBY_OPIS2 (bez) — wiec kazda zmiana trybow musiala trafic
       w dwa miejsca, a niezgodnosc miedzy nimi nie dawala zadnego sygnalu. */
    var TRYBY_WIDOKU = [
      ['normal', 'Normal', 'odpowiedź + skrócone działania narzędzi'],
      ['thinking', 'Thinking', 'dodatkowo myślenie modelu, gdy dostępne'],
      ['verbose', 'Verbose', 'pełne, nieucięte dane narzędzi na żądanie'],
      ['summary', 'Summary', 'tylko zwięzłe podsumowanie działań']
    ];
    /* MIEJSCE 4 i 5: parametr `zOpisami` zniknął razem z drugim miejscem, w
       którym ta lista stała. Tryby widoku mają teraz JEDNO wejście — grot przy
       „Wyślij" — więc opisy pokazujemy zawsze; to była jedyna różnica między
       dwoma wariantami. */
    function pozycjeTrybowWidoku(m) {
      naglowek(m, 'Tryb widoku transkryptu');
      var teraz = (window.EATRYB && window.EATRYB.aktualny()) || 'normal';
      TRYBY_WIDOKU.forEach(function (t) {
        pozycja(m, { tytul: t[1], opis: t[2],
          zaznaczona: teraz === t[0],
          nieaktywna: !window.EATRYB,
          klik: function () { window.EATRYB.ustaw(t[0]); } });
      });
    }

    /* Chip „+” był kwadratem z samotnym plusem: wariant „goly” zdejmował tło
       i ramkę, a `style.cssText` odcinał go od reguł `.ea-chip`, więc nic nie
       wskazywało, że kryje Skille, Narzędzia i Konektory sesji. Teraz jest
       pełnym chipem z etykietą i strzałką, a sygnał niedomyślnych ustawień
       niesie klasa `.uwaga` (§16). */
    var chipPlus = document.createElement('button');
    chipPlus.type = 'button';
    chipPlus.className = 'ea-chip ea-chip-dolacz';
    chipPlus.setAttribute('aria-haspopup', 'menu');
    chipPlus.setAttribute('aria-expanded', 'false');
    chipPlus.innerHTML = '<b class="plus" aria-hidden="true"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"><path d="M12 5v14M5 12h14"/></svg></b>'
      + '<span class="etykieta">Dołącz</span>'
      + '<span class="licznik" hidden></span>'
      + '<span class="strzalka">▾</span>';
    var OPIS_DOLACZ = 'Dołącz do tej sesji: skille, narzędzia, konektory, plik';
    chipPlus.title = OPIS_DOLACZ;
    chipPlus.setAttribute('aria-label', OPIS_DOLACZ);
    /* P2-40: sygnal "ta karta ma niedomyslne ustawienia narzedzi". */
    function odswiezChipPlus() {
      var st = stanNiedomyslny();
      chipPlus.classList.toggle('uwaga', !!st.jakikolwiek);
      var licznik = chipPlus.querySelector('.licznik');
      var ile = st.skille + st.narzedzia + st.konektory;
      if (licznik) {
        licznik.textContent = ile ? String(ile) : '';
        licznik.hidden = !ile;
      }
      var opis = st.jakikolwiek
        ? 'Ta karta ma niedomyślne ustawienia — skille: ' + st.skille
          + ' · wyłączone narzędzia: ' + st.narzedzia
          + ' · odpięte konektory: ' + st.konektory
        : OPIS_DOLACZ;
      chipPlus.title = opis;
      chipPlus.setAttribute('aria-label', opis);
    }
    chipPlus.addEventListener('click', function (e) {
      e.stopPropagation();
      otworzMenu(chipPlus, function (m) {
        naglowek(m, 'Do tej sesji (karty)');
        var stN = stanNiedomyslny();
        pozycja(m, { tytul: 'Skille sesji…'
            + (stN.skille ? ' · załadowane: ' + stN.skille : ' · brak'),
          opis: 'wybór ładowanych skilli (fajki)',
          klik: function () { otworzMenu(chipPlus, budowaMenuSkilliRef); } });
        pozycja(m, { tytul: 'Narzędzia sesji…'
            + (stN.narzedzia ? ' · wyłączone: ' + stN.narzedzia : ' · wszystkie'),
          opis: 'Workflow, Agent, Task, Cron, Monitor, worktree…',
          klik: function () { otworzMenu(chipPlus, budowaMenuNarzedziRef); } });
        pozycja(m, { tytul: 'Konektory sesji…'
            + (stN.konektory ? ' · odpięte: ' + stN.konektory : ''),
          opis: 'serwery MCP podłączane do biegów',
          klik: function () { otworzMenu(chipPlus, budowaMenuKonektorowRef); } });
        separator(m);
        pozycja(m, { tytul: 'Załącz plik lub zdjęcie', opis: 'wgranie do katalogu roboczego',
          nieaktywna: !el('ea-spinacz'),
          klik: function () { el('ea-spinacz').click(); } });
        pozycja(m, { tytul: 'Skille i pluginy (magazyn)', opis: 'wgrywanie/usuwanie paczek ZIP',
          nieaktywna: !el('ea-otworz-skille'),
          klik: function () { el('ea-otworz-skille').click(); } });
      });
    });

    /* Grot stoi przy „Wyślij”, więc zbiera wyłącznie czynności wysyłki i to, co
       po niej widać w transkrypcie; pozycje paneli i „Nowa karta” wypadły.
       Uchwyty wysyłki i kolejki czytamy leniwie przy otwarciu menu, bo grot
       powstaje przed montażem — ten sam kod obsługuje wtedy panel główny
       i panel wtórny (§17). */
    var akcjeWysylki = { wyslij: null, doKolejki: null, pole: null };
    function tekstWPolu() {
      var p = akcjeWysylki.pole;
      return p ? (p.value || '').trim() : '';
    }
    var grot = document.createElement('button');
    grot.type = 'button';
    grot.className = 'ea-btn ea-grot';
    grot.style.padding = '0 8px';
 // KROK 3 POPRAWKI (decyzja Operatora): znak nie czytał się jako grot —
    // szewron SVG w tym samym kroju kreski co pozostałe ikony modułu.
    grot.innerHTML = '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6 9l6 6 6-6"/></svg>';
    grot.title = 'Co zrobić z tą wiadomością — wysyłka, kolejka, tryb widoku';
    grot.setAttribute('aria-label', grot.title);
    grot.setAttribute('aria-haspopup', 'menu');
    grot.setAttribute('aria-expanded', 'false');
    grot.addEventListener('click', function (e) {
      e.stopPropagation();
      otworzMenu(grot, function (m) {
        var maTekst = !!tekstWPolu();
        naglowek(m, 'Ta wiadomość');
        pozycja(m, { tytul: 'Wyślij', opis: 'to samo co Enter w polu wiadomości',
          nieaktywna: !akcjeWysylki.wyslij || !maTekst,
          klik: function () { akcjeWysylki.wyslij(); } });
        pozycja(m, { tytul: 'Do kolejki tej karty',
          opis: 'zaparkuj — pójdzie po zakończeniu bieżącego biegu',
          nieaktywna: !akcjeWysylki.doKolejki || !maTekst,
          klik: function () { akcjeWysylki.doKolejki(); } });
        if (!maTekst) notka(m, 'Pole wiadomości jest puste — napisz coś, żeby te dwie pozycje ożyły.');
        separator(m);
        pozycjeTrybowWidoku(m);
      });
    });

    /* Każdy panel ma własne pole, więc przełącznik „oba / główny / drugi” jest
       już tylko opcją na świadome zadanie tego samego pytania dwóm modelom;
       domyślnie wysyłka idzie do tego czatu. Chip mieszka w pasku panelu
       głównego i znika razem z panelem duo (§18). */
    var IK_ROZWIDLENIE = '<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M6 3v6a3 3 0 0 0 3 3h6"/><path d="M6 21v-6"/><path d="M18 9l3 3-3 3"/></svg>';
    var ADRESACI = [
      ['glowny', 'Tylko ten czat', 'wiadomość z tego pola idzie wyłącznie do tej karty'],
      ['oba', 'Do obu czatów', 'to samo pytanie do obu modeli naraz'],
      ['drugi', 'Tylko drugiego', 'to pole pisze do prawego panelu, ta karta nie dostaje nic']
    ];
    var chipAdresat = chip(IK_ROZWIDLENIE, function (m) {
      naglowek(m, 'Adresat wiadomości z tego pola');
      var teraz = (window.EADuo && window.EADuo.trybAdresata && window.EADuo.trybAdresata()) || 'glowny';
      ADRESACI.forEach(function (a) {
        pozycja(m, { tytul: a[1], opis: a[2], zaznaczona: teraz === a[0],
          nieaktywna: !(window.EADuo && window.EADuo.ustawTrybAdresata),
          klik: function () {
            window.EADuo.ustawTrybAdresata(a[0]);
            odswiezChipAdresat();
          } });
      });
      notka(m, 'Prawy panel ma własne pole — pisze do swojej karty niezależnie '
        + 'od tego ustawienia.');
    });
    function duoWlaczone() {
      return !!(window.EADuo && window.EADuo.aktywny && window.EADuo.aktywny());
    }
    function odswiezChipAdresat() {
      // Panel wtórny nie rozdziela wysyłki — jego pole zawsze pisze do swojej karty.
      var pokaz = !WTORNY && duoWlaczone();
      chipAdresat.style.display = pokaz ? '' : 'none';
      if (!pokaz) return;
      var teraz = (window.EADuo.trybAdresata && window.EADuo.trybAdresata()) || 'glowny';
      var et = 'Tylko ten czat';
      ADRESACI.forEach(function (a) { if (a[0] === teraz) et = a[1]; });
      ustawTekst(chipAdresat, et, 'Adresat wiadomości z tego pola: ' + et);
      chipAdresat.classList.toggle('uwaga', teraz !== 'glowny');
    }

 // montaż
    /* Wspólne dla obu wariantów: pełny rząd chipów tej karty. Kolejność i wygląd
       są takie same w panelu głównym i wtórnym — Operator ma ten sam zestaw
       ustawień pod jednym i pod drugim polem. */
    function zbudujPasGorny() {
      var pasGorny = document.createElement('div');
      pasGorny.className = 'ea-chipy';
      [chipSrod, chipKat, chipUpr, chipAdresat, kropki].forEach(function (c) {
        c.classList.add('kontekstowy');
      });
      pasGorny.appendChild(chipSrod);
      pasGorny.appendChild(chipKat);
      pasGorny.appendChild(chipUpr);
      // Adresat rozdziela wysyłkę POLA GŁÓWNEGO — w panelu wtórnym nie ma go
      // po co trzymać w układzie, bo jego pole zawsze pisze do swojej karty.
      if (!WTORNY) pasGorny.appendChild(chipAdresat);
      var odstep = document.createElement('span');
      odstep.className = 'odstep';
      pasGorny.appendChild(odstep);
      pasGorny.appendChild(kropki);
      /* Poniżej 900 px rząd nie zawija się, tylko przewija, a pasek przewijania
         jest ukryty (eadmin.html) — bez tego nic nie mówi Operatorowi, że są
         dalsze chipy. Mierzymy zakres i zakładamy klasę zanikania; przy końcu
         przewinięcia ją zdejmujemy. Nasłuchy schodzą razem z węzłem. */
      function odswiezZanikanie() {
        var zakres = pasGorny.scrollWidth - pasGorny.clientWidth;
        var poz = pasGorny.scrollLeft;
        // Wygaszamy tę stronę, po której coś jeszcze zostało. Inaczej chip przy
        // krawędzi jest ucięty w pół słowa twardą linią — wygląda jak usterka.
        pasGorny.classList.toggle('ea-chipy-lewo', zakres > 4 && poz > 2);
        pasGorny.classList.toggle('ea-chipy-prawo', zakres > 4 && poz < zakres - 2);
      }
      pasGorny.addEventListener('scroll', odswiezZanikanie, { passive: true });
      if (window.ResizeObserver) {
        try { new ResizeObserver(odswiezZanikanie).observe(pasGorny); } catch(e){ window.__danacoUsterka && window.__danacoUsterka(e, 'eadmin-kompozytor.js:1537'); }
      }
      setTimeout(odswiezZanikanie, 0);
      pasGorny._odswiezZanikanie = odswiezZanikanie;
      return pasGorny;
    }

    function odswiezWszystko(blyskajace) {
      odswiezChipSrod();
      odswiezChipKat();
      odswiezChipUpr();
      odswiezChipModel();
      odswiezChipEffort();
      odswiezChipPlus();
      odswiezChipAdresat();
      if (blyskajace) { blysk(chipUpr); blysk(chipKat); }
      odswiezKropki();
      // Etykiety chipów zmieniają szerokość rzędu bez przewinięcia i bez zmiany
      // rozmiaru samego rzędu — przelicz zanikanie także tutaj.
      var rzad = chipSrod.parentElement;
      if (rzad && rzad._odswiezZanikanie) rzad._odswiezZanikanie();
    }

    /* Nasłuch stanu + zegary są zdejmowane, gdy panel zniknie z DOM (panel duo
       bywa zamykany). `korzen` ustawia wariant wtórny; główny żyje tak długo
       jak dokument, więc jego `korzen` zostaje pusty i test zawsze przechodzi. */
    var korzen = null;
    var martwy = false;      // ustawiane przez zniszcz() — jedyny pewny sygnał
    var bylWDom = false;
    function zyje() {
      if (martwy) return false;
      if (!korzen) return true;                       // panel główny — żyje z dokumentem
      if (document.contains(korzen)) { bylWDom = true; return true; }
      // Zanim panel trafi do dokumentu, `contains` jest fałszem — gdyby to
      // wystarczyło do uznania go za martwy, pierwszy tik zegara zabiłby
      // świeżo zbudowany kompozytor. Dopiero WYPADNIĘCIE z dokumentu po
      // wcześniejszym wpięciu jest dowodem, że panel zniknął (np. ktoś usunął
      // go bez wywołania zniszcz()).
      return !bylWDom;
    }
    var nasluchStanu = function (e) {
      if (!zyje()) { document.removeEventListener('ea:stan-zmieniony', nasluchStanu); return; }
      var det = (e && e.detail) || {};
      // Zdarzenie słyszą OBA paski chipów. Odświeżamy się zawsze (wartości
      // czytamy z własnej karty), ale plakietkami mrugamy tylko wtedy, gdy
      // zmiana dotyczy TEJ karty — inaczej pasek panelu głównego migałby na
      // każde przestawienie uprawnień w drugim czacie.
      var k = KARTA();
      var moja = !det.id || (k && k.id() === det.id);
      odswiezWszystko(!!det.plakietki && !!moja);
    };

    function wspolnyStart() {
      document.addEventListener('ea:stan-zmieniony', nasluchStanu);
      odswiezChipSrod();
      odswiezWszystko(false);
      // Wykazy są wspólne: drugi panel bierze je z pamięci podręcznej i pyta
      // serwer tylko wtedy, gdy pierwszy jeszcze niczego nie pobrał.
      if (!srodowiska.length) pobierzSrodowiska(false);
      if (konektoryWykaz === null) pobierzKonektory(function () { odswiezChipPlus(); });
      else odswiezChipPlus();
    }

 // wariant GŁÓWNY: podpięcie pod powłokę z eadmin.html (bez zmian)
    function zamontujGlowny() {
      var stopka = document.querySelector('.ea-kompozytor-stopka');
      var textarea = el('ea-wiadomosc');
      if (!stopka || !textarea) return false;

      // WIERSZ GÓRNY (nad polem): [Środowisko][Katalog][Uprawnienia] … [⋯]
      textarea.parentNode.insertBefore(zbudujPasGorny(), textarea);

      // DOLNY PASEK, lewa: [+][agrafka][folder][mikrofon]
      // „+" jest działaniem ogólnym (skille, narzędzia, pliki), a agrafka
      // i folder to jego szczególne przypadki — dlatego stoi jako pierwsze,
      // a nie pomiędzy nimi.
      var mik = el('ea-mikrofon');
      var prawa = stopka.querySelector('.prawa');
      stopka.insertBefore(chipPlus, stopka.firstChild);
      if (mik) stopka.insertBefore(mik, prawa);   // mikrofon jako ostatnia ikona

      // DOLNY PASEK, prawa: [Model][Wysiłek][Do kolejki][Wyślij][grot]
      var wyslij = el('ea-wyslij');
      var stopBtn = el('ea-stop');
      var doKolejki = document.createElement('button');
      doKolejki.type = 'button';
      doKolejki.className = 'ea-btn ghost';
      doKolejki.textContent = 'Do kolejki';
      // P1-20: przycisk PARKUJE — nie wysyła. Opis mówi teraz dokładnie to, co
      // robi kod (poprzednio obiecywał parkowanie, a na wolnej karcie wysyłał
      // natychmiast, czyli robił to, czemu miał zapobiec).
      doKolejki.title = 'Zaparkuj wiadomość w kolejce tej karty — wyśle się po zakończeniu '
        + 'bieżącego biegu albo po kliknięciu wskaźnika kolejki pod polem wiadomości';
      doKolejki.addEventListener('click', function () {
        var k = KARTA();
        var t = (textarea.value || '').trim();
        if (!t || !k) return;
        k.dodajDoKolejki(t);
        textarea.value = '';
      });
      if (prawa) {
        prawa.insertBefore(chipModel, stopBtn || prawa.firstChild);
        // POPRAWKA UI 01.09: chipEffort nie wchodzi do układu — wysiłek jest w menu modelu.
        prawa.insertBefore(doKolejki, wyslij || null);
        if (wyslij) prawa.insertBefore(grot, wyslij.nextSibling);
      }

      // MIEJSCE 4 i 5: uchwyty dla grota. Delegujemy do TYCH SAMYCH przycisków,
      // które Operator widzi obok — żadnej drugiej ścieżki wysyłki nie zakładamy.
      akcjeWysylki.pole = textarea;
      akcjeWysylki.wyslij = wyslij ? function () { wyslij.click(); } : null;
      akcjeWysylki.doKolejki = function () { doKolejki.click(); };

      // podświetlenie stanu biegu (pasek stanu) — bez zmiany etykiety Wyślij
      function stanBieguUI() {
        var trwa = stopBtn && stopBtn.style.display !== 'none';
        var pasekStanu = document.querySelector('.ea-pasek-stanu');
        if (pasekStanu) pasekStanu.classList.toggle('bieg-trwa', !!trwa);
        if (wyslij) wyslij.title = trwa
          ? 'Trwa bieg tej karty — wiadomość zostanie wstrzyknięta do tury albo zakolejkowana'
          : '';
      }
      if (stopBtn) {
        new MutationObserver(stanBieguUI)
          .observe(stopBtn, { attributes: true, attributeFilter: ['style'] });
      }
      stanBieguUI();

      wspolnyStart();
      return true;
    }

    /* Wariant wtórny buduje własną powłokę pod prawym panelem podwójnego czatu:
       rząd chipów tej karty, własne pole, wskaźnik biegu, Stop i kolejkę.
       Nie sięga po elementy o id z eadmin.html — `#ea-spinacz` i `#ea-mikrofon`
       istnieją w jednym egzemplarzu i są wpięte w kompozytor główny (§19). */
    function zamontujWtorny() {
      korzen = document.createElement('div');
      korzen.className = 'ea-komp2';
      var wnetrze = document.createElement('div');
      wnetrze.className = 'ea-komp2-wnetrze';
      korzen.appendChild(wnetrze);

      wnetrze.appendChild(zbudujPasGorny());

      var pole = document.createElement('textarea');
      pole.rows = 1;
      pole.placeholder = 'Wiadomość do drugiego czatu… (Enter — wyślij, Shift+Enter — nowa linia)';
      pole.setAttribute('aria-label', 'Wiadomość do drugiego czatu');
      wnetrze.appendChild(pole);

      var stopka = document.createElement('div');
      stopka.className = 'ea-kompozytor-stopka';
      stopka.appendChild(chipPlus);
      var prawa = document.createElement('span');
      prawa.className = 'prawa';
      stopka.appendChild(prawa);
      wnetrze.appendChild(stopka);

      var wskKolejki = document.createElement('div');
      wskKolejki.className = 'ea-komp2-kolejka';
      wskKolejki.style.display = 'none';
      wskKolejki.setAttribute('aria-live', 'polite');
      wnetrze.appendChild(wskKolejki);

      var wskBiegu = document.createElement('div');
      wskBiegu.className = 'ea-komp2-bieg';
      wskBiegu.innerHTML = '<span class="pulsar"></span><span>model tej karty pracuje…</span>';
      wnetrze.appendChild(wskBiegu);

      var doKolejki = document.createElement('button');
      doKolejki.type = 'button';
      doKolejki.className = 'ea-btn ghost';
      doKolejki.textContent = 'Do kolejki';
      doKolejki.title = 'Zaparkuj wiadomość w kolejce TEJ karty';
      doKolejki.addEventListener('click', function () {
        var k = KARTA();
        var t = (pole.value || '').trim();
        if (!t || !k) return;
        k.dodajDoKolejki(t);
        pole.value = '';
        dopasujWysokosc();
        odswiezStanBiegu();
      });

      /* Własny Stop. Bieg tej karty zatrzymuje się niezależnie od biegu karty
         aktywnej — HOOK.karta(id).zatrzymaj() celuje w BIEGI[id], a nie w
         „bieg karty aktywnej", który obsługuje przycisk #ea-stop. */
      var stopBtn = document.createElement('button');
      stopBtn.type = 'button';
      stopBtn.className = 'ea-btn stop';
      stopBtn.textContent = 'Stop';
      stopBtn.title = 'Zatrzymaj bieg drugiego czatu';
      stopBtn.style.display = 'none';
      stopBtn.addEventListener('click', function () {
        var k = KARTA();
        if (k) k.zatrzymaj();
        odswiezStanBiegu();
      });

      var wyslijBtn = document.createElement('button');
      wyslijBtn.type = 'button';
      wyslijBtn.className = 'ea-btn ea-wyslij';
      wyslijBtn.textContent = 'Wyślij';

      prawa.appendChild(chipModel);   // POPRAWKA UI 01.09: wysiłek w menu modelu, chipEffort poza układem
      prawa.appendChild(doKolejki);
      prawa.appendChild(stopBtn);
      prawa.appendChild(wyslijBtn);
      prawa.appendChild(grot);

      // MIEJSCE 4 i 5: te same uchwyty co w panelu głównym, ale wskazujące na
      // WŁASNE pole i własne przyciski tego panelu — grot w podwójnym czacie
      // wysyła do swojej karty, nie do głównej.
      akcjeWysylki.pole = pole;
      akcjeWysylki.wyslij = function () { wyslijBtn.click(); };
      akcjeWysylki.doKolejki = function () { doKolejki.click(); };

      function dopasujWysokosc() {
        pole.style.height = 'auto';
        pole.style.height = Math.min(pole.scrollHeight, 180) + 'px';
      }
      function wyslij() {
        var k = KARTA();
        var t = (pole.value || '').trim();
        if (!t || !k || !k.istnieje()) return;
        // Bez katalogu roboczego bieg i tak by się nie udał. Rdzeń dopisze
        // karcie prośbę o katalog (poprosOKatalog) i zwróci false, ale miga
        // przy tym chipem panelu GŁÓWNEGO — więc mrugamy jeszcze własnym,
        // żeby wskazanie trafiło tam, gdzie Operator właśnie pisał. Tekst
        // zostaje w polu.
        if (k.wyslij(t) === false) { blysk(chipKat); return; }
        pole.value = '';
        dopasujWysokosc();
        odswiezStanBiegu();
      }
      pole.addEventListener('input', dopasujWysokosc);
      pole.addEventListener('keydown', function (e) {
        if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); wyslij(); }
      });
      wyslijBtn.addEventListener('click', wyslij);

      /* Wskaźnik kolejki jest też drogą wysłania zaparkowanej wiadomości, tak samo
         jak w panelu głównym. Kliknięcie działa wyłącznie wtedy, gdy karta nie ma
         biegu — w trakcie biegu kolejka pójdzie sama i wskaźnik nie udaje przycisku. */
      function wyslijZKolejki() {
        if (!wskKolejki.classList.contains('klikalny')) return;   // trwa bieg — kolejka pójdzie sama
        var k = KARTA();
        if (k && typeof k.opuscKolejke === 'function') k.opuscKolejke();
        odswiezStanBiegu();
      }
      wskKolejki.addEventListener('click', wyslijZKolejki);
      wskKolejki.addEventListener('keydown', function (e) {
        if (e.key === 'Enter' || e.key === ' ' || e.key === 'Spacebar') { e.preventDefault(); wyslijZKolejki(); }
      });

      function odswiezStanBiegu() {
        var k = KARTA();
        /* Karta B mogła zostać zamknięta w trakcie pisania. Dawniej pole zostawało
           czynne, a wysyłka po cichu nic nie robiła — teraz panel blokuje się
           widocznie i mówi, dlaczego. */
        var zyjeKarta = !!(k && k.istnieje());
        korzen.classList.toggle('bez-karty', !zyjeKarta);
        pole.disabled = !zyjeKarta;
        wyslijBtn.disabled = !zyjeKarta;
        doKolejki.disabled = !zyjeKarta;
        if (!zyjeKarta) {
          pole.placeholder = 'Druga karta została zamknięta — wybierz inną w menu ⋯ → „Podwójny czat”.';
          pole.title = 'Druga karta została zamknięta';
          stopBtn.style.display = 'none';
          wskBiegu.classList.remove('trwa');
          wskKolejki.style.display = 'none';
          wskKolejki.classList.remove('klikalny');
          wskKolejki.removeAttribute('role');
          wskKolejki.removeAttribute('tabindex');
          return;
        }
        pole.placeholder = 'Wiadomość do drugiego czatu… (Enter — wyślij, Shift+Enter — nowa linia)';
        var trwa = !!(k && k.maBieg());
        stopBtn.style.display = trwa ? '' : 'none';
        wskBiegu.classList.toggle('trwa', trwa);
        wyslijBtn.title = trwa
          ? 'Trwa bieg tej karty — wiadomość trafi do jej kolejki'
          : '';
        var n = k ? k.dlugoscKolejki() : 0;
        if (n) {
          wskKolejki.style.display = 'block';
          wskKolejki.textContent = '⏳ ' + (n === 1 ? 'wiadomość w kolejce' : n + ' wiadomości w kolejce')
            + (trwa ? ' — wyślę po zakończeniu biegu' : ' — kliknij, aby wysłać teraz');
          // Rola i kolejność tabulacji jak we wskaźniku panelu głównego: klikalny
          // napis bez nich jest niedostępny z klawiatury.
          wskKolejki.classList.toggle('klikalny', !trwa);
          if (trwa) {
            wskKolejki.removeAttribute('role');
            wskKolejki.removeAttribute('tabindex');
            wskKolejki.title = '';
          } else {
            wskKolejki.setAttribute('role', 'button');
            wskKolejki.setAttribute('tabindex', '0');
            wskKolejki.title = 'Wyślij zaparkowaną wiadomość z kolejki tej karty';
          }
        } else {
          wskKolejki.style.display = 'none';
          wskKolejki.textContent = '';
          wskKolejki.classList.remove('klikalny');
          wskKolejki.removeAttribute('role');
          wskKolejki.removeAttribute('tabindex');
        }
        // Etykieta karty w tytule pola — Operator widzi, do czego pisze.
        var tyt = k ? k.tytul() : '';
        pole.title = 'Pole drugiego czatu' + (tyt ? ' — karta: ' + tyt : '');
      }

      /* Bieg drugiej karty nie emituje 'ea:stan-zmieniony', więc wskaźnik i Stop
         chodzą na własnym, tanim zegarze. Zegar gaśnie razem z panelem. */
      var zegar = setInterval(function () {
        if (!zyje()) { clearInterval(zegar); return; }
        odswiezStanBiegu();
      }, 700);

      opcje.kontener.appendChild(korzen);
      wspolnyStart();
      odswiezStanBiegu();
      dopasujWysokosc();

      return {
        zniszcz: function () {
          martwy = true;
          clearInterval(zegar);
          document.removeEventListener('ea:stan-zmieniony', nasluchStanu);
          if (korzen && korzen.parentNode) korzen.parentNode.removeChild(korzen);
        },
        fokus: function () { try { pole.focus(); } catch(e){ window.__danacoUsterka && window.__danacoUsterka(e, 'eadmin-kompozytor.js:1869'); } }
      };
    }

    if (WTORNY) {
      var uchwyt = zamontujWtorny();
      uchwyt.chipKat = chipKat;
      uchwyt.chipUpr = chipUpr;
      uchwyt.odswiez = function () { odswiezWszystko(false); };
      return uchwyt;
    }
    if (!zamontujGlowny()) return null;
    return {
      chipKat: chipKat,
      chipUpr: chipUpr,
      odswiez: function () { odswiezWszystko(false); }
    };
  }
 /* koniec fabryki */

  function start() { glowny = utworzKompozytor({}); }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', start);
  } else {
    start();
  }
})();
