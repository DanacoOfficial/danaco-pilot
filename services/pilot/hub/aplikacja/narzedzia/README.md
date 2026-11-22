<!-- Copyright (c) 2026 Danaco Official | Danaco Holding Group Sp. z o.o. All rights reserved. -->
<!-- Use is subject to license terms: see the LICENSE file or https://www.danaco-group.pl -->
<!-- https://github.com/DanacoOfficial | support@danaco-group.pl -->
# Narzędzia kontroli — Danaco Hub

## Cel
Narzędzia kontroli Danaco Hub: każde mierzy jedną rzecz (tokeny, kontrast, dostępność, struktura, ładunek, pamięć, responsywność) albo wykonuje jedną zmianę porządkową czy porównanie, na kopii roboczej serwowanej przez `serwer_podgladu.py`, bez dotykania instancji produkcyjnej. Grupy funkcji: pomiar, zmiana, porównanie, wszystko naraz (sekcje niżej).

## Kto korzysta
Programista Hub i hak `../.githooks/pre-commit` (kontrola budowy, ucieczek, tokenów, składni powłok); skróty `npm run <nazwa>` w `../package.json`. Katalog zostaje płaski: narzędzia pomiaru importują `serwer_podgladu` po nazwie i liczą katalog aplikacji jako `Path(__file__).parent.parent`.

## Wywołanie
Z katalogu `services/pilot/hub/aplikacja`: `python3 narzedzia/<narzędzie>.py [port]`, np. `python3 narzedzia/kontrola-tokenow.py`; cała bateria: `bash narzedzia/kontrola-pelna.sh` (`npm run bateria`).

## Wykaz
| Plik/katalog | Rola | Kto tworzy | Trwały |
|---|---|---|---|
| `README.md` | ten opis | programista | tak |
| `domknij-catch.py` | zmiana: zamienia puste bloki `catch` na zapis do dziennika usterek | programista | tak |
| `domknij-daty.py` | zmiana: przekierowuje formatowanie dat do modułu dat (`zrodlo/daty.js`) | programista | tak |
| `kandydaci-modulow.py` | pomiar: funkcje w sześciu dużych plikach bez zależności od drzewa dokumentu — wykaz miejsc do wyjęcia | programista | tak |
| `kontrola-budowy.py` | pomiar: czy oba wyniki budowy odpowiadają źródłom w `zrodlo/` (suma SHA-256) | programista | tak |
| `kontrola-dostepnosci.py` | pomiar: pełny zestaw reguł axe-core, 18 widoków × 2 motywy | programista | tak |
| `kontrola-kontrastu.py` | pomiar: pary barw poniżej progu WCAG AA — po parach, nie po węzłach | programista | tak |
| `kontrola-ladunku.py` | pomiar: żądania i bajty przy starcie, zasoby pobierane wielokrotnie | programista | tak |
| `kontrola-martwych.py` | pomiar: funkcje zadeklarowane i nigdy nie wołane w sześciu dużych plikach | programista | tak |
| `kontrola-miary.py` | pomiar: długość wiersza tekstu ciągłego oraz liczbę bloków, które zdążył obejrzeć w każdym widoku | programista | tak |
| `kontrola-modulow.py` | pomiar: postęp paczki FUND-02: udział modułów ES, znaczniki `<script>`, odwołania do warstwy zgodności | programista | tak |
| `kontrola-odmontowania.py` | pomiar: czy drugie przejście po tych samych zakładkach dokłada węzły (`K-10`) | programista | tak |
| `kontrola-pamieci.py` | pomiar: czy serwer unieważnia kopię przeglądarki sam (`Last-Modified`, `304`) | programista | tak |
| `kontrola-pelna.sh` | wszystko naraz: pełna bateria kontroli po kolei, nigdy równolegle; kod 0 albo 1 | programista | tak |
| `kontrola-przeladowan.py` | pomiar: koszt przeładowań magazynu po starcie — przy powrocie do okna i w cyklu | programista | tak |
| `kontrola-responsywnosci.py` | pomiar: przewijanie poziome, elementy poza prawą krawędzią, cele dotykowe | programista | tak |
| `kontrola-skladni-powlok.py` | pomiar: składnia bloków `<script>` wpisanych wprost w powłoki | programista | tak |
| `kontrola-struktury.py` | pomiar: `h1`, `main`, punkty orientacyjne, pola bez etykiety, droga Tab do treści | programista | tak |
| `kontrola-tokenow.py` | pomiar: nazwy `var(--*)` użyte minus zdefiniowane, osobno dla każdej warstwy | programista | tak |
| `kontrola-ucieczek.py` | pomiar: wartości wstawiane do łańcucha JS w atrybucie zdarzenia bez ucieczki javascriptowej | programista | tak |
| `kontrola-warstw.py` | pomiar: czy każda z trzech powłok wstaje, ile ma treści, czym maluje, czy nie brakuje jej pliku, czy nazwy z granicy modułów stanęły na `window` i czy **działają** (wywołania próbne) | programista | tak |
| `normalizuj-skale.py` | zmiana: sprowadza wartości wpisane wprost do skal kanonu — przebiegi `promienie`, `pismo`, `warstwy`, `przejscia`; domyślnie sucho, zapis po `--zapisz` | programista | tak |
| `podsumuj-stylelint.py` | porównanie: zwięzłe podsumowanie raportu stylelint w formacie JSON | programista | tak |
| `porownaj-zrzuty.py` | porównanie: różnica piksel po pikselu między dwoma zestawami zrzutów | programista | tak |
| `serwer_podgladu.py` | wspólne: serwer katalogu roboczego na wolnym porcie emulujący zachowania `serwer_hub.py` (importowany po nazwie przez narzędzia pomiaru) | programista | tak |
| `sprawozdanie-do-html.py` | porównanie: dokument Markdown do czytania w przeglądarce — jeden samodzielny plik w barwach aplikacji | programista | tak |
| `test-wstrzykniecia.py` | pomiar: ładunki wrogie przez obie ścieżki renderowania odpowiedzi modelu | programista | tak |
| `wzorzec-instrukcji.py` | porównanie: wzorzec instrukcji dla silnika — zapis przed zmianą, porównanie po niej | programista | tak |
| `zawez-kroje.py` | zmiana: zawęża kroje do znaków, które aplikacja składa, i sprawdza pokrycie po zawężeniu; domyślnie sucho, zapis po `--zapisz` | programista | tak |
| `zrzuty-kontrolne.py` | porównanie: zrzuty osiemnastu widoków w obu motywach + wartości tokenów zmierzone w przeglądarce | programista | tak |
Każde narzędzie mierzy jedną rzecz i podaje liczbę, którą da się porównać
z poprzednim przebiegiem. Wszystkie serwują katalog roboczy na wolnym porcie
przez `serwer_podgladu.py` i **nie dotykają instancji produkcyjnej**.

