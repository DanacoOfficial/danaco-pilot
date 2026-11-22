// Copyright (c) 2026 Danaco Official | Danaco Holding Group Sp. z o.o. All rights reserved.
// Use is subject to license terms: see the LICENSE file or https://www.danaco-group.pl
// https://github.com/DanacoOfficial | support@danaco-group.pl
/* Testy streszczeń dokumentów.

   Streszczenie wytwarza model, więc i tu zamiana na encje musi iść PRZED
   nakładaniem znaczników. Reszta przypadków pilnuje tego, co widać
   w wierszu listy dokumentów: tekst bez znaczników i bez zlepionych słów.

   Uruchomienie: npm test */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { bezZnacznikow, naHtml } from '../zrodlo/streszczenia.js';

/* ── Sanityzacja ──────────────────────────────────────────────── */

test('znacznik w streszczeniu nie wychodzi znacznikiem', () => {
  const html = naHtml('<img src=x onerror=alert(1)>');
  assert.ok(!html.includes('<img'), html);
  assert.ok(html.includes('&lt;img'), html);
});

test('pogrubienie nie omija zamiany na encje', () => {
  const html = naHtml('**<script>alert(1)</script>**');
  assert.ok(!html.includes('<script'), html);
  assert.ok(html.includes('<strong>'), 'pogrubienie ma nadal działać');
});

test('nagłówek i pozycja listy też są zamieniane', () => {
  assert.ok(!naHtml('# <b>x</b>').includes('<b>x'), 'nagłówek');
  assert.ok(!naHtml('- <b>x</b>').includes('<b>x'), 'lista');
});

/* ── Tekst bez znaczników ─────────────────────────────────────── */

test('znaczniki markdowna znikają, treść zostaje', () => {
  assert.equal(bezZnacznikow('## Tytuł'), 'Tytuł');
  assert.equal(bezZnacznikow('**waga** i *nachylenie*'), 'waga i nachylenie');
  assert.equal(bezZnacznikow('`kod`'), 'kod');
  assert.equal(bezZnacznikow('- punkt'), 'punkt');
});

test('wiersze sklejają się spacją, nie na styk', () => {
  // W wierszu listy dokumentów streszczenie jest jedną linią — bez tego
  // „koniec" i „początek" zlewałyby się w „koniecpoczątek".
  assert.equal(bezZnacznikow('koniec\npoczątek'), 'koniec początek');
  assert.equal(bezZnacznikow('- raz\n- dwa'), 'raz dwa');
});

test('puste wejście daje pusty tekst', () => {
  for(const wejscie of ['', null, undefined]) assert.equal(bezZnacznikow(wejscie), '');
});

/* ── Składanie HTML ───────────────────────────────────────────── */

test('nagłówek staje się wyróżnionym wierszem', () => {
  const html = naHtml('## Ustalenia');
  assert.ok(html.includes('Ustalenia'), html);
  assert.ok(html.includes('text-transform:uppercase'), html);
});

test('etykieta z dwukropkiem dostaje własny styl', () => {
  const html = naHtml('**Rygor:** podwyższony');
  assert.ok(html.includes('Rygor:'), html);
  assert.ok(html.includes('podwyższony'), html);
});

test('pozycja listy dostaje znak wiodący', () => {
  assert.ok(naHtml('- pierwszy').includes('▸'), 'brak znaku listy');
});

test('akapity rozdzielone pustym wierszem są osobnymi blokami', () => {
  const html = naHtml('pierwszy akapit\n\ndrugi akapit');
  assert.equal((html.match(/<div style="margin:5px 0">/g) || []).length, 2);
});

test('puste wejście daje pusty HTML', () => {
  for(const wejscie of ['', null, undefined]) assert.equal(naHtml(wejscie), '');
});
