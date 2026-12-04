---
nazwa: Danaco Audyt
kategoria: kontrola
tryb: audyt
rygor: dziedziczony
wejscie: [pisma procesowe, akta sprawy]
narzedzie_kontroli: kontrola_uruchom
terminy: nie
wyjscie:
  artefakty: "Danaco Artefakt/"
agenci: [partner-weryfikacyjny]
gates: [0,1,2,3,4,5,6]
checkpoint_operatora: brak
opis: "Audyt jakości pisma: Gate 0–6 (7/7). Dwustronny — werdykt narzędzia kontrola_uruchom (autorytatywny) + kontrola Claude. Wykonywany przed złożeniem pisma."
instrukcja_claude: "Zweryfikuj pismo bramami Gate 0–6. Najpierw uruchom kontrola_uruchom (autorytet narzędzia), potem własna kontrola Claude. Nie zatwierdzaj pisma z FAIL na bramce KRYTYCZNEJ."
---
<!-- Copyright (c) 2026 Danaco Official | Danaco Holding Group Sp. z o.o. All rights reserved. -->
<!-- Use is subject to license terms: see the LICENSE file or https://www.danaco-group.pl -->
<!-- https://github.com/DanacoOfficial | support@danaco-group.pl -->
# DANACO AUDYT — Gate 0–6 (dwustronny)

## KROKI
1. **Kontrola narzędziowa (autorytatywna)** — `kontrola_uruchom(sygnatura)`. Odczytaj werdykt per bramka. Jeśli narzędzie zwróci fail-closed (np. „brak briefu") — pismo/analiza nie są jeszcze gotowe do audytu; zgłoś to.
2. **Audyt Claude (druga brama)** — niezależnie przejdź listę:
   - **Gate 0 Reżim** — zgodność profilu pisma z reżimem (KPC/KPK/…) i rolą strony.
   - **Gate 1 Dopuszczalność** — właściwość, termin, opłata, dopuszczalność środka.
   - **Gate 2 Dowody (KRYTYCZNA)** — każdy zarzut ma pokrycie w subsumpcji + dokument (pinpoint `D-XX`/karta).
   - **Gate 3 Prawo (KRYTYCZNA)** — każdy przepis/sygnatura ma pokrycie w LEX_TRACE; brak cytowania z pamięci.
   - **Gate 4 Formalia/brief** — komparycja/petitum/podpis/załączniki; zgodność z zaakceptowanym briefem.
   - **Gate 5 Zarzuty** (jeśli zaskarżeniowe) — fragment wyroku, format `art. N § M Akt`, wpływ uchybienia.
   - **Gate 6 Styl** — ekspercki, progi per rygor.
3. **Raport** — zapisz raport audytu do `Danaco Artefakt/`; w czacie podaj wynik 7/7 lub listę FAIL z konkretnym brakiem.

## ZASADY
Werdykt narzędzia kontrola_uruchom ma pierwszeństwo. FAIL na bramce KRYTYCZNEJ (0/1/2/3/5) = pismo NIE wychodzi — zwracasz, czego brakuje. Nie „naprawiasz" przez pominięcie bramki.
