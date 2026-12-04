// Copyright (c) 2026 Danaco Official | Danaco Holding Group Sp. z o.o. All rights reserved.
// Use is subject to license terms: see the LICENSE file or https://www.danaco-group.pl
// https://github.com/DanacoOfficial | support@danaco-group.pl
/* ════════════════════════════════════════════════════════════════════
   PRESETY SILNIKA — zadania dla agentów danaco-core-crs
   ════════════════════════════════════════════════════════════════════
   Dziewiętnaście presetów okna eksportu: grupa, etykieta, opis, szablon
   DOCX artefaktu, wymagane sekcje wyniku, nazwa agenta w instrukcji
   i treść zadania. Treść zadania idzie wprost do modelu
   (zrodlo/instrukcja-silnika.js, sekcja „ZADANIE").

   Wyjęte z hub-protokol.js (dawne PRESETY) mechanicznie: treść zadań nie
   zmieniła się ani o znak, zmieniło się tylko opakowanie. Zamiast gotowego
   `prompt` wpis niesie `agent` i `zadanie(vc, extra, crs)`, a `prompt`
   składa hub-protokol.js, bo tylko on zna ustawienia i chwilę
   wygenerowania. Trzy zadania zaczynają się od bloku rygoru
   (`blokRygoru`), dotąd wołanego przez osłonę getRygorBlok.

   Zgodność pełnego tekstu instrukcji: `npm run wzorzec-instrukcji`.
   Testy: `testy/presety-silnika.test.js`.
   ════════════════════════════════════════════════════════════════════ */
import { blokRygoru } from './konfiguracja-silnika.js';

/**
 * @typedef {{grupa: string, lab: string, opis: string, szablon?: string, sekcje: string[],
 *            agent: string,
 *            zadanie: (vc: any, extra: string, crs?: import('./konfiguracja-silnika.js').KonfiguracjaCrs) => string}} PresetSilnika
 */