`serwer_podgladu.py` emuluje te zachowania `serwer_hub.py`, które zmieniają
wynik pomiaru: odchudzanie `vault.json` (bez `ocr_text`), gzip oraz rewalidację
plików statycznych (`Last-Modified`, `304` przy niezmienionym pliku). Każde
z nich zostało dołożone po tym, jak pomiar bez niego wyszedł fałszywie —
ładunek zawyżony o rząd wielkości, a zachowanie pamięci podręcznej odwrotne
niż w produkcji. Rig, który nie emuluje produkcji, mierzy sam siebie.

Zależności: `npm install` (Vite, TypeScript, stylelint, eslint, axe-core) oraz
Playwright po stronie Pythona. Skróty: `npm run <nazwa>` — wykaz w `package.json`.

**Po każdej zmianie w `zrodlo/` trzeba zbudować:** `npm run buduj` — dwa wyniki,
`assets/zbudowane/podstawa.js` (Hub) i `assets/zbudowane/parsery.js` (Hub
i E-Admin). Oba leżą w repozytorium, bo aplikacja nie ma kroku wdrożeniowego —
serwer oddaje pliki wprost z katalogu roboczego.

## Pomiar

| Plik | Mierzy | Stan oczekiwany |
|---|---|---|
| `kontrola-tokenow.py` | nazwy `var(--*)` użyte minus zdefiniowane, osobno dla każdej warstwy | różnica pusta |
| `kontrola-kontrastu.py` | pary barw poniżej progu WCAG AA — po parach, nie po węzłach | 0 węzłów |
| `kontrola-dostepnosci.py` | pełny zestaw reguł axe-core, 18 widoków × 2 motywy | 0 naruszeń |
| `kontrola-struktury.py` | `h1`, `main`, punkty orientacyjne, pola bez etykiety, droga Tab do treści | `h1` = 1, `main` = 1 |
| `kontrola-odmontowania.py` | czy drugie przejście po tych samych zakładkach dokłada węzły (`K-10`) | 0 — spełnione |
| `kontrola-miary.py` | długość wiersza tekstu ciągłego oraz liczbę bloków, które zdążył obejrzeć w każdym widoku | ≤ 75 znaków, żaden widok nie pusty |
| `kontrola-ladunku.py` | żądania i bajty przy starcie, zasoby pobierane wielokrotnie | `vault.json` raz |
| `kontrola-responsywnosci.py` | przewijanie poziome, elementy poza prawą krawędzią, cele dotykowe | po zerach |
| `test-wstrzykniecia.py` | ładunki wrogie przez obie ścieżki renderowania odpowiedzi modelu | 20 przypadków, 0 niepowodzeń |
| `kontrola-warstw.py` | czy każda z trzech powłok wstaje, ile ma treści, czym maluje, czy nie brakuje jej pliku, czy nazwy z granicy modułów stanęły na `window` i czy **działają** (wywołania próbne) | trzy powłoki bez braków |
| `kontrola-budowy.py` | czy oba wyniki budowy odpowiadają źródłom w `zrodlo/` (suma SHA-256) | zgodne |
| `kontrola-ucieczek.py` | wartości wstawiane do łańcucha JS w atrybucie zdarzenia bez ucieczki javascriptowej | 0 |
| `kontrola-skladni-powlok.py` | składnia bloków `<script>` wpisanych wprost w powłoki | wszystkie parsują się |
| `kontrola-pamieci.py` | czy serwer unieważnia kopię przeglądarki sam (`Last-Modified`, `304`) | 200 → 304 → 200 |
| `kontrola-modulow.py` | postęp paczki FUND-02: udział modułów ES, znaczniki `<script>`, odwołania do warstwy zgodności | liczby mają maleć (poza udziałem modułów) |
| `kandydaci-modulow.py` | funkcje w sześciu dużych plikach bez zależności od drzewa dokumentu — wykaz miejsc do wyjęcia | rozpoznanie, nie bramka |
| `kontrola-martwych.py` | funkcje zadeklarowane i nigdy nie wołane w sześciu dużych plikach | rozpoznanie, nie bramka |

