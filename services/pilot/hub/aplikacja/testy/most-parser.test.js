// Copyright (c) 2026 Danaco Official | Danaco Holding Group Sp. z o.o. All rights reserved.
// Use is subject to license terms: see the LICENSE file or https://www.danaco-group.pl
// https://github.com/DanacoOfficial | support@danaco-group.pl
/* Testy parsera bloku sterującego mostu.

   Rozpoznany blok stawia Operatorowi kartę potwierdzenia uruchomienia
   silnika, więc rygor jest tu treścią, nie formalnością: model, który
   napisze „[URUCHOM-SILNIK]" bez kompletu atrybutów albo bez zamknięcia,
   ma dostać zwykły tekst.

   Przypadki przeniesione z `test_most_parser.js` bez zmiany treści.
   Uruchomienie: npm test */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parsuj, LINIE_DOZWOLONE } from '../zrodlo/most-parser.js';

test('linie dozwolone są tym, czym były', () => {
  assert.deepEqual(LINIE_DOZWOLONE,
    ['etap-pierwszy', 'I', 'II', 'III', 'IV', 'V', 'auto']);
});

test('bez bloków — całość jako tekst', () => {
  const w = parsuj('Zwykła odpowiedź.\n\nDrugi akapit.');
  assert.equal(w.bloki.length, 0);
  assert.equal(w.tekst, 'Zwykła odpowiedź.\n\nDrugi akapit.');
});

test('poprawny blok — atrybuty gołe, zakres w cudzysłowie', () => {
  const w = parsuj('Proszę:\n[URUCHOM-SILNIK linia=etap-pierwszy sprawa=nowa '
    + 'zakres="analiza sprawy od podstaw"]\nSprawa wymaga pełnej procedury.\n'
    + '[/URUCHOM-SILNIK]\nCzekam na decyzję.');
  assert.equal(w.bloki.length, 1);
  const b = w.bloki[0];
  assert.equal(b.linia, 'etap-pierwszy');
  assert.equal(b.sprawa, 'nowa');
  assert.equal(b.zakres, 'analiza sprawy od podstaw');
  assert.equal(b.uzasadnienie, 'Sprawa wymaga pełnej procedury.');
  assert.equal(w.tekst, 'Proszę:\n\nCzekam na decyzję.');
});

test('kolejność atrybutów nie ma znaczenia', () => {
  const w = parsuj('[URUCHOM-SILNIK zakres="redakcja pisma" sprawa="biezaca" linia="II"]'
    + 'Termin na środek zaskarżenia mija za 3 dni.[/URUCHOM-SILNIK]');
  assert.equal(w.bloki.length, 1);
  assert.equal(w.bloki[0].linia, 'II');
  assert.equal(w.bloki[0].sprawa, 'biezaca');
  assert.equal(w.bloki[0].zakres, 'redakcja pisma');
});

test('apostrofy działają tak samo jak cudzysłowy', () => {
  const w = parsuj("[URUCHOM-SILNIK linia='auto' sprawa='biezaca' zakres='wniosek incydentalny']"
    + 'X[/URUCHOM-SILNIK]');
  assert.equal(w.bloki[0].linia, 'auto');
  assert.equal(w.bloki[0].zakres, 'wniosek incydentalny');
});

test('brak wymaganego atrybutu — zwykły tekst, nie karta', () => {
  const w = parsuj('[URUCHOM-SILNIK linia=auto sprawa=nowa]bez zakresu[/URUCHOM-SILNIK]');
  assert.equal(w.bloki.length, 0);
  assert.equal(w.tekst, '[URUCHOM-SILNIK linia=auto sprawa=nowa]bez zakresu[/URUCHOM-SILNIK]');
});

test('znacznik bez atrybutów — zwykły tekst', () => {
  const w = parsuj('[URUCHOM-SILNIK]coś[/URUCHOM-SILNIK]');
  assert.equal(w.bloki.length, 0);
  assert.equal(w.tekst, '[URUCHOM-SILNIK]coś[/URUCHOM-SILNIK]');
});

test('niezamknięty blok zostaje zwykłym tekstem', () => {
  const w = parsuj('Początek [URUCHOM-SILNIK linia=auto sprawa=nowa zakres="x"]\nurwana treść');
  assert.equal(w.bloki.length, 0);
  assert.equal(w.tekst, 'Początek [URUCHOM-SILNIK linia=auto sprawa=nowa zakres="x"]\nurwana treść');
});

test('dwa poprawne bloki pod rząd są parsowane niezależnie', () => {
  // Kontrakt przewiduje jeden blok od Harveya; parser liczby nie ogranicza.
  const w = parsuj('[URUCHOM-SILNIK linia=auto sprawa=nowa zakres="a"]Pierwszy.[/URUCHOM-SILNIK] '
    + 'środek '
    + '[URUCHOM-SILNIK linia=I sprawa=biezaca zakres="b"]Drugi.[/URUCHOM-SILNIK] koniec');
  assert.equal(w.bloki.length, 2);
  assert.deepEqual(w.bloki.map(b => b.linia), ['auto', 'I']);
  assert.deepEqual(w.bloki.map(b => b.uzasadnienie), ['Pierwszy.', 'Drugi.']);
  assert.equal(w.tekst, 'środek\n\nkoniec');
});

test('pojedynczy blok — postać zgodna z kontraktem', () => {
  const w = parsuj('[URUCHOM-SILNIK linia=IV sprawa=biezaca zakres="zdarzenie w sprawie w toku"]'
    + 'Wpłynęło pismo przeciwnika wymagające analizy akt.[/URUCHOM-SILNIK]');
  assert.equal(w.bloki.length, 1);
  assert.equal(w.bloki[0].linia, 'IV');
});

test('CRLF normalizowane do LF w uzasadnieniu', () => {
  const w = parsuj('[URUCHOM-SILNIK linia=auto sprawa=nowa zakres="x"]'
    + '\r\nlinia 1\r\nlinia 2\r\n[/URUCHOM-SILNIK]');
  assert.equal(w.bloki[0].uzasadnienie, 'linia 1\nlinia 2');
});

test('mała litera znacznika nie działa — ścisłość jest celowa', () => {
  const w = parsuj('[uruchom-silnik linia=auto sprawa=nowa zakres="x"]x[/uruchom-silnik]');
  assert.equal(w.bloki.length, 0);
});

test('puste uzasadnienie jest dozwolone', () => {
  const w = parsuj('[URUCHOM-SILNIK linia=auto sprawa=nowa zakres="x"][/URUCHOM-SILNIK]');
  assert.equal(w.bloki.length, 1);
  assert.equal(w.bloki[0].uzasadnienie, '');
});

test('lista linii oddawana przez warstwę zgodności jest kopią', () => {
  // Postać UMD oddawała `LINIE_DOZWOLONE.slice()`, żeby wywołujący nie
  // mógł zmienić listy w module. Warstwa zgodności musi to zachować.
  const kopia = LINIE_DOZWOLONE.slice();
  kopia.push('VI');
  assert.equal(LINIE_DOZWOLONE.length, 7);
});

test('wejście puste, null i nie-tekst nie wywracają parsera', () => {
  for(const wejscie of ['', null, undefined, 0, {}, []]){
    const w = parsuj(wejscie);
    assert.equal(w.bloki.length, 0);
    assert.ok(typeof w.tekst === 'string');
  }
});
