<!-- Copyright (c) 2026 Danaco Official | Danaco Holding Group Sp. z o.o. All rights reserved. -->
<!-- Use is subject to license terms: see the LICENSE file or https://www.danaco-group.pl -->
<!-- https://github.com/DanacoOfficial | support@danaco-group.pl -->
# tools/pilot/audit-scripts — skrypty audytu interfejsu Pilota

## Cel
Skrypty audytu interfejsu i zaplecza Pilota (Hub, eAdmin): kontrola pól, selektorów, dostępności i spójności widoków; dokumentacja ustaleń w `dokumentacja/`. Uruchamiane ręcznie przez sesje rozwojowe, nie przez usługi.

## Kto korzysta
Sesje Danaco Agent prowadzące rozwój i audyty Pilota (miejsce Code CLI projektu); żadna jednostka systemd ich nie uruchamia.

## Wykaz
| Plik/katalog | Rola | Kto tworzy | Trwały |
|---|---|---|---|
| `README.md` | ten opis (wykaz wygenerowany z pierwszych wierszy plików, pakiet luki-g4 A42, 14.10.2026) | admin | tak |
| `.gitignore` | treści spraw klientów — NIGDY do repozytorium | sesje Pilota | tak |
| `audyt-pol.py` | Pola zdarzeń strumienia muszą pochodzić z zaplecza. | sesje Pilota | tak |
| `audyt-selektorow.py` | Audyt selektorów używanych przez kontrole. | sesje Pilota | tak |
| `dokumentacja/` | — (5 plików) | sesje Pilota | tak |
| `dowod-regul.py` | Dowód, że każdy warunek bramy potrafi zadziałać. | sesje Pilota | tak |
| `odcisk-arkusza.py` | Odcisk arkusza: zbiór par (selektor, deklaracje). Służy do udowodnienia, | sesje Pilota | tak |
| `pomiar-jezyka.py` | Ten sam pomiar, którym oceniono poprzednią wersję modułu — na własnym tekście. | sesje Pilota | tak |
| `posrednik.py` | Pośrednik podglądu: serwuje przebudowany moduł i przekazuje wywołania API | sesje Pilota | tak |
| `proba-bez-magazynu.py` | Moduł bez dostępu do magazynu przeglądarki (tryb prywatny, zablokowane dane). | sesje Pilota | tak |
| `proba-bez-zaplecza.py` | Zachowanie modułu przy niedostępnym zapleczu — Hub bywa restartowany. | sesje Pilota | tak |
| `proba-biblioteki.py` | Próba biblioteki. Zapis, usunięcie i uruchomienie są PRZECHWYTYWANE — | sesje Pilota | tak |
| `proba-cofania.py` | Próba cofania biegu. Żądanie PRZECHWYTYWANE — żadne pliki nie są przywracane. | sesje Pilota | tak |
| `proba-dolaczania.py` | — | sesje Pilota | tak |
| `proba-formatowania.py` | Odpowiedź modelu jest formatowana, nie wypisywana surowo. | sesje Pilota | tak |
| `proba-gestosci.py` | Listy w panelach są listami, nie stosem kart. | sesje Pilota | tak |
| `proba-hierarchii.py` | Nagłówek pustego stanu nie może przebijać tytułu sekcji. | sesje Pilota | tak |
| `proba-kolumn-duo.py` | Podwójny czat: obie kolumny dzielą wysokość tak samo. | sesje Pilota | tak |
| `proba-kont.py` | Próba przełącznika kont modeli. Przełączenie PRZECHWYTYWANE — aktywne konto | sesje Pilota | tak |
| `proba-menu-klawiatura.py` | Sterowanie menu z klawiatury — kontrakt roli `menu`. | sesje Pilota | tak |
| `proba-motyw-klawiatura.py` | — | sesje Pilota | tak |
| `proba-odwzorowan.py` | Kontrola odwzorowań: czy każda funkcja `api.*` daje z ŻYWEGO zaplecza wynik, | sesje Pilota | tak |
| `proba-ogniska.py` | Czy ognisko klawiatury zostaje w otwartym oknie. | sesje Pilota | tak |
| `proba-orientacji.py` | Punkty orientacyjne dla czytnika ekranu i zachowanie przy ograniczonym ruchu. | sesje Pilota | tak |
| `proba-paneli.py` | — | sesje Pilota | tak |
| `proba-pol-zaplecza.py` | Moduł czyta te pola zdarzeń, które zaplecze naprawdę wysyła. | sesje Pilota | tak |
| `proba-powiekszenia.py` | Czytelność przy powiększonym tekście (200%). | sesje Pilota | tak |
| `proba-schowka.py` | Próba schowka: odkładanie wypowiedzi, brak duplikatów, trwałość po F5. | sesje Pilota | tak |
| `proba-sesji.py` | — | sesje Pilota | tak |
| `proba-stanow.py` | Stan normalny nie może wyglądać jak awaria. | sesje Pilota | tak |
| `proba-stop.py` | — | sesje Pilota | tak |
| `proba-strumienia.py` | Próba wysyłki i strumienia BEZ uruchamiania modelu. | sesje Pilota | tak |
| `proba-szczelnosci.py` | Próba szczelności: wielokrotne otwieranie i zamykanie kart, paneli i menu. | sesje Pilota | tak |
| `proba-trudnej-tresci.py` | Trudna treść w rozmowie: długie słowo bez spacji, adres, długa linia kodu. | sesje Pilota | tak |
| `proba-trwalosci.py` | — | sesje Pilota | tak |
| `proba-udostepnien.py` | Próba zrzutu katalogu. Żądania są PRZECHWYTYWANE — nic nie trafia | sesje Pilota | tak |
| `proba-ustawien.py` | Próba panelu ustawień. Zapis jest PRZECHWYTYWANY — produkcyjna | sesje Pilota | tak |
| `proba-widocznosci-ogniska.py` | Czy widać, gdzie jest ognisko klawiatury. | sesje Pilota | tak |
| `proba-zachowania-modulu.py` | Próba użycia — sprawdza zachowanie, nie wygląd. | sesje Pilota | tak |
| `proba-zadan.py` | Panel zadań: ludzkie nazwy i uczciwa dostępność działań. | sesje Pilota | tak |
| `proba-zalacznika.py` | Próba załącznika. Wgranie jest PRZECHWYTYWANE — nic nie trafia na dysk. | sesje Pilota | tak |
| `proba-zamkniecia.py` | Zamknięcie ma jedną postać w całym module. | sesje Pilota | tak |
| `proba-zdarzen.py` | Próba zdarzeń biegu: narzędzie, wynik, myślenie, koniec — bez uruchamiania modelu. | sesje Pilota | tak |
| `proba-zmian.py` | Próba podglądu zmian w plikach biegu. | sesje Pilota | tak |
| `przebudowa-modulu/` | — (124 plików) | sesje Pilota | tak |
| `sprawdz-odsylacze.py` | Sprawdza, czy dokumentacja nie odsyła do plików, których nie ma — | sesje Pilota | tak |
| `sprawdz-wszystko.sh` | Jedno polecenie uruchamiające wszystkie kontrole modułu Danaco Pilot. | sesje Pilota | tak |
| `sprawdz-zetony.py` | Żetony użyte w module muszą istnieć w systemie. | sesje Pilota | tak |
| `sprawdz.py` | Brama jakości interfejsu Danaco Pilota. | sesje Pilota | tak |
| `szukaj-powtorzen.py` | Szuka powtórzonych fragmentów w module: identycznych bloków kodu | sesje Pilota | tak |
| `zrodlo-oryginal/` | — (127 plików) | sesje Pilota | tak |

## Sprzątanie
Pliki tymczasowe i wyniki uruchomień nie trafiają do repozytorium (`.gitignore`); usuwanie przez `git rm` w commicie.
