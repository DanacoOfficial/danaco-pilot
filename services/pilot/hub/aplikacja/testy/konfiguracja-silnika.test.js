// Copyright (c) 2026 Danaco Official | Danaco Holding Group Sp. z o.o. All rights reserved.
// Use is subject to license terms: see the LICENSE file or https://www.danaco-group.pl
// https://github.com/DanacoOfficial | support@danaco-group.pl
/* Testy konfiguracji silnika: rygor, reżim, tryb pracy, agenci.

   Każde rozstrzygnięcie ma trzy piętra (sprawa → ustawienia → domyślne)
   i to ich kolejność jest tu sprawdzana — pomyłka nie wywraca niczego na
   ekranie, tylko cicho zmienia instrukcję idącą do silnika.

   Uruchomienie: npm test */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  PROGI_LEX, PROGI_STYL, REZIMY, konfiguracjaCrs, rygor, rezim, trybPracy,
  agentAktywny, instrukcjeAgenta, blokRygoru,
} from '../zrodlo/konfiguracja-silnika.js';

/* ── Progi ────────────────────────────────────────────────────── */

test('każdy rygor ma progi LEX i progi stylu', () => {
  // Rygor bez jednej z tablic wywróciłby blok rygoru w instrukcji.
  assert.deepEqual(Object.keys(PROGI_LEX).sort(), Object.keys(PROGI_STYL).sort());
});

test('progi rosną z rygorem', () => {
  const kolejnosc = ['liberalny', 'rygor', 'sciezka_sn'];
  for(const pole of Object.keys(PROGI_LEX.rygor)){
    const wartosci = kolejnosc.map(r => PROGI_LEX[r][pole]);
    assert.deepEqual([...wartosci].sort((a, b) => a - b), wartosci, pole);
  }
});

/* ── Ustawienia ──────────────────────────────────────────────── */

test('brak ustawień albo brak części crs — pusty obiekt', () => {
  assert.deepEqual(konfiguracjaCrs(undefined), {});
  assert.deepEqual(konfiguracjaCrs(null), {});
  assert.deepEqual(konfiguracjaCrs({}), {});
  assert.deepEqual(konfiguracjaCrs({ crs: 'tekst' }), {});
  assert.deepEqual(konfiguracjaCrs({ crs: { tryb_pracy: 'AUDYT' } }), { tryb_pracy: 'AUDYT' });
});

/* ── Rygor ───────────────────────────────────────────────────── */

test('rygor: sprawa_dane, potem sprawa, potem ustawienia, potem domyślny', () => {
  const crs = { domyslny_rygor: 'liberalny' };
  assert.equal(rygor({ sprawa_dane: { rygor: 'sciezka_sn' }, rygor: 'liberalny' }, crs), 'sciezka_sn');
  assert.equal(rygor({ rygor: 'sciezka_sn' }, crs), 'sciezka_sn');
  assert.equal(rygor({}, crs), 'liberalny');
  assert.equal(rygor(null, {}), 'rygor');
  assert.equal(rygor(undefined), 'rygor');
});

test('rygor spoza tablicy spada piętro niżej', () => {
  assert.equal(rygor({ sprawa_dane: { rygor: 'rygorystyczny' }, rygor: 'liberalny' }), 'liberalny');
  assert.equal(rygor({ rygor: 'SCIEZKA_SN' }, { domyslny_rygor: 'sciezka_sn' }), 'sciezka_sn');
  assert.equal(rygor({}, { domyslny_rygor: 'najwyższy' }), 'rygor');
});

test('nazwa z prototypu obiektu nie jest rygorem', () => {
  // PROGI_LEX['toString'] to funkcja, więc sprawdzenie przez obiekt[klucz]
  // przepuszczało „toString" jako prawdziwy rygor.
  assert.equal(rygor({ rygor: 'toString' }), 'rygor');
  assert.equal(rygor({}, { domyslny_rygor: 'constructor' }), 'rygor');
});

