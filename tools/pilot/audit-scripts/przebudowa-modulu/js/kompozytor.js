// Copyright (c) 2026 Danaco Official | Danaco Holding Group Sp. z o.o. All rights reserved.
// Use is subject to license terms: see the LICENSE file or https://www.danaco-group.pl
// https://github.com/DanacoOfficial | support@danaco-group.pl
/* Kompozytor. JEDNA definicja, dwa wystąpienia — panel główny i drugi czat
   dostają identyczny zestaw narzędzi. To usuwa asymetrię 7 kontra 2 narzędzia,
   która wzięła się stąd, że oba pola były pisane osobno. */

import { api } from './api.js';
import { chip, przycisk, przyciskIkona, zbitka, odpychacz, el } from './elementy.js';
import { rozmowa, zmienRozmowe } from './stan.js';
import { otworzMenu } from './menu.js';
import { TRYBY, TRYB_DOMYSLNY } from './strumien.js';
import { zbudujMowe, dostepna as mowaDostepna } from './mowa.js';
import { wybierzKatalog, wyslijZrzut } from './udostepnienia.js';

/* Kolejność narzędzi jest znacząca: „+” to działanie ogólne (skille, narzędzia,
   pliki), a załącznik i katalog są jego szczególnymi przypadkami — więc stoi
   pierwsze, a nie pomiędzy nimi. */
const NARZEDZIA = [
  { ikona: 'plus',     opis: 'Dołącz do rozmowy: skille, narzędzia, pliki' },
  { ikona: 'dokument', opis: 'Załącz plik do katalogu roboczego' },
  /* Zrzut katalogu z komputera — TYLKO DO ODCZYTU. Pełna synchronizacja
     dwustronna z oryginału nie jest przepisana, więc opis mówi to wprost. */
  { ikona: 'projekt',  opis: 'Udostępnij katalog z komputera (zrzut do odczytu)' },
  // Mowa nie ma ikony w assets/pilot/ikony — zob. dokumentacja/braki.md.
  // Nie wstawiamy tu znaku zastępczego: brak ma być widoczny, nie zamaskowany.
];

