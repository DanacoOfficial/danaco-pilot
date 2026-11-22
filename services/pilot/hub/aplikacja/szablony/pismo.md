---
nazwa: Danaco Pismo
kategoria: pisma
skill: /danaco-core-crs
status: legacy
aktywny: false
uwaga_legacy: "wyłączony z UI — szablon zbudowany na nieistniejącym silniku danaco-core (pipeline run_intake/…/run_draft/run_audit, case_get, status_update). Przygotowanie pisma realizuje silnik danaco-lexai-pro: procedura-redakcyjna + zloz_pismo_procesowe (kontrola przez kontrola_uruchom, wydanie przez skill wydanie-dokumentow), a w warstwie szablonów Hub — pismo_procesowe."
tryb: PISMO
rygor: dziedziczony
wejscie: [akta sprawy, materiały lex]
pipeline: [run_intake, run_compas, run_contra, run_lex, run_ratio, run_brief, run_draft, run_audit]
terminy: zawsze
wyjscie:
  artefakty: "Danaco Artefakt/"
  pisma: "pisma procesowe/"
agenci: [0,1,2,3,4,5,6,7,8,9]
gates: [0,1,2,3,4,5,6]
checkpoint_operatora: brief
opis: "[LEGACY — wyłączony z UI] Przygotowanie nowego pisma procesowego: pełny pipeline → brief (stop operatora) → redakcja pisma (wzorzec A–I) → audyt Gate 0–6 (7/7). Pismo zapisywane do 'pisma procesowe/'."
instrukcja_claude: "Przygotuj pismo procesowe. Bezwzględnie przejdź przez brief (akceptacja) i audyt 7/7 przed wydaniem pisma."
---
<!-- Copyright (c) 2026 Danaco Official | Danaco Holding Group Sp. z o.o. All rights reserved. -->
<!-- Use is subject to license terms: see the LICENSE file or https://www.danaco-group.pl -->
<!-- https://github.com/DanacoOfficial | support@danaco-group.pl -->
# DANACO PISMO — przygotowanie pisma procesowego

## ZASADY
Pismo gotowe = **obie bramy** (`brama_pipeline ≥85%`, `brama_tresci 7/7 PASS`) + zgodność z zaakceptowanym briefem + LEX_TRACE PASS. Bramy egzekwuje silnik — nie obchodź. Bez briefu zaakceptowanego przez operatora **nie redagujesz** pełnego pisma.

## KROKI
1. **Stan** — `case_get(sygnatura)`; jeśli brak aktualnej analizy/briefu → najpierw uruchom część analityczną.
2. **Brief** — `run_initiator(sygnatura, "pismo")` przejdzie intake→compas→contra→lex→ratio→**brief**. Po briefie ustaw `status_update(sygnatura,"OCZEKUJE_AKCEPTACJI_BRIEFU")` i **przerwij** — pokaż brief operatorowi.
3. **Po akceptacji** — kontynuuj: silnik wykona draft (agent-8, wzorzec A–I) + audit (agent-9, Gate 0–6). Jeśli audyt nie 7/7 — popraw wskazane bramki i powtórz, nie wydawaj pisma z FAIL na bramce KRYTYCZNEJ.
4. **Zapis** — pismo (DOCX edytowalny, bez brandingu) → `case_file_write` do `pisma procesowe/`; raport audytu → `Danaco Artefakt/`.
5. **Werdykt** — podaj operatorowi: petitum, podstawy, wynik audytu 7/7, najbliższy termin/opłata.

## WYJŚCIE
Pismo w „pisma procesowe/" + raport audytu 7/7. Pisma z niezaliczoną bramką KRYTYCZNĄ nie wydajesz — zgłaszasz brak i czego brakuje.
