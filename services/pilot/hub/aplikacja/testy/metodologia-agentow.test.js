// Copyright (c) 2026 Danaco Official | Danaco Holding Group Sp. z o.o. All rights reserved.
// Use is subject to license terms: see the LICENSE file or https://www.danaco-group.pl
// https://github.com/DanacoOfficial | support@danaco-group.pl
/* Testy metodologii agentów silnika (dawne AGENT_META z hub-protokol.js).

   Treść każdego wpisu idzie wprost do instrukcji dla modelu, więc testy
   pilnują kształtu, nie brzmienia: komplet agentów, pola o właściwym typie,
   żadnego „undefined" i żadnej pustej pozycji. Brzmienie pilnuje wzorzec
   (npm run wzorzec-instrukcji).

   Uruchomienie: npm test */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { METODOLOGIA_AGENTOW, metaAgenta } from '../zrodlo/metodologia-agentow.js';

/* Ten sam komplet kluczy co tablica presetów w hub-protokol.js: preset bez
   metodologii dostałby instrukcję bez misji i samokontroli — bez błędu,
   po cichu. */
const KLUCZE = [
  'agent-0-orchestrator', 'agent-1-mapa', 'agent-1-karta', 'agent-2-dekonstrukcja',
  'agent-3-lex', 'agent-4-subsumpcja-klasyczna', 'agent-5-subsumpcja-kreatywna',
  'agent-6-contra', 'agent-7-brief', 'agent-8-redaktor', 'agent-9-audyt',
  'danaco-strategia', 'danaco-mowa', 'danaco-egzekucja', 'danaco-koszty',
  'danaco-zarzuty', 'danaco-proc', 'danaco-render', 'pelny',
];

test('komplet agentów — ten sam co presetów', () => {
  assert.deepEqual(Object.keys(METODOLOGIA_AGENTOW).sort(), [...KLUCZE].sort());
});

test('każdy wpis ma pola właściwego typu', () => {
  for(const [klucz, m] of Object.entries(METODOLOGIA_AGENTOW)){
    assert.equal(typeof m.lac, 'string', klucz + '.lac');
    assert.equal(typeof m.misja, 'string', klucz + '.misja');
    assert.ok(m.misja.trim().length > 0, klucz + ': pusta misja');
    for(const pole of ['metodologia', 'wywolania', 'progi_specyficzne', 'samokontrola']){
      assert.ok(Array.isArray(m[pole]), klucz + '.' + pole + ' nie jest listą');
      for(const pozycja of m[pole]){
        assert.equal(typeof pozycja, 'string', klucz + '.' + pole);
        assert.ok(pozycja.trim().length > 0, klucz + '.' + pole + ': pusta pozycja');
      }
    }
  }
});

test('każdy agent ma metodologię i samokontrolę', () => {
  // Pusta metodologia albo samokontrola usuwa z instrukcji całą sekcję.
  for(const [klucz, m] of Object.entries(METODOLOGIA_AGENTOW)){
    assert.ok(m.metodologia.length > 0, klucz + ': brak metodologii');
    assert.ok(m.samokontrola.length > 0, klucz + ': brak samokontroli');
  }
});

test('żadna treść nie niesie „undefined" ani „[object Object]"', () => {
  const tekst = JSON.stringify(METODOLOGIA_AGENTOW);
  assert.ok(!tekst.includes('undefined'));
  assert.ok(!tekst.includes('[object Object]'));
});

test('wyszukanie po kluczu; nieznany klucz i nazwa z prototypu — null', () => {
  assert.equal(metaAgenta('agent-3-lex'), METODOLOGIA_AGENTOW['agent-3-lex']);
  assert.equal(metaAgenta('agent-x'), null);
  assert.equal(metaAgenta('toString'), null);
  assert.equal(metaAgenta(null), null);
});
