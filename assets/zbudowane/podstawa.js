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
  function zainstaluj$3() {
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
  function zainstaluj$2() {
    if (zainstalowana) return false;
    zainstalowana = true;
    const pierwotny = window.fetch.bind(window);
    window.fetch = function(zasob, init) {
      const url = typeof zasob === "string" ? zasob : zasob && zasob.url ? zasob.url : null;
      if (url === null || !nadajeSieDoScalenia(url, init)) {
        licznik.zadania++;
        const metoda = (init && init.method || zasob && zasob.method || "GET").toUpperCase();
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
    korzen.querySelectorAll("div, section, nav, aside, ul, ol, table").forEach((el) => {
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
    const nawigacja = document.querySelector("nav.sb-nav");
    if (!nawigacja || nawigacja.dataset.danacoNawigacja) return;
    nawigacja.dataset.danacoNawigacja = "jeden-przystanek";
    const pozycje = () => Array.from(nawigacja.querySelectorAll("a[href], button")).filter(widocznyElement);
    function ustaw(aktywna) {
      pozycje().forEach((el) => {
        el.tabIndex = el === aktywna ? 0 : -1;
      });
    }
    function odswiez() {
      const lista = pozycje();
      if (!lista.length) return;
      const biezaca = lista.find((el) => el.tabIndex === 0) || nawigacja.querySelector(".sb-link.active") || lista[0];
      ustaw(lista.includes(biezaca) ? biezaca : lista[0]);
    }
    nawigacja.addEventListener("keydown", (e) => {
      const lista = pozycje();
      const i = lista.indexOf(document.activeElement);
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
    nawigacja.addEventListener("focusin", (e) => {
      const el = e.target.closest && e.target.closest("a[href], button");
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
  let zaplanowane = 0;
  function zaplanuj() {
    if (zaplanowane) return;
    zaplanowane = setTimeout(() => {
      zaplanowane = 0;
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
  function zainstaluj$1() {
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
  function zainstaluj() {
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
  const BRAK = "—";
  const NIECZYTELNA = "data nieczytelna";
  const ISO = /^(\d{4})-(\d{2})-(\d{2})/;
  const POLSKI = /^(\d{1,2})[.\-/](\d{1,2})[.\-/](\d{4})$/;
  function zeSkladnikow(rok, miesiac, dzien) {
    const d = new Date(rok, miesiac - 1, dzien);
    if (isNaN(d.getTime())) return null;
    if (d.getFullYear() !== rok || d.getMonth() !== miesiac - 1 || d.getDate() !== dzien) {
      return null;
    }
    return d;
  }
  function parsuj(wartosc) {
    if (wartosc == null || wartosc === "") return null;
    if (wartosc instanceof Date) return isNaN(wartosc.getTime()) ? null : wartosc;
    const tekst = String(wartosc).trim();
    if (!tekst) return null;
    const iso = ISO.exec(tekst);
    if (iso) {
      if (!zeSkladnikow(+iso[1], +iso[2], +iso[3])) return null;
      const reszta = tekst.slice(10);
      if (reszta && /[T ]\d/.test(reszta)) {
        const d2 = new Date(tekst.replace(" ", "T"));
        return isNaN(d2.getTime()) ? null : d2;
      }
      return zeSkladnikow(+iso[1], +iso[2], +iso[3]);
    }
    const pl = POLSKI.exec(tekst);
    if (pl) {
      return zeSkladnikow(+pl[3], +pl[2], +pl[1]);
    }
    const d = new Date(tekst);
    return isNaN(d.getTime()) ? null : d;
  }
  function sformatuj(wartosc, opcje) {
    if (wartosc == null || wartosc === "") return BRAK;
    const d = parsuj(wartosc);
    if (!d) return NIECZYTELNA;
    try {
      return d.toLocaleDateString("pl-PL", opcje || void 0);
    } catch (e) {
      return NIECZYTELNA;
    }
  }
  function sformatujZCzasem(wartosc, opcje) {
    if (wartosc == null || wartosc === "") return BRAK;
    const d = parsuj(wartosc);
    if (!d) return NIECZYTELNA;
    try {
      return d.toLocaleString("pl-PL", opcje || { dateStyle: "short", timeStyle: "short" });
    } catch (e) {
      return NIECZYTELNA;
    }
  }
  function sformatujGodzine(wartosc, opcje) {
    if (wartosc == null || wartosc === "") return BRAK;
    const d = parsuj(wartosc);
    if (!d) return NIECZYTELNA;
    try {
      return d.toLocaleTimeString("pl-PL", opcje || { hour: "2-digit", minute: "2-digit" });
    } catch (e) {
      return NIECZYTELNA;
    }
  }
  function doPola(wartosc) {
    const d = parsuj(wartosc);
    if (!d) return "";
    const dwa = (n) => String(n).padStart(2, "0");
    return dwa(d.getDate()) + "." + dwa(d.getMonth() + 1) + "." + d.getFullYear();
  }
  function dniDo(wartosc) {
    const d = parsuj(wartosc);
    if (!d) return null;
    const dzis = /* @__PURE__ */ new Date();
    dzis.setHours(0, 0, 0, 0);
    const cel = new Date(d.getTime());
    cel.setHours(0, 0, 0, 0);
    return Math.round((cel - dzis) / 864e5);
  }
  function opisDni(dni) {
    if (dni == null) return "termin nieustalony";
    if (dni === 0) return "dziś";
    if (dni === 1) return "jutro";
    if (dni === -1) return "wczoraj — po terminie";
    if (dni < 0) return Math.abs(dni) + " dni po terminie";
    return "za " + dni + " dni";
  }
  function nadajNazwyGlobalne() {
    window.__danacoUsterka = usterka;
    window.__danacoUsterki = usterki;
    window.__danacoData = {
      BRAK,
      NIECZYTELNA,
      parsuj,
      sformatuj,
      sformatujZCzasem,
      sformatujGodzine,
      doPola,
      dniDo,
      opisDni
    };
    window.__danacoDane = {
      statystyki,
      wyczysc: wyczysc$1,
      PAMIEC_MS
    };
    window.__danacoModuly = {
      podstawa: ["usterki", "daty", "dane", "dostepnosc", "trasa"],
      parsery: ["studio-parser", "most-parser"],
      globalneZeZgodnosci: [
        "__danacoUsterka",
        "__danacoUsterki",
        "__danacoData",
        "__danacoDane"
      ]
    };
  }
  zainstaluj$3();
  zainstaluj$2();
  nadajNazwyGlobalne();
  zainstaluj$1();
  zainstaluj();
})();
