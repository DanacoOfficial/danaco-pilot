// Copyright (c) 2026 Danaco Official | Danaco Holding Group Sp. z o.o. All rights reserved.
// Use is subject to license terms: see the LICENSE file or https://www.danaco-group.pl
// https://github.com/DanacoOfficial | support@danaco-group.pl
/* ════════════════════════════════════════════════════════════════════
   REANALIZA (Typ E) — stan paska i licznik ZAWRÓĆ
   ════════════════════════════════════════════════════════════════════
   Reanaliza zakresowa przelicza wybrane sekcje sprawy bez restartu
   pipeline'u silnika. Pasek nad czatem pokazuje jej zakres, sekcje
   chronione (GUARD — zapis zablokowany) i pisalne oraz OSOBNY licznik
   ZAWRÓĆ: trzecie ZAWRÓĆ oznacza, że reanaliza wymaga decyzji operatora
   (punkt kontrolny kanonu C-3).

   Wyjęte z hub-protokol.js. Moduł trzyma dwie rzeczy, które da się
   sprawdzić bez przeglądarki:

   1. przejście stanu po zdarzeniu `reanaliza` z serwera (zastosujZdarzenie),
   2. treść paska jako HTML (paskHtml).

   Wstawienie paska w dok czatu, arkusz stylów i nasłuch zdarzeń zostają
   w hub-protokol.js — to jest warstwa widoku.

   Licznik ZAWRÓĆ ma trzy źródła, sprawdzane po kolei: wartość z serwera
   (`zawroc`), jej starsza nazwa (`licznik_zawroc`) i sam sygnał decyzji,
   który podbija licznik o jeden. Kolejność ma znaczenie: gdy serwer podaje
   wartość, sygnał nie może jej podbić drugi raz — i to pilnuje test.

   Stan jest niezmienny: funkcje oddają nowy obiekt, nie poprawiają
   starego. W pliku źródłowym stan był jedną zmienną modyfikowaną w miejscu,
   co przy dwóch równoczesnych zdarzeniach nie dawało się prześledzić.

   Treść pochodzi z serwera (zakres, nazwy komponentów, sekcje, status),
   więc każdy napis idzie przez `wTekscie` — kanoniczną zamianę na encje
   (zrodlo/wartosci-html.js). Plik źródłowy miał tu własną, 30. kopię tej
   samej funkcji.

   Nazwę globalną nadaje `zgodnosc.js`; testy: `testy/reanaliza.test.js`.
   ════════════════════════════════════════════════════════════════════ */
import { wTekscie } from './wartosci-html.js';

/** @typedef {{aktywna: boolean, scope: string, komponenty: string[], zawroc: number,
 *             chronione: string[], pisalne: string[], status: string}} StanReanalizy */

/* Kanon C-3 (MASTER §6.4): sekcje chronione i pisalne, próg eskalacji. */
export const SEKCJE_CHRONIONE = ['terminy', 'ewidencja', 'akta', 'meta'];
export const SEKCJE_PISALNE = ['briefing', 'ryzyko'];
export const ZAWROC_LIMIT = 3;

/** Stan przed pierwszym zdarzeniem i po zmianie sprawy.
 *  @returns {StanReanalizy} */
export function stanPoczatkowy(){
  return {
    aktywna: false,
    scope: 'strategia',
    komponenty: [],
    zawroc: 0,
    chronione: SEKCJE_CHRONIONE.slice(),
    pisalne: SEKCJE_PISALNE.slice(),
    status: '',
  };
}

/** Wartość liczbowa w rozumieniu pliku źródłowego (`!isNaN` + `Number`).
 *  @param {unknown} x */
function liczba(x){
  return x != null && !isNaN(/** @type {number} */ (x));
}

/**
 * Stan po zdarzeniu `reanaliza`. Zdarzenie niebędące obiektem niczego nie
 * zmienia — oddawany jest ten sam stan.
 * @param {StanReanalizy} stan
 * @param {unknown} zdarzenie
 * @returns {StanReanalizy}
 */
