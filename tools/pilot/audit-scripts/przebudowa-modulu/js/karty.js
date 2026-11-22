// Copyright (c) 2026 Danaco Official | Danaco Holding Group Sp. z o.o. All rights reserved.
// Use is subject to license terms: see the LICENSE file or https://www.danaco-group.pl
// https://github.com/DanacoOfficial | support@danaco-group.pl
/* Zakładki rozmów. Jedna karta = jedna rozmowa; przełączenie nie tworzy
   nowego stanu, tylko zmienia, która rozmowa jest aktywna. */

import { el } from './elementy.js';
import { ikona } from './ikony.js';
import { czytaj, zmien } from './stan.js';

let licznik = 0;

export function nowaRozmowa(wzorzec = {}) {
  licznik += 1;
  const teraz = new Date();
  return {
    id: `r${teraz.getTime()}-${licznik}`,
    tytul: `Rozmowa ${teraz.toLocaleTimeString('pl-PL', { hour: '2-digit', minute: '2-digit' })}`,
    katalog: wzorzec.katalog ?? null,
    srodowisko: wzorzec.srodowisko ?? null,
    uprawnienia: wzorzec.uprawnienia ?? null,
    wiadomosci: [],
  };
}

export function rysujKarty(pojemnik, { przyWyborze, przyZamknieciu }) {
  const { rozmowy, aktywnaId } = czytaj();
  pojemnik.replaceChildren();

  for (const r of rozmowy) {
    const zakladka = el('button', ['dp-zakladki__pozycja'], { type: 'button' });
    zakladka.setAttribute('role', 'tab');
    /* Sam `aria-selected` nic nie zmienia w wyglądzie — komponent zakładek
       rozpoznaje bieżącą pozycję po klasie `jest-biezaca`. Bez niej aktywna
       karta renderuje się jak nieaktywna: przygaszona i bez podkreślenia. */
    const biezaca = r.id === aktywnaId;
    zakladka.setAttribute('aria-selected', String(biezaca));
    zakladka.classList.toggle('jest-biezaca', biezaca);
    zakladka.append(el('span', [], { textContent: r.tytul }));

    /* Zamknięcie jest osobną kontrolką, nie kliknięciem w krawędź zakładki. */
    /* Ikona z zestawu, nie znak „×" — inny krój i grubość niż reszta ikon. */
    const zamknij = el('button', ['dp-przycisk', 'dp-przycisk--cichy', 'dp-przycisk--ikona',
                                  'dp-przycisk--sm'], { type: 'button' });
    zamknij.append(ikona('zamknij'));
    zamknij.setAttribute('aria-label', `Zamknij: ${r.tytul}`);
    zamknij.addEventListener('click', (e) => { e.stopPropagation(); przyZamknieciu(r.id); });

    zakladka.addEventListener('click', () => przyWyborze(r.id));
    const opakowanie = el('span', ['dp-zbitka', 'dp-zbitka--2']);
    opakowanie.append(zakladka, zamknij);
    pojemnik.append(opakowanie);
  }
}

export function zamknijRozmowe(id) {
  zmien((s) => {
    const rozmowy = s.rozmowy.filter((r) => r.id !== id);
    return {
      rozmowy,
      aktywnaId: s.aktywnaId === id ? (rozmowy[0]?.id ?? null) : s.aktywnaId,
      drugaId: s.drugaId === id ? null : s.drugaId,
    };
  });
}
