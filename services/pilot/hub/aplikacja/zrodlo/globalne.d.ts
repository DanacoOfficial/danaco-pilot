// Copyright (c) 2026 Danaco Official | Danaco Holding Group Sp. z o.o. All rights reserved.
// Use is subject to license terms: see the LICENSE file or https://www.danaco-group.pl
// https://github.com/DanacoOfficial | support@danaco-group.pl
/* ════════════════════════════════════════════════════════════════════
   NAZWY GLOBALNE — spis dla kontroli typów
   ════════════════════════════════════════════════════════════════════
   Ten plik niczego nie wykonuje. Opisuje, co moduły wystawiają na
   `window` i czego z `window` potrzebują — czyli obie strony granicy
   między modułami a 53 klasycznymi skryptami.

   Ma dwa zadania. Pierwsze jest techniczne: bez niego `tsc` zgłasza
   60 razy „Property … does not exist on type Window", bo nie ma skąd
   wiedzieć o nazwach nadawanych w czasie działania programu. Drugie
   jest ważniejsze: to jest MASZYNOWO SPRAWDZANY spis granicy. Wpis
   znika stąd dopiero wtedy, gdy nikt już nie sięga po daną nazwę przez
   `window`, więc długość tego pliku jest miarą tego, ile z paczki
   FUND-02 zostało.

   Kolejność sekcji nie jest przypadkowa: najpierw to, co moduły DAJĄ,
   potem to, czego jeszcze POTRZEBUJĄ od warstwy klasycznej. Ta druga
   sekcja jest tą trudniejszą do usunięcia.
   ════════════════════════════════════════════════════════════════════ */

/* Arkusz wciągnięty jako łańcuch znakowy. Vite oddaje treść pliku CSS,
   a nie wstrzykuje go sam — moduł wstawia go w `<style>` w wybranym
   momencie. Dzięki temu arkusz jest zwykłym plikiem .css i sprawdza go
   stylelint, zamiast siedzieć niewidocznie w łańcuchu w skrypcie. */
declare module '*.css?inline' {
  const arkusz: string;
  export default arkusz;
}

/** Wpis dziennika usterek — patrz `zrodlo/usterki.js`. */
interface DanacoWpisUsterki {
  czas: string;
  waga: 'pominieta' | 'nieobsluzona';
  miejsce: string;
  rodzaj: string;
  tresc: string;
  slad: string;
}

/** Formatowanie dat — patrz `zrodlo/daty.js`. */
interface DanacoDaty {
  BRAK: string;
  NIECZYTELNA: string;
  parsuj(wartosc: unknown): Date | null;
  sformatuj(wartosc: unknown, opcje?: Intl.DateTimeFormatOptions): string;
  sformatujZCzasem(wartosc: unknown, opcje?: Intl.DateTimeFormatOptions): string;
  sformatujGodzine(wartosc: unknown, opcje?: Intl.DateTimeFormatOptions): string;
  doPola(wartosc: unknown): string;
  dniDo(wartosc: unknown): number | null;
  opisDni(dni: number | null): string;
}

/** Segment odpowiedzi modelu — wspólny kształt obu parserów.
    Pola opisowe są opcjonalne, bo segment tekstowy nie ma żadnego z nich,
    a blok mostu i blok Studia mają różne. */
interface DanacoSegment {
  typ: string;
  tresc?: string;
  rodzaj?: string;
  id?: string;
  linia?: string;
  sprawa?: string;
  zakres?: string;
  uzasadnienie?: string;
}

interface DanacoWynikParsera {
  segmenty: DanacoSegment[];
  bloki: DanacoSegment[];
  tekst: string;
}

interface Window {
  /* ── Co moduły DAJĄ warstwie klasycznej ─────────────────────────
     Nadaje `zrodlo/zgodnosc.js` (podstawa Huba) oraz
     `zrodlo/wejscie-wspolne.js` (część wspólna z E-Adminem). */