## Zmiana

| Plik | Robi |
|---|---|
| `normalizuj-skale.py` | sprowadza wartości wpisane wprost do skal kanonu — przebiegi `promienie`, `pismo`, `warstwy`, `przejscia`; domyślnie sucho, zapis po `--zapisz` |
| `domknij-catch.py` | zamienia puste bloki `catch` na zapis do dziennika usterek |
| `domknij-daty.py` | przekierowuje formatowanie dat do modułu dat (`zrodlo/daty.js`) |
| `zawez-kroje.py` | zawęża kroje do znaków, które aplikacja składa, i sprawdza pokrycie po zawężeniu; domyślnie sucho, zapis po `--zapisz` |

## Porównanie

| Plik | Robi |
|---|---|
| `zrzuty-kontrolne.py` | zrzuty osiemnastu widoków w obu motywach + wartości tokenów zmierzone w przeglądarce |
| `porownaj-zrzuty.py` | różnica piksel po pikselu między dwoma zestawami zrzutów |
| `podsumuj-stylelint.py` | zwięzłe podsumowanie raportu stylelint w formacie JSON |
| `sprawozdanie-do-html.py` | dokument Markdown do czytania w przeglądarce — jeden samodzielny plik w barwach aplikacji |

Zmienna `DANACO_ZRZUTY_KORZEN` pozwala wskazać `zrzuty-kontrolne.py` kopię
roboczą Gita ze stanem sprzed zmiany; dane runtime dociągane są wtedy
z katalogu produkcyjnego, bo do repozytorium nie należą.

## Wszystko naraz

`bash narzedzia/kontrola-pelna.sh` (albo `npm run bateria`) przechodzi całą baterię
**po kolei, nigdy równolegle** — dwa Chromium liczące axe na drzewie ośmiu tysięcy
węzłów wchodzą sobie w drogę. Trwa kilkanaście minut, kończy się jednym zdaniem
i kodem wyjścia.

## Stan odniesienia — 9 września 2026

