// Copyright (c) 2026 Danaco Official | Danaco Holding Group Sp. z o.o. All rights reserved.
// Use is subject to license terms: see the LICENSE file or https://www.danaco-group.pl
// https://github.com/DanacoOfficial | support@danaco-group.pl
/* Testy stanu reanalizy (Typ E) i paska nad czatem.

   Najważniejszy jest licznik ZAWRÓĆ: trzecie ZAWRÓĆ zatrzymuje reanalizę
   do decyzji operatora, więc licznik nie może ani zgubić sygnału, ani
   policzyć go dwa razy. Drugie w kolejności: treść paska pochodzi
   z serwera i musi być zamieniona na encje.

   Uruchomienie: npm test */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  SEKCJE_CHRONIONE, ZAWROC_LIMIT, stanPoczatkowy, zastosujZdarzenie,
  echoTypuE, wymagaDecyzji, paskHtml,
} from '../zrodlo/reanaliza.js';

/* ── Stan ────────────────────────────────────────────────────── */

test('stan początkowy: nieaktywny, sekcje z kanonu, licznik zero', () => {
  const s = stanPoczatkowy();
  assert.equal(s.aktywna, false);
  assert.equal(s.zawroc, 0);
  assert.deepEqual(s.chronione, SEKCJE_CHRONIONE);
  assert.notEqual(s.chronione, SEKCJE_CHRONIONE, 'kopia, nie ta sama tablica');
});

test('zdarzenie niebędące obiektem niczego nie zmienia', () => {
  const s = stanPoczatkowy();
  assert.equal(zastosujZdarzenie(s, null), s);
  assert.equal(zastosujZdarzenie(s, 'reanaliza'), s);
  assert.equal(zastosujZdarzenie(s, undefined), s);
});

test('zdarzenie oddaje nowy stan, stary zostaje nietknięty', () => {
  const s = stanPoczatkowy();
  const n = zastosujZdarzenie(s, { scope: 'ryzyko', komponenty: ['kontra'] });
  assert.equal(n.aktywna, true);
  assert.equal(n.scope, 'ryzyko');
  assert.deepEqual(n.komponenty, ['kontra']);
  assert.equal(s.aktywna, false);
  assert.equal(s.scope, 'strategia');
});

test('sekcje przyjmowane tylko jako tablice', () => {
  const n = zastosujZdarzenie(stanPoczatkowy(), { sekcje_chronione: 'terminy', sekcje_pisalne: ['ryzyko'] });
  assert.deepEqual(n.chronione, SEKCJE_CHRONIONE);
  assert.deepEqual(n.pisalne, ['ryzyko']);
});

/* ── Licznik ZAWRÓĆ ──────────────────────────────────────────── */

test('sygnał decyzji podbija licznik o jeden — w obu zapisach', () => {
  let s = stanPoczatkowy();
  s = zastosujZdarzenie(s, { decyzja: 'ZAWROC' });
  s = zastosujZdarzenie(s, { decyzja: 'ZAWRÓĆ' });
  s = zastosujZdarzenie(s, { zawroc_inkrement: true });
  assert.equal(s.zawroc, 3);
});

test('wartość z serwera wygrywa z sygnałem — bez podwójnego liczenia', () => {
  // Serwer, który podaje licznik i przy okazji sygnał decyzji, nie może
  // podbić licznika drugi raz: 2 z serwera to 2, nie 3.
  const s = zastosujZdarzenie({ ...stanPoczatkowy(), zawroc: 1 }, { zawroc: 2, decyzja: 'ZAWROC' });
  assert.equal(s.zawroc, 2);
});

test('starsza nazwa licznika działa, gdy nowej brak', () => {
  assert.equal(zastosujZdarzenie(stanPoczatkowy(), { licznik_zawroc: '2' }).zawroc, 2);
  assert.equal(zastosujZdarzenie(stanPoczatkowy(), { zawroc: 'abc', licznik_zawroc: 1 }).zawroc, 1);
});

test('status z pola status albo komunikat', () => {
  assert.equal(zastosujZdarzenie(stanPoczatkowy(), { komunikat: 'w toku' }).status, 'w toku');
  assert.equal(zastosujZdarzenie(stanPoczatkowy(), { status: 'gotowe', komunikat: 'x' }).status, 'gotowe');
});

test('próg decyzji operatora na trzecim ZAWRÓĆ', () => {
  assert.equal(ZAWROC_LIMIT, 3);
  assert.equal(wymagaDecyzji({ ...stanPoczatkowy(), zawroc: 2 }), false);
  assert.equal(wymagaDecyzji({ ...stanPoczatkowy(), zawroc: 3 }), true);
  assert.equal(wymagaDecyzji({ ...stanPoczatkowy(), zawroc: -5 }), false);
});

/* ── Echo Typu E ─────────────────────────────────────────────── */

test('echo Typu E pokazuje pasek od razu i nie nadpisuje statusu z serwera', () => {
  const e = echoTypuE(stanPoczatkowy(), 'ryzyko');
  assert.equal(e.aktywna, true);
  assert.equal(e.scope, 'ryzyko');
  assert.match(e.status, /reanaliza zakresowa w toku/);
  const zSerwera = echoTypuE({ ...stanPoczatkowy(), status: 'etap 2/3' });
  assert.equal(zSerwera.status, 'etap 2/3');
  assert.equal(zSerwera.scope, 'strategia');
});

/* ── Pasek ───────────────────────────────────────────────────── */

test('pasek nieaktywnej reanalizy jest pusty', () => {
  assert.equal(paskHtml(stanPoczatkowy()), '');
});

test('pasek pokazuje licznik, kropki i sekcje', () => {
  const html = paskHtml({ ...stanPoczatkowy(), aktywna: true, zawroc: 1, komponenty: ['kontra', 'brief'] });
  assert.match(html, /<b>1\/3<\/b>/);
  assert.equal((html.match(/<i class="on"><\/i>/g) || []).length, 1);
  assert.match(html, /strategia · kontra \+ brief/);
  assert.match(html, /✋ terminy/);
  assert.match(html, /✎ briefing/);
  assert.ok(!html.includes('decyzji operatora'));
});

test('na progu pasek wzywa decyzję operatora', () => {
  const html = paskHtml({ ...stanPoczatkowy(), aktywna: true, zawroc: 3 });
  assert.match(html, /rz-zawroc crit/);
  assert.equal((html.match(/<i class="on crit"><\/i>/g) || []).length, 3);
  assert.match(html, /reanaliza wymaga decyzji operatora/);
});

test('treść z serwera nie wchodzi do paska jako znacznik', () => {
  const wrogie = '<img src=x onerror=alert(1)>';
  const html = paskHtml({
    ...stanPoczatkowy(), aktywna: true,
    scope: wrogie, komponenty: [wrogie], chronione: [wrogie], pisalne: [wrogie], status: wrogie,
  });
  assert.ok(!html.includes('<img'), html);
  assert.equal((html.match(/&lt;img src=x onerror=alert\(1\)&gt;/g) || []).length, 5);
});
