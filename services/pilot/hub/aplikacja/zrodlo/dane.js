// Copyright (c) 2026 Danaco Official | Danaco Holding Group Sp. z o.o. All rights reserved.
// Use is subject to license terms: see the LICENSE file or https://www.danaco-group.pl
// https://github.com/DanacoOfficial | support@danaco-group.pl
/* ════════════════════════════════════════════════════════════════════
   WARSTWA DOSTĘPU DO DANYCH — moduł
   ════════════════════════════════════════════════════════════════════
   Pomiar startu aplikacji (narzedzia/kontrola-ladunku.py) pokazał 110
   żądań, w tym `vault.json` dwa razy oraz kilkanaście powtórzeń tych
   samych wywołań listujących. Powtórzenia nie biorą się z błędu
   w jednym miejscu, tylko z tego, że 226 wywołań `fetch` w 36 plikach
   nie wie o sobie nawzajem. Zamiast przepisywać wszystkie, warstwa
   siada na `window.fetch` i pilnuje dwóch rzeczy:

     1. JEDNO ŻĄDANIE W LOCIE NA KLUCZ — dwa równoległe wywołania tego
        samego adresu dostają ten sam wynik z jednego żądania. Zawsze
        bezpieczne: oba i tak biegły w tej samej chwili.
     2. KRÓTKA PAMIĘĆ — odpowiedź na GET jest oddawana kolejnym pytającym
        przez 800 ms. Tyle trwa zbieg wywołań przy starcie; dłużej nie,
        bo dane zmieniają się w tle.

   Znacznik unieważniający (`?v=…`, `?_=…`) nie wchodzi do klucza:
   `vault.json` i `vault.json?v=1788980415053` to ten sam zasób i to
   właśnie ta różnica sprawiała, że plik szedł po sieci dwa razy.

   Świadome odświeżenie omija pamięć znacznikiem `cache: 'reload'` — i tylko
   nim. To nie jest przeoczenie, tylko pomiar: `no-store` stoi w tej bazie
   przy wywołaniach startowych jako nawyk, nie jako żądanie świeżości
   (`__loadVaultFromServer` w `hub-core.js` woła tak `vault.json` przy każdym
   uruchomieniu). Potraktowanie go jako obejścia pamięci kosztowało w pomiarze
   drugie pobranie `vault.json` — 269 KiB — oraz pięć powtórzonych wywołań
   listujących. Umowa jest więc jedna i wyrażona wprost: kto chce świeżego
   przebiegu, pisze `cache: 'reload'`; tak robią odświeżanie cykliczne
   i `reloadVault`.

   Dyrektywa wyłącza punkt 2, a nie punkt 1. To rozróżnienie jest istotne:
   „nie podawaj mi kopii sprzed chwili" znaczy co innego niż „wyślij dwa
   identyczne żądania w tej samej milisekundzie". Pytający dostaje odpowiedź
   z bieżącego przebiegu sieciowego — także wtedy, gdy ten przebieg zamówił
   ktoś inny ułamek sekundy wcześniej.

   ── Unieważnianie po zapisie ──────────────────────────────────────
   Mutacja na `/api/` albo `/vault` czyści pamięć dwa razy: przed wysłaniem
   i po odpowiedzi (żądanie, które wystartowało w międzyczasie, nie ma
   prawa zostawić po sobie stanu sprzed zapisu). Bez tego zapis sprawy szedł
   do serwera, a kolejny odczyt `vault.json` wracał ze starej kopii — przez
   pełne 10 sekund okna pamięci.

   Wyjątkiem są zapytania o stan wysyłane metodą POST, które niczego nie
   zapisują (ODCZYTY_POST niżej). Dwa takie idą przy każdym starcie Huba,
   ok. 300 ms po pierwszym pobraniu `vault.json`; traktowane jak zapis
   kasowały pamięć zaraz po tym, jak magazyn do niej trafił, i hub-docs
   pobierał `vault.json` po sieci drugi raz — 269 KiB w ośmiu przebiegach
   diagnostycznych na dziesięć.

   ── Jedna pamięć, nie dwie ────────────────────────────────────────
   Do 10 września 2026 `hub-core.js` zakładał na tę warstwę DRUGĄ pamięć
   GET: 30 s dla list, 4 s dla `vault.json`, z własnym unieważnianiem.
   Dwie pamięci miały dwie umowy — tamta nie znała `cache: 'reload'`, więc
   świadome odświeżenie w ciągu 4 s od poprzedniego odczytu dostawało kopię,
   a to, czy stan był świeży, zależało od tego, która pamięć trafiła
   pierwsza. Okna list przeszły tutaj, do tablicy POLITYKA; okno `vault.json`
   zostało 10 s, bo tyle i tak obowiązywało, gdy tamta pamięć wygasała.

   ── Strażnik sesji (401) ──────────────────────────────────────────
   Też przeniesiony z hub-core.js, gdzie był osobną warstwą na
   `window.fetch`. Wygasła sesja daje 401 na każdym wywołaniu danych,
   a moduły ponawiały je dziesiątkami (audyt: 53 żądania po 401).
   Pierwsze 401 na adresie danych przekierowuje RAZ do /login, a odpowiedź
   wraca do wołającego bez zmian. Działa tylko przy serwerze (http/https)
   i nie na samej stronie logowania — tak jak dotąd.

   Nazwę globalną (`window.__danacoDane`) nadaje `zgodnosc.js`.
   ════════════════════════════════════════════════════════════════════ */
