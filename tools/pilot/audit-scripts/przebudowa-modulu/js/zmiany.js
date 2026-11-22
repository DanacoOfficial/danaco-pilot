// Copyright (c) 2026 Danaco Official | Danaco Holding Group Sp. z o.o. All rights reserved.
// Use is subject to license terms: see the LICENSE file or https://www.danaco-group.pl
// https://github.com/DanacoOfficial | support@danaco-group.pl
/* Podgląd plików zmienionych w biegu: treść przed i po. Zaplecze trzyma
   zdjęcie stanu sprzed biegu i waliduje ścieżkę TWARDO — plik musi występować
   w zapisie zmian tego biegu, więc moduł nie może zapytać o dowolną ścieżkę
   i nie udaje własnej kontroli. */

import { el, przycisk, komunikat, pustyStan } from './elementy.js';
import { api } from './api.js';

export async function zbudujZmiany(idBiegu) {
  const korzen = el('div', ['dp-stos', 'dp-stos--3']);
  const tresc = el('div', ['dp-stos', 'dp-stos--2']);

  let pliki = [];
  try {
    pliki = await api.zmianyBiegu(idBiegu);
  } catch (blad) {
    korzen.append(komunikat(blad.message, 'blad'));
    return korzen;
  }

  if (!pliki.length) {
    korzen.append(pustyStan('', 'Ten bieg nie zmienił żadnego pliku.'));
    return korzen;
  }

  for (const p of pliki) {
    const wiersz = el('div', ['dp-zbitka', 'dp-zbitka--2']);
    wiersz.append(el('strong', [], { textContent: p.sciezka }),
                  el('span', ['dp-plakietka'], { textContent: p.rodzaj }),
                  el('span', ['dp-odpychacz']));

    const pokaz = przycisk('Pokaż zmianę', ['dp-przycisk--cichy', 'dp-przycisk--sm']);
    pokaz.addEventListener('click', async () => {
      pokaz.disabled = true;
      try {
        const { przed, po } = await api.trescZmiany(idBiegu, p.sciezka);
        tresc.replaceChildren(zestawienie(p.sciezka, przed, po));
      } catch (blad) {
        tresc.replaceChildren(komunikat(blad.message, 'blad'));
      } finally {
        pokaz.disabled = false;
      }
    });
    wiersz.append(pokaz);
    korzen.append(wiersz);
  }

  korzen.append(tresc);
  return korzen;
}

/* Dwie kolumny obok siebie, a nie jedna pod drugą: porównanie „przed / po"
   czytane w pionie wymaga przewijania w tę i z powrotem. */
function zestawienie(sciezka, przed, po) {
  const kolumny = el('div', ['dp-siatka', 'dp-siatka--2']);
  for (const [tytul, wartosc] of [['Przed biegiem', przed], ['Po biegu', po]]) {
    const kolumna = el('div', ['dp-stos', 'dp-stos--1']);
    kolumna.append(el('span', ['dp-etykieta'], { textContent: tytul }));
    const kod = el('pre', ['dp-wypowiedz__kod', 'pilot-zmiana']);
    kod.textContent = wartosc || '(pusty)';
    kolumna.append(kod);
    kolumny.append(kolumna);
  }
  const calosc = el('div', ['dp-stos', 'dp-stos--2']);
  calosc.append(el('strong', [], { textContent: sciezka }), kolumny);
  return calosc;
}
