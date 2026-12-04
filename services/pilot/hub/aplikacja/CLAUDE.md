<!-- Copyright (c) 2026 Danaco Official | Danaco Holding Group Sp. z o.o. All rights reserved. -->
<!-- Use is subject to license terms: see the LICENSE file or https://www.danaco-group.pl -->
<!-- https://github.com/DanacoOfficial | support@danaco-group.pl -->
# Danaco Hub — aplikacja operatora (Danaco LexAI Pro)

Aplikacja webowa operatora systemu Danaco LexAI Pro. Wdrożenie na
**danaco-server**: `/danaco-server/danaco-projects/danaco-pilot/environments/production/current/services/pilot/hub/aplikacja` (usługa `danaco-hub`,
nasłuch 127.0.0.1:18765; wystawienie przez odwrotne proxy Caddy — po
decyzji Operatora o subdomenie).

## Trzy warstwy interfejsu

| Warstwa | Powłoka | Skrypty | Style |
|---|---|---|---|
| Hub (aplikacja główna) | `DanacoHub.redesign.html` | 31 znaczników `<script src>` (w tym 5 o nazwie `*.redesign.js` i oba wyniki budowy) plus dwa bloki wpisane wprost | `assets/tokens.css` + `assets/mostek-tokeny.css` |
| E-Admin (pełny ekran) | `eadmin.html` | 23 znaczniki `<script src>`: 19 plików `eadmin-*.js`, `eadmin.js`, dwa współdzielone z Hubem i wspólny wynik budowy parserów | `assets/pilot/css/*` + `assets/pilot/zetony/zetony.css` |
| Terminal | `terminal.html` | 3 znaczniki `<script>` | `vendor/xterm/xterm.css` + `assets/tokens.css` |

Nazwa `*.redesign.js` nie oznacza warstwy żywej ani wersji — pięć plików nosi ten
przyrostek z przyczyn historycznych, pozostałe ładują się tak samo. Dwa wyniki
budowy idą przed resztą, bo pozostałe skrypty na nich polegają; ich źródłem są
moduły ES w `zrodlo/`:

- `/assets/zbudowane/wspolne.js` — **obie powłoki**: parsery bloków sterujących
  w odpowiedzi modelu (`[STUDIO-*]`, `[URUCHOM-SILNIK]`) i formatowanie dat,
- `/assets/zbudowane/podstawa.js` — **tylko Hub**: dziennik usterek, warstwa
  dostępu do danych, prymitywy dostępności, pamięć trasy, klient skanera.

Podział nie jest kosmetyczny. Podstawa owija `window.fetch`, a zachowania
sieciowego E-Admina nikt nie mierzył: E-Admin jest wzorcem, nie przedmiotem
naprawy (`I-22`), więc dostaje dokładnie to, czego potrzebuje, i nic ponadto.
Zawartość części wspólnej wyznacza `hub-czat.js`, ładowany przez obie powłoki —
w tym trzy **niestrzeżone** wywołania `window.__danacoData.sformatuj…`, przez
które brak modułu dat wywracał renderowanie wiadomości w E-Adminie. Pilnuje
tego `npm run warstwy`: sprawdza, czy nazwy z granicy modułów faktycznie
stanęły na `window` w każdej powłoce.

**Wartość wstawiana do łańcucha JavaScript w atrybucie zdarzenia wymaga
osłony `jsA`, nie `esc`.** Zamiana na encje tego nie zabezpiecza: przeglądarka
rozkodowuje encje, zanim JavaScript zobaczy łańcuch, więc apostrof w danych
zamyka literał — a apostrof w nazwie pliku czy nazwisku jest zwyczajny.
Pilnuje tego `npm run ucieczki`.

**Po wyjęciu funkcji do modułu usuń stare `window.NAZWA = funkcja`** z pliku
źródłowego. Zostaje tam osłona wołająca `window.NAZWA(…)`; przypisanie obok
wskaże z powrotem na osłonę i wywołanie zapętli się. `npm run moduly` sprawdza
to od tej pory osobno.

**Barwy, skale i kroje mają jedno źródło: `assets/tokens.css`** (przestrzeń `--dn-*`).
Nazwy używane przez komponenty każdej warstwy nadaje `assets/mostek-tokeny.css`,
ładowany po arkuszu powłoki. Powłoki nie mają własnych bloków `:root` — do 2026-09-09
`DanacoHub.redesign.html` niósł 48 deklaracji palety, których mostek nie przepuszczał
na ekran (ustalenie `K-03`); zostały usunięte, a wszystko, co niosły, przejął mostek.
Barwę zmieniać w `tokens.css`, przypisanie nazw — w mostku, nigdy w powłoce.

