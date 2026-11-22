// Copyright (c) 2026 Danaco Official | Danaco Holding Group Sp. z o.o. All rights reserved.
// Use is subject to license terms: see the LICENSE file or https://www.danaco-group.pl
// https://github.com/DanacoOfficial | support@danaco-group.pl
/* Panele boczne: Sesje, Pliki, Zadania, Ustawienia. Jedna definicja obsługuje
   wszystkie — różnią się wyłącznie źródłem danych i tytułem. Zbudowane
   z `dp-modal`, `dp-nakladka` i `dp-lista-opisowa`. */

import { el, pustyStan, komunikat, przycisk } from './elementy.js';
import { otworzOkno, zamknijOkno } from './okno.js';
import { api } from './api.js';
import { czytaj } from './stan.js';
import { zbudujUstawienia } from './ustawienia.js';
import { pozycje as pozycjeSchowka, usun as usunZeSchowka } from './schowek.js';
import { zbudujBiblioteke } from './biblioteka.js';
import { zbudujZmiany } from './zmiany.js';

const ZRODLA = {
  sesje:      { tytul: 'Sesje',       postac: 'karty', pobierz: () => api.sesje() },
  zadania:    { tytul: 'Zadania',     postac: 'karty', pobierz: () => api.zadania(),
                dzialania: [
                  { etykieta: 'Cofnij zmiany', wariant: 'dp-przycisk--niebezpieczny',
                    dostepne: (p) => p.moznaCofnac !== false,
                    powodBraku: 'Tego biegu nie da się cofnąć — zaplecze nie ma zapisu sprzed zmian',
                    /* Zaplecze przywraca WYŁĄCZNIE katalog roboczy — dlatego
                       komunikat mówi, co dokładnie zostanie przywrócone,
                       zamiast straszyć ogólnym „na pewno?". */
                    wykonaj: (p) => api.cofnijBieg(p.id),
                    potwierdzenie: (p) =>
                      `Przywrócić pliki katalogu roboczego do stanu sprzed biegu ${p.id}? `
                      + 'Zmienione wrócą do poprzedniej treści, utworzone zostaną usunięte.' },
                  { etykieta: 'Zmienione pliki',
                    /* Bez potwierdzenia — to podgląd, nie zmiana stanu. */
                    wykonaj: async (p, karta) => {
                      const widok = await zbudujZmiany(p.id);
                      karta.append(widok);
                    } },
                ] },
  pamiec:     { tytul: 'Pamięć',      postac: 'karty', pobierz: () => api.pamiec() },
  schowek:    { tytul: 'Schowek',     postac: 'karty', pobierz: async () => pozycjeSchowka().map((s) => ({
                  id: s.id,
                  tytul: s.tresc.slice(0, 80) + (s.tresc.length > 80 ? '…' : ''),
                  opis: `${s.autor === 'operator' ? 'Operator' : 'Pilot'} · ${s.czas.replace('T', ' ').slice(0, 16)}`,
                  usun: () => usunZeSchowka(s.id),
                })) },
  dziennik:   { tytul: 'Dziennik',    postac: 'karty', pobierz: () => api.dziennik() },
  pliki:      { tytul: 'Pliki sesji', postac: 'karty',
    /* Brak wybranej sesji to STAN NORMALNY, nie awaria: dopóki karta nie ma
       sesji, nie ma czego pokazać. Wcześniej panel wywoływał zaplecze, łapał
       jego wyjątek i malował czerwony komunikat błędu — Operator widział
       alarm tam, gdzie trzeba było tylko wskazówki. */
    warunek: () => {
      const s = czytaj();
      const karta = s.rozmowy.find((r) => r.id === s.aktywnaId);
      return karta?.sesja
        ? null
        : 'Ta karta nie ma jeszcze sesji — wydaj polecenie, żeby ją założyć.';
    },
    pobierz: () => {
      const s = czytaj();
      const karta = s.rozmowy.find((r) => r.id === s.aktywnaId);
      return api.pliki(karta?.sesja);
    } },
  ustawienia: { tytul: 'Ustawienia', postac: 'wlasna', buduj: zbudujUstawienia },
  biblioteka: { tytul: 'Biblioteka skryptów', postac: 'wlasna', buduj: zbudujBiblioteke },
};

/* Obsługa wyboru pozycji jest wstrzykiwana z zewnątrz — panel nie zna
   ani stanu modułu, ani kart. */
/* Co Operator ma zrobić, żeby panel przestał być pusty. */
const PODPOWIEDZI = {
  sesje: 'Nie ma jeszcze żadnej sesji Pilota.',
  zadania: 'Żaden bieg nie został jeszcze uruchomiony.',
  pliki: 'Ta sesja nie zmieniła żadnego pliku.',
  pamiec: 'Katalog roboczy Pilota jest pusty.',
  dziennik: 'Dziennik nie ma jeszcze żadnego wpisu.',
  schowek: 'Odłóż wypowiedź pineską, która pojawia się przy najechaniu na nią w rozmowie.',
};

