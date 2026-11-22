// Copyright (c) 2026 Danaco Official | Danaco Holding Group Sp. z o.o. All rights reserved.
// Use is subject to license terms: see the LICENSE file or https://www.danaco-group.pl
// https://github.com/DanacoOfficial | support@danaco-group.pl
/* Stan modułu w jednym miejscu, z powiadamianiem o zmianie. Żaden inny plik
   nie trzyma własnej kopii — dzięki temu dwa kompozytory nigdy się nie
   rozjeżdżają, bo czytają to samo źródło. */

const sluchacze = new Set();

const stan = {
  rozmowy: [],          // [{id, tytul, katalog, srodowisko, uprawnienia, wiadomosci:[]}]
  aktywnaId: null,
  drugaId: null,        // karta pokazywana w prawym panelu; null = panel zamknięty
  zuzycie: null,
};

export function czytaj() { return stan; }

/* Wgląd w stan dla prób i diagnozy. Tylko do odczytu — zmiany idą przez
   `zmien`, żeby nasłuchy zawsze widziały każdą zmianę. */
if (typeof window !== 'undefined') {
  Object.defineProperty(window, '__stanPilota', { get: () => stan });
}

export function zmien(zmiana) {
  Object.assign(stan, typeof zmiana === 'function' ? zmiana(stan) : zmiana);
  sluchacze.forEach((f) => f(stan));
}

export function nasluchuj(f) {
  sluchacze.add(f);
  return () => sluchacze.delete(f);     // zdejmowanie nasłuchu, nie zostaje martwy
}

export function rozmowa(id) {
  return stan.rozmowy.find((r) => r.id === id) || null;
}

export function zmienRozmowe(id, zmiana) {
  zmien((s) => ({
    rozmowy: s.rozmowy.map((r) => (r.id === id ? { ...r, ...zmiana } : r)),
  }));
}
