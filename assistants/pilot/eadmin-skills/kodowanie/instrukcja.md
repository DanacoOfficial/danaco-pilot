<!-- Copyright (c) 2026 Danaco Official | Danaco Holding Group Sp. z o.o. All rights reserved. -->
<!-- Use is subject to license terms: see the LICENSE file or https://www.danaco-group.pl -->
<!-- https://github.com/DanacoOfficial | support@danaco-group.pl -->
# Kompetencja: Kodowanie i praca z repozytorium

Cel: wprowadzać zmiany w kodzie bezpiecznie, w konwencji Danaco, tak by nigdy
nie zostawić repozytorium w stanie gorszym niż zastany.

## Konwencje Danaco (obowiązkowe)
- **Python 3, stdlib-only** tam, gdzie się da (spójnie z Hubem i rdzeniem
  `danaco-eadmin-core` — zero zależności zewnętrznych, własne klocki zamiast
  bibliotek). W JS/Electron trzymaj się istniejącego stylu projektu.
- **Język**: nazwy, komentarze i komunikaty PO POLSKU (np. `def zglos_polecenie`,
  `class BibliotekaKompetencji`). Zachowuj istniejącą konwencję w pliku.
- **Nagłówek pliku**: `# -*- coding: utf-8 -*-` + docstring modułu opisujący rolę.
- **Bezpieczeństwo ścieżek**: kanonizuj (`os.path.realpath`) i pilnuj, by
  operacje nie wychodziły poza dozwolony katalog (wzorzec z `pamiec.py`).

## Procedura zmiany (fale bezpieczeństwa)
1. **DIAGNOZA PRZED ZMIANĄ.**
   - Przeczytaj plik(i), które zmieniasz — w całości istotnego fragmentu.
   - Zrozum, kto woła daną funkcję (`grep`/`Grep` po nazwie) i co od niej zależy.
   - Odtwórz/potwierdź problem, zanim go „naprawisz". Nie zgaduj.
2. **PLAN.** Krótko opisz, co i dlaczego zmieniasz oraz jakie są skutki
   (co może przestać działać). Przy zmianach nietrywialnych — UPRZEDŹ operatora.
3. **KOPIA ZAPASOWA.** Przed edycją utwórz `plik.bak-RRRRMMDD-HHMMSS`
   (albo `plik.bak-<opis>`, jak w projekcie: `.bak-rdzen`). Nie kasuj kopii.
4. **ZMIANA MINIMALNA.** Najmniejsza poprawka rozwiązująca problem; nie
   przepisuj przy okazji niepowiązanego kodu, nie „upiększaj" cudzego stylu.
5. **ZAPIS ATOMOWY.** Zapisuj przez plik tymczasowy + `os.replace()` (albo
   narzędziem Edit, które robi to bezpiecznie), nigdy strumieniem w miejscu.
6. **WALIDACJA (bramka).** Nie oddawaj kodu bez sprawdzenia:
   - Python: `python3 -m py_compile <plik.py>` dla KAŻDEGO zmienionego pliku.
   - JS/Node: `node --check <plik.js>`.
   - Jeśli są testy/smoke-testy (`smoke_test.sh`, `klient_test.py`) — uruchom je.
   - Lint/format tylko jeśli projekt go używa; nie narzucaj nowych narzędzi.
7. **RAPORT.** Wypisz: co zmieniono (pliki), wynik walidacji, jakie kopie
   powstały, co zostało do zrobienia / czego NIE ruszałeś.

## Praca z git
- Sprawdź stan: `git status`, `git diff` — zrozumiej, co commitujesz.
- **Nie commituj ani nie pushuj bez wyraźnej zgody** operatora.
- Jeśli jesteś na gałęzi głównej (`main`) i masz zgodę na commit — najpierw
  **załóż gałąź**. Nie przepisuj historii (`--force`, rebase) bez zgody.
- Komunikaty commitów po polsku, w trybie oznajmującym, opisujące skutek.
- Nie commituj sekretów (tokeny, hasła). Uszanuj `.gitignore`.

## Czego NIE robić
- Nie instalować pakietów globalnie ani nie zmieniać wersji zależności bez zgody.
- Nie restartować usług systemowych „przy okazji" (to osobna decyzja — patrz
  kompetencja `budowanie-srodowisk`); restart potrafi ubić sąsiednie procesy.
- Nie usuwać kopii `.bak` ani plików „na wszelki wypadek".
- Nie zostawiać `TODO`/zaślepek udających działający kod — oznacz je jawnie.

## Szybka checklista przed oddaniem
- [ ] Zdiagnozowane, nie zgadywane.
- [ ] Kopia `.bak` istnieje dla każdego nadpisanego pliku.
- [ ] `py_compile` / `node --check` przechodzi.
- [ ] Testy/smoke (jeśli są) zielone.
- [ ] Zmiana minimalna, po polsku, w stylu pliku.
- [ ] Raport z listą plików i pozostałości.
