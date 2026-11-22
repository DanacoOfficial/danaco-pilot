// Copyright (c) 2026 Danaco Official | Danaco Holding Group Sp. z o.o. All rights reserved.
// Use is subject to license terms: see the LICENSE file or https://www.danaco-group.pl
// https://github.com/DanacoOfficial | support@danaco-group.pl
/* Spięcie modułu. Ten plik tylko łączy części i nie zawiera logiki, którą
   dałoby się umieścić w którejś z nich. */

import { api } from './api.js';
import { czytaj, zmien, nasluchuj, zmienRozmowe, rozmowa } from './stan.js';
import { nowaRozmowa, rysujKarty, zamknijRozmowe } from './karty.js';
import { rysujStrumien } from './strumien.js';
import { zbudujKompozytor } from './kompozytor.js';
import { otworzMenu } from './menu.js';
import { otworzPanel, ustawObslugeWyboru } from './panele.js';
import { zbudujTablice } from './tablice.js';
import { otworzTerminal } from './terminal.js';
import { zapisz, wczytaj } from './trwalosc.js';

/* Zapis polski: przecinek dziesiętny. `toFixed` daje kropkę niezależnie
   od języka interfejsu, więc kwota odstawała od reszty tekstu. */
const KWOTA = new Intl.NumberFormat('pl-PL', {
  minimumFractionDigits: 4, maximumFractionDigits: 4,
});

const wezel = (id) => document.getElementById(id);

const tablice = zbudujTablice();
const kompozytory = new Map();          // idKolumny -> {instancja, idRozmowy}
const zamkniecia = new Map();           // idRozmowy -> funkcja zamykająca strumień

/* ── wysyłka ─────────────────────────────────────────────────────────────── */

async function wyslij(tresc) {
  const { rozmowa: id } = tresc;
  const r = rozmowa(id);

  /* Pierwsze polecenie nadaje karcie nazwę. Domyślne „Rozmowa 18:45" bierze
     się z zegara, więc dwie karty otwarte w tej samej minucie nazywają się
     IDENTYCZNIE — w pasku kart i w menu drugiego czatu nie da się ich wtedy
     rozróżnić. Tak samo robi produkcja (`eadmin.js`: `tekst.slice(0, 42)`). */
  const pierwsze = !r.wiadomosci.some((w) => w.autor === 'operator');
  const nazwa = String(tresc.tresc || '').trim().replace(/\s+/g, ' ');
  const tytul = pierwsze && nazwa
    ? nazwa.slice(0, 42) + (nazwa.length > 42 ? '…' : '')
    : r.tytul;

  zmienRozmowe(id, {
    tytul,
    wiadomosci: [...r.wiadomosci, { autor: 'operator', tresc: tresc.tresc }],
  });

  try {
    await api.wyslij(tresc);
    if (tresc.doKolejki) {
      ostatniaKolejkaDla = null;                      // wymuś ponowne pytanie
      odswiezKolejke(id);
      return;                                          // zadanie w kolejce nie biegnie teraz
    }
    zmienRozmowe(id, { biegnie: true });
    if (!zamkniecia.has(id)) zamkniecia.set(id, sluchajStrumienia(id));
  } catch (blad) {
    zmienRozmowe(id, {
      biegnie: false,
      wiadomosci: [...rozmowa(id).wiadomosci,
                   { rodzaj: 'blad', tresc: `Nie udało się wysłać: ${blad.message}` }],
    });
  }
}

