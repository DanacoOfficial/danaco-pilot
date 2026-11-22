---
name: stan-przebudowy
description: Stan przebudowy modułu Danaco Pilot — co gotowe, co nie
product: Danaco Hub / moduł Danaco Pilot
version: 0.1.0
date: 2026-09-04
mark: przebudowa
---
<!-- Copyright (c) 2026 Danaco Official | Danaco Holding Group Sp. z o.o. All rights reserved. -->
<!-- Use is subject to license terms: see the LICENSE file or https://www.danaco-group.pl -->
<!-- https://github.com/DanacoOfficial | support@danaco-group.pl -->

# Stan przebudowy — uczciwy bilans

## Co powstało

Moduł wyciągnięty poza produkt do `/danaco-server/danaco-projects/danaco-pilot/skrypty-audytu/`:
`zrodlo-oryginal/` (127 plików, 1,9 MB, kopia odniesienia) i `przebudowa-modulu/` (przebudowa).

| Miara | Produkcja | Nowy moduł |
|---|---|---|
| wiersze warstwy przedniej | 6 410 | **2 784** |
| miejsca, w których leży wygląd | 4 | **1** |
| reguły CSS modułu | 645 | **97** |
| własne komponenty | 231 klas `ea-*` | **1** (`dp-wypowiedz`) |
| kontrolki z ramką w kompozytorze | 50 z 72 | **2 z 20** |
| pliki kontrolne | 0 | **20 + wspólny uruchamiacz** |

Liczby są z 04.09, godz. 17:00. Pierwsza wersja szkieletu miała 615 wierszy;
przyrost to funkcje, nie rozrost wyglądu — reguł CSS przybyło 70 przy jednym
własnym komponencie i dwudziestu kontrolach.

Zasada, na której to stoi: **nic nie powstaje z głowy.** Każda część składa się
z gotowych komponentów `dp-*`; mapowanie potrzeb na elementy jest w
`dokumentacja/mapowanie-komponentow.md` i wykazało **zero braków pokrycia**
w warstwie wyglądu.

Struktura zachowania: `api.js` (jedyne miejsce rozmawiające z zapleczem),
`stan.js` (jedno źródło prawdy — dwa kompozytory nie mogą się rozjechać),
`elementy.js` (wytwórnie z gotowych komponentów), `kompozytor.js` (**jedna
definicja, dwa wystąpienia** — koniec asymetrii 7 kontra 2 narzędzia),
`karty.js`, `strumien.js`, `start.js` (samo spięcie).

## Braki wymagające zbudowania

1. **Ikona mowy** — w `assets/pilot/ikony/` (44 ikony) nie ma mikrofonu.
   Narzędzie mowy jest chwilowo pominięte; **nie wstawiono znaku zastępczego**,
   żeby brak był widoczny, a nie zamaskowany.

## Czego NIE ma — to nie jest gotowy produkt

Powstała poprawna **warstwa przednia i szkielet zachowania**, nie zamiennik
produkcji. Nie działa jeszcze:

- menu chipów (środowisko, katalog, uprawnienia) — chipy są, wybór nie;
- panele Sesje / Pliki / Zadania / Ustawienia — przyciski są, treści nie;
- otwieranie drugiego czatu — panel i drugi kompozytor działają, brakuje
  ścieżki wyboru karty;
- Tablice, skille, biblioteka, pamięć, mowa, terminal — 14 z 21 modułów
  oryginału nie ma odpowiednika;
- integracja z API sprawdzona wyłącznie na kształcie wywołań, **nie na żywym
  zapleczu** — podgląd stoi na serwerze statycznym `127.0.0.1:8611`.

## Wady znane, niepoprawione

1. **Przepełnienie 14 px przy 390 px** — pasek górny nadal odrobinę rozpycha stronę.
2. **Jedno żądanie 404** w podglądzie (brak `favicon.ico` w katalogu roboczym).
3. **Pole wpisu ma 13 px** — wartość z komponentu `dp-pole`. Zgodnie z regułą
   nie nadpisuję jej w module; jeśli ma być 15 px, zmiana należy do
   `komponenty.css`, czyli do systemu, a nie do modułu.

## Wady wprowadzone i naprawione w trakcie

- Ikony wstawione jako znaki Unicode (`+ ⎘ ⌸ 🎙`) mimo 44 gotowych plików SVG —
  złamanie reguły „nic z głowy", poprawione na `assets/pilot/ikony/*.svg`.
- `display` z reguły układu bił atrybut `hidden`, więc ukryty panel drugiego
  czatu był widoczny.
- Pierwsza próba wyśrodkowania (`grid-template-rows: 1fr auto`) zepchnęła blok
  w dół zamiast wyśrodkować — zostawiała 400 px pustki nad nim.
- Plakietka pokazywała „KOSZT NIEDOSTĘPNY", czyli komunikat o własnej awarii
  jako ozdobę paska; teraz przy braku danych znika.

## Brama kontrolna zamiast oglądania zrzutów

`sprawdz.py` — osiem warunków sprawdzanych na czterech szerokościach
(390, 768, 1024, 1440), kod wyjścia 1 przy naruszeniu, nadaje się do
pre-commit i CI:

1. strona nie przewija się w poziomie,
2. obszary powłoki nie zachodzą na siebie,
3. nic nie wychodzi poza pasek o stałej wysokości,
4. każda kontrolka ma opis dostępności,
5. żadna kontrolka nie jest niewidoczna (brak treści i brak tła),
6. cele klikalne mają co najmniej 24 px,
7. moduł nie wprowadza własnych klas poza `dp-` / `pilot-` / `jest-`,
8. rozmiary pisma pochodzą wyłącznie ze skali żetonów.

**Stan: BRAMA OTWARTA — 0 naruszeń na wszystkich czterech szerokościach.**

Powód powstania: praca pętlą „zmiana → zrzut → znajdź wadę na oko → łata"
znajduje jedną wadę na jeden zrzut i nie chroni przed nawrotem. Brama zamienia
oglądanie na warunek, który albo jest spełniony, albo nie.

## Dwie pomyłki wykryte przez pomiar, nie przez oglądanie

1. **Ikony przez `<img>`.** System stylizuje je regułą
   `.dp-ikona svg { stroke: currentColor }`, czyli oczekuje SVG **w treści
   strony**. Obrazek nie dziedziczy koloru kontrolki ani nie reaguje na jej
   stan. Poprawione: `ikony.js` pobiera plik raz i wstawia go w treść.
2. **Fałszywy trop z krojami.** `Outfit 500 unloaded` wyglądało na brak
   wczytania. To nie jest wada: deklaracje mają `unicode-range`, więc odmiana
   dla znaków rozszerzonych wczytuje się dopiero, gdy pojawi się taki znak.
   Nagłówki używają wagi 600, która jest `loaded`. Zarzut odwołany.

## Nierozstrzygnięte — wymaga decyzji o systemie, nie o module

Pole wpisu ma obrys `rgb(107,143,150)` (żeton `--dp-obrys-kontrolki`), a karta
wokół `rgb(214,223,225)` (`--dp-obrys`). Pole jest wyraźnie ciemniejsze niż
wszystko dookoła — stąd wrażenie „ramki w ramce". Zgodnie z regułą „nic
z głowy" **nie nadpisuję tego w module**: albo tak ma być, albo poprawka należy
do `komponenty.css`, czyli do systemu.

## Podwójny czat — działa i jest symetryczny

Otwierany przyciskiem w pasku; gdy nie ma drugiej karty, menu mówi o tym wprost
zamiast otwierać pusty panel. Pomiar przy dwóch otwartych kolumnach:

| Miara | Produkcja | Nowy moduł |
|---|---|---|
| narzędzia w kompozytorze głównym / wtórnym | 7 / 2 | **3 / 3** |
| różnica górnych krawędzi kompozytorów | 19 px | **0 px** |
| rozmieszczenie pustego stanu | góra / dół | **jednakowe** |

Symetria nie bierze się z pilnowania dwóch plików, tylko stąd, że kompozytor
ma **jedną definicję i dwa wystąpienia**.

## Dwie pomyłki wykryte przez bramę, nie przez oglądanie

1. **`dp-panel-boczny` użyty do kolumny rozmowy.** To komponent nawigacji
   bocznej z własnym dopełnieniem — jego 16 px podnosiło prawy kompozytor
   ponad lewy. Kolumna rozmowy nie jest nawigacją; odgraniczenie daje obrys
   z arkusza modułu.
2. **Reguła bramy, która nigdy się nie wykonywała.** Warunki dotyczące dwóch
   kolumn nie miały szans zadziałać, bo brama sprawdzała stronę z jedną kartą.
   Reguła, która nie może się wykonać, jest gorsza niż jej brak — daje
   złudzenie kontroli. Brama sama doprowadza teraz stronę do stanu dwóch
   kolumn, a warunek wspólnej linii dolnej stosuje się **tylko wtedy, gdy
   kolumny stoją obok siebie** (poniżej 900 px idą jedna pod drugą).

## Stan bram

| Brama | Zakres | Wynik |
|---|---|---|
| `sprawdz.py` | 11 warunków × 4 szerokości, jedna i dwie kolumny | **0 naruszeń** |
| `proba-zachowania-modulu.py` | 7 prób zachowania | **0 naruszeń** |

`proba-zachowania-modulu.py` sprawdza: otwieranie i zamykanie menu chipa, brak martwych nasłuchów
po dziesięciu otwarciach, wzrost pola z treścią, dodanie i zamknięcie karty
oraz to, że brak zaplecza kończy się komunikatem, a nie milczeniem.

## Moduł działa na ŻYWYM zapleczu

`posrednik.py` serwuje przebudowany moduł i przekazuje `/api/eadmin/*` do
działającego Huba (`127.0.0.1:18765`), dołączając token usługowy. Hub nie wie
o istnieniu tego katalogu — **produkcja pozostaje nietknięta**.

Potwierdzone na żywo: menu środowisk wypełnia się rzeczywistymi wpisami
(danaco-system, danaco-data, danaco-web, Mój komputer, dwa pody GPU), wybór
zmienia chip, plakietka pokazuje rzeczywisty koszt dnia.

### Trzy wady, które ujawniły się DOPIERO na żywym zapleczu

1. **Zgadnięty kształt odpowiedzi.** Zaplecze pakuje dane w kopertę
   `{ok, srodowiska: […]}`, a `/zuzycie` zwraca `dzis` jako **obiekt**
   `{koszt_usd, tury, biegi}`. Moje zgadywanie dawało puste menu **bez żadnego
   błędu** i plakietkę „[object Object]". Rozpakowywanie koperty należy teraz
   do `api.js` — reszta modułu nigdy nie zgaduje kształtu.
2. **Plakietka kosztu rozpychała pasek.** Widoczna dopiero z danymi, ma 135 px
   i przy 390 px nie mieściła się. Informacja pomocnicza ustępuje działaniom.
3. **`dp-zbitka` zawija się w standardzie**, a wewnątrz paska o stałej
   wysokości drugi rząd wychodzi poza pasek i zachodzi na zakładki.
   Do tego pełna nawigacja nie mieści się już przy 1024 px — próg jej zwijania
   przeniesiony z 900 na 1100 px.

### Sprostowanie: 13 px w polu wpisu to nie wada

`/api/eadmin/ustawienia` zwraca `"rozmiar_czcionki": 13` — to **ustawienie
Operatora**, nie przeoczenie systemu projektowego. Punkt wykreślony z listy
wad; wcześniejszy zapis w tej sprawie był błędny.

### Stan bram po integracji

| Brama | Serwer statyczny | Żywe zaplecze |
|---|---|---|
| `sprawdz.py` (11 warunków × 4 szerokości × 2 układy) | 0 naruszeń | **0 naruszeń** |
| `proba-zachowania-modulu.py` (8 prób zachowania) | 0 naruszeń | **0 naruszeń** |

## Panele Sesje / Zadania / Ustawienia / Pliki — działają na żywych danych

Jedna definicja obsługuje wszystkie cztery; różnią się źródłem i postacią.
Pomiar na żywym zapleczu: **19 sesji**, **100 biegów**, **6 ustawień**.
Panel Plików mówi wprost „Wskaż sesję, żeby zobaczyć jej pliki" — bo zaplecze
wymaga parametru `sesja` — zamiast pokazywać pustą listę.

### Trzy pomyłki: komponent brany po nazwie, nie po budowie

1. **`dp-lista-opisowa` to siatka `<dl>` z `dt`/`dd`**, nie lista wierszy.
   Wstawione tam `<div>`-y rozciągnęły się na 220 px każdy — z dziewiętnastu
   sesji widać było trzy. Teraz: ustawienia (pary hasło–wartość) używają jej
   poprawnie z `<dl>`, a sesje i zadania to `dp-karta--klikalna` w `dp-stos`.
   Wysokość pozycji: **95 px**, cała lista przewijalna.
2. **`dp-modal` ma już `max-height: 85dvh` i przewijanie** — dokładałem obejścia
   do czegoś, co komponent robi sam.
3. **Istnieje `dp-modal__naglowek`**, a użyłem `dp-pasek`, czyli komponentu
   paska aplikacji.

Wspólny mianownik: sięgałem po komponent po nazwie, bez sprawdzenia, z czego
jest zbudowany i do czego służy. Sprawdzenie definicji w `komponenty.css`
zajmuje jedno polecenie.

### Uwaga o próbach

Po przebudowie paneli próba pokazała „0 pozycji" we wszystkich czterech —
to była **wada samej próby**, która szukała starych klas, nie wada kodu.
Test, który nie nadąża za strukturą, zgłasza fałszywy alarm; test dostosowany.

## Tablice — trzecia kolumna

„Wymiana" (pytania i potrzeby Pilota) oraz „Kolejka" (plan zadań) rozmowy,
pobierane z `/api/eadmin/tablice?id_rozmowy=…`. Układ rozszerza się sam:
jedna kolumna → dwie (drugi czat albo tablice) → trzy (oba naraz,
`544 + 544 + 352 px`, zero przepełnienia).

