// Copyright (c) 2026 Danaco Official | Danaco Holding Group Sp. z o.o. All rights reserved.
// Use is subject to license terms: see the LICENSE file or https://www.danaco-group.pl
// https://github.com/DanacoOfficial | support@danaco-group.pl
/* Panel ustawień z możliwością zmiany. Pola i ich zakresy pochodzą z zaplecza
   — moduł nie zna własnej listy modeli, korzeni ani granic rozmiaru. */

import { el, przycisk, komunikat } from './elementy.js';
import { stopkaOkna } from './okno.js';
import { api } from './api.js';

/* Opisy są po stronie produktu, bo zaplecze zwraca same klucze techniczne. */
const OPISY = {
  model_domyslny: 'Model domyślny',
  katalog_startowy: 'Katalog startowy nowych kart',
  rozmiar_czcionki: 'Rozmiar pisma rozmowy (px)',
  limit_czasu_s: 'Limit czasu biegu (s)',
  uprawnienia: 'Uprawnienia domyślne',
};

/* Klucze uprawnień są nazwami z kodu. Interfejs pokazuje, co one ZNACZĄ —
   wystawianie „powloka" i „serwery_ssh" to ten sam żargon, który zarzucono
   poprzedniej wersji modułu. Nieznany klucz zostaje w postaci surowej,
   żeby nowe uprawnienie nie zniknęło z panelu. */
const UPRAWNIENIA = {
  zapis: 'Zmiana plików',
  powloka: 'Uruchamianie poleceń',
  serwery_ssh: 'Dostęp do pozostałych serwerów',
  dodatkowe_katalogi: 'Dodatkowe katalogi',
};

export async function zbudujUstawienia() {
  const korzen = el('div', ['dp-stos', 'dp-stos--3']);
  const { ustawienia, modele, korzenie, zakresy } = await api.ustawienia();
  const robocze = structuredClone(ustawienia);

  const pole = (klucz, wejscie) => {
    const grupa = el('div', ['dp-pole-grupa']);
    const etykieta = el('label', ['dp-etykieta'], { textContent: OPISY[klucz] ?? klucz });
    etykieta.htmlFor = `ust-${klucz}`;
    wejscie.id = `ust-${klucz}`;
    grupa.append(etykieta, wejscie);
    return grupa;
  };

  const wybor = (klucz, opcje) => {
    const s = el('select', ['dp-pole']);
    for (const o of opcje) {
      s.append(el('option', [], { value: o, textContent: o, selected: robocze[klucz] === o }));
    }
    s.addEventListener('change', () => { robocze[klucz] = s.value; });
    return pole(klucz, s);
  };

  const liczba = (klucz, [min, max]) => {
    const i = el('input', ['dp-pole'], { type: 'number', value: robocze[klucz] ?? '' });
    if (Number.isFinite(min)) i.min = String(min);
    if (Number.isFinite(max)) i.max = String(max);
    i.addEventListener('change', () => { robocze[klucz] = Number(i.value); });
    return pole(klucz, i);
  };

  if (modele.length) korzen.append(wybor('model_domyslny', modele));
  if (korzenie.length) korzen.append(wybor('katalog_startowy', korzenie));
  korzen.append(liczba('rozmiar_czcionki', zakresy.rozmiar));
  korzen.append(liczba('limit_czasu_s', zakresy.limit_s));

  /* Uprawnienia to zbiór przełączników, nie pole tekstowe. */
  const upr = el('div', ['dp-stos', 'dp-stos--2']);
  upr.append(el('h3', ['dp-karta__tytul', 'pilot-grupa'], { textContent: OPISY.uprawnienia }));
  for (const [k, v] of Object.entries(robocze.uprawnienia ?? {})) {
    /* `dp-wybor` to komponent systemu — natywne pole wyboru ma styl
       przeglądarki i odstaje od reszty (niebieski zamiast barwy działania). */
    const wiersz = el('label', ['dp-wybor']);
    const p = el('input', [], { type: 'checkbox', checked: Boolean(v) });
    p.addEventListener('change', () => { robocze.uprawnienia[k] = p.checked; });
    wiersz.append(p, el('span', [], { textContent: UPRAWNIENIA[k] ?? k }));
    upr.append(wiersz);
  }
  korzen.append(upr);

  /* Konta modeli są ustawieniem platformy, więc mieszkają w tym samym panelu.
     Kanał „eadmin" to Danaco Pilot, „harvey" to panel czatu — zaplecze trzyma
     je osobno, bo mogą korzystać z różnych kont. */
  const KANALY = { eadmin: 'Konto dla Danaco Pilota', harvey: 'Konto dla czatu Harvey' };
  const konta = el('div', ['dp-stos', 'dp-stos--2']);
  try {
    const { profile, aktywne } = await api.subskrypcje();
    if (profile.length) {
      konta.append(el('h3', ['dp-karta__tytul', 'pilot-grupa'], { textContent: 'Konta modeli' }));
      for (const [kanal, opis] of Object.entries(KANALY)) {
        const wybor = el('select', ['dp-pole']);
        wybor.setAttribute('aria-label', opis);
        for (const pr of profile) {
          /* Profil niezalogowany jest widoczny, ale nie do wybrania —
             ukrycie go kazałoby zgadywać, czemu konta nie ma na liście. */
          wybor.append(el('option', [], {
            value: pr.wartosc,
            textContent: pr.dostepne ? pr.etykieta : `${pr.etykieta} — niezalogowany`,
            selected: aktywne[kanal] === pr.wartosc,
            disabled: !pr.dostepne,
          }));
        }
        wybor.addEventListener('change', async () => {
          try {
            await api.ustawSubskrypcje(kanal, wybor.value);
            stan.replaceChildren(komunikat(`${opis}: ${wybor.value}`, 'sukces'));
          } catch (blad) {
            stan.replaceChildren(komunikat(`Nie przełączono: ${blad.message}`, 'blad'));
          }
        });
        const grupa = el('div', ['dp-pole-grupa']);
        grupa.append(el('label', ['dp-etykieta'], { textContent: opis }), wybor);
        konta.append(grupa);
      }
    }
  } catch {
    /* Brak subskrypcji nie blokuje reszty ustawień. */
  }

  const stan = el('div');
  const zapisz = przycisk('Zapisz ustawienia', ['dp-przycisk--akcent', 'dp-przycisk--sm']);
  zapisz.addEventListener('click', async () => {
    zapisz.disabled = true;
    stan.replaceChildren();
    try {
      await api.zapiszUstawienia(robocze);
      stan.append(komunikat('Zapisano.', 'sukces'));
    } catch (blad) {
      /* Zaplecze waliduje i odrzuca — pokazujemy jego powód, nie własny. */
      stan.append(komunikat(`Nie zapisano: ${blad.message}`, 'blad'));
    } finally {
      zapisz.disabled = false;
    }
  });

  /* Przycisk zapisu w stopce okna, nie w toku treści — przy dłuższej liście
     ustawień znikał pod dolną krawędzią i trzeba go było szukać przewijaniem. */
  const stopka = stopkaOkna(zapisz);
  korzen.append(konta, stan, stopka);
  return korzen;
}
