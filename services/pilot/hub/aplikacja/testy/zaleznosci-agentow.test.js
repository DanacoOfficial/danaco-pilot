// Copyright (c) 2026 Danaco Official | Danaco Holding Group Sp. z o.o. All rights reserved.
// Use is subject to license terms: see the LICENSE file or https://www.danaco-group.pl
// https://github.com/DanacoOfficial | support@danaco-group.pl
/* Testy zależności agentów silnika i werdyktów bramek audytu.

   Dwie rzeczy są tu ważne: „zakończony" nie znaczy „gotowy" (stempel
   'completed' pada już przy jednej linii treści) oraz werdykt bramki
   czytany z tekstu — przed poprawką „nie zaliczono" świeciło na zielono.

   Uruchomienie: npm test */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  ZALEZNOSCI, KLUCZE_STATUSU, statusAgenta, zaleznoscKompletna,
  zaleznosciSpelnione, werdyktBramki, podzakladkaAgenta,
} from '../zrodlo/zaleznosci-agentow.js';

const zakonczony = { status: 'completed', last_run: '2026-09-10', sections: [] };

/* ── Spójność tablic ─────────────────────────────────────────── */

test('każda zależność ma klucz statusu w magazynie', () => {
  // Zależność bez klucza statusu byłaby wiecznie 'pending' i blokowała agenta.
  for(const [agent, wymaga] of Object.entries(ZALEZNOSCI)){
    assert.ok(KLUCZE_STATUSU[agent], agent);
    for(const d of wymaga) assert.ok(KLUCZE_STATUSU[d], agent + ' → ' + d);
  }
});

test('zależności nie tworzą cyklu', () => {
  const stan = {};
  const odwiedz = (a, droga) => {
    assert.ok(stan[a] !== 'w toku', 'cykl: ' + droga.concat(a).join(' → '));
    if(stan[a] === 'gotowe') return;
    stan[a] = 'w toku';
    for(const d of ZALEZNOSCI[a] || []) odwiedz(d, droga.concat(a));
    stan[a] = 'gotowe';
  };
  Object.keys(ZALEZNOSCI).forEach(a => odwiedz(a, []));
});

/* ── Status ──────────────────────────────────────────────────── */

test('status: brak sprawy, brak wpisu i nieznany agent to pending', () => {
  assert.equal(statusAgenta(null, 'agent-1-mapa').status, 'pending');
  assert.equal(statusAgenta({}, 'agent-1-mapa').status, 'pending');
  assert.equal(statusAgenta({ agent_status: { agent_1_mapa: zakonczony } }, 'agent-x').status, 'pending');
  assert.equal(statusAgenta({ agent_status: { agent_1_mapa: zakonczony } }, 'toString').status, 'pending');
});

test('status zapisany w magazynie wraca bez zmian', () => {
  const sprawa = { agent_status: { agent_3_lex: zakonczony } };
  assert.equal(statusAgenta(sprawa, 'agent-3-lex'), zakonczony);
});

test('domyślny status jest za każdym razem nowym obiektem', () => {
  const a = statusAgenta(null, 'agent-1-mapa');
  a.sections.push('x');
  assert.deepEqual(statusAgenta(null, 'agent-1-mapa').sections, []);
});

/* ── Pokrycie danych ─────────────────────────────────────────── */

test('mapa sprawy wymaga i stanu faktycznego, i kalendarium', () => {
  assert.equal(zaleznoscKompletna({ stan_faktyczny: [1] }, 'agent-1-mapa'), false);
  assert.equal(zaleznoscKompletna({ kalendarium: [1] }, 'agent-1-mapa'), false);
  assert.equal(zaleznoscKompletna({ stan_faktyczny: [1], kalendarium: [1] }, 'agent-1-mapa'), true);
});