## Kontrola jakości

Zależności narzędziowe: `npm install` (stylelint, eslint, axe-core; Playwright
po stronie Pythona). Bramka przed rewizją: `git config core.hooksPath .githooks`.

| Polecenie | Co sprawdza | Stan oczekiwany |
|---|---|---|
| `npm run tokeny` | nazwy `var(--*)` użyte minus zdefiniowane, dla każdej warstwy | różnica pusta |
| `npm run stylelint` | barwa poza tokenem, `transition: all`, `z-index` liczbowy, `!important` | kod wyjścia 0 |
| `npm run lint` | usterki niezależne od sposobu ładowania, wypisywanie diagnostyki | 0 błędów |
| `npm run typy` | kontrola typów (`checkJs`) na `zrodlo/` i `testy/` | 0 błędów |
| `npm run ucieczki` | wartości w łańcuchu JS w atrybucie zdarzenia bez ucieczki | 0 |
| `npm run skladnia` | składnia bloków `<script>` wpisanych wprost w powłoki (2 156 wierszy w Hubie) | wszystkie parsują się |
| `npm run kontrast` | axe-core, reguła `color-contrast`, 18 widoków × 2 motywy | 0 węzłów |
| `npm run dostepnosc` | axe-core, pełny zestaw reguł, 18 widoków × 2 motywy | 0 naruszeń |
| `npm run struktura` | `h1`, `main`, punkty orientacyjne, pola bez etykiety, droga Tab | `h1` = 1, `main` = 1 |
| `npm run odmontowanie` | czy drugie przejście po zakładkach dokłada węzły DOM (`K-10`) | 0 (spełnione; pierwszy przebieg dokłada 1 128 — montaż na żądanie) |
| `npm run miara` | długość wiersza tekstu ciągłego oraz liczba bloków obejrzanych w każdym widoku | ≤ 75 znaków, żaden widok nie pusty |
| `npm run zrzuty` | zrzuty 18 widoków w obu motywach + wartości tokenów | do porównania |
| `npm run ladunek` | żądania i bajty przy starcie; adresy pobierane wielokrotnie, osobno z odpowiedzią udaną (koszt realny) i błędną (404 serwera podglądu) | `vault.json` raz — inaczej kod wyjścia 1 |
| `npm run przeladowania` | ile razy `vault.json` idzie po sieci przy powrocie do okna i w cyklu 20 s, przy niezmienionym magazynie (poza baterią, ok. minuty) | dziś pełne pobrania 200; po poprawce walidatora — 304 albo brak żądań (walidator trzeba dodać także w gałęzi `/vault.json` w `serwer_podgladu.py`, bo pomiar biegnie na nim) |
| `npm run pamiec` | czy serwer unieważnia kopię przeglądarki sam (`Last-Modified`, `304`) | 200 → 304 → 200 |
| `npm run responsywnosc` | układ przy 390 / 834 / 1600 px, 6 widoków, cele dotykowe | bez przewijania poziomego |
| `npm run test-wstrzykniecia` | ładunki wrogie przez obie ścieżki renderowania odpowiedzi modelu | 20 przypadków, 0 niepowodzeń |
| `npm run warstwy` | czy każda z trzech powłok wstaje, czym renderuje oraz czy nazwy z granicy modułów istnieją i działają (wywołania próbne) | trzy powłoki bez braków |
| `npm run wzorzec-instrukcji` | pełny tekst instrukcji dla silnika, wszystkie presety × trzy sprawy: `--zapisz` przed zmianą, samo polecenie po niej | „identyczne co do bajtu" albo różnica do przeczytania |
| `npm run kroje` | zawężenie krojów do znaków składanych przez aplikację (sucho, `--zapisz` zapisuje) | pokrycie pełne |
| `npm run buduj` | budowa obu wyników z `zrodlo/` i zapis sumy kontrolnej | `podstawa.js` i `wspolne.js` świeże |
| `npm run budowa` | czy oba wyniki budowy odpowiadają źródłom w `zrodlo/` | zgodne |
| `npm test` | testy jednostkowe modułów, bez przeglądarki | 0 niepowodzeń |
| `npm run moduly` | postęp `FUND-02`: udział modułów, znaczniki `<script>`, odwołania do zgodności | liczby mają maleć |
| `npm run kandydaci` | funkcje w sześciu dużych plikach, które da się wyjąć do `zrodlo/` bez dotykania drzewa dokumentu; pomija funkcje, których nikt nie woła (wzmianka w komentarzu liczy się jednak jak wywołanie) | wykaz do przeczytania |
| `npm run martwe` | funkcje zadeklarowane i nigdy nie wołane; osobno te, których nazwa poza deklaracją pada wyłącznie w wierszach komentarza | wykaz do przeczytania |
| `npm run kontrola` | budowa + testy + typy + ucieczki + tokeny + stylelint + eslint — sekundy | wszystko powyżej |
| `npm run sprawozdanie` | dokument Markdown do czytania w przeglądarce, jeden samodzielny plik | HTML obok źródła |
| `npm run bateria` | cała bateria po kolei, nigdy równolegle — kilkanaście minut | „WSZYSTKO NA MIEJSCU" |