Liczby, poniżej których nie wolno zejść. Regresja w którejkolwiek oznacza,
że ostatnia zmiana coś zepsuła.

```
tokeny             0 nazw bez definicji w trzech warstwach
stylelint          kod wyjścia 0
eslint             0 błędów
składnia           wszystkie pliki .js parsują się
warstwy            Hub, E-Admin, terminal — trzy na trzy
wstrzyknięcie      20 przypadków, 0 niepowodzeń
kontrast           0 węzłów, 0 par barw (18 widoków × 2 motywy)
dostępność         0 naruszeń axe (18 widoków × 2 motywy)
struktura          h1 = 1, main = 1, 0 pól bez etykiety, Tab do treści = 6
miara wiersza      0 bloków powyżej 75 znaków
ładunek            95 żądań, ~1 580 KiB, vault.json raz
responsywność      390 / 834 / 1600 px — 0 poza widokiem, 0 celów poniżej progu
```

## Uwagi z praktyki

- **Zakres pomiaru decyduje o wartości wyniku.** Wykaz widoków jest jeden dla
  wszystkich narzędzi (`serwer_podgladu.WIDOKI_GLOBALNE`, osiemnaście pozycji —
  tyle samo co `GLOBAL_TABS` w powłoce). Zawężenie go do ośmiu dawało w tej sesji
  „zero naruszeń", które było prawdą o tych ośmiu i nieprawdą o aplikacji.
- **Plama półprzezroczysta nie ma jednego tła.** Kontrast na niej liczy się na
  ZŁOŻENIU, a nie na tokenie: ta sama plama błędu nad panelem i nad jaśniejszym
  wierszem listy daje dwa różne tła. `kontrola-kontrastu.py` podaje barwę faktyczną
  zmierzoną w przeglądarce — i dlatego wykrywa to, czego rachunek na tokenach nie widzi.
- **Jeden przebieg naraz.** Dwa Chromium liczące axe na drzewie ośmiu tysięcy
  węzłów wchodzą sobie w drogę i kończą się przekroczeniem czasu.
- **Jednostka `ch` to nie znak.** Szerokość cyfry „0" w Inter to 0,64 em,
  a przeciętna litera ma 0,47 em — jeden `ch` mieści około 1,4 znaku.
  `kontrola-miary.py` liczy średnią z rzeczywistej treści, nie z zera.
- **Cel dotykowy to obszar aktywny, nie ramka.** `getBoundingClientRect`
  nie widzi rozszerzenia pseudoelementem; `kontrola-responsywnosci.py`
  sprawdza sąsiedztwo przez `elementFromPoint`, zgodnie z wyjątkiem odstępu
  z WCAG 2.5.8.
- **Render jest powtarzalny.** Dwa przebiegi `zrzuty-kontrolne.py` na niezmienionym
  drzewie dają 0,00% różniących się pikseli w szesnastu obrazach na szesnaście.
  Porównanie zrzutów jest więc miarą zmiany, nie szumu — różnica powyżej zera
  znaczy, że coś się naprawdę zmieniło.
- **Serwer podglądu naśladuje produkcję** w dwóch rzeczach, bez których pomiar
  ładunku kłamie o rząd wielkości: `/vault.json` idzie bez pola `ocr_text`
  (10,7 → 1,5 MiB), a odpowiedzi tekstowe idą spakowane (1,5 MiB → 269 KiB).
- **Ujemny `tabIndex` wyjmuje z kolejności Tab także przycisk.** Pomiar drogi
  klawiszem Tab musi to sprawdzać, inaczej liczy pozycje, których Tab nigdy nie
  odwiedza — na przykład wnętrze złożonej kontrolki nawigacji.
- **Element elastyczny ma `min-width: auto`.** Nie schodzi poniżej szerokości
  swojej najszerszej treści — najczęstsza przyczyna przewijania poziomego,
  niewidoczna na liście elementów wychodzących poza widok.

## Sprzątanie
Narzędzia zmieniają repozytorium tylko na żądanie: suma budowy (`kontrola-budowy.py --zapisz`) i przebiegi `domknij-*.py --zapisz`. Zrzuty `zrzuty-kontrolne.py` trafiają do `../_zrzuty-kontrolne/<etykieta>/` (w `.gitignore`); stare etykiety usuwa się ręcznie przez kosz.
