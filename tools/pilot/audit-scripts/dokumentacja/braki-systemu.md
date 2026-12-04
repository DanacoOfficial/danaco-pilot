---
name: braki-systemu
description: Czego brakuje w systemie projektowym Danaco Pilota — zgłoszenia z przebudowy
product: Danaco Hub / moduł Danaco Pilot
version: 1.0.0
date: 2026-09-04
mark: przebudowa
---
<!-- Copyright (c) 2026 Danaco Official | Danaco Holding Group Sp. z o.o. All rights reserved. -->
<!-- Use is subject to license terms: see the LICENSE file or https://www.danaco-group.pl -->
<!-- https://github.com/DanacoOfficial | support@danaco-group.pl -->

# Braki systemu projektowego

Mapowanie potrzeb na 93 gotowe elementy (`dokumentacja/mapowanie-komponentow.md`)
wykazało **zero braków w warstwie wyglądu ogólnego**. Poniżej wyłącznie te
przypadki, w których podczas budowy naprawdę nie było czego użyć.

## 1. Wypowiedź w rozmowie — ZBUDOWANE W MODULE

**Czego brakuje:** komponentu wiadomości rozmowy. `dp-dymek` to **podpowiedź**
(tooltip przy kontrolce), nie dymek wypowiedzi; `dp-komunikat` to komunikat
systemowy o stanie, nie wypowiedź.

**Dlaczego to blokuje:** bez rozróżnienia polecenie Operatora i odpowiedź
Pilota wyglądają identycznie — na ekranie nie widać, kto co powiedział.

**Co zbudowano:** `.dp-wypowiedz` z wariantami `--operator` i `--pilot` oraz
podpisem `__autor`. Wyłącznie z żetonów, nazwane wg konwencji systemu.
**Mieszka w `css/modul.css` i jest jedynym komponentem modułu** —
do przeniesienia do `komponenty.css` decyzją opiekuna systemu.

## 2. Ikona mowy — NIEZBUDOWANE

W `assets/pilot/ikony/` jest 44 ikony, nie ma mikrofonu. Narzędzie mowy
pominięte; **świadomie nie wstawiono znaku zastępczego**, żeby brak był
widoczny, a nie zamaskowany.

## 3. Do rozstrzygnięcia przez opiekuna systemu, nie przez moduł

`dp-pole` używa obrysu `--dp-obrys-kontrolki` (`rgb(107,143,150)`), a otaczająca
`dp-karta` — `--dp-obrys` (`rgb(214,223,225)`). Pole jest wyraźnie ciemniejsze
niż wszystko dookoła („ramka w ramce"). Moduł tego **nie nadpisuje**: albo tak
ma być, albo poprawka należy do systemu.

## 4. Kontrast nieaktywnych zakładek — do rozstrzygnięcia

`.dp-zakladki__pozycja` (bez `jest-biezaca`) używa `--dp-tekst-3` i przy
rozmiarze 13 px daje kontrast **3,3** wobec progu WCAG AA **4,5**. To celowe
przygaszenie, ale poniżej normy. Moduł nie nadpisuje — rozstrzygnięcie należy
do opiekuna systemu.

## 5. Zapis sesji nie zwraca roli — BRAK ZAPLECZA

`_zdarzenie_transkryptu()` w `hub_eadmin.py` przyjmuje `typ_rekordu`
(`assistant` / `user`), ale nie umieszcza go w zwracanym zdarzeniu. Skutek:
front nie może rozróżnić, czy tekst napisał Operator, czy Pilot — na 200
zdarzeń przykładowej sesji 65 pozostaje bez podpisu.

Moduł **nie zgaduje autora po kolejności**: brak podpisu jest uczciwszy niż
podpis losowy. Poprawka to jedno pole w odpowiedzi zaplecza.

## 6. Dwa promienie w jednym rzędzie — do rozstrzygnięcia

`dp-pole` ma promień `--dp-r-lg` (16 px), a `dp-przycisk` i `dp-znacznik`
`--dp-r-pill` (999 px). W kompozytorze stoją obok siebie, więc widać dwa
różne kształty w jednym rzędzie. Moduł nie nadpisuje — rozstrzygnięcie
należy do opiekuna systemu.
