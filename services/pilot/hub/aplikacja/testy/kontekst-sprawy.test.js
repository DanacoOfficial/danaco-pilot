// Copyright (c) 2026 Danaco Official | Danaco Holding Group Sp. z o.o. All rights reserved.
// Use is subject to license terms: see the LICENSE file or https://www.danaco-group.pl
// https://github.com/DanacoOfficial | support@danaco-group.pl
/* Testy kontekstu sprawy składanego dla silnika.

   Ta funkcja produkuje dokładnie to, co model wie o sprawie. Pole, które
   z niej wypadnie, nie zniknie z ekranu ani nie zapali się na czerwono —
   przestanie po prostu docierać do modelu. Testy pilnują więc dwóch rzeczy:
   że sekcja pojawia się, gdy ma dane, i że znika, gdy ich nie ma.

   Uruchomienie: npm test */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { zbuduj } from '../zrodlo/kontekst-sprawy.js';

const SPRAWA = {
  sygnatura: 'II K 507/25',
  folder: 'teczka-507',
  sad: 'Sąd Rejonowy w Kędzierzynie-Koźlu',
  rodzaj: 'karna',
  rezim: 'k.p.k.',
  rola: 'obrońca',
  etap: 'postępowanie sądowe',
  klient: 'Jan Kowalski',
  strona_przeciw: 'Prokuratura Rejonowa',
};

test('nagłówek niesie sygnaturę, a przy jej braku folder', () => {
  assert.ok(zbuduj(SPRAWA, {}).startsWith('# KONTEKST SPRAWY · II K 507/25'));
  assert.ok(zbuduj({ folder: 'teczka-507' }, {}).startsWith('# KONTEKST SPRAWY · teczka-507'));
});

test('identyfikacja jest zawsze, nawet przy pustym magazynie', () => {
  const s = zbuduj(SPRAWA, {});
  assert.ok(s.includes('## IDENTYFIKACJA'));
  assert.ok(s.includes('Sąd Rejonowy w Kędzierzynie-Koźlu'));
  assert.ok(s.includes('reżim: **k.p.k.**'));
  assert.ok(s.includes('rola: obrońca'));
});

test('brak danych daje myślnik, nie „undefined"', () => {
  const s = zbuduj({}, {});
  assert.ok(!s.includes('undefined'), s);
  assert.ok(!s.includes('null'), s);
  assert.ok(s.includes('- Sygnatura: —'));
});

test('osoba fizyczna i firma mają inny opis strony', () => {
  const osoba = zbuduj(SPRAWA, { klient_dane: { imie: 'Jan', nazwisko: 'Kowalski', pesel: '80010112345' } });
  assert.ok(osoba.includes('Jan Kowalski'), osoba);
  assert.ok(osoba.includes('PESEL: 80010112345'), osoba);

  const firma = zbuduj(SPRAWA, { klient_dane: { typ: 'firma', firma: 'Danaco sp. z o.o.', nip: '1234567890' } });
  assert.ok(firma.includes('Danaco sp. z o.o.'), firma);
  assert.ok(firma.includes('NIP: 1234567890'), firma);
});

test('pusty magazyn nie produkuje pustych sekcji', () => {
  const s = zbuduj(SPRAWA, {});
  for(const naglowek of ['## DOKUMENTY W AKTACH', '## DOTYCHCZASOWY STAN FAKTYCZNY',
                         '## DOTYCHCZASOWE ZARZUTY', '## DOWODY KLUCZOWE',
                         '## DOTYCHCZASOWA STRATEGIA', '## DOTYCHCZASOWE RYZYKA',
                         '## OBECNE TERMINY', '## OTWARTE ZADANIA OPERATORA',
                         '## ZGROMADZONE ORZECZNICTWO', '## OSTATNIE CZYNNOŚCI W SPRAWIE',
                         '## PISMA W SPRAWIE', '## OSTATNIE SESJE Z CLAUDE.AI']){
    assert.ok(!s.includes(naglowek), `pusta sekcja: ${naglowek}`);
  }
});