/* ── Reżim i tryb pracy ──────────────────────────────────────── */

test('reżim: ze sprawy tylko z listy dozwolonych', () => {
  assert.equal(rezim({ rezim: 'KPK' }), 'KPK');
  assert.equal(rezim({ sprawa_dane: { rezim: 'KPA' } }), 'KPA');
  assert.equal(rezim({ rezim: 'kpk' }, { domyslny_rezim: 'PPSA' }), 'PPSA');
  assert.equal(rezim({}), 'KPC');
  assert.ok(REZIMY.includes('KPC'));
});

test('reżim i tryb z ustawień przechodzą bez sprawdzenia (zachowanie z pliku źródłowego)', () => {
  // Zapis stanu, nie pochwała: wartość z ustawień nie jest porównywana
  // z listą. Zmiana tego to decyzja, nie skutek uboczny przeniesienia.
  assert.equal(rezim({}, { domyslny_rezim: 'kpc' }), 'kpc');
  assert.equal(trybPracy({}, { tryb_pracy: 'szybki' }), 'szybki');
});

test('tryb pracy: sprawa, potem ustawienia, potem STANDARD', () => {
  assert.equal(trybPracy({ tryb_pracy: 'AUDYT' }, { tryb_pracy: 'PREVIEW' }), 'AUDYT');
  assert.equal(trybPracy({ tryb_pracy: 'NIEZNANY' }, { tryb_pracy: 'PREVIEW' }), 'PREVIEW');
  assert.equal(trybPracy(null), 'STANDARD');
});

/* ── Agenci ──────────────────────────────────────────────────── */

test('agent bez wpisu jest aktywny; wyłącza się wyłącznie jawnym false', () => {
  assert.equal(agentAktywny('agent-3-lex'), true);
  assert.equal(agentAktywny('agent-3-lex', {}), true);
  assert.equal(agentAktywny('agent-3-lex', { agenci: { 'agent-3-lex': {} } }), true);
  assert.equal(agentAktywny('agent-3-lex', { agenci: { 'agent-3-lex': { aktywny: false } } }), false);
  assert.equal(agentAktywny('agent-3-lex', { agenci: { 'agent-3-lex': { aktywny: true } } }), true);
});

test('instrukcje operatora przycięte; brak — pusty napis', () => {
  const crs = { agenci: { 'agent-7-brief': { instrukcje: '  krótko  ' }, 'agent-9-audyt': { instrukcje: 5 } } };
  assert.equal(instrukcjeAgenta('agent-7-brief', crs), 'krótko');
  assert.equal(instrukcjeAgenta('agent-9-audyt', crs), '5');
  assert.equal(instrukcjeAgenta('agent-1-mapa', crs), '');
  assert.equal(instrukcjeAgenta('agent-1-mapa'), '');
});

/* ── Blok rygoru ─────────────────────────────────────────────── */

test('blok rygoru — pełny tekst dla rygoru domyślnego', () => {
  assert.equal(blokRygoru(null),
    '## RYGOR PISMA\nrygor: **rygor** (standard procesowy)\n' +
    'Progi LEX: pokaz_artykul ≥5, wzmocnij ≥10, znajdz_linie ≥3, pokaz_komentarz ≥2\n' +
    'Progi stylu: hedging max 1, intro ≥5, mosty arg. ≥5');
});

test('blok rygoru nigdy nie niesie „undefined"', () => {
  for(const r of [...Object.keys(PROGI_LEX), 'zly', 'toString', '']){
    const blok = blokRygoru({ rygor: r });
    assert.ok(!blok.includes('undefined'), r);
  }
  assert.match(blokRygoru({ rygor: 'sciezka_sn' }), /najwyższy — pisma SN\/SA/);
  assert.match(blokRygoru({ rygor: 'liberalny' }), /wersja robocza/);
});
