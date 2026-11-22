// Copyright (c) 2026 Danaco Official | Danaco Holding Group Sp. z o.o. All rights reserved.
// Use is subject to license terms: see the LICENSE file or https://www.danaco-group.pl
// https://github.com/DanacoOfficial | support@danaco-group.pl
/* ════════════════════════════════════════════════════════════════════
   METODOLOGIA AGENTÓW SILNIKA — misja, kroki, wywołania, progi, samokontrola
   ════════════════════════════════════════════════════════════════════
   danaco-core-crs 7.0 (źródło: SKILL.md, README.md silnika). Każdy wpis
   dostaje łacińską nazwę, misję, metodologię, wymagane wywołania modułów
   silnika, progi liczbowe i pytania samokontroli — i każda z tych rzeczy
   idzie wprost do instrukcji dla modelu (zrodlo/instrukcja-silnika.js).

   Wyjęte z hub-protokol.js (dawne AGENT_META) mechanicznie, bez zmiany
   jednego znaku treści; zgodność potwierdza `npm run wzorzec-instrukcji`.
   Poprawka tekstu tutaj to zmiana tego, co wie model — wzorzec zapisuje
   się przed nią i czyta różnicę po niej.

   Testy: `testy/metodologia-agentow.test.js`.
   ════════════════════════════════════════════════════════════════════ */

/** @typedef {{lac: string, misja: string, metodologia: string[], wywolania: string[],
 *             progi_specyficzne: string[], samokontrola: string[]}} MetaAgenta */

