---
name: czytaj-najpierw
description: Jedna strona wejścia do przebudowy modułu Danaco Pilot
product: Danaco Core CRS
version: 1.0.0
date: 2026-09-04
mark: wewnętrzny
---
<!-- Copyright (c) 2026 Danaco Official | Danaco Holding Group Sp. z o.o. All rights reserved. -->
<!-- Use is subject to license terms: see the LICENSE file or https://www.danaco-group.pl -->
<!-- https://github.com/DanacoOfficial | support@danaco-group.pl -->

# Danaco Pilot — przebudowa od zera

## Co to jest

Moduł Danaco Pilota napisany **od nowa**, w katalogu roboczym
`/danaco-server/danaco-projects/danaco-pilot/skrypty-audytu`, poza produktem. Produkcja
(`/danaco-server/danaco-projects/danaco-pilot/environments/production/current/services/pilot/hub/aplikacja/eadmin.*`) jest **nietknięta** i czeka na decyzję
Operatora o przepięciu.

|                     | produkcja | przebudowa |
|---------------------|-----------|------------|
| wierszy kodu        | 11 043    | **3 341**  |
| arkusz stylów       | brak      | 635 wierszy, wyłącznie układ |
| własnych komponentów| —         | **1** (`.dp-wypowiedz`) |
| kontroli automatycznych | 0     | **39** |

Wygląd pochodzi w całości z systemu (`assets/pilot/css`), a `modul.css`
odpowiada **tylko za układ**. To była przyczyna wyglądu produkcji: styl był
rozrzucony po czterech miejscach, więc system nie miał gdzie zadziałać.

## Jak sprawdzić

```bash
cd /danaco-server/danaco-projects/danaco-pilot/skrypty-audytu && ./sprawdz-wszystko.sh
```

39 kontroli, ok. 70 s, kod wyjścia 1 przy pierwszym naruszeniu. Wymaga
działającego pośrednika: `posrednik.py` na porcie 8612.

## Zasada, na której to stoi

**Żadna reguła nie liczy się, dopóki nie zobaczyłem, jak zgłasza wadę.**
`dowod-regul.py` psuje po kolei to, czego pilnuje brama, i sprawdza, czy
brama krzyczy. Każda próba dodana do zestawu przeszła ten sam dowód:
najpierw celowo zepsute, potem przywrócone, sumy kontrolne porównane.

W tej sesji **dwadzieścia dwa fałszywe alarmy** wyszły od narzędzia, nie od
kodu. Stąd druga zasada: nieudany dowód najpierw podważa próbę, dopiero
potem regułę.

## Co zostało niezrobione

- **Dwukierunkowa synchronizacja katalogu** — zbudowany jest zrzut
  jednokierunkowy (odczyt). Druga strona wymaga decyzji o rozstrzyganiu
  konfliktów, więc nie zgadywałem.
- **Panel czynności** — zaplecze nie ma trasy `/czynnosci`.
- **Autor wypowiedzi w zapisie sesji** — `/transkrypt` nie zwraca roli;
  wypowiedzi dostają autora „nieznany" zamiast zgadywanego.
- **Przepięcie na produkcję** — plan i ryzyka w `przepiecie-na-produkcje.md`.

## Reszta dokumentacji

- `stan-przebudowy.md` — dziennik: każda wada, każdy fałszywy alarm, każdy dowód
- `mapowanie-komponentow.md` — co z czego zbudowane
- `braki-systemu.md` — czego system nie ma (wiersz listy, wypowiedź w rozmowie)
- `przepiecie-na-produkcje.md` — plan przepięcia i ryzyka nieusuwalne

---
Danaco Core CRS v1.0.0 / © Danaco Holding Group