**Puste sekcje nie są rysowane.** Gdy obie tablice są puste, panel pokazuje
jeden krótki komunikat zamiast dwóch pojemników ogłaszających własną pustkę —
to ta sama wada, którą Operator wytknął w module produkcyjnym (panel Tablic
zajmował tam 700 px, żeby wyświetlić dwa napisy „brak").

### Wada wykryta pomiarem: kolejność śladów siatki

Kolumna Tablic dostawała ślady wierszy z reguły ogólnej `.pilot-kolumna`
(`minmax(0,1fr) auto` — treść na dole, bo tam należy kompozytor), bo reguła
szczegółowa miała **tę samą swoistość i stała wyżej w arkuszu**. Skutek:
nagłówek zabierał cały wolny wiersz, a treść zaczynała się na **683 px**
zamiast tuż pod nagłówkiem. Naprawione dwiema klasami na tym samym elemencie
(`.pilot-kolumna.pilot-tablice`); treść zaczyna się teraz na **159 px**.

Tego nie widać w liczbach przepełnienia ani zachodzenia obszarów, więc doszedł
warunek bramy: **kolumna bez kompozytora trzyma treść przy górnej krawędzi**.
Brama otwiera teraz także Tablice — inaczej ta reguła nigdy by się nie wykonała
(ten sam błąd, co przy regułach dwóch kolumn).

**Brama: 12 warunków × 4 szerokości × układy jedno-, dwu- i trójkolumnowe —
0 naruszeń.**

## „+" — dołączanie do rozmowy

Menu dwupoziomowe zasilane z zaplecza: **Skille** (`/skille-wykaz` — 10 pozycji
na żywo), **Narzędzia (konektory)** (`/konektory-wykaz` — pusty) i **Skrypty
z biblioteki** (`/biblioteka` — pusta). Puste wykazy są pokazywane jako puste,
a nie ukrywane: Operator ma widzieć, że skille są, a konektorów nie ma.

Wybór trafia do stanu rozmowy i **do treści wysyłki** (`skille`, `konektory`,
`skrypty`), a na rogu przycisku pojawia się licznik; `title` wymienia dołączone
pozycje. Ponowny wybór tej samej pozycji nie podbija licznika.

### Wada: plakietka wewnątrz przycisku o stałej szerokości

`dp-przycisk--ikona` ma szerokość równą wysokości, więc plakietka wstawiona
jako dziecko **rozpychała przycisk i zniekształcała ikonę** — znak „+"
renderował się jako obcięty. Licznik leży teraz na rogu, w osobnym gnieździe
pozycjonującym.

### Trzeci raz ta sama pułapka w próbach

Po przeniesieniu plakietki poza przycisk próba zgłosiła `licznik: None` —
i znowu był to **stary selektor w teście**, nie wada kodu (`title` pokazywał
poprawne „Dołączone (1)"). Test związany ze strukturą łamie się przy każdej
zmianie struktury; warto wiązać go ze **znaczeniem** (opis dostępności, treść),
a nie z drzewem klas.

## Wysyłka i strumień odpowiedzi

Sprawdzone **bez uruchamiania modelu**: żądanie do `/api/eadmin/czat` jest
przechwytywane, a strumień podmieniany na sztuczny (`proba-strumienia.py`).
Bieg modelu wymaga zgody Operatora, więc trasowanie sprawdzamy tak, jak
w module produkcyjnym (§20 przekazania).

Potwierdzone: żądanie niesie komplet pól (`rozmowa`, `tresc`, `katalog`,
`srodowisko`, `uprawnienia`, `skille`, `konektory`, `skrypty`, `doKolejki`),
wiadomość Operatora pojawia się od razu, części odpowiedzi składają się
w jedną wypowiedź, pole jest czyszczone, powitanie znika.

### Wada: nasłuchiwanie tylko zdarzeń bez nazwy

Zaplecze wysyła **nazwane zdarzenia SSE**: `init`, `text`, `myslenie`,
`narzedzie`, `wynik_narzedzia`, `koniec`. `onmessage` łapie wyłącznie
zdarzenia **bez nazwy**, więc moja pierwsza wersja nie zobaczyłaby ani jednego
znaku odpowiedzi z prawdziwego biegu. Teraz nasłuch jest zakładany osobno na
każdą nazwę.

### Wada: normalny koniec zgłaszany jako awaria

Po zdarzeniu `koniec` przeglądarka zamyka `EventSource`, co wywołuje `onerror`.
Pierwsza wersja pokazywała wtedy „Utracono połączenie ze strumieniem" — czyli
**straszyła Operatora komunikatem o awarii po każdej poprawnie zakończonej
odpowiedzi**. Teraz `koniec` domyka wypowiedź i zamyka źródło, a błąd zgłaszany
jest tylko przy zamknięciu bez tego zdarzenia.

`myslenie`, `narzedzie` i `wynik_narzedzia` są **świadomie pomijane** —
miejsce na nie jest, ale moduł nie udaje, że je pokazuje.

### Wada wprowadzona przy tej zmianie

Podmiana funkcji przez cięcie tekstu do pierwszego `};` zostawiła **ogon starej
wersji** i strona przestała się budować. Wykryte natychmiast, bo próba nie
znalazła pola wpisu. Wniosek: przy podmianie całych funkcji ciąć po jawnym
znaczniku końca, nie po pierwszym pasującym nawiasie.

## Model, wysiłek i zatrzymanie biegu

**Bieg dało się uruchomić, ale nie zatrzymać** — brakowało „Stop". Teraz:
przycisk pojawia się wyłącznie w trakcie biegu, a wysyłka i „Do kolejki" są
wtedy zablokowane, żeby nie dało się wysłać drugiego polecenia do zajętej
karty. Przycisk, który nic nie robi, jest gorszy niż jego brak.

Doszły chipy **modelu** i **wysiłku**. Żadna z list nie jest wpisana w moduł:
modele pochodzą z `/ustawienia` (`haiku, sonnet, opus, claude-opus-5, fable`),
a poziomy wysiłku ze zgodności programu `claude` w `/status`
(`low, medium, high, xhigh, max`).

### Wada: dopisek trafił do złej funkcji

Podmiana po fragmencie `odswiezLicznik();` trafiła w **pierwsze** z dwóch
wystąpień — czyli do `dodajDoRozmowy()` zamiast do `odswiez()`. Skutkiem był
przycisk „Stop", który nie pojawiał się mimo poprawnego stanu `biegnie: true`.
Wykryte próbą, która sprawdza stan **i** widok naraz: stan był dobry, widok nie.

**Wniosek do dyscypliny zmian:** przy podmianie po fragmencie tekstu zawsze
sprawdzać liczbę wystąpień. `assert s.count(wzorzec) == 1` łapie to od razu;
tu użyłem podmiany bez tego sprawdzenia.

### Wgląd w stan dla prób

`window.__stanPilota` — tylko do odczytu, przez `Object.defineProperty` bez
możliwości podmiany. Bez tego próba widzi wyłącznie widok i nie umie
rozstrzygnąć, czy wada jest w stanie, czy w rysowaniu.

## Trwałość kart i licznik kolejki

**Odświeżenie strony gubiło wszystko.** Teraz karty, ich ustawienia
(środowisko, katalog, uprawnienia, model, wysiłek, dołączone skille) i to,
która karta jest aktywna, przeżywają `F5`. Sprawdzone: dwie karty i wybrane
środowisko wracają bez zmian.

**Świadomie NIE zapisujemy treści rozmów.** Ta pochodzi z zaplecza; dwie kopie
tej samej rozmowy rozjechałyby się przy pierwszej rozbieżności. Brak magazynu
(tryb prywatny, wyczyszczone dane) jest traktowany jako normalny stan —
moduł działa tak samo, tylko bez pamiętania.

**Licznik kolejki** w pasku czyta tablicę „kolejka" tej rozmowy, a nie własny
licznik: dwa liczniki tej samej rzeczy rozjeżdżają się przy pierwszej
rozbieżności. Zadanie oddane „Do kolejki" nie ustawia stanu `biegnie` — nie
biegnie teraz, tylko czeka.

## Komplet kontroli po tym etapie

| Kontrola | Zakres | Wynik |
|---|---|---|
| `sprawdz.py` | 12 warunków × 4 szerokości × 3 układy | **0 naruszeń** |
| `proba-zachowania-modulu.py` | 8 prób zachowania | **0 naruszeń** |
| `proba-strumienia.py` | wysyłka + składanie odpowiedzi, bez kosztu tury | **udana** |
| `proba-stop.py` | zatrzymanie biegu, blokada wysyłki w trakcie | **udana** |
| `proba-trwalosci.py` | karty i ustawienia po `F5` | **udana** |
| `proba-dolaczania.py` | menu „+", licznik, brak duplikatów | **udana** |
| `proba-paneli.py` | cztery panele na żywych danych | **udana** |

## Motyw ciemny, kontrast i klawiatura

| Sprawdzenie | Wynik |
|---|---|
| motyw ciemny — tekst poniżej progu WCAG AA | **0** |
| motyw jasny — tekst poniżej progu WCAG AA | **0** |
| kontrolki nieosiągalne z klawiatury | **0** |
| kolejność `Tab` | 21 kontrolek, logiczna od paska do „Wyślij" |

### Wada: aktywna zakładka renderowała się jak nieaktywna

Ustawiałem wyłącznie `aria-selected`, a komponent zakładek rozpoznaje bieżącą
pozycję **po klasie `jest-biezaca`**. Bez niej aktywna karta była przygaszona
(`--dp-tekst-3`, kontrast **3,3** przy wymaganych 4,5) i bez podkreślenia
akcentem — czyli nie dało się poznać, która karta jest otwarta, a czytnik
ekranu mówił co innego niż ekran. Po poprawce: 0 naruszeń kontrastu.

Wniosek ogólny: **atrybut dostępności nie zastępuje stanu wizualnego.**
Komponent, który ma klasę stanu, musi ją dostać — inaczej powstaje rozjazd
między tym, co widzi Operator, a tym, co słyszy czytnik.

### Obserwacja o systemie, nie o module

Nieaktywne zakładki używają `--dp-tekst-3` i mają kontrast **3,3** — poniżej
progu AA dla tekstu 13 px. To celowe przygaszenie w systemie projektowym;
moduł tego **nie nadpisuje**, ale warto to rozstrzygnąć na poziomie
`komponenty.css`. Dopisane do `dokumentacja/braki-systemu.md`.

## Wczytywanie zapisu sesji

Kliknięcie sesji w panelu otwiera ją jako **nową zakładkę z wczytanym zapisem**
(`/transkrypt/<sesja>`). Sprawdzone na żywej sesji z 30.07: **200 zdarzeń**,
podział na 68 wypowiedzi Pilota, 67 wyników narzędzi i 65 tekstów bez
ustalonego autora. Karty w panelach są teraz dostępne z klawiatury
(`role="button"`, Enter i spacja) — karta, w którą można kliknąć, musi coś
robić, inaczej wygląda jak działanie, a jest ozdobą.

### BRAK ZAPLECZA: zapis nie zwraca roli

`_zdarzenie_transkryptu()` w `hub_eadmin.py` dostaje `typ_rekordu`
(`assistant` / `user`), ale **nie umieszcza go w zwracanym zdarzeniu**.
Front nie ma więc jak ustalić, czy tekst napisał Operator, czy Pilot.

**Nie zgadujemy po kolejności.** Wypowiedzi tekstowe dostają autora
„nieznany" i są rysowane **bez podpisu** — brak podpisu jest uczciwszy niż
podpis losowy. Zdarzenia jednoznaczne są oznaczane: `thinking` i `tool_use`
to Pilot, `tool_result` to wynik narzędzia.

**Poprawka należy do zaplecza:** wystarczy dołożyć `typ_rekordu` (albo pole
`rola`) do zwracanego zdarzenia. Do czasu tej zmiany 65 ze 200 wypowiedzi
pozostaje bez podpisu. Zgłoszone w `dokumentacja/braki-systemu.md`.

## Wygląd kompozytora — „okno w oknie" i detale

**Zdjęta zagnieżdżona ramka.** Kompozytor był `dp-karta` z własnym obrysem,
a w niej pole z **drugim, ciemniejszym** obrysem — trzy zagnieżdżone kadry.
Teraz granicą jest samo pole; chipy i narzędzia trzymają się odstępem.
Kontrolek z ramką w kompozytorze: **50 → 2** (pole i „Do kolejki").

**Chipy ucichły.** Ustawienia nie są treścią, więc nie mają obrysu ani tła
do najechania — mocny pozostaje wyłącznie przycisk wysyłki.

**Szerokość rozmowy.** Wiersz ciągnący się przez 1400 px jest nieczytelny —
oko gubi początek następnego wiersza. Rozmowa i kompozytor dostały miarę
46 rem (~75 znaków) i są wyśrodkowane w kolumnie.

**Wyniki narzędzi przestały udawać prozę.** Wywołanie i wynik mają własną
powierzchnię, krój o stałej szerokości i podpis; treść dłuższa niż 400 znaków
jest zwinięta, a pełne wywołanie JSON — schowane pod „pełne wywołanie".
Wcześniej `journalctl` na kilka tysięcy znaków przykrywał całą rozmowę.

### Dwie moje pomyłki w detalach

1. **Strzałka chipa jako znak tekstowy `▾`** — inny krój i grubość niż ikony
   z zestawu, odstawała przy każdym rozmiarze.
2. Po podmianie na ikonę wziąłem **`strzalka-dol.svg`, czyli pełną strzałkę
   „↓"** — to znaczy „pobierz", nie „rozwiń". Właściwa jest `rozwin.svg`
   (daszek). Ikona dobrana po nazwie zamiast po znaczeniu.

### Niespójność systemu — zgłoszona, nie nadpisana

Pole wpisu ma promień **16 px**, a wszystkie przyciski i chipy **999 px**
(pigułki). W jednym rzędzie mieszają się dwa kształty. To pochodzi
z `komponenty.css` (`dp-przycisk` = pigułka, `dp-pole` = `--dp-r-lg`),
więc moduł tego nie zmienia.

### Wady wprowadzone i naprawione w tym etapie

Dwie podmiany po fragmencie tekstu usunęły z `strumien.js` **import `rozmowa`**,
a potem **stałą `POWITANIE`**. Za trzecim razem przepisałem plik w całości,
zamiast dłubać dalej. Wniosek: przy trzeciej z rzędu podmianie w tym samym
pliku taniej jest napisać go od nowa.

## Rozmiar pisma pochodzi z ustawień Operatora

Zaplecze trzyma `rozmiar_czcionki` w `/api/eadmin/ustawienia` (obecnie **13**),
a moduł go **wcześniej ignorował** — narzucał własny rozmiar z żetonów.
Teraz ustawienie steruje pismem TREŚCI (wypowiedzi i pole wpisu); sterowanie
zostaje na skali systemu, bo to nie jest treść do czytania.

Zakres dopuszczalny podaje samo zaplecze (`rozmiar_min` / `rozmiar_max`).
Gdy `/ustawienia` nie odpowiada, zostaje wartość zapasowa z żetonu — brak
ustawień nie jest awarią.

### Brama musiała się dostosować

Reguła „rozmiary pisma tylko ze skali" zgłaszałaby **fałszywy alarm** przy
każdej niestandardowej wartości ustawionej przez Operatora. Brama czyta teraz
zastosowany `--pilot-fs-rozmowa` i dolicza go do dozwolonej skali.

To trzeci przypadek w tej przebudowie, w którym reguła kontrolna wymagała
poprawki, a nie kod: wcześniej reguły dwóch kolumn i reguła treści panelu
nigdy się nie wykonywały. **Reguła bez stanu, w którym może zadziałać, albo
reguła nieuwzględniająca legalnego wyjątku, jest gorsza niż jej brak** —
daje złudzenie kontroli.

## Ustawienia — z odczytu na edycję

Panel pokazywał wartości, ale nie dawał ich zmienić. Teraz: model domyślny
i katalog startowy jako wybór z listy, rozmiar pisma i limit czasu jako liczby
z **zakresami podanymi przez zaplecze** (`rozmiar_min`/`max`, `limit_min_s`/`max`),
uprawnienia jako przełączniki. Moduł nie zna własnej listy modeli, korzeni ani
granic — wszystko pochodzi z `/ustawienia`.

Zapis idzie na `POST /ustawienia`, gdzie zaplecze waliduje, robi kopię i zapisuje
atomowo. Wysyłamy **cały zestaw**, nie różnicę, bo taki kontrakt ma zaplecze.
Przy odmowie pokazujemy **powód od zaplecza**, nie własny domysł.

**Próba nie zmienia produkcji.** `proba-ustawien.py` przechwytuje `POST`
i sprawdza treść żądania — konfiguracja Huba pozostaje nietknięta.

### Własna niekonsekwencja, naprawiona od razu

Pierwsza wersja panelu wystawiała surowe klucze uprawnień: `zapis`, `powloka`,
`serwery_ssh` — czyli **dokładnie ten żargon, który zarzuciłem poprzedniej
wersji modułu** (§22.3 przekazania: „żargon wewnętrzny wystawiony
użytkownikowi"). Teraz: „Zmiana plików", „Uruchamianie poleceń", „Dostęp do
pozostałych serwerów". Nieznany klucz zostaje w postaci surowej, żeby nowe
uprawnienie nie zniknęło z panelu.

## Jedno polecenie na wszystkie kontrole

`sprawdz-wszystko.sh [adres]` uruchamia po kolei bramę wyglądu i siedem prób
zachowania, wypisuje wynik każdej i **kończy się kodem 1**, gdy którakolwiek
nie przechodzi — nadaje się do pre-commit i CI. Domyślnie sprawdza podgląd
z żywym zapleczem.

Powód: osiem osobnych poleceń nikt nie uruchamia w komplecie, więc część
kontroli przestaje być uruchamiana i cicho gnije.

## Panel Plików — domknięty ślepy zaułek

Panel zgłaszał „Wskaż sesję" **zawsze**, bo odwoływałem się do pola
`aktywnaSesja`, którego stan nigdy nie miał. Teraz bierze sesję z aktywnej
karty; karta otwarta z panelu Sesji ma ją ustawioną, nowa karta jeszcze nie —
i wtedy komunikat jest prawdziwy, a nie stały.

## Kontrola przyspieszona — z 10 minut do 47 sekund

Pierwsza wersja kompletu była **nie do użycia**: sama brama trwała 1 min 45 s,
całość ponad dziesięć minut, a mój `timeout 300` ucinał ją w połowie.
To ta sama pułapka, co reguła bez stanu, w którym może zadziałać: **narzędzie
kontrolne, którego nikt nie uruchamia, jest bezwartościowe.**

Trzy przyczyny wolności i poprawki:

1. **Domyślny limit Playwrighta to 30 s** — każdy nieudany klik zjadał pół
   minuty. Kontrola dostała limit 4–5 s; ma być szybka, a nie cierpliwa.
2. **`wait_until="networkidle"`** czeka na wygaśnięcie całego ruchu sieciowego.
   Wystarczy dokument plus czekanie na konkretny element.
3. **Przerwy na wyrost** — skrócone o połowę, z zachowaniem zapasu na zaplecze.

| | przed | po |
|---|---|---|
| brama wyglądu | 1 min 45 s | **18,5 s** |
| komplet ośmiu kontroli | ponad 10 min | **47 s** |

### Detal: kolumny raportu

`printf '%-24s'` liczy **bajty**, a polskie litery zajmują po dwa — przy każdym
„ł" i „ś" kolumna się przesuwała. Dopełnienie liczone po znakach (`wc -m`).

## Bieg widać na żywo

Zdarzenia `myslenie`, `narzedzie` i `wynik_narzedzia` były wcześniej **pomijane**
— Operator nie widział, co Pilot właśnie robi. Przy module, który uruchamia
polecenia powłoki, ukrywanie wykonywanych poleceń jest wadą bezpieczeństwa,
nie oszczędnością miejsca.

Teraz w trakcie biegu widać: tok rozumowania (zwinięty, przygaszony — to
materiał pomocniczy, nie odpowiedź), wywołanie narzędzia z samym poleceniem
na wierzchu i pełnym wywołaniem pod „pełne wywołanie", oraz wynik z obrysem
akcentu. Myślenie jest dopisywane do jednego bloku, a nie tworzy nowego wpisu
po każdym zdaniu.

Sprawdzone `proba-zdarzen.py` na sześciu zdarzeniach (myślenie ×2, narzędzie,
wynik, tekst, koniec) — **bez uruchamiania modelu**.

## Rozmowa w jednej kolumnie

`margin: auto` na wypowiedziach rozrzucał je na całą szerokość okna: wypowiedź
Operatora przywierała do prawej krawędzi ekranu, narzędzia do lewej — **1400 px
między nimi**. Teraz wszystkie dzielą jedną kolumnę 46 rem, tej samej szerokości
co kompozytor; wewnątrz niej Operator jest po prawej, reszta po lewej.

## Komplet kontroli: dziesięć pozycji

Do zestawu doszły próby zdarzeń biegu i paneli.

| Kontrola | Wynik |
|---|---|
| brama wyglądu, zachowanie, wysyłka i strumień | OK |
| zatrzymanie biegu, trwałość po F5, otwieranie sesji | OK |
| ustawienia, motyw i klawiatura | OK |
| zdarzenia biegu, panele | OK |

**Dziesięć z dziesięciu, całość poniżej minuty.**

## Pasek odchudzony — pięć paneli pod jedną pozycją

Dołożenie Pamięci i Dziennika podniosło pasek do **10 kontrolek zajmujących
955 z 1440 px** — dwie trzecie paska stało się sterowaniem, czyli wróciła
wada zarzucana poprzedniej wersji („wszystko krzyczy tak samo głośno").
Pięć paneli przeglądowych (Sesje, Pliki, Zadania, Pamięć, Dziennik) trafiło
pod jedną pozycję „Przegląd".

| | przed | po |
|---|---|---|
| kontrolek w pasku | 10 | **5** |
| szerokość sterowania (1440 px) | 955 px | **612 px** |
| udział paska zajęty | 66% | **43%** |

Tablice zostały osobno, bo to **działanie** (otwórz/zamknij kolumnę), a nie
miejsce do obejrzenia.

## Błąd procesu: dwie kopie modułu

Poprawkę przycisku Tablic zrobiłem **na serwerze**, a chwilę później nadpisałem
plik kopią **lokalną**, w której jej nie było — moduł przestał się budować
(`addEventListener` na `null`). To nie była wada kodu, tylko **pracy na dwóch
kopiach bez ustalonego źródła prawdy**.

Od tego miejsca źródłem prawdy jest **serwer**; lokalna kopia jest tylko
odczytem i przed każdą zmianą pobierana na nowo. Przy okazji znalazł się
śmieć po wcześniejszym kopiowaniu: `modul.css` leżał także w katalogu `js/`.

## Cztery wady wyłapane przez bramę po tej zmianie

1. **39 px przepełnienia przy 390 px** — tekst „Przegląd" nie mieścił się,
   a te same panele były już pod ikoną „⋯". Duplikat ukryty na wąskim oknie.
2. **Przyciski narzędzi ściskane do 22 px** — grupa się przewija, ale jej
   dzieciom brakowało zakazu zgniatania. Cel 22 px przestaje być celem.
3. **Zamknięcie panelu miało 9 px** przy 390 px — nagłówek panelu jest
   jednorzędowy jak pasek i wymaga tego samego zakazu.
4. **Znak `×` zamiast ikony** w zamykaniu paneli — trzeci raz ta sama pomyłka
   (po `▾` i `strzalka-dol`). Teraz `zamknij` z zestawu.

Po poprawkach: **zero celów poniżej 24 px na wszystkich czterech szerokościach**,
dziesięć kontroli z dziesięciu.

## Powtarzalna pomyłka wpisana do bramy

Znak tekstowy zamiast ikony z zestawu wystąpił w tej przebudowie **trzy razy**
(`▾` w chipie, `strzalka-dol` zamiast `rozwin`, `×` w zamykaniu paneli).
Zamiast obiecywać poprawę, doszedł **warunek bramy nr 12**: kontrolka bez `svg`
ani `img`, której cała treść to pojedynczy znak z listy `× ▾ ↓ ⋯ ✓ …`, jest
naruszeniem.

Reguła **od razu znalazła czwarte wystąpienie**, którego sam nie zauważyłem:
zamykanie zakładek rozmów w `karty.js`. To jest dokładnie miara wartości takiej
reguły — znalazła to, czego oko przeoczyło po trzech powtórzeniach.

**Brama ma teraz 13 warunków**, komplet kontroli — dziesięć pozycji, wszystkie
przechodzą.

## Załączniki — martwy przycisk ożył

Spinacz i folder były widoczne, ale nie robiły nic. Ta sama zasada co przy
„Stop": **kontrolka, która nic nie robi, jest gorsza niż jej brak.**

Załącznik idzie na `POST /plik` (zapisuje ZAPLECZE, nie model, więc plik nie
przechodzi przez reguły uprawnień biegu; limit 25 MB i biała lista korzeni są
po stronie zaplecza). Bez wybranego katalogu roboczego przycisk **odmawia
z podaniem powodu i nie wysyła żądania**. Udane wgranie zostawia ślad
w rozmowie — wgranie bez śladu jest nie do odróżnienia od nieudanego.

### Wada, której mały plik by nie wykrył

Pierwsza wersja kodowała base64 przez `String.fromCharCode(...tablica)`.
To **przepełnia stos wywołań przy pliku powyżej ~100 kB**, a zaplecze dopuszcza
25 MB — czyli działałoby na próbie i padało na pierwszym prawdziwym załączniku.
Kodowanie idzie teraz porcjami po 32 kB, a próba używa pliku **400 kB**, nie
dwunastu bajtów.

**Wniosek:** próba na danych mniejszych niż rzeczywiste nie sprawdza tego, co
trzeba. Rozmiar próbki dobierać do granicy, nie do wygody.

## Zestaw kontroli: jedenaście pozycji

Doszła próba załącznika. Wszystkie przechodzą.

## Czego NIE ma — stan na 04.09, godz. 16:30

**Ta sekcja jest przepisywana przy każdej zmianie.** Wcześniejsza wersja
wymieniała jako brakujące rzeczy już zrobione — dokument, który tak robi,
jest gorszy niż jego brak.

### Niezrobione

| Co | Dlaczego |
|---|---|
| **Synchronizacja dwustronna katalogu** (Chrome/Edge, File System Access) | zrobiony jest **zrzut do odczytu**; trwały uchwyt katalogu i odsyłanie zmian z powrotem — nie |
| **Czynności** | **zaplecze nie ma trasy** `/api/eadmin/czynnosci` — nie da się tego zrobić po stronie modułu |
| **Podgląd zmian w plikach** (`snapshot/plik`) | trasa istnieje, moduł jej nie używa |
| **Harvey** (`/api/eadmin/harvey`) | osobny produkt w Hubie, poza zakresem modułu |
| **Subskrypcje** (`/api/eadmin/subskrypcje`) | niepodłączone |
| **Cofnij** (`/api/eadmin/cofnij`) | niepodłączone |

### Zrobione od czasu poprzedniej wersji tej listy

Terminal · schowek · biblioteka skryptów (pełna: podgląd, zapis, kosz,
uruchomienie) · mowa (z dołożoną ikoną mikrofonu) · zrzut katalogu ·
tryby widoku · panele Pamięć i Dziennik.

### Braki po stronie zaplecza

1. `/transkrypt/<sesja>` **nie zwraca roli** (`assistant`/`user`), choć ją zna —
   65 ze 200 wypowiedzi przykładowej sesji zostaje bez podpisu.
2. Trasa `/czynnosci` nie istnieje.

### Do rozstrzygnięcia przez opiekuna systemu projektowego

1. `.dp-wypowiedz` mieszka w module — kandydat do `komponenty.css`.
2. Nieaktywne zakładki: kontrast **3,3** przy progu WCAG AA **4,5**.
3. Pole ma promień 16 px, przyciski i chipy 999 px — dwa kształty w jednym rzędzie.
4. `dp-pole` ma ciemniejszy obrys niż otaczająca `dp-karta`.
5. Słowo **„wysiłek"** — ustalony termin produktu, nie mój wymysł; do decyzji,
   czy zostaje.

## Powtarzalna pomyłka wpisana do bramy

Znak tekstowy zamiast ikony z zestawu wystąpił w tej przebudowie **trzy razy**
(`▾` w chipie, `strzalka-dol` zamiast `rozwin`, `×` w zamykaniu paneli).
Zamiast obiecywać poprawę, doszedł **warunek bramy nr 12**: kontrolka bez `svg`
ani `img`, której cała treść to pojedynczy znak z listy `× ▾ ↓ ⋯ ✓ …`, jest
naruszeniem.

Reguła **od razu znalazła czwarte wystąpienie**, którego sam nie zauważyłem:
zamykanie zakładek rozmów w `karty.js`. To jest dokładnie miara wartości takiej
reguły — znalazła to, czego oko przeoczyło po trzech powtórzeniach.

**Brama ma teraz 13 warunków**, komplet kontroli — dziesięć pozycji, wszystkie
przechodzą.

## Załączniki — martwy przycisk ożył

Spinacz i folder były widoczne, ale nie robiły nic. Ta sama zasada co przy
„Stop": **kontrolka, która nic nie robi, jest gorsza niż jej brak.**

Załącznik idzie na `POST /plik` (zapisuje ZAPLECZE, nie model, więc plik nie
przechodzi przez reguły uprawnień biegu; limit 25 MB i biała lista korzeni są
po stronie zaplecza). Bez wybranego katalogu roboczego przycisk **odmawia
z podaniem powodu i nie wysyła żądania**. Udane wgranie zostawia ślad
w rozmowie — wgranie bez śladu jest nie do odróżnienia od nieudanego.

### Wada, której mały plik by nie wykrył

Pierwsza wersja kodowała base64 przez `String.fromCharCode(...tablica)`.
To **przepełnia stos wywołań przy pliku powyżej ~100 kB**, a zaplecze dopuszcza
25 MB — czyli działałoby na próbie i padało na pierwszym prawdziwym załączniku.
Kodowanie idzie teraz porcjami po 32 kB, a próba używa pliku **400 kB**, nie
dwunastu bajtów.

**Wniosek:** próba na danych mniejszych niż rzeczywiste nie sprawdza tego, co
trzeba. Rozmiar próbki dobierać do granicy, nie do wygody.

## Zestaw kontroli: jedenaście pozycji

Doszła próba załącznika. Wszystkie przechodzą.

## Czego NIE ma — stan na 04.09, godz. 15:40

Lista jest kompletna i celowo bez upiększeń. Moduł nie jest zamiennikiem
produkcji; jest poprawnie zbudowaną podstawą z działającym rdzeniem.

### Nieprzepisane podsystemy

| Co | Skala w oryginale | Uwaga |
|---|---|---|
| **Udostępnianie katalogu z komputera** | 784 wiersze, własne API `/api/udostepnienia/*` | trwałe uchwyty katalogów, synchronizacja dwustronna, warianty dla przeglądarek bez File System Access. **Przycisk usunięty z kompozytora** — kontrolka, która nic nie robi, jest gorsza niż jej brak |
| **Terminal / most terminalowy** | `eadmin-terminal-link.js` | |
| **Schowek (pineski)** | `eadmin-schowek.js` | |
| **Biblioteka skryptów — edycja** | `eadmin-biblioteka.js` | odczyt jest (menu „+"), edycja nie |
| **Czynności** | `eadmin-czynnosci.js` | zaplecze nie wystawia trasy `/czynnosci` |
| **Mowa** | `eadmin-mowa.js` | **brak ikony mikrofonu** w `assets/pilot/ikony` — świadomie bez znaku zastępczego |

*Tryby widoku rozmowy zeszły z tej listy — zrobione, opis niżej.*

### Braki po stronie zaplecza

1. `/transkrypt/<sesja>` **nie zwraca roli** (`assistant`/`user`), choć ją zna —
   65 ze 200 wypowiedzi przykładowej sesji zostaje bez podpisu.
2. Trasa `/czynnosci` nie istnieje.

### Do rozstrzygnięcia przez opiekuna systemu projektowego

1. `.dp-wypowiedz` mieszka w module — kandydat do `komponenty.css`.
2. Nieaktywne zakładki: kontrast **3,3** przy progu WCAG AA **4,5**.
3. Pole ma promień 16 px, przyciski i chipy 999 px — dwa kształty w jednym rzędzie.
4. `dp-pole` ma ciemniejszy obrys niż otaczająca `dp-karta`.

## Tryby widoku rozmowy

Cztery tryby z oryginału, jako chip przy pozostałych ustawieniach rozmowy:

| Tryb | Co widać |
|---|---|
| Zwięźle | tylko wypowiedzi i błędy |
| **Z narzędziami** (domyślny) | wypowiedzi, wywołania narzędzi i wyniki |
| Wszystko | dodatkowo tok rozumowania |
| Same odpowiedzi | wyłącznie odpowiedzi Pilota |

Tryb **nie zmienia tego, co przyszło ze strumienia** — filtruje wyłącznie
rysowanie, więc przełączenie w tę i z powrotem niczego nie gubi. Ustawienie
jest per rozmowa i przeżywa odświeżenie.

Domyślny jest „Z narzędziami", a nie „Wszystko": przy module uruchamiającym
polecenia powłoki wykonywane polecenia mają być widoczne zawsze, ale tok
rozumowania to materiał pomocniczy.

### Próba mierzyła nie to, co trzeba

Po wprowadzeniu trybów `proba-zdarzen.py` zaczęła zgłaszać porażkę, bo
oczekiwała toku rozumowania — który domyślny tryb **słusznie chowa**.
To była wada próby, nie kodu: zakładała, że widać wszystko zawsze.

Teraz sprawdza jedno i drugie: w trybie domyślnym rozumowania **nie ma**,
a w trybie „Wszystko" **jest**. Próba, która nie zna zamierzonego zachowania,
zgłasza fałszywy alarm przy każdej celowej zmianie.

## Zachowanie przy niedostępnym zapleczu

Hub bywa restartowany, więc sprawdzone osobną próbą (`proba-bez-zaplecza.py`,
każde wywołanie API kończy się odmową połączenia):

| Sprawdzenie | Wynik |
|---|---|
| moduł nadal daje się używać (pole, karty) | tak |
| plakietki kosztu i kolejki | **znikają**, nie pokazują błędu jako ozdoby |
| menu chipa | mówi „Nie wczytano: brak połączenia z zapleczem" |
| wysyłka | zgłasza błąd w rozmowie, pole zostaje wyczyszczone |
| panel | pokazuje powód, nie pustą listę |
| wyjątki w konsoli | **brak** |

### Własny żargon wykryty przy okazji

Komunikaty pokazywały surowe **„Failed to fetch"** — angielski tekst
przeglądarki wystawiony Operatorowi, czyli **ten sam żargon, który zarzuciłem
poprzedniej wersji modułu** (§22.3 przekazania). Teraz `api.js` tłumaczy:
brak sieci → „brak połączenia z zapleczem", 401/403 → „sesja wygasła albo brak
uprawnień", 429 → „zaplecze odrzuca z powodu natłoku żądań", 5xx → „zaplecze
zgłosiło błąd wewnętrzny".

Komunikat ma mówić, **co się stało**, a nie jak to nazywa przeglądarka.

## Zestaw kontroli: dwanaście pozycji

Doszła próba braku zaplecza. Wszystkie przechodzą.

## Audyt języka — ten sam pomiar, co na starym module

Miarą jest to samo badanie, którym oceniono poprzednią wersję (§22 przekazania):

| Miara | Stary moduł | Nowy |
|---|---|---|
| akapity instrukcji w interfejsie | 3 (204, 136, 74 znaki) | **0** |
| żargon w widocznym tekście | „chip", „wysiłek", „katalog roboczy" | **„wysiłek"** |
| przyciski bez widocznej etykiety | **22** | 3 (każdy z opisem dostępności) |
| warianty nazwy produktu na ekranie | 4 | 2 (znak firmowy + nagłówek) |
| widoczne kontrolki | 72 | **17** |

„katalog roboczy" zniknęło z widocznego tekstu — zostało wyłącznie w opisach
dla czytnika ekranu, gdzie precyzja jest ważniejsza od zwięzłości.

### Jedno słowo do rozstrzygnięcia przez Operatora

**„wysiłek"** — chip poziomu pracy modelu. Zaplecze nazywa to `effort`, stara
wersja pisała „wysiłek domyślny", więc jest to **ustalony termin produktu**,
a nie mój wymysł. Nie zmieniam go samowolnie; gdyby miał brzmieć inaczej
(np. „nakład"), to decyzja Operatora, nie przebudowy.

## Szczelność — moduł ma działać cały dzień, nie dziesięć minut

Próba (`proba-szczelnosci.py`): dwanaście cykli otwarcia i zamknięcia karty
wraz z otwarciem menu chipa, plus dziesięć otwarć i zamknięć panelu.

| Miara | Na starcie | Po cyklach |
|---|---|---|
| węzłów w dokumencie | 132 | **132** |
| kompozytorów | 1 | **1** |
| otwartych menu / nakładek | 0 / 0 | **0 / 0** |
| ukrytych pól plikowych | 1 | **1** |
| kart w stanie | 1 | **1** |

**Przyrost węzłów: 0. Wyjątków: brak.**

To nie jest przypadek, tylko skutek trzech decyzji podjętych wcześniej:
`zniszcz()` kompozytora rozłącza obserwator rozmiaru, menu zdejmuje nasłuchy
Escape i kliknięcia obok **w każdej ścieżce zamknięcia**, a strumień jest
zamykany funkcją zwracaną przez `api.strumien`. Poprzedni moduł miał w tym
miejscu opisaną wadę: dziesięć otwarć dialogu zostawiało dziesięć martwych
nasłuchów (§20 przekazania, P2-30).

## Zestaw kontroli: trzynaście pozycji

## Schowek

Pineska przy wypowiedzi odkłada ją na później. Zaplecze nie ma dla tego trasy,
więc schowek żyje w przeglądarce Operatora; przy braku magazynu moduł działa
tak samo, tylko bez pamiętania.

- Pineska pojawia się **przy najechaniu albo ognisku klawiatury** — na stałe
  przy każdej wypowiedzi byłaby szumem, a ukryta przed klawiaturą byłaby
  niedostępna.
- **Ta sama treść odłożona drugi raz nie tworzy duplikatu** — Operator klika
  pineskę, a nie prowadzi rejestr.
- Zawartość przeżywa odświeżenie; osobna pozycja „Schowek" w Przeglądzie.

Sprawdzone: dwie wypowiedzi odłożone (jedna dwukrotnie) → **dwie pozycje**,
widoczne po `F5`.

## Zestaw kontroli: czternaście pozycji

## Mowa — brak odblokowany przez dołożenie ikony

Wprowadzanie głosowe było zablokowane brakiem **ikony mikrofonu** w zestawie.
Ikona to **zasób, nie komponent**, a reguła Operatora mówi: brakującego się nie
obchodzi, tylko się je buduje. `mikrofon.svg` powstała w konwencji zestawu
(24×24, `stroke="currentColor"`, grubość 1,75, zaokrąglone końce, `role="img"`)
— sprawdzone porównaniem atrybutów ze wszystkimi 44 pozostałymi.

Zestaw ma teraz **45 ikon**; jedyna odstająca od konwencji to `ikony.svg`,
czyli plik zbiorczy, który był tam wcześniej.

### Trzy decyzje

1. **Przycisk pojawia się tylko tam, gdzie przeglądarka umie rozpoznawać mowę.**
   Kontrolka widoczna, ale niedziałająca, jest gorsza niż jej brak — ta sama
   zasada, co przy „Stop" i przy udostępnianiu katalogu.
2. **Nagrywanie widać bez najeżdżania**: kolor błędu plus pulsowanie, bo sam
   kolor nie wystarcza przy zaburzeniach rozróżniania barw. Włączony
   niepostrzeżenie mikrofon to wada prywatności, nie drobiazg wizualny.
   Pulsowanie znika przy `prefers-reduced-motion`.
3. **Powody błędów po polsku i konkretne**: „przeglądarka nie ma zgody na
   mikrofon", „nie znaleziono mikrofonu", „nie usłyszano mowy" — zamiast
   kodów `not-allowed` czy `audio-capture`.

Rozpoznawanie jest zatrzymywane w `zniszcz()` kompozytora, więc zamknięcie
karty nie zostawia włączonego mikrofonu.

## Terminal

Nakładka z ramką na `/terminal`, otwierana z „Przeglądu". Poprzednia wersja
używała `window.open`, co **wynosiło Operatora poza okno Huba** — ramka trzyma
go na miejscu, a przycisk „Otwórz w nowym oknie" zostaje jako droga zapasowa.

Trzy rzeczy warte odnotowania:

1. **Okno modalne systemu jest wąskie z założenia** (560 px), bo służy dialogom,
   nie pracy. Terminal dostaje `min(1100px, 94vw) × min(720px, 86dvh)` — to
   jedyne miejsce, gdzie moduł rozszerza komponent, i jest to zapisane w arkuszu.
2. **Odmowa osadzenia nie zostawia czarnego prostokąta.** Po czterech sekundach
   moduł sprawdza, czy ramka cokolwiek pokazała, i podpowiada drogę zapasową.
   Wyjątek dostępu do innego pochodzenia jest traktowany jako dowód, że ramka
   ŻYJE — nie jako błąd.
3. Terminal nie jest panelem z listą, więc ma własną ścieżkę uruchomienia, mimo
   że w menu stoi obok pozostałych pozycji.

Sprawdzone: otwiera się, ramka celuje w `/terminal`, ma opis dla czytnika,
wysokość 720 px, zamyka się Escapem, zero wyjątków.

## Biblioteka skryptów — pełna obsługa

Lista, podgląd treści, zapis, przeniesienie do kosza i uruchomienie.
Wszystkie cztery operacje są w zapleczu (`/biblioteka`, `POST`, `/usun`,
`/uruchom`), więc moduł tylko z nich korzysta.

Trzy rzeczy, których interfejs **nie udaje**:

1. **Bramką uprawnień jest zaplecze.** Uruchomienie bez uprawnienia „powłoka"
   kończy się kodem 403 po stronie serwera — moduł nie sprawdza tego u siebie
   i nie ukrywa przycisku, tylko pokazuje odmowę. Kontrola po stronie
   przeglądarki byłaby pozorna.
2. **Usunięcie to przeniesienie do kosza**, nie skasowanie (zaplecze zapisuje
   do `eadmin-biblioteka/_kosz/`). Dlatego komunikat mówi „przeniesiony do
   kosza zaplecza", a moduł nie straszy nieodwracalnością, której nie ma.
3. **Próba nie dotyka produkcyjnej biblioteki** — zapis, usunięcie
   i uruchomienie są przechwytywane.

### Deklaracja niezgodna z kodem — naprawiona

Napisałem wcześniej, że przy odmowie pokazuję „powód od zaplecza", a pokazywałem
**własny domysł po kodzie stanu**: 403 → „sesja wygasła albo brak uprawnień",
podczas gdy zaplecze mówiło „brak uprawnienia Powłoka (Bash)". Teraz treść
odpowiedzi (`blad`) ma pierwszeństwo, a mapowanie po kodzie jest wartością
zapasową.

To był rozjazd między dokumentacją a zachowaniem — gorszy niż sam brak
komunikatu, bo dokumentacja twierdziła coś, czego kod nie robił.

## Zestaw kontroli: piętnaście pozycji

## Udostępnienie katalogu — zrzut do odczytu

Oryginał ma dwie ścieżki: trwały uchwyt katalogu z **synchronizacją dwustronną**
(Chrome/Edge, File System Access) i **jednorazowy zrzut RO** dla pozostałych
przeglądarek. Przepisana jest wyłącznie druga — i jest to **nazwane wprost
w interfejsie**: „Udostępnij katalog z komputera (zrzut do odczytu)".

Nie udaję synchronizacji, której nie ma. Pełna ścieżka RW pozostaje
niezrobiona i jest w liście braków.

### Co zrobione

- Wybór katalogu (`webkitdirectory`), założenie udostępnienia
  (`/api/udostepnienia/zaloz`, tryb `ro`, typ `eadmin`) i wysyłka
  **paczkami po 4 MB** — jedno żądanie z dwustoma megabajtami zerwałoby się
  na pierwszym wolniejszym łączu.
- **Postęp widać w rozmowie** („12 z 340 plików…"). Przy dużym katalogu cisza
  przez minutę jest nie do odróżnienia od zawieszenia.
- Granice sprawdzane **przed** wysyłką (2000 plików, 200 MB) — te same, co
  w zapleczu. Nie po to, żeby zastąpić jego kontrolę, tylko żeby Operator nie
  czekał na odmowę po wysłaniu wszystkiego.
- Kodowanie base64 porcjami, jak przy załącznikach.

### Uwaga o próbie

`webkitdirectory` przyjmuje **wyłącznie ścieżkę do katalogu**, nie listę
buforów — próba tworzy katalog tymczasowy z podkatalogiem, żeby sprawdzić także
ścieżki względne. Sprawdzone: trzy pliki, wywołania `zaloz` i `wgraj`
z poprawną treścią, potwierdzenie w rozmowie. **Żądania przechwycone** —
udostępnienia produkcyjnego Huba nietknięte.

## Zestaw kontroli: szesnaście pozycji

## Cofanie zmian biegu

Każdy bieg w panelu Zadań ma teraz „Cofnij zmiany". Zaplecze przywraca pliki
katalogu roboczego do stanu sprzed biegu: zmienione wracają do poprzedniej
treści, utworzone są usuwane — **wyłącznie w obrębie katalogu roboczego**,
i to jest gwarancja zaplecza, nie deklaracja interfejsu.

**Potwierdzenie mówi, CO się stanie**, a nie „na pewno?":

> Przywrócić pliki katalogu roboczego do stanu sprzed biegu <id>? Zmienione
> wrócą do poprzedniej treści, utworzone zostaną usunięte.

Pytanie bez treści niczego nie chroni — Operator klika „tak" odruchowo, bo nie
wie, przed czym miałby się bronić.

Sprawdzone na żywych danych: **100 biegów, 100 przycisków**, żądanie z poprawnym
`id_biegu`, potwierdzenie w panelu. **Żądanie przechwycone** — żadne pliki
nie zostały przywrócone.

## Zestaw kontroli: siedemnaście pozycji

## Podgląd zmian w plikach

Przy każdym biegu doszło „Zmienione pliki": lista ze znacznikiem
`zmieniony` / `utworzony`, a po kliknięciu — **treść przed biegiem i po biegu
obok siebie**, nie jedna pod drugą. Porównanie czytane w pionie wymaga
przewijania w tę i z powrotem.

Zaplecze waliduje ścieżkę **twardo**: plik musi występować w zapisie zmian
tego biegu, więc moduł nie może zapytać o dowolną ścieżkę — i nie udaje
własnej kontroli.

**Podgląd nie pyta o potwierdzenie**, bo niczego nie zmienia; potwierdzenia
zostały tylko tam, gdzie coś się dzieje (cofnięcie biegu). Pytanie przy
czynności bezpiecznej uczy klikać „tak" bez czytania i osłabia to jedno
pytanie, które jest naprawdę potrzebne.

Sprawdzone: dwa pliki z poprawnymi znacznikami, dwie kolumny z treścią przed
i po, zero wyjątków.

## Zestaw kontroli: osiemnaście pozycji

## Konta modeli (subskrypcje)

Przełącznik kont w panelu Ustawień, osobno dla **Danaco Pilota** (kanał
`eadmin`) i **czatu Harvey** (kanał `harvey`) — zaplecze trzyma je rozdzielnie,
bo mogą korzystać z różnych kont.

Dwie decyzje:

1. **Profil niezalogowany jest widoczny, ale nie do wybrania** („— niezalogowany",
   pozycja wyłączona). Ukrycie go kazałoby Operatorowi zgadywać, czemu konta
   nie ma na liście.
2. **Moduł nie prosi o nic poza tym, co zaplecze samo daje**: id, adres i stan
   zalogowania. Żadnych tokenów ani ścieżek do sekretów — zaplecze ich nie
   zwraca i moduł o nie nie pyta.

Awaria tej trasy **nie blokuje reszty ustawień** — konta po prostu się nie
pokazują.

Sprawdzone: dwa kanały z właściwie zaznaczonymi kontami, profil niezalogowany
wyłączony, przełączenie wysyła `{kanal, id_profilu}`. **Żądanie przechwycone** —
aktywne konto produkcyjnego Huba nietknięte.

## Zestaw kontroli: dziewiętnaście pozycji

## Przegląd wzrokowy panelu Ustawień — trzy wady

Po dołożeniu kont modeli panel urósł i przegląd na ekranie (nie w liczbach)
pokazał trzy rzeczy:

1. **Pola wyboru miały styl przeglądarki** — niebieskie, odstające od reszty.
   System ma na to `dp-wybor` z własnym znakiem zaznaczenia w barwie działania.
   **To było złamanie własnej reguły**: użyłem gołego `<input type=checkbox>`
   zamiast komponentu, mimo że mapowanie wskazywało `dp-wybor`.
2. **Nagłówki grup wyglądały jak etykiety pól** — „Uprawnienia domyślne"
   i „Konta modeli" miały tę samą wielkość i wagę co „Konto dla Danaco Pilota",
   więc nie było widać, że pola tworzą zestawy.
3. **Przycisk zapisu uciekał pod dolną krawędź.** Trafił do `dp-modal__stopka`
   przyklejonej do dołu okna — a treść dostała pod sobą odstęp, bo pierwsza
   wersja stopki **zasłoniła ostatnie pole**.

Wada trzecia powstała i została naprawiona w tym samym przeglądzie: przyklejona
stopka rozwiązuje jeden problem i tworzy drugi, jeśli nie zrobi się dla niej
miejsca. Sprawdzone pomiarem: ostatnie pole nie jest zasłonięte, stopka mieści
się w oknie.

**Wniosek, który się powtarza:** liczby przechodziły przez cały czas — brama
zgłaszała zero naruszeń przy każdej z tych trzech wad. Znalazło je dopiero
spojrzenie na ekran.

## Menu było zbudowane na komponencie podpowiedzi

Przegląd wzrokowy pokazał, że menu „Przeglądu" renderuje się jako **rozsypane
pozycje w dwóch kolumnach, bez tła i ramki**, unoszące się nad treścią.
Przyczyna to znowu dobór komponentu **po nazwie**:

- `dp-dymek` to **podpowiedź przy kontrolce** — pozycjonowana, bez własnej
  powierzchni, domyślnie przezroczysta. Nie jest listą rozwijaną.
- `dp-lista-opisowa` to **dwukolumnowa siatka `<dl>`** — stąd pozycje w dwóch
  kolumnach.

Teraz: powierzchnia z `dp-karta`, układ z `dp-stos`, rozmieszczenie w arkuszu
modułu (`.pilot-menu`). `dp-dymek` wrócił do swojej roli.

**Wada dotyczyła KAŻDEGO menu w module** — chipów ustawień, wyboru drugiej
karty, nawigacji przy wąskim oknie — i **żadna z dziewiętnastu kontroli jej nie
widziała**, bo wszystkie sprawdzały zachowanie („czy menu się otwiera",
„czy Escape zamyka"), a nie to, czy da się je zobaczyć.

### Nowa reguła bramy (nr 13)

**Rzecz unosząca się nad treścią ma mieć własne tło.** Dotyczy `[role=menu]`,
`.dp-modal` i `.pilot-menu`. Brama **otwiera teraz menu**, zanim sprawdzi —
bo reguła bez stanu, w którym może zadziałać, byłaby czwartym takim
przypadkiem w tej przebudowie.

Przy okazji: czternaście prób celowało w selektor `.dp-dymek` — wszystkie
poprawione na `.pilot-menu`. To koszt trzymania testów przy nazwach klas,
o którym już raz pisałem.

## Brama: czternaście warunków

## Przegląd wzrokowy paneli — dwie wady

### Dziennik pokazywał „(bez typu)" przy każdym biegu

Dziennik ma **dwa rodzaje wpisów o różnych polach**:

- operacje na bibliotece — `typ` + `skrypt`,
- **zapisy biegów** — `id_biegu`, `model`, `koszt`, `tury`, `przerwano`,
  `zmienione_pliki`, **bez pola `typ`**.

Brałem `typ` dla obu, więc lista sześć razy z rzędu mówiła „(bez typu)" —
czyli nie informowała o niczym. Teraz bieg pokazuje model, liczbę tur, koszt,
liczbę zmienionych plików, znacznik przerwania i katalog.

To ten sam błąd, co przy `/zuzycie` i `/transkrypt`: **założenie, że wszystkie
rekordy mają ten sam kształt**. Zaplecze mieszało dwa rodzaje w jednym pliku
dziennika i trzeba je rozróżniać.

### Biblioteka: pola bez widocznych etykiet

Pola miały wyłącznie tekst zastępczy („nazwa-skryptu.sh"). Ten **znika po
pierwszym wpisanym znaku** i wtedy nie wiadomo, co jest w którym polu.
`aria-label` obsługiwał czytnik ekranu, ale nie wzrok. Dodane widoczne
etykiety oraz przyklejona stopka z zapisem — przy dłuższym skrypcie przycisk
uciekał pod krawędź.

**Obie wady przechodziły przez wszystkie kontrole.** Znalazło je oglądanie
kolejnych ekranów po zmianach.

## Kontrola wszystkich odwzorowań naraz

Założenie, że wszystkie rekordy z jednej trasy mają ten sam kształt, zawiodło
**trzy razy**: `/zuzycie` (obiekt zamiast liczby), `/transkrypt` (brak roli),
`/dziennik` (dwa rodzaje wpisów). Zamiast czekać na czwarty raz powstała
`proba-odwzorowan.py`.

Wywołuje **każdą funkcję `api.*` na żywym zapleczu** i szuka trzech objawów:
pozycji bez tytułu, wszystkich tytułów identycznych oraz błędu wywołania.
Wynik obecny:

| Trasa | Pozycji | Bez tytułu | Różnych tytułów |
|---|---|---|---|
| środowiska | 6 | 0 | 6 |
| sesje | 19 | 0 | 13 |
| zadania | 100 | 0 | 100 |
| pamięć | 74 | 0 | 74 |
| dziennik | 200 | 0 | 8 |
| skille | 10 | 0 | 10 |
| subskrypcje | 4 | 0 | 4 |

Dziennik ma osiem różnych tytułów na dwieście pozycji i to jest **poprawne** —
wiele biegów tym samym modelem. Reguła zgłasza dopiero **jeden** tytuł na całą
listę, czyli przypadek, w którym lista niczego nie odróżnia.

### Znaleziona niespójność — w moim kodzie

`subskrypcje` zwracały **surowy kształt zaplecza** (`id`/`email`/`zalogowany`),
podczas gdy każda inna lista jest ujednolicona do `{wartosc, etykieta}`.
Jedna funkcja była wyjątkiem od reguły, którą sam ustaliłem — reszta modułu
musiałaby znać dwa kształty zamiast jednego. Wyrównane.

## Zestaw kontroli: dwadzieścia pozycji

## Wąskie ekrany po dołożeniu funkcji — dwie wady

Przy 390 px, po dodaniu mowy i zrzutu katalogu:

1. **Mikrofon spadał do osobnego rzędu.** `dp-zbitka` zawija się w standardzie,
   a mój zakaz objął tylko stopkę, nie **zagnieżdżoną** grupę narzędzi. Stopka
   rosła z 40 do 88 px. To drugi raz, gdy ta sama właściwość komponentu
   rozbiła rząd (pierwszy raz w pasku górnym) — doszedł **warunek bramy nr 14:
   stopka kompozytora jest jednym rzędem**.
2. **Ostatnia ikona ucięta w pół.** Grupa narzędzi przewija się jak rząd chipów,
   ale bez znaku, że coś jeszcze jest — dokładnie ta sama wada, którą
   naprawiałem wcześniej dla chipów. Wygaszanie krawędzi jest teraz **wspólne
   dla obu rzędów**: jedna funkcja, jedna lista przewijalnych elementów,
   jeden obserwator rozmiaru.

### Wada wprowadzona przy tej poprawce

Wywołanie `pilnujKrawedzi(lewa)` wstawiłem **przed** definicją `const obserwator`
— czyli w martwej strefie czasowej. Kompozytor przestał się budować w całości.
Wykryte natychmiast, bo próba nie znalazła pola wpisu.

**To trzeci raz w tej przebudowie**, gdy podmiana kodu przez wstawienie
w konkretne miejsce zepsuła plik (dwa razy skasowany fragment, raz zła
kolejność). Reguła, którą stosuję od teraz: wstawiając wywołanie funkcji,
umieszczać je **przy jej definicji**, a nie przy elemencie, którego dotyczy.

## Liczby wyrównane

Podawałem 2647 wierszy, gdy było już 2784 — dokumenty i podsumowania
poprawione. Stan: **2 784 wiersze, 97 reguł CSS, 14 warunków bramy,
20 kontroli, 1 440 wierszy dokumentacji.**

## Arkusz uporządkowany tematycznie

Plik rósł przez dopisywanie na końcu, więc sekcje nazywały się od tego, **KIEDY**
powstały („poprawki po oglądzinach przy 390 px"), a reguły kompozytora leżały
w **pięciu miejscach**. To łagodniejsza wersja wady zarzuconej staremu modułowi:
tam wygląd był w czterech plikach, tu w jednym, ale bez porządku.

Nowy układ — dziesięć sekcji tematycznych: fundament, pasek górny, zakładki
kart, obszar i kolumny, szerokość rozmowy, wypowiedzi, kompozytor, menu
i panele, animacje, zachowanie przy wąskim oknie.

### Dowód, że nic nie zginęło

`odcisk-arkusza.py` wypisuje zbiór par „selektor → posortowane deklaracje"
(bez komentarzy, bo te wolno przenosić) i porównuje przed/po. Wynik:
**94 reguły, 7 reguł `@`, 101 nawiasów, ta sama suma kontrolna.**

### Kontrola, która nie obejmowała tego, co deklarowała

Pierwsza wersja odcisku **pomijała reguły `@`** — i przeorganizowanie zgubiło
całą regułę `@keyframes pilot-nagrywanie` (pulsowanie mikrofonu przy
nagrywaniu), a odcisk pokazał „identyczne". Wykryła to dopiero **liczba
nawiasów klamrowych**: 101 przed, 100 po.

Poprawione oba: wzorzec obejmuje teraz `@media`, `@keyframes` i `@supports`,
a odcisk liczy nagłówki reguł `@` i nawiasy.

**To ta sama lekcja, co przy regułach bramy bez stanu, w którym mogą zadziałać:
kontrola musi obejmować to, co deklaruje, inaczej daje fałszywe poczucie
bezpieczeństwa.**

## Pułapka pomiaru: styl czytany przed przeliczeniem

Po przywróceniu reguły `@keyframes` sprawdzałem, czy stan nagrywania naprawdę
działa. Pierwszy pomiar pokazał kolor `rgb(64, 97, 104)` zamiast czerwieni
błędu — wyglądało to na kolejną wadę.

Nie było wady. Klasę `jest-nagrywanie` dodawałem i czytałem `getComputedStyle`
**w tym samym wywołaniu**, czyli zanim przeglądarka przeliczyła style.
Po odczekaniu jednej klatki: kolor `#99201A`, tło `#FCECEB`, animacja
`pilot-nagrywanie` biegnie, obrys ikony dziedziczy barwę.

**Wniosek do pomiarów:** zmiana klasy i odczyt stylu w jednym wywołaniu daje
stan sprzed zmiany. Między jednym a drugim musi być przerwa — inaczej pomiar
zgłasza wadę, której nie ma. To piętnasty fałszywy alarm w tej sesji i pierwszy
z tego powodu.

## Porządki w warstwie zaplecza modułu

`api.js` rósł przez wstawianie w to samo miejsce, więc funkcje leżały
w kolejności dopisywania: zatrzymanie biegu daleko od wysyłki, ustawienia
daleko od kont modeli. Teraz sześć sekcji tematycznych: rozmowa i bieg,
ustawienia platformy, środowisko pracy, przegląd, dołączane do rozmowy,
biblioteka skryptów.

### Znaleziony martwy duplikat

`api.zatrzymaj` i `api.zatrzymajBieg` były **identyczne** (ten sam `POST /stop`
z tą samą treścią), a moduł używał wyłącznie drugiej. Pierwszą dodałem
w szkielecie i zapomniałem o niej, dokładając drugą przy przycisku „Stop".
Usunięta.

### Zbędne eksporty

`zamknijPanel` i `zamknijTerminal` były eksportowane, choć używa ich wyłącznie
własny plik. Eksport, którego nikt nie importuje, poszerza powierzchnię modułu
i sugeruje zależność, której nie ma. Zdjęte.

### Fałszywy trop w moim własnym sprawdzeniu

Porównanie nazw funkcji przed/po pokazało ubytek `zapytaj` — pomocnika, którego
usuwać nie zamierzałem. Okazało się, że wzorzec łapał także **wcięte wywołania**
`zapytaj(...)` w starym pliku, a nie tylko definicje. Pomocnik był na miejscu.

To już drugi raz w tej sesji, gdy narzędzie kontrolne zgłosiło wadę, której nie
było, bo wzorzec obejmował więcej niż deklarował.

## Powtórzenia usunięte — zero bloków identycznych

Sprawdzenie automatyczne (`szukaj-powtorzen.py`: identyczne czterowierszowe fragmenty
po usunięciu komentarzy) wykryło **dziewięć** powtórzonych bloków. Po trzech
poprawkach: **zero**.

### 1. Obsługa odpowiedzi w dwóch kopiach

`zapytaj` i `zapytajWprost` miały **skopiowaną** obsługę błędu sieci, odczytu
powodu z treści i zwracania wyniku — pięć identycznych wierszy w dwóch
miejscach, czyli dwa miejsca do poprawienia przy każdej zmianie zachowania
błędów. Wydzielone do `wyslijZadanie()`; obie funkcje różnią się teraz tylko
adresem i sposobem złożenia żądania.

### 2. Cykl życia nakładki w dwóch kopiach

Panele i terminal miały **własne, identyczne** wersje: tworzenie tła, nasłuch
Escape, zamykanie kliknięciem obok, sprzątanie. To właśnie ta logika odpowiada
za szczelność modułu (zerowy przyrost węzłów po dziesiątkach cykli), więc
najmniej powinna istnieć w dwóch wersjach — poprawka w jednej omijałaby drugą.

Nowy `okno.js` (66 wierszy) obsługuje jedno i drugie. Skutek: `terminal.js`
z 62 na **45** wierszy, `panele.js` ze 155 na **128**. Doszła przy okazji
zasada: **w danej chwili otwarte jest najwyżej jedno okno** — otwarcie
kolejnego zamyka poprzednie, więc nie powstaje stos nakładek bez wyjścia.

### 3. Stopka z zapisem

Ten sam idiom w bibliotece i ustawieniach — `stopkaOkna()` był już napisany
w nowym module, ale go nie użyłem. Wyrównane.

**Wniosek:** narzędzie do szukania powtórzeń warto uruchamiać po każdej większej
partii, a nie raz na koniec. Dwie z trzech kopii powstały, bo dopisywałem
funkcję „obok" istniejącej zamiast sprawdzić, czy jej odpowiednik już jest.

## Po przebudowie okien — sprawdzenie i dwie poprawki

Po wydzieleniu `okno.js` obejrzałem panele i terminal:

1. **Ramka terminala przestała wypełniać okno.** Wcześniej była bezpośrednim
   dzieckiem okna modalnego; teraz siedzi w pojemniku na treść, który nie
   rozciągał się w pionie. Dodana reguła — to typowy skutek przeniesienia
   elementu o jeden poziom głębiej i warto go sprawdzać po każdym takim ruchu.
2. **Podgląd pokazywał 404 zamiast terminala** — pośrednik przekazywał wyłącznie
   `/api/`, więc `/terminal` trafiał do serwera plików. To **nie była wada
   modułu, tylko podglądu**, ale wyglądała identycznie, więc kosztowała czas.
   Pośrednik przekazuje teraz `/api/`, `/terminal`, `/vendor/` i `/static/`.

Po poprawkach terminal wczytuje się naprawdę: rozmiar 127×31, powłoka `bash`,
konto `ubuntu`, łączenie ze strumieniem.

**Wniosek o podglądzie:** narzędzie, które nie odwzorowuje produkcji, generuje
fałszywe wady. Warto trzymać jego listę przekazywanych tras w jednym, opisanym
miejscu — inaczej każdy nowy zasób Huba pojawia się jako „usterka modułu".

## Trzy kolumny tylko tam, gdzie się mieszczą

Przegląd przy 768 px z otwartym drugim czatem i Tablicami pokazał układ
nie do użycia: **po 208 px na kolumnę**. Chipy ucięte („wybierz" zamiast
„wybierz katalog"), narzędzia poza widokiem, pole wpisu za wąskie na zdanie.
Formalnie wszystko się mieściło — przepełnienie zero, zachodzenia zero — więc
**żadna z dwudziestu kontroli tego nie zgłosiła**.

Trzecia kolumna pojawia się teraz dopiero **od 1280 px**. Poniżej Tablice idą
**pod spodem**, na całą szerokość, zamiast zwężać rozmowy. Przy 768 px daje to
dwie kolumny po 384 px z kompletem narzędzi w obu.

**Wniosek:** „mieści się" i „da się użyć" to dwie różne rzeczy. Brama mierzy
pierwsze; drugie widać dopiero na ekranie. Dlatego przegląd wzrokowy zostaje
obowiązkowym krokiem, a nie dodatkiem do liczb.

## Reguła bramy poprawiona dwa razy przy jednej zmianie

Po ograniczeniu trzeciej kolumny do szerokich okien brama zaczęła zgłaszać
„pusty stan tak samo w obu kolumnach: 4". Sprawdzenie pokazało, że **wadą była
reguła, nie układ** — i to dwukrotnie:

1. **Brała dwa pierwsze puste stany na stronie.** Przy otwartych Tablicach są
   trzy, więc zestawiała kolumnę rozmowy z panelem Tablic — porównywała rzeczy,
   które nie mają być równe. Teraz każdy pusty stan jest wiązany z **własną**
   kolumną, a brane są wyłącznie kolumny z kompozytorem.
2. **Działała też przy kolumnach ułożonych jeden pod drugim.** Poniżej 900 px
   każdy panel ma własną wysokość (~220 px przy trzech naraz) i porównywanie
   odstępów niczego nie mówi. Reguła stosuje się teraz **tylko do kolumn
   stojących obok siebie** — tak jak reguła wspólnej linii kompozytorów,
   ograniczona wcześniej z tego samego powodu.

**To piąty raz w tej przebudowie, gdy poprawki wymagała reguła kontrolna,
a nie kod.** Wszystkie pięć miały jedną przyczynę: reguła opisywała stan
ogólniej, niż faktycznie chciałem sprawdzić. Warunek musi mówić nie tylko
CO porównuje, ale i KIEDY to porównanie ma sens.

## Reguła nr 15: kolumna ma POMIEŚCIĆ kompozytor, nie tylko go zawierać

Lekcja „mieści się ≠ da się użyć" zamieniona na warunek. Miarą jest suma
szerokości narzędzi i działań w stopce plus zapas na odstępy; kolumna węższa
niż to jest naruszeniem.

### Dowód, że reguła działa

Nowa reguła, która przechodzi, niczego nie dowodzi — mogła nigdy nie mieć
szansy zadziałać (to już piąty raz w tej przebudowie). Dlatego **cofnąłem próg
trzeciej kolumny i sprawdziłem, czy zgłosi**:

| Szerokość okna | Kolumna | Potrzeba | Wynik |
|---|---|---|---|
| 390 px | **19 px** | 365 px | BŁĄD |
| 768 px | **208 px** | 365 px | BŁĄD |
| 1024 px | **336 px** | 365 px | BŁĄD |
| 1440 px | 544 px | 365 px | OK |

Po przywróceniu progu: brama otwarta, zero naruszeń.

**Praktyka do zachowania:** każdą nową regułę kontrolną sprawdzać na przypadku,
dla którego powstała — przez chwilowe zepsucie kodu. Bez tego nie wiadomo,
czy reguła cokolwiek pilnuje, czy tylko dopisuje wiersz „OK" do raportu.

**Brama ma teraz 16 warunków.**

## Dowód, że wszystkie 16 reguł bramy naprawdę pilnują

Reguła, której nie widziało się w działaniu, może niczego nie sprawdzać —
w tej przebudowie **pięć razy** okazało się, że warunek nie miał stanu,
w którym mógłby zareagować. `dowod-regul.py` psuje po kolei to, czego każda
reguła ma bronić, i sprawdza, czy zgłasza.

Korzysta z **warunków bramy, nie z ich kopii** (`sprawdz.py` dostał osłonę
`if __name__ == '__main__'`, żeby dało się go zaimportować) — inaczej dowodziłby
czegoś innego niż to, co działa na co dzień. Nic nie trafia na dysk: zmiany
żyją w jednej karcie przeglądarki.

**Wynik: 16 z 16 reguł zadziałało na swoim przypadku.**

### Dwie próby, które zawiodły — i był to błąd próby, nie reguły

1. **„żadna kontrolka nie jest niewidoczna"** — dodawałem goły `<button>`,
   a taki dostaje domyślny styl przeglądarki (tło, obrys), więc **nie jest**
   niewidoczny. Reguła słusznie milczała. Poprawiona próba dodaje kontrolkę
   z klasą cichą, bez treści i bez ikony — wtedy zgłasza.
2. **„cele klikalne co najmniej 24 px"** — zwężenie przez `inline-size: 8px`
   nie pokonywało dopełnienia: przycisk miał nadal 34 px, czyli powyżej progu.
   Reguła nie miała czego zgłosić. Po wyzerowaniu dopełnienia i minimum —
   zgłasza.

**Wniosek:** nieudany dowód najpierw podważa próbę, a dopiero potem regułę.
Obie te reguły uznałbym za wadliwe, gdybym nie sprawdził, dlaczego milczą.

## Zestaw kontroli: dwadzieścia jeden pozycji

## Puste panele mówiły dwa razy to samo i nic konkretnego

Przegląd paneli, których nie oglądałem (Pamięć, Schowek, Zadania), pokazał
w pustym Schowku:

1. **Tytuł powtórzony dwa razy** — „Schowek" w nagłówku okna i „Schowek"
   w pustym stanie, sto pikseli niżej. Wyglądało jak usterka rysowania.
2. **„Nic tu jeszcze nie ma"** — komunikat prawdziwy i bezużyteczny. Nie mówi,
   **jak** coś tu trafia, więc zostawia Operatora bez następnego kroku.

Teraz każdy panel ma własną podpowiedź mówiącą, co zrobić albo dlaczego jest
pusto: „Odłóż wypowiedź pineską, która pojawia się przy najechaniu na nią
w rozmowie", „Żaden bieg nie został jeszcze uruchomiony", „Ta sesja nie
zmieniła żadnego pliku".

`pustyStan()` nie rysuje już pustego nagłówka, gdy się go nie poda.

## Szeroki ekran — bez zmian, celowo

Przy 1920 px kompozytor i rozmowa mają **736 px** (miara czytelności), po
592 px pustki z każdej strony. To nie jest niedopatrzenie: wiersz o szerokości
1920 px jest nieczytelny, a rozciąganie kompozytora na całą szerokość oddala
narzędzia od pola. Tak samo robią okna czatu, do których Operator porównywał
poprzednią wersję.

## Trudna treść w rozmowie — wada niewidoczna dla zwykłego tekstu

Sprawdzenie długiego słowa bez spacji, adresu z parametrami i linii polecenia
pokazało, że **wypowiedzi uciekały poza krawędź i były nieczytelne**:
przy 390 px treść sięgała 618 px w oknie 390. Strona się przy tym **nie
przewijała**, więc nie dało się nawet dojrzeć, co tam jest — i żaden
z szesnastu warunków tego nie widział, bo formalnie nic nie wystawało poza
stronę.

Bloki techniczne (wywołania i wyniki narzędzi) były odporne od początku —
mają wymuszone łamanie. Zwykły tekst wypowiedzi go nie miał.

**Poprawka:** `overflow-wrap: anywhere` na wypowiedziach.

**Nowy warunek bramy (nr 16):** treść wypowiedzi nie wychodzi poza swoją
kolumnę — mierzone względem samej wypowiedzi, nie względem okna. To odróżnia
ten przypadek od zwykłego przepełnienia strony.

**Nowa próba:** `proba-trudnej-tresci.py` — 300 znaków bez spacji, adres
z trzydziestoma segmentami i polecenie o 809 znakach, na 390 i 1440 px.
Zwykły tekst tego nie ujawni: łamie się sam.

## Zestaw kontroli: dwadzieścia trzy pozycje

## Ognisko klawiatury uciekało z otwartego okna

Sprawdzenie, którego wcześniej nie robiłem: **czy tabulatorem da się wyjść
z okna modalnego**. Wynik przed poprawką: **15 z 25 kroków lądowało poza
oknem** — użytkownik klawiatury schodził do treści pod spodem, choć wzrokowo
okna nie opuścił. Kliknięcie w tę treść byłoby zablokowane nakładką, więc
ognisko trafiało tam, gdzie myszą nie da się sięgnąć.

Pułapka ogniska trafiła do wspólnego modułu `okno.js`, więc obejmuje **wszystkie**
okna naraz (panele, terminal, ustawienia, biblioteka). Lista elementów jest
liczona przy każdym naciśnięciu, bo zawartość okna się zmienia — lista pobrana
raz przy otwarciu pomijałaby przyciski, które pojawiają się po wczytaniu danych.

Po zamknięciu ognisko wraca tam, skąd okno otwarto.

### Trzy podejścia, zanim znalazłem przyczynę

Powrót ogniska nie działał i dwa razy poprawiałem nie to, co trzeba
(przeniesienie za bieżące zdarzenie, wartość zapasowa). Dopiero sprawdzenie,
czy `focus()` w ogóle działa na tym polu, pokazało prawdziwy powód:
**`document.activeElement` bywa `body`** — na przykład gdy okno otwarto
wywołaniem `click()` z kodu. `body` ogniska nie przyjmuje, więc „powrót"
prowadził donikąd. Teraz `body` jest traktowany jak brak miejsca powrotu.

**Wniosek:** przy trzeciej nieudanej poprawce warto sprawdzić założenie, a nie
poprawiać dalej. Pytanie „czy ta operacja w ogóle działa w tym miejscu?"
rozstrzygnęło sprawę w jednym pomiarze.

## Zestaw kontroli: dwadzieścia cztery pozycje

## Rola bez pokrycia: menu zapowiadane, ale bez sterowania

Menu deklarowało `role="menu"` i `role="menuitem"`, ale **nie obsługiwało
strzałek**. Czytnik ekranu zapowiada wtedy menu, użytkownik naciska strzałkę
i nic się nie dzieje — deklaracja obiecuje sterowanie, którego nie ma.

To ten sam rodzaj wady, co wcześniejsze `aria-selected` bez klasy stanu:
**atrybut dostępności opisuje coś, czego kod nie robi.** Wtedy rozjazd był
w drugą stronę (czytnik wiedział, wzrok nie); tu — czytnik zapowiada więcej,
niż moduł potrafi.

Dołożone: strzałka w dół i w górę z zawijaniem, `Home`, `End`. Escape już był.

## Widoczność ogniska — sprawdzona, bez zastrzeżeń

Poprawna kolejność tabulatora jest bezużyteczna, jeśli nie widać, na czym się
stoi. Pomiar: **20 kontrolek, wszystkie zmieniają wygląd po otrzymaniu
ogniska** (obrys, cień albo tło). To zasługa `podstawa.css` systemu, nie
modułu — ale sprawdzić trzeba było, bo moduł mógł to nadpisać przy wyciszaniu
kontrolek.

## Zestaw kontroli: dwadzieścia sześć pozycji

## Rzeczy napisane „na wszelki wypadek", teraz sprawdzone

### Brak magazynu przeglądarki

Kod trwałości i schowka ma obsługiwać brak `localStorage` jako **normalny
stan** (tryb prywatny, zablokowane dane witryny) — było to napisane, ale
nigdy nietestowane. Próba odcina magazyn **zanim moduł się uruchomi**
(dostęp rzuca wyjątkiem, jak w rzeczywistości).

Wynik: moduł się buduje, pole wpisu działa, karty dają się dodawać, panel
schowka otwiera się bez zawartości, **zero wyjątków**.

### Punkty orientacyjne i ograniczony ruch

Język `pl`, tytuł strony, `banner`, `main`, `tablist` z opisem „Otwarte
rozmowy", formularz jako „Nowe polecenie", panele boczne z własnymi opisami.
Punkty jednokrotne (`main`, `banner`) nie potrzebują opisu i go nie mają —
to poprawne, nie przeoczenie.

**Fałszywy alarm mojej kontroli:** zgłosiła „okno nadal animowane" przy
ograniczonym ruchu, bo czas animacji wynosił `0.001s`. To **standardowy sposób
wyłączania animacji** — ruchu nie widać, a zdarzenie zakończenia nadal się
odpala, więc kod nasłuchujący nie zawisa. Próg w mojej kontroli był wadliwy,
nie system. Szesnasty fałszywy alarm w tej sesji.

### Wada, którą sam wprowadziłem do uruchamiacza

Automatyczne wyrównanie nazw skleiło nazwę próby ze ścieżką pliku
(`"widoczność ogniska"proba-widocznosci-ogniska.py`), więc powłoka zgłosiła
brak argumentu zamiast wyniku kontroli. Wykryte natychmiast, bo zestaw
zgłosił „NIE PRZESZŁO: 1" bez sensownego powodu.

## Zestaw kontroli: dwadzieścia osiem pozycji

## Zestaw kontroli: z trzech minut na minutę

Po dołożeniu ostatnich prób zestaw urósł do **174 s**. To ten sam próg, który
raz już naprawiałem: kontrola, na którą trzeba czekać, przestaje być
uruchamiana **przed** zmianą, a wtedy nie chroni przed niczym.

Kontrole są od siebie niezależne (każda startuje własną przeglądarkę na
kopii podglądu), więc biegną teraz **równolegle po sześć**, a wypisywane są
w kolejności zgłoszenia — wynik czyta się identycznie.

**68 s zamiast 174 s**, wszystkie 27 pozycji przechodzą.

### Dowód, że nadal wykrywa

Szybszy uruchamiacz, który po przeróbce zawsze mówi „OK", byłby gorszy od
wolnego. Zepsułem więc celowo jedną rzecz w arkuszu (`overflow-wrap: anywhere`
→ `normal`, czyli zabezpieczenie przed uciekaniem długich ścieżek poza
krawędź) i uruchomiłem zestaw ponownie:

- kod wyjścia **1**,
- wskazana **właściwa** kontrola („trudna treść"),
- pozostałe 26 nadal OK — czyli nie zgłasza wszystkiego naraz.

Arkusz przywrócony z kopii.

### Wada, którą sam wprowadziłem po drodze

Zmienną sterującą nazwałem `RÓWNOLEGLE` — z polską literą. Powłoka nie
przyjmuje nazw spoza ASCII, więc uruchamiacz padał na `bad substitution`.
**`bash -n` tego nie wychwycił**, bo sprawdza składnię, a nie poprawność nazw
przy rozwijaniu. Wniosek na przyszłość: przy skryptach powłoki sam `bash -n`
nie jest dowodem — dowodem jest bieg.

## Powiększony tekst (200%) — i próba, która była ślepa

Norma dostępności wymaga, by treść dawała się używać po podwojeniu rozmiaru
pisma. Nigdy tego nie sprawdzałem. Wynik samego modułu jest dobry: przy 200%
**zero przewijania w poziomie, zero ucieczek treści**, pole wpisu i przycisk
wysyłki nadal widoczne.

Ciekawsza jest historia samej próby, bo dwa razy z rzędu **przechodziła bez
prawa do tego**.

### Pierwszy błąd: zła miara

Przepełnienie mierzyłem przez `scrollWidth` — a on widzi przepełnienie tylko
tam, gdzie treść jest **przycinana**. Przy `overflow: visible` tekst po prostu
wylewa się poza obrys i licznik przewijania pokazuje zero. Zamieniłem na
pomiar **rzeczywistego prostokąta tekstu** (`Range`) i porównanie go z obrysem
elementu.

### Drugi błąd: zły zakres

Po poprawce próba **nadal** przepuszczała celowo zepsuty element. Zamiast
zgadywać, policzyłem, co w ogóle ogląda:

```
{'button': 22, '.dp-zeton': 0, '.dp-karta h2': 0, 'label': 0}
```

Trzy z czterech wymienionych przeze mnie klas **nie istnieją w tym module** —
wypisałem je z pamięci o systemie, zamiast sprawdzić znacznik. Próba badała
więc wyłącznie przyciski, a moja „celowa wada" trafiała w klasę, której nie ma,
więc dowód skuteczności był pozorny.

Naprawa zgodna z wnioskiem z wcześniejszych fałszywych alarmów: **wiązać się ze
znaczeniem, nie z nazwą klasy**. Próba bierze teraz każdy widoczny element
zawierający wyłącznie tekst.

### Dowód w obie strony

Z celową wadą (`.dp-przycisk` zwężony do 40 px): zgłasza konkretne przyciski —
„Przegląd", „Do kolejki". Po przywróceniu arkusza: przechodzi. Dopiero to
uprawnia do policzenia tej pozycji jako kontroli.

**Wniosek ogólny:** próba, która nigdy nie zgłosiła wady, nie jest kontrolą,
tylko ozdobą. Ta dwa razy udawała kontrolę.

## Audyt selektorów: czy inne kontrole też badają pustkę

Odkrycie, że jedna próba wymieniała nieistniejące klasy, dotyczy nie tylko
tamtej próby — **każda kontrola mogła po cichu sprawdzać nic**. Selektor,
który nie trafia w żaden element, nie zgłasza błędu; po prostu zawsze
przechodzi.

`audyt-selektorow.py` wyłuskuje wszystkie selektory `dp-*`/`pilot-*` z kodu
kontroli (**25 pozycji**) i sprawdza każdy na żywej stronie.

### Osiemnasty fałszywy alarm — mój własny audyt

Pierwsza wersja zgłosiła pięć selektorów. **Wszystkie pięć okazało się
poprawne:**

- `.pilot-menu`, `.pilot-pineska`, `.pilot-zmiana`, `.dp-etykieta` — to
  **stany pojawiające się dopiero po zdarzeniu** (otwarte menu, przypięcie,
  zapisana zmiana, etykieta w panelu). Audyt klikał przyciski na oślep
  i po prostu do nich nie dotarł.
- `.dp-komunikat--blad` — o mało nie potwierdziłem tego zgłoszenia własnym
  `grep`em, bo dosłowny napis nie pada w kodzie **ani razu**. Klasa jest
  składana ze zmiennej: `dp-komunikat--${wariant}`, a wariant `'blad'`
  przekazywany jest w **dziewięciu** miejscach.

### Zaostrzenie

Selektor jest zjawą dopiero, gdy **nie trafia w nic na stronie ORAZ jego
rdzeń nie występuje w źródłach modułu**. Szukamy po rdzeniu (część przed
`--`), właśnie dlatego, że warianty bywają doklejane ze zmiennej.

Po zaostrzeniu: **25 selektorów, zero zjaw**.

### Dowód

Dopisanie do jednej z prób odwołania do `.dp-zeton` (klasa nieobecna w tym
module) — audyt wskazuje ją wraz z plikiem, w którym leży. Po przywróceniu
pliku (zgodność sumy kontrolnej potwierdzona) audyt przechodzi.

**Wniosek:** brak trafienia na stronie sam w sobie niczego nie dowodzi —
trzeba odróżnić stan jeszcze niewywołany od nazwy, której nigdzie nie ma.
Bez tego rozróżnienia audyt produkuje pięć fałszywych alarmów naraz i sam
staje się szumem.

## Zestaw kontroli: dwadzieścia dziewięć pozycji

## Czy kontrole widzą wyjątki w kodzie strony

Wyjątek w module unieważnia wynik każdej próby — warunek może formalnie
przejść, choć część kodu w ogóle się nie wykonała. Sprawdziłem, ile kontroli
tego pilnuje: **21 z 27 tak, sześć nie** — i były to akurat te pisane
najpóźniej (ognisko, jego widoczność, menu z klawiatury, orientacja,
odwzorowania, powiększenie).

### Dziewiętnasty fałszywy alarm — znowu mój wzorzec

Pierwsze wyszukanie zgłosiło, że **wszystkie** próby nasłuchują, ale żadna
nie zgłasza wyjątków. Lista obejmująca wszystko naraz to prawie zawsze wada
wzorca, nie kodu — i tak było: lista zbierająca nazywa się `bledy`, a mój
`grep` szukał innych nazw. Wyjątki są zgłaszane i przerywają próbę.

### Dwie wady, które sam wprowadziłem po drodze

1. **`None.append(...)`** — skrypt dopinający nasłuch nie znalazł nazwy listy
   w jednym pliku i wpisał linię „w ciemno". Wywaliłaby się dopiero przy
   wyjątku, po cichu, wewnątrz nasłuchu, a próba i tak pokazałaby wynik
   pozytywny. Skrypt pomija teraz plik, zamiast zgadywać.
2. **Nadpisana lista** — w `proba-widocznosci-ogniska.py` dopisywałem wyjątki
   do `bez_znaku`, które **niżej jest nadpisywane** wynikiem z przeglądarki
   (`bez_znaku = wynik['bez']`). Zebrane wyjątki ginęły bez śladu. Rozdzieliłem
   na dwie listy — jedna rzecz, jedno znaczenie.

Obie wady wyszły dopiero z **dowodu**, nie z przeglądu kodu: wstrzyknąłem do
modułu wyjątek, który nie psuje działania (`setTimeout(() => { throw … })`),
i sprawdziłem, które próby go zauważą. Za pierwszym razem pięć z sześciu.
Po naprawie **sześć z sześciu**; źródła przywrócone, sumy kontrolne zgodne.

**Wniosek:** dopięcie nasłuchu to nie to samo co posiadanie nasłuchu. Bez
wstrzyknięcia prawdziwego wyjątku obie te wady wyglądałyby na gotową robotę.

## Przegląd wyglądu na zrzutach — trzy szerokości

Zrzuty przy 1440, 1100 i 768 px, obejrzane, nie tylko zrobione.

### Dwudziesty fałszywy alarm — mój odczyt zrzutu

Zapisałem, że pole polecenia ma ~1020 px i jest za szerokie. **Nieprawda.**
Mierzyłem w pikselach obrazu (2000 px szerokości podglądu), a nie w pikselach
układu (1440). Po przeliczeniu pole ma **734 px** — dokładnie tę samą miarę
co kolumna rozmowy (46 rem). Nic nie zmieniałem.

Wniosek: przy odczycie zrzutu **najpierw przelicz skalę**, inaczej każdy pomiar
jest zawyżony o współczynnik podglądu.

### Dwie prawdziwe usterki

**Chip katalogu mówił innym trybem niż reszta rzędu.** Pięć chipów wracało do
rzeczownika (`środowisko`, `uprawnienia`, `model`, `wysiłek`, `widok`), jeden
do polecenia (`wybierz katalog`). W rzędzie sześciu etykiet jeden inny tryb
czyta się jak usterka. Polecenie zostało w podpowiedzi, na chipie jest
`katalog`.

**Kwota była zapisana po angielsku.** `toFixed` daje kropkę dziesiętną
niezależnie od języka interfejsu, więc nagłówek pokazywał `0.0000 USD`
w otoczeniu polskiego tekstu. Teraz `Intl.NumberFormat('pl-PL')` w obu
miejscach (nagłówek i `api.js`): **`0,0000 USD dziś`**.

### Co sprawdziłem i uznałem za poprawne

`Z narzędziami` wygląda na niespójność (jedyna wielka litera w rzędzie), ale
to **wartość**, nie zastępnik: chip widoku zawsze ma wybrany tryb, podczas gdy
pozostałe czekają na ustawienie. Po wybraniu modelu czy środowiska tamte też
pokażą wartości. Zostawione bez zmian.

## Odpowiedź modelu nie była formatowana — regres funkcjonalny

Zrzut okna z prawdziwą rozmową (odpowiedź przechwycona, **bez zużywania biegu
modelu**) pokazał wadę, której żadna z 29 kontroli nie widziała: **treść
odpowiedzi trafiała do okna surowa**. Gwiazdki `**Po pierwsze**` widoczne
dosłownie, płotki bloku kodu wypisane w linii, wszystkie akapity sklejone
w jeden blok.

To nie kwestia gustu, tylko **regres wobec produkcji**: `eadmin.js` ma
`renderujTresc` — bloki kodu z przyciskiem „kopiuj", kod w linii, pogrubienia,
nagłówki, listy, akapity. Przebudowa tego nie przeniosła.

### Przeniesienie, nie wymyślanie

Zgodnie z regułą Operatora („budujesz z gotowych elementów") logika została
**przeniesiona z produkcji** do `przebudowa-modulu/js/tresc.js` bez zmian zakresu. Zmieniły
się wyłącznie klasy — z własnych `ea-*` na komponenty systemu — oraz dwie
rzeczy wynikające z porządku modułu:

- przycisk „kopiuj" to `dp-przycisk dp-przycisk--cichy`, nie własny kształt;
- nieudany zapis do schowka **mówi o tym wprost** („nie udało się") zamiast
  udawać sukces; schowek bywa niedostępny bez zgody albo bez bezpiecznego
  połączenia.

Wpięte w dwóch miejscach: wypowiedź i tok rozumowania.

### Cztery nazwy żetonów wzięte z głowy — i piąta, starsza

Pisząc arkusz do nowej treści użyłem `--dp-tlo-2`, `--dp-linia`, `--dp-czas-2`
i `--dp-krzywa`. **Żaden z nich nie istnieje.** Prawdziwe to
`--dp-powierzchnia-2`, `--dp-obrys`, `--dp-czas-szybki`,
`--dp-krzywa-standard`.

Żeton-zjawa nie zgłasza błędu: przeglądarka po cichu pomija całą właściwość,
więc element traci tło albo zaokrąglenie i **nic tego nie sygnalizuje**.
Sprawdzenie całego arkusza ujawniło jeszcze jeden, **starszy niż dzisiejsza
zmiana**: `--dp-r-mikro` w kresce logo (poprawione na `--dp-r-xs`, najmniejszy
istniejący promień).

### Dwie nowe kontrole, obie udowodnione

- **`sprawdz-zetony.py`** — 34 żetony systemu użyte w module, każdy istnieje.
  Dowód: dopisanie `var(--dp-nie-istnieje)` → wskazany wraz z numerem wiersza.
- **`proba-formatowania.py`** — sprawdza pogrubienie, kod w linii, blok kodu
  z przyciskiem, nagłówek, listę i rozdzielone akapity. Dowód: cofnięcie
  formatowania → siedem zgłoszeń naraz.

**Wniosek:** 29 kontroli przechodziło, a okno pokazywało surowy Markdown.
Żadna z nich nie patrzyła na to, co Operator widzi **po odpowiedzi modelu** —
bo dotąd oglądałem głównie stan pusty. Zrzut z treścią był jedynym sposobem,
żeby to zobaczyć.

## Zestaw kontroli: trzydzieści jeden pozycji

## Podwójny czat z treścią — dwie wady i jeden fałszywy alarm

Dotąd oglądałem stan pusty. Zrzut podwójnego czatu **z treścią w obu
kolumnach** ujawnił dwie rzeczy, których nie widziała żadna z 31 kontroli.

### Dwudziesty pierwszy fałszywy alarm

Pierwszy pomiar pokazał, że kliknięcie „Drugi czat" **nie otwiera kolumny**.
Zanim to zgłosiłem, sprawdziłem kod: przy jednej karcie przycisk **ma**
otwierać menu („Brak drugiej karty — otwórz nową"), a nie pustą kolumnę.
Moja próba klikała i od razu oczekiwała kolumny. Zachowanie poprawne,
wada była w próbie.

### Karty nazywały się identycznie

Nazwa karty pochodziła z zegara: `Rozmowa 18:45`. Dwie karty otwarte w tej
samej minucie dostawały **tę samą nazwę** — w pasku kart i w menu wyboru
drugiego czatu nie dało się ich rozróżnić.

Produkcja rozwiązuje to od dawna (`eadmin.js`: `tekst.slice(0, 42)`) —
pierwsze polecenie nadaje karcie nazwę. Przebudowa tego nie przeniosła.
Przeniesione.

### Pasek tytułu zjadał rozmowę

Reguła siatki kolumny zakłada **dwa** wiersze (rozmowa, kompozytor). Kolumna
drugiego czatu ma **trzy** dzieci, bo ma własny pasek tytułu — więc całą wolną
przestrzeń zabierał nagłówek:

```
przed:  pasek 361 px | rozmowa 245 px | kompozytor 191 px
po:     pasek  56 px | rozmowa 550 px | kompozytor 191 px
```

Na zrzucie wyglądało to jak „treść zepchnięta na dół w prawej kolumnie".
Odczytałem to jako różne wyrównanie treści — **pomiar pokazał co innego**:
treść w obu kolumnach zaczynała się 24 px od góry swojego strumienia, tylko
sam strumień był w kolumnie B dwa i pół raza niższy. Bez pomiaru poprawiłbym
nie to, co trzeba.

### Nowa kontrola, udowodniona dwukrotnie

`proba-kolumn-duo.py` sprawdza jedno i drugie. Dowód przez cofnięcie:

- bez reguły siatki → „kolumny dzielą wysokość inaczej: różnica 396 px";
- bez przemianowania → „karta nie przemianowana pierwszym poleceniem:
  «Rozmowa 18:49»".

Po przywróceniu obu — próba przechodzi, sumy kontrolne plików zgodne.

## Zestaw kontroli: trzydzieści dwie pozycje

## Cztery pola czytane z niewłaściwych nazw — okno pokazywałoby pustkę

Najpoważniejsze znalezisko przebudowy. Zrzut rozmowy **z wywołaniami narzędzi**
(stan, którego dotąd nie oglądałem) pokazał puste pudełko narzędzia i końcową
odpowiedź wciśniętą do środka cudzego wpisu.

Po sprawdzeniu w kodzie **zaplecza** — nie w moim wyobrażeniu o nim — okazało
się, że moduł czyta cztery rzeczy z niewłaściwych nazw:

| moduł czytał | zaplecze wysyła | skutek u Operatora |
|---|---|---|
| `wejscie` przez `JSON.parse` | gotowy napis (`_skrot_wejscia -> str`) | puste pudełko narzędzia |
| `wynik` | `skrot` | wyniki narzędzi zawsze puste |
| `tresc` | `tekst` | **pusta odpowiedź Pilota** |
| doklejanie po `autor === 'pilot'` | — | odpowiedź wpadała do pudełka narzędzia |

Żadna z nich nie powoduje wyjątku. Pole jest po prostu `undefined`, więc
wszystkie 32 kontrole przechodziły, a okno z prawdziwym zapleczem pokazywałoby
puste ramki i **żadnej odpowiedzi**.

### Dlaczego moje próby tego nie widziały

Bo same wysyłały pola, których oczekiwał moduł. Próba pisana pod własny kod
potwierdza wyłącznie zgodność kodu z samym sobą. Dwudziesty drugi fałszywy
alarm z tej samej okolicy: zgłosiłem „wyniki narzędzi nie są renderowane",
a to moja próba wysyłała `wynik` zamiast `wynik_narzedzia` — moduł nasłuchiwał
poprawnie.

### Naprawa

`wejscie` obsługuje teraz **oba kształty**, bo oba zaplecza wysyłają inaczej:
`hub_eadmin.py` — gotowy napis, `_eadmin_strumien.py` — surowy obiekt.
Doklejanie tekstu wymaga, by ostatni wpis był zwykłą wypowiedzią (`!rodzaj`),
a nie czymkolwiek z `autor: 'pilot'`.

### Nowa kontrola, dowód czterokrotny

`proba-pol-zaplecza.py` używa **dokładnie** nazw zdarzeń i pól z zaplecza,
w obu wariantach `wejscie`. Każdą z czterech wad przywróciłem osobno:

- `wejscie` → „ścieżka narzędzia niewidoczna";
- `skrot` → „2 pudełek narzędzia bez treści", „wynik niewidoczny";
- `tekst` → „treść odpowiedzi niewidoczna";
- doklejanie → „odpowiedź wpadła DO ŚRODKA pudełka narzędzia".

Czwartej próba **początkowo nie łapała**: wada ujawnia się tylko, gdy tekst
następuje bezpośrednio po wywołaniu narzędzia, bez wyniku pomiędzy. Dołożyłem
ten układ do próby — dopiero wtedy dowód był pełny.

**Wniosek:** kontrola napisana pod własne wyobrażenie o zapleczu jest warta
tyle, co brak kontroli. Nazwy pól bierze się z kodu zaplecza, nie z pamięci.

## Zestaw kontroli: trzydzieści trzy pozycje

## Audyt nazw pól — i lekcja o szerokości kontroli

Skoro cztery pola naraz były czytane z niewłaściwych nazw, ta sama wada mogła
siedzieć gdzie indziej. Napisałem audyt porównujący **każde pole czytane
z danych zaplecza** z kodem zaplecza.

**Bilans pierwszej wersji: siedem zgłoszeń, siedem fałszywych alarmów.**

- `aktywnaId`, `drugaId` — stan własny modułu (zapis w przeglądarce);
- `clone` — metoda `Response` przeglądarki;
- `isFinal`, `results`, `resultIndex`, `error` — interfejs rozpoznawania mowy;
- `bajtow` — pole, które **moduł sam buduje** w `udostepnienia.js`.

Kontrola z takim bilansem jest szumem: przy siedmiu fałszywych alarmach
ósme, prawdziwe zgłoszenie utonie razem z nimi.

### Zawężenie zamiast porzucenia

Audyt sprawdza teraz **jedno miejsce, w którym wady naprawdę wystąpiły** —
pola zdarzeń strumienia, i tylko w plikach, które ten strumień obsługują.
`mowa.js` nazywa swoje zdarzenia tak samo, ale ich nadawcą jest przeglądarka,
nie zaplecze; to była przyczyna trzech z siedmiu fałszywych alarmów.

Zbiór pól zdarzeń jest **zamknięty i wypisany w zapleczu wprost**, więc
rozstrzygnięcie jest jednoznaczne — inaczej niż przy dowolnej odpowiedzi JSON.

Wynik: **7 pól, wszystkie pochodzą z zaplecza.** Dowód: podmiana `skrot`
na nieistniejące `wynik_koncowy` → wskazane wraz z plikiem.

**Wniosek:** zakres kontroli dobiera się tak, by rozstrzygnięcie było
jednoznaczne. Kontrola „o wszystkim" nie jest ostrożniejsza od wąskiej —
jest mniej użyteczna, bo uczy ignorowania własnych zgłoszeń.

## Zestaw kontroli: trzydzieści cztery pozycje

## Panele z treścią — „kolubryny" i dwa języki w jednej liście

Panele też oglądałem dotąd wyłącznie w kodzie i przez próby funkcjonalne.
Zrzuty wszystkich dziewięciu pokazały dwie wady, obie nazwane wcześniej przez
Operatora wprost.

### „Kolubryny": wiersz dziennika na 148 px

`dp-karta` to komponent **bloku treści** — ma odstęp `--dp-od-6`, słuszny dla
karty z zawartością, ale nie dla wiersza o dwóch linijkach. W oknie mieściło
się **siedem** pozycji dziennika.

System **nie ma komponentu wiersza listy** (`dp-lista-opisowa` to lista
definicji, nie klikalne pozycje) — kolejna pozycja w `braki-systemu.md`.
Nie tworzę własnego komponentu: gęstość ustawia warstwa układu, czyli to,
za co `modul.css` odpowiada.

**67 px zamiast 148, dziesięć pozycji zamiast siedmiu.** Opis skrócony do
jednej linii, całość zostaje w podpowiedzi.

### Dwa języki w jednej liście

Dziennik wypisywał surowe nazwy wewnętrzne — `biblioteka-usun`,
`biblioteka-zapis` — tuż obok ludzkich `Bieg · domyślny`. Zbiór nazw
**sprawdziłem na żywym dzienniku** (200 wpisów: poza biegami występują trzy
typy), zamiast wypisywać je z kodu zaplecza „na wszelki wypadek". Nieznany typ
wypisujemy bez zmian — zgadywanie brzmienia byłoby gorsze od surowej nazwy.

### Wada, którą sam wprowadziłem

Słownik nazw wstawiłem **do środka literału obiektu** `api` — moduł przestał
się budować z błędem `Unexpected identifier`. Moje sprawdzenie liczyło
wystąpienia kotwicy, ale nie sprawdzało, **gdzie** ta kotwica leży: komentarz
sekcji, którego użyłem, znajdował się wewnątrz obiektu.

Wykryte natychmiast, bo próba nie mogła doczekać się kompozytora. Wniosek:
przy wstawianiu na „poziom modułu" kotwiczyć się o deklarację na tym poziomie
(tu: `const PODSTAWA`), nie o komentarz — komentarz może być wszędzie.

### Nowa kontrola, dowód dwukrotny

`proba-gestosci.py`: wysokość wiersza, liczba pozycji mieszczących się w oknie
i brak surowych nazw. Cofnięcie gęstości → „w oknie mieści się 8 pozycji";
cofnięcie słownika → „surowe nazwy wewnętrzne: biblioteka-usun,
biblioteka-zapis".

## Zestaw kontroli: trzydzieści pięć pozycji

## Biblioteka: skrypt zapisywany pismem proporcjonalnym

Pole „Treść skryptu" używało zwykłego pisma interfejsu. Kod w takim kroju
jest nieczytelny — wcięcia i spacje nie zgadzają się z tym, co Operator
zobaczy w powłoce, a błąd w odstępie jest niewidoczny.

Pole dostało krój o stałej szerokości (`--dp-ff-mono`, ten sam co bloki kodu
w rozmowie), stały skok tabulatora i **wyłączone podpowiedzi pisowni** —
podkreślanie każdej nazwy polecenia na czerwono w edytorze skryptów to szum.

Kontrolę dopiąłem do **istniejącej** `proba-biblioteki.py`, zamiast dokładać
kolejną pozycję do zestawu: zestaw ma rosnąć znaczeniem, nie liczbą plików.

Dowód: bez klasy pola kodu próba zgłasza
`"ibm plex sans", "segoe ui", system-ui` i nie przechodzi; po przywróceniu —
`"ibm plex mono", "cascadia mono", consolas`.

## Panele: cztery wady w stanach z treścią

### Panel zadań pokazywał surowe identyfikatory

Tytułem był `eadm-mtiznsev-g0po07` — dla Operatora ciąg bez znaczenia. Zaplecze
podaje przy tym **komplet**: model, czas, stan, tury, koszt, liczbę zmienionych
plików i `mozna_cofnac`. Wszystko to ginęło.

Teraz: `Bieg · domyślny` z opisem
`2026-08-30 21:03 · zakończony · 6 tur · 0,5978 USD · /opt/danaco · eadm-…`.
Identyfikator zostaje w opisie, bo bywa potrzebny przy zgłoszeniu — ale nie
jest nazwą.

### „Cofnij zmiany" oferowane przy biegach, których nie da się cofnąć

Zaplecze zwraca `mozna_cofnac` i dla **89 ze 100** biegów odmawia. Panel
proponował działanie przy każdym — kliknięcie kończyło się komunikatem
o odmowie. Przycisk, który zawsze odmawia, uczy Operatora, że panel kłamie.

Niedostępne działanie jest teraz wyłączone i traci wariant „niebezpieczny":
czerwony przycisk przy każdym wierszu przyciągał wzrok do czynności, której
i tak nie można wykonać, i zagłuszał te wiersze, gdzie była możliwa.
Powód braku jest w podpowiedzi, nie w komunikacie po kliknięciu.

**Skutek uboczny, złapany przez zestaw:** `proba-cofania.py` klikała pierwszy
przycisk z brzegu i po tej zmianie trafiała w wyłączony. Poprawiona — bierze
pierwszy **czynny** i sprawdza, że czynnych jest tyle, ile zaplecze przewiduje.

### Stan normalny wyglądał jak awaria

Panel „Pliki sesji" wywoływał zaplecze bez sesji, łapał jego wyjątek i malował
**czerwony komunikat błędu**. A brak sesji to stan normalny nowej karty.
Panel deklaruje teraz `warunek`, sprawdzany **przed** wywołaniem zaplecza,
i pokazuje wskazówkę: „Ta karta nie ma jeszcze sesji — wydaj polecenie, żeby
ją założyć."

`proba-stanow.py` sprawdza wszystkie sześć paneli listowych: żaden nie ma
prawa krzyczeć błędem na świeżej karcie ani być pusty bez wskazówki.

### Dwa sposoby zamykania w jednym oknie

Panel zamykał się **napisem** „Zamknij", a drugi czat i tablice — ikoną ✕.
Teraz wszędzie ikona, z nazwą w `aria-label`, więc czytnik ekranu nadal mówi
„Zamknij". Próba sprawdza też, że ikona **naprawdę zamyka**, a nie tylko
wygląda.

Przy okazji jednostki: `Rozmiar pisma rozmowy (px)` obok `Limit czasu biegu (s)`
— wcześniej jedna etykieta miała jednostkę, druga nie.

## Zestaw kontroli: trzydzieści osiem pozycji

## Tablice: hierarchia nagłówków i dwudziesty drugi fałszywy alarm

### Fałszywy alarm: „zbłąkany ✕ w lewej kolumnie"

Na zrzucie zobaczyłem ikonę zamknięcia w rogu kolumny rozmowy, gdzie nic
takiego nie ma prawa być. Zanim cokolwiek ruszyłem, wypisałem **wszystkie**
widoczne przyciski z tej strefy i zrobiłem wycinek rogu w powiększeniu.
Nie ma tam nic. Źle odczytałem zrzut — poprawka usunęłaby element, który
nie istnieje.

### Prawdziwa wada: nagłówek pustego stanu przebijał tytuł sekcji

„Tablice puste" miało **30 px**, a tytuł samej sekcji „Tablice" — **15 px**.
Dwa razy większy napis o tym, że nic tu nie ma, niż nazwa tego, po co się
kolumnę otwiera.

Powitanie w kolumnie rozmowy jest głównym pustym stanem okna i ma prawo być
duże; pusty stan kolumny bocznej jest drugorzędny. Teraz 17 px przy tytule
15 px.

`proba-hierarchii.py` sprawdza tę relację i to, czy pusty stan mówi, **skąd
bierze się treść** — sam napis „pusto" zostawia Operatora bez następnego kroku.
Dowód: po cofnięciu reguły próba zgłasza „nagłówek pustego stanu 30 px
przebija tytuł sekcji 15 px".

## Zestaw kontroli: trzydzieści dziewięć pozycji