export function zastosujZdarzenie(stan, zdarzenie){
  if(!zdarzenie || typeof zdarzenie !== 'object') return stan;
  const d = /** @type {Record<string, any>} */ (zdarzenie);
  const nowy = Object.assign({}, stan, { aktywna: true });
  if(d.scope) nowy.scope = d.scope;
  if(Array.isArray(d.komponenty)) nowy.komponenty = d.komponenty;
  if(Array.isArray(d.sekcje_chronione)) nowy.chronione = d.sekcje_chronione;
  if(Array.isArray(d.sekcje_pisalne)) nowy.pisalne = d.sekcje_pisalne;
  if(liczba(d.zawroc)) nowy.zawroc = Number(d.zawroc);
  else if(liczba(d.licznik_zawroc)) nowy.zawroc = Number(d.licznik_zawroc);
  else if(d.decyzja === 'ZAWROC' || d.decyzja === 'ZAWRÓĆ' || d.zawroc_inkrement){
    nowy.zawroc = (stan.zawroc | 0) + 1;
  }
  if(d.status || d.komunikat) nowy.status = d.status || d.komunikat;
  return nowy;
}

/**
 * Echo lokalne wysyłki Typu E — pasek pokazuje się od razu, zanim serwer
 * dośle zdarzenie.
 * @param {StanReanalizy} stan
 * @param {string} [zakres]
 * @returns {StanReanalizy}
 */
export function echoTypuE(stan, zakres){
  const nowy = Object.assign({}, stan, { aktywna: true });
  if(zakres) nowy.scope = zakres;
  if(!nowy.status) nowy.status = 'Zastrzeżenie przyjęte — reanaliza zakresowa w toku (bez restartu pipeline).';
  return nowy;
}

/** Czy licznik ZAWRÓĆ doszedł do progu decyzji operatora.
 *  @param {StanReanalizy} stan */
export function wymagaDecyzji(stan){
  return Math.max(0, stan.zawroc | 0) >= ZAWROC_LIMIT;
}

/**
 * Treść paska; pusty napis, gdy reanaliza nie jest aktywna.
 * @param {StanReanalizy} stan
 */
export function paskHtml(stan){
  if(!stan.aktywna) return '';
  const z = Math.max(0, stan.zawroc | 0);
  const crit = wymagaDecyzji(stan);
  let pips = '';
  for(let i = 0; i < ZAWROC_LIMIT; i++){
    pips += '<i class="' + (i < z ? ('on' + (crit ? ' crit' : '')) : '') + '"></i>';
  }
  const guardSek = (stan.chronione || []).map(s => '<span class="rz-sek guard" title="Sekcja chroniona — GUARD_SEKCJI blokuje zapis (C-3)">✋ ' + wTekscie(s) + '</span>').join('');
  const writeSek = (stan.pisalne || []).map(s => '<span class="rz-sek write" title="Sekcja pisalna — reanaliza może nadpisać">✎ ' + wTekscie(s) + '</span>').join('');
  const kompTxt = (stan.komponenty && stan.komponenty.length) ? ' · ' + wTekscie(stan.komponenty.join(' + ')) : '';
  return '<div class="rz-row">' +
      '<span class="rz-tag">E · reanaliza</span>' +
      '<span class="rz-scope">' + wTekscie(stan.scope || 'strategia') + kompTxt + '</span>' +
      '<span class="rz-zawroc' + (crit ? ' crit' : '') + '" title="Osobny licznik ZAWRÓĆ reanalizy (C-3) — niezależny od pipeline">' +
        'ZAWRÓĆ <span class="rz-pips">' + pips + '</span> <b>' + z + '/' + ZAWROC_LIMIT + '</b>' +
      '</span>' +
    '</div>' +
    '<div class="rz-guard"><span class="rz-glbl">GUARD ✋</span>' + guardSek + writeSek + '</div>' +
    (stan.status ? '<div class="rz-status">' + wTekscie(stan.status) + '</div>' : '') +
    (crit ? '<div class="rz-status" style="color:var(--red,#C03030);font-weight:600">⚠ 3× ZAWRÓĆ — reanaliza wymaga decyzji operatora (checkpoint).</div>' : '');
}
