// Copyright (c) 2026 Danaco Official | Danaco Holding Group Sp. z o.o. All rights reserved.
// Use is subject to license terms: see the LICENSE file or https://www.danaco-group.pl
// https://github.com/DanacoOfficial | support@danaco-group.pl
/* ════════════════════════════════════════════════════════════════════
   ZALEŻNOŚCI AGENTÓW SILNIKA — kolejność, gotowość, werdykty bramek
   ════════════════════════════════════════════════════════════════════
   Agent X silnika wymaga zakończenia agentów wymienionych w ZALEZNOSCI.
   Z tego Hub wylicza, czy wolno uruchomić agenta bez ostrzeżenia, co
   pokazać w matrycy pipeline'u i jaki baner postawić w sekcji sprawy.

   Wyjęte z hub-protokol.js. Dwie rzeczy zapisane testem:

   1. „Zakończony" to za mało. Status 'completed' stempluje hub-crm.js już
      przy jednej linii treści w jednej sekcji, więc zależność jest gotowa
      dopiero przy realnym pokryciu pól (zaleznoscKompletna). Agent bez
      zdefiniowanego progu nie blokuje — nieznanej zależności nie da się
      ocenić, a zatrzymanie pracy byłoby gorsze niż brak ostrzeżenia.
   2. Werdykt bramki audytu czytany z tekstu. Wzorzec zaliczenia szedł
      PRZED wzorcem odmowy i łapał podciągi: „nie zaliczono" zawiera
      „zalicz", a „blokada" zawiera „ok" — obie wychodziły jako PASS, czyli
      bramka niezaliczona świeciła się na zielono. Zaprzeczenie jest teraz
      sprawdzane pierwsze, a „ok" tylko jako osobne słowo. Wartości
      faktycznie zapisane w magazynie (PASS, FAIL, POMINIETY i obiekty
      z polem `pass`) wychodzą tak samo jak przedtem.

   Nazwy globalne nadaje `zgodnosc.js`; testy: `testy/zaleznosci-agentow.test.js`.
   ════════════════════════════════════════════════════════════════════ */

/**
 * @typedef {{status?: string, last_run?: string, sections?: unknown[]}} StatusAgenta
 * @typedef {{agent_status?: Record<string, StatusAgenta>,
 *            stan_faktyczny?: unknown[], kalendarium?: unknown[],
 *            dekonstrukcja?: {_meta?: {liczba_znalezisk?: number}},
 *            lex_trace?: unknown[]}} SprawaAgentow
 */

/* Agent → agenci, których zakończenia wymaga. */
export const ZALEZNOSCI = {
  'agent-0-orchestrator':         ['agent-1-mapa', 'agent-2-dekonstrukcja', 'agent-3-lex', 'agent-4-subsumpcja-klasyczna', 'agent-5-subsumpcja-kreatywna', 'agent-6-contra'],
  'agent-1-mapa':                 [],
  'agent-1-karta':                ['agent-1-mapa'],
  'agent-2-dekonstrukcja':        ['agent-1-mapa'],
  'agent-3-lex':                  ['agent-1-mapa', 'agent-2-dekonstrukcja'],
  'agent-4-subsumpcja-klasyczna': ['agent-1-mapa', 'agent-3-lex'],
  'agent-5-subsumpcja-kreatywna': ['agent-1-mapa', 'agent-3-lex'],
  'agent-6-contra':               ['agent-4-subsumpcja-klasyczna'],
  'agent-7-brief':                ['agent-0-orchestrator'],
  'agent-8-redaktor':             ['agent-7-brief'],
  'agent-9-audyt':                ['agent-8-redaktor'],
};

/* Klucz zadania (preset) → klucz w vault.cases[].agent_status. */
export const KLUCZE_STATUSU = {
  'agent-0-orchestrator':         'agent_0_orchestrator',
  'agent-1-mapa':                 'agent_1_mapa',
  'agent-1-karta':                'agent_1_karta',
  'agent-2-dekonstrukcja':        'agent_2_dekonstrukcja',
  'agent-3-lex':                  'agent_3_lex',
  'agent-4-subsumpcja-klasyczna': 'agent_4_subsumpcja_klasyczna',
  'agent-5-subsumpcja-kreatywna': 'agent_5_subsumpcja_kreatywna',
  'agent-6-contra':               'agent_6_contra',
  'agent-7-brief':                'agent_7_brief',
  'agent-8-redaktor':             'agent_8_redaktor',
  'agent-9-audyt':                'agent_9_audyt',
  'danaco-strategia':             'danaco_strategia',
  'danaco-mowa':                  'danaco_mowa',
  'danaco-egzekucja':             'danaco_egzekucja',
  'danaco-koszty':                'danaco_koszty',
  'danaco-zarzuty':               'danaco_zarzuty',
};