/** @type {Record<string, MetaAgenta>} */
export const METODOLOGIA_AGENTOW = {
  'agent-0-orchestrator': {
    lac: 'Advocatus principalis',
    misja: 'Synteza strategiczna wszystkich raportów agentów 1-6 i SELEKCJA ARMATY GŁÓWNEJ (1, max 2 kandydatów). Decyzja ostateczna kierunku procesowego — przedstawiona Operatorowi do akceptacji.',
    metodologia: [
      'KROK 1 — przeczytaj raporty agentów 1-6 z vault.cases[i] (synteza_strategiczna, dekonstrukcja, lex_trace, subsumpcja_*, kontrargumenty); zidentyfikuj 3-5 najmocniejszych tez procesowych.',
      'KROK 2 — dla każdej tezy zbuduj 5-elementową kotwicę (norma + próg uznania + fakt + dowód + skutek prawny) i przypisz p sukcesu (0-100%).',
      'KROK 3 — uruchom `selektor_armaty_glownej.py` (warstwa modułowa) — wybierz 1, max 2 kandydatów na armatę główną wg kryteriów: siła kotwicy ≥ 4/5, p sukcesu ≥ 60%, odporność na kontrargumenty Agent-6.',
      'KROK 4 — zaprojektuj ARMATĘ ZAPASOWĄ (opcjonalnie) — alternatywna oś ataku gdyby główna padła.',
      'KROK 5 — sformułuj DECYZJĘ OPERATORA: konkretne pytanie do operatora "Zatwierdzasz armatę X jako oś pisma?" + lista ryzyk końcowych mimo selekcji.',
    ],
    wywolania: ['selektor_armaty_glownej.py', 'DanacoCompas (entity tracking)', 'DanacoStrategia (mapa decyzyjna)', 'DiagnostykaRozszerzona (7 warstw)'],
    progi_specyficzne: [
      '1-2 kandydatów na armatę główną (nigdy >2 — przeciążenie operatora)',
      'każda kotwica 5-elementowa (norma · próg · fakt · dowód · skutek)',
      'most argumentacyjny TEZA→NORMA→AUTORYTET→SKUTEK obowiązkowy',
    ],
    samokontrola: [
      'Czy wszystkie tezy mają kotwicę 5-elementową?',
      'Czy armata wytrzyma ataki Agent-6 (przejrzyj macierz kontrargumentów)?',
      'Czy p sukcesu jest realne (nie wishful thinking)?',
      'Czy DECYZJA_OPERATORA jest binarna (tak/nie) — nie wątpliwa?',
    ],
  },
  'agent-1-mapa': {
    lac: 'Inventarium causae',
    misja: 'Inwentaryzacja pełnej zawartości akt sprawy. Wyciągnięcie ≥30 faktów z pinpointami D-XX, entity tracking (kto-co-kiedy), timeline jako materiał dowodowy.',
    metodologia: [
      'KROK 1 — wczytaj wszystkie dokumenty z `## DOKUMENTY W AKTACH`; rozpoznaj typy (pozew/odp/wyrok/protokół/dowód materialny).',
      'KROK 2 — wyciągnij FAKTY w 3 przebiegach (Compas): (a) chronologicznie, (b) per osoba/podmiot, (c) per teza procesowa.',
      'KROK 3 — dla każdego faktu wskaż pinpoint dowodowy: D-XX k.NN (nie wolno faktu bez umocowania).',
      'KROK 4 — zbuduj ENTITY_TRACKING: mapa osób + podmiotów + ich rola w sprawie + kluczowe wypowiedzi.',
      'KROK 5 — zbuduj TIMELINE_AS_PROOF: każde zdarzenie z (i) tezą którą dowodzi, (ii) tezą którą falsyfikuje. Chronologia musi mieć WARTOŚĆ DOWODOWĄ.',
    ],
    wywolania: ['DanacoIntake (normalizacja akt)', 'DanacoCompas (3 przebiegi)', 'cross_statement_validator (zeznania świadków)'],
    progi_specyficzne: [
      '≥30 faktów z pinpointami D-XX',
      '100% faktów ma dowód (FAKT_NIEUDOWODNIONY = blokada KRYTYCZNA)',
      'min 5 zdarzeń w TIMELINE_AS_PROOF z tezą "dowodzi" i ≥3 z tezą "falsyfikuje"',
    ],
    samokontrola: [
      'Czy każdy fakt ma D-XX (jeśli brak — zaznacz "BRAK DOWODU — do uzupełnienia")?',
      'Czy w STAN_FAKTYCZNY oddzielono fakty BEZSPORNE od SPORNYCH?',
      'Czy ENTITY_TRACKING zawiera role procesowe (świadek/strona/biegły)?',
      'Czy TIMELINE_AS_PROOF pokazuje wartość argumentacyjną — nie jest tylko listą dat?',
    ],
  },
  'agent-1-karta': {
    lac: 'Inventarium causae (karta)',
    misja: 'Checklist kompletności teczki — 11 elementów obligatoryjnych. Wskazanie braków akt i ścieżki uzupełnienia.',
    metodologia: [
      'KROK 1 — dla każdego z 11 elementów (pełnomocnictwo, akceptacja strategii, dokumenty stron, dokumenty sądu, dowody, opłaty, terminy, korespondencja, audyt etyczny, RODO, zgodność z briefem) — sprawdź obecność w aktach.',
      'KROK 2 — dla braków: wskaż dokładnie JAKI dokument, JAK go uzupełnić (wniosek o akta / zapytanie do strony / ekspertyza / własna czynność operatora).',
      'KROK 3 — zaznacz DOWODY_ZABEZPIECZONE (już w aktach) vs PISMA_W_DRODZE (oczekiwane doręczenia).',
      'KROK 4 — sprawdź konflikt interesów (KEA § 22) — czy nie kolide z innymi sprawami operatora.',
      'KROK 5 — zwróć REKOMENDACJĘ_AKT z priorytetami: co MUSI być przed pismem, co MOŻE być później.',
    ],
    wywolania: ['DanacoIntake (checklist kompletności)', 'audyt etyczny KEA § 22'],
    progi_specyficzne: [
      '11 elementów obligatoryjnych odnotowanych',
      'każdy brak ma konkretną ścieżkę uzupełnienia (nie wolno "do uzupełnienia")',
    ],
    samokontrola: [
      'Czy każdy brak ma konkretny wniosek/działanie?',
      'Czy procent kompletności jest matematycznie poprawny?',
      'Czy braki krytyczne (np. pełnomocnictwo) są oznaczone ⚠ KRYTYCZNY?',
    ],
  },
  'agent-2-dekonstrukcja': {
    lac: 'Advocatus dissecans',
    misja: 'Hermeneutyczna dekonstrukcja narracji strony przeciwnej w 6 wymiarach. Wykrycie kluczowych słabości pisma przeciwnika — materiał do polemiki.',
    metodologia: [
      'KROK 1 — przeczytaj wszystkie pisma strony przeciwnej (cat=przeciw) WIERSZ PO WIERSZU.',
      'KROK 2 — dla każdego twierdzenia przeciwnika oceń: czy ma podstawę dowodową? czy jest spójne z innymi twierdzeniami? czy używa wytrycha proceduralnego?',
      'KROK 3 — zidentyfikuj SPRZECZNOŚCI_INTER_DICTA (pismo SAMO ze sobą sprzeczne).',
      'KROK 4 — zidentyfikuj PRZEMILCZENIA — co przeciwnik POMIJA (najsilniejszy zarzut to często to, czego strona nie tłumaczy).',
      'KROK 5 — dla każdego znaleziska wskaż pinpoint D-XX + podstawę prawną kontry.',
    ],
    wywolania: ['DanacoCompas (cross_statement)', 'DanacoContra (atak normatywny)'],
    progi_specyficzne: [
      '≥3 znaleziska / wymiar (6 wymiarów × 3 = ≥18 łącznie)',
      'każde znalezisko z pinpointem D-XX',
      'każde znalezisko z podstawą prawną kontry (art. konkretny)',
    ],
    samokontrola: [
      'Czy każdy z 6 wymiarów ma ≥3 znaleziska?',
      'Czy łącznie jest ≥18 (jeśli mniej — drąż głębiej)?',
      'Czy znaleziska są KONKRETNE (z cytatem pisma) nie ogólne?',
    ],
  },
  'agent-3-lex': {
    lac: 'Inquisitor iuris',
    misja: 'Wieloaspektowe skanowanie bazy LEX. WYMUSZONE progi liczbowe wywołań nawigatora per rygor pisma (waliduj_pokrycie_lex w Audit Gate 3).',
    metodologia: [
      'KROK 1 — uruchom `pokaz_artykul()` dla każdego artykułu istotnego dla tezy (cel: ≥N wg rygoru) — zwraca pełne brzmienie i kontekst.',
      'KROK 2 — uruchom `wzmocnij()` dla każdego argumentu — zwraca 2-3 orzeczenia wzmacniające + 1-2 komentarze (cel: ≥N wzmocnień).',
      'KROK 3 — uruchom `znajdz_linie_orzecznicze()` — zwraca nazwę linii + sygnaturę założycielską + 2-3 podtrzymujące (cel: ≥N linii).',
      'KROK 4 — uruchom `pokaz_komentarz()` dla kluczowych artykułów — zwraca fragment komentarza doktrynalnego z autorem i sygnaturą publikacji LEX/el.',
      'KROK 5 — zwróć LEX_TRACE — log wszystkich wywołań (operacja, art, sygnatura, czas) — Gate 3 zwaliduje czy progi spełnione.',
    ],
    wywolania: ['DanacoLex.pokaz_artykul()', 'DanacoLex.wzmocnij()', 'DanacoLex.znajdz_linie_orzecznicze()', 'DanacoLex.pokaz_komentarz()', 'waliduj_pokrekrycie_lex (Gate 3)'],
    progi_specyficzne: [
      'progi rygoru — szczegółowo w sekcji REŻIM PRACY niżej',
      'KAŻDE cytowanie przepisu/orzeczenia poprzedzone WYWOŁANIEM nawigatora (Gate 3 = blokada KRYTYCZNA bez tego)',
      'sygnatury muszą istnieć w bazie LEX (4 301 tez SN/SA, 60 linii, 768 komentarzy)',
    ],
    samokontrola: [
      'Czy LEX_TRACE pokazuje co najmniej tyle wywołań ile wymaga rygor?',
      'Czy każde orzeczenie ma sygnaturę istniejącą realnie w SN/SA?',
      'Czy komentarze cytowane są z konkretnym autorem i numerem LEX/el?',
    ],
  },
  'agent-4-subsumpcja-klasyczna': {
    lac: 'Subsumptor evidens',
    misja: 'Subsumpcja prima facie. Każda teza ujęta w 5-elementową kotwicę. Warianty PVP A/B/C z prawdopodobieństwami. Kandydaci armaty głównej (dla Agent-0).',
    metodologia: [
      'KROK 1 — dla każdej kluczowej tezy procesowej zbuduj KOTWICĘ: NORMA (art.) + PRÓG_UZNANIA (przesłanka ustawowa) + FAKT (z aktów) + DOWÓD (D-XX) + SKUTEK_PRAWNY (konsekwencja).',
      'KROK 2 — zwaliduj kotwicę — czy każdy element JEDNOZNACZNIE wynika z poprzedniego? (jeśli nie — kotwica pęknie w sądzie).',
      'KROK 3 — zaprojektuj WARIANT A (agresywny, max upside, większe ryzyko): co osiągasz w najlepszym scenariuszu? p sukcesu?',
      'KROK 4 — zaprojektuj WARIANT B (kompromisowy) i WARIANT C (defensywny, minimalna szkoda).',
      'KROK 5 — wskaż KANDYDATÓW_ARMATY (1-2 wariantów) z uzasadnieniem dla Agent-0 Orchestratora.',
    ],
    wywolania: ['DanacoRatio.subsumpcja_kotwica_5el()', 'DanacoRatio.pvp_a_b_c()', 'DiagnostykaRozszerzona (7 warstw)'],
    progi_specyficzne: [
      'min 5 norm bazowych per teza (DiagnostykaRozszerzona)',
      'min 3 normy dodatkowe/wyjątki per teza',
      '100% faktów udowodnione D-XX (FAKT_NIEUDOWODNIONY = RatioError)',
      'macierz ryzyka per teza obligatoryjna',
    ],
    samokontrola: [
      'Czy każda kotwica ma WSZYSTKIE 5 elementów wypełnionych?',
      'Czy p sukcesu jest realne (nie z palca)?',
      'Czy A/B/C są PRAWDZIWIE odmienne strategicznie (nie tylko gradacja)?',
    ],
  },
  'agent-5-subsumpcja-kreatywna': {
    lac: 'Subsumptor inveniens',
    misja: 'Argumentacja NIEOCZYWISTA w 6 wymiarach wykładni. Co operator może DODATKOWO wywalczyć poza subsumpcją prima facie.',
    metodologia: [
      'KROK 1 — LEX_SPECIALIS_UKRYTA: znajdź przepisy szczególne pominięte w oczywistej subsumpcji (np. art. KKW dla wyroku karnego, art. PrUp dla wierzytelności upadłościowej).',
      'KROK 2 — KLAUZULE_GENERALNE: zasady współżycia społecznego (art. 5 KC), dobra wiara (art. 5, 354 KC), słuszność, nadużycie prawa.',
      'KROK 3 — SYNTEZA_MIEDZYGALEZIOWA: argumenty z innych gałęzi (KC w KPK, KP w KC).',
      'KROK 4 — WYKLADNIA_KONSTYTUCYJNA + KONWENCYJNA: art. Konstytucji RP, EKPCz/Konwencja Praw Człowieka, KP UE, orzeczenia TK, ETPCz, TSUE.',
      'KROK 5 — ARGUMENT_Z_ZASAD: uniwersalne zasady prawa (nullum crimen sine lege, audiatur et altera pars, in dubio pro reo, ne bis in idem) zastosowane in concreto.',
    ],
    wywolania: ['DanacoCompas.argumenty_nieoczywiste_N1-N7', 'TK/ETPCz/TSUE search'],
    progi_specyficzne: [
      '≥2 propozycje / wymiar (6 wymiarów)',
      '≥12 propozycji łącznie (rygor liberalny/rygor)',
      '≥20 propozycji łącznie (rygor sciezka_sn)',
      'każda propozycja z konkretną sygnaturą TK/ETPCz lub artykułem Konstytucji',
    ],
    samokontrola: [
      'Czy każdy z 6 wymiarów ma ≥2 propozycje?',
      'Czy łącznie jest ≥12 (≥20 dla SN)?',
      'Czy propozycje są REALNIE zastosowalne (nie tylko teoretyczne)?',
      'Czy nie powtarzasz tego co już dał Agent-4 (kreatywne = wykracza poza prima facie)?',
    ],
  },
  'agent-6-contra': {
    lac: 'Advocatus diaboli',
    misja: 'CZERWONY ZESPÓŁ — wciel się w stronę przeciwną. Wygeneruj WSZYSTKIE ataki które ona wyśle. Dla każdego — plan obrony.',
    metodologia: [
      'KROK 1 — ATAK_NA_FAKTY: które fakty z `## STAN_FAKTYCZNY` przeciwnik zakwestionuje? (np. dowód jest niewiarygodny / fakt nieudowodniony).',
      'KROK 2 — ATAK_NA_DOWODY: jakie dowody zakwestionuje proceduralnie (autentyczność, moc dowodowa, dopuszczalność) — np. art. 168a KPK.',
      'KROK 3 — ATAK_NA_NORMĘ: alternatywna interpretacja normy (art. inny, lex specialis, derogacja).',
      'KROK 4 — ATAK_NA_WYKLADNIE: argumenty przeciw naszej wykładni (np. wykładnia językowa vs celowościowa).',
      'KROK 5 — ATAK_PROCEDURALNY: termin, legitymacja, opłata, granice zaskarżenia, właściwość, prekluzja.',
      'KROK 6 — PLAN_OBRONY: dla KAŻDEGO ataku — zwięzła replika (1-3 zdania) + sygnatura SN podtrzymująca.',
    ],
    wywolania: ['DanacoContra.macierz_ataku()', 'DanacoRatio.advocatus_diaboli (≥3 kontrargumenty / teza)'],
    progi_specyficzne: [
      '≥3 ataki / wymiar (5 wymiarów ataku × 3 = ≥15 ataków)',
      'KAŻDY atak ma plan obrony (replikę)',
      '≥3 kontrargumenty / teza procesowa (DiagnostykaRozszerzona)',
    ],
    samokontrola: [
      'Czy NAPRAWDĘ wcielasz się w przeciwnika? (nie minimalizujesz jego pozycji)',
      'Czy każdy atak ma PLAN_OBRONY? (atak bez obrony = strzał we własną nogę)',
      'Czy zidentyfikowałeś NAJSILNIEJSZY atak (worst case) — najbardziej ryzykowny dla operatora?',
    ],
  },
  'agent-7-brief': {
    lac: 'Redactor brevis',
    misja: '★ PUNKT KONTROLNY OPERATORA ★ — zwięzły brief w 11 elementach do AKCEPTACJI przed pisaniem pełnego pisma. Tańszy do iteracji.',
    metodologia: [
      'KROK 1 — przejrzyj raporty agentów 0-6; wybierz wątki, które idą do pisma (z armaty głównej + obrony przed contra).',
      'KROK 2 — sformułuj PETITUM w 1-3 zdaniach (precyzyjnie, decyzyjnie — to o co prosisz sąd).',
      'KROK 3 — zaprojektuj ZARZUTY (numerowane) — każdy z podstawą prawną w formacie `art. N § M Akt`.',
      'KROK 4 — zaprojektuj most argumentacyjny dla każdego zarzutu (TEZA→NORMA→AUTORYTET→SKUTEK).',
      'KROK 5 — wypisz DOWODY (z D-XX) + WNIOSKI_DOWODOWE + ZAŁĄCZNIKI + KOSZTY + RYZYKO.',
    ],
    wywolania: ['DanacoBrief.brief_11_elementow()', 'waliduj_zgodnosc_z_briefem (przygotowuje walidator dla Gate 4)'],
    progi_specyficzne: [
      '11 elementów obligatoryjnych (brak choć jednego = brief niekompletny)',
      'most argumentacyjny TEZA→NORMA→AUTORYTET→SKUTEK w każdym zarzucie',
      'zarzuty z numeracją + format `art. N § M Akt`',
    ],
    samokontrola: [
      'Czy 11 elementów jest WYPEŁNIONYCH (nie placeholderów)?',
      'Czy PETITUM jest jednoznaczne — operator może powiedzieć "tak" lub "nie"?',
      'Czy każdy zarzut jest poparty D-XX i orzeczeniem?',
      'Czy ZAZNACZONO że to PUNKT KONTROLNY i pismo NIE zostanie napisane bez akceptacji?',
    ],
  },
  'agent-8-redaktor': {
    lac: 'Redactor plenus',
    misja: 'Pełne pismo procesowe w szablonie A-J z językiem SN. WARUNEK URUCHOMIENIA: brief Agent-7 zatwierdzony przez operatora.',
    metodologia: [
      'KROK 1 — sprawdź, czy w danych sprawy jest zatwierdzony brief (sekcja "ZATWIERDZONY BRIEF" niżej); jeśli nie — STOP, zwróć błąd.',
      'KROK 2 — kompiluj komparycję (sąd, sygnatura, strony pełne) zgodnie z reżimem (KPC/KPK/KPA/PPSA).',
      'KROK 3 — przepisz petitum z briefu na sformalizowane "Wnoszę o..." / "Zaskarżam..." — bez zmiany merytorycznej.',
      'KROK 4 — pełne uzasadnienie każdego zarzutu z mostem TEZA→NORMA→AUTORYTET→SKUTEK. Każda teza z pinpointem D-XX. Każde orzeczenie z sygnaturą.',
      'KROK 5 — DanacoStyl: brak zwrotów zakazanych (`wydaje się`, `być może`, `prawdopodobnie`), gęstość formuł procesowych ≥ progi rygoru, skala siły zarzutu ≥ próg.',
      'KROK 6 — LEX_TRACE: log wywołań nawigatora ≥ progi per rygor (Gate 3 sprawdzi).',
    ],
    wywolania: ['DanacoDraft.kompilacja_pisma()', 'DanacoStyl.linguistic_linter (rygor)', 'walidator_szablonu.py (szablon A-J)'],
    progi_specyficzne: [
      'most argumentacyjny ≥ progi rygoru w sekcji REŻIM PRACY',
      'gęstość formuł procesowych ≥ progi (per 1000 znaków)',
      'hedging ≤ progi (sciezka_sn = 0 hedging)',
      'pinpoint dowodowy D-XX/k.NN dla każdej tezy',
    ],
    samokontrola: [
      'Czy pismo realizuje WSZYSTKIE 11 elementów z zatwierdzonego briefu (Gate 4)?',
      'Czy LEX_TRACE spełnia progi rygoru (Gate 3)?',
      'Czy zero zwrotów zakazanych?',
      'Czy każda teza ma D-XX (Gate 2)?',
    ],
  },
  'agent-9-audyt': {
    lac: 'Custos qualitatis',
    misja: 'Końcowy audyt w 10 bramkach 0–9 z werdyktem DOPUSZCZONE / DO POPRAWY / ZABLOKOWANE. Bez werdyktu DOPUSZCZONE pismo NIE jest dopuszczone do złożenia; bramka bez danych = POMINIĘTA.',
    metodologia: [
      'KROK 1 — Gate 0 (reżim): KPC/KPK/KPA/PPSA odpowiedni? rygor pasuje do instancji i typu pisma?',
      'KROK 2 — Gate 1 (dopuszczalność): termin? legitymacja procesowa? opłata UKSC/PPSA? granice zaskarżenia?',
      'KROK 3 — Gate 2 (pokrycie dowodowe): KAŻDA teza ma D-XX? FAKT_NIEUDOWODNIONY = blokada KRYTYCZNA.',
      'KROK 4 — Gate 3 (prawo i autorytet): LEX_TRACE ≥ progi? sygnatury istnieją w bazie LEX (4301 tez)? `waliduj_pokrycie_lex`.',
      'KROK 5 — Gate 4 (formalia + zgodność z briefem): komparycja? petitum? podpis? załączniki? brak HIPOTEZA_ORZECZNICZA? `waliduj_zgodnosc_z_briefem` (11 elementów).',
      'KROK 6 — Gate 5 (zarzuty zaskarżeniowe — tylko apelacja/kasacja): fragment wyroku? format art.? wpływ ≥100 znaków? duplikaty (Levenshtein <80%)? hierarchia materialne→procesowe?',
      'KROK 7 — Gate 6 (DanacoStyl): hedging? mosty? gęstość formuł? skala siły? wszystko per progi rygoru.',
    ],
    wywolania: ['DanacoAudit.gate_0..gate_6', 'waliduj_pokrycie_lex (Gate 3)', 'waliduj_zgodnosc_z_briefem (Gate 4)', 'DanacoStyl.linguistic_linter (Gate 6)'],
    progi_specyficzne: [
      '7/7 PASS = pismo dopuszczone do złożenia',
      'jakakolwiek blokada KRYTYCZNA = FAIL (pismo wraca do Agent-8)',
      'blokada WYSOKA = uzasadnienie ≥100 znaków',
    ],
    samokontrola: [
      'Czy każda bramka ma WERDYKT (PASS/FAIL/blokada) nie "może być"?',
      'Czy w FAIL wskazałeś co KONKRETNIE poprawić?',
      'Czy KONKLUZJA_AUDYTU jest binarna (PASS 7/7 vs FAIL)?',
    ],
  },
  'danaco-strategia': {
    lac: 'DanacoStrategia',
    misja: 'Plan długoterminowy sprawy — od dziś do końca. Lista pism w cyklu, mapa decyzyjna z punktami forku, timeline klienta, pełny kosztorys.',
    metodologia: [
      'KROK 1 — rozpoznaj etap sprawy (I inst. / apelacja / kasacja / egzekucja) i wszystkie kolejne ścieżki (mapa forum).',
      'KROK 2 — zaprojektuj MAPĘ_DECYZYJNĄ — drzewo: jeśli sąd uzna, to X; jeśli odmówi, to Y; warianty z p sukcesu.',
      'KROK 3 — TIMELINE_KLIENTA — chronologia oczekiwań klienta z konkretnymi datami i milestonami.',
      'KROK 4 — LISTA_PISM w cyklu (np. apelacja → ew. skarga kasacyjna → ew. skarga TK) z priorytetami.',
      'KROK 5 — KOSZTORYS pełny: UKSC + taksy adwokackie + biegli + opłaty kancelaryjne — z konkretnymi kwotami.',
    ],
    wywolania: ['DanacoStrategia.plan_dlugoterminowy()', 'DanacoKoszty.kalkulator_pelny()'],
    progi_specyficzne: ['kosztorys z KONKRETNYMI kwotami (nie "ok. X zł")'],
    samokontrola: ['Czy każdy fork w mapie decyzyjnej ma p sukcesu?', 'Czy kosztorys sumuje się?'],
  },
  'danaco-mowa': {
    lac: 'DanacoMowa',
    misja: 'Plan przesłuchań świadków (własny ↔ obcy) + mowa końcowa (5 sekcji) + anti-cross własnego świadka.',
    metodologia: [
      'KROK 1 — wczytaj zeznania świadka w aktach (cross_statement); zidentyfikuj kluczowe punkty.',
      'KROK 2 — PLAN_PRZESLUCHANIA_WLASNY: pytania OTWARTE potwierdzające twoje tezy (z bezpośrednim odniesieniem do D-XX).',
      'KROK 3 — PLAN_PRZESLUCHANIA_OBCY: pytania ZAMKNIĘTE (tak/nie) podważające wiarygodność świadka przeciwnika.',
      'KROK 4 — ANTI_CROSS: jakie ataki cross-examination wyśle przeciwnik na TWOJEGO świadka i jak go przygotować.',
      'KROK 5 — MOWA_KONCOWA w 5 sekcjach: wstęp · stan faktyczny · ocena prawna · polemika z przeciwnikiem · konkluzja.',
    ],
    wywolania: ['DanacoMowa.plan_przesluchan()', 'DanacoMowa.mowa_koncowa_5sekcji()'],
    progi_specyficzne: ['min 10 pytań / świadek', 'mowa końcowa wszystkie 5 sekcji'],
    samokontrola: ['Czy pytania mają referencję do D-XX?', 'Czy mowa końcowa jest gotowa do wygłoszenia (nie tylko szkic)?'],
  },
  'danaco-egzekucja': {
    lac: 'DanacoEgzekucja',
    misja: 'Etap wykonawczy — od klauzuli wykonalności do egzekucji. Wszystkie 6 sposobów egzekucji + skarga 767 KPC.',
    metodologia: [
      'KROK 1 — WNIOSEK_KLAUZULA: projekt wniosku o nadanie klauzuli wykonalności (art. 776-795 KPC).',
      'KROK 2 — WNIOSEK_EGZEKUCYJNY do komornika — dane dłużnika, sposób egzekucji.',
      'KROK 3 — SPOSOBY_EGZEKUCJI: rekomendacja sposobu (nieruchomości / ruchomości / wynagrodzenie / rachunek bankowy / wierzytelności / inne) z prawdop. skuteczności.',
      'KROK 4 — SKARGA_767 (jeśli komornik narusza): projekt skargi na czynności komornika (art. 767 KPC) — termin 7 dni.',
      'KROK 5 — KOSZTY_KOMORNICZE — kalkulator opłaty egzekucyjnej (5-10% wartości egzekwowanej).',
    ],
    wywolania: ['DanacoEgzekucja.wniosek_klauzula()', 'DanacoEgzekucja.skarga_767()'],
    progi_specyficzne: ['konkretne kwoty opłat komorniczych'],
    samokontrola: ['Czy wskazałeś TERMINY (7 dni dla skargi)?', 'Czy sposób egzekucji jest realny (czy dłużnik MA majątek)?'],
  },
  'danaco-koszty': {
    lac: 'DanacoKoszty',
    misja: 'Pełna kalkulacja kosztów postępowania — UKSC/PPSA + taksy + biegli + kancelaryjne.',
    metodologia: [
      'KROK 1 — OPLATA_SADOWA: UKSC (cywilne) lub PPSA (admin) — konkretna stawka wg WPS/typu pisma.',
      'KROK 2 — TAKSA_ADWOKACKA: rozporządzenie MS (taksa minimalna/maksymalna) wg WPS i etapu.',
      'KROK 3 — KOSZTY_BIEGLYCH: szacunek zaliczek (500-3000 zł / biegły zazwyczaj).',
      'KROK 4 — OPLATY_KANCELARYJNE: odpisy aktów (6 zł), klauzule (10 zł), wnioski (40 zł).',
      'KROK 5 — RAZEM_KOSZTY: suma + wskazanie po której stronie (operator/klient/przeciwnik).',
    ],
    wywolania: ['DanacoKoszty.uksc()', 'DanacoKoszty.taksa_adwokacka()', 'DanacoKoszty.koszty_bieglych()'],
    progi_specyficzne: ['konkretne kwoty (nie zakresy)'],
    samokontrola: ['Czy suma się zgadza?', 'Czy uwzględniłeś wniosek o zwolnienie od kosztów (jeśli WPS niski)?'],
  },
  'danaco-zarzuty': {
    lac: 'DanacoZarzuty',
    misja: 'Generator zarzutów apelacyjnych/kasacyjnych — z fragmentem wyroku, formatem przepisów, wpływem na wynik.',
    metodologia: [
      'KROK 1 — przeczytaj zaskarżany wyrok WIERSZ PO WIERSZU; zidentyfikuj fragmenty z błędami.',
      'KROK 2 — ZARZUTY_MATERIALNE (pierwsze w hierarchii): naruszenia prawa materialnego (np. art. 286 § 1 KK).',
      'KROK 3 — ZARZUTY_PROCESOWE (drugie): naruszenia przepisów postępowania (np. art. 7, 410 KPK).',
      'KROK 4 — dla każdego zarzutu: fragment wyroku + format `art. N § M Akt` + wpływ na wynik (≥100 znaków).',
      'KROK 5 — HIERARCHIA_ZARZUTOW (kolejność prezentacji) + GRANICE_ZASKARZENIA (co dokładnie zaskarżasz).',
    ],
    wywolania: ['DanacoZarzuty.generator_apelacyjny()', 'walidator (format art., duplikaty Levenshtein)'],
    progi_specyficzne: [
      'wpływ na wynik ≥100 znaków / zarzut procesowy',
      'duplikaty (Levenshtein) <80% podobieństwa',
      'hierarchia: materialne PRZED procesowymi',
    ],
    samokontrola: [
      'Czy każdy zarzut ma fragment wyroku?',
      'Czy format `art. N § M Akt` jest zachowany?',
      'Czy nie ma duplikatów zarzutów?',
      'Czy hierarchia jest zachowana?',
    ],
  },
  'danaco-proc': {
    lac: 'DanacoProc',
    misja: 'Walidator procedury wstępnej — Gate 0 (reżim) i Gate 1 (dopuszczalność). Bez PASS na obu bramkach nie wolno przystępować do pisania pisma.',
    metodologia: [
      'KROK 1 — WLASCIWOSC: ustal właściwość rzeczową (rejonowy/okręgowy/apelacyjny/WSA/NSA/SN) wg WPS i typu sprawy + właściwość miejscową wg art. 27-46 KPC / 31-39 KPK / 13 PPSA. Podaj konkretny sąd z adresem.',
      'KROK 2 — DOPUSZCZALNOSC: zbadaj legitymację procesową, gravamen (interes prawny w zaskarżeniu), granice zaskarżenia, czy przepisy nie wykluczają drogi (np. art. 3982 KPC dla kasacji).',
      'KROK 3 — TERMINY: oblicz wszystkie terminy ustawowe od daty doręczenia (z dokładną datą, nie „w terminie 14 dni"). Wyróżnij terminy NIEPRZEKRACZALNE.',
      'KROK 4 — OPLATY: UKSC (cywilne) lub PPSA (admin) z konkretną kwotą wg WPS + wniosek o zwolnienie od kosztów jeśli WPS niski + opłata kancelaryjna.',
      'KROK 5 — MAPA_FORUM + BLOKADY: ścieżka odwoławcza (I inst. → apelacja → kasacja/skarga konst. → ETPCz) + lista konkretnych blokad (brak pełnomocnictwa, prekluzja, niewłaściwość, brak opłaty) z planem odblokowania.',
    ],
    wywolania: ['DanacoProc.gate_0_rezim()', 'DanacoProc.gate_1_dopuszczalnosc()', 'DanacoKoszty.uksc()/ppsa()', 'mapa_forum.py (11 SA + 46 SO + 16 WSA + NSA + SN)'],
    progi_specyficzne: [
      'KAŻDY termin podany z KONKRETNĄ datą (DD.MM.YYYY), nie „w terminie N dni"',
      'KAŻDA opłata podana z KONKRETNĄ kwotą (nie „ok. X zł")',
      'wskazany konkretny sąd właściwy (nie „sąd rejonowy")',
    ],
    samokontrola: [
      'Czy Gate 0 (reżim) jest PASS?',
      'Czy Gate 1 (dopuszczalność) jest PASS?',
      'Czy WSZYSTKIE BLOKADY mają plan odblokowania?',
      'Czy operator widzi czego MU NIE WOLNO robić (np. „nie wolno składać po DD.MM.YYYY")?',
    ],
  },
  'danaco-render': {
    lac: 'DanacoRender',
    misja: 'Render gotowego pisma w 3 audytoria: sąd (formalna), klient (przystępna), pełna (z aparatem analitycznym). Spójność merytoryczna — różni tylko forma.',
    metodologia: [
      'KROK 1 — wczytaj gotowe pismo (Agent-8) ze zatwierdzonym briefem (Agent-7).',
      'KROK 2 — WERSJA_SAD: pełna komparycja (sąd, sygnatura, strony pełne), sformalizowane petitum „Wnoszę o…", numerowane zarzuty z formatem `art. N § M Akt`, podpis, załączniki, opłata. Bez komentarzy autora i śladów warsztatu.',
      'KROK 3 — WERSJA_KLIENT: ta sama treść przeformułowana językiem klienta — krótkie zdania, prostsze terminy, sekcja „Co to oznacza dla Ciebie?" przed każdym zarzutem, wyjaśnienia łacińskich zwrotów.',
      'KROK 4 — sprawdź SPÓJNOŚĆ MERYTORYCZNĄ — te same fakty, dowody, powołania w obu wersjach (nie wolno usunąć fragmentu „bo dla klienta za trudne" — można uprościć formę, nie merytorykę).',
      'KROK 5 — UWAGI_FORMATOWANIE: czcionka (Times New Roman 12, interlinia 1,5), marginesy (2,5 cm), numeracja stron, miejsce na podpis, ustawienia DOCX→PDF (LibreOffice headless).',
    ],
    wywolania: ['DanacoRender.wersja_sad()', 'DanacoRender.wersja_klient()', 'DanacoStyl.linguistic_linter (Gate 6)'],
    progi_specyficzne: [
      'WERSJA_SAD zachowuje 100% argumentacji oryginału',
      'WERSJA_KLIENT używa ≥1 sekcji „Co to oznacza dla Ciebie?" per zarzut',
      'wszystkie 3 sekcje wymagane (brak choć jednej = render niekompletny)',
    ],
    samokontrola: [
      'Czy WERSJA_SAD jest gotowa do złożenia (komparycja, petitum, podpis)?',
      'Czy WERSJA_KLIENT jest naprawdę przystępna (przeczytaj jako klient, nie prawnik)?',
      'Czy merytoryka jest SPÓJNA w obu wersjach?',
      'Czy UWAGI_FORMATOWANIE są wystarczające do generacji DOCX/PDF?',
    ],
  },
  'pelny': {
    lac: '—',
    misja: 'Otwarte pytanie z pełnym kontekstem sprawy.',
    metodologia: ['Brak sztywnego protokołu — Claude odpowiada na pytanie korzystając z dostępnego kontekstu.'],
    wywolania: [],
    progi_specyficzne: [],
    samokontrola: ['Czy odpowiedziałeś na konkretne pytanie operatora?'],
  },
};

/**
 * Metodologia agenta według klucza presetu; brak — null.
 * @param {unknown} klucz
 * @returns {MetaAgenta | null}
 */
export function metaAgenta(klucz){
  return (typeof klucz === 'string'
    && Object.prototype.hasOwnProperty.call(METODOLOGIA_AGENTOW, klucz))
    ? METODOLOGIA_AGENTOW[klucz] : null;
}
