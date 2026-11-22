// Copyright (c) 2026 Danaco Official | Danaco Holding Group Sp. z o.o. All rights reserved.
// Use is subject to license terms: see the LICENSE file or https://www.danaco-group.pl
// https://github.com/DanacoOfficial | support@danaco-group.pl
/* ════════════════════════════════════════════════════════════════════
   KONFIGURACJA SILNIKA — rygor, reżim, tryb pracy, agenci
   ════════════════════════════════════════════════════════════════════
   Każda instrukcja wysyłana do silnika zaczyna się od trzech rozstrzygnięć:
   jakim rygorem pisać (progi LEX i stylu), w jakim reżimie procesowym
   i w jakim trybie pracy. Każde ma trzy piętra, sprawdzane po kolei:

     sprawa w magazynie  →  ustawienia operatora (settings.crs)  →  domyślne

   Wyjęte z hub-protokol.js. Konfiguracja CRS wchodzi parametrem, nie
   z `window.__DANACO_SETTINGS` — kolejność pięter da się wtedy sprawdzić
   w Node, bez uruchamiania Huba.

   Dwie rzeczy zapisane testem, bo nie są oczywiste:

   1. Rygor spoza tablicy progów (literówka w magazynie albo w ustawieniach)
      spada piętro niżej, zamiast przejść dalej. Przepuszczony, wywracałby
      blok rygoru na `undefined.pokaz_artykul` — a ten blok idzie do KAŻDEJ
      instrukcji dla silnika. Tablica jest sprawdzana własnymi kluczami,
      nie przez `obiekt[klucz]`: rygor „toString" przechodził tamtędy jako
      prawdziwy.
   2. Reżim i tryb pracy z USTAWIEŃ nie są sprawdzane z listą dozwolonych,
      tylko te ze sprawy. Tak było w pliku źródłowym i tak zostało — przy
      wyjmowaniu do modułu zachowanie się nie zmienia; test to dokumentuje.

   Nazwy globalne nadaje `zgodnosc.js`; testy: `testy/konfiguracja-silnika.test.js`.
   ════════════════════════════════════════════════════════════════════ */

/**
 * @typedef {{domyslny_rygor?: string, domyslny_rezim?: string, tryb_pracy?: string,
 *            agenci?: Record<string, {aktywny?: boolean, instrukcje?: unknown}>}} KonfiguracjaCrs
 * @typedef {{rygor?: string, rezim?: string, tryb_pracy?: string,
 *            sprawa_dane?: {rygor?: string, rezim?: string}}} SprawaSilnika
 */

/* Progi rygoru — skąd liczby: SKILL.md silnika, sekcja 6. */
export const PROGI_LEX = {
  'liberalny':  { pokaz_artykul: 3,  wzmocnij: 5,  znajdz_linie: 1, pokaz_komentarz: 0 },
  'rygor':      { pokaz_artykul: 5,  wzmocnij: 10, znajdz_linie: 3, pokaz_komentarz: 2 },
  'sciezka_sn': { pokaz_artykul: 10, wzmocnij: 20, znajdz_linie: 5, pokaz_komentarz: 4 },
};
export const PROGI_STYL = {
  'liberalny':  { hedging_max: 3, intro_min: 2,  formula_density: 0.5, mosty_min: 2,  skala_min: 2 },
  'rygor':      { hedging_max: 1, intro_min: 5,  formula_density: 1.5, mosty_min: 5,  skala_min: 3 },
  'sciezka_sn': { hedging_max: 0, intro_min: 10, formula_density: 3.0, mosty_min: 10, skala_min: 4 },
};

export const RYGOR_DOMYSLNY = 'rygor';
export const REZIMY = ['KPC', 'KPK', 'KPA', 'PPSA', 'OP', 'KP'];
export const TRYBY_PRACY = ['STANDARD', 'EMERGENCY', 'PREVIEW', 'PRODUKCJA', 'AUDYT'];

/** @param {unknown} r */
function jestRygorem(r){
  return typeof r === 'string' && Object.prototype.hasOwnProperty.call(PROGI_LEX, r);
}