test('każda sekcja pojawia się, gdy ma dane', () => {
  const magazyn = {
    dokumenty: [{ id: 'D-01', cat: 'sad', nazwa: 'Akt oskarżenia.pdf', kluczowy: true }],
    stan_faktyczny: [{ data: '2026-01-02', fakt: 'Zdarzenie' }],
    zarzuty: [{ nr: 1, podstawa: 'art. 286 k.k.', tresc: 'oszustwo' }],
    dowody: [{ id: 'DW-1', nazwa: 'Nagranie', rola: 'kluczowy' }],
    strategia: [{ wariant: 'A', prawdopodobienstwo: '60%', cel: 'uniewinnienie' }],
    ryzyka: [{ poziom: 'wysokie', opis: 'świadek koronny' }],
    terminy: [{ data: '2026-10-01', rodzaj: 'rozprawa', opis: 'sala 12' }],
    todo: [{ deadline: '2026-09-20', priorytet: 'wysoki', tresc: 'wniosek dowodowy' }],
    orzecznictwo: [{ sygnatura: 'III KK 1/20', sad: 'SN', teza: 'teza' }],
    dziennik: [{ data: '2026-09-01', typ: 'pismo', opis: 'wpłynęło' }],
    pisma: [{ id: 'P-1', tytul: 'Apelacja', status: 'draft' }],
    sesje_claude: [{ data: '2026-09-01T10:00', preset: 'agent-7-brief', status: 'ok' }],
  };
  const s = zbuduj(SPRAWA, magazyn);
  for(const fragment of ['D-01', 'Akt oskarżenia.pdf', 'Zdarzenie', 'art. 286 k.k.',
                         'Nagranie', 'uniewinnienie', 'świadek koronny', 'sala 12',
                         'wniosek dowodowy', 'III KK 1/20', 'wpłynęło', 'Apelacja',
                         'agent-7-brief']){
    assert.ok(s.includes(fragment), `brak w kontekście: ${fragment}`);
  }
});

test('zamknięte zadania nie idą do modelu', () => {
  const s = zbuduj(SPRAWA, { todo: [
    { tresc: 'zrobione', zakonczone: true },
    { tresc: 'otwarte', zakonczone: false },
  ] });
  assert.ok(s.includes('otwarte'), s);
  assert.ok(!s.includes('zrobione'), s);
});

test('same zamknięte zadania nie tworzą sekcji', () => {
  const s = zbuduj(SPRAWA, { todo: [{ tresc: 'zrobione', zakonczone: true }] });
  assert.ok(!s.includes('## OTWARTE ZADANIA OPERATORA'), s);
});

test('dziennik idzie od najnowszej czynności i najwyżej dziesięć', () => {
  const dziennik = Array.from({ length: 14 }, (_, i) => ({
    data: `2026-09-${String(i + 1).padStart(2, '0')}`, typ: 'wpis', opis: `czynność ${i + 1}`,
  }));
  const s = zbuduj(SPRAWA, { dziennik });
  assert.equal((s.match(/\| wpis \|/g) || []).length, 10);
  assert.ok(s.includes('czynność 14'), 'brak najnowszej');
  assert.ok(!s.includes('czynność 4'), 'najstarsze miały odpaść');
  // Kolejność: najnowsza przed starszą.
  assert.ok(s.indexOf('czynność 14') < s.indexOf('czynność 13'), s);
});

test('sesje z Claude.ai — najwyżej pięć ostatnich', () => {
  const sesje = Array.from({ length: 8 }, (_, i) => ({
    data: `2026-09-0${i + 1}T10:00`, preset: `preset-${i + 1}`, status: 'ok',
  }));
  const s = zbuduj(SPRAWA, { sesje_claude: sesje });
  assert.ok(s.includes('preset-8'), 'brak ostatniej');
  assert.ok(!s.includes('preset-3'), 'starsze miały odpaść');
});

test('teza orzeczenia jest przycinana do 200 znaków', () => {
  const dluga = 'x'.repeat(400);
  const s = zbuduj(SPRAWA, { orzecznictwo: [{ sygnatura: 'I CSK 1/20', teza: dluga }] });
  assert.ok(s.includes('x'.repeat(200)), 'brak przyciętej tezy');
  assert.ok(!s.includes('x'.repeat(201)), 'teza nieprzycięta');
});

test('brak magazynu nie wywraca składania', () => {
  for(const magazyn of [null, undefined, {}]){
    const s = zbuduj(SPRAWA, magazyn);
    assert.ok(s.includes('## IDENTYFIKACJA'));
  }
});
