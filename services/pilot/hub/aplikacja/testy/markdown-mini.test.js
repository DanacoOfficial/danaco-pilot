// Copyright (c) 2026 Danaco Official | Danaco Holding Group Sp. z o.o. All rights reserved.
// Use is subject to license terms: see the LICENSE file or https://www.danaco-group.pl
// https://github.com/DanacoOfficial | support@danaco-group.pl
/* Testy renderera mini-markdown.

   Wejściem jest tekst OD MODELU, więc połowa tych przypadków to nie
   „czy tabela się złoży", tylko „czy da się przez nią przemycić znacznik".
   Ustalenie D-09 audytu potwierdziło, że sanityzacja jest poprawna;
   te testy są po to, żeby nikt jej nie zniósł przy poprawce.

   Uruchomienie: npm test */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { naHtml } from '../zrodlo/markdown-mini.js';

/* ── Sanityzacja ──────────────────────────────────────────────── */

test('znacznik w akapicie nie wychodzi znacznikiem', () => {
  const html = naHtml('<img src=x onerror=alert(1)>');
  // Treść ładunku zostaje w wyniku — i tak ma być, to jest tekst do
  // przeczytania. Liczy się, że nie zostaje ZNACZNIKIEM: nawiasy kątowe
  // są encjami, więc przeglądarka nie ma czego wykonać.
  assert.ok(!html.includes('<img'), html);
  assert.ok(html.includes('&lt;img'), html);
  assert.ok(!/<[a-z]+[^>]*\son[a-z]+=/i.test(html), 'atrybut zdarzenia w znaczniku');
});

test('pogrubienie nie omija zamiany na encje', () => {
  // Gdyby kolejność była odwrotna — najpierw pogrubienie, potem encje —
  // ten ładunek wszedłby do dokumentu jako znacznik.
  const html = naHtml('**<script>alert(1)</script>**');
  assert.ok(!html.includes('<script'), html);
  assert.ok(html.includes('&lt;script'), html);
  assert.ok(html.includes('<strong>'), 'pogrubienie ma nadal działać');
});

test('kod w wierszu nie omija zamiany na encje', () => {
  const html = naHtml('`<iframe src=javascript:alert(1)>`');
  assert.ok(!html.includes('<iframe'), html);
  assert.ok(html.includes('<code>'), html);
});

test('cudzysłów w treści nie rozbija atrybutu', () => {
  const html = naHtml('| a" onmouseover="alert(1) | b |');
  assert.ok(!html.includes('onmouseover="alert'), html);
  assert.ok(html.includes('&quot;'), html);
});

test('ładunek w komórce tabeli z nagłówkiem też jest zamieniany', () => {
  const html = naHtml('| kolumna |\n| --- |\n| <b>tłuste</b> |');
  assert.ok(!html.includes('<b>tłuste'), html);
  assert.ok(html.includes('&lt;b&gt;'), html);
});

test('ładunek w pozycji listy jest zamieniany', () => {
  for(const wejscie of ['- <svg onload=alert(1)>', '1. <svg onload=alert(1)>']){
    const html = naHtml(wejscie);
    assert.ok(!html.includes('<svg'), wejscie);
  }
});

test('ładunek w nagłówku jest zamieniany', () => {
  const html = naHtml('### <img src=x onerror=alert(1)>');
  assert.ok(!html.includes('<img'), html);
  assert.ok(html.includes('<h4'), 'nagłówek ma nadal powstać');
});

/* ── Składanie ────────────────────────────────────────────────── */

test('puste wejście daje pusty wynik', () => {
  assert.equal(naHtml(''), '');
  assert.equal(naHtml(null), '');
  assert.equal(naHtml(undefined), '');
});

test('akapit skleja kolejne niepuste wiersze', () => {
  const html = naHtml('pierwszy wiersz\ndrugi wiersz\n\ntrzeci akapit');
  assert.equal((html.match(/<p /g) || []).length, 2);
  assert.ok(html.includes('pierwszy wiersz drugi wiersz'), html);
});

test('tabela z nagłówkiem składa thead i tbody', () => {
  const html = naHtml('| sygnatura | strona |\n| --- | --- |\n| II K 1/26 | Kowalski |\n| II K 2/26 | Nowak |');
  assert.ok(html.includes('<thead>'), html);
  assert.equal((html.match(/<tr>/g) || []).length, 3);
  assert.ok(html.includes('II K 2/26'), html);
});

test('pojedynczy wiersz bez separatora to tabela klucz–wartość', () => {
  // Silnik często generuje taki wiersz zamiast pełnej tabeli.
  const html = naHtml('| Rygor | podwyższony |');
  assert.ok(html.includes('<table'), html);
  assert.ok(!html.includes('<thead>'), 'bez separatora nie ma nagłówka');
  assert.ok(html.includes('podwyższony'), html);
});

test('listy punktowana i numerowana dają ul i ol', () => {
  assert.ok(naHtml('- raz\n- dwa').includes('<ul'), 'lista punktowana');
  assert.ok(naHtml('1. raz\n2. dwa').includes('<ol'), 'lista numerowana');
  assert.equal((naHtml('- raz\n- dwa\n- trzy').match(/<li>/g) || []).length, 3);
});

test('nagłówek trzeciego stopnia staje się h4', () => {
  const html = naHtml('### Ustalenia');
  assert.ok(html.includes('<h4'), html);
  assert.ok(html.includes('Ustalenia'), html);
});

test('pogrubienie i kod działają w każdej pozycji', () => {
  assert.ok(naHtml('**waga**').includes('<strong>waga</strong>'));
  assert.ok(naHtml('- **waga**').includes('<strong>waga</strong>'));
  assert.ok(naHtml('| **waga** |').includes('<strong>waga</strong>'));
  assert.ok(naHtml('`kod`').includes('<code>kod</code>'));
});

test('mieszany dokument zachowuje kolejność bloków', () => {
  const html = naHtml('### Tytuł\n\nAkapit.\n\n- punkt\n\n| a |\n| --- |\n| b |');
  const kolejnosc = ['<h4', '<p ', '<ul', '<table'];
  let poz = -1;
  for(const znacznik of kolejnosc){
    const nowa = html.indexOf(znacznik);
    assert.ok(nowa > poz, `${znacznik} nie na swoim miejscu`);
    poz = nowa;
  }
});