const obslugi = new Map();
export function ustawObslugeWyboru(nazwa, f) { obslugi.set(nazwa, f); }

export async function otworzPanel(nazwa) {
  if (!ZRODLA[nazwa]) { console.warn(`Nieznany panel: ${nazwa}`); return; }
  const zrodlo = { ...ZRODLA[nazwa], przyWyborze: obslugi.get(nazwa) };

  /* Cykl życia nakładki należy do `okno.js` — panel dostaje gotowy pojemnik
     na treść i nie powiela sprzątania nasłuchów. */
  const gniazdo = otworzOkno({ tytul: zrodlo.tytul, znacznik: `panel:${nazwa}` });

  const tresc = gniazdo;
  tresc.append(el('p', [], { textContent: 'Wczytywanie…' }));

  try {
    if (zrodlo.postac === 'wlasna') {
      tresc.replaceChildren(await zrodlo.buduj());
      return;
    }
    const brak = zrodlo.warunek?.();
    if (brak) {
      tresc.replaceChildren(pustyStan('', brak));
      return;
    }

    const pozycje = await zrodlo.pobierz();
    tresc.replaceChildren();
    if (!pozycje.length) {
      /* Bez powtarzania tytułu — jest w nagłówku okna, sto pikseli wyżej.
         Zamiast „nic tu nie ma" mówimy, JAK coś tu trafia: pusty panel bez
         wskazówki zostawia Operatora bez następnego kroku. */
      tresc.append(pustyStan('', PODPOWIEDZI[nazwa] ?? 'Nic tu jeszcze nie ma.'));
      return;
    }

    if (zrodlo.postac === 'pary') {
      /* Ustawienia to pary hasło–wartość, czyli dokładnie to, do czego służy
         lista opisowa. Wymaga <dl>/<dt>/<dd> — z <div> siatka się rozjeżdża. */
      const lista = el('dl', ['dp-lista-opisowa']);
      for (const p of pozycje) {
        lista.append(el('dt', [], { textContent: p.tytul }),
                     el('dd', [], { textContent: p.opis }));
      }
      tresc.append(lista);
      return;
    }

    for (const p of pozycje) {
      const karta = el('article', ['dp-karta', 'dp-karta--klikalna']);
      karta.title = [p.tytul, p.opis].filter(Boolean).join(' — ');
      karta.append(el('h3', ['dp-karta__tytul'], { textContent: p.tytul }));
      if (p.opis) karta.append(el('small', [], { textContent: p.opis }));
      /* Karta, w którą można kliknąć, musi coś robić — inaczej wygląda jak
         działanie, a jest ozdobą. Sesja otwiera się jako nowa zakładka. */
      /* Działania przy pozycji — np. cofnięcie biegu. Potwierdzenie mówi,
         CO się stanie, a nie tylko „na pewno". */
      for (const d of zrodlo.dzialania ?? []) {
        /* Działanie, którego zaplecze i tak odmówi, ma być WIDOCZNIE
           niedostępne — przycisk kończący się komunikatem o odmowie uczy
           Operatora, że panel kłamie.

           Niedostępne traci też wariant „niebezpieczny": czerwony przycisk
           przy każdym wierszu przyciąga wzrok do działania, którego i tak
           nie da się wykonać, i zagłusza te wiersze, gdzie jest możliwe. */
        const niedostepne = Boolean(d.dostepne) && !d.dostepne(p);
        const wariant = niedostepne ? 'dp-przycisk--cichy' : (d.wariant ?? 'dp-przycisk--cichy');
        const b = przycisk(d.etykieta, [wariant, 'dp-przycisk--sm']);
        if (niedostepne) {
          b.disabled = true;
          b.title = d.powodBraku ?? 'Niedostępne dla tej pozycji';
        }
        b.addEventListener('click', async (e) => {
          e.stopPropagation();
          if (d.potwierdzenie && !window.confirm(d.potwierdzenie(p))) return;
          b.disabled = true;
          try {
            const cichy = await d.wykonaj(p, karta);
            /* Działanie, które samo pokazuje wynik, nie potrzebuje „Wykonano". */
            if (cichy !== false && d.potwierdzenie) {
              karta.append(komunikat('Wykonano.', 'sukces'));
            }
          } catch (blad) {
            karta.append(komunikat(`Nie wykonano: ${blad.message}`, 'blad'));
          } finally { b.disabled = false; }
        });
        karta.append(b);
      }

      if (zrodlo.przyWyborze) {
        karta.tabIndex = 0;
        karta.setAttribute('role', 'button');
        const otworz = () => { zamknijOkno(); zrodlo.przyWyborze(p); };
        karta.addEventListener('click', otworz);
        karta.addEventListener('keydown', (e) => {
          if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); otworz(); }
        });
      }
      tresc.classList.add('pilot-panel-lista');
      tresc.append(karta);
    }
  } catch (blad) {
    tresc.replaceChildren(komunikat(blad.message, 'blad'));
  }
}
