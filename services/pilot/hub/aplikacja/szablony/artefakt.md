---
nazwa: Danaco Artefakt
kategoria: analiza
skill: /danaco-core-crs
status: legacy
aktywny: false
uwaga_legacy: "wyłączony z UI — szablon zbudowany na nieistniejącym silniku danaco-core (pipeline run_intake/…/run_render, case_get). Komplet dokumentacji analitycznej wydaje silnik danaco-lexai-pro przez zloz_odpis_mapy_sprawy / zloz_odpis_karty_sprawy / zloz_analize_prawna / zloz_memorandum_sprawy, a w warstwie szablonów Hub — pelna_synteza oraz pojedyncze szablony mapa_sprawy / karta_kontrolna / analiza_prawna / memorandum_dossier."
tryb: ANALIZA
rygor: dziedziczony
wejscie: [akta sprawy, materiały lex]
pipeline: [run_intake, run_compas, run_contra, run_lex, run_ratio, run_render]
terminy: zawsze
wyjscie:
  artefakty: "Danaco Artefakt/"
agenci: [1,2,3,4,5,6]
gates: [0,1,2,3]
checkpoint_operatora: brak
opis: "[LEGACY — wyłączony z UI] Pełna analiza/aktualizacja sprawy i wygenerowanie kompletu dokumentacji: Mapa sprawy, Karta kontrolna, Analiza prawna (agregat wszystkich agentów), Memorandum. Bez generowania pisma."
instrukcja_claude: "Wykonaj analizę i wygeneruj komplet dokumentacji. 'Analiza prawna' MUSI agregować wyniki wszystkich agentów."
---
<!-- Copyright (c) 2026 Danaco Official | Danaco Holding Group Sp. z o.o. All rights reserved. -->
<!-- Use is subject to license terms: see the LICENSE file or https://www.danaco-group.pl -->
<!-- https://github.com/DanacoOfficial | support@danaco-group.pl -->
# DANACO ARTEFAKT — dokumentacja analizy

## KROKI
1. `case_get(sygnatura)` + `case_file_read(sygnatura, "__akta__")`.
2. `run_initiator(sygnatura, "artefakt")` — intake→compas→dekonstrukcja→lex→ratio→subsumpcja_kreatywna→contra→**terminy**→render.
3. Wygeneruj i zapisz do `Danaco Artefakt/` (przez `case_file_write`):
   - **Mapa sprawy** (szablon `mapa_sprawy`) — stan faktyczny, dowody, korelacje, timeline.
   - **Karta kontrolna** (szablon `karta_kontrolna`) — kompletność akt, braki, status dowodowy.
   - **Analiza prawna** (szablon `analiza_prawna`) — **JEDEN dokument agregujący**: dekonstrukcja (agent-2) + LEX/orzecznictwo (agent-3) + subsumpcja klasyczna (4) + subsumpcja kreatywna (5) + contra/ryzyka (6) + terminy. Z pinpointami i LEX_TRACE.
   - **Memorandum** (szablon `memorandum_dossier`) — dossier dla klienta/na rozprawę.

## ZASADY
„Analiza prawna" to dokument-master: ma zawierać sekcje od KAŻDEGO agenta analitycznego (1–6) + terminy, nie wycinek. Fakty z pinpointem, przepisy z LEX_TRACE. Czego nie ma w aktach/LEX — nie wpisujesz.

## WYJŚCIE
Komplet 4 artefaktów w „Danaco Artefakt/" + krótkie podsumowanie w czacie (co ustalono, ryzyka, terminy).
