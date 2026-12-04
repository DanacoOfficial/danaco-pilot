// Copyright (c) 2026 Danaco Official | Danaco Holding Group Sp. z o.o. All rights reserved.
// Use is subject to license terms: see the LICENSE file or https://www.danaco-group.pl
// https://github.com/DanacoOfficial | support@danaco-group.pl
/* Testy pamięci trasy.

   Moduł czyta stan z drzewa dokumentu i oddaje go do `sessionStorage`,
   więc test podstawia jedno i drugie. Sprawdzane jest to, co decyduje
   o zachowaniu po F5: co uznajemy za bieżący widok, czego nie zapisujemy
   i kiedy wolno przywrócić sprawę.

   Uruchomienie: npm test */
import { test } from 'node:test';
import assert from 'node:assert/strict';

let licznikImportow = 0;
async function swiezyModul(){
  return import(`../zrodlo/trasa.js?t=${++licznikImportow}`);
}

/* Najmniejszy możliwy dokument: mapa selektor → element albo lista. */
function srodowisko({ selektory = {}, listy = {}, sprawa = null, wCase = false,
                      magazyn = null } = {}){
  const magazynSesji = new Map();
  const wywolane = [];

  // Rzutowania: podstawiamy tyle, ile moduł czyta. Pełne `Storage`,
  // `Document` i `Window` to setki pól bez znaczenia dla tych przypadków.
  globalThis.sessionStorage = /** @type {any} */ ({
    getItem: k => (magazynSesji.has(k) ? magazynSesji.get(k) : null),
    setItem: (k, v) => magazynSesji.set(k, String(v)),
    removeItem: k => magazynSesji.delete(k),
  });
  globalThis.document = /** @type {any} */ ({
    hidden: false,
    querySelector: sel => selektory[sel] || null,
    querySelectorAll: sel => listy[sel] || [],
    addEventListener(){},
  });
  globalThis.window = /** @type {any} */ ({
    CURRENT_CASE: sprawa,
    __inCaseView: wCase,
    __VAULT_BY_FOLDER: magazyn,
    addEventListener(){},
    goTab: (t) => wywolane.push(['goTab', t]),
    enterCaseView: (id, sub) => wywolane.push(['enterCaseView', id, sub]),
  });
  return { magazynSesji, wywolane };
}

function element(atrybuty = {}, id = ''){
  return { id, getAttribute: (n) => (n in atrybuty ? atrybuty[n] : null) };
}

test('bieżącym widokiem jest aktywna sekcja z listy zakładek', async () => {
  srodowisko({ listy: { '.section.active': [element({}, 'terminy')] } });
  const trasa = await swiezyModul();
  assert.deepEqual(trasa.migawka(), { view: 'tab', tab: 'terminy' });
});

test('sekcja spoza listy zakładek nie jest trasą', async () => {
  srodowisko({ listy: { '.section.active': [element({}, 'akta-sprawy')] } });
  const trasa = await swiezyModul();
  assert.equal(trasa.migawka(), null);
});

test('gdy sekcji nie ma, trasę bierzemy z aktywnego łącza paska', async () => {
  srodowisko({ selektory: { '.sb-link.active[data-tab]': element({ 'data-tab': 'skaner' }) } });
  const trasa = await swiezyModul();
  assert.deepEqual(trasa.migawka(), { view: 'tab', tab: 'skaner' });
});

test('widok sprawy rozpoznaje jawna flaga, nie widoczność bloku', async () => {
  srodowisko({
    wCase: true,
    sprawa: { id: 'sprawa-1' },
    selektory: { '.cv-tab.active[data-tabid]': element({ 'data-tabid': 'dokumenty' }) },
    // Sekcja globalna też jest aktywna — flaga ma wygrać.
    listy: { '.section.active': [element({}, 'sprawy')] },
  });
  const trasa = await swiezyModul();
  assert.deepEqual(trasa.migawka(),
    { view: 'case', caseId: 'sprawa-1', subTab: 'dokumenty' });
});

test('flaga bez sprawy nie robi z niczego widoku sprawy', async () => {
  srodowisko({ wCase: true, sprawa: null,
    listy: { '.section.active': [element({}, 'sprawy')] } });
  const trasa = await swiezyModul();
  assert.deepEqual(trasa.migawka(), { view: 'tab', tab: 'sprawy' });
});

test('Pulpit nie jest zapisywany — to stan domyślny', async () => {
  const { magazynSesji } = srodowisko({
    listy: { '.section.active': [element({}, 'pulpit')] } });
  const trasa = await swiezyModul();
  sessionStorage.setItem('danaco_route', '{"view":"tab","tab":"skaner"}');
  trasa.zapisz();
  assert.equal(magazynSesji.get('danaco_route'), undefined,
    'wejście na Pulpit powinno kasować zapamiętaną trasę');
});

test('inna zakładka zapisuje się i daje się odczytać', async () => {
  srodowisko({ listy: { '.section.active': [element({}, 'biblioteka')] } });
  const trasa = await swiezyModul();
  trasa.zapisz();
  assert.deepEqual(trasa.odczytaj(), { view: 'tab', tab: 'biblioteka' });
});

test('uszkodzony zapis nie wywraca odczytu', async () => {
  srodowisko();
  const trasa = await swiezyModul();
  sessionStorage.setItem('danaco_route', '{to nie jest JSON');
  assert.equal(trasa.odczytaj(), null);
});

test('przywracanie zakładki woła goTab', async () => {
  const { wywolane } = srodowisko();
  const trasa = await swiezyModul();
  sessionStorage.setItem('danaco_route', '{"view":"tab","tab":"szablony"}');
  trasa.przywroc();
  assert.deepEqual(wywolane, [['goTab', 'szablony']]);
});

test('sprawa, której nie ma w magazynie, nie jest przywracana', async () => {
  const { wywolane } = srodowisko({ magazyn: { 'inna': { folder: 'inna' } } });
  const trasa = await swiezyModul();
  sessionStorage.setItem('danaco_route', '{"view":"case","caseId":"znikla"}');
  trasa.przywroc();
  assert.deepEqual(wywolane, [], 'przywrócono sprawę, której nie ma');
});

test('sprawa obecna w magazynie wraca wraz z podzakładką', async () => {
  const { wywolane } = srodowisko({
    magazyn: { 'teczka': { id: 'sprawa-7', folder: 'teczka' } } });
  const trasa = await swiezyModul();
  sessionStorage.setItem('danaco_route',
    '{"view":"case","caseId":"sprawa-7","subTab":"pisma"}');
  trasa.przywroc();
  assert.deepEqual(wywolane, [['enterCaseView', 'sprawa-7', 'pisma']]);
});

test('brak zapisanej trasy nie woła niczego', async () => {
  const { wywolane } = srodowisko();
  const trasa = await swiezyModul();
  trasa.przywroc();
  assert.deepEqual(wywolane, []);
});