/* Agent → podzakładka sekcji „Analiza prawna", w której ląduje jego wynik.
   Synteza orkiestratora idzie do „10 · Audyt+Synteza". */
const PODZAKLADKI = {
  'agent-2-dekonstrukcja':        'dekonstrukcja',
  'agent-3-lex':                  'lex',
  'agent-4-subsumpcja-klasyczna': 'klasyczna',
  'agent-5-subsumpcja-kreatywna': 'kreatywna',
  'agent-6-contra':               'contra',
  'agent-7-brief':                'brief',
  'agent-8-redaktor':             'redaktor',
  'agent-9-audyt':                'audyt',
  'agent-0-orchestrator':         'audyt',
};

/** @param {object} obiekt @param {unknown} klucz */
function ma(obiekt, klucz){
  return typeof klucz === 'string' && Object.prototype.hasOwnProperty.call(obiekt, klucz);
}

/** @param {unknown} x */
const dlugosc = x => Array.isArray(x) ? x.length : 0;

/**
 * Status agenta w sprawie; brak wpisu — 'pending' (za każdym razem nowy obiekt).
 * @param {SprawaAgentow | null | undefined} sprawa
 * @param {string} klucz
 * @returns {StatusAgenta}
 */
export function statusAgenta(sprawa, klucz){
  const k = ma(KLUCZE_STATUSU, klucz) ? KLUCZE_STATUSU[klucz] : null;
  const zapisany = k && sprawa && sprawa.agent_status && sprawa.agent_status[k];
  return zapisany || { status: 'pending', last_run: '', sections: [] };
}

/**
 * Czy zależność ma realne pokrycie danych, a nie sam stempel 'completed'.
 * @param {SprawaAgentow | null | undefined} sprawa
 * @param {string} klucz
 */
export function zaleznoscKompletna(sprawa, klucz){
  if(!sprawa) return false;
  switch(klucz){
    case 'agent-1-mapa':
      return dlugosc(sprawa.stan_faktyczny) >= 1 && dlugosc(sprawa.kalendarium) >= 1;
    case 'agent-2-dekonstrukcja': {
      const m = sprawa.dekonstrukcja && sprawa.dekonstrukcja._meta;
      return ((m && m.liczba_znalezisk) || 0) >= 1;
    }
    case 'agent-3-lex':
      return dlugosc(sprawa.lex_trace) > 0;
    default:
      return true;
  }
}

/**
 * Czy wszystkie zależności agenta są zakończone ORAZ mają pokrycie danych.
 * @param {SprawaAgentow | null | undefined} sprawa
 * @param {string} klucz
 */
export function zaleznosciSpelnione(sprawa, klucz){
  const wymaga = ma(ZALEZNOSCI, klucz) ? ZALEZNOSCI[klucz] : [];
  return wymaga.every(d => statusAgenta(sprawa, d).status === 'completed'
                        && zaleznoscKompletna(sprawa, d));
}

/**
 * Werdykt bramki audytu: tekst albo obiekt → 'PASS' | 'FAIL' | 'PENDING';
 * brak wartości — null.
 * @param {unknown} surowa
 * @returns {'PASS' | 'FAIL' | 'PENDING' | null}
 */
export function werdyktBramki(surowa){
  if(surowa == null) return null;
  let w = surowa;
  if(typeof w === 'object'){
    const o = /** @type {{pass?: unknown, status?: unknown, wynik?: unknown}} */ (w);
    if(o.pass === true) return 'PASS';
    if(o.pass === false) return 'FAIL';
    w = o.status != null ? o.status : (o.wynik != null ? o.wynik : '');
  }
  const s = String(w);
  // Zaprzeczenie przed zaliczeniem: „nie zaliczono" zawiera „zalicz".
  if(/nie\s*zalicz/i.test(s)) return 'FAIL';
  if(/pass|zalicz|\bok\b/i.test(s)) return 'PASS';
  if(/fail|odrzu|blok/i.test(s)) return 'FAIL';
  return 'PENDING';
}

/**
 * Podzakładka „Analizy prawnej" dla wyniku agenta; brak — null.
 * @param {string} klucz
 */
export function podzakladkaAgenta(klucz){
  return ma(PODZAKLADKI, klucz) ? PODZAKLADKI[klucz] : null;
}