Porównanie wizualne dwóch stanów: `python3 narzedzia/porownaj-zrzuty.py <przed> <po>`.
Sprowadzenie wartości wpisanych wprost do skal: `python3 narzedzia/normalizuj-skale.py`
(przebiegi: `promienie`, `pismo`, `warstwy`, `przejscia`; domyślnie sucho).
Narzędzia serwują katalog roboczy na wolnym porcie i **nie dotykają instancji
produkcyjnej** — dane spraw dociągane są z katalogu roboczego, nie z repozytorium.

## Moduły ES, dwie granice i łańcuch budowy

Katalog `zrodlo/` jest **jedynym** miejscem, w którym wolno je poprawiać.
`assets/zbudowane/podstawa.js` to wynik budowy — plik wytworzony, w repozytorium
tylko dlatego, że aplikacja nie ma kroku wdrożeniowego (serwer oddaje pliki wprost
z katalogu roboczego, a świeży klon ma wystartować bez `npm install`). Po każdej
zmianie w `zrodlo/`:

```
npm run buduj
```

Bramka przed rewizją (`narzedzia/kontrola-budowy.py`) porównuje sumę źródeł
z sumą zapisaną przy ostatniej budowie i zatrzymuje rewizję przy rozjeździe.

- `zrodlo/usterki.js` — dziennik usterek. Bloki `catch`, które dotąd milczały,
  oddają tu wyjątek wraz z miejscem w kodzie; `window.__danacoUsterki()` podaje
  ostatnie 200 wpisów. Uruchamiany jako pierwszy.
- `zrodlo/daty.js` — jedno miejsce na daty. Rozdziela brak daty, datę nieczytelną
  i datę poprawną; `new Date(x).toLocaleDateString()` zwracał napis
  „Invalid Date" bez rzucania wyjątku, więc żaden `catch` tego nie łapał.
- `zrodlo/dane.js` — warstwa dostępu do danych na `window.fetch`: jedno żądanie
  w locie na klucz i krótka pamięć na GET. Znacznik unieważniający (`?v=…`)
  nie wchodzi do klucza; `vault.json` szedł przez to po sieci dwa razy przy
  każdym ładowaniu. Świadome odświeżenie omija pamięć znacznikiem
  `cache: 'reload'` — tak robią odświeżanie cykliczne i `reloadVault`.
  **To jedyna pamięć odczytów w Hubie.** Do 10 września 2026 `hub-core.js`
  zakładał na nią drugą (30 s dla list, 4 s dla `vault.json`), która
  `cache: 'reload'` nie znała; jej okna list przeszły do tablicy `POLITYKA`
  w tym module. Pamięci nie dokłada się w innym pliku — okno dla nowego
  adresu dopisuje się tutaj, z testem. Tu mieszka też **strażnik sesji**
  (dawniej osobna warstwa w `hub-core.js`): pierwsze 401 na adresie danych
  przekierowuje raz do `/login`. Na `window.fetch` są odtąd trzy warstwy —
  pasek postępu (`hub-ux.js`), wyzwalacze przeładowania
  (`hub-autorefresh.js`) i ta.
- `zrodlo/dostepnosc.js` — prymitywy dostępności działające na gotowym drzewie:
  nazwy obszarów przewijalnych, wiązanie etykiet z polami, nazwy pól, nawigacja
  jako jeden przystanek Tab.
