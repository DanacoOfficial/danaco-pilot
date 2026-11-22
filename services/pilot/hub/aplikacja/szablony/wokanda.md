---
nazwa: Danaco Wokanda
kategoria: wokanda
skill: /danaco-core-crs
status: legacy
aktywny: false
uwaga_legacy: "wyłączony z UI — szablon zbudowany na nieistniejącym silniku danaco-core (pipeline run_compas/run_lex/run_strategia, case_get, agenci danaco-strategia/danaco-mowa). Memorandum na rozprawę wydaje silnik danaco-lexai-pro przez zloz_memorandum_sprawy, a w warstwie szablonów Hub — memorandum_dossier."
tryb: ANALIZA
rygor: dziedziczony
wejscie: [akta sprawy, materiały lex, Danaco Artefakt]
pipeline: [run_compas, run_lex, run_strategia]
terminy: zawsze
wyjscie:
  artefakty: "Danaco Artefakt/"
agenci: [1,3, "danaco-strategia", "danaco-mowa"]
gates: [0,1]
checkpoint_operatora: brak
opis: "[LEGACY — wyłączony z UI] Przygotowanie memorandum wokandy na rozprawę: scenariusz kluczowych faktów i informacji, wystąpienia i argumentacja, scenariusz przesłuchań świadków, wnioski dodatkowe."
instrukcja_claude: "Przygotuj operatora do rozprawy. Materiał ma być praktyczny i gotowy do użycia na sali."
---
<!-- Copyright (c) 2026 Danaco Official | Danaco Holding Group Sp. z o.o. All rights reserved. -->
<!-- Use is subject to license terms: see the LICENSE file or https://www.danaco-group.pl -->
<!-- https://github.com/DanacoOfficial | support@danaco-group.pl -->
# DANACO WOKANDA — memorandum na rozprawę

## KROKI
1. `case_get(sygnatura)` + `case_file_read(sygnatura, "__akta__")` + istniejąca Analiza prawna z `Danaco Artefakt/`.
2. `run_initiator(sygnatura, "wokanda")` — compas (fakty/dowody) → LEX (podstawy/orzecznictwo) → strategia (warianty, mowa).
3. Zbuduj **memorandum wokandy** (zapis do `Danaco Artefakt/`):
   - **Scenariusz kluczowych faktów** — chronologia z pinpointami (`D-XX`/karta), co udowadnia każdy fakt.
   - **Wystąpienie / argumentacja** — teza główna, podstawy prawne (LEX_TRACE), kolejność argumentów, riposty na linię przeciwnika.
   - **Przesłuchania świadków** — per świadek: cel, pytania prowadzące, pytania kontrolne, ryzyka, czego unikać.
   - **Wnioski dodatkowe na rozprawę** — dowodowe, formalne, o odroczenie/zabezpieczenie itd.
   - **Terminy/koszty** — najbliższe terminy, ewentualne opłaty.

## ZASADY
Wszystko oparte na aktach (pinpoint) i bazach LEX (sygnatury z LEX_TRACE). Bez zmyślania orzeczeń. Format praktyczny — do trzymania na pulpicie podczas rozprawy.
