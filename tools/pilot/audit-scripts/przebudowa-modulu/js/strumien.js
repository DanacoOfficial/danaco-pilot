// Copyright (c) 2026 Danaco Official | Danaco Holding Group Sp. z o.o. All rights reserved.
// Use is subject to license terms: see the LICENSE file or https://www.danaco-group.pl
// https://github.com/DanacoOfficial | support@danaco-group.pl
/* Wyświetlanie rozmowy. Wypowiedź to zwykła treść; własną powierzchnię
   dostają tylko rzeczy, które nią nie są — wywołania narzędzi i ich wyniki. */

import { pustyStan, komunikat, el } from './elementy.js';
import { rozmowa } from './stan.js';
import { ikona } from './ikony.js';
import { renderujTresc } from './tresc.js';
import { dodaj as doSchowka } from './schowek.js';

const POWITANIE = { naglowek: 'Danaco Pilot', tresc: 'Wydaj polecenie w polu poniżej.' };
const PROG_ZWIJANIA = 400;              // znaków; dłuższa treść jest zwinięta
const PODPIS = { operator: 'Operator', pilot: 'Pilot' };

/* Tryby widoku z oryginału. Decydują, ILE z biegu widać — nie zmieniają
   tego, co przyszło ze strumienia, więc przełączenie nic nie gubi. */
export const TRYBY = {
  zwiezly:  { etykieta: 'Zwięźle',    pokaz: (w) => !w.rodzaj || w.rodzaj === 'blad' },
  narzedzia:{ etykieta: 'Z narzędziami',
              pokaz: (w) => w.rodzaj !== 'myslenie' },
  pelny:    { etykieta: 'Wszystko',   pokaz: () => true },
  odpowiedzi:{ etykieta: 'Same odpowiedzi',
              pokaz: (w) => (!w.rodzaj && w.autor === 'pilot') || w.rodzaj === 'blad' },
};
export const TRYB_DOMYSLNY = 'narzedzia';

/* Wywołanie narzędzia i jego wynik. Na wierzchu to, co czytelne — polecenie
   albo wynik; pełny zapis wywołania jest schowany, bo Operator ma widzieć,
   CO zrobił Pilot, a nie strukturę JSON. */
function zbudujTechniczna(w) {
  const widoczna = w.tresc || w.szczegoly || '';
  const pelna = w.szczegoly && w.szczegoly !== w.tresc ? w.szczegoly : '';

  const korzen = el('div', ['dp-wypowiedz', 'dp-wypowiedz--techniczna']);
  korzen.dataset.autor = w.autor;
  korzen.dataset.rodzaj = w.rodzaj;

  korzen.append(el('span', ['dp-wypowiedz__autor'], {
    textContent: w.rodzaj === 'narzedzie'
      ? `Narzędzie · ${w.nazwa ?? ''}`.trim()
      : (w.blad ? 'Wynik narzędzia · błąd' : 'Wynik narzędzia'),
  }));

  if (widoczna.length > PROG_ZWIJANIA) {
    const zwijane = el('details');
    zwijane.append(
      el('summary', [], {
        textContent: `${widoczna.slice(0, 90).replace(/\s+/g, ' ')}… (${widoczna.length} znaków)`,
      }),
      el('pre', ['dp-wypowiedz__kod'], { textContent: widoczna }),
    );
    korzen.append(zwijane);
  } else {
    korzen.append(el('pre', ['dp-wypowiedz__kod'], { textContent: widoczna }));
  }

  if (pelna) {
    const szczegoly = el('details');
    szczegoly.append(el('summary', [], { textContent: 'pełne wywołanie' }),
                     el('pre', ['dp-wypowiedz__kod'], { textContent: pelna }));
    korzen.append(szczegoly);
  }
  return korzen;
}

export function rysujStrumien(pojemnik, idRozmowy) {
  const r = rozmowa(idRozmowy);
  pojemnik.replaceChildren();

  /* Wypowiedzi dzielą JEDNĄ kolumnę tej samej szerokości co kompozytor.
     Bez wspólnego pojemnika `margin: auto` rozrzucał je na całą szerokość
     okna — Operator przy prawej krawędzi, narzędzia przy lewej. */
  const kolumna = el('div', ['pilot-rozmowa']);
  pojemnik.append(kolumna);

  if (!r || r.wiadomosci.length === 0) {
    kolumna.append(pustyStan(POWITANIE.naglowek, POWITANIE.tresc));
    return;
  }

  const tryb = TRYBY[r.tryb ?? TRYB_DOMYSLNY] ?? TRYBY[TRYB_DOMYSLNY];

  for (const w of r.wiadomosci) {
    if (!tryb.pokaz(w)) continue;
    if (w.rodzaj === 'blad') { kolumna.append(komunikat(w.tresc, 'blad')); continue; }
    if (w.rodzaj === 'myslenie') {
      const m = el('div', ['dp-wypowiedz', 'dp-wypowiedz--myslenie']);
      m.dataset.autor = w.autor;
      m.dataset.rodzaj = 'myslenie';
      const zwijane = el('details');
      zwijane.append(el('summary', [], { textContent: 'Tok rozumowania' }),
                     renderujTresc(el('div', ['dp-wypowiedz__tresc']), w.tresc));
      m.append(zwijane);
      kolumna.append(m);
      continue;
    }
    if (w.rodzaj === 'narzedzie' || w.rodzaj === 'wynik') {
      kolumna.append(zbudujTechniczna(w));
      continue;
    }

    const wiersz = el('div', ['dp-wypowiedz', `dp-wypowiedz--${w.autor}`]);
    wiersz.dataset.autor = w.autor;
    /* „nieznany" bierze się z zapisu sesji: zaplecze nie zwraca roli, więc
       podpisu NIE zgadujemy — brak podpisu jest uczciwszy niż zły podpis. */
    if (PODPIS[w.autor]) {
      wiersz.append(el('span', ['dp-wypowiedz__autor'], { textContent: PODPIS[w.autor] }));
    }
    /* Treść przechodzi przez formatowanie: model odpowiada w Markdownie,
       a surowe gwiazdki i płotki są nieczytelne. */
    wiersz.append(renderujTresc(el('div', ['dp-wypowiedz__tresc']), w.tresc));

    /* Pineska odkłada wypowiedź do schowka. Pojawia się dopiero przy najechaniu
       albo ognisku klawiatury — przy każdej wypowiedzi na stałe byłaby szumem. */
    const pineska = el('button', ['dp-przycisk', 'dp-przycisk--cichy',
                                  'dp-przycisk--ikona', 'dp-przycisk--sm',
                                  'pilot-pineska'], { type: 'button' });
    pineska.setAttribute('aria-label', 'Odłóż do schowka');
    pineska.append(ikona('gwiazda'));
    pineska.addEventListener('click', () => {
      const dodano = doSchowka({ tresc: w.tresc, autor: w.autor, rozmowa: idRozmowy });
      pineska.setAttribute('aria-label', dodano ? 'Odłożono do schowka' : 'Już w schowku');
      pineska.classList.add('jest-odlozona');
    });
    wiersz.append(pineska);
    kolumna.append(wiersz);
  }

  pojemnik.scrollTop = pojemnik.scrollHeight;
}
