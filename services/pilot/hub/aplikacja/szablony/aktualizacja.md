---
nazwa: Danaco Aktualizacja
kategoria: analiza
skill: /danaco-core-crs
status: legacy
aktywny: false
uwaga_legacy: "wyłączony z UI — szablon zbudowany na nieistniejącym silniku danaco-core (pipeline run_intake/…/run_brief w trybie DELTA, case_get, status_update). Re-analizę o nowy materiał realizuje silnik danaco-lexai-pro: linia IV (skill linia-iv-postepowanie-w-sprawie-biezacej) z aktami przez akta_mapa_stanu / akta_inwentarz i zapisem przez rejestr_sprawy_dopisz."
tryb: DELTA
rygor: dziedziczony
wejscie: [akta sprawy (nowe), materiały lex]
pipeline: [run_intake, run_compas, run_contra, run_lex, run_ratio, run_brief]
terminy: zawsze
wyjscie:
  artefakty: "Danaco Artefakt/"
agenci: [1,2,3,4,5,6,7]
gates: [0,1,2,3]
checkpoint_operatora: brief
opis: "[LEGACY — wyłączony z UI] Aktualizacja sprawy o nowe dokumenty/okoliczności/fakty: re-analiza w trybie DELTA, aktualizacja stanowiska i strategii procesowej oraz artefaktów; brief pisma, jeśli oczekiwany."
instrukcja_claude: "Zaktualizuj analizę o nowe akta. Pokaż CO się zmieniło względem poprzedniej wersji (delta), zanim nadpiszesz artefakty."
---
<!-- Copyright (c) 2026 Danaco Official | Danaco Holding Group Sp. z o.o. All rights reserved. -->
<!-- Use is subject to license terms: see the LICENSE file or https://www.danaco-group.pl -->
<!-- https://github.com/DanacoOfficial | support@danaco-group.pl -->
# DANACO AKTUALIZACJA — re-analiza z nowymi dokumentami

## KROKI
1. `case_get(sygnatura)` — sprawdź istniejące artefakty/etap. Zidentyfikuj **nowe** dokumenty (dodane po ostatniej analizie).
2. `case_file_read` nowych dokumentów + `"__akta__"` dla kontekstu.
3. `run_initiator(sygnatura, "aktualizacja")` — DELTA: ponowny przebieg agentów z uwzględnieniem nowego materiału + **terminy** (przelicz na nowo).
4. **Delta** — wypisz zmiany: nowe fakty/dowody, zmiana subsumpcji/armaty, nowe ryzyka, zmiana terminów. To kluczowy wynik aktualizacji.
5. **Aktualizuj artefakty** w `Danaco Artefakt/` (nowe wersje: `_vN+1`) — Mapa, Karta, Analiza prawna. Zaktualizuj strategię.
6. Jeśli oczekiwane pismo → brief + `status_update("OCZEKUJE_AKCEPTACJI_BRIEFU")`, stop.

## WYJŚCIE
Lista zmian (delta) + zaktualizowane artefakty (nowe wersje) + zaktualizowane terminy. Nie kasuj poprzednich wersji — wersjonuj.