import { usterka } from './usterki.js';

const PAMIEC_MS = 800;
const POJEMNOSC = 60;   // wpisów w pamięci; starsze ustępują nowym
const ZNACZNIKI = ['v', '_', 't', 'ts', 'cb', 'nocache'];

/* Dyrektywa, przy której pytający jawnie chce świeżego przebiegu i warstwa
   schodzi z drogi. Uzasadnienie, dlaczego tylko ta — w nagłówku. */
const BEZ_PAMIECI = ['reload'];

/* Adresy, których mutacja unieważnia całą pamięć odczytów. */
const MUTACJA_UNIEWAZNIA = /\/api\/|\/vault/;

/* Zapytania POST, które tylko czytają — nie unieważniają pamięci. Każdy wpis
   sprawdzony po stronie serwera, nie wywnioskowany z nazwy:
   - /api/ocr/bulk-status — serwer_hub.py `_bulk_ocr_status`: migawka stanu
     zadania OCR pod blokadą, bez zapisu. Odpytywany w pętli, póki trwa
     zbiorczy OCR — każde odpytanie kasowało dotąd całą pamięć.
   - /api/udostepnienia/stan — hub_udostepnienia.py `obsluz_stan`: stan
     udostępnienia rozmowy (plakietka po odświeżeniu), bez zapisu.
   Lista jest wąska z założenia: adres spoza niej jest traktowany jak zapis,
   bo pomyłka w tę stronę kosztuje jedno pobranie, a w przeciwną — stary stan
   po zapisie. */
const ODCZYTY_POST = /\/api\/(ocr\/bulk-status|udostepnienia\/stan)(\?|$)/;

/* Zasoby ciężkie i rzadko zmienne dostają własne okno pamięci. Pierwsze
   dopasowanie wygrywa, więc węższy wzorzec stoi wyżej.

   - Listy (szablony, wgrane skany, pozycje LEX, biblioteka): 30 s. Woła je
     przy starcie po kilka modułów niezależnie od siebie; okno i lista
     adresów przeszły z pamięci, która do 10 września siedziała w hub-core.js.
     Zapis na `/api/` czyści pamięć, więc 30 s nie opóźnia własnych zmian.
   - vault.json: 10 s. Waży 11 MB, a hub-core.js i hub-nav.js wołają go
     niezależnie, w odstępie większym niż 800 ms.
   - Pozostałe wywołania biblioteki i LEX: 3 s.

   Świadome odświeżenie omija każde z tych okien znacznikiem `cache: 'reload'`. */
