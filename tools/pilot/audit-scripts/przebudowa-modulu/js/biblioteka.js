// Copyright (c) 2026 Danaco Official | Danaco Holding Group Sp. z o.o. All rights reserved.
// Use is subject to license terms: see the LICENSE file or https://www.danaco-group.pl
// https://github.com/DanacoOfficial | support@danaco-group.pl
/* Biblioteka skryptów: lista, podgląd, zapis, usunięcie i uruchomienie.
   Bramką uprawnień jest ZAPLECZE (uruchomienie bez „powłoki" kończy się 403),
   więc moduł nie udaje własnej kontroli — pokazuje powód odmowy. */

import { el, przycisk, komunikat, pustyStan } from './elementy.js';
import { stopkaOkna } from './okno.js';
import { api } from './api.js';
import { czytaj } from './stan.js';

export async function zbudujBiblioteke() {
  const korzen = el('div', ['dp-stos', 'dp-stos--3']);
  const stan = el('div');

  const lista = el('div', ['dp-stos', 'dp-stos--2']);
  /* Etykieta WIDOCZNA, nie tylko tekst zastępczy: ten znika po wpisaniu
     pierwszego znaku i wtedy nie wiadomo, co jest w którym polu.
     `aria-label` obsługuje czytnik ekranu, ale nie wzrok. */
  const pole = (id, opis, wejscie) => {
    const grupa = el('div', ['dp-pole-grupa']);
    const etykieta = el('label', ['dp-etykieta'], { textContent: opis });
    etykieta.htmlFor = id;
    wejscie.id = id;
    grupa.append(etykieta, wejscie);
    return grupa;
  };

  const nazwaPola = el('input', ['dp-pole'], { placeholder: 'nazwa-skryptu.sh' });
  /* Treść skryptu to KOD: pismo o stałej szerokości, inaczej wcięcia i spacje
     nie zgadzają się z tym, co Operator zobaczy w powłoce. */
  const trescPola = el('textarea', ['dp-pole', 'pilot-pole-kod'],
                       { rows: 12, placeholder: '#!/usr/bin/env bash', spellcheck: false });
  const grupaNazwy = pole('bib-nazwa', 'Nazwa skryptu', nazwaPola);
  const grupaTresci = pole('bib-tresc', 'Treść skryptu', trescPola);

  function pokaz(tresc, wariant) {
    stan.replaceChildren(komunikat(tresc, wariant));
  }

  async function odswiezListe() {
    lista.replaceChildren();
    let skrypty = [];
    try {
      skrypty = await api.biblioteka();
    } catch (blad) {
      lista.append(komunikat(blad.message, 'blad'));
      return;
    }
    if (!skrypty.length) {
      lista.append(pustyStan('', 'Biblioteka jest pusta — zapisz pierwszy skrypt poniżej.'));
      return;
    }
    for (const s of skrypty) {
      const wiersz = el('div', ['dp-zbitka', 'dp-zbitka--2']);
      const nazwa = el('strong', [], { textContent: s.etykieta });
      const wczytaj = przycisk('Otwórz', ['dp-przycisk--cichy', 'dp-przycisk--sm']);
      const uruchom = przycisk('Uruchom', ['dp-przycisk--drugorzedny', 'dp-przycisk--sm']);
      const usun = przycisk('Do kosza', ['dp-przycisk--cichy', 'dp-przycisk--sm']);

      wczytaj.addEventListener('click', async () => {
        try {
          nazwaPola.value = s.wartosc;
          trescPola.value = await api.skrypt(s.wartosc);
          pokaz(`Wczytano „${s.wartosc}".`, 'akcent');
        } catch (blad) { pokaz(blad.message, 'blad'); }
      });

      uruchom.addEventListener('click', async () => {
        const p = czytaj();
        const karta = p.rozmowy.find((r) => r.id === p.aktywnaId);
        try {
          await api.uruchomSkrypt(s.wartosc, karta?.katalog ?? null);
          pokaz(`Uruchomiono „${s.wartosc}".`, 'sukces');
        } catch (blad) {
          /* Najczęstszy powód to brak uprawnienia „powłoka" — komunikat
             od zaplecza mówi to wprost, więc go nie zastępujemy własnym. */
          pokaz(`Nie uruchomiono: ${blad.message}`, 'blad');
        }
      });

      usun.addEventListener('click', async () => {
        try {
          await api.usunSkrypt(s.wartosc);
          pokaz(`„${s.wartosc}" przeniesiony do kosza zaplecza.`, 'uwaga');
          odswiezListe();
        } catch (blad) { pokaz(blad.message, 'blad'); }
      });

      wiersz.append(nazwa, el('span', ['dp-odpychacz']), wczytaj, uruchom, usun);
      lista.append(wiersz);
    }
  }

  const zapisz = przycisk('Zapisz skrypt', ['dp-przycisk--akcent', 'dp-przycisk--sm']);
  zapisz.addEventListener('click', async () => {
    const nazwa = nazwaPola.value.trim();
    if (!nazwa) { pokaz('Podaj nazwę skryptu.', 'uwaga'); return; }
    zapisz.disabled = true;
    try {
      await api.zapiszSkrypt(nazwa, trescPola.value);
      pokaz(`Zapisano „${nazwa}".`, 'sukces');
      odswiezListe();
    } catch (blad) {
      pokaz(`Nie zapisano: ${blad.message}`, 'blad');
    } finally {
      zapisz.disabled = false;
    }
  });

  /* Zapis w stopce przyklejonej do dołu okna — przy dłuższej treści skryptu
     przycisk uciekał pod krawędź. */
  const stopka = stopkaOkna(zapisz);
  korzen.append(lista, grupaNazwy, grupaTresci, stan, stopka);
  await odswiezListe();
  return korzen;
}
