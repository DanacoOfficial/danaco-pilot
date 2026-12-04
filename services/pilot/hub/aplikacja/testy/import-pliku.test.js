// Copyright (c) 2026 Danaco Official | Danaco Holding Group Sp. z o.o. All rights reserved.
// Use is subject to license terms: see the LICENSE file or https://www.danaco-group.pl
// https://github.com/DanacoOfficial | support@danaco-group.pl
/* Testy importu do edytora pism: Markdown, HTML i tekst na HTML edytora.

   Treść przychodzi z zewnątrz — plik z dysku, pismo zapisane w sprawie,
   szkic wygenerowany przez model — i trafia do edytora przez insertHTML.
   Stąd połowa testów to ładunki wrogie.

   Uruchomienie: npm test */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { naHtml, tekstNaHtml, tekstNaHtmlWWierszu } from '../zrodlo/import-pliku.js';

/* ── Markdown ─────────────────────────────────────────────────── */

test('nagłówki czterech poziomów', () => {
  assert.equal(naHtml('# A\n\n## B\n\n### C\n\n#### D', 'md'),
    '<h1>A</h1>\n<h2>B</h2>\n<h3>C</h3>\n<h4>D</h4>');
});

test('listy punktowane i numerowane, linia pozioma', () => {
  assert.equal(naHtml('- a\n* b', 'md'), '<ul><li>a</li><li>b</li></ul>');
  assert.equal(naHtml('1. a\n2. b', 'md'), '<ol><li>a</li><li>b</li></ol>');
  assert.equal(naHtml('---', 'md'), '<hr>');
});

test('pogrubienie, podkreślenie, kursywa i łamanie wiersza w akapicie', () => {
  assert.equal(naHtml('**sąd** __orzekł__ *że*\ntak', 'md'),
    '<p><strong>sąd</strong> <u>orzekł</u> <em>że</em><br>tak</p>');
});

test('nagłówek YAML nie trafia do pisma', () => {
  assert.equal(naHtml('---\ntytul: x\n---\n# Pismo', 'md'), '<h1>Pismo</h1>');
});

test('znacznik w pogrubieniu zostaje tekstem — encje przed formatowaniem', () => {
  const html = naHtml('**<img src=x onerror=alert(1)>**', 'md');
  assert.equal(html, '<p><strong>&lt;img src=x onerror=alert(1)&gt;</strong></p>');
});

test('znaczniki w nagłówku, na liście i w akapicie zostają tekstem', () => {
  const wrogie = '<script>alert(1)</script>';
  for(const md of ['# ' + wrogie, '- ' + wrogie, '1. ' + wrogie, wrogie, '__' + wrogie + '__']){
    const html = naHtml(md, 'md');
    assert.ok(!html.includes('<script>'), md + ' → ' + html);
    assert.ok(html.includes('&lt;script&gt;'), md + ' → ' + html);
  }
});

/* ── Tekst ────────────────────────────────────────────────────── */

test('tekst: akapity po pustym wierszu, łamanie wewnątrz, encje', () => {
  assert.equal(naHtml('a & b\nc\n\n<d>', 'txt'), '<p>a &amp; b<br>c</p><p>&lt;d&gt;</p>');
});

test('apostrof w tekście zamieniony na encję — wyświetla się tak samo', () => {
  assert.equal(naHtml("O'Brien", 'txt'), '<p>O&#39;Brien</p>');
});

/* ── HTML ─────────────────────────────────────────────────────── */

test('HTML: treść z <body>, atrybuty zdarzeń usunięte we wszystkich trzech zapisach', () => {
  const html = naHtml('<html><body><p onclick="a()">x</p><img src=y onerror=\'b()\'><b onmouseover=c()>z</b></body></html>', 'html');
  assert.ok(!/onclick|onerror|onmouseover/i.test(html), html);
  assert.ok(html.includes('<p') && html.includes('x'), html);
  assert.ok(!html.includes('<body'), html);
});

test('HTML bez <body> — cała treść, też wyczyszczona', () => {
  const html = naHtml('<a href="javascript:alert(1)">k</a>', 'html');
  assert.ok(!/javascript:/i.test(html), html);
});

/* ── Most Studia: tekst od modelu ─────────────────────────────── */

test('tekst od modelu: akapity, łamania, pusty akapit zostaje', () => {
  assert.equal(tekstNaHtml('a\nb\n\nc'), '<p>a<br>b</p><p>c</p>');
  assert.equal(tekstNaHtml('a\r\n\r\nb'), '<p>a</p><p>b</p>');
  assert.equal(tekstNaHtml(''), '<p><br></p>');
  assert.equal(tekstNaHtml(null), '<p><br></p>');
});

test('znacznik w odpowiedzi modelu wyświetla się, nie wykonuje', () => {
  const wrogie = '<img src=x onerror=alert(1)>\n\n<script>alert(2)</script>';
  const blokowo = tekstNaHtml(wrogie);
  const wWierszu = tekstNaHtmlWWierszu(wrogie);
  for(const html of [blokowo, wWierszu]){
    assert.ok(!html.includes('<img') && !html.includes('<script'), html);
    assert.ok(html.includes('&lt;img src=x onerror=alert(1)&gt;'), html);
  }
});

test('tekst w wierszu: brzegi bez pustych wierszy, środek z łamaniem', () => {
  assert.equal(tekstNaHtmlWWierszu('\n  \n zdanie\ndrugie \n\n'), ' zdanie<br>drugie ');
  assert.equal(tekstNaHtmlWWierszu('a & b'), 'a &amp; b');
});

/* ── Brzegi ───────────────────────────────────────────────────── */

test('nieznany format i brak treści', () => {
  assert.equal(naHtml('# x', 'docx'), '');
  assert.equal(naHtml(null, 'md'), '');
  assert.equal(naHtml(undefined, 'txt'), '');
});
