// Copyright (c) 2026 Danaco Official | Danaco Holding Group Sp. z o.o. All rights reserved.
// Use is subject to license terms: see the LICENSE file or https://www.danaco-group.pl
// https://github.com/DanacoOfficial | support@danaco-group.pl
/* Testy base64: zwykła postać dla wgrywanych plików i postać adresowa
   (url) dla kluczy dostępu na ekranie blokady.

   Wzorcem poprawności jest Buffer z Node — niezależna implementacja,
   więc test nie sprawdza modułu nim samym.

   Uruchomienie: npm test */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { buforNaBase64, buforNaBase64url, base64urlNaBufor } from '../zrodlo/base64.js';

const bajty = n => new Uint8Array(randomBytes(n));

test('zwykła postać zgodna z Buffer — od pustego do kilkuset KiB', () => {
  for(const n of [0, 1, 2, 3, 4, 31, 32767, 32768, 32769, 100000, 300001]){
    const b = bajty(n);
    assert.equal(buforNaBase64(b.buffer), Buffer.from(b).toString('base64'), 'n=' + n);
  }
});

test('plik większy niż porcja 32 KiB nie gubi bajtów na granicy porcji', () => {
  // Granica porcji to miejsce, w którym ręczne dzielenie najłatwiej gubi
  // albo dubluje bajt — stąd rozmiary tuż przy wielokrotności 32 KiB.
  const b = bajty(3 * 32768 + 1);
  const wynik = Buffer.from(buforNaBase64(b.buffer), 'base64');
  assert.equal(wynik.length, b.length);
  assert.ok(wynik.equals(Buffer.from(b)));
});

test('postać adresowa zgodna z Buffer base64url, bez +, / i =', () => {
  for(const n of [1, 2, 3, 16, 32, 64, 65, 255]){
    const b = bajty(n);
    const t = buforNaBase64url(b.buffer);
    assert.equal(t, Buffer.from(b).toString('base64url'), 'n=' + n);
    assert.ok(!/[+/=]/.test(t), t);
  }
});

test('powrót z postaci adresowej — z dopełnieniem i bez', () => {
  for(const n of [0, 1, 2, 3, 20, 32, 64, 97]){
    const b = bajty(n);
    const bez = Buffer.from(b).toString('base64url');
    const z = bez + '='.repeat((4 - bez.length % 4) % 4);
    for(const t of [bez, z]){
      assert.ok(Buffer.from(base64urlNaBufor(t)).equals(Buffer.from(b)), 'n=' + n + ' ' + t);
    }
  }
});

test('widok na część bufora koduje tylko tę część', () => {
  const b = bajty(64);
  const widok = b.subarray(10, 30);
  assert.equal(buforNaBase64(widok), Buffer.from(widok).toString('base64'));
});