/** @type {Array<[RegExp, number]>} */
const POLITYKA = [
  [/ \/api\/(szablony(\?|$)|skaner\/uploads|lex\/items|biblioteka\/list)/, 30000],
  [/\/vault\.json$/, 10000],
  [/\/api\/(biblioteka|lex)\//, 3000],
];

/* Adresy danych, na których 401 znaczy „sesja wygasła". */
const ADRES_DANYCH = /\/api\/|\/vault(\.json|-full)|\/pliki\//;
let przekierowano = false;

/** @param {Response} odpowiedz @param {unknown} zasob */
function straznikSesji(odpowiedz, zasob){
  if(przekierowano || !odpowiedz || odpowiedz.status !== 401) return;
  const z = /** @type {any} */ (zasob);
  const url = String((z && (z.url || z)) || '');
  if(!ADRES_DANYCH.test(url)) return;
  if(location.pathname.indexOf('/login') >= 0) return;
  przekierowano = true;
  console.warn('[DANACO] 401 — sesja wygasła, przekierowanie do logowania');
  setTimeout(() => {
    try { location.href = '/login'; } catch(e){ usterka(e, 'zrodlo/dane.js:straznikSesji'); }
  }, 50);
}

function oknoPamieci(sciezka){
  for(const [wzor, ms] of POLITYKA){ if(wzor.test(sciezka)) return ms; }
  return PAMIEC_MS;
}

const wLocie = new Map();   // klucz → Promise<Response>
const pamiec = new Map();   // klucz → { czas, odpowiedz }
const licznik = { zadania: 0, scalone: 0, zPamieci: 0, uniewaznienia: 0 };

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
  if(init && init.signal) return false;   // własne przerwanie pytającego
  if(init && init.body) return false;
  try {
    return new URL(url, location.href).origin === location.origin;
  } catch(e){
    return false;
  }
}

/* Czy pytającemu wolno oddać odpowiedź zapamiętaną wcześniej. */
function wolnoZPamieci(init){
  return !(init && BEZ_PAMIECI.indexOf(init.cache) >= 0);
}

export const statystyki = () => Object.assign({}, licznik,
  { wLocie: wLocie.size, wPamieci: pamiec.size });

export const wyczysc = () => { pamiec.clear(); };

export { PAMIEC_MS };

/* Podmiana `window.fetch`. Wołana raz, z punktu wejścia; powtórne
   wywołanie nie robi nic, żeby nie owinąć podmienionej już funkcji
   po raz drugi. */
let zainstalowana = false;

export function zainstaluj(){
  if(zainstalowana) return false;
  zainstalowana = true;

  const natywny = window.fetch.bind(window);
  // Strażnik sesji tylko przy serwerze — otwarta z dysku (file://) aplikacja
  // nie ma sesji ani strony logowania.
  const trybSerwera = location.protocol === 'http:' || location.protocol === 'https:';
  /** @type {(zasob: any, init?: any) => Promise<Response>} */
  const pierwotny = trybSerwera
    ? (zasob, init) => natywny(zasob, init).then(o => { straznikSesji(o, zasob); return o; })
    : natywny;

  window.fetch = function(zasob, init){
    // `zasob` bywa napisem, obiektem Request albo URL — tylko dwa pierwsze
    // niosą adres w postaci, której warstwa tu potrzebuje.
    const zadanie = /** @type {Request} */ (zasob);
    const url = (typeof zasob === 'string') ? zasob
      : (zadanie && zadanie.url) ? zadanie.url : null;

    if(url === null || !nadajeSieDoScalenia(url, init)){
      licznik.zadania++;
      const metoda = ((init && init.method)
        || (zadanie && zadanie.method) || 'GET').toUpperCase();
      const adres = String(url || '');
      if(metoda !== 'GET' && MUTACJA_UNIEWAZNIA.test(adres) && !ODCZYTY_POST.test(adres)){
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

  return true;
}
