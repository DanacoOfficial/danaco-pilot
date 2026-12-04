// Copyright (c) 2026 Danaco Official | Danaco Holding Group Sp. z o.o. All rights reserved.
// Use is subject to license terms: see the LICENSE file or https://www.danaco-group.pl
// https://github.com/DanacoOfficial | support@danaco-group.pl
/* Testy regresyjne modułu dat.

   Ustalenie K-09: `new Date('cokolwiek').toLocaleDateString('pl-PL')`
   nie rzuca wyjątku, tylko zwraca „Invalid Date", więc żaden blok
   `catch` tego nie łapał i napis szedł na ekran. Testy pilnują, żeby
   trzy stany — brak, nieczytelna, poprawna — nigdy więcej się nie
   zlały w jeden.

   Uruchomienie: npm test */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as daty from '../zrodlo/daty.js';

test('brak daty i data nieczytelna to dwa różne stany', () => {
  assert.equal(daty.sformatuj(null), daty.BRAK);
  assert.equal(daty.sformatuj(''), daty.BRAK);
  assert.equal(daty.sformatuj(undefined), daty.BRAK);
  assert.equal(daty.sformatuj('cokolwiek'), daty.NIECZYTELNA);
  assert.equal(daty.sformatuj('2026-13-45'), daty.NIECZYTELNA);
  assert.notEqual(daty.BRAK, daty.NIECZYTELNA);
});

test('data niemożliwa jest odrzucana, nie przewijana', () => {
  // Konstruktor Date przewija składniki zamiast odmówić: new Date(2026, 12, 45)
  // to 14 lutego 2027. W kolumnie terminu byłaby to data wiarygodna
  // i nieprawdziwa — gorzej niż napis o błędzie.
  for(const wejscie of ['2026-13-45', '2026-02-31', '2026-00-10', '2026-09-00',
                        '31.02.2026', '45.13.2026', '00.09.2026']){
    assert.equal(daty.parsuj(wejscie), null, `${wejscie} przeszło`);
    assert.equal(daty.sformatuj(wejscie), daty.NIECZYTELNA, `${wejscie} przeszło`);
  }
  // Rok przestępny nadal działa w obie strony.
  assert.notEqual(daty.parsuj('2028-02-29'), null);
  assert.equal(daty.parsuj('2026-02-29'), null);
});

test('data niemożliwa z częścią czasową też jest odrzucana', () => {
  assert.equal(daty.parsuj('2026-13-45T10:00:00'), null);
  assert.equal(daty.parsuj('2026-02-31 08:15'), null);
  assert.notEqual(daty.parsuj('2026-09-09T10:00:00'), null);
});

test('„Invalid Date" nie ma prawa wyjść na zewnątrz', () => {
  for(const wejscie of ['—', 'brak', '??', '0000-00-00', 'null', {}, []]){
    for(const f of [daty.sformatuj, daty.sformatujZCzasem, daty.sformatujGodzine]){
      const wynik = f(wejscie);
      assert.ok(!String(wynik).includes('Invalid'),
        `${f.name}(${JSON.stringify(wejscie)}) → ${wynik}`);
    }
  }
});

test('data ISO bez części czasowej to lokalna północ, nie północ UTC', () => {
  // W strefie CEST północ UTC wypada 2 godziny wcześniej, czyli poprzedniego
  // dnia o 22:00 — data w tabeli przesuwałaby się o jeden dzień wstecz.
  const d = daty.parsuj('2026-09-09');
  assert.equal(d.getFullYear(), 2026);
  assert.equal(d.getMonth(), 8);
  assert.equal(d.getDate(), 9);
  assert.equal(d.getHours(), 0);
});

test('zapis polski i ISO dają tę samą datę', () => {
  const a = daty.parsuj('09.09.2026');
  const b = daty.parsuj('2026-09-09');
  assert.equal(a.getTime(), b.getTime());
});

test('część czasowa jest rozpoznawana w obu zapisach rozdzielnika', () => {
  const zT = daty.parsuj('2026-09-09T14:30:00');
  const zSpacja = daty.parsuj('2026-09-09 14:30:00');
  assert.equal(zT.getHours(), 14);
  assert.equal(zSpacja.getHours(), 14);
});

test('doPola oddaje dd.mm.rrrr, nie mm/dd/rrrr (I-16)', () => {
  assert.equal(daty.doPola('2026-09-01'), '01.09.2026');
  assert.equal(daty.doPola('2026-12-31'), '31.12.2026');
  assert.equal(daty.doPola('nic'), '');
});

test('dniDo liczy od dzisiejszej północy, w obie strony', () => {
  const dzis = new Date(); dzis.setHours(12, 0, 0, 0);
  const jutro = new Date(dzis.getTime() + 86400000);
  const wczoraj = new Date(dzis.getTime() - 86400000);
  assert.equal(daty.dniDo(dzis), 0);
  assert.equal(daty.dniDo(jutro), 1);
  assert.equal(daty.dniDo(wczoraj), -1);
  assert.equal(daty.dniDo('nic'), null);
});

test('opisDni nie wypuszcza gołej liczby ujemnej (K-09, I-15b)', () => {
  assert.equal(daty.opisDni(null), 'termin nieustalony');
  assert.equal(daty.opisDni(0), 'dziś');
  assert.equal(daty.opisDni(1), 'jutro');
  assert.equal(daty.opisDni(-1), 'wczoraj — po terminie');
  assert.equal(daty.opisDni(-177), '177 dni po terminie');
  assert.equal(daty.opisDni(5), 'za 5 dni');
  for(const dni of [-500, -1, 0, 1, 500]){
    assert.ok(!/^-?\d+$/.test(daty.opisDni(dni)), `goła liczba: ${daty.opisDni(dni)}`);
  }
});

test('obiekt Date wchodzi i wychodzi bez zmiany', () => {
  const d = new Date(2026, 8, 9, 10, 30);
  assert.equal(daty.parsuj(d).getTime(), d.getTime());
  assert.equal(daty.parsuj(new Date('nic')), null);
});

test('znacznik czasu w milisekundach (Date.now()) jest datą czytelną', () => {
  const ts = Date.UTC(2026, 8, 15, 3, 30);
  assert.equal(daty.parsuj(ts).getTime(), ts);
  assert.notEqual(daty.sformatujGodzine(ts), daty.NIECZYTELNA);
  assert.notEqual(daty.sformatujZCzasem(ts), daty.NIECZYTELNA);
  assert.equal(daty.parsuj(NaN), null);
  assert.equal(daty.parsuj(Infinity), null);
  assert.equal(daty.sformatuj(NaN), daty.NIECZYTELNA);
});