export function zbudujKompozytor({ idRozmowy, przyWyslaniu }) {
  const korzen = el('form', ['pilot-kompozytor__wnetrze'], { noValidate: true });
  korzen.setAttribute('aria-label', 'Nowe polecenie');

  /* ── chipy ustawień ── */
  const chipy = zbitka([], ['dp-zbitka--2', 'pilot-chipy']);
  const chipSrodowisko = chip('środowisko', 'Środowisko wykonania');
  const chipKatalog = chip('katalog', 'Katalog roboczy');
  const chipUprawnienia = chip('uprawnienia', 'Uprawnienia biegu');
  const chipModel = chip('model', 'Model do biegu');
  const chipWysilek = chip('wysiłek', 'Poziom wysiłku modelu');
  const chipWidok = chip('widok', 'Ile z biegu widać w rozmowie');
  chipy.append(chipSrodowisko, chipKatalog, chipUprawnienia, chipModel, chipWysilek, chipWidok);

  /* ── pole ── */
  const pole = el('textarea', ['dp-pole'], {
    placeholder: 'Polecenie dla Pilota…',
    rows: 2,
  });
  pole.setAttribute('aria-label', 'Treść polecenia');

  /* ── pasek narzędzi ── */
  const przyciskiNarzedzi = NARZEDZIA.map((n) => przyciskIkona(n.ikona, n.opis));

  /* Mikrofon pojawia się tylko tam, gdzie przeglądarka umie rozpoznawać mowę.
     Ikona `mikrofon` została dołożona do zestawu — wcześniej jej brakowało. */
  let mowa = null;
  if (mowaDostepna) {
    const przyciskMowy = przyciskIkona('mikrofon', 'Wprowadzanie głosowe (pl-PL)');
    mowa = zbudujMowe({
      przyTekscie: (tekst) => {
        pole.value = pole.value ? `${pole.value} ${tekst}` : tekst;
        pole.dispatchEvent(new Event('input'));
      },
      przyStanie: ({ nagrywa, blad }) => {
        przyciskMowy.classList.toggle('jest-nagrywanie', Boolean(nagrywa));
        przyciskMowy.setAttribute('aria-pressed', String(Boolean(nagrywa)));
        if (blad) {
          zmienRozmowe(idRozmowy, { wiadomosci: [...rozmowa(idRozmowy).wiadomosci,
            { rodzaj: 'blad', tresc: `Mowa: ${blad}` }] });
        }
      },
    });
    przyciskMowy.addEventListener('click', () => mowa.przelacz());
    przyciskiNarzedzi.push(przyciskMowy);
  }

  const lewa = zbitka(przyciskiNarzedzi, ['dp-zbitka--2', 'pilot-narzedzia']);

  /* „+" zbiera wszystko, co można dołączyć do rozmowy. Zawartość pochodzi
     z zaplecza; puste wykazy są pokazywane jako puste, a nie ukrywane —
     Operator ma wiedzieć, że skille są, a konektorów nie ma. */
  const DOLACZ = [
    { etykieta: 'Skille', zrodlo: () => api.skille(),
      zastosuj: (v) => dodajDoRozmowy('skille', v) },
    { etykieta: 'Narzędzia (konektory)', zrodlo: () => api.konektory(),
      zastosuj: (v) => dodajDoRozmowy('konektory', v) },
    { etykieta: 'Skrypty z biblioteki', zrodlo: () => api.biblioteka(),
      zastosuj: (v) => dodajDoRozmowy('skrypty', v) },
  ];

  function dodajDoRozmowy(rodzaj, wartosc) {
    const r = rozmowa(idRozmowy);
    const teraz = r?.[rodzaj] ?? [];
    if (teraz.includes(wartosc)) return;
    zmienRozmowe(idRozmowy, { [rodzaj]: [...teraz, wartosc] });
    odswiezLicznik();
  }

  /* Bez widocznego licznika wybór z menu znika bez śladu i Operator nie wie,
     że cokolwiek dołączył. Plakietka pokazuje liczbę, `title` — co dokładnie. */
  const RODZAJE = ['skille', 'konektory', 'skrypty'];
  const licznik = el('span', ['dp-plakietka', 'dp-plakietka--akcent']);
  licznik.hidden = true;
  const gniazdoLicznika = el('span', ['pilot-licznik-gniazdo']);
  przyciskiNarzedzi[0].replaceWith(gniazdoLicznika);
  gniazdoLicznika.append(przyciskiNarzedzi[0], licznik);

  function odswiezLicznik() {
    const r = rozmowa(idRozmowy);
    const wszystko = RODZAJE.flatMap((k) => (r?.[k] ?? []).map((v) => `${k}: ${v}`));
    licznik.hidden = wszystko.length === 0;
    licznik.textContent = String(wszystko.length);
    przyciskiNarzedzi[0].title = wszystko.length
      ? `Dołączone (${wszystko.length}): ${wszystko.join(', ')}`
      : NARZEDZIA[0].opis;
  }

  /* Załącznik: ukryte pole plikowe, bo własny wybór plików to nie jest coś,
     co przeglądarka pozwala zbudować inaczej. Wynik pokazujemy w rozmowie —
     wgranie bez śladu jest nie do odróżnienia od nieudanego. */
  const wybor = el('input', [], { type: 'file', multiple: true, hidden: true });
  korzen.append(wybor);

  przyciskiNarzedzi[1].addEventListener('click', () => {
    const r = rozmowa(idRozmowy);
    if (!r?.katalog) {
      chipKatalog.focus();
      przyciskiNarzedzi[1].title = 'Najpierw wybierz katalog roboczy';
      return;
    }
    wybor.click();
  });

  wybor.addEventListener('change', async () => {
    const r = rozmowa(idRozmowy);
    for (const plik of [...wybor.files]) {
      try {
        const bufor = new Uint8Array(await plik.arrayBuffer());
        /* `String.fromCharCode(...tablica)` przepełnia stos wywołań przy pliku
           powyżej ~100 kB, a zaplecze dopuszcza 25 MB. Kodujemy porcjami. */
        let znaki = '';
        for (let i = 0; i < bufor.length; i += 0x8000) {
          znaki += String.fromCharCode.apply(null, bufor.subarray(i, i + 0x8000));
        }
        const tresc = btoa(znaki);
        await api.wgrajPlik({ nazwa: plik.name, tresc, katalog: r.katalog });
        zmienRozmowe(idRozmowy, { wiadomosci: [...rozmowa(idRozmowy).wiadomosci, {
          autor: 'system', rodzaj: 'wynik',
          tresc: `Załączono do katalogu roboczego: ${plik.name}`,
        }] });
      } catch (blad) {
        zmienRozmowe(idRozmowy, { wiadomosci: [...rozmowa(idRozmowy).wiadomosci, {
          rodzaj: 'blad', tresc: `Nie załączono „${plik.name}": ${blad.message}`,
        }] });
      }
    }
    wybor.value = '';
  });

  /* Zrzut katalogu. Postęp jest pokazywany w rozmowie, bo przy dwustu
     megabajtach cisza przez minutę jest nie do odróżnienia od zawieszenia. */
  przyciskiNarzedzi[2].addEventListener('click', async () => {
    const pliki = await wybierzKatalog();
    if (!pliki.length) return;

    const wpis = { autor: 'system', rodzaj: 'wynik', tresc: 'Wysyłanie katalogu…' };
    zmienRozmowe(idRozmowy, { wiadomosci: [...rozmowa(idRozmowy).wiadomosci, wpis] });
    const odswiezWpis = (tresc) => {
      const w = rozmowa(idRozmowy).wiadomosci;
      const ost = w[w.length - 1];
      if (ost) ost.tresc = tresc;
      zmienRozmowe(idRozmowy, { wiadomosci: [...w] });
    };

    try {
      const wynik = await wyslijZrzut({
        idRozmowy, pliki,
        przyPostepie: ({ wyslanych, wszystkich }) =>
          odswiezWpis(`Wysyłanie katalogu: ${wyslanych} z ${wszystkich} plików…`),
      });
      odswiezWpis(`Udostępniono „${wynik.nazwa}" do odczytu: ${wynik.plikow} plików, `
                + `${Math.round(wynik.bajtow / 1024)} kB.`);
    } catch (blad) {
      odswiezWpis(`Nie udostępniono katalogu: ${blad.message}`);
    }
  });

  przyciskiNarzedzi[0].addEventListener('click', (e) => {
    otworzMenu(e.currentTarget, DOLACZ.map((d) => ({
      etykieta: d.etykieta,
      dzialanie: async () => {
        const pozycje = await menuZ(d.zrodlo, d.zastosuj);
        otworzMenu(przyciskiNarzedzi[0], pozycje, korzen);
      },
    })), korzen);
  });
  /* Bieg dało się uruchomić, ale nie zatrzymać. „Stop" pojawia się wyłącznie
     w trakcie biegu — przycisk, który nic nie robi, jest gorszy niż jego brak. */
  const stop = przycisk('Stop', ['dp-przycisk--niebezpieczny', 'dp-przycisk--sm']);
  stop.hidden = true;
  stop.addEventListener('click', async () => {
    stop.disabled = true;
    try { await api.zatrzymajBieg(idRozmowy); }
    catch (blad) { console.warn(`Nie udało się zatrzymać biegu: ${blad.message}`); }
    finally { stop.disabled = false; }
  });

  const doKolejki = przycisk('Do kolejki', ['dp-przycisk--drugorzedny', 'dp-przycisk--sm']);
  const wyslij = przycisk('Wyślij', ['dp-przycisk--akcent', 'dp-przycisk--sm']);
  wyslij.type = 'submit';
  const stopka = zbitka([lewa, odpychacz(), stop, doKolejki, wyslij], ['dp-zbitka--2']);

  korzen.append(chipy, pole, stopka);

  /* ── menu chipów ──
     Pozycje pochodzą z zaplecza, nie z listy wpisanej w kodzie. Gdy zaplecze
     nie odpowiada, menu mówi o tym wprost zamiast pokazywać pustkę. */
  async function menuZ(zrodlo, naWybor) {
    try {
      const pozycje = await zrodlo();
      if (!pozycje.length) return [{ etykieta: 'Brak pozycji', dzialanie: () => {} }];
      return pozycje.map((x) => ({
        etykieta: x.etykieta, dzialanie: () => naWybor(x.wartosc, x.etykieta),
      }));
    } catch (blad) {
      return [{ etykieta: `Nie wczytano: ${blad.message}`, dzialanie: () => {} }];
    }
  }

  chipSrodowisko.addEventListener('click', async (e) => {
    otworzMenu(e.currentTarget,
      await menuZ(api.srodowiska, (v) => zmienRozmowe(idRozmowy, { srodowisko: v })), chipy);
  });

  chipKatalog.addEventListener('click', async (e) => {
    const r = rozmowa(idRozmowy);
    otworzMenu(e.currentTarget,
      await menuZ(() => api.drzewo(r?.katalog ?? '/'),
                  (v) => zmienRozmowe(idRozmowy, { katalog: v })), chipy);
  });

  chipModel.addEventListener('click', async (e) => {
    otworzMenu(e.currentTarget,
      await menuZ(api.modele, (v) => zmienRozmowe(idRozmowy, { model: v })), chipy);
  });

  chipWysilek.addEventListener('click', async (e) => {
    otworzMenu(e.currentTarget,
      await menuZ(api.wysilki, (v) => zmienRozmowe(idRozmowy, { wysilek: v })), chipy);
  });

  /* Tryb widoku jest ustawieniem TEJ rozmowy i nie zmienia tego, co przyszło
     ze strumienia — przełączenie niczego nie gubi. */
  chipWidok.addEventListener('click', (e) => {
    otworzMenu(e.currentTarget, Object.entries(TRYBY).map(([klucz, t]) => ({
      etykieta: t.etykieta, dzialanie: () => zmienRozmowe(idRozmowy, { tryb: klucz }),
    })), chipy);
  });

  /* Uprawnienia są stałym zbiorem po stronie produktu, nie danymi z zaplecza. */
  const UPRAWNIENIA = ['tylko odczyt', 'odczyt i zapis', 'odczyt, zapis i powłoka'];
  chipUprawnienia.addEventListener('click', (e) => {
    otworzMenu(e.currentTarget, UPRAWNIENIA.map((u) => ({
      etykieta: u, dzialanie: () => zmienRozmowe(idRozmowy, { uprawnienia: u }),
    })), chipy);
  });

  /* ── wygaszanie krawędzi rzędu chipów ──
     Pasek przewijania jest ukryty (arkusz modułu), więc bez tego nic nie mówi,
     że są dalsze chipy, a chip przy krawędzi wygląda jak ucięty przez usterkę. */
  /* Ta sama obsługa dla rzędu chipów i dla grupy narzędzi — oba się przewijają
     i oba bez tego kończą się elementem uciętym w pół. */
  function wygaszaj(rzad) {
    const zakres = rzad.scrollWidth - rzad.clientWidth;
    rzad.classList.toggle('jest-przewijalny-w-lewo', zakres > 4 && rzad.scrollLeft > 2);
    rzad.classList.toggle('jest-przewijalny-w-prawo', zakres > 4 && rzad.scrollLeft < zakres - 2);
  }

  const przewijalne = [];
  const obserwator = new ResizeObserver(() => przewijalne.forEach(wygaszaj));
  function pilnujKrawedzi(rzad) {
    przewijalne.push(rzad);
    rzad.addEventListener('scroll', () => wygaszaj(rzad), { passive: true });
    obserwator.observe(rzad);
    wygaszaj(rzad);
  }
  function odswiezKrawedzie() { przewijalne.forEach(wygaszaj); }

  pilnujKrawedzi(chipy);
  pilnujKrawedzi(lewa);       // grupa narzędzi przewija się tak samo

  /* ── wysyłka ── */
  async function wyslijTresc(doKolejkiCzy) {
    const tresc = pole.value.trim();
    if (!tresc) return;
    const r = rozmowa(idRozmowy);
    pole.value = '';
    pole.style.height = '';
    await przyWyslaniu({
      rozmowa: idRozmowy,
      tresc,
      katalog: r?.katalog ?? null,
      srodowisko: r?.srodowisko ?? null,
      uprawnienia: r?.uprawnienia ?? null,
      model: r?.model ?? null,
      wysilek: r?.wysilek ?? null,
      skille: r?.skille ?? [],
      konektory: r?.konektory ?? [],
      skrypty: r?.skrypty ?? [],
      doKolejki: Boolean(doKolejkiCzy),
    });
  }

  korzen.addEventListener('submit', (e) => { e.preventDefault(); wyslijTresc(false); });
  doKolejki.addEventListener('click', () => wyslijTresc(true));

  /* Enter wysyła, Shift+Enter łamie wiersz — zachowanie z poprzedniej wersji. */
  pole.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); wyslijTresc(false); }
  });

  /* Pole rośnie z treścią do granicy z arkusza. */
  pole.addEventListener('input', () => {
    pole.style.height = 'auto';
    pole.style.height = `${pole.scrollHeight}px`;
  });

  /* ── odświeżanie etykiet ── */
  function odswiez() {
    const r = rozmowa(idRozmowy);
    chipSrodowisko.ustawEtykiete(r?.srodowisko ?? 'środowisko');
    /* Rzeczownik, jak w pozostałych pięciu chipach — polecenie („wybierz…”)
       zostaje w podpowiedzi. Jeden chip mówiący innym trybem niż reszta
       rzędu czyta się jak usterka. */
    chipKatalog.ustawEtykiete(r?.katalog ?? 'katalog');
    chipUprawnienia.ustawEtykiete(r?.uprawnienia ?? 'uprawnienia');
    chipModel.ustawEtykiete(r?.model ?? 'model');
    chipWysilek.ustawEtykiete(r?.wysilek ?? 'wysiłek');
    chipWidok.ustawEtykiete(TRYBY[r?.tryb ?? TRYB_DOMYSLNY].etykieta);
    odswiezKrawedzie();          // etykieta zmienia szerokość rzędu bez przewinięcia
    odswiezLicznik();

    /* W trakcie biegu wysyłka jest zablokowana, a „Stop" widoczny — inaczej
       Operator może wysłać drugie polecenie do zajętej karty. */
    const biegnie = Boolean(r?.biegnie);
    stop.hidden = !biegnie;
    wyslij.disabled = biegnie;
    doKolejki.disabled = biegnie;
  }
  odswiez();

  return {
    korzen,
    odswiez,
    zniszcz() { obserwator.disconnect(); mowa?.zatrzymaj(); korzen.remove(); },
  };
}