function sluchajStrumienia(id) {
  return api.strumien(id, (zdarzenie) => {
    const r = rozmowa(id);
    if (!r) return;

    if (zdarzenie.rodzaj === 'blad-polaczenia') {
      zmienRozmowe(id, {
        biegnie: false,
        wiadomosci: [...r.wiadomosci,
                     { rodzaj: 'blad', tresc: 'Utracono połączenie ze strumieniem.' }],
      });
      return;
    }

    /* `koniec` domyka wypowiedź, `init` tylko otwiera bieg — żadne z nich
       nie dokłada treści. Myślenie i narzędzia są na razie pomijane; miejsce
       na nie jest, ale nie udajemy, że je pokazujemy. */
    if (zdarzenie.rodzaj === 'koniec') {
      zamkniecia.get(id)?.(); zamkniecia.delete(id);
      const ost = r.wiadomosci.at(-1);
      if (ost?.autor === 'pilot') ost.zamknieta = true;
      zmienRozmowe(id, { biegnie: false, wiadomosci: [...r.wiadomosci] });
      return;
    }
    /* Narzędzia i ich wyniki pokazujemy NA ŻYWO. Przy module, który uruchamia
       polecenia powłoki, ukrywanie tego, co się właśnie wykonuje, jest wadą
       bezpieczeństwa, nie oszczędnością miejsca. */
    if (zdarzenie.rodzaj === 'narzedzie') {
      /* `wejscie` przychodzi w DWÓCH kształtach, zależnie od zaplecza:
         `hub_eadmin.py` wysyła gotowy jednolinijkowy opis (`_skrot_wejscia`
         ma typ `-> str`), a `_eadmin_strumien.py` — surowy obiekt wywołania.
         Wcześniej robiliśmy `JSON.parse` bezwarunkowo: napis nie jest JSON-em,
         więc wyjątek trafiał do `catch`, skrót wychodził PUSTY i pudełko
         narzędzia nie pokazywało nic. */
      const surowe = zdarzenie.wejscie;
      let wejscie = {};
      if (surowe && typeof surowe === 'object') {
        wejscie = surowe;
      } else if (typeof surowe === 'string' && surowe.trim().startsWith('{')) {
        try { wejscie = JSON.parse(surowe); } catch { wejscie = {}; }
      }
      const skrot = wejscie.command ?? wejscie.file_path ?? wejscie.path
                 ?? wejscie.description
                 ?? (typeof surowe === 'string' ? surowe : '');
      zmienRozmowe(id, { wiadomosci: [...r.wiadomosci, {
        autor: 'pilot', rodzaj: 'narzedzie', nazwa: zdarzenie.nazwa ?? 'narzędzie',
        tresc: String(skrot), szczegoly: zdarzenie.wejscie ?? '',
      }] });
      return;
    }
    if (zdarzenie.rodzaj === 'wynik_narzedzia') {
      zmienRozmowe(id, { wiadomosci: [...r.wiadomosci, {
        autor: 'system', rodzaj: 'wynik',
        /* Zaplecze wysyła `skrot` (oba warianty: `hub_eadmin.py`
           i `_eadmin_strumien.py`). Czytanie `wynik` dawało zawsze pustkę. */
        tresc: String(zdarzenie.skrot ?? zdarzenie.wynik ?? ''),
        blad: Boolean(zdarzenie.blad),
      }] });
      return;
    }

    /* Myślenie jest strumieniowane osobno i dopisywane do jednego bloku,
       żeby nie tworzyć setki wpisów po jednym zdaniu. */
    if (zdarzenie.rodzaj === 'myslenie') {
      const ost = r.wiadomosci.at(-1);
      if (ost?.rodzaj === 'myslenie' && !ost.zamknieta) {
        ost.tresc += zdarzenie.tekst ?? zdarzenie.tresc ?? '';
        zmienRozmowe(id, { wiadomosci: [...r.wiadomosci] });
      } else {
        zmienRozmowe(id, { wiadomosci: [...r.wiadomosci, {
          autor: 'pilot', rodzaj: 'myslenie',
          tresc: zdarzenie.tekst ?? zdarzenie.tresc ?? '',
        }] });
      }
      return;
    }

    if (zdarzenie.rodzaj !== 'text') return;

    /* Zaplecze wysyła treść w polu `tekst` (`{'tekst': blok['text']}`);
       `tresc` zostaje jako wariant zapasowy dla zdarzeń bez nazwy. */
    const przyrost = zdarzenie.tekst ?? zdarzenie.tresc ?? '';

    /* Doklejamy WYŁĄCZNIE do zwykłej wypowiedzi. Wpis narzędzia też ma
       `autor: 'pilot'`, więc sam ten warunek wpychał tekst odpowiedzi
       DO ŚRODKA pudełka narzędzia — i wypowiedź znikała jako osobny wpis. */
    const ostatnia = r.wiadomosci.at(-1);
    const dopisywalna = ostatnia?.autor === 'pilot' && !ostatnia.rodzaj && !ostatnia.zamknieta;
    if (dopisywalna) {
      ostatnia.tresc += przyrost;
      zmienRozmowe(id, { wiadomosci: [...r.wiadomosci] });
    } else {
      zmienRozmowe(id, {
        wiadomosci: [...r.wiadomosci, { autor: 'pilot', tresc: przyrost }],
      });
    }
  });
}

/* ── rysowanie ───────────────────────────────────────────────────────────── */

