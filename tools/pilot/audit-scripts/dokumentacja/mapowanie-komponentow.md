---
name: mapowanie-komponentow
description: Mapowanie potrzeb modułu Danaco Pilot na gotowe elementy systemu projektowego
product: Danaco Hub / moduł Danaco Pilot
version: 1.0.0
date: 2026-09-04
mark: przebudowa
---
<!-- Copyright (c) 2026 Danaco Official | Danaco Holding Group Sp. z o.o. All rights reserved. -->
<!-- Use is subject to license terms: see the LICENSE file or https://www.danaco-group.pl -->
<!-- https://github.com/DanacoOfficial | support@danaco-group.pl -->

# Mapowanie potrzeb na gotowe elementy

**Reguła przebudowy (polecenie Operatora, 04.09):** nic nie powstaje z głowy.
Każdy element interfejsu składa się z gotowych komponentów systemu
`assets/pilot/css/{podstawa,uklad,komponenty}.css` i żetonów `zetony/zetony.css`.
Buduje się **wyłącznie to**, co nie ma pokrycia — i każdy taki brak jest tu
wypisany z uzasadnieniem.

**Dostępne:** 93 klasy (41 podstawowych + 52 modyfikatory).

## 1. Kompozytor

| Potrzeba modułu | Gotowy element | Uwagi |
|---|---|---|
| pojemnik kompozytora | `dp-karta` | tło, obrys, promień, cień — bez własnych reguł |
| rząd chipów nad polem | `dp-zbitka dp-zbitka--2` | odstęp z żetonu, zawijanie w standardzie |
| chip ustawienia (środowisko, katalog, uprawnienia, adresat) | `dp-znacznik` | ma stan `jest-wybrany` na akcent |
| pole wpisu | `dp-pole` | wieloliniowe przez `textarea.dp-pole` |
| pasek pod polem | `dp-zbitka dp-zbitka--rozsun` | lewa grupa i prawa grupa bez własnego układu |
| ikony pod polem (+, załącznik, katalog, mowa) | `dp-przycisk dp-przycisk--ikona dp-przycisk--cichy` | **to rozwiązuje wadę §22.6** — cichy wariant nie ma ramki ani tła do najechania |
| „Do kolejki" | `dp-przycisk dp-przycisk--drugorzedny` | |
| „Wyślij" | `dp-przycisk dp-przycisk--akcent` | jedyny mocny punkt w kompozytorze |
| grot przy „Wyślij" | `dp-przycisk--akcent dp-przycisk--ikona` | **nie `--cichy`** — kontrolka bez treści musi zachować tło, inaczej znika (wada podglądu §22.7) |
| wybór modelu i wysiłku | `dp-wybor` | |
| licznik kolejki | `dp-plakietka dp-plakietka--akcent` | |

**Brak pokrycia: 0.** Cały kompozytor składa się z gotowych elementów.

## 2. Kolumna główna

| Potrzeba | Gotowy element | Uwagi |
|---|---|---|
| powitanie pustej rozmowy | `dp-pusty-stan` | ma `__znak` na sygnet, wyśrodkowanie i odstępy |
| karta „przejęte środowisko" | `dp-komunikat dp-komunikat--akcent` | |
| ścieżka w treści | `dp-znacznik` | zamiast `<code>` bez rozmiaru — **usuwa błąd 10,12 px (§21.1)** |
| zakładki kart rozmów | `dp-zakladki` | |
| pasek górny | `dp-pasek` | |
| ikony paska | `dp-przycisk--ikona dp-przycisk--cichy` | |
| stan („wstrzymana", koszt) | `dp-plakietka` | |

**Brak pokrycia: 0.**

## 3. Panel podwójnego czatu i Tablice

| Potrzeba | Gotowy element | Uwagi |
|---|---|---|
| panel boczny | `dp-panel-boczny` | |
| nagłówek panelu | `dp-pasek` | |
| pusty panel | `dp-pusty-stan` | |
| drugi kompozytor | ten sam skład co §1 | **jeden kompozytor, dwa wystąpienia** — usuwa asymetrię 7 vs 2 narzędzi (§22.5) |
| kafle Tablic | `dp-karta dp-karta--klikalna` | |
| komunikat „brak" | `dp-komunikat` | |

**Brak pokrycia: 0.**

## 4. Dialogi i menu

| Potrzeba | Gotowy element |
|---|---|
| dialog wyboru drugiej karty | `dp-modal` + `dp-nakladka` |
| menu chipa | `dp-dymek` |
| podpowiedź przy ikonie | `dp-podpowiedz` |
| lista w menu | `dp-lista-opisowa` |
| pasek postępu biegu | `dp-postep` |
| ładowanie | `dp-szkielet` |

**Brak pokrycia: 0.**

## 5. Braki wymagające zbudowania

Po przejściu wszystkich ekranów modułu: **brak pokrycia zgłoszono w zerze
przypadków.** Każda potrzeba ma gotowy element.

Wniosek: moduł nie potrzebował ani jednej własnej klasy. 463 reguły w `eadmin.html`,
112 w łańcuchach JS i 70 wywołań `style.cssText` powstały **obok** systemu, który
już zawierał odpowiedniki. To potwierdza rozpoznanie z §22a przekazania.
