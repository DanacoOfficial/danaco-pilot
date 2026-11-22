// Copyright (c) 2026 Danaco Official | Danaco Holding Group Sp. z o.o. All rights reserved.
// Use is subject to license terms: see the LICENSE file or https://www.danaco-group.pl
// https://github.com/DanacoOfficial | support@danaco-group.pl
/* Zapamiętywanie kart między odświeżeniami. Wyłącznie to, co Operator sam
   ustawił: karty, ich ustawienia i to, która jest aktywna. Treść rozmów
   pochodzi z zaplecza i nie jest tu duplikowana — dwie kopie tej samej
   rozmowy rozjechałyby się przy pierwszej rozbieżności.

   Zapis może się nie udać (tryb prywatny, wyczyszczone dane, zablokowane
   magazynowanie) i to jest normalny stan, nie awaria — moduł ma wtedy
   działać tak samo, tylko bez pamiętania. */

const KLUCZ = 'danaco-pilot:karty:1';

const DO_ZAPISU = ['id', 'tytul', 'katalog', 'srodowisko', 'uprawnienia',
                   'model', 'wysilek', 'tryb', 'skille', 'konektory', 'skrypty'];

export function zapisz(stan) {
  try {
    const dane = {
      aktywnaId: stan.aktywnaId,
      drugaId: stan.drugaId,
      rozmowy: stan.rozmowy.map((r) => Object.fromEntries(
        DO_ZAPISU.filter((k) => r[k] !== undefined).map((k) => [k, r[k]]))),
    };
    localStorage.setItem(KLUCZ, JSON.stringify(dane));
  } catch {
    /* brak magazynu — moduł działa dalej, tylko bez pamiętania */
  }
}

export function wczytaj() {
  try {
    const surowe = localStorage.getItem(KLUCZ);
    if (!surowe) return null;
    const dane = JSON.parse(surowe);
    if (!Array.isArray(dane?.rozmowy) || !dane.rozmowy.length) return null;
    /* Wiadomości zawsze zaczynają się puste — treść przychodzi z zaplecza. */
    return {
      rozmowy: dane.rozmowy.map((r) => ({ ...r, wiadomosci: [], biegnie: false })),
      aktywnaId: dane.aktywnaId ?? dane.rozmowy[0].id,
      drugaId: dane.drugaId ?? null,
    };
  } catch {
    return null;
  }
}
