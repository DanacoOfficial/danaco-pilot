/* ══════════════════════════════════════════════════════════════════
   PLIK WYTWORZONY — nie edytować.
   Źródło: zrodlo/wejscie.js i moduły obok. Budowa: npm run buduj.
   Poprawka naniesiona tutaj znika przy najbliższej budowie, a bramka
   przed rewizją (narzedzia/kontrola-budowy.py) i tak zgłosi rozjazd.
   ══════════════════════════════════════════════════════════════════ */
(function() {
  "use strict";
  const POJEMNOSC$1 = 200;
  const dziennik = [];
  function zapisz$1(waga, blad, miejsce) {
    try {
      const wpis = {
        czas: (/* @__PURE__ */ new Date()).toISOString(),
        waga,
        miejsce: miejsce || "—",
        rodzaj: blad && blad.name || typeof blad,
        tresc: String(blad && blad.message || blad || "").slice(0, 300),
        slad: blad && blad.stack ? String(blad.stack).split("\n").slice(0, 4).join(" | ") : ""
      };
      dziennik.push(wpis);
      if (dziennik.length > POJEMNOSC$1) dziennik.shift();
      if (waga === "nieobsluzona") console.warn("[usterka]", wpis.miejsce, wpis.tresc);
      else console.debug("[usterka]", wpis.miejsce, wpis.tresc);
    } catch (e) {
    }
  }
  function usterka(blad, miejsce) {
    zapisz$1("pominieta", blad, miejsce);
  }
  function usterki(ile) {
    return dziennik.slice(-(ile || POJEMNOSC$1));
  }
  function zainstaluj$4() {
    window.addEventListener("error", function(e) {
      zapisz$1("nieobsluzona", e.error || e.message, (e.filename || "") + ":" + (e.lineno || 0));
    });
    window.addEventListener("unhandledrejection", function(e) {
      zapisz$1("nieobsluzona", e.reason, "obietnica bez catch");
    });
  }
  const PAMIEC_MS = 800;
  const POJEMNOSC = 60;
  const ZNACZNIKI = ["v", "_", "t", "ts", "cb", "nocache"];
  const BEZ_PAMIECI = ["reload"];
  const MUTACJA_UNIEWAZNIA = /\/api\/|\/vault/;
  const POLITYKA = [
    [/\/vault\.json$/, 1e4],
    [/\/api\/(biblioteka|lex)\//, 3e3]
  ];
  function oknoPamieci(sciezka) {
    for (const [wzor, ms] of POLITYKA) {
      if (wzor.test(sciezka)) return ms;
    }
    return PAMIEC_MS;
  }
  const wLocie = /* @__PURE__ */ new Map();
  const pamiec = /* @__PURE__ */ new Map();
  const licznik = { zadania: 0, scalone: 0, zPamieci: 0, uniewaznienia: 0 };
  function klucz(url, init) {
    const metoda = (init && init.method || "GET").toUpperCase();
    let adres;
    try {
      adres = new URL(url, location.href);
    } catch (e) {
      return metoda + " " + String(url);
    }
    ZNACZNIKI.forEach((z) => adres.searchParams.delete(z));
    return metoda + " " + adres.pathname + adres.search;
  }
  function nadajeSieDoScalenia(url, init) {
    const metoda = (init && init.method || "GET").toUpperCase();
    if (metoda !== "GET") return false;
    if (init && init.signal) return false;
    if (init && init.body) return false;
    try {
      return new URL(url, location.href).origin === location.origin;
    } catch (e) {
      return false;
    }
  }
  function wolnoZPamieci(init) {
    return !(init && BEZ_PAMIECI.indexOf(init.cache) >= 0);
  }
  const statystyki = () => Object.assign(
    {},
    licznik,
    { wLocie: wLocie.size, wPamieci: pamiec.size }
  );
  const wyczysc$1 = () => {
    pamiec.clear();
  };
  let zainstalowana = false;
  function zainstaluj$3() {
    if (zainstalowana) return false;
    zainstalowana = true;
    const pierwotny = window.fetch.bind(window);
    window.fetch = function(zasob, init) {
      const zadanie = (
        /** @type {Request} */
        zasob
      );
      const url = typeof zasob === "string" ? zasob : zadanie && zadanie.url ? zadanie.url : null;
      if (url === null || !nadajeSieDoScalenia(url, init)) {
        licznik.zadania++;
        const metoda = (init && init.method || zadanie && zadanie.method || "GET").toUpperCase();
        if (metoda !== "GET" && MUTACJA_UNIEWAZNIA.test(String(url || ""))) {
          licznik.uniewaznienia++;
          pamiec.clear();
          const bieg = pierwotny(zasob, init);
          bieg.then(() => pamiec.clear(), () => pamiec.clear());
          return bieg;
        }
        return pierwotny(zasob, init);
      }
      const k = klucz(url, init);
      const teraz = Date.now();
      const zapisana = wolnoZPamieci(init) ? pamiec.get(k) : null;
      if (zapisana && teraz - zapisana.czas < oknoPamieci(k)) {
        licznik.zPamieci++;
        return Promise.resolve(zapisana.odpowiedz.clone());
      }
      const biegnie = wLocie.get(k);
      if (biegnie) {
        licznik.scalone++;
        return biegnie.then((o) => o.clone());
      }
      licznik.zadania++;
      const obietnica = pierwotny(zasob, init).then((odpowiedz) => {
        if (odpowiedz && odpowiedz.ok) {
          if (pamiec.size >= POJEMNOSC) {
            const najstarszy = pamiec.keys().next().value;
            if (najstarszy !== void 0) pamiec.delete(najstarszy);
          }
          pamiec.set(k, { czas: Date.now(), odpowiedz: odpowiedz.clone() });
        }
        wLocie.delete(k);
        return odpowiedz;
      }).catch((blad) => {
        wLocie.delete(k);
        throw blad;
      });
      wLocie.set(k, obietnica);
      return obietnica.then((o) => o.clone());
    };
    return true;
  }
  const ZNACZNIK = "danacoDostepnosc";
  function nazwaZOtoczenia(el) {
    const wlasny = el.querySelector("h1, h2, h3, .card-title, .zone-label");
    if (wlasny && wlasny.textContent.trim()) return wlasny.textContent.trim();
    const karta = el.closest(".card, .zone, .sec-box");
    if (karta) {
      const tyt = karta.querySelector(".card-title, .zone-label, h1, h2, h3");
      if (tyt && tyt.textContent.trim()) return tyt.textContent.trim();
    }
    const poprzedni = el.previousElementSibling;
    if (poprzedni && poprzedni.textContent.trim()) return poprzedni.textContent.trim();
    return "";
  }
  function nazwijObszaryPrzewijalne(korzen) {
    const kandydaci = (
      /** @type {NodeListOf<HTMLElement>} */
      korzen.querySelectorAll("div, section, nav, aside, ul, ol, table")
    );
    kandydaci.forEach((el) => {
      if (el.dataset[ZNACZNIK]) return;
      if (el.offsetParent === null) return;
      const st = getComputedStyle(el);
      const przewija = (st.overflowY === "auto" || st.overflowY === "scroll") && el.scrollHeight > el.clientHeight + 4;
      if (!przewija) return;
      el.dataset[ZNACZNIK] = "obszar";
      if (el.tabIndex < 0) el.tabIndex = 0;
      if (!el.getAttribute("aria-label") && !el.getAttribute("aria-labelledby")) {
        const nazwa = nazwaZOtoczenia(el);
        el.setAttribute("aria-label", nazwa ? nazwa.slice(0, 60) : "Obszar przewijalny");
      }
      if (!el.getAttribute("role") && el.tagName === "DIV") {
        el.setAttribute("role", "region");
      }
    });
  }
  function zwiazEtykiety(korzen) {
    korzen.querySelectorAll("label:not([for])").forEach((lab) => {
      if (lab.dataset[ZNACZNIK]) return;
      if (lab.querySelector("input, select, textarea")) return;
      let pole = lab.nextElementSibling;
      if (!(pole && /^(INPUT|SELECT|TEXTAREA)$/.test(pole.tagName))) {
        const rodzic = lab.parentElement;
        pole = rodzic ? rodzic.querySelector("input, select, textarea") : null;
      }
      if (!pole) return;
      if (!pole.id) pole.id = "pole-" + Math.random().toString(36).slice(2, 9);
      lab.setAttribute("for", pole.id);
      lab.dataset[ZNACZNIK] = "etykieta";
    });
  }
  function tekstPrzedPolem(pole) {
    const poprzedni = pole.previousElementSibling;
    if (poprzedni && !/^(INPUT|SELECT|TEXTAREA|BUTTON)$/.test(poprzedni.tagName)) {
      const tekst = (poprzedni.textContent || "").trim();
      if (tekst && tekst.length < 60) return tekst;
    }
    const rodzic = pole.parentElement;
    if (rodzic) {
      const wlasny = Array.from(rodzic.childNodes).filter((n) => n.nodeType === 3).map((n) => n.textContent.trim()).join(" ").trim();
      if (wlasny && wlasny.length < 60) return wlasny;
    }
    return "";
  }
  function nazwijPolaBezEtykiety(korzen) {
    korzen.querySelectorAll("input, select, textarea").forEach((pole) => {
      if (pole.type === "hidden" || pole.dataset[ZNACZNIK]) return;
      const maNazwe = pole.getAttribute("aria-label") || pole.getAttribute("aria-labelledby") || pole.closest("label") || pole.id && document.querySelector('label[for="' + CSS.escape(pole.id) + '"]');
      if (maNazwe) {
        pole.dataset[ZNACZNIK] = "ma-nazwe";
        return;
      }
      const zastepcza = pole.getAttribute("placeholder") || pole.title || tekstPrzedPolem(pole);
      if (zastepcza) {
        pole.setAttribute("aria-label", zastepcza.slice(0, 80));
        pole.dataset[ZNACZNIK] = "z-otoczenia";
      }
    });
  }
  function widocznyElement(el) {
    return el.checkVisibility ? el.checkVisibility({ checkVisibilityCSS: true }) : el.offsetParent !== null;
  }
  let odswiezNawigacje = null;
  function nawigacjaJednymPrzystankiem() {
    const nawigacja = (
      /** @type {HTMLElement} */
      document.querySelector("nav.sb-nav")
    );
    if (!nawigacja || nawigacja.dataset.danacoNawigacja) return;
    nawigacja.dataset.danacoNawigacja = "jeden-przystanek";
    const pozycje = () => Array.from(
      /** @type {NodeListOf<HTMLElement>} */
      nawigacja.querySelectorAll("a[href], button")
    ).filter(widocznyElement);
    function ustaw(aktywna) {
      pozycje().forEach((el) => {
        el.tabIndex = el === aktywna ? 0 : -1;
      });
    }
    function odswiez() {
      const lista = pozycje();
      if (!lista.length) return;
      const biezaca = lista.find((el) => el.tabIndex === 0) || /** @type {HTMLElement} */
      nawigacja.querySelector(".sb-link.active") || lista[0];
      ustaw(lista.includes(biezaca) ? biezaca : lista[0]);
    }
    nawigacja.addEventListener("keydown", (zdarzenie) => {
      const e = (
        /** @type {KeyboardEvent} */
        zdarzenie
      );
      const lista = pozycje();
      const i = lista.indexOf(
        /** @type {HTMLElement} */
        document.activeElement
      );
      if (i < 0) return;
      let cel = null;
      if (e.key === "ArrowDown" || e.key === "ArrowRight") cel = lista[(i + 1) % lista.length];
      else if (e.key === "ArrowUp" || e.key === "ArrowLeft") cel = lista[(i - 1 + lista.length) % lista.length];
      else if (e.key === "Home") cel = lista[0];
      else if (e.key === "End") cel = lista[lista.length - 1];
      if (!cel) return;
      e.preventDefault();
      ustaw(cel);
      cel.focus();
    });
    nawigacja.addEventListener("focusin", (zdarzenie) => {
      const cel = (
        /** @type {HTMLElement} */
        zdarzenie.target
      );
      const el = (
        /** @type {HTMLElement} */
        cel.closest && cel.closest("a[href], button")
      );
      if (el && nawigacja.contains(el)) ustaw(el);
    });
    odswiez();
    odswiezNawigacje = odswiez;
  }
  function przejdz(korzen) {
    try {
      zwiazEtykiety(korzen);
      nazwijPolaBezEtykiety(korzen);
      nazwijObszaryPrzewijalne(korzen);
      nawigacjaJednymPrzystankiem();
      if (odswiezNawigacje) odswiezNawigacje();
    } catch (e) {
      console.warn("[dostępność] przebieg przerwany:", e);
    }
  }
  let zaplanowane = null;
  function zaplanuj() {
    if (zaplanowane) return;
    zaplanowane = setTimeout(() => {
      zaplanowane = null;
      przejdz(document);
    }, 400);
  }
  function start() {
    przejdz(document);
    new MutationObserver(zaplanuj).observe(
      document.body,
      { childList: true, subtree: true }
    );
    if (typeof window.goTab === "function" && !window.goTab.__dostepnoscHooked) {
      const poprzedni = window.goTab;
      window.goTab = function(t) {
        const wynik = poprzedni.apply(this, arguments);
        zaplanuj();
        return wynik;
      };
      window.goTab.__dostepnoscHooked = true;
    }
  }
  function zainstaluj$2() {
    if (document.readyState === "loading") {
      document.addEventListener("DOMContentLoaded", start);
    } else {
      start();
    }
  }
  const KLUCZ = "danaco_route";
  const ZAKLADKI = [
    "pulpit",
    "sprawy",
    "terminy",
    "kalendarz",
    "akta",
    "notatki",
    "zarzadzenia",
    "biblioteka",
    "materialy-pom",
    "wzory-pism",
    "pisma-robocze",
    "edytor-pism",
    "szablony",
    "skaner",
    "ustawienia",
    "konfiguracja-prompt",
    "pozostale",
    "klienci",
    "analityka"
  ];
  function migawka() {
    try {
      const sprawa = window.CURRENT_CASE;
      if (window.__inCaseView === true && sprawa && sprawa.id) {
        const zakladka = document.querySelector(".cv-tab.active[data-tabid]");
        return {
          view: "case",
          caseId: sprawa.id,
          subTab: zakladka ? zakladka.getAttribute("data-tabid") : "pulpit-sprawy"
        };
      }
      for (const sekcja of document.querySelectorAll(".section.active")) {
        if (ZAKLADKI.indexOf(sekcja.id) >= 0) return { view: "tab", tab: sekcja.id };
      }
      const lacze = document.querySelector(".sb-link.active[data-tab]");
      if (lacze) {
        const t = lacze.getAttribute("data-tab");
        if (t) return { view: "tab", tab: t };
      }
    } catch (e) {
      if (window.__danacoUsterka) window.__danacoUsterka(e, "trasa.js:migawka");
    }
    return null;
  }
  function zapisz() {
    const stan = migawka();
    if (!stan) return;
    if (stan.view === "tab" && stan.tab === "pulpit") {
      wyczysc();
      return;
    }
    try {
      sessionStorage.setItem(KLUCZ, JSON.stringify(stan));
    } catch (e) {
      if (window.__danacoUsterka) window.__danacoUsterka(e, "trasa.js:zapisz");
    }
  }
  function wyczysc() {
    try {
      sessionStorage.removeItem(KLUCZ);
    } catch (e) {
      if (window.__danacoUsterka) window.__danacoUsterka(e, "trasa.js:wyczysc");
    }
  }
  function odczytaj() {
    try {
      return JSON.parse(sessionStorage.getItem(KLUCZ) || "null");
    } catch (e) {
      return null;
    }
  }
  function sprawaIstnieje(id) {
    try {
      if (window.__VAULT_BY_FOLDER) {
        return Object.values(window.__VAULT_BY_FOLDER).some((vc) => (vc.id || vc.folder) === id || vc.folder === id);
      }
    } catch (e) {
      if (window.__danacoUsterka) window.__danacoUsterka(e, "trasa.js:sprawaIstnieje");
    }
    return false;
  }
  function przywroc() {
    const stan = odczytaj();
    if (!stan) return;
    try {
      if (stan.view === "case" && stan.caseId && sprawaIstnieje(stan.caseId) && typeof window.enterCaseView === "function") {
        window.enterCaseView(stan.caseId, stan.subTab || "pulpit-sprawy");
      } else if (stan.view === "tab" && stan.tab && stan.tab !== "pulpit" && typeof window.goTab === "function") {
        window.goTab(stan.tab);
      }
    } catch (e) {
      console.warn("[trasa] przywracanie przerwane:", e);
    }
  }
  function zainstaluj$1() {
    window.addEventListener("pagehide", zapisz);
    window.addEventListener("beforeunload", zapisz);
    document.addEventListener("visibilitychange", () => {
      if (document.hidden) zapisz();
    });
    let poKlikniecu = null;
    document.addEventListener("click", () => {
      clearTimeout(poKlikniecu);
      poKlikniecu = setTimeout(zapisz, 400);
    }, true);
    (function czekaj(proba) {
      const magazyn = window.__VAULT_BY_FOLDER && Object.keys(window.__VAULT_BY_FOLDER).length;
      const gotowe = typeof window.goTab === "function" && typeof window.enterCaseView === "function";
      if (magazyn && gotowe) {
        setTimeout(przywroc, 250);
        return;
      }
      if (proba > 80) {
        if (gotowe) przywroc();
        return;
      }
      setTimeout(() => czekaj(proba + 1), 250);
    })(0);
  }
  const arkusz = "/* ════════════════════════════════════════════════════════════════════\n   PULPIT SPRAWY — szerokość kolumn i kolejność kart\n   ════════════════════════════════════════════════════════════════════\n   Arkusz wstrzykiwany przez `zrodlo/drag.js`. Stoi w osobnym pliku, a nie\n   w łańcuchu znakowym w skrypcie, z jednego powodu: stylelint nie widzi\n   CSS-a schowanego w JavaScripcie. Po wyjęciu widzi — i od razu pokazał\n   barwę wpisaną wprost (`rgba(170,135,72,.35)`), która stała tu od\n   początku i nie miała za sobą żadnego tokenu.\n   ════════════════════════════════════════════════════════════════════ */\n\n#pulpit-sprawy .sprawa-grid { position: relative }\n\n/* ── Uchwyt zmiany szerokości ─────────────────────────────────────\n   Szeroki na 20 px, żeby dało się w niego trafić myszą; widoczny pasek\n   ma 3 px. Warstwa liczona od okna, bo uchwyt musi być nad kartami. */\n.__rh {\n  position: absolute;\n  inset-block: 0;\n  width: 20px;\n  transform: translateX(-50%);\n  cursor: col-resize;\n  z-index: calc(var(--dn-warstwa-okno) + 7);\n  display: flex;\n  align-items: stretch;\n  justify-content: center;\n}\n\n.__rh-bar {\n  width: 3px;\n  border-radius: var(--dn-r-xs);\n  pointer-events: none;\n  background: var(--dn-uchwyt-kolumny);\n  transition: background .12s, width .12s;\n}\n\n.__rh:hover .__rh-bar,\n.__rh.act .__rh-bar {\n  background: var(--gold, #aa8748);\n  width: 5px;\n}\n\n/* ── Przeciąganie kart ────────────────────────────────────────────\n   Chwyt tylko na TLE nagłówka karty: przyciski i łącza w nagłówku mają\n   zostać klikalne, inaczej każdy klik zaczynałby przeciąganie. */\n#pulpit-sprawy .ps-col .card .card-head { cursor: grab }\n#pulpit-sprawy .ps-col .card .card-head:active { cursor: grabbing }\n\n#pulpit-sprawy .ps-col .card .card-head button,\n#pulpit-sprawy .ps-col .card .card-head a,\n#pulpit-sprawy .ps-col .card .card-head .card-action { cursor: pointer !important }\n\n/* ── Wskazanie miejsca upuszczenia ───────────────────────────────\n   `!important` zostaje: obrys karty bywa nadpisywany stanem karty\n   (aktywna, zaznaczona), a wskazanie miejsca upuszczenia musi być\n   widoczne niezależnie od tego stanu. */\n.__drop-above {\n  outline: 2px dashed var(--gold, #aa8748) !important;\n  outline-offset: 3px;\n}\n\n.__drop-below {\n  outline: 2px dashed var(--gold, #aa8748) !important;\n  outline-offset: -3px;\n}\n\n.dragging-card {\n  opacity: .25;\n  pointer-events: none;\n}\n";
  const ODSTEP = 18;
  const MIN_SZEROKOSC = 120;
  let trwaZmiana = false;
  let przeciagana = null;
  function wstawArkusz() {
    if (document.getElementById("danaco-drag-css")) return;
    const s = document.createElement("style");
    s.id = "danaco-drag-css";
    s.textContent = arkusz;
    document.head.appendChild(s);
  }
  function ustawUchwyty(siatka) {
    if (trwaZmiana) return;
    siatka.querySelectorAll(".__rh").forEach((u) => u.remove());
    const kolumny = (
      /** @type {HTMLElement[]} */
      Array.from(siatka.children).filter((el) => el.classList.contains("ps-col"))
    );
    if (kolumny.length < 2) return;
    const ramka = siatka.getBoundingClientRect();
    if (ramka.width < 50) return;
    kolumny.slice(0, -1).forEach((kolumna, i) => {
      const kr = kolumna.getBoundingClientRect();
      if (!kr.width) return;
      const uchwyt = document.createElement("div");
      uchwyt.className = "__rh";
      uchwyt.style.left = kr.right - ramka.left + ODSTEP / 2 + "px";
      const pasek = document.createElement("div");
      pasek.className = "__rh-bar";
      uchwyt.appendChild(pasek);
      uchwyt.addEventListener("mousedown", (e) => zacznijZmiane(e, siatka, kolumny, i));
      siatka.appendChild(uchwyt);
    });
  }
  function zacznijZmiane(e, siatka, kolumny, idx) {
    e.preventDefault();
    trwaZmiana = true;
    const uchwyt = (
      /** @type {HTMLElement} */
      e.currentTarget
    );
    uchwyt.classList.add("act");
    const szerokosci = kolumny.map((k) => k.getBoundingClientRect().width);
    const x0 = e.clientX;
    const lewa0 = szerokosci[idx];
    const prawa0 = szerokosci[idx + 1];
    const razem = lewa0 + prawa0;
    const zaznaczenie = document.body.style.userSelect;
    document.body.style.userSelect = "none";
    document.body.style.cursor = "col-resize";
    function wRuchu(ev) {
      const dx = ev.clientX - x0;
      let lewa = lewa0 + dx;
      let prawa = prawa0 - dx;
      if (lewa < MIN_SZEROKOSC) {
        lewa = MIN_SZEROKOSC;
        prawa = razem - MIN_SZEROKOSC;
      }
      if (prawa < MIN_SZEROKOSC) {
        prawa = MIN_SZEROKOSC;
        lewa = razem - MIN_SZEROKOSC;
      }
      szerokosci[idx] = lewa;
      szerokosci[idx + 1] = prawa;
      siatka.style.gridTemplateColumns = szerokosci.map((w) => w + "px").join(" ");
    }
    function naKoniec() {
      document.removeEventListener("mousemove", wRuchu);
      document.removeEventListener("mouseup", naKoniec);
      document.body.style.userSelect = zaznaczenie;
      document.body.style.cursor = "";
      uchwyt.classList.remove("act");
      trwaZmiana = false;
      setTimeout(() => ustawUchwyty(siatka), 60);
    }
    document.addEventListener("mousemove", wRuchu);
    document.addEventListener("mouseup", naKoniec);
  }
  function wyczyscZnak(el) {
    const lista = el ? [el] : Array.from(
      document.querySelectorAll(".__drop-above, .__drop-below")
    );
    lista.forEach((x) => x.classList && x.classList.remove("__drop-above", "__drop-below"));
  }
  function przygotujKarte(karta) {
    if (karta.dataset.danacoDrag) return;
    karta.dataset.danacoDrag = "gotowa";
    const naglowek = (
      /** @type {HTMLElement} */
      karta.querySelector(".card-head")
    );
    if (!naglowek) return;
    naglowek.addEventListener("mousedown", (e) => {
      const cel = (
        /** @type {HTMLElement} */
        e.target
      );
      if (cel.closest('button, a, .card-action, [role="button"]')) return;
      karta.draggable = true;
    });
    naglowek.addEventListener("mouseup", () => {
      if (!przeciagana) karta.draggable = false;
    });
    karta.addEventListener("dragstart", (e) => {
      if (!karta.draggable) {
        e.preventDefault();
        return;
      }
      przeciagana = karta;
      if (e.dataTransfer) e.dataTransfer.effectAllowed = "move";
      requestAnimationFrame(() => karta.classList.add("dragging-card"));
    });
    karta.addEventListener("dragend", () => {
      karta.draggable = false;
      karta.classList.remove("dragging-card");
      przeciagana = null;
      wyczyscZnak();
    });
    karta.addEventListener("dragover", (e) => {
      if (!przeciagana || przeciagana === karta) return;
      e.preventDefault();
      wyczyscZnak();
      const r = karta.getBoundingClientRect();
      karta.classList.add(e.clientY < r.top + r.height / 2 ? "__drop-above" : "__drop-below");
    });
    karta.addEventListener("dragleave", (e) => {
      const skad = (
        /** @type {Node} */
        e.relatedTarget
      );
      if (!karta.contains(skad)) wyczyscZnak(karta);
    });
    karta.addEventListener("drop", (e) => {
      e.preventDefault();
      const nad = karta.classList.contains("__drop-above");
      wyczyscZnak();
      if (!przeciagana || przeciagana === karta) return;
      karta.parentNode.insertBefore(przeciagana, nad ? karta : karta.nextSibling);
    });
  }
  function przejrzyj() {
    const siatki = (
      /** @type {NodeListOf<HTMLElement>} */
      document.querySelectorAll("#pulpit-sprawy .sprawa-grid")
    );
    siatki.forEach((siatka) => {
      ustawUchwyty(siatka);
      if (!siatka.dataset.danacoDragObserwator) {
        siatka.dataset.danacoDragObserwator = "tak";
        new ResizeObserver(() => {
          if (!trwaZmiana) ustawUchwyty(siatka);
        }).observe(siatka);
      }
    });
    const karty = (
      /** @type {NodeListOf<HTMLElement>} */
      document.querySelectorAll("#pulpit-sprawy .ps-col .card")
    );
    karty.forEach(przygotujKarte);
  }
  function zaczep(nazwa, warunek) {
    const globalne = (
      /** @type {any} */
      window
    );
    const fn = globalne[nazwa];
    if (typeof fn !== "function") {
      setTimeout(() => zaczep(nazwa, warunek), 300);
      return;
    }
    if (fn.__danacoDrag) return;
    const poprzedni = fn;
    const owinieta = function(...argumenty) {
      const wynik = poprzedni.apply(this, argumenty);
      if (warunek(argumenty[0])) setTimeout(przejrzyj, 200);
      return wynik;
    };
    owinieta.__danacoDrag = true;
    globalne[nazwa] = owinieta;
  }
  function zainstaluj() {
    wstawArkusz();
    zaczep("goTab", (widok) => !!widok && String(widok).indexOf("pulpit") !== -1);
    zaczep("renderPulpitSprawy", () => true);
    if (document.readyState === "loading") {
      document.addEventListener("DOMContentLoaded", przejrzyj);
    } else {
      przejrzyj();
    }
  }
  const AGENT = "http://127.0.0.1:7755";
  const DOMYSLNE = { source: "duplex", color: "gray", dpi: 300 };
  const CZAS_STATUS = 3500;
  const CZAS_SKANU = 24e4;
  function powiadom(tresc, rodzaj) {
    try {
      (window.toast || window.__pulToast || function() {
      })(tresc, rodzaj || "info");
    } catch (e) {
      if (window.__danacoUsterka) window.__danacoUsterka(e, "skaner-lokalny:powiadom");
    }
  }
  function bajtyZBase64(b64) {
    const bin = atob(b64);
    const u8 = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) u8[i] = bin.charCodeAt(i);
    return u8;
  }
  async function zLimitem(url, opcje, ms) {
    const sterownik = new AbortController();
    const licznik2 = setTimeout(() => sterownik.abort(), ms || 8e3);
    try {
      return await fetch(url, Object.assign({ signal: sterownik.signal }, opcje || {}));
    } finally {
      clearTimeout(licznik2);
    }
  }
  async function stanAgenta() {
    try {
      const r = await zLimitem(AGENT + "/status", { cache: "no-store" }, CZAS_STATUS);
      if (!r.ok) return { agent: false };
      return await r.json();
    } catch (e) {
      return { agent: false, error: String(e) };
    }
  }
  async function skanuj(parametry) {
    const st = await stanAgenta();
    if (!st || !st.agent) {
      powiadom('Agent skanera nie działa. Uruchom „Uruchom-skaner-Danaco.bat" na tym komputerze.', "warn");
      return { ok: false, powod: "brak-agenta" };
    }
    if (st.scanner_ok === false) {
      const ip = st.info && st.info.ip || "?";
      powiadom("Agent działa, ale skaner nie odpowiada (IP " + ip + "). Sprawdź zasilanie / sieć skanera.", "warn");
      return { ok: false, powod: "skaner-milczy" };
    }
    powiadom("Skanuję (ADF duplex)… nie wyjmuj kartek z podajnika.", "info");
    let dane;
    try {
      const r = await zLimitem(AGENT + "/scan", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(parametry || DOMYSLNE)
      }, CZAS_SKANU);
      dane = await r.json();
    } catch (e) {
      powiadom("Błąd skanowania (agent): " + String(e && e.message || e), "warn");
      return { ok: false, powod: "blad-agenta" };
    }
    if (!dane || !dane.ok || !dane.files || !dane.files.length) {
      powiadom("Skan nieudany: " + (dane && dane.error || "brak dokumentów (pusty podajnik?)"), "warn");
      return { ok: false, powod: "brak-dokumentow" };
    }
    let wgrane = 0;
    let nieudane = 0;
    for (const plik of dane.files) {
      try {
        const up = await fetch("/api/skaner/upload", {
          method: "POST",
          headers: {
            "X-Filename": encodeURIComponent(plik.nazwa),
            "Content-Type": "application/pdf"
          },
          body: bajtyZBase64(plik.b64)
        });
        if (up.ok) wgrane++;
        else nieudane++;
      } catch (e) {
        nieudane++;
      }
    }
    powiadom("Zeskanowano " + dane.files.length + " dok. · wgrano " + wgrane + (nieudane ? " · " + nieudane + " błędów" : "") + '. Plik(i) w „Dokumenty" (nieprzypisane).', nieudane ? "warn" : "ok");
    try {
      if (typeof window.docsRepoSetScope === "function") window.docsRepoSetScope("unassigned");
    } catch (e) {
      if (window.__danacoUsterka) window.__danacoUsterka(e, "skaner-lokalny:odswiez");
    }
    return { ok: nieudane === 0, zeskanowane: dane.files.length, wgrane, nieudane };
  }
  function naHtml$1(md) {
    if (!md) return "";
    const lines = String(md).split("\n");
    const out = [];
    let i = 0;
    function isTableRow(s) {
      return /^\s*\|.*\|\s*$/.test(s);
    }
    function isTableSep(s) {
      return /^\s*\|[\s\-:\|]+\|\s*$/.test(s);
    }
    function wPolu(s) {
      let t = String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
      t = t.replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>");
      t = t.replace(/`([^`]+)`/g, "<code>$1</code>");
      return t;
    }
    while (i < lines.length) {
      const ln = lines[i];
      if (isTableRow(ln) && i + 1 < lines.length && isTableSep(lines[i + 1])) {
        const header = ln.trim().replace(/^\||\|$/g, "").split("|").map((s) => s.trim());
        i += 2;
        const rows = [];
        while (i < lines.length && isTableRow(lines[i])) {
          rows.push(lines[i].trim().replace(/^\||\|$/g, "").split("|").map((s) => s.trim()));
          i++;
        }
        out.push('<table style="width:100%;border-collapse:collapse;font:400 var(--dn-fs-base)/1.5 system-ui;margin:8px 0"><thead><tr>' + header.map((h) => '<th style="text-align:left;padding:6px 8px;background:var(--bg-1,#0e0e0e);color:var(--gold-dark,#8a6820);font-weight:600;border-bottom:1px solid var(--border)">' + wPolu(h) + "</th>").join("") + "</tr></thead><tbody>" + rows.map((r) => "<tr>" + r.map((c) => '<td style="padding:6px 8px;border-bottom:1px solid var(--border-subtle);vertical-align:top">' + wPolu(c) + "</td>").join("") + "</tr>").join("") + "</tbody></table>");
        continue;
      }
      if (isTableRow(ln)) {
        const cells = ln.trim().replace(/^\||\|$/g, "").split("|").map((s) => s.trim());
        out.push('<table style="width:100%;border-collapse:collapse;font:400 var(--dn-fs-base)/1.5 system-ui;margin:4px 0"><tr>' + cells.map((c, idx) => '<td style="padding:6px 8px;border-bottom:1px solid var(--border-subtle);vertical-align:top' + (idx === 0 ? ";color:var(--text-3);width:30%" : "") + '">' + wPolu(c) + "</td>").join("") + "</tr></table>");
        i++;
        continue;
      }
      if (/^\s*[-*]\s+/.test(ln)) {
        const items = [];
        while (i < lines.length && /^\s*[-*]\s+/.test(lines[i])) {
          items.push(lines[i].replace(/^\s*[-*]\s+/, "").trim());
          i++;
        }
        out.push('<ul style="margin:6px 0;padding-left:22px;font:400 var(--dn-fs-base)/1.6 system-ui">' + items.map((x) => "<li>" + wPolu(x) + "</li>").join("") + "</ul>");
        continue;
      }
      if (/^\s*\d+\.\s+/.test(ln)) {
        const items = [];
        while (i < lines.length && /^\s*\d+\.\s+/.test(lines[i])) {
          items.push(lines[i].replace(/^\s*\d+\.\s+/, "").trim());
          i++;
        }
        out.push('<ol style="margin:6px 0;padding-left:22px;font:400 var(--dn-fs-base)/1.6 system-ui">' + items.map((x) => "<li>" + wPolu(x) + "</li>").join("") + "</ol>");
        continue;
      }
      const h3m = /^###\s+(.+)$/.exec(ln);
      if (h3m) {
        out.push('<h4 style="font:600 var(--dn-fs-base) system-ui;color:var(--text);margin:12px 0 6px">' + wPolu(h3m[1]) + "</h4>");
        i++;
        continue;
      }
      if (!ln.trim()) {
        i++;
        continue;
      }
      const para = [ln.trim()];
      i++;
      while (i < lines.length && lines[i].trim() && !isTableRow(lines[i]) && !/^\s*[-*]\s+/.test(lines[i]) && !/^\s*\d+\.\s+/.test(lines[i]) && !/^###\s+/.test(lines[i])) {
        para.push(lines[i].trim());
        i++;
      }
      out.push('<p style="font:400 var(--dn-fs-base)/1.6 system-ui;margin:4px 0">' + wPolu(para.join(" ")) + "</p>");
    }
    return out.join("");
  }
  const ZDARZENIA = /\s+on[a-z]+\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi;
  const ADRES_WYKONYWALNY = /\s+(href|src)\s*=\s*(?:"\s*javascript:[^"]*"|'\s*javascript:[^']*'|javascript:[^\s>]*)/gi;
  const STYL_DOZWOLONY = /(text-align|font-size|font-weight|font-style|font-family|color|background-color|text-decoration|line-height|margin-bottom)\s*:\s*[^;]+/gi;
  function bezSkryptow(html) {
    return String(html == null ? "" : html).replace(/<(script|style|meta|link|xml)\b[^>]*>[\s\S]*?<\/\1>/gi, "").replace(/<\/?(script|style|meta|link|xml)\b[^>]*>/gi, "").replace(/<!--[\s\S]*?-->/g, "");
  }
  function bezWykonywalnych(html) {
    return html.replace(ZDARZENIA, "").replace(ADRES_WYKONYWALNY, "");
  }
  function zeStrony(html) {
    let t = bezWykonywalnych(bezSkryptow(html));
    t = t.replace(/\s(class|id)="[^"]*"/gi, "");
    t = t.replace(/style="[^"]*"/gi, (s) => {
      const wlasciwosci = (s.match(STYL_DOZWOLONY) || []).join(";");
      return wlasciwosci ? `style="${wlasciwosci}"` : "";
    });
    return t;
  }
  function zWorda(html) {
    let t = bezSkryptow(html);
    t = t.replace(/<o:p\b[^>]*>[\s\S]*?<\/o:p>/gi, "");
    t = t.replace(/<\/?(o|w|m|v):[^>]+>/gi, "");
    t = t.replace(/<\/?(span|font)\b[^>]*>/gi, "");
    t = bezWykonywalnych(t);
    t = t.replace(/\s(class|id|lang|dir|style)="[^"]*"/gi, "");
    t = t.replace(/<p\b[^>]*>\s*<\/p>/gi, "");
    return t;
  }
  function zbuduj(c, vc) {
    c = c || {};
    const kd = vc && vc.klient_dane || {};
    const sd = vc && vc.sprawa_dane || {};
    const docs = vc && vc.dokumenty || [];
    const sf = vc && vc.stan_faktyczny || [];
    const zar = vc && vc.zarzuty || [];
    const dow = vc && vc.dowody || [];
    const strat = vc && vc.strategia || [];
    const ryz = vc && vc.ryzyka || [];
    const ter = vc && vc.terminy || [];
    const todo = vc && vc.todo || [];
    const orz = vc && vc.orzecznictwo || [];
    const dziennik2 = vc && vc.dziennik || [];
    const pisma = vc && vc.pisma || [];
    const sesje = vc && vc.sesje_claude || [];
    let s = "# KONTEKST SPRAWY · " + (c.sygnatura || c.folder || "—") + "\n\n";
    s += "## IDENTYFIKACJA\n";
    s += "- Sygnatura: " + (c.sygnatura || "—") + "\n";
    s += "- Sąd / Organ: " + (c.sad || c.organ || "—") + (sd.wydzial ? " · " + sd.wydzial : "") + "\n";
    s += "- Sędzia / referent: " + (sd.sedzia || "—") + "\n";
    s += "- Rodzaj sprawy: " + (c.rodzaj || "—") + " · reżim: **" + (c.rezim || "—") + "**\n";
    s += "- Strona / uczestnik: " + ((kd.typ === "firma" ? kd.firma : (kd.imie || "") + " " + (kd.nazwisko || "")).trim() || c.klient || "—") + " (rola: " + (c.rola || "—") + ")\n";
    if (kd.pesel || kd.nip) s += "- " + (kd.typ === "firma" ? "NIP" : "PESEL") + ": " + (kd.pesel || kd.nip) + "\n";
    if (kd.adres) s += "- Adres do doręczeń: " + [kd.adres, (kd.kod_pocztowy || "") + " " + (kd.miasto || "")].filter((x) => x.trim()).join(", ") + "\n";
    s += "- Strona przeciwna: " + (c.strona_przeciw || "—") + (sd.pelnomocnik_przeciw ? " (pełn. " + sd.pelnomocnik_przeciw + ")" : "") + "\n";
    s += "- WPS: " + (sd.wps || "n/d") + "\n";
    s += "- Etap procesowy: " + (c.etap || "—") + " · status: " + (sd.status_sprawy || "aktywna") + "\n";
    if (sd.data_wszczecia) s += "- Wszczęcie: " + sd.data_wszczecia + "\n";
    if (docs.length) {
      s += "\n## DOKUMENTY W AKTACH (" + docs.length + ")\n";
      s += '_Lista dokumentów to METADANE. **Pełna treść każdego dokumentu jest dołączona NIŻEJ w sekcji `# ZAŁĄCZNIK · PEŁNA TREŚĆ AKT SPRAWY`** (jeśli operator pobrał brief w wariancie "Brief + treść akt"). Używaj identyfikatorów D-XX z poniższej listy w pinpointach. Numery stron PDF oznaczone w treści `--- str. N ---`._\n\n';
      docs.forEach((d) => {
        s += "- **" + d.id + "** [" + d.cat + "] " + d.nazwa + " (" + (d.data_modyfikacji || "—") + ", " + (d.rozmiar_kb || 0) + " KB)";
        if (d.kluczowy) s += " ★";
        if (d.pismo_typ) s += " · typ: " + d.pismo_typ;
        if (d.watek_id) s += " · wątek: " + d.watek_id;
        s += "\n";
      });
      s += "\n_Jeśli brak sekcji `# ZAŁĄCZNIK` — operator pobrał tylko brief. Wtedy zaznacz w odpowiedzi co da się odtworzyć z metadanych vs co wymaga lektury dokumentu (`do weryfikacji w dokumencie`). NIE zmyślaj treści._\n";
    }
    if (sf.length) {
      s += "\n## DOTYCHCZASOWY STAN FAKTYCZNY (" + sf.length + ")\n";
      sf.forEach((x) => {
        s += "- " + (x.data || "—") + " | " + (x.fakt || x.t || "") + (x.pinpoint ? " (" + x.pinpoint + ")" : "") + "\n";
      });
    }
    if (zar.length) {
      s += "\n## DOTYCHCZASOWE ZARZUTY (" + zar.length + ")\n";
      zar.forEach((z) => {
        s += "- " + (z.nr || "?") + ". " + (z.podstawa || "") + " — " + (z.tresc || "") + "\n";
      });
    }
    if (dow.length) {
      s += "\n## DOWODY KLUCZOWE (" + dow.length + ")\n";
      dow.forEach((d) => {
        s += "- " + (d.id || "?") + " | " + (d.nazwa || "") + " — " + (d.rola || "") + "\n";
      });
    }
    if (strat.length) {
      s += "\n## DOTYCHCZASOWA STRATEGIA\n";
      strat.forEach((st) => {
        s += "- " + (st.wariant || "?") + " (p=" + (st.prawdopodobienstwo || "—") + "): " + (st.cel || "") + "\n";
      });
    }
    if (ryz.length) {
      s += "\n## DOTYCHCZASOWE RYZYKA\n";
      ryz.forEach((r) => {
        s += "- [" + (r.poziom || "średnie") + "] " + (r.opis || "") + "\n";
      });
    }
    if (ter.length) {
      s += "\n## OBECNE TERMINY (" + ter.length + ")\n";
      ter.forEach((t) => {
        s += "- " + (t.data || "—") + " | " + (t.rodzaj || t.typ || "") + " | " + (t.opis || t.label || "") + "\n";
      });
    }
    if (todo.filter((t) => !t.zakonczone).length) {
      s += "\n## OTWARTE ZADANIA OPERATORA\n";
      todo.filter((t) => !t.zakonczone).forEach((t) => {
        s += "- " + (t.deadline || "—") + " [" + (t.priorytet || "sredni") + "] " + (t.tresc || "") + "\n";
      });
    }
    if (orz.length) {
      s += "\n## ZGROMADZONE ORZECZNICTWO (" + orz.length + ")\n";
      orz.forEach((o) => {
        s += "- " + (o.sygnatura || "?") + " | " + (o.sad || "") + " | " + (o.teza || "").slice(0, 200) + "\n";
      });
    }
    if (dziennik2.length) {
      s += "\n## OSTATNIE CZYNNOŚCI W SPRAWIE (max 10)\n";
      dziennik2.slice().sort((a, b) => (b.data || "").localeCompare(a.data || "")).slice(0, 10).forEach((d) => {
        s += "- " + (d.data || "—") + " | " + (d.typ || "") + " | " + (d.opis || "") + "\n";
      });
    }
    if (pisma.length) {
      s += "\n## PISMA W SPRAWIE (" + pisma.length + ")\n";
      pisma.forEach((p) => {
        s += "- " + (p.id || "?") + " | " + (p.tytul || p.typ || "") + " | " + (p.status || "draft") + " | " + (p.data || "") + "\n";
      });
    }
    if (sesje.length) {
      s += "\n## OSTATNIE SESJE Z CLAUDE.AI (audit trail, max 5)\n";
      sesje.slice(-5).forEach((s2) => {
        s += "- " + (s2.data || "").slice(0, 16) + " | " + (s2.preset || s2.preset_lab || "") + " | " + (s2.status || "") + "\n";
      });
    }
    return s;
  }
  const SLOWA_PYTAJACE = ["czy", "kiedy", "dlaczego", "jak", "gdzie", "kto", "co", "ile"];
  function filtrujWtracenia(tekst, lista) {
    let t = String(tekst == null ? "" : tekst);
    const slowa = String(lista || "").split(",").map((w) => w.trim()).filter(Boolean).sort((a, b) => b.length - a.length);
    slowa.forEach((w) => {
      const wz = w.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
      t = t.replace(new RegExp("(^|[\\s,;])" + wz + "(?=$|[\\s,;.!?…])", "gi"), "$1");
    });
    return t.replace(/\s{2,}/g, " ").replace(/\s+([,.;!?…])/g, "$1").replace(/([,;])(?:\s*[,;])+/g, "$1").replace(/^[\s,;]+/, "").trim();
  }
  function przetworzFraze(surowa, ustawienia) {
    const u = ustawienia || {};
    let t = String(surowa == null ? "" : surowa).trim();
    if (u.dyk_wtracenia) t = filtrujWtracenia(t, u.dyk_wtracenia_lista);
    if (!t) return "";
    if (u.dyk_zdania || u.dyk_interpunkcja) {
      t = t.charAt(0).toUpperCase() + t.slice(1);
    }
    if (u.dyk_interpunkcja && !/[.!?…:;]$/.test(t)) {
      const pierwsze = (t.split(/\s+/)[0] || "").toLowerCase().replace(/[^a-ząćęłńóśźż]/g, "");
      t += SLOWA_PYTAJACE.indexOf(pierwsze) >= 0 ? "?" : ".";
    }
    return t;
  }
  const ENCJE = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };
  function wTekscie(wartosc) {
    return String(wartosc == null ? "" : wartosc).replace(/[&<>"']/g, (z) => ENCJE[z]);
  }
  function bezZnacznikow(s) {
    return String(s || "").replace(/^#{1,4}\s*/gm, "").replace(/\*\*([^*]+)\*\*/g, "$1").replace(/\*([^*]+)\*/g, "$1").replace(/`([^`]+)`/g, "$1").replace(/^\s*[-•]\s+/gm, "").replace(/\s+/g, " ").trim();
  }
  function naHtml(s) {
    let t = wTekscie(String(s || "").trim());
    t = t.replace(
      /^#{1,4}\s*(.+)$/gm,
      '<div style="font:600 var(--dn-fs-sm) system-ui;color:var(--gold-dark,#8a6a33);text-transform:uppercase;letter-spacing:.8px;margin:10px 0 4px">$1</div>'
    ).replace(/\*\*([^*]+):\*\*/g, '<span style="font:600 var(--dn-fs-sm) system-ui;color:var(--gold-dark,#8a6a33)">$1:</span>').replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>").replace(/\*([^*\n]+)\*/g, "<em>$1</em>").replace(/`([^`]+)`/g, '<code style="background:var(--gold-ghost,#f6efe0);padding:1px 5px;border-radius:var(--dn-r-xs);font:500 var(--dn-fs-sm) monospace">$1</code>').replace(/^\s*[-•]\s+(.+)$/gm, '<div style="display:flex;gap:8px;margin:2px 0"><span style="color:var(--gold,#aa8748)">▸</span><span>$1</span></div>');
    return t.split(/\n{2,}/).map((b) => {
      b = b.trim();
      if (!b) return "";
      if (b.startsWith("<div")) return b;
      return '<div style="margin:5px 0">' + b.replace(/\n/g, "<br>") + "</div>";
    }).join("");
  }
  function nadajNazwyGlobalne() {
    window.__danacoUsterka = usterka;
    window.__danacoUsterki = usterki;
    window.__danacoDane = {
      statystyki,
      wyczysc: wyczysc$1,
      PAMIEC_MS
    };
    window.__skanAgentStatus = stanAgenta;
    window.__skanLokalny = skanuj;
    window.__crsMdMiniHtml = naHtml$1;
    window.__danacoWklejkaZeStrony = zeStrony;
    window.__danacoWklejkaZWorda = zWorda;
    window.__buildProtokolContext = zbuduj;
    window.__danacoPrzetworzFraze = przetworzFraze;
    window.danacoSumMdToHtml = naHtml;
    window.danacoSumStripMd = bezZnacznikow;
    window.__danacoModuly = {
      podstawa: [
        "usterki",
        "dane",
        "dostepnosc",
        "trasa",
        "skaner-lokalny",
        "drag",
        "markdown-mini",
        "wklejony-html",
        "kontekst-sprawy",
        "dyktowanie",
        "streszczenia"
      ],
      wspolne: ["daty", "studio-parser", "most-parser", "wartosci-html"],
      globalneZeZgodnosci: [
        "__danacoUsterka",
        "__danacoUsterki",
        "__danacoDane",
        "__skanAgentStatus",
        "__skanLokalny",
        "__crsMdMiniHtml",
        "__danacoWklejkaZeStrony",
        "__danacoWklejkaZWorda",
        "__buildProtokolContext",
        "__danacoPrzetworzFraze",
        "danacoSumMdToHtml",
        "danacoSumStripMd"
      ]
    };
  }
  zainstaluj$4();
  zainstaluj$3();
  nadajNazwyGlobalne();
  zainstaluj$2();
  zainstaluj$1();
  zainstaluj();
})();
