---
name: przepiecie-na-produkcje
description: Co trzeba zrobić, żeby przebudowany moduł zastąpił produkcyjny — plan i ryzyka
product: Danaco Hub / moduł Danaco Pilot
version: 1.0.0
date: 2026-09-04
mark: przebudowa
---
<!-- Copyright (c) 2026 Danaco Official | Danaco Holding Group Sp. z o.o. All rights reserved. -->
<!-- Use is subject to license terms: see the LICENSE file or https://www.danaco-group.pl -->
<!-- https://github.com/DanacoOfficial | support@danaco-group.pl -->

# Przepięcie na produkcję — czego wymaga

**Decyzja należy do Operatora. Ten dokument opisuje, co byłoby do zrobienia,
i nie jest wnioskiem o zgodę.**

## Czego brakuje do równorzędności z produkcją

| Brak | Skutek przy przepięciu | Skąd blokada |
|---|---|---|
| **Synchronizacja dwustronna katalogu** | Operator straci odsyłanie zmian z powrotem na swój komputer; zostaje zrzut do odczytu | do napisania (~780 wierszy w oryginale) |
| **Czynności** | pozycja znika z modułu | **zaplecze nie ma trasy** `/api/eadmin/czynnosci` |
| **Podpisy autorów w zapisie sesji** | 65 ze 200 wypowiedzi bez podpisu | **zaplecze nie zwraca roli** z `/transkrypt` |
| **Harvey** | osobny produkt, dostępny z powłoki Huba | poza zakresem modułu |

Pierwsza pozycja jest jedyną, którą da się zamknąć bez zmian w zapleczu.

## Czego przebudowa NIE ruszała

- `hub_eadmin.py` (254 KB) — **zaplecze nietknięte**; moduł korzysta wyłącznie
  z istniejących tras.
- `/danaco-server/danaco-projects/danaco-pilot/environments/production/current/services/pilot/hub/aplikacja` — produkcja nietknięta przez cały czas prac.
- Konfiguracja Huba, ustawienia, konta modeli — próby przechwytują zapisy,
  więc nic nie zostało zmienione.

## Jak wyglądałoby przepięcie

1. Kopia produkcyjnego katalogu (jak przy każdej zmianie w Hubie).
2. Wgranie `przebudowa-modulu/` jako plików modułu; **arkusze i ikony systemu zostają
   te same** — moduł ich nie kopiuje, tylko z nich korzysta.
3. Podbicie `?v=` przy plikach modułu w powłoce Huba.
4. `sprawdz-wszystko.sh` z adresem produkcyjnym zamiast podglądu.
5. Obserwacja: dziennik biegów i błędy konsoli przez pierwszą dobę.

## Ryzyka, których nie da się usunąć przed przepięciem

1. **Bieg modelu nie był uruchomiony ani razu.** Wysyłka i strumień są
   sprawdzone przechwyceniem żądania, bo prawdziwy bieg kosztuje turę i wymaga
   zgody Operatora. Trasowanie i składanie odpowiedzi są potwierdzone; samego
   biegu z modelem — nie.
2. **Podgląd to nie produkcja.** Pośrednik przekazuje `/api/`, `/terminal`,
   `/vendor/`, `/static/`; produkcja serwuje wszystko z jednego miejsca
   i może zachować się inaczej przy trasach, których nie przewidziałem.
3. **Moduł działał najwyżej kilka minut naraz.** Szczelność sprawdzona
   dziesiątkami cykli, ale nie wielogodzinną pracą.

## Droga odwrotu

Kopia produkcyjnego katalogu plus przywrócenie poprzednich `?v=`. Zaplecze
nietknięte, więc powrót nie wymaga niczego poza plikami warstwy przedniej.