- `zrodlo/studio-parser.js` — parser bloków sterujących `[STUDIO-*]`
  w odpowiedzi modelu. Czysta funkcja, bez DOM i bez stanu; woła ją
  `hub-czat.js` przez `window.DanacoStudioParser`.
- `zrodlo/most-parser.js` — parser wywołania silnika `[URUCHOM-SILNIK]`,
  wyjęty z wnętrza `hub-czat.js`. Komplet trzech atrybutów jest wymagany:
  rozpoznany blok stawia Operatorowi kartę potwierdzenia uruchomienia silnika,
  więc znacznik bez atrybutów ma zostać zwykłym tekstem.
- `zrodlo/wejscie-wspolne.js` — **druga granica**: punkt wejścia części
  wspólnej z E-Adminem (oba parsery i moduł dat).
- `zrodlo/trasa.js` — pamięć trasy: po F5 wraca widok, na którym operator
  był, zamiast Pulpitu. Stan czytany z drzewa dokumentu, przechowywany
  w `sessionStorage`; przywracanie czeka w pętli na magazyn i obie funkcje
  nawigacji, więc jest niezależne od kolejności ładowania.
- `zrodlo/skaner-lokalny.js` — most do agenta skanera na komputerze operatora
  (`http://127.0.0.1:7755`). Serwer w chmurze nie ma dostępu do skanera USB,
  więc skanuje agent, a zalogowana przeglądarka wgrywa PDF-y przez
  `/api/skaner/upload`. Moduł jest w całości obsługą niepowodzeń — agenta nie
  ma, skaner milczy, podajnik pusty, część plików nie weszła.
- `zrodlo/zgodnosc.js` — **granica**. Jedyne miejsce, w którym moduł staje się
  nazwą globalną (`window.__danacoUsterka`, `__danacoData`, `__danacoDane`,
  `__skanLokalny`, `__skanAgentStatus`). Parsery mają własną granicę —
  `zrodlo/wejscie-wspolne.js` — bo potrzebuje ich także E-Admin, który tej
  podstawy nie ładuje. Ile odwołań zostało do przepisania, liczy
  `npm run moduly`. Reszta aplikacji to wciąż klasyczne skrypty w jednej przestrzeni globalnej
  i innej drogi jeszcze nie ma. Ten plik ma **ubywać**: gdy ostatni skrypt
  przejdzie na `import`, znika cały.
- `zrodlo/wejscie.js` — punkt wejścia. Kolejność uruchomienia jest istotna
  i opisana w nagłówku pliku.
- `zrodlo/drag.js` + `zrodlo/drag.css` — gesty pulpitu sprawy: przeciągnięcie
  granicy między kolumnami zmienia ich szerokość, przeciągnięcie karty za
  nagłówek zmienia jej miejsce. **Wzór na CSS w skryptach:** arkusz leży
  w osobnym pliku `.css` i wchodzi do modułu jako łańcuch znakowy
  (`import arkusz from './drag.css?inline'`), więc widzi go stylelint.
  W tej bazie jest 175 miejsc z barwą wpisaną wprost w łańcuch w skrypcie —
  ten pierwszy wyjęty od razu pokazał jedną z nich (`rgba(170,135,72,.35)`,
  bez żadnego tokenu za sobą; dziś `var(--dn-uchwyt-kolumny)`).
- `zrodlo/markdown-mini.js` — markdown odpowiedzi silnika do HTML (tabele,
  listy, nagłówki, akapity, pogrubienie, kod w wierszu). **Granica
  bezpieczeństwa:** wejściem jest tekst od modelu, a zamiana na encje idzie
  PRZED nałożeniem pogrubienia i kodu — odwrotna kolejność wpuściłaby
  `**<img onerror=…>**` do dokumentu jako znacznik. Ustalenie `D-09`;
  siedem przypadków testowych na ładunkach wrogich pilnuje, żeby przy
  najbliższej poprawce ta kolejność nie odwróciła się przez nieuwagę.
- `zrodlo/wklejony-html.js` — czyszczenie HTML wklejanego do edytora pism
  (ze strony internetowej i z Worda). **Druga, osobna od modelu droga wejścia
  treści z zewnątrz:** wejściem jest schowek operatora. Atrybuty zdarzeń były
  tu usuwane wyłącznie w zapisie z cudzysłowem podwójnym — `onerror='…'`
  i `onerror=alert(1)` przechodziły nietknięte do `insertHTML`; moduł usuwa
  wszystkie trzy postaci oraz adresy `javascript:`. Filtr na łańcuchu nigdy
  nie będzie kompletny (ładunek pisany encjami przejdzie) — domknięciem jest
  wstawianie przez `DOMParser` zamiast `insertHTML`, zapisane jako osobna praca.
