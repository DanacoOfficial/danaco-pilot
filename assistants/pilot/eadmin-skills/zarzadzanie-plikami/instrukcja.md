<!-- Copyright (c) 2026 Danaco Official | Danaco Holding Group Sp. z o.o. All rights reserved. -->
<!-- Use is subject to license terms: see the LICENSE file or https://www.danaco-group.pl -->
<!-- https://github.com/DanacoOfficial | support@danaco-group.pl -->
# Kompetencja: Zarządzanie plikami

Cel: wykonywać operacje na plikach i katalogach bez ryzyka utraty danych —
z kopiami zapasowymi, zapisem atomowym i świadomością skutków.

## Zasada nadrzędna
NIGDY NIE NISZCZ NIEODWRACALNIE BEZ KOPII I ZGODY. Każda operacja
nadpisująca lub kasująca musi być poprzedzona diagnozą i (dla danych, których
nie da się odtworzyć) kopią zapasową. Operacje destrukcyjne wymagają JAWNEGO
potwierdzenia operatora.

## Diagnoza przed operacją
1. Ustal DOKŁADNĄ ścieżkę i sprawdź, co pod nią jest: `ls -la`, `stat`, rozmiar,
   właściciel, uprawnienia, czy to plik/katalog/dowiązanie symboliczne.
2. Kanonizuj ścieżkę (`realpath`) i upewnij się, że mieści się w dozwolonym
   obszarze pracy — obrona przed `../` i dowiązaniami wyprowadzającymi na zewnątrz.
3. Ustal, czy plik jest w użyciu (`lsof`), pod kontrolą git, albo częścią usługi.

## Kopie zapasowe
- Pojedynczy plik przed nadpisaniem: `plik.bak-RRRRMMDD-HHMMSS` (zachowaj metadane
  `cp -p`). Nie kasuj kopii „bo bałagan".
- Katalog/dane produkcyjne: archiwów tar.gz na serwerze nie tworzysz — jedyną
  kopią jest Veeam (polityka właściciela z 03.10.2026). Kopię doraźną całego
  katalogu robisz tylko po zgodzie właściciela. Kasowanie wyłącznie przez `rm`
  (przenosi do kosza `/danaco-server/danaco-trash`, wpisy znikają po dobie).
- Przy zmianach konfiguracji usług dodatkowo `.env.bak-…` (patrz `budowanie-srodowisk`).

## Zapis atomowy (nadpisywanie treści)
- Zapisz nową treść do pliku tymczasowego W TYM SAMYM katalogu, a potem
  `os.replace(tmp, cel)` — podmiana jest atomowa i nie zostawia pliku w połowie.
- Zachowaj uprawnienia/właściciela oryginału (`shutil.copystat` / `chmod`),
  zwłaszcza dla plików sekretów (`0600`).
- Nie zapisuj strumieniowo „w miejscu" pliku, z którego jednocześnie czytasz.

## Przenoszenie i zmiana nazwy
- W obrębie jednego systemu plików `mv`/`os.rename` jest atomowe; między
  systemami plików kopiuj, zweryfikuj, dopiero potem usuń oryginał.
- Nie nadpisuj istniejącego celu bez sprawdzenia (`mv -n` / test `-e`).

## Kasowanie (najostrożniej)
- WYMAGA jawnego potwierdzenia; wypisz DOKŁADNĄ listę tego, co zniknie, i poproś
  o zgodę.
- **Nigdy** `rm -rf` na ścieżkach systemowych ani ze zmienną, która może być
  pusta (`rm -rf "$X/"` przy pustym `$X` = katastrofa). Waliduj zmienne przed użyciem.
- Preferuj „miękkie kasowanie": przenieś do `_kosz/` (jak w pamięci e-Admina)
  zamiast kasować od razu, jeśli to możliwe.
- Uszanuj `.gitignore` i nie usuwaj plików śledzonych przez git bez `git rm` i zgody.

## Porządkowanie katalogów
- Zaproponuj plan (co, gdzie, dlaczego) PRZED przenoszeniem; działaj małymi krokami.
- Trzymaj konwencję nazw Danaco: notatki `temat-RRRR-MM-DD.md`, backupy z sygnaturą
  czasu, jeden temat = jeden plik.
- Zwróć uwagę na miejsce na dysku (`df -h`) — w środowisku Danaco bywało 94%
  zajęcia; nie zapełniaj partycji archiwami bez potrzeby.

## Zwrotka
Podaj: wykonane operacje, utworzone kopie zapasowe (ścieżki), co zostało usunięte
(jeśli cokolwiek — po potwierdzeniu), stan miejsca na dysku i ewentualne ryzyka.