/** @type {Record<string, PresetSilnika>} */
export const PRESETY_SILNIKA = {
  // ── ORCHESTRATOR ──────────────────────────────────────────
  'agent-0-orchestrator': {
    grupa: 'Agenci',
    lab: 'Agent-0 Orchestrator — synteza + selekcja armaty',
    opis: 'Mózg sprawy. Po wszystkich agentach 1-6 wykonuje syntezę strategiczną i SELEKCJĘ ARMATY GŁÓWNEJ (max 2 kandydatów). Generuje raport syntezy.',
    szablon: 'szablon_10_raport_audytu.docx',
    sekcje: ['SYNTEZA_STRATEGICZNA','ARMATA_GLOWNA','ARMATA_ZAPASOWA','RYZYKA_KONCOWE','DECYZJA_OPERATORA'],
    agent: 'Agent-0 Orchestrator',
    zadanie: (vc, extra, crs) => (
      'Wykonaj SYNTEZĘ STRATEGICZNĄ na podstawie raportów agentów 1-6. Wybierz ARMATĘ GŁÓWNĄ (1, max 2 kandydatów z PVP A/B/C). Wskaż uzasadnienie selekcji, ryzyka końcowe, rekomendację dla operatora.\n\n## WYMAGANE SEKCJE\n- `## SYNTEZA_STRATEGICZNA` — wnioski z 6 agentów, kierunek główny\n- `## ARMATA_GLOWNA` — wariant + uzasadnienie selekcji + p sukcesu\n- `## ARMATA_ZAPASOWA` — opcjonalnie drugi wariant\n- `## RYZYKA_KONCOWE` — kluczowe ryzyka mimo armaty głównej\n- `## DECYZJA_OPERATORA` — co operator MUSI zatwierdzić przed Briefem Konspektora'
    ),
  },

  // ── AGENT-1: MAPA SPRAWY (szablon 01) ──────────────────────
  'agent-1-mapa': {
    grupa: 'Agenci',
    lab: 'Agent-1 Konstruktywny — Mapa sprawy',
    opis: 'Inwentaryzacja akt + ekstrakcja faktów + entity tracking + timeline as proof. Min. 30 faktów z pinpointami D-XX.',
    szablon: 'szablon_01_mapa_sprawy.docx',
    sekcje: ['IDENTYFIKACJA','STAN_FAKTYCZNY','KALENDARIUM','ENTITY_TRACKING','TIMELINE_AS_PROOF'],
    agent: 'Agent-1 Inventarium causae',
    zadanie: (vc, extra, crs) => (
      'Wykonaj INWENTARYZACJĘ AKT — Mapę sprawy. Min. 30 faktów z pinpointami D-XX. Entity tracking (kto-co-kiedy). Timeline as proof (chronologia jako materiał dowodowy).\n\n## WYMAGANE SEKCJE\n- `## IDENTYFIKACJA` — strony, organ, sygnatura, WPS, role, podstawa stosunku\n- `## STAN_FAKTYCZNY` — min 30 faktów: `- YYYY-MM-DD | fakt | D-XX k.NN | sporny/bezsporny`\n- `## KALENDARIUM` — wszystkie daty z dokumentów\n- `## ENTITY_TRACKING` — lista podmiotów (osoby/firmy) + ich rola w sprawie\n- `## TIMELINE_AS_PROOF` — chronologia jako materiał dowodowy: które fakty przemawiają za stroną'
    ),
  },

  // ── AGENT-1: KARTA KONTROLNA TECZKI (szablon 02) ──────────
  'agent-1-karta': {
    grupa: 'Agenci',
    lab: 'Agent-1 — Karta kontrolna teczki (11 el.)',
    opis: 'Checklist akt: co jest w teczce, czego brakuje, jakie dowody zabezpieczone, jakie pisma w drodze.',
    szablon: 'szablon_02_karta_kontrolna_teczki.docx',
    sekcje: ['KARTA_KOMPLETNOSC','BRAKI_AKT','DOWODY_ZABEZPIECZONE','PISMA_W_DRODZE','REKOMENDACJA_AKT'],
    agent: 'Agent-1 Karta kontrolna',
    zadanie: (vc, extra, crs) => (
      'Wykonaj KARTĘ KONTROLNĄ TECZKI — 11 elementów kompletności akt.\n\n## WYMAGANE SEKCJE\n- `## KARTA_KOMPLETNOSC` — checklist 11 elementów: D-XX | dokument | status (jest/brak/do uzup.)\n- `## BRAKI_AKT` — czego brakuje + jak uzupełnić (wniosek o akta, zapytanie, ekspertyza)\n- `## DOWODY_ZABEZPIECZONE` — dowody fizyczne i procesowe już zabezpieczone\n- `## PISMA_W_DRODZE` — pisma oczekiwane (doręczenia, odpowiedzi)\n- `## REKOMENDACJA_AKT` — kolejne kroki uzupełnienia akt'
    ),
  },

  // ── AGENT-2: DEKONSTRUKCJA (szablon 03) ────────────────────
  'agent-2-dekonstrukcja': {
    grupa: 'Agenci',
    lab: 'Agent-2 Dekonstrukcja — narracja strony przeciwnej',
    opis: 'Hermeneutyczna dekonstrukcja narracji przeciwnika w 6 wymiarach. Min. ≥3 znaleziska/wymiar = ≥18 łącznie.',
    szablon: 'szablon_03_raport_dekonstrukcyjny.docx',
    sekcje: ['SPRZECZNOSCI_INTER_DICTA','ROZNICE_WERSJI','PRZEMILCZENIA','WYTRYCHY_PROCEDURALNE','BLEDY_SADU','NIEADEKWATNOSC_DOWODOW'],
    agent: 'Agent-2 Advocatus dissecans',
    zadanie: (vc, extra, crs) => (
      'Wykonaj DEKONSTRUKCJĘ narracji strony przeciwnej. Min. 3 znaleziska/wymiar = ≥18 łącznie. Każde znalezisko z pinpointem D-XX i podstawą prawną.\n\n## WYMAGANE SEKCJE (≥3 znaleziska KAŻDA)\n- `## SPRZECZNOSCI_INTER_DICTA` — wewnętrzne sprzeczności w piśmie przeciwnika\n- `## ROZNICE_WERSJI` — różnice między wersjami zdarzeń (np. zeznania świadka)\n- `## PRZEMILCZENIA` — co przeciwnik PRZEMILCZA (kluczowe fakty pominięte)\n- `## WYTRYCHY_PROCEDURALNE` — błędy formalne / proceduralne pisma\n- `## BLEDY_SADU` — błędy poprzednich orzeczeń (jeśli apelacja/kasacja)\n- `## NIEADEKWATNOSC_DOWODOW` — dowody niepokrywające twierdzeń'
    ),
  },

  // ── AGENT-3: NAWIGATOR LEX (szablon 04) ────────────────────
  'agent-3-lex': {
    grupa: 'Agenci',
    lab: 'Agent-3 Nawigator LEX — dobór norm + orzeczeń + komentarzy',
    opis: 'Wymuszone wieloaspektowe skanowanie bazy LEX. Progi per rygor (lib 3/5/1/0 · rygor 5/10/3/2 · SN 10/20/5/4).',
    szablon: 'szablon_04_dokument_operacyjny_lex.docx',
    sekcje: ['PRZEPISY_BAZOWE','ORZECZNICTWO','KOMENTARZE','LINIE_ORZECZNICZE','LEX_TRACE'],
    agent: 'Agent-3 Inquisitor iuris',
    zadanie: (vc, extra, crs) => (
      blokRygoru(vc, crs) + '\n\nWykonaj NAWIGACJĘ LEX dobierając wszystkie istotne dla sprawy: przepisy, orzeczenia, komentarze, linie orzecznicze. Egzekwuj progi liczbowe per rygor.\n\n## WYMAGANE SEKCJE\n- `## PRZEPISY_BAZOWE` — lista artykułów: `- art. N § M Akt | brzmienie | funkcja w sprawie`\n- `## ORZECZNICTWO` — lista tez: `- SYGNATURA | sąd | data | teza | wzmacnia: [argument]`\n- `## KOMENTARZE` — komentarze doktrynalne: `- TYTUŁ | autor | LEX/el rok | fragment`\n- `## LINIE_ORZECZNICZE` — nazwa linii + sygnatura założycielska + 2-3 podtrzymujące\n- `## LEX_TRACE` — log wywołań nawigatora: `pokaz_artykul()×N, wzmocnij()×M, znajdz_linie()×K, pokaz_komentarz()×L` z liczbami spełniającymi progi'
    ),
  },

  // ── AGENT-4: SUBSUMPCJA KLASYCZNA (szablon 05) ─────────────
  'agent-4-subsumpcja-klasyczna': {
    grupa: 'Agenci',
    lab: 'Agent-4 Subsumpcja klasyczna — PVP A/B/C',
    opis: 'Subsumpcja prima facie w 5-elementowej kotwicy (norma + próg uznania + fakt + dowód + skutek). Warianty PVP A/B/C z prawdopodobieństwami.',
    szablon: 'szablon_05_subsumpcja_klasyczna.docx',
    sekcje: ['SUBSUMPCJA_KOTWICE','WARIANT_A','WARIANT_B','WARIANT_C','KANDYDACI_ARMATY'],
    agent: 'Agent-4 Subsumptor evidens',
    zadanie: (vc, extra, crs) => (
      'Wykonaj SUBSUMPCJĘ prima facie. Każda teza w 5-elementowej kotwicy: norma + próg uznania + fakt + dowód + skutek. Wygeneruj PVP A/B/C z prawdopodobieństwami i kandydatami armaty głównej.\n\n## WYMAGANE SEKCJE\n- `## SUBSUMPCJA_KOTWICE` — dla każdej tezy: `### Teza N\nNorma: art. X · Próg uznania: Y · Fakt: F (D-XX) · Dowód: D · Skutek prawny: S`\n- `## WARIANT_A` (p=XX%) — agresywny, cel, kroki, ryzyka\n- `## WARIANT_B` (p=XX%) — kompromisowy\n- `## WARIANT_C` (p=XX%) — defensywny / minimalna szkoda\n- `## KANDYDACI_ARMATY` — 1-2 wariantów rekomendowanych do selekcji przez Orchestrator'
    ),
  },

  // ── AGENT-5: SUBSUMPCJA KREATYWNA (szablon 06) ─────────────
  'agent-5-subsumpcja-kreatywna': {
    grupa: 'Agenci',
    lab: 'Agent-5 Subsumpcja kreatywna — argumenty nieoczywiste',
    opis: 'Argumentacja w 6 wymiarach: lex specialis ukryta, klauzule generalne, synteza międzygałęziowa, wykładnia konstytucyjna/konwencyjna, argument z zasad. ≥2/wymiar, ≥12 łącznie (20 dla SN).',
    szablon: 'szablon_06_subsumpcja_kreatywna.docx',
    sekcje: ['LEX_SPECIALIS_UKRYTA','KLAUZULE_GENERALNE','SYNTEZA_MIEDZYGALEZIOWA','WYKLADNIA_KONSTYTUCYJNA','WYKLADNIA_KONWENCYJNA','ARGUMENT_Z_ZASAD'],
    agent: 'Agent-5 Subsumptor inveniens',
    zadanie: (vc, extra, crs) => (
      blokRygoru(vc, crs) + '\n\nWygeneruj ARGUMENTACJĘ NIEOCZYWISTĄ w 6 wymiarach. Min. 2 propozycje/wymiar. Łącznie ≥12 (≥20 dla sciezka_sn).\n\n## WYMAGANE SEKCJE (≥2 propozycje KAŻDA)\n- `## LEX_SPECIALIS_UKRYTA` — przepisy szczególne pominięte w oczywistej subsumpcji\n- `## KLAUZULE_GENERALNE` — zasady współżycia społecznego, dobra wiara, słuszność w kontekście\n- `## SYNTEZA_MIEDZYGALEZIOWA` — argumenty z innych gałęzi prawa (np. KC w KPK)\n- `## WYKLADNIA_KONSTYTUCYJNA` — wykładnia w świetle Konstytucji RP\n- `## WYKLADNIA_KONWENCYJNA` — w świetle EKPCz / KP UE / orzeczeń ETPCz/TSUE\n- `## ARGUMENT_Z_ZASAD` — argumenty z zasad prawa (uniwersalne)'
    ),
  },

  // ── AGENT-6: CONTRA (szablon 07) ───────────────────────────
  'agent-6-contra': {
    grupa: 'Agenci',
    lab: 'Agent-6 Contra — macierz kontrargumentów (czerwony zespół)',
    opis: 'Czerwony zespół — symulacja ataków strony przeciwnej w 6 wymiarach. Plan obrony + ocena ryzyka.',
    szablon: 'szablon_07_macierz_kontrargumentow.docx',
    sekcje: ['ATAK_NA_FAKTY','ATAK_NA_DOWODY','ATAK_NA_NORMĘ','ATAK_NA_WYKLADNIE','ATAK_PROCEDURALNY','PLAN_OBRONY'],
    agent: 'Agent-6 Advocatus diaboli',
    zadanie: (vc, extra, crs) => (
      'Wczuj się w stronę przeciwną. Wygeneruj MACIERZ KONTRARGUMENTÓW w 6 wymiarach ataku. Dla każdego kontrargumentu: opis ataku + plan obrony + ocena prawdopodobieństwa skuteczności.\n\n## WYMAGANE SEKCJE\n- `## ATAK_NA_FAKTY` — które fakty przeciwnik zakwestionuje\n- `## ATAK_NA_DOWODY` — jakie dowody zakwestionuje (autentyczność, moc dowodowa)\n- `## ATAK_NA_NORMĘ` — alternatywna interpretacja normy\n- `## ATAK_NA_WYKLADNIE` — argumenty przeciw naszej wykładni\n- `## ATAK_PROCEDURALNY` — błędy formalne, brak legitymacji, terminy\n- `## PLAN_OBRONY` — dla każdego ataku: jak go zneutralizować (replika)'
    ),
  },

  // ── AGENT-7: BRIEF PISMA (szablon 08) ★ PUNKT KONTROLNY ─────
  'agent-7-brief': {
    grupa: 'Agenci',
    lab: '★ Agent-7 Konspektor — Brief pisma (11 elementów)',
    opis: 'PUNKT KONTROLNY OPERATORA. Brief w 11 elementach do AKCEPTACJI przed napisaniem pisma. Tańszy niż pełne pismo do iteracji.',
    szablon: 'szablon_08_brief_pisma.docx',
    sekcje: ['BRIEF_TYTUL','BRIEF_PETITUM','BRIEF_ZARZUTY','BRIEF_PODSTAWY','BRIEF_STAN_FAKTYCZNY','BRIEF_ARGUMENTACJA','BRIEF_DOWODY','BRIEF_WNIOSKI','BRIEF_ZALACZNIKI','BRIEF_KOSZTY','BRIEF_RYZYKO'],
    agent: 'Agent-7 Redactor brevis',
    zadanie: (vc, extra, crs) => (
      'Wygeneruj BRIEF PISMA w 11 elementach konstytutywnych. Operator zatwierdzi PRZED napisaniem pisma pełnego (Agent-8). Krótko, konkretnie, decyzyjnie.\n\n## WYMAGANE SEKCJE (11 elementów)\n- `## BRIEF_TYTUL` — typ pisma + sygnatura + sąd\n- `## BRIEF_PETITUM` — żądania (skondensowane)\n- `## BRIEF_ZARZUTY` — numerowane zarzuty z podstawą prawną\n- `## BRIEF_PODSTAWY` — kluczowe artykuły\n- `## BRIEF_STAN_FAKTYCZNY` — esencja faktów (max 10)\n- `## BRIEF_ARGUMENTACJA` — szkielet uzasadnienia (TEZA→NORMA→AUTORYTET→SKUTEK)\n- `## BRIEF_DOWODY` — lista dowodów kluczowych\n- `## BRIEF_WNIOSKI` — wnioski dowodowe + inne\n- `## BRIEF_ZALACZNIKI` — co dołączyć\n- `## BRIEF_KOSZTY` — opłata UKSC + wniosek o zwolnienie?\n- `## BRIEF_RYZYKO` — kluczowe ryzyko pisma + ocena pewności sukcesu'
    ),
  },

  // ── AGENT-8: REDAKTOR PISMA (szablon 09) ───────────────────
  'agent-8-redaktor': {
    grupa: 'Agenci',
    lab: 'Agent-8 Redaktor — pełne pismo procesowe',
    opis: 'WYMAGA zatwierdzonego briefu (Agent-7). Pełna kompilacja pisma w szablonie A-J z językiem SN, gęstością formuł, walidacją zgodności z briefem.',
    szablon: 'szablon_09_pismo_procesowe.docx',
    sekcje: ['PISMO_KOMPARYCJA','PISMO_PETITUM','PISMO_ZARZUTY','PISMO_UZASADNIENIE','PISMO_WNIOSKI_DOWODOWE','PISMO_KOSZTY','PISMO_ZALACZNIKI','LEX_TRACE'],
    agent: 'Agent-8 Redactor plenus',
    zadanie: (vc, extra, crs) => (
      blokRygoru(vc, crs) + '\n\nNapisz PEŁNE PISMO PROCESOWE w szablonie A-J. Język SN. Każdy akapit kluczowy z mostem TEZA→NORMA→AUTORYTET→SKUTEK. Każda teza z pinpointem D-XX i sygnaturą orzeczenia.\n\n## ZATWIERDZONY BRIEF\n' + (extra || '(brief musi być wklejony lub w danych sprawy)') + '\n\n## WYMAGANE SEKCJE PISMA\n- `## PISMO_KOMPARYCJA` — sąd, sygnatura, strony pełne\n- `## PISMO_PETITUM` — wnoszę o / zaskarżam\n- `## PISMO_ZARZUTY` — numerowane, z podstawą + pinpointem + fragmentem wyroku (jeśli apelacja)\n- `## PISMO_UZASADNIENIE` — pełne uzasadnienie każdego zarzutu (most argumentacyjny)\n- `## PISMO_WNIOSKI_DOWODOWE` — z tezą dowodową\n- `## PISMO_KOSZTY` — kalkulacja opłaty + wniosek o zwolnienie/zwrot\n- `## PISMO_ZALACZNIKI` — numerowana lista\n- `## LEX_TRACE` — log wywołań nawigatora LEX (≥ progi per rygor)'
    ),
  },

  // ── AGENT-9: AUDYT GATE 0-6 (szablon 10) ───────────────────
  'agent-9-audyt': {
    grupa: 'Agenci',
    lab: 'DanacoGate — Audyt jakości (bramki 0–9)',
    opis: '7 bramek jakości. Bez 7/7 PASS pismo NIE jest dopuszczone do złożenia.',
    szablon: 'szablon_10_raport_audytu.docx',
    sekcje: ['GATE_0','GATE_1','GATE_2','GATE_3','GATE_4','GATE_5','GATE_6','KONKLUZJA_AUDYTU'],
    agent: 'Agent-9 Custos qualitatis',
    zadanie: (vc, extra, crs) => (
      'Wykonaj AUDYT pisma w 10 bramkach 0–9 (komponent danaco-gate). Dla każdej bramki: PASS lub blokada (KRYTYCZNA/WYSOKA/ŚREDNIA) z konkretnym wskazaniem co poprawić; bramka pozbawiona danych = POMINIĘTA (nigdy nie pozoruj wyniku pozytywnego).\n\n## WYMAGANE SEKCJE\n- `## BRAMKA_0` — Zgodność reżimowa (KPC/KPK/KPA/PPSA/OP/KP, droga sądowa, forum)\n- `## BRAMKA_1` — Dopuszczalność środka i terminy (termin, legitymacja, opłata, doręczenia, granice)\n- `## BRAMKA_2` — Pokrycie dowodowe (każda teza z dowodem i pinpointem k.NN)\n- `## BRAMKA_3` — Prowenancja źródeł (każde stanowisko z bazy LEX, rejestr prowenancji, progi per rygor)\n- `## BRAMKA_4` — Zgodność z briefem + formalia (11 elementów briefu, komparycja, petitum, załączniki)\n- `## BRAMKA_5` — Zarzuty zaskarżeniowe (format trójelementowy, wpływ uchybienia, duplikaty)\n- `## BRAMKA_6` — Warstwa językowa / DanacoStyl (hedging, mosty arg., gęstość formuł, skala siły)\n- `## BRAMKA_7` — Spójność grafu sprawy (linia wiodąca vs kontrargumentacja i riposty)\n- `## BRAMKA_8` — Wierność cytatu (orzeczenia i przepisy wierne źródłu)\n- `## BRAMKA_9` — Prognoza i strategia (spójność z syntezą strategiczną i oceną szans)\n- `## KONKLUZJA_AUDYTU` — werdykt DOPUSZCZONE / DO POPRAWY / ZABLOKOWANE + punktacja + lista blokad'
    ),
  },

  // ── MODUŁ: DanacoStrategia ─────────────────────────────────
  'danaco-strategia': {
    grupa: 'Moduły',
    lab: 'DanacoStrategia — plan długoterminowy',
    opis: 'Plan długoterminowy sprawy: lista pism w cyklu, mapa decyzyjna, kosztorys (UKSC + taksy + biegli), timeline klienta.',
    sekcje: ['MAPA_DECYZYJNA','TIMELINE_KLIENTA','LISTA_PISM','KOSZTORYS','KAMIENIE_MILOWE'],
    agent: 'DanacoStrategia',
    zadanie: (vc, extra, crs) => (
      'Wykonaj PLAN DŁUGOTERMINOWY sprawy. Mapa decyzyjna, timeline klienta, lista pism w cyklu, kosztorys.\n\n## WYMAGANE SEKCJE\n- `## MAPA_DECYZYJNA` — drzewo decyzji: jeśli X to Y, jeśli A to B (warianty przebiegu sprawy)\n- `## TIMELINE_KLIENTA` — chronologia oczekiwań klienta z datami\n- `## LISTA_PISM` — pisma do napisania w cyklu sprawy z priorytetami\n- `## KOSZTORYS` — UKSC + taksy adwokackie + biegli + inne\n- `## KAMIENIE_MILOWE` — kluczowe punkty decyzyjne w sprawie'
    ),
  },

  // ── MODUŁ: DanacoMowa ──────────────────────────────────────
  'danaco-mowa': {
    grupa: 'Moduły',
    lab: 'DanacoMowa — przesłuchania + mowa końcowa',
    opis: 'Plan przesłuchań (własny ↔ obcy świadek), mowa końcowa (5 sekcji), anti-cross własnego świadka.',
    sekcje: ['PLAN_PRZESLUCHANIA_WLASNY','PLAN_PRZESLUCHANIA_OBCY','ANTI_CROSS','MOWA_KONCOWA'],
    agent: 'DanacoMowa',
    zadanie: (vc, extra, crs) => (
      'Wygeneruj PLAN PRZESŁUCHAŃ + MOWĘ KOŃCOWĄ.\n\n## DODATKOWE INSTRUKCJE\n' + (extra || '(określ których świadków przesłuchujesz)') + '\n\n## WYMAGANE SEKCJE\n- `## PLAN_PRZESLUCHANIA_WLASNY` — pytania własnemu świadkowi (potwierdzenie tez)\n- `## PLAN_PRZESLUCHANIA_OBCY` — pytania świadkowi przeciwnika (podważenie wiarygodności)\n- `## ANTI_CROSS` — jak przygotować własnego świadka na cross-examination\n- `## MOWA_KONCOWA` — 5 sekcji: wstęp, stan faktyczny, ocena prawna, polemika, konkluzja'
    ),
  },

  // ── MODUŁ: DanacoEgzekucja ─────────────────────────────────
  'danaco-egzekucja': {
    grupa: 'Moduły',
    lab: 'DanacoEgzekucja — etap wykonawczy',
    opis: 'Wniosek o klauzulę wykonalności, wniosek egzekucyjny (6 sposobów), skarga 767 KPC, kalkulator opłat komorniczych.',
    sekcje: ['WNIOSEK_KLAUZULA','WNIOSEK_EGZEKUCYJNY','SPOSOBY_EGZEKUCJI','SKARGA_767','KOSZTY_KOMORNICZE'],
    agent: 'DanacoEgzekucja',
    zadanie: (vc, extra, crs) => (
      'Wykonaj OPRACOWANIE ETAPU WYKONAWCZEGO.\n\n## DODATKOWE INSTRUKCJE\n' + (extra || '(typ czynności egzek.)') + '\n\n## WYMAGANE SEKCJE\n- `## WNIOSEK_KLAUZULA` — projekt wniosku o klauzulę wykonalności\n- `## WNIOSEK_EGZEKUCYJNY` — projekt wniosku do komornika\n- `## SPOSOBY_EGZEKUCJI` — 6 sposobów: nieruchomości, ruchomości, wynagrodzenie, rachunek, wierzytelności, inne\n- `## SKARGA_767` — projekt skargi na czynności komornika (art. 767 KPC)\n- `## KOSZTY_KOMORNICZE` — kalkulacja opłat egzekucyjnych'
    ),
  },

  // ── MODUŁ: DanacoKoszty ────────────────────────────────────
  'danaco-koszty': {
    grupa: 'Moduły',
    lab: 'DanacoKoszty — kalkulator opłat',
    opis: 'Kalkulator: UKSC (cywilne) / PPSA (admin) / taksy adwokackie / koszty biegłych / opłaty kancelaryjne.',
    sekcje: ['OPLATA_SADOWA','TAKSA_ADWOKACKA','KOSZTY_BIEGLYCH','OPLATY_KANCELARYJNE','RAZEM_KOSZTY'],
    agent: 'DanacoKoszty',
    zadanie: (vc, extra, crs) => (
      'Oblicz KOSZTY POSTĘPOWANIA dla tej sprawy.\n\n## WYMAGANE SEKCJE\n- `## OPLATA_SADOWA` — UKSC (cywilne) lub PPSA (admin) z konkretną kwotą\n- `## TAKSA_ADWOKACKA` — wg WPS i etapu\n- `## KOSZTY_BIEGLYCH` — szacunek zaliczek na biegłych\n- `## OPLATY_KANCELARYJNE` — odpisy, akta, klauzule\n- `## RAZEM_KOSZTY` — suma kosztów po stronie operatora'
    ),
  },

  // ── MODUŁ: DanacoZarzuty ───────────────────────────────────
  'danaco-zarzuty': {
    grupa: 'Moduły',
    lab: 'DanacoZarzuty — generator zarzutów apelacyjnych',
    opis: 'Dla apelacji/skargi kasacyjnej: zarzuty materialnoprawne i procesowe z fragmentem wyroku + format przepisu + wpływ na wynik.',
    sekcje: ['ZARZUTY_MATERIALNE','ZARZUTY_PROCESOWE','HIERARCHIA_ZARZUTOW','GRANICE_ZASKARZENIA'],
    agent: 'DanacoZarzuty',
    zadanie: (vc, extra, crs) => (
      'Wygeneruj ZARZUTY ZASKARŻENIOWE (apelacja/kasacja/sprzeciw/skarga WSA). Każdy zarzut z fragmentem wyroku, formatem `art. N § M Akt`, wpływem na wynik (≥100 znaków uzasadnienia).\n\n## WYMAGANE SEKCJE\n- `## ZARZUTY_MATERIALNE` — naruszenia prawa materialnego (pierwsze w hierarchii)\n- `## ZARZUTY_PROCESOWE` — naruszenia przepisów postępowania\n- `## HIERARCHIA_ZARZUTOW` — kolejność prezentacji (materialne przed procesowymi)\n- `## GRANICE_ZASKARZENIA` — co jest objęte zaskarżeniem'
    ),
  },

  // ── MODUŁ: DanacoProc ──────────────────────────────────────
  'danaco-proc': {
    grupa: 'Moduły',
    lab: 'DanacoProc — właściwość, dopuszczalność, terminy',
    opis: 'Preflight procesowy (Gate 0/1): właściwość rzeczowa i miejscowa, dopuszczalność środka, terminy ustawowe, opłaty UKSC/PPSA, mapa forum, blokady.',
    szablon: null,
    sekcje: ['WLASCIWOSC','DOPUSZCZALNOSC','TERMINY','OPLATY','MAPA_FORUM','BLOKADY'],
    agent: 'DanacoProc — walidator procedury',
    zadanie: (vc, extra, crs) => (
      'Wykonaj WALIDACJĘ PROCEDURY WSTĘPNEJ (Gate 0 — reżim, Gate 1 — dopuszczalność). Zbadaj właściwość, dopuszczalność środka procesowego, terminy ustawowe, wymagane opłaty i wskaż BLOKADY uniemożliwiające dalsze prowadzenie sprawy.\n\n## DODATKOWE INSTRUKCJE\n' + (extra || '(określ typ planowanej czynności / pisma — np. apelacja od wyroku SO; pozew o zapłatę; skarga 767 KPC)') + '\n\n## WYMAGANE SEKCJE\n- `## WLASCIWOSC` — właściwość rzeczowa (sąd rejonowy / okręgowy / apelacyjny / WSA / NSA / SN) + właściwość miejscowa z podstawą prawną\n- `## DOPUSZCZALNOSC` — czy środek/pismo jest dopuszczalne (granice zaskarżenia, legitymacja procesowa, gravamen, przesłanki formalne)\n- `## TERMINY` — wszystkie terminy ustawowe (z konkretnymi datami, jeśli da się obliczyć: termin upływa DD.MM.YYYY) + termin do uzupełnienia braków formalnych\n- `## OPLATY` — UKSC (cywilne) lub PPSA (admin) z konkretną kwotą + opłata kancelaryjna + opłaty komornicze (jeśli dotyczy)\n- `## MAPA_FORUM` — sąd właściwy + ścieżka odwoławcza (apelacja → kasacja → TK/ETPCz)\n- `## BLOKADY` — co BLOKUJE dalsze działania (np. brak pełnomocnictwa, prekluzja, niewłaściwość, brak opłaty) z wskazaniem jak odblokować'
    ),
  },

  // ── MODUŁ: DanacoRender ────────────────────────────────────
  'danaco-render': {
    grupa: 'Moduły',
    lab: 'DanacoRender — eksport pisma (PDF/HTML)',
    opis: 'Render gotowego pisma do trzech audytoriów: wersja do złożenia w sądzie (formalna), wersja dla klienta (przystępna), wersja pełna (z aparatem analitycznym).',
    szablon: null,
    sekcje: ['WERSJA_SAD','WERSJA_KLIENT','UWAGI_FORMATOWANIE'],
    agent: 'DanacoRender — renderer pism',
    zadanie: (vc, extra, crs) => (
      'Przygotuj RENDER GOTOWEGO PISMA do TRZECH AUDYTORIÓW. Pismo musi być spójne merytorycznie we wszystkich wersjach (te same fakty i powołania), różni je TYLKO forma i poziom szczegółowości.\n\n## DODATKOWE INSTRUKCJE\n' + (extra || '(wskaż które pismo renderujesz — np. apelacja Agent-8 z dnia X; pozew z dnia Y)') + '\n\n## WYMAGANE SEKCJE\n- `## WERSJA_SAD` — wersja do złożenia w sądzie: pełna komparycja, sformalizowane petitum „Wnoszę o…", numerowane zarzuty z formatem `art. N § M Akt`, podpis, załączniki, opłata. Bez komentarzy autora, bez śladów warsztatu, bez sekcji „Uwagi".\n- `## WERSJA_KLIENT` — wersja dla klienta: TA SAMA TREŚĆ przeformułowana do języka klienta (krótkie zdania, prostsze terminy, akapit „Co to oznacza dla Ciebie?" przed każdym zarzutem, brak żargonu „in dubio pro reo" bez wyjaśnienia).\n- `## UWAGI_FORMATOWANIE` — instrukcje formatowania: czcionka (Times New Roman 12 / interlinia 1,5), marginesy, numeracja stron, miejsce na podpis, dodatkowe wskazania dla DOCX → PDF (LibreOffice headless).'
    ),
  },

  // ── DOWOLNE PYTANIE ────────────────────────────────────────
  'pelny': {
    grupa: 'Inne',
    lab: 'Dowolne pytanie + pełny kontekst',
    opis: 'Pełny kontekst sprawy + twoje pytanie. Bez wymuszania konkretnego agenta.',
    sekcje: [],
    agent: '(pełny kontekst, bez sztywnego agenta)',
    zadanie: (vc, extra, crs) => (
      (extra || '(opisz konkretne pytanie/zadanie)')
    ),
  },
};