- `zrodlo/kontekst-sprawy.js` — markdown, który idzie do modelu razem
  z instrukcją wywołania agenta silnika: identyfikacja, dokumenty, stan
  faktyczny, zarzuty, dowody, strategia, ryzyka, terminy, zadania,
  orzecznictwo, czynności, pisma, ślad sesji. **To jest dokładnie to, co
  model wie o sprawie** — pole, które z tej funkcji wypadnie, nie zniknie
  z ekranu ani nie zapali się na czerwono, tylko przestanie docierać do
  modelu. Dwanaście przypadków testowych pilnuje, że każda sekcja pojawia
  się, gdy ma dane, i znika, gdy ich nie ma.
- `zrodlo/konfiguracja-silnika.js` — rygor (progi LEX i stylu), reżim
  procesowy, tryb pracy, aktywność i instrukcje agentów. Każde rozstrzygnięcie
  ma trzy piętra: sprawa → `settings.crs` → wartość domyślna; ustawienia
  wchodzą parametrem, więc kolejność pięter jest sprawdzana w Node. Wystawiony
  jako `window.__danacoSilnik` (obiekt przestrzeni nazw modułu, tylko do
  odczytu). Rygor spoza tablicy — także „toString" — spada piętro niżej,
  zamiast wywrócić blok rygoru, który idzie do każdej instrukcji dla silnika.
- `zrodlo/zaleznosci-agentow.js` — kolejność agentów silnika, ich status
  w sprawie, realne pokrycie danych zależności (stempel `completed` pada już
  przy jednej linii treści, więc to za mało) i werdykt bramki audytu
  (`window.__danacoAgenci`). **Werdykt czytany z tekstu:** wzorzec zaliczenia
  szedł przed wzorcem odmowy i łapał podciągi — „nie zaliczono" i „blokada"
  świeciły na zielono. Test pilnuje obu kierunków i wartości faktycznie
  zapisanych dziś w magazynie (`PASS`, `FAIL`, `POMINIETY`, obiekty z `pass`).
  `hub-protokol.js` sięga po oba moduły od razu przy wczytaniu i zatrzymuje
  się z jasnym komunikatem, gdy podstawa nie wstała przed nim.
- `zrodlo/instrukcja-silnika.js` — **pełny tekst instrukcji dla silnika**,
  czyli dokładnie to, co dostaje model przy wywołaniu agenta z Huba
  (dawne `engineCall` z `hub-protokol.js`; `window.__danacoInstrukcja.zloz`).
  Konfiguracja CRS i chwila wygenerowania wchodzą parametrem, więc tekst jest
  sprawdzalny w Node. Przeniesienie potwierdzono wzorcem: pełny tekst
  wszystkich presetów dla trzech spraw zapisany w przeglądarce przed zmianą
  i porównany po niej co do bajtu. Zmiana tekstu instrukcji to zmiana tego,
  co wie model — test pisze się razem z nią.
- `zrodlo/metodologia-agentow.js` — misja, kroki metodologii, wymagane
  wywołania, progi i samokontrola każdego z 19 agentów silnika (dawne
  `AGENT_META`). Wyjęte mechanicznie, bez zmiany znaku treści; dostępne przez
  `window.__danacoInstrukcja.metaAgenta`, bez nowej nazwy na granicy. Treść
  idzie wprost do modelu — poprawkę tekstu poprzedza
  `npm run wzorzec-instrukcji -- --zapisz`.
- `zrodlo/presety-silnika.js` — 19 presetów okna eksportu (dawne `PRESETY`):
  grupa, etykieta, opis, szablon DOCX, wymagane sekcje, nazwa agenta
  i `zadanie(vc, extra, crs)` — treść sekcji „ZADANIE" instrukcji. Wyjęte
  mechanicznie; treść zadań bez zmiany znaku. `prompt` składa nadal
  `hub-protokol.js` (zna ustawienia i chwilę wygenerowania), więc kształt
  `window.__PROTOKOL_PRESETY` jest ten sam. Dostępne przez
  `window.__danacoInstrukcja.PRESETY_SILNIKA`, bez nowej nazwy na granicy.