/**
 * Część `crs` z ustawień operatora (settings.json); brak — pusty obiekt.
 * @param {unknown} ustawienia
 * @returns {KonfiguracjaCrs}
 */
export function konfiguracjaCrs(ustawienia){
  const u = /** @type {{crs?: unknown}} */ (ustawienia);
  return (u && typeof u === 'object' && u.crs && typeof u.crs === 'object')
    ? /** @type {KonfiguracjaCrs} */ (u.crs) : {};
}

/**
 * Rygor: sprawa_dane.rygor → sprawa.rygor → crs.domyslny_rygor → 'rygor'.
 * @param {SprawaSilnika | null | undefined} sprawa
 * @param {KonfiguracjaCrs} [crs]
 */
export function rygor(sprawa, crs){
  const z1 = sprawa && sprawa.sprawa_dane && sprawa.sprawa_dane.rygor;
  if(jestRygorem(z1)) return z1;
  const z2 = sprawa && sprawa.rygor;
  if(jestRygorem(z2)) return z2;
  const z3 = crs && crs.domyslny_rygor;
  if(jestRygorem(z3)) return z3;
  return RYGOR_DOMYSLNY;
}

/**
 * Reżim procesowy: sprawa.rezim (albo sprawa_dane.rezim) → crs.domyslny_rezim → 'KPC'.
 * @param {SprawaSilnika | null | undefined} sprawa
 * @param {KonfiguracjaCrs} [crs]
 */
export function rezim(sprawa, crs){
  const z = sprawa && (sprawa.rezim || (sprawa.sprawa_dane && sprawa.sprawa_dane.rezim));
  if(z && REZIMY.includes(z)) return z;
  return (crs && crs.domyslny_rezim) || 'KPC';
}

/**
 * Tryb pracy: sprawa.tryb_pracy → crs.tryb_pracy → 'STANDARD'.
 * @param {SprawaSilnika | null | undefined} sprawa
 * @param {KonfiguracjaCrs} [crs]
 */
export function trybPracy(sprawa, crs){
  const z = sprawa && sprawa.tryb_pracy;
  if(z && TRYBY_PRACY.includes(z)) return z;
  return (crs && crs.tryb_pracy) || 'STANDARD';
}

/**
 * Czy agent jest aktywny. Brak wpisu znaczy „tak" — wyłącza się jawnie.
 * @param {string} klucz
 * @param {KonfiguracjaCrs} [crs]
 */
export function agentAktywny(klucz, crs){
  const a = ((crs && crs.agenci) || {})[klucz];
  if(!a) return true;
  return a.aktywny !== false;
}

/**
 * Instrukcje operatora dopisywane do wywołania danego agenta.
 * @param {string} klucz
 * @param {KonfiguracjaCrs} [crs]
 */
export function instrukcjeAgenta(klucz, crs){
  const a = ((crs && crs.agenci) || {})[klucz];
  return (a && a.instrukcje) ? String(a.instrukcje).trim() : '';
}

/**
 * Sekcja „RYGOR PISMA" instrukcji dla silnika.
 * @param {SprawaSilnika | null | undefined} sprawa
 * @param {KonfiguracjaCrs} [crs]
 */
export function blokRygoru(sprawa, crs){
  const r = rygor(sprawa, crs);
  const p = PROGI_LEX[r];
  const s = PROGI_STYL[r];
  const opis = r === 'sciezka_sn' ? 'najwyższy — pisma SN/SA'
    : r === 'rygor' ? 'standard procesowy' : 'liberalny — wersja robocza';
  return '## RYGOR PISMA\nrygor: **' + r + '** (' + opis + ')\n' +
         'Progi LEX: pokaz_artykul ≥' + p.pokaz_artykul + ', wzmocnij ≥' + p.wzmocnij +
         ', znajdz_linie ≥' + p.znajdz_linie + ', pokaz_komentarz ≥' + p.pokaz_komentarz + '\n' +
         'Progi stylu: hedging max ' + s.hedging_max + ', intro ≥' + s.intro_min +
         ', mosty arg. ≥' + s.mosty_min;
}
