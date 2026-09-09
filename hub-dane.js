/* ════════════════════════════════════════════════════════════════════
   DANACO HUB — WARSTWA DOSTĘPU DO DANYCH
   ════════════════════════════════════════════════════════════════════
   Pomiar startu aplikacji (narzedzia/kontrola-ladunku.py):

     żądań 110 · 26 416 KiB
     vault.json          2×  po 11 353 KiB   ← 86% całego ładunku
     /api/biblioteka/list 16×
     /api/skaner/uploads  8×
     /api/lex/items       8×
     /api/szablony        7×

   Powtórzenia nie biorą się z błędu w jednym miejscu, tylko z tego, że
   226 wywołań `fetch` w 36 plikach nie wie o sobie nawzajem. Zamiast
   przepisywać wszystkie, warstwa siada na `window.fetch` i pilnuje dwóch
   rzeczy:

     1. JEDNO ŻĄDANIE W LOCIE NA KLUCZ — dwa równoległe wywołania tego
        samego adresu dostają ten sam wynik z jednego żądania. Zawsze
        bezpieczne: oba i tak biegły w tej samej chwili.
     2. KRÓTKA PAMIĘĆ — odpowiedź na GET jest oddawana kolejnym pytającym
        przez 800 ms. Tyle trwa zbieg wywołań przy starcie; dłużej nie,
        bo dane zmieniają się w tle.

   Znacznik unieważniający (`?v=…`, `?_=…`) nie wchodzi do klucza:
   `vault.json` i `vault.json?v=1788980415053` to ten sam zasób i to
   właśnie ta różnica sprawiała, że plik szedł po sieci dwa razy.

   Poza kluczem zostaje wszystko, co nie jest GET, oraz żądania
   z `cache: 'reload'` — tam pytający jawnie chce świeżego przebiegu.
   ════════════════════════════════════════════════════════════════════ */
(function(){
  'use strict';

  if(window.__danacoDane) return;

  const PAMIEC_MS = 800;
  const POJEMNOSC = 60;   // wpisów w pamięci; starsze ustępują nowym
  const ZNACZNIKI = ['v', '_', 't', 'ts', 'cb', 'nocache'];

  /* Zasoby ciężkie i rzadko zmienne dostają własne okno pamięci: vault.json
     waży 11 MB i przy starcie idzie po sieci dwa razy (hub-core.js i hub-nav.js
     wołają go niezależnie, w odstępie większym niż 800 ms). Świadome
     odświeżenie omija pamięć znacznikiem `cache: 'reload'`. */
  const POLITYKA = [
    [/\/vault\.json$/, 10000],
    [/\/api\/(biblioteka|lex)\//, 3000],
  ];

  function oknoPamieci(sciezka){
    for(const [wzor, ms] of POLITYKA){ if(wzor.test(sciezka)) return ms; }
    return PAMIEC_MS;
  }

  const wLocie = new Map();   // klucz → Promise<Response>
  const pamiec = new Map();   // klucz → { czas, odpowiedz }
  const licznik = { zadania: 0, scalone: 0, zPamieci: 0 };

  const pierwotny = window.fetch.bind(window);

  function klucz(url, init){
    const metoda = ((init && init.method) || 'GET').toUpperCase();
    let adres;
    try {
      adres = new URL(url, location.href);
    } catch(e){
      return metoda + ' ' + String(url);
    }
    ZNACZNIKI.forEach(z => adres.searchParams.delete(z));
    return metoda + ' ' + adres.pathname + adres.search;
  }

  function nadajeSieDoScalenia(url, init){
    const metoda = ((init && init.method) || 'GET').toUpperCase();
    if(metoda !== 'GET') return false;
    if(init && init.cache === 'reload') return false;
    if(init && init.signal) return false;   // własne przerwanie pytającego
    if(init && init.body) return false;
    try {
      return new URL(url, location.href).origin === location.origin;
    } catch(e){
      return false;
    }
  }

  window.fetch = function(zasob, init){
    const url = (typeof zasob === 'string') ? zasob
      : (zasob && zasob.url) ? zasob.url : null;

    if(url === null || !nadajeSieDoScalenia(url, init)){
      licznik.zadania++;
      return pierwotny(zasob, init);
    }

    const k = klucz(url, init);
    const teraz = Date.now();

    const zapisana = pamiec.get(k);
    if(zapisana && (teraz - zapisana.czas) < oknoPamieci(k)){
      licznik.zPamieci++;
      return Promise.resolve(zapisana.odpowiedz.clone());
    }

    const biegnie = wLocie.get(k);
    if(biegnie){
      licznik.scalone++;
      return biegnie.then(o => o.clone());
    }

    licznik.zadania++;
    const obietnica = pierwotny(zasob, init).then(odpowiedz => {
      // Do pamięci trafia wyłącznie odpowiedź udana; błąd ma być powtórzony.
      if(odpowiedz && odpowiedz.ok){
        // Kopia trzyma treść w pamięci karty, więc pamięć ma sufit: przy
        // długiej sesji z wieloma różnymi adresami rosłaby bez końca.
        // Usuwamy najstarszy wpis, nie cały zbiór — inaczej próg działałby
        // jak cykliczne czyszczenie i psuł scalanie tuż po nim.
        if(pamiec.size >= POJEMNOSC){
          const najstarszy = pamiec.keys().next().value;
          if(najstarszy !== undefined) pamiec.delete(najstarszy);
        }
        pamiec.set(k, { czas: Date.now(), odpowiedz: odpowiedz.clone() });
      }
      wLocie.delete(k);
      return odpowiedz;
    }).catch(blad => {
      wLocie.delete(k);
      throw blad;
    });

    wLocie.set(k, obietnica);
    return obietnica.then(o => o.clone());
  };

  window.__danacoDane = {
    statystyki: () => Object.assign({}, licznik,
      { wLocie: wLocie.size, wPamieci: pamiec.size }),
    wyczysc: () => { pamiec.clear(); },
    PAMIEC_MS: PAMIEC_MS,
  };
})();