- `zrodlo/import-pliku.js` — import do edytora pism (dawne
  `edytorKonwertujKlient` z `hub-edytor.js`; `window.__danacoImportPliku`).
  **Trzecia droga treści z zewnątrz** obok odpowiedzi modelu i schowka: plik
  z dysku, pismo zapisane w sprawie, szkic od modelu — wstawiane przez
  `insertHTML`. HTML idzie przez czyszczenie wklejki, w Markdownie encje
  przed formatowaniem (jak w D-09). Encje kanoniczne (`wTekscie`): dawna
  kopia nie zamieniała apostrofu, co w treści elementu wyświetla się tak
  samo — jedyna różnica w bajtach, sprawdzona porównaniem z dawną funkcją.
  W tym samym module i obiekcie: **most Studia** (`tekstNaHtml`,
  `tekstNaHtmlWWierszu`, dawne `_studioTekstNaHtml*`) — tekst od modelu
  wstawiany przez boczny czat do dokumentu albo w miejsce fragmentu. Bez
  żadnego formatowania: znacznik w odpowiedzi modelu ma się wyświetlić.
- `zrodlo/base64.js` — bajty ↔ base64 (pliki wgrywane z edytora, porcjami
  po 32 KiB) i base64url (identyfikatory i wyzwania kluczy dostępu WebAuthn
  na ekranie blokady i w ustawieniach konta); `window.__danacoBase64`. Dwie
  kopie base64url w `hub-lockscreen.js` i `hub-pozostale.js` były
  identyczne co do znaku — obie stały na drodze logowania. Moduł
  sprawdzony względem `Buffer` z Node i porównaniem ze wszystkimi trzema
  dawnymi kopiami na losowych buforach.
- `zrodlo/reanaliza.js` — reanaliza zakresowa (Typ E): przejście stanu po
  zdarzeniu `reanaliza` z serwera, echo lokalne wysyłki i treść paska nad
  czatem (`window.__danacoReanaliza`). **Licznik ZAWRÓĆ** ma trzy źródła
  sprawdzane po kolei — wartość z serwera, jej starsza nazwa, sam sygnał
  decyzji — i trzecie ZAWRÓĆ wzywa decyzję operatora; test pilnuje, że
  serwer podający licznik razem z sygnałem nie podbija go drugi raz. Stan
  jest niezmienny (nowy obiekt na każde zdarzenie). Wstawienie paska,
  arkusz i nasłuch zostają w `hub-protokol.js`; arkusz ma barwy zapasowe
  wpisane wprost i przejdzie do `.css` razem z ich sprowadzeniem do tokenów.
- `zrodlo/wartosci-html.js` — kanoniczna zamiana wartości na bezpieczny
  zapis: `wTekscie` (treść elementu albo wartość atrybutu) i `wLancuchuJs`
  (łańcuch JavaScript wewnątrz atrybutu zdarzenia — najpierw ucieczka
  javascriptowa, potem encje, bo przeglądarka rozkodowuje encje, zanim
  JavaScript zobaczy łańcuch). W części wspólnej, więc działa w obu
  powłokach (`window.__danacoWTekscie`, `window.__danacoWLancuchuJs`);
  z niego korzystają osłony `jsA` w plikach warstwy klasycznej.
- `zrodlo/dyktowanie.js` — fraza z rozpoznawania mowy na zdanie
  (`window.__danacoPrzetworzFraze`): wtrącenia usuwane po granicach słów,
  dłuższe przed krótszymi, ciąg przecinków po usuniętym wtrąceniu zbijany
  do jednego, znak końca wybierany po pierwszym słowie (pytajnik dla „czy",
  „kiedy", „jak"…). Ustawienia wchodzą parametrem.
- `zrodlo/streszczenia.js` — streszczenia dokumentów z warstwy skanowania:
  markdown na HTML podglądu albo na czysty tekst wiersza listy
  (`window.danacoSumMdToHtml`, `window.danacoSumStripMd`).
- `zrodlo/globalne.d.ts` — **spis granicy sprawdzany maszynowo**. Nie wykonuje
  się; opisuje, co moduły wystawiają na `window` i czego z `window` jeszcze
  potrzebują od warstwy klasycznej. Druga z tych sekcji jest właściwym długiem
  paczki: każdy wpis to zależność modułu od kodu, który modułem nie jest.
  Wpis znika stąd wtedy, gdy nikt już nie sięga po daną nazwę przez `window`.

