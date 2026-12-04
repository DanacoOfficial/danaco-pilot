// Copyright (c) 2026 Danaco Official | Danaco Holding Group Sp. z o.o. All rights reserved.
// Use is subject to license terms: see the LICENSE file or https://www.danaco-group.pl
// https://github.com/DanacoOfficial | support@danaco-group.pl
/* Tablice rozmowy: „Wymiana" (o co Pilot pyta) i „Kolejka" (plan zadań).
   Rysowane z gotowych komponentów; pusta tablica pokazuje `dp-pusty-stan`,
   a nie kartę z napisem, że jest pusta. */

import { el, pustyStan, komunikat } from './elementy.js';
import { api } from './api.js';

const SEKCJE = [
  { klucz: 'wymiana', tytul: 'Wymiana', opis: 'pytania i potrzeby Pilota' },
  { klucz: 'kolejka', tytul: 'Kolejka', opis: 'plan zadań' },
];

export function zbudujTablice() {
  const korzen = el('div', ['dp-stos', 'dp-stos--6']);

  async function odswiez(idRozmowy) {
    korzen.replaceChildren();
    if (!idRozmowy) { korzen.append(pustyStan('Tablice', 'Otwórz rozmowę.')); return; }

    let dane;
    try {
      dane = await api.tablice(idRozmowy);
    } catch (blad) {
      korzen.append(komunikat(blad.message, 'blad'));
      return;
    }

    const pusteWszystkie = SEKCJE.every((s) => !(dane[s.klucz] ?? []).length);
    if (pusteWszystkie) {
      korzen.append(pustyStan('Tablice puste',
        'Pilot nie zgłosił pytań ani nie zaplanował zadań w tej rozmowie.'));
      return;
    }

    for (const s of SEKCJE) {
      /* Sekcja bez pozycji nie jest rysowana — pojemnik ogłaszający własną
         pustkę zajmuje miejsce i nic nie wnosi. */
      if (!(dane[s.klucz] ?? []).length) continue;
      const sekcja = el('section', ['dp-stos', 'dp-stos--3']);
      const naglowek = el('header', ['dp-zbitka', 'dp-zbitka--2']);
      naglowek.append(el('h3', ['dp-karta__tytul'], { textContent: s.tytul }),
                      el('small', [], { textContent: s.opis }));
      sekcja.append(naglowek);

      const pozycje = dane[s.klucz] ?? [];
      {
        for (const z of pozycje) {
          const karta = el('article', ['dp-karta', 'dp-karta--klikalna']);
          karta.append(el('h4', ['dp-karta__tytul'],
                          { textContent: z.naglowek ?? z.tytul ?? `Zadanie ${z.id}` }));
          if (z.tresc) karta.append(el('small', [], { textContent: z.tresc }));
          if (z.priorytet) {
            karta.append(el('span', ['dp-plakietka'], { textContent: String(z.priorytet) }));
          }
          sekcja.append(karta);
        }
      }
      korzen.append(sekcja);
    }
  }

  return { korzen, odswiez };
}
