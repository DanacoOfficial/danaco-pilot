// Copyright (c) 2026 Danaco Official | Danaco Holding Group Sp. z o.o. All rights reserved.
// Use is subject to license terms: see the LICENSE file or https://www.danaco-group.pl
// https://github.com/DanacoOfficial | support@danaco-group.pl
/* Testy presetów silnika (dawne PRESETY z hub-protokol.js).

   Treść zadania idzie wprost do modelu, więc brzmienie pilnuje wzorzec
   (npm run wzorzec-instrukcji). Tu sprawdzany jest kształt: komplet
   presetów zgodny z metodologią agentów, pola właściwego typu, zadanie
   bez „undefined" i trzy zadania, które zaczynają się od bloku rygoru.

   Uruchomienie: npm test */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { PRESETY_SILNIKA } from '../zrodlo/presety-silnika.js';
import { METODOLOGIA_AGENTOW } from '../zrodlo/metodologia-agentow.js';

test('komplet presetów ten sam co metodologii agentów', () => {
  // Preset bez metodologii dostałby instrukcję bez misji i samokontroli.
  assert.deepEqual(Object.keys(PRESETY_SILNIKA).sort(), Object.keys(METODOLOGIA_AGENTOW).sort());
});

test('każdy preset ma pola właściwego typu', () => {
  for(const [klucz, p] of Object.entries(PRESETY_SILNIKA)){
    for(const pole of ['grupa', 'lab', 'opis', 'agent']){
      assert.equal(typeof p[pole], 'string', klucz + '.' + pole);
      assert.ok(p[pole].trim().length > 0, klucz + '.' + pole + ' puste');
    }
    assert.ok(Array.isArray(p.sekcje), klucz + '.sekcje');
    assert.equal(typeof p.zadanie, 'function', klucz + '.zadanie');
    // Część presetów nie ma szablonu DOCX i niesie jawne `szablon: null`
    // (instrukcja pomija wtedy wiersz „Szablon DOCX artefaktu").
    if(p.szablon != null) assert.match(p.szablon, /\.docx$/, klucz + '.szablon');
  }
});

test('zadanie jest tekstem bez „undefined" — z dodatkiem i bez', () => {
  for(const [klucz, p] of Object.entries(PRESETY_SILNIKA)){
    for(const dodatek of ['', 'DODATEK']){
      const t = p.zadanie(null, dodatek, {});
      assert.equal(typeof t, 'string', klucz);
      assert.ok(t.length > 0, klucz + ': puste zadanie');
      assert.ok(!t.includes('undefined'), klucz + ': „undefined" w zadaniu');
    }
  }
});

test('trzy zadania zaczynają się od bloku rygoru sprawy', () => {
  const zRygorem = Object.entries(PRESETY_SILNIKA)
    .filter(([, p]) => p.zadanie({ rygor: 'sciezka_sn' }, '', {}).startsWith('## RYGOR PISMA\nrygor: **sciezka_sn**'))
    .map(([k]) => k);
  assert.equal(zRygorem.length, 3, zRygorem.join(', '));
  assert.ok(zRygorem.includes('agent-3-lex'));
});

test('preset otwarty oddaje pytanie operatora albo prośbę o nie', () => {
  assert.equal(PRESETY_SILNIKA.pelny.zadanie(null, 'Czy termin minął?', {}), 'Czy termin minął?');
  assert.match(PRESETY_SILNIKA.pelny.zadanie(null, '', {}), /opisz konkretne pytanie/);
});
