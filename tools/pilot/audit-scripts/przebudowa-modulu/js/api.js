// Copyright (c) 2026 Danaco Official | Danaco Holding Group Sp. z o.o. All rights reserved.
// Use is subject to license terms: see the LICENSE file or https://www.danaco-group.pl
// https://github.com/DanacoOfficial | support@danaco-group.pl
/* Jedyne miejsce, które rozmawia z zapleczem. Reszta modułu nie zna adresów
   ani kształtu odpowiedzi — dostaje dane albo wyjątek z czytelnym powodem. */

const PODSTAWA = '/api/eadmin';

/* Ludzkie nazwy zdarzeń dziennika. Zbiór sprawdzony na ŻYWYM dzienniku
   (200 wpisów: poza biegami występują trzy typy); nieznany typ wypisujemy
   bez zmian, zamiast zgadywać brzmienie. */
/* Kwoty w jednym miejscu: dziennik i zadania pokazywały je osobnym kodem. */
const KWOTA_USD = (n) =>
  `${n.toLocaleString('pl-PL', { minimumFractionDigits: 4, maximumFractionDigits: 4 })} USD`;

const NAZWY_ZDARZEN = {
  'biblioteka-zapis': 'Biblioteka · zapis skryptu',
  'biblioteka-usun': 'Biblioteka · usunięcie skryptu',
  'biblioteka-uruchom': 'Biblioteka · uruchomienie skryptu',
  'skill-upload': 'Umiejętność · wgranie',
  'skill-usun': 'Umiejętność · usunięcie',
};

/* Komunikaty dla Operatora są po polsku i mówią, CO się stało, a nie jak to
   nazywa przeglądarka. „Failed to fetch" nic mu nie mówi i jest tym samym
   żargonem, który zarzucono poprzedniej wersji modułu. */
function powod(status) {
  if (status === 401 || status === 403) return 'sesja wygasła albo brak uprawnień';
  if (status === 404) return 'zaplecze nie zna tego żądania';
  if (status === 429) return 'zaplecze odrzuca z powodu natłoku żądań';
  if (status >= 500) return 'zaplecze zgłosiło błąd wewnętrzny';
  return `zaplecze odmówiło (${status})`;
}

/* Jedna droga wysyłki dla wszystkich tras: różnią się wyłącznie adresem
   i sposobem złożenia żądania. Wcześniej `zapytaj` i `zapytajWprost` miały
   skopiowaną obsługę odpowiedzi — pięć identycznych wierszy w dwóch miejscach,
   czyli dwa miejsca do poprawienia przy każdej zmianie zachowania błędów. */
async function wyslijZadanie(adres, opcje) {
  let odp;
  try {
    odp = await fetch(adres, opcje);
  } catch {
    /* Sieć nie odpowiada — najczęściej restart Huba albo zerwany tunel. */
    throw new Error('brak połączenia z zapleczem');
  }
  if (!odp.ok) {
    /* Zaplecze zwykle podaje konkretny powód w treści (`blad`) — jest trafniejszy
       niż nasz domysł po kodzie stanu. Kod jest wartością zapasową. */
    let zblad = null;
    try { zblad = (await odp.clone().json())?.blad ?? null; } catch { zblad = null; }
    throw new Error(zblad || powod(odp.status));
  }
  return odp.status === 204 ? null : odp.json();
}

/* Trasy modułu — pod wspólnym przedrostkiem `/api/eadmin`. */
function zapytaj(sciezka, opcje = {}) {
  return wyslijZadanie(PODSTAWA + sciezka, {
    ...opcje,
    headers: { 'Content-Type': 'application/json', ...(opcje.headers || {}) },
  });
}

/* Zaplecze pakuje odpowiedzi w kopertę {ok, <nazwa>: …}. Rozpakowanie należy
   do tego pliku — reszta modułu dostaje gotową listę albo wartość i nigdy nie
   zgaduje kształtu. Wcześniejsze zgadywanie dawało puste menu bez błędu. */