function osadzKompozytor(idKolumny, idRozmowy) {
  const gniazdo = wezel(`pilot-kompozytor-${idKolumny}`);
  const poprzedni = kompozytory.get(idKolumny);
  if (poprzedni?.idRozmowy === idRozmowy) { poprzedni.instancja.odswiez(); return; }
  poprzedni?.instancja.zniszcz();
  if (!idRozmowy) { kompozytory.delete(idKolumny); return; }

  const instancja = zbudujKompozytor({ idRozmowy, przyWyslaniu: wyslij });
  gniazdo.replaceChildren(instancja.korzen);
  kompozytory.set(idKolumny, { instancja, idRozmowy });
}

function rysuj() {
  const { aktywnaId, drugaId } = czytaj();

  rysujKarty(wezel('pilot-karty'), {
    przyWyborze: (id) => zmien({ aktywnaId: id }),
    przyZamknieciu: (id) => { zamkniecia.get(id)?.(); zamkniecia.delete(id); zamknijRozmowe(id); },
  });

  rysujStrumien(wezel('pilot-strumien-a'), aktywnaId);
  osadzKompozytor('a', aktywnaId);

  const przyciskDuo = wezel('pilot-duo');
  if (przyciskDuo) {
    const etykieta = przyciskDuo.querySelector('.pilot-duo__etykieta');
    const opis = drugaId ? 'Zamknij drugi czat' : 'Drugi czat';
    if (etykieta) etykieta.textContent = opis;
    przyciskDuo.setAttribute('aria-label', opis);
    przyciskDuo.setAttribute('aria-expanded', String(Boolean(drugaId)));
  }

  odswiezKolejke(aktywnaId);

  const kolumnaT = wezel('pilot-kolumna-t');
  if (!kolumnaT.hidden) {
    const gniazdo = wezel('pilot-tablice-tresc');
    if (!gniazdo.contains(tablice.korzen)) gniazdo.replaceChildren(tablice.korzen);
    tablice.odswiez(aktywnaId);
  }

  const kolumnaB = wezel('pilot-kolumna-b');
  kolumnaB.hidden = !drugaId;
  if (drugaId) {
    wezel('pilot-tytul-b').textContent = rozmowa(drugaId)?.tytul ?? 'Drugi czat';
    rysujStrumien(wezel('pilot-strumien-b'), drugaId);
    osadzKompozytor('b', drugaId);
  } else {
    osadzKompozytor('b', null);
  }
}

/* Licznik kolejki w pasku. Bez niego „Do kolejki" nie ma widocznego skutku
   i Operator nie wie, czy cokolwiek się zapisało. Źródłem jest tablica
   „kolejka" tej rozmowy, nie własny licznik — dwa liczniki tej samej rzeczy
   rozjechałyby się przy pierwszej rozbieżności. */
let ostatniaKolejkaDla = null;

async function odswiezKolejke(idRozmowy) {
  const plakietka = wezel('pilot-kolejka');
  if (!idRozmowy) { plakietka.hidden = true; return; }
  if (ostatniaKolejkaDla === idRozmowy) return;      // bez pytania przy każdym rysowaniu
  ostatniaKolejkaDla = idRozmowy;
  try {
    const { kolejka } = await api.tablice(idRozmowy);
    plakietka.hidden = kolejka.length === 0;
    plakietka.textContent = `kolejka: ${kolejka.length}`;
  } catch {
    plakietka.hidden = true;                          // brak tablic to nie awaria
  }
}

/* ── uruchomienie ────────────────────────────────────────────────────────── */

