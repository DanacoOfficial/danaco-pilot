// Copyright (c) 2026 Danaco Official | Danaco Holding Group Sp. z o.o. All rights reserved.
// Use is subject to license terms: see the LICENSE file or https://www.danaco-group.pl
// https://github.com/DanacoOfficial | support@danaco-group.pl
/* Testy wstawiania wartości do HTML.

   Sedno jest w drugiej funkcji: zamiana na encje NIE zabezpiecza łańcucha
   JavaScript w atrybucie zdarzenia, bo przeglądarka rozkodowuje encje
   ZANIM JavaScript zobaczy łańcuch. Testy sprawdzają jedno i drugie —
   także to, że apostrof w danych (nazwisko `O'Brien`) po prostu działa.

   Uruchomienie: npm test */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { wTekscie, wLancuchuJs } from '../zrodlo/wartosci-html.js';

/* Odtworzenie tego, co robi przeglądarka: rozkodowanie encji w wartości
   atrybutu, zanim treść trafi do parsera JavaScriptu. */
function rozkodujAtrybut(s){
  return String(s)
    .replace(/&lt;/g, '<').replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"').replace(/&#39;/g, "'")
    .replace(/&amp;/g, '&');
}

/* ── Wartość jako treść ───────────────────────────────────────── */

test('wTekscie zamienia komplet pięciu znaków', () => {
  assert.equal(wTekscie(`&<>"'`), '&amp;&lt;&gt;&quot;&#39;');
});

test('wTekscie nie wypuszcza znacznika', () => {
  const wynik = wTekscie('<img src=x onerror=alert(1)>');
  assert.ok(!wynik.includes('<'), wynik);
  assert.ok(!wynik.includes('>'), wynik);
});

test('wTekscie na pustym wejściu daje pusty łańcuch', () => {
  for(const wejscie of [null, undefined, '']) assert.equal(wTekscie(wejscie), '');
});

/* ── Wartość w łańcuchu JavaScript wewnątrz atrybutu ──────────── */

test('apostrof w danych nie zamyka łańcucha po rozkodowaniu encji', () => {
  // To jest przypadek, dla którego moduł powstał: wariant zamieniający
  // apostrof na &#39; wygląda bezpiecznie, a nie jest — encja wraca do
  // apostrofu ZANIM JavaScript zobaczy łańcuch.
  const atrybut = `delZarz('${wLancuchuJs("O'Brien")}')`;
  const poRozkodowaniu = rozkodujAtrybut(atrybut);
  assert.equal(poRozkodowaniu, "delZarz('O\\'Brien')");
  // Parser JavaScriptu czyta z tego dokładnie pierwotną wartość.
  assert.equal(eval(poRozkodowaniu.slice('delZarz('.length, -1)), "O'Brien");
});

test('ładunek na wyjście z łańcucha nie wychodzi z łańcucha', () => {
  const ladunek = "x'); alert(1); ('";
  const atrybut = `delZarz('${wLancuchuJs(ladunek)}')`;
  const poRozkodowaniu = rozkodujAtrybut(atrybut);
  assert.equal(eval(poRozkodowaniu.slice('delZarz('.length, -1)), ladunek);
});

test('odwrotny ukośnik nie zjada następnego znaku', () => {
  for(const wartosc of ['C:\\akta\\pismo.docx', "koniec\\", "a\\'b"]){
    const atrybut = `f('${wLancuchuJs(wartosc)}')`;
    assert.equal(eval(rozkodujAtrybut(atrybut).slice(2, -1)), wartosc, wartosc);
  }
});

test('złamanie wiersza nie kończy literału', () => {
  const wartosc = 'pierwszy\ndrugi';
  const atrybut = `f('${wLancuchuJs(wartosc)}')`;
  assert.equal(eval(rozkodujAtrybut(atrybut).slice(2, -1)), wartosc);
});

test('cudzysłów nie zamyka atrybutu', () => {
  const wynik = wLancuchuJs('a" onmouseover="alert(1)');
  assert.ok(!wynik.includes('"'), wynik);
  assert.ok(wynik.includes('&quot;'), wynik);
});

test('znacznik w wartości nie wychodzi znacznikiem', () => {
  const wynik = wLancuchuJs('</script><img src=x onerror=alert(1)>');
  assert.ok(!wynik.includes('<'), wynik);
});

test('zwykła wartość przechodzi bez zmiany', () => {
  assert.equal(wLancuchuJs('II K 507/25'), 'II K 507/25');
  assert.equal(wLancuchuJs('sprawa-2026-01'), 'sprawa-2026-01');
});

test('puste wejście nie wywraca ucieczki', () => {
  for(const wejscie of [null, undefined, '']) assert.equal(wLancuchuJs(wejscie), '');
});
