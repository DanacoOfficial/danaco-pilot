// Copyright (c) 2026 Danaco Official | Danaco Holding Group Sp. z o.o. All rights reserved.
// Use is subject to license terms: see the LICENSE file or https://www.danaco-group.pl
// https://github.com/DanacoOfficial | support@danaco-group.pl
/* Testy parsera bloków sterujących Studio.

   Parser czyta odpowiedź modelu, więc jego wejście jest z definicji
   nieprzewidywalne: blok urwany w połowie, znacznik małą literą, nawias
   kwadratowy w treści pisma. Każdy z tych przypadków ma tu swój wiersz,
   bo każdy z nich kiedyś przyszedł.

   Uruchomienie: npm test */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parsuj } from '../zrodlo/studio-parser.js';

test('bez bloków — całość jako tekst', () => {
  const w = parsuj('Zwykła odpowiedź.\n\nDrugi akapit.');
  assert.equal(w.bloki.length, 0);
  assert.equal(w.tekst, 'Zwykła odpowiedź.\n\nDrugi akapit.');
  assert.equal(w.segmenty.length, 1);
});

test('WSTAW z tekstem wokół', () => {
  const w = parsuj('Proszę:\n[STUDIO-WSTAW]\nTreść wezwania.\nAkapit 2.\n[/STUDIO-WSTAW]\nGotowe.');
  assert.equal(w.bloki.length, 1);
  assert.equal(w.bloki[0].rodzaj, 'wstaw');
  assert.equal(w.bloki[0].tresc, 'Treść wezwania.\nAkapit 2.');
  assert.equal(w.tekst, 'Proszę:\n\nGotowe.');
});

test('ZASTAP — cały dokument', () => {
  const w = parsuj('[STUDIO-ZASTAP]Nowa treść pisma.[/STUDIO-ZASTAP]');
  assert.equal(w.bloki.length, 1);
  assert.equal(w.bloki[0].rodzaj, 'zastap');
  assert.equal(w.bloki[0].tresc, 'Nowa treść pisma.');
  assert.equal(w.tekst, '');
});

test('FRAGMENT — id gołe', () => {
  const w = parsuj('[STUDIO-FRAGMENT id=abc-123]Nowy akapit.[/STUDIO-FRAGMENT]');
  assert.equal(w.bloki[0].rodzaj, 'fragment');
  assert.equal(w.bloki[0].id, 'abc-123');
  assert.equal(w.bloki[0].tresc, 'Nowy akapit.');
});

test('FRAGMENT — id w cudzysłowie i w apostrofach', () => {
  const w = parsuj('[STUDIO-FRAGMENT id="u-1"]A[/STUDIO-FRAGMENT] oraz '
    + "[STUDIO-FRAGMENT id='u-2']B[/STUDIO-FRAGMENT]");
  assert.deepEqual(w.bloki.map(b => b.id), ['u-1', 'u-2']);
  assert.equal(w.tekst, 'oraz');
});

test('niezamknięty blok zostaje zwykłym tekstem', () => {
  const w = parsuj('Początek [STUDIO-WSTAW]\nurwana treść bez zamknięcia');
  assert.equal(w.bloki.length, 0);
  assert.equal(w.tekst, 'Początek [STUDIO-WSTAW]\nurwana treść bez zamknięcia');
});

test('niezamknięty blok nie psuje kolejnego kompletnego', () => {
  const w = parsuj('[STUDIO-WSTAW] urwany… [STUDIO-ZASTAP]Pełny.[/STUDIO-ZASTAP] koniec');
  assert.equal(w.bloki.length, 1);
  assert.equal(w.bloki[0].rodzaj, 'zastap');
  assert.equal(w.bloki[0].tresc, 'Pełny.');
  assert.equal(w.tekst, '[STUDIO-WSTAW] urwany…\n\nkoniec');
});

test('wiele bloków — kolejność zachowana', () => {
  const w = parsuj('[STUDIO-WSTAW]1[/STUDIO-WSTAW][STUDIO-FRAGMENT id=x]2[/STUDIO-FRAGMENT]'
    + '[STUDIO-ZASTAP]3[/STUDIO-ZASTAP]');
  assert.deepEqual(w.bloki.map(b => b.rodzaj), ['wstaw', 'fragment', 'zastap']);
  assert.deepEqual(w.bloki.map(b => b.tresc), ['1', '2', '3']);
});

test('FRAGMENT bez id to zwykły tekst', () => {
  const w = parsuj('[STUDIO-FRAGMENT]bez id[/STUDIO-FRAGMENT]');
  assert.equal(w.bloki.length, 0);
  assert.equal(w.tekst, '[STUDIO-FRAGMENT]bez id[/STUDIO-FRAGMENT]');
});

test('nawiasy kwadratowe w treści pisma przechodzą nietknięte', () => {
  const w = parsuj('[STUDIO-WSTAW]art. 481 [k.c.] oraz [tabela nr 2][/STUDIO-WSTAW]');
  assert.equal(w.bloki[0].tresc, 'art. 481 [k.c.] oraz [tabela nr 2]');
});

test('CRLF normalizowane do LF', () => {
  const w = parsuj('[STUDIO-WSTAW]\r\nlinia 1\r\nlinia 2\r\n[/STUDIO-WSTAW]');
  assert.equal(w.bloki[0].tresc, 'linia 1\nlinia 2');
});

test('mała litera znacznika nie działa — ścisłość jest celowa', () => {
  const w = parsuj('[studio-wstaw]x[/studio-wstaw]');
  assert.equal(w.bloki.length, 0);
});

test('pusty blok jest dozwolony', () => {
  const w = parsuj('[STUDIO-WSTAW][/STUDIO-WSTAW]');
  assert.equal(w.bloki.length, 1);
  assert.equal(w.bloki[0].tresc, '');
});

test('wejście puste, null i nie-tekst nie wywracają parsera', () => {
  for(const wejscie of ['', null, undefined, 0, {}, []]){
    const w = parsuj(wejscie);
    assert.equal(w.bloki.length, 0);
    assert.ok(typeof w.tekst === 'string');
  }
});