  /** Zapis wyjątku z bloku `catch`, który wcześniej milczał (K-07). */
  __danacoUsterka?(blad: unknown, miejsce?: string): void;
  /** Ostatnie wpisy dziennika — wgląd operatora i narzędzi. */
  __danacoUsterki?(ile?: number): DanacoWpisUsterki[];
  /** Formatowanie dat (K-09). Woła je także E-Admin przez hub-czat.js. */
  __danacoData?: DanacoDaty;
  /** Statystyki warstwy dostępu do danych — wgląd, nie API aplikacji. */
  __danacoDane?: {
    statystyki(): Record<string, number>;
    wyczysc(): void;
    PAMIEC_MS: number;
  };
  /** Spis modułów, które się wykonały — potwierdzenie z konsoli. */
  __danacoModuly?: { podstawa: string[]; wspolne: string[];
                     globalneZeZgodnosci: string[] };
  /** Parser bloków [STUDIO-*] w odpowiedzi modelu. */
  DanacoStudioParser?: { parsuj(tekst: unknown): DanacoWynikParsera };
  /** Parser bloku [URUCHOM-SILNIK] w odpowiedzi modelu. */
  DanacoMostParser?: {
    parsuj(tekst: unknown): DanacoWynikParsera;
    LINIE_DOZWOLONE: string[];
  };
  /** Czy agent skanera na komputerze operatora odpowiada. */
  __skanAgentStatus?(): Promise<Record<string, unknown>>;
  /** Skan przez agenta i wgranie do repozytorium. */
  __skanLokalny?(parametry?: Record<string, unknown>): Promise<Record<string, unknown>>;
  /** Markdown odpowiedzi silnika do HTML. Wejściem jest tekst od modelu —
      zamiana na encje w module jest granicą bezpieczeństwa (D-09). */
  __crsMdMiniHtml?(md: unknown): string;
  /** Czyszczenie HTML wklejanego do edytora pism — ze strony i z Worda.
      Wejściem jest schowek operatora, czyli treść z dowolnego źródła. */
  __danacoWklejkaZeStrony?(html: unknown): string;
  __danacoWklejkaZWorda?(html: unknown): string;
  /** Fraza z rozpoznawania mowy → zdanie: wtrącenia, wielka litera,
      znak końca wybierany po pierwszym słowie. */
  __danacoPrzetworzFraze?(surowa: unknown,
                          ustawienia?: Record<string, unknown>): string;
  /** Streszczenie dokumentu (markdown) do HTML podglądu. */
  danacoSumMdToHtml?(streszczenie: unknown): string;
  /** Streszczenie dokumentu do czystego tekstu — wiersz listy. */
  danacoSumStripMd?(streszczenie: unknown): string;
  /** Wartość wstawiana jako treść albo jako wartość atrybutu. */
  __danacoWTekscie?(wartosc: unknown): string;
  /** Wartość wstawiana do łańcucha JavaScript wewnątrz atrybutu zdarzenia.
      Zamiana na encje sama tego nie domyka — patrz zrodlo/wartosci-html.js. */
  __danacoWLancuchuJs?(wartosc: unknown): string;
  /** Konfiguracja silnika: rygor, reżim, tryb pracy, agenci. Woła ją
      hub-protokol.js przy składaniu każdej instrukcji dla silnika. */
  __danacoSilnik?: typeof import('./konfiguracja-silnika.js');
  /** Zależności agentów silnika i werdykty bramek audytu. */
  __danacoAgenci?: typeof import('./zaleznosci-agentow.js');
  /** Reanaliza zakresowa (Typ E): stan paska i licznik ZAWRÓĆ. */
  __danacoReanaliza?: typeof import('./reanaliza.js');
  /** Pełny tekst instrukcji dla silnika — to, co dostaje model. */
  __danacoInstrukcja?: typeof import('./instrukcja-silnika.js');
  /** Import do edytora pism — plik, pismo ze sprawy albo szkic od modelu
      (Markdown, HTML, tekst) na HTML wstawiany przez insertHTML. */
  __danacoImportPliku?: {
    naHtml(tresc: unknown, format: string): string;
    /** Tekst od modelu → akapity (most Studia). */
    tekstNaHtml(tekst: unknown): string;
    /** Tekst od modelu → treść w wierszu (fragment wewnątrz akapitu). */
    tekstNaHtmlWWierszu(tekst: unknown): string;
  };
  /** Base64 — pliki (zwykła postać) i klucze dostępu WebAuthn (base64url). */
  __danacoBase64?: typeof import('./base64.js');
  /** Osłona w hub-protokol.js nad `__danacoSilnik.rygor` — sprawdzana
      wywołaniem próbnym, bo to ona łączy warstwę klasyczną z modułem. */
  __protokolGetRygor?(sprawa: unknown): string;

  /* ── Czego moduły jeszcze POTRZEBUJĄ od warstwy klasycznej ──────
     Ta sekcja jest właściwym długiem paczki FUND-02: każdy wpis to
     zależność modułu od kodu, który modułem jeszcze nie jest. */

  /** Przełączenie widoku głównego. Owija ją `dostepnosc.js`, woła `trasa.js`. */
  goTab?: { (widok: string): unknown; __dostepnoscHooked?: boolean;
            __danacoDrag?: boolean };
  /** Wejście w kartę sprawy — woła `trasa.js` przy przywracaniu. */
  enterCaseView?(idSprawy: string, podzakladka?: string): unknown;
  /** Sprawa otwarta w karcie; `trasa.js` czyta z niej identyfikator. */
  CURRENT_CASE?: { id?: string } | null;
  /** Jawna flaga widoku sprawy — bloku karty nie da się użyć jako sygnału. */
  __inCaseView?: boolean;
  /** Magazyn spraw z `hub-nav.js`; `trasa.js` czeka, aż będzie prawdziwy. */
  __VAULT_BY_FOLDER?: Record<string, { id?: string; folder?: string }>;
  /** Powiadomienia; `skaner-lokalny.js` woła je przy każdym niepowodzeniu. */
  toast?(tresc: string, rodzaj?: string): void;
  /** Starszy wariant powiadomień — zapas, gdy `toast` jeszcze nie stoi. */
  __pulToast?(tresc: string, rodzaj?: string): void;
  /** Przełączenie zakresu widoku Dokumentów po wgraniu skanu. */
  docsRepoSetScope?(zakres: string): unknown;
  /** Przebudowa pulpitu sprawy — owija ją `zrodlo/drag.js`. */
  renderPulpitSprawy?: { (): unknown; __danacoDrag?: boolean };
}
