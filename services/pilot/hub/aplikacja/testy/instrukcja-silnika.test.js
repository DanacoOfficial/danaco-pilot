// Copyright (c) 2026 Danaco Official | Danaco Holding Group Sp. z o.o. All rights reserved.
// Use is subject to license terms: see the LICENSE file or https://www.danaco-group.pl
// https://github.com/DanacoOfficial | support@danaco-group.pl
/* Testy instrukcji dla silnika — tekstu, który dostaje model.

   Pełną zgodność z dawnym `engineCall` sprawdza wzorzec wszystkich presetów
   zapisany w przeglądarce przed wyjęciem. Tu sprawdzane jest to, co ma
   zostać prawdą przy każdej przyszłej zmianie: które sekcje się pojawiają,
   skąd biorą się progi i instrukcje operatora, i że w tekście nie ląduje
   „undefined".

   Uruchomienie: npm test */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { zloz } from '../zrodlo/instrukcja-silnika.js';

const SPRAWA = { sygnatura: 'I C 123/26', folder: 'kowalski' };
const CZAS = '2026-09-10T12:00:00.000Z';

const podstawa = (dodatkowe = {}) => zloz({
  agent: 'Agent-3 LEX', sprawa: SPRAWA, magazyn: null, zadanie: 'Zbadaj podstawę prawną.',
  czas: CZAS, ...dodatkowe,
});

test('nagłówek, zadanie i stopka są zawsze', () => {
  const t = podstawa();
  assert.ok(t.startsWith('# AKTYWUJ system Danaco Core CRS\n'));
  assert.match(t, /## AGENT \/ MODUŁ\n\*\*Agent-3 LEX\*\*\n/);
  assert.match(t, /\n## ZADANIE\nZbadaj podstawę prawną\.\n/);
  assert.ok(t.endsWith('_Wygenerowano przez Danaco HUB · 2026-09-10T12:00:00.000Z_\n'
    + '_Sprawa: I C 123/26 · Rygor: rygor · Reżim: KPC · Tryb: STANDARD · Preset: —_\n'));
});

test('stopka bez sygnatury podaje folder', () => {
  const t = zloz({ agent: 'A', sprawa: { folder: 'nowak' }, zadanie: 'x', czas: CZAS });
  assert.match(t, /_Sprawa: nowak · /);
});

test('progi w tekście idą za rygorem sprawy', () => {
  const t = podstawa({ magazyn: { rygor: 'sciezka_sn' } });
  assert.match(t, /Rygor pisma: \*\*sciezka_sn\*\* — najwyższy/);
  assert.match(t, /`pokaz_artykul\(\)` ≥ 10 wywołań/);
  assert.match(t, /\(max 0 wystąpień w całej odpowiedzi\)/);
  assert.match(t, / · Rygor: sciezka_sn · /);
});

test('tryb pracy i reżim z konfiguracji, gdy sprawa ich nie ma', () => {
  const t = podstawa({ crs: { tryb_pracy: 'EMERGENCY', domyslny_rezim: 'KPK' } });
  assert.match(t, /- Tryb pracy: \*\*EMERGENCY\*\* \(fast-path dla terminów <48h/);
  assert.match(t, / · Reżim: KPK · Tryb: EMERGENCY · /);
});

test('tryb spoza listy — bez opisu, ale bez „undefined"', () => {
  const t = podstawa({ crs: { tryb_pracy: 'SZYBKI' } });
  assert.match(t, /- Tryb pracy: \*\*SZYBKI\*\* \n\n/);
  assert.ok(!t.includes('undefined'));
});

test('bez metadanych agenta nie ma sekcji misji, metodologii ani samokontroli', () => {
  const t = podstawa();
  for(const naglowek of ['## MISJA AGENTA', '## METODOLOGIA MYŚLENIA', '## WYMAGANE WYWOŁANIA',
                         '## PROGI LICZBOWE TEGO AGENTA', '## SAMOKONTROLA', '## WYMAGANY FORMAT WYJŚCIA']){
    assert.ok(!t.includes(naglowek), naglowek);
  }
});

test('metadane agenta dają swoje sekcje, w kolejności', () => {
  const t = podstawa({
    klucz: 'agent-3-lex',
    meta: { lac: 'Lex', misja: 'Znajdź normy.', metodologia: ['krok 1'], wywolania: ['pokaz_artykul'],
            progi_specyficzne: ['≥ 5 artykułów'], samokontrola: ['Czy każda teza ma normę?'] },
    sekcje: ['PODSTAWA', 'LINIE'],
  });
  const kolejnosc = ['## MISJA AGENTA', '## METODOLOGIA MYŚLENIA', '## WYMAGANE WYWOŁANIA MODUŁÓW SILNIKA',
    '## PROGI LICZBOWE TEGO AGENTA', '## ZADANIE', '## WYMAGANY FORMAT WYJŚCIA', '## SAMOKONTROLA PRZED ZWROTEM',
    '## ZAKAZY STYLISTYCZNE'].map(n => t.indexOf(n));
  assert.ok(kolejnosc.every(i => i > 0), JSON.stringify(kolejnosc));
  assert.deepEqual([...kolejnosc].sort((a, b) => a - b), kolejnosc);
  assert.match(t, /\*\*Agent-3 LEX\*\* \*\(Lex\)\*\n/);
  assert.match(t, /- `## PODSTAWA`\n- `## LINIE`\n/);
  assert.match(t, /- \[ \] Czy każda teza ma normę\?\n/);
  assert.match(t, / · Preset: agent-3-lex_\n$/);
});

test('łacińska nazwa „—" nie trafia do nagłówka agenta', () => {
  const t = podstawa({ meta: { lac: '—' } });
  assert.match(t, /\*\*Agent-3 LEX\*\*\n/);
});

test('szablon DOCX, jeśli preset go ma', () => {
  assert.match(podstawa({ szablon: 'apelacja.docx' }), /Szablon DOCX artefaktu: `apelacja\.docx`\n/);
});

test('instrukcje domyślne operatora z konfiguracji — tylko przy znanym kluczu', () => {
  const crs = { agenci: { 'agent-3-lex': { instrukcje: '  Tylko SN.  ' } } };
  assert.match(podstawa({ klucz: 'agent-3-lex', crs }),
    /\n## INSTRUKCJE DOMYŚLNE OPERATORA \(z konfiguracji silnika\)\nTylko SN\.\n/);
  assert.ok(!podstawa({ crs }).includes('INSTRUKCJE DOMYŚLNE'));
});

test('dodatek operatora idzie po instrukcjach domyślnych, przed stopką', () => {
  const crs = { agenci: { 'agent-3-lex': { instrukcje: 'domyślne' } } };
  const t = podstawa({ klucz: 'agent-3-lex', crs, dodatek: 'tylko art. 5' });
  const iDomyslne = t.indexOf('## INSTRUKCJE DOMYŚLNE');
  const iDodatek = t.indexOf('## DODATKOWE INSTRUKCJE OPERATORA (ad-hoc dla tego wywołania)\ntylko art. 5\n');
  assert.ok(iDomyslne > 0 && iDodatek > iDomyslne);
  assert.ok(iDodatek < t.indexOf('\n---\n'));
});