function rozpakuj(odp, nazwa) {
  if (odp && odp.ok === false) throw new Error(odp.blad || 'zaplecze zgłosiło błąd');
  return odp?.[nazwa];
}

/* Trasy spoza `/api/eadmin` — np. udostępnienia, które mają własny przedrostek. */
function zapytajWprost(sciezka, tresc) {
  return wyslijZadanie(sciezka, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(tresc),
  });
}


export const api = {

  /* ── rozmowa i bieg ────────────────────────────────────────────────────── */

  wyslij: (tresc) => zapytaj('/czat', { method: 'POST', body: JSON.stringify(tresc) }),

  /* Strumień odpowiedzi. Zaplecze wysyła ZDARZENIA NAZWANE (`event: text`,
     `myslenie`, `narzedzie`, `wynik_narzedzia`, `koniec`, `init`), więc samo
     `onmessage` nie wystarczy — łapie wyłącznie zdarzenia bez nazwy.
     Zwraca funkcję zamykającą; wywołujący ma obowiązek ją wywołać. */
  strumien(idRozmowy, przyZdarzeniu) {
    const zrodlo = new EventSource(`${PODSTAWA}/strumien?rozmowa=${encodeURIComponent(idRozmowy)}`);
    let domkniety = false;

    const czytaj = (rodzaj) => (e) => {
      let dane = {};
      try { dane = e.data ? JSON.parse(e.data) : {}; }
      catch { dane = { tresc: e.data }; }
      przyZdarzeniu({ rodzaj, ...dane });
      if (rodzaj === 'koniec') { domkniety = true; zrodlo.close(); }
    };

    for (const rodzaj of ['init', 'text', 'myslenie', 'narzedzie', 'wynik_narzedzia', 'koniec']) {
      zrodlo.addEventListener(rodzaj, czytaj(rodzaj));
    }
    zrodlo.onmessage = czytaj('text');          // zdarzenia bez nazwy

    /* Zamknięcie PO zdarzeniu `koniec` jest normalnym końcem, nie awarią —
       zgłaszanie go jako utraty połączenia straszyło Operatora bez powodu. */
    zrodlo.onerror = () => {
      if (domkniety) return;
      if (zrodlo.readyState === EventSource.CLOSED) {
        przyZdarzeniu({ rodzaj: 'blad-polaczenia' });
      }
    };

    return () => { domkniety = true; zrodlo.close(); };
  },

  zatrzymajBieg: (idRozmowy) =>
    zapytaj('/stop', { method: 'POST', body: JSON.stringify({ rozmowa: idRozmowy }) }),

  /* Cofnięcie przywraca pliki katalogu roboczego do stanu sprzed biegu:
     zmienione wracają do poprzedniej treści, utworzone są usuwane.
     Działa WYŁĄCZNIE w obrębie katalogu roboczego — to gwarancja zaplecza. */
  cofnijBieg: (idBiegu) =>
    zapytaj('/cofnij', { method: 'POST', body: JSON.stringify({ id_biegu: idBiegu }) }),

  /* ── ustawienia platformy ──────────────────────────────────────────────── */

  async ustawienia() {
    const odp = await zapytaj('/ustawienia');
    return {
      ustawienia: rozpakuj(odp, 'ustawienia') ?? {},
      modele: odp?.modele ?? [],
      korzenie: odp?.korzenie ?? [],
      /* Zakresy podaje zaplecze — moduł nie zna własnych granic. */
      zakresy: {
        rozmiar: [odp?.rozmiar_min, odp?.rozmiar_max],
        limit_s: [odp?.limit_min_s, odp?.limit_max_s],
      },
    };
  },

  /* Zapis ustawień jest walidowany i wersjonowany po stronie zaplecza
     (kopia + zapis atomowy), więc wysyłamy CAŁY zestaw, nie różnicę. */
  zapiszUstawienia: (ustawienia) =>
    zapytaj('/ustawienia', { method: 'POST', body: JSON.stringify(ustawienia) }),

  /* Modele pochodzą z ustawień, a znane poziomy wysiłku ze zgodności programu
     `claude` w /status. Żadna z tych list nie jest wpisana w moduł. */
  async modele() {
    const odp = await zapytaj('/ustawienia');
    return (odp?.modele ?? []).map((m) => ({ wartosc: m, etykieta: m }));
  },

  async wysilki() {
    const odp = await zapytaj('/status');
    const znane = odp?.claude?.zgodnosc?.efforty_znane ?? [];
    return znane.map((w) => ({ wartosc: w, etykieta: w }));
  },

  status: () => zapytaj('/status'),

  /* Konta modeli. Zaplecze zwraca WYŁĄCZNIE id, adres i to, czy profil jest
     zalogowany — żadnych tokenów ani ścieżek do sekretów. Moduł niczego
     więcej nie prosi i nie przechowuje. */
  async subskrypcje() {
    const odp = await zapytaj('/subskrypcje');
    /* Ujednolicone tak samo jak każda inna lista w tym pliku
       (`wartosc`/`etykieta`) — reszta modułu nie ma znać kształtu zaplecza.
       Wcześniej ta jedna funkcja zwracała surowe rekordy i była wyjątkiem. */
    return {
      profile: (odp?.profile ?? []).map((pr) => ({
        wartosc: pr.id,
        etykieta: pr.email ?? pr.id,
        dostepne: Boolean(pr.zalogowany),
      })),
      aktywne: odp?.aktywne ?? {},
    };
  },

  ustawSubskrypcje: (kanal, idProfilu) =>
    zapytaj('/subskrypcje', {
      method: 'POST', body: JSON.stringify({ kanal, id_profilu: idProfilu }),
    }),

/* ── środowisko pracy ──────────────────────────────────────────────────── */

  async srodowiska() {
    const lista = rozpakuj(await zapytaj('/srodowiska'), 'srodowiska') ?? [];
    return lista.map((s) => ({ wartosc: s.id, etykieta: s.nazwa, dostepne: s.dostepne }));
  },

  async drzewo(sciezka) {
    const odp = await zapytaj(`/drzewo?sciezka=${encodeURIComponent(sciezka)}`);
    const wpisy = odp?.wpisy ?? odp?.katalogi ?? rozpakuj(odp, 'drzewo') ?? [];
    return (Array.isArray(wpisy) ? wpisy : [])
      .filter((w) => (typeof w === 'string' ? true : w.typ !== 'plik'))
      .map((w) => (typeof w === 'string'
        ? { wartosc: w, etykieta: w }
        : { wartosc: w.sciezka ?? w.nazwa, etykieta: w.nazwa ?? w.sciezka }));
  },

  /* Wgranie pliku do katalogu roboczego rozmowy. Zapisuje ZAPLECZE, nie model,
     więc plik nie przechodzi przez reguły uprawnień biegu; limit i biała lista
     korzeni są po stronie zaplecza. */
  async wgrajPlik({ nazwa, tresc, katalog }) {
    if (!katalog) throw new Error('Najpierw wybierz katalog roboczy');
    return zapytaj('/plik', {
      method: 'POST',
      body: JSON.stringify({ nazwa, katalog_roboczy: katalog, content_base64: tresc }),
    });
  },

  /* Udostępnienia mają własny prefiks tras (`/api/udostepnienia/*`), więc
     omijają `PODSTAWA`. Pole `typ` to „eadmin" — tak zaplecze rozróżnia panel
     Harveya od Danaco Pilota. */
  udostepnijZaloz: ({ rozmowa, nazwa, tryb }) =>
    zapytajWprost('/api/udostepnienia/zaloz', { typ: 'eadmin', rozmowa, nazwa, tryb }),

  udostepnijWgraj: ({ rozmowa, pliki }) =>
    zapytajWprost('/api/udostepnienia/wgraj', { typ: 'eadmin', rozmowa, pliki }),

  udostepnijOdlacz: (rozmowa) =>
    zapytajWprost('/api/udostepnienia/odlacz', { typ: 'eadmin', rozmowa }),

  udostepnijStan: (rozmowa) =>
    zapytajWprost('/api/udostepnienia/stan', { typ: 'eadmin', rozmowa }),

  /* ── przegląd ──────────────────────────────────────────────────────────── */

  async sesje() {
    const lista = rozpakuj(await zapytaj('/sesje'), 'sesje') ?? [];
    return lista.map((x) => ({
      id: x.session_id,
      tytul: x.tytul || '(bez tytułu)',
      opis: `${x.cwd ?? ''} · ${(x.ostatnia_aktywnosc ?? '').replace('T', ' ').slice(0, 16)}`,
    }));
  },

  async zadania() {
    const lista = rozpakuj(await zapytaj('/zadania'), 'zadania') ?? [];
    /* Tytułem był surowy identyfikator biegu („eadm-mtiznsev-g0po07") — dla
       Operatora nic nieznaczący, a zaplecze podaje komplet: model, czas, stan,
       tury, koszt i liczbę zmienionych plików. Identyfikator zostaje w opisie,
       bo bywa potrzebny przy zgłoszeniu, ale nie jest nazwą. */
    const STANY = { zakonczony: 'zakończony', biegnie: 'w toku',
                    blad: 'błąd', przerwany: 'przerwany' };
    return lista.map((x) => {
      const zmienionych = Array.isArray(x.zmienione) ? x.zmienione.length : 0;
      return {
        id: x.id_biegu,
        moznaCofnac: x.mozna_cofnac !== false,
        tytul: `Bieg · ${x.model ?? 'model nieznany'}`,
        opis: [
          (x.start ?? '').replace('T', ' ').slice(0, 16) || null,
          x.przerwano ? 'PRZERWANY' : (STANY[x.stan] ?? x.stan),
          x.tury ? `${x.tury} tur` : null,
          typeof x.koszt_usd === 'number' && x.koszt_usd > 0 ? KWOTA_USD(x.koszt_usd) : null,
          zmienionych ? `${zmienionych} zmienionych plików` : null,
          x.katalog,
          x.id_biegu,
        ].filter(Boolean).join(' · '),
      };
    });
  },

  /* Pliki są zawsze plikami KONKRETNEJ sesji — zaplecze odrzuca wywołanie
     bez parametru, więc panel nie może go pominąć. */
  async pliki(idSesji) {
    if (!idSesji) throw new Error('Wskaż sesję, żeby zobaczyć jej pliki');
    const odp = await zapytaj(`/pliki?sesja=${encodeURIComponent(idSesji)}`);
    const lista = odp?.pliki ?? [];
    return lista.map((x) => ({
      id: typeof x === 'string' ? x : x.sciezka,
      tytul: typeof x === 'string' ? x : (x.nazwa ?? x.sciezka),
      opis: typeof x === 'string' ? '' : (x.sciezka ?? ''),
    }));
  },

  /* Pamięć to pliki katalogu roboczego Pilota — dokumenty przekazania,
     notatki, protokoły. Data z `mtime_iso`, rozmiar z `rozmiar_b`. */
  async pamiec() {
    const odp = await zapytaj('/pamiec');
    return (odp?.pliki ?? []).map((f) => ({
      id: f.nazwa,
      tytul: f.nazwa,
      opis: [
        (f.mtime_iso ?? '').replace('T', ' ').slice(0, 16),
        Number.isFinite(f.rozmiar_b) ? `${Math.round(f.rozmiar_b / 1024)} kB` : null,
      ].filter(Boolean).join(' · '),
    }));
  },

  /* Dziennik ma DWA rodzaje wpisów o różnych polach:
     – operacje na bibliotece: `typ` + `skrypt`,
     – zapisy biegów: `id_biegu`, `model`, `koszt`, `tury`, `przerwano`,
       `zmienione_pliki` — BEZ pola `typ`.
     Pierwsza wersja brała `typ` dla obu i wypisywała „(bez typu)" przy każdym
     biegu, czyli lista nie mówiła nic. */
  /* Dziennik pokazywał surowe nazwy wewnętrzne („biblioteka-usun") obok
     ludzkich („Bieg · domyślny") — dwa języki w jednej liście. Zbiór typów
     jest zamknięty i sprawdzony na ŻYWYM dzienniku (200 wpisów: trzy typy
     poza biegami), pozostałe wypisujemy bez zmian zamiast zgadywać. */
  async dziennik(limit = 100) {
    const odp = await zapytaj(`/dziennik?limit=${limit}`);
    const zl = (n) => (typeof n === 'number' ? KWOTA_USD(n) : null);

    return (odp?.wpisy ?? []).map((w, i) => {
      const czas = (w.czas ?? '').replace('T', ' ').slice(0, 16);

      if (w.id_biegu) {
        const zmienionych = Array.isArray(w.zmienione_pliki) ? w.zmienione_pliki.length : 0;
        return {
          id: w.id_biegu,
          tytul: `Bieg · ${w.model ?? 'model nieznany'}`,
          opis: [
            czas,
            w.tury ? `${w.tury} tur` : null,
            zl(w.koszt),
            zmienionych ? `${zmienionych} zmienionych plików` : null,
            w.przerwano ? 'PRZERWANY' : null,
            w.katalog,
          ].filter(Boolean).join(' · '),
        };
      }

      return {
        id: `${w.czas}-${w.typ ?? i}`,
        tytul: NAZWY_ZDARZEN[w.typ] ?? w.typ ?? 'wpis',
        opis: [czas, w.skrypt, w.bajty ? `${w.bajty} B` : null]
          .filter(Boolean).join(' · '),
      };
    });
  },

  /* Zapis rozmowy sesji. UWAGA: zaplecze zna rolę (assistant/user), ale jej
     NIE zwraca — zob. dokumentacja/braki-systemu.md. Nie zgadujemy autora
     po kolejności; wypowiedzi tekstowe dostają autora „nieznany", a nie
     losowo przypisanego. */
  async transkrypt(idSesji, limit = 200) {
    if (!idSesji) throw new Error('Wskaż sesję');
    const odp = await zapytaj(`/transkrypt/${encodeURIComponent(idSesji)}?limit=${limit}`);
    if (odp?.ok === false) throw new Error(odp.blad || 'zaplecze zgłosiło błąd');
    return (odp?.zdarzenia ?? []).map((z) => {
      const t = z.tresc ?? {};
      if (z.typ === 'text')        return { autor: 'nieznany', tresc: t.tekst ?? '' };
      if (z.typ === 'thinking')    return { autor: 'pilot', rodzaj: 'myslenie', tresc: t.tekst ?? '' };
      if (z.typ === 'tool_use') {
        /* `wejscie` to JSON narzędzia. Wyciągamy z niego to, co czytelne
           (polecenie, ścieżka, opis), a całość zostaje w `szczegoly`. */
        let wejscie = {};
        try { wejscie = JSON.parse(t.wejscie ?? '{}'); } catch { wejscie = {}; }
        const skrot = wejscie.command ?? wejscie.file_path ?? wejscie.path
                   ?? wejscie.description ?? wejscie.pattern ?? '';
        return { autor: 'pilot', rodzaj: 'narzedzie', nazwa: t.nazwa ?? 'narzędzie',
                 tresc: String(skrot), szczegoly: t.wejscie ?? '' };
      }
      if (z.typ === 'tool_result') return { autor: 'system', rodzaj: 'wynik',
                                            tresc: String(t.wynik ?? ''), blad: Boolean(t.blad) };
      return { autor: 'nieznany', tresc: JSON.stringify(t) };
    });
  },

  /* Pliki zmienione w biegu. Zaplecze trzyma zdjęcie stanu sprzed biegu,
     dzięki czemu da się pokazać treść PRZED i PO oraz cofnąć zmiany. */
  async zmianyBiegu(idBiegu) {
    const odp = await zapytaj(`/pliki?bieg=${encodeURIComponent(idBiegu)}`);
    return (odp?.pliki ?? []).map((f) => (typeof f === 'string'
      ? { sciezka: f, rodzaj: 'zmieniony' }
      : { sciezka: f.rel ?? f.sciezka, rodzaj: f.rodzaj ?? f.typ ?? 'zmieniony' }));
  },

  async trescZmiany(idBiegu, rel) {
    const odp = await zapytaj(
      `/snapshot/plik?id_biegu=${encodeURIComponent(idBiegu)}&rel=${encodeURIComponent(rel)}`);
    if (odp?.ok === false) throw new Error(odp.blad || 'nie wczytano pliku');
    return { przed: odp?.przed ?? '', po: odp?.po ?? '' };
  },

  /* Koszt dnia: liczba, nie obiekt — plakietka pokazywała „[object Object]”. */
  async kosztDzis() {
    const dzis = rozpakuj(await zapytaj('/zuzycie'), 'dzis');
    return typeof dzis?.koszt_usd === 'number' ? dzis.koszt_usd : null;
  },

  /* Tablice są ZAWSZE tablicami konkretnej rozmowy. Zaplecze zwraca dwie
     listy: „wymiana" (pytania i potrzeby Pilota) oraz „kolejka" (plan zadań);
     brak pliku rozmowy to puste tablice, nie błąd. */
  async tablice(idRozmowy) {
    if (!idRozmowy) throw new Error('Tablice wymagają wskazania rozmowy');
    const odp = await zapytaj(`/tablice?id_rozmowy=${encodeURIComponent(idRozmowy)}`);
    if (odp?.ok === false) throw new Error(odp.blad || 'zaplecze zgłosiło błąd');
    return { wymiana: odp?.wymiana ?? [], kolejka: odp?.kolejka ?? [] };
  },

  /* ── dołączane do rozmowy ──────────────────────────────────────────────── */

  async skille() {
    const lista = rozpakuj(await zapytaj('/skille-wykaz'), 'skille') ?? [];
    return lista.map((n) => ({ wartosc: n, etykieta: n }));
  },

  async konektory() {
    const lista = rozpakuj(await zapytaj('/konektory-wykaz'), 'konektory') ?? [];
    return lista.map((k) => (typeof k === 'string'
      ? { wartosc: k, etykieta: k }
      : { wartosc: k.id ?? k.nazwa, etykieta: k.nazwa ?? k.id }));
  },

  /* ── biblioteka skryptów ───────────────────────────────────────────────── */

  async biblioteka() {
    const lista = rozpakuj(await zapytaj('/biblioteka'), 'skrypty') ?? [];
    return lista.map((s) => (typeof s === 'string'
      ? { wartosc: s, etykieta: s }
      : { wartosc: s.nazwa ?? s.sciezka, etykieta: s.nazwa ?? s.sciezka }));
  },

  /* Pełna treść jednego skryptu — ta sama trasa, z parametrem. */
  async skrypt(nazwa) {
    const odp = await zapytaj(`/biblioteka?plik=${encodeURIComponent(nazwa)}`);
    if (odp?.ok === false) throw new Error(odp.blad || 'nie wczytano skryptu');
    return odp?.tresc ?? '';
  },

  zapiszSkrypt: (nazwa, tresc) =>
    zapytaj('/biblioteka', { method: 'POST', body: JSON.stringify({ nazwa, tresc }) }),

  /* Usunięcie to przeniesienie DO KOSZA po stronie zaplecza, nigdy twarde
     skasowanie — dlatego moduł nie pyta o potwierdzenie „nieodwracalnie". */
  usunSkrypt: (nazwa) =>
    zapytaj('/biblioteka/usun', { method: 'POST', body: JSON.stringify({ nazwa }) }),

  /* Uruchomienie wymaga uprawnienia „powłoka" — zaplecze odrzuca bez niego
     kodem 403 i to ono jest bramką, nie interfejs. */
  uruchomSkrypt: (nazwa, katalog) =>
    zapytaj('/biblioteka/uruchom', {
      method: 'POST', body: JSON.stringify({ nazwa, katalog_roboczy: katalog }),
    }),

};
