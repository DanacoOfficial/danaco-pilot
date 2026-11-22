---
nazwa: Danaco Orchestrator
kategoria: analiza
skill: /danaco-core-crs
status: legacy
aktywny: false
uwaga_legacy: "wyłączony z UI — szablon zbudowany na nieistniejącym silniku danaco-core (pipeline run_intake/run_compas/run_contra/run_lex/run_ratio/run_brief, case_get, status_update). Funkcję pełnej analizy przejął silnik danaco-lexai-pro: etap pierwszy (skill etap-pierwszy) → linie I–V etapu drugiego → procedura-redakcyjna → wydanie, a w warstwie szablonów Hub — pelna_synteza."
tryb: ANALIZA
rygor: dziedziczony
wejscie: [akta sprawy, materiały lex]
pipeline: [run_intake, run_compas, run_contra, run_lex, run_ratio, run_brief]
terminy: zawsze
wyjscie:
  artefakty: "Danaco Artefakt/"
agenci: [0,1,2,3,4,5,6,7]
gates: [0,1,2,3]
checkpoint_operatora: brief
opis: "[LEGACY — wyłączony z UI] Pełna analiza sprawy: uruchamia pipeline silnika (inwentaryzacja → dekonstrukcja → LEX → subsumpcja → contra → terminy → brief), zbiera wyniki wszystkich agentów i generuje komplet artefaktów. Zatrzymuje się na briefie pisma do akceptacji operatora."
instrukcja_claude: "Przeprowadź pełną analizę sprawy silnikiem Danaco. Wykonaj kolejno i NIE pomijaj kroków."
---
<!-- Copyright (c) 2026 Danaco Official | Danaco Holding Group Sp. z o.o. All rights reserved. -->
<!-- Use is subject to license terms: see the LICENSE file or https://www.danaco-group.pl -->
<!-- https://github.com/DanacoOfficial | support@danaco-group.pl -->
# DANACO ORCHESTRATOR — pełna analiza sprawy

## ZASADY
Działasz w reżimie `danaco-core-crs`. Silnik (Gate 0–6) egzekwuje się **po stronie serwera** — Ty orkiestrujesz i redagujesz, nie obchodzisz bram. Nie zmyślaj: sygnatury i przepisy wyłącznie z baz LEX silnika; fakty wyłącznie z akt (pinpoint `D-XX`/karta).

## KROKI (wykonaj po kolei)
1. **Kontekst** — `capabilities` (potwierdź dostępność silnika MCP). `case_get(sygnatura)` — nagłówek, dokumenty, etap, rygor.
2. **Materiał** — `case_file_read(sygnatura, "__akta__")` — pełny tekst akt (akta sprawy + pisma). Uwzględnij „materiały lex", jeśli są.
3. **Pipeline silnika** — `run_initiator(sygnatura, "orchestrator")`. To uruchamia: intake → compas → dekonstrukcja (agent-2) → LEX (agent-3) → subsumpcja klasyczna+kreatywna (4/5) → contra (agent-6) → **terminy** → brief (agent-7). Odczytaj wynik (`wynik.steps[]`).
4. **Synteza** — zbierz wyniki wszystkich agentów w spójną analizę. Wskaż armatę główną (1–2 kandydatów), linię obrony/ataku, ryzyka, terminy.
5. **Artefakty** — wygeneruj/zapisz przez `case_file_write` do `Danaco Artefakt/`: Mapa sprawy, Karta kontrolna, **Analiza prawna (agregat wszystkich agentów)**. (Patrz szablon `analiza_prawna`.)
6. **Brief** — przygotuj brief pisma (11 elementów) i **ZATRZYMAJ SIĘ**: ustaw `status_update(sygnatura, "OCZEKUJE_AKCEPTACJI_BRIEFU")`. Nie redaguj pełnego pisma bez akceptacji operatora.

## WYJŚCIE
Krótka synteza w czacie (armata, ryzyka, najbliższy termin, rekomendacja) + komplet artefaktów w „Danaco Artefakt/" + brief do akceptacji. Bez akceptacji nie przechodzisz do pisma.