function start() {
  /* Odtworzenie kart z poprzedniej wizyty; przy pierwszym uruchomieniu albo
     braku magazynu zaczynamy od jednej pustej karty. */
  const zapamietane = wczytaj();
  if (zapamietane) {
    zmien(zapamietane);
  } else {
    const pierwsza = nowaRozmowa();
    zmien({ rozmowy: [pierwsza], aktywnaId: pierwsza.id });
  }

  wezel('pilot-nowa-karta').addEventListener('click', () => {
    const poprzednia = rozmowa(czytaj().aktywnaId);
    const r = nowaRozmowa(poprzednia ?? {});      // nowa karta dziedziczy środowisko
    zmien((s) => ({ rozmowy: [...s.rozmowy, r], aktywnaId: r.id }));
  });

  wezel('pilot-zamknij-b').addEventListener('click', () => zmien({ drugaId: null }));

  /* Przy wąskim oknie pasek nie ma miejsca na cztery nazwy — te same pozycje
     idą do menu. Źródłem jest ta sama lista, więc nie mogą się rozjechać. */
  const PANELE = [
    { etykieta: 'Sesje', panel: 'sesje' },
    { etykieta: 'Pliki', panel: 'pliki' },
    { etykieta: 'Zadania', panel: 'zadania' },
    { etykieta: 'Pamięć', panel: 'pamiec' },
    { etykieta: 'Dziennik', panel: 'dziennik' },
    { etykieta: 'Schowek', panel: 'schowek' },
    { etykieta: 'Terminal', panel: 'terminal' },
    { etykieta: 'Biblioteka skryptów', panel: 'biblioteka' },
    { etykieta: 'Ustawienia', panel: 'ustawienia' },
  ];
  /* Terminal nie jest panelem z listą, tylko nakładką — dlatego ma własną
     ścieżkę, mimo że w menu stoi obok pozostałych pozycji. */
  const uruchom = (nazwa) => (nazwa === 'terminal' ? otworzTerminal() : otworzPanel(nazwa));

  const menuPaneli = (przycisk, gniazdo) => otworzMenu(przycisk, PANELE.map((p) => ({
    etykieta: p.etykieta, dzialanie: () => uruchom(p.panel),
  })), gniazdo);

  wezel('pilot-przeglad').addEventListener('click', (e) =>
    menuPaneli(e.currentTarget, e.currentTarget.parentElement));

  wezel('pilot-wiecej').addEventListener('click', (e) => {
    otworzMenu(e.currentTarget, PANELE.map((p) => ({
      etykieta: p.etykieta, dzialanie: () => uruchom(p.panel),
    })));
  });
  document.querySelectorAll('[data-panel]').forEach((b) => {
    b.addEventListener('click', () => otworzPanel(b.dataset.panel));
  });

  /* Drugi czat pokazuje INNĄ kartę obok aktywnej. Gdy nie ma innej karty,
     mówimy o tym w menu zamiast otwierać pusty panel. */
  wezel('pilot-duo').addEventListener('click', (e) => {
    const { rozmowy, aktywnaId, drugaId } = czytaj();
    if (drugaId) { zmien({ drugaId: null }); return; }
    const inne = rozmowy.filter((r) => r.id !== aktywnaId);
    if (!inne.length) {
      otworzMenu(e.currentTarget,
        [{ etykieta: 'Brak drugiej karty — otwórz nową', dzialanie: () => wezel('pilot-nowa-karta').click() }],
        wezel('pilot-duo-gniazdo'));
      return;
    }
    otworzMenu(e.currentTarget, inne.map((r) => ({
      etykieta: r.tytul, dzialanie: () => zmien({ drugaId: r.id }),
    })), wezel('pilot-duo-gniazdo'));
  });

  wezel('pilot-tablice-przelacz').addEventListener('click', () => {
    const k = wezel('pilot-kolumna-t');
    k.hidden = !k.hidden;
    rysuj();
  });
  wezel('pilot-zamknij-t').addEventListener('click', () => {
    wezel('pilot-kolumna-t').hidden = true; rysuj();
  });

  /* Kliknięcie sesji otwiera ją jako nową kartę z wczytanym zapisem. */
  ustawObslugeWyboru('sesje', async (pozycja) => {
    const karta = nowaRozmowa({ tytul: pozycja.tytul });
    karta.tytul = pozycja.tytul;
    karta.sesja = pozycja.id;
    zmien((s) => ({ rozmowy: [...s.rozmowy, karta], aktywnaId: karta.id }));
    try {
      const zapis = await api.transkrypt(pozycja.id);
      zmienRozmowe(karta.id, { wiadomosci: zapis });
    } catch (blad) {
      zmienRozmowe(karta.id, {
        wiadomosci: [{ rodzaj: 'blad', tresc: `Nie wczytano zapisu: ${blad.message}` }],
      });
    }
  });

  nasluchuj(rysuj);
  nasluchuj(zapisz);
  rysuj();

  /* Zaplecze trzyma preferowany rozmiar pisma rozmowy (`rozmiar_czcionki`).
     Moduł go stosuje zamiast narzucać własny — to ustawienie Operatora,
     nie decyzja projektowa. Zakres z zaplecza (`rozmiar_min`/`rozmiar_max`). */
  api.ustawienia()
    .then(({ ustawienia }) => {
      const px = Number(ustawienia?.rozmiar_czcionki);
      if (!Number.isFinite(px)) return;
      document.documentElement.style.setProperty('--pilot-fs-rozmowa', `${px}px`);
    })
    .catch(() => { /* brak ustawień — zostaje rozmiar z żetonów */ });

  const koszt = wezel('pilot-koszt');
  api.kosztDzis()
    .then((usd) => {
      if (usd == null) { koszt.hidden = true; return; }
      koszt.hidden = false;
      koszt.textContent = `${KWOTA.format(usd)} USD dziś`;
    })
    .catch(() => { koszt.hidden = true; });
}

start();