test('dekonstrukcja wymaga co najmniej jednego znaleziska', () => {
  assert.equal(zaleznoscKompletna({ dekonstrukcja: {} }, 'agent-2-dekonstrukcja'), false);
  assert.equal(zaleznoscKompletna({ dekonstrukcja: { _meta: { liczba_znalezisk: 0 } } }, 'agent-2-dekonstrukcja'), false);
  assert.equal(zaleznoscKompletna({ dekonstrukcja: { _meta: { liczba_znalezisk: 2 } } }, 'agent-2-dekonstrukcja'), true);
});

test('LEX wymaga śladu wywołań; agent bez progu nie blokuje; brak sprawy blokuje', () => {
  assert.equal(zaleznoscKompletna({ lex_trace: [] }, 'agent-3-lex'), false);
  assert.equal(zaleznoscKompletna({ lex_trace: [{}] }, 'agent-3-lex'), true);
  assert.equal(zaleznoscKompletna({}, 'agent-7-brief'), true);
  assert.equal(zaleznoscKompletna(null, 'agent-7-brief'), false);
});

test('sam stempel completed bez danych nie spełnia zależności', () => {
  const stempel = { agent_status: { agent_1_mapa: zakonczony, agent_2_dekonstrukcja: zakonczony } };
  assert.equal(zaleznosciSpelnione(stempel, 'agent-3-lex'), false);
  const pelna = {
    ...stempel, stan_faktyczny: [1], kalendarium: [1],
    dekonstrukcja: { _meta: { liczba_znalezisk: 1 } },
  };
  assert.equal(zaleznosciSpelnione(pelna, 'agent-3-lex'), true);
});

test('agent bez zależności i agent spoza tablicy są zawsze gotowe', () => {
  assert.equal(zaleznosciSpelnione({}, 'agent-1-mapa'), true);
  assert.equal(zaleznosciSpelnione({}, 'danaco-koszty'), true);
  assert.equal(zaleznosciSpelnione(null, 'agent-1-mapa'), true);
});

/* ── Werdykt bramki ──────────────────────────────────────────── */

test('wartości zapisane dziś w magazynie wychodzą jak dotąd', () => {
  assert.equal(werdyktBramki('PASS'), 'PASS');
  assert.equal(werdyktBramki('FAIL'), 'FAIL');
  assert.equal(werdyktBramki('POMINIETY'), 'PENDING');
  assert.equal(werdyktBramki({ tresc: 'x', pass: true }), 'PASS');
  assert.equal(werdyktBramki({ tresc: 'x', pass: false }), 'FAIL');
  assert.equal(werdyktBramki({ status: 'PASS' }), 'PASS');
  assert.equal(werdyktBramki({ wynik: 'odrzucono' }), 'FAIL');
  assert.equal(werdyktBramki(null), null);
  assert.equal(werdyktBramki(undefined), null);
});

test('bramka niezaliczona nie świeci na zielono', () => {
  // Przed poprawką wzorzec zaliczenia szedł pierwszy i łapał podciągi:
  // „nie zaliczono" zawiera „zalicz", „blokada" zawiera „ok".
  assert.equal(werdyktBramki('nie zaliczono'), 'FAIL');
  assert.equal(werdyktBramki('Niezaliczona'), 'FAIL');
  assert.equal(werdyktBramki('blokada'), 'FAIL');
  assert.equal(werdyktBramki('zablokowano'), 'FAIL');
  assert.equal(werdyktBramki({ status: 'nie zaliczono' }), 'FAIL');
});

test('zaliczenie z dopiskiem zostaje zaliczeniem', () => {
  assert.equal(werdyktBramki('zaliczono'), 'PASS');
  assert.equal(werdyktBramki('OK'), 'PASS');
  assert.equal(werdyktBramki('PASS — bez blokad'), 'PASS');
});

/* ── Podzakładka ─────────────────────────────────────────────── */

test('wynik agenta trafia do właściwej podzakładki', () => {
  assert.equal(podzakladkaAgenta('agent-3-lex'), 'lex');
  assert.equal(podzakladkaAgenta('agent-0-orchestrator'), 'audyt');
  assert.equal(podzakladkaAgenta('agent-1-mapa'), null);
  assert.equal(podzakladkaAgenta('constructor'), null);
});
