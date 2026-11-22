// Copyright (c) 2026 Danaco Official | Danaco Holding Group Sp. z o.o. All rights reserved.
// Use is subject to license terms: see the LICENSE file or https://www.danaco-group.pl
// https://github.com/DanacoOfficial | support@danaco-group.pl
/* Schowek — fragmenty rozmowy odłożone na później. Zaplecze nie ma dla tego
   trasy, więc rzecz żyje w przeglądarce Operatora; przy braku magazynu moduł
   działa tak samo, tylko bez pamiętania. */

const KLUCZ = 'danaco-pilot:schowek:1';
const sluchacze = new Set();

function wczytaj() {
  try {
    const s = localStorage.getItem(KLUCZ);
    const dane = s ? JSON.parse(s) : [];
    return Array.isArray(dane) ? dane : [];
  } catch {
    return [];
  }
}

function zapisz(pozycje) {
  try { localStorage.setItem(KLUCZ, JSON.stringify(pozycje)); }
  catch { /* brak magazynu — schowek działa do czasu odświeżenia */ }
  sluchacze.forEach((f) => f(pozycje));
}

export function pozycje() { return wczytaj(); }

export function nasluchuj(f) {
  sluchacze.add(f);
  return () => sluchacze.delete(f);
}

export function dodaj({ tresc, autor, rozmowa }) {
  const czysta = (tresc ?? '').trim();
  if (!czysta) return false;
  const teraz = wczytaj();
  /* Ta sama treść odłożona drugi raz nie tworzy duplikatu — Operator klika
     pineskę, nie prowadzi rejestru. */
  if (teraz.some((p) => p.tresc === czysta)) return false;
  zapisz([{ id: `s${Date.now()}`, tresc: czysta, autor, rozmowa,
            czas: new Date().toISOString() }, ...teraz]);
  return true;
}

export function usun(id) {
  zapisz(wczytaj().filter((p) => p.id !== id));
}