Wynik budowy jest klasycznym skryptem (IIFE), nie modułem: `<script type="module">`
jest odroczony i wykonałby się po wszystkich skryptach powłoki, a te wołają nazwy
z podstawy w trakcie własnego wykonania.

Wynik jest zminifikowany, a obok leży mapa źródeł (`*.js.map`, z treścią źródeł
w środku): narzędzia deweloperskie przeglądarki pokazują moduły z `zrodlo/`,
nie jeden wiersz skompresowanego kodu. Nagłówek „PLIK WYTWORZONY” dokłada
wiersze przed kodem, więc `vite.pomocnicze.js` przesuwa mapę o tyle samo —
bez tego każde miejsce w źródle wskazywałoby wiersz obok. Minifikacja zmniejsza
plik na dysku (50 → 31 KiB), ale po sieci niewiele: serwer i tak kompresuje.

### Kontrola typów

```
npm run typy
```

`tsconfig.json` ustawia `checkJs` i `noEmit`: sprawdzany jest zwykły JavaScript,
nic się nie wytwarza, języka nie zmieniamy. Zakres to `zrodlo/` i `testy/` —
klasyczne skrypty dzielą jedną przestrzeń globalną i puszczenie na nie kontroli
typów dałoby tysiące zgłoszeń o nazwach, których TypeScript nie ma jak znaleźć.
Zakres rośnie razem z migracją, tak samo jak `no-undef` w ESLint.

`strict: false` jest świadome: cel to literówka w nazwie pola, wywołanie
z niewłaściwą liczbą argumentów i wartość, która może być `null` — a nie
przepisanie bazy na typy jawne.

### Testy

```
npm test
```

`testy/` to jedyne miejsce w tej bazie, gdzie zachowanie jest sprawdzane bez
uruchamiania aplikacji — daty, dostęp do danych, dwa parsery, pamięć trasy
i klient skanera; sekundy, bez przeglądarki. Bramka przed rewizją uruchamia je przy każdej rewizji.
Test pisze się razem z modułem: kod, który wchodzi do `zrodlo/`, ma zapis
sprawdzalny w Node i nie ma powodu, żeby zostawał bez testu.

Dwa ustalenia wzięły się właśnie z tych testów, nie z przeglądarki:
`new Date(2026, 12, 45)` zwraca 14 lutego 2027 zamiast odmówić (data niemożliwa
przewijała się w wiarygodną i nieprawdziwą), a pamięć odczytów podstawy nie była
unieważniana po zapisie, bo `hub-core.js` czyścił wyłącznie własną — odczyt tuż
po zapisie mógł wrócić ze stanu sprzed zapisu.

## Pochodzenie i zakres adaptacji
To środowisko jest adaptacją zatwierdzonej przez Operatora aplikacji Hub
z poprzedniej edycji. W adaptacji:
- usunięto dane klientów i sekrety (vault, biblioteka, konta poczty, logi,
  klucze) — objęte `.gitignore`; nie należą do repozytorium,
- ścieżki systemowe wyłącznie ze zmiennych środowiskowych (bez zaszytych
  `/srv/danaco/app|mcp`),
- most z silnikiem pojednany z warstwą integracji `hub/integracja/`
  (jeden kanał skrzynki zleceń).

## Most z systemem (jeden kanał)
Operator składa zlecenia w aplikacji Hub → katalog skrzynki zleceń
(`DANACO_HUB_ZLECENIA`, domyślnie `/danaco-server/danaco-projects/danaco-pilot/environments/production/current/services/pilot/hub/zlecenia`). Obserwator
`hub/integracja/obserwator_zlecen.py` (usługa `danaco-hub-obserwator`)
uruchamia bezokienkowo Claude Code (`claude -p`, autoryzacja subskrypcją,
bez klucza API) na module umiejętności `most-hub`, po czym odkłada wynik do
skrzynki wyników (`DANACO_HUB_WYNIKI`, domyślnie `/danaco-server/danaco-projects/danaco-pilot/environments/production/current/services/pilot/hub/wyniki`).
Odbicie stanu spraw do magazynu Hub: `hub/integracja/odbicie_stanu.py`.
Stan sprawy — jedyne źródło prawdy — w repertorium serwera MCP
(`/danaco-server/danaco-projects/danaco-akta/environments/production/data/akta/cases/*/pliki-rej/`).

