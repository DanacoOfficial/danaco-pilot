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
   Warstwa nie jest jedyną, która owija `window.fetch`: `hub-core.js`
   zakłada na nią własną pamięć GET (30 s dla list, 4 s dla vault)
   i czyści ją po każdej mutacji `/api/` i `/vault`. Czyści jednak
   WYŁĄCZNIE swoją. Bez tego samego odruchu tutaj zapis sprawy szedł
   do serwera, a kolejny odczyt `vault.json` wracał ze starej kopii
   z tej warstwy — przez pełne 10 sekund okna pamięci. Dlatego mutacja
   na `/api/` albo `/vault` czyści pamięć tej warstwy dwa razy: przed
   wysłaniem i po odpowiedzi (żądanie, które wystartowało w międzyczasie,
   nie ma prawa zostawić po sobie stanu sprzed zapisu).

   Nazwę globalną (`window.__danacoDane`) nadaje `zgodnosc.js`.
   ════════════════════════════════════════════════════════════════════ */

const PAMIEC_MS = 800;
const POJEMNOSC = 60;   // wpisów w pamięci; starsze ustępują nowym
const ZNACZNIKI = ['v', '_', 't', 'ts', 'cb', 'nocache'];

/* Dyrektywa, przy której pytający jawnie chce świeżego przebiegu i warstwa
   schodzi z drogi. Uzasadnienie, dlaczego tylko ta — w nagłówku. */
const BEZ_PAMIECI = ['reload'];

/* Adresy, których mutacja unieważnia całą pamięć odczytów. */
const MUTACJA_UNIEWAZNIA = /\/api\/|\/vault/;

/* Zasoby ciężkie i rzadko zmienne dostają własne okno pamięci: vault.json
   waży 11 MB i przy starcie idzie po sieci dwa razy (hub-core.js i hub-nav.js
   wołają go niezależnie, w odstępie większym niż 800 ms). Świadome
   odświeżenie omija pamięć znacznikiem `cache: 'reload'`. */
/** @type {Array<[RegExp, number]>} */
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

  const pierwotny = window.fetch.bind(window);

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
      if(metoda !== 'GET' && MUTACJA_UNIEWAZNIA.test(String(url || ''))){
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
