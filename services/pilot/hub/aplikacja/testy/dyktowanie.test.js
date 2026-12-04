// Copyright (c) 2026 Danaco Official | Danaco Holding Group Sp. z o.o. All rights reserved.
// Use is subject to license terms: see the LICENSE file or https://www.danaco-group.pl
// https://github.com/DanacoOfficial | support@danaco-group.pl
/* Testy obróbki frazy z rozpoznawania mowy.

   Trzy rzeczy są tu polskie i dlatego mają testy: granice słów przy
   usuwaniu wtrąceń („no" nie może wyciąć się z „nowy"), kolejność
   usuwania (dłuższe pierwsze) oraz wybór znaku końca po pierwszym słowie.

   Uruchomienie: npm test */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { przetworzFraze, filtrujWtracenia, SLOWA_PYTAJACE } from '../zrodlo/dyktowanie.js';

const PELNE = {
  dyk_wtracenia: true,
  dyk_wtracenia_lista: 'yyy, eee, no, wiesz, znaczy',
  dyk_zdania: true,
  dyk_interpunkcja: true,
};

/* ── Wtrącenia ────────────────────────────────────────────────── */

test('wtrącenie znika, słowo je zawierające zostaje', () => {
  // „no" w środku „nowy" i „norma" musi przetrwać — inaczej dyktowanie
  // zjada treść pisma.
  const wynik = filtrujWtracenia('no nowy wniosek no i norma prawna', 'no');
  assert.equal(wynik, 'nowy wniosek i norma prawna');
});

test('dłuższe wtrącenie usuwane przed krótszym', () => {
  const wynik = filtrujWtracenia('no i tak dalej', 'no, no i');
  assert.equal(wynik, 'tak dalej', wynik);
});

test('wtrącenie na początku, w środku i na końcu', () => {
  assert.equal(filtrujWtracenia('yyy sąd yyy orzekł yyy', 'yyy'), 'sąd orzekł');
});

test('wtrącenie między przecinkami nie zostawia drugiego przecinka', () => {
  // Przed poprawką wychodziło „sąd orzekł,, że tak" — dyktowanie z wtrąceniem
  // w środku zdania zostawiało zdublowany przecinek w tekście operatora.
  assert.equal(filtrujWtracenia('sąd orzekł, no, że tak', 'no'), 'sąd orzekł, że tak');
  assert.equal(filtrujWtracenia('sąd, no; że tak', 'no'), 'sąd, że tak');
});

test('wtrącenie otwierające zdanie nie zostawia przecinka na początku', () => {
  assert.equal(filtrujWtracenia('no, sąd orzekł', 'no'), 'sąd orzekł');
});

test('zdanie bez wtrąceń nie traci własnych przecinków', () => {
  assert.equal(filtrujWtracenia('sąd orzekł, że tak', 'no'), 'sąd orzekł, że tak');
  assert.equal(filtrujWtracenia('raz, dwa, trzy', 'no'), 'raz, dwa, trzy');
});

test('znak specjalny na liście wtrąceń nie wywraca wyrażenia', () => {
  assert.equal(filtrujWtracenia('a (b) c', '(b)'), 'a c');
});

test('pusta lista wtrąceń zostawia tekst bez zmian', () => {
  assert.equal(filtrujWtracenia('  sąd   orzekł  ', ''), 'sąd orzekł');
});

/* ── Znak końca zdania ────────────────────────────────────────── */

test('zdanie oznajmujące dostaje kropkę', () => {
  assert.equal(przetworzFraze('sąd oddalił wniosek', PELNE), 'Sąd oddalił wniosek.');
});

test('każde słowo pytające daje pytajnik', () => {
  for(const slowo of SLOWA_PYTAJACE){
    const wynik = przetworzFraze(slowo + ' termin rozprawy', PELNE);
    assert.ok(wynik.endsWith('?'), `${slowo} → ${wynik}`);
  }
});

test('istniejący znak końca nie jest dublowany', () => {
  for(const koniec of ['.', '!', '?', '…', ':', ';']){
    const wynik = przetworzFraze('gotowe' + koniec, PELNE);
    assert.equal(wynik, 'Gotowe' + koniec);
  }
});

test('pierwsze słowo z przecinkiem nadal rozpoznaje pytanie', () => {
  // „czy, " po rozpoznaniu mowy zdarza się — znaki spoza alfabetu odpadają.
  assert.ok(przetworzFraze('czy, sąd orzekł', PELNE).endsWith('?'));
});

/* ── Ustawienia ───────────────────────────────────────────────── */

test('bez interpunkcji nie dokłada znaku końca', () => {
  const wynik = przetworzFraze('sąd oddalił wniosek',
    { dyk_zdania: true, dyk_interpunkcja: false });
  assert.equal(wynik, 'Sąd oddalił wniosek');
});

test('bez wielkiej litery i bez interpunkcji tekst zostaje surowy', () => {
  assert.equal(przetworzFraze('sąd oddalił wniosek', {}), 'sąd oddalił wniosek');
});

test('wyłączony filtr zostawia wtrącenia', () => {
  const wynik = przetworzFraze('no sąd orzekł',
    { dyk_wtracenia: false, dyk_wtracenia_lista: 'no', dyk_zdania: true });
  assert.equal(wynik, 'No sąd orzekł');
});

test('fraza złożona z samych wtrąceń daje pusty wynik', () => {
  assert.equal(przetworzFraze('yyy eee', PELNE), '');
});

test('puste i nietekstowe wejście nie wywraca obróbki', () => {
  for(const wejscie of ['', '   ', null, undefined]){
    assert.equal(przetworzFraze(wejscie, PELNE), '');
  }
});

test('brak ustawień nie wywraca obróbki', () => {
  assert.equal(przetworzFraze('sąd orzekł'), 'sąd orzekł');
  assert.equal(przetworzFraze('sąd orzekł', null), 'sąd orzekł');
});