## Zmienne środowiskowe (plik `/danaco-server/danaco-projects/danaco-pilot/environments/production/current/services/pilot/hub/.env`, poza repozytorium)
- `DANACO_REPERTORIUM` — repertorium akt (jedno źródło prawdy),
- `DANACO_HUB_ZLECENIA` / `DANACO_HUB_WYNIKI` — skrzynki zleceń i wyników,
- `DANACO_MCP_INBOX` / `DANACO_MCP_OUTBOX` — wskazane na te same skrzynki
  (jeden kanał backendu i obserwatora),
- `DANACO_HUB_MAGAZYN` — magazyn spraw aplikacji Hub,
- `DANACO_SERWER_SZABLONY` — katalog szablonów pisma serwera MCP,
- `DANACO_SPRAWY_DIR` — folder spraw skanowany przy starcie serwera.

## Co wchodzi do repozytorium, a co nie
Repozytorium obejmuje **kod aplikacji i system projektowy**: wszystkie skrypty
warstwy Hub i E-Admin, moduły serwera, testy, `assets/tokens.css`,
`assets/mostek-tokeny.css`, `assets/fonts/`, `assets/pilot/` (arkusze, ikony,
marka, kroje E-Admina) oraz `vendor/`. Bez katalogu `assets/` świeży klon nie
odtwarzał ani palety, ani krojów pisma, ani warstwy stylów E-Admina.

Poza repozytorium zostają: sekrety (`.env`, `settings.json`, `vault.json`,
konta poczty), dane runtime (`sprawy/`, `_lex/`, `_biblioteka/`, `_tablice/`,
`_skaner_repo/`), logi oraz katalog `_backups/`.

`_backups/` jest katalogiem **runtime**, nie archiwum: serwer tworzy go przy
starcie (`serwer_hub.py:275`) i zapisuje tam kopie `vault.json`, `settings.json`,
konfiguracji, szablonów i usuwanych spraw — z tego katalogu czyta interfejs
przywracania. Migawki kodu sprzed wprowadzenia repozytorium wyprowadzono do
`../_backups_archiwum/przed-git-2026-09-09/`; historia kodu żyje odtąd w Gicie.

## Zasady
- Sekrety wyłącznie w `/danaco-server/danaco-projects/danaco-pilot/environments/production/current/services/pilot/hub/.env` (token, hasło operatora, konta
  poczty) — nigdy w kodzie ani w repozytorium.
- Dane runtime (magazyn spraw, biblioteka, skany, logi) poza repozytorium.
- Adres endpointów bierze się z pochodzenia dokumentu (`location.origin`).
  Zaszyty numer portu kierował instancję uruchomioną na innym porcie do
  instancji produkcyjnej (ustalenie `I-15`).
- **Bez ręcznych znaczników wersji (`?v=…`) w powłokach.** Serwer wysyła dla
  plików statycznych `Last-Modified` i `Cache-Control: no-cache`, a przy
  niezmienionym pliku odpowiada `304` — zmiana pliku na dysku unieważnia kopię
  przeglądarki sama. Ręczny znacznik nic nie dodawał, a psuł klucz w warstwie
  dostępu do danych (`vault.json` i `vault.json?v=…` to dwa różne klucze).
  Pilnują tego `npm run pamiec` i `npm run moduly`.
- Bliźniaki `*.inline.js` (zrzuty bloku skryptowego powłoki) usunięto —
  nie były ładowane przez nic.

## Audyt frontendu 2026-09-09 i jego wykonanie

| Dokument | Zawiera |
|---|---|
| `../_audyt_higiena_raporty/audyt-frontendu-2026-09-09.md` | 46 ustaleń, rozpoznanie rynkowe, plan na 14 paczek |
| `../_audyt_higiena_raporty/CZYTAJ-audyt-2026-09-09.md` | przewodnik po komplecie audytu |
| `../_audyt_higiena_raporty/WYKONANIE-2026-09-09.md` | sprawozdanie z pierwszego odcinka: `FUND-01` i pięć paczek towarzyszących |
| `../_audyt_higiena_raporty/FUND-02-2026-09-09.md` | sprawozdanie z drugiego odcinka: łańcuch budowy, moduły ES, kontrola typów, testy, osiem usterek znalezionych przy migracji, od czego zaczyna kolejna sesja |

Katalog `_audyt_higiena_raporty/` jest poza repozytorium (18 MB materiału
dowodowego); dokumenty żyją obok kodu, nie w jego historii.
